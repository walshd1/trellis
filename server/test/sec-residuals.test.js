"use strict";
/**
 * Security residuals (December 2026, second wave): outgoing addresses checked when called rather than when saved
 * (SRV-OUTBOUND-04), the address ownership of on-demand and scheduled mail (SRV-OUTBOUND-05), tokens made before
 * device tagging (legacy untied tokens), and the signed-answer policy (v1 off for new data directories, cookie sessions
 * bound to a session id, SRV-AUTH-01). Request ids (SRV-CLUSTER-02): test/observability.test.js.
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");

/** A DNS shim: names in map resolve to their address, every other name does not resolve. */
const shim = map => async host => { if (Object.hasOwn(map, host)) return [{ address: map[host], family: map[host].includes(":") ? 6 : 4 }]; throw Object.assign(new Error("ENOTFOUND " + host), { code: "ENOTFOUND" }); };
/** A listener counting connections → {port, hits, close()}. */
async function listener() {
  const hits = [];
  const srv = http.createServer((req, res) => { hits.push(req.url); res.writeHead(204); res.end(); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  return { port: srv.address().port, hits, close: () => new Promise(r => srv.close(r)) };
}

describe("SRV-OUTBOUND-04 outgoing addresses are checked when called; saving looks nothing up", () => {
  test("SRV-OUTBOUND-04 before-write hook: a name with a private address is saved without a lookup, and the call contacts nothing and fails like a name that does not resolve", async () => {
    const l = await listener();
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { icsLookup: shim({ "hook.internal.example": "127.0.0.1" }) });
    try {
      const lit = await h.api("PUT", "/v1/hooks/before", { body: { url: `http://127.0.0.1:${l.port}/before` } });
      assert.equal(lit.status, 400); assert.match(lit.json.error, /private network/, "an address literal is refused when saved");
      const results = [];
      for (const name of ["hook.internal.example", "no-such.internal.example"]) {
        const s = await h.api("PUT", "/v1/hooks/before", { body: { url: `http://${name}:${l.port}/before` } });
        assert.equal(s.status, 200, `${name}: ${s.text}`);
        const w = await h.api("POST", "/v1/tasks", { body: { title: "through " + name } });
        assert.equal(w.status, 503, "a hook that cannot be reached refuses the write");
        results.push([w.json.error, (await h.api("GET", "/v1/hooks/before")).json.before.lastResult]);
      }
      assert.deepEqual(results[0], results[1], "a private name and a missing one read alike");
      assert.deepEqual(l.hits, [], "nothing was contacted");
    } finally { await h.close(); await l.close(); }
  });

  test("SRV-OUTBOUND-04 Nextcloud: a private name and a missing one give the same answer; a private address literal is refused when saved", async () => {
    const h = await startApp({}, { icsLookup: shim({ "cloud.internal.example": "10.1.2.3" }) });
    try {
      const a = await h.api("POST", "/v1/nextcloud/login", { body: { server: "https://cloud.internal.example" } });
      const b = await h.api("POST", "/v1/nextcloud/login", { body: { server: "https://no-such.internal.example" } });
      assert.equal(a.status, 502, a.text); assert.equal(b.status, 502, b.text);
      assert.equal(a.json.error, b.json.error);
      const lit = await h.api("POST", "/v1/nextcloud/login", { body: { server: "https://192.168.1.10" } });
      assert.equal(lit.status, 400); assert.match(lit.json.error, /private network/);
    } finally { await h.close(); }
  });

  test("SRV-OUTBOUND-04 checkSaved: syntax and private literals only, never a lookup; isUnreachable covers refused and unresolved", async () => {
    const { createSafeFetch, isUnreachable, BlockedError } = require("../src/safe-fetch");
    let lookups = 0;
    const sf = createSafeFetch({ lookup: async () => { lookups++; return [{ address: "127.0.0.1", family: 4 }]; } });
    assert.equal(sf.checkSaved("https://anything.example.com/x").hostname, "anything.example.com");
    for (const bad of ["http://127.0.0.1/", "http://[::1]/", "http://localhost/", "http://a.localhost/", "http://intranet/", "http://169.254.169.254/latest"]) assert.throws(() => sf.checkSaved(bad), BlockedError, bad);
    assert.throws(() => sf.checkSaved("ftp://example.com/"), /must start with https/);
    assert.equal(lookups, 0);
    await assert.rejects(sf.fetch("https://anything.example.com/x"), e => isUnreachable(e));
    // one error for a name that resolves to a private address and one that is not found: no caller of the guard can
    // answer them differently (regression: the WebDAV relay, the pull-request source and the Nextcloud set-up did)
    const { isUnknownName, isBlocked } = require("../src/safe-fetch");
    const gone = createSafeFetch({ lookup: async () => { throw Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }); } });
    const errOf = async f => { try { await f.vet("https://anything.example.com/x", { what: "feed" }); } catch (e) { return e; } return null; };
    const priv = await errOf(createSafeFetch({ lookup: async () => [{ address: "192.168.1.9", family: 4 }] })), none = await errOf(gone), empty = await errOf(createSafeFetch({ lookup: async () => [] }));
    for (const e of [priv, none, empty]) { assert.ok(e instanceof TypeError && isUnknownName(e) && !isBlocked(e)); assert.equal(e.status, undefined); assert.equal(e.code, undefined); }
    assert.equal(priv.message, none.message); assert.equal(priv.message, empty.message); assert.equal(priv.name, none.name);
    assert.ok(priv.cause instanceof BlockedError, "the refusal is kept as the cause, for the log");
    await assert.rejects(gone.vet("http://10.0.0.1/"), BlockedError, "an address written as a number is still refused as private");
    assert.equal(lookups, 1, "the call resolves the name");
    const sf2 = createSafeFetch({ lookup: async () => { throw new Error("ENOTFOUND"); } });
    await assert.rejects(sf2.fetch("https://gone.example.com/x"), e => isUnreachable(e));
  });
});

