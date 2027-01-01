"use strict";
/**
 * Network helpers shared by the cluster components (package o-scale; docs/SCALING-PLAN.md step 2, docs/OPERATIONS.md
 * "Cluster", docs/SECURITY-MODEL.md "Cluster"). Node built-ins only.
 *
 * The node token (TRELLIS_PROXY_NODE_TOKEN) is the one secret the routing proxies, the nodes and the control node share.
 * It travels in the X-Trellis-Node-Token header (proxied client requests) or as Authorization: Bearer (the internal
 * /_cluster/ and control APIs, the scoped replica API of a move). nodeTokenOk compares in constant time. plainHttpOk says
 * whether a request may present it without TLS: over TLS always; over plain http only from a loopback or private address
 * (RFC 1918, 100.64/10 shared, IPv6 ULA fc00::/7 and link-local), unless TRELLIS_CLUSTER_ALLOW_HTTP=1.
 *
 * request(url, {method, token, body, headers, timeoutMs, agent}) → {status, headers, json, text}: one JSON request with
 * keep-alive agents per origin (agentFor), a timeout, and an answer bounded to 32 MB. readNdjson(url, opts, onLine) streams
 * an NDJSON answer line by line. Tests: test/cluster-unit.test.js.
 */
const { dropTrailingSlash } = require("../http-util");
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const { safeEqual, safeJsonParse } = require("../security");

const NODE_HEADER = "x-trellis-node-token";
const agents = new Map();
let caCache;
/** The extra CA certificates for https upstreams (TRELLIS_CLUSTER_CA_FILE), read once; undefined when unset. */
function clusterCa() {
  if (caCache !== undefined) return caCache || undefined;
  const f = process.env.TRELLIS_CLUSTER_CA_FILE;
  try { caCache = f ? fs.readFileSync(f) : null; } catch (e) { caCache = null; }
  return caCache || undefined;
}
/** A keep-alive agent for an origin (one per origin and purpose; opts: {maxSockets}). */
function agentFor(origin, opts = {}) {
  const key = origin + "|" + (opts.stream ? "stream" : opts.maxSockets || 0);
  let a = agents.get(key);
  if (!a) {
    // opts.stream: long-lived requests (event streams, long polls) get their own agent without a socket cap or reuse, so
    // they can never fill the pooled agent and stall ordinary requests behind them (o-scale benchmark: 5,000 streams)
    const o = opts.stream ? { keepAlive: false, maxSockets: Infinity } : { keepAlive: true, keepAliveMsecs: 1000, maxSockets: opts.maxSockets || 256, maxFreeSockets: Math.min(64, opts.maxSockets || 256), scheduling: "lifo", timeout: 120000 };
    a = /^https:/.test(origin) ? new https.Agent(Object.assign({ ca: clusterCa() }, o)) : new http.Agent(o);
    agents.set(key, a);
  }
  return a;
}
/** Close every keep-alive agent (shutdown, tests). */
function closeAgents() { for (const a of agents.values()) a.destroy(); agents.clear(); }

/** Whether ip is loopback or private (see the header). */
function isPrivateIp(ip) {
  let s = String(ip || "").trim().replace(/^\[|\]$/g, "").replace(/%(?<!%.*?%).*$/, "").toLowerCase();
  const m4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s); if (m4) s = m4[1];
  const p = s.split(".").map(Number);
  if (p.length === 4 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    return p[0] === 127 || p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || (p[0] === 169 && p[1] === 254);
  }
  if (s === "::1") return true;
  return /^f[cd][0-9a-f]{2}:/.test(s) || /^fe[89ab][0-9a-f]:/.test(s);
}
/** Whether the node token may arrive over this request's transport (see the header). */
function plainHttpOk(req, config) {
  if (req.socket && req.socket.encrypted) return true;
  const c = config.cluster || config;
  if (c && c.allowHttp) return true;
  return isPrivateIp(req.socket && req.socket.remoteAddress);
}
/** Constant-time check of a presented node token against the configured one ("" never matches). */
function nodeTokenOk(presented, token) {
  if (!token || typeof presented !== "string" || presented.length < 32 || presented.length > 512) return false;
  return safeEqual(presented, token);
}
/** The bearer value of a request, or null. */
function bearerOf(req) { const m = /^Bearer\s+(\S{1,600})\s*$/.exec(req.headers.authorization || ""); return m ? m[1] : null; }

/**
 * One request → {status, headers, json, text}. opts: {method (GET), token (sent as Bearer), body (JSON-encoded unless a
 * Buffer or string), headers, timeoutMs (10000), maxBytes (32 MB)}. Network errors and time-outs reject with code
 * "unreachable" / "timeout".
 */
