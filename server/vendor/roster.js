/* Vendored from the Trellis app (lib/roster.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/roster.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisRoster = (() => {
const { depthOk, fromB64, toB64, hex, base32 } = typeof TrellisBytes !== "undefined" ? TrellisBytes : typeof require === "function" ? require("./bytes.js") : undefined;
const V = 1;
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
const ROLES = { p2p: ["admin", "device"], space: ["owner", "admin", "editor", "commenter", "viewer"] };
const TYPES = ["genesis", "add", "role", "nodes", "remove", "rotate", "transfer", "checkpoint"];
const CUT_RE = /^[0-9a-z]{1,16}:\d{1,15}(:[A-Za-z0-9+/]{16}(:[A-Za-z0-9+/]{43}=?)?)?$/, EP_RE = /^[1-9]\d{0,8}$/;
const SIG_PREFIX = "trellis-roster-v1\n";
const enc = ( s) => new TextEncoder().encode(s);
const err = ( code, message) => ({ code, message });

function canon(x) {
  if (x === null || typeof x === "string" || typeof x === "boolean") return JSON.stringify(x);
  if (typeof x === "number") { if (!Number.isFinite(x)) throw err("bad_op", "Not a finite number."); return JSON.stringify(x); }
  if (Array.isArray(x)) return "[" + x.map(canon).join(",") + "]";
  if (typeof x === "object") return "{" + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}";
  throw err("bad_op", "Not a JSON value.");
}
function depthObj(x, max, d = 0) {
  if (x === null || typeof x !== "object") return true;
  if (d >= max) return false;
  for (const k of Object.keys(x)) if (!depthObj(x[k], max, d + 1)) return false;
  return true;
}

const subtle = () => { const c = typeof globalThis !== "undefined" ? (globalThis).crypto : null; if (!c || !c.subtle) throw err("no_crypto", "WebCrypto is unavailable."); return c.subtle; };
const pubCache = new Map();
const WEBCRYPTO = {
  async sha256(bytes) { return new Uint8Array(await subtle().digest("SHA-256", bytes)); },
  async verify(spki, bytes, sig) {
    try {
      let k = pubCache.get(spki);
      if (!k) { k = await subtle().importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]); if (pubCache.size > 1000) pubCache.clear(); pubCache.set(spki, k); }
      return !!(await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sig), bytes));
    } catch (e) { return false; }
  },
};
async function fingerprint(signPub, dhPub, crypto) {
  const a = fromB64(signPub), b = dhPub ? fromB64(dhPub) : new Uint8Array(0);
  const all = new Uint8Array(a.length + b.length); all.set(a, 0); all.set(b, a.length);
  return base32(await (crypto || WEBCRYPTO).sha256(all)).slice(0, 26);
}

const str = ( s, max) => typeof s === "string" && s.length <= max;
const pub = ( s) => str(s, LIMITS.MAX_PUB) && s.length >= 16 && B64_RE.test(s);
const nodeList = ( a, need) => Array.isArray(a) && a.length <= LIMITS.MAX_NODES && (!need || a.length > 0) && a.every(n => typeof n === "string" && NODE_RE.test(n)) && new Set(a).size === a.length;
const onlyKeys = ( o, keys) => Object.keys(o).every(k => keys.includes(k));
const anyRole = ( r) => typeof r === "string" && (ROLES.p2p.includes(r) || ROLES.space.includes(r));
function entries(o, keyRe, ok, max) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const ks = Object.keys(o); if (ks.length > max) return null;
  const out = []; for (const k of ks) { if (!keyRe.test(k) || !ok(o[k])) return null; out.push([k, o[k]]); }
  return out;
}
const cutVal = v => (Number.isSafeInteger(v) && v >= 0) || (!!v && typeof v === "object" && !Array.isArray(v) && onlyKeys(v, ["seq", "iv", "h"]) && Number.isSafeInteger(v.seq) && v.seq >= 0 && typeof v.iv === "string" && IV_RE.test(v.iv) && (v.h === undefined || (typeof v.h === "string" && H_RE.test(v.h))));
const optional = (v, ok) => v === undefined || ok(v);
const kidText = ( v) => KID_RE.test(String(v));
const wrapText = ( v) => str(v, LIMITS.MAX_WRAP) && WRAP_RE.test(v);
const nameText = ( v) => str(v, LIMITS.MAX_NAME);
const anyNodes = ( v) => nodeList(v, false);
const INNER = {
  genesis: o => onlyKeys(o, ["type", "admin", "signPub", "dhPub", "name", "kind", "nodes", "wrap"]) && kidText(o.admin) && pub(o.signPub) && optional(o.dhPub, pub) && nameText(o.name) && (o.kind === "p2p" || o.kind === "space") && optional(o.nodes, anyNodes) && optional(o.wrap, wrapText),
  add: o => onlyKeys(o, ["type", "kid", "signPub", "dhPub", "role", "nodes", "name", "wrap"]) && kidText(o.kid) && pub(o.signPub) && optional(o.dhPub, pub) && anyRole(o.role) && optional(o.nodes, anyNodes) && optional(o.name, nameText) && optional(o.wrap, wrapText),
  role: o => onlyKeys(o, ["type", "kid", "role"]) && kidText(o.kid) && anyRole(o.role),
  nodes: o => onlyKeys(o, ["type", "kid", "add"]) && kidText(o.kid) && nodeList(o.add, true),
  remove: o => onlyKeys(o, ["type", "kid", "cutoff"]) && kidText(o.kid) && !!entries(o.cutoff, NODE_RE, cutVal, LIMITS.MAX_NODES),
  rotate: o => onlyKeys(o, ["type", "epoch", "wraps"]) && Number.isSafeInteger(o.epoch) && o.epoch >= 2 && !!entries(o.wraps, KID_RE, wrapText, LIMITS.MAX_MEMBERS),
  transfer: o => onlyKeys(o, ["type", "to"]) && kidText(o.to),
  checkpoint: o => onlyKeys(o, ["type", "n", "prev", "state", "owners"]) && Number.isSafeInteger(o.n) && o.n >= 1 && typeof o.prev === "string" && ID_RE.test(o.prev) && cpState(o.state) &&
    Array.isArray(o.owners) && o.owners.length <= LIMITS.MAX_CP_OWNERS && o.owners.every(( t) => !!t && typeof t === "object" && !Array.isArray(t)),
};
const validInner = o => !!o && typeof o === "object" && !Array.isArray(o) && TYPES.includes(o.type) && INNER[o.type](o);
function cpState(x) {
  if (!x || typeof x !== "object" || Array.isArray(x) || !onlyKeys(x, ["epoch", "owner", "members", "wraps", "epochOps"])) return false;
  if (!Number.isSafeInteger(x.epoch) || x.epoch < 1 || !KID_RE.test(String(x.owner)) || !Array.isArray(x.members) || x.members.length > LIMITS.MAX_MEMBERS) return false;
  const seen = new Set();
  for (const m of x.members) {
    if (!Array.isArray(m) || m.length !== 8 || !KID_RE.test(String(m[0])) || seen.has(m[0]) || !pub(m[1]) || !(m[2] === "" || pub(m[2])) || !anyRole(m[3]) || (m[4] !== "active" && m[4] !== "removed") || !str(m[5], LIMITS.MAX_NAME) || !nodeList(m[6], false)) return false;
    if (!Array.isArray(m[7]) || m[7].length > LIMITS.MAX_NODES || !m[7].every(( c) => typeof c === "string" && CUT_RE.test(c))) return false;
    seen.add(m[0]);
  }
  const w = entries(x.wraps, EP_RE, v => !!entries(v, KID_RE, y => str(y, LIMITS.MAX_WRAP) && WRAP_RE.test(y), LIMITS.MAX_MEMBERS), LIMITS.MAX_CP_EPOCHS);
  return !!w && !!entries(x.epochOps, EP_RE, v => typeof v === "string" && ID_RE.test(v), LIMITS.MAX_CP_EPOCHS);
}
const bodyOf = ( op) => ({ v: op.v, ch: op.ch, parents: op.parents, at: op.at, by: op.by, op: op.op });
function shapeError(op) {
  if (!op || typeof op !== "object" || Array.isArray(op)) return "bad_op";
  if (!onlyKeys(op, ["v", "ch", "id", "parents", "at", "by", "sig", "op"])) return "bad_op";
  if (op.v !== V) return "bad_version";
  if (typeof op.ch !== "string" || !CH_RE.test(op.ch)) return "bad_op";
  if (typeof op.id !== "string" || !ID_RE.test(op.id)) return "bad_op";
  const maxP = op.op && op.op.type === "checkpoint" ? LIMITS.MAX_CP_PARENTS : LIMITS.MAX_PARENTS;
  if (!Array.isArray(op.parents) || op.parents.length > maxP || !op.parents.every(( p) => typeof p === "string" && ID_RE.test(p))) return "bad_op";
  for (let i = 1; i < op.parents.length; i++) if (!(op.parents[i - 1] < op.parents[i])) return "bad_op";
  if (typeof op.at !== "string" || op.at.length > 29 || !HLC_RE.test(op.at)) return "bad_op";
  if (typeof op.by !== "string" || !KID_RE.test(op.by)) return "bad_op";
  if (typeof op.sig !== "string" || op.sig.length > 200 || !B64_RE.test(op.sig)) return "bad_op";
  if (!depthObj(op, LIMITS.MAX_DEPTH)) return "too_deep";
  if (!validInner(op.op)) return "bad_op";
  if (op.op.type === "genesis" ? op.parents.length !== 0 || op.op.admin !== op.by : op.parents.length === 0) return "bad_op";
  return null;
}
function parseOp(input) {
  let op = input;
  if (typeof input === "string") {
    if (input.length > LIMITS.MAX_CP_BYTES) throw err("too_large", "A roster operation is too large.");
    if (!depthOk(input, LIMITS.MAX_DEPTH)) throw err("too_deep", "A roster operation is nested too deeply.");
    try { op = JSON.parse(input); } catch (e) { throw err("bad_op", "Not a roster operation."); }
    if (input.length > LIMITS.MAX_OP_BYTES && !(op && typeof op === "object" && op.op && op.op.type === "checkpoint")) throw err("too_large", "A roster operation is too large.");
  }
  const code = shapeError(op); if (code) throw err(code, "Not a valid roster operation.");
  if (canon(op).length > (op.op.type === "checkpoint" ? LIMITS.MAX_CP_BYTES : LIMITS.MAX_OP_BYTES)) throw err("too_large", "A roster operation is too large.");
  return op;
}
async function opId(body, crypto) { return hex(await (crypto || WEBCRYPTO).sha256(enc(canon(body)))); }
async function signOp(f, signer, crypto) {
  const body = { v: V, ch: f.ch, parents: [...new Set(f.parents || [])].sort(), at: f.at, by: f.by || signer.kid, op: f.op };
  const id = await opId(body, crypto);
  const s = await signer.sign(enc(SIG_PREFIX + id));
  const op = Object.assign({}, body, { id, sig: typeof s === "string" ? s : toB64(new Uint8Array(s)) });
  return parseOp(op);
}

function atAfter(at, parentAts) {
  let max = ""; for (const a of parentAts) if (typeof a === "string" && a > max) max = a;
  if (!max || at > max) return at;
  let ms = parseInt(max.slice(0, 9), 36), c = parseInt(max.slice(9, 13), 36) + 1;
  if (c > 1679615) { ms++; c = 0; }
  return ms.toString(36).padStart(9, "0").slice(-9) + c.toString(36).padStart(4, "0") + at.slice(13);
}

const RANK = { owner: 0, admin: 1 };
const power = ( kind, role) => (kind === "p2p" ? (role === "admin" ? 1 : 0) : role === "owner" ? 2 : role === "admin" ? 1 : 0);
const manageOp = op => { const o = op.op; return o.type === "add" || o.type === "role" || o.type === "rotate" || o.type === "transfer" || ((o.type === "remove" || o.type === "nodes") && o.kid !== op.by); };
function emptyState(ch, gen) {
 const members = new Map();
 const nodes = new Map();
 const wraps = new Map();
  const st = {
    ch, genesis: gen ? gen.id : null, kind: gen ? gen.op.kind : null, name: gen ? gen.op.name : "", epoch: 1, genesisAdmin: gen ? gen.op.admin : null,
 root: gen ? gen.id : null, rootN: 0,
 rootChecked: true,
 before: new Set(),
 past: new Set(),
    members, nodes, wraps,
 order: [],
 applied: new Set(),
 ignored: new Map(),
 orphans: [],
 revoke: ([]),
 authBy: new Map(),
 fx: new Map(),
 diverged: false, rounds: 0,
 isAncestor: (a, b) => a === b,
 epochOps: new Map(),
 member: kid => (members.has(kid) ? publicMember(members.get(kid)) : null),
 role: kid => { const m = members.get(kid); return m && m.status === "active" ? m.role : null; },
 isActive: kid => { const m = members.get(kid); return !!m && m.status === "active"; },
 nodeOwner: node => nodes.get(node) || null,
    cutoffFor: node => { const k = nodes.get(node); if (!k) return 0; const m = members.get(k); if (!m || m.status === "active") return null; return m.cutoff.has(node) ? m.cutoff.get(node) : 0; },
    cutoffPoint: node => { const k = nodes.get(node); const m = k ? members.get(k) : null; return m && m.status !== "active" && m.cutoffPt.has(node) ? Object.assign({}, m.cutoffPt.get(node)) : null; },
 wrapFor: (kid, epoch) => { const w = wraps.get(epoch || st.epoch); return (w && w.get(kid)) || null; },
    digest: () => canon({ ch, genesis: st.genesis, kind: st.kind, name: st.name, epoch: st.epoch, order: st.order, ignored: [...st.ignored].sort(), orphans: st.orphans, diverged: st.diverged,
      members: [...members.keys()].sort().map(k => publicMember(members.get(k))),
      wraps: [...wraps.keys()].sort((a, b) => a - b).map(e => [e, [...(wraps.get(e) || new Map())].sort()]) }),
  };
  return st;
}
function publicMember(m) {
  return { kid: m.kid, signPub: m.signPub, dhPub: m.dhPub || null, role: m.role, name: m.name || "", nodes: [...m.nodes], status: m.status, addedBy: m.addedBy, addedAt: m.addedAt, addOp: m.addOp || null, removedAt: m.removedAt || null,
    cutoff: m.status === "removed" ? Object.fromEntries([...m.nodes].map(n => [n, m.cutoff.has(n) ? m.cutoff.get(n) : 0])) : null };
}
function manages( kind, byRole, targetRole) {
  if (kind === "p2p") return byRole === "admin";
  if (byRole === "owner") return targetRole !== "owner";
  if (byRole === "admin") return targetRole === "editor" || targetRole === "commenter" || targetRole === "viewer";
  return false;
}
function claim( st, m, list) {
  if (m.nodes.size + list.length > LIMITS.MAX_NODES) return "nodes";
  for (const n of list) if (st.nodes.has(n)) return "node_taken";
  for (const n of list) { st.nodes.set(n, m.kid); m.nodes.add(n); }
  return null;
}
const newMember = ( f) => Object.assign({ name: "", nodes: new Set(), status: "active", cutoff: new Map(), cutoffPt: new Map(), hist: [] }, f);
function causal(st, kid, id) {
  const m = st.members.get(kid); if (!m) return null;
  for (let i = m.hist.length - 1; i >= 0; i--) {
    const e = m.hist[i]; if (!st.isAncestor(e.op, id)) continue;
    if (e.ghost && e.by.some(( r) => st.isAncestor(r, id))) continue;
    return e;
  }
  return null;
}
function restrict( st, t, e) { t.hist.push(e); if (!st.fx.has(e.op)) st.fx.set(e.op, []); st.fx.get(e.op).push([t.kid, e]); }
const cutOf = ( v) => (typeof v === "number" ? [v, null] : [v.seq, v.h ? { seq: v.seq, iv: v.iv, h: v.h } : { seq: v.seq, iv: v.iv }]);
const guarded = ( st, op) => st.kind === "p2p" && op.op.kid === st.genesisAdmin && op.op.kid !== op.by;
function addAgain( st, op) {
  const o = op.op, t = st.members.get(o.kid);
  if (t.status !== "active" || st.isAncestor(t.addOp, op.id)) return "target";
  t.hist.push({ op: op.id, role: o.role, status: "active" }); return null;
}
function applyAdd( st, op, by) {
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
function applyRole( st, op, by) {
  const o = op.op, kind = st.kind, t = st.members.get(o.kid);
  if (!t || t.status !== "active" || !causal(st, o.kid, op.id)) return "target";
  if (guarded(st, op)) return "permission";
  if (!ROLES[kind].includes(o.role) || o.role === "owner") return "role";
  if (!manages(kind, by.role, t.role) || !manages(kind, by.role, o.role)) return "permission";
  const down = power(kind, o.role) < power(kind, t.role);
  if (down) st.revoke.push({ kid: t.kid, op: op.id, all: false });
  t.role = o.role; if (down) restrict(st, t, { op: op.id, role: o.role, status: "active" }); else t.hist.push({ op: op.id, role: o.role, status: "active" }); return null;
}
function applyNodes( st, op, by) {
  const o = op.op, t = st.members.get(o.kid);
  if (!t || t.status !== "active") return "target";
  if (o.kid !== op.by && !manages(st.kind, by.role, t.role)) return "permission";
  return claim(st, t, o.add);
}
function mayRemove( st, op, by, t) {
  const tPast = causal(st, t.kid, op.id);
  if (t.role === "owner" || (tPast && tPast.role === "owner")) return false;
  if (guarded(st, op)) return false;
  return t.kid === op.by || manages(st.kind, by.role, t.role);
}
function lowerCutoffs( t, list) {
 const given = new Map(); for (const [n, v] of list) if (t.nodes.has(n)) given.set(n, v);
  for (const n of t.nodes) {
    const [seq, pt] = given.has(n) ? cutOf(given.get(n)) : [0, null]; const cur = t.cutoff.has(n) ? t.cutoff.get(n) : 0;
    if (seq < cur) { t.cutoff.set(n, seq); if (pt) t.cutoffPt.set(n, pt); else t.cutoffPt.delete(n); }
    else if (seq === cur && pt && (!t.cutoffPt.has(n) || canon(pt) < canon(t.cutoffPt.get(n)))) { t.cutoff.set(n, seq); t.cutoffPt.set(n, pt); }
  }
}
function applyRemove( st, op, by) {
  const o = op.op, t = st.members.get(o.kid);
  if (!t) return "target";
  if (!mayRemove(st, op, by, t)) return "permission";
  const list = entries(o.cutoff, NODE_RE, () => true, LIMITS.MAX_NODES) || [];
  if (t.status !== "active") {
    if (!t.removedOp || st.isAncestor(t.removedOp, op.id)) return "target";
    restrict(st, t, { op: op.id, role: t.role, status: "removed" });
    lowerCutoffs(t, list);
  } else {
    t.status = "removed"; t.removedAt = op.at; t.removedBy = op.by; t.removedOp = op.id; restrict(st, t, { op: op.id, role: t.role, status: "removed" });
    for (const [n, s] of list) { if (!t.nodes.has(n)) continue; const [seq, pt] = cutOf(s); t.cutoff.set(n, seq); if (pt) t.cutoffPt.set(n, pt); }
  }
  if (o.kid !== op.by) st.revoke.push({ kid: t.kid, op: op.id, all: true });
  return null;
}
function applyRotate( st, op, by) {
  const o = op.op;
  if (st.kind === "p2p" ? by.role !== "admin" : by.role !== "owner" && by.role !== "admin") return "permission";
  if (o.epoch !== st.epoch + 1) return "epoch";
 const w = new Map();
  for (const [k, v] of entries(o.wraps, KID_RE, () => true, LIMITS.MAX_MEMBERS) || []) { const t = st.members.get(k); if (t && t.status === "active" && st.isAncestor(t.addOp, op.id)) w.set(k, v); }
  st.epoch = o.epoch; st.wraps.set(o.epoch, w); st.epochOps.set(o.epoch, op.id); return null;
}
function applyTransfer( st, op, by) {
  const o = op.op, signer = by.member;
  if (st.kind !== "space" || by.role !== "owner") return "permission";
  const t = st.members.get(o.to);
  if (!t || t.status !== "active" || o.to === op.by || !causal(st, o.to, op.id)) return "target";
  t.role = "owner"; signer.role = "admin"; t.hist.push({ op: op.id, role: "owner", status: "active" }); restrict(st, signer, { op: op.id, role: "admin", status: "active" });
  st.revoke.push({ kid: op.by, op: op.id, all: false }); return null;
}
const APPLY = {
  add: applyAdd, role: applyRole, nodes: applyNodes, remove: applyRemove, rotate: applyRotate, transfer: applyTransfer,
};
function apply( st, op) {
  const o = op.op;
  if (o.type === "genesis") return "genesis";
  if (o.type === "checkpoint") return "checkpoint";
  const signer = st.members.get(op.by);
  const h = causal(st, op.by, op.id); if (!h || h.status !== "active") return "signer";
  let role = h.role; st.authBy.set(op.id, h.op);
  if (o.type !== "remove" && o.type !== "role") { if (!signer || signer.status !== "active") return "signer"; role = signer.role; }
  const act = APPLY[o.type]; return act ? act(st, op, { role, member: signer }) : "bad_op";
}
function snapshotOf(st) {
  const members = [...st.members.keys()].sort().map(k => {
    const m = st.members.get(k); const nodes = [...m.nodes].sort(); const removed = m.status !== "active";
    const cut = removed ? nodes.map(n => { const seq = m.cutoff.has(n) ? m.cutoff.get(n) : 0; const pt = m.cutoffPt.get(n); return n + ":" + seq + (pt ? ":" + pt.iv + (pt.h ? ":" + pt.h : "") : ""); }) : [];
    return [k, m.signPub, m.dhPub || "", m.role, removed ? "removed" : "active", removed ? "" : m.name || "", nodes, cut];
  });
  let owner = st.genesisAdmin; if (st.kind === "space") for (const [k, m] of st.members) if (m.status === "active" && m.role === "owner") owner = k;
  const wraps = ({}), epochOps = ({});
  for (let e = st.epoch; e > Math.max(0, st.epoch - LIMITS.MAX_CP_EPOCHS); e--) {
    const w = st.wraps.get(e); if (w && w.size) { const o = ({}); for (const k of [...w.keys()].sort()) o[k] = w.get(k); wraps[String(e)] = o; }
    if (st.epochOps.has(e)) epochOps[String(e)] = st.epochOps.get(e);
  }
  return { epoch: st.epoch, owner, members, wraps, epochOps };
}
function restore( st, cp) {
  const s = cp.op.state;
  for (const a of s.members) {
    const m = newMember({ kid: a[0], signPub: a[1], dhPub: a[2] || null, role: a[3], name: a[5] || "", addedBy: cp.by, addedAt: cp.at, addOp: cp.id, hist: [{ op: cp.id, role: a[3], status: a[4] }] });
    if (a[4] !== "active") { m.status = "removed"; m.removedAt = cp.at; m.removedBy = cp.by; m.removedOp = cp.id; }
    for (const n of a[6]) { if (!st.nodes.has(n)) st.nodes.set(n, a[0]); m.nodes.add(n); }
    for (const c of a[7]) { const p = c.split(":"); if (!m.nodes.has(p[0])) continue; m.cutoff.set(p[0], Number(p[1])); if (p[2]) m.cutoffPt.set(p[0], p[3] ? { seq: Number(p[1]), iv: p[2], h: p[3] } : { seq: Number(p[1]), iv: p[2] }); }
    st.members.set(a[0], m);
  }
  st.epoch = s.epoch;
  for (const [e, w] of entries(s.wraps, EP_RE, () => true, LIMITS.MAX_CP_EPOCHS) || []) st.wraps.set(Number(e), new Map( (entries(w, KID_RE, () => true, LIMITS.MAX_MEMBERS) || [])));
  for (const [e, id] of entries(s.epochOps, EP_RE, () => true, LIMITS.MAX_CP_EPOCHS) || []) { st.epochOps.set(Number(e), id); st.before.add(id); }
}
function pastOf( cp, ops, gen) {
 const anc = new Set(); let whole = true, base = false; const q = [...cp.parents];
  while (q.length) {
    const id = (q.pop()); if (anc.has(id)) continue; const op = ops.get(id); if (!op) { whole = false; continue; } anc.add(id);
    if (op.op.type === "checkpoint" && op.op.n < cp.op.n) { base = true; continue; }
    for (const p of op.parents) q.push(p);
  }
  return { anc, whole: whole && (anc.has(gen.id) || base) };
}
function signedByOwner(cp, gen, chainEnd) {
  const g = gen.op, s = cp.op.state, kind = g.kind;
  const signerOk = kind === "p2p" ? cp.by === g.admin && s.owner === g.admin && cp.op.owners.length === 0 : s.owner === cp.by && chainEnd === cp.by;
  const self = s.members.find(( a) => a[0] === cp.by);
  return signerOk && !!self && self[4] === "active" && self[3] === (kind === "p2p" ? "admin" : "owner");
}
function followsPrev( cp, prev, anc) {
  if (prev.op.type === "genesis") return cp.op.n === 1;
  return prev.op.type === "checkpoint" && prev.op.n === cp.op.n - 1 && anc.has(prev.id);
}
function checkPartial( cp, ops, gen, anc) {
  if (gen.op.kind === "space" && [...anc].some(id => id !== gen.id)) return "checkpoint_past";
  return ops.has(cp.op.prev) && !followsPrev(cp, ops.get(cp.op.prev), anc) ? "checkpoint_prev" : null;
}
function checkRestated( cp, pre, gen) {
  if (pre.diverged || pre.orphans.length) return "checkpoint_past";
  if (cp.op.prev !== pre.root || cp.op.n !== pre.rootN + 1) return "checkpoint_prev";
  if (gen.op.kind === "p2p" ? !pre.isActive(cp.by) || pre.role(cp.by) !== "admin" || cp.by !== gen.op.admin : pre.role(cp.by) !== "owner") return "checkpoint_signer";
  return canon(snapshotOf(pre)) !== canon(cp.op.state) ? "checkpoint_state" : null;
}
const subset = ( ops, gen, ids) => { const sub = new Map([[gen.id, gen]]); for (const id of ids) sub.set(id, ops.get(id)); return sub; };
function childrenOf( ops) {
 const kids = new Map();
  for (const [id, op] of ops) for (const p of op.parents) { if (!kids.has(p)) kids.set(p, []); (kids.get(p)).push(id); }
  return kids;
}
function descendants( cp, ops, kids) {
 const desc = new Set([cp.id]); const dq = [cp.id];
  while (dq.length) for (const c of kids.get( (dq.pop())) || []) if (!desc.has(c) && ops.has(c)) { desc.add(c); dq.push(c); }
  return desc;
}
function rosterFrom( ch, ops, gen, cp, { anc, pre, bad }) {
  const desc = descendants(cp, ops, childrenOf(ops)), sub = subset(ops, gen, desc);
  const st = lin(ch, sub, gen, cp, anc); st.past = anc; st.rootChecked = !!pre;
  for (const [id, why] of bad) if (desc.has(id)) st.ignored.set(id, why);
  if (pre) { for (const id of pre.applied) st.applied.add(id); for (const [id, w] of pre.ignored) st.ignored.set(id, w); st.order = pre.order.concat(st.order.slice(1)); }
  for (const id of ops.keys()) {
    if (sub.has(id) || (pre && (pre.applied.has(id) || pre.ignored.has(id)))) continue;
    if (anc.has(id)) st.ignored.set(id, "checkpointed");
    else if (ops.get(id).parents.every(( p) => ops.has(p))) st.ignored.set(id, "fenced");
    else st.orphans.push(id);
  }
  st.orphans.sort();
  return st;
}
function linearise(ch, ops, genesisId, ctx) {
  const gen = genesisId ? ops.get(genesisId) : null;
  if (!gen || gen.op.type !== "genesis") { const st = emptyState(ch, null); st.orphans = [...ops.keys()].sort(); return st; }
  const cps = [...ops.values()].filter(o => o.op.type === "checkpoint").sort((a, b) => b.op.n - a.op.n || (a.id < b.id ? -1 : 1));
 const bad = new Map();
  for (const cp of cps) {
    const { anc, whole } = pastOf(cp, ops, gen);
 let pre = null; let why = null;
    if (!signedByOwner(cp, gen, ctx && ctx.cpOwner ? ctx.cpOwner.get(cp.id) : null)) why = "checkpoint_signer";
    else if (!whole) why = checkPartial(cp, ops, gen, anc);
    else { pre = linearise(ch, subset(ops, gen, anc), genesisId, ctx); why = checkRestated(cp, pre, gen); }
    if (!why) return rosterFrom(ch, ops, gen, cp, { anc, pre, bad });
    bad.set(cp.id, why);
  }
  const st = lin(ch, ops, gen, null);
  for (const [id, why] of bad) st.ignored.set(id, why);
  return st;
}
function lin( ch, ops, gen, base, anc = new Set()) {
 const idx = new Map(); const topo = ([]);
  { const kids = (new Map()); const need = (new Map()); const q = [];
    for (const [id, op] of ops) { const ps = base ? op.parents.filter(( p) => ops.has(p)) : op.parents; need.set(id, ps.length); if (!ps.length) q.push(id); for (const p of ps) { if (!kids.has(p)) kids.set(p, []); (kids.get(p)).push(id); } }
    q.sort();
    while (q.length) { const id = (q.pop()); idx.set(id, topo.length); topo.push(id); for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) q.push(c); } } }
  const words = (topo.length + 31) >>> 5; const bits = (new Map()); const effAt = (new Map());
  for (const id of topo) {
    const op = ops.get(id); const b = new Uint32Array(words); const pats = [];
    for (const p of op.parents) { const pb = bits.get(p); if (!pb) continue; for (let w = 0; w < words; w++) b[w] |= pb[w]; pats.push( (effAt.get(p))); }
    const i = (idx.get(id)); b[i >>> 5] |= 1 << (i & 31); bits.set(id, b);
    effAt.set(id, atAfter(op.at, pats));
  }
  const isAnc0 = ( a, b) => { const i = idx.get(a), B = bits.get(b); return i !== undefined && !!B && (B[i >>> 5] & (1 << (i & 31))) !== 0; };
  const before = new Set(base ? Object.values(base.op.state.epochOps) : []);
  const isAnc = base ? ( a, b) => (idx.has(a) ? isAnc0(a, b) : (anc.has(a) || before.has(a)) && idx.has(b) && (b === base.id || isAnc0(base.id, b))) : isAnc0;
 let revoked = new Set(); const seen = ([]); let order = (null);
 const fx = new Map(); let by = (new Map());
  const dag = { ch, ops, gen, isAnc, effAt, base };
  for (let round = 0; round < LIMITS.MAX_ROUNDS; round++) {
    const st = run(dag, { revoked, fixed: order, fx, by }); order = st.order;
    for (const [id, list] of st.fx) fx.set(id, list);
    const r = revocations(st, ops, revoked); const next = r.next;
    if (next.size === revoked.size && [...next].every(id => revoked.has(id))) { st.rounds = round + 1; return st; }
    seen.push(next); revoked = next; by = r.by;
  }
 const all = new Set(); for (const s of seen) for (const id of s) all.add(id);
  const st = run(dag, { revoked: all, fixed: order, fx, by }); st.diverged = true; st.rounds = LIMITS.MAX_ROUNDS; return st;
}
function revocations( st, ops, was) {
 const src = new Map(); for (const rv of st.revoke) src.set(rv.op, rv);
 const hit = new Map();
  const pool = [...st.applied, ...was];
  for (const rv of st.revoke) {
    const list = [];
    for (const id of pool) {
      if (id === rv.op) continue; const y = ops.get(id);
      if (!y || y.by !== rv.kid || st.isAncestor(id, rv.op) || !(rv.all || manageOp(y))) continue;
      if (y.op.type === "remove" && y.op.kid === rv.kid) continue;
      list.push(id);
    }
    hit.set(rv.op, list);
  }
 const comp = new Map(); const low = (new Map()); const num = (new Map());
 const stack = []; const on = new Set(); let counter = 0;
  const visit = ( v) => {
    num.set(v, counter); low.set(v, counter); counter++; stack.push(v); on.add(v);
    for (const w of hit.get(v) || []) {
      if (!src.has(w)) continue;
      if (!num.has(w)) { visit(w); low.set(v, Math.min( (low.get(v)), (low.get(w)))); }
      else if (on.has(w)) low.set(v, Math.min( (low.get(v)), (num.get(w))));
    }
    if (low.get(v) === num.get(v)) { let w; do { w = (stack.pop()); on.delete(w); comp.set(w, (num.get(v))); } while (w !== v); }
  };
  for (const x of hit.keys()) if (!num.has(x)) visit(x);
  for (const [x, list] of hit) hit.set(x, list.filter(y => !(src.has(y) && comp.get(y) === comp.get(x))));
  const basis = ( id) => { const out = new Set(); let x = st.authBy.get(id); while (x && !out.has(x) && out.size < LIMITS.MAX_OPS) { out.add(x); x = st.authBy.get(x); } return out; };
 const cutBy = new Map();
  for (const [x, list] of hit) { const B = basis(x); if (!B.size) continue; const ys = list.filter(y => (hit.get(y) || []).some(z => B.has(z))); if (ys.length) cutBy.set(x, ys); }
  const dropped = ( x) => (cutBy.get(x) || []).some(y => !(cutBy.get(y) || []).includes(x));
 const next = new Set(); const by = (new Map());
  for (const [x, list] of hit) if (!dropped(x)) for (const y of list) { next.add(y); if (!by.has(y)) by.set(y, []); (by.get(y)).push(x); }
  return { next, by };
}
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
 const kids = new Map(); const need = (new Map());
  for (const [id, op] of ops) {
    if (id === genesisId || op.op.type === "genesis" || (base && id === base.id)) continue;
    const ps = base ? op.parents.filter(( p) => ops.has(p)) : op.parents;
    need.set(id, ps.length);
    for (const p of ps) { if (!kids.has(p)) kids.set(p, []); (kids.get(p)).push(id); }
  }
  const rank = ( by) => { const m = st.members.get(by); if (!m || m.status !== "active") return 3; const r = RANK[m.role]; return r === undefined ? 2 : r; };
  const at = ( id) => effAt.get(id) || ops.get(id).at;
 let ready = [];
  const placed = ( id) => { for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) ready.push(c); } };
  st.order.push(genesisId); st.applied.add(genesisId);
  if (base) { st.order.push(base.id); st.applied.add(base.id); }
  const ownerOp = ( b) => (b.op.type === "remove" || b.op.type === "rotate" || b.op.type === "checkpoint") && (st.kind === "p2p" ? b.by === g.admin : st.role(b.by) === "owner");
  const place = ( b) => {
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

function create(ch, opts = {}) {
  if (typeof ch !== "string" || !CH_RE.test(ch)) throw err("bad_channel", "Not a roster channel id.");
  const crypto = opts.crypto || WEBCRYPTO;
 const ops = new Map();
 const pool = new Map();
 const altSigs = new Map();
  const MAX_ALT_SIGS = 4;
  const addAlt = ( op, held) => {
    if (op.sig === held.sig) return;
    const l = altSigs.get(op.id) || []; if (l.length >= MAX_ALT_SIGS || l.includes(op.sig)) return;
    l.push(op.sig); altSigs.set(op.id, l); while (altSigs.size > LIMITS.MAX_POOL + 64) altSigs.delete( (altSigs.keys().next().value));
  };
 const keys = new Map();
 const mgr = new Set();
 const count = new Map();
 const cpOwner = new Map();
  let pinned = opts.genesis || null; let cache = (null); let last = (null);
 let batch = new Map(); const sigOk = (new Set());
  const genesisOp = () => { if (pinned) return ops.get(pinned) || null; const g = [...ops.values()].filter(o => o.op.type === "genesis"); return g.length === 1 ? g[0] : null; };
  function learn( first) {
 const work = [];
    const grant = ( k) => { if (!mgr.has(k)) { mgr.add(k); work.push(k); } };
    const look = ( x) => {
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
  function topoOrder( list) {
 const by = new Map(list.map(o => [o.id, o])); const need = (new Map()); const kids = (new Map());
    for (const o of list) { let n = 0; for (const p of o.parents) if (by.has(p)) { n++; if (!kids.has(p)) kids.set(p, []); (kids.get(p)).push(o.id); } need.set(o.id, n); }
    const q = list.filter(o => !need.get(o.id)).map(o => o.id).sort().reverse(); const out = [];
    while (q.length) { const id = (q.pop()); out.push(by.get(id)); for (const c of kids.get(id) || []) { const n = (need.get(c) || 0) - 1; need.set(c, n); if (n === 0) q.push(c); } }
    return out;
  }
  async function chainEnd( cp, gen) {
    let owner = gen.op.admin, key = gen.op.signPub;
 const mem = new Map(cp.op.state.members.map(( a) => [a[0], a]));
    for (const raw of cp.op.owners) {
      let t; try { t = parseOp(raw); } catch (e) { return null; }
      if (t.ch !== ch || t.op.type !== "transfer" || t.by !== owner || await opId(bodyOf(t), crypto) !== t.id || !(await crypto.verify(key, enc(SIG_PREFIX + t.id), t.sig))) return null;
      const a = mem.get(t.op.to); if (!a || await fingerprint(a[1], a[2] || undefined, crypto) !== a[0]) return null;
      owner = a[0]; key = a[1];
    }
    return owner;
  }
  async function check( op) {
    const o = op.op;
    const sig = async ( k) => !!(await crypto.verify(k, enc(SIG_PREFIX + op.id), op.sig));
    if (o.type === "genesis") {
      if (pinned && op.id !== pinned) return "wrong_genesis";
      if (await fingerprint(o.signPub, o.dhPub, crypto) !== o.admin) return "bad_key";
      return (await sig(o.signPub)) ? null : "bad_signature";
    }
    if (o.type === "checkpoint") {
      const gen = genesisOp(); if (!gen) return "pool";
      const self = o.state.members.find(( a) => a[0] === op.by);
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
  const ownerKid = () => { const st = cache || last; if (st && st.kind === "space") { for (const [k, m] of st.members) if (m.status === "active" && m.role === "owner") return k; } const g = genesisOp(); return g ? g.op.admin : null; };
  const ownerType = ( op) => op.op.type === "remove" || op.op.type === "rotate" || op.op.type === "checkpoint";
  async function needed(id) {
 const all = new Map(ops); for (const m of [batch, pool]) for (const [k, o] of m) if (!all.has(k)) all.set(k, o);
    const want = new Set(), q = [];
    for (const o of all.values()) {
      if (o.op.type === "genesis" || !mgr.has(o.by)) continue;
      if (!ops.has(o.id) && !sigOk.has(o.id)) { const k = keys.get(o.by); if (!k || !(await crypto.verify(k, enc(SIG_PREFIX + o.id), o.sig))) continue; sigOk.add(o.id); }
      q.push(o);
    }
    while (q.length) for (const p of q.pop().parents) if (!want.has(p)) { want.add(p); if (p === id) return true; const po = all.get(p); if (po) q.push(po); }
    return false;
  }
  async function keep( op) {
    if (op.op.type !== "genesis" && op.op.type !== "checkpoint" && (cache || last) && (cache || last).rootN > 0 && op.parents.every(( p) => !ops.has(p))) return "fenced";
    const isOwner = op.op.type !== "genesis" && op.by === ownerKid();
    if (ops.size >= LIMITS.MAX_OPS) {
      if (!(ownerType(op) && ops.size < LIMITS.MAX_OPS + LIMITS.RESERVE)) return "roster_full";
      await r.build(); if (op.by !== ownerKid()) return "roster_full";
    } else if (op.op.type !== "genesis" && !isOwner && (count.get(op.by) || 0) >= (mgr.has(op.by) ? LIMITS.MAX_PER_ADMIN : LIMITS.MAX_PER_MEMBER) && !(await needed(op.id))) return "signer_budget";
    ops.set(op.id, op); count.set(op.by, (count.get(op.by) || 0) + 1); learn(op); cache = null;
    return null;
  }
  const r = {
    ch,
    get size() { return ops.size; },
    get pooled() { return pool.size; },
    get genesis() { return pinned; },
    has: ( id) => ops.has(id),
    ops: () => [...ops.keys()].sort().map(id => ops.get(id)),
    countOf: kid => count.get(kid) || 0,
    async add( list) {
      const added = ([]), rejected = ([]), pooled = ([]), fresh = ([]), freshBy = new Map();
      for (const raw of Array.isArray(list) ? list : [list]) {
        let op; try { op = parseOp(raw); } catch ( e) { rejected.push({ id: raw && typeof raw === "object" && typeof raw.id === "string" ? raw.id.slice(0, 64) : null, code: (e && e.code) || "bad_op" }); continue; }
        if (ops.has(op.id)) continue;
        if (op.ch !== ch) { rejected.push({ id: op.id, code: "wrong_channel" }); continue; }
        if (await opId(bodyOf(op), crypto) !== op.id) { rejected.push({ id: op.id, code: "bad_id" }); continue; }
        if (pool.has(op.id)) { addAlt(op, pool.get(op.id)); continue; }
        const dup = freshBy.get(op.id); if (dup) { addAlt(op, dup); continue; }
        fresh.push(op); freshBy.set(op.id, op);
      }
      batch = new Map(fresh.map(o => [o.id, o])); if (sigOk.size > 4 * LIMITS.MAX_OPS) sigOk.clear();
      const take = async ( op) => {
        let c = await check(op); if (c === "pool") return c;
        if (c === "bad_signature") for (const sig of altSigs.get(op.id) || []) { const o2 = Object.assign({}, op, { sig }); if (!(await check(o2))) { op = o2; c = null; break; } }
        pool.delete(op.id); altSigs.delete(op.id); const k = c || await keep(op); if (k) rejected.push({ id: op.id, code: k }); else added.push(op.id); return k;
      };
      for (const op of topoOrder(fresh)) if ((await take(op)) === "pool") { pool.set(op.id, op); pooled.push(op.id); while (pool.size > LIMITS.MAX_POOL) pool.delete( (pool.keys().next().value)); }
      for (let more = true; more && pool.size;) { more = false; for (const op of topoOrder([...pool.values()])) if (keys.has(op.by) || op.op.type === "checkpoint") { if ((await take(op)) !== "pool") more = true; } }
      batch = new Map();
      return { added, rejected, pooled: pooled.filter(id => pool.has(id)) };
    },
    async addSettled( list) {
      const was = ops.size ? (await r.build()).diverged : false;
      const res = await r.add(list);
      if (!res.added.length || was || !(await r.build()).diverged) return res;
      for (const id of res.added) ops.delete(id);
      relearn(); cache = null;
      return { added: [], rejected: res.rejected.concat(res.added.map(id => ({ id, code: "diverges" }))), pooled: res.pooled };
    },
    pin( id) { pinned = id; cache = null; relearn(); },
    heads(max = LIMITS.MAX_PARENTS, not) {
      const st = cache || last; const orph = new Set(st ? st.orphans : []);
      const cand = [...ops.keys()].filter(id => (!st || !(st.rootN && id === st.genesis)) && (!st || st.applied.has(id) || !(st.ignored.has(id) || orph.has(id))) && (!not || ops.get(id).by !== not));
      const named = new Set(); for (const id of cand) for (const p of ops.get(id).parents) named.add(p);
      const rank = ( id) => { const m = st && st.members.get(ops.get(id).by); return m && m.status === "active" && (m.role === "owner" || m.role === "admin") ? 0 : 1; };
      const hs = cand.filter(id => !named.has(id)).sort((a, b) => rank(a) - rank(b) || (ops.get(a).at < ops.get(b).at ? -1 : ops.get(a).at > ops.get(b).at ? 1 : a < b ? -1 : 1));
      return hs.slice(0, max).sort();
    },
    atFor: ( parents, at) => atAfter(at, parents.map(p => (ops.has(p) ? ops.get(p).at : ""))),
    async build() {
      if (cache) return cache;
      const g = genesisOp(); const gid = pinned || (g ? g.id : null);
      const st = linearise(ch, ops, gid && ops.has(gid) ? gid : null, { cpOwner });
      if (gid && !ops.has(gid)) st.ignored.set(gid, "genesis_missing");
      cache = st; last = st; return st;
    },
    async checkpointBody() {
      await r.build(); const parents = r.heads(LIMITS.MAX_CP_PARENTS); const g = genesisOp(); if (!g) throw err("no_genesis", "The roster has no genesis.");
 const sub = new Map([[g.id, g]]); const q = parents.slice();
      while (q.length) { const id = (q.pop()); const op = ops.get(id); if (!op || sub.has(id)) continue; sub.set(id, op); if (op.op.type !== "checkpoint") for (const p of op.parents) q.push(p); }
      const pre = linearise(ch, sub, g.id, { cpOwner });
      if (pre.diverged) throw err("diverged", "The roster does not settle: no checkpoint.");
      const root = ops.get(pre.root); const owners = root && root.op.type === "checkpoint" ? root.op.owners.slice() : [];
      for (const id of pre.order.slice(pre.order.indexOf(pre.root) + 1)) { const o = ops.get(id); if (o && o.op.type === "transfer" && pre.applied.has(id)) owners.push(o); }
      if (owners.length > LIMITS.MAX_CP_OWNERS) throw err("too_many_owners", "The space changed owners too often for a checkpoint.");
      return { parents, op: { type: "checkpoint", n: pre.rootN + 1, prev: pre.root, state: snapshotOf(pre), owners } };
    },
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
async function build(ch, list, opts) { const r = create(ch, opts); await r.add(list); return r.build(); }


return { V, LIMITS, KID_RE, NODE_RE, CH_RE, ROLES, TYPES, SIG_PREFIX, canon, depthOk, parseOp, opId, signOp, fingerprint, base32, create, build, atAfter, snapshotOf, WEBCRYPTO };
})();
if (typeof module === "object" && module) module.exports = TrellisRoster;
