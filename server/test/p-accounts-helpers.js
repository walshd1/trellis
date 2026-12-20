"use strict";
/* Helpers for the hosted-accounts tests (package p-accounts, src/accounts.js): a SaaS server with a local fake mailer, a
 * browser-like client with a cookie jar and the CSRF header, and the sign-up → verify flow. Never a real mail service.
 * startSaas(env, opts) → startApp's handle plus {mails, waitMail(pred), client(), signup(email, pass) → client}; fakeSmtp() → a
 * local SMTP server for the cluster tests' node processes (p-accounts-cluster, p-billing-cluster). */
const { startApp } = require("./helpers");

const PASS = "correct horse battery staple";

async function startSaas(env = {}, opts = {}) {
  const mails = [];
  const h = await startApp(Object.assign({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: "test-saas-secret-0123456789abcdefghijklmnop", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_SAAS_SIGNUP_MAX: "0", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0", TRELLIS_SYNC_SAAS_RESET_MAX: "0" }, env),
    Object.assign({ accountMail: async (to, subject, text, kind) => { mails.push({ to, subject, text, kind }); } }, opts));
  h.mails = mails;
  /** Wait for a mail matching pred (to, kind or a function) → it. */
  h.waitMail = async (pred, ms = 15000) => { // generous: a loaded machine (the full suite in parallel) sends late
    const ok = typeof pred === "function" ? pred : m => m.to === pred.to && (!pred.kind || m.kind === pred.kind);
    const t0 = Date.now();
    for (;;) { const m = mails.find(ok); if (m) { mails.splice(mails.indexOf(m), 1); return m; } if (Date.now() - t0 > ms) throw new Error("no mail " + JSON.stringify(pred && pred.to)); await new Promise(r => setTimeout(r, 10)); }
  };
  h.client = () => client(h.base);
  /** Sign up and verify email → a signed-in client (client.ns: the library, read from the data directory). */
  h.signup = async (email, pass = PASS) => {
    const c = h.client();
    const r = await c.call("POST", "/account/api/signup", { email, passphrase: pass });
    if (r.status !== 202) throw new Error("signup " + r.status + " " + r.text);
    const m = await h.waitMail({ to: email.toLowerCase(), kind: "account-verify" });
    const v = await c.call("POST", "/account/api/verify", { token: tokenIn(m.text, "verify"), passphrase: pass });
    if (v.status !== 201) throw new Error("verify " + v.status + " " + v.text);
    c.account = v.json.account;
    c.ns = (await h.app.accounts.findByEmail(email)).ns;
    return c;
  };
  return h;
}
/** The token of a "#trellis-<kind>=…" link in a mail. */
function tokenIn(text, kind) { const m = new RegExp("#trellis-" + kind + "=([A-Za-z0-9_.-]+)").exec(text); if (!m) throw new Error("no " + kind + " link in: " + text); return m[1]; }

/** A browser-like client of base: keeps the account cookie and sends the CSRF value it was given. */
function client(base) {
  const c = { cookie: null, csrf: null };
  c.call = async (method, p, body, o = {}) => {
    const headers = Object.assign({}, c.cookie ? { Cookie: c.cookie } : {}, c.csrf && !o.noCsrf ? { "X-Trellis-CSRF": c.csrf } : {}, o.headers || {});
    let payload;
    if (body !== undefined) { headers["Content-Type"] = headers["Content-Type"] || "application/json"; payload = typeof body === "string" ? body : JSON.stringify(body); }
    const res = await fetch(base + p, { method, headers, body: payload });
    const sc = res.headers.get("set-cookie");
    if (sc) { const kv = /^([^=;]+)=([^;]*)/.exec(sc); c.cookie = kv && kv[2] ? kv[1] + "=" + kv[2] : null; c.rawCookie = sc; }
    const buf = Buffer.from(await res.arrayBuffer());
    const text = buf.toString("utf8");
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (json && typeof json.csrf === "string") c.csrf = json.csrf;
    return { status: res.status, json, text, buf, headers: res.headers };
  };
  return c;
}
/** A device id and credential as lib/device-auth.js makes them. */
function newDevice() {
  const crypto = require("node:crypto");
  return { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url") };
}

/** A minimal fake SMTP server (AUTH PLAIN), recording each message's recipient and decoded body. */
function fakeSmtp() {
  const net = require("node:net");
  const messages = [];
  const server = net.createServer(sock => {
    let buf = "", data = false, body = [], rcpt = [];
    sock.write("220 fake ESMTP\r\n");
    sock.on("data", d => {
      buf += d.toString("utf8"); let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === ".") { data = false; const raw = body.join("\r\n"); messages.push({ to: rcpt.slice(), text: Buffer.from(raw.split("\r\n\r\n").slice(1).join("").replace(/\r\n/g, ""), "base64").toString("utf8") }); body = []; sock.write("250 ok\r\n"); }
          else body.push(line.startsWith("..") ? line.slice(1) : line);
          continue;
        }
        const up = line.toUpperCase();
        if (up.startsWith("EHLO")) sock.write("250-fake\r\n250 AUTH PLAIN\r\n");
        else if (up.startsWith("AUTH PLAIN")) sock.write("235 ok\r\n");
        else if (up.startsWith("MAIL FROM:")) { rcpt = []; sock.write("250 ok\r\n"); }
        else if (up.startsWith("RCPT TO:")) { rcpt.push(line.slice(line.indexOf("<") + 1, line.lastIndexOf(">"))); sock.write("250 ok\r\n"); }
        else if (up === "DATA") { data = true; sock.write("354 go\r\n"); }
        else if (up === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("502 unknown\r\n");
      }
    });
    sock.on("error", () => {});
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ port: server.address().port, messages, close: () => new Promise(c => server.close(c)) })));
}

module.exports = { startSaas, client, tokenIn, newDevice, PASS, fakeSmtp };
