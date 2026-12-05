/* Web Push, service-worker side (W10I = {swInstall, lockFlag}; js/integrations/tracker-sources.js and plugin-packages.js add
 * theirs). DOM-free: the service worker loads it by importScripts (scripts/build-web.js SW_IMPORTS, js/platform/pwa-sw.js);
 * index.html also loads it at start-up so the page shares lockFlag (the app lock's flag in IndexedDB "trellis-lockflag",
 * written by js/platform/web-push-settings.js). Node: requiring it gives W10I. Tests: test/sw-cache.smoke.js,
 * test/wave10-int.smoke.js, test/wave10-int.test.js, test/applock.smoke.js. */
"use strict";
const W10I = (() => {
  /* ---------------- service worker: pushed reminders ---------------- */
  /**
   * Install push + notificationclick handlers on a service worker global. Payload (JSON, from the sync server):
   * {title, body, tag, taskId, at, actionUrl, openUrl, labels: {complete, snooze}, snoozeMin, private}.
   * Complete / Snooze POST to actionUrl (a per-reminder secret URL on the sync server, no other credentials) with
   * mode "no-cors", so it works from any origin; a plain click focuses or opens Trellis on the task. The installed app's own
   * reminders (data.local, shown by js/platform/pwa-plus.js without a server) use the same actions, queued for the page.
   */
  // the app lock's flag {locked, text} (web-push-settings.js writes it)
  const lockFlag = (v, g = globalThis) => { const w = v !== undefined, bad = w ? null : { locked: true }; return new Promise(res => { // a failed read: locked
    const q = g.indexedDB.open("trellis-lockflag", 1); q.onupgradeneeded = () => q.result.createObjectStore("f"); q.onerror = q.onblocked = () => res(bad);
    q.onsuccess = () => { const db = q.result, tx = db.transaction("f", w ? "readwrite" : "readonly"), st = tx.objectStore("f"), r = w ? st.put(v, "lock") : st.get("lock");
      tx.oncomplete = () => { db.close(); res(w || r.result || null); }; tx.onerror = tx.onabort = () => { db.close(); res(bad); }; };
  }).catch(() => bad); };
  /** Install the push and notificationclick handlers described above on service worker global sw; flag reads the app
   * lock flag (a failed read counts as locked). Returns false when sw cannot take listeners. */
  function swInstall(sw, flag = () => lockFlag(undefined, sw)) {
    if (!sw || typeof sw.addEventListener !== "function") return false;
    sw.addEventListener("push", e => {
      let d = {};
      try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text ? e.data.text() : "" }; }
      const L = d.labels || {};
      const actions = d.actionUrl ? [{ action: "complete", title: L.complete || "Complete" }, { action: "snooze", title: L.snooze || "Snooze 10 min" }] : [];
      e.waitUntil(Promise.resolve().then(flag).catch(() => ({ locked: true })).then(f => {
        // locked or private: no task text; the actions stay
        if (d.private || (f && f.locked)) d = Object.assign({}, d, { title: "Trellis", body: (f && f.locked && f.text) || (d.private && d.body) || L.private || "You have a reminder.", private: true });
        const opts = { body: String(d.body || ""), tag: String(d.tag || d.taskId || "trellis"), renotify: true, data: d, actions, timestamp: d.at ? Date.parse(d.at) || Date.now() : Date.now(), icon: d.icon || "assets/icons/icon-192.png", badge: d.badge || undefined };
        return sw.registration.showNotification(String(d.title || "Trellis"), opts);
      }));
    });
    sw.addEventListener("notificationclick", e => {
      const n = e.notification; const d = (n && n.data) || {};
      if (n && n.close) n.close();
      if ((e.action === "complete" || e.action === "snooze") && d.actionUrl) {
        const u = `${d.actionUrl}${d.actionUrl.includes("?") ? "&" : "?"}a=${e.action}${e.action === "snooze" ? "&m=" + (d.snoozeMin || 10) : ""}`;
        e.waitUntil(sw.fetch(u, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true }).catch(() => null));
        return;
      }
      // the same two actions on a reminder the installed app's page showed (data.local, no sync server): js/platform/pwa-sw.js
      // queues them for the page (sw.trellisLocalAction, set by PWASW.install)
      if ((e.action === "complete" || e.action === "snooze") && d.local && sw.trellisLocalAction) { e.waitUntil(Promise.resolve(sw.trellisLocalAction(e.action, d)).catch(() => null)); return; }
      const target = d.openUrl || (d.taskId ? `./#task/${encodeURIComponent(d.taskId)}` : "./");
      e.waitUntil(sw.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
        const c = list && list[0];
        if (c) { try { c.postMessage({ type: "trellis-open-task", id: d.taskId || null }); } catch (err) { /* */ } return c.focus ? c.focus() : c; }
        return sw.clients.openWindow ? sw.clients.openWindow(target) : null;
      }));
    });
    return true;
  }
  return { swInstall, lockFlag }; // js/integrations/tracker-sources.js and plugin-packages.js add theirs
})();
if (typeof module !== "undefined") module.exports = W10I;
