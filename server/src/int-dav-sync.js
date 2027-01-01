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
const { dropTrailingSlash, reasonFor } = require("./http-util");
const { taskToIcs, icsToFields, fieldsToProps } = require("./caldav"); // the mapping of a PUT on the CalDAV endpoint

const DONE_PUSH_WINDOW_MS = 30 * 864e5; // done tasks older than this are not written to a newly linked list
const isDone = t => t.status === "done" || t.status === "archived";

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

const isLive = (s, id) => !!(id && s.projects && s.projects[id] && !s.projects[id].deletedAt && s.projects[id].status !== "archived");
/** The project a task list syncs with: the chosen one, else a live project with the list's name, else a new one. null: the
 *  chosen one was deleted or archived. The list then waits for another choice: taking a new project instead would make every
 *  linked task look moved out of the list, and delete the whole list on the server. */
function projectFor(s, cal, now) {
  if (cal.projectId) return isLive(s, cal.projectId) ? cal.projectId : null;
  const name = String(cal.name || "Tasks").slice(0, 200);
  const ex = Object.values(s.projects || {}).find(p => !p.deletedAt && p.status !== "archived" && String(p.name).toLowerCase() === name.toLowerCase());
  return (ex || T.createProject(s, { name }, now)).id;
}

/* ---------------- one task list ----------------
   A run is {dav, acct, cal, nowMs, r (the counts)}: the steps below share it. */
const isCode = (e, code) => !!e && e.code === code;
/** Whether task t is linked to this run's list. */
const isMine = (run, t) => { const m = mapOf(t); return !!m && m.acct === run.acct.id && sameUrl(m.cal, run.cal.url); };
/** Whether task t changed here after its last sync (or was never synced). */
const changedHere = t => { const m = mapOf(t); return !m || (t.updatedAt || 0) > (m.syncedAt || 0); };

/** What the list says changed → {changed: [{href, etag}], removed: [href], token, full: it is everything there}. Without a
 *  token it knows, or without sync-collection at all, the list is read in full. */
async function readChanges({ dav, cal }) {
  const since = async token => { const { changed, removed, token: next } = await dav.syncCollection(cal.url, token); return { changed, removed, token: next, full: !token }; };
  try { return await since(cal.syncToken || ""); }
  catch (e) {
    if (isCode(e, "needs_reauth")) throw e;
    if (isCode(e, "sync_token")) return since("");
    const changed = (await dav.query(cal.url, "VTODO", { data: false })).map(x => ({ href: x.href, etag: x.etag })); // no sync-collection on this server
    return { changed, removed: [], token: null, full: true };
  }
}
/* A full listing that lacks many linked items at once is more often a list that could not be read (a share taken away, a server
   being restored) than a clear-out. Nothing is deleted here until the next listing says the same. */
const MISSING_MIN = 3;
/** Whether the missing items may be deleted here: few of them, or as many as the listing before already lacked (cal.missing). */
function missingIsSure({ cal, r }, missing, known) {
  const many = missing.length >= MISSING_MIN && missing.length * 2 > known.size, sure = !many || cal.missing === missing.length;
  cal.missing = many && !sure ? missing.length : 0;
  if (!sure) r.held = missing.length;
  return sure;
}
/** Read the changes of the list and the changed items. known: href → etag of the linked tasks. → {items, removed, token};
 *  token null: read it in full again next time. */
async function pull(run, known) {
  const { changed, removed, token, full } = await readChanges(run);
  const seen = new Set(changed.map(x => x.href)), missing = full ? [...known.keys()].filter(h => !seen.has(h)) : [];
  const sure = missingIsSure(run, missing, known);
  const want = changed.filter(x => !(x.etag && known.get(x.href) === x.etag)).map(x => x.href);
  const items = want.length ? await run.dav.multiget(run.cal.url, want) : [];
  return { items, removed: sure ? removed.concat(missing) : removed, token: sure ? token : null };
}

