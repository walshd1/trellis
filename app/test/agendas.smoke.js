/* Agendas with templates (js/review/agendas.js, js/review/agenda-core.js; the Lazy group "agendas" of js/review/flows.js), ids
   AGD-xx: person and recurring-meeting agendas from templates, quick add @Name capture, "Add to agenda…" live references,
   talking points, discussed / outcome / make task / waiting-for, Finish meeting (roll-over and dated record), custom templates,
   reload and sync between two devices, the read-only published page (tasks' title and status only), keyboard and labels, and
   the optional AI minutes (fake speech engine and fake host model: no real service, no key). Real mouse and keyboard where
   the user would act; the real sync server for sync and publishing.
   Run: NODE_PATH=… node test/agendas.smoke.js   (ONLY=AGD-03 runs one) */
"use strict";
const { harness } = require("./docs-lib");
const H = harness("agendas.smoke.js", { lazy: ["agendas"] });
const { T } = H;
const pubGet = (p, url) => p.evaluate(u => fetch(u).then(async r => ({ status: r.status, text: await r.text() })), url);

/* the fake host model (claude.ai `sample`) and a fake speech engine (window.TrellisSttEngines, chosen in the layout prefs) */
const AI = mode => `(() => {
  window.__ai = [];
  const sample = async () => ({ text: "AI TEXT" });
  sample.json = async p => { window.__ai.push(p);
    if (!/agenda of the meeting/.test(p)) return {};
    if (${JSON.stringify(mode)} === "hostile") return { summary: 42, items: "<img src=x onerror=alert(1)>", actions: [{ owner: "Sam" }] };
    const key = k => (new RegExp("(i\\\\d+) \\\\| [^|]*\\\\| " + k).exec(p) || [])[1];
    return { summary: "We agreed the budget. <script>alert(1)</script>", items: [{ key: key("Ask about budget"), discussed: true, outcome: "Budget approved" }, { key: "i999", discussed: true, outcome: "ghost" }],
      topics: ["Hiring plan"], actions: [{ title: "Send the revised budget", owner: "me", due: "2026-11-25", item: key("Ask about budget") }, { title: "Share the hiring numbers", owner: "Sam", due: null, item: null }, { title: "<b>Mystery</b>", owner: "Zed" }] };
  };
  window.claude = { use: async n => (n === "sample" ? sample : null) };
  window.TrellisSttEngines = [{ id: "fake", label: "Fake engine", available: () => true, transcribe: async blob => { window.__stt = (window.__stt || 0) + 1; return "Sam: Ask about budget, it looks fine. Me: I will send the revised budget."; } }];
  try { const k = "trellis-layout-v1"; const lp = JSON.parse(localStorage.getItem(k) || "{}"); lp.sttProvider = "local"; lp.sttEngine = "fake"; localStorage.setItem(k, JSON.stringify(lp)); } catch (e) {}
})();`;

/** A person, their 1:1 agenda and a Team sync meeting agenda, made through the app's own functions (for tests about later steps). */
const setup = ev => ev(() => {
  ensurePerson("Sam");
  const sam = S.settings.people.find(p => p.name === "Sam");
  const a = Agendas.create({ kind: "person", name: "Sam", personId: sam.id, tpl: "b:1on1" });
  const m = Agendas.create({ kind: "meeting", name: "Team sync", tpl: "b:team" });
  return { sam: a.id, team: m.id, pid: sam.id };
});
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });
const text = p => p.evaluate(() => document.querySelector("#viewBody").innerText);

