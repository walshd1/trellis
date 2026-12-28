"use strict";
/**
 * Per-page sharing, guests and per-project roles inside a plain shared space (round 10, package "collab"; app/CONTRACT.md
 * "Shared spaces: page shares, guests, project roles"; docs/SECURITY-MODEL.md 5b″). Node built-ins only. Built by
 * src/spaces.js and reached through its route(); the role gate (src/space-authz.js) runs first, default deny.
 *
 * space.json gains two maps (plain spaces only; an end-to-end encrypted space refuses both with 409 encrypted, since the
 * server can read neither its pages nor its projects):
 *   shares:       {pageId: {memberId: "view" | "comment" | "edit"}}   one page shared with chosen members or guests
 *   projectRoles: {projectId: {memberId: "viewer" | "commenter" | "editor"}}   a project-level override of the space role
 * and the member role "guest": a guest reaches nothing of the space but the pages shared with it (the gate's GUEST list:
 * the space's name, the shared pages, comments on them, leaving). A guest never pulls, pushes, opens the live channel,
 * reads the chat or the member list.
 *
 * The effective rank of a member on a record (effRank): the space role's rank, replaced by the project override of the
 * record's project (a task's or page's projectId; a project's own id) when there is one (it may lower or raise, up to
 * editor), then raised to a page share's level on a shared page (view → viewer, comment → commenter, edit → editor). A
 * guest's space rank is -1, so it has exactly its shares. Enforced on the server for every write path:
 *   - delta pushes, PUT /v1/data and REST writes: src/space-content.js scope rules (each record whose copy changes, before
 *     and after, needs editor on it; synced settings and records outside any grant need the space's editor role);
 *   - comments: POST /v1/spaces/:id/comments needs commenter on the record (src/spaces.js comments → checkComment);
 *   - live editing messages: op / sync messages name their record and need editor on it (src/live.js editRec);
 *   - the shared-page routes below.
 * Read side (round "d-collab": restricted projects, docs/P2P-MULTIUSER-PLAN.md 2.11, docs/SECURITY-MODEL.md 5b‴): a project
 * is hidden from a member when its project role is "none" (no access), or when the project is marked restricted
 * (space.json `restricted: {projectId: true}`) and the member holds no role on it; admins and the owner see every project
 * (they cannot be given "none"). Default: no project is restricted and nobody holds "none", so members read the whole space
 * as before. A hidden project hides its tasks (projectId), its pages (projectId) unless a page is shared with the member,
 * the subtasks of hidden tasks (relations "parenttask", transitively) and the child pages of hidden pages (parentId). The
 * member's effective rank on a hidden record is -1 (no read, no write). viewOf(sp, mid) is the member's view (null: nothing
 * hidden), hiddenKeys(snapshot, view) the hidden "coll/id" keys; src/spaces.js puts the view on the request context and
 * every read path filters by it (src/service.js getData / getPlain, src/delta.js pulls, pushes and answers, attachments,
 * comments, the chat's references, notices, the live channel).
 * Guests read only their shares.
 *
 * Routes (member tokens; the space is the token's own):
 *   GET  /v1/spaces/:id/shared              any member, guests  the pages shared with me: {pages: [{id, title, level, at, by}]}
 *   GET  /v1/spaces/:id/shared/:pid         any member, guests  one page I may read: {page: {id, title, body, comments,
 *                                                                updatedAt}, level, names}
 *   PUT  /v1/spaces/:id/shared/:pid         editor on the page  {title?, body?, base}: base = the updatedAt it was read at
 *                                                                (409 page_changed with the current page when it moved)
 *   GET  /v1/spaces/:id/shares              admin+              {shares}
 *   POST /v1/spaces/:id/shares              admin+              {page, member, level | null}
 *   GET  /v1/spaces/:id/project-roles       admin+              {projectRoles, restricted}
 *   POST /v1/spaces/:id/project-roles       admin+              {project, member, role: viewer | commenter | editor | none
 *                                                                | null} or {project, restricted: true | false}
 *   GET  /v1/spaces/:id/project-shares      admin+              {projectShares} (G11)
 *   POST /v1/spaces/:id/project-shares      admin+              {project, member, level: view | comment | intake | null};
 *                                                                the member must be a guest (400 not_a_guest)
 *   GET  /v1/spaces/:id/guest-projects      guests              the projects shared with me: {projects: [{id, name, level}]}
 *   GET  /v1/spaces/:id/guest-projects/:pid guests              {project, sections, tasks, level}: a fixed field list
 *                                                                (guestTask), never the raw records; 404 for anything else
 *   POST /v1/spaces/:id/guest-projects/:pid/intake  guests at intake  {title, notes?}: a new task in the project's
 *                                                                Inbox / Triage section, created by the guest (60 attempts an hour)
 * G11 space.json map: projectShares: {projectId: {memberId: "view" | "comment" | "intake"}}, guests only. A project guest
 * reads only through the guest-projects routes (no pull, push, live channel, search, attachments, chat, exports or API
 * tokens); comments go through POST /comments, which checks commenter on the task (effRank). Changing a guest's role or
 * removing it drops its project shares. 409 encrypted in an end-to-end encrypted space.
 * Limits: 2,000 shared pages and 2,000 projects with roles per space, 50 entries each.
 */
