"use strict";
// Round 10 command-line gaps (FULL-TASKWARRIOR round 10, bugs 4–7, rows 105/107/108/110/112/122/123/138/211/213/214/224–227)
// and the web page's WebDAV relay (FULL-SUPERPROD SP-D04), against a live test server (R10C-xx):
// nested projects, undo after denotate, +ACTIVE / +COMPLETED / +DELETED, filter-then-command with the bulk confirmation,
// count / append / prepend / duplicate / purge / context / import, the text reports, rc settings and user aliases, and
// /v1/webdav with the app's own WebDavTransport going through it.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const { runCli, tmpConfig } = require("./cli-helpers");

const json = r => { assert.equal(r.code, 0, r.err); return JSON.parse(r.out); };
const FIXTURE = path.resolve(__dirname, "../../app/test/fixtures/tw-export.json");
const APP_SYNC = path.resolve(__dirname, "../../app/js/sync/sync.js");

describe("R10C-01..04 bugs: nested projects, undo after denotate, virtual tags; filter + command", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  const wid = async word => json(await cli(["--json", "list", word]))[0].wid;
  before(async () => { h = await startApp(); cfg = tmpConfig(); });
  after(() => h.close());

  test("R10C-01 project:Home.Garden nests Garden under Home, reusing projects that exist", async () => {
    let r = await cli(["add", "Prune", "roses", "project:Home.Garden"]);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Created project 'Home'\.\nCreated project 'Home\.Garden'\./);
    r = await cli(["add", "Weed", "beds", "project:Home.Garden"]); assert.doesNotMatch(r.out, /Created project/);
    r = await cli(["add", "Fix", "tap", "project:Home.Kitchen"]); assert.match(r.out, /Created project 'Home\.Kitchen'\./); assert.doesNotMatch(r.out, /Created project 'Home'\./);
    const ps = (await h.api("GET", "/v1/projects")).json.projects;
    const home = ps.filter(p => p.name === "Home"); assert.equal(home.length, 1);
    assert.deepEqual(ps.filter(p => p.parentId === home[0].id).map(p => p.name).sort(), ["Garden", "Kitchen"]);
    assert.deepEqual(json(await cli(["--json", "projects"])).map(p => p.name), ["Home", "Home.Garden", "Home.Kitchen"]);
    assert.deepEqual(json(await cli(["--json", "list", "project:Home"])).map(t => t.title).sort(), ["Fix tap", "Prune roses", "Weed beds"], "project:Home includes sub-projects");
    const m = await cli([String(await wid("tap")), "modify", "project:Work.Admin"]); assert.match(m.out, /Created project 'Work'\.\nCreated project 'Work\.Admin'\./);
  });

  test("R10C-02 undo after a denotate puts the note back, and the earlier annotate and modify stay undoable", async () => {
    await cli(["add", "Gamma", "task"]); await cli(["list"]);
    const g = String(await wid("Gamma"));
    await cli([g, "modify", "priority:L"]);
    await cli([g, "annotate", "keep", "this", "note"]);
    const before = json(await cli(["--json", g])).comments[0];
    assert.match((await cli([g, "denotate", "keep"])).out, /Removed the annotation/);
    let r = await cli(["undo"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Put back the annotation 'keep this note'/);
    assert.deepEqual(json(await cli(["--json", g])).comments, [before], "the same comment: id, text and time");
    r = await cli(["undo"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Removed the annotation added/);
    r = await cli(["undo"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Reverted the modification/);
    const t = json(await cli(["--json", g])); assert.equal(t.priority, 0); assert.deepEqual(t.comments, []);
    // an annotation already removed elsewhere is skipped, not a stuck journal
    await cli([g, "modify", "priority:M"]); await cli([g, "annotate", "gone", "soon"]);
    const c = json(await cli(["--json", g])).comments[0];
    assert.equal((await h.api("DELETE", `/v1/tasks/${t.id}/comments/${c.id}`)).status, 200);
    r = await cli(["undo"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /was already removed/);
    // the modify before it is still guarded: the task changed elsewhere (that delete), so it is refused, not overwritten
    r = await cli(["undo"]); assert.equal(r.code, 1); assert.match(r.err, /changed after this client modified it/);
    assert.equal(json(await cli(["--json", g])).priority, 2);
    // the restore route: the comment's own id and time; the same id twice is unchanged; bad restore data is refused
    const add = await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "back", restore: { id: "cmt1", at: 1700000000000 } } });
    assert.equal(add.status, 201); assert.deepEqual(add.json.comment, { id: "cmt1", text: "back", at: 1700000000000 });
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "back", restore: { id: "cmt1", at: 1700000000000 } } })).status, 200);
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "x", restore: { id: "../x", at: 1 } } })).status, 400);
  });

  test("R10C-03 +ACTIVE lists every started task; all +COMPLETED / +DELETED / -COMPLETED match the real status", async () => {
    await cli(["add", "Alpha"]); await cli(["add", "Beta"]); await cli(["list"]);
    await cli([String(await wid("Alpha")), "start"]); await cli([String(await wid("Beta")), "start"]);
    assert.deepEqual(json(await cli(["--json", "list", "+ACTIVE"])).map(t => t.title).sort(), ["Alpha", "Beta"]);
    assert.deepEqual(json(await cli(["--json", "list", "(", "+ACTIVE", "or", "+OVERDUE", ")"])).map(t => t.title).sort(), ["Alpha", "Beta"]);
    await cli([String(await wid("Alpha")), "stop"]); await cli([String(await wid("Beta")), "stop"]);
    await cli([String(await wid("Alpha")), "done"]);
    await cli(["list"]); await cli([String(await wid("Beta")), "delete", "--yes"]);
    assert.deepEqual(json(await cli(["--json", "all", "+COMPLETED"])).map(t => t.title), ["Alpha"]);
    assert.deepEqual(json(await cli(["--json", "all", "+DELETED"])).map(t => t.title), ["Beta"]);
    assert.deepEqual(json(await cli(["--json", "list", "+COMPLETED"])).map(t => t.title), ["Alpha"], "the tag widens list like status:completed");
    const notDone = json(await cli(["--json", "all", "-COMPLETED"])).map(t => t.title);
    assert.ok(notDone.includes("Beta") && !notDone.includes("Alpha"));
    assert.ok(!json(await cli(["--json", "all", "+PENDING"])).some(t => t.title === "Alpha" || t.title === "Beta"));
  });

  test("R10C-04 a filter and no ids runs on every match (modify, done, annotate, append), asking first above the bulk limit", async () => {
    for (const n of ["B1", "B2", "B3", "B4"]) await cli(["add", n, "+bulk"]);
    let r = await cli(["+bulk", "modify", "priority:M"], { ttyIn: true, stdin: "n\n" });
    assert.equal(r.code, 1); assert.match(r.err, /This command will change 4 tasks\. Proceed\?/); assert.match(r.out, /No changes made/);
    assert.ok(json(await cli(["--json", "list", "+bulk"])).every(t => t.priority === 0));
    r = await cli(["+bulk", "modify", "priority:M"], { ttyIn: true, stdin: "y\n" }); assert.equal(r.code, 0, r.err);
    assert.ok(json(await cli(["--json", "list", "+bulk"])).every(t => t.priority === 2));
    r = await cli(["rc.bulk=10", "+bulk", "annotate", "batch", "note"], { ttyIn: true }); assert.equal(r.code, 0, r.err); assert.doesNotMatch(r.err, /Proceed/, "rc.bulk raises the limit");
    assert.ok(json(await cli(["--json", "list", "+bulk"])).every(t => t.comments.length === 1));
    r = await cli(["+bulk", "B2", "append", "later"]); assert.equal(r.code, 0, r.err); // filter words AND together
    assert.deepEqual(json(await cli(["--json", "list", "+bulk"])).map(t => t.title).sort(), ["B1", "B2 later", "B3", "B4"]);
    // a lower limit from the rc file (Taskwarrior's bulk setting)
    assert.equal((await cli(["config", "bulk", "1"])).code, 0);
    await cli(["list"]); r = await cli([`${await wid("B3")},${await wid("B4")}`, "done"], { ttyIn: true, stdin: "n\n" });
    assert.match(r.err, /change 2 tasks/); assert.equal(json(await cli(["--json", "list", "+bulk"])).length, 4);
    r = await cli(["rc.confirmation=off", "+bulk", "done"], { ttyIn: true }); assert.equal(r.code, 0, r.err);
    await cli(["config", "bulk"]);
    assert.equal(json(await cli(["--json", "list", "+bulk"])).length, 0);
    r = await cli(["+nomatch", "done"]); assert.equal(r.code, 1); assert.match(r.out, /No matches/);
    r = await cli(["done"]); assert.equal(r.code, 2); assert.match(r.err, /needs task ids or a filter/);
  });
});

