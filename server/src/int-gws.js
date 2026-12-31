"use strict";
/**
 * Google Workspace parts of the workspace connection (wave Q; src/int-ws.js holds the tokens and calls these with ctx).
 *
 *   - Drive file links without the Picker (drive.file): a Drive / Docs URL or a file id; files.get reads the name and web
 *     address when Google shares them with this app. drive.file only covers files the app created or was given, so for
 *     other files Google answers 404: the link is then kept as given ("Google Drive file", meta: false) and the person can
 *     rename it. Nothing is copied.
 *   - Gmail to tasks (gmail.metadata by default, the smallest scope that reads a subject; gmail.readonly with
 *     TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE=readonly; both are Google "restricted" scopes: see the CASA note in the doc): every five
 *     minutes, or on demand, the 25 newest messages with the chosen label (STARRED by default) become Inbox tasks, one per
 *     thread (subject, sender, date, a link back to Gmail). Nothing in Gmail is changed.
 *   - Push channels: Calendar (calendar.events.readonly, the chosen calendar) and Drive (the files linked to tasks, at most
 *     20). Each channel has a random id and a 256-bit token; a push must name a known channel, carry its token (constant-time
 *     compare) and resource id, and a message number above the last one seen (replays are ignored). Calendar pushes tell
 *     open apps to run their own Google Calendar sync now (an "integration" event on /v1/events); Drive pushes refresh the
 *     linked file's name on its tasks. Channels cannot be extended, so one is replaced (and the old one stopped) before it
 *     ends: Calendar channels last 7 days, Drive file channels 1 day.
 */
const crypto = require("node:crypto");
const { HttpError, reasonFor } = require("./http-util");
const { safeEqual } = require("./security");
const T = require("./trellis");

const FILE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const LABEL_RE = /^[A-Za-z0-9_-]{1,100}$/;
const TTL = { calendar: 7 * 864e5, drive: 864e5 };
const RENEW = { calendar: 864e5, drive: 6 * 3600e3 };
const MAX_SEEN = 2000, MAX_DRIVE_WATCH = 20;

/** The Drive file id in a Drive / Docs address, or null. */
function fileIdFrom(raw) {
  let u; try { u = new URL(String(raw || "").trim()); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(host)) return null;
  const q = u.searchParams.get("id");
  if (q && FILE_ID_RE.test(q)) return q;
  const parts = u.pathname.split("/");
  for (const key of ["d", "folders"]) { const i = parts.indexOf(key); if (i >= 0 && FILE_ID_RE.test(parts[i + 1] || "")) return parts[i + 1]; }
  return null;
}

function createGws(ctx) {
  const { call, load, update, service, clock } = ctx;
  const A = p => ctx.api("google") + p;
  const gapi = (ns, method, url, opts) => call(ns, "google", method, url, opts);
  const need = (g, f, what) => { if (!g) throw new HttpError(409, "connect Google first"); if (!(g.features || []).includes(f)) throw new HttpError(409, `connect Google again with the ${what} permission`); };

  /* ---------- Drive links ---------- */
  async function link(ns, body) {
    const g = (await load(ns)).google; need(g, "drive", "Drive");
    const id = body.fileId ? String(body.fileId) : fileIdFrom(body.url);
    if (!id || !FILE_ID_RE.test(id)) throw new HttpError(400, "send a Google Drive or Docs address as url, or a fileId");
    const r = await gapi(ns, "GET", A(`/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,webViewLink,modifiedTime,size&supportsAllDrives=true`));
    let file;
    if (r.status === 200 && typeof r.json.webViewLink === "string" && r.json.webViewLink.startsWith("https://")) file = { provider: "google", fileId: id, name: String(r.json.name || "Google Drive file").slice(0, 300), url: r.json.webViewLink, mime: r.json.mimeType ? String(r.json.mimeType).slice(0, 120) : null, size: Number(r.json.size) || null, modifiedAt: r.json.modifiedTime || null, meta: true };
    else if (r.status === 404 || r.status === 403) file = { provider: "google", fileId: id, name: "Google Drive file", url: body.url && fileIdFrom(body.url) === id ? new URL(String(body.url).trim()).toString() : `https://drive.google.com/open?id=${id}`, meta: false };
    else throw new HttpError(502, `Google Drive answered ${r.status}`);
    const out = await ctx.attach(ns, body.taskId, file, "gdrive");
    if (body.taskId) await update(ns, c => { if (!c.google) return; const l = (c.google.driveLinks || []).filter(x => !(x.fileId === id && x.taskId === body.taskId)); l.unshift({ fileId: id, taskId: body.taskId }); c.google.driveLinks = l.slice(0, 200); });
    return out;
  }

  /* ---------- Gmail ---------- */
  async function labels(ns) {
    const g = (await load(ns)).google; need(g, "gmail", "Gmail");
    const r = await gapi(ns, "GET", A("/gmail/v1/users/me/labels"));
    if (r.status !== 200) throw new HttpError(502, `Gmail answered ${r.status}`);
    return { labels: (Array.isArray(r.json.labels) ? r.json.labels : []).filter(l => l && LABEL_RE.test(String(l.id))).map(l => ({ id: l.id, name: String(l.name || l.id).slice(0, 200), type: l.type === "system" ? "system" : "user" })) };
  }
  async function gmailPoll(ns) {
    const g = (await load(ns)).google; need(g, "gmail", "Gmail");
    const label = LABEL_RE.test(g.gmail.label || "") ? g.gmail.label : "STARRED";
    const out = { found: 0, imported: 0, error: null };
    try {
      const r = await gapi(ns, "GET", A(`/gmail/v1/users/me/messages?labelIds=${encodeURIComponent(label)}&maxResults=25`));
      if (r.status !== 200) throw new HttpError(502, `Gmail answered ${r.status}`);
      const seen = new Set(g.gmail.seen || []);
      const fresh = (Array.isArray(r.json.messages) ? r.json.messages : []).filter(m => m && typeof m.id === "string" && LABEL_RE.test(m.id));
      out.found = fresh.length;
      const items = [];
      for (const m of fresh) {
        const thread = typeof m.threadId === "string" && LABEL_RE.test(m.threadId) ? m.threadId : m.id;
        if (seen.has(thread) || items.some(x => x.thread === thread)) continue;
        const d = await gapi(ns, "GET", A(`/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`));
        if (d.status !== 200) continue;
        const hs = (d.json.payload && Array.isArray(d.json.payload.headers) ? d.json.payload.headers : []);
        const h = n => { const x = hs.find(y => y && String(y.name).toLowerCase() === n); return x ? String(x.value || "").replace(/[\r\n]+/g, " ").slice(0, 300) : ""; };
        const notes = [h("from") && `From: ${h("from")}`, h("date") && `Date: ${h("date")}`, typeof d.json.snippet === "string" && d.json.snippet ? "\n" + d.json.snippet.slice(0, 500) : ""].filter(Boolean).join("\n");
        items.push({ thread, title: h("subject") || "(no subject)", notes, url: `https://mail.google.com/mail/u/0/#all/${thread}` });
      }
      if (items.length) {
        await service.mutate(ns, (s, n) => { for (const it of items) T.createTask(s, { title: it.title, notes: it.notes, status: "inbox", links: [{ title: "Open in Gmail", url: it.url, source: "gmail" }] }, n, { by: "gmail" }); });
        out.imported = items.length;
      }
      await update(ns, c => { if (!c.google) return; const s = (c.google.gmail.seen || []).concat(items.map(i => i.thread)); c.google.gmail.seen = s.slice(-MAX_SEEN); c.google.gmail.lastPoll = new Date(clock().getTime()).toISOString(); c.google.gmail.lastError = null; });
    } catch (e) {
      out.error = reasonFor(e);
      if (ctx.logger && out.error !== e.message) ctx.logger.error("Gmail import failed", { err: String(e && e.message).slice(0, 300) }); // the operator sees what the reply leaves out
      await update(ns, c => { if (c.google) { c.google.gmail.lastPoll = new Date(clock().getTime()).toISOString(); c.google.gmail.lastError = out.error; } });
      if (e.status === 409) throw e;
    }
    return out;
  }

  /* ---------- push channels ---------- */
  function wanted(g) {
    const out = [];
    if ((g.features || []).includes("calendar") && g.calendarWatch && g.calendarWatch.on) out.push({ kind: "calendar", target: g.calendarWatch.calendarId || "primary" });
    if ((g.features || []).includes("drive")) for (const id of [...new Set((g.driveLinks || []).map(l => l.fileId))].slice(0, MAX_DRIVE_WATCH)) out.push({ kind: "drive", target: id });
    return out;
  }
  const needsRenewal = (g, at) => { const w = wanted(g), ch = g.channels || []; return w.some(x => { const c = ch.find(y => y.kind === x.kind && y.target === x.target); return !c || Date.parse(c.expiresAt) - at < RENEW[x.kind]; }) || ch.some(c => !w.some(x => x.kind === c.kind && x.target === c.target)); };
  const stopUrl = kind => A(kind === "calendar" ? "/calendar/v3/channels/stop" : "/drive/v3/channels/stop");
  async function stop(ns, c) { await gapi(ns, "POST", stopUrl(c.kind), { body: { id: c.id, resourceId: c.resourceId } }).catch(() => null); }
  async function ensureChannels(ns) {
    const g = (await load(ns)).google; if (!g) throw new HttpError(409, "connect Google first");
    const w = wanted(g); const at = clock().getTime(); const out = { created: 0, kept: 0, stopped: 0 };
    const hook = w.length ? await ctx.hookUrl(ns, "google") : null;
    const keep = [];
    for (const x of w) {
      const old = (g.channels || []).find(c => c.kind === x.kind && c.target === x.target);
      if (old && Date.parse(old.expiresAt) - at >= RENEW[x.kind]) { keep.push(old); out.kept++; continue; }
      const id = crypto.randomUUID(), token = crypto.randomBytes(32).toString("base64url"), expiration = at + TTL[x.kind];
      const url = x.kind === "calendar" ? A(`/calendar/v3/calendars/${encodeURIComponent(x.target)}/events/watch`) : A(`/drive/v3/files/${encodeURIComponent(x.target)}/watch?supportsAllDrives=true`);
      const r = await gapi(ns, "POST", url, { body: { id, type: "web_hook", address: hook, token, expiration: String(expiration) } });
      if (r.status !== 200 || typeof r.json.resourceId !== "string") { if (old) keep.push(old); continue; }
      keep.push({ id, kind: x.kind, target: x.target, resourceId: r.json.resourceId.slice(0, 200), token, expiresAt: new Date(Number(r.json.expiration) || expiration).toISOString(), lastMsg: 0 });
      out.created++;
      if (old) { await stop(ns, old); out.stopped++; }
    }
    for (const c of g.channels || []) if (!w.some(x => x.kind === c.kind && x.target === c.target)) { await stop(ns, c); out.stopped++; }
    await update(ns, c => { if (c.google) c.google.channels = keep; });
    return out;
  }
  /** A push from Google for ns (headers only) → true when it was for a live channel of ours. */
  async function onPush(ns, h) {
    const g = (await load(ns)).google; if (!g) return false;
    const id = String(h["x-goog-channel-id"] || ""), tok = String(h["x-goog-channel-token"] || ""), rid = String(h["x-goog-resource-id"] || ""), state = String(h["x-goog-resource-state"] || "");
    const num = Number(h["x-goog-message-number"]);
    const ch = (g.channels || []).find(c => c.id === id);
    if (!ch || !tok || !safeEqual(tok, ch.token) || rid !== ch.resourceId) return false;
    if (Date.parse(ch.expiresAt) < clock().getTime()) return false;
    if (!Number.isSafeInteger(num) || num <= ch.lastMsg) return true; // a replay or a duplicate: acknowledged, nothing done
    await update(ns, c => { const x = c.google && c.google.channels.find(y => y.id === id); if (x) x.lastMsg = Math.max(x.lastMsg, num); if (c.google && state !== "sync") c.google.lastPush = new Date(clock().getTime()).toISOString(); });
    if (state === "sync") return true; // the handshake after a channel is made
    if (ch.kind === "calendar") ctx.changed(ns, { provider: "google-calendar", calendarId: ch.target, state });
    else await driveChanged(ns, g, ch.target).catch(() => null);
    return true;
  }
  /** A linked Drive file changed: refresh its name on the tasks that link it. */
  async function driveChanged(ns, g, fileId) {
    ctx.changed(ns, { provider: "google-drive", fileId });
    const r = await gapi(ns, "GET", A(`/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,webViewLink&supportsAllDrives=true`));
    if (r.status !== 200 || typeof r.json.name !== "string") return;
    const name = r.json.name.slice(0, 300);
    const tasks = (g.driveLinks || []).filter(l => l.fileId === fileId).map(l => l.taskId);
    await service.mutate(ns, (s, n) => {
      for (const tid of tasks) {
        const t = s.tasks && s.tasks[tid]; if (!t || t.deletedAt || !Array.isArray(t.links)) continue;
        let hit = false; const links = t.links.map(l => (l && l.source === "gdrive" && typeof l.url === "string" && l.url.includes(fileId) && l.title !== name ? (hit = true, Object.assign({}, l, { title: name })) : l));
        if (hit) T.patchTask(s, tid, { links }, n);
      }
    });
  }
  async function stopAll(ns, g) { for (const c of g.channels || []) await stop(ns, c); }

  return { link, labels, gmailPoll, ensureChannels, onPush, needsRenewal, stopAll };
}

module.exports = { createGws, fileIdFrom };
