"use strict";
/**
 * Calendar feed fetch for the web app (GET /v1/fetch-ics?url=…, full bearer token only).
 *
 * Many calendar hosts send no CORS headers, so a browser page cannot read their .ics feeds. The app then asks the
 * user's own sync server to fetch the feed. The fetch is SSRF-safe:
 *   - only http(s) (webcal:// is read as https://), no user:password in the URL, ports 80, 443 and 1024-65535;
 *   - every address the host name resolves to must be public (no loopback, private, link-local, CGNAT, multicast,
 *     unspecified, documentation/benchmark ranges, IPv4-mapped/NAT64 forms of those, or ULA/site-local IPv6);
 *     the connection is pinned to the checked address (no DNS-rebinding window);
 *   - at most 3 redirects, each checked the same way;
 *   - time limit (config.icsFetchTimeoutMs, default 10 s) and size limit (config.icsFetchMaxBytes, default 5 MB);
 *   - the body must be an iCalendar (BEGIN:VCALENDAR) document; only text/calendar is returned.
 * config.icsFetchAllowHosts lists host names/addresses an operator explicitly allows even when private (tests, a
 * calendar on the same LAN). config.icsFetch === false turns the endpoint off.
 * fetchText(url, {accept, maxBytes, what, types}) is the same SSRF-safe fetch for other text documents (wave 9: link previews,
 * src/link-preview.js); `types` lists acceptable content types (regexes) and `what` names the thing in error messages.
 */
