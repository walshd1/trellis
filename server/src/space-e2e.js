"use strict";
/**
 * End-to-end encrypted shared spaces on the sync server (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; app/CONTRACT.md "Shared
 * spaces", "End-to-end encrypted spaces"). Built by src/spaces.js for every space; only a space created with e2e: true
 * uses it. Node built-ins and the app's own lib/roster.js (vendor/roster.js) only.
 *
 * The server cannot read an e2e space: records travel as envelope v4 batches and snapshots sealed under the space key K_s
 * (one per epoch) and signed by the member device that wrote them. What it keeps and checks:
 *   - the signed roster (DATA_DIR/<ns>/roster.json, {v: 1, genesis, ops: [...], rate?}, at most 2,000 operations, plus the
 *     owner's reserve for remove / rotate / checkpoint, red team R15-03): every operation
 *     is posted by the member whose key signed it (op.by = that member's kid), verified with vendor/roster.js (signature,
 *     self-certifying keys, the role rules at its place in the order), and refused (403 roster_refused, nothing stored)
 *     unless the roster applies it without ignoring an operation it applied before. space.json follows the roster:
 *     add (a pending member is let in, a member who joined by a link gets its role), role, nodes, remove (tokens revoked,
 *     nodes dropped, live streams closed), rotate (keyEpoch), transfer. An add must name a member the server knows with
 *     exactly that key (the server cannot add anyone: it cannot sign; clients verify the roster from the genesis their
 *     invite link names);
 *   - GET …/keys/mine: the wrapped space keys for the caller's kid, read from the signed roster (genesis wrap, add wraps,
 *     rotate wraps), so a client accepts a wrap only if an admin signed it; a removed member's token is revoked, so it gets
 *     nothing, not even old ciphertext;
 *   - sealed comment operations (POST …/comments {sealed}) from commenters and up, relayed opaquely in
 *     DATA_DIR/<ns>/comments.json (the last 2,000; GET …/comments?since=n); clients apply each only to its signer's own
 *     comments, and only while the roster lets the signer comment;
 *   - what a member's sync request may carry (checkSync): v4 envelopes only, signed by the member's own kid (src/app.js
 *     calls it for PUT /v1/data and POST /v1/delta), sealed under an epoch the roster has (red team R17-03: 409 e2e_epoch
 *     past space.json keyEpoch, the roster's epoch: a label no rotation made is a member's fabricated "newer key" claim).
 * Plain member management (approve, role, removing another active member, transfer) is refused in an e2e space (409
 * e2e_roster): it goes through signed roster operations, so the roster and space.json never disagree.
 * Red team R15-03: a member posts at most ROSTER_DAY operations a day (by the server's clock, kept in roster.json "rate";
 * 429 roster_budget), on top of the roster library's per-signer limits; the owner's remove, rotate and checkpoint are never
 * counted. Sealed comment operations are bounded the same way: CMT_DAY a day per signing key (comments.json "rate"; 429
 * comments_rate), so one member cannot cycle the others' comments out of the shared log (CMT_MAX). A checkpoint the roster takes (an owner-signed snapshot of the roster) replaces the history before it: the
 * stored operations are pruned to the genesis, the checkpoint and what descends from it.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");

let Roster = null;
try { Roster = require("../vendor/roster.js"); } catch { Roster = null; } // node scripts/vendor.js ../app

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32(buf) { let out = "", bits = 0, val = 0; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; }
const STD_B64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** kid = base32(SHA-256(spki(sign) || spki(dh)))[0..26] (js/spaces/identity.js, lib/roster.js), or null for keys not in standard base64. */
function kidOf(signPub, dhPub) {
  if (typeof signPub !== "string" || typeof dhPub !== "string" || !STD_B64.test(signPub) || !STD_B64.test(dhPub)) return null;
  return base32(crypto.createHash("sha256").update(Buffer.concat([Buffer.from(signPub, "base64"), Buffer.from(dhPub, "base64")])).digest()).slice(0, 26);
}
const KID_RE = /^[a-z2-7]{26}$/;
const IV_RE = /^[A-Za-z0-9+/]{16}$/;
const SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/;
const NODE_RE = /^[0-9a-z]{1,16}$/;
const own = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
const { isObj } = require("./obj");
const MAX_OPS_POST = 16, CMT_MAX = 2000, CMT_ENV_MAX = 16384;
const CMT_DAY = 300; // sealed comment operations one member's key may post a day (kept in comments.json "rate", as the roster's)
const ROSTER_DAY = { owner: Infinity, admin: 200, member: 24 }, DAY_MS = 86400000; // R15-03: roster ops a member may post a day
const ROSTER_POSTS = 20, ROSTER_POSTS_MS = 60000; // red team R16-08: refused roster POSTs a member may make a minute
const CP_RV = 2; // red team R16-07: the roster protocol that knows checkpoints (a device states it as have.rv in its delta requests)
const CP_NOTICE = 14 * 86400000; // red team R17-01: how long the checkpoint gate waits for a member's device after it first held the owner's checkpoint
/** R15-01/03: how the server answers an operation the roster library refused when added. */
const REFUSED = { bad_signature: [403, "roster_refused"], wrong_genesis: [409, "roster_genesis"], roster_full: [409, "roster_full"], signer_budget: [429, "roster_budget"], fenced: [409, "roster_conflict"], checkpoint_signer: [403, "roster_refused"] };