/** An SMTP sink recording each message's recipients, subject line and (base64-decoded) body. */
const smtpSink = () => new Promise(r => {
  const got = [];
  const srv = require("node:net").createServer(sock => {
    let buf = "", data = false, body = [], rcpt = []; sock.write("220 sink\r\n");
    sock.on("data", d => {
      buf += d; let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (l === ".") { data = false; const raw = body.join("\r\n"); got.push({ to: rcpt, subject: (/^Subject: (.*)$/m.exec(raw) || [])[1] || "", text: Buffer.from(raw.split("\r\n\r\n").slice(1).join("").replace(/\r\n/g, ""), "base64").toString("utf8") }); body = []; rcpt = []; sock.write("250 ok\r\n"); } else body.push(l); continue; }
        const u = l.toUpperCase();
        if (u.startsWith("EHLO")) sock.write("250 sink\r\n"); else if (u.startsWith("RCPT TO:")) { rcpt.push(/<([^>]*)>/.exec(l)[1]); sock.write("250 ok\r\n"); }
        else if (u === "DATA") { data = true; sock.write("354 go\r\n"); } else if (u === "QUIT") { sock.write("221 bye\r\n"); sock.end(); } else sock.write("250 ok\r\n");
      }
    });
    sock.on("error", () => {});
  });
  srv.listen(0, "127.0.0.1", () => r({ port: srv.address().port, got, close: () => new Promise(c => srv.close(c)) }));
});
const codeOf = m => (/tmv_[A-Za-z0-9_-]{43}/.exec(m.text) || [])[0];

