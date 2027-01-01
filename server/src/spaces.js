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
 *   {v: 1, id, name, createdAt, e2e, ownerId, keyEpoch, settingsAllow: [...], shares?, projectRoles? (src/space-share.js),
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
const { safeJsonParse, requestContext, createLimiter } = require("./security");
const A = require("./space-authz");
const { createContentCheck } = require("./space-content"); // step S4: what an editor's write may contain (plain spaces)
/** Route families that read or write a space's library in plain form: refused in an end-to-end encrypted space (R13-07). */
const E2E_PLAIN = new Set(["tasks", "projects", "areas", "sections", "search", "pages"]);
const { createSpaceE2E } = require("./space-e2e"); // step S8: end-to-end encrypted spaces (signed roster, key wraps, sealed comments)
const { createSpaceCollab } = require("./space-collab"); // round "collab": the space's chat, members' notices (mentions), push to members
const { createSpaceShare, RID_RE } = require("./space-share"); // round 10: pages shared with chosen members and guests, project roles
const { createSpaceConvert } = require("./space-convert"); // WS4 G9/G10: turning on end-to-end encryption, device keys, re-joining
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const { createRouteTable } = require("./route-table");
let PeerProto = null; try { PeerProto = require("../vendor/peer-proto.js"); } catch { PeerProto = null; } // (R17-01: a HAVE's signature; node scripts/vendor.js ../app)

const ID_RE = /^[A-Za-z0-9_-]{22}$/; // a space id: 128 random bits, base64url
const MID_RE = /^m[0-9a-f]{16}$/; // a member id
const NODE_RE = /^[0-9a-z]{1,16}$/; // an HLC node id (vendor/sync-delta.js NODE_RE; "_srv" is the server's)
const PUB_RE = /^[A-Za-z0-9+/=_-]{40,600}$/; // a public key (base64 SPKI), kept for end-to-end spaces (step S8)
const MAX_NODES = 8; // HLC nodes per member (one per device; a member token is one device)
const AUDIT_MAX = 500;
const SETTINGS_DEFAULT = ["contexts", "tagMeta", "tagOrder", "tagColors", "inboxSections"]; // plan 2.3 (its "tags" are record fields, not a synced setting: tagColors instead)
const spaceNs = id => sha256("space:" + id);
const own = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
const cleanName = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, "").trim().slice(0, max) : "");
const forbidden = (msg, code = "space_forbidden") => new HttpError(403, msg, { code });
const notFound = () => new HttpError(404, "space not found");

/** /v1/spaces… with a server token (any other path of a space needs the member token). h: the handlers of createSpaces. */
const libraryRoutes = h => [
  { on: "POST spaces", run: h.create },
  { on: "GET|HEAD spaces", run: h.list },
  { on: "POST spaces/:id/link", run: h.link },
  { on: "POST spaces/:id/rejoin", run: h.rejoin },
];
/** /v1/spaces/:id… with a member token ("space": the one the token is for). Which role may use each route is in
 *  src/space-authz.js POLICY, checked before this; role: the lowest one, repeated here to be read next to its handler and
 *  compared with POLICY by test/router-rows.test.js. The handlers named in the comments check who may act on whom. */
const memberRoutes = h => [
  { on: "GET|HEAD space", role: "pending", run: h.showSpace },
  { on: "PATCH space", role: "admin", run: h.patch },
  { on: "DELETE space", role: "owner", run: h.destroy },
  { on: "* space/invites", role: "admin", run: h.invites }, // createInvite: no role above the inviter's reach
  { on: "DELETE space/invites/:iid", role: "admin", run: h.revokeInvite },
  { on: "POST space/members/:mid", role: "admin", run: h.memberPost }, // memberPost: only members below one's own rank
  { on: "DELETE space/members/:mid", role: "viewer", run: h.memberDelete }, // memberDelete: oneself, or as memberPost
  { on: "POST space/transfer", role: "owner", run: h.transfer },
  { on: "* space/audit", role: "admin", run: h.readAudit },
  { on: "POST space/comments", role: "commenter", run: h.comments }, // comments: one's own, and the record's own rule
];

