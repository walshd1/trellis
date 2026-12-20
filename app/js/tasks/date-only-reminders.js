/* Date-only reminders at a chosen time (ServerFeatures: merged test hook; prefix w10d).
 * Loads at start-up (an index.html script). Creates ServerFeatures, the namespace of the features that use the sync server
 *   (js/tasks/attachments-server.js, js/sync/live-push.js and this file add its members).
 * ACT handlers: w10d-rem. Registers: SETTINGS_SECTIONS, Pipes: reminders:times. Settings written: w10dDateRem (not in
 *   SYNC_KEYS).
 * Tests: extension-order.smoke.js, globals.smoke.js, perf-w11p.smoke.js, files-safety.smoke.js,
 *   redteam-crypto2.smoke.js, wave10-data.smoke.js, sync-block-merge.test.js, render-safety.smoke.js, live-upload-switch.smoke.js.
 */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const IT = LXP("w10d.");
  /** @type {any} open namespace: other code adds members (window.ServerFeatures is any in app/types/globals.d.ts) */ const W = window.ServerFeatures = { msg: {}, blob: { up: 0, down: 0, err: {}, busy: {} }, push: { state: "off", nudges: 0, syncs: 0, presence: {} } };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
  const { deviceId } = settingsKit(W, "w10d");
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || "";
  /* End-to-end encryption on (wave 11, red team CRY-02): the server only sees an opaque device id (derived from the device id
     and the encryption salt) and "tracking yes / no": no task id, start time or device name. The encrypted snapshot carries
     those to the other devices, and a presence nudge makes them sync at once. */
  const e2eOn = () => { try { return typeof TrellisSync !== "undefined" && !!TrellisSync.getCodec && !!TrellisSync.getCodec().on; } catch (e) { return false; } };
  const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
  /** This device's id as sent to the server for reminders: with end-to-end encryption on, a hash of the id and the sync salt instead. */
  const wireDevice = () => { const id = deviceId(); if (!e2eOn()) return id; const k = id + "|" + (TrellisSync.getCodec().salt || ""); return "e" + fnv(k, 2166136261).toString(16).padStart(8, "0") + fnv(k + "#", 3735928559).toString(16).padStart(8, "0"); };
  W.wireDevice = wireDevice; W.e2eOn = e2eOn;
  const cat = settingsCategory;
  const refresh = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^\d{2}:\d{2}$/;

  /* ======================================================================
     DATE-ONLY REMINDERS AT A CHOSEN TIME (Mindwtr A28). settings.w10dDateRem = {time: "HH:MM" | null, start, due}
        (off by default; start / due both on once a time is set). A start or due date without a time reminds at that
        time on its day: tasks already date-only, imported or synced ones included, and the date stays date-only. Today
        and later only, so turning it on does not fire a week of old reminders. The task's reminder mode and the
        "Remind at a timed start / due" switches still apply. Timed dates keep their own reminders.
     ====================================================================== */
  const remCfg = () => { const c = S.settings.w10dDateRem; return c && typeof c === "object" && TIME_RE.test(c.time || "") ? c : null; };
  W.remCfg = remCfg;
  /** Reminder times for a task with a date but no time: at the chosen time on its date (and the day before when set), per its remind mode; [] when off. */
  function dateOnlyTimes(t) {
    const c = remCfg(); if (!c || !t || t.deletedAt || S.settings.spvRemOff || (typeof isOpen === "function" && !isOpen(t))) return [];
    const mode = t.remindMode || "default"; if (mode === "skip") return [];
    const st = S.settings; const td = typeof today === "function" ? today() : new Date().toISOString().slice(0, 10);
    const want = { start: mode === "send" || mode === "start" || (mode === "default" && st.remindAtStart !== false), due: mode === "send" || mode === "due" || (mode === "default" && st.remindAtDue !== false) };
    const out = [];
    [["start", IT("remStart", "Starts today")], ["due", IT("remDue", "Due today")]].forEach(([f, label]) => {
      const v = t[f]; if (!want[f] || c[f] === false || typeof v !== "string" || !DATE_RE.test(v) || v < td) return;
      out.push({ key: f + "-day", at: v + "T" + c.time, label, dateOnly: true });
    });
    return out;
  }
  W.dateOnlyTimes = dateOnlyTimes;
  Pipes.add("reminders:times", (out, t) => {
    const add = dateOnlyTimes(t);
    if (!add.length) return out;
    return (Array.isArray(out) ? out : []).concat(add).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  });
  SETTINGS_SECTIONS.push({ id: "w10d-daterem", title: () => IT("remTitle", "Reminders for dates without a time"), html: () => {
    const c = S.settings.w10dDateRem || {}; const on = !!remCfg();
    return `<p class="muted w10d-small">${esc(IT("remSub", "A start or due date without a time reminds you at this time on its day. The date itself stays date-only. Leave the time empty to turn this off."))}</p>
      <label class="lbl">${esc(IT("remTime", "Remind at"))}<input class="ctl" type="time" id="w10dRemTime" value="${esc(c.time || "")}" data-act-change="w10d-rem" data-k="time" style="max-width:160px"></label>
      <div class="stack w10d-rem-f"${on ? "" : " hidden"}><label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="start" ${c.start !== false ? "checked" : ""}><span>${esc(IT("remForStart", "Start dates"))}</span></label>
      <label class="switch"><input type="checkbox" data-act-change="w10d-rem" data-k="due" ${c.due !== false ? "checked" : ""}><span>${esc(IT("remForDue", "Due dates"))}</span></label></div>`;
  } });
  cat("w10d-daterem", "reminders");
  ACT["w10d-rem"] = el => {
    const c = Object.assign({ time: null, start: true, due: true }, S.settings.w10dDateRem || {}); const k = el.dataset.k;
    if (k === "time") c.time = TIME_RE.test(el.value) ? el.value : null; else if (k === "start" || k === "due") c[k] = !!el.checked;
    setSetting("w10dDateRem", c.time || c.start === false || c.due === false ? c : null);
    try { if (typeof checkReminders === "function") checkReminders(); } catch (e) { /* next tick */ }
    try { if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.reschedule) TrellisPlatform.reschedule(); } catch (e) { /* not in the apps */ }
    refresh();
  };
  W._h = { META, deviceId, deviceName, e2eOn, wireDevice, cat, refresh }; // shared with the other w10d files

  addStyle(`.w10d-small{font-size:12px}.w10d-rem-f{margin-top:8px}`);
})();
