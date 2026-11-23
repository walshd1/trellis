/* Trellis import / export / backup extras (round-2 audit rows: Vikunja VK-S02/VK-S05, Things "import from Apple Reminders",
 * OmniFocus TaskPaper + HTML export, Todoist CSV/template export and periodic backups, Super Productivity SP-D03 web
 * auto-backup, Mindwtr Obsidian vault import).
 * Clean-room: written from the tools' public documentation and the published file formats; no code copied from Vikunja or
 * Mindwtr (AGPL) or any other app.
 *
 * Pure part (global IOX, also module.exports for Node tests). Every importer returns a plan in the js/io/importers.js shape:
 *   {areas, projects:[{key, name, notes, status, parentKey, sections:[{key,title}]}], tasks:[{key, title, …, projectKey,
 *    sectionKey, parentKey, ext:{system,id}, matchId?}], warnings, mapping:[[from, to]], counts}  or {error}
 *   vikunja(jsonOrFiles)  trello(json)  wekan(json)  planka(json | json[])  msTodo(json)
 *   ics(text, {name})  remindersCSV(text)  taskpaper(text)  obsidian(files, {vault, group, requiredTag})
 *   detectJSON(obj) → "vikunja"|"trello"|"wekan"|"planka"|"mstodo"|null
 * Exporters: toTaskPaper(data, opts)  toHTML(data, opts)  toTodoistCSV(project, tasks, opts)  ruleText(rule)
 * Backups: backupDue(lastAt, every, now)  rotate(list, keep)  EVERY_MS
 * The UI part (Settings → Data: "More importers", "Export formats", "Automatic backups"; preview → import → undo) runs only
 * in the browser and plugs in through SETTINGS_SECTIONS / ACT / SWEEP_HOOKS. */
