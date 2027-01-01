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
 * Routes: GET /admin (the page), /admin/app.js, /admin/app.css; /admin/api/… (src/admin/routes.js lists them); GET
 * /admin/oidc/start and /admin/oidc/callback. Every security event goes to the audit log (src/audit-log.js).
 *
 * This file puts the parts in src/admin/ together: account-file.js and account-store.js (the accounts), sessions.js,
 * second-factor.js and single-sign-on.js (who is asking), routes.js (who may do what), and the handlers sign-in.js,
 * factors.js, operators.js and libraries.js. Tests: test/admin-second-factor.test.js,
 * test/admin-oidc.test.js, test/audit-log.test.js, test/admin-webauthn.test.js, test/admin-consoles.test.js.
 */
const { HttpError } = require("./trellis");
const { dropTrailingSlash } = require("./http-util");
const { sha256 } = require("./store");
const { createLimiter } = require("./security");
const { takeAttempt } = require("./attempts"); // the code step's lock-out counts attempts in flight (no check-then-act)
const Accounts = require("./admin/account-file");
const { createAccountStore } = require("./admin/account-store");
const { createSessions } = require("./admin/sessions");
const { createSecondFactor } = require("./admin/second-factor");
const { createSingleSignOn } = require("./admin/single-sign-on");
const { createSignIn } = require("./admin/sign-in");
const { createFactors } = require("./admin/factors");
const { createOperators } = require("./admin/operators");
const { createLibraries } = require("./admin/libraries");
const { createAdminApi } = require("./admin/routes");

const QUARTER_HOUR = 15 * 60 * 1000;

/**
 * The admin subsystem. opts: {config, store, devices, spaces, audit, logger, clock, authFails, nsSet, publicBase(req),
 * clientIp(req), oidc}. Returns {enrolled(), route(req, res, url) → whether it answered, startupCheck()}.
 */
