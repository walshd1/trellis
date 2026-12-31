/* node test/integrations.test.js — pure parts of js/integrations/connectors.js */
process.env.TZ = "UTC";
const assert = require("node:assert");
global.Recur = require("../js/core/recur.js");
global.Importers = require("../js/io/importers.js");
const I = require("../js/integrations/connectors.js");
const P = I.pure;
let n = 0;
const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL", name); throw e; } };

/* ---------- constants ---------- */
test("manifest", () => {
  assert.strictEqual(I.ATLASSIAN, "Atlassian");
  assert.deepStrictEqual(I.JIRA_TOOLS, ["getAccessibleAtlassianResources", "getVisibleJiraProjects", "searchJiraIssuesUsingJql", "getJiraIssue", "createJiraIssue", "editJiraIssue", "getTransitionsForJiraIssue", "transitionJiraIssue", "addCommentToJiraIssue"]);
  assert.strictEqual(P.JQL_DEFAULT, "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC");
});

/* ---------- durations ---------- */
test("parseDuration", () => {
  const d = P.parseDuration;
  assert.strictEqual(d("2.5 h"), 150);
  assert.strictEqual(d("PT2H30M"), 150);
  assert.strictEqual(d("2h 30m"), 150);
  assert.strictEqual(d("1:30"), 90);
  assert.strictEqual(d("45m"), 45);
  assert.strictEqual(d("2"), 120);
  assert.strictEqual(d("2", { bareUnit: "m" }), 2);
  assert.strictEqual(d("2", { bareUnit: "d" }), 960);
  assert.strictEqual(d("3 days"), 1440);
  assert.strictEqual(d("1w 2d"), 3360);
  assert.strictEqual(d("2d?"), 960);
  assert.strictEqual(d("1 hour and 15 minutes"), 75);
  assert.strictEqual(d("2,5 h"), 150);
  assert.strictEqual(d("P1DT2H"), 1560);
  assert.strictEqual(d(""), null);
  assert.strictEqual(d("soon"), null);
  assert.strictEqual(d("2 bananas"), null);
  const huge = "9".repeat(400);
  for (const input of [huge, `PT${huge}H`, `${huge}:30`, `${huge}m`]) assert.strictEqual(d(input), null, "overflow is not a duration");
  assert.strictEqual(d("9007199254740992m"), null, "minute count must be representable exactly");
});
test("parsePercent", () => {
  assert.strictEqual(P.parsePercent("50%"), 50);
  assert.strictEqual(P.parsePercent("50 %"), 50, "a space before the sign"); assert.strictEqual(P.parsePercent("%50"), 50); assert.strictEqual(P.parsePercent("5%0"), null);
  assert.strictEqual(P.parsePercent("100"), 100);
  assert.strictEqual(P.parsePercent("0.25"), 25);
  assert.strictEqual(P.parsePercent(""), null);
});
test("detectOrder", () => {
  assert.strictEqual(P.detectOrder(["11/20/2026", "1/2/2026"]), "MDY");
  assert.strictEqual(P.detectOrder(["20/11/2026"]), "DMY");
  assert.strictEqual(P.detectOrder(["20.11.2026"]), "DMY");
  assert.strictEqual(P.detectOrder(["1.2.2026"]), "DMY");
  assert.strictEqual(P.detectOrder(["1/2/2026"], "MDY"), "MDY");
});

/* ---------- UTF-16 ---------- */
test("decodeBytes", () => {
  const s = "Name,Due\nCafé ☕,2026-11-20\n";
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, "utf16le")]);
  assert.strictEqual(P.decodeBytes(le), s);
  const raw = Buffer.from(s, "utf16le"); const be = Buffer.alloc(raw.length + 2); be[0] = 0xfe; be[1] = 0xff;
  for (let i = 0; i < raw.length; i += 2) { be[i + 2] = raw[i + 1]; be[i + 3] = raw[i]; }
  assert.strictEqual(P.decodeBytes(be), s);
  assert.strictEqual(P.decodeBytes(Buffer.from("﻿" + s, "utf8")), s);
  assert.strictEqual(P.decodeBytes(Buffer.from(s, "utf16le")), s, "BOM-less UTF-16LE heuristic");
  assert.strictEqual(P.decodeBytes(new Uint8Array(Buffer.from(s)).buffer), s);
});

