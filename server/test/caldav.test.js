"use strict";
/* CalDAV endpoint (src/caldav.js): discovery, PROPFIND, REPORT (calendar-query, calendar-multiget, sync-collection),
   GET / PUT / DELETE with ETags and preconditions, MKCALENDAR / PROPPATCH, Basic and Bearer auth.
   Request bodies are modelled on what Apple Reminders, Thunderbird and DAVx5 / Tasks.org send. Test ids CD-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const { taskToIcs, icsToFields } = require("../src/caldav");

const FIXED = new Date(2026, 10, 16, 9, 0, 0);
const clock = () => new Date(FIXED);
const basic = (user, pass) => "Basic " + Buffer.from(`${user}:${pass}`).toString("base64");

describe("CalDAV", () => {
  let h, dav, projectId;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { clock });
    dav = async (method, p, { body, headers = {}, auth = basic("me", TOKEN_A) } = {}) => {
      const res = await fetch(h.base + p, { method, headers: Object.assign(auth ? { Authorization: auth } : {}, body ? { "Content-Type": method === "PUT" ? "text/calendar; charset=utf-8" : "application/xml; charset=utf-8" } : {}, headers), body, redirect: "manual" });
      return { status: res.status, text: await res.text(), headers: res.headers };
    };
    const p = await h.api("POST", "/v1/projects", { body: { name: "Home", color: "#2C6A55" } });
    projectId = p.json.id;
    await h.api("POST", "/v1/tasks", { body: { title: "Buy milk", props: { projectId, due: "2026-11-18", priority: 3, tags: ["errand"], contexts: ["shop"], notes: "2 litres" } } });
    await h.api("POST", "/v1/tasks", { body: { title: "Call Ana", props: { start: "2026-11-17T10:00", due: "2026-11-17T11:00", reminders: [{ id: "r1", type: "rel", anchor: "due", offsetMin: -15 }] } } });
    await h.api("POST", "/v1/tasks", { body: { title: "Water plants", props: { projectId, due: "2026-11-20", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } } } });
  });
  after(() => h.close());

  test("CD-01 discovery: .well-known redirect, OPTIONS advertises calendar-access, auth required (Basic password, Basic user, Bearer)", async () => {
    const wk = await dav("GET", "/.well-known/caldav", { auth: null });
    assert.equal(wk.status, 301); assert.equal(wk.headers.get("location"), "/dav/");
    const o = await dav("OPTIONS", "/dav/", { auth: null });
    assert.equal(o.status, 200); assert.match(o.headers.get("dav"), /calendar-access/);
    const no = await dav("PROPFIND", "/dav/", { auth: null, headers: { Depth: "0" } });
    assert.equal(no.status, 401); assert.match(no.headers.get("www-authenticate"), /^Basic/);
    assert.equal((await dav("PROPFIND", "/dav/", { auth: basic("me", "wrong-token-000000000000"), headers: { Depth: "0" } })).status, 401);
    for (const auth of [basic("me", TOKEN_A), basic(TOKEN_A, ""), `Bearer ${TOKEN_A}`]) assert.equal((await dav("PROPFIND", "/dav/", { auth, headers: { Depth: "0" } })).status, 207);
    // capture-only tokens are refused
    const cap = await h.api("POST", "/v1/capture-tokens", { body: { label: "watch" } });
    assert.equal((await dav("PROPFIND", "/dav/", { auth: `Bearer ${cap.json.token}`, headers: { Depth: "0" } })).status, 401);
  });

  test("CD-02 principal and calendar home (Apple Reminders / DAVx5 discovery bodies)", async () => {
    const r = await dav("PROPFIND", "/dav/", { headers: { Depth: "0" }, body: `<?xml version="1.0" encoding="UTF-8"?><A:propfind xmlns:A="DAV:"><A:prop><A:current-user-principal/><A:principal-URL/><A:resourcetype/></A:prop></A:propfind>` });
    assert.equal(r.status, 207);
    assert.match(r.text, /<d:current-user-principal><d:href>\/dav\/principal\/<\/d:href>/);
    const pr = await dav("PROPFIND", "/dav/principal/", { headers: { Depth: "0" }, body: `<?xml version="1.0"?><propfind xmlns="DAV:" xmlns:CAL="urn:ietf:params:xml:ns:caldav" xmlns:CARD="urn:ietf:params:xml:ns:carddav"><prop><CAL:calendar-home-set/><CARD:addressbook-home-set/><displayname/></prop></propfind>` });
    assert.match(pr.text, /<c:calendar-home-set><d:href>\/dav\/calendars\/<\/d:href>/);
    assert.match(pr.text, /HTTP\/1.1 404 Not Found/, "unknown props (addressbook-home-set) come back in a 404 propstat");
    assert.match(pr.text, /addressbook-home-set xmlns:x="urn:ietf:params:xml:ns:carddav"/);
  });

  test("CD-03 calendar home lists one VTODO collection per project plus Trellis (no project)", async () => {
    const r = await dav("PROPFIND", "/dav/calendars/", { headers: { Depth: "1" }, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:ic="http://apple.com/ns/ical/"><d:prop><d:resourcetype/><d:displayname/><cs:getctag/><c:supported-calendar-component-set/><ic:calendar-color/><d:sync-token/><d:current-user-privilege-set/></d:prop></d:propfind>` });
    assert.equal(r.status, 207);
    assert.match(r.text, /<d:href>\/dav\/calendars\/inbox\/<\/d:href>/);
    assert.ok(r.text.includes(`<d:href>/dav/calendars/${projectId}/</d:href>`));
    assert.match(r.text, /<d:displayname>Home<\/d:displayname>/);
    assert.match(r.text, /<c:comp name="VTODO"\/>/);
    assert.match(r.text, /<ic:calendar-color>#2C6A55<\/ic:calendar-color>/);
    assert.match(r.text, /<d:sync-token>https:\/\/trellis.invalid\/sync\/\d+<\/d:sync-token>/);
    assert.match(r.text, /<d:write\/>/);
  });

  test("CD-04 collection PROPFIND Depth 1 lists items with ETags; GET returns a VTODO with mapped fields", async () => {
    const r = await dav("PROPFIND", `/dav/calendars/${projectId}/`, { headers: { Depth: "1" }, body: `<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:getcontenttype/></d:prop></d:propfind>` });
    const items = [...r.text.matchAll(/<d:href>([^<]+\.ics)<\/d:href>[\s\S]*?<d:getetag>([^<]+)<\/d:getetag>/g)].map(m => ({ href: m[1], etag: m[2].replace(/&quot;/g, '"') }));
    assert.equal(items.length, 2);
    const g = await dav("GET", items[0].href);
    assert.equal(g.status, 200);
    assert.equal(g.headers.get("etag"), items[0].etag);
    assert.match(g.headers.get("content-type"), /text\/calendar/);
    const all = (await Promise.all(items.map(i => dav("GET", i.href)))).map(x => x.text).join("\n");
    assert.match(all, /SUMMARY:Buy milk/);
    assert.match(all, /DUE;VALUE=DATE:20261118/);
    assert.match(all, /PRIORITY:3/);
    assert.match(all, /CATEGORIES:errand,@shop/);
    assert.match(all, /DESCRIPTION:2 litres/);
    assert.match(all, /RRULE:FREQ=WEEKLY/);
    assert.match(all, /STATUS:NEEDS-ACTION/);
    const inbox = await dav("REPORT", "/dav/calendars/inbox/", { headers: { Depth: "1" }, body: `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO"/></c:comp-filter></c:filter></c:calendar-query>` });
    assert.match(inbox.text, /DTSTART:20261117T100000/);
    assert.match(inbox.text, /DUE:20261117T110000/);
    assert.match(inbox.text, /TRIGGER;RELATED=END:-PT15M/);
    // conditional GET
    assert.equal((await dav("GET", items[0].href, { headers: { "If-None-Match": items[0].etag } })).status, 304);
  });

  test("CD-05 PUT a new VTODO (Apple Reminders style): created in the project, round-trips UID, unknown props kept", async () => {
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apple Inc.//iOS 18.1//EN", "CALSCALE:GREGORIAN",
      "BEGIN:VTODO", "UID:5A3F1C2E-7D2B-4E1A-9C55-0B8C9F1E2D3A", "DTSTAMP:20261116T080000Z", "CREATED:20261116T080000Z", "LAST-MODIFIED:20261116T080000Z",
      "SUMMARY:Pick up parcel\\, post office", "DESCRIPTION:Bring ID\\nand the card", "DUE;TZID=Europe/London:20261119T170000", "PRIORITY:1",
      "X-APPLE-SORT-ORDER:741234567", "CATEGORIES:errand", "STATUS:NEEDS-ACTION",
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER;VALUE=DATE-TIME:20261119T160000Z", "END:VALARM",
      "END:VTODO", "END:VCALENDAR", ""].join("\r\n");
    const href = `/dav/calendars/${projectId}/5A3F1C2E-7D2B-4E1A-9C55-0B8C9F1E2D3A.ics`;
    const r = await dav("PUT", href, { body: ics, headers: { "If-None-Match": "*" } });
    assert.equal(r.status, 201);
    const list = (await h.api("GET", `/v1/tasks?projectId=${projectId}`)).json.tasks;
    const t = list.find(x => x.title === "Pick up parcel, post office");
    assert.ok(t, "task created");
    assert.equal(t.notes, "Bring ID\nand the card");
    assert.equal(t.priority, 5);
    assert.deepEqual(t.tags, ["errand"]);
    assert.equal(t.reminders.length, 1); assert.equal(t.reminders[0].type, "abs");
    const back = await dav("GET", href);
    assert.equal(back.status, 200);
    assert.match(back.text, /UID:5A3F1C2E-7D2B-4E1A-9C55-0B8C9F1E2D3A/);
    assert.match(back.text, /X-APPLE-SORT-ORDER:741234567/);
    assert.match(back.text, /SUMMARY:Pick up parcel\\, post office/);
    // If-None-Match: * on an existing resource → 412
    assert.equal((await dav("PUT", href, { body: ics, headers: { "If-None-Match": "*" } })).status, 412);
  });

  test("CD-06 PUT update with If-Match: stale etag → 412; COMPLETED completes the task (repeat creates the next one)", async () => {
    const q = await dav("REPORT", `/dav/calendars/${projectId}/`, { headers: { Depth: "1" }, body: `<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><D:getetag/><C:calendar-data/></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VTODO"><C:prop-filter name="COMPLETED"><C:is-not-defined/></C:prop-filter></C:comp-filter></C:comp-filter></C:filter></C:calendar-query>` });
    const resp = q.text.split("<d:response>").find(x => /SUMMARY:Water plants/.test(x));
    const href = /<d:href>([^<]+)<\/d:href>/.exec(resp)[1];
    const etag = /<d:getetag>([^<]+)<\/d:getetag>/.exec(resp)[1].replace(/&quot;/g, '"');
    const data = /<c:calendar-data>([\s\S]*?)<\/c:calendar-data>/.exec(resp)[1].replace(/&#13;/g, "\r").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const done = data.replace("STATUS:NEEDS-ACTION", "STATUS:COMPLETED\r\nCOMPLETED:20261116T085500Z\r\nPERCENT-COMPLETE:100");
    assert.equal((await dav("PUT", href, { body: done, headers: { "If-Match": '"stale"' } })).status, 412);
    const ok = await dav("PUT", href, { body: done, headers: { "If-Match": etag } });
    assert.equal(ok.status, 204);
    const all = (await h.api("GET", `/v1/tasks?projectId=${projectId}&all=1`)).json.tasks.filter(t => t.title === "Water plants");
    assert.equal(all.length, 2, "completed instance + next occurrence");
    assert.ok(all.some(t => t.status === "done") && all.some(t => t.status !== "done" && t.due === "2026-11-27"));
    // reopening from the client
    const reopened = done.replace("STATUS:COMPLETED", "STATUS:NEEDS-ACTION").replace(/COMPLETED:\d+T\d+Z\r\n/, "").replace("PERCENT-COMPLETE:100", "PERCENT-COMPLETE:0");
    assert.equal((await dav("PUT", href, { body: reopened })).status, 204);
    const t = (await h.api("GET", `/v1/tasks?projectId=${projectId}&all=1`)).json.tasks.find(x => x.title === "Water plants" && x.id === href.split("/").pop().replace(".ics", ""));
    assert.ok(t && t.status !== "done", "reopened");
  });

  test("CD-07 calendar-multiget (Thunderbird) and sync-collection (DAVx5): changes and deletions since a token", async () => {
    const first = await dav("REPORT", "/dav/calendars/inbox/", { headers: { Depth: "1" }, body: `<?xml version="1.0" encoding="utf-8"?><sync-collection xmlns="DAV:"><sync-token/><sync-level>1</sync-level><prop><getetag/></prop></sync-collection>` });
    assert.equal(first.status, 207);
    const token = /<d:sync-token>([^<]+)<\/d:sync-token>/.exec(first.text)[1];
    const hrefs = [...first.text.matchAll(/<d:href>([^<]+\.ics)<\/d:href>/g)].map(m => m[1]);
    assert.equal(hrefs.length, 1);
    const mg = await dav("REPORT", "/dav/calendars/inbox/", { headers: { Depth: "1" }, body: `<C:calendar-multiget xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><D:getetag/><C:calendar-data/></D:prop><D:href>${hrefs[0]}</D:href><D:href>/dav/calendars/inbox/missing.ics</D:href></C:calendar-multiget>` });
    assert.match(mg.text, /SUMMARY:Call Ana/);
    assert.match(mg.text, /missing\.ics<\/d:href><d:status>HTTP\/1.1 404 Not Found/);
    // nothing changed → empty
    FIXED.setMinutes(FIXED.getMinutes() + 1);
    const same = await dav("REPORT", "/dav/calendars/inbox/", { body: `<sync-collection xmlns="DAV:"><sync-token>${token}</sync-token><sync-level>1</sync-level><prop><getetag/></prop></sync-collection>` });
    assert.doesNotMatch(same.text, /\.ics/);
    // a Trellis-side change and a deletion show up
    const n = await h.api("POST", "/v1/tasks", { body: { title: "New from Trellis" } });
    const callId = hrefs[0].split("/").pop().replace(".ics", "");
    await h.api("DELETE", `/v1/tasks/${callId}`);
    const delta = await dav("REPORT", "/dav/calendars/inbox/", { body: `<sync-collection xmlns="DAV:"><sync-token>${token}</sync-token><sync-level>1</sync-level><prop><getetag/></prop></sync-collection>` });
    assert.ok(delta.text.includes(`/dav/calendars/inbox/${n.json.id}.ics`), "new task listed");
    assert.match(delta.text, new RegExp(`${callId}\\.ics</d:href><d:status>HTTP/1.1 404 Not Found`), "deleted task reported as 404");
    assert.equal((await dav("REPORT", "/dav/calendars/inbox/", { body: `<sync-collection xmlns="DAV:"><sync-token>bogus</sync-token><prop><getetag/></prop></sync-collection>` })).status, 403);
  });

  test("CD-08 DELETE soft-deletes (If-Match honoured); Tasks.org subtask via RELATED-TO; namespaces are separate", async () => {
    const parentIcs = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:+//IDN tasks.org//android-140100//EN\r\nBEGIN:VTODO\r\nUID:111222333\r\nSUMMARY:Plan trip\r\nEND:VTODO\r\nEND:VCALENDAR\r\n";
    const childIcs = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:+//IDN tasks.org//android-140100//EN\r\nBEGIN:VTODO\r\nUID:444555666\r\nSUMMARY:Book train\r\nRELATED-TO;RELTYPE=PARENT:111222333\r\nX-APPLE-SORT-ORDER:1\r\nEND:VTODO\r\nEND:VCALENDAR\r\n";
    assert.equal((await dav("PUT", "/dav/calendars/inbox/111222333.ics", { body: parentIcs })).status, 201);
    assert.equal((await dav("PUT", "/dav/calendars/inbox/444555666.ics", { body: childIcs })).status, 201);
    const tasks = (await h.api("GET", "/v1/tasks?projectId=")).json.tasks;
    const parent = tasks.find(t => t.title === "Plan trip"), child = tasks.find(t => t.title === "Book train");
    assert.ok(child.relations.some(r => r.kind === "parenttask" && r.taskId === parent.id));
    assert.ok(parent.relations.some(r => r.kind === "subtask" && r.taskId === child.id));
    assert.match((await dav("GET", "/dav/calendars/inbox/444555666.ics")).text, /RELATED-TO;RELTYPE=PARENT:111222333/);
    assert.equal((await dav("DELETE", "/dav/calendars/inbox/444555666.ics", { headers: { "If-Match": '"nope"' } })).status, 412);
    assert.equal((await dav("DELETE", "/dav/calendars/inbox/444555666.ics")).status, 204);
    assert.equal((await dav("GET", "/dav/calendars/inbox/444555666.ics")).status, 404);
    assert.equal((await h.api("GET", `/v1/tasks/${child.id}?deleted=1`)).json.deletedAt > 0, true);
    // the other token sees its own (empty) space
    const other = await dav("PROPFIND", "/dav/calendars/inbox/", { auth: basic("x", TOKEN_B), headers: { Depth: "1" }, body: `<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>` });
    assert.doesNotMatch(other.text, /\.ics/);
    // VEVENT bodies are refused
    const ev = await dav("PUT", "/dav/calendars/inbox/ev1.ics", { body: "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:ev1\r\nSUMMARY:x\r\nDTSTART:20261116T100000\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n" });
    assert.equal(ev.status, 403);
  });

  test("CD-09 MKCALENDAR creates a project; PROPPATCH renames / recolours; deleting the collection deletes the project", async () => {
    const mk = await dav("MKCALENDAR", "/dav/calendars/garden-list/", { body: `<?xml version="1.0"?><C:mkcalendar xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:I="http://apple.com/ns/ical/"><D:set><D:prop><D:displayname>Garden</D:displayname><I:calendar-color>#FF2968FF</I:calendar-color><C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set></D:prop></D:set></C:mkcalendar>` });
    assert.equal(mk.status, 201);
    const pj = (await h.api("GET", "/v1/projects/garden-list")).json;
    assert.equal(pj.name, "Garden"); assert.equal(pj.color, "#FF2968");
    assert.equal((await dav("MKCALENDAR", "/dav/calendars/garden-list/", { body: "<x/>" })).status, 405);
    const pp = await dav("PROPPATCH", "/dav/calendars/garden-list/", { body: `<D:propertyupdate xmlns:D="DAV:" xmlns:I="http://apple.com/ns/ical/"><D:set><D:prop><D:displayname>Garden jobs</D:displayname><I:calendar-color>#00AA00</I:calendar-color></D:prop></D:set></D:propertyupdate>` });
    assert.equal(pp.status, 207); assert.match(pp.text, /200 OK/);
    assert.equal((await h.api("GET", "/v1/projects/garden-list")).json.name, "Garden jobs");
    assert.equal((await dav("DELETE", "/dav/calendars/garden-list/")).status, 204);
    assert.equal((await h.api("GET", "/v1/projects/garden-list")).status, 404);
    assert.equal((await dav("PROPFIND", "/dav/calendars/garden-list/", { headers: { Depth: "0" } })).status, 404);
  });

  test("CD-10 encrypted namespaces answer 409; path traversal and odd names are refused", async () => {
    assert.equal((await dav("GET", "/dav/calendars/inbox/..%2F..%2Fsecrets.ics")).status, 400);
    assert.equal((await dav("GET", "/dav/calendars/%2E%2E/x.ics")).status, 404);
    await h.api("PUT", "/v1/data", { token: TOKEN_B, body: { format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2" }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" } });
    assert.equal((await dav("PROPFIND", "/dav/calendars/", { auth: basic("x", TOKEN_B), headers: { Depth: "1" } })).status, 409);
  });
});

describe("CalDAV mapping (pure)", () => {
  test("CD-11 task → VTODO → fields round trip; date types stay consistent; priorities map both ways", () => {
    const s = { tasks: {}, projects: {} };
    const t = { id: "abc", title: "Report; draft, v2", notes: "line1\nline2", status: "next", start: "2026-11-20", due: "2026-11-21T09:30", priority: 4, tags: ["work"], contexts: ["desk"], percent: 40, reminders: [{ id: "r", type: "rel", anchor: "start", offsetMin: -60 }], createdAt: 1, updatedAt: 2 };
    const ics = taskToIcs(t, s);
    assert.match(ics, /X-TRELLIS-START:2026-11-20/, "mismatched DTSTART/DUE value types: start kept privately");
    assert.doesNotMatch(ics, /^DTSTART/m);
    assert.match(ics, /STATUS:IN-PROCESS/); assert.match(ics, /PERCENT-COMPLETE:40/); assert.match(ics, /PRIORITY:2/);
    const f = icsToFields(ics, Date.now());
    assert.equal(f.title, "Report; draft, v2"); assert.equal(f.notes, "line1\nline2");
    assert.equal(f.start, "2026-11-20"); assert.equal(f.due, "2026-11-21T09:30"); assert.equal(f.priority, 4);
    assert.deepEqual(f.tags, ["work"]); assert.deepEqual(f.contexts, ["desk"]);
    assert.equal(f.reminders[0].anchor, "start"); assert.equal(f.reminders[0].offsetMin, -60);
    const long = taskToIcs(Object.assign({}, t, { title: "x".repeat(200) }), s);
    assert.ok(long.split("\r\n").every(l => Buffer.byteLength(l) <= 75), "lines folded at 75 octets");
    const utc = icsToFields("BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nSUMMARY:u\r\nDUE:20261120T120000Z\r\nDTSTART;VALUE=DATE:20261119\r\nPRIORITY:9\r\nEND:VTODO\r\nEND:VCALENDAR", Date.now());
    const d = new Date(Date.UTC(2026, 10, 20, 12, 0));
    assert.equal(utc.due, `2026-11-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:00`, "UTC converted to server local time");
    assert.equal(utc.priority, 1);
  });

  test("CD-FZ fuzz finds (scripts/fuzz/corpus/ical): dates that do not exist, an overflowing DURATION, a bad X-TRELLIS-START", () => {
    const cal = lines => ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VTODO", "UID:x@t", "SUMMARY:S", ...lines, "END:VTODO", "END:VCALENDAR"].join("\r\n");
    const a = icsToFields(cal(["DTSTART;VALUE=DATE:20260231", "DUE:20261206T250000", "BEGIN:VALARM", "TRIGGER;VALUE=DATE-TIME:20261301T100000Z", "END:VALARM"]), Date.now());
    assert.equal(a.start, null); assert.equal(a.due, null); assert.deepEqual(a.reminders, []);
    assert.equal(icsToFields(cal(["DTSTART;VALUE=DATE:20240229"]), Date.now()).start, "2024-02-29", "a real leap day is kept");
    assert.equal(icsToFields(cal(["DTSTART:20261206T100000", "DURATION:P99999999999999999999W"]), Date.now()).due, null);
    assert.equal(icsToFields(cal(["DTSTART:20261206T100000", "DURATION:PT90M"]), Date.now()).due, "2026-12-06T11:30");
    assert.equal(icsToFields(cal(["X-TRELLIS-START:2026-13-01T10:00"]), Date.now()).start, null);
    assert.equal(icsToFields(cal(["X-TRELLIS-START:2026-12-01T10:00"]), Date.now()).start, "2026-12-01T10:00");
  });
});