const { HttpError } = require("./http-util");
const { requestContext } = require("./security");
const A = require("./space-authz");
let SM = null; try { SM = require("../vendor/sync-merge.js"); } catch { SM = null; }

const LEVELS = Object.freeze({ view: A.RANK.viewer, comment: A.RANK.commenter, edit: A.RANK.editor });
/* G11 (Plane 123): a guest's access to one project ("project share"): view (read the project and its tasks), comment (also
   comment on them), intake (also add tasks, which land in the project's Inbox / Triage section). Never above commenter on a
   record: a project guest edits nothing; intake creates through its own route only. */
const GUEST_LEVELS = Object.freeze({ view: A.RANK.viewer, comment: A.RANK.commenter, intake: A.RANK.commenter });
const GUEST_ORDER = ["view", "comment", "intake"];
const LEVEL_NAME = { [A.RANK.viewer]: "view", [A.RANK.commenter]: "comment", [A.RANK.editor]: "edit" };
const PROJECT_ROLES = ["viewer", "commenter", "editor"];
const NONE = "none"; // a project role: no access (the project and everything in it is hidden from the member)
const MID_RE = /^m[0-9a-f]{16}$/, RID_RE0 = /^[A-Za-z0-9_.:-]{1,80}$/;
const { UNSAFE_KEYS } = require("./security");
/** A record id used as a key of the space.json maps: the id shape, never a prototype key ("__proto__", "constructor",
    "prototype"). RID_RE keeps the RegExp face (.test) the routes use. */
const RID_RE = { test: s => typeof s === "string" && RID_RE0.test(s) && !UNSAFE_KEYS.has(s) };
const SHARED_MAX = 2000, PER_ITEM = 50, TITLE_MAX = 500, BODY_MAX = 900 * 1024;
const { isObj } = require("./obj");
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
/** The inner map o[k] (made when missing), read as an own property only; k is never a prototype key. */
function slot(o, k) { if (UNSAFE_KEYS.has(k)) throw new HttpError(400, "bad id"); if (!own(o, k) || !isObj(o[k])) o[k] = {}; return o[k]; }

/**
 * A member's grants in sp: {projects: {projectId: rank (-1: hidden)}, pages: {pageId: rank}, hidden: [projectId], any (a
 * role or share), filtered (some project is hidden from it), edit (some grant reaches editor)}. Hidden: role "none", or a
 * restricted project without a role on it (members below admin; guests are left out: they reach their shares only).
 */
function grantsOf(sp, mid) {
  const out = { projects: {}, pages: {}, hidden: [], any: false, filtered: false, edit: false };
  if (!sp || sp.e2e) return out;
  for (const [pid, m] of Object.entries(isObj(sp.projectRoles) ? sp.projectRoles : {})) {
    if (!own(m, mid)) continue;
    if (m[mid] === NONE) { out.projects[pid] = -1; out.hidden.push(pid); continue; }
    if (PROJECT_ROLES.includes(m[mid])) { out.projects[pid] = A.RANK[m[mid]]; out.any = true; if (A.RANK[m[mid]] >= A.RANK.editor) out.edit = true; }
  }
  const me = isObj(sp.members) && own(sp.members, mid) ? sp.members[mid] : null;
  if (me && me.role !== "guest" && A.rankOf(me.role) < A.RANK.admin) for (const pid of Object.keys(isObj(sp.restricted) ? sp.restricted : {})) if (sp.restricted[pid] === true && !own(out.projects, pid)) { out.projects[pid] = -1; out.hidden.push(pid); }
  out.filtered = out.hidden.length > 0;
  for (const [pid, m] of Object.entries(isObj(sp.shares) ? sp.shares : {})) if (own(m, mid) && own(LEVELS, m[mid])) { out.pages[pid] = LEVELS[m[mid]]; out.any = true; if (LEVELS[m[mid]] >= A.RANK.editor) out.edit = true; }
  // G11: project shares are a guest's only (a member reads the space through its role and project roles); they never set
  // `any` or `edit`, so they change nothing of the member gate, the scope rules or the push rules
  out.guestProjects = {};
  if (me && me.role === "guest") for (const [pid, m] of Object.entries(isObj(sp.projectShares) ? sp.projectShares : {})) if (own(m, mid) && own(GUEST_LEVELS, m[mid])) out.guestProjects[pid] = m[mid];
  return out;
}

/* ---------- the read side: what a member may see ---------- */
const sigOf = parts => require("node:crypto").createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
/**
 * The member's view of sp: null when it sees everything (admins, the owner, guests, end-to-end spaces, a member with no
 * hidden project), else {hide: Set(projectId), shared: Set(pageId shared with it), sig}: sig names this view (it changes
 * whenever the set of hidden projects or of shared pages changes), so filtered pulls and ETags move with it.
 */
