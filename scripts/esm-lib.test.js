// Tests of scripts/esm-lib.js: every generated app/lib file has the public shape of its ES module source, in Node and as a
// classic page script. Run: node scripts/esm-lib.test.js (needs the typescript devDependency, like the generator).
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const E = require("./esm-lib.js");

const names = Object.keys(E.LIBS);
const shape = v => (v && typeof v === "object" ? Object.keys(v).sort().map(k => k + ":" + typeof v[k]) : [typeof v]);
/** Sibling imports of a source, by module name. */
const importsOf = n => [...fs.readFileSync(path.join(E.SRC, n + ".js"), "utf8").matchAll(/^import [^;]*? from "\.\/([a-z0-9-]+)\.js";/gm)].map(m => m[1]);
/** Every module once, each after the modules it imports (the order a page has to load them in). */
function loadOrder() {
  const out = [], seen = new Set();
  const visit = n => { if (seen.has(n)) return; seen.add(n); importsOf(n).forEach(visit); out.push(n); };
  names.forEach(visit);
  return out;
}
/** A fresh context with what the libs find in a page (and no module or require). */
function page() {
  return vm.createContext({ console, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, atob, btoa, setTimeout, clearTimeout, queueMicrotask, performance });
}
const run = (ctx, n) => new vm.Script(fs.readFileSync(path.join(E.OUT, n + ".js"), "utf8"), { filename: `app/lib/${n}.js` }).runInContext(ctx);

(async () => {
  let n = 0; const t = async (name, fn) => { await fn(); n++; };

  await t("ESM-01 every source has an entry in LIBS and a generated file, and every generated file is current", () => {
    const { files, orphans, unused } = E.plan();
    assert.deepEqual(orphans, []); assert.deepEqual(unused, []);
    assert.equal(files.length, names.length);
    for (const f of files) assert.equal(fs.readFileSync(f.out, "utf8"), f.text, `app/lib/${f.name}.js is stale: run node scripts/esm-lib.js`);
  });

  await t("ESM-02 in Node, require(app/lib/x.js) has the default export's members, each of the same type", async () => {
    for (const name of names) {
      const mod = await import(pathToFileURL(path.join(E.SRC, name + ".js")).href);
      const req = require(path.join(E.OUT, name + ".js"));
      if (E.LIBS[name].kind === "none") { assert.equal(mod.default, undefined, name); continue; }
      assert.deepEqual(shape(req), shape(mod.default), `${name}: module.exports differs from the source's default export`);
      if (typeof req !== "object") assert.equal(req, mod.default, name);
      for (const [k, v] of Object.entries(mod)) if (k !== "default" && typeof v === "function" && mod.default[k]) assert.equal(typeof req[k], "function", `${name}.${k}`);
    }
  });

  await t("ESM-03 as classic scripts in one page (no module, no require), each file declares its global the way it always did", () => {
    const ctx = page();
    for (const name of loadOrder()) run(ctx, name);
    for (const name of names) {
      const { global: G, kind = "const" } = E.LIBS[name];
      if (!G) continue;
      const req = require(path.join(E.OUT, name + ".js"));
      const own = vm.runInContext(`Object.prototype.hasOwnProperty.call(globalThis, ${JSON.stringify(G)})`, ctx);
      assert.equal(vm.runInContext(`typeof ${G}`, ctx), typeof req, `${name}: global ${G}`);
      assert.deepEqual(shape(vm.runInContext(G, ctx)), shape(req), `${name}: the page's ${G} differs from module.exports`);
      // const: a top-level binding shared by the page's scripts, not a window property; the others: a property
      assert.equal(own, kind !== "const", `${name}: ${G} ${kind === "const" ? "must not be" : "must be"} a property of the global object`);
    }
    assert.equal(vm.runInContext("typeof SafeJSON", ctx), "object", "lib/sync-merge.js's SafeJSON");
  });

  await t("ESM-04 lib/inbound.js loads alone (the service worker imports only it) and still publishes TrellisInbound", () => {
    const ctx = page(); run(ctx, "inbound");
    assert.equal(vm.runInContext("typeof TrellisInbound", ctx), "object");
  });

  await t("ESM-05 the generator refuses what it cannot translate faithfully", () => {
    assert.throws(() => E.generate("hlc", 'import TrellisBytes from "./bytes.js";\nexport default {};\n'), /hides a lib global/);
    assert.throws(() => E.generate("hlc", "export default {};\nconst x = 1;\n"), /must be the last statement/);
    assert.throws(() => E.generate("hlc", 'import x from "./nope.js";\nexport default {};\n'), /not a sibling lib module/);
    assert.throws(() => E.generate("hlc", "const x = 1;\n"), /no default export/);
    assert.throws(() => E.generate("not-a-lib", "export default {};\n"), /no entry/);
    const g = E.generate("twb", 'import TP from "./tw-prio.js";\n/** doc */\nexport const a = 1;\nexport { a as b };\nexport default { a, TP };\n');
    assert.match(g, /^\/\/ Generated from app\/src\/lib\/twb\.js by scripts\/esm-lib\.js/);
    assert.match(g, /const TP = typeof TwPrio !== "undefined" \? TwPrio : typeof require === "function" \? require\("\.\/tw-prio\.js"\) : undefined;/);
    assert.match(g, /\nconst a = 1;\n/); assert.match(g, /return \{ a, TP \};/); assert.doesNotMatch(g, /\/\*\* doc|^export /m);
  });

  console.log(`esm-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
