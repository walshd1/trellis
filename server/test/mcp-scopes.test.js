"use strict";
/* What each MCP tool needs and what one call leaves in the audit log, tool by tool (src/mcp.js), on a service that only
   notes that it was reached. test/mcp-keys.test.js checks the same over HTTP for a few tools.

   MSC-01  the scopes of every tool and the tools a project-limited secret may call are exactly this table; a tool without
           a row, or a row without a tool, fails
   MSC-02  every tool with every set of scopes, with and without a project limit: what is allowed reaches the library once
           and is audited as such; what is not is a 403, audited as denied, and nothing of the library is touched
   MSC-03  the audit record of a call that works, fails, throws, is denied or names no tool: every field
   MSC-04  arguments a tool refuses: the message, the status and that the library is not touched
   MSC-05  the integrations tools: the order of their steps, and a failure in the middle
   MSC-06  the four tools that change a task's state each make their own change; a task already in that state is not written
   Run: cd server && node --test test/mcp-scopes.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createMcpHandler, NEEDS, TOOLS, allowed } = require("../src/mcp");

/* tool → [scopes it needs, whether a project-limited secret may call it, arguments that pass its checks] */
const TABLE = {
  trellis_get_data: [["read"], false, {}],
  trellis_put_data: [["read", "write"], false, { snapshot: {} }],
  trellis_capture: [["capture"], true, { text: "x" }],
  trellis_search: [["read"], true, { query: "x" }],
  trellis_sync_sources: [["write"], false, {}],
  trellis_notifications: [["write"], false, {}],
  trellis_complete_task: [["write"], true, { id: "t1" }],
  trellis_archive_task: [["write"], true, { id: "t1" }],
  trellis_reopen_task: [["write"], true, { id: "t1" }],
  trellis_restore_task: [["write"], true, { id: "t1" }],
  trellis_add_task: [["write"], true, { title: "x" }],
  trellis_update_task: [["write"], true, { id: "t1", fields: {} }],
  trellis_delete_task: [["write"], true, { id: "t1" }],
  trellis_add_project: [["write"], false, { name: "x" }],
  trellis_update_project: [["write"], false, { id: "p1", fields: {} }],
  trellis_list_people: [["read"], false, {}],
  trellis_list_tasks: [["read"], true, {}],
  trellis_get_task: [["read"], true, { id: "t1" }],
  trellis_list_projects: [["read"], true, {}],
};
const SETS = [[], ["read"], ["capture"], ["write"], ["read", "capture"], ["read", "write"], ["capture", "write"], ["read", "capture", "write"]];
const grantOf = (scopes, projects = []) => ({ name: "k", id: "kid", scopes, projects, form: "bearer" });
/** An object whose every method notes its name and fails with status. */
const noting = (seen, status) => new Proxy({}, { get: (_, name) => (name === "withHookBudget" ? undefined : async () => { seen.push(name); throw Object.assign(new Error("reached"), status ? { status } : {}); }) });
function handlerWith({ status = 418, service, integrations } = {}) {
  const seen = [], log = [];
  const mcp = createMcpHandler(service || noting(seen, status), { integrations: integrations === undefined ? noting(seen, status) : integrations, audit: (event, f) => log.push(Object.assign({ event }, f)) });
  const call = async (name, args, grant) => (await mcp.handle("ns1", { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } }, {}, grant)).body;
  return { mcp, call, seen, log };
}
const digest = args => crypto.createHash("sha256").update(JSON.stringify(args)).digest("hex");

test("MSC-01 the scopes of every tool, and the tools of a project-limited secret", () => {
  assert.deepEqual(TOOLS.map(t => t.name).sort(), Object.keys(TABLE).sort());
  assert.deepEqual(NEEDS, Object.fromEntries(Object.entries(TABLE).map(([n, [need]]) => [n, need])));
  for (const [name, [, limited]] of Object.entries(TABLE)) assert.equal(allowed(grantOf(["read", "capture", "write"], ["p1"]), name), limited, name);
  for (const name of ["constructor", "toString", "__proto__", "trellis_nothing", ""]) assert.equal(allowed(grantOf(["read", "capture", "write"]), name), false, name);
});

test("MSC-02 a call outside the secret's scopes or projects never reaches the library", async () => {
  for (const [name, [need, limited, args]] of Object.entries(TABLE)) for (const scopes of SETS) for (const projects of [[], ["p1"]]) {
    const { call, seen, log } = handlerWith();
    const what = `${name} with ${scopes.join("+") || "nothing"}${projects.length ? ", one project" : ""}`;
    const has = s => scopes.includes(s) || (s === "capture" && scopes.includes("write"));
    const may = need.every(has) && (!projects.length || limited);
    const r = (await call(name, args, grantOf(scopes, projects))).result;
    assert.equal(r.isError, true, what);
    assert.equal(r.structuredContent.status, may ? 418 : 403, what);
    assert.equal(seen.length, may ? 1 : 0, `${what}: ${seen}`);
    assert.deepEqual(log.map(l => [l.target, l.outcome]), [["mcp:" + name, may ? "error" : "denied"]], what);
    if (!may) assert.equal(r.structuredContent.error, need.every(has) ? "this MCP secret is limited to some projects and can't use this tool" : `this MCP secret has no ${need.filter(s => !scopes.includes(s)).join(" and ")} permission for this tool`, what);
  }
});

