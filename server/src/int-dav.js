"use strict";
/**
 * WebDAV / CalDAV client for the sync server's outgoing calendar and file connections (wave Q: Nextcloud, Open-Xchange /
 * OX App Suite and any other CalDAV server). Written from RFC 4918 (WebDAV), RFC 4791 (CalDAV), RFC 6578 (sync-collection),
 * RFC 6764 (/.well-known/caldav) and RFC 5397 (current-user-principal). The task / event mapping itself is src/caldav.js
 * (taskToIcs, icsToFields), the same one Trellis's own CalDAV endpoint uses.
 *
 * XML: parseXml() is a small linear scanner (indexOf, no backtracking patterns): elements, attributes, namespaces with XML
 * scoping, text and CDATA. DOCTYPE and entity declarations are refused (no entity expansion at all), and size, depth and node
 * counts are capped. Only the five predefined entities and numeric references are decoded.
 *
 * createDavClient({fetch, auth: {user, pass}, maxItems}) → {
 *   discover(startUrl) → {principal, home, calendars: [{url, name, comps, ctag, syncToken, color}]},
 *   calendars(homeUrl), syncCollection(url, token) → {changed: [{href, etag}], removed: [href], token},
 *   query(url, comp, {range, data}) → [{href, etag, data}], multiget(url, hrefs) → [{href, etag, data}],
 *   get(url) → {status, etag, data}, put(url, text, {etag, create}) → {etag}, remove(url, etag),
 *   list(folderUrl) → [{href, name, dir, size, type, mtime, fileid}], getFile(url) → {type, body: Buffer}, putFile(url, body, type),
 *   mkcol(url), propfind(url, depth, propsXml) → responses }.
 * A conflict (412) throws {code: "conflict", status: 412}; an invalid sync token throws {code: "sync_token"}; other HTTP
 * failures throw {code: "dav_http", status}. Every request goes through the fetch it is given (src/safe-fetch.js in the app).
 */

const { dropTrailingSlash } = require("./http-util");

const NS = { d: "DAV:", c: "urn:ietf:params:xml:ns:caldav", cs: "http://calendarserver.org/ns/", ic: "http://apple.com/ns/ical/", oc: "http://owncloud.org/ns", nc: "http://nextcloud.org/ns" };
const MAX_XML = 8 * 1024 * 1024, MAX_DEPTH = 64, MAX_NODES = 200000;

class DavError extends Error { constructor(code, message, status) { super(message || code); this.code = code; if (status) this.status = status; } }

