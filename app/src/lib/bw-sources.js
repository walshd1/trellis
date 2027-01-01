/* Issue trackers from Bugwarrior's documented service list (Taskwarrior audit row 203), on the Sources.SOURCES contract of
 * js/integrations/sources.js: fetch(p, o) → items, close / reopen(p, item, o) (status write-back when the source has
 * "Completing the task closes it there" on). Pure UMD module, no DOM: the app loads it on first use (js/integrations/issue-providers.js),
 * the sync server vendors it (server/scripts/vendor.js → vendor/bw-sources.js) for its SSRF-safe runner
 * (server/src/integrations.js). Every request goes through Sources.http with the fetch the caller passes in o.fetch (the app's
 * SourcesUI fetch, the server's safe fetch): nothing here opens a connection of its own.
 * Clean-room, from each service's public REST documentation (no Bugwarrior or other code read). Unverified against the
 * real services: tests use local fakes that follow the documented shapes and auth (server/test/bw-sources.test.js).
 *   youtrack     YouTrack REST: GET /api/issues?query=for: me (permanent token, Bearer); close / reopen with POST /api/commands
 *                ("State Fixed" / "State Open", or the source's closeCommand / reopenCommand)
 *   bugzilla     Bugzilla 5 REST: GET /rest/bug?assigned_to=<login> (X-BUGZILLA-API-KEY; login from the account field or
 *                GET /rest/whoami); PUT /rest/bug/{id} {status: RESOLVED, resolution: FIXED} / {status: CONFIRMED}
 *   pagure       Pagure API 0: GET /api/0/user/<user>/issues?assignee=1 (Authorization: token …; user from the account
 *                field or POST /api/0/-/whoami); POST /api/0/<repo>/issue/{id}/status (form status=Closed / Open)
 *   taiga        Taiga API v1 (auth token, Bearer): GET /api/v1/users/me, then user stories, tasks and issues assigned to
 *                that id (x-disable-pagination); PATCH with the project's first closed / open status and the item's version
 *   phabricator  Conduit: POST /api/user.whoami, /api/maniphest.search (constraints[assigned]), /api/maniphest.edit
 *                (status resolved / open); api.token in the form body
 *   todoist      Todoist API v1 (Bearer): GET /api/v1/tasks (open, mine or unassigned), /api/v1/tasks/completed/
 *                by_completion_date (the last 30 days, so a task completed there completes here), /api/v1/projects;
 *                POST /api/v1/tasks/{id}/close | reopen
 *   kanboard     Kanboard JSON-RPC (POST /jsonrpc.php, login + personal token, Basic): getMe, getMyProjects,
 *                getAllTasks (open and closed, owner = me); closeTask / openTask
 *   shortcut     Shortcut REST v3 (Shortcut-Token header): GET /api/v3/member, /api/v3/search/stories?query=owner:<me>;
 *                PUT /api/v3/stories/{id} {workflow_state_id} with the workflow's done / unstarted state
 *   trac         Trac with the XML-RPC plug-in's JSON-RPC (POST /login/rpc, login + password, Basic): ticket.query
 *                (owner = login), system.multicall of ticket.get; ticket.update with action resolve (fixed) / reopen
 * API: TrellisBwSources {installSources(Sources) → added type names, TYPES, WEB_NAMES, normalize: {youtrack, bugzilla, pagure,
 * taiga, phabricator, todoist, kanboard, shortcut, trac}}. */