"use strict";
const IOX = (() => {
  const IMP = typeof Importers !== "undefined" ? Importers : (typeof require === "function" ? require("./io/importers.js") : null);
  const REC = () => (typeof Recur !== "undefined" ? Recur : (typeof require === "function" ? require("./core/recur.js") : null));
  const TWQ = () => { try { return TWA; } catch (e) { try { return require("./taskwarrior/taskwarrior.js"); } catch (e2) { return null; } } }; // loads after this file
  const pad2 = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const fmt = (d, withTime) => ymd(d) + (withTime ? `T${pad2(d.getHours())}:${pad2(d.getMinutes())}` : "");
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : many || one + "s"}`);
  function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
  const lower = list => [...new Set((list || []).map(x => String(x || "").trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean))];
  const nowMs = o => ((o && o.now) || new Date()).getTime();
  function parseJSON(x) { if (x && typeof x === "object") return x; try { return JSON.parse(String(x || "").replace(/^﻿/, "")); } catch (e) { return undefined; } }
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
  function htmlText(s) {
    s = String(s || ""); if (!/[<&]/.test(s)) return s.trim();
    return s.replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "- ").replace(/<\/(p|div|li|h\d|tr|blockquote)>/gi, "\n").replace(/<[^>]+>/g, "")
      .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCharCode(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m))
      .replace(/\n{3,}/g, "\n\n").trim();
  }
  /** Date-ish value → "YYYY-MM-DD" / "YYYY-MM-DDTHH:MM" (zoned values move to local time); zero dates → null. */
  function dateOf(raw, o = {}) {
    if (raw == null || raw === "" || /^0001-01-01/.test(String(raw))) return null;
    const r = IMP.parseDate(String(raw), o.order || "YMD", { now: o.now });
    if (!r) return null;
    if (o.dateOnly) return r.value.slice(0, 10);
    if (r.kind === "datetime" && o.midnightIsDate && /T00:00$/.test(r.value)) return r.value.slice(0, 10);
    return r.value;
  }
  const msOf = raw => { if (raw == null || raw === "" || /^0001-01-01/.test(String(raw))) return null; const v = typeof raw === "number" ? (raw < 1e11 ? raw * 1000 : raw) : Date.parse(raw); return isFinite(v) ? v : null; };

  /* ---------- plan builder ---------- */
  function newPlan(source) { return { source, areas: [], projects: [], tasks: [], warnings: [], mapping: [], counts: {}, _n: 0 }; }
  function project(p, name, extra) {
    const key = `p${++p._n}`; const pr = Object.assign({ key, name: String(name || "Untitled").trim() || "Untitled", sections: [], status: "active" }, extra || {});
    p.projects.push(pr); return pr;
  }
  function projectNamed(p, name, extra) { const n = String(name || "").trim().toLowerCase(); return p.projects.find(x => x.name.toLowerCase() === n && !x.parentKey) || project(p, name, extra); }
  function section(pr, title) {
    const t = String(title || "").trim(); if (!t) return null;
    let s = pr.sections.find(x => x.title.toLowerCase() === t.toLowerCase());
    if (!s) { s = { key: `${pr.key}-s${pr.sections.length + 1}`, title: t }; pr.sections.push(s); }
    return s;
  }
  function task(p, title, extra) {
    const key = `t${++p._n}`;
    const t = Object.assign({ key, title: String(title || "").replace(/\s+/g, " ").trim(), notes: "", status: "next", tags: [], contexts: [], steps: [], reminders: [], links: [], priority: 0 }, extra || {});
    p.tasks.push(t); return t;
  }
  const step = (t, text, done) => { const s = String(text || "").trim(); if (s) t.steps.push({ id: `${t.key}-c${t.steps.length + 1}`, text: s, done: !!done }); };
  const addNote = (t, s) => { s = String(s || "").trim(); if (s) t.notes = t.notes ? t.notes + "\n\n" + s : s; };
  function done(t, when, o) { t.status = "done"; t.completedAt = msOf(when) || nowMs(o); }
  function finish(p) {
    const c = p.counts; c.tasks = p.tasks.length; c.projects = p.projects.length; c.areas = p.areas.length;
    c.sections = p.projects.reduce((n, x) => n + x.sections.length, 0); c.steps = p.tasks.reduce((n, t) => n + t.steps.length, 0);
    c.done = p.tasks.filter(t => t.status === "done").length; c.subtasks = p.tasks.filter(t => t.parentKey).length;
    p.tasks.forEach(t => { t.tags = lower(t.tags); t.contexts = lower(t.contexts); if (!t.links.length) delete t.links; });
    delete p._n; return p;
  }
  const err = msg => ({ error: msg });
  const rule = (freq, interval, strategy, extra) => Object.assign({ freq, interval: Math.max(1, interval | 0 || 1), strategy: strategy || "strict", ends: { type: "never" }, occurrence: 1, resetChecklist: true }, extra || {});
  function fromRRule(s, strategy) {
    const R = REC(); if (!R || !s) return null;
    try { const r = R.fromRRule(String(s).replace(/^RRULE:/i, "")); if (!r) return null; if (strategy) r.strategy = strategy; return Object.assign({ occurrence: 1, resetChecklist: true }, r); } catch (e) { return null; }
  }
  const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const DONE_LIST = /^(done|completed?|finished|erledigt|fertig|terminé|hecho)\b/i;

  /* ================================================================ VIKUNJA (data.json of a Vikunja export ZIP) */
  function vikunja(input, o = {}) {
    let data = input, extra = [];
    if (Array.isArray(input) && input.length && typeof input[0].text === "string") { // files from the ZIP
      const f = input.find(x => /(^|\/)data\.json$/i.test(x.path || x.name)) || input.find(x => /\.json$/i.test(x.name) && !/filters\.json$/i.test(x.name));
      if (!f) return err("No data.json found. Choose the ZIP file from Vikunja's Settings → Data export.");
      extra = input.filter(x => x !== f); data = f.text;
    }
    data = parseJSON(data);
    const list = Array.isArray(data) ? data : data && (data.projects || data.lists);
    if (!Array.isArray(list) || !list.every(x => x && typeof x === "object" && ("title" in x) && ("tasks" in x || "id" in x))) return err("This is not a Vikunja export. Choose the ZIP (or its data.json) from Vikunja's Settings → Data export.");
    const p = newPlan("vikunja");
    p.mapping = [["Projects", "Projects (child projects keep their parent)"], ["Kanban buckets", "Sections"], ["Labels", "Tags"], ["Priority 1–5", "Priority 1–5"], ["Favorite", "Starred"], ["Repeat", "Repeat"], ["Reminders", "Reminders"], ["Subtask relations", "Subtasks"], ["Comments", "Notes"]];
    const byId = new Map(), tKey = new Map(), parents = [];
    let attachments = 0, otherRel = 0;
    p.attachments = []; p.filters = []; // wave 5 (VK-S02): attachment files are copied from the ZIP and saved filters imported on apply
    list.forEach(vp => { const pr = project(p, vp.title, { notes: htmlText(vp.description), status: vp.is_archived || vp.archived ? "archived" : "active" }); if (vp.hex_color) pr.color = "#" + String(vp.hex_color).replace(/^#/, ""); byId.set(vp.id, pr); });
    list.forEach(vp => { const par = byId.get(vp.parent_project_id); if (par && par !== byId.get(vp.id)) byId.get(vp.id).parentKey = par.key; });
    list.forEach(vp => {
      const pr = byId.get(vp.id);
      const buckets = new Map(); (vp.buckets || []).concat(...(vp.views || []).map(v => v.buckets || [])).forEach(b => b && buckets.set(b.id, b));
      const doneBucket = vp.done_bucket_id || ((vp.views || []).find(v => v.done_bucket_id) || {}).done_bucket_id;
      (vp.tasks || []).forEach(vt => {
        const t = task(p, vt.title, { projectKey: pr.key, ext: { system: "vikunja", id: String(vt.id) } });
        t.notes = htmlText(vt.description);
        const d = k => dateOf(vt[k], { midnightIsDate: true, now: o.now });
        t.due = d("due_date"); t.start = d("start_date"); t.end = d("end_date");
        t.priority = Math.max(0, Math.min(5, +vt.priority || 0));
        t.tags = (vt.labels || []).map(l => l.title);
        t.starred = !!vt.is_favorite;
        if (vt.percent_done > 0) t.percent = Math.round(vt.percent_done * (vt.percent_done <= 1 ? 100 : 1));
        if (vt.hex_color) t.color = "#" + String(vt.hex_color).replace(/^#/, "");
        const as = (vt.assignees || [])[0]; if (as) t.assignee = as.name || as.username || "";
        t.createdAt = msOf(vt.created);
        if (vt.done) done(t, vt.done_at, o);
        const b = buckets.get(vt.bucket_id); if (b && b.id !== doneBucket && !DONE_LIST.test(b.title || "")) { const s = section(pr, b.title); if (s) t.sectionKey = s.key; }
        (vt.reminders || []).forEach((r, i) => {
          if (r.relative_to) t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "rel", anchor: /start/.test(r.relative_to) ? "start" : /end/.test(r.relative_to) ? "end" : "due", offsetMin: Math.round((+r.relative_period || 0) / 60) });
          else { const at = dateOf(r.reminder, { now: o.now }); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "abs", at }); }
        });
        (vt.reminder_dates || []).forEach((r, i) => { const at = dateOf(r, { now: o.now }); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-rd${i + 1}`, type: "abs", at }); });
        const ra = +vt.repeat_after || 0, mode = +vt.repeat_mode || 0;
        if (mode === 1) t.recurrence = rule("month", 1, "exact");
        else if (ra > 0) {
          const strat = mode === 2 ? "fluid" : "exact";
          t.recurrence = ra % 604800 === 0 ? rule("week", ra / 604800, strat) : ra % 86400 === 0 ? rule("day", ra / 86400, strat) : ra % 3600 === 0 ? rule("hour", ra / 3600, strat) : rule("day", Math.max(1, Math.round(ra / 86400)), strat);
        }
        (vt.comments || []).forEach(c => addNote(t, `${(c.author && (c.author.name || c.author.username)) || "Comment"}: ${htmlText(c.comment)}`));
        attachments += (vt.attachments || []).length;
        (vt.attachments || []).forEach(a => { const fl = (a && a.file) || {}; if (fl.id != null) p.attachments.push({ taskKey: t.key, fileId: String(fl.id), name: String(fl.name || "attachment-" + fl.id).slice(0, 200), type: fl.mime || "", size: +fl.size || 0 }); });
        const rel = vt.related_tasks || {};
        const par = (rel.parenttask || [])[0]; if (par) parents.push([t, String(par.id)]);
        Object.keys(rel).forEach(k => { if (k !== "parenttask" && k !== "subtask") otherRel += (rel[k] || []).length; });
        tKey.set(String(vt.id), t.key);
      });
    });
    parents.forEach(([t, id]) => { if (tKey.has(id)) t.parentKey = tKey.get(id); });
    const fromZip = Array.isArray(input) && input.some(x => x && x.zip);
    if (attachments) p.warnings.push(fromZip ? `${plural(attachments, "attachment")}: the files in the ZIP are copied to the tasks (up to 5 MB each on this device).` : `${plural(attachments, "attachment")} not imported (choose the export ZIP to copy the files too).`);
    if (otherRel) p.warnings.push(`${plural(otherRel, "task relation")} other than subtasks not imported.`);
    const ff = extra.find(f => /filters\.json$/i.test(f.name));
    if (ff) {
      let fl = null; try { fl = parseJSON(ff.text); } catch (e) { fl = null; }
      (Array.isArray(fl) ? fl : []).forEach(x => { const q = x && (typeof x.filters === "string" ? x.filters : x.filters && (x.filters.filter || x.filters.s)); if (x && x.title && q) p.filters.push({ name: String(x.title).slice(0, 80), query: String(q).slice(0, 1000), favorite: !!x.is_favorite }); });
      p.warnings.push(p.filters.length ? `${plural(p.filters.length, "saved filter")} added to Filters.` : "The saved filters in the export couldn't be read.");
    }
    return finish(p);
  }

  /* ================================================================ TRELLO (board → Menu → Print, export and share → Export as JSON) */
  function trello(input, o = {}) {
    const d = parseJSON(input);
    if (!d || !Array.isArray(d.cards) || !Array.isArray(d.lists)) return err("This is not a Trello board export. In Trello open the board menu → Print, export and share → Export as JSON.");
    const p = newPlan("trello");
    p.mapping = [["Board", "Project"], ["Lists", "Sections"], ["Cards", "Tasks"], ["Labels", "Tags"], ["Checklists", "Checklist items"], ["Members", "Assigned to"], ["Due complete / Done list", "Completed"], ["Comments", "Notes"]];
    const pr = project(p, d.name || "Trello board", { notes: d.desc || "" });
    const lists = new Map(d.lists.map(l => [l.id, l])); const members = new Map((d.members || []).map(m => [m.id, m.fullName || m.username]));
    const checklists = new Map((d.checklists || []).map(c => [c.id, c]));
    const comments = new Map(); (d.actions || []).filter(a => a.type === "commentCard" && a.data && a.data.card).reverse().forEach(a => { const k = a.data.card.id; if (!comments.has(k)) comments.set(k, []); comments.get(k).push(`${(a.memberCreator && a.memberCreator.fullName) || "Comment"}: ${a.data.text || ""}`); });
    let archived = 0;
    d.lists.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(l => { if (!l.closed && !DONE_LIST.test(l.name || "") && d.cards.some(c => c.idList === l.id && !c.closed)) section(pr, l.name); });
    d.cards.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(c => {
      const l = lists.get(c.idList) || {};
      if (c.closed || l.closed) { if (!o.includeArchived) { archived++; return; } }
      const t = task(p, c.name, { projectKey: pr.key, ext: { system: "trello", id: String(c.id) }, notes: c.desc || "" });
      if (l.name && !DONE_LIST.test(l.name)) { const s = section(pr, l.name); if (s) t.sectionKey = s.key; }
      t.tags = (c.labels || []).map(x => x.name || x.color).filter(Boolean);
      t.due = dateOf(c.due, { now: o.now }); t.start = dateOf(c.start, { now: o.now, midnightIsDate: true });
      const m = (c.idMembers || []).map(id => members.get(id)).filter(Boolean)[0]; if (m) t.assignee = m;
      const cls = (c.idChecklists || []).map(id => checklists.get(id)).filter(Boolean).concat((d.checklists || []).filter(x => x.idCard === c.id && !(c.idChecklists || []).includes(x.id)));
      cls.forEach(cl => (cl.checkItems || []).slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(it => step(t, (cls.length > 1 ? cl.name + ": " : "") + it.name, it.state === "complete")));
      (comments.get(c.id) || []).forEach(x => addNote(t, x));
      if (c.shortUrl || c.url) t.links.push({ title: "Trello card", url: c.shortUrl || c.url });
      (c.attachments || []).filter(a => a.url && !a.isUpload).forEach(a => t.links.push({ title: a.name || a.url, url: a.url }));
      if (/^[0-9a-f]{24}$/i.test(c.id)) t.createdAt = parseInt(c.id.slice(0, 8), 16) * 1000;
      if (c.dueComplete || DONE_LIST.test(l.name || "") || ((c.closed || l.closed) && o.includeArchived)) done(t, c.dateLastActivity, o);
    });
    if (archived) p.warnings.push(`${plural(archived, "archived card")} skipped.`);
    return finish(p);
  }

  /* ================================================================ WEKAN (board menu → Export board → JSON) */
  function wekan(input, o = {}) {
    const d = parseJSON(input);
    if (!d || !Array.isArray(d.cards) || !Array.isArray(d.lists)) return err("This is not a WeKan board export. In WeKan open the board menu → Export board → JSON.");
    const p = newPlan("wekan");
    p.mapping = [["Board", "Project"], ["Lists", "Sections"], ["Cards", "Tasks"], ["Labels", "Tags"], ["Checklists", "Checklist items"], ["Due / start / end dates", "Due / start / end"], ["Comments", "Notes"]];
    const id = x => x._id || x.id;
    const pr = project(p, d.title || "WeKan board", { notes: d.description || "" });
    const lists = new Map(d.lists.map(l => [id(l), l])); const labels = new Map((d.labels || []).map(l => [id(l), l.name || l.color]));
    const users = new Map((d.users || []).map(u => [id(u), (u.profile && u.profile.fullname) || u.username]));
    const items = d.checklistItems || []; let archived = 0;
    d.lists.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(l => { if (!l.archived && !DONE_LIST.test(l.title || "") && d.cards.some(c => c.listId === id(l) && !c.archived)) section(pr, l.title); });
    d.cards.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(c => {
      const l = lists.get(c.listId) || {};
      if (c.archived || l.archived) { archived++; return; }
      const t = task(p, c.title, { projectKey: pr.key, ext: { system: "wekan", id: String(id(c)) }, notes: c.description || "" });
      if (l.title && !DONE_LIST.test(l.title)) { const s = section(pr, l.title); if (s) t.sectionKey = s.key; }
      t.tags = (c.labelIds || []).map(x => labels.get(x)).filter(Boolean);
      t.due = dateOf(c.dueAt, { now: o.now }); t.start = dateOf(c.startAt, { now: o.now, midnightIsDate: true }); t.end = dateOf(c.endAt, { now: o.now });
      const u = (c.assignees || c.members || []).map(x => users.get(x)).filter(Boolean)[0]; if (u) t.assignee = u;
      const cls = (d.checklists || []).filter(x => x.cardId === id(c)).sort((a, b) => (a.sort || 0) - (b.sort || 0));
      cls.forEach(cl => items.filter(it => it.checklistId === id(cl)).sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(it => step(t, (cls.length > 1 ? cl.title + ": " : "") + it.title, it.isFinished)));
      (d.comments || []).filter(x => x.cardId === id(c)).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${x.text || ""}`));
      t.createdAt = msOf(c.createdAt);
      if (DONE_LIST.test(l.title || "")) done(t, c.modifiedAt || c.dateLastActivity, o);
    });
    if (archived) p.warnings.push(`${plural(archived, "archived card")} skipped.`);
    return finish(p);
  }

  /* ================================================================ PLANKA (board JSON from Planka's API: GET /api/boards/:id) */
  function planka(input, o = {}) {
    let d = parseJSON(input);
    const boards = (Array.isArray(d) ? d : [d]).filter(Boolean).map(x => x.included ? Object.assign({ board: x.item || {} }, x.included) : Object.assign({ board: x.board || x.item || {} }, x));
    if (!boards.length || !boards.every(b => Array.isArray(b.cards) && Array.isArray(b.lists))) return err("This is not a Planka board. Use the board JSON from Planka's API (GET /api/boards/<id>), or import straight from your Planka server.");
    const p = newPlan("planka");
    p.mapping = [["Board", "Project"], ["Lists", "Sections"], ["Closed / archive lists", "Completed"], ["Trash list", "Skipped"], ["Labels", "Tags"], ["Task lists", "Checklist items"], ["Comments", "Notes"]];
    const projNames = new Map(); boards.forEach(b => (b.projects || []).forEach(pj => projNames.set(pj.id, pj.name)));
    let trash = 0;
    boards.forEach(b => {
      const parentName = projNames.get(b.board.projectId);
      const parent = parentName && boards.filter(x => x.board.projectId === b.board.projectId).length > 1 ? projectNamed(p, parentName) : null;
      const pr = project(p, b.board.name || parentName || "Planka board", parent ? { parentKey: parent.key } : {});
      const lists = new Map(b.lists.map(l => [l.id, l])); const labels = new Map((b.labels || []).map(l => [l.id, l.name || l.color]));
      const users = new Map((b.users || []).map(u => [u.id, u.name || u.username]));
      const taskLists = new Map((b.taskLists || []).map(x => [x.id, x]));
      const isDoneList = l => /^(closed|archive)$/.test(l.type || "") || DONE_LIST.test(l.name || "");
      b.lists.slice().sort((a, c) => (a.position || 0) - (c.position || 0)).forEach(l => { if (l.type !== "trash" && !isDoneList(l) && l.name && b.cards.some(c => c.listId === l.id)) section(pr, l.name); });
      b.cards.slice().sort((a, c) => (a.position || 0) - (c.position || 0)).forEach(c => {
        const l = lists.get(c.listId) || {};
        if (l.type === "trash") { trash++; return; }
        const t = task(p, c.name, { projectKey: pr.key, ext: { system: "planka", id: String(c.id) }, notes: c.description || "" });
        if (l.name && !isDoneList(l)) { const s = section(pr, l.name); if (s) t.sectionKey = s.key; }
        t.tags = (b.cardLabels || []).filter(x => x.cardId === c.id).map(x => labels.get(x.labelId)).filter(Boolean);
        t.due = dateOf(c.dueDate, { now: o.now });
        const u = (b.cardMemberships || []).filter(x => x.cardId === c.id).map(x => users.get(x.userId)).filter(Boolean)[0]; if (u) t.assignee = u;
        const tl = (b.tasks || []).filter(x => x.cardId === c.id || (taskLists.get(x.taskListId) || {}).cardId === c.id).sort((a, x) => (a.position || 0) - (x.position || 0));
        const multi = new Set(tl.map(x => x.taskListId).filter(Boolean)).size > 1;
        tl.forEach(x => step(t, (multi ? ((taskLists.get(x.taskListId) || {}).name || "") + ": " : "") + x.name, x.isCompleted));
        (b.comments || b.commentCards || []).filter(x => x.cardId === c.id).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${x.text || (x.data && x.data.text) || ""}`));
        (b.actions || []).filter(x => x.cardId === c.id && /comment/i.test(x.type || "")).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${(x.data && x.data.text) || ""}`));
        t.createdAt = msOf(c.createdAt);
        if (isDoneList(l) || c.isDueDateCompleted || c.isDueCompleted) done(t, c.updatedAt, o);
      });
    });
    if (trash) p.warnings.push(`${plural(trash, "card")} in the trash list skipped.`);
    return finish(p);
  }

  /* ================================================================ MICROSOFT TO DO (Microsoft Graph JSON: todo lists with their tasks) */
  function msTodo(input, o = {}) {
    const d = parseJSON(input);
    let lists = Array.isArray(d) ? d : d && (d.lists || d.value || (d.displayName && d.tasks ? [d] : null));
    if (Array.isArray(lists) && lists.length && lists.every(x => x && "title" in x && !("tasks" in x))) lists = [{ displayName: "Microsoft To Do", tasks: lists }];
    if (!Array.isArray(lists) || !lists.length || !lists.every(l => l && (l.displayName || l.name) && Array.isArray(l.tasks || (l.tasks && l.tasks.value)))) return err("This is not a Microsoft To Do export. Use the JSON of your To Do lists with their tasks (Microsoft Graph: me/todo/lists and each list's tasks).");
    const p = newPlan("mstodo");
    p.mapping = [["Lists", "Projects (Tasks list → Inbox)"], ["Important", "Starred"], ["Steps", "Checklist items"], ["Categories", "Tags"], ["Due date", "Due"], ["Reminder", "Reminder"], ["Repeat", "Repeat"], ["Notes", "Notes"]];
    const gdt = (v, dateOnly) => { if (!v) return null; if (typeof v === "string") return dateOf(v, { dateOnly, now: o.now }); const s = String(v.dateTime || ""); if (!s) return null; if (dateOnly) return s.slice(0, 10); return dateOf(/^utc$/i.test(v.timeZone || "") && !/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(/\.\d+$/, "") + "Z" : s.replace(/\.\d+$/, ""), { now: o.now }); };
    const IDX = { first: 1, second: 2, third: 3, fourth: 4, last: -1 };
    lists.forEach(l => {
      const inbox = l.wellknownListName === "defaultList" || /^tasks$/i.test(l.displayName || "");
      const pr = inbox ? null : project(p, l.displayName || l.name);
      (Array.isArray(l.tasks) ? l.tasks : l.tasks.value).forEach(mt => {
        const t = task(p, mt.title, { ext: { system: "mstodo", id: String(mt.id || fnv((l.displayName || "") + "|" + mt.title)) }, status: pr ? "next" : "inbox" });
        if (pr) t.projectKey = pr.key;
        const body = mt.body || {}; t.notes = /html/i.test(body.contentType || "") ? htmlText(body.content) : String(body.content || "").trim();
        t.starred = /^high$/i.test(mt.importance || "");
        t.due = gdt(mt.dueDateTime, true); t.start = gdt(mt.startDateTime, true);
        if (mt.isReminderOn !== false && mt.reminderDateTime) { const at = gdt(mt.reminderDateTime); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-r1`, type: "abs", at }); }
        (mt.checklistItems || []).forEach(c => step(t, c.displayName, c.isChecked));
        t.tags = mt.categories || [];
        (mt.linkedResources || []).filter(x => x.webUrl).forEach(x => t.links.push({ title: x.displayName || x.applicationName || x.webUrl, url: x.webUrl }));
        t.createdAt = msOf(mt.createdDateTime);
        const st = String(mt.status || "");
        const cdt = mt.completedDateTime;
        if (/completed/i.test(st)) done(t, !cdt ? null : typeof cdt === "string" ? msOf(cdt) : msOf(String(cdt.dateTime || "").replace(/\.\d+$/, "") + (/utc/i.test(cdt.timeZone || "") ? "Z" : "")), o);
        else if (/waiting/i.test(st)) t.status = "waiting"; else if (/deferred/i.test(st)) t.status = "someday";
        const pat = mt.recurrence && mt.recurrence.pattern;
        if (pat) {
          const n = +pat.interval || 1, days = (pat.daysOfWeek || []).map(x => WD.indexOf(String(x).toLowerCase())).filter(x => x >= 0);
          const ty = String(pat.type || "");
          if (ty === "daily") t.recurrence = rule("day", n);
          else if (ty === "weekly") t.recurrence = rule("week", n, "strict", days.length ? { byDay: days } : {});
          else if (ty === "absoluteMonthly") t.recurrence = rule("month", n, "strict", pat.dayOfMonth ? { byMonthDay: [+pat.dayOfMonth] } : {});
          else if (ty === "relativeMonthly" && days.length) t.recurrence = rule("month", n, "strict", { nthWeekday: { n: IDX[pat.index] || 1, wd: days[0] } });
          else if (/yearly/i.test(ty)) t.recurrence = rule("year", n);
        }
      });
    });
    return finish(p);
  }

  /* ================================================================ iCalendar VTODO (Apple Reminders, CalDAV task lists) */
  function tzMs(y, mo, d, h, mi, tz) {
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    try {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
      const part = k => +f.formatToParts(new Date(guess)).find(x => x.type === k).value;
      const off = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour") % 24, part("minute")) - guess;
      return guess - off;
    } catch (e) { return new Date(y, mo - 1, d, h, mi).getTime(); }
  }
  function icsDate(v, params) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(v || "").trim()); if (!m) return null;
    if (!m[4] || /DATE$/i.test((params || {}).VALUE || "") && !m[4]) return `${m[1]}-${m[2]}-${m[3]}`;
    const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
    if (m[7]) return fmt(new Date(Date.UTC(y, mo - 1, d, h, mi)), true);
    const tz = (params || {}).TZID;
    if (tz) return fmt(new Date(tzMs(y, mo, d, h, mi, tz.replace(/^"|"$/g, ""))), true);
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  }
  const icsText = s => String(s || "").replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
  function icsComponents(text) {
    const lines = String(text || "").replace(/^﻿/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    const root = { type: "ROOT", props: [], children: [] }; const stack = [root];
    for (const line of lines) {
      if (!line.trim()) continue;
      const ci = line.indexOf(":"); if (ci < 0) continue;
      const head = line.slice(0, ci), value = line.slice(ci + 1);
      const [name, ...ps] = head.split(";"); const params = {}; ps.forEach(x => { const i = x.indexOf("="); if (i > 0) params[x.slice(0, i).toUpperCase()] = x.slice(i + 1); });
      const N = name.toUpperCase();
      if (N === "BEGIN") { const c = { type: value.trim().toUpperCase(), props: [], children: [] }; stack[stack.length - 1].children.push(c); stack.push(c); }
      else if (N === "END") { if (stack.length > 1) stack.pop(); }
      else stack[stack.length - 1].props.push({ name: N, params, value });
    }
    return root;
  }
  function ics(text, o = {}) {
    const root = icsComponents(text);
    const cals = root.children.filter(c => c.type === "VCALENDAR");
    if (!cals.length) return err("This is not an iCalendar (.ics) file.");
    const todos = cals.flatMap(c => c.children.filter(x => x.type === "VTODO").map(x => [c, x]));
    if (!todos.length) return err("The calendar file has no reminders or to-dos (VTODO entries). Events are not imported.");
    const p = o.plan || newPlan("ics");
    if (!p.mapping.length) p.mapping = [["Reminders list (calendar name)", "Project"], ["Title / notes", "Title / notes"], ["Due / start date", "Due / start"], ["Alarms", "Reminders"], ["Priority (high, medium, low)", "Priority"], ["Categories", "Tags"], ["Repeat (RRULE)", "Repeat"], ["Completed / cancelled", "Completed"], ["Subtasks (RELATED-TO)", "Subtasks"]];
    const byUid = new Map(), parents = []; let badRule = 0;
    todos.forEach(([cal, c]) => {
      const get = n => c.props.find(x => x.name === n); const val = n => (get(n) || {}).value;
      const calName = icsText(((cal.props.find(x => x.name === "X-WR-CALNAME")) || {}).value || "") || o.name || "Reminders";
      const pr = projectNamed(p, calName);
      const t = task(p, icsText(val("SUMMARY")) || "Untitled", { projectKey: pr.key });
      const uid = val("UID"); t.ext = { system: "ics", id: String(uid || fnv(calName + "|" + t.title + "|" + (val("CREATED") || ""))) };
      t.notes = icsText(val("DESCRIPTION"));
      const dv = n => { const x = get(n); return x ? icsDate(x.value, x.params) : null; };
      t.due = dv("DUE"); t.start = dv("DTSTART");
      const pri = +val("PRIORITY") || 0; t.priority = pri === 0 ? 0 : pri <= 4 ? 3 : pri === 5 ? 2 : 1;
      t.tags = c.props.filter(x => x.name === "CATEGORIES").flatMap(x => x.value.split(/(?<!\\),/).map(icsText));
      if (val("URL")) t.links.push({ title: "Link", url: val("URL") });
      if (val("LOCATION")) t.location = icsText(val("LOCATION"));
      if (val("PERCENT-COMPLETE")) t.percent = Math.min(100, +val("PERCENT-COMPLETE") || 0);
      const created = get("CREATED"); if (created) t.createdAt = msOf(icsDate(created.value));
      const rr = val("RRULE"); if (rr) { t.recurrence = fromRRule(rr); if (!t.recurrence) { badRule++; addNote(t, "Repeat rule: " + rr); } }
      const st = String(val("STATUS") || "").toUpperCase();
      const comp = get("COMPLETED");
      if (st === "COMPLETED" || comp) { done(t, comp ? new Date(icsDate(comp.value, comp.params)).getTime() : null, o); }
      else if (st === "CANCELLED") { done(t, null, o); t.cancelled = true; }
      c.children.filter(x => x.type === "VALARM").forEach((a, i) => {
        const tr = a.props.find(x => x.name === "TRIGGER"); if (!tr) return;
        if (/DATE-TIME/i.test(tr.params.VALUE || "") || /^\d{8}T/.test(tr.value)) { const at = icsDate(tr.value, tr.params); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "abs", at }); return; }
        const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(tr.value.trim()); if (!m) return;
        const min = (m[1] === "-" ? -1 : 1) * ((+m[2] || 0) * 10080 + (+m[3] || 0) * 1440 + (+m[4] || 0) * 60 + (+m[5] || 0));
        t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "rel", anchor: /END/i.test(tr.params.RELATED || "") || !t.start ? "due" : "start", offsetMin: min });
      });
      const rel = get("RELATED-TO"); if (rel && !/CHILD|SIBLING/i.test(rel.params.RELTYPE || "")) parents.push([t, rel.value]);
      if (uid) byUid.set(uid, t.key);
    });
    parents.forEach(([t, uid]) => { if (byUid.has(uid)) t.parentKey = byUid.get(uid); });
    if (badRule) p.warnings.push(`${plural(badRule, "repeat rule")} Trellis can't represent; the rule text was kept in the notes.`);
    return o.plan ? p : finish(p);
  }

  /* ================================================================ Apple Reminders CSV (Shortcuts / exporter apps) */
  const RCOL = { title: ["title", "name", "reminder", "summary", "task"], notes: ["notes", "note", "body", "description"], due: ["due date", "due", "date", "alarm", "due date & time", "reminder date"],
    priority: ["priority"], done: ["completed", "is completed", "done", "status"], completedAt: ["completion date", "completed date", "date completed"], list: ["list", "list name", "calendar", "folder"],
    flagged: ["flagged", "flag"], url: ["url", "link"], tags: ["tags", "tag", "hashtags"], created: ["creation date", "created", "date created"], parent: ["parent", "parent reminder", "subtask of"] };
  function remindersCSV(text, o = {}) {
    const rows = IMP.parseCSV(String(text || "").replace(/^﻿/, "")).filter(r => r.some(c => String(c || "").trim()));
    if (!rows.length) return err("The CSV file is empty.");
    const head = rows[0].map(h => String(h || "").trim().toLowerCase()); const idx = {};
    Object.keys(RCOL).forEach(k => { const i = head.findIndex(h => RCOL[k].includes(h)); if (i >= 0) idx[k] = i; });
    if (!("title" in idx)) return err("The CSV has no Title column, so it doesn't look like an Apple Reminders export.");
    const order = rows.slice(1).some(r => /^(1[3-9]|2\d|3[01])[/.]\d{1,2}[/.]\d{2,4}/.test(String(r[idx.due] || ""))) ? "DMY" : "MDY";
    const p = newPlan("reminders");
    p.mapping = [["List", "Project"], ["Title / notes", "Title / notes"], ["Due date", "Due"], ["Priority", "Priority"], ["Flagged", "Starred"], ["Tags", "Tags"], ["Completed", "Completed"]];
    const byTitle = new Map(), parents = [];
    rows.slice(1).forEach(r => {
      const col = k => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
      if (!col("title")) return;
      const pr = projectNamed(p, col("list") || o.name || "Reminders");
      const t = task(p, col("title"), { projectKey: pr.key, notes: col("notes") });
      t.ext = { system: "reminders", id: fnv(pr.name + "|" + t.title + "|" + col("created")) };
      t.due = dateOf(col("due"), { order, now: o.now, midnightIsDate: true });
      const pv = col("priority").toLowerCase(); t.priority = /high|^!!!$|^[1-4]$/.test(pv) ? 3 : /medium|^!!$|^5$/.test(pv) ? 2 : /low|^!$|^[6-9]$/.test(pv) ? 1 : 0;
      t.starred = /^(yes|true|1|flagged)$/i.test(col("flagged"));
      t.tags = col("tags").split(/[,;\s]+/).filter(Boolean);
      if (col("url")) t.links.push({ title: "Link", url: col("url") });
      const created = dateOf(col("created"), { order }); if (created) t.createdAt = new Date(created).getTime();
      if (/^(yes|true|1|done|completed?|x)$/i.test(col("done")) || col("completedAt")) { const c = dateOf(col("completedAt"), { order }); done(t, c ? new Date(c).getTime() : null, o); }
      if (col("parent")) parents.push([t, pr.name + "|" + col("parent").toLowerCase()]);
      byTitle.set(pr.name + "|" + t.title.toLowerCase(), t.key);
    });
    parents.forEach(([t, k]) => { if (byTitle.has(k) && byTitle.get(k) !== t.key) t.parentKey = byTitle.get(k); });
    if (!p.tasks.length) return err("No reminders found in the CSV file.");
    return finish(p);
  }

  /* ================================================================ TASKPAPER (OmniFocus: File → Export → TaskPaper; plain .taskpaper files) */
  const TAG_RE = /(^|\s)@([A-Za-z0-9_.\-À-￿]+)(?:\(([^)]*)\))?/g;
  function estimateMin(v) {
    const s = String(v || "").trim().toLowerCase(); if (!s) return null; if (/^\d+$/.test(s)) return +s;
    let m = 0, ok = false; s.replace(/(\d+(?:\.\d+)?)\s*(d|h|m|w)/g, (x, n, u) => { ok = true; m += +n * ({ w: 2400, d: 480, h: 60, m: 1 }[u]); return x; });
    return ok ? Math.round(m) : null;
  }
  function taskpaper(text, o = {}) {
    const raw = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    const spaceUnit = Math.min(...raw.map(l => (/^( +)\S/.exec(l) || [])[1]).filter(Boolean).map(s => s.length), 99);
    const unit = spaceUnit === 99 ? 4 : spaceUnit;
    const depth = l => { const m = /^[\t ]*/.exec(l)[0]; let d = 0, sp = 0; for (const ch of m) { if (ch === "\t") d++; else sp++; } return d + Math.floor(sp / unit); };
    const p = newPlan("taskpaper");
    p.mapping = [["Top-level projects (Name:)", "Projects (Inbox: → Inbox)"], ["Nested projects / action groups", "Sections"], ["Indented tasks", "Subtasks"], ["@due / @defer / @planned", "Due / start / planned"], ["@flagged", "Starred"], ["@context / @tags", "Contexts"], ["Other @tags", "Tags"], ["@done / @dropped", "Completed / cancelled"], ["@estimate", "Estimate"], ["@repeat-rule", "Repeat"], ["Note lines", "Notes"]];
    const stack = []; let unknown = 0, lineCount = 0;
    const d8 = v => dateOf(String(v || "").trim(), { now: o.now });
    raw.forEach(line => {
      if (!line.trim()) return; lineCount++;
      const dep = depth(line); const body = line.trim();
      while (stack.length && stack[stack.length - 1].depth >= dep) stack.pop();
      const parent = stack[stack.length - 1];
      const isTask = /^[-*]\s/.test(body) || body === "-";
      const tags = []; const stripped = (isTask ? body.replace(/^[-*]\s?/, "") : body).replace(TAG_RE, (m, sp, name, arg) => { tags.push([name.toLowerCase(), arg]); return sp; }).trim();
      const isProject = !isTask && /:$/.test(stripped) && !(parent && parent.t);
      if (!isTask && !isProject) { // note line
        const target = parent && (parent.t || parent.pr); if (!target) return;
        const nb = body.replace(/\u200b$/, "");
        if (parent.t) parent.t.notes = parent.t.notes ? parent.t.notes + "\n" + nb : nb; else target.notes = target.notes ? target.notes + "\n" + nb : nb;
        return;
      }
      if (isProject) {
        const name = stripped.replace(/:$/, "").trim();
        const projAnc = [...stack].reverse().find(x => x.pr || x.inbox);
        if (!projAnc) {
          if (/^inbox$/i.test(name)) { stack.push({ depth: dep, inbox: true }); return; }
          const pr = project(p, name);
          tags.forEach(([k, v]) => { if (k === "due") pr.due = d8(v); else if (k === "defer" || k === "start") pr.start = d8(v); else if (k === "done" || k === "dropped") pr.status = "archived"; else if (k === "parallel" && /false/i.test(v || "")) pr.flow = "sequential"; else if (k === "flagged") pr.favorite = true; });
          stack.push({ depth: dep, pr }); return;
        }
        if (projAnc.inbox) { stack.push({ depth: dep, inbox: true }); return; }
        const secName = [...stack].filter(x => x.sec && stack.indexOf(x) > stack.indexOf(projAnc)).map(x => x.sec.title).concat(name).join(" / ");
        stack.push({ depth: dep, pr: projAnc.pr, sec: section(projAnc.pr, secName), group: true }); return;
      }
      const t = task(p, stripped || "Untitled");
      const prA = [...stack].reverse().find(x => x.pr || x.inbox);
      if (prA && prA.pr) { t.projectKey = prA.pr.key; const s = [...stack].reverse().find(x => x.sec); if (s && s.pr === prA.pr) t.sectionKey = s.sec.key; } else t.status = "inbox";
      if (parent && parent.t) { t.parentKey = parent.t.key; t.projectKey = parent.t.projectKey; t.sectionKey = parent.t.sectionKey; t.status = parent.t.status === "inbox" ? "inbox" : "next"; }
      let method = null, rr = null;
      tags.forEach(([k, v]) => {
        if (k === "due") t.due = d8(v); else if (k === "defer" || k === "start") t.start = d8(v); else if (k === "planned" || k === "scheduled") t.planned = d8(v);
        else if (k === "flagged") t.starred = true; else if (k === "done") { done(t, v ? d8(v) && new Date(d8(v)).getTime() : null, o); }
        else if (k === "dropped" || k === "cancelled" || k === "canceled") { done(t, v ? d8(v) && new Date(d8(v)).getTime() : null, o); t.cancelled = true; }
        else if (k === "estimate") t.estimate = estimateMin(v);
        else if (k === "context" || k === "tags") t.contexts.push(...String(v || "").split(",").map(x => x.trim()).filter(Boolean));
        else if (k === "priority") { const n = /^\d$/.test(v || "") ? +v : { high: 3, medium: 2, low: 1, urgent: 4 }[String(v || "").toLowerCase()] || 0; t.priority = Math.min(5, n); }
        else if (k === "repeat-rule") rr = v; else if (k === "repeat-method") method = String(v || "").toLowerCase();
        else if (k === "waiting") { t.status = "waiting"; if (v) t.assignee = v; } else if (k === "someday") t.status = "someday";
        else if (k === "autodone" || k === "parallel" || k === "search" || k === "id") { /* OmniFocus structure tags */ }
        else if (v) { t.tags.push(k); unknown++; } else t.tags.push(k);
      });
      if (rr) { t.recurrence = fromRRule(rr, method === "start-after-completion" || method === "defer-another" ? "defer" : method === "due-after-completion" ? "fluid" : "strict"); if (!t.recurrence) addNote(t, "Repeat rule: " + rr); }
      stack.push({ depth: dep, t });
    });
    if (!p.tasks.length) return err(lineCount ? "No tasks found. TaskPaper tasks start with “- ” and projects end with “:”." : "The file is empty.");
    if (unknown) p.warnings.push(`${plural(unknown, "tag value")} with no Trellis field kept as plain tags (the value is dropped).`);
    return finish(p);
  }
  const tpTag = s => String(s || "").replace(/[\s()@]+/g, "-").replace(/^-+|-+$/g, "");
  const tpVal = s => String(s || "").replace(/[()]/g, "");
  const tpDate = v => String(v || "").replace("T", " ");
  /** Trellis data → TaskPaper text. data: {tasks, projects}; opts.includeDone. Steps become nested items, subtasks nest. */
  function toTaskPaper(data, opts = {}) {
    const all = (data.tasks || []).filter(t => !t.deletedAt && (opts.includeDone || (t.status !== "done" && t.status !== "archived")));
    const ids = new Set(all.map(t => t.id)); const R = REC();
    const kids = id => all.filter(t => (t.relations || []).some(r => r.kind === "parenttask" && r.taskId === id));
    const isTop = t => !(t.relations || []).some(r => r.kind === "parenttask" && ids.has(r.taskId));
    const line = (t, d) => {
      const tags = [];
      if (t.due) tags.push(`@due(${tpDate(t.due)})`); if (t.start) tags.push(`@defer(${tpDate(t.start)})`); if (t.planned) tags.push(`@planned(${tpDate(t.planned)})`);
      if (t.starred) tags.push("@flagged"); if (t.priority) tags.push(`@priority(${t.priority})`); if (t.estimate) tags.push(`@estimate(${t.estimate}m)`);
      if ((t.contexts || []).length) tags.push(`@tags(${t.contexts.map(tpVal).join(", ")})`);
      (t.tags || []).forEach(x => { const s = tpTag(x); if (s) tags.push("@" + s); });
      if (t.status === "waiting") tags.push(t.assignee ? `@waiting(${tpVal(t.assignee)})` : "@waiting"); if (t.status === "someday") tags.push("@someday");
      if (t.recurrence && R) { try { tags.push(`@repeat-method(${t.recurrence.strategy === "defer" ? "start-after-completion" : t.recurrence.strategy === "fluid" ? "due-after-completion" : "fixed"})`, `@repeat-rule(${R.toRRule(t.recurrence)})`); } catch (e) {} }
      if (t.status === "done" || t.status === "archived") tags.push(t.cancelled ? `@dropped(${t.completedAt ? ymd(new Date(t.completedAt)) : ""})` : `@done(${t.completedAt ? ymd(new Date(t.completedAt)) : ""})`);
      const ind = "\t".repeat(d);
      let s = `${ind}- ${String(t.title || "Untitled").replace(/\s+/g, " ").trim()}${tags.length ? " " + tags.join(" ") : ""}\n`;
      String(t.notes || "").split(/\r?\n/).filter(x => x.trim()).forEach(n => { s += `${ind}\t${n.replace(/^\s*[-*]\s/, "").replace(/:\s*$/, ":\u200b")}\n`; });
      (t.steps || []).forEach(x => { s += `${ind}\t- ${String(x.text).replace(/\s+/g, " ")}${x.done ? " @done" : ""}\n`; });
      kids(t.id).forEach(k => { s += line(k, d + 1); });
      return s;
    };
    let out = "";
    const inbox = all.filter(t => !t.projectId && isTop(t));
    if (inbox.length) out += "Inbox:\n" + inbox.map(t => line(t, 1)).join("");
    (data.projects || []).filter(p => !p.deletedAt && (opts.includeDone || p.status !== "archived")).forEach(p => {
      const pts = all.filter(t => t.projectId === p.id && isTop(t)); if (!pts.length && opts.skipEmpty) return;
      const ptags = []; if (p.due) ptags.push(`@due(${tpDate(p.due)})`); if (p.start) ptags.push(`@defer(${tpDate(p.start)})`); if (p.flow === "sequential") ptags.push("@parallel(false)"); if (p.status === "archived") ptags.push("@done");
      out += `${String(p.name || "Project").replace(/:\s*$/, "")}:${ptags.length ? " " + ptags.join(" ") : ""}\n`;
      String(p.notes || "").split(/\r?\n/).filter(x => x.trim()).forEach(n => { out += `\t${n.replace(/^\s*[-*]\s/, "").replace(/:\s*$/, ":\u200b")}\n`; });
      pts.filter(t => !t.sectionId || !(p.sections || []).some(s => s.id === t.sectionId)).forEach(t => { out += line(t, 1); });
      (p.sections || []).forEach(s => { const st = pts.filter(t => t.sectionId === s.id); if (!st.length) return; out += `\t${String(s.title || s.name || "Section").replace(/:\s*$/, "")}:\n` + st.map(t => line(t, 2)).join(""); });
    });
    return out;
  }

  /* ================================================================ OBSIDIAN VAULT (folder or ZIP of Markdown notes) */
  function frontmatter(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); if (!m) return { fm: null, body: text };
    const fm = {}; let key = null;
    const unq = s => { s = s.trim(); return /^(["']).*\1$/.test(s) ? s.slice(1, -1).replace(/\\"/g, '"') : s; };
    m[1].split(/\r?\n/).forEach(l => {
      const li = /^\s*-\s+(.*)$/.exec(l);
      if (li && key) { if (!Array.isArray(fm[key])) fm[key] = []; fm[key].push(unq(li[1])); return; }
      const kv = /^([A-Za-z0-9_\- ]+):\s*(.*)$/.exec(l); if (!kv) return;
      key = kv[1].trim(); const v = kv[2].trim();
      fm[key] = /^\[.*\]$/.test(v) ? v.slice(1, -1).split(",").map(unq).filter(Boolean) : v === "" ? [] : unq(v);
    });
    return { fm, body: text.slice(m[0].length) };
  }
  const arr = v => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
  function recurText(s) {
    s = String(s || "").toLowerCase().trim(); if (!s) return null;
    const strat = /when done/.test(s) ? "fluid" : "strict";
    if (/every\s+weekday/.test(s)) return rule("week", 1, strat, { byDay: [1, 2, 3, 4, 5] });
    const days = WD.map((w, i) => (new RegExp("\\b" + w + "s?\\b").test(s) ? i : -1)).filter(i => i >= 0);
    let m = /every\s+(\d+\s+)?(day|week|month|year)s?/.exec(s);
    const word = /(daily|weekly|monthly|yearly)/.exec(s);
    if (!m && word) m = [null, null, { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[word[1]]];
    if (days.length) return rule("week", m && m[1] ? +m[1] : 1, strat, { byDay: days });
    if (m) return rule(m[2], m[1] ? +m[1] : 1, strat);
    return null;
  }
  const EMO = { "📅": "due", "🗓": "due", "⏳": "planned", "🛫": "start", "✅": "doneAt", "➕": "created", "❌": "cancelledAt" };
  const PRI_EMO = { "🔺": 4, "⏫": 3, "🔼": 2, "🔽": 1, "⏬": 1 };
  function obsidian(files, o = {}) {
    const vault = o.vault || "Vault"; const group = o.group || "note"; const req = String(o.requiredTag || "").trim().replace(/^#/, "");
    const skip = path => /(^|\/)(\.obsidian|\.trash|node_modules|__MACOSX)(\/|$)/.test(path) || /(^|\/)\.[^/]/.test(path) || !/\.md$/i.test(path);
    const md = (files || []).map(f => ({ path: String(f.path || f.name || "").replace(/\\/g, "/").replace(/^\/+/, ""), text: String(f.text || "") })).filter(f => !skip(f.path) && f.text.length < 2e6);
    if (!md.length) return err("No Markdown notes found. Choose your vault folder (or a ZIP of it).");
    const parsed = md.map(f => Object.assign(f, frontmatter(f.text)));
    const isTN = f => f.fm && f.fm.status != null && (arr(f.fm.tags).map(x => String(x).toLowerCase()).includes("task") || f.fm.title != null) && !/(^|\/)(views?|templates?)\//i.test(f.path);
    const tnFiles = parsed.filter(isTN);
    const p = newPlan("obsidian");
    const uri = path => `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(path.replace(/\.md$/i, ""))}`;
    const base = path => path.split("/").pop().replace(/\.md$/i, "");
    const projFor = path => group === "inbox" ? null : group === "folder" ? projectNamed(p, path.includes("/") ? path.split("/").slice(-2, -1)[0] : vault) : projectNamed(p, base(path));
    let filtered = 0;
    if (tnFiles.length) {
      p.mapping = [["TaskNotes files (one task per note)", "Tasks"], ["status / priority", "Status / priority"], ["due / scheduled", "Due / start"], ["contexts", "Contexts"], ["tags (except “task”)", "Tags"], ["projects ([[Note]])", "Projects"], ["timeEstimate", "Estimate"], ["Checkbox lines in the body", "Checklist items"], ["Note body", "Notes"]];
      tnFiles.forEach(f => {
        const fm = f.fm; const title = String(fm.title || base(f.path));
        if (/archived/i.test(String(fm.status)) && !o.includeArchived) return;
        const prName = (arr(fm.projects)[0] || "").replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
        const pr = prName ? projectNamed(p, prName) : null;
        const t = task(p, title, { ext: { system: "obsidian", id: f.path }, status: pr ? "next" : "inbox", links: [{ title: "Open in Obsidian", url: uri(f.path) }] });
        if (pr) t.projectKey = pr.key;
        if (fm.mindwtrId) t.matchId = String(fm.mindwtrId);
        const st = String(fm.status || "open").toLowerCase();
        if (/^(done|completed?|closed)$/.test(st)) done(t, fm.completedDate ? new Date(String(fm.completedDate)).getTime() : null, o); else if (st === "waiting") t.status = "waiting"; else if (st === "someday") t.status = "someday";
        if (/cancel/.test(st)) { done(t, null, o); t.cancelled = true; }
        t.priority = { none: 0, low: 1, normal: 2, medium: 2, high: 3, urgent: 4 }[String(fm.priority || "").toLowerCase()] || 0;
        t.due = dateOf(fm.due, { now: o.now }); t.start = dateOf(fm.scheduled, { now: o.now });
        t.contexts = arr(fm.contexts).map(x => String(x).replace(/^@/, ""));
        t.tags = arr(fm.tags).filter(x => String(x).toLowerCase() !== "task");
        if (+fm.timeEstimate > 0) t.estimate = +fm.timeEstimate;
        if (fm.dateCreated) t.createdAt = msOf(fm.dateCreated);
        const notes = [];
        f.body.split(/\r?\n/).forEach(l => { const c = /^\s*[-*+]\s+\[(.)\]\s+(.*)$/.exec(l); if (c) step(t, c[2], /[xX]/.test(c[1])); else notes.push(l); });
        t.notes = notes.join("\n").replace(/^\s*## Notes\s*\n/, "").trim();
      });
      const inline = parsed.filter(f => !isTN(f)).reduce((n, f) => n + (f.body.match(/^\s*[-*+]\s+\[.\]\s+/gm) || []).length, 0);
      if (inline) p.warnings.push(`TaskNotes files were found, so ${plural(inline, "checkbox", "checkboxes")} in other notes ${inline === 1 ? "was" : "were"} not imported (like Mindwtr).`);
    } else {
      p.mapping = [["Checkboxes - [ ] / - [x]", "Tasks (open / completed)"], [group === "inbox" ? "All notes" : group === "folder" ? "Folders" : "Notes", group === "inbox" ? "Inbox" : "Projects"], ["Indented checkboxes", "Subtasks"], ["#tags (and frontmatter tags)", "Tags"], ["📅 / ⏳ / 🛫 dates (Tasks plugin), [due:: ]", "Due / planned / start"], ["⏫ 🔼 🔽 priority", "Priority"], ["🔁 repeat", "Repeat"], ["Source note + line", "Notes and an Open in Obsidian link"]];
      parsed.forEach(f => {
        const fmTags = f.fm ? arr(f.fm.tags).concat(arr(f.fm.tag)).map(x => String(x).replace(/^#/, "")) : [];
        const lines = f.text.split(/\r?\n/); let fence = false; const stack = []; const seen = {}; let pr;
        const fmLines = f.fm ? (f.text.slice(0, f.text.length - f.body.length).match(/\n/g) || []).length : 0;
        lines.forEach((l, i) => {
          if (i < fmLines) return;
          if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; } if (fence) return;
          const m = /^(\s*)(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(.*)$/.exec(l); if (!m) return;
          const width = m[1].replace(/\t/g, "    ").length; let s = m[3];
          const rawTags = []; s.replace(/(^|\s)#([^\s#.,;:!?()[\]{}"'`]+)/g, (x, sp, tg) => { if (!/^\d+$/.test(tg)) rawTags.push(tg); return x; });
          if (req && !rawTags.some(tg => tg === req || tg.startsWith(req + "/"))) { filtered++; return; }
          const meta = {};
          s = s.replace(/[[(]\s*([a-zA-Z]+)::\s*([^\])]*)[\])]/g, (x, k, v) => { meta[k.toLowerCase()] = v.trim(); return " "; });
          s = s.replace(/(📅|🗓️?|⏳|🛫|✅|➕|❌)️?\s*(\d{4}-\d{2}-\d{2})/gu, (x, e, d) => { meta[EMO[e.replace(/️/, "")] || "due"] = d; return " "; });
          s = s.replace(/🔁️?\s*([^📅🗓⏳🛫✅➕❌🔺⏫🔼🔽⏬#\n]+)/u, (x, r) => { meta.repeat = r.trim(); return " "; });
          s = s.replace(/(🔺|⏫|🔼|🔽|⏬)/gu, (x, e) => { meta.pri = PRI_EMO[e]; return " "; });
          s = s.replace(/(🆔|⛔)️?\s*\S+/gu, " ");
          const bare = s.replace(/(^|\s)#([^\s#.,;:!?()[\]{}"'`]+)/g, (x, sp, tg) => (/^\d+$/.test(tg) ? x : sp)).replace(/\s+/g, " ").trim();
          if (!bare) return;
          // o.keepTags (vault watching, like Mindwtr): the inline #tags stay visible in the title; the source id still
          // hashes the tag-free text so ids stay stable.
          const title = o.keepTags ? s.replace(/\s+/g, " ").trim() : bare;
          while (stack.length && stack[stack.length - 1].width >= width) stack.pop();
          if (pr === undefined) pr = projFor(f.path);
          const norm = bare.toLowerCase(); seen[norm] = (seen[norm] || 0) + 1;
          const t = task(p, title, { ext: { system: "obsidian", id: `${f.path}#${fnv(norm)}${seen[norm] > 1 ? "-" + seen[norm] : ""}` }, status: pr ? "next" : "inbox", links: [{ title: "Open in Obsidian", url: uri(f.path) }] });
          if (pr) t.projectKey = pr.key;
          t.notes = `From ${f.path} (line ${i + 1})`;
          t.tags = rawTags.concat(fmTags);
          t.due = dateOf(meta.due, { now: o.now }); t.planned = dateOf(meta.planned || meta.scheduled, { now: o.now }); t.start = dateOf(meta.start, { now: o.now });
          if (meta.pri) t.priority = meta.pri; else if (meta.priority) t.priority = { highest: 4, high: 3, medium: 2, low: 1, lowest: 1 }[meta.priority.toLowerCase()] || 0;
          if (meta.created) t.createdAt = new Date(meta.created).getTime();
          if (meta.repeat) { t.recurrence = recurText(meta.repeat); if (!t.recurrence) addNote(t, "Repeat: " + meta.repeat); }
          const mark = m[2];
          if (/[xX]/.test(mark)) done(t, meta.doneAt || meta.completion ? new Date(meta.doneAt || meta.completion).getTime() : null, o);
          else if (mark === "-") { done(t, meta.cancelledAt ? new Date(meta.cancelledAt).getTime() : null, o); t.cancelled = true; }
          else if (mark === ">") t.status = "someday";
          const parent = stack[stack.length - 1]; if (parent) t.parentKey = parent.key;
          stack.push({ width, key: t.key });
        });
      });
      if (filtered) p.warnings.push(`${plural(filtered, "checkbox", "checkboxes")} without the required tag #${req} skipped.`);
      if (!p.tasks.length) return err(filtered ? `No checkboxes carry the required tag #${req}.` : "No tasks found. Trellis imports Markdown checkboxes (- [ ] task) and TaskNotes files.");
    }
    return finish(p);
  }

  /* ================================================================ detection */
  function detectJSON(d) {
    if (!d || typeof d !== "object") return null;
    if (Array.isArray(d)) { if (d.length && d[0] && "title" in d[0] && ("tasks" in d[0]) && ("identifier" in d[0] || "hex_color" in d[0] || "parent_project_id" in d[0] || "is_archived" in d[0])) return "vikunja"; if (d.length && d[0] && d[0].included) return "planka"; if (d.length && d[0] && d[0].displayName) return "mstodo"; const tw = TWQ(); return tw && tw.isTw(d) ? "taskwarrior" : null; }
    if (d.included && (d.included.cards || d.included.lists)) return "planka";
    if (Array.isArray(d.cards) && Array.isArray(d.lists)) { if (d.cards.some(c => "_id" in c) || Array.isArray(d.swimlanes)) return "wekan"; if (d.cards.some(c => "idList" in c)) return "trello"; if (d.cards.some(c => "listId" in c)) return "planka"; }
    if (Array.isArray(d.value) || Array.isArray(d.lists) || (d.displayName && d.tasks)) return "mstodo";
    const tw = TWQ(); if (tw && tw.isTw([d])) return "taskwarrior"; // `task export` (js/taskwarrior/taskwarrior.js): an array or one task
    return null;
  }

  /* ================================================================ exports */
  const MON = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  /** Todoist-style recurrence text for a Rule (the Todoist importer keeps it as text; Todoist parses it). */
  function ruleText(r) {
    if (!r || !r.freq) return "";
    const ev = r.strategy === "fluid" || r.strategy === "defer" ? "every!" : "every";
    const n = r.interval > 1 ? r.interval + " " : "";
    const unit = { hour: "hour", day: "day", week: "week", month: "month", year: "year" }[r.freq] + (r.interval > 1 ? "s" : "");
    if (r.freq === "week" && (r.byDay || []).length) return `${ev} ${r.interval > 1 ? r.interval + " weeks on " : ""}${r.byDay.map(d => WD[d]).join(", ")}`;
    if (r.freq === "month" && (r.byMonthDay || []).length) return `${ev} ${n ? n + "months on the " : ""}${r.byMonthDay.map(d => d === -1 ? "last day" : d + (d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th")).join(", ")}`;
    if (r.freq === "month" && r.nthWeekday) return `${ev} ${r.nthWeekday.n === -1 ? "last" : ["", "1st", "2nd", "3rd", "4th"][r.nthWeekday.n]} ${WD[r.nthWeekday.wd]}`;
    return `${ev} ${n}${unit}`;
  }
  const TD_HEAD = ["TYPE", "CONTENT", "DESCRIPTION", "PRIORITY", "INDENT", "AUTHOR", "RESPONSIBLE", "DATE", "DATE_LANG", "TIMEZONE", "DURATION", "DURATION_UNIT", "DEADLINE", "DEADLINE_LANG"];
  /** One Todoist CSV (Todoist "Export as a template" / "Import from template" format) for a project.
   *  opts.template: drop dates and assignees (a reusable template). Completed tasks are left out, as in Todoist. */
  function toTodoistCSV(project, tasks, opts = {}) {
    const open = (tasks || []).filter(t => !t.deletedAt && t.status !== "done" && t.status !== "archived");
    const ids = new Set(open.map(t => t.id));
    const kids = id => open.filter(t => (t.relations || []).some(r => r.kind === "parenttask" && r.taskId === id));
    const rows = [TD_HEAD];
    const dt = v => String(v || "").replace("T", " ");
    const row = (t, indent) => {
      const labels = (t.tags || []).concat(t.contexts || []).map(x => " @" + String(x).replace(/\s+/g, "_")).join("");
      const date = opts.template ? "" : t.recurrence ? ruleText(t.recurrence) + (String(t.planned || t.due || "").length > 10 ? " at " + String(t.planned || t.due).slice(11, 16) : "") + (t.planned || t.due ? " starting " + dt(t.planned || t.due).slice(0, 10) : "") : dt(t.planned || t.due);
      const deadline = opts.template || !t.planned || !t.due ? "" : dt(t.due).slice(0, 10);
      const pr = t.priority >= 4 ? 4 : t.priority === 3 ? 3 : t.priority === 2 ? 2 : 1;
      rows.push(["task", String(t.title || "").replace(/\s+/g, " ").trim() + labels, String(t.notes || ""), String(pr), String(indent), "", opts.template ? "" : t.assignee || "", date, date ? "en" : "", "", t.estimate ? String(t.estimate) : "", t.estimate ? "minute" : "", deadline, deadline ? "en" : ""]);
      (t.steps || []).filter(s => !s.done).forEach(s => rows.push(["task", String(s.text).replace(/\s+/g, " "), "", "1", String(Math.min(5, indent + 1)), "", "", "", "", "", "", "", "", ""]));
      kids(t.id).forEach(k => row(k, Math.min(4, indent + 1)));
    };
    const top = open.filter(t => !(t.relations || []).some(r => r.kind === "parenttask" && ids.has(r.taskId)));
    const secs = (project && project.sections) || [];
    top.filter(t => !t.sectionId || !secs.some(s => s.id === t.sectionId)).forEach(t => row(t, 1));
    secs.forEach(s => { const st = top.filter(t => t.sectionId === s.id); rows.push(new Array(TD_HEAD.length).fill("")); rows.push(["section", s.title || s.name || "Section"].concat(new Array(TD_HEAD.length - 2).fill(""))); st.forEach(t => row(t, 1)); });
    return IMP.toCSVText(rows);
  }
  const H = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const nice = v => { if (!v) return ""; const [d, tm] = String(v).split("T"); const [y, m, dd] = d.split("-").map(Number); return `${MON[m].slice(0, 3)} ${dd}, ${y}${tm ? " " + tm : ""}`; };
  /** Standalone printable HTML of the task list (areas → projects → sections → tasks with subtasks and checklists). */
  function toHTML(data, opts = {}) {
    const all = (data.tasks || []).filter(t => !t.deletedAt && (opts.includeDone || (t.status !== "done" && t.status !== "archived")));
    const ids = new Set(all.map(t => t.id));
    const kids = id => all.filter(t => (t.relations || []).some(r => r.kind === "parenttask" && r.taskId === id));
    const top = list => list.filter(t => !(t.relations || []).some(r => r.kind === "parenttask" && ids.has(r.taskId)));
    const PRI = ["", "Low", "Medium", "High", "Urgent", "Do now"];
    const li = t => {
      const isDone = t.status === "done" || t.status === "archived";
      const meta = [t.due && `Due ${nice(t.due)}`, t.planned && `Planned ${nice(t.planned)}`, t.start && `Starts ${nice(t.start)}`, t.priority && PRI[t.priority], t.starred && "★", t.status === "waiting" && `Waiting${t.assignee ? " for " + t.assignee : ""}`, t.status === "someday" && "Someday", t.estimate && `${t.estimate} min`]
        .filter(Boolean).map(H).concat((t.contexts || []).map(c => `<span class="ctx">@${H(c)}</span>`), (t.tags || []).map(x => `<span class="tag">#${H(x)}</span>`));
      return `<li class="${isDone ? "done" : ""}"><span class="box">${isDone ? "☑" : "☐"}</span> <span class="t">${H(t.title)}</span>${meta.length ? ` <span class="meta">${meta.join(" · ")}</span>` : ""}${t.notes ? `<div class="notes">${H(t.notes).replace(/\r?\n/g, "<br>")}</div>` : ""}${(t.steps || []).length ? `<ul class="steps">${t.steps.map(s => `<li class="${s.done ? "done" : ""}"><span class="box">${s.done ? "☑" : "☐"}</span> ${H(s.text)}</li>`).join("")}</ul>` : ""}${kids(t.id).length ? `<ul>${kids(t.id).map(li).join("")}</ul>` : ""}</li>`;
    };
    const ul = list => `<ul class="tasks">${top(list).map(li).join("")}</ul>`;
    let body = "";
    const inbox = all.filter(t => !t.projectId && t.status === "inbox"); if (inbox.length) body += `<section><h2>Inbox</h2>${ul(inbox)}</section>`;
    const projects = (data.projects || []).filter(p => !p.deletedAt && (opts.includeDone || p.status !== "archived"));
    const areas = (data.areas || []).filter(a => !a.deletedAt);
    const projHTML = p => {
      const pts = all.filter(t => t.projectId === p.id); if (!pts.length && !opts.includeEmpty) return "";
      const secs = p.sections || []; let h = `<section class="proj"><h3>${H(p.name)}${p.status && p.status !== "active" ? ` <span class="meta">(${H(p.status === "waiting" ? "on hold" : p.status)})</span>` : ""}</h3>${p.notes ? `<div class="notes">${H(p.notes).replace(/\r?\n/g, "<br>")}</div>` : ""}`;
      const loose = pts.filter(t => !t.sectionId || !secs.some(s => s.id === t.sectionId)); if (loose.length) h += ul(loose);
      secs.forEach(s => { const st = pts.filter(t => t.sectionId === s.id); if (st.length) h += `<h4>${H(s.title || s.name)}</h4>${ul(st)}`; });
      return h + "</section>";
    };
    areas.forEach(a => { const inner = projects.filter(p => p.areaId === a.id).map(projHTML).join("") + (all.some(t => !t.projectId && t.areaId === a.id && t.status !== "inbox") ? `<section class="proj"><h3>Single actions</h3>${ul(all.filter(t => !t.projectId && t.areaId === a.id && t.status !== "inbox"))}</section>` : ""); if (inner) body += `<section><h2>${H(a.name)}</h2>${inner}</section>`; });
    const loneP = projects.filter(p => !p.areaId || !areas.some(a => a.id === p.areaId)).map(projHTML).join(""); if (loneP) body += `<section><h2>Projects</h2>${loneP}</section>`;
    const single = all.filter(t => !t.projectId && t.status !== "inbox" && (!t.areaId || !areas.some(a => a.id === t.areaId))); if (single.length) body += `<section><h2>Other tasks</h2>${ul(single)}</section>`;
    const title = opts.title || "Trellis tasks"; const when = opts.now ? fmt(opts.now, true).replace("T", " ") : "";
    return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${H(title)}</title>
<style>
:root{color-scheme:light dark;--fg:#1d2420;--muted:#66706a;--line:#d9ded9;--bg:#fff;--accent:#2c6a55}
@media (prefers-color-scheme:dark){:root{--fg:#e7ece8;--muted:#9aa49e;--line:#38403b;--bg:#161a18;--accent:#7fc4a8}}
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--fg);background:var(--bg);max-width:860px;margin:0 auto;padding:24px 16px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:26px 0 8px;border-bottom:2px solid var(--accent);padding-bottom:3px}h3{font-size:16px;margin:16px 0 4px}h4{font-size:14px;margin:10px 0 2px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
ul{list-style:none;padding-left:20px;margin:4px 0}ul.tasks{padding-left:0}li{margin:3px 0;break-inside:avoid}.box{color:var(--accent)}.done>.t,.done{color:var(--muted)}.done>.t{text-decoration:line-through}
.meta{color:var(--muted);font-size:13px}.ctx,.tag{font-size:12px;border:1px solid var(--line);border-radius:9px;padding:0 6px}.notes{color:var(--muted);font-size:13px;margin:2px 0 4px 22px;white-space:normal}
.sub{color:var(--muted);margin:0 0 12px}
@media print{body{max-width:none;padding:0;font-size:12px;color:#000;background:#fff}h2{border-color:#000}a{color:#000}.box{color:#000}}
</style></head><body><h1>${H(title)}</h1><p class="sub">${all.length} ${all.length === 1 ? "task" : "tasks"}${when ? " · exported " + H(when) : ""}</p>${body || "<p>No tasks.</p>"}</body></html>\n`;
  }

  /* ================================================================ automatic backups (schedule + rotation) */
  const EVERY_MS = { hour: 3600e3, "6h": 6 * 3600e3, day: 86400e3, week: 7 * 86400e3 };
  const backupDue = (lastAt, every, now) => !lastAt || (now - lastAt) >= (EVERY_MS[every] || EVERY_MS.day) - 60e3;
  /** Keep the newest `keep` items (by .at); returns {keep: [...newest first], drop: [...]}. */
  function rotate(list, keep) { const s = (list || []).slice().sort((a, b) => b.at - a.at); const k = Math.max(1, keep | 0 || 7); return { keep: s.slice(0, k), drop: s.slice(k) }; }

  return { vikunja, trello, wekan, planka, msTodo, ics, remindersCSV, taskpaper, obsidian, detectJSON, toTaskPaper, toHTML, toTodoistCSV, ruleText, backupDue, rotate, EVERY_MS, htmlText, frontmatter, fnv, kit: { IMP, newPlan, projectNamed, task, finish, dateOf, fnv } }; // kit: js/wave13-cal-more.js (Outlook Tasks CSV)
})();
if (typeof module !== "undefined") module.exports = IOX;

/* ======================================================================================================================
   Browser UI: Settings → Data ("More importers", "Export formats", "Automatic backups"), preview → import → undo.
   ====================================================================================================================== */
(function () {
  if (typeof window === "undefined" || typeof ACT === "undefined" || typeof SETTINGS_SECTIONS === "undefined") return;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("io." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.IOXUI = { pending: null, last: null, saved: [], list: [], backups: 0, idb: null, msg: "", folder: null }; // state + test hooks
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  if (typeof Importers !== "undefined") Object.assign(Importers, { vikunja: IOX.vikunja, trello: IOX.trello, wekan: IOX.wekan, planka: IOX.planka, msTodo: IOX.msTodo, ics: IOX.ics, remindersCSV: IOX.remindersCSV, taskpaper: IOX.taskpaper, obsidian: IOX.obsidian, toTaskPaper: IOX.toTaskPaper, toHTML: IOX.toHTML, toTodoistCSV: IOX.toTodoistCSV });
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "io-import": "data", "io-export": "data", "io-backup": "data" });

  /* ---------- saving files ---------- */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, size: data.length, text: typeof data === "string" ? data : null, bytes: typeof data === "string" ? null : data });
    const blob = new Blob([data], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) {
      const arg = typeof data === "string" ? { filename, data, mimeType: type } : new File([blob], filename, { type });
      Promise.resolve(CAP.downloads.save(arg)).then(() => toast(IT("saved", "Saved {name}", { name: filename })), () => toast(IT("notSaved", "The file wasn't saved.")));
      return;
    }
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("saved", "Saved {name}", { name: filename }));
    } catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  W.deliver = deliver; // other parts save files the same way (e.g. js/objects/objects-ui.js: an uploaded file of a Files property)
  // Exports cover every workspace (js/org-extra.js) unless "Only the open workspace" is ticked (per device).
  const wsOnly = () => typeof lpGet === "function" && lpGet("ioExpWsOnly", false) === true && typeof OrgWs !== "undefined" && OrgWs.multi();
  const everyWs = () => (typeof allWorkspacesData === "function" ? allWorkspacesData() : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings });
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  const dataNow = () => { const d = wsOnly() ? { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: visibleAreas() } : spx(everyWs()); return { tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] }; };
  W.dataNow = dataNow; // js/notes/office-export.js (tasks as a spreadsheet) follows the same scope
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";

  /* ---------- importers: reading files ---------- */
  const SRC = { vikunja: "Vikunja", trello: "Trello", mstodo: "Microsoft To Do", wekan: "WeKan", planka: "Planka", reminders: "Apple Reminders", outlook: "Outlook Tasks CSV", taskpaper: "TaskPaper", obsidian: "Obsidian", taskwarrior: "Taskwarrior" };
  async function readFiles(el) {
    const out = []; const fs = [...(el.files || [])]; el.value = "";
    for (const f of fs) {
      const rel = f.webkitRelativePath || f.name;
      if (/\.zip$/i.test(f.name)) {
        if (typeof Zip === "undefined") throw new Error(IT("noZip", "ZIP files can't be read here."));
        const inner = await Zip.textFiles(f, /\.(json|md|markdown|ics|csv|txt|taskpaper)$/i);
        inner.forEach(x => out.push({ name: x.name, path: x.path, text: x.text, zip: f.name }));
      } else out.push({ name: f.name, path: rel, text: await f.text() });
      if (/\.zip$/i.test(f.name)) out.forEach(x => { if (x.zip === f.name && !x.zipSrc) Object.defineProperty(x, "zipSrc", { value: f, enumerable: false }); }); // binary entries (Vikunja attachments)
    }
    return out;
  }
  function vaultOf(files) {
    const first = files.map(f => String(f.path || "").split("/")[0]);
    const common = files.length && files.every(f => String(f.path).includes("/")) && first.every(x => x === first[0]) ? first[0] : null;
    const vault = common || (files[0] && files[0].zip ? files[0].zip.replace(/\.zip$/i, "") : "Vault");
    return { vault, files: files.map(f => Object.assign({}, f, { path: common ? f.path.slice(common.length + 1) : f.path })) };
  }
  /** Any importer's plan for the files; a file an importer chokes on is an error in the preview, never an uncaught
      exception (red team R11-06). */
  function parseKind(kind, files, opts) {
    try { return parseKindNow(kind, files, opts); } catch (e) { console.error(e); return { error: IT("parseFail", "This file could not be read: {msg}", { msg: String((e && e.message) || e).slice(0, 200) }) }; }
  }
  function parseKindNow(kind, files, opts) {
    const now = new Date(); const o = Object.assign({ now }, opts || {});
    if (!files.length) return { error: IT("noFiles", "No readable files were found.") };
    if (kind === "obsidian") { const v = vaultOf(files); return IOX.obsidian(v.files, Object.assign({ vault: v.vault }, o)); }
    if (kind === "outlook") return IOX.outlookTasksCSV(files[0].text, Object.assign({ fileName: files[0].name, legacy: files[0].legacy }, o)); // js/wave13-cal-more.js
    if (kind === "taskpaper") return IOX.taskpaper(files.map(f => f.text).join("\n"), o);
    if (kind === "reminders") {
      const icsF = files.filter(f => /\.ics$/i.test(f.name) || /BEGIN:VCALENDAR/.test(f.text.slice(0, 200)));
      if (icsF.length) { let plan = null; for (const f of icsF) { const r = IOX.ics(f.text, Object.assign({}, o, { name: f.name.replace(/\.ics$/i, ""), plan: plan || undefined })); if (r.error) { if (icsF.length === 1) return r; continue; } plan = r; } return plan ? finishPlan(plan) : { error: IT("noTodos", "The calendar files have no reminders.") }; }
      return IOX.remindersCSV(files[0].text, Object.assign({ name: files[0].name.replace(/\.csv$/i, "") }, o));
    }
    if (kind === "vikunja") { const r = files.some(f => f.zip) ? IOX.vikunja(files, o) : IOX.vikunja(files[0].text, o); return r; }
    const twText = files.map(f => f.text).join("\n"); // Taskwarrior: a JSON array or one task per line (js/taskwarrior/taskwarrior.js)
    if (kind === "taskwarrior" || TWA.isTw(TWA.readExport(twText))) return TWA.toPlan(twText, { t: (k, fb, v) => IT("tw." + k, fb, v) });
    const f = files.find(x => /\.json$/i.test(x.name)) || files[0];
    let d; try { d = JSON.parse(f.text.replace(/^﻿/, "")); } catch (e) { return { error: IT("badJson", "The file is not valid JSON.") }; }
    const det = IOX.detectJSON(d); const use = det && det !== kind && ["trello", "wekan", "planka", "mstodo", "vikunja"].includes(det) ? det : kind;
    const fn = { trello: IOX.trello, wekan: IOX.wekan, planka: IOX.planka, mstodo: IOX.msTodo, vikunja: IOX.vikunja }[use];
    const r = fn(d, o);
    if (!r.error && use !== kind) { r.warnings.unshift(IT("detected", "This file is a {src} export, so it was read as one.", { src: SRC[use] })); r.src = SRC[use]; }
    return r;
  }
  function finishPlan(p) { // ics() with a shared plan leaves counting to us
    const c = p.counts; c.tasks = p.tasks.length; c.projects = p.projects.length; c.areas = 0; c.sections = 0; c.steps = 0; c.done = p.tasks.filter(t => t.status === "done").length; c.subtasks = p.tasks.filter(t => t.parentKey).length;
    p.tasks.forEach(t => { t.tags = [...new Set((t.tags || []).map(x => String(x).trim().toLowerCase()).filter(Boolean))]; t.contexts = t.contexts || []; if (t.links && !t.links.length) delete t.links; });
    delete p._n; return p;
  }

  /* ---------- importers: matching, apply, undo ---------- */
  /* Re-import matching by external id (red team R11-03 and the Taskwarrior round-2 re-audit):
     - only tasks of the open workspace (Store.visible) that this device may edit are matched ("here"), trashed ones
       included, so a re-import never rewrites a task in another workspace or a shared space, whatever ids the file holds;
     - a file record whose id matches a live task elsewhere (another workspace, a space, a space open read-only) is
       skipped, never imported as a copy and never applied: the preview counts it and names the workspace;
     - a matched task the user trashed in Trellis stays trashed (skipped, counted in the preview), and a re-imported
       "deleted" record matches its trashed task instead of making another copy. */
  const keyOf = ext => ext.system + "\u0001" + ext.id;
  const mayEdit = t => { const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; return !(SP && SP.isSpaceRec(t) && !SP.canEdit(t.workspaceId)); };
  const openHere = t => { const O = window.OrgWs; return Store.visible("tasks", t) && (!O || !O.of || O.of(t) === O.active()); }; // (Store.visible alone is true for all inside withView(null))
  function extIndex() {
    const here = new Map(), elsewhere = new Map();
    everyWs().tasks.forEach(t => {
      if (!t || !t.ext || !t.ext.system) return; const k = keyOf(t.ext);
      if (openHere(t) && mayEdit(t)) { const o = here.get(k); if (!o || (o.deletedAt && !t.deletedAt)) here.set(k, t); } // a live copy wins over a trashed one
      else if (!t.deletedAt && !elsewhere.has(k)) elsewhere.set(k, t);
    });
    return { here, elsewhere };
  }
  /** How a plan task matches: {ex, kind} with kind "dup" (a live task here), "trashed" (trashed here) or "elsewhere". */
  function matchFor(pt, idx) {
    if (pt.matchId && S.tasks[pt.matchId] && !S.tasks[pt.matchId].deletedAt && mayEdit(S.tasks[pt.matchId])) return { ex: S.tasks[pt.matchId], kind: "dup" };
    if (!pt.ext || !pt.ext.system) return { ex: null, kind: null };
    const h = idx.here.get(keyOf(pt.ext)); if (h) return { ex: h, kind: h.deletedAt ? "trashed" : "dup" };
    const e = idx.elsewhere.get(keyOf(pt.ext)); if (e) return { ex: e, kind: "elsewhere" };
    return { ex: null, kind: null };
  }
  const wsLabel = t => { const O = window.OrgWs; return O && O.name ? O.name(O.of ? O.of(t) : t.workspaceId || "default") : String(t.workspaceId || ""); };
  const liveProjects = () => Object.values(S.projects).filter(p => !p.deletedAt);
  const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  function projectReuse(plan) { // plan key → existing project (same name and parent)
    const map = {}; const done = new Set(); let guard = 0;
    while (done.size < plan.projects.length && guard++ < 20) plan.projects.forEach(pp => {
      if (done.has(pp.key)) return; if (pp.parentKey && !done.has(pp.parentKey)) return;
      const parentId = pp.parentKey ? (map[pp.parentKey] ? map[pp.parentKey].id : "new") : null;
      map[pp.key] = parentId === "new" ? null : liveProjects().find(x => sameName(x.name, pp.name) && (x.parentId || null) === parentId) || null; done.add(pp.key);
    });
    return map;
  }
  /* Applying a plan (Taskwarrior round-2 bug 11: 5,000 tasks blocked the page for 15–33 s). The steps are a generator that
     yields between slices; each slice runs inside one coalescing Store.batch (a task saved several times in it is one op
     for the CRDT clocks, storage, sync and the journal) with the undo journal quiet: the import is one journal action,
     added at the end, whose undo is undoImport. applyPlan runs every step at once; applyPlanAsync runs slice by slice,
     yielding to the page in between, with progress and cancel (a cancelled import is undone: nothing half-applied stays).
     Every write still goes through Store.put, so the interceptors (roleGuard in a space, before-hooks) see each record. */
  /* Red team R12-01: the workspace an import goes to is the one open when it starts (rec.ws). Every record it creates is
     filed there (the interceptor below, between js/org-extra.js's stamp and js/spaces/spaces.js's roleGuard, so a space's role
     still decides), the open workspace can't change while it applies (OrgWs.hold), and its journal action lives in that
     workspace's journal. R12-02: rec.wrote keeps each record as the import last wrote it (the slices' change sets), so an
     undo puts back only what is still as the import left it. */
  const DEFWS = () => "default"; // OrgX.DEFAULT_WS (js/org-extra.js)
  const openWs = () => { try { return String((window.OrgWs && OrgWs.active && OrgWs.active()) || DEFWS()); } catch (e) { return DEFWS(); } };
  const wsOfRec = r => { try { return String(window.OrgWs && OrgWs.of ? OrgWs.of(r) : (r && r.workspaceId) || DEFWS()); } catch (e) { return DEFWS(); } };
  let homing = null, slicing = null; // homing: the running import's workspace; slicing: the record of the slice being applied
  const NOT_LOCAL = ["remote", "sync", "load", "migrate", "restore", "sandbox"];
  {
    Store.intercept((op, origins) => {
      const r = op.rec; if (!homing || op.kind !== "put" || (op.coll !== "tasks" && op.coll !== "projects") || !r || typeof r !== "object" || r.id == null) return;
      if (origins.some(o => NOT_LOCAL.includes(o))) return;
      if (Store.committed && Store.committed(op.coll, r.id) !== undefined) return; // a record that exists keeps its workspace
      if (homing === DEFWS()) delete r.workspaceId; else r.workspaceId = homing;
    }, Store.PRIO.INTERCEPT + 0.5);
    Store.on("change", cs => {
      const rec = slicing; if (!rec) return;
      for (const op of cs.ops) if ((op.coll === "tasks" || op.coll === "projects") && op.id != null && op.kind === "put" && op.rec) rec.wrote.set(op.coll + "\u0000" + op.id, JSON.stringify(op.rec));
    }, Store.PRIO.OBSERVE);
  }
  /** One slice of an import: one coalescing batch, journal quiet, its records filed in rec.ws and remembered as written. */
  function slice(rec, fn) {
    const prevH = homing, prevS = slicing; homing = rec.ws; slicing = rec;
    try { return quiet(() => Store.batch(fn, { coalesce: true })); } finally { homing = prevH; slicing = prevS; }
  }
  function applyPlan(plan, opts = {}) {
    const rec = newRec(opts); const it = applyGen(plan, opts, rec, () => 1);
    slice(rec, () => { while (!it.next().done); });
    journal(rec, opts);
    return rec;
  }
  const BIG = 2000; // tasks: an import this large moves a localStorage library to IndexedDB first
  const newRec = opts => ({ tasks: [], projects: [], areas: [], sections: [], updated: [], skipped: 0, trashed: 0, elsewhere: 0, src: opts.src || "", ws: opts.ws != null ? String(opts.ws) : openWs(), wrote: new Map(), jDone: { tasks: 0, projects: 0, updated: 0 } });
  const twj = () => { try { return TWJ && TWJ.quiet ? TWJ : null; } catch (e) { return null; } }; // js/taskwarrior/undo.js (loads later)
  const quiet = fn => { const j = twj(); return j ? j.quiet(fn) : fn(); };
  const IGN = new Set(["updatedAt", "modifiedBy", "activity", "_clk", "firedKeys", "calEvents"]); // bookkeeping, not an edit
  const J = v => (v === undefined ? "null" : JSON.stringify(v));
  const wroteOf = (rec, coll, id) => { const j = rec.wrote.get(coll + "\u0000" + id); if (j === undefined) return null; try { return JSON.parse(j); } catch (e) { return null; } };
  /** The record as the import wrote it, compared with now: true when nothing but bookkeeping changed since. */
  const sameAsWritten = (a, b) => { if (!a || !b) return false; const ks = new Set(Object.keys(a).concat(Object.keys(b))); for (const k of ks) if (!IGN.has(k) && J(a[k]) !== J(b[k])) return false; return true; };
  /** Journal steps for what the import did since the last call (a slice): adds, and each update's fields before → after. */
  function journalOps(rec) {
    const d = rec.jDone; const out = [];
    rec.projects.slice(d.projects).forEach(id => out.push({ coll: "projects", id, kind: "add", title: (Store.get("projects", id) || {}).name || "" }));
    rec.tasks.slice(d.tasks).forEach(id => out.push({ coll: "tasks", id, kind: "add", title: (Store.get("tasks", id) || {}).title || "" }));
    rec.updated.slice(d.updated).forEach(old => {
      const now = wroteOf(rec, "tasks", old.id) || Store.get("tasks", old.id) || {}; const fields = {};
      new Set(Object.keys(old).concat(Object.keys(now))).forEach(k => { if (!IGN.has(k) && J(old[k]) !== J(now[k])) fields[k] = [old[k] === undefined ? null : JSON.parse(J(old[k])), now[k] === undefined ? null : JSON.parse(J(now[k]))]; });
      out.push({ coll: "tasks", id: old.id, kind: "mod", fields, title: now.title || old.title || "" });
    });
    rec.jDone = { tasks: rec.tasks.length, projects: rec.projects.length, updated: rec.updated.length };
    return out;
  }
  const jLabel = rec => IT("jLabel", "Imported {count, plural, one {# task} other {# tasks}} from {src}", { count: rec.tasks.length + rec.updated.length, src: rec.src || "" });
  /** One undo-journal action for the whole import (Ctrl+Z, Undo history), in the import's workspace's journal; this
      session (until the next sync: expire) its undo is undoImport, after that the checked generic steps. */
  function journal(rec, opts) {
    const j = twj(); if (!j || opts.journal === false) return;
    if (rec.journalId) {
      if (!rec.tasks.length && !rec.updated.length && !rec.projects.length) { j.forget(rec.journalId, rec.ws); rec.journalId = null; return; } // nothing was written
      j.append(rec.journalId, journalOps(rec), rec.ws); j.finish(rec.journalId, { label: jLabel(rec) }, rec.ws); expire(rec); return;
    }
    if (!rec.tasks.length && !rec.updated.length && !rec.projects.length) return;
    rec.journalId = j.action({ label: jLabel(rec), ops: journalOps(rec), undo: () => undoAny(rec), ws: rec.ws });
    expire(rec);
  }
  /* The session's own undo (undoImport) expires at the next sync (one starting here, or records arriving from elsewhere):
     after that Ctrl+Z, the toast and "Undo import" use the journal's checked generic steps (added tasks to the Trash,
     a field changed since left as it is). */
  const expiring = new Set();
  function expire(rec) { if (!rec.journalId) return; expiring.add(rec); }
  const expireAll = () => { if (!expiring.size) return; const j = twj(); expiring.forEach(rec => { rec.expired = true; if (j) j.detach(rec.journalId); }); expiring.clear(); };
  Store.on("change", cs => { if (expiring.size && (cs.origins || [cs.origin]).some(o => o === "remote" || o === "sync")) expireAll(); }, Store.PRIO.OBSERVE);
  SYNC_HOOKS.start.push(() => expireAll()); // js/sync/sync.js (loads first)
  W.expireImports = expireAll; // (tests)
  /* R12-04: an import that runs over several slices writes its journal action (empty) and a marker before the first
     slice, and adds each slice's steps as it goes; a page closed mid-import leaves both, and the next start offers to
     undo what was applied (checked generic steps) or keep it. */
  const RUN_KEY = "ioImportRunning";
  const meta = () => (TrellisStorage.meta || null);
  const TAB = (() => { try { let t = sessionStorage.getItem("trellis-io-tab"); if (!t) { t = Math.random().toString(36).slice(2, 10); sessionStorage.setItem("trellis-io-tab", t); } return t; } catch (e) { return ""; } })(); // survives a reload of this tab
  function markRunning(rec, opts) { rec.beat = Date.now(); const m = meta(); if (m) try { m.set(RUN_KEY, { tab: TAB, ws: rec.ws, journalId: rec.journalId || null, batch: opts.batch || null, src: rec.src || "", at: Date.now() }); } catch (e) { /* no storage */ } }
  function clearRunning() { const m = meta(); if (m) try { m.set(RUN_KEY, null); } catch (e) { /* no storage */ } }
  /** Yield to the page: a macrotask that fake timers and background-tab timer throttling don't hold back. */
  const yieldNow = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });
  /**
   * Apply a plan slice by slice, each slice sized to about o.budgetMs of main-thread time (listeners included).
   * o.onProgress({done, total}) after each slice; o.signal.aborted stops it: what was applied is undone and the result
   * has cancelled: true. Resolves with the import record.
   * @param {any} plan @param {any} [opts]
   * @param {{onProgress?: (p: {done: number, total: number}) => void, signal?: {aborted: boolean}, budgetMs?: number}} [o]
   */
  async function applyPlanAsync(plan, opts = {}, o = {}) {
    const rec = newRec(opts); const budget = o.budgetMs || W.budgetMs || 40; let size = 40, left = 0, done = 0; W.slices = [];
    // a large import into a library still kept as one localStorage blob: move it to IndexedDB first, while it is small
    // (the blob is rewritten whole after each write, and outgrowing it later copies the whole library in one task)
    const st = TrellisStorage.current;
    if (plan.tasks.length >= BIG && st && st.where && st.where() === "localStorage" && st._moveToIdb) { try { await st._moveToIdb(); } catch (e) { /* stays in the blob */ } }
    const total = plan.tasks.length * 2 + 1;
    const it = applyGen(plan, opts, rec, () => --left, n => { done += n; });
    W.applying = { rec, done: 0, total, ws: rec.ws }; const release = holdRender(); // (redrawing the growing library between slices doubled the time)
    const unhold = window.OrgWs && OrgWs.hold ? OrgWs.hold(IT("busyWs", "An import is still running. Wait until it finishes, or cancel it, before switching workspace.")) : () => {};
    const j = opts.journal === false ? null : twj();
    if (j) rec.journalId = j.action({ label: IT("rTitleRun", "Importing from {src}", { src: rec.src || "" }), ops: [], undo: () => undoAny(rec), ws: rec.ws, unfinished: true }); // R12-04: before the first slice
    markRunning(rec, opts);
    try {
      for (;;) {
        if (o.signal && o.signal.aborted) { await undoImportAsync(rec, o.budgetMs); rec.cancelled = true; return rec; }
        const t0 = performance.now(); let fin = false; left = size;
        slice(rec, () => { fin = !!it.next().done; });
        if (j && rec.journalId) j.append(rec.journalId, journalOps(rec), rec.ws);
        if (Date.now() - (rec.beat || 0) > 2000) markRunning(rec, opts); // (a heartbeat: another tab starting meanwhile leaves it alone)
        const dt = performance.now() - t0; W.slices.push([Math.round(t0), Math.round(dt)]); // the next slice is sized from this one's time
        size = Math.max(5, Math.min(2000, Math.round(size * Math.min(2, Math.max(0.25, budget / Math.max(1, dt))))));
        W.applying.done = Math.min(done, total);
        if (o.onProgress) try { o.onProgress({ done: Math.min(done, total), total }); } catch (e) { /* the dialog is gone */ }
        if (fin) break;
        await yieldNow();
      }
    } catch (e) { try { await undoImportAsync(rec, o.budgetMs); } catch (x) { /* report the first error */ } throw e; } // a failed import is rolled back too
    finally { W.applying = null; release(); unhold(); clearRunning(); }
    journal(rec, opts);
    return rec;
  }
  /** The apply steps. more(): > 0 while the slice has room (≤ 0: yield). tick(n): n units done (projects 1, each task 1,
   * then each task's links 1). */
  function* applyGen(plan, opts, rec, more, tick = n => {}) {
    const reuse = projectReuse(plan); const pId = {}, sId = {}, tId = {};
    const idx = extIndex(); const done = new Set(); let guard = 0;
    while (done.size < plan.projects.length && guard++ < 20) plan.projects.forEach(pp => {
      if (done.has(pp.key) || (pp.parentKey && !done.has(pp.parentKey))) return; done.add(pp.key);
      let p = reuse[pp.key];
      if (!p) {
        const fields = { name: pp.name, notes: pp.notes || "", status: ["active", "someday", "waiting", "archived"].includes(pp.status) ? pp.status : "active", parentId: pp.parentKey ? pId[pp.parentKey] || null : null };
        ["due", "start", "flow", "color", "favorite"].forEach(k => { if (pp[k]) fields[k] = pp[k]; });
        p = createProject(fields); rec.projects.push(p.id);
      }
      pId[pp.key] = p.id;
      (pp.sections || []).forEach(s => {
        let ex = (p.sections || []).find(x => sameName(x.title || x.name, s.title));
        if (!ex) { ex = { id: newId(), title: s.title, flow: "parallel" }; p.sections = (p.sections || []).concat(ex); if (!rec.projects.includes(p.id)) rec.sections.push({ pid: p.id, sid: ex.id }); saveProject(p); }
        sId[s.key] = ex.id;
      });
    });
    tick(1); if (more() <= 0) yield;
    const one = pt => {
      const m = matchFor(pt, idx); const ex = m.ex;
      if (m.kind === "elsewhere") { rec.skipped++; rec.elsewhere++; return; } // never touched, never copied
      if (m.kind === "trashed") { rec.skipped++; rec.trashed++; return; } // trashed in Trellis (or deleted in the file): stays trashed
      const f = JSON.parse(JSON.stringify(pt)); ["key", "projectKey", "sectionKey", "areaKey", "parentKey", "matchId"].forEach(k => delete f[k]);
      f.steps = (pt.steps || []).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      f.reminders = (pt.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
      f.contexts = [...new Set((pt.contexts || []).map(ensureContext))]; f.tags = [...new Set((pt.tags || []).map(ensureTag))];
      if (f.assignee) f.assignee = ensurePerson(f.assignee);
      ["createdAt", "completedAt"].forEach(k => { if (f[k] == null) delete f[k]; });
      const isDone = f.status === "done" || f.status === "archived";
      if (isDone && !f.completedAt) f.completedAt = Date.now();
      if (ex) {
        tId[pt.key] = ex.id;
        if (!opts.update) { rec.skipped++; return; }
        rec.updated.push(JSON.parse(JSON.stringify(ex)));
        const wasDone = ex.status === "done" || ex.status === "archived";
        delete f.createdAt; if (!isDone) f.completedAt = null; if (!(pt.steps || []).length) delete f.steps;
        Object.assign(ex, f); if (wasDone !== isDone) placeInBuckets(ex, isDone ? "done" : "reopen"); saveTask(ex);
        return;
      }
      f.projectId = pId[pt.projectKey] || null; f.sectionId = sId[pt.sectionKey] || null; f.areaId = null;
      if (!f.status) f.status = f.projectId ? "next" : "inbox";
      f.importBatch = opts.batch || null;
      const t = createTask(f); tId[pt.key] = t.id; rec.tasks.push(t.id); made.add(t.id);
    };
    const made = new Set(); // rec.tasks as a set (a scan per subtask was quadratic)
    // importer-specific links (Taskwarrior depends, properties: js/taskwarrior/taskwarrior.js). When the importer lists its keys
    // (af.keys) and what each waits for (af.waits: the plan keys of the tasks it links to), a task's links are made in the
    // same slice as the task once those exist, so the task is written once; the others (links forward) at the end.
    const af = plan.afterApply; const keys = af && af.keys ? af.keys() : null;
    const linkKeys = keys ? new Set(keys) : null; const seen = new Set(); const later = [];
    for (const pt of plan.tasks) {
      one(pt); seen.add(pt.key); tick(1);
      if (linkKeys && linkKeys.has(pt.key)) {
        const w = af.waits ? af.waits(pt.key) : null;
        if (w && w.every(k => seen.has(k))) { af(rec, tId, [pt.key]); tick(1); linkKeys.delete(pt.key); } else later.push(pt.key);
      }
      if (more() <= 0) yield;
    }
    for (const pt of plan.tasks) {
      if (!pt.parentKey || !tId[pt.parentKey] || !tId[pt.key] || !made.has(tId[pt.key])) continue;
      const child = S.tasks[tId[pt.key]]; if ((child.relations || []).some(r => r.kind === "parenttask")) continue;
      relateTasks(tId[pt.parentKey], tId[pt.key], "subtask");
    }
    if (af && !keys) af(rec, tId);
    for (const k of later) { af(rec, tId, [k]); tick(1); linkKeys.delete(k); if (more() <= 0) yield; }
    if (linkKeys && linkKeys.size) af(rec, tId, [...linkKeys]); // keys of no task in the plan
    tick(Math.max(0, plan.tasks.length - (keys ? keys.length : 0)));
    // Saved filters (Vikunja filters.json): added unless a filter with the same name exists.
    rec.filters = [];
    (plan.filters || []).forEach(x => { if ((S.settings.filters || []).some(f => sameName(f.name, x.name))) return; const f = { id: newId(), name: x.name, query: x.query }; if (x.favorite) f.favorite = true; S.settings.filters = (S.settings.filters || []).concat([f]); rec.filters.push(f.id); });
    if (rec.filters.length) saveSettings();
    // Attachments (Vikunja export ZIP): copied into the attachment store of the new tasks.
    if ((plan.attachments || []).length && opts.zip && typeof Zip !== "undefined" && typeof uploadFiles === "function") {
      rec.attachments = 0;
      rec.attachP = (async () => {
        let entries = []; try { entries = await Zip.read(opts.zip); } catch (e) { return 0; }
        const byName = new Map(); entries.forEach(en => { const b = en.name.split("/").pop(); if (!byName.has(b)) byName.set(b, en); });
        for (const a of plan.attachments) {
          const t = S.tasks[tId[a.taskKey]]; const en = byName.get(a.fileId); if (!t || !en || !rec.tasks.includes(t.id)) continue;
          const before = (t.attachments || []).length;
          try { await uploadFiles(t, [new File([en.data], a.name, { type: a.type || "application/octet-stream" })]); } catch (e) { continue; }
          if (((S.tasks[t.id] || {}).attachments || []).length > before) rec.attachments++;
        }
        scheduleRender(); return rec.attachments;
      })();
    }
    return rec;
  }
  /** Undo an import (red team R12-02): only what is still as the import left it. A task it added and nobody changed since
   * is removed; one changed since (here, or synced in from elsewhere) goes to the Trash instead (never purged). A task it
   * updated gets back the fields that still hold the import's value; a field changed since is left. A record no longer
   * in the import's workspace is left alone. Its new sections, filters and unused, unchanged projects go. One coalescing
   * batch, journal quiet; the import's own journal action is dropped. rec.kept counts what was left, for the report. */
  function undoImport(rec) {
    if (!rec) return;
    const it = undoGen(rec, () => 1);
    quiet(() => Store.batch(() => { while (!it.next().done); }, { coalesce: true }));
    scheduleRender();
  }
  /** A large import is undone slice by slice (the page stays usable); the promise settles when it is done. After the next
   * sync (rec.expired) the journal's checked generic steps undo it instead. */
  const undoAny = rec => {
    if (!rec) return Promise.resolve();
    if (rec.expired) { const j = twj(); const sk = j && rec.journalId ? j.undoEntry(rec.journalId, rec.ws) : null; rec.kept = { changed: 0, fields: sk ? sk.filter(x => x.field !== "workspace").length : 0, elsewhere: sk ? sk.filter(x => x.field === "workspace").length : 0, generic: true, missing: sk === null }; return Promise.resolve(); }
    return rec.tasks.length + rec.updated.length >= BIG / 4 ? (W.undoing = undoImportAsync(rec).finally(() => { W.undoing = null; })) : Promise.resolve(undoImport(rec));
  };
  /** The same, slice by slice (a cancelled or large import). */
  async function undoImportAsync(rec, budgetMs) {
    if (!rec) return; let left = 0, size = 100; const budget = budgetMs || 40;
    const it = undoGen(rec, () => --left);
    for (;;) {
      const t0 = performance.now(); let fin = false; left = size;
      quiet(() => Store.batch(() => { fin = !!it.next().done; }, { coalesce: true }));
      size = Math.max(10, Math.min(2000, Math.round(size * Math.min(2, Math.max(0.25, budget / Math.max(1, performance.now() - t0))))));
      if (fin) break;
      await yieldNow();
    }
    scheduleRender();
  }
  function* undoGen(rec, more) {
    const j = twj(); if (rec.journalId && j) j.forget(rec.journalId, rec.ws);
    expiring.delete(rec); clearRunning();
    const kept = rec.kept = { changed: 0, fields: 0, elsewhere: 0 };
    const mine = r => !!r && wsOfRec(r) === rec.ws;
    // 1. which added tasks are as the import left them (decided before anything is written: removing one task rewrites
    //    the relations of the others)
    const unchanged = new Set();
    for (const id of rec.tasks) { const cur = Store.get("tasks", id); if (cur && sameAsWritten(wroteOf(rec, "tasks", id), cur)) unchanged.add(id); if (more() <= 0) yield; }
    // 2. updated tasks: the fields that still hold what the import wrote get their old value back
    for (const old of rec.updated) {
      const cur = Store.get("tasks", old.id); const wrote = wroteOf(rec, "tasks", old.id);
      if (!cur) { if (more() <= 0) yield; continue; }
      if (!mine(cur)) { kept.elsewhere++; if (more() <= 0) yield; continue; }
      const c = JSON.parse(JSON.stringify(cur)); let ch = false, left = 0;
      new Set(Object.keys(old).concat(Object.keys(wrote || {}))).forEach(k => {
        if (IGN.has(k) || !wrote) return; const before = old[k], after = wrote[k];
        if (J(before) === J(after)) return; // the import didn't change it
        if (J(c[k]) !== J(after)) { left++; return; } // changed since: left as it is
        if (before === undefined) delete c[k]; else c[k] = JSON.parse(J(before));
        ch = true;
      });
      if (!wrote) left++;
      if (left) kept.fields += left;
      if (ch) saveTask(c);
      if (more() <= 0) yield;
    }
    // 3. added tasks: unchanged ones go, changed ones go to the Trash (another device's or member's edit stays recoverable)
    for (const id of rec.tasks) {
      const cur = Store.get("tasks", id);
      if (cur && !mine(cur)) kept.elsewhere++;
      else if (cur && unchanged.has(id)) purgeTask(id);
      else if (cur) { kept.changed++; if (!cur.deletedAt) { const c = JSON.parse(JSON.stringify(cur)); c.deletedAt = Date.now(); c.focused = false; saveTask(c); } }
      if (more() <= 0) yield;
    }
    const live = Store.records("tasks").filter(t => !t.deletedAt); const usedS = new Set(live.map(t => t.sectionId)), usedP = new Set(live.map(t => t.projectId));
    rec.sections.forEach(({ pid, sid }) => { const p = Store.get("projects", pid); if (p && mine(p) && !usedS.has(sid)) { const c = JSON.parse(JSON.stringify(p)); c.sections = (c.sections || []).filter(s => s.id !== sid); saveProject(c); } });
    if ((rec.filters || []).length) { S.settings.filters = (S.settings.filters || []).filter(f => !rec.filters.includes(f.id)); saveSettings(); }
    rec.projects.slice().reverse().forEach(id => {
      const p = Store.get("projects", id); if (!p) return;
      if (!mine(p) || usedP.has(id)) { kept.elsewhere += mine(p) ? 0 : 1; return; }
      const w = wroteOf(rec, "projects", id);
      if (w && !sameAsWritten(w, p)) { kept.changed++; return; } // renamed or edited since: kept
      if (S.projects[id] === p) delete S.projects[id]; persistProject(p, true);
    });
  }
  /** The undo report: "Import undone" and what was kept. */
  function undoneMsg(rec) {
    const k = (rec && rec.kept) || {}; const parts = [];
    if (k.missing) return IT("undoGone", "This import is no longer in the undo history, so it can't be undone.");
    if (k.changed) parts.push(IT("keptChanged", "{n} changed since, moved to the Trash or kept", { n: k.changed }));
    if (k.fields) parts.push(IT("keptFields", "{n} fields changed since, left as they are", { n: k.fields }));
    if (k.elsewhere) parts.push(IT("keptElsewhere", "{n} now in another workspace, left there", { n: k.elsewhere }));
    return IT("undone", "Import undone") + (parts.length ? " · " + parts.join(" · ") : "");
  }
  W.undoneMsg = undoneMsg;
  W.applyPlan = applyPlan; W.applyPlanAsync = applyPlanAsync; W.undoImport = undoImport; W.undoImportAsync = undoImportAsync; W.parseKind = parseKind;
  W.preview = () => preview(); // js/wave5-big.js: sign-in importers (Trello, Microsoft To Do) reuse the preview

  /* ---------- importers: preview modal ---------- */
  function preview() {
    const pd = W.pending; if (!pd) return;
    const plan = pd.plan; const src = plan.src || SRC[pd.kind];
    if (plan.error) { openModal(`<h2>${esc(IT("cantTitle", "Can't import from {src}", { src }))}</h2><p class="sub">${esc(pd.name)}</p><p class="io-err" role="alert">${esc(plan.error)}</p><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p>${pd.kind === "obsidian" ? obsOpts(pd) : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return; }
    const idx = extIndex(); const kinds = plan.tasks.map(t => matchFor(t, idx));
    const dupes = kinds.filter(m => m.kind === "dup").length, trashed = kinds.filter(m => m.kind === "trashed").length;
    const away = kinds.filter(m => m.kind === "elsewhere"); const fresh = plan.tasks.length - dupes - trashed - away.length;
    const awayNames = [...new Set(away.map(m => wsLabel(m.ex)))].slice(0, 5).join(", ");
    const reuse = projectReuse(plan); const reused = Object.values(reuse).filter(Boolean).length;
    const c = plan.counts; const pname = {}; plan.projects.forEach(p => { pname[p.key] = p.name; });
    const chips = [[fresh, IT("kNew", "new tasks")], [dupes, IT("kDup", "already imported")], [trashed, IT("kTrashed", "in the Trash, left there")], [away.length, IT("kElsewhere", "in another workspace, skipped")], [plan.projects.length - reused, IT("kProj", "new projects")], [reused, IT("kProjEx", "existing projects")], [c.sections, IT("kSec", "sections")], [c.subtasks, IT("kSub", "subtasks")], [c.steps, IT("kSteps", "checklist items")], [c.done, IT("kDone", "completed")], [c.skipped, LX("w13c.kSkipped", "rows skipped")]]
      .filter(([n]) => n).map(([n, l]) => `<span class="chip io-kpi"><b>${n}</b> ${esc(l)}</span>`).join("");
    const STAT = typeof STATUS !== "undefined" ? STATUS : {};
    const sample = plan.tasks.slice(0, 8).map(t => `<tr><td>${esc(t.title)}${t.parentKey ? ` <span class="muted">${esc(IT("subtask", "(subtask)"))}</span>` : ""}</td><td>${esc(pname[t.projectKey] || IT("inboxCol", "Inbox"))}</td><td>${esc(STAT[t.status] || t.status)}</td><td>${esc(t.due || t.planned || "")}</td><td>${esc((t.tags || []).concat((t.contexts || []).map(x => "@" + x)).join(", "))}</td></tr>`).join("");
    const n = pd.update ? fresh + dupes : fresh;
    const awayNote = away.length ? `<p class="io-warn" role="note">${esc(IT("elsewhereNote", "Tasks already imported into another workspace ({names}): {n}. They are skipped here; open that workspace to update them.", { n: away.length, names: awayNames }))}</p>` : "";
    openModal(`<h2>${esc(IT("pvTitle", "Import from {src}", { src }))}</h2><p class="sub">${esc(pd.name)} · ${esc(IT("pvSub", "Check the preview. Nothing is added until you confirm, and you can undo the import afterwards."))}</p>
      ${pd.kind === "obsidian" ? obsOpts(pd) : ""}
      <div class="io-kpis">${chips || `<span class="chip">${esc(IT("kNone", "Nothing to import"))}</span>`}</div>${awayNote}
      ${plan.mapping && plan.mapping.length ? `<h3 class="io-h">${esc(IT("mapTitle", "How fields map"))}</h3><div class="io-scroll"><table class="io-table io-map"><thead><tr><th>${esc(src)}</th><th>Trellis</th></tr></thead><tbody>${plan.mapping.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${plan.warnings.length ? `<ul class="io-warn">${plan.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join("")}${plan.warnings.length > 8 ? `<li>${esc(IT("more", "{n} more", { n: plan.warnings.length - 8 }))}</li>` : ""}</ul>` : ""}
      ${sample ? `<h3 class="io-h">${esc(IT("sample", "First tasks"))}</h3><div class="io-scroll"><table class="io-table"><thead><tr><th>${esc(IT("cTitle", "Title"))}</th><th>${esc(IT("cProject", "Project"))}</th><th>${esc(IT("cStatus", "Status"))}</th><th>${esc(IT("cDate", "Date"))}</th><th>${esc(IT("cTags", "Tags"))}</th></tr></thead><tbody>${sample}</tbody></table></div>${plan.tasks.length > 8 ? `<p class="muted io-small">${esc(IT("andMore", "and {n} more", { n: plan.tasks.length - 8 }))}</p>` : ""}` : ""}
      ${dupes ? `<div class="io-field">${esc(IT("dupLabel", "Tasks imported before"))}<span class="seg">${[["skip", IT("dupSkip", "Skip them")], ["update", IT("dupUpdate", "Update them from the file")]].map(([v, l]) => `<button type="button" class="${(pd.update ? "update" : "skip") === v ? "on" : ""}" data-act="io-dupes" data-v="${v}">${esc(l)}</button>`).join("")}</span><div class="sub">${esc(IT("dupSub", "Trellis remembers where each imported task came from, so importing the same file again doesn't add copies."))}</div></div>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="io-apply" ${n ? "" : "disabled"}>${esc(pd.update && dupes ? IT("goUpd", "Import {n} new, update {m}", { n: fresh, m: dupes }) : IT("go", "Import {count, plural, one {# task} other {# tasks}}", { count: fresh }))}</button></div>`);
  }
  function obsOpts(pd) {
    const o = pd.opts || {};
    return `<div class="io-grid"><label class="io-field">${esc(IT("obsGroup", "Put tasks in"))}<select class="ctl" data-act-change="io-obs-opt" data-k="group">${[["note", IT("obsNote", "A project per note")], ["folder", IT("obsFolder", "A project per folder")], ["inbox", IT("obsInbox", "The Inbox")]].map(([v, l]) => `<option value="${v}" ${(o.group || "note") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="io-field">${esc(IT("obsReq", "Only checkboxes tagged"))}<input class="ctl" data-act-change="io-obs-opt" data-k="requiredTag" value="${esc(o.requiredTag || "")}" placeholder="#task"><span class="sub">${esc(IT("obsReqSub", "Leave empty to import every checkbox. Case-sensitive; #task also matches #task/work."))}</span></label></div>`;
  }
  const KINDS = Object.keys(SRC);
  async function onFile(el) {
    const kind = el.dataset.kind; let files;
    try { files = kind === "outlook" ? await W13C.call("readOutlook", el) : await readFiles(el); } catch (e) { W.pending = { kind, name: "", files: [], plan: { error: String((e && e.message) || e) } }; return preview(); }
    if (!files.length) return;
    const name = files[0].zip || (files.length > 1 ? IT("nFiles", "{n} files", { n: files.length }) : files[0].name);
    W.pending = { kind, name, files, opts: {}, update: kind === "taskwarrior" }; // Taskwarrior: re-import updates by uuid
    W.pending.plan = parseKind(kind, files, W.pending.opts);
    preview();
  }
  ACT["io-file"] = el => onFile(el);
  KINDS.forEach(k => { ACT["io-import-" + k] = el => { el.dataset.kind = k; return onFile(el); }; });
  ACT["io-obs-opt"] = el => { const pd = W.pending; if (!pd) return; pd.opts[el.dataset.k] = el.value.trim(); pd.plan = parseKind(pd.kind, pd.files, pd.opts); preview(); };
  ACT["io-dupes"] = el => { if (!W.pending) return; W.pending.update = el.dataset.v === "update"; preview(); };
  /* Confirm: the plan is applied slice by slice (applyPlanAsync) while the dialog shows progress and a Cancel button; a
     cancelled import is undone before the dialog says so. W.lastRun: the running import's promise (tests). */
  ACT["io-apply"] = () => {
    const pd = W.pending; if (!pd || pd.plan.error || W.abort) return; W.pending = null;
    if (typeof recoverySnapshot === "function") recoverySnapshot("Before import");
    const src = pd.plan.src || SRC[pd.kind]; const signal = { aborted: false }; W.abort = signal;
    const total = pd.plan.tasks.length;
    // R12-01: the progress dialog can't be dismissed (data-modal-lock: Escape, Ctrl+G, a click outside); if something
    // else closes it, a progress chip with Cancel stays on screen until the import ends
    openModal(`<h2 data-modal-lock="io">${esc(IT("rTitleRun", "Importing from {src}", { src }))}</h2><p class="sub" id="io-prog-t" role="status" aria-live="polite">${esc(IT("progress", "{done} of {total} tasks", { done: 0, total }))}</p><progress id="io-prog" class="io-prog" max="1000" value="0" aria-labelledby="io-prog-t"></progress>
      <div class="row-btns"><button type="button" class="btn" data-act="io-cancel">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const onProgress = ({ done, total: units }) => {
      const n = Math.min(total, Math.round((done / units) * total));
      const bar = document.getElementById("io-prog"), txt = document.getElementById("io-prog-t");
      if (!bar || !txt) { chip(signal.aborted ? IT("cancelling", "Cancelling: removing what was imported…") : IT("chip", "Importing from {src}: {done} of {total} tasks", { src, done: n, total }), signal.aborted); return; }
      if (signal.aborted) return;
      bar.value = Math.round((done / units) * 1000); txt.textContent = IT("progress", "{done} of {total} tasks", { done: n, total });
    };
    const fail = e => { console.error(e); openModal(`<h2>${esc(IT("cantTitle", "Can't import from {src}", { src }))}</h2><p class="io-err" role="alert">${esc(String((e && e.message) || e).slice(0, 200))}</p><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); };
    const run = applyPlanAsync(pd.plan, { update: pd.update, src, batch: newId(), zip: ((pd.files || []).find(f => f.zipSrc) || {}).zipSrc || null }, { onProgress, signal }).then(rec => {
      if (rec.cancelled) { openModal(`<h2>${esc(IT("cancelledT", "Import cancelled"))}</h2><p class="sub">${esc(IT("nothing", "Nothing was imported."))}</p><div class="row-btns"><button type="button" class="btn primary" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); refresh(); scheduleRender(); return rec; }
      W.last = rec; finished(rec, src); return rec;
    }, e => { fail(e); return null; }).finally(() => { if (W.abort === signal) W.abort = null; chip(null); });
    W.lastRun = run; return run;
  };
  /** The progress chip (an import whose dialog was closed): text, or null to remove it. */
  function chip(text, busy) {
    let el = document.getElementById("io-chip");
    if (text == null) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "io-chip"; el.className = "io-chip"; el.setAttribute("role", "status"); el.innerHTML = `<span class="io-chip-t"></span><button type="button" class="btn sm" data-act="io-cancel">${esc(IT("cancel", "Cancel"))}</button>`; document.body.appendChild(el); }
    el.querySelector(".io-chip-t").textContent = text; /** @type {HTMLButtonElement} */ (el.querySelector("button")).disabled = !!busy;
  }
  ACT["io-cancel"] = () => {
    if (!W.abort) return; W.abort.aborted = true;
    const txt = document.getElementById("io-prog-t"); if (txt) txt.textContent = IT("cancelling", "Cancelling: removing what was imported…");
    document.querySelectorAll('[data-act="io-cancel"]').forEach(b => { /** @type {HTMLButtonElement} */ (b).disabled = true; });
    if (document.getElementById("io-chip")) chip(IT("cancelling", "Cancelling: removing what was imported…"), true);
  };
  function finished(rec, src) {
    const parts = [IT("rNew", "{count, plural, one {# task} other {# tasks}} added", { count: rec.tasks.length })];
    if (rec.updated.length) parts.push(IT("rUpd", "{n} updated", { n: rec.updated.length })); if (rec.skipped) parts.push(IT("rSkip", "{n} already there", { n: rec.skipped }));
    if (rec.projects.length) parts.push(IT("rProj", "{count, plural, one {# project} other {# projects}} created", { count: rec.projects.length }));
    const msg = IT("rTitle", "Imported from {src}", { src }) + ": " + parts.join(", ");
    toast(msg, () => { undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); if (W.last === rec) W.last = null; });
    openModal(`<h2>${esc(IT("rTitle", "Imported from {src}", { src }))}</h2><p class="sub">${esc(parts.join(", "))}.</p><p class="sub">${esc(IT("rCheck", "Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="io-undo">${ic("history")}${esc(IT("undo", "Undo import"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("done", "Done"))}</button></div>`);
    refresh(); scheduleRender();
  }
  ACT["io-undo"] = () => { const rec = W.last; if (!rec) return; W.last = null; closeModal(); return undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); };
  /* R12-04: an import the page closed in the middle of. Its journal action and marker were written before the first
     slice; at the next start the person chooses: undo what was applied (the journal's checked generic steps: added tasks
     to the Trash, a field changed since left) or keep it. With no journal action left, the tasks it added are found by
     their import batch. */
  function interrupted() {
    const m = meta(); let r = null; try { r = m ? m.get(RUN_KEY, null) : null; } catch (e) { r = null; }
    if (!r || typeof r !== "object") return null;
    if (W.applying || (r.tab !== TAB && typeof r.at === "number" && Date.now() - r.at < 10000)) return null; // running here, or (a fresh heartbeat) in another tab
    const j = twj(); const e = j && r.journalId ? j.find(r.journalId, r.ws) : null;
    const batchIds = r.batch ? Store.records("tasks").filter(t => t.importBatch === r.batch && !t.deletedAt && wsOfRec(t) === String(r.ws)).map(t => t.id) : [];
    return Object.assign({}, r, { entry: e, n: e ? e.ops.filter(o => o.coll === "tasks").length : batchIds.length, batchIds });
  }
  function offerInterrupted() {
    const r = W.interrupted = interrupted(); if (!r) return;
    const where = window.OrgWs && OrgWs.name ? OrgWs.name(r.ws) : r.ws;
    const html = `<h2>${esc(IT("intTitle", "An import didn't finish"))}</h2><p class="sub">${esc(IT("intSub", "The page closed while importing from {src} into {ws}. {count, plural, one {# task was} other {# tasks were}} already imported.", { src: r.src || "", ws: where, count: r.n }))}</p>
      <p class="sub">${esc(IT("intHow", "Undo it to move what was added to the Trash and put back the fields it changed (a field changed since is left as it is), or keep what was imported."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="io-int-keep">${esc(IT("intKeep", "Keep it"))}</button><button type="button" class="btn primary" data-act="io-int-undo">${ic("history")}${esc(IT("intUndo", "Undo the import"))}</button></div>`;
    if (document.getElementById("modalWrap") && document.getElementById("modalWrap").hidden) openModal(html); else toast(IT("intToast", "An import didn't finish: {count, plural, one {# task was} other {# tasks were}} already imported.", { count: r.n }), () => ACT["io-int-undo"]());
  }
  ACT["io-int-undo"] = () => {
    const r = W.interrupted || interrupted(); W.interrupted = null; if (!r) return closeModal();
    const j = twj(); let sk = null;
    if (r.entry && j) sk = j.undoEntry(r.journalId, r.ws);
    else if (r.batchIds.length) Store.batch(() => r.batchIds.forEach(id => { const t = Store.get("tasks", id); if (t && !t.deletedAt) { const c = JSON.parse(JSON.stringify(t)); c.deletedAt = Date.now(); saveTask(c); } }));
    clearRunning(); closeModal(); scheduleRender(); refresh();
    const left = (sk || []).length;
    toast(IT("undone", "Import undone") + (left ? " · " + IT("keptFields", "{n} fields changed since, left as they are", { n: left }) : ""));
  };
  ACT["io-int-keep"] = () => {
    const r = W.interrupted || interrupted(); W.interrupted = null; const j = twj();
    if (r && r.entry && j) j.finish(r.journalId, { label: IT("jLabelCut", "Imported {count, plural, one {# task} other {# tasks}} from {src} (interrupted)", { count: r.n, src: r.src || "" }) }, r.ws);
    clearRunning(); closeModal(); refresh();
  };
  W.interruptedNow = interrupted; W.offerInterrupted = offerInterrupted; // (tests)
  whenReady(() => setTimeout(() => { try { offerInterrupted(); } catch (e) { console.error(e); } }, 300));

  /* Planka server (desktop / mobile apps, or any build that may reach the server): API key or username + password, not stored. */
  ACT["form:io-planka"] = async f => {
    const base = String(f.url.value || "").trim().replace(/\/+$/, ""); const key = f.key.value.trim(), user = f.user.value.trim(), pass = f.pass.value;
    if (!/^https?:\/\//i.test(base)) { W.msg = IT("plUrl", "Enter your Planka address, starting with https://"); return refresh(); }
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null;
    const fx = P && P.env && P.env().app && P.nativeFetch ? P.nativeFetch : (u, i) => fetch(u, i);
    W.msg = IT("plBusy", "Reading boards from Planka…"); refresh();
    try {
      const headers = { Accept: "application/json" };
      if (key) headers["X-Api-Key"] = key;
      else { const r = await fx(base + "/api/access-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailOrUsername: user, password: pass }) }); if (!r.ok) throw new Error(IT("plAuth", "Planka didn't accept the username or password (HTTP {s}).", { s: r.status })); headers.Authorization = "Bearer " + (await r.json()).item; }
      const pr = await fx(base + "/api/projects", { headers }); if (!pr.ok) throw new Error("HTTP " + pr.status);
      const pj = await pr.json(); const boards = ((pj.included && pj.included.boards) || []);
      const out = [];
      for (const b of boards) { const r = await fx(base + "/api/boards/" + encodeURIComponent(b.id), { headers }); if (!r.ok) continue; const j = await r.json(); j.included = Object.assign({ projects: pj.items || [] }, j.included || {}); out.push(j); }
      if (!out.length) throw new Error(IT("plNone", "No boards found for this account."));
      W.msg = ""; W.pending = { kind: "planka", name: base, files: [], opts: {}, update: false, plan: IOX.planka(out, { now: new Date() }) }; refresh(); preview();
    } catch (e) {
      W.msg = IT("plFail", "Couldn't read from Planka: {msg}. On the claude.ai page other sites can't be reached; use the desktop or mobile app, or import a board JSON file.", { msg: (e && e.message) || String(e) });
      refresh();
    }
  };

  /* ---------- exports ---------- */
  const lpOk = typeof lpGet === "function";
  ACT["io-export-taskpaper"] = () => deliver(`trellis-${today()}.taskpaper`, IOX.toTaskPaper(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false) }), "text/plain");
  ACT["io-export-html"] = () => deliver(`trellis-${today()}.html`, IOX.toHTML(dataNow(), { includeDone: lpOk && lpGet("ioExpDone", false), now: new Date(), title: IT("htmlTitle", "Trellis tasks") }), "text/html");
  ACT["io-exp-done"] = el => { if (lpOk) lpSet("ioExpDone", el.checked || null); };
  ACT["io-exp-ws"] = el => { if (lpOk) lpSet("ioExpWsOnly", el.checked || null); };
  ACT["io-export-todoist"] = () => {
    const d = dataNow(); const used = new Set(); const files = [];
    const add = (name, csv) => { let n = safeName(name), i = 2; while (used.has(n.toLowerCase())) n = `${safeName(name)} ${i++}`; used.add(n.toLowerCase()); files.push({ name: n + ".csv", data: csv }); };
    const inbox = d.tasks.filter(t => !t.projectId && t.status !== "done" && t.status !== "archived"); if (inbox.length) add("Inbox", IOX.toTodoistCSV(null, inbox));
    d.projects.filter(p => p.status !== "archived").forEach(p => { const ts = d.tasks.filter(t => t.projectId === p.id); if (ts.some(t => t.status !== "done" && t.status !== "archived")) add(p.name, IOX.toTodoistCSV(p, ts)); });
    if (!files.length) return toast(IT("expEmpty", "There are no open tasks to export."));
    deliver(`trellis-todoist-${today()}.zip`, Zip.write(files), "application/zip");
  };
  ACT["io-export-template"] = () => {
    const sel = document.querySelector("#viewBody [data-io-tpl]"); const p = sel && S.projects[sel.value];
    if (!p) return toast(IT("tplPick", "Choose a project first."));
    deliver(`${safeName(p.name)}.csv`, IOX.toTodoistCSV(p, Object.values(S.tasks).filter(t => t.projectId === p.id), { template: true }), "text/csv");
  };

  /* ---------- automatic backups (IndexedDB, rotating; optional folder in browsers with the File System Access API) ---------- */
  const BK_DEF = { on: true, every: "day", keep: 7 };
  const bkCfg = () => Object.assign({}, BK_DEF, (lpOk && lpGet("ioBackup", null)) || {});
  const bkSet = patch => { if (lpOk) lpSet("ioBackup", Object.assign(bkCfg(), patch)); };
  let dbP = null, mem = [];
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(res => {
      try {
        const rq = indexedDB.open("trellis-autobackup-v1", 1);
        rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains("snaps")) d.createObjectStore("snaps", { keyPath: "id" }); if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta", { keyPath: "id" }); };
        rq.onsuccess = () => { W.idb = true; res(rq.result); }; rq.onerror = () => { W.idb = false; res(null); }; rq.onblocked = () => { W.idb = false; res(null); };
      } catch (e) { W.idb = false; res(null); }
    });
    return dbP;
  }
  const tx = (d, store, mode, fn) => new Promise((res, rej) => { const t = d.transaction(store, mode); const st = t.objectStore(store); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  async function bkAll() { const d = await db(); if (!d) return mem.slice(); const rows = await tx(d, "snaps", "readonly", s => s.getAll()); return (rows || []).sort((a, b) => b.at - a.at); }
  async function bkPut(r) { const d = await db(); if (!d) { mem = mem.filter(x => x.id !== r.id).concat(r); return; } await tx(d, "snaps", "readwrite", s => s.put(r)); }
  async function bkDel(id) { const d = await db(); if (!d) { mem = mem.filter(x => x.id !== id); return; } await tx(d, "snaps", "readwrite", s => s.delete(id)); }
  async function metaGet(id) { const d = await db(); if (!d) return null; return tx(d, "meta", "readonly", s => s.get(id)); }
  async function metaPut(v) { const d = await db(); if (d) await tx(d, "meta", "readwrite", s => s.put(v)); }
  async function metaDel(id) { const d = await db(); if (d) await tx(d, "meta", "readwrite", s => s.delete(id)); }
  async function loadList() { const rows = await bkAll(); W.list = rows.map(r => ({ id: r.id, at: r.at, label: r.label, counts: r.counts, size: r.size })); return W.list; }
  const payload = () => { const d = spx(everyWs()); return JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }); }; // every workspace
  let busy = null;
  async function runBackup(reason) {
    if (busy) return busy;
    busy = (async () => {
      const c = bkCfg(); const rows = await bkAll();
      const data = payload(); const hash = IOX.fnv(JSON.stringify([S.tasks, S.projects, S.settings.areas || []])); // settings hold volatile bookkeeping (digestFired…)
      if (reason !== "manual" && rows[0] && rows[0].hash === hash) { if (lpOk) lpSet("ioBackupAt", Date.now()); return null; }
      const r = { id: newId(), at: Date.now(), label: reason === "manual" ? "manual" : "auto", hash, size: data.length, data,
        counts: (d => ({ tasks: d.tasks.filter(t => !t.deletedAt).length, projects: d.projects.filter(p => !p.deletedAt).length }))(everyWs()) };
      await bkPut(r);
      const { drop } = IOX.rotate(rows.concat(r), c.keep); for (const x of drop) await bkDel(x.id);
      if (lpOk) lpSet("ioBackupAt", r.at); W.backups++;
      await toFolder(r, c).catch(e => { W.folderMsg = String((e && e.message) || e); });
      await loadList(); refresh();
      return r;
    })();
    try { return await busy; } finally { busy = null; }
  }
  async function checkDue() {
    if (typeof S === "undefined" || !S.ready || window.W5B_SANDBOX) return null; const c = bkCfg(); if (!c.on) return null; // no backups of the sandbox (js/wave5-big.js)
    const last = (lpOk && lpGet("ioBackupAt", 0)) || 0;
    if (!IOX.backupDue(last, c.every, Date.now())) return null;
    return runBackup("auto");
  }
  W.runBackup = runBackup; W.checkDue = checkDue; W.loadList = loadList;
  /* Folder copies: Chromium browsers and the installed PWA can write into a folder the person picks (File System Access API). */
  const fsOK = () => typeof window.showDirectoryPicker === "function";
  async function toFolder(r, c) {
    const h = W.folder || (await metaGet("folder") || {}).handle; if (!h) return; W.folder = h;
    if (h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) !== "granted") { W.folderMsg = IT("fdPerm", "Allow access to the folder again to keep saving copies there."); return; }
    const name = `trellis-autobackup-${stamp(new Date(r.at))}.json`;
    const fh = await h.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(r.data); await w.close();
    const names = []; for await (const [n] of h.entries()) if (/^trellis-autobackup-.*\.json$/.test(n)) names.push(n);
    names.sort().reverse().slice(c.keep).forEach(n => h.removeEntry(n).catch(() => {}));
    W.folderMsg = IT("fdSaved", "Last copy saved to the folder as {name}", { name });
  }
  ACT["io-bk-folder"] = async () => {
    try { const h = await window.showDirectoryPicker({ id: "trellis-backups", mode: "readwrite" }); W.folder = h; await metaPut({ id: "folder", handle: h }); W.folderMsg = ""; await runBackup("manual"); }
    catch (e) { if (!e || e.name !== "AbortError") { W.folderMsg = IT("fdFail", "Couldn't use that folder: {msg}", { msg: (e && e.message) || String(e) }); refresh(); } }
  };
  ACT["io-bk-folder-perm"] = async () => { const h = W.folder || (await metaGet("folder") || {}).handle; if (h && h.requestPermission && (await h.requestPermission({ mode: "readwrite" })) === "granted") { W.folderMsg = ""; await runBackup("manual"); } };
  ACT["io-bk-folder-off"] = async () => { W.folder = null; W.folderMsg = ""; await metaDel("folder"); refresh(); };
  ACT["io-bk-set"] = el => { const k = el.dataset.k; bkSet({ [k]: k === "on" ? el.checked : k === "keep" ? +el.value : el.value }); if (k === "keep") prune().catch(() => {}); refresh(); };
  async function prune() { const { drop } = IOX.rotate(await bkAll(), bkCfg().keep); for (const x of drop) await bkDel(x.id); await loadList(); refresh(); }
  ACT["io-bk-now"] = async () => { await runBackup("manual"); toast(IT("bkMade", "Backup saved on this device")); };
  ACT["io-bk-dl"] = async el => { const r = (await bkAll()).find(x => x.id === el.dataset.v); if (r) deliver(`trellis-backup-${stamp(new Date(r.at))}.json`, r.data, "application/json"); };
  ACT["io-bk-del"] = async el => { await bkDel(el.dataset.v); await loadList(); refresh(); };
  ACT["io-bk-restore"] = el => twoClick(el, IT("bkConfirm", "Confirm: replace current data"), async () => {
    const r = (await bkAll()).find(x => x.id === el.dataset.v); if (!r) return;
    const v = Importers.backup(r.data); if (!v.ok) return toast(v.error);
    if (typeof recoverySnapshot === "function") recoverySnapshot("Before restoring a backup");
    const prev = JSON.parse(JSON.stringify((d => ({ tasks: d.tasks, projects: d.projects, settings: d.settings }))(everyWs())));
    replaceAll(v.data);
    toast(IT("bkRestored", "Restored the backup from {when}", { when: new Date(r.at).toLocaleString() }), () => replaceAll(prev));
    refresh();
  });
  function replaceAll(d) { return Store.withOrigin("restore", () => replaceAllNow(d)); } // js/core/store.js origin
  function replaceAllNow(d) {
    const byId = l => { const o = {}; (l || []).forEach(x => { o[x.id] = x; }); return o; };
    const keep = typeof keepOtherWorkspaces === "function" ? keepOtherWorkspaces : (n, x) => x; const recs = typeof ownRecords === "function" ? ownRecords : c => Object.values(c);
    const tasks = keep("tasks", byId(d.tasks)), projects = keep("projects", byId(d.projects));
    recs(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace: a full backup replaces them all
    recs(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    const settings = keep("settings", Object.assign(defaultSettings(), d.settings || S.settings)); if (Array.isArray(d.areas)) settings.areas = d.areas;
    Store.replaceAll({ tasks, projects, settings });
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    if (typeof migrateIfNeeded === "function") migrateIfNeeded();
    persistSettings(); try { headKey = null; } catch (e) {} if (S.sel) S.sel.clear(); scheduleRender();
  }
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => { checkDue().catch(() => {}); });
  setInterval(() => { checkDue().catch(() => {}); }, 10 * 60e3);
  (function boot(n) { if (typeof S !== "undefined" && S.ready) { loadList().then(() => { refresh(); return checkDue(); }).catch(() => {}); metaGet("folder").then(m => { if (m && m.handle) { W.folder = m.handle; refresh(); } }).catch(() => {}); } else if (n < 120) setTimeout(() => boot(n + 1), 250); })(0);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkDue().catch(() => {}); });

  /* ---------- Settings sections ---------- */
  const fileBtn = (kind, label, accept, extra = "") => `<label class="btn sm io-file">${ic("note")}${esc(label)}<input type="file" hidden accept="${accept}" data-act-change="io-import-${kind}" ${extra}></label>`;
  SETTINGS_SECTIONS.push({ id: "io-import", title: () => IT("impTitle", "More importers"), html: () => `<p class="muted io-small">${esc(IT("impSub", "Every import shows a preview with counts, the field mapping and warnings first. Importing the same file again skips (or updates) tasks it brought in before, and you can undo each import."))}</p>
    <div class="io-imps">
      <div class="io-imp"><b>Vikunja</b><span class="muted">${esc(IT("vkHelp", "The ZIP from Settings → Data export (or its data.json). Projects, buckets, labels, repeats, reminders and subtasks come across."))}</span><span class="hstack">${fileBtn("vikunja", IT("vkBtn", "Vikunja export (ZIP or JSON)"), ".zip,.json,application/zip,application/json")}</span></div>
      <div class="io-imp"><b>Trello</b><span class="muted">${esc(IT("trHelp", "Board menu → Print, export and share → Export as JSON. Lists become sections, checklists stay checklists."))}</span><span class="hstack">${fileBtn("trello", IT("trBtn", "Trello board (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Microsoft To Do</b><span class="muted">${esc(IT("msHelp", "A JSON export of your lists with their tasks (Microsoft Graph). Important becomes starred, steps become checklist items."))}</span><span class="hstack">${fileBtn("mstodo", IT("msBtn", "Microsoft To Do (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Microsoft To Do (Outlook)</b><span class="muted">${esc(LX("w13c.olHelp", "The CSV that classic Outlook for Windows saves when you export the Tasks folder (English or Chinese column names). Everything goes into one project named after the file."))}</span><span class="hstack">${fileBtn("outlook", LX("w13c.olBtn", "Outlook Tasks (CSV)"), ".csv,text/csv")}</span></div>
      <div class="io-imp"><b>WeKan</b><span class="muted">${esc(IT("wkHelp", "Board menu → Export board → JSON."))}</span><span class="hstack">${fileBtn("wekan", IT("wkBtn", "WeKan board (JSON)"), ".json,application/json")}</span></div>
      <div class="io-imp"><b>Planka</b><span class="muted">${esc(IT("pkHelp", "A board JSON file, or read the boards straight from your Planka server (the address and key are used once and not stored). Cards in closed lists are imported as completed; the trash list is skipped."))}</span><span class="hstack">${fileBtn("planka", IT("pkBtn", "Planka board (JSON)"), ".json,application/json")}</span>
        <details class="io-details"><summary>${esc(IT("pkServer", "Import from a Planka server"))}</summary><form class="io-grid" data-form="io-planka" autocomplete="off"><label class="io-field">${esc(IT("pkUrl", "Planka address"))}<input class="ctl" name="url" type="url" placeholder="https://planka.example.com"></label><label class="io-field">${esc(IT("pkKey", "API key"))}<input class="ctl" name="key" type="password"></label><label class="io-field">${esc(IT("pkUser", "or username"))}<input class="ctl" name="user"></label><label class="io-field">${esc(IT("pkPass", "and password"))}<input class="ctl" name="pass" type="password"></label><div><button class="btn sm" type="submit">${esc(IT("pkGo", "Read boards"))}</button></div></form></details></div>
      <div class="io-imp"><b>Apple Reminders</b><span class="muted">${esc(IT("arHelp", "An .ics file of a Reminders list (VTODO, for example from iCloud or a Reminders export app) or a Reminders CSV. Each list becomes a project; flags, priorities, alarms, repeats and subtasks come across."))}</span><span class="hstack">${fileBtn("reminders", IT("arBtn", "Reminders (.ics or CSV)"), ".ics,.csv,text/calendar,text/csv", "multiple")}</span></div>
      <div class="io-imp"><b>Taskwarrior</b><span class="muted">${esc(IT("twHelp", "The output of task export (a JSON array, or one task per line). Projects, tags, dates, dependencies, annotations, repeats and UDAs come across; importing the file again updates tasks by UUID."))}</span><span class="hstack">${fileBtn("taskwarrior", IT("twBtn", "Taskwarrior export (JSON)"), ".json,.jsonl,.txt,application/json,text/plain")}</span></div>
      <div class="io-imp"><b>TaskPaper</b><span class="muted">${esc(IT("tpHelp", "Plain-text outlines from OmniFocus (File → Export → TaskPaper), TaskPaper or Taskmator: projects end with “:”, tasks start with “- ”, @due(), @defer(), @flagged and @tags() are read."))}</span><span class="hstack">${fileBtn("taskpaper", IT("tpBtn", "TaskPaper file"), ".taskpaper,.txt,.md,text/plain")}</span></div>
      <div class="io-imp"><b>Obsidian</b><span class="muted">${esc(IT("obHelp", "Pick your vault folder (or a ZIP of it). Markdown checkboxes with their #tags, Tasks-plugin dates and nesting, or TaskNotes files, become tasks with an Open in Obsidian link. Run it again later to pick up new tasks and completions."))}</span><span class="hstack">${fileBtn("obsidian", IT("obBtnDir", "Vault folder"), "", "webkitdirectory multiple")}${fileBtn("obsidian", IT("obBtnZip", "Vault ZIP or notes"), ".zip,.md,application/zip,text/markdown", "multiple")}</span></div>
    </div>
    ${W.msg ? `<p class="io-msg" role="status">${esc(W.msg)}</p>` : ""}
    ${W.last ? `<div class="callout io-last"><span>${esc(IT("lastImp", "Last import: {n} tasks from {src}", { n: W.last.tasks.length, src: W.last.src }))}</span><button type="button" class="btn sm" data-act="io-undo">${esc(IT("undo", "Undo import"))}</button></div>` : ""}` });

  SETTINGS_SECTIONS.push({ id: "io-export", title: () => IT("expTitle", "Export formats"), html: () => {
    const projects = liveProjects().filter(p => p.status !== "archived").sort((a, b) => a.name.localeCompare(b.name));
    return `<p class="muted io-small">${esc(IT("expSub", "Take your tasks to other apps or onto paper. These exports include open tasks; tick the box to add completed ones to TaskPaper and HTML."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-exp-done" ${lpOk && lpGet("ioExpDone", false) ? "checked" : ""}><span>${esc(IT("expDone", "Include completed tasks"))}</span></label>
    ${typeof OrgWs !== "undefined" && OrgWs.multi() ? `<label class="switch"><input type="checkbox" data-act-change="io-exp-ws" ${wsOnly() ? "checked" : ""}><span>${esc(IT("expWsOnly", "Only the open workspace (otherwise every workspace)"))}</span></label>` : ""}
    <div class="fl-inline io-btns"><button type="button" class="btn sm" data-act="io-export-taskpaper">${ic("note")}${esc(IT("expTp", "Export TaskPaper"))}</button><button type="button" class="btn sm" data-act="io-export-html">${ic("note")}${esc(IT("expHtml", "Export HTML (printable)"))}</button><button type="button" class="btn sm" data-act="io-export-todoist">${ic("archive")}${esc(IT("expTd", "Export Todoist CSV (ZIP, one file per project)"))}</button><button type="button" class="btn sm" data-act="xo-open-tasks">${ic("table")}${esc(LX("xo.tasks", "Tasks as a spreadsheet…"))}</button></div>
    <div class="fl-inline io-btns"><label class="io-field">${esc(IT("tplLabel", "Project template"))}<select class="ctl" data-io-tpl>${projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("") || `<option value="">${esc(IT("tplNone", "No projects yet"))}</option>`}</select></label><button type="button" class="btn sm" data-act="io-export-template" ${projects.length ? "" : "disabled"}>${ic("table")}${esc(IT("expTpl", "Export as Todoist template (CSV)"))}</button></div>
    <p class="muted io-small">${esc(IT("expTdSub", "Todoist imports these files with “Import from template”; Trellis re-imports them with the Todoist importer. Templates leave out dates and assignees."))}</p>`;
  } });

  SETTINGS_SECTIONS.push({ id: "io-backup", title: () => IT("bkTitle", "Automatic backups"), html: () => {
    const c = bkCfg(); const last = (lpOk && lpGet("ioBackupAt", 0)) || 0;
    const EV = [["hour", IT("evHour", "Every hour")], ["6h", IT("ev6h", "Every 6 hours")], ["day", IT("evDay", "Daily")], ["week", IT("evWeek", "Weekly")]];
    const rows = W.list.map(r => `<div class="io-bk"><div class="io-bk-t"><b>${esc(r.label === "manual" ? IT("bkManual", "Manual backup") : IT("bkAuto", "Automatic backup"))}</b><span class="muted">${esc(new Date(r.at).toLocaleString())} · ${esc(pl(r.counts.tasks, IT("task1", "task"), IT("taskN", "tasks")))}, ${esc(pl(r.counts.projects, IT("proj1", "project"), IT("projN", "projects")))} · ${Math.max(1, Math.round(r.size / 1024))} KB</span></div><span class="hstack"><button type="button" class="btn sm" data-act="io-bk-restore" data-v="${esc(r.id)}">${ic("history")}${esc(IT("bkRestore", "Restore"))}</button><button type="button" class="btn sm" data-act="io-bk-dl" data-v="${esc(r.id)}">${esc(IT("bkDl", "Download"))}</button><button type="button" class="icon-btn sm" data-act="io-bk-del" data-v="${esc(r.id)}" aria-label="${esc(IT("bkDel", "Delete backup"))}" title="${esc(IT("bkDel", "Delete backup"))}">${ic("x")}</button></span></div>`).join("");
    return `<p class="muted io-small">${esc(IT("bkSub", "Trellis saves a full copy of your tasks, projects and settings on this device on a schedule, like Todoist's daily backups, and keeps the newest ones. Restore one here, or download it and use Restore from backup on any device."))}</p>
    <label class="switch"><input type="checkbox" data-act-change="io-bk-set" data-k="on" ${c.on ? "checked" : ""}><span>${esc(IT("bkOn", "Back up automatically"))}</span></label>
    <div class="io-grid"><label class="io-field">${esc(IT("bkEvery", "How often"))}<select class="ctl" data-act-change="io-bk-set" data-k="every">${EV.map(([v, l]) => `<option value="${v}" ${c.every === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="io-field">${esc(IT("bkKeep", "Keep"))}<select class="ctl" data-act-change="io-bk-set" data-k="keep">${[3, 5, 7, 14, 30].map(n => `<option value="${n}" ${+c.keep === n ? "selected" : ""}>${esc(IT("bkKeepN", "{n} backups", { n }))}</option>`).join("")}</select></label></div>
    ${fsOK() ? `<div class="io-folder">${W.folder ? `<span>${esc(IT("fdUsing", "Also saving copies to the folder “{name}”.", { name: W.folder.name || "" }))}</span><button type="button" class="btn sm" data-act="io-bk-folder-perm">${esc(IT("fdAllow", "Allow access"))}</button><button type="button" class="btn sm" data-act="io-bk-folder-off">${esc(IT("fdOff", "Stop"))}</button>` : `<button type="button" class="btn sm" data-act="io-bk-folder">${ic("archive")}${esc(IT("fdPick", "Also save copies to a folder…"))}</button>`}${W.folderMsg ? `<span class="muted io-small">${esc(W.folderMsg)}</span>` : ""}</div>` : ""}
    <div class="io-bks">${rows || `<p class="muted" style="margin:0">${esc(IT("bkNone", "No backups yet."))}</p>`}</div>
    <div class="fl-inline"><button type="button" class="btn sm" data-act="io-bk-now">${ic("archive")}${esc(IT("bkNow", "Back up now"))}</button><span class="muted io-small">${esc(last ? IT("bkLast", "Last checked {when}", { when: new Date(last).toLocaleString() }) : "")}${W.idb === false ? " " + esc(IT("bkMem", "This browser blocks local databases, so backups last only until the page is closed.")) : ""}</span></div>`;
  } });

  addStyle(`
  .io-small{margin:0;font-size:12px}
  .io-imps{display:flex;flex-direction:column;gap:8px}
  .io-imp{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);min-width:0}
  .io-imp>.muted{font-size:12px}
  .io-imp .hstack{flex-wrap:wrap;gap:6px}
  .io-file{cursor:pointer}
  .io-details summary{cursor:pointer;font-size:13px;color:var(--muted)}
  .io-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:6px 0}
  .io-field{display:flex;flex-direction:column;gap:3px;font-size:13px;min-width:0}
  .io-field .sub{font-size:11px;color:var(--muted)}
  .io-field .seg{flex-wrap:wrap}
  .io-kpis{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.io-prog{display:block;width:100%;height:10px;margin:10px 0 4px;accent-color:var(--accent)}
  .io-chip{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:60;display:flex;gap:10px;align-items:center;max-width:calc(100vw - 32px);padding:8px 12px;border-radius:999px;background:var(--panel,var(--bg));color:var(--fg,inherit);border:1px solid var(--line);box-shadow:0 4px 18px rgba(0,0,0,.18);font-size:13px}
  .io-h{font-size:14px;margin:12px 0 4px}
  .io-scroll{overflow-x:auto;max-width:100%}
  .io-table{border-collapse:collapse;width:100%;font-size:13px}
  .io-table th,.io-table td{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left;vertical-align:top}
  .io-table th{color:var(--muted);font-weight:600}
  .io-warn{margin:8px 0;padding:8px 8px 8px 26px;border-radius:8px;background:var(--surface-2);color:var(--warn);font-size:13px}
  .io-err{color:var(--p1)}
  .io-msg{margin:0;font-size:13px}
  .io-last{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .io-btns{flex-wrap:wrap;align-items:flex-end}
  .io-folder{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
  .io-bks{display:flex;flex-direction:column;gap:6px}
  .io-bk{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .io-bk-t{display:flex;flex-direction:column;min-width:0}
  .io-bk-t .muted{font-size:12px}
  `);
})();
