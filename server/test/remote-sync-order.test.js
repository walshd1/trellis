"use strict";
/* The order of the remote calls of the two-way syncs, and what is saved after a failure: src/int-dav-sync.js
   syncTaskList (a remote CalDAV task list) and src/int-m365.js calendarSync (the Outlook calendar). Both run here on a
   remote side and a library held in memory that write down every call. The whole path over HTTP is in
   test/nextcloud.test.js and test/workspace-connections.test.js.

   RSO-01  task list, pull then push: read the changes, fetch what changed, one write here, the pushes in task order, one
           write here with the new ETags, then the sync token
   RSO-02  task list: an unknown sync token and a server without sync-collection read everything; what is missing there is
           deleted here, unless it changed here since; refused credentials stop at once
   RSO-03  task list: a 412 on a push: the newer side wins, an item gone there is created again, a deletion here wins
   RSO-04  task list: one failed push is reported and the others go on; refused credentials in the middle stop the run and
           neither the results nor the sync token are saved
   RSO-05  Outlook: read all pages, one write here, then deletions, changes and creations; the links and the delta link
           are saved at the end
   RSO-06  Outlook: a failed read writes nothing and keeps the old links; an expired delta link starts over once; an
           encrypted library is a 409; a fault in the middle of the writes keeps the old links
   RSO-07  Outlook: a run makes at most 200 writes; an event gone there is created again; an event deleted there stays
           unlinked until the due date changes
   Run: cd server && node --test test/remote-sync-order.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { syncTaskList } = require("../src/int-dav-sync");
const { createM365 } = require("../src/int-m365");
const { HttpError } = require("../src/http-util");

const NOW = Date.UTC(2026, 10, 16, 9, 0, 0), HOUR = 3600000;
const clock = () => new Date(NOW);
const coded = (code, message = code) => Object.assign(new Error(message), { code });
/** A library in memory: every read and write is noted in trace; a write that throws changes nothing. */
function library(tasks, trace, projects = { p1: { id: "p1", name: "List", createdAt: 1, updatedAt: 1 } }) {
  const lib = { s: { tasks: Object.fromEntries(tasks.map(t => [t.id, t])), projects, settings: {}, tombstones: {} } };
  lib.getPlain = async () => { trace.push("read library"); return { snapshot: structuredClone(lib.s) }; };
  lib.mutate = async (ns, fn) => { trace.push("write library"); const s = structuredClone(lib.s); const r = fn(s, clock()); lib.s = s; return r; };
  return lib;
}

/* ---------- a CalDAV task list ---------- */
const CAL = "https://dav.test/list/", href = name => CAL + name + ".ics";
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const vtodo = (uid, title, lm) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:${uid}\r\nLAST-MODIFIED:${stamp(lm)}\r\nSUMMARY:${title}\r\nEND:VTODO\r\nEND:VCALENDAR\r\n`;
/** A task linked to item name of the list; changed: it changed here after the last sync. */
const linked = (id, name, { changed = false, etag = "e1", ...rest } = {}) => Object.assign({ id, title: id, status: "next", projectId: "p1", createdAt: NOW - 9 * HOUR, updatedAt: changed ? NOW - HOUR : NOW - 5 * HOUR, ext: { ncdav: { acct: "a1", cal: CAL, href: href(name), etag, syncedAt: NOW - 4 * HOUR } } }, rest);
/** The remote side: answers: {"put name": [outcome, …]} gives the outcomes of the next calls in turn. */
function remote(trace, { changes = { changed: [], removed: [], token: "tok2" }, items = {}, answers = {} } = {}) {
  const short = u => String(u).replace(CAL, "").replace(/\.ics$/, "") || "list";
  const step = (op, u, note, normal) => {
    trace.push(`${op} ${short(u)}${note}`);
    const q = answers[`${op} ${short(u)}`]; if (!q || !q.length) return normal;
    const x = q.shift(); if (x instanceof Error) throw x; return x === null ? normal : x;
  };
  return {
    syncCollection: async (u, token) => step("sync", u, token ? ` from ${token}` : " from the start", changes),
    query: async u => step("query", u, "", changes.changed),
    multiget: async (u, hrefs) => step("multiget", u, `: ${hrefs.map(short)}`, hrefs.filter(h => items[short(h)]).map(h => ({ href: h, etag: "r1", data: items[short(h)] }))),
    get: async u => step("get", u, "", { status: 200, etag: "g1", data: items[short(u)] || "" }),
    put: async (u, text, { etag = null, create = false } = {}) => step("put", u, create ? " if new" : etag ? ` if ${etag}` : "", { etag: "w1" }),
    remove: async (u, etag) => step("remove", u, etag ? ` if ${etag}` : "", undefined),
  };
}
async function taskRun(tasks, far = {}, cal = {}) {
  const trace = [], lib = library(tasks, trace), list = Object.assign({ url: CAL, name: "List", projectId: "p1", syncToken: "tok1" }, cal);
  let r = null, error = null;
  try { r = await syncTaskList({ dav: remote(trace, far), service: lib, ns: "n", acct: { id: "a1" }, cal: list, clock }); } catch (e) { error = e; }
  return { trace, r, error, cal: list, tasks: lib.s.tasks, map: id => (lib.s.tasks[id].ext || {}).ncdav };
}
const COUNTS = { pulled: 0, created: 0, updated: 0, deleted: 0, pushed: 0, createdRemote: 0, deletedRemote: 0, conflicts: 0, errors: [] };

test("RSO-01 task list: pull, one write, push, one write, token", async () => {
  const x = await taskRun([
    linked("edited", "edited", { changed: true }), linked("same", "same"), linked("gone", "gone"), linked("trashed", "trashed", { deletedAt: NOW - HOUR }),
    linked("moved", "moved", { projectId: null }), { id: "fresh", title: "fresh", status: "next", projectId: "p1", createdAt: 5, updatedAt: 5 },
    { id: "olddone", title: "olddone", status: "done", completedAt: 5, projectId: "p1", createdAt: 5, updatedAt: 5 }, { id: "blank", title: " ", status: "next", projectId: "p1", createdAt: 5, updatedAt: 5 },
    Object.assign(linked("theirs", "theirs"), { ext: { ncdav: { acct: "a2", cal: "https://else.test/", href: "https://else.test/t.ics", etag: "e", syncedAt: 1 } } }),
  ], { changes: { changed: [{ href: href("new"), etag: "r1" }, { href: href("same"), etag: "e1" }, { href: href("event"), etag: "r1" }], removed: [href("gone")], token: "tok2" }, items: { new: vtodo("u-new", "From there", NOW), event: "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nEND:VEVENT\r\nEND:VCALENDAR" } });
  assert.deepEqual(x.trace, ["read library", "sync list from tok1", "multiget list: new,event", "write library", "read library",
    "put edited if e1", "remove trashed if e1", "remove moved if e1", "put fresh if new", "write library"]);
  assert.deepEqual(x.r, Object.assign({}, COUNTS, { pulled: 1, created: 1, deleted: 1, pushed: 1, createdRemote: 1, deletedRemote: 2 }));
  assert.equal(x.cal.syncToken, "tok2");
  const made = Object.values(x.tasks).find(t => t.title === "From there");
  assert.deepEqual(made.ext.ncdav, { acct: "a1", cal: CAL, href: href("new"), etag: "r1", syncedAt: NOW + 1 });
  assert.deepEqual(x.map("edited"), { acct: "a1", cal: CAL, href: href("edited"), etag: "w1", syncedAt: NOW + 1 });
  assert.deepEqual(x.map("fresh"), { acct: "a1", cal: CAL, href: href("fresh"), etag: "w1", syncedAt: NOW + 1 });
  assert.equal(x.map("moved"), undefined, "moved out of the project: no longer linked"); assert.equal(x.tasks.moved.deletedAt, undefined);
  assert.equal(x.map("trashed").gone, true); assert.equal(x.map("gone").gone, true); assert.equal(x.tasks.gone.deletedAt, NOW);
  assert.equal(x.map("olddone"), undefined); assert.equal(x.map("theirs").acct, "a2");
});

test("RSO-01b task list: an item written without an ETag in the answer is read for it; an item moved from another list leaves the old one first", async () => {
  const other = linked("moved", "x", { changed: true }); other.ext.ncdav.cal = "https://dav.test/other/"; other.ext.ncdav.href = "https://dav.test/other/x.ics";
  const x = await taskRun([other, linked("edited", "edited", { changed: true })], { answers: { "put moved": [{ etag: null }], "put edited": [{ etag: null }], "remove https://dav.test/other/x": [coded("dav_http")] } });
  assert.deepEqual(x.trace.slice(4), ["remove https://dav.test/other/x", "put moved if new", "get moved", "put edited if e1", "get edited", "write library"]);
  assert.equal(x.map("moved").etag, "g1"); assert.equal(x.map("edited").etag, "g1"); assert.deepEqual(x.r.errors, []);
});

test("RSO-02 task list: a full reading when the token is unknown or the server has no sync-collection", async () => {
  const tasks = () => [linked("a", "a"), linked("b", "b"), linked("c", "c", { changed: true })];
  const changes = { changed: [{ href: href("a"), etag: "e1" }], removed: [], token: "tok9" };
  const unknown = await taskRun(tasks(), { changes, answers: { "sync list": [coded("sync_token"), null] } });
  assert.deepEqual(unknown.trace.slice(0, 5), ["read library", "sync list from tok1", "sync list from the start", "write library", "read library"]);
  assert.equal(unknown.cal.syncToken, "tok9");
  const without = await taskRun(tasks(), { changes, answers: { "sync list": [coded("dav_http")] } });
  assert.deepEqual(without.trace.slice(0, 5), ["read library", "sync list from tok1", "query list", "write library", "read library"]);
  assert.equal(without.cal.syncToken, "tok1", "no new token: the old one stays");
  const first = await taskRun(tasks(), { changes }, { syncToken: null });
  assert.equal(first.trace[1], "sync list from the start");
  for (const x of [unknown, without, first]) {
    assert.equal(x.r.deleted, 1); assert.equal(x.tasks.b.deletedAt, NOW, "missing there: deleted here");
    assert.equal(x.tasks.c.deletedAt, undefined, "changed here since: written again");
    assert.deepEqual(x.trace.slice(-3), ["read library", "put c if new", "write library"]);
  }
  const refused = await taskRun(tasks(), { answers: { "sync list": [coded("needs_reauth")] } });
  assert.equal(refused.error.code, "needs_reauth"); assert.deepEqual(refused.trace, ["read library", "sync list from tok1"]);
});

test("RSO-02b task list: both sides changed before the run: the newer change wins, the item is matched by its UID too", async () => {
  const run = lm => taskRun([linked("t", "t", { changed: true })], { changes: { changed: [{ href: href("t"), etag: "r1" }], removed: [], token: "tok2" }, items: { t: vtodo("t@trellis", "Theirs", lm) } });
  const ours = await run(NOW - 2 * HOUR), theirs = await run(NOW);
  assert.equal(ours.tasks.t.title, "t"); assert.deepEqual(ours.trace.slice(5), ["put t if r1", "write library"]); assert.equal(ours.r.conflicts, 1);
  assert.equal(theirs.tasks.t.title, "Theirs"); assert.deepEqual(theirs.trace.slice(5), []); assert.equal(theirs.r.updated, 1);
  const byUid = await taskRun([{ id: "t", title: "t", status: "next", projectId: "p1", createdAt: 5, updatedAt: 5 }], { changes: { changed: [{ href: href("other"), etag: "r1" }], removed: [], token: "tok2" }, items: { other: vtodo("t@trellis", "Theirs", NOW) } });
  assert.equal(byUid.tasks.t.title, "Theirs"); assert.equal(byUid.map("t").href, href("other")); assert.equal(byUid.r.created, 0);
});

test("RSO-03 task list: a 412 on a push", async () => {
  const conflict = () => coded("conflict");
  const run = (item, answers) => taskRun([linked("t", "t", { changed: true })], { items: { t: item }, answers: Object.assign({ "put t": [conflict()] }, answers) });
  const newer = await run(vtodo("t@trellis", "Theirs", NOW));
  assert.deepEqual(newer.trace.slice(4), ["put t if e1", "get t", "write library"]);
  assert.equal(newer.tasks.t.title, "Theirs"); assert.equal(newer.map("t").etag, "g1"); assert.deepEqual([newer.r.updated, newer.r.pushed, newer.r.conflicts], [1, 0, 1]);
  for (const older of [await run(vtodo("t@trellis", "Theirs", NOW - 3 * HOUR)), await run("not a calendar")]) {
    assert.deepEqual(older.trace.slice(4), ["put t if e1", "get t", "put t if g1", "write library"]);
    assert.equal(older.tasks.t.title, "t"); assert.equal(older.map("t").etag, "w1"); assert.equal(older.r.pushed, 1);
  }
  const gone = await run("", { "get t": [{ status: 404, etag: null, data: null }] });
  assert.deepEqual(gone.trace.slice(4), ["put t if e1", "get t", "put t if new", "write library"]);
  const deleted = await taskRun([linked("t", "t", { deletedAt: NOW - HOUR })], { answers: { "remove t": [conflict()] } });
  assert.deepEqual(deleted.trace.slice(4), ["remove t if e1", "remove t", "write library"]);
  const created = await taskRun([{ id: "t", title: "t", status: "next", projectId: "p1", createdAt: 5, updatedAt: 5 }], { answers: { "put t": [conflict()] } });
  assert.deepEqual(created.trace.slice(4), ["put t if new", "put t", "write library"]); assert.equal(created.r.createdRemote, 1);
});

test("RSO-04 task list: a failure in the middle of the pushes", async () => {
  const tasks = () => ["a", "b", "c"].map(id => linked(id, id, { changed: true }));
  const one = await taskRun(tasks(), { answers: { "put b": [coded("dav_http", "the server answered 507")] } });
  assert.deepEqual(one.trace.slice(4), ["put a if e1", "put b if e1", "put c if e1", "write library"]);
  assert.deepEqual(one.r.errors, [{ id: "b", code: "dav_http", message: "the server answered 507" }]); assert.equal(one.r.pushed, 2);
  assert.equal(one.map("b").etag, "e1"); assert.ok(one.tasks.b.updatedAt > one.map("b").syncedAt, "tried again next time");
  assert.equal(one.cal.syncToken, "tok2");
  const stop = await taskRun(tasks(), { answers: { "put b": [coded("needs_reauth")] } });
  assert.equal(stop.error.code, "needs_reauth"); assert.deepEqual(stop.trace.slice(4), ["put a if e1", "put b if e1"]);
  assert.equal(stop.map("a").etag, "e1"); assert.equal(stop.cal.syncToken, "tok1");
});

/* ---------- the Outlook calendar ---------- */
const event = (id, due, subject, extra) => Object.assign({ id, subject, isAllDay: due.length <= 10, start: { dateTime: due.length <= 10 ? due + "T00:00:00" : due + ":00" } }, extra);
const dated = (id, due = "2026-12-01", rest = {}) => Object.assign({ id, title: id, status: "next", due, createdAt: 1, updatedAt: 1 }, rest);
/** A calendar run; pages: the answers to the reads in turn; answer(op, id): the answer to a write. */
async function calendarRun(tasks, { calendar = {}, pages = [{ value: [], "@odata.deltaLink": "D2" }], answer = () => null, library: lib0 } = {}) {
  const trace = [], lib = lib0 || library(tasks, trace), reads = pages.slice();
  const conf = { microsoft: { calendar: Object.assign({ on: true, tz: "Europe/London", map: {}, detached: {}, deltaLink: "D1" }, calendar) } };
  const call = async (ns, provider, method, url, opts) => {
    if (method === "GET") {
      const from = url.startsWith("G/") ? "the start" : url; trace.push(`read events from ${from}`);
      assert.equal(opts.headers.Prefer, 'outlook.timezone="Europe/London", odata.maxpagesize=100');
      const p = reads.shift(); if (p instanceof Error) throw p; return typeof p === "number" ? { status: p, json: {} } : { status: 200, json: p };
    }
    const id = method === "POST" ? opts.body.subject : url.split("/").pop(); trace.push(`${method} ${id}`);
    const a = answer(method, id); if (a instanceof Error) throw a; if (a) return a;
    return method === "POST" ? { status: 201, json: { id: "ev-" + id } } : { status: method === "DELETE" ? 204 : 200, json: {} };
  };
  const ctx = { call, api: () => "G", load: async () => structuredClone(conf), update: async (ns, fn) => { trace.push("save links"); fn(conf); }, service: lib, config: {}, clock };
  let r = null, error = null; try { r = await createM365(ctx).calendarSync("n"); } catch (e) { error = e; }
  return { trace, r, error, calendar: conf.microsoft.calendar, tasks: lib.s && lib.s.tasks };
}
/** The links of tasks as an earlier run left them. */
async function linksOf(tasks) { return (await calendarRun(tasks)).calendar.map; }

test("RSO-05 Outlook: reads, one write here, deletions, changes, creations, then the links", async () => {
  const map = await linksOf([dated("moved"), dated("edited"), dated("same"), dated("finished")]);
  const x = await calendarRun([dated("moved"), dated("edited", "2026-12-05T10:30"), dated("same"), dated("finished", "2026-12-01", { status: "done" }), dated("fresh")], { calendar: { map },
    pages: [{ value: [event("ev-moved", "2026-12-24", "Renamed")], "@odata.nextLink": "N1" }, { value: [event("ev-same", "2026-12-01", "same"), event("ev-unknown", "2026-12-01", "?")], "@odata.deltaLink": "D2" }] });
  assert.deepEqual(x.trace, ["read library", "read events from D1", "read events from N1", "write library", "read library", "DELETE ev-finished", "PATCH ev-edited", "POST fresh", "save links"]);
  assert.deepEqual(x.r, { pulled: 3, updatedTasks: 1, unlinked: 0, created: 1, updated: 1, deleted: 1, error: null });
  assert.equal(x.tasks.moved.due, "2026-12-24"); assert.equal(x.tasks.moved.title, "Renamed");
  assert.deepEqual(Object.keys(x.calendar.map).sort(), ["edited", "fresh", "moved", "same"]);
  assert.equal(x.calendar.deltaLink, "D2"); assert.equal(x.calendar.lastError, null); assert.equal(x.calendar.lastSync, clock().toISOString());
});

test("RSO-06 Outlook: failures keep the old links", async () => {
  const map = await linksOf([dated("a")]), calendar = { map }, tasks = () => [dated("a", "2026-12-09"), dated("b")];
  const failed = await calendarRun(tasks(), { calendar, pages: [500] });
  assert.deepEqual(failed.trace, ["read library", "read events from D1", "save links"]);
  assert.equal(failed.r.error, "Outlook answered 500 to the calendar read"); assert.equal(failed.calendar.lastError, failed.r.error);
  assert.deepEqual([failed.calendar.map, failed.calendar.deltaLink], [map, "D1"]);
  const again = await calendarRun(tasks(), { calendar, pages: [410, { value: [], "@odata.deltaLink": "D2" }] });
  assert.deepEqual(again.trace, ["read library", "read events from D1", "read events from the start", "PATCH ev-a", "POST b", "save links"]);
  assert.equal(again.calendar.deltaLink, "D2");
  const twice = await calendarRun(tasks(), { calendar, pages: [410, 410] });
  assert.equal(twice.r.error, "Outlook answered 410 to the calendar read"); assert.equal(twice.trace.length, 4);
  const middle = await calendarRun(tasks(), { calendar, answer: op => (op === "POST" ? new Error("line dropped") : null) });
  assert.deepEqual(middle.trace, ["read library", "read events from D1", "PATCH ev-a", "POST b", "save links"]);
  assert.equal(middle.r.updated, 1); assert.equal(middle.r.error, "line dropped");
  assert.deepEqual([middle.calendar.map, middle.calendar.deltaLink, middle.calendar.lastError], [map, "D1", "line dropped"]);
  const sealed = await calendarRun([], { calendar, library: { getPlain: async () => { throw new HttpError(409, "encrypted"); } } });
  assert.equal(sealed.error.status, 409); assert.match(sealed.error.message, /^this library is end-to-end encrypted/); assert.equal(sealed.calendar.lastError, sealed.error.message);
  const off = await calendarRun([], { calendar: { on: false } });
  assert.equal(off.error.status, 409); assert.deepEqual(off.trace, []); assert.equal(off.calendar.lastError, undefined);
});

test("RSO-07 Outlook: the write limit, events gone or deleted there, refusals", async () => {
  const many = Array.from({ length: 205 }, (_, i) => dated("t" + i));
  const limited = await calendarRun(many);
  assert.equal(limited.r.created, 200); assert.equal(Object.keys(limited.calendar.map).length, 200);
  const full = await calendarRun(many.map(t => Object.assign({}, t, { status: "done" })), { calendar: { map: Object.fromEntries(many.map(t => [t.id, { eventId: "ev-" + t.id, h: "x" }])) } });
  assert.equal(full.r.deleted, 200); assert.equal(Object.keys(full.calendar.map).length, 5);
  const map = await linksOf([dated("a")]);
  const gone = await calendarRun([dated("a", "2026-12-09")], { calendar: { map }, answer: op => (op === "PATCH" ? { status: 404, json: {} } : null) });
  assert.deepEqual(gone.trace.slice(2), ["PATCH ev-a", "POST a", "save links"]); assert.equal(gone.r.created, 1);
  const refused = await calendarRun([dated("a", "2026-12-09"), dated("z", "2026-12-09", { status: "done" })], { calendar: { map: { a: map.a, z: { eventId: "ev-z", h: "x" } } }, answer: () => ({ status: 403, json: {} }) });
  assert.deepEqual(refused.trace.slice(2), ["DELETE ev-z", "PATCH ev-a", "save links"]); assert.equal(Object.keys(refused.calendar.map).length, 2, "tried again next time");
  const unlinked = await calendarRun([dated("a")], { calendar: { map }, pages: [{ value: [{ id: "ev-a", "@removed": { reason: "deleted" } }], "@odata.deltaLink": "D2" }] });
  assert.deepEqual(unlinked.trace.slice(2), ["save links"]); assert.deepEqual([unlinked.calendar.map, unlinked.calendar.detached], [{}, { a: "2026-12-01" }]); assert.equal(unlinked.r.unlinked, 1);
  const still = await calendarRun([dated("a")], { calendar: { detached: { a: "2026-12-01" } } });
  assert.deepEqual(still.trace.slice(2), ["save links"]);
  const back = await calendarRun([dated("a", "2026-12-02")], { calendar: { detached: { a: "2026-12-01" } } });
  assert.deepEqual(back.trace.slice(2), ["POST a", "save links"]); assert.deepEqual(back.calendar.detached, {});
});
