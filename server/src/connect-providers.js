"use strict";
/**
 * Provider manifests for the generic connect endpoint (src/connect.js; server/README.md "Connecting a new provider";
 * docs/SECURITY-MODEL.md "Connect endpoint"). Node built-ins only.
 *
 * A provider is declarative data, never code. A manifest names the provider, how its calls authenticate, the operations it
 * may run, the input each operation accepts and how that input maps onto Trellis fields:
 *
 *   { id: "acme", name: "Acme Desk",
 *     auth: { hmac: "off" | "optional" | "required" },   // the connection's bearer token is always needed; HMAC on top
 *     rate: { max: 60, windowSec: 60 },                   // per connection (at most DEFAULT_RATE)
 *     operations: {
 *       "task.create":     { input: { fields: { summary: { type: "string", max: 300, required: true }, … } },
 *                            map: { title: { from: "summary" }, tags: { const: ["acme"] } } },
 *       "task.update-own": { input: …, target: "ticket", map: { … }, records: "own" | "project" },
 *       "comment.create":  { input: …, target: "ticket", map: { text: { from: "body" } } },
 *       "ping":            {} } }
 *
 * A map value is exactly {from: "<input field>"} or {const: <literal>}: no expressions, templates or paths. validateManifest
 * refuses anything else, including a literal that looks like a template ("${…}", "{{…}}", "<%…%>", backticks), a map key
 * Trellis does not take from a connector, or a type mismatch between an input field and its target. Inputs are flat
 * objects of typed fields (string, integer, number, boolean, string-array), compiled into an inbound-gate schema
 * (src/inbound.js), so a call is checked against the operation's exact input before anything runs.
 *
 * The built-in "custom" provider has no operations of its own: each custom connection carries its own definition (the
 * operations part of a manifest), validated by the same rules when the owner creates the connection. Tests register a
 * fake provider through createApp's opts.connectProviders.
 */
const { S } = require("./inbound");

