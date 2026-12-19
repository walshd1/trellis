/* Fixture for app/test/html-tag.smoke.js (HT-78): js/plane/dashboards.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Named dashboards on a resizable grid, and the Your work page (prefix pld, strings pld.*; FULL-PLANE 91 and 99). Loaded on
 * first use by js/plane/home-widgets.js (routes "dashboards", "dash-<id>", "your-work").
 *   Dashboards: settings.dashboards = [{id, name, updatedAt, widgets: [{id, kind, w, h, ...}]}] (synced: lib/sync-merge.js
 *   SYNC_KEYS, merged per dashboard). A widget is any Home widget (js/plane/home-analytics.js WIDGETS and H.kinds: assigned,
 *   created, cycle progress, recent, stickies, your work; js/plane/home-widgets.js quick links, a chart bound to a project
 *   or saved filter, status updates), placed on a 4-column grid, w 1–4 columns by h 1–4 rows. Customize: add, move,
 *   resize with the keyboard (Wider / Narrower / Taller / Shorter, or the arrow keys on the corner handle) or by dragging
 *   the corner handle (snaps to cells), remove. At phone width the grid is one column.
 *   Your work: a profile page of the items assigned to you, created by you and subscribed to, with counts (open, overdue,
 *   done in 30 days, by state group), charts (open items by priority, items by state group, completions in the last 12
 *   weeks) and your recent activity; "Work of" opens the same page for a shared-space member or an assignee (S.ui.pld.who). "Me" is read through mine(t) / byMe(v): free-text names
 *   (settings.myName, "me") and shared-space member ids (TrellisSpaces memberId) both count, so assignees stay whatever the
 *   assignee model holds.
 * API: PlaneDash = {body(meta), mine(t), byMe(v), test}. Tests: test/plane-b.smoke.js (PGS-91, PGS-99). */
