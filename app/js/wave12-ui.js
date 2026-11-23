/* Trellis wave 12, builder C: views and integrations (prefix w12u). Tests: test/wave12-ui.smoke.js (W12U-xx),
 * server/test/w12-sources.test.js. Closes round-9 audit rows (docs/benchmarks/FULL-*.md):
 *
 *  1. In-row editor placement (Mindwtr 295 / A37, Things gap 7). The placement fix lives in js/ui-extra.js placeEditor (it
 *     re-measures after later render hooks and when the list or the editor changes size). Here: in the Things look the
 *     in-place editor is a compact card (title, notes, checklist, When, Deadline, tags) with "All fields" for the full editor.
 *  2. AppFlowy: duplicate a database view (js/projects/project-pages.js Manage views), per-column Wrap text in grids (js/projects/database.js
 *     Columns popover; view.nowrap {colKey: true}), archive / unarchive mentions with an Archived tab (js/wave9-ai.js), an area
 *     page ("space": its projects and pages, page.areaId) with Duplicate area (projects with their tasks, pages with their
 *     sub-pages), code blocks and images inside table cells (js/wave9-ui.js W9UTable, js/notes/editor.js table toolbar).
 *  3. Jira: the sync server reads Mindwtr's props.description (server/src/app.js); worklog uploads from a web page go through
 *     the sync server (POST /v1/integrations/sources/worklog, server/src/integrations.js, SSRF-safe fetch) instead of
 *     calling Jira directly. The Trellis apps (native fetch) keep calling Jira directly.
 *  4. Vikunja look: label pills in each label's colour (readable text colour), no Trellis P1–P4 chip next to "! Urgent".
 *  5. Calendar week view: the "Plan next actions" panel shows its first 50 actions (js/calendar/calendar.js), which took the week
 *     view with 10,000 tasks from ~0.85 s to ~0.2 s. Issue providers ClickUp, Trello and Nextcloud Deck on the GX.SOURCES
 *     contract (these hosts answer no browser CORS requests for tokens, so web pages run them on the sync server).
 *  6. Big projects: ticking a task / quick add with 10,000 tasks — the sidebar is drawn right after the view once it is slow
 *     (js/core/ui-base.js renderSideSoon), the phone tab bar no longer builds the whole nav catalogue, and the light-row fill after
 *     a re-render reads boxes by binary search (js/wave11-perf.js).
 * API (tests): W12U {card, areaPage, dupArea, worklogViaServer, providers, test}. */
