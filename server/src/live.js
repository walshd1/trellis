"use strict";
/**
 * The live channel of shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.7, step S6; app/CONTRACT.md "Shared spaces", "Live
 * channel"). Node built-ins only. Built by src/app.js when shared spaces are on (TRELLIS_SYNC_SPACES=1) unless
 * TRELLIS_SYNC_LIVE=0; otherwise /v1/live answers 404 and the app falls back to its periodic sync.
 *
 *   GET  /v1/live[?tab=<id>]   a member's Server-Sent Events stream for its own space (the member token names the space)
 *     event: hello     {me, tab, peers: [presence…], cursors: [cursor…], at}   once, on connect (what the others sent in the
 *                                                                            last 30 s)
 *     event: changed   {by, at}             the space's stored data changed (any write path; by = the member whose request
 *                                           wrote it, null for several or unknown) or an editor sent "changed": pull now
 *     event: presence  {member, name, tab, view, rec, on, at}   another member opened / left a view or a record
 *     event: cursor    {member, name, tab, rec, field, seg, a, h, at} | {member, name, tab, rec, canvas, sel, out?, at}
 *     event: op        {member, name, tab, rec, field, seg, block, base, q, ops, at}   live co-editing ops (step S7): Yjs
 *                                           updates (app/lib/live-text.js, checked here with vendor/live-text.js) of one block's
 *                                           live session (block "o<ordinal>", base = hash of the block's text when the session
 *                                           started; q = the sender's message counter, so a gap shows)
 *     event: sync      {member, name, tab, rec, field, seg, block, base, want: true, at}   a member asks for a live
 *                                           session's state | {…, to, toTab, nonce, part, parts, state, at}: one piece of
 *                                           the answer (a live-text snapshot), delivered only to the member (tab) that asked
 *     event: member    {member, event, at}  the roster changed (role change, approval, removal, transfer): read it again
 *     event: leave     {member, tab?, at}   a member's stream (or the member) went away: drop its presence and cursors
 *     event: bye       {reason}             this stream ends now ("removed", "left", "deleted", "role"): the server closes it
 *   POST /v1/live  {kind, tab, …} ≤ 4 KB    one ephemeral message to the space's other members → 202 {ok, delivered}
 *     (202 {ok} in an end-to-end encrypted space: how many streams it reached would show who is online)
 *     presence and cursor: any member (viewers too); op, sync and changed: editors and up (403 {code: "live_forbidden"},
 *     checked before the rest of the message). Ops are never stored or applied here: members merge them (app/js/spaces/live-edit.js).
 *
 * NOTHING IS STORED: messages live in memory only (the last presence and cursor of each member's tab for 30 s, so a member
 * who connects sees who is there) and never touch DATA_DIR. Each message is validated field by field and rebuilt from the
 * known fields only (unknown fields are dropped, strings are trimmed of control characters and capped); `member` and
 * `name` come from space.json, never from the sender, so a member cannot speak as another. A space's messages reach only
 * that space's streams, and never the sender's own member. End-to-end encrypted spaces (step S8) relay "changed", "member"
 * and "sealed" messages only (presence, cursors, ops and sync answers sealed by the members with a key derived from the
 * space key; the server sees their size, sender and time, never their content, and keeps none of them in memory); any
 * other kind is refused there (403 {code: "live_e2e"}), and "sealed" is refused in a plain space.
 *     event: sealed  {member, name, tab, w, epoch, kid, ctr, iv, data, sig?, at}   (to / toTab: delivered to that member only)
 *
 * Limits: a body ≤ 4 KB (413) and nesting ≤ 8 (400) before parsing; TRELLIS_SYNC_LIVE_RATE messages per second per member
 * token (default 20, a burst of twice that; 429 {code: "live_rate"} beyond), and for "op" and "sync" messages a budget of
 * their own, TRELLIS_SYNC_LIVE_OP_RATE (default 30 per second, a burst of 60: typing sends at most one op batch per 50 ms
 * next to the cursor updates; at most 200 ops per message, a sync answer at most 64 pieces of 3,600 characters); streams: 4 per member, 64 per space,
 * TRELLIS_SYNC_LIVE_MAX_SUBS per process (default 200; 503 beyond), of which the spaces made by one library (server token or
 * account) hold at most TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT (default: a quarter of the process's, at least 64), so one tenant
 * cannot take every stream of a shared server (503 live_tenant_streams); a subscriber that does not read (more than 64 KB
 * buffered) misses ephemeral messages, past 256 KB its stream is closed. A ": ping" every 25 s keeps proxies from closing
 * streams, and checks that the member is still in the space (a removal also closes its streams at once:
 * src/spaces.js memberDelete / destroy call closeMember / closeSpace).
 *
 * Restricted projects (src/space-share.js viewOf; src/spaces.js blindTo): presence, cursor, op and sync messages naming a
 * record are delivered only to members who may see it (also in the first presence list a stream gets); "changed" names no
 * record (a member with a view pulls and gets nothing it may not see).
 *
 * One process only: streams, rate counters and the 30 s memory are per process. A deployment with several server processes
 * behind one address needs a shared bus (Redis pub/sub or similar) for this channel; that is out of scope (server/README.md).
 */
