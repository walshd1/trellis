"use strict";
/**
 * Server administration with a second factor (package l-auth; server/README.md "Server administration";
 * docs/SECURITY-MODEL.md §4 "Server" and §5d; docs/OPERATIONS.md "Hardening checklist").
 *
 * Administrators are server operators, apart from the libraries' own tokens and devices: they see every library's
 * devices and tokens, revoke tokens and remove devices, rotate a library's setup key, read and verify the audit log, and
 * see the shared spaces on the server. Day-to-day sync is untouched: library tokens, device credentials, API and capture
 * tokens and member tokens keep working as before.
 *
 * Accounts (DATA_DIR/_admin.json, mode 0600, re-read on every request so the host's command line can change it while the
 * server runs): {v: 1, admins: {id: {id, name, pw (scrypt N=2^15 r=8 p=1, 16-byte salt), createdAt, totp: {secret,
 * confirmedAt, lastStep}, totpPending, recovery: [{h (SHA-256), usedAt}], oidc: ["iss|sub"], oidcMfaAt, passkeys, webauthnUser,
 * requirePr}}, sessions: {sha256(token): {id, adminId, stage, via, amr, idp, createdAt, lastSeenAt, expiresAt, ip (coarse),
 * ua, csrf}}, settings: {requirePhishingResistant, changedAt, changedBy}}. Files written before package m-webauthn (no
 * passkeys, amr or settings) read the same: every new field is optional.
 *
 * Sign-in is two steps. Step one is the name and password (or single sign-on, src/oidc.js); it gives a short session of
 * stage "mfa" (5 minutes: only the code step) or, for an administrator without a second factor yet, "enrol" (15
 * minutes: only TOTP enrolment). Step two is a TOTP code (RFC 6238, src/totp.js; ±1 step, each step used once) or one of
 * the 10 single-use recovery codes (kept as SHA-256); it upgrades the session to "full". Full sessions end after 12 hours
 * without use or 7 days after sign-in, and can be listed and revoked. Wrong passwords count per IP (the server's failed-
 * authentication limiter) and per name (10 per 15 minutes); wrong codes count per administrator (5 per 15 minutes, then
 * the code step is locked until the window ends: 429 + Retry-After) and per IP.
 *
 * Sessions are random 256-bit tokens (`tads_…`, kept as SHA-256): an HttpOnly, SameSite=Strict cookie for the admin
 * page (`__Host-trellis-admin` with Secure over https; plain http only on a loopback host or with
 * TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1), or `Authorization: Bearer tads_…` for scripts (login with {bearer: true}). A cookie
 * session's state-changing request needs the X-Trellis-CSRF header (the session's own random value) and, when the browser
 * sends Origin, this server's origin. Admin routes never answer CORS.
 *
 * Bootstrap: while no administrator exists, POST /admin/api/bootstrap with a library's setup key (the configured token or a
 * rotated `tsk_` key) creates the first one, who must enrol TOTP before any admin route works. Or on the host:
 * `trellis-sync-server admin create <name>`. Once an administrator has a second factor (enrolled()), the setup key is
 * bootstrap-only: POST /v1/setup-key answers 403 admin_required and bootstrap is closed; the host's command line stays the
 * emergency path (admin reset-mfa / create). Until then the server logs a start-up warning.
 *
 * Passkeys and security keys (package m-webauthn; src/webauthn.js): an administrator can register WebAuthn credentials
 * (admin.passkeys: [{id, name, spki, alg, signCount, uv, be, bs, transports, aaguid, attestation, createdAt, lastUsedAt}],
 * admin.webauthnUser: the random user handle) at first enrolment instead of TOTP, or later on the Account tab (a full
 * session confirms with a current second factor first), and use one at step two (POST login/passkey). Challenges are
 * random, single use, 3 minutes, kept in memory under the session they were made for. Step two records how it was done in
 * the session (`amr`: "pwd" or "oidc", then "otp", "hwk" (a device-bound key), "swk" (a synced passkey) or "rec").
 *
 * Phishing-resistant policy (TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1, the server setting j.settings.
 * requirePhishingResistant switched on the page, or admin.requirePr for one administrator): TOTP is refused (403
 * phishing_resistant_required) for an administrator who has a passkey; one without a passkey gets, after password + TOTP,
 * a session of stage "pkenrol" (15 minutes: only passkey enrolment). Recovery codes stay a break-glass path: a recovery
 * code gives a session of stage "recovery" (30 minutes: the Account tab only: passkeys list / add / rename / remove,
 * administrators list, a passkey sign-in), audited as admin.recovery-used {bypass: "phishing-resistant"}. With single
 * sign-on trusted for MFA, the ID token's amr / acr must pass src/oidc.js amrCheck.
 *
 * Routes: GET /admin (the page), /admin/app.js, /admin/app.css; /admin/api/… (see route below); GET /admin/oidc/start and
 * /admin/oidc/callback. Every security event goes to the audit log (src/audit-log.js). Tests: test/admin-second-factor.test.js,
 * test/admin-oidc.test.js, test/audit-log.test.js, test/admin-webauthn.test.js, test/admin-consoles.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./trellis");
const { sha256 } = require("./store");
const { createLimiter, safeJsonParse, coarseIp, overTls, requestContext } = require("./security");
const { takeAttempt } = require("./attempts"); // the code step's lock-out counts attempts in flight (no check-then-act)
const TOTP = require("./totp");
const AuditLog = require("./audit-log");
const WA = require("./webauthn");
const { amrCheck } = require("./oidc");
const { noteWrite } = require("./ha-feed"); // replication change feed (package n-ha)
const { readState, writeState } = require("./durable-file");

const FILE = "_admin.json";
const MIN = 60 * 1000, HOUR = 60 * MIN;
const IDLE_MS = 12 * HOUR, ABS_MS = 7 * 24 * HOUR, STAGE_MS = { mfa: 5 * MIN, enrol: 15 * MIN, pkenrol: 15 * MIN, recovery: 30 * MIN };
const CHALLENGE_MS = 3 * MIN, MAX_PASSKEYS = 20;
const NAME_RE = /^[A-Za-z0-9._@+-]{1,64}$/;
const PW_MIN = 10, PW_MAX = 1024;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const TOKEN_KINDS = ["api", "capture", "calendar", "mcp", "broker", "email", "hookin", "slackin", "recovery"]; // revocable by an admin
const rid = (n = 9) => crypto.randomBytes(n).toString("base64url");
const isObj = j => !!j && typeof j === "object" && !Array.isArray(j);

/* ---------- passwords ---------- */
/** A password → "scrypt$N$r$p$salt$hash" (base64url). */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw).normalize("NFC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${h.toString("base64url")}`;
}
let DUMMY = null; // checked against for an unknown name, so both answers take the same work
const scryptAsync = (pw, salt, len, opts) => new Promise((ok, no) => crypto.scrypt(pw, salt, len, opts, (e, k) => e ? no(e) : ok(k)));
/** Whether pw matches stored (constant time; a missing or malformed hash is checked against a dummy and fails). The hash
 * runs on the libuv thread pool, so a sign-in does not hold the event loop for the scrypt work. */
