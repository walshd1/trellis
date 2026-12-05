"use strict";
/* Helpers for the hosted-accounts tests (package p-accounts, src/accounts.js): a SaaS server with a local fake mailer, a
 * browser-like client with a cookie jar and the CSRF header, and the sign-up → verify flow. Never a real mail service.
 * startSaas(env, opts) → startApp's handle plus {mails, waitMail(pred), client(), signup(email, pass) → client}. */
const { startApp } = require("./helpers");

const PASS = "correct horse battery staple";

async function startSaas(env = {}, opts = {}) {
  const mails = [];
  const h = await startApp(Object.assign({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: "test-saas-secret-0123456789abcdefghijklmnop", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_SAAS_SIGNUP_MAX: "0", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0", TRELLIS_SYNC_SAAS_RESET_MAX: "0" }, env),
    Object.assign({ accountMail: async (to, subject, text, kind) => { mails.push({ to, subject, text, kind }); } }, opts));
  h.mails = mails;
  /** Wait for a mail matching pred (to, kind or a function) → it. */
  h.waitMail = async (pred, ms = 3000) => {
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

module.exports = { startSaas, client, tokenIn, newDevice, PASS };
