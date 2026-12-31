/* A local fake of Google's OAuth 2.0 endpoints, the Calendar API v3 events collection and the Tasks API v1, for tests only
 * (no real accounts, no real credentials). Follows the published behaviour the client relies on:
 *   GET  /o/oauth2/v2/auth   → 302 to redirect_uri with ?code&state (PKCE S256 challenge required)
 *   POST /token              → authorization_code (checks code_verifier against the challenge, redirect_uri, client_id and,
 *                              with requireSecret, client_secret — as Google does for Web clients) and refresh_token grants
 *   /calendar/v3/calendars/<id>/events[/<eventId>]  GET (timeMin / timeMax / singleEvents / pageToken / maxResults), POST,
 *                              PATCH, DELETE with a Bearer access token (401 when unknown or expired)
 *   /tasks/v1/users/@me/lists  GET (pageToken / maxResults ≤ 100)
 *   /tasks/v1/lists/<list>/tasks[/<id>[/move]]  GET (showCompleted (default true) / showDeleted / showHidden (default
 *                              false) / updatedMin (updated ≥ it) / pageToken / maxResults ≤ 100), POST (?parent&previous),
 *                              PATCH, GET one, POST …/move (?parent&previous), DELETE (marks it and its subtasks deleted).
 *                              Writable fields only (title ≤ 1024, notes ≤ 8192, status needsAction | completed, due RFC 3339
 *                              whose time is dropped, completed); read-only fields are ignored, unknown ones refused; parent
 *                              must be a live top-level task of the same list (one level of nesting); every write sets
 *                              updated (strictly increasing), etag and the siblings' positions (zero-padded strings).
 * Scopes: the authorize request's scope is granted (with include_granted_scopes=true, added to what this client granted
 * before); an access token reaches the Calendar API only with the calendar.events scope and the Tasks API only with the
 * tasks scope (403 insufficient scopes otherwise), as Google does.
 * Every answer carries permissive CORS headers so a page served from file:// can call it.
 * createFakeGoogle({clientId, clientSecret, requireSecret, pageSize}) → Promise<{base, state, close, expireTokens, edit,
 * addList, addTask, editTask, deleteTask}>. */
"use strict";
const http = require("node:http");
const crypto = require("node:crypto");

const b64url = buf => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const CAL = "https://www.googleapis.com/auth/calendar.events", TASKS = "https://www.googleapis.com/auth/tasks";
const unauth = { error: { code: 401, message: "Request had invalid authentication credentials.", status: "UNAUTHENTICATED" } };
const insufficient = { error: { code: 403, message: "Request had insufficient authentication scopes.", status: "PERMISSION_DENIED" } };
const WRITABLE = ["title", "notes", "status", "due", "completed"];
const READONLY = ["id", "kind", "etag", "updated", "selfLink", "parent", "position", "hidden", "deleted", "links", "webViewLink", "assignmentInfo"];

/** Start the fake on 127.0.0.1 (a random port). state: {codes, access, refresh, scopes, granted, events (Map), lists (Map),
 *  tasks (Map), calls, n}. */
