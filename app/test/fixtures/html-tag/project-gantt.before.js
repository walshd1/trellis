/* Fixture for app/test/html-tag.smoke.js (HT-70): js/projects/project-gantt.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Project Gantt view and the cross-project Timeline, the part loaded on first use (split out of js/projects/project-pages.js for
 * the start-up weight; prefix pj / tl, strings timeline.*): the Gantt rows (dated tasks with their subtasks, undated list), bars
 * with move / resize handles and dependency arrows, today and weekend marks, bar dragging by whole days (pointer, touch tap,
 * double-click to open), and the Timeline page (projects by area as bars over a day / week / month zoom, their tasks, today line,
 * scroll kept across redraws).
 * Loads lazily (lazy, loaded by js/projects/project-pages.js Lazy.group("gantt")), not at start-up: on the first draw of a Gantt
 * view or the Timeline, or when the browser is idle. project-pages.js keeps the routes, the sidebar entry, the gantt and timeline
 * ACTs, span / projectSpan / ganttRange / ganttApply (ProjectUI) and stubs at the old places of ganttHTML, timelineHTML,
 * centerTimeline and bindGantt; shared helpers come from ProjectUI._gh.
 * Exposes: ProjectUI._gantt = {ganttHTML, ganttRows, timelineHTML, centerTimeline, bindGantt}.
 * Tests: test/ui-project.smoke.js, test/sp-vik.smoke.js, test/wave9-ui.smoke.js. */