/* ---------- ADF ---------- */
test("flattenADF", () => {
  const doc = { type: "doc", version: 1, content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Goal" }] },
    { type: "paragraph", content: [{ type: "text", text: "Hello " }, { type: "text", text: "world", marks: [{ type: "strong" }] }, { type: "hardBreak" }, { type: "mention", attrs: { text: "@Sam" } }] },
    { type: "bulletList", content: [
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a1" }] }] }] }] },
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }] }] },
    { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] }] },
    { type: "codeBlock", content: [{ type: "text", text: "x = 1" }] },
    { type: "paragraph", content: [{ type: "inlineCard", attrs: { url: "https://example.com" } }] },
  ] };
  assert.strictEqual(P.flattenADF(doc), "## Goal\n\nHello world\n@Sam\n\n- a\n  - a1\n- b\n\n1. one\n\n```\nx = 1\n```\n\nhttps://example.com");
  assert.strictEqual(P.flattenADF("plain *markdown*"), "plain *markdown*");
  assert.strictEqual(P.flattenADF(JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "json" }] }] })), "json");
  assert.strictEqual(P.flattenADF(null), "");
});

/* ---------- maps ---------- */
test("priority and status maps", () => {
  assert.deepStrictEqual(["Highest", "High", "Medium", "Low", "Lowest", "Blocker"].map(P.jiraPriority), [4, 3, 2, 1, 0, undefined]);
  assert.strictEqual(P.jiraStatusToTrellis("done"), "done");
  assert.strictEqual(P.jiraStatusToTrellis("indeterminate"), "next");
  assert.strictEqual(P.jiraStatusToTrellis("new"), "next");
  assert.strictEqual(P.statusCategoryOf({ name: "In Review", statusCategory: { key: "indeterminate" } }), "indeterminate");
  assert.strictEqual(P.statusCategoryOf({ name: "Closed" }), "done");
  assert.deepStrictEqual(["Immediate", "Urgent", "High", "Normal", "Low", "Whatever"].map(P.opPriority), [5, 4, 3, 2, 1, 0]);
  assert.deepStrictEqual(["Closed", "Rejected", "Done", "Resolved", "On hold", "New", "In progress"].map(P.opStatus), ["done", "done", "done", "done", "someday", "next", "next"]);
});
test("buildJql", () => {
  assert.strictEqual(P.buildJql("", []), P.JQL_DEFAULT);
  assert.strictEqual(P.buildJql(P.JQL_DEFAULT, ["ABC", "XY"]), "project in (ABC, XY) AND (assignee = currentUser() AND statusCategory != Done) ORDER BY updated DESC");
  assert.strictEqual(P.buildJql("order by created", ["ABC"]), "project in (ABC) order by created");
});

