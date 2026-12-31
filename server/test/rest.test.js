"use strict";
/* The REST API: tasks, projects, areas and sections (ETags, If-Match, the Trellis parser and recurrence, archive and soft
 * delete, search) and capture in JSON, text and multipart. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { sha256 } = require("../src/store");
const { buildIcs } = require("../src/ics");

// Pin "now" so quick-add dates and recurrence are deterministic (local wall clock).
const FIXED = new Date(2026, 10, 16, 9, 0, 0); // Mon 16 Nov 2026 09:00 local
const clock = () => new Date(FIXED);

describe("REST tasks and projects", () => {
  let h;
  before(async () => { h = await startApp({}, { clock }); });
  after(() => h.close());

  test("create with title and props, get with ETag, list filters", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { title: "Write report", props: { status: "next", priority: 3, tags: ["#Work"], id: "ignored", updatedAt: 1 } } });
    assert.equal(c.status, 201);
    assert.equal(c.json.status, "next");
    assert.deepEqual(c.json.tags, ["work"]);
    assert.notEqual(c.json.id, "ignored");
    const g = await h.api("GET", `/v1/tasks/${c.json.id}`);
    assert.equal(g.status, 200);
    assert.ok(g.headers.get("etag"));
    assert.equal((await h.api("GET", "/v1/tasks?status=next")).json.total, 1);
    assert.equal((await h.api("GET", "/v1/tasks?query=report")).json.total, 1);
    assert.equal((await h.api("GET", "/v1/tasks?query=nothing")).json.total, 0);
    assert.equal((await h.api("GET", "/v1/tasks?status=bogus")).status, 400);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { props: {} } })).status, 400);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "x", props: { priority: 9 } } })).status, 400);
  });

  test("areas and sections REST (Mindwtr cloud API): CRUD, projectId filter, delete repairs references", async () => {
    const a = await h.api("POST", "/v1/areas", { body: { name: "Work", color: "#3570C6" } });
    assert.equal(a.status, 201);
    assert.equal((await h.api("GET", "/v1/areas")).json.areas.some(x => x.id === a.json.id && x.name === "Work"), true);
    assert.equal((await h.api("PATCH", `/v1/areas/${a.json.id}`, { body: { name: "Office" } })).json.name, "Office");
    assert.equal((await h.api("POST", "/v1/areas", { body: {} })).status, 400);
    const p = await h.api("POST", "/v1/projects", { body: { name: "Launch" } });
    const sec = await h.api("POST", "/v1/sections", { body: { projectId: p.json.id, title: "Prep", notes: "first" } });
    assert.equal(sec.status, 201);
    assert.equal(sec.json.projectId, p.json.id);
    assert.equal((await h.api("GET", `/v1/sections?projectId=${p.json.id}`)).json.total, 1);
    assert.equal((await h.api("GET", "/v1/sections?projectId=nope")).json.total, 0);
    assert.equal((await h.api("PATCH", `/v1/sections/${sec.json.id}`, { body: { name: "Preparation" } })).json.title, "Preparation");
    const t = await h.api("POST", "/v1/tasks", { body: { title: "In section", props: { projectId: p.json.id, sectionId: sec.json.id, areaId: a.json.id } } });
    assert.equal((await h.api("DELETE", `/v1/sections/${sec.json.id}`)).status, 200);
    assert.equal((await h.api("GET", `/v1/sections/${sec.json.id}`)).status, 404);
    assert.equal((await h.api("GET", `/v1/tasks/${t.json.id}`)).json.sectionId, null);
    assert.equal((await h.api("DELETE", `/v1/areas/${a.json.id}`)).status, 200);
    assert.equal((await h.api("GET", `/v1/areas/${a.json.id}`)).status, 404);
    const data = (await h.api("GET", "/v1/data")).json;
    assert.ok(data.settingsTombstones.areas[a.json.id], "area delete leaves a settings tombstone for sync");
    await h.api("DELETE", `/v1/tasks/${t.json.id}`); await h.api("DELETE", `/v1/projects/${p.json.id}`); // leave the shared server as it was
  });

  test("quick-add input is parsed with the Trellis parser", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { input: "Call mom tomorrow 5pm @phone" } });
    assert.equal(c.status, 201);
    assert.equal(c.json.title, "Call mom");
    assert.deepEqual(c.json.contexts, ["phone"]);
    assert.equal(c.json.due, "2026-11-17T17:00");
  });

  test("PATCH applies edit rules and honours If-Match", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { title: "Inbox thing" } });
    assert.equal(c.json.status, "inbox");
    const etag = c.headers.get("etag");
    const p = await h.api("PATCH", `/v1/tasks/${c.json.id}`, { body: { start: "2026-11-20" }, headers: { "If-Match": etag } });
    assert.equal(p.status, 200);
    assert.equal(p.json.status, "next", "setting a start date moves an inbox task to next (Trellis rule)");
    const stale = await h.api("PATCH", `/v1/tasks/${c.json.id}`, { body: { title: "lost update" }, headers: { "If-Match": etag } });
    assert.equal(stale.status, 412);
    assert.equal((await h.api("GET", `/v1/tasks/${c.json.id}`)).json.title, "Inbox thing");
    assert.equal((await h.api("PATCH", "/v1/tasks/missing", { body: { title: "x" } })).status, 404);
  });

  test("complete uses Trellis recurrence: the next instance is created", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { title: "Water plants", props: { status: "next", due: "2026-11-16", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } } } });
    const r = await h.api("POST", `/v1/tasks/${c.json.id}/complete`);
    assert.equal(r.status, 200);
    assert.equal(r.json.task.status, "done");
    assert.ok(r.json.task.completedAt);
    assert.ok(r.json.next, "a next occurrence exists");
    assert.equal(r.json.next.due, "2026-11-23");
    assert.equal(r.json.next.status, "next");
    const data = (await h.api("GET", "/v1/data")).json;
    assert.equal(data.settings.log["2026-11-16"], 1);
    assert.ok(data.tasks[r.json.next.id]);
    // done tasks are hidden unless all=1
    const list = (await h.api("GET", "/v1/tasks?query=water")).json;
    assert.equal(list.total, 1);
    assert.equal((await h.api("GET", "/v1/tasks?query=water&all=1")).json.total, 2);
  });

  test("archive and soft delete", async () => {
    const c = await h.api("POST", "/v1/tasks", { body: { title: "Old idea" } });
    const a = await h.api("POST", `/v1/tasks/${c.json.id}/archive`);
    assert.equal(a.json.status, "archived");
    const d = await h.api("DELETE", `/v1/tasks/${c.json.id}`);
    assert.equal(d.status, 200);
    assert.ok(d.json.task.deletedAt);
    assert.equal((await h.api("GET", `/v1/tasks/${c.json.id}`)).status, 404);
    assert.equal((await h.api("GET", `/v1/tasks/${c.json.id}?deleted=1`)).status, 200);
    assert.ok((await h.api("GET", "/v1/tasks?deleted=1")).json.tasks.some(t => t.id === c.json.id));
  });

  test("projects CRUD, search", async () => {
    const p = await h.api("POST", "/v1/projects", { body: { name: "Garden" } });
    assert.equal(p.status, 201);
    assert.equal(p.json.status, "active");
    assert.ok(Array.isArray(p.json.views));
    const t = await h.api("POST", "/v1/tasks", { body: { title: "Plant tulips", props: { projectId: p.json.id, status: "next" } } });
    assert.equal(t.json.num, 1);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "x", props: { projectId: "nope" } } })).status, 400);
    const etag = (await h.api("GET", `/v1/projects/${p.json.id}`)).headers.get("etag");
    assert.equal((await h.api("PATCH", `/v1/projects/${p.json.id}`, { body: { notes: "Spring" }, headers: { "If-Match": etag } })).status, 200);
    assert.equal((await h.api("PATCH", `/v1/projects/${p.json.id}`, { body: { notes: "Again" }, headers: { "If-Match": etag } })).status, 412);
    const s = await h.api("GET", "/v1/search?query=garden");
    assert.equal(s.json.projectTotal, 1);
    const s2 = await h.api("GET", "/v1/search?query=tulips");
    assert.equal(s2.json.taskTotal, 1);
    assert.equal((await h.api("DELETE", `/v1/projects/${p.json.id}`)).status, 200);
    assert.equal((await h.api("GET", "/v1/projects")).json.total, 0);
  });
});

describe("capture", () => {
  let h;
  before(async () => { h = await startApp({}, { clock }); });
  after(() => h.close());

  test("JSON, text/plain and multipart create Inbox tasks", async () => {
    const j = await h.api("POST", "/v1/capture", { body: { text: "Dentist about the crown\nAsk about cost" } });
    assert.equal(j.status, 201);
    assert.equal(j.json.title, "Dentist about the crown");
    assert.match(j.json.notes, /Ask about cost/);
    assert.equal(j.json.status, "inbox");
    const t = await h.api("POST", "/v1/capture", { headers: { "Content-Type": "text/plain" }, raw: "Plain capture" });
    assert.equal(t.status, 201);
    const fd = new FormData();
    fd.append("transcription", "From the watch");
    fd.append("client", "Pebble Index 01");
    const m = await fetch(h.base + "/v1/capture", { method: "POST", headers: { Authorization: `Bearer ${TOKEN_A}` }, body: fd });
    assert.equal(m.status, 201);
    assert.equal((await m.json()).title, "From the watch");
  });

  test("audio is attached to the created task (Mindwtr), bad audio types are 415, empty is 400, captureId replays", async () => {
    const fd = new FormData();
    fd.append("transcription", "note");
    fd.append("audio", new Blob([Buffer.from("fake")], { type: "audio/mp4" }), "note.m4a");
    const a = await fetch(h.base + "/v1/capture", { method: "POST", headers: { Authorization: `Bearer ${TOKEN_A}` }, body: fd });
    assert.equal(a.status, 201);
    const at = await a.json();
    assert.equal(at.title, "note");
    assert.equal(at.attachments.length, 1);
    assert.equal(at.attachments[0].type, "audio/mp4");
    assert.equal(at.attachments[0].kind, "audio");
    const file = await fetch(h.base + at.attachments[0].url, { headers: { Authorization: `Bearer ${TOKEN_A}` } });
    assert.equal(file.status, 200);
    assert.equal(Buffer.from(await file.arrayBuffer()).toString(), "fake");
    const only = new FormData();
    only.append("audio", new Blob([Buffer.from("ogg")], { type: "audio/ogg" }), "memo.ogg");
    const o = await fetch(h.base + "/v1/capture", { method: "POST", headers: { Authorization: `Bearer ${TOKEN_A}` }, body: only });
    assert.equal(o.status, 201);
    const oj = await o.json();
    assert.equal(oj.title, "Voice note");
    assert.equal(oj.attachments[0].type, "audio/ogg");
    const bad = new FormData();
    bad.append("audio", new Blob([Buffer.from("x")], { type: "application/zip" }), "x.zip");
    assert.equal((await fetch(h.base + "/v1/capture", { method: "POST", headers: { Authorization: `Bearer ${TOKEN_A}` }, body: bad })).status, 415);
    assert.equal((await h.api("POST", "/v1/capture", { body: {} })).status, 400);
    const id = "3f1c2d1e-8a4b-4c3e-9f2a-1b2c3d4e5f60";
    const first = await h.api("POST", "/v1/capture", { body: { text: "Once", captureId: id, recordedAt: FIXED.getTime() - 60000 } });
    assert.equal(first.status, 201);
    assert.equal(first.json.id, id);
    assert.equal(first.json.createdAt, FIXED.getTime() - 60000);
    const again = await h.api("POST", "/v1/capture", { body: { text: "Once", captureId: id } });
    assert.equal(again.status, 200);
    assert.equal(again.json.replayed, true);
    assert.equal((await h.api("POST", "/v1/capture", { body: { text: "x", captureId: "../../bad" } })).status, 400);
  });
});

describe("attachments", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_MAX_ATTACHMENT_BYTES: "1000" }); });
  after(() => h.close());

  test("put, head, get, delete", async () => {
    const put = await h.api("PUT", "/v1/attachments/tasks/t1/note.txt", { raw: "hello", headers: { "Content-Type": "application/octet-stream" } });
    assert.equal(put.status, 201);
    const head = await fetch(h.base + "/v1/attachments/tasks/t1/note.txt", { method: "HEAD", headers: { Authorization: `Bearer ${TOKEN_A}` } });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), "5");
    const get = await h.api("GET", "/v1/attachments/tasks/t1/note.txt");
    assert.equal(get.text, "hello");
    assert.equal((await h.api("DELETE", "/v1/attachments/tasks/t1/note.txt")).status, 200);
    assert.equal((await h.api("GET", "/v1/attachments/tasks/t1/note.txt")).status, 404);
  });

  test("path traversal attempts are rejected and never escape the namespace", async () => {
    const attempts = ["/v1/attachments/..%2F..%2Fsecret.txt", "/v1/attachments/%2e%2e/x", "/v1/attachments/a/..%2F..%2F..%2Fetc%2Fpasswd", "/v1/attachments/.hidden", "/v1/attachments/a%00b", "/v1/attachments/a%5Cb"];
    const nsDir = path.join(h.dataDir, sha256(TOKEN_A)), files = () => (fs.existsSync(nsDir) ? fs.readdirSync(nsDir, { recursive: true }).filter(f => /secret|passwd|hidden|^x$|\/x$|\/b$/.test(f)) : []);
    for (const p of attempts) {
      const r = await h.api("PUT", p, { raw: "x" });
      assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`);
    }
    // Raw "../" segments are normalised away by URL parsing; they still land inside the namespace.
    const outside = fs.readdirSync(h.dataDir).filter(f => f !== sha256(TOKEN_A) && !f.startsWith("_"));
    assert.deepEqual(outside, []);
    assert.ok(!fs.existsSync(path.join(h.dataDir, "secret.txt")));
    assert.deepEqual(files(), [], "a refused upload left no file in the namespace either");
  });

  test("size limit is 413", async () => {
    const r = await h.api("PUT", "/v1/attachments/big.bin", { raw: Buffer.alloc(2000) });
    assert.equal(r.status, 413);
    assert.equal(r.json.limitBytes, 1000);
    assert.equal((await h.api("GET", "/v1/attachments/big.bin")).status, 404);
  });

  test("orphan cleanup skips referenced and recent files", async () => {
    await h.api("PUT", "/v1/attachments/kept-abc.png", { raw: "1" });
    await h.api("PUT", "/v1/attachments/orphan-old.png", { raw: "2" });
    await h.api("PUT", "/v1/attachments/orphan-new.png", { raw: "3" });
    await h.api("PUT", "/v1/data", { body: snap("d", { t1: task("t1", "with file", { updatedAt: Date.now(), attachments: [{ id: "kept-abc", name: "kept.png" }] }) }) });
    const dir = path.join(h.dataDir, sha256(TOKEN_A), "attachments");
    const old = (Date.now() - 10 * 60000) / 1000;
    fs.utimesSync(path.join(dir, "orphan-old.png"), old, old);
    fs.utimesSync(path.join(dir, "kept-abc.png"), old, old);
    const dry = await h.api("POST", "/v1/attachments/orphans");
    assert.deepEqual(dry.json.orphans, ["orphan-old.png"]);
    assert.equal(dry.json.skippedRecent, 1);
    const del = await h.api("DELETE", "/v1/attachments/orphans");
    assert.deepEqual(del.json.deleted, ["orphan-old.png"]);
    assert.ok(fs.existsSync(path.join(dir, "kept-abc.png")));
    assert.ok(fs.existsSync(path.join(dir, "orphan-new.png")));
  });
});

describe("calendar feed", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" }); });
  after(() => h.close());

  test("generate, fetch without auth, revoke", async () => {
    await h.api("PUT", "/v1/data", { body: snap("d", {
      a: task("a", "Standup", { start: "2026-11-16T09:30", estimate: 15, updatedAt: Date.now() }),
    }) });
    const g = await h.api("POST", "/v1/calendar-feed");
    assert.equal(g.status, 201);
    assert.match(g.json.calendar.url, /^https:\/\/sync\.example\.com\/calendar\/tcal_[A-Za-z0-9_-]+\.ics$/);
    const r = await fetch(h.base + g.json.calendar.path);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/calendar/);
    const body = await r.text();
    assert.match(body, /SUMMARY:Standup/);
    assert.match(body, /DTSTART:20261116T093000\r\nDTEND:20261116T094500/);
    const regen = await h.api("POST", "/v1/calendar-feed");
    assert.equal((await fetch(h.base + g.json.calendar.path)).status, 404, "regenerating invalidates the old URL");
    assert.equal((await h.api("DELETE", "/v1/calendar-feed")).status, 200);
    assert.equal((await fetch(h.base + regen.json.calendar.path)).status, 404);
    assert.equal((await h.api("GET", "/v1/calendar-feed")).json.calendar, null);
  });

  test("ICS content rules", () => {
    const s = snap("d", {
      timed: task("timed", "Timed start", { start: "2026-11-20T14:00" }),
      due: task("due", "Due, all day", { due: "2026-11-21" }),
      same: task("same", "Same day", { start: "2026-11-22T08:00", due: "2026-11-22" }),
      done: task("done", "Done task", { status: "done", due: "2026-11-21" }),
      arch: task("arch", "Archived", { status: "archived", due: "2026-11-21" }),
      ref: task("ref", "Reference", { status: "reference", due: "2026-11-21" }),
      del: task("del", "Deleted", { deletedAt: 5, due: "2026-11-21" }),
      paused: task("paused", "In paused project", { projectId: "p2", due: "2026-11-21" }),
      inproj: task("inproj", "In active project; with, commas", { projectId: "p1", due: "2026-11-23", notes: "SECRET NOTES", tags: ["secret-tag"] }),
      dateonly: task("dateonly", "Date-only start", { start: "2026-11-24" }),
    }, { projects: { p1: { id: "p1", name: "Active", status: "active" }, p2: { id: "p2", name: "Paused", status: "someday" } } });
    const ics = buildIcs(s, { now: Date.UTC(2026, 10, 15) });
    const count = (ics.match(/BEGIN:VEVENT/g) || []).length;
    assert.equal(count, 4); // timed, due, same (once), inproj
    assert.match(ics, /UID:timed-start@trellis-sync\r\nDTSTAMP:20261115T000000Z\r\nDTSTART:20261120T140000\r\nDTEND:20261120T143000/);
    assert.match(ics, /DTSTART;VALUE=DATE:20261121\r\nDTEND;VALUE=DATE:20261122/);
    assert.match(ics, /SUMMARY:In active project\\; with\\, commas/);
    assert.doesNotMatch(ics, /Done task|Archived|Reference|Deleted|paused project|SECRET|secret-tag|Date-only/);
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
    assert.ok(ics.split("\r\n").every(l => Buffer.byteLength(l) <= 75));
  });
});
