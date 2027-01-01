/* Round-2 Plane gaps (docs/benchmarks/FULL-PLANE.md rows 78, 28, 116, 117, 144, 143, 93, 94, 142, 51), ids R2P-xx. Real mouse
   and keyboard; R2P-01 posts a form answer to the real sync server. Server pieces: server/test/prsync.test.js (PRS-xx).
   Run: node test/r2-plane.smoke.js */
"use strict";
const { harness, TOKEN } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("r2-plane.smoke.js");
const { T } = H;
const SEED = () => {
  const p = createProject({ name: "Mobile app" }); p.identifier = "APP"; p.states = Plane.defaultStates(newId); saveProject(p);
  const f = AFDB.addField(S.projects[p.id], "OS version", "text"); const pp = S.projects[p.id]; pp.itemTypes = [{ id: "bugT", name: "Bug", icon: "🐞", fields: null }]; saveProject(pp);
  S.settings.cycles = (S.settings.cycles || []).concat([{ id: "c1", name: "Iteration 1", start: "2026-11-09", end: "2026-11-22", projectId: p.id }]); saveSettings();
  const t = createTask({ title: "Crash on rotate", status: "next", projectId: p.id, cycleId: "c1" }); updateTask(t.id, { typeId: "bugT", subscribed: true });
  return { pid: p.id, fid: f.id, tid: t.id };
};

