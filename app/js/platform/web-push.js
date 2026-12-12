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
   * {title, body, tag, taskId, at, actionUrl, openUrl, icon, badge, labels: {complete, snooze}, snoozeMin, private}; the
   * addresses are checked by pushUrl (openUrl, icon, badge: this origin only; actionUrl: also the subscribed sync servers).
   * Complete / Snooze POST to actionUrl (a per-reminder secret URL on the sync server, no other credentials) with
   * mode "no-cors", so it works from any origin; a plain click focuses or opens Trellis on the task. The installed app's own
   * reminders (data.local, shown by js/platform/pwa-plus.js without a server) use the same actions, queued for the page.
   */
  // the app lock's flag {locked, text, origins} (web-push-settings.js writes it; origins: the sync servers push may act on)
  const lockFlag = (v, g = globalThis) => { const w = v !== undefined, bad = w ? null : { locked: true }; return new Promise(res => { // a failed read: locked
    const q = g.indexedDB.open("trellis-lockflag", 1); q.onupgradeneeded = () => q.result.createObjectStore("f"); q.onerror = q.onblocked = () => res(bad);
    q.onsuccess = () => { const db = q.result, tx = db.transaction("f", w ? "readwrite" : "readonly"), st = tx.objectStore("f"), r = w ? st.put(v, "lock") : st.get("lock");
      tx.oncomplete = () => { db.close(); res(w || r.result || null); }; tx.onerror = tx.onabort = () => { db.close(); res(bad); }; };
  }).catch(() => bad); };
  /** A URL a push payload names, resolved against the worker's own address (sw.location): its href when it is http(s) and
   * on the worker's own origin or one of origins (the sync servers this device's subscription is on: the lock flag's
   * origins, written by js/platform/web-push-settings.js), else null. The payload comes from a sync server, which
   * docs/SECURITY-MODEL.md does not trust with where the app navigates or what it loads. */
  function pushUrl(u, sw, origins) {
    if (typeof u !== "string" || !u) return null;
    try {
      const base = sw && sw.location && sw.location.href ? String(sw.location.href) : undefined, x = new URL(u, base);
      if (x.protocol !== "https:" && x.protocol !== "http:") return null;
      const ok = (base && x.origin === new URL(base).origin) || (Array.isArray(origins) && origins.includes(x.origin));
      return ok ? x.href : null;
    } catch (e) { return null; }
  }
  // the inbound boundary (lib/inbound.js, imported first by the worker): the push payload and a notification's data must
  // match PUSH (other keys dropped) before anything reads them; without the validator nothing from the payload is used
  const IN = typeof TrellisInbound === "object" && TrellisInbound ? TrellisInbound : typeof require === "function" ? require("../../lib/inbound.js") : null;
  const T = IN ? IN.optText : () => null; // without the validator PUSH is never used (pushData gives null)
  const PUSH = { type: "object", extra: "drop", keys: { title: T(512), body: T(4096, true), tag: T(256), taskId: { type: "id", max: 256, optional: true }, at: T(64),
    actionUrl: T(4096), openUrl: T(4096), icon: T(4096), badge: T(4096), private: { type: "boolean", optional: true }, local: { type: "boolean", optional: true },
    snoozeMin: { type: "number", min: 0, max: 10080, optional: true }, labels: { type: "object", extra: "drop", optional: true, keys: { complete: T(128), snooze: T(128), private: T(256) } } } };
  /** A payload or notification's data as PUSH allows it, or null. */
  const pushData = (/** @type {any} */ d, /** @type {string} */ fam) => { if (!IN) return null; const v = IN.accept(fam, d, PUSH); return v === undefined ? null : v; };
  /** Install the push and notificationclick handlers described above on service worker global sw; flag reads the app
   * lock flag (a failed read counts as locked). Returns false when sw cannot take listeners. */
  function swInstall(sw, flag = () => lockFlag(undefined, sw)) {
    if (!sw || typeof sw.addEventListener !== "function") return false;
    const readFlag = () => Promise.resolve().then(flag).catch(() => ({ locked: true }));
    sw.addEventListener("push", e => {
      // inbound boundary: JSON matching PUSH, or plain text as the body; anything else shows the generic reminder text only
      // (a push must still show a notification)
      let raw = null, plain = null;
      try { raw = e.data ? e.data.json() : {}; } catch (err) { try { plain = IN && e.data && e.data.text ? IN.text(e.data.text(), { max: 4096, multiline: true }) : null; } catch (x) { plain = null; } }
      let d = raw !== null ? pushData(raw, "push") : plain !== null ? { body: plain } : null;
      if (!d) d = { private: true };
      const L = d.labels || {};
      e.waitUntil(readFlag().then(f => {
        // only addresses on this origin (openUrl, icon, badge) or a sync server this device subscribed with (actionUrl)
        d = Object.assign({}, d, { actionUrl: pushUrl(d.actionUrl, sw, f && f.origins), openUrl: pushUrl(d.openUrl, sw), icon: pushUrl(d.icon, sw), badge: pushUrl(d.badge, sw) });
        const actions = d.actionUrl ? [{ action: "complete", title: L.complete || "Complete" }, { action: "snooze", title: L.snooze || "Snooze 10 min" }] : [];
        // locked or private: no task text; the actions stay
        if (d.private || (f && f.locked)) d = Object.assign({}, d, { title: "Trellis", body: (f && f.locked && f.text) || (d.private && d.body) || L.private || "You have a reminder.", private: true });
        const opts = { body: String(d.body || ""), tag: String(d.tag || d.taskId || "trellis"), renotify: true, data: d, actions, timestamp: d.at ? Date.parse(d.at) || Date.now() : Date.now(), icon: d.icon || "assets/icons/icon-192.png", badge: d.badge || undefined };
        return sw.registration.showNotification(String(d.title || "Trellis"), opts);
      }));
    });
    sw.addEventListener("notificationclick", e => {
      const n = e.notification; const d = pushData((n && n.data) || {}, "push.click") || {}; // inbound boundary: notification data can come from elsewhere
      if (n && n.close) n.close();
      if ((e.action === "complete" || e.action === "snooze") && d.actionUrl) {
        // checked again here: notification data can come from elsewhere than the push handler above
        e.waitUntil(readFlag().then(f => {
          const a = pushUrl(d.actionUrl, sw, f && f.origins); if (!a) return null;
          const u = `${a}${a.includes("?") ? "&" : "?"}a=${e.action}${e.action === "snooze" ? "&m=" + (Number(d.snoozeMin) > 0 ? Math.round(Number(d.snoozeMin)) : 10) : ""}`;
          return sw.fetch(u, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true });
        }).catch(() => null));
        return;
      }
      // the same two actions on a reminder the installed app's page showed (data.local, no sync server): js/platform/pwa-sw.js
      // queues them for the page (sw.trellisLocalAction, set by PWASW.install)
      if ((e.action === "complete" || e.action === "snooze") && d.local && sw.trellisLocalAction) { e.waitUntil(Promise.resolve(sw.trellisLocalAction(e.action, d)).catch(() => null)); return; }
      const target = pushUrl(d.openUrl, sw) || (d.taskId ? `./#task/${encodeURIComponent(d.taskId)}` : "./");
      e.waitUntil(sw.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
        const c = list && list[0];
        if (c) { try { c.postMessage({ type: "trellis-open-task", id: d.taskId || null }); } catch (err) { /* */ } return c.focus ? c.focus() : c; }
        return sw.clients.openWindow ? sw.clients.openWindow(target) : null;
      }));
    });
    return true;
  }
  return { swInstall, lockFlag, pushUrl, PUSH }; // js/integrations/tracker-sources.js and plugin-packages.js add theirs
})();
if (typeof module !== "undefined") module.exports = W10I;
