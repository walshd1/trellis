"use strict";
/**
 * Collaboration inside a shared space (round "collab"; app/CONTRACT.md "Collaboration in shared spaces"): the space's
 * chat, the members' notification inboxes (mentions) and Web Push to members. Node built-ins only. Built by
 * src/spaces.js (createSpaces) and reached through its route(); the role gate (src/space-authz.js) runs first, default
 * deny, and every route below re-checks what the gate cannot know (who wrote a message, who a notice is for).
 *
 * Routes (member tokens only; the space is the token's own):
 *   GET  /v1/spaces/:id/chat?since=n        viewer+    the chat's operations after n ({seq, floor, ops, more})
 *   POST /v1/spaces/:id/chat                commenter+ one operation: plain {op: "msg", id, text, reply?, ref?, files?} |
 *                                                      {op: "edit", id, text} (own) | {op: "del", id} (own; admin+ any) |
 *                                                      {op: "react", id, emoji, on}; end-to-end spaces: {sealed, files?}
 *                                                      (files: up to 4 opaque paths chat/<name> of sealed attachments)
 *   POST /v1/spaces/:id/notify              commenter+ {to: [memberId ≤ 20], kind: "mention", coll?, id?, title?, where?, excerpt?,
 *                                                      chat?} or (end-to-end) {to, sealed}: one notice per recipient
 *   GET  /v1/spaces/:id/inbox?since=n       viewer+    this member's own notices after n
 *   GET  /v1/spaces/:id/push                viewer+    {publicKey, registered}: the server's VAPID key
 *   POST /v1/spaces/:id/push                viewer+    {subscription, private, labels}: this member's push subscription
 *   DELETE /v1/spaces/:id/push              viewer+    removes this member's subscriptions
 * files (round 10, FULL-ANYTYPE gap 7): up to 4 {p: "chat/<name>", name, size, type} naming files the sender uploaded to the
 * space's attachment store first (PUT /v1/attachments/chat/<name>: editors and up; the gate), read by members with GET; a
 * message may then carry no text. The text is Markdown the devices render through their escaping renderer.
 * Viewers read the chat (they never post); commenters and up post, edit and delete their own messages and react; admins
 * and the owner delete anyone's message. A pending member has none of it (the gate). Notices go only to active members
 * other than the sender; a member reads only its own.
 *
 * End-to-end encrypted spaces: chat operations and notices are sealed by the members (app/js/spaces/spaces-e2e.js "box":
 * {format: "trellis-space-box", v: 1, k: "chat" | "note", ch, epoch, kid, ctr, iv, data, sig}, signed by the sender's
 * device key, which must be the member's own kid); the server stores them opaquely, so it learns who wrote to the chat or
 * mentioned whom, and when (what the live channel's addressed sealed messages already show), never the text, the item or
 * the excerpt. A push to a member of an end-to-end space carries generic words only.
 *
 * Push: a member registers the push subscription of its device with the space (one member is one device; at most 4).
 * A subscription is accepted only for an https push service (src/w10-int.js cleanSub, the same check as personal
 * push). `private: true` (the device has an app lock) or an end-to-end space: the push says only that something
 * happened ("labels.private"), never who wrote what. Sent through src/w10-int.js sendRaw with the server's VAPID keys.
 *
 * Storage (mode 0600, written atomically under the space lock): DATA_DIR/<ns>/chat.json {v: 1, seq, floor, ops: [the
 * last CHAT_MAX]}, inbox.json {v: 1, seq, items: [the last INBOX_MAX; at most INBOX_PER per recipient]}, push.json
 * {v: 1, subs: {memberId: [sub]}}; subscriptions of members who left or were removed are never used (notices go to
 * active members only) and are dropped at the next registration.
 * Restricted projects (src/space-share.js viewOf): a member does not get the link (ref) of a chat message to an item hidden
 * from it, notices about such an item are not delivered to it (nor pushed), and its inbox leaves out notices about items
 * hidden from it now.
 * Rate limits per member token: chat operations TRELLIS_SYNC_CHAT_RATE a minute (default 30), notices
 * TRELLIS_SYNC_NOTIFY_RATE a minute (default 60, each recipient counts); 429 {code: "collab_rate", retryAfterMs}.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { atomicWrite } = require("./store");
const { HttpError } = require("./http-util");
const { safeJsonParse, createLimiter } = require("./security");
const A = require("./space-authz");

const CHAT_MAX = 5000, INBOX_MAX = 4000, INBOX_PER = 300, PUSH_PER = 4, TO_MAX = 20;
const MID_RE = /^m[0-9a-f]{16}$/, MSG_RE = /^[A-Za-z0-9_-]{6,40}$/, RID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const KID_RE = /^[a-z2-7]{26}$/, IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/, B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const COLLS = new Set(["tasks", "projects", "pages"]), WHERE = new Set(["notes", "comment", "body", "title", "chat"]);
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
/** Text a member typed: no control or bidi-override characters (new lines kept), trimmed, bounded. */
const cleanText = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f‪-‮⁦-⁩]/g, "").trim().slice(0, max) : "");
/** One emoji (or a short symbol): 1-8 characters, no letters, digits, spaces or markup. */
const cleanEmoji = v => (typeof v === "string" && v.length >= 1 && v.length <= 8 && !/[\p{L}\p{N}\s<>&"'`\\]/u.test(v) ? v : null);

/** Chat attachments (round 10): up to 4 {p: "chat/<file name>", name, size, type}; anything else is a 400. */
const FILE_P = /^chat\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
function cleanFiles(v) {
  if (!Array.isArray(v) || v.length > 4) throw new HttpError(400, "`files` lists at most 4 attachments");
  return v.map(f => {
    if (!isObj(f) || typeof f.p !== "string" || !FILE_P.test(f.p) || f.p.includes("..") || !Number.isSafeInteger(f.size) || f.size < 0 || f.size > 1e9) throw new HttpError(400, "an attachment is {p: chat/<name>, name, size, type}");
    return { p: f.p, name: cleanText(f.name, 120) || f.p.slice(5), size: f.size, type: typeof f.type === "string" && /^[a-z]+\/[a-z0-9.+-]{1,80}$/i.test(f.type) ? f.type : "application/octet-stream" };
  });
}
/** A sealed box's shape: {format: "trellis-space-box", v: 1, k, ch, epoch, kid, ctr, iv, data, sig}. */
function boxShape(env, k) {
  if (!isObj(env) || env.format !== "trellis-space-box" || env.v !== 1 || env.k !== k) return `send {sealed: a signed sealed ${k === "chat" ? "chat operation" : "notice"}}`;
  const extra = Object.keys(env).filter(x => !["format", "v", "k", "ch", "epoch", "kid", "ctr", "iv", "data", "sig"].includes(x));
  if (extra.length) return `unexpected field ${String(extra[0]).slice(0, 40)} in a sealed box`;
  if (typeof env.ch !== "string" || !/^space:[A-Za-z0-9_-]{22}$/.test(env.ch) || !Number.isSafeInteger(env.epoch) || env.epoch < 1 || !Number.isSafeInteger(env.ctr) || env.ctr < 1) return "ch / epoch / ctr malformed";
  if (typeof env.iv !== "string" || !IV_RE.test(env.iv) || typeof env.data !== "string" || !env.data || !B64.test(env.data)) return "iv / data malformed";
  if (typeof env.kid !== "string" || !KID_RE.test(env.kid) || typeof env.sig !== "string" || !SIG_RE.test(env.sig)) return "kid / sig malformed";
  if (JSON.stringify(env).length > 12 * 1024) return "a sealed box is at most 12 KB";
  return null;
}

function createSpaceCollab({ store, config, now, lookup, recheck, getLive, getPush = () => null, logger = null, hiddenFor = async () => null, canSee = async () => true }) {
  const file = (ns, f) => path.join(store.nsDir(ns), f);
  const chatRate = createLimiter(60000, config.chatRate == null ? 30 : config.chatRate, now);
  const noteRate = createLimiter(60000, config.notifyRate == null ? 60 : config.notifyRate, now);
  const lock = (ns, fn) => store.withLock("collab:" + ns, fn);
  async function read(ns, f, empty) {
    try { const o = safeJsonParse(await fsp.readFile(file(ns, f), "utf8")); if (o && o.v === 1) return Object.assign(empty(), o); } catch (e) { if (e.code !== "ENOENT") throw e; }
    return empty();
  }
  const write = (ns, f, o) => atomicWrite(file(ns, f), JSON.stringify(o));
  const emptyChat = () => ({ v: 1, seq: 0, floor: 0, ops: [] });
  const emptyInbox = () => ({ v: 1, seq: 0, items: [] });
  const emptyPush = () => ({ v: 1, subs: {} });
  function limit(lim, key, n = 1) {
    for (let i = 0; i < n; i++) if (lim.exceeded(key)) throw new HttpError(429, "too many messages: wait a little", { code: "collab_rate", retryAfterMs: lim.windowMs });
  }
  const since = q => Math.max(0, Number.parseInt(String((q && q.since) || "0"), 10) || 0);
  const memberOf = (sp, mid) => { const r = lookup(sp, mid); return r && r.status === "active" ? r.m : null; };
  /** End-to-end space: the box must be this member's own (its kid) and under an epoch the roster reached. */
  function checkBox(sp, auth, env, k) {
    const err = boxShape(env, k); if (err) throw new HttpError(400, err, { code: "e2e_sealed" });
    if (env.ch !== "space:" + sp.id) throw new HttpError(400, "a sealed box of another space", { code: "e2e_sealed" });
    const me = memberOf(sp, auth.memberId); if (!me || env.kid !== me.kid) throw new HttpError(403, "seal with your own device key", { code: "roster_signer" });
    if (env.epoch > (Number(sp.keyEpoch) || 1)) throw new HttpError(409, "sealed under a space key epoch the roster has not reached", { code: "e2e_epoch", epoch: Number(sp.keyEpoch) || 1 });
  }

  /* ---------- chat ---------- */
  /** Who wrote message id (its "msg" op), from the stored log; null when unknown (trimmed or never sent). */
  const authorOf = (c, id) => { for (const o of c.ops) if (o.op === "msg" && o.id === id) return o.by; return null; };
  async function chatPost(req, res, auth, sp, readJson, send) {
    const body = await readJson(req, 32 * 1024);
    let op;
    if (sp.e2e) {
      checkBox(sp, auth, body && body.sealed, "chat"); op = { sealed: body.sealed };
      // wave G: the opaque store paths of the sealed attachments, in clear, so the orphan sweep (src/app.js) keeps them
      if (body.files !== undefined) { if (!Array.isArray(body.files) || body.files.length > 4 || !body.files.every(f => typeof f === "string" && FILE_P.test(f) && !f.includes(".."))) throw new HttpError(400, "`files` lists at most 4 attachment paths chat/<name>"); if (body.files.length) op.att = [...new Set(body.files)]; }
    }
    else {
      if (body && body.sealed !== undefined) throw new HttpError(400, "sealed chat operations are for end-to-end encrypted spaces", { code: "e2e_only" });
      const kind = body && body.op;
      if (!["msg", "edit", "del", "react"].includes(kind)) throw new HttpError(400, "`op` must be msg, edit, del or react");
      if (typeof body.id !== "string" || !MSG_RE.test(body.id)) throw new HttpError(400, "`id` is 6-40 letters, digits, _ or -");
      op = { op: kind, id: body.id };
      if (kind === "msg" && body.files !== undefined) op.files = cleanFiles(body.files);
      if (kind === "msg" || kind === "edit") { op.text = cleanText(body.text, 4000); if (!op.text && !(op.files && op.files.length)) throw new HttpError(400, "a message needs `text`"); }
      if (kind === "msg" && body.reply !== undefined) { if (typeof body.reply !== "string" || !MSG_RE.test(body.reply)) throw new HttpError(400, "`reply` must be a message id"); op.reply = body.reply; }
      if (kind === "msg" && body.ref !== undefined) { const r = body.ref; if (!isObj(r) || !COLLS.has(r.coll) || typeof r.id !== "string" || !RID_RE.test(r.id)) throw new HttpError(400, "`ref` must be {coll: tasks | projects | pages, id}"); op.ref = { coll: r.coll, id: r.id }; }
      if (kind === "react") { op.emoji = cleanEmoji(body.emoji); if (!op.emoji) throw new HttpError(400, "`emoji` must be one emoji"); op.on = body.on !== false; }
    }
    limit(chatRate, auth.id);
    const out = await lock(auth.ns, async () => {
      await recheck(auth); // a removal or demotion since the gate refuses this request too
      const c = await read(auth.ns, "chat.json", emptyChat);
      if (!sp.e2e) {
        const author = op.op === "msg" ? null : authorOf(c, op.id);
        if (op.op === "msg" && authorOf(c, op.id)) throw new HttpError(409, "a message with that id exists", { code: "msg_exists" });
        if (op.op !== "msg" && !author) throw new HttpError(404, "message not found");
        if (op.op === "edit" && author !== auth.memberId) throw new HttpError(403, "you can edit only your own messages", { code: "own_message" });
        if (op.op === "del" && author !== auth.memberId && A.rankOf(auth.role) < A.RANK.admin) throw new HttpError(403, "you can delete only your own messages", { code: "own_message" });
        if (op.reply && !authorOf(c, op.reply)) throw new HttpError(400, "`reply` must be a message of this chat");
      }
      const n = c.seq + 1; c.seq = n;
      c.ops.push(Object.assign({ n, at: now(), by: auth.memberId }, op));
      if (c.ops.length > CHAT_MAX) { const cut = c.ops.length - CHAT_MAX; c.floor = c.ops[cut - 1].n; c.ops.splice(0, cut); }
      await write(auth.ns, "chat.json", c);
      return { ok: true, n };
    });
    const live = getLive(); if (live && live.broadcast) live.broadcast(auth.ns, "chat", { n: out.n, by: auth.memberId, at: now() });
    return send(res, 201, out);
  }
  async function chatGet(res, auth, q, send) {
    const c = await read(auth.ns, "chat.json", emptyChat); const s = since(q);
    let ops = c.ops.filter(o => o.n > s).slice(0, 500);
    // restricted projects: a message's link to an item hidden from this member goes (its text stays: it is the chat's)
    const hid = ops.some(o => o.ref) ? await hiddenFor(auth) : null;
    if (hid && hid.size) ops = ops.map(o => (o.ref && hid.has(o.ref.coll + "/" + o.ref.id) ? Object.assign({}, o, { ref: undefined }) : o));
    return send(res, 200, { seq: c.seq, floor: c.floor, ops, more: ops.length === 500 }, { "Cache-Control": "no-store" });
  }

  /* ---------- notices (mentions) ---------- */
  async function notify(req, res, auth, sp, readJson, send) {
    const body = await readJson(req, 32 * 1024);
    const to = Array.isArray(body && body.to) ? [...new Set(body.to)] : null;
    if (!to || !to.length || to.length > TO_MAX || !to.every(m => typeof m === "string" && MID_RE.test(m))) throw new HttpError(400, `\`to\` must list 1-${TO_MAX} member ids`);
    if (to.includes(auth.memberId)) throw new HttpError(400, "you cannot notify yourself");
    const gone = to.filter(m => !memberOf(sp, m)); if (gone.length) throw new HttpError(404, "not a member of this space: " + gone[0], { code: "not_member" });
    let item;
    if (sp.e2e) { checkBox(sp, auth, body.sealed, "note"); item = { sealed: body.sealed }; }
    else {
      if (body.sealed !== undefined) throw new HttpError(400, "sealed notices are for end-to-end encrypted spaces", { code: "e2e_only" });
      if (body.kind !== "mention") throw new HttpError(400, "`kind` must be mention");
      item = { kind: "mention" };
      if (body.coll !== undefined || body.id !== undefined) { if (!COLLS.has(body.coll) || typeof body.id !== "string" || !RID_RE.test(body.id)) throw new HttpError(400, "`coll` / `id` must name a task, project or page"); item.coll = body.coll; item.id = body.id; }
      if (body.chat !== undefined) { if (typeof body.chat !== "string" || !MSG_RE.test(body.chat)) throw new HttpError(400, "`chat` must be a message id"); item.chat = body.chat; }
      if (!item.id && !item.chat) throw new HttpError(400, "a notice names an item (coll, id) or a chat message");
      if (body.where !== undefined) { if (!WHERE.has(body.where)) throw new HttpError(400, "`where` must be notes, comment, body, title or chat"); item.where = body.where; }
      const ex = cleanText(body.excerpt, 200); if (ex) item.excerpt = ex;
      const tt = item.id ? cleanText(body.title, 120) : ""; if (tt) item.title = tt; // the item's title, so the notice reads right before the item has synced (FULL-APPFLOWY N2); kept only for recipients who may see the item (below)
    }
    limit(noteRate, auth.id, to.length);
    // restricted projects: a notice about an item goes only to the recipients who may see it (the others get nothing)
    const reach = []; for (const m of to) if (!item.id || await canSee(auth.ns, sp, m, item.coll, item.id)) reach.push(m);
    to.length = 0; to.push(...reach);
    const ns = await lock(auth.ns, async () => {
      await recheck(auth);
      const box = await read(auth.ns, "inbox.json", emptyInbox);
      const made = [];
      for (const m of to) {
        const n = box.seq + 1; box.seq = n;
        const it = Object.assign({ n, at: now(), from: auth.memberId, to: m }, item); box.items.push(it); made.push(it);
        const mine = box.items.filter(x => x.to === m); if (mine.length > INBOX_PER) { const drop = new Set(mine.slice(0, mine.length - INBOX_PER)); box.items = box.items.filter(x => !drop.has(x)); }
      }
      if (box.items.length > INBOX_MAX) box.items.splice(0, box.items.length - INBOX_MAX);
      await write(auth.ns, "inbox.json", box);
      return made;
    });
    const live = getLive();
    for (const it of ns) if (live && live.toMember) live.toMember(auth.ns, it.to, "notify", { n: it.n, at: it.at });
    pushNotices(auth, sp, ns).catch(e => { if (logger) logger.warn("space push failed", { error: String(e && e.message || e).slice(0, 120) }); });
    return send(res, 201, { ok: true, n: ns.map(x => x.n) });
  }
  async function inbox(res, auth, q, send) {
    const box = await read(auth.ns, "inbox.json", emptyInbox); const s = since(q);
    let items = box.items.filter(x => x.to === auth.memberId && x.n > s).slice(0, 300);
    const hid = items.some(x => x.id) ? await hiddenFor(auth) : null; // restricted projects: notices about items now hidden from me go
    if (hid && hid.size) items = items.filter(x => !(x.id && hid.has(x.coll + "/" + x.id)));
    return send(res, 200, { seq: box.seq, items, more: items.length === 300 }, { "Cache-Control": "no-store" });
  }

  /* ---------- push ---------- */
  async function pushNotices(auth, sp, made) {
    const P = getPush(); if (!P || !made.length) return 0;
    const store0 = await read(auth.ns, "push.json", emptyPush);
    const from = (memberOf(sp, auth.memberId) || {}).name || "";
    let sent = 0; const gone = [];
    for (const it of made) {
      const subs = Array.isArray(store0.subs[it.to]) ? store0.subs[it.to] : []; if (!subs.length) continue;
      for (const s of subs) {
        const L = s.labels || {};
        // private previews (the device has an app lock) and end-to-end spaces: generic words, never who wrote what (owner decision)
        const priv = !!s.private || !!sp.e2e;
        const payload = priv ? { title: "Trellis", body: L.private || "You have a new notification.", tag: "trellis-space-" + sp.id, private: true }
          : { title: String(L.mention || "New mention").slice(0, 60) + (sp.name ? " · " + String(sp.name).slice(0, 60) : ""), body: (from ? from + ": " : "") + String(it.excerpt || "").slice(0, 160), tag: "trellis-space-" + sp.id };
        const r = await P.sendRaw(s, payload).catch(e => ({ ok: false, error: String(e && e.message || e) }));
        if (r && r.ok) sent++; else if (r && r.gone) gone.push(s.endpoint);
      }
    }
    if (gone.length) await lock(auth.ns, async () => { const p = await read(auth.ns, "push.json", emptyPush); for (const k of Object.keys(p.subs)) p.subs[k] = p.subs[k].filter(s => !gone.includes(s.endpoint)); await write(auth.ns, "push.json", p); });
    return sent;
  }
  async function pushRoute(req, res, auth, sp, M, readJson, send) {
    const P = getPush();
    if (M === "GET" || M === "HEAD") { const p = await read(auth.ns, "push.json", emptyPush); return send(res, 200, { available: !!P, publicKey: P ? P.keys().publicKey : null, registered: (p.subs[auth.memberId] || []).length }, { "Cache-Control": "no-store" }); }
    if (M === "DELETE") { const n = await lock(auth.ns, async () => { const p = await read(auth.ns, "push.json", emptyPush); const k = (p.subs[auth.memberId] || []).length; delete p.subs[auth.memberId]; await write(auth.ns, "push.json", p); return k; }); return send(res, 200, { ok: true, removed: n }); }
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    if (!P) throw new HttpError(404, "push is not available on this server");
    const body = await readJson(req, 16 * 1024);
    const sub = await P.cleanSub(body, "");
    const L = isObj(body.labels) ? body.labels : {};
    const labels = {}; for (const k of ["mention", "private"]) if (typeof L[k] === "string" && L[k].trim()) labels[k] = cleanText(L[k], 80);
    const entry = { endpoint: sub.endpoint, keys: sub.keys, labels, private: body.private === true, at: now() };
    await lock(auth.ns, async () => {
      const p = await read(auth.ns, "push.json", emptyPush);
      for (const k of Object.keys(p.subs)) if (!memberOf(sp, k)) delete p.subs[k]; // members who left or were removed
      const list = (Array.isArray(p.subs[auth.memberId]) ? p.subs[auth.memberId] : []).filter(s => s.endpoint !== entry.endpoint);
      list.push(entry); p.subs[auth.memberId] = list.slice(-PUSH_PER);
      await write(auth.ns, "push.json", p);
    });
    return send(res, 201, { ok: true, private: entry.private });
  }

  /** /v1/spaces/:id/{chat, notify, inbox, push}; null when the path is none of these. The gate already allowed it. */
  function route(req, res, { sub, M, auth, sp, readJson, send, q }) {
    if (sub[0] === "chat" && sub.length === 1 && (M === "GET" || M === "HEAD")) return chatGet(res, auth, q, send);
    if (sub[0] === "chat" && sub.length === 1 && M === "POST") return chatPost(req, res, auth, sp, readJson, send);
    if (sub[0] === "notify" && sub.length === 1 && M === "POST") return notify(req, res, auth, sp, readJson, send);
    if (sub[0] === "inbox" && sub.length === 1 && (M === "GET" || M === "HEAD")) return inbox(res, auth, q, send);
    if (sub[0] === "push" && sub.length === 1) return pushRoute(req, res, auth, sp, M, readJson, send);
    return null;
  }
  return { route, boxShape };
}

module.exports = { createSpaceCollab, boxShape };
