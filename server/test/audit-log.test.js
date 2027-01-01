"use strict";
/* The hash-chained audit log (package l-auth; src/audit-log.js, src/backup.js, src/admin.js audit routes;
   docs/SECURITY-MODEL.md §4 "Audit log tampering").

   LU-01  entries: seq, time, actor, coarse IP, action, target, result, prev, h; mode 0600; the chain verifies; the admin
          route filters and verifies it
   LU-02  verify finds an edited line, a deleted line, an inserted line, a moved line and lines cut from the end
   LU-03  rotation by size keeps the chain across files; files rotated away leave a chain "anchored after rotation";
          keep 0 carries the chain in the head file
   LU-04  lines written before this format (no hash) are counted, not checked; an unchained line after the chain started is
          an error
   LU-05  no secret reaches the audit log: tokens, setup keys, passwords, TOTP secrets and codes, recovery codes, session
          tokens; a secret passed by mistake is scrubbed (src/log.js)
   LU-06  backup and restore carry the audit files; the backup's verify checks the chain (exit 1 when broken)
   LU-07  `trellis-sync-server audit verify` exit codes
   LU-08  a failed write: the caller goes on; one error line (code and place) and trellis_audit_write_failures_total
   Run: cd server && node --test test/audit-log.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const { loadConfig } = require("../src/config");
const AL = require("../src/audit-log");
const BK = require("../src/backup");
const TOTP = require("../src/totp");
const { requestContext } = require("../src/security");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-l-audit-"));
const lines = (dir, f = "_audit.log") => fs.readFileSync(path.join(dir, f), "utf8").trim().split("\n");
const writeLines = (dir, l, f = "_audit.log") => fs.writeFileSync(path.join(dir, f), l.join("\n") + "\n");
/** A data dir with n audit entries written through createAudit. */
function seeded(n = 6, env = {}) {
  const dir = tmp();
  const audit = AL.createAudit(loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir }, env)), null);
  for (let i = 0; i < n; i++) audit("secret.create", { kind: "api", id: "id" + i, target: "api:id" + i });
  return { dir, audit };
}
const PW = "correct horse battery";