function viewOf(sp, mid) {
  const g = grantsOf(sp, mid); if (!g.filtered) return null;
  const hide = new Set(g.hidden), shared = new Set(Object.keys(g.pages));
  return { hide, shared, sig: sigOf([[...hide].sort(), [...shared].sort()]) };
}
const parentTask = t => { const r = isObj(t) && Array.isArray(t.relations) ? t.relations.find(x => isObj(x) && x.kind === "parenttask" && typeof x.taskId === "string") : null; return r ? r.taskId : null; };
const memo = new WeakMap(); // snapshot -> Map(sig -> Set of hidden keys)
/**
 * The keys ("coll/id") of snap's records hidden by view (an empty set for view null): projects in view.hide, tasks and
 * pages whose projectId is one (a page shared with the member stays), and, transitively, the subtasks of hidden tasks and
 * the child pages of hidden pages. Cached per snapshot object and view.
 */
function hiddenKeys(snap, view) {
  const out = new Set(); if (!view || !isObj(snap)) return out;
  let m = memo.get(snap); if (m && m.has(view.sig)) return m.get(view.sig);
  const T = isObj(snap.tasks) ? snap.tasks : {}, P = isObj(snap.pages) ? snap.pages : {};
  for (const id of Object.keys(isObj(snap.projects) ? snap.projects : {})) if (view.hide.has(id)) out.add("projects/" + id);
  /** walk up a chain (parent of id by up(id)) and decide: hidden when a record on it is in a hidden project */
  const decide = (coll, map, up, keep) => {
    const done = new Map();
    for (const id0 of Object.keys(map)) {
      const path = []; let id = id0, hid = false; const seen = new Set();
      while (id && own(map, id) && !seen.has(id)) {
        if (done.has(id)) { hid = done.get(id); break; }
        seen.add(id); path.push(id);
        if (keep(id)) break; // a page shared with the member: visible, and so is what hangs below it
        const r = map[id]; if (isObj(r) && typeof r.projectId === "string" && view.hide.has(r.projectId)) { hid = true; break; }
        id = up(r);
      }
      for (const p of path) { done.set(p, hid); if (hid) out.add(coll + "/" + p); }
    }
  };
  decide("tasks", T, parentTask, () => false);
  decide("pages", P, r => (isObj(r) && typeof r.parentId === "string" ? r.parentId : null), id => view.shared.has(id));
  if (!m) memo.set(snap, (m = new Map())); m.set(view.sig, out); if (m.size > 8) m.delete(m.keys().next().value);
  return out;
}
/** Is a record (not necessarily in snap: a new one a member pushes) hidden by view, given snap's hidden keys hid? */
function recHidden(coll, id, rec, view, hid) {
  if (!view) return false;
  if (hid.has(coll + "/" + id)) return true;
  if (coll === "projects") return view.hide.has(id);
  if (coll === "pages" && view.shared.has(id)) return false;
  if (isObj(rec) && typeof rec.projectId === "string" && view.hide.has(rec.projectId)) return true;
  const up = coll === "tasks" ? parentTask(rec) : isObj(rec) && typeof rec.parentId === "string" ? rec.parentId : null;
  return !!up && hid.has(coll + "/" + up);
}
/** A copy of snap without the records view hides (top level and the three record maps copied, records shared). */
function filterSnapshot(snap, view) {
  if (!view || !isObj(snap) || snap.format !== "trellis-sync") return snap;
  const hid = hiddenKeys(snap, view); const out = Object.assign({}, snap);
  for (const c of ["tasks", "projects", "pages"]) { if (!isObj(snap[c])) continue; const o = {}; for (const id of Object.keys(snap[c])) if (!hid.has(c + "/" + id)) o[id] = snap[c][id]; out[c] = o; }
  return out;
}
/** The project a record belongs to (a project's own id; a task's or page's projectId), or null. */
const projectOf = (coll, id, rec) => (coll === "projects" ? id : isObj(rec) && typeof rec.projectId === "string" && rec.projectId ? rec.projectId : null);
/** A member's effective rank on one record: the space rank (base), the record's project override, a page share (above). */
function effRank(base, g, coll, id, rec) {
  let r = base;
  const pid = projectOf(coll, id, rec);
  if (g && pid && own(g.projects, pid)) r = g.projects[pid];
  if (g && coll === "pages" && own(g.pages, id)) r = Math.max(r, g.pages[id]);
  // G11: a project guest reaches the project record and the tasks whose projectId is that project, nothing else (no pages,
  // no sub-projects, no tasks of other projects whatever their relations)
  if (g && g.guestProjects && pid && (coll === "tasks" || coll === "projects") && own(g.guestProjects, pid)) r = Math.max(r, GUEST_LEVELS[g.guestProjects[pid]]);
  return r;
}

/**
 * The share routes. deps: {service, update(ns, fn), lookup(sp, mid), record(sp, ns, event, fields), stampField, forbidden,
 * onAccess(ns, member?) (a project role or restriction changed: the live channel tells the members)}.
 * Returns {route, grantsOf, effRank, checkComment, dropMember}.
 */
