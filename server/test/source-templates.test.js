"use strict";
/* Workstream 2 of the December 2026 gap re-audit, G6 (Bugwarrior templates, FULL-TASKWARRIOR row 230) on the sync server's
   source runner: a source's title template, project template and label map are saved with PATCH /v1/integrations, shown
   by GET, and applied when Gitea and Redmine issues (local fakes) become or update tasks. Test ids WS2-S0x. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");

function fakes() {
  const gt = [{ number: 5, title: "Gitea bug", body: "b", state: "open", html_url: "https://gitea.example/o/r/issues/5", updated_at: "2026-12-10T06:00:00Z", repository: { full_name: "o/r" }, labels: [{ name: "bug" }, { name: "P1" }, { name: "noise" }, { name: "keep" }] }];
  const rm = [{ id: 77, subject: "Redmine task", status: { id: 1, name: "New", is_closed: false }, updated_on: "2026-12-10T06:00:00Z", project: { name: "Office" }, tracker: { name: "Support" }, priority: { name: "Normal" } }];
  const server = http.createServer((req, res) => {
    const json = (st, o) => { res.writeHead(st, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    const P = new URL(req.url, "http://x").pathname;
    if (P === "/gt/api/v1/repos/issues/search" && req.headers.authorization === "token gt-tok") return json(200, gt);
    if (P === "/rm/issues.json" && req.headers["x-redmine-api-key"] === "rm-key") return json(200, { issues: rm, total_count: rm.length });
    json(404, {});
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, gt, rm, close: () => new Promise(c => server.close(c)) })));
}

describe("WS2-S templates and label map on the sync server", () => {
  let h, api, now;
  before(async () => { api = await fakes(); now = new Date(2026, 11, 11, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" }, { clock: () => new Date(now) }); });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  const projects = async () => (await h.api("GET", "/v1/projects")).json.projects;

  test("WS2-S01 templates saved and shown; an unreadable label map row is dropped", async () => {
    const p = await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "gt", type: "gitea", baseUrl: `${api.base}/gt`, token: "gt-tok", titleTpl: "[{repo}] {title} #{number}", projectTpl: "Code {repo}", labelMap: [{ label: "bug", to: "tag:defect" }, { label: "P1", to: "priority:H" }, { label: "noise", to: "tag:" }, { label: "x", to: "priority:Z" }] },
      { id: "rm", type: "redmine", baseUrl: `${api.base}/rm`, token: "rm-key", titleTpl: "RM-{number}: {title} {unknown}" },
    ] } });
    assert.equal(p.status, 200, JSON.stringify(p.json));
    const g = p.json.sources.find(s => s.id === "gt");
    assert.equal(g.titleTpl, "[{repo}] {title} #{number}"); assert.equal(g.projectTpl, "Code {repo}");
    assert.deepEqual(g.labelMap, [{ label: "bug", to: "tag:defect" }, { label: "P1", to: "priority:H" }, { label: "noise", to: "tag:" }]);
    // a later save of another field keeps them (the app sends {id, type} for the other sources)
    const p2 = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gt", type: "gitea" }, { id: "rm", type: "redmine" }] } });
    assert.equal(p2.json.sources.find(s => s.id === "gt").titleTpl, "[{repo}] {title} #{number}");
  });

  test("WS2-S02 a sync applies them: title, project (made on first use), tags and priority", async () => {
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r.json.results.map(x => [x.id, x.created, x.error]), [["gt", 1, null], ["rm", 1, null]]);
    const all = await tasks();
    const g = all.find(t => t.ext && t.ext.system === "gitea");
    assert.equal(g.title, "[o/r] Gitea bug #5");
    assert.deepEqual(g.tags, ["defect", "keep"]); assert.equal(g.priority, 3);
    const ps = await projects();
    assert.equal(ps.find(x => x.id === g.projectId).name, "Code o/r");
    const m = all.find(t => t.ext && t.ext.system === "redmine");
    assert.equal(m.title, "RM-77: Redmine task {unknown}", "an unknown placeholder is shown as typed");
    assert.equal(ps.find(x => x.id === m.projectId).name, "Redmine issues", "no project template: the source's project");
  });

  test("WS2-S03 a changed template retitles the tasks on the next sync", async () => {
    now = new Date(2026, 11, 11, 10, 0);
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "gt", type: "gitea", titleTpl: "{title} ({id})" }, { id: "rm", type: "redmine", titleTpl: "" }] } });
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r.json.results.map(x => [x.id, x.updated]), [["gt", 1], ["rm", 1]]);
    const all = await tasks();
    assert.equal(all.find(t => t.ext && t.ext.system === "gitea").title, "Gitea bug (o/r#5)");
    assert.equal(all.find(t => t.ext && t.ext.system === "redmine").title, "Redmine task (#77)", "an empty template: the source's own title");
  });
});
