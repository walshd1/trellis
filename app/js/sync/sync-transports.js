/* Trellis sync transports — sync-transports.js: the Google Drive (claude.ai connector) and WebDAV transports of
 * TrellisSync.runFileSync, split out of js/sync/sync.js so they are not start-up code (they run only inside a sync with
 * either provider). Loads lazily (lazy, loaded by js/sync/sync.js useTransports(), lzSrc, on the first sync with the
 * "gdrive" or "webdav" provider); Node: required by js/sync/sync.js. One global, TrellisSyncTransports = {make(I)}:
 * js/sync/sync.js calls make with I {SJ, FORMAT, FOLDER, isSyncFile, readCapped} and shows the result as
 * TrellisSync.DriveConnectorTransport / WebDavTransport / WebDavRelay / decodeContent / extractFiles / extractId / b64ToText.
 * A transport is {list() → [{id, name, modifiedTime}], read(id) → text, write(name, text, prevId?) → newId, remove(id)}.
 * No ACT, hooks or settings.
 * Tests: test/sync.test.js, test/redteam-crypto2.test.js, test/integrations-extra.test.js, test/render-safety.test.js,
 * server/test/r10-cli.test.js (R10C-11, the WebDAV relay), test/sync-split.test.js. */
"use strict";
const TrellisSyncTransports = (() => {
  /** The transports over js/sync/sync.js's internals I. */
  function make(I) {
    const { SJ, FORMAT, FOLDER, isSyncFile, readCapped } = I;
    const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js"); // Node: the tests
    /* Google Drive through the claude.ai connector. update_file can't change content, so write = create a new file, then trash the old one. */
    function b64ToText(s) {
      const clean = String(s).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length < 4) return null;
      try {
        const bin = typeof atob === "function" ? atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "=")) : Buffer.from(clean, "base64").toString("binary");
        const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch (e) { return null; }
    }
    /** The snapshot text in a Drive connector download payload: the longest string that is JSON (directly or
     * base64-decoded), else the payload itself when it is a snapshot, else any decodable or first string. */
    function decodeContent(payload) {
      const strings = [];
      const walk = (v, d) => { if (d > 5 || v == null) return; if (typeof v === "string") strings.push(v); else if (Array.isArray(v)) v.forEach(x => walk(x, d + 1)); else if (typeof v === "object") Object.values(v).forEach(x => walk(x, d + 1)); };
      walk(payload, 0); strings.sort((x, y) => y.length - x.length);
      const isJson = s => { const o = SJ.or(s, null, { maxDepth: 1024 }); return !!o && typeof o === "object"; };
      for (const s of strings) { if (isJson(s)) return s; const dec = b64ToText(s); if (dec != null && isJson(dec)) return dec; }
      if (payload && typeof payload === "object" && payload.format === FORMAT) return JSON.stringify(payload);
      for (const s of strings) { const dec = b64ToText(s); if (dec != null) return dec; }
      return strings[0] || "";
    }
    /** The file list in a Drive connector payload, normalised to [{id, name, modifiedTime, parentId}]. */
    function extractFiles(payload) {
      if (!payload || typeof payload !== "object") return [];
      const arr = Array.isArray(payload) ? payload : payload.files || payload.items || payload.results || (payload.data && (payload.data.files || payload.data.items)) || [];
      return (Array.isArray(arr) ? arr : []).map(f => ({ id: f.id || f.fileId, name: f.title || f.name || "", modifiedTime: f.modifiedTime || f.modified_time || f.updatedTime || "", parentId: f.parentId || (Array.isArray(f.parents) ? f.parents[0] : null) })).filter(f => f.id);
    }
    /** The file id in a Drive connector create payload (object fields, or an id found in text), or null. */
    function extractId(payload) {
      if (!payload) return null; if (typeof payload === "string") { const m = /"?id"?\s*[:=]\s*"?([A-Za-z0-9_-]{10,})/.exec(payload); return m ? m[1] : null; }
      return payload.id || payload.fileId || (payload.file && (payload.file.id || payload.file.fileId)) || (Array.isArray(payload.files) && payload.files[0] && payload.files[0].id) || null;
    }
    /** A files transport over the Google Drive connector in claude.ai (MCP callTool): list / read / write / remove
     * trellis-sync-* files in the "Trellis Sync" folder (the Drive root when folders are not supported); a write creates
     * a new file and trashes the previous one. */
    function DriveConnectorTransport(opts = {}) {
      const server = opts.server || "Google Drive"; const getMcp = opts.getMcp; const state = opts.state || {};
      async function call(tool, args) {
        const m = getMcp ? await getMcp() : null; if (!m) throw { code: "no_mcp" };
        const r = await m.callTool(server, tool, args);
        return r && typeof r === "object" && "payload" in r ? r.payload : r;
      }
      async function ensureFolder() {
        if (state.folderId !== undefined) return state.folderId;
        try {
          const found = extractFiles(await call("search_files", { query: `title = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, pageSize: 5, excludeContentSnippets: true }));
          if (found.length) return (state.folderId = found[0].id);
          const id = extractId(await call("create_file", { title: FOLDER, contentMimeType: "application/vnd.google-apps.folder" }));
          return (state.folderId = id || null);
        } catch (e) {
          if (e && e.code && e.code !== "tool_error" && e.code !== "bad_request") throw e; // auth / consent problems surface to the user
          return (state.folderId = null); // folders unsupported: keep files in the Drive root, still prefixed trellis-sync-
        }
      }
      return {
        kind: "gdrive", server, state,
        async list() { return extractFiles(await call("search_files", { query: "title contains 'trellis-sync-' and trashed = false", pageSize: 100, excludeContentSnippets: true, orderBy: "modifiedTime desc" })); },
        async read(id) { return decodeContent(await call("download_file_content", { fileId: id })); },
        async write(name, text, prevId) {
          const parentId = await ensureFolder();
          const args = { title: name, textContent: text, contentMimeType: "application/json", disableConversionToGoogleType: true };
          if (parentId) args.parentId = parentId;
          const id = extractId(await call("create_file", args));
          if (!id) throw { code: "tool_error", message: "Drive didn't return the new file's id." };
          if (prevId && prevId !== id) { try { await call("trash_file", { fileId: prevId }); } catch (e) { /* the new copy is saved; the old one stays in Drive */ } }
          return id;
        },
        async remove(id) { await call("trash_file", { fileId: id }); },
      };
    }
    /**
     * The sync server's WebDAV relay (server/src/webdav-proxy.js) as a fetch for WebDavTransport: the plain web page reaches a
     * WebDAV folder that sends no CORS headers through the user's own Trellis Sync server. proxy {base, token, fetch?};
     * folder: the WebDAV folder address, saved on the server first (the relay only reaches that folder).
     */
    function WebDavRelay(proxy, folder) {
      const pf = proxy.fetch || ((u, o) => globalThis.fetch(u, o));
      const api = (p, o) => pf(String(proxy.base || "").replace(/(?<!\/)\/+$/, "") + p, Object.assign({}, o, { headers: { Authorization: "Bearer " + proxy.token, "Content-Type": "application/json" } }));
      let want = String(folder || ""); try { const u = new URL(want); u.pathname = u.pathname.replace(/(?<!\/)\/*$/, "/"); want = u.href; } catch (e) { /* the server refuses it */ }
      let ready = null;
      const ensure = () => ready || (ready = (async () => {
        const r = await api("/v1/webdav", { method: "GET" });
        if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : "server_unavailable", message: r.status === 404 ? "Your sync server can't relay WebDAV (update it, or ask its admin to allow it)." : `The sync server's WebDAV relay answered HTTP ${r.status}.` };
        const j = await IN.answer("server.api", r);
        if (!j || j.url !== want) {
          const put = await api("/v1/webdav", { method: "PUT", body: JSON.stringify({ url: want }) });
          if (!put.ok) { const e = await IN.answer("server.api", put); throw { code: "tool_error", message: "The sync server won't relay to this WebDAV address: " + ((e && (e.message || e.error)) || "HTTP " + put.status) }; }
        }
      })().catch(e => { ready = null; throw e; }));
      return async (url, init = {}) => {
        await ensure();
        const r = await api("/v1/webdav/request", { method: "POST", body: JSON.stringify({ method: init.method || "GET", url, headers: init.headers || {}, body: init.body == null ? undefined : String(init.body) }) });
        const j = await IN.answer("server.api", r, null, { maxBytes: 67108864, maxChars: 67108864 });
        if (!r.ok || !j) return { ok: false, status: r.status === 403 ? 403 : 502, headers: { get: () => null }, text: async () => String((j && (j.message || j.error)) || "") };
        const h = j.headers || {};
        return { ok: j.status >= 200 && j.status < 300, status: j.status, headers: { get: k => h[String(k).toLowerCase()] || null }, text: async () => String(j.body || "") };
      };
    }
    /* WebDAV: native/PWA builds directly; the plain web page directly when the server sends CORS headers, else through the sync
       server's relay (opts.proxy {base, token}: WebDavRelay; opts.via "auto" | "direct" | "proxy"). id = absolute file URL. */
    function WebDavTransport(opts = {}) {
      const direct = opts.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
      const relay = opts.proxy && opts.proxy.base && opts.proxy.token ? WebDavRelay(opts.proxy, opts.url) : null;
      let via = relay ? opts.via || "auto" : "direct";
      // a browser refusing a cross-origin answer (no CORS headers) throws a TypeError, like a network failure: then the relay
      const f = async (url, init) => {
        if (via !== "proxy") {
          try { return await direct(url, init); }
          catch (e) { if (!relay || via === "direct" || !(e instanceof TypeError)) throw e; via = "proxy"; }
        }
        return relay(url, init);
      };
      let base = String(opts.url || "").replace(/(?<!\/)\/+$/, "") + "/" + encodeURIComponent(opts.folder || FOLDER) + "/";
      const headers = extra => Object.assign({}, opts.username || opts.password ? { Authorization: "Basic " + (typeof btoa === "function" ? btoa(unescape(encodeURIComponent(`${opts.username || ""}:${opts.password || ""}`))) : Buffer.from(`${opts.username || ""}:${opts.password || ""}`).toString("base64")) } : {}, extra || {});
      const fail = r => { throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : r.status >= 500 ? "server_unavailable" : "tool_error", message: `WebDAV ${r.status}` }; };
      let ready = false;
      async function ensure() { if (ready) return; const r = await f(base, { method: "MKCOL", headers: headers() }); if (!(r.ok || r.status === 405 || r.status === 301)) { if (r.status === 401 || r.status === 403) fail(r); } ready = true; }
      return {
        kind: "webdav",
        /** "direct" or "proxy": how this transport reaches the folder now. */
        get via() { return via; },
        async list() {
          await ensure();
          const r = await f(base, { method: "PROPFIND", headers: headers({ Depth: "1", "Content-Type": "application/xml" }), body: `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/></d:prop></d:propfind>` });
          if (!r.ok && r.status !== 207) fail(r);
          const xml = await r.text(); const out = [];
          xml.split(/<(?:[a-zA-Z]+:)?response[\s>]/).slice(1).forEach(chunk => {
            const href = (/<(?:[a-zA-Z]+:)?href>([^<]+)</.exec(chunk) || [])[1]; if (!href) return;
            const name = decodeURIComponent(href.replace(/(?<!\/)\/+$/, "").split("/").pop());
            const mod = (/<(?:[a-zA-Z]+:)?getlastmodified>([^<]+)</.exec(chunk) || [])[1];
            if (isSyncFile(name)) out.push({ id: new URL(href, base).href, name, modifiedTime: mod ? new Date(mod).toISOString() : "" });
          });
          return out;
        },
        async read(id) { const r = await f(id, { headers: headers() }); if (!r.ok) fail(r); return readCapped(r); },
        async write(name, text) { await ensure(); const url = base + encodeURIComponent(name); const r = await f(url, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: text }); if (!r.ok) fail(r); return url; },
        async remove(id) { const r = await f(id, { method: "DELETE", headers: headers() }); if (!r.ok && r.status !== 404) fail(r); },
      };
    }
    return { DriveConnectorTransport, WebDavTransport, WebDavRelay, decodeContent, extractFiles, extractId, b64ToText };
  }
  return Object.freeze({ make });
})();
if (typeof module === "object" && module) module.exports = TrellisSyncTransports;