const { HttpError } = require("./http-util");
const { safeJsonParse, requestContext } = require("./security");

const MAX_BODY = 4096, MAX_DEPTH = 8, KEEP_MS = 30000, PING_MS = 25000;
const PER_MEMBER = 4, PER_SPACE = 64, SLOW_SKIP = 64 * 1024, SLOW_CLOSE = 256 * 1024, STATE_MAX = 200;
const OPEN_MAX = 12, OPEN_WINDOW_MS = 60000; // stream openings per member per minute (reconnects back off from 2 s)
const TAB_RE = /^[a-z0-9]{1,16}$/;
const VIEW_RE = /^[A-Za-z0-9_.:-]{1,40}$/;
const RID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const BLOCK_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COLLS = new Set(["tasks", "projects", "pages"]);
const FIELDS = new Set(["notes", "body", "title"]);
const EDITOR = 3; // src/space-authz.js RANK.editor
// step S7 (live co-editing): ops per message, a sync answer's pieces, the session's base hash, the member a sync answer goes to
const MAX_OPS = 200, MAX_PARTS = 64, MAX_STATE = 3600;
const BASE_RE = /^[0-9a-z]{1,64}$/, NONCE_RE = /^[a-z0-9]{1,16}$/, MID_RE = /^m[0-9a-f]{16}$/;
// step S8: sealed messages of end-to-end encrypted spaces
const KID_RE = /^[a-z2-7]{26}$/, IV_RE = /^[A-Za-z0-9+/]{16}$/, B64_RE = /^[A-Za-z0-9+/]+={0,2}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/, MAX_SEALED = 3600;
/** Messages only editors and up may send (403 live_forbidden for the others, checked before the message is parsed further). */
const WRITE_KINDS = new Set(["op", "sync", "changed"]);
let LiveText = null;
try { LiveText = require("../vendor/live-text.js"); } catch { LiveText = null; } // node scripts/vendor.js ../app (with vendor/yjs.js, the Yjs library)

/** Nesting depth of a JSON text (brackets outside strings), counted before JSON.parse (R4-01). */
function depthOf(text) {
  let d = 0, max = 0, str = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (str) { if (c === 92) i++; else if (c === 34) str = false; continue; }
    if (c === 34) str = true; else if (c === 123 || c === 91) { if (++d > max) max = d; if (max > MAX_DEPTH) return max; } else if (c === 125 || c === 93) d--;
  }
  return max;
}
const bad = msg => new HttpError(400, msg, { code: "live_bad_message" });
const { isObj } = require("./obj");
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
/** A member-supplied short text: control characters, bidi overrides and line separators removed, capped. */
const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g, "").slice(0, max) : "");

function cleanRec(r) {
  if (!isObj(r) || !COLLS.has(r.coll) || typeof r.id !== "string" || !RID_RE.test(r.id)) return null;
  return { coll: r.coll, id: r.id };
}
/** A block-editor position: {b: block id, n: occurrence, i: block ordinal, o: text offset, pre: up to 16 characters before it}. */
function cleanPos(p) {
  if (p === null || p === undefined) return null;
  if (!isObj(p) || typeof p.b !== "string" || !BLOCK_RE.test(p.b)) throw bad("a cursor position is {b, n, i, o, pre?}");
  const n = int(p.n || 0, 0, 9999), i = int(p.i, 0, 99999), o = int(p.o, 0, 1000000);
  if (n === null || i === null || o === null) throw bad("a cursor position is {b, n, i, o, pre?}");
  const out = { b: p.b, n, i, o };
  if (p.pre !== undefined) out.pre = text(p.pre, 16);
  return out;
}
const num = v => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e7 ? Math.round(v * 10) / 10 : null);
/** The text field of its record a message names: title, notes or body; unset or unknown: the record's main text. */
const fieldOf = (b, rec) => (FIELDS.has(b.field) ? b.field : rec.coll === "pages" ? "body" : "notes");
/** The live session an op or sync names: {rec, field, seg, block, base} (step S7). */
function sessionOf(b, msg) {
  const rec = cleanRec(b.rec); if (!rec) throw bad(msg);
  if (typeof b.block !== "string" || !BLOCK_RE.test(b.block) || typeof b.base !== "string" || !BASE_RE.test(b.base)) throw bad(msg);
  const seg = int(b.seg || 0, 0, 999); if (seg === null) throw bad("seg is a small integer");
  return { rec, field: fieldOf(b, rec), seg, block: b.block, base: b.base };
}

