/* The apps' self-hosted sync provider (js/platform/platform.js selfHostedClient) has one client: the one from
 * js/sync/trellis-sync-http.js, which carries the snapshot limits, the signed-answer checks and the encryption codec
 * hand-off. Without it the provider refuses; there is no plain /v1/data fallback that would skip those checks.
 *   PSH-01 without TrellisSyncHttp: tool_error, and no request is made
 *   PSH-02 with TrellisSyncHttp: its failover client is used (main and backup address, token)
 * The function is taken from the file and run in a vm context with stand-ins for its neighbours.
 * Run: node app/test/platform-selfhosted.test.js (also by scripts/run-tests.js --unit) */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "platform", "platform.js"), "utf8");
const fn = /async function selfHostedClient\(\) \{[\s\S]*?\n  \}\n/.exec(src)[0];
let n = 0;
const ok = async (name, f) => { await f(); n++; console.log("  ok - " + name); };

/** A context with selfHostedClient and stand-ins; extra adds or replaces globals. */
function load(extra) {
  const calls = [];
  const c = Object.assign({
    Promise, Object, String, JSON,
    cfg: { sync: { allowInsecure: false, selfhosted: { url: "https://sync.example/", backupUrl: "https://sync2.example" } } },
    secrets: { get: async () => "tok-test" },
    checkUrl: () => "", env: () => ({ app: false }), nativeFetch: null, haState: () => ({ get: () => ({}), set() {} }), refreshSettingsUI() {},
    W: {}, http: async (...a) => { calls.push(a); return { status: 200, text: "{}" }; },
  }, extra || {});
  const ctx = vm.createContext(c);
  vm.runInContext(fn + ";globalThis.__client = selfHostedClient;", ctx);
  return { client: () => vm.runInContext("__client()", ctx), calls };
}

(async () => {
  await ok("PSH-01 without the sync client library the provider refuses and makes no request", async () => {
    const L = load();
    let e = null; try { await L.client(); } catch (x) { e = x; }
    assert.ok(e && e.code === "tool_error", "refused with tool_error, got " + JSON.stringify(e));
    assert.deepEqual(L.calls, [], "no plain request to the server");
  });
  await ok("PSH-02 with the sync client library its failover client is used", async () => {
    let got = null;
    const L = load({ TrellisSyncHttp: { createFailoverProvider: o => (got = o, { kind: "failover" }) } });
    const c = await L.client();
    assert.equal(c.kind, "failover");
    assert.equal(got.mainUrl, "https://sync.example"); assert.equal(got.backupUrl, "https://sync2.example"); assert.equal(got.token, "tok-test");
    assert.deepEqual(L.calls, []);
  });
  console.log(`platform-selfhosted: ${n} passed`);
})().catch(e => { console.error(e); process.exit(1); });
