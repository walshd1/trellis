/* Workspaces: separate projects, areas and tasks; the Store view filter on the open one (window.OrgWs; pure: OrgX; prefix ox).
 * Loads at start-up (an index.html script), main global OrgX.
 * ACT handlers: ox-ws-switch, form:ox-ws-add, ox-ws-go, ox-ws-meta, ox-ws-rename, form:ox-ws-name, ox-ws-del,
 *   ox-move-ws, ox-ws-searchall. Registers: ROW_META, SETTINGS_SECTIONS, Store.on, Store.intercept ×4,
 *   Store.snapshotHook ×2, Hooks: render:guard, body:guard, snapshot:applied, drawer:open, Layers: body:search, Layer
 *   points: act:ox-ws-del. Settings written: workspaces. Stored: layout oxSearchAllWs, meta workspace. Strings: sp.*.
 * Tests: extension-order.smoke.js, globals.smoke.js, org-extra.smoke.js, org-extra.test.js, r12.smoke.js,
 *   workspaces-scope.smoke.js.
 */
"use strict";
const OrgX = (() => {
  const DEFAULT_WS = "default";
  const wsOf = r => (r && r.workspaceId) || DEFAULT_WS;
  return { DEFAULT_WS, wsOf }; // the ox files after this one add theirs
})();
if (typeof module !== "undefined") module.exports = OrgX;

