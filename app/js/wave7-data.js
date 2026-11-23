/* Wave-7 data / sync / integration fixes (prefix w7d). Tests: test/wave7-data.smoke.js (W7D-xx ids cited in
 * docs/benchmarks/FULL-*.md). Targeted fixes live in the earlier modules and point here:
 *   - js/integrations-extra.js  Planner: new tasks are assigned to the signed-in user; the default plan's own tasks are read (MS To Do 48)
 *   - js/wave5-big.js           Trello sign-in: pending marker in localStorage, token handed back to the original tab (VK-S05)
 *   - js/core/engine.js              Duplicate: file attachments stay behind, checklist items get new ids (Mindwtr A21)
 *   - js/plane/plane.js            command palette "Commands" group (plug-in commands)
 *   - js/ui-extra.js            "url:" backgrounds (Unsplash photos, hotlinked as Unsplash requires)
 *   - js/wave6-ui.js, ui-todo-tt.js, wave5-ui.js  lunar dates from js/calendar/lunar.js (embedded table) instead of ICU
 * Sections below:
 *   1. Trello token hand-off between tabs (installed web app opens Trello in a new tab)
 *   2. Tracking presence across devices (SP-X05): settings.trackPresence (synced)
 *   3. Plug-in commands: command palette, task context menu, rebindable keys, commands of shared plug-ins (OmniFocus 60)
 *   4. Plug-in catalogue (SP-D15): bundled, reviewed example plug-ins
 *   5. Unsplash backgrounds (VK-P06)
 *   6. Large local attachments in IndexedDB (TickTick 37)
 *   7. Duplicate button on done rows (Mindwtr A21)
 *   8. Lunar festivals and solar terms in the calendar (TickTick 116 / 57) */
