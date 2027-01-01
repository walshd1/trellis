/* Settings → Choose how Trellis works (js/settings/choices.js) and the choice keys it adds, ids CHO-xx.
   Run: node app/test/choices.smoke.js   (ONLY=CHO-03 runs one)
   CHO-01..07: the screen (renders, filter, change → saved → behaviour, reset, preset confirm step, 400 px, keyboard,
   search, German). CHO-K*: each new key switches its behaviour and its unset default is today's behaviour. CHO-S*: sync
   group, shapes, shared spaces. CHO-F*: the fixes made on the way. */
"use strict";
const { browserType: chromium, buildSkip, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const { lazyIdle } = require("./wait-lib");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  if (buildSkip(id)) return; // against a build (TRELLIS_APP_DIR): checks only the plain page can pass
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 900 }, locale: "en-US", colorScheme: o.scheme || "light" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    const openChoices = async () => { await go("settings/choices"); await p.waitForFunction(() => document.querySelectorAll(".cho-row").length > 40, null, { timeout: 10000 }); await lazyIdle(p); }; // (and its lazy redraws are over: CHO-03)
    await fn({ p, ctx, ev, wait, ok, go, openChoices });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  /* ---------- the screen ---------- */
  await T("CHO-01", async ({ ev, ok, openChoices }) => {
    await openChoices();
    const r = await ev(() => ({ nav: !!document.querySelector('.st-cats [data-route="settings/choices"]'), h2: document.querySelector(".st-pane h2").textContent, rows: document.querySelectorAll(".cho-row").length,
      areas: [...document.querySelectorAll(".cho-area h4")].map(h => h.textContent), labelled: [...document.querySelectorAll(".cho-row")].every(r => r.querySelector(".cho-l") && r.querySelector(".cho-ctl select, .cho-ctl input, .cho-ctl button")),
      forOk: [...document.querySelectorAll(".cho-row label.cho-l")].every(l => !l.htmlFor || document.getElementById(l.htmlFor)),
      tools: document.querySelector('[data-cho="C24"] .cho-tools').textContent, shared: document.querySelector('[data-cho="C38"] .cho-foot').textContent, device: document.querySelector('[data-cho="C32"] .cho-foot').textContent,
      resets: document.querySelectorAll(".cho-reset").length, filter: !!document.getElementById("cho-q"), raw: /\bcho\.[a-zA-Z]/.test(document.querySelector(".st-pane").textContent) }));
    ok(r.nav && r.h2 === "Choose how Trellis works", "a Settings category of its own: " + r.h2);
    ok(r.rows >= 50 && r.labelled && r.forOk, `${r.rows} rows, each with a label and a control`);
    ok(r.areas.length >= 9 && r.areas.includes("Repeats") && r.areas.includes("Tasks and dates"), "grouped by area: " + r.areas.join(" · "));
    ok(/Todoist/.test(r.tools) && /Things/.test(r.tools) && /Taskwarrior/.test(r.tools), "each row says which tools work each way: " + r.tools.slice(0, 80));
    ok(/shared in a space/.test(r.shared) && /This device only/.test(r.device), "record-level choices say they are shared with the space; device-only ones say so");
    ok(r.resets === 0 && r.filter && !r.raw, "nothing differs from the default on a fresh app (no Reset links); a filter box; no raw string keys");
  });

  await T("CHO-02", async ({ p, ev, ok, openChoices }) => {
    await openChoices();
    const vis = () => ev(() => [...document.querySelectorAll(".cho-row")].filter(r => !r.hidden && !r.closest(".cho-area").hidden).map(r => r.dataset.cho));
    await p.fill("#cho-q", "ctrl+z"); await settle(p);
    ok(JSON.stringify(await vis()) === JSON.stringify(["C66"]), "the filter keeps the matching row: " + (await vis()).join(","));
    await p.fill("#cho-q", "taskwarrior"); await settle(p);
    const tw = await vis(); ok(tw.includes("C66") && tw.includes("C48") && tw.length < 15, "tool names filter too: " + tw.join(","));
    await p.fill("#cho-q", "zzqqx"); await settle(p);
    ok((await vis()).length === 0 && await ev(() => !document.querySelector(".cho-none").hidden), "no match: rows hidden and a message shown");
    await p.fill("#cho-q", ""); await settle(p);
    ok((await vis()).length >= 50, "an empty filter shows every row");
  });

  await T("CHO-03", async ({ p, ev, ok, wait, openChoices }) => {
    await openChoices();
    const parse = () => ev(() => { const r = QuickAdd.parse("Call Ana friday", qaOpts()); return [r.due || null, r.planned || null]; });
    const before = await parse();
    ok(before[0] && !before[1], "today: a plain date in the default (Mindwtr) style is the due date");
    await p.selectOption("#cho-C03", JSON.stringify("planned")); // (the save below is waited for; the row redraws with Reset)
    await p.waitForFunction(() => { const o = JSON.parse(localStorage.getItem("trellis-tasks-v1") || "{}"); return !!(o.settings && o.settings.plainDateMeans === "planned"); }, null, { timeout: 5000 }).catch(() => {}); // the save is debounced
    ok(await ev(() => S.settings.plainDateMeans === "planned" && (JSON.parse(localStorage.getItem("trellis-tasks-v1") || "{}").settings || {}).plainDateMeans === "planned"), "the choice is saved as plainDateMeans");
    const after = await parse(); ok(!after[0] && after[1] === before[0], "behaviour changes: the same text now sets the planned date " + after[1]);
    ok(await ev(() => plainDateField() === "planned" && plainDateField(1) === "planned"), "the drawer's Type a date, voice capture and Suggested days follow it");
    await p.waitForFunction(() => !!document.querySelector('[data-cho="C03"] .cho-reset'), null, { timeout: 5000 }).catch(() => {});
    ok(await ev(() => !!document.querySelector('[data-cho="C03"] .cho-reset')), "a changed row shows Reset to default");
    await p.click('[data-cho="C03"] .cho-reset');
    await p.waitForFunction(() => !("plainDateMeans" in S.settings) && !document.querySelector('[data-cho="C03"] .cho-reset'), null, { timeout: 5000 }).catch(() => {}); // the row is drawn again
    ok(await ev(() => !("plainDateMeans" in S.settings) && !document.querySelector('[data-cho="C03"] .cho-reset')), "reset removes the key (the old rule applies again)");
    ok(JSON.stringify(await parse()) === JSON.stringify(before), "and the behaviour is today's again");
    // a switch row
    await p.click("#cho-C14"); await p.waitForFunction(() => S.settings.myDayCarryOver === true, null, { timeout: 5000 }).catch(() => {});
    ok(await ev(() => S.settings.myDayCarryOver === true), "a switch row writes its key");
  });

  await T("CHO-04", async ({ p, ev, ok, openChoices }) => {
    await openChoices();
    await p.selectOption("#cho-tool", "todoist"); await settle(p);
    await p.click('[data-act="cho-offer"]'); await settle(p);
    const offer = await ev(() => ({ title: document.querySelector(".cho-offer h2").textContent, ids: [...document.querySelectorAll("[data-cho-pick]")].map(x => x.dataset.choPick) }));
    ok(offer.title === "Work like Todoist" && offer.ids.includes("C01") && offer.ids.includes("C24") && offer.ids.includes("C31"), "Start from a tool lists what would change: " + offer.ids.join(","));
    ok(await ev(() => S.settings.quickAddMode === "mindwtr" && (S.settings.editorLayout || {}).mode !== "popup"), "nothing changes before the confirm step");
    await p.uncheck('[data-cho-pick="C31"]');
    await p.click('[data-act="cho-apply"]'); await settle(p);
    ok(await ev(() => S.settings.quickAddMode === "todoist" && parentCompleteMode() === "complete" && S.settings.completeSubtasks === true), "Apply sets the ticked choices (the old Complete subtasks switch agrees)");
    ok(await ev(() => ((S.settings.editorLayout || {}).mode || "panel") === "panel"), "an unticked choice is kept");
    // the look-and-feel preset offers its detail pane instead of setting it, with a link to every choice of that tool
    await ev(() => { go("settings/appearance"); }); await settle(p);
    await p.click('[data-sec="lf-look"] input[value="things"]', { force: true }); await settle(p);
    const lf = await ev(() => ({ editor: (S.settings.editorLayout || {}).mode || "panel", offer: (document.querySelector(".lf-offer") || {}).textContent || "" }));
    ok(lf.editor === "panel" && /task details as “In-row”/.test(lf.offer) && /All Things-style choices/.test(lf.offer), "picking the Things look asks before changing the detail pane: " + lf.offer.slice(0, 90));
    await p.click('.lf-offer [data-v="detail"]'); await settle(p);
    ok(await ev(() => S.settings.editorLayout.mode === "inrow"), "Task details only applies it");
    // a key preset offers what it used to switch on by itself
    await ev(() => { go("settings/keyboard"); }); await settle(p);
    await p.selectOption('select[data-k="keyPreset"]', "mstodo"); await settle(p);
    ok(await ev(() => document.getElementById("modalWrap").hidden && /Work like Microsoft To Do/.test(document.getElementById("toasts").textContent)), "a key preset shows a notice (the keyboard stays free) …");
    await ev(() => [...document.querySelectorAll("#toasts .ol-toast button")].pop().click()); await settle(p);
    const kp = await ev(() => ({ ids: [...document.querySelectorAll("[data-cho-pick]")].map(x => x.dataset.choPick), del: S.settings.confirmDelete }));
    ok(kp.ids.join() === "C28,C76" && kp.del !== true, "… whose button opens the confirm step with Confirm before deleting and the completion sound (R10P), still off");
    await p.click('[data-act="cho-apply"]'); await settle(p);
    ok(await ev(() => S.settings.confirmDelete === true), "applied once confirmed");
  });

  for (const scheme of ["light", "dark"]) {
    await T("CHO-05-" + scheme, async ({ ev, ok, openChoices }) => {
      await openChoices();
      const r = await ev(() => { const de = document.documentElement; const pane = document.querySelector(".st-pane"); const wide = [...document.querySelectorAll(".cho-row")].filter(x => x.getBoundingClientRect().right > innerWidth + 1).length;
        const c = getComputedStyle(document.querySelector(".cho-l")).color, bg = getComputedStyle(document.body).backgroundColor; return { sw: de.scrollWidth, cw: de.clientWidth, wide, pane: !!pane, c, bg }; });
      ok(r.pane && r.sw <= r.cw + 1 && r.wide === 0, `400 px: no horizontal scroll (${r.sw}/${r.cw}), every row fits`);
      ok(r.c !== r.bg, `${scheme}: text ${r.c} on ${r.bg}`);
    }, { width: 400, scheme });
  }

  await T("CHO-06", async ({ p, ev, ok, go, openChoices }) => {
    await openChoices();
    await p.focus("#cho-q"); await p.keyboard.press("Tab");
    ok(await ev(() => document.activeElement && document.activeElement.closest(".cho-area, .cho-pre") !== null || document.activeElement.id === "cho-C01"), "Tab moves from the filter into the rows");
    await p.focus("#cho-C66"); await p.keyboard.press("ArrowDown"); await settle(p);
    ok(await ev(() => S.settings.undoModel === "last"), "a select changes from the keyboard");
    // Settings search finds a choice and jumps to it
    await go("settings/general"); await settle(p);
    await ev(() => W10U.buildIndex(true)); await settle(p);
    const hits = await ev(() => W10U.searchSettings("Ctrl+Z undoes", 5).map(e => e.cat + "|" + e.sec + "|" + e.text));
    ok(hits.some(h => h.startsWith("choices|cho|")), "Settings search finds the row: " + hits.join(" ; "));
  });

  await T("CHO-07", async ({ p, ev, ok, openChoices }) => {
    await ev(() => { S.settings.language = "de"; saveSettings(); render(); }); await settle(p);
    await openChoices(); await settle(p);
    const r = await ev(() => ({ h2: document.querySelector(".st-pane h2").textContent, c24: document.querySelector('[data-cho="C24"] .cho-l').textContent, c06: document.querySelector('[data-cho="C06"] .cho-l').textContent, raw: /\bcho\.[a-zA-Z]/.test(document.querySelector(".st-pane").textContent) }));
    ok(r.h2 === "Wähle, wie Trellis arbeitet" && /Unteraufgaben/.test(r.c24) && !/Detect natural dates/.test(r.c06) && !r.raw, `German: ${r.h2} · ${r.c24} · ${r.c06}`);
  });

  /* ---------- each new key: unset = today's behaviour; set = the other way ---------- */
  await T("CHO-K01", async ({ ev, ok }) => {
    const r = await ev(() => { const p = createProject({ name: "work" }); const a = createTask({ title: "tagged", tags: ["work"], status: "next" }); const b = createTask({ title: "in project", projectId: p.id, status: "next" });
      const hit = () => { const f = compileFilter("#work"); return [a, b].filter(t => f.test(S.tasks[t.id])).map(t => t.title).join(); };
      const def = hit(); S.settings.filterDialect = "todoist"; const td = hit(); S.settings.quickAddMode = "todoist"; delete S.settings.filterDialect; const follow = hit(); return { def, td, follow }; });
    ok(r.def === "tagged", "filterDialect unset in the Mindwtr style: #work is a tag (today)");
    ok(r.td === "in project" && r.follow === "in project", "filterDialect todoist: #work is a project, without changing the quick-add syntax; unset follows quick add");
  });

  await T("CHO-K02", async ({ ev, ok }) => {
    const r = await ev(() => { const P = () => { const x = QuickAdd.parse(S.settings.quickAddMode === "superprod" ? "x @friday" : "x friday", qaOpts()); return x.planned ? "planned" : x.due ? "due" : "none"; }; const out = {};
      for (const m of ["mindwtr", "todoist", "superprod", "vikunja"]) { S.settings.quickAddMode = m; out[m] = [P(), plainDateField(), plainDateField(1)].join("/"); }
      S.settings.quickAddMode = "mindwtr"; S.settings.keyPreset = "things"; out.things = [P(), plainDateField(), plainDateField(1)].join("/");
      S.settings.plainDateMeans = "due"; S.settings.quickAddMode = "todoist"; out.due = [P(), plainDateField(), plainDateField(1)].join("/");
      S.settings.plainDateMeans = "planned"; S.settings.quickAddMode = "mindwtr"; S.settings.keyPreset = "standard"; out.planned = [P(), plainDateField(), plainDateField(1)].join("/"); return out; });
    ok(r.mindwtr === "due/due/due" && r.todoist === "planned/planned/planned" && r.superprod === "planned/due/planned" && r.vikunja === "due/due/due" && r.things === "due/due/planned",
      "unset: each of the four sites keeps its old rule (quick add / drawer and voice / Suggested days): " + JSON.stringify(r));
    ok(r.due === "due/due/due" && r.planned === "planned/planned/planned", "set: one key decides at every site");
  });

  await T("CHO-K03", async ({ ev, ok }) => {
    const r = await ev(() => { const P = t => QuickAdd.parse(t, qaOpts()).recurrence; const out = {};
      S.settings.quickAddMode = "vikunja"; out.vik = P("x every week").strategy; out.vikAfter = P("x every week after completion").strategy;
      S.settings.quickAddMode = "mindwtr"; out.mw = P("x every week").strategy;
      S.settings.defaultRepeatStrategy = "strict"; S.settings.quickAddMode = "vikunja"; out.vikStrict = P("x every week").strategy;
      S.settings.defaultRepeatStrategy = "fluid"; S.settings.quickAddMode = "mindwtr"; out.fluid = (P("x every week") || {}).strategy;
      out.menu = QuickAdd.repeatDefaults({ freq: "week", interval: 1, strategy: "strict" }, S.settings).strategy; return out; });
    ok(r.vik === "exact" && r.vikAfter === "fluid" && r.mw === "strict", "unset: strict, and the Vikunja style still adds the interval (today)");
    ok(r.vikStrict === "strict", "an explicit choice: the Vikunja style no longer switches the strategy by itself");
    ok(r.fluid === "fluid" && r.menu === "fluid", "the default reaches quick add and the repeat menu's rules");
  });

  await T("CHO-K04", async ({ ev, ok }) => {
    const r = await ev(() => { const P = () => QuickAdd.parse("x every week", qaOpts()).recurrence; const a = P().mode || "copy"; S.settings.defaultRepeatMode = "inPlace"; const b = P().mode;
      S.settings.defaultRepeatMode = "byDate"; const c = P().mode; S.settings.defaultRepeatStrategy = "fluid"; const d = P().mode || "copy"; return { a, b, c, d }; });
    ok(r.a === "copy", "unset: a done copy and the next one (today)");
    ok(r.b === "inPlace" && r.c === "byDate" && r.d === "copy", "set: new repeats get the mode (byDate only on a fixed schedule)");
  });

  await T("CHO-K05", async ({ p, ev, ok, wait }) => {
    const mk = () => ev(() => { const p = createProject({ name: "Proj " + Math.random() }); const t = createTask({ title: "only step", projectId: p.id, status: "next" }); go("project-" + p.id); return t.id; });
    // The prompt is scheduled on a setTimeout (core-tasks afterProjectStepDone, 350 ms). Drive the installed fake clock
    // past it rather than waiting real wall-clock time: the realistic clock's auto-advance lags under WebKit on CI load,
    // so a fixed wait flaked there while runFor fires the timer deterministically on every engine.
    const finish = async id => { await ev(i => { closeModal(); completeTask(i); }, id); await p.clock.runFor(400); await settle(p); return ev(() => ({ modal: !document.getElementById("modalWrap").hidden && !!document.getElementById("flNap"), toast: [...document.querySelectorAll("#toasts .toast")].map(x => x.textContent).join(" | ") })); };
    const a = await finish(await mk());
    ok(a.modal, "unset: the next-action question opens as a dialog (today)");
    await ev(() => { S.settings.nextActionPrompt = "toast"; }); const b = await finish(await mk());
    ok(!b.modal && /no next action left/.test(b.toast), "toast: a notice with a button instead: " + b.toast.slice(-80));
    await ev(() => { document.querySelector("#toasts .ol-toast button").click(); }); await wait(200);
    ok(await ev(() => !!document.getElementById("flNap")), "its button opens the question");
    await ev(() => { S.settings.nextActionPrompt = "off"; document.getElementById("toasts").innerHTML = ""; }); const c = await finish(await mk());
    ok(!c.modal && !/no next action/.test(c.toast), "off: nothing");
  });

  await T("CHO-K06", async ({ p, ev, ok }) => {
    const nav = () => ev(() => ["focus", "myday", "today"].filter(r => document.querySelector(`#side .nav[data-route="${r}"]`)).join());
    const a = await nav(); await ev(() => { S.settings.todayModel = "today"; renderSide(); }); await settle(p); const b = await nav();
    await ev(() => { S.settings.todayModel = "myday"; renderSide(); }); await settle(p); const c = await nav();
    ok(a === "focus,myday,today", "unset: Focus, My Day and Today all in the sidebar (today)");
    ok(b === "today" && c === "myday", "set: only the chosen today list: " + b + " / " + c);
  });

  await T("CHO-K07", async ({ ev, ok }) => {
    const r = await ev(() => { const y = addDays(today(), -1); const t = createTask({ title: "carry", status: "next" }); updateTask(t.id, { myDay: y }); sweep(); const a = S.tasks[t.id].myDay;
      S.settings.myDayCarryOver = true; sweep(); return { a, b: S.tasks[t.id].myDay, y, T: today() }; });
    ok(r.a === r.y, "unset: yesterday's My Day stays yesterday's (My Day empties each day, today)");
    ok(r.b === r.T, "on: open My Day tasks carry over to today");
  });

  await T("CHO-K08", async ({ p, ev, ok }) => {
    const run = mode => ev(m => { if (m) S.settings.parentComplete = m; else delete S.settings.parentComplete; document.getElementById("toasts").innerHTML = "";
      const p = createTask({ title: "parent " + m, status: "next" }); const k = createTask({ title: "kid " + m, status: "next" }); relateTasks(p.id, k.id, "subtask"); completeTask(p.id);
      return { kid: S.tasks[k.id].status, toast: [...document.querySelectorAll("#toasts .ol-toast")].map(x => x.textContent).join() }; }, mode);
    const a = await run(null); ok(a.kid === "next" && /still open/.test(a.toast), "unset: the subtasks stay open and a notice offers to complete them (today)");
    const b = await run("complete"); ok(b.kid === "done", "complete: the subtasks are completed too");
    const c = await run("leave"); ok(c.kid === "next" && !/still open/.test(c.toast), "leave: no notice, subtasks open");
    const d = await ev(() => { delete S.settings.parentComplete; S.settings.completeSubtasks = true; return parentCompleteMode(); }); ok(d === "complete", "the older Complete subtasks switch still works");
    await settle(p);
  });

  await T("CHO-K09", async ({ ev, ok }) => {
    const r = await ev(() => { const a = createProject({ name: "A" }).flow; S.settings.defaultProjectFlow = "seq-all"; const b = createProject({ name: "B" }).flow; const c = createProject({ name: "C", flow: "parallel" }).flow; return { a, b, c }; });
    ok(r.a === "parallel" && r.b === "seq-all" && r.c === "parallel", "new projects: parallel (today), sequential when chosen; an explicit flow wins");
  });

  await T("CHO-K10", async ({ p, ev, ok }) => {
    const order = () => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => S.tasks[r.dataset.id].title).filter(x => /^o[0-9]/.test(x)).join());
    await ev(() => { const a = createTask({ title: "o1 low", status: "next", priority: 1 }), b = createTask({ title: "o2 high", status: "next", priority: 4 });
      // hand-made order: low first
      updateTask(a.id, { pos: { "r:next": 0 } }); updateTask(b.id, { pos: { "r:next": 1 } }); go("next"); }); await settle(p);
    const a = await order(); await ev(() => { S.settings.listOrder = "smart"; render(); }); await settle(p); const b = await order();
    ok(a === "o1 low,o2 high", "unset: the hand-made order wins over priority (today): " + a);
    ok(b === "o2 high,o1 low", "smart: priority, then due date (no hand-made order): " + b);
    ok(await ev(() => { S.settings.listOrder = "due"; return viewSort("next") === "due" && (lpSet("sort:next", "title"), viewSort("next") === "title"); }), "due / priority / urgency set the default sort; a list's own sort still wins");
  });

  await T("CHO-K11", async ({ p, ev, ok }) => {
    await ev(() => { const a = createTask({ title: "f1 first", status: "next", priority: 4 }); const b = createTask({ title: "f2 pinned", status: "next", priority: 0 }); updateTask(b.id, { pinned: true }); go("next"); }); await settle(p);
    const first = () => ev(() => { const r = [...document.querySelectorAll("#viewBody .row[data-id]")].map(x => S.tasks[x.dataset.id].title).filter(x => /^f[0-9]/.test(x)); return r[0]; });
    const a = await first(); await ev(() => { S.settings.floatToTop = "none"; render(); }); await settle(p); const b = await first();
    ok(a === "f2 pinned" && b === "f1 first", "unset: pinned tasks float (today); “Nothing” leaves them in place");
    ok(await ev(async () => { await lzJS("settings/choices"); S.settings.starredTop = true; return Choices.get("C48b"); }) === "both", "the Starred tasks switch reads as “Pinned and starred”");
  });

  await T("CHO-K12", async ({ p, ev, ok }) => {
    const got = async () => ev(async () => { const calls = []; const o = Engine.staleItems; Engine.staleItems = function (...a) { calls.push(a[3]); return o.apply(this, a); }; go("review-home"); await new Promise(r => setTimeout(r, 300)); Engine.staleItems = o; go("inbox"); return calls[0]; });
    const a = await got(); await ev(() => { S.settings.staleDays = 5; }); const b = await got();
    ok(a === 14 && b === 5, `the weekly review's stale cut-off: 14 days (today), then the chosen ${b}`);
    await settle(p);
  });

  await T("CHO-K13", async ({ p, ev, ok }) => {
    const sub = () => ev(async () => { const p = AFP.create({ title: "Parent " + Math.random() }); ACT["afp-sub"](null, null, { v: p.id }); for (const end = Date.now() + 8000; !AFP.get(p.id).body && Date.now() < end;) await new Promise(r => requestAnimationFrame(r)); return AFP.get(p.id).body; });
    const a = await sub(); await ev(() => { S.settings.linkStyle = "title"; }); const b = await sub();
    ok(/\[\[page:[^|\]]+\|/.test(a), "unset: the app inserts [[page:id|Title]] links (today): " + a.trim().slice(0, 50));
    ok(/^\s*\[\[[^:|\]]+\]\]\s*$/.test(b.split("\n").filter(Boolean).pop()), "title: it inserts [[Title]]: " + b.trim().slice(0, 50));
    await settle(p);
  });

  await T("CHO-K14", async ({ ev, ok }) => {
    const r = await ev(() => { const t = createTask({ title: "undo probe", status: "next" }); updateTask(t.id, { title: "changed" }); const a = typeof S.lastUndo; S.settings.undoModel = "last"; S.lastUndo = null; const b = S.lastUndo; return { a, b }; });
    ok(r.a === "function", "unset: Ctrl+Z steps back through the history even without a notice (today)");
    ok(r.b === null, "last: only a notice's Undo is there");
  });

  /* ---------- per user, not shared ---------- */
  await T("CHO-S1", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { const g = TrellisSync.SYNC_GROUPS.find(x => x.id === "choices"); const keys = ["plainDateMeans", "listOrder", "undoModel", "keyPreset", "confirmDelete", "plannedOverdue", "completeSubtasks", "keepTrackingOnDone", "logbookMove", "lookFeel"];
      return { on: g && g.on, all: keys.every(k => g.keys.includes(k) && TrellisSync.SYNC_KEYS.includes(k)), skipped: TrellisSync.skippedKeys({}).some(k => g.keys.includes(k)), off: TrellisSync.skippedKeys({ choices: false }).includes("plainDateMeans"),
        ws: g.keys.filter(k => W5BUI.PREF_KEYS.includes(k)), others: ["gtd", "appearance", "calendar"].map(id => TrellisSync.SYNC_GROUPS.find(x => x.id === id).on).join() }; });
    ok(r.on && r.all && !r.skipped && r.off, "a \"choices\" sync group, on by default, carries the personal keys (keyPreset, confirmDelete … and the new ones)");
    ok(r.ws.length === 0 && r.others === "false,false,false", "choices are not workspace-overridable; the gtd/appearance/calendar groups are unchanged");
    await go("settings/sync"); await settle(p);
    ok(await ev(() => !!document.querySelector('[data-act-change="ox-sync-group"][data-v="choices"]')), "Settings → Sync → Choose which settings sync lists it");
  });

  await T("CHO-S2", async ({ ev, ok, openChoices }) => {
    await openChoices();
    const s = await ev(() => Choices.shapes());
    ok(s.plainDateMeans.type === "enum" && s.plainDateMeans.options.join() === ",due,planned" && s.staleDays.type === "int" && s.staleDays.min === 1 && s.staleDays.max === 90, "Choices.shapes(): type and options / min-max per key");
    ok(s.confirmDelete.type === "bool" && s["editorLayout.mode"].type === "enum" && s["lp:f2Mode"].scope === "device" && s.keyPreset.options.includes("mstodo"), Object.keys(s).length + " keys, device ones marked");
  });

  await T("CHO-S3", async ({ ev, ok }) => {
    const r = await ev(() => { const ws = "sp" + "A".repeat(22); TrellisStorage.meta.set("spaces", { on: true, list: { [ws]: { status: "active", role: "owner", name: "Team" } } });
      S.settings.workspaces = (S.settings.workspaces || []).concat([{ id: ws, name: "Team", space: { id: "A".repeat(22) } }]); saveSettings();
      const old = Date.now() - 3 * 864e5, y = addDays(today(), -1); const u = createTask({ title: "mine", status: "next" }); const d = createTask({ title: "mine due", status: "next", due: today() });
      inAllWorkspaces(() => { Store.put("tasks", Object.assign({}, S.tasks[u.id], { id: "shr1", title: "shared done", workspaceId: ws, status: "done", completedAt: old }));
        Store.put("tasks", Object.assign({}, S.tasks[u.id], { id: "shr2", title: "shared due", workspaceId: ws, status: "next", due: today(), myDay: null }));
        Store.put("tasks", Object.assign({}, S.tasks[u.id], { id: "shr3", title: "shared my day", workspaceId: ws, status: "next", myDay: y }));
        Store.put("tasks", Object.assign({}, S.tasks[u.id], { id: "shr4", title: "shared old done", workspaceId: ws, status: "done", completedAt: Date.now() - 8 * 864e5 }));
        Store.put("tasks", Object.assign({}, S.tasks[u.id], { status: "done", completedAt: old })); });
      Object.assign(S.settings, { autoArchiveDays: 1, autoMyDay: true, myDayCarryOver: true }); sweep(); let out;
      inAllWorkspaces(() => { out = { mine: S.tasks[u.id].status, shared: S.tasks.shr1.status, mineDue: S.tasks[d.id].myDay === today(), sharedDue: S.tasks.shr2.myDay || null, sharedCarry: !S.tasks.shr3.myDay, mineVs: [VS(S.tasks.shr2, "myDay"), VS(S.tasks.shr3, "myDay")], sharedDefault: S.tasks.shr4.status, today: today() }; });
      return out; });
    ok(r.mine === "archived" && r.shared === "done", "my 1-day auto-archive acts on my own tasks, not on a shared space's");
    ok(r.sharedDefault === "archived", "a shared space's tasks follow the app defaults instead (archived after 7 days)");
    // C68: on shared tasks they act on this member's own My Day (settings.memberView), never on the record
    ok(r.mineDue && !r.sharedDue && r.sharedCarry && r.mineVs.every(v => v === r.today), "auto-add to My Day and carry-over write a shared task's My Day to this member's own view only: " + JSON.stringify(r));
  });

  /* ---------- fixes ---------- */
  await T("CHO-F1", async ({ ev, ok }) => {
    const r = await ev(() => { const o = {}; for (const w of [1, 0, 6]) { S.settings.weekStart = w; o[w] = [calWeekStart(), parseYmd(calStartOfWeek("2026-11-18")).getDay()]; } return o; });
    ok(r[6][0] === 6 && r[6][1] === 6 && r[0][1] === 0 && r[1][1] === 1, "calWeekStart(): Saturday is Saturday (was Monday): " + JSON.stringify(r));
  });
  await T("CHO-F2", async ({ p, ev, ok, go }) => {
    await go("settings/quickadd");
    ok(await ev(() => !!document.querySelector('input[name="flQaMode"][value="superprod"]')), "Settings → Quick add offers the Super Productivity syntax");
    await p.click('input[name="flQaMode"][value="superprod"]', { force: true }); await settle(p);
    ok(await ev(() => S.settings.quickAddMode === "superprod"), "and picking it sets quickAddMode");
  });
  await T("CHO-F3", async ({ ev, ok }) => {
    // the Settings page is the "settingspage" Lazy group (js/settings/settings-page.js): loaded first, so go() draws it at once
    const bad = await ev(async () => { await Lazy.load("settingspage"); go("settings"); const cats = [...document.querySelectorAll(".st-cats [data-route]")].map(b => b.dataset.route.split("/")[1]); return Object.entries(SETTINGS_CATEGORY_OF).filter(([, c]) => c && !cats.includes(c)).map(([k, c]) => k + "→" + c); });
    ok(bad.length === 0, "every section's Settings category exists (dxe-diagrams was “editor”): " + bad.join(","));
    ok(await ev(() => SETTINGS_CATEGORY_OF["dxe-diagrams"] === "integrations" && SETTINGS_CATEGORY_OF["w9d-track"] === "time"), "Diagrams under Integrations; the tracked-task section under Time");
  });
  await T("CHO-F4", async ({ ev, ok }) => {
    const contract = fs.readFileSync(path.join(__dirname, "..", "CONTRACT.md"), "utf8");
    ok(await ev(() => { const t = createTask({ title: "bye", status: "next" }); trashTask(t.id); return defaultSettings().confirmDelete === false && !!S.tasks[t.id].deletedAt; }), "confirmDelete: off unless chosen (the code's behaviour: a delete goes straight to the trash)");
    ok(/confirmDelete[^\n]*default false/.test(contract) && !/confirmDelete[^\n]*default true/.test(contract), "CONTRACT.md says default false");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failing:\n${fails.join("\n")}` : `\nchoices.smoke.js: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
