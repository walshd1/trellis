/* Project Gantt view and the cross-project Timeline, the part loaded on first use (split out of js/projects/project-pages.js for
 * the start-up weight; prefix pj / tl, strings timeline.*): the Gantt rows (dated tasks with their subtasks, undated list), bars
 * with move / resize handles and dependency arrows, today and weekend marks, bar dragging by whole days (pointer, touch tap,
 * double-click to open), and the Timeline page (projects by area as bars over a day / week / month zoom, their tasks, today line,
 * scroll kept across redraws).
 * Loads lazily (lazy, loaded by js/projects/project-pages.js Lazy.group("gantt")), not at start-up: on the first draw of a Gantt
 * view or the Timeline, or when the browser is idle. project-pages.js keeps the routes, the sidebar entry, the gantt and timeline
 * ACTs, span / projectSpan / ganttRange / ganttApply (ProjectUI) and stubs at the old places of ganttHTML, timelineHTML,
 * centerTimeline and bindGantt; shared helpers come from ProjectUI._gh.
 * A project's Gantt has a day / week / month zoom of its own (30, 12 or 4 px per day), kept on the view as ganttZoom
 * (action pj-gzoom); files that draw over a Gantt ask dayW(root) for the px per day.
 * Exposes: ProjectUI._gantt = {ganttHTML, ganttRows, timelineHTML, centerTimeline, bindGantt, dayW}.
 * Tests: test/industry-gaps.smoke.js (IG-04: milestone diamonds; IG-07: dependency conflicts), test/ui-project.smoke.js, test/sp-vik.smoke.js, test/wave9-ui.smoke.js. */
