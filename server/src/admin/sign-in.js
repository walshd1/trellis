"use strict";
/**
 * Signing in to server administration: what the page shows, the first administrator (bootstrap), the two steps of a
 * sign-in, and signing out. Each handler answers one row of src/admin/routes.js, which also says who may use it.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-webauthn.test.js, test/admin-refusals.test.js.
 */
const { HttpError } = require("../trellis");
const { takeAttempt } = require("../attempts"); // the lock-outs count attempts in flight (no check-then-act)
const { NAME_RE, PW_MAX, hashPassword, checkPassword, checkNewPassword, newAdmin, byName, enrolledIn, hasMfa, totpOn, passkeysOf, localFactor, prRequired, pkKind } = require("./account-file");

/** core: what src/admin.js shares with its parts → the handlers. */
function createSignIn({ config, oidc, audit, load, edit, needTransport, checkWrite, cookie, openSession, sendSession, failIp, ipThrottled, mfaAttempt, tooMany, pwFails, mfaFails, useTotp, useRecovery, useAssertion, passkeyFailed, PR_MSG, policyView, setupKeyNs }) {
  /** GET state: what the page should show (public). */
  async function state({ res, send, sess }) {
    const j = load(); const a = sess && sess.admin; const pr = !!a && prRequired(config, j, a);
    return send(res, 200, { bootstrap: Object.keys(j.admins).length === 0, enrolled: enrolledIn(j), oidc: !!(oidc && oidc.enabled), policy: policyView(j),
      session: sess ? { stage: sess.s.stage, csrf: sess.s.csrf, name: a.name, mfa: hasMfa(a), recoveryLeft: (a.recovery || []).filter(x => !x.usedAt).length, amr: sess.s.amr || [], idp: sess.s.idp || null,
        totp: totpOn(a), passkeys: passkeysOf(a).length, phishingResistant: pr, totpAllowed: !(pr && passkeysOf(a).length), limited: sess.s.stage === "recovery" } : null }), true;
  }

  /** POST bootstrap: the first administrator, with a library's setup key. */
  async function bootstrap({ req, res, send, body }) {
    needTransport(req);
    if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled");
    const b = await body();
    const j0 = load();
    if (Object.keys(j0.admins).length) { audit("admin.bootstrap", { result: "fail", reason: "admin_exists" }); throw new HttpError(409, "an administrator exists already; sign in, or use `trellis-sync-server admin create` on the host", { code: "admin_exists" }); }
    const ns = await setupKeyNs(b.setupKey);
    if (!ns) { failIp(req); audit("setup-key.use", { result: "fail", purpose: "bootstrap" }); throw new HttpError(401, "that is not a setup key of this server", { code: "bad_setup_key" }); }
    const name = String(b.name || "").trim();
    if (!NAME_RE.test(name)) throw new HttpError(400, "the name may use letters, digits and . _ @ + - (1 to 64)", { code: "bad_name" });
    checkNewPassword(b.password);
    const pw = hashPassword(b.password);
    const r = await edit(j => {
      if (Object.keys(j.admins).length) throw new HttpError(409, "an administrator exists already", { code: "admin_exists" });
      const a = newAdmin(name, pw); j.admins[a.id] = a; return Object.assign({ a }, openSession(j, a, "enrol", "bootstrap", req));
    });
    audit("setup-key.use", { ns, purpose: "bootstrap", actor: "setup:" + ns.slice(0, 12) });
    audit("admin.create", { target: "admin:" + r.a.id, name, via: "bootstrap", actor: "setup:" + ns.slice(0, 12) });
    return sendSession(req, res, send, 201, { name }, r.token, r.s, b.bearer === true);
  }

  /** POST login: sign-in, step one: name and password. */
  async function password({ req, res, send, body }) {
    needTransport(req);
    if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled");
    const b = await body(); const name = String(b.name || "").trim().toLowerCase().slice(0, 64);
    const a0 = byName(load(), name); const known = a0 ? "admin:" + a0.id : "unknown"; // a typed name is not logged (it may be a password typed in the wrong field)
    // the attempt is counted as pending before the hash is awaited, so requests in flight together cannot all pass the
    // lock-out check (src/attempts.js); the hash itself runs off the event loop
    const t = await takeAttempt([[pwFails, "name:" + name]]);
    if (t.over) { audit("admin.signin", { result: "fail", reason: "locked", target: known }); return tooMany(res, send, pwFails.retryAfterMs("name:" + name), "locked", "too many wrong passwords for this name; try again later"); }
    try {
      const ok = await checkPassword(String(b.password || "").slice(0, PW_MAX), a0 && a0.pw);
      if (!a0 || !ok) { failIp(req); await t.fail(); audit("admin.signin", { result: "fail", reason: "password", target: known }); throw new HttpError(401, "wrong name or password", { code: "bad_login" }); }
    } finally { t.ok(); }
    const r = await edit(j => { const a = j.admins[a0.id]; return Object.assign({ a }, openSession(j, a, localFactor(a) ? "mfa" : "enrol", "password", req)); });
    audit("admin.signin", { result: "ok", step: "password", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage });
    return sendSession(req, res, send, 200, { name: r.a.name }, r.token, r.s, b.bearer === true);
  }

  /** POST login/mfa: sign-in, step two: a TOTP or recovery code. */
  async function code({ req, res, send, body, sess, me, stage }) {
    if (stage !== "mfa") throw new HttpError(409, "this session is not waiting for a code", { code: "wrong_stage" });
    const key = "admin:" + me.id;
    // the attempt is counted as pending before the body and the check below are awaited (src/attempts.js)
    const t = await mfaAttempt(req, key);
    if (!t) { audit("admin.mfa", { result: "fail", reason: "locked" }); return tooMany(res, send, Math.max(mfaFails.retryAfterMs(key), 1000), "mfa_locked", "too many wrong codes; the code step is locked for a while"); }
    let out;
    try {
      const b = await body();
      out = await edit(j => {
        const a = j.admins[me.id]; if (!a) return { ok: false };
        const pr = prRequired(config, j, a);
        if (typeof b.recovery === "string" && b.recovery) { const left = useRecovery(a, b.recovery); return { ok: left >= 0, left, how: "recovery", pr }; }
        if (pr && passkeysOf(a).length) return { ok: false, how: "totp", policy: true };
        return { ok: useTotp(a, b.code), how: "totp", pr };
      });
      if (out.policy) { audit("admin.mfa", { result: "fail", how: "totp", reason: "policy" }); throw new HttpError(403, PR_MSG, { code: "phishing_resistant_required" }); }
      if (!out.ok) {
        const [n] = await t.fail();
        audit("admin.mfa", { result: "fail", how: out.how, reason: "code" });
        if (n === mfaFails.max) audit("admin.lockout", { result: "fail", target: key, minutes: 15 });
        throw new HttpError(401, out.how === "recovery" ? "that recovery code is wrong or was used" : "wrong or already used code", { code: "bad_code" });
      }
    } finally { t.ok(); }
    mfaFails.reset(key);
    // under the phishing-resistant policy a recovery code is break-glass (Account tab only) and TOTP only opens passkey enrolment
    const next = !out.pr ? "full" : out.how === "recovery" ? "recovery" : "pkenrol";
    const amr = (sess.s.amr || ["pwd"]).concat(out.how === "recovery" ? "rec" : "otp");
    if (out.how === "recovery") audit("admin.recovery-used", Object.assign({ target: key, left: out.left }, out.pr ? { bypass: "phishing-resistant" } : {}));
    const r = await edit(j => { delete j.sessions[sess.h]; return openSession(j, j.admins[me.id], next, sess.s.via, req, { amr, idp: sess.s.idp }); });
    audit("admin.signin", { result: "ok", step: out.how, target: key, amr, next: next === "full" ? undefined : next });
    return sendSession(req, res, send, 200, { name: me.name, recoveryLeft: out.how === "recovery" ? out.left : undefined }, r.token, r.s, !sess.viaCookie);
  }

  /** POST login/passkey: sign-in, step two with a passkey or security key (also from a recovery session, to leave its limits). */
  async function passkey({ req, res, send, body, sess, me, stage }) {
    if (stage !== "mfa" && stage !== "recovery") throw new HttpError(409, "this session is not waiting for a second factor", { code: "wrong_stage" });
    const key = "admin:" + me.id;
    const t = await mfaAttempt(req, key);
    if (!t) { audit("admin.mfa", { result: "fail", how: "passkey", reason: "locked" }); return tooMany(res, send, Math.max(mfaFails.retryAfterMs(key), 1000), "mfa_locked", "too many failed attempts; the second step is locked for a while"); }
    let out;
    try {
      const b = await body(64 * 1024);
      out = await edit(j => (j.admins[me.id] ? useAssertion(req, j.admins[me.id], b.credential, sess.h) : { ok: false, reason: "gone" }));
      if (!out.ok) { await passkeyFailed(t, key, out, "admin.mfa"); throw new HttpError(401, out.clone ? "this security key's counter went backwards, so it may have been copied; sign-in refused (use another key or a recovery code)" : "the passkey check failed; try again", { code: out.clone ? "passkey_clone" : "bad_passkey" }); }
    } finally { t.ok(); }
    mfaFails.reset(key);
    const amr = (sess.s.amr || ["pwd"]).concat(pkKind(out.pk));
    const r = await edit(j => { delete j.sessions[sess.h]; return openSession(j, j.admins[me.id], "full", sess.s.via, req, { amr, idp: sess.s.idp }); });
    audit("admin.signin", { result: "ok", step: "passkey", target: key, amr, credential: out.pk.id.slice(0, 16) });
    return sendSession(req, res, send, 200, { name: me.name }, r.token, r.s, !sess.viaCookie);
  }

  /** POST logout. */
  async function signOut({ req, res, send, sess, me }) {
    checkWrite(req, sess);
    await edit(j => { delete j.sessions[sess.h]; });
    audit("admin.signout", { target: "admin:" + me.id });
    return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
  }

  return { state, bootstrap, password, code, passkey, signOut };
}

module.exports = { createSignIn };
