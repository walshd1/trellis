/* Taskwarrior gap wave B, item 9: contexts defined by a filter (audit row 121; prefix twc, strings twb.c.*).
 * Clean-room from task(1) "context" and taskrc(5) context.<name>.read / .write.
 *   - A context is a name and a filter (any filter the search box takes: +work, project:Job, @office, size:large …). While
 *     it is active, every list view (and the sidebar counts and search) shows only the tasks it matches: it is a Store
 *     view filter (Store.addViewFilter) next to the open workspace's, so it applies everywhere S.tasks is read.
 *   - Its write defaults are the values the filter implies (lib/twb.js impliedDefaults): new tasks get its tags, contexts,
 *     project, priority and global properties unless the task sets them (Taskwarrior's context.<name>.write).
 *   - Switch from the sidebar entry (it shows the active context), the bar at the top of every list, or Ctrl+K; "None"
 *     clears it. Workspaces keep their explicit membership and are unchanged.
 * Data: S.settings.twContexts = [{id, name, filter}] (synced); the active one is per device (layout prefs, twc:active).
 * API: TWC = {list(), active(), activate(id|null), define(name, filter), remove(id), defaults(ctx), selfCheck(ctx) → do the
 *   write defaults satisfy the read filter (a warning toast on define / edit when not)}.
 * Tests: test/twb.test.js TWL-01, test/taskwarrior-b.smoke.js TWB-3x. */
