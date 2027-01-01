"use strict";
/**
 * SSRF-safe outgoing HTTP for every server request to a user-supplied address (audit round 8): outgoing webhooks, the
 * Slack digest, Web Push endpoints, task-source base URLs (GitHub, GitLab, Microsoft 365, Jira, OpenProject, Azure DevOps,
 * Linear, Gitea, Redmine …), the Unsplash proxy, and — through vet()/pinnedLookup() — calendar feeds, link previews and
 * plug-in downloads (src/fetch-ics.js).
 *
 *   - only http(s), no user:password in the URL, ports 80, 443 and 1024-65535 (any port for an allow-listed host);
 *   - the host name is resolved and EVERY address it resolves to must be public: no loopback, private, link-local,
 *     CGNAT, multicast, broadcast, unspecified, documentation/benchmark ranges, IPv4-mapped / IPv4-compatible / NAT64 /
 *     6to4 forms of those, ULA / site-local IPv6 or Teredo; "localhost", *.localhost and single-label names are refused;
 *   - the connection is pinned to the checked address (the socket never resolves the name again: no DNS rebinding);
 *   - redirects: "manual" (default: a 3xx is returned as the answer and nothing else is requested), "error", or
 *     "follow" (at most 5 hops, each one checked the same way, credentials dropped when the origin changes);
 *   - a time limit and a response size limit.
 * allowHosts lists host names / addresses an operator explicitly allows even when they are private (a receiver or a
 * self-hosted tracker on the LAN, or the local fakes in the tests). The check runs on every request, so a name whose DNS
 * changes after it was saved is still refused.
 *
 * Saving an address (a webhook, the before-write hook, a task source, a Nextcloud server …) checks it with checkSaved():
 * the syntax, and an address literal or a local name ("localhost", a single label) that is private, all without DNS. A
 * host name is not looked up when it is saved (the answer would tell what an internal name resolves to); every call
 * resolves it, checks every address and pins the connection to the checked one. A call whose address is refused and one
 * whose name does not resolve or does not answer fail alike (isUnreachable(e) → one message), so neither saving nor
 * calling tells a private name from a missing one.
 *
 * limitOutgoing(list): the operator's own list of hosts this process may contact (TRELLIS_SYNC_OUTGOING_HOSTS). It is checked
 * in checkSaved() and vet(), so for every profile, redirect hop, calendar feed and mail server (test/ssrf.test.js SSRF-OUT).
 *
 * createSafeFetch(opts) → { fetch(url, init) → Response-like {status, ok, statusText, url, redirected, headers, text(),
 *   json(), arrayBuffer()}, vet(url) → {address, family}, checkSyntax(url) → URL, checkSaved(url) → URL }.
 * A refused address throws BlockedError (code ERR_SSRF_BLOCKED, status 403); a host name that cannot be resolved, a
 * refused connection or a timeout throws a TypeError("fetch failed") like global fetch.
 */
const http = require("node:http");
const { safeJsonParse } = require("./security"); // safe JSON (app/lib/sync-merge.js safeJSON)
const https = require("node:https");
const dns = require("node:dns");
const net = require("node:net");