"use strict";
const Wave7Data = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w7d." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W7D = { msg: {}, busy: {}, test: {} };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w7d-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w7d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w7d-msg" role="status" data-w7d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const $q = s => document.querySelector(s);
  const $qa = s => [...document.querySelectorAll(s)];
  const J = JSON.stringify;
  const deviceId = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser");
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || IT("thisDevice", "another device");
  const directNet = () => !!window.TRELLIS_PLATFORM || !(window.claude && window.claude.use);
  const syncKick = (() => { let tm = null; return () => { clearTimeout(tm); tm = setTimeout(() => { try { const p = (META().get("sync", {}) || {}).provider; if (p && typeof syncNow === "function") syncNow(p).then(() => { if (typeof render === "function") render(); }, () => {}); } catch (e) {} }, 800); }; })();
  const wrapGlobal = (name, make) => { if (typeof window[name] !== "function") return false; window[name] = make(window[name]); return true; };

  /* ======================================================================
     1. TRELLO SIGN-IN HAND-OFF (VK-S05). js/wave5-big.js accepts the #token= fragment when the pending marker is in
        sessionStorage (same tab) or localStorage (a new tab opened by the installed web app), stores it, and announces
        it on BroadcastChannel("trellis-trello") and in localStorage "w5bTrelloHandoff". The original tab adopts it here;
        the new tab says where to continue.
     ====================================================================== */
  function adoptTrello(token, stored) {
    if (!/^[A-Za-z0-9]{32,256}$/.test(String(token || ""))) return;
    const cur = META().get("w5bTrello", {}) || {};
    if (cur.token === token && !stored) return;
    if (W.trelloLast === token) return;
    W.trelloLast = token;
    if (cur.token !== token) META().set("w5bTrello", Object.assign({}, cur, { token }));
    W.trelloAdopted = (W.trelloAdopted || 0) + 1;
    try { localStorage.removeItem("w5bTrelloPendingAt"); sessionStorage.removeItem("w5bTrelloPending"); } catch (e) {}
    if (typeof toast === "function") toast(IT("trAdopted", "Signed in with Trello. Press Load boards to pick a board."));
    refresh();
  }
  try { const bc = new BroadcastChannel("trellis-trello"); bc.onmessage = e => { const d = e.data || {}; if (d.type === "token") adoptTrello(d.token); }; W.trelloChannel = bc; } catch (e) {}
  /* rtc (SUP-05): the hand-off entry is a signal ({at}); the token is read from the encrypted vault that the other tab wrote
     (it can arrive a moment after the signal), and the entry is removed right after use. Older entries with a token still work. */
  const fromVault = (t0, tries) => {
    const go = () => (typeof TrellisVault !== "undefined" ? TrellisVault.reload() : Promise.resolve()).then(() => { const t = (META().get("w5bTrello", {}) || {}).token; if (t && Date.now() - t0 < 15 * 60000) { adoptTrello(t, true); try { localStorage.removeItem("w5bTrelloHandoff"); } catch (x) {} } else if (tries > 0) setTimeout(() => fromVault(t0, tries - 1), 250); });
    go().catch(() => {});
  };
  window.addEventListener("storage", e => { if (e.key !== "w5bTrelloHandoff" || !e.newValue) return; try { const d = JSON.parse(e.newValue); if (d && Date.now() - (d.at || 0) < 15 * 60000) { if (d.token) { adoptTrello(d.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(d.at, 20); } } catch (x) {} });
  if (window.__w7dTrelloReturned) {
    // This tab was opened for the sign-in: the token is saved (shared with the original tab). Clean up and say so.
    setTimeout(() => { try { localStorage.removeItem("w5bTrelloHandoff"); } catch (e) {} }, 3000);
    const showDone = () => { if (!document.body || $q("#w7dTrDone")) return; const d = document.createElement("div"); d.id = "w7dTrDone"; d.className = "banner w7d-trdone"; d.setAttribute("role", "status"); d.innerHTML = `<span>${esc(IT("trDoneTab", "Signed in with Trello. You can close this tab and go back to the Trellis window you started from."))}</span><button type="button" class="btn sm" data-act="w7d-tr-close">${esc(IT("trClose", "Close this tab"))}</button>`; document.body.prepend(d); };
    if (document.body) showDone(); else document.addEventListener("DOMContentLoaded", showDone, { once: true });
  } else { try { const h = JSON.parse(localStorage.getItem("w5bTrelloHandoff") || "null"); if (h && Date.now() - (h.at || 0) < 15 * 60000) { if (h.token) { adoptTrello(h.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(h.at, 20); } else if (h) localStorage.removeItem("w5bTrelloHandoff"); } catch (e) {} }
  ACT["w7d-tr-close"] = () => { try { window.close(); } catch (e) {} const b = $q("#w7dTrDone"); if (b) b.remove(); };

  /* ======================================================================
     2. TRACKING PRESENCE ACROSS DEVICES (SP-X05)
        settings.trackPresence (synced, map keyed by device id):
          "<deviceId>":       {device, taskId, title, since, on, updatedAt}   written only by that device
          "stop:<deviceId>":  {at, by, updatedAt}                             a stop request from another device
        Each device writes only its own entry (and stop requests), so a sync merge never loses a timer. When two
        devices track at once, the later start wins: the other device stops and gives back the time after that start.
     ====================================================================== */
  const STALE = 18 * 3600e3;
  const pres = () => (S.settings.trackPresence && typeof S.settings.trackPresence === "object" ? S.settings.trackPresence : {});
  const setPres = (k, v) => { S.settings.trackPresence = Object.assign({}, pres(), { [k]: v }); saveSettings(); };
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
  if (typeof window.spStart === "function") {
    const s0 = window.spStart;
    window.spStart = function () {
      const before = S.settings.tracking ? S.settings.tracking.since : 0; const running = S.ready ? others() : [];
      const r = s0.apply(this, arguments);
      const tr = S.settings.tracking; const o = tr && tr.since !== before && running.find(e => e.taskId === tr.taskId); const t = o && S.tasks[tr.taskId];
      if (t && typeof spAddSec === "function") {
        const sec = (tr.since - Math.max(Number(t.tsdAt) || 0, o.since)) / 1000;
        if (sec > 0 && sec < 12 * 3600) { spAddSec(t, typeof spDay === "function" ? spDay(new Date(tr.since)) : today(), sec); t.tsdAt = tr.since; tr.last = tr.since; saveTask(t); }
      }
      return r;
    };
  }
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
  function publish() {
    const me = deviceId(); const tr = S.settings.tracking; const mine = pres()[me];
    if (tr) {
      const t = S.tasks[tr.taskId];
      if (!mine || !mine.on || mine.taskId !== tr.taskId || mine.since !== tr.since) { setPres(me, { device: deviceName(), taskId: tr.taskId, title: t ? String(t.title || "").slice(0, 120) : "", since: tr.since, on: true, updatedAt: Date.now() }); syncKick(); }
    } else if (mine && mine.on) { setPres(me, { device: deviceName(), taskId: null, title: "", since: mine.since || 0, on: false, updatedAt: Date.now() }); syncKick(); }
  }
  W.presenceCheck = presenceCheck;
  function presenceHTML() {
    if (S.settings.tracking) return "";
    const o = others().sort((a, b) => b.since - a.since)[0]; if (!o) return "";
    const t = S.tasks[o.taskId]; const title = (t && t.title) || o.title || IT("aTask", "a task");
    const when = new Date(o.since).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `<span class="w7d-pres-dot" aria-hidden="true"></span><span class="w7d-pres-t">${esc(IT("presOn", "Tracking on {device}: “{title}” since {time}", { device: o.device || IT("otherDevice", "another device"), title: title.slice(0, 60), time: when }))}</span><span class="w7d-pres-b"><button type="button" class="btn sm" data-act="w7d-pres-here" data-v="${esc(o.id)}" ${t && !t.deletedAt ? "" : "disabled"}>${esc(IT("presHere", "Track here"))}</button><button type="button" class="btn sm" data-act="w7d-pres-stop" data-v="${esc(o.id)}">${esc(IT("presStop", "Stop"))}</button></span>`;
  }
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
  setInterval(() => { try { presenceCheck(); } catch (e) {} }, 3000);

  /* ======================================================================
     3. PLUG-IN COMMANDS EVERYWHERE (OmniFocus 60)
        trellis.command(id, label, fn, {context: "task"}) also puts the command in the task context menu (fn gets the
        task). Every running plug-in's commands — the device's own and allowed shared ones — are in the command palette
        ("Commands"), get a rebindable key action ("Plug-in: …" in Settings → Keyboard), and are listed with run buttons in
        Settings → Integrations → Plug-in commands.
     ====================================================================== */
  const OP = () => window.OrgPlugins || null;
  const cmdList = () => { const o = OP(); if (!o || !o.running) return []; const out = []; Object.keys(o.running).forEach(pid => { const r = o.running[pid]; (r.commands || []).forEach(c => out.push({ pid, id: c.id, label: c.label, context: c.context || "", name: r.name || "" })); }); return out; };
  W.cmdList = cmdList;
  function runCommand(pid, cid, data) {
    const o = OP(); const r = o && o.running && o.running[pid]; if (!r || !(r.commands || []).some(c => c.id === cid)) return false;
    try { r.frame.contentWindow.postMessage({ oxEvent: "command:" + cid, data: data == null ? null : JSON.parse(JSON.stringify(data)) }, "*"); } catch (e) { return false; }
    W.lastRun = pid + "|" + cid; return true;
  }
  W.runCommand = runCommand;
  const keyId = (pid, cid) => "plg." + pid + "." + cid;
  const curTaskData = () => { const id = S.openId || (typeof kbCurrentId === "function" ? kbCurrentId() : null); const t = id && S.tasks[id]; return t && typeof OrgX !== "undefined" ? OrgX.pluginTask(t, S.projects) : null; };
  function registerKeys() {
    if (!window.UX || typeof UX.addKeyActions !== "function") return;
    UX.addKeyActions(cmdList().map(c => [keyId(c.pid, c.id), "Plug-in: " + c.label, () => runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) ? undefined : false, () => IT("keyLabel", "Plug-in: {label}", { label: c.label })]), {});
  }
  // Keys bound to plug-in commands that this page has not seen yet (plug-ins start a moment after load): register them
  // from settings.keyMap so the key works as soon as the plug-in is running.
  function registerBoundKeys() {
    if (!window.UX || typeof UX.addKeyActions !== "function") return;
    const km = S.settings.keyMap || {};
    UX.addKeyActions(Object.keys(km).filter(k => /^plg\.[^.]+\..+/.test(k)).map(k => { const m = /^plg\.([^.]+)\.(.+)$/.exec(k); return [k, "Plug-in: " + m[2], () => { const c = cmdList().find(x => x.pid === m[1] && x.id === m[2]); return c && runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) ? undefined : false; }, () => { const c = cmdList().find(x => x.pid === m[1] && x.id === m[2]); return IT("keyLabel", "Plug-in: {label}", { label: c ? c.label : m[2] }); }]; }), {});
  }
  if (OP() && OP().API) {
    const API = OP().API;
    const cmd0 = API.command;
    API.command = function (args, r) { const res = cmd0.apply(this, arguments); setTimeout(registerKeys, 0); return res; };
    API["command.options"] = ([id, o], r) => { id = String(id).slice(0, 40); const c = (r.commands || []).find(x => x.id === id); if (!c) throw new Error("unknown command " + id); c.context = o && o.context === "task" ? "task" : ""; if (/^settings/.test(String(S.route || ""))) refresh(); return true; };
    API["view.sort"] = ([k]) => { const ok = typeof SORTS !== "undefined" ? SORTS.map(x => x[0]) : ["default", "due", "priority", "title"]; if (!ok.includes(k)) throw new Error("sort must be one of " + ok.join(", ")); const v = typeof curView === "function" ? curView() : String(S.route || ""); if (typeof lpSet === "function") lpSet("sort:" + v, k === "default" ? null : k); if (typeof renderBody === "function") renderBody(); return { view: v, sort: k }; };
    API["app.today"] = () => today();
    API["tasks.completed"] = ([q]) => {
      q = q && typeof q === "object" ? q : {}; const T = today(); const day = t => (t.completedAt ? (typeof dayOfMs === "function" ? dayOfMs(t.completedAt) : localDay(t.completedAt)) : null);
      let from = null, to = null;
      if (q.today) from = to = T;
      if (q.olderThanDays != null) { const n = Math.max(0, Math.min(36500, Math.round(+q.olderThanDays) || 0)); to = addDays(T, -n - 1); }
      if (typeof q.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q.from)) from = q.from;
      if (typeof q.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) to = q.to;
      return all().filter(t => t.status === "done" && !t.deletedAt && t.completedAt).filter(t => { const d = day(t); return d && (!from || d >= from) && (!to || d <= to); }).slice(0, 500).map(t => Object.assign(OrgX.pluginTask(t, S.projects), { completedOn: day(t) }));
    };
    API["tasks.archive"] = ([ids], r) => { const list = (Array.isArray(ids) ? ids : [ids]).slice(0, 500).map(String); let n = 0; list.forEach(id => { const t = S.tasks[id]; if (t && !t.deletedAt && t.status === "done" && typeof archiveTask === "function") { archiveTask(id); n++; } }); return n; };
  }
  function localDay(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  const BOOT7 = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="w7"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;var oc=t.command;t.command=function(id,label,fn,o){var r=oc(id,label,fn);if(o&&typeof o==="object")c("command.options",[String(id),{context:String(o.context||"")}]);return r;};
t.view={sort:function(k){return c("view.sort",[String(k)])}};t.app={today:function(){return c("app.today",[])}};
t.tasks.completed=function(q){return c("tasks.completed",[q||{}])};t.tasks.archive=function(ids){return c("tasks.archive",[ids])};})();`;
  window.OXPLG_BOOT = String(window.OXPLG_BOOT || "") + "\n" + BOOT7;
  // command palette: refresh our entries in window.PAL_EXTRA every time the palette opens
  const palEntries = () => cmdList().map(c => ({ w7d: true, group: "Commands", label: c.label, hint: IT("palHint", "Plug-in {name}", { name: c.name }), run: () => runCommand(c.pid, c.id, c.context === "task" ? curTaskData() : null) }));
  function palSync() { const cur = (window.PAL_EXTRA || []).filter(x => !x.w7d); window.PAL_EXTRA = cur.concat(palEntries()); }
  W.palSync = palSync;
  const wrapPalette = () => { if (typeof window.openPalette !== "function" || window.openPalette.w7d) return; const o = window.openPalette; const f = function () { palSync(); return o.apply(this, arguments); }; f.w7d = true; window.openPalette = f; try { if (typeof openPalette !== "undefined") openPalette = f; } catch (e) {} }; // eslint-disable-line no-global-assign
  wrapPalette();
  if (ACT["palette"]) { const o = ACT["palette"]; ACT["palette"] = function () { palSync(); return o.apply(this, arguments); }; }
  // task context menu (ui-interact.js → taskMenuExtrasHTML / runTaskMenuExtra, defined in ui-outline.js)
  if (typeof taskMenuExtrasHTML === "function") {
    const h0 = taskMenuExtrasHTML;
    taskMenuExtrasHTML = function (t, mb) { // eslint-disable-line no-global-assign
      let h = h0.apply(this, arguments) || "";
      const cs = cmdList().filter(c => c.context === "task");
      if (cs.length && typeof mb === "function") h += "<hr>" + cs.map(c => mb("w7d-plg", esc(c.label), "bolt", `data-v="${esc(c.pid + "|" + c.id)}" title="${esc(IT("palHint", "Plug-in {name}", { name: c.name }))}"`)).join("");
      return h;
    };
  }
  if (typeof runTaskMenuExtra === "function") {
    const r0 = runTaskMenuExtra;
    runTaskMenuExtra = function (cm, v, ids) { // eslint-disable-line no-global-assign
      if (cm === "w7d-plg") { const [pid, cid] = String(v || "").split("|"); const t = S.tasks[ids && ids[0]]; runCommand(pid, cid, t ? OrgX.pluginTask(t, S.projects) : null); return true; }
      return r0.apply(this, arguments);
    };
  }
  SETTINGS_SECTIONS.push({ id: "w7d-plgcmd", title: () => IT("cmdTitle", "Plug-in commands"), html: () => {
    const list = cmdList(); const eff = id => (window.UX && UX.effKey ? UX.effKey(id) : "");
    if (!list.length) return `<p class="muted w7d-small">${esc(IT("cmdNone", "No plug-in commands yet. Commands of running plug-ins (your own and shared ones you allowed) appear here, in the command palette (Ctrl+K) and, when a plug-in asks for it, in the task menu."))}</p>`;
    return `<p class="muted w7d-small">${esc(IT("cmdHelp", "Run a command here, from the command palette (Ctrl+K) or with a key. Commands marked “task menu” also appear when you right-click a task."))}</p><div class="stack w7d-cmds">${list.map(c => { const k = eff(keyId(c.pid, c.id)); const rec = window.UX && UX.rec === keyId(c.pid, c.id); return `<div class="hstack w7d-cmd" data-cmd="${esc(c.id)}"><span class="w7d-cmd-l"><b>${esc(c.label)}</b> <span class="muted w7d-small">${esc(c.name)}${c.context === "task" ? " · " + esc(IT("cmdTaskMenu", "task menu")) : ""}</span></span><span class="sp"></span><button type="button" class="btn sm" data-act="ox-plg-run" data-id="${esc(c.pid)}" data-v="${esc(c.id)}">${esc(IT("cmdRun", "Run"))}</button><button type="button" class="btn sm" data-act="ux-rebind" data-v="${esc(keyId(c.pid, c.id))}" title="${esc(IT("cmdKeyT", "Set a keyboard shortcut"))}">${esc(rec ? IT("cmdKeyRec", "Press a key…") : k ? IT("cmdKey", "Key: {key}", { key: k }) : IT("cmdNoKey", "Add a key"))}</button></div>`; }).join("")}</div>`;
  } });
  cat("w7d-plgcmd", "integrations");
  // org-extra's ox-plg-run only finds the device's own plug-ins' frames through running[], which also holds shared ones
  ACT["ox-plg-run"] = el => { runCommand(el.dataset.id, el.dataset.v, null); };
  whenReady(() => { registerBoundKeys(); registerKeys(); wrapPalette(); });

  /* ======================================================================
     4. PLUG-IN CATALOGUE (SP-D15): example plug-ins shipped with Trellis and reviewed in this repository. Installing one
        adds it to this device's plug-ins (same sandboxed iframe and checked API as pasted code) after you read the code.
     ====================================================================== */
  const CATALOG = [
    { key: "sort-priority", v: 1, name: () => IT("catSortN", "Sort by priority"), desc: () => IT("catSortD", "A command that sorts the list you are looking at by priority (highest first). Change it back in the list's View menu."),
      code: `// Sort by priority (Trellis catalogue, v1)
