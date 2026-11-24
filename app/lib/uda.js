// @ts-check
/* Plug-in attributes (Taskwarrior audit row 19: "arbitrary unknown attributes kept", orphan UDAs). Pure UMD module: loaded
 * on first use by js/integrations/plugin-objects.js (a plug-in call that sends `uda`), required by app/test/uda.test.js.
 * Clean-room from Taskwarrior's documented behaviour (taskrc(5) "uda.<name>.*": attributes a tool adds to a task are kept
 * on every later modify, export and import, even when nothing defines them).
 *
 * Storage: task.uda is a flat map {"<ns>.<name>": value}. ns is the writer's namespace (a plug-in's id, see nsOf); name is
 * the attribute. Sync merges it per key (lib/crdt-fields.js FIELDS.tasks.uda = "map"): two plug-ins, or two devices,
 * writing different attributes concurrently both keep their values. Backups, the Taskwarrior JSON round trip and the
 * sync server keep the field as it is.
 * Rules for a write (apply):
 *   - a plug-in writes only its own namespace: {uda: {name: value}}; value null removes the attribute;
 *   - names: a letter, then letters, digits, "_" or "-", at most 40 characters; never __proto__, constructor or prototype
 *     (nor anywhere inside a value);
 *   - values: JSON only (string, finite number, boolean, null inside arrays / objects, plain arrays and objects), nested
 *     at most MAX_DEPTH deep, at most MAX_KEYS keys or items per object or array;
 *   - sizes (JSON text): a value ≤ MAX_VALUE bytes, one namespace ≤ MAX_NS, the whole map ≤ MAX_TOTAL; ≤ MAX_NAMES
 *     attributes per namespace.
 * An invalid write changes nothing and names every problem.
 *   nsOf(pluginId) → namespace;  check(value) → error text or "";  apply(cur, ns, patch) → {uda, errors}
 *   nested(uda) → {ns: {name: value}} (prototype-free objects; unsafe keys of stored data skipped);  LIMITS */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else /** @type {any} */ (root).TrellisUda = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MAX_NAMES = 50, MAX_VALUE = 4096, MAX_NS = 16384, MAX_TOTAL = 65536, MAX_DEPTH = 6, MAX_KEYS = 200;
  const LIMITS = { names: MAX_NAMES, valueBytes: MAX_VALUE, namespaceBytes: MAX_NS, totalBytes: MAX_TOTAL, depth: MAX_DEPTH, keys: MAX_KEYS };
  const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
  const NS_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
  const own = (/** @type {any} */ o, /** @type {string} */ k) => Object.prototype.hasOwnProperty.call(o, k);
  const bytes = (/** @type {any} */ v) => { const s = JSON.stringify(v); return typeof TextEncoder === "function" ? new TextEncoder().encode(s).length : s.length; };
  const plainObj = (/** @type {any} */ v) => { if (!v || typeof v !== "object" || Array.isArray(v)) return false; const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };

  /** A plug-in id as a namespace: letters, digits, "_" and "-" (anything else becomes "_"), at most 40; never a prototype key.
   * @param {any} id */
  function nsOf(id) {
    let s = String(id == null ? "" : id).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
    if (!s) s = "plugin";
    return UNSAFE.has(s) ? "p" + s.slice(0, 39) : s;
  }
  /** "" when v is a JSON value within the limits, else what is wrong. @param {any} v @param {number} [depth] @returns {string} */
  function check(v, depth = 0) {
    if (depth > MAX_DEPTH) return `nested deeper than ${MAX_DEPTH} levels`;
    if (v === null || typeof v === "string" || typeof v === "boolean") return "";
    if (typeof v === "number") return Number.isFinite(v) ? "" : "numbers must be finite";
    if (Array.isArray(v)) {
      if (Object.getPrototypeOf(v) !== Array.prototype) return "only plain lists";
      if (v.length > MAX_KEYS) return `a list holds at most ${MAX_KEYS} items`;
      for (let i = 0; i < v.length; i++) { if (!(i in v)) return "lists can't have holes"; const e = check(v[i], depth + 1); if (e) return e; }
      return "";
    }
    if (plainObj(v)) {
      const ks = Object.keys(v);
      if (ks.length > MAX_KEYS) return `an object holds at most ${MAX_KEYS} keys`;
      if (Object.getOwnPropertySymbols(v).length) return "objects can't have symbol keys";
      for (const k of ks) { if (UNSAFE.has(k)) return `the key ${k} isn't allowed`; const e = check(v[k], depth + 1); if (e) return e; }
      return "";
    }
    return "values must be JSON (text, numbers, true / false, null, lists and objects)";
  }
  /** A copy of a stored map with only well-formed keys (data from sync or a backup may hold anything). @param {any} cur */
  function cleanStored(cur) {
    /** @type {Record<string, any>} */ const out = {};
    if (!plainObj(cur)) return out;
    for (const k of Object.keys(cur)) {
      const i = k.indexOf("."); if (i < 1) continue;
      const ns = k.slice(0, i), name = k.slice(i + 1);
      if (!NS_RE.test(ns) || UNSAFE.has(ns) || !NAME_RE.test(name) || UNSAFE.has(name) || cur[k] === undefined) continue;
      out[k] = cur[k];
    }
    return out;
  }
  /** Apply a plug-in's patch {name: value | null} to its namespace of the map cur.
   * @param {any} cur @param {string} ns @param {any} patch @returns {{uda: Record<string, any> | null, errors: string[]}} */
  function apply(cur, ns, patch) {
    const errors = [];
    if (!NS_RE.test(ns) || UNSAFE.has(ns)) return { uda: null, errors: ["bad namespace"] };
    if (!plainObj(patch)) return { uda: null, errors: ["uda must be an object of {name: value}"] };
    const out = cleanStored(cur);
    for (const name of Object.keys(patch)) {
      const label = String(name).slice(0, 40);
      if (UNSAFE.has(name)) { errors.push(`uda.${label}: that name isn't allowed`); continue; }
      if (!NAME_RE.test(name)) { errors.push(`uda.${label}: names start with a letter and use letters, digits, _ or - (at most 40)`); continue; }
      const v = patch[name], key = ns + "." + name;
      if (v === null || v === undefined) { delete out[key]; continue; }
      const e = check(v); if (e) { errors.push(`uda.${label}: ${e}`); continue; }
      if (bytes(v) > MAX_VALUE) { errors.push(`uda.${label}: larger than ${MAX_VALUE} bytes`); continue; }
      out[key] = JSON.parse(JSON.stringify(v));
    }
    if (errors.length) return { uda: null, errors };
    const mine = Object.keys(out).filter(k => k.startsWith(ns + "."));
    if (mine.length > MAX_NAMES) errors.push(`at most ${MAX_NAMES} attributes per plug-in`);
    /** @type {Record<string, any>} */ const part = {}; mine.forEach(k => { part[k] = out[k]; });
    if (bytes(part) > MAX_NS) errors.push(`a plug-in's attributes are larger than ${MAX_NS} bytes`);
    if (bytes(out) > MAX_TOTAL) errors.push(`the task's attributes are larger than ${MAX_TOTAL} bytes`);
    return errors.length ? { uda: null, errors } : { uda: out, errors };
  }
  /** {ns: {name: value}} for reading (objects without a prototype; malformed stored keys skipped). @param {any} uda */
  function nested(uda) {
    const flat = cleanStored(uda); const keys = Object.keys(flat); if (!keys.length) return null;
    const out = Object.create(null);
    for (const k of keys) { const i = k.indexOf("."); const ns = k.slice(0, i); if (!own(out, ns)) out[ns] = Object.create(null); out[ns][k.slice(i + 1)] = JSON.parse(JSON.stringify(flat[k])); }
    return out;
  }
  return { nsOf, check, apply, nested, cleanStored, LIMITS };
});
