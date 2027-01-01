"use strict";
/* Stored integration credentials sealed at rest (src/sealed-secrets.js; state-of-the-art suggestion 3).

   SS-01  migrate: a data directory with plain credentials in every integration state file is sealed in place; a scan of
          the whole directory afterwards finds no token shape; the files keep mode 0600; no temporary file is left
   SS-02  each module's reading path opens what migrate sealed (the same values come back); plain values from an older
          server are read as they are; empty values stay empty
   SS-03  the sealing is the IMAP watcher's: the same key file and format, the namespace as additional data (a value
          moved to another library does not open)
   SS-04  a value that does not open (the key replaced) fails closed with code sealed_unreadable, without the value
   SS-05  a server started on the plain directory seals it on start (server.js startJobs), and the API still works
   SS-06  the thief's case (docs/ASSUMED-BREACH.md stage 6): with the key outside, a copy of the data directory opens nothing,
          and neither does the key from an older backup; the server still reads every value, the IMAP password too
   SS-07  the change-over: values open before, during and after it; a file that can't be read keeps the old key for the next
          start; a key inside the data directory, a bad key file and a missing folder are refused; hex and base64 keys work
   Run: cd server && node --test test/sealed-secrets.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const SS = require("../src/sealed-secrets");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sealed-"));
const NS = "a".repeat(64), NS2 = "b".repeat(64);
// credential shapes a scan must never find after the migration (GitHub, GitLab, Slack, JWT, Nextcloud app password, ...)
const TOK = {
  github: "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8",
  gitlab: "glpat-" + "x1Y2z3A4b5C6d7E8f9G0",
  refresh: "msrt-0.AAAAAbbbbbCCCCCdddddEEEEEfffff",
  access: "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.c2lnbmF0dXJlc2lnbmF0dXJl",
  nextcloud: "Abcde-Fghij-Klmno-Pqrst-Uvwxy",
  matrix: "syt_dXNlcg_" + "RaNdOmToKeNvAlUe12_3abcd",
  talk: "t".repeat(20) + "Talk-shared-secret-0123456789",
  slack: "0123456789abcdef0123456789abcdef",
  hook: "whsec-0123456789abcdefABCDEF",
  omni: "omni-ingest-secret-0123456789",
  google: "1//0gGoogleRefreshTokenValue-abcdefghijk",
};
const SHAPES = [/ghp_[A-Za-z0-9]{20,}/, /glpat-[\w-]{10,}/, /msrt-/, /eyJ[\w-]+\.eyJ/, /[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){4}/, /syt_/, /Talk-shared-secret/, /0123456789abcdef0123456789abcdef/, /whsec-/, /omni-ingest-secret/, /1\/\/0gGoogle/];

function plainDir() {
  const dir = tmp();
  for (const ns of [NS, NS2]) {
    const d = path.join(dir, ns); fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    const w = (name, obj) => fs.writeFileSync(path.join(d, name), JSON.stringify(obj), { mode: 0o600 });
    w("dav-accounts.json", { accounts: [{ id: "x1", kind: "nextcloud", server: "https://cloud.example", user: "pat", secret: TOK.nextcloud, calendars: [] }, { id: "x2", kind: "caldav", server: "https://dav.example", user: "pat", secret: "", calendars: [] }] });
    w("workspace.json", { microsoft: { accessToken: TOK.access, refreshToken: TOK.refresh, expiresAt: 1, account: { id: "m" } }, google: { accessToken: TOK.access, refreshToken: TOK.google }, notify: {} });
    w("integrations.json", { sources: [{ id: "s1", type: "github", token: TOK.github, refreshToken: "" }, { id: "s2", type: "gitlab", token: TOK.gitlab, refreshToken: TOK.refresh }] });
    w("chat-notify.json", { talk: { server: "https://cloud.example", conversation: "abc", secret: TOK.talk }, matrix: { homeserver: "https://m.example", room: "!r:m.example", accessToken: TOK.matrix } });
    w("omniproject.json", { notify: { on: true, secret: TOK.omni }, webhook: { secret: TOK.hook } });
    w("w10i.json", { push: { subs: [] }, hooks: { out: [{ id: "h1", url: "https://hooks.example/in", secret: TOK.hook }], before: { url: "https://before.example", secret: TOK.hook } }, slack: { url: "", signingSecret: TOK.slack } });
    w("data.json", { tasks: [], note: "no credential here" });
  }
  return dir;
}
/** Every file under dir → [relative path, text]. */
function scan(dir) {
  const out = [];
  (function go(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) go(p); else out.push([path.relative(dir, p), fs.readFileSync(p, "latin1")]); } })(dir);
  return out;
}

