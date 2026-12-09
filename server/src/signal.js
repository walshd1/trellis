"use strict";
/**
 * Signalling relay for direct sync between devices (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P6; app/CONTRACT.md "Peer sync",
 * "Signalling"). Node built-ins only. Off unless TRELLIS_SYNC_SIGNAL=1; TRELLIS_SYNC_SIGNAL_ONLY=1 turns it on and every other
 * route off (src/app.js), for people who host no sync data.
 *
 * Paired devices of one direct-sync group drop sealed blobs into a rendezvous room and read the room, so they can exchange
 * WebRTC offers and answers without a code pair. The room id is derived from the group key per key epoch and per day
 * (app/lib/p2p-rdv.js); every blob is sealed under the group key and signed by its sender's device key. This relay cannot
 * open, check or forge any of it, so it treats every client as able to post anything and keeps itself small:
 *
 *   POST /v1/signal  {room, blob}             → 202 {ok, id}       store one blob in the room for TTL (2 minutes)
 *   GET  /v1/signal?rooms=<id>[,<id>…]&after=<cursor>&wait=<s>    → 200 {msgs: [{id, room, blob, at}], cursor}
 *        the room's blobs with id > after (all of the last 2 minutes without after); with wait (≤ 25 s) and nothing
 *        to return, the request waits until a blob arrives in one of the rooms (long poll)
 *
 * Accepted: server-config (full) tokens only (API and capture tokens: 403 {code: "signal_forbidden"}; shared-space members: the role gate's 403); rooms are
 * per namespace (a token's rooms are invisible to another token). A body is exactly {room, blob}: room = 43 base64url
 * characters (32 bytes), blob = base64url of [version 1][12-byte IV][AES-GCM ciphertext + tag] of at least 541 and at most
 * 16,384 bytes (what lib/p2p-rdv.js makes: anything else, any other field, plain JSON or text is refused: 400
 * {code: "signal_bad"}). The same blob twice within the TTL: 409 {code: "signal_replay"} (devices refuse replays too, by
 * the nonce inside the seal). Limits: TRELLIS_SYNC_SIGNAL_RATE posts per minute per token (default 30; 429
 * {code: "signal_rate"}), 120 reads per minute per token (429), 100 rooms per namespace (429 {code: "signal_rooms"}), 64
 * blobs per room (the oldest go), 4 rooms per read, 8 waiting reads per namespace (429 {code: "signal_waiting"}), 4,000
 * blobs per process (503). NOTHING IS STORED: blobs live in memory for 2 minutes and never touch DATA_DIR; one process
 * only (several processes behind one address need a shared bus, out of scope like the live channel's).
 */
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");

const TTL_MS = 120000, MAX_WAIT_S = 25, MAX_ROOMS = 100, PER_ROOM = 64, ROOMS_PER_READ = 4, MAX_WAITING = 8, MAX_TOTAL = 4000, READS_PER_MIN = 120;
const MIN_BYTES = 13 + 16 + 512, MAX_BYTES = 16384, MAX_BODY = 23000;
const ROOM_RE = /^[A-Za-z0-9_-]{43}$/, B64U_RE = /^[A-Za-z0-9_-]+$/;

const refuse = (status, code, message) => new HttpError(status, message, { code });

function createSignal({ config, clock = () => new Date(), checkMessage = null }) {
  const now = () => clock().getTime();
  const rate = Math.max(1, Number(config.signalRate) || 30);
  const spaces = new Map(); // ns → {rooms: Map(room → [{id, room, blob, at, h}]), seen: Map(hash → at), waiting: Set, posts: [t…], reads: [t…]}
  let seq = 0, total = 0;
  const nsOf = ns => { let s = spaces.get(ns); if (!s) { s = { rooms: new Map(), seen: new Map(), waiting: new Set(), posts: [], reads: [] }; spaces.set(ns, s); } return s; };
  function prune(s, t) {
    for (const [r, list] of s.rooms) { const keep = list.filter(m => t - m.at < TTL_MS); total -= list.length - keep.length; if (keep.length) s.rooms.set(r, keep); else s.rooms.delete(r); }
    for (const [h, at] of s.seen) if (t - at >= TTL_MS) s.seen.delete(h);
    s.posts = s.posts.filter(x => t - x < 60000); s.reads = s.reads.filter(x => t - x < 60000);
  }
  const sweep = () => { const t = now(); for (const [ns, s] of spaces) { prune(s, t); if (!s.rooms.size && !s.seen.size && !s.waiting.size && !s.posts.length && !s.reads.length) spaces.delete(ns); } };
  const timer = setInterval(sweep, 30000); if (timer.unref) timer.unref();

  /** The sealed-blob shape (nothing the relay could read). */
  function checkBody(body) {
    const bad = m => refuse(400, "signal_bad", m || "a signalling message is {room, blob}: a rendezvous id and a sealed blob, nothing else");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw bad();
    const keys = Object.keys(body); if (keys.length !== 2 || !keys.includes("room") || !keys.includes("blob")) throw bad();
    if (typeof body.room !== "string" || !ROOM_RE.test(body.room)) throw bad("room is a 43-character rendezvous id");
    if (typeof body.blob !== "string" || !B64U_RE.test(body.blob) || body.blob.length % 4 === 1) throw bad("blob is base64url");
    const u = Buffer.from(body.blob, "base64url");
    if (u.length < MIN_BYTES || u.length > MAX_BYTES || u[0] !== 1) throw bad("blob is not a sealed signalling message");
  }

  async function post(req, res, { ns, readJson, send }) {
    const s = nsOf(ns), t = now(); prune(s, t);
    if (s.posts.length >= rate) throw refuse(429, "signal_rate", "too many signalling messages for this token; try again in a minute");
    const body = await readJson(req, MAX_BODY);
    if (checkMessage) checkMessage("signal", body); // the message schema (src/inbound-routes.js MESSAGES), then the seal's shape
    checkBody(body);
    s.posts.push(t);
    const h = crypto.createHash("sha256").update(body.blob).digest("hex");
    if (s.seen.has(h)) throw refuse(409, "signal_replay", "this blob was relayed already");
    if (!s.rooms.has(body.room) && s.rooms.size >= MAX_ROOMS) throw refuse(429, "signal_rooms", "too many rendezvous rooms for this token");
    if (total >= MAX_TOTAL) throw refuse(503, "signal_full", "the signalling relay is full; try again shortly");
    const list = s.rooms.get(body.room) || [];
    const m = { id: ++seq, room: body.room, blob: body.blob, at: t };
    list.push(m); total++; if (list.length > PER_ROOM) { list.shift(); total--; }
    s.rooms.set(body.room, list); s.seen.set(h, t);
    for (const w of [...s.waiting]) if (w.rooms.includes(body.room)) w.wake();
    return send(res, 202, { ok: true, id: m.id });
  }

  async function read(req, res, { ns, q, send }) {
    const s = nsOf(ns), t = now(); prune(s, t);
    if (s.reads.length >= READS_PER_MIN) throw refuse(429, "signal_rate", "too many signalling reads for this token; try again in a minute");
    const rooms = String(q.rooms || "").split(",").filter(Boolean);
    if (!rooms.length || rooms.length > ROOMS_PER_READ || !rooms.every(r => ROOM_RE.test(r))) throw refuse(400, "signal_bad", "rooms is a list of up to 4 rendezvous ids");
    const after = /^\d{1,15}$/.test(String(q.after || "")) ? Number(q.after) : 0;
    const wait = Math.min(MAX_WAIT_S, Math.max(0, parseInt(q.wait, 10) || 0));
    s.reads.push(t);
    const pick = () => { const out = []; for (const r of rooms) for (const m of s.rooms.get(r) || []) if (m.id > after && now() - m.at < TTL_MS) out.push({ id: m.id, room: m.room, blob: m.blob, at: m.at }); return out.sort((a, b) => a.id - b.id); };
    let msgs = pick();
    if (!msgs.length && wait > 0) {
      if (s.waiting.size >= MAX_WAITING) throw refuse(429, "signal_waiting", "too many waiting signalling reads for this token");
      await new Promise(resolve => {
        const w = { rooms, wake: () => { done(); } };
        const tm = setTimeout(() => done(), wait * 1000);
        function done() { if (!s.waiting.has(w)) return; s.waiting.delete(w); clearTimeout(tm); resolve(); }
        s.waiting.add(w); req.on("close", done); res.on("close", done);
      });
      if (res.destroyed || res.writableEnded) return;
      msgs = pick();
    }
    return send(res, 200, { msgs, cursor: msgs.length ? msgs[msgs.length - 1].id : Math.max(after, 0) }, { "Cache-Control": "no-store" });
  }

  /** /v1/signal (src/app.js calls this only when signalling is on). */
  async function route(req, res, { M, auth, q, readJson, send }) {
    if (auth.kind !== "full") throw refuse(403, "signal_forbidden", "signalling takes the server's own (full) tokens only");
    if (M === "POST") return post(req, res, { ns: auth.ns, readJson, send });
    if (M === "GET") return read(req, res, { ns: auth.ns, q, send });
    throw new HttpError(405, "method not allowed");
  }
  const stats = () => ({ namespaces: spaces.size, blobs: total });
  const close = () => { clearInterval(timer); for (const s of spaces.values()) for (const w of [...s.waiting]) w.wake(); };
  return { route, stats, close, TTL_MS };
}

module.exports = { createSignal };
