/* node test/integrations.smoke.js — Jira through a fake "Atlassian" connector + CSV/JSON imports, in the real page. */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("node:assert");

const OP_CSV = `ID,Type,Subject,Status,Priority,Assignee,Start date,Finish date,Estimated time,Spent time,% Complete,Parent,Project,Version,Category,Description
101,Epic,Launch website,In progress,High,Ana Lima,2026-11-01,2026-11-30,40 h,PT10H,25%,,Web,v1.0,Marketing,Top-level
102,Task,Write copy,Closed,Normal,Ana Lima,2026-11-02,2026-11-05,2.5 h,2h 30m,100,#101,Web,v1.0,,
103,Bug,Fix footer,On hold,Immediate,,,2026-11-12,PT1H30M,,0,#101,Web,,,
104,Task,Plan offsite,New,Low,,,,,,,,Ops,,,
`;
const OF_CSV = `Task ID,Type,Name,Status,Project,Context,Start Date,Due Date,Completion Date,Duration,Flagged,Notes,Tags
1,Project,Home Renovation,active,,,,,,,0,,
1.1,Action,Buy paint,active,Home Renovation,Errands,2026-11-18,2026-11-20,,30m,1,,Weekend
1.2,Action,Prep walls,active,Home Renovation,,,,,,0,,
1.2.1,Action,Sand,completed,Home Renovation,,,,2026-11-10,,0,,
1.2.2,Action,Prime,active,Home Renovation,,,,,,0,,
2,Action,Renew passport,active,,,,,,1h,0,,
`;
const OF_JSON = JSON.stringify({ metadata: { folders: [{ id: "f1", name: "Work" }], tags: [{ id: "g1", name: "Phone" }], projects: [{ id: "p1", name: "Acme rollout", folder: "f1" }] },
  tasks: [{ id: "t1", name: "Kickoff call", project: "p1", tags: ["g1"], flagged: true, dueDate: "2026-11-21" }, { id: "t2", name: "Loose idea" }] });
const OPL_CSV = `WBS,Title,Start,End,Duration,Effort,Completed,Assigned,Notes
1,Design,2026-11-02,2026-11-06,5d,5d,100%,Ana,
1.1,Wireframes,2026-11-02,2026-11-03,2d,2d,100%,Ana,
2,Build,2026-11-09,2026-11-20,2w,,0%,,
2.1,Frontend,2026-11-09,2026-11-13,1w,30h,0%,Cy,
`;

