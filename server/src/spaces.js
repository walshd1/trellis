"use strict";
/**
 * Shared spaces on the sync server (docs/P2P-MULTIUSER-PLAN.md Feature 2, steps S1 and S2; app/CONTRACT.md "Shared
 * spaces"). Off unless TRELLIS_SYNC_SPACES=1: then createApp builds this module; otherwise nothing here runs, /v1/spaces
 * answers 404, POST /v1/join 401 and member tokens are unknown tokens. Node built-ins only.
 *
 * A space is a namespace of its own: ns = sha256("space:" + spaceId) (64 hex, like a token's namespace). data.json,
 * attachments, blobs, the storage quota, the delta log, node keys and the encrypted relay are therefore per space through
 * the existing code paths. A configured server token can never name it (a token cannot contain ":"), and the namespace is
 * never added to the set of configured namespaces (nsSet in src/app.js), so secret addresses (calendar feed, MCP, broker,
 * e-mail in, incoming webhooks), CalDAV and every other full-token route can never resolve to a space.
 *
 * Space metadata: DATA_DIR/<ns>/space.json (mode 0600, written atomically under the lock "space:<ns>"):
 *   {v: 1, id, name, createdAt, e2e, ownerId, keyEpoch, settingsAllow: [...],
 *    members: {memberId: {name, role, nodes: [node], signPub?, dhPub?, addedBy, addedAt, tokenId, removedAt?}},
 *    pending: {memberId: {name, role, nodes, signPub?, dhPub?, inviteId, requestedAt, tokenId}},
 *    invites: {sha256(secret): {id, role, mode, expiresAt, maxUses, uses, createdBy, createdAt, revokedAt?, keyWrap?}},
 *    audit: [the last 500 {t, event, by, …}]}
 * DATA_DIR/_spaces.json indexes the spaces by the server token (namespace) that created them (the per-creator limit and
 * GET /v1/spaces).
 *
 * Auth: member tokens tmem_<32 random bytes, base64url>, stored as sha256 in DATA_DIR/_secrets.json as
 * {kind: "member", ns, spaceId, memberId, device, createdAt} (src/store.js). One token per member; another device of the
 * same person joins as another member. The member's role is read from space.json on every request (written through an
 * in-process cache: every write goes through this module), checked by the default-deny gate (src/space-authz.js) before
 * any /v1 route, and re-checked under the namespace lock by every write and delta request (src/security.js
 * requestGuard), so a role change or a removal applies at once, to requests already in flight too.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite, sha256 } = require("./store");
const { HttpError } = require("./http-util");
const { safeJsonParse, requestContext } = require("./security");
const A = require("./space-authz");

const ID_RE = /^[A-Za-z0-9_-]{22}$/; // a space id: 128 random bits, base64url
const MID_RE = /^m[0-9a-f]{16}$/; // a member id
const NODE_RE = /^[0-9a-z]{1,16}$/; // an HLC node id (vendor/sync-delta.js NODE_RE; "_srv" is the server's)
const PUB_RE = /^[A-Za-z0-9+/=_-]{40,600}$/; // a public key (base64 SPKI), kept for end-to-end spaces (step S8)
const MAX_NODES = 8; // HLC nodes per member (one per device; a member token is one device)
const AUDIT_MAX = 500;
const SETTINGS_DEFAULT = ["tags", "contexts", "tagMeta", "tagOrder", "inboxSections"];
const spaceNs = id => sha256("space:" + id);
const own = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
const cleanName = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, "").trim().slice(0, max) : "");
const forbidden = (msg, code = "space_forbidden") => new HttpError(403, msg, { code });
const notFound = () => new HttpError(404, "space not found");

function createSpaces({ store, config, clock = () => new Date(), audit = () => {}, nsSet, quota = null, service = null, logger = null }) {
  const file = ns => path.join(store.nsDir(ns), "space.json");
  const indexFile = () => path.join(config.dataDir, "_spaces.json");
  const cache = new Map(); // ns -> space (as stored; never mutated in place)
  const now = () => clock().getTime();
  const iso = t => new Date(t).toISOString();

  /* ---------- space.json ---------- */
  async function load(ns) {
    if (cache.has(ns)) return cache.get(ns);
    let text;
    try { text = await fsp.readFile(file(ns), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
    let sp = null; try { sp = safeJsonParse(text); } catch { sp = null; }
    if (!sp || sp.v !== 1 || typeof sp.id !== "string" || spaceNs(sp.id) !== ns) { if (logger) logger.warn("space.json unreadable", { ns: ns.slice(0, 8) }); return null; }
    for (const k of ["members", "pending", "invites"]) if (!sp[k] || typeof sp[k] !== "object" || Array.isArray(sp[k])) sp[k] = {};
    if (!Array.isArray(sp.audit)) sp.audit = [];
    remember(ns, sp);
    return sp;
  }
  function remember(ns, sp) { cache.delete(ns); cache.set(ns, sp); while (cache.size > 500) cache.delete(cache.keys().next().value); }
  const lock = (ns, fn) => store.withLock("space:" + ns, fn);
  /** read → fn(copy) → write, under the space lock. fn returns the answer; the copy is written when fn does not throw. */
  function update(ns, fn) {
    return lock(ns, async () => {
      const cur = await load(ns); if (!cur) throw notFound();
      const sp = structuredClone(cur);
      const out = await fn(sp);
      await atomicWrite(file(ns), JSON.stringify(sp));
      remember(ns, sp);
      return out;
    });
  }
  /** Who memberId is in sp: {m, status: "active" | "pending"} or null (unknown or removed). */
  function lookup(sp, mid) {
    if (typeof mid !== "string" || !MID_RE.test(mid)) return null;
    if (own(sp.members, mid) && !sp.members[mid].removedAt) return { m: sp.members[mid], status: "active" };
    if (own(sp.pending, mid)) return { m: sp.pending[mid], status: "pending" };
    return null;
  }
  const roleOf = r => (r.status === "pending" ? "pending" : r.m.role);
  /** Every node any member ever registered (a node belongs to the first member that claims it, for ever, like the roster). */
  function takenNodes(sp) {
    const s = new Set();
    for (const g of [sp.members, sp.pending]) for (const k of Object.keys(g)) for (const n of g[k].nodes || []) s.add(n);
    for (const n of sp.retiredNodes || []) s.add(n);
    return s;
  }
  const activeCount = sp => Object.values(sp.members).filter(m => !m.removedAt).length + Object.keys(sp.pending).length;
  /** One audit entry in the space (the last AUDIT_MAX) and in DATA_DIR/_audit.log. Never a secret. */
  function record(sp, ns, event, fields) {
    const e = Object.assign({ t: iso(now()), event }, fields);
    sp.audit.push(e); if (sp.audit.length > AUDIT_MAX) sp.audit.splice(0, sp.audit.length - AUDIT_MAX);
    try { audit("space." + event, Object.assign({ ns, space: sp.id }, fields)); } catch (e2) { /* never fail the request */ }
  }

  /* ---------- the index of spaces by creator ---------- */
  async function readIndex() {
    try { const o = safeJsonParse(await fsp.readFile(indexFile(), "utf8")); if (o && o.v === 1 && o.spaces && typeof o.spaces === "object") return o; } catch (e) { if (e.code !== "ENOENT" && logger) logger.warn("_spaces.json unreadable", {}); }
    return { v: 1, spaces: {} };
  }
  const indexLock = fn => store.withLock("spaces-index", fn);

  /* ---------- members and tokens ---------- */
  const newMemberId = () => "m" + crypto.randomBytes(8).toString("hex");
  async function issueToken(ns, spaceId, memberId, name) {
    const { secret, entry } = await store.createSecret(ns, "member", { label: name, prefix: "tmem_", bytes: 32, extra: { spaceId, memberId, device: name } });
    return { token: secret, tokenId: entry.id };
  }
  function checkKeys(body) {
    const out = {};
    for (const k of ["signPub", "dhPub"]) if (body[k] !== undefined && body[k] !== null) { if (typeof body[k] !== "string" || !PUB_RE.test(body[k])) throw new HttpError(400, `${k} must be a base64 public key`); out[k] = body[k]; }
    return out;
  }
  function checkNodeId(node) { if (typeof node !== "string" || !NODE_RE.test(node)) throw new HttpError(400, "send `node`: this device's HLC node id for the space (1-16 lower-case letters and digits)"); return node; }
  /**
   * Add a member to the space with id spaceId: {name, role, node, signPub?, dhPub?, addedBy, status: "active" | "pending",
   * inviteId?}. Inside the space lock: the node must be new to the space, the space must have room. Returns
   * {memberId, token}. (POST /v1/join uses it; tests use it to make members of each role.)
   */
  async function addMember(spaceId, { name, role, node, signPub, dhPub, addedBy = null, status = "active", inviteId = null, event = "member.add", check = null }) {
    if (!ID_RE.test(spaceId) || !A.ROLES.includes(role) || role === "owner") throw new HttpError(400, "bad member");
    const ns = spaceNs(spaceId); checkNodeId(node);
    const memberId = newMemberId();
    let issued = null;
    try {
      return await update(ns, async sp => {
        if (check) check(sp); // e.g. the invite is still valid (POST /v1/join)
        if (takenNodes(sp).has(node)) throw new HttpError(409, "this node id is already used in the space; use another", { code: "node_taken" });
        if (activeCount(sp) >= (config.spaceMaxMembers || 50)) throw new HttpError(409, `the space already has the most members it can hold (${config.spaceMaxMembers || 50})`, { code: "members_max" });
        issued = await issueToken(ns, spaceId, memberId, name);
        const m = Object.assign({ name, role, nodes: [node] }, signPub ? { signPub } : {}, dhPub ? { dhPub } : {}, { tokenId: issued.tokenId });
        if (status === "pending") sp.pending[memberId] = Object.assign(m, { inviteId, requestedAt: now() });
        else sp.members[memberId] = Object.assign(m, { addedBy, addedAt: now() }, inviteId ? { inviteId } : {});
        record(sp, ns, event, { by: addedBy, member: memberId, role, status, invite: inviteId || undefined });
        return { memberId, token: issued.token, role, status };
      });
    } catch (e) { if (issued) await store.revokeSecret(ns, "member", issued.tokenId).catch(() => {}); throw e; }
  }
  /** Revoke every token of a member (space.json no longer lists it as active either: double safety). */
  async function revokeMemberTokens(ns, m) { if (m && m.tokenId) await store.revokeSecret(ns, "member", m.tokenId); }

  /* ---------- auth ---------- */
  /** A _secrets.json entry of kind "member" → the request's auth, or null (space gone, member removed, token replaced). */
  async function authMember(e) {
    if (!e || e.kind !== "member" || typeof e.spaceId !== "string" || !ID_RE.test(e.spaceId) || typeof e.memberId !== "string" || !MID_RE.test(e.memberId)) return null;
    const ns = spaceNs(e.spaceId);
    if (e.ns !== ns || nsSet.has(ns)) return null;
    const sp = await load(ns); const r = sp && lookup(sp, e.memberId);
    if (!r || r.m.tokenId !== e.id) return null;
    return { ns, kind: "member", id: e.id, spaceId: e.spaceId, memberId: e.memberId };
  }
  /** Under the namespace lock (Store.update → requestGuard): the member is still there, with the role the request needs. */
  async function guard(auth, ns) {
    if (ns !== auth.ns) throw forbidden("a member token works in its own space only");
    const sp = await load(auth.ns); const r = sp && lookup(sp, auth.memberId);
    if (!r || r.m.tokenId !== auth.id) throw forbidden("you are no longer a member of this space", "member_removed");
    if (A.rankOf(roleOf(r)) < auth.need) throw forbidden("your role in this space changed: this needs the " + A.ROLES[auth.need - 1] + " role");
  }
  /**
   * The role gate (src/space-authz.js), run in src/app.js v1() before any route for a member token. Sets auth.role,
   * auth.rank, auth.need (the rank the route needs; routes raise it, e.g. a delta push needs editor), auth.member, and the
   * request's guard.
   */
  async function authorize(auth, M, seg) {
    const sp = await load(auth.ns); const r = sp && lookup(sp, auth.memberId);
    if (!r || r.m.tokenId !== auth.id) throw forbidden("you are no longer a member of this space", "member_removed");
    const role = roleOf(r);
    const d = A.decide(role, M, seg);
    if (!d.allow) throw forbidden(d.reason);
    if (seg[0] === "spaces" && seg.length >= 2 && seg[1] !== auth.spaceId) throw notFound();
    Object.assign(auth, { role, rank: A.rankOf(role), need: A.RANK[d.min], member: r.m });
    const ctx = requestContext.getStore();
    if (ctx) ctx.guard = ns => guard(auth, ns);
  }
  /** May this member push (delta entries, records, settings, sealed batches)? Raises the rank the guard checks. */
  function canWrite(auth) {
    const ok = auth.rank >= A.RANK.editor;
    if (ok) auth.need = Math.max(auth.need, A.RANK.editor);
    return ok;
  }
  /** A member speaks only for its own HLC nodes (registered at create / join): delta requests and ?delta= claims. This
      keeps one member from binding or claiming another member's node (R6-01 across members) and lets a removal drop
      exactly the removed member's nodes and node keys. */
  function checkNode(auth, node) {
    if (typeof node === "string" && !(auth.member.nodes || []).includes(node)) throw forbidden("this node id is not one of your devices in this space", "node_not_member");
  }

  /* ---------- routes ---------- */
  function view(sp, auth) {
    const r = lookup(sp, auth.memberId);
    if (r.status === "pending") return { id: sp.id, name: sp.name, myId: auth.memberId, myRole: null, status: "pending", requestedRole: r.m.role };
    const list = Object.entries(sp.members).filter(([, m]) => !m.removedAt).map(([id, m]) => ({ id, name: m.name, role: m.role, addedAt: m.addedAt }));
    const out = { id: sp.id, name: sp.name, e2e: !!sp.e2e, createdAt: sp.createdAt, keyEpoch: sp.keyEpoch || 0, myId: auth.memberId, myRole: r.m.role, status: "active", settingsAllow: sp.settingsAllow, members: list };
    if (A.rankOf(r.m.role) >= A.RANK.admin) out.pending = Object.entries(sp.pending).map(([id, p]) => ({ id, name: p.name, role: p.role, requestedAt: p.requestedAt }));
    return out;
  }

  async function create(req, res, auth, readJson, send) {
    if (config.spaceCreators && config.spaceCreators.length && !config.spaceCreators.includes(auth.ns)) throw new HttpError(403, "this server token may not create shared spaces (TRELLIS_SYNC_SPACE_CREATORS)", { code: "not_a_creator" });
    const body = await readJson(req, 16 * 1024);
    const name = cleanName(body.name, 100); if (!name) throw new HttpError(400, "send a `name` for the space");
    const node = checkNodeId(body.node);
    const memberName = cleanName(body.memberName, 80) || "Owner";
    const keys = checkKeys(body);
    if (body.e2e !== undefined && typeof body.e2e !== "boolean") throw new HttpError(400, "`e2e` must be true or false");
    return indexLock(async () => {
      const idx = await readIndex();
      const mine = Object.values(idx.spaces).filter(s => s && s.creator === auth.ns).length;
      const max = config.spacesMax == null ? 20 : config.spacesMax;
      if (mine >= max) throw new HttpError(409, `this server token already created the most spaces it may (${max})`, { code: "spaces_max" });
      let id, ns;
      for (;;) { id = crypto.randomBytes(16).toString("base64url"); ns = spaceNs(id); if (!nsSet.has(ns) && !own(idx.spaces, id) && !(await load(ns))) break; }
      const memberId = newMemberId(), t = now();
      const { token, tokenId } = await issueToken(ns, id, memberId, memberName);
      const sp = { v: 1, id, name, createdAt: t, e2e: body.e2e === true, ownerId: memberId, keyEpoch: body.e2e === true ? 1 : 0, settingsAllow: SETTINGS_DEFAULT.slice(),
        members: { [memberId]: Object.assign({ name: memberName, role: "owner", nodes: [node] }, keys, { addedBy: null, addedAt: t, tokenId }) }, pending: {}, invites: {}, audit: [] };
      record(sp, ns, "create", { by: memberId, e2e: sp.e2e });
      try { await lock(ns, async () => { await atomicWrite(file(ns), JSON.stringify(sp)); remember(ns, sp); }); }
      catch (e) { await store.revokeSecret(ns, "member", tokenId).catch(() => {}); throw e; }
      idx.spaces[id] = { creator: auth.ns, createdAt: t };
      await atomicWrite(indexFile(), JSON.stringify(idx));
      return send(res, 201, { spaceId: id, memberId, token, role: "owner", name, e2e: sp.e2e });
    });
  }

  async function list(res, auth, send) {
    const idx = await readIndex(); const out = [];
    for (const [id, s] of Object.entries(idx.spaces)) {
      if (!s || s.creator !== auth.ns || !ID_RE.test(id)) continue;
      const sp = await load(spaceNs(id)); if (!sp) continue;
      out.push({ id, name: sp.name, createdAt: sp.createdAt, e2e: !!sp.e2e, members: Object.values(sp.members).filter(m => !m.removedAt).length });
    }
    return send(res, 200, { spaces: out });
  }

  /** DELETE /v1/spaces/:id (owner): every member token goes, then the namespace directory (data, attachments, delta log,
      relay, space.json), under the namespace lock so no write lands in between. */
  async function destroy(res, auth, send) {
    const ns = auth.ns, id = auth.spaceId;
    await lock(ns, async () => {
      const sp = await load(ns); if (!sp) throw notFound();
      try { audit("space.delete", { ns, space: id, by: auth.memberId }); } catch (e) { /* never fail */ }
      cache.set(ns, null); // the gate and every guard refuse from here on
      await store.revokeSecret(ns, "member");
      await store.withLock("ns:" + ns, async () => { await fsp.rm(store.nsDir(ns), { recursive: true, force: true }); });
      cache.delete(ns);
      if (quota) quota.reset(ns);
      if (service && service.deltaLog && service.deltaLog.forget) service.deltaLog.forget(ns);
      // step S6: close every live stream (/v1/live) of the space here
    });
    await indexLock(async () => { const idx = await readIndex(); if (own(idx.spaces, id)) { delete idx.spaces[id]; await atomicWrite(indexFile(), JSON.stringify(idx)); } });
    return send(res, 200, { ok: true, deleted: id });
  }

  /** /v1/spaces… (src/app.js). Server tokens: POST (create) and GET (list) on /v1/spaces. Member tokens: what the gate let
      through (src/space-authz.js). */
  async function route(req, res, { seg, M, auth, readJson, send }) {
    if (auth.kind === "full") {
      if (seg.length === 1 && M === "POST") return create(req, res, auth, readJson, send);
      if (seg.length === 1 && (M === "GET" || M === "HEAD")) return list(res, auth, send);
      if (seg.length === 1) throw new HttpError(405, "method not allowed");
      throw new HttpError(403, "use the member token you got for this space", { code: "member_token_needed" });
    }
    if (auth.kind !== "member") throw new HttpError(403, "shared spaces need a server token or a member token");
    const sp = await load(auth.ns); if (!sp) throw notFound();
    if (seg.length === 2 && (M === "GET" || M === "HEAD")) return send(res, 200, view(sp, auth), { "Cache-Control": "no-store" });
    if (seg.length === 2 && M === "DELETE") return destroy(res, auth, send);
    throw new HttpError(404, "not found");
  }

  return { enabled: true, spaceNs, load, authMember, authorize, canWrite, checkNode, route, addMember, revokeMemberTokens, lookup };
}

module.exports = { createSpaces, spaceNs, ID_RE, MID_RE, NODE_RE };
