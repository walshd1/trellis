"use strict";
/* E-mail reminders and the daily overdue digest (Vikunja VK-D04) over a fake SMTP server (node:net). Test ids EM-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const tls = require("node:tls");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { startApp, TOKEN_A } = require("./helpers");
const { sendMail, buildMessage } = require("../src/smtp");
let haveOpenssl = true; try { execFileSync("openssl", ["version"], { stdio: "ignore" }); } catch { haveOpenssl = false; }

/** Fake SMTP server: EHLO with AUTH PLAIN LOGIN, records each message. */
function fakeSmtp({ requireAuth = true, authMech = "PLAIN LOGIN", failRcpt = false } = {}) {
  const messages = []; const sessions = [];
  const server = net.createServer(sock => {
    const s = { lines: [], auth: null }; sessions.push(s);
    let buf = "", data = false, body = [], mail = null, rcpt = [], loginStep = 0, loginUser = "";
    sock.write("220 fake.smtp ESMTP ready\r\n");
    sock.on("data", d => {
      buf += d.toString("utf8"); let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === ".") { data = false; messages.push({ from: mail, to: rcpt.slice(), raw: body.join("\r\n"), auth: s.auth }); body = []; sock.write("250 2.0.0 queued as 42\r\n"); } else body.push(line.startsWith("..") ? line.slice(1) : line); continue; }
        s.lines.push(line);
        if (loginStep === 1) { loginUser = Buffer.from(line, "base64").toString(); loginStep = 2; sock.write("334 UGFzc3dvcmQ6\r\n"); continue; }
        if (loginStep === 2) { s.auth = { user: loginUser, pass: Buffer.from(line, "base64").toString(), mech: "LOGIN" }; loginStep = 0; sock.write("235 ok\r\n"); continue; }
        const up = line.toUpperCase();
        if (up.startsWith("EHLO")) sock.write(`250-fake.smtp\r\n250-AUTH ${authMech}\r\n250 8BITMIME\r\n`);
        else if (up.startsWith("AUTH PLAIN ")) { const p = Buffer.from(line.slice(11), "base64").toString().split("\0"); s.auth = { user: p[1], pass: p[2], mech: "PLAIN" }; sock.write("235 2.7.0 ok\r\n"); }
        else if (up === "AUTH LOGIN") { loginStep = 1; sock.write("334 VXNlcm5hbWU6\r\n"); }
        else if (up.startsWith("MAIL FROM:")) { if (requireAuth && !s.auth) sock.write("530 auth required\r\n"); else { mail = /<([^>]*)>/.exec(line)[1]; rcpt = []; sock.write("250 ok\r\n"); } }
        else if (up.startsWith("RCPT TO:")) { if (failRcpt) sock.write("550 no such user\r\n"); else { rcpt.push(/<([^>]*)>/.exec(line)[1]); sock.write("250 ok\r\n"); } }
        else if (up === "DATA") { data = true; sock.write("354 go ahead\r\n"); }
        else if (up === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("502 unknown\r\n");
      }
    });
    sock.on("error", () => {});
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ server, port: server.address().port, messages, sessions, close: () => new Promise(c => server.close(c)) })));
}
const bodyOf = raw => Buffer.from(raw.split("\r\n\r\n").slice(1).join("").replace(/\r\n/g, ""), "base64").toString("utf8");
const subjectOf = raw => { const m = /^Subject: (.*)$/m.exec(raw); const v = m ? m[1] : ""; const e = /^=\?UTF-8\?B\?(.*)\?=$/.exec(v); return e ? Buffer.from(e[1], "base64").toString("utf8") : v; };

