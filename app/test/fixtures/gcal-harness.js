/* Fake Google Calendar connector for tests (Node and browser). The tool names, argument names, types, enums and required
   fields are copied from the claude.ai Google Calendar connector's published tool schemas (list_events, create_event,
   update_event, delete_event, list_calendars). Unknown arguments, wrong types, bad enum values and missing required
   fields fail like a schema validation error, so code that drifts from the real schemas fails here.
   createFakeGcal({now}) → {mcp: {callTool(server, tool, args), describeTool(server, tool)}, events: Map, calls: [], edit(id, patch), remove(id)} */
(function (root) {
  "use strict";
  const NOTIF = ["NOTIFICATION_LEVEL_UNSPECIFIED", "NONE", "EXTERNAL_ONLY", "ALL"];
  const AVAIL = ["AVAILABILITY_UNSPECIFIED", "AVAILABILITY_BUSY", "AVAILABILITY_FREE"];
  const EVTYPE = ["EVENT_TYPE_UNSPECIFIED", "DEFAULT", "OUT_OF_OFFICE", "FOCUS_TIME", "WORKING_LOCATION", "BIRTHDAY", "FROM_GMAIL"];
  const S = (type, extra) => Object.assign({ type }, extra || {});
  const reminders = S("array", { items: { type: "object", required: ["method", "minutes"] } });
  const SCHEMAS = {
    list_events: { required: [], properties: { calendarId: S("string"), endTime: S("string"), eventType: S("array"), eventTypeFilter: S("array"), fullText: S("string"), orderBy: S("string"), pageSize: S("integer"), pageToken: S("string"), startTime: S("string"), timeZone: S("string") } },
    create_event: { required: ["summary", "startTime", "endTime"], properties: { addGoogleMeetUrl: S("boolean"), allDay: S("boolean"), attachments: S("array"), attendeeEmails: S("array"), attendees: S("array"), availability: S("string", { enum: AVAIL }), calendarId: S("string"), colorId: S("string"), description: S("string"), endTime: S("string"), eventType: S("string", { enum: EVTYPE }), googleMeetUrl: S("string"), guestPermissions: S("object"), location: S("string"), notificationLevel: S("string", { enum: NOTIF }), overrideReminders: reminders, recurrenceData: S("array"), startTime: S("string"), summary: S("string"), timeZone: S("string"), useDefaultReminders: S("boolean"), visibility: S("string"), workingLocationProperties: S("object") } },
    update_event: { required: ["eventId"], properties: { addGoogleMeetUrl: S("boolean"), addedAttachments: S("array"), addedAttendeeEmails: S("array"), addedAttendees: S("array"), allDay: S("boolean"), availability: S("string", { enum: AVAIL }), calendarId: S("string"), colorId: S("string"), description: S("string"), endTime: S("string"), eventId: S("string"), googleMeetUrl: S("string"), guestPermissions: S("object"), location: S("string"), notificationLevel: S("string", { enum: NOTIF }), overrideReminders: reminders, removedAttachmentFileUrls: S("array"), removedAttendeeEmails: S("array"), startTime: S("string"), summary: S("string"), timeZone: S("string"), useDefaultReminders: S("boolean"), visibility: S("string") } },
    delete_event: { required: ["eventId"], properties: { calendarId: S("string"), eventId: S("string"), notificationLevel: S("string", { enum: NOTIF }) } },
    list_calendars: { required: [], properties: { pageSize: S("integer"), pageToken: S("string") } },
  };
  const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
  function validate(tool, args) {
    const sc = SCHEMAS[tool]; if (!sc) throw { code: "tool_unavailable", message: "unknown tool " + tool };
    if (!args || typeof args !== "object" || Array.isArray(args)) throw { code: "bad_request", message: "arguments must be an object" };
    for (const r of sc.required) if (args[r] === undefined) throw { code: "bad_request", message: `${tool}: missing required ${r}` };
    for (const [k, v] of Object.entries(args)) {
      const p = sc.properties[k]; if (!p) throw { code: "bad_request", message: `${tool}: unknown argument ${k}` };
      const ok = p.type === "integer" ? Number.isInteger(v) : p.type === "array" ? Array.isArray(v) : p.type === "object" ? v && typeof v === "object" && !Array.isArray(v) : typeof v === p.type;
      if (!ok) throw { code: "bad_request", message: `${tool}: ${k} must be ${p.type}` };
      if (p.enum && !p.enum.includes(v)) throw { code: "bad_request", message: `${tool}: ${k} must be one of ${p.enum.join(", ")}` };
      if (p.items && p.items.required) v.forEach(x => p.items.required.forEach(r => { if (x[r] === undefined) throw { code: "bad_request", message: `${tool}: ${k}[].${r} required` }; }));
      if ((k === "startTime" || k === "endTime") && !ISO_LOCAL.test(v)) throw { code: "bad_request", message: `${tool}: ${k} must be local ISO 8601 without offset (got ${v})` };
    }
  }
  function createFakeGcal(opts) {
    opts = opts || {};
    let clock = opts.now || Date.parse("2026-11-16T10:00:00Z"); const tick = () => (clock += 1000);
    const events = new Map(); const calls = []; let n = 0;
    const toRes = e => {
      const allDay = !!e.allDay;
      return { id: e.id, summary: e.summary, description: e.description || "", status: "confirmed", htmlLink: "https://calendar.google.com/event?eid=" + e.id, updated: new Date(e.updated).toISOString(),
        start: allDay ? { date: e.startTime.slice(0, 10) } : { dateTime: e.startTime }, end: allDay ? { date: e.endTime.slice(0, 10) } : { dateTime: e.endTime }, calendarId: e.calendarId || "primary" };
    };
    const mcp = {
      async describeTool(server, tool) { if (server !== "Google Calendar") throw { code: "server_not_found" }; return { inputSchema: Object.assign({ type: "object" }, SCHEMAS[tool]) }; },
      async callTool(server, tool, args) {
        calls.push({ server, tool, args: JSON.parse(JSON.stringify(args || {})) });
        if (server !== "Google Calendar") throw { code: "server_not_found", message: "no such connector" };
        if (opts.fail && opts.fail(tool, args)) throw opts.fail(tool, args);
        validate(tool, args);
        const cal = args.calendarId || "primary";
        if (tool === "list_events") {
          const lo = args.startTime || "0000", hi = args.endTime || "9999";
          const list = [...events.values()].filter(e => (e.calendarId || "primary") === cal && e.endTime >= lo && e.startTime <= hi).sort((a, b) => a.startTime.localeCompare(b.startTime));
          return { payload: { events: list.map(toRes) } };
        }
        if (tool === "create_event") { const id = "ev" + (++n) + "x" + Math.random().toString(36).slice(2, 6); const e = Object.assign({ id, calendarId: cal, updated: tick() }, args); events.set(id, e); return { payload: toRes(e) }; }
        if (tool === "update_event") {
          const e = events.get(args.eventId); if (!e || (e.calendarId || "primary") !== cal) throw { code: "tool_error", message: "Not Found" };
          const patch = Object.assign({}, args); delete patch.eventId; delete patch.notificationLevel;
          if (patch.startTime && !patch.endTime && e.endTime) { const d = Date.parse(e.endTime) - Date.parse(e.startTime); patch.endTime = new Date(Date.parse(patch.startTime) + d).toISOString().slice(0, 19); }
          Object.assign(e, patch, { updated: tick() }); return { payload: toRes(e) };
        }
        if (tool === "delete_event") { if (!events.delete(args.eventId)) throw { code: "tool_error", message: "Not Found" }; return { payload: {} }; }
        if (tool === "list_calendars") return { payload: { calendars: [{ id: "primary", summary: "Me" }] } };
        throw { code: "tool_unavailable" };
      },
    };
    return {
      mcp, events, calls, SCHEMAS,
      /** Simulate an edit made in Google Calendar (bumps `updated`). */
      edit(id, patch) { const e = events.get(id); Object.assign(e, patch, { updated: tick() + 60000 }); clock += 60000; return e; },
      add(e) { const id = "ext" + (++n); events.set(id, Object.assign({ id, calendarId: "primary", updated: tick(), description: "" }, e)); return id; },
      remove(id) { events.delete(id); },
      setNow(ms) { clock = ms; },
    };
  }
  if (typeof module !== "undefined" && module.exports) module.exports = createFakeGcal; else root.createFakeGcal = createFakeGcal;
})(typeof globalThis !== "undefined" ? globalThis : this);