/* ---------------- XML ---------------- */
const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
/** Decode the predefined entities and numeric character references (anything else stays as written). */
function decodeEntities(s) {
  if (s.indexOf("&") < 0) return s;
  let out = "", i = 0;
  while (i < s.length) {
    const a = s.indexOf("&", i); if (a < 0) { out += s.slice(i); break; }
    out += s.slice(i, a);
    const b = s.indexOf(";", a); if (b < 0 || b - a > 12) { out += "&"; i = a + 1; continue; }
    const name = s.slice(a + 1, b); let rep = null;
    if (Object.hasOwn(ENT, name)) rep = ENT[name];
    else if (name[0] === "#") { const n = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10); if (Number.isInteger(n) && n > 0 && n <= 0x10ffff) rep = String.fromCodePoint(n); }
    if (rep === null) { out += "&"; i = a + 1; continue; }
    out += rep; i = b + 1;
  }
  return out;
}
const isSpace = c => c === " " || c === "\t" || c === "\n" || c === "\r";
/** Split a start tag's inside ("d:prop xmlns:d='DAV:' a=\"1\"") into its name and attributes. */
function tagParts(inner) {
  let i = 0; while (i < inner.length && !isSpace(inner[i])) i++;
  const name = inner.slice(0, i); const attrs = {};
  while (i < inner.length) {
    while (i < inner.length && isSpace(inner[i])) i++;
    const eq = inner.indexOf("=", i); if (eq < 0) break;
    const key = inner.slice(i, eq).trim(); let j = eq + 1;
    while (j < inner.length && isSpace(inner[j])) j++;
    const q = inner[j]; if (q !== '"' && q !== "'") break;
    const end = inner.indexOf(q, j + 1); if (end < 0) break;
    if (key) attrs[key] = decodeEntities(inner.slice(j + 1, end));
    i = end + 1;
  }
  return { name, attrs };
}
/** Parse XML text → the root element {ns, name, attrs, children, text}. Throws DavError("bad_xml"). */
function parseXml(text) {
  const s = String(text || "");
  if (s.length > MAX_XML) throw new DavError("bad_xml", "the XML answer is too large");
  const root = { ns: null, name: "#root", attrs: {}, children: [], text: "" };
  const stack = [{ el: root, scope: { xml: "http://www.w3.org/XML/1998/namespace" } }];
  let i = 0, nodes = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    const top = stack[stack.length - 1];
    if (lt < 0) { top.el.text += decodeEntities(s.slice(i)); break; }
    if (lt > i) top.el.text += decodeEntities(s.slice(i, lt));
    if (s.startsWith("<!--", lt)) { const e = s.indexOf("-->", lt + 4); if (e < 0) throw new DavError("bad_xml", "unclosed comment"); i = e + 3; continue; }
    if (s.startsWith("<![CDATA[", lt)) { const e = s.indexOf("]]>", lt + 9); if (e < 0) throw new DavError("bad_xml", "unclosed CDATA"); top.el.text += s.slice(lt + 9, e); i = e + 3; continue; }
    if (s.startsWith("<!", lt)) throw new DavError("bad_xml", "DOCTYPE and entity declarations are not accepted");
    if (s.startsWith("<?", lt)) { const e = s.indexOf("?>", lt + 2); if (e < 0) throw new DavError("bad_xml", "unclosed declaration"); i = e + 2; continue; }
    const gt = s.indexOf(">", lt + 1); if (gt < 0) throw new DavError("bad_xml", "unclosed tag");
    let inner = s.slice(lt + 1, gt); i = gt + 1;
    if (inner[0] === "/") { if (stack.length > 1) stack.pop(); continue; }
    const selfClose = inner.endsWith("/"); if (selfClose) inner = inner.slice(0, -1);
    if (++nodes > MAX_NODES) throw new DavError("bad_xml", "the XML answer has too many elements");
    const { name, attrs } = tagParts(inner);
    const scope = Object.assign({}, top.scope);
    for (const [k, v] of Object.entries(attrs)) { if (k === "xmlns") scope[""] = v; else if (k.startsWith("xmlns:")) scope[k.slice(6)] = v; }
    const c = name.indexOf(":");
    const el = { ns: c > 0 ? (scope[name.slice(0, c)] || null) : (scope[""] || null), name: c > 0 ? name.slice(c + 1) : name, attrs, children: [], text: "" };
    top.el.children.push(el);
    if (!selfClose) { if (stack.length > MAX_DEPTH) throw new DavError("bad_xml", "the XML answer is nested too deeply"); stack.push({ el, scope }); }
  }
  return root.children[0] || root;
}
const kids = (el, ns, name) => (el && el.children ? el.children.filter(c => c.name === name && (ns == null || c.ns === ns)) : []);
const kid = (el, ns, name) => kids(el, ns, name)[0] || null;
/** Every descendant element with that namespace and name (depth-first). */
function descendants(el, ns, name, out = []) { for (const c of (el && el.children) || []) { if (c.name === name && (ns == null || c.ns === ns)) out.push(c); descendants(c, ns, name, out); } return out; }
const textOf = el => (el ? (el.text + el.children.map(textOf).join("")).trim() : "");
const statusCode = s => { const m = /\s(\d{3})(?:\s|$)/.exec(String(s || "")); return m ? +m[1] : 0; };

