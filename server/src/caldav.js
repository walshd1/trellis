"use strict";
/**
 * Minimal CalDAV server for Trellis tasks (RFC 4791 VTODO subset + RFC 6578 sync-collection), so Apple Reminders,
 * Thunderbird, DAVx5 / Tasks.org, jtx Board and other CalDAV task clients can read and edit Trellis tasks.
 *
 *   /.well-known/caldav            → 301 /dav/
 *   /dav/                          root (current-user-principal)
 *   /dav/principal/                principal (calendar-home-set)
 *   /dav/calendars/                calendar home: one VTODO collection per live, non-archived project plus
 *   /dav/calendars/inbox/          "Trellis" (tasks without a project)
 *   /dav/calendars/<id>/<name>.ics one task as a VCALENDAR with a single VTODO
 *
 * Methods: OPTIONS, PROPFIND (Depth 0/1), PROPPATCH (collection name/colour), REPORT (calendar-query, calendar-multiget,
 * sync-collection), GET/HEAD, PUT (If-Match / If-None-Match), DELETE (soft delete), MKCALENDAR / MKCOL (new project).
 * Auth is done by app.js (Basic with a sync token as the password, or Bearer). Each token is its own namespace.
 *
 * Mapping (task ↔ VTODO): title↔SUMMARY, notes↔DESCRIPTION, start↔DTSTART, due↔DUE (date-only stays VALUE=DATE, times are
 * floating local time), done↔STATUS:COMPLETED + COMPLETED, cancelled↔STATUS:CANCELLED, percent↔PERCENT-COMPLETE,
 * priority 0–5↔PRIORITY 0/9/5/3/2/1, tags↔CATEGORIES (contexts as "@ctx"), recurrence↔RRULE, location↔LOCATION,
 * reminders↔VALARM (relative to DUE/DTSTART or absolute), parent task↔RELATED-TO;RELTYPE=PARENT. Unknown properties a
 * client sends (X-APPLE-SORT-ORDER, CLASS …) are kept and sent back. Completing a repeating task follows Trellis's
 * recurrence rules (the next occurrence appears as a new resource on the next sync).
 */
const I = require("./ical");
const T = require("./trellis");
const { etagOf } = require("./store");
const { readBody, send, HttpError } = require("./http-util");
const { SKEW_MS } = require("./merge");

const BASE = "/dav";
const NS = { d: "DAV:", c: "urn:ietf:params:xml:ns:caldav", cs: "http://calendarserver.org/ns/", ic: "http://apple.com/ns/ical/" };
const PREFIX_OF = Object.fromEntries(Object.entries(NS).map(([k, v]) => [v, k]));
const INBOX = "inbox";
const DONE_WINDOW_MS = 60 * 864e5;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._@~+-]{0,190}$/;
const KNOWN = new Set(["UID", "DTSTAMP", "CREATED", "LAST-MODIFIED", "SUMMARY", "DESCRIPTION", "DTSTART", "DUE", "DURATION", "STATUS", "COMPLETED", "PERCENT-COMPLETE", "PRIORITY", "CATEGORIES", "RRULE", "RELATED-TO", "LOCATION", "SEQUENCE", "X-TRELLIS-START"]);

const xmlEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnesc = s => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/* ---------------- task ↔ VTODO ---------------- */
const PRIO_OUT = [0, 9, 5, 3, 2, 1];
const prioIn = p => { p = parseInt(p, 10); if (!(p > 0)) return 0; return p === 1 ? 5 : p === 2 ? 4 : p <= 4 ? 3 : p === 5 ? 2 : 1; };
const uidOf = t => (t.ext && t.ext.caldav && t.ext.caldav.uid) || `${t.id}@trellis`;
const nameOf = t => (t.ext && t.ext.caldav && t.ext.caldav.name) || t.id;

/** One content line (not folded yet). */
const line = (name, value, params = "") => `${name}${params}:${value}`;
const isDone = t => t.status === "done" || t.status === "archived";

/** DTSTART and DUE. RFC 5545: they must share a value type and DTSTART must not be after DUE; otherwise the start is kept
 *  in a property of our own. */
function dateLines(t) {
  const L = [], st = I.fromTrellis(t.start), du = I.fromTrellis(t.due);
  const startOk = st && (!du || ((t.start.length === 10) === (t.due.length === 10) && t.start <= t.due));
  if (startOk) L.push(line("DTSTART", st.value, st.params));
  else if (st) L.push(line("X-TRELLIS-START", t.start));
  if (du) L.push(line("DUE", du.value, du.params));
  return L;
}
/** STATUS, COMPLETED and PERCENT-COMPLETE. */
function stateLines(t) {
  const done = isDone(t), begun = (t.percent || 0) > 0;
  const L = [line("STATUS", t.cancelled ? "CANCELLED" : done ? "COMPLETED" : begun ? "IN-PROCESS" : "NEEDS-ACTION")];
  if (done && t.completedAt) L.push(line("COMPLETED", I.utcStamp(t.completedAt)));
  if (done) L.push(line("PERCENT-COMPLETE", "100")); else if (begun) L.push(line("PERCENT-COMPLETE", String(Math.round(t.percent))));
  return L;
}
/** PRIORITY, CATEGORIES (tags, and contexts as "@ctx") and RRULE. */
function planningLines(t) {
  const L = [];
  if (t.priority) L.push(line("PRIORITY", String(PRIO_OUT[t.priority] || 0)));
  const cats = [...(t.tags || []), ...(t.contexts || []).map(c => "@" + c)];
  if (cats.length) L.push(line("CATEGORIES", cats.map(I.escText).join(",")));
  const rr = t.recurrence ? T.Recur.toRRule(t.recurrence) : null;
  if (rr) L.push(line("RRULE", rr));
  return L;
}
/** The parent task as RELATED-TO (none when it is not in the library). */
function parentLines(t, s) {
  const parent = (t.relations || []).find(r => r.kind === "parenttask" && s.tasks && s.tasks[r.taskId]);
  return parent ? [line("RELATED-TO", I.escText(uidOf(s.tasks[parent.taskId])), ";RELTYPE=PARENT")] : [];
}
/** The properties a client sent that Trellis has no field for, as they came. */
function keptLines(t) {
  const extra = t.ext && t.ext.caldav && Array.isArray(t.ext.caldav.extra) ? t.ext.caldav.extra : [];
  return extra.filter(raw => typeof raw === "string" && /^[A-Z][A-Z0-9-]*[;:]/i.test(raw));
}
/** A reminder's TRIGGER line: a UTC time, or a duration before the due or start date; null when it has neither. */
function triggerLine(r) {
  if (r.type === "abs" && typeof r.at === "string" && r.at.length > 10) {
    const d = new Date(+r.at.slice(0, 4), +r.at.slice(5, 7) - 1, +r.at.slice(8, 10), +r.at.slice(11, 13), +r.at.slice(14, 16));
    return line("TRIGGER", I.utcStamp(d.getTime()), ";VALUE=DATE-TIME");
  }
  if (r.type === "rel" && typeof r.offsetMin === "number") return line("TRIGGER", I.minToDuration(r.offsetMin), `;RELATED=${r.anchor === "start" ? "START" : "END"}`);
  return null;
}
/** A reminder as a VALARM. */
function alarmLines(t, r) {
  const trigger = triggerLine(r);
  return trigger ? ["BEGIN:VALARM", "ACTION:DISPLAY", line("DESCRIPTION", I.escText(t.title || "Reminder")), trigger, line("X-TRELLIS-REMINDER-ID", I.escText(r.id || "")), "END:VALARM"] : [];
}
/** A task as a VCALENDAR with one VTODO. s: the library, for the parent task's UID. */
function taskToIcs(t, s) {
  const changed = I.utcStamp(t.updatedAt || t.createdAt || 0);
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Trellis//Trellis CalDAV//EN", "CALSCALE:GREGORIAN", "BEGIN:VTODO", line("UID", I.escText(uidOf(t))), line("DTSTAMP", changed)];
  if (t.createdAt) L.push(line("CREATED", I.utcStamp(t.createdAt)));
  L.push(line("LAST-MODIFIED", changed), line("SUMMARY", I.escText(t.title || "Untitled")));
  if (t.notes) L.push(line("DESCRIPTION", I.escText(t.notes)));
  if (t.location) L.push(line("LOCATION", I.escText(t.location)));
  const rest = [dateLines(t), stateLines(t), planningLines(t), parentLines(t, s), keptLines(t), (t.reminders || []).flatMap(r => alarmLines(t, r)), ["END:VTODO", "END:VCALENDAR"]];
  return L.concat(...rest).map(I.fold).join("\r\n") + "\r\n";
}