function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(url); } catch (e) { reject(Object.assign(new Error("bad url"), { code: "bad_url" })); return; }
    const mod = u.protocol === "https:" ? https : http;
    const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    let payload = null;
    if (opts.body !== undefined) {
      payload = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body));
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
      headers["Content-Length"] = String(payload.length);
    }
    const max = opts.maxBytes || 32 * 1024 * 1024;
    const req = mod.request(u, { method: opts.method || (payload ? "POST" : "GET"), headers, agent: opts.agent || agentFor(u.origin), ca: u.protocol === "https:" ? clusterCa() : undefined }, res => {
      const chunks = []; let size = 0;
      res.on("data", c => { size += c.length; if (size > max) { req.destroy(Object.assign(new Error("answer too large"), { code: "too_large" })); return; } chunks.push(c); });
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8"); let json = null;
        try { json = text ? safeJsonParse(text, { maxBytes: 1 << 30, maxNodes: 1e8 }) : null; } catch (e) { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, json, text });
      });
      res.on("error", e => reject(Object.assign(e, { code: e.code || "unreachable" })));
    });
    const t = setTimeout(() => req.destroy(Object.assign(new Error("timed out"), { code: "timeout" })), opts.timeoutMs || 10000);
    req.on("error", e => { clearTimeout(t); reject(Object.assign(new Error(e.code === "timeout" ? "timed out" : "unreachable: " + (e.code || e.message)), { code: e.code === "timeout" ? "timeout" : "unreachable" })); });
    req.on("close", () => clearTimeout(t));
    if (opts.signal) opts.signal.addEventListener("abort", () => req.destroy(Object.assign(new Error("aborted"), { code: "aborted" })), { once: true });
    req.end(payload || undefined);
  });
}
/** Stream an NDJSON answer: onLine(object) for each line (awaited, in order). opts as request(); maxLine 64 KB. → status. */
function readNdjson(url, opts, onLine) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === "https:" ? https : http;
    const headers = Object.assign({ Accept: "application/x-ndjson" }, opts.headers || {});
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    const req = mod.request(u, { method: "GET", headers, agent: agentFor(u.origin), ca: u.protocol === "https:" ? clusterCa() : undefined }, async res => {
      if (res.statusCode !== 200) { res.resume(); resolve(res.statusCode); return; }
      let buf = ""; const max = opts.maxLine || 64 * 1024;
      res.setEncoding("utf8");
      try {
        for await (const chunk of res) {
          buf += chunk; let i;
          while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) await onLine(safeJsonParse(line, { maxDepth: 8 })); }
          if (buf.length > max) throw new Error("line too long");
        }
        if (buf.trim()) await onLine(safeJsonParse(buf, { maxDepth: 8 }));
        resolve(200);
      } catch (e) { req.destroy(); reject(e); }
    });
    const t = setTimeout(() => req.destroy(new Error("timed out")), opts.timeoutMs || 120000);
    req.on("error", e => { clearTimeout(t); reject(e); });
    req.on("close", () => clearTimeout(t));
    req.end();
  });
}
/** Strict HTTP(S) node base address, without credentials, query or fragment; null if invalid. */
function canonicalNodeBase(raw) {
  if (typeof raw !== "string" || /[\u0000-\u0020\u007f\\?#]/.test(raw)) return null;
  const authority = /^https?:\/\/([^/]+)(?:\/|$)/i.exec(raw);
  if (!authority || authority[1].includes("@")) return null;
  let u; try { u = new URL(raw); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  return u.origin + dropTrailingSlash(u.pathname);
}
/** Resolve a move source to the canonical URL of a listed node or standby, never the caller's original address.
 * Private cluster addresses are intentional; the authenticated node roster is the destination trust boundary.
 * Tests: test/cluster-unit.test.js (O-UN-12). */
function resolveKnownSource(from, nodes) {
  const want = canonicalNodeBase(from);
  if (!want) return null;
  for (const n of nodes || []) if (n) {
    const primary = canonicalNodeBase(n.url), standby = canonicalNodeBase(n.standby);
    if (primary === want) return primary;
    if (standby === want) return standby;
  }
  return null;
}
function knownSource(from, nodes) { return resolveKnownSource(from, nodes) !== null; }

module.exports = { NODE_HEADER, agentFor, closeAgents, isPrivateIp, plainHttpOk, nodeTokenOk, bearerOf, request, readNdjson, clusterCa, canonicalNodeBase, resolveKnownSource, knownSource };