"use strict";
const W12U = (() => {
  if (!globalThis.document) return {};
  const IT = (k, fb, v) => LX("w12u." + k, fb, v);
  const T = { lastWorklog: null };
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     1. THINGS LOOK: COMPACT IN-PLACE CARD
     ====================================================================== */
  const thingsCard = () => S.settings.lookFeel === "things" && ((S.settings.editorLayout || {}).mode === "inrow");
  function cardHTML(t) {
    const tags = (t.tags || []).map(g => `<span class="chip w12u-tag" style="--tc:${esc(tagColor(g))}">#${esc(g)}<button type="button" class="w12u-x" data-act="w12u-c-untag" data-v="${esc(g)}" aria-label="${esc(IT("untag", "Remove tag {tag}", { tag: g }))}">×</button></span>`).join("");
    const steps = (t.steps || []).map(s => `<div class="w12u-step"><input type="checkbox" data-act-change="w12u-c-step" data-v="${esc(s.id)}" ${s.done ? "checked" : ""} aria-label="${esc(IT("stepDone", "Done: {text}", { text: s.text }))}"><input class="ctl sm w12u-steptext ${s.done ? "is-done" : ""}" data-act-change="w12u-c-steptext" data-v="${esc(s.id)}" value="${esc(s.text)}" aria-label="${esc(IT("stepText", "Checklist item"))}"></div>`).join("");
    const d = v => (v ? String(v).slice(0, 10) : "");
    return `<div class="w12u-card" data-w12u-card="${esc(t.id)}">
      <textarea class="w12u-c-notes" data-act-change="w12u-c-notes" rows="${Math.min(8, Math.max(2, String(t.notes || "").split("\n").length))}" placeholder="${esc(IT("notesPh", "Notes"))}" aria-label="${esc(IT("notes", "Notes"))}">${esc(t.notes || "")}</textarea>
      <div class="w12u-steps">${steps}<input class="ctl sm w12u-stepadd" data-act-change="w12u-c-stepadd" placeholder="${esc(IT("stepAdd", "Add a checklist item"))}" aria-label="${esc(IT("stepAdd", "Add a checklist item"))}"></div>
      <div class="w12u-crow">
        <label class="w12u-f"><span>${esc(IT("when", "When"))}</span><input class="ctl sm" type="date" data-act-change="w12u-c-when" value="${esc(d(t.planned))}"></label>
        <label class="w12u-f"><span>${esc(IT("deadline", "Deadline"))}</span><input class="ctl sm" type="date" data-act-change="w12u-c-due" value="${esc(d(t.due))}"></label>
      </div>
      <div class="w12u-tags">${tags}<input class="ctl sm w12u-tagadd" data-act-change="w12u-c-tag" placeholder="${esc(IT("tagAdd", "Add tag"))}" aria-label="${esc(IT("tagAdd", "Add tag"))}" list="w12uTags"><datalist id="w12uTags">${allTags().slice(0, 200).map(x => `<option value="${esc(x)}">`).join("")}</datalist></div>
      <div class="w12u-cfoot"><button type="button" class="btn sm" data-act="w12u-c-full">${esc(IT("allFields", "All fields"))}</button></div>
    </div>`;
  }
  function decorateCard() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId];
    if (!dr || !t || dr.hidden) return;
    const on = thingsCard() && S.ui.w12uFull !== t.id && !t.deletedAt;
    dr.classList.toggle("w12u-compact", on);
    if (!on) return;
    const top = dr.querySelector(".d-top"); const title = dr.querySelector(".d-title");
    const tmp = document.createElement("div"); tmp.innerHTML = cardHTML(t); const card = tmp.firstElementChild;
    // the title row (check box + title field, handled by js/tasks/drawer.js) moves into the card
    if (title) card.insertBefore(title, card.firstChild);
    if (top) top.after(card); else dr.prepend(card);
    // the title field was sized while it sat in the hidden editor body: size it again now that it shows
    const ta = card.querySelector("#d-title"); if (ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
    const f = S.ui.w12uFocus; S.ui.w12uFocus = null;
    if (f) { const el = card.querySelector(f); if (el) el.focus(); }
  }
  UX.drawerHooks.push(decorateCard);
  const cur = () => S.tasks[S.openId];
  const keepTime = (v, old) => (v && old && String(old).length > 10 ? v + String(old).slice(10) : v || null);
  ACT["w12u-c-notes"] = el => { const t = cur(); if (t) updateTask(t.id, { notes: el.value }); };
  ACT["w12u-c-when"] = el => { const t = cur(); if (t) updateTask(t.id, { planned: keepTime(el.value, t.planned) }); };
  ACT["w12u-c-due"] = el => { const t = cur(); if (t) updateTask(t.id, { due: keepTime(el.value, t.due) }); };
  ACT["w12u-c-step"] = el => { const t = cur(); if (t) updateTask(t.id, { steps: (t.steps || []).map(s => (s.id === el.dataset.v ? Object.assign({}, s, { done: el.checked }) : s)) }); };
  ACT["w12u-c-steptext"] = el => { const t = cur(); if (!t) return; const v = el.value.trim(); updateTask(t.id, { steps: v ? (t.steps || []).map(s => (s.id === el.dataset.v ? Object.assign({}, s, { text: v }) : s)) : (t.steps || []).filter(s => s.id !== el.dataset.v) }); };
  ACT["w12u-c-stepadd"] = el => { const t = cur(); const v = el.value.trim(); if (!t || !v) return; el.value = ""; S.ui.w12uFocus = ".w12u-stepadd"; updateTask(t.id, { steps: (t.steps || []).concat([{ id: newId(), text: v, done: false }]) }); renderDrawer(); };
  ACT["w12u-c-tag"] = el => { const t = cur(); const v = el.value.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase(); if (!t || !v || (globalThis.TW2 && TW2.refuseTag && TW2.refuseTag(el.value.trim()))) return; el.value = ""; ensureTag(v); S.ui.w12uFocus = ".w12u-tagadd"; if (!(t.tags || []).includes(v)) updateTask(t.id, { tags: (t.tags || []).concat([v]) }); renderDrawer(); };
  // click handlers redraw on the next frame: a synchronous redraw would detach the clicked button, and the in-row editor's
  // outside-click check would then close the editor
  ACT["w12u-c-untag"] = (el, e) => { if (e) e.stopPropagation(); const t = cur(); if (t) updateTask(t.id, { tags: (t.tags || []).filter(x => x !== el.dataset.v) }); };
  ACT["w12u-c-full"] = () => { S.ui.w12uFull = S.openId; requestAnimationFrame(() => { if (S.openId) renderDrawer(); }); };

  /* ======================================================================
     2. APPFLOWY: AREA PAGE ("SPACE") WITH DUPLICATE, GRID WRAP TEXT
     ====================================================================== */
  const areaOf = id => visibleAreas().find(a => a.id === id) || null;
  const pagesApi = () => window.AFP || null;
  const areaPages = id => { const P = pagesApi(); return P ? P.pages().filter(p => !p.deletedAt && p.areaId === id) : []; };
  ROUTES.push(route => { const m = /^area-(.+)$/.exec(String(route || "")); const a = m && areaOf(m[1]); return a ? { kind: "w12u-area", title: a.name, areaId: a.id, noQuickAdd: true, headKey: "w12u-area-" + a.id + "-" + a.name,
    actions: `<button class="btn" data-act="edit-area" data-id="${esc(a.id)}">${ic("edit")}${esc(IT("editArea", "Edit area"))}</button><button class="btn" data-act="w12u-area-dup" data-v="${esc(a.id)}">${ic("copy")}${esc(IT("dupArea", "Duplicate area"))}</button>` } : null; });
  BODY["w12u-area"] = meta => {
    const a = areaOf(meta.areaId); if (!a) return "";
    const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === a.id).sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
    const pgs = areaPages(a.id); const P = pagesApi();
    const open = p => all().filter(t => t.projectId === p.id && isOpen(t)).length;
    return `<p class="muted">${esc(IT("areaSub", "Everything in this area: its projects and pages. Duplicate it to start a similar area."))}</p>
      <div class="group"><div class="group-h">${esc(IT("projects", "Projects"))} <span class="muted">${ps.length}</span></div>
      ${ps.length ? `<div class="list">${ps.map(p => `<div class="row" data-act="nav" data-route="project-${esc(p.id)}"><span class="dot" style="background:${esc(p.color || "var(--muted)")}"></span><span class="row-title">${esc(p.name)}</span><span class="muted">${esc(IT("openN", "{count, plural, one {# open task} other {# open tasks}}", { count: open(p) }))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noProjects", "No projects in this area yet."))}</p>`}</div>
      <div class="group"><div class="group-h">${esc(IT("pages", "Pages"))} <span class="muted">${pgs.length}</span>${P ? `<button type="button" class="btn sm" data-act="w12u-area-page" data-v="${esc(a.id)}">${ic("plus")}${esc(IT("newPage", "New page here"))}</button>` : ""}</div>
      ${pgs.length ? `<div class="list">${pgs.map(p => `<div class="row" data-act="nav" data-route="page-${esc(p.id)}"><span class="row-title">${esc((P && P.titleOf(p)) || p.title || IT("untitled", "Untitled"))}</span></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noPages", "No pages in this area yet."))}</p>`}</div>`;
  };
  ACT["w12u-area-page"] = el => { const P = pagesApi(); if (!P) return; const p = P.create({ title: "" }); P.update(p.id, { areaId: el.dataset.v }); go("page-" + p.id); };
  /** Duplicate an area: a new area "<name> (copy)", copies of its projects (open tasks, sections, views) and of its pages
   *  (with their sub-pages) and of its loose tasks. → the new area. */
  function dupArea(id) {
    const a = areaOf(id); if (!a) return null;
    const na = { id: newId(), name: IT("copyOf", "{name} (copy)", { name: a.name }), color: a.color || null };
    S.settings.areas = (S.settings.areas || []).concat([na]); saveSettings();
    // projects: each top-level project of the area (Duplicate project copies its sub-projects too, js/tasks/sp-vikunja-extras.js), then every
    // copy and its sub-projects move to the new area, keeping their names
    const ps = Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === id && p.status !== "archived");
    const inArea = new Set(ps.map(p => p.id));
    const copies = ps.filter(p => !p.parentId || !inArea.has(p.parentId)).map(p => { const c = duplicateProject(p.id); if (c) { c.name = p.name; saveProject(c); } return c; }).filter(Boolean);
    const moved = new Set(); const move = c => { if (moved.has(c.id)) return; moved.add(c.id); if (c.areaId !== na.id) { c.areaId = na.id; saveProject(c); } Object.values(S.projects).filter(k => k.parentId === c.id && !k.deletedAt).forEach(move); };
    copies.forEach(move);
    all().filter(t => t.areaId === id && !t.projectId && isOpen(t)).forEach(t => createTask(Object.assign(JSON.parse(JSON.stringify(t)), { id: newId(), areaId: na.id, completedAt: null, comments: [], relations: [], reminders: [], createdAt: Date.now() }), { implicitStatus: true }));
    const P = pagesApi();
    if (P) {
      const copyTree = (src, parentId) => { const c = P.create({ title: P.titleOf(src), body: src.body, parentId, icon: src.icon, cover: src.cover ? Object.assign({}, src.cover) : null }); if (!parentId) P.update(c.id, { areaId: na.id }); P.children(src.id).filter(k => !k.deletedAt).forEach(k => copyTree(k, c.id)); return c; };
      areaPages(id).filter(p => !p.parentId || !areaPages(id).some(q => q.id === p.parentId)).forEach(p => copyTree(p, null));
    }
    toast(IT("dupDone", "Duplicated “{name}”", { name: a.name }));
    return na;
  }
  ACT["w12u-area-dup"] = el => { const na = dupArea(el.dataset.v); if (na) go("area-" + na.id); };

  // grid Wrap text per column (Columns popover in js/projects/database.js; AppFlowy grid.field.wrapCellContent)
  ACT["w12u-wrap"] = el => {
    const c = window.ProjectUI && ProjectUI.ctxOf ? ProjectUI.ctxOf(el) : null; if (!c || !c.view || c.ro) return;
    const nw = Object.assign({}, c.view.nowrap || {}); const k = el.dataset.v;
    if (el.checked) delete nw[k]; else nw[k] = true;
    c.view.nowrap = nw; c.save(); renderBody();
  };

  /* ======================================================================
     3. JIRA WORKLOGS FROM A WEB PAGE THROUGH THE SYNC SERVER
     ====================================================================== */
  const UI10 = () => window.W10IUI || { test: {} };
  const nativeApp = () => { const w = window; return !!((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && w.Capacitor.isNativePlatform && w.Capacitor.isNativePlatform()) || ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM)); };
  const artifactPage = () => !nativeApp() && !!(window.claude && window.claude.use);
  async function syncServer() {
    if (UI10().test.server) return UI10().test.server;
    try { return window.W6D && W6D.syncServer ? await W6D.syncServer() : null; } catch (e) { return null; }
  }
  async function api(method, path, body) {
    const s = await syncServer(); if (!s) throw { code: "needs_server" };
    const f = UI10().fetch || fetch.bind(window);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server can't upload worklogs yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }
  /** The source on the server (sent once with its token, like js/wave10-int.js serverRunner), then the worklog through it. */
  async function worklogViaServer(src, ref, day, seconds, comment) {
    const s = await syncServer();
    if (!s) throw { code: "needs_server", message: IT("wlNeedsServer", "{name} doesn't accept requests from a web page. Connect a Trellis Sync server (Settings → Sync) to upload worklogs through it, or use the Trellis desktop app.", { name: SERVER_ONLY[src.type] || src.type }) };
    const cur = await api("GET", "/v1/integrations");
    if (!((cur && cur.sources) || []).some(x => x.id === src.id && x.hasToken)) {
      const mine = { id: src.id, type: src.type, baseUrl: src.baseUrl || undefined, user: src.user || undefined, projectName: src.projectName || undefined, writeBack: !!src.writeBack };
      if (src.token) mine.token = src.token;
      const others = ((cur && cur.sources) || []).filter(x => x.id !== src.id).map(x => ({ id: x.id, type: x.type }));
      await api("PATCH", "/v1/integrations", { sources: others.concat([mine]) });
    }
    const r = await api("POST", "/v1/integrations/sources/worklog", { id: src.id, ref, day, seconds, comment: String(comment || "").slice(0, 255) });
    T.lastWorklog = { id: src.id, day, seconds, viaServer: true };
    return r;
  }
  // sources whose hosts answer no browser CORS requests: a web page uploads their worklogs through the sync server
  const SERVER_ONLY = { jira: "Jira", openproject: "OpenProject" };
  function routeWorklogs() {
    if (!GX.SOURCES) return;
    Object.keys(SERVER_ONLY).forEach(k => {
      const def = GX.SOURCES[k]; if (!def || !def.timeEntry || def.w12uRouted) return;
      const direct = def.timeEntry;
      def.timeEntry = function (p, ref, day, seconds, comment, o) {
        if (nativeApp() || artifactPage()) return direct.apply(this, arguments);
        return worklogViaServer(p, ref, day, seconds, comment);
      };
      def.w12uRouted = true;
    });
  }
  routeWorklogs();

  /* ======================================================================
     5b. ISSUE PROVIDERS: CLICKUP, TRELLO, NEXTCLOUD DECK (js/integrations/issue-sources-more.js)
     ====================================================================== */
  /* These providers and Bugwarrior's trackers (lib/bw-sources.js, Taskwarrior row 203) load on first use: until then each
     type is a stand-in in GX.SOURCES (GX: js/integrations-extra.js, a top-level const) with its label and fields, whose
     fetch / close / reopen load both modules and hand over. "label|t(oken) b(ase) u(ser)|name for messages" */
  const LAZY = { clickup: "ClickUp tasks|t|ClickUp", trello: "Trello cards|t|Trello", deck: "Nextcloud Deck cards|tbu|Nextcloud Deck", youtrack: "YouTrack issues|tb|YouTrack", bugzilla: "Bugzilla bugs|tb|Bugzilla", pagure: "Pagure issues|t|Pagure", taiga: "Taiga items|t|Taiga", phabricator: "Phabricator tasks|tb|Phabricator", todoist: "Todoist tasks|t|Todoist", kanboard: "Kanboard tasks|tbu|Kanboard", shortcut: "Shortcut stories|t|Shortcut", trac: "Trac tickets|tbu|Trac" };
  const providers = GX.SOURCES ? Object.keys(LAZY).filter(k => !GX.SOURCES[k]) : [];
  let srcP = null;
  const loadSources = () => srcP || (srcP = ["js/integrations/issue-sources-more.js", "lib/bw-sources.js"].reduce((pr, src) => pr.then(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { srcP = null; rej({ code: "no_network", message: src }); }; document.head.appendChild(s); })), Promise.resolve()).then(() => {
    providers.forEach(k => { if (GX.SOURCES[k] && GX.SOURCES[k].stub) delete GX.SOURCES[k]; });
    W12S.installSources(GX).concat(TrellisBwSources.installSources(GX)).forEach(k => { const d = GX.SOURCES[k]; d.bw = true; d.webName = LAZY[k].split("|")[2];
      // like js/wave5-big.js / js/wave10-int.js: integrations that reach outside stay off in the sample-data sandbox
      ["fetch", "close", "reopen"].forEach(m => { const fn = d[m]; d[m] = function () { if (window.W5BUI && W5BUI.sandbox) return Promise.reject({ code: "sandbox", message: IT("sandbox", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); }; }); });
    return GX.SOURCES;
  }));
  providers.forEach(k => { const [label, f, webName] = LAZY[k].split("|"); const via = m => function () { const a = arguments; return loadSources().then(S2 => S2[k][m].apply(S2[k], a)); };
    GX.SOURCES[k] = { stub: true, bw: true, label, system: k, webName, needsToken: f.includes("t"), needsBase: f.includes("b"), needsUser: f.includes("u"), fetch: via("fetch"), close: via("close"), reopen: via("reopen") }; });
  AFTER.push(() => {
    const f = $1('form[data-form="gx-src-add"]'); if (!f || f.querySelector(".w12u-src-hint") || !providers.length) return;
    const hint = document.createElement("p"); hint.className = "muted w12u-src-hint";
    hint.textContent = IT("srcHint", "ClickUp: a personal API token. Trello: your API key in the account field and a token. Nextcloud Deck: your Nextcloud address, login name in the account field and an app password. On a web page these run on your Trellis Sync server.") + " " + IT("srcHintBw", "YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut and Trac: a token or API key, and the address of a self-hosted server; Kanboard and Trac also need your login in the account field (Trac: your password as the token).");
    f.appendChild(hint);
  });

  /* ======================================================================
     4. VIKUNJA LOOK: COLOURED LABEL PILLS, NO P1–P4 CHIP
     ====================================================================== */
  addStyle(`
html body.lf-vikunja .m-label{background:var(--tc,#4B5563)!important;color:#fff!important;color:lch(from var(--tc,#4B5563) calc((63 - l) * 100) 0 0)!important}
html body.lf-vikunja .row-meta .prio,html body.lf-vikunja .kb-card .prio{display:none}
.drawer.w12u-compact > .d-body,.drawer.w12u-compact > .d-foot{display:none}
.drawer.w12u-compact .d-top .chip{display:none}
.w12u-card{display:flex;flex-direction:column;gap:8px;padding:6px 14px 12px}
.w12u-card .d-title{margin:0}
.w12u-c-notes{width:100%;border:0;background:transparent;color:var(--fg);font:inherit;font-size:14px;resize:vertical;padding:2px 0 2px 26px;min-height:2.6em}
.w12u-c-notes:focus{outline:none}
.w12u-steps{display:flex;flex-direction:column;gap:2px;padding-left:26px}
.w12u-step{display:flex;align-items:center;gap:6px}
.w12u-step input[type=checkbox]{width:14px;height:14px;flex:none}
.w12u-steptext{flex:1;min-width:0;border-color:transparent;background:transparent}
.w12u-steptext.is-done{text-decoration:line-through;color:var(--muted)}
.w12u-stepadd{border-style:dashed;max-width:320px}
.w12u-crow{display:flex;flex-wrap:wrap;gap:8px 14px;padding-left:26px}
.w12u-f{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
.w12u-tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-left:26px}
.w12u-tag{color:var(--tc,var(--muted))}
.w12u-x{border:0;background:none;color:inherit;cursor:pointer;padding:0 0 0 4px;font-size:13px}
.w12u-tagadd{width:120px}
.w12u-cfoot{display:flex;justify-content:flex-end}
.afd-grid td.afd-nowrap{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.afd-grid td.afd-nowrap .afd-tcell{white-space:nowrap}
.afd-wrapsw{display:inline-flex;align-items:center;gap:3px;font-size:12px;color:var(--muted);margin-left:6px}
.w9a-men-arch{margin-left:auto}
.w12u-alink{border:0;background:none;color:inherit;font:inherit;padding:0;margin:0;cursor:pointer;text-align:start;letter-spacing:inherit;text-transform:inherit}
.w12u-alink:hover{text-decoration:underline}
.tc-plan-more{margin:6px 0 0}
`);

  return { cardHTML, decorateCard, dupArea, areaPages, worklogViaServer, routeWorklogs, SERVER_ONLY, providers, loadSources, test: T };
})();
if (typeof module === "object") module.exports = W12U;
