/* Trellis signed roster (docs/P2P-MULTIUSER-PLAN.md "F-C"; CONTRACT.md "Signed roster"). Pure: no I/O, no globals
 * besides its own name and lib/bytes.js (TrellisBytes, required in Node, vendored next to it); a classic script in the page and a CommonJS module in Node (vendored to the server as
 * vendor/roster.js by server/scripts/vendor.js: the server's end-to-end encrypted spaces, src/space-e2e.js).
 *
 * A roster binds device or member keys (kid = identity fingerprint, js/spaces/identity.js) to roles and to the HLC node ids they
 * may write under. It is a hash-linked DAG of signed operations; every device that holds the same set of operations
 * computes the same roster, whatever order they arrived in.
 *
 *   op   = {v: 1, ch, id, parents: [id…], at: hlc, by: kid, sig, op: {type, …}}
 *   id   = hex SHA-256 of canon({v, ch, parents, at, by, op}) (canon: JSON with object keys sorted; parents sorted, unique)
 *   sig  = ECDSA P-256 / SHA-256 (IEEE P1363 r||s, base64) by `by` over UTF-8 "trellis-roster-v1\n" + id
 *   op.type:
 *     genesis  {admin: kid, signPub, dhPub?, name, kind: "p2p" | "space", nodes?: [node], wrap?}   parents [], by = admin;
 *              wrap: epoch 1's key wrapped to the admin itself (E2E spaces: the creator's own copy, signed like every wrap)
 *     add      {kid, signPub, dhPub?, role, nodes?: [node], name?, wrap?}   wrap: the current epoch's key wrapped to kid
 *     role     {kid, role}
 *     nodes    {kid, add: [node]}
 *     remove   {kid, cutoff: {node: seq | {seq, iv, h?}}}   the removed key's batches past cutoff[node] (0 when unnamed) are refused;
 *              a chain point {seq, iv, h} (R13-06) also pins the batch at seq (its IV and SHA-256 of its signature)
 *     rotate   {epoch: current + 1, wraps: {kid: wrapped}}
 *     transfer {to: kid}                     space rosters only: the owner hands over, and becomes an admin
 *     checkpoint {n, prev, state, owners}    the owner's (p2p: the genesis admin's) snapshot of the roster (R15-03, below)
 *   Keys are self-certifying: a genesis or add op is well formed only if kid = fingerprint(signPub, dhPub), so the key of a
 *   kid is the same in every op that names it, and signatures verify independently of the order.
 *
 * Linearisation (deterministic): topological order over the ops that descend from the pinned genesis; among the ops
 * whose parents are all placed, the one whose signer has the highest precedence in the roster as computed so far
 * (owner > admin > other active member > anyone else), then the smaller effective HLC, then the smaller id. An op is
 * applied only if its signer holds the role it needs in the op's causal past (and, except for a removal or a role
 * change, still at that position); otherwise it is kept but ignored (reason in state.ignored), so every device computes
 * the same roster. Ops whose parents are missing wait (state.orphans).
 * Red team R13-01 / R14: a removal wins over its target's concurrent ops (every op of the removed key that the removal does
 * not descend from is ignored, "revoked"), a demotion or a transfer over the demoted key's concurrent management ops; but
 * a removal or demotion takes its authority from its own causal past (the signer's add and role changes it descends
 * from), so mutually concurrent removals both apply and a removed key's counter-removal on old parents never undoes its
 * own removal (R14-01); a key let in concurrently with its adder's removal cannot remove that remover; the revocations
 * are recomputed every round from what the round before applied (R14-02), at most LIMITS.MAX_ROUNDS rounds (16), after
 * which the roster is refused (state.diverged; addSettled keeps such ops out, R14-03). A rotation's wraps count only for
 * members whose add it descends from. HLC: an op stamped no later than a parent is ordered just past its latest parent
 * (R14-11: R13-01 ignored it, which locked out rosters written at 089888a by devices with skewed clocks); signers still
 * stamp past their parents (atFor / atAfter).
 *
 * Roles. kind "p2p" (one user's devices): admin, device; admins add, re-role and remove devices and admins, and rotate.
 *   kind "space" (E2E shared spaces): owner > admin > editor, commenter, viewer; the owner manages everyone and transfers;
 *   admins manage editors, commenters and viewers and rotate. Any active member may claim new nodes for itself and leave
 *   (remove itself), except the owner. A node belongs to the first key that claims it, for ever (a removed key's nodes
 *   stay bound to it, frozen at the cutoff), and a removed kid never comes back (new keys are needed).
 *
 * Red team R15: ops are verified when added (unknown signers wait in a memory pool), heads() names applied ops only, a
 *   signer holds a bounded number of ops, the owner's remove / rotate / checkpoint have a reserve past MAX_OPS, and a
 *   checkpoint becomes the root the roster is computed from (its past may be pruned); a revoked removal or demotion still
 *   holds in the causal past of ops that did not see what revoked it ("ghosts"); a P2P group's genesis admin key is
 *   removed by no other key.
 * Red team R16: an op a manager's op names (directly or through ops so named) is taken past its signer's budget, so budgets
 *   never split the stored sets (R16-02); a space checkpoint whose past is held only in part is refused, and prev is bound
 *   when held; state.rootChecked tells whether the root checkpoint was verified from its history (R16-01).
 * Bounds: MAX_OPS operations (2,000: storage refuses more, and the linear order applies at most that many), MAX_MEMBERS
 *   keys (500, removed ones included), MAX_PARENTS (32), MAX_OP_BYTES (64 KB of canonical JSON), MAX_NODES per key (32),
 *   depth checked on the raw text before parsing (red team R4-01). Maps keyed by kid / node, never plain objects
 *   (red team R4 / R5 prototype lessons); JSON maps in ops (cutoff, wraps) are read through validated own keys only.
 *
 * API: TrellisRoster.create(ch, {genesis?, crypto?}) → roster {add(ops) → {added, rejected, pooled}, addSettled(ops), build(), ops(),
 *        heads(max?, notKid?), has(id), size, pooled, countOf(kid), checkpointBody(), prune()}; TrellisRoster.snapshotOf(state)
 *      TrellisRoster.build(ch, ops, opts) → state (one shot)
 *      TrellisRoster.signOp({ch, parents, at, by, op}, signer {kid, sign(bytes) → Uint8Array}, crypto?) → op
 *      TrellisRoster.fingerprint(signPub, dhPub?, crypto?) → kid; canon(x); parseOp(textOrObject); depthOk(text, max)
 *   state: {ch, genesis, kind, name, epoch, members: Map, nodes: Map, order, applied, ignored, orphans, diverged, rounds,
 *           member(kid), role(kid), isActive(kid), nodeOwner(node), cutoffFor(node), wrapFor(kid, epoch?), digest()}
 *   crypto adapter: {sha256(bytes) → Uint8Array, verify(spkiB64, bytes, sigB64) → boolean} (either may return a promise);
 *   the default uses WebCrypto (globalThis.crypto.subtle: browsers, WebViews, Node ≥ 19).
 *
 * Loaded on demand by js/spaces/p2p.js (LIBS) and js/spaces/spaces.js (E2E_LIBS). No ACT handlers, hooks or settings.
 * Tests: test/roster.test.js, test/identity.test.js, test/p2p-converge.test.js, test/spaces-e2e.test.js, test/r14.test.js,
 * test/r15.test.js, server/test/redteam-r13.test.js. */
import { depthOk, fromB64, toB64, hex, base32 } from "./bytes.js";
// @ts-ignore: a page global (lib/bytes.js loads first), required in Node
const V = 1;
/* R15-01/03: MAX_POOL ops whose signer is not known yet wait in memory (never stored, gossiped or counted); a signer holds
   at most MAX_PER_MEMBER stored ops (MAX_PER_ADMIN for a key an owner or admin made an admin or owner; the owner: no
   limit); the owner's remove, rotate and checkpoint ops may use RESERVE more places past MAX_OPS; a checkpoint is at most
   MAX_CP_BYTES with MAX_CP_PARENTS parents, MAX_CP_OWNERS transfers in its owner chain and MAX_CP_EPOCHS epochs of wraps. */
const LIMITS = { MAX_OPS: 2000, MAX_MEMBERS: 500, MAX_PARENTS: 32, MAX_OP_BYTES: 65536, MAX_NODES: 32, MAX_DEPTH: 6, MAX_NAME: 128, MAX_WRAP: 1024, MAX_PUB: 256, MAX_ROUNDS: 16,
  MAX_POOL: 256, MAX_PER_MEMBER: 64, MAX_PER_ADMIN: 600, RESERVE: 128, MAX_CP_BYTES: 524288, MAX_CP_PARENTS: 256, MAX_CP_OWNERS: 16, MAX_CP_EPOCHS: 2 };
const KID_RE = /^[a-z2-7]{26}$/;
const NODE_RE = /^[0-9a-z]{1,16}$/;
const ID_RE = /^[0-9a-f]{64}$/;
const HLC_RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
const CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const WRAP_RE = /^[A-Za-z0-9_.-]+$/;
const IV_RE = /^[A-Za-z0-9+/]{16}$/, H_RE = /^[A-Za-z0-9+/]{43}=?$/;
/** @type {Record<string, string[]>} */
const ROLES = { p2p: ["admin", "device"], space: ["owner", "admin", "editor", "commenter", "viewer"] };
const TYPES = ["genesis", "add", "role", "nodes", "remove", "rotate", "transfer", "checkpoint"];
const CUT_RE = /^[0-9a-z]{1,16}:\d{1,15}(:[A-Za-z0-9+/]{16}(:[A-Za-z0-9+/]{43}=?)?)?$/, EP_RE = /^[1-9]\d{0,8}$/;
const SIG_PREFIX = "trellis-roster-v1\n";
const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
const err = (/** @type {string} */ code, /** @type {string} */ message) => ({ code, message });

/* ---------- canonical JSON, depth check ---------- */
/** JSON with object keys sorted (undefined members dropped); throws on non-finite numbers and non-JSON values. @param {any} x @returns {string} */
function canon(x) {
  if (x === null || typeof x === "string" || typeof x === "boolean") return JSON.stringify(x);
  if (typeof x === "number") { if (!Number.isFinite(x)) throw err("bad_op", "Not a finite number."); return JSON.stringify(x); }
  if (Array.isArray(x)) return "[" + x.map(canon).join(",") + "]";
  if (typeof x === "object") return "{" + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}";
  throw err("bad_op", "Not a JSON value.");
}
/** Depth of a parsed value (objects handed over already parsed). @param {any} x @param {number} max @param {number} [d] @returns {boolean} */
function depthObj(x, max, d = 0) {
  if (x === null || typeof x !== "object") return true;
  if (d >= max) return false;
  for (const k of Object.keys(x)) if (!depthObj(x[k], max, d + 1)) return false;
  return true;
}

