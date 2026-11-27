"use strict";
/* Inbox mode on the server (app CONTRACT.md "Inbox mode"): where a workspace's Inbox is a project, unprocessed tasks with no
   project (captures, e-mail in, IMAP, forms, MCP, REST) go into it; the Inbox project can't be deleted or archived here. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/trellis");
const { startApp, snap } = require("./helpers");

const now = new Date("2026-11-16T10:00:00");
const inboxProject = (id, extra = {}) => Object.assign({ id, name: "Inbox", inbox: true, status: "active", sections: [], createdAt: 1, updatedAt: 1, deletedAt: null }, extra);

describe("inbox mode: placement (pure)", () => {
  test("IBXSV-01 status mode (no Inbox project): captures stay in the Inbox status with no project", () => {
    const s = { tasks: {}, projects: {} };
    const t = T.createTask(s, T.captureFields(s, "Buy stamps", now).fields, now, { explicitStatus: true });
    assert.equal(t.status, "inbox"); assert.equal(t.projectId, null);
  });
  test("IBXSV-02 project mode: unprocessed tasks with no project go into the Inbox project; others are unchanged", () => {
    const s = { tasks: {}, projects: { inbox: inboxProject("inbox"), k: { id: "k", name: "Kitchen", status: "active" } } };
    assert.equal(T.createTask(s, { title: "Captured", status: "inbox" }, now).projectId, "inbox");
    assert.equal(T.createTask(s, { title: "Filed", status: "inbox", projectId: "k" }, now).projectId, "k");
    assert.equal(T.createTask(s, { title: "Next", status: "next" }, now).projectId, null);
    assert.equal(T.createTask(s, { title: "Started", status: "inbox", start: "2026-11-17" }, now, { explicitStatus: false }).projectId, null, "a start date makes it a next action first (the app's rule), so no Inbox");
  });
  test("IBXSV-03 an archived (status-mode) or deleted Inbox project is not used; each workspace has its own", () => {
    const s = { tasks: {}, projects: { inbox: inboxProject("inbox", { status: "archived" }), "inbox-w2": inboxProject("inbox-w2", { workspaceId: "w2" }) } };
    assert.equal(T.createTask(s, { title: "Default ws", status: "inbox" }, now).projectId, null);
    const w = T.createTask(s, { title: "Work ws", status: "inbox", workspaceId: "w2" }, now);
    assert.equal(w.projectId, "inbox-w2");
    s.projects["inbox-w2"].deletedAt = 5;
    assert.equal(T.createTask(s, { title: "Work again", status: "inbox", workspaceId: "w2" }, now).projectId, null);
  });
  test("IBXSV-04 the Inbox project can't be deleted or archived through the API", () => {
    const s = { tasks: {}, projects: { inbox: inboxProject("inbox") } };
    assert.throws(() => T.deleteProject(s, "inbox", now), e => e.status === 409);
    assert.throws(() => T.patchProject(s, "inbox", { status: "archived" }, now), e => e.status === 409);
    assert.equal(T.patchProject(s, "inbox", { name: "Eingang" }, now).name, "Eingang", "renaming is fine");
  });
});

describe("inbox mode: endpoints", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" }); });
  after(() => h.close());
  test("IBXSV-05 capture, e-mail in and REST land in the Inbox project once the data has one", async () => {
    const c0 = await h.api("POST", "/v1/capture", { headers: { "Content-Type": "text/plain" }, raw: "Before" });
    assert.equal((await h.api("GET", `/v1/tasks/${c0.json.id}`)).json.projectId, null);
    const put = await h.api("PUT", "/v1/data", { body: snap("dev-a", {}, { projects: { inbox: inboxProject("inbox", { updatedAt: Date.now() }) } }) });
    assert.ok(put.status === 200 || put.status === 201, "data stored: " + put.status);
    const c1 = await h.api("POST", "/v1/capture", { headers: { "Content-Type": "text/plain" }, raw: "After" });
    assert.equal((await h.api("GET", `/v1/tasks/${c1.json.id}`)).json.projectId, "inbox");
    const r = await h.api("POST", "/v1/tasks", { body: { title: "Via REST" } });
    assert.equal(r.json.projectId, "inbox");
    const e = await h.api("POST", "/v1/email-in");
    const m = await fetch(h.base + e.json.email.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ Subject: "Mailed", TextBody: "x", From: "a@example.com", MessageID: "ibx-1" }) });
    assert.equal(m.status, 201);
    assert.equal((await h.api("GET", `/v1/tasks/${(await m.json()).id}`)).json.projectId, "inbox");
    assert.equal((await h.api("DELETE", "/v1/projects/inbox")).status, 409);
  });
});
