/* Plane Home widgets: quick links, dashboards bound to a filter or project, latest status updates (prefix plr, strings plx.*).
 * Loads at start-up (index.html); js/plane/dashboards.js loads on first use (BODY pld). Registers: ACT plr-l-*, plr-d-set,
 * plr-w-add; AFTER; ROUTES dashboards / your-work / dash-<id>; NAV_EXTRA ×2. Tests: test/r2-plane.smoke.js, test/pages-parity.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const H = PlaneUpdates, badge = H.badge, latest = H.latest;
  const T = LXP("plx.");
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
    return `<div class="plr-links">${ls.map((l, i) => `<div class="plr-link"><a href="${esc(safeHttp(l.url) || "#")}" target="_blank" rel="noopener noreferrer">${ic("link", "i mini")}${esc(l.title || l.url)}</a><span class="hstack"><button type="button" class="icon-btn sm" data-act="plr-l-move" data-w="${esc(w.id)}" data-v="${esc(l.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(T("moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="plr-l-edit" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("editLink", "Edit {name}", { name: l.title || l.url }))}">${ic("edit")}</button><button type="button" class="icon-btn sm" data-act="plr-l-del" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("delLink", "Delete {name}", { name: l.title || l.url }))}">${ic("x")}</button></span></div>`).join("") || `<p class="muted">${esc(T("noLinks", "No links yet."))}</p>`}</div>`
      + `<form class="hstack plr-lf" data-form="plr-l-add" data-w="${esc(w.id)}"><input class="ctl sm" name="title" maxlength="120" placeholder="${esc(LX("sort.title", "Title"))}" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl sm" name="url" required placeholder="https://" aria-label="${esc(LX("dx.em.url", "Address"))}"><button class="btn sm">${esc(T("addLink", "Add link"))}</button></form>`;
  }
  ACT["form:plr-l-add"] = f => { const w = wOf(f.dataset.w); const url = safeHttp(f.url.value) || safeHttp("https://" + f.url.value.trim()); if (!w || !url) { toast(T("badUrl", "That isn't a web address.")); return; } w.links = (w.links || []).concat([{ id: rid(), title: f.title.value.trim().slice(0, 120), url }]); saveW(); };
  ACT["plr-l-del"] = el => { const w = wOf(el.dataset.w); if (!w) return; w.links = (w.links || []).filter(l => l.id !== el.dataset.v); saveW(); };
  ACT["plr-l-move"] = el => { const w = wOf(el.dataset.w); if (!w) return; const a = w.links || []; const i = a.findIndex(l => l.id === el.dataset.v), j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= a.length) return; const [x] = a.splice(i, 1); a.splice(j, 0, x); saveW(); };
  ACT["plr-l-edit"] = el => { const w = wOf(el.dataset.w); const l = w && (w.links || []).find(x => x.id === el.dataset.v); if (!l) return; openModal(`<form class="stack" data-form="plr-l-save" data-w="${esc(w.id)}" data-v="${esc(l.id)}"><h2>${esc(T("editLinkT", "Edit link"))}</h2><input class="ctl" name="title" value="${esc(l.title || "")}" maxlength="120" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl" name="url" value="${esc(l.url)}" required aria-label="${esc(LX("dx.em.url", "Address"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("drawer.save", "Save"))}</button></div></form>`); };
  ACT["form:plr-l-save"] = f => { const w = wOf(f.dataset.w); const l = w && (w.links || []).find(x => x.id === f.dataset.v); const url = safeHttp(f.url.value); if (!l || !url) return; l.title = f.title.value.trim().slice(0, 120); l.url = url; closeModal(); saveW(); };
  /* dashboards */
  const AXES = () => [["state", T("state", "State")], ["priority", T("priority", "Priority")], ["assignee", T("assignees", "Assignees")], ["label", T("labels", "Labels")], ["project", T("projects", "Projects")]];
  /** The tasks of a dashboard widget's source ("project:<id>", "filter:<id>", "cycle:<id>", "module:<id>"). */
  const sourceTasks = src => { const [k, id] = String(src || "").split(":"); if (k === "project") return all().filter(t => t.projectId === id && !t.deletedAt); if (k === "filter") { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) return []; try { return all().filter(compileFilter(f.query).test); } catch (e) { return []; } } return all().filter(t => !t.deletedAt && isOpen(t)); };
  /** The key a task counts under on a dashboard axis (state, priority, assignee, label). */
  const keysOf = (t, axis) => axis === "state" ? [((planeStateOf(t) || {}).name) || t.status || "—"] : axis === "priority" ? [t.priority ? prioLabel(t.priority) : T("noPriority", "No priority")] : axis === "assignee" ? (PLV.assigneesOf(t).length ? PLV.assigneesOf(t) : [T("unassigned", "Unassigned")]) : axis === "label" ? ((t.tags || []).length ? t.tags.map(x => "#" + x) : [T("noLabel", "No label")]) : [(S.projects[t.projectId] || {}).name || T("noProject", "No project")];
  /** A dashboard widget: its source's tasks counted by axis as bars, with the source and axis pickers. */
  function dashHTML(w) {
    const ts = sourceTasks(w.src); const counts = new Map(); ts.forEach(t => keysOf(t, w.axis || "state").forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); const max = Math.max(1, ...rows.map(r => r[1]));
    const COLS = ["#5b8def", "#e8a33d", "#43a36b", "#d9534f", "#8e6bd8", "#2bb3b1", "#c96bb0", "#8a8f98", "#b6c33a", "#f07b3f"];
    let chart = "";
    if (w.chart === "number") chart = `<div class="plr-num"><b>${ts.length}</b><span class="muted">${esc(LX("tt.items", "items"))}</span></div>`;
    else if (w.chart === "pie") { let a0 = 0; const tot = rows.reduce((s, r) => s + r[1], 0) || 1; chart = `<svg viewBox="0 0 120 120" class="plr-pie" role="img" aria-label="${esc(w.name || "")}">${rows.map(([k, n], i) => { const a1 = a0 + n / tot * Math.PI * 2; const big = a1 - a0 > Math.PI ? 1 : 0; const p = `M60 60 L${(60 + 50 * Math.sin(a0)).toFixed(2)} ${(60 - 50 * Math.cos(a0)).toFixed(2)} A50 50 0 ${big} 1 ${(60 + 50 * Math.sin(a1)).toFixed(2)} ${(60 - 50 * Math.cos(a1)).toFixed(2)} Z`; a0 = a1; return rows.length === 1 ? `<circle cx="60" cy="60" r="50" fill="${COLS[0]}"><title>${esc(k)}: ${n}</title></circle>` : `<path d="${p}" fill="${COLS[i % COLS.length]}"><title>${esc(k)}: ${n}</title></path>`; }).join("")}</svg><div class="plr-legend">${rows.map(([k, n], i) => `<span><i style="background:${COLS[i % COLS.length]}"></i>${esc(k)} ${n}</span>`).join("")}</div>`; }
    else chart = `<div class="plr-bars">${rows.map(([k, n]) => `<div class="plr-bar"><span class="plr-bl">${esc(k)}</span><span class="plr-bt"><i style="width:${(n / max * 100).toFixed(1)}%"></i></span><b>${n}</b></div>`).join("") || `<p class="muted">${esc(T("noItems", "No items."))}</p>`}</div>`;
    const srcOpts = [["", T("allOpen", "All open items")]].concat(activeProjects().map(p => ["project:" + p.id, p.name]), (S.settings.filters || []).map(f => ["filter:" + f.id, f.name]));
    return `<div class="hstack plr-dctl"><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="src" aria-label="${esc(T("dSource", "Items"))}">${srcOpts.map(([v, l]) => `<option value="${esc(v)}" ${(w.src || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="axis" aria-label="${esc(LX("afd.chartBy", "By"))}">${AXES().map(([v, l]) => `<option value="${v}" ${(w.axis || "state") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="chart" aria-label="${esc(LX("afd.k.chart", "Chart"))}">${[["bar", LX("afd.chBar", "Bar")], ["pie", LX("afd.chPie", "Pie")], ["number", T("cNum", "Number")]].map(([v, l]) => `<option value="${v}" ${(w.chart || "bar") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>${chart}`;
  }
  ACT["plr-d-set"] = el => { const w = wOf(el.dataset.w); if (!w) return; w[el.dataset.k] = el.value; saveW(); };
  /** The latest status updates widget: the newest update of each active project, cycle and module. */
  function updatesWidget() {
    const objs = activeProjects().map(p => ({ k: "project", o: p, route: "project-" + p.id, name: p.name })).concat((S.settings.cycles || []).filter(c => !c.archivedAt).map(c => ({ k: "cycle", o: c, route: "cycle-" + c.id, name: c.name }))).filter(x => latest(x.o)).sort((a, b) => latest(b.o).at - latest(a.o).at).slice(0, 8);
    return objs.length ? `<div class="list">${objs.map(x => `<button type="button" class="row plr-uw" data-act="nav" data-route="${esc(x.route)}">${badge(x.o)}<b>${esc(x.name)}</b><span class="muted pl-small">${esc(String(latest(x.o).text || "").slice(0, 80))}</span></button>`).join("")}</div>` : `<p class="muted">${esc(T("upNoneHome", "Post an update on a project or cycle to see it here."))}</p>`;
  }
  PLH.kinds.push(w => (w && w.kind === "links" ? { title: () => w.name || T("quickLinks", "Quick links"), html: () => linksHTML(w) } : w && w.kind === "dash" ? { title: () => w.name || T("dashboard", "Dashboard"), html: () => dashHTML(w) } : w && w.kind === "updates" ? { title: () => T("updatesW", "Status updates"), html: updatesWidget } : null));
  AFTER.push(m => {
    if (!m || m.kind !== "plh-home") return; const vb = document.getElementById("viewBody"); if (!vb || vb.querySelector(".plr-addw")) return;
    vb.insertAdjacentHTML("beforeend", `<div class="hstack plr-addw"><span class="muted pl-small">${esc(T("addWidget", "Add a widget"))}:</span><button type="button" class="btn sm" data-act="plr-w-add" data-v="links">${ic("link")}${esc(T("quickLinks", "Quick links"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="dash">${ic("chart")}${esc(T("dashboard", "Dashboard"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="updates">${ic("star")}${esc(T("updatesW", "Status updates"))}</button></div>`);
  });
  /* Dashboards and Your work (FULL-PLANE 91, 99): js/plane/dashboards.js */
  ROUTES.push(r => (/^(dashboards|your-work|dash-[\w-]+)$/.test(r) ? { kind: "pld", route: r, title: r === "your-work" ? T("w.work", "Your work") : (dashes().find(d => "dash-" + d.id === r) || {}).name || LX("pld.title", "Dashboards") } : null));
  BODY.pld = m => (globalThis.PlaneDash ? PlaneDash.body(m) : (lzJS("plane/dashboards").then(() => renderBody()), "<p class=muted>…</p>"));
  NAV_EXTRA.push({ group: "gtd", route: "your-work", get label() { return T("w.work", "Your work"); }, icon: "person" }, { group: "more", route: "dashboards", get label() { return LX("pld.title", "Dashboards"); }, icon: "chart" });
  ACT["plr-w-add"] = (el, e, c) => { const k = c.v; if (k === "updates" && homeW().some(w => w && w.kind === "updates")) { toast(T("haveW", "That widget is already on Home.")); return; } S.settings.homeWidgets = homeW().concat([Object.assign({ id: "plr-" + k + "-" + rid(), on: true, kind: k }, k === "links" ? { links: [] } : k === "dash" ? { axis: "state", chart: "bar", src: "" } : {})]); saveSettings(); renderBody(); };

  addStyle(`
  .plr-uw{display:flex;gap:8px;align-items:center;text-align:left;width:100%}
  .plr-links{display:flex;flex-direction:column;gap:2px}.plr-link{display:flex;justify-content:space-between;align-items:center;gap:6px}.plr-link a{display:inline-flex;gap:6px;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis}.plr-lf{flex-wrap:wrap;margin-top:6px}.plr-lf .ctl{flex:1 1 120px;min-width:0}
  .plr-dctl{flex-wrap:wrap;gap:4px}.plr-num{display:flex;gap:6px;align-items:baseline}.plr-num b{font-size:34px}.plr-bars{display:flex;flex-direction:column;gap:4px}.plr-bar{display:grid;grid-template-columns:minmax(60px,35%) 1fr auto;gap:6px;align-items:center;font-size:12.5px}.plr-bl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plr-bt{background:var(--surface-2);border-radius:4px;height:10px;overflow:hidden}.plr-bt i{display:block;height:100%;background:var(--accent)}
  .plr-pie{width:120px;height:120px}.plr-legend{display:flex;flex-wrap:wrap;gap:6px;font-size:12px}.plr-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
  .plr-addw{flex-wrap:wrap;gap:6px;margin-top:12px}.plr-acts{display:contents}
  `);
})();
