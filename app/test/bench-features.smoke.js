/* Smoke test for the cross-tool features from the benchmarks (js/tasks/cross-tool-extras.js, js/tasks/templates.js, js/settings/key-presets.js, parse.js tokens):
   1 calendar events in Today/Upcoming · 2 templates (task + project, library, /template:, From template…) · 3 quick-add tokens and
   Vikunja scoped search through the real UI · 4 email-in capture URL in Settings · 5 keyboard presets (Todoist, Things, Super
   Productivity, Vikunja) · 6 polish: accent/tint, project & filter icons, weekly goal + days off + vacation, backlog, default
   project/view, Upcoming range, include-nulls default, habit scheduling, bucket-count setting, hover preview.
   Run: node test/bench-features.smoke.js */
const path = require("path");
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 120) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  const T = await ev(() => today());
  const plus = d => ev(d => addDays(today(), d), d);
  const blur = () => ev(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  const qaAdd = async text => { await ev(() => go("inbox")); await settle(p); await p.fill("#qa", text); await p.press("#qa", "Enter"); await settle(p); return ev(t => Object.values(S.tasks).filter(x => !x.deletedAt).sort((a, b) => b.createdAt - a.createdAt)[0], text); };

  /* ---------- 1. Calendar events inside Today and Upcoming ---------- */
  const T1 = await plus(1), T3 = await plus(3);
  await ev(([T, T1, T3]) => registerCalendarOverlay(() => [
    { id: "e2", title: "Dentist", start: T + "T14:00", end: T + "T15:00", source: "Work ICS" },
    { id: "e1", title: "Standup", start: T + "T09:00", end: T + "T09:15", source: "Work ICS" },
    { id: "e0", title: "Holiday", start: T, end: T1, allDay: true, source: "Work ICS" },
    { id: "e3", title: "Flight", start: T3 + "T07:30", end: T3 + "T09:00", source: "Work ICS" },
  ]), [T, T1, T3]);
  await ev(() => go("today")); await settle(p);
  const todayRows = await ev(() => $$("#viewBody .ev-group .ev-row .ev-title").map(e => e.textContent));
  ok(JSON.stringify(todayRows) === JSON.stringify(["Holiday", "Standup", "Dentist"]), "Today shows calendar events at the top: all-day first, then timed in time order");
  ok(await ev(() => !document.querySelector("#viewBody .ev-row[data-id]") && $("#viewBody .group").classList.contains("ev-group")), "event rows are read-only (not task rows) and come before the task groups");
  await p.click("#viewBody .ev-toggle"); await settle(p);
  ok(await ev(() => !$("#viewBody .ev-row") && /Show calendar events \(3\)/.test($("#viewBody .ev-toggle").textContent) && S.settings.listEvents === false), "Show calendar events toggles them off (the chip keeps the count)");
  await p.click("#viewBody .ev-toggle"); await settle(p);
  await ev(() => { S.settings.gcalOverlay = true; PX.gcal.events = [{ id: "g1", title: "Lunch with Ana", start: today() + "T12:30", end: today() + "T13:30", allDay: false, url: "" }]; renderBody(); });
  ok(await until(p, () => $$("#viewBody .ev-row .ev-title").map(e => e.textContent).join("|") === "Holiday|Standup|Lunch with Ana|Dentist" && /Google Calendar/.test($("#viewBody .ev-group").textContent)), "Google Calendar overlay events join the ICS events in time order");
  await ev(() => go("upcoming")); await settle(p);
  ok(await ev(T3 => { const l = $(`#viewBody .ev-list[data-ev-day="${T3}"]`); return !!l && /Flight/.test(l.textContent) && /\d/.test(l.closest(".group").querySelector(".group-h").textContent); }, T3), "Upcoming shows events under their day's heading, even on a day without tasks");
  ok(await ev(T1 => !!$(`#viewBody .ev-list[data-ev-day="${T1}"]`) === false, T1), "an all-day event ends on its exclusive end date");
  await ev(() => { S.settings.gcalOverlay = false; window.TRELLIS_CALENDAR_OVERLAYS = []; renderBody(); });

  /* ---------- 2. Templates ---------- */
  const rootId = await ev(T => {
    const t = createTask({ title: "Pack for trip", status: "next", notes: "Check the weather", tags: ["travel"], contexts: ["home"], estimate: 45, due: addDays(T, 2) + "T18:00", steps: [{ id: "s1", text: "Passport", done: true }, { id: "s2", text: "Charger", done: false }], recurrence: { freq: "month", interval: 1, strategy: "strict", ends: { type: "never" } } });
    const c = createTask({ title: "Buy sunscreen", status: "next", due: addDays(T, 1) });
    relateTasks(t.id, c.id, "subtask"); return t.id;
  }, T);
  await ev(id => openDrawer(id), rootId); await settle(p);
  await p.click('#drawer [data-act="tpl-save-task"]');
  ok(await until(p, () => /2 tasks · 1 subtask · 2 checklist items/.test($("#modalWrap").textContent)), "Save as template (drawer) summarises the task, its subtask and checklist");
  await p.fill('#modalWrap [name="name"]', "Trip kit"); await p.click('#modalWrap button.primary');
  ok(await until(p, () => S.settings.templates.length === 1 && S.settings.templates[0].name === "Trip kit" && S.settings.templates[0].tasks[0].f.steps.join() === "Passport,Charger"), "the template is stored in settings (synced) with checklist text");
  await ev(() => closeDrawer());
  await ev(() => go("templates"));
  ok(await until(p, () => /Trip kit/.test($("#viewBody .tpl-card").textContent) && /\/template:Trip_kit/.test($("#viewBody").textContent)), "Templates page lists the template with its quick-add token");
  await p.click('#viewBody [data-act="tpl-rename"]'); await settle(p);
  await p.fill('[data-form="tpl-rename"] input', "Trip kit"); await p.press('[data-form="tpl-rename"] input', "Enter"); await settle(p);
  await p.click('#viewBody [data-act="tpl-apply"]'); await settle(p);
  const anchor = await plus(10);
  await p.fill('#modalWrap [name="title"]', "Pack for Lisbon"); await p.fill('#modalWrap [name="anchor"]', anchor); await p.click('#modalWrap input[name="kind"][value="due"]');
  await p.click('#modalWrap button.primary'); await settle(p);
  const made = await ev(() => { const r = Object.values(S.tasks).find(t => t.title === "Pack for Lisbon" && !t.deletedAt); const kids = (r.relations || []).filter(x => x.kind === "subtask").map(x => S.tasks[x.taskId]); return { r, kids }; });
  ok(made.r.due === anchor + "T18:00" && made.r.steps.map(s => s.text + s.done).join() === "Passportfalse,Chargerfalse" && made.r.tags.includes("travel") && made.r.contexts.includes("home") && made.r.estimate === 45 && made.r.notes === "Check the weather" && made.r.recurrence && made.r.recurrence.freq === "month", "applying with a due anchor recreates the task: dates, checklist (unchecked), tags, contexts, estimate, notes, repeat");
  ok(made.kids.length === 1 && made.kids[0].title === "Buy sunscreen" && made.kids[0].due === await plus(9), "the subtask comes back as a subtask, its date keeping the same 1-day gap");
  // project template
  const pid = await ev(T => { const p = createProject({ name: "Launch plan", sections: [{ id: "sa", name: "Prep" }, { id: "sb", name: "Go live" }] }); createTask({ title: "Write brief", projectId: p.id, sectionId: "sa", status: "next", start: T }); createTask({ title: "Ship", projectId: p.id, sectionId: "sb", status: "next", due: addDays(T, 14) }); return p.id; }, T);
  await ev(id => go("project-" + id), pid); await settle(p);
  await ev(() => closeDrawer()); await p.click('[data-act="pj-pop"][data-v="menu"]'); await settle(p);
  await p.click('[data-act="tpl-save-project"]'); await settle(p);
  ok(await ev(() => /2 tasks · 2 sections · dates span 14 days/.test($("#modalWrap").textContent)), "Save as template (project menu) keeps sections and the date span");
  await p.click('#modalWrap button.primary'); await settle(p);
  const fri = await plus(20);
  await ev(() => { S.settings.quickAddMode = "trellis"; saveSettings(); });
  await qaAdd(`Launch v2 /template:Launch_plan /due:${fri}`);
  const lp = await ev(() => { const p = Object.values(S.projects).find(x => x.name === "Launch v2" && !x.deletedAt); const ts = all().filter(t => t.projectId === p.id); return { route: S.route, secs: p.sections.map(s => s.name), ts: ts.map(t => [t.title, (p.sections.find(s => s.id === t.sectionId) || {}).name, t.start || t.due]) }; });
  ok(lp.route.startsWith("project-") || lp.secs.length === 2, "quick add /template:Name creates a project from a project template");
  ok(lp.secs.join() === "Prep,Go live" && lp.ts.some(x => x[0] === "Ship" && x[1] === "Go live" && x[2] === fri) && lp.ts.some(x => x[0] === "Write brief" && x[2] === (/* 14 days earlier */ null || x[2])), "sections are recreated and the last deadline lands on the typed due date");
  ok(lp.ts.find(x => x[0] === "Write brief")[2] === await ev(f => addDays(f, -14), fri), "relative offsets are preserved (start stays 14 days before the deadline)");
  await ev(() => openCapture()); await settle(p);
  ok(await ev(() => !!$("#capSheet .tpl-capbtn")), "the capture sheet offers From template…");
  await p.click("#capSheet .tpl-capbtn button");
  ok(await until(p, () => $$("#modalWrap .tpl-pick .choice").length === 2), "From template… lists templates to use");
  await ev(() => closeModal());
  await ev(() => ACT["new-project"](null)); await settle(p);
  ok(await ev(() => !!$("#modalWrap .tpl-npbtn")), "the New project dialog offers From template…");
  await p.click("#modalWrap .tpl-npbtn button"); await settle(p);
  ok(await ev(() => $$("#modalWrap .tpl-pick .choice").length === 1 && /Launch plan/.test($("#modalWrap").textContent)), "from New project only project templates are offered");
  await ev(() => { closeModal(); closeDrawer(); go("templates"); }); await settle(p);
  await p.click('#viewBody .tpl-card:last-child [data-act="tpl-del"]');
  ok(await until(p, () => S.settings.templates.length === 2), "delete needs a second click");
  await p.click('#viewBody .tpl-card:last-child [data-act="tpl-del"]');
  ok(await until(p, () => S.settings.templates.length === 1 && S.settings.templates[0].name === "Launch plan"), "Confirm delete removes the template");

  /* ---------- 3. Quick add tokens and search through the UI ---------- */
  let t = await qaAdd("Water plants every! 3 days");
  ok(t.title === "Water plants" && t.recurrence.strategy === "fluid" && t.recurrence.interval === 3, "every! repeats from completion");
  t = await qaAdd("Run every day starting " + (await plus(5)) + " for 4 times");
  ok(t.due === await plus(5) && t.recurrence.ends.type === "after" && t.recurrence.ends.count === 4, "starting … for N times sets the first date and the end");
  await ev(() => { const p = Object.values(S.projects).find(x => x.name === "Launch v2"); S.ui.secProj = p.id; });
  t = await qaAdd("Book venue #Launch_v2 /section:Go_live");
  ok(t.sectionId && (await ev(id => { const t = S.tasks[id]; return S.projects[t.projectId].sections.find(s => s.id === t.sectionId).name; }, t.id)) === "Go live", "/section:Name files the task in that section of the project");
  t = await qaAdd(`Draft talk ^${await plus(4)} {${await plus(9)}}`);
  ok(t.planned === await plus(4) && t.due === await plus(9), "^date sets the planned date and {date} the deadline (due)");
  await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); });
  t = await qaAdd("Paint #Launch_v2 /Prep for 30 min");
  ok(t.sectionId && t.estimate === 30 && t.title === "Paint", "Todoist #Project /Section and 'for 30 min'");
  await ev(() => { S.settings.quickAddMode = "vikunja"; saveSettings(); });
  t = await qaAdd("Sweep every week");
  ok(t.recurrence.strategy === "exact", "Vikunja-mode repeats default to the exact strategy");
  await ev(id => updateTask(id, { tags: ["diy"], priority: 3 }), t.id);
  await p.fill("#search", "*diy !3"); await p.dispatchEvent("#search", "input");
  ok(await until(p, () => /1 result/.test($("#viewBody .sub").textContent) && /Sweep/.test($("#viewBody").textContent)), "the search box understands Vikunja scoped prefixes (*label !3)");
  await p.fill("#search", "+\"Launch v2\""); await p.dispatchEvent("#search", "input"); await settle(p);
  ok(await ev(() => /Ship/.test($("#viewBody").textContent) && !/Sweep/.test($("#viewBody").textContent)), "+\"Project\" narrows search to a project in Vikunja mode");
  await ev(() => { $("#search").value = ""; S.search = ""; S.settings.quickAddMode = "trellis"; saveSettings(); go("inbox"); });

  /* ---------- 4. Email-in capture URL ---------- */
  await ev(() => {
    window.__calls = [];
    window.TrellisPlatform = { config: () => ({ sync: { selfhosted: { url: "https://sync.example.com" } } }), secrets: { get: async () => "tok-123" }, env: () => ({ app: true }),
      nativeFetch: async (u, init) => { if (/\/\.well-known\/trellis-server-key$/.test(String(u))) return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "Content-Type": "application/json" } }); /* an older server: no identity key, so its unsigned answers are used unpinned */ window.__calls.push([init.method, u, init.headers.Authorization]); const body = init.method === "POST" ? { email: { url: "https://sync.example.com/v1/email-in/tmail_SECRET", path: "/v1/email-in/tmail_SECRET" } } : { ok: true }; return new Response(JSON.stringify(body), { status: init.method === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } }); } };
    go("settings/integrations");
  });
  ok(await until(p, () => /Email to Trellis/.test($("#viewBody").textContent) && /sync\.example\.com/.test($("#viewBody [data-sec='emailin']").textContent)), "Settings → Integrations shows Email to Trellis for the configured server");
  await p.click('#viewBody [data-act="ei-create"]');
  ok(await until(p, () => $("#viewBody .ei-url").value === "https://sync.example.com/v1/email-in/tmail_SECRET" && window.__calls[0][0] === "POST" && /\/v1\/email-in$/.test(window.__calls[0][1]) && window.__calls[0][2] === "Bearer tok-123"), "Copy my capture URL creates the secret URL on the server and shows it: " + JSON.stringify(await ev(() => ({ u: $("#viewBody .ei-url") && $("#viewBody .ei-url").value, c: window.__calls, t: $("#viewBody [data-sec='emailin']").textContent.slice(0, 300) }))));
  ok(await ev(() => /subject is the title/.test($("#viewBody [data-sec='emailin']").textContent)), "the section explains the field mapping (subject, body, sender)");
  await p.click('#viewBody [data-act="ei-revoke"]'); await settle(p);
  await ev(() => { document.querySelector("#viewBody").innerHTML = ""; render(); }); await settle(p); // a full redraw between the presses keeps the first press
  ok(await ev(() => /Confirm/.test($('#viewBody [data-act="ei-revoke"]').textContent)), "the first press of Turn off asks to confirm, also after a redraw");
  await p.click('#viewBody [data-act="ei-revoke"]'); await settle(p);
  ok(await ev(() => window.__calls.some(c => c[0] === "DELETE") && !$("#viewBody .ei-url")), "Turn off (confirmed) revokes the URL");
  await ev(() => { delete window.TrellisPlatform; go("settings/integrations"); }); await settle(p);
  ok(await ev(() => /need a Trellis Sync Server/.test($("#viewBody [data-sec='emailin']").textContent)), "without a server the section explains what is needed");

  /* ---------- 5. Keyboard presets ---------- */
  await ev(() => go("settings/keyboard"));
  ok(await until(p, () => [...$('#viewBody select[data-k="keyPreset"]').options].map(o => o.value).join() === "standard,vim,emacs,todoist,things,superprod,vikunja,plane,mstodo"), "Settings → Keyboard offers Todoist, Things, Super Productivity, Vikunja, Plane and Microsoft To Do (js/ui-extra.js) presets");
  await p.selectOption('#viewBody select[data-k="keyPreset"]', "todoist");
  ok(await until(p, () => S.settings.keyPreset === "todoist"), "choosing a preset saves it");
  await ev(() => go("inbox")); await settle(p); await blur();
  await p.keyboard.press("?");
  ok(await until(p, () => /Todoist preset/.test($("#modalWrap").textContent) && /Schedule \(planned date\)/.test($("#modalWrap").textContent)), "the help sheet lists the active preset's keys");
  await ev(() => closeModal()); await blur();
  await p.keyboard.press("g"); await p.keyboard.press("t");
  ok(await until(p, () => S.route === "today"), "Todoist g t goes to Today");
  await ev(() => go("inbox")); await settle(p); await blur();
  const first = await ev(() => $("#viewBody .row[data-id]").dataset.id);
  await p.keyboard.press("j"); await p.keyboard.press("1");
  ok(await until(p, id => S.tasks[id].priority === 4, first), "Todoist 1 sets priority p1 on the highlighted task");
  await p.keyboard.press("e");
  ok(await until(p, id => isDoneStatus(S.tasks[id]), first), "Todoist e completes it");
  await ev(() => { S.settings.keyPreset = "vikunja"; go("inbox"); }); await settle(p); await blur();
  await p.keyboard.press("g"); await p.keyboard.press("u");
  ok(await until(p, () => S.route === "upcoming"), "Vikunja g u goes to Upcoming (beats the analytics chord)");
  await ev(() => go("inbox")); await settle(p); await blur();
  const vk = await ev(() => $("#viewBody .row[data-id]").dataset.id);
  await p.keyboard.press("j"); await p.keyboard.press("s");
  ok(await until(p, id => S.tasks[id].starred === true, vk), "Vikunja s toggles favourite");
  await p.keyboard.press("t"); await settle(p);
  ok(await ev(id => isDoneStatus(S.tasks[id]), vk), "Vikunja t marks done (the SP duration key doesn't fire)");
  await ev(() => go("inbox")); await settle(p); await blur(); await p.keyboard.press("j"); await p.keyboard.press("d");
  ok(await until(p, () => document.activeElement && document.activeElement.id === "d-due"), "Vikunja d opens the task on its due date field");
  await ev(() => { closeDrawer(); S.settings.keyPreset = "things"; go("inbox"); }); await settle(p); await blur();
  await p.keyboard.press("Alt+2");
  ok(await until(p, () => S.route === "today"), "Things Alt+2 goes to Today");
  await blur(); await p.keyboard.press("w"); await settle(p);
  ok(await ev(() => !!$("#pl-pal-q") && $("#pl-pal-q").value === "w"), "Things Type Travel: a letter opens the palette with it typed");
  await ev(() => closeModal());
  await ev(() => { S.settings.keyPreset = "superprod"; go("inbox"); }); await settle(p); await blur();
  const spT = await ev(() => { const t = createTask({ title: "SP key task", status: "next", projectId: Object.values(S.projects).find(p => p.name === "Launch v2").id }); return t.id; });
  await ev(() => go("next")); await settle(p); await blur();
  const idx = await ev(id => $$("#viewBody .row[data-id]").findIndex(r => r.dataset.id === id), spT);
  for (let i = 0; i <= idx; i++) await p.keyboard.press("j");
  await p.keyboard.press("Shift+B");
  ok(await until(p, id => S.tasks[id].backlog === true, spT), "Super Productivity Shift+B moves the task to the project backlog");
  ok(await ev(id => !$(`#viewBody .row[data-id="${id}"]`), spT), "backlog tasks leave Next");
  await ev(() => { S.settings.keyPreset = "standard"; saveSettings(); });

  /* ---------- 6. Polish ---------- */
  // backlog in Today and the project page
  await ev(id => updateTask(id, { due: today() }), spT);
  await ev(() => go("today")); await settle(p);
  ok(await ev(id => !$(`#viewBody .row[data-id="${id}"]`), spT), "a backlog task due today stays out of Today");
  await ev(id => go("project-" + S.tasks[id].projectId), spT); await ev(() => { const p = S.projects[S.route.slice(8)]; p.viewId = p.views.find(v => v.kind === "list").id; renderBody(); }); await settle(p);
  ok(await ev(id => { const g = $("#viewBody .bl-group"); return !!g && g.querySelector(`.row[data-id="${id}"]`) && g.querySelector(".bl-list").hidden; }, spT), "the project page shows a collapsed Backlog section");
  await p.click("#viewBody .bl-group .twisty"); await settle(p);
  ok(await ev(() => !$("#viewBody .bl-list").hidden), "B / the twisty opens it");
  // icons
  await p.click(".pj-head .ic-btn"); await settle(p);
  await p.click('#modalWrap .ic-pick[data-v="🏠"]');
  ok(await until(p, id => { const pid = S.tasks[id].projectId; return S.projects[pid].icon === "🏠" && /🏠/.test($(`#side .nav[data-route="project-${pid}"]`).textContent); }, spT), "a project gets an emoji icon shown in the sidebar and header");
  await ev(() => go("filter-f-quick")); await settle(p);
  await p.click(".pj-actions .ic-btn"); await settle(p); await p.fill('#modalWrap [name="icon"]', "⚡"); await p.click('#modalWrap form[data-form="icon-set"] button.primary');
  ok(await until(p, () => S.settings.filters.find(f => f.id === "f-quick").icon === "⚡" && /⚡/.test($('#side .nav[data-route="filter-f-quick"]').textContent)), "saved filters (lists) get icons too");
  // accent + tint (per device)
  await ev(() => go("settings/appearance")); await settle(p);
  await p.click('#viewBody .acc-sw[data-v="blue"]'); await settle(p);
  ok(await ev(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toUpperCase() === "#3570C6" && lpGet("accent") === "blue"), "accent colour choice applies at once and is stored per device");
  await p.click('#viewBody [data-act-change="acc-tint"]');
  ok(await until(p, () => lpGet("listTint") === true && /color-mix/.test($("#benchTheme").textContent)), "the list background tint toggles");
  await ev(() => { ACT["acc-set"](null, null, { v: "green" }); ACT["acc-tint"]({ checked: false }); });
  // weekly goal, days off, vacation
  const yd = await plus(-1), d2 = await plus(-2);
  await ev(([T, yd, d2]) => { S.settings.dailyGoal = 2; S.settings.log = { [T]: 2, [d2]: 3 }; S.settings.daysOff = [parseYmd(yd).getDay()]; S.settings.weeklyGoal = 4; saveSettings(); go("progress"); }, [T, yd, d2]); await settle(p);
  ok(await ev(() => /Goal streak\s*2/.test($("#viewBody .stats").textContent.replace(/\s+/g, " "))), "a day off neither breaks nor extends the goal streak");
  ok(await ev(() => /Weekly goal/.test($("#viewBody .pg-week").textContent) && $('#viewBody [data-act-change="pg-weekly"]').value === "4"), "Progress shows the weekly goal with its setting");
  await ev(() => { S.settings.daysOff = []; saveSettings(); renderBody(); }); await settle(p);
  ok(await ev(() => /Goal streak\s*1 /.test($("#viewBody .stats").textContent.replace(/\s+/g, " ") + " ")), "without the day off the missed day breaks the streak");
  await p.fill('#viewBody [data-act-change="pg-vac"][data-v="from"]', yd); await p.dispatchEvent('#viewBody [data-act-change="pg-vac"][data-v="from"]', "change"); await settle(p);
  await ev(() => renderBody());
  ok(await until(p, () => S.settings.vacations[0].from && /Goal streak\s*2/.test($("#viewBody .stats").textContent.replace(/\s+/g, " "))), "a vacation day pauses the streak too");
  await p.click('#viewBody [data-act-change="pg-vacmode"]');
  ok(await until(p, () => S.settings.vacationMode === true && /Day off/.test($("#viewBody .pg-week").textContent)), "vacation mode makes today a day off");
  // default project + default view
  const lv2 = await ev(() => Object.values(S.projects).find(p => p.name === "Launch v2").id);
  await ev(() => go("settings/general")); await settle(p);
  await p.selectOption('#viewBody select[data-k="defaultProjectId"]', lv2); await p.selectOption('#viewBody select[data-k="defaultView"]', "kanban"); await settle(p);
  t = await qaAdd("Order banners");
  ok(t.projectId === lv2, "quick add files tasks in the default project");
  t = await qaAdd("Call printer #Launch_plan");
  ok(t.projectId !== lv2, "a typed #project still wins over the default project");
  await ev(id => go("project-" + id), lv2);
  ok(await until(p, () => { const p = S.projects[S.route.slice(8)]; return p.views.find(v => v.id === p.viewId).kind === "kanban"; }), "projects open in the default view");
  await ev(() => { S.settings.defaultProjectId = null; S.settings.defaultView = null; saveSettings(); });
  // bucket count setting
  ok(await ev(() => $$("#viewBody .kb-count").length === 0), "kanban counts are hidden when 'Always show bucket count' is off");
  await ev(() => { S.settings.alwaysShowBucketCount = true; renderBody(); });
  ok(await until(p, () => $$("#viewBody .kb-count").length > 0), "and shown when it is on (the || true bug is fixed)");
  // Upcoming custom range
  await ev(() => go("upcoming")); await settle(p);
  const r1 = await plus(40), r2 = await plus(42);
  await p.fill('#viewBody [data-act-change="up-range"][data-v="from"]', r1); await p.dispatchEvent('#viewBody [data-act-change="up-range"][data-v="from"]', "change"); await settle(p);
  await p.fill('#viewBody [data-act-change="up-range"][data-v="to"]', r2); await p.dispatchEvent('#viewBody [data-act-change="up-range"][data-v="to"]', "change"); await settle(p);
  await ev(([r1]) => createTask({ title: "Far away task", status: "next", due: addDays(r1, 1) }), [r1]); await settle(p);
  ok(await ev(() => /Far away task/.test($("#viewBody").textContent) && !!$('#viewBody [data-act="up-range-clear"]')), "Upcoming takes a custom start and end date");
  await p.click('#viewBody [data-act="up-days"][data-v="7"]'); await settle(p);
  ok(await ev(() => !S.ui.upcoming.from && !/Far away task/.test($("#viewBody").textContent)), "a preset clears the custom range");
  // include-nulls default
  await ev(() => { S.search = "priority >= 3 && done = false"; ACT["save-search"](); }); await settle(p);
  ok(await ev(() => { const f = S.settings.filters[S.settings.filters.length - 1]; return f.query === "priority >= 3 && done = false" && !f.includeNulls; }), "a Vikunja-dialect filter saved from search starts with 'include tasks without a value' off (Plane audit bug 3)");
  await ev(() => { S.search = "@home"; ACT["save-search"](); }); await settle(p);
  ok(await ev(() => S.settings.filters[S.settings.filters.length - 1].includeNulls === undefined), "other dialects are left alone");
  await ev(() => closeModal());
  // habits
  await ev(() => go("habits")); await settle(p);
  await ev(() => ACT["sp-c-new"]()); await settle(p);
  await p.fill('#modalWrap [name="title"]', "Water"); await p.fill('#modalWrap [name="streakMin"]', "8"); await p.fill('#modalWrap [name="unit"]', "glasses"); await p.fill('#modalWrap [name="remindAt"]', "09:30");
  const wdT = await ev(() => new Date().getDay());
  for (const d of [0, 1, 2, 3, 4, 5, 6]) { const box = `#modalWrap [name="wd${d}"]`; const want = d !== wdT; if ((await p.isChecked(box)) !== want) await p.click(box); }
  await p.click("#modalWrap button.primary"); await settle(p);
  const hc = await ev(() => S.settings.counters.find(c => c.title === "Water"));
  ok(hc.unit === "glasses" && hc.remindAt === "09:30" && !hc.streakWeekDays.includes(new Date().getDay()), "habits take a goal unit, a reminder time and scheduled weekdays");
  ok(await ev(() => /of 8 glasses today/.test($("#viewBody").textContent) && /Not scheduled today/.test($("#viewBody").textContent)), "the habit card shows the goal with its unit and whether it's scheduled today");
  await ev(id => { const c = S.settings.counters.find(x => x.id === id); c.streakWeekDays = [0, 1, 2, 3, 4, 5, 6]; saveSettings(); }, hc.id); await settle(p);
  await ev(() => { window.__toasts = []; const o = toast; window.toast = (m, u) => { window.__toasts.push(m); return o(m, u); }; const d = new Date(); d.setHours(9, 31, 0, 0); spHabitReminders(d); spHabitReminders(d); });
  ok(await ev(() => window.__toasts.filter(m => /Habit reminder: Water/.test(m)).length === 1), "a clock-time habit reminder fires once per scheduled day");
  await p.click(`#viewBody [data-act="sp-c-note"][data-v="${hc.id}"]`); await settle(p);
  await p.fill('#modalWrap [name="note"]', "Felt great"); await p.click("#modalWrap button.primary");
  ok(await until(p, () => /Felt great/.test($("#viewBody").textContent)), "a note can be logged for the day");
  // planned date in My Day and the Calendar
  const plId = await ev(() => createTask({ title: "Planned thing", status: "next", planned: today(), due: addDays(today(), 5) }).id);
  await ev(() => go("myday")); await settle(p);
  ok(await ev(id => !!$(`#viewBody .row[data-id="${id}"]`), plId), "My Day includes tasks planned for today");
  await ev(() => { S.ui.calMode = "month"; S.ui.calDay = today(); go("calendar"); }); await settle(p);
  ok(await ev(id => !!document.querySelector(`.tc-chip.planned[data-id="${id}"]`) && !!document.querySelector(`.tc-chip:not(.planned)[data-id="${id}"]`), plId), "the Calendar shows a planned marker distinct from the due chip");
  // hover preview
  const hid = await ev(() => createTask({ title: "Hover me", status: "next", notes: "First line\nSecond line\nThird line\nFourth line", tags: ["travel"] }).id);
  await ev(() => go("next")); await settle(p);
  await p.hover(`#viewBody .row[data-id="${hid}"] .row-title`); await wait(700);  ok(await ev(() => { const h = $("#hoverPrev"); return h && !h.hidden && /Hover me/.test(h.textContent) && /Third line/.test(h.textContent) && !/Fourth line/.test(h.textContent) && /#travel/.test(h.textContent); }), "hovering a row for 500 ms shows a preview: title, first notes lines and meta");
  await p.mouse.move(5, 5); await p.mouse.down(); await p.mouse.up();
  ok(await until(p, () => $("#hoverPrev").hidden), "the preview hides again");

  /* ---------- phone width: new pages don't scroll sideways ---------- */
  await p.setViewportSize({ width: 400, height: 800 });
  for (const r of ["templates", "progress", "upcoming", "habits", "settings/integrations"]) { await ev(r => go(r), r); await settle(p); ok(await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no horizontal scroll at 400px on ${r}`); }

  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
