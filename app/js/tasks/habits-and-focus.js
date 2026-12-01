/* Habit archive, focus records by hand, monthly lunar repeat, ambient sounds (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-habit-archive, w5u-habit-unarchive, w5u-habit-showarch, w5u-frec-add, w5u-frec-edit,
 *   w5u-frec-del, form:w5u-frec. Registers: AFTER ×2, COMPLETE_HOOKS, DRAWER_AFTER, Layers: body:habits,
 *   body:tt-focus, act:tt-srep, settings:tt-pomo.html. Settings written: counters, metrics.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W5U;
  const mode = () => S.settings.quickAddMode || "mindwtr";

  /* ======================================================================
     7. TICKTICK: HABIT ARCHIVE, FOCUS RECORDS BY HAND, MONTHLY LUNAR REPEAT, AMBIENT SOUNDS
     ====================================================================== */
  /* 7a. Archive a habit: hidden from Habits, Focus chips and reminders; history kept; unarchive any time. */
  const withLive = fn => { const all0 = S.settings.counters; if (!Array.isArray(all0) || !all0.some(c => c.archived)) return fn(); S.settings.counters = all0.filter(c => !c.archived); try { return fn(); } finally { const live = S.settings.counters; S.settings.counters = all0.map(c => (c.archived ? c : live.find(x => x.id === c.id) || c)).concat(live.filter(x => !all0.some(c => c.id === x.id))); } };
  if (typeof BODY !== "undefined" && BODY.habits) Layers.add("body:habits", (args, inner) => {
      const m = args[0]; const arch = (S.settings.counters || []).filter(c => c.archived);
      let h = withLive(() => inner([m]));
      if (arch.length) h += `<div class="w5u-harch"><button type="button" class="more-toggle" data-act="w5u-habit-showarch" aria-expanded="${!!S.ui.w5uHabitArch}">${ic("archive")}${esc(IT("habitArchived", "Archived habits ({count})", { count: arch.length }))}</button>${S.ui.w5uHabitArch ? `<div class="stack w5u-harch-list">${arch.map(c => `<div class="w5u-harch-row"><span class="sp-cbadge" style="background:${esc(c.color || "var(--accent)")}">${esc(c.icon || (c.title || "").slice(0, 2))}</span><span class="w5u-grow">${esc(c.title)}<span class="muted w5u-small"> · ${esc(IT("habitArchivedOn", "archived {date}", { date: new Date(c.archived).toLocaleDateString() }))}</span></span><button type="button" class="btn sm" data-act="w5u-habit-unarchive" data-v="${esc(c.id)}">${esc(IT("habitUnarchive", "Unarchive"))}</button></div>`).join("")}</div>` : ""}</div>`;
      return h;
  });
  AFTER.push(m => {
    if (!m || m.kind !== "habits") return;
    $all('#viewBody .sp-counter [data-act="sp-c-edit"]').forEach(b => { if (b.parentElement.querySelector('[data-act="w5u-habit-archive"]')) return; b.insertAdjacentHTML("afterend", `<button class="icon-btn sm" data-act="w5u-habit-archive" data-v="${esc(b.dataset.v)}" aria-label="${esc(IT("habitArchiveAria", "Archive this habit (keeps its history)"))}" title="${esc(IT("habitArchive", "Archive"))}">${ic("archive")}</button>`); });
  });
  const habit = id => (S.settings.counters || []).find(c => c.id === id);
  ACT["w5u-habit-archive"] = (el, e, c) => { const x = habit(c.v); if (!x) return; x.archived = Date.now(); x.isOn = false; x.w5uHidden = x.hidden; x.hidden = true; if (x.remindAt) { x.w5uRemindAt = x.remindAt; delete x.remindAt; } saveSettings(); toast(IT("habitArchivedT", "Archived “{name}”. Its history is kept.", { name: x.title }), () => ACT["w5u-habit-unarchive"](el, e, c)); scheduleRender(); };
  ACT["w5u-habit-unarchive"] = (el, e, c) => { const x = habit(c.v); if (!x) return; delete x.archived; x.hidden = !!x.w5uHidden; delete x.w5uHidden; if (x.w5uRemindAt) { x.remindAt = x.w5uRemindAt; delete x.w5uRemindAt; } saveSettings(); scheduleRender(); };
  ACT["w5u-habit-showarch"] = () => { S.ui.w5uHabitArch = !S.ui.w5uHabitArch; scheduleRender(); };

  /* 7b. Focus records by hand (TickTick "Add focus record"); edit or delete any record. */
  const metrics = () => (S.settings.metrics = S.settings.metrics || {});
  /** The focus record named by "day|index" ({d, i, r}); null when it is gone. */
  const recAt = v => { const [d, i] = String(v || "").split("|"); const m = metrics()[d]; return m && (m.focusSessions || [])[+i] ? { d, i: +i, r: m.focusSessions[+i] } : null; };
  const hhmm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  /** The add / edit focus record dialog: day, start, minutes, task and note. */
  function frecForm(x) {
    const r = x ? x.r : null; const d = x ? x.d : today(); const start = r && r.start ? hhmm(r.start) : hhmm(Date.now() - 25 * 60000);
    const tasks = all().filter(t => isOpen(t) || (r && t.id === r.taskId)).sort((a, b) => (a.title || "").localeCompare(b.title || "")).slice(0, 400);
    return `<h2>${esc(x ? IT("frecEdit", "Edit focus record") : IT("frecAdd", "Add focus record"))}</h2><form class="stack" data-form="w5u-frec" data-v="${esc(x ? x.d + "|" + x.i : "")}">
      <div class="hstack"><label class="lbl">${esc(IT("frecDay", "Day"))}<input type="date" class="ctl" name="day" value="${esc(d)}" max="${esc(today())}" required></label><label class="lbl">${esc(IT("frecStart", "Start"))}<input type="time" class="ctl" name="start" value="${esc(start)}" required></label><label class="lbl">${esc(IT("frecMin", "Minutes"))}<input type="number" class="ctl" name="minutes" min="1" max="720" value="${esc(r ? r.minutes || 25 : 25)}" required style="width:90px"></label></div>
      <label class="lbl">${esc(IT("frecTask", "Task"))}<select class="ctl" name="task"><option value="">${esc(IT("frecNoTask", "No task"))}</option>${tasks.map(t => `<option value="${esc(t.id)}" ${r && r.taskId === t.id ? "selected" : ""}>${esc((t.title || "").slice(0, 80))}</option>`).join("")}</select></label>
      <label class="lbl">${esc(IT("frecKind", "Kind"))}<select class="ctl" name="kind">${[["pomodoro", IT("frecPomo", "Pomodoro")], ["flowtime", IT("frecFlow", "Stopwatch / Flowtime")]].map(([v, l]) => `<option value="${v}" ${(r ? r.mode : "pomodoro") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(IT("frecNote", "Note"))}<textarea class="ctl" name="note" rows="2" maxlength="1000">${esc(r && r.note || "")}</textarea></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("save", "Save"))}</button></div></form>`;
  }
  ACT["w5u-frec-add"] = () => openModal(frecForm(null));
  ACT["w5u-frec-edit"] = (el, e, c) => { const x = recAt(c.v); if (x) openModal(frecForm(x)); };
  ACT["w5u-frec-del"] = (el, e, c) => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = IT("frecDelConfirm", "Confirm delete"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.innerHTML = ic("trash"); } }, 3000); return; }
    const x = recAt(c.v); if (!x) return; const m = metrics()[x.d] = Object.assign({}, metrics()[x.d]); m.focusSessions = m.focusSessions.filter((s, i) => i !== x.i); saveSettings(); toast(IT("frecDeleted", "Focus record deleted")); scheduleRender();
  };
  ACT["form:w5u-frec"] = f => {
    const day = f.day.value, st = f.start.value, min = Math.round(+f.minutes.value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(st) || !(min >= 1)) { toast(IT("frecBad", "Fill in the day, start time and minutes.")); return; }
    if (day > today()) { toast(IT("frecFuture", "A focus record can't be in the future.")); return; }
    const [y, mo, d] = day.split("-").map(Number); const [h, mi] = st.split(":").map(Number);
    const rec = { start: new Date(y, mo - 1, d, h, mi).getTime(), minutes: Math.min(720, min), mode: f.kind.value || "pomodoro", taskId: f.task.value || null, manual: true };
    const note = f.note.value.trim(); if (note) rec.note = note.slice(0, 1000);
    const old = recAt(f.dataset.v);
    if (old) { const m0 = metrics()[old.d] = Object.assign({}, metrics()[old.d]); m0.focusSessions = m0.focusSessions.filter((s, i) => i !== old.i); }
    const m = metrics()[day] = Object.assign({}, metrics()[day]); m.focusSessions = (m.focusSessions || []).concat([rec]).sort((a, b) => (a.start || 0) - (b.start || 0));
    saveSettings(); closeModal(); toast(old ? IT("frecSaved", "Focus record updated") : IT("frecAdded", "Focus record added")); scheduleRender();
  };
  if (typeof BODY !== "undefined" && BODY["tt-focus"]) Layers.add("body:tt-focus", (args, inner) => { const m = args[0]; return `<div class="filters w5u-frec-bar"><button type="button" class="btn sm" data-act="w5u-frec-add">${ic("plus")}${esc(IT("frecAdd", "Add focus record"))}</button></div>` + inner([m]); });
  AFTER.push(m => {
    if (!m || m.kind !== "tt-focus") return;
    $all('#viewBody .tt-rec [data-act="tt-fnote"]').forEach(b => { if (b.parentElement.querySelector('[data-act="w5u-frec-edit"]')) return; b.insertAdjacentHTML("afterend", `<button type="button" class="icon-btn sm" data-act="w5u-frec-edit" data-v="${esc(b.dataset.v)}" aria-label="${esc(IT("frecEdit", "Edit focus record"))}" title="${esc(IT("frecEdit", "Edit focus record"))}">${ic("edit")}</button><button type="button" class="icon-btn sm" data-act="w5u-frec-del" data-v="${esc(b.dataset.v)}" aria-label="${esc(IT("frecDel", "Delete focus record"))}" title="${esc(IT("frecDel", "Delete focus record"))}">${ic("trash")}</button>`); });
  });

  /* 7c. Monthly lunar repeat: every month on the same day of the Chinese lunisolar calendar (Intl, ICU). */
  const lunarDay = d => { if (typeof W7Lunar !== "undefined") { const l = W7Lunar.toLunar(d); if (l) return l.day; } /* w7d: embedded table */ try { const p = new Intl.DateTimeFormat("en-u-ca-chinese", { day: "numeric" }).formatToParts(parseYmd(d)); return +((p.find(x => x.type === "day") || {}).value || 0) || null; } catch (e) { return null; } };
  /** The next day with the same lunar day of month (15 to 62 days on; a 30th falls back to the 29th of a short month); null when none. */
  function lunarMonthNext(d) {
    const want = lunarDay(d); if (!want) return null; let lastShort = null;
    for (let i = 15; i <= 62; i++) {
      const x = addDays(d, i); const ld = lunarDay(x);
      if (ld === want) return x;
      if (want === 30 && ld === 29 && lunarDay(addDays(x, 1)) === 1 && !lastShort) lastShort = x; // a 29-day month: its last day
      if (lastShort && i > 40) return lastShort;
    }
    return lastShort;
  }
  W.lunarMonthNext = lunarMonthNext;
  DRAWER_AFTER.push(() => {
    const t = S.tasks[S.openId]; const sel = $1('#drawer select[data-act-change="tt-srep"]');
    if (t && sel && !sel.querySelector('option[value="lunarM"]')) { const o = document.createElement("option"); o.value = "lunarM"; o.textContent = IT("lunarM", "Every month on this lunar day"); if ((t.ttRepeat || {}).kind === "lunarM") o.selected = true; sel.appendChild(o); }
    if (t && t.uncompletable) { const c = $1('#drawer .d-title .check[data-act="toggle"]'); if (c) c.outerHTML = `<span class="w5u-nocheck" aria-hidden="true"></span>`; }
    W.whenInject(t); // js/tasks/things-extras.js
  });
  if (ACT["tt-srep"]) Layers.add("act:tt-srep", (args, inner) => { const el = args[0], e = args[1], c = args[2]; const r = inner(args); const t = S.tasks[c.id]; if (el.value === "lunarM" && t && !t.due) updateTask(t.id, { due: today() }); return r; });
  COMPLETE_HOOKS.push((t, next) => {
    const r = t && t.ttRepeat; if (!r || r.kind !== "lunarM" || next || t.recurrence) return;
    let due = lunarMonthNext(t.due ? dateOf(t.due) : today()); if (!due) return; if (t.due && t.due.length > 10) due += t.due.slice(10);
    const f = { title: t.title, notes: t.notes || "", projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: "next", contexts: (t.contexts || []).slice(), tags: (t.tags || []).slice(), priority: t.priority || 0, steps: (t.steps || []).map(s => Object.assign({}, s, { done: false })), due, ttRepeat: { kind: "lunarM" } };
    const nt = createTask(f, { implicitStatus: false });
    toast(IT("lunarNext", "Next on {when}", { when: fmtWhen(due) }), () => purgeTask(nt.id));
  });

  /* 7d. More ambient sounds (Web Audio, generated; js/tasks/todoist-ticktick-extras.js plays them): ocean waves, wind, fireplace, stream. */
  const MORE_NOISE = () => [["ocean", IT("noiseOcean", "Ocean waves")], ["wind", IT("noiseWind", "Wind")], ["fire", IT("noiseFire", "Fireplace")], ["stream", IT("noiseStream", "Stream")]];
  window.w5uNoiseBuffer = (ac, kind) => {
    if (!MORE_NOISE().some(x => x[0] === kind)) return null;
    const sr = ac.sampleRate, len = sr * 12, buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0); let b = 0, lp = 0, crack = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1; const t = i / sr;
      if (kind === "ocean") { b = (b + 0.02 * w) / 1.02; const env = 0.25 + 0.75 * Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * t / 6), 2); d[i] = b * 3.2 * env + w * 0.03 * env; }
      else if (kind === "wind") { const k = 0.02 + 0.05 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / 12)); lp += k * (w - lp); d[i] = lp * 2.4; }
      else if (kind === "fire") { b = (b + 0.02 * w) / 1.02; if (Math.random() < 0.0004) crack = 0.6 + Math.random() * 0.4; crack *= 0.992; d[i] = b * 1.6 + crack * w; }
      else { lp += 0.35 * (w - lp); d[i] = (w - lp) * 0.35 * (0.85 + 0.15 * Math.sin(2 * Math.PI * t * 0.5)); }
    }
    return buf;
  };
  W.noiseKinds = () => MORE_NOISE().map(x => x[0]);
  const ttp = typeof SETTINGS_SECTIONS !== "undefined" && SETTINGS_SECTIONS.find(x => x.id === "tt-pomo");
  if (ttp) Layers.add("settings:tt-pomo.html", (args, inner) => {
      const h = inner(args); const i = h.indexOf('data-k="noise"'); if (i < 0) return h; const j = h.indexOf("</select>", i); if (j < 0) return h;
      const cur = (S.settings.pomo || {}).noise || "";
      return h.slice(0, j) + MORE_NOISE().map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("") + h.slice(j);
  });

  addStyle(`
  .w5u-harch{margin-top:14px}.w5u-harch-list{margin-top:8px}.w5u-harch-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--line);border-radius:8px}
  .w5u-frec-bar{margin-bottom:8px}
  `);
})();
