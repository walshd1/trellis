"use strict";
/* Local desktop MCP helper (Mindwtr 250): stdio JSON-RPC against a sync folder, a single file and the sync server. Test ids LM-xx. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const SCRIPT = path.join(__dirname, "..", "src", "mcp-stdio.js");

/** Run the helper, send messages, collect one response per request id. */
async function session(args, msgs) {
  const p = spawn(process.execPath, [SCRIPT, ...args], { stdio: ["pipe", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", d => (out += d)); let err = ""; p.stderr.on("data", d => (err += d));
  for (const m of msgs) p.stdin.write(JSON.stringify(m) + "\n");
  p.stdin.end();
  const code = await new Promise(r => p.on("close", r));
  return { code, err, replies: out.trim().split("\n").filter(Boolean).map(l => JSON.parse(l)) };
}
const init = { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } };
const call = (id, name, args) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

describe("local MCP helper (stdio)", () => {
  let dir;
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mcp-"));
    fs.writeFileSync(path.join(dir, "trellis-sync-laptop.json"), JSON.stringify(snap("laptop", { a: task("a", "Write report", { updatedAt: 2000, tags: ["work"] }), b: task("b", "Old title", { updatedAt: 1000 }) })));
    fs.writeFileSync(path.join(dir, "trellis-sync-phone.json"), JSON.stringify(snap("phone", { b: task("b", "Buy stamps", { updatedAt: 5000 }), c: task("c", "Done one", { status: "done", updatedAt: 3000 }) })));
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("LM-01 folder mode, read-only by default: initialize, tools/list, list/search merged files; write tools refused", async () => {
    const r = await session(["--folder", dir], [init, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 1, method: "tools/list" }, call(2, "trellis_list_tasks", {}), call(3, "trellis_search", { query: "stamps" }), call(4, "trellis_add_task", { title: "x" })]);
    assert.equal(r.code, 0, r.err);
    const by = Object.fromEntries(r.replies.map(x => [x.id, x]));
    assert.equal(by[0].result.serverInfo.name, "trellis-local");
    assert.match(by[0].result.instructions, /Read-only/);
    assert.deepEqual(by[1].result.tools.map(t => t.name).sort(), ["trellis_get_task", "trellis_list_people", "trellis_list_projects", "trellis_list_tasks", "trellis_search"]);
    const list = by[2].result.structuredContent;
    assert.deepEqual(list.tasks.map(t => t.title).sort(), ["Buy stamps", "Write report"], "newest edit wins across device files; done hidden");
    assert.equal(by[3].result.structuredContent.tasks[0].id, "b");
    assert.equal(by[4].result.isError, true); assert.match(by[4].result.content[0].text, /--write/);
  });

  test("LM-02 folder mode with --write: add (quick add), complete, update; writes its own sync file the apps merge", async () => {
    const r = await session(["--folder", dir, "--write"], [init, call(1, "trellis_add_task", { input: "Call the bank tomorrow", tags: ["finance"] }), call(2, "trellis_complete_task", { id: "a" }), call(3, "trellis_update_task", { id: "b", fields: { priority: 4 } }), call(4, "trellis_get_task", { id: "nope" })]);
    assert.equal(r.code, 0, r.err);
    const by = Object.fromEntries(r.replies.map(x => [x.id, x]));
    assert.equal(by[1].result.structuredContent.task.title, "Call the bank"); assert.deepEqual(by[1].result.structuredContent.task.tags, ["finance"]); assert.ok(by[1].result.structuredContent.task.due || by[1].result.structuredContent.task.start, "quick-add date parsed");
    assert.equal(by[2].result.structuredContent.task.status, "done");
    assert.equal(by[3].result.structuredContent.task.priority, 4);
    assert.equal(by[4].result.isError, true);
    const own = fs.readdirSync(dir).filter(n => /^trellis-sync-mcp-/.test(n));
    assert.equal(own.length, 1);
    const s = JSON.parse(fs.readFileSync(path.join(dir, own[0]), "utf8"));
    assert.equal(s.format, "trellis-sync"); assert.equal(s.tasks.a.status, "done"); assert.equal(s.tasks.b.priority, 4);
    assert.ok(Object.values(s.tasks).some(t => t.title === "Call the bank"));
    const other = JSON.parse(fs.readFileSync(path.join(dir, "trellis-sync-laptop.json"), "utf8"));
    assert.equal(other.tasks.a.status, "next", "other devices' files are never rewritten");
  });

  test("LM-04 with --write: a checklist, a project with sections, a stale version; --url refuses sections", async () => {
    const r = await session(["--folder", dir, "--write"], [init,
      call(1, "trellis_add_project", { name: "Garden", sections: ["Beds", "Shed"] }),
      call(2, "trellis_add_task", { title: "Order seeds", checklist: ["Peas", "Beans"] }),
      call(3, "trellis_update_task", { id: "b", fields: { priority: 1 }, expectedVersion: '"0000"' }),
      call(4, "trellis_add_project", { name: "x", sections: [""] })]);
    assert.equal(r.code, 0, r.err);
    const by = Object.fromEntries(r.replies.map(x => [x.id, x]));
    const pr = by[1].result.structuredContent.project;
    assert.equal(pr.name, "Garden"); assert.deepEqual(pr.sections.map(x => x.name), ["Beds", "Shed"]);
    assert.equal(by[2].result.isError, false); assert.equal(by[3].result.isError, true, "a stale expectedVersion is refused"); assert.equal(by[4].result.isError, true);
    const r2 = await session(["--folder", dir, "--write"], [init, call(1, "trellis_update_project", { id: pr.id, fields: { name: "Garden 2" }, addSections: ["Pond"] })]);
    assert.deepEqual(r2.replies.find(x => x.id === 1).result.structuredContent.project.sections.map(x => x.name), ["Beds", "Shed", "Pond"]);
    const own = fs.readdirSync(dir).filter(n => /^trellis-sync-mcp-/.test(n));
    const s = JSON.parse(fs.readFileSync(path.join(dir, own[0]), "utf8"));
    assert.equal(s.projects[pr.id].name, "Garden 2"); assert.equal(s.projects[pr.id].sections[2].title, "Pond");
    const seeds = Object.values(s.tasks).find(t => t.title === "Order seeds");
    assert.deepEqual(seeds.steps.map(x => [x.text, x.done]), [["Peas", false], ["Beans", false]]);
    assert.notEqual(s.tasks.b.priority, 1);
    const h = await startApp();
    try {
      const c = await session(["--url", h.base, "--token", TOKEN_A, "--write"], [init, call(1, "trellis_add_project", { name: "Cloud project" }), call(2, "trellis_add_project", { name: "With sections", sections: ["A"] })]);
      const cb = Object.fromEntries(c.replies.map(x => [x.id, x]));
      assert.equal(cb[1].result.structuredContent.project.name, "Cloud project");
      assert.equal(cb[2].result.isError, true); assert.match(cb[2].result.content[0].text, /sections/);
    } finally { await h.close(); }
  });

  test("LM-03 file mode and cloud mode (sync server REST)", async () => {
    const file = path.join(dir, "backup.json");
    fs.writeFileSync(file, JSON.stringify({ tasks: [task("x", "From backup")], projects: [] }));
    const f = await session(["--file", file], [init, call(1, "trellis_list_tasks", {})]);
    assert.equal(f.replies.find(x => x.id === 1).result.structuredContent.tasks[0].title, "From backup");
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      await h.api("POST", "/v1/tasks", { body: { title: "On the server", props: { status: "next" } } });
      const c = await session(["--url", h.base, "--token", TOKEN_A, "--write"], [init, call(1, "trellis_list_tasks", {}), call(2, "trellis_add_task", { input: "Added over MCP" }), call(3, "trellis_list_projects", {})]);
      assert.equal(c.code, 0, c.err);
      const by = Object.fromEntries(c.replies.map(x => [x.id, x]));
      assert.equal(by[1].result.structuredContent.tasks[0].title, "On the server");
      assert.equal(by[2].result.structuredContent.task.title, "Added over MCP");
      assert.equal((await h.api("GET", "/v1/tasks?query=MCP")).json.total, 1);
      const bad = await session(["--url", h.base, "--token", "wrong-token-000000000000"], [init, call(1, "trellis_list_tasks", {})]);
      assert.equal(bad.replies.find(x => x.id === 1).result.isError, true);
    } finally { await h.close(); }
    const usage = await session([], []);
    assert.equal(usage.code, 2); assert.match(usage.err, /Usage/);
  });
});
