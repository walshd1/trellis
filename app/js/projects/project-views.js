/* Project pages: filter bar, calendar layout, note lists (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: vx-pc-nav, vx-add-view, new-note-list, note-list-toggle, task-to-note, note-to-task. Registers: AFTER
 *   ×2, ROW_META, MODAL_AFTER, Pipes: modal:html, Layers: body:project, routeMeta.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, $all, VT, applyVx, barHTML, cardHTML, curRoute, dayColHTML, icn } = W._h;
  /* ======================================================================
     Project pages: bar (filters, calendar layout), calendar view (Todoist 54), note lists (TickTick 12/42)
     ====================================================================== */
  const projView = p => (p.views || []).find(v => v.id === p.viewId) || (p.views || [])[0];
  /** A project's calendar layout: the month grid from the week start with the project's filtered tasks on their days, and month navigation. */
  function projectCalHTML(p) {
    S.ui.vxPCal = S.ui.vxPCal || {}; const T = today(); const cur = S.ui.vxPCal[p.id] || T.slice(0, 7);
    const [y, m] = cur.split("-").map(Number); const first = ymd(new Date(y, m - 1, 1)); const ws = calWeekStart();
    const start = addDays(first, -((parseYmd(first).getDay() - ws + 7) % 7));
    const ts = applyVx(all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference"), "vx-project");
    const dayOf = t => upcomingDay(t, T) || (t.due ? dateOf(t.due) : t.planned ? dateOf(t.planned) : t.start ? dateOf(t.start) : null);
    const by = {}; const undated = []; ts.forEach(t => { const d = dayOf(t); if (d) (by[d] = by[d] || []).push(t); else undated.push(t); });
    const wd = Array.from({ length: 7 }, (_, i) => parseYmd(addDays(start, i)).toLocaleDateString(undefined, { weekday: "short" }));
    let cells = ""; for (let i = 0; i < 42; i++) { const d = addDays(start, i); const its = (by[d] || []).sort(byDefault); cells += `<div class="vx-pc-cell ${d.slice(0, 7) !== cur ? "out" : ""} ${d === T ? "is-today" : ""}" data-vx-col data-vx-day="${d}" aria-label="${esc(fmtDate(d))}"><span class="vx-pc-d">${+d.slice(8)}</span>${its.map(t => cardHTML(t, { day: d, noProject: true })).join("")}</div>`; }
    const title = parseYmd(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return `<div class="vx-pcal"><div class="filters vx-bar"><button class="icon-btn" data-act="vx-pc-nav" data-v="-1" aria-label="${esc(VT("prevMonth", "Previous month"))}">‹</button><b class="vx-pc-title">${esc(title)}</b><button class="icon-btn" data-act="vx-pc-nav" data-v="1" aria-label="${esc(VT("nextMonth", "Next month"))}">›</button><button class="btn sm" data-act="vx-pc-nav" data-v="0">${esc(VT("today", "Today"))}</button><span class="muted vx-hint">${esc(VT("pcalHint", "Drag a task to a day to plan it; drop it on No date to clear its planned date."))}</span></div>
      <div class="vx-pc-wrap"><div class="vx-pc-grid">${wd.map(x => `<div class="vx-pc-wd">${esc(x)}</div>`).join("")}${cells}</div></div>
      <div class="vx-cols vx-pc-tray">${dayColHTML(null, undated.sort(byDefault), { title: VT("noDate", "No date"), tray: true, empty: VT("allDated", "Every open task has a date.") })}</div></div>`;
  }
  ACT["vx-pc-nav"] = (el, e, c) => { const pid = curRoute().slice(8); S.ui.vxPCal = S.ui.vxPCal || {}; const cur = S.ui.vxPCal[pid] || today().slice(0, 7); const [y, m] = cur.split("-").map(Number); const v = +c.v; S.ui.vxPCal[pid] = !v ? today().slice(0, 7) : ymd(new Date(y, m - 1 + v, 1)).slice(0, 7); renderBody(); };
  ACT["vx-add-view"] = (el, e, c) => {
    const p = S.projects[curRoute().slice(8)]; if (!p) return;
    let v = (p.views || []).find(x => x.kind === c.v);
    if (!v) { v = { id: newId(), kind: c.v, title: c.v === "calendar" ? VT("calendar", "Calendar") : VT("notes", "Notes") }; p.views = (p.views || []).concat([v]); }
    p.viewId = v.id; saveProject(p); invalidateHeader(); render();
  };
  /** A note list project's cards: pinned first, then most recently changed, each with title and excerpt; an empty state when there are none. */
  function noteCardsHTML(p) {
    const ns = applyVx(all().filter(t => t.projectId === p.id && t.status !== "archived"), "vx-project").sort((a, b) => (VS(b, "pinned") ? 1 : 0) - (VS(a, "pinned") ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!ns.length) return emptyHTML("note", VT("noNotes", "No notes yet"), VT("noNotesSub", "Type a title above to add a note. Open it to write the note itself."));
    const plain = s => String(s || "").replace(/[#*_>`[\]()-]/g, " ").replace(/\s+/g, " ").trim();
    return `<div class="vx-notes">${ns.map(t => `<article class="vx-note card ${t.note ? "" : "is-task"}" data-act="open" data-id="${t.id}" tabindex="0"><h3>${VS(t, "pinned") ? icn("pin") : ""}${esc(t.title) || "<em>Untitled</em>"}</h3><p>${esc(plain(t.notes).slice(0, 220)) || `<span class="muted">${esc(VT("emptyNote", "Empty note"))}</span>`}</p><div class="hstack">${t.note ? `<button class="btn sm" data-act="note-to-task" data-id="${t.id}">${esc(VT("toTask", "Convert to task"))}</button>` : `<button class="btn sm" data-act="task-to-note" data-id="${t.id}">${esc(VT("toNote", "Convert to note"))}</button>`}</div></article>`).join("")}</div>`;
  }
  {
    Layers.add("body:project", (a, inner) => {
      const m = a[0]; const p = S.projects[m.pid]; if (!p) return inner([m]);
      const v = projView(p) || {};
      const hasCal = (p.views || []).some(x => x.kind === "calendar");
      const extra = (hasCal ? "" : `<button type="button" class="btn sm" data-act="vx-add-view" data-v="calendar">${ic("cal")}${esc(VT("calLayout", "Calendar"))}</button>`) + (p.noteList ? `<span class="chip">${ic("note")}${esc(VT("noteList", "Note list"))}</span>` : "");
      const bar = barHTML("project-" + p.id, extra);
      if (p.noteList && v.kind !== "calendar") return bar + noteCardsHTML(p);
      if (v.kind === "calendar") return bar + projectCalHTML(p);
      return bar + inner([m]);
    });
  }
  // project filter (all layouts): hide rows / cards that don't match
  AFTER.push(m => {
    if (!m || m.kind !== "project" || !activeFilterCount("vx-project")) return;
    const keep = new Set(applyVx(all(), "vx-project").map(t => t.id));
    $all("#viewBody .row[data-id], #viewBody .kb-card[data-id], #viewBody tr[data-id], #viewBody [data-gantt-id]").forEach(el => { const id = el.dataset.id || el.dataset.ganttId; if (id && S.tasks[id] && !keep.has(id)) el.hidden = true; });
  });
  // Note lists: a project whose tasks are notes; quick add makes notes there.
  { // Layers "routeMeta" (js/core/ui-base.js)
    Layers.add("routeMeta", (args, inner) => {
      const m = inner(args);
      if (!m || m.kind !== "project") return m;
      const p = S.projects[m.pid]; if (!p || !p.noteList) return m;
      const m2 = Object.create(m);
      Object.defineProperty(m2, "defaults", { get() { return { projectId: p.id, status: "reference", note: true }; } });
      Object.defineProperty(m2, "placeholder", { value: VT("notePh", "Add a note to {name}", { name: p.name }) });
      return m2;
    });
  }
  ACT["new-note-list"] = () => { const p = createProject({ name: VT("newNoteList", "Notes") }); p.noteList = true; saveProject(p); go("project-" + p.id); toast(VT("noteListMade", "Note list created. Rename it from the project menu.")); };
  ACT["note-list-toggle"] = () => { const p = S.projects[curRoute().slice(8)]; if (!p) return; p.noteList = !p.noteList; saveProject(p); invalidateHeader(); render(); };
  /** Turn task id into a note (reference, not focused), with Undo in the toast. */
  function toNote(id) { const t = S.tasks[id]; if (!t) return; const prev = { status: t.status, note: !!t.note }; updateTask(id, { note: true, status: "reference", focused: false }); toast(VT("convertedNote", "Converted to a note"), () => updateTask(id, prev)); }
  /** Turn note id back into a task (a reference becomes Next), with Undo in the toast. */
  function toTask(id) { const t = S.tasks[id]; if (!t) return; const prev = { status: t.status, note: !!t.note }; updateTask(id, { note: false, status: t.status === "reference" ? "next" : t.status }); toast(VT("convertedTask", "Converted to a task"), () => updateTask(id, prev)); }
  ACT["task-to-note"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); toNote(c.id || S.openId); };
  ACT["note-to-task"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); toTask(c.id || S.openId); };
  W.toNote = toNote; W.toTask = toTask;
  AFTER.push(m => {
    if (!m || m.kind !== "projects") return;
    const a = $1("#viewHead .vh-actions"); if (a && !a.querySelector('[data-act="new-note-list"]')) a.insertAdjacentHTML("afterbegin", `<button class="btn sm" data-act="new-note-list">${ic("note")}${esc(VT("newNoteListBtn", "New note list"))}</button>`);
  });
  ROW_META.push(t => (t.note ? `<span class="vx-notechip">${ic("note")}${esc(VT("note", "Note"))}</span>` : "") + (VS(t, "pinned") && isOpen(t) ? `<span class="vx-pinchip" title="${esc(VT("pinned", "Pinned"))}">${icn("pin")}</span>` : ""));
  // Views manager: offer Calendar as a view type
  Pipes.add("modal:html", html => {
    if (typeof html !== "string" || !html.includes("pj-addview") || html.includes('value="calendar"')) return html;
    const from = html.indexOf('<select class="ctl" name="kind"'), end = from < 0 ? -1 : html.indexOf("</select>", from);
    return end < 0 ? html : html.slice(0, end) + `<option value="calendar">${esc(VT("calendar", "Calendar"))}</option>` + html.slice(end);
  });
  /* The saved filter dialog's point-and-click builder: js/views/filter-builder.js, the "filterbuilder" Lazy group (no switch:
     part of the dialog; loaded when the browser is idle, or when the dialog first opens). Mounted at once once it is loaded. */
  Lazy.group("filterbuilder", { files: ["js/views/filter-builder.js", "js/views/view-subs.js"], eager: "idle", kb: 17, area: "views" });
  const mountFb = () => { try { W._h.mountBuilder(); } catch (e) { console.error(e); } };
  MODAL_AFTER.push(html => { if (typeof html === "string" && /data-form="pj-filter"/.test(html)) { if (Lazy.loaded("filterbuilder")) mountFb(); else Lazy.use("filterbuilder", mountFb); } });
  // Manage views: a Build filter button on each view filter, with the database's own properties (FULL-AFFINE row 77)
  const mountVb = () => { try { W._h.mountViewBuilders(); } catch (e) { console.error(e); } };
  MODAL_AFTER.push(html => { if (typeof html === "string" && /data-act-change="pj-v-filter"/.test(html)) { if (Lazy.loaded("filterbuilder")) mountVb(); else Lazy.use("filterbuilder", mountVb); } });
  Object.assign(W._h, { toNote, toTask });

  addStyle(`
  .vx-pcal{display:flex;flex-direction:column;gap:10px}.vx-pc-title{min-width:140px;text-align:center}
  .vx-pc-wrap{overflow-x:auto;max-width:100%}
  .vx-pc-grid{display:grid;grid-template-columns:repeat(7,minmax(96px,1fr));gap:4px;min-width:680px}
  .vx-pc-wd{font-size:12px;color:var(--muted);padding:2px 4px}
  .vx-pc-cell{min-height:92px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:4px;display:flex;flex-direction:column;gap:4px}
  .vx-pc-cell.out{opacity:.55}.vx-pc-cell.is-today{border-color:var(--accent)}.vx-pc-cell.vx-over{outline:2px dashed var(--accent)}
  .vx-pc-d{font-size:11px;color:var(--muted)}.vx-pc-cell .vx-card{padding:4px 6px}.vx-pc-cell .vx-card .row-meta{display:none}
  .vx-pc-tray .vx-col{flex:1 1 auto;width:auto;max-height:none}
  .vx-notes{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .vx-note{cursor:pointer;display:flex;flex-direction:column;gap:6px;min-width:0}.vx-note h3{margin:0;font-size:15px;display:flex;gap:6px;align-items:center}.vx-note p{margin:0;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .vx-notechip,.vx-pinchip{display:inline-flex;align-items:center;gap:3px}.vx-pinic .i,.vx-pinchip .i{width:12px;height:12px}
  `);
})();
