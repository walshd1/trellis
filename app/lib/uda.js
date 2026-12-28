// Generated from app/src/lib/uda.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.TrellisUda = api; })((() => {
"use strict";
const MAX_NAMES = 50, MAX_VALUE = 4096, MAX_NS = 16384, MAX_TOTAL = 65536, MAX_DEPTH = 6, MAX_KEYS = 200;
const LIMITS = { names: MAX_NAMES, valueBytes: MAX_VALUE, namespaceBytes: MAX_NS, totalBytes: MAX_TOTAL, depth: MAX_DEPTH, keys: MAX_KEYS };
const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const NS_RE = /^[A-Za-z0-9_-]{1,40}$/;
const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
const own = ( o, k) => Object.prototype.hasOwnProperty.call(o, k);
const bytes = ( v) => { const s = JSON.stringify(v); return typeof TextEncoder === "function" ? new TextEncoder().encode(s).length : s.length; };
const plainObj = ( v) => { if (!v || typeof v !== "object" || Array.isArray(v)) return false; const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };

function nsOf(id) {
  let s = String(id == null ? "" : id).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
  if (!s) s = "plugin";
  return UNSAFE.has(s) ? "p" + s.slice(0, 39) : s;
}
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
function cleanStored(cur) {
 const out = {};
  if (!plainObj(cur)) return out;
  for (const k of Object.keys(cur)) {
    const i = k.indexOf("."); if (i < 1) continue;
    const ns = k.slice(0, i), name = k.slice(i + 1);
    if (!NS_RE.test(ns) || UNSAFE.has(ns) || !NAME_RE.test(name) || UNSAFE.has(name) || cur[k] === undefined) continue;
    out[k] = cur[k];
  }
  return out;
}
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
 const part = {}; mine.forEach(k => { part[k] = out[k]; });
  if (bytes(part) > MAX_NS) errors.push(`a plug-in's attributes are larger than ${MAX_NS} bytes`);
  if (bytes(out) > MAX_TOTAL) errors.push(`the task's attributes are larger than ${MAX_TOTAL} bytes`);
  return errors.length ? { uda: null, errors } : { uda: out, errors };
}
function nested(uda) {
  const flat = cleanStored(uda); const keys = Object.keys(flat); if (!keys.length) return null;
  const out = Object.create(null);
  for (const k of keys) { const i = k.indexOf("."); const ns = k.slice(0, i); if (!own(out, ns)) out[ns] = Object.create(null); out[ns][k.slice(i + 1)] = JSON.parse(JSON.stringify(flat[k])); }
  return out;
}

return { nsOf, check, apply, nested, cleanStored, LIMITS };
})());