trellis.command("sort-priority", "Sort this list by priority", async () => {
  await trellis.view.sort("priority");
  trellis.toast("Sorted by priority");
});` },
    { key: "archive-old", v: 1, name: () => IT("catArchN", "Archive done older than N days"), desc: () => IT("catArchD", "Asks for a number of days and archives the tasks you completed before then."),
      code: `// Archive done tasks older than N days (Trellis catalogue, v1)
trellis.command("archive-old", "Archive done tasks older than N days", async () => {
  const v = await trellis.ui.prompt("Archive old done tasks", "Archive tasks completed more than this many days ago:", "30");
  if (v == null) return;
  const days = Math.round(Number(v));
  if (!(days >= 0)) { await trellis.ui.alert("Archive old done tasks", "Enter a number of days, e.g. 30."); return; }
  const old = await trellis.tasks.completed({ olderThanDays: days });
  const n = old.length ? await trellis.tasks.archive(old.map(t => t.id)) : 0;
  trellis.toast("Archived " + n + (n === 1 ? " task" : " tasks"));
});` },
    { key: "daily-summary", v: 1, name: () => IT("catSumN", "Daily summary"), desc: () => IT("catSumD", "Shows what you finished today and what is still due or planned for today."),
      code: `// Daily summary (Trellis catalogue, v1)