/* ---------- argument matching ---------- */
test("matchArgs: Atlassian-style schemas", () => {
  const search = { type: "object", properties: { cloudId: { type: "string" }, jql: { type: "string" }, maxResults: { type: "number" }, fields: { type: "array", items: { type: "string" } } }, required: ["cloudId", "jql"] };
  let r = P.matchArgs(search, { cloudId: "c1", jql: "x", maxResults: 50, searchFields: ["summary"] }, ["jql"]);
  assert.ok(r.ok); assert.deepStrictEqual(r.args, { cloudId: "c1", jql: "x", maxResults: 50, fields: ["summary"] });
  const trans = { type: "object", properties: { cloudId: { type: "string" }, issueIdOrKey: { type: "string" }, transition: { type: "object", properties: { id: { type: "string" } } } }, required: ["cloudId", "issueIdOrKey", "transition"] };
  r = P.matchArgs(trans, { cloudId: "c", issueIdOrKey: "A-1", transitionId: 31 }, ["issueIdOrKey", "transitionId"]);
  assert.ok(r.ok); assert.deepStrictEqual(r.args.transition, { id: "31" });
  const cmt = { properties: { cloud_id: {}, issue_key: {}, comment: { type: "string" } }, required: ["issue_key", "comment"] };
  r = P.matchArgs(cmt, { cloudId: "c", issueIdOrKey: "A-1", commentBody: "hi" }, ["issueIdOrKey", "commentBody"]);
  assert.ok(r.ok); assert.deepStrictEqual(r.args, { cloud_id: "c", issue_key: "A-1", comment: "hi" });
});
test("matchArgs: missing essential or required", () => {
  const s = { properties: { cloudId: {}, issueIdOrKey: {} }, required: ["cloudId", "issueIdOrKey", "transitionPayload"] };
  const r = P.matchArgs(s, { cloudId: "c", issueIdOrKey: "A-1", transitionId: "1" }, ["transitionId"]);
  assert.strictEqual(r.ok, false); assert.deepStrictEqual(r.missing.sort(), ["transitionId", "transitionPayload"]);
  const r2 = P.matchArgs({ type: "object" }, { cloudId: "c", searchFields: ["a"] }, []);
  assert.ok(r2.ok); assert.deepStrictEqual(r2.args, { cloudId: "c", fields: ["a"] }, "no properties: canonical names pass through");
  const r3 = P.matchArgs({ properties: { fields: { type: "object" }, cloudId: {} }, required: ["fields"] }, { cloudId: "c", projectKey: "A", summary: "S" }, ["projectKey", "summary"]);
  assert.strictEqual(r3.ok, false);
  const r4 = P.matchArgs({ properties: { project: { type: "object" }, issuetype: { type: "object" }, summary: { type: "string" } } }, { projectKey: "A", issueTypeName: "Bug", summary: "S" }, ["projectKey", "summary"]);
  assert.deepStrictEqual(r4.args, { project: { key: "A" }, issuetype: { name: "Bug" }, summary: "S" });
});

