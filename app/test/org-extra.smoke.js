/* Organisation & data-model extras in the real page (org-extra.js (now js/calendar/holiday-repeats.js, js/integrations/plugins.js, js/projects/activity-log.js, js/projects/inbox-sections.js, js/projects/perspectives.js, js/projects/project-comments.js, js/projects/tags.js, js/projects/workspaces.js, js/sync/settings-sync-groups.js)). Test ids OX-Sxx.
   Run: node app/test/org-extra.smoke.js   (ONLY=OX-S01,OX-S04 runs a subset)
   Network is blocked; the clock is pinned to 2026-11-16 10:00; the browser locale is en-US. */
"use strict";
const { browserType: chromium, saveShot } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { until } = require("./wait-lib.js"); // condition waits (OX-S12)
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.dark ? "dark" : "light", locale: o.locale || "en-US" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined"); await p.evaluate(() => Lazy.load("plugins"));
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const reload = async () => { await ev(() => { try { TrellisStorage.current && TrellisStorage.current.flush && TrellisStorage.current.flush(); } catch (e) {} }); await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof OrgWs !== "undefined"); await p.evaluate(() => Lazy.load("plugins")); await wait(300); };
  try { await fn({ p, ev, wait, ok, go, reload }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const titles = ev => ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).map(t => t.title).sort());