/** @typedef {{key: string, title: string, notes: string, url: string, state: string, updatedAt: number, due: string | null, labels: string[], priority: number, list: string, ref: any}} Item */
const msOf = (/** @type {any} */ v) => { if (v == null || v === "") return 0; if (typeof v === "number") return v < 1e11 ? v * 1000 : v; if (/^\d{9,10}$/.test(String(v))) return +v * 1000; if (/^\d{12,}$/.test(String(v))) return +v; const n = Date.parse(String(v)); return Number.isFinite(n) ? n : 0; };
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const trim = (/** @type {any} */ s, n = 4000) => String(s == null ? "" : s).slice(0, n);
const base = (/** @type {any} */ p, /** @type {string} */ def = "") => (String((p && p.baseUrl) || "").trim() || def).replace(/(?<!\/)\/+$/, "");
/** @type {(cond: any, msg: string) => asserts cond} */
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
const b64 = (/** @type {string} */ s) => (/** @type {any} */ (globalThis).Buffer ? /** @type {any} */ (globalThis).Buffer.from(String(s), "utf8").toString("base64") : btoa(unescape(encodeURIComponent(String(s)))));
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const pad = (/** @type {number} */ n) => String(n).padStart(2, "0");
const dayOf = (/** @type {any} */ v) => { if (!v) return null; if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); const ms = msOf(v); if (!ms) return null; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const enc = encodeURIComponent;
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const jsonH = (/** @type {Record<string, string>} */ h) => Object.assign({ "Content-Type": "application/json" }, h);
const formH = (/** @type {Record<string, string>} */ h) => Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, h);
const form = (/** @type {Record<string, any>} */ o) => Object.keys(o).filter(k => o[k] != null).map(k => `${enc(k)}=${enc(o[k])}`).join("&");
/** l when it is an array, else an empty one (a service answered with something else). @param {any} l @returns {any[]} */
const arr = l => (Array.isArray(l) ? l : []);
const strs = (/** @type {any} */ l) => arr(l).map(x => (x && typeof x === "object" ? x.name || x[0] : x)).filter(x => x != null && x !== "").map(String);
/** @type {any} */ let GXR = null;
// dup-ok: lib/ module, self-contained (required by the server and the CLI without js/)
const H = (/** @type {any} */ f, /** @type {string} */ url, /** @type {any} */ o) => GXR.http(f, url, o);

/* ---------- YouTrack ---------- */
const YT_FIELDS = "id,idReadable,summary,description,updated,resolved,project(name,shortName),tags(name),customFields(name,value(name))";
const ytH = (/** @type {any} */ p) => ({ Accept: "application/json", Authorization: "Bearer " + p.token });
const YT_PRI = /** @type {Record<string, number>} */ ({ "show-stopper": 4, critical: 4, major: 3, normal: 2, minor: 1 });
/** @param {any[]} list @param {string} b @returns {Item[]} */
function normalizeYoutrack(list, b) {
  return arr(list).filter(i => i && (i.idReadable || i.id)).map(i => {
    /** @param {string} name */
    const cf = name => { const f = (i.customFields || []).find((/** @type {any} */ x) => x && String(x.name).toLowerCase() === name); return f ? f.value : null; };
    const pr = cf("priority"); const due = cf("due date"); const k = String(i.idReadable || i.id);
    return { key: k, title: `${i.summary || "Issue"} (${k})`, notes: trim(i.description), url: b ? `${b}/issue/${k}` : "", state: i.resolved ? "closed" : "open", updatedAt: msOf(i.updated),
      due: typeof due === "number" ? dayOf(due) : null, labels: strs(i.tags), priority: pr && pr.name ? YT_PRI[String(pr.name).toLowerCase()] || 0 : 0, list: (i.project && (i.project.name || i.project.shortName)) || "YouTrack", ref: { id: i.id || k, idReadable: k } };
  });
}
const ytCommand = (/** @type {any} */ p, /** @type {any} */ item, /** @type {any} */ o, /** @type {string} */ q) => H(o.fetch, `${base(p)}/api/commands`, { method: "POST", headers: jsonH(ytH(p)), body: JSON.stringify({ query: q, issues: [{ idReadable: item.ref.idReadable }] }) });