H.run(async () => {
  /* R2P-01 (78): an answer to a project's published form joins that project's intake, with the submitter's e-mail. */
  await T("R2P-01", async ({ p, ev, ok, wait, h }) => {
    const s = await ev(SEED); await ev(pid => go("project-" + pid), s.pid); await wait(400);
    await ev(() => syncNow("selfhosted-web")); for (let i = 0; i < 300 && await ev(() => !!_syncInFlight); i++) await wait(20); // the project is on the server
    await p.click('#viewBody [data-act="dxp-share-view"], #view [data-act="dxp-share-view"]'); await wait(300);
    await p.click('#modalWrap [data-act="dxp-open"][data-v^="form:"]'); await wait(400);
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(900);
    const url = await ev(() => document.querySelector("#modalWrap .dxp-url").value);
    const f = await p.context().newPage(); await f.goto(url);
    await f.click("#f0"); await f.keyboard.type("App crashes on rotate", { delay: 10 });
    const em = await f.$('input[type="email"]'); if (em) { await em.click(); await f.keyboard.type("reporter@example.org", { delay: 5 }); }
    await f.click('button[type="submit"]'); await f.waitForLoadState(); await f.waitForTimeout(300);
    ok(/Thank|sent/i.test(await f.textContent("body")), "the answer is accepted"); await f.close();
    const d = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).json();
    const t = Object.values(d.tasks || {}).find(x => x.title === "App crashes on rotate");
    ok(t && t.projectId === s.pid && t.status === "inbox" && t.formSource && t.formSource.email === "reporter@example.org", "an intake item of the project, with the submitter's e-mail: " + JSON.stringify(t && { p: t.projectId, s: t.status, fs: t.formSource }));
  }, { server: true, clock: false, serverEnv: { TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" } });

  /* R2P-02 (28): a property marked Required for a type blocks Save in the form view and flags items missing it. */
  await T("R2P-02", async ({ p, ev, ok }) => {
    const s = await ev(SEED); await ev(pid => go("project-" + pid), s.pid); await settle(p);
    await p.click('#view [data-act="pl-ps"]'); await settle(p);
    await p.check(`#modalWrap input[data-act-change="plt-req"][data-v="bugT"][data-f="${s.fid}"]`); await settle(p);
    ok(await ev(([pid, f]) => S.projects[pid].itemTypes[0].required.includes(f), [s.pid, s.fid]), "Required is saved on the type");
    await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);
    await ev(id => openDrawer(id), s.tid); await settle(p);
    ok(/Missing required: OS version/.test(await ev(() => document.querySelector("#drawer").innerText)), "an item missing it is flagged in its panel");
    await ev(() => closeDrawer());
    await ev(([pid, f]) => { const pj = S.projects[pid]; const v = ProjectUI.makeView("Form", "form"); v.form = { fields: ["cf:" + f] }; pj.views.push(v); pj.viewId = v.id; saveProject(pj); go("project-" + pid); }, [s.pid, s.fid]); await settle(p);
    const n0 = await ev(() => Object.keys(S.tasks).length);
    await p.fill('#viewBody form[data-form="afd-form-submit"] [name="__title"]', "No OS"); await p.click('#viewBody form[data-form="afd-form-submit"] button[type=submit], #viewBody form[data-form="afd-form-submit"] button.primary'); await settle(p);
    ok(await ev(n => Object.keys(S.tasks).length === n, n0) && await ev(() => !!document.querySelector("#viewBody .afd-req-err")), "Save is blocked and the field shows in error");
    await p.fill(`#viewBody form[data-form="afd-form-submit"] [name="cf:${s.fid}"]`, "Android 15"); await p.click('#viewBody form[data-form="afd-form-submit"] button[type=submit], #viewBody form[data-form="afd-form-submit"] button.primary'); await settle(p);
    ok(await ev(n => Object.keys(S.tasks).length === n + 1, n0), "with the value it saves");
  });

  /* R2P-03 (116, 117): pull requests page past 100 and are checked again automatically; settings show the last run. */
  await T("R2P-03", async ({ p, ev, ok }) => {
    const s = await ev(SEED);
    await ev(() => Lazy.load("planeimport")); // PLI (js/plane/importers.js) loads on first use since the start-up split (js/plane/pr-links.js)
    await ev(([pid, tid]) => {
      const pj = S.projects[pid]; pj.prLink = { provider: "github", repo: "o/r", base: "", map: {} }; saveProject(pj); localStorage.setItem("trellis-plx-pr-token:" + pid, "tok");
      const num = S.tasks[tid].num; window.__pages = [];
      PLI.fetchImpl = async u => { const page = +new URL(u).searchParams.get("page"); window.__pages.push(page); const n = page === 1 ? 100 : page === 2 ? 20 : 0; return { ok: true, status: 200, text: async () => JSON.stringify(Array.from({ length: n }, (x, i) => ({ id: page * 1000 + i, number: i, title: page === 2 && i === 0 ? `Fix APP-${num}` : "Other", body: "", head: { ref: "x" }, state: "open", merged_at: null, html_url: "https://github.com/o/r/pull/" + i })) )}; };
    }, [s.pid, s.tid]);
    await ev(() => PLI.autoRun()); await settle(p);
    const r = await ev(([pid, tid]) => ({ pages: window.__pages, prs: (S.tasks[tid].prs || []).length, last: PLI.getLast(pid) }), [s.pid, s.tid]);
    ok(r.pages.join() === "1,2,0" && r.prs === 1 && r.last && r.last.prs === 120, "the automatic run reads two pages (then the commits, a request with no page) and links the PR from page 2: " + JSON.stringify(r));
    await ev(pid => go("project-" + pid), s.pid); await settle(p); await p.click('#view [data-act="pl-ps"]'); await settle(p);
    ok(/Checked .*120 pull requests/.test(await ev(() => document.querySelector("#modalWrap .pli-last").innerText)), "project settings show the last check");
  });

  /* R2P-04 (144): Settings → Notifications switches per event: an event switched off in the app stays out of the inbox. */
  await T("R2P-04", async ({ p, ev, ok, go }) => {
    const s = await ev(SEED);
    await go("settings/reminders"); await settle(p);
    await p.uncheck('#viewBody input[data-act-change="plr-np"][data-k="prop"][data-c="app"]'); await settle(p);
    ok(await ev(() => S.settings.notifPrefs.prop.app === false), "the switch is saved");
    const before = await ev(() => PLW.inbox().length);
    await ev(id => Store.withOrigin("remote", () => { const t = S.tasks[id]; updateTask(id, { priority: 3 }); }), s.tid); await settle(p);
    const afterProp = await ev(() => PLW.inbox().length);
    await ev(id => Store.withOrigin("remote", () => { updateTask(id, { status: "waiting" }); }), s.tid); await settle(p);
    const afterState = await ev(() => PLW.inbox().length);
    ok(afterProp === before && afterState === before + 1, "a property change is left out, a state change is listed: " + [before, afterProp, afterState].join(","));
  });

  /* R2P-05 (143): status updates on a cycle and a project: post with a status, react and comment; the badge shows on the
     cycle card and in a Home widget. */
  await T("R2P-05", async ({ p, ev, ok, go }) => {
    const s = await ev(SEED);
    await go("cycle-c1"); await settle(p);
    await p.click("#viewBody .plr-ups summary"); await p.check('#viewBody form[data-form="plr-up"] input[value="risk"]');
    await p.fill('#viewBody form[data-form="plr-up"] textarea', "Login is late"); await p.click('#viewBody form[data-form="plr-up"] button'); await settle(p);
    ok(await ev(() => S.settings.cycles.find(c => c.id === "c1").updates[0].status === "risk"), "the update is saved on the cycle");
    await p.click('#viewBody [data-act="plr-rx"][data-e="👍"]'); await settle(p);
    await p.fill('#viewBody form[data-form="plr-cm"] input', "On it"); await p.press('#viewBody form[data-form="plr-cm"] input', "Enter"); await settle(p);
    const u = await ev(() => S.settings.cycles.find(c => c.id === "c1").updates[0]);
    ok(u.reactions["👍"].length === 1 && u.comments[0].text === "On it", "reactions and comments");
    await go("cycles"); await settle(p);
    ok(/At risk/.test(await ev(() => document.querySelector("#viewBody .pl-card").innerText)), "the cycle card shows the latest status");
    await ev(pid => go("project-" + pid), s.pid); await settle(p);
    await p.click('#view [data-act="pl-ps"]'); await settle(p); await p.click('#modalWrap [data-act="plr-up-open"]'); await settle(p); await p.fill('#modalWrap form[data-form="plr-up"] textarea', "All good"); await p.click('#modalWrap form[data-form="plr-up"] button'); await settle(p);
    ok(/On track/.test(await ev(() => document.querySelector("#modalWrap .plr-modal").innerText)), "the project's updates open from its header, in a dialog");
    await ev(() => closeModal());
    ok(await ev(pid => S.projects[pid].updates.length === 1, s.pid), "a project update");
    await go("home"); await settle(p); await p.click('#viewBody [data-act="plr-w-add"][data-v="updates"]'); await settle(p);
    ok(/Mobile app[\s\S]*On track|On track[\s\S]*Mobile app/.test(await ev(() => document.querySelector('[data-plh-w^="plr-updates"]').innerText)), "the Home widget lists the statuses");
  });

  /* R2P-06 (93, 94): Home quick links (add, edit, reorder, delete) and a dashboard bound to a project. */
  await T("R2P-06", async ({ p, ev, ok, go }) => {
    const s = await ev(SEED);
    await go("home"); await settle(p); await p.click('#viewBody [data-act="plr-w-add"][data-v="links"]'); await settle(p);
    const F = '#viewBody form[data-form="plr-l-add"]';
    await p.fill(F + ' [name="title"]', "Docs"); await p.fill(F + ' [name="url"]', "https://docs.example.org"); await p.press(F + ' [name="url"]', "Enter"); await settle(p);
    await p.fill(F + ' [name="title"]', "Repo"); await p.fill(F + ' [name="url"]', "github.com/o/r"); await p.press(F + ' [name="url"]', "Enter"); await settle(p);
    let ls = await ev(() => [...document.querySelectorAll("#viewBody .plr-link a")].map(a => a.textContent + "|" + a.getAttribute("href") + "|" + a.target));
    ok(ls.join() === "Docs|https://docs.example.org|_blank,Repo|https://github.com/o/r|_blank", "links open in a new tab: " + ls.join());
    await p.click('#viewBody .plr-link:nth-child(2) [data-act="plr-l-move"]'); await settle(p);
    ok(/^Repo/.test(await ev(() => document.querySelector("#viewBody .plr-link a").textContent)), "reorder");
    await p.click('#viewBody .plr-link:nth-child(1) [data-act="plr-l-del"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .plr-link").length === 1), "delete");
    await p.click('#viewBody [data-act="plr-w-add"][data-v="dash"]'); await settle(p);
    const D = '[data-plh-w^="plr-dash"]';
    await p.selectOption(D + ' select[data-k="src"]', "project:" + s.pid); await settle(p); await p.selectOption(D + ' select[data-k="chart"]', "number"); await settle(p);
    ok(/^1/.test(await ev(d => document.querySelector(d + " .plr-num").innerText.trim(), D)), "the dashboard counts the project's items");
    await p.selectOption(D + ' select[data-k="chart"]', "pie"); await settle(p);
    ok(await ev(d => !!document.querySelector(d + " svg.plr-pie"), D), "a pie by state");
  });

  /* R2P-07 (142): project pages: New page in this project, the project's page list, and Move to project. */
  await T("R2P-07", async ({ p, ev, ok }) => {
    const s = await ev(SEED); await ev(pid => go("project-" + pid), s.pid); await settle(p);
    await p.click('#view [data-act="pl-ps"]'); await settle(p);
    await p.click('#modalWrap [data-act="plr-pg-new"]'); await settle(p);
    const pg = await ev(() => location.hash.replace("#page-", ""));
    ok(await ev(([id, pid]) => AFP.get(id).projectId === pid, [pg, s.pid]), "a new page belongs to the project");
    await ev(pid => go("projpages-" + pid), s.pid); await settle(p);
    ok(await ev(() => document.querySelectorAll("#viewBody .row").length === 1), "the project's Pages list shows it");
    await ev(pid => go("project-" + pid), s.pid); await settle(p);
    ok(await ev(id => !!document.querySelector(`#view [data-plh-pages] [data-route="page-${id}"]`), pg), "and the project's Pages strip");
    await ev(id => go("page-" + id), pg); await settle(p);
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="plr-pg-move"]'); await settle(p);
    await p.click('#modalWrap [data-act="plr-pg-move-do"][data-v=""]'); await settle(p);
    ok(await ev(id => !AFP.get(id).projectId, pg), "Move to project → the workspace");
  });

  /* R2P-08 (51): a table view exports XLSX with its visible columns and rows. */
  await T("R2P-08", async ({ p, ev, ok }) => {
    const s = await ev(SEED); await ev(pid => { const pj = S.projects[pid]; let v = pj.views.find(x => x.kind === "table"); if (!v) { v = ProjectUI.makeView("Table", "table"); pj.views.push(v); } pj.viewId = v.id; saveProject(pj); go("project-" + pid); }, s.pid); await settle(p);
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.click('#viewBody [data-act="afd-xlsx"]')]);
    const buf = require("fs").readFileSync(await dl.path());
    ok(/\.xlsx$/.test(dl.suggestedFilename()) && buf.slice(0, 2).toString() === "PK" && buf.includes(Buffer.from("xl/worksheets/sheet1.xml")), "an XLSX workbook downloads: " + dl.suggestedFilename());
  });
});