if (typeof window !== "undefined" && typeof S !== "undefined" && typeof ACT !== "undefined") (() => {
  const IT = LXP("ox.");
  const TS = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage : null);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const ui = () => (S.ui.ox = S.ui.ox || {});
  const curRoute = () => String(S.route || "");
  const rerender = () => { headKey = null; render(); };
  /** After a form in the list area: leave the field (renders wait while you type there) and redraw. */
  const blurBody = () => { const ae = document.activeElement; const vb = $("#viewBody"); if (ae && ae.blur && vb && vb.contains(ae)) ae.blur(); headKey = null; render(); };
  const SECTION_CAT = { "ox-ws": "data", "ox-sync": "sync", "ox-hol": "calendar", "ox-forecast": "calendar", "ox-plugins": "integrations" };
  if (window.SETTINGS_CATEGORY_OF) Object.assign(window.SETTINGS_CATEGORY_OF, SECTION_CAT);
  /* 1. Workspaces (Mindwtr 241): separate sets of projects, areas and tasks
     Records carry `workspaceId` (absent = the default workspace). js/core/store.js keeps every workspace's records in its
     canonical maps; this sets its view filter to the open workspace, so S.tasks / S.projects / S.pages (the views) list
     only the open workspace's records (every list, count and view), while a lookup by id still finds any record and
     storage and sync read the canonical maps (Store.state() / Store.snapshot()). Areas live in settings.areas, which holds
     every workspace's areas (a plain array: storage, sync and backups serialise it as it is); the open workspace's areas
     are the Store view of it, visibleAreas() (js/core/core.js; the same view filter, Store.visible("areas", a)). */
  const DEF = OrgX.DEFAULT_WS;
  const wsList = () => (Array.isArray(S.settings.workspaces) ? S.settings.workspaces : []).filter(w => w && w.id && !w.deleted);
  const multi = () => wsList().some(w => w.id !== DEF);
  let active = (TS() && TS().meta.get("workspace", DEF)) || DEF;
  const activeWs = () => (active !== DEF && !wsList().some(w => w.id === active) ? DEF : active);
  const wsName = id => { const w = wsList().find(x => x.id === id); return w ? w.name : id === DEF ? IT("wsDefault", "Personal") : id; };
  const wsOf = OrgX.wsOf;
  const visibleIn = r => !multi() || wsOf(r) === activeWs();
  /** Every record of a collection ("tasks" | "projects" | "pages"), every workspace (js/core/store.js canonical map). */
  const allRecords = name => Store.records(name);
  const recsOf = o => Object.values(o || {}).filter(Boolean);
  const seen = { settings: null };
  const knownAreaIds = new Set();
  /** The views (js/core/store.js) show the open workspace while there is more than one; the filter is set again when the open
   *  workspace or the workspace list changes (switching, a settings write, a sync, a restore). */
  let viewKey = "";
  function syncView() {
    const key = multi() ? "ws:" + activeWs() : "";
    if (key === viewKey) return; viewKey = key;
    Store.setView(key ? (coll, r) => wsOf(r) === activeWs() : null);
  }
  /** A collection replaced wholesale (live snapshot, restore; js/core/store.js replaceAll interceptor): records of other
   *  workspaces that a single-workspace dataset (a backup of one workspace) does not mention are carried over. */
  Store.intercept(op => {
    if (op.kind !== "replace" || op.coll === "settings" || !op.rec || !multi()) return;
    const prev = Store.all(op.coll); const coll = op.rec; if (prev === coll) return;
    const act = activeWs();
    if (!recsOf(coll).some(r => wsOf(r) !== act)) Object.keys(prev).forEach(k => { if (!own(coll, k) && prev[k] && wsOf(prev[k]) !== act) coll[k] = prev[k]; });
  }, Store.PRIO.INTERCEPT);
  /** settings.areas holds every workspace's areas. An area added here without a workspace (not seen before, so not a
   *  default-workspace area from storage or a sync) gets the open workspace; every area gets a tags list.
   *  full: the list came with a sync apply (authoritative: nothing in it is new here). */
  function normAreas(full) {
    const st = S.settings; if (!st) return;
    const newObj = seen.settings !== st; seen.settings = st;
    if (!Array.isArray(st.areas)) st.areas = [];
    const on = multi();
    if (on && st.areas.some(a => !a)) st.areas = st.areas.filter(Boolean);
    const arr = st.areas; const act = activeWs();
    if (on && !full && !newObj) arr.forEach(a => { if (a && !a.workspaceId && !knownAreaIds.has(a.id)) a.workspaceId = act; }); // created here
    arr.forEach(a => { if (!a) return; knownAreaIds.add(a.id); if (!Array.isArray(a.tags)) a.tags = []; });
  }
  /** A replaced settings object (a restore) whose area list holds only the open workspace's areas (an older or
   *  single-workspace backup) keeps the other workspaces' areas, as records are kept (js/core/store.js replace interceptor). */
  Store.intercept(op => {
    if (op.kind !== "replace" || op.coll !== "settings" || !op.rec || !S.settings || op.rec === S.settings) return;
    const inc = op.rec; const wl = (Array.isArray(inc.workspaces) ? inc.workspaces : []).filter(w => w && w.id && !w.deleted);
    if (!wl.some(w => w.id !== DEF)) return;
    const act = active !== DEF && !wl.some(w => w.id === active) ? DEF : active;
    const mine = (Array.isArray(inc.areas) ? inc.areas : []).filter(Boolean); if (mine.some(a => wsOf(a) !== act)) return; // a full list
    const ids = new Set(mine.map(a => a.id));
    const others = (Array.isArray(S.settings.areas) ? S.settings.areas : []).filter(a => a && wsOf(a) !== act && !ids.has(a.id));
    if (others.length) inc.areas = mine.concat(others);
  }, Store.PRIO.INTERCEPT);
  function settingsDefaults() {
    const st = S.settings; if (!st) return;
    if (st.forecastTag === undefined) st.forecastTag = "";
    if (st.tagMeta === undefined) st.tagMeta = {};
    if (st.tagOrder === undefined) st.tagOrder = [];
  }
  let normBusy = false, scopeDepth = 0, scopeRender = false;
  function normalizeAll(full) {
    if (normBusy || scopeDepth || !S.settings) return; normBusy = true;
    try { settingsDefaults(); normAreas(full); syncView(); } catch (e) { console.error(e); } finally { normBusy = false; }
  }
  /** Every workspace's data, as plain objects (sync snapshots, js/sync/sync.js syncLiveState). */
  window.wsFullState = function () {
    normalizeAll();
    const f = Store.snapshot(); // js/core/store.js: the canonical maps as plain objects
    f.settings = Object.assign({}, S.settings, { areas: Array.from(S.settings.areas || []) });
    return f;
  };
  // the sync snapshot (js/core/store.js Store.snapshot({sync: true}), js/sync/sync.js syncLiveState) is wsFullState's
  Store.snapshotHook("before", () => normalizeAll());
  Store.snapshotHook("shape", f => { f.settings = Object.assign({}, S.settings, { areas: Array.from(S.settings.areas || []) }); return f; });
  window.wsActive = activeWs;
  /** Every workspace's records as arrays (backups, exports, reminders, import dedupe; see CONTRACT.md "Workspaces"). */
  window.wsAllData = function () {
    const f = window.wsFullState();
    return { tasks: Object.values(f.tasks), projects: Object.values(f.projects), areas: f.settings.areas || [], settings: f.settings };
  };
  /** Run fn (synchronously) with every workspace visible: Object.values(S.tasks), all(), S.settings.areas and the views'
   *  helpers then see every record (the lifecycle sweep, SWEEP_HOOKS, "all workspaces" search; js/core/store.js withView(null)).
   *  Renders asked for meanwhile are deferred until the scope ends. Nested calls share one scope. */
  window.wsAllScope = function (fn) { return RenderPass.write(() => { // outermost: the render-pass memos dropped (js/core/core.js)
    if (!multi() && !viewKey) return fn();
    if (scopeDepth === 0) normalizeAll(true);
    scopeDepth++;
    try { return Store.withView(null, fn); } finally {
      if (--scopeDepth === 0) { normalizeAll(true); if (scopeRender) { scopeRender = false; if (typeof scheduleRender === "function") scheduleRender(); } }
    }
  }); };
  /** Records carried over by a restore: when the incoming collection holds only the open workspace (an older or
   *  single-workspace backup), the other workspaces' records are kept; a full backup replaces everything. */
  let carried = false;
  window.wsCarryOver = function (name, incoming) {
    if (name === "settings") { // called last: a restore that kept other workspaces' records keeps their workspace entries too
      const did = carried; carried = false;
      if (!did || !incoming || typeof incoming !== "object") return incoming;
      const inc = Array.isArray(incoming.workspaces) ? incoming.workspaces.slice() : [];
      ensureDefaultEntry().forEach(w => { if (!inc.some(x => x && x.id === w.id)) inc.push(w); });
      incoming.workspaces = inc; return incoming;
    }
    const prev = Store.all(name); if (!incoming || !prev || prev === incoming || !multi()) return incoming;
    const act = activeWs();
    if (!recsOf(incoming).some(r => wsOf(r) !== act)) recsOf(prev).forEach(r => { if (r.id && wsOf(r) !== act && !own(incoming, r.id)) { incoming[r.id] = r; carried = true; } });
    return incoming;
  };
  // Hooks: render (every redraw: areas and the view filter), saves (stamp new records)
  const renderGuard = g => { if (scopeDepth) { scopeRender = true; return false; } try { normalizeAll(); } catch (e) { g.error = e; return false; } }; // inside a scope: draw once it ends
  Hooks.on("render:guard", renderGuard); Hooks.on("body:guard", renderGuard);
  const stampNew = (name, r, isTask) => {
    if (!r || !r.id || Store.has(name, r.id) || r.workspaceId !== undefined || !multi()) return;
    // a repeat's next copy (or a duplicate) stays with its original, wherever it was made (sweep, reminder, other workspace)
    const src = isTask && r.copiedFrom && S.tasks[r.copiedFrom];
    const p = isTask && r.projectId && S.projects[r.projectId];
    const ws = src ? wsOf(src) : p ? wsOf(p) : activeWs(); if (ws !== DEF) r.workspaceId = ws;
  };
  // a new task or project saved here gets its workspace (js/core/store.js interceptor on saves, before the record is placed in S)
  Store.intercept(op => { if (op.touch && (op.coll === "tasks" || op.coll === "projects")) { try { stampNew(op.coll, op.rec, op.coll === "tasks"); } catch (e) { /* */ } } }, Store.PRIO.INTERCEPT);
  // js/core/store.js: a settings write normalises first (interceptor; after js/projects/workspace-isolation.js's own-settings check, as when these
  // were persist* wrappers); written records show or hide themselves in the views (js/core/store.js); a settings write or a
  // replaced settings object may change the workspace list, so the view filter follows it (listener)
  Store.intercept(op => { if (op.coll === "settings" && op.kind !== "replace") normalizeAll(); }, Store.PRIO.INTERCEPT);
  Store.on("change", cs => { if (cs.ops.some(op => op.coll === "settings") && !scopeDepth) { try { syncView(); } catch (e) { console.error(e); } } }, Store.PRIO.OBSERVE);
  Hooks.on("snapshot:applied", () => normalizeAll(true));
  normalizeAll();

  /* Holds (red team R12-01): while an import applies, the open workspace must not change (its records would be filed
     in the workspace opened halfway through). hold(message) → release(); a switch or a workspace delete asked for
     meanwhile is refused with the message. */
  const holds = new Map();
  const hold = msg => { const k = {}; holds.set(k, String(msg || "")); return () => { holds.delete(k); }; };
  const heldMsg = () => { for (const m of holds.values()) return m || IT("wsHeld", "Wait until the current task is done before switching workspace."); return null; };
  function switchWs(id) {
    if (!wsList().some(w => w.id === id) && id !== DEF) return;
    if (id !== active) { const m = heldMsg(); if (m) { toast(m); rerender(); return false; } }
    active = id; if (TS()) TS().meta.set("workspace", id);
    normalizeAll(true);
    S.sel.clear(); if (S.openId && !S.tasks[S.openId] || (S.openId && !visibleIn(S.tasks[S.openId]))) { if (typeof closeDrawer === "function") closeDrawer(); }
    S.ui.areaFilter = {};
    const r = curRoute(); const home = (wsList().find(w => w.id === id) || {}).home; // the workspace's homepage (FULL-ANYTYPE 98)
    if (home && home !== r && routeMeta(home)) go(home); else if (r.startsWith("project-") && (!S.projects[r.slice(8)] || !visibleIn(S.projects[r.slice(8)]))) go(S.settings.homeRoute || "focus"); else rerender();
    toast(IT("wsSwitched", "Switched to {name}", { name: wsName(id) }));
  }
  function ensureDefaultEntry() {
    const list = Array.isArray(S.settings.workspaces) ? S.settings.workspaces.slice() : [];
    if (!list.some(w => w.id === DEF)) list.unshift({ id: DEF, name: IT("wsDefault", "Personal"), color: PALETTE[0], updatedAt: Date.now() });
    return list;
  }
  function addWs(name) {
    name = String(name || "").trim().slice(0, 60); if (!name) return null;
    const list = ensureDefaultEntry(); const w = { id: "ws" + newId(), name, color: PALETTE[list.length % PALETTE.length], updatedAt: Date.now() };
    list.push(w); S.settings.workspaces = list; saveSettings(); return w;
  }
  const wsCounts = id => { const f = r => wsOf(r) === id && !r.deletedAt; return { tasks: allRecords("tasks").filter(f).length, projects: allRecords("projects").filter(f).length, areas: Array.from(S.settings.areas || []).filter(f).length }; };
  /** Move records into another workspace (task + subtasks; project + sub-projects + their tasks; area + its projects). */
  function moveToWs(kind, id, target) {
    const tgt = target === DEF ? undefined : target; const set = r => { if (tgt) r.workspaceId = tgt; else delete r.workspaceId; };
    const tasks = [], projects = [];
    if (kind === "task") { const t = S.tasks[id]; if (!t) return 0; Engine.subtreeIds(t.id, S.tasks).forEach(k => { const x = S.tasks[k]; if (x) tasks.push(x); }); }
    if (kind === "project" || kind === "area") {
      const roots = kind === "project" ? [id] : allRecords("projects").filter(p => p.areaId === id).map(p => p.id);
      roots.forEach(pid => [pid, ...projectDescendants(pid)].forEach(x => { const p = S.projects[x]; if (p && !projects.includes(p)) projects.push(p); }));
      const pids = new Set(projects.map(p => p.id));
      allRecords("tasks").forEach(t => { if (pids.has(t.projectId) || (kind === "area" && t.areaId === id && !t.projectId)) tasks.push(t); });
    }
    // a move into or out of a shared space is refused before anything changes (js/spaces/spaces.js would put the workspace back
    // record by record, after tasks had already lost their project here): one notice, and no "Moved" toast (round-3 fix)
    const SPX = typeof TrellisSpaces === "object" ? TrellisSpaces : null;
    if (SPX && SPX.isSpaceWs && tasks.concat(projects).some(r => wsOf(r) !== target && (SPX.isSpaceWs(wsOf(r)) || SPX.isSpaceWs(target)))) { toast(LX("sp.noMove", "Items can't move into or out of a shared space. Copy them instead.")); rerender(); return 0; }
    if (kind === "area") { const a = Array.from(S.settings.areas || []).find(x => x.id === id); if (a) { set(a); a.updatedAt = Date.now(); } }
    const areaOk = aid => { if (!aid) return true; const a = Array.from(S.settings.areas || []).find(x => x.id === aid); return a && wsOf(a) === target; };
    projects.forEach(p => { set(p); if (!areaOk(p.areaId)) p.areaId = null; saveProject(p); });
    tasks.forEach(t => { set(t); if (t.projectId && !projects.some(p => p.id === t.projectId) && S.projects[t.projectId] && wsOf(S.projects[t.projectId]) !== target) { t.projectId = null; t.sectionId = null; } if (!areaOk(t.areaId)) t.areaId = null; saveTask(t); });
    if (kind === "area") saveSettings();
    normalizeAll(true); rerender();
    return tasks.length + projects.length;
  }
  /** Show a task wherever it lives: a task of another workspace switches to that workspace first. */
  function revealTask(id) {
    const t = id && S.tasks[id]; if (!t || !multi()) return false;
    const ws = wsOf(t); if (ws === activeWs() || (ws !== DEF && !wsList().some(w => w.id === ws))) return false;
    switchWs(ws); return true;
  }
  // Opening a task of another workspace (a reminder, a notification, a deep link, an "all workspaces" search hit) switches to it.
  Hooks.on("drawer:open", id => { try { if (!scopeDepth) revealTask(id); } catch (e) {} }, 20); // before js/tasks/rich-text-editor.js's (30)
  window.OrgWs = { switchTo: switchWs, add: addWs, list: wsList, active: activeWs, move: moveToWs, counts: wsCounts, multi, reveal: revealTask, name: wsName, of: wsOf, hold, held: () => !!heldMsg() };
  ACT["ox-ws-switch"] = el => switchWs(el.value);
  ACT["form:ox-ws-add"] = f => { const w = addWs(f.name.value); if (!w) return; f.name.value = ""; toast(IT("wsAdded", "Added the workspace {name}. Switch to it from the top of the sidebar.", { name: w.name })); blurBody(); };
  ACT["ox-ws-go"] = (el, e, c) => switchWs(c.v);
  ACT["ox-ws-meta"] = (el, e, c) => lzJS("notes/pages-extras").then(() => PagesX.wsMeta(c.v));
  ACT["ox-ws-rename"] = (el, e, c) => { ui().wsEdit = c.v; renderBody(); const i = $(`form[data-form="ox-ws-name"] input`); if (i) i.focus(); };
  ACT["form:ox-ws-name"] = f => { const list = ensureDefaultEntry(); const w = list.find(x => x.id === f.dataset.v); const n = f.name.value.trim(); ui().wsEdit = null; if (w && n) { w.name = n.slice(0, 60); w.updatedAt = Date.now(); S.settings.workspaces = list; saveSettings(); } blurBody(); };
  ACT["ox-ws-del"] = (el, e, c) => {
    const id = c.v; if (id === DEF) return; const u = ui();
    const held = heldMsg(); if (held) { toast(held); return; } // an import is filing records in the open workspace (R12-01)
    if (u.confirm !== "ws:" + id) { u.confirm = "ws:" + id; renderBody(); return; }
    u.confirm = null;
    const c0 = wsCounts(id);
    if (c0.tasks || c0.projects || c0.areas) { // move everything into the default workspace first
      allRecords("projects").filter(p => wsOf(p) === id).forEach(p => { delete p.workspaceId; saveProject(p); });
      allRecords("tasks").filter(t => wsOf(t) === id).forEach(t => { delete t.workspaceId; saveTask(t); });
      Array.from(S.settings.areas || []).filter(a => wsOf(a) === id).forEach(a => { delete a.workspaceId; a.updatedAt = Date.now(); });
    }
    S.settings.workspaces = ensureDefaultEntry().filter(w => w.id !== id);
    if (active === id) { active = DEF; if (TS()) TS().meta.set("workspace", DEF); }
    saveSettings(); normalizeAll(true); rerender();
    toast(IT("wsDeleted", "Deleted the workspace. Its items moved to {name}.", { name: wsName(DEF) }));
  };
  actLayers("ox-ws-del");
  ACT["ox-move-ws"] = el => {
    const n = moveToWs(el.dataset.kind, el.dataset.id, el.value); if (!n) return;
    if (el.dataset.kind === "project" && curRoute() === "project-" + el.dataset.id && el.value !== activeWs()) go(S.settings.homeRoute || "focus");
    if (el.dataset.kind === "task" && S.openId === el.dataset.id && el.value !== activeWs() && typeof closeDrawer === "function") closeDrawer();
    toast(IT("wsMoved", "Moved {count} items to {name}", { count: n, name: wsName(el.value) })); };
  /* Search across workspaces: the Search page and the command palette search the open workspace; a per-device toggle
     ("All workspaces") widens them to every workspace. A hit from another workspace shows its name and opening it switches. */
  const searchAllWs = () => multi() && lpGet("oxSearchAllWs", false) === true;
  window.wsSearchAll = searchAllWs;
  window.wsSearchTasks = () => (searchAllWs() ? window.wsAllData().tasks.filter(t => !t.deletedAt) : all());
  window.wsTaskHint = t => (t && multi() && wsOf(t) !== activeWs() ? wsName(wsOf(t)) : "");
  const wsAllToggle = cls => `<label class="switch ox-ws-all ${cls || ""}"><input type="checkbox" data-act-change="ox-ws-searchall" ${searchAllWs() ? "checked" : ""}><span>${esc(IT("wsSearchAll", "Search all workspaces"))}</span></label>`;
  window.wsPalToggleHTML = () => (multi() ? wsAllToggle("ox-ws-all-pal") : "");
  ACT["ox-ws-searchall"] = el => {
    lpSet("oxSearchAllWs", el.checked ? true : null);
    const q = document.getElementById("pl-pal-q"); if (q && el.closest(".pl-pal")) { q.dispatchEvent(new Event("input", { bubbles: true })); q.focus(); return; }
    headKey = null; renderBody();
  };
  Layers.add("body:search", (a, inner) => {
    if (!multi()) return inner(a);
    const html = searchAllWs() ? window.wsAllScope(() => inner(a)) : inner(a);
    return `<div class="ox-ws-search">${wsAllToggle()}</div>` + html;
  });
  ROW_META.push(t => { const n = window.wsTaskHint(t); return n ? `<span class="ox-ws-chip" title="${esc(IT("wsSwitch", "Workspace"))}">${ic("folder")}${esc(n)}</span>` : ""; });

  function wsSettingsHTML() {
    const list = ensureDefaultEntry(); const act = activeWs(); const u = ui();
    const rows = list.map(w => {
      const c = wsCounts(w.id); const cur = w.id === act;
      const name = u.wsEdit === w.id ? `<form class="fl-inline" data-form="ox-ws-name" data-v="${esc(w.id)}" autocomplete="off"><input class="ctl sm" name="name" value="${esc(w.name)}" aria-label="${esc(IT("wsName", "Workspace name"))}"><button class="btn sm primary">${esc(IT("save", "Save"))}</button></form>` : `<b>${esc(w.name)}</b>`;
      return `<div class="ox-ws-row ${cur ? "on" : ""}"><span class="dot" style="background:${esc(w.color || "var(--muted)")}">${esc(w.icon || "")}</span>${name}${w.desc ? `<span class="muted ox-small">${esc(w.desc)}</span>` : ""}<span class="muted ox-small">${esc(IT("wsCounts", "{projects} projects · {tasks} tasks", { projects: c.projects, tasks: c.tasks }))}</span><span class="sp"></span>
        ${cur ? `<span class="chip on">${esc(IT("wsCurrent", "Current"))}</span>` : `<button type="button" class="btn sm" data-act="ox-ws-go" data-v="${esc(w.id)}">${esc(IT("wsOpen", "Switch"))}</button>`}
        <button type="button" class="btn sm" data-act="ox-ws-rename" data-v="${esc(w.id)}">${esc(IT("rename", "Rename"))}</button><button type="button" class="btn sm" data-act="ox-ws-meta" data-v="${esc(w.id)}">${esc(IT("wsMeta", "Icon, description, homepage"))}</button>
        ${w.id === DEF ? "" : `<button type="button" class="btn sm ${u.confirm === "ws:" + w.id ? "danger" : ""}" data-act="ox-ws-del" data-v="${esc(w.id)}">${esc(u.confirm === "ws:" + w.id ? IT("wsDelConfirm", "Confirm: delete, move its items to {name}", { name: wsName(DEF) }) : IT("delete", "Delete"))}</button>`}</div>`;
    }).join("");
    return `<p class="muted ox-small">${esc(IT("wsHelp", "Each workspace has its own projects, areas and tasks, like separate libraries for Personal and Work. Switch at the top of the sidebar. Contexts, tags, saved filters and settings are shared, and every workspace syncs. This device remembers which one is open."))}</p>
      ${multi() ? `<div class="ox-ws-list">${rows}</div>` : `<p class="muted ox-small">${esc(IT("wsNone", "You have one workspace. Add another to keep a separate set of lists."))}</p>`}
      <form class="fl-inline" data-form="ox-ws-add" autocomplete="off"><input class="ctl" name="name" placeholder="${esc(IT("wsAddPh", "New workspace, e.g. Work"))}" aria-label="${esc(IT("wsAddLabel", "New workspace name"))}" maxlength="60"><button class="btn">${ic("plus")}${esc(IT("wsAdd", "Add workspace"))}</button></form>
      <p class="muted ox-small">${esc(IT("wsBackupNote", "Backups, recovery snapshots and exports from Settings → Data include every workspace, and reminders fire for every workspace."))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "ox-ws", title: () => IT("wsTitle", "Workspaces"), html: wsSettingsHTML });
  function wsPickerHTML() {
    if (!multi()) return "";
    const act = activeWs();
    return `<label class="ox-ws-pick"><span class="sr-only">${esc(IT("wsTitle", "Workspaces"))}</span><select class="ctl sm" data-act-change="ox-ws-switch" aria-label="${esc(IT("wsSwitch", "Workspace"))}">${ensureDefaultEntry().map(w => `<option value="${esc(w.id)}" ${w.id === act ? "selected" : ""}>${esc((w.icon ? w.icon + " " : "") + w.name)}</option>`).join("")}</select></label>`;
  }
  const moveSelHTML = (kind, id, cur) => `<label class="lbl ox-move-ws">${esc(IT("wsMoveTo", "Workspace"))}<select class="ctl sm" data-act-change="ox-move-ws" data-kind="${kind}" data-id="${esc(id)}">${ensureDefaultEntry().map(w => `<option value="${esc(w.id)}" ${w.id === cur ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>`;
  OrgWs._h = { IT, TS, curRoute, moveSelHTML, multi, rerender, wsOf, wsPickerHTML, blurBody, ui, own };

  addStyle(`
  .ox-small{font-size:12px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .ox-ws-side{padding:0 10px 8px}.ox-ws-pick select{width:100%}.ox-ws-search{margin:0 0 8px}.ox-ws-all-pal{margin-top:8px;font-size:12px}.ox-ws-chip{display:inline-flex;align-items:center;gap:3px}
  .ox-ws-list{display:flex;flex-direction:column;gap:6px}.ox-ws-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--line);border-radius:8px}.ox-ws-row.on{border-color:var(--accent)}.ox-ws-row .sp,.ox-plg .sp,.ox-arch-row .sp{flex:1}
  .ox-ws-row .dot{min-width:10px;height:10px;border-radius:50%;display:inline-block;line-height:10px;font-size:14px}.ox-ws-row .dot:not(:empty){background:none!important}
  .ox-move-ws{display:inline-flex;align-items:center;gap:6px}.ox-pbtns{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}.ox-pbtns .n{font-size:11px;opacity:.8}
  `);
})();