"use strict";
(() => {
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  const { DW, RH, PT, shownTasks, ganttApply, ganttRange, projectSpan, span, tlState, ui } = window.ProjectUI._gh;
  const PRIO_COLOR = p => (p >= 4 ? "var(--p1)" : p === 3 ? "var(--p2)" : p === 2 ? "var(--p3)" : null);
  /** A Gantt bar's colour: the task's colour, its priority colour, the project's colour, else the accent. */
  function barColor(t, R) { const p = S.projects[t.projectId]; return t.color || PRIO_COLOR(t.priority || 0) || (R.kind === "project" ? R.o.color : p && p.color) || "var(--accent)"; }

  /** The Gantt rows: dated tasks with their subtasks nested under them (depth), sorted by start; undated tasks listed separately. */
  function ganttRows(R, v, tasks) {
    const shown = shownTasks(R, v, tasks);
    let dated = shown.filter(span), undated = shown.filter(t => !span(t));
    const ids = new Set(dated.map(t => t.id));
    const kidsOf = t => (t.relations || []).filter(r => r.kind === "subtask" && ids.has(r.taskId) && r.taskId !== t.id).map(r => S.tasks[r.taskId]).filter(Boolean);
    // An undated parent whose subtasks have dates still heads their group, with a summary bar over the subtasks' span.
    const undatedParents = undated.filter(t => kidsOf(t).length);
    if (undatedParents.length) { undatedParents.forEach(t => ids.add(t.id)); dated = dated.concat(undatedParents); undated = undated.filter(t => !ids.has(t.id)); }
    const child = new Set(); dated.forEach(t => kidsOf(t).forEach(k => child.add(k.id)));
    const startOf = t => (span(t) || extent(t) || { s: "9999-12-31" }).s;
    const order = (a, b) => startOf(a).localeCompare(startOf(b)) || (a.createdAt || 0) - (b.createdAt || 0);
    const rows = [], seen = new Set();
    const hide = t => { if (seen.has(t.id)) return; seen.add(t.id); kidsOf(t).forEach(hide); };
    const extent = (t, vis = new Set()) => { if (vis.has(t.id)) return null; vis.add(t.id); let s = span(t); s = s && { s: s.s, e: s.e }; kidsOf(t).forEach(k => { const x = extent(k, vis); if (x) s = s ? { s: x.s < s.s ? x.s : s.s, e: x.e > s.e ? x.e : s.e } : x; }); return s; };
    const walk = (t, depth) => {
      if (seen.has(t.id)) return; seen.add(t.id);
      const kids = kidsOf(t).filter(k => !seen.has(k.id)).sort(order);
      const key = `g-${v.id}-${t.id}`, open = S.ui.expanded[key] !== false;
      rows.push({ t, depth, group: kids.length > 0, key, open, ext: kids.length ? extent(t) : null });
      kids.forEach(k => (open ? walk(k, depth + 1) : hide(k)));
    };
    dated.filter(t => !child.has(t.id)).sort(order).forEach(t => walk(t, 0));
    dated.filter(t => !seen.has(t.id)).sort(order).forEach(t => walk(t, 0)); // cycles
    return { rows, undated };
  }

  /** A project's bar on the timeline at its span (or an off-screen marker with the start date when outside the range). */
  function projBarHTML(p, sp, pos, cls = "") {
    const g = pos(sp.s, sp.e);
    if (!g.visible) return html`<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${fmtDate(sp.s)}</span>`;
    return html`<div class="g-pbar ${cls}" data-gpbar="${p.id}" style="left:${g.left}px;width:${g.width}px;--bc:${p.color || areaColor(p.areaId) || "var(--accent)"}" title="${p.name} · ${fmtDate(sp.s)}${sp.e !== sp.s ? " → " + fmtDate(sp.e) : ""}${sp.own ? "" : " (span inferred from its tasks)"}"><span class="g-lbl">${p.name}</span></div>`;
  }
  /** The milestones of a project (project.milestones, js/plane/milestones.js) as diamonds on its row: one per dated milestone in
   *  range, its name, date and progress in the title, marked late when its date passed with work left. dw is the day width. */
  function msMarksHTML(p, pos, dw) {
    return (p.milestones || []).filter(m => m.date).map(m => { const g = pos(m.date, m.date); if (!g.visible) return "";
      const pr = Plane.msProgress ? Plane.msProgress(m) : null;
      return html`<span class="g-ms ${pr && pr.late ? "late" : ""}" data-gms="${m.id}" style="left:${g.left + dw / 2}px" title="${m.name} · ${fmtDate(m.date)}${pr ? ` · ${pr.done}/${pr.total}` : ""}"></span>`; });
  }
  const hasMs = p => (p.milestones || []).some(m => m.date);
  const G_ZOOM = { day: DW, week: 12, month: 4 }; // a project Gantt's zoom: px per day
  /** The zoom of a Gantt view: "day" unless the view's ganttZoom says "week" or "month". */
  const zoomOf = v => (v && Object.hasOwn(G_ZOOM, v.ganttZoom) ? v.ganttZoom : "day");
  /** The px per day of the Gantt drawn inside an element (its .g-body carries --dw); the add-ons that draw over a Gantt ask this. */
  const dayW = root => { const b = root && root.querySelector(".g-body"); return (b && parseFloat(b.style.getPropertyValue("--dw"))) || DW; };
  // Zoom buttons of a project's Gantt: the choice is kept on the view (ganttZoom)
  ACT["pj-gzoom"] = el => { const c = ProjectUI.ctxOf(el); if (!c || !c.view || !Object.hasOwn(G_ZOOM, el.dataset.v)) return; c.view.ganttZoom = el.dataset.v; c.save(); };
  /** The Gantt view: day and month header, weekend and today marks, bars with move / resize handles and dependency arrows, the undated list and the range controls. */
  function ganttHTML(R, v, tasks) {
    const T = today(), { from, to, n } = ganttRange(v), zoom = zoomOf(v), dw = G_ZOOM[zoom];
    const { rows, undated } = ganttRows(R, v, tasks);
    const W = n * dw, idx = {};
    const days = [], months = []; let m0 = null, mStart = 0;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d), wk = dt.getDay() === 0 || dt.getDay() === 6;
      if (zoom === "day") days.push(html`<div class="g-day ${wk ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * dw}px">${dt.getDate()}</div>`);
      else if (zoom === "week" && dt.getDay() === calWeekStart()) days.push(html`<div class="g-day g-wkd" style="left:${i * dw}px;width:${7 * dw}px">${dt.getDate()}</div>`); // week: the first day of each week; month: the month names alone
      const mk = d.slice(0, 7);
      if (mk !== m0 || i === n - 1) {
        const endI = mk !== m0 ? i : i + 1;
        if (m0) months.push(html`<div class="g-month" style="left:${mStart * dw}px;width:${(endI - mStart) * dw}px">${parseYmd(m0 + "-01").toLocaleDateString(undefined, { month: "short", year: "numeric" })}</div>`);
        if (mk !== m0) { m0 = mk; mStart = i; if (i === n - 1) months.push(html`<div class="g-month" style="left:${i * dw}px;width:${dw}px"></div>`); }
      }
    }
    const pos = (s, e) => { const a = diffDays(from, s), b = diffDays(from, e); return { a, b, left: a * dw, width: (b - a + 1) * dw, visible: b >= 0 && a <= n - 1 }; };
    const body = [];
    rows.forEach((r, i) => {
      idx[r.t.id] = i;
      const t = r.t, sp = span(t), done = isDoneStatus(t), pct = done ? 100 : t.percent || 0;
      let bar = html``;
      if (r.group && r.ext) {
        const g = pos(r.ext.s, r.ext.e);
        if (g.visible) bar = html`<div class="g-sum" style="left:${g.left}px;width:${g.width}px;--bc:${barColor(t, R)}" title="${t.title} · ${fmtDate(r.ext.s)} → ${fmtDate(r.ext.e)}" data-gsum="${t.id}"></div>`;
      } else {
        const g = pos(sp.s, sp.e);
        if (g.visible) bar = html`<div class="g-bar ${sp.fade ? "fade-" + sp.fade : ""} ${done ? "done" : ""}" data-gbar="${t.id}" style="left:${g.left}px;width:${g.width}px;--bc:${barColor(t, R)}" title="${t.title} · ${fmtDate(sp.s)}${sp.e !== sp.s ? " → " + fmtDate(sp.e) : ""}${sp.fade ? " (open-ended)" : ""}. Drag to move, drag the right edge to resize, double-click to open."><i style="width:${pct}%"></i><span class="g-lbl">${t.title}</span>${R.ro ? "" : html`<b class="g-rs" data-grs aria-hidden="true"></b>`}</div>`;
        else bar = html`<span class="g-off ${diffDays(from, sp.s) < 0 ? "l" : "r"}">${diffDays(from, sp.s) < 0 ? "◂" : "▸"} ${fmtDate(sp.s)}</span>`;
      }
      body.push(html`<div class="g-row ${r.group ? "g-group" : ""}"><div class="g-name" style="padding-left:${8 + r.depth * 14}px">${r.group ? html`<button class="twisty ${r.open ? "open" : ""}" data-act="pj-twist" data-v="${r.key}" aria-label="Toggle subtasks">${icH("arrowr")}</button>` : ""}<button class="g-open ${done ? "is-done" : ""}" data-act="open" data-id="${t.id}" title="${t.title}">${t.title || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`);
    });
    // relation arrows (precedes / blocking) as elbow lines; one whose follower starts too soon is marked (js/plane/dep-dates.js, once loaded)
    const conf = (a, b, rel) => !!Plane.depConflict && Plane.depConflict(a, b, rel);
    const paths = [];
    rows.forEach(r => (r.t.relations || []).forEach(rel => {
      if (rel.kind !== "precedes" && rel.kind !== "blocking") return;
      const j = idx[rel.taskId]; if (j == null) return;
      const A = rows[idx[r.t.id]], B = rows[j];
      const sa = A.group && A.ext ? A.ext : span(A.t), sb = B.group && B.ext ? B.ext : span(B.t);
      const x1 = (diffDays(from, sa.e) + 1) * dw, y1 = idx[r.t.id] * RH + RH / 2, x2 = diffDays(from, sb.s) * dw, y2 = j * RH + RH / 2;
      const mx = x1 + 8;
      paths.push(html`<path d="M${x1} ${y1} H${mx} V${y2} H${Math.max(x2 - 1, mx - 6)}" class="g-arrow ${rel.kind}${conf(A.t, B.t, rel) ? " conflict" : ""}" marker-end="url(#gah-${v.id})"><title>${Engine.RELATIONS[rel.kind].label}${conf(A.t, B.t, rel) ? " · " + LX("plx.dep.conflict", "Date conflict") : ""}</title></path>`);
    }));
    const todayI = diffDays(from, T);
    const ctl = html`<div class="filters pj-toolbar g-ctl"><label class="lbl">From <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="from" value="${from}"></label><label class="lbl">To <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="to" value="${to}"></label><span class="seg sm g-zoom" role="group" aria-label="${PT("timeline.zoom", "Zoom")}">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => html`<button type="button" class="${zoom === k ? "on" : ""}" data-act="pj-gzoom" data-v="${k}" aria-pressed="${zoom === k}">${PT("timeline." + k, l)}</button>`)}</span><label class="lbl pj-check"><input type="checkbox" data-act-change="pj-gundated" ${v.showUndated ? "checked" : ""}> Show tasks without dates</label>${Plane.depConflict && !R.ro ? html`<label class="lbl pj-check g-dep"><input type="checkbox" data-act-change="dep-shift" ${S.settings.depShift ? "checked" : ""}> ${LX("plx.dep.shift", "Move the tasks that follow too")}</label>` : ""}</div>`;
    const psp = R.kind === "project" ? projectSpan(R.o, tasks) : null;
    const prow = psp || (R.kind === "project" && hasMs(R.o)) ? html`<div class="g-row g-prow"><div class="g-name"><span class="g-pname" title="${R.o.name}">${icH("folder")}${R.o.name}</span></div><div class="g-track" style="width:${W}px">${psp ? projBarHTML(R.o, psp, pos) : ""}${msMarksHTML(R.o, pos, dw)}</div></div>` : "";
    const h = [ctl, html`<div class="g-wrap"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">Task</div><div class="g-scale" style="width:${W}px"><div class="g-months">${months}</div><div class="g-days">${days}</div></div></div>${prow}
      <div class="g-body" style="--dw:${dw}px">${body.length ? body : html`<div class="g-row"><div class="g-name muted">No dated tasks</div><div class="g-track" style="width:${W}px"></div></div>`}
        <svg class="g-arrows" width="${W}" height="${Math.max(1, rows.length) * RH}" aria-hidden="true"><defs><marker id="gah-${v.id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" class="g-ah"/></marker></defs>${paths}</svg>
        ${todayI >= 0 && todayI < n ? html`<div class="g-today" style="left:calc(var(--gn) + ${todayI * dw + dw / 2}px)" title="Today"></div>` : ""}</div></div></div>`];
    const wd = PT("ix.withoutDates", "Without dates");
    if (v.showUndated) h.push(html`<div class="group"><div class="group-h">${wd}<span class="n">${undated.length}</span></div>${undated.length ? raw(listHTML(undated.sort(byDefault), { noProject: R.kind === "project" }, esc(wd))) : html`<p class="muted">Every task here has a date.</p>`}</div>`);
    if (R.kind === "project" && !R.ro) h.push(html`<form class="inline-add" data-form="pj-add-gantt"><input class="ctl" name="t" placeholder="+ Add a task starting today" aria-label="Add a task to the timeline"></form>`);
    return String(html`${h}`);
  }

  const TL_ZOOM = { day: { dw: 30, back: 14, ahead: 75 }, week: { dw: 9, back: 56, ahead: 240 }, month: { dw: 3, back: 150, ahead: 600 } };

  /** The Timeline page: projects by area as bars over the zoom's range (day, week or month), their tasks under open projects, today line and zoom buttons. */
  function timelineHTML() {
    const st = tlState(), z = TL_ZOOM[st.zoom] || TL_ZOOM.day, DWZ = z.dw, T = today();
    const from = addDays(T, -z.back), n = z.back + z.ahead + 1, W = n * DWZ;
    const pos = (s, e) => { const a = diffDays(from, s), b = diffDays(from, e); return { a, b, left: a * DWZ, width: Math.max(DWZ, (b - a + 1) * DWZ), visible: b >= 0 && a <= n - 1 }; };
    const open = t => !t.deletedAt && !t.cancelled && !isDoneStatus(t) && t.status !== "reference";
    const live = areaFiltered(all()).filter(open).filter(t => typeof tlStatusOk !== "function" || tlStatusOk(t)); // Timeline status filter (js/views/view-options.js)
    const projs = activeProjects().filter(p => p.status === "active" || p.status === "waiting" || p.status === "someday");
    const scale = []; let m0 = null;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d);
      if (d.slice(0, 7) !== m0) { m0 = d.slice(0, 7); scale.push(html`<div class="g-month" style="left:${i * DWZ}px">${dt.toLocaleDateString(undefined, { month: "short", year: "numeric" })}</div>`); }
      if (st.zoom === "day") scale.push(html`<div class="g-day ${dt.getDay() === 0 || dt.getDay() === 6 ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * DWZ}px">${dt.getDate()}</div>`);
      else if (st.zoom === "week" && dt.getDay() === (calWeekStart())) scale.push(html`<div class="g-day tl-wk" style="left:${i * DWZ}px">${dt.getDate()}</div>`);
    }
    const taskRow = t => { const sp = span(t); const g = pos(sp.s, sp.e); const p = S.projects[t.projectId];
      const bar = g.visible ? html`<div class="g-bar tl-bar ${sp.fade ? "fade-" + sp.fade : ""} ${sp.s === sp.e && sp.fade ? "tl-mark" : ""}" data-tlbar="${t.id}" data-drag="tl" data-id="${t.id}" style="left:${g.left}px;width:${g.width}px;--bc:${t.color || (p && (p.color || areaColor(p.areaId))) || areaColor(t.areaId) || "var(--accent)"}" title="${t.title} · ${fmtDate(sp.s)}${sp.e !== sp.s ? " → " + fmtDate(sp.e) : ""}"><span class="g-lbl">${t.title}</span><span class="tl-rs" data-tlrs aria-hidden="true"></span></div>`
        : html`<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${fmtDate(sp.s)}</span>`;
      return html`<div class="g-row" data-tlrow="${t.id}"><div class="g-name" style="padding-left:22px"><button class="g-open" data-act="open" data-id="${t.id}" data-tlkey="${t.id}" title="${t.title}${typeof tlStatusOk === "function" ? " (Alt+Up/Down to reorder)" : ""}">${t.title || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`; };
    const order = (a, b) => (typeof tlStatusOk === "function" ? (a.order ?? 1e9) - (b.order ?? 1e9) : 0) || span(a).s.localeCompare(span(b).s) || (a.createdAt || 0) - (b.createdAt || 0); // Mindwtr: the Timeline shares the project's manual order
    const body = []; let any = false;
    projs.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).forEach(p => {
      const ts = live.filter(t => t.projectId === p.id && span(t)).sort(order); const psp = projectSpan(p, all().filter(t => t.projectId === p.id));
      if (!psp && !ts.length && !hasMs(p)) return; any = true;
      body.push(html`<div class="g-row g-prow" data-tlprow="${p.id}"><div class="g-name"><button class="g-open g-pname" data-act="nav" data-route="project-${p.id}" data-tlpkey="${p.id}" title="${p.name}">${icH("folder")}${p.name}</button></div><div class="g-track" style="width:${W}px">${psp ? projBarHTML(p, psp, pos) : ""}${msMarksHTML(p, pos, DWZ)}</div></div>`, ts.map(taskRow));
    });
    const loose = live.filter(t => (!t.projectId || !projs.some(p => p.id === t.projectId)) && span(t)).sort(order);
    if (loose.length) { any = true; body.push(html`<div class="g-row g-prow"><div class="g-name"><span class="g-pname muted">${PT("timeline.noProject", "No project")}</span></div><div class="g-track" style="width:${W}px"></div></div>`, loose.map(taskRow)); }
    const ti = diffDays(from, T);
    const ctl = html`<div class="filters pj-toolbar tl-ctl"><span class="seg sm" role="group" aria-label="${PT("timeline.zoom", "Zoom")}">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => html`<button type="button" class="${st.zoom === k ? "on" : ""}" data-act="tl-zoom" data-v="${k}" aria-pressed="${st.zoom === k}">${PT("timeline." + k, l)}</button>`)}</span><button type="button" class="btn sm" data-act="tl-today">${PT("timeline.today", "Today")}</button>${raw(typeof tlExtraCtlHTML === "function" ? tlExtraCtlHTML() : "")}</div>`;
    if (!any) return String(ctl) + emptyHTML("gantt", PT("timeline.emptyT", "Nothing dated yet"), PT("timeline.empty", "Give a project a start or due date, or give tasks dates, and they show up here."));
    return String(html`${ctl}<div class="g-wrap tl-wrap" data-tl data-zoom="${st.zoom}"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">${PT("timeline.corner", "Project / task")}</div><div class="g-scale tl-scale" style="width:${W}px">${scale}</div></div>
      <div class="g-body" style="--dw:${DWZ}px">${body}<div class="g-today" data-x="${ti * DWZ + DWZ / 2}" style="left:calc(var(--gn) + ${ti * DWZ + DWZ / 2}px)" title="Today"></div></div></div></div>`);
  }

  /** Keep the timeline's scroll position across redraws (bound once), or scroll today into the middle on first show / when forced. */
  function centerTimeline(force) {
    const st = tlState(), w = $("#viewBody [data-tl]"); if (!w) return;
    if (!w.dataset.bound) { w.dataset.bound = 1; w.addEventListener("scroll", () => { st.scroll = w.scrollLeft; }, { passive: true }); }
    if (!st.center && !force) { if (st.scroll != null) w.scrollLeft = st.scroll; return; } // keep the position across re-renders
    const line = w.querySelector(".g-today"); if (!line) return;
    const gn = parseFloat(getComputedStyle(w).getPropertyValue("--gn")) || 180;
    w.scrollLeft = Math.max(0, (+line.dataset.x || 0) - (w.clientWidth - gn) / 2);
    st.center = false; st.scroll = w.scrollLeft;
  }

  const ganttTap = { id: null, at: 0 };
  /** Gantt bars: double-click opens the task, pointer drag moves or resizes it by whole days (ganttApply), a tap on touch opens it. */
  function bindGantt(root) {
    root.querySelectorAll("[data-gbar]").forEach(bar => {
      bar.addEventListener("dblclick", () => { if (S.openId !== bar.dataset.gbar) openDrawer(bar.dataset.gbar); });
      bar.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const mode = e.target.closest("[data-grs]") ? "resize" : "move";
        const x0 = e.clientX, left0 = parseFloat(bar.style.left), w0 = parseFloat(bar.style.width), DW = dayW(bar.closest(".g-wrap")); // px per day at this Gantt's zoom
        let days = 0;
        S.dragging = true; bar.classList.add("dragging");
        try { bar.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone already */ }
        const mv = ev => {
          days = Math.round((ev.clientX - x0) / DW);
          if (mode === "move") bar.style.left = left0 + days * DW + "px";
          else { days = Math.max(days, -Math.round(w0 / DW) + 1); bar.style.width = w0 + days * DW + "px"; }
        };
        const up = () => {
          bar.removeEventListener("pointermove", mv); bar.removeEventListener("pointerup", up); bar.removeEventListener("pointercancel", up);
          S.dragging = false; bar.classList.remove("dragging");
          const id = bar.dataset.gbar;
          if (!days) {
            // A click, not a drag: leave the bar in the DOM (a re-render would swallow the browser's dblclick) and detect
            // the double-click here, since the second press may land on a freshly rendered bar.
            const now = Date.now();
            if (ganttTap.id === id && now - ganttTap.at < 450) { ganttTap.id = null; openDrawer(id); } else { ganttTap.id = id; ganttTap.at = now; }
            return;
          }
          ganttTap.id = null;
          if (!ganttApply(id, mode, days)) renderBody();
        };
        bar.addEventListener("pointermove", mv); bar.addEventListener("pointerup", up); bar.addEventListener("pointercancel", up);
        e.preventDefault();
      });
    });
  }

  window.ProjectUI._gantt = { ganttHTML, ganttRows, timelineHTML, centerTimeline, bindGantt, dayW };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/projects/project-pages.js, js/views/view-options.js until 2026-12).
