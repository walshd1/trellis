/* URL scheme: update / show / json, Things parameters on add (window.trellisUrlAction / trellisOpenLink; prefix fx).
 * Loaded by a classic script tag in index.html after core.js. Runs trellis:// and web+trellis: links (from the page
 * address or the native deep links in js/platform/platform.js): add, add-project, update,
 * show / search and json. Changing existing items needs the URL token.
 * ACT: fx-url-new, fx-url-off, fx-url-copy. Settings: Integrations → URL scheme (fx-url). Tests: test/fixes-ui.smoke.js. */
"use strict";
(() => {
  const FX = LXP("fx.");
  const T0 = () => today();

  /* ======================================================================
     5. URL scheme: update / show / json (+ Things parameters on add)
     ====================================================================== */
  const LISTS = { inbox: "inbox", today: "today", tomorrow: "tomorrow", upcoming: "upcoming", anytime: "anytime", someday: "someday", logbook: "history", history: "history", trash: "trash", next: "next", waiting: "waiting", reference: "reference", focus: "focus", calendar: "calendar", projects: "projects", "my day": "myday", myday: "myday", important: "important", all: "all", planned: "planned", forecast: "forecast", review: "review-home" };
  const truthy = v => v === true || /^(1|true|yes)$/i.test(String(v || ""));
  const listArr = v => (Array.isArray(v) ? v : String(v || "").split(",")).map(x => String(x).trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean);
  /** A live project by id, else an active project by name (case-insensitive); null when neither matches. */
  const findProject = (id, name) => (id && S.projects[id] && !S.projects[id].deletedAt ? S.projects[id] : null) || (name ? activeProjects().find(p => p.name.toLowerCase() === String(name).trim().toLowerCase()) : null);
  const findArea = (id, name) => visibleAreas().find(a => a.id === id || (name && a.name.toLowerCase() === String(name).trim().toLowerCase())) || null;
  /** Things `when` → patch fields. today | tomorrow | evening | anytime | someday | YYYY-MM-DD[@HH:MM] | empty (clear). */
  function whenPatch(w, t) {
    const s = String(w == null ? "" : w).trim().toLowerCase(); const T = T0(); const p = {};
    const [d0, tm] = s.split("@");
    let day = null;
    if (d0 === "today") day = T; else if (d0 === "tomorrow") day = addDays(T, 1); else if (d0 === "evening" || d0 === "tonight") { day = T; p.evening = T; }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(d0)) day = d0;
    else if (d0 === "anytime") { p.planned = null; p.evening = null; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next"; return p; }
    else if (d0 === "someday") { p.planned = null; p.evening = null; p.status = "someday"; return p; }
    else if (d0 === "") { p.planned = null; p.evening = null; return p; }
    else return null;
    p.planned = day; if (!t || t.status === "inbox" || t.status === "someday") p.status = "next";
    if (tm && /^\d{1,2}:\d{2}$/.test(tm)) p.reminders = ((t && t.reminders) || []).concat([{ id: newId(), type: "abs", at: `${day}T${tm.padStart(5, "0")}` }]);
    return p;
  }
  function steps(items) { return listArr0(items).map(x => ({ id: newId(), text: x, done: false })); }
  /** A Things-style list parameter (an array, or text with one item per line; objects give their title) as trimmed
   * non-empty strings. */
  function listArr0(v) { return (Array.isArray(v) ? v : String(v || "").split(/\r?\n/)).map(x => (x && typeof x === "object" ? (x.attributes || x).title : x)).map(x => String(x || "").trim()).filter(Boolean); }
  /** The id of project p's section named name (case-insensitive), creating and saving it when make is set; null
   * otherwise. */
  function sectionIn(p, name, make) {
    if (!p || !name) return null; const n = String(name).trim(); let s = (p.sections || []).find(x => x.title.toLowerCase() === n.toLowerCase());
    if (!s && make) { s = { id: newId(), title: n }; p.sections = (p.sections || []).concat([s]); saveProject(p); }
    return s ? s.id : null;
  }
  /** Fields from Things-style attributes / query params (shared by add, update and json). */
  function fieldsFrom(a, t) {
    const f = {};
    if (a.title != null) f.title = String(a.title).slice(0, 2000);
    if (a.notes != null) f.notes = String(a.notes);
    if (a["prepend-notes"] != null) f.notes = String(a["prepend-notes"]) + ((t && t.notes) ? "\n" + t.notes : "");
    if (a["append-notes"] != null) f.notes = ((t && t.notes) ? t.notes + "\n" : "") + String(a["append-notes"]);
    if (a.when != null) { const w = whenPatch(a.when, t); if (w) Object.assign(f, w); }
    if (a.deadline != null) f.due = /^\d{4}-\d{2}-\d{2}/.test(String(a.deadline)) ? String(a.deadline).slice(0, 10) : a.deadline === "" ? null : f.due;
    if (a.tags != null) f.tags = listArr(a.tags);
    if (a["add-tags"] != null) f.tags = [...new Set([...((t && t.tags) || []), ...listArr(a["add-tags"])])];
    const items = a["checklist-items"]; if (items != null) f.steps = steps(items);
    if (a["prepend-checklist-items"] != null) f.steps = steps(a["prepend-checklist-items"]).concat((t && t.steps) || []);
    if (a["append-checklist-items"] != null) f.steps = ((t && t.steps) || []).concat(steps(a["append-checklist-items"]));
    const p = findProject(a["list-id"], a.list); if (p && !p.inbox) { f.projectId = p.id; if (!t || t.status === "inbox") f.status = f.status || "next"; }
    else if (p || (a.list != null && /^inbox$/i.test(a.list))) { f.projectId = null; f.status = "inbox"; }
    const area = !p && findArea(a["area-id"] || a["list-id"], a.area || a.list); if (area) f.areaId = area.id;
    const pj = p || (t && S.projects[t.projectId]); if (a.heading != null && pj) f.sectionId = sectionIn(pj, a.heading, false);
    return f;
  }
  const tokenOk = tok => !!(S.settings.urlToken && tok && String(tok) === S.settings.urlToken);
  /** Toast that this link needs the URL token, and return false. */
  function denyToken() { toast(FX("urlNeedsToken", "This link changes existing items, so it needs your URL token. Find it in Settings → Integrations → URL scheme.")); return false; }
  /** Apply a link's completed / canceled parameters to task t: cancel, complete, or reopen (completed=false on a done
   * task). */
  function finishTask(t, a) {
    if (a.completed != null || a.canceled != null) {
      if (truthy(a.canceled)) { if (!t.cancelled && typeof cancelTask === "function") cancelTask(t.id); }
      else if (truthy(a.completed)) { if (!isDoneStatus(t)) completeTask(t.id); }
      else if (a.completed != null && isDoneStatus(t)) reopenTask(t.id);
    }
  }
  /** add: create a task from the link parameters (title or text plus url; titles adds one per line), then completed /
   * canceled; toasts and optionally reveals the last one. Returns it, or null without a title. */
  function urlAdd(a, reveal) {
    const title = [a.title || a.text || "", a.url || ""].filter(Boolean).join(" ").trim(); if (!title) return null;
    const titles = a.titles ? String(a.titles).split(/\r?\n/).map(x => x.trim()).filter(Boolean) : [title];
    let last = null;
    titles.forEach(tt => {
      const f = fieldsFrom(Object.assign({}, a, { title: tt }), null); if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, a); last = t;
    });
    if (last) { toast(FX("urlAdded", "Added “{title}”", { title: last.title.slice(0, 40) })); if (truthy(reveal) && typeof openDrawer === "function") openDrawer(last.id); }
    return last;
  }
  /** update (needs the URL token): change a project's title, notes, deadline, when or completion, or a task's fields
   * and completion, with a toast; false when the id is unknown. */
  function urlUpdate(a) {
    if (!tokenOk(a["auth-token"])) return denyToken();
    const t = S.tasks[a.id]; const p = !t && S.projects[a.id];
    if (p) { // project update
      const pf = {}; if (a.title != null) pf.name = String(a.title); if (a.notes != null) pf.notes = String(a.notes); if (a.deadline != null) pf.due = a.deadline || null;
      if (a.when != null) { const w = whenPatch(a.when, null); if (w) { if ("planned" in w) pf.start = w.planned; if (w.status === "someday") pf.status = "someday"; } }
      Object.assign(p, pf); saveProject(p); if (truthy(a.completed) && typeof completeProject === "function") completeProject(p.id);
      toast(FX("urlUpdated", "Updated “{title}”", { title: p.name.slice(0, 40) })); scheduleRender(); return true;
    }
    if (!t || t.deletedAt) { toast(FX("urlNotFound", "No to-do or project with that id.")); return false; }
    const f = fieldsFrom(a, t);
    if (Object.keys(f).length) updateTask(t.id, f);
    finishTask(S.tasks[t.id], a);
    toast(FX("urlUpdated", "Updated “{title}”", { title: (S.tasks[t.id].title || "").slice(0, 40) }));
    if (truthy(a.reveal) && typeof openDrawer === "function") openDrawer(t.id);
    scheduleRender(); return true;
  }
  /** show: open a task (in its project) or project by id, or go to a built-in list, a project by name, an area (as the
   * Next filter) or the tags screen by name; a toast when nothing matches. */
  function urlShow(a) {
    const id = String(a.id || "").trim(); const q = String(a.query || "").trim().toLowerCase();
    if (id && S.tasks[id] && !S.tasks[id].deletedAt) { const t = S.tasks[id]; if (t.projectId && S.projects[t.projectId]) go("project-" + t.projectId); if (typeof openDrawer === "function") openDrawer(id); return true; }
    if (id && S.projects[id] && !S.projects[id].deletedAt) { go("project-" + id); return true; }
    const key = (id || q).toLowerCase();
    if (LISTS[key]) { go(LISTS[key]); return true; }
    const p = findProject(null, key) || activeProjects().find(x => x.name.toLowerCase().includes(key)); if (key && p) { go("project-" + p.id); return true; }
    const ar = findArea(id, key); if (ar) { S.ui.areaFilter = { [ar.id]: "in" }; go("next"); return true; }
    const tg = key.replace(/^#/, ""); if (tg && (typeof allTags === "function" ? allTags() : []).includes(tg)) { S.search = ""; go("contexts"); return true; }
    toast(FX("urlShowMissing", "Couldn't find “{name}” to show.", { name: id || q })); return false;
  }
  /** json: create (or with the URL token, update) to-dos and projects from Things-style JSON in data (at most 256 KB;
   * projects with their headings and items), then toast the counts. */
  function urlJson(a) {
    let data; try { data = SafeJSON.parse(a.data || "[]", { maxBytes: 262144, maxDepth: 16 }); if (!data.ok) throw 0; data = data.value; } catch (e) { toast(FX("urlJsonBad", "The link's JSON couldn't be read.")); return false; }
    if (!Array.isArray(data)) data = [data];
    if (data.some(x => x && x.operation === "update") && !tokenOk(a["auth-token"])) return denyToken();
    let made = 0, changed = 0, firstId = null;
    const todo = (x, ctx) => {
      const at = Object.assign({}, x.attributes || {});
      if (x.operation === "update") { const t = S.tasks[x.id]; if (!t) return; const f = fieldsFrom(at, t); if (Object.keys(f).length) updateTask(t.id, f); finishTask(S.tasks[t.id], at); changed++; return; }
      const f = fieldsFrom(at, null); if (!f.title) return;
      if (ctx) { f.projectId = ctx.project.id; if (ctx.section) f.sectionId = ctx.section; f.status = f.status === "someday" ? "someday" : "next"; f.order = ctx.order++; }
      if (!f.status) f.status = f.projectId ? "next" : "inbox";
      const t = createTask(f, { implicitStatus: false }); finishTask(t, at); made++; if (!firstId) firstId = t.id;
    };
    data.forEach(x => {
      if (!x || typeof x !== "object") return;
      if (x.type === "project") {
        const at = x.attributes || {};
        if (x.operation === "update") { const p = S.projects[x.id]; if (!p) return; if (at.title != null) p.name = String(at.title); if (at.notes != null) p.notes = String(at.notes); if (at.deadline != null) p.due = at.deadline || null; saveProject(p); changed++; return; }
        if (!at.title) return;
        const area = findArea(at["area-id"], at.area);
        const p = createProject({ name: String(at.title).slice(0, 300), notes: at.notes || "", areaId: area ? area.id : null });
        if (at.deadline) p.due = String(at.deadline).slice(0, 10);
        if (at.when) { const w = whenPatch(at.when, null); if (w && w.planned) p.start = w.planned; if (w && w.status === "someday") p.status = "someday"; }
        if (at.tags) p.tags = listArr(at.tags);
        saveProject(p); made++;
        const ctx = { project: p, section: null, order: 0 };
        (at.items || []).forEach(it => { if (!it) return; if (it.type === "heading") { ctx.section = sectionIn(p, (it.attributes || {}).title, true); } else todo(it, ctx); });
      } else if (x.type === "to-do" || !x.type) todo(x, null);
    });
    toast(FX("urlJsonDone", "Added {made} and updated {changed} from the link", { made, changed }));
    if (truthy(a.reveal) && firstId && typeof openDrawer === "function") openDrawer(firstId);
    scheduleRender(); return true;
  }
  const THINGS_ADD = ["when", "deadline", "tags", "checklist-items", "list", "list-id", "heading", "completed", "canceled", "titles", "reveal", "area", "area-id"];
  /** Called by js/platform/platform.js handleDeepLink (and ?link= on the web). Returns true when it handled the action. */
  window.trellisUrlAction = (action, params) => {
    for (let i = URL_ACTIONS.length - 1; i >= 0; i--) if (URL_ACTIONS[i].action === action) return URL_ACTIONS[i].run(params);
    const a = params || {};
    try {
      if (action === "add") { if (!THINGS_ADD.some(k => a[k] != null)) return false; urlAdd(a, a.reveal); return true; }
      if (action === "update") return urlUpdate(a);
      if (action === "show" || action === "search") return urlShow(a);
      if (action === "json") return urlJson(a);
      if (action === "add-project") return urlJson({ data: JSON.stringify([{ type: "project", attributes: { title: a.title, notes: a.notes, when: a.when, deadline: a.deadline, tags: a.tags, area: a.area, "area-id": a["area-id"], items: listArr0(a["to-dos"]).map(x => ({ type: "to-do", attributes: { title: x } })) } }]), reveal: a.reveal });
    } catch (e) { toast(FX("urlFailed", "That link couldn't be run: {msg}", { msg: e.message })); return true; }
    return false;
  };
  /** Split a trellis:// or web+trellis: link into {action (default add), params}; null when it is not one. */
  function parseLink(raw) {
    const m = String(raw || "").trim().match(/^(?:web\+)?trellis:(?:\/\/)?([a-z-]*)\/?(?:\?(.*))?$/i); if (!m) return null;
    const params = {}; new URLSearchParams(m[2] || "").forEach((v, k) => { params[k] = v; });
    return { action: (m[1] || "add").toLowerCase(), params };
  }
  /** Web page (no js/platform/platform.js): index.html?link=trellis%3A%2F%2Fupdate%3F… runs the link once the data is loaded. */
  window.trellisOpenLink = raw => {
    const d = parseLink(raw); if (!d) return false;
    if (window.trellisUrlAction(d.action, d.params)) return true;
    if (d.action === "add") { const tx = [d.params.text || d.params.title || "", d.params.url || ""].filter(Boolean).join(" ").trim(); if (tx) quickAdd(tx, Object.assign({ status: "inbox" }, d.params.notes ? { notes: d.params.notes } : {}), { shared: true }); return !!tx; }
    if (d.action === "open" && d.params.id && S.tasks[d.params.id]) { openDrawer(d.params.id); return true; }
    if ((d.action === "go" || d.action === "view") && d.params.route) { go(d.params.route); return true; }
    return false;
  };
  if (typeof TrellisPlatform === "undefined" && !window.TRELLIS_PLATFORM) {
    let q = null; try { q = new URLSearchParams(location.search).get("link"); } catch (e) {}
    if (q) {
      /** Open the link from the page address once the app is ready (polling every 100 ms), first removing the query
       * from the address. */
      const run = () => { if (!(typeof S !== "undefined" && S.ready)) return setTimeout(run, 100); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} window.trellisOpenLink(q); };
      setTimeout(run, 0);
    }
  }
  SETTINGS_SECTIONS.push({ id: "fx-url", title: () => FX("urlTitle", "URL scheme"), html: () => {
    const tok = S.settings.urlToken || "";
    return `<p class="muted" style="margin:0 0 8px;font-size:12px">${esc(FX("urlSub", "Links such as trellis://add, trellis://show?id=today and trellis://json?data=[…] work like Things' URL scheme. Links that change existing items (update, or json with \"operation\":\"update\") must carry auth-token=<your token>."))}</p>
      ${tok ? `<label class="lbl">${esc(FX("urlToken", "URL token"))}<input class="ctl mono" readonly value="${esc(tok)}" id="fx-url-token" onfocus="this.select()"></label><div class="hstack" style="gap:6px;margin-top:6px"><button type="button" class="btn sm" data-act="fx-url-copy">${esc(FX("urlCopy", "Copy token"))}</button><button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlNew", "New token"))}</button><button type="button" class="btn sm danger" data-act="fx-url-off">${esc(FX("urlOff", "Turn off updates"))}</button></div>`
        : `<button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlEnable", "Allow links to change items (create a token)"))}</button>`}`;
  } });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") SETTINGS_CATEGORY_OF["fx-url"] = "integrations";
  const reSettings = () => { if (typeof refreshSettingsPage === "function") refreshSettingsPage(); else scheduleRender(); };
  // the token guards changes to existing items, so it comes only from crypto.getRandomValues (no weaker fallback: it throws instead)
  ACT["fx-url-new"] = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); S.settings.urlToken = [...a].map(x => x.toString(16).padStart(2, "0")).join(""); saveSettings(); reSettings(); toast(FX("urlTokenMade", "New URL token created")); };
  ACT["fx-url-off"] = () => { S.settings.urlToken = null; saveSettings(); reSettings(); toast(FX("urlTokenOff", "Links can no longer change items")); };
  ACT["fx-url-copy"] = () => { const v = S.settings.urlToken || ""; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => toast(FX("urlCopied", "Token copied")), () => toast(v)); };
  Object.assign(FixesUI, { whenPatch, parseLink });
})();
