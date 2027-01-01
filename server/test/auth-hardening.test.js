"use strict";
/* Server auth and accounts hardening (fix wave W4): attachment streaming, tokens a device made, CalDAV Basic under the
 * proof policy, log redaction of path secrets, quota accounting of concurrent replacements, attempt limits that hold under
 * concurrency, pinned passkey origins, the __Host- session cookie, space data after a hand-over, the reset request's timing
 * and plan limits under concurrency. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const { startSaas, newDevice, PASS, tokenIn } = require("./accounts-helpers");
const { startBilling } = require("./billing-helpers");
const { softKey } = require("./webauthn-soft");
const { scrub, redactPath, createLogger } = require("../src/log");
const { sendFile, openFile } = require("../src/http-util");
const { takeAttempt } = require("../src/attempts");
const { createLimiter } = require("../src/security");
const TOTP = require("../src/totp");

const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
/** One request with full control over headers (Host included) → {status, headers, json, text}. */
function rawReq(base, method, p, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p); const payload = body === undefined ? null : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
    const h = Object.assign(payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}, headers);
    const r = http.request({ host: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: h, agent: false, setHost: !("Host" in h) }, res => {
      const chunks = []; res.on("data", c => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); let json = null; try { json = JSON.parse(text); } catch (e) { json = null; } resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    r.on("error", reject); r.end(payload || undefined);
  });
}

