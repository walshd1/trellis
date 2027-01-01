/* The coach, the pure part (prefix coach): the rules behind the Coach page of js/review/coach.js. No DOM and no globals
 * besides its own name: the first file of the Lazy group "coach" (registered by js/review/flows.js; loads on first use,
 * or when the browser is idle while Coaching mode is on), and a CommonJS module in Node for its unit tests.
 *
 * What it works out from the task list, never changing it:
 *   - the Eisenhower quadrant of a task (the tags urgent and important, as the Eisenhower board reads them), which open
 *     tasks have not been sorted yet, and what the due date says about urgency (so the question asked is "does it
 *     matter?", and urgency is a fact shown beside it, not a feeling);
 *   - the vital few: how many tasks 20% of a list is, and which few projects hold most of the finished work;
 *   - a day plan in one of three shapes (1-3-5, six in order, one frog and two more), the size of a task from its
 *     estimate, and whether the plan fits the hours the day has, corrected by how long tasks really took;
 *   - one task to do now, with the reasons for it (so a long list does not have to be chosen from), quick wins (an
 *     estimate of five minutes or less) and stuck tasks (postponed often, or open and untouched for long);
 *   - which tasks suit an AI assistant (a first draft to check), which only in part, and which need a person, from the
 *     words of the title, with a prompt built from the task;
 *   - neglected tasks (open and untouched for a month) and what the answers to five questions allow for each: is it
 *     still needed, what happens if it is never done, by when, am I the right person, what is the next action;
 *   - nudges that depend on the body and the time of day: a break after a long run of focus, a task matched to the energy
 *     the person reports, the evening's close of the day, a plan that slipped (said without blame), a fresh start;
 *   - how estimates compare with the time tracked, and the hours of the day most work is finished in;
 *   - observations: at most a handful of plain statements about the list, each with the numbers behind it, ordered by
 *     weight, of which the page shows one at a time;
 *   - which method suits the answers of the short quiz.
 *
 * Data (settings.coach, kept on this device; not in lib/sync-merge.js SYNC_KEYS):
 *   {sorted: {taskId: "YYYY-MM-DD"} (tasks sorted as neither urgent nor important and kept), hide: {observationId:
 *    "YYYY-MM-DD"} (hidden until that day), hours (the hours a day has for tasks, default 6), shape ("135" | "six" |
 *    "frog"), method (the quiz's answer), planned ("YYYY-MM-DD", the last day a plan was made), closed ("YYYY-MM-DD",
 *    the last day closed), energy: {day, level: "low" | "ok" | "high"} (today's answer), snooze: {nudgeId: ms} (put off
 *    until then), body (false: no nudges about the body), asked: {taskId: "YYYY-MM-DD"} (a neglected task was asked
 *    about and kept that day)}
 * settings.coachMode (true: Coaching mode is on. Off, the default, the Coach page shows only the switch and the methods,
 *   and nothing is suggested anywhere).
 * Tests: test/coach-core.test.js (COA-xx); the page: test/coach.smoke.js (COS-xx). */
