/* Web Push settings (notifications with Trellis closed); sync server REST helper (W10IUI: test hook; prefix w10i). */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = LXP("w10i.");
  const W = window.W10IUI = { msg: {}, busy: {}, push: { subs: null, here: null }, hooks: null, plg: { review: null, index: null }, fetch: null, env: null, newSecret: null, newIncoming: null, test: {} };
  const $1 = (s, r = document) => r.querySelector(s);
  const META = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w10i-meta-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w10i-meta-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w10i-msg" role="status" data-w10i-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const PF = () => (typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null);
  // The native Trellis apps only: desktop (Tauri) and mobile (Capacitor). The installed web app (TRELLIS_PLATFORM "pwa") is a
  // browser page with the push-capable sw.js, so it is not one of them.
  const apps = () => {
    const w = window;
    if ((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && typeof w.Capacitor.isNativePlatform === "function" && w.Capacitor.isNativePlatform())) return true;
    return ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM);
  };
  const artifact = () => !apps() && !!(window.claude && window.claude.use);
  const errMsg = e => (e && e.code === "no_server" ? IT("noServer", "Connect a Trellis Sync server first (Settings → Sync → Trellis Sync Server, direct).") : String((e && (e.message || e.code)) || e || "error").slice(0, 200));
  /* ---------------- sync server REST ---------------- */
  async function server() {
    if (W.test.server) return W.test.server;
    try { return window.W6D && typeof W6D.syncServer === "function" ? await W6D.syncServer() : null; } catch (e) { return null; }
  }
  async function api(method, path, body) {
    const s = await server(); if (!s) throw { code: "no_server" };
    const f = W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server doesn't support this yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }

  /* ---------------- 1. Notifications with Trellis closed (Web Push) ---------------- */
  const b64ToBytes = s => { const p = String(s).replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(p + "===".slice((p.length + 3) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
  const env = () => W.env || {
    supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && /^https?:$/.test(location.protocol),
    permission: () => (typeof Notification !== "undefined" ? Notification.permission : "denied"),
    requestPermission: () => Notification.requestPermission(),
    registration: () => Promise.race([navigator.serviceWorker.getRegistration().then(r => r || navigator.serviceWorker.ready), new Promise(res => setTimeout(() => res(null), 4000))]),
  };
  /** Why push can't work on this device, or "" when it can. */
  function pushBlocker() {
    if (artifact()) return IT("pushArtifact", "The claude.ai page can't receive notifications while it is closed. Open Trellis as an installed web app (from your Trellis Sync server's address) or use the Trellis apps.");
    if (apps()) return IT("pushApps", "The Trellis apps schedule reminders on this device, so they show even when the app is closed. Nothing to set up here.");
    if (!env().supported()) return IT("pushNoSupport", "This browser can't receive push notifications here. Install Trellis as a web app (Add to Home Screen / Install) from an https address and try again.");
    return "";
  }
  const labels = () => ({ complete: IT("pushComplete", "Complete"), snooze: IT("pushSnooze", "Snooze 10 min"), due: IT("pushDue", "Due"), starts: IT("pushStarts", "Starts"), planned: IT("pushPlanned", "Planned"), reminder: IT("pushReminder", "Reminder"), dueToday: IT("pushDueToday", "Due today"), startsToday: IT("pushStartsToday", "Starts today"), private: L("lock.notif") });
  /** This device's reminder preferences, which the server applies to what it pushes here (server/src/push-reminders.js). */
  const pushPrefs = () => { const st = S.settings || {}; const d = st.w10dDateRem; return { remindAtStart: st.remindAtStart !== false, remindAtDue: st.remindAtDue !== false, off: !!st.spvRemOff, dateRem: d && typeof d === "object" && /^\d{2}:\d{2}$/.test(d.time || "") ? { time: d.time, start: d.start !== false, due: d.due !== false } : null, ...(locked() ? { private: true } : {}) }; };
  // app lock: private previews, and the worker's lock flag
  const locked = () => { try { return !!localStorage.getItem("trellis-lock-v1"); } catch (e) { return false; } };
  const lockFlag = () => W10I.lockFlag({ locked: locked(), text: L("lock.notif") });
  /** Re-send this device's subscription when its reminder preferences changed since they were last sent. */
  async function pushPrefsSync() {
    const mine = META().get("w10iPush", null); if (!mine || W.busy.push || pushBlocker()) return;
    const prefs = pushPrefs(); if (JSON.stringify(prefs) === JSON.stringify(mine.prefs || null)) return;
    await lockFlag();
    try {
      const reg = await env().registration(); const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; if (!sub) return;
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      await api("POST", "/v1/push/subscriptions", { subscription: json, labels: labels(), prefs });
      META().set("w10iPush", Object.assign({}, mine, { prefs }));
    } catch (e) { /* tried again on the next settings change or start */ }
  }
  W.pushPrefs = pushPrefs; W.pushPrefsSync = pushPrefsSync;
  Hooks.on("settings:saved", () => { clearTimeout(W.prefsTimer); W.prefsTimer = setTimeout(pushPrefsSync, 1500); });
  setTimeout(pushPrefsSync, 5000);
  async function pushLoad() { try { const v = await api("GET", "/v1/push"); W.push.subs = v.subscriptions || []; W.push.key = v.publicKey; } catch (e) { W.push.subs = null; W.push.err = errMsg(e); } refresh(); }
  async function pushSubscribe() {
    if (W.busy.push) return; W.busy.push = true; say("push", IT("pushWorking", "Setting up…"));
    try {
      const why = pushBlocker(); if (why) throw { message: why };
      if (!(await server())) throw { code: "no_server" };
      const perm = env().permission() === "granted" ? "granted" : await env().requestPermission();
      if (perm !== "granted") throw { message: IT("pushDenied", "Notifications are blocked for Trellis. Allow them in the browser's site settings, then try again.") };
      const reg = await env().registration(); if (!reg || !reg.pushManager) throw { message: IT("pushNoSw", "The Trellis service worker isn't running. Reload the installed web app and try again.") };
      const v = await api("GET", "/v1/push");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(v.publicKey) });
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      await lockFlag();
      const name = (navigator.userAgentData && navigator.userAgentData.platform) || (/Android/.test(navigator.userAgent) ? "Android" : /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : /Mac/.test(navigator.userAgent) ? "Mac" : /Windows/.test(navigator.userAgent) ? "Windows" : "Browser");
      const r = await api("POST", "/v1/push/subscriptions", { subscription: json, label: IT("pushDevice", "{name} web app", { name }), labels: labels(), prefs: pushPrefs() });
      META().set("w10iPush", { endpoint: json.endpoint, id: r.id, at: Date.now(), prefs: pushPrefs() });
      W.push.subs = r.subscriptions; W.push.here = true;
      say("push", IT("pushOn", "Done. Reminders now reach this device even when Trellis is closed."), "ok");
    } catch (e) { say("push", errMsg(e), "err"); }
    finally { W.busy.push = false; refresh(); }
  }
  async function pushUnsubscribe(id) {
    W.busy.push = true; refresh();
    try {
      const mine = META().get("w10iPush", null);
      if (!id || (mine && mine.id === id)) {
        let ep = mine && mine.endpoint;
        try { const reg = !pushBlocker() ? await env().registration() : null; const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; if (sub) { ep = sub.endpoint || ep; await sub.unsubscribe(); } } catch (e) { /* the server copy is removed anyway */ }
        const r = await api("DELETE", "/v1/push/subscriptions" + (id ? "/" + encodeURIComponent(id) : ""), id ? undefined : { endpoint: ep || "" });
        META().set("w10iPush", null); W.push.here = false; W.push.subs = r.subscriptions;
      } else { const r = await api("DELETE", "/v1/push/subscriptions/" + encodeURIComponent(id)); W.push.subs = r.subscriptions; }
      say("push", IT("pushOff", "Turned off. That device no longer gets reminders while Trellis is closed."), "ok");
    } catch (e) { say("push", errMsg(e), "err"); }
    finally { W.busy.push = false; refresh(); }
  }
  ACT["w10i-push-on"] = () => pushSubscribe();
  ACT["w10i-push-off"] = el => pushUnsubscribe(el && el.dataset.v ? el.dataset.v : null);
  ACT["w10i-push-load"] = () => pushLoad();
  ACT["w10i-push-test"] = async () => { try { const r = await api("POST", "/v1/push/test"); say("push", IT("pushTested", "{n, plural, one {Sent a test notification to # device.} other {Sent a test notification to # devices.}}", { n: r.sent }), r.sent ? "ok" : "err"); } catch (e) { say("push", errMsg(e), "err"); } };
  SETTINGS_SECTIONS.push({ id: "w10i-push", title: () => IT("pushTitle", "Notifications with Trellis closed"), html: () => {
    const why = pushBlocker(); const mine = META().get("w10iPush", null); const on = !!mine;
    const list = W.push.subs;
    return `<p class="muted w10i-small">${esc(IT("pushHelp", "Your Trellis Sync server sends due reminders to this device as push notifications, so they appear even when Trellis is closed. Each notification has Complete and Snooze buttons."))}</p>
      ${why ? `<p class="callout w10i-note" data-w10i-why>${esc(why)}</p>` : `<div class="fl-inline"><button type="button" class="btn ${on ? "" : "primary"}" data-act="${on ? "w10i-push-off" : "w10i-push-on"}" ${W.busy.push ? "disabled" : ""}>${esc(on ? IT("pushTurnOff", "Turn off on this device") : IT("pushTurnOn", "Turn on for this device"))}</button>${on ? `<button type="button" class="btn sm" data-act="w10i-push-test">${esc(IT("pushTest", "Send a test notification"))}</button>` : ""}<button type="button" class="btn sm" data-act="w10i-push-load">${esc(IT("pushDevices", "Show devices"))}</button></div>`}
      ${Array.isArray(list) ? (list.length ? `<div class="stack w10i-list">${list.map(s => `<div class="hstack w10i-row"><span class="w10i-grow">${esc(s.label || s.endpointHost)}${mine && mine.id === s.id ? ` <span class="chip on">${esc(IT("pushThis", "this device"))}</span>` : ""}</span><span class="muted w10i-small">${esc(s.lastError ? IT("pushErr", "last send failed: {e}", { e: s.lastError }) : s.lastOk ? IT("pushOk", "working") : IT("pushNew", "no reminders yet"))}</span><button type="button" class="btn sm" data-act="w10i-push-off" data-v="${esc(s.id)}">${esc(IT("remove", "Remove"))}</button></div>`).join("")}</div>` : `<p class="muted w10i-small">${esc(IT("pushNone", "No device gets push reminders yet."))}</p>`) : ""}
      ${msgHTML("push")}`;
  } });
  cat("w10i-push", "reminders");
  // A click on a pushed reminder (service worker → page): open the task.
  try { if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener("message", e => { const d = e && e.data; if (d && d.type === "trellis-open-task" && d.id && S.tasks[d.id] && typeof openDrawer === "function") openDrawer(d.id); }); } catch (e) { /* */ }
  (function openFromHash() { const m = /^#task\/([^/?#]+)/.exec(location.hash || ""); if (m && typeof openDrawer === "function") setTimeout(() => { const id = decodeURIComponent(m[1]); if (S.tasks[id]) openDrawer(id); }, 400); })();
  W._h = { $1, IT, META, api, apps, artifact, refresh, server, cat, errMsg, msgHTML, say, PF };
})();
