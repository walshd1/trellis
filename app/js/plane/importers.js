/* Plane-style importers and pull-request links (docs/benchmarks/FULL-PLANE.md group 9; prefix pli, strings plx.*). Plane is
 * AGPL-3.0: behaviour from its documentation only, no code copied.
 *   1. Jira, Linear and Asana exports (CSV or JSON: Jira's search JSON, Linear's issue list / GraphQL nodes, Asana's task
 *      list) → one project with workflow states, through mapping steps: source statuses → states, priorities → priority,
 *      labels (keep, rename or drop), users → people; parents become sub-items. Undo from the toast.
 *   2. GitHub pull requests and GitLab merge requests: a PR or MR whose title, description or branch names an item
 *      (WEB-12, by the project identifier) is linked to it (task.prs and a link), and its state (open / merged / closed)
 *      moves the item to the state chosen for it (project settings → Pull requests; project.prLink, the token stays on
 *      this device). The same fetch layer as the issue sources: plain REST with a bearer token, faked in tests.
 *   Slack: the sync server's daily digest also lists current cycles' progress and subscribed items updated in the last day
 *   (server/src/w10-int.js); message actions and unfurls need a Slack app and are not built.
 * Tests: test/plane-import.test.js (pure), test/plane-b.smoke.js (PLB-9x). */