/* What every sealed envelope of a space carries; each check answers whether that part is well-formed. */
/** The first field of env that is not one of known, or undefined. */
const extraField = (env, known) => Object.keys(env).find(k => !known.includes(k));
/** ch, epoch: the space's channel and the key epoch the envelope was sealed under. */
const channelOk = env => typeof env.ch === "string" && /^space:[A-Za-z0-9_-]{22}$/.test(env.ch) && Number.isSafeInteger(env.epoch) && env.epoch >= 1;
/** ctr: the sender's counter (comments, chat, notices). */
const counterOk = env => Number.isSafeInteger(env.ctr) && env.ctr >= 1;
/** iv, data: the nonce and the ciphertext. */
const sealOk = env => typeof env.iv === "string" && IV_RE.test(env.iv) && typeof env.data === "string" && STD_B64.test(env.data);
/** kid, sig: the signer's key id and the signature. */
const signedOk = env => typeof env.kid === "string" && KID_RE.test(env.kid) && typeof env.sig === "string" && SIG_RE.test(env.sig);

/** A v4 batch envelope's shape (the devices check its signature, roster, replay and seal). */
function batchShape(env) {
  if (!isObj(env) || env.format !== "trellis-sync-enc" || env.v !== 4) return "batch must be a signed v4 envelope";
  const extra = extraField(env, ["format", "v", "ch", "epoch", "iv", "data", "node", "seq", "kid", "sig"]);
  if (extra !== undefined) return `unexpected field ${extra.slice(0, 40)} in a sealed batch`;
  if (!channelOk(env)) return "batch.ch / batch.epoch malformed";
  if (!sealOk(env)) return "batch.iv / batch.data malformed";
  if (typeof env.node !== "string" || !NODE_RE.test(env.node) || !Number.isInteger(env.seq) || env.seq < 1) return "batch.node / batch.seq malformed";
  if (!signedOk(env)) return "batch.kid / batch.sig malformed";
  return null;
}
/** A v4 snapshot envelope's shape. */
function snapShape(env) {
  if (!isObj(env) || env.format !== "trellis-sync-enc" || env.v !== 4 || env.kind !== "snap") return "an end-to-end encrypted space takes signed v4 snapshots only";
  const extra = extraField(env, ["format", "v", "kind", "ch", "epoch", "iv", "data", "kid", "sig"]);
  if (extra !== undefined) return `unexpected field ${extra.slice(0, 40)} in an encrypted envelope`;
  if (!channelOk(env)) return "ch / epoch malformed";
  if (!sealOk(env)) return "iv / data malformed";
  if (!signedOk(env)) return "kid / sig malformed";
  return null;
}
/** A sealed comment operation's shape: {format: "trellis-space-cmt", v: 1, ch, epoch, kid, ctr, iv, data, sig}. */
function commentShape(env) {
  if (!isObj(env) || env.format !== "trellis-space-cmt" || env.v !== 1) return "send {sealed: a signed sealed comment operation}";
  const extra = extraField(env, ["format", "v", "ch", "epoch", "kid", "ctr", "iv", "data", "sig"]);
  if (extra !== undefined) return `unexpected field ${extra.slice(0, 40)} in a sealed comment`;
  if (!channelOk(env) || !counterOk(env)) return "ch / epoch / ctr malformed";
  if (!sealOk(env)) return "iv / data malformed";
  if (!signedOk(env)) return "kid / sig malformed";
  if (JSON.stringify(env).length > CMT_ENV_MAX) return "a sealed comment is at most 16 KB";
  return null;
}