/* ---------- crypto ---------- */
/** @returns {any} */
const subtle = () => { const c = typeof globalThis !== "undefined" ? /** @type {any} */ (globalThis).crypto : null; if (!c || !c.subtle) throw err("no_crypto", "WebCrypto is unavailable."); return c.subtle; };
const pubCache = new Map();
const WEBCRYPTO = {
  /** @param {Uint8Array} bytes */
  async sha256(bytes) { return new Uint8Array(await subtle().digest("SHA-256", bytes)); },
  /** @param {string} spki @param {Uint8Array} bytes @param {string} sig */
  async verify(spki, bytes, sig) {
    try {
      let k = pubCache.get(spki);
      if (!k) { k = await subtle().importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]); if (pubCache.size > 1000) pubCache.clear(); pubCache.set(spki, k); }
      return !!(await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sig), bytes));
    } catch (e) { return false; }
  },
};
/** kid = base32(SHA-256(spki(sign) || spki(dh)))[0..26]; dh may be absent (a signing-only key, e.g. a P2P admin key). @param {string} signPub @param {string} [dhPub] @param {any} [crypto] */
async function fingerprint(signPub, dhPub, crypto) {
  const a = fromB64(signPub), b = dhPub ? fromB64(dhPub) : new Uint8Array(0);
  const all = new Uint8Array(a.length + b.length); all.set(a, 0); all.set(b, a.length);
  return base32(await (crypto || WEBCRYPTO).sha256(all)).slice(0, 26);
}

/* ---------- op shape ---------- */
const str = (/** @type {any} */ s, /** @type {number} */ max) => typeof s === "string" && s.length <= max;
const pub = (/** @type {any} */ s) => str(s, LIMITS.MAX_PUB) && s.length >= 16 && B64_RE.test(s);
/** Whether a is a list of distinct valid HLC node ids, at most MAX_NODES long (need: at least one). */
const nodeList = (/** @type {any} */ a, /** @type {boolean} */ need) => Array.isArray(a) && a.length <= LIMITS.MAX_NODES && (!need || a.length > 0) && a.every(n => typeof n === "string" && NODE_RE.test(n)) && new Set(a).size === a.length;
const onlyKeys = (/** @type {any} */ o, /** @type {string[]} */ keys) => Object.keys(o).every(k => keys.includes(k));
const anyRole = (/** @type {any} */ r) => typeof r === "string" && (ROLES.p2p.includes(r) || ROLES.space.includes(r));
/** A JSON map with validated own keys → [[key, value]]; null when a key or value is malformed. @param {any} o @param {RegExp} keyRe @param {(v: any) => boolean} ok @param {number} max */
function entries(o, keyRe, ok, max) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const ks = Object.keys(o); if (ks.length > max) return null;
  const out = []; for (const k of ks) { if (!keyRe.test(k) || !ok(o[k])) return null; out.push([k, o[k]]); }
  return out;
}
/** A cutoff value: a seq (the first format), or a chain point {seq, iv, h?} (red team R13-06: the removed key's batch at
    seq must have exactly that IV and, with h, the SHA-256 of its signature, base64). @param {any} v */
const cutVal = v => (Number.isSafeInteger(v) && v >= 0) || (!!v && typeof v === "object" && !Array.isArray(v) && onlyKeys(v, ["seq", "iv", "h"]) && Number.isSafeInteger(v.seq) && v.seq >= 0 && typeof v.iv === "string" && IV_RE.test(v.iv) && (v.h === undefined || (typeof v.h === "string" && H_RE.test(v.h))));
/** An optional field: absent, or ok. @param {any} v @param {(v: any) => boolean} ok */
const optional = (v, ok) => v === undefined || ok(v);
const kidText = (/** @type {any} */ v) => KID_RE.test(String(v));
const wrapText = (/** @type {any} */ v) => str(v, LIMITS.MAX_WRAP) && WRAP_RE.test(v);
const nameText = (/** @type {any} */ v) => str(v, LIMITS.MAX_NAME);
const anyNodes = (/** @type {any} */ v) => nodeList(v, false);
/** op.type → whether an inner body of that type has exactly its fields, each well formed (the header lists them). @type {Record<string, (o: any) => boolean>} */
const INNER = {
  genesis: o => onlyKeys(o, ["type", "admin", "signPub", "dhPub", "name", "kind", "nodes", "wrap"]) && kidText(o.admin) && pub(o.signPub) && optional(o.dhPub, pub) && nameText(o.name) && (o.kind === "p2p" || o.kind === "space") && optional(o.nodes, anyNodes) && optional(o.wrap, wrapText),
  add: o => onlyKeys(o, ["type", "kid", "signPub", "dhPub", "role", "nodes", "name", "wrap"]) && kidText(o.kid) && pub(o.signPub) && optional(o.dhPub, pub) && anyRole(o.role) && optional(o.nodes, anyNodes) && optional(o.name, nameText) && optional(o.wrap, wrapText),
  role: o => onlyKeys(o, ["type", "kid", "role"]) && kidText(o.kid) && anyRole(o.role),
  nodes: o => onlyKeys(o, ["type", "kid", "add"]) && kidText(o.kid) && nodeList(o.add, true),
  remove: o => onlyKeys(o, ["type", "kid", "cutoff"]) && kidText(o.kid) && !!entries(o.cutoff, NODE_RE, cutVal, LIMITS.MAX_NODES),
  rotate: o => onlyKeys(o, ["type", "epoch", "wraps"]) && Number.isSafeInteger(o.epoch) && o.epoch >= 2 && !!entries(o.wraps, KID_RE, wrapText, LIMITS.MAX_MEMBERS),
  transfer: o => onlyKeys(o, ["type", "to"]) && kidText(o.to),
  checkpoint: o => onlyKeys(o, ["type", "n", "prev", "state", "owners"]) && Number.isSafeInteger(o.n) && o.n >= 1 && typeof o.prev === "string" && ID_RE.test(o.prev) && cpState(o.state) &&
    Array.isArray(o.owners) && o.owners.length <= LIMITS.MAX_CP_OWNERS && o.owners.every((/** @type {any} */ t) => !!t && typeof t === "object" && !Array.isArray(t)),
};
/** The op's inner body is well formed (TYPES names the types, so no other key of INNER is ever read). @param {any} o */
const validInner = o => !!o && typeof o === "object" && !Array.isArray(o) && TYPES.includes(o.type) && INNER[o.type](o);
/** A checkpoint's state (R15-03): the roster at the checkpoint, flat (depth ≤ 6):
    {epoch, owner, members: [[kid, signPub, dhPub | "", role, "active" | "removed", name, [node…], ["node:seq[:iv[:h]]"…]]],
     wraps: {"<epoch>": {kid: wrap}}, epochOps: {"<epoch>": op id}} @param {any} x */
function cpState(x) {
  if (!x || typeof x !== "object" || Array.isArray(x) || !onlyKeys(x, ["epoch", "owner", "members", "wraps", "epochOps"])) return false;
  if (!Number.isSafeInteger(x.epoch) || x.epoch < 1 || !KID_RE.test(String(x.owner)) || !Array.isArray(x.members) || x.members.length > LIMITS.MAX_MEMBERS) return false;
  const seen = new Set();
  for (const m of x.members) {
    if (!Array.isArray(m) || m.length !== 8 || !KID_RE.test(String(m[0])) || seen.has(m[0]) || !pub(m[1]) || !(m[2] === "" || pub(m[2])) || !anyRole(m[3]) || (m[4] !== "active" && m[4] !== "removed") || !str(m[5], LIMITS.MAX_NAME) || !nodeList(m[6], false)) return false;
    if (!Array.isArray(m[7]) || m[7].length > LIMITS.MAX_NODES || !m[7].every((/** @type {any} */ c) => typeof c === "string" && CUT_RE.test(c))) return false;
    seen.add(m[0]);
  }
  const w = entries(x.wraps, EP_RE, v => !!entries(v, KID_RE, y => str(y, LIMITS.MAX_WRAP) && WRAP_RE.test(y), LIMITS.MAX_MEMBERS), LIMITS.MAX_CP_EPOCHS);
  return !!w && !!entries(x.epochOps, EP_RE, v => typeof v === "string" && ID_RE.test(v), LIMITS.MAX_CP_EPOCHS);
}
const bodyOf = (/** @type {any} */ op) => ({ v: op.v, ch: op.ch, parents: op.parents, at: op.at, by: op.by, op: op.op });
/** Shape check of a whole op (no crypto). @param {any} op @returns {string | null} an error code, or null */
function shapeError(op) {
  if (!op || typeof op !== "object" || Array.isArray(op)) return "bad_op";
  if (!onlyKeys(op, ["v", "ch", "id", "parents", "at", "by", "sig", "op"])) return "bad_op";
  if (op.v !== V) return "bad_version";
  if (typeof op.ch !== "string" || !CH_RE.test(op.ch)) return "bad_op";
  if (typeof op.id !== "string" || !ID_RE.test(op.id)) return "bad_op";
  const maxP = op.op && op.op.type === "checkpoint" ? LIMITS.MAX_CP_PARENTS : LIMITS.MAX_PARENTS; // (R15-03: a checkpoint folds every head)
  if (!Array.isArray(op.parents) || op.parents.length > maxP || !op.parents.every((/** @type {any} */ p) => typeof p === "string" && ID_RE.test(p))) return "bad_op";
  for (let i = 1; i < op.parents.length; i++) if (!(op.parents[i - 1] < op.parents[i])) return "bad_op"; // sorted, unique: one encoding per op
  if (typeof op.at !== "string" || op.at.length > 29 || !HLC_RE.test(op.at)) return "bad_op";
  if (typeof op.by !== "string" || !KID_RE.test(op.by)) return "bad_op";
  if (typeof op.sig !== "string" || op.sig.length > 200 || !B64_RE.test(op.sig)) return "bad_op";
  if (!depthObj(op, LIMITS.MAX_DEPTH)) return "too_deep";
  if (!validInner(op.op)) return "bad_op";
  if (op.op.type === "genesis" ? op.parents.length !== 0 || op.op.admin !== op.by : op.parents.length === 0) return "bad_op";
  return null;
}
/** A text or object → op (shape-checked, not verified). Throws {code}. @param {any} input */
function parseOp(input) {
  let op = input;
  if (typeof input === "string") {
    if (input.length > LIMITS.MAX_CP_BYTES) throw err("too_large", "A roster operation is too large.");
    if (!depthOk(input, LIMITS.MAX_DEPTH)) throw err("too_deep", "A roster operation is nested too deeply.");
    try { op = JSON.parse(input); } catch (e) { throw err("bad_op", "Not a roster operation."); }
    if (input.length > LIMITS.MAX_OP_BYTES && !(op && typeof op === "object" && op.op && op.op.type === "checkpoint")) throw err("too_large", "A roster operation is too large."); // (only a checkpoint may be larger, R15-03)
  }
  const code = shapeError(op); if (code) throw err(code, "Not a valid roster operation.");
  if (canon(op).length > (op.op.type === "checkpoint" ? LIMITS.MAX_CP_BYTES : LIMITS.MAX_OP_BYTES)) throw err("too_large", "A roster operation is too large.");
  return op;
}
/** @param {any} body @param {any} [crypto] */
async function opId(body, crypto) { return hex(await (crypto || WEBCRYPTO).sha256(enc(canon(body)))); }
/** Build and sign an op. signer: {kid, sign(bytes) → Uint8Array | base64} (js/spaces/identity.js, or any ECDSA P-256 key).
    @param {{ch: string, parents?: string[], at: string, by?: string, op: any}} f @param {{kid: string, sign: (b: Uint8Array) => any}} signer @param {any} [crypto] */
async function signOp(f, signer, crypto) {
  const body = { v: V, ch: f.ch, parents: [...new Set(f.parents || [])].sort(), at: f.at, by: f.by || signer.kid, op: f.op };
  const id = await opId(body, crypto);
  const s = await signer.sign(enc(SIG_PREFIX + id));
  const op = Object.assign({}, body, { id, sig: typeof s === "string" ? s : toB64(new Uint8Array(s)) });
  return parseOp(op);
}

/** An HLC later than every one of parentAts (an op must be, red team R13-01): `at` itself when it already is, else the
    latest parent's time and counter plus one, with at's node. @param {string} at @param {string[]} parentAts */
function atAfter(at, parentAts) {
  let max = ""; for (const a of parentAts) if (typeof a === "string" && a > max) max = a;
  if (!max || at > max) return at;
  let ms = parseInt(max.slice(0, 9), 36), c = parseInt(max.slice(9, 13), 36) + 1;
  if (c > 1679615) { ms++; c = 0; }
  return ms.toString(36).padStart(9, "0").slice(-9) + c.toString(36).padStart(4, "0") + at.slice(13);
}

/* ---------- the roster as computed from a set of verified ops ---------- */
/** @type {Record<string, number>} */
const RANK = { owner: 0, admin: 1 };
/** Management power of a role: a role op that lowers it, or a transfer (the old owner), is a demotion (red team R13-01). */
const power = (/** @type {string} */ kind, /** @type {string} */ role) => (kind === "p2p" ? (role === "admin" ? 1 : 0) : role === "owner" ? 2 : role === "admin" ? 1 : 0);
/** Ops that need management rights or touch another key: ignored when concurrent with their signer's demotion. @param {any} op */
const manageOp = op => { const o = op.op; return o.type === "add" || o.type === "role" || o.type === "rotate" || o.type === "transfer" || ((o.type === "remove" || o.type === "nodes") && o.kid !== op.by); };
/** @param {string} ch @param {any} gen */
function emptyState(ch, gen) {
  /** @type {Map<string, any>} */ const members = new Map();
  /** @type {Map<string, string>} */ const nodes = new Map();
  /** @type {Map<number, Map<string, string>>} */ const wraps = new Map();
  const st = {
    ch, genesis: gen ? gen.id : null, kind: gen ? gen.op.kind : null, name: gen ? gen.op.name : "", epoch: 1, genesisAdmin: gen ? gen.op.admin : null,
    /** the root the roster is computed from: the genesis, or the checkpoint in use (R15-03), and its n (0: the genesis) */ root: gen ? gen.id : null, rootN: 0,
    /** false when the root checkpoint's past was not held, so its state was taken on its owner chain alone (R16-01) */ rootChecked: true,
    /** op ids a checkpoint's state names from its causal past @type {Set<string>} */ before: new Set(),
    /** the causal past of the checkpoint in use, as held (prune() drops it) @type {Set<string>} */ past: new Set(),
    members, nodes, wraps,
    /** @type {string[]} */ order: [],
    /** @type {Set<string>} */ applied: new Set(),
    /** @type {Map<string, string>} */ ignored: new Map(),
    /** @type {string[]} */ orphans: [],
    /** removals and demotions applied: {kid, op, all} (R13-01) */ revoke: /** @type {any[]} */ ([]),
    /** op id → the op that gave its signer the role it acted with (R14-01: the authority chain) @type {Map<string, string>} */ authBy: new Map(),
    /** op id → the restricting entries it made [[kid, entry]] (R15: kept across rounds for revoked ops) @type {Map<string, any[]>} */ fx: new Map(),
    /** true when the revocations did not settle within LIMITS.MAX_ROUNDS (R14-03): callers refuse such a roster */ diverged: false, rounds: 0,
    /** Is op `a` an ancestor of (or equal to) op `b`? (set by linearise) @type {(a: string, b: string) => boolean} */ isAncestor: (a, b) => a === b,
    /** The epoch each rotation started at: epoch → the rotate op's id (epoch 1: the genesis). @type {Map<number, string>} */ epochOps: new Map(),
    /** @param {string} kid */ member: kid => (members.has(kid) ? publicMember(members.get(kid)) : null),
    /** @param {string} kid */ role: kid => { const m = members.get(kid); return m && m.status === "active" ? m.role : null; },
    /** @param {string} kid */ isActive: kid => { const m = members.get(kid); return !!m && m.status === "active"; },
    /** @param {string} node */ nodeOwner: node => nodes.get(node) || null,
    /** The highest seq accepted from node: null while its key is active (no limit), the removal's cutoff (0 when the
        removal named none) once it was removed, 0 for a node nobody owns. @param {string} node */
    cutoffFor: node => { const k = nodes.get(node); if (!k) return 0; const m = members.get(k); if (!m || m.status === "active") return null; return m.cutoff.has(node) ? m.cutoff.get(node) : 0; },
    /** The removal's chain point for node ({seq, iv, h?}, R13-06), or null (active, or a seq-only cutoff). @param {string} node */
    cutoffPoint: node => { const k = nodes.get(node); const m = k ? members.get(k) : null; return m && m.status !== "active" && m.cutoffPt.has(node) ? Object.assign({}, m.cutoffPt.get(node)) : null; },
    /** @param {string} kid @param {number} [epoch] */ wrapFor: (kid, epoch) => { const w = wraps.get(epoch || st.epoch); return (w && w.get(kid)) || null; },
    /** Canonical text of the computed roster (equal on every device holding the same ops). */
    digest: () => canon({ ch, genesis: st.genesis, kind: st.kind, name: st.name, epoch: st.epoch, order: st.order, ignored: [...st.ignored].sort(), orphans: st.orphans, diverged: st.diverged,
      members: [...members.keys()].sort().map(k => publicMember(members.get(k))),
      wraps: [...wraps.keys()].sort((a, b) => a - b).map(e => [e, [...(wraps.get(e) || new Map())].sort()]) }),
  };
  return st;
}
/** @param {any} m */
function publicMember(m) {
  return { kid: m.kid, signPub: m.signPub, dhPub: m.dhPub || null, role: m.role, name: m.name || "", nodes: [...m.nodes], status: m.status, addedBy: m.addedBy, addedAt: m.addedAt, addOp: m.addOp || null, removedAt: m.removedAt || null,
    cutoff: m.status === "removed" ? Object.fromEntries([...m.nodes].map(n => [n, m.cutoff.has(n) ? m.cutoff.get(n) : 0])) : null };
}
/** Can `by` manage `target` (add / re-role / remove) in this roster? */
function manages(/** @type {string} */ kind, /** @type {string} */ byRole, /** @type {string} */ targetRole) {
  if (kind === "p2p") return byRole === "admin";
  if (byRole === "owner") return targetRole !== "owner";
  if (byRole === "admin") return targetRole === "editor" || targetRole === "commenter" || targetRole === "viewer";
  return false;
}
/** Claim nodes for a member: every node new to the roster (first claim wins, for ever). */
function claim(/** @type {any} */ st, /** @type {any} */ m, /** @type {string[]} */ list) {
  if (m.nodes.size + list.length > LIMITS.MAX_NODES) return "nodes";
  for (const n of list) if (st.nodes.has(n)) return "node_taken";
  for (const n of list) { st.nodes.set(n, m.kid); m.nodes.add(n); }
  return null;
}
/** hist: the member's role and status changes in the order applied, [{op, role, status}] (R14-01: its role in an op's causal past). */
const newMember = (/** @type {any} */ f) => Object.assign({ name: "", nodes: new Set(), status: "active", cutoff: new Map(), cutoffPt: new Map(), hist: [] }, f);
/** The member's role and status in the causal past of op `id`: its last change that `id` descends from (null: none, it
    was not a member there). R14-01. @param {any} st @param {string} kid @param {string} id */
function causal(st, kid, id) {
  const m = st.members.get(kid); if (!m) return null;
  for (let i = m.hist.length - 1; i >= 0; i--) {
    const e = m.hist[i]; if (!st.isAncestor(e.op, id)) continue;
    // red team R15 (info): a removal or demotion revoked by an op the signer had not seen still holds in its causal past
    if (e.ghost && e.by.some((/** @type {string} */ r) => st.isAncestor(r, id))) continue;
    return e;
  }
  return null;
}
/** A role or status change that restricts its target (a removal, a demotion, the old owner of a transfer): remembered so
    that, once revoked, it still holds in the causal past of the ops that saw it but not what revoked it (red team R15). */
function restrict(/** @type {any} */ st, /** @type {any} */ t, /** @type {any} */ e) { t.hist.push(e); if (!st.fx.has(e.op)) st.fx.set(e.op, []); st.fx.get(e.op).push([t.kid, e]); }
/** A removal's cutoff for node: [seq, point | null]. */
const cutOf = (/** @type {any} */ v) => (typeof v === "number" ? [v, null] : [v.seq, v.h ? { seq: v.seq, iv: v.iv, h: v.h } : { seq: v.seq, iv: v.iv }]);
/* ---------- what each op does to the roster ----------
   One function per op.type, each (st, op, by) → null when applied, else the reason it is ignored. st: the roster so far;
   by: {role, member}, the signer's role for this op (apply below) and its member record. Every check comes before the
   first change of st, so a refused op leaves the roster as it was. */
/** The group's (p2p) admin key, like a space's owner, is removed or re-roled by no other key (red team R15 info). */
const guarded = (/** @type {any} */ st, /** @type {any} */ op) => st.kind === "p2p" && op.op.kid === st.genesisAdmin && op.op.kid !== op.by;
/** An add of a key the roster holds: let in concurrently by another op, the first add stands (role, nodes, wrap), and this
    one is kept so the ops that descend from it alone see the key in their causal past (R14-01); else the key is active
    already, or removed for good. */
function addAgain(/** @type {any} */ st, /** @type {any} */ op) {
  const o = op.op, t = st.members.get(o.kid);
  if (t.status !== "active" || st.isAncestor(t.addOp, op.id)) return "target";
  t.hist.push({ op: op.id, role: o.role, status: "active" }); return null;
}
function applyAdd(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op;
  if (!ROLES[st.kind].includes(o.role) || o.role === "owner") return "role";
  if (!manages(st.kind, by.role, o.role)) return "permission";
  if (st.members.has(o.kid)) return addAgain(st, op);
  if (st.members.size >= LIMITS.MAX_MEMBERS) return "members";
  const m = newMember({ kid: o.kid, signPub: o.signPub, dhPub: o.dhPub || null, role: o.role, name: o.name || "", addedBy: op.by, addedAt: op.at, addOp: op.id, hist: [{ op: op.id, role: o.role, status: "active" }] });
  if (o.nodes) { for (const n of o.nodes) if (st.nodes.has(n)) return "node_taken"; }
  st.members.set(o.kid, m); if (o.nodes) claim(st, m, o.nodes);
  if (o.wrap) { if (!st.wraps.has(st.epoch)) st.wraps.set(st.epoch, new Map()); st.wraps.get(st.epoch).set(o.kid, o.wrap); }
  return null;
}
function applyRole(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op, kind = st.kind, t = st.members.get(o.kid);
  if (!t || t.status !== "active" || !causal(st, o.kid, op.id)) return "target"; // (a key it has seen: its role change is that key's authority for what descends from it)
  if (guarded(st, op)) return "permission"; // (nor demoted: R15 info)
  if (!ROLES[kind].includes(o.role) || o.role === "owner") return "role";
  if (!manages(kind, by.role, t.role) || !manages(kind, by.role, o.role)) return "permission";
  const down = power(kind, o.role) < power(kind, t.role);
  if (down) st.revoke.push({ kid: t.kid, op: op.id, all: false });
  t.role = o.role; if (down) restrict(st, t, { op: op.id, role: o.role, status: "active" }); else t.hist.push({ op: op.id, role: o.role, status: "active" }); return null;
}
function applyNodes(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op, t = st.members.get(o.kid);
  if (!t || t.status !== "active") return "target";
  if (o.kid !== op.by && !manages(st.kind, by.role, t.role)) return "permission";
  return claim(st, t, o.add);
}
/** May this removal take key t out? */
function mayRemove(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by, /** @type {any} */ t) {
  const tPast = causal(st, t.kid, op.id); // the owner (here, or in the op's causal past: a transfer it does not descend from) never goes
  if (t.role === "owner" || (tPast && tPast.role === "owner")) return false;
  if (guarded(st, op)) return false; // R15 (info)
  return t.kid === op.by || manages(st.kind, by.role, t.role);
}
/** A second, concurrent removal of t: for each of its nodes the lower cutoff of the two stands, and for equal ones the
    chain point that sorts first, so the result does not depend on which was placed first (R14-01). */
function lowerCutoffs(/** @type {any} */ t, /** @type {any[][]} */ list) {
  /** @type {Map<string, any>} */ const given = new Map(); for (const [n, v] of list) if (t.nodes.has(n)) given.set(n, v);
  for (const n of t.nodes) {
    const [seq, pt] = given.has(n) ? cutOf(given.get(n)) : [0, null]; const cur = t.cutoff.has(n) ? t.cutoff.get(n) : 0;
    if (seq < cur) { t.cutoff.set(n, seq); if (pt) t.cutoffPt.set(n, pt); else t.cutoffPt.delete(n); }
    else if (seq === cur && pt && (!t.cutoffPt.has(n) || canon(pt) < canon(t.cutoffPt.get(n)))) { t.cutoff.set(n, seq); t.cutoffPt.set(n, pt); }
  }
}
function applyRemove(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op, t = st.members.get(o.kid);
  if (!t) return "target";
  if (!mayRemove(st, op, by, t)) return "permission";
  const list = entries(o.cutoff, NODE_RE, () => true, LIMITS.MAX_NODES) || [];
  if (t.status !== "active") {
    // removed already: by an op this one descends from → nothing left to do; by a concurrent one → both stand (they
    // may have been placed in either order), each node keeping the lower cutoff, and this one revokes too (R14-01)
    if (!t.removedOp || st.isAncestor(t.removedOp, op.id)) return "target";
    restrict(st, t, { op: op.id, role: t.role, status: "removed" });
    lowerCutoffs(t, list);
  } else {
    t.status = "removed"; t.removedAt = op.at; t.removedBy = op.by; t.removedOp = op.id; restrict(st, t, { op: op.id, role: t.role, status: "removed" });
    for (const [n, s] of list) { if (!t.nodes.has(n)) continue; const [seq, pt] = cutOf(s); t.cutoff.set(n, seq); if (pt) t.cutoffPt.set(n, pt); }
  }
  if (o.kid !== op.by) st.revoke.push({ kid: t.kid, op: op.id, all: true }); // (leaving revokes nothing: its own concurrent ops are its own word)
  return null;
}
function applyRotate(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op;
  if (st.kind === "p2p" ? by.role !== "admin" : by.role !== "owner" && by.role !== "admin") return "permission";
  if (o.epoch !== st.epoch + 1) return "epoch";
  /** @type {Map<string, string>} */ const w = new Map();
  // R13-01: a wrap goes only to a member whose add the rotation descends from (never one let in concurrently)
  for (const [k, v] of entries(o.wraps, KID_RE, () => true, LIMITS.MAX_MEMBERS) || []) { const t = st.members.get(k); if (t && t.status === "active" && st.isAncestor(t.addOp, op.id)) w.set(k, v); }
  st.epoch = o.epoch; st.wraps.set(o.epoch, w); st.epochOps.set(o.epoch, op.id); return null;
}
function applyTransfer(/** @type {any} */ st, /** @type {any} */ op, /** @type {any} */ by) {
  const o = op.op, signer = by.member;
  if (st.kind !== "space" || by.role !== "owner") return "permission";
  const t = st.members.get(o.to);
  if (!t || t.status !== "active" || o.to === op.by || !causal(st, o.to, op.id)) return "target";
  t.role = "owner"; signer.role = "admin"; t.hist.push({ op: op.id, role: "owner", status: "active" }); restrict(st, signer, { op: op.id, role: "admin", status: "active" });
  st.revoke.push({ kid: op.by, op: op.id, all: false }); return null;
}
/** op.type → its function. @type {Record<string, (st: any, op: any, by: any) => string | null>} */
const APPLY = {
  add: applyAdd, role: applyRole, nodes: applyNodes, remove: applyRemove, rotate: applyRotate, transfer: applyTransfer,
};
/** Apply one op at its place in the order → null when applied, else the reason it is ignored. */
function apply(/** @type {any} */ st, /** @type {any} */ op) {
  const o = op.op;
  if (o.type === "genesis") return "genesis"; // only the pinned genesis, placed first
  if (o.type === "checkpoint") return "checkpoint"; // only a valid one, as the root (R15-03)
  const signer = st.members.get(op.by);
  /* R14-01: a removal or a role change takes its authority from its causal past: the signer held the role in the roster
     its ancestors give, whatever was placed before it (a concurrent removal of the signer does not stop it: the
     revocation rule decides, so mutually concurrent removals both apply). Every other op needs its signer active here
     (one concurrent with its signer's removal is revoked by it either way). */
  const h = causal(st, op.by, op.id); if (!h || h.status !== "active") return "signer";
  let role = h.role; st.authBy.set(op.id, h.op);
  if (o.type !== "remove" && o.type !== "role") { if (!signer || signer.status !== "active") return "signer"; role = signer.role; }
  const act = APPLY[o.type]; return act ? act(st, op, { role, member: signer }) : "bad_op";
}
/* ---------- checkpoints (red team R15-03) ----------
   A checkpoint {type: "checkpoint", n, prev, state, owners} is signed by the owner (space) or the genesis admin key (p2p)
   on every head it has, and states the roster its causal past gives (cpState). The newest valid one (highest n, then the
   smaller id) is the root: the roster is its state plus the ops that descend from it, linearised as from a genesis; an op
   that neither descends from it nor is in its causal past is ignored ("fenced": a checkpoint closes what came before it,
   including what was concurrent with it), so its causal past may be dropped (prune()) and every device computes the same
   roster with or without that history. Valid: a device holding the whole causal past computes the state there and
   takes the checkpoint only if it was signed by that roster's owner (p2p: the genesis admin, still active) and states
   exactly that roster (snapshotOf); one that holds only the checkpoint (the past was dropped) checks the owner chain it
   carries: the genesis admin, then each transfer op (signed by the owner before it, to a key the state holds) up to the
   signer. A forged or stale state is so refused by every device that saw the history, and trusting the owner for the
   rest is no more than the owner can do anyway (it adds and removes anyone), except that it could restate history to a
   device that never saw it (docs/SECURITY-MODEL.md 5b). */
/** The checkpoint state of a computed roster (canonical: members by kid, nodes sorted; wraps and rotations of the newest
    LIMITS.MAX_CP_EPOCHS epochs). @param {any} st */
function snapshotOf(st) {
  const members = [...st.members.keys()].sort().map(k => {
    const m = st.members.get(k); const nodes = [...m.nodes].sort(); const removed = m.status !== "active";
    const cut = removed ? nodes.map(n => { const seq = m.cutoff.has(n) ? m.cutoff.get(n) : 0; const pt = m.cutoffPt.get(n); return n + ":" + seq + (pt ? ":" + pt.iv + (pt.h ? ":" + pt.h : "") : ""); }) : [];
    return [k, m.signPub, m.dhPub || "", m.role, removed ? "removed" : "active", removed ? "" : m.name || "", nodes, cut];
  });
  let owner = st.genesisAdmin; if (st.kind === "space") for (const [k, m] of st.members) if (m.status === "active" && m.role === "owner") owner = k;
  const wraps = /** @type {any} */ ({}), epochOps = /** @type {any} */ ({});
  for (let e = st.epoch; e > Math.max(0, st.epoch - LIMITS.MAX_CP_EPOCHS); e--) {
    const w = st.wraps.get(e); if (w && w.size) { const o = /** @type {any} */ ({}); for (const k of [...w.keys()].sort()) o[k] = w.get(k); wraps[String(e)] = o; }
    if (st.epochOps.has(e)) epochOps[String(e)] = st.epochOps.get(e);
  }
  return { epoch: st.epoch, owner, members, wraps, epochOps };
}
/** Start a computed roster from checkpoint cp's state. */
function restore(/** @type {any} */ st, /** @type {any} */ cp) {
  const s = cp.op.state;
  for (const a of s.members) {
    const m = newMember({ kid: a[0], signPub: a[1], dhPub: a[2] || null, role: a[3], name: a[5] || "", addedBy: cp.by, addedAt: cp.at, addOp: cp.id, hist: [{ op: cp.id, role: a[3], status: a[4] }] });
    if (a[4] !== "active") { m.status = "removed"; m.removedAt = cp.at; m.removedBy = cp.by; m.removedOp = cp.id; }
    for (const n of a[6]) { if (!st.nodes.has(n)) st.nodes.set(n, a[0]); m.nodes.add(n); }
    for (const c of a[7]) { const p = c.split(":"); if (!m.nodes.has(p[0])) continue; m.cutoff.set(p[0], Number(p[1])); if (p[2]) m.cutoffPt.set(p[0], p[3] ? { seq: Number(p[1]), iv: p[2], h: p[3] } : { seq: Number(p[1]), iv: p[2] }); }
    st.members.set(a[0], m);
  }
  st.epoch = s.epoch;
  for (const [e, w] of entries(s.wraps, EP_RE, () => true, LIMITS.MAX_CP_EPOCHS) || []) st.wraps.set(Number(e), new Map(/** @type {[string, string][]} */ (entries(w, KID_RE, () => true, LIMITS.MAX_MEMBERS) || [])));
  for (const [e, id] of entries(s.epochOps, EP_RE, () => true, LIMITS.MAX_CP_EPOCHS) || []) { st.epochOps.set(Number(e), id); st.before.add(id); }
}
/** Checkpoint cp's causal past, as held, and whether it is whole down to the genesis or to an earlier checkpoint (whose
    own past may have been dropped: the walk stops there, and the computation starts from it). @returns {{anc: Set<string>, whole: boolean}} */
function pastOf(/** @type {any} */ cp, /** @type {Map<string, any>} */ ops, /** @type {any} */ gen) {
  /** @type {Set<string>} */ const anc = new Set(); let whole = true, base = false; const q = [...cp.parents];
  while (q.length) {
    const id = /** @type {string} */ (q.pop()); if (anc.has(id)) continue; const op = ops.get(id); if (!op) { whole = false; continue; } anc.add(id);
    if (op.op.type === "checkpoint" && op.op.n < cp.op.n) { base = true; continue; }
    for (const p of op.parents) q.push(p);
  }
  return { anc, whole: whole && (anc.has(gen.id) || base) };
}
/** Is the checkpoint signed by the owner its state names, where its owner chain ends (p2p: by the genesis admin), and does
    its state hold that key active in that role? @param {any} cp @param {any} gen @param {string | null | undefined} chainEnd */
function signedByOwner(cp, gen, chainEnd) {
  const g = gen.op, s = cp.op.state, kind = g.kind;
  const signerOk = kind === "p2p" ? cp.by === g.admin && s.owner === g.admin && cp.op.owners.length === 0 : s.owner === cp.by && chainEnd === cp.by;
  const self = s.members.find((/** @type {any} */ a) => a[0] === cp.by);
  return signerOk && !!self && self[4] === "active" && self[3] === (kind === "p2p" ? "admin" : "owner");
}
/** Does prev (held) come right before checkpoint cp: the genesis for the first, else the checkpoint numbered one less in
    its causal past? */
function followsPrev(/** @type {any} */ cp, /** @type {any} */ prev, /** @type {Set<string>} */ anc) {
  if (prev.op.type === "genesis") return cp.op.n === 1;
  return prev.op.type === "checkpoint" && prev.op.n === cp.op.n - 1 && anc.has(prev.id);
}
/** What is wrong with a checkpoint whose past is held only in part, or null.
    R16-01: a checkpoint whose past is held only in part (one dangling parent next to the real heads) is no pruned
    history but a way around every check of a whole one (checkRestated): refused in a space (a P2P group's checkpoint is the
    genesis admin's, a key nobody removes, and a device there may hold a part of a past its peers pruned); prev, when
    held, is bound. */
function checkPartial(/** @type {any} */ cp, /** @type {Map<string, any>} */ ops, /** @type {any} */ gen, /** @type {Set<string>} */ anc) {
  if (gen.op.kind === "space" && [...anc].some(id => id !== gen.id)) return "checkpoint_past";
  return ops.has(cp.op.prev) && !followsPrev(cp, ops.get(cp.op.prev), anc) ? "checkpoint_prev" : null;
}
/** What is wrong with a checkpoint whose whole past is held, or null: pre, the roster that past gives, must be the one it
    states, signed by that roster's owner (p2p: the genesis admin, still active). */
function checkRestated(/** @type {any} */ cp, /** @type {any} */ pre, /** @type {any} */ gen) {
  if (pre.diverged || pre.orphans.length) return "checkpoint_past";
  if (cp.op.prev !== pre.root || cp.op.n !== pre.rootN + 1) return "checkpoint_prev";
  if (gen.op.kind === "p2p" ? !pre.isActive(cp.by) || pre.role(cp.by) !== "admin" || cp.by !== gen.op.admin : pre.role(cp.by) !== "owner") return "checkpoint_signer";
  return canon(snapshotOf(pre)) !== canon(cp.op.state) ? "checkpoint_state" : null;
}
/** The genesis and the ops named by ids, as a set of ops of its own. @returns {Map<string, any>} */
const subset = (/** @type {Map<string, any>} */ ops, /** @type {any} */ gen, /** @type {Set<string>} */ ids) => { /** @type {Map<string, any>} */ const sub = new Map([[gen.id, gen]]); for (const id of ids) sub.set(id, ops.get(id)); return sub; };
/** Op id → the ids of the ops that name it as a parent. @returns {Map<string, string[]>} */
function childrenOf(/** @type {Map<string, any>} */ ops) {
  /** @type {Map<string, string[]>} */ const kids = new Map();
  for (const [id, op] of ops) for (const p of op.parents) { if (!kids.has(p)) kids.set(p, []); /** @type {string[]} */ (kids.get(p)).push(id); }
  return kids;
}
/** Checkpoint cp and every held op that descends from it. @returns {Set<string>} */
function descendants(/** @type {any} */ cp, /** @type {Map<string, any>} */ ops, /** @type {Map<string, string[]>} */ kids) {
  /** @type {Set<string>} */ const desc = new Set([cp.id]); const dq = [cp.id];
  while (dq.length) for (const c of kids.get(/** @type {string} */ (dq.pop())) || []) if (!desc.has(c) && ops.has(c)) { desc.add(c); dq.push(c); }
  return desc;
}
/** The roster with a valid checkpoint cp as its root: cp's state and the ops that descend from it; every other op is
    accounted for (applied or ignored in cp's past, "checkpointed", "fenced", or an orphan).
    found: {anc: cp's causal past, pre: the roster that past gives (null: not held whole), bad: newer checkpoints refused}. */
function rosterFrom(/** @type {string} */ ch, /** @type {Map<string, any>} */ ops, /** @type {any} */ gen, /** @type {any} */ cp, /** @type {{anc: Set<string>, pre: any, bad: Map<string, string>}} */ { anc, pre, bad }) {
  const desc = descendants(cp, ops, childrenOf(ops)), sub = subset(ops, gen, desc);
  const st = lin(ch, sub, gen, cp, anc); st.past = anc; st.rootChecked = !!pre;
  for (const [id, why] of bad) if (desc.has(id)) st.ignored.set(id, why);
  if (pre) { for (const id of pre.applied) st.applied.add(id); for (const [id, w] of pre.ignored) st.ignored.set(id, w); st.order = pre.order.concat(st.order.slice(1)); }
  for (const id of ops.keys()) {
    if (sub.has(id) || (pre && (pre.applied.has(id) || pre.ignored.has(id)))) continue;
    if (anc.has(id)) st.ignored.set(id, "checkpointed");
    else if (ops.get(id).parents.every((/** @type {string} */ p) => ops.has(p))) st.ignored.set(id, "fenced");
    else st.orphans.push(id);
  }
  st.orphans.sort();
  return st;
}
/** Linearise verified ops from the pinned genesis, or from the newest valid checkpoint (R15-03), and compute the roster.
    ctx.cpOwner: checkpoint id → the key its owner chain ends at (verified in build(), the crypto being async).
    @param {string} ch @param {Map<string, any>} ops id → op (verified) @param {string | null} genesisId @param {{cpOwner: Map<string, string | null>}} [ctx] @returns {any} */
function linearise(ch, ops, genesisId, ctx) {
  const gen = genesisId ? ops.get(genesisId) : null;
  if (!gen || gen.op.type !== "genesis") { const st = emptyState(ch, null); st.orphans = [...ops.keys()].sort(); return st; }
  const cps = [...ops.values()].filter(o => o.op.type === "checkpoint").sort((a, b) => b.op.n - a.op.n || (a.id < b.id ? -1 : 1));
  /** @type {Map<string, string>} */ const bad = new Map();
  for (const cp of cps) {
    const { anc, whole } = pastOf(cp, ops, gen);
    /** @type {any} */ let pre = null; /** @type {string | null} */ let why = null;
    if (!signedByOwner(cp, gen, ctx && ctx.cpOwner ? ctx.cpOwner.get(cp.id) : null)) why = "checkpoint_signer";
    else if (!whole) why = checkPartial(cp, ops, gen, anc);
    else { pre = linearise(ch, subset(ops, gen, anc), genesisId, ctx); why = checkRestated(cp, pre, gen); }
    if (!why) return rosterFrom(ch, ops, gen, cp, { anc, pre, bad }); // the root: the checkpoint and what descends from it
    bad.set(cp.id, why);
  }
  const st = lin(ch, ops, gen, null);
  for (const [id, why] of bad) st.ignored.set(id, why);
  return st;
}
/** One linearisation from the genesis (base null) or from checkpoint base (ops: the genesis, base and what descends
    from it; anc: base's causal past). */
function lin(/** @type {string} */ ch, /** @type {Map<string, any>} */ ops, /** @type {any} */ gen, /** @type {any} */ base, /** @type {Set<string>} */ anc = new Set()) {
  /* Ancestry as bit sets over a topological order of the ops whose parents are all held (one Uint32Array per op: 2,000 ops
     take 500 KB), and each op's effective HLC (red team R14-11): its own when it is later than every parent's, else just
     past the latest parent's. An op stamped before a parent (a roster written at 089888a, which stamped the signer's wall
     clock) is ordered as if stamped right after it instead of being ignored: authority comes from the causal past
     (R14-01), so stamping early wins nothing it could not win by stamping just past its parents. */
  /** @type {Map<string, number>} */ const idx = new Map(); const topo = /** @type {string[]} */ ([]);
  { const kids = /** @type {Map<string, string[]>} */ (new Map()); const need = /** @type {Map<string, number>} */ (new Map()); const q = [];
    // (from a checkpoint, a parent outside it and what descends from it counts as placed: fenced or in its past, R15-03)
    for (const [id, op] of ops) { const ps = base ? op.parents.filter((/** @type {string} */ p) => ops.has(p)) : op.parents; need.set(id, ps.length); if (!ps.length) q.push(id); for (const p of ps) { if (!kids.has(p)) kids.set(p, []); /** @type {string[]} */ (kids.get(p)).push(id); } }
    q.sort();
    while (q.length) { const id = /** @type {string} */ (q.pop()); idx.set(id, topo.length); topo.push(id); for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) q.push(c); } } }
  const words = (topo.length + 31) >>> 5; const bits = /** @type {Map<string, Uint32Array>} */ (new Map()); const effAt = /** @type {Map<string, string>} */ (new Map());
  for (const id of topo) {
    const op = ops.get(id); const b = new Uint32Array(words); const pats = [];
    for (const p of op.parents) { const pb = bits.get(p); if (!pb) continue; for (let w = 0; w < words; w++) b[w] |= pb[w]; pats.push(/** @type {string} */ (effAt.get(p))); }
    const i = /** @type {number} */ (idx.get(id)); b[i >>> 5] |= 1 << (i & 31); bits.set(id, b);
    effAt.set(id, atAfter(op.at, pats));
  }
  const isAnc0 = (/** @type {string} */ a, /** @type {string} */ b) => { const i = idx.get(a), B = bits.get(b); return i !== undefined && !!B && (B[i >>> 5] & (1 << (i & 31))) !== 0; };
  // from a checkpoint: an op of its causal past (held, or named in its state) is an ancestor of the checkpoint's descendants
  const before = new Set(base ? Object.values(base.op.state.epochOps) : []);
  const isAnc = base ? (/** @type {string} */ a, /** @type {string} */ b) => (idx.has(a) ? isAnc0(a, b) : (anc.has(a) || before.has(a)) && idx.has(b) && (b === base.id || isAnc0(base.id, b))) : isAnc0;
  /* Red team R13-01 / R14-01/02/03. A removal or demotion wins over its target's concurrent ops: every applied op by the
     removed key that the removal does not descend from (a demotion or a transfer: every management op of the demoted
     key) is revoked, except a removal or demotion of the remover itself (mutually concurrent removals both apply), and
     except when the remover's own authority rests on an op the other side revokes (a key let in by a removed admin
     concurrently with its removal cannot remove that remover). Each round recomputes the revocations from the
     removals the previous round applied (a revocation caused by an op later revoked goes away, R14-02); the rounds
     stop when they repeat. A roster that does not settle within LIMITS.MAX_ROUNDS is refused: diverged, with every op any
     round revoked left out. */
  // the order is the first round's (signer precedence with nothing revoked): later rounds place the ops the same way
  /* Red team R15 (info): a revoked removal or demotion leaves a ghost in its target's history, effective for the ops that
     descend from it but not from any op that revoked it (their signer acted on a roster where it was removed or demoted),
     so a removed key's op never becomes valid through a revocation it had not seen (which made random histories with
     two or more admins oscillate). fx: the restricting entries each op made when last applied; by: who revoked it. */
  /** @type {Set<string>} */ let revoked = new Set(); const seen = /** @type {Set<string>[]} */ ([]); let order = /** @type {string[] | null} */ (null);
  /** @type {Map<string, any[]>} */ const fx = new Map(); let by = /** @type {Map<string, string[]>} */ (new Map());
  const dag = { ch, ops, gen, isAnc, effAt, base };
  for (let round = 0; round < LIMITS.MAX_ROUNDS; round++) {
    const st = run(dag, { revoked, fixed: order, fx, by }); order = st.order;
    for (const [id, list] of st.fx) fx.set(id, list);
    const r = revocations(st, ops, revoked); const next = r.next;
    if (next.size === revoked.size && [...next].every(id => revoked.has(id))) { st.rounds = round + 1; return st; }
    seen.push(next); revoked = next; by = r.by;
  }
  /** @type {Set<string>} */ const all = new Set(); for (const s of seen) for (const id of s) all.add(id);
  const st = run(dag, { revoked: all, fixed: order, fx, by }); st.diverged = true; st.rounds = LIMITS.MAX_ROUNDS; return st;
}
/** The ops a round's applied removals and demotions revoke (R13-01, R14-01/02), among the ops it applied or revoked. */
function revocations(/** @type {any} */ st, /** @type {Map<string, any>} */ ops, /** @type {Set<string>} */ was) {
  /** @type {Map<string, any>} */ const src = new Map(); for (const rv of st.revoke) src.set(rv.op, rv);
  /** @type {Map<string, string[]>} */ const hit = new Map();
  const pool = [...st.applied, ...was];
  for (const rv of st.revoke) {
    const list = [];
    for (const id of pool) {
      if (id === rv.op) continue; const y = ops.get(id);
      if (!y || y.by !== rv.kid || st.isAncestor(id, rv.op) || !(rv.all || manageOp(y))) continue;
      if (y.op.type === "remove" && y.op.kid === rv.kid) continue; // another removal of the same key: both stand
      list.push(id);
    }
    hit.set(rv.op, list);
  }
  /* Removals and demotions that revoke one another in a cycle (two keys removing each other concurrently, or a ring of
     them) all stand: the edges between them inside one strongly connected component (Tarjan) are dropped (R14-01). */
  /** @type {Map<string, number>} */ const comp = new Map(); const low = /** @type {Map<string, number>} */ (new Map()); const num = /** @type {Map<string, number>} */ (new Map());
  /** @type {string[]} */ const stack = []; const on = new Set(); let counter = 0;
  const visit = (/** @type {string} */ v) => {
    num.set(v, counter); low.set(v, counter); counter++; stack.push(v); on.add(v);
    for (const w of hit.get(v) || []) {
      if (!src.has(w)) continue;
      if (!num.has(w)) { visit(w); low.set(v, Math.min(/** @type {number} */ (low.get(v)), /** @type {number} */ (low.get(w)))); }
      else if (on.has(w)) low.set(v, Math.min(/** @type {number} */ (low.get(v)), /** @type {number} */ (num.get(w))));
    }
    if (low.get(v) === num.get(v)) { let w; do { w = /** @type {string} */ (stack.pop()); on.delete(w); comp.set(w, /** @type {number} */ (num.get(v))); } while (w !== v); }
  };
  for (const x of hit.keys()) if (!num.has(x)) visit(x);
  for (const [x, list] of hit) hit.set(x, list.filter(y => !(src.has(y) && comp.get(y) === comp.get(x))));
  // the authority chain of an op: the op that gave its signer its role, the one that gave that op's signer its role, …
  const basis = (/** @type {string} */ id) => { const out = new Set(); let x = st.authBy.get(id); while (x && !out.has(x) && out.size < LIMITS.MAX_OPS) { out.add(x); x = st.authBy.get(x); } return out; };
  /** @type {Map<string, string[]>} */ const cutBy = new Map();
  for (const [x, list] of hit) { const B = basis(x); if (!B.size) continue; const ys = list.filter(y => (hit.get(y) || []).some(z => B.has(z))); if (ys.length) cutBy.set(x, ys); }
  const dropped = (/** @type {string} */ x) => (cutBy.get(x) || []).some(y => !(cutBy.get(y) || []).includes(x));
  /** @type {Set<string>} */ const next = new Set(); const by = /** @type {Map<string, string[]>} */ (new Map());
  for (const [x, list] of hit) if (!dropped(x)) for (const y of list) { next.add(y); if (!by.has(y)) by.set(y, []); /** @type {string[]} */ (by.get(y)).push(x); }
  return { next, by };
}
/**
 * One linearisation with a set of revoked ops (placed, never applied).
 * @param {{ch: string, ops: Map<string, any>, gen: any, isAnc: (a: string, b: string) => boolean, effAt: Map<string, string>, base: any}} dag
 *   what every round shares: the ops, which one descends from which, their effective times, the checkpoint they start from
 * @param {{revoked: Set<string>, fixed: string[] | null, fx: Map<string, any[]>, by: Map<string, string[]>}} round
 *   what the rounds before found: the revoked ops and who revoked them (by), the entries each op made (fx), and the order
 *   to follow instead of picking (fixed; null in the first round)
 */
function run({ ch, ops, gen, isAnc, effAt, base }, { revoked, fixed, fx, by }) {
  const genesisId = gen.id;
  const st = emptyState(ch, gen);
  st.isAncestor = (a, b) => !!a && !!b && isAnc(a, b);
  const g = gen.op;
  const role0 = g.kind === "space" ? "owner" : "admin";
  if (base) { restore(st, base); st.root = base.id; st.rootN = base.op.n; }
  else {
    st.members.set(g.admin, newMember({ kid: g.admin, signPub: g.signPub, dhPub: g.dhPub || null, role: role0, addedBy: g.admin, addedAt: gen.at, addOp: genesisId, hist: [{ op: genesisId, role: role0, status: "active" }] }));
    if (g.nodes) claim(st, st.members.get(g.admin), g.nodes);
    if (g.wrap) st.wraps.set(1, new Map([[g.admin, g.wrap]]));
    st.epochOps.set(1, genesisId);
  }
  // children and in-degrees over the ops reachable from the genesis
  /** @type {Map<string, string[]>} */ const kids = new Map(); const need = /** @type {Map<string, number>} */ (new Map());
  for (const [id, op] of ops) {
    if (id === genesisId || op.op.type === "genesis" || (base && id === base.id)) continue;
    const ps = base ? op.parents.filter((/** @type {string} */ p) => ops.has(p)) : op.parents;
    need.set(id, ps.length);
    for (const p of ps) { if (!kids.has(p)) kids.set(p, []); /** @type {string[]} */ (kids.get(p)).push(id); }
  }
  const rank = (/** @type {string} */ by) => { const m = st.members.get(by); if (!m || m.status !== "active") return 3; const r = RANK[m.role]; return r === undefined ? 2 : r; };
  const at = (/** @type {string} */ id) => effAt.get(id) || ops.get(id).at;
  /** @type {string[]} */ let ready = [];
  const placed = (/** @type {string} */ id) => { for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) ready.push(c); } };
  st.order.push(genesisId); st.applied.add(genesisId);
  if (base) { st.order.push(base.id); st.applied.add(base.id); }
  // past MAX_OPS only the owner's remove, rotate and checkpoint (p2p: the genesis admin's) are taken, RESERVE of them (R15-03)
  const ownerOp = (/** @type {any} */ b) => (b.op.type === "remove" || b.op.type === "rotate" || b.op.type === "checkpoint") && (st.kind === "p2p" ? b.by === g.admin : st.role(b.by) === "owner");
  const place = (/** @type {any} */ b) => {
    st.order.push(b.id);
    if (st.order.length > LIMITS.MAX_OPS + LIMITS.RESERVE || (st.order.length > LIMITS.MAX_OPS && !ownerOp(b))) st.ignored.set(b.id, "limit");
    else if (revoked.has(b.id)) {
      st.ignored.set(b.id, "revoked");
      for (const [kid, e] of fx.get(b.id) || []) { const t = st.members.get(kid); if (t) t.hist.push(Object.assign({}, e, { ghost: true, by: by.get(b.id) || [] })); }
    }
    else { const why = apply(st, b); if (why) { st.ignored.set(b.id, why); st.authBy.delete(b.id); } else st.applied.add(b.id); }
  };
  if (fixed) { const inFixed = new Set(fixed); for (let i = base ? 2 : 1; i < fixed.length; i++) place(ops.get(fixed[i])); st.orphans = [...ops.keys()].filter(id => !inFixed.has(id)).sort(); return st; }
  placed(genesisId); if (base) placed(base.id);
  while (ready.length) {
    // pick: signer precedence in the roster so far, then effective HLC, then id (deterministic; bounded by MAX_OPS² comparisons)
    let bi = 0, b = ops.get(ready[0]), br = rank(b.by), ba = at(b.id);
    for (let i = 1; i < ready.length; i++) {
      const c = ops.get(ready[i]), cr = rank(c.by), ca = at(c.id);
      if (cr < br || (cr === br && (ca < ba || (ca === ba && c.id < b.id)))) { bi = i; b = c; br = cr; ba = ca; }
    }
    ready[bi] = ready[ready.length - 1]; ready.pop();
    place(b); placed(b.id);
  }
  const inOrder = new Set(st.order);
  st.orphans = [...ops.keys()].filter(id => !inOrder.has(id)).sort();
  return st;
}

/* ---------- a roster instance: stores verified ops, computes the state ---------- */
/* Red team R15-01: every op is verified before it is stored (signature by its signer's key, self-certifying keys, the
   pinned genesis only); an op whose signer is not known yet waits in a pool of LIMITS.MAX_POOL (memory only: never
   stored, gossiped, persisted or counted in heads()) until an op that lets the key in arrives. A key is known once the
   pinned genesis names it, an add op signed by a key an owner or admin made admin or owner ("managers") lets it in, or
   a valid checkpoint holds it: a member that may not add anyone cannot make sock keys that sign ops of their own.
   Red team R15-03: a signer holds at most LIMITS.MAX_PER_MEMBER stored ops (a manager LIMITS.MAX_PER_ADMIN, the owner
   (p2p: the genesis admin) no limit), so one member cannot fill the roster; past MAX_OPS the owner's remove, rotate and
   checkpoint ops still go in (LIMITS.RESERVE places), and its checkpoint lets prune() drop the history before it. */
/** @param {string} ch @param {{genesis?: string, crypto?: any}} [opts] */
function create(ch, opts = {}) {
  if (typeof ch !== "string" || !CH_RE.test(ch)) throw err("bad_channel", "Not a roster channel id.");
  const crypto = opts.crypto || WEBCRYPTO;
  /** @type {Map<string, any>} */ const ops = new Map(); // id → op, verified
  /** @type {Map<string, any>} */ const pool = new Map(); // id → op whose signer is not known yet (R15-01)
  /* Other signatures seen for an op id (the body is the same: the id is its hash). Fuzzing: a copy of a genuine op with a
     bad signature, sent in the same add() after it or pooled before it, made the genuine op be skipped and the copy
     refused, so anyone relaying ops could hold back a removal. Every signature seen is tried, at most MAX_ALT_SIGS per op. */
  /** @type {Map<string, string[]>} */ const altSigs = new Map();
  const MAX_ALT_SIGS = 4;
  const addAlt = (/** @type {any} */ op, /** @type {any} */ held) => {
    if (op.sig === held.sig) return;
    const l = altSigs.get(op.id) || []; if (l.length >= MAX_ALT_SIGS || l.includes(op.sig)) return;
    l.push(op.sig); altSigs.set(op.id, l); while (altSigs.size > LIMITS.MAX_POOL + 64) altSigs.delete(/** @type {string} */ (altSigs.keys().next().value));
  };
  /** @type {Map<string, string>} */ const keys = new Map(); // kid → signPub of the keys known (above)
  /** @type {Set<string>} */ const mgr = new Set(); // keys a manager made admin or owner (and the genesis admin, a checkpoint's owner and admins)
  /** @type {Map<string, number>} */ const count = new Map(); // signer → stored ops
  /** @type {Map<string, string | null>} */ const cpOwner = new Map(); // checkpoint id → where its owner chain ends
  let pinned = opts.genesis || null; let cache = /** @type {any} */ (null); let last = /** @type {any} */ (null);
  /** @type {Map<string, any>} */ let batch = new Map(); const sigOk = /** @type {Set<string>} */ (new Set()); // the add() in progress; manager ops whose signature checked (R16-02)
  const genesisOp = () => { if (pinned) return ops.get(pinned) || null; const g = [...ops.values()].filter(o => o.op.type === "genesis"); return g.length === 1 ? g[0] : null; };
  /** What one stored op tells about keys and managers (a key made a manager re-reads the ops it signed). */
  function learn(/** @type {any} */ first) {
    /** @type {string[]} */ const work = [];
    const grant = (/** @type {string} */ k) => { if (!mgr.has(k)) { mgr.add(k); work.push(k); } };
    const look = (/** @type {any} */ x) => {
      const y = x.op;
      if (y.type === "genesis") { if (!pinned || x.id === pinned) { keys.set(y.admin, y.signPub); grant(y.admin); } }
      else if (y.type === "checkpoint") { for (const a of y.state.members) { if (!keys.has(a[0])) keys.set(a[0], a[1]); if (a[3] === "owner" || a[3] === "admin") grant(a[0]); } }
      else if (mgr.has(x.by)) {
        if (y.type === "add") { if (!keys.has(y.kid)) keys.set(y.kid, y.signPub); if (y.role === "admin" || y.role === "owner") grant(y.kid); }
        else if (y.type === "role" && (y.role === "admin" || y.role === "owner")) grant(y.kid);
        else if (y.type === "transfer") grant(y.to);
      }
    };
    look(first);
    while (work.length) { const k = work.pop(); for (const x of ops.values()) if (x.by === k) look(x); }
  }
  function relearn() { keys.clear(); mgr.clear(); count.clear(); for (const op of topoOrder([...ops.values()])) { learn(op); count.set(op.by, (count.get(op.by) || 0) + 1); } }
  /** A list of ops with parents before children (Kahn over the list; ties by id). */
  function topoOrder(/** @type {any[]} */ list) {
    /** @type {Map<string, any>} */ const by = new Map(list.map(o => [o.id, o])); const need = /** @type {Map<string, number>} */ (new Map()); const kids = /** @type {Map<string, string[]>} */ (new Map());
    for (const o of list) { let n = 0; for (const p of o.parents) if (by.has(p)) { n++; if (!kids.has(p)) kids.set(p, []); /** @type {string[]} */ (kids.get(p)).push(o.id); } need.set(o.id, n); }
    const q = list.filter(o => !need.get(o.id)).map(o => o.id).sort().reverse(); const out = [];
    while (q.length) { const id = /** @type {string} */ (q.pop()); out.push(by.get(id)); for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) q.push(c); } }
    return out;
  }
  /** The owner chain a checkpoint carries (R15-03): the genesis admin, then each transfer, signed by the owner before
      it, to a key the checkpoint's state holds. → the key it ends at, or null. */
  async function chainEnd(/** @type {any} */ cp, /** @type {any} */ gen) {
    let owner = gen.op.admin, key = gen.op.signPub;
    /** @type {Map<string, any[]>} */ const mem = new Map(cp.op.state.members.map((/** @type {any[]} */ a) => [a[0], a]));
    for (const raw of cp.op.owners) {
      let t; try { t = parseOp(raw); } catch (e) { return null; }
      if (t.ch !== ch || t.op.type !== "transfer" || t.by !== owner || await opId(bodyOf(t), crypto) !== t.id || !(await crypto.verify(key, enc(SIG_PREFIX + t.id), t.sig))) return null;
      const a = mem.get(t.op.to); if (!a || await fingerprint(a[1], a[2] || undefined, crypto) !== a[0]) return null;
      owner = a[0]; key = a[1];
    }
    return owner;
  }
  /** → null (verified), "pool" (its signer is not known yet), or the code it is refused with. */
  async function check(/** @type {any} */ op) {
    const o = op.op;
    const sig = async (/** @type {string} */ k) => !!(await crypto.verify(k, enc(SIG_PREFIX + op.id), op.sig));
    if (o.type === "genesis") {
      if (pinned && op.id !== pinned) return "wrong_genesis";
      if (await fingerprint(o.signPub, o.dhPub, crypto) !== o.admin) return "bad_key";
      return (await sig(o.signPub)) ? null : "bad_signature";
    }
    if (o.type === "checkpoint") {
      const gen = genesisOp(); if (!gen) return "pool";
      const self = o.state.members.find((/** @type {any[]} */ a) => a[0] === op.by);
      if (!self || await fingerprint(self[1], self[2] || undefined, crypto) !== op.by) return "bad_key";
      if (!(await sig(self[1]))) return "bad_signature";
      const end = gen.op.kind === "p2p" ? (o.owners.length ? null : gen.op.admin) : await chainEnd(op, gen);
      if (end !== op.by) return "checkpoint_signer";
      cpOwner.set(op.id, end); return null;
    }
    const k = keys.get(op.by); if (!k) return "pool";
    if (!(await sig(k))) return "bad_signature";
    if (o.type === "add" && await fingerprint(o.signPub, o.dhPub, crypto) !== o.kid) return "bad_key";
    return null;
  }
  /** The key no per-signer limit applies to and whose remove / rotate / checkpoint may use the reserve. */
  const ownerKid = () => { const st = cache || last; if (st && st.kind === "space") { for (const [k, m] of st.members) if (m.status === "active" && m.role === "owner") return k; } const g = genesisOp(); return g ? g.op.admin : null; };
  const ownerType = (/** @type {any} */ op) => op.op.type === "remove" || op.op.type === "rotate" || op.op.type === "checkpoint";
  /** Red team R16-02: a signer's budget must not split the stored sets (which ops a device holds would depend on the order
      they came in, and a removal naming the op a device refused would never apply there): an op that a manager's op
      (stored, or in this add() with a good signature) names as a parent, directly or through ops so named, is taken past
      the budget (MAX_OPS still bounds the whole). @param {string} id */
  async function needed(id) {
    /** @type {Map<string, any>} */ const all = new Map(ops); for (const m of [batch, pool]) for (const [k, o] of m) if (!all.has(k)) all.set(k, o);
    const want = new Set(), q = [];
    for (const o of all.values()) {
      if (o.op.type === "genesis" || !mgr.has(o.by)) continue;
      if (!ops.has(o.id) && !sigOk.has(o.id)) { const k = keys.get(o.by); if (!k || !(await crypto.verify(k, enc(SIG_PREFIX + o.id), o.sig))) continue; sigOk.add(o.id); }
      q.push(o);
    }
    while (q.length) for (const p of q.pop().parents) if (!want.has(p)) { want.add(p); if (p === id) return true; const po = all.get(p); if (po) q.push(po); }
    return false;
  }
  /** Store a verified op unless a limit refuses it → null or the code. */
  async function keep(/** @type {any} */ op) {
    if (op.op.type !== "genesis" && op.op.type !== "checkpoint" && (cache || last) && (cache || last).rootN > 0 && op.parents.every((/** @type {string} */ p) => !ops.has(p))) return "fenced"; // before the checkpoint in use
    const isOwner = op.op.type !== "genesis" && op.by === ownerKid();
    if (ops.size >= LIMITS.MAX_OPS) {
      if (!(ownerType(op) && ops.size < LIMITS.MAX_OPS + LIMITS.RESERVE)) return "roster_full";
      await r.build(); if (op.by !== ownerKid()) return "roster_full"; // (the owner as the roster gives it now)
    } else if (op.op.type !== "genesis" && !isOwner && (count.get(op.by) || 0) >= (mgr.has(op.by) ? LIMITS.MAX_PER_ADMIN : LIMITS.MAX_PER_MEMBER) && !(await needed(op.id))) return "signer_budget";
    ops.set(op.id, op); count.set(op.by, (count.get(op.by) || 0) + 1); learn(op); cache = null;
    return null;
  }
  const r = {
    ch,
    get size() { return ops.size; },
    /** Ops waiting for their signer's key (R15-01: memory only). */
    get pooled() { return pool.size; },
    get genesis() { return pinned; },
    has: (/** @type {string} */ id) => ops.has(id),
    /** Every stored op (for gossip), in a stable order (never a pooled one). */
    ops: () => [...ops.keys()].sort().map(id => ops.get(id)),
    /** Ops stored per signer (R15-03). @param {string} kid */
    countOf: kid => count.get(kid) || 0,
    /** Add ops (texts or objects): verified and stored (R15-01); an op whose signer is not known yet is pooled.
        → {added: [id], rejected: [{id, code}], pooled: [id]} */
    async add(/** @type {any[]} */ list) {
      const added = /** @type {string[]} */ ([]), rejected = /** @type {{id: string | null, code: string}[]} */ ([]), pooled = /** @type {string[]} */ ([]), fresh = /** @type {any[]} */ ([]), freshBy = new Map();
      for (const raw of Array.isArray(list) ? list : [list]) {
        let op; try { op = parseOp(raw); } catch (/** @type {any} */ e) { rejected.push({ id: raw && typeof raw === "object" && typeof raw.id === "string" ? raw.id.slice(0, 64) : null, code: (e && e.code) || "bad_op" }); continue; }
        if (ops.has(op.id)) continue;
        if (op.ch !== ch) { rejected.push({ id: op.id, code: "wrong_channel" }); continue; }
        if (await opId(bodyOf(op), crypto) !== op.id) { rejected.push({ id: op.id, code: "bad_id" }); continue; }
        if (pool.has(op.id)) { addAlt(op, pool.get(op.id)); continue; } // the same body (the id matches): another signature
        const dup = freshBy.get(op.id); if (dup) { addAlt(op, dup); continue; }
        fresh.push(op); freshBy.set(op.id, op);
      }
      batch = new Map(fresh.map(o => [o.id, o])); if (sigOk.size > 4 * LIMITS.MAX_OPS) sigOk.clear();
      const take = async (/** @type {any} */ op) => {
        let c = await check(op); if (c === "pool") return c;
        if (c === "bad_signature") for (const sig of altSigs.get(op.id) || []) { const o2 = Object.assign({}, op, { sig }); if (!(await check(o2))) { op = o2; c = null; break; } }
        pool.delete(op.id); altSigs.delete(op.id); const k = c || await keep(op); if (k) rejected.push({ id: op.id, code: k }); else added.push(op.id); return k;
      };
      for (const op of topoOrder(fresh)) if ((await take(op)) === "pool") { pool.set(op.id, op); pooled.push(op.id); while (pool.size > LIMITS.MAX_POOL) pool.delete(/** @type {string} */ (pool.keys().next().value)); }
      // pooled ops whose signer a stored op has let in since
      for (let more = true; more && pool.size;) { more = false; for (const op of topoOrder([...pool.values()])) if (keys.has(op.by) || op.op.type === "checkpoint") { if ((await take(op)) !== "pool") more = true; } }
      batch = new Map();
      return { added, rejected, pooled: pooled.filter(id => pool.has(id)) };
    },
    /** add(list), then refuse the lot (taken out again, code "diverges") when the roster would no longer settle while it
        did before (red team R14-03: a device never stores ops that make its roster refused). → {added, rejected, pooled} */
    async addSettled(/** @type {any[]} */ list) {
      const was = ops.size ? (await r.build()).diverged : false;
      const res = await r.add(list);
      if (!res.added.length || was || !(await r.build()).diverged) return res;
      for (const id of res.added) ops.delete(id);
      relearn(); cache = null;
      return { added: [], rejected: res.rejected.concat(res.added.map(id => ({ id, code: "diverges" }))), pooled: res.pooled };
    },
    /** Pin the genesis this device trusts (from pairing or joining). */
    pin(/** @type {string} */ id) { pinned = id; cache = null; relearn(); },
    /** Parents for the next op (R15-01): the heads among the ops the roster applied (and ops not computed yet), at most
        max: the owner's and admins' first, then the oldest, so signing folds the rest in step by step; not: a kid whose own
        ops are left out (R16-02: a removal never rests on its target's ops). @param {number} [max] @param {string} [not] */
    heads(max = LIMITS.MAX_PARENTS, not) {
      const st = cache || last; const orph = new Set(st ? st.orphans : []);
      const cand = [...ops.keys()].filter(id => (!st || !(st.rootN && id === st.genesis)) && (!st || st.applied.has(id) || !(st.ignored.has(id) || orph.has(id))) && (!not || ops.get(id).by !== not)); // (from a checkpoint the genesis is in every op's past)
      const named = new Set(); for (const id of cand) for (const p of ops.get(id).parents) named.add(p);
      const rank = (/** @type {string} */ id) => { const m = st && st.members.get(ops.get(id).by); return m && m.status === "active" && (m.role === "owner" || m.role === "admin") ? 0 : 1; };
      const hs = cand.filter(id => !named.has(id)).sort((a, b) => rank(a) - rank(b) || (ops.get(a).at < ops.get(b).at ? -1 : ops.get(a).at > ops.get(b).at ? 1 : a < b ? -1 : 1));
      return hs.slice(0, max).sort();
    },
    /** An HLC for a new op on these parents: at, or later than every parent's (R13-01). */
    atFor: (/** @type {string[]} */ parents, /** @type {string} */ at) => atAfter(at, parents.map(p => (ops.has(p) ? ops.get(p).at : ""))),
    /** The roster these ops give (cached until the next add). */
    async build() {
      if (cache) return cache;
      const g = genesisOp(); const gid = pinned || (g ? g.id : null);
      const st = linearise(ch, ops, gid && ops.has(gid) ? gid : null, { cpOwner });
      if (gid && !ops.has(gid)) st.ignored.set(gid, "genesis_missing");
      cache = st; last = st; return st;
    },
    /** R15-03: the parents and body of a checkpoint on the current heads, for the owner (p2p: the genesis admin) to sign:
        the state is computed over exactly those heads' causal past, as every verifier does; owners: the transfers from
        the genesis to the owner (the root checkpoint's chain, then the transfers applied since). → {parents, op} */
    async checkpointBody() {
      await r.build(); const parents = r.heads(LIMITS.MAX_CP_PARENTS); const g = genesisOp(); if (!g) throw err("no_genesis", "The roster has no genesis.");
      // (the walk stops at an earlier checkpoint, as verifiers' does: its own past may have been dropped)
      /** @type {Map<string, any>} */ const sub = new Map([[g.id, g]]); const q = parents.slice();
      while (q.length) { const id = /** @type {string} */ (q.pop()); const op = ops.get(id); if (!op || sub.has(id)) continue; sub.set(id, op); if (op.op.type !== "checkpoint") for (const p of op.parents) q.push(p); }
      const pre = linearise(ch, sub, g.id, { cpOwner });
      if (pre.diverged) throw err("diverged", "The roster does not settle: no checkpoint.");
      const root = ops.get(pre.root); const owners = root && root.op.type === "checkpoint" ? root.op.owners.slice() : [];
      for (const id of pre.order.slice(pre.order.indexOf(pre.root) + 1)) { const o = ops.get(id); if (o && o.op.type === "transfer" && pre.applied.has(id)) owners.push(o); }
      if (owners.length > LIMITS.MAX_CP_OWNERS) throw err("too_many_owners", "The space changed owners too often for a checkpoint.");
      return { parents, op: { type: "checkpoint", n: pre.rootN + 1, prev: pre.root, state: snapshotOf(pre), owners } };
    },
    /** R15-03: drop what the checkpoint in use makes useless (its causal past, ops it fenced off). → the ids dropped. */
    async prune() {
      const st = await r.build(); if (!st.rootN) return [];
      const out = [...ops.keys()].filter(id => id !== st.genesis && (st.past.has(id) || st.ignored.get(id) === "fenced"));
      for (const id of out) ops.delete(id);
      if (out.length) { relearn(); cache = null; await r.build(); }
      return out;
    },
  };
  if (pinned) relearn();
  return r;
}
/** One-shot: the roster a set of ops gives. @param {string} ch @param {any[]} list @param {{genesis?: string, crypto?: any}} [opts] */
async function build(ch, list, opts) { const r = create(ch, opts); await r.add(list); return r.build(); }

export { V, LIMITS, KID_RE, NODE_RE, CH_RE, ROLES, TYPES, SIG_PREFIX, canon, depthOk, parseOp, opId, signOp, fingerprint, base32, create, build, atAfter, snapshotOf, WEBCRYPTO };
export default { V, LIMITS, KID_RE, NODE_RE, CH_RE, ROLES, TYPES, SIG_PREFIX, canon, depthOk, parseOp, opId, signOp, fingerprint, base32, create, build, atAfter, snapshotOf, WEBCRYPTO };