test("MSC-03 the audit record of each outcome", async () => {
  const base = { event: "mcp.call", ns: "ns1", key: "k", keyId: "kid", form: "bearer" };
  const g = grantOf(["read"]), args = { id: "private words" };
  const ok = handlerWith({ service: { getPlain: async () => ({ snapshot: { tasks: {}, projects: {}, settings: {} } }) } });
  const r = (await ok.call("trellis_list_people", {}, g)).result;
  assert.deepEqual(ok.log, [{ ...base, target: "mcp:trellis_list_people", tool: "trellis_list_people", args: digest({}), outcome: "ok", size: Buffer.byteLength(r.content[0].text), result: "ok" }]);
  const failed = handlerWith();
  const f = (await failed.call("trellis_get_task", args, g)).result;
  assert.deepEqual(failed.log, [{ ...base, target: "mcp:trellis_get_task", tool: "trellis_get_task", args: digest(args), outcome: "error", size: Buffer.byteLength(f.content[0].text), result: "fail" }]);
  const denied = handlerWith();
  await denied.call("trellis_delete_task", args, g);
  assert.deepEqual(denied.log, [{ ...base, target: "mcp:trellis_delete_task", tool: "trellis_delete_task", args: digest(args), outcome: "denied", size: 0, result: "fail" }]);
  for (const status of [0, 500, 503]) { // a fault of the server: audited, and passed on
    const broken = handlerWith({ status });
    await assert.rejects(broken.call("trellis_get_task", args, g), /reached/);
    assert.deepEqual(broken.log, [{ ...base, target: "mcp:trellis_get_task", tool: "trellis_get_task", args: digest(args), outcome: "error", size: 0, result: "fail" }]);
  }
  for (const [name, tool] of [["trellis_nothing", "trellis_nothing"], ["constructor", "constructor"], ["a b\n", "invalid"], [["trellis_get_data"], "invalid"], [undefined, "invalid"]]) {
    const un = handlerWith();
    const e = (await un.call(name, args, g)).error;
    assert.equal(e.code, -32602); assert.equal(e.message, `Unknown tool: ${String(name)}`);
    assert.deepEqual(un.seen, []);
    assert.deepEqual(un.log, [{ ...base, target: "mcp:" + tool, tool, args: digest(args), outcome: "unknown_tool", size: 0, result: "fail" }]);
  }
});

test("MSC-04 arguments a tool refuses before it reads the library", async () => {
  const checklist = "checklist is a list of at most 200 texts of at most 500 characters";
  const cases = [
    ["trellis_put_data", { snapshot: "{" }, "snapshot is not valid JSON", undefined],
    ["trellis_capture", {}, "send `text`", 400], ["trellis_capture", { text: "  " }, "send `text`", 400],
    ["trellis_capture", { text: "x".repeat(20001) }, "text is longer than 20000 characters", 413],
    ...["trellis_complete_task", "trellis_archive_task", "trellis_reopen_task", "trellis_restore_task", "trellis_update_task", "trellis_delete_task", "trellis_get_task", "trellis_update_project"].map(n => [n, { id: 7 }, "send `id`", 400]),
    ["trellis_add_task", { title: " " }, "send `title` or quick-add `input`", 400],
    ["trellis_add_task", { input: "x".repeat(2001), checklist: 1 }, "input is too long", 400],
    ["trellis_add_task", { title: "x", checklist: "y" }, checklist, 400], ["trellis_add_task", { title: "x", checklist: Array(201).fill("y") }, checklist, 400],
    ["trellis_update_task", { id: "t1" }, "send `fields` (an object)", 400], ["trellis_update_task", { id: "t1", fields: [] }, "send `fields` (an object)", 400],
    ["trellis_add_project", { sections: [""] }, "sections is a list of at most 50 texts of at most 200 characters", 400],
    ["trellis_update_project", { addSections: 1 }, "addSections is a list of at most 50 texts of at most 200 characters", 400],
    ["trellis_update_project", { id: "p1", fields: null }, "`fields` is an object", 400], ["trellis_update_project", { id: "p1", fields: [] }, "`fields` is an object", 400],
    ["trellis_list_tasks", { view: "odd", dateField: "odd" }, "unknown view", 400], ["trellis_list_tasks", { dateField: "odd", from: 1 }, "dateField is due or start", 400],
    ["trellis_list_tasks", { to: "x", projectId: 4 }, "to is a day (YYYY-MM-DD)", 400], ["trellis_list_tasks", { from: "2026-1-1", to: "x" }, "from is a day (YYYY-MM-DD)", 400],
    ["trellis_list_tasks", { projectId: 4, cursor: "x" }, "projectId is a project id or null", 400],
    ["trellis_list_tasks", { cursor: "x" }, "the cursor does not belong to these filters; start again without it", 400],
    ["trellis_list_projects", { cursor: "x" }, "the cursor does not belong to these filters; start again without it", 400],
  ];
  for (const [name, args, error, status] of cases) {
    const { call, seen } = handlerWith();
    const r = (await call(name, args, grantOf(["read", "capture", "write"]))).result;
    assert.equal(r.isError, true, name);
    assert.deepEqual(r.structuredContent, status === undefined ? { error } : { error, status }, `${name} ${JSON.stringify(args).slice(0, 80)}`);
    assert.deepEqual(seen, [], name);
  }
});

