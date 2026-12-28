"use strict";
/* Focused regression tests for project-scoped Quick Add and the outgoing DNS deadline. Run with node --test. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/trellis");
const { createRecords } = require("../src/handlers/records");
const { createMcpHandler } = require("../src/mcp");
const { createSafeFetch } = require("../src/safe-fetch");

function fixture() {
  const snapshot = { tasks: {}, projects: {}, settings: { quickAddMode: "mindwtr" } };
  const now = new Date("2026-12-28T12:00:00Z");
  const project = T.createProject(snapshot, { name: "Allowed" }, now);
  // An in-memory service exercising the actual handler's mutation callback.
  return { snapshot, now, project, service: { mutate: async (ns, fn) => fn(snapshot, now) } };
}

test("project-scoped REST Quick Add cannot create a project indirectly", async () => {
  const { snapshot, project, service } = fixture();
  const handler = createRecords({ config: { maxJsonBody: 10000 }, service }).handlers["POST /v1/tasks"];
  const body = { input: "Test +OtherProject", props: { projectId: project.id } };
  const req = { headers: {}, inbound: { done: true, value: body, buf: Buffer.from(JSON.stringify(body)) } };
  const res = { writeHead() {}, end() {} };
  const params = { url: new URL("http://localhost/v1/tasks"), seg: ["tasks"], M: "POST", ns: "test", q: {}, auth: { kind: "api", projects: [project.id] }, lim: new Set([project.id]) };
  await assert.rejects(handler(req, res, params), { status: 403 });
  assert.deepEqual(Object.keys(snapshot.projects), [project.id]);
  assert.deepEqual(Object.keys(snapshot.tasks), []);
});

test("project-scoped MCP Quick Add cannot create a project indirectly", async () => {
  const { snapshot, project, service } = fixture();
  const mcp = createMcpHandler(service);
  const grant = { name: "scope-test", id: "test", scopes: ["read", "write"], projects: [project.id], form: "bearer" };
  const answer = await mcp.handle("test", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "trellis_add_task", arguments: { input: "Test +OtherProject", projectId: project.id } } }, {}, grant);
  assert.equal(answer.body.result.structuredContent.status, 403);
  assert.deepEqual(Object.keys(snapshot.projects), [project.id]);
  assert.deepEqual(Object.keys(snapshot.tasks), []);
});

test("unrestricted Quick Add retains project creation", () => {
  const { snapshot, now } = fixture();
  const { fields } = T.fieldsFromQuickAdd(snapshot, "Test +NewProject", now);
  assert.equal(snapshot.projects[fields.projectId].name, "NewProject");
});

test("outgoing request deadline includes DNS", { timeout: 1000 }, async () => {
  let release;
  const sf = createSafeFetch({ timeoutMs: 20, lookup: () => new Promise(resolve => { release = resolve; }) });
  const pending = sf.fetch("https://example.invalid");
  try {
    await assert.rejects(pending, { code: "ERR_SSRF_TIMEOUT" });
  } finally { if (release) release([{ address: "127.0.0.1", family: 4 }]); }
});

test("outgoing request abort interrupts DNS waiting", { timeout: 1000 }, async () => {
  let release;
  const sf = createSafeFetch({ timeoutMs: 10000, lookup: () => new Promise(resolve => { release = resolve; }) });
  const ac = new AbortController();
  const pending = sf.fetch("https://example.invalid", { signal: ac.signal });
  await Promise.resolve(); ac.abort();
  try { await assert.rejects(pending, { name: "AbortError" }); }
  finally { if (release) release([{ address: "127.0.0.1", family: 4 }]); }
});
