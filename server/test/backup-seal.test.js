"use strict";
/* Sealed backups (src/backup-seal.js, src/backup.js; docs/ASSUMED-BREACH.md stage 6).
   BSL-01 the thief's case: a stolen sealed backup shows no content, no library or file name and no sealing key; the server's own
          data directory and the public key don't open it
   BSL-02 backup-key, backup, verify, restore on the command line: the same files come back; nothing opened is left behind
   BSL-03 a changed, swapped, cut or missing file, another key and a path out of the folder are refused, and change nothing
   BSL-04 a file larger than one piece, an empty one and one that changes while it is copied
   Run: cd server && node --test test/backup-seal.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const BK = require("../src/backup"), SEAL = require("../src/backup-seal");

const NS = "ab".repeat(32);
function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bsl-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const data = path.join(dir, "data");
  fs.mkdirSync(path.join(data, NS, "attachments"), { recursive: true });
  fs.writeFileSync(path.join(data, NS, "data.json"), JSON.stringify({ tasks: [{ title: "Divorce lawyer" }] })); fs.writeFileSync(path.join(data, NS, "attachments", "payslip"), "salary 1234"); fs.writeFileSync(path.join(data, "_imap.key"), crypto.randomBytes(32)); fs.writeFileSync(path.join(data, "empty.json"), "");
  return { dir, data };
}
const walk = (d, r = "") => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d, path.join(r, e.name)) : [path.join(r, e.name)])).sort();
const content = d => Object.fromEntries(walk(d).filter(f => f !== BK.STATUS_FILE).map(f => [f, fs.readFileSync(path.join(d, f)).toString("hex")]));
const io = () => { const o = []; return { o, log: s => o.push(s), error: s => o.push(s) }; };

test("BSL-01 a stolen sealed backup shows nothing", async t => {
  const { dir, data } = world(t), k = SEAL.newKey(), b = await BK.backup(data, path.join(dir, "b"), { seal: k.publicKey });
  const all = walk(b.dir), text = all.map(f => f + "\n" + fs.readFileSync(path.join(b.dir, f), "latin1")).join("\n"), key = fs.readFileSync(path.join(data, "_imap.key"), "latin1");
  for (const s of ["Divorce", "salary", "payslip", NS, "data.json", "attachments", key]) assert.ok(!text.includes(s), "not in it: " + s.slice(0, 20));
  assert.equal(all.length, b.files + 2); assert.ok(!all.some(f => /^data/.test(f)), "no plain copy beside it");
  for (const x of [k.publicKey, SEAL.newKey().privateKey, "tbks_" + Buffer.from(key, "latin1").toString("base64url"), ""]) await assert.rejects(SEAL.openInto(b.dir, x, path.join(dir, "x")), /key/);
  assert.equal(fs.existsSync(path.join(dir, "x")), false);
});

test("BSL-02 on the command line, there and back", async t => {
  const { dir, data } = world(t), before = content(data), keyFile = path.join(dir, "k"), lines = [];
  assert.equal(await SEAL.main(["new", keyFile], { out: s => lines.push(s), err: () => {} }), 0); assert.match(lines[0], /^tbk_/); assert.ok(!lines.join().includes("tbks_"), "the private key is not printed");
  if (process.platform !== "win32") assert.equal(fs.statSync(keyFile).mode & 0o777, 0o600);
  assert.equal(await SEAL.main(["new", keyFile], { out: () => {}, err: () => {} }), 1, "never over an existing key"); assert.equal(await SEAL.main([], { err: () => {} }), 2);
  let c = io(); assert.equal(await BK.main(["backup", path.join(dir, "b"), "--data-dir", data], { TRELLIS_SYNC_BACKUP_KEY: lines[0], TRELLIS_SYNC_SEAL_KEY_FILE: "/run/secrets/seal" }, c), 0); assert.match(c.o.join("\n"), /sealed backup written/); assert.match(c.o.join("\n"), /is not in this backup/);
  const b = path.join(dir, "b", fs.readdirSync(path.join(dir, "b"))[0]);
  c = io(); assert.equal(await BK.main(["verify", b], {}, c), 1); assert.match(c.o.join(), /--key/);
  const tmp = new Set(fs.readdirSync(os.tmpdir())); c = io(); assert.equal(await BK.main(["verify", b, "--key", keyFile], {}, c), 0, c.o.join()); assert.match(c.o.join(), /backup OK/);
  const back = path.join(dir, "restored", "data"); c = io(); assert.equal(await BK.main(["restore", b, "--data-dir", back, "--key", keyFile], {}, c), 0, c.o.join());
  assert.deepEqual(content(back), before); assert.deepEqual(fs.readdirSync(path.join(dir, "restored")), ["data"], "the opened copy is gone"); assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(f => f.startsWith(".trellis-open-") && !tmp.has(f)), []);
});

test("BSL-03 what was changed is refused", async t => {
  const { dir, data } = world(t), k = SEAL.newKey(), keyFile = path.join(dir, "k"); fs.writeFileSync(keyFile, k.privateKey); let n = 0;
  const tamper = async (fn, re) => {
    const b = (await BK.backup(data, path.join(dir, "b" + ++n), { seal: k.publicKey })).dir, files = path.join(b, "files"), list = fs.readdirSync(files).filter(f => f !== "index").map(f => path.join(files, f)).sort((x, y) => fs.statSync(y).size - fs.statSync(x).size);
    await fn(list, b, files); const to = path.join(dir, "r" + n, "data"), c = io(); assert.equal(await BK.main(["restore", b, "--data-dir", to, "--key", keyFile], {}, c), 1, c.o.join()); assert.match(c.o.join(), re); assert.equal(fs.existsSync(to), false, "nothing was restored"); assert.deepEqual(fs.readdirSync(path.dirname(to)), []);
  };
  const flip = (f, at) => { const x = fs.readFileSync(f); x[at < 0 ? x.length + at : at] ^= 1; fs.writeFileSync(f, x); };
  for (const at of [0, 14, -1]) await tamper(l => flip(l[0], at), /damaged/);
  await tamper((l, b, f) => flip(path.join(f, "index"), 40), /damaged/);
  await tamper(l => { const x = fs.readFileSync(l[0]); fs.copyFileSync(l[1], l[0]); fs.writeFileSync(l[1], x); }, /damaged/);
  await tamper(l => fs.truncateSync(l[0], fs.statSync(l[0]).size - 1), /damaged/); await tamper(l => fs.truncateSync(l[0], 5), /damaged/); await tamper(l => fs.rmSync(l[0]), /missing/);
  await tamper((l, b) => { const f = path.join(b, "backup.json"), j = JSON.parse(fs.readFileSync(f)); j.epk = SEAL.newKey().publicKey.slice(4); fs.writeFileSync(f, JSON.stringify(j)); }, /damaged/);
  // a backup made by someone else who has the public key: it opens, and a path out of the folder is still refused
  await tamper(async (l, b) => { fs.rmSync(b, { recursive: true }); const w = SEAL.sealer(b, k.publicKey); await w.put(keyFile, "../../evil"); await w.finish({ format: "trellis-backup", v: 1, files: [{ path: "../../evil", size: 1, sha256: "x" }] }); }, /unsafe path/);
  assert.ok(!walk(dir).some(f => /evil/.test(f)));
});

test("BSL-04 sizes, and a file that changes", async t => {
  const { dir, data } = world(t), k = SEAL.newKey(), big = crypto.randomBytes((1 << 20) * 2 + 12345); fs.writeFileSync(path.join(data, NS, "attachments", "big"), big);
  const b = await BK.backup(data, path.join(dir, "b"), { seal: k.publicKey }), into = path.join(dir, "o"); await SEAL.openInto(b.dir, k.privateKey, into);
  assert.ok(fs.readFileSync(path.join(into, "data", NS, "attachments", "big")).equals(big)); assert.equal(fs.statSync(path.join(into, "data", "empty.json")).size, 0); assert.equal(BK.verify(into).files, b.files);
  const w = SEAL.sealer(path.join(dir, "w"), k.publicKey), f = path.join(dir, "f"); fs.writeFileSync(f, "one"); await w.put(f, "a"); fs.writeFileSync(f, "two"); await w.put(f, "a"); await w.put(f, "gone"); await w.drop("gone"); await w.finish({ files: [{ path: "a" }] });
  await SEAL.openInto(path.join(dir, "w"), k.privateKey, path.join(dir, "w2")); assert.equal(fs.readFileSync(path.join(dir, "w2", "data", "a"), "utf8"), "two"); assert.equal(fs.readdirSync(path.join(dir, "w", "files")).length, 2);
});
