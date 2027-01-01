"use strict";
/* Backup and restore of the data directory (package k-data; src/backup.js, server/README.md "Backups").

   BK-01  round trip: two libraries (one plain with a delta log, devices live and removed, API and capture tokens, an
          attachment; one encrypted with a setup key that retired its token), a shared space with a member: a server
          started on the restored folder serves all of it as before; files are 0600, the lock file is not copied
   BK-02  refusals, nothing changed: a damaged or incomplete backup, an unsafe path in backup.json, a running server
          (_server.lock names a live process; a stale lock, or one naming the tool itself, does not), a data directory with files in it unless --replace, which moves them aside
   BK-03  after a restore the plain delta log starts a new epoch: a device that synced after the backup falls back to the
          snapshot exchange, which uploads what the backup lacked; a second device then gets everything
   BK-04  the encrypted relay too: a device past the restored relay falls back (epoch); a sealed snapshot upload with ?vector
          on a relay whose etag is not data.json's starts a new epoch (regression: it kept the old one, src/delta.js onWrite)
   BK-05  command line: `trellis-sync-server backup | verify | restore` exit codes 0 / 1 / 2, and server.js dispatches them
          without starting a server
   Run: cd server && node --test test/backup.test.js */
const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const BK = require("../src/backup");
const { startApp, startSpaces, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-backup-test-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const tmp = name => path.join(root, (++n) + "-" + name);
const newCred = () => "tdv_" + crypto.randomBytes(32).toString("base64url");
const newId = () => crypto.randomBytes(16).toString("base64url");
const vq = v => Buffer.from(JSON.stringify(v)).toString("base64url");
const env2 = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
const batch = (node, seq, data = "c2VhbGVk") => ({ format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: Buffer.from(node + seq + data).toString("base64"), data, node, seq });
const silent = () => { const o = { lines: [], log: s => o.lines.push(s), error: s => o.lines.push(s) }; return o; };

/** Back up h's data directory and restore it into a new folder → {dir (the restored data directory), bk (the backup folder)}. */
async function roundTrip(h) {
  const r = await BK.backup(h.dataDir, tmp("dest"));
  const dir = tmp("restored");
  BK.restore(r.dir, dir);
  return { dir, bk: r.dir };
}
/** A server on an existing data directory (removed with the test root, not by close). */
async function serve(dir, env = {}) { return startApp(Object.assign({ TRELLIS_SYNC_DATA_DIR: dir }, env)); }

describe("backup and restore of the data directory", () => {
  test("BK-01 round trip: libraries, devices, tokens, attachments, a shared space and an encrypted library come back whole", async () => {
    const h = await startSpaces();
    let h2;
    try {
      const put = await h.api("PUT", "/v1/data", { body: snap("dev-a", { t1: task("t1", "Before the backup"), t2: task("t2", "Second", { status: "done" }) }) });
      assert.equal(put.status, 200);
      const keep = { id: newId(), credential: newCred(), name: "Laptop", platform: "test" };
      const lost = { id: newId(), credential: newCred(), name: "Old phone", platform: "test" };
      for (const d of [keep, lost]) assert.equal((await h.api("POST", "/v1/devices", { body: d })).status, 201);
      assert.equal((await h.api("DELETE", "/v1/devices/" + lost.id, { token: keep.credential })).status, 200);
      const api = await h.api("POST", "/v1/api-tokens", { body: { label: "Script", scopes: ["read", "library"] } }); assert.equal(api.status, 201, api.text);
      const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "Ring" } }); assert.equal(cap.status, 201);
      const blob = crypto.randomBytes(5000);
      assert.equal((await h.api("PUT", "/v1/attachments/tasks/t1/scan.bin", { raw: blob, headers: { "Content-Type": "application/octet-stream" } })).status < 300, true);
      // the second library: encrypted, its configured token retired by a setup key
      assert.equal((await h.api("PUT", "/v1/data", { token: TOKEN_B, body: env2 })).status, 200);
      const key = (await h.api("POST", "/v1/setup-key", { token: TOKEN_B, body: {} })).json.key;
      assert.ok(key, "a setup key");
      const sp = await h.mkSpace("Team");
      const m = await h.member(sp.spaceId, "editor");

      const bk = await BK.backup(h.dataDir, tmp("dest"));
      assert.ok(bk.settled && bk.files > 5, JSON.stringify(bk));
      const man = JSON.parse(fs.readFileSync(path.join(bk.dir, "backup.json"), "utf8"));
      const paths = man.files.map(f => f.path);
      for (const want of ["_secrets.json", "_spaces.json"]) assert.ok(paths.includes(want), want + " is in the backup");
      assert.ok(paths.some(p => /\/data\.json$/.test(p)) && paths.some(p => /\/attachments\//.test(p)), "namespaces and attachments");
      assert.ok(!paths.includes(BK.LOCK_FILE) && !paths.some(p => p.endsWith(".tmp")), "no lock or temporary files");
      for (const f of man.files) assert.equal(fs.statSync(path.join(bk.dir, "data", f.path)).mode & 0o777, 0o600, f.path + " is private");
      assert.equal(BK.verify(bk.dir).files, man.files.length);

      const dir = tmp("restored");
      const r = BK.restore(bk.dir, dir);
      assert.equal(r.files, man.files.length); assert.equal(r.movedAside, null);
      for (const f of man.files) if (!/delta\.json$/.test(f.path)) assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f.path))).digest("hex"), f.sha256, f.path);
      await h.close();
      h2 = await serve(dir, { TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
      const got = await h2.api("GET", "/v1/data");
      assert.deepEqual(Object.keys(got.json.tasks).sort(), ["t1", "t2"]); assert.equal(got.json.tasks.t1.title, "Before the backup");
      assert.equal((await h2.api("GET", "/v1/data", { token: keep.credential })).status, 200, "a device's own credential works");
      const gone = await h2.api("GET", "/v1/data", { token: lost.credential });
      assert.equal(gone.status, 401); assert.equal(gone.json.code, "device_removed", "a removed device stays removed");
      const list = (await h2.api("GET", "/v1/devices", { token: keep.credential })).json;
      assert.ok(JSON.stringify(list).includes("Laptop"), "the device list");
      assert.equal((await h2.api("POST", "/v1/capture", { token: cap.json.token, headers: { "Content-Type": "text/plain" }, raw: "After restore" })).status, 201, "the capture token");
      assert.ok((await h2.api("GET", "/v1/api-tokens")).json.tokens.some(t => t.label === "Script"), "the API token is listed");
      assert.equal((await h2.api("GET", "/v1/data", { token: api.json.token })).status, 200, "and reads with its scope");
      const att = await fetch(h2.base + "/v1/attachments/tasks/t1/scan.bin", { headers: { Authorization: "Bearer " + TOKEN_A } });
      assert.equal(att.status, 200); assert.ok(Buffer.from(await att.arrayBuffer()).equals(blob), "the attachment, byte for byte");
      assert.equal((await h2.api("GET", "/v1/data", { token: TOKEN_B })).status, 401, "the retired token stays retired");
      const enc = await h2.api("GET", "/v1/data", { token: key });
      assert.equal(enc.status, 200); assert.equal(enc.json.format, "trellis-sync-enc"); assert.equal(enc.json.data, env2.data, "the sealed copy, as it was");
      const view = await h2.api("GET", `/v1/spaces/${sp.spaceId}`, { token: m.token });
      assert.equal(view.status, 200, view.text); assert.equal(view.json.members.length, 2, "the shared space and its member");
    } finally { if (h2) await h2.close(); else await h.close().catch(() => {}); }
  });

  test("BK-02 refusals leave everything as it was; --replace moves the old contents aside", async () => {
    const h = await startApp();
    try {
      await h.api("PUT", "/v1/data", { body: snap("dev-a", { t1: task("t1", "One") }) });
      const bk = (await BK.backup(h.dataDir, tmp("dest"))).dir;
      const man = JSON.parse(fs.readFileSync(path.join(bk, "backup.json"), "utf8"));
      const f0 = path.join(bk, "data", man.files.find(f => /data\.json$/.test(f.path)).path);
      const good = fs.readFileSync(f0);
      // damaged
      fs.writeFileSync(f0, Buffer.concat([good, Buffer.from(" ")]));
      const empty = tmp("empty"); fs.mkdirSync(empty);
      assert.throws(() => BK.restore(bk, empty), /damaged/); assert.deepEqual(fs.readdirSync(empty), [], "nothing written");
      // incomplete
      fs.rmSync(f0); assert.throws(() => BK.verify(bk), /missing/);
      fs.writeFileSync(f0, good); BK.verify(bk);
      // an unsafe path
      const evil = tmp("evil"); fs.cpSync(bk, evil, { recursive: true });
      const em = JSON.parse(fs.readFileSync(path.join(evil, "backup.json"), "utf8")); em.files.push({ path: "../escape", size: 1, sha256: "0" });
      fs.writeFileSync(path.join(evil, "backup.json"), JSON.stringify(em));
      assert.throws(() => BK.restore(evil, empty), /unsafe path/);
      assert.throws(() => BK.verify(tmp("nothing")), /not a Trellis backup/);
      // a running server
      const live = tmp("live"); fs.mkdirSync(live); fs.writeFileSync(path.join(live, BK.LOCK_FILE), JSON.stringify({ pid: process.ppid }));
      assert.throws(() => BK.restore(bk, live), /running/); assert.deepEqual(fs.readdirSync(live), [BK.LOCK_FILE]);
      assert.ok(BK.liveServer(live), "the lock names a live process");
      // a lock naming the restoring process itself is stale (in a container both a killed server and the tool are pid 1)
      const self = tmp("self"); fs.mkdirSync(self); fs.writeFileSync(path.join(self, BK.LOCK_FILE), JSON.stringify({ pid: process.pid }));
      assert.equal(BK.liveServer(self), null); assert.equal(BK.restore(bk, self).files, man.files.length);
      // a lock left by a process that is gone does not block
      const stale = tmp("stale"); fs.mkdirSync(stale); fs.writeFileSync(path.join(stale, BK.LOCK_FILE), JSON.stringify({ pid: 2 ** 22 + 12345 }));
      assert.equal(BK.restore(bk, stale).files, man.files.length);
      // not empty
      const full = tmp("full"); fs.mkdirSync(full); fs.writeFileSync(path.join(full, "keep.txt"), "mine");
      assert.throws(() => BK.restore(bk, full), /not empty/); assert.deepEqual(fs.readdirSync(full), ["keep.txt"]);
      const r = BK.restore(bk, full, { replace: true });
      assert.ok(r.movedAside && fs.readFileSync(path.join(r.movedAside, "keep.txt"), "utf8") === "mine", "the old contents are kept aside");
      assert.ok(!fs.existsSync(path.join(full, "keep.txt")) && fs.readdirSync(full).includes("_secrets.json") === fs.existsSync(path.join(h.dataDir, "_secrets.json")));
    } finally { await h.close(); }
  });

  test("BK-03 the plain delta log starts a new epoch after a restore: a device past it re-uploads what the backup lacked", async () => {
    const DL = require("../vendor/sync-delta.js");
    const h = await startApp();
    let h2;
    try {
      // a device in the style of test/delta.test.js: snapshot exchange, then delta pushes
      const H = (ms, node) => ms.toString(36).padStart(9, "0") + "0000" + node;
      const mk = (hh, node) => ({ node, seq: 0, recs: {}, log: [], hh });
      const write = (D, rec) => { const prev = D.recs["tasks/" + rec.id]; const op = DL.opFor("tasks", rec.id, prev ? JSON.stringify(prev) : undefined, rec); D.recs["tasks/" + rec.id] = rec; D.log.push({ id: H(Date.now() + D.seq, D.node), at: Date.now(), node: D.node, seq: ++D.seq, ops: [op] }); };
      const push = D => D.hh.api("POST", "/v1/delta", { body: { v: 1, node: D.node, epoch: D.epoch, vector: D.vector || {}, entries: D.log.filter(e => e.seq > ((D.vector || {})[D.node] || 0)) } });
      const snapshot = async D => {
        const s = snap(D.node, Object.fromEntries(Object.values(D.recs).map(r => [r.id, r])));
        const put = await D.hh.api("PUT", "/v1/data?delta=" + D.node + ":" + D.seq, { body: s }); assert.equal(put.status, 200, put.text);
        D.epoch = put.json.delta.epoch; D.vector = put.json.delta.vector; return put;
      };
      const A = mk(h, "aaaa1");
      write(A, task("t1", "Before", { createdAt: 1, updatedAt: Date.now() })); await snapshot(A);
      write(A, task("t2", "Delta before", { createdAt: 1, updatedAt: Date.now() }));
      let r = await push(A); assert.equal(r.json.applied, 1); A.vector = r.json.vector;
      const oldEpoch = A.epoch;
      const bk = (await BK.backup(h.dataDir, tmp("dest"))).dir;
      write(A, task("t3", "Delta after the backup", { createdAt: 1, updatedAt: Date.now() }));
      r = await push(A); assert.equal(r.json.applied, 1); A.vector = r.json.vector;
      const dir = tmp("restored"); const res = BK.restore(bk, dir); assert.equal(res.logsReset, 1);
      await h.close();
      h2 = await serve(dir); A.hh = h2;
      r = await push(A);
      assert.equal(r.json.fallback, "epoch", "the device past the restored log is sent to the snapshot exchange: " + r.text);
      assert.notEqual(r.json.epoch, oldEpoch, "a new epoch");
      await snapshot(A);
      const got = (await h2.api("GET", "/v1/data")).json;
      assert.deepEqual(Object.keys(got.tasks).sort(), ["t1", "t2", "t3"], "the change from after the backup is back on the server");
      const B = mk(h2, "bbbb1"); const rb = await push(B);
      assert.equal(rb.json.fallback, "epoch"); assert.equal(rb.json.epoch, A.epoch, "a second device joins the same new epoch");
    } finally { if (h2) await h2.close(); else await h.close(); }
  });

  test("BK-04 the encrypted relay: a device past it falls back; a sealed upload with ?vector on a stale relay starts a new epoch", async () => {
    const h = await startApp();
    let h2, h3;
    try {
      const put = await h.api("PUT", "/v1/data?vector=" + vq({}), { body: env2 }); assert.equal(put.status, 200);
      const epoch = put.json.delta.epoch;
      const post = (hh, body) => hh.api("POST", "/v1/delta", { body: Object.assign({ v: 1, enc: true, epoch }, body) });
      assert.equal((await post(h, { node: "aaaa1", batch: batch("aaaa1", 1) })).json.applied, 1);
      const bk = (await BK.backup(h.dataDir, tmp("dest"))).dir;
      assert.equal((await post(h, { node: "aaaa1", vector: { aaaa1: 1 }, batch: batch("aaaa1", 2) })).json.applied, 1);
      const dir = tmp("restored"); BK.restore(bk, dir);
      const dir2 = tmp("restored"); BK.restore(bk, dir2);
      await h.close();
      // a device that sent seq 2 after the backup asks the restored relay
      h2 = await serve(dir);
      const r = await post(h2, { node: "aaaa1", vector: { aaaa1: 2 } });
      assert.equal(r.json.fallback, "epoch", "falls back to the snapshot exchange: " + r.text); assert.notEqual(r.json.epoch, epoch);
      // the first request is a sealed snapshot upload with ?vector (the device's compaction): it must not continue the old epoch
      h3 = await serve(dir2);
      const etag = (await h3.api("GET", "/v1/data")).headers.get("etag");
      const up = await h3.api("PUT", "/v1/data?vector=" + vq({ aaaa1: 2 }), { body: Object.assign({}, env2, { iv: "bmV3" }), headers: { "If-Match": etag } });
      assert.equal(up.status, 200, up.text);
      assert.notEqual(up.json.delta.epoch, epoch, "a new epoch: the restored relay's etag is not data.json's");
      const other = await post(h3, { node: "bbbb1", vector: { aaaa1: 1 } });
      assert.equal(other.json.fallback, "epoch", "a device on the old epoch is sent to the snapshot exchange, not handed batches from a relay that lost some");
    } finally { for (const x of [h2, h3]) if (x) await x.close(); if (!h2) await h.close().catch(() => {}); }
  });

  test("BK-05 command line: exit codes, and server.js runs the tool without starting a server", async () => {
    const h = await startApp();
    try {
      await h.api("PUT", "/v1/data", { body: snap("dev-a", { t1: task("t1", "One") }) });
      const dest = tmp("dest");
      let o = silent();
      assert.equal(await BK.main(["backup", dest, "--data-dir", h.dataDir], {}, o), 0, o.lines.join("\n"));
      const bk = path.join(dest, fs.readdirSync(dest)[0]);
      assert.equal(await BK.main(["verify", bk], {}, (o = silent())), 0); assert.match(o.lines[0], /backup OK/);
      assert.equal(await BK.main(["restore", bk, "--data-dir", h.dataDir], {}, (o = silent())), 1, "a data directory with files"); assert.match(o.lines.join(" "), /not empty/);
      assert.equal(await BK.main([], {}, (o = silent())), 2); assert.match(o.lines[0], /usage/);
      assert.equal(await BK.main(["restore", bk], { TRELLIS_SYNC_DATA_DIR: tmp("viaenv") }, (o = silent())), 0, "TRELLIS_SYNC_DATA_DIR names the data directory");
      const out = execFileSync(process.execPath, [path.join(__dirname, "..", "src", "server.js"), "verify", bk], { encoding: "utf8", timeout: 20000 });
      assert.match(out, /backup OK/);
    } finally { await h.close(); }
  });
});
