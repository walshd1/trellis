/* Trellis shell: modal, routing, event delegation, keyboard shortcuts, bulk actions, boot.
 * Loaded by a classic script tag in index.html after core.js, ui-base.js and the main view files (more feature files
 * follow it); its final lines call initBackend() (js/core/core.js). Fires route:change / route:changed and
 * quickadd:submit / quickadd:submitted, runs the modal:html pipe and the MODAL_AFTER / BULK_AFTER callbacks. ACT:
 * f-project, f-area, f-prio, f-due, ref-archived, ltb-sort / ltb-group / ltb-density / ltb-more / ltb-details,
 * trash-bulk-restore, trash-bulk-purge, bulk-status, bulk-project, bulk-dates, form:bulk-date, bulk-tag, bulk-ctx,
 * settings, examples, menu-close, nav-fold, banner-hide, tag-cycle and more; the keyboard presets (standard, Vim,
 * Emacs). Tests: test/extension-order.smoke.js, test/r10-views.smoke.js, test/r12.smoke.js, test/fixes-data.smoke.js,
 * test/wave10-int.smoke.js, test/redteam-client.smoke.js. */
"use strict";
/* ---------- modal ---------- */
const mw = $("#modalWrap");
/** Show html (after the modal:html pipe) in the modal dialog, focus its first field or button, then run the MODAL_AFTER
 * callbacks. */
