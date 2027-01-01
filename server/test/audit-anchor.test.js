"use strict";
/* The audit log's newest hash kept elsewhere (src/audit-anchor.js, src/audit-log.js verify; docs/ASSUMED-BREACH.md stage 6).
   AAN-01 the thief's case: who owns the server writes a whole new chain, or cuts the newest entries; the log verifies by itself,
          and not against a hash that was noted before; the command line says which
   AAN-02 what is sent: numbers and the hash only, with the token, only when the log grew; a failed send is tried again; the
          address may be private and is not limited by TRELLIS_SYNC_OUTGOING_HOSTS
   AAN-03 a hash older than the files kept is not taken for tampering with the newest ones; a bad address stops the start
   Run: cd server && node --test test/audit-anchor.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const AL = require("../src/audit-log"), { createAuditAnchor } = require("../src/audit-anchor"), { loadConfig } = require("../src/config"), SF = require("../src/safe-fetch");

const folder = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "aan-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const cli = (d, head) => { const o = []; return [AL.main(["audit", "verify", "--data-dir", d].concat(head ? ["--head", head] : []), {}, s => o.push(s), s => o.push(s)), o.join("\n")]; };

test("AAN-01 a rewritten log is found out", t => {
  const d = folder(t), log = AL.createAudit({ dataDir: d }, null); for (const e of ["a", "token.create", "c", "d"]) log(e); const h = AL.headOf(d), noted = `${h.seq}:${h.h}`; log("e");
  assert.equal(cli(d, noted)[0], 0, "the true log, grown since");
  const d2 = folder(t), forged = AL.createAudit({ dataDir: d2 }, null); for (const e of ["a", "harmless", "c", "d", "e"]) forged(e);
  assert.equal(cli(d2)[0], 0, "by itself the new chain looks right"); const [code, said] = cli(d2, noted); assert.equal(code, 1); assert.match(said, /rewritten/);
  const d3 = folder(t), cut = AL.createAudit({ dataDir: d3 }, null); cut("a"); cut("b"); assert.equal(cli(d3)[0], 0); assert.match(cli(d3, noted)[1], /entries were removed/);
  assert.match(cli(folder(t), noted)[1], /entries were removed/, "the whole log is gone"); assert.equal(cli(d, "4:xyz")[0], 2);
});

test("AAN-02 what is sent", async t => {
  const d = folder(t), got = []; let status = 200; const srv = http.createServer((q, s) => { let b = ""; q.on("data", c => { b += c; }); q.on("end", () => { got.push({ b: JSON.parse(b), auth: q.headers.authorization }); s.writeHead(status); s.end(); }); }); await new Promise(r => srv.listen(0, "127.0.0.1", r)); t.after(() => srv.close());
  const config = loadConfig({ TRELLIS_SYNC_TOKENS: "x".repeat(40), TRELLIS_SYNC_DATA_DIR: d, TRELLIS_SYNC_AUDIT_HEAD_URL: `http://127.0.0.1:${srv.address().port}/n`, TRELLIS_SYNC_AUDIT_HEAD_TOKEN: "anchor-token" }), log = AL.createAudit(config, null), a = createAuditAnchor({ config });
  SF.limitOutgoing(["only.example"]); t.after(() => SF.limitOutgoing([]));
  assert.deepEqual(await a.tick(), { skipped: true }, "no log yet"); log("sign-in", { label: "secret name" }); await a.tick(); assert.deepEqual(await a.tick(), { skipped: true });
  assert.equal(got.length, 1); assert.deepEqual(Object.keys(got[0].b).sort(), ["at", "h", "seq", "v"]); assert.equal(got[0].b.h, AL.headOf(d).h); assert.equal(got[0].auth, "Bearer anchor-token");
  log("b"); status = 500; await assert.rejects(a.tick()); status = 200; await a.tick(); assert.equal(got.length, 3); assert.equal(got[2].b.seq, 2);
  assert.equal(createAuditAnchor({ config: loadConfig({ TRELLIS_SYNC_TOKENS: "x".repeat(40) }) }), null);
});

test("AAN-03 rotated files, and bad settings", t => {
  const d = folder(t), log = AL.createAudit({ dataDir: d, auditMaxBytes: 900, auditKeep: 1 }, null); log("a"); const h = AL.headOf(d); for (let i = 0; i < 40; i++) log("b" + i);
  assert.equal(cli(d)[0], 0); assert.match(cli(d, `${h.seq}:${h.h}`)[1], /older than the files that are kept/);
  for (const u of ["ftp://x/", "nonsense", "https://u:p@x/"]) assert.throws(() => loadConfig({ TRELLIS_SYNC_TOKENS: "x".repeat(40), TRELLIS_SYNC_AUDIT_HEAD_URL: u }), /AUDIT_HEAD_URL/);
});
