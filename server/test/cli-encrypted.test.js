"use strict";
// The command-line client on an end-to-end encrypted sync space (CLI-E-xx): data the app seals (app/js/sync/sync.js, its own
// Keyring) is read, edited and sealed again by the client, and the app's decrypt accepts the result (replay checks too).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp } = require("./helpers");
const { runCli, tmpConfig } = require("./cli-helpers");

const APP_SYNC = path.resolve(__dirname, "../../app/js/sync/sync.js");
const haveApp = fs.existsSync(APP_SYNC);
const PASS = "correct horse battery staple";
/** The cheapest Argon2id settings lib/kdf.js accepts (its LIMITS minimums). */
const MIN_ARGON = L => ({ name: "argon2id", m: L.mMin, t: L.tMin, p: L.pMin });

describe("CLI-E encrypted sync spaces", { skip: haveApp ? false : "the app (app/js/sync/sync.js) is not next to the server" }, () => {
  let h, S, ring, cfg;
  const now = Date.now();
  const task = (id, title, extra = {}) => Object.assign({ v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: now - 1000, updatedAt: now - 1000, deletedAt: null }, extra);
  const snap = tasks => ({ format: "trellis-sync", version: 1, deviceId: "app-1", deviceName: "Phone", savedAt: Date.now(), tasks, projects: {}, pages: {}, settings: {}, settingsMeta: {}, settingsTombstones: {}, tombstones: {} });
  async function appPut(s) { // the app seals and uploads (If-Match with the current etag once there is data)
    const env = JSON.parse(await ring.encode(JSON.stringify(s), { deviceId: "app-1", savedAt: s.savedAt }));
    const cur = await h.api("GET", "/v1/data");
    const r = await h.api("PUT", "/v1/data", { body: env, headers: cur.json && cur.json.format === "trellis-sync-enc" ? { "If-Match": cur.headers.get("etag") } : {} });
    assert.equal(r.status, 200, r.text);
    return env;
  }
  async function appRead() { // the app downloads and opens it with its own keyring (rollback checks included)
    const env = (await h.api("GET", "/v1/data")).json;
    assert.equal(env.format, "trellis-sync-enc");
    return S.parseSnapshot(await ring.decode(JSON.stringify(env)));
  }
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg, env: { TRELLIS_PASSPHRASE: PASS } }, o));

  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    S = require(APP_SYNC);
    ring = S.Keyring({ on: true }); await ring.unlock(PASS);
    await appPut(snap({ a1: task("a1", "Sealed task", { tags: ["home"], due: "2026-12-01" }), a2: task("a2", "Second sealed") }));
    assert.equal((await h.api("GET", "/v1/tasks")).status, 409, "the REST routes can't read it");
  });
  after(() => h.close());

  test("CLI-E-01 reads the app's sealed data (the 409 switches to the encrypted path) with the passphrase from the environment", async () => {
    const r = await cli(["--json", "list"]);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(JSON.parse(r.out).map(t => t.title).sort(), ["Sealed task", "Second sealed"]);
    const text = await cli(["list", "+home"]);
    assert.match(text.out, /Sealed task/); assert.doesNotMatch(text.out, /Second sealed/);
    assert.ok(!(r.out + r.err).includes(PASS));
  });

  test("CLI-E-02 add, done, modify and annotate are sealed again; the app's own decrypt accepts them", async () => {
    await cli(["list"]);
    let r = await cli(["add", "From", "the", "terminal", "+cli"]); assert.equal(r.code, 0, r.err);
    r = await cli(["--json", "list"]);
    const ws = JSON.parse(r.out);
    const sealed = ws.find(t => t.title === "Sealed task");
    assert.equal((await cli([String(sealed.wid), "done"])).code, 0);
    const second = ws.find(t => t.title === "Second sealed");
    r = await cli([String(second.wid), "modify", "priority:H", "+urgent"]); assert.equal(r.code, 0, r.err);
    r = await cli([String(second.wid), "annotate", "sealed note"]); assert.equal(r.code, 0, r.err);
    const s = await appRead();
    assert.equal(s.tasks.a1.status, "done");
    assert.equal(s.tasks.a2.priority, 3); assert.deepEqual(s.tasks.a2.tags, ["urgent"]); assert.equal(s.tasks.a2.comments[0].text, "sealed note");
    const added = Object.values(s.tasks).find(t => t.title === "From the terminal");
    assert.ok(added); assert.deepEqual(added.tags, ["cli"]);
    assert.equal(ring.lastMeta.deviceId.startsWith("cli-"), true, "sealed meta names the client as the writer");
    const env = (await h.api("GET", "/v1/data")).json;
    assert.equal(env.v, 2); assert.equal(env.salt, ring.salt, "the library keeps one salt");
    assert.ok(!JSON.stringify(env).includes("From the terminal"));
    r = await cli(["undo"]); assert.equal(r.code, 0, r.err + r.out);
    assert.equal((await appRead()).tasks.a2.comments.length, 0);
  });

  test("CLI-E-03 a write that races another device's upload (412) is merged with the app's merge and retried", async () => {
    await cli(["list"]);
    const cur = await appRead();
    let raced = false;
    const racing = async (url, init) => {
      if (!raced && init && init.method === "PUT" && String(url).includes("/v1/data")) {
        raced = true;
        const next = Object.assign({}, cur, { savedAt: Date.now(), tasks: Object.assign({}, cur.tasks, { p1: task("p1", "Added on the phone meanwhile", { createdAt: Date.now(), updatedAt: Date.now() }) }) });
        await appPut(next);
      }
      return fetch(url, init);
    };
    const r = await cli(["add", "Racing", "add"], { fetchImpl: racing });
    assert.equal(r.code, 0, r.err); assert.ok(raced);
    const titles = Object.values((await appRead()).tasks).map(t => t.title);
    assert.ok(titles.includes("Added on the phone meanwhile")); assert.ok(titles.includes("Racing add"));
  });

  test("CLI-E-04 a wrong passphrase is refused; --store-key keeps only the derived key (0600), never the passphrase", async () => {
    let r = await cli(["list"], { env: { TRELLIS_PASSPHRASE: "wrong passphrase" } });
    assert.equal(r.code, 3); assert.match(r.err, /passphrase is wrong/); assert.ok(!r.err.includes("wrong passphrase"));
    r = await cli(["list"], { env: { TRELLIS_PASSPHRASE: undefined } });
    assert.equal(r.code, 2); assert.match(r.err, /TRELLIS_PASSPHRASE/);
    r = await cli(["--store-key", "list"]); assert.equal(r.code, 0, r.err);
    const file = path.join(cfg, "config.json");
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const c = fs.readFileSync(file, "utf8");
    assert.ok(!c.includes(PASS)); assert.match(c, /"encKey"/);
    r = await cli(["--json", "list"], { env: { TRELLIS_PASSPHRASE: undefined } });
    assert.equal(r.code, 0, r.err);
    assert.equal((await cli(["key", "forget"])).code, 0);
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /"encKey"/);
  });

  test("CLI-E-05 an older sealed copy put back on the server (rollback / replay) is refused", async () => {
    const s = await appRead();
    const old = await appPut(Object.assign({}, s, { savedAt: Date.now() })); // a copy the phone wrote …
    assert.equal((await cli(["list"])).code, 0); // … that the client read
    await appPut(Object.assign({}, s, { savedAt: Date.now(), tasks: Object.assign({}, s.tasks, { n1: task("n1", "Newer", { createdAt: Date.now(), updatedAt: Date.now() }) }) }));
    assert.equal((await cli(["list"])).code, 0); // the client sees the newer copy
    const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
    assert.equal((await h.api("PUT", "/v1/data", { body: old, headers: { "If-Match": etag } })).status, 200); // someone with server access replays it
    const r = await cli(["list"]);
    assert.equal(r.code, 1); assert.match(r.err, /rolled back or replayed/);
  });
});