/* ---------- Bugzilla ---------- */
const bzH = (/** @type {any} */ p) => ({ Accept: "application/json", "X-BUGZILLA-API-KEY": String(p.token || "") });
const BZ_PRI = /** @type {Record<string, number>} */ ({ p1: 4, highest: 4, p2: 3, high: 3, p3: 2, normal: 2, p4: 1, low: 1, p5: 1, lowest: 1 });
/** @param {any[]} list @param {string} b @returns {Item[]} */
function normalizeBugzilla(list, b) {
  return arr(list).filter(x => x && x.id != null).map(x => {
    const open = x.is_open != null ? !!x.is_open : !/^(RESOLVED|VERIFIED|CLOSED)$/i.test(String(x.status || ""));
    return { key: String(x.id), title: `${x.summary || "Bug"} (bug ${x.id})`, notes: trim([x.component ? "Component: " + x.component : "", x.whiteboard ? "Whiteboard: " + x.whiteboard : ""].filter(Boolean).join("\n")), url: b ? `${b}/show_bug.cgi?id=${x.id}` : "",
      state: open ? "open" : "closed", updatedAt: msOf(x.last_change_time), due: x.deadline ? dayOf(x.deadline) : null, labels: strs(x.keywords), priority: BZ_PRI[String(x.priority || "").toLowerCase()] || 0, list: x.product || "Bugzilla", ref: { id: x.id } };
  });
}

/* ---------- Pagure ---------- */
const pgH = (/** @type {any} */ p) => ({ Accept: "application/json", Authorization: "token " + p.token });
/** @param {any[]} list @param {string} b @returns {Item[]} */
function normalizePagure(list, b) {
  return arr(list).filter(i => i && i.id != null && i.project).map(i => {
    const repo = String(i.project.url_path || i.project.fullname || i.project.name || "");
    return { key: `${repo}#${i.id}`, title: `${i.title || "Issue"} (${i.project.name || repo}#${i.id})`, notes: trim(i.content), url: i.full_url || (b ? `${b}/${repo}/issue/${i.id}` : ""), state: String(i.status || "").toLowerCase() === "open" ? "open" : "closed",
      updatedAt: msOf(i.last_updated || i.date_created), due: null, labels: strs(i.tags), priority: 0, list: i.project.name || "Pagure", ref: { repo, id: i.id } };
  });
}

/* ---------- Taiga ---------- */
const TG = "https://api.taiga.io";
const tgH = (/** @type {any} */ p) => ({ Accept: "application/json", Authorization: "Bearer " + p.token, "x-disable-pagination": "True" });
const TG_KINDS = /** @type {[string, string, string][]} */ ([["userstories", "us", "userstory-statuses"], ["tasks", "task", "task-statuses"], ["issues", "issue", "issue-statuses"]]);
const tgWeb = (/** @type {string} */ api) => (/^https:\/\/api\.taiga\.io$/i.test(api) ? "https://tree.taiga.io" : api);
/** @param {any[]} rows [{kind, item}] @param {string} api @returns {Item[]} */
function normalizeTaiga(rows, api) {
  return arr(rows).filter(r => r && r.item && r.item.id != null).map(({ kind, item: x }) => {
    const k = TG_KINDS.find(t => t[0] === kind) || TG_KINDS[1]; const pi = x.project_extra_info || {};
    return { key: `${k[0]}:${x.id}`, title: `${x.subject || "Item"} (#${x.ref != null ? x.ref : x.id})`, notes: trim(x.description), url: pi.slug ? `${tgWeb(api)}/project/${pi.slug}/${k[1]}/${x.ref}` : "", state: x.is_closed ? "closed" : "open",
      updatedAt: msOf(x.modified_date), due: x.due_date ? dayOf(x.due_date) : null, labels: strs(x.tags), priority: 0, list: pi.name || "Taiga", ref: { kind: k[0], id: x.id, project: x.project } };
  });
}
async function tgSet(/** @type {any} */ p, /** @type {any} */ item, /** @type {any} */ o, /** @type {boolean} */ closed) {
  const api = base(p, TG); const k = TG_KINDS.find(t => t[0] === item.ref.kind); need(k, "Unknown Taiga item.");
  const st = ((await H(o.fetch, `${api}/api/v1/${k[2]}?project=${enc(item.ref.project)}`, { headers: tgH(p) })).json || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (a.order || 0) - (b.order || 0));
  const target = st.find((/** @type {any} */ s) => !!s.is_closed === closed); need(target, closed ? "This Taiga project has no closed status." : "This Taiga project has no open status.");
  const cur = (await H(o.fetch, `${api}/api/v1/${k[0]}/${enc(item.ref.id)}`, { headers: tgH(p) })).json || {}; // version changes on every edit: read it fresh
  await H(o.fetch, `${api}/api/v1/${k[0]}/${enc(item.ref.id)}`, { method: "PATCH", headers: jsonH(tgH(p)), body: JSON.stringify({ status: target.id, version: cur.version }) });
}

