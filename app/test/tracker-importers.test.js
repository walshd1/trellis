/* js/plane/importers.js pure parts (Plane gap 9): Jira / Linear / Asana exports, mapping, plan; pull-request links over a fake
   network. Ids PLB-9x. Run: node test/tracker-importers.test.js */
"use strict";
const assert = require("node:assert");
globalThis.TrellisInbound = require("../lib/inbound.js"); // start-up code in the page: reads the answers
const PLI = require("../js/plane/importers.js");
const Importers = require("../js/io/importers.js");
const csv = s => Importers.parseCSV(s);
let n = 0; const pending = [];
const ok = (name, fn) => { pending.push((async () => { await fn(); n++; console.log("  ok - " + name); })()); };

const JIRA_CSV = "Summary,Issue key,Issue id,Issue Type,Status,Priority,Assignee,Labels,Labels,Due date,Parent,Project name\n" +
  "Checkout times out,WEB-42,10001,Bug,In Progress,High,Priya Shah,payments,urgent,2026-11-28,,Web\n" +
  "Retry the gateway,WEB-43,10002,Sub-task,To Do,Medium,,payments,,,WEB-42,Web\n" +
  "Old flow,WEB-40,10000,Task,Won't Do,Low,Sam,,,,,Web\n";
ok("PLB-90 Jira CSV: detected, parsed (repeated Labels columns, parent), statuses guessed into state groups", () => {
  assert.strictEqual(PLI.detect(JIRA_CSV), "jira");
  const items = PLI.parse(JIRA_CSV, "jira", csv);
  assert.strictEqual(items.length, 3);
  assert.deepStrictEqual(items[0].labels, ["payments", "urgent"]); assert.strictEqual(items[1].parent, "WEB-42"); assert.strictEqual(items[0].due, "2026-11-28");
  const m = PLI.defaultMapping(items);
  assert.deepStrictEqual([m.states["In Progress"].group, m.states["To Do"].group, m.states["Won't Do"].group], ["started", "unstarted", "cancelled"]);
  assert.deepStrictEqual([m.priorities.High, m.priorities.Medium, m.priorities.Low], [3, 2, 1]);
  m.labels.urgent = ""; m.users["Priya Shah"] = "Priya";
  const plan = PLI.buildPlan(items, m, { name: "Web" });
  assert.strictEqual(plan.project.name, "Web");
  assert.ok(["backlog", "unstarted", "started", "completed", "cancelled"].every(g => plan.project.states.some(s => s.group === g)), "every state group has a state");
  const t = plan.tasks[0]; assert.deepStrictEqual([t.state, t.group, t.priority, t.tags.join(), t.assignee], ["In Progress", "started", 3, "payments", "Priya"]);
});

ok("PLB-91 Linear JSON (GraphQL nodes) and CSV, Asana JSON", () => {
  const lin = JSON.stringify({ data: { issues: { nodes: [{ identifier: "ENG-7", title: "Rate limit API", description: "Add 429s", priority: 1, dueDate: "2026-12-01", state: { name: "Todo", type: "unstarted" }, labels: { nodes: [{ name: "backend" }] }, assignee: { name: "Ana" }, team: { name: "Eng" } }, { identifier: "ENG-8", title: "Docs", priority: 0, state: { name: "Done", type: "completed" }, labels: { nodes: [] }, parent: { identifier: "ENG-7" } }] } } });
  assert.strictEqual(PLI.detect(lin), "linear");
  const li = PLI.parse(lin, "linear", csv);
  assert.deepStrictEqual([li[0].key, li[0].priority, li[0].labels.join(), li[0].assignee, li[1].done, li[1].parent], ["ENG-7", 4, "backend", "Ana", true, "ENG-7"]);
  assert.strictEqual(PLI.defaultMapping(li).states.Done.group, "completed");
  const lcsv = "ID,Title,Description,Status,Priority,Assignee,Labels,Due Date,Created,Completed,Parent issue,Team\nENG-9,Cache,,In Review,Urgent,Ana,\"api, perf\",,,,,Eng\n";
  assert.strictEqual(PLI.detect(lcsv), "linear");
  const lc = PLI.parse(lcsv, "linear", csv)[0]; assert.deepStrictEqual([lc.labels.join(), PLI.defaultMapping([lc]).states["In Review"].group, PLI.defaultMapping([lc]).priorities.Urgent], ["api,perf", "started", 4]);
  const asana = JSON.stringify({ data: [{ gid: "1201", name: "Write launch email", notes: "Draft", completed: false, assignee: { name: "Priya" }, due_on: "2026-11-20", tags: [{ name: "marketing" }], memberships: [{ section: { name: "To do" } }] }, { gid: "1202", name: "Book venue", completed: true }] });
  assert.strictEqual(PLI.detect(asana), "asana");
  const as = PLI.parse(asana, "asana", csv); assert.deepStrictEqual([as[0].status, as[0].labels.join(), as[1].done], ["To do", "marketing", true]);
});

