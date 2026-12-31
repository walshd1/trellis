/* Fixture for app/test/html-tag.smoke.js (HT-82): js/integrations/jira-omni.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Trellis integrations: Jira (through the viewer's Atlassian connector in claude.ai, MCP tools JIRA_TOOLS), OpenProject CSV
 * (import and export), OmniFocus CSV / JSON and OmniPlan CSV imports. Written from public documentation (behaviour) only.
 * Pure logic is Integrations.pure (unit-tested in Node: test/integrations.test.js); the UI half runs only in the page.
 * The "connectors" Lazy group: loaded on first use by js/integrations/connectors.js, which keeps the start-up stubs (the jira
 * route and sidebar entry, the completion hooks, integrationDrawerHTML) and, in Node, re-exports this module.
 * Registers (once loaded): BODY jira; ACT jira-*, integrations, op-base, op-base-preview, op-export.
 * Settings written: jira, openproject, areas. Tests: test/integrations.smoke.js, test/integrations-extra.smoke.js,
 * test/features.smoke.js. */
const Integrations = (() => {
  "use strict";
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const IMP = typeof Importers !== "undefined" ? Importers : (typeof require === "function" ? require("../io/importers.js") : null);
  const ATLASSIAN = "Atlassian";
  const { list: LST, text: txt } = SJ; // a list / text field of untrusted JSON (anything else as [] / "")
  const JIRA_TOOLS = ["getAccessibleAtlassianResources", "getVisibleJiraProjects", "searchJiraIssuesUsingJql", "getJiraIssue", "createJiraIssue", "editJiraIssue", "getTransitionsForJiraIssue", "transitionJiraIssue", "addCommentToJiraIssue"];
  const JQL_DEFAULT = "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC";

  /* ================================================================ pure helpers */
  const nk = s => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9%#]+/g, "");
  const hn = s => String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " ");
  // split + trim, not /\s*:\s*/: that regex is quadratic on a long run of spaces without a colon (fuzzing: 70 000 spaces, 5 s)
  const colons = s => s.split(":").map(x => x.trim()).join("/");
  const tagify = s => colons(String(s || "").trim().toLowerCase().replace(/^[#@]/, "")).replace(/\s+/g, "-");
  const uniq = a => [...new Set(a.filter(Boolean))];
  /** FNV-1a hash of a string as 8 hex digits (stable external ids for imported rows; not lib/sync-merge.js's base-36 form). */
  function fnv(str) { let h = 0x811c9dc5; str = String(str || ""); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
  const truthy = v => /^(1|true|yes|y|x|flagged|✓)$/i.test(String(v == null ? "" : v).trim());

  /** Decode file bytes: UTF-8 (BOM stripped) or UTF-16 LE/BE (BOM FF FE / FE FF, or zero-byte heuristic). */
  function decodeBytes(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input && input.buffer ? input.buffer.slice(input.byteOffset || 0, (input.byteOffset || 0) + input.byteLength) : input);
    let enc = "utf-8", start = 0;
    if (b[0] === 0xff && b[1] === 0xfe) { enc = "utf-16le"; start = 2; }
    else if (b[0] === 0xfe && b[1] === 0xff) { enc = "utf-16be"; start = 2; }
    else if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) start = 3;
    else if (b.length >= 4) {
      let oddZero = 0, evenZero = 0; const n = Math.min(b.length, 400);
      for (let i = 0; i < n; i++) if (b[i] === 0) { if (i % 2) oddZero++; else evenZero++; }
      if (oddZero > n / 4 && evenZero === 0) enc = "utf-16le"; else if (evenZero > n / 4 && oddZero === 0) enc = "utf-16be";
    }
    if (enc === "utf-8") {
      if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(b.subarray(start));
      return Buffer.from(b.subarray(start)).toString("utf8");
    }
    let s = ""; const chunk = [];
    for (let i = start; i + 1 < b.length; i += 2) {
      chunk.push(enc === "utf-16le" ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
      if (chunk.length >= 8192) { s += String.fromCharCode.apply(null, chunk); chunk.length = 0; }
    }
    return s + String.fromCharCode.apply(null, chunk);
  }

  /** Durations → minutes. "2.5 h", "PT2H30M", "2h 30m", "1:30", "3 days", "1w 2d", "45m", "2d?" (OmniPlan estimate).
   *  opts.bareUnit: unit of a bare number ("h" default, "m", "d"); opts.hoursPerDay (8), opts.daysPerWeek (5). */
  function parseDuration(raw, opts = {}) {
    if (raw == null) return null;
    let s = String(raw).trim().toLowerCase().replace(/\?$/, "").trim();
    if (!s || s === "-") return null;
    const hpd = opts.hoursPerDay || 8, dpw = opts.daysPerWeek || 5;
    let m = /^([+-])?p(?:(\d+(?:[.,]\d+)?)w)?(?:(\d+(?:[.,]\d+)?)d)?(?:t(?:(\d+(?:[.,]\d+)?)h)?(?:(\d+(?:[.,]\d+)?)m)?(?:(\d+(?:[.,]\d+)?)s)?)?$/.exec(s);
    if (m && s !== "p" && s !== "pt") {
      const f = x => +(String(x || 0).replace(",", "."));
      return Math.round(f(m[2]) * 10080 + f(m[3]) * 1440 + f(m[4]) * 60 + f(m[5]) + f(m[6]) / 60);
    }
    if ((m = /^(\d+):(\d{2})(?::\d{2})?$/.exec(s))) return +m[1] * 60 + +m[2];
    if (/^\d+(?:[.,]\d+)?$/.test(s)) {
      const n = +s.replace(",", ".");
      const u = opts.bareUnit || "h";
      return Math.round(u === "m" ? n : u === "d" ? n * hpd * 60 : n * 60);
    }
    const re = /(\d+(?:[.,]\d+)?)\s*(e?)(weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
    let total = 0, any = false, rest = s;
    while ((m = re.exec(s))) {
      any = true; const n = +m[1].replace(",", "."); const el = !!m[2]; const u = m[3][0];
      total += u === "w" ? n * (el ? 10080 : dpw * hpd * 60) : u === "d" ? n * (el ? 1440 : hpd * 60) : u === "h" ? n * 60 : u === "m" ? n : n / 60;
      rest = rest.replace(m[0], " ");
    }
    if (!any || rest.replace(/\band\b|[\s,+]/g, "") !== "") return null;
    return Math.round(total);
  }
  /** A percentage cell ("40", "40%", "0,4") → 0..100, or null when empty or not a number. */
  function parsePercent(raw) {
    if (raw == null || String(raw).trim() === "") return null;
    const s = String(raw).trim().replace(/^%\s*|\s*%$/g, "").replace(/,/, ".");
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    let n = +s; if (n > 0 && n <= 1 && /\./.test(s) && !/%/.test(String(raw))) n = n * 100;
    return Math.max(0, Math.min(100, Math.round(n)));
  }
  /** Guess the numeric date order of a column: a first part > 12 means DMY, a second part > 12 means MDY. */
  function detectOrder(values, fallback = "MDY") {
    let dmy = 0, mdy = 0, dots = 0;
    for (const v of values) {
      const m = /^(?:[a-z]{3,9},?\s+)?(\d{1,2})([\/.\-])(\d{1,2})\2(\d{2,4})/i.exec(String(v || "").trim()); if (!m) continue;
      if (m[2] === ".") dots++;
      if (+m[1] > 12) dmy++; else if (+m[3] > 12) mdy++;
    }
    return dmy > mdy ? "DMY" : mdy > dmy ? "MDY" : dots ? "DMY" : fallback;
  }
  /** A date cell in the given day order (DMY / MDY / YMD, weekday names and times allowed) → "YYYY-MM-DD" or null. */
  function pdate(raw, order) {
    if (raw == null) return null;
    let s = String(raw).trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+(?=\d)/i, "");
    if (!s || s === "-") return null;
    const r = IMP.parseDate(s, order || "MDY");
    if (!r) return null;
    return r.value;
  }

  /** Flatten Atlassian Document Format (or a plain string) into markdown-ish text. */
  function flattenADF(node) {
    if (node == null) return "";
    if (typeof node === "string") {
      const t = node.trim();
      if (t.startsWith("{") && /"type"\s*:\s*"doc"/.test(t)) { const r = SJ.parse(t, { maxBytes: 16777216, maxDepth: 64 }); return r.ok ? flattenADF(r.value) : node; }
      return node;
    }
    if (typeof node !== "object") return String(node);
    const inline = n => {
      if (!n) return "";
      if (Array.isArray(n)) return n.map(inline).join("");
      switch (n.type) {
        case "text": return n.text || "";
        case "hardBreak": return "\n";
        case "mention": return (n.attrs && (n.attrs.text || (n.attrs.id ? "@" + n.attrs.id : ""))) || "";
        case "emoji": return (n.attrs && (n.attrs.text || n.attrs.shortName)) || "";
        case "inlineCard": case "blockCard": case "embedCard": return (n.attrs && n.attrs.url) || "";
        case "date": return n.attrs && n.attrs.timestamp ? new Date(+n.attrs.timestamp).toISOString().slice(0, 10) : "";
        case "status": return (n.attrs && n.attrs.text) || "";
        default: return inline(n.content);
      }
    };
    const block = (n, depth) => {
      if (!n) return [];
      const pad = "  ".repeat(depth);
      switch (n.type) {
        case "doc": return blocks(n.content, depth, "\n\n");
        case "paragraph": return [inline(n.content)];
        case "heading": return ["#".repeat(Math.min(6, (n.attrs && n.attrs.level) || 1)) + " " + inline(n.content)];
        case "bulletList": case "orderedList": case "taskList": {
          const out = []; let i = (n.attrs && n.attrs.order) || 1;
          LST(n.content).forEach(li => {
            const mark = n.type === "orderedList" ? `${i++}. ` : n.type === "taskList" ? (li.attrs && li.attrs.state === "DONE" ? "- [x] " : "- [ ] ") : "- ";
            if (li.type === "taskItem") { out.push(pad + mark + inline(li.content)); return; }
            const kids = li.content || []; let first = true;
            kids.forEach(k => {
              if (/List$/.test(k.type)) out.push(...block(k, depth + 1));
              else { const txt = block(k, 0).join("\n"); out.push(first ? pad + mark + txt : pad + "  " + txt); first = false; }
            });
          });
          return [out.join("\n")];
        }
        case "codeBlock": return ["```\n" + inline(n.content) + "\n```"];
        case "blockquote": return [blocks(n.content, 0, "\n").join("\n").split("\n").map(l => "> " + l).join("\n")];
        case "rule": return ["---"];
        case "table": return [LST(n.content).map(row => LST(row.content).map(c => blocks(c.content, 0, " ").join(" ").trim()).join(" | ")).join("\n")];
        case "panel": case "expand": case "nestedExpand": case "layoutSection": case "layoutColumn": case "mediaSingle": case "mediaGroup": return blocks(n.content, depth, "\n\n");
        case "media": return [];
        default: return n.content ? blocks(n.content, depth, "\n") : [inline(n)];
      }
    };
    const blocks = (arr, depth, sep) => { const out = LST(arr).map(k => block(k, depth).join("\n")).filter(x => x !== ""); return sep === "\n\n" ? [out.join("\n\n")] : out; };
    return block(node.type ? node : { type: "doc", content: Array.isArray(node) ? node : [] }, 0).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------------------------------------------------------------- Jira maps */
  const JIRA_PRIORITY = { highest: 4, high: 3, medium: 2, low: 1, lowest: 0 };
  const jiraPriority = name => { const k = String(name || "").trim().toLowerCase(); return k in JIRA_PRIORITY ? JIRA_PRIORITY[k] : undefined; };
  /** Jira status category → Trellis: done → completed; new/indeterminate → next. */
  const jiraStatusToTrellis = cat => cat === "done" ? "done" : "next";
  /** A Jira status → its category: "new", "indeterminate" or "done" (by category key or name, else by the status name). */
  function statusCategoryOf(status) {
    if (!status) return "new";
    const sc = status.statusCategory || status.category;
    const k = String((sc && (sc.key || sc.name)) || (typeof sc === "string" ? sc : "")).toLowerCase();
    if (k === "done" || k === "complete" || k === "completed") return "done";
    if (k === "indeterminate" || k === "in progress" || k === "inprogress") return "indeterminate";
    if (k === "new" || k === "to do" || k === "todo") return "new";
    const n = String(status.name || status).toLowerCase();
    if (/^(done|closed|resolved|complete|completed|cancel+ed|won'?t do)$/.test(n)) return "done";
    if (/progress|review|doing|testing/.test(n)) return "indeterminate";
    return "new";
  }
  /** JQL: restrict to the chosen projects, keep the user's clauses and ORDER BY. */
  function buildJql(jql, projectKeys) {
    let q = String(jql || "").trim() || JQL_DEFAULT;
    const keys = LST(projectKeys).filter(Boolean);
    if (!keys.length) return q;
    const m = /\s*\border\s+by\b[\s\S]*$/i.exec(q);
    const order = m ? m[0].trim() : ""; const where = (m ? q.slice(0, m.index) : q).trim();
    const pk = `project in (${keys.map(k => /^[A-Z][A-Z0-9_]*$/.test(k) ? k : JSON.stringify(k)).join(", ")})`;
    return (where ? `${pk} AND (${where})` : pk) + (order ? " " + order : "");
  }

  /* ---------------------------------------------------------------- argument matching */
  const SYN = {
    cloudId: ["cloudId", "cloud_id", "cloud", "siteId", "site"],
    jql: ["jql", "query", "jqlQuery"],
    issueIdOrKey: ["issueIdOrKey", "issueKey", "issueId", "issue_key", "key", "issue", "id"],
    projectKey: ["projectKey", "projectIdOrKey", "project_key", "project", "projectId"],
    issueTypeName: ["issueTypeName", "issueType", "issuetype", "issue_type", "type"],
    summary: ["summary", "title"],
    description: ["description", "descriptionText", "body"],
    fields: ["fields"],
    additionalFields: ["additional_fields", "additionalFields"],
    transitionId: ["transitionId", "transition", "transition_id"],
    commentBody: ["commentBody", "comment", "body", "text"],
    maxResults: ["maxResults", "max_results", "limit", "pageSize"],
    searchFields: ["fields"],
  };
  /** Match semantic values onto a tool's JSON-schema properties.
   *  → {ok, args, missing}: missing lists unmatched `essential` semantics and unfilled required properties. */
  function matchArgs(schema, wanted, essential = []) {
    const props = schema && typeof schema === "object" && schema.properties && typeof schema.properties === "object" ? schema.properties : null;
    const args = {}; const missing = [];
    if (!props || !Object.keys(props).length) {
      if (schema && schema.additionalProperties === false) { essential.forEach(e => { if (wanted[e] !== undefined) missing.push(e); }); return { ok: !missing.length, args, missing }; }
      Object.entries(wanted).forEach(([k, v]) => { if (v !== undefined) args[k === "searchFields" ? "fields" : k] = v; });
      return { ok: true, args, missing };
    }
    const used = new Set(); const names = Object.keys(props);
    for (const [sem, val] of Object.entries(wanted)) {
      if (val === undefined) continue;
      const cands = [sem, ...LST(SYN[sem])].map(nk);
      let prop = null;
      for (const c of cands) { prop = names.find(p => !used.has(p) && nk(p) === c); if (prop) break; }
      if (!prop) { if (essential.includes(sem)) missing.push(sem); continue; }
      used.add(prop); args[prop] = coerce(val, props[prop] || {}, sem);
    }
    (Array.isArray(schema.required) ? schema.required : []).forEach(r => { if (!(r in args) && !missing.includes(r)) missing.push(r); });
    return { ok: !missing.length, args, missing };
  }
  /** A value made to fit a tool's input schema property (object wrappers for names, arrays, numbers, strings). */
  function coerce(val, ps, sem) {
    const type = Array.isArray(ps.type) ? ps.type[0] : ps.type;
    if (type === "object" && (typeof val !== "object" || val === null)) {
      if (sem === "issueTypeName") return { name: String(val) };
      if (sem === "projectKey") return { key: String(val) };
      return { id: String(val) };
    }
    if (type === "array" && !Array.isArray(val)) return [val];
    if (type === "string" && typeof val === "number") return String(val);
    if ((type === "number" || type === "integer") && typeof val === "string" && /^\d+$/.test(val)) return +val;
    if (type === "string" && val && typeof val === "object") return JSON.stringify(val);
    return val;
  }

  /* ---------------------------------------------------------------- result parsing */
  function asData(p) { if (typeof p === "string") { const r = SJ.parse(p, { maxBytes: 16777216, maxDepth: 64 }); return r.ok ? r.value : p; } return p; }
  /** The list inside an MCP answer (the answer itself, or its first array under one of keys). → array */
  function extractList(payload, keys = ["issues", "values", "data", "results", "items", "resources", "sites", "projects", "transitions"]) {
    payload = asData(payload);
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    for (const k of keys) if (Array.isArray(payload[k])) return payload[k];
    for (const k of keys) if (payload[k] && typeof payload[k] === "object") { const r = extractList(payload[k], keys); if (r.length) return r; }
    for (const v of Object.values(payload)) if (Array.isArray(v) && v.length && typeof v[0] === "object") return v;
    return [];
  }
  const originOf = u => { const m = /^(https?:\/\/[^/]+)/i.exec(String(u || "")); return m ? m[1] : ""; };
  /** A Jira issue (REST or search shape) → {key, id, summary, status, statusCategory, due, priority, labels, url, updated, …} or null. */
  function normalizeIssue(raw, siteUrl) {
    if (!raw || typeof raw !== "object") return null;
    const f = raw.fields && typeof raw.fields === "object" ? raw.fields : raw;
    const key = raw.key || f.key || raw.issueKey; if (!key) return null;
    const st = f.status || raw.status;
    const statusName = st ? (typeof st === "string" ? st : txt(st.name)) : "";
    const cat = typeof raw.statusCategory === "string" ? statusCategoryOf({ statusCategory: raw.statusCategory, name: statusName }) : statusCategoryOf(typeof st === "string" ? { name: st } : st);
    const dueRaw = f.duedate || f.dueDate || raw.duedate || null;
    const due = dueRaw && /^\d{4}-\d{2}-\d{2}/.test(String(dueRaw)) ? String(dueRaw).slice(0, 10) : null;
    const pr = f.priority || raw.priority; const priorityName = pr ? (typeof pr === "string" ? pr : txt(pr.name)) : "";
    const proj = f.project || raw.project;
    const projectKey = (proj && (proj.key || (typeof proj === "string" ? proj : ""))) || String(key).split("-")[0];
    const base = String(siteUrl || "").replace(/\/+$/, "") || originOf(raw.self);
    const url = raw.url || raw.browseUrl || raw.webUrl || (base ? `${base}/browse/${key}` : "");
    const it = f.issuetype || f.issueType;
    return { key: String(key), id: raw.id ? String(raw.id) : "", summary: String(f.summary || raw.summary || raw.title || key), status: statusName, statusCategory: cat, due, priorityName, priority: jiraPriority(priorityName),
      description: flattenADF(f.description != null ? f.description : raw.description), updated: String(f.updated || raw.updated || ""), projectKey: String(projectKey), projectName: txt(proj && proj.name), issueType: it ? txt(typeof it === "object" ? it.name : it) : "", url: txt(url) };
  }
  const normalizeIssues = (payload, siteUrl) => extractList(payload).map(r => normalizeIssue(r, siteUrl)).filter(Boolean);
  /** The accessible Atlassian sites → [{id, name, url}]. */
  const normalizeSites = payload => extractList(payload).map(r => ({ id: String(r.id || r.cloudId || ""), name: String(r.name || r.url || r.id || "Jira site"), url: String(r.url || r.siteUrl || "") })).filter(s => s.id);
  /** The visible Jira projects → [{key, name, id, issueTypes}]. */
  const normalizeProjects = payload => extractList(payload).map(r => ({ key: String(r.key || r.projectKey || ""), name: String(r.name || r.key || ""), id: r.id ? String(r.id) : "",
    issueTypes: uniq(LST(r.issueTypes || r.issuetypes).filter(t => !t.subtask).map(t => typeof t === "string" ? t : t.name)) })).filter(p => p.key);
  /** An issue's transitions → [{id, name, toName, toCategory}]. */
  const normalizeTransitions = payload => extractList(payload, ["transitions", "values", "data"]).map(t => {
    const to = t.to || {}; return { id: String(t.id || ""), name: String(t.name || to.name || t.id || ""), toName: String(to.name || t.name || ""), toCategory: to.statusCategory || to.name ? statusCategoryOf(to) : statusCategoryOf({ name: t.name }) };
  }).filter(t => t.id);
  /** → {pick, candidates}: pick is set only when exactly one transition (or one named "Done") leads to a done status. */
  function pickDoneTransition(list) {
    const done = list.filter(t => t.toCategory === "done");
    if (done.length === 1) return { pick: done[0], candidates: done };
    const named = done.filter(t => /^(done|close|closed|resolve|resolved|complete)$/i.test(t.name));
    if (named.length === 1) return { pick: named[0], candidates: done };
    return { pick: null, candidates: done.length ? done : list };
  }

  /** Decide what a sync does. tasks: Trellis tasks; returns {ops, conflicts, unchanged}.
   *  ops: {type:"create", issue, fields, ext} | {type:"update", id, patch, ext, changed} | {type:"complete"|"reopen", id} */
  function planJiraSync(issues, tasks, opts = {}) {
    const tol = opts.tolerance == null ? 2000 : opts.tolerance;
    const ops = [], conflicts = []; let unchanged = 0;
    const byKey = new Map(); LST(tasks).forEach(t => { if (t && !t.deletedAt && t.ext && t.ext.system === "jira" && t.ext.key) byKey.set(t.ext.key, t); });
    for (const is of issues) {
      const ext = { system: "jira", key: is.key, url: is.url, status: is.status, statusCategory: is.statusCategory, updated: is.updated, projectKey: is.projectKey };
      const cur = byKey.get(is.key);
      if (!cur) {
        const fields = { title: is.summary, notes: is.description || "", due: is.due, status: is.statusCategory === "done" ? "done" : "next" };
        if (is.priority !== undefined) fields.priority = is.priority;
        ops.push({ type: "create", issue: is, fields, ext });
        continue;
      }
      const ce = cur.ext;
      const jiraChanged = String(ce.updated || "") !== String(is.updated || "") || !ce.updated;
      const trellisChanged = (cur.updatedAt || 0) - (ce.syncedAt || 0) > tol;
      if (!jiraChanged) { unchanged++; continue; }
      if (trellisChanged) { conflicts.push({ id: cur.id, key: is.key, title: cur.title, issue: is }); continue; }
      ops.push(...issueUpdateOps(cur, is, ext));
    }
    return { ops, conflicts, unchanged };
  }
  /** What changed in an issue since the task last synced → the task patch (title, due, status, notes …) as ops. */
  function issueUpdateOps(cur, is, ext) {
    const out = []; const patch = {};
    if (is.summary && is.summary !== cur.title) patch.title = is.summary;
    if ((is.due || null) !== (cur.due ? String(cur.due).slice(0, 10) : null)) patch.due = is.due || null;
    if (is.priority !== undefined && is.priority !== (cur.priority || 0)) patch.priority = is.priority;
    const notesOwned = !cur.notes || fnv(cur.notes) === (cur.ext && cur.ext.notesHash);
    if (notesOwned && (is.description || "") !== (cur.notes || "")) patch.notes = is.description || "";
    const done = cur.status === "done" || cur.status === "archived";
    if (!done && is.statusCategory !== "done" && cur.status === "inbox") patch.status = "next";
    out.push({ type: "update", id: cur.id, patch, ext, changed: Object.keys(patch).length > 0 });
    if (is.statusCategory === "done" && !done) out.push({ type: "complete", id: cur.id });
    else if (is.statusCategory !== "done" && done && !cur.cancelled) out.push({ type: "reopen", id: cur.id });
    return out;
  }

  /* ---------------------------------------------------------------- plan builder (Importers' plan shape) */
  function newPlan(source) { return { source, areas: [], projects: [], tasks: [], warnings: [], counts: {}, _a: new Map(), _p: new Map(), _n: 0 }; }
  /** The plan's area of that name, made on first use. → its key */
  function ensureArea(p, name) { const k = hn(name); if (!k) return null; if (!p._a.has(k)) { const a = { key: "a" + (p.areas.length + 1), name: String(name).trim() }; p.areas.push(a); p._a.set(k, a); } return p._a.get(k).key; }
  /** The plan's project of that name (in area areaKey, with extra fields), made on first use. → its key */
  function ensureProject(p, name, areaKey, extra) {
    const k = hn(name); if (!k) return null;
    if (!p._p.has(k)) { const pr = Object.assign({ key: "p" + (p.projects.length + 1), name: String(name).trim(), sections: [], status: "active" }, extra || {}); if (areaKey) pr.areaKey = areaKey; p.projects.push(pr); p._p.set(k, pr); }
    const pr = p._p.get(k); if (areaKey && !pr.areaKey) pr.areaKey = areaKey; return pr.key;
  }
  /** A new task of the plan with the default fields. */
  function baseTask(p, title) {
    p._n++;
    return { key: "t" + p._n, title: String(title || "").trim(), notes: "", status: "next", cancelled: false, priority: 0, contexts: [], tags: [], energy: null, assignee: "", estimate: null,
      start: null, due: null, end: null, reviewAt: null, recurrence: null, reminders: [], steps: [], taskMode: "task", location: "", createdAt: null, completedAt: null };
  }
  const { appendNotes, plural, isBlankRow: blankRow } = IMP.kit;
  /** Drop the plan's lookup helpers and fill its counts. → the plan */
  function finish(p) {
    delete p._a; delete p._p; delete p._n;
    p.counts = { projects: p.projects.length, tasks: p.tasks.length, areas: p.areas.length, sections: 0,
      steps: p.tasks.reduce((n, t) => n + (t.steps ? t.steps.length : 0), 0), relations: p.tasks.filter(t => t.parentKey).length,
      done: p.tasks.filter(t => t.status === "done" || t.status === "archived").length };
    return p;
  }
  /** Header detection: aliases {field: [header names]} → {field: column index}. */
  function mapHeaders(row, aliases) {
    const norm = row.map(h => hn(h).replace(/^﻿/, ""));
    const idx = {};
    for (const [f, names] of Object.entries(aliases)) {
      for (const n of names) { const i = norm.indexOf(n); if (i >= 0 && !Object.values(idx).includes(i)) { idx[f] = i; break; } }
    }
    return idx;
  }
  /** The header row among the first ten rows that has every needed column. → {hi, idx} or null */
  function findHeader(rows, aliases, need) {
    for (let i = 0; i < Math.min(rows.length, 10); i++) { const idx = mapHeaders(rows[i], aliases); if (need.every(n => n in idx)) return { hi: i, idx }; }
    return null;
  }
  const cell = (r, idx, f) => (f in idx && r[idx[f]] != null ? String(r[idx[f]]).trim() : "");
  function colValues(rows, idx, f) { return f in idx ? rows.map(r => r[idx[f]]).filter(Boolean) : []; }

  /* ---------------------------------------------------------------- OpenProject */
  const OP_ALIASES = {
    id: ["id", "#", "work package id"], subject: ["subject", "title", "name"], type: ["type"], status: ["status"], priority: ["priority"],
    assignee: ["assignee", "assigned to"], author: ["author"], start: ["start date", "start", "begin date"],
    due: ["finish date", "due date", "finish", "due", "end date"], estimate: ["estimated time", "estimated hours", "work", "estimate"],
    spent: ["spent time", "spent hours", "time spent"], percent: ["% complete", "% done", "progress", "progress (%)", "percentage done", "% complete (work)", "done ratio"],
    parent: ["parent", "parent id", "parent work package"], project: ["project"], version: ["version", "target version"], category: ["category"], description: ["description"],
  };
  const OP_PRIORITY = { immediate: 5, urgent: 4, high: 3, normal: 2, low: 1 };
  const opPriority = s => OP_PRIORITY[String(s || "").trim().toLowerCase()] || 0;
  /** An OpenProject status → a Trellis status (done, someday, waiting, next, inbox). */
  function opStatus(s) {
    const k = String(s || "").trim().toLowerCase();
    if (/^(closed|rejected|done|resolved|completed?|finished)$/.test(k)) return "done";
    if (k === "on hold") return "someday";
    return "next";
  }
  /** OpenProject work-package CSV export → plan. opts: {baseUrl, fileName}. Tasks carry ext {system:"openproject", id, url?} and parentKey. */
  function openProjectCSV(text, opts = {}) {
    const p = newPlan("openproject");
    const rows = IMP.parseCSV(text);
    const h = findHeader(rows, OP_ALIASES, ["subject"]);
    if (!h) return { error: "Couldn't find the Subject column. Export work packages from OpenProject as CSV and choose that file." };
    const body = rows.slice(h.hi + 1).filter(r => !blankRow(r)); const idx = h.idx;
    const order = detectOrder([...colValues(body, idx, "start"), ...colValues(body, idx, "due")], "MDY");
    const base = String(opts.baseUrl || "").trim().replace(/\/+$/, "");
    const byId = new Map(); let skipped = 0, badDur = 0, badDate = 0, dup = 0;
    for (const r of body) {
      const title = cell(r, idx, "subject"); if (!title) { skipped++; continue; }
      const id = cell(r, idx, "id").replace(/^#/, "");
      if (id && byId.has(id)) { dup++; continue; }
      const t = baseTask(p, title);
      t.notes = cell(r, idx, "description");
      t.status = opStatus(cell(r, idx, "status"));
      if (/^rejected$/i.test(cell(r, idx, "status"))) t.notes = (t.notes ? t.notes + "\n\n" : "") + "Rejected in OpenProject.";
      t.priority = opPriority(cell(r, idx, "priority"));
      for (const f of ["start", "due"]) { const v = cell(r, idx, f); if (v) { const d = pdate(v, order); if (d) t[f] = d; else badDate++; } }
      const est = cell(r, idx, "estimate"); if (est) { const m = parseDuration(est, { bareUnit: "h" }); if (m != null) t.estimate = m; else badDur++; }
      const sp = cell(r, idx, "spent"); if (sp) { const m = parseDuration(sp, { bareUnit: "h" }); if (m != null) t.timeSpent = m; else badDur++; }
      const pc = parsePercent(cell(r, idx, "percent")); if (pc != null) t.percent = pc;
      if (t.status === "done") t.percent = 100;
      t.assignee = cell(r, idx, "assignee");
      t.tags = uniq(["type", "category", "version"].map(f => tagify(cell(r, idx, f))));
      const proj = cell(r, idx, "project"); if (proj) t.projectKey = ensureProject(p, proj);
      if (id) { t.ext = { system: "openproject", id }; if (base) t.ext.url = `${base}/work_packages/${id}`; byId.set(id, t); }
      const par = (/#?(\d+)/.exec(cell(r, idx, "parent")) || [])[1]; if (par) t._parent = par;
      p.tasks.push(t);
    }
    let orphans = 0;
    p.tasks.forEach(t => { if (t._parent) { const par = byId.get(t._parent); if (par && par !== t) t.parentKey = par.key; else orphans++; } delete t._parent; });
    if (skipped) p.warnings.push(`${plural(skipped, "row")} without a subject skipped.`);
    if (dup) p.warnings.push(`${plural(dup, "duplicate row")} with the same ID skipped.`);
    if (orphans) p.warnings.push(`${plural(orphans, "parent")} not found in this file; those work packages were imported without a parent.`);
    if (badDur) p.warnings.push(`${plural(badDur, "time value")} couldn't be read and were left empty.`);
    if (badDate) p.warnings.push(`${plural(badDate, "date")} couldn't be read and were left empty.`);
    if (!byId.size && p.tasks.length) p.warnings.push("The file has no ID column, so importing it again will create duplicates.");
    return finish(p);
  }
  /** A task's status as an OpenProject status (Closed / Rejected, On hold, New, In progress). */
  const OP_STATUS_OUT = t => t.status === "done" || t.status === "archived" ? (t.cancelled ? "Rejected" : "Closed") : t.status === "waiting" || t.status === "someday" ? "On hold" : t.status === "inbox" ? "New" : (t.percent > 0 || t.timeSpent > 0 ? "In progress" : "New");
  const OP_PRIO_OUT = ["Normal", "Low", "Normal", "High", "Urgent", "Immediate"];
  /** Trellis tasks → OpenProject-friendly CSV. byId: all tasks by id (for parents). */
  function openProjectExportCSV(tasks, byId = {}) {
    const rows = [["Subject", "Description", "Status", "Priority", "Start date", "Finish date", "Estimated time", "Assignee", "Parent"]];
    for (const t of tasks) {
      const pr = LST(t.relations).find(r => r.kind === "parenttask"); const par = pr && byId[pr.taskId];
      const parent = par ? (par.ext && par.ext.system === "openproject" && par.ext.id ? "#" + par.ext.id : par.title) : "";
      const est = t.estimate ? String(Math.round(t.estimate / 60 * 100) / 100) : "";
      rows.push([t.title || "", t.notes || "", OP_STATUS_OUT(t), OP_PRIO_OUT[t.priority || 0] || "Normal", t.start ? String(t.start).slice(0, 10) : "", (t.due || t.end) ? String(t.due || t.end).slice(0, 10) : "", est, t.assignee || "", parent]);
    }
    return IMP.toCSVText(rows);
  }

  /* ---------------------------------------------------------------- OmniFocus */
  /* Shared tree flattening. Node: {title, notes, start, due, completed, completedAt, dropped, flagged, contexts[], planned, duration, repeat, recurrence, children[], projectKey, projectStatus} */
  const isSimple = n => !n.children.length && !n.notes && !n.start && !n.due && !n.contexts.length && !n.repeat && !n.flagged && !n.planned && !n.duration;
  /** OmniFocus / OmniPlan rows (a tree of folders, projects, actions) → plan projects and tasks; deep actions become steps or flattened tasks. */
  function emitOmniTree(p, roots, ctx) {
    let stepsMade = 0, flattened = 0, repeats = 0;
    const toTask = (n, title, pathNote) => {
      const t = baseTask(p, title);
      appendNotes(t, pathNote);
      appendNotes(t, n.notes);
      if (n.projectKey) t.projectKey = n.projectKey;
      t.status = n.dropped ? "archived" : n.completed ? "done" : n.projectKey ? (n.projectStatus === "someday" ? "someday" : "next") : "inbox";
      if (n.dropped) t.cancelled = true;
      if (n.completed || n.dropped) t.completedAt = n.completedAt || null;
      t.start = n.start || null; t.due = n.due || null;
      if (n.flagged) { t.starred = true; t.priority = 3; }
      t.contexts = uniq(n.contexts.map(tagify));
      if (n.planned) appendNotes(t, `Planned date (OmniFocus): ${n.planned}`);
      if (n.duration) { appendNotes(t, `Duration (OmniFocus): ${n.duration}`); const m = parseDuration(n.duration, { bareUnit: "m" }); if (m != null) t.estimate = m; }
      if (n.recurrence) t.recurrence = n.recurrence;
      else if (n.repeat) { appendNotes(t, `Repeat rule (OmniFocus, not converted): ${n.repeat}`); repeats++; }
      p.tasks.push(t); return t;
    };
    for (const r of roots) {
      const top = toTask(r, r.title, "");
      if (!r.children.length) continue;
      if (r.children.every(isSimple)) { r.children.forEach(c => { top.steps.push({ id: `${top.key}-c${top.steps.length + 1}`, text: c.title, done: !!(c.completed || c.dropped) }); stepsMade++; }); continue; }
      const walk = (n, path) => n.children.forEach(c => {
        const pth = path.concat(c.title);
        const prName = ctx.projectName(r.projectKey);
        toTask(Object.assign({}, c, { projectKey: c.projectKey || r.projectKey, projectStatus: r.projectStatus }), pth.join(" › "), `OmniFocus hierarchy: ${(prName ? [prName] : []).concat(pth).join(" › ")}`);
        flattened++; walk(c, pth);
      });
      walk(r, [r.title]);
    }
    if (flattened) p.warnings.push(`${plural(flattened, "nested action")} had their own details or children, so they were imported as separate tasks named "Parent › Child".`);
    if (repeats) p.warnings.push(`${plural(repeats, "repeat rule")} couldn't be converted and were kept in the task notes.`);
    return { stepsMade, flattened };
  }
  const OF_ALIASES = {
    id: ["task id", "id"], type: ["type"], name: ["name", "title", "task", "action"], status: ["status"], project: ["project"], folder: ["folder"],
    context: ["context", "contexts"], tags: ["tags", "tag"], start: ["start date", "defer date", "defer until", "start"], due: ["due date", "due"],
    completed: ["completion date", "completed", "date completed"], dropped: ["drop date", "dropped date"], duration: ["duration", "estimated duration", "estimated time"],
    flagged: ["flagged", "flag"], notes: ["notes", "note"], planned: ["planned date", "planned"], repeat: ["repeat", "repetition", "repeat rule", "repetition rule"],
  };
  /** OmniFocus CSV (decoded text; UTF-16 handled by decodeBytes) → plan. */
  function omnifocusCSV(text) {
    const p = newPlan("omnifocus");
    const rows = IMP.parseCSV(text);
    const h = findHeader(rows, OF_ALIASES, ["name"]);
    if (!h) return { error: "Couldn't find the Name column. Export from OmniFocus with File › Export › CSV and choose that file." };
    const idx = h.idx; const body = rows.slice(h.hi + 1).filter(r => !blankRow(r));
    const order = detectOrder([...colValues(body, idx, "start"), ...colValues(body, idx, "due")], "MDY");
    const d = v => v ? pdate(v, order) : null;
    const items = new Map(); const roots = []; const projByName = {};
    const projName = {};
    let ctxFound = 0;
    for (const r of body) {
      const name = cell(r, idx, "name"); if (!name) continue;
      const type = cell(r, idx, "type").toLowerCase(); const id = cell(r, idx, "id");
      const status = cell(r, idx, "status").toLowerCase();
      if (type === "folder") { ensureArea(p, name); continue; }
      if (type === "context" || type === "tag") continue;
      if (type === "project") {
        const area = cell(r, idx, "folder") ? ensureArea(p, cell(r, idx, "folder")) : null;
        const pst = /hold|paused/.test(status) ? "someday" : /complete|done|dropped/.test(status) ? "archived" : "active";
        const key = ensureProject(p, name, area, { status: pst });
        const pr = p.projects.find(x => x.key === key);
        if (cell(r, idx, "notes")) pr.notes = cell(r, idx, "notes");
        if (d(cell(r, idx, "due"))) pr.due = d(cell(r, idx, "due"));
        projName[key] = name; projByName[hn(name)] = key;
        if (id) items.set(id, { project: key, pst });
        continue;
      }
      const contexts = [];
      const c = cell(r, idx, "context"); if (c) { contexts.push(colons(c)); ctxFound++; }
      cell(r, idx, "tags").split(",").map(x => x.trim()).filter(Boolean).forEach(x => contexts.push(x));
      const compVal = cell(r, idx, "completed");
      const completed = /complete|done/.test(status) || (!!compVal && !/^(0|false|no)$/i.test(compVal));
      const compDate = compVal ? pdate(compVal, order) : null;
      const n = { title: name, notes: cell(r, idx, "notes"), start: d(cell(r, idx, "start")), due: d(cell(r, idx, "due")), completed, dropped: /dropped/.test(status) || !!cell(r, idx, "dropped"),
        completedAt: compDate ? new Date(compDate.length > 10 ? compDate : compDate + "T12:00").getTime() : null, flagged: truthy(cell(r, idx, "flagged")), contexts,
        planned: cell(r, idx, "planned"), duration: cell(r, idx, "duration"), repeat: cell(r, idx, "repeat"), children: [], projectKey: null, projectStatus: "active" };
      const parentId = id && id.includes(".") ? id.slice(0, id.lastIndexOf(".")) : "";
      const par = parentId ? items.get(parentId) : null;
      if (par && par.project) { n.projectKey = par.project; n.projectStatus = par.pst; roots.push(n); }
      else if (par && par.node) par.node.children.push(n);
      else {
        const pn = cell(r, idx, "project");
        if (pn) { n.projectKey = projByName[hn(pn)] || ensureProject(p, pn); projName[n.projectKey] = pn; projByName[hn(pn)] = n.projectKey; }
        roots.push(n);
      }
      if (id) items.set(id, { node: n });
    }
    emitOmniTree(p, roots, { projectName: k => projName[k] || "" });
    if (!ctxFound && !("tags" in idx)) p.warnings.push("This export has no Context or Tags column, so no contexts were imported.");
    return finish(p);
  }
  /** An OmniFocus repetition rule (text, or {ruleString, method, …}) → {repeat: the rule as readable text, recurrence: the
   *  Trellis repeat when its RRULE converts (js/core/recur.js; "fluid" for repeats counted from completion), else null}. */
  function omniRepeat(rr) {
    if (!rr) return { repeat: "", recurrence: null };
    const ruleStr = typeof rr === "string" ? rr : (rr.ruleString || rr.rule || rr.rrule || "");
    const method = typeof rr === "object" ? String(rr.method || rr.scheduleType || rr.anchorDateKey || "") : "";
    const repeat = [ruleStr || JSON.stringify(rr), method].filter(Boolean).join(" · ");
    let recurrence = null;
    if (ruleStr && /FREQ=/i.test(ruleStr) && typeof Recur !== "undefined" && !/BYSETPOS|HOURLY|MINUTELY/i.test(ruleStr)) {
      try { const r = Recur.fromRRule(ruleStr.replace(/^RRULE:/i, "")); if (r) recurrence = Object.assign({ ends: { type: "never" } }, r, { strategy: /due.?after|start.?after|completion|fluid/i.test(method) ? "fluid" : (r.strategy || "strict") }); } catch (e) { recurrence = null; }
    }
    return { repeat, recurrence };
  }
  /** OmniFocus JSON (Omni Automation / Shortcuts export, metadata merged or alongside) → plan. */
  function omnifocusJSON(input) {
    let data = input && typeof input === "object" ? SJ.or(JSON.stringify(input), null) : input; // a copy: tidy() edits it
    if (typeof input === "string") { const r = SJ.parse(input); if (!r.ok) return { error: "The file is not valid JSON." }; data = r.value; }
    if (!data || typeof data !== "object") return { error: "The JSON file has no OmniFocus data." };
    IMP.tidy(data); // null records dropped (fuzzing)
    const md = (data.metadata && typeof data.metadata === "object") ? data.metadata : {};
    const arr = k => Array.isArray(data[k]) ? data[k] : Array.isArray(md[k]) ? md[k] : [];
    let tasks = Array.isArray(data) ? data : arr("tasks").length ? arr("tasks") : arr("actions").length ? arr("actions") : arr("items");
    const p = newPlan("omnifocus");
    const id = x => x == null ? "" : typeof x === "object" ? String(x.id || x.primaryKey || x.name || "") : String(x);
    const folders = new Map(); arr("folders").forEach(f => folders.set(id(f), f));
    const tagNames = new Map(); arr("tags").concat(arr("contexts")).forEach(t => tagNames.set(id(t), t.name || id(t)));
    const folderPath = f => { const out = []; let cur = f, guard = 0; while (cur && guard++ < 20) { out.unshift(cur.name || id(cur)); cur = folders.get(id(cur.parent || cur.parentID || cur.parentFolder)); } return out.join(" / "); };
    const projects = new Map(), byKey = new Map(); const projName = {};
    const projStatus = s => { s = String(s || "").toLowerCase(); return /hold|paused/.test(s) ? "someday" : /done|complete|dropped/.test(s) ? "archived" : "active"; };
    const addProj = pr => {
      const pid = id(pr); if (!pid || projects.has(pid)) return projects.get(pid);
      const fRef = pr.folder || pr.folderID || pr.parentFolder || pr.parentFolderID;
      const f = folders.get(id(fRef)) || (pr.folderName ? { name: pr.folderName } : typeof fRef === "string" && !folders.size ? { name: fRef } : null);
      const area = f ? ensureArea(p, folderPath(f)) : null;
      const key = ensureProject(p, hn(pr.name) ? pr.name : pid, area, { status: projStatus(pr.status || pr.taskStatus) });
      const last = p.projects[p.projects.length - 1]; // the one just made, or a known one: no scan per project (fuzzing: 10 000 projects took seconds)
      const plp = byKey.get(key) || (last && last.key === key ? last : p.projects.find(x => x.key === key)); if (!plp) return undefined; // a blank name and id (fuzzing)
      byKey.set(key, plp);
      if (pr.note || pr.notes) plp.notes = String(pr.note || pr.notes);
      const info = { key, status: plp.status }; projects.set(pid, info); if (pr.name) projects.set("name:" + hn(pr.name), info); projName[key] = pr.name || pid; return info;
    };
    arr("projects").forEach(addProj);
    const dt = v => { if (!v) return null; if (typeof v === "number") { const x = new Date(v); if (isNaN(x)) return null; const r = IMP.parseDate(x.toISOString()); return r ? r.value : null; } return pdate(v, "MDY"); }; // fuzzing: out-of-range ms threw
    let repeatsOk = 0;
    const toNode = t => {
      const tagList = LST(t.tags || t.tagNames || t.tagIDs || t.contexts).map(x => x && typeof x === "object" ? String(x.name || tagNames.get(id(x)) || "") : (tagNames.get(String(x)) || String(x)));
      if (t.context) tagList.push(typeof t.context === "object" ? t.context.name : tagNames.get(String(t.context)) || String(t.context));
      const st = String(t.taskStatus || t.status || "").toLowerCase();
      const { repeat, recurrence } = omniRepeat(t.repetitionRule || t.repeatRule || t.repeat || t.repetition);
      if (recurrence) repeatsOk++;
      const comp = t.completionDate || t.completedDate || t.dateCompleted;
      const kids = Array.isArray(t.children) ? t.children : Array.isArray(t.subtasks) ? t.subtasks : Array.isArray(t.tasks) ? t.tasks : [];
      return { _id: id(t), title: String(t.name || t.title || "Untitled"), notes: String(t.note || t.notes || ""), start: dt(t.deferDate || t.effectiveDeferDate || t.startDate), due: dt(t.dueDate || t.effectiveDueDate),
        completed: t.completed === true || /complete|done/.test(st) || (!!comp && t.completed !== false), dropped: /dropped/.test(st) || !!t.dropDate, completedAt: comp ? new Date(comp).getTime() || null : null,
        flagged: !!t.flagged, contexts: uniq(tagList.filter(Boolean)), planned: t.plannedDate ? String(dt(t.plannedDate) || t.plannedDate) : "",
        duration: t.estimatedMinutes != null && t.estimatedMinutes !== "" ? `${t.estimatedMinutes}m` : t.duration ? String(t.duration) : "", repeat: recurrence ? "" : repeat, recurrence, children: kids.map(toNode), projectKey: null, projectStatus: "active",
        _parent: id(t.parent || t.parentID || t.parentTask || t.parentTaskID), _project: t.project || t.projectID || t.containingProject || t.containingProjectID || t.projectName || null, _isProject: t.type === "project" || t.isProject === true };
    };
    const nodes = tasks.map(toNode);
    const byId = new Map(); const index = n => { if (n._id) byId.set(n._id, n); n.children.forEach(index); }; nodes.forEach(index);
    const roots = [];
    nodes.forEach(n => {
      if (n._isProject) { addProj({ id: n._id, name: n.title, note: n.notes }); return; }
      const parent = n._parent && byId.get(n._parent);
      if (parent && !parent._isProject) { parent.children.push(n); return; }
      let info = null; const pref = parent && parent._isProject ? parent._id : n._project;
      if (pref) info = projects.get(id(pref)) || projects.get("name:" + hn(typeof pref === "object" ? pref.name : pref)) || (typeof pref === "object" && pref.name ? addProj(pref) : typeof pref === "string" && !/^[a-z0-9_-]{8,}$/i.test(pref) ? addProj({ id: pref, name: pref }) : null);
      if (info) { n.projectKey = info.key; n.projectStatus = info.status; }
      roots.push(n);
    });
    if (!roots.length && !p.projects.length) return { error: "No OmniFocus tasks or projects found in this JSON file." };
    emitOmniTree(p, roots, { projectName: k => projName[k] || "" });
    if (repeatsOk) p.warnings.push(`${plural(repeatsOk, "repeat rule")} converted. Check the schedules after import.`);
    if (!folders.size && !arr("tags").length && data.metadata == null) p.warnings.push("No metadata (folders, tags) was found in this file, so some areas or contexts may be missing.");
    return finish(p);
  }

  /* ---------------------------------------------------------------- OmniPlan */
  const OPL_ALIASES = {
    wbs: ["wbs", "wbs number", "wbs #", "outline number", "outline", "id"], level: ["outline level", "level", "depth"], title: ["title", "name", "task", "task name", "task title"],
    start: ["start", "start date", "planned start"], end: ["end", "finish", "end date", "finish date", "planned end"], duration: ["duration", "planned duration"],
    effort: ["effort", "work", "planned effort"], percent: ["completed", "completion", "% complete", "complete", "percent complete", "completed %", "% completed", "progress"],
    assigned: ["assigned", "resources", "assigned resources", "resource", "assignee", "assigned to"], notes: ["notes", "note"],
  };
  /** An OmniPlan resource name without its share ("Bo (50%)", "Bo 50%" → "Bo"). Word by word, not with \s* regexes: those took
   *  seconds on a long run of spaces (fuzzing). */
  function noShare(x) {
    const w = String(x).trim().split(/\s+/);
    const last = w[w.length - 1] || "";
    if (/\(\d+%\)$/.test(last)) { const cut = last.replace(/\(\d+%\)$/, ""); if (cut) w[w.length - 1] = cut; else w.pop(); }
    else if (w.length > 1 && /^\d+%$/.test(last)) w.pop();
    return w.join(" ");
  }
  /** OmniPlan CSV export → plan: one project (file name), WBS depth → subtask relations. */
  function omniplanCSV(text, opts = {}) {
    const p = newPlan("omniplan");
    const rows = IMP.parseCSV(text);
    const h = findHeader(rows, OPL_ALIASES, ["title"]);
    if (!h) return { error: "Couldn't find the Title or Name column. Export from OmniPlan as CSV and choose that file." };
    const idx = h.idx; const body = rows.slice(h.hi + 1).filter(r => !blankRow(r));
    const order = detectOrder([...colValues(body, idx, "start"), ...colValues(body, idx, "end")], "MDY");
    const pname = String(opts.fileName || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").trim() || "OmniPlan import";
    const pk = ensureProject(p, pname);
    const byWbs = new Map(); const stack = []; let badDur = 0, multi = 0;
    for (const r of body) {
      const raw = String(r[idx.title] == null ? "" : r[idx.title]);
      const title = raw.trim(); if (!title) continue;
      const t = baseTask(p, title); t.projectKey = pk;
      const wbs = cell(r, idx, "wbs").replace(/\.$/, "");
      let depth;
      if (/^\d+(\.\d+)*$/.test(wbs)) depth = wbs.split(".").length - 1;
      else if (cell(r, idx, "level")) depth = Math.max(0, (+cell(r, idx, "level") || 1) - 1);
      else depth = Math.floor((raw.length - raw.replace(/^\s+/, "").length) / 2);
      if (/^\d+(\.\d+)*$/.test(wbs) && wbs.includes(".")) { const par = byWbs.get(wbs.slice(0, wbs.lastIndexOf("."))); if (par) t.parentKey = par.key; }
      else if (depth > 0) { while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop(); if (stack.length) t.parentKey = stack[stack.length - 1].t.key; }
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
      stack.push({ depth, t }); if (wbs) byWbs.set(wbs, t);
      const s = cell(r, idx, "start"), e = cell(r, idx, "end");
      if (s) t.start = pdate(s, order); if (e) t.end = pdate(e, order);
      const eff = cell(r, idx, "effort") || cell(r, idx, "duration");
      if (eff) { const m = parseDuration(eff, { bareUnit: "d" }); if (m != null) t.estimate = m || null; else badDur++; }
      const pc = parsePercent(cell(r, idx, "percent")); if (pc != null) t.percent = pc;
      if (pc === 100) { t.status = "done"; t.percent = 100; }
      const as = cell(r, idx, "assigned");
      if (as) { const ppl = as.split(/[,;]/).map(noShare).filter(Boolean); t.assignee = ppl[0] || ""; if (ppl.length > 1) { multi++; appendNotes(t, `Assigned in OmniPlan: ${ppl.join(", ")}`); } }
      appendNotes(t, cell(r, idx, "notes"));
      if (wbs) t.notes = t.notes ? `WBS ${wbs}\n\n${t.notes}` : `WBS ${wbs}`;
      p.tasks.push(t);
    }
    if (!p.tasks.length) return { error: "No tasks found in this OmniPlan file." };
    if (badDur) p.warnings.push(`${plural(badDur, "effort value")} couldn't be read and were left empty.`);
    if (multi) p.warnings.push(`${plural(multi, "task")} had several resources; the first one became the assignee and the rest went into the notes.`);
    return finish(p);
  }
  /** Pick the OmniFocus importer from the content. */
  function omnifocusAuto(text) { const s = String(text || "").replace(/^﻿/, "").trim(); return s.startsWith("{") || s.startsWith("[") ? omnifocusJSON(s) : omnifocusCSV(s); }

  const pure = {
    decodeBytes, parseDuration, parsePercent, detectOrder, pdate, flattenADF, fnv,
    JQL_DEFAULT, buildJql, JIRA_PRIORITY, jiraPriority, jiraStatusToTrellis, statusCategoryOf, OP_PRIORITY, opPriority, opStatus,
    matchArgs, extractList, normalizeIssue, normalizeIssues, normalizeSites, normalizeProjects, normalizeTransitions, pickDoneTransition, planJiraSync, issueUpdateOps,
    openProjectCSV, openProjectExportCSV, omnifocusCSV, omnifocusJSON, omnifocusAuto, omniplanCSV,
  };
  const MANIFEST = { server: ATLASSIAN, tools: JIRA_TOOLS.slice() };
  if (typeof window === "undefined" || typeof document === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return { pure, JIRA_TOOLS, ATLASSIAN, MANIFEST };

  /* ================================================================ UI (browser only) */
  const PROBE = "getAccessibleAtlassianResources";
  const UI = () => (S.ui.jira = S.ui.jira || { busy: "", msg: "", kind: "", sites: null, projects: null, result: null, dmsg: {} });
  const DEF_CFG = () => ({ server: "", cloudId: null, siteUrl: "", siteName: "", projects: [], jql: "", lastSync: null });
  const cfg = () => S.settings.jira || DEF_CFG();
  const cfgW = () => (S.settings.jira = Object.assign(DEF_CFG(), S.settings.jira || {}));
  const server = () => (cfg().server || "").trim() || ATLASSIAN;
  const connected = () => !!cfg().cloudId;
  let mcpP = null, mcpState = "checking", descs = {};
  /** The viewer's MCP client (claude.ai), asked for once. → Promise of the client or null */
  function getMcp() {
    if (!mcpP) mcpP = (window.claude && typeof window.claude.use === "function") ? Promise.resolve(window.claude.use("mcp")).then(m => m || null, () => null) : Promise.resolve(null);
    return mcpP;
  }
  getMcp().then(m => { mcpState = m ? "ready" : "none"; scheduleRender(); });

  /** A readable message for a Jira / MCP error code (no connector, reauth, not in manifest, approval, policy …). */
  function errMsg(e) {
    const srv = server(); const code = e && e.code;
    switch (code) {
      case "no_mcp": return I7s("Jira works through your Atlassian connector in claude.ai. Open this page in claude.ai to connect.");
      case "schema_mismatch": case "tool_unavailable": return I7s("Jira connector's tools changed; this action isn't available.");
      case "needs_reauth": return `Reconnect ${srv} in claude.ai Settings → Connectors, then try again.`;
      case "server_not_connected": case "server_not_found": return `Add the ${srv} connector in claude.ai Settings → Connectors to use Jira here.`;
      case "selection_required": return `You have more than one ${srv} connector. Choose one when claude.ai asks, then try again.`;
      case "not_in_manifest": case "consent_required": return `This page isn't allowed to use ${srv} for you. Allow the connector for this page in claude.ai, then try again.`;
      case "approval_required": return I7s("This Jira action needs your approval. claude.ai asks when the page is open there; click the button again to ask once more.");
      case "blocked_by_policy": return I7s("Your organization's policy blocks this Jira action.");
      case "tool_error": return `Jira reported a problem: ${String((e && e.message) || "no details").slice(0, 240)}`;
      case "server_unavailable": return I7s("Jira didn't answer in time. Wait a moment and try again.");
      case "not_granted": case "capability_disabled": case "capability_removed": return I7s("Connectors aren't available in this view, so Jira can't be reached.");
      case "cancelled": return I7s("The Jira request was cancelled. Check Jira before trying again.");
      default: return `Couldn't reach Jira${code ? ` (${code})` : ""}. Try again in a moment.`;
    }
  }
  /** A tool's input schema from the connector's tool list (cached). → Promise */
  async function schemaFor(tool) {
    if (descs[tool]) return descs[tool];
    const m = await getMcp(); if (!m) throw { code: "no_mcp" };
    let d;
    try { const r = await m.describeTool(server(), tool); d = { schema: (r && r.inputSchema) || {} }; }
    catch (e) { d = { error: e || { code: "bad_request" } }; }
    descs[tool] = d; return d;
  }
  /** Describe-then-call. wanted: semantic args; o: {essential, read, alt(schema) → matchArgs result}. Resolves to the payload. */
  async function callJira(tool, wanted, o = {}) {
    const m = await getMcp(); if (!m) throw { code: "no_mcp" };
    const d = await schemaFor(tool);
    let args;
    if (d.error) {
      const c = d.error.code;
      if (tool === PROBE) args = {};
      else if (["needs_reauth", "server_not_connected", "selection_required", "blocked_by_policy", "not_granted", "capability_disabled"].includes(c)) { delete descs[tool]; throw d.error; }
      else throw { code: "tool_unavailable", tool };
    } else {
      let r = matchArgs(d.schema, wanted, o.essential || []);
      if (!r.ok && o.alt) r = o.alt(d.schema);
      if (!r.ok) throw { code: "schema_mismatch", tool, missing: r.missing };
      args = r.args;
    }
    let res;
    try { res = await m.callTool(server(), tool, args); }
    catch (e) {
      if (o.read && e && e.retryable === true) { await sleep(Math.min(60000, e.retryAfterMs || 400 + Math.random() * 900)); res = await m.callTool(server(), tool, args); }
      else throw e;
    }
    if (tool === PROBE && d.error) Object.keys(descs).forEach(k => { if (descs[k].error) delete descs[k]; });
    return asData(res && typeof res === "object" && "payload" in res ? res.payload : res);
  }
  function say(msg, kind = "info") { const u = UI(); u.msg = msg; u.kind = kind; scheduleRender(); }
  /** Run a Jira step with the busy state and message shown (one at a time); errors become the step's message. */
  async function busy(label, fn, where) {
    const u = UI(); if (u.busy) return; u.busy = label; if (!where) { u.msg = ""; } scheduleRender();
    try { await fn(); } catch (e) { console.warn("Jira", e); if (where) { u.dmsg[where] = { msg: errMsg(e), kind: "err" }; } else say(errMsg(e), "err"); }
    finally { u.busy = ""; scheduleRender(); if (S.openId) renderDrawer(); }
  }
  /** A toast with an action button (fn on click) that stays a few seconds. */
  function actionToast(msg, label, fn) {
    const box = document.getElementById("toasts"); if (!box) return;
    const el = document.createElement("div"); el.className = "toast";
    el.innerHTML = `<span>${esc(msg)}</span><button>${esc(label)}</button>`;
    el.querySelector("button").onclick = () => { el.remove(); fn(); };
    box.appendChild(el); setTimeout(() => el.remove(), 9000);
    while (box.children.length > 3) box.firstChild.remove();
  }

  /* ---------------- connect */
  async function connect() {
    await busy("connect", async () => {
      const sites = normalizeSites(await callJira(PROBE, {}, { read: true }));
      const u = UI(); u.sites = sites; u.projects = null;
      if (!sites.length) say(I7s("No Jira sites were found for your Atlassian account."), "err");
      else say(sites.length === 1 ? I7s("Choose the site to sync with.") : `Found ${sites.length} sites. Choose the one to sync with.`);
    });
  }
  /** Use a Jira site (resets the project choice when it changes) and load its projects. */
  async function chooseSite(id) {
    const u = UI(); const site = LST(u.sites).find(s => s.id === id); if (!site) return;
    const c = cfgW(); if (c.cloudId !== site.id) c.projects = [];
    Object.assign(c, { cloudId: site.id, siteUrl: site.url, siteName: site.name }); saveSettings(); u.sites = null;
    await loadProjects();
  }
  /** Load the site's visible projects for the project picker. */
  async function loadProjects() {
    await busy("projects", async () => {
      const pl = normalizeProjects(await callJira("getVisibleJiraProjects", { cloudId: cfg().cloudId, maxResults: 100 }, { read: true }));
      UI().projects = pl;
      say(pl.length ? I7s("Choose the Jira projects to sync and where their tasks go.") : I7s("No Jira projects are visible to your account on this site."), pl.length ? "info" : "err");
    });
  }
  /** The Trellis project a Jira project maps to, made (and remembered) on first use. → project */
  function getTrellisProject(key, name) {
    const c = cfgW(); let mp = c.projects.find(x => x.key === key);
    const pr = mp && mp.trellisProjectId && S.projects[mp.trellisProjectId];
    if (pr && !pr.deletedAt) return pr.id;
    const existing = activeProjects().find(x => x.name.toLowerCase() === String(name || key).toLowerCase());
    const np = existing || createProject({ name: name || key });
    if (mp) mp.trellisProjectId = np.id; else c.projects.push({ key, name: name || key, trellisProjectId: np.id, issueTypes: [] });
    saveSettings(); return np.id;
  }

  /* ---------------- sync (pull) */
  let quiet = false;
  function stampExt(t, ext) { t.ext = Object.assign({}, t.ext || {}, ext, { syncedAt: Date.now() + 5, notesHash: fnv(t.notes || "") }); saveTask(t); }
  /** Apply sync ops (create, update, complete, reopen) without the completion offer (quiet). → counts */
  function applyOps(ops) {
    const out = { created: 0, updated: 0, completed: 0, reopened: 0 };
    quiet = true;
    try {
      for (const op of ops) {
        if (op.type === "create") {
          const f = Object.assign({}, op.fields, { projectId: getTrellisProject(op.issue.projectKey, op.issue.projectName) });
          if (f.status === "done") Object.assign(f, { completedAt: Date.now(), percent: 100 });
          const t = createTask(Object.assign(f, { ext: Object.assign({}, op.ext, { syncedAt: Date.now() + 5, notesHash: fnv(f.notes || "") }) }));
          stampExt(t, {}); out.created++;
        } else if (op.type === "update") {
          const t = S.tasks[op.id]; if (!t) continue;
          if (op.changed) { updateTask(op.id, op.patch); out.updated++; }
          stampExt(S.tasks[op.id], op.ext);
        } else if (op.type === "complete") { completeTask(op.id); const t = S.tasks[op.id]; if (t) stampExt(t, {}); out.completed++; }
        else if (op.type === "reopen") { reopenTask(op.id); const t = S.tasks[op.id]; if (t) stampExt(t, {}); out.reopened++; }
      }
    } finally { quiet = false; }
    return out;
  }
  /** Pull the issues the search finds for the chosen projects and apply them; conflicts keep the Trellis version. */
  async function syncNow() {
    await busy("sync", async () => {
      const c = cfg(); const keys = LST(c.projects).map(p => p.key);
      const jql = buildJql(c.jql || JQL_DEFAULT, keys);
      const issues = normalizeIssues(await callJira("searchJiraIssuesUsingJql", { cloudId: c.cloudId, jql, maxResults: 100, searchFields: ["summary", "status", "duedate", "priority", "description", "updated", "project", "issuetype"] }, { read: true, essential: ["jql"] }), c.siteUrl)
        .filter(is => !keys.length || keys.includes(is.projectKey));
      const plan = planJiraSync(issues, allWorkspacesData().tasks.filter(t => typeof TrellisSpaces !== "object" || TrellisSpaces.ownRec(t))); // linked tasks in every workspace (no duplicates); in a space only this member's own (R11-03)
      const r = applyOps(plan.ops);
      const w = cfgW(); w.lastSync = Date.now(); saveSettings();
      UI().result = Object.assign(r, { unchanged: plan.unchanged, conflicts: plan.conflicts, total: issues.length, at: Date.now() });
      say(`Synced ${plural(issues.length, "issue")}: ${r.created} created, ${r.updated} updated, ${r.completed} completed${plan.conflicts.length ? `, ${plural(plan.conflicts.length, "conflict")}` : ""}.`, "ok");
    });
  }
  /** Resolve a conflict with Jira's version of the issue. */
  function useJiraVersion(id) {
    const u = UI(); const cf = u.result && LST(u.result.conflicts).find(x => x.id === id); const t = S.tasks[id]; if (!cf || !t) return;
    const ext = { system: "jira", key: cf.issue.key, url: cf.issue.url, status: cf.issue.status, statusCategory: cf.issue.statusCategory, updated: cf.issue.updated, projectKey: cf.issue.projectKey };
    const forced = Object.assign({}, t, { ext: Object.assign({}, t.ext, { notesHash: fnv(t.notes || "") }) });
    applyOps(issueUpdateOps(forced, cf.issue, ext).map(o => o.type === "update" ? Object.assign(o, { changed: true }) : o));
    u.result.conflicts = u.result.conflicts.filter(x => x.id !== id); toast(I7("t.Updatedfrom", "Updated from {key}", { key: cf.issue.key }));
  }

  /* ---------------- push */
  const jiraTask = id => { const t = S.tasks[id]; return t && t.ext && t.ext.system === "jira" ? t : null; };
  /** Close a linked issue in Jira (the done transition, or the one picked when there are several). */
  async function closeInJira(id, transitionId) {
    const t = jiraTask(id); if (!t) return;
    await busy("close", async () => {
      const c = cfg(); let tr = transitionId, toName = "Done";
      if (!tr) {
        const list = normalizeTransitions(await callJira("getTransitionsForJiraIssue", { cloudId: c.cloudId, issueIdOrKey: t.ext.key }, { read: true, essential: ["issueIdOrKey"] }));
        const pk = pickDoneTransition(list);
        if (!pk.pick) {
          if (!pk.candidates.length) { UI().dmsg[id] = { msg: `No transitions are available for ${t.ext.key}.`, kind: "err" }; return; }
          openModal(`<h2>Close ${esc(t.ext.key)} in Jira</h2><p class="sub">${esc(I7s("Choose the transition to apply."))}</p><div class="choice-grid">${pk.candidates.map(x => `<button class="choice" data-act="jira-trans" data-id="${esc(id)}" data-v="${esc(x.id)}"><b>${esc(x.name)}</b><span>to ${esc(x.toName || x.name)}</span></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button></div>`);
          return;
        }
        tr = pk.pick.id; toName = pk.pick.toName || "Done";
      }
      await callJira("transitionJiraIssue", { cloudId: c.cloudId, issueIdOrKey: t.ext.key, transitionId: tr }, { essential: ["issueIdOrKey", "transitionId"] });
      const tt = S.tasks[id]; stampExt(tt, { statusCategory: "done", status: toName, updated: "" });
      UI().dmsg[id] = { msg: `Closed ${tt.ext.key} in Jira.`, kind: "ok" }; toast(I7("t.ClosedinJira", "Closed {key} in Jira", { key: tt.ext.key }));
    }, id);
  }
  /** Create a Jira issue from a task in projectKey and link the task to it. */
  async function createIssue(id, projectKey, issueType) {
    const t = S.tasks[id]; if (!t || !projectKey) return;
    await busy("create", async () => {
      const c = cfg(); const desc = (t.notes || "").trim() || undefined;
      const payload = await callJira("createJiraIssue", { cloudId: c.cloudId, projectKey, issueTypeName: issueType || "Task", summary: t.title || "Untitled", description: desc }, {
        essential: ["projectKey", "summary"],
        alt: schema => matchArgs(schema, { cloudId: c.cloudId, fields: Object.assign({ project: { key: projectKey }, issuetype: { name: issueType || "Task" }, summary: t.title || "Untitled" }, desc ? { description: desc } : {}) }, ["fields"]),
      });
      const r = payload && typeof payload === "object" ? (payload.issue || payload) : {};
      const key = r.key || (typeof payload === "string" ? (/[A-Z][A-Z0-9_]+-\d+/.exec(payload) || [])[0] : null);
      if (!key) { UI().dmsg[id] = { msg: I7s("Jira created the issue but didn't return its key. Check Jira and run Sync now to link it."), kind: "err" }; return; }
      const base = (c.siteUrl || originOf(r.self)).replace(/\/+$/, "");
      if (!S.projects[t.projectId] && !LST(c.projects).some(p => p.key === projectKey)) { /* keep unmapped */ }
      stampExt(S.tasks[id], { system: "jira", key, url: r.url || (base ? `${base}/browse/${key}` : ""), status: "", statusCategory: "new", updated: "", projectKey });
      closeModal(); UI().dmsg[id] = { msg: `Created ${key}.`, kind: "ok" }; toast(I7("t.CreatedinJira", "Created {key} in Jira", { key: key }));
    }, id);
  }
  /** Send the task's newest comment to its Jira issue. */
  async function commentToJira(id) {
    const t = jiraTask(id); if (!t) return;
    const cm = LST(t.comments).slice().sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    if (!cm) { UI().dmsg[id] = { msg: I7s("Add a comment to this task first; the latest one is posted to Jira."), kind: "err" }; renderDrawer(); return; }
    await busy("comment", async () => {
      await callJira("addCommentToJiraIssue", { cloudId: cfg().cloudId, issueIdOrKey: t.ext.key, commentBody: cm.text }, { essential: ["issueIdOrKey", "commentBody"] });
      UI().dmsg[id] = { msg: `Posted your latest comment to ${t.ext.key}.`, kind: "ok" };
    }, id);
  }
  /** Send the task's title and due date to its Jira issue. */
  async function pushToJira(id) {
    const t = jiraTask(id); if (!t) return;
    await busy("push", async () => {
      const fields = { summary: t.title, duedate: t.due ? String(t.due).slice(0, 10) : null };
      await callJira("editJiraIssue", { cloudId: cfg().cloudId, issueIdOrKey: t.ext.key, fields }, { essential: ["issueIdOrKey", "fields"] });
      stampExt(S.tasks[id], { updated: "" });
      UI().dmsg[id] = { msg: `Sent the title and due date to ${t.ext.key}.`, kind: "ok" };
    }, id);
  }
  /** Re-read a linked issue from Jira and update the task (a conflict keeps the Trellis version). */
  async function refreshIssue(id) {
    const t = jiraTask(id); if (!t) return;
    await busy("refresh", async () => {
      const raw = await callJira("getJiraIssue", { cloudId: cfg().cloudId, issueIdOrKey: t.ext.key }, { read: true, essential: ["issueIdOrKey"] });
      const is = normalizeIssue(raw && raw.issue ? raw.issue : raw, cfg().siteUrl); if (!is) throw { code: "tool_error", message: I7s("The issue couldn't be read.") };
      const plan = planJiraSync([is], [S.tasks[id]]);
      if (plan.conflicts.length) { UI().result = Object.assign(UI().result || { created: 0, updated: 0, completed: 0, unchanged: 0 }, { conflicts: plan.conflicts.concat(((UI().result || {}).conflicts || []).filter(x => x.id !== id)) }); UI().dmsg[id] = { msg: `${is.key} changed in both places. Your Trellis version was kept; see the Jira page to use Jira's.`, kind: "err" }; return; }
      applyOps(plan.ops); UI().dmsg[id] = { msg: plan.ops.length ? `Refreshed from ${is.key}.` : `${is.key} hasn't changed.`, kind: "ok" };
    }, id);
  }

  /** Completing a linked task offers (never forces) closing it in Jira: js/integrations/connectors.js's Hooks "task:completed"
   *  stub calls this with the hook's context once this file is loaded (c.jiraWasOpen: the task was open before). */
  function offerClose(c) {
    const id = c.id; const t = S.tasks[id];
    if (!quiet && c.jiraWasOpen && t && isDoneStatus(t) && t.ext && t.ext.system === "jira" && t.ext.statusCategory !== "done" && connected())
      setTimeout(() => actionToast(`${t.ext.key} is still open in Jira.`, I7s("Also close in Jira"), () => closeInJira(id)), 80);
  }

  /* ---------------- drawer */
  function drawerSection(t) {
    if (!t) return "";
    const u = UI(); const m = u.dmsg[t.id];
    const msg = m ? `<div class="int-msg ${m.kind}">${esc(m.msg)}</div>` : "";
    const dis = u.busy ? "disabled" : "";
    if (t.ext && t.ext.system === "jira") {
      const e = t.ext; const done = e.statusCategory === "done";
      const link = e.url && safeUrl(e.url) ? `<a class="mono int-key" href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer">${esc(e.key)}</a>` : `<span class="mono int-key">${esc(e.key)}</span>`;
      return `<div class="int-sec"><div class="section-t">Jira</div><div class="int-line">${link}${e.status ? `<span class="chip int-st ${esc(e.statusCategory || "")}">${esc(e.status)}</span>` : ""}</div>
        <div class="int-btns">${e.url && safeUrl(e.url) ? `<a class="btn sm" href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer">${ic("link")}${esc(I7s("Open in Jira"))}</a>` : ""}${connected() ? `${done ? "" : `<button class="btn sm" data-act="jira-close" data-id="${esc(t.id)}" ${dis}>${ic("check")}${esc(I7s("Close in Jira"))}</button>`}<button class="btn sm" data-act="jira-comment" data-id="${esc(t.id)}" ${dis}>${ic("note")}${esc(I7s("Add comment to Jira"))}</button><button class="btn sm" data-act="jira-push" data-id="${esc(t.id)}" ${dis}>${ic("arrowr")}${esc(I7s("Update Jira"))}</button><button class="btn sm" data-act="jira-refresh" data-id="${esc(t.id)}" ${dis}>${ic("review")}Refresh</button>` : ""}</div>
        ${u.busy && S.openId === t.id ? `<div class="int-msg">${esc(I7s("Working with Jira…"))}</div>` : msg}${!connected() ? `<div class="int-msg">${esc(I7s("Connect Jira on the Jira page to update this issue from here."))}</div>` : ""}</div>`;
    }
    if (t.ext && t.ext.system === "openproject") {
      return `<div class="int-sec"><div class="section-t">OpenProject</div><div class="int-line"><span class="mono int-key">#${esc(t.ext.id)}</span>${t.ext.url && safeUrl(t.ext.url) ? `<a class="btn sm" href="${esc(safeUrl(t.ext.url))}" target="_blank" rel="noopener noreferrer">${ic("link")}${esc(I7s("Open in OpenProject"))}</a>` : ""}</div></div>`;
    }
    if (connected() && mcpState === "ready") return `<div class="int-sec"><div class="section-t">Jira</div><div class="int-btns"><button class="btn sm" data-act="jira-new" data-id="${esc(t.id)}" ${dis}>${ic("plus")}Create Jira issue</button></div>${msg}</div>`;
    return "";
  }
  /** The Create Jira issue dialog (project and issue type) for a task. */
  function createIssueModal(id) {
    const c = cfg(); const t = S.tasks[id]; if (!t) return;
    const ps = c.projects || [];
    if (!ps.length) { toast("Choose Jira projects on the Jira page first."); return; }
    const types = k => { const p = ps.find(x => x.key === k); return p && p.issueTypes && p.issueTypes.length ? p.issueTypes : ["Task"]; };
    const first = ps[0].key; const tl = types(first);
    openModal(`<h2>${esc(I7s("Create Jira issue"))}</h2><p class="sub">From “${esc(t.title.slice(0, 80))}”. The task's notes become the description.</p>
      <form class="stack" data-form="jira-create" data-id="${esc(id)}"><label class="lbl">Project<select class="ctl" name="project" data-act-change="jira-new-proj">${ps.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${esc(p.key)})</option>`).join("")}</select></label>
      <label class="lbl">${esc(I7s("Issue type"))}<select class="ctl" name="type">${tl.map(x => `<option ${x === "Task" ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary" type="submit">${esc(I7s("Create issue"))}</button></div></form>`);
    S.ui.jiraTypes = types;
  }

  /* ---------------- Jira page + card */
  function statusLine() {
    const c = cfg();
    if (mcpState === "none") return `<p class="muted">${esc(I7("jiraVia", "Jira works through your {name} connector in claude.ai. Open this page in claude.ai with that connector added to sync.", { name: server() }))}</p>`;
    if (!connected()) return `<p class="muted">${esc(I7s("Not connected. Connect to choose a Jira site and the projects to sync. Nothing is sent to Jira until you click a button."))}</p>`;
    return `<p>${esc(I7s("Connected to"))} <b>${esc(c.siteName || c.siteUrl || "Jira")}</b>${c.siteUrl ? ` <span class="muted mono">${esc(c.siteUrl.replace(/^https?:\/\//, ""))}</span>` : ""}. ${c.projects.length ? `Syncing ${esc(c.projects.map(p => p.key).join(", "))}.` : I7s("Syncing every project your search returns.")}${c.lastSync ? ` <span class="muted">Last sync ${esc(new Date(c.lastSync).toLocaleString())}.</span>` : ""}</p>`;
  }
  /** The Jira status line (busy, or the last message). */
  function msgHTML() { const u = UI(); return u.busy ? `<div class="int-msg">${esc(I7s("Working with Jira…"))}</div>` : u.msg ? `<div class="int-msg ${u.kind}" role="status">${esc(u.msg)}</div>` : ""; }
  /** The site and project pickers while choosing. */
  function pickersHTML() {
    const u = UI(); const c = cfg(); let h = "";
    if (u.sites && u.sites.length) h += `<div class="int-pick"><div class="lbl">Jira site</div><div class="choice-grid">${u.sites.map(s => `<button class="choice" data-act="jira-site" data-v="${esc(s.id)}"><b>${esc(s.name)}</b><span>${esc(s.url.replace(/^https?:\/\//, ""))}</span></button>`).join("")}</div></div>`;
    if (u.projects && u.projects.length) {
      const opts = sel => `<option value="">New project</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${sel === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}`;
      h += `<form class="int-pick" data-form="jira-projects"><div class="lbl">${esc(I7s("Projects to sync, and the Trellis project each goes to"))}</div><div class="int-plist">${u.projects.map(p => { const m = LST(c.projects).find(x => x.key === p.key); return `<div class="int-prow"><label class="int-chk"><input type="checkbox" name="p" value="${esc(p.key)}" ${m ? "checked" : ""}><span><b>${esc(p.name)}</b> <span class="mono muted">${esc(p.key)}</span></span></label><select class="ctl sm" name="map-${esc(p.key)}" aria-label="Trellis project for ${esc(p.key)}">${opts(m && m.trellisProjectId)}</select></div>`; }).join("")}</div><div class="int-btns"><button class="btn primary sm" type="submit">${esc(I7s("Save projects"))}</button><button class="btn sm" type="button" data-act="jira-cancel-pick">Cancel</button></div></form>`;
    }
    return h;
  }
  /** The Jira card: connect, change site, choose projects, sync, disconnect, the search (JQL) and the last result. */
  function jiraCard(compact) {
    const u = UI(); const c = cfg(); const dis = u.busy || mcpState !== "ready" ? "disabled" : "";
    return `<div class="card int-card"><div class="int-h"><h3>${ic("link")} Jira</h3>${compact ? `<button class="btn sm" data-act="nav" data-route="jira">${esc(I7s("Open Jira page"))}</button>` : ""}</div>${statusLine()}
      <div class="int-btns"><button class="btn ${connected() ? "" : "primary"} sm" data-act="jira-connect" ${dis}>${connected() ? I7s("Change site") : I7s("Connect Jira")}</button>${connected() ? `<button class="btn sm" data-act="jira-projects" ${dis}>${esc(I7s("Choose projects"))}</button><button class="btn primary sm" data-act="jira-sync" ${dis}>${ic("review")}Sync now</button><button class="btn sm" data-act="jira-disconnect">Disconnect</button>` : ""}</div>
      ${msgHTML()}${pickersHTML()}
      ${compact ? "" : `<details class="int-adv"><summary>${esc(I7s("Connector name"))}</summary><label class="lbl">${esc(I7s("claude.ai connector to use"))}<input class="ctl" data-act-change="jira-server" value="${esc(c.server || "")}" placeholder="${esc(ATLASSIAN)}"></label><p class="muted small">${esc(I7("leaveEmptyUse", "Leave empty to use “{name}”.", { name: ATLASSIAN }))}</p></details>`}</div>`;
  }
  /** The Jira page: the card and the tasks linked to Jira. */
  function jiraPage() {
    const u = UI(); const c = cfg(); const dis = u.busy || mcpState !== "ready" || !connected() ? "disabled" : "";
    let h = jiraCard(false);
    if (connected()) {
      h += `<div class="card int-card"><h3>${esc(I7s("What to sync"))}</h3><p class="muted small">${esc(I7s("Issues found by this search become Trellis tasks; it's limited to the projects you chose. Sync runs only when you click Sync now."))}</p>
        <textarea class="ctl mono int-jql" rows="2" data-act-change="jira-jql" aria-label="${esc(I7s("Jira search (JQL)"))}">${esc(c.jql || JQL_DEFAULT)}</textarea>
        <div class="int-btns"><button class="btn primary sm" data-act="jira-sync" ${dis}>${ic("review")}Sync now</button>${c.jql && c.jql !== JQL_DEFAULT ? `<button class="btn sm" data-act="jira-jql-reset">${esc(I7s("Use default search"))}</button>` : ""}</div></div>`;
    }
    const r = u.result;
    if (r) {
      h += `<div class="card int-card"><h3>${esc(I7s("Last sync"))}</h3><div class="int-stats">${[["Created", r.created], ["Updated", r.updated], ["Completed", r.completed], ["Unchanged", r.unchanged]].map(([k, v]) => `<div><b>${v || 0}</b><span>${esc(I7s(k))}</span></div>`).join("")}</div>
        ${LST(r.conflicts).length ? `<div class="lbl" style="margin-top:12px">${esc(I7s("Changed in both places (your Trellis version was kept)"))}</div><div class="int-conf">${r.conflicts.map(cf => `<div class="int-prow"><span><span class="mono">${esc(cf.key)}</span> ${esc((S.tasks[cf.id] || {}).title || cf.title)}</span><span class="int-btns"><button class="btn sm" data-act="open" data-id="${esc(cf.id)}">Open</button><button class="btn sm" data-act="jira-use-remote" data-id="${esc(cf.id)}">${esc(I7s("Use Jira version"))}</button></span></div>`).join("")}</div>` : ""}</div>`;
    }
    const linked = all().filter(t => t.ext && t.ext.system === "jira");
    if (linked.length) h += groupHTML("Linked to Jira", linked.filter(isOpen).sort(byDefault), { always: true, emptyText: "Every linked task is done." }) + doneToggle("jira", linked.filter(t => !isOpen(t)));
    return h;
  }
  BODY.jira = () => jiraPage(); // the route and the sidebar entry: js/integrations/connectors.js

  /* ---------------- imports */
  const KINDS = { openproject: "OpenProject", omnifocus: "OmniFocus", omniplan: "OmniPlan" };
  const opCfg = () => S.settings.openproject || { baseUrl: "" };
  /** Parse an import file of kind openproject, omnifocus or omniplan. → plan */
  function parseKind(kind, text, name) {
    if (kind === "openproject") return openProjectCSV(text, { baseUrl: opCfg().baseUrl, fileName: name });
    if (kind === "omnifocus") return omnifocusAuto(text);
    if (kind === "omniplan") return omniplanCSV(text, { fileName: name });
    return { error: I7s("Unknown import type.") };
  }
  // Update by external id matches only the open workspace's tasks that this device may edit (red team R11-03: a file
  // imported in Personal must not rewrite a task in another workspace or a shared space); a match elsewhere imports as new.
  const mayEditRec = t => { const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; return !(SP && SP.isSpaceRec(t) && !SP.canEdit(t.workspaceId)); };
  /** The live task already imported from the same external record in this workspace (red team R11-03). → task or undefined */
  function findExt(ext) { return ext && Object.values(S.tasks).find(x => !x.deletedAt && x.ext && x.ext.system === ext.system && String(x.ext.id) === String(ext.id) && Store.visible("tasks", x) && (!window.OrgWs || window.OrgWs.of(x) === window.OrgWs.active()) && mayEditRec(x)); }
  /** The import preview dialog (counts, warnings, update-by-id choice) for the pending plan. */
  function previewModal() {
    const pd = S.ui.intPending; if (!pd) return;
    const pl = pd.plan;
    if (pl.error) { openModal(`<h2>Import from ${esc(KINDS[pd.kind])}</h2><p class="sub">${esc(pd.name)}</p><div class="int-msg err">${esc(pl.error)}</div><div class="row-btns"><button class="btn" data-act="close-modal">Close</button></div>`); return; }
    const c = pl.counts; const upd = pl.tasks.filter(t => findExt(t.ext)).length;
    const chips = [[c.tasks - upd, "new tasks"], [upd, "updates"], [c.projects, "projects"], [c.areas, "areas"], [c.steps, "checklist steps"], [c.relations, "subtask links"], [c.done, "completed"]].filter(([n]) => n).map(([n, l]) => `<span class="chip">${n} ${esc(I7s(l))}</span>`).join("");
    openModal(`<h2>Import from ${esc(KINDS[pd.kind])}</h2><p class="sub">${esc(pd.name)}</p>
      <div class="int-chips">${chips || `<span class="chip">Nothing to import</span>`}</div>
      ${pd.kind === "openproject" ? `<label class="lbl int-base">${esc(I7s("OpenProject address for links (optional)"))}<input class="ctl" data-act-change="op-base-preview" value="${esc(opCfg().baseUrl || "")}" placeholder="${esc(I7s("https://openproject.example.com"))}"></label>` : ""}
      ${pl.warnings.length ? `<ul class="int-warn">${pl.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join("")}${pl.warnings.length > 8 ? `<li>${pl.warnings.length - 8} more</li>` : ""}</ul>` : ""}
      ${pl.tasks.length ? `<div class="lbl">First tasks</div><ul class="int-sample">${pl.tasks.slice(0, 6).map(t => `<li>${esc(t.title)}${t.status === "done" ? ` <span class="muted">${esc(I7s("(done)"))}</span>` : ""}</li>`).join("")}</ul>` : ""}
      <div class="row-btns"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="int-apply" ${pl.tasks.length || pl.projects.length ? "" : "disabled"}>${esc(I7s("Import"))}</button></div>`);
  }
  /** Apply a plan: map keys → ids, create areas/projects/tasks/relations; tasks with a known ext id are updated. Returns an undo record. */
  function applyPlan(pl, opts = {}) {
    const rec = { tasks: [], projects: [], areas: [], updated: [], label: opts.label || "import" };
    const aMap = {}, pMap = {}, tMap = {};
    S.settings.areas = S.settings.areas || [];
    pl.areas.forEach(a => {
      const ex = visibleAreas().find(x => x.name.toLowerCase() === a.name.toLowerCase());
      if (ex) aMap[a.key] = ex.id; else { const na = { id: newId(), name: a.name, color: PALETTE[visibleAreas().length % PALETTE.length] }; S.settings.areas.push(na); aMap[a.key] = na.id; rec.areas.push(na.id); }
    });
    if (rec.areas.length) saveSettings();
    pl.projects.forEach(pp => {
      const ex = opts.reuseProjects && activeProjects().find(x => x.name.toLowerCase() === pp.name.toLowerCase());
      if (ex) { pMap[pp.key] = ex.id; return; }
      const np = createProject({ name: pp.name, areaId: aMap[pp.areaKey] || null, notes: pp.notes || "", due: pp.due || null, status: pp.status === "archived" ? "archived" : pp.status === "someday" ? "someday" : "active" });
      pMap[pp.key] = np.id; rec.projects.push(np.id);
    });
    pl.tasks.forEach(pt => {
      const f = {}; Object.keys(pt).forEach(k => { if (!["key", "projectKey", "areaKey", "sectionKey", "parentKey"].includes(k)) f[k] = pt[k]; });
      f.projectId = pMap[pt.projectKey] || null; f.areaId = f.projectId ? null : (aMap[pt.areaKey] || null);
      f.contexts = LST(pt.contexts).map(ensureContext); f.tags = LST(pt.tags).map(ensureTag);
      f.assignee = pt.assignee ? ensurePerson(pt.assignee) : "";
      f.steps = LST(pt.steps).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      if (f.createdAt == null) delete f.createdAt;
      const isDone = f.status === "done" || f.status === "archived";
      if (isDone) { f.completedAt = f.completedAt || Date.now(); if (f.status === "done") f.percent = 100; if (f.status === "archived") f.archivedAt = f.archivedAt || Date.now(); } else f.completedAt = null;
      const ex = findExt(pt.ext);
      if (ex) {
        rec.updated.push(clone(ex));
        if (isDoneStatus(ex) && !isDone) { f.completedAt = null; }
        if (isDoneStatus(ex) && isDone) { delete f.completedAt; }
        if (!LST(pt.steps).length) delete f.steps;
        Object.assign(ex, f); placeInBuckets(ex, isDone ? "done" : "reopen"); saveTask(ex); tMap[pt.key] = ex.id;
      } else { const t = createTask(f); tMap[pt.key] = t.id; rec.tasks.push(t.id); }
    });
    pl.tasks.forEach(pt => {
      if (!pt.parentKey || !tMap[pt.parentKey] || !tMap[pt.key]) return;
      const child = S.tasks[tMap[pt.key]];
      if (LST(child.relations).some(r => r.kind === "parenttask" && r.taskId === tMap[pt.parentKey])) return;
      relateTasks(tMap[pt.parentKey], tMap[pt.key], "subtask");
    });
    return rec;
  }
  /** Undo an import: purge the tasks it made and put back the ones it updated. */
  function undoImport(rec) {
    if (!rec) return;
    rec.tasks.forEach(id => { if (S.tasks[id]) purgeTask(id); });
    rec.updated.forEach(old => { if (S.tasks[old.id]) { Store.place("tasks", old); saveTask(old); } });
    rec.projects.forEach(id => { const p = S.projects[id]; if (p) { delete S.projects[id]; persistProject(p, true); } });
    if (rec.areas.length) { setSetting("areas", LST(S.settings.areas).filter(a => !rec.areas.includes(a.id))); }
    scheduleRender();
  }
  /** A picked file's text (UTF-8 or UTF-16 by BOM). → Promise<string> */
  async function readFile(file) {
    const buf = file.arrayBuffer ? await file.arrayBuffer() : await new Response(file).arrayBuffer();
    return decodeBytes(new Uint8Array(buf));
  }
  /** Settings → Integrations: the Jira card and the OpenProject, OmniFocus and OmniPlan import / export rows. */
  function settingsHTML() {
    const last = S.ui.intLast;
    const fileBtn = (kind, accept, label) => `<label class="btn sm int-file">${ic("archive")}${label}<input type="file" accept="${accept}" data-act-change="int-file" data-kind="${kind}"></label>`;
    return `<div class="int-wrap">
      ${jiraCard(true)}
      <div class="card int-card"><h3>OpenProject</h3><p class="muted small">${esc(I7s("There's no OpenProject connector, so this works with files. Export work packages as CSV in OpenProject, then import them here. Importing the same file again updates those tasks instead of adding copies."))}</p>
        <label class="lbl">${esc(I7s("OpenProject address (optional, for links)"))}<input class="ctl" data-act-change="op-base" value="${esc(opCfg().baseUrl || "")}" placeholder="${esc(I7s("https://openproject.example.com"))}"></label>
        <div class="int-btns">${fileBtn("openproject", ".csv,text/csv", I7s("Import CSV"))}<button class="btn sm" data-act="op-export" data-v="all">${esc(I7s("Export all as CSV"))}</button>${S.sel.size ? `<button class="btn sm" data-act="op-export" data-v="sel">Export ${S.sel.size} selected</button>` : ""}</div>
        <p class="muted small">${esc(I7s("OpenProject reads CSV through its importer or its API; the export uses its column names (Subject, Status, Finish date…)."))}</p></div>
      <div class="card int-card"><h3>OmniFocus</h3><p class="muted small">${esc(I7s("Import an OmniFocus CSV export (UTF-8 or UTF-16), an Omni Automation JSON export, or a ZIP holding either. Folders become areas, tags become contexts, flagged actions become starred and high priority."))}</p>
        <div class="int-btns">${fileBtn("omnifocus", ".csv,.json,.txt,.zip,text/csv,application/json,application/zip", I7s("Import CSV, JSON or ZIP"))}</div></div>
      <div class="card int-card"><h3>OmniPlan</h3><p class="muted small">${esc(I7s("Import an OmniPlan CSV export. The outline (WBS) becomes subtasks, effort becomes the time estimate and 100% complete tasks are marked done."))}</p>
        <div class="int-btns">${fileBtn("omniplan", ".csv,text/csv", I7s("Import CSV"))}</div></div>
      ${last ? `<div class="callout"><p>Last import: ${esc(last.summary)}</p><button class="btn sm" data-act="int-undo">Undo import</button></div>` : ""}
    </div>`;
  }
  /** Export all (or the selected) tasks as an OpenProject CSV. */
  function exportOP(which) {
    const ts = which === "sel" ? [...S.sel].map(id => S.tasks[id]).filter(Boolean) : all();
    if (!ts.length) { toast("There are no tasks to export."); return; }
    const csv = openProjectExportCSV(ts, S.tasks);
    const fn = `trellis-openproject-${today()}.csv`;
    if (CAP.downloads) Promise.resolve(CAP.downloads.save({ filename: fn, data: csv })).then(() => toast(`Saved ${plural(ts.length, "task")} as CSV`), () => toast("The CSV wasn't saved."));
    else Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(csv)).then(() => toast("CSV copied to the clipboard"), () => toast("Couldn't copy the CSV."));
  }

  /* ---------------- actions */
  Object.assign(ACT, {
    "jira-connect": () => connect(),
    "jira-site": (el, e, c) => chooseSite(c.v),
    "jira-projects": () => loadProjects(),
    "jira-cancel-pick": () => { const u = UI(); u.projects = null; u.sites = null; u.msg = ""; scheduleRender(); },
    "jira-sync": () => syncNow(),
    "jira-disconnect": (el) => {
      if (el.dataset.confirm !== "1") { el.dataset.confirm = "1"; el.textContent = I7s("Confirm disconnect"); el.classList.add("danger"); return; }
      const keep = cfg().server; setSetting("jira", Object.assign(DEF_CFG(), { server: keep })); Object.assign(UI(), { sites: null, projects: null, result: null, msg: I7s("Disconnected. Linked tasks keep their Jira links."), kind: "info" }); scheduleRender();
    },
    "jira-server": el => { cfgW().server = el.value.trim(); descs = {}; saveSettings(); },
    "jira-jql": el => { cfgW().jql = el.value.trim() === JQL_DEFAULT ? "" : el.value.trim(); saveSettings(); },
    "jira-jql-reset": () => { cfgW().jql = ""; saveSettings(); },
    "form:jira-projects": f => {
      const u = UI(); const checked = $$("input[name=p]:checked", f).map(x => x.value);
      const c = cfgW();
      c.projects = checked.map(k => { const p = LST(u.projects).find(x => x.key === k) || { key: k, name: k, issueTypes: [] }; const sel = f.querySelector(`[name="map-${CSS.escape(k)}"]`); return { key: k, name: p.name, trellisProjectId: (sel && sel.value) || null, issueTypes: p.issueTypes || [] }; });
      saveSettings(); u.projects = null; say(checked.length ? `Saved. ${plural(checked.length, "project")} will sync.` : I7s("Saved. With no projects chosen, every issue your search finds will sync."), "ok");
    },
    "jira-use-remote": (el, e, c) => { e.stopPropagation(); useJiraVersion(c.id); },
    "jira-close": (el, e, c) => closeInJira(c.id),
    "jira-trans": (el, e, c) => { closeModal(); closeInJira(c.id, c.v); },
    "jira-comment": (el, e, c) => commentToJira(c.id),
    "jira-push": (el, e, c) => pushToJira(c.id),
    "jira-refresh": (el, e, c) => refreshIssue(c.id),
    "jira-new": (el, e, c) => createIssueModal(c.id),
    "jira-new-proj": el => { const sel = el.form && el.form.type; if (!sel || !S.ui.jiraTypes) return; const tl = S.ui.jiraTypes(el.value); sel.innerHTML = tl.map(x => `<option ${x === "Task" ? "selected" : ""}>${esc(x)}</option>`).join(""); },
    "form:jira-create": f => createIssue(f.dataset.id, f.project.value, f.type.value),
    integrations: () => openModal(`<h2>${esc(I7s("Import & export"))}</h2><p class="sub">${esc(I7s("Jira, OpenProject, OmniFocus and OmniPlan."))}</p>${settingsHTML()}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(I7s("Close"))}</button></div>`),
    "op-base": el => { setSetting("openproject", { baseUrl: el.value.trim().replace(/\/+$/, "") }); },
    "op-base-preview": el => { setSetting("openproject", { baseUrl: el.value.trim().replace(/\/+$/, "") }); const pd = S.ui.intPending; if (pd) { pd.plan = parseKind(pd.kind, pd.text, pd.name); previewModal(); } },
    "op-export": (el, e, c) => exportOP(c.v),
    "int-file": async el => {
      const file = el.files && el.files[0]; const kind = el.dataset.kind; if (!file) return;
      try {
        let text;
        if (/\.zip$/i.test(file.name) && typeof Zip !== "undefined") { const inner = (await Zip.read(file)).filter(f => /\.(csv|json|txt)$/i.test(f.name) && !/(^|\/)(__MACOSX\/|\._)/.test(f.name)); if (!inner.length) throw new Error("no files"); text = decodeBytes(inner[0].data); }
        else text = await readFile(file);
        if (typeof recoverySnapshot === "function") recoverySnapshot("Before import");
        S.ui.intPending = { kind, name: file.name, text, plan: parseKind(kind, text, file.name) };
      } catch (err) { S.ui.intPending = { kind, name: file.name, text: "", plan: { error: I7s("The file couldn't be read.") } }; }
      el.value = ""; previewModal();
    },
    "int-apply": () => {
      const pd = S.ui.intPending; if (!pd || pd.plan.error) return;
      const rec = applyPlan(pd.plan, { reuseProjects: pd.kind === "openproject", label: KINDS[pd.kind] });
      const summary = `${KINDS[pd.kind]}: ${plural(rec.tasks.length, "new task")}${rec.updated.length ? `, ${rec.updated.length} updated` : ""}${rec.projects.length ? `, ${plural(rec.projects.length, "project")}` : ""}`;
      S.ui.intLast = Object.assign(rec, { summary }); S.ui.intPending = null;
      openModal(`<h2>${esc(I7s("Imported"))}</h2><p class="sub">${esc(summary)}.</p>${pd.plan.warnings.length ? `<ul class="int-warn">${pd.plan.warnings.slice(0, 5).map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}<div class="row-btns"><button class="btn" data-act="int-undo">Undo import</button><button class="btn primary" data-act="close-modal">Done</button></div>`);
      toast(I7("t.Imported", "Imported {summary}", { summary: summary }), () => { undoImport(rec); if (S.ui.intLast === rec) S.ui.intLast = null; });
    },
    "int-undo": () => { const rec = S.ui.intLast; if (!rec) return; undoImport(rec); S.ui.intLast = null; closeModal(); toast(I7("t.Undidtheimport", "Undid the {label} import", { label: rec.label })); scheduleRender(); },
  });

  addStyle(`
.int-wrap{display:flex;flex-direction:column;gap:12px;min-width:0}
.int-card{display:flex;flex-direction:column;gap:8px;min-width:0;margin-bottom:12px}
.int-wrap .int-card{margin-bottom:0}
.int-card h3{margin:0;font-family:var(--f-display);font-size:16px;display:flex;align-items:center;gap:6px}
.int-card p{margin:0}
.int-h{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.int-btns{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.int-msg{font-size:13px;padding:8px 10px;border-radius:8px;background:var(--surface-2);color:var(--fg);border:1px solid var(--line);overflow-wrap:anywhere}
.int-msg.err{border-color:var(--warn);color:var(--warn)}
.int-msg.ok{border-color:var(--ok);color:var(--ok)}
.int-pick{display:flex;flex-direction:column;gap:8px;padding-top:6px;border-top:1px solid var(--line)}
.int-plist,.int-conf{display:flex;flex-direction:column;gap:6px}
.int-prow{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--line);min-width:0}
.int-prow > span:first-child{min-width:0;overflow-wrap:anywhere}
.int-prow select{max-width:100%}
.int-chk{display:flex;gap:8px;align-items:center;min-width:0}
.int-jql{width:100%;box-sizing:border-box;resize:vertical;font-family:var(--f-mono);font-size:13px}
.int-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(80px,1fr));gap:8px}
.int-stats div{background:var(--surface-2);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column}
.int-stats b{font-size:20px;font-family:var(--f-display)}
.int-stats span{font-size:12px;color:var(--muted)}
.int-sec{display:flex;flex-direction:column;gap:6px}
.int-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.int-key{color:var(--accent);font-weight:600;text-decoration:none}
.int-btns a.btn,.int-line a.btn{text-decoration:none;color:var(--fg)}
.int-st.done{color:var(--ok)}
.int-st.indeterminate{color:var(--accent)}
.int-file{position:relative;overflow:hidden;cursor:pointer}
.int-file input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.int-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.int-warn{margin:8px 0;padding-left:18px;color:var(--warn);font-size:13px}
.int-sample{margin:4px 0 0;padding-left:18px;font-size:13px;overflow-wrap:anywhere}
.int-base{display:flex;flex-direction:column;gap:4px;margin:6px 0}
.int-adv summary{cursor:pointer;color:var(--muted);font-size:13px}
.int-adv label{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.int-card label.lbl{display:flex;flex-direction:column;gap:4px}
.int-card .ctl{max-width:100%;box-sizing:border-box}
.small{font-size:12px}
`);

  refreshSettingsSoon(); // Settings → Integrations (js/review/flows.js) shows this file's section once it is here
  return { pure, JIRA_TOOLS, ATLASSIAN, MANIFEST, drawerSection, settingsHTML, applyPlan, undoImport, jiraPage, syncNow, connect, closeInJira, offerClose, errMsg, _resetDescriptions: () => { descs = {}; } };
})();
if (typeof module !== "undefined") module.exports = Integrations;
