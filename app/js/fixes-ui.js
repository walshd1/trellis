/* Trellis UI fixes from the round-2 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products' public
 * docs and general knowledge (Mindwtr docs, Things 3, Todoist); no code copied from Mindwtr or Vikunja (AGPL).
 *   1. Drawer Project picker: "New project…" creates a project inline (Mindwtr A02; the task menus have it in ui-interact.js).
 *   2. Sidebar drops on Today / Tomorrow (Things: When = that day), Upcoming (date picker) and Calendar (Mindwtr: opens today
 *      with the task "in hand": drag it onto a time, click a time, or take the next free slot).
 *   3. Weekly review reflection card: live preview, three styles (Reflection / Minimal / Ripple), 140-character note,
 *      no task counts on the card (Mindwtr).
 *   4. "Sidebar lists" setting: which smart lists sit in the open Smart lists group (the rest go to Extras).
 *   5. URL scheme (Things-style): trellis://update (needs the URL token), trellis://show, trellis://json, and Things
 *      parameters on trellis://add. Reaches the page through js/platform/platform.js (apps / PWA) or ?link=… (web).
 *   6. Upcoming: dropping an undated task on a day plans it for that day (empty days are drop targets, ui-base.js).
 *   7. Task menu: Add task above / below (Todoist).
 *   8. Headings (project sections): Archive heading (Things: the heading and its completed to-dos go to the Logbook) and
 *      Convert to project (its to-dos move into a new project).
 *   9. Quick Move (Things Shift+Cmd+M): press M (Alt+Shift+M in the Things preset) with a highlighted or selected task,
 *      type a list or project name, Enter.
 * Loaded after js/tasks/todoist-ticktick-extras.js (and js/fixes-data.js); plugs in through ACT / AFTER / SETTINGS_SECTIONS / STATUS_DROP and
 * small wrappers. */
