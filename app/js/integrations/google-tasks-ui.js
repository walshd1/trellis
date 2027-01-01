/* Google Tasks two-way sync, the page side (prefix gt, strings gt.*): Settings → Integrations → Google Tasks sync, Sync now,
 * automatic runs and the Trellis side of GTasks.run (js/integrations/google-tasks.js, loaded first in the same group).
 * Loads lazily: second file of the Lazy group "gtasks" (registered by js/sync/auto-sync.js; on while Features → Two-way
 * calendar sync (featCalSync) is on; it needs the "calsync" group, whose js/calendar/google-calendar.js holds the shared Google
 * account "gxGoogle": SourcesUI.gAuth / gFetch / gHasTasks / gcalDirectHTML("tasks")). It loads at start-up once sync is switched
 * on (settings gxTasks.on: eagerWhen), so its task:saved hook and 15-minute run work from boot; otherwise its Settings section
 * (gx-gtasks, a Lazy.settings stub) loads it. Web page, installed web app and self-hosted web app (token exchange optionally
 * through the sync server, POST /v1/oauth/google/token) and the desktop / mobile apps (keychain sign-in, native HTTP).
 * ACT handlers: gt-on, gt-dir, gt-auto, gt-lists, gt-list-on, gt-list-target, gt-sync. Registers: Hooks: task:saved.
 * Settings written: gxTasks (not in SYNC_KEYS: lists, targets and cursors are this device's). Strings: gt.*.
 * Tests: test/google-tasks.smoke.js, test/html-tag.smoke.js (HT-55). Setup: docs/google-tasks.md.
 */
