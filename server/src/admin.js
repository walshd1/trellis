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
 * confirmedAt, lastStep}, totpPending, recovery: [{h (SHA-256), usedAt}], oidc: ["iss|sub"], oidcMfaAt}}, sessions:
 * {sha256(token): {id, adminId, stage, via, createdAt, lastSeenAt, expiresAt, ip (coarse), ua, csrf}}}.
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
 * Routes: GET /admin (the page), /admin/app.js, /admin/app.css; /admin/api/… (see route below); GET /admin/oidc/start and
 * /admin/oidc/callback. Every security event goes to the audit log (src/audit-log.js). Tests: test/l-admin.test.js,
 * test/l-oidc.test.js, test/l-audit.test.js, test/l-admin-page.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./trellis");
const { createLimiter, safeJsonParse, coarseIp, overTls, requestContext } = require("./security");
const TOTP = require("./totp");
const AuditLog = require("./audit-log");

const FILE = "_admin.json";
const MIN = 60 * 1000, HOUR = 60 * MIN;
const IDLE_MS = 12 * HOUR, ABS_MS = 7 * 24 * HOUR, STAGE_MS = { mfa: 5 * MIN, enrol: 15 * MIN };
const NAME_RE = /^[A-Za-z0-9._@+-]{1,64}$/;
const PW_MIN = 10, PW_MAX = 1024;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const TOKEN_KINDS = ["api", "capture", "calendar", "mcp", "broker", "email", "hookin", "slackin", "recovery"]; // revocable by an admin
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const rid = (n = 9) => crypto.randomBytes(n).toString("base64url");