ok("PLB-92 pull requests: identifiers found in title, body or branch; GitHub and GitLab states normalized; links planned", async () => {
  assert.deepStrictEqual(PLI.refsIn("Fix web-12 and WEB-13 (see feature/WEB-14-login)"), ["WEB-12", "WEB-13", "WEB-14"]);
  const calls = [];
  const fake = async (url, o) => { calls.push(url + " " + (o.headers.Authorization || "")); if (/api\.github\.com\/repos\/acme\/web\/pulls/.test(url)) return { ok: true, text: async () => JSON.stringify([{ id: 1, number: 7, title: "WEB-12 login", body: "", head: { ref: "x" }, state: "closed", merged_at: "2026-11-15T10:00:00Z", html_url: "https://github.com/acme/web/pull/7" }, { id: 2, number: 8, title: "chore", body: "Refs WEB-13", head: { ref: "y" }, state: "open", merged_at: null, html_url: "u" }] )}; if (/gitlab\.example\.com\/api\/v4\/projects\/acme%2Fapi\/merge_requests/.test(url)) return { ok: true, text: async () => JSON.stringify([{ id: 5, iid: 3, title: "Pipeline", description: "", source_branch: "WEB-12-ci", state: "opened", web_url: "w" }] )}; return { ok: false, status: 404, text: async () => JSON.stringify(({}) )}; };
  const gh = await PLI.fetchPRs({ provider: "github", repo: "acme/web" }, "tok", fake);
  assert.deepStrictEqual(gh.map(p => p.state), ["merged", "open"]); assert.ok(calls[0].endsWith("Bearer tok"));
  const gl = await PLI.fetchPRs({ provider: "gitlab", repo: "acme/api", base: "https://gitlab.example.com" }, "t2", fake);
  assert.deepStrictEqual([gl[0].state, gl[0].number], ["open", 3]);
  const tasks = [{ id: "a", projectId: "p", num: 12 }, { id: "b", projectId: "p", num: 13 }, { id: "c", projectId: "q", num: 12 }];
  const links = PLI.planLinks(gh.concat(gl), tasks, { p: { identifier: "WEB" }, q: { identifier: "API" } });
  assert.deepStrictEqual(links.map(l => l.taskId + ":" + l.pr.number), ["a:7", "b:8", "a:3"]);
  await assert.rejects(PLI.fetchPRs({ provider: "github", repo: "nope/x" }, "t", fake), /404/);
});

ok("PLB-92b commits: GitHub and GitLab commits in one shape, the request sent, a refusal, and a task's list of commits", async () => {
  const calls = [], fake = async (url, o) => { calls.push(url + " " + o.headers.Authorization); if (/nope/.test(url)) return { ok: false, status: 404 };
    return { ok: true, text: async () => JSON.stringify((/gitlab/.test(url) ? [{ id: "c".repeat(40), title: "API-3 fix", message: "API-3 fix\n\nbody", web_url: "https://gitlab.example.com/x/-/commit/c", committed_date: "2026-12-02T08:00:00Z" }, null] : [{ sha: "a".repeat(40), commit: { message: "WEB-12 login\n\nmore", author: { date: "2026-12-01T10:00:00Z" } }, html_url: "https://github.com/acme/web/commit/a" }, { sha: "b".repeat(40) }]) )}; };
  const gh = await PLI.fetchCommits({ provider: "github", repo: "acme/web" }, "tok", fake), gl = await PLI.fetchCommits({ provider: "gitlab", repo: "acme/api", base: "https://gitlab.example.com/api/v4/" }, "t2", fake);
  assert.deepStrictEqual(calls, ["https://api.github.com/repos/acme/web/commits?per_page=100 Bearer tok", "https://gitlab.example.com/api/v4/projects/acme%2Fapi/repository/commits?per_page=100 Bearer t2"]);
  assert.deepStrictEqual(gh, [{ provider: "github", id: "a".repeat(40), title: "WEB-12 login", text: "WEB-12 login\n\nmore", url: "https://github.com/acme/web/commit/a", at: "2026-12-01T10:00:00Z" }, { provider: "github", id: "b".repeat(40), title: "", text: "", url: "", at: "" }]);
  assert.deepStrictEqual(gl, [{ provider: "gitlab", id: "c".repeat(40), title: "API-3 fix", text: "API-3 fix\n\nbody", url: "https://gitlab.example.com/x/-/commit/c", at: "2026-12-02T08:00:00Z" }, { provider: "gitlab", id: "", title: "", text: "", url: "", at: "" }]);
  assert.deepStrictEqual([PLI.normGithubCommits(null), PLI.normGitlabCommits("x")], [[], []]);
  await assert.rejects(PLI.fetchCommits({ provider: "github", repo: "nope/x" }, "t", fake), /GitHub answered 404/); await assert.rejects(PLI.fetchCommits({ provider: "gitlab", repo: "nope/x" }, "t", fake), /GitLab answered 404/);
  assert.deepStrictEqual(PLI.planLinks(gh.concat(gl), [{ id: "a", projectId: "p", num: 12 }, { id: "c", projectId: "q", num: 3 }], { p: { identifier: "WEB" }, q: { identifier: "API" } }).map(l => l.taskId + ":" + l.pr.id.slice(0, 2)), ["a:aa", "c:cc"]);
  const one = PLI.withCommit([], gh[0]); assert.deepStrictEqual(one, [{ id: "a".repeat(40), provider: "github", title: "WEB-12 login", url: "https://github.com/acme/web/commit/a", at: "2026-12-01T10:00:00Z" }]);
  assert.deepStrictEqual([PLI.withCommit(one, gh[0]), PLI.withCommit(one, gl[1])], [null, null]);
  const many = Array.from({ length: 30 }, (x, i) => ({ id: "h" + i })), next = PLI.withCommit(many, gh[0]); assert.deepStrictEqual([next.length, next[0].id, next[29].id], [30, "h1", "a".repeat(40)]);
});

Promise.all(pending).then(() => console.log(`tracker-importers.test.js: ${n} checks passed`), e => { console.error(e); process.exit(1); });
