"use strict";
/**
 * The Store's named extension points for secrets (src/store.js secretOptions, onSecretCreated, onSecretRevoked): hooks
 * run in order of registration around createSecret and revokeSecret, and the app registers today's chain in today's
 * order: tag the options (recovery, device, library), create, audit the entry. Replaces three reassignments of
 * store.createSecret (clean code audit SRV-03 steps 1 and 2). Ids: SHK-01 to SHK-04.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Store } = require("../src/store");
const { requestContext } = require("../src/security");
const { startApp } = require("./helpers");

const NS = "a".repeat(64);
const tmpStore = () => new Store(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-shk-")));

test("SHK-01 createSecret: option hooks in order before the write, created hooks in order after, with the options used", async () => {
  const s = tmpStore(), seen = [];
  s.secretOptions((ns, kind, o) => { seen.push("opt1"); return Object.assign({}, o, { extra: { a: 1 } }); });
  s.secretOptions((ns, kind, o) => { seen.push("opt2:" + JSON.stringify(o.extra)); return Object.assign({}, o, { extra: Object.assign({}, o.extra, { b: 2 }) }); });
  s.onSecretCreated(async (ns, kind, o, r) => { await null; seen.push("c1:" + r.entry.a + r.entry.b + ":" + o.label); });
  s.onSecretCreated((ns, kind, o, r) => { seen.push("c2:" + (typeof r.secret)); });
  const r = await s.createSecret(NS, "api", { label: "L", prefix: "tapi_" });
  assert.deepStrictEqual(seen, ["opt1", 'opt2:{"a":1}', "c1:12:L", "c2:string"]);
  assert.strictEqual(r.entry.a, 1); assert.strictEqual(r.entry.b, 2); assert.match(r.secret, /^tapi_/);
});

test("SHK-02 revokeSecret: revoked hooks get the count, 0 included; a throwing hook fails the call after the write", async () => {
  const s = tmpStore(), seen = [];
  s.onSecretRevoked((ns, kind, id, n) => { seen.push([kind, id, n]); });
  const { entry } = await s.createSecret(NS, "api", {});
  assert.strictEqual(await s.revokeSecret(NS, "api", entry.id), 1);
  assert.strictEqual(await s.revokeSecret(NS, "api"), 0);
  assert.deepStrictEqual(seen, [["api", entry.id, 1], ["api", null, 0]]);
  s.onSecretCreated(() => { throw new Error("hook"); });
  await assert.rejects(s.createSecret(NS, "capture", {}), /hook/);
  assert.strictEqual((await s.listSecrets(NS, "capture")).length, 1, "the secret was written before the hook ran");
});

test("SHK-03 a store with no hooks answers as before", async () => {
  const s = tmpStore();
  const { secret, entry } = await s.createSecret(NS, "api", { label: "x", max: 1 });
  assert.ok(secret && entry.id);
  await assert.rejects(s.createSecret(NS, "api", { max: 1 }), e => e.status === 409);
  assert.strictEqual(await s.revokeSecret(NS, "api"), 1);
});

test("SHK-04 the app's chain: a secret made through a phrase sign-in is tagged, and the audit line names the tagged entry", async () => {
  const h = await startApp({});
  try {
    const hooks = h.app.store.secretHooks;
    assert.strictEqual(hooks.options.length, 1, "one option hook: the recovery / device / library tags");
    assert.strictEqual(hooks.created.length, 1, "one created hook without a brokered cluster: the audit line");
    assert.strictEqual(hooks.revoked.length, 1, "one revoked hook: the audit line");
    const { entry } = await requestContext.run({ viaRecovery: NS, viaDevice: NS + ":dev1" }, () => h.app.store.createSecret(NS, "api", { label: "via words" }));
    assert.strictEqual(entry.viaRecovery, NS); assert.strictEqual(entry.viaDevice, NS + ":dev1");
    const dev = await requestContext.run({ viaRecovery: NS }, () => h.app.store.createSecret(NS, "device", {}));
    assert.strictEqual(dev.entry.viaRecovery, undefined, "device entries are never tagged");
    await h.app.store.revokeSecret(NS, "api", entry.id);
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
    const made = log.filter(l => l.event === "secret.create"), gone = log.filter(l => l.event === "secret.revoke");
    assert.ok(made.some(l => l.id === entry.id && l.label === "via words"), "the create was audited with the entry's id");
    assert.ok(gone.some(l => l.id === entry.id && l.count === 1), "the revoke was audited");
  } finally { await h.close(); }
});