"use strict";
const CoachCore = (() => {
  const DAY = 864e5;
  const day = s => (s ? String(s).slice(0, 10) : "");
  const ms = d => Date.parse(d + "T00:00:00Z");
  /** Whole days from day a to day b ("YYYY-MM-DD"); negative when b is before a. */
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
  const open = t => !!t && !t.deletedAt && t.status !== "done" && t.status !== "archived";
  /** Open tasks that are work to do: not reference material, not parked in Someday. */
  const active = t => open(t) && t.status !== "reference" && t.status !== "someday";
  const has = (t, tag) => Array.isArray(t.tags) && t.tags.includes(tag);
  const median = a => { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };

  /* ----- Eisenhower ----- */
  const QUADRANTS = ["do", "plan", "delegate", "drop"];
  /** The quadrant the tags urgent and important put a task in: do, plan, delegate or drop. */
  const quadrant = t => (has(t, "important") ? (has(t, "urgent") ? "do" : "plan") : has(t, "urgent") ? "delegate" : "drop");
  /** Active tasks nobody has sorted: neither tag, and not kept as "neither" before. Oldest first, at most max. */
  function unsorted(tasks, sorted = {}, max = Infinity) {
    return tasks.filter(t => active(t) && !has(t, "urgent") && !has(t, "important") && !Object.hasOwn(sorted || {}, t.id))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).slice(0, max);
  }
  /** What the dates say about urgency: {kind: "overdue" | "soon" | "later" | "none", days} (days until the due date;
   *  soon = within the next three days). A task with no due date is "none": nothing outside makes it urgent. */
  function urgency(t, today) {
    const d = day(t.due); if (!d) return { kind: "none", days: null };
    const n = daysBetween(today, d);
    return { kind: n < 0 ? "overdue" : n <= 3 ? "soon" : "later", days: n };
  }
  /** The tags of task t after sorting it as important and / or urgent (other tags kept, in order). */
  function sortTags(t, important, urgent) {
    const rest = (t.tags || []).filter(x => x !== "urgent" && x !== "important");
    return rest.concat(important ? ["important"] : [], urgent ? ["urgent"] : []);
  }

  /* ----- the vital few ----- */
  /** How many tasks to pick from a list of n: a fifth, at least one, at most ten. */
  const vitalQuota = n => (n > 0 ? Math.min(10, Math.max(1, Math.round(n * 0.2))) : 0);
  /** Where finished work went in the days before now: the smallest set of projects holding at least 80% of the tasks
   *  completed. → {total, projects: [{id (null: no project), n}], top (how many of them make up the 80%), share}. */
  function vitalProjects(tasks, now, days = 30) {
    const by = new Map(); let total = 0;
    tasks.forEach(t => { if (t && !t.deletedAt && t.completedAt && now - t.completedAt <= days * DAY && t.completedAt <= now) { const k = t.projectId || null; by.set(k, (by.get(k) || 0) + 1); total++; } });
    const projects = [...by].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
    let acc = 0, top = 0; while (top < projects.length && acc < total * 0.8) acc += projects[top++].n;
    return { total, projects, top, share: total ? acc / total : 0 };
  }

  /* ----- the day plan ----- */
  const SHAPES = { 135: [["big", 1], ["medium", 3], ["small", 5]], six: [["ranked", 6]], frog: [["frog", 1], ["after", 2]] };
  /** The slots of a shape, in order: [{slot, n}]. */
  const slots = shape => (SHAPES[shape] || SHAPES[135]).map(([slot, n]) => ({ slot, n }));
  /** A task's size from its estimate in minutes: big (90 or more), medium (30 to 89), small (less, or no estimate). */
  const sizeOf = t => ((+t.estimate || 0) >= 90 ? "big" : (+t.estimate || 0) >= 30 ? "medium" : "small");
  /** How much a task asks to be done first: due or overdue, important, priority, postponed, age. Higher is sooner. */
  function weight(t, today) {
    const u = urgency(t, today);
    return (u.kind === "overdue" ? 40 : u.kind === "soon" ? 30 - u.days * 3 : 0) + (has(t, "important") ? 25 : 0) + (+t.priority || 0) * 4
      + Math.min(15, (+t.pushCount || 0) * 3) + Math.min(10, t.createdAt ? Math.floor((ms(today) - t.createdAt) / (7 * DAY)) : 0) + (t.focused ? 12 : 0);
  }
  /** The tasks a day plan chooses from: active, started, not waiting on someone; heaviest first, at most max. Inbox
   *  items come after every clarified task: they have not been looked at yet, but for someone who keeps everything in
   *  the Inbox they are the list. */
  function candidates(tasks, today, max = 40) {
    return tasks.filter(t => active(t) && t.status !== "waiting" && !(day(t.start) > today))
      .map(t => ({ t, w: weight(t, today) })).sort((a, b) => +(a.t.status === "inbox") - +(b.t.status === "inbox") || b.w - a.w || (a.t.createdAt || 0) - (b.t.createdAt || 0)).slice(0, max).map(x => x.t);
  }
  /** The frog: the important task put off most. Postponements count most, then importance and estimate. → task or null. */
  function frog(tasks, today) {
    const c = candidates(tasks, today, Infinity).map(t => ({ t, w: (+t.pushCount || 0) * 10 + (has(t, "important") ? 20 : 0) + (+t.priority || 0) * 5 + Math.min(20, (+t.estimate || 0) / 6) + Math.min(10, t.createdAt ? (ms(today) - t.createdAt) / (7 * DAY) : 0) }));
    c.sort((a, b) => b.w - a.w);
    return c.length && c[0].w > 0 ? c[0].t : null;
  }
  /** A first proposal for a shape: {slot: [task ids]}. 1-3-5 fills each size from the tasks of that size (then from what
   *  is left); six in order takes the six heaviest; the frog shape takes the frog and the two heaviest others. */
  function propose(shape, tasks, today) {
    const pool = candidates(tasks, today); const out = {}; const used = new Set();
    const take = (slot, n, pick) => { out[slot] = []; pool.forEach(t => { if (out[slot].length < n && !used.has(t.id) && pick(t)) { out[slot].push(t.id); used.add(t.id); } }); };
    if (shape === "six") take("ranked", 6, () => true);
    else if (shape === "frog") { const f = frog(tasks, today); out.frog = f ? [f.id] : []; if (f) used.add(f.id); take("after", 2, () => true); }
    else { slots(135).forEach(({ slot, n }) => take(slot, n, t => sizeOf(t) === slot)); slots(135).forEach(({ slot, n }) => { pool.forEach(t => { if (out[slot].length < n && !used.has(t.id) && slot !== "big") { out[slot].push(t.id); used.add(t.id); } }); }); }
    return out;
  }
  const SLACK = 0.7; // the share of a day a plan may take
  /** Whether a plan fits the day. tasks: the planned tasks; hours: what the day has; ratio: how long tasks really take
   *  against their estimates (calibration().ratio, 1 when unknown). → {minutes (estimated), real (corrected), room
   *  (minutes the day has), unknown (tasks with no estimate), over (true when real is more than the room)}. fill: the
   *  share of the day a plan may take (SLACK, 0.7, leaves room for what comes up; 1 counts the whole day). */
  function capacity(tasks, hours, ratio = 1, fill = 1) {
    const minutes = tasks.reduce((a, t) => a + (+t.estimate || 0), 0);
    const real = Math.round(minutes * (ratio > 0 ? ratio : 1)); const room = Math.round((+hours > 0 ? +hours : 6) * 60 * (fill > 0 && fill <= 1 ? fill : 1));
    return { minutes, real, room, unknown: tasks.filter(t => !(+t.estimate > 0)).length, over: real > room };
  }

  /* ----- quick wins and stuck tasks ----- */
  /** Tasks that take five minutes or less by their estimate, shortest first. */
  const quickWins = (tasks, today, max = 20) => candidates(tasks, today, Infinity).filter(t => +t.estimate > 0 && +t.estimate <= 5).sort((a, b) => a.estimate - b.estimate).slice(0, max);
  /** Tasks that keep not happening: postponed three times or more, or active, older than 30 days and untouched for 21.
   *  → [{t, pushed, age (days)}], most postponed first. */
  function stuck(tasks, today, now, max = 10) {
    return tasks.filter(t => active(t) && t.status !== "waiting").map(t => ({ t, pushed: +t.pushCount || 0, age: t.createdAt ? Math.floor((now - t.createdAt) / DAY) : 0, idle: t.updatedAt ? Math.floor((now - t.updatedAt) / DAY) : 0 }))
      .filter(x => x.pushed >= 3 || (x.age >= 30 && x.idle >= 21)).sort((a, b) => b.pushed - a.pushed || b.age - a.age).slice(0, max).map(({ t, pushed, age }) => ({ t, pushed, age }));
  }
  const REASONS = ["big", "unclear", "dread", "dull", "blocked", "unneeded", "tired", "distracted", "perfect"];
  /** Why a task is worth doing now, as ids the page puts into words: overdue, soon, important, priority, postponed,
   *  focused, quick (five minutes or less). */
  function reasons(t, today) {
    const u = urgency(t, today); const out = [];
    if (u.kind === "overdue" || u.kind === "soon") out.push(u.kind);
    if (has(t, "important")) out.push("important");
    if ((+t.priority || 0) >= 3) out.push("priority");
    if ((+t.pushCount || 0) >= 3) out.push("postponed");
    if (t.focused) out.push("focused");
    if (+t.estimate > 0 && +t.estimate <= 5) out.push("quick");
    return out;
  }
  /** One task to do now, so nobody has to choose from a list: the heaviest candidate not in skip (ids already turned
   *  down), matched to energy ("low", "ok", "high" or "") when it is given. begun: ids of started tasks (started()),
   *  limit: how many may be in progress (0: no limit). → {t, reasons, left (how many others)} or null. */
  function whatNow(tasks, today, skip = [], energy = "", begun = [], limit = 0) {
    const c = candidates(tasks, today, Infinity).filter(t => !skip.includes(t.id)); if (!c.length) return null;
    /* At or over the limit on started tasks, the next task is one already started: finishing comes before starting. */
    if (limit > 0 && begun.length >= limit) { const f = c.find(x => begun.includes(x.id)); if (f) return { t: f, reasons: ["finish"].concat(reasons(f, today)), left: c.length - 1 }; }
    /* Match the task to the energy the person reports: low → the heaviest task of half an hour or less (else the first
       that is not big); high → the one put off most (the frog), when there is one worth the name. */
    let t = c[0], why = [];
    if (energy === "low") { const small = c.find(x => +x.estimate > 0 && +x.estimate <= 30) || c.find(x => sizeOf(x) !== "big"); if (small) { t = small; why = ["lowEnergy"]; } }
    else if (energy === "high") { const f = frog(c, today); if (f && ((+f.pushCount || 0) >= 2 || sizeOf(f) === "big")) { t = f; why = ["highEnergy"]; } }
    return { t, reasons: why.concat(reasons(t, today)), left: c.length - 1 };
  }
  /** The text an if-then plan adds to a task's notes: "If <when>, then I will <what>." (both trimmed; "" when one is empty). */
  function ifThen(when, what, words = ["If", "then I will"]) {
    const a = String(when || "").trim().replace(/(?<![.,;])[.,;]+$/, ""), b = String(what || "").trim().replace(/(?<!\.)\.+$/, "");
    return a && b ? `${words[0]} ${a}, ${words[1]} ${b}.` : "";
  }

  /* ----- handing work to an AI assistant ----- */
  /* Words in a task's title that say what kind of work it is (English; a title in another language matches none and is
     left as "unknown"). good: text and information work an assistant does well as a first draft. keep: work that needs a
     person (being there, a relationship, a signature, money, health, a decision someone answers for). care: private
     material that should not be pasted into a service without thought. */
  const AI_WORDS = {
    good: /\b(draft|write|rewrite|reword|summari[sz]e|summary|outline|brainstorm|ideas? for|research|compare|comparison|translate|proofread|edit|review (the )?(text|draft|doc|document|copy)|explain|list of|plan (the|a|an|for)|agenda|template|checklist|describe|reply to|respond to|email|letter|cover letter|blog|post|report|slides?|presentation|spreadsheet|formula|regex|script|code|refactor|debug|test cases?|documentation|docs|notes from|minutes|rename|categori[sz]e|tag)\b/i,
    keep: /\b(call|phone|ring|meet|meeting with|visit|buy|pick up|collect|drop off|deliver|pay|sign|book|appointment|doctor|dentist|vet|gym|run|walk|clean|tidy|wash|cook|fix|repair|install|assemble|pack|post (the|a) (letter|parcel)|interview|hire|fire|fired|firing|apologi[sz]e|thank|decide|approve|negotiate|vote|attend|drive|travel|bank|tax return)\b/i,
    care: /\b(password|passport|salary|payroll|medical|diagnosis|health record|bank|account number|contract|legal|lawsuit|confidential|nda|secret|ssn|national insurance|tax|invoice|client data|customer data|personal data|hr|disciplinary|performance review)\b/i,
  };
  /** How well a task suits an AI assistant, from the words of its title: {fit: "good" (a first draft to check) | "partly"
   *  (an assistant can prepare it; a person does it) | "poor" | "unknown", why: [ids], care (true: private material)}.
   *  why ids: draft (text or information work), human (needs a person), private. A guess from words, never a rule. */
  function aiFit(t) {
    const title = String((t && t.title) || ""); const good = AI_WORDS.good.test(title), keep = AI_WORDS.keep.test(title), care = AI_WORDS.care.test(title);
    const why = [].concat(good ? ["draft"] : [], keep ? ["human"] : [], care ? ["private"] : []);
    return { fit: good && !keep ? "good" : good && keep ? "partly" : keep ? "poor" : "unknown", why, care };
  }
  /** The ready tasks sorted into what an assistant could take: {good: [task], partly: [task], poor: [task]} (at most max
   *  each; tasks whose words say nothing are left out). */
  function aiSplit(tasks, today, max = 15) {
    const out = { good: [], partly: [], poor: [] };
    candidates(tasks, today, Infinity).forEach(t => { const f = aiFit(t).fit; if (out[f] && out[f].length < max) out[f].push(t); });
    return out;
  }
  /** A prompt for an assistant, built from a task: what to produce, the notes as context, and a request to ask before
   *  assuming. words: [intro, context label, closing] in the interface language. Nothing is sent; the page copies it. */
  function aiPrompt(t, words) {
    const notes = String(t.notes || "").trim().slice(0, 4000);
    return [words[0] + " " + String(t.title || "").trim(), notes ? words[1] + "\n" + notes : "", words[2]].filter(Boolean).join("\n\n");
  }

  /* ----- what the history says ----- */
  /** Estimates against tracked time over finished tasks that have both (minutes). → {n, ratio (the median of spent /
   *  estimate, 0 with fewer than five samples), over (share that took longer than estimated)}. */
  function calibration(tasks) {
    const r = tasks.filter(t => t && !t.deletedAt && t.completedAt && +t.estimate > 0 && +t.timeSpent > 0).map(t => t.timeSpent / t.estimate).filter(x => x > 0.05 && x < 20);
    return { n: r.length, ratio: r.length >= 5 ? Math.round(median(r) * 100) / 100 : 0, over: r.length ? r.filter(x => x > 1).length / r.length : 0 };
  }
  /** The three hours in a row most tasks were finished in, over the days before now (hourOf: ms → 0..23, the user's
   *  clock). → {n, from (the first hour), share}, or null with fewer than 20 completions. */
  function peakHours(tasks, now, hourOf, days = 60) {
    const h = Array(24).fill(0); let n = 0;
    tasks.forEach(t => { if (t && !t.deletedAt && t.completedAt && t.completedAt <= now && now - t.completedAt <= days * DAY) { h[hourOf(t.completedAt)]++; n++; } });
    if (n < 20) return null;
    let best = 0, from = 0; for (let i = 0; i <= 21; i++) { const s = h[i] + h[i + 1] + h[i + 2]; if (s > best) { best = s; from = i; } }
    return { n, from, share: best / n };
  }

  /* ----- observations ----- */
  /** Plain statements about the list, heaviest first: [{id, w, session? (the guided session that answers it), route?
   *  (a page that does), …numbers}]. s: {tasks, today, now, settings, focusLimit}. Observations hidden until a later day
   *  (settings.coach.hide) are left out. Nothing here counts streaks or missed days. */
  function observations(s) {
    const { tasks, today, now } = s; const st = s.settings || {}; const co = st.coach || {}; const out = [];
    const act = tasks.filter(active); const add = (id, w, more) => { if (!(co.hide && co.hide[id] > today)) out.push(Object.assign({ id, w }, more)); };
    const inbox = tasks.filter(t => open(t) && t.status === "inbox").length;
    if (inbox >= 10) add("inbox", 50 + Math.min(20, inbox), { n: inbox, route: "inbox" });
    const overdue = act.filter(t => day(t.due) && day(t.due) < today);
    if (overdue.length >= 3) add("overdue", 55 + Math.min(20, overdue.length), { n: overdue.length, oldest: Math.max(...overdue.map(t => daysBetween(day(t.due), today))), session: "sort" });
    const un = unsorted(tasks, co.sorted); const nextish = act.filter(t => t.status !== "waiting");
    if (nextish.length >= 12 && un.length / nextish.length >= 0.6) add("unsorted", 45, { n: un.length, of: nextish.length, session: "sort" });
    const urgentOnly = act.filter(t => has(t, "urgent")).length, planQ = act.filter(t => quadrant(t) === "plan").length;
    if (urgentOnly >= 5 && planQ === 0) add("noPlan", 40, { n: urgentOnly, session: "sort" });
    const st0 = stuck(tasks, today, now);
    if (st0.length) add("stuck", 35 + Math.min(20, st0[0].pushed * 3), { n: st0.length, id0: st0[0].t.id, title: st0[0].t.title || "", pushed: st0[0].pushed, session: "unstick" });
    const focused = act.filter(t => t.focused).length;
    if (co.planned !== today && !focused && nextish.length >= 5) add("noPlanToday", 48, { n: nextish.length, session: "plan" });
    const dueToday = act.filter(t => day(t.due) === today || day(t.myDay) === today || t.focused);
    const cal = calibration(tasks); const cap = capacity(dueToday, co.hours, cal.ratio || 1, co.slack === false ? 1 : SLACK);
    if (dueToday.length >= 3 && cap.over) add("tooMuch", 60, { n: dueToday.length, real: cap.real, room: cap.room, session: "plan" });
    if (cal.ratio >= 1.3) add("estimates", 25, { ratio: cal.ratio, n: cal.n });
    const quick = quickWins(tasks, today).length; if (quick >= 3) add("quick", 20, { n: quick, session: "quick" });
    const last = day(st.lastReview); if (act.length >= 10 && (!last || daysBetween(last, today) >= 10)) add("review", 30, { days: last ? daysBetween(last, today) : null, route: "review" });
    const waiting = act.filter(t => t.status === "waiting" && t.updatedAt && now - t.updatedAt >= 14 * DAY).length;
    if (waiting >= 3) add("waiting", 22, { n: waiting, route: "waiting" });
    const neg = neglected(tasks, today, now, co.asked);
    if (neg.length >= 3) add("neglected", 42 + Math.min(15, neg.length), { n: neg.length, of: act.length, oldest: daysBetween(day(new Date(neg[0].updatedAt || neg[0].createdAt).toISOString()), today), session: "ask" });
    if (+co.cap > 0 && act.length > +co.cap) add("overCap", 58, { n: act.length, cap: +co.cap, over: act.length - +co.cap, session: "ask" });
    const vg = vagueTasks(tasks, co.clear, s.english !== false); if (vg.length >= 3) add("vague", 33, { n: vg.length, title: vg[0].title || "", session: "sharpen" });
    const wip = started(tasks, s.begun || []); const lim = wipLimit(co);
    if (lim && wip.length > lim) add("wip", 46, { n: wip.length, limit: lim, session: "finish" });
    const nc = noFollowUp(tasks, co.nochase); if (nc.length) add("noChase", 24 + Math.min(10, nc.length), { n: nc.length, session: "chase" });
    const sd = somedayDue(tasks, today, now, co.seen); if (sd.length >= 3) add("someday", 18, { n: sd.length, session: "someday" });
    const vp = vitalProjects(tasks, now); if (vp.total >= 15 && vp.projects.length >= 4 && vp.top <= Math.ceil(vp.projects.length / 3)) add("vital", 15, { top: vp.top, of: vp.projects.length, share: Math.round(vp.share * 100), session: "vital" });
    return out.sort((a, b) => b.w - a.w);
  }

  /* ----- neglected tasks ----- */
  /** Open tasks nobody has touched for days (30) or more: active, not waiting on someone, not in Today's Focus, and not
   *  asked about (asked: {taskId: "YYYY-MM-DD"}) in the last 30 days. Oldest first, at most max. A long list of these is
   *  what makes a to-do list a burden; each deserves a decision, not a move to another list. */
  function neglected(tasks, today, now, asked, days = 30, max = Infinity) {
    const a = asked || {};
    return tasks.filter(t => active(t) && t.status !== "waiting" && !t.focused && now - (t.updatedAt || t.createdAt || now) >= days * DAY
      && !(Object.prototype.hasOwnProperty.call(a, t.id) && daysBetween(a[t.id], today) < 30))
      .sort((x, y) => (x.updatedAt || x.createdAt || 0) - (y.updatedAt || y.createdAt || 0)).slice(0, max);
  }
  /* The questions a neglected task is asked, in order. needed: is it still needed? cost: what happens if it is never
     done? when: by when? who: am I the right person? next: what is the next action? */
  const ASK_STEPS = ["needed", "cost", "when", "who", "next"];
  /** What the answers so far allow for a neglected task: {archive, someday, handover, next (the step to ask next, or
   *  null)}. a: {needed: "yes" | "no" | "unsure", cost: "matters" | "nothing" | "nice", when: "YYYY-MM-DD" | "none",
   *  who: "me" | "other"}. handover: someone else should do it: a hand-off (the same thing as delegating), which
   *  transfers the whole task so that it leaves the list. Waiting For is not that: it is for a task that stays mine
   *  while I wait for input, and the page offers it at the next-action step. Someday is offered only for a task that is wanted, has no date and that nothing depends on:
   *  parking a task to feel better is not a decision. */
  function askState(a) {
    const x = a || {};
    if (x.needed === "no" || x.cost === "nothing") return { archive: true, someday: false, handover: false, next: null };
    if (!x.needed) return { archive: false, someday: false, handover: false, next: "needed" };
    if (!x.cost) return { archive: false, someday: false, handover: false, next: "cost" };
    if (!x.when) return { archive: false, someday: false, handover: false, next: "when" };
    const someday = x.cost === "nice" && x.when === "none";
    if (!x.who) return { archive: false, someday, handover: false, next: "who" };
    return { archive: false, someday, handover: x.who === "other", next: x.who === "me" ? "next" : null };
  }

  /* ----- nudges: the body and the time of day ----- */
  /** The current unbroken run of focus: sessions ([{start (ms), minutes}], today's) that follow each other with gaps
   *  under ten minutes, the last ending under ten minutes before now. → minutes (0 when the last break was longer). */
  function focusRun(sessions, now) {
    const GAP = 10 * 60000; let edge = now, total = 0;
    (sessions || []).filter(x => x && x.start <= now && x.minutes > 0).sort((a, b) => b.start - a.start).some(x => {
      const end = x.start + x.minutes * 60000; if (edge - Math.min(end, edge) >= GAP) return true;
      total += x.minutes; edge = x.start; return false;
    });
    return Math.round(total);
  }
  /** What the day so far looks like: {done: [tasks finished today], open: [tasks of today's plan (My Day today, or in
   *  Today's Focus) still open], late: [tasks of yesterday's plan still open]}. dayOf(ms) → the local "YYYY-MM-DD". */
  function dayState(tasks, today, dayOf) {
    const yesterday = dayOf(ms(today) - DAY / 2);
    return { done: tasks.filter(t => !t.deletedAt && t.status === "done" && t.completedAt && dayOf(t.completedAt) === today),
      open: tasks.filter(t => active(t) && (day(t.myDay) === today || t.focused)), late: tasks.filter(t => active(t) && day(t.myDay) === yesterday && !t.focused) };
  }
  /** Timely nudges, heaviest first, in the shape of observations plus nudge: true: [{id, w, nudge, session?, …numbers}].
   *  s: {tasks, today, now, hour (0 to 23, local), weekday (0 = Sunday), dom (day of the month), settings, sessions
   *  (today's focus sessions), dayOf}. Ids: late (it is night: stop), break (fifty minutes of focus in one run),
   *  planDone (today's plan is finished), close (evening: close the day), lapse (yesterday's plan has open tasks),
   *  lowEnergy (energy reported low), progress (part of today's plan is done), energy (not asked yet today),
   *  freshStart (a Monday or the first of a month). A nudge put off (settings.coach.snooze[id] > now) is left out; with
   *  settings.coach.body === false the ones about the body (late, break, lowEnergy, energy) are too. None of them
   *  counts a streak or a missed day. */
  function nudges(s) {
    const { tasks, today, now, hour } = s; const co = (s.settings || {}).coach || {}; const out = [];
    const body = co.body !== false; const add = (id, w, more) => { if (!(co.snooze && co.snooze[id] > now)) out.push(Object.assign({ id, w, nudge: true }, more)); };
    const d = dayState(tasks, today, s.dayOf || (m => new Date(m).toISOString().slice(0, 10)));
    const energy = co.energy && co.energy.day === today ? co.energy.level : "";
    if (body && (hour >= 22 || hour < 5)) add("late", 90, { session: "close" });
    const run = focusRun(s.sessions, now); if (body && run >= 50) add("break", 80, { minutes: run, session: "reset" });
    const planned = d.open.length + d.done.filter(t => day(t.myDay) === today).length, doneOfPlan = planned - d.open.length;
    if (planned >= 2 && !d.open.length) add("planDone", 62, { n: planned });
    if (hour >= 17 && hour < 22 && co.closed !== today && (d.done.length || d.open.length)) add("close", 52, { done: d.done.length, open: d.open.length, session: "close" });
    if (d.late.length && co.planned !== today && hour < 17) add("lapse", 47, { n: d.late.length, session: "plan" });
    if (body && energy === "low") add("lowEnergy", 44, { session: "reset" });
    if (planned >= 2 && doneOfPlan >= 1 && d.open.length) add("progress", 28, { n: doneOfPlan, of: planned });
    if (body && !energy && hour >= 6 && hour < 20) add("energy", 26, {});
    if ((s.weekday === 1 || s.dom === 1) && hour < 17) add("freshStart", 18, { month: s.dom === 1, session: "habit" });
    return out.sort((a, b) => b.w - a.w);
  }
  /** When a nudge put off now may come back: break and lowEnergy after ninety minutes, the others tomorrow (ms). */
  const snoozeUntil = (id, now) => now + (id === "break" || id === "lowEnergy" ? 90 * 60000 : 20 * 3600000);
  /** The lines mental contrasting (WOOP) adds to a task's notes: the best outcome, the obstacle inside, and the plan as
   *  an if-then line. words: [outcome label, obstacle label, if, then]. → "" when nothing was filled in. */
  function woop(outcome, obstacle, plan, words = ["Best outcome:", "What could get in the way:", "If", "then I will"]) {
    const v = x => String(x || "").trim(); const o = v(obstacle).replace(/(?<![.,;])[.,;]+$/, "");
    return [v(outcome) ? words[0] + " " + v(outcome) : "", o && !v(plan) ? words[1] + " " + o : "", ifThen(o, plan, [words[2], words[3]])].filter(Boolean).join("\n");
  }
  /** Where a slow-breathing minute is after elapsed seconds: in for 4, out for 6, six times. → {phase: "in" | "out" |
   *  "done", left (seconds of the phase), cycle (1 to 6)}. */
  function breath(elapsed) {
    const e = Math.max(0, elapsed); if (e >= 60) return { phase: "done", left: 0, cycle: 6 };
    const r = e % 10; return r < 4 ? { phase: "in", left: Math.ceil(4 - r), cycle: Math.floor(e / 10) + 1 } : { phase: "out", left: Math.ceil(10 - r), cycle: Math.floor(e / 10) + 1 };
  }

  /* ----- the quiz ----- */
  const METHODS = ["eisenhower", "pareto", "frog", "135", "six", "timebox", "pomodoro", "twomin", "ifthen", "review"];
  /* question → answer → points per method */
  const QUIZ = {
    trouble: { choosing: { eisenhower: 3, pareto: 2, six: 1 }, starting: { frog: 3, ifthen: 3, pomodoro: 2 }, finishing: { pomodoro: 3, timebox: 2, 135: 1 }, toomuch: { 135: 3, pareto: 3, eisenhower: 2 }, forgetting: { review: 3, twomin: 2 } },
    day: { meetings: { timebox: 3, twomin: 2, 135: 1 }, open: { frog: 2, six: 2, pomodoro: 2 }, interrupted: { 135: 2, twomin: 2, ifthen: 2 } },
    style: { simple: { six: 3, frog: 2, twomin: 1 }, structured: { timebox: 3, eisenhower: 2, review: 2 }, flexible: { 135: 3, pareto: 2 } },
  };
  /** The methods that suit the quiz answers ({trouble, day, style}), best first: [{id, points}] (at most three with points). */
  function recommend(answers) {
    const p = {}; Object.keys(QUIZ).forEach(q => { const a = QUIZ[q][answers && answers[q]]; if (a) Object.keys(a).forEach(m => { p[m] = (p[m] || 0) + a[m]; }); });
    return METHODS.map((id, i) => ({ id, points: p[id] || 0, i })).filter(x => x.points > 0).sort((a, b) => b.points - a.points || a.i - b.i).slice(0, 3).map(({ id, points }) => ({ id, points }));
  }
  /* ----- keeping the list short and startable ----- */
  /* Words an English task title can start with and be an action. Only used for two-word titles, so the list can be short. */
  const VERBS = new Set("add,ask,book,buy,call,cancel,change,check,choose,clean,clear,close,collect,compare,confirm,cook,copy,create,decide,delete,deliver,draft,draw,email,file,fill,find,finish,fix,get,give,install,invite,learn,list,mail,make,measure,meet,merge,message,move,open,order,pack,pay,phone,pick,plan,post,prepare,print,read,record,register,remove,renew,repair,replace,reply,research,return,review,run,scan,schedule,sell,send,set,ship,sign,sort,start,submit,test,text,tidy,update,upload,visit,wash,watch,water,write".split(","));
  /** Why a title is too vague to start on: "short" (one word, such as "Website"), "noVerb" (two words that do not begin
   *  with an action, such as "Mum birthday"; English only) or "" when it reads as something to do. */
  function vague(title, english = true) {
    const w = String(title || "").trim().split(/\s+/).filter(Boolean);
    if (w.length === 1) return "short";
    return english && w.length === 2 && !VERBS.has(w[0].toLowerCase().replace(/[^a-z]/g, "")) ? "noVerb" : "";
  }
  /** The active, clarified tasks (not Inbox, not waiting) whose title is vague and that the person has not called clear
   *  enough (clear: {taskId: 1}). */
  const vagueTasks = (tasks, clear, english = true) => tasks.filter(t => active(t) && t.status !== "inbox" && t.status !== "waiting" && !own(clear, t.id) && vague(t.title, english));
  const own = (o, k) => !!(o && o[k]); // the maps hold 1 or a day, never a falsy value
  /** How many tasks may be in progress at once: settings.coach.wip (0 turns the limit off), 3 when not set. */
  const wipLimit = co => (co && co.wip != null ? Math.max(0, +co.wip || 0) : 3);
  /** Tasks that are started and not finished: active, not waiting, and either some but not all of their steps are done
   *  or they are in begun (ids of tasks with recent focus time). Finishing these comes before starting another. */
  function started(tasks, begun = []) {
    return tasks.filter(t => active(t) && t.status !== "waiting" && t.status !== "inbox" && (begun.includes(t.id) || (Array.isArray(t.steps) && t.steps.some(x => x.done) && t.steps.some(x => !x.done))));
  }
  /** Waiting For tasks with no follow-up date (reviewAt), which are waited for and then forgotten; none: {taskId: 1}
   *  for those the person said need no follow-up. */
  const noFollowUp = (tasks, none) => tasks.filter(t => active(t) && t.status === "waiting" && !t.reviewAt && !own(none, t.id));
  /** Someday tasks to look at again: open, not touched for days (90) or more, and not seen (seen: {taskId:
   *  "YYYY-MM-DD"}) in that time. Oldest first. A Someday list nobody reviews is where tasks go to be forgotten. */
  function somedayDue(tasks, today, now, seen, days = 90) {
    return tasks.filter(t => open(t) && t.status === "someday" && now - (t.updatedAt || t.createdAt || now) >= days * DAY && !(own(seen, t.id) && daysBetween(seen[t.id], today) < days))
      .sort((x, y) => (x.updatedAt || x.createdAt || 0) - (y.updatedAt || y.createdAt || 0));
  }

  /* ----- what works for this person ----- */
  /* The techniques whose use is recorded, and how long (days) a task has to get done for the use to count as worked. */
  const TECH = { five: 3, ifThen: 3, woop: 3, next: 3, plan: 1 };
  /** The log with one more use: {at (ms), tech, id (task)}. The newest max (300) are kept. */
  const logUse = (log, tech, id, now, max = 300) => (Array.isArray(log) ? log : []).concat([{ at: now, tech, id }]).slice(-max);
  /** What the log says per technique: [{tech, used, judged, done, rate}], most used first. A use is judged once its
   *  task is done or its days have passed; it worked when the task was completed within those days. Uses whose task is
   *  gone are left out. rate is done / judged, or null with fewer than min (5) judged uses: too few to say anything. */
  function evidence(log, tasksById, now, min = 5) {
    const by = {};
    (Array.isArray(log) ? log : []).forEach(u => {
      const t = tasksById[u.id]; const days = TECH[u.tech]; if (!t || t.deletedAt || !days) return;
      const r = by[u.tech] = by[u.tech] || { tech: u.tech, used: 0, judged: 0, done: 0, rate: null }; r.used++;
      const ok = t.status === "done" && t.completedAt >= u.at && t.completedAt - u.at <= days * DAY;
      if (ok || now - u.at > days * DAY) { r.judged++; if (ok) r.done++; }
    });
    return Object.keys(by).map(k => by[k]).map(r => Object.assign(r, { rate: r.judged >= min ? Math.round(r.done / r.judged * 100) / 100 : null })).sort((a, b) => b.used - a.used);
  }
  /** How the list itself is doing: {open (active tasks), added and finished (in the last 7 days), net (added -
   *  finished: above zero the list is growing), oldest (days since the oldest active task was created), planned and
   *  planDone (tasks put on a day plan in the 14 days before today, and how many were done within a day)}. */
  function outcomes(tasks, log, today, now) {
    const act = tasks.filter(active); const week = now - 7 * DAY;
    const added = tasks.filter(t => !t.deletedAt && t.status !== "reference" && t.createdAt >= week).length;
    const finished = tasks.filter(t => !t.deletedAt && t.status === "done" && t.completedAt >= week).length;
    const first = act.reduce((a, t) => Math.min(a, t.createdAt || now), now);
    const by = {}; tasks.forEach(t => { by[t.id] = t; });
    const plans = (Array.isArray(log) ? log : []).filter(u => u.tech === "plan" && now - u.at <= 15 * DAY && now - u.at > DAY && by[u.id] && !by[u.id].deletedAt);
    return { open: act.length, added, finished, net: added - finished, oldest: Math.floor((now - first) / DAY), planned: plans.length,
      planDone: plans.filter(u => by[u.id].status === "done" && by[u.id].completedAt >= u.at && by[u.id].completedAt - u.at <= DAY).length };
  }

  /** settings.coach without entries that no longer matter: sorted ids of tasks that are gone or closed, hidden
   *  observations whose day has come, nudges whose snooze is over (now, ms), an energy answer of another day, and the notes about tasks (clear, nochase,
   *  seen) that are closed or gone. → a new object (the input is not changed). */
  function tidy(co, tasksById, today, now = 0) {
    const out = Object.assign({}, co, { sorted: {}, hide: {} });
    if (co && co.asked) { out.asked = {}; Object.keys(co.asked).forEach(id => { if (active(tasksById[id]) && daysBetween(co.asked[id], today) < 30) out.asked[id] = co.asked[id]; }); }
    if (co && co.snooze) { out.snooze = {}; Object.keys(co.snooze).forEach(id => { if (co.snooze[id] > now) out.snooze[id] = co.snooze[id]; }); }
    if (co && co.energy && co.energy.day !== today) delete out.energy;
    ["clear", "nochase", "seen"].forEach(k => { if (co && co[k]) { out[k] = {}; Object.keys(co[k]).forEach(id => { if (open(tasksById[id])) out[k][id] = co[k][id]; }); } });
    Object.keys((co && co.sorted) || {}).forEach(id => { if (active(tasksById[id])) out.sorted[id] = co.sorted[id]; });
    Object.keys((co && co.hide) || {}).forEach(id => { if (co.hide[id] > today) out.hide[id] = co.hide[id]; });
    return out;
  }
  return { QUADRANTS, REASONS, METHODS, QUIZ, SHAPES, active, daysBetween, quadrant, unsorted, urgency, sortTags, vitalQuota, vitalProjects, slots, sizeOf, weight, candidates, frog, propose, capacity, quickWins, stuck, reasons, whatNow, ifThen, aiFit, aiSplit, aiPrompt, calibration, peakHours, observations, neglected, ASK_STEPS, askState, focusRun, dayState, nudges, snoozeUntil, woop, breath, recommend, tidy, SLACK, vague, vagueTasks, wipLimit, started, noFollowUp, somedayDue, TECH, logUse, evidence, outcomes };
})();
try { module.exports = CoachCore; } catch (e) { /* browser */ }
