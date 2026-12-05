/* Trellis ↔ Super Productivity and Vikunja gap closers (docs/benchmarks/FULL-SUPERPROD.md, FULL-VIKUNJA.md).
 * Super Productivity is MIT: the markdown-checklist helpers below are adapted from it (marked in the source).
 * Vikunja is AGPL-3.0: behaviour only, from its user docs; no code read or copied.
 *   1. Move tasks by hand: Ctrl+Shift+↑/↓ (up / down), Ctrl+Alt+↑/↓ (top / bottom) in every list; subtasks reorder within
 *      their parent (the parent's subtask order, which sequential groups also follow); the order is kept per list.
 *   2. Add-bar extras (SP): Alt+1 add an existing task here, Alt+2 note field, Alt+3 add at top / in list order,
 *      Alt+4…9 project, plan date, tags, estimate, repeat, deadline pickers; default estimates for new tasks and subtasks.
 *   3. Editing a title in the details panel re-reads quick-add tokens (SP short syntax on edit).
 *   4. Repeats: keep every missed copy as its own task, skip or separate a single coming date, a template for new copies
 *      (tags, priority, estimate, notes), recreate subtasks on each copy, and a Recurring tasks overview page.
 *   5. Markdown checklists in notes: x/y progress on rows, tick items, check all / uncheck all / clear completed.
 *   6. Parent rows show the sum of their subtasks' estimates; a global switch turns off all reminders; Worklog time per tag.
 *   7. Vikunja: ?title=&url=&description= opens a prefilled add dialog (bookmarklet in Settings); filter-query autocomplete;
 *      filter-based Kanban buckets; scoped search (+project *label @person !prio) in the Ctrl+K palette; a main landmark and
 *      a skip link; Duplicate project copies its sub-projects; Trash notice with days left in the details panel.
 * Everything plugs in through the registries and a few `typeof x === "function"` call sites in shared files.
 * Loads at start-up (an index.html script), main global spvChecklist.
 * ACT handlers: spv-pick-cancel, spv-qa, spv-qa-x, form:spv-pk-project, form:spv-pk-date, form:spv-pk-tags,
 *   form:spv-pk-est, form:spv-pk-rep, spv-qa-pick, spv-rep-skip, spv-rep-unskip, spv-rep-sep, spv-rep-tpl,
 *   spv-rep-inherit, spv-ck, spv-ck-all, spv-ck-clear, form:spv-bm, spv-bm-noop, spv-kb-mode, form:spv-kb-filter,
 *   spv-skip, spv-restore, spv-recent-tog, spv-notes, spv-note-open, spv-notes-clear, spv-sidehide, spv-set,
 *   spv-set-s, spv-set-n. Registers: ROUTES, AFTER ×7, NAV_EXTRA, DRAWER_SECTIONS ×3, ROW_META ×2, SETTINGS_SECTIONS
 *   ×3, COMPLETE_HOOKS, SWEEP_HOOKS, SIDE_AFTER, BUCKET_MENU, BODY, Hooks: quickadd:submit, task:complete,
 *   toast:show, Pipes: reminders:claim, Layers: quickAdd, act:form:kp-subtask, recur:occurrences, duplicateProject,
 *   renderAlerts. Settings written: spvAddTop. Stored: layout spvRecent, layout spvRecentHidden. Strings: spv.*.
 *   Routes: recurring, project-<id>.
 * Tests: extension-order.smoke.js, fixes-data.smoke.js, sp-vik.smoke.js.
 */