describe("R10C-05..07 count, append, prepend, duplicate, purge, import, context", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  const wid = async word => json(await cli(["--json", "list", word]))[0].wid;
  before(async () => { h = await startApp(); cfg = tmpConfig(); });
  after(() => h.close());

  test("R10C-05 count, append, prepend, duplicate with modifications, and their undo", async () => {
    await cli(["add", "Read", "book", "+fun", "due:2026-12-24"]); await cli(["add", "Walk", "+fun"]); await cli(["add", "Taxes"]);
    let r = await cli(["count"]); assert.equal(r.out, "3\n");
    assert.equal((await cli(["+fun", "count"])).out, "2\n");
    await cli(["list"]);
    const b = String(await wid("book"));
    assert.match((await cli([b, "append", "today"])).out, /Appended to task \d+: 'Read book today'/);
    assert.match((await cli([b, "prepend", "Really"])).out, /'Really Read book today'/);
    r = await cli([b, "duplicate", "due:2026-12-31", "+copy"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Created task \d+ 'Really Read book today' \(a duplicate of task/);
    const both = json(await cli(["--json", "list", "book"]));
    assert.equal(both.length, 2);
    const copy = both.find(t => t.tags.includes("copy"));
    assert.equal(copy.due, "2026-12-31"); assert.deepEqual(copy.tags.sort(), ["copy", "fun"]); assert.notEqual(copy.id, both.find(t => t !== copy).id);
    assert.match((await cli(["undo"])).out, /Removed the added task/);
    assert.equal(json(await cli(["--json", "list", "book"])).length, 1);
    await cli(["undo"]); await cli(["undo"]);
    assert.equal(json(await cli(["--json", "list", "book"]))[0].title, "Read book");
    assert.equal((await cli(["count", "status:completed"])).out, "0\n");
  });

  test("R10C-06 purge removes deleted tasks for good (tombstone), only deleted ones, and asks or needs --yes", async () => {
    await cli(["list"]);
    const t = json(await cli(["--json", "list", "Taxes"]))[0];
    let r = await cli([String(t.wid), "purge", "--yes"]); assert.equal(r.code, 2); assert.match(r.err, /is not deleted/);
    await cli([String(t.wid), "delete", "--yes"]);
    r = await cli(["purge"]); assert.equal(r.code, 2); assert.match(r.err, /can't be undone/, "no terminal and no --yes: refused");
    r = await cli(["purge"], { ttyIn: true, stdin: "n\n" }); assert.equal(r.code, 1);
    r = await cli(["Taxes", "purge", "--yes"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Purged task 'Taxes'/);
    assert.equal((await h.api("GET", `/v1/tasks/${t.id}?deleted=1`)).status, 404);
    const snap = (await h.api("GET", "/v1/data")).json;
    assert.ok(!snap.tasks[t.id] && snap.tombstones[t.id] > 0);
    assert.equal((await h.api("DELETE", `/v1/tasks/${json(await cli(["--json", "list", "Walk"]))[0].id}?purge=1`)).status, 409, "a live task can't be purged");
  });

  test("R10C-07 import reads a Taskwarrior export through the app's importer; a second import updates instead of duplicating", async () => {
    let r = await cli(["import", FIXTURE]); assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Imported 5 tasks: 5 added, 0 updated; 2 projects created\./);
    const all = json(await cli(["--json", "all"]));
    const fence = all.find(t => t.title === "Paint the fence");
    assert.ok(fence); assert.deepEqual(fence.tags.sort(), ["outdoor", "weekend"]); assert.equal(fence.priority, 3);
    assert.equal(fence.comments[0].text, "Check the colour with Sam");
    assert.equal(json(await cli(["--json", "list", "project:Home.Garden"]))[0].title, "Paint the fence");
    const paint = all.find(t => t.title === "Buy paint");
    assert.ok(fence.relations.some(x => x.kind === "blocked" && x.taskId === paint.id)); assert.ok(paint.relations.some(x => x.kind === "blocking" && x.taskId === fence.id));
    assert.ok(all.find(t => t.title === "File taxes").completedAt);
    assert.equal(all.filter(t => t.title === "Pay rent").length, 1, "the repeating series is one task"); assert.ok(all.find(t => t.title === "Pay rent").recurrence);
    r = await cli(["import", "-"], { stdin: fs.readFileSync(FIXTURE, "utf8") }); assert.equal(r.code, 0, r.err);
    assert.match(r.out, /5 tasks: 0 added, 5 updated/);
    assert.equal(json(await cli(["--json", "all", "fence"])).length, 1);
    // a task the CLI exported comes back onto itself
    const exp = JSON.parse((await cli(["export", "Walk"])).out); exp[0].description = "Walk the dog";
    r = await cli(["import", "-"], { stdin: JSON.stringify(exp) }); assert.match(r.out, /0 added, 1 updated/);
    assert.equal(json(await cli(["--json", "list", "Walk"]))[0].title, "Walk the dog");
    r = await cli(["import", "-"], { stdin: "not json" }); assert.notEqual(r.code, 0); assert.match(r.err, /not valid JSON|not a Taskwarrior/);
  });

  test("R10C-08 context define / list / set / none / delete, shared with the app's contexts; reports and add follow it", async () => {
    let r = await cli(["context", "list"]); assert.equal(r.code, 0); assert.match(r.out, /No contexts defined/);
    r = await cli(["context", "define", "fun", "+fun"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Context 'fun' defined/);
    const s = (await h.api("GET", "/v1/data")).json;
    assert.equal(s.settings.twContexts[0].name, "fun"); assert.equal(s.settings.twContexts[0].filter, "+fun"); assert.ok(s.settingsMeta.twContexts > 0, "stamped for the settings merge");
    assert.match((await cli(["context", "list"])).out, /fun\s+\+fun/);
    assert.match((await cli(["context", "fun"])).out, /Context 'fun' set/);
    const shown = json(await cli(["--json", "list"])).map(t => t.title);
    assert.ok(shown.length && shown.every(t => /book|Walk/.test(t)), shown.join());
    assert.match((await cli(["list"])).out, /Context 'fun' is active/);
    assert.ok(json(await cli(["--json", "rc.context=none", "list"])).some(t => t.title === "Paint the fence"), "rc.context=none for one command");
    r = await cli(["add", "Picnic"]); assert.equal(r.code, 0, r.err);
    assert.deepEqual(json(await cli(["--json", "list", "Picnic"]))[0].tags, ["fun"], "the context's write default");
    assert.equal((await cli(["count"])).out, "3\n");
    assert.match((await cli(["context"])).out, /Context 'fun' is active \(filter: \+fun\)/);
    assert.match((await cli(["context", "none"])).out, /cleared/);
    assert.ok(json(await cli(["--json", "list"])).length > 3);
    r = await cli(["context", "define", "fun", "+fun", "or", "+outdoor"]); assert.equal(r.code, 0); // same name: a new filter
    assert.equal((await h.api("GET", "/v1/contexts")).json.contexts.length, 1);
    r = await cli(["context", "nope"]); assert.equal(r.code, 2); assert.match(r.err, /no context named/);
    r = await cli(["context", "delete", "fun"]); assert.equal(r.code, 0, r.err);
    const after2 = (await h.api("GET", "/v1/data")).json;
    assert.deepEqual(after2.settings.twContexts, []); assert.ok(Object.keys(after2.settingsTombstones.twContexts).length === 1);
    assert.ok(require("../vendor/sync-merge.js").SYNC_KEYS.includes("twContexts"), "contexts travel between devices");
  });
});

describe("R10C-09..10 text reports, rc settings and aliases", () => {
  let h, cfg;
  const now = new Date(2026, 11, 2, 10, 0);
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg, now }, o));
  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    const day = (d, hh = 9) => new Date(2026, 10, d, hh).getTime();
    const T = (id, title, extra) => Object.assign({ v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: day(1), updatedAt: day(1), deletedAt: null }, extra);
    const tasks = {
      t1: T("t1", "Overdue thing", { due: "2026-11-30", projectId: "pH" }), t2: T("t2", "Due soon", { due: "2026-12-10", projectId: "pG", tags: ["x"] }),
      t3: T("t3", "Done one", { status: "done", completedAt: day(20), projectId: "pG" }), t4: T("t4", "Gone", { deletedAt: day(25), createdAt: day(10) }),
      t5: T("t5", "Later", { createdAt: day(28), comments: [{ id: "c", text: "n", at: day(28) }] }),
    };
    const projects = { pH: { id: "pH", name: "Home", status: "active" }, pG: { id: "pG", name: "Garden", parentId: "pH", status: "active" } };
    assert.equal((await h.api("PUT", "/v1/data", { body: { format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks, projects, settings: {}, tombstones: {} } })).status, 200);
  });
  after(() => h.close());

  test("R10C-09 calendar, summary, burndown, history and stats (text and --json)", async () => {
    let r = await cli(["calendar"]); assert.equal(r.code, 0, r.err);
    assert.match(r.out, /December 2026/); assert.match(r.out, /January 2027/); assert.match(r.out, / Mo Tu We Th Fr Sa Su/);
    assert.match(r.out, />\s?2/, "today marked"); assert.match(r.out, /\*10/, "a due day marked"); assert.match(r.out, /2026-12-10\s+Due soon/);
    r = await cli(["calendar", "2026-11"]); assert.match(r.out, /November 2026/); assert.match(r.out, /!30/, "an overdue day"); assert.doesNotMatch(r.out, /December/);
    assert.equal((await cli(["calendar", "2027"])).out.match(/ 2027/g).length >= 12, true);
    r = await cli(["summary"]); assert.match(r.out, /^Project\s+Remaining\s+Avg age\s+Complete/m); assert.match(r.out, /^Home\s+2\s+\S+\s+33%/m); assert.match(r.out, /^ {2}Garden\s+1\s+\S+\s+50%/m);
    assert.deepEqual(json(await cli(["--json", "summary"])).map(x => [x.project, x.remaining, x.done]), [["Home", 2, 1], ["Home.Garden", 1, 1]]);
    for (const p of ["burndown.daily", "burndown.weekly", "burndown.monthly", "burndown"]) { r = await cli([p]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Burndown/); }
    const bd = json(await cli(["--json", "burndown.monthly"])); assert.deepEqual(bd[bd.length - 1], { period: "2026-12", pending: 3, started: 0, done: 1 });
    const hi = json(await cli(["--json", "history.monthly"])); assert.deepEqual(hi.map(x => [x.period, x.added, x.completed, x.deleted]), [["2026-11", 5, 1, 1]]);
    assert.match((await cli(["history"])).out, /^Total\s+5\s+1\s+1\s+3/m);
    assert.equal((await cli(["history.annual"])).code, 0); assert.equal((await cli(["history.weekly"])).code, 0); assert.equal((await cli(["history.daily"])).code, 0);
    const st = json(await cli(["--json", "stats"]));
    assert.equal(st.pending, 3); assert.equal(st.completed, 1); assert.equal(st.deleted, 1); assert.equal(st.total, 5); assert.equal(st.annotations, 1); assert.equal(st.projects, 2);
    assert.match((await cli(["stats"])).out, /^Pending\s+3$/m);
    assert.equal(json(await cli(["--json", "+x", "stats"])).total, 1, "a filter narrows the report");
  });

  test("R10C-10 rc.<name>=<value> overrides, the rc file, user aliases, default.command and their safety", async () => {
    let r = await cli(["rc.defaultwidth:40", "list"]); assert.equal(r.code, 0, r.err);
    assert.ok(r.out.split("\n").every(l => l.length <= 40), r.out);
    r = await cli(["rc.alias.xyz=list", "xyz"]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Overdue thing/);
    r = await cli(["rc.nonsense=1", "count"]); assert.match(r.err, /unknown setting rc\.nonsense/); assert.equal(r.out, "4\n", "count: every task that is not deleted");
    r = await cli(["config", "alias.od", "list", "+OVERDUE"]); assert.equal(r.code, 0, r.err);
    const rc = path.join(cfg, "trellisrc");
    assert.equal(fs.statSync(rc).mode & 0o777, 0o600);
    assert.deepEqual(json(await cli(["--json", "od"])).map(t => t.title), ["Overdue thing"]);
    await cli(["config", "default.command", "list"]); await cli(["config", "defaultwidth", "50"]);
    r = await cli([]); assert.match(r.out, /Later/, "default.command runs list (next would show it too, but list has St)"); assert.match(r.out, /\bSt\b/);
    assert.match((await cli(["config"])).out, /alias\.od=list \+OVERDUE/);
    r = await cli(["config", "alias.done", "delete"]); assert.equal(r.code, 2); assert.match(r.err, /can't replace it/);
    r = await cli(["config", "bogus", "1"]); assert.equal(r.code, 2);
    await cli(["config", "default.command"]); assert.doesNotMatch(fs.readFileSync(rc, "utf8"), /default\.command/);
    fs.writeFileSync(path.join(cfg, "more.rc"), "alias.ls2=list\n", { mode: 0o600 });
    fs.appendFileSync(rc, "include more.rc\n");
    assert.equal((await cli(["ls2"])).code, 0);
    fs.writeFileSync(rc, "alias.loop=loop\n", { mode: 0o600 }); r = await cli(["loop"]); assert.equal(r.code, 2); assert.match(r.err, /refers to itself/);
    fs.writeFileSync(rc, "alias.x=list\n"); fs.chmodSync(rc, 0o666);
    r = await cli(["x"]); assert.equal(r.code, 2); assert.match(r.err, /other users can change it/);
    fs.rmSync(rc);
  });
});

