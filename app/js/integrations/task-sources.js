/* Task sources: GitHub, GitLab, Microsoft To Do, Outlook flagged mail, Planner (prefix gx). Loads at start-up (index.html). ACT:
 * form:gx-src-add, gx-src-del, gx-src-wb, gx-src-sync, gx-src-server, gx-src-auto. Registers: Layer points: act:form:gx-src-add.
 * Hooks: SourcesUI.tplItems / tplProps (js/integrations/tracker-sources.js: per-source title / project templates, label map).
 * Tests: test/integrations-extra.smoke.js, test/wave9-data.smoke.js. */
"use strict";
(function () {
  if (!window.SourcesUI) return;
  const W = SourcesUI;
  const { IT, META, accountHTML, acct, authFor, direct, errText, getMcp, liveProjects, msgHTML, net, refresh, say, sw, when } = W._h;
  /* ---------------- Task sources: GitHub / GitLab / Microsoft 365 (SP-D07, MS To Do 47 / 12 / 48) ---------------- */
  const srcList = () => META().get("gxSources", []) || [];
  const srcSave = l => META().set("gxSources", l);
  /* Jira, OpenProject, Azure DevOps and Linear (js/integrations/tracker-sources.js: their Sources.SOURCES entries, labels, the
     sync-server runner and the Add source fields) left start-up: the Lazy group "trackers" loads at boot once this device has a
     task source or a task linked to one of those trackers, else when the browser is idle, and always before a sync, a worklog
     upload or the Task sources section (test/startup-split.test.js, wave10-int.smoke.js). */
  const TRACKERS = ["jira", "openproject", "azdo", "linear"];
  Lazy.group("trackers", { files: ["js/integrations/tracker-sources.js"], eager: "idle", kb: 32, area: "integrations",
    eagerWhen: () => srcList().length > 0 || Object.values(S.tasks || {}).some(t => t && t.ext && TRACKERS.includes(t.ext.system)) });
  /** → Promise, resolved once the tracker sources are in (also when they could not load: the built-in sources still run). */
  const trackersReady = () => Lazy.load("trackers").catch(() => {});
  W.trackersReady = trackersReady;
  const SRC_LABEL = () => Object.assign({ github: IT("srcGithub", "GitHub issues assigned to me"), gitlab: IT("srcGitlab", "GitLab issues assigned to me"), mstodo: IT("srcTodo", "Microsoft To Do"), outlookMail: IT("srcMail", "Flagged email (Outlook)"), planner: IT("srcPlanner", "Microsoft Planner") }, ...SOURCE_LABELS.map(f => f())); // + SOURCE_LABELS in push order: Gitea / Redmine (js/integrations/issue-sources.js), trackers
  /** The project a source's tasks go into (its own name, else the source's label; a Microsoft To Do list: the list's name), made on first use. */
  function srcProject(src, def, item) {
    const name = (item && item.tplProject) || Sources.listProjectName(src, item) || src.projectName || def.label; // tplProject: the source's project template (tracker-sources.js)
    const ex = liveProjects().find(p => String(p.name).toLowerCase() === name.toLowerCase());
    return (ex || createProject({ name })).id;
  }
  /** Sync one task source: through the sync server when it runs it, else here (fetch items, create, update, complete). → result or null */
  async function syncSource(src) {
    const def = Sources.SOURCES[src.type]; if (!def) return null;
    if (typeof W.serverRunner === "function") { const viaServer = await W.serverRunner(src); if (viaServer) return viaServer; } // Jira / OpenProject on a web page: the sync server runs them (js/integrations/tracker-sources.js)
    const o = { fetch: net() };
    if (def.graph) o.auth = authFor("gxMs", "microsoft");
    const p = Object.assign({}, src, def.graph && acct("gxMs").graphBase ? { graphBase: acct("gxMs").graphBase } : {});
    const items = (W.tplItems || (x => x))(await def.fetch(p, o), src, def); // title / project templates, label map (tracker-sources.js)
    const dpush = typeof def.pushFor === "function" ? def.pushFor(src) : def.push; // Planner: true once a default plan is set
    const pushOn = !!(src.writeBack && dpush);
    // a shared space's record is matched only when this member made it (red team R11-03: no other member can plant a match)
    // Microsoft To Do: each list has its own project; new tasks in one of them are created in that list
    const listProjects = {}; if (pushOn && dpush === true) items.forEach(it => { if (Sources.listProjectName(src, it) && it.ref && it.ref.listId) { const pid = srcProject(src, def, it); if (!listProjects[pid]) listProjects[pid] = { listId: it.ref.listId, list: it.list }; } });
    const plan = Sources.planSource(items, (typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks)).filter(t => typeof TrellisSpaces !== "object" || TrellisSpaces.ownRec(t)), { system: def.system, now: Date.now(), writeBack: !!src.writeBack, sourceId: src.id, push: pushOn ? dpush : false, projectId: pushOn && dpush === true ? srcProject(src, def) : null, listProjects });
    const r = { created: 0, updated: 0, completed: 0, reopened: 0, closedRemote: 0, reopenedRemote: 0, pushed: 0, createdRemote: 0, deletedRemote: 0, unchanged: plan.unchanged, conflicts: plan.conflicts };
    const stamp = (id, ext) => { const t = S.tasks[id]; if (t) { t.ext = Object.assign({}, t.ext, ext, { syncedAt: Date.now() + 5 }); saveTask(t); } };
    for (const op of plan.ops) {
      if (op.type === "create") { const f = Object.assign({}, op.fields); const done = f.status === "done"; f.status = "next"; f.projectId = srcProject(src, def, op.item); f.ext = op.ext; const t = createTask(f, { by: def.system }); if (op.item.props && W.tplProps) W.tplProps(t.id, op.item.props); if (done) completeTask(t.id); stamp(t.id, op.ext); r.created++; }
      else if (op.type === "update") { if (Object.keys(op.patch).length) { updateTask(op.id, op.patch, { by: def.system }); r.updated++; } stamp(op.id, op.ext); }
      else if (op.type === "complete") { completeTask(op.id); stamp(op.id, op.ext); r.completed++; }
      else if (op.type === "reopen") { reopenTask(op.id); stamp(op.id, op.ext); r.reopened++; }
      else if (op.type === "close-remote" || op.type === "reopen-remote") { await def[op.type === "close-remote" ? "close" : "reopen"](p, op.item, o); stamp(op.id, op.ext); r[op.type === "close-remote" ? "closedRemote" : "reopenedRemote"]++; }
      else if (op.type === "update-remote") { const u = await def.update(p, op.item, op.fields, o); const it2 = Object.assign({}, op.item, op.fields); stamp(op.id, Object.assign({}, op.ext, { sig: Sources.itemSig(it2, def.sigNotes), updatedAt: Math.max(op.ext.updatedAt || 0, (u && u.updatedAt) || 0) })); r.pushed++; }
      else if (op.type === "create-remote") { const it = await def.create(p, op.fields, o, op.hint); stamp(op.id, { system: def.system, id: it.key, url: it.url || "", updatedAt: it.updatedAt || 0, sig: Sources.itemSig(it, def.sigNotes), state: it.state, ref: it.ref || null, source: src.id }); r.createdRemote++; }
      else if (op.type === "delete-remote") { await def.remove(p, op.item, o); const t = S.tasks[op.id]; if (t) { t.ext = Object.assign({}, t.ext, op.ext); if (typeof persistTask === "function") persistTask(t); else saveTask(t); } r.deletedRemote++; }
    }
    return r;
  }
  /** Sync the chosen task sources (ids, else all), one at a time; manual shows the progress. */
  async function syncSources(ids, manual) {
    if (W.busy.src) return; W.busy.src = true; if (manual) say("src", IT("syncing", "Syncing…"));
    await trackersReady(); // their Sources.SOURCES entries and serverRunner (a web page hands Jira / OpenProject to the sync server)
    const list = srcList().filter(s => !ids || ids.includes(s.id)); const out = [];
    try {
      for (const s of list) {
        const name = SRC_LABEL()[s.type] || s.type;
        try { const r = await syncSource(s); out.push(IT("srcResult", "{name}: {created} new, {updated} updated, {completed} completed, {closedRemote} closed there", Object.assign({ name }, r))); s.lastSync = Date.now(); s.lastError = null; }
        catch (e) { out.push(errText(e, name)); s.lastError = (e && e.code) || "error"; }
      }
      const all = srcList().map(x => list.find(y => y.id === x.id) || x); srcSave(all);
      W.last.src = out; say("src", out.join(" · ") || IT("noSources", "Add a source first."), list.some(s => s.lastError) ? "err" : "ok");
    } finally { W.busy.src = false; refresh(); scheduleRender(); }
  }
  W.syncSources = syncSources;
  W.srcList = srcList; W.srcSave = srcSave; W.authFor = authFor; W.net = net; W.acct = acct; // used by js/integrations/planner-plan-bucket.js (Planner plan/bucket)
  /** claude.ai page: the self-hosted Trellis Sync server fetches the sources (MCP tool), then a normal sync brings the tasks here. */
  async function syncSourcesOnServer() {
    if (W.busy.src) return; W.busy.src = true; say("src", IT("syncingServer", "Asking your Trellis Sync server…"));
    try {
      const m = await getMcp(); if (!m) throw { code: "no_mcp" };
      const ms = acct("gxMs");
      const sources = srcList().map(s => {
        const o = { id: s.id, type: s.type, baseUrl: s.baseUrl || undefined, user: s.user || undefined /* w10i: Jira e-mail */, projectName: s.projectName || undefined, writeBack: !!s.writeBack, planId: s.planId || undefined, bucketId: s.bucketId || undefined, includeUnassigned: s.includeUnassigned ? true : undefined, titleTpl: s.titleTpl, projectTpl: s.projectTpl, labelMap: s.labelMap };
        if (!s.sentToServer && s.token) o.token = s.token;
        if (!s.sentToServer && Sources.SOURCES[s.type] && Sources.SOURCES[s.type].graph && ms.accessToken) Object.assign(o, { token: ms.accessToken, refreshToken: ms.refreshToken || undefined, clientId: ms.clientId || undefined, tenant: ms.tenant || undefined });
        return o;
      });
      const res = await m.callTool("Trellis Sync", "trellis_sync_sources", sources.length ? { sources } : {});
      const p = res && typeof res === "object" && "payload" in res ? res.payload : res;
      const sc = (p && (p.structuredContent || p)) || {};
      if (p && p.isError) throw { code: "tool_error", message: (sc && sc.error) || "the server refused" };
      srcSave(srcList().map(s => Object.assign(s, { sentToServer: true })));
      const results = sc.results || [];
      say("src", results.map(x => IT("srcServerResult", "{type}: {created} new, {updated} updated, {completed} completed{err}", Object.assign({}, x, { err: x.error ? " (" + x.error + ")" : "" }))).join(" · ") + (typeof syncNow === "function" ? " " + IT("srcThenSync", "Syncing to bring them here…") : ""), results.some(x => x.error) ? "err" : "ok");
      if (typeof syncNow === "function") { try { await syncNow((META().get("sync", {}) || {}).provider || "trellis-connector"); } catch (e) { W.last.srcSyncErr = e; } }
    } catch (e) { say("src", errText(e, "Trellis Sync"), "err"); }
    finally { W.busy.src = false; refresh(); }
  }
  /** Settings → Task sources: the list with sync, edit and remove, and the add form. */
  function sourcesHTML() {
    if (!Lazy.loaded("trackers")) Lazy.use("trackers", refresh); // their labels in Source and the Jira account field
    const L = SRC_LABEL(); const list = srcList();
    const row = s => `<div class="gx-src" data-gx-src="${esc(s.id)}"><b>${esc(L[s.type] || s.type)}</b>${s.baseUrl ? `<span class="muted mono">${esc(s.baseUrl.replace(/^https?:\/\//, ""))}</span>` : ""}<span class="muted">${esc(IT("intoProject", "into {name}", { name: s.projectName || Sources.SOURCES[s.type].label }))}</span>
      ${s.lastError ? `<span class="chip warnchip">${esc(s.lastError)}</span>` : s.lastSync ? `<span class="muted">${esc(IT("lastRun", "Last run: {when}", { when: when(s.lastSync) }))}</span>` : ""}
      <label class="switch"><input type="checkbox" data-act-change="gx-src-wb" data-v="${esc(s.id)}" ${s.writeBack ? "checked" : ""}><span>${esc(IT("writeBack", "Completing the task closes it there"))}</span></label>
      <button type="button" class="btn sm danger" data-act="gx-src-del" data-v="${esc(s.id)}">${esc(IT("remove", "Remove"))}</button></div>`;
    const anyGraph = list.some(s => Sources.SOURCES[s.type] && Sources.SOURCES[s.type].graph);
    return `<p class="muted gx-note">${esc(IT("srcSub", "Bring issues assigned to you on GitHub or GitLab, and Microsoft To Do tasks, flagged Outlook email and Planner tasks into Trellis. Each item becomes a task with a link back; changes and closing carry over on every sync, and when both sides changed the newest change wins."))}</p>
      ${list.map(row).join("") || `<p class="muted">${esc(IT("noSources", "Add a source first."))}</p>`}
      <form class="gx-src-add" data-form="gx-src-add"><div class="fl-grid">
        <label>${esc(IT("srcType", "Source"))}<select class="ctl" name="type">${Object.entries(L).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></label>
        <label>${esc(IT("srcToken", "Personal access token (GitHub / GitLab)"))}<input class="ctl" type="password" name="token" autocomplete="off"></label>
        <label>${esc(IT("srcBase", "Server address (GitHub Enterprise / self-managed GitLab)"))}<input class="ctl" name="baseUrl" placeholder="https://api.github.com · https://gitlab.com" spellcheck="false"></label>
        <label>${esc(IT("srcProject", "Project in Trellis"))}<input class="ctl" name="projectName" placeholder="${esc(IT("srcProjectPh", "Default: the source's name"))}"></label></div>
        <div class="fl-inline"><button class="btn sm" type="submit">${esc(IT("addSource", "Add source"))}</button></div></form>
      <div class="fl-inline">${direct() ? `<button type="button" class="btn primary" data-act="gx-src-sync" ${W.busy.src || !list.length ? "disabled" : ""}>${esc(W.busy.src ? IT("syncing", "Syncing…") : IT("syncNow", "Sync now"))}</button>` : ""}
        <button type="button" class="btn ${direct() ? "sm" : "primary"}" data-act="gx-src-server" ${W.busy.src || (direct() && !list.length) ? "disabled" : ""}>${esc(IT("viaServer", "Sync through my Trellis Sync server"))}</button></div>
      ${direct() ? sw("gx-src-auto", !!META().get("gxSourcesAuto", false), IT("srcAuto", "Sync sources every 30 minutes while Trellis is open"), "") : `<p class="muted gx-note">${esc(IT("srcPage", "This page can't reach GitHub, GitLab or Microsoft directly. With the Trellis Sync server connected (Settings → Sync), the server fetches them for you; tokens you add here are sent to your server once and kept there."))}</p>`}
      ${anyGraph ? accountHTML("gxMs", "microsoft", "Microsoft") : ""}${msgHTML("src")}`;
  }
  ACT["form:gx-src-add"] = f => {
    const type = f.type.value; const def = Sources.SOURCES[type]; if (!def) return;
    const base = f.baseUrl.value.trim(); if (base && !/^https?:\/\//i.test(base)) { say("src", IT("badBase", "The server address must start with https://"), "err"); return; }
    if (def.needsToken && !f.token.value.trim()) { say("src", IT("needToken", "Paste a personal access token for this source."), "err"); return; }
    const l = srcList(); l.push({ id: newId(), type, token: f.token.value.trim(), baseUrl: base, projectName: f.projectName.value.trim(), writeBack: false });
    srcSave(l); f.reset(); say("src", IT("srcAdded", "Source added. Press Sync now to import."), "ok");
  };
  actLayers("form:gx-src-add");
  ACT["gx-src-del"] = el => { srcSave(srcList().filter(s => s.id !== el.dataset.v)); refresh(); };
  ACT["gx-src-wb"] = el => { srcSave(srcList().map(s => (s.id === el.dataset.v ? Object.assign(s, { writeBack: !!el.checked, sentToServer: false }) : s))); };
  ACT["gx-src-sync"] = () => syncSources(null, true);
  ACT["gx-src-server"] = () => syncSourcesOnServer();
  ACT["gx-src-auto"] = el => META().set("gxSourcesAuto", !!el.checked);
  setInterval(() => { if (direct() && META().get("gxSourcesAuto", false) && !document.hidden && srcList().length && Date.now() - Math.max(0, ...srcList().map(s => s.lastSync || 0)) >= 30 * 60000) syncSources(null, false); }, 60000);
  Object.assign(W._h, { sourcesHTML });
})();