"use strict";
const FixesUI = (() => {
  const FX = (k, fb, v) => (typeof LX === "function" ? LX("fx." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const T0 = () => today();
  const openTasks = ts => ts.filter(t => t && !t.deletedAt && !isDoneStatus(t));

  /* ======================================================================
     1. Drawer Project picker → New project…
     ====================================================================== */
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { // eslint-disable-line no-global-assign
      const r = rd0.apply(this, arguments);
      const sel = $1("#drawer #d-proj");
      if (sel && !sel.querySelector('option[value="__fxnew"]')) sel.insertAdjacentHTML("beforeend", `<option value="__fxnew">${esc(FX("newProjectOpt", "New project…"))}</option>`);
      return r;
    };
  }
  document.addEventListener("change", e => {
    const sel = e.target; if (!sel || sel.id !== "d-proj" || sel.value !== "__fxnew") return;
    e.stopImmediatePropagation(); e.stopPropagation();
    const t = S.openId && S.tasks[S.openId]; sel.value = (t && t.projectId) || "";
    let inp = $1("#drawer #fx-newproj");
    if (!inp) { sel.insertAdjacentHTML("afterend", `<input id="fx-newproj" class="ctl" style="margin-top:6px" placeholder="${esc(FX("newProjectPh", "Name the new project, then press Enter"))}" aria-label="${esc(FX("newProjectAria", "New project name"))}">`); inp = $1("#drawer #fx-newproj"); }
    inp.focus();
  }, true);
  document.addEventListener("keydown", e => {
    const inp = e.target; if (!inp || inp.id !== "fx-newproj") return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); inp.remove(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault(); e.stopImmediatePropagation();
    const name = inp.value.trim(); const t = S.openId && S.tasks[S.openId]; if (!name || !t) return;
    const prev = t.projectId || null; const p = createProject({ name, areaId: t.areaId || null });
    updateTask(t.id, { projectId: p.id }); inp.remove();
    toast(FX("newProjectMoved", "Created {name} and moved the task there", { name }), () => { updateTask(t.id, { projectId: prev }); if (typeof purgeProject === "function") purgeProject(p.id); });
    if (typeof renderDrawer === "function") renderDrawer();
  }, true);

  /* ======================================================================
     2. Sidebar drops: Today / Tomorrow / Upcoming / Calendar
     ====================================================================== */
  if (typeof STATUS_DROP !== "undefined") Object.assign(STATUS_DROP, { today: "today", tomorrow: "tomorrow", upcoming: "upcoming", calendar: "calendar" });
  function planOn(ts, day, label) {
    const moving = openTasks(ts).filter(t => dateOf(t.planned || "") !== day || t.status === "inbox" || t.status === "someday"); if (!moving.length) return false;
    const before = moving.map(t => [t.id, { planned: t.planned || null, status: t.status, evening: t.evening || null }]);
    moving.forEach(t => { const patch = { planned: day + (t.planned && t.planned.length > 10 ? t.planned.slice(10) : "") }; if (t.status === "inbox" || t.status === "someday") patch.status = "next"; if (t.evening && t.evening !== day) patch.evening = null; updateTask(t.id, patch); });
    toast(FX("plannedOn", "Planned {count} for {when}", { count: moving.length, when: label || fmtDate(day).toLowerCase() }), () => before.forEach(([id, b]) => { if (S.tasks[id]) updateTask(id, b); }));
    if (S.openId && typeof renderDrawer === "function" && S.tasks[S.openId]) renderDrawer();
    scheduleRender(); return true;
  }
  function upcomingPicker(ids) {
    const T = T0(); const sat = (() => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 6) d = addDays(d, 1); return d; })();
    const mon = (() => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 1) d = addDays(d, 1); return d; })();
    openModal(`<form data-form="fx-up-pick" class="stack" data-ids="${esc(ids.join(","))}"><h2>${esc(FX("upPickTitle", "When?"))}</h2><p class="sub">${esc(FX("upPickSub", "Pick the day to plan {count} for. It shows in Upcoming on that day.", { count: ids.length }))}</p>
      <div class="hstack" style="flex-wrap:wrap;gap:6px">${[[addDays(T, 1), FX("tomorrow", "Tomorrow")], [sat, FX("weekend", "This weekend")], [mon, FX("nextWeek", "Next week")]].map(([d, l]) => `<button type="button" class="chip btnchip" data-act="fx-up-quick" data-v="${d}">${esc(l)}</button>`).join("")}</div>
      <label class="lbl">${esc(FX("date", "Date"))}<input class="ctl" type="date" name="d" value="${addDays(T, 1)}" min="${T}" required></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(FX("cancel", "Cancel"))}</button><button class="btn primary">${esc(FX("plan", "Plan"))}</button></div></form>`);
  }
  const pickIds = () => { const f = $1('#modalWrap [data-form="fx-up-pick"]'); return f ? f.dataset.ids.split(",").filter(id => S.tasks[id]) : []; };
  ACT["fx-up-quick"] = el => { const ids = pickIds(); closeModal(); planOn(ids.map(id => S.tasks[id]), el.dataset.v); };
  ACT["form:fx-up-pick"] = f => { const ids = pickIds(); const d = f.d.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; closeModal(); planOn(ids.map(id => S.tasks[id]), d); };
  function calendarHand(ts) {
    const t = openTasks(ts)[0]; if (!t) return false;
    const mode = typeof calMode === "function" ? calMode() : "day";
    const m = mode === "schedule" ? "week" : mode === "month" ? "day" : mode; // a view with a time grid to drop on
    S.ui.calHand = { id: t.id, start: t.start || null }; S.ui.calPanelClosed = false;
    go(`calendar-${m}-${T0()}`);
    return true;
  }
  const dropPrev = window.dropOnStatus;
  window.dropOnStatus = (ts, route) => {
    if (route === "today") return planOn(ts, T0(), FX("today", "today"));
    if (route === "tomorrow") return planOn(ts, addDays(T0(), 1), FX("tomorrowLc", "tomorrow"));
    if (route === "upcoming") { const ids = openTasks(ts).map(t => t.id); if (!ids.length) return false; upcomingPicker(ids); return true; }
    if (route === "calendar") return calendarHand(ts);
    return dropPrev ? dropPrev(ts, route) : false;
  };
  AFTER.push(m => {
    if (!m || m.kind !== "calendar" || !S.ui.calHand) return;
    const h = S.ui.calHand; const t = S.tasks[h.id];
    if (!t || isDoneStatus(t) || t.deletedAt || (t.start || null) !== h.start) { S.ui.calHand = null; return; } // scheduled (or gone): hand is empty
    const root = $1("#viewBody .tcal"); if (!root || root.querySelector(".fx-hand")) return;
    root.insertAdjacentHTML("afterbegin", `<div class="callout fx-hand" role="status"><span class="fx-hand-t" draggable="true" data-cal-plan="${esc(t.id)}" title="${esc(FX("handDrag", "Drag onto a time"))}">${ic("cal")}<b>${esc(t.title || FX("untitled", "Untitled"))}</b></span><span class="muted">${esc(FX("handSub", "In hand: drag it onto a time or click a time slot."))}</span><span class="sp"></span><button type="button" class="btn sm" data-act="fx-hand-slot">${esc(FX("handSlot", "Next free slot"))}</button><button type="button" class="btn sm" data-act="fx-hand-drop">${esc(FX("handDrop", "Put down"))}</button></div>`);
  });
  ACT["fx-hand-slot"] = () => { const h = S.ui.calHand; if (!h) return; S.ui.calHand = null; if (typeof calScheduleTask === "function") calScheduleTask(h.id, typeof calDay === "function" ? calDay() : T0()); scheduleRender(); };
  ACT["fx-hand-drop"] = () => { S.ui.calHand = null; scheduleRender(); };
  document.addEventListener("click", e => {
    const h = S.ui.calHand; if (!h || !e.target.closest) return;
    const col = e.target.closest("#viewBody [data-cal-col]"); if (!col || e.target.closest("[data-cal-block], button, a, input")) return;
    e.preventDefault(); e.stopPropagation();
    const t = S.tasks[h.id]; if (!t || typeof calMoveBlock !== "function") return;
    const prev = { start: t.start || null, relStart: t.relStart || null }; S.ui.calHand = null;
    calMoveBlock(h.id, col.dataset.calCol, typeof calMinAt === "function" ? calMinAt(col, e.clientY) : 9 * 60);
    toast(FX("handPlaced", "Scheduled “{title}”", { title: (t.title || "").slice(0, 40) }), () => updateTask(h.id, prev));
  }, true);

  /* ======================================================================
     3. Reflection card (weekly review): preview, styles, 140 characters, no task counts
     ====================================================================== */
  const CARD_STYLES = [["reflection", () => FX("cardReflection", "Reflection")], ["minimal", () => FX("cardMinimal", "Minimal")], ["ripple", () => FX("cardRipple", "Ripple")]];
  const cardStyle = () => { const s = typeof lpGet === "function" ? lpGet("cardStyle", "reflection") : "reflection"; return CARD_STYLES.some(x => x[0] === s) ? s : "reflection"; };
  const noteNow = () => String((($1("#flReflect") || {}).value || "")).trim().slice(0, 140);
  function drawCard(style, note, size = 1080) {
    const c = document.createElement("canvas"); c.width = size; c.height = size; const g = c.getContext("2d"); if (!g) return null;
    const k = size / 1080; const css = getComputedStyle(document.documentElement); const v = (n, d) => (css.getPropertyValue(n) || d).trim() || d;
    const fg = v("--fg", "#17201B"), muted = v("--muted", "#5B6860"), accent = v("--accent", "#2C6A55"), surface = v("--surface", "#ffffff"), soft = v("--accent-soft", "#E3EFE9");
    const text = note || FX("cardNoNote", "No reflection note this week.");
    const wrap = (font, maxW, x, y0, lh, center) => {
      g.font = font; const words = text.split(/\s+/); const lines = []; let line = "";
      for (const w of words) { const test = line ? line + " " + w : w; if (g.measureText(test).width > maxW * k && line) { lines.push(line); line = w; } else line = test; }
      if (line) lines.push(line);
      const start = center ? y0 - (lines.length - 1) * lh / 2 : y0;
      lines.slice(0, 8).forEach((l, i) => { if (center) { g.textAlign = "center"; g.fillText(l, x * k, (start + i * lh) * k); g.textAlign = "left"; } else g.fillText(l, x * k, (start + i * lh) * k); });
    };
    const week = FX("cardWeek", "Weekly review · {date}", { date: fmtDate(T0()) });
    if (style === "minimal") {
      g.fillStyle = surface; g.fillRect(0, 0, size, size);
      g.fillStyle = fg; wrap(`400 ${Math.round(50 * k)}px Georgia, serif`, 860, 540, 520, 70, true);
      g.fillStyle = muted; g.font = `400 ${Math.round(26 * k)}px system-ui, sans-serif`; g.textAlign = "center"; g.fillText(week, 540 * k, 990 * k); g.textAlign = "left";
    } else if (style === "ripple") {
      g.fillStyle = soft; g.fillRect(0, 0, size, size);
      g.strokeStyle = accent; for (let i = 1; i <= 9; i++) { g.globalAlpha = 0.5 - i * 0.045; g.lineWidth = 6 * k; g.beginPath(); g.arc(980 * k, 980 * k, i * 110 * k, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = fg; g.font = `700 ${Math.round(56 * k)}px system-ui, sans-serif`; g.fillText(FX("cardTitle", "My week"), 80 * k, 170 * k);
      wrap(`400 ${Math.round(44 * k)}px system-ui, sans-serif`, 860, 80, 330, 62, false);
      g.fillStyle = muted; g.font = `500 ${Math.round(26 * k)}px system-ui, sans-serif`; g.fillText(week, 80 * k, 1010 * k);
    } else {
      g.fillStyle = surface; g.fillRect(0, 0, size, size); g.fillStyle = accent; g.fillRect(0, 0, size, 18 * k);
      g.fillStyle = fg; g.font = `700 ${Math.round(64 * k)}px system-ui, sans-serif`; g.fillText(FX("cardTitle", "My week"), 80 * k, 160 * k);
      g.font = `400 ${Math.round(30 * k)}px system-ui, sans-serif`; g.fillStyle = muted; g.fillText(week, 80 * k, 215 * k);
      g.fillStyle = accent; g.font = `700 ${Math.round(150 * k)}px Georgia, serif`; g.fillText("“", 70 * k, 420 * k);
      g.fillStyle = fg; wrap(`400 ${Math.round(46 * k)}px system-ui, sans-serif`, 900, 80, 470, 64, false);
      g.font = `500 ${Math.round(28 * k)}px system-ui, sans-serif`; g.fillStyle = muted; g.fillText("Trellis", 80 * k, 1030 * k);
    }
    return c;
  }
  function cardPanelHTML() {
    const st = cardStyle(); const n = noteNow().length;
    return `<div class="fx-card" role="group" aria-label="${esc(FX("cardPreviewAria", "Reflection card preview"))}"><div class="fx-card-ctl"><span class="lbl">${esc(FX("cardStyle", "Card style"))}</span><span class="seg" role="radiogroup">${CARD_STYLES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${st === k}" class="${st === k ? "on" : ""}" data-act="fx-card-style" data-v="${k}">${esc(l())}</button>`).join("")}</span><span class="muted fx-card-n">${n}/140</span></div><img class="fx-card-img" alt="${esc(FX("cardPreviewAlt", "Preview of your reflection card"))}"></div>`;
  }
  function paintPreview(root) {
    const box = (root || document).querySelector(".fx-card"); if (!box) return;
    const c = drawCard(cardStyle(), noteNow(), 360); const img = box.querySelector(".fx-card-img"); if (c && img) img.src = c.toDataURL("image/png");
    const n = box.querySelector(".fx-card-n"); if (n) n.textContent = noteNow().length + "/140";
  }
  function ensureCardPanel(scope) {
    const r = $1(scope + " #flReflect"); if (!r) return;
    r.setAttribute("maxlength", "140");
    if (!$1(scope + " .fx-card")) { const anchor = $1(scope + " .mg-share") || r; anchor.insertAdjacentHTML("afterend", cardPanelHTML()); paintPreview($1(scope)); }
  }
  AFTER.push(() => ensureCardPanel("#viewBody"));
  const mwObs = new MutationObserver(() => ensureCardPanel("#modalWrap"));
  if ($1("#modalWrap")) mwObs.observe($1("#modalWrap"), { childList: true, subtree: true });
  let cardT = null;
  document.addEventListener("input", e => { if (e.target && e.target.id === "flReflect") { clearTimeout(cardT); cardT = setTimeout(() => paintPreview(e.target.closest("#viewBody, #modalWrap") || document), 120); } });
  ACT["fx-card-style"] = el => { if (typeof lpSet === "function") lpSet("cardStyle", el.dataset.v); const box = el.closest(".fx-card"); if (box) box.querySelectorAll("[data-act='fx-card-style']").forEach(b => { const on = b.dataset.v === el.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); paintPreview(el.closest("#viewBody, #modalWrap") || document); };
  window.reflectionCard = (style, note) => { const c = drawCard(style || cardStyle(), note != null ? String(note).slice(0, 140) : noteNow()); return c ? new Promise(res => c.toBlob(b => res(b), "image/png")) : null; };
  ACT["rv-share-card"] = async () => {
    const blob = await window.reflectionCard(); if (!blob) { toast(FX("cardFail", "Couldn't draw the card in this browser.")); return; }
    const file = new File([blob], `reflection-${T0()}.png`, { type: "image/png" });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: FX("cardShareTitle", "My weekly reflection") }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) { try { await CAP.downloads.save(file); toast(FX("cardSaved", "Reflection card saved")); return; } catch (e) {} }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast(FX("cardSaved", "Reflection card saved"));
  };

  /* ======================================================================
     4. Settings → Appearance: Sidebar lists (which smart lists sit in the open Smart lists group)
     ====================================================================== */
  window.smartNavSettingsHTML = cat => {
    if (typeof SMART_NAV_ALL === "undefined") return "";
    const on = smartNavKeys(); const keys = SMART_NAV_ALL.filter(k => cat.items[k]);
    return `<h3 class="fl-h" style="margin-top:14px">${esc(FX("smartTitle", "Sidebar lists"))}</h3><p class="muted" style="margin:0;font-size:12px">${esc(FX("smartSub", "Lists ticked here sit in the open Smart lists group. The others stay in Extras."))}</p><div class="st-check">${keys.map(k => `<label class="switch"><input type="checkbox" data-act-change="fx-smart-nav" data-v="${esc(k)}" ${on.includes(k) ? "checked" : ""}><span>${esc(cat.items[k].label)}</span></label>`).join("")}</div>`;
  };
  ACT["fx-smart-nav"] = el => { const k = el.dataset.v; const cur = smartNavKeys().filter(x => x !== k); if (el.checked) cur.push(k); lpSet("smartNav", cur); renderSide(); };

  /* ======================================================================
     5. URL scheme: update / show / json (+ Things parameters on add)
     ====================================================================== */
  const LISTS = { inbox: "inbox", today: "today", tomorrow: "tomorrow", upcoming: "upcoming", anytime: "anytime", someday: "someday", logbook: "history", history: "history", trash: "trash", next: "next", waiting: "waiting", reference: "reference", focus: "focus", calendar: "calendar", projects: "projects", "my day": "myday", myday: "myday", important: "important", all: "all", planned: "planned", forecast: "forecast", review: "review-home" };
  const truthy = v => v === true || /^(1|true|yes)$/i.test(String(v || ""));
  const listArr = v => (Array.isArray(v) ? v : String(v || "").split(",")).map(x => String(x).trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean);
  const findProject = (id, name) => (id && S.projects[id] && !S.projects[id].deletedAt ? S.projects[id] : null) || (name ? activeProjects().find(p => p.name.toLowerCase() === String(name).trim().toLowerCase()) : null);
  const findArea = (id, name) => visibleAreas().find(a => a.id === id || (name && a.name.toLowerCase() === String(name).trim().toLowerCase())) || null;
  /** Things `when` → patch fields. today | tomorrow | evening | anytime | someday | YYYY-MM-DD[@HH:MM] | empty (clear). */
  function whenPatch(w, t) {
    const s = String(w == null ? "" : w).trim().toLowerCase(); const T = T0(); const p = {};
    const [d0, tm] = s.split("@");
    let day = null;
    if (d0 === "today") day = T; else if (d0 === "tomorrow") day = addDays(T, 1); else if (d0 === "evening" || d0 === "tonight") { day = T; p.evening = T; }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(d0)) day = d0;
    else if (d0 === "anytime") { p.planned = null; p.evening = null; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next"; return p; }
    else if (d0 === "someday") { p.planned = null; p.evening = null; p.status = "someday"; return p; }
    else if (d0 === "") { p.planned = null; p.evening = null; return p; }
    else return null;
    p.planned = day; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next";
    if (tm && /^\d{1,2}:\d{2}$/.test(tm)) p.reminders = ((t && t.reminders) || []).concat([{ id: newId(), type: "abs", at: `${day}T${tm.padStart(5, "0")}` }]);
    return p;
  }
  function steps(items) { return listArr0(items).map(x => ({ id: newId(), text: x, done: false })); }
  function listArr0(v) { return (Array.isArray(v) ? v : String(v || "").split(/\r?\n/)).map(x => (x && typeof x === "object" ? (x.attributes || x).title : x)).map(x => String(x || "").trim()).filter(Boolean); }
  function sectionIn(p, name, make) {
    if (!p || !name) return null; const n = String(name).trim(); let s = (p.sections || []).find(x => x.title.toLowerCase() === n.toLowerCase());
    if (!s && make) { s = { id: newId(), title: n }; p.sections = (p.sections || []).concat([s]); saveProject(p); }
    return s ? s.id : null;
  }
  /** Fields from Things-style attributes / query params (shared by add, update and json). */
  function fieldsFrom(a, t) {
    const f = {};
    if (a.title != null) f.title = String(a.title).slice(0, 2000);
    if (a.notes != null) f.notes = String(a.notes);
    if (a["prepend-notes"] != null) f.notes = String(a["prepend-notes"]) + ((t && t.notes) ? "\n" + t.notes : "");
    if (a["append-notes"] != null) f.notes = ((t && t.notes) ? t.notes + "\n" : "") + String(a["append-notes"]);
    if (a.when != null) { const w = whenPatch(a.when, t); if (w) Object.assign(f, w); }
    if (a.deadline != null) f.due = /^\d{4}-\d{2}-\d{2}/.test(String(a.deadline)) ? String(a.deadline).slice(0, 10) : a.deadline === "" ? null : f.due;
    if (a.tags != null) f.tags = listArr(a.tags);
    if (a["add-tags"] != null) f.tags = [...new Set([...((t && t.tags) || []), ...listArr(a["add-tags"])])];
    const items = a["checklist-items"]; if (items != null) f.steps = steps(items);
    if (a["prepend-checklist-items"] != null) f.steps = steps(a["prepend-checklist-items"]).concat((t && t.steps) || []);
    if (a["append-checklist-items"] != null) f.steps = ((t && t.steps) || []).concat(steps(a["append-checklist-items"]));
    const p = findProject(a["list-id"], a.list); if (p) { f.projectId = p.id; if (!t || t.status === "inbox") f.status = f.status || "next"; }
    else if (a.list != null && /^inbox$/i.test(a.list)) { f.projectId = null; f.status = "inbox"; }
    const area = !p && findArea(a["area-id"] || a["list-id"], a.area || a.list); if (area) f.areaId = area.id;
    const pj = p || (t && S.projects[t.projectId]); if (a.heading != null && pj) f.sectionId = sectionIn(pj, a.heading, false);
    return f;
  }
  const tokenOk = tok => !!(S.settings.urlToken && tok && String(tok) === S.settings.urlToken);
  function denyToken() { toast(FX("urlNeedsToken", "This link changes existing items, so it needs your URL token. Find it in Settings → Integrations → URL scheme.")); return false; }
  function finishTask(t, a) {
    if (a.completed != null || a.canceled != null) {
      if (truthy(a.canceled)) { if (!t.cancelled && typeof cancelTask === "function") cancelTask(t.id); }
      else if (truthy(a.completed)) { if (!isDoneStatus(t)) completeTask(t.id); }
      else if (a.completed != null && isDoneStatus(t)) reopenTask(t.id);
    }
  }
  function urlAdd(a, reveal) {
    const title = [a.title || a.text || "", a.url || ""].filter(Boolean).join(" ").trim(); if (!title) return null;
    const titles = a.titles ? String(a.titles).split(/\r?\n/).map(x => x.trim()).filter(Boolean) : [title];
    let last = null;
    titles.forEach(tt => {
      const f = fieldsFrom(Object.assign({}, a, { title: tt }), null); if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, a); last = t;
    });
    if (last) { toast(FX("urlAdded", "Added “{title}”", { title: last.title.slice(0, 40) })); if (truthy(reveal) && typeof openDrawer === "function") openDrawer(last.id); }
    return last;
  }
  function urlUpdate(a) {
    if (!tokenOk(a["auth-token"])) return denyToken();
    const t = S.tasks[a.id]; const p = !t && S.projects[a.id];
    if (p) { // project update
      const pf = {}; if (a.title != null) pf.name = String(a.title); if (a.notes != null) pf.notes = String(a.notes); if (a.deadline != null) pf.due = a.deadline || null;
      if (a.when != null) { const w = whenPatch(a.when, null); if (w) { if ("planned" in w) pf.start = w.planned; if (w.status === "someday") pf.status = "someday"; } }
      Object.assign(p, pf); saveProject(p); if (truthy(a.completed) && typeof completeProject === "function") completeProject(p.id);
      toast(FX("urlUpdated", "Updated “{title}”", { title: p.name.slice(0, 40) })); scheduleRender(); return true;
    }
    if (!t || t.deletedAt) { toast(FX("urlNotFound", "No to-do or project with that id.")); return false; }
    const f = fieldsFrom(a, t);
    if (Object.keys(f).length) updateTask(t.id, f);
    finishTask(S.tasks[t.id], a);
    toast(FX("urlUpdated", "Updated “{title}”", { title: (S.tasks[t.id].title || "").slice(0, 40) }));
    if (truthy(a.reveal) && typeof openDrawer === "function") openDrawer(t.id);
    scheduleRender(); return true;
  }
  function urlShow(a) {
    const id = String(a.id || "").trim(); const q = String(a.query || "").trim().toLowerCase();
    if (id && S.tasks[id] && !S.tasks[id].deletedAt) { const t = S.tasks[id]; if (t.projectId && S.projects[t.projectId]) go("project-" + t.projectId); if (typeof openDrawer === "function") openDrawer(id); return true; }
    if (id && S.projects[id] && !S.projects[id].deletedAt) { go("project-" + id); return true; }
    const key = (id || q).toLowerCase();
    if (LISTS[key]) { go(LISTS[key]); return true; }
    const p = findProject(null, key) || activeProjects().find(x => x.name.toLowerCase().includes(key)); if (key && p) { go("project-" + p.id); return true; }
    const ar = findArea(id, key); if (ar) { S.ui.areaFilter = { [ar.id]: "in" }; go("next"); return true; }
    const tg = key.replace(/^#/, ""); if (tg && (typeof allTags === "function" ? allTags() : []).includes(tg)) { S.search = ""; go("contexts"); return true; }
    toast(FX("urlShowMissing", "Couldn't find “{name}” to show.", { name: id || q })); return false;
  }
  function urlJson(a) {
    let data; try { data = JSON.parse(a.data || "[]"); } catch (e) { toast(FX("urlJsonBad", "The link's JSON couldn't be read.")); return false; }
    if (!Array.isArray(data)) data = [data];
    if (data.some(x => x && x.operation === "update") && !tokenOk(a["auth-token"])) return denyToken();
    let made = 0, changed = 0, firstId = null;
    const todo = (x, ctx) => {
      const at = Object.assign({}, x.attributes || {});
      if (x.operation === "update") { const t = S.tasks[x.id]; if (!t) return; const f = fieldsFrom(at, t); if (Object.keys(f).length) updateTask(t.id, f); finishTask(S.tasks[t.id], at); changed++; return; }
      const f = fieldsFrom(at, null); if (!f.title) return;
      if (ctx) { f.projectId = ctx.project.id; if (ctx.section) f.sectionId = ctx.section; f.status = f.status === "someday" ? "someday" : "next"; f.order = ctx.order++; }
      if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, at); made++; if (!firstId) firstId = t.id;
    };
    data.forEach(x => {
      if (!x || typeof x !== "object") return;
      if (x.type === "project") {
        const at = x.attributes || {};
        if (x.operation === "update") { const p = S.projects[x.id]; if (!p) return; if (at.title != null) p.name = String(at.title); if (at.notes != null) p.notes = String(at.notes); if (at.deadline != null) p.due = at.deadline || null; saveProject(p); changed++; return; }
        if (!at.title) return;
        const area = findArea(at["area-id"], at.area);
        const p = createProject({ name: String(at.title).slice(0, 300), notes: at.notes || "", areaId: area ? area.id : null });
        if (at.deadline) p.due = String(at.deadline).slice(0, 10);
        if (at.when) { const w = whenPatch(at.when, null); if (w && w.planned) p.start = w.planned; if (w && w.status === "someday") p.status = "someday"; }
        if (at.tags) p.tags = listArr(at.tags);
        saveProject(p); made++;
        const ctx = { project: p, section: null, order: 0 };
        (at.items || []).forEach(it => { if (!it) return; if (it.type === "heading") { ctx.section = sectionIn(p, (it.attributes || {}).title, true); } else todo(it, ctx); });
      } else if (x.type === "to-do" || !x.type) todo(x, null);
    });
    toast(FX("urlJsonDone", "Added {made} and updated {changed} from the link", { made, changed }));
    if (truthy(a.reveal) && firstId && typeof openDrawer === "function") openDrawer(firstId);
    scheduleRender(); return true;
  }
  const THINGS_ADD = ["when", "deadline", "tags", "checklist-items", "list", "list-id", "heading", "completed", "canceled", "titles", "reveal", "area", "area-id"];
  /** Called by js/platform/platform.js handleDeepLink (and ?link= on the web). Returns true when it handled the action. */
  window.trellisUrlAction = (action, params) => {
    const a = params || {};
    try {
      if (action === "add") { if (!THINGS_ADD.some(k => a[k] != null)) return false; urlAdd(a, a.reveal); return true; }
      if (action === "update") return urlUpdate(a);
      if (action === "show" || action === "search") return urlShow(a);
      if (action === "json") return urlJson(a);
      if (action === "add-project") return urlJson({ data: JSON.stringify([{ type: "project", attributes: { title: a.title, notes: a.notes, when: a.when, deadline: a.deadline, tags: a.tags, area: a.area, "area-id": a["area-id"], items: listArr0(a["to-dos"]).map(x => ({ type: "to-do", attributes: { title: x } })) } }]), reveal: a.reveal });
    } catch (e) { toast(FX("urlFailed", "That link couldn't be run: {msg}", { msg: e.message })); return true; }
    return false;
  };
  function parseLink(raw) {
    const m = String(raw || "").trim().match(/^(?:web\+)?trellis:(?:\/\/)?([a-z-]*)\/?(?:\?(.*))?$/i); if (!m) return null;
    const params = {}; new URLSearchParams(m[2] || "").forEach((v, k) => { params[k] = v; });
    return { action: (m[1] || "add").toLowerCase(), params };
  }
  /** Web page (no js/platform/platform.js): index.html?link=trellis%3A%2F%2Fupdate%3F… runs the link once the data is loaded. */
  window.trellisOpenLink = raw => {
    const d = parseLink(raw); if (!d) return false;
    if (window.trellisUrlAction(d.action, d.params)) return true;
    if (d.action === "add") { const tx = [d.params.text || d.params.title || "", d.params.url || ""].filter(Boolean).join(" ").trim(); if (tx) quickAdd(tx, Object.assign({ status: "inbox" }, d.params.notes ? { notes: d.params.notes } : {})); return !!tx; }
    if (d.action === "open" && d.params.id && S.tasks[d.params.id]) { openDrawer(d.params.id); return true; }
    if ((d.action === "go" || d.action === "view") && d.params.route) { go(d.params.route); return true; }
    return false;
  };
  if (typeof TrellisPlatform === "undefined" && !window.TRELLIS_PLATFORM) {
    let q = null; try { q = new URLSearchParams(location.search).get("link"); } catch (e) {}
    if (q) {
      const run = () => { if (!(typeof S !== "undefined" && S.ready)) return setTimeout(run, 100); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} window.trellisOpenLink(q); };
      setTimeout(run, 0);
    }
  }
  SETTINGS_SECTIONS.push({ id: "fx-url", title: () => FX("urlTitle", "URL scheme"), html: () => {
    const tok = S.settings.urlToken || "";
    return `<p class="muted" style="margin:0 0 8px;font-size:12px">${esc(FX("urlSub", "Links such as trellis://add, trellis://show?id=today and trellis://json?data=[…] work like Things' URL scheme. Links that change existing items (update, or json with \"operation\":\"update\") must carry auth-token=<your token>."))}</p>
      ${tok ? `<label class="lbl">${esc(FX("urlToken", "URL token"))}<input class="ctl mono" readonly value="${esc(tok)}" id="fx-url-token" onfocus="this.select()"></label><div class="hstack" style="gap:6px;margin-top:6px"><button type="button" class="btn sm" data-act="fx-url-copy">${esc(FX("urlCopy", "Copy token"))}</button><button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlNew", "New token"))}</button><button type="button" class="btn sm danger" data-act="fx-url-off">${esc(FX("urlOff", "Turn off updates"))}</button></div>`
        : `<button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlEnable", "Allow links to change items (create a token)"))}</button>`}`;
  } });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") SETTINGS_CATEGORY_OF["fx-url"] = "integrations";
  const reSettings = () => { if (typeof refreshSettingsPage === "function") refreshSettingsPage(); else scheduleRender(); };
  ACT["fx-url-new"] = () => { const a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((x, i) => { a[i] = Math.random() * 256; }); S.settings.urlToken = [...a].map(x => x.toString(16).padStart(2, "0")).join(""); saveSettings(); reSettings(); toast(FX("urlTokenMade", "New URL token created")); };
  ACT["fx-url-off"] = () => { S.settings.urlToken = null; saveSettings(); reSettings(); toast(FX("urlTokenOff", "Links can no longer change items")); };
  ACT["fx-url-copy"] = () => { const v = S.settings.urlToken || ""; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => toast(FX("urlCopied", "Token copied")), () => toast(v)); };

  /* ======================================================================
     6. Upcoming: drop an undated task on a day → planned for that day
     ====================================================================== */
  document.addEventListener("drop", e => {
    const g = e.target.closest && e.target.closest("#viewBody .group[data-tt-day]"); if (!g) return;
    let id = ""; try { id = e.dataTransfer.getData("application/x-trellis-task") || e.dataTransfer.getData("text/plain"); } catch (err) {}
    const t = S.tasks[id]; if (!t || t.due || t.planned) return; // dated tasks: ui-todo-tt.js moves them (time kept)
    e.preventDefault(); e.stopImmediatePropagation(); g.classList.remove("tt-over");
    planOn([t], g.dataset.ttDay);
  }, true);

  /* ======================================================================
     7. Task menu: Add task above / below (Todoist)
     ====================================================================== */
  if (typeof taskMenuExtrasHTML === "function") {
    const tm0 = taskMenuExtrasHTML;
    taskMenuExtrasHTML = function (one, mb) { // eslint-disable-line no-global-assign
      let h = tm0.apply(this, arguments) || "";
      if (one && !one.deletedAt && $1(`#viewBody .row[data-id="${CSS.escape(one.id)}"]`)) h += mb("fx-add-above", esc(FX("addAbove", "Add task above")), "plus") + mb("fx-add-below", esc(FX("addBelow", "Add task below")), "plus");
      return h;
    };
  }
  if (typeof runTaskMenuExtra === "function") {
    const rm0 = runTaskMenuExtra;
    runTaskMenuExtra = function (cm, v, ids) { // eslint-disable-line no-global-assign
      if (cm === "fx-add-above" || cm === "fx-add-below") { setTimeout(() => inlineAdd(ids[0], cm === "fx-add-above" ? "above" : "below"), 0); return true; }
      return rm0.apply(this, arguments);
    };
  }
  function inlineAdd(refId, where) {
    const ref = S.tasks[refId]; const row = ref && $1(`#viewBody .row[data-id="${CSS.escape(refId)}"]`); if (!row) return;
    $all("#viewBody .fx-ins").forEach(x => x.remove());
    row.insertAdjacentHTML(where === "above" ? "beforebegin" : "afterend", `<form class="fx-ins inline-add" data-form="fx-ins" data-ref="${esc(refId)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(where === "above" ? FX("addAbovePh", "New task above “{title}”", { title: (ref.title || "").slice(0, 40) }) : FX("addBelowPh", "New task below “{title}”", { title: (ref.title || "").slice(0, 40) }))}" aria-label="${esc(where === "above" ? FX("addAbove", "Add task above") : FX("addBelow", "Add task below"))}"></form>`);
    const inp = $1("#viewBody .fx-ins input"); if (inp) inp.focus();
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && e.target && e.target.closest && e.target.closest(".fx-ins")) { e.preventDefault(); e.stopImmediatePropagation(); e.target.closest(".fx-ins").remove(); scheduleRender(); } }, true);
  ACT["form:fx-ins"] = f => {
    const ref = S.tasks[f.dataset.ref]; const text = f.title.value.trim(); const where = f.dataset.where; if (!ref || !text) return;
    const defaults = { status: ref.status === "done" || ref.status === "archived" ? "next" : ref.status, projectId: ref.projectId || null, sectionId: ref.sectionId || null, areaId: ref.areaId || null };
    if (ref.planned) defaults.planned = ref.planned; if (ref.myDay) defaults.myDay = ref.myDay;
    const t = quickAdd(text, defaults); const nt = Array.isArray(t) ? t[0] : t; if (!nt || !S.tasks[nt.id]) { f.remove(); return; }
    // place it next to the reference in the shared manual order (project / section siblings)
    const sib = Object.values(S.tasks).filter(x => !x.deletedAt && x.id !== nt.id && (x.projectId || null) === (ref.projectId || null) && (x.sectionId || null) === (ref.sectionId || null) && (ref.projectId || x.status === ref.status))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
    const i = sib.findIndex(x => x.id === ref.id); sib.splice(where === "above" ? i : i + 1, 0, S.tasks[nt.id]);
    sib.forEach((x, k) => { if (x.order !== k) { x.order = k; saveTask(x); } });
    f.remove(); scheduleRender();
  };

  /* ======================================================================
     8. Heading actions: Archive heading, Convert to project (Things)
     ====================================================================== */
  const projOf = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m && S.projects[m[1]]; };
  AFTER.push(m => {
    const p = projOf(); if (!p || p.status === "archived") return;
    $all("#viewBody .pj-sectools").forEach(tools => {
      const rn = tools.querySelector('[data-act="pj-sec-rename"]'); if (!rn || tools.querySelector('[data-act="pj-sec-archive"]')) return;
      const sid = rn.dataset.v; const sec = (p.sections || []).find(s => s.id === sid); if (!sec) return;
      rn.insertAdjacentHTML("afterend", `<button class="icon-btn sm" data-act="pj-sec-archive" data-v="${esc(sid)}" aria-label="${esc(FX("secArchiveAria", "Archive heading {name}", { name: sec.title }))}" title="${esc(FX("secArchive", "Archive heading"))}">${ic("archive")}</button><button class="icon-btn sm" data-act="pj-sec-to-proj" data-v="${esc(sid)}" aria-label="${esc(FX("secToProjAria", "Convert heading {name} to a project", { name: sec.title }))}" title="${esc(FX("secToProj", "Convert to project"))}">${ic("folder")}</button>`);
    });
  });
  const secTasks = (p, sid) => Object.values(S.tasks).filter(t => t.projectId === p.id && t.sectionId === sid && !t.deletedAt);
  ACT["pj-sec-archive"] = el => {
    const p = projOf(); const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    const ts = secTasks(p, sec.id); const open = ts.filter(t => !isDoneStatus(t));
    openModal(`<h2>${esc(FX("secArchiveTitle", "Archive “{name}”", { name: sec.title }))}</h2><p class="sub">${esc(open.length ? FX("secArchiveOpen", "{open} of its {count} to-dos are still open. Archiving marks them complete, then moves the heading and its to-dos to the Logbook (History).", { open: open.length, count: ts.length }) : FX("secArchiveSub", "The heading and its {count} completed to-dos move to the Logbook (History).", { count: ts.length }))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(FX("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="fx-sec-archive-go" data-p="${esc(p.id)}" data-v="${esc(sec.id)}">${esc(open.length ? FX("secArchiveGoOpen", "Complete and archive") : FX("secArchiveGo", "Archive heading"))}</button></div>`);
  };
  ACT["fx-sec-archive-go"] = el => {
    const p = S.projects[el.dataset.p]; const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return closeModal();
    const before = { p: clone(p), ts: secTasks(p, sec.id).map(t => clone(t)) }; const ids0 = new Set(Object.keys(S.tasks));
    secTasks(p, sec.id).forEach(t => { if (!isDoneStatus(t)) completeTask(t.id); });
    secTasks(p, sec.id).forEach(t => { if (S.tasks[t.id].status !== "archived") archiveTask(t.id); });
    const made = Object.keys(S.tasks).filter(id => !ids0.has(id)); // repeating successors stay open, out of the archived heading
    made.forEach(id => { const n = S.tasks[id]; if (n && n.sectionId === sec.id) { n.sectionId = null; saveTask(n); } });
    p.sections = (p.sections || []).filter(s => s.id !== sec.id); p.archivedSections = (p.archivedSections || []).concat([Object.assign({}, sec, { archivedAt: Date.now() })]); saveProject(p);
    closeModal();
    toast(FX("secArchived", "Archived “{name}”", { name: sec.title }), () => { made.forEach(id => purgeTask(id)); Store.place("projects", before.p); saveProject(before.p); before.ts.forEach(b => { Store.place("tasks", b); saveTask(b); if (typeof remindersChanged === "function") remindersChanged(b); }); scheduleRender(); });
    scheduleRender();
  };
  ACT["pj-sec-to-proj"] = el => {
    const p = projOf(); const sec = p && (p.sections || []).find(s => s.id === el.dataset.v); if (!sec) return;
    const before = { p: clone(p), ts: secTasks(p, sec.id).map(t => clone(t)) };
    const np = createProject({ name: sec.title || FX("untitled", "Untitled"), areaId: p.areaId || null, notes: sec.notes || "" });
    secTasks(p, sec.id).forEach(t => { const x = S.tasks[t.id]; x.projectId = np.id; x.sectionId = null; x.buckets = {}; if (typeof placeInBuckets === "function") placeInBuckets(x, "new"); saveTask(x); });
    p.sections = (p.sections || []).filter(s => s.id !== sec.id); saveProject(p);
    toast(FX("secToProjDone", "“{name}” is now a project with {count} to-dos", { name: np.name, count: before.ts.length }), () => { Store.place("projects", before.p); saveProject(before.p); before.ts.forEach(b => { Store.place("tasks", b); saveTask(b); }); if (typeof purgeProject === "function") purgeProject(np.id); scheduleRender(); });
    scheduleRender();
  };

  /* ======================================================================
     9. Quick Move picker (Things Shift+Cmd+M): M, or Alt+Shift+M in the Things preset
     ====================================================================== */
  const QM = { ids: [], sel: 0, items: [] };
  function qmTargets() {
    if (S.sel && S.sel.size) return [...S.sel].filter(id => S.tasks[id]);
    const t = typeof kbTask === "function" ? kbTask() : (S.openId && S.tasks[S.openId]); return t ? [t.id] : [];
  }
  function qmAll() {
    const out = [
      { k: "list:inbox", label: STATUS.inbox || "Inbox", icon: "inbox" }, { k: "list:today", label: FX("qmToday", "Today"), icon: "today" },
      { k: "list:next", label: STATUS.next || "Next", icon: "next" }, { k: "list:waiting", label: STATUS.waiting || "Waiting", icon: "wait" },
      { k: "list:someday", label: STATUS.someday || "Someday", icon: "someday" }, { k: "list:reference", label: STATUS.reference || "Reference", icon: "ref" },
    ];
    const ps = activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name));
    ps.forEach(p => out.push({ k: "proj:" + p.id, label: p.name, icon: "folder" }));
    ps.forEach(p => (p.sections || []).forEach(s => out.push({ k: "sec:" + p.id + ":" + s.id, label: p.name + " › " + s.title, icon: "list" })));
    return out;
  }
  function qmFilter(q) {
    const s = String(q || "").trim().toLowerCase(); const all = qmAll(); if (!s) return all;
    const score = x => { const l = x.label.toLowerCase(); return l.startsWith(s) ? 0 : l.split(/[\s›/-]+/).some(w => w.startsWith(s)) ? 1 : l.includes(s) ? 2 : 9; };
    return all.map((x, i) => [x, score(x), i]).filter(r => r[1] < 9).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(r => r[0]);
  }
  function qmListHTML() { return QM.items.slice(0, 40).map((x, i) => `<button type="button" class="fx-qm-i ${i === QM.sel ? "on" : ""}" role="option" aria-selected="${i === QM.sel}" data-act="fx-qm-pick" data-v="${esc(x.k)}">${ic(x.icon)}<span>${esc(x.label)}</span></button>`).join("") || `<p class="muted">${esc(FX("qmNone", "No list or project matches."))}</p>`; }
  function quickMove() {
    const ids = qmTargets(); if (!ids.length) { toast(FX("qmNoTask", "Highlight or select a task first, then press M to move it.")); return false; }
    QM.ids = ids; QM.sel = 0; QM.items = qmFilter("");
    openModal(`<h2>${esc(FX("qmTitle", "Move {count} to…", { count: ids.length }))}</h2><input class="ctl fx-qm-q" placeholder="${esc(FX("qmPh", "Type a list or project name"))}" aria-label="${esc(FX("qmAria", "Find a list or project"))}" autocomplete="off"><div class="fx-qm-list" role="listbox">${qmListHTML()}</div><p class="muted" style="font-size:12px;margin:6px 0 0">${esc(FX("qmHint", "↑/↓ to choose, Enter to move, Esc to cancel"))}</p>`);
    return true;
  }
  window.quickMove = quickMove;
  const qmRedraw = () => { const l = $1("#modalWrap .fx-qm-list"); if (l) l.innerHTML = qmListHTML(); const on = $1("#modalWrap .fx-qm-i.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" }); };
  document.addEventListener("input", e => { if (e.target && e.target.classList && e.target.classList.contains("fx-qm-q")) { QM.items = qmFilter(e.target.value); QM.sel = 0; qmRedraw(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || !e.target.classList || !e.target.classList.contains("fx-qm-q")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = Math.min(QM.items.length, 40); if (!n) return; QM.sel = (QM.sel + (e.key === "ArrowDown" ? 1 : -1) + n) % n; qmRedraw(); }
    else if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); const x = QM.items[QM.sel]; if (x) qmApply(x.k); }
  }, true);
  ACT["fx-qm-pick"] = el => qmApply(el.dataset.v);
  function qmApply(k) {
    const ts = QM.ids.map(id => S.tasks[id]).filter(Boolean); if (!ts.length) return closeModal();
    if (ts.length > 1 && globalThis.TW2 && TW2.needsConfirm && TW2.needsConfirm(ts.length)) { const ids = QM.ids.slice(); closeModal(); TW2.confirmBulk(ids.length, () => { QM.ids = ids; qmApply(k); }); return; } // round 3 (bug 2): the bulk gate
    const before = ts.map(t => [t.id, { projectId: t.projectId || null, sectionId: t.sectionId || null, status: t.status, planned: t.planned || null }]);
    const [kind, a, b] = k.split(":"); let where = "";
    ts.forEach(t => {
      if (kind === "list") {
        if (a === "today") { const patch = { planned: T0() }; if (t.status === "inbox" || t.status === "someday") patch.status = "next"; updateTask(t.id, patch); }
        else if (isDoneStatus(t)) { reopenTask(t.id); updateTask(t.id, { status: a }); } else updateTask(t.id, { status: a, ...(a === "inbox" ? { projectId: null, sectionId: null } : {}) });
        where = a === "today" ? FX("qmToday", "Today") : STATUS[a] || a;
      } else {
        const p = S.projects[a]; if (!p) return; const patch = { projectId: p.id, sectionId: kind === "sec" ? b : null }; if (t.status === "inbox") patch.status = "next";
        updateTask(t.id, patch); where = kind === "sec" ? p.name + " › " + ((p.sections || []).find(s => s.id === b) || {}).title : p.name;
      }
    });
    closeModal();
    toast(FX("qmMoved", "Moved {count} to {where}", { count: ts.length, where }), () => before.forEach(([id, bf]) => { if (S.tasks[id]) updateTask(id, bf); }));
    scheduleRender();
  }
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.key !== "m") return;
    const tag = (e.target && e.target.tagName) || ""; if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return;
    if (!$1("#modalWrap").hidden) return;
    if (!qmTargets().length) return;
    e.preventDefault(); quickMove();
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.things) {
    KP.P.things.keys["Alt+Shift+m"] = () => { if (!qmTargets().length) return false; quickMove(); };
    (KP.P.things.help || []).forEach(h => { if (/Alt\+Shift\+M/i.test(h[0])) h[1] = FX("qmHelp", "Quick Move: type a list or project name (Things uses Shift+Cmd+M)"); });
  }

  /* ---------- styles ---------- */
  addStyle(`
    .fx-hand{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px} .fx-hand .sp{flex:1}
    .fx-hand-t{display:inline-flex;align-items:center;gap:6px;cursor:grab;padding:4px 8px;border:1px dashed var(--accent);border-radius:8px;background:var(--accent-soft);max-width:100%}
    .fx-hand-t b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40ch}
    .fx-card{margin-top:10px;display:flex;flex-direction:column;gap:8px;max-width:100%}
    .fx-card-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px} .fx-card-n{font-size:12px;font-family:var(--f-mono)}
    .fx-card-img{width:200px;max-width:100%;aspect-ratio:1;border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);background:var(--surface)}
    .fx-qm-q{width:100%} .fx-qm-list{display:flex;flex-direction:column;gap:2px;max-height:50vh;overflow:auto;margin-top:8px}
    .fx-qm-i{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 10px;border-radius:8px;border:0;background:none;color:var(--fg);font:inherit;cursor:pointer}
    .fx-qm-i:hover,.fx-qm-i.on{background:var(--accent-soft)} .fx-qm-i span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .fx-ins{margin:4px 0} .tl-multi{min-width:130px;height:auto;vertical-align:middle}
    .group.up-day .muted.pad{font-size:12px;padding:6px 10px;border:1px dashed var(--line);border-radius:8px;margin:4px 0}
  `);
  return { drawCard, whenPatch, quickMove, parseLink };
})();
if (typeof module !== "undefined") module.exports = FixesUI;
