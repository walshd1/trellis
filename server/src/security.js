"use strict";
/**
 * Security helpers for the sync server (wave 11, prefix w11x; threat model in docs/SECURITY-MODEL.md). Node built-ins only.
 *
 *  - Response headers on every answer (applyBaseHeaders): nosniff, no-referrer, no framing, a locked-down CSP for API
 *    answers (JSON, attachments, calendars), HSTS once the request arrived over TLS (directly, behind a trusted proxy that
 *    says so, or a public https:// address).
 *  - The web app's own CSP (webAppCsp): a per-response nonce for the inline <script>s of index.html (injectNonce), the CDN
 *    hosts the artifact build loads marked / DOMPurify / KaTeX / Mermaid from, and an open connect-src because the app
 *    talks to whatever sync server, CalDAV / WebDAV folder or AI endpoint its user configures.
 *  - JSON without prototype keys (safeJsonParse / stripProtoKeys): "__proto__", "constructor" and "prototype" never reach
 *    a merge or an Object.assign.
 *  - Per-key fixed-window limiter (per IP, per token, per library …), its map bounded with eviction.
 *  - An audit trail of token and secret-address creation / revocation (DATA_DIR/_audit.log, JSON lines, mode 0600), rotated
 *    past TRELLIS_SYNC_AUDIT_MAX_BYTES (default 10 MB) with TRELLIS_SYNC_AUDIT_KEEP older files kept (default 5).
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const isUnsafeKey = k => UNSAFE_KEYS.has(k);

/* The app's safe JSON parser (app/lib/sync-merge.js safeJSON, vendored as vendor/sync-merge.js; CONTRACT.md "Safe JSON"):
   size, depth and value-count limits checked in one pass before JSON.parse, prototype keys dropped at every depth. */
let SJ = null;
try { SJ = require("../vendor/sync-merge.js").safeJSON || null; } catch { SJ = null; }
/** JSON text → value, without prototype keys and within the limits (opts: {maxBytes, maxDepth, maxNodes}; defaults
 *  safeJSON.LIMITS). Throws a SyntaxError with .code ("type", "size", "depth", "nodes", "syntax") on failure. */
function safeJsonParse(text, opts) {
  if (!SJ) return JSON.parse(text, (k, v) => (isUnsafeKey(k) ? undefined : v)); // (no vendored app: the old parser)
  const r = SJ.parse(text, opts);
  if (r.ok) return r.value;
  const e = new SyntaxError(r.error.message); e.code = r.error.code; throw e;
}
/** Remove prototype keys in place, at every depth (objects built by JSON.parse elsewhere, MCP arguments …). Returns `v`. */
function stripProtoKeys(v, depth = 0) {
  if (!v || typeof v !== "object" || depth > 64) return v;
  if (Array.isArray(v)) { for (const x of v) stripProtoKeys(x, depth + 1); return v; }
  for (const k of Object.keys(v)) { if (isUnsafeKey(k)) delete v[k]; else stripProtoKeys(v[k], depth + 1); }
  return v;
}

/* ---------- headers ---------- */
const CDN_SCRIPT = ["https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://unpkg.com"];
/** Hosts of the embed players the app loads after a click, sandboxed (app/js/notes/docs-embeds.js; same list as app/index.html). */
const EMBED_FRAMES = ["https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://www.loom.com", "https://www.figma.com", "https://open.spotify.com", "https://codepen.io", "https://maps.google.com", "https://www.openstreetmap.org", "https://docs.google.com", "https://calendar.google.com", "https://www.desmos.com", "https://excalidraw.com", "https://app.diagrams.net", "https://w.soundcloud.com", "https://miro.com"];
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox";
const HSTS = "max-age=31536000";

/** True when this request reached us over TLS (directly, or through a trusted proxy that says so). */
function overTls(req, config) {
  if (req.socket && req.socket.encrypted) return true;
  if (config.trustProxy && /^https$/i.test(String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim())) return true;
  return false;
}
/** Headers every answer carries; route-specific code may override them (writeHead wins over setHeader). */
function applyBaseHeaders(req, res, config) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", API_CSP);
  if (overTls(req, config) || (config.hsts === true)) res.setHeader("Strict-Transport-Security", HSTS);
}
/** CSP for the served web app (index.html and other pages). */
function webAppCsp(nonce) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${CDN_SCRIPT.join(" ")}`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${CDN_SCRIPT.join(" ")}`,
    `font-src 'self' data: https://fonts.gstatic.com ${CDN_SCRIPT.join(" ")}`,
    "img-src * data: blob:",
    "media-src * data: blob:",
    "connect-src * data: blob:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `frame-src 'self' blob: data: ${EMBED_FRAMES.join(" ")}`, // docs wave: click-to-load embed players (app/js/notes/docs-embeds.js)
    "manifest-src 'self'",
    "object-src 'self' blob: data: https:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}