/* ---------- Phabricator (Conduit) ---------- */
/** Conduit's form encoding: nested objects and lists as a[b][0]=… @param {any} v @param {string} pre @param {string[]} out */
const flat = (v, pre, out) => { if (v && typeof v === "object") Object.keys(v).forEach(k => flat(v[k], pre ? `${pre}[${k}]` : k, out)); else if (v != null) out.push(`${enc(pre)}=${enc(v)}`); return out; };
async function conduit(/** @type {any} */ p, /** @type {any} */ o, /** @type {string} */ method, /** @type {any} */ params) {
  const r = await H(o.fetch, `${base(p)}/api/${method}`, { method: "POST", headers: formH({ Accept: "application/json" }), body: flat(Object.assign({ "api.token": p.token }, params), "", []).join("&") });
  const j = r.json || {}; if (j.error_code) throw { code: /token|auth|session/i.test(String(j.error_code) + " " + String(j.error_info || "")) ? "needs_reauth" : "tool_error", message: trim(j.error_info || j.error_code, 200) };
  return j.result || {};
}
const PH_CLOSED = new Set(["resolved", "wontfix", "invalid", "duplicate", "spite"]);
/** @param {any[]} list @param {string} b @returns {Item[]} */
function normalizePhabricator(list, b) {
  return arr(list).filter(x => x && x.id != null).map(x => {
    const f = x.fields || {}; const sv = String((f.status && f.status.value) || ""); const pv = +((f.priority && f.priority.value) || 0);
    return { key: String(x.phid || x.id), title: `${f.name || "Task"} (T${x.id})`, notes: trim(f.description && typeof f.description === "object" ? f.description.raw : f.description), url: b ? `${b}/T${x.id}` : "", state: f.dateClosed || PH_CLOSED.has(sv) ? "closed" : "open",
      updatedAt: msOf(f.dateModified), due: null, labels: [], priority: pv >= 100 ? 4 : pv >= 80 ? 3 : pv >= 50 ? 2 : pv > 0 ? 1 : 0, list: "Phabricator", ref: { id: x.id, phid: x.phid } };
  });
}

/* ---------- Todoist ---------- */
const TD = "https://api.todoist.com";
// dup-ok: Todoist's header builder, the same shape as YouTrack's ytH (kept per source, as before the ES module move)
const tdH = (/** @type {any} */ p) => ({ Accept: "application/json", Authorization: "Bearer " + p.token });
/** @param {any[]} list @param {Map<string, string>} projects @param {boolean} [closed] @returns {Item[]} */
function normalizeTodoist(list, projects, closed) {
  return arr(list).filter(t => t && t.id != null).map(t => ({
    key: String(t.id), title: t.content || "Task", notes: trim(t.description), url: `https://app.todoist.com/app/task/${t.id}`, state: closed || t.checked || t.is_completed || t.completed_at ? "closed" : "open",
    updatedAt: msOf(t.updated_at || t.completed_at || t.added_at), due: t.due && t.due.date ? dayOf(t.due.date) : null, labels: strs(t.labels), priority: t.priority > 1 ? t.priority : 0,
    list: projects.get(String(t.project_id)) || "Todoist", ref: { id: String(t.id) } }));
}
async function tdPages(/** @type {any} */ p, /** @type {any} */ o, /** @type {string} */ path, /** @type {string} */ key) {
  const out = []; let cur = "";
  for (let i = 0; i < 20; i++) {
    const r = (await H(o.fetch, `${base(p, TD)}${path}${path.includes("?") ? "&" : "?"}limit=200${cur ? "&cursor=" + enc(cur) : ""}`, { headers: tdH(p) })).json || {};
    out.push(...(r[key] || [])); cur = r.next_cursor; if (!cur) break;
  }
  return out;
}

