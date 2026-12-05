"use strict";
/**
 * WebDAV relay for the plain web page (FULL-SUPERPROD SP-D04). A browser page can talk to a WebDAV folder directly only when
 * that server sends CORS headers (Nextcloud can be set up to); otherwise the page sends each WebDAV request here and this
 * server makes it for the page. Full (server) tokens only; off with TRELLIS_SYNC_WEBDAV_PROXY=0 (every route answers 404).
 *
 *   GET  /v1/webdav            {enabled, url}: the WebDAV folder this sync space may reach (null until one is saved)
 *   PUT  /v1/webdav {url}      save that folder address (https; plain http or a private address only for a host in
 *                              TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS or TRELLIS_SYNC_SOURCE_ALLOW_HOSTS); {url: null} forgets it
 *   POST /v1/webdav/request    {method, url, headers, body} → {status, headers, body}: one WebDAV request
 *
 * Limits of the relay: the target must be inside the saved folder (same origin, a path under it, after URL normalisation:
 * no "..", no encoded slashes); methods PROPFIND, MKCOL, GET, PUT, DELETE only; only the headers Authorization (Basic),
 * Depth and Content-Type are passed on; bodies up to config.maxBody; every request goes through src/safe-fetch.js (public
 * addresses only, the connection pinned to the checked address, no redirects followed, a time limit and a size limit), so
 * a saved address can't be turned into a probe of the server's own network. Nothing the page sends is stored except the
 * folder address (DATA_DIR/<ns>/webdav.json); the WebDAV password travels in the Authorization header of each request and
 * is never kept.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { createSafeFetch } = require("./safe-fetch");
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");

const METHODS = new Set(["PROPFIND", "MKCOL", "GET", "PUT", "DELETE"]);
const PASS_HEADERS = { authorization: "Authorization", depth: "Depth", "content-type": "Content-Type" };
const BACK_HEADERS = ["content-type", "etag", "last-modified", "dav"];

/** createWebdavProxy({store, config, fetchImpl?, lookup?}) → {route(req, res, {seg, M, ns, readJson, send})} */
function createWebdavProxy({ store, config, fetchImpl = null, lookup = null }) {
  const allowHosts = [...(config.webdavAllowHosts || []), ...(config.sourceAllowHosts || [])];
  const sf = createSafeFetch({ redirect: "manual", timeoutMs: 20000, maxBytes: config.maxBody || 50 * 1024 * 1024, agent: "TrellisSync-webdav", allowHosts, httpsOnly: true, allowEnv: "TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS", lookup: lookup || undefined });
  const doFetch = fetchImpl || sf.fetch;
  const file = ns => path.join(store.nsDir(ns), "webdav.json");
  async function load(ns) { try { const c = safeJsonParse(await fsp.readFile(file(ns), "utf8"), { maxDepth: 4 }); return c && typeof c.url === "string" ? c : null; } catch (e) { if (e.code === "ENOENT") return null; throw e; } }
  async function save(ns, c) {
    fs.mkdirSync(store.nsDir(ns), { recursive: true });
    const HAF = require("./ha-feed"); // replication (package n-ha)
    if (!c) { await fsp.rm(file(ns), { force: true }); HAF.noteDelete(file(ns)); return; }
    await fsp.writeFile(file(ns), JSON.stringify(c), { mode: 0o600 }); HAF.noteWrite(file(ns));
  }
  /** A folder address: syntax and SSRF rules of safe-fetch (no DNS here), normalised with one trailing slash. */
  function folderUrl(raw) {
    let u; try { u = sf.checkSyntax(String(raw || ""), { what: "WebDAV address" }); } catch (e) { throw new HttpError(400, e.message); }
    if (u.search || u.hash) throw new HttpError(400, "the WebDAV address can't have a query or a fragment");
    u.pathname = u.pathname.replace(/\/*$/, "/");
    return u.href;
  }
  /** Whether target (an absolute URL) lies inside folder base. */
  function inside(base, raw) {
    let u; try { u = new URL(String(raw || "")); } catch { return false; }
    const b = new URL(base);
    if (u.origin !== b.origin || u.username || u.password || u.hash) return false;
    if (/%2f|%5c/i.test(u.pathname)) return false; // an encoded slash could name another folder on some servers
    return u.pathname === b.pathname || u.pathname === b.pathname.replace(/\/$/, "") || u.pathname.startsWith(b.pathname);
  }
  async function route(req, res, { seg, M, ns, readJson, send }) {
    if (config.webdavProxy === false) throw new HttpError(404, "not found");
    if (seg.length === 1 && (M === "GET" || M === "HEAD")) { const c = await load(ns); return send(res, 200, { enabled: true, url: c ? c.url : null }); }
    if (seg.length === 1 && M === "PUT") {
      const body = await readJson(req, config.maxJsonBody);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "send {url}");
      if (body.url === null || body.url === "") { await save(ns, null); return send(res, 200, { enabled: true, url: null }); }
      const url = folderUrl(body.url);
      await save(ns, { url, savedAt: Date.now() });
      return send(res, 200, { enabled: true, url });
    }
    if (seg.length === 2 && seg[1] === "request" && M === "POST") {
      const c = await load(ns);
      if (!c) throw new HttpError(409, "webdav_not_set", { message: "save the WebDAV folder address first (PUT /v1/webdav)" });
      const body = await readJson(req, config.maxBody);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "send {method, url, headers, body}");
      const method = String(body.method || "GET").toUpperCase();
      if (!METHODS.has(method)) throw new HttpError(400, `the relay passes ${[...METHODS].join(", ")} only`);
      if (!inside(c.url, body.url)) throw new HttpError(403, "webdav_outside_folder", { message: "the relay only reaches the saved WebDAV folder" });
      const headers = {};
      for (const [k, v] of Object.entries(body.headers && typeof body.headers === "object" ? body.headers : {})) {
        const name = PASS_HEADERS[String(k).toLowerCase()]; if (!name || typeof v !== "string" || v.length > 2000 || /[\r\n]/.test(v)) continue;
        if (name === "Authorization" && !/^Basic [A-Za-z0-9+/=]+$/.test(v)) throw new HttpError(400, "the relay passes Basic authorization only");
        if (name === "Depth" && !["0", "1"].includes(v)) continue;
        headers[name] = v;
      }
      if (body.body != null && typeof body.body !== "string") throw new HttpError(400, "body must be text");
      let r;
      try { r = await doFetch(new URL(body.url).href, { method, headers, body: body.body == null || method === "GET" || method === "DELETE" ? undefined : body.body, redirect: "manual" }); }
      catch (e) { throw new HttpError(e && e.status === 403 ? 403 : 502, e && e.status === 403 ? "webdav_blocked" : "webdav_unreachable", { message: String((e && e.message) || "the WebDAV server did not answer").slice(0, 300) }); }
      const text = await r.text();
      const out = {}; for (const h of BACK_HEADERS) { const v = r.headers && typeof r.headers.get === "function" ? r.headers.get(h) : null; if (v) out[h] = String(v).slice(0, 500); }
      return send(res, 200, { status: r.status, headers: out, body: text }, { "Cache-Control": "no-store" });
    }
    throw new HttpError(404, "not found");
  }
  return { route, inside, folderUrl };
}

module.exports = { createWebdavProxy };