describe("SRV-OUTBOUND-05 mail goes only to an address its owner confirmed", () => {
  let h, sink, now;
  const NS = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
  const patch = email => h.api("PATCH", "/v1/integrations", { body: { email } });
  before(async () => {
    sink = await smtpSink(); now = Date.parse("2026-11-16T07:00:00Z");
    h = await startApp({ TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(sink.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_FROM: "bot@example.com", TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" }, { clock: () => new Date(now) });
    await h.api("POST", "/v1/tasks", { body: { title: "Pay rent", props: { due: "2026-11-14" } } });
  });
  after(async () => { await h.close(); await sink.close(); });

  test("SRV-OUTBOUND-05 an unconfirmed address gets the confirmation only; the link works once and is stored hashed", async () => {
    const p = await patch({ to: "Someone@Example.com", digest: true, digestTime: "06:00" });
    assert.equal(p.status, 200); assert.equal(p.json.email.verified, false); assert.equal(p.json.email.verifyPending, false);
    for (const act of ["test", "digest"]) { const r = await h.api("POST", "/v1/integrations/email/" + act); assert.equal(r.status, 403, act); assert.equal(r.json.code, "mail_unverified"); }
    assert.equal(sink.got.length, 0);
    const v = await h.api("POST", "/v1/integrations/email/verify");
    assert.equal(v.status, 200, v.text); assert.equal(v.json.verified, false);
    assert.equal(sink.got.length, 1);
    const m = sink.got[0], code = codeOf(m);
    assert.deepEqual(m.to, ["Someone@Example.com"]); assert.ok(code);
    assert.ok(m.text.includes("https://sync.example.com/#trellis-vmail=" + code), "the link opens the app");
    const stored = fs.readFileSync(path.join(h.app.store.nsDir(NS), "integrations.json"), "utf8");
    assert.ok(!stored.includes(code), "the token is not stored"); assert.ok(stored.includes(crypto.createHash("sha256").update(code).digest("hex")), "its hash is");
    const wrong = await h.api("POST", "/v1/integrations/email/confirm", { body: { token: "tmv_" + "A".repeat(43) } });
    assert.equal(wrong.status, 400); assert.equal(wrong.json.code, "verify_invalid");
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: "nope" } })).status, 400, "a malformed token is refused at the gate");
    const ok = await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code } });
    assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.verified, true);
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code } })).status, 400, "single use");
    assert.equal((await h.api("POST", "/v1/integrations/email/test")).status, 200);
    assert.equal(sink.got.length, 2);
    // a different spelling of the same address stays confirmed; a new address does not
    assert.equal((await patch({ to: "someone@example.com" })).json.email.verified, true);
    const n = await patch({ to: "other@example.com" });
    assert.equal(n.json.email.verified, false, "a new address is unconfirmed");
    assert.equal((await h.api("POST", "/v1/integrations/email/test")).status, 403);
    assert.equal((await patch({ to: "someone@example.com" })).json.email.verified, false, "and the old one too, once replaced");
  });

  test("SRV-OUTBOUND-05 a confirmation expires after a day, and an address change voids it", async () => {
    await patch({ to: "late@example.com" });
    now += 3600e3; // a fresh hour for the confirmation count
    assert.equal((await h.api("POST", "/v1/integrations/email/verify")).status, 200);
    const code = codeOf(sink.got.at(-1));
    now += 864e5 + 1000;
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code } })).status, 400, "expired");
    assert.equal((await h.api("POST", "/v1/integrations/email/verify")).status, 200);
    const code2 = codeOf(sink.got.at(-1));
    await patch({ to: "else@example.com" });
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code2 } })).status, 400, "the link was for the old address");
    await patch({ to: "late@example.com" });
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code2 } })).status, 400, "and stays void when the address comes back");
  });

  test("SRV-OUTBOUND-05 confirmations are rate-limited whatever the address", async () => {
    now += 2 * 864e5;
    const codes = [];
    for (let i = 0; i < 4; i++) { await patch({ to: `r${i}@example.com` }); codes.push((await h.api("POST", "/v1/integrations/email/verify")).status); }
    assert.deepEqual(codes, [200, 200, 200, 429], "three an hour");
    now += 3600e3;
    codes.length = 0;
    for (let i = 0; i < 3; i++) { await patch({ to: `s${i}@example.com` }); codes.push((await h.api("POST", "/v1/integrations/email/verify")).status); }
    assert.deepEqual(codes, [200, 200, 429], "five a day");
  });

  test("SRV-OUTBOUND-05 the scheduler mails an unconfirmed address one confirmation, then nothing until it is confirmed", async () => {
    now += 2 * 864e5;
    await h.app.integrations.update(NS, c => { c.email.to = "kept@example.com"; c.email.digest = true; c.email.digestTime = "00:00"; delete c.email.verifiedTo; delete c.email.verify; delete c.email.verifyAuto; c.email.lastDigest = null; });
    const n0 = sink.got.length;
    let r = await h.app.integrations.tick(new Date(now)); await h.app.integrations.idle();
    assert.equal(r.digests, 0); assert.equal(sink.got.length, n0 + 1); assert.match(sink.got.at(-1).subject, /Confirm/);
    const code = codeOf(sink.got.at(-1));
    for (let i = 0; i < 3; i++) { now += 3600e3; r = await h.app.integrations.tick(new Date(now)); }
    assert.equal(sink.got.length, n0 + 1, "no more mail while unconfirmed");
    assert.equal((await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code } })).status, 200);
    r = await h.app.integrations.tick(new Date(now));
    assert.equal(r.digests, 1); assert.match(sink.got.at(-1).subject, /overdue/);
  });

  test("SRV-OUTBOUND-05 the account's verified sign-in address counts as confirmed", async () => {
    const acct = path.join(h.app.store.nsDir(NS), "account.json");
    fs.writeFileSync(acct, JSON.stringify({ v: 1, id: "a1", email: "owner@example.com", verifiedAt: null }));
    await patch({ to: "Owner@example.com" });
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.verified, false, "not verified at sign-up");
    fs.writeFileSync(acct, JSON.stringify({ v: 1, id: "a1", email: "owner@example.com", verifiedAt: "2026-11-01T00:00:00Z" }));
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.verified, true);
    await patch({ to: "someone-else@example.com" });
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.verified, false);
    fs.unlinkSync(acct);
  });
});