describe("SMTP client", () => {
  test("EM-01 AUTH PLAIN, AUTH LOGIN, dot-stuffing, UTF-8 subject; SMTP errors reject", async () => {
    const smtp = await fakeSmtp();
    try {
      const r = await sendMail({ host: "127.0.0.1", port: smtp.port, starttls: false, user: "bot@example.com", pass: "s3cret", from: "Trellis <bot@example.com>", to: "me@example.com", subject: "Fällig: Bericht", text: "line one\n.leading dot\nend" });
      assert.deepEqual(r.accepted, ["me@example.com"]);
      const m = smtp.messages[0];
      assert.equal(m.from, "bot@example.com"); assert.deepEqual(m.to, ["me@example.com"]);
      assert.deepEqual(m.auth, { user: "bot@example.com", pass: "s3cret", mech: "PLAIN" });
      assert.equal(subjectOf(m.raw), "Fällig: Bericht");
      assert.equal(bodyOf(m.raw), "line one\r\n.leading dot\r\nend");
      assert.match(m.raw, /^Auto-Submitted: auto-generated$/m);
    } finally { await smtp.close(); }
    const login = await fakeSmtp({ authMech: "LOGIN" });
    try {
      await sendMail({ host: "127.0.0.1", port: login.port, starttls: false, user: "u", pass: "p", from: "a@b.co", to: ["x@y.co", "z@y.co"], subject: "s", text: "t" });
      assert.deepEqual(login.messages[0].auth, { user: "u", pass: "p", mech: "LOGIN" });
      assert.deepEqual(login.messages[0].to, ["x@y.co", "z@y.co"]);
    } finally { await login.close(); }
    const bad = await fakeSmtp({ failRcpt: true });
    try { await assert.rejects(sendMail({ host: "127.0.0.1", port: bad.port, starttls: false, user: "u", pass: "p", from: "a@b.co", to: "x@y.co", subject: "s", text: "t" }), /RCPT failed: 550/); }
    finally { await bad.close(); }
    assert.match(buildMessage({ from: "a@b.co", to: ["c@d.co"], subject: "plain", text: "x" }), /^Subject: plain$/m);
  });

  test("EM-06 both TLS paths refuse a server that offers only TLS 1.1, even when the process default allows it", { skip: !haveOpenssl && "openssl not found" }, async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-smtp-tls-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "k.pem", "-out", "c.pem", "-days", "1", "-subj", "/CN=smtp.test"], { cwd: d, stdio: "ignore" });
    const tlsOld = { key: fs.readFileSync(path.join(d, "k.pem")), cert: fs.readFileSync(path.join(d, "c.pem")), maxVersion: "TLSv1.1", ciphers: "DEFAULT@SECLEVEL=0" };
    fs.rmSync(d, { recursive: true, force: true });
    // a server stuck on TLS 1.1 that would otherwise answer the greeting; the client's own default is lowered, as
    // --tls-min-v1.0 would, so only the client's explicit floor stops the handshake
    const implicit = tls.createServer(tlsOld, s => { s.on("error", () => {}); s.write("220 old.smtp ESMTP\r\n"); });
    const starttls = net.createServer(sock => {
      sock.on("error", () => {}); sock.write("220 old.smtp ESMTP\r\n");
      sock.on("data", function onData(b) {
        const line = b.toString().trim().toUpperCase();
        if (line.startsWith("EHLO")) sock.write("250-old.smtp\r\n250 STARTTLS\r\n");
        else if (line === "STARTTLS") { sock.removeListener("data", onData); sock.write("220 go\r\n"); new tls.TLSSocket(sock, { isServer: true, secureContext: tls.createSecureContext(tlsOld) }).on("error", () => {}).on("data", () => {}); }
      });
    });
    const listen = srv => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));
    const [p1, p2] = [await listen(implicit), await listen(starttls)];
    const before = tls.DEFAULT_MIN_VERSION; tls.DEFAULT_MIN_VERSION = "TLSv1";
    try {
      const weak = { ca: tlsOld.cert, servername: "smtp.test", ciphers: "DEFAULT@SECLEVEL=0" };
      const common = { host: "127.0.0.1", from: "a@example.org", to: "b@example.org", subject: "s", text: "t", tls: weak, timeoutMs: 5000 };
      for (const o of [{ port: p1, secure: true }, { port: p2, starttls: "require" }]) {
        const err = await sendMail(Object.assign({}, common, o)).then(() => null, e => e);
        assert.ok(err, `port ${o.port}: mail went out over TLS 1.1`);
        assert.equal(typeof err.code, "string", `port ${o.port}: expected a TLS handshake error, got ${err.message}`);
        assert.match(err.code, /^ERR_SSL|EPROTO|ECONNRESET/, err.message);
      }
    } finally {
      tls.DEFAULT_MIN_VERSION = before;
      await new Promise(r => implicit.close(r)); await new Promise(r => starttls.close(r));
    }
  });

  test("EM-05 the reply reader has line and size limits; an address with a line break is refused before connecting", async () => {
    /** A server that greets with `greeting` (and keeps the connection open). */
    const hostile = greeting => new Promise(r => {
      const server = net.createServer(sock => { sock.on("error", () => {}); sock.write(greeting); });
      server.listen(0, "127.0.0.1", () => r({ port: server.address().port, close: () => new Promise(c => { server.close(c); }) }));
    });
    const send = port => sendMail({ host: "127.0.0.1", port, starttls: false, from: "a@b.co", to: "x@y.co", subject: "s", text: "t", timeoutMs: 5000 });
    const long = await hostile("220 " + "x".repeat(100000)); // no end of line: a reply that never ends
    try { await assert.rejects(send(long.port), e => e.code === "smtp_protocol" && /too long/.test(e.message) && !e.message.includes("xxxx")); }
    finally { await long.close(); }
    const many = await hostile("220-hi\r\n".repeat(1000) + "220 ok\r\n");
    try { await assert.rejects(send(many.port), e => e.code === "smtp_protocol" && /too many lines/.test(e.message)); }
    finally { await many.close(); }
    const smtp = await fakeSmtp({ requireAuth: false });
    try {
      for (const bad of [{ to: "x@y.co\r\nRCPT TO:<z@evil.example>" }, { from: "a@b.co\nBcc: z@evil.example" }, { to: ["ok@y.co", "x@y.co\r\n"] }]) {
        await assert.rejects(sendMail(Object.assign({ host: "127.0.0.1", port: smtp.port, starttls: false, from: "a@b.co", to: "x@y.co", subject: "s", text: "t" }, bad)), e => e.code === "bad_address");
      }
      assert.equal(smtp.sessions.length, 0, "refused before connecting");
      await sendMail({ host: "127.0.0.1", port: smtp.port, starttls: false, from: "Trellis <a@b.co>", to: "x@y.co", subject: "s", text: "t" });
      assert.equal(smtp.messages.length, 1, "a normal reply still works");
    } finally { await smtp.close(); }
  });
});

