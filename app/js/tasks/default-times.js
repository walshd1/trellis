/* Default times for due, defer and planned dates (W9D; prefix w9d). */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { DATE_RE, TIME_RE, sec } = W._h;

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
  if (typeof updateTask === "function") {
    const u0 = updateTask;
    updateTask = function (id, patch, opts) { // eslint-disable-line no-global-assign
      const t = S.tasks[id];
      if (t && patch && typeof patch === "object" && !(opts && opts.by && opts.by !== "you")) patch = withDefaults(patch, t);
      return u0.call(this, id, patch, opts);
    };
  }
  if (typeof fieldsFromParsed === "function") {
    const ff0 = fieldsFromParsed;
    fieldsFromParsed = function (p) { // eslint-disable-line no-global-assign
      const f = ff0.apply(this, arguments);
      if (!p) return f;
      const typed = {}; ["start", "planned"].forEach(k => { if (typeof p[k] === "string" && DATE_RE.test(p[k]) && f[k] === p[k]) typed[k] = p[k]; });
      return Object.assign(f, withDefaults(typed, null));
    };
  }
  const timeIn = (k, label) => `<label class="lbl">${esc(label)}<input class="ctl" type="time" value="${esc(S.settings[k] || "")}" data-act-change="w9d-time" data-k="${k}" style="max-width:160px"></label>`;
  sec("w9d-times", () => IT("timesTitle", "Default times"), () => `<p class="muted w9d-small">${esc(IT("timesSub", "A date you set without a time gets this time: in the task details, date pickers, quick dates and quick add. Leave a field empty to keep those dates date-only."))}</p>
    <div class="fl-grid">${timeIn("defaultDueTime", IT("timeDue", "Due"))}${timeIn("defaultStartTime", IT("timeStart", "Start / defer"))}${timeIn("defaultPlannedTime", IT("timePlanned", "Planned"))}</div>`, "general");
  ACT["w9d-time"] = el => { const k = el.dataset.k; if (!Object.values(DEF_KEY).includes(k)) return; S.settings[k] = TIME_RE.test(el.value) ? el.value : null; saveSettings(); };
})();
