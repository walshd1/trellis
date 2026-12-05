"use strict";
// App workspaces (js/projects/workspaces.js) and the settings added with them: the server merges snapshots whose records carry
// `workspaceId` and whose settings hold workspaces / tag details / Inbox sections / plain values, and REST lists filter by
// workspace. Uses the vendored app sync layer (npm run vendor).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, snap, task } = require("./helpers");

describe("workspaces and new synced settings", () => {
  let h;
  before(async () => { h = await startApp({}); });
  after(() => h.close());

  test("two devices: workspace records and settings merge per item; plain values take the newer change", async () => {
    const d1 = snap("dev-1", { t1: task("t1", "Home chore"), t2: task("t2", "Brief", { workspaceId: "ws-work" }) }, {
      projects: { p1: { v: 2, id: "p1", name: "Launch", workspaceId: "ws-work", status: "active", createdAt: 1, updatedAt: 1000 } },
      settings: { workspaces: [{ id: "default", name: "Personal", updatedAt: 1 }, { id: "ws-work", name: "Work", updatedAt: 1000 }], areas: [{ id: "a1", name: "Office", workspaceId: "ws-work" }], tagMeta: { home: { desc: "House", updatedAt: 1000 } }, inboxSections: [{ id: "s1", name: "Reading" }], forecastTag: "today", focusLimit: 4 },
      settingsMeta: { workspaces: 1000, areas: 1000, tagMeta: 1000, inboxSections: 1000, forecastTag: 1000, focusLimit: 1000 },
    });
    let r = await h.api("PUT", "/v1/data", { body: d1 });
    assert.equal(r.status, 200);
    const d2 = snap("dev-2", { t3: task("t3", "Side project", { workspaceId: "ws-side" }) }, {
      settings: { workspaces: [{ id: "default", name: "Personal", updatedAt: 1 }, { id: "ws-side", name: "Side", updatedAt: 2000 }], tagMeta: { errand: { fav: true, updatedAt: 2000 } }, forecastTag: "flag", focusLimit: 6 },
      settingsMeta: { workspaces: 2000, tagMeta: 2000, forecastTag: 500, focusLimit: 2000 },
    });
    r = await h.api("PUT", "/v1/data", { body: d2 });
    assert.equal(r.status, 200);
    const g = (await h.api("GET", "/v1/data")).json;
    assert.equal(g.tasks.t2.workspaceId, "ws-work");
    assert.equal(g.tasks.t3.workspaceId, "ws-side");
    assert.equal(g.projects.p1.workspaceId, "ws-work");
    assert.deepEqual(g.settings.workspaces.map(w => w.id).sort(), ["default", "ws-side", "ws-work"]);
    assert.deepEqual(Object.keys(g.settings.tagMeta).sort(), ["errand", "home"]);
    assert.equal(g.settings.areas[0].workspaceId, "ws-work");
    assert.equal(g.settings.inboxSections[0].name, "Reading");
    assert.equal(g.settings.forecastTag, "today", "older plain value loses");
    assert.equal(g.settings.focusLimit, 6, "newer plain value wins");
  });

  test("REST: ?workspace= filters tasks and projects; tasks take their project's workspace", async () => {
    const all = await h.api("GET", "/v1/tasks");
    assert.equal(all.json.total, 3);
    assert.deepEqual((await h.api("GET", "/v1/tasks?workspace=ws-work")).json.tasks.map(t => t.title), ["Brief"]);
    assert.deepEqual((await h.api("GET", "/v1/tasks?workspace=default")).json.tasks.map(t => t.title), ["Home chore"]);
    assert.deepEqual((await h.api("GET", "/v1/projects?workspace=ws-work")).json.projects.map(p => p.name), ["Launch"]);
    assert.equal((await h.api("GET", "/v1/projects?workspace=default")).json.total, 0);
    const c = await h.api("POST", "/v1/tasks", { body: { title: "In Launch", props: { projectId: "p1" } } });
    assert.equal(c.status, 201);
    assert.equal(c.json.workspaceId, "ws-work");
    const d = await h.api("POST", "/v1/tasks", { body: { title: "Side note", props: { workspaceId: "ws-side" } } });
    assert.equal(d.json.workspaceId, "ws-side");
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "x", props: { workspaceId: 5 } } })).status, 400);
    const p = await h.api("POST", "/v1/projects", { body: { name: "Side app", workspaceId: "ws-side" } });
    assert.equal(p.json.workspaceId, "ws-side");
  });
});