function createSpaceE2E({ store, now, update, lookup, record, revokeMemberTokens, service, getLive, forbidden }) {
  const rosterFile = ns => path.join(store.nsDir(ns), "roster.json");
  const commentsFile = ns => path.join(store.nsDir(ns), "comments.json");
  /** The kids of members a hosted organisation revoked (revokedAt) that the roster still holds as active. */
  const revokedKids = sp => Object.values(sp.members || {}).filter(m => m && m.revokedAt && !m.removedAt && m.kid).map(m => m.kid);
  /** Whether an e2e space is due a new key: a revoked member is still in the roster, or no rotation since (rekeyFrom).
   * kids: revokedKids(sp) when the caller already has them. */
  const rekeyDue = (sp, kids = null) => !!sp.rekeyFrom && ((kids || revokedKids(sp)).length > 0 || (Number(sp.keyEpoch) || 1) <= sp.rekeyFrom);
  const built = new Map(); // ns -> {n, genesis, state}: the computed roster of the stored ops (rebuilt after a change)
  /* Red team R16-08: the roster instance of each space's stored ops, verified once (a POST verifies only its new ops; one
     that is refused drops the instance, rebuilt on the next POST), and each member's roster POSTs in the last minute. */
  const insts = new Map(); // ns -> {R, n, genesis, last}
  const posts = new Map(); // ns + " " + memberId -> [window start, refused POSTs]
  async function readRoster(ns) {
    try { const o = safeJsonParse(await fsp.readFile(rosterFile(ns), "utf8")); if (o && o.v === 1 && Array.isArray(o.ops)) return o; } catch (e) { if (e.code !== "ENOENT") throw e; }
    return { v: 1, genesis: null, ops: [] };
  }
  async function stateOf(ns, sp, file) {
    const f = file || await readRoster(ns);
    const hit = built.get(ns); if (hit && hit.n === f.ops.length && hit.genesis === f.genesis) return hit.state;
    if (!Roster) throw new HttpError(503, "the server's roster library is missing (node scripts/vendor.js ../app)");
    const st = await Roster.build("space:" + sp.id, f.ops, f.genesis ? { genesis: f.genesis } : {});
    built.set(ns, { n: f.ops.length, genesis: f.genesis, state: st }); if (built.size > 200) built.delete(built.keys().next().value);
    return st;
  }
  /** The member record (active or pending) whose keys give kid. */
  function memberByKid(sp, kid) {
    for (const [id, m] of Object.entries(sp.members)) if (m && m.kid === kid) return { id, m, status: m.removedAt ? "removed" : "active" };
    for (const [id, m] of Object.entries(sp.pending)) if (m && m.kid === kid) return { id, m, status: "pending" };
    return null;
  }
  const myKid = auth => (auth.member && typeof auth.member.kid === "string" ? auth.member.kid : null);
  const e2eOnly = sp => { if (!sp.e2e) throw new HttpError(404, "this space is not end-to-end encrypted", { code: "not_e2e" }); };

  /** GET /v1/spaces/:id/roster (viewer+): every stored roster operation and the genesis the space was made with. */
  async function getRoster(res, auth, sp, send) {
    e2eOnly(sp);
    const f = await readRoster(auth.ns); const st = f.ops.length ? await stateOf(auth.ns, sp, f) : null;
    return send(res, 200, { genesis: f.genesis, ops: f.ops, epoch: st ? st.epoch : 1, heads: st ? headsOf(f.ops, st) : [] }, { "Cache-Control": "no-store" });
  }
  /** The heads among the operations the roster applied (red team R15-01: an ignored op never becomes a parent). */
  const headsOf = (ops, st) => { const ap = ops.filter(o => st.applied.has(o.id) && !(st.rootN && o.id === st.genesis)); const named = new Set(); for (const op of ap) for (const p of op.parents || []) named.add(p); return ap.map(o => o.id).filter(id => !named.has(id)).sort(); };

  /** POST /v1/spaces/:id/roster (viewer+; the roster's own rules decide what each signer may do): {ops: [...]}. */
  async function postRoster(req, res, auth, readJson, send) {
    const pk = auth.ns + " " + auth.memberId; { const p = posts.get(pk); if (p && now() - p[0] <= ROSTER_POSTS_MS && p[1] >= ROSTER_POSTS) throw new HttpError(429, `at most ${ROSTER_POSTS} refused roster requests a minute: try again shortly`, { code: "roster_rate" }); }
    try { return await postRosterNow(req, res, auth, readJson, send); } catch (e) {
      if (e instanceof HttpError && e.status >= 400 && e.status < 500) { const t = now(); let p = posts.get(pk); if (!p || t - p[0] > ROSTER_POSTS_MS) p = [t, 0]; p[1]++; posts.delete(pk); posts.set(pk, p); if (posts.size > 5000) posts.delete(posts.keys().next().value); }
      throw e;
    }
  }
  async function postRosterNow(req, res, auth, readJson, send) {
    const body = await readJson(req, 1024 * 1024); // (a checkpoint may be 512 KB, R15-03)
    const list = Array.isArray(body.ops) ? body.ops : body.op ? [body.op] : null;
    if (!list || !list.length || list.length > MAX_OPS_POST) throw new HttpError(400, `send {ops: [1-${MAX_OPS_POST} signed roster operations]}`);
    if (!Roster) throw new HttpError(503, "the server's roster library is missing (node scripts/vendor.js ../app)");
    const effects = [];
    const out = await update(auth.ns, async sp => {
      e2eOnly(sp);
      const me = lookup(sp, auth.memberId); if (!me || me.status !== "active") throw forbidden("you are no longer a member of this space", "member_removed");
      const kid = me.m.kid; if (!kid) throw forbidden("this member has no device key for the end-to-end encrypted space", "no_kid");
      const f = await readRoster(auth.ns);
      const ch = "space:" + sp.id;
      const ops = [];
      for (const raw of list) {
        let op; try { op = Roster.parseOp(typeof raw === "string" ? raw : raw); } catch (e) { throw new HttpError(400, "not a roster operation: " + ((e && e.code) || "bad_op"), { code: "roster_bad_op" }); }
        if (op.ch !== ch) throw new HttpError(400, "a roster operation of another space", { code: "roster_bad_op" });
        if (op.by !== kid) throw forbidden("post only roster operations your own device key signed", "roster_signer");
        ops.push(op);
      }
      // R16-08: the cheap checks first (the daily budget on the cached roster state, before any signature is verified)
      const before0 = f.ops.length ? await stateOf(auth.ns, sp, f) : null;
      const day = Math.floor(now() / DAY_MS); const rate = f.rate && typeof f.rate === "object" && !Array.isArray(f.rate) ? f.rate : {};
      const myRole = before0 ? before0.role(kid) : "owner";
      const counted = ops.filter(op => !(myRole === "owner" && /^(remove|rotate|checkpoint|genesis)$/.test(op.op.type))).length;
      const cur = Object.prototype.hasOwnProperty.call(rate, kid) && Array.isArray(rate[kid]) && rate[kid][0] === day ? Number(rate[kid][1]) || 0 : 0;
      const cap = ROSTER_DAY[myRole === "owner" ? "owner" : myRole === "admin" ? "admin" : "member"];
      if (counted && cur + counted > cap) throw new HttpError(429, `at most ${cap} roster operations a day: try again tomorrow`, { code: "roster_budget" });
      // the roster instance of the stored ops (verified once, R16-08); taken out while this POST changes it
      const last = f.ops.length ? f.ops[f.ops.length - 1].id : "";
      let hit = insts.get(auth.ns); insts.delete(auth.ns);
      if (!hit || hit.n !== f.ops.length || hit.genesis !== f.genesis || hit.last !== last) { const R0 = Roster.create(ch, f.genesis ? { genesis: f.genesis } : {}); await R0.add(f.ops); hit = { R: R0 }; }
      const R = hit.R;
      const before = f.ops.length ? await R.build() : null;
      let genesis = f.genesis;
      for (const op of ops) {
        if (op.op.type === "genesis") {
          if (genesis || f.ops.length) throw new HttpError(409, "the space already has its genesis", { code: "roster_genesis" });
          if (auth.memberId !== sp.ownerId) throw forbidden("only the space's owner starts its roster", "roster_refused");
          for (const n of op.op.nodes || []) if (!(me.m.nodes || []).includes(n)) throw new HttpError(409, "the genesis claims a node that is not the owner's", { code: "roster_node" });
          genesis = op.id; R.pin(op.id);
        }
      }
      if (!genesis) throw new HttpError(409, "the space's roster has no genesis yet: its owner posts it first", { code: "roster_no_genesis" });
      /* R16-07: a checkpoint (and the pruning that follows it) only once every active member's device speaks the roster
         protocol that knows checkpoints: an older one would see the space as its genesis alone, and could not follow what
         comes after. The owner's device tries again later. Red team R17-01: rv is taken only from a signed HAVE and never
         lowered (src/spaces.js), and the gate holds for CP_NOTICE from the first checkpoint it held (sp.cpAsk, kept in
         space.json): past it the owner's checkpoint is taken, so one member (or a device left unupdated) delays the
         roster's compaction by at most that, never forever; the roster's size limit and the owner's reserve bound what
         grows meanwhile. */
      if (ops.some(op => op.op.type === "checkpoint")) {
        const old = Object.values(sp.members).filter(m => m && !m.removedAt && !(Number(m.rv) >= CP_RV));
        if (!old.length) delete sp.cpAsk;
        else {
          if (!Number.isSafeInteger(sp.cpAsk) || sp.cpAsk > now()) sp.cpAsk = now();
          if (now() - sp.cpAsk < CP_NOTICE) return { oldClients: old.map(m => String(m.name || "").slice(0, 80)).slice(0, 20), until: sp.cpAsk + CP_NOTICE }; // (space.json keeps cpAsk)
        }
      }
      // (R15-03: a member's operations a day, the owner's remove, rotate and checkpoint never counted: checked above)
      const r = await R.add(ops);
      if (r.rejected.length) { const c = r.rejected[0].code; const m = REFUSED[c] || [400, "roster_bad_op"]; throw new HttpError(m[0], "a roster operation was refused: " + c, { code: m[1], reason: c }); }
      if (r.pooled && r.pooled.length) throw forbidden("the roster refuses this operation: its signer is not a member", "roster_refused");
      const after = await R.build();
      if (after.diverged && !(before && before.diverged)) throw new HttpError(409, "these roster operations would leave the member list unsettled (red team R14-03): refused", { code: "roster_diverged" });
      for (const op of ops) {
        if (after.orphans.includes(op.id)) throw new HttpError(409, "a roster operation names operations this server does not have: read the roster again", { code: "roster_parents" });
        if (!after.applied.has(op.id)) throw forbidden("the roster refuses this operation: " + (after.ignored.get(op.id) || "ignored"), "roster_refused");
      }
      if (before) for (const id of before.applied) if (!after.applied.has(id)) throw new HttpError(409, "this operation would undo another one: read the roster again", { code: "roster_conflict" });
      // space.json follows the roster
      for (const op of ops) {
        const o = op.op;
        if (o.type === "genesis") continue;
        if (o.type === "add") {
          const t = memberByKid(sp, o.kid);
          if (!t || t.status === "removed") throw new HttpError(409, "the roster adds a key no member of this space has", { code: "roster_unknown_member" });
          for (const n of o.nodes || []) if (!(t.m.nodes || []).includes(n)) throw new HttpError(409, "the roster gives a member a node it did not register", { code: "roster_node" });
          if (t.status === "pending") {
            const { inviteId, requestedAt, ...m } = t.m; delete sp.pending[t.id];
            sp.members[t.id] = Object.assign(m, { role: o.role, addedBy: auth.memberId, addedAt: now(), inviteId, requestedAt });
            effects.push({ member: t.id, event: "approved" });
          } else { t.m.role = after.role(o.kid) || o.role; /* a key let in concurrently twice keeps its first add's role (R14-01) */ effects.push({ member: t.id, event: "role" }); }
          record(sp, auth.ns, "roster.add", { by: auth.memberId, member: t.id, role: o.role });
        } else if (o.type === "role") {
          const t = memberByKid(sp, o.kid); if (!t || t.status !== "active") throw new HttpError(409, "the roster names a key no active member has", { code: "roster_unknown_member" });
          const from = t.m.role; t.m.role = o.role; effects.push({ member: t.id, event: "role" });
          record(sp, auth.ns, "roster.role", { by: auth.memberId, member: t.id, from, role: o.role });
        } else if (o.type === "nodes") {
          const t = memberByKid(sp, o.kid); if (!t || t.status !== "active") throw new HttpError(409, "the roster names a key no active member has", { code: "roster_unknown_member" });
          for (const n of o.add) if (!(t.m.nodes || []).includes(n)) throw new HttpError(409, "the roster gives a member a node it did not register", { code: "roster_node" });
        } else if (o.type === "remove") {
          const t = memberByKid(sp, o.kid);
          if (t && t.status === "active") { t.m.removedAt = now(); t.m.removedBy = auth.memberId; effects.push({ member: t.id, event: t.id === auth.memberId ? "left" : "removed", gone: Object.assign({}, t.m) }); record(sp, auth.ns, t.id === auth.memberId ? "member.leave" : "member.remove", { by: auth.memberId, member: t.id, role: t.m.role, roster: true }); }
        } else if (o.type === "rotate") {
          sp.keyEpoch = o.epoch; record(sp, auth.ns, "roster.rotate", { by: auth.memberId, epoch: o.epoch }); effects.push({ member: auth.memberId, event: "rotate" });
        } else if (o.type === "checkpoint") {
          record(sp, auth.ns, "roster.checkpoint", Object.assign({ by: auth.memberId, n: o.n }, sp.cpAsk ? { notice: sp.cpAsk } : {})); delete sp.cpAsk;
        } else if (o.type === "transfer") {
          const t = memberByKid(sp, o.to); if (!t || t.status !== "active") throw new HttpError(409, "the roster names a key no active member has", { code: "roster_unknown_member" });
          t.m.role = "owner"; me.m.role = "admin"; sp.ownerId = t.id; effects.push({ member: t.id, event: "transfer" });
          record(sp, auth.ns, "transfer", { by: auth.memberId, member: t.id, roster: true });
        }
      }
      f.genesis = genesis; sp.keyEpoch = Math.max(Number(sp.keyEpoch) || 1, after.epoch || 1); // (R17-03: checkSync's bound)
      if (sp.rekeyFrom && !rekeyDue(sp)) delete sp.rekeyFrom; // the removal(s) a hosted organisation revoked are signed and rotated
      // R15-03: a checkpoint in use replaces the history before it (and what it fenced off)
      if (after.rootN > 0) { await R.prune(); f.ops = R.ops(); } else f.ops = f.ops.concat(ops);
      if (counted) { const keep = {}; for (const k of Object.keys(rate)) if (Array.isArray(rate[k]) && rate[k][0] === day) keep[k] = rate[k]; keep[kid] = [day, cur + counted]; f.rate = keep; }
      await atomicWrite(rosterFile(auth.ns), JSON.stringify(f));
      built.set(auth.ns, { n: f.ops.length, genesis: f.genesis, state: after.rootN > 0 ? await R.build() : after });
      insts.set(auth.ns, { R, n: f.ops.length, genesis: f.genesis, last: f.ops.length ? f.ops[f.ops.length - 1].id : "" }); if (insts.size > 100) insts.delete(insts.keys().next().value);
      return { ok: true, added: ops.map(o => o.id), epoch: after.epoch };
    });
    if (out.oldClients) throw new HttpError(409, "a member's device runs an older version of the app that does not know roster checkpoints: try again once every member has updated", { code: "roster_old_clients", members: out.oldClients, until: out.until });
    const live = getLive();
    for (const e of effects) {
      if (e.gone) {
        await revokeMemberTokens(auth.ns, e.gone);
        if (service && service.deltaLog && service.deltaLog.dropNodes) await service.deltaLog.dropNodes(auth.ns, e.gone.nodes || []);
        if (live) live.closeMember(auth.ns, e.member, e.event);
      } else if (live) live.memberEvent(auth.ns, e.member, e.event);
    }
    return send(res, 201, out);
  }

  /** GET /v1/spaces/:id/keys/mine (viewer+): the wraps of the space key the signed roster holds for the caller's kid. */
  async function keysMine(res, auth, sp, send) {
    e2eOnly(sp);
    const kid = myKid(auth); if (!kid) throw forbidden("this member has no device key for the end-to-end encrypted space", "no_kid");
    const f = await readRoster(auth.ns); const st = f.ops.length ? await stateOf(auth.ns, sp, f) : null;
    const wraps = {};
    if (st && st.isActive(kid)) for (const [e, m] of st.wraps) if (m.has(kid)) wraps[e] = m.get(kid);
    return send(res, 200, { kid, epoch: st ? st.epoch : 1, wraps }, { "Cache-Control": "no-store" });
  }

  /* ---------- sealed comment operations ---------- */
  async function readComments(ns) {
    try { const o = safeJsonParse(await fsp.readFile(commentsFile(ns), "utf8")); if (o && o.v === 1 && Array.isArray(o.ops)) return o; } catch (e) { if (e.code !== "ENOENT") throw e; }
    return { v: 1, seq: 0, floor: 0, ops: [] };
  }
  /** POST /v1/spaces/:id/comments in an e2e space (commenter+): {sealed} → stored as it is, for the members to apply. */
  async function postComment(req, res, auth, readJson, send) {
    const body = await readJson(req, 64 * 1024);
    const env = body && body.sealed;
    const err = commentShape(env); if (err) throw new HttpError(400, err, { code: "e2e_sealed" });
    const out = await update(auth.ns, async sp => {
      if (env.ch !== "space:" + sp.id) throw new HttpError(400, "a sealed comment of another space", { code: "e2e_sealed" });
      const me = lookup(sp, auth.memberId); if (!me || me.status !== "active" || env.kid !== me.m.kid) throw forbidden("seal comments with your own device key", "roster_signer");
      overEpoch(sp, env.epoch); // red team R18-I2: no comment under an epoch the roster has not reached
      const c = await readComments(auth.ns);
      // one member cannot fill the shared log (and push the others' comments out of it): a daily count per signing key
      const day = Math.floor(now() / DAY_MS); const rate = c.rate && typeof c.rate === "object" && !Array.isArray(c.rate) ? c.rate : {};
      const used = Object.prototype.hasOwnProperty.call(rate, env.kid) && Array.isArray(rate[env.kid]) && rate[env.kid][0] === day ? Number(rate[env.kid][1]) || 0 : 0;
      if (used >= CMT_DAY) throw new HttpError(429, `a member posts at most ${CMT_DAY} comment changes a day`, { code: "comments_rate", retryAfterMs: DAY_MS - (now() % DAY_MS) });
      const keep = {}; for (const k of Object.keys(rate)) if (Array.isArray(rate[k]) && rate[k][0] === day) keep[k] = rate[k]; keep[env.kid] = [day, used + 1]; c.rate = keep;
      const n = c.seq + 1; c.seq = n;
      c.ops.push({ n, at: now(), member: auth.memberId, env });
      if (c.ops.length > CMT_MAX) { const cut = c.ops.length - CMT_MAX; c.floor = c.ops[cut - 1].n; c.ops.splice(0, cut); }
      await atomicWrite(commentsFile(auth.ns), JSON.stringify(c));
      return { ok: true, n };
    });
    const live = getLive(); if (live && live.watcher) live.watcher.changed(auth.ns, { member: auth.memberId, at: now() });
    return send(res, 201, out);
  }
  /** GET /v1/spaces/:id/comments?since=n (viewer+): the sealed comment operations after n. */
  async function getComments(res, auth, sp, q, send) {
    e2eOnly(sp);
    const since = Math.max(0, Number.parseInt(String((q && q.since) || "0"), 10) || 0);
    const c = await readComments(auth.ns);
    const ops = c.ops.filter(o => o.n > since).slice(0, 500);
    return send(res, 200, { seq: c.seq, floor: c.floor, ops, more: ops.length === 500 }, { "Cache-Control": "no-store" });
  }

  /** Red team R17-03: an envelope under an epoch no rotation of the roster made (honest devices seal under keys the roster
      wrapped to them) is refused, so a member cannot plant a fabricated "newer key" claim on the other devices. */
  const overEpoch = (sp, epoch) => { if (epoch > (Number(sp.keyEpoch) || 1)) throw new HttpError(409, "sealed under a space key epoch the roster has not reached", { code: "e2e_epoch", epoch: Number(sp.keyEpoch) || 1 }); };
  /** src/app.js, for a member of an e2e space: a sync request carries v4 envelopes signed by this member's own kid only. */
  function checkSync(auth, sp, kind, body) {
    if (!sp || !sp.e2e) {
      if (kind === "delta" && isObj(body) && isObj(body.batch) && body.batch.v === 4) throw new HttpError(400, "signed v4 batches are for end-to-end encrypted spaces only");
      if (kind === "delta" && isObj(body) && body.have !== undefined && body.have !== null) throw new HttpError(400, "HAVE statements are for end-to-end encrypted spaces only");
      return;
    }
    const kid = myKid(auth);
    if (kind === "data") {
      const err = snapShape(body); if (err) throw new HttpError(400, err, { code: "e2e_v4" });
      if (body.ch !== "space:" + sp.id) throw new HttpError(400, "a snapshot sealed for another space", { code: "e2e_v4" });
      if (body.kid !== kid) throw forbidden("seal the snapshot with your own device key", "roster_signer");
      overEpoch(sp, body.epoch);
      return;
    }
    if (!isObj(body) || body.enc !== true) throw new HttpError(409, "this space is end-to-end encrypted: send sealed v4 batches", { code: "encrypted", encrypted: true });
    if (body.batch !== undefined && body.batch !== null) {
      const err = batchShape(body.batch); if (err) throw new HttpError(400, err, { code: "e2e_v4" });
      if (body.batch.ch !== "space:" + sp.id) throw new HttpError(400, "a batch sealed for another space", { code: "e2e_v4" });
      if (body.batch.kid !== kid) throw forbidden("sign the batch with your own device key", "roster_signer");
      overEpoch(sp, body.batch.epoch);
    }
    // step P5: a signed HAVE statement (the tombstone watermark), relayed opaquely: this member's own, for this space
    if (body.have !== undefined && body.have !== null) {
      if (!isObj(body.have) || body.have.ch !== "space:" + sp.id) throw new HttpError(400, "a HAVE statement for another space", { code: "e2e_v4" });
      if (body.have.devId !== kid) throw forbidden("relay only your own device's HAVE statements", "roster_signer");
    }
  }

  /** The keys a member brings to an e2e space (create, join): standard base64 SPKI, both, giving a kid. */
  function memberKeys(sp, keys) {
    if (!sp.e2e) return {};
    const kid = kidOf(keys.signPub, keys.dhPub);
    if (!kid) throw new HttpError(400, "an end-to-end encrypted space needs this device's public keys (signPub, dhPub)", { code: "e2e_keys" });
    return { kid };
  }

  /** In an e2e space, plain management routes would leave the roster behind: refused. */
  function refusePlain(sp, what) { if (sp && sp.e2e) throw new HttpError(409, `in an end-to-end encrypted space, ${what} is a signed roster operation (POST …/roster)`, { code: "e2e_roster" }); }
  /** Public keys of members and pending members, for admins of an e2e space (they wrap the key to them and sign add). */
  function viewKeys(sp, out, admin) {
    if (!sp.e2e) return out;
    const keys = m => (m && m.kid ? Object.assign({ kid: m.kid, signPub: m.signPub, dhPub: m.dhPub }, m.joinProof ? { proof: m.joinProof } : {}) : {});
    out.members = out.members.map(x => Object.assign(x, keys(sp.members[x.id])));
    // a hosted organisation took members out (src/spaces.js removeLibraryMembers): their tokens are revoked, but the signed
    // removal and the new key are an owner's or admin's device's work. kids: the revoked members still in the roster.
    const kids = sp.rekeyFrom ? revokedKids(sp) : null;
    if (kids && rekeyDue(sp, kids)) out.rekey = { kids, since: sp.rekeyFrom || null, epoch: Number(sp.keyEpoch) || 1 };
    if (admin && Array.isArray(out.pending)) out.pending = out.pending.map(x => Object.assign(x, keys(sp.pending[x.id]), { nodes: (sp.pending[x.id].nodes || []).slice(0, 8) }));
    return out;
  }

  /** /v1/spaces/:id/{roster, keys/mine, comments (GET)}; null when the path is none of these. */
  function route(req, res, { sub, M, auth, sp, readJson, send, q }) {
    if (sub[0] === "roster" && sub.length === 1 && (M === "GET" || M === "HEAD")) return getRoster(res, auth, sp, send);
    if (sub[0] === "roster" && sub.length === 1 && M === "POST") return postRoster(req, res, auth, readJson, send);
    if (sub[0] === "keys" && sub[1] === "mine" && sub.length === 2 && (M === "GET" || M === "HEAD")) return keysMine(res, auth, sp, send);
    if (sub[0] === "comments" && sub.length === 1 && (M === "GET" || M === "HEAD")) return getComments(res, auth, sp, q, send);
    if (sub[0] === "comments" && sub.length === 1 && M === "POST" && sp.e2e) return postComment(req, res, auth, readJson, send);
    return null;
  }
  return { route, checkSync, memberKeys, refusePlain, viewKeys, kidOf, readRoster, stateOf };
}

module.exports = { createSpaceE2E, kidOf, batchShape, snapShape, commentShape, extraField, channelOk, counterOk, sealOk, signedOk };
