/* Check-ins in the real page (js/review/checkins.js, cue-card.js, checkin-core.js), ids CKS-xx: off by default with nothing
 * loaded; the switch in Settings; a question and its answer for each kind; an if-then plan from the card; never while typing,
 * in a dialog or while locked; Not now, Stop asking this; the keyboard, the focus and the screen reader; hostile titles; phone
 * width; an axe check of the card, the settings and the garden in both themes; that what was typed is not kept.
 * Run: node app/test/checkins.smoke.js   (ONLY=CKS-03 runs one). Network is blocked; the clock starts at 2026-11-16 10:00. */
"use strict";
const { suite } = require("./smoke-lib.js");
const { settle, until } = require("./wait-lib.js");
const S0 = suite("check-ins smoke");
/** A case with check-ins on; ask(act, hour?) sets the counters and looks once → the kind asked; card() is the card's text. */
const T = (id, fn, o = {}) => S0.T(id, async c => {
  const { p, ev } = c;
  if (!o.off) await ev(async () => { setSetting("checkinMode", true); await Lazy.load("checkins"); await Lazy.load("a11y"); });
  const ask = act => ev(a => { Object.assign(Checkins.act, a); return Checkins.check(); }, act || {});
  const click = async text => { await p.locator("#cues button", { hasText: text }).first().click(); await settle(p); };
  return fn(Object.assign(c, { ask, click, card: () => ev(() => { const h = document.getElementById("cues"); return h && !h.hidden ? h.innerText : ""; }), again: () => ev(() => setSetting("checkins", { pace: "often" })) }));
}, Object.assign({ time: "2026-11-16T10:00:00" }, o));
const mk = (ev, title, f = {}) => ev(([title, f]) => createTask(Object.assign({ title, status: "next" }, f)).id, [title, f]);

