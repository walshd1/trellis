/* The Coach page in the real page (js/review/coach.js, js/review/coach-core.js; the Lazy group "coach" of js/review/flows.js),
   ids COS-xx: Coaching mode is off by default and can be turned on and off at any point (the page, and the card on Focus);
   Do this now with its reasons, Something else and Start for 5 minutes (the focus timer); the one suggestion and Not now;
   Unstick a task (a first step, an if-then plan, Waiting For with Undo); Build a habit (a habit counter, no streaks unless
   asked); Plan the day (shapes, the capacity check, My Day and Today's Focus); Sort by importance (the tags the Eisenhower
   board reads, urgency from the dates); The vital few; Hand to AI (the prompt is copied, nothing is sent); the quiz and the
   methods; hostile task titles are shown as text; the page at phone width; the energy question and the task it picks;
   nudges (a break after a long run of focus, the close of the day, a slipped plan) and Later; Close the day; Picture it,
   then plan; the one-minute reset; Decide on neglected tasks (the five questions, and Someday only when they allow it);
   Sharpen vague tasks; the limit on started tasks and Finish what is started; follow-up dates for Waiting For; Review
   Someday; the limit on the list (one in, one out); what the record of used techniques says.
   Run: node app/test/coach.smoke.js   (ONLY=COS-03 runs one)
   Network is blocked; the clock is pinned to 2026-11-16 10:00; the browser locale is en-US. */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: network blocked, page errors fail the case
const { settle } = require("./wait-lib.js");
const S0 = suite("coach smoke");
/** A case with the clock pinned and the page's helpers: on() turns Coaching mode on through the page's own switch,
 *  click(text) presses the first button with that text in the page body, body() is the page body's text. */
const T = (id, fn, o = {}) => S0.T(id, c => {
  const { p, ev } = c;
  const on = async () => { await c.go("coach"); await p.waitForSelector(".coach-switch input"); if (!(await ev(() => !!S.settings.coachMode))) await p.click(".coach-switch input"); await p.waitForSelector(".coach-now"); };
  const click = async text => { await p.locator("#viewBody button", { hasText: text }).first().click(); await settle(p); };
  return fn(Object.assign(c, { on, click, body: () => ev(() => document.querySelector("#viewBody").innerText) }));
}, Object.assign({ time: "2026-11-16T10:00:00" }, o));
/* A small list: one overdue important task, one postponed often, quick ones, plain ones, one waiting. */
const seed = ev => ev(() => {
  const mk = (title, f = {}) => createTask(Object.assign({ title, status: "next" }, f)).id;
  return { tax: mk("File the tax return", { due: "2026-11-10", tags: ["important"], estimate: 120, pushCount: 4 }), draft: mk("Draft the newsletter", { estimate: 45 }), call: mk("Call the dentist", { estimate: 5 }),
    agenda: mk("Write the agenda for the meeting with Ana", { estimate: 30 }), stamp: mk("Buy stamps", { estimate: 3 }), plain: mk("Sort the photos"), wait: mk("Hear back from Sam", { status: "waiting" }) };
});

