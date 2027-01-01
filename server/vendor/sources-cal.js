/* Vendored from the Trellis app (js/integrations/sources-cal.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Two-way calendar sync engine (Sources.cal: eligible, taskToEvent, eventToPatch, plan, run, the Google Calendar and Microsoft Graph
 * adapters), moved out of js/integrations/sources.js (start-up) into the "calsync" Lazy group (js/sync/auto-sync.js), its first
 * file: only js/calendar/two-way-sync.js and google-calendar.js use it. Pure (Node: sources.js requires it); adds to Sources.cal,
 * which keeps MARKER / markerLine at start-up. The sandbox guard (js/core/sandbox.js) is applied here when the file arrives.
 * Tests: test/integrations-extra.test.js, test/d-integrations.test.js, test/wave5-data.smoke.js. */
"use strict";
(() => {
  // a page: the start-up global; Node: sources.js beside it (the app's file, or the server's vendored copy of the same name)
  const G = /** @type {any} */ (typeof Sources !== "undefined" ? Sources : require("./sources.js"));
  const { addDays, addMin, fnv, isDone, wall, http, bearer } = G, { SJ, ymd, toDate, msOf, pages, VAL } = G._h, { MARKER, markerLine } = G.cal;
  /** Whether a task goes to the calendar: open, not reference, dated (start, due or planned), and in a project that opted in (gxCalSync), or without a project when cfg.inbox. */
  function eligible(t, cfg, projects) {
    if (!t || t.deletedAt || isDone(t) || t.cancelled || t.status === "reference") return false;
    if (!t.start && !t.due && !t.planned) return false; // planned = the Todoist/Things "date" (Todoist quick-add style stores dates there)
    if (t.projectId) { const p = projects && projects[t.projectId]; return !!(p && !p.deletedAt && p.gxCalSync); }
    return !!(cfg && cfg.inbox);
  }
  /** The event a task should have: {title, start, end, allDay, description, field}. */
  function taskToEvent(t) {
    let field, start, allDay;
    if (t.start && t.start.length > 10) { field = "start"; start = t.start; }
    else if (t.planned && t.planned.length > 10) { field = "plannedTime"; start = t.planned; }
    else if (t.due && t.due.length > 10) { field = "dueTime"; start = t.due; }
    else if (t.planned) { field = "planned"; start = t.planned.slice(0, 10); allDay = true; }
    else if (t.due) { field = "due"; start = t.due.slice(0, 10); allDay = true; }
    else { field = "startDate"; start = t.start.slice(0, 10); allDay = true; }
    const end = allDay ? addDays(start, 1) : addMin(start, t.estimate > 0 ? Math.round(t.estimate) : 30);
    const notes = String(t.notes || "").replace(MARKER, "").trim();
    return { title: String(t.title || "Untitled").slice(0, 500), start, end, allDay: !!allDay, description: (notes ? notes.slice(0, 6000) + "\n\n" : "") + markerLine(t.id), field };
  }
  const evSig = e => fnv(JSON.stringify([e.title, e.start, e.allDay ? null : e.end, !!e.allDay, String(e.description || "").replace(MARKER, "").trim()]));
  const taskSig = t => evSig(taskToEvent(t));
  /** Task fields from a (changed) event, for the task's mapped field. */
  function eventToPatch(ev, t, field) {
    const patch = {}; field = field || (t && t.gxCal && t.gxCal.field) || "start";
    if (ev.title && ev.title !== t.title) patch.title = ev.title;
    const notes = String(ev.description || "").replace(/(?<!\n)\n*Trellis task: trellis:task\/[A-Za-z0-9_-]+\s*$/, "").replace(MARKER, "").trim();
    if (ev.description != null && notes !== String(t.notes || "").trim()) patch.notes = notes;
    if (ev.allDay) {
      const d = ev.start.slice(0, 10);
      if (field === "start" || field === "startDate") { if (t.start !== d) patch.start = d; }
      else if (field === "planned" || field === "plannedTime") { if (t.planned !== d) patch.planned = d; }
      else if (t.due !== d) patch.due = d;
    } else {
      const dur = Math.round((toDate(ev.end || addMin(ev.start, 30)) - toDate(ev.start)) / 60000);
      if (field === "dueTime") { if (t.due !== ev.start) patch.due = ev.start; }
      else if (field === "planned" || field === "plannedTime") { if (t.planned !== ev.start) patch.planned = ev.start; }
      else if (t.start !== ev.start) patch.start = ev.start;
      if (dur > 0 && dur < 1440 && dur !== (t.estimate || 30)) patch.estimate = dur;
    }
    return patch;
  }
  /** The listed events by their id, and by the task their marker names. */
  function indexEvents(events) {
    const byId = new Map(), byTask = new Map();
    (events || []).forEach(e => { byId.set(e.id, e); const m = MARKER.exec(e.description || ""); if (m) byTask.set(m[1], e); });
    return { byId, byTask };
  }
  /** An eligible task without an event in the listed window → its ops. m: the stored mapping (t.gxCal) or null. */
  function planWithoutEvent(t, m, body, lo, hi) {
    const inWindow = m && m.start && m.start.slice(0, 10) >= lo && m.start.slice(0, 10) <= hi;
    if (m && m.id && inWindow && taskSig(t) === m.sig) return [{ type: "unschedule", taskId: t.id, field: m.field || body.field }]; // deleted in the calendar
    if (m && m.id && !inWindow) return []; // outside the listed window: nothing to compare
    return [{ type: "create", taskId: t.id, body }];
  }
  /** An eligible task and its event → its ops: the side that changed wins, the newer one when both did. */
  function planWithEvent(t, ev, m, body) {
    const taskChanged = !m || taskSig(t) !== m.sig, eventChanged = !m || evSig(ev) !== m.esig;
    if (!taskChanged && !eventChanged) return m.id !== ev.id ? [{ type: "link", taskId: t.id, event: ev }] : [];
    const evNewer = (ev.updated || 0) > (t.updatedAt || 0), ops = [];
    if (taskChanged && eventChanged && m) ops.push({ type: "conflict", taskId: t.id, winner: evNewer ? "calendar" : "trellis" });
    const field = (m && m.field) || body.field;
    if (eventChanged && (!taskChanged || evNewer)) ops.push({ type: "update-local", taskId: t.id, patch: eventToPatch(ev, t, field), event: ev, field });
    else ops.push({ type: "update-remote", taskId: t.id, eventId: ev.id, body });
    return ops;
  }
  /** One task and its event (or null) → its ops. */
  function planTask(t, ev, { projects, cfg, lo, hi }) {
    const m = t.gxCal || null;
    if (!eligible(t, cfg, projects)) {
      if (ev) return [{ type: "delete-remote", eventId: ev.id, taskId: t.id }];
      return m ? [{ type: "unlink", taskId: t.id }] : [];
    }
    const body = taskToEvent(t);
    return ev ? planWithEvent(t, ev, m, body) : planWithoutEvent(t, m, body, lo, hi);
  }
  /** An event no task uses → its ops: removed when its task was purged, imported when cfg.importNew and it is not ours. */
  function planUnusedEvent(e, taskIds, cfg) {
    const marker = MARKER.exec(e.description || "");
    if (marker) return taskIds.has(marker[1]) ? [] : [{ type: "delete-remote", eventId: e.id, taskId: null, orphan: true }];
    return cfg.importNew ? [{ type: "import", event: e }] : [];
  }
  /**
   * Plan one calendar sync run. tasks: array; events: normalized events in [lo, hi]; returns ops:
   *   {type:"create", taskId, body} {type:"update-remote", taskId, eventId, body} {type:"update-local", taskId, patch, event}
   *   {type:"delete-remote", eventId, taskId|null} {type:"unschedule", taskId, field} {type:"link", taskId, event}
   *   {type:"import", event} (importNew: an event in the calendar without a Trellis marker)
   */
  function planCal({ tasks, projects, events, cfg = {}, lo, hi }) {
    const ops = [], used = new Set(), taskIds = new Set((tasks || []).map(t => t.id)), { byId, byTask } = indexEvents(events);
    for (const t of tasks || []) {
      const ev = (t.gxCal && t.gxCal.id && byId.get(t.gxCal.id)) || byTask.get(t.id) || null;
      if (ev) used.add(ev.id);
      ops.push(...planTask(t, ev, { projects, cfg, lo, hi }));
    }
    for (const e of events || []) if (!used.has(e.id)) ops.push(...planUnusedEvent(e, taskIds, cfg));
    return ops;
  }
  /** A calendar event as new task fields: all-day → due, else start and an estimate from its length; into cfg.importProjectId. */
  function importFields(ev, cfg) {
    const f = { title: String(ev.title || "Event").slice(0, 500), notes: String(ev.description || "").trim(), status: "next", projectId: cfg.importProjectId || null };
    if (ev.allDay) f.due = ev.start.slice(0, 10);
    else { f.start = ev.start; const dur = Math.round((toDate(ev.end || addMin(ev.start, 30)) - toDate(ev.start)) / 60000); if (dur > 0 && dur < 1440) f.estimate = dur; }
    return f;
  }
  /**
   * Run a sync against an adapter {list(lo, hi), create(body), update(id, body), remove(id)} → events {id, title, start, end,
   * allDay, description, updated}. `apply` performs local changes: {patch(taskId, patch), setMap(taskId, map|null), create(fields) → task,
   * get(taskId) → task}. Returns counts.
   */
  async function runCal({ adapter, tasks, projects, cfg = {}, now = new Date(), apply }) {
    const today = ymd(now); const lo = addDays(today, -(cfg.pastDays || 30)), hi = addDays(today, cfg.futureDays || 365);
    const events = await adapter.list(lo, hi);
    const ops = planCal({ tasks, projects, events, cfg, lo, hi });
    const r = { created: 0, updatedRemote: 0, updatedLocal: 0, deletedRemote: 0, unscheduled: 0, imported: 0, conflicts: 0, errors: [] };
    const mapFor = (t, ev, body) => ({ id: ev.id, field: body.field, sig: taskSig(t), esig: evSig(Object.assign({}, body, ev.title ? ev : {}, { description: (ev.description != null ? ev.description : body.description) })), upd: ev.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
    for (const op of ops) {
      try {
        if (op.type === "conflict") { r.conflicts++; continue; }
        if (op.type === "create") { const t = apply.get(op.taskId); const ev = await adapter.create(op.body); if (ev && ev.id) apply.setMap(op.taskId, mapFor(t, Object.assign({}, op.body, ev), op.body)); r.created++; }
        else if (op.type === "update-remote") { const t = apply.get(op.taskId); const ev = await adapter.update(op.eventId, op.body); apply.setMap(op.taskId, mapFor(t, Object.assign({ id: op.eventId }, op.body, ev || {}), op.body)); r.updatedRemote++; }
        else if (op.type === "update-local") {
          if (Object.keys(op.patch).length) apply.patch(op.taskId, op.patch);
          const t = apply.get(op.taskId); const body = taskToEvent(t);
          apply.setMap(op.taskId, { id: op.event.id, field: op.field, sig: taskSig(t), esig: evSig(op.event), upd: op.event.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
          r.updatedLocal++;
        }
        else if (op.type === "link") { const t = apply.get(op.taskId); const body = taskToEvent(t); apply.setMap(op.taskId, { id: op.event.id, field: body.field, sig: taskSig(t), esig: evSig(op.event), upd: op.event.updated || 0, at: now.getTime(), start: body.start, cal: cfg.calendarId || "" }); }
        else if (op.type === "delete-remote") { await adapter.remove(op.eventId); if (op.taskId) apply.setMap(op.taskId, null); r.deletedRemote++; }
        else if (op.type === "unlink") apply.setMap(op.taskId, null);
        else if (op.type === "unschedule") { const fld = op.field; apply.patch(op.taskId, fld === "start" || fld === "startDate" ? { start: null } : fld === "planned" || fld === "plannedTime" ? { planned: null } : { due: null }); apply.setMap(op.taskId, null); r.unscheduled++; }
        else if (op.type === "import") {
          const t = apply.create(importFields(op.event, cfg));
          const body = taskToEvent(t);
          const ev = await adapter.update(op.event.id, { description: body.description });
          const full = Object.assign({}, op.event, ev || {}, { description: body.description });
          apply.setMap(t.id, { id: op.event.id, field: body.field, sig: taskSig(t), esig: evSig(full), upd: full.updated || now.getTime(), at: now.getTime(), start: body.start, cal: cfg.calendarId || "" });
          r.imported++;
        }
      } catch (e) { r.errors.push({ op: op.type, taskId: op.taskId || null, code: (e && e.code) || "error", message: String((e && e.message) || e).slice(0, 200) }); if (e && ["needs_reauth", "no_mcp", "server_not_connected", "not_in_manifest", "blocked_by_policy", "no_network", "consent_required", "approval_required"].includes(e.code)) throw e; }
    }
    return r;
  }

  /* ---------- calendar adapters ---------- */
  const unwrap = r => (r && typeof r === "object" && "payload" in r ? r.payload : r);
  /** The event list of a connector response (an array, or events / items / value inside it, or JSON text). */
  function arrOf(p) {
    if (Array.isArray(p)) return p; if (!p || typeof p !== "object") { if (typeof p === "string") { const r = SJ.parse(p, { maxBytes: 1048576, maxDepth: 32 }); return r.ok ? arrOf(r.value) : []; } return []; }
    return p.events || p.items || p.value || (p.data && (p.data.events || p.data.items)) || (p.result && (p.result.events || p.result.items)) || [];
  }
  /** The event id in a connector's create response (eventId or id, also inside JSON text), or null. */
  function eventIdOf(r) {
    const p = unwrap(r); if (!p) return null;
    if (typeof p === "string") { const r = SJ.parse(p, { maxBytes: 1048576, maxDepth: 32 }); if (r.ok) return eventIdOf(r.value); { const m = /"?(?:eventId|id)"?\s*[:=]\s*"?([A-Za-z0-9_]{5,})/.exec(p); return m ? m[1] : null; } }
    return p.eventId || p.id || (p.event && (p.event.id || p.event.eventId)) || null;
  }
  /** A Google Calendar event (or a connector's copy of one) as {id, title, start, end, allDay, description, updated} in wall-clock time; null for cancelled or undated ones. */
  function normGoogle(e) {
    if (!e || e.status === "cancelled") return null;
    const allDay = !!(e.start && e.start.date && !e.start.dateTime) || e.allDay === true;
    const start = wall(e.start && typeof e.start === "object" ? e.start : e.startTime || e.start, allDay); if (!start) return null;
    const end = wall(e.end && typeof e.end === "object" ? e.end : e.endTime || e.end, allDay);
    return { id: e.id || e.eventId, title: e.summary != null ? String(e.summary) : String(e.title || ""), start, end, allDay, description: e.description != null ? String(e.description) : "", updated: msOf(e.updated || e.updateTime), url: e.htmlLink || "", location: e.location || "" };
  }
  /** Google Calendar through the claude.ai connector (tool names and arguments from the connector's published schemas). */
  function gcalAdapter({ mcp, server = "Google Calendar", calendarId = "" }) {
    const call = async (tool, args) => { const m = typeof mcp === "function" ? await mcp() : mcp; if (!m) throw { code: "no_mcp" }; return unwrap(await m.callTool(server, tool, args)); };
    const cal = calendarId ? { calendarId } : {};
    const times = b => (b.allDay ? { startTime: `${b.start.slice(0, 10)}T00:00:00`, endTime: `${(b.end || addDays(b.start, 1)).slice(0, 10)}T00:00:00`, allDay: true } : { startTime: `${b.start}:00`, endTime: `${b.end}:00`, allDay: false });
    return {
      async list(lo, hi) {
        const out = []; let token = null, n = 0;
        do {
          const args = Object.assign({ startTime: `${lo}T00:00:00`, endTime: `${hi}T23:59:59`, pageSize: 250, orderBy: "startTime" }, cal); if (token) args.pageToken = token;
          const p = await call("list_events", args);
          out.push(...arrOf(p).map(normGoogle).filter(Boolean)); token = p && p.nextPageToken; n++;
        } while (token && n < 10);
        return out;
      },
      async create(b) {
        const r = await call("create_event", Object.assign({ summary: b.title, description: b.description, availability: b.allDay ? "AVAILABILITY_FREE" : "AVAILABILITY_BUSY", notificationLevel: "NONE" }, times(b), cal));
        const id = eventIdOf(r); if (!id) throw { code: "tool_error", message: "Google Calendar didn't return the new event's id." };
        const ev = normGoogle(Object.assign({ id }, typeof r === "object" ? (r.event || r) : {}));
        return { id, updated: (ev && ev.updated) || 0 };
      },
      async update(id, b) {
        const args = Object.assign({ eventId: id, notificationLevel: "NONE" }, cal);
        if (b.title != null) args.summary = b.title;
        if (b.description != null) args.description = b.description;
        if (b.start) Object.assign(args, times(b));
        const r = await call("update_event", args);
        const ev = normGoogle(Object.assign({ id }, r && typeof r === "object" ? (r.event || r) : {}));
        return { id, updated: (ev && ev.updated) || 0 };
      },
      async remove(id) { try { await call("delete_event", Object.assign({ eventId: id, notificationLevel: "NONE" }, cal)); } catch (e) { if (!(e && (e.code === "tool_error" || e.code === "not_found"))) throw e; } },
    };
  }
  /** Outlook / Microsoft 365 calendar through Microsoft Graph (apps and the sync server; the claude.ai page can't reach Graph). */
  function graphAdapter({ fetch: f, auth, base = "https://graph.microsoft.com/v1.0", calendarId = "", timeZone }) {
    const tz = timeZone || (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC") || "UTC";
    const root = `${base.replace(/(?<!\/)\/+$/, "")}/me${calendarId ? `/calendars/${encodeURIComponent(calendarId)}` : ""}`;
    const norm = e => {
      if (!e || e.isCancelled) return null;
      const allDay = !!e.isAllDay; const st = e.start && e.start.dateTime ? String(e.start.dateTime).slice(0, 16) : null; if (!st) return null;
      const en = e.end && e.end.dateTime ? String(e.end.dateTime).slice(0, 16) : null;
      return { id: e.id, title: e.subject || "", start: allDay ? st.slice(0, 10) : st, end: allDay ? (en || "").slice(0, 10) : en, allDay, description: e.body && e.body.content != null ? String(e.body.content).replace(/\r\n/g, "\n").trim() : "", updated: msOf(e.lastModifiedDateTime), url: e.webLink || "" };
    };
    const payload = b => {
      const o = {};
      if (b.title != null) o.subject = b.title;
      if (b.description != null) o.body = { contentType: "text", content: b.description };
      if (b.start) { o.isAllDay = !!b.allDay; o.start = { dateTime: b.allDay ? `${b.start.slice(0, 10)}T00:00:00` : `${b.start}:00`, timeZone: tz }; o.end = { dateTime: b.allDay ? `${(b.end || addDays(b.start, 1)).slice(0, 10)}T00:00:00` : `${b.end}:00`, timeZone: tz }; o.showAs = b.allDay ? "free" : "busy"; }
      return o;
    };
    const H = tok => Object.assign({ Prefer: `outlook.timezone="${tz}", outlook.body-content-type="text"` }, bearer(tok));
    return {
      async list(lo, hi) { return auth.with(async tok => (await pages(f, `${root}/calendarView?startDateTime=${lo}T00:00:00&endDateTime=${hi}T23:59:59&$top=200&$select=id,subject,body,start,end,isAllDay,lastModifiedDateTime,isCancelled,webLink`, H(tok), VAL, 20)).map(norm).filter(Boolean)); },
      async create(b) { return auth.with(async tok => { const r = await http(f, `${root}/events`, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, H(tok)), body: JSON.stringify(payload(b)) }); return { id: r.json.id, updated: msOf(r.json.lastModifiedDateTime) }; }); },
      async update(id, b) { return auth.with(async tok => { const r = await http(f, `${base.replace(/(?<!\/)\/+$/, "")}/me/events/${encodeURIComponent(id)}`, { method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, H(tok)), body: JSON.stringify(payload(b)) }); return { id, updated: msOf(r.json && r.json.lastModifiedDateTime) }; }); },
      async remove(id) { return auth.with(async tok => { await http(f, `${base.replace(/(?<!\/)\/+$/, "")}/me/events/${encodeURIComponent(id)}`, { method: "DELETE", headers: H(tok), okStatus: [404] }); }); },
    };
  }


  Object.assign(G.cal, { eligible, taskToEvent, eventToPatch, evSig, taskSig, plan: planCal, run: runCal, importFields, gcalAdapter, graphAdapter, normGoogle, eventIdOf });
  // Integrations stay off in the sandbox (js/core/sandbox.js guards Sources.cal.run when it is there at start-up; now it arrives later).
  if (typeof W5B !== "undefined" && W5B._h && typeof W5B._h.sbGuard === "function") G.cal.run = W5B._h.sbGuard(G.cal.run);
})();
