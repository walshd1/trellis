"use strict";
/* State files fail closed (src/durable-file.js readState, writeState; docs/OPERATIONS.md "Damaged state files").

   SF-01  readState: a missing file gives the default; a damaged one throws state_damaged naming the file (never its
          content), keeps a copy beside it and leaves the file in place; writeState writes mode 0600, no temporary left
   SF-02  _admin.json: a damaged file is not "no administrator": loadDb throws and the server refuses to start; the file
          is not overwritten
   SF-03  _saas.key: an unreadable or invalid key is never replaced by a new one
   SF-04  _epoch.json: a damaged epoch and fence file is not epoch 0, not fenced
   SF-05  _setup.json (retired configured tokens): a damaged file stops the server
   SF-06  billing.json: a damaged file is not "no billing state"
   SF-07  the control node's moves.json: a damaged file stops the control node
   SF-08  _transport.json and _untied-tokens.json: a damaged file throws; a fresh marker is written durably
   SF-09  every state write goes through one writer (SRV-05): a temporary entry left at the old fixed names
          (delta.json.promote.tmp, _backup-status.json.tmp) neither deletes a delta log nor loses the backup status
   Run: cd server && node --test test/state-file.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readState, writeState } = require("../src/durable-file");
const { loadConfig } = require("../src/config");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-state-file-"));
const DAMAGED = "{\"secret-looking\": \"do-not-echo-this\""; // cut short, as by a crash
const isDamaged = file => e => {
  assert.equal(e.code, "state_damaged");
  assert.ok(e.message.includes(file), "the error names the file");
  assert.ok(!e.message.includes("do-not-echo-this"), "the error carries no content");
  return true;
};
const copies = (dir, name) => fs.readdirSync(dir).filter(n => n.startsWith(name + ".damaged-"));
const appConfig = (dir, env = {}) => loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: "token-alpha-0123456789abcdef", TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_RATE_MAX: "0" }, env));

test("SF-01 readState: missing → default; damaged → state_damaged, a copy kept, the file left; writeState is atomic", () => {
  const dir = tmp(); const f = path.join(dir, "x.json");
  assert.deepEqual(readState(f, { missing: () => ({ fresh: true }) }), { fresh: true });
  assert.equal(readState(f), null);
  fs.writeFileSync(f, DAMAGED);
  assert.throws(() => readState(f, { missing: {} }), isDamaged(f));
  assert.equal(fs.readFileSync(f, "utf8"), DAMAGED, "the damaged file stays in place");
  const kept = copies(dir, "x.json"); assert.equal(kept.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, kept[0]), "utf8"), DAMAGED);
  assert.throws(() => readState(f), isDamaged(f)); assert.equal(copies(dir, "x.json").length, 1, "one copy per fault");
  fs.writeFileSync(f, JSON.stringify([1]));
  assert.throws(() => readState(f, { valid: j => !Array.isArray(j) }), isDamaged(f));
  fs.rmSync(f); fs.mkdirSync(f); // a folder where the file should be: a read error other than ENOENT
  assert.throws(() => readState(f, { missing: {} }), isDamaged(f));
  const g = path.join(dir, "sub", "y.json");
  writeState(g, "{\"a\":1}");
  assert.deepEqual(readState(g), { a: 1 });
  if (process.platform !== "win32") assert.equal(fs.statSync(g).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(g)), ["y.json"], "no temporary file left");
});

test("SF-02 a damaged _admin.json is refused, not read as \"no administrator\", and not overwritten", () => {
  const A = require("../src/admin");
  const dir = tmp(); const f = path.join(dir, "_admin.json");
  assert.deepEqual(Object.keys(A.loadDb(dir).admins), [], "missing: no administrator yet");
  fs.writeFileSync(f, DAMAGED);
  assert.throws(() => A.loadDb(dir), isDamaged(f));
  assert.throws(() => createApp(appConfig(dir), { logger: createLogger("silent") }), isDamaged(f), "the server refuses to start");
  assert.equal(fs.readFileSync(f, "utf8"), DAMAGED);
});

test("SF-03 an unreadable or invalid _saas.key is never replaced by a new key", () => {
  const { saasKey } = require("../src/accounts");
  const dir = tmp(); const f = path.join(dir, "_saas.key");
  const k1 = saasKey({ dataDir: dir }).toString();
  assert.match(k1, /^[A-Za-z0-9_-]{43,}$/); assert.equal(saasKey({ dataDir: dir }).toString(), k1, "made once");
  if (process.platform !== "win32") assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  fs.writeFileSync(f, "short");
  assert.throws(() => saasKey({ dataDir: dir }), isDamaged(f));
  assert.equal(fs.readFileSync(f, "utf8"), "short", "the key file is not replaced");
});

test("SF-04 a damaged _epoch.json is not read as epoch 0, not fenced", () => {
  const HA = require("../src/ha");
  const dir = tmp(); const f = path.join(dir, HA.EPOCH_FILE);
  assert.equal(HA.readEpochFile(dir).epoch, 0, "missing: epoch 0");
  HA.writeEpochFile(dir, { epoch: 4, fenced: { at: "2026-12-01T00:00:00.000Z", reason: "test", peerEpoch: 5 } });
  assert.equal(HA.effectiveRole(dir, "primary"), "fenced");
  fs.writeFileSync(f, DAMAGED);
  assert.throws(() => HA.readEpochFile(dir), isDamaged(f));
  assert.throws(() => HA.effectiveRole(dir, "primary"), isDamaged(f), "never \"primary\" from a damaged fence");
});

test("SF-05 a damaged _setup.json (retired configured tokens) stops the server", () => {
  const dir = tmp(); const f = path.join(dir, "_setup.json");
  fs.writeFileSync(f, DAMAGED);
  assert.throws(() => createApp(appConfig(dir), { logger: createLogger("silent") }), isDamaged(f));
  assert.equal(fs.readFileSync(f, "utf8"), DAMAGED);
});

test("SF-06 a damaged billing.json is not read as \"no billing state\"", async () => {
  const { startBilling } = require("./billing-helpers");
  const h = await startBilling();
  try {
    const c = await h.signup("payer@example.org");
    const f = path.join(h.app.store.nsDir(c.ns), "billing.json");
    assert.equal(await h.app.billing.stateOf("account", c.account.id), null, "missing: no billing state");
    fs.writeFileSync(f, DAMAGED);
    await assert.rejects(h.app.billing.stateOf("account", c.account.id), isDamaged(f));
    fs.writeFileSync(f, JSON.stringify({ v: 99 }));
    await assert.rejects(h.app.billing.stateOf("account", c.account.id), isDamaged(f));
  } finally { await h.close(); }
});

test("SF-07 a damaged moves.json stops the control node", () => {
  const { createControl, controlConfig } = require("../src/cluster/control");
  const dir = tmp(); const f = path.join(dir, "moves.json");
  fs.writeFileSync(f, DAMAGED);
  const cfg = controlConfig({ TRELLIS_PROXY_NODE_TOKEN: "node-token-0123456789abcdef0123456789", TRELLIS_CONTROL_DATA_DIR: dir, TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1" });
  assert.throws(() => createControl({ cfg }), isDamaged(f));
  assert.equal(fs.readFileSync(f, "utf8"), DAMAGED);
});

test("SF-08 _transport.json and _untied-tokens.json: damaged → refused; a new marker is written durably", () => {
  const { resolveSigV1 } = require("../src/transport-sec");
  const { createUntiedTokens } = require("../src/untied-tokens");
  const dir = tmp();
  assert.equal(resolveSigV1({ dataDir: dir }), false, "a new directory: v1 unsigned, decided now");
  assert.deepEqual(readState(path.join(dir, "_transport.json")).sigV1, false);
  fs.writeFileSync(path.join(dir, "_transport.json"), DAMAGED);
  assert.throws(() => resolveSigV1({ dataDir: dir }), isDamaged(path.join(dir, "_transport.json")));
  const store = { loadSecrets: async () => ({}) };
  const u = createUntiedTokens({ store, config: { dataDir: dir } }); u.mark && u.mark();
  fs.writeFileSync(path.join(dir, "_untied-tokens.json"), DAMAGED);
  assert.throws(() => createUntiedTokens({ store, config: { dataDir: dir } }), isDamaged(path.join(dir, "_untied-tokens.json")));
});

test("SF-09 a leftover temporary entry at the old fixed names neither deletes a delta log nor loses the backup status", async () => {
  const { markDeltaLogs } = require("../src/ha");
  const BK = require("../src/backup");
  const dir = tmp(), ns = path.join(dir, "a".repeat(64)), log = path.join(ns, "delta.json");
  fs.mkdirSync(ns); fs.writeFileSync(log, JSON.stringify({ etag: "e1", entries: [] }));
  fs.mkdirSync(log + ".promote.tmp"); // what a crashed or concurrent writer could leave at the old fixed name
  assert.equal(markDeltaLogs(dir), 1);
  assert.equal(JSON.parse(fs.readFileSync(log, "utf8")).etag, "restored:e1", "the delta log is marked, not deleted");
  fs.mkdirSync(path.join(dir, BK.STATUS_FILE + ".tmp"));
  (await BK.backup(dir, path.join(tmp(), "bk")));
  assert.ok(BK.lastBackupAt(dir), "the backup status is recorded");
  assert.deepEqual(fs.readdirSync(ns).filter(n => n.endsWith(".tmp") && n !== "delta.json.promote.tmp"), []);
});