"use strict";
(function () {
  if (!window.SourcesUI || !SourcesUI._h) return; // GTasks: js/integrations/google-tasks.js, loaded just before in the same group
  const W = SourcesUI;
  const { IT: GI, acct, errText, liveProjects, msgHTML, refresh, say, sw, when } = W._h; // GI: the shared gx.* strings
  const IT = LXP("gt.");
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const BY = "Google Tasks";
  const cfg = () => S.settings.gxTasks || {};
  const cfgW = patch => { setSetting("gxTasks", Object.assign({}, cfg(), patch)); };
  const adapter = () => GTasks.restAdapter({ fetch: W.gFetch(), auth: W.gAuth(), base: acct("gxGoogle").tasksBase || undefined });
  let quiet = false;
  /** Run fn with this module's own task:saved reaction off (writes made by the sync don't schedule another sync). */
  const Q = fn => { quiet = true; try { return fn(); } finally { quiet = false; } };
  /** The Trellis side of GTasks.run: task writes through the usual helpers (activity, reminders, Trash, undo-free). */
  const apply = {
    tasks: () => Object.values(S.tasks),
    get: id => S.tasks[id],
    parent: id => (S.tasks[id] ? Engine.parentOf(S.tasks[id], S.tasks) : null),
    create: f => Q(() => createTask(f, { by: BY })),
    patch: (id, p) => Q(() => updateTask(id, p, { by: BY })),
    complete: id => Q(() => completeTask(id)),
    reopen: id => Q(() => reopenTask(id)),
    trash: id => Q(() => trashTask(id, { silent: true })),
    setMap: (id, m) => { const t = S.tasks[id]; if (!t) return; if (m) t.gxTasks = m; else delete t.gxTasks; Q(() => saveTask(t)); },
    setParent: (id, pid) => Q(() => { const t = S.tasks[id]; const old = t ? Engine.parentOf(t, S.tasks) : null; if (!t || old === pid) return; if (old) unrelateTasks(old, id, "subtask"); if (pid) relateTasks(pid, id, "subtask"); }),
    setOrder: (id, n) => { const t = S.tasks[id]; if (t) { t.order = n; Q(() => saveTask(t)); } },
    log: (id, field, from, to) => { const t = S.tasks[id]; if (t) { logActivity(t, field, from, to, BY); Q(() => saveTask(t)); } },
  };
  /** Read the account's task lists into settings (gxTasks.known); a list seen for the first time starts off, into a new project. */
  async function loadLists(manual) {
    try {
      const ls = await adapter().lists();
      const lists = Object.assign({}, cfg().lists);
      ls.forEach(l => { if (l && l.id && !lists[l.id]) lists[l.id] = { on: false, target: "new", title: l.title || "" }; else if (l && lists[l.id]) lists[l.id] = Object.assign({}, lists[l.id], { title: l.title || "" }); });
      cfgW({ known: ls.filter(l => l && l.id).map(l => ({ id: l.id, title: String(l.title || "").slice(0, 200) })), lists });
      if (manual) say("gt", IT("listsLoaded", "{count} task lists found.", { count: ls.length }), "ok");
    } catch (e) { say("gt", errText(e, BY), "err"); }
  }
  /** Run Google Tasks sync once (manual: report progress and errors in Settings): lists set to "new project" get their project
   *  first, then GTasks.run; the cursors and the last result are kept in settings. */
  async function syncNow(manual) {
    const c = cfg(); if (W.busy.gt) return;
    if (!c.on) { if (manual) say("gt", IT("off", "Turn on Google Tasks sync first."), "err"); return; }
    if (!W.gHasTasks()) { if (manual) say("gt", IT("needConsent", "Sign in with Google and allow Google Tasks first."), "err"); return; }
    W.busy.gt = true; if (manual) say("gt", GI("syncing", "Syncing…"));
    try {
      if (!c.known) await loadLists(false);
      const lists = Object.assign({}, cfg().lists);
      Object.entries(lists).forEach(([id, l]) => { if (l && l.on && (l.target === "new" || (l.target && !S.projects[l.target]))) lists[id] = Object.assign({}, l, { target: createProject({ name: l.title || BY }).id, since: null }); });
      cfgW({ lists });
      const gone = l => { const p = l && l.on && l.target && S.projects[l.target]; return !!p && !!(p.deletedAt || p.status === "archived"); };
      const run = Object.assign({}, cfg(), { lists: Object.fromEntries(Object.entries(lists).map(([id, l]) => [id, gone(l) ? Object.assign({}, l, { noNew: true }) : l])) });
      const r = await GTasks.run({ adapter: adapter(), cfg: run, apply, now: Date.now() });
      const next = Object.assign({}, cfg().lists);
      Object.entries(r.cursors).forEach(([id, cur]) => { if (next[id]) next[id] = Object.assign({}, next[id], cur); });
      const { cursors, ...kept } = r; W.last.gt = r;
      cfgW({ lists: next, lastRun: Date.now(), lastResult: kept });
      const stopped = Object.values(lists).filter(gone).map(l => l.title || BY).join(", ");
      const msg = IT("result", "{imported} imported, {created} added to Google Tasks, {updatedLocal} updated here, {updatedRemote} updated there, {deleted} deleted", Object.assign({}, r, { deleted: r.deletedLocal + r.deletedRemote }));
      say("gt", msg + (r.conflicts ? " · " + IT("conflicts", "{count} conflicts (newest change kept, the other in the task's activity)", { count: r.conflicts }) : "") + (r.errors.length ? " · " + GI("calErrors", "{count} failed", { count: r.errors.length }) : "") + "." + (stopped ? " " + IT("noTarget", "New tasks of {names} wait: their project here was deleted or archived. Choose another project for them.", { names: stopped }) : ""), r.errors.length || stopped ? "err" : "ok");
    } catch (e) { W.last.gtErr = e; say("gt", errText(e, BY), "err"); }
    finally { W.busy.gt = false; refresh(); scheduleRender(); }
  }
  W.gtSyncNow = syncNow; W.gtLoadLists = loadLists;
  let timer = null;
  /** A task changed: with automatic two-way sync on (after one sync you started), sync again after the debounce when the
   *  task is linked or belongs to a synced list's project (or Inbox). */
  function edited(t) {
    if (quiet || !t) return; const c = cfg(); if (!c.on || !c.auto || !c.lastRun || c.direction === "import") return;
    const targets = Object.values(c.lists || {}).filter(l => l && l.on).map(l => l.target || "");
    if (!(t.gxTasks || targets.includes(t.projectId || ""))) return;
    clearTimeout(timer); timer = setTimeout(() => syncNow(false), W.gtDebounceMs || 20000);
  }
  Hooks.on("task:saved", ({ t }) => { try { edited(t); } catch (e) { /* never break a save */ } });
  setInterval(() => { const c = cfg(); if (c.on && c.auto && c.lastRun && !document.hidden && Date.now() - c.lastRun >= 15 * 60000) syncNow(false); }, 60000);
  /** One list's row: sync it or not, and the Trellis project (or Inbox) it maps to. */
  function listRow(l, set) {
    const tgt = set.target == null ? "new" : set.target;
    const opt = (v, label) => html`<option value="${v}" ${tgt === v ? "selected" : ""}>${label}</option>`;
    return html`<div class="gx-src" data-gt-list="${l.id}"><label class="switch"><input type="checkbox" data-act-change="gt-list-on" data-v="${l.id}" ${set.on ? "checked" : ""}><span>${l.title || l.id}</span></label>
      <label>${IT("into", "into")} <select class="ctl" data-act-change="gt-list-target" data-v="${l.id}">${opt("", IT("inbox", "Inbox"))}${opt("new", IT("newProject", "New project “{name}”", { name: l.title || BY }))}${liveProjects().map(p => opt(p.id, p.name))}</select></label></div>`;
  }
  /** Settings → Google Tasks sync: switch, direction, automatic sync, the Google account, the lists and their targets, Sync now. */
  function gtHTML() {
    const c = cfg(); const r = c.lastResult; const busy = !!W.busy.gt;
    return String(html`<p class="muted gx-note">${IT("sub", "Keep Google Tasks lists in step with Trellis: titles, notes, done, due dates, subtasks and order. Edits, completions and deletes carry over both ways (deleted tasks go to Trash); when both sides changed, the newest change wins and the other version stays in the task's activity. Everything Google Tasks has no field for stays in Trellis.")}</p>
      ${raw(sw("gt-on", !!c.on, IT("on", "Sync with Google Tasks"), ""))}
      <div class="fl-grid"><label>${IT("dir", "Direction")}<select class="ctl" data-act-change="gt-dir"><option value="two" ${c.direction !== "import" ? "selected" : ""}>${IT("dirTwo", "Two-way")}</option><option value="import" ${c.direction === "import" ? "selected" : ""}>${IT("dirImport", "Import only (never change Google Tasks)")}</option></select></label></div>
      ${raw(sw("gt-auto", !!c.auto, GI("calAuto", "Sync automatically"), IT("autoSub", "Every 15 minutes and shortly after you change a synced task, while Trellis is open, after the first sync you start.")))}
      ${raw(W.gcalDirectHTML ? W.gcalDirectHTML("tasks") : "")}
      <div class="gx-lists" role="group" aria-label="${IT("lists", "Task lists")}"><div class="lbl">${IT("lists", "Task lists")}</div>
        ${(c.known || []).length ? c.known.map(l => listRow(l, (c.lists || {})[l.id] || {})) : html`<p class="muted gx-note">${IT("noLists", "Sign in, then load your task lists.")}</p>`}
        <div class="fl-inline"><button type="button" class="btn sm" data-act="gt-lists" ${W.gHasTasks() ? "" : "disabled"}>${IT("loadLists", "Load my task lists")}</button></div></div>
      <div class="fl-inline"><button type="button" class="btn primary" data-act="gt-sync" ${busy || !c.on ? "disabled" : ""}>${busy ? GI("syncing", "Syncing…") : GI("syncNow", "Sync now")}</button><span class="muted">${GI("lastRun", "Last run: {when}", { when: when(c.lastRun) })}${r && r.errors && r.errors.length ? " · " + GI("calErrors", "{count} failed", { count: r.errors.length }) : ""}</span></div>${raw(msgHTML("gt"))}`);
  }
  /** Change one list's settings (a new target starts that list over with a full listing). */
  const listW = (id, patch) => { const lists = Object.assign({}, cfg().lists); lists[id] = Object.assign({ target: "new" }, lists[id], patch); cfgW({ lists }); };
  ACT["gt-on"] = el => { cfgW({ on: !!el.checked }); refresh(); };
  ACT["gt-dir"] = el => cfgW({ direction: el.value === "import" ? "import" : "two" });
  ACT["gt-auto"] = el => cfgW({ auto: !!el.checked });
  ACT["gt-lists"] = () => loadLists(true).then(refresh);
  ACT["gt-list-on"] = el => listW(el.dataset.v, { on: !!el.checked });
  ACT["gt-list-target"] = el => listW(el.dataset.v, { target: el.value, since: null, fullAt: 0 });
  ACT["gt-sync"] = () => syncNow(true);
  Object.assign(W._h, { gtHTML });
})();
