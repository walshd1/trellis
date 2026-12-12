"use strict";
/**
 * Reminders and the daily digest in a chat room (wave Q): Nextcloud Talk through a Talk bot, and Matrix (Element, Tchap,
 * BwMessenger, openDesk's chat) through the Client-Server API. Off until the owner saves a room; secrets are write-only.
 *
 *   Nextcloud Talk (the "Bots and webhooks" API): POST <server>/ocs/v2.php/apps/spreed/api/v1/bot/<conversation token>/message
 *     with {message, referenceId}; headers OCS-APIRequest: true, X-Nextcloud-Talk-Bot-Random (a fresh random string) and
 *     X-Nextcloud-Talk-Bot-Signature = hex HMAC-SHA256 over random + message with the bot's shared secret (40-128 characters,
 *     set when the server administrator installs the bot with occ talk:bot:install). verifyTalk() checks the other direction
 *     (X-Nextcloud-Talk-Random / -Signature over random + body) with a constant-time compare, for a bot that receives.
 *   Matrix: PUT <homeserver>/_matrix/client/v3/rooms/<room id>/send/m.room.message/<txn id> with Authorization: Bearer <access
 *     token> and {msgtype: "m.notice", body}; a room alias (#room:server) is resolved once through GET
 *     /_matrix/client/v3/directory/room/<alias>.
 *
 * Settings: DATA_DIR/<ns>/chat-notify.json. REST (full sync tokens): GET /v1/chat-notify, PATCH /v1/chat-notify
 * {talk: {server, conversation, secret, reminders, digest, digestTime}, matrix: {homeserver, room, accessToken, reminders,
 * digest, digestTime}} (an empty server / homeserver removes that channel), POST /v1/chat-notify/test {channel},
 * POST /v1/chat-notify/digest {channel}. The scheduler (tick) posts reminders that came due (the same moments as e-mail
 * reminders, src/integrations.js reminderTimes) and the digest once a day after its time.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { sealerFor, openFields, sealedText, SEALED_FILES } = require("./sealed-secrets"); // credentials sealed at rest
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");
const { digestOf, reminderTimes, openTask, originOf } = require("./integrations");

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TALK_TOKEN_RE = /^[a-z0-9]{4,64}$/i;
const ROOM_RE = /^[!#][^\s:]{1,200}:[^\s]{1,200}$/;
const { pad, ymd: localDay, stamp: localIso } = require("../vendor/engine.js"); // local "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM", as the app writes them
const DEFAULT = () => ({ talk: null, matrix: null, sent: {} });

/** HMAC-SHA256 hex of random + text with the shared secret (Talk's bot signature). */
const talkSign = (secret, random, text) => crypto.createHmac("sha256", secret).update(random + text).digest("hex");
/** Check an incoming Talk webhook's signature (constant time). */
function verifyTalk(secret, random, body, signature) {
  if (typeof random !== "string" || random.length < 32 || typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const want = Buffer.from(talkSign(secret, random, body), "hex"), got = Buffer.from(signature, "hex");
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

function digestLines(snapshot, now) {
  const d = digestOf(snapshot, now);
  const pn = t => (t.projectId && snapshot.projects && snapshot.projects[t.projectId] ? ` [${snapshot.projects[t.projectId].name}]` : "");
  const line = t => `- ${t.title}${pn(t)}${t.due ? ` (due ${t.due.replace("T", " ")})` : ""}`;
  const parts = [];
  if (d.overdue.length) parts.push(`Overdue (${d.overdue.length}):`, ...d.overdue.slice(0, 30).map(line));
  if (d.today.length) parts.push(`Today (${d.today.length}):`, ...d.today.slice(0, 30).map(line));
  return { n: d.overdue.length + d.today.length, overdue: d.overdue.length, today: d.today.length, text: parts.length ? "Trellis daily digest\n" + parts.join("\n") : "Trellis: nothing is overdue or due today." };
}

function createChatNotify({ store, service, config, clock = () => new Date(), fetchImpl, logger = null, audit = () => {} }) {
  const file = ns => path.join(store.nsDir(ns), "chat-notify.json");
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["chat-notify.json"]; // secrets sealed at rest (src/sealed-secrets.js)
  async function load(ns) { try { return openFields(Object.assign(DEFAULT(), safeJsonParse(await fsp.readFile(file(ns), "utf8"), { maxDepth: 8 })), ns, SEALED.paths, sealer, "chat-notify.json"); } catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); } }
  const update = (ns, fn) => store.withLock("chat:" + ns, async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), sealedText(c, ns, SEALED.paths, sealer)); return r === undefined ? c : r; });
  function view(c) {
    const t = c.talk, m = c.matrix;
    return {
      talk: t ? { server: t.server, conversation: t.conversation, hasSecret: !!t.secret, reminders: !!t.reminders, digest: !!t.digest, digestTime: t.digestTime || "08:00", lastDigest: t.lastDigest || null, lastError: t.lastError || null } : null,
      matrix: m ? { homeserver: m.homeserver, room: m.room, hasToken: !!m.accessToken, reminders: !!m.reminders, digest: !!m.digest, digestTime: m.digestTime || "08:00", lastDigest: m.lastDigest || null, lastError: m.lastError || null } : null,
    };
  }
  function httpsUrl(raw, what) {
    let u; try { u = new URL(String(raw || "").trim()); } catch { throw new HttpError(400, `${what} must be an https address`); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw new HttpError(400, `${what} must be a plain https address`);
    return u.origin + u.pathname.replace(/\/+$/, "");
  }
  const flag = (o, k, dst) => { if (k in o) dst[k] = !!o[k]; };
  function applyPatch(c, body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "send a JSON object");
    if (body.talk !== undefined) {
      const b = body.talk;
      if (b === null || (b && b.server === "")) { if (c.talk) audit("integration.disconnect", { provider: "talk" }); c.talk = null; }
      else if (typeof b === "object") {
        const t = Object.assign({ digestTime: "08:00" }, c.talk);
        if ("server" in b) t.server = httpsUrl(b.server, "talk.server");
        if ("conversation" in b) { if (!TALK_TOKEN_RE.test(String(b.conversation || ""))) throw new HttpError(400, "talk.conversation is the conversation's token (the letters after /call/ in its link)"); t.conversation = String(b.conversation); }
        if (typeof b.secret === "string" && b.secret) { if (b.secret.length < 40 || b.secret.length > 128 || /\s/.test(b.secret)) throw new HttpError(400, "talk.secret is the bot's shared secret: 40 to 128 characters"); t.secret = b.secret; }
        flag(b, "reminders", t); flag(b, "digest", t);
        if ("digestTime" in b) { if (!TIME_RE.test(String(b.digestTime))) throw new HttpError(400, "talk.digestTime must be HH:MM"); t.digestTime = b.digestTime; }
        if (!t.server || !t.conversation || !t.secret) throw new HttpError(400, "Nextcloud Talk needs server, conversation and secret");
        if (!c.talk) audit("integration.connect", { provider: "talk" });
        c.talk = t;
      }
    }
    if (body.matrix !== undefined) {
      const b = body.matrix;
      if (b === null || (b && b.homeserver === "")) { if (c.matrix) audit("integration.disconnect", { provider: "matrix" }); c.matrix = null; }
      else if (typeof b === "object") {
        const m = Object.assign({ digestTime: "08:00" }, c.matrix);
        if ("homeserver" in b) { const hs = httpsUrl(b.homeserver, "matrix.homeserver"); if (originOf(hs) !== originOf(m.homeserver)) m.accessToken = ""; m.homeserver = hs; } // the stored token goes to its own homeserver only
        if ("room" in b) { const r = String(b.room || "").trim(); if (!ROOM_RE.test(r)) throw new HttpError(400, "matrix.room is a room id (!abc:example.org) or alias (#room:example.org)"); if (r !== m.room) m.roomId = r[0] === "!" ? r : null; m.room = r; }
        if (typeof b.accessToken === "string" && b.accessToken) { if (b.accessToken.length > 2048 || /\s/.test(b.accessToken)) throw new HttpError(400, "matrix.accessToken is not a valid token"); m.accessToken = b.accessToken; }
        flag(b, "reminders", m); flag(b, "digest", m);
        if ("digestTime" in b) { if (!TIME_RE.test(String(b.digestTime))) throw new HttpError(400, "matrix.digestTime must be HH:MM"); m.digestTime = b.digestTime; }
        if (!m.homeserver || !m.room || !m.accessToken) throw new HttpError(400, "Matrix needs homeserver, room and accessToken");
        if (!c.matrix) audit("integration.connect", { provider: "matrix" });
        c.matrix = m;
      }
    }
    return c;
  }

  /* ---------- senders ---------- */
  async function sendTalk(t, text, ref) {
    const message = String(text).slice(0, 30000);
    const random = crypto.randomBytes(32).toString("hex");
    const url = `${t.server}/ocs/v2.php/apps/spreed/api/v1/bot/${encodeURIComponent(t.conversation)}/message`;
    const r = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "OCS-APIRequest": "true", "X-Nextcloud-Talk-Bot-Random": random, "X-Nextcloud-Talk-Bot-Signature": talkSign(t.secret, random, message) },
      body: JSON.stringify({ message, referenceId: crypto.createHash("sha256").update(String(ref || random)).digest("hex") }) });
    await r.text().catch(() => "");
    if (r.status < 200 || r.status >= 300) throw Object.assign(new Error(`Nextcloud Talk answered ${r.status}`), { code: r.status === 401 ? "bad_signature" : "talk_http", status: r.status });
    return { ok: true, status: r.status };
  }
  async function matrixRoomId(m) {
    if (m.roomId) return m.roomId;
    const r = await fetchImpl(`${m.homeserver}/_matrix/client/v3/directory/room/${encodeURIComponent(m.room)}`, { headers: { Accept: "application/json", Authorization: `Bearer ${m.accessToken}` } });
    const j = await r.json().catch(() => null);
    if (r.status !== 200 || !j || typeof j.room_id !== "string" || j.room_id[0] !== "!") throw Object.assign(new Error(`the room alias could not be resolved (${r.status})`), { code: "matrix_alias", status: r.status });
    return j.room_id.slice(0, 255);
  }
  async function sendMatrix(m, text) {
    const roomId = await matrixRoomId(m);
    const txn = `trellis.${Date.now()}.${crypto.randomBytes(8).toString("hex")}`;
    const r = await fetchImpl(`${m.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${encodeURIComponent(txn)}`, { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${m.accessToken}` }, body: JSON.stringify({ msgtype: "m.notice", body: String(text).slice(0, 30000) }) });
    const j = await r.json().catch(() => null);
    if (r.status !== 200) throw Object.assign(new Error(`the Matrix homeserver answered ${r.status}${j && j.errcode ? " " + String(j.errcode).slice(0, 40) : ""}`), { code: j && j.errcode === "M_UNKNOWN_TOKEN" ? "needs_reauth" : "matrix_http", status: r.status });
    return { ok: true, status: r.status, roomId, eventId: j && typeof j.event_id === "string" ? j.event_id.slice(0, 255) : null };
  }
  async function send(ns, c, channel, text, ref) {
    if (channel === "talk") { if (!c.talk) throw new HttpError(400, "set up Nextcloud Talk first"); return sendTalk(c.talk, text, ref); }
    if (channel === "matrix") {
      if (!c.matrix) throw new HttpError(400, "set up Matrix first");
      const r = await sendMatrix(c.matrix, text);
      if (!c.matrix.roomId) await update(ns, cc => { if (cc.matrix) cc.matrix.roomId = r.roomId; });
      return r;
    }
    throw new HttpError(400, "channel must be talk or matrix");
  }
  const failMsg = e => `${(e && e.code) || "error"}: ${String((e && e.message) || e).slice(0, 200)}`;
  async function sendDigest(ns, channel, { force = false } = {}) {
    const c = await load(ns); const now = clock();
    const { snapshot } = await service.getPlain(ns);
    const d = digestLines(snapshot, now);
    let sent = false;
    if (d.n || force) { await send(ns, c, channel, d.text, `digest:${localDay(now)}`); sent = true; }
    await update(ns, cc => { if (cc[channel]) cc[channel].lastDigest = localDay(now); });
    return { sent, overdue: d.overdue, today: d.today };
  }
  async function sendReminders(ns, c, now) {
    const chans = ["talk", "matrix"].filter(k => c[k] && c[k].reminders); if (!chans.length) return 0;
    const { snapshot } = await service.getPlain(ns);
    const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000));
    const due = [];
    for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of reminderTimes(t)) if (r.at <= nowS && r.at > floor) due.push({ t, r });
    let n = 0; const sent = {};
    for (const ch of chans) {
      const list = due.filter(x => !c.sent[ch + "|" + x.r.key]); if (!list.length) continue;
      const text = list.map(({ t, r }) => `${r.label} ${r.at.replace("T", " ")}: ${t.title}${t.due ? ` (due ${t.due.replace("T", " ")})` : ""}`).join("\n");
      try { await send(ns, c, ch, list.length === 1 ? `Reminder: ${text}` : `Trellis reminders\n${text}`, list.map(x => x.r.key).join(",")); list.forEach(x => { sent[ch + "|" + x.r.key] = now.getTime(); }); n += list.length; }
      catch (e) { await update(ns, cc => { if (cc[ch]) cc[ch].lastError = failMsg(e); }); }
    }
    if (Object.keys(sent).length) await update(ns, cc => { const cut = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.sent)) if (v < cut) delete cc.sent[k]; Object.assign(cc.sent, sent); for (const ch of chans) if (cc[ch]) cc[ch].lastError = null; });
    return n;
  }
  async function tickNs(ns, now) {
    const c = await load(ns); const out = { reminders: 0, digests: 0 };
    if (!c.talk && !c.matrix) return out;
    out.reminders = await sendReminders(ns, c, now);
    for (const ch of ["talk", "matrix"]) {
      const x = c[ch];
      if (!x || !x.digest || x.lastDigest === localDay(now) || `${pad(now.getHours())}:${pad(now.getMinutes())}` < (x.digestTime || "08:00")) continue;
      try { const r = await sendDigest(ns, ch); if (r.sent) out.digests++; } catch (e) { await update(ns, cc => { if (cc[ch]) { cc[ch].lastError = failMsg(e); cc[ch].lastDigest = localDay(now); } }); }
    }
    return out;
  }
  async function route(req, res, { seg, M, ns, readJson, send: out }) {
    if (seg.length === 1) {
      if (M === "GET") return out(res, 200, view(await load(ns)));
      if (M === "PATCH" || M === "PUT") { const body = await readJson(req, config.maxJsonBody); return out(res, 200, view(await update(ns, c => applyPatch(c, body)))); }
      throw new HttpError(405, "method not allowed");
    }
    if ((seg[1] === "test" || seg[1] === "digest") && M === "POST") {
      const body = await readJson(req, config.maxJsonBody) || {};
      const ch = body.channel === "matrix" ? "matrix" : body.channel === "talk" ? "talk" : null;
      if (!ch) throw new HttpError(400, "channel must be talk or matrix");
      try {
        if (seg[1] === "digest") return out(res, 200, await sendDigest(ns, ch, { force: true }));
        return out(res, 200, await send(ns, await load(ns), ch, "Trellis test message: chat notifications work.", "test:" + Date.now()));
      } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(424, `the chat server refused the message (${failMsg(e)})`); }
    }
    throw new HttpError(404, "not found");
  }
  return { route, tickNs, load, view, applyPatch, sendDigest, sendReminders };
}

module.exports = { createChatNotify, talkSign, verifyTalk, digestLines };