"use strict";
const PlaneDash = (() => {
  const T = LXP("pld.");
  const X = LXP("plx.");
  const W = { test: {} };
  const lc = lcTrim; // js/core/core.js
  const ui = () => (S.ui.pld = S.ui.pld || { edit: false, tab: "assigned" });
  const list = () => (Array.isArray(S.settings.dashboards) ? S.settings.dashboards : []).filter(d => d && d.id && !d.deleted);
  const byId = id => list().find(d => d.id === id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v || a)));
  function save(d) { if (d) d.updatedAt = Date.now(); setSetting("dashboards", list().slice()); renderBody(); }

  /* ---------- who "me" is: free-text names and member ids ---------- */
  function myKeys() {
    const k = new Set(["me", "you"]); const n = lc(S.settings.myName); if (n) k.add(n);
    try { TrellisSpaces.list().forEach(s => { if (s && s.memberId) k.add(lc(s.memberId)); }); } catch (e) { /* no shared spaces */ }
    return k;
  }
  const keyOf = a => lc(a && typeof a === "object" ? a.id || a.name : a);
  /** An item's assignees as plain keys: names or member ids, whatever the item holds. */
  const assigneeKeys = t => [].concat(Array.isArray(t.assignees) ? t.assignees : [], t.assignee ? [t.assignee] : []).map(keyOf).filter(Boolean);
  const mine = (t, k = myKeys()) => assigneeKeys(t).some(a => k.has(a));
  const byMe = (v, k = myKeys()) => k.has(keyOf(v));
  /** Everyone whose work page can open: shared-space members (by id, with their name) and the assignee names items hold. → [{key, name}] */
  function people() {
    const out = new Map(); const mk = myKeys();
    try { TrellisSpaces.list().forEach(s => (s.members || []).forEach(m => { if (m && m.id && m.id !== s.memberId && !out.has(lc(m.id))) out.set(lc(m.id), { key: m.id, name: m.name || m.id }); })); } catch (e) { /* no shared spaces */ }
    const named = new Set([...out.values()].map(x => lc(x.name)));
    all().filter(t => !t.deletedAt).forEach(t => assigneeKeys(t).forEach(a => { if (!mk.has(a) && !out.has(a) && !named.has(a)) out.set(a, { key: a, name: [].concat(t.assignees || [], t.assignee || []).map(x => (x && typeof x === "object" ? x.name || x.id : x)).find(x => lc(x) === a) || a }); }));
    return [...out.values()].sort((x, y) => String(x.name).localeCompare(String(y.name)));
  }
  /** The keys that stand for a person on their work page: "" is you; a member id also matches their name. */
  function keysFor(who) {
    if (!who) return myKeys();
    const p = people().find(x => lc(x.key) === lc(who)); return new Set([lc(who)].concat(p ? [lc(p.name)] : []).filter(Boolean));
  }

  /* ---------- dashboards ---------- */
  const BUILTIN = ["assigned", "created", "cycles", "recent", "stickies", "work"];
  const defOf = w => (BUILTIN.includes(w.kind) ? PLH.wdef({ id: w.kind }) : PLH.wdef(w));
  /** The widget kinds a dashboard can hold: the Home widgets, quick links, a filter dashboard and updates. */
  const KINDS = () => BUILTIN.map(k => [k, PLH.wdef({ id: k }).title()]).concat([["links", X("quickLinks", "Quick links")], ["dash", X("dashboard", "Dashboard")], ["updates", X("updatesW", "Status updates")]]);
  /** The Dashboards page: the list with rename and delete, and the new-dashboard form. */
  function listBody() {
    const ds = list();
    return `<form class="hstack pld-new" data-form="pld-new" autocomplete="off"><input class="ctl" name="name" maxlength="80" required placeholder="${esc(T("namePh", "Dashboard name"))}" aria-label="${esc(T("namePh", "Dashboard name"))}"><button class="btn primary">${ic("plus")}${esc(T("new", "New dashboard"))}</button></form>`
      + (ds.length ? `<div class="list pld-list">${ds.map(d => `<div class="row"><button type="button" class="row-main pld-open" data-act="nav" data-route="dash-${esc(d.id)}"><span class="row-title">${ic("chart")} ${esc(d.name)}</span><span class="row-meta">${esc(T("nW", "{count, plural, one {# widget} other {# widgets}}", { count: (d.widgets || []).length }))}</span></button><button type="button" class="btn sm ${ui().del === d.id ? "danger" : ""}" data-act="pld-del" data-v="${esc(d.id)}">${esc(ui().del === d.id ? LX("dx.cm.confirmDel", "Confirm delete") : LX("dx.cm.delete", "Delete"))}</button></div>`).join("")}</div>`
        : `<p class="muted">${esc(T("none", "No dashboards yet."))}</p>`);
  }
  /** One dashboard widget card with its edit controls (move, resize, remove) while editing. */
  function widgetHTML(d, w, i, n, ed) {
    const def = defOf(w); if (!def) return "";
    const title = def.title(); const b = (act, lab, txt, dis) => `<button type="button" class="icon-btn sm" data-act="${act}" data-d="${esc(d.id)}" data-v="${esc(w.id)}" aria-label="${esc(lab + ": " + title)}" title="${esc(lab)}" ${dis ? "disabled" : ""}>${txt}</button>`;
    const tools = ed ? `<span class="hstack pld-tools">${b("pld-mv-l", X("moveUp", "Move up"), "←", i === 0)}${b("pld-mv-r", X("moveDown", "Move down"), "→", i === n - 1)}${b("pld-w-", T("narrower", "Narrower"), "⇠", w.w <= 1)}${b("pld-w+", T("wider", "Wider"), "⇢", w.w >= 4)}${b("pld-h-", T("shorter", "Shorter"), "⇡", w.h <= 1)}${b("pld-h+", T("taller", "Taller"), "⇣", w.h >= 4)}${b("pld-rm", LX("plx.remove", "Remove"), ic("x"))}</span>` : "";
    let body = ""; try { body = def.html(); } catch (e) { body = ""; }
    return `<section class="card pld-w" data-pld-w="${esc(w.id)}" style="grid-column:span ${clamp(w.w, 1, 4)};grid-row:span ${clamp(w.h, 1, 4)}" aria-label="${esc(title)}"><div class="plh-wh"><b>${esc(title)}</b>${tools}</div><div class="pld-wb">${body}</div>${ed ? `<button type="button" class="pld-rz" data-pld-rz="${esc(w.id)}" data-d="${esc(d.id)}" aria-label="${esc(T("resize", "Resize {name} (arrow keys)", { name: title }))}" title="${esc(T("resize", "Resize {name} (arrow keys)", { name: title }))}"></button>` : ""}</section>`;
  }
  /** A dashboard page: its widgets on the grid, Edit, and the add-widget picker while editing. */
  function dashBody(d) {
    const ed = !!ui().edit; const ws = d.widgets || [];
    const head = `<div class="hstack pld-head"><button type="button" class="btn ${ed ? "on" : ""}" data-act="pld-edit" aria-pressed="${ed}">${ic("edit")}${esc(X("customize", "Customize"))}</button>${ed ? `<label class="lbl">${esc(X("addWidget", "Add a widget"))}<select class="ctl sm" data-act-change="pld-add" data-d="${esc(d.id)}"><option value="">…</option>${KINDS().map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label><form class="hstack" data-form="pld-ren" data-d="${esc(d.id)}" autocomplete="off"><input class="ctl sm" name="name" maxlength="80" value="${esc(d.name)}" aria-label="${esc(T("namePh", "Dashboard name"))}"><button class="btn sm">${esc(LX("ox.rename", "Rename"))}</button></form>` : ""}</div>`;
    return head + (ws.length ? `<div class="pld-grid ${ed ? "edit" : ""}" data-pld-grid="${esc(d.id)}">${ws.map((w, i) => widgetHTML(d, w, i, ws.length, ed)).join("")}</div>` : `<p class="muted">${esc(T("empty", "No widgets yet. Choose Customize to add some."))}</p>`);
  }
  const wOf = (d, id) => (d.widgets || []).find(w => w.id === id);
  /** Resize a widget by dw columns and dh rows (1–4 each) and save. */
  function resize(el, dw, dh) { const d = byId(el.dataset.d); const w = d && wOf(d, el.dataset.v); if (!w) return; w.w = clamp((w.w || 1) + dw, 1, 4); w.h = clamp((w.h || 1) + dh, 1, 4); save(d); refocus(el); }
  /** Move a widget one place in direction dir and save. */
  function move(el, dir) { const d = byId(el.dataset.d); if (!d) return; const a = d.widgets || []; const i = a.findIndex(w => w.id === el.dataset.v), j = i + dir; if (i < 0 || j < 0 || j >= a.length) return; const [x] = a.splice(i, 1); a.splice(j, 0, x); save(d); refocus(el); }
  /** Put focus back on the same button after the redraw. */
  const refocus = el => { const act = el.dataset.act, v = el.dataset.v; setTimeout(() => { const b = document.querySelector(`#viewBody [data-act="${CSS.escape(act)}"][data-v="${CSS.escape(v)}"]`) || document.querySelector(`#viewBody [data-pld-w="${CSS.escape(v)}"] .pld-rz`); if (b && !b.disabled) b.focus(); }, 0); };
  Object.assign(ACT, {
    "form:pld-new": f => { const n = f.name.value.trim().slice(0, 80); if (!n) return; const d = { id: "pld" + newId(), name: n, updatedAt: Date.now(), widgets: [{ id: "pldw" + newId(), kind: "assigned", w: 2, h: 2 }, { id: "pldw" + newId(), kind: "work", w: 2, h: 1 }] }; setSetting("dashboards", list().concat([d])); ui().edit = true; go("dash-" + d.id); },
    "form:pld-ren": f => { const d = byId(f.dataset.d); const n = f.name.value.trim().slice(0, 80); if (!d || !n) return; d.name = n; invalidateHeader(); save(d); render(); },
    "pld-del": (el, e, c) => { const u = ui(); if (u.del !== c.v) { u.del = c.v; renderBody(); return; } u.del = null; setSetting("dashboards", list().filter(d => d.id !== c.v)); renderBody(); },
    "pld-edit": () => { ui().edit = !ui().edit; renderBody(); },
    "pld-add": el => { const d = byId(el.dataset.d); const k = el.value; if (!d || !k) return; const w = Object.assign({ id: "pldw" + newId(), kind: k, w: k === "dash" || k === "assigned" || k === "created" ? 2 : 1, h: k === "work" || k === "links" ? 1 : 2 }, k === "links" ? { links: [] } : k === "dash" ? { axis: "state", chart: "bar", src: "" } : {}); d.widgets = (d.widgets || []).concat([w]); save(d); },
    "pld-rm": el => { const d = byId(el.dataset.d); if (!d) return; d.widgets = (d.widgets || []).filter(w => w.id !== el.dataset.v); save(d); },
    "pld-mv-l": el => move(el, -1), "pld-mv-r": el => move(el, 1),
    "pld-w-": el => resize(el, -1, 0), "pld-w+": el => resize(el, 1, 0), "pld-h-": el => resize(el, 0, -1), "pld-h+": el => resize(el, 0, 1),
  });
  /* the corner handle: drag to a size (snapped to grid cells), or arrow keys */
  document.addEventListener("keydown", e => {
    const h = e.target && e.target.closest && e.target.closest(".pld-rz"); if (!h) return;
    const m = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]; if (!m) return;
    e.preventDefault(); resize({ dataset: { d: h.dataset.d, v: h.dataset.pldRz, act: "" } }, m[0], m[1]);
  });
  let drag = null;
  document.addEventListener("pointerdown", e => {
    const h = e.target && e.target.closest && e.target.closest(".pld-rz"); if (!h || e.button !== 0) return;
    const card = h.closest(".pld-w"), grid = h.closest(".pld-grid"); if (!card || !grid) return;
    const gs = getComputedStyle(grid); const cols = Math.max(1, gs.gridTemplateColumns.split(" ").filter(Boolean).length); const gap = parseFloat(gs.columnGap) || 12;
    const r = card.getBoundingClientRect(); const cw = (grid.clientWidth - gap * (cols - 1)) / cols; const rh = parseFloat(gs.gridAutoRows) || 150;
    drag = { h, card, x: e.clientX, y: e.clientY, w0: r.width, h0: r.height, cw: cw + gap, rh: rh + gap, cols }; e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ }
  });
  document.addEventListener("pointermove", e => {
    if (!drag) return; const nw = clamp((drag.w0 + e.clientX - drag.x) / drag.cw + 0.5, 1, Math.min(4, drag.cols)), nh = clamp((drag.h0 + e.clientY - drag.y) / drag.rh + 0.5, 1, 4);
    drag.nw = nw; drag.nh = nh; drag.card.style.gridColumn = "span " + nw; drag.card.style.gridRow = "span " + nh;
  });
  document.addEventListener("pointerup", () => {
    if (!drag) return; const g = drag; drag = null; if (g.nw == null) return;
    const d = byId(g.h.dataset.d); const w = d && wOf(d, g.h.dataset.pldRz); if (!w || (w.w === g.nw && w.h === g.nh)) return; w.w = g.nw; w.h = g.nh; save(d);
  });

  /* ---------- Your work ---------- */
  const isOpenT = t => !t.deletedAt && isOpen(t);
  /** Horizontal bars of [label, count] rows in the given order (the work page's charts). */
  const bars = (rows, label) => `<div class="plr-bars pld-chart" role="img" aria-label="${esc(label + ": " + rows.map(([l, n]) => l + " " + n).join(", "))}">${rows.map(([l, n]) => `<div class="plr-bar"><span class="plr-bl">${esc(l)}</span><span class="plr-bt"><i style="width:${(n / Math.max(1, ...rows.map(r => r[1])) * 100).toFixed(1)}%"></i></span><b>${n}</b></div>`).join("")}</div>`;
  /** Items completed in each of the last 12 weeks (oldest first) as columns. */
  function weeksChart(ts) {
    const wk = 7 * 864e5; const end = new Date(today() + "T00:00:00").getTime() + 864e5; const n = Array(12).fill(0);
    ts.forEach(t => { const c = t.completedAt; if (!c || c >= end || c < end - 12 * wk) return; n[11 - Math.floor((end - 1 - c) / wk)]++; });
    const max = Math.max(1, ...n); const label = T("weeks", "Completed in the last 12 weeks");
    return `<figure class="pld-wk"><figcaption class="muted pl-small">${esc(label)}</figcaption><svg viewBox="0 0 240 64" role="img" aria-label="${esc(label + ": " + n.join(", "))}">${n.map((v, i) => `<rect x="${i * 20 + 2}" y="${(60 - v / max * 56).toFixed(1)}" width="16" height="${(v / max * 56).toFixed(1)}" rx="2" fill="var(--accent)"><title>${v}</title></rect>`).join("")}<line x1="0" y1="60.5" x2="240" y2="60.5" stroke="var(--line)"/></svg></figure>`;
  }
  /** The Your work page (yours, or a member's through "Work of"): assigned, created and subscribed items, counts, charts and recent activity, with tabs. */
  function workBody() {
    const u = ui(); const ts = all().filter(t => !t.deletedAt); const K = keysFor(u.who); const who = u.who ? people().find(x => lc(x.key) === lc(u.who)) : null;
    const sets = { assigned: ts.filter(t => mine(t, K)), created: ts.filter(t => byMe(t.createdBy, K)), subscribed: who ? [] : ts.filter(t => t.subscribed === true) };
    const mineAll = ts.filter(t => mine(t, K) || byMe(t.createdBy, K)); const open = mineAll.filter(isOpenT); const td = today();
    const overdue = open.filter(t => t.due && String(t.due).slice(0, 10) < td).length; const since = Date.now() - 30 * 864e5;
    const done30 = mineAll.filter(t => t.completedAt && t.completedAt >= since).length; const pr = Plane.progress(mineAll, planeGroupOf);
    const name = who ? String(who.name) : String(S.settings.myName || "").trim() || X("me", "Me");
    const stat = (n, l) => `<div class="pld-stat"><b class="mono">${n}</b><span class="muted">${esc(l)}</span></div>`;
    const ppl = people();
    const pick = ppl.length ? `<label class="lbl pld-who">${esc(T("whose", "Work of"))} <select class="ctl sm" data-act-change="pld-who" aria-label="${esc(T("whose", "Work of"))}"><option value="">${esc(X("me", "Me"))}</option>${ppl.map(x => `<option value="${esc(x.key)}" ${who && who.key === x.key ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : "";
    let h = `<div class="pld-me"><span class="pld-av" aria-hidden="true">${esc(name.slice(0, 1).toUpperCase())}</span><div><h2 class="pld-name">${esc(name)}</h2>${S.settings.myName || who ? "" : `<p class="muted pl-small">${esc(X("w.assignedEmpty", "Nothing is assigned to you. Set your name in a Filters menu (My items) or Settings."))}</p>`}</div>${pick}</div>`;
    h += `<div class="pld-stats" role="group" aria-label="${esc(X("w.work", "Your work"))}">${stat(sets.assigned.filter(isOpenT).length, X("w.assigned", "Assigned to me"))}${stat(sets.created.length, X("w.created", "Created by me"))}${stat(sets.subscribed.length, X("subscribed", "Subscribed"))}${stat(overdue, T("overdue", "Overdue"))}${stat(done30, T("done30", "Done in 30 days"))}</div>`;
    h += `<div class="plh-work pld-groups">${Plane.GROUPS.map(g => `<span class="plh-wk">${PLV.stateIcon(g.key, g.color)}<b class="mono">${pr.byGroup[g.key]}</b><span class="muted">${esc(X("sg." + g.key, g.label))}</span></span>`).join("")}</div>`;
    // charts (FULL-PLANE 99): open items by priority and by state group, and the last 12 weeks of completions
    const byPrio = new Map(); open.forEach(t => { const l = t.priority ? prioLabel(t.priority) : LX("plx.noPriority", "No priority"); byPrio.set(l, (byPrio.get(l) || 0) + 1); });
    h += `<div class="pld-charts"><section class="card"><b>${esc(T("byPrio", "Open items by priority"))}</b>${byPrio.size ? bars([...byPrio.entries()].sort((a, b) => b[1] - a[1]), T("byPrio", "Open items by priority")) : `<p class="muted">${esc(X("noItems", "No work items yet."))}</p>`}</section>`
      + `<section class="card"><b>${esc(T("byState", "Items by state"))}</b>${bars(Plane.GROUPS.map(g => [X("sg." + g.key, g.label), pr.byGroup[g.key] || 0]), T("byState", "Items by state"))}</section><section class="card">${weeksChart(mineAll)}</section></div>`;
    const tabs = [["assigned", X("w.assigned", "Assigned to me")], ["created", X("w.created", "Created by me")], ["subscribed", X("subscribed", "Subscribed")], ["activity", T("activity", "Recent activity")]];
    h += `<nav class="zk-tabs pld-tabs" role="tablist" aria-label="${esc(X("w.work", "Your work"))}">${tabs.map(([k, l]) => `<button type="button" role="tab" class="zk-tab ${u.tab === k ? "on" : ""}" aria-selected="${u.tab === k}" data-act="pld-tab" data-v="${k}">${esc(l)}${k !== "activity" ? ` <span class="n">${sets[k].filter(isOpenT).length}</span>` : ""}</button>`).join("")}</nav>`;
    if (u.tab === "activity") {
      const feed = OrgX.activityFeed(ts.filter(t => mine(t, K) || byMe(t.createdBy, K) || (t.activity || []).some(a => byMe(a.by, K))), [], { limit: 30 }).filter(e => byMe(e.by, K));
      h += feed.length ? `<div class="list pld-act">${feed.map(e => `<div class="row" data-act="open" data-id="${esc(e.taskId)}" role="button" tabindex="0"><div class="row-main"><div class="row-title">${esc(e.title || "")}</div><div class="row-meta"><span>${esc(actLine(e))}</span><span>${esc(new Date(e.at).toLocaleString())}</span></div></div></div>`).join("")}</div>` : `<p class="muted">${esc(LX("ox.actEmpty", "No activity yet"))}</p>`;
    } else {
      const rows = sets[u.tab].filter(isOpenT).sort(byDefault);
      h += rows.length ? rowsList(0, rows.slice(0, 100)) : `<p class="muted">${esc(X("noItems", "No work items yet."))}</p>`;
    }
    return h;
  }
  /** One activity entry's label (added, completed, deleted, changed). */
  const actLine = e => (e.kind === "added" ? LX("ox.actLineAdded", "Added") : e.kind === "completed" ? LX("ox.actLineDone", "Completed") : e.kind === "deleted" ? LX("ox.actLineDeleted", "Deleted") : e.kind === "reopened" ? LX("ox.actLineReopened", "Reopened") : LX("ox.actLineChanged", "Changed {field}: {from} → {to}", { field: e.field, from: String(e.from == null ? "—" : e.from).slice(0, 40), to: String(e.to == null ? "—" : e.to).slice(0, 40) }));
  ACT["pld-tab"] = (el, e, c) => { ui().tab = c.v; renderBody(); };
  ACT["pld-who"] = el => { ui().who = el.value || ""; renderBody(); }; // a member's profile: the same page for them

  /** BODY pld: the Your work page, the Dashboards list or one dashboard by route. */
  function body(m) {
    const r = String(m.route || "");
    if (r === "your-work") return workBody();
    if (r === "dashboards") return listBody();
    const d = byId(r.slice(5)); return d ? dashBody(d) : `<p class="muted">${esc(T("gone", "Dashboard not found."))}</p>`;
  }
  addStyle(`
  .pld-new{flex-wrap:wrap;margin-bottom:12px}.pld-new .ctl{flex:1 1 200px;min-width:0}.pld-open{text-align:left}
  .pld-head{flex-wrap:wrap;gap:8px;margin-bottom:12px}.pld-head form{flex-wrap:nowrap}
  .pld-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:150px;gap:12px;grid-auto-flow:dense}
  .pld-w{position:relative;display:flex;flex-direction:column;gap:6px;min-width:0;overflow:hidden}.pld-wb{overflow:auto;min-height:0;flex:1}
  .pld-tools{flex-wrap:wrap;gap:2px}.pld-grid.edit .pld-w{outline:1px dashed var(--line);outline-offset:2px}
  .pld-rz{position:absolute;right:2px;bottom:2px;width:18px;height:18px;border:0;padding:0;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--muted) 50%);border-radius:0 0 6px 0;opacity:.7}.pld-rz:focus-visible{outline:2px solid var(--accent);opacity:1}
  .pld-me{display:flex;gap:12px;align-items:center;margin-bottom:12px}.pld-av{width:48px;height:48px;border-radius:50%;background:var(--accent);color:var(--bg);display:grid;place-items:center;font-size:22px;font-weight:700;flex:0 0 auto}.pld-name{margin:0}
  .pld-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-bottom:10px}.pld-stat{border:1px solid var(--line);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column}.pld-stat b{font-size:24px}
  .pld-who{margin-inline-start:auto}.pld-me{flex-wrap:wrap}.pld-charts{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:8px;margin-bottom:10px}.pld-charts .card{display:flex;flex-direction:column;gap:6px;min-width:0}.pld-wk{margin:0}.pld-wk svg{width:100%;height:64px}
  .pld-groups{margin-bottom:10px}.pld-tabs{margin-bottom:8px;flex-wrap:wrap}
  @media (max-width:600px){.pld-grid{grid-template-columns:minmax(0,1fr);grid-auto-rows:minmax(150px,auto)}.pld-w{grid-column:auto!important;grid-row:auto!important}}
  `);
  return Object.assign(W, { body, mine, byMe, myKeys, assigneeKeys, list, people, keysFor });
})();
globalThis.PlaneDash = PlaneDash; // read as globalThis.PlaneDash by the start-up stub that loads this file