const http = require("node:http");
const https = require("node:https");
const dns = require("node:dns");
const net = require("node:net");
const { HttpError } = require("./http-util");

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
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) { const p = v4[1].split(".").map(Number); s = s.slice(0, -v4[1].length) + ((p[0] << 8) | p[1]).toString(16) + ":" + ((p[2] << 8) | p[3]).toString(16); }
  const [h, t] = s.split("::"); const hp = h ? h.split(":") : [], tp = t !== undefined && t ? t.split(":") : [];
  const fill = t !== undefined ? Array(8 - hp.length - tp.length).fill("0") : [];
  return hp.concat(fill, tp).map(x => parseInt(x || "0", 16));
}
function v6Blocked(ip) {
  const w = expand6(ip); if (w.length !== 8 || w.some(n => !(n >= 0 && n <= 0xffff))) return true;
  const v4of = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (w.slice(0, 7).every(n => n === 0)) return true; // :: and ::1 (and ::/96 compat)
  if (w.slice(0, 5).every(n => n === 0) && w[5] === 0xffff) return v4Blocked(v4of(w[6], w[7])); // ::ffff:a.b.c.d
  if (w[0] === 0x64 && w[1] === 0xff9b) return v4Blocked(v4of(w[6], w[7])); // NAT64
  if (w[0] === 0x2002) return v4Blocked(v4of(w[1], w[2])); // 6to4
  if ((w[0] & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
  if ((w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0) return true; // link-local, site-local
  if ((w[0] & 0xff00) === 0xff00) return true; // multicast
  if (w[0] === 0x2001 && w[1] === 0xdb8) return true; // documentation
  if (w[0] === 0x2001 && w[1] === 0) return true; // Teredo
  if (w[0] === 0x100 && w[1] === 0 && w[2] === 0 && w[3] === 0) return true; // discard-only
  return false;
}
function ipBlocked(ip) { const f = net.isIP(ip); return f === 4 ? v4Blocked(ip) : f === 6 ? v6Blocked(ip) : true; }

/** Validate a feed URL → URL object, or throw HttpError(400). */
function checkUrl(raw, what = "calendar") {
  let s = String(raw || "").trim();
  if (!s) throw new HttpError(400, `send the ${what} address as ?url=`);
  if (s.length > 4000) throw new HttpError(400, "the address is too long");
  s = s.replace(/^webcal:\/\//i, "https://");
  let u; try { u = new URL(s); } catch (e) { throw new HttpError(400, "that isn't a valid address"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new HttpError(400, `only http:// and https:// ${what} addresses can be fetched`);
  if (u.username || u.password) throw new HttpError(400, "addresses with a user name or password are not fetched");
  const port = u.port ? +u.port : u.protocol === "https:" ? 443 : 80;
  if (!(port === 80 || port === 443 || (port >= 1024 && port <= 65535))) throw new HttpError(400, "that port is not allowed");
  return u;
}

function createIcsFetcher(config = {}, deps = {}) {
  const lookup = deps.lookup || ((host) => dns.promises.lookup(host, { all: true, verbatim: true }));
  const timeoutMs = config.icsFetchTimeoutMs || 10000;
  const maxBytes = config.icsFetchMaxBytes || 5 * 1024 * 1024;
  const allow = new Set((config.icsFetchAllowHosts || []).map(h => String(h).toLowerCase()));

  async function resolve(u, what = "calendar") {
    const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    const allowed = allow.has(host);
    let addrs;
    if (net.isIP(host)) addrs = [{ address: host, family: net.isIP(host) }];
    else {
      if (host === "localhost" || host.endsWith(".localhost") || !host.includes(".")) { if (!allowed) throw new HttpError(403, "that address is on a private network"); }
      try { addrs = await lookup(host); } catch (e) { throw new HttpError(502, `the ${what}'s host name could not be found`); }
    }
    if (!addrs || !addrs.length) throw new HttpError(502, `the ${what}'s host name could not be found`);
    if (!allowed && addrs.some(a => ipBlocked(a.address))) throw new HttpError(403, "that address is on a private network");
    return addrs[0];
  }

  function once(u, addr, deadline, o = {}) {
    const what = o.what || "calendar", limit = o.maxBytes || maxBytes;
    return new Promise((resolveP, reject) => {
      const mod = u.protocol === "https:" ? https : http;
      const left = Math.max(1, deadline - Date.now());
      const req = mod.request({
        protocol: u.protocol, hostname: u.hostname.replace(/^\[|\]$/g, ""), port: u.port || undefined, path: u.pathname + u.search, method: "GET",
        servername: net.isIP(u.hostname) ? undefined : u.hostname,
        lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family)), // pinned
        headers: { Accept: o.accept || "text/calendar, text/plain;q=0.8, */*;q=0.5", "User-Agent": o.agent || "TrellisSync-calendar-fetch", "Accept-Encoding": "identity" },
        timeout: left,
      }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolveP({ redirect: res.headers.location }); }
        if (res.statusCode !== 200) { res.resume(); return reject(new HttpError(502, `the ${what}'s server answered HTTP ${res.statusCode}`)); }
        const ctype = String(res.headers["content-type"] || "");
        if (o.types && !o.types.some(re => re.test(ctype))) { res.destroy(); return reject(new HttpError(422, `that address did not return a ${what}`)); }
        const len = +res.headers["content-length"]; if (len > limit) { if (o.truncate) { /* read only the first part */ } else { res.destroy(); return reject(new HttpError(413, `the ${what} is too large`)); } }
        const chunks = []; let n = 0; let done = false;
        const finish = () => { if (done) return; done = true; resolveP({ body: Buffer.concat(chunks).toString(o.encoding || "utf8"), contentType: ctype }); /* w10i: encoding "base64" for plug-in ZIPs */ };
        res.on("data", c => { if (done) return; n += c.length; if (n > limit) { if (o.truncate) { chunks.push(c.subarray(0, c.length - (n - limit))); res.destroy(); finish(); return; } res.destroy(); reject(new HttpError(413, `the ${what} is too large`)); return; } chunks.push(c); });
        res.on("end", finish);
        res.on("error", reject);
      });
      const timer = setTimeout(() => { req.destroy(new HttpError(504, `the ${what}'s server took too long`)); }, left);
      req.on("timeout", () => req.destroy(new HttpError(504, `the ${what}'s server took too long`)));
      req.on("error", e => reject(e instanceof HttpError ? e : new HttpError(502, `the ${what} could not be downloaded`)));
      req.on("close", () => clearTimeout(timer));
      req.end();
    });
  }

  /** SSRF-safe GET of a text document → {body, url (after redirects), contentType}. Throws HttpError. */
  async function fetchText(raw, o = {}) {
    const what = o.what || "calendar";
    const deadline = Date.now() + (o.timeoutMs || timeoutMs);
    let u = checkUrl(raw, what);
    for (let hop = 0; hop <= 3; hop++) {
      const addr = await resolve(u, what);
      const r = await once(u, addr, deadline, o);
      if (r.redirect) {
        if (hop === 3) throw new HttpError(502, `the ${what}'s server redirected too often`);
        let next; try { next = new URL(r.redirect, u); } catch (e) { throw new HttpError(502, `the ${what}'s server sent a bad redirect`); }
        u = checkUrl(next.href, what); continue;
      }
      return { body: r.body, url: u.href, contentType: r.contentType || "" };
    }
    throw new HttpError(502, `the ${what} could not be downloaded`);
  }
  /** Fetch a feed → iCalendar text. Throws HttpError. */
  async function fetchIcs(raw) {
    if (config.icsFetch === false) throw new HttpError(404, "calendar fetching is turned off on this server");
    const r = await fetchText(raw, { what: "calendar" });
    const text = r.body.replace(/^\ufeff/, "");
    if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) throw new HttpError(422, "that address did not return a calendar (.ics)");
    return text;
  }
  return { fetchIcs, fetchText, checkUrl, ipBlocked };
}

module.exports = { createIcsFetcher, ipBlocked, checkUrl };
