"use strict";
/**
 * Security helpers for the sync server (wave 11, prefix w11x; threat model in docs/SECURITY-MODEL.md). Node built-ins only.
 *
 *  - Response headers on every answer (applyBaseHeaders): nosniff, no-referrer, no framing, a locked-down CSP for API
 *    answers (JSON, attachments, calendars), HSTS once the request arrived over TLS (directly, behind a trusted proxy that
 *    says so, or a public https:// address).
 *  - The web app's own CSP (webAppCsp): a per-response nonce for the inline <script>s of index.html (injectNonce), the exact
 *    pinned CDN files the app may fall back to (marked / DOMPurify / KaTeX / Mermaid …; never a whole CDN host), and an open connect-src because the app
 *    talks to whatever sync server, CalDAV / WebDAV folder or AI endpoint its user configures.
 *  - JSON without prototype keys (safeJsonParse / stripProtoKeys): "__proto__", "constructor" and "prototype" never reach
 *    a merge or an Object.assign.
 *  - Per-key fixed-window limiter (per IP, per token, per library …), its map bounded with eviction.
 *  - An audit trail of token and secret-address creation / revocation and every other security event (DATA_DIR/_audit.log:
 *    hash-chained JSON lines, mode 0600, rotated by size; written by src/audit-log.js), with coarse client addresses (coarseIp).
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
/** The exact pinned library files the app may load from a CDN (each also carries its SRI pin; the same list as app/index.html's
 *  meta policy, app/test/csp-hashes.test.js): whole CDN hosts would also allow any other package or repository they serve. */
const CDN_SCRIPT = [
  "https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.5.1/purify.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js",
  "https://cdn.jsdelivr.net/npm/mermaid@10.9.8/dist/mermaid.min.js",
  "https://cdn.jsdelivr.net/npm/hash-wasm@4.12.0/dist/argon2.umd.min.js",
];
const CDN_STYLE = ["https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css"];
const CDN_FONT = ["https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/fonts/"];
/** Hosts of the embed players the app loads after a click, sandboxed (app/js/notes/docs-embeds.js; same list as app/index.html). */
const EMBED_FRAMES = ["https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://www.loom.com", "https://www.figma.com", "https://open.spotify.com", "https://codepen.io", "https://maps.google.com", "https://www.openstreetmap.org", "https://docs.google.com", "https://calendar.google.com", "https://www.desmos.com", "https://excalidraw.com", "https://app.diagrams.net", "https://w.soundcloud.com", "https://miro.com"];
/** Whether cookies of this request are https cookies ("__Host-", Secure): it came over TLS, or the public URL is https (a
 *  TLS proxy in front that the server is not told about). */
const secureRequest = (req, config) => overTls(req, config) || /^https:/i.test(config.publicUrl || "");
/** The naming rule of every cookie this server sets, in one place: over https "__Host-<base>" at Path=/ with Secure (the
 *  prefix means no sibling host and no plain-http page can set it); over plain http (development, a loopback host) the
 *  bare name at devPath. → {name, path, secure: "; Secure" | ""}; the caller writes the other attributes. */
const hostCookie = (base, secure, devPath = "/") => ({ name: secure ? "__Host-" + base : base, path: secure ? "/" : devPath, secure: secure ? "; Secure" : "" });
/** A whole Set-Cookie value under that rule: HttpOnly always; sameSite "Strict" (sessions) or "Lax" (a cookie that must
 *  come back on a redirect from another site); maxAge in seconds, 0 clears it. */
const setCookie = (base, secure, value, { maxAge, sameSite = "Strict", devPath = "/" }) => {
  const c = hostCookie(base, secure, devPath);
  return `${c.name}=${value}; Path=${c.path}; HttpOnly; SameSite=${sameSite}${c.secure}; Max-Age=${Math.max(0, Math.floor(maxAge))}`;
};
/** Whether the request names this machine itself (localhost or a loopback address, any port). */
const loopbackRequest = (req, config) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/.test(requestHost(req, config));
/** The origin passkeys are pinned to: TRELLIS_SYNC_PUBLIC_URL's; without one only a loopback request's own (development),
 *  never a Host or X-Forwarded-Host a request names. null: not set up. */
function pinnedOrigin(req, config) {
  if (config.publicUrl) { try { return new URL(config.publicUrl).origin.toLowerCase(); } catch (e) { return null; } }
  return loopbackRequest(req, config) ? (secureRequest(req, config) ? "https://" : "http://") + requestHost(req, config) : null;
}
/** The host the request names (the forwarded one behind a trusted proxy), lower case. */
const requestHost = (req, config) => String(((config.trustProxy || req.trellisProxied) && req.headers["x-forwarded-host"]) || req.headers.host || "").split(",")[0].trim().toLowerCase();
/** True when the request carries an Origin that is not this server (base: its public address): another host, or a
 *  plain-http page of this host on a request that came over TLS (a page a network attacker can write). An https Origin
 *  on a request the server saw as http is a TLS proxy in front: allowed. No Origin header → false. One rule for the
 *  cookie routes of src/admin.js and src/accounts.js. */
