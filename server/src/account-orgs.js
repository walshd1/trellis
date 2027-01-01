"use strict";
/**
 * Organisations of hosted accounts (src/accounts.js; docs/saas.md "Organisations"; server/README.md "Hosted accounts").
 * Node built-ins only. An organisation is a namespace of 64 random hex digits holding DATA_DIR/<ns>/org.json:
 *   {v: 1, id, name, plan: "free", createdAt, ownerId, members: {accountId: {role, email, ns, joinedAt}},
 *    invites: {inviteId: {email, role, expiresAt, createdBy, createdAt}}, spaces: {spaceId: {linkedBy, linkedAt}}}
 * written atomically under the lock "org:<ns>". It is never a library (not in nsSet): no sync route can name it. Its id
 * resolves through the secret index (kind "saas-org", secret "tor_" + id, so a cluster's proxies route it); invites are
 * signed single-use tokens (kind "org-invite", "toi_…", 7 days) bound to the invited address.
 *
 * Roles: owner (one; transfers ownership, changes roles, deletes the organisation), admin (invites and removes members),
 * member. Every route checks the caller's membership server-side and answers 404 to anyone else (an organisation's
 * existence is not revealed). Seats: members plus open invites, limited by limitsFor({kind: "org"}).seats (0 = no limit).
 * Shared spaces: an owner or admin links a space their own library created (src/spaces.js; the space itself keeps its
 * own members and invites); the organisation lists its linked spaces to its members. A member who leaves or is removed
 * (or whose account is purged) also leaves those spaces: every member token their library made there (POST /v1/join with
 * the library's token, tagged by src/app.js) goes through src/spaces.js removeLibraryMembers, audited org.space-member-remove.
 *
 * Cluster (src/accounts.js "Cluster"): an organisation lives on one node, its members' accounts may live on others.
 * ctx.editAccount reaches a member's account wherever it is; ctx.remote(id, op, args) asks the node of an
 * organisation that is not here (→ its answer, null when it says 404, undefined when the organisation is not elsewhere), and
 * peerOp(body) answers those questions here: summary (the account screen's list, ownership), drop (leave or a purge) and
 * export (a GDPR export), each only about the member the caller names.
 *
 * API: createOrgs(ctx) → {route, ownedBy(account), dropMember(orgId, account, {purge}), seats(org), sweep(t), load(id),
 * exportFor(account), setPlan(id, plan, meta), peerOp(body)}. ctx.beforeDelete(kind, {id, ns}) is awaited before an
 * organisation goes.
 */
const fsp = require("node:fs/promises");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");
const U = require("./account-util");
const HAF = require("./ha-feed");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const { createRouteTable } = require("./route-table");

const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const NS_RE = /^[a-f0-9]{64}$/;
const DAY = 24 * 3600 * 1000, INVITE_TTL = 7 * DAY, INVITES_MAX = 100, MEMBERS_MAX = 10000;
const ROLES = ["owner", "admin", "member"];
const rid = (n = 16) => crypto.randomBytes(n).toString("base64url");
const cleanName = v => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, "").trim().slice(0, 100) : "");
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/* Who may use a route of /account/api/orgs: a role in the organisation the path names (anyone else is told that it does
   not exist), or, on the routes that name none, any signed-in account. */
const ACCOUNT = "account";
const MEMBERS = ROLES;
const MANAGERS = ["owner", "admin"];
const OWNER = ["owner"];

/** The rows. Where the rule also depends on whom or what the request is about, the row lets members in and the handler
 *  named in the comment checks the rest. h: the handlers of createOrgs. */
