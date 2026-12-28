/* Fixture for app/test/html-tag.smoke.js (HT-16): js/plane/home-widgets.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals), run in the same page after the current file to require the same markup.
 * Never loaded by the app. The original header follows. */
/* Plane Home widgets: quick links, dashboards bound to a filter or project, latest status updates (prefix plr, strings plx.*).
 * Loads lazily, last file of the Lazy group "planehome" (js/plane/home-analytics.js, which keeps this file's routes dashboards /
 * your-work / dash-<id>, its two sidebar entries and its ACT stubs at their old place); js/plane/dashboards.js loads on first use
 * (BODY pld). Registers: ACT plr-l-*, plr-d-set, plr-w-add; AFTER (the Add a widget bar on Home); BODY pld; PLH.kinds.
 * Tests: test/r2-plane.smoke.js, test/pages-parity.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const H = PlaneUpdates, badge = H.badge, latest = H.latest;
  const T = LXP("plx.");
  const { html, raw } = HtmlTag; // js/core/html-tag.js, loaded first in this Lazy group
  const rid = () => newId();

  /* ---------- Home: quick links, dashboards, updates ---------- */
  const homeW = () => (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []);
  const dashes = () => S.settings.dashboards || [];
  const wOf = id => homeW().concat(...dashes().map(d => d.widgets || [])).find(w => w && w.id === id); // a dashboard's widget too
  const saveW = () => { S.settings.homeWidgets = homeW().slice(); if (S.settings.dashboards) S.settings.dashboards = dashes().slice(); saveSettings(); renderBody(); };
  const safeHttp = u => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
  /** The quick links widget: each link with move, edit and remove, and the add form. */
  function linksHTML(w) {
    const ls = Array.isArray(w.links) ? w.links : [];
    return String(html`<div class="plr-links">${ls.length ? ls.map((l, i) => html`<div class="plr-link"><a href="${safeHttp(l.url) || "#"}" target="_blank" rel="noopener noreferrer">${raw(ic("link", "i mini"))}${l.title || l.url}</a><span class="hstack"><button type="button" class="icon-btn sm" data-act="plr-l-move" data-w="${w.id}" data-v="${l.id}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${T("moveUp", "Move up")}">↑</button><button type="button" class="icon-btn sm" data-act="plr-l-edit" data-w="${w.id}" data-v="${l.id}" aria-label="${T("editLink", "Edit {name}", { name: l.title || l.url })}">${raw(ic("edit"))}</button><button type="button" class="icon-btn sm" data-act="plr-l-del" data-w="${w.id}" data-v="${l.id}" aria-label="${T("delLink", "Delete {name}", { name: l.title || l.url })}">${raw(ic("x"))}</button></span></div>`) : html`<p class="muted">${T("noLinks", "No links yet.")}</p>`}</div><form class="hstack plr-lf" data-form="plr-l-add" data-w="${w.id}"><input class="ctl sm" name="title" maxlength="120" placeholder="${LX("sort.title", "Title")}" aria-label="${LX("sort.title", "Title")}"><input class="ctl sm" name="url" required placeholder="https://" aria-label="${LX("dx.em.url", "Address")}"><button class="btn sm">${T("addLink", "Add link")}</button></form>`);
  }
  ACT["form:plr-l-add"] = f => { const w = wOf(f.dataset.w); const url = safeHttp(f.url.value) || safeHttp("https://" + f.url.value.trim()); if (!w || !url) { toast(T("badUrl", "That isn't a web address.")); return; } w.links = (w.links || []).concat([{ id: rid(), title: f.title.value.trim().slice(0, 120), url }]); saveW(); };
  ACT["plr-l-del"] = el => { const w = wOf(el.dataset.w); if (!w) return; w.links = (w.links || []).filter(l => l.id !== el.dataset.v); saveW(); };
  ACT["plr-l-move"] = el => { const w = wOf(el.dataset.w); if (!w) return; const a = w.links || []; const i = a.findIndex(l => l.id === el.dataset.v), j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= a.length) return; const [x] = a.splice(i, 1); a.splice(j, 0, x); saveW(); };
  ACT["plr-l-edit"] = el => { const w = wOf(el.dataset.w); const l = w && (w.links || []).find(x => x.id === el.dataset.v); if (!l) return; openModal(String(html`<form class="stack" data-form="plr-l-save" data-w="${w.id}" data-v="${l.id}"><h2>${T("editLinkT", "Edit link")}</h2><input class="ctl" name="title" value="${l.title || ""}" maxlength="120" aria-label="${LX("sort.title", "Title")}"><input class="ctl" name="url" value="${l.url}" required aria-label="${LX("dx.em.url", "Address")}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("drawer.save", "Save")}</button></div></form>`)); };
  ACT["form:plr-l-save"] = f => { const w = wOf(f.dataset.w); const l = w && (w.links || []).find(x => x.id === f.dataset.v); const url = safeHttp(f.url.value); if (!l || !url) return; l.title = f.title.value.trim().slice(0, 120); l.url = url; closeModal(); saveW(); };
  /* dashboards */
  const AXES = () => [["state", T("state", "State")], ["priority", T("priority", "Priority")], ["assignee", T("assignees", "Assignees")], ["label", T("labels", "Labels")], ["project", T("projects", "Projects")]];
  /** The tasks of a dashboard widget's source ("project:<id>", "filter:<id>", "cycle:<id>", "module:<id>"). */
  const sourceTasks = src => { const [k, id] = String(src || "").split(":"); if (k === "project") return all().filter(t => t.projectId === id && !t.deletedAt); if (k === "filter") { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) return []; try { return all().filter(compileFilter(f.query).test); } catch (e) { return []; } } return all().filter(t => !t.deletedAt && isOpen(t)); };
  /** The key a task counts under on a dashboard axis (state, priority, assignee, label). */
  const keysOf = (t, axis) => axis === "state" ? [((planeStateOf(t) || {}).name) || t.status || "—"] : axis === "priority" ? [t.priority ? prioLabel(t.priority) : T("noPriority", "No priority")] : axis === "assignee" ? (PLV.assigneesOf(t).length ? PLV.assigneesOf(t) : [T("noAssignee", "No assignee")]) : axis === "label" ? ((t.tags || []).length ? t.tags.map(x => "#" + x) : [T("noLabel", "No label")]) : [(S.projects[t.projectId] || {}).name || LX("filters.noProject", "No project")];
  /** A line widget (FULL-PLANE 91): the source's items created and completed in each of the last 8 weeks, as two lines. */
  function lineHTML(ts, w) {
    const wk = 7 * 864e5, end = new Date(today() + "T00:00:00").getTime() + 864e5, N = 8; const made = Array(N).fill(0), done = Array(N).fill(0);
    const at = (arr, ms) => { if (ms && ms < end && ms >= end - N * wk) arr[N - 1 - Math.floor((end - 1 - ms) / wk)]++; };
    ts.forEach(t => { at(made, t.createdAt); at(done, t.completedAt); });
    const max = Math.max(1, ...made, ...done); const pt = (a) => a.map((v, i) => `${(i * 220 / (N - 1) + 10).toFixed(1)},${(70 - v / max * 60).toFixed(1)}`).join(" ");
    const lCreated = T("lCreated", "Created"), lDone = T("lDone", "Completed");
    return `<svg viewBox="0 0 240 80" class="plr-line" role="img" aria-label="${esc((w.name || "") + " " + lCreated + ": " + made.join(", ") + "; " + lDone + ": " + done.join(", "))}"><line x1="0" y1="70.5" x2="240" y2="70.5" stroke="var(--line)"/><polyline points="${pt(made)}" fill="none" stroke="#5b8def" stroke-width="2"/><polyline points="${pt(done)}" fill="none" stroke="#43a36b" stroke-width="2"/></svg><div class="plr-legend"><span><i style="background:#5b8def"></i>${esc(lCreated)}</span><span><i style="background:#43a36b"></i>${esc(lDone)}</span></div>`;
  }
  /** A dashboard widget: its source's tasks counted by axis as bars, a pie, a line over time, a table or one number, with the source, axis and chart pickers. */
  function dashHTML(w) {
    const ts = sourceTasks(w.src); const counts = new Map(); ts.forEach(t => keysOf(t, w.axis || "state").forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); const max = Math.max(1, ...rows.map(r => r[1]));
    const COLS = ["#5b8def", "#e8a33d", "#43a36b", "#d9534f", "#8e6bd8", "#2bb3b1", "#c96bb0", "#8a8f98", "#b6c33a", "#f07b3f"];
    let chart = "";
    if (w.chart === "line") chart = lineHTML(ts, w);
    else if (w.chart === "table") chart = rows.length ? `<table class="plr-tbl"><thead><tr><th scope="col">${esc((AXES().find(a => a[0] === (w.axis || "state")) || [])[1] || "")}</th><th scope="col">${esc(T("tItems", "Items"))}</th><th scope="col">${esc(T("tOpen", "Open"))}</th><th scope="col">${esc(T("tDone", "Done"))}</th></tr></thead><tbody>${rows.map(([k, n]) => { const of = ts.filter(t => keysOf(t, w.axis || "state").includes(k)); const op = of.filter(isOpen).length; return `<tr><th scope="row">${esc(k)}</th><td>${n}</td><td>${op}</td><td>${n - op}</td></tr>`; }).join("")}</tbody></table>` : `<p class="muted">${esc(T("noItems", "No work items yet."))}</p>`;
    else if (w.chart === "number") chart = `<div class="plr-num"><b>${ts.length}</b><span class="muted">${esc(LX("tt.items", "items"))}</span></div>`;
    else if (w.chart === "pie") { let a0 = 0; const tot = rows.reduce((s, r) => s + r[1], 0) || 1; chart = `<svg viewBox="0 0 120 120" class="plr-pie" role="img" aria-label="${esc(w.name || "")}">${rows.map(([k, n], i) => { const a1 = a0 + n / tot * Math.PI * 2; const big = a1 - a0 > Math.PI ? 1 : 0; const p = `M60 60 L${(60 + 50 * Math.sin(a0)).toFixed(2)} ${(60 - 50 * Math.cos(a0)).toFixed(2)} A50 50 0 ${big} 1 ${(60 + 50 * Math.sin(a1)).toFixed(2)} ${(60 - 50 * Math.cos(a1)).toFixed(2)} Z`; a0 = a1; return rows.length === 1 ? `<circle cx="60" cy="60" r="50" fill="${COLS[0]}"><title>${esc(k)}: ${n}</title></circle>` : `<path d="${p}" fill="${COLS[i % COLS.length]}"><title>${esc(k)}: ${n}</title></path>`; }).join("")}</svg><div class="plr-legend">${rows.map(([k, n], i) => `<span><i style="background:${COLS[i % COLS.length]}"></i>${esc(k)} ${n}</span>`).join("")}</div>`; }
    else chart = `<div class="plr-bars">${rows.map(([k, n]) => `<div class="plr-bar"><span class="plr-bl">${esc(k)}</span><span class="plr-bt"><i style="width:${(n / max * 100).toFixed(1)}%"></i></span><b>${n}</b></div>`).join("") || `<p class="muted">${esc(T("noItems", "No work items yet."))}</p>`}</div>`;
    const srcOpts = [["", T("allOpen", "All open items")]].concat(activeProjects().map(p => ["project:" + p.id, p.name]), (S.settings.filters || []).map(f => ["filter:" + f.id, f.name]));
    return `<div class="hstack plr-dctl"><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="src" aria-label="${esc(T("dSource", "Items"))}">${srcOpts.map(([v, l]) => `<option value="${esc(v)}" ${(w.src || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="axis" aria-label="${esc(LX("afd.chartBy", "By"))}">${AXES().map(([v, l]) => `<option value="${v}" ${(w.axis || "state") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="chart" aria-label="${esc(LX("afd.k.chart", "Chart"))}">${[["bar", LX("afd.chBar", "Bar")], ["pie", LX("afd.chPie", "Pie")], ["line", LX("r10p.cLine", "Line (over time)")], ["table", LX("r10p.cTable", "Table")], ["number", T("cNum", "Number")]].map(([v, l]) => `<option value="${v}" ${(w.chart || "bar") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>${chart}`;
  }
  ACT["plr-d-set"] = el => { const w = wOf(el.dataset.w), k = el.dataset.k; if (!w || !["src", "chart", "axis"].includes(k)) return; w[k] = el.value; saveW(); }; // the keys of the three controls above only
  /** The latest status updates widget: the newest update of each active project, cycle and module. */
  function updatesWidget() {
    const objs = activeProjects().map(p => ({ k: "project", o: p, route: "project-" + p.id, name: p.name })).concat((S.settings.cycles || []).filter(c => !c.archivedAt).map(c => ({ k: "cycle", o: c, route: "cycle-" + c.id, name: c.name }))).filter(x => latest(x.o)).sort((a, b) => latest(b.o).at - latest(a.o).at).slice(0, 8);
    return String(objs.length ? html`<div class="list">${objs.map(x => html`<button type="button" class="row plr-uw" data-act="nav" data-route="${x.route}">${raw(badge(x.o))}<b>${x.name}</b><span class="muted pl-small">${String(latest(x.o).text || "").slice(0, 80)}</span></button>`)}</div>` : html`<p class="muted">${T("upNoneHome", "Post an update on a project or cycle to see it here.")}</p>`);
  }
  PLH.kinds.push(w => (w && w.kind === "links" ? { title: () => w.name || T("quickLinks", "Quick links"), html: () => linksHTML(w) } : w && w.kind === "dash" ? { title: () => w.name || T("dashboard", "Dashboard"), html: () => dashHTML(w) } : w && w.kind === "updates" ? { title: () => T("updatesW", "Status updates"), html: updatesWidget } : null));
  AFTER.push(m => {
    if (!m || m.kind !== "plh-home") return; const vb = document.getElementById("viewBody"); if (!vb || vb.querySelector(".plr-addw")) return;
    vb.insertAdjacentHTML("beforeend", `<div class="hstack plr-addw"><span class="muted pl-small">${esc(T("addWidget", "Add a widget"))}:</span><button type="button" class="btn sm" data-act="plr-w-add" data-v="links">${ic("link")}${esc(T("quickLinks", "Quick links"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="dash">${ic("chart")}${esc(T("dashboard", "Dashboard"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="updates">${ic("star")}${esc(T("updatesW", "Status updates"))}</button></div>`);
  });
  /* Dashboards and Your work (FULL-PLANE 91, 99): js/plane/dashboards.js; the routes and sidebar entries are js/plane/home-analytics.js stubs */
  BODY.pld = m => (globalThis.PlaneDash ? PlaneDash.body(m) : (lzJS("plane/dashboards").then(() => renderBody()), "<p class=muted>…</p>"));
  ACT["plr-w-add"] = (el, e, c) => { const k = c.v; if (k === "updates" && homeW().some(w => w && w.kind === "updates")) { toast(T("haveW", "That widget is already on Home.")); return; } setSetting("homeWidgets", homeW().concat([Object.assign({ id: "plr-" + k + "-" + rid(), on: true, kind: k }, k === "links" ? { links: [] } : k === "dash" ? { axis: "state", chart: "bar", src: "" } : {})])); renderBody(); };

  addStyle(`
  .plr-uw{display:flex;gap:8px;align-items:center;text-align:left;width:100%}
  .plr-links{display:flex;flex-direction:column;gap:2px}.plr-link{display:flex;justify-content:space-between;align-items:center;gap:6px}.plr-link a{display:inline-flex;gap:6px;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis}.plr-lf{flex-wrap:wrap;margin-top:6px}.plr-lf .ctl{flex:1 1 120px;min-width:0}
  .plr-dctl{flex-wrap:wrap;gap:4px}.plr-num{display:flex;gap:6px;align-items:baseline}.plr-num b{font-size:34px}.plr-bars{display:flex;flex-direction:column;gap:4px}.plr-bar{display:grid;grid-template-columns:minmax(60px,35%) 1fr auto;gap:6px;align-items:center;font-size:12.5px}.plr-bl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plr-bt{background:var(--surface-2);border-radius:4px;height:10px;overflow:hidden}.plr-bt i{display:block;height:100%;background:var(--accent)}
  .plr-line{width:100%;max-width:360px;height:80px}.plr-tbl{border-collapse:collapse;font-size:12.5px;width:100%}.plr-tbl th,.plr-tbl td{padding:3px 6px;border-bottom:1px solid var(--line);text-align:start}.plr-tbl td{font-variant-numeric:tabular-nums}
  .plr-pie{width:120px;height:120px}.plr-legend{display:flex;flex-wrap:wrap;gap:6px;font-size:12px}.plr-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
  .plr-addw{flex-wrap:wrap;gap:6px;margin-top:12px}.plr-acts{display:contents}
  `);
})();
