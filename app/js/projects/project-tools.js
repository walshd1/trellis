/* Wave 13 B (clean-room build): projects, areas, review, bulk editing. Prefix w13b, strings
 * w13b.*. Loaded on first use by the w13b() / w13h() stubs in js/core/ui-base.js (nothing here at start-up).
 *   129 Deleting a project: one chooser behind every delete entry (project menu, Projects list ⋯ / right-click, sidebar menu
 *       and Delete key, History) — keep its tasks without a project, or move them to Trash too. Setting
 *       S.settings.projectDeleteTasks "ask" | "keep" | "trash" (synced, gtd group; unset = ask). A project without live
 *       tasks never asks. Restoring the project takes its detached tasks back (js/projects/project-menu.js, prevProjectId).
 *   119 Columns layout of a project's List view (per device: lpGet("pjColumns")[pid]). Cards move between columns through
 *       the list view's own drag and drop (js/projects/project-pages.js .pj-list / .pj-sec-list / data-drag-task → listReorder);
 *       headers reorder sections (sectionsReorder); Alt+←/→ moves a focused card; Shift+wheel or the middle button pans.
 *   132 Area switcher (per device: lpGet("areaSwitcher") "buttons" | "switcher"): one control at the bottom of the sidebar,
 *       in the header under 768 px; same S.ui.areaFilter as the buttons and the 1–9 / 0 keys.
 *   N3  Weekly review look-back details: recapHTML(done) under the counts (per device: lpGet("rvRecapGroup")).
 *   N4  Bulk time estimate (estBulkHTML in the bulk bar); the "No estimate" filter value is js/core/ui-base.js + js/core/parse.js.
 * Tests: test/w13-org.smoke.js. */