describe("SRV-AUTH-02: attachment streaming never reaches the process", () => {
  test("SRV-AUTH-02: a read error on the open file ends that answer only (no uncaught exception)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "w4-sendfile-"));
    const f = path.join(dir, "a.bin"); fs.writeFileSync(f, Buffer.alloc(256 * 1024, 1));
    let uncaught = null; const onU = e => { uncaught = e; }; process.on("uncaughtException", onU);
    const srv = http.createServer(async (req, res) => {
      const o = await openFile(f); res.writeHead(200, { "Content-Length": String(o.st.size) });
      await o.fh.close(); // the handle is gone before the body is read: the read fails (EBADF)
      sendFile(res, o.fh, o.st.size);
    });
    await new Promise(r => srv.listen(0, "127.0.0.1", r));
    try {
      const out = await new Promise(resolve => {
        http.get({ host: "127.0.0.1", port: srv.address().port, path: "/" }, res => { res.on("data", () => {}); res.on("end", () => resolve("end")); res.on("error", () => resolve("cut")); res.on("aborted", () => resolve("cut")); }).on("error", () => resolve("cut"));
      });
      assert.equal(out, "cut");
      await new Promise(r => setTimeout(r, 50));
      assert.equal(uncaught, null);
    } finally { process.off("uncaughtException", onU); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test("SRV-AUTH-02: openFile refuses folders and missing files; sendFile sends exactly the opened size", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "w4-openfile-"));
    try {
      assert.equal(await openFile(dir), null);
      assert.equal(await openFile(path.join(dir, "none")), null);
      const f = path.join(dir, "x.txt"); fs.writeFileSync(f, "hello world");
      const o = await openFile(f); fs.unlinkSync(f); // removed after the open: the open file still reads
      const srv = http.createServer((req, res) => { res.writeHead(200, { "Content-Length": String(o.st.size) }); sendFile(res, o.fh, o.st.size); });
      await new Promise(r => srv.listen(0, "127.0.0.1", r));
      const r = await fetch(`http://127.0.0.1:${srv.address().port}/`); assert.equal(await r.text(), "hello world");
      srv.close();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test("SRV-AUTH-02: GET racing DELETE of the same attachment: the server keeps answering", async () => {
    const h = await startApp();
    try {
      const body = Buffer.alloc(4 * 1024 * 1024, 7);
      for (let i = 0; i < 6; i++) {
        const name = `race-${i}.bin`;
        assert.equal((await h.api("PUT", "/v1/attachments/" + name, { raw: body, headers: { "Content-Type": "application/octet-stream" } })).status, 201);
        const get = fetch(h.base + "/v1/attachments/" + name, { headers: { Authorization: "Bearer " + TOKEN_A } }).then(async r => { try { await r.arrayBuffer(); } catch (e) { /* cut */ } return r.status; }).catch(() => 0);
        await new Promise(r => setTimeout(r, i));
        const del = await h.api("DELETE", "/v1/attachments/" + name);
        assert.ok([200, 404].includes(del.status));
        assert.ok([0, 200, 404].includes(await get));
      }
      assert.equal((await h.api("GET", "/health", { token: null })).status, 200);
      assert.equal((await h.api("GET", "/v1/attachments/race-0.bin")).status, 404);
    } finally { await h.close(); }
  });
});

describe("SRV-AUTH-03 / SRV-AUTH-05: credentials a device made; CalDAV Basic under the proof policy", () => {
  test("SRV-AUTH-03: a token minted at /api/v1/tokens with a device credential goes with the device", async () => {
    const h = await startApp({ TRELLIS_SYNC_PUBLIC_API: "1" });
    try {
      const d = newDevice();
      assert.equal((await h.api("POST", "/v1/devices", { body: { id: d.id, credential: d.credential, name: "Laptop", platform: "web" } })).status, 201);
      const pat = await h.api("POST", "/api/v1/tokens", { token: d.credential, body: { label: "made-by-device", scopes: ["tasks:read", "tasks:write"], expires_in_days: 30 } });
      assert.equal(pat.status, 201, pat.text);
      const byLib = await h.api("POST", "/api/v1/tokens", { body: { label: "made-by-library", scopes: ["tasks:read"] } });
      assert.equal((await h.api("GET", "/api/v1/tasks", { token: pat.json.token })).status, 200);
      const del = await h.api("DELETE", "/v1/devices/" + d.id);
      assert.equal(del.status, 200); assert.ok(del.json.revoked >= 1);
      assert.equal((await h.api("GET", "/api/v1/tasks", { token: pat.json.token })).status, 401);
      assert.equal((await h.api("POST", "/api/v1/tasks", { token: pat.json.token, body: { title: "after removal" } })).status, 401);
      assert.equal((await h.api("GET", "/api/v1/tasks", { token: byLib.json.token })).status, 200, "the library's own token is not tied to the device");
    } finally { await h.close(); }
  });
  const basic = pass => ({ Authorization: "Basic " + Buffer.from("x:" + pass).toString("base64"), Depth: "0", "Content-Type": "application/xml" });
  const PF = '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><displayname/></prop></propfind>';
  test("SRV-AUTH-05: TRELLIS_SYNC_REQUIRE_PROOF=all refuses CalDAV Basic with a full credential (proof_required)", async () => {
    const h = await startApp({ TRELLIS_SYNC_REQUIRE_PROOF: "all" });
    try {
      const d = newDevice();
      assert.equal((await h.api("POST", "/v1/devices", { body: { id: d.id, credential: d.credential, name: "unbound", platform: "web" } })).status, 201);
      for (const cred of [TOKEN_A, d.credential]) {
        const r = await h.api("PROPFIND", "/dav/", { token: null, headers: basic(cred), body: PF });
        assert.equal(r.status, 401); assert.equal(r.json.code, "proof_required");
      }
    } finally { await h.close(); }
  });
  test("SRV-AUTH-05: under the default policy CalDAV Basic with the library token still works", async () => {
    const h = await startApp();
    try { const r = await h.api("PROPFIND", "/dav/", { token: null, headers: basic(TOKEN_A), body: PF }); assert.equal(r.status, 207); }
    finally { await h.close(); }
  });
});

describe("SRV-AUTH-04: path secrets never reach the log", () => {
  test("SRV-AUTH-04: OmniProject and Graph / Google push paths and their prefixes are redacted at the logger", () => {
    const lines = []; const log = createLogger("info", l => lines.push(l));
    log.info("request", { path: "/omni/in/tomni_SECRET_omniproject_webhook_00000000", other: "/hooks/ws/graph/SECRETsecretSECRET0000 failed" });
    log.info("request", { path: "/hooks/ws/google/abcdefghijklmnopqrstuvwxyz" });
    const out = lines.join("\n");
    for (const s of ["tomni_SECRET", "SECRETsecretSECRET0000", "abcdefghijklmnopqrstuvwxyz"]) assert.ok(!out.includes(s), s);
    assert.equal(redactPath("/omni/in/tomni_x1234567890?y=1"), "/omni/in/<secret>");
    assert.equal(redactPath("/hooks/ws/graph/tws_abcdefgh123"), "/hooks/ws/graph/<secret>");
    assert.equal(redactPath("/calendar/abcdefghijklmnopqr.ics"), "/calendar/<secret>.ics");
    assert.equal(redactPath("/v1/tasks/t1"), "/v1/tasks/t1");
  });
  test("SRV-AUTH-04: every secret prefix the server issues is scrubbed", () => {
    const src = path.join(__dirname, "..", "src"); const prefixes = new Set();
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith(".js")) for (const m of fs.readFileSync(f, "utf8").matchAll(/prefix: "(t[a-z]+_)"/g)) prefixes.add(m[1]); } };
    walk(src);
    assert.ok(prefixes.size >= 10);
    for (const p of prefixes) { const v = p + "AbCdEfGh0123456789"; assert.ok(!scrub("x " + v + " y").includes(v), p + " is not scrubbed"); }
  });
});