/* ---------- Kanboard (JSON-RPC) ---------- */
let rpcN = 0;
async function kbCall(/** @type {any} */ p, /** @type {any} */ o, /** @type {string} */ method, /** @type {any} */ params) {
  const r = await H(o.fetch, `${base(p)}/jsonrpc.php`, { method: "POST", headers: jsonH({ Accept: "application/json", Authorization: "Basic " + b64(`${p.user}:${p.token}`) }), body: JSON.stringify({ jsonrpc: "2.0", method, id: ++rpcN, params: params || {} }) });
  const j = r.json || {}; if (j.error) throw { code: "tool_error", message: trim(j.error.message || "Kanboard refused the request", 200) };
  return j.result;
}
/** @param {any[]} list @param {string} b @param {Map<string, string>} projects @returns {Item[]} */
function normalizeKanboard(list, b, projects) {
  return arr(list).filter(t => t && t.id != null).map(t => {
    const pr = +t.priority || 0;
    return { key: String(t.id), title: `${t.title || "Task"} (#${t.id})`, notes: trim(t.description), url: t.url || (b ? `${b}/?controller=TaskViewController&action=show&task_id=${t.id}&project_id=${t.project_id}` : ""), state: String(t.is_active) === "0" ? "closed" : "open",
      updatedAt: msOf(+t.date_modification || 0), due: +t.date_due ? dayOf(+t.date_due) : null, labels: [], priority: Math.min(3, Math.max(0, pr)), list: projects.get(String(t.project_id)) || "Kanboard", ref: { id: +t.id } };
  });
}

/* ---------- Shortcut ---------- */
const SC = "https://api.app.shortcut.com";
const scH = (/** @type {any} */ p) => ({ Accept: "application/json", "Shortcut-Token": String(p.token || "") });
/** @param {any[]} list @returns {Item[]} */
function normalizeShortcut(list) {
  return arr(list).filter(s => s && s.id != null).map(s => ({
    key: String(s.id), title: `${s.name || "Story"} (sc-${s.id})`, notes: trim(s.description), url: s.app_url || "", state: s.completed || s.archived ? "closed" : "open", updatedAt: msOf(s.updated_at),
    due: s.deadline ? dayOf(s.deadline) : null, labels: strs(s.labels), priority: 0, list: s.story_type ? "Shortcut " + s.story_type + "s" : "Shortcut", ref: { id: s.id, workflowId: s.workflow_id } }));
}
async function scSet(/** @type {any} */ p, /** @type {any} */ item, /** @type {any} */ o, /** @type {string[]} */ types) {
  const w = (await H(o.fetch, `${base(p, SC)}/api/v3/workflows/${enc(item.ref.workflowId)}`, { headers: scH(p) })).json || {};
  const st = (w.states || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (a.position || 0) - (b.position || 0));
  const target = types.map(t => st.find((/** @type {any} */ s) => s.type === t)).find(Boolean); need(target, "This Shortcut workflow has no matching state.");
  await H(o.fetch, `${base(p, SC)}/api/v3/stories/${enc(item.ref.id)}`, { method: "PUT", headers: jsonH(scH(p)), body: JSON.stringify({ workflow_state_id: target.id }) });
}

