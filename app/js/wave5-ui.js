/* Trellis wave-5 UI fixes from the round-3 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (TickTick, Todoist, Microsoft To Do, Things 3, Super Productivity); no code copied
 * from Mindwtr or Vikunja (AGPL). Test ids W5U-xx (test/wave5-ui.smoke.js).
 *   1. Pinned tasks (TickTick #39): in sectioned or grouped lists they gather in a "Pinned" group at the top.
 *   2. Todoist quick add: "#Inbox /Section" files the task in an Inbox section; a title starting with "* " makes an
 *      uncompletable task (no checkbox, can't be completed). Add task above / below keeps its place in any list.
 *   3. Suggested days (Todoist): the task details show how many tasks each of the next 7 days holds and suggest the
 *      lightest days; a click plans the task there.
 *   4. Add-task bar buttons (Microsoft To Do): due date, reminder and repeat, applied to the next task you add.
 *   5. Microsoft To Do key preset: choosing it the first time turns on "Confirm before deleting" (To Do's default).
 *   6. Super Productivity: task keys (Y, T, S, G, E, A, N, B, move combos) are rebindable in Customise shortcuts; custom
 *      break message and break sound; rising pitch for completions in a row; completing a project asks what happens to
 *      its open tasks and ends with a summary.
 *   7. TickTick: archive habits; add, edit and delete focus records by hand; monthly lunar repeat; more ambient sounds.
 *   8. Things: Magic Plus (drag the floating + into a list to insert a to-do or a heading there); type a day into the
 *      When section; Ctrl/Cmd+E (This Evening) and Ctrl/Cmd+Shift+M (Move) in the Things preset; Convert to project turns
 *      checklist items into to-dos by default with the Things keys (Mindwtr keeps it opt-in).
 *   9. Voice dictation outside claude.ai through the Web Speech API (quick add and notes); no button when absent.
 *  10. The "What's the next action?" prompt only appears in context (js/core/core.js afterProjectStepDone asks napInContext).
 * Loaded after every other UI module; plugs in through ACT / AFTER / DRAWER_SECTIONS / SETTINGS_SECTIONS / COMPLETE_HOOKS
 * and wrappers around a few globals. */