// Package l-crypto: Argon2id sync keys (app/lib/kdf.js, vendored as server/vendor/kdf.js with the hash-wasm build). The client
// reads and writes both PBKDF2 (above) and Argon2id data under the key it was sealed with, keeps the sealed key generation,
// and its stored key (--store-key) names the key-derivation settings.
describe("CLI-E Argon2id sync keys (l-crypto)", { skip: haveApp ? false : "the app (app/js/sync/sync.js) is not next to the server" }, () => {
  let h, S, ring, cfg;
  const now = Date.now();
  const task = (id, title) => ({ v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: now - 1000, updatedAt: now - 1000, deletedAt: null });
  const snap = tasks => ({ format: "trellis-sync", version: 1, deviceId: "app-2", deviceName: "Laptop", savedAt: Date.now(), tasks, projects: {}, pages: {}, settings: {}, settingsMeta: {}, settingsTombstones: {}, tombstones: {} });
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg, env: { TRELLIS_PASSPHRASE: PASS } }, o));
  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    S = require(APP_SYNC);
    // As the app's SyncEnc (auto), on a salt whose Argon2id settings are the cheapest the read side accepts (lib/kdf.js
    // LIMITS minimums), not the 64 MiB / 3-pass DEFAULT a new salt gets: every client run in these tests derives the key
    // again, and at the DEFAULT those derivations dominate the suite on a loaded machine. The paths are the same; the client
    // must keep these non-default settings (CLI-E-06, CLI-E-07), and the range check is CLI-E-08. The DEFAULT itself is
    // tested with the app's library (app/test/key-derivation.test.js).
    const L = require(path.resolve(__dirname, "../../app/lib/kdf.js")).LIMITS;
    ring = S.Keyring({ on: true, auto: true, salt: require("node:crypto").randomBytes(16).toString("base64"), kdf: MIN_ARGON(L) }); await ring.unlock(PASS);
    const env = JSON.parse(await ring.encode(JSON.stringify(snap({ g1: task("g1", "Argon sealed") })), { deviceId: "app-2", savedAt: Date.now() }));
    assert.deepEqual(env.kdf, MIN_ARGON(L));
    assert.equal((await h.api("PUT", "/v1/data", { body: env })).status, 200);
  });
  after(() => h.close());

  test("CLI-E-06 reads and writes Argon2id data; the app opens the result, same salt, settings and generation", async () => {
    let r = await cli(["--json", "list"]); assert.equal(r.code, 0, r.err);
    assert.deepEqual(JSON.parse(r.out).map(t => t.title), ["Argon sealed"]);
    r = await cli(["add", "Argon", "from", "the", "terminal"]); assert.equal(r.code, 0, r.err);
    const env = (await h.api("GET", "/v1/data")).json;
    assert.deepEqual(env.kdf, ring.kdf); assert.deepEqual(env.kdf, { name: "argon2id", m: 19456, t: 2, p: 1 }); assert.equal(env.salt, ring.salt);
    const s = S.parseSnapshot(await ring.decode(JSON.stringify(env)));
    assert.deepEqual(Object.values(s.tasks).map(t => t.title).sort(), ["Argon from the terminal", "Argon sealed"]);
    assert.equal(ring.lastMeta.gen, 0, "the sealed generation is kept");
  });

  test("CLI-E-07 --store-key keeps the Argon2id settings with the derived key; a wrong passphrase is refused", async () => {
    let r = await cli(["list"], { env: { TRELLIS_PASSPHRASE: "wrong passphrase" } });
    assert.equal(r.code, 3); assert.match(r.err, /passphrase is wrong/);
    r = await cli(["--store-key", "list"]); assert.equal(r.code, 0, r.err);
    const k = fs.readFileSync(path.join(cfg, "config.json"), "utf8");
    assert.ok(!k.includes(PASS)); assert.match(k, /"argon2id"/);
    r = await cli(["--json", "list"], { env: { TRELLIS_PASSPHRASE: undefined } }); assert.equal(r.code, 0, r.err);
    assert.equal((await cli(["key", "forget"])).code, 0);
  });

  test("CLI-E-08 settings outside the accepted range are refused before any derivation", async () => {
    const cur = await h.api("GET", "/v1/data");
    const bad = Object.assign({}, cur.json, { kdf: { name: "argon2id", m: 4194304, t: 3, p: 1 } });
    assert.equal((await h.api("PUT", "/v1/data", { body: bad, headers: { "If-Match": cur.headers.get("etag") } })).status, 200);
    const r = await cli(["list"]); assert.notEqual(r.code, 0); assert.match(r.err, /key-derivation settings/);
  });
});