/* ---------- Trac (JSON-RPC of the XML-RPC plug-in) ---------- */
const tracDate = (/** @type {any} */ v) => (v && v.__jsonclass__ ? msOf(String(v.__jsonclass__[1] || "").replace(/^(\d{4})(\d{2})(\d{2})T/, "$1-$2-$3T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v.__jsonclass__[1] || "")) ? "" : "Z")) : msOf(v));
async function tracCall(/** @type {any} */ p, /** @type {any} */ o, /** @type {string} */ method, /** @type {any[]} */ params) {
  const r = await H(o.fetch, `${base(p)}/login/rpc`, { method: "POST", headers: jsonH({ Accept: "application/json", Authorization: "Basic " + b64(`${p.user}:${p.token}`) }), body: JSON.stringify({ method, params, id: ++rpcN }) });
  const j = r.json || {}; if (j.error) throw { code: "tool_error", message: trim(j.error.message || "Trac refused the request", 200) };
  return j.result;
}
const TRAC_PRI = /** @type {Record<string, number>} */ ({ blocker: 4, critical: 4, major: 3, minor: 1, trivial: 1 });
/** @param {any[]} list [id, created, changed, attributes] @param {string} b @returns {Item[]} */
function normalizeTrac(list, b) {
  return arr(list).filter(t => Array.isArray(t) && t[0] != null && t[3]).map(([id, , changed, a]) => ({
    key: String(id), title: `${a.summary || "Ticket"} (#${id})`, notes: trim(a.description), url: b ? `${b}/ticket/${id}` : "", state: String(a.status || "") === "closed" ? "closed" : "open", updatedAt: tracDate(changed),
    due: a.due_date ? dayOf(a.due_date) : null, labels: String(a.keywords || "").split(/[\s,]+/).filter(Boolean), priority: TRAC_PRI[String(a.priority || "").toLowerCase()] || 0, list: a.milestone || a.component || "Trac", ref: { id } }));
}

/** Add the services to Sources.SOURCES (types already there are left alone). → names added. */
function installSources(/** @type {any} */ Sources) {
  if (!Sources || !Sources.SOURCES || !Sources.http) return [];
  GXR = Sources; const S = Sources.SOURCES; const added = /** @type {string[]} */ ([]);
  const def = (/** @type {string} */ k, /** @type {any} */ d) => { if (S[k]) return; S[k] = Object.assign(d, { system: k, bw: true, webName: WEB_NAMES[k] }); added.push(k); };
  def("youtrack", {
    label: "YouTrack issues", needsToken: true, needsBase: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      need(base(p), "Enter your YouTrack address, like https://your-team.youtrack.cloud"); const out = [];
      for (let skip = 0; skip < 1000; skip += 100) { const r = await H(o.fetch, `${base(p)}/api/issues?query=${enc(p.query || "for: me")}&fields=${YT_FIELDS}&$top=100&$skip=${skip}`, { headers: ytH(p) }); const l = Array.isArray(r.json) ? r.json : []; out.push(...l); if (l.length < 100) break; }
      return normalizeYoutrack(out, base(p));
    },
    /** @param {any} p @param {any} item @param {any} o */
    close(p, item, o) { return ytCommand(p, item, o, p.closeCommand || "State Fixed"); },
    /** @param {any} p @param {any} item @param {any} o */
    reopen(p, item, o) { return ytCommand(p, item, o, p.reopenCommand || "State Open"); },
  });
  def("bugzilla", {
    label: "Bugzilla bugs", needsToken: true, needsBase: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      need(base(p), "Enter the Bugzilla address, like https://bugzilla.example.org");
      let user = String(p.user || "").trim();
      if (!user) { const w = (await H(o.fetch, `${base(p)}/rest/whoami`, { headers: bzH(p) })).json || {}; user = w.name || w.login || ""; }
      need(user, "Enter your Bugzilla login (e-mail) in the account field.");
      const r = await H(o.fetch, `${base(p)}/rest/bug?assigned_to=${enc(user)}&include_fields=id,summary,status,resolution,is_open,last_change_time,priority,product,component,keywords,deadline,whiteboard&order=${enc("changeddate DESC")}&limit=500`, { headers: bzH(p) });
      return normalizeBugzilla((r.json && r.json.bugs) || [], base(p));
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { await H(o.fetch, `${base(p)}/rest/bug/${enc(item.ref.id)}`, { method: "PUT", headers: jsonH(bzH(p)), body: JSON.stringify({ status: "RESOLVED", resolution: "FIXED" }) }); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { await H(o.fetch, `${base(p)}/rest/bug/${enc(item.ref.id)}`, { method: "PUT", headers: jsonH(bzH(p)), body: JSON.stringify({ status: p.reopenStatus || "CONFIRMED" }) }); },
  });
  def("pagure", {
    label: "Pagure issues", needsToken: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      const b = base(p, "https://pagure.io"); let user = String(p.user || "").trim();
      if (!user) { const w = (await H(o.fetch, `${b}/api/0/-/whoami`, { method: "POST", headers: pgH(p) })).json || {}; user = w.username || ""; }
      need(user, "Enter your Pagure user name in the account field.");
      const out = [];
      for (let page = 1; page <= 10; page++) {
        const j = (await H(o.fetch, `${b}/api/0/user/${enc(user)}/issues?assignee=1&author=0&status=all&page=${page}`, { headers: pgH(p) })).json || {};
        out.push(...(j.issues_assigned || [])); const pg = j.pagination_issues_assigned; if (!pg || !(pg.pages > page)) break;
      }
      return normalizePagure(out, b);
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { await H(o.fetch, `${base(p, "https://pagure.io")}/api/0/${item.ref.repo}/issue/${enc(item.ref.id)}/status`, { method: "POST", headers: formH(pgH(p)), body: form({ status: "Closed" }) }); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { await H(o.fetch, `${base(p, "https://pagure.io")}/api/0/${item.ref.repo}/issue/${enc(item.ref.id)}/status`, { method: "POST", headers: formH(pgH(p)), body: form({ status: "Open" }) }); },
  });
  def("taiga", {
    label: "Taiga items", needsToken: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      const api = base(p, TG); const me = (await H(o.fetch, `${api}/api/v1/users/me`, { headers: tgH(p) })).json || {}; need(me.id != null, "Taiga didn't say who you are; check the token.");
      const rows = /** @type {any[]} */ ([]);
      for (const [kind] of TG_KINDS) { const l = (await H(o.fetch, `${api}/api/v1/${kind}?assigned_to=${enc(me.id)}`, { headers: tgH(p) })).json; arr(l).slice(0, 1000).forEach(item => rows.push({ kind, item })); }
      return normalizeTaiga(rows, api);
    },
    /** @param {any} p @param {any} item @param {any} o */
    close(p, item, o) { return tgSet(p, item, o, true); },
    /** @param {any} p @param {any} item @param {any} o */
    reopen(p, item, o) { return tgSet(p, item, o, false); },
  });
  def("phabricator", {
    label: "Phabricator tasks", needsToken: true, needsBase: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      need(base(p), "Enter your Phabricator address"); const me = await conduit(p, o, "user.whoami", {}); need(me.phid, "Phabricator didn't say who you are; check the API token.");
      const out = []; let after = null;
      for (let i = 0; i < 10; i++) { const r = await conduit(p, o, "maniphest.search", { constraints: { assigned: [me.phid] }, order: "updated", limit: 100, after }); out.push(...(r.data || [])); after = r.cursor && r.cursor.after; if (!after) break; }
      return normalizePhabricator(out, base(p));
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { await conduit(p, o, "maniphest.edit", { objectIdentifier: item.ref.phid || "T" + item.ref.id, transactions: [{ type: "status", value: p.closeStatus || "resolved" }] }); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { await conduit(p, o, "maniphest.edit", { objectIdentifier: item.ref.phid || "T" + item.ref.id, transactions: [{ type: "status", value: "open" }] }); },
  });
  def("todoist", {
    label: "Todoist tasks", needsToken: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      const me = (await H(o.fetch, `${base(p, TD)}/api/v1/user`, { headers: tdH(p) })).json || {};
      const projects = new Map((await tdPages(p, o, "/api/v1/projects", "results")).map(x => [String(x.id), x.name]));
      /** @param {any} t */
      const mine = t => !t.responsible_uid || String(t.responsible_uid) === String(me.id);
      const open = (await tdPages(p, o, "/api/v1/tasks", "results")).filter(mine);
      const now = Date.now(); const iso = (/** @type {number} */ ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
      const done = (await tdPages(p, o, `/api/v1/tasks/completed/by_completion_date?since=${enc(iso(now - 30 * 864e5))}&until=${enc(iso(now))}`, "items")).filter(mine);
      return normalizeTodoist(open, projects).concat(normalizeTodoist(done, projects, true));
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { await H(o.fetch, `${base(p, TD)}/api/v1/tasks/${enc(item.ref.id)}/close`, { method: "POST", headers: tdH(p) }); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { await H(o.fetch, `${base(p, TD)}/api/v1/tasks/${enc(item.ref.id)}/reopen`, { method: "POST", headers: tdH(p) }); },
  });
  def("kanboard", {
    label: "Kanboard tasks", needsToken: true, needsBase: true, needsUser: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      need(base(p), "Enter your Kanboard address"); need(p.user, "Enter your Kanboard login name in the account field and a personal API token.");
      const me = await kbCall(p, o, "getMe", {}); need(me && me.id != null, "Kanboard didn't say who you are.");
      const projs = (await kbCall(p, o, "getMyProjects", {})) || []; const names = new Map(projs.map((/** @type {any} */ x) => [String(x.id), x.name]));
      const out = [];
      for (const pr of projs.slice(0, 30)) for (const status_id of [1, 0]) out.push(...((await kbCall(p, o, "getAllTasks", { project_id: +pr.id, status_id })) || []).filter((/** @type {any} */ t) => String(t.owner_id) === String(me.id)));
      return normalizeKanboard(out, base(p), names);
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { need(await kbCall(p, o, "closeTask", { task_id: item.ref.id }), "Kanboard didn't close the task."); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { need(await kbCall(p, o, "openTask", { task_id: item.ref.id }), "Kanboard didn't reopen the task."); },
  });
  def("shortcut", {
    label: "Shortcut stories", needsToken: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      const me = (await H(o.fetch, `${base(p, SC)}/api/v3/member`, { headers: scH(p) })).json || {}; need(me.mention_name || me.id, "Shortcut didn't say who you are; check the token.");
      const out = []; let next = `/api/v3/search/stories?query=${enc("owner:" + (me.mention_name || me.id))}&page_size=25&detail=full`;
      for (let i = 0; i < 20 && next; i++) { const j = (await H(o.fetch, base(p, SC) + next, { headers: scH(p) })).json || {}; out.push(...(j.data || [])); next = typeof j.next === "string" && j.next.startsWith("/api/v3/") ? j.next : ""; }
      return normalizeShortcut(out);
    },
    /** @param {any} p @param {any} item @param {any} o */
    close(p, item, o) { return scSet(p, item, o, ["done"]); },
    /** @param {any} p @param {any} item @param {any} o */
    reopen(p, item, o) { return scSet(p, item, o, ["unstarted", "started"]); },
  });
  def("trac", {
    label: "Trac tickets", needsToken: true, needsBase: true, needsUser: true,
    /** @param {any} p @param {any} o */
    async fetch(p, o) {
      need(base(p), "Enter your Trac address"); need(p.user, "Enter your Trac login in the account field and your password.");
      const ids = ((await tracCall(p, o, "ticket.query", [`owner=${p.user}&max=300&order=changetime&desc=1`])) || []).slice(0, 300);
      const res = ids.length ? (await tracCall(p, o, "system.multicall", [ids.map((/** @type {any} */ id) => ({ method: "ticket.get", params: [id] }))])) || [] : [];
      return normalizeTrac(res.map((/** @type {any} */ x) => (x && x.result) || (Array.isArray(x) ? x : null)), base(p));
    },
    /** @param {any} p @param {any} item @param {any} o */
    async close(p, item, o) { await tracCall(p, o, "ticket.update", [item.ref.id, "Closed from Trellis", { action: "resolve", action_resolve_resolve_resolution: "fixed" }]); },
    /** @param {any} p @param {any} item @param {any} o */
    async reopen(p, item, o) { await tracCall(p, o, "ticket.update", [item.ref.id, "Reopened from Trellis", { action: "reopen" }]); },
  });
  return added;
}
const TYPES = ["youtrack", "bugzilla", "pagure", "taiga", "phabricator", "todoist", "kanboard", "shortcut", "trac"];
/** @type {Record<string, string>} */
const WEB_NAMES = { youtrack: "YouTrack", bugzilla: "Bugzilla", pagure: "Pagure", taiga: "Taiga", phabricator: "Phabricator", todoist: "Todoist", kanboard: "Kanboard", shortcut: "Shortcut", trac: "Trac" };
export const normalize = { youtrack: normalizeYoutrack, bugzilla: normalizeBugzilla, pagure: normalizePagure, taiga: normalizeTaiga, phabricator: normalizePhabricator, todoist: normalizeTodoist, kanboard: normalizeKanboard, shortcut: normalizeShortcut, trac: normalizeTrac };
export { installSources, TYPES, WEB_NAMES };
export default { installSources, TYPES, WEB_NAMES, normalize };