addStyle(`
  /* gantt */
  .g-wrap{--gn:180px;overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface);-webkit-overflow-scrolling:touch}
  @media (max-width:600px){.g-wrap{--gn:120px}}
  .g-grid{position:relative}
  .g-corner{flex:0 0 var(--gn);width:var(--gn);position:sticky;left:0;background:var(--surface-2);z-index:4;padding:6px 8px;font-weight:600;font-size:12px;display:flex;align-items:flex-end;border-right:1px solid var(--line)}
  .g-months{position:relative;height:20px}
  .g-days{position:relative;height:24px}
  .g-day{position:absolute;top:0;width:30px;height:24px;font-size:10.5px;text-align:center;line-height:24px;color:var(--muted);font-variant-numeric:tabular-nums}
  .g-day.g-wkd{text-align:start;box-sizing:border-box;padding-inline-start:3px;border-inline-start:1px solid var(--line);overflow:hidden}
  .g-day.wk{background:color-mix(in srgb,var(--line) 45%,transparent)}
  .g-day.today{color:var(--accent);font-weight:700}
  .g-body{position:relative}
  .g-group .g-open{font-weight:650}
  .g-track{position:relative;flex:none;background-image:repeating-linear-gradient(to right,transparent 0 29px,color-mix(in srgb,var(--line) 55%,transparent) 29px 30px)}
  .g-rs{position:absolute;right:0;top:0;bottom:0;width:8px;cursor:ew-resize}
  .g-rs:hover{background:color-mix(in srgb,var(--bc) 60%,transparent)}
  .g-prow{height:38px;background:color-mix(in srgb,var(--surface-2) 60%,transparent)}
  .g-prow .g-name{background:var(--surface-2);font-weight:600}
  .g-pname{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 8px;font:inherit;font-weight:600;background:none;border:0;color:var(--fg);cursor:pointer;text-align:left}
  .g-ms{position:absolute;top:50%;width:14px;height:14px;transform:translate(-50%,-50%) rotate(45deg);background:var(--accent);border:2px solid var(--surface);z-index:3}.g-ms.late{background:var(--p1)}
  .g-pbar{position:absolute;top:7px;height:24px;border-radius:5px;background:var(--bc);color:var(--surface);display:flex;align-items:center;overflow:hidden;z-index:1;box-shadow:0 1px 0 color-mix(in srgb,var(--bc) 60%,#000)}
  .g-pbar .g-lbl{color:var(--surface);font-weight:600;padding:0 8px;font-size:12px;white-space:nowrap}
  .tl-scale{position:relative;height:40px}
  .tl-scale .g-month{top:2px;width:auto;border-left:1px solid var(--line);padding-left:4px;white-space:nowrap}
  .tl-scale .tl-wk{width:auto;border-left:1px solid var(--line);padding-left:2px}
  .tl-wrap[data-zoom="week"] .g-track,.tl-wrap[data-zoom="month"] .g-track{background-image:none}
  .tl-bar.tl-mark{min-width:10px;border-radius:50%}
  .g-sum{position:absolute;top:13px;height:8px;background:var(--bc);border-radius:2px}
  .g-sum::before,.g-sum::after{content:"";position:absolute;top:-3px;width:12px;height:12px;background:var(--bc);transform:rotate(45deg)}
  .g-sum::before{left:-6px}
  .g-sum::after{right:-6px}
  .g-off{position:absolute;top:9px;font-size:11px;color:var(--muted)}
  .g-off.l{left:4px}
  .g-off.r{right:4px}
  .g-arrows{position:absolute;top:0;left:var(--gn);pointer-events:none;overflow:visible;z-index:2}
  .g-arrow{fill:none;stroke:var(--muted);stroke-width:1.5;pointer-events:stroke}
  .g-arrow.blocking{stroke:var(--p1)}
  .g-arrow.conflict{stroke:var(--p1);stroke-width:2.5;stroke-dasharray:5 3}
  .g-ah{fill:var(--muted)}
  .g-today{position:absolute;top:0;bottom:0;width:2px;background:var(--p1);opacity:.7;z-index:2;pointer-events:none}
  [data-tl] .tl-rs{position:absolute;right:0;top:0;bottom:0;width:8px;cursor:ew-resize;border-radius:0 6px 6px 0}
  [data-tl] .tl-rs:hover{background:rgba(0,0,0,.15)}
`);