/* One rebuilder per kind of message: (b: what the member sent, tab) → the message the others get, with only the known fields,
   or a 400. */
const isText = (v, re) => typeof v === "string" && re.test(v);
const tabOr = (v, unset) => (isText(v, TAB_RE) ? v : unset);
const sealedData = v => typeof v === "string" && !!v && v.length <= MAX_SEALED && B64_RE.test(v);

function presenceMessage(b, tab) {
  const view = isText(b.view, VIEW_RE) ? b.view : "app";
  return { kind: "presence", tab, view, rec: b.rec === undefined || b.rec === null ? null : cleanRec(b.rec), on: b.on !== false };
}
/** A pointer on a board: {canvas: {x, y}, sel: the selected shapes}; out: it left the board (step S9). */
function canvasCursor(b, tab, rec) {
  if (!isObj(b.canvas)) throw bad("canvas is {x, y}");
  const x = num(b.canvas.x), y = num(b.canvas.y); if (x === null || y === null) throw bad("canvas is {x, y}");
  const sel = Array.isArray(b.sel) ? b.sel.filter(s => isText(s, RID_RE)).slice(0, 50) : [];
  return Object.assign({ kind: "cursor", tab, rec, canvas: { x, y }, sel }, b.out === true ? { out: true } : {});
}
/** A cursor or selection: on a board, else in the text of a record. */
function cursorMessage(b, tab) {
  const rec = cleanRec(b.rec); if (!rec) throw bad("a cursor names its record {coll, id}");
  if (b.canvas !== undefined) return canvasCursor(b, tab, rec);
  const field = fieldOf(b, rec);
  const seg = int(b.seg || 0, 0, 999); if (seg === null) throw bad("seg is a small integer");
  return { kind: "cursor", tab, rec, field, seg, a: cleanPos(b.a), h: cleanPos(b.h === undefined ? b.a : b.h) };
}
/**
 * Step S7: live-text edits. Each op is checked with the app's own lib/live-text.js (vendor/live-text.js: a Yjs update that
 * holds only plain text of the block, within the limits) and rebuilt from it.
 */
function opMessage(b, tab) {
  const session = sessionOf(b, "an op is {rec, field, seg, block, base, q, ops: [...]}");
  if (!Array.isArray(b.ops) || !b.ops.length || b.ops.length > MAX_OPS) throw bad("an op carries 1 to " + MAX_OPS + " live-text ops");
  const ops = LiveText ? LiveText.validOps(b.ops) : b.ops.every(isObj) ? b.ops : null;
  if (!ops) throw bad("malformed live-text ops (lib/live-text.js: {u: a Yjs update of the block's text, base64})");
  const q = int(b.q || 0, 0, 1e9); if (q === null) throw bad("q is the sender's message counter");
  return { kind: "op", tab, ...session, q, ops };
}
/**
 * Step S7: a member asks the others for a live session's state ({want: true}), or answers one member's request
 * ({to, toTab, nonce, part, parts, state}: a snapshot of lib/live-text.js in pieces, delivered to that member only).
 */