function createSpaces({ store, config, clock = () => new Date(), audit = () => {}, nsSet, quota = null, service = null, logger = null }) {
  const file = ns => path.join(store.nsDir(ns), "space.json");
  const indexFile = () => path.join(config.dataDir, "_spaces.json");
  const cache = new Map(); // ns -> space (as stored; never mutated in place)
  const wsOf = new Map(); // ns -> "sp" + spaceId: the workspace every record of the space carries (src/service.js nsWorkspace)
  const now = () => clock().getTime();
  const iso = t => new Date(t).toISOString();
  let live = null; // the live channel (src/live.js, step S6), when on: setLive()

  /* ---------- space.json ---------- */
  let gen = 0; // bumped before and after every write of a space.json: a load that read the file across a write doesn't cache it
  async function load(ns) {
    if (cache.has(ns)) return cache.get(ns);
    const g = gen; let text;
    try { text = await fsp.readFile(file(ns), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
    let sp = null; try { sp = safeJsonParse(text); } catch { sp = null; }
    if (!sp || sp.v !== 1 || typeof sp.id !== "string" || spaceNs(sp.id) !== ns) { if (logger) logger.warn("space.json unreadable", { ns: ns.slice(0, 8) }); return null; }
    for (const k of ["members", "pending", "invites"]) if (!sp[k] || typeof sp[k] !== "object" || Array.isArray(sp[k])) sp[k] = {};
    if (!Array.isArray(sp.audit)) sp.audit = [];
    if (g === gen) remember(ns, sp);
    return sp;
  }
  const e2eSet = new Set(); // namespaces of end-to-end encrypted spaces seen (store.e2eNs: no plain snapshot is written there)
  function remember(ns, sp) { cache.delete(ns); cache.set(ns, sp); if (sp && sp.e2e) e2eSet.add(ns); if (sp && sp.id) wsOf.set(ns, "sp" + sp.id); while (cache.size > 500) cache.delete(cache.keys().next().value); }
  /** Write space.json and cache it, so that no reader ever sees an older state than the file shows. The cache entry goes
      first: while the file is being replaced, loads read the file itself (the old or the new version, as the rename has or
      hasn't happened yet) and don't cache it. Before, the file could already show a change (a member removed) while the
      cache, which the gate and the namespace-lock guards read, still held the old state, and a push that took the
      namespace lock in that moment was let through (server/test/spaces-members.test.js SM-05). Call under the space lock. */
  async function persist(ns, sp) {
    cache.delete(ns); gen++;
    try { await atomicWrite(file(ns), JSON.stringify(sp)); } finally { gen++; }
    remember(ns, sp);
  }
  // WS4 G9: whoever writes, a converted (or e2e) space's data.json only ever holds a sealed envelope (src/store.js update)
  store.e2eNs = ns => e2eSet.has(ns) || !!(cache.get(ns) || {}).e2e;
  if (service && service.setNsWorkspace) service.setNsWorkspace(ns => wsOf.get(ns) || null);
  const lock = (ns, fn) => store.withLock(lockKey("space", ns), fn);
  /** read → fn(copy) → write, under the space lock. fn returns the answer; the copy is written when fn does not throw. */
  function update(ns, fn) {
    return lock(ns, async () => {
      const cur = await load(ns); if (!cur) throw notFound();
      const sp = structuredClone(cur);
      const out = await fn(sp);
      await persist(ns, sp);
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

  // step S8 (src/space-e2e.js): the signed roster, wrapped keys and sealed comments of end-to-end encrypted spaces
  const E2E = createSpaceE2E({ store, now, update: (ns, fn) => update(ns, fn), lookup: (sp, mid) => lookup(sp, mid), record: (...a) => record(...a), revokeMemberTokens: (ns, m) => revokeMemberTokens(ns, m), service, getLive: () => live, forbidden });

  // round "collab" (src/space-collab.js): chat, notices and push; the gate allowed the route, these check the rest
  let pushSender = null;
  // round 10 (src/space-share.js): page shares, guests, project roles
  const SH = createSpaceShare({ service, update: (ns, fn) => update(ns, fn), lookup: (sp, mid) => lookup(sp, mid), record: (...a) => record(...a), stampField: (...a) => stampField(...a), forbidden, onAccess: (ns, mid) => { if (live) live.memberEvent(ns, mid || null, "access"); }, getSpace: ns => cache.get(ns) || null, audit });
  // WS4 (src/space-convert.js): convert to end-to-end encryption (G9), a member device's keys, re-joining after a restore (G10)
  const CV = createSpaceConvert({ store, now, load: ns => load(ns), persist: (ns, sp) => persist(ns, sp), authMember: e => authMember(e), update: (ns, fn) => update(ns, fn), lookup: (sp, mid) => lookup(sp, mid), record: (...a) => record(...a), kidOf: (a, b) => E2E.kidOf(a, b), issueToken: (...a) => issueToken(...a), takenNodes: sp => takenNodes(sp), checkNodeId: n => checkNodeId(n), newMemberId: () => newMemberId(), cleanName, getLive: () => live, quota, service, dropCaches: ns => { liveSnaps.delete(ns); refIds.delete(ns); }, maxMembersOf: async id => { const idx = nsLimits ? await readIndex() : null; return (await limitsOf(idx && own(idx.spaces, id) && idx.spaces[id] ? idx.spaces[id].creator : null)).spaceMaxMembers; }, activeCount: sp => activeCount(sp) });
  const COL = createSpaceCollab({ store, config, now, lookup: (sp, mid) => lookup(sp, mid), recheck: auth => guard(auth, auth.ns), getLive: () => live, getPush: () => pushSender, logger, hiddenFor, canSee });

  /* ---------- the index of spaces by creator ---------- */
  async function readIndex() {
    try { const o = safeJsonParse(await fsp.readFile(indexFile(), "utf8")); if (o && o.v === 1 && o.spaces && typeof o.spaces === "object") return o; } catch (e) { if (e.code !== "ENOENT" && logger) logger.warn("_spaces.json unreadable", {}); }
    return { v: 1, spaces: {} };
  }
  const indexLock = fn => store.withLock("spaces-index", fn);
  /* Per-library limits (hosted mode, src/accounts.js setNsLimits → a billing plan): async fn(creatorNs) → {spacesMax,
     spaceMaxMembers} | null; null or a missing field keeps the server-wide TRELLIS_SYNC_SPACES_MAX / _SPACE_MAX_MEMBERS. */
  let nsLimits = null;
  /** The space limits of the library creatorNs: its plan's when a provider says so, else the server's. */
  async function limitsOf(creatorNs) {
    let l = null; if (nsLimits && creatorNs) { try { l = await nsLimits(creatorNs); } catch (e) { l = null; } }
    const pick = (k, d) => (l && Number.isInteger(l[k]) && l[k] >= 0 ? l[k] : d);
    return { spacesMax: pick("spacesMax", config.spacesMax == null ? 20 : config.spacesMax), spaceMaxMembers: pick("spaceMaxMembers", config.spaceMaxMembers || 50) };
  }

  /* ---------- members and tokens ---------- */
  const newMemberId = () => "m" + crypto.randomBytes(8).toString("hex");
  /** tags: ties copied from an earlier token of the member (WS4 G10 rejoin: lib, viaDevice, viaRecovery); the request's
      own ties (src/app.js tagRecoverySecrets) go on top. */
  async function issueToken(ns, spaceId, memberId, name, tags = null) {
    const { secret, entry } = await store.createSecret(ns, "member", { label: name, prefix: "tmem_", bytes: 32, extra: Object.assign({}, tags || {}, { spaceId, memberId, device: name }) });
    return { token: secret, tokenId: entry.id };
  }
  function checkKeys(body) {
    const out = {};
    for (const k of ["signPub", "dhPub"]) if (body[k] !== undefined && body[k] !== null) { if (typeof body[k] !== "string" || !PUB_RE.test(body[k])) throw new HttpError(400, `${k} must be a base64 public key`); out[k] = body[k]; }
    return out;
  }
  function checkNodeId(node) { if (typeof node !== "string" || !NODE_RE.test(node) || node === "constructor") throw new HttpError(400, "send `node`: this device's HLC node id for the space (1-16 lower-case letters and digits)"); return node; }
  /**
   * Add a member to the space with id spaceId: {name, role, node, signPub?, dhPub?, addedBy, status: "active" | "pending",
   * inviteId?}. Inside the space lock: the node must be new to the space, the space must have room. Returns
   * {memberId, token}. (POST /v1/join uses it; tests use it to make members of each role.)
   */
  async function addMember(spaceId, { name, role, node, signPub, dhPub, joinProof = null, addedBy = null, status = "active", inviteId = null, event = "member.add", check = null }) {
    if (!ID_RE.test(spaceId) || !A.ROLES.includes(role) || role === "owner") throw new HttpError(400, "bad member");
    if (role === "guest" && (await load(spaceNs(spaceId)) || {}).e2e) throw new HttpError(409, "an end-to-end encrypted space has no guests", { code: "encrypted", encrypted: true });
    const ns = spaceNs(spaceId); checkNodeId(node);
    const memberId = newMemberId();
    const idx0 = nsLimits ? await readIndex() : null; // the creator's plan may set the member limit (hosted mode)
    const maxMembers = (await limitsOf(idx0 && own(idx0.spaces, spaceId) && idx0.spaces[spaceId] ? idx0.spaces[spaceId].creator : null)).spaceMaxMembers;
    let issued = null;
    try {
      return await update(ns, async sp => {
        if (check) check(sp); // e.g. the invite is still valid (POST /v1/join)
        if (takenNodes(sp).has(node)) throw new HttpError(409, "this node id is already used in the space; use another", { code: "node_taken" });
        if (activeCount(sp) >= maxMembers) throw new HttpError(409, `the space already has the most members it can hold (${maxMembers})`, { code: "members_max" });
        issued = await issueToken(ns, spaceId, memberId, name);
        const m = Object.assign({ name, role, nodes: [node] }, signPub ? { signPub } : {}, dhPub ? { dhPub } : {}, E2E.memberKeys(sp, { signPub, dhPub }), sp.e2e && joinProof ? { joinProof } : {}, { tokenId: issued.tokenId });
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
  async function guard(auth, ns, plain = false) {
    if (ns !== auth.ns) throw forbidden("a member token works in its own space only");
    const sp = await load(auth.ns); const r = sp && lookup(sp, auth.memberId);
    if (!r || r.m.tokenId !== auth.id) throw forbidden("you are no longer a member of this space", "member_removed");
    // WS4 G9: a request the gate let through while the space was plain writes nothing once it is end-to-end encrypted (a
    // body still arriving across the conversion would otherwise put plaintext back after the wipe)
    if (plain && sp.e2e) throw new HttpError(409, "this space became end-to-end encrypted: nothing is stored in plain form on the server", { code: "encrypted", encrypted: true });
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
    const g = SH.grantsOf(sp, auth.memberId); // round 10: project roles and page shares (none in an e2e space)
    const d = A.decide(role, M, seg, g.any);
    if (!d.allow) throw forbidden(d.reason);
    if (seg[0] === "spaces" && seg.length >= 2 && seg[1] !== auth.spaceId) throw notFound();
    // red team R13-07: an end-to-end encrypted space has no plaintext library: the REST and search routes (which would
    // store or read records in the clear, before or after its first sealed snapshot) are refused outright
    if (sp.e2e && E2E_PLAIN.has(seg[0])) throw new HttpError(409, "this space is end-to-end encrypted: its items are not readable or writable in plain form on the server", { code: "encrypted", encrypted: true });
    // a guest is not ranked (need -1: its requests pass the guard while it is still a guest, src/space-authz.js GUEST)
    Object.assign(auth, { role, rank: A.rankOf(role), need: d.guest ? -1 : A.RANK[d.min], member: r.m, grants: g, scoped: !!d.scoped });
    // live editing messages name their record: with grants, each needs editor on it (src/live.js)
    if (g.any || g.filtered) auth.editRec = async rec => { const spNow = cache.get(auth.ns) || sp; return SH.effRank(A.rankOf(role), SH.grantsOf(spNow, auth.memberId), rec.coll, rec.id, await recordOf(auth.ns, rec.coll, rec.id)) >= A.RANK.editor && (!g.filtered || sp.e2e || await liveVisible(auth.ns, SH.viewOf(spNow, auth.memberId), rec)); };
    const ctx = requestContext.getStore();
    if (ctx) {
      ctx.member = auth.memberId; // the live channel's "changed" names who wrote (src/event-stream.js, src/live.js)
      ctx.guard = ns => guard(auth, ns, !sp.e2e);
      // plain spaces: the server checks what a write contains (settings allow-list, createdBy, clock ownership); end-to-end
      // encrypted spaces are checked by the clients (step S8)
      // round 10: a member with grants, or below editor, has its writes checked per record (the grants read at check time)
      const scope = role !== "guest" && (g.any || g.filtered || A.rankOf(role) < A.RANK.editor) ? { rank: A.rankOf(role), get: () => SH.grantsOf(cache.get(auth.ns) || sp, auth.memberId) } : null;
      if (!sp.e2e) ctx.content = createContentCheck({ memberId: auth.memberId, nodes: r.m.nodes, settingsAllow: Array.isArray(sp.settingsAllow) ? sp.settingsAllow : SETTINGS_DEFAULT, scope });
      else ctx.e2e = { spaceId: sp.id, kid: r.m.kid || null }; // step S8: v4 envelopes of this member only (src/service.js, src/app.js checkSync)
      // read side (restricted projects, src/space-share.js viewOf): every read path of the request leaves out what this
      // member may not see (src/service.js, src/delta.js, attachments, comments, chat, notices)
      const v = !sp.e2e && role !== "guest" ? SH.viewOf(sp, auth.memberId) : null;
      if (v) { ctx.view = viewApi(v); auth.view = ctx.view; }
    }
  }
  /** The keys ("coll/id") hidden from the requesting member (restricted projects), or null when it sees everything. */
  async function hiddenFor(auth) { if (!auth.view) return null; const r = await store.read(auth.ns).catch(() => null); return r && r.snapshot && r.snapshot.format === "trellis-sync" ? auth.view.hidden(r.snapshot) : null; }
  /* the live channel's per-message check (restricted projects): the space's snapshot, parsed again only after data.json
     changed (size, mtime, inode), for at most 8 spaces */
  const liveSnaps = new Map(); // ns -> {key, snap}
  async function liveSnap(ns) {
    let st; try { st = await fsp.stat(store.dataFile(ns)); } catch { liveSnaps.delete(ns); return null; }
    const key = st.size + ":" + st.mtimeMs + ":" + st.ino; const hit = liveSnaps.get(ns);
    if (hit && hit.key === key) return hit.snap;
    const r = await store.read(ns).catch(() => null); const snap = r && r.snapshot && r.snapshot.format === "trellis-sync" ? r.snapshot : null;
    liveSnaps.delete(ns); liveSnaps.set(ns, { key, snap }); while (liveSnaps.size > 8) liveSnaps.delete(liveSnaps.keys().next().value);
    return snap;
  }
  /** Some member of sp may have a view (a restricted project or a "none" role): the cheap test before any per-record work. */
  const anyView = sp => !!sp && !sp.e2e && ((sp.restricted && Object.values(sp.restricted).some(Boolean)) || Object.values(sp.projectRoles || {}).some(m => m && Object.values(m).includes(SH.NONE)));
  /** Does snap hold record coll/id? A record it does not hold yet (a new page someone types into before it is synced) has no
      known project, so live messages naming it go to no member with a view until it lands (security review e-sec ESEC-02). */
  const holds = (snap, k) => { const i = k.indexOf("/"); const m = snap[k.slice(0, i)]; return !!m && typeof m === "object" && Object.prototype.hasOwnProperty.call(m, k.slice(i + 1)); };
  /** The members of space ns who may not see record rec ({coll, id}): a live message naming it is not sent to them. */
  async function blindTo(ns, rec) {
    const out = new Set(); const sp = await load(ns); if (!rec || !anyView(sp)) return out;
    const snap = await liveSnap(ns); const k = rec.coll + "/" + rec.id; const known = !!snap && holds(snap, k);
    for (const mid of Object.keys(sp.members)) { if (sp.members[mid].removedAt) continue; const v = SH.viewOf(sp, mid); if (v && (!known || SH.hiddenKeys(snap, v).has(k))) out.add(mid); }
    return out;
  }
  /** What member mid of space ns may not see now, for a live stream's first presence list: {has("coll/id")} (hidden keys and
      records the space does not hold yet), or null. */
  async function hiddenOf(ns, mid) {
    const sp = await load(ns); if (!anyView(sp)) return null; const v = SH.viewOf(sp, mid); if (!v) return null;
    const snap = await liveSnap(ns); const hid = snap ? SH.hiddenKeys(snap, v) : null;
    return { has: k => !hid || hid.has(k) || !holds(snap, k) };
  }
  /** May the member with view v name record rec ({coll, id}) in live editing messages? Not when it is hidden from it (also
      through a parent: a subtask of a hidden task, a child page of a hidden page; ESEC-03). */
  async function liveVisible(ns, v, rec) { if (!v) return true; const snap = await liveSnap(ns); return !snap || !SH.hiddenKeys(snap, v).has(rec.coll + "/" + rec.id); }
  /** May member mid of sp see record coll/id (restricted projects)? */
  async function canSee(ns, sp, mid, coll, id) {
    const v = SH.viewOf(sp, mid); if (!v) return true;
    const r = await store.read(ns).catch(() => null); if (!r || !r.snapshot || r.snapshot.format !== "trellis-sync") return true;
    return !SH.hiddenKeys(r.snapshot, v).has(coll + "/" + id);
  }
  /** The request-context face of a member's view (src/space-share.js viewOf): {sig, hidden(snap) → Set of "coll/id",
      filter(snap) → a copy without them, recHidden(coll, id, rec, hid)}. */
  const viewApi = v => ({ sig: v.sig, hidden: snap => SH.hiddenKeys(snap, v), filter: snap => SH.filterSnapshot(snap, v), recHidden: (coll, id, rec, hid) => SH.recHidden(coll, id, rec, v, hid) });
  /** May this member push (delta entries, records, settings, sealed batches)? Raises the rank the guard checks. */
  function canWrite(auth) {
    const ok = auth.rank >= A.RANK.editor;
    if (ok) auth.need = Math.max(auth.need, A.RANK.editor);
    // round 10: a viewer or commenter with an editor grant (project role, page share) pushes; the scope rules check
    // every record (src/space-content.js), and the guard keeps it a member
    else if (auth.grants && auth.grants.edit && auth.rank >= A.RANK.viewer) { auth.need = Math.max(auth.need, A.RANK.viewer); return true; }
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
    // a guest sees the space's name and its own entry, never the member list (round 10, src/space-share.js)
    if (r.m.role === "guest") return { id: sp.id, name: sp.name, e2e: false, myId: auth.memberId, myRole: "guest", status: "active", members: [{ id: auth.memberId, name: r.m.name, role: "guest" }], former: [], myGuestProjects: Object.keys(SH.grantsOf(sp, auth.memberId).guestProjects).length }; // G11: how many projects are shared with it
    // nodes: each member's HLC node ids in the space, so devices can map a clock's node to who wrote it ("edited by")
    const list = Object.entries(sp.members).filter(([, m]) => !m.removedAt).map(([id, m]) => ({ id, name: m.name, role: m.role, addedAt: m.addedAt, nodes: (m.nodes || []).slice(0, MAX_NODES) }));
    // former: removed members' names (kept in space.json with removedAt), so their items and audit entries show a name
    const former = Object.entries(sp.members).filter(([, m]) => m.removedAt).slice(-200).map(([id, m]) => ({ id, name: m.name, removedAt: m.removedAt }));
    const out = { id: sp.id, name: sp.name, e2e: !!sp.e2e, createdAt: sp.createdAt, keyEpoch: sp.keyEpoch || 0, myId: auth.memberId, myRole: r.m.role, status: "active", settingsAllow: sp.settingsAllow, members: list, former };
    if (A.rankOf(r.m.role) >= A.RANK.admin) out.pending = Object.entries(sp.pending).map(([id, p]) => ({ id, name: p.name, role: p.role, requestedAt: p.requestedAt }));
    // round 10: my project roles and page shares; admins see everyone's
    if (!sp.e2e) { const g = SH.grantsOf(sp, auth.memberId); out.myProjects = Object.fromEntries(Object.entries(g.projects).filter(([, v]) => v > 0).map(([k, v]) => [k, A.ROLES[v - 1]])); out.mySharedCount = Object.keys(g.pages).length; if (A.rankOf(r.m.role) >= A.RANK.admin) { out.projectRoles = sp.projectRoles || {}; out.shares = sp.shares || {}; out.restricted = sp.restricted || {}; } }
    return E2E.viewKeys(sp, out, A.rankOf(r.m.role) >= A.RANK.admin); // step S8: members' public keys (kid, signPub, dhPub)
  }

  async function create(req, res, auth, readJson, send) {
    if (config.spaceCreators && config.spaceCreators.length && !config.spaceCreators.includes(auth.ns)) throw new HttpError(403, "this server token may not create shared spaces (TRELLIS_SYNC_SPACE_CREATORS)", { code: "not_a_creator" });
    const body = await readJson(req, 16 * 1024);
    const name = cleanName(body.name, 100); if (!name) throw new HttpError(400, "send a `name` for the space");
    const node = checkNodeId(body.node);
    const memberName = cleanName(body.memberName, 80) || "Owner";
    const keys = checkKeys(body);
    if (body.e2e !== undefined && typeof body.e2e !== "boolean") throw new HttpError(400, "`e2e` must be true or false");
    const ek = E2E.memberKeys({ e2e: body.e2e === true }, keys); // step S8: the owner's kid
    return indexLock(async () => {
      const idx = await readIndex();
      const mine = Object.values(idx.spaces).filter(s => s && s.creator === auth.ns).length;
      const max = (await limitsOf(auth.ns)).spacesMax;
      if (mine >= max) throw new HttpError(409, `this server token already created the most spaces it may (${max})`, { code: "spaces_max" });
      let id, ns;
      for (;;) { id = crypto.randomBytes(16).toString("base64url"); ns = spaceNs(id); if (!nsSet.has(ns) && !own(idx.spaces, id) && !(await load(ns))) break; }
      const memberId = newMemberId(), t = now();
      const { token, tokenId } = await issueToken(ns, id, memberId, memberName);
      const sp = { v: 1, id, name, createdAt: t, e2e: body.e2e === true, ownerId: memberId, keyEpoch: body.e2e === true ? 1 : 0, settingsAllow: SETTINGS_DEFAULT.slice(),
        members: { [memberId]: Object.assign({ name: memberName, role: "owner", nodes: [node] }, keys, ek, { addedBy: null, addedAt: t, tokenId }) }, pending: {}, invites: {}, audit: [] };
      record(sp, ns, "create", { by: memberId, e2e: sp.e2e });
      try { await lock(ns, () => persist(ns, sp)); }
      catch (e) { await store.revokeSecret(ns, "member", tokenId).catch(() => {}); throw e; }
      idx.spaces[id] = { creator: auth.ns, createdAt: t, member: memberId };
      await atomicWrite(indexFile(), JSON.stringify(idx));
      return send(res, 201, { spaceId: id, memberId, token, role: "owner", name, e2e: sp.e2e });
    });
  }

  /* ---------- where a library stands in a space it created ---------- */
  /** Whether member-token entry e of space id was made by library lib (tags lib / viaDevice / viaRecovery, src/app.js). */
  const tiedTo = (e, id, lib) => !!e && e.kind === "member" && e.spaceId === id && e.ns === spaceNs(id) && (e.lib === lib || (typeof e.viaDevice === "string" && e.viaDevice.startsWith(lib + ":")) || e.viaRecovery === lib);
  const untied = e => !e.lib && !e.viaDevice && !e.viaRecovery;
  const activeIn = (sp, mid) => typeof mid === "string" && own(sp.members, mid) && !!sp.members[mid] && !sp.members[mid].removedAt && !sp.members[mid].revokedAt;
  const libOf = e => (e.lib || (typeof e.viaDevice === "string" ? e.viaDevice.split(":")[0] : "") || e.viaRecovery || null);
  /** The library that owns space sp now: the one its owner's member token is tied to; with no tie at all (self-hosted,
      spaces from before the ties) the creator while the owner is still the member that created it. → ns | null */
  async function ownerLib(sp, entry, secrets) {
    if (!sp || !activeIn(sp, sp.ownerId)) return null;
    const toks = Object.values(secrets || await store.loadSecrets()).filter(e => e && e.kind === "member" && e.spaceId === sp.id && e.ns === spaceNs(sp.id) && e.memberId === sp.ownerId);
    const tied = toks.find(e => !untied(e)); if (tied) return libOf(tied);
    return entry && typeof entry.creator === "string" && (!entry.member || entry.member === sp.ownerId) ? entry.creator : null;
  }
  /** "owner" | "member" | "gone": where library lib stands in space sp (index entry `entry`). */
  async function standing(sp, entry, lib, secrets) {
    if ((await ownerLib(sp, entry, secrets)) === lib) return "owner";
    const all = Object.values(secrets);
    if (all.some(e => tiedTo(e, sp.id, lib) && activeIn(sp, e.memberId))) return "member";
    // the member that created the space, its tokens tied to no library: still the creator's while it is active
    const first = entry && entry.creator === lib && typeof entry.member === "string" ? entry.member : null;
    const firstToks = first ? all.filter(e => e && e.kind === "member" && e.spaceId === sp.id && e.ns === spaceNs(sp.id) && e.memberId === first) : [];
    return first && activeIn(sp, first) && firstToks.length && firstToks.every(untied) ? "member" : "gone";
  }
  /** The library whose plan limits space namespace ns (the owner's, src/accounts.js), or null for any other namespace. */
  async function ownerLibOf(ns) {
    const sp = await load(ns); if (!sp || !ID_RE.test(sp.id) || spaceNs(sp.id) !== ns) return null;
    const idx = await readIndex();
    return ownerLib(sp, own(idx.spaces, sp.id) ? idx.spaces[sp.id] : null, null);
  }

  /** GET /v1/spaces: the spaces this library created and still owns or is an active member of. */
  async function list(res, auth, send) {
    const idx = await readIndex(); const out = []; let secrets = null;
    for (const [id, s] of Object.entries(idx.spaces)) {
      if (!s || s.creator !== auth.ns || !ID_RE.test(id)) continue;
      const sp = await load(spaceNs(id)); if (!sp) continue;
      if ((await standing(sp, s, auth.ns, secrets || (secrets = await store.loadSecrets()))) === "gone") continue;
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
      await store.withLock(lockKey("ns", ns), async () => { await fsp.rm(store.nsDir(ns), { recursive: true, force: true }); require("./ha-feed").noteDelete(store.nsDir(ns)); });
      cache.delete(ns); wsOf.delete(ns);
      if (quota) quota.reset(ns);
      if (service && service.deltaLog && service.deltaLog.forget) service.deltaLog.forget(ns);
      if (live) live.closeSpace(ns, "deleted"); // step S6: every live stream of the space gets `bye` and ends here
    });
    await indexLock(async () => { const idx = await readIndex(); if (own(idx.spaces, id)) { delete idx.spaces[id]; await atomicWrite(indexFile(), JSON.stringify(idx)); } });
    return send(res, 200, { ok: true, deleted: id });
  }

  /* ---------- S2: membership ---------- */
  /** The roles a member of `role` may hand out (invites, role changes, approvals): admins never grant admin. */
  const grantable = role => (role === "owner" ? ["admin", "editor", "commenter", "viewer", "guest"] : role === "admin" ? ["editor", "commenter", "viewer", "guest"] : []);
  /** Who `actor` (a role) may manage: the owner everyone but itself, admins editors / commenters / viewers / pending. */
  const canManage = (actor, target) => (actor === "owner" ? target !== "owner" : actor === "admin" ? A.rankOf(target) < A.RANK.admin : false);
  const inviteState = (inv, t) => (inv.revokedAt ? "revoked" : inv.expiresAt <= t ? "expired" : inv.uses >= inv.maxUses ? "used" : "active");
  /** An invite that is used up, revoked or expired keeps no key wrap (run wherever invites change). */
  const dropDeadWraps = (sp, t) => { for (const x of Object.values(sp.invites)) if (x.keyWrap && inviteState(x, t) !== "active") delete x.keyWrap; };
  const inviteView = (inv, t) => ({ id: inv.id, role: inv.role, mode: inv.mode, expiresAt: iso(inv.expiresAt), maxUses: inv.maxUses, uses: inv.uses, createdBy: inv.createdBy, createdAt: iso(inv.createdAt), revokedAt: inv.revokedAt ? iso(inv.revokedAt) : null, state: inviteState(inv, t) });
  const INVITES_MAX = 100, REMOVED_MAX = 500, RETIRED_MAX = 5000;
  /** Removed members are kept (their nodes stay reserved) up to REMOVED_MAX; the oldest then leave only their nodes behind. */
  function retire(sp, nodes) {
    sp.retiredNodes = (sp.retiredNodes || []).concat(nodes || []);
    if (sp.retiredNodes.length > RETIRED_MAX) sp.retiredNodes.splice(0, sp.retiredNodes.length - RETIRED_MAX);
    const removed = Object.entries(sp.members).filter(([, m]) => m.removedAt).sort((a, b) => a[1].removedAt - b[1].removedAt);
    while (removed.length > REMOVED_MAX) { const [id, m] = removed.shift(); sp.retiredNodes.push(...(m.nodes || [])); delete sp.members[id]; }
  }

  /** PATCH /v1/spaces/:id (admin+): {name?, settingsAllow?}. settingsAllow (enforced from step S4) never takes
      syncedPlugins or workspaces, so an editor can never push plug-ins or workspace definitions to the others. */
  async function patch(req, res, auth, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    let SYNC = []; try { SYNC = require("../vendor/sync-merge.js").SYNC_KEYS || []; } catch { SYNC = SETTINGS_DEFAULT; }
    const allowed = SYNC.filter(k => k !== "syncedPlugins" && k !== "workspaces");
    const out = await update(auth.ns, async sp => {
      if (body.name !== undefined) { const n = cleanName(body.name, 100); if (!n) throw new HttpError(400, "`name` must not be empty"); sp.name = n; }
      if (body.settingsAllow !== undefined) {
        if (!Array.isArray(body.settingsAllow) || body.settingsAllow.some(k => typeof k !== "string" || !allowed.includes(k))) throw new HttpError(400, "`settingsAllow` lists synced settings keys (never syncedPlugins or workspaces)");
        sp.settingsAllow = [...new Set(body.settingsAllow)];
      }
      record(sp, auth.ns, "patch", { by: auth.memberId, name: body.name !== undefined || undefined, settingsAllow: body.settingsAllow !== undefined ? sp.settingsAllow.length : undefined });
      return { name: sp.name, settingsAllow: sp.settingsAllow };
    });
    return send(res, 200, out);
  }

  /** POST /v1/spaces/:id/invites (admin+): {role, mode: "approve" | "link", expiresIn (seconds), maxUses, keyWrap?} →
      {inviteId, secret, expiresAt}. The secret (128 bits) is shown once; the space keeps its sha256 only. */
  async function createInvite(req, res, auth, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    const role = body.role === undefined ? "editor" : body.role;
    if (!A.ROLES.includes(role) || role === "owner") throw new HttpError(400, "`role` must be admin, editor, commenter, viewer or guest");
    if (!grantable(auth.role).includes(role)) throw forbidden(`a ${auth.role} cannot invite ${role}s`, "role_not_grantable");
    if (role === "guest" && (await load(auth.ns) || {}).e2e) throw new HttpError(409, "an end-to-end encrypted space has no guests: the server cannot show them single pages", { code: "encrypted", encrypted: true });
    const mode = body.mode === undefined ? "approve" : body.mode;
    if (mode !== "approve" && mode !== "link") throw new HttpError(400, "`mode` must be approve or link");
    const maxTtl = config.inviteMaxTtl || 7 * 86400, ttl = body.expiresIn === undefined ? Math.min(config.inviteDefaultTtl || 48 * 3600, maxTtl) : Number(body.expiresIn);
    if (!Number.isInteger(ttl) || ttl < 60 || ttl > maxTtl) throw new HttpError(400, `\`expiresIn\` must be 60-${maxTtl} seconds`);
    const maxUses = body.maxUses === undefined ? 1 : Number(body.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) throw new HttpError(400, "`maxUses` must be 1-100");
    if (body.keyWrap !== undefined && (typeof body.keyWrap !== "string" || !/^[A-Za-z0-9._-]{16,2048}$/.test(body.keyWrap))) throw new HttpError(400, "`keyWrap` must be a wrapped key (base64url)");
    // round 10: an invite that also shares one page with whoever joins with it ({page, level}; plain spaces only)
    const shareOf = body.share === undefined ? null : body.share;
    // G11: or one project ({project, level: view | comment | intake}); a project share goes to guests only
    const projShare = shareOf && typeof shareOf === "object" && shareOf.project !== undefined;
    if (projShare) {
      if (!RID_RE.test(shareOf.project) || shareOf.page !== undefined || !["view", "comment", "intake"].includes(shareOf.level)) throw new HttpError(400, "`share` is {project, level: view | comment | intake}");
      if (role !== "guest") throw new HttpError(400, "a project share goes with a guest invite (members get project roles)", { code: "not_a_guest" });
    } else if (shareOf !== null && (!shareOf || typeof shareOf !== "object" || !RID_RE.test(shareOf.page) || !["view", "comment", "edit"].includes(shareOf.level))) throw new HttpError(400, "`share` is {page, level: view | comment | edit}");
    if (shareOf && (await load(auth.ns) || {}).e2e) throw new HttpError(409, "an end-to-end encrypted space has no server-side page shares", { code: "encrypted", encrypted: true });
    // the shared project or page must exist in the space (as POST …/shares and …/project-shares check)
    if (shareOf) { const snap = service ? (await service.getPlain(auth.ns)).snapshot || {} : {}; if (projShare ? !SH.projectOf(snap, shareOf.project) : !SH.pageOf(snap, shareOf.page)) throw new HttpError(404, projShare ? "project not found" : "page not found"); }
    const secret = crypto.randomBytes(16).toString("base64url"), id = "i" + crypto.randomBytes(6).toString("hex"), t = now();
    const inv = Object.assign({ id, role, mode, expiresAt: t + ttl * 1000, maxUses, uses: 0, createdBy: auth.memberId, createdAt: t }, body.keyWrap ? { keyWrap: body.keyWrap } : {}, shareOf ? { share: projShare ? { project: shareOf.project, level: shareOf.level } : { page: shareOf.page, level: shareOf.level } } : {});
    await update(auth.ns, async sp => {
      dropDeadWraps(sp, t);
      if (Object.keys(sp.invites).length >= INVITES_MAX) for (const [h, x] of Object.entries(sp.invites)) if (inviteState(x, t) !== "active") delete sp.invites[h];
      if (Object.keys(sp.invites).length >= INVITES_MAX) throw new HttpError(409, `the space has the most open invites it keeps (${INVITES_MAX}); revoke some`, { code: "invites_max" });
      sp.invites[sha256(secret)] = inv;
      record(sp, auth.ns, "invite.create", { by: auth.memberId, invite: id, role, mode, maxUses, expiresAt: iso(inv.expiresAt) });
    });
    return send(res, 201, { inviteId: id, secret, role, mode, maxUses, expiresAt: iso(inv.expiresAt) });
  }
  async function revokeInvite(res, auth, iid, send) {
    await update(auth.ns, async sp => {
      const e = Object.values(sp.invites).find(x => x.id === iid);
      if (!e) throw new HttpError(404, "invite not found");
      if (!e.revokedAt) { e.revokedAt = now(); record(sp, auth.ns, "invite.revoke", { by: auth.memberId, invite: iid }); }
      dropDeadWraps(sp, now());
    });
    return send(res, 200, { ok: true });
  }

  /* POST /v1/join: public (the invite secret is the credential). Failed joins count per client IP and per space
     (TRELLIS_SYNC_JOIN_FAILURE_MAX / _SPACE_MAX per TRELLIS_SYNC_RATE_WINDOW_MS) and toward the server's failed-auth
     limit; past either every join from there is 429, the right secret too. The secret is looked up by its sha256 (no
     comparison of the secret itself). {preview: true} checks the invite and names the space without using it. */
  const joinIp = createLimiter(config.rateWindowMs || 60000, config.joinFailMax == null ? 10 : config.joinFailMax, now);
  const joinSpace = createLimiter(config.rateWindowMs || 60000, config.joinFailSpaceMax == null ? 50 : config.joinFailSpaceMax, now);
  const SECRET_RE = /^[A-Za-z0-9_-]{22}$/;
  async function join(req, res, { ip, throttled, authFailed, readJson, send }) {
    if (req.method !== "POST") return send(res, 405, { error: "POST only" }, { Allow: "POST" });
    if (throttled() || joinIp.over(ip)) { req.resume(); return send(res, 429, { error: "too many failed joins; try again later" }, { "Retry-After": String(Math.ceil((config.rateWindowMs || 60000) / 1000)) }); }
    const body = await readJson(req, 16 * 1024);
    const sid = typeof body.spaceId === "string" && ID_RE.test(body.spaceId) ? body.spaceId : null;
    if (sid && joinSpace.over(sid)) return send(res, 429, { error: "too many failed joins for this space; try again later" }, { "Retry-After": String(Math.ceil((config.rateWindowMs || 60000) / 1000)) });
    const fail = (status = 404, msg = "this invite is not valid", code = "invite_invalid") => { joinIp.hit(ip); if (sid) joinSpace.hit(sid); authFailed(); try { audit("space.join.fail", { ns: sid ? spaceNs(sid) : undefined, space: sid || undefined, code }); } catch (e) { /* never fail */ } return send(res, status, { error: msg, code }); };
    if (!sid || typeof body.secret !== "string" || !SECRET_RE.test(body.secret)) return fail();
    const ns = spaceNs(sid); if (nsSet.has(ns)) return fail();
    const sp = await load(ns); if (!sp) return fail();
    const h = sha256(body.secret);
    const check = s => {
      const inv = own(s.invites, h) ? s.invites[h] : null;
      if (!inv) return { status: 404 };
      const st = inviteState(inv, now());
      if (st === "revoked") return { status: 410, msg: "this invite was revoked", code: "invite_revoked" };
      if (st === "expired") return { status: 410, msg: "this invite has expired", code: "invite_expired" };
      if (st === "used") return { status: 410, msg: "this invite has been used as often as it may", code: "invite_used" };
      return { inv };
    };
    const c = check(sp);
    if (!c.inv) return fail(c.status, c.msg, c.code);
    // step S8: the preview of a link invite of an e2e space names the key wrap (its epoch, role and tag) and never hands it
    // out: that is all a join proof is made of (the link's k_inv signs them). The wrap itself goes only to a join, which
    // uses the invite once and leaves a member record; a preview that gave it away let a link's holder take the space key
    // unseen, as often as they liked, and keep it after the link ran out.
    if (body.preview === true) {
      const w = sp.e2e && c.inv.mode === "link" && /^i2\.(\d{1,9})\.(admin|editor|commenter|viewer)\./.exec(String(c.inv.keyWrap || ""));
      return send(res, 200, Object.assign({ spaceId: sid, name: sp.name, role: c.inv.role, mode: c.inv.mode, expiresAt: iso(c.inv.expiresAt), e2e: !!sp.e2e }, w ? { wrap: { epoch: Number(w[1]), role: w[2], tag: crypto.createHash("sha256").update(c.inv.keyWrap).digest().subarray(0, 16).toString("base64url") } } : {}));
    }
    const name = cleanName(body.name, 80) || "Member";
    const keys = checkKeys(body); checkNodeId(body.node);
    if (body.proof !== undefined && (typeof body.proof !== "string" || !/^(p1\.\d{1,9}|p[23]\.\d{1,9}\.[A-Za-z0-9_-]{22})\.[A-Za-z0-9_-]{43}$/.test(body.proof))) throw new HttpError(400, "`proof` must be a join proof (p3.<epoch>.<invite tag>.<mac>)");
    if (sp.e2e && body.proof) keys.joinProof = body.proof; // step S8: kept for the admins' devices (src/space-e2e.js viewKeys)
    let used = null;
    try {
      const r = await addMember(sid, Object.assign({ name, role: c.inv.role, node: body.node, addedBy: c.inv.createdBy, status: c.inv.mode === "link" ? "active" : "pending", inviteId: c.inv.id, event: "join" }, keys, {
        check: s => { const cc = check(s); if (!cc.inv) throw Object.assign(new HttpError(cc.status, cc.msg || "this invite is not valid", { code: cc.code || "invite_invalid" }), { joinFail: true }); cc.inv.uses++; used = Object.assign({}, cc.inv); dropDeadWraps(s, now()); },
      }));
      // round 10: the invite's page share goes to the new member (an admin's or the owner's invite, made under its rules)
      if (used && used.share && used.share.project && !sp.e2e) await update(ns, async s2 => { if (!s2.e2e && lookup(s2, r.memberId) && SH.applyInviteShare(s2, r.memberId, used.share)) record(s2, ns, "project.share", { by: used.createdBy, member: r.memberId, project: used.share.project, level: used.share.level, invite: used.id }); }); // G11
      else if (used && used.share && !sp.e2e) await update(ns, async s2 => { if (!s2.e2e && lookup(s2, r.memberId) && SH.applyInvitePageShare(s2, r.memberId, used.share)) record(s2, ns, "page.share", { by: used.createdBy, member: r.memberId, page: used.share.page, level: used.share.level, invite: used.id }); });
      if (live) live.memberEvent(sid ? spaceNs(sid) : null, r.memberId, r.status === "active" ? "join" : "request"); // members read the roster again at once (names of new members)
      return send(res, 201, Object.assign({ spaceId: sid, name: sp.name, memberId: r.memberId, token: r.token, role: r.role, status: r.status }, r.status === "active" && used && used.keyWrap ? { keyWrap: used.keyWrap } : {}));
    } catch (e) { if (e.joinFail) return fail(e.status, e.message, e.extra && e.extra.code); throw e; }
  }

  /** POST /v1/spaces/:id/members/:mid (admin+): {approve: true} (a pending member becomes active with its invite's role)
      or {role} (an active member's new role). Admins manage editors, commenters, viewers and pending members only, and
      never grant admin; the owner's role changes only by transfer; nobody changes their own role. */
  async function memberPost(req, res, auth, mid, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    if (!MID_RE.test(mid)) throw new HttpError(404, "member not found");
    const out = await update(auth.ns, async sp => {
      E2E.refusePlain(sp, body.approve === true ? "letting a member in" : "a role change");
      const actor = lookup(sp, auth.memberId); if (!actor || actor.status !== "active") throw forbidden("you are no longer a member of this space", "member_removed");
      const role = actor.m.role;
      if (body.approve === true) {
        if (!own(sp.pending, mid)) throw new HttpError(404, "no pending member with that id");
        const p = sp.pending[mid];
        if (!grantable(role).includes(p.role)) throw forbidden(`a ${role} cannot approve a ${p.role}`, "role_not_grantable");
        delete sp.pending[mid];
        const { inviteId, requestedAt, ...m } = p;
        sp.members[mid] = Object.assign(m, { addedBy: auth.memberId, addedAt: now(), inviteId, requestedAt });
        record(sp, auth.ns, "member.approve", { by: auth.memberId, member: mid, role: p.role });
        return { memberId: mid, role: p.role, status: "active", event: "approved" };
      }
      if (body.role === undefined) throw new HttpError(400, "send {role} or {approve: true}");
      const r = lookup(sp, mid); if (!r || r.status !== "active") throw new HttpError(404, "member not found");
      if (mid === auth.memberId) throw forbidden("you cannot change your own role", "own_role");
      if (!A.ROLES.includes(body.role) || body.role === "owner") throw new HttpError(400, "`role` must be admin, editor, commenter, viewer or guest (ownership moves with POST …/transfer)");
      if (!canManage(role, r.m.role)) throw forbidden(`a ${role} cannot change the role of a ${r.m.role}`, "role_not_manageable");
      if (!grantable(role).includes(body.role)) throw forbidden(`a ${role} cannot grant ${body.role}`, "role_not_grantable");
      const from = r.m.role; r.m.role = body.role;
      if (body.role === "guest") SH.dropMember(sp, mid, ["projectRoles"]); else if (A.rankOf(body.role) >= A.RANK.admin) SH.dropMember(sp, mid); else SH.dropMember(sp, mid, ["projectShares"]); // round 10: guests hold page shares only; admins need none; G11: project shares are guests' only
      record(sp, auth.ns, "member.role", { by: auth.memberId, member: mid, from, role: body.role });
      return { memberId: mid, role: body.role, status: "active", event: "role" };
    });
    if (live) await live.memberEvent(auth.ns, mid, out.event); // members read the roster again (step S6); a changed role ends the member's streams
    delete out.event;
    return send(res, 200, out);
  }

  /**
   * DELETE /v1/spaces/:id/members/:mid: leave (yourself; not the owner) or remove (admins: editors, commenters, viewers,
   * pending; the owner: anyone else). Takes effect at once: space.json first (the gate and the namespace-lock guard refuse
   * the member's next and in-flight requests), then the member's token is revoked, then its nodes leave the delta log's
   * known nodes and their node keys go (under the namespace lock, after any delta request already holding it).
   */
  async function memberDelete(res, auth, mid, send) {
    if (!MID_RE.test(mid)) throw new HttpError(404, "member not found");
    const self = mid === auth.memberId;
    const gone = await update(auth.ns, async sp => {
      const actor = lookup(sp, auth.memberId); if (!actor) throw forbidden("you are no longer a member of this space", "member_removed");
      const r = lookup(sp, mid); if (!r) throw new HttpError(404, "member not found");
      if (!self && r.status === "active") E2E.refusePlain(sp, "removing a member (with a new space key)");
      if (self && r.status === "active" && r.m.role === "owner") throw new HttpError(409, "the owner cannot leave; transfer ownership first", { code: "owner_leaves" });
      if (!self) {
        if (actor.status !== "active" || !canManage(actor.m.role, roleOf(r))) throw forbidden(A.rankOf(actor.m.role) >= A.RANK.admin ? `a ${actor.m.role} cannot remove a ${roleOf(r)}` : "removing other members needs the admin role", A.rankOf(actor.m.role) >= A.RANK.admin ? "role_not_manageable" : "space_forbidden");
      }
      removeFrom(sp, r, mid, auth.memberId);
      record(sp, auth.ns, self ? "member.leave" : "member.remove", { by: auth.memberId, member: mid, role: roleOf(r) });
      return { m: Object.assign({}, r.m), status: r.status };
    });
    const dropped = await afterRemove(auth.ns, mid, gone.m, self ? "left" : "removed", true);
    return send(res, 200, { ok: true, removed: mid, nodesDropped: dropped });
  }

  /** Inside update(): take member r (mid) out of sp: a pending one leaves sp.pending, an active one is marked removed
      (removedAt/removedBy); either way a new space key is due (retire) and its page shares and project roles go (round 10). */
  function removeFrom(sp, r, mid, by) {
    if (r.status === "pending") { delete sp.pending[mid]; retire(sp, r.m.nodes); }
    else { r.m.removedAt = now(); r.m.removedBy = by; retire(sp, []); }
    SH.dropMember(sp, mid);
  }

  /** After the commit: revoke the member's token, (dropNodes) take its nodes out of the delta log's known nodes, and end
      its live streams with `bye` (step S6). → the count of nodes dropped. */
  async function afterRemove(ns, mid, m, reason, dropNodes) {
    await revokeMemberTokens(ns, m);
    const dropped = dropNodes && service && service.deltaLog && service.deltaLog.dropNodes ? await service.deltaLog.dropNodes(ns, m.nodes || []) : 0;
    if (live) live.closeMember(ns, mid, reason);
    return dropped;
  }

  /**
   * Remove from space spaceId every member (active or pending) whose member token was made by library libNs: tagged lib
   * by src/app.js on POST /v1/join with that library's token or device credential or a hosted account's session, or later
   * by POST /v1/spaces/:id/link (linkLibrary; or viaDevice / viaRecovery). Hosted
   * organisations call it when a member leaves or is removed (src/account-orgs.js). The owner stays. In a plain space this
   * is DELETE …/members/:mid done by the server (removedAt, page shares and project roles dropped, the token revoked, its
   * nodes leave the delta log, live streams end); in an end-to-end encrypted space the token is revoked and live streams
   * end, but the signed roster and a new space key stay the admins' devices' work (the server holds no key): the member is
   * marked revoked, the space shows it is due a new key (GET …: rekey) and an owner's or admin's device signs the removal
   * and the rotation the next time it reads the space (a live "member" event asks it at once). → [{memberId, e2e}].
   * secrets: optional, the store.loadSecrets() result, for a caller removing from several spaces (scanned here otherwise).
   */
  async function removeLibraryMembers(spaceId, libNs, by, secrets) {
    if (!ID_RE.test(String(spaceId)) || !/^[a-f0-9]{64}$/.test(String(libNs))) return [];
    const ns = spaceNs(spaceId); const pre = libNs + ":";
    const all = secrets || await store.loadSecrets();
    const mids = [...new Set(Object.values(all).filter(e => e && e.kind === "member" && e.ns === ns && e.spaceId === spaceId && (e.lib === libNs || (typeof e.viaDevice === "string" && e.viaDevice.startsWith(pre)) || e.viaRecovery === libNs)).map(e => e.memberId))];
    if (!mids.length || !(await load(ns))) return [];
    const gone = await update(ns, async sp => {
      const out = [];
      for (const mid of mids) {
        const r = lookup(sp, mid); if (!r || (r.status === "active" && r.m.role === "owner") || r.m.revokedAt) continue;
        // e2e: a pending member never held the key and is not in the roster, so it simply goes; an active one is marked
        // revoked and the space due a new key (rekeyFrom: the epoch it may still hold) until an admin's device signs the
        // removal and the rotation (src/space-e2e.js viewKeys "rekey", js/spaces/spaces-e2e.js maintain)
        const revoke = !!sp.e2e && r.status === "active";
        if (revoke) { r.m.revokedAt = now(); r.m.revokedBy = by; sp.rekeyFrom = Number(sp.keyEpoch) || 1; }
        else removeFrom(sp, r, mid, by);
        record(sp, ns, revoke ? "member.revoke" : "member.remove", { by, member: mid, role: roleOf(r) });
        out.push({ memberId: mid, m: Object.assign({}, r.m), e2e: !!sp.e2e, revoke });
      }
      return out;
    });
    for (const g of gone) {
      await afterRemove(ns, g.memberId, g.m, "removed", !g.revoke);
      if (g.revoke && live) live.memberEvent(ns, g.memberId, "revoked"); // admins' devices read the space again now
    }
    return gone.map(g => ({ memberId: g.memberId, e2e: g.e2e }));
  }

  /**
   * POST /v1/spaces/:id/link with a library's own token or device credential (e.g. a hosted account's device, after
   * someone who joined with only the invite link signs in): {memberToken} of a live member of that space (proof of
   * holding it). The member token is then tied to that library (tag lib) as if it had joined with it, so a hosted
   * organisation removes it with the person (removeLibraryMembers). Idempotent; a token already tied to another library
   * stays there (409 member_linked: nobody moves a membership out of an organisation's reach). Old tokens keep working.
   */
  async function linkLibrary(req, res, auth, sid, readJson, send) {
    const body = await readJson(req, 4096);
    const tok = typeof body.memberToken === "string" && /^tmem_[A-Za-z0-9_-]{40,60}$/.test(body.memberToken) ? body.memberToken : null;
    const e = tok && ID_RE.test(String(sid)) ? await store.lookupSecret(tok) : null;
    const a = e && e.spaceId === sid ? await authMember(e) : null;
    if (!a) throw new HttpError(404, "no member of this space has that token", { code: "member_unknown" });
    if (e.lib && e.lib !== auth.ns) throw new HttpError(409, "this membership is already tied to another library", { code: "member_linked" });
    // a member token tied to no device is tied to the device linking it, so removing that device revokes it too
    const tie = auth.via === "device" && auth.deviceId && !e.viaDevice && !e.viaRecovery ? { viaDevice: auth.ns + ":" + auth.deviceId } : {};
    if (!e.lib || tie.viaDevice) await store.updateSecret(a.ns, "member", e.id, Object.assign(e.lib ? {} : { lib: auth.ns }, tie));
    if (!e.lib) await update(a.ns, async sp => { record(sp, a.ns, "member.link", { by: a.memberId, member: a.memberId }); });
    return send(res, 200, { ok: true, spaceId: sid, memberId: a.memberId, linked: true });
  }

  /** POST /v1/spaces/:id/transfer (owner): {to: an active member, not a guest} becomes the owner, the owner becomes an admin. */
  async function transfer(req, res, auth, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    const to = body.to;
    if (typeof to !== "string" || !MID_RE.test(to) || to === auth.memberId) throw new HttpError(400, "send {to: the member id of another active member}");
    const out = await update(auth.ns, async sp => {
      E2E.refusePlain(sp, "transferring the space");
      const me = lookup(sp, auth.memberId); if (!me || me.m.role !== "owner") throw forbidden("only the owner can transfer the space");
      const r = lookup(sp, to); if (!r || r.status !== "active") throw new HttpError(404, "member not found");
      // A guest is an outsider with page shares only; it must become a member first, never jump straight to owner (S11-02).
      if (r.m.role === "guest") throw new HttpError(409, "a guest can't become the owner: give them a member role first", { code: "guest_owner" });
      const from = r.m.role; r.m.role = "owner"; me.m.role = "admin"; sp.ownerId = to;
      record(sp, auth.ns, "transfer", { by: auth.memberId, member: to, from });
      return { ownerId: to, myRole: "admin" };
    });
    if (live) await live.memberEvent(auth.ns, to, "transfer");
    return send(res, 200, out);
  }

  /* ---------- S4: comments (commenter and up) ---------- */
  const COMMENT_COLLS = ["tasks", "projects", "pages"];
  const CID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
  let CF = null; try { CF = require("../vendor/crdt-fields.js"); } catch (e) { CF = null; }
  /** Write field f of rec as a write of the member's node: when the record's clocks are current, f gets an HLC above every
      clock the record holds and its per-item entries (vendor/crdt-fields.js stamp, as the app's stamper does), so the
      server's change merges item by item with the members' concurrent ones; otherwise (no or stale clocks) a plain write. */
  function stampField(coll, rec, f, prev, next, node, t) {
    rec[f] = next;
    const up = Math.max(t, (Number(rec.updatedAt) || 0) + 1);
    const cur = rec._clk && typeof rec._clk === "object" && rec._clk["@"] === Number(rec.updatedAt);
    if (cur && CF && node && NODE_RE.test(node)) {
      const clk = Object.assign({}, rec._clk); let max = "";
      for (const k of Object.keys(clk)) if (k !== "@") for (const h of CF.clocksIn(clk[k])) if (h > max) max = h;
      let ms = t, ctr = 0; const mm = max ? parseInt(max.slice(0, 9), 36) : 0;
      if (max && mm >= ms) { ms = mm; ctr = parseInt(max.slice(9, 13), 36) + 1; }
      const hlc = pad36(ms, 9) + pad36(ctr, 4) + node;
      clk[f] = hlc;
      CF.stamp(coll, f, prev, rec, clk, hlc, { newId: () => "c" + crypto.randomBytes(8).toString("hex"), now: t });
      CF.fit(clk, coll);
      rec.updatedAt = up; clk["@"] = up; rec._clk = clk;
    } else rec.updatedAt = up;
  }
  /**
   * POST /v1/spaces/:id/comments (commenter+): {coll: "tasks" | "projects" | "pages", id, op: "add" | "edit" | "delete",
   * comment: {id?, text, parent?, bid?, start?, end?, quote?, resolved?}}. The server changes the record's `comments` (the
   * docs wave's per-item model on pages, the Plane wave's on tasks) with by = the member: add (a new id), edit and delete
   * only the member's own comments (admins and the owner may delete any). The only way a commenter writes: it never pushes.
   */
  async function comments(req, res, auth, readJson, send) {
    if (!service) throw new HttpError(404, "not found");
    const body = await readJson(req, 64 * 1024);
    const coll = body.coll, id = body.id, op = body.op, c = body.comment && typeof body.comment === "object" && !Array.isArray(body.comment) ? body.comment : {};
    if (!COMMENT_COLLS.includes(coll) || typeof id !== "string" || !id || id.length > 80) throw new HttpError(400, "send {coll: tasks | projects | pages, id, op, comment}");
    if (!["add", "edit", "delete"].includes(op)) throw new HttpError(400, "`op` must be add, edit or delete");
    const text = typeof c.text === "string" ? c.text.replace(/\r\n/g, "\n").trim().slice(0, 10000) : "";
    if ((op === "add" || (op === "edit" && c.text !== undefined)) && !text) throw new HttpError(400, "a comment needs `text`");
    const admin = A.rankOf(auth.role) >= A.RANK.admin; const node = (auth.member.nodes || [])[0];
    const spNow = await load(auth.ns); const ctx = requestContext.getStore(); if (ctx && ctx.content) ctx.content.trusted = true; // checked here (checkComment)
    const out = await service.mutate(auth.ns, (s, now) => {
      const t = now.getTime();
      const rec = s[coll] && own(s[coll], id) ? s[coll][id] : null;
      if (!rec || typeof rec !== "object" || rec.deletedAt) throw new HttpError(404, "not found");
      if (auth.view && auth.view.hidden(s).has(coll + "/" + id)) throw new HttpError(404, "not found"); // a restricted project's
      SH.checkComment(auth, cache.get(auth.ns) || spNow, coll, id, rec); // round 10: commenter on this record (project role, page share)
      const prev = Array.isArray(rec.comments) ? rec.comments.filter(x => x && typeof x === "object") : [];
      const list = prev.slice(); let item;
      if (op === "add") {
        const cid = c.id === undefined ? "c" + crypto.randomBytes(8).toString("hex") : c.id;
        if (typeof cid !== "string" || !CID_RE.test(cid)) throw new HttpError(400, "a comment id is 1-40 letters, digits, _ or -");
        if (list.some(x => x.id === cid)) throw new HttpError(409, "a comment with that id exists", { code: "comment_exists" });
        item = { id: cid, text, at: t, by: auth.memberId };
        if (c.parent !== undefined) { if (typeof c.parent !== "string" || !list.some(x => x.id === c.parent)) throw new HttpError(400, "`parent` must be a comment of this item"); item.parent = c.parent; }
        if (typeof c.bid === "string" && c.bid.length <= 80) { item.bid = c.bid; item.start = Math.max(0, c.start | 0); item.end = Math.max(0, c.end | 0); item.quote = typeof c.quote === "string" ? c.quote.slice(0, 500) : ""; }
        if (list.length >= 2000) throw new HttpError(409, "this item has as many comments as it may hold", { code: "comments_max" });
        list.push(item);
      } else {
        const i = list.findIndex(x => x.id === c.id); if (i < 0) throw new HttpError(404, "comment not found");
        const mine = list[i].by === auth.memberId;
        if (op === "edit") {
          if (!mine) throw forbidden("you can edit only your own comments", "own_comment");
          item = Object.assign({}, list[i], c.text !== undefined ? { text, editedAt: t } : {}, c.resolved !== undefined ? (c.resolved === true ? { resolved: true, resolvedAt: t } : { resolved: false, resolvedAt: undefined }) : {});
          if (item.resolvedAt === undefined) delete item.resolvedAt;
          list[i] = item;
        } else {
          if (!mine && !admin) throw forbidden("you can delete only your own comments", "own_comment");
          item = list[i]; list.splice(i, 1);
        }
      }
      stampField(coll, rec, "comments", prev, list, node, t);
      return { comment: item, count: list.length };
    });
    return send(res, op === "add" ? 201 : 200, Object.assign({ ok: true, op }, out));
  }

  const NO_STORE = { "Cache-Control": "no-store" };
  /** GET /v1/spaces/:id: the space as this member sees it. */
  const showSpace = ({ res, auth, sp, send }) => send(res, 200, view(sp, auth), NO_STORE);
  /** /v1/spaces/:id/invites: POST makes one; any other method the gates let through reads the list. */
  function invites({ req, res, M, auth, sp, readJson, send }) {
    if (M === "POST") return createInvite(req, res, auth, readJson, send);
    const t = now(); return send(res, 200, { invites: Object.values(sp.invites).map(i => inviteView(i, t)) }, NO_STORE);
  }
  /** GET /v1/spaces/:id/audit, with the names of everyone the log names: current, pending and removed members (round-3
   *  audit fix: removed members showed as ids). */
  function readAudit({ res, sp, send }) {
    const names = {}; for (const k of ["members", "pending"]) for (const [id, m] of Object.entries(sp[k] || {})) if (m && typeof m.name === "string") names[id] = m.name;
    return send(res, 200, { audit: sp.audit, names }, NO_STORE);
  }
  const libraryTable = createRouteTable(libraryRoutes({
    create: ({ req, res, auth, readJson, send }) => create(req, res, auth, readJson, send),
    list: ({ res, auth, send }) => list(res, auth, send),
    link: ({ req, res, auth, params, readJson, send }) => linkLibrary(req, res, auth, params.id, readJson, send),
    rejoin: ({ req, res, auth, params, readJson, send }) => CV.rejoinWithLibrary(req, res, auth, params.id, readJson, send), // WS4 G10
  }));
  const memberTable = createRouteTable(memberRoutes({
    showSpace, invites, readAudit,
    destroy: ({ res, auth, send }) => destroy(res, auth, send),
    patch: ({ req, res, auth, readJson, send }) => patch(req, res, auth, readJson, send),
    revokeInvite: ({ res, auth, params, send }) => revokeInvite(res, auth, params.iid, send),
    memberPost: ({ req, res, auth, params, readJson, send }) => memberPost(req, res, auth, params.mid, readJson, send),
    memberDelete: ({ res, auth, params, send }) => memberDelete(res, auth, params.mid, send),
    transfer: ({ req, res, auth, readJson, send }) => transfer(req, res, auth, readJson, send),
    comments: ({ req, res, auth, readJson, send }) => comments(req, res, auth, readJson, send), // (e2e: sealed, src/space-e2e.js)
  }));
  /** /v1/spaces… with a server token: create, list, and the two ways a library takes back a membership. */
  function libraryRoute(c) {
    const { seg, M } = c, hit = libraryTable.find(M, seg);
    if (hit) return hit.route.run(Object.assign(c, { params: hit.params }));
    if (seg.length === 1) throw new HttpError(405, "method not allowed");
    throw new HttpError(403, "use the member token you got for this space", { code: "member_token_needed" });
  }
  /** /v1/spaces/:id… with a member token: the files that own a part of it are asked first, then the rows here. */
  async function memberRoute(req, res, c) {
    const sp = await load(c.auth.ns); if (!sp) throw notFound();
    const sub = c.seg.slice(2), d = Object.assign({}, c, { sub, sp });
    // end-to-end encryption (step S8), converting to it (WS4), chat, notices and push, shared pages and project roles (round 10)
    for (const part of [E2E, CV, COL, SH]) { const answered = part.route(req, res, d); if (answered) return answered; }
    const hit = memberTable.find(c.M, ["space", ...sub]);
    if (!hit) throw new HttpError(404, "not found");
    return hit.route.run(Object.assign(d, { req, res, params: hit.params }));
  }
  /** /v1/spaces… (src/app.js). Server tokens: POST (create) and GET (list) on /v1/spaces. Member tokens: what the gate let
      through (src/space-authz.js); the finer rules (who may manage whom) are checked here. */
  async function route(req, res, { seg, M, auth, readJson, send, q }) {
    const c = { seg, M, auth, readJson, send, q };
    if (auth.kind === "full") return libraryRoute(Object.assign(c, { req, res }));
    if (auth.kind !== "member") throw new HttpError(403, "shared spaces need a server token or a member token");
    return memberRoute(req, res, c);
  }

  /** src/app.js hands in the live channel (src/live.js) when it is on. */
  const setLive = l => { live = l || null; };
  /** src/app.js hands in the Web Push sender (src/push-hooks.js: cleanSub, sendRaw, keys) for pushes to members. */
  const setPush = p => { pushSender = p || null; };
  /** src/accounts.js (hosted mode): async fn(creatorNs) → per-library {spacesMax, spaceMaxMembers} | null (a billing plan). */
  const setNsLimits = fn => { nsLimits = typeof fn === "function" ? fn : null; };

  /** Whether a shared space the server token `callerNs` created holds the live (not deleted) record `id` of coll (tasks |
      projects | pages) in its plain copy: that token's publish of it is refused (src/publish.js checkPersonal). Best-effort
      (red-team R10-02 / R10-03; app/CONTRACT.md "Publishing (S4)"): only the caller's own spaces are consulted (a
      member who joined with an invite has no link to a server token here), so the answer never depends on other people's
      spaces and costs at most REF_SPACES stat calls per request; each space's record ids are kept in memory and read
      again only after its data.json changed (size, mtime, inode); a space whose copy is larger than REF_BYTES is not
      read. The app enforces the rule (js/notes/docs-publish.js); the server cannot tell copied text apart anyway. */
  const REF_SPACES = 50, REF_BYTES = 32 * 1024 * 1024;
  const refIds = new Map(); // ns -> {key, ids: {tasks: Set, projects: Set, pages: Set}}
  const refStats = { parses: 0 };
  async function spaceIds(ns) {
    let st; try { st = await fsp.stat(store.dataFile(ns)); } catch { refIds.delete(ns); return null; }
    const key = st.size + ":" + st.mtimeMs + ":" + st.ino; const hit = refIds.get(ns);
    if (hit && hit.key === key) return hit.ids;
    if (st.size > REF_BYTES) { refIds.delete(ns); return null; }
    let snap = null; try { snap = (await store.read(ns)).snapshot; } catch { snap = null; }
    refStats.parses++;
    const ids = {}; for (const c of ["tasks", "projects", "pages"]) { const m = snap && snap[c]; ids[c] = new Set(m && typeof m === "object" ? Object.keys(m).filter(k => m[k] && typeof m[k] === "object" && !m[k].deletedAt) : []); }
    // round 10: each live record's project, for the live channel's per-record check (recordOf)
    ids.pj = new Map(); for (const c of ["tasks", "pages"]) { const m = snap && snap[c]; if (m && typeof m === "object") for (const k of Object.keys(m)) if (m[k] && typeof m[k] === "object" && typeof m[k].projectId === "string") ids.pj.set(c + "/" + k, m[k].projectId); }
    refIds.set(ns, { key, ids }); if (refIds.size > 2000) refIds.delete(refIds.keys().next().value);
    return ids;
  }
  /** {projectId} of a record of the space ns (from the cached index above), or null; what effRank needs. */
  async function recordOf(ns, coll, id) { const ids = await spaceIds(ns); const pj = ids && ids.pj && ids.pj.get(coll + "/" + id); return pj ? { projectId: pj } : null; }
  async function holdsRecord(coll, id, callerNs) {
    if (!["tasks", "projects", "pages"].includes(coll) || typeof id !== "string" || !id || typeof callerNs !== "string" || !callerNs) return false;
    const idx = await readIndex(); let n = 0;
    for (const [sid, s] of Object.entries(idx.spaces)) {
      if (!s || s.creator !== callerNs || !ID_RE.test(sid)) continue;
      if (++n > REF_SPACES) break;
      const ids = await spaceIds(spaceNs(sid)); if (ids && ids[coll].has(id)) return true;
    }
    return false;
  }
  /** src/app.js: what a member's PUT /v1/data ("data") or POST /v1/delta ("delta") may carry (step S8: v4 only in an e2e space). */
  async function checkSync(auth, kind, body) {
    const sp = await load(auth.ns); E2E.checkSync(auth, sp, kind, body);
    /* red team R16-07: the roster protocol a member's device speaks (have.rv, for the checkpoint gate). R17-01: taken only
       from a HAVE whose signature by the member's own key verifies (rv is signed in it), and only upward (a device never
       states a lower one, so a lower one is refused: one member can no longer re-block checkpoints at will). An older
       device's unsigned rv is not taken (it syncs as before; the gate's notice period covers it). */
    const h = sp && sp.e2e && kind === "delta" && body && body.have && typeof body.have === "object" ? body.have : null;
    const m = h && Number.isSafeInteger(h.rv) && h.rv > 0 && h.rv < 1000 && auth.memberId && own(sp.members, auth.memberId) ? sp.members[auth.memberId] : null;
    if (m && !m.removedAt && h.rv > (Number(m.rv) || 0) && PeerProto && typeof m.signPub === "string" && await PeerProto.verifyHave(h, m.signPub, crypto.webcrypto))
      await update(auth.ns, async s2 => { const x = s2.members[auth.memberId]; if (x && !x.removedAt && h.rv > (Number(x.rv) || 0)) x.rv = h.rv; return { ok: true }; });
  }
  /** The library (server token namespace) that created space ns, or null: the live channel's per-tenant stream share. */
  async function creatorOf(ns) {
    const sp = await load(ns); if (!sp || !ID_RE.test(sp.id)) return null;
    const idx = await readIndex(); const e = own(idx.spaces, sp.id) ? idx.spaces[sp.id] : null;
    return e && typeof e.creator === "string" ? e.creator : null;
  }
  /** Drop a space's cached metadata (its folder was removed by an account's deletion, src/account-gdpr.js). */
  const forget = ns => { cache.delete(ns); wsOf.delete(ns); refIds.delete(ns); };
  return { enabled: true, forget, creatorOf, ownerLibOf, blindTo, hiddenOf, setLive, setPush, setNsLimits, limitsOf, checkSync, holdsRecord, refStats, spaceNs, load, authMember, authorize, canWrite, checkNode, route, join, addMember, revokeMemberTokens, removeLibraryMembers, lookup };
}

module.exports = { createSpaces, libraryRoutes, memberRoutes, spaceNs, ID_RE, MID_RE, NODE_RE };