const orgRoutes = h => [
  { on: "GET orgs", roles: ACCOUNT, run: h.listMine },
  { on: "POST orgs", roles: ACCOUNT, run: h.create },
  { on: "POST orgs/accept", roles: ACCOUNT, run: h.accept },
  { on: "GET orgs/:id", roles: MEMBERS, run: h.show },
  { on: "PATCH orgs/:id", roles: MANAGERS, run: h.rename },
  { on: "DELETE orgs/:id", roles: OWNER, run: h.deleteOrg },
  { on: "GET orgs/:id/invites", roles: MANAGERS, run: h.listInvites },
  { on: "POST orgs/:id/invites", roles: MEMBERS, run: h.invite }, // invite: MANAGERS, and only the owner invites admins
  { on: "DELETE orgs/:id/invites/:iid", roles: MANAGERS, run: h.revokeInvite },
  { on: "PATCH orgs/:id/members/:mid", params: { mid: ID_RE }, roles: MEMBERS, run: h.setRole }, // setRole: OWNER, once the member is found
  { on: "DELETE orgs/:id/members/:mid", params: { mid: ID_RE }, roles: MEMBERS, run: h.removeMember }, // checkRemoval: oneself, or by rank
  { on: "POST orgs/:id/transfer", roles: OWNER, run: h.transfer },
  { on: "GET orgs/:id/spaces", roles: MEMBERS, run: h.listSpaces },
  { on: "POST orgs/:id/spaces", roles: MANAGERS, run: h.linkSpace },
  { on: "DELETE orgs/:id/spaces/:sid", roles: MEMBERS, run: h.unlinkSpace }, // unlinkSpace: whoever linked it, or MANAGERS
];

