/* The add bar under quick add (spv): Alt+1 add an existing task here, Alt+2 note field, Alt+3 add at top / in list
 * order, Alt+4…9 project, plan date, tags, estimate, repeat and deadline pickers; default estimates and notes for new
 * tasks and subtasks. Defines the "spvpages" Lazy group (js/tasks/spv-pages.js).
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T, rankKey, rankOf, viewKey } = spvChecklist._h;
  /* ======================================================================
     Add-bar extras (SP add task bar: Ctrl+1…9 → Alt+1…9 here; browsers keep Ctrl+digits)
     ====================================================================== */
  const QX = () => (S.ui.spvQa = S.ui.spvQa || { fields: {}, note: false, search: false, sel: 0 });
  const addTop = () => !!S.settings.spvAddTop;
  /** The add bar's picked fields as [field, label] chips (project, planned, due, reminder, repeat, priority, labels, assignees…). */
  function qaChips() {
    const f = QX().fields; const out = [];
    if (f.projectId !== undefined) out.push(["projectId", f.projectId && S.projects[f.projectId] ? S.projects[f.projectId].name : T("noProject")]);
    if (f.planned) out.push(["planned", fmtWhen(f.planned)]);
    if (f.due) out.push(["due", "⚑ " + fmtWhen(f.due)]);
    if (f.tags && f.tags.length) out.push(["tags", f.tags.map(x => "#" + x).join(" ")]);
    if (f.estimate) out.push(["estimate", fmtEst(f.estimate)]);
    if (f.recurrence) out.push(["recurrence", typeof Recur !== "undefined" ? Recur.describe(f.recurrence) : "Repeats"]);
    return out;
  }
  const BAR = [["search", "search", "qaSearch"], ["note", "note", "qaNote"], ["top", "sort", null], ["project", "folder", "qaProject"], ["schedule", "cal", "qaSchedule"], ["tags", "tag", "qaTags"], ["estimate", "clock", "qaEstimate"], ["repeat", "repeat", "qaRepeat"], ["deadline", "hourglass", "qaDeadline"]];
  /** The add bar under quick add: its buttons (search, note, top / bottom, the field pickers) with their state, the picked-field chips and the note box. */
  function qaBarHTML() {
    const x = QX(); const chips = qaChips();
    const btns = BAR.map(([k, icon, lab], n) => { const label = k === "top" ? T(addTop() ? "qaTop" : "qaBottom") : T(lab); const on = (k === "search" && x.search) || (k === "note" && x.note) || (k === "top" && addTop()); return `<button type="button" class="icon-btn sm ${on ? "on" : ""}" data-act="spv-qa" data-v="${k}" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${on}"><span class="spv-n">${n + 1}</span>${ic(icon)}</button>`; }).join("");
    return `<div class="spv-qa-btns" role="toolbar" aria-label="${esc(T("qaBar"))}">${btns}</div>${chips.length ? `<div class="spv-qa-chips">${chips.map(([k, l]) => `<span class="chip">${esc(l)}<button type="button" class="spv-x" data-act="spv-qa-x" data-v="${k}" aria-label="${esc(T("qaClear"))}">${ic("x")}</button></span>`).join("")}</div>` : ""}
      ${x.note ? `<textarea id="spvQaNote" class="ctl spv-qa-note" rows="2" placeholder="${esc(T("qaNotePh"))}" aria-label="${esc(T("qaNote"))}">${esc(x.noteText || "")}</textarea>` : ""}
      ${x.search ? `<div class="spv-qa-res" id="spvQaRes" role="listbox" aria-label="${esc(T("qaSearch"))}">${qaSearchHTML()}</div>` : ""}`;
  }
  /** Open tasks whose title contains the quick-add text, best match first (then default order), at most 8; [] for empty text. */
  function qaCandidates() {
    const q = (($("#qa") || {}).value || "").trim().toLowerCase(); if (!q) return [];
    return all().filter(t => isOpen(t) && (t.title || "").toLowerCase().includes(q)).sort((a, b) => (a.title.toLowerCase().indexOf(q) - b.title.toLowerCase().indexOf(q)) || byDefault(a, b)).slice(0, 8);
  }
  /** The search-mode list under quick add: the candidate tasks with the selection marked, or a hint / "no match". */
  function qaSearchHTML() {
    const c = qaCandidates(); const x = QX(); x.sel = Math.max(0, Math.min(c.length - 1, x.sel || 0));
    if (!c.length) return `<p class="muted spv-small">${esc((($("#qa") || {}).value || "").trim() ? T("qaSearchNone") : T("qaSearchPh"))}</p>`;
    return c.map((t, i) => { const p = S.projects[t.projectId]; return `<button type="button" class="spv-res ${i === x.sel ? "on" : ""}" role="option" aria-selected="${i === x.sel}" data-act="spv-qa-pick" data-id="${t.id}"><span>${esc(t.title)}</span><span class="muted spv-small">${esc(p ? p.name : STATUS[t.status] || "")}</span></button>`; }).join("");
  }
  /** Draw (or redraw) the add bar after the quick-add form, keeping the note text and the search list in step. */
  function renderQaBar() {
    const form = $("#qaForm"); if (!form) return;
    let bar = $("#spvQaBar");
    if (!bar) { bar = document.createElement("div"); bar.id = "spvQaBar"; bar.className = "spv-qa-bar"; form.insertAdjacentElement("afterend", bar); }
    const note = $("#spvQaNote"); if (note) QX().noteText = note.value;
    const hadFocus = document.activeElement && document.activeElement.id === "spvQaNote";
    bar.innerHTML = qaBarHTML();
    const x = QX(); bar.classList.toggle("on", !!(x.note || x.search || qaChips().length || bar.dataset.focus));
    const qa = $("#qa"); if (qa) qa.placeholder = x.search ? T("qaSearchPh") : ((routeMeta(S.route) || {}).placeholder || "Add a task");
    if (hadFocus) { const n = $("#spvQaNote"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
  }
  AFTER.push(() => { try { renderQaBar(); } catch (e) { console.error(e); } });
  document.addEventListener("focusin", e => { if (e.target && (e.target.id === "qa" || (e.target.closest && e.target.closest("#spvQaBar")))) { const b = $("#spvQaBar"); if (b) { b.dataset.focus = "1"; b.classList.add("on"); } } });
  document.addEventListener("focusout", () => setTimeout(() => { const b = $("#spvQaBar"); if (!b) return; const a = document.activeElement; if (a && (a.id === "qa" || b.contains(a))) return; delete b.dataset.focus; const x = QX(); b.classList.toggle("on", !!(x.note || x.search || qaChips().length)); }, 0));
  const refocusQa = () => setTimeout(() => { const q = $("#qa"); if (q) q.focus(); }, 20);
  /** Open a small picker dialog: title, the form body and Cancel / Set buttons (form data-form = form). */
  function picker(title, body, form) {
    openModal(`<h2>${esc(title)}</h2><form class="stack" data-form="${form}">${body}<div class="row-btns"><button type="button" class="btn" data-act="spv-pick-cancel">${esc(T("cancel"))}</button><button class="btn primary">${esc(T("set"))}</button></div></form>`);
  }
  ACT["spv-pick-cancel"] = () => { closeModal(); refocusQa(); };
  /** Run an add-bar button k: toggle search, note or top / bottom, or open the picker for project, dates, reminder, repeat, priority, labels or assignees. */
  function qaAction(k) {
    const x = QX(); const f = x.fields;
    if (k === "search") { x.search = !x.search; x.sel = 0; renderQaBar(); refocusQa(); return; }
    if (k === "note") { x.note = !x.note; renderQaBar(); setTimeout(() => { const n = x.note ? $("#spvQaNote") : $("#qa"); if (n) n.focus(); }, 20); return; }
    if (k === "top") { setSetting("spvAddTop", !addTop()); renderQaBar(); toast(T(addTop() ? "qaTop" : "qaBottom")); refocusQa(); return; }
    if (k === "project") return picker(T("pickProject"), `<select class="ctl" name="v" aria-label="${esc(T("qaProject"))}"><option value="">${esc(T("noProject"))}</option>${activeProjects().sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${esc(p.id)}" ${f.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`, "spv-pk-project");
    if (k === "schedule" || k === "deadline") { const cur = f[k === "schedule" ? "planned" : "due"] || ""; return picker(T(k === "schedule" ? "pickSchedule" : "pickDeadline"), `<label class="lbl">${esc(T("date"))}<input class="ctl" type="date" name="d" value="${esc(cur.slice(0, 10) || today())}" required></label><label class="lbl">${esc(T("time"))}<input class="ctl" type="time" name="tm" value="${esc(cur.slice(11, 16))}"></label><input type="hidden" name="k" value="${k}">`, "spv-pk-date"); }
    if (k === "tags") return picker(T("pickTags"), `<input class="ctl" name="v" list="spvTagList" value="${esc((f.tags || []).join(", "))}" aria-label="${esc(T("qaTags"))}" autocomplete="off"><datalist id="spvTagList">${allTags().map(x => `<option value="${esc(x)}">`).join("")}</datalist><p class="muted spv-small">${esc(T("pickTagsHint"))}</p>`, "spv-pk-tags");
    if (k === "estimate") return picker(T("pickEstimate"), `<input class="ctl" name="v" value="${esc(f.estimate ? fmtEst(f.estimate) : "")}" placeholder="30m" aria-label="${esc(T("qaEstimate"))}" autocomplete="off"><p class="muted spv-small">${esc(T("pickEstimateHint"))}</p>`, "spv-pk-est");
    if (k === "repeat") return picker(T("pickRepeat"), `<select class="ctl" name="v" aria-label="${esc(T("qaRepeat"))}"><option value="">${esc(T("none"))}</option>${[["day", "repDay"], ["weekday", "repWeekday"], ["week", "repWeek"], ["month", "repMonth"], ["year", "repYear"]].map(([v, l]) => `<option value="${v}">${esc(T(l))}</option>`).join("")}</select>`, "spv-pk-rep");
  }
  ACT["spv-qa"] = (el, e, c) => qaAction(c.v);
  ACT["spv-qa-x"] = (el, e, c) => { delete QX().fields[c.v]; renderQaBar(); refocusQa(); };
  const pkDone = () => { closeModal(); renderQaBar(); refocusQa(); };
  ACT["form:spv-pk-project"] = f => { QX().fields.projectId = f.v.value || null; pkDone(); };
  /* The add-bar pickers' forms, the repeat actions of the details panel (skip, separate, template, inherit), the Recurring
     tasks page, the bookmarklet form, the Kanban bucket filter dialog, notification history and hiding a project from the
     sidebar: js/tasks/spv-pages.js (no switch; loaded when the browser is idle, or on first use through these stubs). */
  Lazy.group("spvpages", { files: ["js/tasks/spv-pages.js"], eager: "idle", kb: 8, area: "tasks" });
  Lazy.act("spvpages", "form:spv-pk-date", "form:spv-pk-tags", "form:spv-pk-est", "form:spv-pk-rep", "spv-rep-skip", "spv-rep-unskip", "spv-rep-sep", "spv-rep-tpl", "spv-rep-inherit", "form:spv-bm", "spv-kb-mode", "form:spv-kb-filter", "spv-notes", "spv-sidehide");
  Lazy.body("spvpages", "spv-recurring");
  /** Put an existing task into the current list: the route's own fields (project, My Day, planned day, status for status lists …). */
  function addExisting(id) {
    const t = S.tasks[id]; if (!t) return;
    const m = routeMeta(S.route) || {}; const d = Object.assign({}, m.defaults || {});
    const patch = {};
    ["projectId", "sectionId", "areaId", "myDay", "planned", "due", "starred", "focused"].forEach(k => { if (d[k] !== undefined && d[k] !== null) patch[k] = d[k]; });
    if (["inbox", "next", "waiting", "someday", "reference"].includes(S.route) && d.status) patch.status = d.status;
    if (d.contexts) patch.contexts = [...new Set([...(t.contexts || []), ...d.contexts])];
    if (d.tags) patch.tags = [...new Set([...(t.tags || []), ...d.tags])];
    if (patch.focused) patch.focusOrder = Date.now();
    if (t.status === "inbox" && !patch.status && Object.keys(patch).length) patch.status = "next";
    updateTask(id, patch);
    const x = QX(); x.search = false; const q = $("#qa"); if (q) q.value = "";
    toast(T("qaAdded", { title: (t.title || "").slice(0, 40) }));
    renderQaBar(); refocusQa();
  }
  ACT["spv-qa-pick"] = (el, e, c) => addExisting(c.id);
  window.addEventListener("keydown", e => {
    const id = e.target && e.target.id;
    if (id !== "qa" && id !== "spvQaNote") return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code || "")) { e.preventDefault(); e.stopImmediatePropagation(); qaAction(BAR[+e.code.slice(5) - 1][0]); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^Digit[1-9]$/.test(e.code || "")) { e.preventDefault(); e.stopImmediatePropagation(); qaAction(BAR[+e.code.slice(5) - 1][0]); return; }
    if (id === "spvQaNote" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopImmediatePropagation(); QX().noteText = e.target.value; if (typeof submitQuickAdd === "function") submitQuickAdd(); return; }
    const x = QX();
    if (id === "qa" && x.search) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); x.sel = (x.sel || 0) + (e.key === "ArrowDown" ? 1 : -1); const r = $("#spvQaRes"); if (r) r.innerHTML = qaSearchHTML(); return; }
      if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); const c = qaCandidates()[x.sel || 0]; if (c) addExisting(c.id); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); x.search = false; renderQaBar(); return; }
    }
  }, true);
  document.addEventListener("input", e => { if (e.target && e.target.id === "qa" && QX().search) { QX().sel = 0; const r = $("#spvQaRes"); if (r) r.innerHTML = qaSearchHTML(); } if (e.target && e.target.id === "spvQaNote") QX().noteText = e.target.value; });
  // The add bar: search mode adds an existing task; otherwise the picked fields, note, position and default estimate apply.
  // (search mode vetoes the add, also when adding the existing task fails; the picked fields apply while qaSubmitting > 0)
  Hooks.on("quickadd:submit", () => {
    const x = QX(); if (!x.search) return;
    try { const c = qaCandidates()[x.sel || 0]; if (c) addExisting(c.id); } catch (e) { console.error(e); }
    return false;
  });
  const defEst = sub => { const v = +(sub ? S.settings.spvEstSub : S.settings.spvEstTask) || 0; return v > 0 ? v : 0; };
  { // Layers "quickAdd" (ui-base.js), outside js/tasks/cross-tool-extras.js's
    Layers.add("quickAdd", (args, inner) => {
      const [text, defaults = {}, opts = {}] = args;
      const bar = qaSubmitting > 0; const x = QX();
      const d = bar ? Object.assign({}, defaults, x.fields) : defaults;
      if (bar && x.fields.tags) d.tags = [...new Set([...(defaults.tags || []), ...x.fields.tags])];
      const before = new Set(Object.keys(S.tasks));
      const t = inner([text, d, opts]);
      const made = Object.values(S.tasks).filter(z => !before.has(z.id));
      const tplNotes = String(S.settings.spvNotesTpl || "");
      made.forEach(z => {
        const sub = !!Engine.parentOf(z, S.tasks); const est = defEst(sub);
        if (!z.estimate && est && S.settings.estimates !== false) { z.estimate = est; saveTask(z); }
        if (tplNotes.trim() && !sub && !z.notes) { z.notes = tplNotes; saveTask(z); } // SP: default notes template for new tasks
      });
      if (bar && t) {
        const note = (x.noteText || "").trim();
        if (note) { t.notes = t.notes ? t.notes + "\n\n" + note : note; saveTask(t); }
        if (x.fields.recurrence && !t.due && !t.start && !t.planned) { t.due = today(); saveTask(t); }
        if (addTop()) placeTop(t);
        S.ui.spvQa = { fields: {}, note: x.note, search: false, sel: 0, noteText: "" };
        setTimeout(renderQaBar, 0);
      }
      return t;
    });
  }
  /** Put a new task at the top of the current list (project list order, Focus order or the list's own order). */
  function placeTop(t) {
    const vk = viewKey(); if (!vk) return;
    if (vk.startsWith("project-") && typeof ProjectUI !== "undefined") { const p = S.projects[vk.slice(8)]; const v = p && ((p.views || []).find(x => x.id === p.viewId) || p.views[0]); if (v && v.kind === "list") ProjectUI.listReorder(p.id, v.id, t.id, t.sectionId || null, 0); return; }
    if (vk === "focus" && VS(t, "focused")) { const min = Math.min(0, ...all().filter(x => VS(x, "focused") && VS(x, "focusOrder") != null).map(x => VS(x, "focusOrder"))); t.focusOrder = min - 1; saveTask(t); return; }
    const k = rankKey(); const min = Math.min(0, ...all().map(x => rankOf(x, k)).filter(v => v != null));
    t.pos = Object.assign({}, t.pos, { [k]: min - 1 });
    // tasks already in the list without a rank keep their place below it
    $$("#viewBody .row[data-id]").forEach((el, i) => { const x = S.tasks[el.dataset.id]; if (x && x.id !== t.id && rankOf(x, k) == null) { x.pos = Object.assign({}, x.pos, { [k]: i }); saveTask(x); } });
    saveTask(t);
  }
  // Default estimate for subtasks added with the SP "A" key dialog.
  if (ACT["form:kp-subtask"]) Layers.add("act:form:kp-subtask", (args, inner) => { const f = args[0]; const before = new Set(Object.keys(S.tasks)); inner(args); const est = defEst(true); if (est && S.settings.estimates !== false) Object.values(S.tasks).filter(z => !before.has(z.id) && !z.estimate).forEach(z => { z.estimate = est; saveTask(z); }); });
  Object.assign(spvChecklist._h, { QX, addTop, pkDone });

  addStyle(`
  .spv-qa-bar{display:none;flex-direction:column;gap:6px;margin:-4px 0 8px}
  .spv-qa-bar.on{display:flex}
  .spv-qa-btns{display:flex;flex-wrap:wrap;gap:2px}
  .spv-qa-btns .icon-btn{position:relative}
  .spv-qa-btns .icon-btn.on{background:var(--accent-soft);color:var(--accent)}
  .spv-n{position:absolute;right:1px;bottom:0;font-size:9px;color:var(--muted);font-family:var(--f-mono)}
  .spv-qa-chips{display:flex;flex-wrap:wrap;gap:6px}
  .spv-qa-note{width:100%;min-height:52px}
  .spv-qa-res{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:10px;background:var(--surface);overflow:hidden}
  .spv-res{display:flex;justify-content:space-between;gap:10px;text-align:left;border:0;background:none;padding:8px 10px;color:var(--fg);cursor:pointer;min-width:0}
  .spv-res span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .spv-res.on,.spv-res:hover{background:var(--accent-soft)}
  .spv-qa-res p{margin:8px 10px}
  `);
})();