test("SS-01 migrate seals every plain credential; a scan finds no token shape; modes kept; no temporary left", async () => {
  const dir = plainDir();
  // the scan does find the shapes before (the test would be empty otherwise)
  const before = scan(dir).filter(([, t]) => SHAPES.some(r => r.test(t)));
  assert.ok(before.length >= 12, "the fixture holds plain credentials");
  const r = await SS.migrate({ dataDir: dir });
  assert.equal(r.files, 12);
  assert.ok(r.fields >= 24);
  for (const [rel, text] of scan(dir)) for (const re of SHAPES) assert.ok(!re.test(text), `${rel} still matches ${re}`);
  for (const [rel] of scan(dir)) {
    assert.ok(!/\.tmp$/.test(rel), "no temporary file left: " + rel);
    if (/\.json$/.test(rel) && !/data\.json$/.test(rel) && process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, rel)).mode & 0o777, 0o600, rel + " stays owner-only");
  }
  assert.equal(fs.statSync(path.join(dir, SS.KEY_FILE)).mode & 0o777, 0o600);
  // the second run has nothing left to do
  assert.deepEqual(await SS.migrate({ dataDir: dir }), { files: 0, fields: 0 });
});

test("SS-02 the reading path opens sealed values, keeps plain ones and empty ones", async () => {
  const dir = plainDir();
  const sealer = SS.sealerFor(dir);
  const read = name => JSON.parse(fs.readFileSync(path.join(dir, NS, name), "utf8"));
  // before the migration: a plain value is read as it is
  const plain = SS.openFields(read("dav-accounts.json"), NS, SS.SEALED_FILES["dav-accounts.json"].paths, sealer);
  assert.equal(plain.accounts[0].secret, TOK.nextcloud);
  await SS.migrate({ dataDir: dir });
  const raw = read("dav-accounts.json");
  assert.ok(SS.isSealed(raw.accounts[0].secret), "the field keeps its name and holds the sealed value");
  assert.equal(raw.accounts[1].secret, "", "an empty value stays empty");
  const want = { "dav-accounts.json": c => c.accounts[0].secret === TOK.nextcloud, "workspace.json": c => c.microsoft.refreshToken === TOK.refresh && c.google.refreshToken === TOK.google,
    "integrations.json": c => c.sources[0].token === TOK.github && c.sources[1].refreshToken === TOK.refresh, "chat-notify.json": c => c.talk.secret === TOK.talk && c.matrix.accessToken === TOK.matrix,
    "omniproject.json": c => c.notify.secret === TOK.omni && c.webhook.secret === TOK.hook, "w10i.json": c => c.hooks.out[0].secret === TOK.hook && c.hooks.before.secret === TOK.hook && c.slack.signingSecret === TOK.slack };
  for (const [name, ok] of Object.entries(want)) assert.ok(ok(SS.openFields(read(name), NS, SS.SEALED_FILES[name].paths, sealer)), name);
  // sealedText leaves the in-memory object plain
  const c = { accounts: [{ secret: "abc" }] };
  const text = SS.sealedText(c, NS, ["accounts.*.secret"], sealer);
  assert.equal(c.accounts[0].secret, "abc"); assert.ok(!text.includes("abc"));
});

test("SS-03 the IMAP sealing: the same key file and format; the namespace binds the value", async () => {
  const dir = tmp();
  const sealer = SS.sealerFor(dir);
  const s = sealer.seal(NS, "imap-app-password");
  assert.deepEqual(Object.keys(s).sort(), ["data", "iv", "tag", "v"]);
  assert.ok(fs.existsSync(path.join(dir, "_imap.key")));
  // the IMAP watcher of an app on this data directory opens it with its own unseal
  const { createImapWatch } = require("../src/imap-watch");
  const w = createImapWatch({ store: { nsDir: ns => path.join(dir, ns), withLock: (k, f) => f() }, service: {}, config: { dataDir: dir } });
  assert.equal(w.unseal(NS, s), "imap-app-password");
  assert.throws(() => SS.openFields({ x: s }, NS2, ["x"], sealer), e => e.code === "sealed_unreadable");
});

test("SS-04 a value that does not open fails closed and names no value", async () => {
  const dir = plainDir();
  await SS.migrate({ dataDir: dir });
  const raw = JSON.parse(fs.readFileSync(path.join(dir, NS, "integrations.json"), "utf8"));
  const other = SS.createSealer(tmp()); // another key
  assert.throws(() => SS.openFields(raw, NS, SS.SEALED_FILES["integrations.json"].paths, other, "integrations.json"), e => {
    assert.equal(e.code, "sealed_unreadable"); assert.match(e.message, /integrations\.json/); assert.ok(!e.message.includes("ghp_")); return true;
  });
});

test("SS-05 the server seals a plain data directory on start; the integrations API still answers", async () => {
  const { spawn } = require("node:child_process");
  const dir = plainDir();
  const token = "sealed-test-token-0123456789abcdef";
  const ns = require("node:crypto").createHash("sha256").update(token).digest("hex");
  const d = path.join(dir, ns); fs.mkdirSync(d, { mode: 0o700 });
  fs.writeFileSync(path.join(d, "integrations.json"), JSON.stringify({ sources: [{ id: "s1", type: "github", label: "gh", baseUrl: "", token: TOK.github, refreshToken: "" }] }), { mode: 0o600 });
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_TOKENS: token, TRELLIS_SYNC_PORT: "0", TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_LOG_LEVEL: "info", TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "3600000" });
  const p = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", b => { out += b; }); p.stderr.on("data", b => { out += b; });
  try {
    const t0 = Date.now();
    while (Date.now() - t0 < 15000 && !/sealed stored integration credentials/.test(out)) await new Promise(r => setTimeout(r, 50));
    assert.match(out, /sealed stored integration credentials/, out.slice(-2000));
    for (const re of SHAPES) assert.ok(!re.test(out), "the log names no credential");
    for (const [rel, text] of scan(dir)) for (const re of SHAPES) assert.ok(!re.test(text), `${rel} still matches ${re}`);
  } finally { p.kill(); }
});