"use strict";
const TWC = (() => {
  if (!globalThis.document) return {};
  const L2 = TwbLib;
  const T = (k, fb, v) => LX("twb.c." + k, fb, v);
  const list = () => (Array.isArray(S.settings.twContexts) ? S.settings.twContexts : []).filter(c => c && c.id && c.name);
  const active = () => { const id = lpGet("twc:active", null); return id ? list().find(c => c.id === id) || null : null; };
  const isDone = isDoneStatus;
  let compiled = null; // {key, test}
  /** The test of context c's filter (compiled once per filter; Taskwarrior +tag means the tag), used as the Store view filter. */
  function testerFor(c) {
    const key = c.id + "|" + c.filter; if (compiled && compiled.key === key) return compiled.test;
    // Taskwarrior +tag: the search box's own rule (round 3, js/core/parse.js plusTerm; app/CONTRACT.md): +name is the tag, and in
    // the Mindwtr / SP quick-add modes also a project of that name. The context used to rewrite +name to #name, which in
    // the Trellis and Todoist modes read as a project.
    let f = null; try { f = compileSearchQuery(String(c.filter || "")); } catch (e) { f = null; }
    const statusy = /status|\b(done|archived)\b/i.test(c.filter || "");
    const test = !f ? () => true : t => { try { return f.test(t) || (isDone(t) && !statusy && f.test(Object.assign({}, t, { status: "next", completedAt: null, archivedAt: null }))); } catch (e) { return true; } };
    compiled = { key, test }; return test;
  }
  /** Set the Store view filter to the active context (none while a saved filter holds the context off). */
  function apply() {
    const c = globalThis.TW2 && TW2.holdContext && TW2.holdContext() ? null : active(); compiled = null; // round 2: a saved filter may ignore the context (virtual-tags-and-timers.js)
    Store.addViewFilter("twc", c ? (coll, r) => coll !== "tasks" || !r || r.deletedAt || testerFor(c)(r) : null);
    ALL_MEMO.list = null;
  }
  /** Make context id the active one (null: none), apply it, redraw and toast which. */
  function activate(id) {
    lpSet("twc:active", id && list().some(c => c.id === id) ? id : null); apply(); headKey = null; scheduleRender();
    const c = active(); toast(c ? T("on", "Context: {name}", { name: c.name }) : T("off", "No context"));
  }
  const write = l => { S.settings.twContexts = l; saveSettings(); };
  /** Add a context with a name and a filter (warned when its own new tasks would not match it). → the context */
  function define(name, filter) { const c = { id: "ctx" + newId(), name: String(name).trim().slice(0, 60), filter: String(filter || "").trim().slice(0, 500) }; write(list().concat([c])); warnIfHidden(c); return c; }
  function remove(id) { if (lpGet("twc:active", null) === id) lpSet("twc:active", null); write(list().filter(c => c.id !== id)); apply(); scheduleRender(); }
  /** Change a context, apply it and redraw (a changed filter is checked against its own new tasks). */
  function update(id, patch) { write(list().map(c => (c.id === id ? Object.assign({}, c, patch) : c))); apply(); scheduleRender(); const c = list().find(x => x.id === id); if (c && patch.filter != null) warnIfHidden(c); }
  /* round-2 bug 3 safety net (prefix tw2): a new task with the context's write defaults must match its read filter */
  function selfCheck(c) { if (!c || !String(c.filter || "").trim()) return true; const d = defaults(c); const probe = Object.assign({ id: "twc-probe", title: "", notes: "", status: "next", tags: [], contexts: [], priority: 0, createdAt: Date.now() }, d); try { return !!testerFor(c)(probe); } catch (e) { return true; } }
  /** Toast when new tasks made in context c would not match its own filter, so they would be hidden. */
  function warnIfHidden(c) { if (!selfCheck(c)) toast(T("hidden", "New tasks in “{name}” would not match its own filter and would be hidden. Check the filter.", { name: c.name })); }
  /** Write defaults the context implies, with project names and property names resolved. */
  function defaults(c) {
    const d = L2.impliedDefaults(c ? c.filter : ""); const out = {};
    if (d.tags.length) out.tags = d.tags; if (d.contexts.length) out.contexts = d.contexts; if (d.priority != null) out.priority = d.priority;
    if (d.project) { const lc = d.project.toLowerCase(); const p = Object.values(S.projects).find(x => x && !x.deletedAt && (String(x.name).toLowerCase() === lc || x.id === d.project)); if (p) out.projectId = p.id; }
    const gs = TWP.globals(); const cf = {};
    Object.entries(d.props).forEach(([k, v]) => { const f = gs.find(g => g.name.toLowerCase() === k.toLowerCase()); if (!f) return; const val = TWP.parseFor(f, v); if (val != null) cf[f.id] = val; });
    if (Object.keys(cf).length) out.cf = cf;
    return out;
  }
  /* new local tasks get the active context's write defaults (only what the task does not set) */
  Store.intercept((op, origins) => {
    if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || !op.touch || Store.committed("tasks", op.id) !== undefined || origins.some(o => o !== "local")) return;
    const c = active(); if (!c) return; const d = defaults(c); const t = op.rec;
    if (d.tags) t.tags = [...new Set((t.tags || []).concat(d.tags))];
    if (d.contexts) t.contexts = [...new Set((t.contexts || []).concat(d.contexts))];
    if (d.projectId && !t.projectId) t.projectId = d.projectId;
    if (d.priority != null && !t.priority) t.priority = d.priority;
    if (d.cf) { const cf = Object.assign({}, t.cf || {}); Object.entries(d.cf).forEach(([k, v]) => { if (cf[k] == null || cf[k] === "") cf[k] = v; }); t.cf = cf; }
  }, Store.PRIO.INTERCEPT + 2);
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "settings") && active()) { const c = active(); if (!compiled || compiled.key !== c.id + "|" + c.filter) apply(); } }, Store.PRIO.OBSERVE);
  whenReady(apply);

  /* ---------------------------------------------------------------- the Contexts page, the sidebar entry, the list bar, Ctrl+K */
  ROUTES.push(r => (r === "twcontexts" ? { kind: "twc-page", title: T("title", "Filter contexts"), get sub() { return T("sub", "A context narrows every list to a filter, and new tasks get what the filter implies (for example +work project:Job)."); }, noQuickAdd: true } : null));
  BODY["twc-page"] = () => {
    const a = active(); const ls = list();
    const row = c => `<div class="twc-row ${a && a.id === c.id ? "on" : ""}"><div class="twc-main"><b>${esc(c.name)}</b><input class="ctl sm mono" value="${esc(c.filter)}" data-act-change="twc-edit" data-v="${esc(c.id)}" aria-label="${esc(T("filter", "Filter"))}: ${esc(c.name)}"></div>
      ${a && a.id === c.id ? `<span class="chip">${esc(T("active", "Active"))}</span>` : `<button type="button" class="btn sm primary" data-act="twc-use" data-v="${esc(c.id)}">${esc(T("use", "Use"))}</button>`}<button type="button" class="icon-btn sm" data-act="twc-del" data-v="${esc(c.id)}" aria-label="${esc(LX("plx.removeName", "Remove {name}", { name: c.name }))}">${ic("x")}</button></div>`;
    return `<div class="stack twc-list">${ls.map(row).join("") || `<p class="muted">${esc(T("none", "No contexts yet"))}</p>`}</div>
      ${a ? `<button type="button" class="btn sm" data-act="twc-use" data-v="">${esc(T("clear", "Use no context"))}</button>` : ""}
      <form class="hstack twc-new" data-form="twc-new" autocomplete="off"><input class="ctl sm" name="name" required placeholder="${esc(LX("plx.name", "Name"))}" aria-label="${esc(LX("plx.name", "Name"))}"><input class="ctl sm mono" name="filter" required placeholder="+work project:Job" aria-label="${esc(T("filter", "Filter"))}"><button class="btn sm">${ic("plus")}${esc(T("add", "Add context"))}</button></form>`;
  };
  NAV_EXTRA.push({ group: "extras", route: "twcontexts", get label() { const a = active(); return a ? T("on", "Context: {name}", { name: a.name }) : T("title", "Filter contexts"); }, icon: "filter", count: () => "" });
  AFTER.push(meta => {
    const a = active(); const vb = document.getElementById("viewBody"); if (!vb || !a || (meta && (meta.kind === "settings" || meta.kind === "twc-page"))) return;
    if (vb.querySelector(":scope > .twc-bar")) return;
    vb.insertAdjacentHTML("afterbegin", `<div class="twc-bar" role="status">${ic("filter")}<span>${esc(T("on", "Context: {name}", { name: a.name }))}</span><span class="mono muted">${esc(a.filter)}</span><button type="button" class="btn sm" data-act="twc-use" data-v="">${esc(T("clear", "Use no context"))}</button></div>`);
  });
  Object.assign(ACT, {
    "twc-use": el => activate(el.dataset.v || null),
    "twc-del": el => remove(el.dataset.v),
    "twc-edit": el => update(el.dataset.v, { filter: el.value.trim() }),
    "form:twc-new": f => { const name = f.name.value.trim(), filter = f.filter.value.trim(); if (!name || !filter) return; define(name, filter); renderBody(); },
  });
  PALETTE_PROVIDERS.push(() => Array.from({ length: 12 }, (x, i) => ({ group: "Commands", label: () => { const c = list()[i]; if (!c) throw new Error("no context"); return T("switchTo", "Switch context: {name}", { name: c.name }); }, run: () => { const c = list()[i]; if (c) activate(c.id); } })).concat(
    [{ group: "Commands", label: () => { if (!active()) throw new Error("no context"); return T("clear", "Use no context"); }, run: () => activate(null) }, { group: "Navigate", label: () => T("title", "Filter contexts"), run: () => go("twcontexts") }]));
  addStyle(`.twc-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 10px;margin:0 0 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2,var(--surface));font-size:13px}
  .twc-bar .mono{font-size:12px}.twc-row{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)}.twc-row.on b{color:var(--accent,#2a78d6)}
  .twc-main{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}.twc-new{flex-wrap:wrap;gap:6px;margin-top:10px}`);
  return { list, active, activate, define, remove, update, defaults, apply, selfCheck };
})();
