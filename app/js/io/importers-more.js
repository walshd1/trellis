/* More importers and export formats (ImportFormats: pure; Node). Loads lazily, in the Lazy group "importers" (js/io/import-ui.js), after
 * js/io/importers.js; callers outside the group run `await Lazy.use("importers")` first. The backup schedule is js/io/backups.js.
 * Tests: test/io-extra.smoke.js, test/io-extra.test.js, test/taskwarrior.test.js. */
"use strict";
const ImportFormats = (() => {
  const { safeJSON: SJ, fnv } = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js"); // safe JSON and the FNV-1a hash (lib/sync-merge.js; required in Node)
  const IMP = typeof Importers !== "undefined" ? Importers : (typeof require === "function" ? require("./importers.js") : null);
  const REC = () => (typeof Recur !== "undefined" ? Recur : (typeof require === "function" ? require("../core/recur.js") : null));
  const TWQ = () => { try { return TWA; } catch (e) { try { return require("../taskwarrior/taskwarrior.js"); } catch (e2) { return null; } } }; // loads after this file
  const { pad2, plural } = IMP.kit;
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const fmt = (d, withTime) => ymd(d) + (withTime ? `T${pad2(d.getHours())}:${pad2(d.getMinutes())}` : "");
  const lower = list => [...new Set(LST(list).map(x => String(x || "").trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean))];
  const nowMs = o => ((o && o.now) || new Date()).getTime();
  const { list: LST, text: txt } = SJ; // a list / text field of an export (anything else as [] / "")
  /** Text with lone UTF-16 surrogates replaced by U+FFFD, so encodeURIComponent cannot throw (fuzzing: URIError). */
  const wellFormed = s => String(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");
  /** Export JSON (text, or an already parsed value, copied) through SafeJSON with null list items dropped; undefined when unreadable. */
  function parseJSON(x) { const v = x && typeof x === "object" ? SJ.or(JSON.stringify(x), undefined) : SJ.or(String(x || ""), undefined); return IMP.tidy(v); }
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
  /** Plain text of an HTML fragment (tags dropped, entities and line breaks kept), for card descriptions. */
  function htmlText(s) {
    s = String(s || ""); if (!/[<&]/.test(s)) return s.trim();
    return s.replace(/<br\s*\/?>/gi, "\n").replace(/<li(?<!<li[^>]*?<li)[^>]*>/gi, "- ").replace(/<\/(p|div|li|h\d|tr|blockquote)>/gi, "\n").split(/<(?<!<[^>]*?<)[^>]+>/).join("")
      .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => { if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : m; }) // no such character: left as written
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
  /** A date (ISO text, seconds or milliseconds) as epoch ms; null for empty or the .NET zero date 0001-01-01. */
  const msOf = raw => { if (raw == null || raw === "" || /^0001-01-01/.test(String(raw))) return null; const v = typeof raw === "number" ? (raw < 1e11 ? raw * 1000 : raw) : Date.parse(raw); return isFinite(v) ? v : null; };

  /* ---------- plan builder ---------- */
  function newPlan(source) { return { source, areas: [], projects: [], tasks: [], warnings: [], mapping: [], counts: {}, _n: 0 }; }
  /** Add a project to the plan (a new local key) and return it. */
  function project(p, name, extra) {
    const key = `p${++p._n}`; const pr = Object.assign({ key, name: String(name || "Untitled").trim() || "Untitled", sections: [], status: "active" }, extra || {});
    p.projects.push(pr); return pr;
  }
  /** The plan's top-level project with that name (case-insensitive), else a new one. */
  function projectNamed(p, name, extra) { const n = String(name || "").trim().toLowerCase(); return p.projects.find(x => x.name.toLowerCase() === n && !x.parentKey) || project(p, name, extra); }
  /** A plan project's section with that title, made on first use; returns its key. */
  function section(pr, title) {
    const t = String(title || "").trim(); if (!t) return null;
    let s = pr.sections.find(x => x.title.toLowerCase() === t.toLowerCase());
    if (!s) { s = { key: `${pr.key}-s${pr.sections.length + 1}`, title: t }; pr.sections.push(s); }
    return s;
  }
  /** Add a task to the plan with the importer defaults (inbox, no dates) and the extra fields; returns it. */
  function task(p, title, extra) {
    const key = `t${++p._n}`;
    const t = Object.assign({ key, title: String(title || "").replace(/\s+/g, " ").trim(), notes: "", status: "next", tags: [], contexts: [], steps: [], reminders: [], links: [], priority: 0 }, extra || {});
    p.tasks.push(t); return t;
  }
  const step = (t, text, done) => { const s = String(text || "").trim(); if (s) t.steps.push({ id: `${t.key}-c${t.steps.length + 1}`, text: s, done: !!done }); };
  const addNote = (t, s) => { s = String(s || "").trim(); if (s) t.notes = t.notes ? t.notes + "\n\n" + s : s; };
  function done(t, when, o) { t.status = "done"; t.completedAt = msOf(when) || nowMs(o); }
  /** Fill a plan's counts (tasks, projects, sections, steps, done, subtasks) and tidy tags; returns the plan. */
  function finish(p) {
    const c = p.counts; c.tasks = p.tasks.length; c.projects = p.projects.length; c.areas = p.areas.length;
    c.sections = p.projects.reduce((n, x) => n + x.sections.length, 0); c.steps = p.tasks.reduce((n, t) => n + t.steps.length, 0);
    c.done = p.tasks.filter(t => t.status === "done").length; c.subtasks = p.tasks.filter(t => t.parentKey).length;
    p.tasks.forEach(t => { t.tags = lower(t.tags); t.contexts = lower(t.contexts); if (!t.links.length) delete t.links; });
    delete p._n; return p;
  }
  const err = msg => ({ error: msg });
  /** A Trellis repeat rule (lib Recur shape) with the importer defaults: never ends, checklist reset. */
  const rule = (freq, interval, strategy, extra) => Object.assign({ freq, interval: Math.max(1, interval | 0 || 1), strategy: strategy || "strict", ends: { type: "never" }, occurrence: 1, resetChecklist: true }, extra || {});
  /** An iCalendar RRULE (FREQ, INTERVAL, BYDAY, COUNT, UNTIL) as a Trellis repeat rule, or null. */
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
      const buckets = new Map(); LST(vp.buckets).concat(...LST(vp.views).map(v => v.buckets || [])).forEach(b => b && buckets.set(b.id, b));
      const doneBucket = vp.done_bucket_id || (LST(vp.views).find(v => v.done_bucket_id) || {}).done_bucket_id;
      LST(vp.tasks).forEach(vt => {
        const t = task(p, vt.title, { projectKey: pr.key, ext: { system: "vikunja", id: txt(vt.id) } });
        t.notes = htmlText(vt.description);
        const d = k => dateOf(vt[k], { midnightIsDate: true, now: o.now });
        t.due = d("due_date"); t.start = d("start_date"); t.end = d("end_date");
        t.priority = Math.max(0, Math.min(5, +vt.priority || 0));
        t.tags = LST(vt.labels).map(l => l.title);
        t.starred = !!vt.is_favorite;
        if (vt.percent_done > 0) t.percent = Math.round(vt.percent_done * (vt.percent_done <= 1 ? 100 : 1));
        if (vt.hex_color) t.color = "#" + String(vt.hex_color).replace(/^#/, "");
        const as = LST(vt.assignees)[0]; if (as) t.assignee = txt(as.name || as.username);
        t.createdAt = msOf(vt.created);
        if (vt.done) done(t, vt.done_at, o);
        const b = buckets.get(vt.bucket_id); if (b && b.id !== doneBucket && !DONE_LIST.test(b.title || "")) { const s = section(pr, b.title); if (s) t.sectionKey = s.key; }
        LST(vt.reminders).forEach((r, i) => {
          if (r.relative_to) t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "rel", anchor: /start/.test(r.relative_to) ? "start" : /end/.test(r.relative_to) ? "end" : "due", offsetMin: Math.round((+r.relative_period || 0) / 60) });
          else { const at = dateOf(r.reminder, { now: o.now }); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-r${i + 1}`, type: "abs", at }); }
        });
        LST(vt.reminder_dates).forEach((r, i) => { const at = dateOf(r, { now: o.now }); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-rd${i + 1}`, type: "abs", at }); });
        const ra = +vt.repeat_after || 0, mode = +vt.repeat_mode || 0;
        if (mode === 1) t.recurrence = rule("month", 1, "exact");
        else if (ra > 0) {
          const strat = mode === 2 ? "fluid" : "exact";
          t.recurrence = ra % 604800 === 0 ? rule("week", ra / 604800, strat) : ra % 86400 === 0 ? rule("day", ra / 86400, strat) : ra % 3600 === 0 ? rule("hour", ra / 3600, strat) : rule("day", Math.max(1, Math.round(ra / 86400)), strat);
        }
        LST(vt.comments).forEach(c => addNote(t, `${(c.author && (c.author.name || c.author.username)) || "Comment"}: ${htmlText(c.comment)}`));
        attachments += LST(vt.attachments).length;
        LST(vt.attachments).forEach(a => { const fl = (a && a.file) || {}; if (fl.id != null) p.attachments.push({ taskKey: t.key, fileId: String(fl.id), name: String(fl.name || "attachment-" + fl.id).slice(0, 200), type: fl.mime || "", size: +fl.size || 0 }); });
        const rel = vt.related_tasks || {};
        const par = LST(rel.parenttask)[0]; if (par) parents.push([t, String(par.id)]);
        Object.keys(rel).forEach(k => { if (k !== "parenttask" && k !== "subtask") otherRel += LST(rel[k]).length; });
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
    const pr = project(p, d.name || "Trello board", { notes: txt(d.desc) });
    const lists = new Map(d.lists.map(l => [l.id, l])); const members = new Map(LST(d.members).map(m => [m.id, m.fullName || m.username]));
    const checklists = new Map(LST(d.checklists).map(c => [c.id, c]));
    const comments = new Map(); LST(d.actions).filter(a => a.type === "commentCard" && a.data && a.data.card).reverse().forEach(a => { const k = a.data.card.id; if (!comments.has(k)) comments.set(k, []); comments.get(k).push(`${(a.memberCreator && a.memberCreator.fullName) || "Comment"}: ${a.data.text || ""}`); });
    let archived = 0;
    d.lists.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(l => { if (!l.closed && !DONE_LIST.test(l.name || "") && d.cards.some(c => c.idList === l.id && !c.closed)) section(pr, l.name); });
    d.cards.slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(c => {
      const l = lists.get(c.idList) || {};
      if (c.closed || l.closed) { if (!o.includeArchived) { archived++; return; } }
      const t = task(p, c.name, { projectKey: pr.key, ext: { system: "trello", id: txt(c.id) }, notes: txt(c.desc) });
      if (l.name && !DONE_LIST.test(l.name)) { const s = section(pr, l.name); if (s) t.sectionKey = s.key; }
      t.tags = LST(c.labels).map(x => x.name || x.color).filter(Boolean);
      t.due = dateOf(c.due, { now: o.now }); t.start = dateOf(c.start, { now: o.now, midnightIsDate: true });
      const m = LST(c.idMembers).map(id => members.get(id)).filter(Boolean)[0]; if (m) t.assignee = txt(m);
      const cls = LST(c.idChecklists).map(id => checklists.get(id)).filter(Boolean).concat(LST(d.checklists).filter(x => x.idCard === c.id && !LST(c.idChecklists).includes(x.id)));
      cls.forEach(cl => LST(cl.checkItems).slice().sort((a, b) => (a.pos || 0) - (b.pos || 0)).forEach(it => step(t, (cls.length > 1 ? cl.name + ": " : "") + it.name, it.state === "complete")));
      (comments.get(c.id) || []).forEach(x => addNote(t, x));
      if (c.shortUrl || c.url) t.links.push({ title: "Trello card", url: c.shortUrl || c.url });
      LST(c.attachments).filter(a => a.url && !a.isUpload).forEach(a => t.links.push({ title: a.name || a.url, url: a.url }));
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
    const pr = project(p, d.title || "WeKan board", { notes: txt(d.description) });
    const lists = new Map(d.lists.map(l => [id(l), l])); const labels = new Map(LST(d.labels).map(l => [id(l), l.name || l.color]));
    const users = new Map(LST(d.users).map(u => [id(u), (u.profile && u.profile.fullname) || u.username]));
    const items = LST(d.checklistItems); let archived = 0;
    d.lists.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(l => { if (!l.archived && !DONE_LIST.test(l.title || "") && d.cards.some(c => c.listId === id(l) && !c.archived)) section(pr, l.title); });
    d.cards.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(c => {
      const l = lists.get(c.listId) || {};
      if (c.archived || l.archived) { archived++; return; }
      const t = task(p, c.title, { projectKey: pr.key, ext: { system: "wekan", id: String(id(c)) }, notes: txt(c.description) });
      if (l.title && !DONE_LIST.test(l.title)) { const s = section(pr, l.title); if (s) t.sectionKey = s.key; }
      t.tags = LST(c.labelIds).map(x => labels.get(x)).filter(Boolean);
      t.due = dateOf(c.dueAt, { now: o.now }); t.start = dateOf(c.startAt, { now: o.now, midnightIsDate: true }); t.end = dateOf(c.endAt, { now: o.now });
      const u = LST(c.assignees || c.members).map(x => users.get(x)).filter(Boolean)[0]; if (u) t.assignee = txt(u);
      const cls = LST(d.checklists).filter(x => x.cardId === id(c)).sort((a, b) => (a.sort || 0) - (b.sort || 0));
      cls.forEach(cl => items.filter(it => it.checklistId === id(cl)).sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach(it => step(t, (cls.length > 1 ? cl.title + ": " : "") + it.title, it.isFinished)));
      LST(d.comments).filter(x => x.cardId === id(c)).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${x.text || ""}`));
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
    const projNames = new Map(); boards.forEach(b => LST(b.projects).forEach(pj => projNames.set(pj.id, pj.name)));
    let trash = 0;
    boards.forEach(b => {
      const parentName = projNames.get(b.board.projectId);
      const parent = parentName && boards.filter(x => x.board.projectId === b.board.projectId).length > 1 ? projectNamed(p, parentName) : null;
      const pr = project(p, b.board.name || parentName || "Planka board", parent ? { parentKey: parent.key } : {});
      const lists = new Map(b.lists.map(l => [l.id, l])); const labels = new Map(LST(b.labels).map(l => [l.id, l.name || l.color]));
      const users = new Map(LST(b.users).map(u => [u.id, u.name || u.username]));
      const taskLists = new Map(LST(b.taskLists).map(x => [x.id, x]));
      const isDoneList = l => /^(closed|archive)$/.test(l.type || "") || DONE_LIST.test(l.name || "");
      b.lists.slice().sort((a, c) => (a.position || 0) - (c.position || 0)).forEach(l => { if (l.type !== "trash" && !isDoneList(l) && l.name && b.cards.some(c => c.listId === l.id)) section(pr, l.name); });
      b.cards.slice().sort((a, c) => (a.position || 0) - (c.position || 0)).forEach(c => {
        const l = lists.get(c.listId) || {};
        if (l.type === "trash") { trash++; return; }
        const t = task(p, c.name, { projectKey: pr.key, ext: { system: "planka", id: txt(c.id) }, notes: txt(c.description) });
        if (l.name && !isDoneList(l)) { const s = section(pr, l.name); if (s) t.sectionKey = s.key; }
        t.tags = LST(b.cardLabels).filter(x => x.cardId === c.id).map(x => labels.get(x.labelId)).filter(Boolean);
        t.due = dateOf(c.dueDate, { now: o.now });
        const u = LST(b.cardMemberships).filter(x => x.cardId === c.id).map(x => users.get(x.userId)).filter(Boolean)[0]; if (u) t.assignee = txt(u);
        const tl = LST(b.tasks).filter(x => x.cardId === c.id || (taskLists.get(x.taskListId) || {}).cardId === c.id).sort((a, x) => (a.position || 0) - (x.position || 0));
        const multi = new Set(tl.map(x => x.taskListId).filter(Boolean)).size > 1;
        tl.forEach(x => step(t, (multi ? ((taskLists.get(x.taskListId) || {}).name || "") + ": " : "") + x.name, x.isCompleted));
        LST(b.comments || b.commentCards).filter(x => x.cardId === c.id).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${x.text || (x.data && x.data.text) || ""}`));
        LST(b.actions).filter(x => x.cardId === c.id && /comment/i.test(x.type || "")).forEach(x => addNote(t, `${users.get(x.userId) || "Comment"}: ${(x.data && x.data.text) || ""}`));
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
    if (Array.isArray(lists) && lists.length && lists.every(x => x && typeof x === "object" && "title" in x && !("tasks" in x))) lists = [{ displayName: "Microsoft To Do", tasks: lists }];
    if (!Array.isArray(lists) || !lists.length || !lists.every(l => l && (l.displayName || l.name) && Array.isArray(l.tasks || (l.tasks && l.tasks.value)))) return err("This is not a Microsoft To Do export. Use the JSON of your To Do lists with their tasks (Microsoft Graph: me/todo/lists and each list's tasks).");
    const p = newPlan("mstodo");
    p.mapping = [["Lists", "Projects (Tasks list → Inbox)"], ["Important", "Starred"], ["Steps", "Checklist items"], ["Categories", "Tags"], ["Due date", "Due"], ["Reminder", "Reminder"], ["Repeat", "Repeat"], ["Notes", "Notes"]];
    const gdt = (v, dateOnly) => { if (!v) return null; if (typeof v === "string") return dateOf(v, { dateOnly, now: o.now }); const s = String(v.dateTime || ""); if (!s) return null; if (dateOnly) return dateOf(s.slice(0, 10), { dateOnly, now: o.now }); return dateOf(/^utc$/i.test(v.timeZone || "") && !/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(/\.\d+$/, "") + "Z" : s.replace(/\.\d+$/, ""), { now: o.now }); };
    const IDX = { first: 1, second: 2, third: 3, fourth: 4, last: -1 };
    lists.forEach(l => {
      const inbox = l.wellknownListName === "defaultList" || /^tasks$/i.test(l.displayName || "");
      const pr = inbox ? null : project(p, l.displayName || l.name);
      (Array.isArray(l.tasks) ? l.tasks : l.tasks.value).forEach(mt => {
        const t = task(p, mt.title, { ext: { system: "mstodo", id: txt(mt.id) || fnv(txt(l.displayName || l.name) + "|" + txt(mt.title)) }, status: pr ? "next" : "inbox" });
        if (pr) t.projectKey = pr.key;
        const body = mt.body || {}; t.notes = /html/i.test(body.contentType || "") ? htmlText(body.content) : String(body.content || "").trim();
        t.starred = /^high$/i.test(mt.importance || "");
        t.due = gdt(mt.dueDateTime, true); t.start = gdt(mt.startDateTime, true);
        if (mt.isReminderOn !== false && mt.reminderDateTime) { const at = gdt(mt.reminderDateTime); if (at && at.length > 10) t.reminders.push({ id: `${t.key}-r1`, type: "abs", at }); }
        LST(mt.checklistItems).forEach(c => step(t, c.displayName, c.isChecked));
        t.tags = LST(mt.categories).map(String);
        LST(mt.linkedResources).filter(x => x.webUrl).forEach(x => t.links.push({ title: x.displayName || x.applicationName || x.webUrl, url: x.webUrl }));
        t.createdAt = msOf(mt.createdDateTime);
        const st = String(mt.status || "");
        const cdt = mt.completedDateTime;
        if (/completed/i.test(st)) done(t, !cdt ? null : typeof cdt === "string" ? msOf(cdt) : msOf(String(cdt.dateTime || "").replace(/\.\d+$/, "") + (/utc/i.test(cdt.timeZone || "") ? "Z" : "")), o);
        else if (/waiting/i.test(st)) t.status = "waiting"; else if (/deferred/i.test(st)) t.status = "someday";
        const pat = mt.recurrence && mt.recurrence.pattern;
        if (pat) {
          const n = +pat.interval || 1, days = LST(pat.daysOfWeek).map(x => WD.indexOf(String(x).toLowerCase())).filter(x => x >= 0);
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
  /** An iCalendar DATE or DATE-TIME value (UTC with Z) as "YYYY-MM-DD[THH:MM]" in local time, or null. */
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
  /** The VTODO / VEVENT / VALARM components of an iCalendar text with their unfolded properties and parameters. */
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
  /** Apple Reminders as iCalendar (VTODO): one project per calendar, flags, priorities, alarms, repeats and subtasks. o {name, now, plan}. → plan */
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
  /** Apple Reminders as CSV (list, title, notes, due, priority, flagged, completed). o {name, now}. → plan */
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
  /** A TaskPaper / OmniFocus estimate ("30m", "1h30m", "2d" = 8 h, "1w" = 40 h, or plain minutes) in minutes, or null. */
  function estimateMin(v) {
    const s = String(v || "").trim().toLowerCase(); if (!s) return null; if (/^\d+$/.test(s)) return Number.isFinite(+s) ? +s : null; // fuzzing: 400 digits are Infinity
    let m = 0, ok = false; s.replace(/(?<!\d)(\d+(?:\.\d+)?)\s*(d|h|m|w)/g, (x, n, u) => { ok = true; m += +n * ({ w: 2400, d: 480, h: 60, m: 1 }[u]); return x; });
    return ok && Number.isFinite(m) ? Math.round(m) : null;
  }
  /** TaskPaper / OmniFocus text: projects end with ":", tasks start with "- ", @due / @defer / @flagged / @tags / @estimate / @repeat read;
   *  a bare @tag that names one of o.contexts becomes that context. o {now, contexts}. → plan */
  function taskpaper(text, o = {}) {
    const raw = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    const spaceUnit = Math.min(...raw.map(l => (/^( +)\S/.exec(l) || [])[1]).filter(Boolean).map(s => s.length), 99);
    const unit = spaceUnit === 99 ? 4 : spaceUnit;
    const depth = l => { const m = /^[\t ]*/.exec(l)[0]; let d = 0, sp = 0; for (const ch of m) { if (ch === "\t") d++; else sp++; } return d + Math.floor(sp / unit); };
    const p = newPlan("taskpaper");
    p.mapping = [["Top-level projects (Name:)", "Projects (Inbox: → Inbox)"], ["Nested projects / action groups", "Sections"], ["Indented tasks", "Subtasks"], ["@due / @defer / @planned", "Due / start / planned"], ["@flagged", "Starred"], ["@context / @tags, @tags naming a context you have", "Contexts"], ["Other @tags", "Tags"], ["@done / @dropped", "Completed / cancelled"], ["@estimate", "Estimate"], ["@repeat-rule", "Repeat"], ["Note lines", "Notes"]];
    const stack = []; let unknown = 0, lineCount = 0;
    const known = new Set(LST(o.contexts).map(x => String(x).toLowerCase().replace(/^@/, ""))); // o.contexts: the contexts the app already has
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
        else if (v) { t.tags.push(k); unknown++; } else if (known.has(k)) t.contexts.push(k); else t.tags.push(k); // a bare @tag naming an existing context is that context (OmniFocus tags are contexts)
      });
      if (rr) { t.recurrence = fromRRule(rr, method === "start-after-completion" || method === "defer-another" ? "defer" : method === "due-after-completion" ? "fluid" : "strict"); if (!t.recurrence) addNote(t, "Repeat rule: " + rr); }
      stack.push({ depth: dep, t });
    });
    if (!p.tasks.length) return err(lineCount ? "No tasks found. TaskPaper tasks start with “- ” and projects end with “:”." : "The file is empty.");
    if (unknown) p.warnings.push(`${plural(unknown, "tag value")} with no Trellis field kept as plain tags (the value is dropped).`);
    return finish(p);
  }
  const tpTag = s => String(s || "").replace(/[\s()@]+/g, "-").replace(/^-+|(?<!-)-+$/g, "");
  const tpVal = s => String(s || "").replace(/[()]/g, "");
  const tpDate = v => String(v || "").replace("T", " ");
  /** Trellis data → TaskPaper text. data: {tasks, projects}; opts.includeDone. Steps become nested items, subtasks nest. */
  function toTaskPaper(data, opts = {}) {
    const all = LST(data.tasks).filter(t => !t.deletedAt && (opts.includeDone || (t.status !== "done" && t.status !== "archived")));
    const ids = new Set(all.map(t => t.id)); const R = REC();
    const kids = id => all.filter(t => LST(t.relations).some(r => r.kind === "parenttask" && r.taskId === id));
    const isTop = t => !LST(t.relations).some(r => r.kind === "parenttask" && ids.has(r.taskId));
    const line = (t, d) => {
      const tags = [];
      if (t.due) tags.push(`@due(${tpDate(t.due)})`); if (t.start) tags.push(`@defer(${tpDate(t.start)})`); if (t.planned) tags.push(`@planned(${tpDate(t.planned)})`);
      if (t.starred) tags.push("@flagged"); if (t.priority) tags.push(`@priority(${t.priority})`); if (t.estimate) tags.push(`@estimate(${t.estimate}m)`);
      if (LST(t.contexts).length) tags.push(`@tags(${t.contexts.map(tpVal).join(", ")})`);
      LST(t.tags).forEach(x => { const s = tpTag(x); if (s) tags.push("@" + s); });
      if (t.status === "waiting") tags.push(t.assignee ? `@waiting(${tpVal(t.assignee)})` : "@waiting"); if (t.status === "someday") tags.push("@someday");
      if (t.recurrence && R) { try { tags.push(`@repeat-method(${t.recurrence.strategy === "defer" ? "start-after-completion" : t.recurrence.strategy === "fluid" ? "due-after-completion" : "fixed"})`, `@repeat-rule(${R.toRRule(t.recurrence)})`); } catch (e) { /* no RRULE form: exported without its repeat */ } }
      if (t.status === "done" || t.status === "archived") tags.push(t.cancelled ? `@dropped(${t.completedAt ? ymd(new Date(t.completedAt)) : ""})` : `@done(${t.completedAt ? ymd(new Date(t.completedAt)) : ""})`);
      const ind = "\t".repeat(d);
      let s = `${ind}- ${String(t.title || "Untitled").replace(/\s+/g, " ").trim()}${tags.length ? " " + tags.join(" ") : ""}\n`;
      String(t.notes || "").split(/\r?\n/).filter(x => x.trim()).forEach(n => { s += `${ind}\t${n.replace(/^\s*[-*]\s/, "").replace(/:\s*$/, ":\u200b")}\n`; });
      LST(t.steps).forEach(x => { s += `${ind}\t- ${String(x.text).replace(/\s+/g, " ")}${x.done ? " @done" : ""}\n`; });
      kids(t.id).forEach(k => { s += line(k, d + 1); });
      return s;
    };
    let out = "";
    const inbox = all.filter(t => !t.projectId && isTop(t));
    if (inbox.length) out += "Inbox:\n" + inbox.map(t => line(t, 1)).join("");
    LST(data.projects).filter(p => !p.deletedAt && (opts.includeDone || p.status !== "archived")).forEach(p => {
      const pts = all.filter(t => t.projectId === p.id && isTop(t)); if (!pts.length && opts.skipEmpty) return;
      const ptags = []; if (p.due) ptags.push(`@due(${tpDate(p.due)})`); if (p.start) ptags.push(`@defer(${tpDate(p.start)})`); if (p.flow === "sequential") ptags.push("@parallel(false)"); if (p.status === "archived") ptags.push("@done");
      out += `${String(p.name || "Project").replace(/:\s*$/, "")}:${ptags.length ? " " + ptags.join(" ") : ""}\n`;
      String(p.notes || "").split(/\r?\n/).filter(x => x.trim()).forEach(n => { out += `\t${n.replace(/^\s*[-*]\s/, "").replace(/:\s*$/, ":\u200b")}\n`; });
      pts.filter(t => !t.sectionId || !LST(p.sections).some(s => s.id === t.sectionId)).forEach(t => { out += line(t, 1); });
      LST(p.sections).forEach(s => { const st = pts.filter(t => t.sectionId === s.id); if (!st.length) return; out += `\t${String(s.title || s.name || "Section").replace(/:\s*$/, "")}:\n` + st.map(t => line(t, 2)).join(""); });
    });
    return out;
  }

  /* ================================================================ OBSIDIAN VAULT (folder or ZIP of Markdown notes) */
  function frontmatter(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); if (!m) return { fm: null, body: text };
    const fm = Object.create(null); let key = null; // no prototype: a "__proto__:" line is an ordinary key (fuzzing)
    const unq = s => { s = s.trim(); return /^(["']).*\1$/.test(s) ? s.slice(1, -1).replace(s[0] === '"' ? /\\(["\\])/g : /\\(")/g, "$1") : s; };
    m[1].split(/\r?\n/).forEach(l => {
      const li = /^\s*-\s+(?!\s)(.*)$/.exec(l);
      if (li && key) { if (!Array.isArray(fm[key])) fm[key] = []; fm[key].push(unq(li[1])); return; }
      const kv = /^([A-Za-z0-9_\- ]+):\s*(?!\s)(.*)$/.exec(l); if (!kv) return;
      key = kv[1].trim(); const v = kv[2].trim();
      fm[key] = /^\[.*\]$/.test(v) ? v.slice(1, -1).split(",").map(unq).filter(Boolean) : v === "" ? [] : unq(v);
    });
    return { fm, body: text.slice(m[0].length) };
  }
  const arr = v => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
  /** A Tasks-plugin repeat ("every week", "every 2 days", "every weekday", weekday names; "when done" repeats from completion) as a Trellis repeat rule, or null. */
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
  /** The inline metadata of a checkbox line's text s: #tags, [key:: value] fields, Tasks-plugin emoji dates, repeat and priority.
   *  → {rawTags, meta, text (s without the metadata; #tags kept), bare (text without the #tags)} */
  function checkboxMeta(s) {
    const rawTags = []; s.replace(/(^|\s)#([^\s#.,;:!?()[\]{}"'`]+)/g, (x, sp, tg) => { if (!/^\d+$/.test(tg)) rawTags.push(tg); return x; });
    const meta = {};
    s = s.replace(/[[(]\s*([a-zA-Z]+)::\s*(?!\s)([^\])]*)[\])]/g, (x, k, v) => { meta[k.toLowerCase()] = v.trim(); return " "; });
    s = s.replace(/(📅|🗓️?|⏳|🛫|✅|➕|❌)️?\s*(\d{4}-\d{2}-\d{2})/gu, (x, e, d) => { meta[EMO[e.replace(/️/, "")] || "due"] = d; return " "; });
    s = s.replace(/🔁️?\s*([^📅🗓⏳🛫✅➕❌🔺⏫🔼🔽⏬#\n]+)/u, (x, r) => { meta.repeat = r.trim(); return " "; });
    s = s.replace(/(🔺|⏫|🔼|🔽|⏬)/gu, (x, e) => { meta.pri = PRI_EMO[e]; return " "; });
    s = s.replace(/(🆔|⛔)️?\s*\S+/gu, " ");
    const bare = s.replace(/(^|\s)#([^\s#.,;:!?()[\]{}"'`]+)/g, (x, sp, tg) => (/^\d+$/.test(tg) ? x : sp)).replace(/\s+/g, " ").trim();
    return { rawTags, meta, text: s, bare };
  }
  /** One TaskNotes file (a note whose frontmatter is the task) as a task of plan V.p: status, priority, dates, contexts, tags,
   *  project and estimate from the frontmatter; checkbox lines of the body become checklist items, the rest the notes. */
  function taskNote(V, f) {
    const { p, o, uri, base } = V;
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
    if (Number.isFinite(+fm.timeEstimate) && +fm.timeEstimate > 0) t.estimate = Math.round(+fm.timeEstimate);
    if (fm.dateCreated) t.createdAt = msOf(fm.dateCreated);
    const notes = [];
    f.body.split(/\r?\n/).forEach(l => { const c = /^\s*[-*+]\s+\[(.)\]\s+(?!\s)(.*)$/.exec(l); if (c) step(t, c[2], /[xX]/.test(c[1])); else notes.push(l); });
    t.notes = notes.join("\n").replace(/^\s*## Notes\s*\n/, "").trim();
  }
  /** The checkbox lines of one note as tasks of plan V.p (indented ones as subtasks; frontmatter and fenced code skipped).
   *  → how many lines the required tag V.req left out */
  function noteCheckboxes(V, f) {
    const { p, o, req, uri, projFor } = V; let filtered = 0;
    const fmTags = f.fm ? arr(f.fm.tags).concat(arr(f.fm.tag)).map(x => String(x).replace(/^#/, "")) : [];
    const lines = f.text.split(/\r?\n/); let fence = false; const stack = []; const seen = {}; let pr;
    const fmLines = f.fm ? (f.text.slice(0, f.text.length - f.body.length).match(/\n/g) || []).length : 0;
    lines.forEach((l, i) => {
      if (i < fmLines) return;
      if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; } if (fence) return;
      const m = /^(\s*)(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(?!\s)(.*)$/.exec(l); if (!m) return;
      const width = m[1].replace(/\t/g, "    ").length;
      const { rawTags, meta, text, bare } = checkboxMeta(m[3]);
      if (req && !rawTags.some(tg => tg === req || tg.startsWith(req + "/"))) { filtered++; return; }
      if (!bare) return;
      // o.keepTags (vault watching, like Mindwtr): the inline #tags stay visible in the title; the source id still
      // hashes the tag-free text so ids stay stable.
      const title = o.keepTags ? text.replace(/\s+/g, " ").trim() : bare;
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
    return filtered;
  }
  /** Obsidian vault files: Markdown checkboxes with #tags, Tasks-plugin dates and nesting, or TaskNotes files; each task gets an Open in Obsidian link. o {vault, group, requiredTag, keepTags, now}. → plan */
  function obsidian(files, o = {}) {
    const vault = o.vault || "Vault"; const group = o.group || "note"; const req = String(o.requiredTag || "").trim().replace(/^#/, "");
    const skip = path => /(^|\/)(\.obsidian|\.trash|node_modules|__MACOSX)(\/|$)/.test(path) || /(^|\/)\.[^/]/.test(path) || !/\.md$/i.test(path);
    const md = LST(files).map(f => ({ path: String(f.path || f.name || "").replace(/\\/g, "/").replace(/^\/+/, ""), text: String(f.text || "") })).filter(f => !skip(f.path) && f.text.length < 2e6);
    if (!md.length) return err("No Markdown notes found. Choose your vault folder (or a ZIP of it).");
    const parsed = md.map(f => Object.assign(f, frontmatter(f.text)));
    const isTN = f => f.fm && f.fm.status != null && (arr(f.fm.tags).map(x => String(x).toLowerCase()).includes("task") || f.fm.title != null) && !/(^|\/)(views?|templates?)\//i.test(f.path);
    const tnFiles = parsed.filter(isTN);
    const p = newPlan("obsidian");
    const uri = path => `obsidian://open?vault=${encodeURIComponent(wellFormed(vault))}&file=${encodeURIComponent(wellFormed(path.replace(/\.md$/i, "")))}`;
    const base = path => path.split("/").pop().replace(/\.md$/i, "");
    const projFor = path => group === "inbox" ? null : group === "folder" ? projectNamed(p, path.includes("/") ? path.split("/").slice(-2, -1)[0] : vault) : projectNamed(p, base(path));
    const V = { p, o, req, uri, base, projFor };
    if (tnFiles.length) {
      p.mapping = [["TaskNotes files (one task per note)", "Tasks"], ["status / priority", "Status / priority"], ["due / scheduled", "Due / start"], ["contexts", "Contexts"], ["tags (except “task”)", "Tags"], ["projects ([[Note]])", "Projects"], ["timeEstimate", "Estimate"], ["Checkbox lines in the body", "Checklist items"], ["Note body", "Notes"]];
      tnFiles.forEach(f => taskNote(V, f));
      const inline = parsed.filter(f => !isTN(f)).reduce((n, f) => n + (f.body.match(/^[ \t]*[-*+][ \t]+\[.\][ \t]+/gm) || []).length, 0);
      if (inline) p.warnings.push(`TaskNotes files were found, so ${plural(inline, "checkbox", "checkboxes")} in other notes ${inline === 1 ? "was" : "were"} not imported (like Mindwtr).`);
    } else {
      p.mapping = [["Checkboxes - [ ] / - [x]", "Tasks (open / completed)"], [group === "inbox" ? "All notes" : group === "folder" ? "Folders" : "Notes", group === "inbox" ? "Inbox" : "Projects"], ["Indented checkboxes", "Subtasks"], ["#tags (and frontmatter tags)", "Tags"], ["📅 / ⏳ / 🛫 dates (Tasks plugin), [due:: ]", "Due / planned / start"], ["⏫ 🔼 🔽 priority", "Priority"], ["🔁 repeat", "Repeat"], ["Source note + line", "Notes and an Open in Obsidian link"]];
      const filtered = parsed.reduce((n, f) => n + noteCheckboxes(V, f), 0);
      if (filtered) p.warnings.push(`${plural(filtered, "checkbox", "checkboxes")} without the required tag #${req} skipped.`);
      if (!p.tasks.length) return err(filtered ? `No checkboxes carry the required tag #${req}.` : "No tasks found. Trellis imports Markdown checkboxes (- [ ] task) and TaskNotes files.");
    }
    return finish(p);
  }

  /* ================================================================ detection */
  /** Whether o is an object with the key k (fuzzing: `in` threw on strings and numbers in record lists). */
  const has = (o, k) => !!o && typeof o === "object" && k in o;
  /** The export format of parsed JSON: vikunja, planka, wekan, trello, mstodo, taskwarrior or null. */
  function detectJSON(d) {
    if (!d || typeof d !== "object") return null;
    if (Array.isArray(d)) { if (d.length && d[0] && has(d[0], "title") && (has(d[0], "tasks")) && (has(d[0], "identifier") || has(d[0], "hex_color") || has(d[0], "parent_project_id") || has(d[0], "is_archived"))) return "vikunja"; if (d.length && d[0] && d[0].included) return "planka"; if (d.length && d[0] && d[0].displayName) return "mstodo"; const tw = TWQ(); return tw && tw.isTw(d) ? "taskwarrior" : null; }
    if (d.included && (d.included.cards || d.included.lists)) return "planka";
    if (Array.isArray(d.cards) && Array.isArray(d.lists)) { if (d.cards.some(c => has(c, "_id")) || Array.isArray(d.swimlanes)) return "wekan"; if (d.cards.some(c => has(c, "idList"))) return "trello"; if (d.cards.some(c => has(c, "listId"))) return "planka"; }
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
    if (r.freq === "week" && LST(r.byDay).length) return `${ev} ${r.interval > 1 ? r.interval + " weeks on " : ""}${r.byDay.map(d => WD[d]).join(", ")}`;
    if (r.freq === "month" && LST(r.byMonthDay).length) return `${ev} ${n ? n + "months on the " : ""}${r.byMonthDay.map(d => d === -1 ? "last day" : d + (d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th")).join(", ")}`;
    if (r.freq === "month" && r.nthWeekday) return `${ev} ${r.nthWeekday.n === -1 ? "last" : ["", "1st", "2nd", "3rd", "4th"][r.nthWeekday.n]} ${WD[r.nthWeekday.wd]}`;
    return `${ev} ${n}${unit}`;
  }
  const TD_HEAD = ["TYPE", "CONTENT", "DESCRIPTION", "PRIORITY", "INDENT", "AUTHOR", "RESPONSIBLE", "DATE", "DATE_LANG", "TIMEZONE", "DURATION", "DURATION_UNIT", "DEADLINE", "DEADLINE_LANG"];
  /** One Todoist CSV (Todoist "Export as a template" / "Import from template" format) for a project.
   *  opts.template: drop dates and assignees (a reusable template). Completed tasks are left out, as in Todoist. */
  function toTodoistCSV(project, tasks, opts = {}) {
    const open = LST(tasks).filter(t => !t.deletedAt && t.status !== "done" && t.status !== "archived");
    const ids = new Set(open.map(t => t.id));
    const kids = id => open.filter(t => LST(t.relations).some(r => r.kind === "parenttask" && r.taskId === id));
    const rows = [TD_HEAD];
    const dt = v => String(v || "").replace("T", " ");
    const row = (t, indent) => {
      const labels = LST(t.tags).concat(LST(t.contexts)).map(x => " @" + String(x).replace(/\s+/g, "_")).join("");
      const date = opts.template ? "" : t.recurrence ? ruleText(t.recurrence) + (String(t.planned || t.due || "").length > 10 ? " at " + String(t.planned || t.due).slice(11, 16) : "") + (t.planned || t.due ? " starting " + dt(t.planned || t.due).slice(0, 10) : "") : dt(t.planned || t.due);
      const deadline = opts.template || !t.planned || !t.due ? "" : dt(t.due).slice(0, 10);
      const pr = t.priority >= 4 ? 4 : t.priority === 3 ? 3 : t.priority === 2 ? 2 : 1;
      rows.push(["task", String(t.title || "").replace(/\s+/g, " ").trim() + labels, String(t.notes || ""), String(pr), String(indent), "", opts.template ? "" : t.assignee || "", date, date ? "en" : "", "", t.estimate ? String(t.estimate) : "", t.estimate ? "minute" : "", deadline, deadline ? "en" : ""]);
      LST(t.steps).filter(s => !s.done).forEach(s => rows.push(["task", String(s.text).replace(/\s+/g, " "), "", "1", String(Math.min(5, indent + 1)), "", "", "", "", "", "", "", "", ""]));
      kids(t.id).forEach(k => row(k, Math.min(4, indent + 1)));
    };
    const top = open.filter(t => !LST(t.relations).some(r => r.kind === "parenttask" && ids.has(r.taskId)));
    const secs = (project && project.sections) || [];
    top.filter(t => !t.sectionId || !secs.some(s => s.id === t.sectionId)).forEach(t => row(t, 1));
    secs.forEach(s => { const st = top.filter(t => t.sectionId === s.id); rows.push(new Array(TD_HEAD.length).fill("")); rows.push(["section", s.title || s.name || "Section"].concat(new Array(TD_HEAD.length - 2).fill(""))); st.forEach(t => row(t, 1)); });
    return IMP.toCSVText(rows);
  }
  const H = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  /** A date or date-time as "Mon d, yyyy hh:mm" for the HTML export. */
  const nice = v => { if (!v) return ""; const [d, tm] = String(v).split("T"); const [y, m, dd] = d.split("-").map(Number); return `${MON[m].slice(0, 3)} ${dd}, ${y}${tm ? " " + tm : ""}`; };
  /** Standalone printable HTML of the task list (areas → projects → sections → tasks with subtasks and checklists). */
  function toHTML(data, opts = {}) {
    const all = LST(data.tasks).filter(t => !t.deletedAt && (opts.includeDone || (t.status !== "done" && t.status !== "archived")));
    const ids = new Set(all.map(t => t.id));
    const kids = id => all.filter(t => LST(t.relations).some(r => r.kind === "parenttask" && r.taskId === id));
    const top = list => list.filter(t => !LST(t.relations).some(r => r.kind === "parenttask" && ids.has(r.taskId)));
    const PRI = ["", "Low", "Medium", "High", "Urgent", "Do now"];
    const li = t => {
      const isDone = t.status === "done" || t.status === "archived";
      const meta = [t.due && `Due ${nice(t.due)}`, t.planned && `Planned ${nice(t.planned)}`, t.start && `Starts ${nice(t.start)}`, t.priority && PRI[t.priority], t.starred && "★", t.status === "waiting" && `Waiting${t.assignee ? " for " + t.assignee : ""}`, t.status === "someday" && "Someday", t.estimate && `${t.estimate} min`]
        .filter(Boolean).map(H).concat(LST(t.contexts).map(c => `<span class="ctx">@${H(c)}</span>`), LST(t.tags).map(x => `<span class="tag">#${H(x)}</span>`));
      return `<li class="${isDone ? "done" : ""}"><span class="box">${isDone ? "☑" : "☐"}</span> <span class="t">${H(t.title)}</span>${meta.length ? ` <span class="meta">${meta.join(" · ")}</span>` : ""}${t.notes ? `<div class="notes">${H(t.notes).replace(/\r?\n/g, "<br>")}</div>` : ""}${LST(t.steps).length ? `<ul class="steps">${t.steps.map(s => `<li class="${s.done ? "done" : ""}"><span class="box">${s.done ? "☑" : "☐"}</span> ${H(s.text)}</li>`).join("")}</ul>` : ""}${kids(t.id).length ? `<ul>${kids(t.id).map(li).join("")}</ul>` : ""}</li>`;
    };
    const ul = list => `<ul class="tasks">${top(list).map(li).join("")}</ul>`;
    let body = "";
    const inbox = all.filter(t => !t.projectId && t.status === "inbox"); if (inbox.length) body += `<section><h2>Inbox</h2>${ul(inbox)}</section>`;
    const projects = LST(data.projects).filter(p => !p.deletedAt && (opts.includeDone || p.status !== "archived"));
    const areas = LST(data.areas).filter(a => !a.deletedAt);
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
    return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${H(title)}</title>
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


  return { vikunja, trello, wekan, planka, msTodo, ics, remindersCSV, taskpaper, obsidian, detectJSON, toTaskPaper, toHTML, toTodoistCSV, ruleText, htmlText, frontmatter, fnv, kit: { IMP, newPlan, projectNamed, section, task, finish, dateOf, fnv } }; // kit: js/io/outlook-tasks.js (Outlook Tasks CSV), js/io/clickup-csv.js
})();
if (typeof module !== "undefined") module.exports = ImportFormats;