function createOrgs({ store, config, clock = () => new Date(), audit = () => {}, logger = null, spaces = null, key, editAccount, limitsFor, sendMail, brand, linkBase, emit = () => {}, lim, refused = async () => false, beforeDelete = async () => {}, remote = async () => undefined }) {
  const now = () => clock().getTime();
  const iso = t => new Date(t == null ? now() : t).toISOString();
  const file = ns => path.join(store.nsDir(ns), "org.json");
  const inviteRate = lim(DAY, config.saasInviteMax == null ? 50 : config.saasInviteMax, "invite"); // invites per account per day (cluster-wide)

  async function nsOf(id) {
    if (!ID_RE.test(String(id || ""))) return null;
    const e = await store.lookupSecret("tor_" + id);
    return e && e.kind === "saas-org" && NS_RE.test(String(e.ns)) ? e.ns : null;
  }
  async function readOrg(ns) {
    let text; try { text = await fsp.readFile(file(ns), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
    let o = null; try { o = safeJsonParse(text); } catch (e) { o = null; }
    if (!o || o.v !== 1 || !ID_RE.test(String(o.id))) return null;
    for (const k of ["members", "invites", "spaces"]) if (!o[k] || typeof o[k] !== "object" || Array.isArray(o[k])) o[k] = {};
    return o;
  }
  /** The organisation id → {ns, org} | null. */
  async function load(id) { const ns = await nsOf(id); if (!ns) return null; const org = await readOrg(ns); return org && org.id === id ? { ns, org } : null; }
  /**
   * Organisation id held here → {hit}; else its own node's answer to op (remote(): null when it says 404, undefined when the
   * organisation is not elsewhere) → {r}. A failing local read counts as "not here"; a failing remote call rejects.
   */
  async function hereOrRemote(id, op, args) {
    const hit = await load(id).catch(() => null);
    return hit ? { hit } : { r: await remote(id, op, args) };
  }
  const edit = (ns, fn) => store.withLock(lockKey("org", ns), async () => {
    const o = await readOrg(ns); if (!o) throw new HttpError(404, "organisation not found");
    const r = await fn(o); await atomicWrite(file(ns), JSON.stringify(o)); return r === undefined ? o : r;
  });
  const limits = org => limitsFor({ kind: "org", id: org.id, plan: org.plan || "free" });
  const activeInvites = org => Object.values(org.invites).filter(i => i && i.expiresAt > now());
  /** Seats used (members and open invites) and the limit (0: none). */
  function seats(org) { return { used: Object.keys(org.members).length + activeInvites(org).length, members: Object.keys(org.members).length, limit: limits(org).seats || 0 }; }
  const notFound = () => new HttpError(404, "organisation not found");
  /** The caller's organisation and role → {ns, org, me}; 404 when it does not exist or the caller isn't a member. */
  async function mine(id, sess) {
    const hit = await load(id); if (!hit) throw notFound();
    const me = own(hit.org.members, sess.account.id) ? hit.org.members[sess.account.id] : null;
    if (!me) throw notFound();
    return Object.assign(hit, { me });
  }
  const need = (me, ...roles) => { if (!roles.includes(me.role)) throw new HttpError(403, "your role in this organisation can't do that", { code: "org_forbidden" }); };

  /* ---------- spaces linked to an organisation (src/spaces.js) ---------- */
  function spaceIndex() { try { const j = safeJsonParse(fs.readFileSync(path.join(config.dataDir, "_spaces.json"), "utf8")); return j && j.spaces && typeof j.spaces === "object" ? j.spaces : {}; } catch (e) { return {}; } }
  async function spaceView(id) {
    if (!spaces) return { id, name: null };
    const sp = await spaces.load(spaces.spaceNs(id)).catch(() => null);
    return sp ? { id, name: sp.name, e2e: !!sp.e2e, members: Object.values(sp.members || {}).filter(m => m && !m.removedAt).length } : { id, name: null, gone: true };
  }

  async function view(hit, sess) {
    const { org, me } = hit; const admin = me.role === "owner" || me.role === "admin";
    return { id: org.id, name: org.name, plan: org.plan || "free", createdAt: org.createdAt, myRole: me.role, ownerId: org.ownerId, seats: seats(org), limits: limits(org),
      members: Object.entries(org.members).map(([id, m]) => ({ id, email: m.email, role: m.role, joinedAt: m.joinedAt, you: id === sess.account.id })),
      invites: admin ? Object.entries(org.invites).filter(([, i]) => i.expiresAt > now()).map(([id, i]) => ({ id, email: i.email, role: i.role, expiresAt: iso(i.expiresAt), createdAt: i.createdAt })) : undefined,
      spaces: await Promise.all(Object.keys(org.spaces).map(spaceView)) };
  }

  async function create(sess, b, send, res) {
    const a = sess.account;
    if (a.deletion) throw new HttpError(409, "this account is being deleted", { code: "deleting" });
    const name = cleanName(b.name); if (!name) throw new HttpError(400, "send a `name` for the organisation", { code: "bad_name" });
    const max = limitsFor({ kind: "account", id: a.id, plan: a.plan || "free" }).orgsMax;
    if (max && Object.values(a.orgs).filter(r => r === "owner").length >= max) throw new HttpError(409, `you can own at most ${max} organisations`, { code: "orgs_max" });
    let ns; do { ns = crypto.randomBytes(32).toString("hex"); } while (fs.existsSync(path.join(config.dataDir, ns)));
    const id = rid(); const t = iso();
    // the plan's count and the claim in one locked edit of the account (the check above read the session's copy, which
    // requests in flight together share): concurrent creations cannot all pass it
    await editAccount(sess.ns, x => {
      if (max && Object.values(x.orgs).filter(r => r === "owner").length >= max) throw new HttpError(409, `you can own at most ${max} organisations`, { code: "orgs_max" });
      x.orgs[id] = "owner";
    });
    const org = { v: 1, id, name, plan: "free", createdAt: t, ownerId: a.id, members: { [a.id]: { role: "owner", email: a.email, ns: sess.ns, joinedAt: t } }, invites: {}, spaces: {} };
    try {
      await atomicWrite(file(ns), JSON.stringify(org));
      await store.createSecret(ns, "saas-org", { secret: "tor_" + id, extra: { orgId: id } });
    } catch (e) { await editAccount(sess.ns, x => { delete x.orgs[id]; }).catch(() => {}); throw e; }
    audit("org.create", { target: "org:" + id, by: "account:" + a.id });
    emit("org.created", { id, owner: a.id, plan: "free" });
    return send(res, 201, await view({ ns, org, me: org.members[a.id] }, sess));
  }

  /** Delete the organisation for good: its invites and index entry, every member's link to it, its folder. */
  async function destroy(ns, org, by) {
    await beforeDelete("org", { id: org.id, ns });
    await store.revokeWhere(e => e && e.ns === ns);
    for (const [aid, m] of Object.entries(org.members)) if (m && NS_RE.test(String(m.ns))) await editAccount(m.ns, x => { if (x.id === aid) delete x.orgs[org.id]; }).catch(() => {});
    await store.withLock(lockKey("org", ns), async () => { await fsp.rm(store.nsDir(ns), { recursive: true, force: true }); HAF.noteDelete(store.nsDir(ns)); });
    audit("org.delete", { target: "org:" + org.id, by });
    emit("org.deleted", { id: org.id });
  }

  async function invite(sess, hit, b, req, res, send) {
    const { ns, me } = hit;
    need(me, "owner", "admin");
    const email = U.parseEmail(b.email); if (!email) throw new HttpError(400, "enter a valid e-mail address", { code: "bad_email" });
    const role = b.role === undefined ? "member" : b.role;
    if (!["admin", "member"].includes(role)) throw new HttpError(400, "`role` must be admin or member", { code: "bad_role" });
    if (role === "admin" && me.role !== "owner") throw new HttpError(403, "only the owner invites admins", { code: "org_forbidden" });
    if (await inviteRate.exceeded("acct:" + sess.account.id)) throw new HttpError(429, "too many invites today; try again tomorrow", { code: "rate_limited" });
    if (await refused("invite", req, res, send, { email, ns: sess.ns, noPow: true })) return;
    const base = linkBase(req);
    const token = U.signToken(key, "toi_"); const inviteId = rid(12);
    const out = await edit(ns, o => {
      if (Object.values(o.members).some(m => m.email === email)) throw new HttpError(409, "that address is a member already", { code: "member_exists" });
      for (const [iid, i] of Object.entries(o.invites)) if (i.email === email || !(i.expiresAt > now())) delete o.invites[iid]; // a new invite replaces an older one to the same address
      if (activeInvites(o).length >= INVITES_MAX) throw new HttpError(409, `at most ${INVITES_MAX} open invites`, { code: "invites_max" });
      const s = seats(o); if (s.limit && s.used >= s.limit) throw new HttpError(409, `this organisation's plan has ${s.limit} seats, all taken`, { code: "seats_full" });
      o.invites[inviteId] = { email, role, expiresAt: now() + INVITE_TTL, createdBy: sess.account.id, createdAt: iso() };
      return { org: o };
    });
    await store.revokeWhere(e => e && e.ns === ns && e.kind === "org-invite" && !own(out.org.invites, e.inviteId));
    await store.createSecret(ns, "org-invite", { secret: token, extra: { orgId: out.org.id, inviteId, expiresAt: now() + INVITE_TTL } });
    sendMail(email, `${brand()}: you are invited to ${out.org.name}`, `${sess.account.email} invited you to the organisation "${out.org.name}" on ${brand()} as ${role === "admin" ? "an admin" : "a member"}.\n\nAccept (the link works once, for 7 days; sign in or create an account with this address first):\n\n${base}/#trellis-invite=${token}\n\nIf you don't want to join, ignore this message.\n`, "invite");
    audit("org.invite", { target: "org:" + out.org.id, invite: inviteId, role, by: "account:" + sess.account.id });
    emit("org.seats", { id: out.org.id, seats: seats(out.org) }); // an open invitation is a seat (billing follows)
    return send(res, 201, { ok: true, invite: { id: inviteId, email, role, expiresAt: iso(out.org.invites[inviteId].expiresAt) } });
  }

  async function accept(sess, b, res, send) {
    const a = sess.account; const token = String(b.token || "");
    if (a.deletion) throw new HttpError(409, "this account is being deleted", { code: "deleting" });
    const e = U.checkToken(key, token, "toi_") ? await store.lookupSecret(token) : null;
    if (!e || e.kind !== "org-invite" || !(e.expiresAt > now())) throw new HttpError(410, "this invite has expired or was used", { code: "invite_expired" });
    const org = await edit(e.ns, o => {
      const inv = own(o.invites, e.inviteId) ? o.invites[e.inviteId] : null;
      if (!inv || !(inv.expiresAt > now())) throw new HttpError(410, "this invite has expired or was used", { code: "invite_expired" });
      if (inv.email !== a.email) throw new HttpError(403, "this invite is for another e-mail address: sign in with that one", { code: "invite_other_address" });
      if (own(o.members, a.id)) { delete o.invites[e.inviteId]; return o; }
      if (Object.keys(o.members).length >= MEMBERS_MAX) throw new HttpError(409, "this organisation is full", { code: "seats_full" });
      delete o.invites[e.inviteId];
      const s = seats(o); if (s.limit && s.used + 1 > s.limit) throw new HttpError(409, "this organisation has no free seat", { code: "seats_full" });
      o.members[a.id] = { role: inv.role, email: a.email, ns: sess.ns, joinedAt: iso() };
      return o;
    });
    await store.revokeWhere(x => x && x.ns === e.ns && x.kind === "org-invite" && x.inviteId === e.inviteId);
    await editAccount(sess.ns, x => { x.orgs[org.id] = org.members[a.id].role; });
    audit("org.join", { target: "org:" + org.id, by: "account:" + a.id, role: org.members[a.id].role });
    emit("org.seats", { id: org.id, seats: seats(org) });
    return send(res, 200, { ok: true, org: { id: org.id, name: org.name, role: org.members[a.id].role } });
  }

  /** Remove account a from organisation id (leaving, removal, or the account's purge, which deletes an organisation it
   * still owns). */
  async function dropMember(id, a, { purge = false } = {}) {
    const hit = await load(id);
    if (!hit) { const r = await remote(id, "drop", { accountId: a.id, purge }); return !!(r && r.ok); }
    if (hit.org.ownerId === a.id) { if (purge) await destroy(hit.ns, hit.org, "server"); return purge; }
    const libNs = own(hit.org.members, a.id) ? hit.org.members[a.id].ns : null;
    const o = await edit(hit.ns, x => { delete x.members[a.id]; for (const [sid, s] of Object.entries(x.spaces)) if (s.linkedBy === a.id) delete x.spaces[sid]; return x; });
    await leaveSpaces(o, a.id, libNs);
    emit("org.seats", { id: o.id, seats: seats(o) });
    return true;
  }
  /**
   * Take a former member (account aid, library libNs) out of the shared spaces still linked to organisation o: every
   * member token their library made there goes (src/spaces.js removeLibraryMembers; plain spaces also mark the member
   * removed, end-to-end encrypted ones keep the signed roster for the admins' devices). Audited org.space-member-remove
   * per space with the count; a failure is logged and never stops the removal from the organisation itself.
   */
  async function leaveSpaces(o, aid, libNs) {
    if (!spaces || !spaces.removeLibraryMembers || !NS_RE.test(String(libNs || ""))) return;
    const sids = Object.keys(o.spaces);
    const secrets = sids.length > 1 ? await store.loadSecrets() : undefined; // one scan for every space
    for (const sid of sids) {
      try {
        const gone = await spaces.removeLibraryMembers(sid, libNs, "org:" + o.id, secrets);
        if (gone.length) audit("org.space-member-remove", { target: "org:" + o.id, member: "account:" + aid, space: sid, members: gone.length, e2e: gone.some(g => g.e2e) || undefined });
      } catch (e) { if (logger) try { logger.warn("org: removing a former member from a space failed", { err: String(e && e.message).slice(0, 200) }); } catch (x) { /* never */ } }
    }
  }

  /* ---------- /account/api/orgs…: one handler per route (orgRoutes below says which role may use each) ---------- */
  /** GET orgs: the account's organisations, asking the other nodes of a cluster about theirs. */
  async function listMine({ res, send, sess }) {
    const aid = sess.account.id;
    const out = await Promise.all(Object.keys(sess.account.orgs).map(async id => {
      const { hit, r } = await hereOrRemote(id, "summary", { accountId: aid }).catch(() => ({}));
      if (hit) return own(hit.org.members, aid) ? summary(hit, aid) : null;
      return r && r.id === id ? { id, name: r.name, role: r.role, plan: r.plan, seats: r.seats } : null;
    }));
    return send(res, 200, { orgs: out.filter(Boolean) });
  }
  /** GET orgs/:id. */
  const show = async ({ res, send, sess, hit }) => send(res, 200, await view(hit, sess));
  /** PATCH orgs/:id: a new name. */
  async function rename({ res, send, sess, body, hit }) {
    const b = await body(4096);
    const name = cleanName(b.name); if (!name) throw new HttpError(400, "send a `name`", { code: "bad_name" });
    const o = await edit(hit.ns, x => { x.name = name; return x; });
    audit("org.rename", { target: "org:" + o.id, by: "account:" + sess.account.id });
    return send(res, 200, await view({ ns: hit.ns, org: o, me: o.members[sess.account.id] }, sess));
  }
  /** DELETE orgs/:id: delete the organisation, after the owner's passphrase or passkey. */
  async function deleteOrg({ res, send, sess, body, hit }) {
    const b = await body(4096); await stepUp(sess, b);
    await destroy(hit.ns, hit.org, "account:" + sess.account.id);
    return send(res, 200, { ok: true, deleted: hit.org.id });
  }
  /** GET orgs/:id/invites. */
  const listInvites = async ({ res, send, sess, hit }) => send(res, 200, { invites: (await view(hit, sess)).invites });
  /** DELETE orgs/:id/invites/:iid. */
  async function revokeInvite({ res, send, body, hit, params }) {
    await body(1024); const iid = String(params.iid).slice(0, 32);
    const o2 = await edit(hit.ns, x => { if (!own(x.invites, iid)) throw new HttpError(404, "no such invite"); delete x.invites[iid]; return x; });
    await store.revokeWhere(e => e && e.ns === hit.ns && e.kind === "org-invite" && e.inviteId === iid);
    audit("org.invite-revoke", { target: "org:" + hit.org.id, invite: iid });
    emit("org.seats", { id: o2.id, seats: seats(o2) }); // an open invitation is a seat (billing follows)
    return send(res, 200, { ok: true });
  }
  /** The member of org that a path names, or 404. */
  function memberOf(org, id) {
    const t = own(org.members, id) ? org.members[id] : null;
    if (!t) throw new HttpError(404, "no such member");
    return t;
  }
  /** PATCH orgs/:id/members/:mid: another role. */
  async function setRole({ res, send, sess, body, hit, params: { mid: target } }) {
    const t = memberOf(hit.org, target); need(hit.me, ...OWNER);
    const b = await body(1024);
    if (!["admin", "member"].includes(b.role)) throw new HttpError(400, "`role` must be admin or member (transfer ownership with /transfer)", { code: "bad_role" });
    if (target === sess.account.id) throw new HttpError(409, "the owner's role changes only by a transfer", { code: "owner_role" });
    await edit(hit.ns, x => { x.members[target].role = b.role; });
    await editAccount(t.ns, x => { if (x.id === target) x.orgs[hit.org.id] = b.role; }).catch(() => {});
    audit("org.role", { target: "org:" + hit.org.id, member: "account:" + target, role: b.role });
    return send(res, 200, { ok: true });
  }
  /** Who may take member t out: the owner never goes; everyone may leave; the owner removes anyone, an admin members only. */
  function checkRemoval(me, t, self) {
    if (t.role === "owner") throw new HttpError(409, self ? "the owner can't leave: transfer ownership or delete the organisation" : "the owner can't be removed", { code: "owner_stays" });
    if (self) return;
    need(me, ...MANAGERS);
    if (me.role === "admin" && t.role !== "member") throw new HttpError(403, "admins remove members only", { code: "org_forbidden" });
  }
  /** DELETE orgs/:id/members/:mid: leave, or remove someone. */
  async function removeMember({ res, send, sess, body, hit, params: { mid: target } }) {
    const t = memberOf(hit.org, target);
    await body(1024);
    const self = target === sess.account.id;
    checkRemoval(hit.me, t, self);
    await dropMember(hit.org.id, { id: target });
    await editAccount(t.ns, x => { if (x.id === target) delete x.orgs[hit.org.id]; }).catch(() => {});
    audit(self ? "org.leave" : "org.remove", { target: "org:" + hit.org.id, member: "account:" + target, by: "account:" + sess.account.id });
    return send(res, 200, { ok: true });
  }
  /** POST orgs/:id/transfer: another member becomes the owner; the owner becomes an admin. */
  async function transfer({ res, send, sess, body, hit }) {
    const b = await body(4096); await stepUp(sess, b);
    const to = String(b.to || "");
    if (!ID_RE.test(to) || !own(hit.org.members, to) || to === sess.account.id) throw new HttpError(400, "`to` must be another member's id", { code: "bad_member" });
    const o = await edit(hit.ns, x => { x.members[to].role = "owner"; x.members[sess.account.id].role = "admin"; x.ownerId = to; return x; });
    await editAccount(o.members[to].ns, x => { if (x.id === to) x.orgs[o.id] = "owner"; }).catch(() => {});
    await editAccount(sess.ns, x => { x.orgs[o.id] = "admin"; });
    audit("org.transfer", { target: "org:" + o.id, from: "account:" + sess.account.id, to: "account:" + to });
    emit("org.transferred", { id: o.id, owner: to });
    return send(res, 200, { ok: true, ownerId: to });
  }
  /** GET orgs/:id/spaces. */
  const listSpaces = async ({ res, send, hit }) => send(res, 200, { spaces: await Promise.all(Object.keys(hit.org.spaces).map(spaceView)) });
  /** POST orgs/:id/spaces: link a space that the caller's own library created. */
  async function linkSpace({ res, send, sess, body, hit }) {
    const b = await body(1024); const sid = String(b.spaceId || "");
    const idx = spaceIndex();
    if (!ID_RE.test(sid) || !own(idx, sid) || !idx[sid] || idx[sid].creator !== sess.ns) throw new HttpError(404, "no such space of your library", { code: "space_not_yours" });
    const max = limits(hit.org).spacesMax;
    await edit(hit.ns, x => { if (max && Object.keys(x.spaces).length >= max && !own(x.spaces, sid)) throw new HttpError(409, `at most ${max} spaces`, { code: "spaces_max" }); x.spaces[sid] = { linkedBy: sess.account.id, linkedAt: iso() }; });
    audit("org.space-link", { target: "org:" + hit.org.id, space: sid });
    return send(res, 201, { ok: true, space: await spaceView(sid) });
  }
  /** DELETE orgs/:id/spaces/:sid: whoever linked the space may unlink it; otherwise the owner or an admin. */
  async function unlinkSpace({ res, send, sess, body, hit, params }) {
    await body(1024); const sid = String(params.sid);
    const link = own(hit.org.spaces, sid) ? hit.org.spaces[sid] : null;
    if (!link) throw new HttpError(404, "no such space");
    if (link.linkedBy !== sess.account.id) need(hit.me, ...MANAGERS);
    await edit(hit.ns, x => { delete x.spaces[sid]; });
    audit("org.space-unlink", { target: "org:" + hit.org.id, space: sid });
    return send(res, 200, { ok: true });
  }

  const table = createRouteTable(orgRoutes({
    listMine, create: async ({ res, send, sess, body }) => create(sess, await body(4096), send, res), accept: async ({ res, send, sess, body }) => accept(sess, await body(1024), res, send),
    show, rename, deleteOrg, listInvites, invite: async ({ req, res, send, sess, body, hit }) => invite(sess, hit, await body(4096), req, res, send), revokeInvite,
    setRole, removeMember, transfer, listSpaces, linkSpace, unlinkSpace,
  }));
  /** What a request under one organisation that no row takes is told (hit: the caller is a member of it). */
  function refuseUnknown(part, hit) {
    if (part[2] === "members" && part.length === 4 && ID_RE.test(part[3])) { memberOf(hit.org, part[3]); throw new HttpError(405, "method not allowed"); }
    if (part[2] === "spaces") throw new HttpError(405, "method not allowed");
    throw new HttpError(404, "not found");
  }
  /** /account/api/orgs… for a signed-in account (src/account-routes.js). */
  async function route(req, res, { part, M, sess, body, send }) {
    const found = table.find(M, part), io = { req, res, send, sess, body };
    if (found && found.route.roles === ACCOUNT) return found.route.run(io);
    if (!ID_RE.test(String(part[1] || ""))) throw notFound();
    const hit = await mine(part[1], sess);
    if (part[2] === "spaces" && !spaces) throw new HttpError(404, "shared spaces are off on this server", { code: "spaces_off" });
    if (!found) return refuseUnknown(part, hit);
    need(hit.me, ...found.route.roles);
    return found.route.run(Object.assign(io, { hit, params: found.params }));
  }
  let stepUp = async () => { throw new HttpError(500, "step-up not set"); };

  /** Organisations account a owns → [{id, name}]. */
  async function ownedBy(a) {
    const ids = Object.entries(a.orgs || {}).filter(([, role]) => role === "owner").map(([id]) => id);
    const out = await Promise.all(ids.map(async id => {
      const { hit, r } = await hereOrRemote(id, "summary", { accountId: a.id }); // its node unreachable: throws (no deletion past an unknown owner)
      if (hit) return hit.org.ownerId === a.id ? { id, name: hit.org.name } : null;
      return r && r.ownerId === a.id ? { id, name: r.name } : null;
    }));
    return out.filter(Boolean);
  }
  /** What the account screen lists about an organisation for one member. */
  const summary = (hit, aid) => ({ id: hit.org.id, name: hit.org.name, role: hit.org.members[aid].role, plan: hit.org.plan || "free", seats: seats(hit.org) });
  /** One organisation's part of a member's export: name, role, and for its owner the record (members without their libraries). */
  function exportEntry(hit, aid) {
    const m = hit.org.members[aid];
    return Object.assign({ id: hit.org.id, name: hit.org.name, role: m.role, joinedAt: m.joinedAt }, m.role === "owner" ? { record: Object.assign({}, hit.org, { members: Object.fromEntries(Object.entries(hit.org.members).map(([k, v]) => [k, { role: v.role, email: v.email, joinedAt: v.joinedAt }])) }) } : {});
  }
  /**
   * A question from a member's node about an organisation held here (see the header): {op: summary | export | drop, id,
   * accountId, purge?} → summary(…) plus ownerId, exportEntry(…), or {ok}. 404 when the organisation is not here or the
   * account is not a member (drop: an owner leaves only by a purge, which deletes the organisation).
   */
  async function peerOp(b) {
    const hit = await load(String(b.id || ""));
    const aid = String(b.accountId || "");
    if (!hit || !ID_RE.test(aid) || !own(hit.org.members, aid)) throw notFound();
    if (b.op === "summary") return Object.assign(summary(hit, aid), { ownerId: hit.org.ownerId });
    if (b.op === "export") return exportEntry(hit, aid);
    if (b.op === "drop") return { ok: await dropMember(hit.org.id, { id: aid }, { purge: b.purge === true }) };
    throw new HttpError(400, "unknown op");
  }
  /** Drop expired invites (org.json entries go when the organisation is next written; the index entries now). */
  async function sweep(t = now()) { await store.revokeWhere(e => e && e.kind === "org-invite" && !(e.expiresAt > t)); }
  /** What an export holds about account a's organisations: each one's name and role, and for those it owns the record. */
  async function exportFor(a) {
    const out = await Promise.all(Object.keys(a.orgs || {}).map(async id => {
      const { hit, r } = await hereOrRemote(id, "export", { accountId: a.id }).catch(() => ({}));
      if (hit) return own(hit.org.members, a.id) ? exportEntry(hit, a.id) : null;
      return r && r.id === id ? r : null;
    }));
    return out.filter(Boolean);
  }
  /** Set organisation id's plan (src/accounts.js setPlan; billing) → the plan. Audited org.plan, event org.plan. */
  async function setPlan(id, plan, meta = {}) {
    const ns = await nsOf(id); if (!ns) throw notFound();
    let from = null;
    await edit(ns, o => { from = o.plan || "free"; o.plan = plan; });
    if (from !== plan) { audit("org.plan", Object.assign({ target: "org:" + id, from, plan }, meta)); emit("org.plan", { id, plan, from }); }
    return plan;
  }
  return { route, ownedBy, dropMember, setPlan, nsOf, seats: async org => { const o = typeof org === "string" ? ((await load(org)) || {}).org : org; return o ? seats(o) : null; }, load, sweep, exportFor, peerOp, setStepUp: fn => { stepUp = fn; }, ROLES };
}

module.exports = { createOrgs, orgRoutes };
