/* Default times for due, defer and planned dates; the W9D hub (window.W9D and W9D._h: META, refresh, say, msgHTML, deviceId,
 * deviceName, sec, swHTML …, shared with the other w9d files; prefix w9d). Loads at start-up (an index.html script).
 * ACT handlers: w9d-time. Registers: Pipes: task:patch, quickadd:fields.
 * Tests: wave9-data.smoke.js.
 */
"use strict";
(() => {
  if (!globalThis.window) return; // Node
  /* The W9D hub (the merged test hook and the Settings helpers the other w9d files share through W9D._h; moved here from
     js/integrations/plugin-objects.js, which loads lazily with the plug-ins) */
  /** @type {any} open namespace: other code adds members (window.W9D is any in app/types/globals.d.ts) */ const W = window.W9D = { msg: {}, busy: {}, polls: 0 };
  const { META, msgHTML, cat, deviceId } = settingsKit(W, "w9d"); // js/core/core.js (refresh and say stay: Settings, else the body)
  /** Redraw after a change: Settings while a Settings page is open, else the body. */
  const refresh = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const $q = $; // js/core/core.js
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^\d{2}:\d{2}$/;
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || "";
  const live = t => !!(t && !t.deletedAt);
  const sec = (id, title, html, c) => { SETTINGS_SECTIONS.push({ id, title, html }); cat(id, c); };
  /** A switch row (checkbox with label and optional sub-line) bound to ACT act. */
  const swHTML = (act, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;

  W._h = { META, refresh, say, msgHTML, $q, DATE_RE, TIME_RE, deviceId, deviceName, live, sec, swHTML }; // shared with the other w9d files
  addStyle(`.w9d-small{font-size:12px}.w9d-msg{margin-top:6px}`);
  const IT = LXP("w9d.");

  /* ======================================================================
     2. DEFAULT TIMES FOR DUE, DEFER AND PLANNED DATES (OmniFocus 80)
        settings.defaultDueTime (existing, quick add), defaultStartTime, defaultPlannedTime ("HH:MM" or null). A date
        set without a time — in the drawer, a date picker, a quick date, a reschedule, quick add — gets the default time
        of its field. Clearing the time of a date (same day) keeps it date-only; automations, sync, imports and plug-ins
        (updates that name who made them) are left alone.
     ====================================================================== */
  const DEF_KEY = { due: "defaultDueTime", start: "defaultStartTime", planned: "defaultPlannedTime" };
  const defTime = f => { const v = S.settings[DEF_KEY[f]]; return typeof v === "string" && TIME_RE.test(v) ? v : null; };
  W.defTime = defTime;
  /** Pipes "task:patch": dates set without a time get the field's default time, unless the date was already there or a time was removed on purpose. */
  function withDefaults(patch, prev) {
    let out = patch;
    Object.keys(DEF_KEY).forEach(f => {
      const v = patch[f]; if (typeof v !== "string" || !DATE_RE.test(v)) return;
      const tm = defTime(f); if (!tm) return;
      const before = prev && prev[f] ? String(prev[f]) : "";
      if (before && before.slice(0, 10) === v) return; // same day: the time was cleared on purpose
      if (out === patch) out = Object.assign({}, patch);
      out[f] = v + "T" + tm;
    });
    return out;
  }
  W.withDefaults = withDefaults;
  Pipes.add("task:patch", (patch, t, opts) => (patch && typeof patch === "object" && !(opts && opts.by && opts.by !== "you") ? withDefaults(patch, t) : patch));
  Pipes.add("quickadd:fields", (f, p) => {
    if (!p) return f;
    const typed = {}; ["start", "planned"].forEach(k => { if (typeof p[k] === "string" && DATE_RE.test(p[k]) && f[k] === p[k]) typed[k] = p[k]; });
    return Object.assign(f, withDefaults(typed, null));
  });
  /** A time field of the default times settings for key k. */
  const timeIn = (k, label) => `<label class="lbl">${esc(label)}<input class="ctl" type="time" value="${esc(S.settings[k] || "")}" data-act-change="w9d-time" data-k="${k}" style="max-width:160px"></label>`;
  sec("w9d-times", () => IT("timesTitle", "Default times"), () => `<p class="muted w9d-small">${esc(IT("timesSub", "A date you set without a time gets this time: in the task details, date pickers, quick dates and quick add. Leave a field empty to keep those dates date-only."))}</p>
    <div class="fl-grid">${timeIn("defaultDueTime", IT("timeDue", "Due"))}${timeIn("defaultStartTime", IT("timeStart", "Start / defer"))}${timeIn("defaultPlannedTime", IT("timePlanned", "Planned"))}</div>`, "general");
  ACT["w9d-time"] = el => { const k = el.dataset.k; if (!Object.values(DEF_KEY).includes(k)) return; S.settings[k] = TIME_RE.test(el.value) ? el.value : null; saveSettings(); };
})();
