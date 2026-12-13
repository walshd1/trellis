"use strict";
/**
 * Ratchet: modules do not wrap methods of shared objects they do not own (clean code audit SRV-03 step 4). Counts
 * assignments of a function to a member of `store`, `service` or `integrations` outside src/store.js, src/service.js and
 * src/integrations.js. A Store hook slot that the Store constructor declares (`this.<name> = null`) is not counted: it is a
 * named extension point. The count may only fall; lower BASELINE when it does. Read by source text, like the app's
 * arch.test.js. Ids: ARR-01, ARR-02.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
const OWNERS = new Set(["store.js", "service.js", "integrations.js"]);
/** Wrappers left (each a function assigned to another module's method): lower this when one goes; never raise it. */
const BASELINE = 6;
const ASSIGN = /\b(store|service|integrations)(?:\.([A-Za-z_$][\w$]*)|\[[A-Za-z_$][\w$]*\])\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? files(path.join(dir, d.name)) : d.name.endsWith(".js") ? [path.join(dir, d.name)] : []);
}
function declaredSlots() {
  const src = fs.readFileSync(path.join(SRC, "store.js"), "utf8");
  const ctor = src.slice(src.indexOf("constructor("), src.indexOf("withLock(key"));
  return new Set([...ctor.matchAll(/this\.([A-Za-z_$][\w$]*)\s*=/g)].map(m => m[1]));
}
function wrappers() {
  const slots = declaredSlots(), out = [];
  for (const f of files(SRC)) {
    if (path.dirname(f) === SRC && OWNERS.has(path.basename(f))) continue;
    const text = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    for (const m of text.matchAll(ASSIGN)) {
      if (m[1] === "store" && m[2] && slots.has(m[2])) continue;
      out.push(path.relative(SRC, f) + ": " + m[0].slice(0, 60));
    }
  }
  return out;
}

test("ARR-01 function assignments to another module's methods: at the baseline, never above", () => {
  const found = wrappers();
  assert.ok(found.length <= BASELINE, `${found.length} wrappers (baseline ${BASELINE}); use a named extension point instead:\n${found.join("\n")}`);
  assert.strictEqual(found.length, BASELINE, `the count fell to ${found.length}: lower BASELINE in this file`);
});

test("ARR-02 the scan finds a wrapper and skips a declared Store slot", () => {
  const s = "store.createSecret = async function (a) {}; store.writeGuard = () => {}; service[name] = async function () {};";
  const hits = [...s.matchAll(ASSIGN)].filter(m => !(m[1] === "store" && m[2] && declaredSlots().has(m[2])));
  assert.deepStrictEqual(hits.map(m => m[1]), ["store", "service"]);
});