function openModal(html) { html = Pipes.run("modal:html", html); mw.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`; mw.hidden = false; const f = mw.querySelector("input:not([type=hidden]),textarea,select,button.choice"); if (f) f.focus(); MODAL_AFTER.forEach(fn => { try { fn(html); } catch (e) { console.error(e); } }); }
function closeModal() { mw.hidden = true; mw.innerHTML = ""; if (typeof onModalClose === "function") onModalClose(); }
/* a dialog marked data-modal-lock (an import applying: red team R12-01) is not dismissed by Escape, Ctrl+G or a click
   outside it; its own buttons close it */
const modalLocked = () => !mw.hidden && !!mw.querySelector("[data-modal-lock]");
mw.addEventListener("click", e => { if (e.target === mw && !modalLocked()) closeModal(); });

/* ---------- routing ---------- */
/* Hooks "route:change" / "route:changed" {from, to}: first / last thing (CONTRACT.md section 5) */
function go(route) {
  const c = { from: S.route, to: route }; Hooks.emit("route:change", c);
  if ((S.route === "trash") !== (route === "trash")) S.sel.clear(); // Trash selections never leak into live lists (and back)
  S.route = route; S.search = ""; $("#search").value = ""; S.kb = -1; S.ui.fpop = null; S.ui.ltbOpen = null;
  if (location.hash.slice(1) !== route) location.hash = route;
  setNavOpen(false); invalidateHeader(); render(); $("#scroll").scrollTop = 0;
  Hooks.emit("route:changed", c);
}
/** Sidebar as a slide-in drawer (tablet) or bottom sheet (phone, opened from the tab bar's More). */
function setNavOpen(on) {
  const side = $("#side"); if (!side) return;
  side.classList.toggle("open", !!on); document.body.classList.toggle("nav-open", !!on);
  if (typeof renderTabbar === "function") renderTabbar();
  if (on) { const f = side.querySelector(".nav.on") || side.querySelector(".nav"); if (f) setTimeout(() => f.focus({ preventScroll: false }), 30); }
}
// the address's #route is outside input (a link, a typed address): TrellisInbound.route (lib/inbound.js) allows only route characters
window.addEventListener("hashchange", () => { const r = TrellisInbound.route(location.hash.slice(1)); if (r && r !== S.route) { S.route = r; invalidateHeader(); render(); } });

/* ---------- built-in actions ---------- */
Object.assign(ACT, {
  nav: (el) => { closeModal(); go(el.dataset.route); },
  menu: () => setNavOpen(!$("#side").classList.contains("open")),
  "menu-close": () => setNavOpen(false),
  "nav-fold": (el, e, c) => { e.stopPropagation(); const f = Object.assign({}, lpGet("navFolded", {})); f[c.v] = !navFolded(c.v); lpSet("navFolded", f); renderSide(); const b = $(`#side [data-act="nav-fold"][data-v="${c.v}"]`); if (b) b.focus(); },
  "banner-hide": () => { S.ui.bannerHidden = true; renderBody(); },
  fpop: (el, e, c) => { e.stopPropagation(); S.ui.fpop = S.ui.fpop === c.v ? null : c.v; S.ui.ltbOpen = null; renderBody(); },
  "ltb-more": (el, e, c) => { e.stopPropagation(); S.ui.ltbOpen = S.ui.ltbOpen === c.v ? null : c.v; S.ui.fpop = null; renderBody(); },
  "ltb-details": (el, e, c) => { lpSet("details:" + c.v, !detailsOn(c.v)); renderBody(); },
  "tag-cycle": (el, e, c) => { const f = fscope(el); const cur = f.tags.find(x => x.v === c.v); if (!cur) f.tags.push({ v: c.v, mode: "in" }); else if (cur.mode === "in") cur.mode = "out"; else f.tags = f.tags.filter(x => x.v !== c.v); filtersChanged(); },
  "f-clear": el => { const f = fscope(el); Object.assign(f, { ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "", prio: [], due: "" }); if (scopeOf(el) === "focus") { S.ui.focusRange = "any"; S.ui.focusSaved = null; } filtersChanged(); },
  open: (el, e, c) => { if (c.task) { if (S.sel.size) { togglePick(c.id); return; } openDrawer(c.id); } },
  toggle: (el, e, c) => { e.stopPropagation(); if (c.task) { toggleDone(c.id); if (S.openId === c.id) renderDrawer(); if (S.route === "inbox" && isDoneStatus(S.tasks[c.id])) { S.sessionDone = (S.sessionDone || []).concat([c.id]); } } },
  star: (el, e, c) => { e.stopPropagation(); if (c.task) { updateTask(c.id, { starred: !c.task.starred }); if (S.openId === c.id) renderDrawer(); } },
  focus: (el, e, c) => { e.stopPropagation(); toggleFocus(c.id); if (S.openId === c.id) renderDrawer(); },
  pick: (el, e, c) => { e.stopPropagation(); togglePick(c.id); },
  twist: (el, e, c) => { e.stopPropagation(); const cur = S.ui.expanded[c.v]; const def = el.dataset.default === "closed" ? false : true; S.ui.expanded[c.v] = cur === undefined ? !def : !cur; render(); },
  "show-done": (el, e, c) => { S.ui.showDone[c.v] = !S.ui.showDone[c.v]; renderBody(); },
  "qa-help": () => { S.ui.qaHelp = !S.ui.qaHelp; const h = $("#qaHelp"); if (h) h.hidden = !S.ui.qaHelp; },
  nf: (el) => { const f = fscope(el); const k = el.dataset.k; const v = k === "time" && el.dataset.v !== "none" ? +el.dataset.v : el.dataset.v; f[k] = f[k] === v ? null : v; filtersChanged(); },
  "ctx-cycle": (el, e, c) => { const f = fscope(el); const cur = f.ctx.find(x => x.v === c.v); if (!cur) f.ctx.push({ v: c.v, mode: "in" }); else if (cur.mode === "in") cur.mode = "out"; else f.ctx = f.ctx.filter(x => x.v !== c.v); if (e.ctrlKey || e.metaKey) {} else f.noContext = false; filtersChanged(); },
  "no-ctx": el => { const f = fscope(el); f.noContext = !f.noContext; if (f.noContext) f.ctx = []; filtersChanged(); },
  "ctx-mode": (el, e, c) => { fscope(el).ctxMode = c.v; filtersChanged(); },
  "next-group": el => { S.ui.nextGroup = el.value; renderBody(); },
  "up-days": (el, e, c) => { S.ui.upcoming.days = +c.v; renderBody(); },
  "up-flag": (el) => { S.ui.upcoming[el.dataset.v] = el.checked; renderBody(); },
  "area-cycle": (el, e, c) => { e.stopPropagation(); const f = S.ui.areaFilter; f[c.v] = !f[c.v] ? "in" : f[c.v] === "in" ? "out" : undefined; if (!f[c.v]) delete f[c.v]; render(); },
  "myday-add": (el, e, c) => { e.stopPropagation(); updateTask(c.id, { myDay: today(), ...(c.task.status === "inbox" ? { status: "next" } : {}) }); },
  "del-sdsec": (el, e, c) => { S.settings.somedaySections = S.settings.somedaySections.filter(s => s.id !== c.v); all().filter(t => t.somedaySection === c.v).forEach(t => { t.somedaySection = null; saveTask(t); }); saveSettings(); },
  "form:sdsec": f => { const name = f.name.value.trim(); if (!name) return; setSetting("somedaySections", (S.settings.somedaySections || []).concat([{ id: newId(), name }])); f.reset(); },
  "save-search": () => { const f = { id: newId(), name: S.search.slice(0, 40), query: S.search }; setSetting("filters", (S.settings.filters || []).concat([f])); go("filter-" + f.id); },
  "close-modal": () => closeModal(),
  "close-drawer": () => closeDrawer(),
  help: () => helpModal(),
  "bulk-clear": () => { S.sel.clear(); render(); },
  "bulk-done": () => { Store.batch(() => [...S.sel].forEach(id => completeTask(id))); S.sel.clear(); render(); }, // one change set: one undo step (js/taskwarrior/undo.js)
  "bulk-trash": () => { const ids = [...S.sel]; ids.forEach(id => trashTask(id, { silent: true })); S.sel.clear(); toast(I7("t.MovedtoTrash", "Moved {n} to Trash", { n: ids.length }), () => ids.forEach(restoreTask)); render(); },
  "bulk-export": async () => {
    await Lazy.use("importers"); // Importers (js/io/importers.js)
    const ids = [...S.sel]; const tasks = ids.map(id => S.tasks[id]); const csv = Importers.toMindwtrCSV({ tasks, projects: Object.values(S.projects), areas: visibleAreas() });
    if (CAP.downloads) Promise.resolve(CAP.downloads.save({ filename: `trellis-${today()}.csv`, data: csv })).then(() => toast("CSV saved"), () => toast("CSV wasn't saved."));
    else Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(csv)).then(() => toast("CSV copied to the clipboard"), () => toast("Couldn't copy the CSV."));
  },
});
/* Filter scope of a control: the closest [data-fscope] ("board" has its own state; Focus and Next share one). */
const scopeOf = el => { const w = el && el.closest && el.closest("[data-fscope]"); return w ? w.dataset.fscope : "next"; };
const fscope = el => filterState(scopeOf(el));
function filtersChanged() { S.ui.focusSaved = null; renderBody(); }
ACT["f-project"] = el => { fscope(el).project = el.value; filtersChanged(); };
ACT["f-area"] = el => { fscope(el).area = el.value; filtersChanged(); };
ACT["f-prio"] = (el, e, c) => { const f = fscope(el); const v = +c.v; f.prio = (f.prio || []).includes(v) ? f.prio.filter(x => x !== v) : (f.prio || []).concat([v]); filtersChanged(); };
ACT["f-due"] = (el, e, c) => { const f = fscope(el); f.due = f.due === c.v ? "" : c.v; filtersChanged(); };
ACT["ref-archived"] = el => { S.ui.refArchived = !!el.checked; renderBody(); };
ACT["ltb-sort"] = el => { lpSet("sort:" + el.dataset.v, el.value === "default" ? null : el.value); renderBody(); };
ACT["ltb-group"] = el => { lpSet("group:" + el.dataset.v, el.value === "default" ? null : el.value); renderBody(); };
ACT["ltb-density"] = el => { setSetting("density", el.value); render(); };
function togglePick(id) { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); render(); }
/** Extra bulk controls: fn() → HTML (js/plane/views.js: state, priority, assignees, cycle, module, estimate, archive). */
const BULK_EXTRA = [() => w13h("estBulkHTML")]; // time estimate (js/projects/project-tools.js)
/** fns(el) run in push order once renderBulkBar has filled #bulkbar, whatever it drew (bar, Trash bar, empty): add options and buttons. */
const BULK_AFTER = [];
/** Fill the bulk-action bar for the current selection, then run the BULK_AFTER callbacks (each one's error logged). */
function renderBulkBar() {
  const el = $("#bulkbar"); if (!el) return;
  bulkBarFill(el); BULK_AFTER.forEach(f => { try { f(el); } catch (e) { console.error(e); } });
}
/** Fill the bulk action bar for the selection: status, Move to… (projects, areas, Someday sections, New section…), tags, contexts, dates and the extras. */
function bulkBarFill(el) {
  if (!S.sel.size) { el.innerHTML = ""; return; }
  if (S.route === "trash" && typeof trashBulk === "function") {
    el.innerHTML = `<div class="bulkbar"><b>${esc(L("bulk.selected", { count: S.sel.size }))}</b><button class="btn sm" data-act="trash-bulk-restore">${ic("review")}${esc(L("trash.restoreSel"))}</button><button class="btn sm danger" data-act="trash-bulk-purge">${ic("trash")}${esc(L("trash.deleteSel"))}</button><button class="icon-btn" data-act="bulk-clear" aria-label="${esc(L("bulk.clear"))}">${ic("x")}</button></div>`;
    return;
  }
  el.innerHTML = `<div class="bulkbar"><b>${S.sel.size} selected</b>
    <select class="ctl sm" data-act-change="bulk-status" aria-label="Set status"><option value="">Status…</option>${Object.entries(STATUS).filter(([k]) => k !== "done").map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-project" aria-label="Move to project"><option value="">Move to…</option><option value="__none">No project</option>${activeProjects().map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}${(S.settings.areas || []).map(a => `<option value="area:${a.id}">Area: ${esc(a.name)}</option>`).join("")}${(S.settings.somedaySections || []).map(x => `<option value="sd:${x.id}">${esc(L("bulk.somedaySection", { name: x.name }))}</option>`).join("")}<option value="sd:new">${esc(LX("r10v.sdNewOpt", "Someday: New section…"))}</option></select>
    <select class="ctl sm" data-act-change="bulk-tag" aria-label="Tags"><option value="">Tags…</option>${allTags().map(t => `<option value="+${esc(t)}">Add #${esc(t)}</option><option value="-${esc(t)}">Remove #${esc(t)}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-ctx" aria-label="Contexts"><option value="">Contexts…</option>${allContexts().map(t => `<option value="+${esc(t)}">Add @${esc(t)}</option><option value="-${esc(t)}">Remove @${esc(t)}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-dates" aria-label="${esc(L("bulk.dates"))}"><option value="">${esc(L("bulk.dates"))}…</option>${BULK_DATE_FIELDS.map(([f, k]) => `<optgroup label="${esc(L(k))}"><option value="${f}:today">${esc(L("date.today"))}</option><option value="${f}:tomorrow">${esc(L("date.tomorrow"))}</option><option value="${f}:week">${esc(L("date.nextWeek"))}</option><option value="${f}:pick">${esc(L("bulk.pickDate"))}</option><option value="${f}:clear">${esc(L("bulk.clearDate"))}</option></optgroup>`).join("")}</select>
    ${BULK_EXTRA.map(f => f()).join("")}<button class="btn sm" data-act="bulk-done">${ic("check")}Done</button><button class="btn sm" data-act="bulk-export">Export CSV</button><button class="btn sm danger" data-act="bulk-trash">${ic("trash")}</button><button class="icon-btn" data-act="bulk-clear" aria-label="Clear selection">${ic("x")}</button></div>`;
}
ACT["trash-bulk-restore"] = () => trashBulk("restore");
ACT["trash-bulk-purge"] = el => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = L("trash.deleteSelConfirm", { count: S.sel.size }); setTimeout(() => { if (el.isConnected) delete el.dataset.confirm; }, 3500); return; } trashBulk("purge"); };
ACT["bulk-status"] = el => { if (!el.value) return; [...S.sel].forEach(id => updateTask(id, { status: el.value })); toast(I7("t.MovedNto", "Moved {n} to {v}", { n: S.sel.size, v: STATUS[el.value] })); };
/** Bulk Move to…: a project, No project, an area or a Someday section ("sd:new" asks for a new section first); the "Moved"
 *  notice undoes it (Mindwtr 54, round 10). */
ACT["bulk-project"] = el => {
  const v = el.value; if (!v) return; const ids = [...S.sel].filter(id => S.tasks[id]);
  if (v.startsWith("sd:")) { el.value = ""; if (v === "sd:new") FixesUI.somedayNewSection(ids); else FixesUI.somedayMove(ids, v.slice(3)); return; } // js/tasks/task-menu.js
  const before = ids.map(id => [id, { projectId: S.tasks[id].projectId || null, areaId: S.tasks[id].areaId || null, status: S.tasks[id].status, somedaySection: S.tasks[id].somedaySection || null }]);
  ids.forEach(id => updateTask(id, v === "__none" ? { projectId: null, areaId: null } : v.startsWith("area:") ? { projectId: null, areaId: v.slice(5) } : v.startsWith("sd:") ? { status: "someday", somedaySection: v.slice(3) } : { projectId: v }));
  toast("Moved", () => before.forEach(([id, b]) => { if (S.tasks[id]) updateTask(id, b); }));
};
actLayers("nav", "up-days", "f-clear", "open", "twist", "bulk-clear", "bulk-trash", "bulk-export", "trash-bulk-purge", "bulk-status", "bulk-project");
/* Bulk organize dates (Mindwtr mobile bulk sheet): set or clear Start, Due or Review on every selected task. */
const BULK_DATE_FIELDS = [["due", "bulk.due"], ["start", "bulk.start"], ["reviewAt", "bulk.review"]];
/** Set (or clear, for an empty value) date field on every selected task, keeping each task's time of day (except
 * reviewAt), with an Undo toast that restores the old dates and statuses. */
function bulkSetDate(field, value) {
  const ids = [...S.sel].filter(id => S.tasks[id]); const prev = ids.map(id => [id, S.tasks[id][field] ?? null, S.tasks[id].status]);
  ids.forEach(id => {
    const t = S.tasks[id]; let v = value;
    if (v && field !== "reviewAt" && t[field] && t[field].length > 10) v = v + t[field].slice(10); // keep a task's time of day
    updateTask(id, { [field]: v || null });
  });
  const label = L(BULK_DATE_FIELDS.find(x => x[0] === field)[1]);
  toast(value ? L("bulk.datesSet", { count: ids.length, field: label, date: fmtDate(value) }) : L("bulk.datesCleared", { count: ids.length, field: label }), () => prev.forEach(([id, v, st]) => { if (S.tasks[id]) updateTask(id, { [field]: v, status: st }); }));
}
ACT["bulk-dates"] = el => {
  const v = el.value; el.value = ""; if (!v) return;
  const [field, what] = v.split(":"); const T = today();
  if (what === "pick") {
    openModal(`<form data-form="bulk-date" class="stack"><h2>${esc(L("bulk.pickTitle", { count: S.sel.size }))}</h2><label class="lbl">${esc(L(BULK_DATE_FIELDS.find(x => x[0] === field)[1]))}<input class="ctl" type="date" name="d" value="${T}" required></label><input type="hidden" name="f" value="${field}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button class="btn primary">${esc(L("bulk.apply"))}</button></div></form>`);
    return;
  }
  bulkSetDate(field, what === "clear" ? null : what === "today" ? T : what === "tomorrow" ? addDays(T, 1) : addDays(T, 7));
};
ACT["form:bulk-date"] = f => { const d = f.d.value, field = f.f.value; closeModal(); if (d) bulkSetDate(field, d); };
ACT["bulk-tag"] = el => { const v = el.value; if (!v) return; const tag = v.slice(1); [...S.sel].forEach(id => { const t = S.tasks[id]; updateTask(id, { tags: v[0] === "+" ? [...new Set([...(t.tags || []), tag])] : (t.tags || []).filter(x => x !== tag) }); }); };
ACT["bulk-ctx"] = el => { const v = el.value; if (!v) return; const c = v.slice(1); [...S.sel].forEach(id => { const t = S.tasks[id]; updateTask(id, { contexts: v[0] === "+" ? [...new Set([...(t.contexts || []), c])] : (t.contexts || []).filter(x => x !== c) }); }); };

