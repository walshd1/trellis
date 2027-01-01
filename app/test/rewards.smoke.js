/* Rewards in the real page (js/review/rewards.js, cue-card.js, rewards-core.js), ids RWS-xx: off by default with no sidebar entry;
 * the switch; a finished task counts, quietly, and a find is shown with the reason; Undo, unticking and ticking again gain nothing;
 * a task ticked right after it was made does not count; a run of quick ticks stops counting; the garden page, hints, own treats
 * (hostile text), turning off and starting again with Undo; less motion; phone width.
 * Run: node app/test/rewards.smoke.js   (ONLY=RWS-03 runs one). Network is blocked; the clock starts at 2026-11-16 10:00. */
"use strict";
const { suite } = require("./smoke-lib.js");
const { settle } = require("./wait-lib.js");
const S0 = suite("rewards smoke");
/** A case with rewards on (unless o.off); old(title, more) makes a task that is a day old; st() is the saved state. */
const T = (id, fn, o = {}) => S0.T(id, async c => {
  const { p, ev } = c;
  if (!o.off) await ev(async () => { setSetting("rewardMode", true); await Lazy.load("rewards"); });
  return fn(Object.assign(c, {
    old: (title, f) => ev(([title, f]) => createTask(Object.assign({ title, status: "next", createdAt: Date.now() - 864e5 }, f)).id, [title, f || {}]),
    finish: async id => { await ev(id => { completeTask(id); render(); }, id); await settle(p); },
    st: () => ev(() => RewardsCore.clean(S.settings.rewards)),
    card: () => ev(() => { const h = document.getElementById("cues"); return h && !h.hidden ? h.innerText : ""; }),
    shut: () => ev(() => { while (CueCard.current()) ACT["cue-close"](); }),
  }));
}, Object.assign({ time: "2026-11-16T10:00:00" }, o));
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

S0.run(async () => {
  await T("RWS-01", async ({ p, ev, ok, go }) => {
    ok(await ev(() => !S.settings.rewardMode && !Lazy.loaded("rewards") && !document.querySelector("#side [data-route=rewards]")), "off by default: nothing loaded, no sidebar entry");
    await ev(() => { completeTask(createTask({ title: "x", status: "next", createdAt: 1 }).id); });
    ok(await ev(() => !S.settings.rewards), "off: nothing is counted");
    await go("settings/focus"); await p.getByLabel("Rewards for finished tasks").check(); await settle(p);
    ok(await ev(() => S.settings.rewardMode === true && !!document.querySelector("#side [data-route=rewards]")), "on: the garden is in the sidebar");
    await p.getByRole("button", { name: "Open my garden" }).click(); await p.waitForSelector(".rwd");
    ok(/Nothing yet/.test(await p.innerText(".rwd")), "the page opens, empty");
  }, { off: true });

  await T("RWS-02", async ({ ok, old, finish, st, card, shut }) => {
    await finish(await old("Pay the rent")); const s = await st();
    ok(s.done === 1 && s.points > 0 && s.found.first, "a finished task counts");
    const text = await card();
    ok(/First one/.test(text) && /For finishing “Pay the rent”/.test(text) && !/points/i.test(text), "a find is shown with what it was for, without points"); await shut();
    await finish(await old("Ring the dentist", { pushCount: 6 })); ok((await st()).found.frog && /put it off/.test(await card()), "doing what was put off is named in words"); await shut();
    for (let i = 0; i < 7; i++) { await finish(await old("Task " + i)); await shut(); }
    ok(sum((await st()).plants) >= 1, "within eight tasks something turns up in the garden");
  });

  await T("RWS-03", async ({ ev, ok, old, finish, st, shut }) => {
    const id = await old("Tick me"); await finish(id); const one = await st(); await shut();
    for (let i = 0; i < 12; i++) {
      await ev(id => { updateTask(id, { status: "next" }); }, id);
      if (!i) { const z = await st(); ok(z.points === 0 && z.done === 0 && !z.found.first, "unticking takes back the points and the find"); }
      await finish(id); await shut();
    }
    const many = await st();
    ok(many.points === one.points && many.done === 1 && sum(many.plants) === sum(one.plants), "ticking the same task 13 times gives what one tick gives");
    await ev(() => S.lastUndo()); ok((await st()).points === 0, "Undo takes it back as well");
  });

  await T("RWS-04", async ({ ev, ok, old, finish, st, shut, card }) => {
    await ev(() => { completeTask(createTask({ title: "Made to be ticked", status: "next" }).id); });
    ok((await st()).done === 0 && await card() === "", "made and ticked within two minutes: does not count, and nothing is said");
    for (let i = 0; i < 25; i++) { await finish(await old("Quick " + i)); await shut(); }
    ok((await st()).done <= 10, "a run of quick ticks stops counting after ten: " + (await st()).done);
  });

  await T("RWS-05", async ({ p, ev, ok, go, old, finish, shut, st }) => {
    await finish(await old("One")); await shut(); await go("rewards"); await p.waitForSelector(".rwd"); const text = await p.innerText(".rwd");
    ok(/Level 1/.test(text) && /1 of \d+ found/.test(text) && !(await p.$(".rwd-hints")), "level, garden and finds; the others stay hidden");
    await p.getByLabel("Show hints for the others").check(); await settle(p); ok((await p.$$(".rwd-hints li")).length > 10, "hints on request");
    const bad = "<img src=x onerror=window.hacked=1>"; await p.fill("[data-form='rwd-treat'] input", bad); await p.keyboard.press("Enter"); await settle(p);
    ok((await p.innerText(".rwd-treats")).includes(bad) && !(await p.$(".rwd img")) && !(await ev(() => window.hacked)), "an own treat is text");
    ok(await ev(() => !!document.activeElement.closest("[data-form='rwd-treat']")), "the focus stays in the field");
    await p.locator(".rwd-treats button").click(); await settle(p); ok((await st()).treats.length === 0, "and can be removed");
    const before = await st(); await p.getByRole("button", { name: "Start again from nothing" }).click(); await settle(p); ok((await st()).points === 0, "start again");
    await ev(() => S.lastUndo()); ok((await st()).points === before.points, "with Undo");
    await p.getByRole("button", { name: "Turn off rewards" }).click(); await settle(p);
    ok(await ev(() => S.settings.rewardMode === false && !document.querySelector("#side [data-route=rewards]")) && /Rewards are off/.test(await p.innerText("#view")) && (await st()).points === before.points, "turned off: out of the sidebar, the garden is kept");
  });

  await T("RWS-06", async ({ p, ev, ok, go, old, finish, card }) => {
    await p.emulateMedia({ reducedMotion: "reduce" }); await finish(await old("A fairly long task title that goes on and on for a while"));
    ok(await card() !== "" && await ev(() => { const d = getComputedStyle(document.querySelector(".cue-pic")); return d.animationName === "none" || parseFloat(d.animationDuration) < 0.01; }), "less motion: no animation");
    ok(await ev(() => { const r = document.querySelector("#cues").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), "the card fits a phone");
    await go("rewards"); await p.waitForSelector(".rwd"); ok(await ev(() => document.documentElement.scrollWidth <= innerWidth), "so does the page");
  }, { width: 360, height: 700 });
});