"use strict";
ProjectTools = (() => {
  const T = LXP("w13b.");
  const H = s => esc(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- 129: deleting a project ---------- */
  const familyOf = pid => [pid, ...projectDescendants(pid)];
  const liveOf = ids => all().filter(t => ids.includes(t.projectId));
  function trashProj(pid, withTasks) {
    const p = S.projects[pid]; if (!p || p.deletedAt) return 0;
    const ids = familyOf(pid), n = liveOf(ids).length, name = p.name, box = $("#toasts"), last = box && box.lastElementChild;
    if (n && globalThis.recoverySnapshot) recoverySnapshot("Before deleting project “" + name + "”");
    Store.batch(() => trashProject(pid, withTasks));
    if (box && box.lastElementChild && box.lastElementChild !== last) box.lastElementChild.remove(); // its own notice: replaced below
    toast(!n ? T("done0", "Deleted “{name}”.", { name }) : withTasks ? T("doneTrash", "Deleted “{name}” and moved {count, plural, one {its task} other {its # tasks}} to Trash.", { name, count: n }) : T("doneKeep", "Deleted “{name}”. {count, plural, one {Its task now has no project.} other {Its # tasks now have no project.}}", { name, count: n }), () => restoreProject(pid));
    if (ids.some(id => S.route === "project-" + id)) go("projects");
    return n;
  }
  const SERVICES = { mstodo: "Microsoft To Do", planner: "Microsoft Planner" };
  /** The other services that lose their copy when tasks go to Trash here (two-way Google Tasks, To Do and Planner) → {count, names}. */
  function elsewhereOf(tasks) {
    const gt = (S.settings.gxTasks || {}).direction !== "import", names = new Set();
    const linked = tasks.filter(t => { const n = t.gxTasks && gt ? "Google Tasks" : t.ext && !t.ext.removed ? SERVICES[t.ext.system] : ""; if (n) names.add(n); return !!n; });
    return { count: linked.length, names: [...names].sort().join(", ") };
  }
  /** Every delete entry calls this: asks (keep / Trash too / cancel) unless the setting or an empty project decides. Tasks that
   *  would be deleted in another service too are always asked about, with a choice that leaves them there. */
  function delProject(pid) {
    const p = S.projects[pid]; if (!p || p.deletedAt) return;
    const tasks = liveOf(familyOf(pid)), n = tasks.length, m = S.settings.projectDeleteTasks, far = elsewhereOf(tasks);
    if (!n || m === "keep" || (m === "trash" && !far.count)) return void trashProj(pid, m === "trash");
    const subs = projectDescendants(pid).length;
    openModal(`<h2>${H(T("delQ", "Delete “{name}”?", { name: p.name }))}</h2><p class="sub">${subs ? H(T("delSubs", "{count, plural, one {Its sub-project goes to Trash too.} other {Its # sub-projects go to Trash too.}}", { count: subs })) + " " : ""}${H(T("delTasks", "{count, plural, one {It has one task.} other {It has # tasks.}} What should happen to them?", { count: n }))}</p>${far.count ? `<p class="callout w13b-far">${H(T("farWarn", "Also in {names}: {count, plural, one {# task} other {# tasks}}. Moving tasks to Trash deletes them there too, unless you leave them there.", far))}</p>` : ""}
      <div class="stack"><button type="button" class="btn primary choice" data-act="w13b-del" data-id="${H(pid)}" data-v="keep">${ic("folder")}${H(T("keep", "Keep the tasks, without a project"))}</button><button type="button" class="btn danger" data-act="w13b-del" data-id="${H(pid)}" data-v="trash">${ic("trash")}${H(far.count ? T("trashFar", "Move the tasks to Trash and delete them in {names}", far) : T("trash", "Move the tasks to Trash too"))}</button>${far.count ? `<button type="button" class="btn choice" data-act="w13b-del" data-id="${H(pid)}" data-v="here">${ic("trash")}${H(T("trashHere", "Move the tasks to Trash here, leave them in {names}", far))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${H(L("common.cancel"))}</button></div>`);
  }
  ACT["w13b-del"] = (el, e, c) => { closeModal(); trashProj(c.id, c.v === "here" ? "here" : c.v === "trash"); };

  /* ---------- settings (Settings → General) ---------- */
  const sel = (act, cur, opts) => `<select class="ctl" data-act-change="${act}" style="max-width:340px">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${H(l)}</option>`).join("")}</select>`;
  function settingsHTML() {
    return `<label class="lbl">${H(T("setDel", "When a project is deleted"))}${sel("w13b-set-del", S.settings.projectDeleteTasks || "ask", [["ask", T("setAsk", "Ask what to do with its tasks")], ["keep", T("setKeep", "Keep its tasks, without a project")], ["trash", T("setTrash", "Move its tasks to Trash too")]])}</label>
      <label class="lbl">${H(T("aswStyle", "Area filter style (this device)"))}${sel("w13b-set-asw", areaSw() ? "switcher" : "buttons", [["buttons", T("aswButtons", "A button beside each area")], ["switcher", T("aswSwitcher", "One switcher at the bottom of the sidebar")]])}</label>`;
  }
  ACT["w13b-set-del"] = el => { setSetting("projectDeleteTasks", el.value); };
  ACT["w13b-set-asw"] = el => { lpSet("areaSwitcher", el.value); AS.open = false; render(); };

  /* ---------- 119: Columns layout ---------- */
  const colPick = {}; // project id → section shown at narrow widths
  let CO = null, refocus = null; // CO: helpers handed over by js/projects/project-pages.js listViewHTML (reorder, secReorder)
  const secName = s => (s ? s.title || s.name || "" : LX("projects.noSection", "No section"));
  function colsHTML(R, view, o) {
    CO = o; const p = R.o, u = S.ui.pj || {}, secs = p.sections || [], ro = R.ro;
    const byId = {}; o.groups.forEach(g => { byId[g.id || ""] = g; });
    const cols = [{ sec: null, id: "" }].concat(secs.map(s => ({ sec: s, id: s.id })));
    const shown = cols.filter(c => c.sec || (byId[""] && byId[""].items.length));
    const cur = shown.some(c => c.id === colPick[p.id]) ? colPick[p.id] : shown[0].id;
    let h = `<div class="pj-list w13b-cols"><label class="w13b-colsel">${H(T("colPick", "Section"))} <select class="ctl sm" data-act-change="w13b-colsel" data-v="${H(p.id)}">${shown.map(c => `<option value="${H(c.id)}" ${c.id === cur ? "selected" : ""}>${H(secName(c.sec))}</option>`).join("")}</select></label><div class="w13b-board">`;
    cols.forEach((c, i) => {
      const g = byId[c.id] || { items: [] }, sid = c.id, s = c.sec, nm = secName(s);
      const mi = (a, label, extra = "", cls = "") => `<button type="button" class="pj-mi ${cls}" data-act="w13b-colmi" data-a="${a}" data-v="${H(sid)}" ${extra}><span>${H(label)}</span></button>`;
      let tools = ro ? "" : `<button type="button" class="icon-btn sm" data-act="pj-sec-add" data-v="${H(sid)}" aria-label="${H(LX("projects.addToSection", "Add a task to {section}", { section: nm }))}" title="${H(LX("projects.addTask", "Add task"))}">${ic("plus")}</button>`;
      if (s && !ro) {
        const menu = mi("pj-sec-rename", I7("renameSec", "Rename section")) + (p.flow === "per-section" ? mi("pj-sec-flow", I7("secFlowMode", "Section flow mode")) : "")
          + mi("pj-sec-move", T("left", "Move left"), `data-d="-1" ${i === 1 ? "disabled" : ""}`) + mi("pj-sec-move", T("right", "Move right"), `data-d="1" ${i === secs.length ? "disabled" : ""}`) + mi("pj-sec-del-ask", I7("delSecBtn", "Delete section"), "", "danger");
        tools += `<span class="pj-popwrap"><button type="button" class="icon-btn sm" data-act="pj-pop" data-v="col:${H(sid)}" aria-expanded="${u.pop === "col:" + sid}" aria-label="${H(T("colMenu", "Section actions: {name}", { name: nm }))}">${ic("dots")}</button>${u.pop === "col:" + sid ? `<div class="pj-pop right" role="menu">${menu}</div>` : ""}</span>`;
      }
      if (s && u.confirm === "secdel:" + sid) tools = `<button type="button" class="btn danger sm" data-act="pj-sec-del" data-v="${H(sid)}">${H(I7("delSecBtn", "Delete section"))}</button><button type="button" class="btn sm" data-act="pj-back">${H(I7("keep", "Keep"))}</button>`;
      const title = s && u.rename === "sec:" + sid ? `<form data-form="pj-sec-name" data-v="${H(sid)}" class="pj-inline"><input class="ctl sm" name="name" value="${H(nm)}" aria-label="${H(I7("renameSec", "Rename section"))}"></form>` : `<b class="w13b-col-t">${H(nm)}</b>`;
      const adding = !ro && u.secAdd === (sid || "__none") ? `<form class="pj-secaddform" data-form="pj-sec-add" data-v="${H(sid)}"><input class="ctl sm" name="t" placeholder="${H(LX("projects.secAddPh", "Add a task to this section, then press Enter"))}" aria-label="${H(LX("projects.addTask", "Add task"))}" autocomplete="off"></form>` : "";
      const rows = g.items.map(t => rowHTML(t, Object.assign(o.rowOpts(t), { drag: !ro && !isDoneStatus(t) })).replace('<div class="row ', '<div tabindex="0" class="row ')).join("");
      h += `<section class="w13b-col${s ? "" : " w13b-none"}${!s && !g.items.length ? " w13b-empty" : ""}${sid === cur ? " on" : ""}" data-col="${H(sid)}" aria-label="${H(nm)}"><div class="w13b-col-h"${s && !ro && secs.length > 1 ? ` draggable="true" data-w13b-coldrag="${H(sid)}"` : ""}>${title}<span class="n">${g.items.filter(isOpen).length}</span><span class="sp"></span>${tools}</div>${adding}<div class="list pj-sec-list w13b-col-b" data-sec="${H(sid)}">${rows}</div></section>`;
    });
    return h + `</div></div>`;
  }
  ACT["w13b-colsel"] = el => { colPick[el.dataset.v] = el.value; renderBody(); };
  ACT["w13b-colmi"] = (el, e, c) => { if (S.ui.pj) S.ui.pj.pop = null; const f = ACT[el.dataset.a]; if (f) f(el, e, c); scheduleRender(); };
  // a column header dragged onto another column reorders the sections (the list view's section order)
  // any drag inside a board marks it (w13b-drag); a column header drags its column (dragDrop, js/core/ui-helpers.js)
  document.addEventListener("dragstart", e => { const b = e.target.closest && e.target.closest(".w13b-cols"); if (b) b.classList.add("w13b-drag"); });
  document.addEventListener("dragend", () => $$(".w13b-drag").forEach(x => x.classList.remove("w13b-drag")));
  const half = (c, e) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left + r.width / 2; };
  dragDrop({
    src: ".w13b-cols [data-w13b-coldrag]", dst: ".w13b-col:not(.w13b-none)", over: ["w13b-over-l", "w13b-over-r"],
    start: hd => { S.dragging = true; return hd.dataset.w13bColdrag; }, // S.dragging: the redraw waits for dragend
    ok: (k, c) => !!c.closest("[data-pv]"), mark: (c, e) => (half(c, e) ? "w13b-over-r" : "w13b-over-l"),
    drop: (cd, c, e) => {
      const p = CO && S.projects[c.closest("[data-pv]").dataset.oid]; if (!p) return;
      const ids = (p.sections || []).map(s => s.id).filter(x => x !== cd); let j = ids.indexOf(c.dataset.col); if (j < 0) return;
      if (half(c, e)) j++;
      CO.secReorder(p.id, cd, j);
    },
    end: () => { S.dragging = false; renderBody(); }
  });
  // pan: middle button drag, Shift+wheel
  document.addEventListener("mousedown", e => {
    const b = e.button === 1 && e.target.closest && e.target.closest(".w13b-board"); if (!b) return;
    e.preventDefault(); const x0 = e.clientX, s0 = b.scrollLeft;
    const mv = ev => { b.scrollLeft = s0 - (ev.clientX - x0); }, up = () => { removeEventListener("mousemove", mv); removeEventListener("mouseup", up); };
    addEventListener("mousemove", mv); addEventListener("mouseup", up);
  });
  document.addEventListener("wheel", e => { const b = e.shiftKey && e.target.closest && e.target.closest(".w13b-board"); if (b && e.deltaY && !e.deltaX) { b.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  // Alt+←/→ on a focused card: previous / next section
  document.addEventListener("keydown", e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const row = document.activeElement && document.activeElement.closest && document.activeElement.closest(".w13b-col .row[data-id]");
    const root = row && row.closest("[data-pv]"); if (!root || root.classList.contains("ro") || !CO) return;
    const p = S.projects[root.dataset.oid], t = S.tasks[row.dataset.id]; if (!p || !t) return;
    e.preventDefault(); e.stopPropagation();
    const order = [""].concat((p.sections || []).map(s => s.id)), j = Math.max(0, order.indexOf(t.sectionId || "")) + (e.key === "ArrowLeft" ? -1 : 1);
    if (j < 0 || j >= order.length) return;
    refocus = t.id; colPick[p.id] = order[j]; CO.reorder(p.id, root.dataset.vid, t.id, order[j] || null, 1e9);
  }, true);
  AFTER.push(() => { if (!refocus) return; const r = $(`.w13b-col .row[data-id="${CSS.escape(refocus)}"]`); refocus = null; if (r) r.focus(); });

  /* ---------- 132: area switcher ---------- */
  const AS = { open: false, where: "side" };
  const aswItems = () => visibleAreas().map(a => ({ id: a.id, name: a.name, color: a.color })).concat([{ id: "__none", name: L("nav.noArea") }]);
  function aswSummary() {
    const f = S.ui.areaFilter || {}, chosen = aswItems().filter(x => f[x.id]);
    if (!chosen.length) return { text: T("all", "All areas"), tip: "" };
    const first = chosen.find(x => f[x.id] === "in") || chosen[0];
    return { text: first.name + (chosen.length > 1 ? " +" + (chosen.length - 1) : ""), out: f[first.id] === "out", tip: chosen.map(x => (f[x.id] === "in" ? T("tipIn", "Showing {name}", x) : T("tipOut", "Hiding {name}", x))).join(", ") };
  }
  const hint = () => LX("ix.areaFilter", "Filter by area: selected → excluded → off");
  function aswInner() {
    const s = aswSummary(), f = S.ui.areaFilter || {};
    let h = `<div class="w13b-asw-row"><button type="button" class="w13b-asw-btn${s.out ? " out" : ""}" data-act="w13b-asw" aria-haspopup="listbox" aria-expanded="${AS.open}" title="${H(s.tip || hint())}" aria-label="${H(T("label", "Filter by area") + ": " + (s.tip || s.text))}">${ic("area")}<span class="w13b-asw-sum">${H(s.text)}</span></button>${s.tip ? `<button type="button" class="icon-btn sm" data-act="w13b-asw-x" aria-label="${H(T("clear", "Clear the area filter"))}" title="${H(T("clear", "Clear the area filter"))}">${ic("x")}</button>` : ""}</div>`;
    if (AS.open) h += `<div class="w13b-asw-list" role="listbox" aria-multiselectable="true" aria-label="${H(hint())}">${aswItems().map(x => `<button type="button" role="option" class="w13b-asw-opt ${f[x.id] || ""}" data-act="w13b-asw-cyc" data-v="${H(x.id)}" aria-selected="${f[x.id] === "in"}" title="${H(f[x.id] === "in" ? T("tipIn", "Showing {name}", x) : f[x.id] === "out" ? T("tipOut", "Hiding {name}", x) : hint())}">${f[x.id] === "in" ? ic("check", "i mini") : f[x.id] === "out" ? ic("x", "i mini") : `<span class="dot" style="background:${H(x.color || "var(--muted)")};margin:0"></span>`}<span>${H(x.name)}</span></button>`).join("")}</div>`;
    return h;
  }
  /** The sidebar control's HTML (js/core/ui-base.js renderSide); also refreshes the header copy and keeps keyboard focus. */
  function aswHTML() {
    const ae = document.activeElement, had = ae && ae.closest && ae.closest(".w13b-asw"), v = had && (ae.dataset.v || (ae.dataset.act === "w13b-asw" ? "btn" : null));
    let top = $(".top>.w13b-asw"); const tt = $("#topTitle");
    if (!top && tt) { top = document.createElement("div"); top.className = "w13b-asw"; top.dataset.w13bAsw = "top"; tt.before(top); }
    if (top) top.innerHTML = aswInner();
    if (v) queueMicrotask(() => { const box = $(`[data-w13b-asw="${AS.where}"]`); const el = box && (v === "btn" ? box.querySelector(".w13b-asw-btn") : box.querySelector(`[data-v="${CSS.escape(v)}"]`)); if (el) el.focus(); });
    return aswInner();
  }
  const whereOf = el => { const b = el.closest && el.closest("[data-w13b-asw]"); return b ? b.dataset.w13bAsw : AS.where; };
  ACT["w13b-asw"] = el => {
    AS.open = !AS.open; AS.where = whereOf(el); renderSide();
    const box = $(`[data-w13b-asw="${AS.where}"]`), o = box && box.querySelector(AS.open ? ".w13b-asw-opt" : ".w13b-asw-btn"); if (o) o.focus();
  };
  ACT["w13b-asw-cyc"] = (el, e, c) => {
    const f = S.ui.areaFilter = S.ui.areaFilter || {}; AS.where = whereOf(el);
    f[c.v] = !f[c.v] ? "in" : f[c.v] === "in" ? "out" : undefined; if (!f[c.v]) delete f[c.v];
    el.focus(); render();
  };
  ACT["w13b-asw-x"] = () => { S.ui.areaFilter = {}; render(); };
  const closeAsw = focusBtn => { AS.open = false; renderSide(); if (focusBtn) { const b = $(`[data-w13b-asw="${AS.where}"] .w13b-asw-btn`); if (b) b.focus(); } };
  document.addEventListener("click", e => { if (AS.open && e.target.isConnected && !(e.target.closest && e.target.closest(".w13b-asw"))) closeAsw(false); });
  document.addEventListener("keydown", e => {
    if (!AS.open) return; const ae = document.activeElement, box = ae && ae.closest && ae.closest(".w13b-asw"); if (!box) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeAsw(true); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const opts = $$(".w13b-asw-opt", box); if (!opts.length) return; e.preventDefault();
    const i = opts.indexOf(ae), d = e.key === "ArrowDown" ? 1 : -1;
    opts[i < 0 ? (d > 0 ? 0 : opts.length - 1) : (i + d + opts.length) % opts.length].focus();
  }, true);

  /* ---------- N4: bulk time estimate ---------- */
  const PRESETS = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240];
  function estBulkHTML() {
    if (S.settings.estimates === false) return "";
    return `<select class="ctl sm" data-act-change="w13b-est" aria-label="${H(T("est", "Time estimate"))}"><option value="">${H(T("estKeep", "Estimate: no change"))}</option>${PRESETS.map(m => `<option value="${m}">${H(fmtEst(m))}</option>`).join("")}<option value="custom">${H(T("estCustom", "Custom…"))}</option><option value="clear">${H(T("estClear", "Clear the estimate"))}</option></select>`;
  }
  function setEst(v) {
    const ids = [...S.sel].filter(id => S.tasks[id]); if (!ids.length) return;
    const prev = ids.map(id => [id, S.tasks[id].estimate ?? null]);
    Store.batch(() => ids.forEach(id => updateTask(id, { estimate: v }))); // one change set: one undo step
    toast(v ? T("estSet", "Estimate {est} set on {count, plural, one {one task} other {# tasks}}.", { count: ids.length, est: fmtEst(v) }) : T("estCleared", "Estimate cleared on {count, plural, one {one task} other {# tasks}}.", { count: ids.length }),
      () => Store.batch(() => prev.forEach(([id, x]) => { if (S.tasks[id]) updateTask(id, { estimate: x }); })));
  }
  ACT["w13b-est"] = el => {
    const v = el.value; el.value = ""; if (!v) return;
    if (v !== "custom") return void setEst(v === "clear" ? null : +v);
    openModal(`<form data-form="w13b-est" class="stack"><h2>${H(T("est", "Time estimate"))}</h2><label class="lbl">${H(T("estMin", "Minutes"))}<input class="ctl" type="number" name="m" min="1" max="10000" step="1" value="30" required></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${H(L("common.cancel"))}</button><button class="btn primary">${H(L("bulk.apply"))}</button></div></form>`);
  };
  ACT["form:w13b-est"] = f => { const m = Math.round(+f.m.value); closeModal(); if (m > 0) setEst(m); };

  /* ---------- N3: weekly review look-back details ---------- */
  const RC = { open: false };
  function recapHTML(done) {
    if (!done || !done.length) return "";
    const by = lpGet("rvRecapGroup", "project") === "area" ? "area" : "project", est = S.settings.estimates !== false, groups = new Map();
    done.forEach(t => {
      const o = by === "area" ? areaById(taskAreaId(t)) : S.projects[t.projectId], k = o ? o.id : "";
      if (!groups.has(k)) groups.set(k, { name: o ? o.name : L(by === "area" ? "filters.noArea" : "filters.noProject"), items: [] });
      groups.get(k).items.push(t);
    });
    const body = [...groups.entries()].sort((a, b) => (a[0] === "") - (b[0] === "") || a[1].name.localeCompare(b[1].name)).map(([, g]) => {
      const e = g.items.reduce((s, t) => s + (t.estimate || 0), 0), sp = g.items.reduce((s, t) => s + (t.timeSpent || 0), 0);
      return `<div class="w13b-rg"><div class="w13b-rg-h"><b>${H(g.name + " (" + g.items.length + ")")}</b>${est && e ? `<span class="muted">${H(T("rEst", "{time} estimated", { time: fmtEst(e) }))}</span>` : ""}${sp ? `<span class="muted">${H(T("rSpent", "{time} tracked", { time: fmtEst(sp) }))}</span>` : ""}</div><ul>${g.items.map(t => `<li><button type="button" class="w13b-rt" data-act="w13b-rview" data-id="${H(t.id)}">${H(t.title || "…")}</button></li>`).join("")}</ul></div>`;
    }).join("");
    return `<details class="w13b-recap" ${RC.open ? "open" : ""}><summary>${H(T("recap", "Details"))}</summary><span class="seg sm" role="group">${[["project", T("byProject", "By project")], ["area", T("byArea", "By area")]].map(([v, l]) => `<button type="button" class="${by === v ? "on" : ""}" data-act="w13b-rgrp" data-v="${v}" aria-pressed="${by === v}">${H(l)}</button>`).join("")}</span>${body}</details>`;
  }
  document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("w13b-recap")) RC.open = e.target.open; }, true);
  ACT["w13b-rgrp"] = (el, e, c) => { lpSet("rvRecapGroup", c.v); RC.open = true; renderBody(); };
  ACT["w13b-rview"] = (el, e, c) => { // read-only: what was done, nothing to edit
    const t = S.tasks[c.id]; if (!t) return; const p = S.projects[t.projectId], a = areaById(taskAreaId(t));
    const meta = [t.completedAt && T("roDone", "Completed {when}", { when: fmtDate(ymd(new Date(t.completedAt))) }), p && p.name, a && a.name, t.estimate && S.settings.estimates !== false && fmtEst(t.estimate), t.timeSpent && T("rSpent", "{time} tracked", { time: fmtEst(t.timeSpent) })].filter(Boolean);
    openModal(`<h2>${H(t.title || "…")}</h2>${meta.length ? `<p class="muted">${meta.map(H).join(" · ")}</p>` : ""}${t.notes ? `<p class="w13b-ro-n">${H(t.notes).replace(/\n/g, "<br>")}</p>` : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${H(L("common.close"))}</button></div>`);
  };

  addStyle(`
.w13b-cols{min-width:0}
.w13b-board{display:flex;gap:12px;overflow-x:auto;align-items:flex-start;padding-bottom:8px;min-width:0}
.w13b-col{flex:0 0 272px;max-width:272px;display:flex;flex-direction:column;min-height:200px;max-height:calc(100vh - 230px);background:var(--surface-2);border:1px solid var(--line);border-radius:10px;min-width:0}
.w13b-col-h{display:flex;align-items:center;gap:6px;padding:6px 8px 6px 12px;border-bottom:1px solid var(--line);min-width:0}
.w13b-col-h[draggable]{cursor:grab}
.w13b-col-t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.w13b-col-h .n{color:var(--muted);font-size:12px}.w13b-col-h .sp{flex:1}
.w13b-col-h .pj-popwrap{position:relative}
.w13b-col .pj-secaddform{padding:6px 6px 0}
.w13b-col-b{flex:1;overflow-y:auto;padding:6px;min-height:80px}
.w13b-col .row{background:var(--surface);border:1px solid var(--line);border-radius:8px;margin-bottom:6px}
.w13b-empty{display:none}.w13b-drag .w13b-empty{display:flex}
.w13b-over-l{box-shadow:inset 3px 0 0 var(--accent)}.w13b-over-r{box-shadow:inset -3px 0 0 var(--accent)}
.w13b-colsel{display:none}
@media (max-width:599px){.w13b-colsel{display:flex;gap:6px;align-items:center;margin-bottom:8px}.w13b-col{display:none;flex:1 1 auto;max-width:none}.w13b-col.on{display:flex}}
.w13b-asw{display:flex;flex-direction:column;gap:4px;min-width:0}
#side>.w13b-asw{flex-direction:column-reverse;margin-top:auto}#side>.w13b-asw~.side-foot{margin-top:0}
.w13b-asw-row{display:flex;align-items:center;gap:4px;min-width:0}
.w13b-asw-btn{flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:34px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);font:inherit;font-size:14px;cursor:pointer}
.w13b-asw-sum{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}
.w13b-asw-btn.out .w13b-asw-sum{text-decoration:line-through}
.w13b-asw-list{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:8px;background:var(--surface);padding:4px;max-height:50vh;overflow-y:auto}
.w13b-asw-opt{display:flex;align-items:center;gap:8px;padding:6px 8px;border:0;border-radius:6px;background:none;color:var(--fg);font:inherit;font-size:14px;text-align:start;cursor:pointer}
.w13b-asw-opt:hover,.w13b-asw-opt:focus-visible{background:var(--surface-2)}
.w13b-asw-opt.in{color:var(--accent);font-weight:600}.w13b-asw-opt.out span{text-decoration:line-through;color:var(--muted)}
.top>.w13b-asw{display:none;position:relative;flex:0 1 auto;max-width:45vw}
.top>.w13b-asw .w13b-asw-list{position:absolute;top:100%;inset-inline-start:0;z-index:40;width:min(260px,calc(100vw - 24px));margin-top:4px;box-shadow:var(--shadow)}
@media (max-width:767px){#side>.w13b-asw{display:none}.top>.w13b-asw{display:flex}}
.w13b-recap{margin:12px 0 4px;border:1px solid var(--line);border-radius:10px;padding:8px 12px}
.w13b-recap summary{cursor:pointer;font-weight:600}
.w13b-recap .seg{margin:8px 0 2px}
.w13b-rg{margin-top:10px}.w13b-rg-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.w13b-rg ul{margin:4px 0 0;padding-inline-start:18px}
.w13b-rt{background:none;border:0;padding:2px 0;color:var(--fg);font:inherit;text-align:start;cursor:pointer;text-decoration:underline dotted;overflow-wrap:anywhere}
.w13b-ro-n{overflow-wrap:anywhere}
`);
  return { delProject, settingsHTML, colsHTML, aswHTML, estBulkHTML, recapHTML };
})();