/* ---------- address classification ---------- */
function v4Blocked(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !(n >= 0 && n <= 255))) return true;
  const [a, b, c] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 // this-network, private, loopback, multicast + reserved + broadcast
    || (a === 100 && b >= 64 && b <= 127) // CGNAT
    || (a === 169 && b === 254) // link-local (cloud metadata)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0 && (c === 0 || c === 2)) // IETF protocol assignments, TEST-NET-1
    || (a === 192 && b === 88 && c === 99) // 6to4 relay
    || (a === 198 && (b === 18 || b === 19)) // benchmarking
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113); // TEST-NET-2/3
}
function expand6(ip) {
  let s = ip.toLowerCase().split("%")[0];
  const v4 = /(?<!\d)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) { const p = v4[1].split(".").map(Number); s = s.slice(0, -v4[1].length) + ((p[0] << 8) | p[1]).toString(16) + ":" + ((p[2] << 8) | p[3]).toString(16); }
  const [h, t] = s.split("::"); const hp = h ? h.split(":") : [], tp = t !== undefined && t ? t.split(":") : [];
  const fill = t !== undefined ? Array(8 - hp.length - tp.length).fill("0") : [];
  return hp.concat(fill, tp).map(x => parseInt(x || "0", 16));
}
function v6Blocked(ip) {
  const w = expand6(ip); if (w.length !== 8 || w.some(n => !(n >= 0 && n <= 0xffff))) return true;
  const v4of = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (w.slice(0, 6).every(n => n === 0)) return true; // ::, ::1 and the deprecated IPv4-compatible ::a.b.c.d (::/96)
  if (w.slice(0, 5).every(n => n === 0) && w[5] === 0xffff) return v4Blocked(v4of(w[6], w[7])); // IPv4-mapped ::ffff:a.b.c.d
  if (w.slice(0, 4).every(n => n === 0) && w[4] === 0xffff && w[5] === 0) return true; // IPv4-translated ::ffff:0:a.b.c.d
  if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 1) return true; // local-use NAT64 64:ff9b:1::/48 (a translator on this network)
  if (w[0] === 0x64 && w[1] === 0xff9b) return v4Blocked(v4of(w[6], w[7])); // NAT64 64:ff9b::/96
  if (w[0] === 0x2002) return v4Blocked(v4of(w[1], w[2])); // 6to4
  if ((w[0] & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
  if ((w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0) return true; // link-local, site-local
  if ((w[0] & 0xff00) === 0xff00) return true; // multicast
  if (w[0] === 0x2001 && w[1] === 0xdb8) return true; // documentation
  if (w[0] === 0x2001 && w[1] < 0x200) return true; // IETF protocol assignments 2001::/23 (Teredo 2001::/32, benchmarking, ORCHID)
  if (w[0] === 0x100 && w[1] === 0 && w[2] === 0 && w[3] < 2) return true; // discard-only 100::/64, dummy prefix 100:0:0:1::/64
  if (w[0] === 0x3fff || w[0] === 0x5f00) return true; // documentation 3fff::/20, SRv6 SIDs 5f00::/16
  return false;
}
/** true when an IP address (v4 or v6) must not be contacted; anything that isn't an IP address counts as blocked. */
function ipBlocked(ip) { const f = net.isIP(ip); return f === 4 ? v4Blocked(ip) : f === 6 ? v6Blocked(ip) : true; }

class BlockedError extends Error {
  constructor(message) { super(message); this.name = "BlockedError"; this.code = "ERR_SSRF_BLOCKED"; this.status = 403; }
}
class UrlError extends Error {
  constructor(message) { super(message); this.name = "UrlError"; this.code = "ERR_SSRF_URL"; this.status = 400; }
}
const isBlocked = e => !!e && e.code === "ERR_SSRF_BLOCKED";
/** An outgoing request that got no HTTP answer: a refused (private) address, a name that does not resolve, a refused or
 *  timed-out connection (the TypeError safeFetch throws, like global fetch). Callers give all of them one message. */
const isUnreachable = e => isBlocked(e) || e instanceof TypeError;
/** vet() refused a host name after looking it up: it was not found, or it resolves to a private address (one error for both). */
const isUnknownName = e => !!e && e.byLookup === true;

/* ---------- the operator's list of hosts (docs/ASSUMED-BREACH.md stage 4) ---------- */
/** @type {{hosts: Set<string>, under: string[]}|null} null: any public host */ let only = null;
/** Let this process contact only these hosts, "host" or "*.domain" (TRELLIS_SYNC_OUTGOING_HOSTS; an empty list: any public
 *  host). One list for the process, set when the server starts, so that no profile or route can be made without it. */
function limitOutgoing(list) {
  const l = (list || []).map(h => String(h).trim().toLowerCase()).filter(Boolean);
  only = l.length ? { hosts: new Set(l.filter(h => !h.startsWith("*."))), under: l.filter(h => h.startsWith("*.")).map(h => h.slice(1)) } : null;
}
/** Throws BlockedError for a host that is not on the operator's list. Every outgoing connection of a library passes here. */
function checkListed(host) {
  const h = String(host).toLowerCase().replace(/^\[|\]$|\.$/g, "");
  if (only && !only.hosts.has(h) && !only.under.some(d => h.endsWith(d))) throw Object.assign(new BlockedError("this server may not contact that host (TRELLIS_SYNC_OUTGOING_HOSTS)"), { unlisted: true });
}
const fetchFailed = (cause, message = "fetch failed") => Object.assign(new TypeError(message), { cause });
const hostOf = u => u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
const defaultLookup = host => dns.promises.lookup(host, { all: true, verbatim: true }); // looked up at call time (tests shim it)

/** Pinned resolver for http.request: whatever name the socket asks for, it gets the checked address. */
function pinnedLookup(addr) {
  return (h, o, cb) => { if (typeof o === "function") { cb = o; o = {}; } return o && o.all ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family); };
}

/**
 * opts: allowHosts (array of host names / addresses), lookup (async host → [{address, family}]), timeoutMs (10 s),
 * maxBytes (response limit, 20 MB), redirect ("manual"), maxRedirects (5), httpsOnly (false), agent (User-Agent),
 * allowEnv (the setting named in "allow it with …" messages), own (the operator's own address, which limitOutgoing leaves alone).
 */
function createSafeFetch(opts = {}) {
  const listed = opts.own ? () => {} : checkListed;
  const lookup = opts.lookup || defaultLookup;
  const allow = new Set((opts.allowHosts || []).map(h => String(h).trim().toLowerCase().replace(/^\[|\]$/g, "")).filter(Boolean));
  const allowHint = opts.allowEnv ? ` (allow it with ${opts.allowEnv})` : "";
  const isAllowed = u => allow.has(hostOf(u));

  /** Syntax checks (no DNS) → URL. Throws UrlError (status 400). */
  function checkSyntax(raw, o = {}) {
    const what = o.what || "address";
    let u; try { u = raw instanceof URL ? new URL(raw.href) : new URL(String(raw || "").trim()); } catch { throw new UrlError(`the ${what} isn't a valid URL`); }
    const allowed = isAllowed(u);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new UrlError(`the ${what} must start with https://`);
    if (u.protocol === "http:" && (o.httpsOnly ?? opts.httpsOnly) && !allowed) throw new UrlError(`the ${what} must start with https://`);
    if (u.username || u.password) throw new UrlError(`the ${what} can't contain a user name or password`);
    const port = u.port ? +u.port : u.protocol === "https:" ? 443 : 80;
    if (!allowed && !(port === 80 || port === 443 || (port >= 1024 && port <= 65535))) throw new UrlError(`the ${what} uses a port that is not allowed`);
    return u;
  }
  /** The check when an address is saved (see the header): syntax, and a private address literal or local name refused,
   *  without looking anything up → URL. Throws UrlError or BlockedError. */
  function checkSaved(raw, o = {}) {
    const u = checkSyntax(raw, o); const host = hostOf(u); listed(host);
    if (isAllowed(u)) return u;
    if (net.isIP(host) ? ipBlocked(host) : host === "localhost" || host.endsWith(".localhost") || !host.includes(".")) throw new BlockedError(`the ${o.what || "address"} is on a private network${allowHint}`);
    return u;
  }
  const aborted = () => Object.assign(new Error("the request was aborted"), { name: "AbortError" });
  const timedOut = () => Object.assign(fetchFailed(null, "the server took too long"), { code: "ERR_SSRF_TIMEOUT" });
  /** Include DNS in the request deadline. A late resolver result is ignored; a socket is never opened from it. */
  function resolveHost(host, deadline, signal) {
    if (signal && signal.aborted) return Promise.reject(aborted());
    const left = deadline - Date.now();
    if (left <= 0) return Promise.reject(timedOut());
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, value) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        fn(value);
      };
      const onAbort = () => done(reject, aborted());
      const timer = setTimeout(() => done(reject, timedOut()), left);
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      Promise.resolve().then(() => lookup(host)).then(v => done(resolve, v), e => done(reject, e));
    });
  }

  /** Resolve the host and check every address → the address to connect to. Throws BlockedError or TypeError. */
  async function vet(raw, o = {}, deadline = Date.now() + (o.timeoutMs || opts.timeoutMs || 10000)) {
    const u = raw instanceof URL ? raw : checkSyntax(raw, o);
    const host = hostOf(u); const allowed = allow.has(host); listed(host);
    const what = o.what || "address";
    const priv = () => new BlockedError(`the ${what} is on a private network${allowHint}`);
    let addrs;
    if (net.isIP(host)) { if (!allowed && ipBlocked(host)) throw priv(); addrs = [{ address: host, family: net.isIP(host) }]; } // an address written as a number
    else {
      if (!allowed && (host === "localhost" || host.endsWith(".localhost") || !host.includes("."))) throw priv();
      // A host NAME that is not found and one that resolves to a private address throw the same error (class, message,
      // no status; byLookup), so no caller can tell a token holder which names exist inside the server's network. The
      // refusal itself is the error's cause, for the operator's log. An address written as a number, and localhost,
      // are still refused as private (BlockedError).
      const unknown = cause => Object.assign(fetchFailed(cause, `the ${what}'s host name could not be found, or it is on a private network${allowHint}`), { byLookup: true });
      try { addrs = await resolveHost(host, deadline, o.signal); } catch (e) { if (e && (e.name === "AbortError" || e.code === "ERR_SSRF_TIMEOUT")) throw e; throw unknown(e); }
      if (!Array.isArray(addrs)) addrs = addrs && addrs.address ? [addrs] : [];
      if (!addrs.length) throw unknown(null);
      if (!allowed && addrs.some(a => ipBlocked(a.address))) throw unknown(priv());
    }
    const a = addrs[0];
    return { address: a.address, family: a.family || net.isIP(a.address) };
  }

  function once(u, addr, init, deadline, signal) {
    return new Promise((resolve, reject) => {
      const mod = u.protocol === "https:" ? https : http;
      const left = Math.max(1, deadline - Date.now());
      const body = init.body == null ? null : Buffer.isBuffer(init.body) ? init.body : init.body instanceof Uint8Array ? Buffer.from(init.body) : Buffer.from(String(init.body));
      const headers = {};
      const src = init.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : init.headers || {};
      for (const [k, v] of Object.entries(src)) if (v != null) headers[k] = String(v);
      if (!Object.keys(headers).some(k => k.toLowerCase() === "user-agent")) headers["User-Agent"] = opts.agent || "TrellisSync";
      if (!Object.keys(headers).some(k => k.toLowerCase() === "accept-encoding")) headers["Accept-Encoding"] = "identity";
      for (const k of Object.keys(headers)) if (/^content-length$/i.test(k)) delete headers[k];
      if (body) headers["Content-Length"] = String(body.length);
      let settled = false;
      const done = (fn, v) => { if (!settled) { settled = true; clearTimeout(timer); if (signal) signal.removeEventListener("abort", onAbort); fn(v); } };
      const req = mod.request({
        protocol: u.protocol, hostname: hostOf(u), port: u.port || undefined, path: u.pathname + u.search, method: (init.method || "GET").toUpperCase(),
        servername: net.isIP(hostOf(u)) ? undefined : hostOf(u), lookup: pinnedLookup(addr), headers, agent: false,
      }, res => {
        const chunks = []; let n = 0;
        res.on("data", c => { n += c.length; if (n > (init.maxBytes || opts.maxBytes || 20 * 1024 * 1024)) { res.destroy(); done(reject, fetchFailed(null, "the answer is too large")); return; } chunks.push(c); });
        res.on("end", () => done(resolve, { status: res.statusCode, statusText: res.statusMessage || "", headers: res.headers, body: Buffer.concat(chunks) }));
        res.on("error", e => done(reject, fetchFailed(e)));
        res.on("aborted", () => done(reject, fetchFailed(null)));
      });
      const timer = setTimeout(() => { req.destroy(); done(reject, fetchFailed(null, "the server took too long")); }, left);
      const onAbort = () => { req.destroy(); done(reject, Object.assign(new Error("the request was aborted"), { name: "AbortError" })); };
      if (signal) { if (signal.aborted) return onAbort(); signal.addEventListener("abort", onAbort, { once: true }); }
      req.on("error", e => done(reject, fetchFailed(e)));
      if (body) req.write(body);
      req.end();
    });
  }

  function response(r, url, redirected) {
    const headers = new Headers();
    for (const [k, v] of Object.entries(r.headers || {})) { if (v == null) continue; if (Array.isArray(v)) v.forEach(x => headers.append(k, String(x))); else headers.set(k, String(v)); }
    const buf = r.body; let used = false;
    const take = () => { if (used) throw new TypeError("body used already"); used = true; return buf; };
    return {
      status: r.status, ok: r.status >= 200 && r.status < 300, statusText: r.statusText, url, redirected, headers, type: "basic",
      get bodyUsed() { return used; },
      text: async () => take().toString("utf8"),
      json: async () => safeJsonParse(take().toString("utf8"), { maxDepth: 64 }),
      arrayBuffer: async () => { const b = take(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    };
  }

  /** fetch()-compatible: init {method, headers, body, redirect, signal, timeoutMs, maxBytes, httpsOnly}. */
  async function safeFetch(raw, init = {}) {
    if (raw && typeof raw === "object" && !(raw instanceof URL) && raw.url) raw = raw.url;
    const mode = init.redirect || opts.redirect || "manual";
    const max = init.maxRedirects ?? opts.maxRedirects ?? 5;
    const deadline = Date.now() + (init.timeoutMs || opts.timeoutMs || 10000);
    let u; try { u = checkSyntax(raw, init); } catch (e) { throw fetchFailed(e, e.message); }
    let cur = Object.assign({}, init, { method: (init.method || "GET").toUpperCase() });
    for (let hop = 0; ; hop++) {
      const addr = await vet(u, init, deadline);
      if (init.signal && init.signal.aborted) throw aborted();
      if (Date.now() >= deadline) throw timedOut();
      const r = await once(u, addr, cur, deadline, init.signal);
      const loc = r.headers && r.headers.location;
      if (!(r.status >= 300 && r.status < 400 && loc && r.status !== 304) || mode === "manual") return response(r, u.href, hop > 0);
      if (mode === "error") throw fetchFailed(null, "the server answered with a redirect");
      if (hop >= max) throw fetchFailed(null, "the server redirected too often");
      let next; try { next = checkSyntax(new URL(loc, u), init); } catch (e) { throw fetchFailed(e, "the server sent a redirect that can't be followed"); }
      if (r.status === 303 || ((r.status === 301 || r.status === 302) && cur.method === "POST")) {
        cur = Object.assign({}, cur, { method: cur.method === "HEAD" ? "HEAD" : "GET", body: null });
        const h = Object.assign({}, cur.headers instanceof Headers ? Object.fromEntries(cur.headers.entries()) : cur.headers);
        for (const k of Object.keys(h)) if (/^content-/i.test(k)) delete h[k];
        cur.headers = h;
      }
      if (next.origin !== u.origin) { // credentials never travel to another origin
        // a body kept by a 307 / 308 may carry a credential (Phabricator's api.token is a form field): not to another site
        if (cur.body != null && cur.body !== "") throw fetchFailed(null, "the server redirected a request with a body to another site");
        const h = Object.assign({}, cur.headers instanceof Headers ? Object.fromEntries(cur.headers.entries()) : cur.headers);
        for (const k of Object.keys(h)) if (/^(authorization|cookie|proxy-authorization|private-token|x-api-key|x-redmine-api-key|x-bugzilla-api-key|shortcut-token)$/i.test(k)) delete h[k];
        cur.headers = h;
      }
      u = next;
    }
  }
  return { fetch: safeFetch, vet, checkSyntax, checkSaved, isAllowed };
}

module.exports = { createSafeFetch, limitOutgoing, checkListed, ipBlocked, pinnedLookup, BlockedError, UrlError, isBlocked, isUnreachable, isUnknownName };
