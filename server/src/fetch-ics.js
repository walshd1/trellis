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
// Address checks, DNS vetting and connection pinning are shared with every other outgoing request (src/safe-fetch.js).
const { ipBlocked, pinnedLookup, isBlocked } = require("./safe-fetch");
const { icsFetch } = require("./fetch-profiles");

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
  const safe = icsFetch(config, lookup);
  async function resolve(u, what = "calendar") {
    try { return await safe.vet(u, { what }); }
    catch (e) {
      // an address given as a number (or localhost) is refused as private. A host name that was looked up gets one answer whether it was not found or
      // resolves to a private address: else a token holder could tell which names exist inside the server's network
      if (e && e.unlisted) throw new HttpError(403, e.message);
      if (isBlocked(e)) throw new HttpError(403, "that address is on a private network");
      throw new HttpError(502, `the ${what}'s host name could not be found, or it is on a private network`);
    }
  }

  function once(u, addr, deadline, o = {}) {
    const what = o.what || "calendar", limit = o.maxBytes || maxBytes;
    return new Promise((resolveP, reject) => {
      const mod = u.protocol === "https:" ? https : http;
      const left = Math.max(1, deadline - Date.now());
      const req = mod.request({
        protocol: u.protocol, hostname: u.hostname.replace(/^\[|\]$/g, ""), port: u.port || undefined, path: u.pathname + u.search, method: "GET",
        servername: net.isIP(u.hostname) ? undefined : u.hostname,
        lookup: pinnedLookup(addr), agent: false, // pinned to the checked address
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