"use strict";
const PLI = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const H = {};
  const { list: LST, text: txt } = SJ; // a list / text field of untrusted JSON (anything else as [] / "")
  // dup-ok: Node-required (test/plane-import.test.js), the pure part runs without core.js
  const lc = s => String(s == null ? "" : s).trim().toLowerCase();
  /** A date value (ISO text or anything Date reads) as "YYYY-MM-DD", or null. */
  const day = v => { if (!v) return null; const s = String(v).trim(); const m = s.match(/^(\d{4}-\d{2}-\d{2})/); if (m) return m[1]; const d = new Date(s); return isNaN(d) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  /** Plain text of a Jira description (Atlassian Document Format nodes, or a string); paragraphs and headings end lines. */
  const adf = (n, d = 0) => (!n || d > 100 ? "" : typeof n === "string" ? n : typeof n !== "object" ? "" : Array.isArray(n) ? n.map(k => adf(k, d + 1)).join("") : n.type === "text" ? txt(n.text) : (n.content ? adf(n.content, d + 1) : "") + (n.type === "paragraph" || n.type === "heading" ? "\n" : "")); // fuzzing: text that was not a string
  /** A status name → the state group it most likely belongs to. */
  function guessGroup(name, category) {
    const c = lc(category), n = lc(name);
    if (/cancel|won.?t|duplicate|declin|reject/.test(n) || c === "canceled" || c === "cancelled") return "cancelled";
    if (c === "done" || c === "completed" || /^(done|closed|resolved|complete|completed|shipped|released)$/.test(n)) return "completed";
    if (c === "indeterminate" || c === "started" || /progress|doing|review|testing|qa|active|started/.test(n)) return "started";
    if (c === "backlog" || c === "triage" || /backlog|icebox|someday|triage/.test(n)) return "backlog";
    return "unstarted";
  }
  const PRIO = { highest: 4, blocker: 5, critical: 5, urgent: 4, high: 3, medium: 2, normal: 2, low: 1, lowest: 1, minor: 1, trivial: 1, "no priority": 0, none: 0, "": 0 };
  /** A priority as a number: numbers as they are, names from PRIO (own keys only), "p0"…"p5" / "0"…"5", anything else 0. */
  const guessPrio = v => (v == null ? 0 : typeof v === "number" ? v : Object.prototype.hasOwnProperty.call(PRIO, lc(v)) ? PRIO[lc(v)] : /^p?[0-5]$/i.test(String(v).trim()) ? +String(v).trim().replace(/^p/i, "") : 0);
  /** A CSV export as {head, data} (header trimmed, empty rows dropped), parsed with parse (Importers.parseCSV). */
  const csvRows = (text, parse) => { const rows = parse(text); const head = LST(rows[0]).map(h => String(h).trim()); return { head, data: rows.slice(1).filter(r => r.some(x => String(x || "").trim())) }; };
  const col = (head, ...names) => { for (const n of names) { const i = head.findIndex(h => lc(h) === lc(n)); if (i >= 0) return i; } return -1; };
  const cols = (head, name) => head.map((h, i) => (lc(h) === lc(name) ? i : -1)).filter(i => i >= 0);
  const cell = (r, i) => (i >= 0 ? String(r[i] == null ? "" : r[i]).trim() : "");

  /** Which tool an export comes from: "jira" | "linear" | "asana" | null. text: the file's text. */
  function detect(text) {
    const t = String(text || "").replace(/^﻿/, "").trim();
    if (t[0] === "{" || t[0] === "[") {
      const j = SJ.or(t, undefined); if (j === undefined) return null;
      const arr = Array.isArray(j) ? j : j.issues || (j.data && (j.data.issues ? j.data.issues.nodes : Array.isArray(j.data) ? j.data : null)) || j.nodes || null;
      const x = Array.isArray(arr) ? arr[0] : null; if (!x || typeof x !== "object") return null;
      if (x.fields && (x.key || x.fields.summary)) return "jira";
      if (x.identifier || (x.state && x.state.type)) return "linear";
      if (x.gid || "completed" in x || x.resource_type === "task") return "asana";
      return null;
    }
    const head = lc(t.split(/\r?\n/)[0]);
    if (/issue key|summary/.test(head) && /status/.test(head)) return "jira";
    if (/(^|,)"?id"?,/.test(head) && /title/.test(head) && /status/.test(head)) return "linear";
    if (/task id/.test(head) && /name/.test(head)) return "asana";
    return null;
  }
  /** A JSON value as an object ({} for anything else: null, text, lists). */
  const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  /** A list of records: only the objects of an array (fuzzing: null and text items crashed the readers). */
  const recs = v => LST(v).filter(x => x && typeof x === "object" && !Array.isArray(x));
  /** A parsed JSON item with every field of the type the later steps expect (strings, a list of label strings, a priority
   *  that is text or a number). */
  const item = x => {
    for (const k of ["key", "title", "status", "category", "assignee", "parent", "type", "project"]) x[k] = txt(x[k]);
    return Object.assign(x, { notes: txt(x.notes).trim(), priority: typeof x.priority === "number" && isFinite(x.priority) ? x.priority : txt(x.priority), labels: LST(x.labels).map(txt).filter(Boolean), created: Number.isFinite(x.created) ? x.created : null });
  };
  /** Normalized items: {key, title, notes, status, category, priority, labels, assignee, due, start, created, done, parent, type, url}. */
  function parse(text, kind, csvParse) {
    const t = String(text || "").replace(/^﻿/, "").trim();
    const isJson = t[0] === "{" || t[0] === "[";
    const out = [];
    if (isJson) {
      const pr = SJ.parse(t); if (!pr.ok) throw new Error(pr.error.message); const j = pr.value;
      if (kind === "jira") recs(Array.isArray(j) ? j : j.issues).forEach(x => { const f = x.fields || {}; out.push({ key: x.key || x.id, title: f.summary || "", notes: adf(f.description).trim(), status: obj(f.status).name || "", category: (obj(f.status).statusCategory || {}).key || "", priority: obj(f.priority).name || "", labels: LST(f.labels), assignee: obj(f.assignee).displayName || "", due: day(f.duedate), start: day(f.customfield_start || f.startdate), created: f.created ? Date.parse(f.created) : null, done: (obj(f.status).statusCategory || {}).key === "done", parent: obj(f.parent).key || "", type: obj(f.issuetype).name || "", project: obj(f.project).name || "" }); });
      if (kind === "linear") { const arr = recs(Array.isArray(j) ? j : j.nodes || (j.data && obj(j.data.issues || (j.data.viewer && j.data.viewer.assignedIssues)).nodes) || j.issues); arr.forEach(x => out.push({ key: x.identifier || x.id, title: x.title || "", notes: x.description || "", status: obj(x.state).name || x.status || "", category: obj(x.state).type || "", priority: typeof x.priority === "number" ? [0, 4, 3, 2, 1][x.priority] || 0 : x.priorityLabel || x.priority || "", labels: LST(obj(x.labels).nodes || x.labels).map(l => (typeof l === "string" ? l : obj(l).name)), assignee: obj(x.assignee).name || obj(x.assignee).displayName || "", due: day(x.dueDate), start: null, created: x.createdAt ? Date.parse(x.createdAt) : null, done: obj(x.state).type === "completed", parent: obj(x.parent).identifier || "", type: "", project: obj(x.team).name || obj(x.project).name || "" })); }
      if (kind === "asana") recs(Array.isArray(j) ? j : j.data).forEach(x => out.push({ key: x.gid, title: x.name || "", notes: x.notes || "", status: obj(LST(x.memberships)[0]).section ? obj(x.memberships[0].section).name : x.completed ? "Completed" : "Open", category: x.completed ? "done" : "", priority: obj(recs(x.custom_fields).find(c => /priority/i.test(c.name || ""))).display_value || "", labels: LST(x.tags).map(g => obj(g).name || g), assignee: obj(x.assignee).name || "", due: day(x.due_on || x.due_at), start: day(x.start_on), created: x.created_at ? Date.parse(x.created_at) : null, done: !!x.completed, parent: obj(x.parent).gid || "", type: "", project: obj(LST(x.projects)[0]).name || "" }));
      return out.map(item);
    }
    const { head, data } = csvRows(t, csvParse);
    if (kind === "jira") {
      const c = { key: col(head, "Issue key"), title: col(head, "Summary"), notes: col(head, "Description"), status: col(head, "Status"), cat: col(head, "Status Category"), prio: col(head, "Priority"), asg: col(head, "Assignee"), due: col(head, "Due date", "Due Date"), start: col(head, "Start date"), created: col(head, "Created"), parent: col(head, "Parent", "Parent key", "Parent id"), type: col(head, "Issue Type"), proj: col(head, "Project name") };
      const labs = cols(head, "Labels");
      data.forEach(r => out.push({ key: cell(r, c.key), title: cell(r, c.title), notes: cell(r, c.notes), status: cell(r, c.status), category: lc(cell(r, c.cat)) === "done" ? "done" : lc(cell(r, c.cat)) === "in progress" ? "indeterminate" : "", priority: cell(r, c.prio), labels: labs.map(i => cell(r, i)).filter(Boolean), assignee: cell(r, c.asg), due: day(cell(r, c.due)), start: day(cell(r, c.start)), created: Date.parse(cell(r, c.created)) || null, done: false, parent: cell(r, c.parent), type: cell(r, c.type), project: cell(r, c.proj) }));
    } else if (kind === "linear") {
      const c = { key: col(head, "ID"), title: col(head, "Title"), notes: col(head, "Description"), status: col(head, "Status"), prio: col(head, "Priority"), asg: col(head, "Assignee"), labels: col(head, "Labels"), due: col(head, "Due Date"), created: col(head, "Created"), done: col(head, "Completed"), parent: col(head, "Parent issue"), proj: col(head, "Team") };
      data.forEach(r => out.push({ key: cell(r, c.key), title: cell(r, c.title), notes: cell(r, c.notes), status: cell(r, c.status), category: cell(r, c.done) ? "completed" : "", priority: cell(r, c.prio), labels: cell(r, c.labels).split(",").map(x => x.trim()).filter(Boolean), assignee: cell(r, c.asg), due: day(cell(r, c.due)), start: null, created: Date.parse(cell(r, c.created)) || null, done: !!cell(r, c.done), parent: cell(r, c.parent), type: "", project: cell(r, c.proj) }));
    } else {
      const c = { key: col(head, "Task ID"), title: col(head, "Name"), notes: col(head, "Notes"), section: col(head, "Section/Column"), done: col(head, "Completed At"), asg: col(head, "Assignee"), due: col(head, "Due Date"), start: col(head, "Start Date"), created: col(head, "Created At"), tags: col(head, "Tags"), parent: col(head, "Parent task"), prio: col(head, "Priority"), proj: col(head, "Projects") };
      data.forEach(r => out.push({ key: cell(r, c.key), title: cell(r, c.title), notes: cell(r, c.notes), status: cell(r, c.done) ? "Completed" : cell(r, c.section) || "Open", category: cell(r, c.done) ? "done" : "", priority: cell(r, c.prio), labels: cell(r, c.tags).split(",").map(x => x.trim()).filter(Boolean), assignee: cell(r, c.asg), due: day(cell(r, c.due)), start: day(cell(r, c.start)), created: Date.parse(cell(r, c.created)) || null, done: !!cell(r, c.done), parent: cell(r, c.parent), type: "", project: cell(r, c.proj) }));
    }
    return out.filter(x => x.title);
  }
  /** Default mapping for the steps: {states: {status: {group, name}}, priorities: {source: 0..5}, labels: {label: name | ""}, users: {user: person | ""}}. */
  function defaultMapping(items) {
    const m = { states: Object.create(null), priorities: Object.create(null), labels: Object.create(null), users: Object.create(null) }; // no prototype: a status or label named "constructor" is an ordinary key (fuzzing)
    items.forEach(x => {
      if (x.status && !m.states[x.status]) m.states[x.status] = { group: x.done && !/cancel/i.test(x.status) ? "completed" : guessGroup(x.status, x.category), name: x.status };
      const pk = String(x.priority == null ? "" : x.priority); if (!(pk in m.priorities)) m.priorities[pk] = guessPrio(x.priority);
      x.labels.forEach(l => { if (!(l in m.labels)) m.labels[l] = lc(l).replace(/\s+/g, "-"); });
      if (x.assignee && !(x.assignee in m.users)) m.users[x.assignee] = x.assignee;
    });
    return m;
  }
  /** → {project: {name, states: [{name, group}]}, tasks: [{key, title, notes, state (name), priority, tags, assignee, due, start, createdAt, parent, done}]} */
  function buildPlan(items, mapping, opts = {}) {
    const states = []; const seen = new Set();
    Object.values(mapping.states).forEach(s => { const k = s.group + ":" + lc(s.name); if (!seen.has(k)) { seen.add(k); states.push({ name: s.name, group: s.group }); } });
    ["backlog", "unstarted", "started", "completed", "cancelled"].forEach(g => { if (!states.some(s => s.group === g)) states.push({ name: { backlog: "Backlog", unstarted: "Todo", started: "In Progress", completed: "Done", cancelled: "Cancelled" }[g], group: g }); });
    const tasks = items.map(x => {
      const st = mapping.states[x.status] || { group: x.done ? "completed" : "unstarted", name: x.done ? "Done" : "Todo" };
      const tags = x.labels.map(l => mapping.labels[l]).filter(Boolean);
      return { key: x.key, title: x.title.slice(0, 500), notes: x.notes, state: st.name, group: st.group, priority: mapping.priorities[String(x.priority == null ? "" : x.priority)] || 0, tags: [...new Set(tags)], assignee: (x.assignee && mapping.users[x.assignee]) || "", due: x.due, start: x.start, createdAt: x.created || null, parent: x.parent, ref: x.key };
    });
    return { project: { name: opts.name || items.map(x => x.project).find(Boolean) || "Imported", states }, tasks };
  }

  /* ---------------------------------------------------------------- pull requests */
  const KEY_RE = /\b([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,7})\b/g;
  /** Identifiers (WEB-12) named in a text, upper-cased. */
  const refsIn = text => { const out = new Set(); let m; KEY_RE.lastIndex = 0; while ((m = KEY_RE.exec(String(text || "")))) out.add(m[1].toUpperCase() + "-" + +m[2]); return [...out]; };
  /** GitHub pull requests as {provider, id, number, title, text, state, url, merged} (text: what KEY-n references are looked for in). */
  const normGithubPRs = list => (Array.isArray(list) ? list : []).map(p => ({ provider: "github", id: "gh" + (p.id || p.number), number: p.number, title: p.title || "", text: [p.title, p.body, p.head && p.head.ref].join(" "), state: p.merged_at ? "merged" : p.state === "closed" ? "closed" : "open", url: p.html_url || "" }));
  /** GitLab merge requests in the same shape as normGithubPRs. */
  const normGitlabMRs = list => (Array.isArray(list) ? list : []).map(p => ({ provider: "gitlab", id: "gl" + (p.id || p.iid), number: p.iid, title: p.title || "", text: [p.title, p.description, p.source_branch].join(" "), state: p.state === "merged" ? "merged" : p.state === "closed" ? "closed" : "open", url: p.web_url || "" }));
  /** [{taskId, pr}] for tasks of projects with an identifier whose KEY-n a PR names. */
  function planLinks(prs, tasks, projects) {
    const byKey = new Map(); tasks.forEach(t => { const p = projects[t.projectId]; if (p && p.identifier && t.num && !t.deletedAt) byKey.set(String(p.identifier).toUpperCase() + "-" + t.num, t); });
    const out = []; prs.forEach(pr => refsIn(pr.text).forEach(k => { const t = byKey.get(k); if (t) out.push({ taskId: t.id, pr }); }));
    return out;
  }
  const PR_PAGES = 10;
  /** Every PR / MR of a repository, newest updated first, page by page past the first 100 (at most PR_PAGES pages). */
  async function fetchPRs(cfg, token, fetchImpl) {
    const f = fetchImpl; const enc = encodeURIComponent; const out = [];
    for (let page = 1; page <= PR_PAGES; page++) {
      let r, list;
      if (cfg.provider === "gitlab") {
        const base = String(cfg.base || "https://gitlab.com").replace(/\/+$/, "").replace(/\/api\/v4$/, "");
        r = await f(`${base}/api/v4/projects/${enc(cfg.repo)}/merge_requests?state=all&per_page=100&order_by=updated_at&page=${page}`, { headers: { Authorization: "Bearer " + token } });
        if (!r.ok) throw new Error("GitLab answered " + r.status); list = await r.json(); out.push(...normGitlabMRs(list));
      } else {
        const base = String(cfg.base || "https://api.github.com").replace(/\/+$/, "");
        r = await f(`${base}/repos/${String(cfg.repo).split("/").map(enc).join("/")}/pulls?state=all&per_page=100&sort=updated&direction=desc&page=${page}`, { headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + token } });
        if (!r.ok) throw new Error("GitHub answered " + r.status); list = await r.json(); out.push(...normGithubPRs(list));
      }
      if (!Array.isArray(list) || list.length < 100) break;
    }
    return out;
  }
  Object.assign(H, { detect, parse, defaultMapping, buildPlan, guessGroup, guessPrio, refsIn, normGithubPRs, normGitlabMRs, planLinks, fetchPRs });
  if (!globalThis.document) return H;

  /* ======================================================================================== UI */
  const T = LXP("plx.");
  const P = Plane;
  H.fetchImpl = (u, o) => fetch(u, o);
  const st = () => (S.ui.pli = S.ui.pli || null);
  const KIND = { jira: "Jira", linear: "Linear", asana: "Asana" };
  const GROUP_NAMES = () => P.GROUPS.map(g => [g.key, T("sg." + g.key, g.label)]);
  /** The import wizard for the file in S.ui.pli: project name, the state, priority and people mappings and a preview. */
  function wizardHTML() {
    const w = S.ui.pli; if (!w) return "";
    const m = w.map; const sel = (cls, k, cur, opts) => `<select class="ctl sm" data-act-change="pli-map" data-k="${cls}" data-v="${esc(k)}" aria-label="${esc(k)}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const sec = (n, title, body) => `<section class="pli-step"><h3><span class="pli-n">${n}</span>${esc(title)}</h3>${body}</section>`;
    return `<div class="pli-wiz"><h2>${esc(T("importFrom", "Import from {tool}", { tool: KIND[w.kind] }))}</h2><p class="sub">${esc(T("importSub", "{count, plural, one {# work item} other {# work items}} in {file}. Check each step, then import.", { count: w.items.length, file: w.file }))}</p>
      ${sec(1, T("stepProject", "Project"), `<label class="lbl">${esc(T("projectName", "New project"))} <input class="ctl" data-act-change="pli-name" value="${esc(w.name)}"></label>`)}
      ${sec(2, T("stepStates", "States"), `<table class="tb pli-tb"><thead><tr><th>${esc(T("srcStatus", "{tool} status", { tool: KIND[w.kind] }))}</th><th>${esc(T("stateGroup", "State group"))}</th><th>${esc(T("stateName", "State"))}</th></tr></thead><tbody>${Object.entries(m.states).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${sel("stateGroup", k, v.group, GROUP_NAMES())}</td><td><input class="ctl sm" data-act-change="pli-map" data-k="stateName" data-v="${esc(k)}" value="${esc(v.name)}" aria-label="${esc(T("stateName", "State"))}"></td></tr>`).join("")}</tbody></table>`)}
      ${sec(3, T("stepPriorities", "Priorities"), `<table class="tb pli-tb"><tbody>${Object.entries(m.priorities).map(([k, v]) => `<tr><td>${esc(k || T("noPriority", "No priority"))}</td><td>${sel("prio", k, v, prioChoices().map(([n, l]) => [n, n ? l : T("noPriority", "No priority")]))}</td></tr>`).join("")}</tbody></table>`)}
      ${sec(4, T("stepLabels", "Labels"), Object.keys(m.labels).length ? `<table class="tb pli-tb"><tbody>${Object.entries(m.labels).map(([k, v]) => `<tr><td>${esc(k)}</td><td><input class="ctl sm" data-act-change="pli-map" data-k="label" data-v="${esc(k)}" value="${esc(v)}" placeholder="${esc(T("dropLabel", "Leave empty to drop it"))}" aria-label="${esc(k)}"></td></tr>`).join("")}</tbody></table>` : `<p class="muted">${esc(T("noLabels", "No labels in this file."))}</p>`)}
      ${sec(5, T("stepUsers", "People"), Object.keys(m.users).length ? `<table class="tb pli-tb"><tbody>${Object.entries(m.users).map(([k, v]) => `<tr><td>${esc(k)}</td><td><input class="ctl sm" list="pli-people" data-act-change="pli-map" data-k="user" data-v="${esc(k)}" value="${esc(v)}" placeholder="${esc(T("unassigned", "Leave empty: unassigned"))}" aria-label="${esc(k)}"></td></tr>`).join("")}</tbody></table><datalist id="pli-people">${LST(S.settings.people).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>` : `<p class="muted">${esc(T("noUsers", "No assignees in this file."))}</p>`)}
      <div class="row-btns"><button class="btn" data-act="pli-cancel">${esc(T("cancel", "Cancel"))}</button><button class="btn primary" data-act="pli-go">${esc(T("importN", "Import {count, plural, one {# item} other {# items}}", { count: w.items.length }))}</button></div></div>`;
  }
  const show = () => { openModal(wizardHTML()); };
  /** Start importing a Jira, Linear or Asana export (CSV or JSON): detect it, read its items and open the wizard; false (with a toast) when it can't be read. PLI.start */
  function start(text, file) {
    const kind = detect(text);
    if (!kind) { toast(T("notExport", "This doesn't look like a Jira, Linear or Asana export (CSV or JSON).")); return false; }
    let items; try { items = parse(text, kind, s => Importers.parseCSV(s)); } catch (e) { toast(T("badFile", "The file couldn't be read: {msg}", { msg: String(e.message || e) })); return false; }
    if (!items.length) { toast(T("noItems", "No work items yet.")); return false; }
    S.ui.pli = { kind, items, file, map: defaultMapping(items), name: items.map(x => x.project).find(Boolean) || KIND[kind] + " import" };
    show(); return true;
  }
  H.start = start;
  /** Create the project and its work items from the wizard's plan (states, priorities, labels, parents); one undo step. → the project or null */
  function apply() {
    const w = S.ui.pli; if (!w) return null; const plan = buildPlan(w.items, w.map, { name: w.name });
    const made = { tasks: [], project: null };
    Store.batch(() => {
      const p = createProject({ name: plan.project.name }); made.project = p.id;
      p.states = plan.project.states.map((s, i) => ({ id: newId(), name: s.name, group: s.group, color: P.groupInfo(s.group).color, seq: (i + 1) * 1000, isDefault: false }));
      (P.sortStates(p.states).find(s => s.group === "unstarted") || p.states[0]).isDefault = true; saveProject(p);
      const byKey = {};
      plan.tasks.forEach(x => {
        const sObj = p.states.find(s => s.name === x.state && s.group === x.group) || p.states.find(s => s.group === x.group);
        const f = { title: x.title, notes: x.notes || "", projectId: p.id, status: P.groupToStatus(x.group) === "cancelled" ? "next" : P.groupToStatus(x.group), priority: x.priority, tags: x.tags.map(ensureTag), due: x.due || null, start: x.start || null, importBatch: "pli" };
        if (x.assignee) { ensurePerson(x.assignee); Object.assign(f, PLW.assigneeFields([x.assignee])); }
        const t = createTask(f); made.tasks.push(t.id); byKey[x.key] = t.id;
        const tt = S.tasks[t.id]; tt.state = sObj.id; if (x.createdAt) tt.createdAt = x.createdAt; tt.ext = { system: w.kind, ref: x.ref };
        if (x.group === "completed") { saveTask(tt); completeTask(t.id); } else if (x.group === "cancelled") { Object.assign(tt, { status: "done", cancelled: true, cancelledAt: Date.now(), archivedAt: null }); saveTask(tt); } else saveTask(tt);
      });
      plan.tasks.forEach(x => { if (x.parent && byKey[x.parent] && byKey[x.key]) relateTasks(byKey[x.parent], byKey[x.key], "subtask"); });
    });
    return made;
  }
  Object.assign(ACT, {
    "pli-map": el => { const w = S.ui.pli; if (!w) return; const k = el.dataset.v, kind = el.dataset.k; if (kind === "stateGroup") w.map.states[k].group = el.value; else if (kind === "stateName") w.map.states[k].name = el.value.trim() || k; else if (kind === "prio") w.map.priorities[k] = +el.value; else if (kind === "label") w.map.labels[k] = el.value.trim().replace(/^#/, ""); else if (kind === "user") w.map.users[k] = el.value.trim(); },
    "pli-name": el => { if (S.ui.pli) S.ui.pli.name = el.value.trim() || S.ui.pli.name; },
    "pli-cancel": () => { S.ui.pli = null; closeModal(); },
    "pli-go": () => {
      const made = apply(); S.ui.pli = null; closeModal(); if (!made) return;
      toast(T("imported", "Imported {count, plural, one {# item} other {# items}}", { count: made.tasks.length }), () => { made.tasks.forEach(id => { if (S.tasks[id]) purgeTask(id); }); const p = S.projects[made.project]; if (p) Store.delete("projects", p); render(); });
      go("project-" + made.project);
    },
    "pli-file": async el => { const f = el.files && el.files[0]; if (!f) return; let text; try { text = await TrellisInbound.fileText("import", f); } catch (e) { el.value = ""; toast(e.message); return; } el.value = ""; await Lazy.use("importers"); start(text, f.name); }, // CSV: Importers.parseCSV (js/io/importers.js)
  });
  /** Entry point on Settings → Import, beside the other importers. */
  AFTER.push(() => {
    const anchor = document.querySelector('input[type=file][data-do="imp-generic"]'); if (!anchor || document.querySelector("[data-pli-entry]")) return;
    const card = anchor.closest(".fl-card, .card, section, .fl-row, div");
    (card || anchor).insertAdjacentHTML("afterend", `<div class="card pli-entry" data-pli-entry><b>${esc(T("planeImport", "Jira, Linear or Asana"))}</b><p class="muted pl-small">${esc(T("planeImportSub", "A CSV or JSON export becomes a project with workflow states. You map statuses, priorities, labels and people before anything is added."))}</p><label class="btn sm">${ic("import") || ic("archive")}${esc(T("chooseFile", "Choose a file"))}<input type="file" accept=".csv,.json,text/csv,application/json" data-act-change="pli-file" hidden></label></div>`);
  });

  /* ---------------------------------------------------------------- pull requests: project settings, linking, panel */
  /* the token is sealed in the vault (js/security/secrets-and-allowlists.js, "plx:<project>"), never plain localStorage */
  const tokKey = pid => "plx:" + pid;
  /** The project's pull-request token: from the vault, or a plain copy an older version left (moved into the vault on read). */
  const getTok = pid => {
    const V = window.TrellisVault; const v = V && V.peek(tokKey(pid)); if (v) return v;
    let old = ""; try { old = localStorage.getItem("trellis-plx-pr-token:" + pid) || ""; if (old && V) { V.set(tokKey(pid), old); localStorage.removeItem("trellis-plx-pr-token:" + pid); } } catch (e) { /* no storage */ }
    return old;
  };
  P.psSections = P.psSections || [];
  P.psSections.push(p => {
    const c = p.prLink || { provider: "github", repo: "", base: "", map: {} }; const stl = P.projectStates(p.id);
    const stOpts = cur => `<option value="">${esc(T("noChange", "Don't change"))}</option>${(stl ? P.sortStates(stl) : []).map(s => `<option value="${esc(s.id)}" ${cur === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}`;
    return `<section class="pli-pr"><h3>${esc(T("pullRequests", "Pull requests"))}</h3><p class="muted pl-small">${esc(T("prSub", "A pull request (GitHub) or merge request (GitLab) that names an item, like {key}-12, in its title, description or branch is linked to it, and its state can move the item.", { key: p.identifier || "KEY" }))}</p>
      ${p.identifier ? "" : `<p class="pl-err">${esc(T("needIdent", "Give the project an identifier (Edit project) first."))}</p>`}
      <div class="pl-2col"><label>${esc(T("provider", "Service"))}<select class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="provider"><option value="github" ${c.provider === "github" ? "selected" : ""}>GitHub</option><option value="gitlab" ${c.provider === "gitlab" ? "selected" : ""}>GitLab</option></select></label>
      <label>${esc(T("repo", "Repository (owner/name or group/project)"))}<input class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="repo" value="${esc(c.repo)}"></label></div>
      <div class="pl-2col"><label>${esc(T("server", "Server address (self-hosted)"))}<input class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="base" value="${esc(c.base || "")}" placeholder="https://api.github.com"></label>
      <label>${esc(T("token", "Access token (kept on this device)"))}<input class="ctl sm" type="password" data-act-change="pli-tok" data-pid="${esc(p.id)}" value="${esc(getTok(p.id))}" autocomplete="off"></label></div>
      ${stl ? `<div class="pli-map">${[["open", T("pr.open", "Opened")], ["merged", T("pr.merged", "Merged")], ["closed", T("pr.closed", "Closed")]].map(([k, l]) => `<label class="lbl">${esc(l)} → <select class="ctl sm" data-act-change="pli-pr-map" data-pid="${esc(p.id)}" data-k="${k}">${stOpts((c.map || {})[k] || "")}</select></label>`).join("")}</div>` : `<p class="muted pl-small">${esc(T("prNoStates", "Turn on workflow states to move items when a pull request changes."))}</p>`}
      <button class="btn sm" data-act="pli-pr-run" data-pid="${esc(p.id)}">${esc(T("linkNow", "Link pull requests now"))}</button>${(l => (l ? `<p class="muted pl-small pli-last" role="status">${esc(T("prLast", "Checked {when}: {n} pull requests.", { when: new Date(l.at).toLocaleString(), n: l.prs }))}${l.err ? ` <span class="pl-err">${esc(l.err)}</span>` : ""}</p>` : `<p class="muted pl-small">${esc(T("prAuto", "Checked again every 15 minutes while Trellis is open."))}</p>`))(getLast(p.id))}</section>`;
  });
  const prCfg = p => (p.prLink = Object.assign({ provider: "github", repo: "", base: "", map: {} }, p.prLink));
  /** Link PRs to items and move states. Returns {linked, moved}. */
  async function runLinks(pid) {
    const p = S.projects[pid]; if (!p || !p.prLink || !p.prLink.repo) throw new Error(T("needRepo", "Set the repository first."));
    const srv = H.viaServer ? await H.viaServer() : null; // the user's sync server fetches it (SSRF-safe, no CORS limits) when there is one
    const prs = srv ? ((await (await srv.post("/v1/integrations/prs", { provider: p.prLink.provider, repo: p.prLink.repo, base: p.prLink.base || "", token: getTok(pid) })).json()).items || []) : await fetchPRs(p.prLink, getTok(pid), H.fetchImpl);
    const links = planLinks(prs, all().filter(t => t.projectId === pid), S.projects);
    let linked = 0, moved = 0;
    Store.batch(() => links.forEach(({ taskId, pr }) => {
      const t = S.tasks[taskId]; if (!t) return; const prev = LST(t.prs).find(x => x.id === pr.id);
      const rec = { id: pr.id, provider: pr.provider, number: pr.number, title: pr.title, state: pr.state, url: pr.url };
      const prsNew = LST(t.prs).filter(x => x.id !== pr.id).concat([rec]);
      const linksNew = LST(t.links).some(l => l.url === pr.url) ? t.links : LST(t.links).concat([{ id: newId(), title: `${pr.provider === "gitlab" ? "!" : "#"}${pr.number} ${pr.title}`, url: pr.url }]);
      if (!prev) linked++;
      updateTask(t.id, { prs: prsNew, links: linksNew });
      const target = (p.prLink.map || {})[pr.state];
      if (target && (!prev || prev.state !== pr.state) && t.state !== target) { P.setTaskState(t.id, target); moved++; }
    }));
    setLast(pid, { at: Date.now(), prs: prs.length, err: "" });
    return { linked, moved, prs: prs.length };
  }
  H.runLinks = runLinks;
  /* the last run per project (this device), shown in project settings; every 15 minutes while the app is open */
  const lastKey = pid => "trellis-plx-pr-last:" + pid;
  const getLast = pid => { try { return SJ.or(localStorage.getItem(lastKey(pid)), null); } catch (e) { return null; } };
  const setLast = (pid, v) => { try { localStorage.setItem(lastKey(pid), JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  H.getLast = getLast;
  /** The pull-request timer: for each active project with a linked repository and a token, link its pull requests (runLinks) at most every 15 minutes; an error is kept per project. */
  async function autoRun() {
    for (const p of activeProjects()) {
      if (!p.prLink || !p.prLink.repo || !getTok(p.id)) continue; const last = getLast(p.id);
      if (last && Date.now() - last.at < 15 * 60000) continue;
      try { await runLinks(p.id); } catch (e) { setLast(p.id, { at: Date.now(), prs: 0, err: String(e.message || e).slice(0, 200) }); }
    }
  }
  H.autoRun = autoRun;
  setInterval(() => { if (S.ready && document.visibilityState !== "hidden") autoRun().catch(() => {}); }, 60000);
  Object.assign(ACT, {
    "pli-pr": el => { const p = S.projects[el.dataset.pid]; if (!p) return; prCfg(p)[el.dataset.k] = el.value.trim(); saveProject(p); },
    "pli-pr-map": el => { const p = S.projects[el.dataset.pid]; if (!p) return; const c = prCfg(p); c.map = Object.assign({}, c.map, { [el.dataset.k]: el.value || undefined }); saveProject(p); },
    "pli-tok": el => { if (!window.TrellisVault) return toast(T("noStorage", "This device can't keep the token.")); TrellisVault.set(tokKey(el.dataset.pid), el.value || null); },
    "pli-pr-run": async el => { try { const r = await runLinks(el.dataset.pid); toast(T("linkedN", "Checked {prs} pull requests: {linked} newly linked, {moved} items moved.", r)); render(); } catch (e) { toast(String(e.message || e)); } },
  });
  DRAWER_SECTIONS.push(t => (LST(t.prs).length ? `<div class="pli-dr"><div class="section-t">${esc(T("pullRequests", "Pull requests"))}</div><div class="hstack pl-wrap">${t.prs.map(pr => `<a class="chip pli-prc pli-${esc(pr.state)}" href="${esc(/^https?:\/\//.test(pr.url) ? pr.url : "#")}" target="_blank" rel="noopener">${pr.provider === "gitlab" ? "!" : "#"}${esc(pr.number)} ${esc(pr.title.slice(0, 60))} · ${esc({ open: T("pr.open", "Opened"), merged: T("pr.merged", "Merged"), closed: T("pr.closed", "Closed") }[pr.state] || pr.state)}</a>`).join("")}</div></div>` : ""));

  addStyle(`
  .pli-wiz{display:flex;flex-direction:column;gap:10px}
  .pli-step h3{display:flex;align-items:center;gap:8px;margin:6px 0}
  .pli-n{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font-size:12px}
  .pli-tb td{padding:3px 6px}
  .pli-entry{margin:10px 0;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
  .pli-map{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
  .pli-pr .pl-2col{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:8px}
  .pli-pr .pl-2col .ctl{width:100%;min-width:0;max-width:100%;box-sizing:border-box}
  .plt-type input.ctl{max-width:100%}
  .pli-merged{border-color:#8b5cf6}
  .pli-closed{opacity:.7}
  `);
  return H;
})();
try { module.exports = PLI; } catch (e) { /* browser */ }
// Pull requests through the sync server, when there is one (browser only)
if (globalThis.document) PLI.viaServer = async () => { const srv = await DX.server(); return srv ? { post: (path, body) => fetch(srv.base + path, { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => { if (!r.ok) return r.json().catch(() => ({})).then(j => { throw new Error(j.error || "HTTP " + r.status); }); return r; }) } : null; };
