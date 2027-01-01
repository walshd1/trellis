"use strict";
/**
 * Link previews for the app's link cards (GET /v1/link-preview?url=…, wave 9; AppFlowy "link preview card").
 *
 * Fetches the page with the same SSRF-safe fetch as calendar feeds (src/fetch-ics.js: public addresses only, pinned
 * connection, checked redirects, time limit), reads at most the first 512 KB of an HTML document and returns
 * {url, title, description, image, siteName} from Open Graph / Twitter card / <title> / meta description tags.
 * The image is only an absolute http(s) address (the app shows https ones); nothing else of the page is returned.
 * Results are cached in memory for an hour (200 entries), per account. config.linkPreview === false turns the endpoint off.
 */
const { HttpError } = require("./http-util");

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = s => String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
  if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return Object.hasOwn(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
});
const clean = (s, max) => decode(String(s || "").slice(0, max * 8)).split(/<[^<>]*>/).join("") /* cut first; [^<>] keeps a run of "<" linear */.replace(/\s+/g, " ").trim().slice(0, max);

/** HTML → {title, description, image, siteName} (pure; exported for tests). */
function parsePreview(html, baseUrl) {
  const head = String(html || "").slice(0, 512 * 1024);
  const metas = {};
  const tagRe = /<meta\b[^<>]*>/gi; let m;
  while ((m = tagRe.exec(head))) {
    if (m[0].length > 4096) continue; // no real meta tag is this long; the attribute scan below stays cheap
    const attrs = {}; const aRe = /(?<![a-zA-Z:-])([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g; let a;
    while ((a = aRe.exec(m[0]))) attrs[a[1].toLowerCase()] = a[3] ?? a[4] ?? a[5] ?? "";
    const key = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase();
    if (key && attrs.content !== undefined && !(key in metas)) metas[key] = attrs.content;
  }
  // <title>: found with indexOf, not a lazy regex (many "<title" with no "</title>" made that quadratic)
  const to = /<title\b/i.exec(head); const tg = to ? head.indexOf(">", to.index) : -1;
  const tc = /<\/title>/ig; tc.lastIndex = tg + 1; const te = tg < 0 ? null : tc.exec(head);
  const t = te ? [null, head.slice(tg + 1, te.index)] : null;
  const abs = u => { try { const x = new URL(decode(u).trim(), baseUrl); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; } };
  const image = metas["og:image:secure_url"] || metas["og:image"] || metas["og:image:url"] || metas["twitter:image"] || metas["twitter:image:src"] || metas.image || "";
  let site = metas["og:site_name"] || metas["application-name"] || "";
  if (!site) { try { site = new URL(baseUrl).hostname.replace(/^www\./, ""); } catch (e) { site = ""; } }
  return {
    title: clean(metas["og:title"] || metas["twitter:title"] || (t && t[1]) || "", 300),
    description: clean(metas["og:description"] || metas["twitter:description"] || metas.description || "", 500),
    image: image ? abs(image).slice(0, 2000) : "",
    siteName: clean(site, 100),
  };
}

function createLinkPreview(config, fetcher) {
  const cache = new Map(); const TTL = 3600 * 1000;
  /** scope: the account asking (NET-03: one account's cache never answers another's, so a fast answer can't tell an account
   *  which addresses someone else on the server previewed). */
  async function preview(raw, scope = "") {
    if (config.linkPreview === false) throw new HttpError(404, "link previews are turned off on this server");
    const url = String(raw || "").trim(); const key = scope + " " + url;
    const hit = cache.get(key); if (hit && Date.now() - hit.at < TTL) return hit.v;
    const r = await fetcher.fetchText(url, { what: "web page", accept: "text/html, application/xhtml+xml;q=0.9, */*;q=0.1", agent: "TrellisSync-link-preview", maxBytes: 512 * 1024, truncate: true, types: [/text\/html/i, /application\/xhtml\+xml/i], timeoutMs: Math.min(config.icsFetchTimeoutMs || 10000, 8000) });
    const v = Object.assign({ url: r.url }, parsePreview(r.body, r.url));
    cache.set(key, { v, at: Date.now() });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return v;
  }
  return { preview };
}

module.exports = { createLinkPreview, parsePreview };