function createAdmin({ config, store, devices, spaces = null, audit, logger = null, clock = () => new Date(), authFails, nsSet, publicBase, clientIp, oidc = null, ha = null, serverKey = null }) {
  const dir = config.dataDir;
  const now = () => clock().getTime();
  let accounts = null; // src/accounts.js, handed in by src/app.js when hosted accounts are on

  /* ---------- limits on guessing ---------- */
  const pwFails = createLimiter(QUARTER_HOUR, 10, now); // wrong passwords per name
  const mfaFails = createLimiter(QUARTER_HOUR, 5, now); // wrong codes per administrator: the lock-out
  /** Count a failed sign-in step (per IP in the server-wide limiter). */
  const failIp = req => { if (authFails) authFails.hit(clientIp(req)); };
  const ipThrottled = req => !!authFails && authFails.over(clientIp(req));
  /** A second-factor attempt for administrator key: a ticket on its lock-out and the address's failed sign-ins (src/attempts.js),
   *  or null when either is at its limit. */
  const mfaAttempt = async (req, key) => { const t = await takeAttempt([[mfaFails, key], [authFails, clientIp(req)]]); return t.over ? null : t; };
  const tooMany = (res, send, retryMs, code, msg) => send(res, 429, { error: msg || "too many attempts; try again later", code }, { "Retry-After": String(Math.max(1, Math.ceil(retryMs / 1000))) });

  /** The library whose setup key this is (a configured, not retired token, or a rotated `tsk_` key), else null. */
  async function setupKeyNs(key) {
    if (typeof key !== "string" || key.length < 16 || key.length > 512) return null;
    const h = sha256(key);
    if (nsSet.has(h) && !devices.retired(h)) return h;
    const e = await store.lookupSecret(key);
    return e && e.kind === "setup" && nsSet.has(e.ns) ? e.ns : null;
  }
  /** The policy as the page shows it. */
  const policyView = j => ({ requirePhishingResistant: !!j.settings.requirePhishingResistant, env: !!config.adminRequirePhishingResistant, effective: !!(config.adminRequirePhishingResistant || j.settings.requirePhishingResistant) });

  /* ---------- the parts ---------- */
  const { load, edit } = createAccountStore({ dir, ha });
  const enrolled = () => Accounts.enrolledIn(load());
  const sessions = createSessions({ config, now, load, edit, publicBase, clientIp });
  const secondFactor = createSecondFactor({ config, now, edit, audit, mfaFails, failIp });
  /** What the parts share; each names what it uses. */
  const core = Object.assign({ config, store, devices, spaces, audit, logger, nsSet, publicBase, oidc, ha, serverKey, dir, now, load, edit, pwFails, mfaFails, failIp, ipThrottled, mfaAttempt, tooMany, policyView, setupKeyNs, getAccounts: () => accounts }, sessions, secondFactor);
  const { oidcRoute } = createSingleSignOn(core);
  const { current, checkWrite } = sessions;
  const answerApi = createAdminApi({ signIn: createSignIn(core), factors: createFactors(core), operators: createOperators(core), libraries: createLibraries(core), ha: !!ha }, { current, checkWrite });

  /* ---------- the routes ---------- */
  /** The admin page's files: path → {type, body}, or undefined. */
  function pageAsset(p) {
    const page = require("./admin-page");
    return new Map([
      ["/admin", { type: "text/html; charset=utf-8", body: page.HTML }],
      ["/admin/app.js", { type: "text/javascript; charset=utf-8", body: page.JS }],
      ["/admin/app.css", { type: "text/css; charset=utf-8", body: page.CSS }],
    ]).get(p);
  }
  /** Answer with a file of the admin page. */
  function sendAsset(req, res, send, asset) {
    if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "method not allowed");
    return send(res, 200, asset.body, { "Content-Type": asset.type, "Content-Security-Policy": require("./admin-page").CSP, "Cache-Control": "no-store" });
  }
  /** End every session whose identity-provider record matches (the provider's back-channel logout) → how many. */
  const endSessions = match => edit(j => { let n = 0; for (const [h, s] of Object.entries(j.sessions)) if (match(s.idp)) { delete j.sessions[h]; n++; } return n; });
  /** Answer /admin… → true when handled. ctx: {readJson, send}. */
  async function route(req, res, url, { readJson, send }) {
    const p = dropTrailingSlash(url.pathname) || "/";
    if (p !== "/admin" && !p.startsWith("/admin/")) return false;
    res.setHeader("Cache-Control", "no-store");
    const asset = pageAsset(p);
    if (asset) { sendAsset(req, res, send, asset); return true; }
    // wave Q (src/int-gov-oidc.js): the signing key's JWKS and the provider's back-channel logout (no session, no CSRF: server to server)
    if (oidc && oidc.extraRoute && await oidc.extraRoute(req, res, p, { send, audit, endSessions })) return true;
    if (p === "/admin/oidc/start" || p === "/admin/oidc/callback") { await oidcRoute(req, res, url, p, send); return true; }
    if (!p.startsWith("/admin/api/")) throw new HttpError(404, "not found");
    await answerApi(req, res, url, { readJson, send });
    return true;
  }

  /** Log the start-up warning while no administrator with a second factor exists (the setup key still has admin power). */
  function startupCheck() {
    if (enrolled() || !logger) return false;
    logger.warn("no server administrator with two-factor sign-in is enrolled: the setup key still administers this server. Enrol one at <server>/admin (sign in with a library's setup key) or run `trellis-sync-server admin create <name>` on the host; the setup key then becomes bootstrap-only.", { code: "admin_not_enrolled" });
    return true;
  }
  /** src/app.js: the hosted-accounts module, for /admin/api/accounts. */
  const setAccounts = a => { accounts = a || null; };
  /** Whether the request presents a live full admin session (an administrator's /v1/health shows replication lag). */
  async function fullSession(req) { try { const c = await current(req); return !!c && c.s.stage === "full"; } catch (e) { return false; } }
  /** A full administrator session for a route another module answers, such as the control node's cluster API
   * (src/cluster/control.js); write: also the checks of a state-changing request → {id, name}; 401 otherwise. A
   * session the control node forwards (via "cluster") counts only where the route opts in with {cluster: true} (billing). */
  async function authorize(req, write = false, { cluster = false } = {}) {
    const c = await current(req);
    if (!c || c.s.stage !== "full" || (c.s.via === "cluster" && !cluster)) throw new HttpError(401, "sign in as an administrator", { code: "admin_required" });
    if (write) checkWrite(req, c);
    return { id: c.admin.id, name: c.admin.name };
  }
  return { enrolled, route, startupCheck, setupKeyNs, fullSession, authorize, setAccounts };
}

const { hashPassword, checkPassword, checkNewPassword, loadDb, saveDb, enrolledIn, hasMfa, totpOn, passkeysOf, prRequired, newAdmin, byName, NAME_RE, FILE } = Accounts;
module.exports = { createAdmin, hashPassword, checkPassword, checkNewPassword, loadDb, saveDb, enrolledIn, hasMfa, totpOn, passkeysOf, prRequired, newAdmin, byName, NAME_RE, FILE };
