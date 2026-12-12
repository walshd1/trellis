"use strict";
/**
 * Hosted (SaaS) accounts: self sign-up with an e-mail address and a passphrase, e-mail verification, sign-in with the
 * passphrase or a passkey, passphrase reset, sessions, per-account device credentials, organisations (src/account-orgs.js)
 * and the GDPR export and deletion (src/account-gdpr.js). Off unless TRELLIS_SYNC_SAAS=1: then createApp builds this
 * module and /account/api/… answers; otherwise nothing here runs and /account/… is an ordinary 404. Node built-ins only.
 * Operator guide: docs/saas.md; routes: server/README.md "Hosted accounts"; threat model: docs/SECURITY-MODEL.md §5f.
 *
 * Each account owns exactly one personal library: a namespace of 64 random hex digits made when the sign-up is verified
 * (never derived from the address or a configured token, so it can't be guessed). The library is an ordinary library of
 * this server: device credentials (src/devices.js, how "account") authenticate as its own token, pairing and every /v1
 * route work, and background jobs walk it (it joins nsSet and config.tokenHashes like a configured library). Membership
 * of nsSet rides on a secret-index entry of kind "saas-library" (src/store.js), so a cluster move (src/cluster/node.js
 * exportRoot / importRoot) carries the library's registration with its other secrets and the proxies' index lists it.
 *
 * Stored per account: DATA_DIR/<ns>/account.json {v: 1, id, email, createdAt, verifiedAt, plan: "free", pw (scrypt),
 * pwChangedAt, passkeys: [...], webauthnUser, orgs: {orgId: role}, deletion: {requestedAt, purgeAt} | null, linkOrigin?: the
 * listed app origin of the last sign-in, for links in later e-mails}, mode 0600,
 * written atomically under the lock "account:<ns>". In the secret index (sha256 of the secret → entry, all with ns = the
 * library): "saas-library" (an anchor whose secret is thrown away; {accountId, pendingDelete}), "account-email" (secret
 * src/account-util.js emailKey(address): the sign-in lookup), "account-session" (tas_… cookie tokens), "account-reset"
 * (tar_… links), "account-passkey" (tpu_<user handle>: passkey sign-in without an address), and before verification
 * "account-signup" (tav_… links; ns = the library the verification will create, {email, pw, expiresAt}).
 *
 * Security (docs/SECURITY-MODEL.md §5f): sessions are HttpOnly SameSite=Strict cookies (__Host-trellis-acct over https);
 * every state-changing request is JSON, same origin, and carries X-Trellis-CSRF (an HMAC of the session token). The app on
 * another origin (a page elsewhere or a native shell) works only for the exact origins in TRELLIS_SYNC_SAAS_APP_ORIGINS:
 * for those the routes answer CORS without credentials, a sign-in hands the session token back in the body ("session")
 * instead of a cookie, and the requests authenticate with "Authorization: Bearer tas_…" plus the same CSRF header; cookies
 * are ignored for them and a bearer is ignored from anywhere else, so no page can ride an ambient credential. Passkeys
 * from such an origin need its host to be the relying-party id or below it (TRELLIS_SYNC_SAAS_RP_ID); sign-up,
 * sign-in, reset and invites are rate limited per address and per e-mail; answers never tell whether an address has an
 * account (sign-up and reset always answer 202 and mail the address either way; a wrong address and a wrong passphrase get
 * the same 401 after the same scrypt work); tokens are signed (HMAC under the SaaS key), stored only as sha256, single use
 * and expiring; links use TRELLIS_SYNC_PUBLIC_URL, never the request's Host header (except on a loopback host), or the
 * listed app origin (TRELLIS_SYNC_SAAS_APP_ORIGINS, https or loopback http) the request came from: only a listed origin.
 *
 * Billing hook points (another package plugs billing in): limitsFor(subject) → the limits for {kind: "account" | "org",
 * id, plan, orgPlans?} (orgPlans: the plans of an account's organisations, for an org plan's memberLimits; default: the
 * quota.js and config limits); setLimitsProvider(fn(subject, base) → partial limits | null);
 * seats(org) → {used, limit}; account.plan / org.plan default "free"; onEvent(fn) hears account and org events;
 * setPlan({kind, id | ns}, plan, meta) changes a plan (audited account.plan / org.plan, event account.plan / org.plan);
 * onBeforeDelete(async fn(kind, {id, ns})) runs before an account is purged or an organisation deleted; extend(name,
 * {route, info}) adds /account/api/<name>/… for a signed-in account and fields to /account/api/info (src/billing.js).
 * While a limits provider is set, the plan's storageQuotaBytes, maxDataBytes, spacesMax and spaceMaxMembers are enforced
 * per account library (quota.setBudgetFor, store.maxDataFor, spaces.setNsLimits; a plan cache of 60 s per library).
 *
 * Cluster (src/cluster/peer.js, attachPeer(peer); docs/saas.md "Cluster"). An account lives on one node, an organisation
 * on the node of the account that created it. A request about an organisation reaches the organisation's node (the proxy
 * routes by its id or the invite token) even when the caller's session lives on another node: the session is then checked
 * by its own node (peer call saas-session; the step-up passphrase too: saas-stepup), and the organisation code reads and
 * changes the member's account.json there (saas-account: only its organisation roles). The other way round, a member's node
 * asks the organisation's node for what the account screen, the export, a deletion and a purge need (saas-org). Passkey
 * challenges name the node that issued them (inside the signed challenge); another node that verifies one asks the issuer
 * to spend it (saas-challenge), so a challenge works once in the whole cluster (refused when the issuer can't be asked).
 * The sign-up, sign-in, reset, step-up, invite and mail limits are counted on the control node (peer.limiter; fail safe:
 * per node when it can't be asked), and the abuse controls decide there too (src/edge-abuse.js decide).
 *
 * API: createAccounts(ctx) → {enabled, ready, route(req, res, url, io), health(), limitsFor, setLimitsProvider, seats,
 * onEvent, sweep(now), start(), stop(), findByEmail(email), exportTo(ns, out), purge(ns), scheduleDelete(ns), list(),
 * attachPeer(peer), adminRoute(...)}. Tests: test/p-accounts*.test.js, test/p-saas-cluster.test.js.
 */
const fsp = require("node:fs/promises");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { HttpError } = require("./http-util");
const { createLimiter, safeJsonParse, coarseIp, overTls, requestContext, ipKey } = require("./security");
const { takeAttempt } = require("./attempts"); // failure limits count attempts in flight (no check-then-act across the hash)
const WA = require("./webauthn");
const U = require("./account-util");
const { createOrgs } = require("./account-orgs");
const G = require("./account-gdpr");
const { optionalLog } = require("./log");
const { readState, writeState } = require("./durable-file");

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SESSION_IDLE = 7 * DAY, SESSION_ABS = 30 * DAY, SESSIONS_MAX = 50, SEEN_FLUSH = 5 * MIN;
const SIGNUP_TTL = 2 * DAY, RESET_TTL = HOUR, CHALLENGE_TTL = 3 * MIN, PASSKEYS_MAX = 10;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const NS_RE = /^[a-f0-9]{64}$/;
const COOKIE_RE = /^\s*(__Host-trellis-acct|trellis-acct)=(tas_[A-Za-z0-9_.-]{40,80})\s*$/;
const rid = (n = 16) => crypto.randomBytes(n).toString("base64url");
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, "").trim().slice(0, max);

/** The SaaS key (HMAC of tokens, CSRF values and challenges): TRELLIS_SYNC_SAAS_SECRET, else DATA_DIR/_saas.key (made once
 * when it does not exist, written durably with mode 0600). Every node of a cluster needs the same one (docs/saas.md). A
 * key file that exists but cannot be read, or holds no valid key, stops the server (src/durable-file.js): a new key
 * would sign every account out and break every link made with the old one. */
function saasKey(config) {
  if (config.saasSecret) return Buffer.from(String(config.saasSecret), "utf8");
  const f = path.join(config.dataDir, "_saas.key");
  const have = readState(f, { missing: null, parse: t => String(t).trim(), valid: k => /^[A-Za-z0-9_-]{43,}$/.test(k) });
  if (have) return Buffer.from(have, "utf8");
  const k = rid(32); writeState(f, k);
  return Buffer.from(k, "utf8");
}

