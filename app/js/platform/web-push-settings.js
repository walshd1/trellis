/* Web Push settings (notifications with Trellis closed) and the sync server REST helper shared by the w10i files (W10IUI: test hook
 * and hub, W10IUI._h: api, server, say, refresh, msgHTML, META …; prefix w10i, strings w10i.*). Subscribing registers this device's
 * push subscription with the sync server (which sends reminders while Trellis is closed); preferences follow settings:saved;
 * a notification click opens its task. Loads at start-up (index.html): js/integrations/automation.js, plugin-packages.js and
 * tracker-sources.js use its hub. Registers: ACT w10i-push-on, -off, -load, -test; SETTINGS_SECTIONS w10i-push; Hooks
 * "settings:saved"; a service-worker message listener. Tests: test/wave10-int.smoke.js, test/applock.smoke.js, test/audit8-app.smoke.js. */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof ACT === "undefined" || typeof S === "undefined") return;
  const IT = LXP("w10i.");
  /** @type {any} open namespace: other code adds members (window.W10IUI is any in app/types/globals.d.ts) */ const W = window.W10IUI = { msg: {}, busy: {}, push: { subs: null, here: null }, hooks: null, plg: { review: null, index: null }, fetch: null, env: null, newSecret: null, newIncoming: null, test: {} };
  const $1 = $; // js/core/core.js
  const { META, refresh, say, msgHTML, cat } = settingsKit(W, "w10i"); // js/core/core.js
  const PF = () => (typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null);
  // The native Trellis apps only: desktop (Tauri) and mobile (Capacitor). The installed web app (TRELLIS_PLATFORM "pwa") is a
  // browser page with the push-capable sw.js, so it is not one of them.
  const apps = () => {
    const w = window;
    if ((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && typeof w.Capacitor.isNativePlatform === "function" && w.Capacitor.isNativePlatform())) return true;
    return ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM);
  };
  const artifact = () => !apps() && !!(window.claude && window.claude.use);
  /** A readable message for a sync server error (no server connected, else its message or code). */
  const errMsg = e => (e && e.code === "no_server" ? IT("noServer", "Connect a Trellis Sync server first (Settings → Sync → Trellis Sync Server, direct).") : String((e && (e.message || e.code)) || e || "error").slice(0, 200));
  /* ---------------- sync server REST ---------------- */
  async function server() {
    if (W.test.server) return W.test.server;
    try { return window.W6D && typeof W6D.syncServer === "function" ? await W6D.syncServer() : null; } catch (e) { return null; }
  }
  /** Call the sync server's REST API (method, path, JSON body; s0: a server to use). Throws {code: no_server} or the server's error. → Promise of the JSON */
  async function api(method, path, body, s0) {
    const s = s0 || await server(); if (!s) throw { code: "no_server" };
    const f = W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server doesn't support this yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }

  /* ---------------- 1. Notifications with Trellis closed (Web Push) ---------------- */
  /** What this browser offers for Web Push (supported, permission, subscribe), or the test stand-in W.env. */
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
  /** The notification texts the server uses for this device's language (Complete, Snooze, Due, Starts …). */
  const labels = () => ({ complete: IT("pushComplete", "Complete"), snooze: IT("pushSnooze", "Snooze 10 min"), due: IT("pushDue", "Due"), starts: IT("pushStarts", "Starts"), planned: IT("pushPlanned", "Planned"), reminder: IT("pushReminder", "Reminder"), dueToday: IT("pushDueToday", "Due today"), startsToday: IT("pushStartsToday", "Starts today"), private: L("lock.notif") });
  /** This device's reminder preferences, which the server applies to what it pushes here (server/src/push-reminders.js). */
  const pushPrefs = () => { const st = S.settings || {}; const d = st.w10dDateRem; return { remindAtStart: st.remindAtStart !== false, remindAtDue: st.remindAtDue !== false, off: !!st.spvRemOff, dateRem: d && typeof d === "object" && /^\d{2}:\d{2}$/.test(d.time || "") ? { time: d.time, start: d.start !== false, due: d.due !== false } : null, ...(locked() ? { private: true } : {}) }; };
  // app lock: private previews, and the worker's lock flag
  const locked = () => { try { return !!localStorage.getItem("trellis-lock-v1"); } catch (e) { return false; } };
  // origins: the sync servers this device's subscription is on (w10iPush.servers, plus base while subscribing), the only
  // ones besides Trellis's own origin whose action URLs the service worker calls (js/platform/web-push.js pushUrl)
  const origin = u => { try { return new URL(u).origin; } catch (e) { return null; } };
  const pushOrigins = base => [...new Set([base, ...((META().get("w10iPush", null) || {}).servers || []).map(x => x && x.base)].map(origin).filter(o => o && o !== "null"))];
  const lockFlag = base => W10I.lockFlag({ locked: locked(), text: L("lock.notif"), origins: pushOrigins(base) });
  // subscribed: the lock flag, then the servers' copies of the prefs (web-push-sync.js)
  const pushPrefsSync = () => (META().get("w10iPush", null) && !W.busy.push && !pushBlocker() ? lockFlag().then(() => W13C.call("pushSync", W)).then(n => lockFlag().then(() => n)).catch(() => 0) : Promise.resolve(0));
  Object.assign(W, { pushPrefs, pushPrefsSync, labels, lockFlag });
  Hooks.on("settings:saved", () => { clearTimeout(W.prefsTimer); W.prefsTimer = setTimeout(pushPrefsSync, 1500); });
  setTimeout(pushPrefsSync, 5000);
  /** Load this account's push subscriptions and the server's public key. */
  async function pushLoad() { try { const v = await api("GET", "/v1/push"); W.push.subs = v.subscriptions || []; W.push.key = v.publicKey; } catch (e) { W.push.subs = null; W.push.err = errMsg(e); } refresh(); }
  /** Turn on notifications with Trellis closed: permission, the browser's push subscription, then register it with the server. */
  async function pushSubscribe() {
    if (W.busy.push) return; W.busy.push = true; say("push", IT("pushWorking", "Setting up…"));
    try {
      const why = pushBlocker(); if (why) throw { message: why };
      const srv = await server(); if (!srv) throw { code: "no_server" };
      const perm = env().permission() === "granted" ? "granted" : await env().requestPermission();
      if (perm !== "granted") throw { message: IT("pushDenied", "Notifications are blocked for Trellis. Allow them in the browser's site settings, then try again.") };
      const reg = await env().registration(); if (!reg || !reg.pushManager) throw { message: IT("pushNoSw", "The Trellis service worker isn't running. Reload the installed web app and try again.") };
      const v = await api("GET", "/v1/push");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesFromB64(v.publicKey) });
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      await lockFlag(srv.base);
      const name = (navigator.userAgentData && navigator.userAgentData.platform) || (/Android/.test(navigator.userAgent) ? "Android" : /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : /Mac/.test(navigator.userAgent) ? "Mac" : /Windows/.test(navigator.userAgent) ? "Windows" : "Browser");
      const r = await api("POST", "/v1/push/subscriptions", { subscription: json, label: IT("pushDevice", "{name} web app", { name }), labels: labels(), prefs: pushPrefs() });
      await W13C.call("pushAdd", W, json, r.id);
      W.push.subs = r.subscriptions; W.push.here = true;
      say("push", IT("pushOn", "Done. Reminders now reach this device even when Trellis is closed."), "ok");
    } catch (e) { say("push", errMsg(e), "err"); }
    finally { W.busy.push = false; refresh(); }
  }
  /** Remove a push subscription (id, else this device's) from the server and the browser. */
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
  // inbound boundary (lib/inbound.js): {type: "trellis-open-task", id} with a well-formed id of a task this device has
  const OPEN_TASK = { type: "object", extra: "drop", keys: { type: { type: "literal", value: "trellis-open-task" }, id: { type: "id", max: 256 } } };
  const openTask = id => { if (Object.prototype.hasOwnProperty.call(S.tasks, id) && typeof openDrawer === "function") openDrawer(id); };
  try { if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener("message", TrellisInbound.guard("sw.openTask", OPEN_TASK, d => openTask(d.id))); } catch (e) { /* */ }
  (function openFromHash() { const m = /^#task\/([^/?#]+)/.exec(location.hash || ""); if (m) setTimeout(() => { let id = null; try { id = TrellisInbound.id(decodeURIComponent(m[1]), { max: 256 }); } catch (e) { id = null; } if (id) openTask(id); }, 400); })();
  W._h = { $1, IT, META, api, apps, artifact, refresh, server, cat, errMsg, msgHTML, say, PF, env };
  // the w10i files' shared styles (here since js/integrations/plugin-packages.js, which had them, loads with the plug-ins)
  addStyle(`.w10i-small{font-size:12px}.w10i-grow{flex:1;min-width:0}.w10i-wrap{overflow-wrap:anywhere;word-break:break-word}.w10i-row{gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--line);border-radius:8px}
    .w10i-list{gap:6px}.w10i-h{margin:12px 0 4px;font-size:13px}.w10i-evs{flex-wrap:wrap;gap:10px}.w10i-ev{font-size:12px;display:inline-flex;gap:4px;align-items:center}
    .w10i-secret{display:block;overflow-wrap:anywhere}.w10i-note{font-size:12px}`);
})();
