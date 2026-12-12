/* Calendar feeds whose hosts block CORS: browser, then the desktop shell, then the user's sync server (window.icsFetchText; prefix w6d).
 * Also the user's sync server itself: W6D.syncServer ({base, token}) and W6D.serverJSON (one JSON call to it with its token).
 * Loads at start-up (an index.html script).
 * Tests: wave6-data.smoke.js, test/server-json.test.js (W6D.serverJSON).
 */
"use strict";
(() => {
  if (!window.W6D) return;
  const W = W6D;
  const IT = LXP("w6d.");
  const { META } = W._h;

  /* ======================================================================
     2. CALENDAR FEEDS WITHOUT CORS: browser → desktop shell → the user's sync server
     ====================================================================== */
  const tauriInvoke = () => { const t = window.__TAURI__; const inv = t && ((t.core && t.core.invoke) || t.invoke || (t.tauri && t.tauri.invoke)); return typeof inv === "function" ? inv.bind(t.core || t.tauri || t) : null; };
  /** The user's Trellis Sync server {base, token}: the web page's direct provider, else the apps' self-hosted provider. */
  async function syncServer() {
    try { const c = META().get("w5dServer", {}) || {}; const base = String(c.url || "").trim().replace(/\/+$/, ""); if (base && c.token && /^https?:\/\//i.test(base)) return { base, token: c.token }; } catch (e) {}
    try {
      if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.config) {
        const base = String(((TrellisPlatform.config().sync || {}).selfhosted || {}).url || "").trim().replace(/\/+$/, "");
        const token = base && TrellisPlatform.secrets ? await TrellisPlatform.secrets.get("selfhosted-token") : null;
        if (base && token) return { base, token };
      }
    } catch (e) {}
    return null;
  }
  W.syncServer = syncServer;
  /** One JSON call to the user's sync server with its token (W6D.serverJSON), for the callers that each had a copy of it
   *  (js/platform/web-push-settings.js, js/integrations/issue-providers.js). o: {server() → Promise of {base, token} or null,
   *  fetch() → the fetch to use, none: the code thrown without a server, down / old: the messages for an unreachable server
   *  and for a 404 without an error, json: read the answer with Response.json() (web-push-settings.js, as before; else
   *  through lib/inbound.js, 16 MiB and depth 64)}; s0: a server to use. The token goes to the server's own origin only: a
   *  path that would leave it ("x", "@host", ".host") is refused as an unreachable server, before any request. Throws
   *  {code: none}, {code: "server_unavailable", message} or {status, message}. → Promise of the JSON (null when unreadable).
   *  Tests: app/test/server-json.test.js. */
  W.serverJSON = async (o, method, path, body, s0) => {
    const s = s0 || await o.server(); if (!s) throw { code: o.none };
    const f = o.fetch(), url = s.base + path, down = { code: "server_unavailable", message: o.down };
    let own = false; try { own = path[0] === "/" && new URL(url).origin === new URL(s.base).origin; } catch (e) { /* not an address: as unreachable */ }
    if (!own) throw down;
    let r; try { r = await f(url, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw down; }
    let j = null; try { j = o.json ? await r.json() : TrellisInbound.json("server.api", await r.text(), { type: "any" }, { maxBytes: 16777216, maxDepth: 64 }) ?? null; } catch (e) { j = null; } // inbound boundary (lib/inbound.js)
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? o.old : (j && j.error) || "HTTP " + r.status };
    return j;
  };
  const ACCEPT = { Accept: "text/calendar, text/plain, */*" };
  /** Fetch a calendar feed's text: the browser first, then the desktop shell, then the user's sync server when CORS blocks it (the way used is noted per feed). Throws the first error when all fail. */
  async function icsFetchText(url, feed) {
    const id = feed && feed.id; const via = v => { if (id) W.icsVia[id] = v; W.lastIcsVia = v; };
    let firstErr = null;
    try {
      const r = await (W.fetch || fetch)(url, { headers: ACCEPT });
      if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { http: true });
      const text = await r.text(); via("browser"); return text;
    } catch (e) { if (e && e.http) throw e; firstErr = e; } // network / CORS failure: try the other paths
    const inv = tauriInvoke();
    if (inv) {
      try { const text = await inv("fetch_ics", { url }); if (typeof text === "string") { via("desktop"); return text; } }
      catch (e) { throw new Error(IT("icsDesktopErr", "The desktop app couldn't download the calendar: {msg}", { msg: String((e && e.message) || e).slice(0, 160) })); }
    }
    const srv = await syncServer();
    if (srv) {
      let r;
      try { r = await (W.fetch || fetch)(`${srv.base}/v1/fetch-ics?url=${encodeURIComponent(url)}`, { headers: Object.assign({ Authorization: "Bearer " + srv.token }, ACCEPT) }); }
      catch (e) { throw new Error(IT("icsServerDown", "This page couldn't download the calendar, and your Trellis Sync server couldn't be reached either. Download the .ics file and use Import .ics file instead.")); }
      if (r.ok) { via("server"); return r.text(); }
      let msg = ""; try { msg = (TrellisInbound.json("server.api", await r.text(), { type: "object", extra: "drop", keys: { error: { type: "text", max: 500, optional: true } } }, { maxBytes: 65536, maxDepth: 8 }) || {}).error || ""; } catch (e) {} // inbound boundary (lib/inbound.js)
      throw new Error(r.status === 404 && !msg ? IT("icsServerOld", "Your Trellis Sync server can't fetch calendars yet (update it), so this calendar can't be loaded here.") : IT("icsServerErr", "Your Trellis Sync server couldn't fetch the calendar: {msg}", { msg: (msg || "HTTP " + r.status).slice(0, 160) }));
    }
    throw firstErr || new Error("network error");
  }
  /** icsFetchText through the inbound boundary (lib/inbound.js): a calendar's text within 20 MB and with no NUL (not a
   *  binary file), else an error; the ICS parser then reads only what it knows. */
  const icsFetchChecked = (...a) => icsFetchText(...a).then(t => {
    if (TrellisInbound.accept("ics.feed", t, { type: "text", max: 20 * 1048576, controls: "nul" }) === undefined) throw new Error(IT("icsRefused", "This calendar address didn't give a calendar file, so nothing was read from it."));
    return t;
  });
  window.icsFetchText = icsFetchChecked;
  W.icsFetchText = icsFetchChecked;
})();