const OPERATIONS = ["task.create", "task.update-own", "comment.create", "ping"];
const OP_RE = /^(?:task\.create|task\.update-own|comment\.create|ping)$/;
const PROVIDER_RE = /^[a-z][a-z0-9-]{1,31}$/;
const FIELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const TEMPLATE_RE = /\$\{|\{\{|\}\}|<%|%>|`|\$\(|#\{/;
const TYPES = ["string", "integer", "number", "boolean", "string-array"];
const STATUSES = ["inbox", "next", "waiting", "someday"];
/** What a connector may set, and the input type each target takes. projectId is the connection's (never mapped). */
const TASK_TARGETS = { title: "string", notes: "string", due: "string", start: "string", priority: "integer", tags: "string-array", status: "string" };
const TARGETS = { "task.create": TASK_TARGETS, "task.update-own": TASK_TARGETS, "comment.create": { text: "string" }, ping: {} };
const DEFAULT_RATE = { max: 120, windowSec: 60 };
const LIMITS = { fields: 32, map: 16, stringMax: 20000, itemMax: 500, itemsMax: 200, nameMax: 80, descMax: 500 };

class ManifestError extends Error { constructor(where, msg) { super(`${where}: ${msg}`); this.where = where; this.status = 400; } }
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function only(o, keys, where) {
  if (!isObj(o)) throw new ManifestError(where, "must be an object");
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw new ManifestError(where, `unknown key "${String(k).slice(0, 40)}"`);
}
const plainText = (v, max, where) => { if (typeof v !== "string" || !v.trim() || v.length > max || /[\u0000-\u001f\u007f]/.test(v)) throw new ManifestError(where, `must be text of 1 to ${max} characters`); return v; };
const intIn = (v, lo, hi, where) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new ManifestError(where, `must be a whole number from ${lo} to ${hi}`); return v; };

/** One input field → its checked declaration. */
function checkField(f, where) {
  only(f, ["type", "max", "min", "required", "enum", "maxItems"], where);
  if (!TYPES.includes(f.type)) throw new ManifestError(where + ".type", "must be one of " + TYPES.join(", "));
  const out = { type: f.type, required: f.required === true };
  if (f.required !== undefined && typeof f.required !== "boolean") throw new ManifestError(where + ".required", "must be true or false");
  if (f.type === "string") {
    out.max = f.max === undefined ? 2000 : intIn(f.max, 1, LIMITS.stringMax, where + ".max");
    out.min = f.min === undefined ? 0 : intIn(f.min, 0, out.max, where + ".min");
    if (f.enum !== undefined) {
      if (!Array.isArray(f.enum) || !f.enum.length || f.enum.length > 50) throw new ManifestError(where + ".enum", "must list 1 to 50 values");
      out.enum = f.enum.map((x, i) => { if (typeof x !== "string" || x.length > out.max || TEMPLATE_RE.test(x)) throw new ManifestError(`${where}.enum[${i}]`, "must be plain text"); return x; });
    }
  } else if (f.type === "integer" || f.type === "number") {
    if (f.enum !== undefined || f.maxItems !== undefined) throw new ManifestError(where, "enum and maxItems are for strings and lists");
    const lim = f.type === "integer" ? Number.MAX_SAFE_INTEGER : 1e15;
    if (f.min !== undefined && typeof f.min !== "number") throw new ManifestError(where + ".min", "must be a number");
    if (f.max !== undefined && typeof f.max !== "number") throw new ManifestError(where + ".max", "must be a number");
    out.min = f.min === undefined ? -lim : f.min; out.max = f.max === undefined ? lim : f.max;
    if (!(out.min <= out.max)) throw new ManifestError(where, "min must not be above max");
  } else if (f.type === "string-array") {
    out.max = f.max === undefined ? 200 : intIn(f.max, 1, LIMITS.itemMax, where + ".max");
    out.maxItems = f.maxItems === undefined ? 50 : intIn(f.maxItems, 1, LIMITS.itemsMax, where + ".maxItems");
    if (f.enum !== undefined || f.min !== undefined) throw new ManifestError(where, "enum and min are not for lists");
  } else if (f.max !== undefined || f.min !== undefined || f.enum !== undefined || f.maxItems !== undefined) throw new ManifestError(where, "a boolean takes no limits");
  return out;
}
/** A literal of a map → checked against its target's type. */
function checkConst(v, type, where) {
  const text = x => typeof x === "string" && x.length <= LIMITS.stringMax && !TEMPLATE_RE.test(x) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
  if (type === "string" && text(v)) return v;
  if (type === "integer" && Number.isInteger(v)) return v;
  if (type === "string-array" && Array.isArray(v) && v.length <= LIMITS.itemsMax && v.every(x => text(x) && x.length <= LIMITS.itemMax)) return v.slice();
  throw new ManifestError(where, `must be a plain ${type} literal (templates and expressions are not supported)`);
}
/** The input fields an operation declares → {name: its checked declaration}. */
function checkInput(input, where) {
  const fields = {};
  if (input === undefined) return fields;
  only(input, ["fields"], where);
  if (!isObj(input.fields)) throw new ManifestError(where + ".fields", "must be an object");
  const names = Object.keys(input.fields);
  if (names.length > LIMITS.fields) throw new ManifestError(where + ".fields", `at most ${LIMITS.fields} fields`);
  for (const k of names) { if (!FIELD_RE.test(k)) throw new ManifestError(where + ".fields", `"${k.slice(0, 40)}" is not a field name (letters, digits, _)`); fields[k] = checkField(input.fields[k], `${where}.fields.${k}`); }
  return fields;
}
/* What some targets need beyond their type. literal(v): whether a {const} may be v; field(f): whether an input field
   declared as f may fill it; each with what the manifest's author is told otherwise. */
const TARGET_RULES = {
  status: {
    literal: v => STATUSES.includes(v), literalNo: "a connector may set status to " + STATUSES.join(", "),
    field: f => !!f.enum && f.enum.every(x => STATUSES.includes(x)), fieldNo: "a status field needs an enum of " + STATUSES.join(", "),
  },
  priority: {
    literal: v => v >= 0 && v <= 5, literalNo: "priority is 0 to 5",
    field: f => f.min >= 0 && f.max <= 5, fieldNo: "a priority field needs min 0 and max 5",
  },
};
/** One entry of a map: target k (of type) filled from v → {from} or {const}, checked. fields: the declared input. */
function checkMapping(k, v, type, fields, w) {
  if (!isObj(v) || Object.keys(v).length !== 1 || !(Object.hasOwn(v, "from") || Object.hasOwn(v, "const"))) throw new ManifestError(w, 'must be exactly {"from": "<input field>"} or {"const": <literal>}');
  const rule = Object.hasOwn(TARGET_RULES, k) ? TARGET_RULES[k] : null;
  if (!Object.hasOwn(v, "from")) {
    const literal = checkConst(v.const, type, w + ".const");
    if (rule && !rule.literal(literal)) throw new ManifestError(w + ".const", rule.literalNo);
    return { const: literal };
  }
  const src = v.from;
  if (typeof src !== "string" || !Object.hasOwn(fields, src)) throw new ManifestError(w + ".from", "must name a declared input field (no paths or expressions)");
  if (fields[src].type !== type) throw new ManifestError(w + ".from", `a ${fields[src].type} field cannot fill ${k} (${type})`);
  if (rule && !rule.field(fields[src])) throw new ManifestError(w + ".from", rule.fieldNo);
  return { from: src };
}
const MUST_MAP = { "task.create": "title", "comment.create": "text" };
/** An operation's map → {target: {from} | {const}}, checked. */
function checkMap(name, def, fields, where) {
  const targets = TARGETS[name], map = {};
  if (!isObj(def) || !Object.keys(def).length) throw new ManifestError(where, "must map at least one field");
  if (Object.keys(def).length > LIMITS.map) throw new ManifestError(where, `at most ${LIMITS.map} entries`);
  for (const [k, v] of Object.entries(def)) {
    const w = `${where}.${k.slice(0, 40)}`;
    if (!Object.hasOwn(targets, k)) throw new ManifestError(w, "not a field a connector may set (" + Object.keys(targets).join(", ") + ")");
    map[k] = checkMapping(k, v, targets[k], fields, w);
  }
  const must = MUST_MAP[name];
  if (must && !map[must]) throw new ManifestError(where, `${name} must map ${must}`);
  return map;
}
/** The input field that holds the id of the task to change, for the operations that change one; null for the others. */
function checkTarget(name, target, fields, map, where) {
  if (name !== "task.update-own" && name !== "comment.create") {
    if (target !== undefined) throw new ManifestError(where, "only task.update-own and comment.create take a target");
    return null;
  }
  if (typeof target !== "string" || !Object.hasOwn(fields, target) || fields[target].type !== "string" || !fields[target].required) throw new ManifestError(where, "must name a required string input field holding the task id");
  if (Object.values(map).some(m => m.from === target)) throw new ManifestError(where, "the task id field is not mapped onto the task");
  return target;
}
/** One operation's definition → its checked, frozen form {input:{fields}, map, target, records, schema}. */
function checkOperation(name, def, where) {
  only(def, ["input", "map", "target", "records"], where);
  const fields = checkInput(def.input, where + ".input");
  if (name === "ping" && (def.map !== undefined || def.target !== undefined || def.records !== undefined || Object.keys(fields).length)) throw new ManifestError(where, "ping takes no input, map or target");
  const map = name === "ping" ? {} : checkMap(name, def.map, fields, where + ".map");
  const target = checkTarget(name, def.target, fields, map, where + ".target");
  const records = def.records === undefined ? "own" : def.records;
  if (!["own", "project"].includes(records) || (records !== "own" && !target)) throw new ManifestError(where + ".records", 'must be "own" (records this connection created) or "project" (an update or comment within the connection\'s projects)');
  return Object.freeze({ input: { fields }, map, target, records, schema: compileInput(fields) });
}
/** Flat typed fields → an inbound-gate object schema (unknown keys refused). */
function compileInput(fields) {
  const props = {}, req = [];
  for (const [k, f] of Object.entries(fields)) {
    if (f.required) req.push(k);
    props[k] = f.type === "string" ? S.str(Object.assign({ max: f.max, min: f.min }, f.enum ? { enum: f.enum } : {}))
      : f.type === "integer" ? S.int({ min: f.min, max: f.max }) : f.type === "number" ? S.num({ min: f.min, max: f.max })
        : f.type === "boolean" ? S.bool() : S.arr(S.str({ max: f.max }), { max: f.maxItems });
  }
  return S.obj(props, { req, maxKeys: LIMITS.fields });
}
/** The operations part of a manifest (a custom connection's definition, or a manifest's) → checked operations. */
function checkOperations(ops, where = "operations") {
  if (!isObj(ops) || !Object.keys(ops).length) throw new ManifestError(where, "must define at least one operation");
  const out = {};
  for (const [name, def] of Object.entries(ops)) {
    if (!OPERATIONS.includes(name)) throw new ManifestError(where, `unknown operation "${String(name).slice(0, 40)}" (${OPERATIONS.join(", ")})`);
    out[name] = checkOperation(name, def, `${where}.${name}`);
  }
  return Object.freeze(out);
}
/** A provider manifest → its checked, frozen form. custom: a provider whose connections carry their own operations. */
function validateManifest(m) {
  only(m, ["id", "name", "description", "auth", "rate", "operations", "custom"], "manifest");
  if (typeof m.id !== "string" || !PROVIDER_RE.test(m.id)) throw new ManifestError("manifest.id", "must be 2 to 32 of a-z, 0-9 and -, starting with a letter");
  const out = { id: m.id, name: plainText(m.name, LIMITS.nameMax, "manifest.name"), description: m.description === undefined ? "" : plainText(m.description, LIMITS.descMax, "manifest.description"), custom: m.custom === true };
  if (m.custom !== undefined && typeof m.custom !== "boolean") throw new ManifestError("manifest.custom", "must be true or false");
  only(m.auth || {}, ["hmac"], "manifest.auth");
  out.auth = { hmac: (m.auth && m.auth.hmac) || "optional" };
  if (!["off", "optional", "required"].includes(out.auth.hmac)) throw new ManifestError("manifest.auth.hmac", 'must be "off", "optional" or "required"');
  only(m.rate || {}, ["max", "windowSec"], "manifest.rate");
  out.rate = { max: m.rate && m.rate.max !== undefined ? intIn(m.rate.max, 1, DEFAULT_RATE.max, "manifest.rate.max") : DEFAULT_RATE.max, windowSec: m.rate && m.rate.windowSec !== undefined ? intIn(m.rate.windowSec, 1, 3600, "manifest.rate.windowSec") : DEFAULT_RATE.windowSec };
  if (out.custom) { if (m.operations !== undefined) throw new ManifestError("manifest.operations", "a custom provider's operations come from each connection"); out.operations = null; }
  else out.operations = checkOperations(m.operations, "manifest.operations");
  return Object.freeze(out);
}
/** The built-in providers. "custom": the owner defines the operations (as data) on each connection. */
const BUILTIN = [
  { id: "custom", name: "Custom provider", description: "Any service: the connection carries its own input fields and field mapping (JSON data, checked when the connection is made).", custom: true, auth: { hmac: "optional" } },
];
function createRegistry(extra = []) {
  const reg = new Map();
  for (const m of BUILTIN.concat(extra || [])) {
    const v = validateManifest(m); // a bad manifest stops the server at start-up (fail closed)
    if (reg.has(v.id)) throw new Error("connect: two providers named " + v.id);
    reg.set(v.id, v);
  }
  return reg;
}

module.exports = { OPERATIONS, OP_RE, PROVIDER_RE, TARGETS, STATUSES, DEFAULT_RATE, ManifestError, validateManifest, checkOperations, compileInput, createRegistry, TEMPLATE_RE };