"use strict";
(function () {
  const T = (k, v) => L("spv." + k, v);
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const live = t => t && !t.deletedAt;
  const viewKey = () => (S.search ? null : String(S.route || ""));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "spv-add": "quickadd", "spv-rem": "reminders", "spv-bm": "integrations" });

  /* ======================================================================
     1. Move tasks by hand (SP moveTaskUp/Down/ToTop/ToBottom)
     ====================================================================== */
  const rowsIn = list => [...list.children].filter(el => el.classList && el.classList.contains("row") && el.dataset.id);
  const depthOf = el => +(el.dataset.depth || 0);
  /** Split a flat run of rows (with data-depth) into blocks: [{el, id, rows: [el and its descendants]}] at `depth`. */
  function blocks(rows, depth) {
    const out = [];
    rows.forEach(el => { const d = depthOf(el); if (d <= depth || !out.length) out.push({ el, id: el.dataset.id, rows: [el] }); else out[out.length - 1].rows.push(el); });
    return out;
  }
  const rankKey = () => "r:" + viewKey();
  const rankOf = (t, k) => { const p = t && VS(t, "pos"); return p && typeof p[k] === "number" ? p[k] : null; };
  /** Subtask order of a parent: the order of its "subtask" relations. */
  const kidOrder = p => (p.relations || []).filter(r => r.kind === "subtask").map(r => r.taskId);
  /** Reorder rows inside every plain list of the body: list ranks for top-level rows, parent order for subtasks. */
  function applyOrder() {
    const vk = viewKey(); if (!vk) return;
    const k = rankKey(); const projectRoute = vk.startsWith("project-");
    $all("#viewBody .list").forEach(list => {
      if ([...list.children].some(el => !(el.classList && el.classList.contains("row")))) return; // only plain row lists
      const rows = rowsIn(list); if (rows.length < 2) return;
      const sortRun = (run, depth, parentId) => {
        let bs = blocks(run, depth);
        const par = parentId ? S.tasks[parentId] : null;
        if (par && par.subManual) { const ord = kidOrder(par); bs = bs.map((b, i) => ({ b, key: ord.includes(b.id) ? ord.indexOf(b.id) : 1e6 + i })).sort((x, y) => x.key - y.key).map(x => x.b); }
        else if (!parentId && !projectRoute && S.settings.listOrder !== "smart" && bs.some(b => rankOf(S.tasks[b.id], k) != null)) bs = bs.map((b, i) => ({ b, key: rankOf(S.tasks[b.id], k) ?? i })).sort((x, y) => x.key - y.key).map(x => x.b);
        return bs.flatMap(b => [b.el].concat(b.rows.length > 1 ? sortRun(b.rows.slice(1), depth + 1, b.id) : []));
      };
      const minD = Math.min(...rows.map(depthOf));
      const sorted = sortRun(rows, minD, null);
      if (sorted.some((el, i) => el !== rows[i])) sorted.forEach(el => list.appendChild(el));
    });
    if (S._spvKeep) { const id = S._spvKeep; S._spvKeep = null; const rows = $all("#viewBody .row[data-id]"); const i = rows.findIndex(r => r.dataset.id === id); if (i >= 0) { S.kb = i; rows.forEach((r, j) => r.classList.toggle("kb", j === i)); rows[i].scrollIntoView({ block: "nearest" }); } }
  }
  AFTER.push(() => { try { applyOrder(); } catch (e) { console.error(e); } });

  /** Move task `t` within its visible list. where: "up" | "down" | "top" | "bottom". Returns true when it moved. */
  function moveTask(t, where) {
    if (!t) { toast(T("moveNone")); return false; }
    const row = $1(`#viewBody .row[data-id="${CSS.escape(String(t.id))}"]`); if (!row) { toast(T("moveNone")); return false; }
    const vk = viewKey(); if (!vk) return false;
    const list = row.parentElement; const depth = depthOf(row);
    const all_ = rowsIn(list);
    // siblings: rows at the same depth under the same parent row
    const idx = all_.indexOf(row); let start = 0, end = all_.length;
    if (depth > 0) { for (let i = idx - 1; i >= 0; i--) if (depthOf(all_[i]) < depth) { start = i + 1; break; } }
    else start = 0;
    for (let i = idx + 1; i < all_.length; i++) if (depthOf(all_[i]) < depth) { end = i; break; }
    const sib = blocks(all_.slice(start, end), depth).filter(b => depthOf(b.el) === depth);
    const ids = sib.map(b => b.id); const i = ids.indexOf(t.id); if (i < 0) return false;
    const j = where === "up" ? i - 1 : where === "down" ? i + 1 : where === "top" ? 0 : ids.length - 1;
    if (j < 0 || j >= ids.length || j === i) return false;
    ids.splice(i, 1); ids.splice(j, 0, t.id);
    const parentId = depth > 0 ? Engine.parentOf(t, S.tasks) : null;
    if (parentId) {
      const p = S.tasks[parentId]; const subs = (p.relations || []).filter(r => r.kind === "subtask"); const rest = (p.relations || []).filter(r => r.kind !== "subtask");
      const byId = {}; subs.forEach(r => { byId[r.taskId] = r; });
      const ordered = ids.filter(id => byId[id]).map(id => byId[id]).concat(subs.filter(r => !ids.includes(r.taskId)));
      p.relations = rest.concat(ordered); p.subManual = true; saveTask(p);
    } else if (vk.startsWith("project-") && typeof ProjectUI !== "undefined") {
      const p = S.projects[vk.slice(8)]; const view = p && (p.views || []).find(v => v.id === p.viewId) || (p && p.views && p.views[0]);
      const sort = view && view.sort && !Array.isArray(view.sort) && view.sort.by ? view.sort.by : "manual";
      if (!view || view.kind !== "list" || sort !== "manual") { toast(T("moveSorted", { sort })); return false; }
      ProjectUI.listReorder(p.id, view.id, t.id, t.sectionId || null, j);
    } else if (vk === "focus" && VS(t, "focused") && list.closest(".group") && sib.every(b => S.tasks[b.id] && VS(S.tasks[b.id], "focused"))) {
      ids.forEach((id, n) => { const x = S.tasks[id]; if (VS(x, "focusOrder") !== n) { x.focusOrder = n; saveTask(x); } });
    } else {
      const s = typeof viewSort === "function" ? viewSort(vk) : "default";
      if (s && s !== "default") { toast(T("moveSorted", { sort: s })); return false; }
      const k = rankKey(); ids.forEach((id, n) => { const x = S.tasks[id]; if (rankOf(x, k) !== n) { x.pos = Object.assign({}, x.pos, { [k]: n }); saveTask(x); } });
    }
    S._spvKeep = t.id; render();
    if (where === "top") toast(T("moveTop")); else if (where === "bottom") toast(T("moveBottom"));
    return true;
  }
  window.spvMoveTask = moveTask;
  window.addEventListener("keydown", e => {
    if (!(e.key === "ArrowUp" || e.key === "ArrowDown") || e.metaKey || !e.ctrlKey || !(e.shiftKey || e.altKey) || (e.shiftKey && e.altKey)) return;
    const tag = (e.target && e.target.tagName) || ""; if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable) || !$1("#modalWrap").hidden) return;
    const t = typeof kbTask === "function" ? kbTask() : (S.openId ? S.tasks[S.openId] : null);
    e.preventDefault(); e.stopImmediatePropagation();
    moveTask(t, e.shiftKey ? (e.key === "ArrowUp" ? "up" : "down") : (e.key === "ArrowUp" ? "top" : "bottom"));
  }, true);
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) KP.P.superprod.help.push(["Ctrl+Shift+↑ / ↓", T("keysUpDown")], ["Ctrl+Alt+↑ / ↓", T("keysTopBottom")]);

  /* ======================================================================
     2. Add-bar extras (SP add task bar: Ctrl+1…9 → Alt+1…9 here; browsers keep Ctrl+digits)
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
    const q = (($1("#qa") || {}).value || "").trim().toLowerCase(); if (!q) return [];
    return all().filter(t => isOpen(t) && (t.title || "").toLowerCase().includes(q)).sort((a, b) => (a.title.toLowerCase().indexOf(q) - b.title.toLowerCase().indexOf(q)) || byDefault(a, b)).slice(0, 8);
  }
  /** The search-mode list under quick add: the candidate tasks with the selection marked, or a hint / "no match". */
  function qaSearchHTML() {
    const c = qaCandidates(); const x = QX(); x.sel = Math.max(0, Math.min(c.length - 1, x.sel || 0));
    if (!c.length) return `<p class="muted spv-small">${esc((($1("#qa") || {}).value || "").trim() ? T("qaSearchNone") : T("qaSearchPh"))}</p>`;
    return c.map((t, i) => { const p = S.projects[t.projectId]; return `<button type="button" class="spv-res ${i === x.sel ? "on" : ""}" role="option" aria-selected="${i === x.sel}" data-act="spv-qa-pick" data-id="${t.id}"><span>${esc(t.title)}</span><span class="muted spv-small">${esc(p ? p.name : STATUS[t.status] || "")}</span></button>`; }).join("");
  }
  /** Draw (or redraw) the add bar after the quick-add form, keeping the note text and the search list in step. */
  function renderQaBar() {
    const form = $1("#qaForm"); if (!form) return;
    let bar = $1("#spvQaBar");
    if (!bar) { bar = document.createElement("div"); bar.id = "spvQaBar"; bar.className = "spv-qa-bar"; form.insertAdjacentElement("afterend", bar); }
    const note = $1("#spvQaNote"); if (note) QX().noteText = note.value;
    const hadFocus = document.activeElement && document.activeElement.id === "spvQaNote";
    bar.innerHTML = qaBarHTML();
    const x = QX(); bar.classList.toggle("on", !!(x.note || x.search || qaChips().length || bar.dataset.focus));
    const qa = $1("#qa"); if (qa) qa.placeholder = x.search ? T("qaSearchPh") : ((routeMeta(S.route) || {}).placeholder || "Add a task");
    if (hadFocus) { const n = $1("#spvQaNote"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
  }
  AFTER.push(() => { try { renderQaBar(); } catch (e) { console.error(e); } });
  document.addEventListener("focusin", e => { if (e.target && (e.target.id === "qa" || (e.target.closest && e.target.closest("#spvQaBar")))) { const b = $1("#spvQaBar"); if (b) { b.dataset.focus = "1"; b.classList.add("on"); } } });
  document.addEventListener("focusout", () => setTimeout(() => { const b = $1("#spvQaBar"); if (!b) return; const a = document.activeElement; if (a && (a.id === "qa" || b.contains(a))) return; delete b.dataset.focus; const x = QX(); b.classList.toggle("on", !!(x.note || x.search || qaChips().length)); }, 0));
  const refocusQa = () => setTimeout(() => { const q = $1("#qa"); if (q) q.focus(); }, 20);
  /** Open a small picker dialog: title, the form body and Cancel / Set buttons (form data-form = form). */
  function picker(title, body, form) {
    openModal(`<h2>${esc(title)}</h2><form class="stack" data-form="${form}">${body}<div class="row-btns"><button type="button" class="btn" data-act="spv-pick-cancel">${esc(T("cancel"))}</button><button class="btn primary">${esc(T("set"))}</button></div></form>`);
  }
  ACT["spv-pick-cancel"] = () => { closeModal(); refocusQa(); };
  /** Run an add-bar button k: toggle search, note or top / bottom, or open the picker for project, dates, reminder, repeat, priority, labels or assignees. */
  function qaAction(k) {
    const x = QX(); const f = x.fields;
    if (k === "search") { x.search = !x.search; x.sel = 0; renderQaBar(); refocusQa(); return; }
    if (k === "note") { x.note = !x.note; renderQaBar(); setTimeout(() => { const n = x.note ? $1("#spvQaNote") : $1("#qa"); if (n) n.focus(); }, 20); return; }
    if (k === "top") { S.settings.spvAddTop = !addTop(); saveSettings(); renderQaBar(); toast(T(addTop() ? "qaTop" : "qaBottom")); refocusQa(); return; }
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
  ACT["form:spv-pk-date"] = f => { const v = f.d.value ? f.d.value + (f.tm.value ? "T" + f.tm.value : "") : null; QX().fields[f.k.value === "schedule" ? "planned" : "due"] = v; pkDone(); };
  ACT["form:spv-pk-tags"] = f => { const tags = f.v.value.split(/[,\s]+/).map(x => x.replace(/^[#+*@]/, "").trim().toLowerCase()).filter(Boolean); QX().fields.tags = tags.length ? tags : undefined; if (!tags.length) delete QX().fields.tags; pkDone(); };
  ACT["form:spv-pk-est"] = f => { const v = f.v.value.trim(); if (!v) { delete QX().fields.estimate; pkDone(); return; } const m = typeof SP !== "undefined" && SP.parseDuration ? SP.parseDuration(v) : parseInt(v, 10); if (!m || m < 0) { toast(T("estBad")); return; } QX().fields.estimate = Math.round(m); pkDone(); };
  ACT["form:spv-pk-rep"] = f => { const v = f.v.value; if (!v) { delete QX().fields.recurrence; pkDone(); return; } QX().fields.recurrence = Object.assign(v === "weekday" ? { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5] } : { freq: v, interval: 1 }, { strategy: "strict", ends: { type: "never" }, occurrence: 1, resetChecklist: true }); pkDone(); };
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
    const x = QX(); x.search = false; const q = $1("#qa"); if (q) q.value = "";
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
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); x.sel = (x.sel || 0) + (e.key === "ArrowDown" ? 1 : -1); const r = $1("#spvQaRes"); if (r) r.innerHTML = qaSearchHTML(); return; }
      if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); const c = qaCandidates()[x.sel || 0]; if (c) addExisting(c.id); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); x.search = false; renderQaBar(); return; }
    }
  }, true);
  document.addEventListener("input", e => { if (e.target && e.target.id === "qa" && QX().search) { QX().sel = 0; const r = $1("#spvQaRes"); if (r) r.innerHTML = qaSearchHTML(); } if (e.target && e.target.id === "spvQaNote") QX().noteText = e.target.value; });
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
    $all("#viewBody .row[data-id]").forEach((el, i) => { const x = S.tasks[el.dataset.id]; if (x && x.id !== t.id && rankOf(x, k) == null) { x.pos = Object.assign({}, x.pos, { [k]: i }); saveTask(x); } });
    saveTask(t);
  }
  // Default estimate for subtasks added with the SP "A" key dialog.
  if (ACT["form:kp-subtask"]) Layers.add("act:form:kp-subtask", (args, inner) => { const f = args[0]; const before = new Set(Object.keys(S.tasks)); inner(args); const est = defEst(true); if (est && S.settings.estimates !== false) Object.values(S.tasks).filter(z => !before.has(z.id) && !z.estimate).forEach(z => { z.estimate = est; saveTask(z); }); });

  /* ======================================================================
     3. Re-read quick-add tokens when a title is edited (SP short syntax on edit)
     ====================================================================== */
  function reparseTitle(t, text) {
    if (!t || S.settings.spvReparse === false || typeof QuickAdd === "undefined") return false;
    // Explicit date tokens (SP @date, Mindwtr /due:) are always read. Natural dates ("tomorrow") are re-read on edit in the
    // styles whose tool does that (Todoist, TickTick, Trellis), following Settings → Detect natural dates.
    const o = qaOpts(); const natural = ["todoist", "ticktick", "trellis"].includes(o.mode) && S.settings.detectDates !== false;
    o.settings = Object.assign({}, o.settings, { detectDates: natural });
    const p = QuickAdd.parse(String(text || "").trim(), o);
    if (p.newProjectName && o.mode === "mindwtr") { // Mindwtr: editing never creates a project from a token (clarify rule); keep it in the title
      p.title = (p.title + " +" + (/\s/.test(p.newProjectName) ? `"${p.newProjectName}"` : p.newProjectName)).trim(); delete p.newProjectName; p.chips = (p.chips || []).filter(c => !/\(new project\)$/.test(c.label || ""));
    }
    if (S.settings.estimates === false) { delete p.estimate; p.chips = (p.chips || []).filter(c => c.kind !== "estimate"); }
    if (!p.chips || !p.chips.length || !p.title) return false;
    const f = fieldsFromParsed(p, {});
    const patch = { title: p.title };
    Object.keys(f).forEach(k => { if (k !== "title" && k !== "status" && f[k] !== undefined) patch[k] = f[k]; });
    if (p.status) patch.status = p.status;
    if (patch.tags) patch.tags = [...new Set([...(t.tags || []), ...patch.tags])];
    if (patch.contexts) patch.contexts = [...new Set([...(t.contexts || []), ...patch.contexts])];
    updateTask(t.id, patch);
    toast(T("reparsed", { what: p.chips.map(c => c.label).join(", ") }));
    return true;
  }
  window.spvReparseTitle = reparseTitle;
  document.addEventListener("change", e => { if (e.target && e.target.id === "d-title" && S.openId) { if (reparseTitle(S.tasks[S.openId], e.target.value) && typeof renderDrawer === "function") renderDrawer(); } });

  /* ======================================================================
     4. Repeats: missed copies, skip / separate a coming date, template, inherit subtasks, overview
     ====================================================================== */
  const skipDates = t => (t && t.recurrence && t.recurrence.skipDates) || [];
  // Layers "recur:occurrences" (js/core/recur.js): skipped dates are left out
  Layers.add("recur:occurrences", (args, inner) => { const [task, a, b, max] = args; const r = inner([task, a, b, max]); const sk = skipDates(task); return sk.length ? r.filter(d => !sk.includes(String(d).slice(0, 10))) : r; });
  const anchorDay = t => { const a = t.due || t.start || t.reviewAt; return a ? String(a).slice(0, 10) : null; };
  /** Advance a new copy past skipped dates (in place). Returns false when the series ended. */
  function passSkipped(nx) {
    for (let i = 0; i < 400 && skipDates(nx).includes(anchorDay(nx)); i++) {
      const r = Recur.skip(nx, { now: new Date() }); if (!r || r.ended) return false;
      Object.assign(nx, { start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null, recurrence: Object.assign({}, nx.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}) });
    }
    return true;
  }
  /** What every new copy gets: the template fields and, when asked, fresh copies of the source's subtasks. */
  function dressCopy(src, nx) {
    const tpl = (nx.recurrence && nx.recurrence.tpl) || {};
    if (tpl.tags && tpl.tags.length) nx.tags = tpl.tags.slice();
    if (tpl.priority) nx.priority = tpl.priority;
    if (tpl.estimate) nx.estimate = tpl.estimate;
    if (tpl.notes) nx.notes = tpl.notes;
    saveTask(nx);
    if (nx.recurrence && nx.recurrence.inheritSubs) copySubtasks(src, nx);
  }
  /** Copy src's open subtasks under dst (title, notes, tags, contexts, priority, estimate; project and section from dst), recursively. */
  function copySubtasks(src, dst) {
    Engine.childrenOf(src, S.tasks).filter(k => !k.cancelled).forEach(k => {
      const c = createTask({ title: k.title, notes: k.notes || "", status: "next", projectId: dst.projectId || null, sectionId: dst.sectionId || null, tags: (k.tags || []).slice(), contexts: (k.contexts || []).slice(), priority: k.priority || 0, estimate: k.estimate || null, energy: k.energy || null, steps: (k.steps || []).map(s => ({ id: newId(), text: s.text, done: false })) }, { implicitStatus: true });
      relateTasks(dst.id, c.id, "subtask");
      copySubtasks(k, c);
    });
    const d = S.tasks[dst.id]; if (d && src.subManual) { d.subManual = true; saveTask(d); }
  }
  COMPLETE_HOOKS.push((t, nxt) => {
    if (!nxt || !S.tasks[nxt.id]) return;
    const nx = S.tasks[nxt.id];
    if (skipDates(nx).length && !passSkipped(nx)) { purgeTask(nx.id); return; }
    saveTask(nx); remindersChanged(nx);
    dressCopy(t, nx);
  });
  // A copy whose successor already exists (made by "Keep every copy") completes without adding another.
  Hooks.on("task:complete", c => {
    const t = S.tasks[c.id];
    if (t && t.recurrence && t.repeatedTo && live(S.tasks[t.repeatedTo])) { const rec = t.recurrence; t.recurrence = null; c.after.push(() => { const x = S.tasks[c.id]; if (x) { x.recurrence = rec; saveTask(x); } }); }
  }, -10);
  /** "Keep every copy": a strict repeat whose dates passed gets one open copy per missed date (at most 31 per sweep). */
  function spawnMissed() {
    if (typeof Recur === "undefined") return 0;
    const T0 = today(); let made = 0;
    all().filter(t => isOpen(t) && t.recurrence && t.recurrence.behind === "all" && !t.recurrence.paused && !t.recurrence.cancelledSeries && (!t.recurrence.strategy || t.recurrence.strategy === "strict") && !(t.repeatedTo && S.tasks[t.repeatedTo])).forEach(t => {
      let cur = t; const a = anchorDay(t); if (!a || a >= T0) return;
      for (let i = 0; i < 31; i++) {
        const r = Recur.skip(cur, { now: new Date() }); if (!r || r.ended) break;
        const d = String(r.due || r.start || r.reviewAt || "").slice(0, 10); if (!d || d > T0) break;
        const nx = Engine.buildNext(cur, r, new Date(), newId);
        if (skipDates(cur).includes(d)) { cur = Object.assign({}, nx, { id: cur.id }); continue; } // a skipped date: no copy
        nx.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: "automation" }];
        placeInBuckets(nx, "new"); const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); }
        Store.place("tasks", nx); saveTask(nx);
        const real = S.tasks[cur.id] || t; const [x, y] = Engine.relate(nx, real, "copiedfrom"); Object.assign(nx, x); Object.assign(real, y);
        real.repeatedTo = nx.id; saveTask(real); saveTask(nx); remindersChanged(nx);
        dressCopy(real, nx); made++; cur = S.tasks[nx.id];
      }
    });
    if (made) toast(T("repSpawned", { count: made }));
    return made;
  }
  window.spvSpawnMissed = spawnMissed;
  SWEEP_HOOKS.push(spawnMissed);

  const shiftTo = (s, d) => (s ? d + String(s).slice(10) : s);
  /** The next n occurrence days of repeating task t (up to two years ahead) for the Recurring view; [] without a rule or Recur. */
  function comingDates(t, n = 6) {
    const a = anchorDay(t); if (!a || typeof Recur === "undefined") return [];
    try { return Recur.occurrences(t, addDays(a, 1), addDays(today(), 731), n).map(x => String(x).slice(0, 10)); } catch (e) { return []; }
  }
  /** Skip day d of repeating task id (added to its recurrence skipDates, kept unique and sorted). */
  function skipDate(id, d) { const t = S.tasks[id]; if (!t || !t.recurrence) return; updateTask(id, { recurrence: Object.assign({}, t.recurrence, { skipDates: [...new Set([...skipDates(t), d])].sort() }) }); }
  ACT["spv-rep-skip"] = (el, e, c) => { skipDate(c.id, c.v); toast(T("repSkipDone", { date: fmtDate(c.v) }), () => { const t = S.tasks[c.id]; if (t) updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { skipDates: skipDates(t).filter(x => x !== c.v) }) }); }); if (S.openId) renderDrawer(); };
  ACT["spv-rep-unskip"] = (el, e, c) => { const t = c.task; if (!t || !t.recurrence) return; updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { skipDates: skipDates(t).filter(x => x !== c.v) }) }); if (S.openId) renderDrawer(); };
  ACT["spv-rep-sep"] = (el, e, c) => {
    const t = c.task; if (!t || !t.recurrence) return; const d = c.v; const a = anchorDay(t);
    const delta = a ? Math.round((parseYmd(d) - parseYmd(a)) / 864e5) : 0; const mv = s => (s ? addDays(String(s).slice(0, 10), delta) + String(s).slice(10) : null);
    const tpl = t.recurrence.tpl || {};
    const x = createTask({ title: t.title, notes: tpl.notes || t.notes || "", status: "next", projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, tags: (tpl.tags && tpl.tags.length ? tpl.tags : t.tags || []).slice(), contexts: (t.contexts || []).slice(), priority: tpl.priority || t.priority || 0, estimate: tpl.estimate || t.estimate || null, due: t.due ? mv(t.due) : null, start: t.start ? mv(t.start) : null, end: t.end ? mv(t.end) : null, planned: t.due || t.start ? null : d, steps: (t.steps || []).map(s => ({ id: newId(), text: s.text, done: false })) }, { implicitStatus: true });
    if (t.recurrence.inheritSubs) copySubtasks(t, x);
    skipDate(t.id, d);
    toast(T("repSeparateDone", { date: fmtDate(d) }));
    if (S.openId) renderDrawer();
  };
  ACT["spv-rep-tpl"] = (el, e, c) => {
    const t = c.task; if (!t || !t.recurrence) return; const k = el.dataset.k; const tpl = Object.assign({}, t.recurrence.tpl || {});
    if (k === "tags") { const v = el.value.split(/[,\s]+/).map(x => x.replace(/^[#+*@]/, "").trim().toLowerCase()).filter(Boolean); if (v.length) { tpl.tags = v; v.forEach(ensureTag); } else delete tpl.tags; }
    else if (k === "priority") { if (+el.value) tpl.priority = +el.value; else delete tpl.priority; }
    else if (k === "estimate") { if (+el.value > 0) tpl.estimate = +el.value; else delete tpl.estimate; }
    else if (k === "notes") { if (el.value.trim()) tpl.notes = el.value; else delete tpl.notes; }
    updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { tpl }) });
  };
  ACT["spv-rep-inherit"] = (el, e, c) => { const t = c.task; if (!t || !t.recurrence) return; updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { inheritSubs: !!el.checked }) }); };
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.recurrence || t.deletedAt) return "";
    const r = t.recurrence; const tpl = r.tpl || {}; const dates = comingDates(t);
    const fixed = r.strategy !== "fluid" && r.strategy !== "defer";
    return `<div class="spv-rep"><div class="section-t">${esc(T("repTitle"))}</div>
      ${fixed ? `<div class="lbl">${esc(T("repDates"))}</div>${dates.length ? `<ul class="spv-dates">${dates.map(d => `<li><span class="mono">${esc(fmtDate(d))}</span><button type="button" class="btn sm" data-act="spv-rep-skip" data-id="${esc(t.id)}" data-v="${d}">${esc(T("repSkip"))}</button><button type="button" class="btn sm" data-act="spv-rep-sep" data-id="${esc(t.id)}" data-v="${d}">${esc(T("repSeparate"))}</button></li>`).join("")}</ul>` : `<p class="muted spv-small">${esc(T("repNoDates"))}</p>`}
      ${skipDates(t).length ? `<div class="lbl">${esc(T("repSkipped"))}</div><div class="spv-chips">${skipDates(t).map(d => `<span class="chip">${esc(fmtDate(d))}<button type="button" class="spv-x" data-act="spv-rep-unskip" data-id="${esc(t.id)}" data-v="${d}" aria-label="${esc(T("repUnskip"))}" title="${esc(T("repUnskip"))}">${ic("x")}</button></span>`).join("")}</div>` : ""}` : ""}
      <div class="lbl">${esc(T("repTpl"))}</div><p class="muted spv-small">${esc(T("repTplHint"))}</p>
      <div class="spv-tpl"><label class="lbl">${esc(T("repTags"))}<input class="ctl sm" data-act-change="spv-rep-tpl" data-k="tags" data-id="${esc(t.id)}" value="${esc((tpl.tags || []).join(", "))}"></label>
      <label class="lbl">${esc(T("repPrio"))}<select class="ctl sm" data-act-change="spv-rep-tpl" data-k="priority" data-id="${esc(t.id)}"><option value="0">—</option>${prioChoices().filter(([v]) => v).map(([v, l]) => `<option value="${v}" ${tpl.priority === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(T("repEst"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-rep-tpl" data-k="estimate" data-id="${esc(t.id)}" value="${esc(tpl.estimate || "")}"></label>
      <label class="lbl spv-wide">${esc(T("repNotes"))}<textarea class="ctl sm" rows="2" data-act-change="spv-rep-tpl" data-k="notes" data-id="${esc(t.id)}">${esc(tpl.notes || "")}</textarea></label></div>
      <label class="switch"><input type="checkbox" data-act-change="spv-rep-inherit" data-id="${esc(t.id)}" ${r.inheritSubs ? "checked" : ""}><span>${esc(T("repInherit"))}</span></label></div>`;
  });
  // Overview of every repeating task (SP: Recurring tasks section on the scheduled list).
  NAV_EXTRA.push({ group: "more", route: "recurring", label: T("recTitle"), icon: "repeat" });
  ROUTES.push(route => (route === "recurring" ? { kind: "spv-recurring", title: T("recTitle"), sub: T("recSub"), noQuickAdd: true } : null));
  BODY["spv-recurring"] = () => {
    const ts = all().filter(t => t.recurrence && isOpen(t) && !t.recurrence.cancelledSeries && !(t.repeatedTo && live(S.tasks[t.repeatedTo]) && isOpen(S.tasks[t.repeatedTo])));
    if (!ts.length) return emptyHTML("repeat", esc(T("recTitle")), esc(T("recEmpty")));
    const next = t => anchorDay(t) || "9999";
    ts.sort((a, b) => next(a).localeCompare(next(b)) || (a.title || "").localeCompare(b.title || ""));
    const behind = t => (typeof SP !== "undefined" && SP.behindMode ? SP.behindMode(t.recurrence) : "");
    const BL = { latest: "Only keep the latest", all: "Keep every copy", wait: "Wait until done", one: T("repKeepOne") };
    return `<div class="sp-tw"><table class="sp-table spv-rec"><thead><tr><th>${esc(T("recTask"))}</th><th>${esc(T("recRule"))}</th><th>${esc(T("recNext"))}</th><th>${esc(T("recBehind"))}</th></tr></thead><tbody>${ts.map(t => { const p = S.projects[t.projectId]; return `<tr><td><a href="#" data-act="open" data-id="${esc(t.id)}">${esc(t.title || "Untitled")}</a>${p ? ` <span class="muted spv-small">${esc(p.name)}</span>` : ""}</td><td>${esc(Recur.describe(t.recurrence))}${t.recurrence.paused ? ` <span class="chip">${esc(T("recPaused"))}</span>` : ""}</td><td class="mono">${esc(anchorDay(t) ? fmtWhen(t.due || t.start || t.reviewAt) : "—")}</td><td class="muted">${esc(BL[behind(t)] || "")}</td></tr>`; }).join("")}</tbody></table></div>`;
  };

  /* ======================================================================
     5. Markdown checklist in notes.
     Adapted from Super Productivity (MIT, Copyright (c) Johannes Millan):
     src/app/features/markdown-checklist/checklist-operations.ts and get-checklist-progress.ts
     ====================================================================== */
  const CK_ITEM = /^\s*[-*+] \[[ xX]\]\s+\S/;
  const CK_DONE = /^\s*[-*+] \[[xX]\]\s+\S/;
  /** Checkbox progress of Markdown notes ({done, total} of "- [ ]" items); null when there are none. */
  const ckProgress = notes => { if (!notes) return null; let total = 0, done = 0; for (const l of String(notes).split("\n")) if (CK_ITEM.test(l)) { total++; if (CK_DONE.test(l)) done++; } return total ? { done, total } : null; };
  /** Notes with every checklist item ticked (on) or unticked. */
  const ckSetAll = (notes, on) => String(notes).split("\n").map(l => !CK_ITEM.test(l) ? l : on ? l.replace(/([-*+]) \[ \]/, "$1 [x]") : l.replace(/([-*+]) \[[xX]\]/, "$1 [ ]")).join("\n");
  const ckClear = notes => String(notes).split("\n").filter(l => !CK_DONE.test(l)).join("\n");
  /** Notes with the n-th checklist item (0-based) toggled. */
  function ckToggle(notes, n) { const ls = String(notes).split("\n"); let seen = -1; for (let i = 0; i < ls.length; i++) { if (!CK_ITEM.test(ls[i])) continue; if (++seen === n) { ls[i] = CK_DONE.test(ls[i]) ? ls[i].replace(/([-*+]) \[[xX]\]/, "$1 [ ]") : ls[i].replace(/([-*+]) \[ \]/, "$1 [x]"); break; } } return ls.join("\n"); }
  window.spvChecklist = { progress: ckProgress, setAll: ckSetAll, clear: ckClear, toggle: ckToggle };
  ROW_META.push(t => { const p = ckProgress(t.notes); return p ? `<span class="spv-ck ${p.done === p.total ? "m-today" : ""}" title="${esc(T("ckProgress", p))}">${ic("check")}${p.done}/${p.total}</span>` : ""; });
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return ""; const p = ckProgress(t.notes); if (!p) return "";
    const items = String(t.notes).split("\n").filter(l => CK_ITEM.test(l));
    return `<div class="spv-ckd"><div class="section-t">${esc(T("ckTitle"))} <span class="muted">${p.done}/${p.total}</span></div>
      <div class="spv-ck-items">${items.map((l, i) => `<label class="spv-ck-item"><input type="checkbox" data-act-change="spv-ck" data-id="${esc(t.id)}" data-v="${i}" ${CK_DONE.test(l) ? "checked" : ""}><span>${esc(l.replace(/^\s*[-*+] \[[ xX]\]\s+/, ""))}</span></label>`).join("")}</div>
      <div class="hstack"><button type="button" class="btn sm" data-act="spv-ck-all" data-id="${esc(t.id)}" data-v="1">${esc(T("ckAll"))}</button><button type="button" class="btn sm" data-act="spv-ck-all" data-id="${esc(t.id)}" data-v="0">${esc(T("ckNone"))}</button><button type="button" class="btn sm" data-act="spv-ck-clear" data-id="${esc(t.id)}">${esc(T("ckClear"))}</button></div></div>`;
  });
  const ckSave = (t, notes) => { updateTask(t.id, { notes }); if (S.openId === t.id) renderDrawer(); };
  ACT["spv-ck"] = (el, e, c) => c.task && ckSave(c.task, ckToggle(c.task.notes, +c.v));
  ACT["spv-ck-all"] = (el, e, c) => c.task && ckSave(c.task, ckSetAll(c.task.notes, c.v === "1"));
  ACT["spv-ck-clear"] = (el, e, c) => c.task && ckSave(c.task, ckClear(c.task.notes));

  /* ======================================================================
     6. Subtask estimate roll-up, global reminder switch, Worklog time per tag
     ====================================================================== */
  ROW_META.push(t => {
    if (S.settings.estimates === false) return "";
    const ids = Engine.subtreeIds(t.id, S.tasks).slice(1); if (!ids.length) return "";
    const sum = ids.map(id => S.tasks[id]).filter(k => k && !k.deletedAt && isOpen(k)).reduce((a, k) => a + (k.estimate || 0), 0);
    return sum ? `<span class="spv-est" title="${esc(T("estSum", { est: fmtEst(sum) }))}">Σ ${esc(fmtEst(sum))}</span>` : "";
  });
  Pipes.add("reminders:claim", own => own || (S.settings.spvRemOff ? [] : null), -10);
  AFTER.push(m => {
    if (!m || m.kind !== "worklog" || typeof SP === "undefined" || !SP.sumTsd) return;
    const tt = {}; Object.values(S.tasks).filter(t => !t.deletedAt).forEach(t => { const s = SP.sumTsd(SP.tsdOf(t)); if (!s) return; const tags = (t.tags || []).length ? t.tags : [null]; tags.forEach(g => { const k = g ? "#" + g : T("wlNoTag"); tt[k] = (tt[k] || 0) + s; }); });
    if (!Object.keys(tt).length || $1("#viewBody .spv-wl-tags")) return;
    const fmt = SP.fmtHM;
    $1("#viewBody").insertAdjacentHTML("beforeend", `<div class="spv-wl-tags"><div class="section-t">${esc(T("wlTags"))}</div><div class="sp-tw"><table class="sp-table"><thead><tr><th>${esc(T("wlTag"))}</th><th>${esc(T("wlTime"))}</th></tr></thead><tbody>${Object.entries(tt).sort((a, b) => b[1] - a[1]).map(([k, s]) => `<tr><td>${esc(k)}</td><td class="mono">${esc(fmt(s))}</td></tr>`).join("")}</tbody></table></div></div>`);
  });

  // Tracking reminder (SP): nothing tracked for N minutes → a reminder (repeats every N minutes while untracked).
  let spvUntracked = Date.now();
  /** Every minute: remind to track time after spvTrackRemind minutes without a timer (not while the page is hidden); the untracked clock restarts with each reminder. */
  function trackRemindTick() {
    const min = +S.settings.spvTrackRemind || 0;
    if (!S.ready || S.settings.tracking || !min) { spvUntracked = Date.now(); return; }
    if (Date.now() - spvUntracked < min * 60000 || (typeof document !== "undefined" && document.hidden)) return;
    spvUntracked = Date.now();
    toast(T("trackRemind", { min }));
    if (typeof sysNotify === "function") try { sysNotify(T("trackRemindTitle"), T("trackRemind", { min })); } catch (e) {}
  }
  window.spvTrackRemindTick = trackRemindTick;
  setInterval(trackRemindTick, 30000);
  // Super Productivity preset: Ctrl+C copies the highlighted (or selected) tasks and their subtasks as a markdown checklist.
  function mdChecklist(ids) {
    const seen = new Set(); const out = [];
    const walk = (t, d) => { if (!t || seen.has(t.id)) return; seen.add(t.id); out.push(`${"  ".repeat(d)}- [${isDoneStatus(t) ? "x" : " "}] ${t.title || ""}`); Engine.childrenOf(t, S.tasks).forEach(k => walk(k, d + 1)); };
    ids.map(id => S.tasks[id]).filter(Boolean).forEach(t => walk(t, 0));
    return out.join("\n");
  }
  window.spvMdChecklist = mdChecklist;
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) {
    KP.P.superprod.keys["Ctrl+c"] = () => {
      if (String(window.getSelection ? getSelection() : "")) return false; // copying selected text stays normal
      const ids = S.sel.size ? [...S.sel] : (typeof kbTask === "function" && kbTask() ? [kbTask().id] : []); if (!ids.length) return false;
      const txt = mdChecklist(ids); if (typeof copyText === "function") copyText(txt, T("mdCopied")); else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast(T("mdCopied")), () => {});
    };
    KP.P.superprod.help.push(["Ctrl+C", T("mdCopyHelp")]);
  }

  /* ======================================================================
     7a. Vikunja bookmarklet: ?title=&url=&description= opens a prefilled add dialog
     ====================================================================== */
  function bookmarkParams() {
    let q; try { q = new URLSearchParams(location.search); } catch (e) { return null; }
    if (q.get("share-target") != null) return null;
    const v = { title: q.get("title") || "", url: q.get("url") || "", description: q.get("description") || "" };
    return v.title || v.url || v.description ? v : null;
  }
  /** The add dialog for a bookmarklet or ?title=&url=&description= link: title, notes with the address and description; Enter adds it to the Inbox with the link. */
  function openBookmarkDialog(v) {
    const notes = [v.url, v.description].filter(Boolean).join("\n\n");
    openModal(`<h2>${esc(T("bmTitle"))}</h2><p class="sub">${esc(T("bmSub"))}</p><form class="stack" data-form="spv-bm" autocomplete="off"><label class="lbl">${esc(T("bmName"))}<input class="ctl" name="title" value="${esc(v.title || v.url)}" required></label><label class="lbl">${esc(T("bmNotes"))}<textarea class="ctl" name="notes" rows="4">${esc(notes)}</textarea></label><input type="hidden" name="url" value="${esc(v.url)}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(T("cancel"))}</button><button class="btn primary">${esc(T("bmAdd"))}</button></div></form>`);
    const i = $1('#modalWrap input[name="title"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
  ACT["form:spv-bm"] = f => {
    const title = f.title.value.trim(); if (!title) { f.title.focus(); return; }
    const p = parseQuick(title); if (!p.title) p.title = title;
    const fields = fieldsFromParsed(p, { status: "inbox" });
    const notes = f.notes.value.trim(); if (notes) fields.notes = fields.notes ? fields.notes + "\n\n" + notes : notes;
    const url = f.url.value.trim(); if (url && /^https?:\/\//i.test(url)) fields.links = (fields.links || []).concat([{ title: url.replace(/^https?:\/\//i, "").slice(0, 80), url }]);
    const t = createTask(fields, { implicitStatus: !p.status });
    closeModal(); toast(T("bmAdded", { title: t.title.slice(0, 40) }), () => purgeTask(t.id));
  };
  window.spvOpenBookmark = openBookmarkDialog;
  (function waitForBookmark() {
    const v = bookmarkParams(); if (!v) return;
    let n = 0; const tick = () => {
      if (typeof S !== "undefined" && S.ready) { try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} openBookmarkDialog(v); return; }
      if (++n < 200) setTimeout(tick, 50);
    };
    setTimeout(tick, 0);
  })();
  /** The javascript: bookmarklet that opens this page with the current page's title, address and selected text. */
  const bookmarkletCode = () => { const base = String(location.href).split(/[?#]/)[0]; return `javascript:(function(){var u=${JSON.stringify(base)};window.open(u+'?title='+encodeURIComponent(document.title)+'&url='+encodeURIComponent(location.href)+'&description='+encodeURIComponent(String(window.getSelection?getSelection():'')))})();`; };
  ACT["spv-bm-noop"] = () => toast(T("bmHelp"));

  /* ======================================================================
     7b. Filter-query autocomplete (fields, operators, labels, projects, people)
     ====================================================================== */
  const VK_FIELDS = ["done", "priority", "percentDone", "dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders", "labels", "project", "assignees", "title", "description"];
  const OPS = ["=", "!=", ">", ">=", "<", "<=", "like", "in", "not in"];
  const quoteV = s => (/[\s,&|()]/.test(s) ? `"${s}"` : s);
  /** Filter query autocomplete at the caret: field names, operators, or values (labels, projects, assignees) matching the typed part. → {list, from, kind} or null */
  function acSuggest(text, caret) {
    const before = text.slice(0, caret);
    const m = /("[^"]*|[\w./-]*)$/.exec(before); const part = m ? m[1] : ""; const head = before.slice(0, before.length - part.length);
    const p = part.replace(/^"/, "").toLowerCase();
    const val = /(labels|project|assignees)\s*(not in|in|\?=|!=|=)(?:[^&|()]*,)?\s*$/i.exec(head);
    let pool = [], kind = "";
    if (val) {
      const f = val[1].toLowerCase(); kind = "value";
      pool = f === "labels" ? allTags() : f === "project" ? activeProjects().map(x => x.name) : (S.settings.people || []).map(x => x.name);
      pool = pool.map(quoteV);
    } else if (/(^|&&|\|\||\()\s*(?:!\s*)?$/.test(head)) { kind = "field"; pool = VK_FIELDS; }
    else if (/\b(\w+)\s+$/.test(head) && VK_FIELDS.some(f => new RegExp("\\b" + f + "\\s+$", "i").test(head))) { kind = "op"; pool = OPS; }
    else return null;
    const list = pool.filter(x => x.replace(/^"/, "").toLowerCase().startsWith(p) && x.toLowerCase() !== p).slice(0, 8);
    return list.length ? { list, from: caret - part.length, kind } : null;
  }
  let AC = null; // {el, box, list, from, kind, sel}
  function acClose() { if (AC && AC.box) AC.box.remove(); AC = null; }
  /** Show (or update) the autocomplete list under the filter input el, or close it when there is nothing to suggest. */
  function acRender(el) {
    const s = acSuggest(el.value, el.selectionStart == null ? el.value.length : el.selectionStart);
    if (!s) { acClose(); return; }
    if (!AC || AC.el !== el) { acClose(); const box = document.createElement("div"); box.className = "spv-ac"; box.setAttribute("role", "listbox"); box.setAttribute("aria-label", T("acLabel")); el.insertAdjacentElement("afterend", box); AC = { el, box }; }
    Object.assign(AC, s, { sel: Math.min(AC.sel || 0, s.list.length - 1) });
    el.setAttribute("aria-autocomplete", "list");
    AC.box.innerHTML = s.list.map((x, i) => `<button type="button" class="spv-ac-o ${i === AC.sel ? "on" : ""}" role="option" aria-selected="${i === AC.sel}" data-i="${i}" tabindex="-1">${esc(x)}<span class="muted spv-small">${esc(s.kind)}</span></button>`).join("");
  }
  /** Insert the i-th suggestion at the caret (a space after names and operators), close the list and keep focus. */
  function acAccept(i) {
    if (!AC) return; const el = AC.el; const v = AC.list[i]; if (v == null) return;
    const caret = el.selectionStart == null ? el.value.length : el.selectionStart;
    const ins = v + (AC.kind === "value" ? "" : " ");
    el.value = el.value.slice(0, AC.from) + ins + el.value.slice(caret);
    const pos = AC.from + ins.length; try { el.setSelectionRange(pos, pos); } catch (e) {}
    acClose(); el.focus(); el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const acTarget = el => el && el.matches && el.matches("[data-pj-fq], [data-pj-validate], [data-spv-fq]");
  document.addEventListener("input", e => { if (acTarget(e.target)) acRender(e.target); });
  document.addEventListener("focusin", e => { if (acTarget(e.target)) acRender(e.target); });
  document.addEventListener("focusout", e => { if (AC && e.target === AC.el) setTimeout(() => { if (AC && document.activeElement !== AC.el) acClose(); }, 120); });
  document.addEventListener("mousedown", e => { const o = e.target.closest && e.target.closest(".spv-ac-o"); if (o && AC) { e.preventDefault(); acAccept(+o.dataset.i); } }, true);
  window.addEventListener("keydown", e => {
    if (!AC || e.target !== AC.el) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); AC.sel = (AC.sel + (e.key === "ArrowDown" ? 1 : AC.list.length - 1)) % AC.list.length; acRender(AC.el); }
    else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); acAccept(AC.sel); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); acClose(); }
  }, true);
  window.spvFilterSuggest = acSuggest;

  /* ======================================================================
     7c. Filter-based Kanban buckets (call sites in js/projects/project-pages.js: kbFilterGroups, BUCKET_MENU, kanbanMove)
     ====================================================================== */
  window.kbFilterGroups = (R, v, tasks, compile) => {
    const g = {};
    v.buckets.forEach(b => { g[b.id] = b.filter ? tasks.filter(compile(b.filter, R.o.includeNulls).test).sort(byDefault) : []; });
    return g;
  };
  BUCKET_MENU.push((R, v, b) => {
    const fm = v.bucketMode === "filter";
    return `<div class="pj-sep"></div><button type="button" class="pj-mi" data-act="spv-kb-mode" data-v="${esc(b.id)}">${ic("filter")}${esc(fm ? T("kbManual") : T("kbFilter"))}</button>${fm ? `<form data-form="spv-kb-filter" data-v="${esc(b.id)}" class="pj-limit spv-kbf"><label class="lbl">${esc(T("kbFilterQ"))}<input class="ctl sm mono" name="q" data-spv-fq value="${esc(b.filter || "")}" placeholder="${esc(T("kbFilterPh"))}" aria-label="${esc(T("kbFilterQ"))}" autocomplete="off"></label><button class="btn sm">${esc(T("set"))}</button><span class="pj-err spv-small"></span></form>` : ""}`;
  });
  window.kbNoDragNote = () => toast(T("kbNoDrag"));
  /** The kanban owner of an element: project or saved filter, its view and save(), from the element's [data-pv] root; null outside one. */
  function kbOwner(el) {
    const pv = el.closest("[data-pv]"); if (!pv) return null;
    const kind = pv.dataset.ok, oid = pv.dataset.oid, vid = pv.dataset.vid;
    const o = kind === "project" ? S.projects[oid] : (S.settings.filters || []).find(f => f.id === oid);
    const v = o && (o.views || []).find(x => x.id === vid); if (!v) return null;
    return { o, v, save: () => { if (kind === "project") saveProject(o); else saveSettings(); scheduleRender(); } };
  }
  ACT["spv-kb-mode"] = el => {
    const c = kbOwner(el); if (!c) return; const v = c.v;
    if (v.bucketMode === "filter") delete v.bucketMode;
    else {
      v.bucketMode = "filter";
      v.buckets.forEach((b, i) => { if (b.filter) return; if (v.doneBucket === b.id) b.filter = "done = true"; else if (i === 0) b.filter = "done = false"; });
    }
    if (S.ui.pj) S.ui.pj.pop = null; c.save();
  };
  ACT["form:spv-kb-filter"] = f => {
    const c = kbOwner(f); if (!c) return; const b = c.v.buckets.find(x => x.id === f.dataset.v); if (!b) return;
    const q = f.q.value.trim(); const errs = q && typeof ProjectUI !== "undefined" && ProjectUI.fValidate ? ProjectUI.fValidate(q) : [];
    if (errs.length) { const o = f.querySelector(".pj-err"); if (o) o.textContent = errs[0]; return; }
    b.filter = q; if (S.ui.pj) S.ui.pj.pop = null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); c.save();
  };
  AFTER.push(() => {
    $all("#viewBody .pv-kanban[data-pv]").forEach(pv => {
      const c = kbOwner(pv.firstElementChild || pv); if (!c || c.v.bucketMode !== "filter") return;
      if (!pv.querySelector(".spv-kb-note")) pv.insertAdjacentHTML("afterbegin", `<p class="muted spv-small spv-kb-note">${ic("filter")} ${esc(T("kbFilterNote"))}</p>`);
      c.v.buckets.forEach(b => { const h = pv.querySelector(`.kb-col[data-bucket="${CSS.escape(b.id)}"] .kb-h`); if (h && !h.nextElementSibling.classList.contains("spv-kbq")) h.insertAdjacentHTML("afterend", `<div class="spv-kbq mono spv-small">${esc(b.filter || T("kbNoFilter"))}</div>`); });
      pv.querySelectorAll(".kb-card").forEach(card => card.removeAttribute("draggable"));
    });
  });

  // Gantt keyboard (Vikunja accessibility): Tab to a bar; ←/→ move it a day; Shift+→ / Shift+← extend the end / start;
  // Ctrl/Cmd+← / Ctrl/Cmd+→ shrink from the end / start.
  AFTER.push(() => {
    $all("#viewBody [data-gbar]").forEach(b => {
      const t = S.tasks[b.dataset.gbar]; if (!t) return;
      b.tabIndex = 0; b.setAttribute("role", "button");
      b.setAttribute("aria-label", T("ganttBar", { title: t.title || "", dates: b.getAttribute("title") ? b.getAttribute("title").split(" · ").slice(1).join(" · ") : "" }));
    });
    if (S._spvGbar) { const el = $1(`#viewBody [data-gbar="${S._spvGbar}"]`); S._spvGbar = null; if (el) el.focus(); }
  });
  document.addEventListener("keydown", e => {
    const b = e.target && e.target.closest && e.target.closest("[data-gbar]"); if (!b || !(e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    if (typeof ProjectUI === "undefined" || !ProjectUI.ganttApply) return;
    const id = b.dataset.gbar; const t = S.tasks[id]; if (!t || b.closest(".pv.ro")) return;
    e.preventDefault(); e.stopPropagation();
    const d = e.key === "ArrowRight" ? 1 : -1; const shrink = e.ctrlKey || e.metaKey;
    const endKey = t.end ? "end" : t.due ? "due" : null; const startOf = () => t.start || (endKey ? t[endKey] : null);
    if (!e.shiftKey && !shrink) ProjectUI.ganttApply(id, "move", d);
    else if ((e.shiftKey && d > 0) || (shrink && d < 0)) { // the end moves (extend right / shrink from the right)
      if (shrink && endKey && t.start && dateOf(t[endKey]) <= dateOf(t.start)) return;
      ProjectUI.ganttApply(id, "resize", d);
    } else { // the start moves (extend left / shrink from the left)
      const s0 = startOf(); if (!s0) return; const ns = addDays(s0, d);
      if (endKey && dateOf(ns) > dateOf(t[endKey])) return;
      updateTask(id, { start: ns, ...(t.start || !endKey ? {} : {}) });
    }
    S._spvGbar = id; scheduleRender();
  }, true);

  /* ======================================================================
     7d. Scoped search in the Ctrl+K palette (call site in js/plane/plane.js palFilter)
     ====================================================================== */
  const SCOPES = {
    vikunja: { "+": "project", "*": "label", "@": "person", "!": "prio" },
    todoist: { "#": "project", "@": "label", "+": "person", "!": "prio" },
    mindwtr: { "+": "project", "#": "label", "@": "context", "%": "person", "!": "prio" },
    trellis: { "#": "project", "+": "label", "@": "context", "!": "prio" },
    superprod: { "+": "project", "#": "label", "!": "prio" },
  };
  window.palScopedItems = q => {
    const qt = String(q || "").trim(); const mode = S.settings.quickAddMode || "mindwtr"; const sc = SCOPES[mode] || SCOPES.mindwtr;
    const ch = qt[0]; if (!ch || !sc[ch]) return null;
    const m = /^(.)("[^"]*(?:"|$)|\S*(?!\S))\s*(?!\s)(.*)$/.exec(qt); const name = (m[2] || "").replace(/"/g, "").toLowerCase(); const rest = m[3] || "";
    const items = []; const kind = sc[ch];
    // Entities named by the scope token (go to the project, list the label …) while it is the only word.
    if (!rest) {
      const ent = (label, group, run, hint) => items.push({ group, label, run, hint: hint || "" });
      if (kind === "project") activeProjects().filter(p => p.name.toLowerCase().includes(name)).slice(0, 6).forEach(p => ent(p.name, T("palProjects"), () => go("project-" + p.id), T("palHint")));
      if (kind === "label") allTags().filter(x => x.includes(name)).slice(0, 6).forEach(x => ent("#" + x, T("palLabels"), () => { go("search"); S.search = "tag:" + x; const s = $1("#search"); if (s) s.value = S.search; headKey = null; render(); }, T("palHint")));
      if (kind === "context") allContexts().filter(x => x.includes(name)).slice(0, 6).forEach(x => ent("@" + x, T("palContexts"), () => { go("search"); S.search = "context:" + x; const s = $1("#search"); if (s) s.value = S.search; headKey = null; render(); }, T("palHint")));
      if (kind === "person") (S.settings.people || []).filter(x => x.name.toLowerCase().includes(name)).slice(0, 6).forEach(x => ent(x.name, T("palPeople"), () => go("people"), T("palHint")));
    }
    // Tasks matching the scoped query (same dialect as the / search box).
    let tasks = [];
    try { const f = typeof compileSearchQuery === "function" ? compileSearchQuery(qt) : compileFilter(qt); if (!(f.errors || []).length) tasks = all().filter(f.test); } catch (e) { tasks = []; }
    tasks.sort((a, b) => isDoneStatus(a) - isDoneStatus(b) || byDefault(a, b)).slice(0, 12).forEach(t => { const p = S.projects[t.projectId]; items.push({ group: T("palTasks"), label: t.title || "Untitled", hint: [p && p.name, STATUS[t.status]].filter(Boolean).join(" · "), run: () => openDrawer(t.id) }); });
    return items;
  };

  /* ======================================================================
     7e. Accessibility: main landmark and skip link
     ====================================================================== */
  function a11y() {
    const sc = $1("#scroll"); if (sc && !sc.getAttribute("role")) { sc.setAttribute("role", "main"); sc.setAttribute("aria-label", T("skip").replace(/^Skip to /, "") || "Content"); sc.id = sc.id || "scroll"; }
    if (!$1(".spv-skip")) { const a = document.createElement("a"); a.className = "spv-skip"; a.href = "#scroll"; a.dataset.act = "spv-skip"; a.textContent = T("skip"); document.body.insertBefore(a, document.body.firstChild); }
  }
  ACT["spv-skip"] = () => { const v = $1("#view"); if (!v) return; v.setAttribute("tabindex", "-1"); v.focus(); };
  if (document.body) a11y(); else document.addEventListener("DOMContentLoaded", a11y);

  /* ======================================================================
     7f. Duplicate project with its sub-projects; Trash notice in the details panel
     ====================================================================== */
  let dupQuiet = 0;
  Hooks.on("toast:show", () => (dupQuiet > 0 ? false : undefined), -1e9);
  { // Layers "duplicateProject" (js/core/core.js): a project with sub-projects is copied with them
    /** Duplicate project pid and its sub-projects (under parentId, optionally keeping the name), each with its tasks. → {p, n: projects copied} */
    const dupTree = (dup, pid, parentId, keepName) => {
      const np = dup(pid); if (!np) return null;
      if (parentId !== undefined || keepName) { if (parentId !== undefined) np.parentId = parentId; if (keepName) np.name = S.projects[pid].name; saveProject(np); }
      let n = 0;
      Object.values(S.projects).filter(c => c.parentId === pid && !c.deletedAt && c.id !== np.id && !c.dupOf).forEach(c => { const x = dupTree(dup, c.id, np.id, true); if (x) n += 1 + x._kids; });
      np._kids = n; return np;
    };
    Layers.add("duplicateProject", (args, inner) => {
      const pid = args[0]; const src = S.projects[pid]; if (!src) return;
      const kids = Object.values(S.projects).filter(c => c.parentId === pid && !c.deletedAt);
      if (!kids.length) return inner(args);
      let np = null;
      dupQuiet++; // the copies' own toasts stay quiet (a "toast:show" veto ahead of every other listener)
      try { np = dupTree(id => inner([id]), pid); } finally { dupQuiet--; }
      if (np) { const n = np._kids; delete np._kids; saveProject(np); toast(T("dupDone", { name: np.name, count: n })); }
      return np;
    });
  }
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.deletedAt) return "";
    const days = Engine.trashDaysLeft(t.deletedAt, new Date(), S.settings);
    return `<div class="banner spv-trash"><span>${esc(T("trashNote", { date: fmtDate(ymd(new Date(t.deletedAt))), days }))}</span><button type="button" class="btn sm" data-act="spv-restore" data-id="${esc(t.id)}">${esc(T("restore"))}</button></div>`;
  });
  ACT["spv-restore"] = (el, e, c) => { if (c.task) { restoreTask(c.id); if (S.openId) renderDrawer(); scheduleRender(); } };

  /* ======================================================================
     7g. Overview extras (Vikunja home): greeting and recently viewed projects on the Upcoming page; notification history
     ====================================================================== */
  const recent = () => { const r = lpGet("spvRecent", []); return Array.isArray(r) ? r : []; };
  AFTER.push(m => {
    const r = String(S.route || "");
    if (r.startsWith("project-") && S.projects[r.slice(8)]) { const id = r.slice(8); const cur = recent(); if (cur[0] !== id) lpSet("spvRecent", [id].concat(cur.filter(x => x !== id)).slice(0, 8)); }
    if (!m || m.kind !== "upcoming" || S.search || $1("#viewBody .spv-home")) return;
    const h = new Date().getHours(); const greet = T(h < 5 ? "greetNight" : h < 12 ? "greetMorning" : h < 18 ? "greetAfternoon" : "greetEvening");
    const ps = recent().map(id => S.projects[id]).filter(p => p && !p.deletedAt && p.status !== "archived").slice(0, 6);
    const hidden = !!lpGet("spvRecentHidden", false);
    $1("#viewBody").insertAdjacentHTML("afterbegin", `<div class="spv-home"><p class="spv-greet">${esc(greet)}</p>${ps.length ? `<div class="spv-recent"><span class="muted spv-small">${esc(T("recentTitle"))}</span>${hidden ? "" : ps.map(p => `<button type="button" class="chip btnchip" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}</button>`).join("")}<button type="button" class="btn sm" data-act="spv-recent-tog">${esc(T(hidden ? "recentShow" : "recentHide"))}</button></div>` : ""}</div>`);
  });
  ACT["spv-recent-tog"] = () => { lpSet("spvRecentHidden", lpGet("spvRecentHidden", false) ? null : true); renderBody(); };
  const NOTE_KEY = "spvNotes";
  const notes = () => { const n = lpGet(NOTE_KEY, []); return Array.isArray(n) ? n : []; };
  { // Layers "renderAlerts" (js/tasks/reminders.js): each new alert is noted before the alerts render
    Layers.add("renderAlerts", (args, inner) => {
      try {
        const seen = new Set(notes().map(x => x.k)); const add = [];
        (S.alerts || []).forEach(a => { const k = (a.type || "task") + ":" + (a.id || a.kind || a.title) + ":" + (a.at || ""); if (seen.has(k)) return; seen.add(k); const t = a.type === "task" ? S.tasks[a.id] : null; add.push({ k, id: t ? t.id : null, title: t ? t.title : a.title || "", label: a.label || a.body || "", at: Date.now() }); });
        if (add.length) lpSet(NOTE_KEY, add.reverse().concat(notes()).slice(0, 50));
        const b = $1("#spvBell"); if (b) b.classList.toggle("on", notes().some(x => !x.read));
      } catch (e) { console.error(e); }
      return inner(args);
    });
  }
  /** Add the notifications bell before the header's help button (once). */
  function bell() {
    if ($1("#spvBell")) return; const help = $1('.top [data-act="help"]'); if (!help) return;
    help.insertAdjacentHTML("beforebegin", `<button class="icon-btn spv-bell" id="spvBell" data-act="spv-notes" aria-label="${esc(T("notesTitle"))}" title="${esc(T("notesTitle"))}">${ic("bell")}</button>`);
  }
  if (document.body) bell(); else document.addEventListener("DOMContentLoaded", bell);
  ACT["spv-notes"] = () => {
    const list = notes(); lpSet(NOTE_KEY, list.map(x => Object.assign({}, x, { read: true }))); const b = $1("#spvBell"); if (b) b.classList.remove("on");
    openModal(`<h2>${esc(T("notesTitle"))}</h2><p class="sub">${esc(T("notesSub"))}</p>${list.length ? `<ul class="spv-notes">${list.map(x => `<li class="${x.read ? "" : "unread"}"><span class="mono spv-small">${esc(new Date(x.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }))}</span> ${x.id && S.tasks[x.id] ? `<a href="#" data-act="spv-note-open" data-id="${esc(x.id)}">${esc(x.title)}</a>` : `<b>${esc(x.title)}</b>`} <span class="muted spv-small">${esc(x.label)}</span></li>`).join("")}</ul>` : `<p class="muted">${esc(T("notesEmpty"))}</p>`}<div class="row-btns">${list.length ? `<button type="button" class="btn" data-act="spv-notes-clear">${esc(T("notesClear"))}</button>` : ""}<button type="button" class="btn primary" data-act="close-modal">${esc(T("close"))}</button></div>`);
  };
  ACT["spv-note-open"] = (el, e, c) => { closeModal(); if (c.task) openDrawer(c.id); };
  ACT["spv-notes-clear"] = () => { lpSet(NOTE_KEY, []); closeModal(); };

  // Hide one project from the sidebar without archiving it (SP); it stays on the Projects page and in search.
  SIDE_AFTER.push(() => Object.values(S.projects).filter(p => p.sideHidden && S.route !== "project-" + p.id).forEach(p => { const el = $1(`#side .pnav[data-proj-drag="${CSS.escape(p.id)}"]`); if (el) el.remove(); }));
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !m.pid) return; const p = S.projects[m.pid]; if (!p || $1("#viewBody .spv-sidehide, #viewHead .spv-sidehide")) return;
    const host = $1("#viewBody .pj-actions") || $1("#viewHead .pj-actions"); if (!host) return;
    host.insertAdjacentHTML("afterbegin", `<button type="button" class="btn sm spv-sidehide ${p.sideHidden ? "on" : ""}" data-act="spv-sidehide" data-id="${esc(p.id)}" aria-pressed="${!!p.sideHidden}" title="${esc(T(p.sideHidden ? "sideShowHint" : "sideHideHint"))}">${esc(T(p.sideHidden ? "sideShow" : "sideHide"))}</button>`);
  });
  ACT["spv-sidehide"] = el => { const p = S.projects[el.dataset.id]; if (!p) return; p.sideHidden = !p.sideHidden; saveProject(p); toast(T(p.sideHidden ? "sideHidden" : "sideShown", { name: p.name })); headKey = null; render(); };

  /* ======================================================================
     8. Settings
     ====================================================================== */
  const sw = (k, on, label, sub, act) => `<label class="switch"><input type="checkbox" data-act-change="${act || "spv-set"}" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  SETTINGS_SECTIONS.push({ id: "spv-add", title: () => T("setTitle"), html: () => `${sw("spvReparse", S.settings.spvReparse !== false, T("setReparse"), T("setReparseSub"))}${sw("spvAddTop", addTop(), T("setTop"))}
    <div class="fl-grid"><label class="lbl">${esc(T("setEst"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstTask" value="${esc(S.settings.spvEstTask || "")}"></label><label class="lbl">${esc(T("setEstSub"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstSub" value="${esc(S.settings.spvEstSub || "")}"></label></div><p class="muted spv-small">${esc(T("setEstHint"))}</p>
    <label class="lbl">${esc(T("setNotesTpl"))}<textarea class="ctl" rows="3" data-act-change="spv-set-s" data-k="spvNotesTpl" placeholder="${esc(T("setNotesTplPh"))}">${esc(S.settings.spvNotesTpl || "")}</textarea></label>` });
  SETTINGS_SECTIONS.push({ id: "spv-rem", title: () => T("remTitle"), html: () => sw("spvRemOff", !!S.settings.spvRemOff, T("remOff"), T("remOffSub")) + `<label class="lbl">${esc(T("setTrack"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvTrackRemind" value="${esc(S.settings.spvTrackRemind || "")}"></label><p class="muted spv-small">${esc(T("setTrackSub"))}</p>` });
  SETTINGS_SECTIONS.push({ id: "spv-bm", title: () => T("bmSettings"), html: () => `<p><a class="btn sm spv-bm-link" href="${esc(bookmarkletCode())}" data-act="spv-bm-noop" draggable="true">${ic("plus")}${esc(T("bmDrag"))}</a></p><p class="muted spv-small">${esc(T("bmHelp"))}</p>` });
  ACT["spv-set"] = el => { const k = el.dataset.k; S.settings[k] = k === "spvReparse" ? !!el.checked : !!el.checked; saveSettings(); if (k === "spvRemOff" && typeof renderAlerts === "function") renderAlerts(); };
  ACT["spv-set-s"] = el => { S.settings[el.dataset.k] = el.value.trim() ? el.value : null; saveSettings(); };
  ACT["spv-set-n"] = el => { const v = Math.max(0, Math.round(+el.value || 0)); S.settings[el.dataset.k] = v || null; saveSettings(); };

  /* ---------- styles ---------- */
  addStyle(`
  .spv-small{font-size:12px}
  .spv-qa-bar{display:none;flex-direction:column;gap:6px;margin:-4px 0 8px}
  .spv-qa-bar.on{display:flex}
  .spv-qa-btns{display:flex;flex-wrap:wrap;gap:2px}
  .spv-qa-btns .icon-btn{position:relative}
  .spv-qa-btns .icon-btn.on{background:var(--accent-soft);color:var(--accent)}
  .spv-n{position:absolute;right:1px;bottom:0;font-size:9px;color:var(--muted);font-family:var(--f-mono)}
  .spv-qa-chips,.spv-chips{display:flex;flex-wrap:wrap;gap:6px}
  .spv-x{border:0;background:none;color:inherit;padding:0 0 0 4px;cursor:pointer;display:inline-flex;align-items:center}
  .spv-x .i{width:12px;height:12px}
  .spv-qa-note{width:100%;min-height:52px}
  .spv-qa-res{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:10px;background:var(--surface);overflow:hidden}
  .spv-res{display:flex;justify-content:space-between;gap:10px;text-align:left;border:0;background:none;padding:8px 10px;color:var(--fg);cursor:pointer;min-width:0}
  .spv-res span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .spv-res.on,.spv-res:hover{background:var(--accent-soft)}
  .spv-qa-res p{margin:8px 10px}
  .spv-dates{list-style:none;margin:4px 0 8px;padding:0;display:flex;flex-direction:column;gap:4px}
  .spv-dates li{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .spv-dates .mono{min-width:110px}
  .spv-tpl{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:8px}
  .spv-tpl .spv-wide{grid-column:1/-1}
  .spv-rep,.spv-ckd{margin-top:6px}
  .spv-ck-items{display:flex;flex-direction:column;gap:4px;margin:6px 0}
  .spv-ck-item{display:flex;gap:8px;align-items:flex-start;font-size:14px}
  .spv-est{color:var(--muted)}
  .spv-ac{display:flex;flex-direction:column;margin-top:4px;border:1px solid var(--line);border-radius:10px;background:var(--surface);box-shadow:var(--shadow);max-height:220px;overflow:auto;position:relative;z-index:5}
  .spv-ac-o{display:flex;justify-content:space-between;gap:12px;border:0;background:none;text-align:left;padding:6px 10px;color:var(--fg);font-family:var(--f-mono);font-size:13px;cursor:pointer}
  .spv-ac-o.on,.spv-ac-o:hover{background:var(--accent-soft)}
  .spv-kbq{padding:0 10px 6px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .spv-kb-note{margin:0 0 8px;display:flex;align-items:center;gap:6px}
  .spv-kbf .lbl{flex:1 1 auto}
  .spv-skip{position:absolute;left:8px;top:-60px;z-index:1000;background:var(--accent);color:var(--accent-ink);padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:600}
  .spv-skip:focus{top:8px}
  .spv-trash{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between}
  .spv-wl-tags{margin-top:14px}
  .spv-rec td{vertical-align:top}
  .spv-home{margin:0 0 12px}
  .spv-greet{font-family:var(--f-display);font-size:20px;margin:0 0 6px}
  .spv-recent{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .spv-bell.on{color:var(--accent)}
  .spv-bell.on::after{content:"";position:absolute;width:7px;height:7px;border-radius:50%;background:var(--p1);margin:-10px 0 0 10px}
  .spv-notes{list-style:none;padding:0;margin:0 0 12px;display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow:auto}
  .spv-notes li.unread b,.spv-notes li.unread a{font-weight:700}
  `);
})();