trellis.command("daily-summary", "Daily summary", async () => {
  const today = await trellis.app.today();
  const done = await trellis.tasks.completed({ today: true });
  const open = (await trellis.tasks.list("")).filter(t => !t.done && ((t.due && t.due.slice(0, 10) <= today) || (t.planned && t.planned.slice(0, 10) <= today)));
  const lines = ["Done today: " + done.length].concat(done.slice(0, 10).map(t => "✓ " + t.title), ["", "Still due or planned: " + open.length], open.slice(0, 10).map(t => "• " + t.title));
  await trellis.ui.alert("Daily summary " + today, lines.join("\\n"));
});` },
    { key: "snooze-week", v: 1, name: () => IT("catSnoozeN", "Snooze a week"), desc: () => IT("catSnoozeD", "Adds “Snooze a week” to the task menu (right-click a task): the task starts again in 7 days."),
      code: `// Snooze a week (Trellis catalogue, v1): a task-menu command
trellis.command("snooze-week", "Snooze a week", async t => {
  if (!t) { trellis.toast("Right-click a task and choose Snooze a week."); return; }
  const today = await trellis.app.today();
  const base = t.start && t.start.slice(0, 10) > today ? t.start.slice(0, 10) : today;
  const d = new Date(base + "T12:00:00"); d.setDate(d.getDate() + 7);
  const s = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  await trellis.tasks.update(t.id, { start: s });
  trellis.toast("Snoozed until " + s);
}, { context: "task" });` },
  ];
  W.CATALOG = CATALOG;
  const PKEY = "trellis-plugins-v1";
  const pstate = () => { try { return JSON.parse(localStorage.getItem(PKEY) || "null") || { enabled: false, list: [] }; } catch (e) { return { enabled: false, list: [] }; } };
  const psave = s => { try { localStorage.setItem(PKEY, JSON.stringify(s)); return true; } catch (e) { return false; } };
  const ui = () => (S.ui.w7d = S.ui.w7d || {});
  ACT["w7d-cat-install"] = el => {
    const c = CATALOG.find(x => x.key === el.dataset.v); if (!c) return;
    if (ui().catConfirm !== c.key) { ui().catConfirm = c.key; refresh(); return; }
    ui().catConfirm = null;
    const s = pstate(); const id = "cat-" + c.key; const ex = s.list.find(p => p.id === id);
    if (ex) Object.assign(ex, { code: c.code, name: c.name(), catalog: c.key, v: c.v }); else s.list.push({ id, name: c.name(), code: c.code, on: true, catalog: c.key, v: c.v });
    if (!psave(s)) { say("cat", IT("catSaveFail", "Couldn't save the plug-in on this device."), "err"); return; }
    if (OP() && OP().sync) OP().sync();
    say("cat", s.enabled ? IT("catInstalled", "{name} is installed and running.", { name: c.name() }) : IT("catInstalledOff", "{name} is installed. Turn on “Allow plugins on this device” above to run it.", { name: c.name() }), "ok");
  };
  ACT["w7d-cat-remove"] = el => { const s = pstate(); s.list = s.list.filter(p => p.id !== "cat-" + el.dataset.v); psave(s); if (OP() && OP().sync) OP().sync(); refresh(); };
  SETTINGS_SECTIONS.push({ id: "w7d-catalog", title: () => IT("catTitle", "Plug-in catalogue"), html: () => {
    const s = pstate(); const u = ui();
    return `<p class="muted w7d-small">${esc(IT("catHelp", "Example plug-ins that come with Trellis. Each one runs like a plug-in you paste: in a sandbox, with only the task API, and only after you read the code and install it on this device."))}</p>
      <div class="stack w7d-cat">${CATALOG.map(c => { const inst = s.list.find(p => p.id === "cat-" + c.key); const old = inst && (inst.v || 0) < c.v; const conf = u.catConfirm === c.key;
        return `<div class="card w7d-cat-item" data-cat="${esc(c.key)}"><div class="hstack"><b>${esc(c.name())}</b><span class="sp"></span>${inst ? `<span class="chip on">${esc(old ? IT("catOld", "update available") : IT("catIsInst", "installed"))}</span>` : ""}${!inst || old || conf ? `<button type="button" class="btn sm ${conf ? "primary" : ""}" data-act="w7d-cat-install" data-v="${esc(c.key)}">${esc(conf ? IT("catConfirm", "I read the code: install") : old ? IT("catUpdate", "Review update") : IT("catInstall", "Review and install"))}</button>` : ""}${inst ? `<button type="button" class="btn sm" data-act="w7d-cat-remove" data-v="${esc(c.key)}">${esc(IT("catRemove", "Remove"))}</button>` : ""}</div>
          <p class="muted w7d-small">${esc(c.desc())}</p><details ${conf ? "open" : ""}><summary>${esc(IT("catCode", "Code"))}</summary><pre class="code w7d-code">${esc(c.code)}</pre></details></div>`; }).join("")}</div>${msgHTML("cat")}`;
  } });
  cat("w7d-catalog", "integrations");

  /* ======================================================================
     5. UNSPLASH BACKGROUNDS (VK-P06): search with the user's own Unsplash access key (the API allows CORS), use the
        photo by its Unsplash URL (hotlinking, as Unsplash's API guidelines require), trigger the download endpoint,
        and credit the photographer under the list. The claude.ai page can't reach Unsplash: the search is offered in
        the apps and the installed web app.
     ====================================================================== */
  const UNS = () => META().get("w7dUnsplash", {}) || {};
  const UTM = "utm_source=trellis&utm_medium=referral";
  const withUtm = u => { try { const x = new URL(u); if (!/^https:$/.test(x.protocol)) return "https://unsplash.com/?" + UTM; x.search += (x.search ? "&" : "") + UTM; return x.toString(); } catch (e) { return "https://unsplash.com/?" + UTM; } };
  const IMG_OK = u => /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/.test(String(u || ""));
  W.uns = { results: [], q: "" };
  async function unsSearch(q) {
    const key = UNS().key; const srv = !key && window.W9P && W9P.unsplashServer ? await W9P.unsplashServer() : null; // wave 9: the sync server's Unsplash proxy (operator key)
    if (!key && !srv) { say("uns", IT("unsNeedKey", "Add your Unsplash access key first."), "err"); return; }
    W.busy.uns = true; W.uns.q = q; reUns();
    try {
      const r = srv ? await (W.test.fetch || fetch)(`${srv.base}/v1/unsplash/search?query=${encodeURIComponent(q)}`, { headers: { Authorization: "Bearer " + srv.token } })
        : await (W.test.fetch || fetch)(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=12&orientation=landscape&content_filter=high`, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" } });
      if (r.status === 401 || r.status === 403) throw new Error(IT("unsBadKey", "Unsplash refused the access key."));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      W.uns.results = ((j && j.results) || []).filter(p => p && p.id && p.urls && IMG_OK(p.urls.regular) && IMG_OK(p.urls.thumb || p.urls.small)).map(p => ({ id: p.id, thumb: p.urls.small || p.urls.thumb, url: p.urls.regular, alt: p.alt_description || p.description || "", author: (p.user && p.user.name) || "Unsplash", authorUrl: (p.user && p.user.links && p.user.links.html) || "https://unsplash.com", dl: p.links && p.links.download_location }));
      W.msg.uns = W.uns.results.length ? null : { msg: IT("unsNone", "No photos found. Try another word."), kind: "" };
    } catch (e) { W.uns.results = []; W.msg.uns = { msg: IT("unsErr", "Unsplash search didn't work: {msg}", { msg: (e && e.message) || String(e) }), kind: "err" }; }
    finally { W.busy.uns = false; reUns(); }
  }
  function unsHTML(route) {
    if (!directNet()) return `<div class="w7d-uns"><div class="lbl">${esc(IT("unsTitle", "Photos from Unsplash"))}</div><p class="muted w7d-small">${esc(IT("unsPage", "Unsplash search needs the Trellis apps or the installed web app; this page can't reach Unsplash."))}</p></div>`;
    const ownKey = UNS().key; const key = ownKey || (window.W9P && W9P.unsplashReady && W9P.unsplashReady()); const th = window.UX && UX.themeOf ? UX.themeOf(route) || {} : {}; const cr = th.credit && String(th.bg || "") === "url:" + th.credit.url ? th.credit : null;
    return `<div class="w7d-uns"><div class="lbl">${esc(IT("unsTitle", "Photos from Unsplash"))}</div>
      ${cr ? `<p class="w7d-small w7d-uns-cur">${creditHTML(cr)}</p>` : ""}
      ${key ? `<form class="hstack w7d-uns-f" data-form="w7d-uns-q" data-route="${esc(route)}" autocomplete="off"><input class="ctl" name="q" value="${esc(W.uns.q || "")}" placeholder="${esc(IT("unsPh", "Search photos, e.g. mountains"))}" aria-label="${esc(IT("unsPh", "Search photos, e.g. mountains"))}"><button class="btn sm" ${W.busy.uns ? "disabled" : ""}>${esc(W.busy.uns ? IT("unsBusy", "Searching…") : IT("unsGo", "Search"))}</button></form>
        <div class="w7d-uns-grid">${W.uns.results.map(p => `<figure class="w7d-uns-p"><button type="button" class="ux-sw" data-act="w7d-uns-use" data-route="${esc(route)}" data-v="${esc(p.id)}" title="${esc(p.alt || p.author)}" aria-label="${esc(IT("unsUse", "Use this photo by {name}", { name: p.author }))}"><span class="ux-sw-img" style="background-image:url(&quot;${esc(p.thumb)}&quot;);background-size:cover"></span></button><figcaption class="w7d-small"><a href="${esc(withUtm(p.authorUrl))}" target="_blank" rel="noopener">${esc(p.author)}</a></figcaption></figure>`).join("")}</div>
        <p class="muted w7d-small">${IT("unsPowered", "Photos from {unsplash}. The photographer is credited under the list.", { unsplash: `<a href="https://unsplash.com/?${UTM}" target="_blank" rel="noopener">Unsplash</a>` })} ${ownKey ? `<button type="button" class="btn sm link" data-act="w7d-uns-forget">${esc(IT("unsForget", "Forget my key"))}</button>` : ""}</p>`
        : `<p class="muted w7d-small">${esc(IT("unsKeyHelp", "Search Unsplash with your own access key (free at unsplash.com/developers → New application → Access Key). It is kept on this device."))}</p><form class="hstack" data-form="w7d-uns-key" autocomplete="off"><input class="ctl" name="key" placeholder="${esc(IT("unsKeyPh", "Unsplash access key"))}" aria-label="${esc(IT("unsKeyPh", "Unsplash access key"))}"><button class="btn sm">${esc(IT("unsSave", "Save"))}</button></form>`}
      ${msgHTML("uns")}</div>`;
  }
  function creditHTML(cr) {
    return IT("unsCredit", "Photo by {name} on {unsplash}", { name: `<a href="${esc(withUtm(cr.authorUrl))}" target="_blank" rel="noopener">${esc(cr.author)}</a>`, unsplash: `<a href="https://unsplash.com/?${UTM}" target="_blank" rel="noopener">Unsplash</a>` });
  }
  function reUns() { const box = $q("#modalWrap .ux-theme-modal"); if (!box) return; const old = box.querySelector(".w7d-uns"); const route = S.ui.uxThemeRoute; if (!route) return; const h = unsHTML(route); if (old) old.outerHTML = h; else { const anchor = box.querySelector(".ux-dimrow"); if (anchor) anchor.insertAdjacentHTML("beforebegin", h); else box.insertAdjacentHTML("beforeend", h); } }
  W.reUns = reUns;
  ["ux-theme", "ux-bg-set", "ux-bg-upload"].forEach(k => { if (ACT[k]) { const o = ACT[k]; ACT[k] = function () { const r = o.apply(this, arguments); Promise.resolve(r).then(() => reUns()); reUns(); return r; }; } });
  ACT["form:w7d-uns-key"] = f => { const k = f.key.value.trim(); if (!/^[A-Za-z0-9_-]{10,128}$/.test(k)) { say("uns", IT("unsKeyBad", "That doesn't look like an Unsplash access key."), "err"); reUns(); return; } META().set("w7dUnsplash", { key: k }); W.msg.uns = null; reUns(); setTimeout(() => { const i = $q('#modalWrap form[data-form="w7d-uns-q"] input'); if (i) i.focus(); }, 0); };
  ACT["w7d-uns-forget"] = () => { META().set("w7dUnsplash", {}); W.uns.results = []; reUns(); };
  ACT["form:w7d-uns-q"] = f => { const q = f.q.value.trim(); if (q) unsSearch(q); };
  ACT["w7d-uns-use"] = el => {
    const p = W.uns.results.find(x => x.id === el.dataset.v); const route = el.dataset.route; if (!p || !route || !IMG_OK(p.url)) return;
    const b = document.createElement("button"); b.dataset.route = route; b.dataset.v = "url:" + p.url; ACT["ux-bg-set"](b, new MouseEvent("click"), { v: b.dataset.v });
    const credit = { url: p.url, author: p.author, authorUrl: p.authorUrl, id: p.id };
    if (route.startsWith("project-")) { const pj = S.projects[route.slice(8)]; if (pj && pj.theme) { pj.theme = Object.assign({}, pj.theme, { credit }); saveProject(pj); } }
    else { const lt = Object.assign({}, S.settings.listThemes || {}); if (lt[route]) { lt[route] = Object.assign({}, lt[route], { credit }); S.settings.listThemes = lt; saveSettings(); } }
    // Unsplash API guideline: tell Unsplash the photo was used (download endpoint)
    const key = UNS().key; if (p.dl && key && /^https:\/\/api\.unsplash\.com\//.test(p.dl)) Promise.resolve((W.test.fetch || fetch)(p.dl, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" } })).catch(() => {});
    else if (p.dl && !key && window.W9P && W9P.unsplashPing) W9P.unsplashPing(p.dl); // wave 9: through the sync server
    reUns(); drawCredit();
  };
  function drawCredit() {
    const sc = $q("#scroll"); if (!sc) return; let el = $q("#w7dCredit");
    const th = window.UX && UX.themeOf ? UX.themeOf(String(S.route || "")) : null; const cr = th && th.credit && String(th.bg || "") === "url:" + th.credit.url ? th.credit : null;
    if (!cr) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("p"); el.id = "w7dCredit"; el.className = "w7d-credit"; sc.appendChild(el); }
    const h = creditHTML(cr); if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
  }
  AFTER.push(() => { try { drawCredit(); } catch (e) {} });

  /* ======================================================================
     6. LARGE LOCAL ATTACHMENTS (TickTick 37): files over 5 MB (up to a per-device cap, default 50 MB) are kept in
        IndexedDB in 4 MB chunks instead of inside the task. The task keeps only {id, name, size, type, local: "idb",
        device, deviceName}; that record syncs, the file itself stays on this device (the sync providers carry task
        data, not files). Other devices say where the file is.
     ====================================================================== */
  const SMALL = 5 * 1024 * 1024, CHUNK = 4 * 1024 * 1024;
  const capMB = () => { const v = +(META().get("w7dAttCap", 50)); return Number.isFinite(v) && v >= 5 ? Math.min(2048, v) : 50; };
  const FDB = "trellis-w7d-files";
  const fdb = () => new Promise((res, rej) => { try { const rq = indexedDB.open(FDB, 1); rq.onupgradeneeded = () => { const db = rq.result; db.createObjectStore("chunks"); db.createObjectStore("files", { keyPath: "id" }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  const fdo = (stores, mode, fn) => fdb().then(db => new Promise((res, rej) => { const tx = db.transaction(stores, mode); let out; Promise.resolve(fn(tx, v => { out = v; })).catch(rej); tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = () => { db.close(); rej(tx.error); }; tx.onabort = () => { db.close(); rej(tx.error || new Error("aborted")); }; }));
  const urls = new Map(); // attachment id → blob: URL
  async function putFile(id, file) {
    const n = Math.max(1, Math.ceil(file.size / CHUNK));
    await fdo(["chunks", "files"], "readwrite", tx => { const ch = tx.objectStore("chunks"); for (let i = 0; i < n; i++) ch.put(file.slice(i * CHUNK, (i + 1) * CHUNK), id + ":" + i); tx.objectStore("files").put({ id, n, size: file.size, type: file.type || "application/octet-stream", addedAt: Date.now() }); });
  }
  async function getFile(id) {
    const meta = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").get(id); rq.onsuccess = () => out(rq.result); });
    if (!meta) return null;
    const parts = await fdo(["chunks"], "readonly", (tx, out) => { const st = tx.objectStore("chunks"); const arr = new Array(meta.n); let left = meta.n; for (let i = 0; i < meta.n; i++) { const rq = st.get(id + ":" + i); rq.onsuccess = () => { arr[i] = rq.result; if (--left === 0) out(arr); }; } });
    if (!parts || parts.some(p => !p)) return null;
    return new Blob(parts, { type: meta.type });
  }
  async function delFile(id) { const meta = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").get(id); rq.onsuccess = () => out(rq.result); }).catch(() => null); await fdo(["chunks", "files"], "readwrite", tx => { for (let i = 0; i < ((meta && meta.n) || 0); i++) tx.objectStore("chunks").delete(id + ":" + i); tx.objectStore("files").delete(id); }).catch(() => {}); const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }
  W.files = { putFile, getFile, delFile, urls, capMB };
  const isBig = a => a && a.local === "idb";
  const allAtts = () => { const out = []; Object.values(S.tasks).forEach(t => (t.attachments || []).forEach(a => out.push([t, a]))); Object.values(S.projects).forEach(p => (p.attachments || []).forEach(a => out.push([p, a]))); Object.values(S.pages || {}).forEach(p => (p && p.attachments || []).forEach(a => out.push([p, a]))); return out; }; // pages: large files of an imported vault (w12n)
  async function loadUrls() {
    const me = deviceId(); let n = 0;
    for (const [, a] of allAtts()) { if (!isBig(a) || a.device !== me || urls.has(a.id)) continue; try { const b = await getFile(a.id); if (b) { urls.set(a.id, URL.createObjectURL(b)); n++; } } catch (e) {} }
    if (n && S.openId && typeof renderDrawer === "function") renderDrawer();
    return n;
  }
  W.loadUrls = loadUrls;
  const awayNote = a => a.dbx ? LX("w13c.dbxAway", "{name} is in Dropbox; it downloads here when this device syncs with Dropbox.", { name: a.name }) : IT("attAway", "{name} is stored on {device} only (over 5 MB, files that size don't sync). Open it on that device.", { name: a.name, device: a.deviceName || IT("otherDevice", "another device") });
  if (typeof window.attSrc === "function") {
    const s0 = window.attSrc;
    window.attSrc = a => { if (!isBig(a)) return s0(a); const u = a.device === deviceId() && urls.get(a.id); if (u) return u; return "data:text/plain;charset=utf-8," + encodeURIComponent(a.device === deviceId() ? IT("attLoading", "{name} is still loading from this device's storage. Try again in a moment.", { name: a.name }) : awayNote(a)); };
  }
  if (typeof window.localAttach === "function") {
    const la0 = window.localAttach;
    window.localAttach = async function (owner, files, kind = "task") {
      if (!owner || !files || !files.length) return;
      const list = [...files]; const small = list.filter(f => f.size <= SMALL); const big = list.filter(f => f.size > SMALL);
      if (small.length) await la0.call(this, owner, small, kind);
      const cap = capMB() * 1024 * 1024;
      for (const file of big) {
        if (file.size > cap) { toast(IT("attCap", "{name} is {size}: over this device's limit of {cap} for large files. Raise it in Settings → Data → Large attachments, or attach a link instead.", { name: file.name, size: fmtSize(file.size), cap: capMB() + " MB" })); W.lastAttMsg = "cap"; continue; }
        const id = newId();
        try { await putFile(id, file); }
        catch (e) { toast(IT("attStoreFail", "Couldn't store {name} on this device (storage full or blocked).", { name: file.name })); W.lastAttMsg = "fail"; continue; }
        const coll = kind === "project" ? S.projects : S.tasks; const c = coll[owner.id]; if (!c) { delFile(id); return; }
        c.attachments = (c.attachments || []).concat([{ id, name: String(file.name || "file").slice(0, 200), size: file.size, type: file.type || "application/octet-stream", local: "idb", device: deviceId(), deviceName: deviceName(), addedAt: Date.now() }]);
        if (kind === "project") saveProject(c); else saveTask(c);
        try { const b = await getFile(id); if (b) urls.set(id, URL.createObjectURL(b)); } catch (e) {}
        toast(IT("attLocal", "{name} ({size}) is kept on this device only: files over 5 MB don't sync.", { name: file.name, size: fmtSize(file.size) })); W.lastAttMsg = "local";
      }
      if (kind === "task" && S.openId === owner.id && typeof renderDrawer === "function") renderDrawer();
    };
  }
  DRAWER_SECTIONS.push(t => {
    const big = ((t && t.attachments) || []).filter(a => isBig(a) && !a.dbx && !(window.W10D && W10D.blobHandles && W10D.blobHandles(a))); // Dropbox: js/wave13-cal-more.js dbxDrawer if (!big.length) return ""; // files on the sync server: js/wave10-data.js §2
    const me = deviceId();
    return `<div class="w7d-bigatt"><div class="section-t">${esc(IT("attSection", "Large files"))}</div>${big.map(a => `<p class="muted w7d-small" data-w7d-att="${esc(a.id)}">${esc(a.device === me ? IT("attHere", "{name} ({size}) is on this device only; it doesn't sync.", { name: a.name, size: fmtSize(a.size) }) : awayNote(a))}</p>`).join("")}</div>`;
  });
  SETTINGS_SECTIONS.push({ id: "w7d-att", title: () => IT("attTitle", "Large attachments"), html: () => `<p class="muted w7d-small">${esc(IT("attHelp", "Files up to 5 MB are kept inside the task and sync with it. Bigger files are kept on this device only (in the browser's storage) up to the limit below; other devices show where they are."))}</p>
    <label class="lbl">${esc(IT("attCapL", "Largest file kept on this device (MB)"))}<input type="number" class="ctl sm" min="5" max="2048" step="5" value="${capMB()}" data-act-change="w7d-att-cap"></label>` });
  cat("w7d-att", "data");
  ACT["w7d-att-cap"] = el => { const v = Math.round(+el.value); META().set("w7dAttCap", Number.isFinite(v) ? Math.max(5, Math.min(2048, v)) : 50); refresh(); };
  // Files whose attachment is gone (task purged or file removed) are cleaned up with the hourly sweep.
  async function sweepFiles() {
    const keep = new Set(allAtts().filter(([, a]) => isBig(a)).map(([, a]) => a.id));
    const ids = await fdo(["files"], "readonly", (tx, out) => { const rq = tx.objectStore("files").getAllKeys(); rq.onsuccess = () => out(rq.result || []); }).catch(() => []);
    for (const id of ids) if (!keep.has(id)) await delFile(id);
  }
  W.sweepFiles = sweepFiles;
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => { sweepFiles().catch(() => {}); });
  const bootFiles = () => { if (S.ready) loadUrls().catch(() => {}); else setTimeout(bootFiles, 300); };
  bootFiles();

  /* ======================================================================
     7. DUPLICATE BUTTON ON DONE ROWS (Mindwtr A21): completed rows (Done / History lists) show a copy button on hover.
     ====================================================================== */
  AFTER.push(() => {
    $qa("#viewBody .row.is-done[data-id]").forEach(r => {
      if (r.querySelector(".w7d-dup")) return; const id = r.dataset.id; const anchor = r.querySelector(".row-acts") || r.lastElementChild;
      const b = `<button type="button" class="icon-btn sm w7d-dup" data-act="w7d-dup" data-id="${esc(id)}" aria-label="${esc(IT("dupRow", "Duplicate as a new task"))}" title="${esc(IT("dupRow", "Duplicate as a new task"))}">${ic("copy")}</button>`;
      if (anchor) anchor.insertAdjacentHTML("beforebegin", b); else r.insertAdjacentHTML("beforeend", b);
    });
  });
  ACT["w7d-dup"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); const c = duplicateTaskAction(el.dataset.id); if (c) W.lastDup = c.id; };

  /* ======================================================================
     8. LUNAR CALENDAR (TickTick 116 / 57): js/wave6-ui.js asks w7dLunarOf(d) for the calendar's lunar line. The
        date comes from the embedded 1900–2100 table (js/calendar/lunar.js); a lunar festival or solar term replaces
        the day number, as in TickTick.
     ====================================================================== */
  const FEST_EN = { springFestival: "Spring Festival", lantern: "Lantern Festival", dragonHead: "Dragon Raises Head", dragonBoat: "Dragon Boat Festival", qixi: "Qixi Festival", ghost: "Ghost Festival", midAutumn: "Mid-Autumn Festival", doubleNinth: "Double Ninth Festival", laba: "Laba Festival", littleNewYear: "Little New Year", newYearsEve: "Lunar New Year's Eve" };
  const TERM_EN = { minorCold: "Minor Cold", majorCold: "Major Cold", springBegins: "Start of Spring", rainWater: "Rain Water", insectsAwaken: "Awakening of Insects", springEquinox: "Spring Equinox", clearBright: "Qingming", grainRain: "Grain Rain", summerBegins: "Start of Summer", grainBuds: "Grain Buds", grainInEar: "Grain in Ear", summerSolstice: "Summer Solstice", minorHeat: "Minor Heat", majorHeat: "Major Heat", autumnBegins: "Start of Autumn", heatEnds: "End of Heat", whiteDew: "White Dew", autumnEquinox: "Autumn Equinox", coldDew: "Cold Dew", frostDescends: "Frost's Descent", winterBegins: "Start of Winter", minorSnow: "Minor Snow", majorSnow: "Major Snow", winterSolstice: "Winter Solstice" };
  const festName = f => IT("fest." + f.key, FEST_EN[f.key] || f.key);
  const termName = t => IT("term." + t.key, TERM_EN[t.key] || t.key);
  const zhUI = () => /^zh/.test(String((typeof I18n !== "undefined" && I18n.lang) || S.settings.language || ""));
  window.w7dLunarOf = d => {
    if (typeof W7Lunar === "undefined") return null;
    const c = W7Lunar.calendarInfo(d); if (!c) return null;
    const base = c.lunar.day === 1 ? c.monthText : c.dayText;
    const special = c.festival ? (zhUI() ? c.festival.zh : festName(c.festival)) : c.term ? (zhUI() ? c.term.zh : termName(c.term)) : "";
    const parts = [IT("lunarLabel", "Lunar date: {month} {day}", { month: c.monthText, day: c.dayText })];
    if (c.festival) parts.push(festName(c.festival) + " (" + c.festival.zh + ")");
    if (c.term) parts.push(IT("termLabel", "Solar term: {name}", { name: termName(c.term) + " (" + c.term.zh + ")" }));
    return { text: special || base, label: parts.join(" · "), festival: c.festival ? c.festival.key : null, term: c.term ? c.term.key : null };
  };

  addStyle(`
  .w7d-small{font-size:12px}.w7d-msg{margin:6px 0 0}
  .w7d-pres{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 8px;padding:6px 10px;border:1px solid var(--accent);border-radius:8px;background:var(--surface);font-size:13px}
  .w7d-pres-dot{width:8px;height:8px;border-radius:50%;background:var(--accent);flex:none;animation:w7dPulse 1.6s ease-in-out infinite}.w7d-pres-t{flex:1;min-width:0;overflow-wrap:anywhere}.w7d-pres-b{display:flex;gap:6px}
  @keyframes w7dPulse{50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.w7d-pres-dot{animation:none}}
  .w7d-cmd{flex-wrap:wrap;gap:6px}.w7d-cmd .sp{flex:1}.w7d-cmd-l{min-width:0;overflow-wrap:anywhere}
  .w7d-cat-item{padding:8px}.w7d-cat-item .sp{flex:1}.w7d-cat-item .hstack{flex-wrap:wrap;gap:6px}.w7d-code{max-height:260px;overflow:auto;white-space:pre-wrap;font-size:12px}
  .w7d-uns{margin:10px 0}.w7d-uns-f{gap:6px}.w7d-uns-f .ctl{flex:1;min-width:0}.w7d-uns-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin:8px 0}
  .w7d-uns-p{margin:0;min-width:0}.w7d-uns-p .ux-sw{width:100%}.w7d-uns-p figcaption{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w7d-credit{position:sticky;bottom:0;margin:12px 0 0;text-align:right;font-size:11.5px;opacity:.85}.w7d-credit a{color:inherit}
  .row .w7d-dup{opacity:0;transition:opacity .12s}.row:hover .w7d-dup,.row .w7d-dup:focus-visible{opacity:1}@media (pointer:coarse){.row .w7d-dup{opacity:.8}}
  .w7d-trdone{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  `);
  return W;
})();
if (typeof module !== "undefined") module.exports = Wave7Data;