test("MSC-05 the integrations tools: the order of their steps", async () => {
  const g = grantOf(["read", "write"]), steps = [], fail = {};
  const step = (name, value) => async (...a) => { steps.push([name, ...a.slice(1).filter(x => typeof x !== "function")]); if (typeof a[1] === "function") a[1]({}); if (fail[name]) throw fail[name]; return value; };
  const integrations = { checkSources: async l => { steps.push(["checkSources", l]); }, update: step("update"), applyPatch: (c, p) => { steps.push(["applyPatch", p]); }, syncSources: step("syncSources", { results: 1 }), load: step("load", { raw: 1 }), view: c => ({ sources: [c] }),
    viewOf: step("viewOf", { smtpConfigured: true, email: { to: "a" } }), confirmMail: step("confirmMail", "c"), sendVerify: step("sendVerify", "v"), testMail: step("testMail", "t"), sendDigest: step("sendDigest", "d") };
  const { call } = handlerWith({ service: {}, integrations });
  const run = async (name, args) => { steps.length = 0; return (await call(name, args, g)).result.structuredContent; };
  assert.deepEqual(await run("trellis_sync_sources", { sources: [{ id: "a" }], ids: ["a"] }), { ok: true, results: 1, sources: [{ raw: 1 }] });
  assert.deepEqual(steps, [["checkSources", [{ id: "a" }]], ["update"], ["applyPatch", { sources: [{ id: "a" }] }], ["syncSources", { only: ["a"] }], ["load"]], "the addresses are checked before anything is stored");
  await run("trellis_sync_sources", {});
  assert.deepEqual(steps, [["syncSources", { only: null }], ["load"]]);
  assert.deepEqual(await run("trellis_notifications", { digest: true, test: true, verify: true, confirm: "tok", email: { to: "b" } }), { ok: true, smtpConfigured: true, email: { to: "a" }, confirm: "c", verify: "v", test: "t", digest: "d" });
  assert.deepEqual(steps, [["update"], ["applyPatch", { email: { to: "b" } }], ["confirmMail", "tok"], ["sendVerify"], ["testMail"], ["sendDigest", { force: true }], ["load"], ["viewOf", { raw: 1 }]]);
  fail.sendVerify = Object.assign(new Error("no mail here"), { status: 501 });
  assert.deepEqual(await run("trellis_notifications", { verify: true, test: true }), { error: "no mail here", status: 501 }, "a server without mail is an answer, not a fault");
  assert.deepEqual(steps, [["sendVerify"]]);
  fail.sendVerify = new Error("broken");
  await assert.rejects(run("trellis_notifications", { verify: true }), /broken/);
  const none = handlerWith({ service: {}, integrations: null });
  assert.deepEqual((await none.call("trellis_sync_sources", {}, g)).result.structuredContent, { error: "task sources aren't available on this server" });
  assert.deepEqual((await none.call("trellis_notifications", {}, g)).result.structuredContent, { error: "e-mail notifications aren't available on this server" });
});

test("MSC-06 complete, archive, reopen and restore", async () => {
  const day = 864e5, now = new Date(Date.UTC(2026, 10, 16));
  const run = async (name, task, args = {}) => {
    const s = { tasks: { t1: Object.assign({ id: "t1", title: "x", status: "next", createdAt: 1, updatedAt: 1 }, task) }, projects: {}, settings: {} };
    let wrote = true;
    const service = { mutate: async (ns, fn) => { const r = fn(s, now); if (r && r.__noWrite) { wrote = false; return r.value; } return r; } };
    const r = (await handlerWith({ service }).call(name, Object.assign({ id: "t1" }, args), grantOf(["write"]))).result.structuredContent;
    assert.equal(r.ok, true, `${name} ${JSON.stringify(r)}`);
    return [s.tasks.t1.status, s.tasks.t1.deletedAt || null, wrote];
  };
  assert.deepEqual(await run("trellis_complete_task", {}), ["done", null, true]);
  assert.deepEqual(await run("trellis_archive_task", {}), ["archived", null, true]);
  assert.deepEqual(await run("trellis_reopen_task", { status: "done", completedAt: 5 }, { status: "waiting" }), ["waiting", null, true]);
  assert.deepEqual(await run("trellis_reopen_task", {}, { status: "next" }), ["next", null, false]);
  assert.deepEqual(await run("trellis_restore_task", { deletedAt: now.getTime() - day }, { expectedVersion: "another" }), ["next", null, true], "a restore takes no version");
  assert.deepEqual(await run("trellis_restore_task", {}), ["next", null, false]);
});