/* ---------- Jira result parsing ---------- */
const ISSUES = { issues: [
  { id: "10001", key: "ABC-1", self: "https://acme.atlassian.net/rest/api/3/issue/10001", fields: { summary: "Fix login", status: { name: "In Progress", statusCategory: { key: "indeterminate" } }, duedate: "2026-11-20", priority: { name: "High" }, updated: "2026-11-10T10:00:00.000+0000", project: { key: "ABC", name: "Alpha" },
    description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Steps" }] }] } } },
  { key: "ABC-2", fields: { summary: "Write docs", status: { name: "Done", statusCategory: { key: "done" } }, priority: { name: "Lowest" }, updated: "u2" } },
] };
test("normalizeIssues", () => {
  const xs = P.normalizeIssues(ISSUES, "https://acme.atlassian.net/");
  assert.strictEqual(xs.length, 2);
  assert.deepStrictEqual(Object.assign({}, xs[0]), { key: "ABC-1", id: "10001", summary: "Fix login", status: "In Progress", statusCategory: "indeterminate", due: "2026-11-20", priorityName: "High", priority: 3, description: "Steps", updated: "2026-11-10T10:00:00.000+0000", projectKey: "ABC", projectName: "Alpha", issueType: "", url: "https://acme.atlassian.net/browse/ABC-1" });
  assert.strictEqual(xs[1].priority, 0); assert.strictEqual(xs[1].statusCategory, "done"); assert.strictEqual(xs[1].projectKey, "ABC");
  assert.strictEqual(P.normalizeIssues({ data: { values: ISSUES.issues } })[0].url, "https://acme.atlassian.net/browse/ABC-1", "nested list + url from self");
  assert.strictEqual(P.normalizeIssues(JSON.stringify(ISSUES)).length, 2, "string payload");
  assert.deepStrictEqual(P.normalizeIssues(null), []);
});
test("sites, projects, transitions", () => {
  assert.deepStrictEqual(P.normalizeSites([{ id: "c1", name: "acme", url: "https://acme.atlassian.net", scopes: [] }]), [{ id: "c1", name: "acme", url: "https://acme.atlassian.net" }]);
  assert.deepStrictEqual(P.normalizeProjects({ values: [{ key: "ABC", name: "Alpha", id: "1", issueTypes: [{ name: "Task" }, { name: "Bug" }, { name: "Sub-task", subtask: true }] }] }), [{ key: "ABC", name: "Alpha", id: "1", issueTypes: ["Task", "Bug"] }]);
  const tr = P.normalizeTransitions({ transitions: [{ id: "11", name: "Start", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } }, { id: "31", name: "Finish", to: { name: "Done", statusCategory: { key: "done" } } }] });
  assert.strictEqual(P.pickDoneTransition(tr).pick.id, "31");
  const two = tr.concat([{ id: "41", name: "Won't do", toName: "Rejected", toCategory: "done" }]);
  const pk = P.pickDoneTransition(two); assert.strictEqual(pk.pick, null); assert.strictEqual(pk.candidates.length, 2);
  assert.strictEqual(P.pickDoneTransition([{ id: "1", name: "Start", toCategory: "indeterminate" }]).candidates.length, 1);
});
test("planJiraSync: create / update / complete / conflict / unchanged", () => {
  const xs = P.normalizeIssues(ISSUES, "https://acme.atlassian.net");
  let plan = P.planJiraSync(xs, []);
  assert.deepStrictEqual(plan.ops.map(o => o.type), ["create", "create"]);
  assert.deepStrictEqual(plan.ops[0].fields, { title: "Fix login", notes: "Steps", due: "2026-11-20", status: "next", priority: 3 });
  assert.strictEqual(plan.ops[1].fields.status, "done");
  const base = { id: "t1", title: "Fix login", notes: "Steps", due: "2026-11-20", priority: 3, status: "next", updatedAt: 1000, ext: { system: "jira", key: "ABC-1", updated: "2026-11-10T10:00:00.000+0000", syncedAt: 1000, notesHash: P.fnv("Steps") } };
  plan = P.planJiraSync([xs[0]], [base]); assert.strictEqual(plan.unchanged, 1); assert.strictEqual(plan.ops.length, 0);
  const changed = Object.assign({}, xs[0], { summary: "Fix login page", updated: "later", description: "New steps", statusCategory: "done" });
  plan = P.planJiraSync([changed], [base]);
  assert.deepStrictEqual(plan.ops.map(o => o.type), ["update", "complete"]);
  assert.deepStrictEqual(plan.ops[0].patch, { title: "Fix login page", notes: "New steps" });
  const userNotes = Object.assign({}, base, { notes: "my own notes", ext: Object.assign({}, base.ext) });
  plan = P.planJiraSync([changed], [userNotes]); assert.ok(!("notes" in plan.ops[0].patch), "user-written notes are kept");
  const edited = Object.assign({}, base, { updatedAt: 9000 });
  plan = P.planJiraSync([changed], [edited]); assert.strictEqual(plan.conflicts.length, 1); assert.strictEqual(plan.ops.length, 0);
  const done = Object.assign({}, base, { status: "done" });
  plan = P.planJiraSync([Object.assign({}, xs[0], { updated: "again" })], [done]); assert.deepStrictEqual(plan.ops.map(o => o.type), ["update", "reopen"]);
  const inbox = Object.assign({}, base, { status: "inbox" });
  plan = P.planJiraSync([Object.assign({}, xs[0], { updated: "again" })], [inbox]); assert.strictEqual(plan.ops[0].patch.status, "next");
});

/* ---------- OpenProject ---------- */
const OP_CSV = `ID,Type,Subject,Status,Priority,Assignee,Author,Start date,Finish date,Estimated time,Spent time,% Complete,Parent,Project,Version,Category,Description
101,Epic,Launch website,In progress,High,Ana Lima,Bo,11/01/2026,11/30/2026,40 h,PT10H,25%,,Web,v1.0,Marketing,"Top-level ""epic"""
102,Task,Write copy,Closed,Normal,Ana Lima,Bo,11/02/2026,11/05/2026,2.5 h,2h 30m,100,#101,Web,v1.0,,
103,Bug,Fix footer,On hold,Immediate,,Bo,,11/12/2026,PT1H30M,,0,Task #101: Launch website,Web,,,
104,Task,Plan offsite,New,Low,,Bo,,,,,,999,Ops,,,
,Task,,New,Low,,,,,,,,,,,,
`;
test("openProjectCSV", () => {
  const p = P.openProjectCSV(OP_CSV, { baseUrl: "https://op.example.com/" });
  assert.ok(!p.error, p.error);
  assert.deepStrictEqual(p.counts, { projects: 2, tasks: 4, areas: 0, sections: 0, steps: 0, relations: 2, done: 1 });
  const [a, b, c, d] = p.tasks;
  assert.strictEqual(a.title, "Launch website"); assert.strictEqual(a.notes, 'Top-level "epic"');
  assert.strictEqual(a.start, "2026-11-01"); assert.strictEqual(a.due, "2026-11-30");
  assert.strictEqual(a.estimate, 2400); assert.strictEqual(a.timeSpent, 600); assert.strictEqual(a.percent, 25);
  assert.strictEqual(a.priority, 3); assert.strictEqual(a.status, "next"); assert.strictEqual(a.assignee, "Ana Lima");
  assert.deepStrictEqual(a.tags, ["epic", "marketing", "v1.0"]);
  assert.deepStrictEqual(a.ext, { system: "openproject", id: "101", url: "https://op.example.com/work_packages/101" });
  assert.strictEqual(b.status, "done"); assert.strictEqual(b.estimate, 150); assert.strictEqual(b.timeSpent, 150); assert.strictEqual(b.parentKey, a.key);
  assert.strictEqual(c.status, "someday"); assert.strictEqual(c.priority, 5); assert.strictEqual(c.estimate, 90); assert.strictEqual(c.parentKey, a.key);
  assert.strictEqual(d.parentKey, undefined); assert.strictEqual(d.priority, 1);
  assert.strictEqual(p.projects.find(x => x.key === a.projectKey).name, "Web");
  assert.ok(p.warnings.some(w => /without a subject/.test(w)));
  assert.ok(p.warnings.some(w => /parent.*not found/i.test(w)));
  const q = P.openProjectCSV(OP_CSV.replace(/,Finish date,/, ",Due date,"));
  assert.strictEqual(q.tasks[0].due, "2026-11-30"); assert.strictEqual(q.tasks[0].ext.url, undefined);
  assert.ok(P.openProjectCSV("a,b\n1,2").error);
  const semi = P.openProjectCSV("id;subject;status;finish date\n7;Dotted;New;20.11.2026\n");
  assert.strictEqual(semi.tasks[0].due, "2026-11-20");
});
test("openProjectExportCSV", () => {
  const tasks = { p: { id: "p", title: "Parent", ext: { system: "openproject", id: "55" }, relations: [] }, c: { id: "c", title: "Child, with comma", notes: "line1\nline2", status: "done", priority: 4, start: "2026-11-02T09:00", due: "2026-11-05", estimate: 90, assignee: "Ana", relations: [{ kind: "parenttask", taskId: "p" }] },
    q: { id: "q", title: "Q", status: "waiting", priority: 0, relations: [{ kind: "parenttask", taskId: "c" }] } };
  const csv = P.openProjectExportCSV([tasks.c, tasks.q], tasks);
  const rows = Importers.parseCSV(csv);
  assert.deepStrictEqual(rows[0], ["Subject", "Description", "Status", "Priority", "Start date", "Finish date", "Estimated time", "Assignee", "Parent"]);
  assert.deepStrictEqual(rows[1], ["Child, with comma", "line1\nline2", "Closed", "Urgent", "2026-11-02", "2026-11-05", "1.5", "Ana", "#55"]);
  assert.deepStrictEqual(rows[2], ["Q", "", "On hold", "Normal", "", "", "", "", "Child, with comma"]);
});

/* ---------- OmniFocus CSV ---------- */
const OF_CSV = `Task ID,Type,Name,Status,Project,Context,Start Date,Due Date,Completion Date,Duration,Flagged,Notes,Tags,Planned Date
1,Project,Home Renovation,active,,,,,,,0,Big one,,
1.1,Action,Buy paint,active,Home Renovation,Errands : Hardware,2026-11-18,2026-11-20 17:00,,30m,1,Get samples,"Weekend, Car",2026-11-19
1.2,Action,Prep walls,active,Home Renovation,,,,,,0,,,
1.2.1,Action,Sand,completed,Home Renovation,,,,2026-11-10,,0,,,
1.2.2,Action,Prime,active,Home Renovation,,,,,,0,,,
1.3,Action,Hire painter,active,Home Renovation,,,,,,0,,,
1.3.1,Action,Get quotes,active,Home Renovation,,,2026-11-25,,,0,,,
1.3.1.1,Action,Call Bob,active,Home Renovation,Phone,,,,,0,,,
2,Action,Renew passport,active,,,,,,1h,0,,,
`;
test("omnifocusCSV (UTF-16 file)", () => {
  const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(OF_CSV, "utf16le")]);
  const p = P.omnifocusCSV(P.decodeBytes(bytes));
  assert.ok(!p.error, p.error);
  assert.strictEqual(p.projects.length, 1); assert.strictEqual(p.projects[0].name, "Home Renovation"); assert.strictEqual(p.projects[0].notes, "Big one");
  const by = Object.fromEntries(p.tasks.map(t => [t.title, t]));
  const paint = by["Buy paint"];
  assert.strictEqual(paint.projectKey, p.projects[0].key); assert.strictEqual(paint.status, "next");
  assert.strictEqual(paint.start, "2026-11-18"); assert.strictEqual(paint.due, "2026-11-20T17:00");
  assert.strictEqual(paint.starred, true); assert.strictEqual(paint.priority, 3);
  assert.deepStrictEqual(paint.contexts, ["errands/hardware", "weekend", "car"]);
  assert.strictEqual(paint.estimate, 30);
  assert.ok(/Planned date \(OmniFocus\): 2026-11-19/.test(paint.notes) && /Duration \(OmniFocus\): 30m/.test(paint.notes) && /Get samples/.test(paint.notes));
  assert.deepStrictEqual(by["Prep walls"].steps.map(s => [s.text, s.done]), [["Sand", true], ["Prime", false]], "one level of simple children → checklist");
  assert.ok(by["Hire painter › Get quotes"], "child with a date is flattened");
  assert.strictEqual(by["Hire painter › Get quotes"].due, "2026-11-25");
  assert.ok(/OmniFocus hierarchy: Home Renovation › Hire painter › Get quotes/.test(by["Hire painter › Get quotes"].notes));
  assert.deepStrictEqual(by["Hire painter › Get quotes › Call Bob"].contexts, ["phone"]);
  assert.strictEqual(by["Renew passport"].projectKey, undefined); assert.strictEqual(by["Renew passport"].status, "inbox"); assert.strictEqual(by["Renew passport"].estimate, 60);
  assert.strictEqual(p.counts.steps, 2);
  assert.ok(p.warnings.some(w => /Parent › Child/.test(w)));
});
test("omnifocusCSV without Task ID uses the Project column", () => {
  const p = P.omnifocusCSV("Type,Name,Project,Due Date,Flagged,Status\nAction,A,Work,11/20/2026,yes,Completed\nAction,B,,,,\n");
  assert.strictEqual(p.tasks[0].due, "2026-11-20"); assert.strictEqual(p.tasks[0].status, "done"); assert.strictEqual(p.tasks[0].starred, true);
  assert.strictEqual(p.projects[0].name, "Work"); assert.strictEqual(p.tasks[1].status, "inbox");
  assert.ok(P.omnifocusCSV("foo,bar\n1,2").error);
});

