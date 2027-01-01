/* Time tracking presence across devices: "tracking on another device" banner (W7D; prefix w7d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7d-pres-here, w7d-pres-stop. Registers: AFTER, Hooks: tracking:start, tracking:after. Settings
 *   written: trackPresence.
 * Tests: wave7-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W7D) return;
  const W = W7D;
  const IT = LXP("w7d.");
  const { $q, deviceId, deviceName, syncKick } = W._h;

  /* ======================================================================
     TRACKING PRESENCE ACROSS DEVICES (SP-X05)
        settings.trackPresence (synced, map keyed by device id):
          "<deviceId>":       {device, taskId, title, since, on, updatedAt}   written only by that device
          "stop:<deviceId>":  {at, by, updatedAt}                             a stop request from another device
        Each device writes only its own entry (and stop requests), so a sync merge never loses a timer. When two
        devices track at once, the later start wins: the other device stops and gives back the time after that start.
     ====================================================================== */
  const STALE = 18 * 3600e3;
  const pres = () => (S.settings.trackPresence && typeof S.settings.trackPresence === "object" ? S.settings.trackPresence : {});
  const setPres = (k, v) => { setSetting("trackPresence", Object.assign({}, pres(), { [k]: v })); };
  /** Other devices' live timers from the synced presence ({id, device, taskId, title, since}), stale ones left out. */
  function others() {
    const me = deviceId(); const now = Date.now(); const P = pres();
    return Object.keys(P).filter(k => !k.startsWith("stop:") && k !== me).map(k => Object.assign({ id: k }, P[k]))
      .filter(e => e && e.on && e.taskId && e.since && now - e.since < STALE && !((P["stop:" + e.id] || {}).at >= e.since));
  }
  /* Stop here because tracking stopped / moved elsewhere at `fromMs`: this device's time after that moment is given back.
     The task's time then counts up to fromMs (t.tsdAt = fromMs, js/sync/sync.js withTime), so the other device's copy, which
     counts further, wins the time at the next sync. If a sync already brought in a copy that counts further than this
     device's last tick (t.tsdAt > tr.last: another device's time, which already holds ours up to fromMs), it is kept as is. */
  function stopFrom(tr, fromMs) {
    const t = S.tasks[tr.taskId]; const own = !t || !(Number(t.tsdAt) > Number(tr.last || 0));
    if (!own) tr.last = Date.now(); // nothing more is counted on the other device's copy
    spStop({ silent: true });
    const sec = (Date.now() - fromMs) / 1000;
    if (own && t && S.tasks[t.id] === t && sec > 0 && sec < 12 * 3600 && typeof spSubtractRecent === "function") { spSubtractRecent(t, sec); t.tsdAt = fromMs; saveTask(t); }
  }
  /* Taking over (Track here, or starting the same task another device is tracking): this device's copy of the task counts
     time only up to t.tsdAt (the other device's last sync); the other device kept tracking until now, so that gap is
     credited here. The other device gives back everything after this start (stopFrom), so nothing is counted twice. */
  Hooks.on("tracking:start", c => { c.running = S.ready ? others() : []; }); // before js/views/focus-page.js's guard (prio 10)
  Hooks.on("tracking:after", c => {
    if (c.kind !== "start") return;
    const tr = S.settings.tracking; const o = tr && tr.since !== c.before && c.running && c.running.find(e => e.taskId === tr.taskId); const t = o && S.tasks[tr.taskId];
    if (t && typeof spAddSec === "function") {
      const sec = (tr.since - Math.max(Number(t.tsdAt) || 0, o.since)) / 1000;
      if (sec > 0 && sec < 12 * 3600) { spAddSec(t, typeof spDay === "function" ? spDay(new Date(tr.since)) : today(), sec); t.tsdAt = tr.since; tr.last = tr.since; saveTask(t); }
    }
  });
  /** Act on synced presence: a stop asked from another device stops this timer; a timer started elsewhere after this one stops it here too. */
  function presenceCheck() {
    if (!S.ready || typeof spStop !== "function") return;
    const me = deviceId(); const tr = S.settings.tracking; const P = pres(); const mine = P[me];
    if (tr) {
      const stop = P["stop:" + me];
      if (stop && stop.at > tr.since) { const by = stop.by || ""; stopFrom(tr, stop.at); W.lastPresence = "stopped"; toast(IT("presStopped", "Tracking was stopped from {device}.", { device: by || IT("otherDevice", "another device") })); publish(); return; }
      const newer = others().filter(e => e.since > tr.since).sort((a, b) => b.since - a.since)[0];
      if (newer) { stopFrom(tr, newer.since); W.lastPresence = "moved"; toast(IT("presMoved", "Tracking moved to {device}.", { device: newer.device || IT("otherDevice", "another device") })); publish(); return; }
    }
    publish();
    drawPresence();
  }
  /** Publish this device's timer state (task, title, since, device name) to the synced presence when it changed, or mark it off. */
  function publish() {
    const me = deviceId(); const tr = S.settings.tracking; const mine = pres()[me];
    if (tr) {
      const t = S.tasks[tr.taskId];
      if (!mine || !mine.on || mine.taskId !== tr.taskId || mine.since !== tr.since) { setPres(me, { device: deviceName(), taskId: tr.taskId, title: t ? String(t.title || "").slice(0, 120) : "", since: tr.since, on: true, updatedAt: Date.now() }); syncKick(); }
    } else if (mine && mine.on) { setPres(me, { device: deviceName(), taskId: null, title: "", since: mine.since || 0, on: false, updatedAt: Date.now() }); syncKick(); }
  }
  W.presenceCheck = presenceCheck;
  /** The "tracking on another device" banner (latest other timer: task, device, since; Stop there / Track here); "" while this device tracks. */
  function presenceHTML() {
    if (S.settings.tracking) return "";
    const o = others().sort((a, b) => b.since - a.since)[0]; if (!o) return "";
    const t = S.tasks[o.taskId]; const title = (t && t.title) || o.title || IT("aTask", "a task");
    const when = new Date(o.since).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `<span class="w7d-pres-dot" aria-hidden="true"></span><span class="w7d-pres-t">${esc(IT("presOn", "Tracking on {device}: “{title}” since {time}", { device: o.device || IT("otherDevice", "another device"), title: title.slice(0, 60), time: when }))}</span><span class="w7d-pres-b"><button type="button" class="btn sm" data-act="w7d-pres-here" data-v="${esc(o.id)}" ${t && !t.deletedAt ? "" : "disabled"}>${esc(IT("presHere", "Track here"))}</button><button type="button" class="btn sm" data-act="w7d-pres-stop" data-v="${esc(o.id)}">${esc(IT("presStop", "Stop"))}</button></span>`;
  }
  /** Show, update or remove the presence banner at the top of the list area. */
  function drawPresence() {
    const host = $q("#scroll") || $q("#view"); if (!host) return;
    let el = $q("#w7dPresence"); const h = presenceHTML();
    if (!h) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "w7dPresence"; el.className = "w7d-pres"; el.setAttribute("role", "status"); host.prepend(el); }
    if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
  }
  ACT["w7d-pres-here"] = el => { const o = others().find(e => e.id === el.dataset.v); if (!o || !S.tasks[o.taskId]) return; spStart(o.taskId, { silent: true }); toast(IT("presTook", "Tracking “{title}” here now. {device} stops on its next sync.", { title: String(S.tasks[o.taskId].title || "").slice(0, 40), device: o.device || IT("otherDevice", "another device") })); presenceCheck(); syncKick(); };
  ACT["w7d-pres-stop"] = el => { const id = el.dataset.v; setPres("stop:" + id, { at: Date.now(), by: deviceName(), updatedAt: Date.now() }); toast(IT("presStopSent", "Stop sent. The other device stops tracking on its next sync.")); drawPresence(); syncKick(); };
  AFTER.push(() => { try { presenceCheck(); } catch (e) { console.error(e); } });
  setInterval(() => { try { presenceCheck(); } catch (e) { /* the next tick tries again */ } }, 3000);

  addStyle(`
  .w7d-pres{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 8px;padding:6px 10px;border:1px solid var(--accent);border-radius:8px;background:var(--surface);font-size:13px}
  .w7d-pres-dot{width:8px;height:8px;border-radius:50%;background:var(--accent);flex:none;animation:w7dPulse 1.6s ease-in-out infinite}.w7d-pres-t{flex:1;min-width:0;overflow-wrap:anywhere}.w7d-pres-b{display:flex;gap:6px}
  @keyframes w7dPulse{50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.w7d-pres-dot{animation:none}}
  `);
})();