/* ---------- delegation ---------- */
// CU-06: a two-click confirm's data-confirm counts only on an element this app armed on an earlier click (kept in memory):
// markup that arrives with the attribute set (a synced record's) starts unarmed
const ARMED = new WeakSet();
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  if (el.closest(".menu") === null && S.ui.drawerMenu && !el.closest("#drawer")) { S.ui.drawerMenu = false; }
  const a = el.dataset.act; const fn = ACT[a];
  if (el.tagName === "INPUT" && (el.type === "checkbox") && a !== "pick" && a !== "rv" && ACT[a]) { /* checkbox acts handled on change */ }
  if (!fn) return;
  if (el.tagName === "A") e.preventDefault();
  if (!ARMED.has(el)) delete el.dataset.confirm;
  try { fn(el, e, { id: el.dataset.id, v: el.dataset.v, task: S.tasks[el.dataset.id] }); } catch (err) { console.error(err); toast("Something went wrong with that action. Try again."); }
  if (el.dataset.confirm) ARMED.add(el);
});
document.addEventListener("change", e => {
  const el = e.target.closest("[data-act-change]"); if (!el) return;
  const fn = ACT[el.dataset.actChange]; if (fn) fn(el, e, { id: el.dataset.id, v: el.dataset.v, task: S.tasks[el.dataset.id] });
});
document.addEventListener("submit", e => {
  const f = e.target; e.preventDefault();
  if (f.id === "qaForm") { submitQuickAdd(); return; }
  const name = f.dataset.form; if (name && ACT["form:" + name]) ACT["form:" + name](f, e);
});
/* Hooks "quickadd:submit" (false: not added) / "quickadd:submitted" (ids made); qaSubmitting > 0 while the text is added
   (app/CONTRACT.md section 5). */