"use strict";
const Wave5UI = (() => {
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w5u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.W5U = { sounds: [], pitches: [], dict: null };
  const isRow = el => !!(el && el.classList && el.classList.contains("row") && el.dataset.id);
  const depthOf = el => +(el.dataset.depth || 0);
  const curTask = () => (typeof kbTask === "function" ? kbTask() : null) || (S.openId ? S.tasks[S.openId] : null);
  const mode = () => S.settings.quickAddMode || "mindwtr";
  const norm = s => String(s || "").trim().toLowerCase();
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const shortDay = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };

  /* ======================================================================
     1. PINNED GROUP AT THE TOP (TickTick #39)
     ====================================================================== */
  const NO_PIN = /^(upcoming|calendar|forecast|history|logbook|board|boards|habits|focus-stats|settings|trash|review|daily|progress|activity|summary)/;
  function pinnedGroup() {
    if (S.search || NO_PIN.test(String(S.route || ""))) return;
    const groups = $all("#viewBody .group").filter(g => !g.classList.contains("w5u-pinned") && !g.closest(".w5u-pinned") && g.querySelector(":scope > .list > .row[data-id]"));
    if (groups.length < 2) return; // a single list or group: js/views-extra.js already puts pinned rows first
    const picked = []; const seen = new Set();
    groups.forEach(g => {
      const rows = [...g.querySelector(":scope > .list").children].filter(isRow); if (!rows.length) return;
      const min = Math.min(...rows.map(depthOf));
      rows.forEach((el, i) => {
        if (depthOf(el) !== min) return; const t = S.tasks[el.dataset.id]; if (!t || !t.pinned || !isOpen(t)) return;
        const block = [el]; for (let j = i + 1; j < rows.length && depthOf(rows[j]) > min; j++) block.push(rows[j]);
        if (seen.has(t.id)) { block.forEach(x => x.remove()); } else { seen.add(t.id); picked.push(block); }
        const n = g.querySelector(":scope > .group-h .n"); if (n && /^\d+$/.test(n.textContent.trim())) n.textContent = String(Math.max(0, +n.textContent.trim() - 1));
      });
    });
    if (!picked.length) return;
    const pg = document.createElement("div"); pg.className = "group w5u-pinned"; pg.dataset.w5uPinned = "1";
    pg.innerHTML = `<div class="group-h">${typeof ICONS !== "undefined" && ICONS.pin ? ic("pin") : ic("star")}${esc(IT("pinned", "Pinned"))}<span class="n">${picked.length}</span></div><div class="list"></div>`;
    const list = pg.querySelector(".list"); picked.forEach(b => b.forEach(el => list.appendChild(el)));
    groups[0].parentElement.insertBefore(pg, groups[0]);
  }
  AFTER.push(() => { try { pinnedGroup(); } catch (e) { console.error(e); } });

  /* ======================================================================
     2. TODOIST QUICK ADD: #Inbox /Section, "* " uncompletable; add above / below in any list
     ====================================================================== */
  const inboxSecs = () => (S.settings.inboxSections || []).filter(s => s && !s.archived);
  const INBOX_RE = /(^|\s)#inbox(?=\s|$)/i;
  if (typeof parseQuick === "function") {
    const pq0 = parseQuick;
    parseQuick = function (text) { // eslint-disable-line no-global-assign
      const s = String(text == null ? "" : text);
      if (mode() !== "todoist" || !INBOX_RE.test(s) || activeProjects().some(p => norm(p.name) === "inbox")) return pq0.apply(this, arguments);
      let rest = s.replace(INBOX_RE, " "); let sec = null;
      for (const x of inboxSecs().slice().sort((a, b) => (b.name || "").length - (a.name || "").length)) {
        const re = new RegExp("(^|\\s)/" + escRe(x.name) + "(?=\\s|$)", "i"); if (re.test(rest)) { rest = rest.replace(re, " "); sec = x; break; }
      }
      const p = pq0.call(this, rest.replace(/\s+/g, " ").trim());
      delete p.newProjectName; p.projectId = null; p.sectionId = sec ? sec.id : null; p.status = "inbox";
      p.chips = (p.chips || []).filter(c => c.kind !== "project").concat([{ kind: "project", label: sec ? IT("inboxSec", "Inbox / {name}", { name: sec.name }) : IT("inbox", "Inbox") }]);
      return p;
    };
  }
  if (typeof fieldsFromParsed === "function") {
    const ff0 = fieldsFromParsed;
    fieldsFromParsed = function (p, defaults) { // eslint-disable-line no-global-assign
      const f = ff0.apply(this, arguments);
      if (mode() === "todoist" && /^\*\s+\S/.test(f.title || "")) { f.title = f.title.replace(/^\*\s+/, ""); f.uncompletable = true; }
      return f;
    };
  }
  if (typeof completeTask === "function") {
    const ct0 = completeTask;
    completeTask = function (id) { // eslint-disable-line no-global-assign
      const t = S.tasks[id];
      if (t && t.uncompletable && !isDoneStatus(t)) { toast(IT("noComplete", "“{title}” can't be completed. Turn that off in its details.", { title: (t.title || "").slice(0, 40) })); return; }
      return ct0.apply(this, arguments);
    };
  }
  AFTER.push(() => {
    $all("#viewBody .row[data-id]").forEach(r => {
      const t = S.tasks[r.dataset.id]; if (!t || !t.uncompletable) return; r.classList.add("w5u-unc");
      const c = r.querySelector(':scope > .check[data-act="toggle"]'); if (c) c.outerHTML = `<span class="w5u-nocheck" aria-hidden="true"></span>`;
    });
  });
  DRAWER_SECTIONS.push(t => (t && !t.deletedAt && (t.uncompletable || mode() === "todoist")) ? `<label class="switch w5u-unc-sw"><input type="checkbox" data-act-change="w5u-unc" data-id="${esc(t.id)}" ${t.uncompletable ? "checked" : ""}><span>${esc(IT("uncLabel", "Can't be completed"))}<div class="sub">${esc(IT("uncSub", "No checkbox: use it as a header or a note in the list. In Todoist style, start a title with “* ” to do this."))}</div></span></label>` : "");
  ACT["w5u-unc"] = (el, e, c) => { const t = S.tasks[el.dataset.id]; if (!t) return; updateTask(t.id, { uncompletable: !!el.checked }); if (typeof renderDrawer === "function") renderDrawer(); };
  // Add task above / below: lists without a project order (Inbox, Next, Today …) keep the new task next to the reference.
  if (ACT["form:fx-ins"]) {
    const ins0 = ACT["form:fx-ins"];
    ACT["form:fx-ins"] = function (f, e) {
      const ref = S.tasks[f.dataset.ref]; const where = f.dataset.where; const before = new Set(Object.keys(S.tasks));
      const r = ins0.apply(this, arguments);
      const nt = Object.values(S.tasks).find(x => !before.has(x.id));
      if (ref && nt && !String(S.route || "").startsWith("project-") && window.VX && typeof VX.reorderTo === "function") {
        try { renderBody(); VX.reorderTo(nt.id, ref.id, where !== "above"); } catch (x) { console.error(x); }
      }
      return r;
    };
  }

  /* ======================================================================
     3. SUGGESTED DAYS BY LOAD (Todoist)
     ====================================================================== */
  const dayField = () => (["todoist", "superprod"].includes(mode()) || S.settings.keyPreset === "things" ? "planned" : "due");
  function dayLoads(skipId) {
    const T = today(); const days = Array.from({ length: 7 }, (_, i) => addDays(T, i)); const n = {}; days.forEach(d => { n[d] = 0; });
    all().forEach(t => { if (t.id === skipId || !isOpen(t) || t.status === "reference") return; const d = dateOf(t.planned || t.due || ""); if (d && d in n) n[d]++; });
    return days.map(d => ({ d, n: n[d] }));
  }
  W.dayLoads = dayLoads;
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt || !isOpen(t) || S.settings.suggestDays === false) return "";
    const loads = dayLoads(t.id); const light = loads.slice().sort((a, b) => a.n - b.n || (a.d < b.d ? -1 : 1)).slice(0, 2).map(x => x.d);
    const field = dayField(); const cur = t[field] ? dateOf(t[field]) : "";
    return `<div class="w5u-sugg"><div class="section-t">${esc(IT("suggTitle", "Suggested days"))}</div><div class="w5u-sugg-days" role="group" aria-label="${esc(IT("suggAria", "Tasks per day this week"))}">${loads.map(x => `<button type="button" class="w5u-day ${light.includes(x.d) ? "light" : ""} ${cur === x.d ? "on" : ""}" data-act="w5u-sugg" data-id="${esc(t.id)}" data-v="${x.d}" aria-pressed="${cur === x.d}" title="${esc(IT("suggDayTitle", "{day}: {count} tasks", { day: fmtDate(x.d), count: x.n }))}"><span>${esc(shortDay(x.d))}</span><b class="mono">${x.n}</b>${light.includes(x.d) ? `<i>${esc(IT("suggLight", "least busy"))}</i>` : ""}</button>`).join("")}</div><p class="muted w5u-small">${esc(IT("suggHint", "Number of open tasks planned or due each day. A click sets the {field} date.", { field: field === "planned" ? IT("fPlanned", "planned") : IT("fDue", "due") }))}</p></div>`;
  });
  ACT["w5u-sugg"] = (el, e, c) => {
    const t = S.tasks[el.dataset.id]; if (!t) return; const f = dayField(); const old = t[f] || null;
    const v = el.dataset.v + (old && old.length > 10 ? old.slice(10) : "");
    const patch = { [f]: v }; if (t.status === "inbox" || t.status === "someday") patch.status = "next";
    updateTask(t.id, patch); toast(IT("suggSet", "Planned for {day}", { day: fmtDate(el.dataset.v) }), () => updateTask(t.id, { [f]: old }));
    if (typeof renderDrawer === "function") renderDrawer();
  };

  /* ======================================================================
     4. ADD-TASK BAR: DUE DATE, REMINDER, REPEAT (Microsoft To Do)
     ====================================================================== */
  const QA = () => (S.ui.w5uQa = S.ui.w5uQa || {});
  const nextMon = T => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 1) d = addDays(d, 1); return d; };
  const REPS = () => [["day", IT("repDaily", "Daily"), { freq: "day" }], ["wd", IT("repWeekdays", "Weekdays"), { freq: "week", byDay: [1, 2, 3, 4, 5] }], ["week", IT("repWeekly", "Weekly"), { freq: "week" }], ["month", IT("repMonthly", "Monthly"), { freq: "month" }], ["year", IT("repYearly", "Yearly"), { freq: "year" }]];
  function qaBtnsHTML() {
    const q = QA(); const rep = q.rep && REPS().find(r => r[0] === q.rep);
    const b = (k, icon, label, val) => `<button type="button" class="icon-btn w5u-qab-b ${val ? "on" : ""}" data-act="w5u-qa-pop" data-v="${k}" aria-label="${esc(val ? label + ": " + val : label)}" title="${esc(val ? label + ": " + val : label)}">${ic(icon)}</button>`;
    return b("due", "today", IT("qaDue", "Add due date"), q.due ? fmtDate(q.due) : "") + b("rem", "bell", IT("qaRem", "Remind me"), q.rem ? fmtWhen(q.rem) : "") + b("rep", "repeat", IT("qaRep", "Repeat"), rep ? rep[1] : "");
  }
  function qaChipsHTML() {
    const q = QA(); const rep = q.rep && REPS().find(r => r[0] === q.rep); const out = [];
    if (q.due) out.push(`<span class="chip">${ic("today")}${esc(IT("chipDue", "Due {when}", { when: fmtDate(q.due) }))}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="due" aria-label="${esc(IT("clearDue", "Remove due date"))}">×</button></span>`);
    if (q.rem) out.push(`<span class="chip">${ic("bell")}${esc(IT("chipRem", "Remind {when}", { when: fmtWhen(q.rem) }))}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="rem" aria-label="${esc(IT("clearRem", "Remove reminder"))}">×</button></span>`);
    if (rep) out.push(`<span class="chip">${ic("repeat")}${esc(rep[1])}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="rep" aria-label="${esc(IT("clearRep", "Remove repeat"))}">×</button></span>`);
    return out.join("");
  }
  function qaInject() {
    const f = $1("#qaForm"); if (!f) return;
    let box = f.querySelector(".w5u-qab");
    if (!box) { box = document.createElement("span"); box.className = "w5u-qab"; const help = f.querySelector('[data-act="qa-help"]'); f.insertBefore(box, help || null); const br = document.createElement("span"); br.className = "w5u-qabr"; f.insertBefore(br, box); }
    const h = qaBtnsHTML(); if (box.innerHTML !== h) box.innerHTML = h;
    let chips = $1("#w5uQaChips"); const ch = qaChipsHTML();
    if (!chips && ch) { chips = document.createElement("div"); chips.id = "w5uQaChips"; chips.className = "w5u-qachips"; f.insertAdjacentElement("afterend", chips); }
    if (chips) { if (chips.innerHTML !== ch) chips.innerHTML = ch; chips.hidden = !ch; }
    f.classList.toggle("w5u-has-extra", !!ch);
  }
  AFTER.push(() => { try { qaInject(); } catch (e) { console.error(e); } });
  document.addEventListener("focusin", e => { if (e.target && e.target.id === "qa") qaInject(); });
  function closeQaPop() { const p = $1(".w5u-qapop"); if (p) p.remove(); }
  ACT["w5u-qa-pop"] = (el, e, c) => {
    if (e && e.preventDefault) e.preventDefault(); const k = c.v; const open = $1(".w5u-qapop");
    if (open && open.dataset.k === k) { closeQaPop(); return; } closeQaPop();
    const T = today(); const now = wallNow(); const hNow = now.getHours(); let h = "";
    const o = (act, v, label, sub) => `<button type="button" data-act="${act}" data-v="${esc(v)}"><span>${esc(label)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ""}</button>`;
    if (k === "due") h = o("w5u-qa-set-due", T, IT("today", "Today"), shortDay(T)) + o("w5u-qa-set-due", addDays(T, 1), IT("tomorrow", "Tomorrow"), shortDay(addDays(T, 1))) + o("w5u-qa-set-due", nextMon(T), IT("nextWeek", "Next week"), shortDay(nextMon(T)))
      + `<label class="w5u-pick">${esc(IT("pickDate", "Pick a date"))}<input type="date" class="ctl sm" data-act-change="w5u-qa-due-in" value="${esc(QA().due || "")}"></label>`;
    else if (k === "rem") {
      const later = hNow < 21 ? `${T}T${String(Math.min(23, hNow + 3)).padStart(2, "0")}:00` : null;
      h = (later ? o("w5u-qa-set-rem", later, IT("laterToday", "Later today"), fmtTime(later.slice(11))) : "") + o("w5u-qa-set-rem", addDays(T, 1) + "T09:00", IT("tomorrow", "Tomorrow"), shortDay(addDays(T, 1)) + " " + fmtTime("09:00")) + o("w5u-qa-set-rem", nextMon(T) + "T09:00", IT("nextWeek", "Next week"), shortDay(nextMon(T)) + " " + fmtTime("09:00"))
        + `<label class="w5u-pick">${esc(IT("pickDateTime", "Pick a date and time"))}<input type="datetime-local" class="ctl sm" data-act-change="w5u-qa-rem-in" value="${esc(QA().rem || "")}"></label>`;
    } else h = REPS().map(r => o("w5u-qa-set-rep", r[0], r[1])).join("");
    const pop = document.createElement("div"); pop.className = "w5u-qapop card"; pop.dataset.k = k; pop.setAttribute("role", "menu"); pop.innerHTML = h; document.body.appendChild(pop);
    const r = el.getBoundingClientRect(); const w = Math.min(240, innerWidth - 16); pop.style.width = w + "px";
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px"; pop.style.top = (r.bottom + 6) + "px";
  };
  const qaSet = (k, v) => { QA()[k] = v; closeQaPop(); qaInject(); const q = $1("#qa"); if (q) q.focus(); };
  ACT["w5u-qa-set-due"] = (el, e, c) => qaSet("due", c.v);
  ACT["w5u-qa-due-in"] = el => { if (el.value) qaSet("due", el.value); };
  ACT["w5u-qa-set-rem"] = (el, e, c) => qaSet("rem", c.v);
  ACT["w5u-qa-rem-in"] = el => { if (el.value) qaSet("rem", el.value.slice(0, 16)); };
  ACT["w5u-qa-set-rep"] = (el, e, c) => qaSet("rep", c.v);
  ACT["w5u-qa-clear"] = (el, e, c) => { delete QA()[c.v]; qaInject(); };
  document.addEventListener("click", e => { const p = $1(".w5u-qapop"); if (p && !p.contains(e.target) && !(e.target.closest && e.target.closest('[data-act="w5u-qa-pop"]'))) p.remove(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && $1(".w5u-qapop")) { closeQaPop(); } }, true);
  function applyQaExtras(ids) {
    const q = QA(); if (!q.due && !q.rem && !q.rep) return;
    ids.forEach(id => {
      const t = S.tasks[id]; if (!t) return; const patch = {};
      if (q.due) patch.due = q.due;
      if (q.rem) patch.reminders = (t.reminders || []).concat([{ id: newId(), type: "abs", at: q.rem }]);
      if (q.rep) { const r = REPS().find(x => x[0] === q.rep); if (r) { patch.recurrence = Object.assign({ interval: 1, strategy: "strict", ends: { type: "never" } }, r[2]); if (!patch.due && !t.due) patch.due = today(); } }
      updateTask(id, patch); if (patch.reminders && typeof remindersChanged === "function") remindersChanged(S.tasks[id]);
    });
    S.ui.w5uQa = {}; qaInject();
  }
  if (typeof submitQuickAdd === "function") {
    const sq0 = submitQuickAdd;
    submitQuickAdd = function () { // eslint-disable-line no-global-assign
      const before = new Set(Object.keys(S.tasks)); const r = sq0.apply(this, arguments);
      const made = Object.keys(S.tasks).filter(id => !before.has(id)); if (made.length) applyQaExtras(made);
      return r;
    };
  }

  /* ======================================================================
     5. MICROSOFT TO DO KEYS: CONFIRM BEFORE DELETING (To Do's default)
     ====================================================================== */
  function msPresetChosen() {
    if (S.settings.keyPreset !== "mstodo" || S.settings.w5uMsDelOffered) return;
    S.settings.w5uMsDelOffered = true;
    const was = S.settings.confirmDelete === true;
    if (!was) S.settings.confirmDelete = true;
    saveSettings();
    if (!was) toast(IT("msDelOn", "Microsoft To Do keys are on. Confirm before deleting is now on too, as in To Do. Change it in Settings → General → Deleting."), () => { S.settings.confirmDelete = false; saveSettings(); scheduleRender(); });
    scheduleRender();
  }
  W.msPresetChosen = msPresetChosen;
  document.addEventListener("change", e => { const el = e.target; if (el && el.dataset && el.dataset.k === "keyPreset") setTimeout(msPresetChosen, 0); });

  /* ======================================================================
     6. SUPER PRODUCTIVITY
     ====================================================================== */
  /* 6a. SP task keys become rebindable (js/ui-extra.js Customise shortcuts). */
  const spKey = k => () => { const f = typeof KP !== "undefined" && KP.P && KP.P.superprod && KP.P.superprod.keys[k]; return f ? f() : false; };
  const spTags = () => { const t = curTask(); if (!t) return false; const f = typeof KP !== "undefined" && KP.P && KP.P.vikunja && KP.P.vikunja.keys.l; if (f) f(); else openDrawer(t.id); };
  const spMove = where => () => { const t = curTask(); if (!t || typeof spvMoveTask !== "function") return false; spvMoveTask(t, where); };
  const SP_ACTIONS = [
    ["spTrack", "Start or stop time tracking", () => { const t = curTask(); if (t && typeof spToggle === "function") spToggle(t.id); else if (S.settings.tracking && typeof spStop === "function") spStop(); else return false; scheduleRender(); }],
    ["spEstimate", "Estimate and time spent", () => { const t = curTask(); if (!t || typeof spDurDialog !== "function") return false; spDurDialog(t.id); }],
    ["spSchedule", "Schedule (planned date)", spKey("s")], ["spTags", "Edit tags", spTags], ["spMoveProject", "Move to project", spKey("e")],
    ["spSubtask", "Add a subtask", spKey("a")], ["spNotes", "Notes", spKey("n")], ["spBacklog", "Move to or from the backlog", spKey("B")],
    ["spMoveUp", "Move task up", spMove("up")], ["spMoveDown", "Move task down", spMove("down")], ["spMoveTop", "Move task to the top", spMove("top")], ["spMoveBottom", "Move task to the bottom", spMove("bottom")],
  ].map(a => [a[0], a[1], a[2], () => IT("k." + a[0], a[1])]);
  const MOVES = { spMoveUp: "Ctrl+Shift+ArrowUp", spMoveDown: "Ctrl+Shift+ArrowDown", spMoveTop: "Ctrl+Alt+ArrowUp", spMoveBottom: "Ctrl+Alt+ArrowDown" };
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(SP_ACTIONS, {
    standard: Object.assign({ spTrack: "y", spEstimate: "t" }, MOVES), vim: { spTrack: "Y", spEstimate: "T" },
    superprod: { spTrack: "y", spEstimate: "t", spSchedule: "s", spTags: "g", spMoveProject: "e", spSubtask: "a", spNotes: "n", spBacklog: "B" },
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) {
    if (!KP.P.superprod.keys.g) KP.P.superprod.keys.g = spTags;
    KP.P.superprod.help.push(["G", IT("spTagsHelp", "Edit tags")], ["", IT("spRebindHelp", "Every task key can be changed in Settings → Keyboard → Customise shortcuts")]);
  }

  /* 6b. Break reminder: custom message and its own sound (SP-I09, SP-I10). */
  const spS = () => S.settings.sp || {};
  function tone(notes, type = "sine", vol = 0.2) {
    try {
      const ac = typeof AC !== "undefined" && AC; if (!ac) return false; const t0 = ac.currentTime;
      notes.forEach(([f, dt, len]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(vol, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + (len || 0.7)); o.connect(g); g.connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + (len || 0.7) + 0.05); });
      return true;
    } catch (e) { return false; }
  }
  const BREAK_SOUNDS = () => [["chime", IT("bsChime", "App chime")], ["bell", IT("bsBell", "Bell")], ["gong", IT("bsGong", "Gong")], ["soft", IT("bsSoft", "Soft tones")], ["none", IT("bsNone", "No sound")]];
  function breakSound(kind) {
    W.sounds.push("break:" + kind);
    if (kind === "none") return;
    if (kind === "bell") return tone([[880, 0, 1.6], [1760, 0, 1.2], [2640, 0.01, 0.8]], "sine", 0.16);
    if (kind === "gong") return tone([[196, 0, 2.4], [294, 0.02, 2], [392, 0.04, 1.6]], "sine", 0.2);
    if (kind === "soft") return tone([[523, 0, 0.9], [659, 0.35, 1.1]], "sine", 0.12);
    return typeof chime === "function" ? chime() : null;
  }
  window.spBreakAlertFx = hm => {
    const st = spS(); breakSound(st.breakSound || "chime");
    const msg = (st.breakMsg || "").trim();
    if (typeof sysNotify === "function") sysNotify(IT("breakTitle", "Time for a break"), msg || IT("breakBody", "You've been working for {time} without a break.", { time: hm }));
  };
  if (typeof renderAlerts === "function") { // the break card (js/tasks/time-tracking.js) gets the custom message
    const ra0 = renderAlerts;
    renderAlerts = function () { // eslint-disable-line no-global-assign
      const r = ra0.apply(this, arguments); const msg = (spS().breakMsg || "").trim();
      $all(".alert.sp-break").forEach(c => { if (!msg || c.querySelector(".w5u-brkmsg")) return; const k = c.querySelector(".a-k"); if (k) k.insertAdjacentHTML("afterend", `<div class="w5u-brkmsg">${esc(msg)}</div>`); });
      return r;
    };
  }
  if (typeof spSettingsHTML === "function") {
    const ss0 = spSettingsHTML;
    spSettingsHTML = function () { // eslint-disable-line no-global-assign
      const h = ss0.apply(this, arguments); const i = h.indexOf("<h3>Break reminder</h3>"); if (i < 0) return h; const j = h.indexOf("</section>", i); if (j < 0) return h;
      const st = spS();
      const extra = `<label class="lbl sp-fl w5u-brk">${esc(IT("breakMsgL", "Break message"))}<input class="ctl sm" maxlength="200" data-act-change="sp-set" data-k="sp.breakMsg" data-type="str" value="${esc(st.breakMsg || "")}" placeholder="${esc(IT("breakMsgPh", "Stand up, stretch, drink some water"))}"></label>
        <label class="lbl sp-fl w5u-brk">${esc(IT("breakSoundL", "Break sound"))}<select class="ctl sm" data-act-change="w5u-brk-sound">${BREAK_SOUNDS().map(([v, l]) => `<option value="${v}" ${(st.breakSound || "chime") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
      return h.slice(0, j) + extra + h.slice(j);
    };
  }
  ACT["w5u-brk-sound"] = el => { S.settings.sp = Object.assign({}, S.settings.sp || {}, { breakSound: el.value }); saveSettings(); breakSound(el.value); };

  /* 6c. Rising pitch for completions in a row (SP-D13): each completion within two minutes of the last goes up a semitone. */
  const STREAK = { n: 0, at: 0 };
  window.w5uDonePitch = () => {
    const now = Date.now(); STREAK.n = now - STREAK.at <= 120000 ? Math.min(12, STREAK.n + 1) : 0; STREAK.at = now;
    const p = S.settings.doneSoundRise === false ? 1 : Math.pow(2, STREAK.n / 12); W.pitches.push(p); return p;
  };
  if (typeof chime === "function") {
    /* chime(opts): opts.pitch raises every note (consecutive completions); unchanged when called without options. */
    chime = function (o) { // eslint-disable-line no-global-assign
      o = o || {}; if (!S.settings.sound) return; const pitch = o.pitch || 1;
      tone([[784 * pitch, 0], [1175 * pitch, 0.16], [1568 * pitch, 0.32]], "sine", 0.22);
    };
  }

  /* 6d. Complete project: choose what happens to the open tasks, then a summary (SP-A16). */
  const projOf = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m && S.projects[m[1]]; };
  const openOf = p => all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference");
  const choiceText = (n, v) => v === "inbox" ? IT("pcInbox", "Its {count} open tasks move to the Inbox.", { count: n }) : /^p:/.test(v || "") && S.projects[v.slice(2)] ? IT("pcProj", "Its {count} open tasks move to {name}.", { count: n, name: S.projects[v.slice(2)].name }) : null;
  AFTER.push(() => {
    const conf = $1(".pj-pop .pj-confirm"); const p = projOf(); if (!conf || !p) return;
    if (!$1('.pj-pop [data-act="pj-complete"]')) return;
    const open = openOf(p); if (!open.length || $1(".pj-pop .w5u-pcopen")) return;
    const v = S.ui.w5uPcOpen || "done";
    const others = activeProjects().filter(x => x.id !== p.id && !x.deletedAt).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    conf.insertAdjacentHTML("afterend", `<label class="lbl w5u-pcopen">${esc(IT("pcQ", "What should happen to the open tasks?"))}<select class="ctl sm" data-act-change="w5u-pc-open"><option value="done" ${v === "done" ? "selected" : ""}>${esc(IT("pcDone", "Mark them done"))}</option><option value="inbox" ${v === "inbox" ? "selected" : ""}>${esc(IT("pcToInbox", "Move them to the Inbox"))}</option>${others.length ? `<optgroup label="${esc(IT("pcToProj", "Move them to a project"))}">${others.map(x => `<option value="p:${esc(x.id)}" ${v === "p:" + x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`);
    const txt = choiceText(open.length, v); if (txt) conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + txt;
  });
  ACT["w5u-pc-open"] = el => { S.ui.w5uPcOpen = el.value; const p = projOf(); const conf = $1(".pj-pop .pj-confirm"); if (!p || !conf) return; const n = openOf(p).length; conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + (choiceText(n, el.value) || IT("pcMarked", "Its {count} open tasks will be marked done.", { count: n })); };
  function projStats(p) {
    const ts = all().filter(t => t.projectId === p.id && t.status !== "reference");
    const sec = t => (typeof spTotalSec === "function" ? spTotalSec(t) : (t.timeSpent || 0) * 60) || 0;
    return { total: ts.length, done: ts.filter(t => isDoneStatus(t) && !t.cancelled).length, secs: ts.reduce((a, t) => a + sec(t), 0), days: p.createdAt ? Math.max(1, Math.round((Date.now() - p.createdAt) / 864e5)) : null };
  }
  function summaryHTML(p, st, moved, dest) {
    const h = Math.floor(st.secs / 3600), m = Math.round((st.secs % 3600) / 60);
    const tile = (v, l) => `<div class="w5u-tile"><b class="mono">${esc(v)}</b><span class="muted">${esc(l)}</span></div>`;
    return `<h2>${esc(IT("sumTitle", "“{name}” is complete", { name: p.name }))}</h2><p class="sub">${esc(IT("sumSub", "Nice work. Here is what went into it."))}</p>
      <div class="w5u-tiles">${tile(String(st.done), IT("sumDone", "tasks done"))}${tile(st.secs ? (h ? `${h}h ${m}m` : `${m}m`) : "0m", IT("sumTime", "time tracked"))}${st.days != null ? tile(String(st.days), IT("sumDays", "days since it started")) : ""}</div>
      ${moved ? `<p>${esc(dest === "inbox" ? IT("sumMovedInbox", "{count} open tasks moved to the Inbox.", { count: moved }) : IT("sumMovedProj", "{count} open tasks moved to {name}.", { count: moved, name: dest }))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="w5u-sum-undo" data-id="${esc(p.id)}">${esc(IT("sumReopen", "Reactivate project"))}</button><button type="button" class="btn" data-act="nav" data-route="projects">${esc(IT("sumProjects", "Go to Projects"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("sumClose", "Done"))}</button></div>`;
  }
  if (ACT["pj-complete"]) {
    const pc0 = ACT["pj-complete"];
    ACT["pj-complete"] = function (el, e, c) {
      const p = projOf(); if (!p) return pc0.apply(this, arguments);
      const v = S.ui.w5uPcOpen || "done"; S.ui.w5uPcOpen = null; const open = openOf(p); let moved = 0, dest = null;
      if (v !== "done" && open.length) {
        const tgt = /^p:/.test(v) ? S.projects[v.slice(2)] : null;
        open.forEach(t => updateTask(t.id, tgt ? { projectId: tgt.id, sectionId: null } : { projectId: null, sectionId: null, status: "inbox" }));
        moved = open.length; dest = tgt ? tgt.name : "inbox";
      }
      const r = pc0.apply(this, arguments);
      if (S.projects[p.id] && S.projects[p.id].status === "archived") openModal(summaryHTML(p, projStats(p), moved, dest));
      return r;
    };
  }
  ACT["w5u-sum-undo"] = (el, e, c) => { closeModal(); if (typeof reactivateProject === "function") reactivateProject(c.id); };

  /* ======================================================================
     7. TICKTICK: HABIT ARCHIVE, FOCUS RECORDS BY HAND, MONTHLY LUNAR REPEAT, AMBIENT SOUNDS
     ====================================================================== */
  /* 7a. Archive a habit: hidden from Habits, Focus chips and reminders; history kept; unarchive any time. */
  const withLive = fn => { const all0 = S.settings.counters; if (!Array.isArray(all0) || !all0.some(c => c.archived)) return fn(); S.settings.counters = all0.filter(c => !c.archived); try { return fn(); } finally { const live = S.settings.counters; S.settings.counters = all0.map(c => (c.archived ? c : live.find(x => x.id === c.id) || c)).concat(live.filter(x => !all0.some(c => c.id === x.id))); } };
  if (typeof BODY !== "undefined" && BODY.habits) {
    const hb0 = BODY.habits;
    BODY.habits = function (m) {
      const arch = (S.settings.counters || []).filter(c => c.archived);
      let h = withLive(() => hb0.call(this, m));
      if (arch.length) h += `<div class="w5u-harch"><button type="button" class="more-toggle" data-act="w5u-habit-showarch" aria-expanded="${!!S.ui.w5uHabitArch}">${ic("archive")}${esc(IT("habitArchived", "Archived habits ({count})", { count: arch.length }))}</button>${S.ui.w5uHabitArch ? `<div class="stack w5u-harch-list">${arch.map(c => `<div class="w5u-harch-row"><span class="sp-cbadge" style="background:${esc(c.color || "var(--accent)")}">${esc(c.icon || (c.title || "").slice(0, 2))}</span><span class="w5u-grow">${esc(c.title)}<span class="muted w5u-small"> · ${esc(IT("habitArchivedOn", "archived {date}", { date: new Date(c.archived).toLocaleDateString() }))}</span></span><button type="button" class="btn sm" data-act="w5u-habit-unarchive" data-v="${esc(c.id)}">${esc(IT("habitUnarchive", "Unarchive"))}</button></div>`).join("")}</div>` : ""}</div>`;
      return h;
    };
  }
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
  const recAt = v => { const [d, i] = String(v || "").split("|"); const m = metrics()[d]; return m && (m.focusSessions || [])[+i] ? { d, i: +i, r: m.focusSessions[+i] } : null; };
  const hhmm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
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
  if (typeof BODY !== "undefined" && BODY["tt-focus"]) {
    const fb0 = BODY["tt-focus"];
    BODY["tt-focus"] = function (m) { return `<div class="filters w5u-frec-bar"><button type="button" class="btn sm" data-act="w5u-frec-add">${ic("plus")}${esc(IT("frecAdd", "Add focus record"))}</button></div>` + fb0.call(this, m); };
  }
  AFTER.push(m => {
    if (!m || m.kind !== "tt-focus") return;
    $all('#viewBody .tt-rec [data-act="tt-fnote"]').forEach(b => { if (b.parentElement.querySelector('[data-act="w5u-frec-edit"]')) return; b.insertAdjacentHTML("afterend", `<button type="button" class="icon-btn sm" data-act="w5u-frec-edit" data-v="${esc(b.dataset.v)}" aria-label="${esc(IT("frecEdit", "Edit focus record"))}" title="${esc(IT("frecEdit", "Edit focus record"))}">${ic("edit")}</button><button type="button" class="icon-btn sm" data-act="w5u-frec-del" data-v="${esc(b.dataset.v)}" aria-label="${esc(IT("frecDel", "Delete focus record"))}" title="${esc(IT("frecDel", "Delete focus record"))}">${ic("trash")}</button>`); });
  });

  /* 7c. Monthly lunar repeat: every month on the same day of the Chinese lunisolar calendar (Intl, ICU). */
  const lunarDay = d => { if (typeof W7Lunar !== "undefined") { const l = W7Lunar.toLunar(d); if (l) return l.day; } /* w7d: embedded table */ try { const p = new Intl.DateTimeFormat("en-u-ca-chinese", { day: "numeric" }).formatToParts(parseYmd(d)); return +((p.find(x => x.type === "day") || {}).value || 0) || null; } catch (e) { return null; } };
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
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { // eslint-disable-line no-global-assign
      const r = rd0.apply(this, arguments);
      try {
        const t = S.tasks[S.openId]; const sel = $1('#drawer select[data-act-change="tt-srep"]');
        if (t && sel && !sel.querySelector('option[value="lunarM"]')) { const o = document.createElement("option"); o.value = "lunarM"; o.textContent = IT("lunarM", "Every month on this lunar day"); if ((t.ttRepeat || {}).kind === "lunarM") o.selected = true; sel.appendChild(o); }
        if (t && t.uncompletable) { const c = $1('#drawer .d-title .check[data-act="toggle"]'); if (c) c.outerHTML = `<span class="w5u-nocheck" aria-hidden="true"></span>`; }
        whenInject(t);
      } catch (e) { console.error(e); }
      return r;
    };
  }
  if (ACT["tt-srep"]) { const sr0 = ACT["tt-srep"]; ACT["tt-srep"] = function (el, e, c) { const r = sr0.apply(this, arguments); const t = S.tasks[c.id]; if (el.value === "lunarM" && t && !t.due) updateTask(t.id, { due: today() }); return r; }; }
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
  if (ttp) {
    const h0 = ttp.html;
    ttp.html = function () {
      const h = h0.apply(this, arguments); const i = h.indexOf('data-k="noise"'); if (i < 0) return h; const j = h.indexOf("</select>", i); if (j < 0) return h;
      const cur = (S.settings.pomo || {}).noise || "";
      return h.slice(0, j) + MORE_NOISE().map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("") + h.slice(j);
    };
  }

  /* ======================================================================
     8. THINGS: MAGIC PLUS, TYPE A DAY INTO WHEN, CMD+E / SHIFT+CMD+M, CONVERT TO PROJECT
     ====================================================================== */
  /* 8a. Magic Plus: click = new to-do (quick add); drag it between rows to insert a to-do there, or to the left edge of a
     project list to insert a heading (the to-dos below it join the heading). */
  let mp = null, mpDrag = null;
  function mpEl() {
    if (mp && mp.isConnected) return mp;
    mp = document.createElement("button"); mp.type = "button"; mp.className = "magic-plus"; mp.dataset.act = "magic-plus"; mp.hidden = true;
    mp.setAttribute("aria-label", IT("mpAria", "Add a to-do. Drag into the list to place it there.")); mp.title = IT("mpTitle", "New to-do (drag to place it; drag to the left edge of a project for a heading)");
    mp.innerHTML = ic("plus"); document.body.appendChild(mp); mp.addEventListener("pointerdown", mpDown); return mp;
  }
  const mpWanted = m => S.settings.magicPlus !== false && !!m && !m.noQuickAdd && !NO_PIN.test(String(S.route || "")) && !!$1("#viewBody .list .row[data-id]");
  AFTER.push(m => { try { const b = mpEl(); b.hidden = !mpWanted(m); } catch (e) { console.error(e); } });
  ACT["magic-plus"] = () => { if (mpDrag && mpDrag.moved) return; const q = $1("#qa"); if (q) { q.focus(); q.scrollIntoView({ block: "nearest" }); } else if (typeof openCapture === "function") openCapture(); };
  function mpTarget(x, y) {
    const els = document.elementsFromPoint(x, y).filter(el => !el.closest || !el.closest(".magic-plus, .w5u-mp-line"));
    const el = els[0]; const row = el && el.closest && el.closest("#viewBody .row[data-id]");
    if (!row) return null;
    const r = row.getBoundingClientRect(); const after = y >= r.top + r.height / 2;
    const list = row.closest(".list"); const lr = list ? list.getBoundingClientRect() : r;
    const heading = String(S.route || "").startsWith("project-") && x <= lr.left + 36;
    return { row, after, heading, rect: r, lr };
  }
  function mpLine(tg) {
    let ln = $1(".w5u-mp-line"); if (!tg) { if (ln) ln.remove(); return; }
    if (!ln) { ln = document.createElement("div"); ln.className = "w5u-mp-line"; document.body.appendChild(ln); }
    ln.classList.toggle("heading", !!tg.heading); ln.textContent = tg.heading ? IT("mpHeading", "New heading") : "";
    ln.style.left = tg.lr.left + "px"; ln.style.width = tg.lr.width + "px"; ln.style.top = (tg.after ? tg.rect.bottom : tg.rect.top) - 1 + "px";
  }
  function mpDown(e) {
    if (e.button !== 0) return; mpDrag = { x: e.clientX, y: e.clientY, moved: false, tg: null };
    const move = ev => {
      if (!mpDrag) return; if (!mpDrag.moved && Math.hypot(ev.clientX - mpDrag.x, ev.clientY - mpDrag.y) < 6) return;
      mpDrag.moved = true; mp.classList.add("dragging"); mp.style.left = (ev.clientX - 24) + "px"; mp.style.top = (ev.clientY - 24) + "px"; mp.style.right = "auto"; mp.style.bottom = "auto";
      mpDrag.tg = mpTarget(ev.clientX, ev.clientY); mpLine(mpDrag.tg);
    };
    const up = () => {
      document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", up, true);
      const d = mpDrag; mp.classList.remove("dragging"); mp.style.left = mp.style.top = mp.style.right = mp.style.bottom = ""; mpLine(null);
      if (d && d.moved) { setTimeout(() => { mpDrag = null; }, 0); if (d.tg) mpInsert(d.tg); else ACT["magic-plus"](); } else mpDrag = null;
    };
    document.addEventListener("pointermove", move, true); document.addEventListener("pointerup", up, true);
  }
  function mpInsert(tg) {
    const ref = S.tasks[tg.row.dataset.id]; if (!ref) return; $all("#viewBody .fx-ins").forEach(x => x.remove());
    const where = tg.after ? "below" : "above";
    const html = tg.heading
      ? `<form class="fx-ins inline-add w5u-hd-ins" data-form="w5u-hd-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpHeadingPh", "Heading name, then Enter"))}" aria-label="${esc(IT("mpHeading", "New heading"))}"></form>`
      : `<form class="fx-ins inline-add" data-form="fx-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpTodoPh", "New to-do here, then Enter"))}" aria-label="${esc(IT("mpTodo", "New to-do"))}"></form>`;
    tg.row.insertAdjacentHTML(tg.after ? "afterend" : "beforebegin", html);
    const inp = $1("#viewBody .fx-ins input"); if (inp) inp.focus();
  }
  W.mpInsertAt = (id, where, heading) => { const row = $1(`#viewBody .row[data-id="${CSS.escape(id)}"]`); if (!row) return false; mpInsert({ row, after: where !== "above", heading: !!heading }); return true; };
  ACT["form:w5u-hd-ins"] = f => {
    const ref = S.tasks[f.dataset.ref]; const name = f.title.value.trim(); const p = ref && S.projects[ref.projectId]; if (!p || !name) { f.remove(); return; }
    const row = $1(`#viewBody .row[data-id="${CSS.escape(ref.id)}"]`); const list = row && row.parentElement;
    // to-dos after the drop point in the same list (and the same heading) move under the new heading
    const rows = list ? [...list.children].filter(isRow) : []; const i = rows.indexOf(row); const from = f.dataset.where === "above" ? i : i + 1;
    const min = rows.length ? Math.min(...rows.map(depthOf)) : 0;
    const moveIds = i < 0 ? [] : rows.slice(from).filter(el => depthOf(el) === min).map(el => el.dataset.id).filter(id => S.tasks[id] && (S.tasks[id].sectionId || null) === (ref.sectionId || null));
    const sec = { id: newId(), title: name.slice(0, 120) };
    const secs = (p.sections || []).slice(); const at = ref.sectionId ? secs.findIndex(s => s.id === ref.sectionId) + 1 : 0; secs.splice(Math.max(0, at), 0, sec);
    p.sections = secs; saveProject(p);
    moveIds.forEach(id => updateTask(id, { sectionId: sec.id }));
    f.remove(); toast(IT("mpHeadingMade", "Added heading “{name}”", { name: sec.title })); scheduleRender();
  };
  /* 8b. Type a day into the When section (natural language: tomorrow, fri, in 3 days, dec 24, someday, this evening). */
  function whenInject(t) {
    const box = $1("#drawer .pn-when .pn-when-btns"); if (!t || !box || box.querySelector(".w5u-when-nl")) return;
    const di = box.querySelector('input[type="date"]');
    const h = `<input class="ctl sm w5u-when-nl" data-act-change="w5u-when-nl" data-id="${esc(t.id)}" placeholder="${esc(IT("whenPh", "Type a day: fri, in 3 days"))}" aria-label="${esc(IT("whenAria", "When: type a day"))}">`;
    if (di) di.insertAdjacentHTML("beforebegin", h); else box.insertAdjacentHTML("beforeend", h);
  }
  function whenTyped(id, txt) {
    txt = String(txt || "").trim(); if (!txt || !S.tasks[id] || typeof setWhen !== "function") return false; const k = norm(txt);
    const words = { today: "today", tonight: "evening", "this evening": "evening", evening: "evening", tomorrow: "tomorrow", someday: "someday", anytime: "anytime" };
    if (words[k]) { setWhen(id, words[k]); return true; }
    const v = typeof QuickAdd !== "undefined" ? QuickAdd.parseDate(txt, wallNow(), { weekStart: S.settings.weekStart || 1, dateFormat: S.settings.dateFormat }) : null;
    if (!v) { toast(IT("whenBad", "Couldn't read “{text}” as a day", { text: txt.slice(0, 40) })); return false; }
    setWhen(id, dateOf(v)); return true;
  }
  W.whenTyped = whenTyped;
  ACT["w5u-when-nl"] = el => { if (whenTyped(el.dataset.id, el.value)) { el.value = ""; if (typeof renderDrawer === "function") renderDrawer(); } };
  document.addEventListener("keydown", e => { const el = e.target; if (e.key === "Enter" && el && el.classList && el.classList.contains("w5u-when-nl")) { e.preventDefault(); ACT["w5u-when-nl"](el); } }, true);
  /* 8c. Things preset: Ctrl/Cmd+E = This Evening, Ctrl/Cmd+Shift+M = Move (the Alt keys keep working). */
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    const k = KP.P.things.keys;
    if (k["Alt+e"] && !k["Ctrl+e"]) k["Ctrl+e"] = k["Alt+e"];
    if (k["Alt+Shift+m"] && !k["Ctrl+Shift+m"]) k["Ctrl+Shift+m"] = k["Alt+Shift+m"];
    KP.P.things.help.push(["Ctrl/Cmd+E", IT("thEvening", "This Evening (as in Things; Alt+E also works)")], ["Ctrl/Cmd+Shift+M", IT("thMove", "Move to a list or project (as in Things; Alt+Shift+M also works)")]);
  }
  /* 8d. Convert to project: checklist items become to-dos by default with the Things keys (Settings can make it always on
     or always off; Mindwtr's default keeps it opt-in, unchecked each time). */
  const expandDefault = () => { const v = S.settings.toProjExpand; return v === "on" ? true : v === "off" ? false : S.settings.keyPreset === "things"; };
  if (ACT["d-to-project"]) {
    const tp0 = ACT["d-to-project"];
    ACT["d-to-project"] = function () { const r = tp0.apply(this, arguments); const x = $1('#modalWrap input[name="expand"]'); if (x && !x.disabled && expandDefault()) x.checked = true; return r; };
  }

  /* ======================================================================
     9. VOICE DICTATION THROUGH THE WEB SPEECH API (outside claude.ai)
     ====================================================================== */
  function speechNs(SR) {
    const cb = { partial: [], final: [], state: [] }; let rec = null, reason = "";
    const emit = (k, e) => cb[k].forEach(f => { try { f(e); } catch (x) { console.error(x); } });
    const lang = () => { const l = typeof I18n !== "undefined" ? I18n.lang : ""; return l && l !== "en" ? l : (navigator.language || "en-US"); };
    return {
      onPartial: f => cb.partial.push(f), onFinal: f => cb.final.push(f), onState: f => cb.state.push(f),
      start() {
        return new Promise((resolve, reject) => {
          try {
            reason = ""; rec = new SR(); rec.lang = lang(); rec.interimResults = true; rec.continuous = true;
            rec.onstart = () => { emit("state", { state: "listening" }); resolve(); };
            rec.onresult = e => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; const txt = (r[0] && r[0].transcript || "").trim(); if (!txt) continue; if (r.isFinal) emit("final", { text: " " + txt }); else interim += (interim ? " " : "") + txt; } emit("partial", { text: interim }); };
            rec.onerror = e => { const c = e && e.error; reason = c === "not-allowed" || c === "service-not-allowed" ? "not_granted" : c === "audio-capture" ? "unavailable" : c === "no-speech" || c === "aborted" ? "" : "upstream_error"; if (reason === "not_granted" || reason === "unavailable") reject({ code: reason }); };
            rec.onend = () => { rec = null; emit("state", { state: "idle", reason }); };
            rec.start();
          } catch (e) { rec = null; reject({ code: "unavailable" }); }
        });
      },
      stop() { try { if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); },
    };
  }
  function setupSpeech() {
    if (typeof DICT === "undefined" || DICT.ns || (window.claude && typeof window.claude.use === "function")) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (typeof SR !== "function") return;
    const ns = speechNs(SR); DICT.ns = ns; W.dict = "webspeech";
    ns.onPartial(e => { DICT.partial = e.text || ""; pxDictLive(); });
    ns.onFinal(e => { DICT.partial = ""; pxDictAppend(e.text || ""); pxDictLive(); });
    ns.onState(e => {
      DICT.state = e.state;
      if (e.state === "idle") {
        if (e.reason === "not_granted" || e.reason === "unavailable") DICT.hidden = true;
        else if (e.reason === "upstream_error") toast(IT("dictFail", "Dictation stopped: the microphone or speech service failed."));
        const tgt = DICT.target; DICT.target = null; DICT.partial = ""; pxDictLive();
        if (tgt === "qa" && S.settings.dictSmart && e.reason !== "not_granted") { const inp = $1("#qa"); if (inp && inp.value.trim() && typeof submitQuickAdd === "function") submitQuickAdd(); }
      }
      pxDictButtons();
    });
    if (typeof pxDictInject === "function") pxDictInject(); pxDictButtons();
  }
  try { setupSpeech(); } catch (e) { console.error(e); }
  AFTER.push(() => { if (W.dict && typeof pxDictInject === "function") pxDictInject(); });

  /* ======================================================================
     10. "WHAT'S THE NEXT ACTION?" ONLY IN CONTEXT
     ====================================================================== */
  let lastInput = 0;
  ["pointerdown", "keydown"].forEach(k => document.addEventListener(k, e => { if (e.isTrusted) lastInput = Date.now(); }, true));
  /** Called synchronously when a project's last next action is completed; returns the check made when the prompt is due. */
  window.napInContext = (p, t) => {
    const route0 = S.route; const pr = "project-" + p.id;
    const shown = !!$1(`#viewBody .row[data-id="${CSS.escape(t.id)}"]`) || S.openId === t.id || route0 === pr;
    const byUser = Date.now() - lastInput < 1500;
    return () => { const mw = $1("#modalWrap"); return S.route === route0 && (shown || byUser) && (!mw || mw.hidden); };
  };

  /* ======================================================================
     SETTINGS
     ====================================================================== */
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="w5u-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  SETTINGS_SECTIONS.push({ id: "w5u-lists", title: () => IT("setListsTitle", "Adding and planning"), html: () =>
    sw("magicPlus", S.settings.magicPlus !== false, IT("setMagic", "Floating + button (Magic Plus)"), IT("setMagicSub", "Click it to add a to-do, or drag it between rows to insert one there; drag it to the left edge of a project list to add a heading."))
    + sw("suggestDays", S.settings.suggestDays !== false, IT("setSugg", "Suggested days in task details"), IT("setSuggSub", "Shows how busy each of the next 7 days is and points out the lightest ones."))
    + `<label class="lbl">${esc(IT("setToProj", "Create project from task: turn checklist items into tasks"))}<select class="ctl sm" data-act-change="w5u-set-sel" data-k="toProjExpand">${[["", IT("tpAuto", "On with the Things keys, otherwise off (Mindwtr)")], ["on", IT("tpOn", "On by default")], ["off", IT("tpOff", "Off by default")]].map(([v, l]) => `<option value="${v}" ${(S.settings.toProjExpand || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` });
  SETTINGS_SECTIONS.push({ id: "w5u-sound", title: () => IT("setSoundTitle", "Completion sound"), html: () =>
    sw("doneSoundRise", S.settings.doneSoundRise !== false, IT("setRise", "Raise the pitch for tasks completed in a row"), IT("setRiseSub", "With the completion sound on, each task completed within two minutes of the last sounds a semitone higher (Super Productivity).")) });
  cat("w5u-lists", "general"); cat("w5u-sound", "time");
  ACT["w5u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };
  ACT["w5u-set-sel"] = el => { if (el.value) S.settings[el.dataset.k] = el.value; else delete S.settings[el.dataset.k]; saveSettings(); };

  addStyle(`
  .w5u-pinned>.group-h{color:var(--accent)}
  .row.w5u-unc .row-title{font-weight:600}
  .w5u-nocheck{display:inline-block;width:20px;height:20px;flex:0 0 20px;margin:0 2px}
  .w5u-unc-sw{margin-top:8px}
  .w5u-sugg{margin-top:10px}.w5u-sugg-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:6px}
  .w5u-day{display:flex;flex-direction:column;align-items:center;min-width:0;padding:5px 2px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);font:inherit;font-size:12px;cursor:pointer;line-height:1.25}
  .w5u-day b{font-size:14px}.w5u-day i{font-style:normal;font-size:10px;color:var(--ok)}.w5u-day.light{border-color:var(--ok)}.w5u-day.on{background:var(--accent-soft);border-color:var(--accent)}
  .w5u-small{font-size:12px}.w5u-grow{flex:1;min-width:0}
  .w5u-qab{display:inline-flex;gap:0;align-items:center;flex:0 0 auto}
  .w5u-qabr{display:none}
  @media (max-width:520px){#qaForm{flex-wrap:wrap}.w5u-qabr{display:block;order:9;flex:1 0 100%;height:0}#qaForm .dict-btn{order:10;margin-left:auto}#qaForm .w5u-qab{order:10;margin-left:auto}#qaForm .dict-btn~.w5u-qab{margin-left:0}}
  .w5u-qab-b.on{color:var(--accent)}
  .w5u-qachips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 0}.w5u-qachips .chip{gap:4px}
  .w5u-x{border:0;background:none;color:var(--muted);cursor:pointer;font-size:14px;line-height:1;padding:0 2px}
  .w5u-qapop{position:fixed;z-index:80;display:flex;flex-direction:column;gap:2px;padding:6px;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow)}
  .w5u-qapop>button{display:flex;justify-content:space-between;gap:8px;border:0;background:none;color:var(--fg);font:inherit;text-align:left;padding:7px 8px;border-radius:6px;cursor:pointer}
  .w5u-qapop>button:hover,.w5u-qapop>button:focus-visible{background:var(--surface-2)}
  .w5u-pick{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);padding:6px 8px}
  .w5u-brkmsg{font-weight:600;margin:2px 0}
  .w5u-pcopen{margin:6px 0}
  .w5u-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:10px 0}
  .w5u-tile{display:flex;flex-direction:column;gap:2px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)}.w5u-tile b{font-size:20px}
  .w5u-harch{margin-top:14px}.w5u-harch-list{margin-top:8px}.w5u-harch-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--line);border-radius:8px}
  .w5u-frec-bar{margin-bottom:8px}
  .magic-plus{position:fixed;right:24px;bottom:24px;z-index:60;width:48px;height:48px;border-radius:50%;border:0;background:var(--accent);color:var(--accent-ink);box-shadow:var(--shadow);display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}
  .magic-plus[hidden]{display:none}.magic-plus svg{width:24px;height:24px}.magic-plus.dragging{cursor:grabbing;opacity:.9;transform:scale(.9)}
  #drawer:not([hidden])~.magic-plus,#modalWrap:not([hidden])~.magic-plus{display:none}
  @media (max-width:700px){.magic-plus{right:16px;bottom:calc(76px + env(safe-area-inset-bottom,0px))}}
  .w5u-mp-line{position:fixed;z-index:61;height:2px;background:var(--accent);pointer-events:none;border-radius:2px}
  .w5u-mp-line.heading{height:3px;background:var(--accent);font-size:11px;color:var(--accent);line-height:1}
  .w5u-when-nl{flex:1 1 150px;min-width:130px}
  `);
  return W;
})();
if (typeof module !== "undefined") module.exports = Wave5UI;
