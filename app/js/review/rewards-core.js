/* Rewards for finished tasks, the pure part (RewardsCore): points, the plants that turn up now and then, and the hidden
 * rewards, each found by doing something worth doing. No DOM and no globals besides its own name.
 *
 * The rules keep it kind: nothing is lost by a day off and nothing is counted in a row. A surprise never takes more than
 * SURE finished tasks to turn up. What works (docs/MOTIVATION.md) finds the most: a hard or long-avoided task, one split
 * into steps, one with an if-then plan, one that was in the day's plan.
 *
 * Ticking is not the same as doing, so a completion counts only when it looks like work (why() says why not):
 *   - each task counts once. Undo or reopening takes back everything that completion gave (points, plant, hidden rewards),
 *     and finishing it again gives back exactly that, so ticking and unticking gains nothing, over one task or many;
 *   - a task that was already finished once before (its activity says so) does not count again;
 *   - a task must have existed for two minutes; at most BURST tasks count in ten minutes, and DAY_CAP in 24 hours.
 * One that does not count is still finished as usual; nothing is said about it and nothing is lost.
 *
 * Data (settings.rewards, this device only, not in lib/sync-merge.js SYNC_KEYS): {points, done (tasks that
 *   counted), since (counted since the last surprise), log: {taskId: {p: points, at: ms, was: since before it, pl?: the plant,
 *   f?: [hidden rewards], pj?: its project when it was new, off?: 1 (taken back)}} (the last LOG_MAX), plants:
 *   {plantId: how many}, found: {rewardId: "YYYY-MM-DD"}, projects: {projectId: 1} (at most 5), last: ms (the last finished
 *   task), treats: [text] (the person's own rewards), hints: true (show hints for hidden rewards)}.
 *   settings.rewardMode: true turns rewards on (off by default).
 * Loads lazily: Lazy group "rewards" (js/review/flows.js); CommonJS in Node. Tests: test/rewards-core.test.js (RWC-xx). */
