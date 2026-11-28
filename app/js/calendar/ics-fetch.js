/* Calendar feeds whose hosts block CORS: browser, then the desktop shell, then the user's sync server (window.icsFetchText; prefix w6d).
 * Loads at start-up (an index.html script).
 * Tests: wave6-data.smoke.js.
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
      let msg = ""; try { msg = ((await r.json()) || {}).error || ""; } catch (e) {}
      throw new Error(r.status === 404 && !msg ? IT("icsServerOld", "Your Trellis Sync server can't fetch calendars yet (update it), so this calendar can't be loaded here.") : IT("icsServerErr", "Your Trellis Sync server couldn't fetch the calendar: {msg}", { msg: (msg || "HTTP " + r.status).slice(0, 160) }));
    }
    throw firstErr || new Error("network error");
  }
  window.icsFetchText = icsFetchText;
  W.icsFetchText = icsFetchText;
})();
