"use strict";
/**
 * Microsoft Graph parts of the workspace connection (wave Q; src/int-ws.js holds the tokens and calls these with ctx).
 *
 *   - Outlook calendar two-way for tasks with due dates (Calendars.ReadWrite). Each open task with a due date gets one event
 *     (categories ["Trellis"], free/busy "free", no Outlook reminder; a date is an all-day event, a date and time a block of
 *     the task's estimate, 30 minutes by default) in the account's time zone (calendar.tz, else the server's). Changes go
 *     both ways: a run first reads /me/calendarView/delta (the stored deltaLink after the first run; a window of 30 days back
 *     and a year ahead) and moves a linked task's due date or title when its event changed in Outlook, then creates, updates
 *     or deletes events for the tasks that changed here (done, deleted or undated tasks lose their event). A hash of
 *     (title, due) per link keeps the two sides from echoing each other. An event deleted in Outlook unlinks its task (and
 *     it is not created again until its due date changes). Encrypted libraries cannot be read by the server: the run stops
 *     with an error saying so.
 *   - OneDrive / SharePoint file links (Files.Read.All): a sharing or browser URL is resolved with /shares/u!<base64url>/
 *     driveItem (or driveId + itemId with /drives/{d}/items/{i}); the task gets a link (name, webUrl). Nothing is copied.
 *   - Change notifications for Microsoft To Do (Tasks.ReadWrite): one subscription per To Do list (at most 10) on
 *     /me/todo/lists/{id}/tasks, clientState a fresh 256-bit secret each, expiry 2 days (Graph allows about 70 hours for
 *     todoTask), renewed by PATCH once less than a day is left (recreated when Graph forgets it). Graph's validation POST
 *     (?validationToken=…) is answered only while this account is creating or renewing a subscription. Notifications are
 *     accepted only for a known subscription id with its clientState (constant-time compare); lifecycle events
 *     (reauthorizationRequired, subscriptionRemoved, missed) renew, recreate or pull. Planner has no Graph change
 *     notifications: its task source keeps polling.
 */
const crypto = require("node:crypto");
const { HttpError, reasonFor } = require("./http-util");
const { safeEqual } = require("./security");
const T = require("./trellis");

const SUB_TTL_MS = 2 * 864e5, SUB_RENEW_MS = 864e5, MAX_LISTS = 10, MAX_WRITES = 200;
const DRIVE_ID_RE = /^[A-Za-z0-9!_.-]{1,200}$/;
const MS_FILE_HOSTS = ["sharepoint.com", "1drv.ms", "onedrive.live.com", "sharepoint.us", "sharepoint.de"];
const { pad } = require("../vendor/engine.js");
const { openTask } = require("./integrations");
const hashOf = (title, due) => crypto.createHash("sha256").update(JSON.stringify([title, due])).digest("base64url").slice(0, 22);
/** "YYYY-MM-DDTHH:MM" plus minutes (naive wall-clock arithmetic, like the app's dates). */
function addMinutes(local, min) {
  const d = new Date(Date.UTC(+local.slice(0, 4), +local.slice(5, 7) - 1, +local.slice(8, 10), +local.slice(11, 13) || 0, +local.slice(14, 16) || 0) + min * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
const serverTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };

function createM365(ctx) {
  const { call, load, update, service, config, clock } = ctx;
  const G = p => ctx.api("microsoft") + p;
  const graph = (ns, method, url, opts) => call(ns, "microsoft", method, url, opts);
  const validatingUntil = new Map(); // ns → time until which a validation handshake is expected

  /* ---------- Outlook calendar ---------- */
  /** The event Graph should hold for a task. */
  function eventFor(t, tz, nsKey) {
    const subject = String(t.title || "(untitled)").slice(0, 255);
    const allDay = t.due.length <= 10;
    const start = allDay ? `${t.due.slice(0, 10)}T00:00` : t.due.slice(0, 16);
    const mins = allDay ? 1440 : Math.min(480, Math.max(15, Math.round(Number(t.estimate) || 30)));
    const link = config.publicUrl ? `\n\nOpen in Trellis: ${config.publicUrl}/#task=${encodeURIComponent(t.id)}` : "";
    return {
      subject, isAllDay: allDay, showAs: "free", isReminderOn: false, categories: ["Trellis"],
      start: { dateTime: start + ":00", timeZone: tz }, end: { dateTime: addMinutes(start, mins) + ":00", timeZone: tz },
      body: { contentType: "text", content: String(t.notes || "").slice(0, 4000) + link },
      transactionId: "trellis-" + crypto.createHash("sha256").update(nsKey + "|" + t.id).digest("hex").slice(0, 32),
    };
  }
  /** A task due value from a Graph event (read with Prefer: outlook.timezone, so dateTime is in our zone). */
  const dueOf = ev => {
    const s = ev && ev.start && typeof ev.start.dateTime === "string" ? ev.start.dateTime : "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return null;
    return ev.isAllDay ? s.slice(0, 10) : s.slice(0, 16);
  };
  /* One calendar run is {ns, tz, headers, snapshot, map (task → {eventId, h}), detached, out (the counts), writes}; the
     steps below share it. map and detached are copies: they are saved at the end of a run without a failure. */
  const shortTitle = t => String(t.title).slice(0, 255);
  async function readLibrary(ns) {
    try { return (await service.getPlain(ns)).snapshot; }
    catch (e) { if (e && e.status === 409) throw new HttpError(409, "this library is end-to-end encrypted, so the server can't read its tasks for the calendar"); throw e; }
  }
  /** What changed in Outlook since the stored delta link (without one: a window around today) → {events, deltaLink}. */
  async function readEvents(run, storedLink) {
    const now = clock();
    const from = new Date(now.getTime() - 30 * 864e5).toISOString(), to = new Date(now.getTime() + 365 * 864e5).toISOString();
    const first = G(`/me/calendarView/delta?startDateTime=${encodeURIComponent(from)}&endDateTime=${encodeURIComponent(to)}`);
    let url = storedLink || first, deltaLink = "", events = [], restarted = false;
    for (let page = 0; page < 100 && url; page++) {
      const r = await graph(run.ns, "GET", url, { headers: run.headers });
      if (r.status === 410 && !restarted) { restarted = true; url = first; events = []; continue; } // the delta token expired: start over
      if (r.status !== 200) throw new HttpError(502, `Outlook answered ${r.status} to the calendar read`);
      events = events.concat(Array.isArray(r.json.value) ? r.json.value : []);
      url = typeof r.json["@odata.nextLink"] === "string" ? r.json["@odata.nextLink"] : "";
      if (typeof r.json["@odata.deltaLink"] === "string") deltaLink = r.json["@odata.deltaLink"];
    }
    return { events, deltaLink };
  }
  /** The change an Outlook event makes to its task → {tid, due, title, h}, or null when it says what the task says. */
  function patchFrom(run, tid, ev) {
    const due = dueOf(ev), title = typeof ev.subject === "string" && ev.subject.trim() ? ev.subject.slice(0, 500) : null;
    const t = run.snapshot.tasks[tid];
    if (!due || !openTask(t)) return null;
    const h = hashOf(title || shortTitle(t), due);
    return h === run.map[tid].h ? null : { tid, due, title, h };
  }
  /** The changes the events make to linked tasks; a deleted event unlinks its task. */
  function patchesFrom(run, events) {
    const byEvent = new Map(Object.entries(run.map).map(([tid, m]) => [m.eventId, tid]));
    const patches = [];
    for (const ev of events) {
      const tid = ev && byEvent.get(ev.id); if (!tid) continue;
      if (ev["@removed"]) { const t = run.snapshot.tasks[tid]; delete run.map[tid]; run.detached[tid] = (t && t.due) || true; run.out.unlinked++; continue; }
      const p = patchFrom(run, tid, ev);
      if (p) patches.push(p);
    }
    return patches;
  }
  /** Write the patches to the tasks that are still open → how many. */
  function patchTasks(s, patches, now) {
    let k = 0;
    for (const p of patches) {
      const t = s.tasks[p.tid]; if (!openTask(t)) continue;
      const f = { due: p.due }; if (p.title && p.title !== shortTitle(t)) f.title = p.title;
      T.patchTask(s, p.tid, f, now); k++;
    }
    return k;
  }
  async function applyPatches(run, patches) {
    if (!patches.length) return;
    const r = await service.mutate(run.ns, (s, now) => patchTasks(s, patches, now));
    run.out.updatedTasks = typeof r === "number" ? r : patches.length;
    for (const p of patches) run.map[p.tid] = Object.assign({}, run.map[p.tid], { h: p.h });
    run.snapshot = (await service.getPlain(run.ns)).snapshot;
  }
  /** One counted write of an event: eventId null makes a new one. */
  function writeEvent(run, method, eventId, body) {
    run.writes++;
    return graph(run.ns, method, G(eventId === null ? "/me/events" : `/me/events/${encodeURIComponent(eventId)}`), body ? { body } : undefined);
  }
  /** Delete the events of linked tasks that are no longer in want (done, deleted or without a due date). */
  async function deleteEvents(run, want) {
    for (const [tid, m] of Object.entries(run.map)) {
      if (want.has(tid) || run.writes >= MAX_WRITES) continue;
      const r = await writeEvent(run, "DELETE", m.eventId);
      if (r.status === 204 || r.status === 404 || r.status === 200) { delete run.map[tid]; run.out.deleted++; }
    }
  }
  /** Change the event of a linked task, or make one; an event that is gone in Outlook is made again. */
  async function pushTask(run, t) {
    const h = hashOf(String(t.title || "(untitled)").slice(0, 255), t.due.length <= 10 ? t.due.slice(0, 10) : t.due.slice(0, 16));
    const m = run.map[t.id];
    if (m && m.h === h) return;
    const ev = eventFor(t, run.tz, run.ns);
    if (m) {
      const r = await writeEvent(run, "PATCH", m.eventId, ev);
      if (r.status === 200) { run.map[t.id] = { eventId: m.eventId, h }; run.out.updated++; return; }
      if (r.status !== 404) return;
    }
    const r = await writeEvent(run, "POST", null, ev);
    if ((r.status === 201 || r.status === 200) && typeof r.json.id === "string") { run.map[t.id] = { eventId: r.json.id, h }; run.out.created++; }
  }
  /** Write the tasks that changed here to Outlook, at most MAX_WRITES of them. */
  async function pushTasks(run) {
    const want = new Map();
    for (const t of Object.values(run.snapshot.tasks || {})) if (openTask(t) && typeof t.due === "string" && t.due.length >= 10) want.set(t.id, t);
    await deleteEvents(run, want);
    for (const [tid, d] of Object.entries(run.detached)) { const t = want.get(tid); if (!t || (d !== true && d !== t.due)) delete run.detached[tid]; } // a new due date links again
    for (const t of want.values()) {
      if (run.writes >= MAX_WRITES) break;
      if (!run.detached[t.id]) await pushTask(run, t);
    }
  }
  const nowIso = () => new Date(clock().getTime()).toISOString();
  /** One run of the Outlook calendar sync: read Outlook, write the tasks, write Outlook, save the links → the counts and
   *  the error, if any. */
  async function calendarSync(ns) {
    const ms = (await load(ns)).microsoft;
    if (!ms) throw new HttpError(409, "connect Microsoft 365 first");
    if (!ms.calendar.on) throw new HttpError(409, "turn on the Outlook calendar first");
    const tz = ms.calendar.tz || serverTz();
    const out = { pulled: 0, updatedTasks: 0, unlinked: 0, created: 0, updated: 0, deleted: 0, error: null };
    try {
      const run = { ns, tz, headers: { Prefer: `outlook.timezone="${tz}", odata.maxpagesize=100` }, snapshot: await readLibrary(ns), map: Object.assign({}, ms.calendar.map), detached: Object.assign({}, ms.calendar.detached), out, writes: 0 };
      const { events, deltaLink } = await readEvents(run, ms.calendar.deltaLink);
      out.pulled = events.length;
      await applyPatches(run, patchesFrom(run, events));
      await pushTasks(run);
      const { map, detached } = run;
      await update(ns, cc => { if (!cc.microsoft) return; Object.assign(cc.microsoft.calendar, { map, detached, deltaLink: deltaLink || cc.microsoft.calendar.deltaLink, lastSync: nowIso(), lastError: null }); });
    } catch (e) {
      out.error = reasonFor(e);
      if (ctx.logger && out.error !== e.message) ctx.logger.error("Outlook calendar sync failed", { err: String(e && e.message).slice(0, 300) }); // the operator sees what the reply leaves out
      await update(ns, cc => { if (cc.microsoft) Object.assign(cc.microsoft.calendar, { lastSync: nowIso(), lastError: out.error }); });
      if (e.status === 409) throw e;
    }
    return out;
  }

  /* ---------- OneDrive / SharePoint links ---------- */
  async function link(ns, body) {
    const c = await load(ns);
    if (!c.microsoft) throw new HttpError(409, "connect Microsoft 365 first");
    if (!(c.microsoft.features || []).includes("files")) throw new HttpError(409, "connect Microsoft 365 again with the files permission");
    const sel = "?$select=id,name,webUrl,size,file,folder,lastModifiedDateTime,parentReference";
    let url;
    if (body.driveId || body.itemId) {
      if (!DRIVE_ID_RE.test(String(body.driveId || "")) || !DRIVE_ID_RE.test(String(body.itemId || ""))) throw new HttpError(400, "driveId and itemId must be OneDrive ids");
      url = G(`/drives/${encodeURIComponent(body.driveId)}/items/${encodeURIComponent(body.itemId)}${sel}`);
    } else {
      let u; try { u = new URL(String(body.url || "").trim()); } catch { throw new HttpError(400, "send the file's OneDrive or SharePoint address as url"); }
      const host = u.hostname.toLowerCase();
      if (u.protocol !== "https:" || !MS_FILE_HOSTS.some(h => host === h || host.endsWith("." + h))) throw new HttpError(400, "that is not a OneDrive or SharePoint address");
      const enc = "u!" + Buffer.from(u.toString()).toString("base64url");
      url = G(`/shares/${enc}/driveItem${sel}`);
    }
    const r = await graph(ns, "GET", url);
    if (r.status === 404 || r.status === 403) throw new HttpError(404, "Microsoft 365 didn't find that file, or this account can't open it");
    if (r.status !== 200) throw new HttpError(502, `Microsoft 365 answered ${r.status}`);
    const j = r.json;
    const file = { provider: "microsoft", name: String(j.name || "File").slice(0, 300), url: String(j.webUrl || ""), size: Number(j.size) || null, mime: j.file && j.file.mimeType ? String(j.file.mimeType).slice(0, 120) : null, folder: !!j.folder, itemId: String(j.id || "").slice(0, 200), driveId: j.parentReference && j.parentReference.driveId ? String(j.parentReference.driveId).slice(0, 200) : null, modifiedAt: j.lastModifiedDateTime || null };
    if (!/^https:\/\//.test(file.url)) throw new HttpError(502, "Microsoft 365 gave no web address for that file");
    return attach(ns, body.taskId, file, "onedrive");
  }
  /** Add a file link to a task (when taskId) → {file, task?}. Shared with the Google side. */
  async function attach(ns, taskId, file, source) {
    if (!taskId) return { file };
    if (typeof taskId !== "string" || taskId.length > 100) throw new HttpError(400, "taskId must be a task id");
    const r = await service.mutate(ns, (s, n) => {
      const t = T.getTask(s, taskId);
      const links = (Array.isArray(t.links) ? t.links : []).filter(l => !(l && l.url === file.url));
      if (links.length >= 100) throw new HttpError(400, "that task has too many links");
      return T.patchTask(s, taskId, { links: links.concat([{ title: file.name, url: file.url, source }]) }, n);
    });
    return { file, task: { id: r.task.id, links: r.task.links } };
  }

  /* ---------- To Do change notifications ---------- */
  const needsRenewal = (ms, at) => { const subs = ms.subs || []; return !subs.length || subs.some(s => Date.parse(s.expiresAt) - at < SUB_RENEW_MS); };
  async function ensureSubs(ns) {
    const c = await load(ns); const ms = c.microsoft;
    if (!ms) throw new HttpError(409, "connect Microsoft 365 first");
    if (!(ms.features || []).includes("todo")) throw new HttpError(409, "connect Microsoft 365 again with the To Do permission");
    const hook = await ctx.hookUrl(ns, "graph");
    const lr = await graph(ns, "GET", G("/me/todo/lists?$top=50"));
    if (lr.status !== 200) throw new HttpError(502, `Microsoft To Do answered ${lr.status}`);
    const lists = (Array.isArray(lr.json.value) ? lr.json.value : []).filter(l => l && typeof l.id === "string").slice(0, MAX_LISTS);
    const want = lists.map(l => `/me/todo/lists/${l.id}/tasks`);
    const at = clock().getTime(); const exp = new Date(at + SUB_TTL_MS).toISOString();
    const subs = []; const out = { created: 0, renewed: 0, removed: 0, kept: 0 };
    for (const s of ms.subs || []) if (!want.includes(s.resource)) { await graph(ns, "DELETE", G(`/subscriptions/${encodeURIComponent(s.id)}`)).catch(() => null); out.removed++; }
    validatingUntil.set(ns, at + 60000);
    try {
      for (const resource of want) {
        const old = (ms.subs || []).find(s => s.resource === resource);
        if (old && Date.parse(old.expiresAt) - at >= SUB_RENEW_MS) { subs.push(old); out.kept++; continue; }
        if (old) {
          const r = await graph(ns, "PATCH", G(`/subscriptions/${encodeURIComponent(old.id)}`), { body: { expirationDateTime: exp } });
          if (r.status === 200) { subs.push(Object.assign({}, old, { expiresAt: r.json.expirationDateTime || exp })); out.renewed++; continue; }
        }
        const clientState = crypto.randomBytes(32).toString("base64url");
        const r = await graph(ns, "POST", G("/subscriptions"), { body: { changeType: "created,updated,deleted", notificationUrl: hook, lifecycleNotificationUrl: hook, resource, expirationDateTime: exp, clientState } });
        if ((r.status === 201 || r.status === 200) && typeof r.json.id === "string") { subs.push({ id: r.json.id, resource, clientState, expiresAt: r.json.expirationDateTime || exp }); out.created++; }
        else throw new HttpError(502, `Graph refused the subscription (${r.status}${r.json.error && r.json.error.code ? ": " + String(r.json.error.code).slice(0, 60) : ""})`);
      }
    } finally {
      validatingUntil.delete(ns);
      await update(ns, cc => { if (cc.microsoft) cc.microsoft.subs = subs.concat((cc.microsoft.subs || []).filter(s => want.includes(s.resource) && !subs.some(x => x.resource === s.resource))); });
    }
    return out;
  }
  const validating = ns => (validatingUntil.get(ns) || 0) > clock().getTime();
  /** A Graph notification POST for ns → the number of notifications accepted (0: refuse the request). */
  async function onNotify(ns, body, { pull }) {
    const list = body && Array.isArray(body.value) ? body.value.slice(0, 100) : [];
    const ms = (await load(ns)).microsoft; if (!ms) return 0;
    let ok = 0, renew = false, removed = [];
    for (const n of list) {
      if (!n || typeof n !== "object") continue;
      const sub = (ms.subs || []).find(s => s.id === n.subscriptionId);
      if (!sub || typeof n.clientState !== "string" || !safeEqual(n.clientState, sub.clientState)) continue;
      ok++;
      if (n.lifecycleEvent === "reauthorizationRequired") renew = true;
      else if (n.lifecycleEvent === "subscriptionRemoved") removed.push(sub.id);
      else pull();
    }
    if (ok) await update(ns, cc => { if (!cc.microsoft) return; cc.microsoft.lastPush = new Date(clock().getTime()).toISOString(); if (renew) for (const s of cc.microsoft.subs) s.expiresAt = new Date(0).toISOString(); if (removed.length) cc.microsoft.subs = cc.microsoft.subs.filter(s => !removed.includes(s.id)); });
    if (renew || removed.length) setTimeout(() => { ensureSubs(ns).catch(() => {}); }, 10).unref();
    return ok;
  }
  async function stopAll(ns, ms) {
    for (const s of ms.subs || []) await graph(ns, "DELETE", G(`/subscriptions/${encodeURIComponent(s.id)}`)).catch(() => null);
    if (ms.calendar && ms.calendar.map) for (const m of Object.values(ms.calendar.map).slice(0, MAX_WRITES)) await graph(ns, "DELETE", G(`/me/events/${encodeURIComponent(m.eventId)}`)).catch(() => null);
  }

  return { calendarSync, link, attach, ensureSubs, onNotify, validating, needsRenewal, stopAll, eventFor, dueOf };
}

module.exports = { createM365, addMinutes };
