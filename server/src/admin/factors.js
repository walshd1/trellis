"use strict";
/**
 * An administrator's own second factors: registering, listing, renaming and removing passkeys, setting up an
 * authenticator app, and new recovery codes. Each handler answers one row of src/admin/routes.js; the checks themselves
 * are in src/admin/second-factor.js.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-webauthn.test.js, test/admin-refusals.test.js.
 */
const { HttpError } = require("../trellis");
const { takeAttempt } = require("../attempts");
const TOTP = require("../totp");
const WA = require("../webauthn");
const { rid, passkeysOf, totpOn, prRequired, pkKind } = require("./account-file");

const MAX_PASSKEYS = 20;
/** The QR code (SVG) of an otpauth URI, or null when the vendored encoder is missing. */
function qrSvg(uri) { try { const Q = require("../../vendor/qr.js"); return Q.toSvg(Q.encode(uri, { ecl: "M" }), { border: 4, scale: 5 }); } catch (e) { return null; } }

/** core: what src/admin.js shares with its parts → the handlers. */
function createFactors({ config, audit, now, iso, load, edit, checkWrite, openSession, sendSession, tooMany, mfaFails, newRecovery, takeChallenge, rpIdOf, originsOf, requireUv, pkView, registerOptions, assertOptions, stepUp }) {
  const cleanName = x => String(x == null ? "" : x).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64);
  const cleanTransports = t => (Array.isArray(t) ? t.filter(x => typeof x === "string" && /^[a-z-]{2,16}$/.test(x)).slice(0, 6) : []);

  /** POST webauthn/auth/options: a fresh challenge for a registered passkey. */
  async function passkeyChallenge({ req, res, send, body, sess, me, stage }) {
    if (!["mfa", "recovery", "full"].includes(stage)) throw new HttpError(409, "this session cannot use a passkey now", { code: "wrong_stage" });
    await body();
    const a = load().admins[me.id];
    if (!passkeysOf(a).length) throw new HttpError(409, "no passkey is registered for this administrator", { code: "no_passkey" });
    return send(res, 200, { publicKey: assertOptions(req, a, sess.h) });
  }

  /** POST webauthn/register/options: what the browser needs to make a passkey, with a fresh challenge. */
  async function startPasskey({ req, res, send, body, sess, me, stage }) {
    if (!["enrol", "pkenrol", "recovery", "full"].includes(stage)) throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
    const b = await body(64 * 1024);
    if (stage === "full") await stepUp(req, sess, b, "admin.passkey-add");
    const a = await edit(j => {
      const x = j.admins[me.id]; if (passkeysOf(x).length >= MAX_PASSKEYS) throw new HttpError(409, `at most ${MAX_PASSKEYS} passkeys per administrator`, { code: "too_many" });
      if (!x.webauthnUser) x.webauthnUser = rid(16); return x;
    });
    return send(res, 200, { publicKey: registerOptions(req, a, sess.h) }, { "Cache-Control": "no-store" });
  }

  /** POST webauthn/register/verify: check the new passkey and keep it; at enrolment this opens the full session. */
  async function addPasskey({ req, res, send, body, sess, me, stage }) {
    if (!["enrol", "pkenrol", "recovery", "full"].includes(stage)) throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
    const b = await body(64 * 1024); const key = "admin:" + me.id;
    const ch = takeChallenge(sess.h, "create");
    const c = b.credential && typeof b.credential === "object" ? b.credential : {}, cr = c.response && typeof c.response === "object" ? c.response : {};
    let v;
    try {
      if (!ch) throw new WA.WebAuthnError("challenge", "start the registration again (the challenge expired or was used)");
      v = WA.verifyRegistration({ attestationObject: cr.attestationObject, clientDataJSON: cr.clientDataJSON, id: c.rawId || c.id, challenge: ch, origins: originsOf(req), rpId: rpIdOf(req), requireUv: requireUv() });
    } catch (e) {
      if (!(e instanceof WA.WebAuthnError)) throw e;
      audit("admin.passkey-add", { result: "fail", target: key, reason: e.code });
      throw new HttpError(400, "the passkey could not be registered: " + e.message, { code: "bad_passkey" });
    }
    const name = cleanName(b.name) || "Passkey";
    const out = await edit(j => {
      if (Object.values(j.admins).some(x => passkeysOf(x).some(pk => pk.id === v.credId))) throw new HttpError(409, "this passkey is registered already", { code: "passkey_exists" });
      const a = j.admins[me.id]; if (!Array.isArray(a.passkeys)) a.passkeys = [];
      if (a.passkeys.length >= MAX_PASSKEYS) throw new HttpError(409, `at most ${MAX_PASSKEYS} passkeys per administrator`, { code: "too_many" });
      const pk = { id: v.credId, name, spki: v.spki, alg: v.alg, signCount: v.signCount, uv: v.uv, be: v.be, bs: v.bs, transports: cleanTransports(cr.transports), aaguid: v.aaguid, attestation: v.attestation, fmt: v.fmt, createdAt: iso(), lastUsedAt: null };
      a.passkeys.push(pk);
      let codes = null, next = null;
      if (stage === "enrol" || stage === "pkenrol") { // enrolment: the session opens, like a confirmed TOTP; a first factor brings recovery codes
        if (!(a.recovery || []).some(x => !x.usedAt)) codes = newRecovery(a);
        delete j.sessions[sess.h]; next = openSession(j, a, "full", sess.s.via, req, { amr: (sess.s.amr || ["pwd"]).concat(pkKind(pk)), idp: sess.s.idp });
      }
      return { pk, codes, next };
    });
    audit("admin.passkey-add", { target: key, credential: out.pk.id.slice(0, 16), name, kind: pkKind(out.pk), uv: out.pk.uv, attestation: out.pk.attestation, fmt: out.pk.fmt });
    if (stage === "enrol") audit("admin.mfa-enrol", { target: key, how: "passkey" });
    const answer = { passkey: pkView(out.pk), recoveryCodes: out.codes || undefined };
    if (out.next) return sendSession(req, res, send, 200, answer, out.next.token, out.next.s, !sess.viaCookie);
    return send(res, 200, Object.assign(answer, { stage }));
  }

  /** GET passkeys: the administrator's own passkeys. */
  const listPasskeys = ({ res, send, me }) => send(res, 200, { passkeys: passkeysOf(me).map(pkView) });

  /** PATCH passkeys/:id: rename one of the administrator's own passkeys. */
  async function renamePasskey({ res, send, body, me, params }) {
    const key = "admin:" + me.id;
    const b = await body(); const name = cleanName(b.name);
    if (!name) throw new HttpError(400, "give the passkey a name (1 to 64 characters)", { code: "bad_name" });
    const ok = await edit(j => { const pk = passkeysOf(j.admins[me.id]).find(x => x.id === params.id); if (pk) pk.name = name; return !!pk; });
    if (!ok) throw new HttpError(404, "no such passkey");
    audit("admin.passkey-rename", { target: key, credential: params.id.slice(0, 16), name });
    return send(res, 200, { ok: true });
  }

  /** DELETE passkeys/:id: remove one of the administrator's own passkeys (never the last second factor). */
  async function removePasskey({ req, res, send, body, sess, me, stage, params }) {
    const key = "admin:" + me.id;
    checkWrite(req, sess);
    // a full session proves a current factor first (a left-open console can't strip the owner's keys); a recovery session already did, with a code
    if (stage === "full") await stepUp(req, sess, await body(), "admin.passkey-remove");
    const out = await edit(j => {
      const a = j.admins[me.id], list = passkeysOf(a), i = list.findIndex(x => x.id === params.id);
      if (i < 0) return { err: "none" };
      if (!(totpOn(a) || list.length > 1 || a.oidcMfaAt)) return { err: "last" };
      return { pk: list.splice(i, 1)[0] };
    });
    if (out.err === "none") throw new HttpError(404, "no such passkey");
    if (out.err === "last") { audit("admin.passkey-remove", { result: "fail", target: key, reason: "last_factor" }); throw new HttpError(409, "this is your only second factor: add another passkey or an authenticator app first", { code: "last_factor" }); }
    audit("admin.passkey-remove", { target: key, credential: out.pk.id.slice(0, 16), name: out.pk.name });
    return send(res, 200, { ok: true });
  }

  /** POST totp/new: a new authenticator secret, waiting for its first code. */
  async function startTotp({ req, res, send, body, sess, me, stage }) {
    if (stage !== "enrol" && stage !== "full") throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
    const b = await body();
    if (stage === "full") await stepUp(req, sess, b, "admin.mfa-reset"); // replacing or adding: a current second factor is needed
    const secret = TOTP.newSecret();
    await edit(j => { j.admins[me.id].totpPending = { secret, createdAt: new Date(now()).toISOString() }; });
    const uri = TOTP.otpauthUri({ secret, account: me.name, issuer: config.adminIssuer || "Trellis sync" });
    return send(res, 200, { secret, uri, qr: qrSvg(uri) }, { "Cache-Control": "no-store" });
  }

  /** POST totp/confirm: the first code of the new secret turns it on; at enrolment this opens the session. */
  async function confirmTotp({ req, res, send, body, sess, me, stage }) {
    if (stage !== "enrol" && stage !== "full") throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
    const b = await body();
    const key = "admin:" + me.id;
    const t = await takeAttempt([[mfaFails, key]]);
    if (t.over) return tooMany(res, send, mfaFails.retryAfterMs(key), "mfa_locked");
    let out;
    try {
      out = await edit(j => {
        const a = j.admins[me.id]; const pend = a.totpPending;
        if (!pend) return { err: "no_pending" };
        const step = TOTP.verifyTotp(TOTP.base32Decode(pend.secret), b.code, now(), {});
        if (step < 0) return { err: "bad_code" };
        const replaced = !!(a.totp && a.totp.confirmedAt);
        a.totp = { secret: pend.secret, confirmedAt: new Date(now()).toISOString(), lastStep: step }; a.totpPending = null;
        const codes = newRecovery(a);
        let next = null; if (stage === "enrol") { delete j.sessions[sess.h]; next = openSession(j, a, prRequired(config, j, a) ? "pkenrol" : "full", sess.s.via, req, { amr: (sess.s.amr || ["pwd"]).concat("otp"), idp: sess.s.idp }); }
        return { codes, replaced, next };
      });
      if (out.err === "no_pending") throw new HttpError(409, "start the enrolment first", { code: "no_pending" });
      if (out.err) { await t.fail(); audit("admin.mfa-enrol", { result: "fail", reason: "code" }); throw new HttpError(401, "that code does not match; check the time on your device", { code: "bad_code" }); }
    } finally { t.ok(); }
    audit(out.replaced ? "admin.mfa-reset" : "admin.mfa-enrol", { target: key, how: "totp" });
    if (out.next) return sendSession(req, res, send, 200, { recoveryCodes: out.codes }, out.next.token, out.next.s, !sess.viaCookie);
    return send(res, 200, { recoveryCodes: out.codes, stage: "full" });
  }

  /** POST recovery-codes: ten new recovery codes (the old ones stop working). */
  async function recoveryCodes({ req, res, send, body, sess, me }) {
    const b = await body(64 * 1024);
    await stepUp(req, sess, b, "admin.recovery-codes");
    const codes = await edit(j => newRecovery(j.admins[me.id]));
    audit("admin.recovery-codes", { target: "admin:" + me.id, count: codes.length });
    return send(res, 200, { recoveryCodes: codes });
  }

  return { passkeyChallenge, startPasskey, addPasskey, listPasskeys, renamePasskey, removePasskey, startTotp, confirmTotp, recoveryCodes };
}

module.exports = { createFactors };
