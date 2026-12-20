/* Live push from the sync server: data-changed nudges and tracking presence over Server-Sent Events (ServerFeatures; prefix w10d).
 * Loads at start-up (index.html). Registers: SETTINGS_SECTIONS, Hooks sync:after and tracking:after. Tests: test/sw-cache.smoke.js, test/wave10-data.smoke.js. */
"use strict";
(() => {
  if (!window.ServerFeatures) return;
  const W = ServerFeatures;
  const IT = LXP("w10d.");
  const { META, deviceName, e2eOn, wireDevice, cat, refresh } = W._h;

  const { server, hasServerCfg, srvReset } = W._h; // from js/tasks/attachments-server.js

  /* ======================================================================
     LIVE PUSH FROM THE SYNC SERVER (Super Productivity SP-X05). With a Trellis Sync server set up, the page keeps one
        Server-Sent Events stream open (GET /v1/events, read with fetch so the token goes in a header). "changed" from
        another device runs a sync at once; "presence" (another device started or stopped tracking) also syncs at once,
        so "Tracking on <device>" shows without waiting for a poll. Starting or stopping the timer publishes presence
        (POST /v1/presence). Every upload names this device (X-Trellis-Device), so a device is not nudged by its own
        sync, and the server sends nothing when an upload changed no data. Encrypted data can't be compared on the
        server: those nudges are skipped right after this device's own sync and at most every 30 s after a nudge brought
        nothing new. If the stream can't be opened (older server, no server, the claude.ai artifact, offline) the polling
        of js/tasks/tracking-presence-sooner.js carries on; the stream retries with back-off and when the page becomes visible.
     ====================================================================== */
  const P = W.push;
  const syncProvider = () => { try { return (META().get("sync", {}) || {}).provider || ""; } catch (e) { return ""; } };
  /* every request of the self-hosted client says which device it is */
  if (typeof TrellisSyncHttp !== "undefined" && TrellisSyncHttp && typeof TrellisSyncHttp.createSelfHostedProvider === "function" && !TrellisSyncHttp.createSelfHostedProvider._w10d) {
    const c0 = TrellisSyncHttp.createSelfHostedProvider;
    /** Wrapped TrellisSyncHttp.createSelfHostedProvider: requests to this page's origin or the origin of the event
     * stream carry the X-Trellis-Device header; others go through unchanged. */
    const c1 = function (o) {
      o = Object.assign({}, o); const f0 = o.fetch || (typeof fetch !== "undefined" ? fetch.bind(window) : null);
      // only where the server is known to accept the header (same origin, or it answered the event stream): an older server's
      // CORS list would refuse it, and the snapshot's own deviceId already names plain uploads
      const okFor = u => { try { return new URL(String(u), location.href).origin === location.origin || P.events === new URL(String(u), location.href).origin; } catch (e) { return false; } };
      if (f0) o.fetch = (u, init) => { if (!okFor(u)) return f0(u, init); const i = Object.assign({}, init); i.headers = Object.assign({}, i.headers || {}, { "X-Trellis-Device": wireDevice() }); return f0(u, i); };
      return c0.call(this, o);
    };
    c1._w10d = true; try { TrellisSyncHttp.createSelfHostedProvider = c1; } catch (e) { /* frozen */ }
  }
  /* own syncs: when they end and whether they brought anything */
  let lastOwnEnd = 0, pushSyncQuiet = false, pushTimer = null, pushPending = false, lastPushSync = 0;
  Hooks.on("sync:after", c => { Promise.resolve(c.result).then(res => { lastOwnEnd = Date.now(); P.lastStats = res && res.stats ? res.stats : null; }, () => { lastOwnEnd = Date.now(); }); });
  /** Run a sync now because the server pushed something (why), or queue exactly one run after the sync in flight;
   * remembers whether it brought changes so quiet encrypted nudges can be skipped. Returns false without a provider. */
  function runPushSync(why) {
    const prov = syncProvider(); if (!prov || Sandbox.active || typeof syncNow !== "function") return false;
    clearTimeout(pushTimer); pushTimer = null;
    if (typeof _syncInFlight !== "undefined" && _syncInFlight) { if (!pushPending) { pushPending = true; Promise.resolve(_syncInFlight).catch(() => {}).then(() => { pushPending = false; runPushSync(why); }); } return true; }
    lastPushSync = Date.now(); P.syncs++; P.lastWhy = why;
    Promise.resolve().then(() => syncNow(prov)).then(res => {
      const s = (res && res.stats) || {}; pushSyncQuiet = !((s.added || 0) + (s.updated || 0) + (s.removed || 0));
      if (window.W7D && W7D.presenceCheck) W7D.presenceCheck();
      if (typeof scheduleRender === "function") scheduleRender();
    }, () => {});
    return true;
  }
  W.runPushSync = runPushSync;
  /** Handle one server event: hello (live, presence list), presence (another device's timer: sync), changed (another
   * device's upload: sync after a short random wait; encrypted nudges right after our own sync or after a quiet sync
   * are skipped). */
  function onEvent(ev, data) {
    P.last = { ev, at: Date.now() };
    // a stream opened again (a dropped connection, a new credential after the first sync, failover): a write by someone else
    // after the last server time the previous stream showed was announced to nobody, so catch up with one sync
    const seen = P.seenAt || 0; if (data && typeof data.at === "number") P.seenAt = Math.max(seen, data.at);
    if (ev === "hello") { const l = data.last; if (seen && l && typeof l.at === "number" && l.at > seen && l.by !== wireDevice() && !pushTimer) pushTimer = setTimeout(() => runPushSync("reconnect"), 150 + Math.floor(Math.random() * 250)); P.state = "live"; P.hello = data; try { P.events = new URL(P.base, location.href).origin; } catch (e) { /* keep */ } (data.presence || []).forEach(p => { if (p.device !== wireDevice()) P.presence[p.device] = p; }); refresh(); return; }
    if (ev === "devices") { Hooks.emit("devices:event", data); return; } // a device added, removed, renamed … (js/sync/devices.js)
    if (ev === "presence") { if (data.device === wireDevice()) return; P.presence[data.device] = data; P.nudges++; runPushSync("presence"); return; }
    if (ev === "changed") {
      if (data.by && data.by === wireDevice()) return;
      if (data.enc) { const since = Date.now() - lastOwnEnd; if (since < 5000) return; if (pushSyncQuiet && Date.now() - lastPushSync < 30000) return; }
      P.nudges++;
      // several devices answering at once: a short, randomised wait lets their uploads land first
      if (!pushTimer) pushTimer = setTimeout(() => runPushSync("changed"), 150 + Math.floor(Math.random() * 250));
    }
  }
  W.onEvent = onEvent;
  let ctl = null, retryMs = 5000, retryTimer = null, connecting = false;
  // the inbound boundary (lib/inbound.js): an event name and a JSON object whose known fields have their types
  const EV_NAME = { type: "text", max: 32, pattern: /^[a-z][a-z0-9_-]*$/ };
  const DEV = { type: "text", max: 256, optional: true };
  const LIVE = { type: "object", extra: "allow", keys: { device: DEV, by: DEV, presence: { type: "array", max: 1000, optional: true, items: { type: "object", extra: "allow", keys: { device: DEV } } } } };
  /** Feed Server-Sent Events text into state.buf and dispatch every complete event (event:, data:, retry: lines; data
   * parsed with SafeJSON limits). */
  function parseStream(text, state) {
    state.buf += text; if (state.buf.length > 4 << 20) { state.buf = ""; return; } let i;
    while ((i = state.buf.indexOf("\n\n")) >= 0) {
      const block = state.buf.slice(0, i); state.buf = state.buf.slice(i + 2);
      let ev = "message", data = "";
      block.split("\n").forEach(l => { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); else if (l.startsWith("retry:")) { const v = +l.slice(6); if (v >= 1000) retryMs = Math.min(60000, v); } });
      if (data && TrellisInbound.accept("live.push", ev, EV_NAME) !== undefined) { const v = TrellisInbound.json("live.push", data, LIVE, { maxBytes: 1048576, maxDepth: 16 }); if (v !== undefined) try { onEvent(ev, v); } catch (e) { /* bad event */ } }
    }
  }
  W.parseStream = parseStream;
  /** Open the event stream to the self-hosted server (/v1/events with the device id and token) and read it until it
   * ends; unless it was aborted, schedule a reconnect (doubling up to a minute; 5 minutes for an older server or a
   * refused token). Does nothing without a server, before start-up or in the sandbox. */
  async function connect() {
    if (ctl || connecting || !S.ready || Sandbox.active || typeof fetch !== "function") return;
    if (!hasServerCfg()) { P.state = "off"; return; }
    connecting = true;
    const srv = await server().catch(() => null);
    if (!srv) { connecting = false; P.state = "off"; return; }
    const me = wireDevice(); const c = typeof AbortController === "function" ? new AbortController() : null; const holder = c || {}; ctl = holder; connecting = false;
    P.state = "connecting"; P.base = srv.base;
    try {
      const r = await fetch(srv.base + "/v1/events?device=" + encodeURIComponent(me), { headers: { Authorization: "Bearer " + srv.token, Accept: "text/event-stream" }, signal: c ? c.signal : undefined, cache: "no-store" });
      if (!r.ok || !r.body || !/event-stream/.test(r.headers.get("content-type") || "")) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
      retryMs = 5000; P.connects = (P.connects || 0) + 1;
      const reader = r.body.getReader(); const dec = new TextDecoder(); const st = { buf: "" };
      for (;;) { const { value, done } = await reader.read(); if (done) break; parseStream(dec.decode(value, { stream: true }), st); }
      throw new Error("closed");
    } catch (e) {
      const aborted = !!(c && c.signal.aborted);
      P.state = aborted ? "off" : "polling"; P.lastError = String((e && e.message) || e);
      if (ctl === holder) ctl = null;
      if (!aborted) { // older server (404) or no network: back off longer
        const wait = e && (e.status === 404 || e.status === 401 || e.status === 403) ? 5 * 60000 : retryMs;
        retryMs = Math.min(60000, retryMs * 2);
        clearTimeout(retryTimer); retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
      }
      refresh();
    }
  }
  /** Close the event stream and cancel a pending reconnect. */
  function disconnect() { clearTimeout(retryTimer); retryTimer = null; if (ctl && ctl.abort) { try { ctl.abort(); } catch (e) { /* closed */ } } ctl = null; P.state = "off"; }
  W.connect = connect; W.disconnect = disconnect;
  let cfgKey = "";
  /** Keep the event stream in step with the sync settings: reconnect when provider, server address or token changed,
   * and connect when it should be open but is not. */
  function pushTick() {
    const k = hasServerCfg() ? JSON.stringify([syncProvider(), (META().get("w5dServer", {}) || {}).url || "", (META().get("w5dServer", {}) || {}).token || "", !!(window.W5D && W5D.viaBackup && W5D.viaBackup())]) : ""; // failing over to the backup server (package n-ha) reopens the stream there // a new token (a device's own credential, js/sync/devices.js) reopens the stream with it
    if (k !== cfgKey) { cfgKey = k; srvReset(); disconnect(); }
    if (k && !ctl && !retryTimer && !connecting) connect();
  }
  W.pushTick = pushTick;
  setInterval(() => { try { if (S.ready) pushTick(); } catch (e) { /* next tick */ } }, 3000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !ctl && cfgKey) { clearTimeout(retryTimer); retryTimer = null; connect(); } });
  /* presence: starting / stopping the timer tells the other devices at once */
  async function publishPresence() {
    const srv = await server().catch(() => null); if (!srv || P.state !== "live") return false;
    const tr = S.settings.tracking;
    try {
      const r = await fetch(srv.base + "/v1/presence", { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json", "X-Trellis-Device": wireDevice() }, body: JSON.stringify(e2eOn() ? { on: !!tr, taskId: null, since: null, deviceName: "" } : { on: !!tr, taskId: tr ? tr.taskId : null, since: tr ? tr.since : null, deviceName: deviceName() }) });
      P.published = (P.published || 0) + (r.ok ? 1 : 0); return r.ok;
    } catch (e) { return false; }
  }
  W.publishPresence = publishPresence;
  Hooks.on("tracking:after", c => { const after = S.settings.tracking ? S.settings.tracking.since : 0; if (c.before !== after) setTimeout(() => { publishPresence(); }, 0); });
  /* Settings → Sync: the state of the live channel */
  SETTINGS_SECTIONS.push({ id: "w10d-push", title: () => IT("pushTitle", "Live updates"), html: () => {
    if (!hasServerCfg()) return `<p class="muted w10d-small">${esc(IT("pushNone", "With a Trellis Sync server set up, changes from your other devices arrive within seconds. Other sync services are checked on a schedule."))}</p>`;
    const s = P.state === "live" ? IT("pushLive", "Connected: changes from your other devices arrive within seconds.") : P.state === "connecting" ? IT("pushConnecting", "Connecting…") : IT("pushPolling", "Live updates aren't available right now, so Trellis checks for changes on a schedule.");
    return `<p class="muted w10d-small" data-w10d-push="${esc(P.state)}">${esc(s)}</p>`;
  } });
  cat("w10d-push", "data");
})();