let qaSubmitting = 0;
/** Submit the quick-add box unless a quickadd:submit hook refuses, then emit quickadd:submitted with the ids of the
 * tasks it created. */
function submitQuickAdd() {
  const before = new Set(Object.keys(S.tasks));
  if (Hooks.ask("quickadd:submit")) { qaSubmitting++; try { qaSubmitNow(); } finally { qaSubmitting--; } }
  Hooks.emit("quickadd:submitted", Object.keys(S.tasks).filter(id => !before.has(id)));
}
/** Quick-add the box's text with the current route's defaults (else status inbox) and clear the box and its preview. */
function qaSubmitNow() {
  const inp = $("#qa"); if (!inp || !inp.value.trim()) return;
  const m = routeMeta(S.route); const defaults = m && m.defaults ? Object.assign({}, m.defaults) : { status: "inbox" };
  quickAdd(inp.value, defaults); inp.value = ""; inp.style.height = ""; $("#qaPreview").innerHTML = "";
}
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "qa") {
    t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight) + "px";
    const v = t.value; const lines = v.split(/\r?\n/).filter(x => x.trim());
    $("#qaPreview").innerHTML = !v.trim() ? "" : lines.length > 1 ? `<span class="chip">${lines.length} tasks will be added${/^\s+/m.test(v) ? " (indented lines become subtasks)" : ""}</span>` : previewChips(parseQuick(v));
  }
  if (t.id === "search") { S.search = t.value.trim(); invalidateHeader(); renderBody(); }
  if (t.id === "refSearch") { S.ui.refSearch = t.value; clearTimeout(refTimer); refTimer = setTimeout(() => { if (window.W9U && W9U.forceBody) W9U.forceBody(); else renderBody(); }, 150); } // narrows while typing, keeping the caret (js/core/render-while-focused.js)
  if (t.id === "boardSearch") { filterState("board").q = t.value; renderBody(); }
});
let refTimer = null;
document.addEventListener("keydown", e => {
  if (e.target.id === "qa" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitQuickAdd(); }
  if (e.target.id === "refSearch" && e.key === "Enter") { e.preventDefault(); bodyDeferred = false; renderBody(); }
});

