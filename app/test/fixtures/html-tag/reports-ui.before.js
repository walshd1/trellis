/* Fixture for app/test/html-tag.smoke.js (HT-32): js/taskwarrior/reports-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires
 * the same markup. Never loaded by the app. The original header follows. */
/* Taskwarrior gap wave B, items 10 and 11 (loaded on first use by js/taskwarrior/reports.js; prefix twr, strings twb.r.*).
 * Clean-room from task(1) "history", "ghistory", "burndown" and taskrc(5) report.<name>.columns / labels / sort / filter.
 *   Report view (item 11): a table for any project or saved filter with chosen columns, a label per column, per-column
 *     formats (dates: ISO, relative, countdown; description: full, truncated, with comment count; project: full path,
 *     top project, indented; tags: list or count), a multi-key sort with a direction per key and a row limit with
 *     "Show more". Rows open the task and take the colour rules (js/taskwarrior/colors.js).
 *   History and burndown (item 10): for all tasks, a project, a saved filter or any filter typed in, per day / week /
 *     month / year: tasks added, completed and deleted (table and chart), and a burndown (pending / started / done at the
 *     end of each period). The charts reuse the Plane analytics chart styles and axis ticks (js/plane/plane.js).
 * Loads lazily (lazy, loaded by js/taskwarrior/reports.js Lazy.group("taskwarrior")), not at start-up.
 * Strings: afd.*, plx.*, route.*, sort.*, twb.*.
 * Tests: features.smoke.js, sw-cache.smoke.js.
 */