function syncMessage(b, tab) {
  const session = sessionOf(b, "a sync is {rec, field, seg, block, base, want | to, nonce, part, parts, state}");
  if (b.want === true) return { kind: "sync", tab, ...session, want: true };
  if (!isText(b.to, MID_RE) || !isText(b.nonce, NONCE_RE) || typeof b.state !== "string" || b.state.length > MAX_STATE) throw bad("a sync answer is {to, toTab, nonce, part, parts, state}");
  const parts = int(b.parts, 1, MAX_PARTS), part = int(b.part, 0, MAX_PARTS - 1);
  if (parts === null || part === null || part >= parts) throw bad("part / parts out of range");
  return { kind: "sync", tab, ...session, to: b.to, toTab: tabOr(b.toTab, null), nonce: b.nonce, part, parts, state: b.state };
}
/**
 * Step S8: an end-to-end encrypted space's presence, cursor, op or sync message, sealed with a key derived from the space
 * key (app/js/spaces/spaces-e2e.js); w: an editing message (op, sync), which needs the editor role; to / toTab: a sync
 * answer's addressee. The server relays it as it is and never keeps it (no presence memory in e2e spaces, CRY-02).
 */
function sealedMessage(b, tab) {
  const epoch = int(b.epoch, 1, 1e9), ctr = int(b.ctr, 1, Number.MAX_SAFE_INTEGER);
  if (epoch === null || ctr === null || !isText(b.kid, KID_RE) || !isText(b.iv, IV_RE) || !sealedData(b.data)) throw bad("a sealed message is {epoch, kid, ctr, iv, data, sig?, w?}");
  if (b.sig !== undefined && !isText(b.sig, SIG_RE)) throw bad("sig must be a base64 signature");
  const out = { kind: "sealed", tab, w: b.w === true, epoch, kid: b.kid, ctr, iv: b.iv, data: b.data };
  if (b.sig !== undefined) out.sig = b.sig;
  if (b.to !== undefined) { if (!isText(b.to, MID_RE)) throw bad("to is a member id"); out.to = b.to; out.toTab = tabOr(b.toTab, null); }
  return out;
}

const MESSAGES = { presence: presenceMessage, cursor: cursorMessage, op: opMessage, sync: syncMessage, changed: (b, tab) => ({ kind: "changed", tab }), sealed: sealedMessage };
/** The message a member sent → the message the others get (only known fields), or a 400. */
function normalize(b) {
  if (!isObj(b)) throw bad("send a JSON object {kind, …}");
  if (typeof b.kind !== "string" || !Object.hasOwn(MESSAGES, b.kind)) throw bad("kind must be presence, cursor, op, sync, changed or sealed");
  return MESSAGES[b.kind](b, tabOr(b.tab, "t"));
}

