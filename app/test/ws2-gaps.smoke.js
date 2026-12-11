/* Workstream 2 of the December 2026 gap re-audit (docs/GAP-REAUDIT-2026-12.md) in the page. Test ids WS2-Sxx.
 *   WS2-S01 G5: uuid:<Taskwarrior uuid prefix> in the app's filter loads js/taskwarrior/tw-format.js and then matches the task;
 *           an ambiguous prefix is a filter error naming the count.
 *   WS2-S02 G6: Settings → Integrations → Task sources: an issue source's "Title, project and labels" fields, the preview
 *           (unknown placeholders and unreadable label map lines flagged), saving, and a sync (fake Gitea through GXUI.fetch)
 *           that makes the task with the templated title, the project from its template, mapped tags, priority and property.
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/ws2-gaps.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js");
const { until, value, lazyIdle } = require("./wait-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await fn({ p, ok, ev: (f, a) => p.evaluate(f, a) });
    if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("WS2-S01", async ({ p, ok, ev }) => {
    const ids = await ev(() => {
      const a = createTask({ title: "Water the plants", status: "next" }); const b = createTask({ title: "Imported chore", status: "next" });
      b.ext = { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000001" }; saveTask(b);
      const c = createTask({ title: "Imported twin", status: "next" }); c.ext = { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000002" }; saveTask(c);
      return { a: a.id, b: b.id };
    });
    ok(await ev(() => typeof TWA.uuidAtom !== "function"), "the Taskwarrior formats are not loaded at start-up");
    const match = q => ev(q => { const c = Filter.compile(q, { now: new Date(), tasks: S.tasks }); return { ids: Object.values(S.tasks).filter(t => !t.deletedAt && c.test(t)).map(t => t.title).sort(), errors: c.errors || [] }; }, q);
    await match("uuid:abcdef01-0000-4000-8000-000000000001"); // the first uuid: term asks for tw-format.js
    ok(await until(p, () => typeof TWA.uuidAtom === "function"), "a uuid: term loads js/taskwarrior/tw-format.js");
    const prefix = await ev(id => TWA.uuidFor(id).slice(0, 8), ids.a);
    ok(JSON.stringify((await match("uuid:" + prefix)).ids) === JSON.stringify(["Water the plants"]), "a prefix of the export uuid matches the task");
    ok(JSON.stringify((await match("uuid:abcdef01-0000-4000-8000-000000000001")).ids) === JSON.stringify(["Imported chore"]), "an imported task's own uuid matches");
    const amb = await match("uuid:abcdef01");
    ok(amb.ids.length === 0 && /matches 2 tasks/.test(amb.errors.join(" ")), "an ambiguous prefix: an error naming the count");
  });

  await T("WS2-S02", async ({ p, ok, ev }) => {
    await ev(() => {
      createProject({ name: "Code o/r", fields: [{ id: "fArea", name: "Area", type: "select", options: [{ id: "oUi", name: "UI" }, { id: "oApi", name: "API" }] }] });
      GXUI.srcSave([{ id: "gt1", type: "gitea", token: "gt-tok", baseUrl: "https://gitea.test", projectName: "", writeBack: false }]);
      GXUI.fetch = async (url, o) => {
        if (!String(url).startsWith("https://gitea.test/api/v1/repos/issues/search") || (o.headers || {}).Authorization !== "token gt-tok") return new Response("{}", { status: 404 });
        return new Response(JSON.stringify([{ number: 5, title: "Gitea bug", body: "b", state: "open", html_url: "https://gitea.test/o/r/issues/5", updated_at: "2026-12-10T06:00:00Z", repository: { full_name: "o/r" }, labels: [{ name: "bug" }, { name: "P1" }, { name: "area-ui" }, { name: "keep" }] }]), { status: 200, headers: { "Content-Type": "application/json" } });
      };
      go("settings/integrations");
    });
    await lazyIdle(p);
    ok(await until(p, () => !!document.querySelector('.gx-src[data-gx-src="gt1"] details.bwt')), "the issue source's row has the template fields");
    await p.locator('.gx-src[data-gx-src="gt1"] details.bwt summary').click();
    const f = p.locator('.gx-src[data-gx-src="gt1"] form.bwt-form');
    ok(/\{title\}/.test(await f.locator('input[name="titleTpl"]').getAttribute("placeholder")), "the title field shows the default template");
    await f.locator('input[name="titleTpl"]').fill("[{repo}] {title} #{number} {oops}");
    const prev = await value(p, () => { const t = document.querySelector('.gx-src[data-gx-src="gt1"] .bwt-prev').textContent; return /oops/.test(t) && t; });
    ok(/\[acme\/web\] Fix the login page #42/.test(prev) && /Unknown placeholders, shown as typed: \{oops\}/.test(prev), "the preview fills the sample and flags the unknown placeholder");
    await f.locator('input[name="titleTpl"]').fill("[{repo}] {title} #{number}");
    await f.locator('input[name="projectTpl"]').fill("Code {repo}");
    await f.locator('textarea[name="labelMap"]').fill("bug = tag:defect\nP1 = priority:H\narea-ui = prop:Area=UI\nnot a rule");
    ok(/Lines that don't read: not a rule/.test(await value(p, () => { const t = document.querySelector('.gx-src[data-gx-src="gt1"] .bwt-prev').textContent; return /read/.test(t) && t; })), "an unreadable label map line is flagged");
    await f.locator('button[type="submit"]').click();
    ok(await until(p, () => /Lines that don't read/.test(document.querySelector("#viewBody").innerText)) && await ev(() => !GXUI.srcList()[0].titleTpl), "saving with an unreadable line is refused");
    await ev(() => { const g = document.querySelector('.gx-src[data-gx-src="gt1"] form.bwt-form'); if (g) { g.closest("details").open = true; } });
    const f2 = p.locator('.gx-src[data-gx-src="gt1"] form.bwt-form');
    await f2.locator('input[name="titleTpl"]').fill("[{repo}] {title} #{number}");
    await f2.locator('input[name="projectTpl"]').fill("Code {repo}");
    await f2.locator('textarea[name="labelMap"]').fill("bug = tag:defect\nP1 = priority:H\narea-ui = prop:Area=UI");
    await f2.locator('button[type="submit"]').click();
    const saved = await value(p, () => { const s = GXUI.srcList()[0]; return s.titleTpl && s; });
    ok(saved.titleTpl === "[{repo}] {title} #{number}" && saved.projectTpl === "Code {repo}" && saved.labelMap.length === 3, "templates and label map saved on the source");
    await ev(() => GXUI.syncSources(null, true));
    const t = await value(p, () => Object.values(S.tasks).find(x => x.ext && x.ext.system === "gitea" && !x.deletedAt));
    ok(t && t.title === "[o/r] Gitea bug #5", "the synced task has the templated title");
    ok(await ev(id => S.projects[S.tasks[id].projectId].name, t.id) === "Code o/r", "it went into the project its template names");
    ok(JSON.stringify(t.tags) === JSON.stringify(["defect", "keep"]) && t.priority === 3, "labels mapped to a tag and a priority; others stay");
    ok(await ev(id => (S.tasks[id].cf || {}).fArea, t.id) === "oUi", "a label mapped to the project's property");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\n${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
