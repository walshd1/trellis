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
 * Limits: 2,000 shared pages and 2,000 projects with roles per space, 50 entries each.
 */
const { HttpError } = require("./http-util");
const { requestContext } = require("./security");
const A = require("./space-authz");
let SM = null; try { SM = require("../vendor/sync-merge.js"); } catch { SM = null; }

const LEVELS = Object.freeze({ view: A.RANK.viewer, comment: A.RANK.commenter, edit: A.RANK.editor });
const LEVEL_NAME = { [A.RANK.viewer]: "view", [A.RANK.commenter]: "comment", [A.RANK.editor]: "edit" };
const PROJECT_ROLES = ["viewer", "commenter", "editor"];
const NONE = "none"; // a project role: no access (the project and everything in it is hidden from the member)
const MID_RE = /^m[0-9a-f]{16}$/, RID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const SHARED_MAX = 2000, PER_ITEM = 50, TITLE_MAX = 500, BODY_MAX = 900 * 1024;
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);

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
  return r;
}

/**
 * The share routes. deps: {service, update(ns, fn), lookup(sp, mid), record(sp, ns, event, fields), stampField, forbidden,
 * onAccess(ns, member?) (a project role or restriction changed: the live channel tells the members)}.
 * Returns {route, grantsOf, effRank, checkComment, dropMember}.
 */
function createSpaceShare({ service, update, lookup, record, stampField, forbidden, onAccess = () => {} }) {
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
  function dropMember(sp, mid, kinds = ["shares", "projectRoles"]) {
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
        const m = sp.shares[b.page] = isObj(sp.shares[b.page]) ? sp.shares[b.page] : {};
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
        const m = sp.projectRoles[b.project] = isObj(sp.projectRoles[b.project]) ? sp.projectRoles[b.project] : {};
        if (!own(m, b.member) && Object.keys(m).length >= PER_ITEM) throw new HttpError(409, `a project has at most ${PER_ITEM} members with their own role`, { code: "roles_max" });
        m[b.member] = b.role;
      }
      record(sp, auth.ns, "project.role", { by: auth.memberId, member: b.member, project: b.project, role: b.role });
      return { project: b.project, roles: Object.assign({}, sp.projectRoles[b.project] || {}) };
    });
    onAccess(auth.ns, b.member); // members read the roster again and sync (what they may see may have changed)
    return send(res, 200, out);
  }

  /** The routes below /v1/spaces/:id (sub = the segments after the id); null when none matches. */
  function route(req, res, { sub, M, auth, sp, readJson, send }) {
    const read = M === "GET" || M === "HEAD";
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
  return { route, grantsOf, effRank, checkComment, dropMember, viewOf, hiddenKeys, recHidden, filterSnapshot, NONE };
}

module.exports = { createSpaceShare, grantsOf, effRank, projectOf, viewOf, hiddenKeys, recHidden, filterSnapshot, LEVELS, PROJECT_ROLES, NONE };