const newNonce = () => crypto.randomBytes(18).toString("base64");
/** Add nonce="…" to every <script> tag of an HTML page (inline scripts need it; external ones don't mind). */
function injectNonce(html, nonce) {
  return String(html).replace(/<script(?![^>]*\bnonce=)(?=[\s>])/gi, `<script nonce="${nonce}"`);
}

/* ---------- rate limits ---------- */
const LIMITER_MAX_KEYS = 50000; // default bound of one limiter's map (about 100 bytes a key)
/**
 * Fixed-window counter keyed by string (IP, token id, library, pairing request). max 0 = off. clock: () → ms (a clock that
 * goes back counts as a new window). opts.maxKeys bounds the map: past it the expired windows go first, then the oldest
 * (so flooding it with fresh keys costs memory no more than maxKeys entries, and only ever resets the flooder's own oldest
 * counters). Returns {count, hit, over, exceeded, reset, retryAfterMs, size, max, windowMs}.
 */
function createLimiter(windowMs, max, clock = Date.now, opts = {}) {
  const hits = new Map();
  const maxKeys = opts.maxKeys > 0 ? opts.maxKeys : LIMITER_MAX_KEYS;
  const live = (e, t) => !!e && t >= e.start && t - e.start < windowMs;
  /** Keep the map within maxKeys: expired windows first, then the oldest (Map order is window-start order). */
  function bound(t) {
    if (hits.size <= maxKeys) return;
    for (const [k, v] of hits) if (!live(v, t)) hits.delete(k);
    for (const k of hits.keys()) { if (hits.size <= maxKeys) break; hits.delete(k); }
  }
  return {
    count(key) { const e = hits.get(key); return live(e, clock()) ? e.n : 0; },
    hit(key) {
      const t = clock(); let e = hits.get(key);
      if (!live(e, t)) { hits.delete(key); e = { start: t, n: 0 }; hits.set(key, e); bound(t); }
      e.n++;
      return e.n;
    },
    over(key) { return max > 0 && this.count(key) >= max; },
    exceeded(key) { return max > 0 && this.hit(key) > max; },
    /** Forget key's window (a lock took over, or the request it counted is gone). */
    reset(key) { hits.delete(key); },
    /** Milliseconds until key's window ends (0 when it has none): the Retry-After of a refusal. */
    retryAfterMs(key) { const e = hits.get(key), t = clock(); return live(e, t) ? windowMs - (t - e.start) : 0; },
    get size() { return hits.size; },
    max, windowMs, maxKeys,
  };
}

/* ---------- client addresses (security review v80) ---------- */
/** The client's address: the socket peer, or behind `hops` trusted proxies the X-Forwarded-For entry the outermost trusted
    proxy appended (the hops-th from the right; a client can prepend anything, so the leftmost entry is never used). */
function forwardedIp(xff, peer, hops) {
  if (!hops) return peer;
  const list = String(xff || "").split(",").map(x => x.trim()).filter(Boolean);
  return list.length ? list[Math.max(0, list.length - hops)] : peer;
}
/** The key rate limits count an address under: IPv4 as it is, IPv6 by its /64 (one subscriber's whole prefix; a host can rotate
    through 2^64 addresses), IPv4-mapped IPv6 as the IPv4 address. Ports and brackets dropped. */
function ipKey(ip) {
  let s = String(ip || "unknown").trim().replace(/^\[([^\]]+)\](?::\d+)?$/, "$1").replace(/%.*$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.replace(/:\d+$/, "");
  const m = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(s); if (m) return m[1];
  if (!s.includes(":") || !/^[0-9a-f:.]+$/i.test(s)) return s;
  const [head, tail = null] = s.toLowerCase().split("::"); const h = head ? head.split(":") : []; const t = tail ? tail.split(":") : [];
  const full = tail === null ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill("0"), t);
  return full.slice(0, 4).map(x => (x.includes(".") ? x : String(parseInt(x || "0", 16).toString(16)))).join(":") + "::/64";
}