test("LU-01 entries carry who, where, what and the chain; the admin route lists and verifies", async () => {
  const dir = tmp();
  try {
    const audit = AL.createAudit(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir }), null);
    requestContext.run({ ip: "203.0.113.77", ua: "test-agent", actor: "device:abc" }, () => audit("device.remove", { ns: "f".repeat(64), id: "abc", target: "device:abc" }));
    audit("admin.signin", { result: "fail", reason: "password" });
    const [a, b] = lines(dir).map(l => JSON.parse(l));
    assert.equal(a.seq, 1); assert.equal(a.event, "device.remove"); assert.equal(a.actor, "device:abc"); assert.equal(a.ip, "203.0.113.0/24"); assert.equal(a.ua, "test-agent");
    assert.equal(a.result, "ok"); assert.equal(a.target, "device:abc"); assert.equal(a.ns, "ffffffffffff"); assert.equal(a.prev, AL.GENESIS); assert.match(a.h, /^[a-f0-9]{64}$/);
    assert.equal(b.seq, 2); assert.equal(b.prev, a.h); assert.equal(b.result, "fail"); assert.equal(b.actor, "server");
    assert.ok(Object.keys(a).indexOf("h") === Object.keys(a).length - 1, "h is the last field");
    if (process.platform !== "win32") for (const f of ["_audit.log", "_audit.head"]) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o077, 0, f + " mode 0600");
    const v = AL.verify(dir); assert.equal(v.ok, true, JSON.stringify(v.errors)); assert.equal(v.entries, 2); assert.equal(v.anchored, "start");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "_audit.head"), "utf8")), { seq: 2, h: b.h });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  // through the server: the admin's view, filtered
  const h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  try {
    await h.api("POST", "/v1/api-tokens", { body: { label: "bot", scopes: ["read"] } });
    const b = await h.api("POST", "/admin/api/bootstrap", { token: null, body: { setupKey: TOKEN_A, name: "alice", password: PW, bearer: true } });
    const n = await h.api("POST", "/admin/api/totp/new", { token: b.json.token, body: {} });
    const c = await h.api("POST", "/admin/api/totp/confirm", { token: b.json.token, body: { code: TOTP.totp(TOTP.base32Decode(n.json.secret), Date.now()) } });
    await h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: "wrong password!" } });
    const S = c.json.token;
    const all = await h.api("GET", "/admin/api/audit", { token: S });
    const ev = all.json.entries.map(e => e.event);
    for (const e of ["secret.create", "setup-key.use", "admin.create", "admin.mfa-enrol", "admin.signin"]) assert.ok(ev.includes(e), e + " in " + ev.join(","));
    assert.ok(all.json.entries[0].seq > all.json.entries[all.json.entries.length - 1].seq, "newest first");
    const fails = await h.api("GET", "/admin/api/audit?result=fail", { token: S });
    assert.ok(fails.json.entries.length >= 1 && fails.json.entries.every(e => e.result === "fail"));
    const adm = await h.api("GET", "/admin/api/audit?action=admin.&limit=2", { token: S });
    assert.equal(adm.json.entries.length, 2); assert.ok(adm.json.entries.every(e => e.event.startsWith("admin.")));
    const tok = await h.api("GET", "/admin/api/audit?actor=token:", { token: S });
    assert.ok(tok.json.entries.length >= 1 && tok.json.entries.every(e => e.actor.startsWith("token:")));
    const v = await h.api("GET", "/admin/api/audit/verify", { token: S }); assert.equal(v.json.ok, true); assert.ok(v.json.entries >= 5);
    assert.equal((await h.api("GET", "/admin/api/audit", { token: TOKEN_A })).status, 401, "a library token cannot read it");
  } finally { await h.close(); }
});