"use strict";
const RewardsCore = (() => {
  const HOUR = 36e5, DAY = 864e5, LOG_MAX = 300, TREATS_MAX = 30, TREAT_LEN = 80;
  const YOUNG = 12e4, SPAN = 6e5, BURST = 10, DAY_CAP = 40; // see above
  const SURE = 8, MIN_GAP = 2, CHANCE = 1 / 5, TREAT_CHANCE = 1 / 3;
  /** The plants: id, picture, and how common (weight). Names are in js/review/rewards.js. */
  const PLANTS = [["seedling", "🌱", 10], ["herb", "🌿", 10], ["clover", "☘️", 10], ["daisy", "🌼", 10], ["tulip", "🌷", 10], ["sunflower", "🌻", 8], ["rose", "🌹", 8], ["blossom", "🌸", 8], ["hibiscus", "🌺", 6],
    ["cactus", "🌵", 6], ["tomato", "🍅", 6], ["strawberry", "🍓", 6], ["grapes", "🍇", 5], ["mushroom", "🍄", 4], ["tree", "🌳", 4], ["ladybird", "🐞", 3], ["bee", "🐝", 3], ["butterfly", "🦋", 2], ["luckyclover", "🍀", 1]].map(([id, pic, w]) => ({ id, pic, w }));
  /** Days from the day `today` to the task's due day; null without one. */
  const dueIn = (t, today) => (t.due ? Math.round((Date.parse(String(t.due).slice(0, 10)) - Date.parse(today)) / DAY) : null);
  const num = v => (Number.isFinite(v) && v > 0 ? v : 0);
  const important = t => !!t.starred || (Array.isArray(t.tags) && t.tags.includes("important"));
  /** Days since the task was last touched before it was finished. */
  const rested = (t, now) => Math.floor((now - (t.updatedAt || t.createdAt || now)) / DAY);

  /** Points for finishing task t (as it was just before): 10, and more for what is harder to start. At most 40. */
  function pointsFor(t, now) {
    return Math.min(40, 10 + (important(t) ? 5 : 0) + Math.min(10, 2 * num(t.pushCount)) + (rested(t, now) >= 30 ? 5 : 0) + Math.min(10, (Array.isArray(t.steps) ? t.steps.length : 0)) + (num(t.estimate) >= 60 ? 5 : 0));
  }
  /** The level for a number of points, with the points at which it began and at which the next one starts (50, 200, 450, …). */
  function level(points) { const n = Math.floor(Math.sqrt(num(points) / 50)) + 1; return { n, from: 50 * (n - 1) * (n - 1), to: 50 * n * n }; }

  /* The hidden rewards: id → whether finishing t found it. c: {t, now, today, hour, st (the state after), gap (days since the
     task finished before, null for the first), inboxLeft, projectLeft (open tasks left in its project, null without one)} */
  const lately = (st, now, span) => Object.values(st.log).filter(x => !x.off && now - x.at <= span).length;
  const REWARDS = {
    first: c => c.st.done >= 1, ten: c => c.st.done >= 10, fifty: c => c.st.done >= 50, twofifty: c => c.st.done >= 250, thousand: c => c.st.done >= 1000,
    frog: c => num(c.t.pushCount) >= 5, dust: c => rested(c.t, c.now) >= 60, stairs: c => Array.isArray(c.t.steps) && c.t.steps.length >= 5,
    early: c => c.hour >= 5 && c.hour < 8, ahead: c => dueIn(c.t, c.today) >= 3, ontheday: c => dueIn(c.t, c.today) === 0,
    big: c => num(c.t.estimate) >= 120, planned: c => c.ifThen === true, chosen: c => c.inPlan === true, three: c => lately(c.st, c.now, HOUR) >= 3, inbox: c => c.t.status === "inbox" && c.inboxLeft === 0, finisher: c => c.projectLeft === 0,
    around: c => Object.keys(c.st.projects).length >= 5, back: c => c.gap !== null && c.gap >= 7, garden: c => Object.keys(c.st.plants).length >= 10,
  };

  /** A plant for the random numbers r (0 to 1): by weight, one not found yet three times as likely. → its id */
  function pick(plants, r) {
    const w = PLANTS.map(p => Number(p.w) * (Object.hasOwn(plants, p.id) ? 1 : 3)); let x = r * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return PLANTS[i].id; }
    return PLANTS[PLANTS.length - 1].id;
  }
  /** The stored state with every field present (a damaged or missing field starts empty). → a new object */
  function clean(s) {
    const o = k => (s && s[k] && typeof s[k] === "object" && !Array.isArray(s[k]) ? Object.assign({}, s[k]) : {}), x = s || {};
    return { points: num(x.points), done: num(x.done), since: num(x.since), log: o("log"), plants: o("plants"), found: o("found"), projects: o("projects"), last: num(x.last), treats: treats(x.treats), hints: x.hints === true };
  }
  /** The person's own treats: trimmed texts, no empty or double ones, at most TREATS_MAX of TREAT_LEN characters. */
  function treats(list) { return [...new Set((Array.isArray(list) ? list : []).filter(x => typeof x === "string").map(x => x.replace(/\s+/g, " ").trim().slice(0, TREAT_LEN)).filter(Boolean))].slice(0, TREATS_MAX); }

  /** Why finishing c.t does not count: "again" (counted already), "before" (finished once in the past), "young", "burst", "day"; "" when it counts. */
  function why(st, c) {
    const x = Object.hasOwn(st.log, c.t.id) ? st.log[c.t.id] : null; if (x) return x.off ? "" : "again";
    if (c.doneBefore) return "before";
    if (c.t.createdAt && c.now - c.t.createdAt < YOUNG) return "young";
    return lately(st, c.now, SPAN) >= BURST ? "burst" : lately(st, c.now, DAY) >= DAY_CAP ? "day" : "";
  }
  /** Add (by 1) or take back (by -1) what the log entry x gave. Changes st. */
  function apply(st, x, by, today) {
    st.points = Math.max(0, st.points + by * x.p); st.done = Math.max(0, st.done + by);
    st.since = by > 0 ? (x.pl ? 0 : st.since + 1) : x.pl ? num(x.was) : Math.max(0, st.since - 1);
    if (x.pl) { const n = num(st.plants[x.pl]) + by; if (n > 0) st.plants[x.pl] = n; else delete st.plants[x.pl]; }
    (x.f || []).forEach(id => { if (by > 0) st.found[id] = st.found[id] || today; else delete st.found[id]; });
    if (x.pj) { if (by > 0) st.projects[x.pj] = 1; else delete st.projects[x.pj]; }
  }
  /** Finish a task. c: {t (as it was just before), now, today, hour, inboxLeft, projectLeft, doneBefore, ifThen (it has an
   *  if-then plan), inPlan (it was in today's plan)}; rnd() → 0 to 1.
   *  → {st (the new state), got (points), plant (id or null), isNew, treat (text or null), found: [reward ids], why} */
  function finish(state, c, rnd = Math.random) {
    const st = clean(state), t = c.t, no = why(st, c); const out = { st, got: 0, plant: null, isNew: false, treat: null, found: [], why: no };
    if (no) return out;
    if (Object.hasOwn(st.log, t.id)) { const x = Object.assign({}, st.log[t.id], { at: c.now }); delete x.off; st.log[t.id] = x; apply(st, x, 1, c.today); return Object.assign(out, { got: x.p }); } // after Undo: as before, no second surprise
    const gap = st.last ? Math.floor((c.now - st.last) / DAY) : null; const x = { p: pointsFor(t, c.now), at: c.now, was: st.since };
    if (t.projectId && Object.keys(st.projects).length < 5 && !Object.hasOwn(st.projects, t.projectId)) x.pj = t.projectId;
    if (st.since + 1 >= SURE || (st.since + 1 >= MIN_GAP && rnd() < CHANCE)) { x.pl = out.plant = pick(st.plants, rnd()); out.isNew = !Object.hasOwn(st.plants, x.pl); if (st.treats.length && rnd() < TREAT_CHANCE) out.treat = st.treats[Math.min(st.treats.length - 1, Math.floor(rnd() * st.treats.length))]; }
    apply(st, x, 1, c.today); st.last = c.now; st.log[t.id] = x;
    const old = Object.keys(st.log).sort((a, b) => st.log[a].at - st.log[b].at); while (old.length > LOG_MAX) delete st.log[old.shift()];
    const ctx = Object.assign({ inboxLeft: null, projectLeft: null }, c, { st, gap });
    out.found = Object.keys(REWARDS).filter(id => !Object.hasOwn(st.found, id) && REWARDS[id](ctx)); if (out.found.length) { x.f = out.found; x.f.forEach(id => { st.found[id] = c.today; }); }
    return Object.assign(out, { got: x.p });
  }
  /** Undo or reopen: take back all that finishing task id gave. → the new state, or null when it gave nothing */
  function takeBack(state, id) {
    const st = clean(state), x = Object.hasOwn(st.log, id) ? st.log[id] : null; if (!x || x.off) return null;
    st.log[id] = Object.assign({}, x, { off: 1 }); apply(st, x, -1, ""); return st;
  }
  return { PLANTS, REWARDS: Object.keys(REWARDS), SURE, LOG_MAX, BURST, DAY_CAP, pointsFor, level, pick, clean, treats, finish, takeBack };
})();
try { module.exports = RewardsCore; } catch (e) { /* browser */ }