function foreignOrigin(req, config, base) {
  const o = req.headers.origin; if (!o) return false;
  let a, b, plain = false; try { const u = new URL(o); a = u.host.toLowerCase(); plain = u.protocol === "http:"; b = new URL(base).host.toLowerCase(); } catch (e) { a = "x"; b = "y"; }
  return (a !== b && a !== requestHost(req, config)) || (plain && secureRequest(req, config));
}
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox";
// two years (the preload list's minimum is one); includeSubDomains + preload only with TRELLIS_SYNC_HSTS_PRELOAD=1 (docs/SECURITY-MODEL.md 5h)
const HSTS = "max-age=63072000";
const HSTS_PRELOAD = HSTS + "; includeSubDomains; preload";

/** What a proxy this server trusts says the client used: the first X-Forwarded-Proto value in lower case, "" when the
 *  header is missing or no proxy is trusted (TRELLIS_SYNC_TRUST_PROXY, or a request from the cluster's routing proxy,
 *  whose node token src/cluster/node.js checked). The one reader of that header for a request to this server. */
const forwardedProto = (req, config) => ((config.trustProxy || req.trellisProxied) ? String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() : "");
/** True when this request reached us over TLS (directly, or through a trusted proxy that says so). */
const overTls = (req, config) => !!(req.socket && req.socket.encrypted) || forwardedProto(req, config) === "https";
/** Headers every answer carries; route-specific code may override them (writeHead wins over setHeader). */
function applyBaseHeaders(req, res, config) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", API_CSP);
  // over TLS, behind a trusted https proxy, when forced, or when the configured public address is https (browsers ignore it on
  // plain http, so it costs nothing there and protects the next visit through the https name)
  if (secureRequest(req, config) || config.hsts === true) res.setHeader("Strict-Transport-Security", config.hstsPreload ? HSTS_PRELOAD : HSTS);
}
/** CSP for the served web app (index.html and other pages). */
function webAppCsp(nonce) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${CDN_SCRIPT.join(" ")}`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${CDN_STYLE.join(" ")}`,
    `font-src 'self' data: https://fonts.gstatic.com ${CDN_FONT.join(" ")}`,
    "img-src * data: blob:",
    "media-src * data: blob:",
    "connect-src * data: blob:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `frame-src 'self' blob: data: ${EMBED_FRAMES.join(" ")}`, // docs wave: click-to-load embed players (app/js/notes/docs-embeds.js)
    "manifest-src 'self'",
    "object-src 'self' blob: https:", // as the page's own meta policy: blob: PDF previews, https: PDFs by address; no data:
    "base-uri 'none'", // nothing uses <base>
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
/** The hash-chained audit writer (src/audit-log.js; required lazily: it needs this module's requestContext). */
function createAudit(config, logger, opts) { return require("./audit-log").createAudit(config, logger, opts); }
/** The address kept in device lists and the audit log: IPv4 to its /24, IPv6 to its /48 (no geolocation, no full address). */
function coarseIp(ip) {
  const s = String(ip || "").replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split(".").slice(0, 3).join(".") + ".0/24";
  if (s.includes(":")) return s.split(":").slice(0, 3).join(":") + "::/48";
  return null;
}
/** Audit every token and secret address change, whoever makes it (store extension points onSecretCreated and
 * onSecretRevoked). */
function auditSecrets(store, audit) {
  store.onSecretCreated((ns, kind, opts, r) => {
    audit("secret.create", { ns, kind, target: kind + ":" + r.entry.id, id: r.entry.id, label: r.entry.label || null, scopes: r.entry.scopes, projects: r.entry.projects && r.entry.projects.length ? r.entry.projects.length : undefined, expiresAt: r.entry.expiresAt || undefined, replaced: opts.replace ? true : undefined });
  });
  store.onSecretRevoked((ns, kind, id, n) => {
    if (n) audit("secret.revoke", { ns, kind, id: id || "all", count: n, target: kind + ":" + (id || "all") });
  });
  return store;
}

/** Constant-time string comparison (equal length or not). */
function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y) && String(a).length === String(b).length;
}

module.exports = { UNSAFE_KEYS, isUnsafeKey, safeJsonParse, stripProtoKeys, applyBaseHeaders, overTls, forwardedProto, secureRequest, requestHost, foreignOrigin, hostCookie, setCookie, loopbackRequest, pinnedOrigin, webAppCsp, newNonce, injectNonce, createLimiter, forwardedIp, ipKey, coarseIp, createAudit, auditSecrets, requestContext, requestGuard, safeEqual, API_CSP, HSTS, HSTS_PRELOAD };