"use strict";
globalThis.TWRUI = (() => {
  const L2 = TwbLib;
  const T = LXP("twb.r.");
  const ui = () => (S.ui.twr = S.ui.twr || { scope: "all", period: "week", q: "", more: {}, opts: null });
  const lc = s => String(s == null ? "" : s).toLowerCase();
  const pathOf = t => { const out = []; let p = S.projects[t.projectId], n = 0; while (p && n++ < 20) { out.unshift(p.name || ""); p = p.parentId ? S.projects[p.parentId] : null; } return out; };
  const DATE_F = ["relative", "iso", "countdown"], DESC_F = ["full", "truncated", "count"], PROJ_F = ["full", "parent", "indented"], TAG_F = ["list", "count"];
  const FMT_LABEL = { relative: () => T("fRelative", "Relative"), iso: () => T("fIso", "ISO date"), countdown: () => T("fCountdown", "Countdown"), full: () => T("fFull", "Full"), truncated: () => T("fTruncated", "Truncated"), count: () => T("fCount", "With count"), parent: () => T("fParent", "Top project"), indented: () => T("fIndented", "Indented"), list: () => T("fList", "List") };
  const dateCol = (label, get) => ({ label, fmts: DATE_F, val: get, cell: (t, f) => L2.fmtDateCol(get(t), f || "relative", Date.now()) });
  function cols() {
    const C = {
      num: { label: () => "#", val: t => t.num || null, cell: t => { const p = S.projects[t.projectId]; return t.num ? (p && p.identifier ? `${p.identifier}-${t.num}` : "#" + t.num) : ""; } },
      title: { label: () => I7s("Title"), fmts: DESC_F, val: t => lc(t.title), cell: (t, f) => L2.fmtDescCol(t.title, f || "full", (t.comments || []).length) },
      project: { label: () => LX("plx.f.project", "Project"), fmts: PROJ_F, val: t => lc(pathOf(t).join("/")) || null, cell: (t, f) => L2.fmtProjectCol(pathOf(t), f || "full") },
      due: dateCol(() => LX("sort.due", "Due date"), t => t.due || null), start: dateCol(() => LX("sort.start", "Start date"), t => t.start || null), planned: dateCol(() => LX("afd.planned", "Planned"), t => t.planned || null),
      created: dateCol(() => LX("plx.created", "Created"), t => t.createdAt || null), completed: dateCol(() => LX("plx.c.completed", "Completed"), t => t.completedAt || null),
      priority: { label: () => LX("plx.priority", "Priority"), val: t => t.priority || null, cell: t => (t.priority ? prioLabel(t.priority) : "") },
      tags: { label: () => LX("plx.labels", "Labels"), fmts: TAG_F, val: t => lc((t.tags || []).join(",")) || null, cell: (t, f) => (f === "count" ? ((t.tags || []).length ? String(t.tags.length) : "") : (t.tags || []).map(x => "#" + x).join(" ")) },
      status: { label: () => I7s("Status"), val: t => t.status, cell: t => STATUS[t.status] || t.status },
      urgency: { label: () => LX("twb.u.name", "Urgency"), val: t => (isOpen(t) ? TWU.of(t) : null), cell: t => (isOpen(t) ? TWU.fmt(TWU.of(t)) : "") },
    };
    TWP.globals().forEach(f => { C["twp:" + f.id] = { label: () => f.name, val: t => { const v = TWP.valueOf(t, f); return v == null || v === "" ? null : f.type === "number" || f.type === "duration" ? +v : lc(TWP.textOf(t, f)); }, cell: t => TWP.textOf(t, f) }; });
    return C;
  }
  const DEFAULT = () => ({ cols: [{ key: "title" }, { key: "project" }, { key: "due", fmt: "relative" }, { key: "priority" }, { key: "tags" }, { key: "urgency" }], sort: [{ key: "urgency", dir: "desc" }], limit: 25 });
  function repOf(v) { const r = v.report && typeof v.report === "object" ? v.report : DEFAULT(); const C = cols(); return { cols: (Array.isArray(r.cols) ? r.cols : DEFAULT().cols).filter(c => c && C[c.key]), sort: (Array.isArray(r.sort) ? r.sort : []).filter(s => s && C[s.key]), limit: Math.max(1, Math.min(1000, +r.limit || 25)), done: !!r.done }; }

  /* ---------------------------------------------------------------- the Report view */
  function reportHTML(R, v, tasks) {
    const rep = repOf(v); const C = cols(); const u = ui();
    const rows = tasks.filter(t => !t.deletedAt && (rep.done || isOpen(t))).sort((a, b) => L2.sortBy(rep.sort, (t, k) => C[k].val(t))(a, b) || byDefault(a, b));
    const shown = Math.min(rows.length, u.more[v.id] || rep.limit);
    const head = rep.cols.map(c => `<th class="twr-th" data-k="${esc(c.key)}">${esc(c.label || C[c.key].label())}</th>`).join("");
    const body = rows.slice(0, shown).map(t => `<tr data-act="open" data-id="${esc(t.id)}" class="${isDoneStatus(t) ? "is-done" : ""}">${rep.cols.map((c, i) => `<td class="twr-td${i === 0 ? " tb-title" : ""}" data-k="${esc(c.key)}">${esc(C[c.key].cell(t, c.fmt))}</td>`).join("")}</tr>`).join("");
    const open = u.opts === v.id;
    return `<div class="filters twr-bar"><button type="button" class="btn sm ${open ? "on" : ""}" data-act="twr" data-op="opts" data-vid="${esc(v.id)}" aria-expanded="${open}">${ic("sliders")}${esc(T("opts", "Report options"))}</button><button type="button" class="btn sm" data-act="twr" data-op="hist" data-scope="${esc(R.kind === "filter" ? "filter:" + R.o.id : "project:" + R.o.id)}">${ic("chart")}${esc(T("histTitle", "Burndown and history"))}</button><span class="muted twr-n">${esc(T("rows", "{shown} of {n}", { shown, n: rows.length }))}</span></div>
      ${open ? optsHTML(rep, C) : ""}
      ${rows.length ? `<div class="twr-scroll"><table class="tb twr-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>` : emptyHTML("list", esc(T("empty", "No tasks match")), "")}
      ${rows.length > shown ? `<button type="button" class="more-toggle" data-act="twr" data-op="more" data-vid="${esc(v.id)}" data-n="${shown + rep.limit}">${esc(T("more", "Show {n} more", { n: Math.min(rep.limit, rows.length - shown) }))}</button>` : ""}`;
  }
  function optsHTML(rep, C) {
    const keys = Object.keys(C); const sel = (op, i, cur, list, lab) => `<select class="ctl sm" data-act-change="twr" data-op="${op}" data-i="${i}" aria-label="${esc(lab)}">${list.map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const colRow = (c, i) => `<li class="twr-oc"><b>${esc(C[c.key].label())}</b><input class="ctl sm" value="${esc(c.label || "")}" placeholder="${esc(C[c.key].label())}" data-act-change="twr" data-op="label" data-i="${i}" aria-label="${esc(T("label", "Column label"))}">${C[c.key].fmts ? sel("fmt", i, c.fmt || C[c.key].fmts[0], C[c.key].fmts.map(f => [f, FMT_LABEL[f]()]), T("fmt", "Format")) : ""}
      <button type="button" class="icon-btn sm" data-act="twr" data-op="colmove" data-i="${i}" data-d="-1" ${i ? "" : "disabled"} aria-label="${esc(LX("twb.k.up", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="twr" data-op="colmove" data-i="${i}" data-d="1" ${i < rep.cols.length - 1 ? "" : "disabled"} aria-label="${esc(LX("twb.k.down", "Move down"))}">↓</button><button type="button" class="icon-btn sm" data-act="twr" data-op="coldel" data-i="${i}" aria-label="${esc(LX("plx.remove", "Remove"))}">${ic("x")}</button></li>`;
    const sortRow = (s, i) => `<li class="twr-oc">${sel("sortkey", i, s.key, keys.map(k => [k, C[k].label()]), T("sortBy", "Sort by"))}${sel("sortdir", i, s.dir || "asc", [["asc", T("asc", "Ascending")], ["desc", T("desc", "Descending")]], T("dir", "Direction"))}<button type="button" class="icon-btn sm" data-act="twr" data-op="sortdel" data-i="${i}" aria-label="${esc(LX("plx.remove", "Remove"))}">${ic("x")}</button></li>`;
    return `<div class="card twr-opts"><div class="twr-og"><div class="fp-h">${esc(T("cols", "Columns"))}</div><ol class="twr-ol">${rep.cols.map(colRow).join("")}</ol>${sel("addcol", -1, "", [["", T("addCol", "Add column")]].concat(keys.filter(k => !rep.cols.some(c => c.key === k)).map(k => [k, C[k].label()])), T("addCol", "Add column"))}</div>
      <div class="twr-og"><div class="fp-h">${esc(T("sortBy", "Sort by"))}</div><ol class="twr-ol">${rep.sort.map(sortRow).join("")}</ol>${sel("addsort", -1, "", [["", T("addSort", "Add sort key")]].concat(keys.map(k => [k, C[k].label()])), T("addSort", "Add sort key"))}</div>
      <div class="twr-og"><label class="lbl">${esc(T("limit", "Rows at a time"))}<input class="ctl sm" type="number" min="1" max="1000" value="${rep.limit}" data-act-change="twr" data-op="limit" style="max-width:100px"></label><label class="switch"><input type="checkbox" data-act-change="twr" data-op="done" ${rep.done ? "checked" : ""}><span>${esc(T("done", "Include completed tasks"))}</span></label></div></div>`;
  }
  function editView(el, fn) {
    const c = ProjectUI.ctxOf(el); if (!c || !c.view) return;
    const r = repOf(c.view); const next = { cols: r.cols.map(x => Object.assign({}, x)), sort: r.sort.map(x => Object.assign({}, x)), limit: r.limit, done: r.done };
    fn(next); c.view.report = next; c.save(); renderBody();
  }

  /* ---------------------------------------------------------------- History and burndown */
  const PERIODS = [["day", () => T("pDay", "Day")], ["week", () => T("pWeek", "Week")], ["month", () => T("pMonth", "Month")], ["year", () => T("pYear", "Year")]];
  const MAX = { day: 45, week: 26, month: 24, year: 15 };
  function scoped() {
    const u = ui(); const s = u.scope || "all"; const list = Object.values(S.tasks);
    if (s.startsWith("project:")) { const id = s.slice(8); const ids = new Set([id]); let grew = true; while (grew) { grew = false; Object.values(S.projects).forEach(p => { if (p.parentId && ids.has(p.parentId) && !ids.has(p.id)) { ids.add(p.id); grew = true; } }); } return list.filter(t => ids.has(t.projectId)); }
    const q = s.startsWith("filter:") ? ((S.settings.filters || []).find(f => f.id === s.slice(7)) || {}).query || "" : s === "q" ? u.q : "";
    if (!q) return list;
    let f = null; try { f = compileSearchQuery(q); } catch (e) { return []; }
    const statusy = /status|\b(done|archived)\b/i.test(q);
    return list.filter(t => { try { return f.test(statusy ? t : Object.assign({}, t, { status: isDoneStatus(t) ? "next" : t.status, deletedAt: null, completedAt: null })); } catch (e) { return false; } });
  }
  const items = ts => ts.map(t => { const days = Object.keys(t.tsd || {}).filter(d => t.tsd[d] > 0).sort(); const tr = S.settings.tracking;
    return { created: t.createdAt || null, completed: t.status === "done" || (t.status === "archived" && !t.cancelled) ? t.completedAt || t.archivedAt || null : null, deleted: t.deletedAt || null, started: days[0] ? parseYmd(days[0]).getTime() : tr && tr.taskId === t.id ? tr.since || Date.now() : null }; });
  const label = (k, p) => (p === "year" ? k : p === "month" ? parseYmd(k + "-01").toLocaleDateString(undefined, { month: "short", year: "numeric" }) : fmtDate(k));
  function bars(rows, p, series, title) {
    const n = rows.length; if (!n) return "";
    const BW = Math.max(14, Math.min(40, Math.floor(600 / n))), Lp = 40, Rp = 10, Tp = 12, B = 46, W = Math.max(360, Lp + Rp + n * BW), H = 230;
    const max = Math.max(1, ...rows.map(r => series.reduce((s, x) => s + (x.stack === false ? 0 : r[x.k]), 0)), ...rows.map(r => Math.max(...series.filter(x => x.stack === false).map(x => r[x.k]), 0)));
    const ticks = Plane.axisTicks(max); const top = ticks[ticks.length - 1] || 1; const y = v => Tp + (1 - v / top) * (H - Tp - B);
    const every = Math.ceil(n / 8);
    const g = rows.map((r, i) => {
      const x0 = Lp + i * BW + 2; const side = series.filter(x => x.stack === false), stack = series.filter(x => x.stack !== false); const w = side.length ? (BW - 6) / 2 : BW - 4;
      let acc = 0; const st = stack.map(x => { const v = r[x.k]; if (!v) return ""; const yt = y(acc + v), yb = y(acc); acc += v; return `<rect x="${(x0 + (side.length ? w + 2 : 0)).toFixed(1)}" y="${yt.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, yb - yt).toFixed(1)}" fill="${x.c}"><title>${esc(label(r.key, p))}: ${esc(x.l())} ${v}</title></rect>`; }).join("");
      const sd = side.map(x => { const v = r[x.k]; return v ? `<rect x="${x0.toFixed(1)}" y="${y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, y(0) - y(v)).toFixed(1)}" fill="${x.c}"><title>${esc(label(r.key, p))}: ${esc(x.l())} ${v}</title></rect>` : ""; }).join("");
      const lab = i % every === 0 ? `<text x="${(x0 + BW / 2 - 2).toFixed(1)}" y="${H - B + 14}" text-anchor="middle" class="pl-ax">${esc(label(r.key, p))}</text>` : "";
      return `<g>${sd}${st}${lab}</g>`;
    }).join("");
    return `<div class="pl-chart-scroll"><svg class="pl-chart twr-chart" viewBox="0 0 ${W} ${H}" style="width:${W}px;min-width:${W}px" role="img" aria-label="${esc(title)}">
      ${ticks.map(v => `<line x1="${Lp}" x2="${W - Rp}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pl-grid"/><text x="${Lp - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="pl-ax">${v}</text>`).join("")}${g}
      <line x1="${Lp}" x2="${W - Rp}" y1="${H - B}" y2="${H - B}" class="pl-axis"/></svg></div><div class="twr-legend">${series.map(x => `<span><i style="background:${x.c}"></i>${esc(x.l())}</span>`).join("")}</div>`;
  }
  const C_ADD = "var(--twr-add,#2a78d6)", C_DONE = "var(--twr-done,#1baf7a)", C_DEL = "var(--twr-del,#8a8a85)", C_PEND = "var(--twr-pend,#eda100)", C_START = "var(--twr-start,#6250d6)";
  function historyHTML() {
    const u = ui(); const p = u.period || "week"; const ts = scoped(); const its = items(ts);
    const hist = L2.history(its, p, { weekStart: calWeekStart(), max: MAX[p] });
    const burn = L2.burndown(its.filter(x => x.created), p, { weekStart: calWeekStart(), max: MAX[p] });
    const opt = (v, l) => `<option value="${esc(v)}" ${u.scope === v ? "selected" : ""}>${esc(l)}</option>`;
    const scopeSel = `<select class="ctl sm" data-act-change="twr" data-op="scope" aria-label="${esc(T("scope", "Which tasks"))}">${opt("all", T("all", "All tasks"))}${activeProjects().map(x => opt("project:" + x.id, x.name)).join("")}${(S.settings.filters || []).map(f => opt("filter:" + f.id, filterLabel(f))).join("")}${opt("q", T("custom", "Filter…"))}</select>`;
    const tot = hist.reduce((a, r) => ({ added: a.added + r.added, completed: a.completed + r.completed, deleted: a.deleted + r.deleted }), { added: 0, completed: 0, deleted: 0 });
    const S_ADD = () => T("added", "Added"), S_DONE = () => LX("plx.c.completed", "Completed"), S_DEL = () => T("deleted", "Deleted");
    return `<div class="filters twr-hbar">${scopeSel}${u.scope === "q" ? `<input class="ctl sm mono" value="${esc(u.q || "")}" placeholder="+work project:Job" data-act-change="twr" data-op="q" aria-label="${esc(LX("twb.c.filter", "Filter"))}">` : ""}<span class="seg sm" role="group" aria-label="${esc(T("period", "Period"))}">${PERIODS.map(([k, l]) => `<button type="button" class="${p === k ? "on" : ""}" data-act="twr" data-op="period" data-v="${k}" aria-pressed="${p === k}">${esc(l())}</button>`).join("")}</span><span class="muted">${esc(T("count", "Tasks: {n}", { n: ts.length }))}</span></div>
      ${hist.length ? `<div class="card pl-sec"><div class="section-t">${esc(LX("route.history.title", "History"))}</div>${bars(hist, p, [{ k: "added", l: S_ADD, c: C_ADD, stack: false }, { k: "completed", l: S_DONE, c: C_DONE }, { k: "deleted", l: S_DEL, c: C_DEL }], LX("route.history.title", "History"))}
        <div class="twr-scroll"><table class="tb twr-hist"><thead><tr><th>${esc(T("period", "Period"))}</th><th>${esc(S_ADD())}</th><th>${esc(S_DONE())}</th><th>${esc(S_DEL())}</th><th>${esc(T("net", "Net"))}</th></tr></thead><tbody>${hist.slice().reverse().map(r => `<tr data-key="${esc(r.key)}"><td>${esc(label(r.key, p))}</td><td class="mono">${r.added}</td><td class="mono">${r.completed}</td><td class="mono">${r.deleted}</td><td class="mono">${r.net > 0 ? "+" : ""}${r.net}</td></tr>`).join("")}</tbody><tfoot><tr><th>${esc(T("total", "Total"))}</th><th class="mono">${tot.added}</th><th class="mono">${tot.completed}</th><th class="mono">${tot.deleted}</th><th class="mono">${tot.added - tot.completed - tot.deleted}</th></tr></tfoot></table></div></div>
      <div class="card pl-sec"><div class="section-t">${esc(T("burndown", "Burndown"))}</div>${bars(burn, p, [{ k: "done", l: S_DONE, c: C_DONE }, { k: "started", l: () => LX("plx.sg.started", "Started"), c: C_START }, { k: "pending", l: () => T("pending", "Pending"), c: C_PEND }], T("burndown", "Burndown"))}</div>`
        : emptyHTML("chart", esc(T("empty", "No tasks match")), "")}`;
  }

  /* ---------------------------------------------------------------- actions */
  function act(el) {
    const op = el.dataset.op, i = +el.dataset.i; const u = ui();
    switch (op) {
      case "opts": u.opts = u.opts === el.dataset.vid ? null : el.dataset.vid; renderBody(); return;
      case "more": u.more[el.dataset.vid] = +el.dataset.n; renderBody(); return;
      case "hist": u.scope = el.dataset.scope; go("twhistory"); return;
      case "period": u.period = el.dataset.v; renderBody(); return;
      case "scope": u.scope = el.value; renderBody(); return;
      case "q": u.q = el.value.trim(); renderBody(); return;
      case "label": return editView(el, r => { r.cols[i].label = el.value.trim().slice(0, 40) || undefined; });
      case "fmt": return editView(el, r => { r.cols[i].fmt = el.value; });
      case "colmove": return editView(el, r => { const j = i + +el.dataset.d; if (j < 0 || j >= r.cols.length) return; [r.cols[i], r.cols[j]] = [r.cols[j], r.cols[i]]; });
      case "coldel": return editView(el, r => { r.cols.splice(i, 1); });
      case "addcol": if (el.value) editView(el, r => { r.cols.push({ key: el.value }); }); return;
      case "sortkey": return editView(el, r => { r.sort[i].key = el.value; });
      case "sortdir": return editView(el, r => { r.sort[i].dir = el.value; });
      case "sortdel": return editView(el, r => { r.sort.splice(i, 1); });
      case "addsort": if (el.value) editView(el, r => { r.sort.push({ key: el.value, dir: "asc" }); }); return;
      case "limit": return editView(el, r => { r.limit = Math.max(1, Math.min(1000, +el.value || 25)); });
      case "done": return editView(el, r => { r.done = !!el.checked; });
    }
  }
  addStyle(`.twr-bar{gap:8px;align-items:center;flex-wrap:wrap}.twr-n{font-size:12px}.twr-scroll{overflow-x:auto}.twr-table td,.twr-table th,.twr-hist td,.twr-hist th{padding:4px 10px;text-align:left;white-space:nowrap}
  .twr-table tbody tr{cursor:pointer}.twr-table tbody tr:hover{background:var(--hover,rgba(0,0,0,.04))}.twr-opts{display:flex;gap:18px;flex-wrap:wrap;padding:10px;margin:8px 0}.twr-og{min-width:220px}
  .twr-ol{list-style:none;padding:0;margin:4px 0;display:flex;flex-direction:column;gap:4px}.twr-oc{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.twr-oc b{min-width:70px;font-weight:600;font-size:12.5px}
  .twr-hbar{gap:8px;align-items:center;flex-wrap:wrap}.twr-legend{display:flex;gap:12px;font-size:12px;margin:4px 0 8px}.twr-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:middle}`);
  return { reportHTML, historyHTML, act, form: () => {}, cols, repOf };
})();
