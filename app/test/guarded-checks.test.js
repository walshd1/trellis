/* Security checks that depend on another module refuse when that module is absent (node side of
 * test/guarded-checks.smoke.js; the shape of js/sync/trellis-sync-http.js trustFor).
 *   GC-U01 safeUrl / TrellisSafe.url (js/security/secrets-and-allowlists.js): without W13D.safeHref every link is refused
 *   GC-U02 the Store seam (js/security/client-hardening.js): without TrellisSafe every record write is refused
 *   GC-U03 pairing (js/sync/devices-ui.js pinOk): without TrellisTrust the server-pin comparison answers no
 * Run: node app/test/guarded-checks.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS = path.join(__dirname, "..", "js");
const src = f => fs.readFileSync(path.join(JS, f), "utf8");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const sandbox = extra => { const c = Object.assign({ console, addEventListener() {}, removeEventListener() {} }, extra); c.window = c; c.globalThis = c; return vm.createContext(c); };

ok("GC-U01 safeUrl refuses every link without W13D.safeHref", () => {
  const c = sandbox();
  vm.runInContext(src("security/secrets-and-allowlists.js"), c);
  assert.equal(c.TrellisSafe.url("https://example.com/a"), "", "no check loaded: refused");
  c.W13D = { safeHref: () => true };
  assert.equal(c.TrellisSafe.url("https://example.com/a"), "https://example.com/a", "with the check: allowed");
  c.W13D = { safeHref: () => false };
  assert.equal(c.TrellisSafe.url("https://example.com/a"), "", "the check says no: refused");
});

ok("GC-U02 without TrellisSafe the Store seam refuses every record write", () => {
  const fns = [];
  const c = sandbox({
    Pipes: { claimSecurity: () => ({ add() {}, seal() {} }) },
    Store: { PRIO: { INTERCEPT: 10 }, intercept: (fn, prio) => { fns.push({ fn, prio }); return () => {}; } },
  });
  vm.runInContext(src("security/client-hardening.js"), c);
  assert.equal(fns.length, 1, "one interceptor installed");
  assert.ok(fns[0].prio < 10, "ahead of the other interceptors");
  const put = { kind: "put", coll: "tasks", rec: { id: "a" } }; fns[0].fn(put);
  assert.ok(put.reject, "a put is refused");
  const del = { kind: "delete", coll: "tasks", id: "a" }; fns[0].fn(del);
  assert.ok(!del.reject, "a delete still goes through");
});

ok("GC-U03 pinOk answers no without the trust module", () => {
  const m = /const pinOk = [^\n]*;/.exec(src("sync/devices-ui.js"));
  assert.ok(m, "pinOk found");
  const c = sandbox();
  const pinOk = vm.runInContext("(() => { " + m[0] + " return pinOk; })()", c);
  assert.equal(pinOk("https://s.example", null), false, "no TrellisTrust: no");
  c.TrellisTrust = { matchPin: () => true };
  assert.equal(pinOk("https://s.example", null), true, "a match: yes");
  c.TrellisTrust = { matchPin: () => "maybe" };
  assert.equal(pinOk("https://s.example", null), false, "anything but true: no");
});

console.log(`\n${n} checks passed`);
