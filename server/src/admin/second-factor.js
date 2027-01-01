"use strict";
/**
 * Administrators' second factors: TOTP codes, recovery codes, passkeys and security keys (src/webauthn.js) with their
 * single-use challenges, and the step-up check before a sensitive change. Every wrong answer counts against the lock-out.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-webauthn.test.js, test/admin-refusals.test.js.
 */
const crypto = require("node:crypto");
const { HttpError } = require("../trellis");
const { pinnedOrigin: originPin } = require("../security");
const { takeAttempt } = require("../attempts"); // the code step's lock-out counts attempts in flight (no check-then-act)
const TOTP = require("../totp");
const WA = require("../webauthn");
const { passkeysOf, localFactor, prRequired, pkKind } = require("./account-file");

const CHALLENGE_MS = 3 * 60 * 1000;

/** opts: {config, now() (ms), edit (admin/account-store.js), audit, mfaFails (the lock-out), failIp(req)} → the checks below. */
function createSecondFactor({ config, now, edit, audit, mfaFails, failIp }) {
  /** Check a TOTP code for admin id in j (replay: only steps after the last used) → true, recording the step. */
  function useTotp(a, code) {
    if (!a.totp || !a.totp.secret) return false;
    const step = TOTP.verifyTotp(TOTP.base32Decode(a.totp.secret), code, now(), { lastStep: a.totp.lastStep == null ? -1 : a.totp.lastStep });
    if (step < 0) return false;
    a.totp.lastStep = step; return true;
  }
  /** Check and use a recovery code of a (single use) → the number left, or -1. */
  function useRecovery(a, code) {
    const h = TOTP.recoveryHash(code); const e = (a.recovery || []).find(x => !x.usedAt && x.h.length === h.length && crypto.timingSafeEqual(Buffer.from(x.h), Buffer.from(h)));
    if (!e || TOTP.normCode(code).length !== 10) return -1;
    e.usedAt = new Date(now()).toISOString();
    return a.recovery.filter(x => !x.usedAt).length;
  }
  /** Fresh recovery codes for a (replacing the old ones) → the plain codes, shown once. */
  function newRecovery(a) { const codes = TOTP.newRecoveryCodes(10); a.recovery = codes.map(c => ({ h: TOTP.recoveryHash(c), usedAt: null })); return codes; }

  /* ---------- passkeys and security keys (src/webauthn.js) ---------- */
  const PR_MSG = "this server requires a passkey or security key for administrators: use it (or a recovery code if you lost it)";
  const iso = () => new Date(now()).toISOString();
  const challenges = new Map(); // session hash → {ch, purpose ("create" | "get"), exp}: single use, bound to the session
  /** A new challenge for session h and purpose (replacing any earlier one of that session) → the challenge. */
  function newChallenge(h, purpose) {
    const t = now();
    for (const [k, v] of challenges) if (v.exp <= t) challenges.delete(k);
    while (challenges.size >= 1000) challenges.delete(challenges.keys().next().value);
    const ch = WA.challenge(); challenges.set(h, { ch, purpose, exp: t + CHALLENGE_MS }); return ch;
  }
  /** Take (and forget) session h's challenge for purpose → the challenge, or null when none is live. */
  function takeChallenge(h, purpose) {
    const c = challenges.get(h); challenges.delete(h);
    return c && c.purpose === purpose && c.exp > now() ? c.ch : null;
  }
  /** The origin passkeys are pinned to: TRELLIS_SYNC_PUBLIC_URL's; without one only a loopback request's own (development),
   *  never a Host or X-Forwarded-Host a request names. null: not set up (the ceremonies answer 409 passkeys_unconfigured). */
  const pinnedOrigin = req => originPin(req, config);
  const unpinned = () => new HttpError(409, "passkeys need this server's public address: set TRELLIS_SYNC_PUBLIC_URL (or TRELLIS_SYNC_ADMIN_RP_ID and TRELLIS_SYNC_ADMIN_ORIGIN)", { code: "passkeys_unconfigured" });
  /** The WebAuthn RP id: TRELLIS_SYNC_ADMIN_RP_ID, else the pinned origin's host name. */
  const rpIdOf = req => { if (config.adminRpId) return config.adminRpId; const o = pinnedOrigin(req); if (!o) throw unpinned(); return new URL(o).hostname; };
  /** The page origins a ceremony may come from: TRELLIS_SYNC_ADMIN_ORIGIN, else the pinned origin. */
  function originsOf(req) {
    if (config.adminOrigins && config.adminOrigins.length) return config.adminOrigins;
    const o = pinnedOrigin(req); if (!o) throw unpinned();
    return [o];
  }
  const requireUv = () => config.adminPasskeyUv !== "preferred";
  const allowList = a => passkeysOf(a).map(pk => ({ type: "public-key", id: pk.id, transports: pk.transports && pk.transports.length ? pk.transports : undefined }));
  /** The public view of a passkey (no key material). */
  const pkView = pk => ({ id: pk.id, name: pk.name, kind: pkKind(pk), uv: !!pk.uv, attestation: pk.attestation, transports: pk.transports || [], createdAt: pk.createdAt, lastUsedAt: pk.lastUsedAt || null });
  /** Options for navigator.credentials.create for admin a (a.webauthnUser set), with a fresh challenge for session h. */
  function registerOptions(req, a, h) {
    return { rp: { id: rpIdOf(req), name: config.adminIssuer || "Trellis sync" }, user: { id: a.webauthnUser, name: a.name, displayName: a.name }, challenge: newChallenge(h, "create"),
      pubKeyCredParams: [{ type: "public-key", alg: WA.ALGS.ES256 }, { type: "public-key", alg: WA.ALGS.RS256 }], timeout: 120000, attestation: "none",
      authenticatorSelection: { residentKey: "preferred", requireResidentKey: false, userVerification: config.adminPasskeyUv || "required" }, excludeCredentials: allowList(a) };
  }
  /** Options for navigator.credentials.get for admin a's passkeys, with a fresh challenge for session h. */
  const assertOptions = (req, a, h) => ({ challenge: newChallenge(h, "get"), rpId: rpIdOf(req), timeout: 120000, userVerification: config.adminPasskeyUv || "required", allowCredentials: allowList(a) });
  /**
   * Check an assertion (cred: the browser's PublicKeyCredential as JSON, byte fields base64url) against admin a's passkeys
   * with session h's "get" challenge (used up either way). Updates the passkey's counter and last use in a (call inside
   * edit) → {ok: true, pk} | {ok: false, reason, clone, pk}.
   */
  function useAssertion(req, a, cred, h) {
    const ch = takeChallenge(h, "get");
    if (!ch) return { ok: false, reason: "challenge" };
    const c = cred && typeof cred === "object" ? cred : {}, r = c.response && typeof c.response === "object" ? c.response : {};
    const pk = passkeysOf(a).find(x => x.id === c.id);
    if (!pk) return { ok: false, reason: "unknown_credential" };
    if (r.userHandle && a.webauthnUser && r.userHandle !== a.webauthnUser) return { ok: false, reason: "user_handle", pk };
    try {
      const v = WA.verifyAssertion({ authenticatorData: r.authenticatorData, clientDataJSON: r.clientDataJSON, signature: r.signature, challenge: ch, origins: originsOf(req), rpId: rpIdOf(req), requireUv: requireUv(), credential: pk });
      pk.signCount = v.signCount; pk.lastUsedAt = iso(); pk.bs = v.bs;
      return { ok: true, pk };
    } catch (e) { return { ok: false, reason: e.code || "error", clone: e.code === "clone", pk }; }
  }
  /** Audit a refused passkey check (a suspected clone separately) and count it against the code step's lock-out. */
  async function passkeyFailed(t, key, out, event) {
    const [n] = await t.fail();
    if (out.clone) audit("admin.passkey-clone-suspected", { result: "fail", target: key, credential: out.pk.id.slice(0, 16) });
    audit(event, { result: "fail", how: "passkey", reason: out.reason });
    if (n === mfaFails.max) audit("admin.lockout", { result: "fail", target: key, minutes: 15 });
  }
  /**
   * A full session confirms a sensitive change with a current second factor: b.assertion (a passkey, after POST
   * webauthn/auth/options) or b.code (TOTP; refused while the policy applies and the administrator has a passkey). An
   * administrator without a factor of this server's own needs none. Throws 401 / 403 / 429; event names the audit line.
   */
  async function stepUp(req, sess, b, event) {
    const key = "admin:" + sess.admin.id;
    const t = await takeAttempt([[mfaFails, key]]);
    if (t.over) throw new HttpError(429, "too many wrong codes; try again later", { code: "mfa_locked" });
    try {
      const out = await edit(j => {
        const a = j.admins[sess.admin.id];
        if (!a || !localFactor(a)) return { ok: !!a };
        if (b.assertion) return useAssertion(req, a, b.assertion, sess.h);
        if (prRequired(config, j, a) && passkeysOf(a).length) return { ok: false, reason: "policy" };
        return { ok: useTotp(a, b.code), reason: "code" };
      });
      if (out.ok) return;
      if (out.reason === "policy") { audit(event, { result: "fail", how: "totp", reason: "policy" }); throw new HttpError(403, PR_MSG, { code: "phishing_resistant_required" }); }
      if (b.assertion) { failIp(req); await passkeyFailed(t, key, out, event); }
      else { await t.fail(); audit(event, { result: "fail", reason: "code" }); }
      throw new HttpError(401, b.assertion ? "the passkey check failed; try again" : "enter a current code from your authenticator", { code: "bad_code" });
    } finally { t.ok(); }
  }
  return { PR_MSG, iso, useTotp, useRecovery, newRecovery, takeChallenge, rpIdOf, originsOf, requireUv, pkView, registerOptions, assertOptions, useAssertion, passkeyFailed, stepUp };
}

module.exports = { createSecondFactor };