"use strict";
(() => {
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
    if (!g.visible) return `<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
    return `<div class="g-pbar ${cls}" data-gpbar="${esc(p.id)}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(p.color || areaColor(p.areaId) || "var(--accent)")}" title="${esc(p.name)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}${sp.own ? "" : " (span inferred from its tasks)"}"><span class="g-lbl">${esc(p.name)}</span></div>`;
  }
  /** The Gantt view: day and month header, weekend and today marks, bars with move / resize handles and dependency arrows, the undated list and the range controls. */
  function ganttHTML(R, v, tasks) {
    const T = today(), { from, to, n } = ganttRange(v);
    const { rows, undated } = ganttRows(R, v, tasks);
    const W = n * DW, idx = {};
    let days = "", months = "", m0 = null, mStart = 0;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d), wk = dt.getDay() === 0 || dt.getDay() === 6;
      days += `<div class="g-day ${wk ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * DW}px">${dt.getDate()}</div>`;
      const mk = d.slice(0, 7);
      if (mk !== m0 || i === n - 1) {
        const endI = mk !== m0 ? i : i + 1;
        if (m0) months += `<div class="g-month" style="left:${mStart * DW}px;width:${(endI - mStart) * DW}px">${esc(parseYmd(m0 + "-01").toLocaleDateString(undefined, { month: "short", year: "numeric" }))}</div>`;
        if (mk !== m0) { m0 = mk; mStart = i; if (i === n - 1) months += `<div class="g-month" style="left:${i * DW}px;width:${DW}px"></div>`; }
      }
    }
    const pos = (s, e) => { const a = diffDays(from, s), b = diffDays(from, e); return { a, b, left: a * DW, width: (b - a + 1) * DW, visible: b >= 0 && a <= n - 1 }; };
    let body = "";
    rows.forEach((r, i) => {
      idx[r.t.id] = i;
      const t = r.t, sp = span(t), done = isDoneStatus(t), pct = done ? 100 : t.percent || 0;
      let bar = "";
      if (r.group && r.ext) {
        const g = pos(r.ext.s, r.ext.e);
        if (g.visible) bar = `<div class="g-sum" style="left:${g.left}px;width:${g.width}px;--bc:${esc(barColor(t, R))}" title="${esc(t.title)} · ${esc(fmtDate(r.ext.s))} → ${esc(fmtDate(r.ext.e))}" data-gsum="${t.id}"></div>`;
      } else {
        const g = pos(sp.s, sp.e);
        if (g.visible) bar = `<div class="g-bar ${sp.fade ? "fade-" + sp.fade : ""} ${done ? "done" : ""}" data-gbar="${t.id}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(barColor(t, R))}" title="${esc(t.title)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}${sp.fade ? " (open-ended)" : ""}. Drag to move, drag the right edge to resize, double-click to open."><i style="width:${pct}%"></i><span class="g-lbl">${esc(t.title)}</span>${R.ro ? "" : `<b class="g-rs" data-grs aria-hidden="true"></b>`}</div>`;
        else bar = `<span class="g-off ${diffDays(from, sp.s) < 0 ? "l" : "r"}">${diffDays(from, sp.s) < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
      }
      body += `<div class="g-row ${r.group ? "g-group" : ""}"><div class="g-name" style="padding-left:${8 + r.depth * 14}px">${r.group ? `<button class="twisty ${r.open ? "open" : ""}" data-act="pj-twist" data-v="${esc(r.key)}" aria-label="Toggle subtasks">${ic("arrowr")}</button>` : ""}<button class="g-open ${done ? "is-done" : ""}" data-act="open" data-id="${t.id}" title="${esc(t.title)}">${esc(t.title) || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`;
    });
    // relation arrows (precedes / blocking) as elbow lines
    let paths = "";
    rows.forEach(r => (r.t.relations || []).forEach(rel => {
      if (rel.kind !== "precedes" && rel.kind !== "blocking") return;
      const j = idx[rel.taskId]; if (j == null) return;
      const A = rows[idx[r.t.id]], B = rows[j];
      const sa = A.group && A.ext ? A.ext : span(A.t), sb = B.group && B.ext ? B.ext : span(B.t);
      const x1 = (diffDays(from, sa.e) + 1) * DW, y1 = idx[r.t.id] * RH + RH / 2, x2 = diffDays(from, sb.s) * DW, y2 = j * RH + RH / 2;
      const mx = x1 + 8;
      paths += `<path d="M${x1} ${y1} H${mx} V${y2} H${Math.max(x2 - 1, mx - 6)}" class="g-arrow ${rel.kind}" marker-end="url(#gah-${esc(v.id)})"><title>${esc(Engine.RELATIONS[rel.kind].label)}</title></path>`;
    }));
    const todayI = diffDays(from, T);
    const ctl = `<div class="filters pj-toolbar g-ctl"><label class="lbl">From <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="from" value="${from}"></label><label class="lbl">To <input type="date" class="ctl sm" data-act-change="pj-grange" data-v="to" value="${to}"></label><span class="seg sm g-zoom" role="group" aria-label="${esc(PT("timeline.zoom", "Zoom"))}">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => `<button type="button" class="${(v.ganttZoom || "day") === k ? "on" : ""}" data-act="pj-gzoom" data-v="${k}" aria-pressed="${(v.ganttZoom || "day") === k}">${esc(PT("timeline." + k, l))}</button>`).join("")}</span><label class="lbl pj-check"><input type="checkbox" data-act-change="pj-gundated" ${v.showUndated ? "checked" : ""}> Show tasks without dates</label></div>`;
    const psp = R.kind === "project" ? projectSpan(R.o, tasks) : null;
    const prow = psp ? `<div class="g-row g-prow"><div class="g-name"><span class="g-pname" title="${esc(R.o.name)}">${ic("folder")}${esc(R.o.name)}</span></div><div class="g-track" style="width:${W}px">${projBarHTML(R.o, psp, pos)}</div></div>` : "";
    let h = ctl + `<div class="g-wrap"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">Task</div><div class="g-scale" style="width:${W}px"><div class="g-months">${months}</div><div class="g-days">${days}</div></div></div>${prow}
      <div class="g-body" style="--dw:${DW}px">${body || `<div class="g-row"><div class="g-name muted">No dated tasks</div><div class="g-track" style="width:${W}px"></div></div>`}
        <svg class="g-arrows" width="${W}" height="${Math.max(1, rows.length) * RH}" aria-hidden="true"><defs><marker id="gah-${esc(v.id)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" class="g-ah"/></marker></defs>${paths}</svg>
        ${todayI >= 0 && todayI < n ? `<div class="g-today" style="left:calc(var(--gn) + ${todayI * DW + DW / 2}px)" title="Today"></div>` : ""}</div></div></div>`;
    const wd = esc(PT("ix.withoutDates", "Without dates"));
    if (v.showUndated) h += `<div class="group"><div class="group-h">${wd}<span class="n">${undated.length}</span></div>${undated.length ? listHTML(undated.sort(byDefault), { noProject: R.kind === "project" }, wd) : `<p class="muted">Every task here has a date.</p>`}</div>`;
    if (R.kind === "project" && !R.ro) h += `<form class="inline-add" data-form="pj-add-gantt"><input class="ctl" name="t" placeholder="+ Add a task starting today" aria-label="Add a task to the timeline"></form>`;
    return h;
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
    let scale = "", m0 = null;
    for (let i = 0; i < n; i++) {
      const d = addDays(from, i), dt = parseYmd(d);
      if (d.slice(0, 7) !== m0) { m0 = d.slice(0, 7); scale += `<div class="g-month" style="left:${i * DWZ}px">${esc(dt.toLocaleDateString(undefined, { month: "short", year: "numeric" }))}</div>`; }
      if (st.zoom === "day") scale += `<div class="g-day ${dt.getDay() === 0 || dt.getDay() === 6 ? "wk" : ""} ${d === T ? "today" : ""}" style="left:${i * DWZ}px">${dt.getDate()}</div>`;
      else if (st.zoom === "week" && dt.getDay() === (calWeekStart())) scale += `<div class="g-day tl-wk" style="left:${i * DWZ}px">${dt.getDate()}</div>`;
    }
    const taskRow = t => { const sp = span(t); const g = pos(sp.s, sp.e); const p = S.projects[t.projectId];
      const bar = g.visible ? `<div class="g-bar tl-bar ${sp.fade ? "fade-" + sp.fade : ""} ${sp.s === sp.e && sp.fade ? "tl-mark" : ""}" data-tlbar="${esc(t.id)}" data-drag="tl" data-id="${esc(t.id)}" style="left:${g.left}px;width:${g.width}px;--bc:${esc(t.color || (p && (p.color || areaColor(p.areaId))) || areaColor(t.areaId) || "var(--accent)")}" title="${esc(t.title)} · ${esc(fmtDate(sp.s))}${sp.e !== sp.s ? " → " + esc(fmtDate(sp.e)) : ""}"><span class="g-lbl">${esc(t.title)}</span><span class="tl-rs" data-tlrs aria-hidden="true"></span></div>`
        : `<span class="g-off ${g.a < 0 ? "l" : "r"}">${g.a < 0 ? "◂" : "▸"} ${esc(fmtDate(sp.s))}</span>`;
      return `<div class="g-row" data-tlrow="${esc(t.id)}"><div class="g-name" style="padding-left:22px"><button class="g-open" data-act="open" data-id="${esc(t.id)}" data-tlkey="${esc(t.id)}" title="${esc(t.title)}${typeof tlStatusOk === "function" ? " (Alt+Up/Down to reorder)" : ""}">${esc(t.title) || "Untitled"}</button></div><div class="g-track" style="width:${W}px">${bar}</div></div>`; };
    const order = (a, b) => (typeof tlStatusOk === "function" ? (a.order ?? 1e9) - (b.order ?? 1e9) : 0) || span(a).s.localeCompare(span(b).s) || (a.createdAt || 0) - (b.createdAt || 0); // Mindwtr: the Timeline shares the project's manual order
    let body = "", any = false;
    projs.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).forEach(p => {
      const ts = live.filter(t => t.projectId === p.id && span(t)).sort(order); const psp = projectSpan(p, all().filter(t => t.projectId === p.id));
      if (!psp && !ts.length) return; any = true;
      body += `<div class="g-row g-prow" data-tlprow="${esc(p.id)}"><div class="g-name"><button class="g-open g-pname" data-act="nav" data-route="project-${esc(p.id)}" data-tlpkey="${esc(p.id)}" title="${esc(p.name)}">${ic("folder")}${esc(p.name)}</button></div><div class="g-track" style="width:${W}px">${psp ? projBarHTML(p, psp, pos) : ""}</div></div>`;
      body += ts.map(taskRow).join("");
    });
    const loose = live.filter(t => (!t.projectId || !projs.some(p => p.id === t.projectId)) && span(t)).sort(order);
    if (loose.length) { any = true; body += `<div class="g-row g-prow"><div class="g-name"><span class="g-pname muted">${esc(PT("timeline.noProject", "No project"))}</span></div><div class="g-track" style="width:${W}px"></div></div>` + loose.map(taskRow).join(""); }
    const ti = diffDays(from, T);
    const ctl = `<div class="filters pj-toolbar tl-ctl"><span class="seg sm" role="group" aria-label="${esc(PT("timeline.zoom", "Zoom"))}">${[["day", "Day"], ["week", "Week"], ["month", "Month"]].map(([k, l]) => `<button type="button" class="${st.zoom === k ? "on" : ""}" data-act="tl-zoom" data-v="${k}" aria-pressed="${st.zoom === k}">${esc(PT("timeline." + k, l))}</button>`).join("")}</span><button type="button" class="btn sm" data-act="tl-today">${esc(PT("timeline.today", "Today"))}</button>${typeof tlExtraCtlHTML === "function" ? tlExtraCtlHTML() : ""}</div>`;
    if (!any) return ctl + emptyHTML("gantt", PT("timeline.emptyT", "Nothing dated yet"), PT("timeline.empty", "Give a project a start or due date, or give tasks dates, and they show up here."));
    return ctl + `<div class="g-wrap tl-wrap" data-tl data-zoom="${st.zoom}"><div class="g-grid" style="width:calc(var(--gn) + ${W}px)">
      <div class="g-head"><div class="g-corner">${esc(PT("timeline.corner", "Project / task"))}</div><div class="g-scale tl-scale" style="width:${W}px">${scale}</div></div>
      <div class="g-body" style="--dw:${DWZ}px">${body}<div class="g-today" data-x="${ti * DWZ + DWZ / 2}" style="left:calc(var(--gn) + ${ti * DWZ + DWZ / 2}px)" title="Today"></div></div></div></div>`;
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
        const x0 = e.clientX, left0 = parseFloat(bar.style.left), w0 = parseFloat(bar.style.width);
        let days = 0;
        S.dragging = true; bar.classList.add("dragging");
        try { bar.setPointerCapture(e.pointerId); } catch (err) {}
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

  window.ProjectUI._gantt = { ganttHTML, ganttRows, timelineHTML, centerTimeline, bindGantt };
})();
