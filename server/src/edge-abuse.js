"use strict";
/**
 * Abuse controls for a hosted service (package p-edge; TRELLIS_SYNC_ABUSE=1, independent of accounts). Node built-ins
 * only. Docs: docs/OPERATIONS.md "Hosted service: status page and abuse controls"; docs/SECURITY-MODEL.md.
 *
 * Other modules ask before they do something abusable and tell afterwards how it went:
 *
 *   const v = abuse.check(kind, { ip, email, ns, pow })   // kind: signup | signin | reset | invite | publish | webhook | report
 *   //   noPow: true for a client that cannot solve a challenge (a plain HTML form): limits and bans only
 *   // v = { action: "allow" | "delay" | "deny", reason, retryAfterMs?, challenge? }
 *   //   allow: go ahead. delay: not now; retry after retryAfterMs, or (reason "pow_required") solve v.challenge and send the
 *   //   solution again as `pow` (X-Trellis-Pow header). deny: refused (banned, rate limit, e-mail domain rules).
 *   abuse.report(kind, { ip, email, ns, outcome })        // outcome: "ok" | "fail" (wrong password …) | "abuse" (spam found)
 *   abuse.respond(res, send, v)                           // the standard answer of a delay / deny (429 or 403, JSON)
 *
 * When off, check() always answers {action: "allow", reason: "off"} and report() does nothing, so callers need no switch.
 *
 * Limits are sliding windows (a log of hit times per key, at most limit + 1 entries) per client address (IPv4 as it is,
 * IPv6 by its /64, as the server's other limits) and per network (IPv4 /24, IPv6 /56), and for some kinds per subject (the
 * e-mail address for sign-in, reset and sign-up, the library for invites, publishing and webhooks). Every check counts as
 * an attempt. Defaults (address / network per window): signup 5/20 per hour, signin 20/100 per 10 minutes, reset 5/20 per
 * hour, invite 30/100 per hour, publish 30/100 per hour, webhook 20/60 per hour, report 5/20 per hour; overrides with
 * TRELLIS_SYNC_ABUSE_LIMITS. Sign-in failures reported for an e-mail address add a growing pause (2 s doubling to 60 s)
 * after the third. Every map is bounded (at most 20000 keys per limiter, oldest dropped) and in memory.
 * exportState() / importState(s) carry the windows, sign-in pauses, challenge counts and spent proof-of-work answers (not the bans, which have their own
 * file) to another process: the control node snapshots them so a new control leader starts from the old counts
 * (src/cluster/control.js; at most SNAPSHOT_KEYS keys per window, the most recently hit).
 *
 * Cluster (src/cluster/peer.js, attached with attachPeer): decide(kind, ctx) and report() ask the control node
 * (POST /cluster/abuse), whose embedded app runs these same controls with the TRELLIS_SYNC_ABUSE* settings of the control
 * process, so limits, pauses, bans, spent proof-of-work answers and the challenge difficulty hold for the whole cluster.
 * Fail safe: when the control node does not answer within 2 s, or its abuse controls are off, this node decides with its
 * own windows (per-node budgets, as without a cluster) and logs it once a minute. check() stays synchronous and per node
 * (callers that cannot wait, such as the report form).
 *
 * Bans. 20 refusals (or 30 reported failures, or 4 reported abuses) from one address within an hour ban it for
 * TRELLIS_SYNC_ABUSE_BAN_MINUTES (default 60). Administrators list, add and lift bans (/admin/api/abuse/bans). Keys:
 * ip:<address or IPv6 /64>, net:<IPv4 /24 or IPv6 /56>, email:<address>, domain:<domain>, ns:<library>. At most 10000
 * bans; kept in DATA_DIR/_abuse-bans.json (mode 0600, replicated to a standby) so they survive a restart.
 *
 * E-mail domains (sign-up and invite only): the deny list (TRELLIS_SYNC_ABUSE_EMAIL_DENY) and the disposable list (built
 * in, plus TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE: one domain per line, # comments, at most 200000 lines) refuse a domain and
 * its subdomains; a non-empty allow list (TRELLIS_SYNC_ABUSE_EMAIL_ALLOW) refuses every other domain (and wins over the
 * disposable list). Nothing is looked up on the network.
 *
 * Proof of work (TRELLIS_SYNC_ABUSE_POW=load | always; for TRELLIS_SYNC_ABUSE_POW_KINDS): a privacy-friendly stand-in for
 * a CAPTCHA. The server issues a signed challenge "v1.<kind>.<bits>.<expires>.<nonce>.<address tag>.<mac>" (HMAC-SHA-256
 * under DATA_DIR/_abuse.key, or in a cluster under a key derived from the node token so every node and the control node
 * accept it; bound to the client address; 5 minutes; single use, cluster-wide when the control node decides). The client finds a decimal counter so that
 * SHA-256("<challenge>:<counter>") starts with <bits> zero bits (app/js/security/pow-solve.js, SubtleCrypto) and sends
 * "<challenge>:<counter>". Difficulty: TRELLIS_SYNC_ABUSE_POW_BITS (default 16), +1 bit per doubling of the challenges
 * issued in the last minute past 30 (at most +6), +2 for an address half-way to its limit. In "load" mode a challenge is
 * asked only from an address half-way to its limit or while more than 30 challenges a minute are issued.
 *
 * Audit entries: abuse.ban, abuse.unban (src/audit-log.js). Metrics (src/edge.js registerMetrics): trellis_abuse_checks_total
 * {kind, action}, trellis_abuse_denied_total{reason}, trellis_abuse_bans, trellis_abuse_pow_total{result}.
 *
 * API: createAbuse({config, dataDir, clock, audit, logger}) → {enabled, check, decide (async), attachPeer(peer), report,
 * exportState(), importState(state),
 * respond, challenge(kind, ip),
 * verifyPow(kind, ip, solution), ban(key, minutes, reason, by), unban(key), bans(), banned(key), stats(), emailVerdict(email),
 * subnetKey(ip), KINDS}; plus refusal(v) / refusalError(v) (the standard 401 / 403 / 429 answer of a verdict), wireCtx(ctx)
 * (the capped ctx sent to the control node) and the pure helpers subnetKey, expandIPv6, createSlidingWindow, solvePow (tests),
 * BUILTIN_DISPOSABLE.
 * Tests: server/test/p-abuse.test.js, p-abuse-pow.test.js, o-cluster-breaker.test.js (state carried to a new control leader).
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { ipKey, safeJsonParse } = require("./security");
const { HttpError } = require("./http-util");
const HAF = require("./ha-feed");

const KINDS = ["signup", "signin", "reset", "invite", "publish", "webhook", "report"];
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** [per address, per network, window seconds] */
const DEFAULT_LIMITS = { signup: [5, 20, 3600], signin: [20, 100, 600], reset: [5, 20, 3600], invite: [30, 100, 3600], publish: [30, 100, 3600], webhook: [20, 60, 3600], report: [5, 20, 3600] };
/** Per subject: which context field and [limit, window seconds]. */
const SUBJECT = { signup: ["email", 3, 86400], signin: ["email", 10, 900], reset: ["email", 3, 3600], invite: ["ns", 50, 86400], publish: ["ns", 100, 86400], webhook: ["ns", 50, 86400] };
const EMAIL_KINDS = new Set(["signup", "invite"]);
const BAN_FILE = "_abuse-bans.json", KEY_FILE = "_abuse.key";
const MAX_BANS = 10000, MAX_KEYS = 20000, POW_TTL = 5 * MIN, POW_MAX_SPENT = 50000, DISPOSABLE_MAX_LINES = 200000;
const STRIKES = 20, FAIL_STRIKES = 30, ABUSE_STRIKES = 4;
const SNAPSHOT_KEYS = 5000;
const REASONS = ["banned", "rate_ip", "rate_net", "rate_subject", "email_invalid", "email_domain_denied", "email_domain_not_allowed", "disposable_email", "pow_required", "pow_invalid", "backoff"];
const BAN_KEY_RE = /^(ip|net|email|domain|ns):[\x21-\x7e]{1,254}$/;
/** A small built-in list of disposable e-mail domains (operators add theirs with TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE). */
const BUILTIN_DISPOSABLE = ["10minutemail.com", "20minutemail.com", "33mail.com", "dispostable.com", "dropmail.me", "emailondeck.com", "fakeinbox.com", "getairmail.com", "getnada.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "harakirimail.com", "maildrop.cc", "mailinator.com", "mailinator.net", "mailnesia.com", "mintemail.com", "mohmal.com", "mytemp.email", "sharklasers.com", "spam4.me", "spamgourmet.com", "temp-mail.org", "tempail.com", "tempmail.com", "tempmail.dev", "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.de", "yopmail.com", "yopmail.fr", "yopmail.net"];

/* ---------- addresses ---------- */
/** An IPv6 address → its 8 hextets as numbers, or null (accepts "::" shortening and a trailing IPv4 part). */
function expandIPv6(s) {
  s = String(s || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!s.includes(":") || s.length > 45) return null;
  const lastColon = s.lastIndexOf(":");
  const last = s.slice(lastColon + 1);
  if (last.includes(".")) { // a trailing IPv4 part → two hex groups
    const v4 = last.split(".");
    if (v4.length !== 4 || !v4.every(x => /^\d{1,3}$/.test(x) && Number(x) <= 255)) return null;
    const n = v4.map(Number);
    s = s.slice(0, lastColon + 1) + ((n[0] << 8) | n[1]).toString(16) + ":" + ((n[2] << 8) | n[3]).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = h => (h === "" ? [] : h.split(":"));
  const hex = x => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN);
  const a = part(halves[0]).map(hex), b = halves.length === 2 ? part(halves[1]).map(hex) : [];
  if (halves.length === 1 ? a.length !== 8 : a.length + b.length > 7) return null;
  const out = a.concat(new Array(8 - a.length - b.length).fill(0), b);
  return out.every(n => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? out : null;
}
/** The network a client address belongs to: IPv4 a.b.c.0/24, IPv6 its /56 ("2001:db8:0:ab00::/56"); IPv4-mapped IPv6 as IPv4. */
function subnetKey(ip) {
  const s = String(ip || "").trim().replace(/^::ffff:/i, "");
  const v4 = s.split(".");
  if (v4.length === 4 && v4.every(x => /^\d{1,3}$/.test(x) && Number(x) <= 255)) return v4.slice(0, 3).map(Number).join(".") + ".0/24";
  const h = expandIPv6(s);
  if (!h) return "unknown";
  if (h.slice(0, 5).every(x => x === 0) && h[5] === 0xffff) return [h[6] >> 8, h[6] & 255, h[7] >> 8].join(".") + ".0/24";
  return [h[0], h[1], h[2], h[3] & 0xff00].map(x => x.toString(16)).join(":") + "::/56";
}

/* ---------- sliding windows ---------- */
/**
 * A sliding-window log: per key the times of its last max + 1 hits. hit(key) → hits in the window (this one included);
 * count(key); retryAfterMs(key) (0 when under max). At most maxKeys keys (the least recently hit dropped).
 * @param {number} max @param {number} windowMs @param {() => number} now @param {number} [maxKeys]
 */
function createSlidingWindow(max, windowMs, now, maxKeys = MAX_KEYS) {
  const m = new Map();
  const prune = (a, t) => { let i = 0; while (i < a.length && t - a[i] >= windowMs) i++; if (i) a.splice(0, i); };
  return {
    max, windowMs,
    count(key) { const a = m.get(key); if (!a) return 0; prune(a, now()); if (!a.length) m.delete(key); return a.length; },
    hit(key) {
      const t = now(); let a = m.get(key);
      if (a) { m.delete(key); prune(a, t); } else a = [];
      a.push(t); if (a.length > max + 1) a.splice(0, a.length - max - 1);
      m.set(key, a);
      if (m.size > maxKeys) m.delete(m.keys().next().value);
      return a.length;
    },
    retryAfterMs(key) { const a = m.get(key); if (!a) return 0; const t = now(); prune(a, t); return a.length < max ? 0 : Math.max(1, windowMs - (t - a[a.length - max])); },
    reset(key) { m.delete(key); },
    get size() { return m.size; },
    /** The live entries for a snapshot: [[key, [times…]]], expired hits dropped, at most limit keys (the most recently hit). */
    dump(limit = maxKeys) {
      const t = now(); const out = [];
      for (const [k, a] of m) { prune(a, t); if (a.length) out.push([k, a.slice()]); }
      return out.length > limit ? out.slice(out.length - limit) : out;
    },
    /** Replace the entries with a snapshot's (dump()); malformed or expired entries are skipped. */
    load(entries) {
      m.clear(); const t = now();
      for (const e of Array.isArray(entries) ? entries : []) {
        if (!Array.isArray(e) || typeof e[0] !== "string" || e[0].length > 300 || !Array.isArray(e[1])) continue;
        const a = e[1].filter(x => Number.isFinite(x) && t - x < windowMs && x <= t + 60000).slice(-(max + 1));
        if (a.length) m.set(e[0], a);
        if (m.size >= maxKeys) break;
      }
    },
  };
}

/* ---------- e-mail ---------- */
/** "Person@Example.COM" → {address, domain} (lower-cased), or null when it is not an address. */
function parseEmail(e) {
  const s = String(e || "").trim().toLowerCase();
  if (s.length < 3 || s.length > 254) return null;
  const at = s.lastIndexOf("@");
  if (at < 1 || at > 64 || s.indexOf("@") !== at) return null;
  const local = s.slice(0, at), domain = s.slice(at + 1);
  if (/[\s<>()[\]\\,;:"]/.test(local)) return null;
  const labels = domain.split(".");
  if (domain.length > 253 || labels.length < 2 || !labels.every(l => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return null;
  return { address: s, domain };
}
/** domain and every parent of it ("a.b.example.com" → that, "b.example.com", "example.com"). */
const REFUSAL_MSG = { banned: "requests from here are blocked for a while", rate_ip: "too many attempts from this address; try again later", rate_net: "too many attempts from this network; try again later", rate_subject: "too many attempts for this account; try again later", backoff: "wait a moment before trying again", pow_required: "solve the challenge and send it again", pow_invalid: "the challenge answer was not accepted; solve the new one", disposable_email: "use a permanent e-mail address", email_domain_denied: "this e-mail domain is not accepted here", email_domain_not_allowed: "this e-mail domain is not accepted here", email_invalid: "that is not an e-mail address" };
/**
 * The standard refusal of a delay / deny verdict → {status, body: {error, code[, challenge]}, headers}: 429 for limits and
 * pauses, 403 for bans and e-mail rules, 401 with a challenge (pow_required / pow_invalid); Retry-After when it has one.
 */
function refusal(v) {
  const status = v.challenge ? 401 : v.reason === "banned" || v.reason.startsWith("email") || v.reason === "disposable_email" ? 403 : 429;
  const body = Object.assign({ error: REFUSAL_MSG[v.reason] || "refused", code: v.reason }, v.challenge ? { challenge: v.challenge } : {});
  const headers = Object.assign({ "Cache-Control": "no-store" }, v.retryAfterMs ? { "Retry-After": String(Math.max(1, Math.ceil(v.retryAfterMs / 1000))) } : {});
  return { status, body, headers };
}
/** refusal(v) as an HttpError to throw (code = the reason, its headers on err.headers). */
function refusalError(v) {
  const r = refusal(v);
  const err = new HttpError(r.status, r.body.error, { code: v.reason });
  err.headers = r.headers;
  return err;
}
/**
 * The fields of an abuse-check ctx that cross the wire to the control node, type-checked and capped (ip 64, email 254,
 * ns 128, pow 400); used by decide / report here and by the control node's /cluster/abuse (src/cluster/control.js).
 */
function wireCtx(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : undefined);
  return { ip: str(c.ip, 64), email: str(c.email, 254), ns: str(c.ns, 128), pow: str(c.pow, 400), noPow: c.noPow === true, outcome: typeof c.outcome === "string" ? c.outcome : undefined };
}
const parents = d => { const l = d.split("."); const out = []; for (let i = 0; i < l.length - 1; i++) out.push(l.slice(i).join(".")); return out; };
/** A disposable-domain file → a Set (one domain per line, # comments, bounded). */
function readDomainFile(file, logger) {
  const out = new Set();
  if (!file) return out;
  let text = "";
  try { const st = fs.statSync(file); if (st.size > 16 * 1024 * 1024) throw new Error("larger than 16 MB"); text = fs.readFileSync(file, "utf8"); }
  catch (e) { if (logger) logger.warn("the disposable e-mail domain file could not be read", { err: String(e && e.message).slice(0, 200) }); return out; }
  let n = 0;
  for (const raw of text.split("\n")) {
    if (++n > DISPOSABLE_MAX_LINES) break;
    const d = raw.replace(/#.*$/, "").trim().toLowerCase();
    if (d && d.length <= 253 && parseEmail("x@" + d)) out.add(d);
  }
  return out;
}

/* ---------- proof of work ---------- */
/** Leading zero bits of a buffer. */
function zeroBits(buf) { let n = 0; for (const b of buf) { if (b === 0) { n += 8; continue; } n += Math.clz32(b) - 24; break; } return n; }
/** Solve a challenge (tests and tools; the app uses SubtleCrypto) → "<challenge>:<counter>". */
function solvePow(challenge, bits, maxTries = 1 << 26) {
  for (let i = 0; i < maxTries; i++) if (zeroBits(crypto.createHash("sha256").update(challenge + ":" + i).digest()) >= bits) return challenge + ":" + i;
  throw new Error("no solution found");
}

/**
 * The abuse controls (see the header). config: the server config (src/edge-config.js fields); dataDir: where bans and the
 * key are kept; clock() → Date; audit(event, fields); logger.
 */
function createAbuse({ config, dataDir, clock = () => new Date(), audit = () => {}, logger = null }) {
  const enabled = !!config.abuse;
  const now = () => clock().getTime();
  const limits = Object.assign({}, DEFAULT_LIMITS, config.abuseLimits || {});
  const win = {};
  for (const k of KINDS) {
    const [ip, net, sec] = limits[k];
    win[k] = { ip: createSlidingWindow(ip, sec * 1000, now), net: createSlidingWindow(net, sec * 1000, now), subj: SUBJECT[k] ? createSlidingWindow(SUBJECT[k][1], SUBJECT[k][2] * 1000, now) : null };
  }
  const strikes = createSlidingWindow(STRIKES, HOUR, now);
  const fails = createSlidingWindow(FAIL_STRIKES, HOUR, now);
  const abuses = createSlidingWindow(ABUSE_STRIKES, HOUR, now);
  const signinFails = new Map(); // email → {n, last}; bounded like the windows
  const issued = createSlidingWindow(2000, MIN, now, 1); // challenges issued in the last minute (the count saturates at 2001)
  const powPerIp = createSlidingWindow(30, MIN, now);
  const spent = new Map(); // mac → expiry
  const bans = new Map(); // key → {until, reason, at, by}
  const counters = { checks: {}, denied: {}, pow: { issued: 0, solved: 0, failed: 0 }, bansTotal: 0, fallbacks: 0 };
  const deny = new Set(config.abuseEmailDeny || []), allow = new Set(config.abuseEmailAllow || []);
  const disposable = new Set(BUILTIN_DISPOSABLE);
  if (enabled) for (const d of readDomainFile(config.abuseDisposableFile, logger)) disposable.add(d);
  const powKinds = new Set(config.abusePowKinds || []);
  const banMs = (config.abuseBanMinutes || 60) * MIN;

  /* ---- keys ---- */
  const keyFile = path.join(dataDir, KEY_FILE);
  let key = null;
  function powKey() {
    if (key) return key;
    // a cluster: the node token (config.abuseClusterKey on the control node's embedded app, src/cluster/control.js)
    const ct = (config.cluster && config.cluster.nodeToken) || config.abuseClusterKey;
    if (ct) return (key = crypto.createHmac("sha256", ct).update("trellis-abuse-pow-v1").digest());
    try { key = Buffer.from(fs.readFileSync(keyFile, "utf8").trim(), "hex"); if (key.length < 32) throw new Error("short"); }
    catch (e) { key = crypto.randomBytes(32); try { fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 }); fs.writeFileSync(keyFile, key.toString("hex"), { mode: 0o600 }); HAF.noteWrite(keyFile); } catch (x) { /* this process only */ } }
    return key;
  }
  const mac = s => crypto.createHmac("sha256", powKey()).update(s).digest("base64url");

  /* ---- bans ---- */
  const banFile = path.join(dataDir, BAN_FILE);
  function loadBans() {
    let j = null; try { j = safeJsonParse(fs.readFileSync(banFile, "utf8")); } catch (e) { j = null; }
    const t = now();
    for (const [k, b] of Object.entries((j && j.bans) || {})) if (BAN_KEY_RE.test(k) && b && Number(b.until) > t && bans.size < MAX_BANS) bans.set(k, { until: Number(b.until), reason: String(b.reason || "").slice(0, 200), at: Number(b.at) || t, by: String(b.by || "auto").slice(0, 80) });
  }
  let saveTimer = null;
  function saveBans() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 200); if (saveTimer.unref) saveTimer.unref();
  }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    try {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      const tmp = `${banFile}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, bans: Object.fromEntries(bans) }), { mode: 0o600 }); fs.renameSync(tmp, banFile);
      HAF.noteWrite(banFile);
    } catch (e) { if (logger) logger.warn("abuse bans could not be saved", { err: String(e && e.message).slice(0, 200) }); }
  }
  /** Drop expired bans. */
  function pruneBans() { const t = now(); let n = 0; for (const [k, b] of bans) if (b.until <= t) { bans.delete(k); n++; } if (n) saveBans(); }
  /** The live ban of key, or null. */
  function banned(k) { const b = bans.get(k); if (!b) return null; if (b.until <= now()) { bans.delete(k); saveBans(); return null; } return b; }
  /** Ban key for minutes (bounded to 30 days) → the ban. */
  function ban(k, minutes, reason = "", by = "auto") {
    if (!BAN_KEY_RE.test(String(k))) throw Object.assign(new Error("a ban key is ip:, net:, email:, domain: or ns: and a value"), { status: 400 });
    const m = Math.min(43200, Math.max(1, Math.floor(Number(minutes) || 0) || banMs / MIN));
    pruneBans();
    if (!bans.has(k) && bans.size >= MAX_BANS) { const oldest = [...bans].sort((a, b) => a[1].until - b[1].until)[0]; if (oldest) bans.delete(oldest[0]); }
    const b = { until: now() + m * MIN, reason: String(reason || "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200), at: now(), by: String(by).slice(0, 80) };
    bans.set(k, b); counters.bansTotal++;
    saveBans();
    audit("abuse.ban", { target: k.split(":")[0] + ":" + (k.startsWith("email:") ? "…@" + k.split("@").pop() : k.slice(k.indexOf(":") + 1)), minutes: m, reason: b.reason, by: b.by });
    return Object.assign({ key: k }, b);
  }
  /** Lift a ban → whether there was one. */
  function unban(k) { const had = bans.delete(String(k)); if (had) { saveBans(); audit("abuse.unban", { target: String(k).slice(0, 80) }); } return had; }
  if (enabled) loadBans();

  /* ---- verdicts ---- */
  const count = (o, k) => { o[k] = (o[k] || 0) + 1; };
  /** Record a verdict's counters and, for a refusal, a strike against the address (auto-ban past STRIKES). */
  function verdict(kind, ipk, v) {
    count(counters.checks, kind + "|" + v.action);
    if (v.action !== "allow") count(counters.denied, v.reason);
    if (v.action === "deny" && v.reason !== "banned" && ipk && strikes.hit(ipk) >= STRIKES && !banned("ip:" + ipk)) { ban("ip:" + ipk, banMs / MIN, "too many refused requests", "auto"); strikes.reset(ipk); }
    return v;
  }
  /** The e-mail rules for a sign-up or invite → null (fine) or a refusal reason. */
  function emailVerdict(email) {
    const e = parseEmail(email); if (!e) return "email_invalid";
    const ps = parents(e.domain);
    if (ps.some(d => deny.has(d))) return "email_domain_denied";
    if (allow.size) return ps.some(d => allow.has(d)) ? null : "email_domain_not_allowed";
    if (ps.some(d => disposable.has(d))) return "disposable_email";
    return null;
  }
  /** The proof-of-work difficulty for a new challenge. */
  function powBits(kind, ipk) {
    const n = issued.count("all");
    const extra = n > 30 ? Math.min(6, Math.ceil(Math.log2(n / 30))) : 0;
    const w = win[kind];
    const near = ipk && w.ip.count(ipk) * 2 >= w.ip.max ? 2 : 0;
    return Math.min(30, (config.abusePowBits || 16) + extra + near);
  }
  /** A new signed challenge for kind, bound to the client address → {challenge, bits, expiresAt, alg, header}. */
  function challenge(kind, ip) {
    if (!KINDS.includes(kind)) throw Object.assign(new Error("unknown kind"), { status: 400 });
    const ipk = ipKey(ip);
    const bits = powBits(kind, ipk); const exp = now() + POW_TTL;
    issued.hit("all"); counters.pow.issued++;
    const body = ["v1", kind, bits, exp, crypto.randomBytes(12).toString("base64url"), mac("ip|" + ipk).slice(0, 16)].join(".");
    return { challenge: body + "." + mac(body).slice(0, 32), bits, expiresAt: new Date(exp).toISOString(), alg: "sha256-leading-zero-bits", header: "X-Trellis-Pow" };
  }
  /** Check a solution "<challenge>:<counter>" for kind from ip → null when good (and spends it), else a reason. */
  function verifyPow(kind, ip, sol) {
    const s = String(sol || "");
    if (!s || s.length > 300) return "pow_required";
    const i = s.lastIndexOf(":"); const ch = s.slice(0, i), ctr = s.slice(i + 1);
    const p = ch.split(".");
    const bad = () => { counters.pow.failed++; return "pow_invalid"; };
    if (i < 0 || !/^\d{1,12}$/.test(ctr) || p.length !== 7 || p[0] !== "v1") return bad();
    const want = Buffer.from(mac(p.slice(0, 6).join(".")).slice(0, 32)), got = Buffer.from(p[6]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return bad();
    const exp = Number(p[3]), bits = Number(p[2]);
    if (p[1] !== kind || !(exp > now()) || exp > now() + POW_TTL + MIN || p[5] !== mac("ip|" + ipKey(ip)).slice(0, 16)) return bad();
    if (spent.has(p[6])) return bad();
    if (zeroBits(crypto.createHash("sha256").update(s).digest()) < bits) return bad();
    const t = now();
    if (spent.size >= POW_MAX_SPENT) for (const [k, e] of spent) { if (e <= t || spent.size >= POW_MAX_SPENT) spent.delete(k); else break; }
    spent.set(p[6], exp); counters.pow.solved++;
    return null;
  }

  /**
   * Whether kind may go ahead for this client (see the header). ctx: {ip, email?, ns?, pow?, noPow?}.
   * @param {string} kind @param {{ip?: string, email?: string, ns?: string, pow?: string, noPow?: boolean}} [ctx]
   * @returns {{action: "allow"|"delay"|"deny", reason: string, retryAfterMs?: number, challenge?: object}}
   */
  function check(kind, ctx = {}) {
    if (!KINDS.includes(kind)) throw new Error("abuse.check: unknown kind " + String(kind).slice(0, 20));
    if (!enabled) return { action: "allow", reason: "off" };
    const ip = String((ctx && ctx.ip) || "unknown").slice(0, 64), ipk = ipKey(ip), net = subnetKey(ip);
    const email = ctx && typeof ctx.email === "string" ? ctx.email.trim().toLowerCase().slice(0, 254) : "";
    const ns = ctx && typeof ctx.ns === "string" ? ctx.ns.slice(0, 128) : "";
    const dom = email.includes("@") ? email.slice(email.lastIndexOf("@") + 1) : "";
    for (const k of ["ip:" + ipk, "net:" + net, email && "email:" + email, dom && "domain:" + dom, ns && "ns:" + ns]) {
      const b = k && banned(k);
      if (b) return verdict(kind, ipk, { action: "deny", reason: "banned", retryAfterMs: b.until - now() });
    }
    if (EMAIL_KINDS.has(kind) && email) { const r = emailVerdict(email); if (r) return verdict(kind, ipk, { action: "deny", reason: r }); }
    if (kind === "signin" && email) {
      const f = signinFails.get(email);
      if (f && f.n >= 3) { const wait = Math.min(60000, 2000 * 2 ** (f.n - 3)) - (now() - f.last); if (wait > 0) return verdict(kind, ipk, { action: "delay", reason: "backoff", retryAfterMs: wait }); }
    }
    const w = win[kind];
    const nIp = w.ip.hit(ipk);
    if (w.ip.max > 0 && nIp > w.ip.max) return verdict(kind, ipk, { action: "deny", reason: "rate_ip", retryAfterMs: w.ip.retryAfterMs(ipk) });
    const nNet = w.net.hit(net);
    if (w.net.max > 0 && nNet > w.net.max) return verdict(kind, ipk, { action: "deny", reason: "rate_net", retryAfterMs: w.net.retryAfterMs(net) });
    const subj = SUBJECT[kind] ? (SUBJECT[kind][0] === "email" ? email : ns) : "";
    if (subj && w.subj.hit(subj) > w.subj.max) return verdict(kind, ipk, { action: "deny", reason: "rate_subject", retryAfterMs: w.subj.retryAfterMs(subj) });
    if (config.abusePow && config.abusePow !== "off" && powKinds.has(kind) && !ctx.noPow) {
      const needed = config.abusePow === "always" || nIp * 2 > w.ip.max || issued.count("all") > 30;
      if (needed) {
        if (ctx.pow) { const r = verifyPow(kind, ip, ctx.pow); if (r) return verdict(kind, ipk, { action: "delay", reason: r, challenge: challenge(kind, ip) }); }
        else return verdict(kind, ipk, { action: "delay", reason: "pow_required", challenge: challenge(kind, ip) });
      }
    }
    return verdict(kind, ipk, { action: "allow", reason: "ok" });
  }

  /* ---- a cluster: the control node decides (see the header) ---- */
  let peer = null;
  /** Note a fallback to this node's own windows (logged by the peer at most once a minute). */
  function fellBack(e) { counters.fallbacks++; if (peer) peer.warnControl("the abuse controls", e); }
  /**
   * The verdict for kind, cluster-wide when a peer is attached (the control node's abuse controls decide; see the header),
   * else, or when the control node can't be asked, this node's check(). Same ctx and answer as check(); never rejects.
   */
  async function decide(kind, ctx = {}) {
    if (!enabled || !peer) return check(kind, ctx);
    if (!KINDS.includes(kind)) throw new Error("abuse.decide: unknown kind " + String(kind).slice(0, 20));
    try {
      const r = await peer.control("/cluster/abuse", { op: "check", kind, ctx: wireCtx(ctx) });
      const v = r.json;
      if (r.status !== 200 || !v || !["allow", "delay", "deny"].includes(v.action) || typeof v.reason !== "string") throw new Error("the control node answered " + r.status);
      count(counters.checks, kind + "|" + v.action); if (v.action !== "allow") count(counters.denied, v.reason);
      return { action: v.action, reason: v.reason.slice(0, 40), retryAfterMs: Number.isFinite(v.retryAfterMs) ? v.retryAfterMs : undefined, challenge: v.challenge && typeof v.challenge === "object" ? v.challenge : undefined };
    } catch (e) { fellBack(e); return check(kind, ctx); }
  }

  /** Tell how an attempt went: "fail" counts toward the sign-in pause and the address's ban, "abuse" more so, "ok" clears.
   * With a peer attached the control node is told (and this node only when it can't be). */
  function report(kind, ctx = {}) {
    if (!enabled || !KINDS.includes(kind)) return;
    if (peer) { peer.control("/cluster/abuse", { op: "report", kind, ctx: wireCtx(ctx) }).then(r => { if (r.status !== 200) throw new Error("the control node answered " + r.status); }).catch(e => { fellBack(e); reportLocal(kind, ctx); }); return; }
    reportLocal(kind, ctx);
  }
  /** report() on this node's own windows. */
  function reportLocal(kind, ctx = {}) {
    const ipk = ipKey(String((ctx && ctx.ip) || "unknown").slice(0, 64));
    const email = ctx && typeof ctx.email === "string" ? ctx.email.trim().toLowerCase().slice(0, 254) : "";
    const outcome = ctx && ctx.outcome;
    if (outcome === "ok") { if (email) signinFails.delete(email); return; }
    if (outcome === "fail") {
      if (kind === "signin" && email) { const f = signinFails.get(email) || { n: 0, last: 0 }; signinFails.delete(email); f.n++; f.last = now(); signinFails.set(email, f); if (signinFails.size > MAX_KEYS) signinFails.delete(signinFails.keys().next().value); }
      if (fails.hit(ipk) >= FAIL_STRIKES && !banned("ip:" + ipk)) { ban("ip:" + ipk, banMs / MIN, "too many failed attempts (" + kind + ")", "auto"); fails.reset(ipk); }
    }
    if (outcome === "abuse" && abuses.hit(ipk) >= ABUSE_STRIKES && !banned("ip:" + ipk)) { ban("ip:" + ipk, banMs / MIN, "abuse reported (" + kind + ")", "auto"); abuses.reset(ipk); }
  }

  /** The standard answer of a refusal (see refusal()). */
  function respond(res, send, v) { const r = refusal(v); return send(res, r.status, r.body, r.headers); }

  /** Numbers for the metrics and the admin page. */
  function stats() {
    pruneBans();
    return { enabled, checks: Object.assign({}, counters.checks), denied: Object.assign({}, counters.denied), pow: Object.assign({}, counters.pow), bans: bans.size, bansTotal: counters.bansTotal, fallbacks: counters.fallbacks, powMode: config.abusePow || "off", disposableDomains: disposable.size };
  }
  /* ---- state for a control-leader change (see the header) ---- */
  const windowsOf = () => { const o = { strikes, fails, abuses, issued, powPerIp }; for (const k of KINDS) for (const w of ["ip", "net", "subj"]) if (win[k][w]) o[k + "." + w] = win[k][w]; return o; };
  /** The counts a new control leader needs, bounded (see the header); JSON-able. */
  function exportState() {
    const t = now(); const windows = {};
    for (const [name, w] of Object.entries(windowsOf())) windows[name] = w.dump(SNAPSHOT_KEYS);
    const pauses = [...signinFails].filter(([, f]) => t - f.last < HOUR).slice(-SNAPSHOT_KEYS);
    const spentLive = [...spent].filter(([, e]) => e > t).slice(-POW_MAX_SPENT);
    return { v: 1, windows, pauses, spent: spentLive };
  }
  /** Take a snapshot from exportState() (another process's), replacing this one's windows, pauses and spent answers. */
  function importState(st) {
    if (!st || st.v !== 1 || typeof st.windows !== "object" || !st.windows) return false;
    const t = now();
    for (const [name, w] of Object.entries(windowsOf())) w.load(st.windows[name]);
    signinFails.clear();
    for (const e of Array.isArray(st.pauses) ? st.pauses.slice(-MAX_KEYS) : []) if (Array.isArray(e) && typeof e[0] === "string" && e[0].length <= 254 && e[1] && Number.isSafeInteger(e[1].n) && Number.isFinite(e[1].last)) signinFails.set(e[0], { n: e[1].n, last: e[1].last });
    spent.clear();
    for (const e of Array.isArray(st.spent) ? st.spent.slice(-POW_MAX_SPENT) : []) if (Array.isArray(e) && typeof e[0] === "string" && e[0].length <= 100 && Number.isFinite(e[1]) && e[1] > t) spent.set(e[0], e[1]);
    return true;
  }
  /** Every live ban, soonest expiry first. */
  function listBans() { pruneBans(); return [...bans].map(([k, b]) => ({ key: k, kind: k.split(":")[0], until: new Date(b.until).toISOString(), at: new Date(b.at).toISOString(), reason: b.reason, by: b.by })).sort((a, b) => a.until.localeCompare(b.until)); }

  return { enabled, check, decide, attachPeer: p => { peer = p || null; }, report, exportState, importState, respond, challenge, verifyPow, ban, unban, bans: listBans, banned: k => !!banned(k), stats, emailVerdict, subnetKey, flush: saveNow, KINDS, REASONS };
}

module.exports = { createAbuse, refusal, refusalError, wireCtx, subnetKey, expandIPv6, createSlidingWindow, parseEmail, solvePow, zeroBits, BUILTIN_DISPOSABLE, KINDS, REASONS, DEFAULT_LIMITS };