describe("SRV-AUTH-07: storage accounting of concurrent replacements", () => {
  test("SRV-AUTH-07: parallel replacements of one attachment leave the running total equal to the disk", async () => {
    const h = await startApp({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: String(1024 * 1024) });
    try {
      const put = (name, buf) => h.api("PUT", "/v1/attachments/" + name, { raw: buf, headers: { "Content-Type": "application/octet-stream" } });
      assert.equal((await put("big.bin", Buffer.alloc(300 * 1024, 1))).status, 201);
      for (let round = 0; round < 3; round++) {
        const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => put("big.bin", Buffer.alloc(1 + i, 2))));
        assert.ok(rs.every(r => r.status === 201));
        assert.equal((await put("big.bin", Buffer.alloc(300 * 1024, 3))).status, 201);
      }
      await Promise.all([h.api("DELETE", "/v1/attachments/big.bin"), h.api("DELETE", "/v1/attachments/big.bin")]);
      const ns = sha256(TOKEN_A);
      const u = await h.app.quota.usage(ns);
      let disk = 0; const dir = path.join(h.dataDir, ns, "attachments"); for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) disk += fs.statSync(path.join(dir, f)).size;
      assert.equal(u.used, disk);
    } finally { await h.close(); }
  });
});

/** Pass fn the real fsp.stat with its first call for a file named name, after the first rename onto it, 150 ms late. */
async function lateStat(name, fn) {
  const fsp = require("node:fs/promises"); const { stat, rename } = fsp; let renamed, armed = false; const placed = new Promise(r => { renamed = r; });
  fsp.rename = async (a, b) => { await rename.call(fsp, a, b); if (path.basename(String(b)) === name && renamed) { armed = true; renamed(); renamed = null; } };
  fsp.stat = async (p, ...o) => { if (armed && path.basename(String(p)) === name) { armed = false; await new Promise(r => setTimeout(r, 150)); } return stat.call(fsp, p, ...o); };
  try { return await fn(placed); } finally { fsp.stat = stat; fsp.rename = rename; }
}
describe("SRV-AUTH-07b: an upload counts the file it wrote, whatever happens to it next", () => {
  for (const [what, next, disk] of [["replaced", put => put(Buffer.alloc(9, 2)), 9], ["deleted", (put, del) => del(), 0]]) {
    test(`SRV-AUTH-07b: a file ${what} right after it is in place`, async () => {
      const h = await startApp({ TRELLIS_SYNC_STORAGE_QUOTA_BYTES: String(1024 * 1024) });
      try {
        const put = buf => h.api("PUT", "/v1/attachments/a.bin", { raw: buf, headers: { "Content-Type": "application/octet-stream" } });
        const rs = await lateStat("a.bin", async placed => { const first = put(Buffer.alloc(300, 1)); await placed; return Promise.all([first, next(put, () => h.api("DELETE", "/v1/attachments/a.bin"))]); });
        assert.deepEqual(rs.map(r => r.status), what === "replaced" ? [201, 201] : [201, 200]);
        const u = await h.app.quota.usage(sha256(TOKEN_A));
        assert.deepEqual([u.used, u.reserved], [disk, 0]);
      } finally { await h.close(); }
    });
  }
  test("SRV-AUTH-07c: two replacements that are counted in the other order add up the same", async () => {
    const { createQuota } = require("../src/quota");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "quota-"));
    try {
      const q = createQuota({ store: { nsDir: () => dir, attachmentsDir: () => path.join(dir, "attachments"), withLock: (k, fn) => fn() }, config: { storageQuotaBytes: 1000 }, env: {} });
      const a = await q.reserve("n", 300), b = await q.reserve("n", 9);
      await b.commit(9, 300); // b replaced a's file, and is counted first
      assert.equal((await q.usage("n")).used, 0, "never shown below nothing");
      await a.commit(300, 0);
      assert.equal((await q.usage("n")).used, 9);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("SRV-ACCOUNTS-01 / -02: failure limits hold under concurrency", () => {
  test("SRV-ACCOUNTS-01: takeAttempt lets at most max - failures attempts in flight go ahead", async () => {
    const lim = createLimiter(60000, 5);
    lim.hit("k"); lim.hit("k"); // two failures already
    const ts = await Promise.all(Array.from({ length: 20 }, () => takeAttempt([[lim, "k"]])));
    const go = ts.filter(t => !t.over);
    assert.equal(go.length, 3);
    for (const t of go) await t.fail();
    assert.equal(lim.count("k"), 5);
    assert.ok((await takeAttempt([[lim, "k"]])).over);
    const lim2 = createLimiter(60000, 2);
    const a = await takeAttempt([[lim2, "x"], [null, "ignored"]]); a.ok(); a.ok(); // a success costs nothing; settling twice is a no-op
    assert.equal(lim2.count("x"), 0);
    assert.ok(!(await takeAttempt([[lim2, "x"]])).over);
  });
  test("SRV-ACCOUNTS-01: a burst of second-step codes on one administrator is judged at most five times", async () => {
    const h = await startApp();
    try {
      const adm = (m, p, body, s) => h.api(m, "/admin/api/" + p, { token: null, body, headers: s ? { Authorization: "Bearer " + s } : {} });
      const b = await adm("POST", "bootstrap", { setupKey: TOKEN_A, name: "alice", password: "correct horse battery", bearer: true });
      const n = await adm("POST", "totp/new", {}, b.json.token);
      const secret = TOTP.base32Decode(n.json.secret);
      assert.equal((await adm("POST", "totp/confirm", { code: TOTP.totp(secret, Date.now()) }, b.json.token)).status, 200);
      const l = await adm("POST", "login", { name: "alice", password: "correct horse battery", bearer: true });
      const valid = new Set([-1, 0, 1].map(s => TOTP.totp(secret, Date.now() + s * 30000)));
      const codes = []; for (let i = 0; codes.length < 40; i++) { const c = String(100000 + i * 13); if (!valid.has(c)) codes.push(c); }
      const rs = await Promise.all(codes.map(code => adm("POST", "login/mfa", { code }, l.json.token)));
      assert.ok(rs.filter(r => r.status !== 429).length <= 5, JSON.stringify(rs.map(r => r.status)));
      assert.equal(rs.filter(r => r.status === 401).length, 5);
    } finally { await h.close(); }
  });
  test("SRV-ACCOUNTS-02: a burst of sign-in and step-up passphrases is judged at most ten times", async () => {
    const h = await startSaas();
    try {
      const c = await h.signup("victim@example.org");
      const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => h.client().call("POST", "/account/api/signin", { email: "victim@example.org", passphrase: "wrong passphrase " + i })));
      assert.ok(rs.filter(r => r.status === 401).length <= 10, JSON.stringify(rs.map(r => r.status)));
      assert.ok(rs.every(r => r.status === 401 || r.status === 429));
      const su = await Promise.all(Array.from({ length: 30 }, (_, i) => c.call("POST", "/account/api/passphrase", { current: "wrong passphrase " + i, passphrase: "another good passphrase 1" })));
      assert.ok(su.filter(r => r.status === 401).length <= 10, JSON.stringify(su.map(r => r.status)));
      assert.ok(su.every(r => r.status === 401 || r.status === 429));
    } finally { await h.close(); }
  });
});

describe("SRV-ACCOUNTS-03: passkey origins come from configuration, never the request's Host", () => {
  test("SRV-ACCOUNTS-03: without a public URL a non-loopback Host gets no passkey ceremony", async () => {
    const h = await startSaas({ TRELLIS_SYNC_SAAS_ALLOW_HTTP: "1" });
    try {
      const r = await rawReq(h.base, "POST", "/account/api/signin/passkey/options", { Host: "evil.example.test" }, {});
      assert.equal(r.status, 409); assert.equal(r.json.code, "passkeys_unconfigured");
      const ok = await rawReq(h.base, "POST", "/account/api/signin/passkey/options", {}, {}); // loopback: development
      assert.equal(ok.status, 200); assert.equal(ok.json.publicKey.rpId, "127.0.0.1");
    } finally { await h.close(); }
  });
  test("SRV-ACCOUNTS-03: an assertion made on another host under the RP id fails whatever Host the request names", async () => {
    const REAL = "sync.example.test", EVIL = "evil.example.test";
    const h = await startSaas({ TRELLIS_SYNC_PUBLIC_URL: "https://" + REAL, TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_SAAS_RP_ID: "example.test" });
    try {
      const via = host => ({ Host: host, "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" });
      const c = h.client(); const call = (m, p, b, host = REAL) => c.call(m, p, b, { headers: via(host) });
      assert.equal((await call("POST", "/account/api/signup", { email: "v@example.org", passphrase: PASS })).status, 202);
      const m = await h.waitMail({ to: "v@example.org", kind: "account-verify" });
      assert.equal((await call("POST", "/account/api/verify", { token: tokenIn(m.text, "verify"), passphrase: PASS })).status, 201);
      const o = await call("POST", "/account/api/passkeys/options", { passphrase: PASS });
      assert.equal(o.status, 200, o.text); assert.equal(o.json.publicKey.rp.id, "example.test");
      const key = softKey();
      assert.equal((await call("POST", "/account/api/passkeys", { credential: key.create(o.json.publicKey, "https://" + REAL), name: "k" })).status, 201);
      for (const host of [REAL, EVIL, "sync.example.test:8443"]) {
        const so = await rawReq(h.base, "POST", "/account/api/signin/passkey/options", via(host), {});
        const origin = host === REAL ? "https://" + EVIL : "https://" + host;
        const r = await rawReq(h.base, "POST", "/account/api/signin/passkey", via(host), { credential: key.get(so.json.publicKey, origin) });
        assert.equal(r.status, 401, host);
      }
      const so = await rawReq(h.base, "POST", "/account/api/signin/passkey/options", via(EVIL), {});
      assert.equal(so.json.publicKey.rpId, "example.test");
      const good = await rawReq(h.base, "POST", "/account/api/signin/passkey", via(EVIL), { credential: key.get(so.json.publicKey, "https://" + REAL) });
      assert.equal(good.status, 200, "the pinned origin works");
    } finally { await h.close(); }
  });
  test("SRV-ACCOUNTS-03: the administrator console pins its passkey origin the same way", async () => {
    const h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.test", TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_ADMIN_RP_ID: "example.test" });
    try {
      const via = host => ({ Host: host, "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" });
      const adm = async (m, p, body, s, host = "sync.example.test") => rawReq(h.base, m, "/admin/api/" + p, Object.assign(via(host), s ? { Authorization: "Bearer " + s } : {}), body);
      const b = await adm("POST", "bootstrap", { setupKey: TOKEN_A, name: "alice", password: "correct horse battery", bearer: true });
      const key = softKey();
      const ro = await adm("POST", "webauthn/register/options", {}, b.json.token);
      assert.equal((await adm("POST", "webauthn/register/verify", { name: "k", credential: key.create(ro.json.publicKey, "https://sync.example.test") }, b.json.token)).status, 200);
      const l = await adm("POST", "login", { name: "alice", password: "correct horse battery", bearer: true });
      const ao = await adm("POST", "webauthn/auth/options", {}, l.json.token, "evil.example.test");
      const r = await adm("POST", "login/passkey", { credential: key.get(ao.json.publicKey, "https://evil.example.test") }, l.json.token, "evil.example.test");
      assert.equal(r.status, 401);
    } finally { await h.close(); }
  });
});

describe("SRV-ACCOUNTS-05: the session cookie over https is the __Host- one only", () => {
  test("SRV-ACCOUNTS-05: an unprefixed session cookie is ignored over https, wherever it stands", async () => {
    const h = await startSaas({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.test", TRELLIS_SYNC_TRUST_PROXY: "1" });
    try {
      const px = { Host: "sync.example.test", "X-Forwarded-Host": "sync.example.test", "X-Forwarded-Proto": "https" };
      const mk = async email => {
        const c = h.client(); const call = (m, p, b) => c.call(m, p, b, { headers: px });
        await call("POST", "/account/api/signup", { email, passphrase: PASS });
        const v = await call("POST", "/account/api/verify", { token: tokenIn((await h.waitMail({ to: email, kind: "account-verify" })).text, "verify"), passphrase: PASS });
        assert.equal(v.status, 201); assert.match(c.rawCookie, /^__Host-trellis-acct=/);
        return { c, tok: c.cookie.split("=")[1], id: v.json.account.id };
      };
      const V = await mk("victim@example.org"), A = await mk("attacker@example.org");
      const me = cookie => rawReq(h.base, "GET", "/account/api/me", Object.assign({}, px, { Cookie: cookie }));
      assert.equal((await me(`__Host-trellis-acct=${V.tok}`)).json.email, "victim@example.org");
      assert.equal((await me(`trellis-acct=${A.tok}; __Host-trellis-acct=${V.tok}`)).json.email, "victim@example.org");
      assert.equal((await me(`trellis-acct=${A.tok}`)).status, 401);
      // the device the app registers names the account it showed: another account's session refuses it
      const mine = await me(`__Host-trellis-acct=${V.tok}`);
      const reg = (body, csrf, tok) => rawReq(h.base, "POST", "/account/api/devices", Object.assign({}, px, { Cookie: `__Host-trellis-acct=${tok}`, "X-Trellis-CSRF": csrf }), body);
      const theirs = await me(`__Host-trellis-acct=${A.tok}`);
      const bad = await reg(Object.assign(newDevice(), { account: V.id }), theirs.json.csrf, A.tok);
      assert.equal(bad.status, 409); assert.equal(bad.json.code, "account_changed");
      assert.equal((await reg(Object.assign(newDevice(), { account: V.id }), mine.json.csrf, V.tok)).status, 201);
    } finally { await h.close(); }
  });
  test("SRV-ACCOUNTS-05: plain-http development on loopback keeps the unprefixed cookie", async () => {
    const h = await startSaas();
    try { const c = await h.signup("dev@example.org"); assert.match(c.rawCookie, /^trellis-acct=/); assert.equal((await c.call("GET", "/account/api/me")).status, 200); }
    finally { await h.close(); }
  });
});

describe("SRV-ACCOUNTS-04: a space handed over stays with its owner", () => {
  test("SRV-ACCOUNTS-04: the creator removed after a transfer: not in its export, and its deletion keeps the space", async () => {
    const h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1" });
    try {
      const U = require("../src/account-util");
      const A = await h.signup("alice@example.org"), B = await h.signup("bob@example.org");
      const devA = newDevice(), devB = newDevice();
      await A.call("POST", "/account/api/devices", devA); await B.call("POST", "/account/api/devices", devB);
      const sp = (await h.api("POST", "/v1/spaces", { token: devA.credential, body: { name: "Project X", node: "na1", memberName: "Alice" } })).json;
      const inv = (await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "admin", mode: "link" } })).json;
      const bj = (await h.api("POST", "/v1/join", { token: devB.credential, body: { spaceId: sp.spaceId, secret: inv.secret, name: "Bob", node: "nb1" } })).json;
      // before the hand-over the creator's export carries the space
      const ex0 = U.readZip((await A.call("POST", "/account/api/export", { passphrase: PASS })).buf);
      assert.ok(ex0.some(f => f.name.startsWith(`spaces/${sp.spaceId}/`)));
      assert.equal((await h.api("POST", `/v1/spaces/${sp.spaceId}/transfer`, { token: sp.token, body: { to: bj.memberId } })).status, 200);
      assert.equal((await h.api("DELETE", `/v1/spaces/${sp.spaceId}/members/${sp.memberId}`, { token: bj.token })).status, 200);
      assert.equal((await h.api("POST", "/v1/tasks", { token: bj.token, body: { title: "written after the removal" } })).status, 201);
      const ex = U.readZip((await A.call("POST", "/account/api/export", { passphrase: PASS })).buf);
      assert.ok(!ex.some(f => f.name.startsWith(`spaces/${sp.spaceId}/`)), "no space files in the removed creator's export");
      assert.ok(!ex.some(f => f.data.toString("utf8").includes("written after the removal")));
      assert.equal((await A.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
      await h.app.accounts.sweep(Date.now() + 8 * 86400 * 1000);
      assert.equal((await h.api("GET", "/v1/tasks", { token: bj.token })).status, 200, "the owner keeps the space");
      assert.ok(fs.existsSync(path.join(h.dataDir, h.app.spaces.spaceNs(sp.spaceId))));
    } finally { await h.close(); }
  });
  test("SRV-ACCOUNTS-04: a member's account deletion takes its membership out of a space it joined", async () => {
    const h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1" });
    try {
      const A = await h.signup("owner@example.org"), B = await h.signup("member@example.org");
      const devA = newDevice(); await A.call("POST", "/account/api/devices", devA);
      const sp = (await h.api("POST", "/v1/spaces", { token: devA.credential, body: { name: "Team", node: "na1", memberName: "Owner" } })).json;
      const inv = (await h.api("POST", `/v1/spaces/${sp.spaceId}/invites`, { token: sp.token, body: { role: "editor", mode: "link" } })).json;
      const bj = await B.call("POST", "/v1/join", { spaceId: sp.spaceId, secret: inv.secret, name: "Member", node: "nb1" });
      assert.equal(bj.status, 201, bj.text);
      assert.equal((await h.api("GET", "/v1/tasks", { token: bj.json.token })).status, 200);
      assert.equal((await B.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
      await h.app.accounts.sweep(Date.now() + 8 * 86400 * 1000);
      assert.equal((await h.api("GET", "/v1/tasks", { token: bj.json.token })).status, 401);
      assert.equal((await h.api("GET", "/v1/tasks", { token: sp.token })).status, 200);
    } finally { await h.close(); }
  });
});

describe("SRV-ACCOUNTS-06: the reset request answers before it looks the address up", () => {
  test("SRV-ACCOUNTS-06: a slow account lookup does not slow the answer; the mail still goes", async () => {
    const h = await startSaas();
    try {
      await h.signup("known@example.org");
      const look = h.app.store.lookupSecret.bind(h.app.store);
      h.app.store.lookupSecret = async s => { await new Promise(r => setTimeout(r, 400)); return look(s); };
      try {
        for (const email of ["known@example.org", "nobody@example.org"]) {
          const t0 = Date.now(); const r = await h.client().call("POST", "/account/api/reset-request", { email });
          assert.equal(r.status, 202); assert.ok(Date.now() - t0 < 300, email + " took " + (Date.now() - t0) + " ms");
        }
        assert.ok(/#trellis-reset=/.test((await h.waitMail({ to: "known@example.org", kind: "account-reset" })).text));
        await h.waitMail({ to: "nobody@example.org", kind: "account-reset-unknown" });
      } finally { h.app.store.lookupSecret = look; }
    } finally { await h.close(); }
  });
});

describe("SRV-ACCOUNTS-07: plan limits hold under concurrency", () => {
  test("SRV-ACCOUNTS-07: concurrent device and organisation creation stays within the plan; /v1/devices honours it too", async () => {
    const h = await startBilling({});
    try {
      const c = await h.signup("free@example.org");
      const rs = await Promise.all(Array.from({ length: 10 }, () => c.call("POST", "/account/api/devices", Object.assign({ name: "D", platform: "test" }, newDevice()))));
      assert.equal(rs.filter(r => r.status === 201).length, 2, JSON.stringify(rs.map(r => r.status)));
      assert.ok(rs.filter(r => r.status !== 201).every(r => r.json.code === "devices_max"));
      assert.equal((await c.call("GET", "/account/api/devices")).json.devices.length, 2);
      const os2 = await Promise.all(Array.from({ length: 10 }, (_, i) => c.call("POST", "/account/api/orgs", { name: "Org " + i })));
      assert.equal(os2.filter(r => r.status === 201).length, 1, JSON.stringify(os2.map(r => r.status)));
      assert.equal((await c.call("GET", "/account/api/me")).json.orgs.length, 1);
      // every other registration path (pairing, the setup key, the recovery words: src/devices.js register) meets the plan too
      const c2 = await h.signup("free2@example.org");
      assert.equal((await c2.call("POST", "/account/api/devices", Object.assign({ name: "D", platform: "test" }, newDevice()))).status, 201);
      const more = await Promise.allSettled(Array.from({ length: 5 }, () => h.app.devices.register(c2.ns, Object.assign({ name: "x", platform: "web", how: "paired" }, newDevice()))));
      assert.equal(more.filter(r => r.status === "fulfilled").length, 1, JSON.stringify(more.map(r => r.status)));
    } finally { await h.close(); }
  });
  test("admin sessions naming an Object.prototype key are not administrators (own-property lookups)", async () => {
    const { createAdmin, FILE } = require("../src/admin");
    const { sha256 } = require("../src/store");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-adm-proto-"));
    try {
      fs.writeFileSync(path.join(dir, FILE), JSON.stringify({ admins: {}, sessions: {}, settings: {} }));
      const tok = "tads_" + "A".repeat(43); const t = Date.now();
      const sess = { adminId: "constructor", stage: "full", csrf: "", via: "password", expiresAt: t + 3600e3, lastSeenAt: t };
      fs.writeFileSync(path.join(dir, "_admin-local.json"), JSON.stringify({ sessions: { [sha256(tok)]: sess }, used: { constructor: { step: 9 } } }));
      const adm = createAdmin({ config: { dataDir: dir }, store: {}, devices: {}, audit: () => {}, authFails: createLimiter(60e3, 10), nsSet: () => {}, publicBase: () => null, clientIp: () => "127.0.0.1", ha: { role: () => "standby" } });
      const req = { headers: { authorization: "Bearer " + tok }, socket: {} };
      await assert.rejects(adm.authorize(req), e => e.status === 401);
      assert.equal(await adm.fullSession(req), false);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
