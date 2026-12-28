"use strict";
/**
 * WS4 (docs/GAP-REAUDIT-2026-12.md G9, G10; docs/SECURITY-MODEL.md 5b⁗): turning a plain shared space into an end-to-end
 * encrypted one, a member's device keys after that, and a member's device coming back from the recovery phrase. Node
 * built-ins only. Built by src/spaces.js and reached through its route(); the role gate (src/space-authz.js) runs first.
 *
 *   POST /v1/spaces/:id/convert  owner   {preview: true} → {guests, pending, published, members, files, chat}: what stands in
 *                                        the way or goes. {signPub, dhPub} → the space becomes end-to-end encrypted:
 *     - refused (409) while the space has guests (convert_guests), pending members (convert_pending) or published items
 *       (convert_published), or when it already is encrypted (already_e2e);
 *     - under the space lock and the namespace lock: every open invite is revoked, page shares, project roles, project
 *       shares and restricted marks go (an encrypted space has none of them), the owner's keys and kid are recorded,
 *       e2e = true, keyEpoch = 1;
 *     - then EVERY file of the namespace but space.json is deleted (data.json, the delta log and its graves, attachments
 *       and blobs, comments, the chat, notices, push subscriptions, HAVE and seen files, published leftovers), with the
 *       replication feed told of each delete (src/ha-feed.js), the namespace's caches dropped and its live streams closed
 *       ("converted"). The server holds no plaintext of the space afterwards (operator backups made before still do).
 *     The owner's device then posts the signed genesis (POST …/roster, src/space-e2e.js) and uploads the library sealed
 *     (a v4 snapshot), exactly like a space made end-to-end encrypted from the start.
 *   POST /v1/spaces/:id/keys     viewer+ {signPub, dhPub}: a member of a converted space (active, no key yet) registers its
 *                                        device's public keys once (409 keys_set; 409 kid_taken). The owner's or an admin's
 *                                        device lets it into the signed roster after comparing the fingerprint; the server
 *                                        never adds a key to the roster.
 *   POST /v1/spaces/:id/rejoin   viewer+ {name?, node, signPub?, dhPub?}: G10, a device restored from the recovery phrase
 *                                        holds a member token it saved in the encrypted personal sync (settings key
 *                                        spaceAccounts). In a plain space the SAME member continues on this device: a new
 *                                        token (the old one stops working at once: still one token per member) and the
 *                                        device's node (at most 8). In an encrypted space the device's keys cannot come from
 *                                        the phrase, so it becomes a NEW pending member (rejoinOf: the old member; an
 *                                        owner's token gives admin) for an owner's or admin's device to let into the roster.
 *                                        One pending rejoin per member (409 rejoin_pending); guests cannot (the gate).
 *                                        The new token keeps the old one's ties (lib, viaDevice, viaRecovery: a hosted
 *                                        organisation's removal, a device's removal and the phrase sign-in turned off all
 *                                        still reach it); a token whose phrase sign-in is off cannot rejoin (recovery_off).
 *     With a library credential instead (src/spaces.js route, full tokens): {memberToken, node, …}, the same, and the new
 *     token is also tied to that library and device (rejoinWithLibrary).
 * Under the space lock every route checks the member token is still the member's current one (two rejoins with one token:
 * one succeeds). In-flight plain writes across a conversion: src/spaces.js guard and src/store.js e2eNs refuse them.
 * Tests: test/space-convert.test.js CV-01…05, test/space-ws4-review.test.js WSR-01…08.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { HttpError } = require("./http-util");
const { noteDelete } = require("./ha-feed");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const KEEP = new Set(["space.json"]);
const PUB_RE = /^[A-Za-z0-9+/=_-]{40,600}$/;
const MAX_NODES = 8; // src/spaces.js MAX_NODES

function createSpaceConvert({ store, now, load, persist, authMember, update, lookup, record, kidOf, issueToken, takenNodes, checkNodeId, newMemberId, cleanName, getLive, quota, service, dropCaches, maxMembersOf, activeCount }) {
  const keysOf = body => {
    for (const k of ["signPub", "dhPub"]) if (typeof body[k] !== "string" || !PUB_RE.test(body[k])) throw new HttpError(400, `${k} must be this device's base64 public key`, { code: "e2e_keys" });
    const kid = kidOf(body.signPub, body.dhPub);
    if (!kid) throw new HttpError(400, "an end-to-end encrypted space needs this device's public keys (signPub, dhPub)", { code: "e2e_keys" });
    return { signPub: body.signPub, dhPub: body.dhPub, kid };
  };
  /** F3: under the space lock, the request's member token is still the member's current one (a rejoin may have replaced
      it since the gate ran). */
  function current(sp, auth) {
    const r = lookup(sp, auth.memberId);
    if (!r || r.m.tokenId !== auth.id) throw new HttpError(403, "you are no longer a member of this space", { code: "member_removed" });
    return r;
  }
  /** The tags of the member token auth.id (lib, viaDevice, viaRecovery: what ties it to a library, a device or a phrase
      sign-in, src/app.js tagRecoverySecrets) → {tags} or null when the token is gone. */
  async function tagsOf(ns, id) {
    await store.loadSecrets();
    const h = store.findSecret(ns, "member", id); const e = h && store.secrets[h];
    if (!e) return null;
    const tags = {}; for (const k of ["lib", "viaDevice", "viaRecovery"]) if (typeof e[k] === "string" && e[k]) tags[k] = e[k];
    return tags;
  }
  const kidTaken = (sp, kid, except) => [sp.members, sp.pending].some(g => Object.entries(g).some(([id, m]) => id !== except && m && m.kid === kid));
  async function countDir(d, test) { try { return (await fsp.readdir(d)).filter(test).length; } catch (e) { return 0; } }
  async function exists(f) { try { await fsp.access(f); return true; } catch (e) { return false; } }
  async function inUse(ns, sp) {
    const dir = store.nsDir(ns);
    const live = Object.entries(sp.members).filter(([, m]) => m && !m.removedAt);
    return {
      guests: live.filter(([, m]) => m.role === "guest").length,
      pending: Object.keys(sp.pending).length,
      members: live.filter(([id, m]) => id !== sp.ownerId && m.role !== "guest").length,
      published: await countDir(path.join(dir, "published"), f => /^[A-Za-z0-9_-]+\.json$/.test(f) && !/\.(subs|talk)\.json$/.test(f)),
      files: await countDir(store.attachmentsDir(ns), f => !f.startsWith(".") && f !== "blobs"),
      chat: await exists(path.join(dir, "chat.json")),
    };
  }
  /** Every file and folder of the namespace but space.json goes (the replication feed hears of each). → the names removed. */
  async function wipe(ns) {
    const dir = store.nsDir(ns); let names = [];
    try { names = await fsp.readdir(dir); } catch (e) { if (e.code !== "ENOENT") throw e; }
    const gone = [];
    for (const n of names) {
      if (KEEP.has(n)) continue;
      const abs = path.join(dir, n);
      await fsp.rm(abs, { recursive: true, force: true }); noteDelete(abs); gone.push(n);
    }
    return gone;
  }

  async function convert(req, res, auth, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    const ns = auth.ns;
    if (body.preview === true) {
      const sp = await load(ns); if (!sp) throw new HttpError(404, "space not found");
      if (sp.e2e) throw new HttpError(409, "this space is already end-to-end encrypted", { code: "already_e2e" });
      return send(res, 200, await inUse(ns, sp), { "Cache-Control": "no-store" });
    }
    const keys = keysOf(body);
    let gone = [];
    const out = await update(ns, async sp => {
      current(sp, auth);
      if (auth.memberId !== sp.ownerId) throw new HttpError(403, "only the space's owner turns on end-to-end encryption", { code: "space_forbidden" });
      if (sp.e2e && sp.wipePending) { // a conversion whose wipe failed half-way (a disk error): the owner's retry finishes it
        gone = await store.withLock(lockKey("ns", ns), () => wipe(ns));
        delete sp.wipePending; record(sp, ns, "convert.wipe", { by: auth.memberId, removed: gone.length });
        return { ok: true, e2e: true, kid: sp.members[sp.ownerId].kid, keyEpoch: sp.keyEpoch, removed: gone, members: 0 };
      }
      if (sp.e2e) throw new HttpError(409, "this space is already end-to-end encrypted", { code: "already_e2e" });
      const u = await inUse(ns, sp);
      if (u.guests) throw new HttpError(409, "remove the space's guests first: an end-to-end encrypted space has no guests", { code: "convert_guests", guests: u.guests });
      if (u.pending) throw new HttpError(409, "let in or turn away the people waiting first", { code: "convert_pending", pending: u.pending });
      if (u.published) throw new HttpError(409, "unpublish the space's published items first: their plain copies would stay on the server", { code: "convert_published", published: u.published });
      if (kidTaken(sp, keys.kid, auth.memberId)) throw new HttpError(409, "these device keys are another member's", { code: "kid_taken" });
      const me = sp.members[auth.memberId];
      Object.assign(me, keys);
      for (const inv of Object.values(sp.invites)) if (inv && !inv.revokedAt) inv.revokedAt = now();
      for (const k of ["shares", "projectRoles", "projectShares", "restricted"]) delete sp[k];
      sp.e2e = true; sp.keyEpoch = 1; sp.convertedAt = now(); sp.wipePending = true;
      // the namespace lock too: no write of the plain library lands between the switch and the wipe. space.json says e2e
      // BEFORE the wipe, so a plain writer that waited for the lock finds the space encrypted in its guard (src/spaces.js
      // guard: a request the gate let in as plain stores nothing) and src/store.js refuses a plain snapshot for it
      gone = await store.withLock(lockKey("ns", ns), async () => { await persist(ns, sp); return wipe(ns); });
      delete sp.wipePending;
      record(sp, ns, "convert", { by: auth.memberId, removed: gone.length });
      return { ok: true, e2e: true, kid: keys.kid, keyEpoch: 1, removed: gone, members: u.members };
    });
    dropCaches(ns);
    if (quota) quota.reset(ns);
    if (service && service.deltaLog && service.deltaLog.forget) service.deltaLog.forget(ns);
    const live = getLive(); if (live) live.closeSpace(ns, "converted");
    return send(res, 200, out);
  }

  async function postKeys(req, res, auth, readJson, send) {
    const keys = keysOf(await readJson(req, 16 * 1024));
    const out = await update(auth.ns, async sp => {
      if (!sp.e2e) throw new HttpError(404, "this space is not end-to-end encrypted", { code: "not_e2e" });
      const r = current(sp, auth);
      if (r.status !== "active") throw new HttpError(403, "you are no longer a member of this space", { code: "member_removed" });
      if (r.m.kid) throw new HttpError(409, "this member's device keys are set already", { code: "keys_set" });
      if (kidTaken(sp, keys.kid, auth.memberId)) throw new HttpError(409, "these device keys are another member's", { code: "kid_taken" });
      Object.assign(r.m, keys);
      record(sp, auth.ns, "member.keys", { by: auth.memberId, member: auth.memberId });
      return { ok: true, kid: keys.kid };
    });
    const live = getLive(); if (live) live.memberEvent(auth.ns, auth.memberId, "keys");
    return send(res, 200, out);
  }

  /** POST …/rejoin with the member token as the credential. */
  async function rejoin(req, res, auth, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    if (body.memberToken !== undefined) throw new HttpError(400, "`memberToken` goes with a library credential; this request already presents a member token", { code: "bad_request" });
    return rejoinAs(body, auth, res, send);
  }
  /**
   * POST /v1/spaces/:id/rejoin with this device's own library credential (a full token, a device credential, the phrase
   * sign-in's token) and {memberToken, node, …}: the same as above, and the new member token is tied to that library and
   * device as POST /v1/join ties one (src/app.js tagRecoverySecrets: lib, viaDevice, viaRecovery), on top of the old
   * token's own ties. A token tied to another library stays there (409 member_linked, as POST …/link).
   */
  async function rejoinWithLibrary(req, res, lib, sid, readJson, send) {
    const body = await readJson(req, 16 * 1024);
    const tok = typeof body.memberToken === "string" && /^tmem_[A-Za-z0-9_-]{40,60}$/.test(body.memberToken) ? body.memberToken : null;
    const e = tok && /^[A-Za-z0-9_-]{22}$/.test(String(sid)) ? await store.lookupSecret(tok) : null;
    const a = e && e.spaceId === sid ? await authMember(e) : null;
    if (!a) throw new HttpError(404, "no member of this space has that token", { code: "member_unknown" });
    if (e.lib && e.lib !== lib.ns) throw new HttpError(409, "this membership is already tied to another library", { code: "member_linked" });
    return rejoinAs(body, a, res, send);
  }
  async function rejoinAs(body, auth, res, send) {
    const node = checkNodeId(body.node);
    const sp0 = await load(auth.ns); if (!sp0) throw new HttpError(404, "space not found");
    const keys = sp0.e2e ? keysOf(body) : {};
    const maxMembers = sp0.e2e ? await maxMembersOf(sp0.id) : Infinity;
    let issued = null, oldToken = null; const memberId = newMemberId();
    try {
      const out = await update(auth.ns, async sp => {
        const r = current(sp, auth);
        // F1: the new token keeps the old one's ties (the library a hosted organisation removes it with, the device whose
        // removal revokes it, the phrase sign-in whose turning off revokes it); the request's own credential adds its ties
        const tags = await tagsOf(auth.ns, auth.id);
        if (!tags) throw new HttpError(403, "you are no longer a member of this space", { code: "member_removed" });
        if (tags.viaRecovery && !store.secretsOf(tags.viaRecovery, "recovery").length) throw new HttpError(403, "the recovery-phrase sign-in this membership came through is off", { code: "recovery_off" });
        if (r.status !== "active") throw new HttpError(403, "you are no longer a member of this space", { code: "member_removed" });
        if (r.m.role === "guest") throw new HttpError(403, "a guest is invited again instead", { code: "space_forbidden" });
        if (Object.values(sp.pending).some(p => p && p.rejoinOf === auth.memberId)) throw new HttpError(409, "a device of this member is already waiting to be let in", { code: "rejoin_pending" });
        if (takenNodes(sp).has(node)) throw new HttpError(409, "this node id is already used in the space; use another", { code: "node_taken" });
        if (sp.e2e && kidTaken(sp, keys.kid, null)) throw new HttpError(409, "these device keys are another member's", { code: "kid_taken" });
        if (activeCount(sp) >= maxMembers) throw new HttpError(409, `the space already has the most members it can hold (${maxMembers})`, { code: "members_max" });
        const name = cleanName(body.name, 80) || r.m.name;
        let role = r.m.role, status = "active", mid = auth.memberId;
        if (sp.e2e) { // a new member, pending, with this device's keys: an owner's or admin's device lets it into the roster
          mid = memberId; status = "pending"; if (role === "owner") role = "admin";
          issued = await issueToken(auth.ns, sp.id, mid, name, tags);
          sp.pending[mid] = Object.assign({ name, role, nodes: [node], tokenId: issued.tokenId, rejoinOf: auth.memberId, requestedAt: now() }, keys);
        } else { // the same member on this device: a new token (the old one stops working) and this device's node
          if ((r.m.nodes || []).length >= MAX_NODES) throw new HttpError(409, `a member has at most ${MAX_NODES} devices' nodes`, { code: "nodes_max" });
          issued = await issueToken(auth.ns, sp.id, mid, name, tags);
          oldToken = r.m.tokenId; r.m.tokenId = issued.tokenId; r.m.nodes = (r.m.nodes || []).concat(node); r.m.rejoinedAt = now();
        }
        // the old token may have been revoked while the new one was made (a device removed, the phrase sign-in turned off:
        // both take the secrets lock, as issuing does): then the new one goes too
        if (!(await tagsOf(auth.ns, auth.id))) throw new HttpError(403, "you are no longer a member of this space", { code: "member_removed" });
        record(sp, auth.ns, "member.rejoin", { by: auth.memberId, member: mid, role, status });
        return { memberId: mid, token: issued.token, role, status, spaceId: sp.id, name: sp.name, e2e: !!sp.e2e };
      });
      if (oldToken) await store.revokeSecret(auth.ns, "member", oldToken).catch(() => {});
      const live = getLive(); if (live) live.memberEvent(auth.ns, out.memberId, out.status === "pending" ? "pending" : "joined");
      return send(res, 201, out, { "Cache-Control": "no-store" });
    } catch (e) { if (issued) await store.revokeSecret(auth.ns, "member", issued.tokenId).catch(() => {}); throw e; }
  }

  function route(req, res, { sub, M, auth, readJson, send }) {
    if (sub.length !== 1 || M !== "POST") return null;
    if (sub[0] === "convert") return convert(req, res, auth, readJson, send);
    if (sub[0] === "keys") return postKeys(req, res, auth, readJson, send);
    if (sub[0] === "rejoin") return rejoin(req, res, auth, readJson, send);
    return null;
  }
  return { route, rejoinWithLibrary, inUse, wipe };
}

module.exports = { createSpaceConvert };