/* Fake connector, injected before the page's scripts. Implements describeTool/callTool for the Jira tools. */
function fakeConnector() {
  const S_ = (props, req) => ({ type: "object", properties: props, required: req });
  const str = { type: "string" };
  const schemas = {
    getAccessibleAtlassianResources: S_({}, []),
    getVisibleJiraProjects: S_({ cloudId: str, searchString: str, maxResults: { type: "number" } }, ["cloudId"]),
    searchJiraIssuesUsingJql: S_({ cloudId: str, jql: str, fields: { type: "array", items: str }, maxResults: { type: "number" }, nextPageToken: str }, ["cloudId", "jql"]),
    getJiraIssue: S_({ cloudId: str, issueIdOrKey: str }, ["cloudId", "issueIdOrKey"]),
    createJiraIssue: S_({ cloudId: str, projectKey: str, issueTypeName: str, summary: str, description: str, assignee_account_id: str, additional_fields: { type: "object" } }, ["cloudId", "projectKey", "issueTypeName", "summary"]),
    editJiraIssue: S_({ cloudId: str, issueIdOrKey: str, fields: { type: "object" } }, ["cloudId", "issueIdOrKey", "fields"]),
    getTransitionsForJiraIssue: S_({ cloudId: str, issueIdOrKey: str }, ["cloudId", "issueIdOrKey"]),
    transitionJiraIssue: S_({ cloudId: str, issueIdOrKey: str, transition: { type: "object", properties: { id: str } } }, ["cloudId", "issueIdOrKey", "transition"]),
    addCommentToJiraIssue: S_({ cloudId: str, issueIdOrKey: str, commentBody: str }, ["cloudId", "issueIdOrKey", "commentBody"]),
  };
  const st = { indeterminate: { name: "In Progress", statusCategory: { key: "indeterminate" } }, new: { name: "To Do", statusCategory: { key: "new" } }, done: { name: "Done", statusCategory: { key: "done" } } };
  const J = window.__jira = { calls: [], consented: false, comments: [], edits: [], created: [], next: 4,
    issues: [
      { key: "ABC-1", summary: "Fix login", cat: "indeterminate", due: "2026-11-20", prio: "High", updated: "u1", project: { key: "ABC", name: "Alpha" }, description: "Plain text" },
      { key: "ABC-2", summary: "Write docs", cat: "new", due: null, prio: "Lowest", updated: "u2", project: { key: "ABC", name: "Alpha" },
        description: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: "Cover the API" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "auth" }] }] }] }] } },
      { key: "ABC-3", summary: "Review PR", cat: "new", due: null, prio: "Medium", updated: "u3", project: { key: "ABC", name: "Alpha" }, description: null },
      { key: "XYZ-1", summary: "Other project", cat: "new", due: null, prio: "Medium", updated: "x1", project: { key: "XYZ", name: "Xylo" }, description: null },
    ] };
  const raw = i => ({ id: "1" + i.key.split("-")[1], key: i.key, self: `https://acme.atlassian.net/rest/api/3/issue/${i.key}`, fields: { summary: i.summary, status: st[i.cat], duedate: i.due, priority: { name: i.prio }, updated: i.updated, project: i.project, description: i.description, issuetype: { name: i.type || "Task" } } });
  const need = (input, keys) => { for (const k of keys) if (input == null || input[k] == null || input[k] === "") throw { code: "tool_error", message: `missing ${k}` }; };
  const find = k => { const i = J.issues.find(x => x.key === k); if (!i) throw { code: "tool_error", message: "Issue does not exist" }; return i; };
  const mcp = {
    async listTools() { return { servers: [{ server: "Atlassian", authStatus: "connected", tools: Object.keys(schemas).map(name => ({ name, description: "" })) }] }; },
    async describeTool(server, tool) {
      if (server !== "Atlassian") throw { code: "server_not_connected", server };
      if (!J.consented) throw { code: "not_in_manifest", server };
      if (!schemas[tool]) throw { code: "bad_request" };
      return { name: tool, description: "", inputSchema: schemas[tool] };
    },
    async callTool(server, tool, input) {
      J.calls.push({ tool, input: JSON.parse(JSON.stringify(input || {})) });
      if (server !== "Atlassian") throw { code: "server_not_connected", server };
      J.consented = true;
      await new Promise(r => setTimeout(r, 15));
      const wrap = payload => ({ content: [{ type: "text", text: JSON.stringify(payload) }], payload });
      switch (tool) {
        case "getAccessibleAtlassianResources": return wrap([{ id: "cloud-1", name: "acme", url: "https://acme.atlassian.net", scopes: ["read:jira-work"] }]);
        case "getVisibleJiraProjects": need(input, ["cloudId"]); return wrap({ values: [{ key: "ABC", name: "Alpha", issueTypes: [{ name: "Task" }, { name: "Bug" }, { name: "Subtask", subtask: true }] }, { key: "XYZ", name: "Xylo", issueTypes: [] }] });
        case "searchJiraIssuesUsingJql": need(input, ["cloudId", "jql"]); if (!/project in \(ABC\)/.test(input.jql)) throw { code: "tool_error", message: "unexpected jql " + input.jql }; return wrap({ issues: J.issues.map(raw), isLast: true });
        case "getJiraIssue": need(input, ["cloudId", "issueIdOrKey"]); return wrap(raw(find(input.issueIdOrKey)));
        case "createJiraIssue": {
          need(input, ["cloudId", "projectKey", "issueTypeName", "summary"]);
          const key = `${input.projectKey}-${J.next++}`; const i = { key, summary: input.summary, cat: "new", due: null, prio: "Medium", updated: "c" + key, project: { key: "ABC", name: "Alpha" }, description: input.description || null, type: input.issueTypeName };
          J.issues.push(i); J.created.push(input); return wrap({ id: "2" + key, key, self: `https://acme.atlassian.net/rest/api/3/issue/${key}` });
        }
        case "editJiraIssue": need(input, ["cloudId", "issueIdOrKey", "fields"]); { const i = find(input.issueIdOrKey); if (input.fields.summary) i.summary = input.fields.summary; i.updated += "e"; J.edits.push(input); } return wrap({ ok: true });
        case "getTransitionsForJiraIssue": need(input, ["cloudId", "issueIdOrKey"]); find(input.issueIdOrKey);
          return wrap({ transitions: [{ id: "21", name: "Start progress", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } }, { id: "31", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } }] });
        case "transitionJiraIssue": need(input, ["cloudId", "issueIdOrKey", "transition"]); if (input.transition.id !== "31") throw { code: "tool_error", message: "bad transition" }; { const i = find(input.issueIdOrKey); i.cat = "done"; i.updated += "t"; } return wrap(null);
        case "addCommentToJiraIssue": need(input, ["cloudId", "issueIdOrKey", "commentBody"]); J.comments.push(input); return wrap({ id: "c1" });
        default: throw { code: "not_in_manifest" };
      }
    },
  };
  window.claude = { use: name => Promise.resolve(name === "mcp" ? mcp : null) };
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/ERR_|Failed to load|net::/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(fakeConnector);
  await p.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const settle = (ms = 250) => p.waitForTimeout(ms);
  const tasksBy = () => ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).map(t => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.due, notes: t.notes, ext: t.ext || null, project: t.projectId && S.projects[t.projectId] && S.projects[t.projectId].name, steps: (t.steps || []).length, rel: (t.relations || []).length, starred: t.starred, contexts: t.contexts, estimate: t.estimate })));
  const jiraTask = async key => (await tasksBy()).find(t => t.ext && t.ext.key === key);
  const log = (...a) => console.log("  ✓", ...a);

  /* ---- connect flow ---- */
  await ev(() => { location.hash = "jira"; }); await settle();
  assert.ok(await p.$('#side [data-route="jira"]'), "sidebar has the Jira route");
  await p.click('#viewBody [data-act="jira-connect"]');
  await p.waitForSelector('[data-act="jira-site"]');
  await p.click('[data-act="jira-site"]');
  await p.waitForSelector('form[data-form="jira-projects"]');
  await p.check('form[data-form="jira-projects"] input[value="ABC"]');
  await p.click('form[data-form="jira-projects"] button[type="submit"]'); await settle();
  let cfg = await ev(() => S.settings.jira);
  assert.strictEqual(cfg.cloudId, "cloud-1"); assert.strictEqual(cfg.siteUrl, "https://acme.atlassian.net"); assert.deepStrictEqual(cfg.projects.map(x => x.key), ["ABC"]);
  assert.deepStrictEqual(cfg.projects[0].issueTypes, ["Task", "Bug"]);
  const calls0 = await ev(() => window.__jira.calls.map(c => c.tool));
  assert.deepStrictEqual(calls0, ["getAccessibleAtlassianResources", "getVisibleJiraProjects"], "nothing is called before the click, then only the needed reads");
  log("connect: site + projects chosen");

  /* ---- sync: create ---- */
  await p.click('#viewBody [data-act="jira-sync"]');
  await p.waitForFunction(() => S.ui.jira && S.ui.jira.result && !S.ui.jira.busy);
  let t1 = await jiraTask("ABC-1"), t2 = await jiraTask("ABC-2"), t3 = await jiraTask("ABC-3");
  assert.ok(t1 && t2 && t3, "three ABC issues became tasks"); assert.ok(!(await jiraTask("XYZ-1")), "unselected project skipped");
  assert.strictEqual(t1.project, "Alpha"); assert.strictEqual(t1.priority, 3); assert.strictEqual(t1.due, "2026-11-20"); assert.strictEqual(t1.status, "next"); assert.strictEqual(t1.ext.url, "https://acme.atlassian.net/browse/ABC-1");
  assert.strictEqual(t2.notes, "Cover the API\n\n- auth"); assert.strictEqual(t2.priority, 0);
  const sc = await ev(() => window.__jira.calls.find(c => c.tool === "searchJiraIssuesUsingJql").input);
  assert.ok(/^project in \(ABC\) AND \(assignee = currentUser\(\) AND statusCategory != Done\) ORDER BY updated DESC$/.test(sc.jql), sc.jql); assert.ok(Array.isArray(sc.fields));
  let res = await ev(() => S.ui.jira.result); assert.strictEqual(res.created, 3);
  log("sync created", res.created, "tasks");

  /* ---- sync: update / complete / conflict ---- */
  await ev(() => { const J = window.__jira; const i1 = J.issues[0]; i1.summary = "Fix login page"; i1.updated = "u1b"; const i2 = J.issues[1]; i2.cat = "done"; i2.updated = "u2b"; const i3 = J.issues[2]; i3.summary = "Review PR #42"; i3.updated = "u3b"; });
  await ev(id => { updateTask(id, { title: "Review PR (my edit)" }); S.tasks[id].ext.syncedAt -= 10000; }, t3.id);
  await p.click('#viewBody [data-act="jira-sync"]');
  await p.waitForFunction(() => S.ui.jira.result && S.ui.jira.result.conflicts && S.ui.jira.result.conflicts.length === 1 && !S.ui.jira.busy);
  res = await ev(() => S.ui.jira.result);
  assert.strictEqual(res.created, 0); assert.strictEqual(res.updated, 1); assert.strictEqual(res.completed, 1);
  t1 = await jiraTask("ABC-1"); t2 = await jiraTask("ABC-2"); t3 = await jiraTask("ABC-3");
  assert.strictEqual(t1.title, "Fix login page"); assert.strictEqual(t2.status, "done"); assert.strictEqual(t3.title, "Review PR (my edit)");
  await settle();
  await p.click('[data-act="jira-use-remote"]'); await settle();
  assert.strictEqual((await jiraTask("ABC-3")).title, "Review PR #42");
  log("sync updated 1, completed 1, conflict kept Trellis then used Jira's on request");

  /* ---- create issue from an unlinked task ---- */
  const nid = await ev(() => quickAdd("Draft release notes", { status: "next" }, { silent: true }).id);
  await ev(id => openDrawer(id), nid); await settle();
  await p.click('#drawer [data-act="jira-new"]');
  await p.waitForSelector('form[data-form="jira-create"]');
  await p.selectOption('form[data-form="jira-create"] select[name="type"]', "Bug");
  await p.click('form[data-form="jira-create"] button[type="submit"]');
  await p.waitForFunction(id => S.tasks[id].ext && S.tasks[id].ext.key, nid);
  const created = await ev(() => window.__jira.created[0]);
  assert.deepStrictEqual([created.projectKey, created.issueTypeName, created.summary, created.cloudId], ["ABC", "Bug", "Draft release notes", "cloud-1"]);
  assert.strictEqual(await ev(id => S.tasks[id].ext.key, nid), "ABC-4");
  await p.waitForSelector('#drawer .int-key');
  log("created ABC-4 from a task");

  /* ---- complete → "Also close in Jira" ---- */
  await ev(() => closeDrawer());
  await ev(id => completeTask(id), t1.id);
  const btn = p.locator("#toasts button", { hasText: "Also close in Jira" });
  await btn.waitFor();
  assert.strictEqual(await ev(() => window.__jira.calls.filter(c => c.tool === "transitionJiraIssue").length), 0, "not automatic");
  await btn.click();
  await p.waitForFunction(id => S.tasks[id].ext.statusCategory === "done", t1.id);
  const tr = await ev(() => window.__jira.calls.find(c => c.tool === "transitionJiraIssue").input);
  assert.deepStrictEqual(tr, { cloudId: "cloud-1", issueIdOrKey: "ABC-1", transition: { id: "31" } });
  assert.strictEqual(await ev(() => window.__jira.issues[0].cat), "done");
  log("closed ABC-1 with the done transition");

  /* ---- comment + push from the drawer ---- */
  await ev(id => { const t = S.tasks[id]; t.comments = [{ id: "c0", text: "older", at: 1 }, { id: "c1", text: "Looks good to merge", at: 2 }]; saveTask(t); openDrawer(id); }, t3.id); await settle();
  await p.click('#drawer [data-act="jira-comment"]');
  await p.waitForFunction(() => window.__jira.comments.length === 1);
  assert.strictEqual(await ev(() => window.__jira.comments[0].commentBody), "Looks good to merge");
  await p.waitForSelector("#drawer .int-msg.ok");
  await p.click('#drawer [data-act="jira-push"]');
  await p.waitForFunction(() => window.__jira.edits.length === 1);
  assert.strictEqual(await ev(() => window.__jira.edits[0].fields.summary), "Review PR #42");
  await p.click('#drawer [data-act="jira-refresh"]'); await settle(300);
  await ev(() => closeDrawer());
  log("comment, update and refresh from the drawer");

  /* ---- imports ---- */
  const openImports = async () => { await ev(() => { location.hash = "jira"; }); await settle(); await p.click('#viewHead [data-act="integrations"]'); await p.waitForSelector('#modalWrap [data-kind="openproject"]'); };
  const importFile = async (kind, name, buffer, mimeType = "text/csv") => {
    await openImports();
    await p.setInputFiles(`#modalWrap input[data-kind="${kind}"]`, { name, mimeType, buffer });
    await p.waitForSelector('#modalWrap [data-act="int-apply"]');
    return p.textContent("#modalWrap .modal");
  };
  const apply = async () => { await p.click('#modalWrap [data-act="int-apply"]'); await p.waitForSelector('#modalWrap [data-act="int-undo"]'); };
  const undo = async () => { await p.click('#modalWrap [data-act="int-undo"]'); await settle(); };
  const count = () => ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).length);
  const projCount = () => ev(() => Object.values(S.projects).filter(x => !x.deletedAt).length);

  let base = await count(), baseP = await projCount();
  let txt = await importFile("openproject", "work_packages.csv", Buffer.from(OP_CSV));
  assert.ok(/4 new tasks/.test(txt) && /2 projects/.test(txt) && /2 subtask links/.test(txt), txt);
  await apply();
  let all = await tasksBy();
  const op = all.filter(t => t.ext && t.ext.system === "openproject");
  assert.strictEqual(op.length, 4); assert.strictEqual(op.find(t => t.title === "Write copy").status, "done"); assert.strictEqual(op.find(t => t.title === "Launch website").rel, 2);
  assert.strictEqual(op.find(t => t.title === "Fix footer").estimate, 90);
  await p.click('#modalWrap [data-act="close-modal"]');
  txt = await importFile("openproject", "work_packages.csv", Buffer.from(OP_CSV.replace("Launch website", "Launch the website")));
  assert.ok(/4 updates/.test(txt) && !/new tasks/.test(txt), txt);
  await apply();
  assert.strictEqual(await count(), base + 4, "re-import never duplicates"); assert.strictEqual(await projCount(), baseP + 2);
  assert.ok((await tasksBy()).some(t => t.title === "Launch the website"));
  await undo();
  assert.ok((await tasksBy()).some(t => t.title === "Launch website"), "undo restores updated tasks");
  assert.strictEqual(await count(), base + 4);
  await ev(() => { const ids = Object.values(S.tasks).filter(t => t.ext && t.ext.system === "openproject").map(t => t.id); ids.forEach(purgeTask); Object.values(S.projects).filter(p => p.name === "Web" || p.name === "Ops").forEach(p => { delete S.projects[p.id]; persistProject(p, true); }); });
  log("OpenProject preview, apply, re-import (updates only), undo");

  base = await count(); baseP = await projCount();
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(OF_CSV, "utf16le")]);
  txt = await importFile("omnifocus", "OmniFocus.csv", utf16);
  assert.ok(/3 new tasks/.test(txt) && /1 projects/.test(txt) && /2 checklist steps/.test(txt), txt);
  await apply();
  all = await tasksBy();
  const paint = all.find(t => t.title === "Buy paint");
  assert.ok(paint.starred && paint.priority === 3 && paint.project === "Home Renovation"); assert.deepStrictEqual(paint.contexts, ["errands", "weekend"]);
  assert.strictEqual(all.find(t => t.title === "Prep walls").steps, 2); assert.strictEqual(all.find(t => t.title === "Renew passport").status, "inbox");
  await undo();
  assert.strictEqual(await count(), base); assert.strictEqual(await projCount(), baseP);
  log("OmniFocus UTF-16 CSV preview, apply, undo");

  txt = await importFile("omnifocus", "OmniFocus.json", Buffer.from(OF_JSON), "application/json");
  assert.ok(/2 new tasks/.test(txt) && /1 areas/.test(txt), txt);
  await apply();
  assert.ok(await ev(() => (S.settings.areas || []).some(a => a.name === "Work")));
  const kick = (await tasksBy()).find(t => t.title === "Kickoff call"); assert.deepStrictEqual(kick.contexts, ["phone"]); assert.strictEqual(kick.project, "Acme rollout");
  await undo();
  assert.strictEqual(await count(), base); assert.ok(!(await ev(() => (S.settings.areas || []).some(a => a.name === "Work"))));
  log("OmniFocus JSON preview, apply, undo");

  txt = await importFile("omniplan", "Website_launch.csv", Buffer.from(OPL_CSV));
  assert.ok(/4 new tasks/.test(txt) && /2 subtask links/.test(txt), txt);
  await apply();
  all = await tasksBy();
  assert.strictEqual(all.find(t => t.title === "Design").status, "done"); assert.strictEqual(all.find(t => t.title === "Frontend").estimate, 1800); assert.strictEqual(all.find(t => t.title === "Build").rel, 1);
  assert.strictEqual(all.find(t => t.title === "Build").project, "Website launch");
  await undo();
  assert.strictEqual(await count(), base); assert.strictEqual(await projCount(), baseP);
  log("OmniPlan preview, apply, undo");

  /* ---- OpenProject export ---- */
  await openImports();
  await p.click('#modalWrap [data-act="op-export"][data-v="all"]'); await settle();
  await p.click('#modalWrap [data-act="close-modal"]');

  /* ---- error branches ---- */
  const msg = await ev(() => [["needs_reauth"], ["server_not_connected"], ["not_in_manifest"], ["approval_required"], ["blocked_by_policy"], ["selection_required"], ["tool_error"], ["server_unavailable"], ["schema_mismatch"]].map(([c]) => Integrations.errMsg({ code: c, message: "x" })));
  assert.strictEqual(new Set(msg).size, msg.length, "each error code has its own copy");
  assert.ok(/tools changed; this action isn't available/.test(msg[8]));
  log("error copy per code");

  /* ---- 400px + dark ---- */
  await p.setViewportSize({ width: 400, height: 860 }); await p.emulateMedia({ colorScheme: "dark" });
  await ev(() => { location.hash = "jira"; }); await settle(400);
  let sw = await ev(() => document.documentElement.scrollWidth);
  assert.ok(sw <= 400, "no horizontal scroll on the Jira page at 400px: " + sw);
  await p.screenshot({ path: path.resolve(__dirname, "integrations-jira-400-dark.png"), fullPage: false });
  await p.click('#viewHead [data-act="integrations"]'); await settle();
  const mw = await ev(() => { const m = document.querySelector("#modalWrap .modal"); return [m.scrollWidth, m.clientWidth]; });
  assert.ok(mw[0] <= mw[1] + 1, "modal content fits at 400px " + mw);
  await p.screenshot({ path: path.resolve(__dirname, "integrations-modal-400-dark.png") });
  await p.click('#modalWrap [data-act="close-modal"]');
  await ev(id => openDrawer(id), t3.id); await settle();
  await p.locator("#drawer .int-sec").first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.resolve(__dirname, "integrations-drawer-400-dark.png") });
  sw = await ev(() => document.documentElement.scrollWidth); assert.ok(sw <= 400, "drawer fits: " + sw);
  log("400px dark layout");

  assert.deepStrictEqual(errs, [], "page errors: " + errs.join("\n"));
  console.log("integrations.smoke.js: all checks passed");
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