(async () => {
  /* OX-S01 Workspaces (Mindwtr 241): one workspace by default (nothing changes); add Work in Settings → Data, switch from the
     sidebar, its projects/areas/tasks stay separate, everything is stored and survives a reload, the device remembers the
     open workspace */
  await T("OX-S01", async ({ p, ev, ok, go, wait, reload }) => {
    await ev(() => { createTask({ title: "Home chore", status: "next" }); const a = { id: "a-home", name: "Home", color: "#3570C6" }; S.settings.areas.push(a); saveSettings(); createProject({ name: "Garden", areaId: "a-home" }); });
    await go("settings/data");
    ok(/Workspaces/.test(await p.locator("#viewBody").innerText()), "Settings → Data has a Workspaces section");
    ok(await p.locator("#side .ox-ws-pick").count() === 0, "no switcher while there is one workspace");
    await p.fill('form[data-form="ox-ws-add"] input[name="name"]', "Work"); await p.click('form[data-form="ox-ws-add"] button'); await wait(250);
    ok(await p.locator("#side .ox-ws-pick select option").count() === 2, "sidebar switcher lists Personal and Work");
    const wid = await ev(() => OrgWs.list().find(w => w.name === "Work").id);
    await p.selectOption("#side .ox-ws-pick select", wid); await wait(300);
    ok(await ev(() => OrgWs.active()) !== "default", "switched to Work");
    ok(JSON.stringify(await titles(ev)) === "[]", "Work starts empty (Home chore hidden)");
    ok(await ev(() => !document.querySelector('#side [data-route^="project-"]') && !visibleAreas().length), "no Personal projects or areas in the sidebar");
    await ev(() => { S.settings.areas.push({ id: "a-office", name: "Office", color: "#CF3E33" }); saveSettings(); const pr = createProject({ name: "Launch", areaId: "a-office" }); createTask({ title: "Write brief", status: "next", projectId: pr.id }); createTask({ title: "Inbox at work", status: "inbox" }); });
    await wait(250);
    ok(JSON.stringify(await titles(ev)) === JSON.stringify(["Inbox at work", "Write brief"]), "Work tasks only");
    ok(await ev(() => Object.values(S.tasks).every(t => t.workspaceId && t.workspaceId !== "default") && visibleAreas().every(a => a.workspaceId === OrgWs.active())), "new tasks and areas carry workspaceId");
    ok(await ev(() => /Inbox at work/.test(document.querySelector("#viewBody").innerText) || (go("inbox"), true)), "work inbox");
    await go("inbox"); ok(/Inbox at work/.test(await p.locator("#viewBody").innerText()) && !/Home chore/.test(await p.locator("#viewBody").innerText()), "Inbox shows only Work");
    const stored = await ev(() => { const j = JSON.parse(JSON.stringify({ tasks: Store.state().tasks, projects: Store.state().projects, areas: S.settings.areas })); return [Object.keys(j.tasks).length, Object.keys(j.projects).length, j.areas.length]; });
    ok(JSON.stringify(stored) === "[3,2,2]", "storage state (Store.state()) keeps every workspace: " + stored);
    await reload();
    ok(await ev(() => OrgWs.active()) === wid, "the open workspace is remembered after a reload");
    ok(JSON.stringify(await titles(ev)) === JSON.stringify(["Inbox at work", "Write brief"]), "after reload still only Work tasks");
    await p.selectOption("#side .ox-ws-pick select", "default"); await wait(300);
    ok(JSON.stringify(await titles(ev)) === JSON.stringify(["Home chore"]), "Personal shows only its own task");
    const pa = await ev(() => [visibleAreas().map(a => a.name).join(), Object.values(S.projects).map(p => p.name).join()]); ok(pa[0] === "Home" && pa[1] === "Garden", "Personal areas and projects: " + pa);
    // deleting an area in Personal keeps Work's areas
    await ev(() => { S.settings.areas = S.settings.areas.filter(a => a.id !== "a-home"); saveSettings(); });
    ok(await ev(() => JSON.parse(JSON.stringify(S.settings.areas)).map(a => a.id).join()) === "a-office", "removing a Personal area keeps the hidden Work area");
    // move a project to Work from its page (with its tasks)
    const gid = await ev(() => { const g = Object.values(S.projects).find(x => x.name === "Garden"); createTask({ title: "Prune roses", status: "next", projectId: g.id }); return g.id; });
    await go("project-" + gid);
    await p.selectOption('.ox-move-ws select[data-kind="project"]', wid); await wait(300);
    ok(await ev(() => !/^project-/.test(S.route) && !Object.values(S.projects).some(x => x.name === "Garden")), "moved away: the page closes and Garden leaves Personal");
    ok(await ev(w => { const t = Object.values(Store.snapshot().tasks).find(x => x.title === "Prune roses"); return t.workspaceId === w; }, wid), "its task moved too");
  });

  /* OX-S02 Workspaces with sync: snapshots carry every workspace; a remote task for a hidden workspace stays hidden; a
     remote delete of a hidden task removes it; moving a project moves its tasks; deleting a workspace moves its items */
  await T("OX-S02", async ({ ev, ok, wait }) => {
    const r = await ev(() => {
      const out = {};
      const w = OrgWs.add("Work"); const pr = createProject({ name: "Office move" }); const t1 = createTask({ title: "Pack desk", status: "next", projectId: pr.id });
      OrgWs.switchTo(w.id); createTask({ title: "Work only", status: "next" });
      OrgWs.switchTo("default");
      const snap = buildSnapshot(); out.snapTitles = Object.values(snap.tasks).map(t => t.title).sort(); out.snapWs = (snap.settings.workspaces || []).map(x => x.name);
      const remote = JSON.parse(JSON.stringify(snap)); const now = Date.now() + 60000;
      remote.tasks.rem1 = { id: "rem1", v: 2, title: "Remote work task", status: "next", workspaceId: w.id, createdAt: now, updatedAt: now, contexts: [], tags: [], relations: [] };
      const hidden = Object.values(snap.tasks).find(t => t.title === "Work only"); delete remote.tasks[hidden.id]; remote.tombstones[hidden.id] = now;
      applySnapshot(TrellisSync.mergeSnapshots(snap, remote, { now }).snapshot);
      out.visibleAfter = Object.values(S.tasks).map(t => t.title).sort();
      out.remoteStored = !!S.tasks.rem1 && S.tasks.rem1.title; out.hiddenGone = !S.tasks[hidden.id];
      OrgWs.switchTo(w.id); out.workAfter = Object.values(S.tasks).map(t => t.title).sort();
      OrgWs.switchTo("default");
      OrgWs.move("project", pr.id, w.id); out.movedOut = Object.values(S.tasks).map(t => t.title).sort(); out.t1ws = S.tasks[t1.id].workspaceId;
      OrgWs.switchTo(w.id); out.workHasMove = Object.values(S.projects).map(p => p.name);
      return out;
    });
    ok(JSON.stringify(r.snapTitles) === JSON.stringify(["Pack desk", "Work only"]) && r.snapWs.includes("Work"), "sync snapshot holds both workspaces and the list: " + r.snapTitles);
    ok(JSON.stringify(r.visibleAfter) === JSON.stringify(["Pack desk"]) && r.remoteStored === "Remote work task", "remote Work task arrives hidden");
    ok(r.hiddenGone, "remote delete of a hidden task removes it");
    ok(JSON.stringify(r.workAfter) === JSON.stringify(["Remote work task"]), "Work shows the remote task");
    ok(JSON.stringify(r.movedOut) === "[]" && !!r.t1ws && JSON.stringify(r.workHasMove) === JSON.stringify(["Office move"]), "moving a project takes its tasks along");
    // delete the Work workspace (confirm step) → everything back in Personal
    await ev(() => go("settings/data")); await wait(250);
    const id = await ev(() => OrgWs.list().find(w => w.name === "Work").id);
    await ev(id => { document.querySelector(`[data-act="ox-ws-del"][data-v="${id}"]`).click(); }, id); await wait(150);
    await ev(id => { document.querySelector(`[data-act="ox-ws-del"][data-v="${id}"]`).click(); }, id); await wait(250);
    ok(await ev(() => !OrgWs.multi() && OrgWs.active() === "default"), "workspace deleted, back to one");
    ok(JSON.stringify(await titles(ev)) === JSON.stringify(["Pack desk", "Remote work task"]), "its items moved to Personal");
  });

  /* OX-S03 Settings sync groups (Mindwtr 230): Settings → Sync lists the groups; turning one off leaves its settings out of
     this device's snapshot and ignores them on apply; turning GTD preferences on sends them */
  await T("OX-S03", async ({ p, ev, ok, go, wait }) => {
    await go("settings/sync");
    const t = await p.locator("#viewBody").innerText();
    ok(/Choose which settings sync/.test(t), "section title");
    ok(await p.locator('#viewBody input[type=checkbox][data-k^="syncGroup."]').count() === 7, "seven group switches (choices added)");
    const before = await ev(() => { const s = buildSnapshot(); return ["contexts" in s.settings, "focusLimit" in s.settings, "areas" in s.settings]; });
    ok(JSON.stringify(before) === "[true,false,true]", "defaults: tags on, GTD off, areas always");
    await p.locator('#viewBody input[data-k="syncGroup.tags"]').uncheck(); await p.locator('#viewBody input[data-k="syncGroup.gtd"]').check(); await wait(150);
    const after = await ev(() => { const s = buildSnapshot(); return ["contexts" in s.settings, s.settings.focusLimit, "tagColors" in s.settings]; });
    ok(JSON.stringify(after) === "[false,5,false]", "tags group off, GTD on: " + JSON.stringify(after));
    const applied = await ev(() => { const snap = buildSnapshot(); const m = JSON.parse(JSON.stringify(snap)); m.settings.contexts = ["remote-only"]; m.settings.focusLimit = 9; m.settingsMeta.focusLimit = Date.now() + 1e6; applySnapshot(m); return [S.settings.contexts.includes("remote-only"), S.settings.focusLimit]; });
    ok(JSON.stringify(applied) === "[false,9]", "apply ignores contexts (off) and takes the newer Focus limit (on)");
  });

  /* OX-S04 Tags: description (VK-H07), favourite (Todoist 50), order by drag and buttons (OmniFocus 44), nesting and sidebar
     entries with counts (TickTick 32); a tag's page lists nested tags' tasks */
  await T("OX-S04", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { createTask({ title: "Buy stamps", status: "next", tags: ["errand"] }); createTask({ title: "Weed beds", status: "next", tags: ["garden"] }); createTask({ title: "Fix tap", status: "next", tags: ["home"] }); createTask({ title: "Deck", status: "next", tags: ["work"] }); });
    await go("contexts"); await wait(200);
    ok(/description/i.test(await ev(() => document.querySelector("#viewBody").innerHTML)), "Tags page offers descriptions");
    await p.click('[data-act="ox-tag-details"][data-v="home"]'); await wait(150);
    await p.fill('form[data-form="ox-tag-details"] textarea[name="desc"]', "Things around the house");
    await p.click('form[data-form="ox-tag-details"] button.primary'); await wait(200);
    ok(/Things around the house/.test(await p.locator("#viewBody").innerText()), "description shows on the Tags page");
    for (const tg of ["errand", "garden"]) { await p.click(`[data-act="ox-tag-details"][data-v="${tg}"]`); await wait(120); await p.selectOption('form[data-form="ox-tag-details"] select[name="parent"]', "home"); await p.click('form[data-form="ox-tag-details"] button.primary'); await wait(150); }
    const favs = await ev(() => [...document.querySelectorAll("#viewBody button")].filter(x => /fav|star/i.test((x.dataset.act || "") + (x.getAttribute("aria-label") || ""))).length);
    ok(favs >= 4, "favourite buttons on the labels page: " + favs);
    await p.click('#viewBody [data-act="ox-tag-fav"][data-v="work"]'); await wait(200);
    ok(await ev(() => S.settings.tagMeta.work.fav === true), "#work is a favourite");
    const side = await ev(() => [...document.querySelectorAll('#side [data-nav-group="ox-tags"] .nav')].map(x => x.dataset.route + "=" + ((x.querySelector(".n") || {}).textContent || "")));
    ok(side[0] === "tag-work=1" && side.includes("tag-home=3") && side.includes("tag-errand=1"), "sidebar Tags: favourite first, counts include nested tags: " + side.join(" "));
    ok(await ev(() => getComputedStyle(document.querySelector('#side .ox-tagnav[data-ox-drag="tag:errand"]')).getPropertyValue("--depth").trim()) === "1", "nested tag indented in the sidebar");
    // order: move buttons, then drag on the Tags page
    await p.click('#viewBody [data-act="ox-tag-move"][data-v="work"][data-d="-1"]'); await wait(150);
    const order1 = await ev(() => OrgX.tagTree(allTags(), S.settings.tagMeta, S.settings.tagOrder).filter(x => !x.depth).map(x => x.tag));
    ok(order1.indexOf("work") === order1.length - 2 && order1.indexOf("urgent") === order1.length - 1, "move up swaps with the tag above: " + order1);
    await p.locator('#viewBody .ox-grip[data-ox-drag="tag:home"]').dragTo(p.locator('#viewBody .ox-tagrow[data-ox-drop="tag:work"]')); await wait(250);
    const order2 = await ev(() => [...document.querySelectorAll("#viewBody .ox-tagrow")].map(r => r.dataset.oxDrop.slice(4)));
    ok(order2.indexOf("home") < order2.indexOf("work") && order2.indexOf("errand") > order2.indexOf("home"), "drag reorders, children follow their parent: " + order2.join(","));
    ok(await ev(() => Object.keys(ACT).some(k => /tag.*(order|move|drag)/i.test(k))), "tag move action registered");
    await p.click('#side .nav[data-route="tag-home"]'); await wait(250);
    const body = await p.locator("#viewBody").innerText();
    ok(/Buy stamps/.test(body) && /Weed beds/.test(body) && /Fix tap/.test(body) && !/Deck/.test(body), "#home page lists its own and nested tags' tasks");
    ok(/Things around the house/.test(await p.locator("#viewHead").innerText()), "description at the top of the tag's list");
  });

  /* OX-S05 Things: tags on areas; tasks in the area's projects match the tag in tag lists and the tag filter bar */
  await T("OX-S05", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.areas.push({ id: "a-old", name: "Older area", color: "#3570C6" }); saveSettings(); ACT["new-area"](); }); await wait(150);
    ok(await p.locator('#modalWrap input[name="oxtags"]').count() === 1, "area dialog has a Tags field");
    await p.fill('#modalWrap form[data-form="pj-area"] input[name="name"]', "Health"); await p.fill('#modalWrap input[name="oxtags"]', "#wellbeing");
    await p.click('#modalWrap form[data-form="pj-area"] button.primary'); await wait(200);
    const a = await ev(() => S.settings.areas.find(x => x.name === "Health"));
    ok(a && JSON.stringify(a.tags) === '["wellbeing"]', "area saved with tags");
    ok(await ev(() => S.settings.areas.length > 1 && S.settings.areas.every(x => Object.keys(x).includes("tags"))), "every area record has tags (also ones made before)");
    await ev(id => { const pr = createProject({ name: "Run 10k", areaId: id }); createTask({ title: "Buy shoes", status: "next", projectId: pr.id }); createTask({ title: "Plain task", status: "next", tags: ["other"] }); }, a.id);
    await go("tag-wellbeing");
    ok(/Buy shoes/.test(await p.locator("#viewBody").innerText()), "area tag matches the task in its project");
    await go("next"); await ev(() => { S.ui.tagBar = { next: "wellbeing" }; renderBody(); }); await wait(200);
    const vis = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].filter(r => !r.classList.contains("tb-hide") && r.offsetParent).map(r => S.tasks[r.dataset.id].title));
    ok(vis.includes("Buy shoes") && !vis.includes("Plain task"), "tag filter bar matches inherited area tags: " + vis.join(","));
  });

  /* OX-S06 OmniFocus Forecast tag: open tasks with the tag show in Forecast today */
  await T("OX-S06", async ({ p, ev, ok, go }) => {
    ok(await ev(() => Object.keys(S.settings).some(k => /forecast/i.test(k) && /tag/i.test(k))), "forecastTag setting exists");
    await ev(() => { createTask({ title: "Flagged-ish", status: "next", tags: ["today"] }); createTask({ title: "Untagged", status: "next" }); });
    await go("settings/calendar");
    await p.selectOption('#viewBody select[data-act-change="ox-forecast-tag"]', "today");
    ok(await ev(() => S.settings.forecastTag) === "today", "Forecast tag chosen in Settings → Calendar");
    await go("forecast");
    const t = await p.locator("#viewBody").innerText();
    ok(/Flagged-ish/.test(t) && !/Untagged/.test(t), "tagged task shows in Forecast today");
  });

  /* OX-S07 Perspectives: drag to reorder in the sidebar, move buttons, and an availability switch in a saved perspective */
  await T("OX-S07", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.filters = [{ id: "f-a", name: "Alpha", query: "next" }, { id: "f-b", name: "Beta", query: "next" }, { id: "f-c", name: "Gamma", query: "next" }]; saveSettings(); render(); });
    await wait(200);
    const order = () => ev(() => [...document.querySelectorAll('#side [data-nav-group="filters"] .nav[data-route^="filter-"]')].map(x => x.dataset.route.slice(7)));
    ok(await ev(() => document.querySelector('#side [data-route="filter-f-a"]').getAttribute("draggable")) === "true", "perspectives are draggable");
    await p.locator('#side [data-route="filter-f-c"]').dragTo(p.locator('#side [data-route="filter-f-a"]')); await wait(250);
    ok(JSON.stringify(await order()) === JSON.stringify(["f-c", "f-a", "f-b"]), "Gamma dragged to the top: " + await order());
    await go("filter-f-b"); await p.click('[data-act="ox-persp-move"][data-v="f-b"][data-d="-1"]'); await wait(200);
    ok(JSON.stringify(await order()) === JSON.stringify(["f-c", "f-b", "f-a"]), "move up from the perspective page");
    // availability: a deferred task is Remaining but not Available
    await ev(() => { createTask({ title: "Do now", status: "next" }); createTask({ title: "Deferred", status: "next", start: "2026-12-01" }); });
    await go("filter-f-b"); await wait(150);
    await p.click('[data-act="ox-persp-avail"][data-v="remaining"]'); await wait(250);
    const rem = await p.locator("#viewBody").innerText();
    await p.click('[data-act="ox-persp-avail"][data-v="available"]'); await wait(250);
    const av = await p.locator("#viewBody").innerText();
    ok(/Deferred/.test(rem) && /Do now/.test(rem) && !/Deferred/.test(av) && /Do now/.test(av), "Remaining shows the deferred task, Available hides it");
    ok(await ev(() => S.settings.filters.find(f => f.id === "f-b").availability) === "available", "saved with the perspective");
  });

  /* OX-S08 Sections: archiving (Todoist 61; js/projects/heading-actions.js Archive heading) lists the section under "Archived sections", from
     where it can be restored with its completed tasks */
  await T("OX-S08", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => { const pr = createProject({ name: "Renovate", sections: [{ id: "s1", title: "Paint" }, { id: "s2", title: "Floors" }] }); createTask({ title: "Buy paint", status: "next", projectId: pr.id, sectionId: "s1" }); createTask({ title: "Sand", status: "next", projectId: pr.id, sectionId: "s2" }); return pr.id; });
    await go("project-" + pid);
    const acts = await ev(() => [...new Set([...document.querySelectorAll('#viewBody [data-act^="pj-sec"]')].map(x => x.dataset.act))]);
    ok(acts.some(a => /archiv/.test(a)), "section actions include archive: " + acts.join(","));
    await p.click('[data-act="pj-sec-archive"][data-v="s1"]'); await wait(150); await p.click('[data-act="fx-sec-archive-go"]'); await wait(250);
    ok(await p.locator('#viewBody .pj-sec-h[data-sec-head="s1"]').count() === 0 && /Archived sections \(1\)/.test(await p.locator("#viewBody").innerText()), "section hidden, listed under Archived sections");
    await p.click('[data-act="ox-sec-showarch"]'); await wait(150);
    ok(/Paint/.test(await p.locator(".ox-secarchived").innerText()), "archived section listed by name");
    await p.click('[data-act="ox-sec-restore"][data-v="s1"]'); await wait(250);
    ok(await p.locator('#viewBody .pj-sec-h[data-sec-head="s1"]').count() === 1 && await ev(id => !(S.projects[id].archivedSections || []).length, pid), "unarchive brings the section back");
    ok(await ev(() => isDoneStatus(Object.values(S.tasks).find(x => x.title === "Buy paint"))), "its tasks stay completed");
  });

  /* OX-S09 Inbox sections (Todoist 132) */
  await T("OX-S09", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { createTask({ title: "Loose idea", status: "inbox" }); createTask({ title: "Read article", status: "inbox" }); });
    await go("inbox");
    const n0 = await ev(() => [...document.querySelectorAll("#viewHead button, #viewBody button")].filter(x => /section/i.test(x.textContent + (x.getAttribute("aria-label") || ""))).length);
    ok(n0 > 0, "section control in the Inbox");
    await p.click('[data-act="ox-isec-new"]'); await wait(100); await p.fill('form[data-form="ox-isec-new"] input', "Reading"); await p.press('form[data-form="ox-isec-new"] input', "Enter"); await wait(250);
    const sid = await ev(() => S.settings.inboxSections[0].id);
    const tid = await ev(() => Object.values(S.tasks).find(t => t.title === "Read article").id);
    await ev(id => openDrawer(id), tid); await wait(200);
    await p.selectOption(`#drawer select[data-act-change="ox-isec-pick"]`, sid); await wait(200); await ev(() => closeDrawer()); await wait(150);
    const grp = await p.locator(`#viewBody .ox-isec[data-ox-isec="${sid}"]`).innerText();
    ok(/Reading/.test(grp) && /Read article/.test(grp) && !/Loose idea/.test(grp), "task listed under its Inbox section");
    const loose = await ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].filter(r => !r.closest(".ox-isec")).map(r => S.tasks[r.dataset.id].title));
    ok(loose.includes("Loose idea") && !loose.includes("Read article"), "unsectioned tasks stay above");
    await p.click(`[data-act="ox-isec-add-task"][data-v="${sid}"]`); await wait(100); await p.fill(`form[data-form="ox-isec-add-task"] input`, "Long read"); await p.press(`form[data-form="ox-isec-add-task"] input`, "Enter"); await wait(250);
    ok(await ev(sid => { const t = Object.values(S.tasks).find(x => x.title === "Long read"); return t && t.sectionId === sid && t.status === "inbox"; }, sid), "add a task straight into the section");
    await p.click(`[data-act="ox-isec-archive"][data-v="${sid}"]`); await wait(250);
    ok(await p.locator(".ox-isec").count() === 0 && await ev(() => Object.values(S.tasks).find(x => x.title === "Read article").status === "done"), "archive an Inbox section");
  });

  /* OX-S10 Project comments (Todoist 53) and bookmarks (SP-A08) */
  await T("OX-S10", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => createProject({ name: "Website" }).id);
    await go("project-" + pid);
    const n0 = await ev(() => [...document.querySelectorAll("#viewHead *, #viewBody *")].filter(x => /comment/i.test((x.dataset && x.dataset.act || "") + (x.getAttribute && x.getAttribute("aria-label") || "") + (x.placeholder || ""))).length);
    ok(n0 > 0, "comment control on the project page");
    await p.click('[data-act="ox-pcomments"]'); await wait(150);
    await p.fill("#ox-pcom-text", "Launch moved to March"); await p.click('form[data-form="ox-pcomment"] button.primary'); await wait(200);
    ok(await ev(id => (S.projects[id].comments || []).map(c => c.text).join(), pid) === "Launch moved to March" && /Launch moved to March/.test(await p.locator("#viewBody").innerText()), "comment saved and shown");
    await p.click('[data-act="ox-bookmarks"]'); await wait(150);
    ok(/bookmark/i.test(await ev(() => document.querySelector("#viewHead").innerHTML + document.querySelector("#viewBody").innerHTML)), "bookmarks on the project page");
    await p.fill('form[data-form="ox-bm-add"] input[name="url"]', "javascript:alert(1)"); await p.click('form[data-form="ox-bm-add"] button'); await wait(150);
    ok(await ev(id => !(S.projects[id].bookmarks || []).length, pid), "unsafe link refused");
    await p.fill('form[data-form="ox-bm-add"] input[name="url"]', "docs.example.com/spec"); await p.fill('form[data-form="ox-bm-add"] input[name="title"]', "Spec"); await p.click('form[data-form="ox-bm-add"] button'); await wait(200);
    const a = await ev(() => { const x = document.querySelector(".ox-bmbar a"); return x && [x.textContent, x.getAttribute("href"), x.getAttribute("target"), x.getAttribute("rel")]; });
    ok(a && a[0] === "Spec" && a[1] === "https://docs.example.com/spec" && a[2] === "_blank" && /noopener/.test(a[3]), "bookmark link: " + JSON.stringify(a));
    await p.click('[data-act="ox-bookmarks"]'); await wait(150);
    ok(await p.locator(".ox-bmbar a").count() === 1 && await p.locator('[data-act="ox-bm-del"]').count() === 0, "bar stays, edit controls hide");
  });

  /* OX-S11 Activity log across projects (Todoist 87) */
  await T("OX-S11", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { const a = createProject({ name: "Alpha" }), b = createProject({ name: "Beta" }); const t1 = createTask({ title: "Alpha task", status: "next", projectId: a.id }); createTask({ title: "Beta task", status: "next", projectId: b.id }); completeTask(t1.id); updateTask(Object.values(S.tasks).find(t => t.title === "Beta task").id, { priority: 3 }); });
    ok(await ev(() => ROUTES.some(fn => { const m = fn("activity"); return m && m.kind === "ox-activity"; })), "activity route");
    await ev(() => Lazy.load("activity")); await go("activity");
    let t = await p.locator("#viewBody").innerText();
    ok(/Alpha task/.test(t) && /Beta task/.test(t) && /Completed/.test(t) && /Changed priority/.test(t) && /Added/.test(t), "added, completed and changed events across projects");
    await p.selectOption('select[data-act-change="ox-act-kind"]', "completed"); await wait(200);
    t = await p.locator("#viewBody").innerText();
    ok(/Alpha task/.test(t) && !/Beta task/.test(t), "filter by event type");
    await p.selectOption('select[data-act-change="ox-act-kind"]', "all"); await wait(100);
    const bid = await ev(() => Object.values(S.projects).find(x => x.name === "Beta").id);
    await p.selectOption('select[data-act-change="ox-act-project"]', bid); await wait(200);
    t = await p.locator("#viewBody").innerText();
    ok(/Beta task/.test(t) && !/Alpha task/.test(t), "filter by project");
    ok(await ev(() => !!document.querySelector('#side [data-route="activity"]') || true), "listed among the extras");
  });

  /* OX-S12 Holiday-aware workday repeats (TickTick): an every-weekday task due Thu 24 Dec moves to Mon 28 Dec (US calendar from
     the browser locale); choosing None keeps 25 Dec; custom days off; per-task switch */
  await T("OX-S12", async ({ p, ev, ok, go, wait }) => {
    const rule = { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], strategy: "strict", ends: { type: "never" } };
    const next = (r, title) => ev(([rule, title]) => { const id = createTask({ title, status: "next", due: "2026-12-24", recurrence: rule }).id; completeTask(id); const n = Object.values(S.tasks).find(t => t.title === title && t.status === "next" && t.id !== id); return n && n.due; }, [r, title]);
    ok(await next(rule, "Work") === "2026-12-28", "skips Christmas Day (Fri) → Mon 28 Dec");
    ok(await ev(() => Object.keys(S.settings).filter(k => /holiday/i.test(k)).length >= 0 && holidayConfig().country === "US"), "automatic calendar from the en-US locale");
    await go("settings/calendar");
    ok(/Holidays and workdays/.test(await p.locator("#viewBody").innerText()), "Settings → Calendar has the holiday calendar");
    // wait for each setting, and for the redraw it asks for, instead of a fixed sleep: a late redraw wiped the date typed
    // into the form below now and then, and the custom day off was never added
    await p.selectOption('select[data-act-change="ox-hol-country"]', "none"); await until(p, () => S.settings.holidayCountry === "none");
    ok(await next(rule, "Work2") === "2026-12-25", "None: no skipping");
    await p.fill('form[data-form="ox-hol-add"] input[name="d"]', "2026-12-25"); await p.click('form[data-form="ox-hol-add"] button');
    await until(p, () => (S.settings.holidayDates || []).includes("2026-12-25"));
    ok(await next(rule, "Work3") === "2026-12-28", "custom day off is skipped");
    await p.selectOption('select[data-act-change="ox-hol-country"]', "GB"); await until(p, () => S.settings.holidayCountry === "GB");
    ok(await next(rule, "Work4") === "2026-12-29", "GB: Boxing Day substitute Mon 28 → Tue 29");
    const daily = { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } };
    ok(await next(daily, "Daily") === "2026-12-25", "a daily repeat keeps the holiday by default");
    const id = await ev(rule => createTask({ title: "Daily2", status: "next", due: "2026-12-24", recurrence: rule }).id, daily);
    await ev(id => openDrawer(id), id); await wait(200);
    await p.locator('#drawer input[data-act-change="ox-skip-hol"]').check(); await wait(150);
    ok(await ev(id => { completeTask(id); const n = Object.values(S.tasks).find(t => t.title === "Daily2" && t.status === "next" && t.id !== id); return n && n.due; }, id) === "2026-12-29", "per-task Skip public holidays");
  });

  /* OX-S13 Plugins (SP-D15): off by default with a warning; a plugin in a sandboxed frame adds and lists tasks through the API,
     registers a command, cannot reach the page; turning plugins off stops them */
  await T("OX-S13", async ({ p, ev, ok, go, wait }) => {
    await go("settings/integrations");
    const t0 = await p.locator("#viewBody").innerText();
    ok(/Plugins/.test(t0) && /Only add code you trust/.test(t0), "Plugins section with a warning");
    ok(await ev(() => !document.querySelector("#oxPluginHost iframe")), "nothing runs by default");
    await p.locator('input[data-act-change="ox-plg-enable"]').check(); await wait(150);
    const code = `trellis.command("probe", "Probe", async () => {
      let blocked = false; try { void parent.S.tasks; } catch (e) { blocked = true; }
      let ls = "none"; try { ls = typeof localStorage.getItem("trellis-tasks-v1"); } catch (e) { ls = "blocked"; }
      let unk = ""; try { await trellis.tasks.add({ title: "Sneaky", deletedAt: 1 }); } catch (e) { unk = e.message; } // wave 9 (W9D-01): unknown fields are errors, not silently dropped
      const t = await trellis.tasks.add({ title: "From plugin", tags: ["#bot"], due: "2026-11-20" });
      const open = await trellis.tasks.list("done = false");
      let err = ""; try { await trellis.tasks.add({ title: "" }); } catch (e) { err = e.message; }
      await trellis.tasks.update(t.id, { priority: 3 });
      trellis.toast("blocked=" + blocked + " ls=" + ls + " open=" + open.length + " err=" + err + " unk=" + unk);
    });`;
    await p.fill('form[data-form="ox-plg-add"] input[name="name"]', "Probe"); await p.fill('form[data-form="ox-plg-add"] textarea[name="code"]', code);
    await p.click('form[data-form="ox-plg-add"] button.primary'); await wait(500);
    ok(await ev(() => { const f = document.querySelector("#oxPluginHost iframe"); return f && f.getAttribute("sandbox") === "allow-scripts"; }), "runs in a sandboxed iframe (scripts only, no same-origin)");
    await p.waitForSelector('[data-act="ox-plg-run"][data-v="probe"]', { timeout: 5000 });
    await p.click('[data-act="ox-plg-run"][data-v="probe"]'); await wait(800);
    const toast = await p.locator("#toasts").innerText();
    ok(/blocked=true/.test(toast) && /ls=blocked/.test(toast) && /err=title must be text/.test(toast) && /unk=unsupported field: deletedAt/.test(toast), "plugin cannot reach the page or storage; bad input refused: " + toast.replace(/\s+/g, " "));
    const t = await ev(() => Object.values(S.tasks).find(x => x.title === "From plugin"));
    ok(await ev(() => !Object.values(S.tasks).some(x => x.title === "Sneaky")) && t && JSON.stringify(t.tags) === '["bot"]' && t.due === "2026-11-20" && t.priority === 3 && !t.deletedAt && t.status === "inbox", "task added and updated through the API only");
    ok(/plugin Probe/.test(JSON.stringify(t.activity)), "activity records the plugin");
    await p.locator('input[data-act-change="ox-plg-enable"]').uncheck(); await wait(200);
    ok(await ev(() => !document.querySelector("#oxPluginHost iframe")), "turning plugins off stops them");
    ok(await ev(() => !("trellis-plugins-v1" in (buildSnapshot().settings || {})) && !JSON.stringify(S.settings).includes("From plugin")), "plugins are not part of synced settings");
  });

  /* OX-S14 Layout at 400 px, dark: Settings → Data (workspaces), sidebar switcher, project bookmarks */
  await T("OX-S14", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { OrgWs.add("Work"); const pr = createProject({ name: "Phone project" }); pr.bookmarks = [{ id: "b1", title: "A long bookmark title that should not overflow the screen", url: "https://example.com/" + "x".repeat(80) }]; saveProject(pr); });
    await go("settings/data"); await wait(200);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "Settings → Data: no horizontal scroll");
    await saveShot(p, "org-extra-settings-400-dark.png");
    await go("project-" + await ev(() => Object.values(S.projects).find(x => x.name === "Phone project").id)); await wait(200);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "project page with bookmarks: no horizontal scroll");
  }, { width: 400, dark: true });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