async function checkPassword(pw, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(String(stored || ""));
  if (!m) { DUMMY = DUMMY || hashPassword("dummy password for timing"); await checkPassword(pw, DUMMY); return false; }
  const want = Buffer.from(m[5], "base64url");
  const got = await scryptAsync(String(pw).normalize("NFC"), Buffer.from(m[4], "base64url"), want.length, { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(got, want) && !!stored;
}
/** Refuse a password that is too short or too long (400). */
function checkNewPassword(pw) {
  if (typeof pw !== "string" || pw.length < PW_MIN || pw.length > PW_MAX) throw new HttpError(400, `the password must be ${PW_MIN} to ${PW_MAX} characters`, { code: "weak_password" });
}

/* ---------- the account file (shared with the host's command line, src/admin-cli.js) ---------- */
/** DATA_DIR/_admin.json, read fresh → {v, admins, sessions}. */
function loadDb(dataDir) {
  // fails closed (src/durable-file.js): only a missing file is "no administrator yet"; a damaged one throws
  const j = readState(path.join(dataDir, FILE), { missing: () => ({}), parse: safeJsonParse, valid: isObj });
  if (!j.admins || typeof j.admins !== "object" || Array.isArray(j.admins)) j.admins = {};
  if (!j.sessions || typeof j.sessions !== "object" || Array.isArray(j.sessions)) j.sessions = {};
  if (!j.settings || typeof j.settings !== "object" || Array.isArray(j.settings)) j.settings = {};
  j.v = 1; return j;
}
/** Write DATA_DIR/_admin.json (src/durable-file.js: temporary file, mode 0600, fsynced, renamed over it). */
function saveDb(dataDir, j) {
  const f = path.join(dataDir, FILE);
  writeState(f, JSON.stringify(j));
  noteWrite(f);
}
/** Whether an administrator has a confirmed TOTP authenticator. */
const totpOn = a => !!(a && a.totp && a.totp.confirmedAt);
/** An administrator's registered passkeys / security keys (always an array). */
const passkeysOf = a => (a && Array.isArray(a.passkeys) ? a.passkeys : []);
/** Whether an administrator has a second factor of this server's own (TOTP or a passkey). */
const localFactor = a => totpOn(a) || passkeysOf(a).length > 0;
/** Whether an administrator has a working second factor (TOTP, a passkey, or a single sign-on trusted for MFA). */
const hasMfa = a => !!(a && (localFactor(a) || a.oidcMfaAt));
/** Whether phishing-resistant MFA is required of a (the host's setting, the server setting, or a's own flag). */
const prRequired = (config, j, a) => !!(config.adminRequirePhishingResistant || (j && j.settings && j.settings.requirePhishingResistant) || (a && a.requirePr));
/** The amr value of a passkey: "swk" for a synced (backup-eligible) passkey, else "hwk" (a device-bound key). */
const pkKind = pk => (pk && pk.be ? "swk" : "hwk");
/** Whether any administrator with a second factor exists: then the setup key is bootstrap-only. */
const enrolledIn = j => Object.values(j.admins).some(hasMfa);
/** A new administrator record (pw: a password hash or null for single sign-on only). */
const newAdmin = (name, pw, extra = {}) => Object.assign({ id: rid(), name, pw, createdAt: new Date().toISOString(), totp: null, totpPending: null, recovery: [], oidc: [] }, extra);
/** The administrator called name (case-insensitive), or null. */
const byName = (j, name) => Object.values(j.admins).find(a => String(a.name).toLowerCase() === String(name || "").toLowerCase()) || null;

/**
 * The admin subsystem. opts: {config, store, devices, spaces, audit, logger, clock, authFails, nsSet, publicBase(req),
 * clientIp(req), oidc}. Returns {enrolled(), route(req, res, url) → whether it answered, startupCheck()}.
 */
function createAdmin({ config, store, devices, spaces = null, audit, logger = null, clock = () => new Date(), authFails, nsSet, publicBase, clientIp, oidc = null, ha = null, serverKey = null }) {
  const dir = config.dataDir;
  const now = () => clock().getTime();
  const ms = () => now();
  const pwFails = createLimiter(15 * MIN, 10, ms); // wrong passwords per name
  const mfaFails = createLimiter(15 * MIN, 5, ms); // wrong codes per administrator: the lock-out
  let chain = Promise.resolve();
  /* A standby (package n-ha, src/ha.js) reads the accounts the primary replicates but keeps its own sessions, and the TOTP
     steps and passkey counters used on it, in DATA_DIR/_admin-local.json (never replicated; moved into _admin.json at
     promotion). Account changes are refused there (409 standby): make them on the primary. */
  const LOCAL = path.join(dir, "_admin-local.json");
  const localMode = () => !!ha && ha.role() === "standby";
  /** The account file as this node uses it (see above). */
  function load() {
    const j = loadDb(dir);
    if (!localMode()) return j;
    let l = null; try { l = safeJsonParse(fs.readFileSync(LOCAL, "utf8")); } catch (e) { l = null; }
    j.sessions = l && l.sessions && typeof l.sessions === "object" && !Array.isArray(l.sessions) ? l.sessions : {};
    const used = l && l.used && typeof l.used === "object" ? l.used : {};
    for (const [id, u] of Object.entries(used)) {
      const a = Object.hasOwn(j.admins, id) ? j.admins[id] : null; if (!a || !u || typeof u !== "object") continue;
      if (a.totp && Number(u.step) > Number(a.totp.lastStep || 0)) a.totp.lastStep = Number(u.step);
      for (const pk of passkeysOf(a)) { const c = u.pk && Number(u.pk[pk.id]); if (c > Number(pk.signCount || 0)) pk.signCount = c; }
    }
    return j;
  }
  /** An administrator list without what using a factor changes (for the standby's "no account changes" check). */
  const accountsOf = j => JSON.stringify(Object.values(j.admins).map(a => Object.assign({}, a, { totp: a.totp ? Object.assign({}, a.totp, { lastStep: 0 }) : a.totp, passkeys: passkeysOf(a).map(pk => Object.assign({}, pk, { signCount: 0, lastUsedAt: null, bs: null })) }))) + JSON.stringify(j.settings);
  /** Write the account file (on a standby: only the local sessions and counters). */
  function save(j) {
    if (!localMode()) return saveDb(dir, j);
    if (accountsOf(j) !== accountsOf(load())) throw new HttpError(409, "this server is a standby: change administrator accounts on the primary", { code: "standby" });
    const used = {};
    for (const a of Object.values(j.admins)) used[a.id] = { step: a.totp ? Number(a.totp.lastStep || 0) : 0, pk: Object.fromEntries(passkeysOf(a).map(pk => [pk.id, Number(pk.signCount || 0)])) };
    writeState(LOCAL, JSON.stringify({ v: 1, sessions: j.sessions, used }));
  }
  /** Change the account file under an in-process lock (fn edits it in place; its answer is returned). */
  function edit(fn) {
    const run = chain.then(async () => { const j = load(); const r = await fn(j); save(j); return r; });
    chain = run.catch(() => {}); return run;
  }
  const enrolled = () => enrolledIn(load());

  /* ---------- sessions ---------- */
  const secureReq = req => overTls(req, config) || /^https:/i.test(config.publicUrl || "");
  const hostOf = req => String(((config.trustProxy || req.trellisProxied) && req.headers["x-forwarded-host"]) || req.headers.host || "").split(",")[0].trim().toLowerCase();
  const loopback = req => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/.test(hostOf(req));
  const cookieName = secure => (secure ? "__Host-trellis-admin" : "trellis-admin");
  /** Refuse sign-in over plain http to a non-loopback host (unless TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1). */
  function needTransport(req) {
    if (!secureReq(req) && !loopback(req) && !config.adminAllowHttp) throw new HttpError(403, "server administration needs https (set TRELLIS_SYNC_PUBLIC_URL / a TLS proxy, or TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1 on a trusted network)", { code: "https_required" });
  }
  /** The Set-Cookie value for a session token (maxAge seconds; 0 clears it). */
  function cookie(req, token, maxAge) {
    const secure = secureReq(req);
    return `${cookieName(secure)}=${token}; Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}; Max-Age=${maxAge}`;
  }
  /** The session token a request presents: Authorization: Bearer tads_…, else the admin cookie. → {token, viaCookie} | null. */
  function presented(req) {
    const m = /^Bearer\s+(tads_[A-Za-z0-9_-]{43})\s*$/.exec(req.headers.authorization || "");
    if (m) return { token: m[1], viaCookie: false };
    // only the name this server sets for the request's transport (as src/accounts.js presented): over https the __Host-
    // cookie, which a sibling host or a plain-http page cannot set; an unprefixed one there is ignored, wherever it stands
    const name = cookieName(secureReq(req));
    for (const part of String(req.headers.cookie || "").slice(0, 8192).split(";")) {
      const kv = /^\s*(__Host-trellis-admin|trellis-admin)=(tads_[A-Za-z0-9_-]{43})\s*$/.exec(part);
      if (kv && kv[1] === name) return { token: kv[2], viaCookie: true };
    }
    return null;
  }
  /** Drop expired sessions from j. */
  function prune(j) {
    const t = now();
    for (const [h, s] of Object.entries(j.sessions)) if (!Object.hasOwn(j.admins, s.adminId) || s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) delete j.sessions[h];
  }
  /** Start a session of stage for admin a in j → {token, s}. extra: {amr (how it was signed in), idp ({amr, acr} of a
   * single sign-on)}. */
  function openSession(j, a, stage, via, req, extra = {}) {
    prune(j);
    const token = "tads_" + crypto.randomBytes(32).toString("base64url"); const t = now();
    const s = { id: rid(), adminId: a.id, stage, via, amr: extra.amr || [via === "oidc" ? "oidc" : "pwd"], createdAt: t, lastSeenAt: t, expiresAt: t + (stage === "full" ? ABS_MS : STAGE_MS[stage]), ip: coarseIp(clientIp(req)), ua: String(req.headers["user-agent"] || "").slice(0, 120), csrf: rid(24) };
    if (extra.idp) s.idp = extra.idp;
    j.sessions[sha256(token)] = s;
    return { token, s };
  }
  /** The session the request presents, if live → {h, s, admin, viaCookie}; refreshes its last use (written once a minute). */
  async function current(req) {
    // a request the control node forwards for one of its administrators (src/cluster/control.js), checked by the node token
    // (src/cluster/node.js sets req.trellisAdmin only then, and only for the library, device, space, audit, account, billing and
    // feature routes)
    if (req.trellisAdmin) { const c = requestContext.getStore(); if (c) c.actor = "admin:" + req.trellisAdmin.id; return { h: "cluster:" + req.trellisAdmin.id, s: { stage: "full", csrf: "", amr: ["cluster"], via: "cluster" }, admin: { id: req.trellisAdmin.id, name: req.trellisAdmin.name, recovery: [] }, viaCookie: false }; }
    const p = presented(req); if (!p) return null;
    const h = sha256(p.token); let j = load(); const s = j.sessions[h]; const t = now();
    if (!s || !Object.hasOwn(j.admins, s.adminId)) return null;
    if (s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) { await edit(x => { delete x.sessions[h]; }); return null; }
    if (t - s.lastSeenAt > MIN) { await edit(x => { if (x.sessions[h]) x.sessions[h].lastSeenAt = t; }); j = load(); }
    const c = requestContext.getStore(); if (c) c.actor = "admin:" + s.adminId;
    return { h, s: j.sessions[h] || s, admin: j.admins[s.adminId], viaCookie: p.viaCookie };
  }
  /** The request's Origin, when sent, must be this server (login CSRF, cross-site posts). */
  function sameOrigin(req) {
    const o = req.headers.origin; if (!o) return;
    let a, b, plain = false; try { const u = new URL(o); a = u.host.toLowerCase(); plain = u.protocol === "http:"; b = new URL(publicBase(req)).host.toLowerCase(); } catch (e) { a = "x"; b = "y"; }
    // the scheme counts too: a plain-http page of this host (one a network attacker can write) is not this origin when
    // the request came over TLS. (An https Origin on a request this server saw as http is a TLS proxy in front: allowed.)
    if ((a !== b && a !== hostOf(req)) || (plain && secureReq(req))) throw new HttpError(403, "cross-origin request refused", { code: "csrf" });
  }
  /** A state-changing request: JSON only, same origin, and for a cookie session the CSRF header. */
  function checkWrite(req, sess) {
    sameOrigin(req);
    if (!/^application\/json\b/i.test(String(req.headers["content-type"] || ""))) throw new HttpError(415, "send application/json", { code: "csrf" });
    if (sess && sess.viaCookie) {
      const got = String(req.headers["x-trellis-csrf"] || "");
      if (!got || got.length !== sess.s.csrf.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sess.s.csrf))) throw new HttpError(403, "missing or wrong CSRF token", { code: "csrf" });
    }
  }
  /** The public view of a session. */
  const sessView = (s, mine) => ({ id: s.id, stage: s.stage, via: s.via, amr: s.amr || [], idp: s.idp || undefined, createdAt: new Date(s.createdAt).toISOString(), lastSeenAt: new Date(s.lastSeenAt).toISOString(), expiresAt: new Date(Math.min(s.expiresAt, s.stage === "full" ? s.lastSeenAt + IDLE_MS : s.expiresAt)).toISOString(), ip: s.ip, ua: s.ua, current: !!mine });
  /** Answer a new session: cookie (and the token in JSON only when the client asked for a bearer session). */
  function sendSession(req, res, send, status, out, token, s, bearer) {
    const body = Object.assign({ stage: s.stage, csrf: s.csrf, expiresAt: new Date(s.expiresAt).toISOString() }, out, bearer ? { token } : {});
    return send(res, status, body, Object.assign({ "Cache-Control": "no-store" }, bearer ? {} : { "Set-Cookie": cookie(req, token, Math.floor((s.expiresAt - now()) / 1000)) }));
  }
  /** Count a failed sign-in step (per IP in the server-wide limiter). */
  const failIp = req => { if (authFails) authFails.hit(clientIp(req)); };
  const ipThrottled = req => !!authFails && authFails.over(clientIp(req));
  /** A second-factor attempt for administrator key: a ticket on its lock-out and the address's failed sign-ins (src/attempts.js),
   *  or null when either is at its limit. */
  const mfaAttempt = async (req, key) => { const t = await takeAttempt([[mfaFails, key], [authFails, clientIp(req)]]); return t.over ? null : t; };
  const tooMany = (res, send, retryMs, code, msg) => send(res, 429, { error: msg || "too many attempts; try again later", code }, { "Retry-After": String(Math.max(1, Math.ceil(retryMs / 1000))) });

  /* ---------- second factor ---------- */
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
  /** The QR code (SVG) of an otpauth URI, or null when the vendored encoder is missing. */
  function qrSvg(uri) { try { const Q = require("../vendor/qr.js"); return Q.toSvg(Q.encode(uri, { ecl: "M" }), { border: 4, scale: 5 }); } catch (e) { return null; } }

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
  function pinnedOrigin(req) {
    if (config.publicUrl) { try { return new URL(config.publicUrl).origin.toLowerCase(); } catch (e) { return null; } }
    return loopback(req) ? (secureReq(req) ? "https://" : "http://") + hostOf(req) : null;
  }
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
  const cleanName = x => String(x == null ? "" : x).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64);
  const cleanTransports = t => (Array.isArray(t) ? t.filter(x => typeof x === "string" && /^[a-z-]{2,16}$/.test(x)).slice(0, 6) : []);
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
  /** The policy as the page shows it. */
  const policyView = j => ({ requirePhishingResistant: !!j.settings.requirePhishingResistant, env: !!config.adminRequirePhishingResistant, effective: !!(config.adminRequirePhishingResistant || j.settings.requirePhishingResistant) });

  /* ---------- library administration ---------- */
  const nsList = () => [...nsSet];
  /** The ns a route names: the full namespace or a unique prefix of 8+ hex characters (404 otherwise). */
  function nsOf(x) {
    const s = String(x || "").toLowerCase(); if (!/^[a-f0-9]{8,64}$/.test(s)) throw new HttpError(404, "no such library");
    const hit = nsList().filter(n => n.startsWith(s)); if (hit.length !== 1) throw new HttpError(404, "no such library"); return hit[0];
  }
  /** The libraries (configured namespaces) with their device and token counts. */
  async function libraries() {
    const all = await store.loadSecrets(); const out = new Map(nsList().map(n => [n, { ns: n, id: n.slice(0, 12), retired: devices.retired(n), setupKey: false, devices: 0, tokens: 0, lastSeenAt: null }]));
    for (const e of Object.values(all)) {
      const l = out.get(e.ns); if (!l) continue;
      if (e.kind === "device") { l.devices++; if (e.lastSeenAt && (!l.lastSeenAt || e.lastSeenAt > l.lastSeenAt)) l.lastSeenAt = e.lastSeenAt; }
      else if (e.kind === "setup") l.setupKey = true;
      else if (TOKEN_KINDS.includes(e.kind)) l.tokens++;
    }
    return [...out.values()];
  }
  /** One library's tokens (no secrets: kind, id, label, dates, scopes) and devices. */
  async function library(ns) {
    const all = await store.loadSecrets(); const tokens = [];
    for (const e of Object.values(all)) if (e.ns === ns && TOKEN_KINDS.includes(e.kind)) tokens.push({ kind: e.kind, id: e.id, label: e.label || null, createdAt: e.createdAt, scopes: e.scopes || undefined, expiresAt: e.expiresAt || undefined, lastUsedAt: e.lastUsedAt || undefined, viaDevice: e.viaDevice ? String(e.viaDevice).split(":")[1] : undefined });
    const { live } = await devices.entries(ns);
    return { ns, id: ns.slice(0, 12), retired: devices.retired(ns), tokens, devices: (await devices.listAll()).filter(d => d.ns === ns).map(d => Object.assign({}, d, { ns: undefined })), deviceCount: live.length };
  }
  /** The shared spaces on this server (read-only): id, name, e2e, members, the creating library. */
  async function spaceList() {
    if (!spaces) return [];
    let idx = { spaces: {} }; try { idx = safeJsonParse(fs.readFileSync(path.join(dir, "_spaces.json"), "utf8")) || idx; } catch (e) { /* none */ }
    const out = [];
    for (const [id, x] of Object.entries(idx.spaces || {})) {
      const sp = await spaces.load(sha256("space:" + id)).catch(() => null); if (!sp) continue;
      const members = Object.values(sp.members || {}).filter(m => !m.removedAt);
      out.push({ id, name: sp.name || "", e2e: !!sp.e2e, members: members.length, pending: Object.keys(sp.pending || {}).length, roles: members.reduce((o, m) => { o[m.role] = (o[m.role] || 0) + 1; return o; }, {}), creator: String((x && x.creator) || "").slice(0, 12), createdAt: x && x.createdAt ? new Date(x.createdAt).toISOString() : null });
    }
    return out;
  }

  /* ---------- the routes ---------- */
  /** Answer /admin… → true when handled. ctx: {readJson, send}. */
  async function route(req, res, url, { readJson, send }) {
    const p = url.pathname.replace(/\/+$/, "") || "/";
    if (p !== "/admin" && !p.startsWith("/admin/")) return false;
    res.setHeader("Cache-Control", "no-store");
    const M = req.method;
    const page = require("./admin-page");
    if (p === "/admin" || p === "/admin/app.js" || p === "/admin/app.css") {
      if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "method not allowed");
      const asset = p === "/admin" ? { type: "text/html; charset=utf-8", body: page.HTML } : p === "/admin/app.js" ? { type: "text/javascript; charset=utf-8", body: page.JS } : { type: "text/css; charset=utf-8", body: page.CSS };
      return send(res, 200, asset.body, { "Content-Type": asset.type, "Content-Security-Policy": page.CSP, "Cache-Control": "no-store" }), true;
    }
    // wave Q (src/int-gov-oidc.js): the signing key's JWKS and the provider's back-channel logout (no session, no CSRF: server to server)
    if (oidc && oidc.extraRoute && await oidc.extraRoute(req, res, p, { send, audit, endSessions: match => edit(j => { let n = 0; for (const [h, s] of Object.entries(j.sessions)) if (match(s.idp)) { delete j.sessions[h]; n++; } return n; }) })) return true;
    if (p === "/admin/oidc/start" || p === "/admin/oidc/callback") { await oidcRoute(req, res, url, p, send); return true; }
    if (!p.startsWith("/admin/api/")) throw new HttpError(404, "not found");
    const part = p.split("/").slice(3); // after /admin/api ("part", not "seg": these are not /v1 routes, test/space-authz.test.js)
    const q = Object.fromEntries(url.searchParams);
    const sess = await current(req);
    const body = async (limit = 16 * 1024) => { checkWrite(req, sess); return readJson(req, limit); };

    // ---- public: what the page should show ----
    if (part[0] === "state" && part.length === 1) {
      const j = load(); const a = sess && sess.admin; const pr = !!a && prRequired(config, j, a);
      return send(res, 200, { bootstrap: Object.keys(j.admins).length === 0, enrolled: enrolledIn(j), oidc: !!(oidc && oidc.enabled), policy: policyView(j),
        session: sess ? { stage: sess.s.stage, csrf: sess.s.csrf, name: a.name, mfa: hasMfa(a), recoveryLeft: (a.recovery || []).filter(x => !x.usedAt).length, amr: sess.s.amr || [], idp: sess.s.idp || null,
          totp: totpOn(a), passkeys: passkeysOf(a).length, phishingResistant: pr, totpAllowed: !(pr && passkeysOf(a).length), limited: sess.s.stage === "recovery" } : null }), true;
    }
    // ---- bootstrap: the first administrator, with a library's setup key ----
    if (part[0] === "bootstrap" && part.length === 1 && M === "POST") {
      needTransport(req);
      if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled"), true;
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
      return sendSession(req, res, send, 201, { name }, r.token, r.s, b.bearer === true), true;
    }
    // ---- sign-in, step one: name and password ----
    if (part[0] === "login" && part.length === 1 && M === "POST") {
      needTransport(req);
      if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled"), true;
      const b = await body(); const name = String(b.name || "").trim().toLowerCase().slice(0, 64);
      const a0 = byName(load(), name); const known = a0 ? "admin:" + a0.id : "unknown"; // a typed name is not logged (it may be a password typed in the wrong field)
      // the attempt is counted as pending before the hash is awaited, so requests in flight together cannot all pass the
      // lock-out check (src/attempts.js); the hash itself runs off the event loop
      const t = await takeAttempt([[pwFails, "name:" + name]]);
      if (t.over) { audit("admin.signin", { result: "fail", reason: "locked", target: known }); return tooMany(res, send, pwFails.retryAfterMs("name:" + name), "locked", "too many wrong passwords for this name; try again later"), true; }
      try {
        const ok = await checkPassword(String(b.password || "").slice(0, PW_MAX), a0 && a0.pw);
        if (!a0 || !ok) { failIp(req); await t.fail(); audit("admin.signin", { result: "fail", reason: "password", target: known }); throw new HttpError(401, "wrong name or password", { code: "bad_login" }); }
      } finally { t.ok(); }
      const r = await edit(j => { const a = j.admins[a0.id]; return Object.assign({ a }, openSession(j, a, localFactor(a) ? "mfa" : "enrol", "password", req)); });
      audit("admin.signin", { result: "ok", step: "password", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage });
      return sendSession(req, res, send, 200, { name: r.a.name }, r.token, r.s, b.bearer === true), true;
    }
    if (!sess) return send(res, 401, { error: "sign in first", code: "signed_out" }), true;
    const me = sess.admin, stage = sess.s.stage;
    // ---- sign-in, step two: a TOTP or recovery code ----
    if (part[0] === "login" && part[1] === "mfa" && part.length === 2 && M === "POST") {
      if (stage !== "mfa") throw new HttpError(409, "this session is not waiting for a code", { code: "wrong_stage" });
      const key = "admin:" + me.id;
      // the attempt is counted as pending before the body and the check below are awaited (src/attempts.js)
      const t = await mfaAttempt(req, key);
      if (!t) { audit("admin.mfa", { result: "fail", reason: "locked" }); return tooMany(res, send, Math.max(mfaFails.retryAfterMs(key), 1000), "mfa_locked", "too many wrong codes; the code step is locked for a while"), true; }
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
      return sendSession(req, res, send, 200, { name: me.name, recoveryLeft: out.how === "recovery" ? out.left : undefined }, r.token, r.s, !sess.viaCookie), true;
    }
    // ---- sign-in, step two: a passkey or security key (also from a recovery session, to leave its limits) ----
    if (part[0] === "login" && part[1] === "passkey" && part.length === 2 && M === "POST") {
      if (stage !== "mfa" && stage !== "recovery") throw new HttpError(409, "this session is not waiting for a second factor", { code: "wrong_stage" });
      const key = "admin:" + me.id;
      const t = await mfaAttempt(req, key);
      if (!t) { audit("admin.mfa", { result: "fail", how: "passkey", reason: "locked" }); return tooMany(res, send, Math.max(mfaFails.retryAfterMs(key), 1000), "mfa_locked", "too many failed attempts; the second step is locked for a while"), true; }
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
      return sendSession(req, res, send, 200, { name: me.name }, r.token, r.s, !sess.viaCookie), true;
    }
    // ---- passkey ceremonies: options (a fresh challenge) and registration ----
    if (part[0] === "webauthn" && part[1] === "auth" && part[2] === "options" && part.length === 3 && M === "POST") {
      if (!["mfa", "recovery", "full"].includes(stage)) throw new HttpError(409, "this session cannot use a passkey now", { code: "wrong_stage" });
      await body();
      const a = load().admins[me.id];
      if (!passkeysOf(a).length) throw new HttpError(409, "no passkey is registered for this administrator", { code: "no_passkey" });
      return send(res, 200, { publicKey: assertOptions(req, a, sess.h) }), true;
    }
    if (part[0] === "webauthn" && part[1] === "register" && part.length === 3 && M === "POST" && (part[2] === "options" || part[2] === "verify")) {
      if (!["enrol", "pkenrol", "recovery", "full"].includes(stage)) throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
      const b = await body(64 * 1024); const key = "admin:" + me.id;
      if (part[2] === "options") {
        if (stage === "full") await stepUp(req, sess, b, "admin.passkey-add");
        const a = await edit(j => {
          const x = j.admins[me.id]; if (passkeysOf(x).length >= MAX_PASSKEYS) throw new HttpError(409, `at most ${MAX_PASSKEYS} passkeys per administrator`, { code: "too_many" });
          if (!x.webauthnUser) x.webauthnUser = rid(16); return x;
        });
        return send(res, 200, { publicKey: registerOptions(req, a, sess.h) }, { "Cache-Control": "no-store" }), true;
      }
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
      if (out.next) return sendSession(req, res, send, 200, answer, out.next.token, out.next.s, !sess.viaCookie), true;
      return send(res, 200, Object.assign(answer, { stage })), true;
    }
    // ---- an administrator's passkeys: list, rename, remove (full sessions and break-glass recovery sessions) ----
    if (part[0] === "passkeys" && part.length <= 2 && (stage === "full" || stage === "recovery")) {
      const key = "admin:" + me.id;
      if (part.length === 1 && M === "GET") return send(res, 200, { passkeys: passkeysOf(me).map(pkView) }), true;
      if (part.length === 2 && M === "PATCH") {
        const b = await body(); const name = cleanName(b.name);
        if (!name) throw new HttpError(400, "give the passkey a name (1 to 64 characters)", { code: "bad_name" });
        const ok = await edit(j => { const pk = passkeysOf(j.admins[me.id]).find(x => x.id === part[1]); if (pk) pk.name = name; return !!pk; });
        if (!ok) throw new HttpError(404, "no such passkey");
        audit("admin.passkey-rename", { target: key, credential: part[1].slice(0, 16), name });
        return send(res, 200, { ok: true }), true;
      }
      if (part.length === 2 && M === "DELETE") {
        checkWrite(req, sess);
        // a full session proves a current factor first (a left-open console can't strip the owner's keys); a recovery session already did, with a code
        if (stage === "full") await stepUp(req, sess, await body(), "admin.passkey-remove");
        const out = await edit(j => {
          const a = j.admins[me.id], list = passkeysOf(a), i = list.findIndex(x => x.id === part[1]);
          if (i < 0) return { err: "none" };
          if (!(totpOn(a) || list.length > 1 || a.oidcMfaAt)) return { err: "last" };
          return { pk: list.splice(i, 1)[0] };
        });
        if (out.err === "none") throw new HttpError(404, "no such passkey");
        if (out.err === "last") { audit("admin.passkey-remove", { result: "fail", target: key, reason: "last_factor" }); throw new HttpError(409, "this is your only second factor: add another passkey or an authenticator app first", { code: "last_factor" }); }
        audit("admin.passkey-remove", { target: key, credential: out.pk.id.slice(0, 16), name: out.pk.name });
        return send(res, 200, { ok: true }), true;
      }
    }
    if (part[0] === "logout" && part.length === 1 && M === "POST") {
      checkWrite(req, sess);
      await edit(j => { delete j.sessions[sess.h]; });
      audit("admin.signout", { target: "admin:" + me.id });
      return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) }), true;
    }
    // ---- TOTP enrolment (stage enrol, or a full session replacing its authenticator) ----
    if (part[0] === "totp" && part.length === 2 && M === "POST" && (part[1] === "new" || part[1] === "confirm")) {
      if (stage !== "enrol" && stage !== "full") throw new HttpError(403, "enter your code first", { code: "wrong_stage" });
      const b = await body();
      if (part[1] === "new") {
        if (stage === "full") await stepUp(req, sess, b, "admin.mfa-reset"); // replacing or adding: a current second factor is needed
        const secret = TOTP.newSecret();
        await edit(j => { j.admins[me.id].totpPending = { secret, createdAt: new Date(now()).toISOString() }; });
        const uri = TOTP.otpauthUri({ secret, account: me.name, issuer: config.adminIssuer || "Trellis sync" });
        return send(res, 200, { secret, uri, qr: qrSvg(uri) }, { "Cache-Control": "no-store" }), true;
      }
      const key = "admin:" + me.id;
      const t = await takeAttempt([[mfaFails, key]]);
      if (t.over) return tooMany(res, send, mfaFails.retryAfterMs(key), "mfa_locked"), true;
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
      if (out.next) return sendSession(req, res, send, 200, { recoveryCodes: out.codes }, out.next.token, out.next.s, !sess.viaCookie), true;
      return send(res, 200, { recoveryCodes: out.codes, stage: "full" }), true;
    }
    const recoveryRead = stage === "recovery" && part[0] === "admins" && part.length === 1 && M === "GET"; // the Account tab's list
    if (stage !== "full" && !recoveryRead) {
      const why = { enrol: ["set up your authenticator app or a passkey first", "enrol_required"], pkenrol: ["this server requires a passkey or security key: add one first", "passkey_required"], recovery: ["you signed in with a recovery code: only the Account tab works until you sign in with a passkey", "recovery_limited"] }[stage] || ["enter your code first", "mfa_required"];
      return send(res, 403, { error: why[0], code: why[1] }), true;
    }

    // ---- full sessions only from here ----
    if (part[0] === "recovery-codes" && part.length === 1 && M === "POST") {
      const b = await body(64 * 1024);
      await stepUp(req, sess, b, "admin.recovery-codes");
      const codes = await edit(j => newRecovery(j.admins[me.id]));
      audit("admin.recovery-codes", { target: "admin:" + me.id, count: codes.length });
      return send(res, 200, { recoveryCodes: codes }), true;
    }
    if (part[0] === "sessions") {
      if (part.length === 1 && M === "GET") { const j = load(); prune(j); return send(res, 200, { sessions: Object.entries(j.sessions).map(([h, s]) => Object.assign(sessView(s, h === sess.h), { admin: (j.admins[s.adminId] || {}).name })) }), true; }
      if (part.length === 2 && M === "DELETE") {
        checkWrite(req, sess);
        const gone = await edit(j => { const e = Object.entries(j.sessions).find(([, s]) => s.id === part[1]); if (!e) return null; delete j.sessions[e[0]]; return e[1]; });
        if (!gone) throw new HttpError(404, "no such session");
        audit("admin.session-revoke", { target: "session:" + part[1] + " admin:" + gone.adminId });
        return send(res, 200, { ok: true }), true;
      }
    }
    if (part[0] === "admins") {
      if (part.length === 1 && M === "GET") { const j = load(); return send(res, 200, { admins: Object.values(j.admins).map(a => ({ id: a.id, name: a.name, createdAt: a.createdAt, mfa: hasMfa(a), totp: totpOn(a), passkeys: passkeysOf(a).length, requirePhishingResistant: !!a.requirePr, oidc: (a.oidc || []).length > 0, password: !!a.pw, recoveryLeft: (a.recovery || []).filter(x => !x.usedAt).length, you: a.id === me.id })), policy: policyView(j) }), true; }
      if (part.length === 3 && part[2] === "policy" && M === "POST") { // one administrator's own phishing-resistant requirement
        const b = await body(); if (typeof b.requirePhishingResistant !== "boolean") throw new HttpError(400, "send {requirePhishingResistant: true | false}", { code: "bad_request" });
        const a = await edit(j => { const x = j.admins[part[1]]; if (x) { if (b.requirePhishingResistant) x.requirePr = true; else delete x.requirePr; } return x; });
        if (!a) throw new HttpError(404, "no such administrator");
        audit("admin.policy", { target: "admin:" + a.id, setting: "require-phishing-resistant", value: b.requirePhishingResistant, scope: "admin" });
        return send(res, 200, { ok: true }), true;
      }
      if (part.length === 1 && M === "POST") {
        const b = await body(); const name = String(b.name || "").trim();
        if (!NAME_RE.test(name)) throw new HttpError(400, "the name may use letters, digits and . _ @ + - (1 to 64)", { code: "bad_name" });
        checkNewPassword(b.password); const pw = hashPassword(b.password);
        const a = await edit(j => { if (byName(j, name)) throw new HttpError(409, "that name is taken", { code: "name_taken" }); const x = newAdmin(name, pw); j.admins[x.id] = x; return x; });
        audit("admin.create", { target: "admin:" + a.id, name, via: "admin" });
        return send(res, 201, { id: a.id, name }), true;
      }
      if (part.length === 2 && M === "DELETE") {
        checkWrite(req, sess);
        if (part[1] === me.id) throw new HttpError(409, "you cannot remove yourself", { code: "self" });
        const gone = await edit(j => { const a = j.admins[part[1]]; if (!a) return null; delete j.admins[part[1]]; prune(j); return a; });
        if (!gone) throw new HttpError(404, "no such administrator");
        audit("admin.delete", { target: "admin:" + gone.id, name: gone.name });
        return send(res, 200, { ok: true }), true;
      }
    }
    if (part[0] === "settings" && part.length === 1) { // the server-wide phishing-resistant requirement (the host's variable wins)
      if (M === "GET") return send(res, 200, policyView(load())), true;
      if (M === "PUT" || M === "POST") {
        const b = await body(); if (typeof b.requirePhishingResistant !== "boolean") throw new HttpError(400, "send {requirePhishingResistant: true | false}", { code: "bad_request" });
        const j = await edit(x => { x.settings.requirePhishingResistant = b.requirePhishingResistant; x.settings.changedAt = iso(); x.settings.changedBy = me.id; return x; });
        audit("admin.policy", { setting: "require-phishing-resistant", value: b.requirePhishingResistant, scope: "server" });
        return send(res, 200, policyView(j)), true;
      }
    }
    if (part[0] === "audit") {
      if (part.length === 1 && M === "GET") return send(res, 200, { entries: AuditLog.read(dir, q) }), true;
      if (part.length === 2 && part[1] === "verify" && M === "GET") return send(res, 200, AuditLog.verify(dir)), true;
    }
    // ---- warm standby (package n-ha, src/ha.js): role, epoch, lag, alerts; promote a standby or a fenced server ----
    if (part[0] === "ha" && ha) {
      if (part.length === 1 && M === "GET") return send(res, 200, ha.view()), true;
      if (part.length === 2 && part[1] === "promote" && M === "POST") {
        const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}: this server becomes the primary and the old primary must stay down", { code: "confirm" });
        if (ha.role() === "primary") throw new HttpError(409, "this server is already the primary", { code: "already_primary" });
        const r = await ha.promote("admin:" + me.id); // audited ha.promote (the session moves into _admin.json)
        return send(res, 200, { ok: true, epoch: r.epoch, role: "primary" }), true;
      }
    }
    // which optional consoles the page shows (src/admin-page.js): hosted accounts, billing, abuse controls and reports, status
    // page, and the Cluster tab on a control node (its embedded admin app, src/cluster/control.js controlAdminApp, sets
    // config.clusterControl; the control node answers /admin/api/cluster/… itself)
    if (part[0] === "features" && part.length === 1 && M === "GET") return send(res, 200, { accounts: !!accounts, billing: !!(accounts && config.billing), abuse: !!config.abuse, reports: !!(config.abuseReports && config.publish !== false), status: !!config.statusPage, statusPath: config.statusPage ? config.statusPath : null, cluster: !!config.clusterControl, serverKey: serverKey && serverKey.get() ? { kid: serverKey.kid(), fingerprint: serverKey.fingerprint(), proofPolicy: config.requireProof || "enrolled" } : null }), true; // serverKey: the identity fingerprint devices pin (docs/SECURITY-MODEL.md 5h)
    if (part[0] === "devices" && part.length === 1 && M === "GET") return send(res, 200, { devices: (await devices.listAll()).map(d => Object.assign(d, { library: d.ns.slice(0, 12) })) }), true;
    if (part[0] === "spaces" && part.length === 1 && M === "GET") return send(res, 200, { enabled: !!spaces, spaces: await spaceList() }), true;
    // hosted accounts (src/accounts.js, TRELLIS_SYNC_SAAS=1): list, plan, schedule or cancel a deletion; 404 when off
    if (part[0] === "accounts") {
      if (!accounts) throw new HttpError(404, "hosted accounts are off on this server");
      if (part.length === 1 && M === "GET") return send(res, 200, { accounts: await accounts.list({ limit: Number(q.limit) || 200 }) }), true;
      const ans = /^[A-Za-z0-9_-]{22}$/.test(String(part[1] || "")) ? await accounts.nsOfAccount(part[1]) : null;
      if (!ans) throw new HttpError(404, "no such account");
      if (part.length === 2 && M === "GET") { const a = await accounts.loadAccount(ans); return send(res, 200, { id: a.id, email: a.email, createdAt: a.createdAt, plan: a.plan || "free", limits: accounts.limitsFor({ kind: "account", id: a.id, plan: a.plan || "free" }), orgs: a.orgs, deletion: a.deletion || null, devices: (await devices.entries(ans)).live.length }), true; }
      if (part.length === 3 && part[2] === "delete" && M === "POST") { const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}", { code: "confirm" }); const a = await accounts.scheduleDelete(ans, { by: "admin" }); return send(res, 202, { ok: true, deletion: a.deletion }), true; }
      if (part.length === 4 && part[2] === "delete" && part[3] === "cancel" && M === "POST") { await body(); await accounts.cancelDelete(ans); return send(res, 200, { ok: true }), true; }
      throw new HttpError(404, "not found");
    }
    if (part[0] === "libraries") {
      if (part.length === 1 && M === "GET") return send(res, 200, { libraries: await libraries() }), true;
      const ns = nsOf(part[1]);
      if (part.length === 2 && M === "GET") return send(res, 200, await library(ns)), true;
      if (part.length === 3 && part[2] === "setup-key" && M === "POST") {
        const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}: every device still using the configured token is signed out", { code: "confirm" });
        const key = await devices.rotateSetupKey(ns);
        return send(res, 201, { key, retired: true }), true;
      }
      if (part.length === 5 && part[2] === "tokens" && M === "DELETE") {
        checkWrite(req, sess);
        if (!TOKEN_KINDS.includes(part[3])) throw new HttpError(400, "that kind of token cannot be revoked here", { code: "bad_kind" });
        const n = await store.revokeSecret(ns, part[3], part[4]); // audited by auditSecrets (actor: this admin)
        if (!n) throw new HttpError(404, "no such token");
        return send(res, 200, { ok: true }), true;
      }
      if (part.length === 4 && part[2] === "devices" && M === "DELETE") {
        checkWrite(req, sess);
        const n = await devices.removeByAdmin(ns, part[3], q.wipe === undefined ? null : q.wipe === "1" || q.wipe === "true");
        if (n < 0) throw new HttpError(404, "no such device");
        return send(res, 200, { ok: true, revoked: n }), true;
      }
    }
    throw new HttpError(404, "not found");
  }

  /** The library whose setup key this is (a configured, not retired token, or a rotated `tsk_` key), else null. */
  async function setupKeyNs(key) {
    if (typeof key !== "string" || key.length < 16 || key.length > 512) return null;
    const h = sha256(key);
    if (nsSet.has(h) && !devices.retired(h)) return h;
    const e = await store.lookupSecret(key);
    return e && e.kind === "setup" && nsSet.has(e.ns) ? e.ns : null;
  }

  /* ---------- single sign-on ---------- */
  /** The sign-in flow's binding cookie: "__Host-trellis-oidc" over https (Path=/, Secure), "trellis-oidc" over plain http. */
  const oidcCookie = secure => (secure ? "__Host-trellis-oidc" : "trellis-oidc");
  /** A small HTML answer for the browser (sign-in finished or failed); a same-site link back to /admin. */
  function htmlPage(res, status, title, text, headers = {}) {
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const refresh = status === 200 ? '<meta http-equiv="refresh" content="0;url=/admin">' : "";
    res.writeHead(status, Object.assign({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", "Cache-Control": "no-store" }, headers));
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">${refresh}<title>${esc(title)}</title></head><body><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/admin">Back to server administration</a></p></body></html>`);
  }
  const redirectUri = req => config.oidcRedirectUrl || publicBase(req).replace(/\/+$/, "") + "/admin/oidc/callback";
  /** GET /admin/oidc/start (→ the provider) and /admin/oidc/callback (← the provider). */
  async function oidcRoute(req, res, url, p, send) {
    if (!oidc || !oidc.enabled) throw new HttpError(404, "single sign-on is not configured");
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    needTransport(req);
    const secure = secureReq(req);
    if (p === "/admin/oidc/start") {
      if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled");
      let r;
      try { r = await oidc.start({ redirectUri: redirectUri(req) }); }
      catch (e) { // a misconfigured or unreachable provider: said plainly, logged for the operator
        if (logger) logger.warn("single sign-on could not start", { code: e.code || null, err: String(e && e.message || e).slice(0, 300) });
        return htmlPage(res, 502, "Single sign-on is unavailable", (e.code ? e.message + ` (${e.code})` : "The identity provider could not be reached.") + " Sign in with your name and password instead.");
      }
      res.writeHead(302, { Location: r.url, "Cache-Control": "no-store", "Set-Cookie": `${oidcCookie(secure)}=${r.bind}; Path=${secure ? "/" : "/admin/oidc"}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}; Max-Age=600` });
      return res.end();
    }
    const clear = { "Set-Cookie": `${oidcCookie(secure)}=; Path=${secure ? "/" : "/admin/oidc"}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}; Max-Age=0` };
    if (ipThrottled(req)) return htmlPage(res, 429, "Too many attempts", "Try again later.", clear);
    // only the name set for this transport: over https the __Host- one, which a sibling host or a plain-http page cannot set
    const bind = (String(req.headers.cookie || "").slice(0, 8192).split(";").map(x => x.trim()).map(x => /^([^=]+)=([A-Za-z0-9_-]{43})$/.exec(x)).find(m => m && m[1] === oidcCookie(secure)) || [])[2] || "";
    if (url.searchParams.get("error")) { audit("admin.signin", { result: "fail", via: "oidc", reason: "provider:" + String(url.searchParams.get("error")).slice(0, 40) }); return htmlPage(res, 403, "Sign-in cancelled", "The identity provider did not sign you in.", clear); }
    let who;
    try { who = await oidc.callback({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), bind }); }
    catch (e) {
      failIp(req); audit("admin.signin", { result: "fail", via: "oidc", reason: e.code || "error" });
      if (logger && !e.code) logger.warn("oidc sign-in failed", { err: String(e && e.message || e).slice(0, 300) });
      return htmlPage(res, e.code === "not_allowed" ? 403 : 400, "Sign-in failed", (e.code ? e.message : "The identity provider could not be reached.") + (e.code ? ` (${e.code})` : ""), clear);
    }
    const key = who.iss + "|" + who.sub;
    const idp = Object.assign({ amr: who.amr || [], acr: who.acr || null }, "sid" in who ? { loa: who.loa || null, iss: who.iss, sub: who.sub, sid: who.sid || null } : {}); // wave Q: the session's provider identity, for back-channel logout
    const r = await edit(j => {
      let a = Object.values(j.admins).find(x => (x.oidc || []).includes(key));
      // how the person signed in at the provider: the configured amr / acr lists always; the phishing-resistant default
      // only when the provider's sign-in stands in for this server's second factor (else step two applies the policy)
      const refused = amrCheck(idp, config, !!config.oidcTrustMfa && prRequired(config, j, a));
      if (refused) return { refused, a };
      if (!a) { const name = (who.email || who.sub).slice(0, 64); a = newAdmin(byName(j, name) ? name + "-" + rid(3) : name, null, { oidc: [key] }); j.admins[a.id] = a; a.created = true; }
      if (config.oidcTrustMfa) a.oidcMfaAt = new Date(now()).toISOString();
      const stage = config.oidcTrustMfa ? "full" : localFactor(a) ? "mfa" : "enrol";
      const created = !!a.created; delete a.created;
      return Object.assign({ a, created }, openSession(j, a, stage, "oidc", req, { amr: ["oidc"].concat(config.oidcTrustMfa ? ["mfa"] : []), idp }));
    });
    if (r.refused) {
      failIp(req); audit("admin.signin", { result: "fail", via: "oidc", reason: r.refused, target: r.a ? "admin:" + r.a.id : "unknown", amr: idp.amr, acr: idp.acr });
      return htmlPage(res, 403, "Sign-in refused", (r.refused === "amr" ? "This server needs you to sign in at the identity provider with a passkey or security key (or the method it is configured to require), and the provider did not report one (amr)." : "The identity provider did not report the required authentication level (acr).") + ` (${r.refused})`, clear);
    }
    if (r.created) audit("admin.create", { target: "admin:" + r.a.id, name: r.a.name, via: "oidc", actor: "oidc" });
    audit("admin.signin", { result: "ok", step: "oidc", via: "oidc", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage, amr: idp.amr, acr: idp.acr });
    // a page, not a redirect: the Strict session cookie is then sent on the same-site navigation to /admin
    return htmlPage(res, 200, "Signed in", "Continue to server administration.", { "Set-Cookie": [cookie(req, r.token, Math.floor((r.s.expiresAt - now()) / 1000)), clear["Set-Cookie"]] });
  }

  /** Log the start-up warning while no administrator with a second factor exists (the setup key still has admin power). */
  function startupCheck() {
    if (enrolled() || !logger) return false;
    logger.warn("no server administrator with two-factor sign-in is enrolled: the setup key still administers this server. Enrol one at <server>/admin (sign in with a library's setup key) or run `trellis-sync-server admin create <name>` on the host; the setup key then becomes bootstrap-only.", { code: "admin_not_enrolled" });
    return true;
  }
  /** Whether the request presents a live full admin session (an administrator's /v1/health shows replication lag). */
  let accounts = null; // src/accounts.js, handed in by src/app.js when hosted accounts are on
  /** src/app.js: the hosted-accounts module, for /admin/api/accounts. */
  const setAccounts = a => { accounts = a || null; };
  async function fullSession(req) { try { const c = await current(req); return !!c && c.s.stage === "full"; } catch (e) { return false; } }
  /**
   * The administrator behind a request with a full session, for routes another module answers (the control node's cluster
   * API and its forwarding to nodes, src/cluster/control.js) → {id, name}; throws 401 without one. write: also the CSRF and
   * same-origin checks of a state-changing request.
   */
  /** A full administrator session for a route outside this file (write: CSRF rules too) → {id, name}; 401 otherwise. A
   * session the control node forwards (via "cluster") counts only where the route opts in with {cluster: true} (billing). */
  async function authorize(req, write = false, { cluster = false } = {}) {
    const c = await current(req);
    if (!c || c.s.stage !== "full" || (c.s.via === "cluster" && !cluster)) throw new HttpError(401, "sign in as an administrator", { code: "admin_required" });
    if (write) checkWrite(req, c);
    return { id: c.admin.id, name: c.admin.name };
  }
  return { enrolled, route, startupCheck, setupKeyNs, fullSession, authorize, setAccounts };
}

module.exports = { createAdmin, hashPassword, checkPassword, checkNewPassword, loadDb, saveDb, enrolledIn, hasMfa, totpOn, passkeysOf, prRequired, newAdmin, byName, NAME_RE, FILE };