/* ---------- passwords ---------- */
/** A password → "scrypt$N$r$p$salt$hash" (base64url). */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw).normalize("NFC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${h.toString("base64url")}`;
}
let DUMMY = null; // checked against for an unknown name, so both answers take the same work
/** Whether pw matches stored (constant time; a missing or malformed hash is checked against a dummy and fails). */
function checkPassword(pw, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(String(stored || ""));
  if (!m) { DUMMY = DUMMY || hashPassword("dummy password for timing"); checkPassword(pw, DUMMY); return false; }
  const want = Buffer.from(m[5], "base64url");
  const got = crypto.scryptSync(String(pw).normalize("NFC"), Buffer.from(m[4], "base64url"), want.length, { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(got, want) && !!stored;
}
/** Refuse a password that is too short or too long (400). */
function checkNewPassword(pw) {
  if (typeof pw !== "string" || pw.length < PW_MIN || pw.length > PW_MAX) throw new HttpError(400, `the password must be ${PW_MIN} to ${PW_MAX} characters`, { code: "weak_password" });
}

/* ---------- the account file (shared with the host's command line, src/admin-cli.js) ---------- */
/** DATA_DIR/_admin.json, read fresh → {v, admins, sessions}. */
function loadDb(dataDir) {
  let j = null; try { j = safeJsonParse(fs.readFileSync(path.join(dataDir, FILE), "utf8")); } catch (e) { j = null; }
  if (!j || typeof j !== "object") j = {};
  if (!j.admins || typeof j.admins !== "object" || Array.isArray(j.admins)) j.admins = {};
  if (!j.sessions || typeof j.sessions !== "object" || Array.isArray(j.sessions)) j.sessions = {};
  j.v = 1; return j;
}
/** Write DATA_DIR/_admin.json (temporary file, mode 0600, renamed over it). */
function saveDb(dataDir, j) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const f = path.join(dataDir, FILE), tmp = `${f}.${process.pid}.${rid(4)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(j), { mode: 0o600 }); fs.renameSync(tmp, f);
}
/** Whether an administrator has a working second factor (a confirmed TOTP, or a single sign-on trusted for MFA). */
const hasMfa = a => !!(a && ((a.totp && a.totp.confirmedAt) || a.oidcMfaAt));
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
function createAdmin({ config, store, devices, spaces = null, audit, logger = null, clock = () => new Date(), authFails, nsSet, publicBase, clientIp, oidc = null }) {
  const dir = config.dataDir;
  const now = () => clock().getTime();
  const ms = () => now();
  const pwFails = createLimiter(15 * MIN, 10, ms); // wrong passwords per name
  const mfaFails = createLimiter(15 * MIN, 5, ms); // wrong codes per administrator: the lock-out
  let chain = Promise.resolve();
  /** Change the account file under an in-process lock (fn edits it in place; its answer is returned). */
  function edit(fn) {
    const run = chain.then(async () => { const j = loadDb(dir); const r = await fn(j); saveDb(dir, j); return r; });
    chain = run.catch(() => {}); return run;
  }
  const enrolled = () => enrolledIn(loadDb(dir));

  /* ---------- sessions ---------- */
  const secureReq = req => overTls(req, config) || /^https:/i.test(config.publicUrl || "");
  const hostOf = req => String((config.trustProxy && req.headers["x-forwarded-host"]) || req.headers.host || "").split(",")[0].trim().toLowerCase();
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
    for (const part of String(req.headers.cookie || "").split(";")) {
      const kv = /^\s*(__Host-trellis-admin|trellis-admin)=(tads_[A-Za-z0-9_-]{43})\s*$/.exec(part);
      if (kv) return { token: kv[2], viaCookie: true };
    }
    return null;
  }
  /** Drop expired sessions from j. */
  function prune(j) {
    const t = now();
    for (const [h, s] of Object.entries(j.sessions)) if (!j.admins[s.adminId] || s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) delete j.sessions[h];
  }
  /** Start a session of stage for admin a in j → {token, s}. */
  function openSession(j, a, stage, via, req) {
    prune(j);
    const token = "tads_" + crypto.randomBytes(32).toString("base64url"); const t = now();
    const s = { id: rid(), adminId: a.id, stage, via, createdAt: t, lastSeenAt: t, expiresAt: t + (stage === "full" ? ABS_MS : STAGE_MS[stage]), ip: coarseIp(clientIp(req)), ua: String(req.headers["user-agent"] || "").slice(0, 120), csrf: rid(24) };
    j.sessions[sha(token)] = s;
    return { token, s };
  }
  /** The session the request presents, if live → {h, s, admin, viaCookie}; refreshes its last use (written once a minute). */
  async function current(req) {
    const p = presented(req); if (!p) return null;
    const h = sha(p.token); let j = loadDb(dir); const s = j.sessions[h]; const t = now();
    if (!s || !j.admins[s.adminId]) return null;
    if (s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) { await edit(x => { delete x.sessions[h]; }); return null; }
    if (t - s.lastSeenAt > MIN) { await edit(x => { if (x.sessions[h]) x.sessions[h].lastSeenAt = t; }); j = loadDb(dir); }
    const c = requestContext.getStore(); if (c) c.actor = "admin:" + s.adminId;
    return { h, s: j.sessions[h] || s, admin: j.admins[s.adminId], viaCookie: p.viaCookie };
  }
  /** The request's Origin, when sent, must be this server (login CSRF, cross-site posts). */
  function sameOrigin(req) {
    const o = req.headers.origin; if (!o) return;
    let a, b; try { a = new URL(o).host.toLowerCase(); b = new URL(publicBase(req)).host.toLowerCase(); } catch (e) { a = "x"; b = "y"; }
    if (a !== b && a !== hostOf(req)) throw new HttpError(403, "cross-origin request refused", { code: "csrf" });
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
  const sessView = (s, mine) => ({ id: s.id, stage: s.stage, via: s.via, createdAt: new Date(s.createdAt).toISOString(), lastSeenAt: new Date(s.lastSeenAt).toISOString(), expiresAt: new Date(Math.min(s.expiresAt, s.stage === "full" ? s.lastSeenAt + IDLE_MS : s.expiresAt)).toISOString(), ip: s.ip, ua: s.ua, current: !!mine });
  /** Answer a new session: cookie (and the token in JSON only when the client asked for a bearer session). */
  function sendSession(req, res, send, status, out, token, s, bearer) {
    const body = Object.assign({ stage: s.stage, csrf: s.csrf, expiresAt: new Date(s.expiresAt).toISOString() }, out, bearer ? { token } : {});
    return send(res, status, body, Object.assign({ "Cache-Control": "no-store" }, bearer ? {} : { "Set-Cookie": cookie(req, token, Math.floor((s.expiresAt - now()) / 1000)) }));
  }
  const ipKeyOf = req => "ip:" + clientIp(req);
  /** Count a failed sign-in step (per IP in the server-wide limiter). */
  const failIp = req => { if (authFails) authFails.hit(clientIp(req)); };
  const ipThrottled = req => !!authFails && authFails.over(clientIp(req));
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
    for (const e of Object.values(all)) if (e.ns === ns && TOKEN_KINDS.includes(e.kind)) tokens.push({ kind: e.kind, id: e.id, label: e.label || null, createdAt: e.createdAt, scopes: e.scopes || undefined, expiresAt: e.expiresAt || undefined, viaDevice: e.viaDevice ? String(e.viaDevice).split(":")[1] : undefined });
    const { live } = await devices.entries(ns);
    return { ns, id: ns.slice(0, 12), retired: devices.retired(ns), tokens, devices: (await devices.listAll()).filter(d => d.ns === ns).map(d => Object.assign({}, d, { ns: undefined })), deviceCount: live.length };
  }
  /** The shared spaces on this server (read-only): id, name, e2e, members, the creating library. */
  async function spaceList() {
    if (!spaces) return [];
    let idx = { spaces: {} }; try { idx = safeJsonParse(fs.readFileSync(path.join(dir, "_spaces.json"), "utf8")) || idx; } catch (e) { /* none */ }
    const out = [];
    for (const [id, x] of Object.entries(idx.spaces || {})) {
      const sp = await spaces.load(require("./store").sha256("space:" + id)).catch(() => null); if (!sp) continue;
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
    if (p === "/admin/oidc/start" || p === "/admin/oidc/callback") { await oidcRoute(req, res, url, p, send); return true; }
    if (!p.startsWith("/admin/api/")) throw new HttpError(404, "not found");
    const part = p.split("/").slice(3); // after /admin/api ("part", not "seg": these are not /v1 routes, test/space-authz.test.js)
    const q = Object.fromEntries(url.searchParams);
    const sess = await current(req);
    const body = async () => { checkWrite(req, sess); return readJson(req, 16 * 1024); };

    // ---- public: what the page should show ----
    if (part[0] === "state" && part.length === 1) {
      const j = loadDb(dir);
      return send(res, 200, { bootstrap: Object.keys(j.admins).length === 0, enrolled: enrolledIn(j), oidc: !!(oidc && oidc.enabled), session: sess ? { stage: sess.s.stage, csrf: sess.s.csrf, name: sess.admin.name, mfa: hasMfa(sess.admin), recoveryLeft: (sess.admin.recovery || []).filter(x => !x.usedAt).length } : null }), true;
    }
    // ---- bootstrap: the first administrator, with a library's setup key ----
    if (part[0] === "bootstrap" && part.length === 1 && M === "POST") {
      needTransport(req);
      if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled"), true;
      const b = await body();
      const j0 = loadDb(dir);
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
      const a0 = byName(loadDb(dir), name); const known = a0 ? "admin:" + a0.id : "unknown"; // a typed name is not logged (it may be a password typed in the wrong field)
      if (pwFails.over("name:" + name)) { audit("admin.signin", { result: "fail", reason: "locked", target: known }); return tooMany(res, send, pwFails.retryAfterMs("name:" + name), "locked", "too many wrong passwords for this name; try again later"), true; }
      const ok = checkPassword(String(b.password || "").slice(0, PW_MAX), a0 && a0.pw);
      if (!a0 || !ok) { failIp(req); pwFails.hit("name:" + name); audit("admin.signin", { result: "fail", reason: "password", target: known }); throw new HttpError(401, "wrong name or password", { code: "bad_login" }); }
      const r = await edit(j => { const a = j.admins[a0.id]; return Object.assign({ a }, openSession(j, a, hasMfa(a) && a.totp ? "mfa" : "enrol", "password", req)); });
      audit("admin.signin", { result: "ok", step: "password", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage });
      return sendSession(req, res, send, 200, { name: r.a.name }, r.token, r.s, b.bearer === true), true;
    }
    if (!sess) return send(res, 401, { error: "sign in first", code: "signed_out" }), true;
    const me = sess.admin, stage = sess.s.stage;
    // ---- sign-in, step two: a TOTP or recovery code ----
    if (part[0] === "login" && part[1] === "mfa" && part.length === 2 && M === "POST") {
      if (stage !== "mfa") throw new HttpError(409, "this session is not waiting for a code", { code: "wrong_stage" });
      const key = "admin:" + me.id;
      if (mfaFails.over(key) || ipThrottled(req)) { audit("admin.mfa", { result: "fail", reason: "locked" }); return tooMany(res, send, Math.max(mfaFails.retryAfterMs(key), 1000), "mfa_locked", "too many wrong codes; the code step is locked for a while"), true; }
      const b = await body();
      const out = await edit(j => {
        const a = j.admins[me.id]; if (!a) return { ok: false };
        if (typeof b.recovery === "string" && b.recovery) { const left = useRecovery(a, b.recovery); return { ok: left >= 0, left, how: "recovery" }; }
        return { ok: useTotp(a, b.code), how: "totp" };
      });
      if (!out.ok) {
        failIp(req); const n = mfaFails.hit(key);
        audit("admin.mfa", { result: "fail", how: out.how, reason: "code" });
        if (n === mfaFails.max) audit("admin.lockout", { result: "fail", target: key, minutes: 15 });
        throw new HttpError(401, out.how === "recovery" ? "that recovery code is wrong or was used" : "wrong or already used code", { code: "bad_code" });
      }
      mfaFails.reset(key);
      if (out.how === "recovery") audit("admin.recovery-used", { target: key, left: out.left });
      const r = await edit(j => { delete j.sessions[sess.h]; return openSession(j, j.admins[me.id], "full", sess.s.via, req); });
      audit("admin.signin", { result: "ok", step: out.how, target: key });
      return sendSession(req, res, send, 200, { name: me.name, recoveryLeft: out.how === "recovery" ? out.left : undefined }, r.token, r.s, !sess.viaCookie), true;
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
        if (stage === "full" && hasMfa(me) && me.totp) { // replacing: the current code is needed
          const ok = await edit(j => useTotp(j.admins[me.id], b.code));
          if (!ok) { mfaFails.hit("admin:" + me.id); audit("admin.mfa-reset", { result: "fail", reason: "code" }); throw new HttpError(401, "enter a current code from your authenticator to replace it", { code: "bad_code" }); }
        }
        const secret = TOTP.newSecret();
        await edit(j => { j.admins[me.id].totpPending = { secret, createdAt: new Date(now()).toISOString() }; });
        const uri = TOTP.otpauthUri({ secret, account: me.name, issuer: config.adminIssuer || "Trellis sync" });
        return send(res, 200, { secret, uri, qr: qrSvg(uri) }, { "Cache-Control": "no-store" }), true;
      }
      const key = "admin:" + me.id;
      if (mfaFails.over(key)) return tooMany(res, send, mfaFails.retryAfterMs(key), "mfa_locked"), true;
      const out = await edit(j => {
        const a = j.admins[me.id]; const pend = a.totpPending;
        if (!pend) return { err: "no_pending" };
        const step = TOTP.verifyTotp(TOTP.base32Decode(pend.secret), b.code, now(), {});
        if (step < 0) return { err: "bad_code" };
        const replaced = !!(a.totp && a.totp.confirmedAt);
        a.totp = { secret: pend.secret, confirmedAt: new Date(now()).toISOString(), lastStep: step }; a.totpPending = null;
        const codes = newRecovery(a);
        let next = null; if (stage === "enrol") { delete j.sessions[sess.h]; next = openSession(j, a, "full", sess.s.via, req); }
        return { codes, replaced, next };
      });
      if (out.err === "no_pending") throw new HttpError(409, "start the enrolment first", { code: "no_pending" });
      if (out.err) { mfaFails.hit(key); audit("admin.mfa-enrol", { result: "fail", reason: "code" }); throw new HttpError(401, "that code does not match; check the time on your device", { code: "bad_code" }); }
      audit(out.replaced ? "admin.mfa-reset" : "admin.mfa-enrol", { target: key, how: "totp" });
      if (out.next) return sendSession(req, res, send, 200, { recoveryCodes: out.codes }, out.next.token, out.next.s, !sess.viaCookie), true;
      return send(res, 200, { recoveryCodes: out.codes, stage: "full" }), true;
    }
    if (stage !== "full") return send(res, 403, { error: stage === "enrol" ? "set up your authenticator app first" : "enter your code first", code: stage === "enrol" ? "enrol_required" : "mfa_required" }), true;

    // ---- full sessions only from here ----
    if (part[0] === "recovery-codes" && part.length === 1 && M === "POST") {
      const b = await body();
      const codes = await edit(j => { const a = j.admins[me.id]; return useTotp(a, b.code) ? newRecovery(a) : null; });
      if (!codes) { mfaFails.hit("admin:" + me.id); audit("admin.recovery-codes", { result: "fail", reason: "code" }); throw new HttpError(401, "enter a current code from your authenticator", { code: "bad_code" }); }
      audit("admin.recovery-codes", { target: "admin:" + me.id, count: codes.length });
      return send(res, 200, { recoveryCodes: codes }), true;
    }
    if (part[0] === "sessions") {
      if (part.length === 1 && M === "GET") { const j = loadDb(dir); prune(j); return send(res, 200, { sessions: Object.entries(j.sessions).map(([h, s]) => Object.assign(sessView(s, h === sess.h), { admin: (j.admins[s.adminId] || {}).name })) }), true; }
      if (part.length === 2 && M === "DELETE") {
        checkWrite(req, sess);
        const gone = await edit(j => { const e = Object.entries(j.sessions).find(([, s]) => s.id === part[1]); if (!e) return null; delete j.sessions[e[0]]; return e[1]; });
        if (!gone) throw new HttpError(404, "no such session");
        audit("admin.session-revoke", { target: "session:" + part[1] + " admin:" + gone.adminId });
        return send(res, 200, { ok: true }), true;
      }
    }
    if (part[0] === "admins") {
      if (part.length === 1 && M === "GET") { const j = loadDb(dir); return send(res, 200, { admins: Object.values(j.admins).map(a => ({ id: a.id, name: a.name, createdAt: a.createdAt, mfa: hasMfa(a), totp: !!(a.totp && a.totp.confirmedAt), oidc: (a.oidc || []).length > 0, password: !!a.pw, recoveryLeft: (a.recovery || []).filter(x => !x.usedAt).length, you: a.id === me.id })) }), true; }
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
    if (part[0] === "audit") {
      if (part.length === 1 && M === "GET") return send(res, 200, { entries: AuditLog.read(dir, q) }), true;
      if (part.length === 2 && part[1] === "verify" && M === "GET") return send(res, 200, AuditLog.verify(dir)), true;
    }
    if (part[0] === "devices" && part.length === 1 && M === "GET") return send(res, 200, { devices: (await devices.listAll()).map(d => Object.assign(d, { library: d.ns.slice(0, 12) })) }), true;
    if (part[0] === "spaces" && part.length === 1 && M === "GET") return send(res, 200, { enabled: !!spaces, spaces: await spaceList() }), true;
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
    const h = sha(key);
    if (nsSet.has(h) && !devices.retired(h)) return h;
    const e = await store.lookupSecret(key);
    return e && e.kind === "setup" && nsSet.has(e.ns) ? e.ns : null;
  }

  /* ---------- single sign-on ---------- */
  const OIDC_COOKIE = "trellis-oidc";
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
      res.writeHead(302, { Location: r.url, "Cache-Control": "no-store", "Set-Cookie": `${OIDC_COOKIE}=${r.bind}; Path=/admin/oidc; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}; Max-Age=600` });
      return res.end();
    }
    const clear = { "Set-Cookie": `${OIDC_COOKIE}=; Path=/admin/oidc; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}; Max-Age=0` };
    if (ipThrottled(req)) return htmlPage(res, 429, "Too many attempts", "Try again later.", clear);
    const bind = (/(?:^|;\s*)trellis-oidc=([A-Za-z0-9_-]{43})(?:;|$)/.exec(String(req.headers.cookie || "")) || [])[1] || "";
    if (url.searchParams.get("error")) { audit("admin.signin", { result: "fail", via: "oidc", reason: "provider:" + String(url.searchParams.get("error")).slice(0, 40) }); return htmlPage(res, 403, "Sign-in cancelled", "The identity provider did not sign you in.", clear); }
    let who;
    try { who = await oidc.callback({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), bind }); }
    catch (e) {
      failIp(req); audit("admin.signin", { result: "fail", via: "oidc", reason: e.code || "error" });
      if (logger && !e.code) logger.warn("oidc sign-in failed", { err: String(e && e.message || e).slice(0, 300) });
      return htmlPage(res, e.code === "not_allowed" ? 403 : 400, "Sign-in failed", (e.code ? e.message : "The identity provider could not be reached.") + (e.code ? ` (${e.code})` : ""), clear);
    }
    const key = who.iss + "|" + who.sub;
    const r = await edit(j => {
      let a = Object.values(j.admins).find(x => (x.oidc || []).includes(key));
      if (!a) { const name = (who.email || who.sub).slice(0, 64); a = newAdmin(byName(j, name) ? name + "-" + rid(3) : name, null, { oidc: [key] }); j.admins[a.id] = a; a.created = true; }
      if (config.oidcTrustMfa) a.oidcMfaAt = new Date(now()).toISOString();
      const stage = config.oidcTrustMfa ? "full" : a.totp && a.totp.confirmedAt ? "mfa" : "enrol";
      const created = !!a.created; delete a.created;
      return Object.assign({ a, created }, openSession(j, a, stage, "oidc", req));
    });
    if (r.created) audit("admin.create", { target: "admin:" + r.a.id, name: r.a.name, via: "oidc", actor: "oidc" });
    audit("admin.signin", { result: "ok", step: "oidc", via: "oidc", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage });
    // a page, not a redirect: the Strict session cookie is then sent on the same-site navigation to /admin
    return htmlPage(res, 200, "Signed in", "Continue to server administration.", { "Set-Cookie": [cookie(req, r.token, Math.floor((r.s.expiresAt - now()) / 1000)), clear["Set-Cookie"]] });
  }

  /** Log the start-up warning while no administrator with a second factor exists (the setup key still has admin power). */
  function startupCheck() {
    if (enrolled() || !logger) return false;
    logger.warn("no server administrator with two-factor sign-in is enrolled: the setup key still administers this server. Enrol one at <server>/admin (sign in with a library's setup key) or run `trellis-sync-server admin create <name>` on the host; the setup key then becomes bootstrap-only.", { code: "admin_not_enrolled" });
    return true;
  }
  return { enrolled, route, startupCheck, setupKeyNs };
}

module.exports = { createAdmin, hashPassword, checkPassword, checkNewPassword, loadDb, saveDb, enrolledIn, hasMfa, newAdmin, byName, NAME_RE, FILE };