/* ---------- keyboard shortcuts (Mindwtr standard + vim presets) ---------- */
let seq = "", seqTimer = null;
const visibleRows = () => $$("#viewBody .row[data-id]");
function kbMove(d) { return RenderPass.outer("kb", () => { const rows = visibleRows(); if (!rows.length) return; S.kb = Math.max(0, Math.min(rows.length - 1, (S.kb ?? -1) + d)); rows.forEach((r, i) => r.classList.toggle("kb", i === S.kb)); rows[S.kb].scrollIntoView({ block: "nearest" }); }); } // js/core/render-perf.js: a light row landed on becomes full
const kbTask = () => { const r = visibleRows()[S.kb]; return r ? S.tasks[r.dataset.id] : (S.openId ? S.tasks[S.openId] : null); };
function undoLast() { if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; } }
/** The command palette (Ctrl+K, M-x), else the search box. */
function openCommands() { if (typeof openPalette === "function") openPalette(); else $("#search").focus(); }
const focusQuickAdd = () => $("#qa") && $("#qa").focus();
/** Escape: close what is on top (a sheet, the dialog, the selection, the drawer, focus mode), else leave the field. */
function escapeKey(e, tag) {
  if (typeof closeSheets === "function" && closeSheets()) return;
  if (!mw.hidden) { if (!modalLocked()) closeModal(); }
  else if (S.sel.size) { S.sel.clear(); render(); }
  else if (S.openId) closeDrawer();
  else if (document.body.classList.contains("zen")) document.body.classList.remove("zen");
  else if (/INPUT|TEXTAREA/.test(tag)) e.target.blur();
}
/** The shortcuts that work everywhere (Ctrl / Cmd) and the Emacs preset. Returns true when it handled the key. */
function comboKey(e, tag) {
  const mod = e.ctrlKey || e.metaKey, is = k => mod && e.key.toLowerCase() === k, run = fn => { e.preventDefault(); fn(); return true; };
  if (e.ctrlKey && e.altKey && !e.metaKey && e.code === "KeyS") return run(manualSync); // Mindwtr: Ctrl+Alt+S runs a manual sync
  if (S.settings.keyPreset === "emacs" && emacsKey(e, tag)) return true;
  if (is("k")) return run(openCommands);
  if (is("\\")) return run(() => document.body.classList.toggle("zen"));
  return is("z") && !/INPUT|TEXTAREA/.test(tag) && run(undoLast);
}
/** Copy a task's text (Vim yy / yi) and say so. */
const yank = (text, done) => navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast(done), () => {});
/* Keys typed one after the other (within 700 ms) and single keys: each gets t, the highlighted or open task (or null). */
const CHORDS = { gi: () => go("inbox"), gn: () => go("next"), gf: () => go("focus") };
Object.entries({ i: "inbox", n: "next", w: "waiting", s: "someday", d: "done", a: "archived" }).forEach(([k, st]) => { CHORDS["s" + k] = t => t && chordStatus(t, st); });
const VIM_CHORDS = { dd: t => t && trashTask(t.id), yy: t => t && yank(t.title, "Title copied"), yi: t => t && yank(t.title + "\n\n" + (t.notes || ""), "Copied") };
const PLAIN_KEYS = {
  "/": () => $("#search").focus(), "?": () => helpModal(), a: focusQuickAdd, o: focusQuickAdd, q: focusQuickAdd, Insert: focusQuickAdd,
  j: () => kbMove(1), k: () => kbMove(-1), ArrowDown: () => kbMove(1), ArrowUp: () => kbMove(-1),
  Enter: t => t && openDrawer(t.id), e: (t, vim) => t && (vim ? openDrawer : toggleDone)(t.id), x: (t, vim) => t && (vim ? toggleDone : togglePick)(t.id), S: t => t && toggleFocus(t.id),
  "#": t => t && trashTask(t.id), F2: t => { if (t) { openDrawer(t.id); setTimeout(() => $("#d-title") && $("#d-title").focus(), 0); } }, z: undoLast,
  "0": () => { S.ui.areaFilter = {}; render(); },
};
/** What the last two keys do in a preset (Emacs uses C-c i / n / f instead of g i / n / f), or undefined. */
const chordOf = (keys, preset) => (preset === "vim" && VIM_CHORDS[keys]) || (preset === "emacs" && keys[0] === "g" ? undefined : CHORDS[keys]);
/** A key pressed outside fields and dialogs, without Ctrl / Cmd / Alt: the end of a chord, its start, or a key of its own. */
function plainKey(e) {
  const k = e.key, preset = S.settings.keyPreset, vim = preset === "vim";
  seq += k; clearTimeout(seqTimer); seqTimer = setTimeout(() => { seq = ""; }, 700);
  const t = kbTask(), chord = seq.length >= 2 && chordOf(seq.slice(-2), preset);
  const run = fn => { e.preventDefault(); seq = ""; fn(t, vim); };
  if (chord) return run(chord);
  if (k === "g" || (k === "s" && t) || (vim && (k === "d" || k === "y"))) return e.preventDefault(); // waits for the second key
  const area = /^[1-9]$/.test(k) && visibleAreas()[+k - 1];
  if (area) return run(() => { S.ui.areaFilter = { [area.id]: "in" }; render(); });
  if (k === "A") return e.preventDefault(); // Shift+A starts the area chord: Shift+A then 1–9 / 0
  if (PLAIN_KEYS[k]) run(PLAIN_KEYS[k]);
}
document.addEventListener("keydown", e => {
  const tag = e.target.tagName || "";
  if (e.key === "Escape") return escapeKey(e, tag);
  if (comboKey(e, tag)) return;
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.target.isContentEditable || e.metaKey || e.ctrlKey || e.altKey || !mw.hidden) return;
  if ((e.key === "Enter" || e.key === " ") && /^(BUTTON|A|SUMMARY)$/.test(tag)) return; // let focused controls activate
  plainKey(e);
});
/* s-chords (every preset): set status with an undo toast (Mindwtr). */
function chordStatus(t, st) {
  const prev = clone(t);
  if (st === "done") completeTask(t.id); else if (st === "archived") archiveTask(t.id); else updateTask(t.id, { status: st });
  toast(L("keys.statusSet", { status: STATUS[st] || st }), () => { if (S.tasks[prev.id]) { Object.assign(S.tasks[prev.id], prev); saveTask(S.tasks[prev.id]); if (typeof remindersChanged === "function") remindersChanged(S.tasks[prev.id]); render(); } });
}
/** Sync now (Ctrl+Alt+S): the configured sync provider, else the native platform's sync, else a toast that no sync is
 * set up. */
