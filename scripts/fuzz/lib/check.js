/* Output properties the fuzz targets assert (docs/testing-fuzz.md "Properties"). Each check throws a PropertyError naming the
 * broken property; the engine (lib/engine.js) records it as a failure like an uncaught exception.
 *   PropertyError                    the error class of a broken property (never an "allowed" error of a target)
 *   assert(cond, msg)                throw a PropertyError unless cond
 *   plainData(v, where)              v is JSON-like data: no functions, symbols, cycles, non-finite numbers, inherited
 *                                    prototype objects (e.g. Object.prototype picked up through a "__proto__" key)
 *   validPlan(plan, where)           an importer plan: {tasks, projects, warnings, counts} with typed task fields
 *   validDay(v) / validWhen(v)       "YYYY-MM-DD" / "YYYY-MM-DD[THH:MM]" with a real calendar date
 *   protoGuard()                     → {check()}: Object/Array/Function/String prototypes gained no property (pollution)
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";

class PropertyError extends Error { constructor(msg) { super(msg); this.name = "PropertyError"; } }
const assert = (c, msg) => { if (!c) throw new PropertyError(msg); };

const PROTOS = [Object.prototype, Array.prototype, Function.prototype, String.prototype, Number.prototype];

/** JSON-like data only: plain objects, arrays, strings, finite numbers, booleans, null (undefined allowed as a value). */
function plainData(v, where = "value") {
  const seen = new Set();
  const walk = (x, p, depth) => {
    if (x === null || x === undefined || typeof x === "string" || typeof x === "boolean") return;
    if (typeof x === "number") { assert(Number.isFinite(x), `${p} is ${x} (not a finite number)`); return; }
    assert(typeof x === "object", `${p} is a ${typeof x}`);
    assert(!PROTOS.includes(x), `${p} is a built-in prototype object (a "__proto__"/"constructor" key leaked through)`);
    assert(!seen.has(x), `${p} is a cycle`);
    if (depth > 400) return;
    seen.add(x);
    if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${p}[${i}]`, depth + 1));
    else if (!(x instanceof Uint8Array) && !(x instanceof Date)) {
      const pr = Object.getPrototypeOf(x);
      assert(pr === Object.prototype || pr === null, `${p} is not a plain object`);
      for (const k of Object.keys(x)) walk(x[k], `${p}.${k}`, depth + 1);
    }
    seen.delete(x);
  };
  walk(v, where, 0);
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/, WHEN = /^(\d{4})-(\d{2})-(\d{2})(T([01]\d|2[0-3]):[0-5]\d)?$/;
/** A real calendar date "YYYY-MM-DD" (year 1000-9999 not required: any 4 digits, but a real month and day). */
function realDate(y, m, d) { return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(+y, +m, 0)).getUTCDate(); }
const validDay = v => { const m = DAY.exec(v); return !!m && realDate(m[1], +m[2], +m[3]); };
const validWhen = v => { const m = WHEN.exec(v); return !!m && realDate(m[1], +m[2], +m[3]); };

const isStr = v => typeof v === "string";
const strList = v => Array.isArray(v) && v.every(isStr);

/** An importer plan (js/io/importers.js header) or an {error} answer. */
function validPlan(plan, where = "plan") {
  assert(plan && typeof plan === "object", `${where} is not an object`);
  if (isStr(plan.error) && !plan.tasks) return;
  plainData(plan, where);
  assert(Array.isArray(plan.tasks), `${where}.tasks is not an array`);
  assert(Array.isArray(plan.projects || []), `${where}.projects is not an array`);
  assert(strList(plan.warnings || []), `${where}.warnings is not a list of strings`);
  for (const [i, t] of plan.tasks.entries()) {
    const at = `${where}.tasks[${i}]`;
    assert(t && typeof t === "object", `${at} is not an object`);
    assert(t.key != null && (isStr(t.key) || Number.isFinite(t.key)), `${at}.key is missing`);
    assert(isStr(t.title), `${at}.title is not a string`);
    if (t.notes != null) assert(isStr(t.notes), `${at}.notes is not a string`);
    for (const f of ["tags", "contexts"]) if (t[f] != null) assert(strList(t[f]), `${at}.${f} is not a list of strings`);
    if (t.steps != null) assert(Array.isArray(t.steps) && t.steps.every(s => s && isStr(s.text)), `${at}.steps is not a list of {text}`);
    for (const f of ["start", "due", "end", "reviewAt"]) if (t[f] != null) assert(isStr(t[f]) && validWhen(t[f]), `${at}.${f} is not a date: ${JSON.stringify(t[f]).slice(0, 80)}`);
    if (t.priority != null) assert(Number.isFinite(t.priority), `${at}.priority is not a number`);
    if (t.status != null) assert(isStr(t.status), `${at}.status is not a string`);
    for (const f of ["assignee", "projectKey", "sectionKey", "parentKey", "location"]) if (t[f] != null) assert(isStr(t[f]), `${at}.${f} is not a string`);
    if (t.estimate != null) assert(Number.isFinite(t.estimate) && t.estimate >= 0, `${at}.estimate is not a duration`);
  }
  for (const [i, p] of (plan.projects || []).entries()) assert(p && isStr(p.name), `${where}.projects[${i}].name is not a string`);
}

/** Snapshot the built-in prototypes' own keys; check() throws (and cleans up) when one gained a key. */
function protoGuard() {
  const before = PROTOS.map(p => new Set(Reflect.ownKeys(p)));
  return {
    check() {
      const added = [];
      PROTOS.forEach((p, i) => { for (const k of Reflect.ownKeys(p)) if (!before[i].has(k)) { added.push(String(k)); delete p[k]; } });
      assert(!added.length, `prototype pollution: built-in prototypes gained ${added.join(", ")}`);
    },
  };
}

module.exports = { PropertyError, assert, plainData, validPlan, validDay, validWhen, protoGuard };