/** Parse a client VCALENDAR body into task fields. Throws 400/415-style HttpErrors on bad input. */
function icsToFields(text, nowMs) {
  const root = I.parse(text);
  const cal = I.find(root, "VCALENDAR");
  if (!cal) throw new HttpError(400, "body is not an iCalendar object");
  const todo = cal.children.find(c => c.name === "VTODO");
  if (!todo) throw new HttpError(403, "only VTODO components are supported", { precondition: "supported-calendar-component" });
  const P = n => I.prop(todo, n);
  const txt = n => (P(n) ? I.unescText(P(n).value) : null);
  const f = {};
  const title = (txt("SUMMARY") || "").replace(/\s+/g, " ").trim();
  f.title = (title || "Untitled").slice(0, 500);
  f.notes = (txt("DESCRIPTION") || "").slice(0, 100000);
  f.location = txt("LOCATION") || "";
  let start = I.toTrellis(P("DTSTART"));
  if (!start && P("X-TRELLIS-START")) { const v = P("X-TRELLIS-START").value.trim(); if (I.realWhen(v)) start = v; } // a real date only (fuzz target ical)
  let due = I.toTrellis(P("DUE"));
  if (!due && start && P("DURATION")) {
    const m = I.durationMin(P("DURATION").value);
    // a duration that runs the time past year 9999 (or out of Date range: "P99999999999999999999W") gives no due date rather
    // than "NaN-NaN-NaN" (fuzz target ical)
    if (m !== null && start.length > 10) {
      const d = new Date(2000, 0, 1);
      d.setFullYear(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)); d.setHours(+start.slice(11, 13), +start.slice(14, 16) + m);
      if (d.getFullYear() >= 0 && d.getFullYear() <= 9999) due = I.localStr(d);
    }
  }
  f.start = start; f.due = due;
  const status = (P("STATUS") ? P("STATUS").value : "").trim().toUpperCase();
  f._completed = status === "COMPLETED" || (!!P("COMPLETED") && status !== "NEEDS-ACTION" && status !== "IN-PROCESS");
  f._completedAt = P("COMPLETED") ? I.parseUtc(P("COMPLETED").value) : null;
  f.cancelled = status === "CANCELLED";
  const pc = P("PERCENT-COMPLETE") ? parseInt(P("PERCENT-COMPLETE").value, 10) : 0;
  f.percent = Number.isFinite(pc) ? Math.max(0, Math.min(100, pc)) : 0;
  if (f._completed) f.percent = 100;
  f.priority = prioIn(P("PRIORITY") && P("PRIORITY").value);
  const cats = I.props(todo, "CATEGORIES").flatMap(p => p.value.split(/(?<!\\),/)).map(x => I.unescText(x).trim()).filter(Boolean);
  f.tags = [...new Set(cats.filter(c => !c.startsWith("@")).map(c => c.toLowerCase().replace(/^#/, "").replace(/\s+/g, "-")))];
  f.contexts = [...new Set(cats.filter(c => c.startsWith("@")).map(c => c.slice(1).toLowerCase()).filter(Boolean))];
  f.recurrence = P("RRULE") ? T.Recur.fromRRule(P("RRULE").value) : null;
  if (f.recurrence && !f.recurrence.ends) f.recurrence.ends = { type: "never" };
  const rel = I.props(todo, "RELATED-TO").find(p => !p.params.RELTYPE || p.params.RELTYPE.toUpperCase() === "PARENT");
  f._parentUid = rel ? I.unescText(rel.value).trim() : null;
  f._uid = P("UID") ? I.unescText(P("UID").value).trim().slice(0, 300) : null;
  const lm = P("LAST-MODIFIED") ? I.parseUtc(P("LAST-MODIFIED").value) : null;
  f._lastModified = lm && lm <= nowMs + 5 * 60000 ? lm : null;
  // VALARMs → reminders
  f.reminders = [];
  for (const a of todo.children.filter(c => c.name === "VALARM")) {
    const tr = I.prop(a, "TRIGGER"); if (!tr) continue;
    const idp = I.prop(a, "X-TRELLIS-REMINDER-ID");
    const id = (idp && idp.value) || T.newId();
    if (tr.params.VALUE === "DATE-TIME") { const at = I.toTrellis(tr); if (at && at.length > 10) f.reminders.push({ id, type: "abs", at }); }
    else { const m = I.durationMin(tr.value); if (m !== null && m <= 0) f.reminders.push({ id, type: "rel", anchor: (tr.params.RELATED || "").toUpperCase() === "START" ? "start" : "due", offsetMin: m }); }
  }
  // Unknown properties are kept verbatim (size-limited) and sent back on GET.
  let size = 0; f._extra = [];
  for (const p of todo.props) {
    if (KNOWN.has(p.name) || p.name.startsWith("X-TRELLIS-")) continue;
    size += p.raw.length; if (size > 8000) break;
    f._extra.push(p.raw);
  }
  return f;
}

/** The task fields of a received VTODO (icsToFields), for a task of project projectId. */
function fieldsToProps(f, projectId) {
  return { title: f.title, notes: f.notes, location: f.location, start: f.start, due: f.due, cancelled: f.cancelled, percent: f.percent, priority: f.priority, tags: f.tags, contexts: f.contexts, recurrence: f.recurrence, reminders: f.reminders, projectId };
}

/* ---------------- XML request parsing ---------------- */
/** Requested properties inside the first DAV:prop element: [{ns, name}]. Namespaces are resolved with XML scoping: a prefix
 *  (or the default namespace) declared on an element applies to that element and its children only, so a body that
 *  re-declares `d:` on one child element resolves that child under its own declaration. */
/** xml without comments and processing instructions, by indexOf (a lazy <!--[\s\S]*?--> regex is quadratic on a body of
 *  many "<!--" with no end); an unclosed one drops the rest. */
function stripMarkup(xml) {
  let out = "", i = 0;
  for (;;) {
    const c = xml.indexOf("<!--", i), q = xml.indexOf("<?", i);
    const at = c < 0 ? q : q < 0 ? c : Math.min(c, q);
    if (at < 0) return out + xml.slice(i);
    out += xml.slice(i, at);
    const end = xml.indexOf(at === c ? "-->" : "?>", at + 2);
    if (end < 0) return out;
    i = end + (at === c ? 3 : 2);
  }
}
function requestedProps(xml) {
  // [^<>]: a tag never contains "<", so a body of "<a <a <a …" fails each start at once (linear)
  const tokens = stripMarkup(String(xml)).match(/<\/?(?:[\w.-]+:)?[\w.-]+(?:\s[^<>]*?)?\/?>/g) || [];
  const stack = [{}]; // namespace scopes
  const resolve = (pre, scope) => (pre ? scope[pre] : scope[""]);
  let inProp = -1; const out = [];
  for (const tok of tokens) {
    if (tok.startsWith("</")) {
      stack.pop();
      if (inProp >= 0 && stack.length - 1 < inProp) return out; // left the <prop> element
      continue;
    }
    const selfClose = tok.endsWith("/>");
    const mm = /^<(?:([\w.-]+):)?([\w.-]+)/.exec(tok); if (!mm) continue;
    const scope = Object.assign({}, stack[stack.length - 1]);
    const re = /xmlns(?::([\w.-]+))?\s*=\s*["']([^"']*)["']/g; let x;
    while ((x = re.exec(tok))) scope[x[1] || ""] = x[2];
    const ns = resolve(mm[1], scope);
    const depth = stack.length; // depth of this element (1 = root)
    if (inProp < 0 && mm[2] === "prop" && (ns === "DAV:" || ns === undefined)) { inProp = depth; if (selfClose) return out; stack.push(scope); continue; }
    if (inProp >= 0 && depth === inProp + 1) out.push({ ns: ns === undefined ? "DAV:" : ns, name: mm[2] });
    if (!selfClose) stack.push(scope);
  }
  return inProp >= 0 ? out : null;
}
const reportType = xml => { const m = /<(?:[\w.-]+:)?(calendar-query|calendar-multiget|sync-collection|principal-property-search|expand-property|free-busy-query|principal-search-property-set)\b/.exec(xml); return m ? m[1] : null; };
const hrefs = xml => [...xml.matchAll(/<(?:[\w.-]+:)?href>([^<]*)<\/(?:[\w.-]+:)?href>/g)].map(m => m[1].trim()).filter(Boolean).map(xmlUnesc); // trimmed in code: \s*…\s* around a lazy run backtracks quadratically
const syncToken = xml => { const m = /<(?:[\w.-]+:)?sync-token>([^<]*)<\/(?:[\w.-]+:)?sync-token>/.exec(xml); return m ? xmlUnesc(m[1].trim()) : null; };
// [^<>] (not [^>]): each attempt stops at the next "<", so a body of "<prop-filter " repeated stays linear
const wantsOnlyOpen = xml => /<(?:[\w.-]+:)?prop-filter[^<>]*name=["']COMPLETED["'][^<>]*>\s*<(?:[\w.-]+:)?is-not-defined\s*\/>/i.test(xml)
  || /<(?:[\w.-]+:)?prop-filter[^<>]*name=["']STATUS["'][^<>]*>\s*<(?:[\w.-]+:)?text-match[^<>]*negate-condition=["']yes["'][^<>]*>\s*COMPLETED/i.test(xml);
const eventOnly = xml => /<(?:[\w.-]+:)?comp-filter[^<>]*name=["']VEVENT["']/i.test(xml) && !/name=["']VTODO["']/i.test(xml);

/* ---------------- multistatus builder ---------------- */
function propXml(ns, name, inner) {
  const pre = PREFIX_OF[ns];
  if (pre) return inner === null || inner === undefined || inner === "" ? `<${pre}:${name}/>` : `<${pre}:${name}>${inner}</${pre}:${name}>`;
  return inner ? `<x:${name} xmlns:x="${xmlEsc(ns)}">${inner}</x:${name}>` : `<x:${name} xmlns:x="${xmlEsc(ns)}"/>`;
}
function responseXml(href, found, missing) {
  let h = `<d:response><d:href>${xmlEsc(href)}</d:href>`;
  if (found.length) h += `<d:propstat><d:prop>${found.join("")}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>`;
  if (missing.length) h += `<d:propstat><d:prop>${missing.join("")}</d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>`;
  return h + `</d:response>`;
}
const statusXml = (href, code, text) => `<d:response><d:href>${xmlEsc(href)}</d:href><d:status>HTTP/1.1 ${code} ${text}</d:status></d:response>`;
const multistatus = (body, extra = "") => `<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus xmlns:d="DAV:" xmlns:c="${NS.c}" xmlns:cs="${NS.cs}" xmlns:ic="${NS.ic}">${body}${extra}</d:multistatus>`;

const DAV_LEVEL = "1, 2, 3, calendar-access, extended-mkcol";
const METHODS = "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT, MKCALENDAR, MKCOL";
const davError = name => `<?xml version="1.0" encoding="utf-8"?><d:error xmlns:d="DAV:"><d:${name}/></d:error>`;
/** The ETags of an If-Match or If-None-Match header (a weak one compares like a strong one). */
const etagList = h => String(h).split(",").map(x => x.trim().replace(/^W\//, ""));
/** The display name and colour a MKCALENDAR or PROPPATCH body sets (regular expression matches, or null). */
const sentName = xml => /<(?:[\w.-]+:)?displayname>([^<]*)</.exec(xml);
const sentColor = xml => /<(?:[\w.-]+:)?calendar-color[^<>]*>([^<]*)</.exec(xml); // [^<>]: linear (see requestedProps)
/** The item name in an address of a calendar-multiget, or null (not an item, or a malformed one: answered 404, not a 500). */
function itemNameIn(h) {
  const path = (() => { try { return new URL(h, "http://x").pathname; } catch { return h; } })();
  const m = /\/([^/]+)\.ics$/.exec(path); if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}
/** The path below /dav in its decoded parts. */
const segmentsOf = pathname => pathname.slice(BASE.length).split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { throw new HttpError(400, "bad path"); } });
/** The handler of a method in a table of handlers, or null. */
const methodIn = (table, method) => (Object.hasOwn(table, method) ? table[method] : null);

function createCalDav(service, config, clock = () => new Date()) {
  /* ---------- model helpers over a snapshot ---------- */
  const isMember = (t, cid, nowMs) => {
    if (!t || t.deletedAt) return false;
    if ((t.projectId || INBOX) !== cid) return false;
    if (t.status === "archived" || t.status === "reference") return false;
    if (t.status === "done" && t.completedAt && nowMs - t.completedAt > DONE_WINDOW_MS) return false;
    return true;
  };
  const liveProject = (s, id) => { const p = s.projects && Object.hasOwn(s.projects, id) ? s.projects[id] : null; return p && !p.deletedAt && p.status !== "archived" ? p : null; };
  function collections(s) {
    const list = [{ id: INBOX, name: "Trellis", color: null, order: -1 }];
    for (const p of Object.values(s.projects || {})) if (!p.deletedAt && p.status !== "archived") list.push({ id: p.id, name: p.name || "Project", color: p.color || null, order: p.createdAt || 0, project: p });
    return list;
  }
  function members(s, cid) {
    const nowMs = clock().getTime();
    if (cid !== INBOX && !liveProject(s, cid)) return [];
    return Object.values(s.tasks || {}).filter(t => isMember(t, cid, nowMs));
  }
  function collection(s, cid) { return collections(s).find(c => c.id === cid) || null; }
  const itemHref = (cid, t) => `${BASE}/calendars/${encodeURIComponent(cid)}/${encodeURIComponent(nameOf(t))}.ics`;
  const collHref = cid => `${BASE}/calendars/${encodeURIComponent(cid)}/`;
  function findByName(s, name) {
    const all = Object.values(s.tasks || {});
    return all.find(t => t.ext && t.ext.caldav && t.ext.caldav.name === name && !t.deletedAt) || (Object.hasOwn(s.tasks || {}, name) && !s.tasks[name].deletedAt ? s.tasks[name] : null);
  }
  /* sync-token = the latest change time, never later than the server's now (wave 11, red team SRV2-01): savedAt and record
     times come from clients, and a token dated years ahead made every CalDAV client that cached it miss every later change.
     The merge clamps those times on the way in; the cap here also covers data stored before that. A token later than
     now + SKEW_MS can't be one this server issued, so it is answered with DAV:valid-sync-token (the client resyncs fully). */
  const tnum = v => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v ? Date.parse(v) || 0 : 0);
  function lastChange(s) {
    let m = tnum(s.savedAt);
    for (const t of Object.values(s.tasks || {})) if (t) m = Math.max(m, tnum(t.updatedAt), tnum(t.deletedAt));
    for (const p of Object.values(s.projects || {})) if (p) m = Math.max(m, tnum(p.updatedAt));
    return Math.min(m, clock().getTime());
  }
  const tokenFor = s => `https://trellis.invalid/sync/${lastChange(s)}`;
  function ctag(s, cid) {
    const c = collection(s, cid);
    return etagOf(JSON.stringify([c && c.name, c && c.color, members(s, cid).map(t => [t.id, t.updatedAt, t.status]).sort()]));
  }

  /* ---------- property values ---------- */
  function collProps(s, c) {
    return {
      [`${NS.d}|resourcetype`]: `<d:collection/><c:calendar/>`,
      [`${NS.d}|displayname`]: xmlEsc(c.name),
      [`${NS.c}|calendar-description`]: xmlEsc(c.id === INBOX ? "Trellis tasks without a project" : `Trellis project ${c.name}`),
      [`${NS.c}|supported-calendar-component-set`]: `<c:comp name="VTODO"/>`,
      [`${NS.c}|supported-calendar-data`]: `<c:calendar-data content-type="text/calendar" version="2.0"/>`,
      [`${NS.cs}|getctag`]: xmlEsc(ctag(s, c.id)),
      [`${NS.d}|sync-token`]: xmlEsc(tokenFor(s)),
      [`${NS.ic}|calendar-color`]: c.color ? xmlEsc(c.color) : null,
      [`${NS.ic}|calendar-order`]: String(collections(s).indexOf(c) + 1),
      [`${NS.d}|current-user-privilege-set`]: `<d:privilege><d:read/></d:privilege><d:privilege><d:write/></d:privilege><d:privilege><d:write-content/></d:privilege><d:privilege><d:bind/></d:privilege><d:privilege><d:unbind/></d:privilege><d:privilege><d:write-properties/></d:privilege><d:privilege><d:all/></d:privilege>`,
      [`${NS.d}|owner`]: `<d:href>${BASE}/principal/</d:href>`,
      [`${NS.d}|current-user-principal`]: `<d:href>${BASE}/principal/</d:href>`,
      [`${NS.d}|supported-report-set`]: ["calendar-query", "calendar-multiget"].map(r => `<d:supported-report><d:report><c:${r}/></d:report></d:supported-report>`).join("") + `<d:supported-report><d:report><d:sync-collection/></d:report></d:supported-report>`,
      [`${NS.c}|max-resource-size`]: String(config.maxJsonBody || 2097152),
    };
  }
  function itemProps(s, t, withData) {
    const ics = taskToIcs(t, s);
    const o = {
      [`${NS.d}|getetag`]: xmlEsc(etagOf(ics)),
      [`${NS.d}|getcontenttype`]: "text/calendar; charset=utf-8; component=vtodo",
      [`${NS.d}|resourcetype`]: "",
      [`${NS.d}|getcontentlength`]: String(Buffer.byteLength(ics)),
      [`${NS.d}|getlastmodified`]: new Date(t.updatedAt || t.createdAt || 0).toUTCString(),
      [`${NS.d}|displayname`]: xmlEsc(t.title || ""),
    };
    if (withData) o[`${NS.c}|calendar-data`] = xmlEsc(ics);
    return o;
  }
  const principalProps = () => ({
    [`${NS.d}|resourcetype`]: `<d:principal/><d:collection/>`,
    [`${NS.d}|displayname`]: "Trellis",
    [`${NS.d}|current-user-principal`]: `<d:href>${BASE}/principal/</d:href>`,
    [`${NS.d}|principal-URL`]: `<d:href>${BASE}/principal/</d:href>`,
    [`${NS.d}|principal-collection-set`]: `<d:href>${BASE}/principal/</d:href>`,
    [`${NS.c}|calendar-home-set`]: `<d:href>${BASE}/calendars/</d:href>`,
    [`${NS.c}|calendar-user-address-set`]: `<d:href>${BASE}/principal/</d:href>`,
    [`${NS.d}|owner`]: `<d:href>${BASE}/principal/</d:href>`,
    [`${NS.d}|current-user-privilege-set`]: `<d:privilege><d:read/></d:privilege><d:privilege><d:all/></d:privilege>`,
    [`${NS.d}|supported-report-set`]: "",
  });
  const homeProps = () => Object.assign(principalProps(), { [`${NS.d}|resourcetype`]: `<d:collection/>`, [`${NS.d}|displayname`]: "Trellis calendars" });
  const rootProps = () => Object.assign(principalProps(), { [`${NS.d}|resourcetype`]: `<d:collection/>`, [`${NS.d}|displayname`]: "Trellis CalDAV" });

  function pick(values, wanted, allprop) {
    const found = [], missing = [];
    if (allprop) { for (const [k, v] of Object.entries(values)) { if (v === null) continue; const [ns, name] = k.split("|"); if (name === "calendar-data") continue; found.push(propXml(ns, name, v)); } return { found, missing }; }
    for (const w of wanted) {
      const k = `${w.ns}|${w.name}`;
      if (Object.hasOwn(values, k) && values[k] !== null) found.push(propXml(w.ns, w.name, values[k]));
      else missing.push(propXml(w.ns, w.name, ""));
    }
    return { found, missing };
  }
  const respond = (href, values, wanted, allprop) => { const { found, missing } = pick(values, wanted, allprop); return responseXml(href, found, missing); };

  /* ---------- request handling ----------
     Every handler below gets q = {req, res, ns, method, segs, cid (the collection's id), name (the item's)}. */
  const notFound = () => new HttpError(404, "not found");
  const notAllowed = () => new HttpError(405, "method not allowed");
  const xmlOut = (q, status, body) => send(q.res, status, body, { "Content-Type": "application/xml; charset=utf-8", DAV: DAV_LEVEL });
  const readXml = async q => (await readBody(q.req, config.maxJsonBody)).toString("utf8");
  const plainOf = async q => (await service.getPlain(q.ns)).snapshot;
  /** A PROPFIND body → respondAs(href, values): the response for one address with the properties it asks for. */
  function propfindReader(xml) {
    const wanted = requestedProps(xml);
    return { wanted, respondAs: (href, values) => respond(href, values, wanted || [], !wanted) };
  }

  /* ----- root, principal, home ----- */
  const ENTRY = {
    GET: q => send(q.res, 200, "Trellis CalDAV: add this server to a CalDAV client with your sync token as the password.\n", { "Content-Type": "text/plain; charset=utf-8", DAV: DAV_LEVEL }),
    HEAD: q => ENTRY.GET(q),
    async REPORT(q) { await readXml(q); return xmlOut(q, 207, multistatus("")); },
    async PROPFIND(q) {
      const { respondAs } = propfindReader(await readXml(q));
      const [which] = q.segs; // none: the root
      let body = respondAs(which ? `${BASE}/${which}/` : `${BASE}/`, !which ? rootProps() : which === "principal" ? principalProps() : homeProps());
      if (which === "calendars" && String(q.req.headers.depth ?? "1") !== "0") {
        const s = await plainOf(q);
        for (const c of collections(s)) body += respondAs(collHref(c.id), collProps(s, c));
      }
      return xmlOut(q, 207, multistatus(body));
    },
  };

  /* ----- collection ----- */
  /** MKCALENDAR / MKCOL: a new project whose id is the collection's name. */
  async function makeCollection(q) {
    const xml = await readXml(q), { cid } = q;
    const dn = sentName(xml), color = sentColor(xml);
    const r = await service.mutate(q.ns, (s, now) => {
      if (cid === INBOX || (s.projects && s.projects[cid])) return { __noWrite: true, value: { exists: true } };
      const pr = T.createProject(s, { name: (dn && xmlUnesc(dn[1]).trim()) || cid }, now);
      delete s.projects[pr.id]; pr.id = cid; if (color && /^#[0-9a-f]{6}/i.test(color[1])) pr.color = color[1].slice(0, 7); s.projects[cid] = pr;
      return { exists: false };
    });
    if (r.exists) return xmlOut(q, 405, davError("resource-must-be-null"));
    return send(q.res, 201, "", { DAV: DAV_LEVEL });
  }
  /** PROPPATCH: a project's name and colour. */
  async function patchCollection(q) {
    const xml = await readXml(q), { cid } = q;
    const dn = sentName(xml), color = sentColor(xml);
    const ok = [], denied = [];
    await service.mutate(q.ns, (s, now) => {
      const pr = cid !== INBOX && liveProject(s, cid);
      if (!pr && cid !== INBOX) throw new HttpError(404, "calendar not found");
      const name = dn ? xmlUnesc(dn[1]).trim() : "", hex = color ? color[1].trim() : "";
      if (dn) { const can = pr && name; if (can) pr.name = name.slice(0, 300); (can ? ok : denied).push(propXml(NS.d, "displayname", "")); }
      if (color) { const can = pr && /^#[0-9a-f]{6}/i.test(hex); if (can) pr.color = hex.slice(0, 7); (can ? ok : denied).push(propXml(NS.ic, "calendar-color", "")); }
      if (pr && ok.length) pr.updatedAt = now.getTime();
      return ok.length ? {} : { __noWrite: true, value: {} };
    });
    let body = `<d:response><d:href>${xmlEsc(collHref(cid))}</d:href>`;
    if (ok.length) body += `<d:propstat><d:prop>${ok.join("")}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>`;
    if (denied.length) body += `<d:propstat><d:prop>${denied.join("")}</d:prop><d:status>HTTP/1.1 403 Forbidden</d:status></d:propstat>`;
    return xmlOut(q, 207, multistatus(body + `</d:response>`));
  }

  /* The reports of a collection: (q, {xml, s, respondItem(href, task)}) → the answer. */
  const REPORTS = {
    "calendar-query"(q, { xml, s, respondItem }) {
      if (eventOnly(xml)) return xmlOut(q, 207, multistatus(""));
      const open = wantsOnlyOpen(xml);
      const list = members(s, q.cid).filter(t => !open || !isDone(t));
      return xmlOut(q, 207, multistatus(list.map(t => respondItem(itemHref(q.cid, t), t)).join("")));
    },
    "calendar-multiget"(q, { xml, s, respondItem }) {
      let body = "";
      for (const h of hrefs(xml)) {
        const name = itemNameIn(h), t = name === null ? null : members(s, q.cid).find(x => nameOf(x) === name) || null;
        body += t ? respondItem(h, t) : statusXml(h, 404, "Not Found");
      }
      return xmlOut(q, 207, multistatus(body));
    },
    "sync-collection"(q, { xml, s, respondItem }) {
      const since = sinceOf(syncToken(xml));
      if (since === null) return xmlOut(q, 403, davError("valid-sync-token"));
      const mem = members(s, q.cid), memIds = new Set(mem.map(t => t.id));
      let body = mem.filter(t => !since || (t.updatedAt || 0) > since || (t.createdAt || 0) > since).map(t => respondItem(itemHref(q.cid, t), t)).join("");
      if (since) for (const t of Object.values(s.tasks || {})) if (!memIds.has(t.id) && leftSince(t, q.cid, since)) body += statusXml(itemHref(q.cid, t), 404, "Not Found");
      return xmlOut(q, 207, multistatus(body, `<d:sync-token>${xmlEsc(tokenFor(s))}</d:sync-token>`));
    },
  };
  /** The time a client's sync token stands for: 0 without one, null for a token this server did not issue. */
  function sinceOf(token) {
    if (!token) return 0;
    const m = /\/sync\/(\d{1,16})$/.exec(token);
    return !m || +m[1] > clock().getTime() + SKEW_MS ? null : +m[1];
  }
  /** Whether a task that is not a member of collection cid may have left it after since. */
  const leftSince = (t, cid, since) => Math.max(t.updatedAt || 0, t.deletedAt || 0) > since && ((t.projectId || INBOX) === cid || !!t.deletedAt || t.status === "archived");

  /* A collection's other methods: (q, s: the library, c: the collection). */
  const COLLECTION = {
    GET(q, s, c) {
      const items = members(s, q.cid);
      const inner = t => taskToIcs(t, s).split("\r\n").filter(l => l && !/^(BEGIN|END):VCALENDAR$|^VERSION:|^PRODID:|^CALSCALE:/.test(l)).join("\r\n");
      return send(q.res, 200, `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Trellis//Trellis CalDAV//EN\r\nX-WR-CALNAME:${I.escText(c.name)}\r\n` + items.map(inner).join("\r\n") + (items.length ? "\r\n" : "") + "END:VCALENDAR\r\n", { "Content-Type": "text/calendar; charset=utf-8" });
    },
    HEAD: (q, s, c) => COLLECTION.GET(q, s, c),
    async DELETE(q) {
      if (q.cid === INBOX) throw new HttpError(403, "the Trellis calendar can't be deleted");
      await service.mutate(q.ns, (s, now) => T.deleteProject(s, q.cid, now));
      return send(q.res, 204, "");
    },
    async PROPFIND(q, s, c) {
      const { respondAs } = propfindReader(await readXml(q));
      let body = respondAs(collHref(q.cid), collProps(s, c));
      if (String(q.req.headers.depth ?? "0") !== "0") for (const t of members(s, q.cid)) body += respondAs(itemHref(q.cid, t), itemProps(s, t, false));
      return xmlOut(q, 207, multistatus(body));
    },
    async REPORT(q, s) {
      const xml = await readXml(q);
      const report = methodIn(REPORTS, reportType(xml));
      const wanted = requestedProps(xml) || [{ ns: NS.d, name: "getetag" }];
      const withData = wanted.some(w => w.name === "calendar-data");
      if (!report) throw new HttpError(403, "unsupported report");
      return report(q, { xml, s, respondItem: (href, t) => respond(href, itemProps(s, t, withData), wanted, false) });
    },
  };
  const CHANGE_COLLECTION = { MKCALENDAR: makeCollection, MKCOL: makeCollection, PROPPATCH: patchCollection }; // these don't need it to exist
  async function handleCollection(q) {
    const change = methodIn(CHANGE_COLLECTION, q.method);
    if (change) return change(q);
    const s = await plainOf(q), c = collection(s, q.cid);
    if (!c) throw new HttpError(404, "calendar not found");
    const method = methodIn(COLLECTION, q.method);
    if (!method) throw notAllowed();
    return method(q, s, c);
  }

  /* ----- item ----- */
  /** The task an item's address names in its collection; 404 when there is none. */
  function itemOf(s, q) {
    const t = findByName(s, q.name);
    if (!t || !members(s, q.cid).includes(t)) throw notFound();
    return t;
  }
  const ifMatchOf = q => (q.req.headers["if-match"] ? etagList(q.req.headers["if-match"]) : null);
  const ifNoneMatchOf = q => (q.req.headers["if-none-match"] ? String(q.req.headers["if-none-match"]).trim() : null);
  const etagMatches = (list, t, s) => list.includes("*") || list.includes(etagOf(taskToIcs(t, s)));

  /** The preconditions of a PUT on task t (null: there is none). */
  function checkPutConditions(q, s, t) {
    const ifMatch = ifMatchOf(q);
    if (t && ifNoneMatchOf(q) === "*") throw new HttpError(412, "resource exists");
    if (ifMatch && !(t && etagMatches(ifMatch, t, s))) throw new HttpError(412, "precondition failed");
  }
  function createItem(s, q, f, props, now) {
    const task = T.createTask(s, props, now, { by: "caldav", createdAt: null });
    task.ext = Object.assign({}, task.ext, { caldav: { name: q.name, uid: f._uid || `${task.id}@trellis`, extra: f._extra } });
    if (f._completed) { T.completeTask(s, task.id, now); if (f._completedAt && f._completedAt <= now.getTime()) task.completedAt = f._completedAt; }
    return task;
  }
  function updateItem(s, q, t, f, props, now) {
    const patch = Object.assign({}, props), wasDone = isDone(t), own = {};
    if (f._completed && !wasDone) patch.status = "done";
    else if (!f._completed && wasDone) patch.status = "next";
    // the name and UID are stored only when they are not the ones the task has anyway
    if (q.name !== t.id) own.name = q.name;
    if (f._uid && f._uid !== `${t.id}@trellis`) own.uid = f._uid;
    const task = T.patchTask(s, t.id, patch, now).task || t;
    const prev = (task.ext && task.ext.caldav) || {};
    task.ext = Object.assign({}, task.ext, { caldav: Object.assign({}, prev, { extra: f._extra }, own) });
    task.updatedAt = now.getTime();
    return task;
  }
  /** Link a task to the parent its RELATED-TO names, both ways. */
  function linkParent(s, task, parentUid) {
    if (!parentUid) return;
    const parent = Object.values(s.tasks).find(x => !x.deletedAt && x.id !== task.id && uidOf(x) === parentUid);
    if (!parent || (task.relations || []).some(r => r.kind === "parenttask" && r.taskId === parent.id)) return;
    const [a, b] = T.Engine.relate(task, parent, "parenttask"); Object.assign(task, a); Object.assign(parent, b);
  }
  /** Store the VTODO of a PUT on snapshot s → {created, href}. */
  function storeItem(s, q, text, now) {
    const f = icsToFields(text, now.getTime());
    const projectId = q.cid === INBOX ? null : q.cid;
    if (projectId && !liveProject(s, projectId)) throw new HttpError(409, "calendar not found");
    let t = findByName(s, q.name);
    if (!t && f._uid) t = Object.values(s.tasks || {}).find(x => !x.deletedAt && uidOf(x) === f._uid) || null;
    checkPutConditions(q, s, t);
    const props = fieldsToProps(f, projectId);
    const task = t ? updateItem(s, q, t, f, props, now) : createItem(s, q, f, props, now);
    linkParent(s, task, f._parentUid);
    task.activity = (task.activity || []).concat([{ at: now.getTime(), field: t ? "edited" : "created", from: null, to: null, by: "caldav" }]).slice(-200);
    return { created: !t, href: itemHref(q.cid, task) };
  }

  const ITEM = {
    async GET(q) {
      const s = await plainOf(q), t = itemOf(s, q);
      const ics = taskToIcs(t, s), etag = etagOf(ics), known = ifNoneMatchOf(q);
      if (known && etagList(known).includes(etag)) return send(q.res, 304, null, { ETag: etag });
      return send(q.res, 200, ics, { "Content-Type": "text/calendar; charset=utf-8", ETag: etag, "Last-Modified": new Date(t.updatedAt || 0).toUTCString() });
    },
    HEAD: q => ITEM.GET(q),
    async DELETE(q) {
      await service.mutate(q.ns, (s, now) => {
        const t = itemOf(s, q), ifMatch = ifMatchOf(q);
        if (ifMatch && !etagMatches(ifMatch, t, s)) throw new HttpError(412, "precondition failed");
        T.deleteTask(s, t.id, now);
        return {};
      });
      return send(q.res, 204, "");
    },
    async PUT(q) {
      const ctype = String(q.req.headers["content-type"] || "text/calendar").toLowerCase();
      if (!/text\/calendar|application\/octet-stream|text\/plain/.test(ctype)) throw new HttpError(415, "send text/calendar");
      const text = (await readBody(q.req, config.maxJsonBody)).toString("utf8");
      const r = await service.mutate(q.ns, (s, now) => storeItem(s, q, text, now));
      return send(q.res, r.created ? 201 : 204, "", { Location: r.href });
    },
    async PROPFIND(q) {
      const xml = await readXml(q);
      const s = await plainOf(q), t = itemOf(s, q);
      const { wanted, respondAs } = propfindReader(xml);
      return xmlOut(q, 207, multistatus(respondAs(itemHref(q.cid, t), itemProps(s, t, !!(wanted && wanted.some(w => w.name === "calendar-data"))))));
    },
  };
  async function handleItem(q) {
    const method = methodIn(ITEM, q.method);
    if (!method) throw notAllowed();
    return method(q);
  }

  /** Answer one request below /dav. The address is checked before the method, for every kind of address. */
  async function handle(req, res, ns, url) {
    const M = req.method;
    if (M === "OPTIONS") return send(res, 200, "", { DAV: DAV_LEVEL, Allow: METHODS });
    const segs = segmentsOf(url.pathname), q = { req, res, ns, method: M, segs };
    if (segs.length === 0 || (segs.length === 1 && (segs[0] === "principal" || segs[0] === "calendars"))) {
      const method = methodIn(ENTRY, M);
      if (!method) throw notAllowed();
      return method(q);
    }
    q.cid = segs[1];
    if (segs[0] !== "calendars" || !q.cid || !NAME_RE.test(q.cid)) throw notFound();
    if (segs.length === 2) return handleCollection(q);
    if (segs.length !== 3 || !/\.ics$/i.test(segs[2])) throw notFound();
    q.name = segs[2].replace(/\.ics$/i, "");
    if (!NAME_RE.test(q.name)) throw new HttpError(400, "unsupported resource name");
    return handleItem(q);
  }

  return { handle, taskToIcs, icsToFields };
}

module.exports = { createCalDav, taskToIcs, icsToFields, fieldsToProps, BASE };
