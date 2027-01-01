"use strict";
/**
 * src/compose.js buildContext: every part of the server is built in one place, in a fixed order, and what the parts reach
 * that the app builds later (late) is never called while building (clean code audit SRV-02 step 1). Ids: CMP-01, CMP-02 (draining through the late callback: the drain tests over HTTP).
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadConfig } = require("../src/config");
const { buildContext } = require("../src/compose");
const { createLogger } = require("../src/log");

const PARTS = ["logger", "clock", "store", "bus", "service", "audit", "quota", "eventStream", "integrations", "imap", "pushHooks", "nsSet", "devices", "admin", "gate", "edge", "publicBase", "clientIp", "tokenKey"];
function build(env = {}, late) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-cmp-"));
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: "a".repeat(40), TRELLIS_SYNC_DATA_DIR: dataDir }, env));
  return buildContext(config, { logger: createLogger("silent") }, late);
}
const stop = ctx => { ctx.edge.stop(); ctx.imap.stop(); if (ctx.billing) ctx.billing.stop(); if (ctx.accounts) ctx.accounts.stop(); ctx.bus.stop().catch(() => {}); };

test("CMP-01 buildContext returns every part, and calls none of the late callbacks while building", () => {
  const called = [];
  const late = new Proxy({}, { get: (_, k) => () => { called.push(k); throw new Error("late " + String(k) + " called while building"); } });
  const ctx = build({}, late);
  try {
    for (const k of PARTS) assert.ok(ctx[k] !== undefined && ctx[k] !== null, k);
    assert.deepStrictEqual(called, []);
  } finally { stop(ctx); }
});

test("CMP-02 the secret hooks are registered in their fixed order: tag the options, then the audit line, then the owner's notice", async () => {
  const ctx = build({}, {});
  try {
    const H = ctx.store.secretHooks;
    assert.strictEqual(H.options.length, 1); assert.strictEqual(H.created.length, 2); assert.strictEqual(H.revoked.length, 1);
    assert.match(String(H.options[0]), /viaRecovery/, "the option hook is the recovery / device / library tag");
    assert.match(String(H.created[0]), /secret\.create/, "the first created hook is the audit line");
    assert.match(String(H.created[1]), /secret-made/, "the second is the notice (src/access-watch.js)");
  } finally { stop(ctx); }
});