function manualSync() {
  if (typeof pxRunSync === "function" && typeof pxSyncCfg === "function" && pxSyncCfg().provider) pxRunSync(true);
  else if (typeof TrellisPlatform !== "undefined" && typeof TrellisPlatform.runSync === "function") TrellisPlatform.runSync("manual");
  else toast(L("keys.noSync"));
}
/* Emacs preset (Trellis's own bindings; browsers reserve Ctrl+N/P/W, so movement uses Meta/Alt):
   M-n / M-p move, Enter opens, C-d done, C-k delete, M-s Today's Focus, M-a add, C-s search, M-x commands, C-g cancel, C-/ undo,
   C-c then i / n / f goes to Inbox / Next / Focus. Returns true when the key was handled. */
let emacsPrefix = 0;
/** Emacs key preset: C-g cancels or closes (even while typing); outside fields and dialogs, C-c then i / n / f goes to
 * a list, M-n / M-p moves, M-x commands, M-a add, M-s Focus, C-s search, C-d done, C-k trash, C-/ undo. Returns true
 * when it handled the key. */
function emacsKey(e, tag) {
  const typing = /INPUT|TEXTAREA|SELECT/.test(tag) || e.target.isContentEditable;
  const code = e.code || ""; const ctrl = e.ctrlKey && !e.metaKey && !e.altKey; const meta = e.altKey && !e.ctrlKey && !e.metaKey;
  const stop = fn => { e.preventDefault(); e.stopPropagation(); fn(); return true; };
  if (ctrl && code === "KeyG") return stop(() => { if (typeof closeSheets === "function" && closeSheets()) return; if (!mw.hidden) { if (!modalLocked()) closeModal(); } else if (S.openId) closeDrawer(); else if (S.sel.size) { S.sel.clear(); render(); } else if (typeof e.target.blur === "function") e.target.blur(); });
  if (typing || !mw.hidden) return false;
  const t = kbTask();
  if (emacsPrefix && Date.now() - emacsPrefix < 1500 && !e.ctrlKey && !e.altKey && !e.metaKey) {
    emacsPrefix = 0; const dest = { i: "inbox", n: "next", f: "focus" }[e.key];
    if (dest) return stop(() => go(dest));
  }
  if (ctrl && code === "KeyC") { emacsPrefix = Date.now(); e.preventDefault(); return true; }
  if (meta && code === "KeyN") return stop(() => kbMove(1));
  if (meta && code === "KeyP") return stop(() => kbMove(-1));
  if (meta && code === "KeyX") return stop(openCommands);
  if (meta && code === "KeyA") return stop(focusQuickAdd);
  if (meta && code === "KeyS") return stop(() => t && toggleFocus(t.id));
  if (ctrl && code === "KeyS") return stop(() => $("#search").focus());
  if (ctrl && code === "KeyD") return stop(() => t && toggleDone(t.id));
  if (ctrl && code === "KeyK") { if (!t) return false; return stop(() => trashTask(t.id)); }
  if (ctrl && (code === "Slash" || e.key === "_")) return stop(undoLast);
  return false;
}
function helpModal() { helpSheet(); HELP_SECTIONS.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }
/** Show the keyboard shortcut sheet for the chosen key preset (key-presets.js presets first, then Emacs, Vim or
 * standard). */