describe("e-mail reminders and digest on the server", () => {
  let h, smtp, now;
  const clock = () => new Date(now);
  before(async () => {
    smtp = await fakeSmtp();
    now = new Date(2026, 10, 16, 7, 0, 0);
    h = await startApp({ TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(smtp.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_USER: "bot@example.com", TRELLIS_SYNC_SMTP_PASS: "pw", TRELLIS_SYNC_SMTP_FROM: "Trellis <bot@example.com>", TRELLIS_SYNC_WEB_DIR: "off" }, { clock });
    await h.api("POST", "/v1/tasks", { body: { title: "Pay rent", props: { due: "2026-11-14" } } });
    await h.api("POST", "/v1/tasks", { body: { title: "Dentist", props: { due: "2026-11-16T15:00", reminders: [{ id: "r1", type: "rel", anchor: "due", offsetMin: -30 }, { id: "r2", type: "abs", at: "2026-11-16T07:30" }] } } });
    await h.api("POST", "/v1/tasks", { body: { title: "Later", props: { due: "2026-11-30" } } });
    const done = await h.api("POST", "/v1/tasks", { body: { title: "Old done", props: { due: "2026-11-10" } } });
    await h.api("POST", `/v1/tasks/${done.json.id}/complete`);
  });
  after(async () => { await h.close(); await smtp.close(); });

  test("EM-02 settings: opt-in per account, validation, test e-mail", async () => {
    const g = await h.api("GET", "/v1/integrations");
    assert.equal(g.json.smtpConfigured, true); assert.equal(g.json.email.reminders, false);
    assert.equal((await h.api("PATCH", "/v1/integrations", { body: { email: { reminders: true } } })).status, 400, "needs an address first");
    assert.equal((await h.api("PATCH", "/v1/integrations", { body: { email: { to: "not-an-address" } } })).status, 400);
    assert.equal((await h.api("PATCH", "/v1/integrations", { body: { email: { digestTime: "25:00" } } })).status, 400);
    const p = await h.api("PATCH", "/v1/integrations", { body: { email: { to: "me@example.com", reminders: true, digest: true, digestTime: "08:00" } } });
    assert.equal(p.status, 200); assert.equal(p.json.email.digest, true);
    // SRV-OUTBOUND-05: nothing but the confirmation goes to an address until its owner confirms it
    assert.equal(p.json.email.verified, false);
    const n0 = smtp.messages.length;
    const no = await h.api("POST", "/v1/integrations/email/test");
    assert.equal(no.status, 403); assert.equal(no.json.code, "mail_unverified");
    assert.equal((await h.api("POST", "/v1/integrations/email/digest")).status, 403);
    assert.equal(smtp.messages.length, n0, "nothing sent");
    assert.equal((await h.api("POST", "/v1/integrations/email/verify")).status, 200);
    const cm = smtp.messages.at(-1); assert.equal(subjectOf(cm.raw), "Confirm your e-mail address for Trellis"); assert.deepEqual(cm.to, ["me@example.com"]);
    const code = /^tmv_[A-Za-z0-9_-]{43}$/m.exec(bodyOf(cm.raw))[0];
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.verifyPending, true);
    const ok = await h.api("POST", "/v1/integrations/email/confirm", { body: { token: code } });
    assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.verified, true);
    assert.equal((await h.api("GET", "/v1/integrations")).json.email.verified, true);
    const t = await h.api("POST", "/v1/integrations/email/test");
    assert.equal(t.status, 200);
    assert.equal(subjectOf(smtp.messages.at(-1).raw), "Trellis test e-mail");
    assert.equal((await h.api("GET", "/v1/integrations", { token: "token-bravo-0123456789abcdef" })).json.email.to, "", "other accounts are separate");
  });

  test("EM-03 scheduler: reminders are mailed once when due; the digest goes out once a day at its time with overdue and due-today tasks", async () => {
    const before = smtp.messages.length;
    now = new Date(2026, 10, 16, 7, 10);
    let r = await h.app.integrations.tick(now);
    assert.equal(r.reminders, 0); assert.equal(r.digests, 0);
    now = new Date(2026, 10, 16, 7, 31);
    r = await h.app.integrations.tick(now);
    assert.equal(r.reminders, 1);
    let m = smtp.messages.at(-1);
    assert.equal(subjectOf(m.raw), "Reminder: Dentist"); assert.match(bodyOf(m.raw), /2026-11-16 07:30: Dentist/);
    r = await h.app.integrations.tick(new Date(2026, 10, 16, 7, 40));
    assert.equal(r.reminders, 0, "not sent twice");
    now = new Date(2026, 10, 16, 8, 0);
    r = await h.app.integrations.tick(now);
    assert.equal(r.digests, 1);
    m = smtp.messages.at(-1);
    assert.equal(subjectOf(m.raw), "Trellis: 1 overdue, 1 due today");
    const body = bodyOf(m.raw);
    assert.match(body, /Overdue \(1\):\r?\n  - Pay rent \(due 2026-11-14\)/);
    assert.match(body, /Due today \(1\):\r?\n  - Dentist/);
    assert.doesNotMatch(body, /Later|Old done/);
    r = await h.app.integrations.tick(new Date(2026, 10, 16, 9, 0));
    assert.equal(r.digests, 0, "one digest a day");
    now = new Date(2026, 10, 16, 14, 31);
    r = await h.app.integrations.tick(now);
    assert.equal(r.reminders, 1);
    assert.match(subjectOf(smtp.messages.at(-1).raw), /Reminder: Dentist/);
    assert.match(bodyOf(smtp.messages.at(-1).raw), /Due 2026-11-16 14:30/);
    assert.equal(smtp.messages.length - before, 3);
    // opt out
    await h.api("PATCH", "/v1/integrations", { body: { email: { reminders: false, digest: false } } });
    r = await h.app.integrations.tick(new Date(2026, 10, 17, 9, 0));
    assert.equal(r.digests + r.reminders, 0);
    const d = await h.api("POST", "/v1/integrations/email/digest");
    assert.equal(d.status, 200); assert.equal(d.json.sent, true);
  });

  test("EM-04 without SMTP configured the e-mail routes answer 501 and the scheduler skips mail", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      await h2.api("PATCH", "/v1/integrations", { body: { email: { to: "me@example.com", digest: true } } });
      assert.equal((await h2.api("GET", "/v1/integrations")).json.smtpConfigured, false);
      assert.equal((await h2.api("POST", "/v1/integrations/email/test")).status, 501);
      const r = await h2.app.integrations.tick(new Date(2026, 10, 16, 23, 0));
      assert.equal(r.digests, 0);
    } finally { await h2.close(); }
    assert.equal(TOKEN_A.length > 0, true);
  });
});