function createFakeGoogle(o = {}) {
  const clientId = o.clientId || "fake-client.apps.googleusercontent.com";
  const state = { codes: new Map(), access: new Map(), refresh: new Map(), scopes: new Map(), granted: new Set(), events: new Map(), lists: new Map(), tasks: new Map(), calls: [], n: 0, pageSize: o.pageSize || 250, now: () => Date.now(), clock: 0 };
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS" };
  const send = (res, status, body, extra) => { res.writeHead(status, Object.assign({ "Content-Type": "application/json" }, cors, extra || {})); res.end(body === undefined ? "" : JSON.stringify(body)); };
  const startOf = e => { const s = e.start || {}; return s.date ? new Date(s.date + "T00:00:00") : new Date(s.dateTime); };
  const tokenOf = req => (/^Bearer (.+)$/.exec(req.headers.authorization || "") || [])[1];
  const live = tok => !!tok && state.access.has(tok) && state.access.get(tok) >= state.now();
  const scoped = (tok, scope) => String(state.scopes.get(tok) || CAL).split(/\s+/).includes(scope);

  /* ---- Google Tasks API v1 ---- */
  /** A strictly increasing updated time (Google's are server times). */
  const stamp = () => { state.clock = Math.max(state.now(), state.clock + 1); return new Date(state.clock).toISOString(); };
  const touch = t => { t.updated = stamp(); t.etag = '"' + (++state.n) + '"'; };
  const siblings = (list, parent) => [...state.tasks.values()].filter(t => t.list === list && !t.deleted && (t.parent || "") === (parent || "")).sort((a, b) => a.position.localeCompare(b.position));
  const pad = n => String(n).padStart(20, "0");
  /** Put task t under parent after previous (none = first): a position between its neighbours, as Google keeps the others'
   *  positions; only when there is no room are the siblings renumbered (and their updated times move). */
  function place(t, parent, previous) {
    const sib = siblings(t.list, parent).filter(x => x.id !== t.id);
    const at = previous ? sib.findIndex(x => x.id === previous) + 1 : 0;
    if (parent) t.parent = parent; else delete t.parent;
    const lo = at > 0 ? +sib[at - 1].position : 0, hi = at < sib.length ? +sib[at].position : lo + 2e6;
    if (hi - lo >= 2) { t.position = pad(Math.floor((lo + hi) / 2)); return; }
    sib.splice(at, 0, t); sib.forEach((x, i) => { x.position = pad((i + 1) * 1e6); if (x !== t) touch(x); });
  }
  /** Apply a request body's writable fields to t, validated as Google does. */
  function writeFields(t, body) {
    for (const k of Object.keys(body)) if (!WRITABLE.includes(k) && !READONLY.includes(k)) throw { status: 400, message: `Invalid JSON payload received. Unknown name "${k}".` };
    if (body.title != null && (typeof body.title !== "string" || body.title.length > 1024)) throw { status: 400, message: "Invalid title." };
    if (body.notes != null && (typeof body.notes !== "string" || body.notes.length > 8192)) throw { status: 400, message: "Invalid notes." };
    if (body.status != null && !["needsAction", "completed"].includes(body.status)) throw { status: 400, message: "Invalid value for status." };
    if (body.due != null && (typeof body.due !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(body.due) || isNaN(Date.parse(body.due)))) throw { status: 400, message: "Invalid value for due (RFC 3339 timestamp)." };
    for (const k of ["title", "notes"]) if (k in body) { if (body[k] == null) delete t[k]; else t[k] = body[k]; }
    if ("due" in body) { if (body.due == null) delete t.due; else t.due = body.due.slice(0, 10) + "T00:00:00.000Z"; } // the date only
    if (body.status) t.status = body.status;
    if (t.status === "completed") { if (!t.completed) t.completed = body.completed || new Date(state.now()).toISOString(); } else { delete t.completed; delete t.hidden; }
  }
  const out = t => { const { list: _l, ...x } = t; return Object.assign({ kind: "tasks#task", selfLink: `https://fake/tasks/v1/lists/${t.list}/tasks/${t.id}` }, x); };
  /** Check parent (a live top-level task of list) and previous (a live sibling under that parent). */
  function checkPlace(list, parent, previous, self) {
    if (parent) {
      const p = state.tasks.get(parent);
      if (!p || p.list !== list || p.deleted || parent === self) throw { status: 400, message: "Invalid parent task." };
      if (p.parent) throw { status: 400, message: "Invalid parent task: subtasks can't have subtasks." };
      if (self && siblings(list, self).length) throw { status: 400, message: "A task with subtasks can't become a subtask." };
    }
    if (previous) { const v = state.tasks.get(previous); if (!v || v.list !== list || v.deleted || (v.parent || "") !== (parent || "") || previous === self) throw { status: 400, message: "Invalid previous task." }; }
  }
  const newTask = (list, fields, where = {}) => { const t = { id: "gt" + (++state.n), list, title: "", status: "needsAction", position: "" }; writeFields(t, fields); place(t, where.parent, where.previous); touch(t); state.tasks.set(t.id, t); return t; };
  const remove = t => [t, ...siblings(t.list, t.id)].forEach(x => { x.deleted = true; touch(x); });
  /** The /tasks/v1/… routes. */
  function tasksApi(req, res, u, raw) {
    const tok = tokenOf(req);
    if (!live(tok)) return send(res, 401, unauth);
    if (!scoped(tok, TASKS)) return send(res, 403, insufficient);
    const q = u.searchParams;
    const page = (all, kind) => { const at = +(q.get("pageToken") || 0), size = Math.min(+(q.get("maxResults") || 20), 100, state.pageSize); return Object.assign({ kind, items: all.slice(at, at + size) }, at + size < all.length ? { nextPageToken: String(at + size) } : {}); };
    try {
      if (u.pathname === "/tasks/v1/users/@me/lists" && req.method === "GET") return send(res, 200, page([...state.lists.values()], "tasks#taskLists"));
      const m = /^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+)(\/move)?)?$/.exec(u.pathname);
      if (!m) return send(res, 404, { error: { code: 404, message: "Not Found" } });
      const list = decodeURIComponent(m[1]), id = m[2] && decodeURIComponent(m[2]);
      if (!state.lists.has(list)) return send(res, 404, { error: { code: 404, message: "Task list not found." } });
      let body = {}; if (raw) { try { body = JSON.parse(raw); } catch (e) { throw { status: 400, message: "Invalid JSON payload." }; } }
      if (!id && req.method === "GET") {
        const flag = (k, d) => (q.has(k) ? q.get(k) === "true" : d);
        const min = q.get("updatedMin"); if (min && isNaN(Date.parse(min))) throw { status: 400, message: "Invalid updatedMin." };
        const all = [...state.tasks.values()].filter(t => t.list === list && (flag("showDeleted", false) || !t.deleted) && (flag("showHidden", false) || !t.hidden) && (flag("showCompleted", true) || t.status !== "completed") && (!min || Date.parse(t.updated) >= Date.parse(min)))
          .sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0) || a.position.localeCompare(b.position)).map(out);
        return send(res, 200, page(all, "tasks#tasks"));
      }
      if (!id && req.method === "POST") { checkPlace(list, q.get("parent"), q.get("previous")); return send(res, 200, out(newTask(list, body, { parent: q.get("parent"), previous: q.get("previous") }))); }
      const t = state.tasks.get(id);
      if (!t || t.list !== list) return send(res, 404, { error: { code: 404, message: "Task not found." } });
      if (req.method === "GET" && !m[3]) return send(res, 200, out(t));
      if (t.deleted) throw { status: 400, message: "Task is deleted." };
      if (m[3] && req.method === "POST") { checkPlace(list, q.get("parent"), q.get("previous"), id); place(t, q.get("parent"), q.get("previous")); touch(t); return send(res, 200, out(t)); }
      if (req.method === "PATCH") { writeFields(t, body); touch(t); return send(res, 200, out(t)); }
      if (req.method === "DELETE") { remove(t); return send(res, 204); }
      return send(res, 405, { error: { code: 405, message: "Method not allowed" } });
    } catch (e) { return send(res, e.status || 500, { error: { code: e.status || 500, message: e.message || "a fault in the fake" } }); }
  }

  const server = http.createServer((req, res) => {
    let raw = ""; req.on("data", c => { raw += c; }); req.on("end", () => {
      const u = new URL(req.url, "http://x"); state.calls.push({ method: req.method, path: u.pathname, search: u.search, auth: req.headers.authorization || "", body: raw });
      if (req.method === "OPTIONS") return send(res, 204);
      if (u.pathname === "/o/oauth2/v2/auth" && req.method === "GET") {
        const q = u.searchParams;
        if (q.get("client_id") !== clientId) return send(res, 401, { error: "invalid_client" });
        if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return send(res, 400, { error: "invalid_request" });
        const code = "code-" + (++state.n);
        const asked = String(q.get("scope") || "").split(/\s+/).filter(Boolean);
        const scope = (q.get("include_granted_scopes") === "true" ? [...new Set([...state.granted, ...asked])] : asked).join(" ");
        asked.forEach(x => state.granted.add(x));
        state.codes.set(code, { challenge: q.get("code_challenge"), redirect: q.get("redirect_uri"), scope, offline: q.get("access_type") === "offline" });
        const back = new URL(q.get("redirect_uri")); back.searchParams.set("code", code); back.searchParams.set("state", q.get("state") || "");
        res.writeHead(302, Object.assign({ Location: back.href }, cors)); return res.end();
      }
      if (u.pathname === "/token" && req.method === "POST") {
        const f = new URLSearchParams(raw);
        if (f.get("client_id") !== clientId) return send(res, 401, { error: "invalid_client", error_description: "The OAuth client was not found." });
        if (o.requireSecret && f.get("client_secret") !== o.clientSecret) return send(res, 400, { error: "invalid_request", error_description: "client_secret is missing." });
        const issue = (rt, scope) => { const at = "at-" + (++state.n); state.access.set(at, state.now() + 3600e3); state.scopes.set(at, scope || CAL); return { access_token: at, expires_in: 3599, token_type: "Bearer", scope: scope || CAL, ...(rt ? { refresh_token: rt } : {}) }; };
        if (f.get("grant_type") === "authorization_code") {
          const c = state.codes.get(f.get("code")); state.codes.delete(f.get("code"));
          if (!c || c.redirect !== f.get("redirect_uri")) return send(res, 400, { error: "invalid_grant", error_description: "Bad Request" });
          if (b64url(crypto.createHash("sha256").update(f.get("code_verifier") || "").digest()) !== c.challenge) return send(res, 400, { error: "invalid_grant", error_description: "Invalid code verifier." });
          const rt = c.offline ? "rt-" + (++state.n) : null; if (rt) state.refresh.set(rt, c.scope || CAL);
          return send(res, 200, issue(rt, c.scope));
        }
        if (f.get("grant_type") === "refresh_token") return state.refresh.has(f.get("refresh_token")) ? send(res, 200, issue(null, state.refresh.get(f.get("refresh_token")))) : send(res, 400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
        return send(res, 400, { error: "unsupported_grant_type" });
      }
      if (/^\/tasks\/v1\//.test(u.pathname)) return tasksApi(req, res, u, raw);
      const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(u.pathname);
      if (m) {
        const tok = tokenOf(req);
        if (!live(tok)) return send(res, 401, unauth);
        if (!scoped(tok, CAL)) return send(res, 403, insufficient);
        const cal = decodeURIComponent(m[1]), id = m[2] && decodeURIComponent(m[2]);
        const body = raw ? JSON.parse(raw) : {};
        if (!id && req.method === "GET") {
          const lo = new Date(u.searchParams.get("timeMin")), hi = new Date(u.searchParams.get("timeMax"));
          const all = [...state.events.values()].filter(e => e.cal === cal && e.status !== "cancelled" && startOf(e) >= lo && startOf(e) <= hi).sort((a, b) => startOf(a) - startOf(b));
          const at = +(u.searchParams.get("pageToken") || 0), size = Math.min(+(u.searchParams.get("maxResults") || 250), state.pageSize);
          const items = all.slice(at, at + size).map(({ cal: _c, ...e }) => e);
          return send(res, 200, Object.assign({ kind: "calendar#events", items }, at + size < all.length ? { nextPageToken: String(at + size) } : {}));
        }
        if (!id && req.method === "POST") {
          if (!body.start || !body.end) return send(res, 400, { error: { code: 400, message: "Missing end time." } });
          const e = Object.assign({ id: "ev" + (++state.n), status: "confirmed", htmlLink: "https://calendar.example/ev", cal }, body, { updated: new Date(state.now()).toISOString() });
          state.events.set(e.id, e); const { cal: _c, ...out } = e; return send(res, 200, out);
        }
        const e = id && state.events.get(id);
        if (!e || e.cal !== cal) return send(res, 404, { error: { code: 404, message: "Not Found" } });
        if (e.status === "cancelled") return send(res, 410, { error: { code: 410, message: "Resource has been deleted" } });
        if (req.method === "GET") { const { cal: _c, ...out } = e; return send(res, 200, out); }
        if (req.method === "PATCH") { Object.assign(e, body, { updated: new Date(state.now() + 1).toISOString() }); const { cal: _c, ...out } = e; return send(res, 200, out); }
        if (req.method === "DELETE") { e.status = "cancelled"; return send(res, 204); }
      }
      send(res, 404, { error: "not found" });
    });
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok({
    base: `http://127.0.0.1:${server.address().port}`, state, clientId,
    /** Make every access token issued so far invalid (the next API call answers 401, so the client must refresh). */
    expireTokens: () => { for (const k of state.access.keys()) state.access.set(k, 0); },
    /** Change an event as a person would in Google Calendar (a later updated time). */
    edit: (id, patch) => Object.assign(state.events.get(id), patch, { updated: new Date(state.now() + 7200e3).toISOString() }),
    /** Add a task list as the person would in Google Tasks. → its id */
    addList: (title, id) => { const l = { kind: "tasks#taskList", id: id || "list" + (++state.n), title, updated: stamp() }; state.lists.set(l.id, l); return l.id; },
    /** Add a task as the person would (where: {parent, previous}). → the task */
    addTask: (list, fields, where) => newTask(list, fields, where),
    /** Change a task as the person would (writable fields; where: {parent, previous} also moves it). → the task */
    editTask: (id, fields, where) => { const t = state.tasks.get(id); writeFields(t, fields || {}); if (where) place(t, where.parent, where.previous); touch(t); return t; },
    /** Delete a task (and its subtasks) as the person would. */
    deleteTask: id => remove(state.tasks.get(id)),
    /** Let the fake's clock run ahead (later updated times, as when the person edits after Trellis did). */
    later: ms => { state.clock += ms; },
    close: () => new Promise(c => server.close(c)),
  })));
}
module.exports = createFakeGoogle;