/** Apply one changed item of the list to snapshot s; all: its tasks, a new one is added to it. */
function applyItem(run, s, all, it, now) {
  const { acct, cal, r } = run;
  let f; try { f = icsToFields(it.data || "", run.nowMs); } catch (e) { return; } // not a VTODO (an event in a mixed calendar)
  r.pulled++;
  const link = t => setMap(t, { acct: acct.id, cal: cal.url, href: it.href, etag: it.etag, syncedAt: now.getTime() + 1 }, now);
  const t = all.find(x => isMine(run, x) && mapOf(x).href === it.href) || (f._uid ? all.find(x => !x.deletedAt && uidOf(x) === f._uid) : null);
  if (!t) { const made = createFromRemote(s, f, cal.projectId, now); all.push(made); r.created++; link(made); return; }
  if (t.deletedAt) return; // deleted here: the push below deletes it remotely
  const m = mapOf(t);
  if (m && changedHere(t)) {
    r.conflicts++;
    const remoteNewer = (f._lastModified || 0) > (t.updatedAt || 0);
    if (!remoteNewer) { setMap(t, Object.assign({}, m, { etag: it.etag, href: it.href }), now); t.updatedAt = Math.max(t.updatedAt, (m.syncedAt || 0) + 1); return; } // keep ours; the push writes it
  }
  applyRemote(s, t, f, t.projectId || cal.projectId, now); r.updated++;
  link(t);
}
/** Whether t went to the Trash with the project its list had before: it lets go of its item, which stays on the server. */
const letsGo = (cal, t) => !!(cal.movedFrom && cal.movedFrom !== cal.projectId && t.deletedAt && t.trashedWith);
/** The list was given another project (cal.movedFrom: the one before): its tasks go along. Without this they would look moved
 *  out of the list and be deleted on the server. Tasks trashed with the old project let go of their items, which stay. */
function followProject(run, s, all, now) {
  const { cal } = run, from = cal.movedFrom;
  if (!from || from === cal.projectId) return;
  for (const t of all) {
    if (!isMine(run, t) || (t.projectId || t.prevProjectId) !== from) continue;
    if (letsGo(cal, t)) setMap(t, null, now);
    else if (!t.deletedAt) T.patchTask(s, t.id, { projectId: cal.projectId }, now);
  }
}
/** An item is gone from the list: delete its task, unless it changed here since (then it is written again by the push). */
function applyRemoval(run, s, all, href, now) {
  const t = all.find(x => isMine(run, x) && mapOf(x).href === href); if (!t || t.deletedAt) return;
  const m = mapOf(t);
  if (changedHere(t)) { setMap(t, null, now); return; }
  T.deleteTask(s, t.id, now); setMap(t, Object.assign({}, m, { gone: true }), now); run.r.deleted++;
}

/** What task t needs on the list → {t, kind: "create" | "update" | "delete", …}, or null. */
function pushFor(run, t) {
  const m = mapOf(t);
  if (isMine(run, t)) {
    if (m.gone) return null;
    if (t.deletedAt) return { t, kind: "delete" };
    if (t.projectId !== run.cal.projectId) return { t, kind: "delete", keepTask: true };
    return String(t.title || "").trim() && changedHere(t) ? { t, kind: "update" } : null;
  }
  if (t.deletedAt || t.projectId !== run.cal.projectId || !String(t.title || "").trim()) return null;
  if (isDone(t) && (t.completedAt || t.updatedAt || 0) < run.nowMs - DONE_PUSH_WINDOW_MS) return null;
  return m && m.acct !== run.acct.id ? null : { t, kind: "create", old: m };
}
/* One push each: (run, op, library) → what to save for the task: {id, map|null, remote: fields?}. Nothing is counted
   before the list has answered. */
