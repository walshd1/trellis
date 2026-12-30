"use strict";
/**
 * Two-way sync of Trellis tasks and dated tasks with a remote CalDAV account (wave Q: Nextcloud, OX App Suite, any CalDAV
 * server). Used by src/int-nextcloud.js; the network side is src/int-dav.js, the VTODO mapping is src/caldav.js.
 *
 * Tasks (a calendar in mode "tasks"): one remote task list ↔ one Trellis project (made with the list's name when none is
 * chosen). Pull: RFC 6578 sync-collection from the stored sync token (an unknown token or a server without it → a full
 * listing compared by ETag), changed items fetched with calendar-multiget. Push: tasks in the project that changed since the
 * last sync (t.updatedAt > ext.ncdav.syncedAt) are written with If-Match on the stored ETag; new ones with If-None-Match: *.
 * When both sides changed, the newer change wins (the remote LAST-MODIFIED against the task's updatedAt); a 412 on push is a
 * remote change made meanwhile and is settled the same way. A task deleted in Trellis is deleted remotely; a remote deletion
 * deletes the task unless it changed here since (then it is written again). The mapping is on the task: ext.ncdav =
 * {acct, cal, href, etag, syncedAt}; the remote UID and unknown properties go in ext.caldav (as the CalDAV endpoint keeps them).
 *
 * Events (one calendar in mode "events"): the app's two-way calendar sync engine (js/integrations/sources.js Sources.cal.run,
 * vendored) over a VEVENT adapter, so dated tasks of the chosen projects appear as events and edits flow both ways exactly as
 * with Google or Outlook. Its per-task mapping is kept in ext.nccal (not gxCal, so it can run beside Google / Outlook sync).
 * Repeating events are left alone (not imported, never changed).
 */
const crypto = require("node:crypto");
const I = require("./ical");
const T = require("./trellis");
const { dropTrailingSlash } = require("./http-util");
const { taskToIcs, icsToFields } = require("./caldav");

const DONE_PUSH_WINDOW_MS = 30 * 864e5; // done tasks older than this are not written to a newly linked list
const isDone = t => t.status === "done" || t.status === "archived";

/** Remote task fields → a patch for Trellis (the same mapping as PUT on the CalDAV endpoint). */
function fieldsToProps(f, projectId) {
  return { title: f.title, notes: f.notes, location: f.location, start: f.start, due: f.due, cancelled: f.cancelled, percent: f.percent, priority: f.priority, tags: f.tags, contexts: f.contexts, recurrence: f.recurrence, reminders: f.reminders, projectId };
}
function applyRemote(s, t, f, projectId, now) {
  const props = fieldsToProps(f, projectId);
  const wasDone = isDone(t);
  const patch = Object.assign({}, props);
  if (f._completed && !wasDone) patch.status = "done"; else if (!f._completed && wasDone) patch.status = "next";
  const out = T.patchTask(s, t.id, patch, now);
  const task = out.task || t;
  const prev = (task.ext && task.ext.caldav) || {};
  task.ext = Object.assign({}, task.ext, { caldav: Object.assign({}, prev, { extra: f._extra }, f._uid ? { uid: f._uid } : {}) });
  task.activity = (task.activity || []).concat([{ at: now.getTime(), field: "edited", from: null, to: null, by: "caldav-sync" }]).slice(-200);
  return task;
}
function createFromRemote(s, f, projectId, now) {
  const task = T.createTask(s, Object.assign(fieldsToProps(f, projectId), { status: "next" }), now, { explicitStatus: true, by: "caldav-sync" });
  task.ext = Object.assign({}, task.ext, { caldav: { uid: f._uid || `${task.id}@trellis`, extra: f._extra } });
  if (f._completed) { T.completeTask(s, task.id, now); if (f._completedAt && f._completedAt <= now.getTime()) task.completedAt = f._completedAt; }
  return task;
}
const mapOf = t => (t && t.ext && t.ext.ncdav) || null;
const setMap = (t, m, now) => { const ext = Object.assign({}, t.ext); if (m) ext.ncdav = m; else delete ext.ncdav; t.ext = ext; t.updatedAt = Math.max(t.updatedAt || 0, now.getTime() + 1); };
const uidOf = t => (t.ext && t.ext.caldav && t.ext.caldav.uid) || `${t.id}@trellis`;
const sameUrl = (a, b) => dropTrailingSlash(String(a || "")) === dropTrailingSlash(String(b || ""));

/** The project a task list syncs with: the chosen one when live, else a live project with the list's name, else a new one. */
function projectFor(s, cal, now) {
  const live = id => id && s.projects && s.projects[id] && !s.projects[id].deletedAt && s.projects[id].status !== "archived";
  if (live(cal.projectId)) return cal.projectId;
  const name = String(cal.name || "Tasks").slice(0, 200);
  const ex = Object.values(s.projects || {}).find(p => !p.deletedAt && p.status !== "archived" && String(p.name).toLowerCase() === name.toLowerCase());
  return (ex || T.createProject(s, { name }, now)).id;
}

/**
 * Sync one task list. dav: an int-dav client; service: the sync service; acct: {id}; cal: {url, name, projectId, syncToken}
 * (projectId and syncToken are updated in place). → counts.
 */
async function syncTaskList({ dav, service, ns, acct, cal, clock = () => new Date() }) {
  const r = { pulled: 0, created: 0, updated: 0, deleted: 0, pushed: 0, createdRemote: 0, deletedRemote: 0, conflicts: 0, errors: [] };
  const { snapshot: s0 } = await service.getPlain(ns);
  const mine = t => { const m = mapOf(t); return m && m.acct === acct.id && sameUrl(m.cal, cal.url); };
  const known = new Map(); for (const t of Object.values(s0.tasks || {})) if (mine(t)) known.set(mapOf(t).href, mapOf(t).etag);
  /* ---- 1. what changed remotely ---- */
  let changed = [], removed = [], token = null, full = false;
  try { const sc = await dav.syncCollection(cal.url, cal.syncToken || ""); changed = sc.changed; removed = sc.removed; token = sc.token; full = !cal.syncToken; }
  catch (e) {
    if (e && e.code === "needs_reauth") throw e;
    if (e && e.code === "sync_token") { const sc = await dav.syncCollection(cal.url, ""); changed = sc.changed; removed = sc.removed; token = sc.token; full = true; }
    else { changed = (await dav.query(cal.url, "VTODO", { data: false })).map(x => ({ href: x.href, etag: x.etag })); full = true; } // no sync-collection on this server
  }
  if (full) { const seen = new Set(changed.map(x => x.href)); for (const h of known.keys()) if (!seen.has(h)) removed.push(h); }
  const want = changed.filter(x => !(x.etag && known.get(x.href) === x.etag)).map(x => x.href);
  const items = want.length ? await dav.multiget(cal.url, want) : [];
  /* ---- 2. apply remote changes ---- */
  const nowMs = clock().getTime();
  await service.mutate(ns, (s, now) => {
    cal.projectId = projectFor(s, cal, now);
    const all = Object.values(s.tasks || {});
    for (const it of items) {
      let f; try { f = icsToFields(it.data || "", nowMs); } catch (e) { continue; } // not a VTODO (an event in a mixed calendar)
      r.pulled++;
      let t = all.find(x => mine(x) && mapOf(x).href === it.href) || (f._uid ? all.find(x => !x.deletedAt && uidOf(x) === f._uid) : null) || null;
      const m = t && mapOf(t);
      if (t && t.deletedAt) continue; // deleted here: the push below deletes it remotely
      if (!t) { t = createFromRemote(s, f, cal.projectId, now); all.push(t); r.created++; setMap(t, { acct: acct.id, cal: cal.url, href: it.href, etag: it.etag, syncedAt: now.getTime() + 1 }, now); continue; }
      const localChanged = !m || (t.updatedAt || 0) > (m.syncedAt || 0);
      if (localChanged && m) {
        r.conflicts++;
        const remoteNewer = (f._lastModified || 0) > (t.updatedAt || 0);
        if (!remoteNewer) { setMap(t, Object.assign({}, m, { etag: it.etag, href: it.href }), now); t.updatedAt = Math.max(t.updatedAt, (m.syncedAt || 0) + 1); continue; } // keep ours; the push writes it
      }
      applyRemote(s, t, f, t.projectId === cal.projectId || !t.projectId ? cal.projectId : t.projectId, now); r.updated++;
      setMap(t, { acct: acct.id, cal: cal.url, href: it.href, etag: it.etag, syncedAt: now.getTime() + 1 }, now);
    }
    for (const h of removed) {
      const t = all.find(x => mine(x) && mapOf(x).href === h); if (!t || t.deletedAt) continue;
      const m = mapOf(t);
      if ((t.updatedAt || 0) > (m.syncedAt || 0)) { setMap(t, null, now); continue; } // changed here since: written again below
      T.deleteTask(s, t.id, now); setMap(t, Object.assign({}, m, { gone: true }), now); r.deleted++;
    }
    return {};
  });
  /* ---- 3. push local changes ---- */
  const { snapshot: s1 } = await service.getPlain(ns);
  const ops = [];
  for (const t of Object.values(s1.tasks || {})) {
    const m = mapOf(t); const ours = mine(t);
    if (ours && m.gone) continue;
    if (t.deletedAt) { if (ours) ops.push({ t, kind: "delete" }); continue; }
    if (t.projectId !== cal.projectId) { if (ours) ops.push({ t, kind: "delete", keepTask: true }); continue; }
    if (!String(t.title || "").trim()) continue;
    if (!ours) { if (isDone(t) && (t.completedAt || t.updatedAt || 0) < nowMs - DONE_PUSH_WINDOW_MS) continue; if (m && m.acct !== acct.id) continue; ops.push({ t, kind: "create", old: m }); continue; }
    if ((t.updatedAt || 0) > (m.syncedAt || 0)) ops.push({ t, kind: "update" });
  }
  const results = []; // {id, map|null, remote: fields?}
  for (const op of ops.slice(0, 2000)) {
    const t = op.t, m = mapOf(t);
    try {
      if (op.kind === "delete") {
        try { await dav.remove(m.href, m.etag); } catch (e) { if (e && e.code === "conflict") await dav.remove(m.href, null); else throw e; } // a Trellis deletion wins
        results.push({ id: t.id, map: op.keepTask ? null : Object.assign({}, m, { gone: true }) }); r.deletedRemote++; continue;
      }
      const ics = taskToIcs(t, s1);
      if (op.kind === "create") {
        if (op.old && op.old.acct === acct.id && op.old.href && !op.old.gone) { try { await dav.remove(op.old.href, null); } catch (e) { /* the old list's copy */ } }
        const href = new URL(encodeURIComponent(t.id) + ".ics", cal.url.replace(/\/*$/, "/")).href;
        let w; try { w = await dav.put(href, ics, { create: true }); } catch (e) { if (e && e.code === "conflict") w = await dav.put(href, ics, {}); else throw e; }
        const etag = w.etag || (await dav.get(href)).etag;
        results.push({ id: t.id, map: { acct: acct.id, cal: cal.url, href, etag, syncedAt: 0 } }); r.createdRemote++; continue;
      }
      let w;
      try { w = await dav.put(m.href, ics, { etag: m.etag }); }
      catch (e) {
        if (!(e && e.code === "conflict")) throw e;
        r.conflicts++;
        const cur = await dav.get(m.href);
        if (cur.status === 404) { w = await dav.put(m.href, ics, { create: true }); }
        else {
          let f = null; try { f = icsToFields(cur.data || "", nowMs); } catch (e2) { f = null; }
          if (f && (f._lastModified || 0) > (t.updatedAt || 0)) { results.push({ id: t.id, remote: f, map: Object.assign({}, m, { etag: cur.etag, syncedAt: 0 }) }); r.updated++; continue; }
          w = await dav.put(m.href, ics, { etag: cur.etag });
        }
      }
      const etag = w.etag || (await dav.get(m.href)).etag;
      results.push({ id: t.id, map: Object.assign({}, m, { etag, syncedAt: 0 }) }); r.pushed++;
    } catch (e) {
      if (e && e.code === "needs_reauth") throw e;
      r.errors.push({ id: t.id, code: (e && e.code) || "error", message: String((e && e.message) || e).slice(0, 200) });
    }
  }
  if (results.length) await service.mutate(ns, (s, now) => {
    for (const x of results) {
      const t = s.tasks && s.tasks[x.id]; if (!t) continue;
      if (x.remote) applyRemote(s, t, x.remote, cal.projectId, now);
      setMap(t, x.map ? Object.assign({}, x.map, { syncedAt: now.getTime() + 1 }) : null, now);
    }
    return {};
  });
  if (token) cal.syncToken = token;
  return r;
}

/* ---------------- events (VEVENT) ---------------- */
const ymdCompact = d => String(d).slice(0, 10).replace(/-/g, "");
const DROP_ON = { title: ["SUMMARY"], description: ["DESCRIPTION"], start: ["DTSTART", "DTEND", "DURATION"] };
function dtLine(name, v) { const x = I.fromTrellis(v); return x ? `${name}${x.params}:${x.value}` : null; }
/** A new VEVENT for a task's event body {title, start, end, allDay, description}. */
function eventIcs(b, uid, nowMs) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Trellis//Trellis calendar sync//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", `UID:${I.escText(uid)}`, `DTSTAMP:${I.utcStamp(nowMs)}`, `LAST-MODIFIED:${I.utcStamp(nowMs)}`, `SUMMARY:${I.escText(b.title || "Untitled")}`];
  if (b.description) L.push(`DESCRIPTION:${I.escText(b.description)}`);
  L.push(dtLine("DTSTART", b.allDay ? b.start.slice(0, 10) : b.start), dtLine("DTEND", b.allDay ? String(b.end || b.start).slice(0, 10) : b.end || b.start), `TRANSP:${b.allDay ? "TRANSPARENT" : "OPAQUE"}`, "END:VEVENT", "END:VCALENDAR");
  return L.filter(Boolean).map(I.fold).join("\r\n") + "\r\n";
}
/** An existing event with the parts of b replaced (other properties, alarms and attendees kept); SEQUENCE goes up. */
function rewriteEvent(text, b, nowMs) {
  const lines = String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const drop = new Set(["DTSTAMP", "LAST-MODIFIED", "SEQUENCE"]);
  for (const k of Object.keys(DROP_ON)) if (b[k] != null) DROP_ON[k].forEach(n => drop.add(n));
  const out = []; let depth = 0, inEv = false, done = false, seq = 0;
  for (const ln of lines) {
    if (!ln) continue;
    const up = ln.toUpperCase();
    if (up.startsWith("BEGIN:")) { depth++; if (up === "BEGIN:VEVENT" && !done) inEv = depth; }
    if (inEv && depth === inEv && !up.startsWith("BEGIN:") && !up.startsWith("END:")) {
      const p = I.parseLine(ln);
      if (p && p.name === "SEQUENCE") seq = parseInt(p.value, 10) || 0;
      if (p && drop.has(p.name)) continue;
    }
    if (up === "END:VEVENT" && inEv && depth === inEv) {
      out.push(`DTSTAMP:${I.utcStamp(nowMs)}`, `LAST-MODIFIED:${I.utcStamp(nowMs)}`, `SEQUENCE:${seq + 1}`);
      if (b.title != null) out.push(`SUMMARY:${I.escText(b.title || "Untitled")}`);
      if (b.description != null) out.push(`DESCRIPTION:${I.escText(b.description)}`);
      if (b.start) out.push(dtLine("DTSTART", b.allDay ? b.start.slice(0, 10) : b.start), dtLine("DTEND", b.allDay ? String(b.end || b.start).slice(0, 10) : b.end || b.start));
      inEv = false; done = true;
    }
    if (up.startsWith("END:")) depth--;
    out.push(ln);
  }
  return out.filter(Boolean).map(I.fold).join("\r\n") + "\r\n";
}
/** A VEVENT as the engine's event {id, title, start, end, allDay, description, updated}; null for repeating or undated ones. */
function normEvent(href, data) {
  let root; try { root = I.parse(data || ""); } catch (e) { return null; }
  const ev = I.find(root, "VEVENT"); if (!ev) return null;
  const P = n => I.prop(ev, n);
  if (P("RRULE") || P("RECURRENCE-ID") || (P("STATUS") && /CANCELLED/i.test(P("STATUS").value))) return null;
  const ds = P("DTSTART"); const start = I.toTrellis(ds); if (!start) return null;
  const allDay = start.length === 10;
  let end = I.toTrellis(P("DTEND"));
  if (!end && P("DURATION")) { const m = I.durationMin(P("DURATION").value); if (m !== null && !allDay) { const d = new Date(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10), +start.slice(11, 13), +start.slice(14, 16) + m); end = `${d.getFullYear()}-${I.pad(d.getMonth() + 1)}-${I.pad(d.getDate())}T${I.pad(d.getHours())}:${I.pad(d.getMinutes())}`; } }
  const lm = P("LAST-MODIFIED") || P("DTSTAMP");
  return { id: href, title: P("SUMMARY") ? I.unescText(P("SUMMARY").value) : "", start, end: end || null, allDay, description: P("DESCRIPTION") ? I.unescText(P("DESCRIPTION").value) : "", updated: lm ? I.parseUtc(lm.value) || 0 : 0, location: P("LOCATION") ? I.unescText(P("LOCATION").value) : "" };
}
/** A Sources.cal adapter over one CalDAV calendar: {list(lo, hi), create(b), update(id, b), remove(id)}. */
function eventAdapter({ dav, calUrl, clock = () => new Date() }) {
  const cache = new Map(); // href → {etag, data}
  const base = calUrl.replace(/\/*$/, "/");
  return {
    async list(lo, hi) {
      const items = await dav.query(calUrl, "VEVENT", { range: { start: `${ymdCompact(lo)}T000000Z`, end: `${ymdCompact(hi)}T235959Z` } });
      const out = [];
      for (const it of items) { cache.set(it.href, { etag: it.etag, data: it.data }); const e = normEvent(it.href, it.data); if (e) out.push(e); }
      return out;
    },
    async create(b) {
      const uid = `${crypto.randomUUID()}@trellis`; const href = new URL(encodeURIComponent(uid) + ".ics", base).href; const now = clock().getTime();
      const text = eventIcs(b, uid, now); const w = await dav.put(href, text, { create: true });
      cache.set(href, { etag: w.etag, data: text });
      return { id: href, updated: Math.floor(now / 1000) * 1000 };
    },
    async update(id, b) {
      let cur = cache.get(id); if (!cur || !cur.data) { const g = await dav.get(id); if (g.status === 404) throw Object.assign(new Error("the event is gone"), { code: "not_found" }); cur = { etag: g.etag, data: g.data }; }
      const now = clock().getTime(); const text = rewriteEvent(cur.data, b, now);
      let w; try { w = await dav.put(id, text, { etag: cur.etag }); }
      catch (e) { if (!(e && e.code === "conflict")) throw e; const g = await dav.get(id); w = await dav.put(id, rewriteEvent(g.data, b, now), { etag: g.etag }); }
      cache.set(id, { etag: w.etag, data: text });
      return { id, updated: Math.floor(now / 1000) * 1000 };
    },
    async remove(id) { const cur = cache.get(id); try { await dav.remove(id, cur && cur.etag); } catch (e) { if (e && e.code === "conflict") await dav.remove(id, null); else throw e; } },
  };
}
/**
 * Run the app's calendar sync engine (Sources.cal.run) against one CalDAV calendar. events cfg: {projects: [projectId], inbox,
 * importNew, importProjectId}. Local changes are collected during the run and written in one mutation afterwards.
 */
async function syncEvents({ Sources, dav, service, ns, cal, events = {}, clock = () => new Date() }) {
  if (!Sources || !Sources.cal) throw Object.assign(new Error("calendar sync needs vendor/sources.js (run npm run vendor)"), { code: "no_vendor" });
  const { snapshot } = await service.getPlain(ns);
  const chosen = new Set(Array.isArray(events.projects) ? events.projects : []);
  const projects = {}; for (const [id, p] of Object.entries(snapshot.projects || {})) projects[id] = Object.assign({}, p, { gxCalSync: chosen.has(id) });
  const copies = new Map();
  for (const t of Object.values(snapshot.tasks || {})) { const m = t.ext && t.ext.nccal; copies.set(t.id, Object.assign({}, t, { gxCal: m && sameUrl(m.cal, cal.url) ? m : null })); }
  const queue = []; const now = clock();
  const importProjectId = events.importProjectId && projects[events.importProjectId] && !projects[events.importProjectId].deletedAt ? events.importProjectId : null;
  const cfg = { inbox: !!events.inbox, importNew: !!events.importNew, importProjectId, calendarId: cal.url, pastDays: 30, futureDays: 365 };
  const r = await Sources.cal.run({
    adapter: eventAdapter({ dav, calUrl: cal.url, clock }), tasks: [...copies.values()], projects, cfg, now,
    apply: {
      get: id => copies.get(id),
      patch: (id, patch) => { const t = copies.get(id); if (t) Object.assign(t, patch); queue.push({ type: "patch", id, patch }); },
      setMap: (id, m) => { const t = copies.get(id); if (t) t.gxCal = m; queue.push({ type: "map", id, m }); },
      create: f => { const id = T.newId(); const t = Object.assign({ id, updatedAt: now.getTime(), status: "next" }, f); copies.set(id, t); queue.push({ type: "create", id, f }); return t; },
    },
  });
  if (queue.length) await service.mutate(ns, (s, n) => {
    for (const q of queue) {
      if (q.type === "create") { const f = Object.assign({}, q.f); if (f.projectId && !(s.projects[f.projectId] && !s.projects[f.projectId].deletedAt)) f.projectId = null; T.createTask(s, f, n, { id: q.id, by: "calendar" }); continue; }
      const t = s.tasks && s.tasks[q.id]; if (!t || t.deletedAt) continue;
      if (q.type === "patch") T.patchTask(s, q.id, q.patch, n);
      else { const ext = Object.assign({}, t.ext); if (q.m) ext.nccal = Object.assign({}, q.m, { cal: cal.url }); else delete ext.nccal; t.ext = ext; t.updatedAt = Math.max(t.updatedAt || 0, n.getTime()); }
    }
    return {};
  });
  return r;
}

module.exports = { syncTaskList, syncEvents, eventAdapter, eventIcs, rewriteEvent, normEvent };