describe("SRV-AUTH-03 tokens tied to no device: listed, revocable, legacy ones bounded when the operator asks", () => {
  const newDev = () => ({ id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Laptop", platform: "test" });
  const apiTok = (h, token, label) => h.api("POST", "/v1/api-tokens", { token, body: { label, scopes: ["read", "library"], expiresInDays: null } });
  test("SRV-AUTH-03 Settings lists untied tokens; removing a device can revoke them too; a device's own tokens stay tied to it", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const d = newDev(); assert.equal((await h.api("POST", "/v1/devices", { body: d })).status, 201);
      const keep = newDev(); assert.equal((await h.api("POST", "/v1/devices", { body: keep })).status, 201);
      const loose = (await apiTok(h, TOKEN_A, "made with the setup key")).json;
      const mine = (await apiTok(h, d.credential, "made on the laptop")).json;
      const l = (await h.api("GET", "/v1/devices", { token: keep.credential })).json;
      assert.deepEqual(l.untied.map(t => t.id), [loose.id], "only the token tied to no device");
      assert.equal(l.untied[0].kind, "api"); assert.equal(l.untied[0].legacy, false, "made after the first start"); assert.equal(l.untied[0].endsAt, null);
      assert.equal(l.legacyDays, 0);
      const r = await h.api("DELETE", `/v1/devices/${d.id}?untied=1`, { token: keep.credential });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.untiedRevoked, 1);
      for (const t of [loose, mine]) assert.equal((await h.api("GET", "/v1/data", { token: t.token })).status, 401, t.label);
      const again = (await apiTok(h, TOKEN_A, "another")).json;
      assert.equal((await h.api("DELETE", "/v1/devices/untied/" + again.id, { token: keep.credential })).status, 200);
      assert.equal((await h.api("GET", "/v1/data", { token: again.token })).status, 401);
      assert.equal((await h.api("DELETE", "/v1/devices/untied/" + again.id, { token: keep.credential })).status, 404);
      const t2 = (await apiTok(h, TOKEN_A, "kept")).json;
      const plain = await h.api("DELETE", `/v1/devices/${keep.id}`);
      assert.equal(plain.json.untiedRevoked, 0, "without ?untied=1 they stay");
      assert.equal((await h.api("GET", "/v1/data", { token: t2.token })).status, 200);
      assert.equal((await h.api("DELETE", "/v1/devices/untied", { token: TOKEN_A })).json.revoked, 1, "revoke them all");
      assert.equal((await h.api("GET", "/v1/data", { token: t2.token })).status, 401);
    } finally { await h.close(); }
  });

  test("SRV-AUTH-03 a token made before the first start is legacy; with TRELLIS_SYNC_LEGACY_TOKEN_DAYS it stops after that many days unless kept", async () => {
    let now = Date.parse("2026-12-01T00:00:00Z");
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LEGACY_TOKEN_DAYS: "30" }, { clock: () => new Date(now) });
    try {
      const a = (await apiTok(h, TOKEN_A, "old one")).json, b = (await apiTok(h, TOKEN_A, "old two")).json;
      // as if both were made before this version first started: the marker is later than them
      const since = new Date(Date.now() + 864e5).toISOString();
      fs.writeFileSync(path.join(h.dataDir, "_untied-tokens.json"), JSON.stringify({ since }));
      const { createUntiedTokens } = require("../src/untied-tokens");
      const u = createUntiedTokens({ store: h.app.store, config: h.config, clock: () => new Date(now) });
      u.guard();
      const list = await u.list(crypto.createHash("sha256").update(TOKEN_A).digest("hex"));
      assert.ok(list.every(t => t.legacy), "both legacy");
      assert.equal(list[0].endsAt, new Date(Date.parse(since) + 30 * 864e5).toISOString());
      assert.equal(await u.keep(crypto.createHash("sha256").update(TOKEN_A).digest("hex"), b.id), true);
      assert.equal((await h.api("GET", "/v1/data", { token: a.token })).status, 200, "still inside its lifetime");
      now = Date.parse(since) + 31 * 864e5;
      assert.equal((await h.api("GET", "/v1/data", { token: a.token })).status, 401, "past it");
      assert.equal((await h.api("GET", "/v1/data", { token: b.token })).status, 200, "kept");
    } finally { await h.close(); }
  });

  test("SRV-AUTH-03 the default sets no lifetime: legacy tokens keep working", async () => {
    let now = Date.parse("2026-12-01T00:00:00Z");
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { clock: () => new Date(now) });
    try {
      const a = (await apiTok(h, TOKEN_A, "old")).json;
      fs.writeFileSync(path.join(h.dataDir, "_untied-tokens.json"), JSON.stringify({ since: new Date(Date.now() + 864e5).toISOString() }));
      const { createUntiedTokens } = require("../src/untied-tokens");
      const u = createUntiedTokens({ store: h.app.store, config: h.config, clock: () => new Date(now) });
      assert.equal(u.days, 0);
      now += 3650 * 864e5;
      assert.equal(u.expired(await h.app.store.lookupSecret(a.token)), false);
      assert.equal((await h.api("GET", "/v1/data", { token: a.token })).status, 200);
    } finally { await h.close(); }
  });
});