const PUSH = {
  async delete({ dav, r }, { t, keepTask }) {
    const m = mapOf(t);
    try { await dav.remove(m.href, m.etag); } catch (e) { if (isCode(e, "conflict")) await dav.remove(m.href, null); else throw e; } // a Trellis deletion wins
    r.deletedRemote++;
    return { id: t.id, map: keepTask ? null : Object.assign({}, m, { gone: true }) };
  },
  async create({ dav, acct, cal, r }, { t, old }, s) {
    const ics = taskToIcs(t, s);
    if (old && old.acct === acct.id && old.href && !old.gone) { try { await dav.remove(old.href, null); } catch (e) { /* the old list's copy */ } }
    const href = new URL(encodeURIComponent(t.id) + ".ics", cal.url.replace(/(?<!\/)\/*$/, "/")).href;
    let w; try { w = await dav.put(href, ics, { create: true }); } catch (e) { if (isCode(e, "conflict")) w = await dav.put(href, ics, {}); else throw e; }
    const etag = w.etag || (await dav.get(href)).etag;
    r.createdRemote++;
    return { id: t.id, map: { acct: acct.id, cal: cal.url, href, etag, syncedAt: 0 } };
  },
  async update(run, { t }, s) {
    const { dav, r } = run, m = mapOf(t), ics = taskToIcs(t, s);
    let w;
    try { w = await dav.put(m.href, ics, { etag: m.etag }); }
    catch (e) {
      if (!isCode(e, "conflict")) throw e;
      const settled = await settleConflict(run, t, ics);
      if (settled.remote) return settled;
      w = settled.written;
    }
    const etag = w.etag || (await dav.get(m.href)).etag;
    r.pushed++;
    return { id: t.id, map: Object.assign({}, m, { etag, syncedAt: 0 }) };
  },
};
/** The item changed on the list since the pull (412): the newer side wins → {written} when ours was written again, else
 *  what to save for the task, its remote fields included. */
async function settleConflict({ dav, r, nowMs }, t, ics) {
  const m = mapOf(t);
  r.conflicts++;
  const cur = await dav.get(m.href);
  if (cur.status === 404) return { written: await dav.put(m.href, ics, { create: true }) };
  let f = null; try { f = icsToFields(cur.data || "", nowMs); } catch (e) { f = null; }
  if (!f || (f._lastModified || 0) <= (t.updatedAt || 0)) return { written: await dav.put(m.href, ics, { etag: cur.etag }) };
  r.updated++;
  return { id: t.id, remote: f, map: Object.assign({}, m, { etag: cur.etag, syncedAt: 0 }) };
}
/** Write the changed tasks of library s to the list, one after the other → what to save. One failed write is noted and the
 *  others go on; refused credentials stop the run. */
async function push(run, s) {
  const ops = Object.values(s.tasks || {}).map(t => pushFor(run, t)).filter(Boolean), results = [];
  for (const op of ops.slice(0, 2000)) {
    try { results.push(await PUSH[op.kind](run, op, s)); }
    catch (e) {
      if (isCode(e, "needs_reauth")) throw e;
      run.r.errors.push({ id: op.t.id, code: (e && e.code) || "error", message: reasonFor(e) });
    }
  }
  return results;
}
/** Save what push() did: the new ETags, and the remote fields where the other side won. */
function savePushed(run, s, results, now) {
  for (const x of results) {
    const t = s.tasks && s.tasks[x.id]; if (!t) continue;
    if (x.remote) applyRemote(s, t, x.remote, run.cal.projectId, now);
    setMap(t, x.map ? Object.assign({}, x.map, { syncedAt: now.getTime() + 1 }) : null, now);
  }
}

/**
 * Sync one task list. dav: an int-dav client; service: the sync service; acct: {id}; cal: {url, name, projectId, syncToken}
 * (projectId, syncToken, movedFrom and missing are updated in place; the token at the end of a run that was not stopped).
 * → counts; paused: "project" when its project was deleted or archived; held: items missing at once, not deleted here yet.
 */
async function syncTaskList({ dav, service, ns, acct, cal, clock = () => new Date() }) {
  const r = { pulled: 0, created: 0, updated: 0, deleted: 0, pushed: 0, createdRemote: 0, deletedRemote: 0, conflicts: 0, errors: [] };
  const run = { dav, acct, cal, r, nowMs: 0 };
  const { snapshot: before } = await service.getPlain(ns);
  if (cal.projectId && !isLive(before, cal.projectId)) return Object.assign(r, { paused: "project" }); // nothing is read or written
  const known = new Map(); for (const t of Object.values(before.tasks || {})) if (isMine(run, t) && !letsGo(cal, t)) known.set(mapOf(t).href, mapOf(t).etag);
  const { items, removed, token } = await pull(run, known);
  run.nowMs = clock().getTime();
  await service.mutate(ns, (s, now) => {
    const pid = projectFor(s, cal, now); if (!pid) { run.stopped = true; return {}; } // deleted or archived during the read
    cal.projectId = pid;
    const all = Object.values(s.tasks || {});
    followProject(run, s, all, now);
    for (const it of items) applyItem(run, s, all, it, now);
    for (const href of removed) applyRemoval(run, s, all, href, now);
    return {};
  });
  if (run.stopped) return Object.assign(r, { paused: "project" });
  cal.movedFrom = null;
  const { snapshot } = await service.getPlain(ns);
  if (!isLive(snapshot, cal.projectId)) return Object.assign(r, { paused: "project" });
  const results = await push(run, snapshot);
  if (results.length) await service.mutate(ns, (s, now) => { savePushed(run, s, results, now); return {}; });
  if (token || r.held) cal.syncToken = token;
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
  const base = calUrl.replace(/(?<!\/)\/*$/, "/");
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
  const cfg = { inbox: !!events.inbox, importNew: !!events.importNew, importProjectId, calendarId: cal.url, pastDays: 30, futureDays: 365, purged: id => id in (snapshot.tombstones || {}) };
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