function helpSheet() {
  const preset = S.settings.keyPreset || "standard";
  if (typeof presetHelp === "function" && presetHelp(preset)) return; // Todoist / Things / Super Productivity / Vikunja (js/settings/key-presets.js)
  if (preset === "emacs") {
    const rows = [["M-n / M-p", "Move selection"], ["Enter", "Open task"], ["C-d", "Done / not done"], ["C-k", "Delete"], ["M-s", "Toggle Today's Focus"], ["M-a", "Add task"], ["C-s", "Search"], ["M-x", "Commands"], ["C-g", "Cancel / close"], ["C-/", "Undo"], ["C-c i / n / f", "Go to Inbox / Next / Focus"], ["s i / s n / s w / s s / s d / s a", "Set status (with undo)"], ["Ctrl+Alt+S", "Sync now"], ["Shift+F10", "Task menu"]];
    openModal(`<h2>${esc(I7s("Keyboard shortcuts"))}</h2><p class="sub">${esc(I7s("Emacs preset (M = Alt / Option). Change it in Settings."))}</p><div class="help-grid">${rows.map(([k, d]) => `<div><span class="kbd">${esc(k)}</span> ${esc(I7s(d))}</div>`).join("")}</div>${qaHelpTable()}<div class="row-btns"><button class="btn primary" data-act="close-modal">Close</button></div>`);
    return;
  }
  const vim = preset === "vim";
  const rows = [["/ or Ctrl+K", "Search"], ["?", "This help"], ["g i / g n / g f", "Go to Inbox / Next / Focus"], ["a, o or q", "Add task"], ["j / k", "Move selection"], ["Enter", "Open task"], [vim ? "e" : "F2", vim ? "Edit" : "Rename"], [vim ? "x" : "e", "Done / not done"], [vim ? "—" : "x", "Select for bulk actions"], ["S", "Toggle Today's Focus"],
    [vim ? "dd" : "#", "Delete"], ["z or Ctrl+Z", "Undo"], ["s i / s n / s w / s s / s d / s a", "Set status: inbox, next, waiting, someday, done, archived"], ["1–9 / 0", "Filter by area / clear"], ["Ctrl+\\", "Focus mode (hide the sidebar)"], ["Esc", "Close / clear"]];
  if (vim) rows.push(["yy / yi", "Copy title / title and notes"], ["h / l", "Move between the sidebar and the list"]);
  rows.push(["Ctrl+C", "Copy highlighted task titles"], ["Shift+F10", "Task menu"], ["m", "Quick Move: move the highlighted task to a list or project"], ["Ctrl+Alt+S", "Sync now"], ["Shift+A then 1–9", "Area filter (chord)"]);
  openModal(`<h2>${esc(I7s("Keyboard shortcuts"))}</h2><p class="sub">${esc(vim ? I7s("Vim preset. Change it in Settings.") : I7s("Standard preset. Change it in Settings."))}</p><div class="help-grid">${rows.map(([k, d]) => `<div><span class="kbd">${esc(I7s(k))}</span> ${esc(I7s(d))}</div>`).join("")}</div>${qaHelpTable()}<div class="row-btns"><button class="btn primary" data-act="close-modal">Close</button></div>`);
}
/** Quick-add keys and syntax for the current quick-add style (ends the ? sheet, as in Mindwtr). */
function qaHelpTable() {
  const mode = S.settings.quickAddMode || "mindwtr";
  const syn = typeof QuickAdd !== "undefined" ? QuickAdd.help(mode) : [];
  const keys = [["Enter", "Add the task"], ["Shift+Enter", "Add it and keep the destination"], ["Ctrl/Cmd+Enter", "Add it and open it in the editor"]];
  return `<h3 class="help-h">${esc(I7("qaStyleH", "Quick add ({mode} style)", { mode }))}</h3><div class="help-grid">${keys.map(([k, d]) => `<div><span class="kbd">${esc(k)}</span> ${esc(I7s(d))}</div>`).join("")}${syn.map(([a, b]) => `<div><code>${esc(a)}</code> ${esc(b)}</div>`).join("")}</div>`;
}
addStyle(`.help-h{font-size:13px;margin:14px 0 6px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}`);
addStyle(`.row.kb{box-shadow:inset 3px 0 0 var(--accent);background:var(--surface)} body.zen .side{display:none} body.zen .app{grid-template-columns:minmax(0,1fr)} body.zen .view{max-width:800px}`);

/* ---------- sidebar project drag (fallback if ui-project doesn't bind) ---------- */
/* ---------- boot ---------- */
if (!ACT.settings) ACT.settings = () => go("settings");
if (!ACT.examples) ACT.examples = () => toast("Examples are still loading.");
S.route = TrellisInbound.route(location.hash.slice(1)) || S.settings.homeRoute || "focus";
// Saved settings arrive later (initBackend); remember that no hash was given so the saved start page can apply then.
S._homePending = TrellisInbound.route(location.hash.slice(1)) ? null : S.route;
render();
initBackend();
setInterval(checkRemindersNow, 15000); setTimeout(checkRemindersNow, 2500); // nothing in the sandbox (js/tasks/reminders.js)
setInterval(pomoTick, 1000);
setInterval(sweep, 3600e3);
setInterval(() => { const d = today(); if (d !== S._day) { S._day = d; scheduleRender(); } }, 60000); S._day = today();
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });
