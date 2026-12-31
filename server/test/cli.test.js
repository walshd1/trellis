"use strict";
// The `trellis` command-line client (src/cli.js) against a live test server: reports, working-set ids, add / done / modify /
// annotate / undo, filters, JSON output, Taskwarrior export, config permissions, the token's secrecy, plain-http refusal,
// response limits, terminal escape injection, local (--data-dir) mode, and the comments route it uses (CLI-xx).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const { runCli, tmpConfig } = require("./cli-helpers");
const { QuickAdd } = require("../vendor/parse.js");
const term = require("../src/cli/term");

const json = r => { assert.equal(r.code, 0, r.err); return JSON.parse(r.out); };
const noEsc = s => !/[\x1b\x9b\x07\u202e\u2066]/.test(s);

describe("CLI-01..05 reports and changes over REST", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  before(async () => { h = await startApp(); cfg = tmpConfig(); });
  after(() => h.close());

  test("CLI-01 add reads quick add plus Taskwarrior modifications; next lists it with a short id; --json", async () => {
    let r = await cli(["add", "Buy", "milk", "due:tomorrow", "+errand", "project:Home", "priority:H"]);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Created project 'Home'/);
    assert.match(r.out, /Created task 1\./);
    r = await cli(["add", "Write", "report", "+work"]); assert.match(r.out, /Created task 2\./);
    r = await cli(["add", "Plan", "trip", "priority:L", "--", "+literal"]); assert.match(r.out, /Created task 3/);
    const list = json(await cli(["--json"]));
    assert.equal(list.length, 3);
    const milk = list.find(t => t.title === "Buy milk");
    assert.equal(milk.wid, 1); assert.deepEqual(milk.tags, ["errand"]); assert.equal(milk.priority, 3);
    assert.equal(milk.due, QuickAdd.twDate("tomorrow", new Date(), { weekStart: 1 }));
    assert.ok(milk.urgency > list.find(t => t.title === "Write report").urgency, "due + priority rank first (urgency)");
    assert.equal(list[0].title, "Buy milk");
    const projects = (await h.api("GET", "/v1/projects")).json.projects;
    assert.equal(projects.find(p => p.id === milk.projectId).name, "Home");
    assert.equal(list.find(t => t.wid === 3).title, "Plan trip"); assert.ok(projects.some(p => p.name === "literal"), "after -- the words go to quick add as typed (+Project in the default style)");
    const text = await cli([]);
    assert.match(text.out, /^ID\s+Age\s+P\s+Project\s+Tags\s+Due\s+Description\s+Urg/m);
    assert.match(text.out, /3 tasks/);
  });

  test("CLI-02 working-set ids stay put after done until the next report renumbers", async () => {
    assert.equal((await cli([])).code, 0);
    assert.match((await cli(["2", "done"])).out, /Completed task 2 'Write report'/);
    assert.match((await cli(["3", "info"])).out, /Description\s+Plan trip/);
    await cli(["list"]); // a report rebuilds the working set
    assert.match((await cli(["2"])).out, /Description\s+Plan trip/);
    const bad = await cli(["9", "done"]);
    assert.equal(bad.code, 2); assert.match(bad.err, /no task 9 in the working set/);
    const tid = json(await cli(["--json", "list"])).find(t => t.title === "Plan trip").id;
    assert.match((await cli([`uuid:${tid}`, "info"])).out, /Plan trip/);
    const amb = await cli([`uuid:${tid.slice(0, 4)}`, "info"]); assert.equal(amb.code, 2); assert.match(amb.err, /matches \d+ tasks/);
    assert.match((await cli([tid])).out, /Plan trip/, "a full task id works too");
  });

  test("CLI-03 filters: project:, +tag, -tag, due.before:, status:, priority:, free text", async () => {
    const titles = async (...f) => json(await cli(["--json", ...f])).map(t => t.title).sort();
    assert.deepEqual(await titles("list", "project:Home"), ["Buy milk"]);
    assert.deepEqual(await titles("list", "+errand"), ["Buy milk"]);
    assert.deepEqual(await titles("list", "-errand"), ["Plan trip"]);
    assert.deepEqual(await titles("list", "priority:H"), ["Buy milk"]);
    assert.deepEqual(await titles("list", "trip"), ["Plan trip"]);
    assert.deepEqual(await titles("list", "due.before:eom+2d"), ["Buy milk"]); // due tomorrow, which on the last day of a month is eom+1d itself
    assert.deepEqual(await titles("list", "status:completed"), ["Write report"]);
    assert.deepEqual(await titles("completed"), ["Write report"]);
    assert.deepEqual(await titles("list", "+errand", "or", "trip"), ["Buy milk", "Plan trip"]);
    assert.deepEqual(await titles("all"), ["Buy milk", "Plan trip", "Write report"]);
    const bad = await cli(["list", "status:bogus"]); assert.equal(bad.code, 2); assert.match(bad.err, /unknown status/);
    assert.equal(json(await cli(["--json", "list", "limit:1"])).length, 1);
    assert.deepEqual(json(await cli(["--json", "tags"])).map(x => x.tag), ["errand"]);
    assert.deepEqual(json(await cli(["--json", "projects"])).map(x => [x.name, x.open]), [["Home", 1], ["literal", 1]]);
  });

  test("CLI-04 modify and edit send If-Match: a change made meanwhile is refused (412), nothing is overwritten", async () => {
    await cli(["list"]);
    let r = await cli(["1", "modify", "due:eom", "-errand", "+shop", "@store", "priority:M", "status:waiting"]);
    assert.equal(r.code, 0, r.err);
    let t = json(await cli(["--json", "1", "info"]));
    assert.deepEqual(t.tags, ["shop"]); assert.deepEqual(t.contexts, ["store"]); assert.equal(t.priority, 2); assert.equal(t.status, "waiting");
    assert.equal(t.due, QuickAdd.twDate("eom", new Date(), { weekStart: 1 }));
    // another device edits the task between the client's read and its write
    const racing = async (url, init) => {
      if (init && init.method === "PATCH") await h.api("PATCH", `/v1/tasks/${t.id}`, { body: { notes: "edited elsewhere" } });
      return fetch(url, init);
    };
    r = await cli(["1", "modify", "Renamed"], { fetchImpl: racing });
    assert.equal(r.code, 1); assert.match(r.err, /If-Match/);
    t = (await h.api("GET", `/v1/tasks/${t.id}`)).json;
    assert.equal(t.title, "Buy milk"); assert.equal(t.notes, "edited elsewhere");
    // edit: the YAML-style view is re-parsed (no code runs); unknown fields are refused
    r = await cli(["1", "edit"], { editor: async f => { const s = fs.readFileSync(f, "utf8"); assert.equal(fs.statSync(f).mode & 0o077, 0); fs.writeFileSync(f, s.replace(/^title: .*$/m, "title: Buy oat milk").replace(/^tags: .*$/m, "tags: shop, dairy").replace("notes: |\n  edited elsewhere", "notes: |\n  line one\n  line two")); } });
    assert.equal(r.code, 0, r.err); assert.match(r.out, /Edited task 'Buy oat milk'/);
    t = (await h.api("GET", `/v1/tasks/${t.id}`)).json;
    assert.deepEqual(t.tags, ["shop", "dairy"]); assert.equal(t.notes, "line one\nline two");
    r = await cli(["1", "edit"], { editor: async f => fs.appendFileSync(f, "constructor: x\n") });
    assert.equal(r.code, 2); assert.match(r.err, /unknown field/);
    r = await cli(["--json", "1", "edit"], { editor: async f => { const v = JSON.parse(fs.readFileSync(f, "utf8")); v.priority = 5; fs.writeFileSync(f, JSON.stringify(v)); } });
    assert.equal(r.code, 0, r.err); assert.equal((await h.api("GET", `/v1/tasks/${t.id}`)).json.priority, 5);
  });

  test("CLI-05 annotate / denotate, start / stop, delete, and multi-level undo of this client's changes", async () => {
    await cli(["list"]);
    const id = json(await cli(["--json", "1", "info"])).id;
    assert.match((await cli(["1", "annotate", "check", "the", "fridge"])).out, /Annotated task 1/);
    let t = (await h.api("GET", `/v1/tasks/${id}`)).json;
    assert.equal(t.comments.at(-1).text, "check the fridge");
    assert.match((await cli(["1"])).out, /Annotations\n\s+\d{4}-\d\d-\d\d check the fridge/);
    const t0 = new Date(), t1 = new Date(t0.getTime() + 25 * 60000);
    assert.match((await cli(["1", "start"], { now: t0 })).out, /Starting task 1/);
    assert.equal(json(await cli(["--json", "1", "info"])).urgency > 0, true);
    assert.match((await cli(["1", "stop"], { now: t1 })).out, /25 min added/);
    assert.equal((await h.api("GET", `/v1/tasks/${id}`)).json.timeSpent, 25);
    assert.match((await cli(["undo"])).out, /started again/);
    assert.equal((await h.api("GET", `/v1/tasks/${id}`)).json.timeSpent, 0);
    assert.match((await cli(["undo"])).out, /no longer started/);
    assert.match((await cli(["undo"])).out, /Removed the annotation/);
    assert.equal((await h.api("GET", `/v1/tasks/${id}`)).json.comments.length, 0);
    assert.match((await cli(["1", "delete"])).out, /Deleted task 1/);
    assert.equal((await h.api("GET", `/v1/tasks/${id}`)).status, 404);
    assert.match((await cli(["undo"])).out, /Restored task/);
    assert.equal((await h.api("GET", `/v1/tasks/${id}`)).status, 200);
    await cli(["1", "annotate", "one"]); await cli(["1", "annotate", "two"]);
    assert.match((await cli(["1", "denotate", "one"])).out, /Removed the annotation 'one'/);
    assert.deepEqual((await h.api("GET", `/v1/tasks/${id}`)).json.comments.map(c => c.text), ["two"]);
    // undo of an add removes the task; undo of a modify that someone changed since is refused
    const add = await cli(["add", "Temporary"]); assert.equal(add.code, 0);
    assert.match((await cli(["undo"])).out, /Removed the added task 'Temporary'/);
    await cli(["list"]);
    await cli(["1", "modify", "priority:L"]);
    await h.api("PATCH", `/v1/tasks/${id}`, { body: { notes: "touched" } });
    const u = await cli(["undo"]); assert.equal(u.code, 1); assert.match(u.err, /changed after/);
  });

  test("CLI-06 Taskwarrior export through the app's mapping", async () => {
    const arr = json(await cli(["export"]));
    const milk = arr.find(x => x.description === "Buy oat milk");
    assert.match(milk.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4/); assert.equal(milk.project, "Home"); assert.equal(milk.status, "pending");
    assert.equal(milk.priority, "L");
    assert.equal(arr.find(x => x.description === "Write report").status, "completed");
    assert.match(milk.entry, /^\d{8}T\d{6}Z$/);
    assert.deepEqual(json(await cli(["export", "+work"])).map(x => x.description), ["Write report"]);
  });
});

describe("CLI-07..10 configuration, secrets and transport", () => {
  let h;
  before(async () => { h = await startApp(); });
  after(() => h.close());

  test("CLI-07 login reads the token from standard input, never argv, and saves a 0600 config; output never shows it", async () => {
    const cfg = tmpConfig();
    const env = { TRELLIS_URL: undefined, TRELLIS_TOKEN: undefined };
    const r = await runCli(null, ["login", h.base], { config: cfg, env, stdin: TOKEN_A + "\n" });
    assert.equal(r.code, 0, r.err);
    const file = path.join(cfg, "config.json");
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(cfg).mode & 0o077, 0);
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(c.token, TOKEN_A); assert.equal(c.url, h.base);
    assert.ok(!r.out.includes(TOKEN_A) && !r.err.includes(TOKEN_A));
    const add = await runCli(null, ["add", "From", "config"], { config: cfg, env });
    assert.equal(add.code, 0, add.err);
    const viaFlag = await runCli(null, ["--token", TOKEN_A, "list"], { config: cfg, env });
    assert.equal(viaFlag.code, 2); assert.match(viaFlag.err, /not accepted on the command line/); assert.ok(!viaFlag.err.includes(TOKEN_A));
    const wrong = await runCli(null, ["login", h.base], { config: tmpConfig(), env, stdin: "token-wrong-0123456789abcdef\n" });
    assert.equal(wrong.code, 2); assert.match(wrong.err, /did not accept that token/); assert.ok(!wrong.err.includes("token-wrong"));
    const bad = await runCli(h, ["list"], { token: "token-wrong-0123456789abcdef" });
    assert.equal(bad.code, 1); assert.match(bad.err, /401|refused|unauthor/i); assert.ok(!(bad.out + bad.err).includes("token-wrong"));
    const shown = await runCli(null, ["config"], { config: cfg, env });
    assert.match(shown.out, /token: saved \(hidden\)/); assert.ok(!shown.out.includes(TOKEN_A));
    const out = await runCli(null, ["logout"], { config: cfg, env }); assert.equal(out.code, 0);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).token, undefined);
  });

  test("CLI-08 a config or state file other users can read is refused with a clear message", async () => {
    const cfg = tmpConfig();
    const file = path.join(cfg, "config.json");
    fs.writeFileSync(file, JSON.stringify({ url: h.base, token: TOKEN_A }), { mode: 0o644 });
    fs.chmodSync(file, 0o644);
    const env = { TRELLIS_URL: undefined, TRELLIS_TOKEN: undefined };
    let r = await runCli(null, ["list"], { config: cfg, env });
    assert.equal(r.code, 2); assert.match(r.err, /refusing to read .*config\.json: its mode is 0644/); assert.match(r.err, /chmod 600/);
    assert.ok(!r.err.includes(TOKEN_A));
    fs.chmodSync(file, 0o640);
    assert.equal((await runCli(null, ["list"], { config: cfg, env })).code, 2);
    fs.chmodSync(file, 0o600);
    r = await runCli(null, ["list"], { config: cfg, env }); assert.equal(r.code, 0, r.err);
    fs.chmodSync(path.join(cfg, "state.json"), 0o604);
    r = await runCli(null, ["list"], { config: cfg, env }); assert.equal(r.code, 2); assert.match(r.err, /state\.json/);
  });

  test("CLI-09 plain http to a non-loopback host is refused unless --insecure-http (which warns); no request leaves first", async () => {
    let calls = 0;
    const spy = async () => { calls++; return new Response(JSON.stringify({ tasks: [], projects: [], total: 0 }), { status: 200, headers: { "content-type": "application/json" } }); };
    let r = await runCli(null, ["list"], { env: { TRELLIS_URL: "http://sync.example.com", TRELLIS_TOKEN: TOKEN_A }, fetchImpl: spy });
    assert.equal(r.code, 2); assert.match(r.err, /refusing plain http to sync\.example\.com/); assert.equal(calls, 0);
    r = await runCli(null, ["--insecure-http", "list"], { env: { TRELLIS_URL: "http://sync.example.com", TRELLIS_TOKEN: TOKEN_A }, fetchImpl: spy });
    assert.equal(r.code, 1); assert.match(r.err, /warning: plain http/); assert.ok(calls > 0);
    r = await runCli(null, ["list"], { env: { TRELLIS_URL: "https://user:pw@sync.example.com", TRELLIS_TOKEN: TOKEN_A }, fetchImpl: spy });
    assert.equal(r.code, 2); assert.match(r.err, /no user name or password/);
    assert.equal((await runCli(h, ["list"])).code, 0, "loopback http (the test server) is allowed");
  });

  test("CLI-10 answers over the size limit, redirects and non-JSON bodies are refused", async () => {
    const env = { TRELLIS_URL: "https://sync.example.com", TRELLIS_TOKEN: TOKEN_A };
    let r = await runCli(null, ["list"], { env, fetchImpl: async () => new Response("x", { status: 200, headers: { "content-length": String(17 * 1024 * 1024) } }) });
    assert.equal(r.code, 1); assert.match(r.err, /too large/);
    const big = new ReadableStream({ start(c) { const chunk = new Uint8Array(1024 * 1024).fill(32); for (let i = 0; i < 17; i++) c.enqueue(chunk); c.close(); } });
    r = await runCli(null, ["list"], { env, fetchImpl: async () => new Response(big, { status: 200 }) });
    assert.equal(r.code, 1); assert.match(r.err, /too large/);
    r = await runCli(null, ["list"], { env, fetchImpl: async (u, init) => { assert.equal(init.redirect, "manual"); return new Response(null, { status: 302, headers: { location: "https://evil.example/" } }); } });
    assert.equal(r.code, 1); assert.match(r.err, /redirect/);
    r = await runCli(null, ["list"], { env, fetchImpl: async () => new Response('{"tasks": [], "__proto__": {"polluted": 1}, "total": 0}', { status: 200 }) });
    assert.equal(({}).polluted, undefined);
  });
});

describe("CLI-11..13 terminal safety and output modes", () => {
  let h, cfg;
  before(async () => {
    h = await startApp(); cfg = tmpConfig();
    const evil = "Pay \x1b]0;owned\x07bill \x1b[2J\x1b[31mred\x9b31m \u202eexe.txt \x1b]52;c;ZXZpbA==\x07 \x1bP+q\x1b\\done";
    await h.plantTask(evil, { notes: "line1\n\x1b[1Aup\nline3", tags: ["x\x1b[5mblink"] });
  });
  after(() => h.close());

  test("CLI-11 escape sequences, control characters and bidi overrides in task text never reach the terminal", async () => {
    for (const argv of [["list"], ["1"], ["projects"], ["tags"], ["add", "safe"]]) {
      for (const color of ["--color", "--no-color"]) {
        const r = await runCli(h, [color, ...argv], { config: cfg, tty: true });
        assert.equal(r.code, 0, r.err);
        const out = r.out.replace(/\x1b\[[0-9;]*m/g, ""); // only our own SGR colour codes may remain
        assert.ok(noEsc(out), `${argv} ${color}: ${JSON.stringify(out)}`);
        assert.ok(!/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(out));
      }
    }
    const info = await runCli(h, ["1"], { config: cfg });
    assert.match(info.out, /Pay bill red exe\.txt\s+done/);
    assert.match(info.out, /line1\n\s+up\n\s+line3/);
    assert.equal(term.clean("a\x1b]8;;http://x\x1b\\link\x1b]8;;\x1b\\b"), "alinkb");
    assert.equal(term.clean("\u009d0;t\u009c ok\u0085"), " ok");
  });

  test("CLI-12 NO_COLOR, TERM=dumb and pipes give plain text; narrow terminals drop columns and stay within the width", async () => {
    let r = await runCli(h, ["list"], { config: cfg, tty: true });
    assert.match(r.out, /\x1b\[4m/, "colour on a terminal");
    for (const env of [{ NO_COLOR: "1" }, { TERM: "dumb" }]) { r = await runCli(h, ["list"], { config: cfg, tty: true, env }); assert.ok(!r.out.includes("\x1b"), JSON.stringify(env)); }
    r = await runCli(h, ["list"], { config: cfg }); assert.ok(!r.out.includes("\x1b"), "piped");
    for (const w of [30, 44, 60]) {
      r = await runCli(h, ["list", `--width=${w}`], { config: cfg });
      const lines = r.out.split("\n").filter(l => l && !/tasks?$/.test(l));
      assert.ok(lines.every(l => term.width(l) <= w), `${w}: ${JSON.stringify(lines)}`);
    }
    r = await runCli(h, ["list", "--width=30"], { config: cfg });
    assert.ok(!/Project|Tags|Age/.test(r.out), "optional columns go first");
  });

  test("CLI-13 local mode (--data-dir) reads the server's store and is read-only", async () => {
    const cfg2 = tmpConfig();
    let r = await runCli(null, ["--data-dir", h.dataDir, "--json", "list"], { config: cfg2, env: { TRELLIS_TOKEN: TOKEN_A } });
    assert.equal(r.code, 0, r.err);
    assert.ok(JSON.parse(r.out).some(t => t.title === "safe"));
    r = await runCli(null, ["--data-dir", h.dataDir, "1", "done"], { config: cfg2, env: { TRELLIS_TOKEN: TOKEN_A } });
    assert.equal(r.code, 2); assert.match(r.err, /read-only/);
    r = await runCli(null, ["--data-dir", h.dataDir, "add", "x"], { config: cfg2, env: { TRELLIS_TOKEN: TOKEN_A } });
    assert.equal(r.code, 2); assert.match(r.err, /read-only/);
    r = await runCli(null, ["--data-dir", h.dataDir, "list"], { config: cfg2, env: { TRELLIS_TOKEN: undefined } });
    assert.equal(r.code, 0, "the only namespace is used without a token");
  });
});

describe("CLI-14 the comments route (POST/DELETE /v1/tasks/:id/comments)", () => {
  let h;
  before(async () => { h = await startApp(); });
  after(() => h.close());
  test("adds and removes a comment with If-Match; scopes and limits hold", async () => {
    const t = (await h.api("POST", "/v1/tasks", { body: { title: "Annotate me" } })).json;
    let r = await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "  hello  " } });
    assert.equal(r.status, 201); assert.equal(r.json.comment.text, "hello"); assert.equal(r.json.task.comments.length, 1);
    const etag = r.headers.get("etag");
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "x" }, headers: { "If-Match": '"stale"' } })).status, 412);
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "" } })).status, 400);
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { body: { text: "x".repeat(10001) } })).status, 400);
    assert.equal((await h.api("DELETE", `/v1/tasks/${t.id}/comments/nope`, { headers: { "If-Match": etag } })).status, 404);
    r = await h.api("DELETE", `/v1/tasks/${t.id}/comments/${encodeURIComponent(r.json.comment.id)}`, { headers: { "If-Match": etag } });
    assert.equal(r.status, 200); assert.equal(r.json.comments.length, 0);
    const ro = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read"] } })).json;
    assert.equal((await h.api("POST", `/v1/tasks/${t.id}/comments`, { token: ro.token || ro.secret, body: { text: "no" } })).status, 403);
    assert.equal((await h.api("GET", "/v1/health")).json.capabilities.comments, true);
  });
});

describe("CLI-15 the command tables (src/cli.js RUN and UNDO)", () => {
  test("CLI-15 every per-task command has a step in the command table, and every op it journals has an undo step", () => {
    const { RUN, UNDO, BULK_CMDS } = require("../src/cli");
    for (const c of [...BULK_CMDS, "start", "stop", "track", "untrack", "edit"]) assert.equal(typeof RUN[c], "function", c);
    const src = require("node:fs").readFileSync(require.resolve("../src/cli.js"), "utf8");
    const ops = new Set([...src.matchAll(/\bop: "([a-z]+)"/g)].map(m => m[1]));
    assert.ok(ops.size >= 9, [...ops].join(","));
    for (const op of ops) assert.equal(typeof UNDO[op], "function", "no undo for " + op);
  });
});