describe("R10C-11 the WebDAV relay for the plain web page (/v1/webdav) with the app's WebDavTransport", { skip: fs.existsSync(APP_SYNC) ? false : "the app is not next to the server" }, () => {
  let h, dav, davBase, files, seen;
  before(async () => {
    files = new Map(); seen = [];
    dav = http.createServer((req, res) => { // a minimal WebDAV folder server that sends no CORS headers
      let body = ""; req.on("data", c => { body += c; }); req.on("end", () => {
        seen.push({ m: req.method, u: req.url, auth: req.headers.authorization || "", cookie: req.headers.cookie || "" });
        if (req.headers.authorization !== "Basic " + Buffer.from("me:pw").toString("base64")) { res.writeHead(401); return res.end(); }
        const p = decodeURIComponent(req.url);
        if (req.method === "MKCOL") { res.writeHead(201); return res.end(); }
        if (req.method === "PUT") { files.set(p, body); res.writeHead(201); return res.end(); }
        if (req.method === "GET") { if (!files.has(p)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": "application/json" }); return res.end(files.get(p)); }
        if (req.method === "DELETE") { files.delete(p); res.writeHead(204); return res.end(); }
        if (req.method === "PROPFIND") {
          const items = [...files.keys()].filter(k => k.startsWith(p)).map(k => `<d:response><d:href>${encodeURI(k)}</d:href><d:propstat><d:prop><d:getlastmodified>Wed, 02 Dec 2026 10:00:00 GMT</d:getlastmodified></d:prop></d:propstat></d:response>`).join("");
          res.writeHead(207, { "Content-Type": "application/xml" }); return res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${encodeURI(p)}</d:href></d:response>${items}</d:multistatus>`);
        }
        res.writeHead(405); res.end();
      });
    });
    await new Promise(r => dav.listen(0, "127.0.0.1", r));
    davBase = `http://127.0.0.1:${dav.address().port}/dav/me`;
    h = await startApp({ TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS: "127.0.0.1" });
  });
  after(async () => { await h.close(); await new Promise(r => dav.close(r)); });

  test("saves the folder, relays PROPFIND / MKCOL / PUT / GET / DELETE inside it, and refuses everything else", async () => {
    assert.deepEqual((await h.api("GET", "/v1/webdav")).json, { enabled: true, url: null });
    assert.equal((await h.api("POST", "/v1/webdav/request", { body: { method: "GET", url: davBase + "/x" } })).status, 409, "no folder saved yet");
    assert.equal((await h.api("PUT", "/v1/webdav", { body: { url: davBase } })).json.url, davBase + "/");
    const auth = "Basic " + Buffer.from("me:pw").toString("base64");
    const rq = body => h.api("POST", "/v1/webdav/request", { body });
    let r = await rq({ method: "PUT", url: davBase + "/f.json", headers: { Authorization: auth, "Content-Type": "application/json", Cookie: "s=1", "X-Other": "1" }, body: "{\"a\":1}" });
    assert.equal(r.status, 200); assert.equal(r.json.status, 201);
    assert.equal(seen[seen.length - 1].cookie, "", "only Authorization, Depth and Content-Type are passed on");
    r = await rq({ method: "GET", url: davBase + "/f.json", headers: { Authorization: auth } }); assert.equal(r.json.body, "{\"a\":1}"); assert.equal(r.json.headers["content-type"], "application/json");
    assert.equal((await rq({ method: "GET", url: davBase + "/f.json" })).json.status, 401, "the WebDAV password comes from the page each time");
    for (const url of [davBase.replace("/dav/me", "/dav/other") + "/f", davBase + "/../other/f", davBase + "%2f..%2fx", davBase.replace("127.0.0.1", "localhost") + "/f", "http://127.0.0.1:1/dav/me/f"]) assert.equal((await rq({ method: "GET", url, headers: { Authorization: auth } })).status, 403, url);
    assert.equal((await rq({ method: "POST", url: davBase + "/f", headers: { Authorization: auth } })).status, 400);
    assert.equal((await rq({ method: "GET", url: davBase + "/f", headers: { Authorization: "Bearer abc" } })).status, 400);
    // API tokens can't use it
    const tok = await h.api("POST", "/v1/api-tokens", { body: { label: "t", scopes: ["read", "write"] } });
    assert.equal(tok.status, 201);
    assert.equal((await h.api("GET", "/v1/webdav", { token: tok.json.token })).status, 403);
    assert.equal((await h.api("GET", "/v1/contexts", { token: tok.json.token })).status, 200, "contexts: read scope");
  });

  test("the app's WebDavTransport falls back to the relay when the direct request is refused (no CORS) and two devices sync", async () => {
    const S = require(APP_SYNC);
    const corsRefused = async () => { throw new TypeError("Failed to fetch"); }; // what a browser does without CORS headers
    const proxy = { base: h.base, token: TOKEN_A, fetch: (u, o) => fetch(u, o) };
    const mk = () => S.WebDavTransport({ url: davBase, username: "me", password: "pw", fetch: corsRefused, proxy });
    const A = mk();
    const name = S.fileName("devA");
    await A.write(name, JSON.stringify({ hello: 1 }));
    assert.equal(A.via, "proxy");
    const B = mk(); const list = await B.list();
    assert.ok(list.some(f => f.name === name), JSON.stringify(list));
    assert.equal(JSON.parse(await B.read(list.find(f => f.name === name).id)).hello, 1);
    await B.remove(list.find(f => f.name === name).id); assert.equal((await B.list()).length, 0);
    // a server that answers directly (CORS allowed) is used directly
    const C = S.WebDavTransport({ url: davBase, username: "me", password: "pw", fetch: (u, o) => fetch(u, o), proxy });
    await C.list(); assert.equal(C.via, "auto");
    // a different folder in the page: the relay saves the new address first
    await S.WebDavTransport({ url: davBase + "/sub", username: "me", password: "pw", fetch: corsRefused, proxy }).list();
    assert.equal((await h.api("GET", "/v1/webdav")).json.url, davBase + "/sub/");
  });

  test("private addresses need the operator's allow list; TRELLIS_SYNC_WEBDAV_PROXY=0 turns the relay off", async () => {
    const h2 = await startApp();
    try {
      assert.equal((await h2.api("PUT", "/v1/webdav", { body: { url: davBase } })).status, 400, "plain http is refused");
      assert.equal((await h2.api("PUT", "/v1/webdav", { body: { url: "https://127.0.0.1:" + dav.address().port + "/dav" } })).status, 200);
      const r = await h2.api("POST", "/v1/webdav/request", { body: { method: "GET", url: "https://127.0.0.1:" + dav.address().port + "/dav/x" } });
      assert.equal(r.status, 403); assert.match(r.text, /private network/);
    } finally { await h2.close(); }
    const h3 = await startApp({ TRELLIS_SYNC_WEBDAV_PROXY: "0" });
    try { assert.equal((await h3.api("GET", "/v1/webdav")).status, 404); } finally { await h3.close(); }
  });
});

describe("R10C-12 the new commands on an end-to-end encrypted sync space (snapshot operations)", { skip: fs.existsSync(APP_SYNC) ? false : "the app is not next to the server" }, () => {
  let h, S, ring, cfg;
  const PASS = "correct horse battery staple";
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg, env: { TRELLIS_PASSPHRASE: PASS } }, o));
  async function appRead() { return S.parseSnapshot(await ring.decode(JSON.stringify((await h.api("GET", "/v1/data")).json))); }
  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    S = require(APP_SYNC); ring = S.Keyring({ on: true }); await ring.unlock(PASS);
    const t = { v: 2, id: "a1", title: "Sealed task", notes: "", status: "next", contexts: [], tags: ["home"], priority: 0, createdAt: Date.now() - 1000, updatedAt: Date.now() - 1000, deletedAt: null };
    const env = JSON.parse(await ring.encode(JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "app-1", savedAt: Date.now(), tasks: { a1: t }, projects: {}, pages: {}, settings: {}, settingsMeta: {}, settingsTombstones: {}, tombstones: {} }), { deviceId: "app-1", savedAt: Date.now() }));
    assert.equal((await h.api("PUT", "/v1/data", { body: env })).status, 200);
  });
  after(() => h.close());

  test("import, duplicate, purge, context and nested projects are sealed again and the app reads them", async () => {
    let r = await cli(["import", FIXTURE]); assert.equal(r.code, 0, r.err); assert.match(r.out, /5 added/);
    await cli(["list"]);
    r = await cli(["Sealed", "duplicate"]); assert.equal(r.code, 0, r.err);
    r = await cli(["add", "Nested", "project:Work.Admin"]); assert.equal(r.code, 0, r.err);
    r = await cli(["context", "define", "home", "+home"]); assert.equal(r.code, 0, r.err);
    assert.match((await cli(["context", "list"])).out, /home\s+\+home/);
    await cli(["list"]); await cli(["Buy", "paint", "delete", "--yes"]);
    r = await cli(["paint", "purge", "--yes"]); assert.equal(r.code, 0, r.err);
    const s = await appRead();
    const titles = Object.values(s.tasks).map(t => t.title);
    assert.equal(titles.filter(t => t === "Sealed task").length, 2); assert.ok(titles.includes("Paint the fence")); assert.ok(!titles.includes("Buy paint"));
    assert.ok(Object.keys(s.tombstones).length >= 1);
    assert.equal(s.settings.twContexts[0].name, "home");
    const work = Object.values(s.projects).find(p => p.name === "Work"); assert.ok(Object.values(s.projects).some(p => p.name === "Admin" && p.parentId === work.id));
  });
});