H.run(async () => {
  /* AGD-01: the sidebar entry; a person (1:1) agenda and a recurring meeting agenda created from templates with the form */
  await T("AGD-01", async ({ p, ev, ok, go }) => {
    ok(await ev(() => NAV_EXTRA.some(n => n.route === "agendas")), "Agendas has a sidebar entry");
    await go("agendas"); await until(p, () => !!document.querySelector('#viewBody form[data-do="agd-new"]'));
    await p.selectOption('#viewBody .agd-new select[name="kind"]', "person");
    await p.click('#viewBody .agd-new input[name="name"]'); await p.keyboard.type("Sam", { delay: 10 });
    await p.selectOption('#viewBody .agd-new select[name="tpl"]', "b:1on1");
    await p.keyboard.press("Enter");
    await until(p, () => /^agenda-/.test(S.route) && !!document.querySelector("#viewBody .agd-sec"));
    const t1 = await text(p);
    ok(["Their updates", "My items", "Feedback", "Career", "Anything I could do better?"].every(s => t1.includes(s)), "the 1:1 template's sections and standing items");
    ok(await ev(() => S.settings.people.some(x => x.name === "Sam") && document.querySelector("#viewHead").innerText.includes("Sam")), "Sam was added to People and titles the agenda");
    await until(p, () => document.activeElement && document.activeElement.matches(".agd-add input"));
    ok(true, "focus lands in the first add field");
    await go("agendas"); await until(p, () => !!document.querySelector('#viewBody form[data-do="agd-new"]'));
    await p.selectOption('#viewBody .agd-new select[name="kind"]', "meeting");
    await p.fill('#viewBody .agd-new input[name="name"]', "Team sync");
    await p.selectOption('#viewBody .agd-new select[name="tpl"]', "b:team");
    await p.click('#viewBody .agd-new button[type="submit"]');
    await until(p, () => /^agenda-/.test(S.route) && document.querySelector("#viewBody").innerText.includes("Blockers"));
    const t2 = await text(p);
    ok(["Wins", "Blockers", "Decisions", "Actions", "@team-sync"].every(s => t2.includes(s)),"the Team sync template, with its @team-sync handle");
    await go("agendas"); await until(p, () => document.querySelectorAll("#viewBody .agd-row").length === 2);
    ok(/People[\s\S]*Sam[\s\S]*Recurring meetings[\s\S]*Team sync/.test(await text(p)), "the Agendas page lists both by kind");
  });

  /* AGD-02: quick add "… @Sam" lands on Sam's agenda (captured items section), "… @team-sync" on the meeting's */
  await T("AGD-02", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    await go("inbox"); await p.click("#qa"); await p.keyboard.type("Ask about budget @Sam", { delay: 5 }); await p.keyboard.press("Enter");
    await p.click("#qa"); await p.keyboard.type("Pick a date for the offsite @team-sync", { delay: 5 }); await p.keyboard.press("Enter");
    await until(p, () => Object.values(S.tasks).length === 2);
    await go("agenda-" + ids.sam);
    await until(p, () => document.querySelector("#viewBody").innerText.includes("Ask about budget"));
    ok(await ev(id => { const a = Agendas.list().find(x => x.id === id); const li = [...document.querySelectorAll("#viewBody .agd-it")].find(x => x.innerText.includes("Ask about budget")); return li && li.closest(".agd-sec").querySelector("h3").innerText.startsWith("My items"); }, ids.sam), "the @Sam item is under My items, the 1:1's capture section");
    ok(!(await text(p)).includes("offsite"), "the meeting's item is not on Sam's agenda");
    await go("agenda-" + ids.team); await until(p, () => document.querySelector("#viewBody").innerText.includes("Pick a date for the offsite"));
    ok(true, "the @team-sync item is on the Team sync agenda");
    await go("agendas"); await until(p, () => !!document.querySelector("#viewBody .agd-row"));
    ok(/Sam[\s\S]*3 to raise/.test(await text(p)), "the Agendas page counts what there is to raise (two standing items and the captured one)");
  });

  /* AGD-03: "Add to agenda…" from the task menu and the drawer adds a live reference: rename and complete show at once; a click opens the task */
  await T("AGD-03", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    const tid = await ev(() => createTask({ title: "Prepare the deck", status: "next", notes: "PRIVATE" }).id);
    await go("next"); await until(p, tid => !!document.querySelector(`#viewBody .row[data-id="${tid}"]`), tid);
    await p.click(`#viewBody .row[data-id="${tid}"] .row-title`, { button: "right" });
    await until(p, () => !!document.querySelector('[data-cm="agd-pick"]'));
    await p.click('[data-cm="agd-pick"]');
    await until(p, () => !!document.querySelector('#modalWrap .agd-pick [data-do="agd-ref"]'));
    await p.click(`#modalWrap [data-do="agd-ref"][data-v="${ids.sam}"]`);
    await until(p, ([id, tid]) => Agendas.list().find(a => a.id === id).items.some(i => i.task === tid), [ids.sam, tid]);
    ok(true, "the task menu's Add to agenda… adds it to Sam's agenda");
    await ev(tid => openDrawer(tid), tid); await p.click('#drawer [data-act="d-menu"]');
    await until(p, () => !!document.querySelector('#drawer .menu [data-do="agd-pick"]'));
    ok(await ev(() => document.querySelector("#drawer").textContent.includes("On agendas")), "the drawer lists the agendas the task is on");
    await p.click('#drawer .menu [data-do="agd-pick"]');
    await until(p, () => !!document.querySelector("#modalWrap .agd-pick"));
    ok(await ev(id => document.querySelector(`#modalWrap [data-do="agd-ref"][data-v="${id}"]`).disabled, ids.sam), "the drawer's Add to agenda… shows Sam's agenda as already holding it");
    await p.click(`#modalWrap [data-do="agd-ref"][data-v="${ids.team}"]`);
    await until(p, ([id, tid]) => Agendas.list().find(a => a.id === id).items.some(i => i.task === tid), [ids.team, tid]);
    await ev(() => closeDrawer());
    await go("agenda-" + ids.sam); await until(p, () => document.querySelector("#viewBody").innerText.includes("Prepare the deck"));
    ok(/Prepare the deck\s*Next action/.test(await text(p)) && !(await text(p)).includes("PRIVATE"), "the reference shows the task's title and status, not its notes");
    await ev(tid => updateTask(tid, { title: "Prepare the board deck" }), tid);
    await until(p, () => document.querySelector("#viewBody").innerText.includes("Prepare the board deck"));
    ok(true, "a rename shows on the agenda");
    await ev(tid => completeTask(tid), tid);
    await until(p, () => /Prepare the board deck\s*Done/.test(document.querySelector("#viewBody").innerText));
    ok(true, "completing it shows Done");
    await p.click(`#viewBody .agd-ref[data-v="${tid}"]`);
    await until(p, tid => S.openId === tid && !document.querySelector("#drawer").hidden, tid);
    ok(true, "a click on the reference opens the task");
  });

  /* AGD-04 + AGD-05: a talking point typed on the page; discussed, an outcome, make it a task, make one a waiting-for on Sam */
  await T("AGD-04", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev); await go("agenda-" + ids.sam);
    const sel = await ev(() => { const s = document.querySelectorAll("#viewBody .agd-sec")[1]; return `.agd-add[data-sec="${s.querySelector(".agd-add").dataset.sec}"] input`; });
    await p.click("#viewBody " + sel); await p.keyboard.type("Holiday cover", { delay: 5 }); await p.keyboard.press("Enter");
    await until(p, () => document.querySelector("#viewBody").innerText.includes("Holiday cover"));
    await until(p, s => document.activeElement === document.querySelector("#viewBody " + s), sel);
    ok(true, "focus stays in the add field for the next point");
    await p.keyboard.type("Conference budget", { delay: 5 }); await p.keyboard.press("Enter");
    await until(p, () => document.querySelector("#viewBody").innerText.includes("Conference budget"));
    const key = await ev(() => [...document.querySelectorAll("#viewBody .agd-it")].find(x => x.innerText.includes("Holiday cover")).dataset.key);
    await p.click(`#viewBody .agd-done[data-v="${key}"]`);
    await until(p, ([id, k]) => Agendas.list().find(a => a.id === id).items.find(i => i.id === k).done === true, [ids.sam, key]);
    await until(p, k => document.activeElement === document.querySelector(`#viewBody .agd-done[data-v="${k}"]`), key);
    ok(true, "ticking Discussed keeps the focus on the box");
    ok(await ev(k => /Discussed: Holiday cover/.test(document.querySelector(`#viewBody .agd-done[data-v="${k}"]`).getAttribute("aria-label")), key), "the box is labelled with its item");
    await p.click(`#viewBody .agd-more[data-v="${key}"]`); await until(p, () => !!document.querySelector("#viewBody .agd-opts textarea"));
    await until(p, () => document.activeElement === document.querySelector("#viewBody .agd-opts textarea"));
    ok(true, "the options open with the outcome field focused");
    await p.keyboard.type("Ana covers week 2", { delay: 5 }); await p.click('#viewBody .agd-opts button[type="submit"]');
    await until(p, ([id, k]) => Agendas.list().find(a => a.id === id).items.find(i => i.id === k).note === "Ana covers week 2", [ids.sam, key]);
    ok((await text(p)).includes("Ana covers week 2"), "the outcome shows under the item");
    await p.click(`#viewBody .agd-more[data-v="${key}"]`); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-task"]'));
    await p.click('#viewBody [data-do="agd-task"]');
    const made = await until(p, () => Object.values(S.tasks).find(t => t.title === "Holiday cover")).then(h => h.jsonValue());
    ok(made.status === "next" && made.notes === "Ana covers week 2", "Make it a task: a next action with the outcome as notes");
    ok(await ev(([id, k, tid]) => { const it = Agendas.list().find(a => a.id === id).items.find(i => i.id === k); return it.task === tid && it.done === true; }, [ids.sam, key, made.id]), "the point becomes a live reference to the new task, still discussed");
    const k2 = await ev(() => [...document.querySelectorAll("#viewBody .agd-it")].find(x => x.innerText.includes("Conference budget")).dataset.key);
    await p.click(`#viewBody .agd-more[data-v="${k2}"]`); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-wait"]'));
    ok(await ev(() => document.querySelector('#viewBody .agd-opts select[name="wp"]').value === "Sam"), "Waiting for defaults to the agenda's person");
    await p.click('#viewBody [data-do="agd-wait"]');
    const w = await until(p, () => Object.values(S.tasks).find(t => t.title === "Conference budget")).then(h => h.jsonValue());
    ok(w.status === "waiting" && w.assignee === "Sam", "Make it a waiting-for: waiting on Sam");
    await until(p, id => document.activeElement && document.activeElement.matches(".agd-ref[data-v='" + id + "']"), w.id);
    ok(true, "focus moves to the new reference");
  });

  /* AGD-06: Finish meeting: undiscussed items roll over, discussed ones leave, captured discussed tasks are completed, a dated record is kept; the next date moves on */
  await T("AGD-06", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    const t = await ev(() => { const a = createTask({ title: "Raise hiring", status: "next", contexts: ["sam"] }); const b = createTask({ title: "Raise travel", status: "next", contexts: ["sam"] }); return [a.id, b.id]; });
    await ev(id => { const a = structuredClone(Agendas.list().find(x => x.id === id)); a.items.push({ id: "p1", sec: a.cap, text: "Done point", done: true }, { id: "p2", sec: a.cap, text: "Open point" }); a.marks = {}; a.next = "2026-11-18"; Agendas.save(a); }, ids.sam);
    await go("agenda-" + ids.sam); await until(p, () => document.querySelector("#viewBody").innerText.includes("Raise hiring"));
    await p.click(`#viewBody .agd-done[data-v="t:${t[0]}"]`);
    await until(p, ([id, tid]) => !!(Agendas.list().find(a => a.id === id).marks[tid] || {}).done, [ids.sam, t[0]]);
    await p.click('#viewBody [data-do="agd-finish"]'); await until(p, () => !!document.querySelector("#modalWrap .agd-fin"));
    ok(/2 of 6 items were discussed/.test(await ev(() => document.querySelector("#modalWrap").innerText)), "the dialog counts what was discussed");
    await p.click('#modalWrap .agd-fin button[type="submit"]');
    await until(p, id => (Agendas.list().find(a => a.id === id).history || []).length === 1, ids.sam);
    const a = await ev(id => Agendas.list().find(x => x.id === id), ids.sam);
    ok(a.items.some(i => i.text === "Open point") && !a.items.some(i => i.text === "Done point"), "the undiscussed point rolls over, the discussed one leaves");
    ok(a.items.filter(i => i.standing).length === 2, "standing items stay");
    ok(await ev(([x, y]) => S.tasks[x].status === "done" && S.tasks[y].status === "next", t), "the discussed @Sam task is completed, the other stays open and on the agenda");
    ok(a.history[0].date === "2026-11-18" && a.history[0].items.length === 6 && a.next === "2026-11-25", "a dated record of all six items; the weekly next session moves on");
    await until(p, () => /Past sessions \(1\)/.test(document.querySelector("#viewBody").innerText));
    await p.click("#viewBody .agd-past > summary"); await p.click("#viewBody .agd-rec > summary");
    ok(/✓ [\s\S]*Done point/.test(await text(p)) && /○ [\s\S]*Open point/.test(await text(p)), "the record shows what was and was not discussed");
  });

  /* AGD-07: custom templates: create, edit, save an agenda as a template, start a one-off agenda from it */
  await T("AGD-07", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    await go("agenda-templates"); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-tpl-new"]'));
    ok((await text(p)).includes("Board meeting") && (await text(p)).includes("Project review"), "the built-in templates are listed");
    await p.click('#viewBody [data-do="agd-tpl-new"]'); await until(p, () => document.activeElement && document.activeElement.name === "name");
    await p.keyboard.type("Retro", { delay: 5 });
    await p.fill('#viewBody .agd-tpl-ed textarea', "Went well\n- Shout-outs\nTo improve\nActions");
    await p.click('#viewBody .agd-tpl-ed button[type="submit"]');
    await until(p, () => (S.settings.agendaTemplates || []).some(t => t.name === "Retro"));
    const tp = await ev(() => S.settings.agendaTemplates.find(t => t.name === "Retro"));
    ok(JSON.stringify(tp.sections) === JSON.stringify([{ title: "Went well", items: ["Shout-outs"] }, { title: "To improve", items: [] }, { title: "Actions", items: [] }]), "the outline became sections and a standing item");
    await p.click(`#viewBody [data-do="agd-tpl-edit"][data-v="${tp.id}"]`); await until(p, () => !!document.querySelector("#viewBody .agd-tpl-ed"));
    ok(await ev(() => document.querySelector("#viewBody .agd-tpl-ed textarea").value === "Went well\n- Shout-outs\nTo improve\nActions"), "editing shows the outline back");
    await p.fill('#viewBody .agd-tpl-ed input[name="name"]', "Sprint retro"); await p.click('#viewBody .agd-tpl-ed button[type="submit"]');
    await until(p, () => S.settings.agendaTemplates.length === 1 && S.settings.agendaTemplates[0].name === "Sprint retro");
    ok(true, "editing renames it in place");
    await go("agenda-" + ids.team); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-save-tpl"]'));
    await p.click('#viewBody [data-do="agd-save-tpl"]'); await until(p, () => !!document.querySelector('#modalWrap input[name="name"]'));
    await p.fill('#modalWrap input[name="name"]', "Our sync"); await p.keyboard.press("Enter");
    await until(p, () => S.settings.agendaTemplates.some(t => t.name === "Our sync"));
    ok(await ev(() => JSON.stringify(S.settings.agendaTemplates.find(t => t.name === "Our sync").sections.map(s => s.title)) === '["Wins","Blockers","Decisions","Actions"]'), "Save as template keeps the agenda's sections");
    await go("agendas"); await until(p, () => !!document.querySelector('#viewBody form[data-do="agd-new"]'));
    await p.selectOption('#viewBody .agd-new select[name="kind"]', "oneoff"); await p.fill('#viewBody .agd-new input[name="name"]', "Q4 retro");
    await p.selectOption('#viewBody .agd-new select[name="tpl"]', tp.id); await p.click('#viewBody .agd-new button[type="submit"]');
    await until(p, () => /^agenda-/.test(S.route) && document.querySelector("#viewBody").innerText.includes("Went well"));
    ok((await text(p)).includes("Shout-outs") && (await text(p)).includes("One-off meeting"), "a one-off agenda starts from the custom template");
    await p.click('#viewBody [data-do="agd-tpl-del"]').catch(() => {});
  });

  /* AGD-08: everything survives a reload */
  await T("AGD-08", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    await ev(id => { const a = structuredClone(Agendas.list().find(x => x.id === id)); a.items.push({ id: "k1", sec: a.cap, text: "Kept point", note: "noted" }); a.history = [{ id: "h1", at: 1, date: "2026-11-11", items: [{ sec: "My items", text: "Old thing", done: true }] }]; Agendas.save(a); S.settings.agendaTemplates = [{ id: "u1", name: "Mine", sections: [{ title: "A", items: [] }] }]; saveSettings(); W9P.flush && W9P.flush(); }, ids.sam);
    await ev(() => Promise.resolve(store.flush())); // write the debounced settings save now (resolves once IndexedDB has it)
    await p.reload(); await until(p, () => typeof S !== "undefined" && S.ready);
    await ev(() => Lazy.load("agendas"));
    await go("agenda-" + ids.sam); await until(p, () => document.querySelector("#viewBody").innerText.includes("Kept point"));
    ok(await ev(() => S.settings.agendas.length === 2 && S.settings.agendaTemplates[0].name === "Mine"), "agendas and templates are still there after a reload");
    ok(/Past sessions \(1\)/.test(await text(p)), "with their history");
  });

  /* AGD-09: an agenda made on one device appears on another after a sync (synced settings) */
  await T("AGD-09", async ({ ok, dev }) => {
    const a = await dev("Laptop"); const b = await dev("Phone");
    await a.ev(() => Lazy.load("agendas")); await b.ev(() => Lazy.load("agendas"));
    const id = await a.ev(() => { ensurePerson("Sam"); const s = S.settings.people.find(p => p.name === "Sam"); const g = Agendas.create({ kind: "person", name: "Sam", personId: s.id, tpl: "b:1on1" }); const c = structuredClone(g); c.items.push({ id: "x", sec: c.cap, text: "Synced point" }); Agendas.save(c); return g.id; });
    await a.sync(); await b.sync();
    ok(await b.ev(id => { const g = (S.settings.agendas || []).find(x => x.id === id); return !!g && g.items.some(i => i.text === "Synced point"); }, id), "the phone has the laptop's agenda and its point");
    await b.ev(id => { const c = structuredClone(Agendas.list().find(x => x.id === id)); c.items.push({ id: "y", sec: c.cap, text: "From the phone" }); Agendas.save(c); }, id);
    await b.sync(); await a.sync();
    ok(await a.ev(id => Agendas.list().find(x => x.id === id).items.some(i => i.text === "From the phone"), id), "and an edit on the phone comes back");
  }, { server: true, noPage: true });

  /* AGD-10: Share…: a read-only published page with the referenced tasks' title and status only */
  await T("AGD-10", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    await ev(id => { const t = createTask({ title: "Quarterly numbers", status: "waiting", notes: "SECRET-NOTE", due: "2026-12-01" }); const c = structuredClone(Agendas.list().find(x => x.id === id)); c.items.push({ id: "r", sec: c.cap, task: t.id, note: "TASK-OUTCOME" }, { id: "q", sec: c.cap, text: "Office move", note: "Agreed for May" }); Agendas.save(c); }, ids.sam);
    await go("agenda-" + ids.sam); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-share"]'));
    await p.click('#viewBody [data-do="agd-share"]'); await until(p, () => !!document.querySelector('#modalWrap [data-act="dxp-publish"]'));
    await p.click('#modalWrap [data-act="dxp-publish"]'); await until(p, () => !!document.querySelector("#modalWrap .dxp-url"));
    const url = await ev(() => document.querySelector("#modalWrap .dxp-url").value);
    const g = await pubGet(p, url);
    ok(g.status === 200 && /Sam/.test(g.text) && /Quarterly numbers<\/strong> · Waiting for/.test(g.text), "the page shows the referenced task's title and status");
    ok(/Office move — <em>Agreed for May<\/em>/.test(g.text) && /My items/.test(g.text), "talking points with their outcomes, in their sections");
    ok(!/SECRET-NOTE|TASK-OUTCOME|2026-12-01|<script/i.test(g.text), "never the task's notes, the outcome against it, other fields or scripts");
  }, { server: true, clock: false });

  /* AGD-11: labelled controls and the People page's Agenda button */
  await T("AGD-11", async ({ p, ev, ok, go }) => {
    const ids = await setup(ev);
    await ev(id => { const c = structuredClone(Agendas.list().find(x => x.id === id)); c.items.push({ id: "z", sec: c.cap, text: "Point" }); Agendas.save(c); }, ids.sam);
    for (const r of ["agendas", "agenda-" + ids.sam, "agenda-templates"]) {
      await go(r); await until(p, () => !!document.querySelector("#viewBody .agd-bar, #viewBody .agd-new"));
      await ev(() => { const b = document.querySelector('#viewBody [data-do="agd-more"]'); if (b) b.click(); });
      const bad = await ev(() => [...document.querySelectorAll("#viewBody input:not([type=hidden]), #viewBody select, #viewBody textarea, #viewBody button")].filter(el => {
        const lab = el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].textContent.trim()) || (el.tagName === "BUTTON" && el.textContent.trim()) || el.getAttribute("aria-labelledby"); return !lab; }).map(el => el.outerHTML.slice(0, 80)));
      ok(bad.length === 0, r + ": every control has a label " + JSON.stringify(bad));
    }
    await go("people"); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-person"]'));
    ok(await ev(() => /Agenda for Sam/.test(document.querySelector('#viewBody [data-do="agd-person"]').getAttribute("aria-label"))), "the People page has a labelled Agenda button per person");
    await p.focus('#viewBody [data-do="agd-person"]'); await p.keyboard.press("Enter");
    await until(p, id => S.route === "agenda-" + id, ids.sam);
    ok(true, "Enter on it opens Sam's agenda");
  });

  /* AGD-12: AI minutes: an audio file transcribed by the (fake) offline engine, Draft minutes by the (fake) model, a review,
     Apply: outcomes, discussed, a new topic, a task for me and a waiting-for on Sam; the published page has the minutes' summary
     and actions but no transcript; the provider is named before anything is sent */
  await T("AGD-12", async ({ p, ev, ok, go }) => {
    await until(p, () => Lazy.loaded("ai") || Lazy.load("ai").then(() => true));
    await until(p, () => !!(window.AFA && AFA.meetingJSON && AFA.transcribe));
    const ids = await setup(ev);
    await ev(id => { const c = structuredClone(Agendas.list().find(x => x.id === id)); c.items.push({ id: "b1", sec: c.cap, text: "Ask about budget" }); Agendas.save(c); }, ids.sam);
    await go("agenda-" + ids.sam); await until(p, () => !!document.querySelector("#viewBody .agd-mins"));
    await p.click("#viewBody .agd-mins > summary");
    ok(/Audio is transcribed by this device \(offline\)/.test(await text(p)) && /sends this agenda and the transcript to/.test(await text(p)), "the page names who transcribes and who drafts");
    await p.setInputFiles("#viewBody .agd-file-in", { name: "meeting.webm", mimeType: "audio/webm", buffer: Buffer.from("fake-audio") });
    await until(p, () => /Ask about budget, it looks fine/.test((document.querySelector("#viewBody .agd-tx") || {}).value || ""));
    ok(await ev(() => window.__stt === 1 && !DX.saved.some(f => /\.webm$/.test(f.filename))), "the fake engine transcribed it; the audio was not kept");
    await p.click('#viewBody [data-do="agd-draft"]'); await until(p, () => !!document.querySelector("#viewBody .agd-review"));
    await until(p, () => document.activeElement && document.activeElement.id === "agd-rev-h");
    ok(true, "focus moves to the review");
    const prompt = await ev(() => window.__ai[window.__ai.length - 1]);
    ok(/My items \| Ask about budget/.test(prompt) && /one-to-one between me and Sam/.test(prompt) && /Transcript:/.test(prompt), "the model gets the agenda, the person and the transcript");
    ok(await ev(() => Object.values(S.tasks).length === 0 && !Agendas.list().some(a => a.minutes)), "nothing is created before Apply");
    const rv = await ev(() => document.querySelector("#viewBody .agd-review").innerText);
    ok(/Discussed: Ask about budget/.test(rv) && !/ghost/.test(rv) && /Hiring plan/.test(rv) && /said: Zed/.test(rv), "the review shows the item, the new topic and the unknown owner; an unknown item key is dropped");
    ok(await ev(() => !document.querySelector("#viewBody .agd-review script, #viewBody .agd-review b") && document.querySelector('#viewBody .agd-review [name="summary"]').value.includes("<script>")), "model text is shown as text, never as markup");
    await ev(() => { const i = [...document.querySelectorAll('#viewBody .agd-review input[name^="ac-t-"]')].find(x => x.value === "<b>Mystery</b>"); document.querySelector(`#viewBody .agd-review input[name="ac-${i.name.slice(5)}"]`).checked = false; });
    await p.click('#viewBody .agd-review button[type="submit"]');
    await until(p, () => Object.values(S.tasks).length === 2);
    const ts = await ev(() => Object.values(S.tasks).map(t => ({ title: t.title, status: t.status, assignee: t.assignee || "", due: t.due || "" })));
    ok(ts.some(t => t.title === "Send the revised budget" && t.status === "next" && !t.assignee && /^2026-11-25/.test(t.due)), "my action is a next action with its due date");
    ok(ts.some(t => t.title === "Share the hiring numbers" && t.status === "waiting" && t.assignee === "Sam"), "Sam's action is a waiting-for on Sam");
    const a = await ev(id => Agendas.list().find(x => x.id === id), ids.sam);
    const b1 = a.items.find(i => i.id === "b1");
    ok(b1.done && b1.note === "Budget approved" && a.items.some(i => i.text === "Hiring plan"), "the outcome and discussed box are filled; the new topic is a talking point");
    ok(a.minutes && /agreed the budget/.test(a.minutes.summary) && a.minutes.actions.length === 2 && !a.minutes.transcript, "the minutes are kept for the record, without the transcript");
    ok(a.items.filter(i => i.task).length === 1, "the waiting-for on Sam is put on Sam's agenda for the next 1:1");
    const md = await ev(id => Agendas.docFor(id).doc.md, ids.sam);
    ok(/## Minutes/.test(md) && /Send the revised budget · Next action/.test(md) && !/Ask about budget, it looks fine/.test(md), "the shared copy has the minutes' summary and actions but not the transcript");
    await p.click('#viewBody [data-do="agd-finish"]'); await until(p, () => !!document.querySelector("#modalWrap .agd-fin"));
    await p.click('#modalWrap .agd-fin button[type="submit"]');
    await until(p, id => Agendas.list().find(a => a.id === id).history.length === 1, ids.sam);
    ok(await ev(id => { const a = Agendas.list().find(x => x.id === id); return !a.minutes && /agreed the budget/.test(a.history[0].minutes.summary); }, ids.sam), "Finish meeting moves the minutes into the dated record");
  }, { init: AI("ok") });

  /* AGD-13: a transcript file from a meeting service (.vtt) is imported without AI; hostile model JSON is refused; AI off hides it all */
  await T("AGD-13", async ({ p, ev, ok, go }) => {
    await until(p, () => Lazy.loaded("ai") || Lazy.load("ai").then(() => true));
    const ids = await setup(ev); await go("agenda-" + ids.team); await until(p, () => !!document.querySelector("#viewBody .agd-mins"));
    await p.click("#viewBody .agd-mins > summary");
    await p.setInputFiles("#viewBody .agd-file-in", { name: "call.vtt", mimeType: "text/vtt", buffer: Buffer.from("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Sam>Blockers: none &amp; good</v>\n\n00:00:04.000 --> 00:00:05.000\n<v Ana>Agreed</v>\n") });
    await until(p, () => ((document.querySelector("#viewBody .agd-tx") || {}).value || "") === "Sam: Blockers: none & good\nAna: Agreed");
    ok(await ev(() => !window.__stt), "the VTT file became speaker lines without any transcription");
    await p.click('#viewBody [data-do="agd-draft"]'); await until(p, () => !!document.querySelector('#viewBody .agd-mins [role="alert"]'));
    ok(/couldn't be used/.test(await ev(() => document.querySelector('#viewBody .agd-mins [role="alert"]').innerText)) && !(await ev(() => !!document.querySelector("#viewBody .agd-review"))), "a malformed or hostile answer is refused with a message, no review");
    ok(await ev(() => !document.querySelector("#viewBody img") && Object.values(S.tasks).length === 0), "nothing from it reached the page or the data");
    await ev(() => { S.settings.featAI = false; saveSettings(); renderBody(); });
    await until(p, () => !document.querySelector("#viewBody .agd-mins"));
    ok(true, "with Features → AI off the minutes controls are hidden");
  }, { init: AI("hostile") });

  /* AGD-14: recording on the page (a stubbed microphone and recorder), Keep the recording saves the file */
  await T("AGD-14", async ({ p, ev, ok, go }) => {
    await until(p, () => Lazy.loaded("ai") || Lazy.load("ai").then(() => true));
    const ids = await setup(ev);
    await ev(() => {
      navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
      window.MediaRecorder = class { constructor() { this.state = "inactive"; this.mimeType = "audio/webm"; } start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable({ data: new Blob(["abc"], { type: "audio/webm" }) }); this.onstop(); } };
    });
    await go("agenda-" + ids.sam); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-rec"]'));
    await p.click("#viewBody .agd-mins > summary");
    await p.check("#viewBody .agd-keep");
    await p.click('#viewBody [data-do="agd-rec"]'); await until(p, () => !!document.querySelector('#viewBody [data-do="agd-rec-stop"]'));
    await until(p, () => document.activeElement === document.querySelector('#viewBody [data-do="agd-rec-stop"]'));
    ok(/Recording/.test(await text(p)), "recording shows, with focus on Stop");
    await p.click('#viewBody [data-do="agd-rec-stop"]');
    await until(p, () => /Ask about budget/.test((document.querySelector("#viewBody .agd-tx") || {}).value || ""));
    ok(await ev(() => DX.saved.some(f => /\.webm$/.test(f.filename))), "the transcript arrives and, as asked, the recording is saved as a file");
  }, { init: AI("ok") });
});