S0.run(async () => {
  await T("COS-01", async ({ p, ev, ok, go, body }) => {
    await seed(ev);
    ok(await ev(() => !S.settings.coachMode && !Lazy.loaded("coach")), "Coaching mode is off at first and its code is not loaded");
    await go("focus"); ok(!(await p.$(".coach-inline")), "off: nothing on Focus");
    ok(await ev(() => [...document.querySelectorAll("#side [data-route]")].some(b => b.dataset.route === "coach")), "the sidebar has a Coach entry");
    await go("coach"); await p.waitForSelector(".coach-switch");
    ok(!(await p.$(".coach-now")) && !(await p.$("[data-act='coach-session']")), "off: the page shows no suggestion and no session");
    ok(/Coaching mode/.test(await body()) && /Off: nothing is suggested anywhere/.test(await body()) && /If-then plans/.test(await body()), "off: the switch, what it does, and the methods to read");
    await p.click(".coach-switch input"); await p.waitForSelector(".coach-now");
    ok(await ev(() => S.settings.coachMode === true), "the switch turns it on");
    ok(/Do this now/.test(await body()) && /Get started/.test(await body()) && /Choose what matters/.test(await body()) && /Keep going/.test(await body()) && /Hand to AI/.test(await body()), "on: Do this now and the sessions");
    await go("focus"); await p.waitForSelector(".coach-inline .coach-now");
    ok(/File the tax return/.test(await p.innerText(".coach-inline")), "on: Focus shows the one task");
    await p.click(".coach-inline [data-act='coach-off']"); await settle(p);
    ok(await ev(() => S.settings.coachMode === false) && !(await p.$(".coach-inline")), "Turn off on that card turns it off at once");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
    ok(await ev(() => S.settings.coachMode === false), "off is remembered");
    await go("coach"); await p.waitForSelector(".coach-switch input"); await p.focus(".coach-switch input"); await p.keyboard.press("Space"); await p.waitForSelector(".coach-now");
    ok(await ev(() => S.settings.coachMode === true), "the switch works from the keyboard");
  });

  await T("COS-02", async ({ p, ev, ok, on, click }) => {
    const id = await seed(ev); await on();
    const card = () => p.innerText(".coach-now");
    ok(/File the tax return/.test(await card()), "the overdue, important, postponed task is suggested first");
    ok(/it is overdue/.test(await card()) && /you marked it important/.test(await card()) && /put off several times/.test(await card()), "with the reasons for it");
    await click("Something else");
    ok(!/File the tax return/.test(await card()) && /Do this now/.test(await card()), "Something else moves on to another task");
    await ev(() => { S.ui.coach.skip = []; renderBody(); });
    await click("Start for 5 minutes");
    const st = await ev(() => ({ route: S.route, running: POMO.running, task: S.ui.focusTask, left: Math.round((POMO.endsAt - Date.now()) / 1000), kind: POMO.kind }));
    ok(st.route === "focus" && st.running && st.task === id.tax && st.kind === "countdown", "Start for 5 minutes opens Focus with the timer running on that task");
    ok(st.left > 290 && st.left <= 300, "for five minutes (" + st.left + " s left)");
    ok(!(await p.$(".coach-inline")), "the card steps aside while a session runs");
  });

  await T("COS-03", async ({ p, ev, ok, on, click, body }) => {
    const id = await seed(ev); await on();
    await click("I'm stuck on this");
    ok(/What is in the way\?/.test(await body()) && /File the tax return/.test(await body()), "I'm stuck on this asks what is in the way");
    await click("It is too big");
    await p.fill("[data-form='coach-unstick'] [name=step]", "Find last year's return"); await p.fill("[name=when]", "I sit down after lunch"); await p.fill("[name=what]", "open the tax site");
    await p.click("[data-form='coach-unstick'] button[value=save]"); await settle(p);
    const t = await ev(i => ({ steps: S.tasks[i].steps, notes: S.tasks[i].notes }), id.tax);
    ok(t.steps[0].text === "Find last year's return" && t.steps[0].done === false, "the first step heads the task's checklist");
    ok(/If I sit down after lunch, then I will open the tax site\./.test(t.notes), "the if-then plan is in the task's notes");
    ok(/Do this now/.test(await body()), "and the coach is back");
    await ev(i => { S.ui.coach.s = { kind: "unstick", id: i }; renderBody(); }, id.plain);
    await click("I am waiting for someone or something"); await click("Move to Waiting For");
    ok(await ev(i => S.tasks[i].status === "waiting", id.plain), "a blocked task moves to Waiting For");
    await p.click("#toast button, .toast button"); await settle(p);
    ok(await ev(i => S.tasks[i].status === "next", id.plain), "Undo puts it back");
    await ev(i => { S.ui.coach.s = { kind: "unstick", id: i }; renderBody(); }, id.draft);
    await click("I dread it"); await p.fill("[name=step]", "Write the first line"); await p.click("button[value=five]"); await settle(p);
    ok(await ev(i => S.route === "focus" && POMO.running && S.ui.focusTask === i && S.tasks[i].steps[0].text === "Write the first line", id.draft), "Save and start for 5 minutes saves the step and starts the timer");
  });

  await T("COS-04", async ({ p, ev, ok, on, click, body }) => {
    await seed(ev); await on();
    await p.click("[data-act='coach-session'][data-v='habit']"); await settle(p);
    await p.fill("[name=want]", "Read more"); await p.fill("[name=tiny]", "read one page"); await p.fill("[name=anchor]", "brush my teeth in the evening"); await p.fill("[name=at]", "21:30");
    await click("Create the habit");
    const c = await ev(() => S.settings.counters[S.settings.counters.length - 1]);
    ok(c.title === "After I brush my teeth in the evening, I will read one page" && c.type === "click", "the habit is a counter named after its cue and its small action");
    ok(c.trackStreaks === false && c.remindAt === "21:30" && c.streakWeekDays.length === 7, "no streak counting unless asked; the reminder time is kept");
    ok(/A missed day changes nothing/.test(await body()), "the page says a missed day does not undo it");
    await click("Open Habits"); ok(await ev(() => S.route === "habits") && /After I brush my teeth/.test(await body()), "and it shows on the Habits page");
  });

  await T("COS-05", async ({ p, ev, ok, on, click, body }) => {
    const id = await seed(ev); await on();
    await p.click("[data-act='coach-session'][data-v='plan']"); await settle(p);
    ok(/1 big/.test(await body()) && /3 medium/.test(await body()) && /5 small/.test(await body()), "1-3-5 by default");
    ok(await ev(i => S.ui.coach.s.picks.big[0] === i.tax && S.ui.coach.s.picks.medium.includes(i.draft), id), "the proposal puts the two-hour task in the big slot");
    ok(/About 3h23m of work for a day with 4h12m\. That is 70% of your 6 hours: the rest is left free/.test(await body()), "the capacity line adds up the estimates and leaves slack in the day");
    await p.fill(".coach-hours input", "2"); await p.dispatchEvent(".coach-hours input", "change"); await settle(p);
    ok(await p.$(".coach-warn") && /Remove something/.test(await body()), "a day of two hours does not hold it: the page says so");
    await click("Six in order"); ok(/Six, most important first/.test(await body()) && await ev(() => S.ui.coach.s.picks.ranked.length === 6), "Six in order proposes six");
    await click("One frog, then two"); ok(await ev(i => S.ui.coach.s.picks.frog[0] === i.tax && S.ui.coach.s.picks.after.length === 2, id), "the frog is the task put off most");
    await p.click("[data-act='coach-unpick']"); await settle(p); ok(await ev(() => S.ui.coach.s.picks.frog.length === 0), "Remove takes a task out");
    await p.click("[data-act='coach-pick'][data-v='frog']"); await settle(p); ok(await ev(() => S.ui.coach.s.picks.frog.length === 1), "Add puts one in");
    const ids = await ev(() => Object.values(S.ui.coach.s.picks).flat());
    await click("Make this today's plan");
    const st = await ev(ids => ({ route: S.route, my: ids.every(i => S.tasks[i].myDay === "2026-11-16"), focused: ids.filter(i => S.tasks[i].focused).length, planned: S.settings.coach.planned, shape: S.settings.coach.shape }), ids);
    ok(st.route === "focus" && st.my && st.focused === 3 && st.planned === "2026-11-16" && st.shape === "frog", "the three tasks are planned for today and in Today's Focus; the shape is remembered");
    await p.click("#toast button, .toast button"); await settle(p);
    ok(await ev(ids => ids.every(i => !S.tasks[i].myDay && !S.tasks[i].focused), ids), "Undo takes the plan back");
  });

  await T("COS-06", async ({ p, ev, ok, on, click, body }) => {
    const id = await seed(ev); await ev(i => { updateTask(i.tax, { tags: [] }); updateTask(i.draft, { due: "2026-12-20" }); }, id); await on();
    await p.click("[data-act='coach-session'][data-v='sort']"); await settle(p);
    const cur = () => ev(() => S.ui.coach.s.ids[S.ui.coach.s.i]);
    const answer = async (target, steps) => { while (await cur() !== target) await click("Skip"); for (const s of steps) await click(s); };
    ok(/Would it matter in a month if this never got done\?/.test(await body()) && /1 of 7/.test(await body()), "importance is asked first, a few tasks at a time");
    await answer(id.plain, ["Yes, it matters"]);
    ok(/It has no due date: nothing outside makes it urgent\./.test(await body()) && /Does someone need it in the next few days\?/.test(await body()), "no due date: urgency is asked, with the fact beside it");
    await click("No");
    ok(await ev(i => S.tasks[i].tags.includes("important") && !S.tasks[i].tags.includes("urgent"), id.plain) && /Important, not urgent: give it a day/.test(await body()), "important and not urgent");
    await click("Plan for tomorrow"); ok(await ev(i => S.tasks[i].planned === "2026-11-17", id.plain), "Plan for tomorrow gives it a day");
    await ev(i => { const s = S.ui.coach.s; s.i = s.ids.indexOf(i); s.imp = null; s.q = null; renderBody(); }, id.tax);
    ok(/It was due 6 days ago\./.test(await body()), "an overdue task says so");
    await click("Not really");
    ok(await ev(i => S.tasks[i].tags.includes("urgent") && !S.tasks[i].tags.includes("important"), id.tax) && /Urgent, not important/.test(await body()), "overdue makes it urgent without asking; not important: hand it on or keep it short");
    await ev(i => { const s = S.ui.coach.s; s.i = s.ids.indexOf(i); s.imp = null; s.q = null; renderBody(); }, id.stamp);
    await click("Not really"); await click("No");
    ok(/Neither: let it go/.test(await body()) && await ev(i => S.settings.coach.sorted[i] === "2026-11-16", id.stamp), "neither: it may go, and it is not asked again");
    await click("Move to Someday"); ok(await ev(i => S.tasks[i].status === "someday", id.stamp), "Move to Someday");
    ok(await ev(() => ["urgent", "important"].every(t => t in S.settings.tagColors)), "the tags exist for the Eisenhower board");
    await ev(() => { S.ui.coach.s.i = 99; renderBody(); });
    ok(/Sorted 3 tasks\./.test(await body()) && /Open Boards/.test(await body()), "the end says what was sorted and links to Boards");
  });

  await T("COS-07", async ({ p, ev, ok, on, click, body }) => {
    const id = await seed(ev); await on();
    await p.click("[data-act='coach-session'][data-v='vital']"); await settle(p);
    ok(/Pick at most 1 of these 6\./.test(await body()), "a fifth of six ready tasks is one");
    await p.check(`[data-act-change='coach-vpick'][data-id='${id.draft}']`); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("[data-act-change='coach-vpick']")].filter(b => !b.checked).every(b => b.disabled)), "at the limit, the other boxes are closed");
    await click("Mark them important");
    ok(await ev(i => S.tasks[i].tags.includes("important"), id.draft), "the chosen task is marked important");
    await p.click("#toast button, .toast button"); await settle(p);
    ok(await ev(i => !S.tasks[i].tags.includes("important"), id.draft), "Undo takes the mark back");
  });

  await T("COS-08", async ({ p, ev, ok, on, body }) => {
    const id = await seed(ev); await ev(i => { updateTask(i.draft, { notes: "Audience: members. Tone: friendly." }); navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; window.__sent = 0; const f = window.fetch; window.fetch = (...a) => { window.__sent++; return f(...a); }; }, id); await on();
    await p.click("[data-act='coach-session'][data-v='ai']"); await settle(p);
    const txt = await body();
    ok(/Good to hand over\s*1/.test(txt) && /An assistant can prepare it\s*1/.test(txt) && /Better kept by you\s*3/.test(txt), "tasks are sorted into three groups");
    ok(/Draft the newsletter[\s\S]*first draft to check/.test(txt) && /Call the dentist[\s\S]*it needs you/.test(txt), "each with the reason");
    ok(!(await p.$(`[data-act='coach-ai-copy'][data-id='${id.call}']`)), "no prompt is offered for a task that needs a person");
    await ev(() => { window.__sent = 0; }); const blocked = p.blocked.length; // from here on: a bundled build fetches the group's own files before this
    await p.click(`[data-act='coach-ai-copy'][data-id='${id.draft}']`); await settle(p);
    const c = await ev(() => ({ text: window.__copied, sent: window.__sent }));
    ok(/^Help me with this task: Draft the newsletter\n\nWhat I know so far:\nAudience: members\. Tone: friendly\.\n\nGive me a first draft/.test(c.text), "Copy a prompt copies the task and its notes");
    ok(c.sent === 0 && p.blocked.length === blocked, "and sends nothing");
  });

  await T("COS-09", async ({ p, ev, ok, on, click, body }) => {
    await seed(ev);
    await ev(() => { for (let i = 0; i < 12; i++) createTask({ title: "Captured " + i, status: "inbox" }); createTask({ title: '<img src=x onerror="window.__xss=1">Hostile', status: "next", due: "2026-11-01", tags: ["important"], pushCount: 9, priority: 5 }); });
    await on();
    ok(/One suggestion/.test(await body()) && /13 items are waiting in your Inbox|12 items are waiting in your Inbox/.test(await p.innerText(".coach-obs")), "one suggestion, with its number");
    ok((await p.$$(".coach-obs > p")).length === 1, "only one is shown until asked");
    ok(await p.$(".coach-obs > .hstack [data-act='process']"), "its button starts Process inbox");
    await p.click(".coach-obs [data-act='coach-more']"); await settle(p); ok((await p.$$(".coach-rest li")).length >= 2, "the others are a click away");
    await p.click(".coach-obs > .hstack [data-act='coach-hide']"); await settle(p);
    ok(!/items are waiting in your Inbox/.test(await p.innerText(".coach-obs")) && await ev(() => S.settings.coach.hide.inbox === "2026-11-23"), "Not now hides it for a week");
    ok(/<img src=x onerror=/.test(await p.innerText(".coach-now")) && await ev(() => !window.__xss && !document.querySelector(".coach img")), "a hostile title is shown as text");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await ev(() => go("coach")); await p.waitForSelector(".coach-obs");
    ok(!/items are waiting in your Inbox/.test(await p.innerText(".coach-obs")), "and stays hidden after a reload");
    ok(await ev(() => Lazy.loaded("coach")), "with Coaching mode on the group loads");
  });

  await T("COS-10", async ({ p, ev, ok, on, body }) => {
    await seed(ev); await on();
    ok(/Most productivity methods are tradition, not science/.test(await body()) && (await p.$$(".coach-method")).length === 19, "nineteen methods, with a plain note on the evidence");
    ok(await ev(() => document.querySelector(".coach-method .coach-ev").textContent === "Well studied" && document.querySelector(".coach-method summary").textContent.startsWith("If-then plans")), "the best-studied one comes first and says so");
    for (const [q, v] of [["trouble", "starting"], ["day", "open"], ["style", "simple"]]) { await p.selectOption(`[data-act-change='coach-quiz'][data-v='${q}']`, v); await settle(p); }
    ok(/Try these, one at a time/.test(await body()) && await ev(() => S.settings.coach.method === "frog"), "three answers give a recommendation");
    await p.click(".coach-method summary"); ok(await p.isVisible(".coach-method[open] [data-act='coach-session']"), "a method opens to its rule and Try it");
  });

  await T("COS-12", async ({ p, ev, ok, on }) => {
    const id = await seed(ev); await on();
    const card = () => p.innerText(".coach-now");
    ok(/How is your energy right now\?/.test(await card()) && /File the tax return/.test(await card()), "the energy question sits under the task");
    await p.click(".coach-now [data-act='coach-energy'][data-v='low']"); await settle(p);
    ok(/Buy stamps|Call the dentist|Write the agenda/.test(await card()) && !/File the tax return/.test(await card()) && /small enough for a low-energy moment/.test(await card()), "low energy: a small task is offered, and the card says why");
    ok(await ev(() => S.settings.coach.energy.level === "low" && S.settings.coach.energy.day === "2026-11-16") && await p.getAttribute(".coach-now [data-v='low']", "aria-pressed") === "true", "the answer is kept for today and shown as pressed");
    await ev(() => { S.ui.coach.more = true; renderBody(); });
    ok(/Low energy is information, not a fault/.test(await p.innerText("#viewBody")), "and a kind word about it is among the suggestions");
    await p.click(".coach-now [data-act='coach-energy'][data-v='high']"); await settle(p);
    ok(/File the tax return/.test(await card()) && /the one you keep putting off/.test(await card()), "high energy: the task put off most");
    await p.click(".coach-now [data-act='coach-energy'][data-v='high']"); await settle(p);
    ok(await ev(() => !S.settings.coach.energy), "pressing it again takes the answer back");
    await p.uncheck("[data-act-change='coach-body']"); await settle(p);
    ok(!(await p.$(".coach-energy")) && await ev(() => S.settings.coach.body === false), "the body nudges can be switched off: no energy question");
    void id;
  });

  await T("COS-13", async ({ p, ev, ok, on, go, click, body }) => {
    const id = await seed(ev);
    await ev(i => { const now = Date.now(); S.settings.metrics = { "2026-11-16": { focusSessions: [{ start: now - 56 * 60000, minutes: 52, mode: "pomodoro", taskId: i.draft }] } }; updateTask(i.draft, { myDay: "2026-11-16" }); updateTask(i.call, { myDay: "2026-11-16" }); updateTask(i.plain, { myDay: "2026-11-15" }); completeTask(i.stamp); saveSettings(); }, id);
    await on();
    ok(/You have been focused for 52 minutes/.test(await p.innerText(".coach-obs")), "fifty-two minutes of focus in one run: a break is the first suggestion");
    await go("focus"); await p.waitForSelector(".coach-nudge");
    ok(/You have been focused for 52 minutes/.test(await p.innerText(".coach-nudge")), "and the one line on Focus");
    await p.click(".coach-nudge [data-act='coach-hide']"); await settle(p);
    ok(await ev(() => S.settings.coach.snooze.break > Date.now() + 80 * 60000) && !/focused for 52/.test(await p.innerText(".coach-inline")), "Later puts it off for ninety minutes");
    await go("coach"); await ev(() => { S.ui.coach.more = true; renderBody(); });
    ok(/1 task from yesterday's plan is still open\. Every plan slips/.test(await body()) && !/missed|failed|streak/i.test(await p.innerText(".coach-obs")), "yesterday's open task is named without blame");
    await ev(() => { S.ui.coach.s = { kind: "close" }; renderBody(); });
    ok(/Done today\s*1/.test(await body()) && /Buy stamps/.test(await body()) && /Still open from today\s*2/.test(await body()), "Close the day: what got done and what is still open");
    await p.click(`[data-act='coach-carry'][data-id='${id.call}'][data-v='1']`); await settle(p);
    await p.click(`[data-act='coach-carry'][data-id='${id.draft}'][data-v='']`); await settle(p);
    ok(await ev(i => S.tasks[i.call].myDay === "2026-11-17" && !S.tasks[i.draft].myDay, id), "one moves to tomorrow, one leaves the plan");
    await p.selectOption("[data-act-change='coach-first']", id.tax); await click("Close the day");
    ok(await ev(i => S.settings.coach.closed === "2026-11-16" && S.tasks[i.tax].myDay === "2026-11-17" && S.tasks[i.tax].planned === "2026-11-17", id), "closing records the day and puts tomorrow's first task on tomorrow");
  });

  await T("COS-14", async ({ p, ev, ok, on, click, body }) => {
    await seed(ev); const id = await ev(() => { const t = createTask({ title: "Work late", status: "next", myDay: "2026-11-16" }); return t.id; }); await on();
    ok(/Time to close the day: 0 done, 1 still open/.test(await p.innerText(".coach-obs")), "at six in the evening the first suggestion is to close the day");
    await p.clock.setFixedTime(new Date("2026-11-16T23:10:00")); await ev(() => renderBody());
    ok(/It is late\. Sleep will do more for tomorrow/.test(await p.innerText(".coach-obs")), "at night it says to stop");
    void id; void click; void body;
  }, { time: "2026-11-16T18:00:00" });

  await T("COS-15", async ({ p, ev, ok, on, click, body }) => {
    const id = await seed(ev); await on();
    await p.click("[data-act='coach-session'][data-v='woop']"); await settle(p);
    ok(/Pick a task you want done but keep not doing/.test(await body()), "Picture it, then plan asks for a task");
    await p.click(`[data-act='coach-session'][data-v='woop'][data-id='${id.tax}']`); await settle(p);
    await p.fill("[name=outcome]", "A free weekend"); await p.fill("[name=obstacle]", "I open my mail instead"); await p.fill("[name=plan]", "close the mail tab and open the form");
    await p.click("[data-form='coach-woop'] button[value=save]"); await settle(p);
    ok(/Best outcome: A free weekend\nIf I open my mail instead, then I will close the mail tab and open the form\./.test(await ev(i => S.tasks[i].notes, id.tax)), "the outcome and the if-then plan are in the task's notes");
    await p.click("[data-act='coach-session'][data-v='reset']"); await settle(p);
    await click("Start the minute"); await p.waitForSelector("#coach-breath"); await p.clock.runFor(1000);
    ok(/Breathe in · \d/.test(await p.innerText("#coach-breath")), "the reset counts the breath in");
    await p.clock.runFor(5000); ok(/Breathe out, slowly · \d/.test(await p.innerText("#coach-breath")), "then out, for longer");
    await p.clock.runFor(56000); await settle(p);
    ok(/Now stand up, roll your shoulders/.test(await body()) && !(await p.$("#coach-breath")), "after a minute it says to move");
  });

  await T("COS-16", async ({ p, ev, ok, on, click, body }) => {
    await seed(ev);
    const id = await ev(() => { const o = {}; for (const [k, title] of [["a", "Renew the old domain"], ["b", "Learn Spanish"], ["c", "Fix the shed door"], ["d", "Update the team wiki"]]) { const t = S.tasks[createTask({ title, status: "next" }).id]; /* set in place: saving would count as a touch */ t.createdAt = t.updatedAt = Date.now() - (90 - k.charCodeAt(0) + 97) * 864e5; o[k] = t.id; } return o; });
    await on(); await ev(() => { S.ui.coach.more = true; renderBody(); });
    ok(/4 of your 11 open tasks have not been touched for a month or more/.test(await p.innerText(".coach-obs")), "four untouched tasks are named as a weight, with the numbers");
    await p.click("[data-act='coach-session'][data-v='ask']"); await settle(p);
    ok(/1 of 4/.test(await body()) && /Renew the old domain/.test(await body()) && /Not touched for 90 days/.test(await body()) && /Is this still needed\?/.test(await body()), "the oldest first: is it still needed?");
    ok(!/Someday/.test(await body()), "Someday is not offered before the questions are answered");
    await p.click("[data-act='coach-ask'][data-v='needed:no']"); await settle(p); ok(/Then it can go\./.test(await body()) && !/Move to Someday/.test(await body()), "not needed: it can go, and Someday is not the answer");
    await click("Archive it"); ok(await ev(i => S.tasks[i].status === "archived" || !!S.tasks[i].archivedAt, id.a) && /2 of 4/.test(await body()), "archived, and on to the next");
    await click("Yes"); ok(/What happens if you never do it\?/.test(await body()), "needed: what happens if you never do it?");
    await p.fill("[name=cost]", "Nothing breaks"); await click("Nothing breaks, but I want it");
    ok(/By when does it need to be done\?/.test(await body()), "then: by when?");
    await click("There is no deadline");
    ok(/Are you the right person to do it\?/.test(await body()) && /Someday is an honest place for this one/.test(await body()), "wanted, no deadline, nothing depends on it: now Someday is offered");
    await click("Move to Someday"); ok(await ev(i => S.tasks[i].status === "someday" && /If this is never done: Nothing breaks/.test(S.tasks[i].notes), id.b), "moved to Someday, with the answer kept in its notes");
    await click("Yes"); await click("Something real: it matters"); await p.fill("[name=when]", "2026-11-30"); await click("Set this date");
    ok(await ev(i => S.tasks[i].due === "2026-11-30", id.c) && !/Move to Someday/.test(await body()), "it matters and has a date: the date is set and Someday is not offered");
    await click("Yes, it is mine"); ok(/What is the very next action\?/.test(await body()), "mine: what is the very next action?");
    await p.fill("[name=step]", "Buy two hinges"); await click("Save and go on");
    ok(await ev(i => S.tasks[i].steps[0].text === "Buy two hinges" && S.settings.coach.asked[i] === "2026-11-16", id.c), "the next action heads its checklist, and it is not asked about again for a month");
    await click("Not sure"); await click("Something real: it matters"); await click("There is no deadline"); await click("No: hand it off");
    ok(/Who should do it\?/.test(await body()) && !/Move to Someday/.test(await body()), "someone else's: who?");
    ok(/Handing off \(delegating\) transfers the whole task/.test(await body()) && !/Delegate: I stay responsible/.test(await body()), "handing off and delegating are one thing: the whole task becomes theirs");
    await p.fill("[data-form='coach-ask-hand'] [name=who]", "Priya"); await click("Hand it off");
    const h = await ev(i => ({ gone: S.tasks[i].status === "archived" || !!S.tasks[i].archivedAt, waiting: S.tasks[i].status === "waiting", note: S.tasks[i].notes, tell: Object.values(S.tasks).filter(t => t.title === "Hand off to Priya: Update the team wiki" && t.status === "next").length }), id.d);
    ok(h.gone && !h.waiting && /Handed off to Priya/.test(h.note) && h.tell === 1, "handed off: a task to tell them is added and the task itself leaves the lists, not to Waiting For");
    ok(/That is 4 decided\./.test(await body()) && /1 let go/.test(await body()) && /1 moved to Someday/.test(await body()) && /1 handed off/.test(await body()) && /1 given a next action/.test(await body()), "the end says what was decided");
    const e = await ev(() => { const t = S.tasks[createTask({ title: "Run the bake sale", status: "next" }).id]; t.createdAt = t.updatedAt = Date.now() - 70 * 864e5; S.ui.coach.s = { kind: "ask" }; renderBody(); return t.id; });
    await click("Yes"); await click("Something real: it matters");
    ok(/Not touched for 70 days/.test(await body()), "the age shown stays as it was when asked, though the answers touch the task");
    await click("There is no deadline"); await click("Yes, it is mine");
    ok(/I cannot act yet: I am waiting for something from someone/.test(await body()), "mine, but blocked: Waiting For is offered at the next action");
    await p.click(".coach-wait summary"); await p.fill("[data-form='coach-ask-wait'] [name=who]", "Omar"); await p.fill("[data-form='coach-ask-wait'] [name=what]", "the budget figure");
    await p.click("[data-form='coach-ask-wait'] button"); await settle(p);
    const o = await ev(i => ({ st: S.tasks[i].status, who: !!S.tasks[i].assignee, note: S.tasks[i].notes, extra: Object.values(S.tasks).filter(t => /Omar/.test(t.title)).length }), e);
    ok(o.st === "waiting" && o.who && /Waiting for Omar: the budget figure/.test(o.note) && o.extra === 0 && /1 waiting for input/.test(await body()), "Waiting For: the task stays mine, with the person and what I am waiting for; nothing is handed off");
  });

  await T("COS-11", async ({ p, ev, ok, on }) => {
    await seed(ev); await on();
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "the page fits a phone's width");
    await p.click("[data-act='coach-session'][data-v='plan']"); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "and so does Plan the day");
    ok(await ev(() => [...document.querySelectorAll(".coach button, .coach input, .coach select")].every(el => (el.textContent || "").trim() || el.getAttribute("aria-label") || el.closest("label") || el.name)), "every control has a name");
  }, { width: 400 });

  await T("COS-17", async ({ p, ev, ok, on, click, body }) => {
    /* vague titles: rename one, call one clear enough, and neither is asked about again */
    const id = await ev(() => { const mk = (title, f = {}) => createTask(Object.assign({ title, status: "next" }, f)).id; return { a: mk("Website"), b: mk("Mum birthday"), c: mk("Taxes"), d: mk("Call the dentist") }; });
    await on(); if (await p.$("[data-act='coach-more']")) { await p.click("[data-act='coach-more']"); await settle(p); }
    ok(/3 tasks have titles too vague to start on, such as "Website"/.test(await body()), "three vague titles are a suggestion");
    await p.click("[data-act='coach-session'][data-v='sharpen']"); await settle(p);
    ok(/1 of 3/.test(await body()) && /What exactly will you do\?/.test(await body()) && await p.inputValue("[name=title]") === "Website", "one task at a time, its title ready to edit");
    await p.fill("[name=title]", "Email Sam the draft of the website text"); await click("Rename the task");
    ok(await ev(i => S.tasks[i].title === "Email Sam the draft of the website text", id.a), "the task is renamed");
    await click("It is clear enough to me");
    ok(await ev(i => S.settings.coach.clear[i] === 1 && S.tasks[i].title === "Mum birthday", id.b), "clear enough: the title stays and the answer is remembered");
    await click("Skip");
    ok(/That was all of them: 1 changed\./.test(await body()), "the end says how many changed");
    await click("Back to the coach");
    ok(await ev(() => CoachCore.vagueTasks(Object.values(S.tasks), S.settings.coach.clear).map(t => t.title).join() === "Taxes"), "only the skipped one is still vague");
  });

  await T("COS-18", async ({ p, ev, ok, on, body }) => {
    /* a limit on started tasks: at the limit the coach offers a started one; over it, it says so */
    const id = await ev(() => {
      const mk = (title, f = {}) => createTask(Object.assign({ title, status: "next" }, f)).id; const half = [{ id: "a", text: "one", done: true }, { id: "b", text: "two", done: false }];
      return { tax: mk("File the tax return", { due: "2026-11-10", tags: ["important"] }), s1: mk("Paint the fence", { steps: half }), s2: mk("Write the handbook", { steps: half }), s3: mk("Build the shelf", { steps: half }), s4: mk("Plan the trip", { steps: half }) };
    });
    await on();
    ok(/Paint the fence|Write the handbook|Build the shelf|Plan the trip/.test(await p.innerText(".coach-now .coach-task")) && /it is already started, and finishing comes before starting/.test(await p.innerText(".coach-now")), "over the limit: Do this now offers a started task, not the overdue one, and says why");
    if (await p.$("[data-act='coach-more']")) { await p.click("[data-act='coach-more']"); await settle(p); }
    ok(/4 tasks are started and not finished; your limit is 3\./.test(await body()), "the suggestion names the count and the limit");
    await p.click("[data-act='coach-session'][data-v='finish']"); await settle(p);
    ok(/4 started; your limit is 3\./.test(await body()) && (await p.$$(".coach-row")).length === 4 && await p.$(".coach-warn"), "Finish what is started lists them");
    await p.click("[data-act='coach-home']"); await settle(p);
    await p.click(".coach-limits summary"); await p.fill(".coach-limits [data-act-change='coach-wip']", "0"); await p.dispatchEvent(".coach-limits [data-act-change='coach-wip']", "change"); await settle(p);
    ok(await ev(() => S.settings.coach.wip === 0) && /File the tax return/.test(await p.innerText(".coach-now .coach-task")), "limit 0 turns it off: the heaviest task is offered again");
    ok(id.tax && !/are started and not finished/.test(await body()), "and the suggestion is gone");
  });

  await T("COS-19", async ({ p, ev, ok, on, click, body }) => {
    /* Waiting For needs a follow-up date; Someday needs looking at */
    const id = await ev(() => {
      const mk = (title, f = {}) => createTask(Object.assign({ title, status: "next" }, f)).id;
      const o = { w1: mk("Hear back from Sam", { status: "waiting", assignee: "Sam" }), w2: mk("Quote from the roofer", { status: "waiting" }), s1: mk("Learn the cello", { status: "someday" }), s2: mk("Walk the coast path", { status: "someday" }), s3: mk("Write a novel", { status: "someday" }) };
      [o.s1, o.s2, o.s3].forEach((i, n) => { S.tasks[i].updatedAt = S.tasks[i].createdAt = Date.now() - (200 - n) * 864e5; }); return o;
    });
    await on(); if (await p.$("[data-act='coach-more']")) { await p.click("[data-act='coach-more']"); await settle(p); }
    ok(/2 things you are waiting for have no follow-up date/.test(await body()) && /3 Someday tasks have not been looked at for three months/.test(await body()), "both are suggestions");
    await p.click("[data-act='coach-session'][data-v='chase']"); await settle(p);
    ok(/Hear back from Sam/.test(await body()) && /Waiting for Sam\./.test(await body()) && /When will you check on this\?/.test(await body()), "one waiting task at a time, with the person");
    await click("In a week");
    ok(await ev(i => S.tasks[i].reviewAt === "2026-11-23" && S.tasks[i].status === "waiting", id.w1), "a follow-up date a week from today is set; the task stays in Waiting For");
    await click("No follow-up needed");
    ok(await ev(i => !S.tasks[i].reviewAt && S.settings.coach.nochase[i] === 1, id.w2) && /That was all of them: 1 changed\./.test(await body()), "no follow-up needed is remembered");
    await click("Back to the coach");
    ok(!/have no follow-up date|has no follow-up date/.test(await body()), "the suggestion is gone");
    await p.click("[data-act='coach-session'][data-v='someday']"); await settle(p);
    ok(/Learn the cello/.test(await body()) && /Do you still want to do this one day\?/.test(await body()), "Someday, oldest first");
    await click("Yes, keep it in Someday"); await click("Yes, and it is time: make it active"); await click("No: let it go");
    const r = await ev(i => ({ a: S.tasks[i.s1].status, seen: S.settings.coach.seen[i.s1], b: S.tasks[i.s2].status, c: S.tasks[i.s3].status === "archived" || !!S.tasks[i.s3].archivedAt }), id);
    ok(r.a === "someday" && r.seen === "2026-11-16" && r.b === "next" && r.c, "kept (and not asked again for three months), made active, let go");
    ok(/That was all of them: 2 changed\./.test(await body()), "the end counts the two that changed");
  });

  await T("COS-20", async ({ p, ev, ok, on, body }) => {
    /* a limit on the list, and what the record of techniques says */
    await ev(() => { for (let i = 0; i < 6; i++) createTask({ title: "Do thing number " + i, status: "next" }); });
    await on();
    await p.click(".coach-limits summary"); await p.fill(".coach-limits [data-act-change='coach-cap']", "5"); await p.dispatchEvent(".coach-limits [data-act-change='coach-cap']", "change"); await settle(p);
    ok(await ev(() => S.settings.coach.cap === 5) && /You have 6 open tasks and set yourself a limit of 5\. One in, one out: decide on 1 before adding more\./.test(await body()), "over the limit: the coach says so");
    await ev(() => { createTask({ title: "Do one more thing", status: "next" }); }); await p.waitForFunction(() => /That makes 7 open tasks; your limit is 5/.test(document.body.innerText));
    ok(true, "adding a task over the limit gets a one in, one out reminder");
    ok(await ev(() => !!S.tasks && Object.values(S.tasks).length === 7), "and the task is added all the same: nothing is blocked");
    /* the record: six five-minute starts three weeks ago, four of them finished the next day */
    await ev(() => {
      const at = Date.now() - 21 * 864e5; const ids = Object.keys(S.tasks).slice(0, 6); const log = ids.map(id => ({ at, tech: "five", id }));
      ids.slice(0, 4).forEach(id => { const t = S.tasks[id]; t.status = "done"; t.completedAt = at + 864e5; });
      setSetting("coach", Object.assign({}, S.settings.coach, { log })); renderBody();
    });
    ok(/Start for 5 minutes: used 6 times, and the task got done within 3 days in 67% of them\./.test(await p.innerText(".coach-history")), "the history says how often a technique was followed by a finished task");
    ok(/In the last 7 days you added 7 tasks and finished 0: the list grew by 7\./.test(await p.innerText(".coach-history")), "and whether the list is growing");
    await p.click(".coach-now [data-act='coach-five']"); await settle(p);
    ok(await ev(() => S.settings.coach.log.length === 7 && S.settings.coach.log[6].tech === "five" && !!S.tasks[S.settings.coach.log[6].id]), "Start for 5 minutes is recorded with its task");
  });

});