function createSpaceShare({ service, update, lookup, record, stampField, forbidden, onAccess = () => {}, getSpace = null, audit: audit0 = null }) {
  const refuseE2E = sp => { if (sp.e2e) throw new HttpError(409, "an end-to-end encrypted space has no server-side page shares or project roles: the server cannot read its pages", { code: "encrypted", encrypted: true }); };
  const baseRank = auth => (auth.role === "guest" ? -1 : A.rankOf(auth.role));
  async function snapshot(ns) { if (!service) throw new HttpError(404, "not found"); return (await service.getPlain(ns)).snapshot || {}; }
  const pageOf = (s, pid) => (isObj(s.pages) && own(s.pages, pid) && isObj(s.pages[pid]) && !s.pages[pid].deletedAt ? s.pages[pid] : null);

  /** Comments need commenter on the record (src/spaces.js comments, before it writes). */
  function checkComment(auth, sp, coll, id, rec) {
    const r = effRank(baseRank(auth), grantsOf(sp, auth.memberId), coll, id, rec);
    // Not visible to this member (a restricted project, or for a guest anything not shared with it): 404, the same answer as a
    // missing record, so the reply never confirms that an id exists (S11-01; readShared answers the same way).
    if (r < 0) throw new HttpError(404, "not found");
    if (r < A.RANK.commenter) throw forbidden(auth.role === "guest" ? "this page is not shared with you for comments" : "commenting on this item needs the commenter role on it", "scope_forbidden");
  }
  /** A member who leaves or is removed loses every grant (called under the space lock, in the same write). */
  function dropMember(sp, mid, kinds = ["shares", "projectRoles", "projectShares"]) {
    for (const k of kinds) if (isObj(sp[k])) for (const [rid, m] of Object.entries(sp[k])) if (own(m, mid)) { delete m[mid]; if (!Object.keys(m).length) delete sp[k][rid]; }
  }

  /** GET /shared: the pages shared with me (live ones only). */
  async function listShared(res, auth, sp, send) {
    const g = grantsOf(sp, auth.memberId); const ids = Object.keys(g.pages);
    const s = ids.length ? await snapshot(auth.ns) : {};
    const pages = ids.map(pid => { const p = pageOf(s, pid); return p ? { id: pid, title: typeof p.title === "string" ? p.title.slice(0, TITLE_MAX) : "", level: LEVEL_NAME[g.pages[pid]], at: Number(p.updatedAt) || 0, icon: typeof p.icon === "string" ? p.icon.slice(0, 16) : undefined } : null; }).filter(Boolean);
    return send(res, 200, { pages, space: sp.name }, { "Cache-Control": "no-store" });
  }
  /** GET /shared/:pid: one page (a guest: only a shared one; a member: any page it may read). */
  async function readShared(res, auth, sp, pid, send) {
    const s = await snapshot(auth.ns); const p = pageOf(s, pid);
    const r = p ? effRank(baseRank(auth), grantsOf(sp, auth.memberId), "pages", pid, p) : -1;
    if (!p || r < A.RANK.viewer) throw new HttpError(404, "no such page shared with you");
    const comments = Array.isArray(p.comments) ? p.comments.filter(isObj).slice(-2000) : [];
    const names = {}; for (const c of comments) if (typeof c.by === "string" && MID_RE.test(c.by) && !own(names, c.by)) { const m = sp.members[c.by] || sp.pending[c.by]; if (m && typeof m.name === "string") names[c.by] = m.name; }
    const page = { id: pid, title: typeof p.title === "string" ? p.title : "", body: typeof p.body === "string" ? p.body : "", comments, updatedAt: Number(p.updatedAt) || 0 };
    return send(res, 200, { page, level: LEVEL_NAME[Math.min(r, A.RANK.editor)], names, space: sp.name }, { "Cache-Control": "no-store" });
  }
  /** PUT /shared/:pid: change the title or body of a page this member may edit (editor on it). Server-side write of the
      member's node (src/spaces.js stampField: field clocks, body blocks and the blk block stamps), so it merges with the
      members' concurrent edits like their own pushes. */
  async function writeShared(req, res, auth, sp, pid, readJson, send) {
    const body = await readJson(req, 1024 * 1024);
    if (body.title !== undefined && (typeof body.title !== "string" || body.title.length > TITLE_MAX)) throw new HttpError(400, `\`title\` is text of at most ${TITLE_MAX} characters`);
    if (body.body !== undefined && (typeof body.body !== "string" || body.body.length > BODY_MAX)) throw new HttpError(400, "`body` is the page's Markdown text (at most 900 KB)");
    if (!Number.isFinite(body.base)) throw new HttpError(400, "send `base`: the page's updatedAt when it was read");
    const node = (auth.member.nodes || [])[0];
    const ctx = requestContext.getStore(); if (ctx && ctx.content) ctx.content.trusted = true; // checked here, not by the scope rules
    const out = await service.mutate(auth.ns, (s, now) => {
      const p = pageOf(s, pid);
      if (!p || effRank(baseRank(auth), grantsOf(sp, auth.memberId), "pages", pid, p) < A.RANK.editor) throw forbidden("this page is not shared with you for editing", "scope_forbidden");
      if (Number(p.updatedAt) !== body.base) throw new HttpError(409, "the page changed since you opened it", { code: "page_changed", page: { id: pid, title: p.title || "", body: p.body || "", updatedAt: Number(p.updatedAt) || 0 } });
      const t = now.getTime();
      if (body.title !== undefined && body.title !== p.title) stampField("pages", p, "title", p.title, body.title.replace(/[\u0000-\u001f]/g, " "), node, t);
      if (body.body !== undefined && body.body !== p.body) {
        const prev = typeof p.body === "string" ? p.body : "";
        const blk = SM && SM.stampPageBlocks ? SM.stampPageBlocks(prev, body.body, isObj(p.blk) ? p.blk : {}, t) : null;
        stampField("pages", p, "body", prev, body.body, node, t);
        if (blk) p.blk = blk;
      }
      p.modifiedBy = auth.memberId;
      return { updatedAt: Number(p.updatedAt) || t };
    });
    return send(res, 200, Object.assign({ ok: true }, out));
  }

  /** POST /shares (admin+): {page, member, level | null}. The page must exist; the member must be active (any role but
      the owner and admins, who edit everything anyway). */
  async function setShare(req, res, auth, readJson, send) {
    const b = await readJson(req, 16 * 1024);
    if (typeof b.page !== "string" || !RID_RE.test(b.page) || typeof b.member !== "string" || !MID_RE.test(b.member)) throw new HttpError(400, "send {page, member, level: view | comment | edit | null}");
    if (b.level !== null && !own(LEVELS, b.level)) throw new HttpError(400, "`level` must be view, comment, edit or null");
    const s = await snapshot(auth.ns); if (!pageOf(s, b.page)) throw new HttpError(404, "page not found");
    const out = await update(auth.ns, async sp => {
      refuseE2E(sp);
      const r = lookup(sp, b.member); if (!r || r.status !== "active") throw new HttpError(404, "member not found (only active members and guests can be given a page)");
      if (A.rankOf(r.m.role) >= A.RANK.admin) throw new HttpError(400, "admins and the owner edit every page already", { code: "share_not_needed" });
      sp.shares = isObj(sp.shares) ? sp.shares : {};
      if (b.level === null) { if (own(sp.shares, b.page)) { delete sp.shares[b.page][b.member]; if (!Object.keys(sp.shares[b.page]).length) delete sp.shares[b.page]; } }
      else {
        if (!own(sp.shares, b.page) && Object.keys(sp.shares).length >= SHARED_MAX) throw new HttpError(409, `the space has the most shared pages it keeps (${SHARED_MAX})`, { code: "shares_max" });
        const m = slot(sp.shares, b.page);
        if (!own(m, b.member) && Object.keys(m).length >= PER_ITEM) throw new HttpError(409, `a page is shared with at most ${PER_ITEM} people`, { code: "shares_max" });
        m[b.member] = b.level;
      }
      record(sp, auth.ns, "page.share", { by: auth.memberId, member: b.member, page: b.page, level: b.level });
      return { page: b.page, shares: Object.assign({}, sp.shares[b.page] || {}) };
    });
    return send(res, 200, out);
  }
  /** POST /project-roles (admin+): {project, member, role | null}: the member's role on that project's items ("none": no
      access, the project is hidden from it); or {project, restricted: true | false}: a restricted project is hidden from
      every member below admin who holds no role on it. */
  async function setProjectRole(req, res, auth, readJson, send) {
    const b = await readJson(req, 16 * 1024);
    const restrict = b.member === undefined && typeof b.restricted === "boolean";
    if (typeof b.project !== "string" || !RID_RE.test(b.project) || (!restrict && (typeof b.member !== "string" || !MID_RE.test(b.member)))) throw new HttpError(400, "send {project, member, role: viewer | commenter | editor | none | null} or {project, restricted: true | false}");
    if (!restrict && b.role !== null && !PROJECT_ROLES.includes(b.role) && b.role !== NONE) throw new HttpError(400, "`role` must be viewer, commenter, editor, none (no access) or null (the space role)");
    const s = await snapshot(auth.ns);
    if (!isObj(s.projects) || !own(s.projects, b.project) || !isObj(s.projects[b.project]) || s.projects[b.project].deletedAt) throw new HttpError(404, "project not found");
    if (restrict) {
      const out = await update(auth.ns, async sp => {
        refuseE2E(sp);
        sp.restricted = isObj(sp.restricted) ? sp.restricted : {};
        if (b.restricted) { if (!own(sp.restricted, b.project) && Object.keys(sp.restricted).length >= SHARED_MAX) throw new HttpError(409, `the space has the most restricted projects it keeps (${SHARED_MAX})`, { code: "roles_max" }); sp.restricted[b.project] = true; }
        else delete sp.restricted[b.project];
        record(sp, auth.ns, "project.restricted", { by: auth.memberId, project: b.project, restricted: b.restricted });
        return { project: b.project, restricted: b.restricted, roles: Object.assign({}, (isObj(sp.projectRoles) && sp.projectRoles[b.project]) || {}) };
      });
      onAccess(auth.ns);
      return send(res, 200, out);
    }
    const out = await update(auth.ns, async sp => {
      refuseE2E(sp);
      const r = lookup(sp, b.member); if (!r || r.status !== "active") throw new HttpError(404, "member not found");
      if (r.m.role === "guest") throw new HttpError(400, "guests reach single pages only; share the pages with them", { code: "guest_no_project" });
      if (A.rankOf(r.m.role) >= A.RANK.admin) throw new HttpError(400, "admins and the owner manage every project", { code: "role_not_needed" });
      sp.projectRoles = isObj(sp.projectRoles) ? sp.projectRoles : {};
      if (b.role === null) { if (own(sp.projectRoles, b.project)) { delete sp.projectRoles[b.project][b.member]; if (!Object.keys(sp.projectRoles[b.project]).length) delete sp.projectRoles[b.project]; } }
      else {
        if (!own(sp.projectRoles, b.project) && Object.keys(sp.projectRoles).length >= SHARED_MAX) throw new HttpError(409, `the space has the most projects with their own roles it keeps (${SHARED_MAX})`, { code: "roles_max" });
        const m = slot(sp.projectRoles, b.project);
        if (!own(m, b.member) && Object.keys(m).length >= PER_ITEM) throw new HttpError(409, `a project has at most ${PER_ITEM} members with their own role`, { code: "roles_max" });
        m[b.member] = b.role;
      }
      record(sp, auth.ns, "project.role", { by: auth.memberId, member: b.member, project: b.project, role: b.role });
      return { project: b.project, roles: Object.assign({}, sp.projectRoles[b.project] || {}) };
    });
    onAccess(auth.ns, b.member); // members read the roster again and sync (what they may see may have changed)
    return send(res, 200, out);
  }

  /* ---------- G11: a guest's access to one project ---------- */
  const NOTES_MAX = 20000, INTAKE_TITLE = 500, INTAKE_NOTES = 10000, PROJECT_TASKS_MAX = 2000;
  const { createLimiter } = require("./security");
  const intakeRate = createLimiter(3600 * 1000, 60); // tasks a project guest may add an hour (per member token)
  const projectOfSnap = (s, pid) => (isObj(s.projects) && own(s.projects, pid) && isObj(s.projects[pid]) && !s.projects[pid].deletedAt ? s.projects[pid] : null);
  /** The guest's level on project pid, or null (not shared with it). Read from space.json at check time. */
  const guestLevel = (sp, mid, pid) => { const g = grantsOf(sp, mid).guestProjects; return own(g, pid) ? g[pid] : null; };
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const sectionName = sec => str(sec.title || sec.name, 200);
  /** What a project guest sees of a task: a fixed list of fields (no relations, links, attachments, assignees, time data, clocks
      or other record ids), comments with their authors' member ids (names separately). */
  function guestTask(t) {
    const cm = Array.isArray(t.comments) ? t.comments.filter(c => isObj(c) && typeof c.text === "string").slice(-500).map(c => ({ id: str(c.id, 40), text: str(c.text, 10000), at: Number(c.at) || 0, by: typeof c.by === "string" && MID_RE.test(c.by) ? c.by : null, parent: typeof c.parent === "string" ? str(c.parent, 40) : undefined, editedAt: Number(c.editedAt) || undefined, resolved: c.resolved === true || undefined })) : [];
    return { id: t.id, title: str(t.title, 2000), notes: str(t.notes, NOTES_MAX), status: str(t.status, 20), done: t.status === "done" || t.status === "archived", due: typeof t.due === "string" ? t.due.slice(0, 40) : null, priority: Number(t.priority) || 0, sectionId: typeof t.sectionId === "string" ? t.sectionId.slice(0, 80) : null, num: Number.isSafeInteger(t.num) ? t.num : undefined, createdAt: Number(t.createdAt) || 0, updatedAt: Number(t.updatedAt) || 0, completedAt: Number(t.completedAt) || null, byGuest: typeof t.createdBy === "string" && MID_RE.test(t.createdBy) ? t.createdBy : undefined, comments: cm };
  }
  /** GET /guest-projects: the projects shared with this guest (live ones only). */
  async function listGuestProjects(res, auth, sp, send) {
    const g = grantsOf(sp, auth.memberId).guestProjects; const ids = Object.keys(g);
    const s = ids.length ? await snapshot(auth.ns) : {};
    const projects = ids.map(pid => { const p = projectOfSnap(s, pid); return p ? { id: pid, name: str(p.name, 300), level: g[pid], icon: typeof p.icon === "string" ? p.icon.slice(0, 16) : undefined } : null; }).filter(Boolean);
    return send(res, 200, { projects, space: sp.name }, { "Cache-Control": "no-store" });
  }
  /** GET /guest-projects/:pid: the project (name, notes, sections) and its live tasks, by the fixed field list above. 404 for a
      project that is not shared with this guest or does not exist: the same answer, so no id is confirmed. */
  async function readGuestProject(res, auth, sp, pid, send) {
    const lv = guestLevel(sp, auth.memberId, pid); const s = lv ? await snapshot(auth.ns) : {}; const p = lv ? projectOfSnap(s, pid) : null;
    if (!lv || !p) throw new HttpError(404, "no such project shared with you");
    const tasks = Object.values(isObj(s.tasks) ? s.tasks : {}).filter(t => isObj(t) && !t.deletedAt && t.projectId === pid && typeof t.id === "string").slice(0, PROJECT_TASKS_MAX).map(guestTask);
    const pcm = guestTask(Object.assign({ id: pid }, p)).comments;
    const names = {}; const name = mid => { if (mid && !own(names, mid)) { const m = sp.members[mid] || sp.pending[mid]; if (m && typeof m.name === "string") names[mid] = m.name.slice(0, 80); } };
    for (const t of tasks) { name(t.byGuest); for (const c of t.comments) name(c.by); } for (const c of pcm) name(c.by);
    const sections = (Array.isArray(p.sections) ? p.sections : []).filter(x => isObj(x) && !x.deletedAt && typeof x.id === "string").slice(0, 200).map(x => ({ id: x.id.slice(0, 80), name: sectionName(x) }));
    return send(res, 200, { project: { id: pid, name: str(p.name, 300), notes: str(p.notes, NOTES_MAX), sections, comments: pcm, updatedAt: Number(p.updatedAt) || 0 }, tasks, level: lv, names, space: sp.name }, { "Cache-Control": "no-store" });
  }
  /** POST /guest-projects/:pid/intake (level intake): {title, notes?} → a new task in that project, in its section named Inbox,
      Triage or Intake when it has one, created by the guest (createdBy = its member id), status inbox. Written by the server
      (the scope rules do not apply: this route is the check). At most 60 an hour per guest. */
  async function guestIntake(req, res, auth, sp, pid, readJson, send) {
    const body = await readJson(req, 64 * 1024);
    if (guestLevel(sp, auth.memberId, pid) !== "intake") { if (!guestLevel(sp, auth.memberId, pid)) throw new HttpError(404, "no such project shared with you"); throw forbidden("adding tasks to this project needs the intake level", "scope_forbidden"); }
    const title = typeof body.title === "string" ? body.title.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, INTAKE_TITLE) : "";
    if (!title) throw new HttpError(400, "send {title, notes?}");
    if (body.notes !== undefined && typeof body.notes !== "string") throw new HttpError(400, "`notes` is text");
    const notes = typeof body.notes === "string" ? body.notes.replace(/\r\n/g, "\n").slice(0, INTAKE_NOTES) : "";
    // the hour's slot is taken before the write (check and count in one step: a burst of parallel requests cannot all pass
    // the check before any is counted); a refused or failed write still uses its slot
    const rk = auth.ns + " " + auth.memberId; if (intakeRate.hit(rk) > 60) throw new HttpError(429, "too many new tasks from this guest; try again later", { code: "intake_rate" });
    const T = require("./trellis");
    const ctx = requestContext.getStore(); if (ctx && ctx.content) ctx.content.trusted = true; // checked here
    const out = await service.mutate(auth.ns, (s, now) => {
      if (guestLevel(cacheOf(auth.ns, sp), auth.memberId, pid) !== "intake") throw new HttpError(404, "no such project shared with you"); // under the lock: a share removed meanwhile
      const p = projectOfSnap(s, pid); if (!p) throw new HttpError(404, "no such project shared with you");
      const sec = (Array.isArray(p.sections) ? p.sections : []).find(x => isObj(x) && !x.deletedAt && typeof x.id === "string" && /^(inbox|triage|intake)$/i.test(sectionName(x).trim()));
      const t = T.createTask(s, { title, notes, projectId: pid, sectionId: sec ? sec.id : null, status: "inbox", createdBy: auth.memberId, modifiedBy: auth.memberId }, now, { explicitStatus: true, by: "guest" });
      return guestTask(t);
    });
    record0(sp, auth, "project.intake", { member: auth.memberId, project: pid });
    return send(res, 201, { ok: true, task: out });
  }
  /** POST /project-shares (admin+): {project, member (an active guest), level: view | comment | intake | null}. */
  async function setProjectShare(req, res, auth, readJson, send) {
    const b = await readJson(req, 16 * 1024);
    if (typeof b.project !== "string" || !RID_RE.test(b.project) || typeof b.member !== "string" || !MID_RE.test(b.member)) throw new HttpError(400, "send {project, member, level: view | comment | intake | null}");
    if (b.level !== null && !own(GUEST_LEVELS, b.level)) throw new HttpError(400, "`level` must be view, comment, intake or null");
    const s = await snapshot(auth.ns); if (!projectOfSnap(s, b.project)) throw new HttpError(404, "project not found");
    const out = await update(auth.ns, async sp => {
      refuseE2E(sp);
      const r = lookup(sp, b.member); if (!r || r.status !== "active") throw new HttpError(404, "member not found");
      if (r.m.role !== "guest") throw new HttpError(400, "only guests get a project share; members get a project role", { code: "not_a_guest" });
      sp.projectShares = isObj(sp.projectShares) ? sp.projectShares : {};
      if (b.level === null) { if (own(sp.projectShares, b.project)) { delete sp.projectShares[b.project][b.member]; if (!Object.keys(sp.projectShares[b.project]).length) delete sp.projectShares[b.project]; } }
      else {
        if (!own(sp.projectShares, b.project) && Object.keys(sp.projectShares).length >= SHARED_MAX) throw new HttpError(409, `the space has the most shared projects it keeps (${SHARED_MAX})`, { code: "shares_max" });
        const m = slot(sp.projectShares, b.project);
        if (!own(m, b.member) && Object.keys(m).length >= PER_ITEM) throw new HttpError(409, `a project is shared with at most ${PER_ITEM} guests`, { code: "shares_max" });
        m[b.member] = b.level;
      }
      record(sp, auth.ns, "project.share", { by: auth.memberId, member: b.member, project: b.project, level: b.level });
      return { project: b.project, shares: Object.assign({}, sp.projectShares[b.project] || {}) };
    });
    return send(res, 200, out);
  }
  /** Give the guest who just joined with an invite its project share (called by src/spaces.js join, under the space lock). */
  function applyInviteShare(sp, mid, share) {
    if (!share || !RID_RE.test(share.project) || !own(GUEST_LEVELS, share.level) || sp.e2e) return false;
    sp.projectShares = isObj(sp.projectShares) ? sp.projectShares : {};
    const m = slot(sp.projectShares, share.project);
    if (Object.keys(m).length >= PER_ITEM) return false;
    m[mid] = share.level; return true;
  }
  /** Give the member who just joined with an invite its page share (src/spaces.js join, under the space lock). */
  function applyInvitePageShare(sp, mid, share) {
    if (!share || !RID_RE.test(share.page) || !own(LEVELS, share.level) || sp.e2e) return false;
    sp.shares = isObj(sp.shares) ? sp.shares : {};
    if (!own(sp.shares, share.page) && Object.keys(sp.shares).length >= SHARED_MAX) return false;
    const m = slot(sp.shares, share.page);
    if (Object.keys(m).length >= PER_ITEM) return false;
    m[mid] = share.level; return true;
  }
  const cacheOf = (ns, sp) => (getSpace ? getSpace(ns) || sp : sp);
  const record0 = (sp, auth, ev, f) => { try { if (audit0) audit0("space." + ev, Object.assign({ ns: auth.ns, space: sp.id }, f)); } catch (e) { /* never fail */ } };

  /** The routes below /v1/spaces/:id (sub = the segments after the id); null when none matches. */
  function route(req, res, { sub, M, auth, sp, readJson, send }) {
    const read = M === "GET" || M === "HEAD";
    if (sub[0] === "guest-projects") {
      if (sp.e2e) return Promise.reject(new HttpError(409, "an end-to-end encrypted space has no project guests", { code: "encrypted", encrypted: true }));
      if (auth.role !== "guest") return Promise.reject(forbidden("these routes are a project guest's; members read the space itself"));
      if (sub.length === 1 && read) return listGuestProjects(res, auth, sp, send);
      if (sub.length === 2 && RID_RE.test(sub[1]) && read) return readGuestProject(res, auth, sp, sub[1], send);
      if (sub.length === 3 && RID_RE.test(sub[1]) && sub[2] === "intake" && M === "POST") return guestIntake(req, res, auth, sp, sub[1], readJson, send);
      return null;
    }
    if (sub[0] === "project-shares" && sub.length === 1) {
      if (read) return (async () => send(res, 200, { projectShares: sp.e2e ? {} : sp.projectShares || {} }, { "Cache-Control": "no-store" }))();
      if (M === "POST") { if (sp.e2e) return Promise.reject(new HttpError(409, "an end-to-end encrypted space has no project guests", { code: "encrypted", encrypted: true })); return setProjectShare(req, res, auth, readJson, send); }
    }
    if (sub[0] === "shared") {
      if (sp.e2e) return Promise.reject(new HttpError(409, "an end-to-end encrypted space shares pages with its members only", { code: "encrypted", encrypted: true }));
      if (sub.length === 1 && read) return listShared(res, auth, sp, send);
      if (sub.length === 2 && RID_RE.test(sub[1]) && read) return readShared(res, auth, sp, sub[1], send);
      if (sub.length === 2 && RID_RE.test(sub[1]) && M === "PUT") return writeShared(req, res, auth, sp, sub[1], readJson, send);
      return null;
    }
    if (sp.e2e && (sub[0] === "shares" || sub[0] === "project-roles") && M === "POST") return Promise.reject(new HttpError(409, "an end-to-end encrypted space has no server-side page shares or project roles: the server cannot read its pages", { code: "encrypted", encrypted: true }));
    const answer = body => (async () => send(res, 200, body, { "Cache-Control": "no-store" }))();
    if (sub[0] === "shares" && sub.length === 1) { if (read) return answer({ shares: sp.e2e ? {} : sp.shares || {} }); if (M === "POST") return setShare(req, res, auth, readJson, send); }
    if (sub[0] === "project-roles" && sub.length === 1) { if (read) return answer({ projectRoles: sp.e2e ? {} : sp.projectRoles || {}, restricted: sp.e2e ? {} : sp.restricted || {} }); if (M === "POST") return setProjectRole(req, res, auth, readJson, send); }
    return null;
  }
  return { route, grantsOf, effRank, checkComment, dropMember, viewOf, hiddenKeys, recHidden, filterSnapshot, applyInviteShare, applyInvitePageShare, pageOf, projectOf: projectOfSnap, NONE, GUEST_LEVELS };
}

module.exports = { createSpaceShare, grantsOf, effRank, projectOf, viewOf, hiddenKeys, recHidden, filterSnapshot, LEVELS, GUEST_LEVELS, GUEST_ORDER, PROJECT_ROLES, NONE, RID_RE };