test("LU-02 verify finds edited, deleted, inserted, moved and cut lines", () => {
  const cases = {
    edited: l => { l[2] = l[2].replace('"id":"id2"', '"id":"idX"'); return l; },
    deleted: l => { l.splice(2, 1); return l; },
    inserted: l => { const o = JSON.parse(l[2]); o.id = "forged"; l.splice(3, 0, JSON.stringify(o)); return l; },
    "inserted unchained": l => { l.splice(3, 0, JSON.stringify({ t: new Date().toISOString(), event: "secret.create" })); return l; },
    moved: l => { const x = l[1]; l[1] = l[3]; l[3] = x; return l; },
    "cut at the end": l => l.slice(0, 4),
    "not JSON": l => { l[1] = "{oops"; return l; },
  };
  for (const [name, fn] of Object.entries(cases)) {
    const { dir } = seeded(6);
    try {
      assert.equal(AL.verify(dir).ok, true);
      writeLines(dir, fn(lines(dir)));
      const v = AL.verify(dir);
      assert.equal(v.ok, false, name + " is noticed"); assert.ok(v.errors.length >= 1);
      if (name === "edited") assert.match(v.errors[0].problem, /hash mismatch/);
      if (name === "deleted") assert.match(v.errors.map(e => e.problem).join(" "), /does not follow/);
      if (name === "cut at the end") assert.match(v.errors[0].problem, /head names entry 6/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  // the head file removed as well as the tail: the remaining chain is consistent (documented limit: keep a copy elsewhere)
  const { dir } = seeded(6);
  try { writeLines(dir, lines(dir).slice(0, 4)); fs.rmSync(path.join(dir, "_audit.head")); assert.equal(AL.verify(dir).ok, true); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("LU-03 rotation keeps the chain across files", () => {
  const { dir, audit } = seeded(40, { TRELLIS_SYNC_AUDIT_MAX_BYTES: "1200", TRELLIS_SYNC_AUDIT_KEEP: "50" });
  try {
    const files = AL.auditFiles(dir); assert.ok(files.length >= 4, "several files: " + files.join(","));
    const v = AL.verify(dir); assert.equal(v.ok, true, JSON.stringify(v.errors)); assert.equal(v.entries, 40); assert.equal(v.anchored, "start");
    const first = JSON.parse(lines(dir, "_audit.log")[0]); const prevFile = lines(dir, "_audit.log.1"); const lastOfPrev = JSON.parse(prevFile[prevFile.length - 1]);
    assert.equal(first.prev, lastOfPrev.h, "the new file's first line names the old file's last"); assert.equal(first.seq, lastOfPrev.seq + 1);
    // editing a line in an older file is still found
    const name = files[1]; const l = lines(dir, name); l[0] = l[0].replace('"kind":"api"', '"kind":"cap"'); writeLines(dir, l, name);
    assert.equal(AL.verify(dir).ok, false);
    // a deleted whole middle file breaks the chain
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const s2 = seeded(40, { TRELLIS_SYNC_AUDIT_MAX_BYTES: "1200", TRELLIS_SYNC_AUDIT_KEEP: "50" });
  try { fs.rmSync(path.join(s2.dir, "_audit.log.2")); assert.equal(AL.verify(s2.dir).ok, false, "a missing middle file is noticed"); }
  finally { fs.rmSync(s2.dir, { recursive: true, force: true }); }
  const s3 = seeded(40, { TRELLIS_SYNC_AUDIT_MAX_BYTES: "1200", TRELLIS_SYNC_AUDIT_KEEP: "2" });
  try {
    assert.deepEqual(AL.auditFiles(s3.dir), ["_audit.log.2", "_audit.log.1", "_audit.log"]);
    const v = AL.verify(s3.dir); assert.equal(v.ok, true, JSON.stringify(v.errors)); assert.equal(v.anchored, "rotated", "older files rotated away: the chain starts after them");
    assert.equal(JSON.parse(lines(s3.dir).pop()).seq, 40, "seq goes on");
  } finally { fs.rmSync(s3.dir, { recursive: true, force: true }); }
  const s4 = seeded(30, { TRELLIS_SYNC_AUDIT_MAX_BYTES: "1200", TRELLIS_SYNC_AUDIT_KEEP: "0" });
  try {
    assert.deepEqual(AL.auditFiles(s4.dir), ["_audit.log"]);
    const first = JSON.parse(lines(s4.dir)[0]); assert.notEqual(first.prev, AL.GENESIS, "keep 0: the head file carried the chain on"); assert.ok(first.seq > 1);
    assert.equal(AL.verify(s4.dir).ok, true);
  } finally { fs.rmSync(s4.dir, { recursive: true, force: true }); }
});

test("LU-04 legacy lines before the chain", () => {
  const dir = tmp();
  try {
    const legacy = [{ t: "2026-01-01T00:00:00.000Z", event: "secret.create", kind: "api", id: "old1", ip: "127.0.0.1" }, { t: "2026-01-02T00:00:00.000Z", event: "secret.revoke", kind: "api", id: "old1" }];
    writeLines(dir, legacy.map(x => JSON.stringify(x)));
    const audit = AL.createAudit(loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir }), null);
    audit("setup-key.rotate", { ns: "a".repeat(64) }); audit("device.add", { id: "d1" });
    const v = AL.verify(dir); assert.equal(v.ok, true, JSON.stringify(v.errors)); assert.equal(v.legacy, 2); assert.equal(v.entries, 2);
    assert.equal(JSON.parse(lines(dir)[2]).prev, AL.GENESIS, "the chain starts after the older lines");
    const l = lines(dir); l.push(JSON.stringify(legacy[0])); writeLines(dir, l);
    assert.match(AL.verify(dir).errors[0].problem, /without a hash after the chain started/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("LU-05 no secret reaches the audit log", async () => {
  const h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
  const secrets = [TOKEN_A, PW];
  try {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "bot", scopes: ["read"] } }); secrets.push(api.json.token);
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } }); secrets.push(cap.json.token);
    const cal = await h.api("POST", "/v1/calendar-feed"); secrets.push(cal.json.calendar.url.split("/").pop().replace(".ics", ""));
    const cred = "tdv_" + crypto.randomBytes(32).toString("base64url"); secrets.push(cred);
    await h.api("POST", "/v1/devices", { body: { id: crypto.randomBytes(16).toString("base64url"), credential: cred, name: "Phone" } });
    await h.api("POST", "/admin/api/bootstrap", { token: null, body: { setupKey: "wrong-setup-key-" + "z".repeat(20), name: "alice", password: PW } });
    const b = await h.api("POST", "/admin/api/bootstrap", { token: null, body: { setupKey: TOKEN_A, name: "alice", password: PW, bearer: true } }); secrets.push(b.json.token);
    const n = await h.api("POST", "/admin/api/totp/new", { token: b.json.token, body: {} }); secrets.push(n.json.secret);
    const code1 = TOTP.totp(TOTP.base32Decode(n.json.secret), Date.now()); secrets.push(code1);
    const c = await h.api("POST", "/admin/api/totp/confirm", { token: b.json.token, body: { code: code1 } }); secrets.push(c.json.token, ...c.json.recoveryCodes, ...c.json.recoveryCodes.map(x => x.replace("-", "")));
    await h.api("POST", "/admin/api/login", { token: null, body: { name: PW, password: "typed the password as the name" } }); secrets.push("typed the password as the name");
    const l = await h.api("POST", "/admin/api/login", { token: null, body: { name: "alice", password: PW, bearer: true } }); secrets.push(l.json.token);
    await h.api("POST", "/admin/api/login/mfa", { token: l.json.token, body: { code: "999999" } }); secrets.push("999999");
    const m = await h.api("POST", "/admin/api/login/mfa", { token: l.json.token, body: { recovery: c.json.recoveryCodes[0] } }); secrets.push(m.json.token);
    const k = await h.api("POST", `/admin/api/libraries/${crypto.createHash("sha256").update(TOKEN_A).digest("hex")}/setup-key`, { token: m.json.token, body: { confirm: true } }); secrets.push(k.json.key);
    // a caller that passes a secret by mistake: scrubbed before it is written
    const AU = AL.createAudit(h.config, null); AU("config.change", { note: `Bearer ${TOKEN_A} and ${api.json.token} and ?token=abcdefgh123` });
    const text = AL.auditFiles(h.dataDir).map(f => fs.readFileSync(path.join(h.dataDir, f), "utf8")).join("") + fs.readFileSync(path.join(h.dataDir, "_audit.head"), "utf8");
    for (const s of secrets) assert.ok(s && !text.includes(s), "the audit log holds no " + String(s).slice(0, 6) + "…");
    assert.match(text, /<redacted>/, "the mistaken secret was masked");
    for (const ev of ["setup-key.use", "admin.signin", "admin.mfa", "admin.recovery-used", "setup-key.rotate", "device.add", "secret.create"]) assert.match(text, new RegExp(`"event":"${RegExp.escape(ev)}"`), ev);
    assert.equal(AL.verify(h.dataDir).ok, true);
  } finally { await h.close(); }
});

test("LU-06 backup and restore carry the audit files; verify checks the chain", async () => {
  const { dir } = seeded(8);
  const dest = tmp(), target = tmp();
  const silent = () => { const o = { lines: [], errs: [] }; o.log = s => o.lines.push(s); o.error = s => o.errs.push(s); return o; };
  try {
    fs.writeFileSync(path.join(dir, "_admin.json"), JSON.stringify({ v: 1, admins: {}, sessions: {} }), { mode: 0o600 });
    const r = await BK.backup(dir, dest, { name: "bk1" });
    const bk = r.dir;
    for (const f of ["_audit.log", "_audit.head", "_admin.json"]) assert.ok(fs.existsSync(path.join(bk, "data", f)), f + " is in the backup");
    const v = BK.verify(bk); assert.equal(v.audit.ok, true); assert.equal(v.audit.entries, 8);
    let o = silent(); assert.equal(await BK.main(["verify", bk], {}, o), 0); assert.match(o.lines[0], /audit log chain intact \(8 entries\)/);
    fs.rmSync(target, { recursive: true, force: true });
    const rs = BK.restore(bk, target); assert.equal(rs.audit.ok, true);
    assert.equal(AL.verify(target).ok, true, "the restored data directory's chain verifies"); assert.equal(AL.verify(target).entries, 8);
    // a data directory whose log was edited: the backup copies it faithfully (checksums match) and verify reports the chain
    const l = lines(dir); l[4] = l[4].replace("id4", "idZ"); writeLines(dir, l);
    const r2 = await BK.backup(dir, dest, { name: "bk2" });
    o = silent(); assert.equal(await BK.main(["verify", r2.dir], {}, o), 1); assert.match(o.errs[0], /audit log chain is broken/);
    o = silent(); assert.equal(await BK.main(["restore", r2.dir, "--data-dir", path.join(target, "x")], {}, o), 0, "a broken chain does not block a restore"); assert.match(o.errs.join(" "), /hash chain is broken/);
  } finally { for (const d of [dir, dest, target]) fs.rmSync(d, { recursive: true, force: true }); }
});

test("LU-07 audit verify on the command line", async () => {
  const { dir } = seeded(3);
  try {
    const run = argv => { const o = { lines: [], errs: [] }; o.code = AL.main(argv, {}, s => o.lines.push(s), s => o.errs.push(s)); return o; };
    assert.equal(run(["audit", "verify", "--data-dir", dir]).code, 0);
    assert.equal(run(["audit", "nonsense"]).code, 2);
    const l = lines(dir); l.splice(1, 1); writeLines(dir, l);
    const bad = run(["audit", "verify", "--data-dir", dir]); assert.equal(bad.code, 1); assert.match(bad.errs.join("\n"), /_audit\.log:2: does not follow/); assert.match(bad.lines.pop(), /FAILED/);
    const cli = require("node:child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "src", "server.js"), "audit", "verify", "--data-dir", dir], { encoding: "utf8" });
    assert.equal(cli.status, 1, "trellis-sync-server audit verify exits 1 on a broken chain: " + cli.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("LU-08 a failed audit write never fails the caller, logs an error line (code and place, no content) and is counted", async () => {
  const { createLogger } = require("../src/log");
  const { createNodeMetrics } = require("../src/node-metrics");
  const { parseExposition } = require("./exposition-helpers");
  const dir = tmp();
  try {
    fs.mkdirSync(path.join(dir, AL.FILE)); // the log's path is taken by a folder: every write fails
    const lines = []; const logger = createLogger("debug", l => lines.push(l));
    const before = AL.stats().writeFailures;
    const audit = AL.createAudit({ dataDir: dir }, logger);
    assert.doesNotThrow(() => audit("secret.create", { target: "label-text-xyz" }));
    assert.equal(AL.stats().writeFailures, before + 1);
    const errs = lines.filter(l => /audit write failed/.test(l));
    assert.equal(errs.length, 1, "one error line");
    const e = JSON.parse(errs[0]);
    assert.equal(e.level, "error"); assert.ok(e.code && e.code !== "error", "the error code"); assert.ok(e.place, "where it failed");
    assert.equal(errs[0].includes("label-text-xyz"), false, "no record content in the error line");
    const nm = createNodeMetrics({ config: loadConfig({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: dir }), version: "test" });
    try {
      const p = parseExposition(await nm.registry.metricsText());
      const s = p.samples.find(x => x.name === "trellis_audit_write_failures_total");
      assert.equal(s && s.value, AL.stats().writeFailures);
    } finally { nm.stop(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
