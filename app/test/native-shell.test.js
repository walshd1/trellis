/* Round 10 clean-room build, wave D: js/platform/native-shell.js and the files.js preview whitelist (W13N-xx), clock pinned.
   N8 safe links and previews, 26 tray tooltip, 301 window options, 249 local API handler (fake app, the real quick-add
   parser), 201 calendar push (fake platform.cal), 27 / 246 App Group queue and snapshot, SP-FD08 desktop close warning
   (fake Tauri event bridge).
   Run: node app/test/native-shell.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const W = require("../js/platform/native-shell.js");
const { QuickAdd } = require("../js/core/parse.js");
const NOW = new Date(2026, 10, 17, 10, 0, 0);
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const tick = ms => new Promise(r => setTimeout(r, ms));

/* the index.html stub defines W13D.safeHref before anything else loads: the same rules */
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const stubSrc = (/<script>(var W13D=[\s\S]*?)<\/script>/.exec(html) || [])[1];
const stubBox = { setTimeout: () => 0, window: {}, document: {}, Promise };
vm.runInNewContext(stubSrc.replace(/;setTimeout\([\s\S]*$/, ";this.W13D=W13D;"), stubBox);

/* fake app for the local API: an in-memory store with the app's rules that matter here */
function fakeApp() {
  const tasks = {}, projects = {}, settings = { areas: [], people: [{ id: "p1", name: "Ann" }] }; let seq = 0;
  const id = () => "t" + (++seq);
  const create = f => { const t = Object.assign({ id: id(), title: "", notes: "", status: "inbox", contexts: [], tags: [], relations: [], createdAt: NOW.getTime() + seq, deletedAt: null, completedAt: null }, f); tasks[t.id] = t; return t; };
  return {
    tasks: () => Object.values(tasks), task: k => tasks[k] || null, projects: () => Object.values(projects), project: k => projects[k] || null, settings: () => settings, saveSettings() {}, saveProject() {}, newId: id,
    quickAdd: input => { const p = QuickAdd.parse(input, { mode: "mindwtr", now: NOW, settings: { detectDates: true, cleanDates: true } }); return create({ title: p.title, contexts: p.contexts || [], tags: p.tags || [], due: p.due || null, start: p.start || null }); },
    create, update: (k, patch) => Object.assign(tasks[k], patch),
    complete: k => { const t = tasks[k]; t.status = "done"; t.completedAt = NOW.getTime(); if (t.recurrence) { const nx = create({ title: t.title, recurrence: t.recurrence, relations: [{ kind: "copiedfrom", taskId: k }] }); t.relations = [{ kind: "copiedto", taskId: nx.id }]; } },
    archive: k => { tasks[k].status = "archived"; }, trash: k => { tasks[k].deletedAt = 1; }, restore: k => { tasks[k].deletedAt = null; },
    reopen: (k, st) => Object.assign(tasks[k], { status: st, completedAt: null, cancelled: false }),
    createProject: f => { const p = Object.assign({ id: id(), sections: [] }, f); projects[p.id] = p; return p; },
  };
}
const TOKEN = "a".repeat(64);
function api(over = {}, locked = () => false, step = 100) {
  let clock = 0; // each request 100 ms after the previous one (step 0: all in the same instant, for the rate limit)
  const cfg = Object.assign({ token: TOKEN, port: 47821, allowChanges: true, allowArchive: true, allowDelete: true, origin: "" }, over);
  const app = fakeApp();
  const h = W.createApi({ cfg: () => cfg, locked, app, now: () => NOW.getTime() + (clock += step) });
  const call = (method, p, o = {}) => h.handle({ method, path: p, headers: Object.assign({ host: "127.0.0.1:47821", authorization: "Bearer " + TOKEN }, o.headers || {}), body: o.body === undefined ? "" : JSON.stringify(o.body) });
  return { cfg, app, call };
}

(async () => {
  await ok("W13N-01 N8 safeHref: javascript:, vbscript:, file: and data: are refused; data images only in previews; stub = module", () => {
    for (const S of [W, stubBox.W13D]) {
      assert.strictEqual(S.safeHref("javascript:alert(1)"), null);
      assert.strictEqual(S.safeHref(" JaVa\tScRiPt:alert(1)"), null, "case and whitespace tricks");
      assert.strictEqual(S.safeHref("\u0001javascript:alert(1)"), null);
      assert.strictEqual(S.safeHref("vbscript:msgbox"), null);
      assert.strictEqual(S.safeHref("file:///etc/passwd"), null);
      assert.strictEqual(S.safeHref("data:text/html,<script>alert(1)</script>"), null);
      assert.strictEqual(S.safeHref("data:image/png;base64,AAAA"), null, "not as a link");
      assert.strictEqual(S.safeHref("data:image/png;base64,AAAA", { preview: true }), "data:image/png;base64,AAAA");
      assert.strictEqual(S.safeHref("data:image/svg+xml;base64,AAAA", { preview: true }), null, "SVG can carry script");
      assert.strictEqual(S.safeHref("https://example.org/a?b=1"), "https://example.org/a?b=1");
      assert.strictEqual(S.safeHref("mailto:ann@example.org"), "mailto:ann@example.org");
      assert.strictEqual(S.safeHref("trellis://open?id=1"), "trellis://open?id=1");
    }
  });

  await ok("W13N-02 N8 previews: image/svg+xml, HTML, XHTML and XML are offered as a download, never inline", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "js", "objects", "files.js"), "utf8");
    const box = { FileObj: {}, Store: { on() {} }, S: { ui: {} }, LX: (k, f) => f, LXP: () => (k, f) => f, L: k => k, ACT: {}, AFTER: [], addStyle() {}, esc: s => String(s), ic: () => "", console, document: { addEventListener() {}, getElementById: () => null } };
    const tag = fs.readFileSync(path.join(__dirname, "..", "js", "core", "html-tag.js"), "utf8"); // files.js builds its markup with it
    vm.runInNewContext(tag + "\nthis.HtmlTag = HtmlTag;\n" + src + "\nthis.FilesUI = FilesUI;", box);
    const pk = (type, name, kind) => box.FilesUI.previewKind({ type, name, kind });
    assert.strictEqual(pk("image/svg+xml", "logo.svg", "image"), "other");
    assert.strictEqual(pk("image/png", "a.png", "image"), "image");
    assert.strictEqual(pk("text/html", "page.html", "text"), "other");
    assert.strictEqual(pk("application/xhtml+xml", "p.xhtml", "other"), "other");
    assert.strictEqual(pk("application/xml", "feed.xml", "text"), "other");
    assert.strictEqual(pk("", "page.html", "text"), "other");
    assert.strictEqual(pk("text/plain", "a.txt", "text"), "text");
    assert.strictEqual(pk("", "notes.md", "text"), "text");
    assert.strictEqual(pk("application/pdf", "a.pdf", "pdf"), "pdf");
    assert.strictEqual(pk("audio/mpeg", "a.mp3", "audio"), "audio");
    assert.ok(/data-kind="\$\{previewKind\(e\)\}"/.test(src) && /previewKind\(e\) === "image" \? (html)?`<img/.test(src), "the page and the library thumbnail use the whitelist");
  });

  await ok("W13N-03 26 tray: 3 Focus tasks → one call with \"3\" and the three titles; a 4th task calls again within 2 s", async () => {
    const calls = []; let focus = [{ title: "Write report" }, { title: "Call Ann" }, { title: "Pay rent" }];
    const tray = W.createTray({ invoke: (cmd, a) => { calls.push([cmd, a]); return Promise.resolve(); }, focus: () => focus, debounceMs: 300 });
    tray.kick(); tray.kick(); tray.kick();
    await tick(400);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0][0], "tray_set_summary");
    const t = calls[0][1].text;
    assert.ok(t.includes("3") && ["Write report", "Call Ann", "Pay rent"].every(x => t.includes(x)), t);
    const t0 = Date.now(); focus = focus.concat([{ title: "Book flights" }]); tray.kick();
    while (calls.length < 2 && Date.now() - t0 < 2000) await tick(50);
    assert.strictEqual(calls.length, 2, "called again within 2 s"); assert.ok(calls[1][1].text.includes("4"));
    tray.kick(); await tick(400); assert.strictEqual(calls.length, 2, "unchanged text: no call");
    const long = W.traySummary(Array.from({ length: 9 }, (x, i) => ({ title: "A very long task title number " + i + " that goes on" })));
    assert.ok(long.length <= 120 && long.split("\n").length <= 5 && long.endsWith("…"));
    tray.stop();
  });

  await ok("W13N-03b 26 tray (R19-02): while App Lock is locked the tooltip is \"Trellis\" only, no task title; unlocking brings the summary back", async () => {
    const calls = []; let locked = true; const focus = [{ title: "Secret merger with Acme" }];
    const tray = W.createTray({ invoke: (cmd, a) => { calls.push(a.text); return Promise.resolve(); }, focus: () => focus, locked: () => locked, debounceMs: 10 });
    tray.run();
    assert.deepStrictEqual(calls, ["Trellis"], "locked: no count, no title");
    locked = false; tray.run();
    assert.ok(calls.length === 2 && calls[1].includes("Secret merger with Acme"), "unlocked: the summary again");
    locked = true; tray.run();
    assert.strictEqual(calls[2], "Trellis", "locking again hides it at once");
    tray.stop();
  });

  await ok("W13N-03c 26 tray (SP-X03): a running timer shows as a line with the elapsed time and the task; the tooltip stays within 5 lines", async () => {
    const calls = []; let timer = { title: "Write  report", sec: 25 * 60 + 40 }; const focus = Array.from({ length: 6 }, (x, i) => ({ title: "Task " + i }));
    const tray = W.createTray({ invoke: (cmd, a) => { calls.push(a.text); return Promise.resolve(); }, focus: () => focus, tracking: () => timer, debounceMs: 10 });
    tray.run();
    const lines = calls[0].split("\n");
    assert.strictEqual(lines[1], "⏱ 0:25 · Write report", calls[0]); assert.ok(lines.length <= 5 && calls[0].length <= 120 && lines[4].endsWith("…"), calls[0]);
    timer = null; tray.run(); assert.ok(!calls[1].includes("⏱"), "no timer line once tracking stops");
    tray.stop();
  });

  await ok("W13N-04 301 window options: Quit sends window_prefs_set({close:\"quit\"}); the card shows the stored values after a reload", async () => {
    const sent = []; const stored = { close: "tray", tray: true, frame: "system" };
    const invoke = (cmd, a) => { sent.push([cmd, a]); if (cmd === "window_prefs_set") Object.assign(stored, a); return Promise.resolve(Object.assign({}, stored)); };
    const el = { dataset: { k: "close" }, value: "quit" };
    await invoke("window_prefs_set", W.windowPrefsPatch(el));
    assert.deepStrictEqual(sent[0], ["window_prefs_set", { close: "quit" }]);
    assert.deepStrictEqual(W.windowPrefsPatch({ dataset: { k: "tray" }, checked: false }), { tray: false });
    assert.strictEqual(W.windowPrefsPatch({ dataset: { k: "close" }, value: "explode" }), null);
    await invoke("window_prefs_set", W.windowPrefsPatch({ dataset: { k: "frame" }, value: "builtin" }));
    const card = W.windowPrefsHTML(await invoke("window_prefs_get")); // a reload reads the stored values back
    assert.ok(/<option value="quit" selected>/.test(card) && /<option value="builtin" selected>/.test(card) && /data-k="tray" checked/.test(card), card);
    const bar = W.titlebarHTML();
    assert.ok(/data-tauri-drag-region/.test(bar) && ["minimize", "toggle_maximize", "close"].every(a => bar.includes(`data-w13-win="${a}"`)));
  });

  await ok("W13N-05 249 local API: no token 401; bad Host 421; POST with Allow changes off 403; locked 503 for everything", async () => {
    const a = api();
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { authorization: "" } })).status, 401);
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { authorization: "Bearer " + "b".repeat(64) } })).status, 401);
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { host: "evil.example:47821" } })).status, 421, "DNS rebinding");
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { host: "127.0.0.1:47822" } })).status, 421);
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { origin: "https://evil.example" } })).status, 403, "a foreign Origin");
    const ro = api({ allowChanges: false });
    assert.strictEqual((await ro.call("POST", "/tasks", { body: { title: "x" } })).status, 403);
    assert.strictEqual((await ro.call("GET", "/tasks")).status, 200, "reads still work");
    let locked = true; const lk = api({}, () => locked);
    for (const [m, p] of [["GET", "/health"], ["GET", "/tasks"], ["POST", "/tasks"], ["GET", "/people"]]) assert.strictEqual((await lk.call(m, p, { body: { title: "x" } })).status, 503, m + " " + p);
    assert.strictEqual((await lk.call("GET", "/tasks", { headers: { authorization: "" } })).status, 503, "locked before the token is read");
    locked = false; assert.strictEqual((await lk.call("GET", "/tasks")).status, 200);
    // CORS only for the one allowed origin
    const co = api({ origin: "http://localhost:3000" });
    const r = await co.call("GET", "/tasks", { headers: { origin: "http://localhost:3000" } });
    assert.strictEqual(r.headers["Access-Control-Allow-Origin"], "http://localhost:3000");
    assert.strictEqual((await a.call("GET", "/tasks")).headers["Access-Control-Allow-Origin"], undefined, "no CORS headers without an allowed origin");
    // rate limit: 20 requests per second
    const rl = api({}, () => false, 0); let last;
    for (let i = 0; i < 21; i++) last = await rl.call("GET", "/health");
    assert.strictEqual(last.status, 429);
    assert.strictEqual((await a.call("POST", "/tasks", { body: undefined, headers: {} })).status, 400, "no title or input");
    const big = await a.call("POST", "/tasks", { body: { title: "x".repeat(1024 * 1024) } });
    assert.strictEqual(big.status, 413);
  });

  await ok("W13N-06 249 POST {input:\"Call Ann tomorrow @phone\"} creates a task with the context and the due date", async () => {
    const a = api();
    const r = await a.call("POST", "/tasks", { body: { input: "Call Ann tomorrow @phone" } });
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.body.title, "Call Ann"); assert.deepStrictEqual(r.body.contexts, ["phone"]); assert.strictEqual(r.body.due, "2026-11-18");
    assert.match(r.headers.ETag, /^"[0-9a-f]{16}"$/);
  });

  await ok("W13N-07 249 complete with a stale If-Match → 412 (nothing changes); versions, list ETag and 304 mirror the server", async () => {
    const a = api();
    const t = (await a.call("POST", "/tasks", { body: { title: "Water plants", props: { status: "next", recurrence: { freq: "daily" } } } })).body;
    const v1 = (await a.call("GET", "/tasks/" + t.id)).headers.ETag;
    await a.call("PATCH", "/tasks/" + t.id, { body: { notes: "changed" } });
    const before = a.app.tasks().length;
    const r = await a.call("POST", `/tasks/${t.id}/complete`, { headers: { "if-match": v1 } });
    assert.strictEqual(r.status, 412); assert.strictEqual(r.body.error, "task_version_conflict");
    assert.strictEqual(a.app.tasks().length, before, "no successor"); assert.strictEqual(a.app.task(t.id).status, "next");
    const l = await a.call("GET", "/tasks");
    assert.strictEqual(l.body.versions[t.id], (await a.call("GET", "/tasks/" + t.id)).headers.ETag);
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { "if-none-match": l.headers.ETag } })).status, 304);
    assert.strictEqual((await a.call("GET", "/tasks", { headers: { "if-none-match": "garbage" } })).status, 400);
    const ok2 = await a.call("POST", `/tasks/${t.id}/complete`, { headers: { "if-match": (await a.call("GET", "/tasks/" + t.id)).headers.ETag } });
    assert.strictEqual(ok2.status, 200); assert.ok(ok2.body.next, "the successor is reported");
    assert.strictEqual((await a.call("POST", `/tasks/${t.id}/reopen`)).status, 409, "finished repeat with a successor");
    const u = (await a.call("POST", "/tasks", { body: { title: "Call Bo" } })).body;
    await a.call("POST", `/tasks/${u.id}/complete`);
    assert.strictEqual((await a.call("POST", `/tasks/${u.id}/reopen`)).body.status, "next");
    await a.call("DELETE", "/tasks/" + u.id);
    assert.strictEqual((await a.call("POST", `/tasks/${u.id}/reopen`)).status, 409, "in Trash");
    assert.strictEqual((await a.call("POST", `/tasks/${u.id}/restore`)).body.deletedAt, null);
    const noArch = api({ allowArchive: false, allowDelete: false });
    const x = (await noArch.call("POST", "/tasks", { body: { title: "Keep" } })).body;
    assert.strictEqual((await noArch.call("POST", `/tasks/${x.id}/archive`)).status, 403);
    assert.strictEqual((await noArch.call("DELETE", `/tasks/${x.id}`)).status, 403);
    // areas and sections: find-or-create, rename conflict; people; search
    const a1 = await a.call("POST", "/areas", { body: { name: "Work" } }); const a2 = await a.call("POST", "/areas", { body: { name: "work" } });
    assert.strictEqual(a1.status, 201); assert.strictEqual(a2.status, 200); assert.strictEqual(a2.body.id, a1.body.id); assert.strictEqual(a2.body.existing, true);
    const p = (await a.call("POST", "/projects", { body: { name: "Launch" } })).body;
    const s1 = await a.call("POST", "/sections", { body: { projectId: p.id, title: "Design" } }); const s2 = await a.call("POST", "/sections", { body: { projectId: p.id, title: "DESIGN" } });
    assert.strictEqual(s2.body.id, s1.body.id); const s3 = await a.call("POST", "/sections", { body: { projectId: p.id, title: "Build" } });
    assert.strictEqual((await a.call("PATCH", "/sections/" + s3.body.id, { body: { title: "design" } })).status, 409);
    assert.deepStrictEqual((await a.call("GET", "/people")).body.people.map(x => x.name), ["Ann"]);
    assert.ok((await a.call("GET", "/search?query=plants")).body.tasks.length >= 1);
  });

  await ok("W13N-08 201 calendar push: timed 45-min event, delete on completion, never an unmarked event, target switch, switch off", async () => {
    const events = { "cal-a": {}, "cal-b": {} }; let seq = 0; const log = [];
    events["cal-a"].foreign = { title: "Dentist", marker: null }; // the person's own event with a matching title
    const cal = {
      requestAccess: async () => true, targets: async () => [{ id: "cal-a", title: "Trellis", writable: true }, { id: "cal-b", title: "Work", writable: true }, { id: "ro", title: "Holidays", writable: false }],
      upsert: async ev => { log.push(["upsert", ev]); const id = ev.eventId || "e" + (++seq); events[ev.calendarId][id] = { title: ev.title, marker: ev.marker }; return { eventId: id }; },
      delete: async a => { log.push(["delete", a]); const e = events[a.calendarId][a.eventId]; if (!e || e.marker !== a.marker) return { deleted: false }; delete events[a.calendarId][a.eventId]; return { deleted: true }; },
    };
    let meta = null; const tasks = [{ id: "t1", title: "Dentist", status: "next", start: "2026-11-18T10:00", estimate: 45 }, { id: "t2", title: "Pay rent", status: "next", due: "2026-11-20" }, { id: "t3", title: "Idea", status: "someday" }];
    const cp = W.createCalPush({ cal, meta: { get: () => meta, set: v => { meta = JSON.parse(JSON.stringify(v)); } }, tasks: () => tasks, confirm: async () => true });
    assert.deepStrictEqual((await cp.targets()).map(c => c.id), ["cal-a", "cal-b"], "read-only calendars are not offered");
    await cp.setTarget("cal-a", "Trellis"); await cp.setEnabled(true);
    const up = log.filter(x => x[0] === "upsert").map(x => x[1]);
    const t1 = up.find(e => e.taskId === "t1");
    assert.deepStrictEqual([t1.allDay, t1.start, t1.end, t1.marker], [false, "2026-11-18T10:00", "2026-11-18T10:45", "trellis:task/t1"]);
    const t2 = up.find(e => e.taskId === "t2"); assert.deepStrictEqual([t2.allDay, t2.start], [true, "2026-11-20"]);
    assert.ok(!up.some(e => e.taskId === "t3"), "undated tasks are not pushed");
    const mapped = meta.map.t1;
    tasks[0].status = "done"; log.length = 0; await cp.sync();
    assert.deepStrictEqual(log.map(x => [x[0], x[1].eventId]), [["delete", mapped]], "completion deletes the mapped event only");
    assert.ok(events["cal-a"].foreign, "the unmarked event with the same title is never deleted");
    log.length = 0; await cp.sync(); assert.strictEqual(log.length, 0, "nothing changed: no calls");
    await cp.setTarget("cal-b", "Work");
    assert.ok(log.some(x => x[0] === "delete" && x[1].calendarId === "cal-a") && log.some(x => x[0] === "upsert" && x[1].calendarId === "cal-b"), "old target cleared, new one written");
    assert.deepStrictEqual(Object.keys(events["cal-a"]), ["foreign"]);
    log.length = 0; await cp.setEnabled(false);
    assert.ok(log.every(x => x[0] === "delete") && log.length === 1 && Object.keys(events["cal-b"]).length === 0, "switching off removes every pushed event");
    assert.strictEqual(meta.enabled, false); assert.deepStrictEqual(meta.map, {});
  });

  await ok("W13N-09 27 / 246 iOS: a queue of 2 items → 2 Inbox tasks after onResume, the queue is emptied; bad items and files are dropped", async () => {
    const files = { "queue/1-a.json": JSON.stringify({ v: 1, title: "", text: "Read this\nsecond line", url: "https://example.org/x", tags: ["#Read"] }),
      "queue/2-b.json": JSON.stringify({ v: 1, title: "Receipt", note: "for taxes", attachments: [{ file: "2-b-0.pdf", name: "r.pdf", type: "application/pdf", size: 1200 }, { file: "2-b-1.exe", type: "application/x-msdownload", size: 10 }] }),
      "queue/2-b-0.pdf": "JVBERi0=", "queue/2-b-1.exe": "TVo=" };
    const appGroup = { list: async () => Object.keys(files).filter(k => k.startsWith("queue/") && k.endsWith(".json")).map(k => k.slice(6)), read: async k => files[k], readFile: async k => files[k], remove: async k => { delete files[k]; }, write: async () => {} };
    const made = [], attached = [];
    const app = { create: f => { const t = Object.assign({ id: "n" + made.length }, f); made.push(t); return t; }, attach: async (t, a, b64) => attached.push([t.id, a.name, b64]), projectByName: () => null };
    let resume = null; const p = { appGroup, onResume: fn => { resume = fn; } };
    W.wireAppGroup(p, app, { lockOn: () => false, lists: () => ({}) });
    await resume();
    assert.strictEqual(made.length, 2);
    assert.deepStrictEqual(made.map(t => [t.title, t.status]), [["Read this", "inbox"], ["Receipt", "inbox"]]);
    assert.strictEqual(made[0].notes, "second line"); assert.deepStrictEqual(made[0].links, [{ url: "https://example.org/x", title: "" }]); assert.deepStrictEqual(made[0].tags, ["read"]);
    assert.strictEqual(made[1].notes, "for taxes"); assert.deepStrictEqual(attached, [["n1", "r.pdf", "JVBERi0="]], "only listed types are imported");
    assert.deepStrictEqual(Object.keys(files).filter(k => k.endsWith(".json")), [], "the queue is emptied");
    assert.strictEqual(W.captureFields({ url: "javascript:alert(1)" }), null, "nothing usable: no task");
    assert.strictEqual(W.captureFields({ title: "x", attachments: [{ file: "../../etc/passwd", type: "application/pdf", size: 1 }] }).files.length, 0, "file names are checked");
  });

  await ok("W13N-10 246 snapshot: after a save, write(\"snapshot\") holds only id, title, status, due; with App Lock on it is not written", async () => {
    const writes = [], removes = [];
    const appGroup = { write: async (k, v) => writes.push([k, k === "snapshot" ? JSON.parse(v) : v]), remove: async k => removes.push(k), list: async () => [] };
    let lock = false; const lists = () => ({ inbox: [{ id: "a", title: "Buy milk", status: "inbox", due: null, notes: "secret", tags: ["x"], focused: true }], focus: [{ id: "b", title: "Report", status: "next", due: "2026-11-18", estimate: 30 }] });
    const w = W.wireAppGroup({ appGroup }, {}, { lockOn: () => lock, lists, delayMs: 10 });
    w.snap(); await tick(60);
    assert.strictEqual(writes.length, 1); assert.strictEqual(writes[0][0], "snapshot");
    const items = Object.values(writes[0][1].lists).flat();
    assert.ok(items.length === 2 && items.every(t => JSON.stringify(Object.keys(t).sort()) === JSON.stringify(["due", "id", "status", "title"])), JSON.stringify(items));
    lock = true; w.snap(); await tick(60);
    assert.strictEqual(writes.filter(w => w[0] === "snapshot").length, 1, "App Lock on: no snapshot"); assert.ok(removes.includes("snapshot"), "and the old one is removed");
    assert.deepStrictEqual(writes.slice(1).map(w => w[0]), ["locked"], "only the lock marker (no data) for the Get tasks intent");
    // a store that refuses to remove the old one: it is overwritten with an empty one, so no title stays readable
    appGroup.remove = async () => { throw new Error("refused"); }; writes.length = 0; w.snap(); await tick(60);
    assert.deepStrictEqual(writes.map(w => w[0]), ["snapshot", "locked"]); assert.strictEqual(Object.values(writes[0][1].lists).flat().length, 0, "emptied");
  });

  await ok("W13N-11 SP-FD08 desktop close warning: a finished day quits at once; an unfinished one waits, asks, then quits or stays; stale ids are ignored", async () => {
    const bridge = {}; const sent = []; let open = false, yes = false, asked = 0;
    const g = W.createQuitGuard({ listen: (ev, fn) => { bridge[ev] = fn; }, invoke: (cmd, a) => { sent.push([cmd, a.id, a.action]); return Promise.resolve(); }, open: () => open, confirm: async msg => { asked++; assert.ok(/isn't finished/.test(msg), msg); return yes; } });
    assert.ok(g && typeof bridge["trellis://quit-request"] === "function", "listens for the shell's quit requests");
    assert.strictEqual(await bridge["trellis://quit-request"]({ id: 1 }), "quit");
    assert.deepStrictEqual(sent, [["quit_answer", 1, "quit"]], "day finished (or the warning off): quit at once, nothing asked"); assert.strictEqual(asked, 0);
    open = true; sent.length = 0;
    assert.strictEqual(await bridge["trellis://quit-request"](2), "stay");
    assert.deepStrictEqual(sent, [["quit_answer", 2, "wait"], ["quit_answer", 2, "stay"]], "unfinished: wait (the shell shows the window, stops its timer), ask, stay");
    yes = true; sent.length = 0;
    assert.strictEqual(await g.handle({ id: 3 }), "quit"); assert.deepStrictEqual(sent, [["quit_answer", 3, "wait"], ["quit_answer", 3, "quit"]]);
    sent.length = 0; assert.strictEqual(await g.handle({ id: "x" }), null); assert.strictEqual(await g.handle(null), null); assert.deepStrictEqual(sent, [], "a malformed request is not answered");
    // a second request while the question is on screen only says "wait"
    let release; const slow = W.createQuitGuard({ listen: () => {}, invoke: (cmd, a) => { sent.push([cmd, a.id, a.action]); return Promise.resolve(); }, open: () => true, confirm: () => new Promise(r => { release = r; }) });
    const first = slow.handle({ id: 4 }); await tick(5);
    assert.strictEqual(await slow.handle({ id: 5 }), "wait"); release(true); assert.strictEqual(await first, "quit");
    assert.deepStrictEqual(sent, [["quit_answer", 4, "wait"], ["quit_answer", 5, "wait"], ["quit_answer", 4, "quit"]]);
    assert.strictEqual(W.createQuitGuard({ listen: null, invoke: () => {} }), null, "no event bridge: nothing to wire");
    // the guard is wired with the page's own C72 setting and spDayOpen()
    const src = fs.readFileSync(path.join(__dirname, "..", "js", "platform", "native-shell.js"), "utf8");
    assert.ok(src.includes("createQuitGuard({ listen: p.listen, invoke: inv, open: () => { const f = get(() => spDayOpen); return !!S.settings.warnUnfinishedDay"), "install() wires it to warnUnfinishedDay and spDayOpen");
    const rs = fs.readFileSync(path.join(__dirname, "..", "..", "desktop", "src-tauri", "src", "lib.rs"), "utf8");
    assert.ok(rs.includes('"trellis://quit-request"') && rs.includes("fn quit_answer("), "lib.rs emits the request and takes the answer");
  });

  console.log(`1..${n}`);
})().catch(e => { console.error(e); process.exit(1); });