/* ---------- audit trail ---------- */
const requestContext = new AsyncLocalStorage(); // {ip, ua, guard?} of the request being handled (set in app.js)
/** Shared spaces (src/spaces.js): a member token's request carries guard(ns) in its context, which throws 403 once the
    member was removed or lost the role the request needs. Store.update calls it under the namespace lock, so a request that
    passed the role gate before a removal and waits for the lock (an in-flight delta) is refused, not applied. */
async function requestGuard(ns) { const c = requestContext.getStore(); if (c && typeof c.guard === "function") await c.guard(ns); }
/**
 * audit(event, fields): one JSON line in DATA_DIR/_audit.log and an "audit" log line. Never pass secrets: callers give
 * ids, labels, scopes and a short namespace prefix only.
 */
function createAudit(config, logger) {
  const file = path.join(config.dataDir, "_audit.log");
  // size cap with rotation: past auditMaxBytes (0 = no cap) the file becomes _audit.log.1, .1 becomes .2 … and only
  // auditKeep older files are kept (0 = none: the full log is simply started afresh)
  const maxBytes = config.auditMaxBytes == null ? 10 * 1024 * 1024 : config.auditMaxBytes, keep = config.auditKeep == null ? 5 : config.auditKeep;
  function rotate() {
    try { fs.rmSync(`${file}.${keep}`, { force: true }); } catch (e) { /* ignore */ }
    for (let i = keep - 1; i >= 1; i--) { try { fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`); } catch (e) { /* no such file */ } }
    try { if (keep > 0) fs.renameSync(file, `${file}.1`); else fs.rmSync(file, { force: true }); } catch (e) { /* nothing to rotate */ }
    for (let i = keep + 1; i <= keep + 20; i++) { try { fs.rmSync(`${file}.${i}`, { force: true }); } catch (e) { /* none */ } } // a lowered keep
  }
  return function audit(event, fields = {}) {
    const ctx = requestContext.getStore() || {};
    const line = Object.assign({ t: new Date().toISOString(), event }, fields, ctx.ip ? { ip: ctx.ip } : {}, ctx.ua ? { ua: String(ctx.ua).slice(0, 120) } : {});
    if (line.ns) line.ns = String(line.ns).slice(0, 12); // a namespace is sha256(token): log a prefix only
    const text = JSON.stringify(line) + "\n";
    try {
      if (maxBytes > 0) { // audit events are rare (token changes): a stat per line is cheap and right with several writers
        let size = 0; try { size = fs.statSync(file).size; } catch (e) { size = 0; }
        if (size > 0 && size + Buffer.byteLength(text) > maxBytes) rotate();
      }
      fs.appendFileSync(file, text, { mode: 0o600 });
    } catch (e) { /* the log line below still records it */ }
    try { if (logger) logger.info("audit", line); } catch (e) { /* never fail the request */ }
    return line;
  };
}
/** Wrap store.createSecret / revokeSecret so every token and secret address change is audited, whoever makes it. */
function auditSecrets(store, audit) {
  const create = store.createSecret.bind(store), revoke = store.revokeSecret.bind(store);
  store.createSecret = async function (ns, kind, opts = {}) {
    const r = await create(ns, kind, opts);
    audit("secret.create", { ns, kind, id: r.entry.id, label: r.entry.label || null, scopes: r.entry.scopes, projects: r.entry.projects && r.entry.projects.length ? r.entry.projects.length : undefined, expiresAt: r.entry.expiresAt || undefined, replaced: opts.replace ? true : undefined });
    return r;
  };
  store.revokeSecret = async function (ns, kind, id = null) {
    const n = await revoke(ns, kind, id);
    if (n) audit("secret.revoke", { ns, kind, id: id || "all", count: n });
    return n;
  };
  return store;
}

/** Constant-time string comparison (equal length or not). */
function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y) && String(a).length === String(b).length;
}

module.exports = { UNSAFE_KEYS, isUnsafeKey, safeJsonParse, stripProtoKeys, applyBaseHeaders, overTls, webAppCsp, newNonce, injectNonce, createLimiter, forwardedIp, ipKey, createAudit, auditSecrets, requestContext, requestGuard, safeEqual, API_CSP, HSTS };