function createLive({ spaces, config, clock = () => new Date(), logger = null, checkMessage = null }) {
  const now = () => clock().getTime();
  const maxSubs = config.liveMaxSubs == null ? 200 : config.liveMaxSubs;
  const maxTenant = config.liveMaxSubsTenant > 0 ? config.liveMaxSubsTenant : Math.max(PER_SPACE, Math.floor(maxSubs / 4));
  const tenants = new Map(); // creator library (or the space's ns when unknown) -> open streams of its spaces
  const rate = config.liveRate == null || config.liveRate <= 0 ? 20 : config.liveRate;
  const streams = new Map(); // ns -> Set<sub {res, member, token, tab, ping}>
  const state = new Map(); // ns -> Map("<member>|<tab>" -> {presence?, cursor?, at})
  const opRate = config.liveOpRate == null || config.liveOpRate <= 0 ? 30 : config.liveOpRate;
  const buckets = new Map(); // token id -> {tokens, at}
  const opBuckets = new Map(); // token id -> {tokens, at}: "op" and "sync" messages (step S7)
  const opens = new Map(); // member id -> recent stream-open times (R9-01)
  const coalesce = new Map(); // ns -> timer of a pending "changed" sent by an editor
  let total = 0, seq = 0, sent = 0, dropped = 0;

  /* ---------- streams ---------- */
  function write(sub, event, data, ephemeral) {
    const r = sub.res;
    // R9-02: past SLOW_CLOSE a stalled reader's stream ends whatever the event (leave / changed / member are not ephemeral);
    // past SLOW_SKIP it misses ephemeral messages (presence, cursors)
    if (r.writableLength > SLOW_CLOSE) { dropped++; end(sub, null); return false; }
    if (ephemeral && r.writableLength > SLOW_SKIP) { dropped++; return false; }
    try { r.write(`id: ${++seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`); sent++; return true; } catch (e) { return false; }
  }
  /** Send to the space's streams; never to the member in `except` (its own messages), nor to the members in `blind` (the
      message names a record hidden from them: restricted projects). */
  function fan(ns, event, data, except, ephemeral = true, blind = null) {
    const set = streams.get(ns); if (!set) return 0; let n = 0;
    for (const s of [...set]) { if ((except && s.member === except) || (blind && blind.has(s.member))) continue; if (write(s, event, data, ephemeral)) n++; }
    return n;
  }
  function end(sub, bye) {
    if (sub.done) return; sub.done = true;
    if (bye) { try { sub.res.write(`event: bye\ndata: ${JSON.stringify(bye)}\n\n`); } catch (e) { /* closed */ } }
    clearInterval(sub.ping);
    const set = streams.get(sub.ns); if (set) { set.delete(sub); if (!set.size) streams.delete(sub.ns); }
    total--;
    if (sub.tenant) { const c = (tenants.get(sub.tenant) || 1) - 1; if (c > 0) tenants.set(sub.tenant, c); else tenants.delete(sub.tenant); }
    try { sub.res.end(); } catch (e) { /* closed */ }
    // the member's tab is gone: its presence and cursor go too (unless another stream of the same tab is still open)
    const left = set && [...set].some(s => s.member === sub.member && s.tab === sub.tab);
    if (!left) { const m = state.get(sub.ns); if (m) { m.delete(sub.member + "|" + sub.tab); if (!m.size) state.delete(sub.ns); } if ((!bye || bye.reason !== "deleted") && !sub.e2e) fan(sub.ns, "leave", { member: sub.member, tab: sub.tab, at: now() }, sub.member, false); }
  }
  function fresh(ns) {
    const m = state.get(ns); if (!m) return [];
    const t = now(); const out = [];
    for (const [k, v] of m) { if (t - v.at > KEEP_MS) m.delete(k); else out.push(v); }
    if (!m.size) state.delete(ns);
    return out;
  }
  /** Is sub's member still in the space with the role its stream was opened with? Otherwise the stream ends (bye removed
      or role): what a stream carries was decided by the gate for that role, so a changed role reconnects through the gate. */
  function still(sp, sub) {
    const r = sp && spaces.lookup(sp, sub.member);
    if (!r || r.status !== "active" || r.m.tokenId !== sub.token || r.m.revokedAt) { end(sub, { reason: "removed" }); return false; }
    if (sub.role && r.m.role !== sub.role) { end(sub, { reason: "role" }); return false; }
    return true;
  }
  /** Check every stream of space ns again now (a role, approval, transfer or access change). */
  async function recheck(ns) {
    const set = streams.get(ns); if (!set || !set.size) return;
    const sp = await spaces.load(ns);
    for (const s of [...set]) still(sp, s);
  }
  function open(req, res, auth, q, hidden = null, tenant = null) {
    const ns = auth.ns, set = streams.get(ns) || new Set();
    if (total >= maxSubs || set.size >= PER_SPACE) throw new HttpError(503, "too many open live streams", { retryAfterMs: 30000 });
    tenant = tenant || ns;
    if ((tenants.get(tenant) || 0) >= maxTenant) throw new HttpError(503, "the spaces of this library have too many open live streams", { code: "live_tenant_streams", retryAfterMs: 30000 });
    // R9-01: opening a stream has its own per-member rate (on top of the per-IP and per-token request limits), so stream churn
    // can't be used to spend server work or fan `leave` out to every co-member
    { const t = now(); const o = (opens.get(auth.memberId) || []).filter(x => t - x < OPEN_WINDOW_MS);
      if (o.length >= OPEN_MAX) throw new HttpError(429, "too many live stream openings for this member", { code: "live_open_rate", retryAfterMs: OPEN_WINDOW_MS });
      o.push(t); opens.set(auth.memberId, o);
      if (opens.size > 10000) for (const [k, v] of opens) { if (!v.length || t - v[v.length - 1] > OPEN_WINDOW_MS) opens.delete(k); } }
    if ([...set].filter(s => s.member === auth.memberId).length >= PER_MEMBER) throw new HttpError(429, "this member has too many open live streams", { code: "live_streams", retryAfterMs: 30000 });
    const tab = typeof q.tab === "string" && TAB_RE.test(q.tab) ? q.tab : "t";
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no", Connection: "keep-alive" });
    if (res.socket && res.socket.setNoDelay) res.socket.setNoDelay(true);
    if (req.socket && req.socket.setTimeout) req.socket.setTimeout(0);
    const e2e = !!(auth.space && auth.space.e2e);
    const sub = { res, ns, member: auth.memberId, token: auth.id, role: auth.role || null, tab, done: false, e2e };
    set.add(sub); streams.set(ns, set); total++;
    sub.tenant = tenant; tenants.set(tenant, (tenants.get(tenant) || 0) + 1);
    res.write(`retry: 5000\n\n`);
    // R9-03: an e2e space relays only `changed` and `member`, so who is online (peers, cursors, leave) is not shared either
    // restricted projects: presence and cursors on records hidden from this member are left out (hidden: their keys)
    const out = (x, rec) => !!hidden && !!rec && hidden.has(rec.coll + "/" + rec.id);
    const others = e2e ? [] : fresh(ns).filter(v => v.member !== auth.memberId).map(v => Object.assign({}, v, { presence: v.presence && out(v, v.presence.rec) ? undefined : v.presence, cursor: v.cursor && out(v, v.cursor.rec) ? undefined : v.cursor }));
    write(sub, "hello", { me: auth.memberId, tab, e2e: !!(auth.space && auth.space.e2e), peers: others.filter(v => v.presence).map(v => v.presence), cursors: others.filter(v => v.cursor).map(v => v.cursor), at: now() }, false);
    sub.ping = setInterval(() => {
      // a member no longer in the space (or a token replaced) loses its stream even if no hook ran
      // the whole chain ends in .catch: a throw in the check itself (lookup, end, write) is logged, never an unhandled rejection
      // (a load failure skips this ping; the next one tries again)
      Promise.resolve().then(() => spaces.load(ns)).then(sp => { if (still(sp, sub)) write(sub, "ping", { at: now() }, true); })
        .catch(e => { if (logger && logger.warn) logger.warn("live stream ping check failed", { err: String(e && e.message || e) }); });
    }, PING_MS);
    if (sub.ping.unref) sub.ping.unref();
    const gone = () => end(sub, null);
    req.on("close", gone); res.on("close", gone); res.on("error", gone);
  }

  /* ---------- messages ---------- */
  function allow(token, map, rate) {
    const t = now(); const b = map.get(token) || { tokens: rate * 2, at: t };
    b.tokens = Math.min(rate * 2, b.tokens + ((t - b.at) / 1000) * rate); b.at = t;
    map.set(token, b);
    if (map.size > 10000) for (const [k, v] of map) { if (t - v.at > 60000) map.delete(k); }
    if (b.tokens < 1) return Math.ceil(((1 - b.tokens) / rate) * 1000);
    b.tokens -= 1; return 0;
  }
  async function readText(req) {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > MAX_BODY) { req.resume(); throw new HttpError(413, "a live message is at most 4 KB", { code: "live_too_large", limitBytes: MAX_BODY }); }
    const chunks = []; let size = 0;
    await new Promise((resolve, reject) => {
      let failed = false;
      req.on("data", c => { if (failed) return; size += c.length; if (size > MAX_BODY) { failed = true; req.resume(); reject(new HttpError(413, "a live message is at most 4 KB", { code: "live_too_large", limitBytes: MAX_BODY })); return; } chunks.push(c); });
      req.on("end", () => { if (!failed) resolve(); }); req.on("error", reject);
    });
    return Buffer.concat(chunks).toString("utf8");
  }
  /** Milliseconds until the member may send again on the budget in map (0: now), without spending any of it. */
  function waitFor(token, map, rate) {
    const x = map.get(token); if (!x) return 0;
    const tokens = Math.min(rate * 2, x.tokens + ((now() - x.at) / 1000) * rate);
    return tokens < 1 ? Math.ceil(((1 - tokens) / rate) * 1000) : 0;
  }
  const tooFast = wait => new HttpError(429, "too many live messages; slow down", { code: "live_rate", retryAfterMs: wait });
  const isSealedWrite = body => body.kind === "sealed" && body.w === true;
  /**
   * The message in a request's body, spending the member's budget. A member already over both budgets is refused before
   * its body is read; a body that can't be read or parsed counts against the general budget; a parsed one against its
   * kind's (op and sync: their own, step S7), malformed and refused messages too.
   */
  async function readMessage(req, token) {
    const over = Math.min(waitFor(token, buckets, rate), waitFor(token, opBuckets, opRate));
    if (over) { req.resume(); throw tooFast(over); }
    let raw, body;
    try {
      raw = await readText(req);
      if (depthOf(raw) > MAX_DEPTH) throw bad("a live message nests at most 8 levels");
      try { body = raw ? safeJsonParse(raw) : null; } catch (e) { throw bad("invalid JSON"); }
    } catch (e) { allow(token, buckets, rate); throw e; }
    const opKind = isObj(body) && (body.kind === "op" || body.kind === "sync" || isSealedWrite(body));
    const wait = opKind ? allow(token, opBuckets, opRate) : allow(token, buckets, rate);
    if (wait) throw tooFast(wait);
    return body;
  }
  const isWrite = body => isObj(body) && (WRITE_KINDS.has(body.kind) || isSealedWrite(body));
  /** Whether the member may send editing messages at all: an editor, or (round 10) a member with an editor grant (project
   *  role, page share; src/space-share.js), whose op and sync messages are then checked on the record they name. */
  const mayWrite = (auth, body) => auth.rank >= EDITOR || !!(auth.grants && auth.grants.edit && body.kind !== "sealed");
  /** What a member sent → the checked, rebuilt message: one schema per message type (src/inbound-routes.js MESSAGES), then
   *  normalize. An editing message needs the right to edit, before the message is parsed further. */
  async function checkedMessage(auth, body) {
    const writing = isWrite(body);
    if (writing && !mayWrite(auth, body)) throw new HttpError(403, "editing messages need the editor role in the space", { code: "live_forbidden" });
    const msg = normalize(checkMessage ? checkMessage("live", body) : body);
    if (writing && auth.editRec && (msg.kind === "op" || msg.kind === "sync") && !(msg.rec && await auth.editRec(msg.rec))) throw new HttpError(403, "editing this item needs the editor role on it", { code: "live_forbidden" });
    return msg;
  }
  /** An end-to-end encrypted space relays sealed messages only, every other space none. */
  function checkSealing(sp, msg) {
    if (sp && sp.e2e && msg.kind !== "changed" && msg.kind !== "sealed") throw new HttpError(403, "an end-to-end encrypted space relays sealed live messages only (step S8)", { code: "live_e2e" });
    if (sp && !sp.e2e && msg.kind === "sealed") throw bad("sealed live messages are for end-to-end encrypted spaces");
  }
  /** An editor's nudge that the stored data changed: one "changed" per space per 250 ms. → the streams it will reach. */
  function nudge(auth) {
    if (!coalesce.has(auth.ns)) { const tm = setTimeout(() => { coalesce.delete(auth.ns); fan(auth.ns, "changed", { by: auth.memberId, at: now() }, auth.memberId, false); }, 250); if (tm.unref) tm.unref(); coalesce.set(auth.ns, tm); }
    return (streams.get(auth.ns) || new Set()).size;
  }
  /** Keep a member's latest presence or cursor, for the streams that open later. out: the message as the others get it. */
  function remember(auth, msg, out) {
    const m = state.get(auth.ns) || new Map(); const k = auth.memberId + "|" + msg.tab;
    const e = m.get(k) || { member: auth.memberId }; e.at = out.at;
    if (msg.kind === "cursor") e.cursor = out;
    else if (msg.on) e.presence = out;
    else { delete e.presence; delete e.cursor; }
    if (e.presence || e.cursor) m.set(k, e); else m.delete(k);
    if (m.size > STATE_MAX) m.delete(m.keys().next().value);
    if (m.size) state.set(auth.ns, m); else state.delete(auth.ns);
  }
  /** A sync answer reaches only the member (and tab) that asked; never the sender itself. → the streams reached. */
  function sendToOne(auth, kind, out, blind) {
    const set = streams.get(auth.ns);
    if (out.to === auth.memberId || !set || (blind && blind.has(out.to))) return 0;
    let n = 0;
    for (const s of [...set]) if (s.member === out.to && (!out.toTab || s.tab === out.toTab) && write(s, kind, out, true)) n++;
    return n;
  }
  /** Hand a message on to the members it is for → the streams reached. */
  async function relay(auth, msg, out) {
    if (msg.kind === "changed") return nudge(auth);
    if (msg.kind === "presence" || msg.kind === "cursor") remember(auth, msg, out);
    // restricted projects: a message naming a record goes only to the members who may see it
    const blind = out.rec && spaces.blindTo ? await spaces.blindTo(auth.ns, out.rec) : null;
    if ((msg.kind === "sync" || msg.kind === "sealed") && out.to) return sendToOne(auth, msg.kind, out, blind);
    return fan(auth.ns, msg.kind, out, auth.memberId, true, blind);
  }
  /** POST /v1/live: one message from a member to the others in the space. */
  async function post(req, res, auth, send) {
    const msg = await checkedMessage(auth, await readMessage(req, auth.id));
    const sp = await spaces.load(auth.ns);
    checkSealing(sp, msg);
    const out = Object.assign({ member: auth.memberId, name: text(auth.member && auth.member.name, 80) }, msg, { at: now() });
    delete out.kind;
    const n = await relay(auth, msg, out);
    // R9-03: in an end-to-end space the count of streams reached would tell who is online: it is left out there
    return send(res, 202, sp && sp.e2e ? { ok: true } : { ok: true, delivered: n }, { "Cache-Control": "no-store" });
  }

  /** GET / POST /v1/live (src/app.js, after the role gate: viewers and up). */
  async function route(req, res, { M, auth, q, send }) {
    if (auth.kind !== "member") throw new HttpError(404, "the live channel is for shared-space members (personal libraries use /v1/events)");
    if (M === "GET") { auth.space = await spaces.load(auth.ns); return open(req, res, auth, q || {}, spaces.hiddenOf ? await spaces.hiddenOf(auth.ns, auth.memberId) : null, spaces.creatorOf ? await spaces.creatorOf(auth.ns) : null); }
    if (M === "POST") return post(req, res, auth, send);
    throw new HttpError(405, "method not allowed");
  }

  /* ---------- hooks from src/spaces.js and the data-change nudges ---------- */
  /** A member was removed or left: its streams get `bye` and end at once; the others get `leave` and `member`. */
  function closeMember(ns, memberId, reason) {
    const set = streams.get(ns); let n = 0;
    if (set) for (const s of [...set]) if (s.member === memberId) { end(s, { reason }); n++; }
    const m = state.get(ns); if (m) for (const k of [...m.keys()]) if (k.startsWith(memberId + "|")) m.delete(k);
    fan(ns, "member", { member: memberId, event: reason, at: now() }, null, false);
    return n;
  }
  /** The space was deleted: every stream gets `bye` and ends; nothing of it stays in memory. */
  function closeSpace(ns, reason = "deleted") {
    const set = streams.get(ns); let n = 0;
    if (set) for (const s of [...set]) { end(s, { reason }); n++; }
    streams.delete(ns); state.delete(ns);
    const tm = coalesce.get(ns); if (tm) { clearTimeout(tm); coalesce.delete(ns); }
    return n;
  }
  /** Round "collab" (src/space-collab.js): a new chat operation (every member reads the chat again: only its sequence
      number travels, also in an end-to-end space), and a new notice for one member (to that member's streams only). */
  const broadcast = (ns, event, data) => fan(ns, event, data, null, false);
  function toMember(ns, memberId, event, data) {
    const set = streams.get(ns); if (!set) return 0; let n = 0;
    for (const s of [...set]) if (s.member === memberId && write(s, event, data, false)) n++;
    return n;
  }
  /** The roster changed (role, approval, transfer): members read it again. */
  const memberEvent = (ns, memberId, event) => { const n = fan(ns, "member", { member: memberId, event, at: now() }, null, false); return recheck(ns).then(() => n, e => { if (logger && logger.warn) logger.warn("live stream re-check failed", { err: String(e && e.message || e) }); return n; }); };
  /** src/event-stream.js: the space's stored data changed (after its content-hash check). */
  const watcher = { has: ns => streams.has(ns), changed: (ns, d) => fan(ns, "changed", { by: d.member || null, at: d.at }, null, false) };
  /** Every stream ends (server.close would otherwise wait for them). */
  function closeAll() { for (const set of [...streams.values()]) for (const s of [...set]) end(s, null); }
  const stats = () => ({ streams: total, max: maxSubs, spaces: streams.size, remembered: [...state.values()].reduce((a, m) => a + m.size, 0), sent, dropped });
  /** The member id of the request being handled (src/spaces.js authorize puts it in the request context). */
  const requestMember = () => { const c = requestContext.getStore(); return c && typeof c.member === "string" ? c.member : null; };

  if (logger && logger.debug) logger.debug("live channel on", { maxSubs, rate });
  return { route, closeMember, closeSpace, memberEvent, broadcast, toMember, watcher, closeAll, stats, requestMember, normalize, depthOf };
}

module.exports = { createLive, normalize, depthOf, MAX_BODY };