describe("SRV-AUTH-01 signed answers: v1 off for a new data directory, cookie sessions named in v2", () => {
  const TS = require("../vendor/transport-sig.js");
  const sha = b => crypto.createHash("sha256").update(b).digest("base64url");
  const get = (h, p, { v2 = true, token = TOKEN_A, headers = {} } = {}) => fetch(h.base + p, { headers: Object.assign({ "X-Trellis-Challenge": TS.nonce() }, token ? { Authorization: "Bearer " + token } : {}, v2 ? { "X-Trellis-Sig-Version": "2" } : {}, headers) });
  test("SRV-AUTH-01 a primary makes its identity key at start, after the v1 decision, so a standby's first copy holds it", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      // no request has been made: with v1 off nothing else would create the key before a standby's first full copy
      assert.ok(fs.existsSync(path.join(h.dataDir, "_server-key.json")), "the key file exists right after start");
      assert.equal(JSON.parse(fs.readFileSync(path.join(h.dataDir, "_transport.json"), "utf8")).sigV1, false, "still decided as a new directory");
    } finally { await h.close(); }
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "server-key.js"), "utf8");
    assert.match(src, /noteWrite\(file\)/, "a new or rotated key is reported to the replication feed");
  });
  test("SRV-AUTH-01 a new data directory signs v2 only (TRELLIS_SYNC_SIG_V1 unset); the choice is kept; on / off override it", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      assert.equal((await get(h, "/v1/data", { v2: false })).headers.get("x-trellis-sig"), null, "no v1 signature");
      assert.equal(TS.parseSig((await get(h, "/v1/data")).headers.get("x-trellis-sig")).v, 2);
      assert.equal(TS.parseSig((await get(h, "/.well-known/trellis-server-key", { token: null })).headers.get("x-trellis-sig")).v, 2, "the key document too, when asked for v2");
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(h.dataDir, "_transport.json"), "utf8")).sigV1, false);
    } finally { await h.close(); }
    const on = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SIG_V1: "on" });
    try { assert.equal(TS.parseSig((await get(on, "/v1/data", { v2: false })).headers.get("x-trellis-sig")).v, 1, "operator opt-out: v1 for older clients"); }
    finally { await on.close(); }
    const { resolveSigV1 } = require("../src/transport-sec");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "trellis-sigv1-"));
    try {
      fs.writeFileSync(path.join(dir, "_secrets.json"), "{}");
      assert.equal(resolveSigV1({ dataDir: dir }), true, "a directory that already holds data keeps v1");
      assert.equal(fs.existsSync(path.join(dir, "_transport.json")), false, "and writes nothing");
      assert.equal(resolveSigV1({ dataDir: dir, sigV1: "off" }), false);
      fs.rmSync(path.join(dir, "_secrets.json"));
      assert.equal(resolveSigV1({ dataDir: dir }), false, "a new one: off");
      fs.writeFileSync(path.join(dir, "_secrets.json"), "{}");
      assert.equal(resolveSigV1({ dataDir: dir }), false, "and stays off once data arrives");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test("SRV-AUTH-01 the command line speaks v2 to a server without v1, and refuses an unsigned answer", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      await h.api("POST", "/v1/tasks", { body: { title: "over v2" } });
      const { createClient } = require("../src/cli/http");
      const store = new Map(); const pins = { get: b => store.get(b), set: (b, v) => store.set(b, v) };
      const c = createClient({ url: h.base, token: TOKEN_A, insecureHttp: true, pins });
      const r = await c.request("GET", "/v1/tasks");
      assert.ok(JSON.stringify(r).includes("over v2"));
      assert.equal([...store.values()][0].b, true, "pinned with v2");
      const strip = async (u, init) => { const hd = Object.assign({}, init.headers); delete hd["X-Trellis-Sig-Version"]; return fetch(u, Object.assign({}, init, { headers: hd })); };
      const c2 = createClient({ url: h.base, token: TOKEN_A, insecureHttp: true, pins, fetchImpl: strip });
      await assert.rejects(c2.request("GET", "/v1/tasks"), e => e.exitCode === 3);
    } finally { await h.close(); }
  });

  test("SRV-AUTH-01 a cookie session named by X-Trellis-Session is in the v2 credential field; another session's answer does not verify", async () => {
    const { createTransportSec } = require("../src/transport-sec");
    const SK = require("../src/server-key");
    const { sessionId } = require("../src/account-util");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "trellis-sess-"));
    const serverKey = SK.createServerKey({ config: { dataDir: dir } });
    const tsec = createTransportSec({ config: {}, serverKey, sigV1: false });
    const mine = sessionId("tas_" + "a".repeat(48)), theirs = sessionId("tas_" + "b".repeat(48));
    assert.match(mine, /^[A-Za-z0-9_-]{22}$/); assert.notEqual(mine, theirs);
    tsec.setSessionIdOf(req => (/acct=a/.test(String(req.headers.cookie || "")) ? mine : /acct=b/.test(String(req.headers.cookie || "")) ? theirs : null));
    const srv = http.createServer((req, res) => { tsec.signAnswers(req, res); res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); });
    await new Promise(r => srv.listen(0, "127.0.0.1", r));
    try {
      const k = serverKey.get();
      const ask = async (cookie, named) => {
        const nonce = TS.nonce();
        const r = await fetch(`http://127.0.0.1:${srv.address().port}/v1/join`, { headers: Object.assign({ "X-Trellis-Challenge": nonce, "X-Trellis-Sig-Version": "2" }, cookie ? { Cookie: cookie } : {}, named ? { "X-Trellis-Session": named } : {}) });
        const bytes = Buffer.from(await r.arrayBuffer()); const s = TS.parseSig(r.headers.get("x-trellis-sig"));
        return cred => SK.verifyWith(k.publicKey, TS.respText({ v: 2, kid: k.kid, status: 200, method: "GET", target: "/v1/join", nonce, t: s.t, mode: "b", bodyHash: sha(bytes), etag: "", cred, epoch: null }), s.sig);
      };
      const ok = await ask("acct=a", mine);
      assert.ok(ok("s:" + mine), "signed for the session that asked"); assert.ok(!ok(null), "not as a session-less answer"); assert.ok(!ok("s:" + theirs));
      const swapped = await ask("acct=b", mine);
      assert.ok(!swapped("s:" + mine), "another session's cookie: not an answer for mine"); assert.ok(swapped("s:-"), "signed as made without a session");
      assert.ok((await ask(null, mine))("s:-"), "no cookie: no session");
      assert.ok((await ask("acct=a", null))(null), "a client that names no session: as before");
    } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