/* ---------- OmniFocus JSON ---------- */
const OF_JSON = {
  metadata: { folders: [{ id: "f1", name: "Work" }, { id: "f2", name: "Clients", parent: "f1" }], tags: [{ id: "g1", name: "Phone" }, { id: "g2", name: "Deep Work" }],
    projects: [{ id: "p1", name: "Acme rollout", folder: "f2", status: "active", note: "Q4" }, { id: "p2", name: "Someday garden", status: "on hold" }] },
  tasks: [
    { id: "t1", name: "Kickoff call", project: "p1", tags: ["g1"], dueDate: "2026-11-21T10:00", deferDate: "2026-11-19", flagged: true, estimatedMinutes: 45, plannedDate: "2026-11-20",
      repetitionRule: { ruleString: "FREQ=WEEKLY;INTERVAL=1", method: "fixed" } },
    { id: "t2", name: "Draft plan", project: "p1", children: [{ id: "t2a", name: "Outline" }, { id: "t2b", name: "Budget", completed: true }] },
    { id: "t3", name: "Odd repeat", project: "p1", repetitionRule: { ruleString: "FREQ=MONTHLY;BYDAY=MO;BYSETPOS=2" } },
    { id: "t4", name: "Loose action", tags: ["Deep Work"] },
    { id: "t5", name: "Plant bulbs", project: "p2", completed: true, completionDate: "2026-10-01T09:00:00Z" },
    { id: "t6", name: "Child of t1 via parent", parent: "t2", note: "has notes" },
  ],
};
test("omnifocusJSON", () => {
  const p = P.omnifocusJSON(JSON.stringify(OF_JSON));
  assert.ok(!p.error, p.error);
  assert.deepStrictEqual(p.areas.map(a => a.name), ["Work / Clients"]);
  const acme = p.projects.find(x => x.name === "Acme rollout"); assert.strictEqual(acme.areaKey, p.areas[0].key); assert.strictEqual(acme.notes, "Q4");
  assert.strictEqual(p.projects.find(x => x.name === "Someday garden").status, "someday");
  const by = Object.fromEntries(p.tasks.map(t => [t.title, t]));
  const k = by["Kickoff call"];
  assert.strictEqual(k.due, "2026-11-21T10:00"); assert.strictEqual(k.start, "2026-11-19"); assert.strictEqual(k.priority, 3); assert.strictEqual(k.starred, true);
  assert.deepStrictEqual(k.contexts, ["phone"]); assert.strictEqual(k.estimate, 45); assert.ok(/Planned date/.test(k.notes));
  if (global.Recur) { assert.ok(k.recurrence, "weekly rule converted"); assert.strictEqual(k.recurrence.freq, "week"); }
  assert.ok(/Repeat rule \(OmniFocus, not converted\): FREQ=MONTHLY;BYDAY=MO;BYSETPOS=2/.test(by["Odd repeat"].notes));
  assert.ok(p.warnings.some(w => /couldn't be converted/.test(w)));
  assert.strictEqual(by["Loose action"].projectKey, undefined); assert.deepStrictEqual(by["Loose action"].contexts, ["deep-work"]); assert.strictEqual(by["Loose action"].status, "inbox");
  assert.strictEqual(by["Plant bulbs"].status, "done"); assert.strictEqual(by["Plant bulbs"].completedAt, Date.parse("2026-10-01T09:00:00Z"));
  assert.strictEqual(by["Plant bulbs"].status, "done");
  assert.ok(by["Draft plan › Child of t1 via parent"], "parent reference + child with notes → flattened");
  assert.ok(by["Draft plan › Outline"]);
  assert.ok(P.omnifocusJSON("{nope").error);
  const simple = P.omnifocusJSON({ tasks: [{ id: "a", name: "List", project: { id: "px", name: "P" }, children: [{ name: "x" }, { name: "y", completed: true }] }] });
  assert.deepStrictEqual(simple.tasks[0].steps.map(s => [s.text, s.done]), [["x", false], ["y", true]]);
  assert.strictEqual(simple.projects[0].name, "P");
  assert.ok(P.omnifocusAuto(JSON.stringify(OF_JSON)).tasks.length > 0);
  assert.ok(P.omnifocusAuto(OF_CSV).tasks.length > 0);
  const malformed = P.omnifocusJSON({ tasks: [{ id: "bad", name: "Keep", repetitionRule: { ruleString: "FREQ=WEEKLY;INTERVAL=1", method: [{ toString: {} }] } }] });
  assert.strictEqual(malformed.tasks[0].title, "Keep");
  assert.strictEqual(malformed.tasks[0].recurrence.freq, "week");
});

/* ---------- OmniPlan ---------- */
const OPL_CSV = `WBS,Title,Start,End,Duration,Effort,Completed,Assigned,Notes
1,Design,11/2/26 9:00 AM,11/6/26 5:00 PM,5d,5d,100%,Ana,
1.1,Wireframes,11/2/26 9:00 AM,11/3/26 5:00 PM,2d,2d,100%,Ana,Low-fi first
1.2,Visual design,11/4/26 9:00 AM,11/6/26 5:00 PM,3d,1w,50%,"Ana, Bo (50%)",
2,Build,11/9/26 9:00 AM,11/20/26 5:00 PM,2w,,0%,,
2.1,Frontend,11/9/26,11/13/26,1w,30h,0%,Cy,
3,Launch,11/23/26,11/23/26,0d,,0%,,Milestone
`;
test("omniplanCSV", () => {
  const p = P.omniplanCSV(OPL_CSV, { fileName: "Website_launch.csv" });
  assert.ok(!p.error, p.error);
  assert.deepStrictEqual(p.projects.map(x => x.name), ["Website launch"]);
  const by = Object.fromEntries(p.tasks.map(t => [t.title, t]));
  assert.strictEqual(by.Design.status, "done"); assert.strictEqual(by.Design.start, "2026-11-02T09:00"); assert.strictEqual(by.Design.end, "2026-11-06T17:00"); assert.strictEqual(by.Design.estimate, 2400);
  assert.strictEqual(by.Wireframes.parentKey, by.Design.key); assert.strictEqual(by.Wireframes.estimate, 960); assert.ok(/Low-fi first/.test(by.Wireframes.notes));
  assert.strictEqual(by["Visual design"].estimate, 2400, "effort preferred over duration"); assert.strictEqual(by["Visual design"].percent, 50); assert.strictEqual(by["Visual design"].status, "next");
  assert.strictEqual(by["Visual design"].assignee, "Ana"); assert.ok(/Ana, Bo/.test(by["Visual design"].notes));
  assert.strictEqual(by.Build.estimate, 4800); assert.strictEqual(by.Frontend.parentKey, by.Build.key); assert.strictEqual(by.Frontend.estimate, 1800); assert.strictEqual(by.Frontend.start, "2026-11-09");
  assert.strictEqual(by.Launch.estimate, null); assert.strictEqual(by.Launch.parentKey, undefined);
  assert.strictEqual(p.counts.relations, 3);
  const lvl = P.omniplanCSV("Name,Outline Level,Effort\nA,1,4h\nB,2,2h\nC,3,1h\nD,2,\n");
  const L = Object.fromEntries(lvl.tasks.map(t => [t.title, t]));
  assert.strictEqual(L.B.parentKey, L.A.key); assert.strictEqual(L.C.parentKey, L.B.key); assert.strictEqual(L.D.parentKey, L.A.key);
  assert.strictEqual(L.A.estimate, 240);
  assert.ok(P.omniplanCSV("x,y\n1,2").error);
});

console.log(`integrations.test.js: ${n} tests passed`);
