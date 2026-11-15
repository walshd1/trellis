/* Trellis shell: modal, routing, event delegation, keyboard shortcuts, bulk actions, boot. */
"use strict";
/* ---------- modal ---------- */
const mw = $("#modalWrap");
function openModal(html) { mw.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`; mw.hidden = false; const f = mw.querySelector("input:not([type=hidden]),textarea,select,button.choice"); if (f) f.focus(); }
function closeModal() { mw.hidden = true; mw.innerHTML = ""; if (typeof onModalClose === "function") onModalClose(); }
mw.addEventListener("click", e => { if (e.target === mw) closeModal(); });

/* ---------- routing ---------- */
function go(route) {
  S.route = route; S.search = ""; $("#search").value = ""; S.kb = -1; S.ui.fpop = null; S.ui.ltbOpen = null;
  if (location.hash.slice(1) !== route) location.hash = route;
  setNavOpen(false); headKey = null; render(); $("#scroll").scrollTop = 0;
}
/** Sidebar as a slide-in drawer (tablet) or bottom sheet (phone, opened from the tab bar's More). */
function setNavOpen(on) {
  const side = $("#side"); if (!side) return;
  side.classList.toggle("open", !!on); document.body.classList.toggle("nav-open", !!on);
  if (typeof renderTabbar === "function") renderTabbar();
  if (on) { const f = side.querySelector(".nav.on") || side.querySelector(".nav"); if (f) setTimeout(() => f.focus({ preventScroll: false }), 30); }
}
window.addEventListener("hashchange", () => { const r = location.hash.slice(1); if (r && r !== S.route) { S.route = r; headKey = null; render(); } });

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
  "f-clear": el => { const f = fscope(el); Object.assign(f, { ctx: [], ctxMode: "any", noContext: false, tags: [], energy: null, time: null, project: "", area: "" }); if (scopeOf(el) === "focus") { S.ui.focusRange = "any"; S.ui.focusSaved = null; } filtersChanged(); },
  open: (el, e, c) => { if (c.task) { if (S.sel.size) { togglePick(c.id); return; } openDrawer(c.id); } },
  toggle: (el, e, c) => { e.stopPropagation(); if (c.task) { toggleDone(c.id); if (S.openId === c.id) renderDrawer(); if (S.route === "inbox" && isDoneStatus(S.tasks[c.id])) { S.sessionDone = (S.sessionDone || []).concat([c.id]); } } },
  star: (el, e, c) => { e.stopPropagation(); if (c.task) { updateTask(c.id, { starred: !c.task.starred }); if (S.openId === c.id) renderDrawer(); } },
  focus: (el, e, c) => { e.stopPropagation(); toggleFocus(c.id); if (S.openId === c.id) renderDrawer(); },
  pick: (el, e, c) => { e.stopPropagation(); togglePick(c.id); },
  twist: (el, e, c) => { e.stopPropagation(); const cur = S.ui.expanded[c.v]; const def = el.dataset.default === "closed" ? false : true; S.ui.expanded[c.v] = cur === undefined ? !def : !cur; render(); },
  "show-done": (el, e, c) => { S.ui.showDone[c.v] = !S.ui.showDone[c.v]; renderBody(); },
  "qa-help": () => { S.ui.qaHelp = !S.ui.qaHelp; const h = $("#qaHelp"); if (h) h.hidden = !S.ui.qaHelp; },
  nf: (el) => { const f = fscope(el); const k = el.dataset.k; const v = k === "time" ? +el.dataset.v : el.dataset.v; f[k] = f[k] === v ? null : v; filtersChanged(); },
  "ctx-cycle": (el, e, c) => { const f = fscope(el); const cur = f.ctx.find(x => x.v === c.v); if (!cur) f.ctx.push({ v: c.v, mode: "in" }); else if (cur.mode === "in") cur.mode = "out"; else f.ctx = f.ctx.filter(x => x.v !== c.v); if (e.ctrlKey || e.metaKey) {} else f.noContext = false; filtersChanged(); },
  "no-ctx": el => { const f = fscope(el); f.noContext = !f.noContext; if (f.noContext) f.ctx = []; filtersChanged(); },
  "ctx-mode": (el, e, c) => { fscope(el).ctxMode = c.v; filtersChanged(); },
  "next-group": el => { S.ui.nextGroup = el.value; renderBody(); },
  "up-days": (el, e, c) => { S.ui.upcoming.days = +c.v; renderBody(); },
  "up-flag": (el) => { S.ui.upcoming[el.dataset.v] = el.checked; renderBody(); },
  "area-cycle": (el, e, c) => { e.stopPropagation(); const f = S.ui.areaFilter; f[c.v] = !f[c.v] ? "in" : f[c.v] === "in" ? "out" : undefined; if (!f[c.v]) delete f[c.v]; render(); },
  "myday-add": (el, e, c) => { e.stopPropagation(); updateTask(c.id, { myDay: today(), ...(c.task.status === "inbox" ? { status: "next" } : {}) }); },
  "del-sdsec": (el, e, c) => { S.settings.somedaySections = S.settings.somedaySections.filter(s => s.id !== c.v); all().filter(t => t.somedaySection === c.v).forEach(t => { t.somedaySection = null; saveTask(t); }); saveSettings(); },
  "form:sdsec": f => { const name = f.name.value.trim(); if (!name) return; S.settings.somedaySections = (S.settings.somedaySections || []).concat([{ id: newId(), name }]); saveSettings(); f.reset(); },
  "save-search": () => { const f = { id: newId(), name: S.search.slice(0, 40), query: S.search }; S.settings.filters = (S.settings.filters || []).concat([f]); saveSettings(); go("filter-" + f.id); },
  "close-modal": () => closeModal(),
  "close-drawer": () => closeDrawer(),
  help: () => helpModal(),
  "bulk-clear": () => { S.sel.clear(); render(); },
  "bulk-done": () => { [...S.sel].forEach(id => completeTask(id)); S.sel.clear(); render(); },
  "bulk-trash": () => { const ids = [...S.sel]; ids.forEach(id => trashTask(id, { silent: true })); S.sel.clear(); toast(`Moved ${ids.length} to Trash`, () => ids.forEach(restoreTask)); render(); },
  "bulk-export": () => {
    const ids = [...S.sel]; const tasks = ids.map(id => S.tasks[id]); const csv = Importers.toMindwtrCSV({ tasks, projects: Object.values(S.projects), areas: S.settings.areas || [] });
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
ACT["ltb-sort"] = el => { lpSet("sort:" + el.dataset.v, el.value === "default" ? null : el.value); renderBody(); };
ACT["ltb-group"] = el => { lpSet("group:" + el.dataset.v, el.value === "default" ? null : el.value); renderBody(); };
ACT["ltb-density"] = el => { S.settings.density = el.value; saveSettings(); render(); };
function togglePick(id) { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); render(); }
function renderBulkBar() {
  const el = $("#bulkbar"); if (!el) return;
  if (!S.sel.size) { el.innerHTML = ""; return; }
  el.innerHTML = `<div class="bulkbar"><b>${S.sel.size} selected</b>
    <select class="ctl sm" data-act-change="bulk-status" aria-label="Set status"><option value="">Status…</option>${Object.entries(STATUS).filter(([k]) => k !== "done").map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-project" aria-label="Move to project"><option value="">Move to…</option><option value="__none">No project</option>${activeProjects().map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}${(S.settings.areas || []).map(a => `<option value="area:${a.id}">Area: ${esc(a.name)}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-tag" aria-label="Tags"><option value="">Tags…</option>${allTags().map(t => `<option value="+${esc(t)}">Add #${esc(t)}</option><option value="-${esc(t)}">Remove #${esc(t)}</option>`).join("")}</select>
    <select class="ctl sm" data-act-change="bulk-ctx" aria-label="Contexts"><option value="">Contexts…</option>${allContexts().map(t => `<option value="+${esc(t)}">Add @${esc(t)}</option><option value="-${esc(t)}">Remove @${esc(t)}</option>`).join("")}</select>
    <button class="btn sm" data-act="bulk-done">${ic("check")}Done</button><button class="btn sm" data-act="bulk-export">Export CSV</button><button class="btn sm danger" data-act="bulk-trash">${ic("trash")}</button><button class="icon-btn" data-act="bulk-clear" aria-label="Clear selection">${ic("x")}</button></div>`;
}
ACT["bulk-status"] = el => { if (!el.value) return; [...S.sel].forEach(id => updateTask(id, { status: el.value })); toast(`Moved ${S.sel.size} to ${STATUS[el.value]}`); };
ACT["bulk-project"] = el => { const v = el.value; if (!v) return; [...S.sel].forEach(id => updateTask(id, v === "__none" ? { projectId: null, areaId: null } : v.startsWith("area:") ? { projectId: null, areaId: v.slice(5) } : { projectId: v })); toast("Moved"); };
ACT["bulk-tag"] = el => { const v = el.value; if (!v) return; const tag = v.slice(1); [...S.sel].forEach(id => { const t = S.tasks[id]; updateTask(id, { tags: v[0] === "+" ? [...new Set([...(t.tags || []), tag])] : (t.tags || []).filter(x => x !== tag) }); }); };
ACT["bulk-ctx"] = el => { const v = el.value; if (!v) return; const c = v.slice(1); [...S.sel].forEach(id => { const t = S.tasks[id]; updateTask(id, { contexts: v[0] === "+" ? [...new Set([...(t.contexts || []), c])] : (t.contexts || []).filter(x => x !== c) }); }); };

/* ---------- delegation ---------- */
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  if (el.closest(".menu") === null && S.ui.drawerMenu && !el.closest("#drawer")) { S.ui.drawerMenu = false; }
  const a = el.dataset.act; const fn = ACT[a];
  if (el.tagName === "INPUT" && (el.type === "checkbox") && a !== "pick" && a !== "rv" && ACT[a]) { /* checkbox acts handled on change */ }
  if (!fn) return;
  if (el.tagName === "A") e.preventDefault();
  try { fn(el, e, { id: el.dataset.id, v: el.dataset.v, task: S.tasks[el.dataset.id] }); } catch (err) { console.error(err); toast("Something went wrong with that action. Try again."); }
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
function submitQuickAdd() {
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
  if (t.id === "search") { S.search = t.value.trim(); headKey = null; renderBody(); }
  if (t.id === "refSearch") { S.ui.refSearch = t.value; }
  if (t.id === "boardSearch") { filterState("board").q = t.value; renderBody(); }
});
document.addEventListener("keydown", e => {
  if (e.target.id === "qa" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitQuickAdd(); }
  if (e.target.id === "refSearch" && e.key === "Enter") { e.preventDefault(); bodyDeferred = false; renderBody(); }
});

/* ---------- keyboard shortcuts (Mindwtr standard + vim presets) ---------- */
let seq = "", seqTimer = null;
const visibleRows = () => $$("#viewBody .row[data-id]");
function kbMove(d) { const rows = visibleRows(); if (!rows.length) return; S.kb = Math.max(0, Math.min(rows.length - 1, (S.kb ?? -1) + d)); rows.forEach((r, i) => r.classList.toggle("kb", i === S.kb)); rows[S.kb].scrollIntoView({ block: "nearest" }); }
const kbTask = () => { const r = visibleRows()[S.kb]; return r ? S.tasks[r.dataset.id] : (S.openId ? S.tasks[S.openId] : null); };
document.addEventListener("keydown", e => {
  const tag = e.target.tagName || "";
  if (e.key === "Escape") { if (typeof closeSheets === "function" && closeSheets()) return; if (!mw.hidden) closeModal(); else if (S.sel.size) { S.sel.clear(); render(); } else if (S.openId) closeDrawer(); else if (document.body.classList.contains("zen")) document.body.classList.remove("zen"); else if (/INPUT|TEXTAREA/.test(tag)) e.target.blur(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (typeof openPalette === "function") openPalette(); else $("#search").focus(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === "\\") { e.preventDefault(); document.body.classList.toggle("zen"); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(tag)) { e.preventDefault(); if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; } return; }
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.target.isContentEditable || e.metaKey || e.ctrlKey || e.altKey || !mw.hidden) return;
  const vim = S.settings.keyPreset === "vim";
  const k = e.key; seq += k; clearTimeout(seqTimer); seqTimer = setTimeout(() => { seq = ""; }, 700);
  const t = kbTask();
  const run = fn => { e.preventDefault(); seq = ""; fn(); };
  const two = { gi: () => go("inbox"), gn: () => go("next"), gf: () => go("focus"), si: () => t && updateTask(t.id, { status: "inbox" }), sn: () => t && updateTask(t.id, { status: "next" }), sw: () => t && updateTask(t.id, { status: "waiting" }), ss: () => t && updateTask(t.id, { status: "someday" }), sd: () => t && completeTask(t.id), sa: () => t && archiveTask(t.id) };
  if (vim) Object.assign(two, { dd: () => t && trashTask(t.id), yy: () => t && navigator.clipboard && navigator.clipboard.writeText(t.title).then(() => toast("Title copied"), () => {}), yi: () => t && navigator.clipboard && navigator.clipboard.writeText(t.title + "\n\n" + (t.notes || "")).then(() => toast("Copied"), () => {}) });
  if (seq.length >= 2 && two[seq.slice(-2)]) return run(two[seq.slice(-2)]);
  if (["g", "s", "d", "y"].includes(k) && (k !== "s" || t) && (k !== "d" && k !== "y" || vim)) { e.preventDefault(); return; }
  const one = {
    "/": () => $("#search").focus(), "?": () => helpModal(), a: () => $("#qa") && $("#qa").focus(), o: () => $("#qa") && $("#qa").focus(), q: () => $("#qa") && $("#qa").focus(), Insert: () => $("#qa") && $("#qa").focus(),
    j: () => kbMove(1), k: () => kbMove(-1), ArrowDown: () => kbMove(1), ArrowUp: () => kbMove(-1),
    Enter: () => t && openDrawer(t.id), e: () => t && (vim ? openDrawer(t.id) : toggleDone(t.id)), x: () => t && (vim ? toggleDone(t.id) : togglePick(t.id)), S: () => t && toggleFocus(t.id),
    "#": () => t && trashTask(t.id), F2: () => { if (t) { openDrawer(t.id); setTimeout(() => $("#d-title") && $("#d-title").focus(), 0); } }, z: () => { if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; } },
    "0": () => { S.ui.areaFilter = {}; render(); },
  };
  if (/^[1-9]$/.test(k)) { const a = (S.settings.areas || [])[+k - 1]; if (a) return run(() => { S.ui.areaFilter = { [a.id]: "in" }; render(); }); }
  if (one[k]) return run(one[k]);
});
function helpModal() {
  const vim = S.settings.keyPreset === "vim";
  const rows = [["/ or Ctrl+K", "Search"], ["?", "This help"], ["g i / g n / g f", "Go to Inbox / Next / Focus"], ["a, o or q", "Add task"], ["j / k", "Move selection"], ["Enter", "Open task"], [vim ? "e" : "F2", vim ? "Edit" : "Rename"], [vim ? "x" : "e", "Done / not done"], [vim ? "—" : "x", "Select for bulk actions"], ["S", "Toggle Today's Focus"],
    [vim ? "dd" : "#", "Delete"], ["z or Ctrl+Z", "Undo"], ["s i / s n / s w / s s / s d / s a", "Set status: inbox, next, waiting, someday, done, archived"], ["1–9 / 0", "Filter by area / clear"], ["Ctrl+\\", "Focus mode (hide the sidebar)"], ["Esc", "Close / clear"]];
  if (vim) rows.push(["yy / yi", "Copy title / title and notes"]);
  openModal(`<h2>Keyboard shortcuts</h2><p class="sub">${vim ? "Vim" : "Standard"} preset. Change it in Settings.</p><div class="help-grid">${rows.map(([k, d]) => `<div><span class="kbd">${esc(k)}</span> ${esc(d)}</div>`).join("")}</div><div class="row-btns"><button class="btn primary" data-act="close-modal">Close</button></div>`);
}
addStyle(`.row.kb{box-shadow:inset 3px 0 0 var(--accent);background:var(--surface)} body.zen .side{display:none} body.zen .app{grid-template-columns:minmax(0,1fr)} body.zen .view{max-width:800px}`);

/* ---------- sidebar project drag (fallback if ui-project doesn't bind) ---------- */
/* ---------- boot ---------- */
if (!ACT.settings) ACT.settings = () => go("settings");
if (!ACT.examples) ACT.examples = () => toast("Examples are still loading.");
S.route = location.hash.slice(1) || S.settings.homeRoute || "focus";
render();
initBackend();
setInterval(checkReminders, 15000); setTimeout(checkReminders, 2500);
setInterval(pomoTick, 1000);
setInterval(sweep, 3600e3);
setInterval(() => { const d = today(); if (d !== S._day) { S._day = d; scheduleRender(); } }, 60000); S._day = today();
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });
