/* Vendored from the Trellis app (lib/roster.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis signed roster (docs/P2P-MULTIUSER-PLAN.md "F-C"; CONTRACT.md "Signed roster"). Pure: no I/O, no globals
 * besides its own name; a classic script in the page and a CommonJS module in Node (vendored to the server as
 * vendor/roster.js by server/scripts/vendor.js, not used by the server yet).
 *
 * A roster binds device or member keys (kid = identity fingerprint, js/identity.js) to roles and to the HLC node ids they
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
 *   Keys are self-certifying: a genesis or add op is well formed only if kid = fingerprint(signPub, dhPub), so the key of a
 *   kid is the same in every op that names it, and signatures verify independently of the order.
 *
 * Linearisation (deterministic): topological order over the ops that descend from the pinned genesis; among the ops
 * whose parents are all placed, the one whose signer has the highest precedence in the roster as computed so far
 * (owner > admin > other active member > anyone else), then the smaller HLC, then the smaller id. An op is applied only
 * if its signer is active and holds the role it needs at that position; otherwise it is kept but ignored (reason in
 * state.ignored), so every device computes the same roster. Ops whose parents are missing wait (state.orphans).
 * Red team R13-01: an op whose HLC is not later than every parent's is ignored ("at": nobody back-dates behind the ops it
 * names; signers use atFor / atAfter); a removal wins over its target's concurrent ops (every op of the removed key that
 * the removal does not descend from is ignored, "revoked"), a demotion or a transfer over the demoted key's concurrent
 * management ops, computed to a fixed point; a rotation's wraps count only for members whose add it descends from.
 *
 * Roles. kind "p2p" (one user's devices): admin, device; admins add, re-role and remove devices and admins, and rotate.
 *   kind "space" (E2E shared spaces): owner > admin > editor, commenter, viewer; the owner manages everyone and transfers;
 *   admins manage editors, commenters and viewers and rotate. Any active member may claim new nodes for itself and leave
 *   (remove itself), except the owner. A node belongs to the first key that claims it, for ever (a removed key's nodes
 *   stay bound to it, frozen at the cutoff), and a removed kid never comes back (new keys are needed).
 *
 * Bounds: MAX_OPS operations (2,000: storage refuses more, and the linear order applies at most that many), MAX_MEMBERS
 *   keys (500, removed ones included), MAX_PARENTS (32), MAX_OP_BYTES (64 KB of canonical JSON), MAX_NODES per key (32),
 *   depth checked on the raw text before parsing (red team R4-01). Maps keyed by kid / node, never plain objects
 *   (red team R4 / R5 prototype lessons); JSON maps in ops (cutoff, wraps) are read through validated own keys only.
 *
 * API: TrellisRoster.create(ch, {genesis?, crypto?}) → roster {add(ops), build(), ops(), heads(), has(id), size}
 *      TrellisRoster.build(ch, ops, opts) → state (one shot)
 *      TrellisRoster.signOp({ch, parents, at, by, op}, signer {kid, sign(bytes) → Uint8Array}, crypto?) → op
 *      TrellisRoster.fingerprint(signPub, dhPub?, crypto?) → kid; canon(x); parseOp(textOrObject); depthOk(text, max)
 *   state: {ch, genesis, kind, name, epoch, members: Map, nodes: Map, order, applied, ignored, orphans,
 *           member(kid), role(kid), isActive(kid), nodeOwner(node), cutoffFor(node), wrapFor(kid, epoch?), digest()}
 *   crypto adapter: {sha256(bytes) → Uint8Array, verify(spkiB64, bytes, sigB64) → boolean} (either may return a promise);
 *   the default uses WebCrypto (globalThis.crypto.subtle: browsers, WebViews, Node ≥ 19). */
"use strict";
const TrellisRoster = (() => {
  const V = 1;
  const LIMITS = { MAX_OPS: 2000, MAX_MEMBERS: 500, MAX_PARENTS: 32, MAX_OP_BYTES: 65536, MAX_NODES: 32, MAX_DEPTH: 6, MAX_NAME: 128, MAX_WRAP: 1024, MAX_PUB: 256 };
  const KID_RE = /^[a-z2-7]{26}$/;
  const NODE_RE = /^[0-9a-z]{1,16}$/;
  const ID_RE = /^[0-9a-f]{64}$/;
  const HLC_RE = /^[0-9a-z]{13}[0-9a-z]{1,16}$/;
  const CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/;
  const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
  const WRAP_RE = /^[A-Za-z0-9_.-]+$/;
  const IV_RE = /^[A-Za-z0-9+/]{16}$/, H_RE = /^[A-Za-z0-9+/]{43}=?$/;
  const ROLES = { p2p: ["admin", "device"], space: ["owner", "admin", "editor", "commenter", "viewer"] };
  const TYPES = ["genesis", "add", "role", "nodes", "remove", "rotate", "transfer"];
  const SIG_PREFIX = "trellis-roster-v1\n";
  const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const own = (/** @type {any} */ o, /** @type {string} */ k) => Object.prototype.hasOwnProperty.call(o, k);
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
  /** Nesting of [ and { in a JSON text, outside strings, never above max (red team R4-01: checked before parsing). @param {string} text @param {number} max */
  function depthOk(text, max) {
    let d = 0, inStr = false;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
      if (c === 34) inStr = true;
      else if (c === 123 || c === 91) { if (++d > max) return false; }
      else if (c === 125 || c === 93) d--;
    }
    return true;
  }
  /** Depth of a parsed value (objects handed over already parsed). @param {any} x @param {number} max @param {number} [d] @returns {boolean} */
  function depthObj(x, max, d = 0) {
    if (x === null || typeof x !== "object") return true;
    if (d >= max) return false;
    for (const k of Object.keys(x)) if (!depthObj(x[k], max, d + 1)) return false;
    return true;
  }

  /* ---------- crypto ---------- */
  const fromB64 = (/** @type {string} */ s) => { const bin = typeof atob === "function" ? atob(String(s)) : Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const toB64 = (/** @type {Uint8Array} */ u) => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64"); };
  const hex = (/** @type {Uint8Array} */ u) => { let o = ""; for (const x of u) o += x.toString(16).padStart(2, "0"); return o; };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  /** RFC 4648 base32, lower case, no padding. @param {Uint8Array} u */
  function base32(u) { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; }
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
  /** The op's inner body is well formed. @param {any} o */
  function validInner(o) {
    if (!o || typeof o !== "object" || Array.isArray(o) || !TYPES.includes(o.type)) return false;
    switch (o.type) {
      case "genesis": return onlyKeys(o, ["type", "admin", "signPub", "dhPub", "name", "kind", "nodes", "wrap"]) && KID_RE.test(String(o.admin)) && pub(o.signPub) && (o.dhPub === undefined || pub(o.dhPub)) && str(o.name, LIMITS.MAX_NAME) && (o.kind === "p2p" || o.kind === "space") && (o.nodes === undefined || nodeList(o.nodes, false)) && (o.wrap === undefined || (str(o.wrap, LIMITS.MAX_WRAP) && WRAP_RE.test(o.wrap)));
      case "add": return onlyKeys(o, ["type", "kid", "signPub", "dhPub", "role", "nodes", "name", "wrap"]) && KID_RE.test(String(o.kid)) && pub(o.signPub) && (o.dhPub === undefined || pub(o.dhPub)) && anyRole(o.role) && (o.nodes === undefined || nodeList(o.nodes, false)) && (o.name === undefined || str(o.name, LIMITS.MAX_NAME)) && (o.wrap === undefined || (str(o.wrap, LIMITS.MAX_WRAP) && WRAP_RE.test(o.wrap)));
      case "role": return onlyKeys(o, ["type", "kid", "role"]) && KID_RE.test(String(o.kid)) && anyRole(o.role);
      case "nodes": return onlyKeys(o, ["type", "kid", "add"]) && KID_RE.test(String(o.kid)) && nodeList(o.add, true);
      case "remove": return onlyKeys(o, ["type", "kid", "cutoff"]) && KID_RE.test(String(o.kid)) && !!entries(o.cutoff, NODE_RE, cutVal, LIMITS.MAX_NODES);
      case "rotate": return onlyKeys(o, ["type", "epoch", "wraps"]) && Number.isSafeInteger(o.epoch) && o.epoch >= 2 && !!entries(o.wraps, KID_RE, v => str(v, LIMITS.MAX_WRAP) && WRAP_RE.test(v), LIMITS.MAX_MEMBERS);
      case "transfer": return onlyKeys(o, ["type", "to"]) && KID_RE.test(String(o.to));
    }
    return false;
  }
  const bodyOf = (/** @type {any} */ op) => ({ v: op.v, ch: op.ch, parents: op.parents, at: op.at, by: op.by, op: op.op });
  /** Shape check of a whole op (no crypto). @param {any} op @returns {string | null} an error code, or null */
  function shapeError(op) {
    if (!op || typeof op !== "object" || Array.isArray(op)) return "bad_op";
    if (!onlyKeys(op, ["v", "ch", "id", "parents", "at", "by", "sig", "op"])) return "bad_op";
    if (op.v !== V) return "bad_version";
    if (typeof op.ch !== "string" || !CH_RE.test(op.ch)) return "bad_op";
    if (typeof op.id !== "string" || !ID_RE.test(op.id)) return "bad_op";
    if (!Array.isArray(op.parents) || op.parents.length > LIMITS.MAX_PARENTS || !op.parents.every(p => typeof p === "string" && ID_RE.test(p))) return "bad_op";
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
      if (input.length > LIMITS.MAX_OP_BYTES) throw err("too_large", "A roster operation is too large.");
      if (!depthOk(input, LIMITS.MAX_DEPTH)) throw err("too_deep", "A roster operation is nested too deeply.");
      try { op = JSON.parse(input); } catch (e) { throw err("bad_op", "Not a roster operation."); }
    }
    const code = shapeError(op); if (code) throw err(code, "Not a valid roster operation.");
    if (canon(op).length > LIMITS.MAX_OP_BYTES) throw err("too_large", "A roster operation is too large.");
    return op;
  }
  /** @param {any} body @param {any} [crypto] */
  async function opId(body, crypto) { return hex(await (crypto || WEBCRYPTO).sha256(enc(canon(body)))); }
  /** Build and sign an op. signer: {kid, sign(bytes) → Uint8Array | base64} (js/identity.js, or any ECDSA P-256 key).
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
      ch, genesis: gen ? gen.id : null, kind: gen ? gen.op.kind : null, name: gen ? gen.op.name : "", epoch: 1,
      members, nodes, wraps,
      /** @type {string[]} */ order: [], /** @type {Set<string>} */ applied: new Set(), /** @type {Map<string, string>} */ ignored: new Map(), /** @type {string[]} */ orphans: [],
      /** removals and demotions applied: {kid, op, all} (R13-01) */ revoke: /** @type {any[]} */ ([]),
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
      digest: () => canon({ ch, genesis: st.genesis, kind: st.kind, name: st.name, epoch: st.epoch, order: st.order, ignored: [...st.ignored].sort(), orphans: st.orphans,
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
  const newMember = (/** @type {any} */ f) => Object.assign({ name: "", nodes: new Set(), status: "active", cutoff: new Map(), cutoffPt: new Map() }, f);
  /** Apply one op at its place in the order → null when applied, else the reason it is ignored. */
  function apply(/** @type {any} */ st, /** @type {any} */ op) {
    const o = op.op, kind = st.kind, roles = ROLES[kind];
    if (o.type === "genesis") return "genesis"; // only the pinned genesis, placed first
    const signer = st.members.get(op.by);
    if (!signer || signer.status !== "active") return "signer";
    switch (o.type) {
      case "add": {
        if (!roles.includes(o.role) || o.role === "owner") return "role";
        if (!manages(kind, signer.role, o.role)) return "permission";
        if (st.members.has(o.kid)) return "target"; // active already, or removed for good
        if (st.members.size >= LIMITS.MAX_MEMBERS) return "members";
        const m = newMember({ kid: o.kid, signPub: o.signPub, dhPub: o.dhPub || null, role: o.role, name: o.name || "", addedBy: op.by, addedAt: op.at, addOp: op.id });
        if (o.nodes) { for (const n of o.nodes) if (st.nodes.has(n)) return "node_taken"; }
        st.members.set(o.kid, m); if (o.nodes) claim(st, m, o.nodes);
        if (o.wrap) { if (!st.wraps.has(st.epoch)) st.wraps.set(st.epoch, new Map()); st.wraps.get(st.epoch).set(o.kid, o.wrap); }
        return null;
      }
      case "role": {
        const t = st.members.get(o.kid);
        if (!t || t.status !== "active") return "target";
        if (!roles.includes(o.role) || o.role === "owner") return "role";
        if (!manages(kind, signer.role, t.role) || !manages(kind, signer.role, o.role)) return "permission";
        if (power(kind, o.role) < power(kind, t.role)) st.revoke.push({ kid: t.kid, op: op.id, all: false });
        t.role = o.role; return null;
      }
      case "nodes": {
        const t = st.members.get(o.kid);
        if (!t || t.status !== "active") return "target";
        if (o.kid !== op.by && !manages(kind, signer.role, t.role)) return "permission";
        return claim(st, t, o.add);
      }
      case "remove": {
        const t = st.members.get(o.kid);
        if (!t || t.status !== "active") return "target";
        if (t.role === "owner") return "permission";
        if (o.kid !== op.by && !manages(kind, signer.role, t.role)) return "permission";
        t.status = "removed"; t.removedAt = op.at; t.removedBy = op.by;
        for (const [n, s] of entries(o.cutoff, NODE_RE, () => true, LIMITS.MAX_NODES) || []) {
          if (!t.nodes.has(n)) continue;
          if (typeof s === "number") t.cutoff.set(n, s);
          else { t.cutoff.set(n, s.seq); t.cutoffPt.set(n, s.h ? { seq: s.seq, iv: s.iv, h: s.h } : { seq: s.seq, iv: s.iv }); }
        }
        st.revoke.push({ kid: t.kid, op: op.id, all: true });
        return null;
      }
      case "rotate": {
        if (kind === "p2p" ? signer.role !== "admin" : signer.role !== "owner" && signer.role !== "admin") return "permission";
        if (o.epoch !== st.epoch + 1) return "epoch";
        /** @type {Map<string, string>} */ const w = new Map();
        // R13-01: a wrap goes only to a member whose add the rotation descends from (never one let in concurrently)
        for (const [k, v] of entries(o.wraps, KID_RE, () => true, LIMITS.MAX_MEMBERS) || []) { const t = st.members.get(k); if (t && t.status === "active" && st.isAncestor(t.addOp, op.id)) w.set(k, v); }
        st.epoch = o.epoch; st.wraps.set(o.epoch, w); st.epochOps.set(o.epoch, op.id); return null;
      }
      case "transfer": {
        if (kind !== "space" || signer.role !== "owner") return "permission";
        const t = st.members.get(o.to);
        if (!t || t.status !== "active" || o.to === op.by) return "target";
        t.role = "owner"; signer.role = "admin"; st.revoke.push({ kid: op.by, op: op.id, all: false }); return null;
      }
    }
    return "bad_op";
  }
  /** Linearise verified ops from the genesis and compute the roster. @param {string} ch @param {Map<string, any>} ops id → op (verified) @param {string | null} genesisId */
  function linearise(ch, ops, genesisId) {
    const gen = genesisId ? ops.get(genesisId) : null;
    if (!gen || gen.op.type !== "genesis") { const st = emptyState(ch, null); st.orphans = [...ops.keys()].sort(); return st; }
    // ancestors of an op (itself included), over the ops held, memoised per build
    /** @type {Map<string, Set<string>>} */ const ancMemo = new Map();
    const anc = (/** @type {string} */ id) => {
      let a = ancMemo.get(id); if (a) return a;
      a = new Set(); const stack = [id];
      while (stack.length) { const x = /** @type {string} */ (stack.pop()); if (a.has(x)) continue; a.add(x); const op = ops.get(x); if (op) for (const p of op.parents) if (!a.has(p)) stack.push(p); }
      ancMemo.set(id, a); return a;
    };
    /* Red team R13-01. An op is valid only if its HLC is later than every parent's (no back-dating behind the ops it
       names), and a removal or demotion wins over its target's concurrent ops: every op by a removed key that its removal
       does not descend from (for a demotion or a transfer: every management op of the demoted key) is ignored, "revoked".
       Ignoring ops changes the roster, so this runs to a fixed point; the revoked set only grows, so it ends within as
       many runs as there are ops, and it is computed from the op set alone (the same on every device). */
    /** @type {Set<string>} */ let revoked = new Set();
    for (let round = 0; ; round++) {
      const st = run(ch, ops, gen, revoked, anc);
      const next = new Set(revoked);
      for (const rv of st.revoke) {
        const A = anc(rv.op);
        for (const id of st.applied) { const op = ops.get(id); if (op && op.by === rv.kid && !A.has(id) && (rv.all || manageOp(op))) next.add(id); }
      }
      if (next.size === revoked.size || round > LIMITS.MAX_OPS) return st;
      revoked = next;
    }
  }
  /** One linearisation with a set of revoked ops (placed, never applied). */
  function run(/** @type {string} */ ch, /** @type {Map<string, any>} */ ops, /** @type {any} */ gen, /** @type {Set<string>} */ revoked, /** @type {(id: string) => Set<string>} */ anc) {
    const genesisId = gen.id;
    const st = emptyState(ch, gen);
    st.isAncestor = (a, b) => !!a && anc(b).has(a);
    const g = gen.op;
    st.members.set(g.admin, newMember({ kid: g.admin, signPub: g.signPub, dhPub: g.dhPub || null, role: g.kind === "space" ? "owner" : "admin", addedBy: g.admin, addedAt: gen.at, addOp: genesisId }));
    if (g.nodes) claim(st, st.members.get(g.admin), g.nodes);
    if (g.wrap) st.wraps.set(1, new Map([[g.admin, g.wrap]]));
    st.epochOps.set(1, genesisId);
    // children and in-degrees over the ops reachable from the genesis
    /** @type {Map<string, string[]>} */ const kids = new Map(); /** @type {Map<string, number>} */ const need = new Map();
    for (const [id, op] of ops) {
      if (id === genesisId || op.op.type === "genesis") continue;
      need.set(id, op.parents.length);
      for (const p of op.parents) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(id); }
    }
    const rank = (/** @type {string} */ by) => { const m = st.members.get(by); if (!m || m.status !== "active") return 3; const r = RANK[m.role]; return r === undefined ? 2 : r; };
    /** @type {string[]} */ let ready = [];
    const placed = (/** @type {string} */ id) => { for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) ready.push(c); } };
    st.order.push(genesisId); st.applied.add(genesisId); placed(genesisId);
    while (ready.length) {
      // pick: signer precedence in the roster so far, then HLC, then id (deterministic; bounded by MAX_OPS² comparisons)
      let bi = 0, b = ops.get(ready[0]), br = rank(b.by);
      for (let i = 1; i < ready.length; i++) {
        const c = ops.get(ready[i]), cr = rank(c.by);
        if (cr < br || (cr === br && (c.at < b.at || (c.at === b.at && c.id < b.id)))) { bi = i; b = c; br = cr; }
      }
      ready[bi] = ready[ready.length - 1]; ready.pop();
      st.order.push(b.id);
      if (st.order.length > LIMITS.MAX_OPS) st.ignored.set(b.id, "limit");
      else if (!b.parents.every((/** @type {string} */ p) => b.at > ops.get(p).at)) st.ignored.set(b.id, "at"); // R13-01: not later than a parent
      else if (revoked.has(b.id)) st.ignored.set(b.id, "revoked");
      else { const why = apply(st, b); if (why) st.ignored.set(b.id, why); else st.applied.add(b.id); }
      placed(b.id);
    }
    const inOrder = new Set(st.order);
    st.orphans = [...ops.keys()].filter(id => !inOrder.has(id)).sort();
    return st;
  }

  /* ---------- a roster instance: stores verified ops, computes the state ---------- */
  /** @param {string} ch @param {{genesis?: string, crypto?: any}} [opts] */
  function create(ch, opts = {}) {
    if (typeof ch !== "string" || !CH_RE.test(ch)) throw err("bad_channel", "Not a roster channel id.");
    const crypto = opts.crypto || WEBCRYPTO;
    /** @type {Map<string, any>} */ const ops = new Map(); // id → op, structurally valid with a correct id (signature checked in build)
    /** @type {Map<string, string>} */ const keys = new Map(); // kid → signPub, from self-certifying genesis / add ops
    /** @type {Map<string, boolean>} */ const sigOk = new Map();
    let pinned = opts.genesis || null; let cache = null;
    const r = {
      ch,
      get size() { return ops.size; },
      get genesis() { return pinned; },
      has: (/** @type {string} */ id) => ops.has(id),
      /** Every stored op (for gossip), in a stable order. */
      ops: () => [...ops.keys()].sort().map(id => ops.get(id)),
      /** Add ops (texts or objects). Well-formed ops with a correct id are kept; signatures are checked when the roster is
          computed (a signer's key may arrive later). → {added: [id], rejected: [{id, code}]} */
      async add(/** @type {any[]} */ list) {
        const added = [], rejected = [];
        for (const raw of Array.isArray(list) ? list : [list]) {
          let op; try { op = parseOp(raw); } catch (e) { rejected.push({ id: raw && typeof raw === "object" && typeof raw.id === "string" ? raw.id.slice(0, 64) : null, code: (e && e.code) || "bad_op" }); continue; }
          if (ops.has(op.id)) continue;
          if (op.ch !== ch) { rejected.push({ id: op.id, code: "wrong_channel" }); continue; }
          if (ops.size >= LIMITS.MAX_OPS) { rejected.push({ id: op.id, code: "roster_full" }); continue; }
          if (await opId(bodyOf(op), crypto) !== op.id) { rejected.push({ id: op.id, code: "bad_id" }); continue; }
          const o = op.op;
          if (o.type === "genesis" || o.type === "add") {
            const kid = o.type === "genesis" ? o.admin : o.kid;
            if (await fingerprint(o.signPub, o.dhPub, crypto) !== kid) { rejected.push({ id: op.id, code: "bad_key" }); continue; }
            keys.set(kid, o.signPub);
          }
          ops.set(op.id, op); added.push(op.id); cache = null;
        }
        return { added, rejected };
      },
      /** Pin the genesis this device trusts (from pairing or joining). */
      pin(/** @type {string} */ id) { pinned = id; cache = null; },
      /** Ids of stored ops no other stored op names as a parent (the parents of the next op). */
      heads() { const named = new Set(); for (const op of ops.values()) for (const p of op.parents) named.add(p); return [...ops.keys()].filter(id => !named.has(id)).sort(); },
      /** An HLC for a new op on these parents: at, or later than every parent's (R13-01). */
      atFor: (/** @type {string[]} */ parents, /** @type {string} */ at) => atAfter(at, parents.map(p => (ops.has(p) ? ops.get(p).at : ""))),
      /** The roster these ops give (cached until the next add). */
      async build() {
        if (cache) return cache;
        /** @type {Map<string, any>} */ const good = new Map(); /** @type {Map<string, string>} */ const bad = new Map();
        for (const [id, op] of ops) {
          if (!sigOk.has(id)) { const k = keys.get(op.by); if (!k) { bad.set(id, "unknown_signer"); continue; } sigOk.set(id, !!(await crypto.verify(k, enc(SIG_PREFIX + id), op.sig))); }
          if (sigOk.get(id)) good.set(id, op); else bad.set(id, "bad_signature");
        }
        let gid = pinned;
        if (!gid) { const gens = [...good.values()].filter(op => op.op.type === "genesis"); if (gens.length === 1) gid = gens[0].id; }
        const st = linearise(ch, good, gid && good.has(gid) ? gid : null);
        for (const [id, why] of bad) st.ignored.set(id, why);
        if (gid && !good.has(gid)) st.ignored.set(gid, "genesis_missing");
        cache = st; return st;
      },
    };
    return r;
  }
  /** One-shot: the roster a set of ops gives. @param {string} ch @param {any[]} list @param {{genesis?: string, crypto?: any}} [opts] */
  async function build(ch, list, opts) { const r = create(ch, opts); await r.add(list); return r.build(); }

  return { V, LIMITS, KID_RE, NODE_RE, CH_RE, ROLES, TYPES, SIG_PREFIX, canon, depthOk, parseOp, opId, signOp, fingerprint, base32, create, build, atAfter, WEBCRYPTO };
})();
if (typeof module === "object" && module) module.exports = TrellisRoster;
