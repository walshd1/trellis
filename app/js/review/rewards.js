/* Rewards for finished tasks (prefix rwd, strings rwd.*): points, a garden whose plants turn up by surprise, hidden rewards, and
 * treats of the person's own that may come with a surprise. Off by default (the switch is in Settings → Focus, drawn by
 * js/review/checkins.js). The rules, and what counts as a finished task (ticking and unticking gains nothing), are
 * js/review/rewards-core.js; why it works this way is docs/MOTIVATION.md.
 *
 * It listens to task:complete (the task as it was), task:completed and task:saved (Undo or reopening takes back what that
 * completion gave). Only what is finished on this device counts; a sync or an import does not. Each card says what was done
 * well, in words, because that is the part that helps; points are shown on the page only.
 * BODY.rewards draws the page. ACT rwd-*, form:rwd-treat. Settings written: rewards, rewardMode (neither in SYNC_KEYS).
 * Loads lazily: the last file of the Lazy group "rewards" (js/review/flows.js): on the first visit of the page, or at start
 * while rewards are on. Tests: test/rewards.smoke.js (RWS-xx), test/rewards-core.test.js (RWC-xx). */
"use strict";
(() => {
  const R = RewardsCore, { html } = HtmlTag, IT = LXP("rwd.");
  const on = () => S.settings.rewardMode === true, data = () => R.clean(S.settings.rewards);
  const save = st => setSetting("rewards", st);
  const PLANT = { seedling: () => IT("pSeedling", "Seedling"), herb: () => IT("pHerb", "Herb"), clover: () => IT("pClover", "Clover"), daisy: () => IT("pDaisy", "Daisy"), tulip: () => IT("pTulip", "Tulip"), sunflower: () => IT("pSunflower", "Sunflower"), rose: () => IT("pRose", "Rose"), blossom: () => IT("pBlossom", "Cherry blossom"), hibiscus: () => IT("pHibiscus", "Hibiscus"), cactus: () => IT("pCactus", "Cactus"), tomato: () => IT("pTomato", "Tomato"), strawberry: () => IT("pStrawberry", "Strawberry"), grapes: () => IT("pGrapes", "Grapes"), mushroom: () => IT("pMushroom", "Mushroom"), tree: () => IT("pTree", "Tree"), ladybird: () => IT("pLadybird", "Ladybird"), bee: () => IT("pBee", "Bee"), butterfly: () => IT("pButterfly", "Butterfly"), luckyclover: () => IT("pLucky", "Four-leaf clover") };
  /** The hidden rewards: id → [name, what was done, a hint]. */
  const REWARD = {
    first: () => [IT("first", "First one"), IT("firstP", "You finished your first task here."), IT("firstH", "Finish a task.")],
    ten: () => [IT("ten", "Ten done"), IT("tenP", "Ten tasks finished."), IT("tenH", "Keep going.")],
    fifty: () => [IT("fifty", "Fifty done"), IT("fiftyP", "Fifty tasks finished."), IT("fiftyH", "Keep going a while.")],
    twofifty: () => [IT("twofifty", "Two hundred and fifty"), IT("twofiftyP", "250 tasks finished."), IT("twofiftyH", "Keep going for a season.")],
    thousand: () => [IT("thousand", "A thousand"), IT("thousandP", "A thousand tasks finished."), IT("thousandH", "Keep going for a long time.")],
    frog: () => [IT("frog", "The one you kept putting off"), IT("frogP", "You had put it off five times or more, and then you did it."), IT("frogH", "Something you have put off for too long.")],
    dust: () => [IT("dust", "Dusted off"), IT("dustP", "It had waited for two months, and now it is off your mind."), IT("dustH", "Look at the bottom of the list.")],
    stairs: () => [IT("stairs", "Step by step"), IT("stairsP", "You split it into five steps or more and finished it."), IT("stairsH", "Make a big task small.")],
    early: () => [IT("early", "Early light"), IT("earlyP", "Finished before eight in the morning."), IT("earlyH", "Before most people are up.")],
    ahead: () => [IT("ahead", "Well ahead"), IT("aheadP", "Done three days or more before it was due."), IT("aheadH", "Do not wait for the deadline.")],
    ontheday: () => [IT("ontheday", "On the day"), IT("onthedayP", "Done on the day it was due."), IT("onthedayH", "Keep a date.")],
    big: () => [IT("big", "The big one"), IT("bigP", "You finished a task of two hours or more."), IT("bigH", "Something that takes a while.")],
    planned: () => [IT("planned", "If, then, done"), IT("plannedP", "You decided when and where, and then it happened. That is the best-tested way to get things done."), IT("plannedH", "Decide when and where first.")],
    chosen: () => [IT("chosen", "You said you would"), IT("chosenP", "It was in your plan for the day, and you did it."), IT("chosenH", "Choose it in the morning.")],
    three: () => [IT("three", "On a roll"), IT("threeP", "Three tasks within an hour."), IT("threeH", "One leads to another.")],
    inbox: () => [IT("inbox", "Empty Inbox"), IT("inboxP", "The last thing in your Inbox is dealt with."), IT("inboxH", "Clear the way in.")],
    finisher: () => [IT("finisher", "Nothing left"), IT("finisherP", "That was the last open task of its project."), IT("finisherH", "See a project through.")],
    around: () => [IT("around", "All around"), IT("aroundP", "Tasks finished in five projects."), IT("aroundH", "Spread out.")],
    back: () => [IT("back", "Good to have you back"), IT("backP", "You had been away for a week or more, and you picked it up again. Breaks do not undo anything."), IT("backH", "Comes to those who return.")],
    garden: () => [IT("garden", "A proper garden"), IT("gardenP", "Ten different plants."), IT("gardenH", "Variety.")],
  };
  const pic = id => (R.PLANTS.find(p => p.id === id) || {}).pic || "";

  /* ----- finishing and reopening ----- */
  Hooks.on("task:complete", c => { const t = on() && S.tasks[c.id]; if (t && !isDoneStatus(t)) c.rwdBefore = Object.assign({}, t); });
  Hooks.on("task:completed", c => {
    const t = c.rwdBefore; if (!t || !c.result || !on()) return;
    const d = new Date(), T = today(), open = Object.values(S.tasks).filter(isOpen); const log = (S.settings.coach || {}).log;
    const r = R.finish(S.settings.rewards, { t, now: d.getTime(), today: T, hour: d.getHours(), inboxLeft: open.filter(x => x.status === "inbox").length, projectLeft: t.projectId ? open.filter(x => x.projectId === t.projectId).length : null,
      doneBefore: (t.activity || []).some(a => a && a.field === "status" && a.to === "done"), ifThen: Array.isArray(log) && log.some(u => u && u.id === t.id && (u.tech === "ifThen" || u.tech === "woop")), inPlan: [t.myDay, t.planned].some(x => String(x || "").startsWith(T)) });
    if (r.why) return;
    save(r.st); if (r.plant || r.found.length) tell(r, t);
    if (S.route === "rewards") renderBody();
  });
  Hooks.on("task:saved", ({ t }) => { if (!t || isDoneStatus(t) || !S.settings.rewards) return; const st = R.takeBack(S.settings.rewards, t.id); if (st) { save(st); CueCard.close("rwd-" + t.id); } });
  /** The card for what finishing t brought. */
  function tell(r, t) {
    const names = r.found.map(id => REWARD[id]()); const plant = r.plant ? PLANT[r.plant]() : "";
    const title = names.length === 1 ? IT("foundOne", "Hidden reward: {name}", { name: names[0][0] }) : names.length ? IT("foundMany", "{n} hidden rewards", { n: names.length }) : r.isNew ? IT("newPlant", "New in your garden: {name}", { name: plant }) : IT("morePlant", "Another one for your garden: {name}", { name: plant });
    const why = names.map(n => (names.length > 1 ? n[0] + ": " : "") + n[1]);
    CueCard.show({ id: "rwd-" + t.id, tone: "reward", pic: r.plant ? pic(r.plant) : "🎁", title, say: why.join(" "), body: html`${why.map(x => html`<p>${x}</p>`)}<p class="muted">${IT("forTask", "For finishing “{title}”.", { title: t.title || "" })}${names.length && plant ? " " + IT("alsoPlant", "Also in your garden now: {name}.", { name: plant }) : ""}</p>
      ${r.treat ? html`<p><strong>${IT("treat", "Your own treat: {text}", { text: r.treat })}</strong></p>` : ""}<div class="cue-acts"><button type="button" class="btn" data-act="rwd-see">${IT("see", "See my garden")}</button></div>` });
  }
  ACT["rwd-see"] = () => { ACT["cue-close"](); go("rewards"); };

  /* ----- the page ----- */
  const offHTML = () => html`<section class="card"><p>${IT("offP", "Rewards are off. On, finishing tasks grows a garden and uncovers hidden rewards. Nothing is lost on a day off.")}</p><button type="button" class="btn primary" data-act="rwd-on">${IT("turnOn", "Turn on rewards")}</button></section>`;
  BODY.rewards = () => {
    if (!on()) return String(html`<div class="rwd">${offHTML()}</div>`);
    const st = data(), lv = R.level(st.points), have = R.PLANTS.filter(p => st.plants[p.id]), left = R.PLANTS.length - have.length; const ids = R.REWARDS, found = ids.filter(id => st.found[id]), hidden = ids.filter(id => !st.found[id]);
    return String(html`<div class="rwd"><section class="card"><h2>${IT("levelT", "Level {n}", { n: lv.n })}</h2><p>${IT("pointsP", "{points} points from {done} finished tasks. Level {next} starts at {to}.", { points: st.points, done: st.done, next: lv.n + 1, to: lv.to })}</p><progress max="${lv.to - lv.from}" value="${st.points - lv.from}" aria-label="${IT("toNext", "Progress to the next level")}"></progress>
      <p class="muted">${IT("counts", "A harder task is worth more: one you put off, one with steps, one that waited long. A task counts once, and unticking it takes its points back.")}</p></section>
      <section class="card"><h2>${IT("gardenT", "Garden")}</h2>${have.length ? html`<ul class="rwd-plants">${have.map(p => html`<li><span class="rwd-pic" aria-hidden="true">${p.pic}</span><span>${PLANT[p.id]()}</span>${st.plants[p.id] > 1 ? html` <span class="muted">× ${st.plants[p.id]}</span>` : ""}</li>`)}</ul>` : html`<p>${IT("gardenEmpty", "Nothing yet. Something turns up within eight finished tasks, often sooner.")}</p>`}
      ${have.length && left ? html`<p class="muted">${IT("gardenLeft", "{n} more to come across.", { n: left })}</p>` : ""}</section>
      <section class="card"><h2>${IT("hiddenT", "Hidden rewards: {n} of {all} found", { n: found.length, all: ids.length })}</h2>${found.length ? html`<ul class="rwd-found">${found.map(id => html`<li><strong>${REWARD[id]()[0]}</strong> <span>${REWARD[id]()[1]}</span></li>`)}</ul>` : ""}
      ${hidden.length ? html`<label class="switch"><input type="checkbox" data-act-change="rwd-hints" ${st.hints ? "checked" : ""}><span>${IT("hints", "Show hints for the others")}</span></label>${st.hints ? html`<ul class="rwd-hints">${hidden.map(id => html`<li>${REWARD[id]()[2]}</li>`)}</ul>` : ""}` : ""}</section>
      <section class="card"><h2>${IT("treatsT", "Your own treats")}</h2><p class="muted">${IT("treatsP", "Small things you enjoy, such as a walk or a good coffee. Now and then a surprise brings one of them.")}</p>${st.treats.length ? html`<ul class="rwd-treats">${st.treats.map((x, i) => html`<li><span>${x}</span><button type="button" class="btn sm" data-act="rwd-treat-del" data-v="${i}" aria-label="${IT("removeTreat", "Remove {text}", { text: x })}">${IT("remove", "Remove")}</button></li>`)}</ul>` : ""}
      <form class="hstack" data-form="rwd-treat"><label class="lbl">${IT("treatL", "A treat")}<input class="ctl" name="text" maxlength="80" required autocomplete="off"></label><button type="submit" class="btn">${IT("add", "Add")}</button></form></section>
      <div class="hstack"><button type="button" class="btn" data-act="rwd-off">${IT("turnOff", "Turn off rewards")}</button><button type="button" class="btn" data-act="rwd-reset">${IT("reset", "Start again from nothing")}</button></div></div>`);
  };
  ACT["rwd-on"] = () => { setSetting("rewardMode", true); render(); };
  ACT["rwd-off"] = () => { setSetting("rewardMode", false); toast(IT("offToast", "Rewards are off. Your garden is kept."), () => { setSetting("rewardMode", true); render(); }); render(); };
  ACT["rwd-reset"] = () => { const old = S.settings.rewards; save({ treats: data().treats }); toast(IT("resetToast", "The garden is empty again."), () => { save(old); render(); }); render(); };
  ACT["rwd-hints"] = el => { save(Object.assign(data(), { hints: !!el.checked })); renderBody(); };
  ACT["form:rwd-treat"] = f => { const st = data(); st.treats = R.treats(st.treats.concat(f.text.value)); save(st); renderBody(); const i = /** @type {HTMLInputElement|null} */ (document.querySelector("[data-form='rwd-treat'] input")); if (i) i.focus(); };
  ACT["rwd-treat-del"] = (el, e, c) => { const st = data(); st.treats.splice(+c.v, 1); save(st); renderBody(); };
  addStyle(`
  .rwd{display:flex;flex-direction:column;gap:14px;font-size:15px}.rwd h2{margin:0 0 6px;font-size:17px}.rwd progress{width:100%;height:14px;accent-color:var(--accent)}.rwd .btn{min-height:44px}
  .rwd ul{list-style:none;margin:8px 0;padding:0}.rwd-plants{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.rwd-plants li{display:flex;gap:8px;align-items:center;min-height:44px}.rwd-pic{font-size:28px;line-height:1}
  .rwd-found li,.rwd-hints li{padding:6px 0;border-bottom:1px solid var(--line)}.rwd-treats li{display:flex;justify-content:space-between;gap:10px;align-items:center;min-height:48px;overflow-wrap:anywhere}
  .cue-reward .cue-pic{animation:rwdPop .5s ease-out}@keyframes rwdPop{from{transform:scale(.3)}60%{transform:scale(1.2)}to{transform:none}}`);
})();