function createAccounts({ store, config, clock = () => new Date(), audit = () => {}, logger = null, nsSet, devices, spaces = null, quota = null, service = null, w10d = null, live = null, ha = null, publicBase, clientIp, authFails = null, abuse = null, mail = null }) {
  const now = () => clock().getTime();
  const iso = t => new Date(t == null ? now() : t).toISOString();
  const key = saasKey(config);
  const log = optionalLog(logger);
  let peer = null; // src/cluster/peer.js in a cluster (attachPeer), else null
  const nodeId = config.cluster ? config.cluster.nodeId : "";
  /**
   * A limiter of the account routes (security.createLimiter semantics). In a cluster, once the peer is attached, it is
   * counted on the control node under `name` (src/cluster/peer.js limiter; per node when the control node can't be asked);
   * its methods may then return promises, so every caller awaits them.
   */
  const lim = (ms, max, name) => {
    const local = createLimiter(ms, max, now, { maxKeys: 20000 });
    if (!name || !config.cluster) return local;
    let shared = null; const use = () => shared || (peer ? (shared = peer.limiter("saas-" + name, local)) : local);
    const out = { max, windowMs: ms, maxKeys: local.maxKeys };
    for (const m of ["count", "hit", "over", "exceeded", "reset", "retryAfterMs"]) out[m] = k => use()[m](k);
    return out;
  };
  const L = {
    signupIp: lim(HOUR, config.saasSignupMax == null ? 5 : config.saasSignupMax, "signup-ip"),
    signinIp: lim(15 * MIN, config.saasSigninMax == null ? 20 : config.saasSigninMax, "signin-ip"),
    signinEmail: lim(15 * MIN, 10, "signin-email"),
    resetIp: lim(HOUR, config.saasResetMax == null ? 5 : config.saasResetMax, "reset-ip"),
    mailTo: lim(HOUR, 5, "mail-to"), // mails of any kind to one address (sign-up repeats, resets, invites): past it, silently not sent
    stepUp: lim(15 * MIN, 10, "step-up"),
  };
  const graceMs = (config.saasDeleteGraceDays == null ? 7 : config.saasDeleteGraceDays) * DAY;
  const listeners = new Set();
  const emit = (event, data) => {
    if (/^org\.(plan|seats|deleted)$/.test(event)) planCache.clear(); // members' libraries may follow an organisation plan
    for (const fn of listeners) { try { fn(event, data); } catch (e) { /* a listener never fails a request */ } }
  };
  const beforeDelete = new Set(); // async fn(kind, {id, ns}): billing cancels a subscription before the data goes
  /** Run the before-delete hooks (awaited; a failing hook is logged and never stops the deletion). */
  async function runBeforeDelete(kind, info) { for (const fn of beforeDelete) { try { await fn(kind, info); } catch (e) { log("warn", "before-delete hook failed", { kind, err: String(e && e.message).slice(0, 200) }); } } }
  const ext = Object.create(null); // extend(name, {route, info}): /account/api/<name>/… (src/billing.js)

  /* ---------- nsSet: the libraries of accounts (see the header) ---------- */
  const joinLib = ns => { nsSet.add(ns); if (Array.isArray(config.tokenHashes) && !config.tokenHashes.includes(ns)) config.tokenHashes.push(ns); };
  const leaveLib = ns => { nsSet.delete(ns); if (Array.isArray(config.tokenHashes)) { const i = config.tokenHashes.indexOf(ns); if (i >= 0) config.tokenHashes.splice(i, 1); } };
  const persist0 = store.persistSecrets.bind(store);
  store.persistSecrets = async function (changes) {
    const olds = changes.map(([h]) => (this.secrets ? this.secrets[h] : null));
    await persist0(changes);
    changes.forEach(([, e], i) => {
      const o = olds[i];
      if (o && o.kind === "saas-library" && !(e && e.kind === "saas-library" && e.ns === o.ns)) leaveLib(o.ns);
      if (e && e.kind === "saas-library") { if (e.pendingDelete) leaveLib(e.ns); else joinLib(e.ns); }
    });
  };
  const ready = store.loadSecrets().then(all => { for (const e of Object.values(all)) if (e && e.kind === "saas-library" && NS_RE.test(String(e.ns)) && !e.pendingDelete) joinLib(e.ns); });
  ready.catch(e => log("error", "accounts: secret index not loaded", { err: String(e && e.message) }));

  /* ---------- account.json ---------- */
  const acctFile = ns => path.join(store.nsDir(ns), "account.json");
  async function loadAccount(ns) {
    if (!NS_RE.test(String(ns))) return null;
    let text; try { text = await fsp.readFile(acctFile(ns), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
    let a = null; try { a = safeJsonParse(text); } catch (e) { a = null; }
    if (!a || a.v !== 1 || !ID_RE.test(String(a.id))) return null;
    if (!a.orgs || typeof a.orgs !== "object" || Array.isArray(a.orgs)) a.orgs = {};
    if (!Array.isArray(a.passkeys)) a.passkeys = [];
    return a;
  }
  /** Change ns's account.json under its lock (fn edits it in place; its answer is returned). */
  const editAccount = (ns, fn) => store.withLock("account:" + ns, async () => {
    const a = await loadAccount(ns); if (!a) throw new HttpError(404, "no such account");
    const r = await fn(a); await atomicWrite(acctFile(ns), JSON.stringify(a)); return r === undefined ? a : r;
  });
  /** The library of an address → {ns, accountId} | null. */
  async function findByEmail(email) {
    const e = U.parseEmail(email); if (!e) return null;
    const hit = await store.lookupSecret(U.emailKey(e));
    return hit && hit.kind === "account-email" ? { ns: hit.ns, accountId: hit.accountId } : null;
  }

  /* ---------- limits and plans (the billing hook points) ---------- */
  let limitsProvider = null;
  const planCache = new Map(); // ns → {at, a: {id, plan} | null}: the per-library limits below read it on every write
  const PLAN_TTL = MIN;
  /** The account behind library ns, from the plan cache (refreshed after 60 s or a plan change) → {id, plan} | null. */
  async function planOfNs(ns) {
    const hit = planCache.get(ns); const t = now();
    if (hit && t - hit.at < PLAN_TTL) return hit.a;
    const a = NS_RE.test(String(ns)) ? await loadAccount(ns).catch(() => null) : null;
    const v = a && !a.deletion ? { id: a.id, plan: a.plan || "free", orgPlans: await orgPlansOf(a) } : null;
    if (planCache.size > 50000) planCache.clear();
    planCache.set(ns, { at: t, a: v });
    return v;
  }
  /**
   * The plans in force of the organisations account a belongs to (only while a limits provider is set): a billing plan
   * for organisations may raise its members' own library limits (memberLimits, src/billing.js) → [plan id].
   */
  async function orgPlansOf(a) {
    if (!limitsProvider || !a || !a.orgs) return [];
    const out = [];
    for (const id of Object.keys(a.orgs).slice(0, 50)) { const hit = await orgs.load(id).catch(() => null); if (hit && Object.prototype.hasOwnProperty.call(hit.org.members, a.id)) out.push(hit.org.plan || "free"); }
    return out;
  }
  /** The limits subject of account a: its id and plan, and its organisations' plans (orgPlansOf). */
  const acctSubject = async a => ({ kind: "account", id: a.id, plan: a.plan || "free", orgPlans: await orgPlansOf(a) });
  /** Per-library limits (hosted mode with a limits provider): the account's plan's, else null (the server-wide ones). */
  async function nsLimits(ns) {
    if (!limitsProvider) return null;
    const a = await planOfNs(ns); if (!a) return null;
    return limitsFor({ kind: "account", id: a.id, plan: a.plan, orgPlans: a.orgPlans });
  }
  const baseLimits = () => ({ storageQuotaBytes: quota ? quota.budget() : null, maxDataBytes: config.maxDataBytes || 0, maxDevices: config.maxDevices || 100, spacesMax: config.spacesMax == null ? 20 : config.spacesMax, spaceMaxMembers: config.spaceMaxMembers == null ? 50 : config.spaceMaxMembers, orgsMax: config.saasOrgsMax == null ? 5 : config.saasOrgsMax, seats: config.saasOrgSeats || 0 });
  /** The limits for subject {kind: "account" | "org", id, plan}: the server's defaults, then what a billing provider says. */
  function limitsFor(subject) {
    const base = baseLimits();
    if (!limitsProvider) return base;
    let r = null; try { r = limitsProvider(Object.assign({ plan: "free" }, subject || {}), Object.assign({}, base)); } catch (e) { log("warn", "limits provider failed", { err: String(e && e.message) }); }
    return r && typeof r === "object" ? Object.assign(base, r) : base;
  }
  const setLimitsProvider = fn => { limitsProvider = typeof fn === "function" ? fn : null; planCache.clear(); };
  // the per-library limits are enforced where the checks live: the storage budget, data.json's size, spaces and members
  /** A library's limits; a shared space's are those of the library that owns it (src/spaces.js ownerLibOf). */
  const budgetOf = async ns => (await nsLimits(ns)) || (spaces && spaces.ownerLibOf ? await spaces.ownerLibOf(ns).then(o => (o ? nsLimits(o) : null), () => null) : null);
  if (quota && quota.setBudgetFor) quota.setBudgetFor(async ns => { const l = await budgetOf(ns); return l ? l.storageQuotaBytes : null; });
  if (devices && devices.setMaxFor) devices.setMaxFor(async ns => { const l = await nsLimits(ns); return l ? l.maxDevices : null; }); // pairing and /v1/devices too
  store.maxDataFor = async ns => { const l = await budgetOf(ns); return l ? l.maxDataBytes : null; };
  if (spaces && spaces.setNsLimits) spaces.setNsLimits(nsLimits);

  /* ---------- transport, cookies, CSRF ---------- */
  const secureReq = req => overTls(req, config) || /^https:/i.test(config.publicUrl || "");
  const hostOf = req => String(((config.trustProxy || req.trellisProxied) && req.headers["x-forwarded-host"]) || req.headers.host || "").split(",")[0].trim().toLowerCase();
  const loopback = req => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/.test(hostOf(req));
  function needTransport(req) {
    if (!secureReq(req) && !loopback(req) && !config.saasAllowHttp) throw new HttpError(403, "accounts need https (set TRELLIS_SYNC_PUBLIC_URL behind a TLS proxy)", { code: "https_required" });
  }
  const cookieName = req => (secureReq(req) ? "__Host-trellis-acct" : "trellis-acct");
  const cookie = (req, token, maxAge) => `${cookieName(req)}=${token}; Path=/; HttpOnly; SameSite=Strict${secureReq(req) ? "; Secure" : ""}; Max-Age=${Math.max(0, Math.floor(maxAge))}`;
  const csrfOf = token => U.mac(key, "csrf", token).slice(0, 32);
  /* the app on other origins (TRELLIS_SYNC_SAAS_APP_ORIGINS; see the header): bearer sessions, CORS without credentials */
  const appOrigins = new Set(config.saasAppOrigins || []);
  /** This server's own origins: the public URL's and the request's scheme and host. */
  function ownOrigins(req) {
    const out = new Set([(secureReq(req) ? "https://" : "http://") + hostOf(req)]);
    try { out.add(new URL(publicBase(req)).origin.toLowerCase()); } catch (e) { /* none */ }
    return out;
  }
  const appOriginOf = new WeakMap(); // req → appOrigin(req): asked several times per request
  /** The request's Origin when it is a listed app origin other than this server's own → it, else null. */
  function appOrigin(req) {
    if (!appOrigins.size) return null;
    if (appOriginOf.has(req)) return appOriginOf.get(req);
    const o = String(req.headers.origin || "").trim().toLowerCase();
    const out = o && appOrigins.has(o) && !ownOrigins(req).has(o) ? o : null;
    appOriginOf.set(req, out);
    return out;
  }
  /** The session token a request presents: from a listed app origin only "Authorization: Bearer tas_…", else the cookie. */
  function presented(req) {
    if (appOrigin(req)) { const m = U.SESSION_BEARER_RE.exec(String(req.headers.authorization || "")); return m ? m[1] : null; }
    // only the name this server sets for the request's transport: over https the __Host- cookie, which no other host (a
    // sibling under the same domain, a plain-http page) can set; an unprefixed one there is ignored, wherever it stands
    const name = cookieName(req);
    for (const part of String(req.headers.cookie || "").slice(0, 8192).split(";")) { const m = COOKIE_RE.exec(part); if (m && m[1] === name) return m[2]; }
    return null;
  }
  function sameOrigin(req) {
    const o = req.headers.origin; if (!o) return;
    if (appOrigin(req)) return; // a listed app origin (bearer sessions only, see presented)
    let a, b; try { a = new URL(o).host.toLowerCase(); b = new URL(publicBase(req)).host.toLowerCase(); } catch (e) { a = "x"; b = "y"; }
    if (a !== b && a !== hostOf(req)) throw new HttpError(403, "cross-origin request refused", { code: "csrf" });
  }
  /** A state-changing request: same origin, JSON, and with a session the CSRF header. */
  function checkWrite(req, sess) {
    sameOrigin(req);
    if (!/^application\/json\b/i.test(String(req.headers["content-type"] || ""))) throw new HttpError(415, "send application/json", { code: "csrf" });
    if (sess) {
      const got = Buffer.from(String(req.headers["x-trellis-csrf"] || "").slice(0, 64)), want = Buffer.from(sess.csrf);
      if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new HttpError(403, "missing or wrong CSRF token", { code: "csrf" });
    }
  }
  /** A listed app origin that an e-mail link can open (https, or http on a loopback host; never a native shell's own
   * scheme, which a mail client can't open) → it, else null. Nothing off TRELLIS_SYNC_SAAS_APP_ORIGINS ever passes. */
  const mailOrigin = o => (o && appOrigins.has(o) && /^https?:\/\//.test(o) ? o : null);
  /**
   * The base of links in e-mails: the listed app origin the request came from (appOrigin: an Origin header counts only
   * when it is on the list, so no request can point a link anywhere else); else the public URL; the request's own address
   * only on a loopback host (tests, a laptop).
   */
  function linkBase(req) {
    const o = mailOrigin(appOrigin(req)); if (o) return o;
    if (config.publicUrl) return config.publicUrl;
    if (loopback(req)) return publicBase(req);
    throw new HttpError(503, "this server can't send account e-mails: set TRELLIS_SYNC_PUBLIC_URL", { code: "public_url_required" });
  }
  /** The link base of e-mails sent outside a request (billing): the listed app origin account a last signed in from
   * (account.json linkOrigin, if still listed), else the public URL ("" without one). */
  const linkBaseOf = a => mailOrigin(a && a.linkOrigin) || config.publicUrl || "";
  /** linkBaseOf for a billing payer {kind, ns, ownerId}: the account's, or the organisation owner's. */
  async function mailBaseFor(s) {
    const ns = s && (s.kind === "org" ? await nsOfAccount(s.ownerId).catch(() => null) : s.ns);
    return linkBaseOf(ns ? await loadAccount(ns).catch(() => null) : null);
  }

  /* ---------- e-mail ---------- */
  const outbox = []; // the last mails' metadata (tests, the admin page): never the links
  /** Send a mail without making the request wait (the answer never depends on it: no enumeration by timing). */
  function sendMail(to, subject, text, kind) {
    Promise.resolve(L.mailTo.exceeded("to:" + U.sha256(to))).then(over => {
      if (over) { log("info", "account mail not sent: too many to this address", { kind }); return; }
      outbox.push({ kind, at: iso() }); if (outbox.length > 100) outbox.shift();
      if (!mail) { log("warn", "account mail not sent: no mailer (TRELLIS_SYNC_SMTP_HOST or GOV.UK Notify)", { kind }); return; }
      return mail(to, subject, text, "account-" + kind);
    }).catch(e => log("warn", "account mail failed", { kind, err: String(e && e.message).slice(0, 200) }));
  }
  const brand = () => config.saasName || "Trellis";

  /* ---------- sessions ---------- */
  async function openSession(req, ns, a, amr) {
    await store.pruneKind(ns, "account-session", now() - SESSION_ABS, SESSIONS_MAX - 1);
    const token = U.signToken(key, "tas_"); const t = now();
    const { entry } = await store.createSecret(ns, "account-session", { secret: token, label: clean(req.headers["user-agent"], 100) || "browser", extra: { accountId: a.id, exp: t + SESSION_ABS, seen: t, ip: coarseIp(clientIp(req)), amr: [amr] } });
    // where e-mails sent later (billing) link to: the listed web app origin of this sign-in, none for this server's own
    const lo = mailOrigin(appOrigin(req));
    if ((a.linkOrigin || null) !== lo) await editAccount(ns, x => { if (lo) x.linkOrigin = lo; else delete x.linkOrigin; }).catch(() => {});
    return { token, entry };
  }
  /** The session a request presents, if live → {ns, account, entry, token, csrf} | null. */
  const current = req => sessionOf(presented(req));
  /** The live session of a tas_ token held on this node → {ns, account, entry, token, csrf} | null (expired ones are dropped). */
  async function sessionOf(token) {
    if (!token || !U.checkToken(key, token, "tas_")) return null;
    const e = await store.lookupSecret(token);
    if (!e || e.kind !== "account-session") return null;
    const t = now();
    if (!(e.exp > t) || t - (e.seen || 0) > SESSION_IDLE) { await store.revokeSecret(e.ns, "account-session", e.id).catch(() => {}); return null; }
    const a = await loadAccount(e.ns);
    if (!a || a.id !== e.accountId) return null;
    if (t - (e.seen || 0) > SEEN_FLUSH) store.updateSecret(e.ns, "account-session", e.id, { seen: t }).catch(() => {});
    const c = requestContext.getStore(); if (c) c.actor = "account:" + a.id;
    return { ns: e.ns, account: a, entry: e, token, csrf: csrfOf(token) };
  }
  /** Answer with a new session: a cookie, or for a listed app origin the token in the body ("session"; no cookie). */
  function sendSession(req, res, send, status, out, s) {
    const bearer = !!appOrigin(req);
    return send(res, status, Object.assign({ csrf: csrfOf(s.token), expiresAt: iso(s.entry.exp), sessionId: U.sessionId(s.token) }, bearer ? { session: s.token } : {}, out),
      Object.assign({ "Cache-Control": "no-store" }, bearer ? {} : { "Set-Cookie": cookie(req, s.token, (s.entry.exp - now()) / 1000) }));
  }
  /** Confirm a sensitive change with the passphrase (b.passphrase) → throws 401 / 429. */
  async function stepUp(sess, b) {
    if (sess.remote) return remoteStepUp(sess, b);
    const k = "acct:" + sess.account.id;
    const t = await takeAttempt([[L.stepUp, k]]);
    if (t.over) throw new HttpError(429, "too many wrong passphrases; try again later", { code: "locked" });
    try {
      if (!await U.checkPassphrase(String(b.passphrase || "").slice(0, U.PW_MAX), sess.account.pw)) { await t.fail(); audit("account.stepup", { result: "fail", target: "account:" + sess.account.id }); throw new HttpError(401, "wrong passphrase", { code: "bad_passphrase" }); }
    } finally { t.ok(); }
  }
  const tooMany = (res, send, lm, k, code = "rate_limited") => send(res, 429, { error: "too many attempts; try again later", code }, { "Retry-After": String(Math.max(1, Math.ceil(lm.retryAfterMs(k) / 1000))) });

  /* ---------- the account's public view ---------- */
  async function view(sess) {
    const a = sess.account;
    const sessions = (await store.listSecrets(sess.ns, "account-session")).length;
    return { id: a.id, email: a.email, createdAt: a.createdAt, verifiedAt: a.verifiedAt, plan: a.plan || "free", limits: limitsFor(await acctSubject(a)),
      passkeys: a.passkeys.map(pk => ({ id: pk.id, name: pk.name, createdAt: pk.createdAt, lastUsedAt: pk.lastUsedAt || null })), sessions,
      orgs: Object.entries(a.orgs).map(([id, role]) => ({ id, role })), deletion: a.deletion ? { requestedAt: a.deletion.requestedAt, purgeAt: a.deletion.purgeAt } : null };
  }

  /* ---------- passkeys (src/webauthn.js), with stateless signed challenges ---------- */
  /**
   * The origin passkeys are pinned to: TRELLIS_SYNC_PUBLIC_URL's. Without one only a loopback request's own (development on
   * this machine); never a Host or X-Forwarded-Host a request names, which a page on another host or port could choose.
   * null: passkeys are not set up on this server (the ceremonies answer 409 passkeys_unconfigured).
   */
  function pinnedOrigin(req) {
    if (config.publicUrl) { try { return new URL(config.publicUrl).origin.toLowerCase(); } catch (e) { return null; } }
    return loopback(req) ? (secureReq(req) ? "https://" : "http://") + hostOf(req) : null;
  }
  const unpinned = () => new HttpError(409, "passkeys need this server's public address: set TRELLIS_SYNC_PUBLIC_URL (or TRELLIS_SYNC_SAAS_RP_ID and TRELLIS_SYNC_SAAS_ORIGIN)", { code: "passkeys_unconfigured" });
  /** The relying-party id: TRELLIS_SYNC_SAAS_RP_ID, else the pinned origin's host name. */
  const rpIdOf = req => { if (config.saasRpId) return config.saasRpId; const o = pinnedOrigin(req); if (!o) throw unpinned(); return new URL(o).hostname; };
  /**
   * The origins a passkey ceremony may come from: TRELLIS_SYNC_SAAS_ORIGIN when set; else the pinned origin and the listed
   * app origins that the relying-party id covers (https, or http on a loopback host; host = the id or below it). A native
   * shell's own scheme is never one: WebAuthn ties a passkey to a web origin under the relying-party id.
   */
  function originsOf(req) {
    if (config.saasOrigins && config.saasOrigins.length) return config.saasOrigins;
    const pin = pinnedOrigin(req); if (!pin) throw unpinned();
    const out = new Set([pin]); const rp = rpIdOf(req);
    for (const o of appOrigins) { let u; try { u = new URL(o); } catch (e) { continue; } if ((u.protocol === "https:" || u.protocol === "http:") && (u.hostname === rp || u.hostname.endsWith("." + rp))) out.add(o); }
    return [...out];
  }
  /** Whether passkeys can work for this request's page: always on this server's origin; a listed app origin only when covered. */
  const passkeysHere = req => { const o = appOrigin(req); if (!o) return true; try { return originsOf(req).includes(o); } catch (e) { return false; } };
  /**
   * A challenge: rand ‖ expiry ‖ HMAC(purpose, bind[, node]) ‖ node: any node with the SaaS key checks it; in a cluster it
   * also names the node that issued it (bound by the HMAC), which remembers it once used (see the header).
   */
  function newChallenge(purpose, bind) {
    const r = crypto.randomBytes(16), exp = Buffer.alloc(8); exp.writeBigUInt64BE(BigInt(now() + CHALLENGE_TTL));
    const tag = crypto.createHmac("sha256", key).update(Buffer.concat([r, exp, Buffer.from("|" + purpose + "|" + bind + (nodeId ? "|" + nodeId : ""))])).digest().subarray(0, 16);
    return Buffer.concat([r, exp, tag, Buffer.from(nodeId, "utf8")]).toString("base64url");
  }
  const usedChallenges = new Map();
  /**
   * A challenge string checked for purpose / bind: ours (HMAC), well formed and not expired → {ch, exp, node} (node: the
   * issuing node's id, "" outside a cluster), else null. Says nothing about whether it was used (spendChallenge).
   */
  function parseChallenge(ch, purpose, bind) {
    if (typeof ch !== "string" || !/^[A-Za-z0-9_-]{54,96}$/.test(ch)) return null;
    const b = Buffer.from(ch, "base64url"); if (b.length < 40 || b.length > 72) return null;
    const node = b.subarray(40).toString("utf8");
    if (node && !/^[a-z0-9][a-z0-9-]{0,31}$/.test(node)) return null;
    const want = crypto.createHmac("sha256", key).update(Buffer.concat([b.subarray(0, 24), Buffer.from("|" + purpose + "|" + bind + (node ? "|" + node : ""))])).digest().subarray(0, 16);
    if (!crypto.timingSafeEqual(want, b.subarray(24, 40))) return null;
    const exp = Number(b.readBigUInt64BE(16));
    return exp > now() ? { ch, exp, node } : null;
  }
  /** Remember a challenge as used on this node → false when it was used already. */
  function spendChallenge(ch, exp) {
    const t = now();
    if (usedChallenges.has(ch)) return false;
    for (const [k, v] of usedChallenges) if (v <= t) usedChallenges.delete(k);
    if (usedChallenges.size > 10000) usedChallenges.delete(usedChallenges.keys().next().value);
    usedChallenges.set(ch, exp);
    return true;
  }
  /**
   * The challenge inside a credential's clientDataJSON, when it is ours, live, unused and for purpose / bind → it, else null.
   * One another node issued is spent there (peer call saas-challenge); when that node can't be asked the answer is null.
   */
  async function takeChallenge(cred, purpose, bind) {
    let cd = null;
    try { cd = safeJsonParse(Buffer.from(String(cred && cred.response && cred.response.clientDataJSON || "").slice(0, 4096), "base64url").toString("utf8"), { maxDepth: 4 }); } catch (e) { cd = null; }
    const c = parseChallenge(cd && cd.challenge, purpose, bind);
    if (!c) return null;
    if (c.node === nodeId) return spendChallenge(c.ch, c.exp) ? c.ch : null;
    if (!peer) return null;
    try { const r = await peer.call(c.node, "saas-challenge", { ch: c.ch, purpose, bind }); return r.status === 200 && r.json && r.json.ok === true ? c.ch : null; }
    catch (e) { log("warn", "passkey challenge refused: its node can't be asked", { node: c.node }); return null; }
  }
  const requireUv = () => config.saasPasskeyUv !== "preferred";
  /** The hosted-service abuse controls (src/edge-abuse.js, TRELLIS_SYNC_ABUSE=1): true when they refused and answered. */
  const refused = async (kind, req, res, send, ctx) => {
    if (!abuse) return false;
    const v = await abuse.decide(kind, Object.assign({ ip: clientIp(req), pow: String(req.headers["x-trellis-pow"] || "").slice(0, 400) || undefined }, ctx));
    if (v.action === "allow") return false;
    abuse.respond(res, send, v); return true;
  };
  const reportAbuse = (kind, req, ctx) => { if (abuse) abuse.report(kind, Object.assign({ ip: clientIp(req) }, ctx)); };

  /* ---------- sign-up and verification ---------- */
  async function signup(req, res, b, send) {
    if (config.saasSignup === false) throw new HttpError(403, "sign-up is closed on this server", { code: "signup_closed" });
    const ip = ipKey(clientIp(req));
    if (await L.signupIp.exceeded(ip)) return tooMany(res, send, L.signupIp, ip);
    const email = U.parseEmail(b.email);
    if (!email) throw new HttpError(400, "enter a valid e-mail address", { code: "bad_email" });
    if (await refused("signup", req, res, send, { email })) return;
    const bad = U.passphraseProblem(b.passphrase); if (bad) throw new HttpError(400, bad, { code: "weak_passphrase" });
    const base = linkBase(req);
    const pw = await U.hashPassphrase(b.passphrase);
    const had = await findByEmail(email);
    if (had) {
      sendMail(email, `${brand()}: someone tried to sign up with your address`, `Someone (maybe you) tried to create a ${brand()} account with this address, which already has one.\n\nSign in at ${base}/ or reset your passphrase there if you forgot it. If it wasn't you, you can ignore this message.\n`, "exists");
      audit("account.signup", { result: "fail", reason: "exists", target: "account:" + had.accountId });
    } else {
      let ns; do { ns = crypto.randomBytes(32).toString("hex"); } while (nsSet.has(ns) || fs.existsSync(path.join(config.dataDir, ns)));
      const token = U.signToken(key, "tav_");
      await store.createSecret(ns, "account-signup", { secret: token, extra: { email, pw, expiresAt: now() + SIGNUP_TTL } });
      sendMail(email, `${brand()}: confirm your e-mail address`, `Welcome to ${brand()}.\n\nConfirm your address and finish creating your account (the link works once, for 48 hours):\n\n${base}/#trellis-verify=${token}\n\nYou'll be asked for the passphrase you chose. If you didn't sign up, ignore this message: no account is made.\n`, "verify");
      audit("account.signup", { result: "ok", step: "requested" });
    }
    return send(res, 202, { ok: true, next: "verify", message: "If the address can be used, we sent a link to it. Open it to finish." }, { "Cache-Control": "no-store" });
  }
  const emailLocks = new Map();
  async function verify(req, res, b, send) {
    const ip = ipKey(clientIp(req));
    if (authFails && authFails.over(ip)) return tooMany(res, send, authFails, ip, "throttled");
    const token = String(b.token || "");
    const e = U.checkToken(key, token, "tav_") ? await store.lookupSecret(token) : null;
    if (!e || e.kind !== "account-signup" || !(e.expiresAt > now())) { if (authFails) authFails.hit(ip); throw new HttpError(410, "this link has expired or was used; sign up again", { code: "link_expired" }); }
    if (!await U.checkPassphrase(String(b.passphrase || "").slice(0, U.PW_MAX), e.pw)) { if (authFails) authFails.hit(ip); throw new HttpError(401, "that is not the passphrase you chose when you signed up", { code: "bad_passphrase" }); }
    const ek = U.emailKey(e.email);
    const prev = emailLocks.get(ek) || Promise.resolve();
    const run = prev.then(async () => {
      if (await findByEmail(e.email)) { await store.revokeSecret(e.ns, "account-signup"); throw new HttpError(409, "this address already has an account: sign in", { code: "exists" }); }
      const ns = e.ns; const t = now();
      const a = { v: 1, id: rid(), email: e.email, createdAt: iso(t), verifiedAt: iso(t), plan: "free", pw: e.pw, pwChangedAt: iso(t), passkeys: [], webauthnUser: null, orgs: {}, deletion: null };
      await atomicWrite(acctFile(ns), JSON.stringify(a));
      await store.createSecret(ns, "saas-library", { extra: { accountId: a.id } });
      await store.createSecret(ns, "account-email", { secret: ek, extra: { accountId: a.id } });
      await store.revokeSecret(ns, "account-signup");
      return { ns, a };
    });
    const tail = run.catch(() => {}); emailLocks.set(ek, tail); tail.then(() => { if (emailLocks.get(ek) === tail) emailLocks.delete(ek); });
    const { ns, a } = await run;
    audit("account.create", { target: "account:" + a.id, actor: "account:" + a.id });
    emit("account.created", { id: a.id, plan: a.plan });
    const s = await openSession(req, ns, a, "pwd");
    return sendSession(req, res, send, 201, { account: await view({ ns, account: a }) }, s);
  }

  /* ---------- sign-in ---------- */
  async function signin(req, res, b, send) {
    const ip = ipKey(clientIp(req));
    const email = U.parseEmail(b.email) || "";
    const ek = "e:" + U.sha256(email || String(b.email || "").slice(0, 300));
    // the attempt is counted as pending before anything is awaited (src/attempts.js): passphrase checks in flight together
    // cannot all pass the address's and the e-mail's limits
    const t = await takeAttempt([[L.signinIp, ip], [authFails, ip], [L.signinEmail, ek]]);
    if (t.over) { const [lm, k] = t.over; return tooMany(res, send, lm, k, lm === L.signinEmail ? "locked" : "throttled"); }
    let hit, a;
    try {
      if (await refused("signin", req, res, send, { email })) return;
      hit = email ? await findByEmail(email) : null;
      a = hit ? await loadAccount(hit.ns) : null;
      const ok = await U.checkPassphrase(String(b.passphrase || "").slice(0, U.PW_MAX), a && a.pw);
      if (!a || !ok) {
        await t.fail(); reportAbuse("signin", req, { email, outcome: "fail" });
        audit("account.signin", { result: "fail", reason: "credentials", target: a ? "account:" + a.id : "unknown" });
        throw new HttpError(401, "wrong e-mail address or passphrase", { code: "bad_login" });
      }
    } finally { t.ok(); }
    reportAbuse("signin", req, { email, outcome: "ok" });
    const s = await openSession(req, hit.ns, a, "pwd");
    audit("account.signin", { target: "account:" + a.id, actor: "account:" + a.id, how: "passphrase" });
    return sendSession(req, res, send, 200, { account: await view({ ns: hit.ns, account: a }) }, s);
  }
  async function passkeySignin(req, res, b, send) {
    const ip = ipKey(clientIp(req));
    const t = await takeAttempt([[L.signinIp, ip], [authFails, ip]]); // pending before the awaits below (src/attempts.js)
    if (t.over) return tooMany(res, send, t.over[0], ip, "throttled");
    try { return await passkeySignin1(req, res, b, send, ip, t); } finally { t.ok(); }
  }
  async function passkeySignin1(req, res, b, send, ip, t) {
    const cred = b.credential && typeof b.credential === "object" ? b.credential : {};
    const fail = async reason => { await t.fail(); audit("account.signin", { result: "fail", how: "passkey", reason }); return new HttpError(401, "that passkey could not sign you in", { code: "bad_passkey" }); };
    const ch = await takeChallenge(cred, "get", "");
    if (!ch) throw await fail("challenge");
    const handle = String(cred.response && cred.response.userHandle || "");
    const e = /^[A-Za-z0-9_-]{22}$/.test(handle) ? await store.lookupSecret("tpu_" + handle) : null;
    if (!e || e.kind !== "account-passkey") throw await fail("unknown_user");
    const out = await editAccount(e.ns, a => {
      const pk = a.passkeys.find(x => x.id === cred.id);
      if (!pk || a.webauthnUser !== handle) return { ok: false };
      const r = cred.response || {};
      try {
        const v = WA.verifyAssertion({ authenticatorData: r.authenticatorData, clientDataJSON: r.clientDataJSON, signature: r.signature, challenge: ch, origins: originsOf(req), rpId: rpIdOf(req), requireUv: requireUv(), credential: pk });
        pk.signCount = v.signCount; pk.lastUsedAt = iso(); return { ok: true, a: Object.assign({}, a) };
      } catch (err) { return { ok: false, reason: err.code || "error" }; }
    });
    if (!out.ok) throw await fail(out.reason || "credential");
    const s = await openSession(req, e.ns, out.a, "passkey");
    audit("account.signin", { target: "account:" + out.a.id, actor: "account:" + out.a.id, how: "passkey" });
    return sendSession(req, res, send, 200, { account: await view({ ns: e.ns, account: await loadAccount(e.ns) }) }, s);
  }

  /* ---------- passphrase reset ---------- */
  async function resetRequest(req, res, b, send) {
    const ip = ipKey(clientIp(req));
    if (await L.resetIp.exceeded(ip)) return tooMany(res, send, L.resetIp, ip);
    const email = U.parseEmail(b.email);
    if (!email) throw new HttpError(400, "enter a valid e-mail address", { code: "bad_email" });
    if (await refused("reset", req, res, send, { email })) return;
    const base = linkBase(req);
    // the lookup, the link and the mail run after the answer: its timing is the same whether the address has an account or not
    setImmediate(() => resetMail(email, base).catch(e => log("warn", "passphrase reset request failed", { err: String(e && e.message).slice(0, 200) })));
    return send(res, 202, { ok: true, message: "If the address has an account, we sent a link to it." }, { "Cache-Control": "no-store" });
  }
  /** The reset link to an account's address, or a note to an address without one (resetRequest, after its answer). */
  async function resetMail(email, base) {
    const hit = await findByEmail(email);
    if (!hit) return sendMail(email, `${brand()}: passphrase reset`, `Someone (maybe you) asked to reset a ${brand()} passphrase for this address, but it has no account. You can sign up at ${base}/.\n`, "reset-unknown");
    await store.revokeSecret(hit.ns, "account-reset");
    const token = U.signToken(key, "tar_");
    await store.createSecret(hit.ns, "account-reset", { secret: token, extra: { accountId: hit.accountId, expiresAt: now() + RESET_TTL } });
    sendMail(email, `${brand()}: reset your passphrase`, `Someone (maybe you) asked to reset the passphrase of your ${brand()} account.\n\nChoose a new one here (the link works once, for one hour):\n\n${base}/#trellis-reset=${token}\n\nIf it wasn't you, ignore this message: your passphrase stays as it is.\n`, "reset");
    audit("account.reset-request", { target: "account:" + hit.accountId });
  }
  async function reset(req, res, b, send) {
    const ip = ipKey(clientIp(req));
    if (authFails && authFails.over(ip)) return tooMany(res, send, authFails, ip, "throttled");
    const token = String(b.token || "");
    const e = U.checkToken(key, token, "tar_") ? await store.lookupSecret(token) : null;
    if (!e || e.kind !== "account-reset" || !(e.expiresAt > now())) { if (authFails) authFails.hit(ip); throw new HttpError(410, "this link has expired or was used; ask for a new one", { code: "link_expired" }); }
    const bad = U.passphraseProblem(b.passphrase); if (bad) throw new HttpError(400, bad, { code: "weak_passphrase" });
    const pw = await U.hashPassphrase(b.passphrase);
    const a = await editAccount(e.ns, x => { if (x.id !== e.accountId) throw new HttpError(410, "this link has expired", { code: "link_expired" }); x.pw = pw; x.pwChangedAt = iso(); });
    await store.revokeSecret(e.ns, "account-reset");
    await store.revokeSecret(e.ns, "account-session"); // every session ends: whoever knew the old passphrase is signed out
    audit("account.reset", { target: "account:" + a.id, actor: "account:" + a.id });
    sendMail(a.email, `${brand()}: your passphrase was changed`, `The passphrase of your ${brand()} account was just reset, and every browser was signed out. If this wasn't you, reset it again at once and tell the operator of this service.\n`, "changed");
    const s = await openSession(req, e.ns, a, "pwd");
    return sendSession(req, res, send, 200, { account: await view({ ns: e.ns, account: a }) }, s);
  }

  /* ---------- deletion (GDPR erasure, with a grace period) ---------- */
  /** Schedule ns's deletion: the library leaves nsSet (devices, tokens and jobs stop), sessions but the asking one end. */
  async function scheduleDelete(ns, { by = "account", keepSession = null } = {}) {
    const a0 = await loadAccount(ns); if (!a0) throw new HttpError(404, "no such account");
    const owned = await orgs.ownedBy(a0);
    if (owned.length) throw new HttpError(409, "you own organisations: transfer them to another member or delete them first", { code: "owns_orgs", orgs: owned });
    const t = now(); const purgeAt = t + graceMs;
    const a = await editAccount(ns, x => { x.deletion = { requestedAt: iso(t), purgeAt: iso(purgeAt), by }; });
    const anchor = store.secretsOf(ns, "saas-library")[0];
    if (anchor) await store.updateSecret(ns, "saas-library", anchor[1].id, { pendingDelete: purgeAt });
    else leaveLib(ns);
    if (w10d && w10d.endNs) w10d.endNs(ns);
    for (const s of await store.listSecrets(ns, "account-session")) if (s.id !== keepSession) await store.revokeSecret(ns, "account-session", s.id);
    audit("account.delete-requested", { target: "account:" + a.id, purgeAt: iso(purgeAt), by });
    emit("account.delete-requested", { id: a.id, purgeAt: iso(purgeAt) });
    sendMail(a.email, `${brand()}: your account will be deleted`, `Your ${brand()} account and everything in it (your library, attachments, devices and the shared spaces it created) will be deleted for good on ${iso(purgeAt).slice(0, 10)}. Until then you can sign in and cancel. Your devices have stopped syncing.\n`, "delete");
    return a;
  }
  async function cancelDelete(ns) {
    const a = await editAccount(ns, x => { x.deletion = null; });
    const anchor = store.secretsOf(ns, "saas-library")[0];
    if (anchor) await store.updateSecret(ns, "saas-library", anchor[1].id, { pendingDelete: null }); else joinLib(ns);
    audit("account.delete-cancelled", { target: "account:" + a.id });
    emit("account.delete-cancelled", { id: a.id }); // billing resumes a subscription the request had set to end
    return a;
  }
  /** Delete ns for good now (data, secrets, attachments and blobs, the spaces it created, index entries). */
  async function purge(ns, reason = "grace-ended") {
    const a = await loadAccount(ns);
    if (a) await runBeforeDelete("account", { id: a.id, ns });
    if (a) for (const id of Object.keys(a.orgs)) await orgs.dropMember(id, a, { purge: true }).catch(e => log("warn", "org cleanup failed", { err: String(e.message) }));
    const r = await G.purgeLibrary({ store, config, ns, spaces, quota, service, w10d, live, leave: leaveLib });
    audit("account.purge", { target: a ? "account:" + a.id : "library:" + ns.slice(0, 12), reason, secrets: r.secrets, spaces: r.spaces, actor: "server" });
    if (a) emit("account.deleted", { id: a.id });
    return r;
  }
  /** Background work: purge accounts past their grace period, drop expired sign-up / reset / session entries. */
  async function sweep(t = now()) {
    if (ha && ha.role && ha.role() !== "primary") return { purged: 0 };
    await ready; const all = await store.loadSecrets(); let purged = 0;
    const due = Object.values(all).filter(e => e && e.kind === "saas-library" && e.pendingDelete && e.pendingDelete <= t).map(e => e.ns);
    for (const ns of due) { if (config.nsActive && !config.nsActive(ns)) continue; try { await purge(ns); purged++; } catch (e) { log("error", "account purge failed", { err: String(e && e.message) }); } }
    await store.revokeWhere(e => !!e && ((e.kind === "account-signup" || e.kind === "account-reset") && !(e.expiresAt > t) || e.kind === "account-session" && !(e.exp > t && t - (e.seen || 0) <= SESSION_IDLE)));
    await orgs.sweep(t);
    return { purged };
  }
  let timer = null;
  const start = () => { if (!timer) { timer = setInterval(() => { sweep().catch(e => log("error", "account sweep failed", { err: String(e && e.message) })); }, config.saasSweepMs || HOUR); if (timer.unref) timer.unref(); } };
  const stop = () => { if (timer) clearInterval(timer); timer = null; };

  /* ---------- organisations (src/account-orgs.js) ---------- */
  const orgs = createOrgs({ store, config, clock, audit, logger, spaces, key, editAccount: anyEditAccount, findByEmail, limitsFor, sendMail, brand, linkBase, emit, lim, refused, beforeDelete: runBeforeDelete, remote: remoteOrg });
  orgs.setStepUp(stepUp);

  /* ---------- devices of an account (src/devices.js) ---------- */
  async function deviceRoute(req, res, part, M, sess, body, send) {
    const ns = sess.ns;
    if (part.length === 1 && M === "GET") {
      const { live: list } = await devices.entries(ns);
      return send(res, 200, { devices: list.map(e => ({ id: e.id, name: e.label || "", platform: e.platform || "", how: e.how || "", createdAt: e.createdAt, lastSeenAt: e.lastSeenAt || null })) }, { "Cache-Control": "no-store" });
    }
    if (part.length === 1 && M === "POST") {
      if (sess.account.deletion) throw new HttpError(409, "this account is being deleted; cancel that first", { code: "deleting" });
      const b = await body(4096);
      // the app names the account it showed the person (b.account, from GET /me): a session that is now another account's
      // (signed out and in elsewhere meanwhile) does not take this device
      if (b.account !== undefined && b.account !== sess.account.id) throw new HttpError(409, "this browser is now signed in to another account; reload the page and check which account you use", { code: "account_changed" });
      const { live: list } = await devices.entries(ns);
      const max = limitsFor(await acctSubject(sess.account)).maxDevices;
      if (max && list.length >= max) throw new HttpError(409, `this plan allows ${max} devices; remove one first`, { code: "devices_max" });
      // the plan's limit is checked again inside the registration's lock (src/devices.js register): concurrent ones count each other
      const out = await devices.register(ns, { id: b.id, credential: b.credential, name: b.name, platform: b.platform, how: "account", byName: "your account" },
        { max, maxError: n => new HttpError(409, `this plan allows ${n} devices; remove one first`, { code: "devices_max" }) });
      return send(res, out.created ? 201 : 200, { ok: true, device: { id: out.entry.id, name: out.entry.label || "" } }, { "Cache-Control": "no-store" });
    }
    if (part.length === 2 && M === "DELETE") {
      if (!ID_RE.test(part[1])) throw new HttpError(404, "no such device");
      await body(1024);
      const n = await devices.removeFor(ns, part[1], { byName: "your account" });
      if (n < 0) throw new HttpError(404, "no such device");
      return send(res, 200, { ok: true });
    }
    throw new HttpError(405, "method not allowed");
  }

  /* ---------- a cluster: sessions, accounts and organisations on other nodes (see the header) ---------- */
  const ROLE_OK = r => typeof r === "string" && orgs.ROLES.includes(r);
  /** The fields of an account another node may read for the organisation code: never the passphrase hash or passkeys. */
  const peerView = a => ({ id: a.id, email: a.email, plan: a.plan || "free", orgs: Object.assign({}, a.orgs), deletion: a.deletion ? { requestedAt: a.deletion.requestedAt, purgeAt: a.deletion.purgeAt } : null });
  /** Throw a peer's error answer as this request's (its status and code; 503 when the other node failed). */
  const peerFail = r => { throw new HttpError(r.status >= 400 && r.status < 500 ? r.status : 503, (r.json && r.json.error) || "the node holding this account did not answer", { code: (r.json && r.json.code) || "node_down" }); };
  /**
   * The session of a request whose tas_ cookie this node does not hold (an organisation's node): its node is found in the
   * cluster's secret index and checks it (saas-session) → a session marked {remote: node} (no passphrase hash), or null.
   */
  async function remoteSession(req) {
    const token = presented(req);
    if (!peer || !token || !U.checkToken(key, token, "tas_")) return null;
    const node = await peer.locate(token).catch(() => null);
    if (!node || node === nodeId) return null;
    const r = await peer.call(node, "saas-session", { token });
    if (r.status !== 200 || !r.json || !r.json.account) return null;
    const j = r.json, a = j.account;
    if (!NS_RE.test(String(j.ns)) || !ID_RE.test(String(a.id)) || !U.parseEmail(a.email) || !j.entry || typeof j.entry.id !== "string") return null;
    const c = requestContext.getStore(); if (c) c.actor = "account:" + a.id;
    return { ns: j.ns, account: { v: 1, id: a.id, email: U.parseEmail(a.email), plan: String(a.plan || "free"), orgs: a.orgs && typeof a.orgs === "object" ? a.orgs : {}, passkeys: [], deletion: a.deletion || null }, entry: { id: j.entry.id, exp: Number(j.entry.exp) || 0 }, token, csrf: csrfOf(token), remote: node };
  }
  /**
   * The hosted account behind a request's live session (the cookie on this server's own origin, or from a listed app
   * origin its bearer: presented(); in a cluster checked by the session's own node) → {ns, accountId} | null, never throws.
   * src/app.js asks it on POST /v1/join, so a member token made there is tied to the account's library (tag lib).
   */
  /** The public id of the session the request's cookie (or app bearer) holds → string | null (src/transport-sec.js). */
  const sessionIdOf = req => { const t = presented(req); return t ? U.sessionId(t) : null; };
  async function sessionOfRequest(req) {
    // a request naming its session (X-Trellis-Session) uses the cookie only when it is that session: an answer is then
    // signed for it, and a swapped cookie is not used at all
    const named = req.headers["x-trellis-session"];
    if (named && named !== sessionIdOf(req)) return null;
    try { await ready; const s = (await current(req)) || await remoteSession(req); return s && !s.account.deletion ? { ns: s.ns, accountId: s.account.id } : null; } catch (e) { return null; }
  }
  /** stepUp() for a session held by another node: that node checks the passphrase under its own limit (saas-stepup). */
  async function remoteStepUp(sess, b) {
    const r = await peer.call(sess.remote, "saas-stepup", { ns: sess.ns, accountId: sess.account.id, passphrase: String(b.passphrase || "").slice(0, U.PW_MAX) });
    if (r.status !== 200 || !r.json || r.json.ok !== true) peerFail(r);
  }
  /** Whether ns's account.json is on this node (outside a cluster: always answered by loadAccount alone). */
  const accountHere = ns => fs.existsSync(acctFile(ns));
  /** The node holding account library ns, for the organisation code → node id; 404 when no node holds it. */
  async function accountNode(ns) {
    const node = await peer.nodeOf(ns);
    if (!node || node === nodeId) throw new HttpError(404, "no such account");
    return node;
  }
  /**
   * editAccount for the organisation code. On this node: editAccount. Elsewhere (a cluster): fn runs on a copy of the holder's
   * view and only the change to its organisation roles is sent back (saas-account op orgs, applied under the holder's lock,
   * refused there when the account id changed). → fn's answer, or the edited copy.
   */
  async function anyEditAccount(ns, fn) {
    if (!peer || !NS_RE.test(String(ns)) || accountHere(ns)) return editAccount(ns, fn);
    const node = await accountNode(ns);
    const g = await peer.call(node, "saas-account", { op: "get", ns });
    if (g.status !== 200 || !g.json) peerFail(g);
    const a = Object.assign({ v: 1, passkeys: [] }, g.json, { orgs: Object.assign({}, g.json.orgs) });
    const before = Object.assign({}, a.orgs);
    const out = await fn(a);
    const set = {}, del = [];
    for (const [id, role] of Object.entries(a.orgs || {})) if (before[id] !== role) set[id] = role;
    for (const id of Object.keys(before)) if (!a.orgs || !Object.prototype.hasOwnProperty.call(a.orgs, id)) del.push(id);
    if (Object.keys(set).length || del.length) { const r = await peer.call(node, "saas-account", { op: "orgs", ns, accountId: g.json.id, set, del }); if (r.status !== 200) peerFail(r); }
    return out === undefined ? a : out;
  }
  /** Ask an organisation's own node (found by "tor_" + id in the secret index) for op → its answer, null (404), or undefined
   * when the organisation is not elsewhere (this node, or no cluster). Other failures throw 503. */
  async function remoteOrg(id, op, args) {
    if (!peer || !ID_RE.test(String(id))) return undefined;
    const node = await peer.locate("tor_" + id).catch(() => null);
    if (!node || node === nodeId) return undefined;
    const r = await peer.call(node, "saas-org", Object.assign({}, args, { op, id }));
    if (r.status === 404) return null;
    if (r.status !== 200) peerFail(r);
    return r.json;
  }
  /** Register this node's answers to the other nodes' calls (see the header) and count limits cluster-wide (src/app.js). */
  function attachPeer(p) {
    peer = p || null; if (!peer) return;
    peer.on("saas-session", async b => {
      const s = await sessionOf(typeof b.token === "string" ? b.token.slice(0, 120) : "");
      if (!s) throw new HttpError(404, "no such session", { code: "signed_out" });
      return { ns: s.ns, account: peerView(s.account), entry: { id: s.entry.id, exp: s.entry.exp } };
    });
    peer.on("saas-stepup", async b => {
      const a = NS_RE.test(String(b.ns)) ? await loadAccount(b.ns) : null;
      if (!a || a.id !== b.accountId) throw new HttpError(404, "no such account");
      await stepUp({ account: a }, { passphrase: b.passphrase });
      return { ok: true };
    });
    peer.on("saas-account", async b => {
      if (!NS_RE.test(String(b.ns)) || !accountHere(b.ns)) throw new HttpError(404, "no such account");
      if (b.op === "get") { const a = await loadAccount(b.ns); if (!a) throw new HttpError(404, "no such account"); return peerView(a); }
      if (b.op !== "orgs") throw new HttpError(400, "unknown op");
      const set = b.set && typeof b.set === "object" ? b.set : {}; const del = Array.isArray(b.del) ? b.del : [];
      if (Object.keys(set).length + del.length > 100 || !Object.entries(set).every(([id, r]) => ID_RE.test(id) && ROLE_OK(r)) || !del.every(id => ID_RE.test(String(id)))) throw new HttpError(400, "bad organisation roles");
      const a = await editAccount(b.ns, x => { if (x.id !== b.accountId) throw new HttpError(409, "the account changed", { code: "account_changed" }); Object.assign(x.orgs, set); for (const id of del) delete x.orgs[id]; });
      return peerView(a);
    });
    peer.on("saas-org", b => orgs.peerOp(b));
    peer.on("saas-challenge", async b => {
      const c = parseChallenge(b.ch, String(b.purpose || ""), String(b.bind || ""));
      return { ok: !!c && c.node === nodeId && spendChallenge(c.ch, c.exp) };
    });
  }

  /* ---------- routes ---------- */
  /** /account/api/… → handled (true) or not ours (false). io: {readJson, send}. */
  async function route(req, res, url, { readJson, send }) {
    const p = url.pathname.replace(/\/+$/, "") || "/";
    if (p !== "/account/api" && !p.startsWith("/account/api/")) return false;
    await ready;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Origin");
    const xo = appOrigin(req);
    if (xo) { res.setHeader("Access-Control-Allow-Origin", xo); res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Retry-After"); } // never Allow-Credentials
    if (req.method === "OPTIONS") return send(res, 204, null, xo ? { "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Trellis-CSRF, X-Trellis-Pow", "Access-Control-Max-Age": "600" } : {}), true;
    const M = req.method; const part = p.split("/").slice(3);
    if (part.join("/").length > 300 || part.length > 6) throw new HttpError(404, "not found");
    const pub = async (limit = 8192) => { needTransport(req); checkWrite(req, null); return readJson(req, limit); };
    // ---- public ----
    if (part[0] === "info" && part.length === 1) return send(res, 200, Object.assign(health(), xo ? { bearer: true, passkeys: passkeysHere(req) } : {})), true;
    if (M === "POST" && part.length === 1 && part[0] === "signup") return await signup(req, res, await pub(), send), true;
    if (M === "POST" && part.length === 1 && part[0] === "verify") return await verify(req, res, await pub(), send), true;
    if (M === "POST" && part.length === 1 && part[0] === "signin") return await signin(req, res, await pub(), send), true;
    if (M === "POST" && part[0] === "signin" && part[1] === "passkey" && part.length === 3 && part[2] === "options") {
      await pub(1024);
      if (!passkeysHere(req)) throw new HttpError(403, "passkeys can't be used from this app's address", { code: "passkeys_origin" });
      return send(res, 200, { publicKey: { challenge: newChallenge("get", ""), rpId: rpIdOf(req), timeout: 120000, userVerification: config.saasPasskeyUv || "required", allowCredentials: [] } }), true;
    }
    if (M === "POST" && part[0] === "signin" && part[1] === "passkey" && part.length === 2) return await passkeySignin(req, res, await pub(16384), send), true;
    if (M === "POST" && part.length === 1 && part[0] === "reset-request") return await resetRequest(req, res, await pub(), send), true;
    if (M === "POST" && part.length === 1 && part[0] === "reset") return await reset(req, res, await pub(), send), true;
    // ---- signed in ----
    // an organisation's routes reach its node, which may not hold the caller's session (a cluster: see the header)
    const sess = (await current(req)) || (part[0] === "orgs" ? await remoteSession(req) : null);
    if (part[0] === "signout" && part.length === 1 && M === "POST") {
      if (sess) { checkWrite(req, sess); await store.revokeSecret(sess.ns, "account-session", sess.entry.id); audit("account.signout", { target: "account:" + sess.account.id }); }
      return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) }), true;
    }
    if (!sess) throw new HttpError(401, "sign in first", { code: "signed_out" });
    const body = async (limit = 8192) => { checkWrite(req, sess); return readJson(req, limit); };
    if (part[0] === "me" && part.length === 1 && M === "GET") { const t = presented(req); return send(res, 200, Object.assign({ csrf: sess.csrf }, t ? { sessionId: U.sessionId(t) } : {}, await view(sess))), true; }
    if (part[0] === "passphrase" && part.length === 1 && M === "POST") {
      const b = await body(); await stepUp(sess, { passphrase: b.current });
      const bad = U.passphraseProblem(b.passphrase); if (bad) throw new HttpError(400, bad, { code: "weak_passphrase" });
      const pw = await U.hashPassphrase(b.passphrase);
      await editAccount(sess.ns, a => { a.pw = pw; a.pwChangedAt = iso(); });
      for (const s of await store.listSecrets(sess.ns, "account-session")) if (s.id !== sess.entry.id) await store.revokeSecret(sess.ns, "account-session", s.id);
      audit("account.passphrase", { target: "account:" + sess.account.id });
      sendMail(sess.account.email, `${brand()}: your passphrase was changed`, `The passphrase of your ${brand()} account was changed and your other browsers were signed out. If this wasn't you, reset it at once.\n`, "changed");
      return send(res, 200, { ok: true }), true;
    }
    if (part[0] === "sessions") {
      if (part.length === 1 && M === "GET") {
        const all = store.secretsOf(sess.ns, "account-session").map(([, e]) => ({ id: e.id, label: e.label, createdAt: e.createdAt, lastSeenAt: iso(e.seen || 0), ip: e.ip || null, current: e.id === sess.entry.id }));
        return send(res, 200, { sessions: all }), true;
      }
      if (part.length === 2 && M === "DELETE") { await body(1024); const n = await store.revokeSecret(sess.ns, "account-session", String(part[1]).slice(0, 64)); if (!n) throw new HttpError(404, "no such session"); return send(res, 200, { ok: true }), true; }
      throw new HttpError(405, "method not allowed");
    }
    if (part[0] === "passkeys") {
      if (part.length === 2 && part[1] === "options" && M === "POST") {
        const b = await body(); await stepUp(sess, b);
        if (!passkeysHere(req)) throw new HttpError(403, "passkeys can't be added from this app's address", { code: "passkeys_origin" });
        const a = await editAccount(sess.ns, x => { if (!x.webauthnUser) x.webauthnUser = rid(16); return Object.assign({}, x); });
        if (a.passkeys.length >= PASSKEYS_MAX) throw new HttpError(409, `at most ${PASSKEYS_MAX} passkeys`, { code: "passkeys_max" });
        return send(res, 200, { publicKey: { rp: { id: rpIdOf(req), name: brand() }, user: { id: a.webauthnUser, name: a.email, displayName: a.email }, challenge: newChallenge("create", sess.entry.id),
          pubKeyCredParams: [{ type: "public-key", alg: WA.ALGS.ES256 }, { type: "public-key", alg: WA.ALGS.RS256 }], timeout: 120000, attestation: "none",
          authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: config.saasPasskeyUv || "required" }, excludeCredentials: a.passkeys.map(pk => ({ type: "public-key", id: pk.id })) } }), true;
      }
      if (part.length === 1 && M === "POST") {
        const b = await body(16384); const cred = b.credential && typeof b.credential === "object" ? b.credential : {};
        const ch = await takeChallenge(cred, "create", sess.entry.id);
        if (!ch) throw new HttpError(400, "start again: the challenge expired or was used", { code: "challenge" });
        let v; try { v = WA.verifyRegistration({ attestationObject: cred.response && cred.response.attestationObject, clientDataJSON: cred.response && cred.response.clientDataJSON, id: cred.rawId || cred.id, challenge: ch, origins: originsOf(req), rpId: rpIdOf(req), requireUv: requireUv() }); }
        catch (e) { if (!(e instanceof WA.WebAuthnError)) throw e; throw new HttpError(400, "that passkey could not be added: " + e.message, { code: "passkey_" + e.code }); }
        const pk = { id: v.credId, name: clean(b.name, 64) || "Passkey", spki: v.spki, alg: v.alg, signCount: v.signCount, uv: v.uv, be: v.be, bs: v.bs, createdAt: iso(), lastUsedAt: null };
        const a = await editAccount(sess.ns, x => { if (x.passkeys.length >= PASSKEYS_MAX) throw new HttpError(409, "too many passkeys", { code: "passkeys_max" }); if (x.passkeys.some(y => y.id === pk.id)) throw new HttpError(409, "that passkey is added already", { code: "passkey_exists" }); x.passkeys.push(pk); return Object.assign({}, x); });
        if (!store.secretsOf(sess.ns, "account-passkey").length) await store.createSecret(sess.ns, "account-passkey", { secret: "tpu_" + a.webauthnUser, extra: { accountId: a.id } });
        audit("account.passkey-add", { target: "account:" + a.id, credential: pk.id.slice(0, 16) });
        return send(res, 201, { ok: true, passkey: { id: pk.id, name: pk.name, createdAt: pk.createdAt } }), true;
      }
      if (part.length === 2 && M === "DELETE") {
        await body(1024);
        const a = await editAccount(sess.ns, x => { const n = x.passkeys.length; x.passkeys = x.passkeys.filter(y => y.id !== part[1]); if (x.passkeys.length === n) throw new HttpError(404, "no such passkey"); return Object.assign({}, x); });
        if (!a.passkeys.length) await store.revokeSecret(sess.ns, "account-passkey");
        audit("account.passkey-remove", { target: "account:" + a.id });
        return send(res, 200, { ok: true }), true;
      }
      throw new HttpError(405, "method not allowed");
    }
    if (part[0] === "devices") return await deviceRoute(req, res, part, M, sess, body, send), true;
    if (part[0] === "export" && part.length === 1 && M === "POST") {
      const b = await body(); await stepUp(sess, b);
      audit("account.export", { target: "account:" + sess.account.id });
      res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="trellis-account-${iso().slice(0, 10)}.zip"`, "Cache-Control": "no-store" });
      await G.exportZip({ store, config, ns: sess.ns, account: sess.account, devices, orgs, out: res });
      res.end(); return true;
    }
    if (part[0] === "delete" && part.length === 1 && M === "POST") {
      const b = await body(); await stepUp(sess, b);
      const a = await scheduleDelete(sess.ns, { by: "account", keepSession: sess.entry.id });
      return send(res, 202, { ok: true, deletion: { requestedAt: a.deletion.requestedAt, purgeAt: a.deletion.purgeAt } }), true;
    }
    if (part[0] === "delete" && part[1] === "cancel" && part.length === 2 && M === "POST") {
      await body(1024);
      if (!sess.account.deletion) throw new HttpError(409, "this account is not being deleted", { code: "not_deleting" });
      await cancelDelete(sess.ns);
      return send(res, 200, { ok: true }), true;
    }
    if (part[0] === "orgs") return await orgs.route(req, res, { part, M, sess, body, send }), true;
    if (part[0] !== "__proto__" && ext[part[0]] && ext[part[0]].route) return await ext[part[0]].route(req, res, { part, M, sess, body, send }), true;
    throw new HttpError(404, "not found");
  }

  /** What GET /health and /account/api/info say about hosted mode (the app shows its account screen from it). */
  const health = () => Object.assign({ saas: true, signup: config.saasSignup !== false, passkeys: true, name: brand(), deleteGraceDays: config.saasDeleteGraceDays }, ...Object.values(ext).map(x => (x.info ? x.info() : {})));
  /**
   * Change the plan of an account ({kind: "account", ns} or {kind: "account", id}) or an organisation ({kind: "org", id})
   * → the plan set. meta: {by, reason} for the audit entry (account.plan / org.plan); emits account.plan / org.plan.
   */
  async function setPlan(subject, plan, meta = {}) {
    if (typeof plan !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(plan)) throw new HttpError(400, "bad plan id", { code: "bad_plan" });
    if (subject.kind === "org") return orgs.setPlan(subject.id, plan, meta);
    const ns = subject.ns || await nsOfAccount(subject.id); if (!ns) throw new HttpError(404, "no such account");
    let from = null;
    const a = await editAccount(ns, x => { from = x.plan || "free"; x.plan = plan; });
    planCache.delete(ns);
    if (from !== plan) { audit("account.plan", Object.assign({ target: "account:" + a.id, from, plan }, meta)); emit("account.plan", { id: a.id, plan, from }); }
    return plan;
  }

  /* ---------- the server administrator's view (src/admin.js /admin/api/accounts) ---------- */
  async function list({ limit = 200 } = {}) {
    await ready; const all = await store.loadSecrets(); const out = [];
    for (const e of Object.values(all)) {
      if (!e || e.kind !== "saas-library") continue;
      if (config.nsActive && !config.nsActive(e.ns)) continue; // a cluster: a copy that moved to another node (listed there)
      const a = await loadAccount(e.ns).catch(() => null); if (!a) continue;
      out.push({ id: a.id, email: a.email, createdAt: a.createdAt, plan: a.plan || "free", orgs: Object.keys(a.orgs).length, deletion: a.deletion ? a.deletion.purgeAt : null });
      if (out.length >= Math.min(1000, limit)) break;
    }
    return out.sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
  }
  /** The library of an account id (a scan of the anchors: an administrator's action, rare) → ns | null. */
  async function nsOfAccount(id) { await ready; const all = await store.loadSecrets(); const e = Object.values(all).find(x => x && x.kind === "saas-library" && x.accountId === id && !(config.nsActive && !config.nsActive(x.ns))); return e ? e.ns : null; }

  return { enabled: true, ready, route, health, limitsFor, setLimitsProvider, seats: org => orgs.seats(org), onEvent: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    onBeforeDelete: fn => { beforeDelete.add(fn); return () => beforeDelete.delete(fn); }, extend: (name, x) => { if (/^[a-z][a-z0-9-]{0,30}$/.test(name) && !["orgs", "me", "info", "devices"].includes(name)) ext[name] = x; },
    setPlan, nsLimits, sendMail, brand, attachPeer, appOrigin, mailBaseFor, sessionOfRequest, sessionIdOf,
    sweep, start, stop, findByEmail, loadAccount, scheduleDelete, cancelDelete, purge, list, nsOfAccount, orgs, outbox, current,
    exportTo: async (ns, out) => G.exportZip({ store, config, ns, account: await loadAccount(ns), devices, orgs, out }) };
}

module.exports = { createAccounts, saasKey };