/** A multistatus body → [{href, status, props: {"ns|name": element}, missing: ["ns|name"]}]. */
function parseMultistatus(xml) {
  const root = parseXml(xml);
  if (!(root.name === "multistatus" && root.ns === NS.d)) throw new DavError("bad_xml", "not a WebDAV multistatus answer");
  const out = [];
  for (const r of kids(root, NS.d, "response")) {
    const href = textOf(kid(r, NS.d, "href")); if (!href) continue;
    const props = {}, missing = [];
    for (const ps of kids(r, NS.d, "propstat")) {
      const code = statusCode(textOf(kid(ps, NS.d, "status")));
      for (const p of (kid(ps, NS.d, "prop") || { children: [] }).children) { const k = `${p.ns}|${p.name}`; if (code >= 200 && code < 300) props[k] = p; else missing.push(k); }
    }
    out.push({ href, status: statusCode(textOf(kid(r, NS.d, "status"))) || 200, props });
  }
  const tok = kid(root, NS.d, "sync-token");
  out.syncToken = tok ? textOf(tok) : null;
  return out;
}
const P = (r, ns, name) => r.props[`${ns}|${name}`] || null;
const xmlEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------------- client ---------------- */
function createDavClient({ fetch: f, auth, maxItems = 5000 }) {
  if (typeof f !== "function") throw new Error("createDavClient needs fetch");
  const authH = auth && auth.user ? { Authorization: "Basic " + Buffer.from(`${auth.user}:${auth.pass || ""}`).toString("base64") } : {};
  async function req(url, method, { headers = {}, body, ok = [200, 201, 204, 207] } = {}) {
    const r = await f(url, { method, headers: Object.assign({ "OCS-APIRequest": "true" }, authH, headers), body });
    if (r.status === 412) throw new DavError("conflict", "the item changed on the server", 412);
    if (r.status === 401 || (r.status === 403 && method !== "REPORT")) throw new DavError(r.status === 401 ? "needs_reauth" : "forbidden", r.status === 401 ? "the server refused the saved credentials" : "the server refused the request", r.status);
    if (!ok.includes(r.status)) { const t = await r.text().catch(() => ""); const e = new DavError("dav_http", `the server answered ${r.status}`, r.status); e.body = t.slice(0, 2000); throw e; }
    return r;
  }
  const abs = (base, href) => new URL(href, base).href;
  async function propfind(url, depth, propsXml) {
    const body = `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="${NS.c}" xmlns:cs="${NS.cs}" xmlns:ic="${NS.ic}" xmlns:oc="${NS.oc}" xmlns:nc="${NS.nc}"><d:prop>${propsXml}</d:prop></d:propfind>`;
    const r = await req(url, "PROPFIND", { headers: { Depth: String(depth), "Content-Type": "application/xml; charset=utf-8" }, body });
    const list = parseMultistatus(await r.text());
    if (list.length > maxItems + 1) throw new DavError("too_many", "the folder holds too many items");
    return list.map(x => Object.assign(x, { url: abs(url, x.href) }));
  }
  /** One calendar collection from a PROPFIND response, or null when it is not a calendar. */
  function calOf(x) {
    const rt = P(x, NS.d, "resourcetype");
    if (!rt || !kid(rt, NS.c, "calendar")) return null;
    const set = P(x, NS.c, "supported-calendar-component-set");
    const comps = set ? kids(set, NS.c, "comp").map(c => String(c.attrs.name || "").toUpperCase()).filter(Boolean) : ["VEVENT", "VTODO"];
    const color = textOf(P(x, NS.ic, "calendar-color"));
    return { url: x.url, name: textOf(P(x, NS.d, "displayname")) || decodeURIComponent(dropTrailingSlash(x.url).split("/").pop() || "Calendar"), comps, ctag: textOf(P(x, NS.cs, "getctag")) || null, syncToken: textOf(P(x, NS.d, "sync-token")) || null, color: /^#[0-9a-fA-F]{6}/.test(color) ? color.slice(0, 7) : null };
  }
  async function calendars(home) {
    const list = await propfind(home, 1, "<d:resourcetype/><d:displayname/><c:supported-calendar-component-set/><cs:getctag/><d:sync-token/><ic:calendar-color/>");
    return list.map(calOf).filter(Boolean).slice(0, 200);
  }
  /** RFC 6764 / 5397 / 4791 discovery from a server or CalDAV address. */
  async function discover(start) {
    const u = new URL(start);
    const tries = [];
    if (u.pathname === "/" || u.pathname === "") tries.push(new URL("/.well-known/caldav", u).href); else tries.push(u.href, new URL("/.well-known/caldav", u).href);
    let principal = null, from = null, lastErr = null;
    for (const t of tries) {
      try {
        const r = await propfind(t, 0, "<d:current-user-principal/><d:resourcetype/>");
        const first = r[0]; const cup = first && P(first, NS.d, "current-user-principal");
        const href = cup ? textOf(kid(cup, NS.d, "href")) : "";
        if (href) { principal = abs(first.url, href); from = t; break; }
        if (first && P(first, NS.d, "resourcetype") && kid(P(first, NS.d, "resourcetype"), NS.c, "calendar")) return { principal: null, home: null, calendars: [calOf(first)] }; // a single calendar address
      } catch (e) { lastErr = e; if (e && e.code === "needs_reauth") throw e; }
    }
    if (!principal) throw lastErr || new DavError("not_caldav", "no CalDAV account was found at that address");
    const pr = await propfind(principal, 0, "<c:calendar-home-set/><d:displayname/>");
    const hs = pr[0] && P(pr[0], NS.c, "calendar-home-set");
    const homeHref = hs ? textOf(kid(hs, NS.d, "href")) : "";
    if (!homeHref) throw new DavError("not_caldav", "the account names no calendar home");
    const home = abs(pr[0].url, homeHref);
    return { principal, home, from, displayName: textOf(P(pr[0], NS.d, "displayname")) || null, calendars: await calendars(home) };
  }
  /** RFC 6578 sync-collection: changes since token ("" = everything). A server may cut a long answer short (section 3.6: a 507
   *  for the collection itself): the rest is then asked for with the token it gave, so "everything" is never a part of it. */
  async function syncCollection(url, token) {
    const changed = new Map(), removed = new Set();
    for (let page = 0, at = token; page < 200; page++) {
      const r = await syncPage(url, at);
      for (const x of r.changed) { removed.delete(x.href); changed.set(x.href, x); }
      for (const h of r.removed) { changed.delete(h); removed.add(h); }
      if (changed.size > maxItems) throw new DavError("too_many", "the calendar holds too many items");
      if (!r.more) return { changed: [...changed.values()], removed: [...removed], token: r.token };
      if (!r.token || r.token === at) break;
      at = r.token;
    }
    throw new DavError("incomplete", "the server did not send the whole list");
  }
  /** One answer to sync-collection → {changed, removed, token, more: it was cut short}. */
  async function syncPage(url, token) {
    const body = `<?xml version="1.0" encoding="utf-8"?><d:sync-collection xmlns:d="DAV:"><d:sync-token>${xmlEsc(token || "")}</d:sync-token><d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>`;
    const r = await f(url, { method: "REPORT", headers: Object.assign({ Depth: "1", "Content-Type": "application/xml; charset=utf-8" }, authH), body });
    if (r.status === 401) throw new DavError("needs_reauth", "the server refused the saved credentials", 401);
    if ((r.status === 403 || r.status === 409 || r.status === 400) && token) { const t = await r.text().catch(() => ""); if (t.indexOf("valid-sync-token") >= 0 || r.status === 409 || r.status === 400) throw new DavError("sync_token", "the server no longer knows the sync token", r.status); }
    if (r.status !== 207) throw new DavError("dav_http", `the server answered ${r.status} to sync-collection`, r.status);
    const list = parseMultistatus(await r.text());
    const changed = [], removed = []; let more = false;
    for (const x of list) {
      const href = abs(url, x.href); if (dropTrailingSlash(href) === dropTrailingSlash(url)) { more = more || x.status === 507; continue; }
      if (x.status === 404) removed.push(href); else changed.push({ href, etag: textOf(P(x, NS.d, "getetag")) || null });
    }
    return { changed, removed, token: list.syncToken, more };
  }
  const dataOf = x => { const d = P(x, NS.c, "calendar-data"); return d ? (d.text + d.children.map(textOf).join("")) : null; };
  /** RFC 4791 calendar-query for one component type (VTODO or VEVENT), optionally in a time range (UTC "YYYYMMDDTHHMMSSZ"). */
  async function query(url, comp, { range = null, data = true } = {}) {
    const tr = range ? `<c:time-range start="${xmlEsc(range.start)}" end="${xmlEsc(range.end)}"/>` : "";
    const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="${NS.c}"><d:prop><d:getetag/>${data ? "<c:calendar-data/>" : ""}</d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="${comp === "VEVENT" ? "VEVENT" : "VTODO"}">${tr}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
    const r = await req(url, "REPORT", { headers: { Depth: "1", "Content-Type": "application/xml; charset=utf-8" }, body, ok: [207] });
    const list = parseMultistatus(await r.text()).filter(x => x.status !== 404);
    if (list.length > maxItems) throw new DavError("too_many", "the calendar holds too many items");
    return list.map(x => ({ href: abs(url, x.href), etag: textOf(P(x, NS.d, "getetag")) || null, data: dataOf(x) })).filter(x => dropTrailingSlash(x.href) !== dropTrailingSlash(url));
  }
  /** RFC 4791 calendar-multiget (in batches of 50). */
  async function multiget(url, hrefs) {
    const out = [];
    for (let i = 0; i < hrefs.length; i += 50) {
      const part = hrefs.slice(i, i + 50).map(h => `<d:href>${xmlEsc(new URL(h, url).pathname)}</d:href>`).join("");
      const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-multiget xmlns:d="DAV:" xmlns:c="${NS.c}"><d:prop><d:getetag/><c:calendar-data/></d:prop>${part}</c:calendar-multiget>`;
      const r = await req(url, "REPORT", { headers: { Depth: "1", "Content-Type": "application/xml; charset=utf-8" }, body, ok: [207] });
      for (const x of parseMultistatus(await r.text())) if (x.status !== 404) out.push({ href: abs(url, x.href), etag: textOf(P(x, NS.d, "getetag")) || null, data: dataOf(x) });
    }
    return out;
  }
  async function get(url) {
    const r = await f(url, { method: "GET", headers: Object.assign({ Accept: "text/calendar" }, authH) });
    if (r.status === 404 || r.status === 410) return { status: 404, etag: null, data: null };
    if (r.status === 401) throw new DavError("needs_reauth", "the server refused the saved credentials", 401);
    if (r.status !== 200) throw new DavError("dav_http", `the server answered ${r.status}`, r.status);
    return { status: 200, etag: r.headers.get("etag"), data: await r.text() };
  }
  /** PUT an iCalendar object: create (If-None-Match: *) or replace the version etag (If-Match). → {etag|null}. */
  async function put(url, text, { etag = null, create = false } = {}) {
    const h = { "Content-Type": "text/calendar; charset=utf-8" };
    if (create) h["If-None-Match"] = "*"; else if (etag) h["If-Match"] = etag;
    const r = await req(url, "PUT", { headers: h, body: text, ok: [200, 201, 204] });
    return { etag: r.headers.get("etag") || null };
  }
  async function remove(url, etag) {
    const h = etag ? { "If-Match": etag } : {};
    await req(url, "DELETE", { headers: h, ok: [200, 204, 404] });
  }
  /** A folder's members (Depth 1), the folder itself left out. */
  async function list(folder) {
    const r = await propfind(folder, 1, "<d:resourcetype/><d:displayname/><d:getcontentlength/><d:getcontenttype/><d:getlastmodified/><oc:fileid/><oc:size/>");
    const self = dropTrailingSlash(new URL(folder).pathname);
    return r.filter(x => dropTrailingSlash(new URL(x.url).pathname) !== self).map(x => {
      const rt = P(x, NS.d, "resourcetype"); const dir = !!(rt && kid(rt, NS.d, "collection"));
      const path = dropTrailingSlash(new URL(x.url).pathname);
      let name; try { name = decodeURIComponent(path.split("/").pop()); } catch { name = path.split("/").pop(); }
      return { url: x.url, name, dir, size: +(textOf(P(x, NS.d, "getcontentlength")) || textOf(P(x, NS.oc, "size")) || 0) || 0, type: dir ? null : (textOf(P(x, NS.d, "getcontenttype")) || null), mtime: Date.parse(textOf(P(x, NS.d, "getlastmodified"))) || null, fileid: textOf(P(x, NS.oc, "fileid")) || null };
    }).slice(0, 1000);
  }
  async function getFile(url, maxBytes) {
    const r = await f(url, { method: "GET", headers: authH, maxBytes });
    if (r.status === 404) throw new DavError("not_found", "no such file", 404);
    if (r.status === 401) throw new DavError("needs_reauth", "the server refused the saved credentials", 401);
    if (r.status !== 200) throw new DavError("dav_http", `the server answered ${r.status}`, r.status);
    return { type: r.headers.get("content-type") || "application/octet-stream", body: Buffer.from(await r.arrayBuffer()) };
  }
  async function putFile(url, body, type) { await req(url, "PUT", { headers: { "Content-Type": type || "application/octet-stream" }, body, ok: [200, 201, 204] }); }
  async function mkcol(url) { await req(url, "MKCOL", { ok: [201, 405] }); } // 405: it exists
  async function del(url) { await req(url, "DELETE", { ok: [200, 204, 404] }); }
  return { discover, calendars, syncCollection, query, multiget, get, put, remove, list, getFile, putFile, mkcol, del, propfind, request: req };
}

module.exports = { createDavClient, parseXml, parseMultistatus, decodeEntities, descendants, kid, kids, textOf, DavError, NS };