/** Every sealed value of dir that opens with the 32 bytes of key. */
function opensWith(dir, key) {
  const crypto = require("node:crypto"), out = [];
  for (const ns of [NS, NS2]) for (const f of fs.readdirSync(path.join(dir, ns))) JSON.parse(fs.readFileSync(path.join(dir, ns, f), "utf8"), (k, v) => {
    if (SS.isSealed(v)) try { const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(v.iv, "base64")); d.setAAD(Buffer.from(ns)); d.setAuthTag(Buffer.from(v.tag, "base64")); out.push(d.update(Buffer.from(v.data, "base64"), undefined, "utf8") + d.final("utf8")); } catch (e) { /* another key */ }
    return v;
  });
  return out.sort();
}
/** A plain directory sealed by a server that keeps the key inside, an IMAP password included. */
async function sealedDir() {
  const dir = plainDir(); await SS.migrate({ dataDir: dir }); const s = SS.createSealer(dir);
  fs.writeFileSync(path.join(dir, NS, "imap.json"), JSON.stringify({ host: "imap.example", secret: s.seal(NS, "mail-password") }), { mode: 0o600 });
  return { dir, oldKey: fs.readFileSync(path.join(dir, "_imap.key")) };
}

test("SS-06 a copy of the data directory opens nothing when the key is elsewhere", async () => {
  const { dir, oldKey } = await sealedDir(), away = tmp(), file = path.join(away, "seal.key"); const all = opensWith(dir, oldKey); assert.ok(all.length > 8 && all.includes("mail-password") && all.includes(TOK.github), "before: the stolen folder opens everything");
  SS.sealerFor(dir).keepKeyIn(file); await SS.reseal({ dataDir: dir });
  assert.equal(fs.existsSync(path.join(dir, "_imap.key")), false); assert.equal(fs.statSync(file).size, 32); if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(opensWith(dir, oldKey), [], "the key of an older backup opens nothing any more"); assert.deepEqual(opensWith(dir, fs.readFileSync(file)), all, "the server still has every value");
  const key = fs.readFileSync(file); for (const f of fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isFile())) assert.ok(!fs.readFileSync(path.join(dir, f)).includes(key), f);
  assert.deepEqual(await SS.reseal({ dataDir: dir }), { files: 0, fields: 0 }, "once");
  fs.rmSync(dir, { recursive: true }); fs.rmSync(away, { recursive: true });
});

test("SS-07 changing over, and what is refused", async () => {
  const { dir, oldKey } = await sealedDir(), away = tmp(), file = path.join(away, "seal.key"), all = opensWith(dir, oldKey), before = JSON.parse(fs.readFileSync(path.join(dir, NS, "imap.json"), "utf8")).secret;
  for (const f of [path.join(dir, "k"), path.join(dir, "..", path.basename(dir), "k"), dir]) assert.throws(() => SS.createSealer(dir).keepKeyIn(f), /outside the data directory/);
  fs.writeFileSync(path.join(away, "bad"), "short"); assert.throws(() => SS.createSealer(dir).keepKeyIn(path.join(away, "bad")), /no sealing key/); assert.throws(() => SS.createSealer(dir).keepKeyIn(path.join(away, "no-folder", "k")), /ENOENT/);
  const s = SS.sealerFor(dir); s.keepKeyIn(file); assert.equal(s.unseal(NS, before), "mail-password", "opens before it is sealed again"); assert.throws(() => s.unseal(NS2, before), "another library's still does not");
  const broken = path.join(dir, NS2, "integrations.json"), good = fs.readFileSync(broken); fs.rmSync(broken); fs.mkdirSync(broken); await SS.reseal({ dataDir: dir });
  assert.ok(fs.existsSync(path.join(dir, "_imap.key")), "one file could not be read: the old key stays"); fs.rmdirSync(broken); fs.writeFileSync(broken, good);
  await SS.reseal({ dataDir: dir }); assert.equal(fs.existsSync(path.join(dir, "_imap.key")), false); assert.deepEqual(opensWith(dir, fs.readFileSync(file)), all);
  const k = fs.readFileSync(file); for (const [n, t] of [["hex", k.toString("hex") + "\n"], ["b64", k.toString("base64")]]) { fs.writeFileSync(path.join(away, n), t); const x = SS.createSealer(dir); x.keepKeyIn(path.join(away, n)); assert.ok(x.key().equals(k), n); }
  fs.rmSync(dir, { recursive: true }); fs.rmSync(away, { recursive: true });
});