S0.run(async () => {
  await T("CKS-01", async ({ p, ev, ok, go }) => {
    ok(await ev(() => !S.settings.checkinMode && !Lazy.loaded("checkins") && !Lazy.loaded("rewards") && !document.getElementById("cues")), "off by default: nothing is loaded or drawn");
    await go("settings/focus"); await p.waitForSelector("[data-act-change='ckn-mode']"); ok(!(await p.$("[data-act-change='ckn-pace']")), "off: only the switches");
    await p.getByLabel("Check in with me while I work").check(); await p.waitForSelector("[data-act-change='ckn-pace']");
    ok(await ev(() => S.settings.checkinMode === true && document.querySelector("[data-act-change='ckn-pace']").value === "calm"), "the switch turns it on, at the calm pace");
    await p.getByLabel("You have been writing for a while").uncheck(); ok(await ev(() => S.settings.checkins.off.writing === 1 && Checkins.state().cfg.off.writing === 1), "one question can be switched off");
    await p.selectOption("[data-act-change='ckn-hour'][data-v=from]", "18"); ok(await ev(() => S.settings.checkins.from === 18), "the quiet hours can be set");
    await p.getByLabel("Check in with me while I work").uncheck(); await settle(p); ok(await ev(() => { Checkins.act.writing = 99; return Checkins.check(); }) === "", "off again: nothing is asked");
  }, { off: true });

  await T("CKS-02", async ({ p, ev, ok, ask, card, click, again }) => {
    const id = await mk(ev, "Paint the shed", { steps: [{ id: "a", text: "x", done: true }, { id: "b", text: "y", done: true }] });
    ok(await ask() === "steps" && /all 2 steps are ticked/.test(await card()) && /Paint the shed/.test(await card()), "all steps ticked: asks whether the task is done");
    ok(await ask() === "", "one card at a time"); await click("Mark done");
    ok(await ev(id => S.tasks[id].status === "done", id) && await card() === "", "Mark done finishes it and the card goes");
    await again(); const t = await mk(ev, "Long one"); await ev(id => { S.settings.tracking = { taskId: id, since: Date.now() - 100 * 60000, last: Date.now() }; }, t);
    ok(await ask() === "timer" && /has run for 100 minutes/.test(await card()), "a timer that runs long is asked about"); await click("Yes, still on it"); ok(await ev(() => !!S.settings.tracking), "Yes leaves it running");
    await ev(() => { S.settings.tracking = null; }); await again(); ok(await ask({ writing: 20 }) === "writing", "a stretch of writing"); await click("Add a task"); ok(await ev(() => document.body.classList.contains("cap-open")), "Add a task opens quick add");
  });

  await T("CKS-03", async ({ p, ev, ok, ask, card, click }) => {
    const a = await mk(ev, "Pay the rent", { due: "2026-11-16" }), b = await mk(ev, "Call Ana", { myDay: "2026-11-16" });
    ok(await ask({ away: 2 * 36e5 }) === "back" && /Welcome back/.test(await card()), "back after two hours: today's tasks to tick");
    await p.locator("#cues").getByLabel("Call Ana").check(); await click("Plan the rest for tomorrow");
    ok(await ev(([a, b]) => S.tasks[b].status === "done" && S.tasks[a].planned === "2026-11-17" && S.tasks[a].due === "2026-11-16", [a, b]), "the ticked one is done; the other is planned for tomorrow and keeps its deadline");
    await ev(() => S.lastUndo()); ok(await ev(a => !S.tasks[a].planned, a), "Undo puts the plan back");
  });

  await T("CKS-04", async ({ p, ev, ok, ask, card, click }) => {
    const id = await mk(ev, "Write to the council", { notes: "Old note" }); await ev(id => { for (let i = 0; i < 3; i++) { openDrawer(id); closeDrawer(); } }, id);
    ok(await ask() === "revisit" && /opened 3 times/.test(await card()), "a task opened three times without a change"); await click("Decide when");
    ok(await ev(() => document.activeElement.name === "when"), "the plan's first field has the focus"); await p.keyboard.type("I have had lunch"); await p.keyboard.press("Tab"); await p.keyboard.type("write the first line"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(id => S.tasks[id].notes, id) === "Old note\n\nIf I have had lunch, then I will write the first line.", "the if-then plan is added to the notes");
    ok(await ev(id => S.settings.coach.log[0].tech === "ifThen" && S.settings.coach.log[0].id === id, id), "and recorded, so the coach can say whether plans work");
  });

  await T("CKS-05", async ({ p, ev, ok, ask, card, click, again }) => {
    await mk(ev, "Some task"); await p.focus("#qa"); await p.keyboard.type("secret words"); ok(await ask({ writing: 99 }) === "", "never while typing");
    ok(await ev(() => !/secret/.test(JSON.stringify(Checkins.act) + JSON.stringify(S.settings.checkins || {}) + JSON.stringify(Object.entries(localStorage).filter(([k]) => /ck/i.test(k))))), "what was typed is not kept");
    await p.clock.fastForward(11000); await ev(() => openModal("<h2>Dialog</h2>")); ok(await ev(() => { Checkins.act.writing = 99; return Checkins.check(); }) === "" , "never over a dialog"); await ev(() => closeModal());
    await again(); ok(await ask({ writing: 99 }) === "writing", "ten seconds after the last key it may ask"); await click("Not now");
    ok(await ev(() => S.settings.checkins.no.writing === 1 && S.settings.checkins.hide.writing > Date.now() + 3 * 36e5), "Not now rests the question");
    await again(); await ask({ writing: 99 }); await click("Stop asking this"); ok(await ev(() => S.settings.checkins.off.writing === 1), "Stop asking this switches it off"); await again();
  });

  await T("CKS-06", async ({ p, ev, ok, ask, card }) => {
    await mk(ev, "Some task"); await p.focus("#qa"); await ask({ writing: 99 }); ok(await ev(() => document.activeElement.id === "qa"), "the card does not take the focus");
    ok(await until(p, () => [...document.querySelectorAll("[aria-live]")].some(x => /Anything to do from what you wrote/.test(x.textContent))), "it is read out politely");
    ok(await ev(() => { const s = document.querySelector(".spv-skip"); return s.nextElementSibling.id === "cues"; }), "it is the first thing after the skip link");
    await ev(() => { document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute("tabindex"); }); await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); ok(await ev(() => !!document.activeElement.closest("#cues")), "two presses of Tab reach it");
    await p.keyboard.press("Escape"); ok(await card() === "" && await ev(() => document.activeElement !== document.body), "Esc closes it and the focus is not lost");
    const small = await ev(() => { setSetting("checkins", { pace: "often" }); Checkins.act.writing = 99; Checkins.check(); return [...document.querySelectorAll("#cues button, #cues input")].map(b => b.getBoundingClientRect()).filter(r => r.height < 44).length; }); ok(small === 0, "every control is 44 px high: " + small);
    await p.clock.fastForward(36e5); ok(await card() !== "", "it does not disappear by itself");
  });

  await T("CKS-07", async ({ p, ev, ok, ask, card }) => {
    const bad = "<img src=x onerror=\"window.hacked=1\"><b>bold</b>"; await mk(ev, bad, { myDay: "2026-11-16" }); await mk(ev, bad, { steps: [{ id: "a", text: "x", done: true }, { id: "b", text: "y", done: true }] });
    await ask(); ok((await card()).includes(bad), "a hostile title is shown as text"); await ev(() => { ACT["cue-close"](); setSetting("checkins", { pace: "often", off: { steps: 1 } }); }); await ask({ away: 9e6 }); ok((await card()).includes(bad) && !(await p.$("#cues img, #cues b")) && !(await ev(() => window.hacked)), "in the list too, and nothing runs");
    ok(await ev(() => { const r = document.querySelector("#cues").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), "at phone width it fits");
  }, { width: 360, height: 700 });

  await T("CKS-08", async ({ p, ev, ok, ask }) => {
    await mk(ev, "Private matter", { myDay: "2026-11-16" }); await ask({ away: 9e6 }); ok(await ev(() => /Private matter/.test(document.getElementById("cues").innerText)), "a card with a title is shown");
    await ev(async () => { const A = await appLock(); localStorage.setItem(AppLockCore.KEY, JSON.stringify(Object.assign(await AppLockCore.hashSecret("2468"), { v: 1, hint: "" }))); A.lock(); }); await until(p, () => isLocked());
    ok(await ev(() => !/Private matter/.test(document.body.innerText) && !/Private matter/.test((document.getElementById("cues") || {}).textContent || "")), "locking the app takes the title off the page");
    ok(await ev(() => { CueCard.close("checkin"); setSetting("checkins", {}); return Checkins.check(); }) === "", "nothing is asked while locked");
  });

  await T("CKS-10", async ({ p, ev, ok, go, ask }) => {
    const axe = require("node:fs").readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"); await ev(src => { (0, eval)(src); }, axe);
    const bad = async sel => ev(async sel => (await axe.run(sel, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map(v => v.id + " " + v.nodes[0].target), sel);
    await mk(ev, "Read the report", { myDay: "2026-11-16" }); await ev(async () => { setSetting("rewardMode", true); await Lazy.load("rewards"); });
    for (const theme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme: theme }); await ev(t => { document.documentElement.dataset.theme = t; }, theme); await ev(() => { setSetting("checkins", { pace: "often" }); }); await ask({ away: 9e6 }); await p.waitForSelector("#cues .cue");
      let v = await bad("#cues"); ok(!v.length, theme + ": axe finds nothing in the card: " + v.join("; ")); await ev(() => ACT["cue-close"]());
      await go("settings/focus"); await p.waitForSelector(".ckn-kinds"); v = await bad(".ckn-kinds"); ok(!v.length, theme + ": nor in the settings: " + v.join("; "));
      await go("rewards"); await p.waitForSelector(".rwd"); v = await bad(".rwd"); ok(!v.length, theme + ": nor in the garden: " + v.join("; "));
    }
  });

  await T("CKS-09", async ({ p, ev, ok, card }) => {
    await mk(ev, "Water the plants", { myDay: "2026-11-16" }); await p.keyboard.press("Shift"); await p.clock.fastForward(20e3); await p.clock.runFor(61e3); ok(await ev(() => +lpGet("ckSeen", 0) > 0), "the time of the last activity is remembered");
    await p.clock.fastForward(3 * 36e5); await p.mouse.click(5, 400); await p.clock.runFor(16e3);
    ok(/Welcome back/.test(await card()), "three hours later the first press brings the question, by itself");
  });
});
