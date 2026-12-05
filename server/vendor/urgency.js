/* Vendored from the Trellis app (lib/urgency.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Urgency score (Taskwarrior gap wave B, item 3). Pure and Node-requireable; the app maps its tasks to "facts" in
 * js/taskwarrior/urgency.js. Clean-room: the terms and default coefficients follow Taskwarrior's documented urgency (taskrc(5)
 * "urgency.*"); no Taskwarrior code was used.
 *
 * urgency = Σ coefficient × factor, where each factor is between 0 and 1:
 *   next      1 when the task carries the "next" tag (Trellis also counts the Today's Focus star)        default 15
 *   due       0.2 … 1.0 along the due curve: ≥ 7 days overdue = 1.0, ≥ 14 days ahead = 0.2, a straight line
 *             in between (14 days ahead → 0.2, due now → 0.733, 7 days overdue → 1.0); no due date = 0        default 12
 *   blocking  1 when an open task depends on it                                                         default 8
 *   priority  H / M / L (each level has its own coefficient)                                    defaults 6 / 3.9 / 1.8
 *   scheduled 1 once the scheduled (planned) date has passed                                              default 5
 *   active    1 while the task is started (time tracking)                                                 default 4
 *   age       age in days / ageMax, at most 1 (ageMax 0: always 1)                              default 2, ageMax 365
 *   annotations / tags   0 for none, 0.8 for one, 0.9 for two, 1.0 for three or more                    default 1 each
 *   project   1 when the task has a project                                                               default 1
 *   waiting   1 while the task is hidden until a later date                                              default −3
 *   blocked   1 when it depends on an open task                                                          default −5
 *   user coefficients: per tag (tag present), per project (the project or one of its parents, by name), per keyword
 *             (the description contains the word, case-insensitive), per property (has any value) and per property
 *             value (equals that value); each adds its coefficient once.
 *   inherit   off by default. When on, a task that blocks others takes the highest urgency along the chain of tasks it
 *             blocks, when that is higher than its own.
 * Facts (all optional): {id, due: ms, tags: [], annotations: n, project: [names, leaf … root or root … leaf], active,
 *   scheduled: ms, created: ms, waiting, blocked, blocking, priority: "H"|"M"|"L", text, props: {name: value}}.
 * API: DEFAULTS, normalize(coef), dueFactor(due, now), countFactor(n), ageFactor(created, now, max), terms(facts, coef, now)
 *   → [{key, factor, coef, value}], score(facts, coef, now), scoreAll(factsById, blocks: {id: [ids it blocks]}, coef, now)
 *   → {id: score}, round(x).
 *
 * Loaded by a classic script tag in index.html (preloaded); vendored to the server as vendor/urgency.js for its CLI.
 * No ACT handlers, hooks or settings. Tests: test/urgency.test.js, test/r11.test.js. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else /** @type {any} */ (root).UrgencyLib = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DAY = 86400000;
  const DEFAULTS = Object.freeze({
    next: 15, due: 12, blocking: 8, priorityH: 6, priorityM: 3.9, priorityL: 1.8, scheduled: 5, active: 4,
    age: 2, ageMax: 365, annotations: 1, tags: 1, project: 1, waiting: -3, blocked: -5, inherit: false,
    user: /** @type {{kind: "tag"|"project"|"keyword"|"prop", name: string, value?: string, coef: number}[]} */ ([]),
  });
  const NUM_KEYS = ["next", "due", "blocking", "priorityH", "priorityM", "priorityL", "scheduled", "active", "age", "ageMax", "annotations", "tags", "project", "waiting", "blocked"];
  const lc = s => String(s == null ? "" : s).toLowerCase();
  /** Defaults overlaid with the stored coefficients (non-numbers are ignored). @param {any} c */
  function normalize(c) {
    /** @type {any} */ const o = Object.assign({}, DEFAULTS, { user: [] });
    if (!c || typeof c !== "object") return o;
    NUM_KEYS.forEach(k => { const v = c[k]; if (v !== "" && v != null && isFinite(+v)) o[k] = +v; });
    if (c.inherit != null) o.inherit = !!c.inherit;
    if (Array.isArray(c.user)) o.user = c.user.filter(u => u && ["tag", "project", "keyword", "prop"].includes(u.kind) && String(u.name || "").trim() && isFinite(+u.coef)).map(u => ({ kind: u.kind, name: String(u.name).trim(), value: u.value == null || u.value === "" ? undefined : String(u.value), coef: +u.coef }));
    return o;
  }
  /** @param {number | null | undefined} due @param {number} now */
  function dueFactor(due, now) {
    if (due == null || !isFinite(due)) return 0;
    const overdue = (now - due) / DAY; // days past due (negative: still ahead)
    if (overdue >= 7) return 1;
    if (overdue >= -14) return ((overdue + 14) * 0.8) / 21 + 0.2;
    return 0.2;
  }
  /** @param {number} n */
  const countFactor = n => (!n || n < 1 ? 0 : n === 1 ? 0.8 : n === 2 ? 0.9 : 1);
  /** @param {number | null | undefined} created @param {number} now @param {number} max */
  function ageFactor(created, now, max) {
    if (created == null || !isFinite(created)) return 0;
    if (!max) return 1;
    const days = Math.max(0, (now - created) / DAY);
    return Math.min(1, days / max);
  }
  /** @param {any} f @param {any} coef @param {number} now @returns {{key: string, factor: number, coef: number, value: number}[]} */
  function terms(f, coef, now) {
    const c = coef && coef.__norm ? coef : normalize(coef); f = f || {};
    const out = [];
    const add = (key, factor, k) => { if (factor && k) out.push({ key, factor, coef: k, value: factor * k }); };
    const tags = (f.tags || []).map(lc);
    add("next", tags.includes("next") || f.next ? 1 : 0, c.next);
    add("due", dueFactor(f.due, now), c.due);
    add("blocking", f.blocking ? 1 : 0, c.blocking);
    add("priority", f.priority === "H" || f.priority === "M" || f.priority === "L" ? 1 : 0, f.priority ? c["priority" + f.priority] : 0);
    add("scheduled", f.scheduled != null && f.scheduled <= now ? 1 : 0, c.scheduled);
    add("active", f.active ? 1 : 0, c.active);
    add("age", ageFactor(f.created, now, c.ageMax), c.age);
    add("annotations", countFactor(f.annotations || 0), c.annotations);
    add("tags", countFactor(tags.length), c.tags);
    const proj = (f.project || []).map(lc);
    add("project", proj.length ? 1 : 0, c.project);
    add("waiting", f.waiting ? 1 : 0, c.waiting);
    add("blocked", f.blocked ? 1 : 0, c.blocked);
    const text = lc(f.text); const props = f.props || {};
    const propVal = name => { const k = Object.keys(props).find(x => lc(x) === lc(name)); const v = k == null ? null : props[k]; return v == null || v === "" || (Array.isArray(v) && !v.length) ? null : v; };
    for (const u of c.user) {
      const n = lc(u.name); let hit = false;
      if (u.kind === "tag") hit = tags.includes(n);
      else if (u.kind === "project") hit = proj.includes(n);
      else if (u.kind === "keyword") hit = !!n && text.includes(n);
      else if (u.kind === "prop") { const v = propVal(u.name); hit = v != null && (u.value === undefined || (Array.isArray(v) ? v.map(lc).includes(lc(u.value)) : lc(v) === lc(u.value))); }
      add(u.kind + ":" + u.name + (u.value !== undefined ? "=" + u.value : ""), hit ? 1 : 0, u.coef);
    }
    return out;
  }
  const round = x => Math.round(x * 1000) / 1000;
  /** @param {any} f @param {any} coef @param {number} now */
  const score = (f, coef, now) => round(terms(f, coef, now).reduce((s, t) => s + t.value, 0));
  /**
   * Scores for many tasks, with inheritance through blocking chains when coef.inherit is on.
   * @param {Record<string, any>} factsById
   * @param {Record<string, string[]>} blocks  id → ids of the tasks it blocks
   * @param {any} coef
   * @param {number} now
   * @returns {Record<string, number>}
   */
  function scoreAll(factsById, blocks, coef, now) {
    const c = normalize(coef); c.__norm = true;
    /** @type {Record<string, number>} */ const own = {};
    Object.keys(factsById || {}).forEach(id => { own[id] = score(factsById[id], c, now); });
    if (!c.inherit) return own;
    // The highest score along everything a task blocks, directly or not (its own included). Iterative (red team R11-07: a
    // recursive walk overflowed the stack on a 12,000-task chain): Tarjan's strongly connected components with an explicit
    // stack; components come out in reverse topological order, so each takes the best of its members and of the
    // components it points to, which are already done. A cycle shares one value. Linear in tasks + links.
    const has = (/** @type {any} */ o, /** @type {string} */ k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
    /** @param {string} id @returns {string[]} */
    const succ = id => (has(blocks, id) && Array.isArray(blocks[id]) ? blocks[id] : []).filter(b => has(own, b));
    /** @type {Map<string, number>} */ const index = new Map(), low = new Map(), comp = new Map();
    /** @type {Map<string, string[]>} */ const next = new Map();
    /** @type {string[]} */ const stack = []; const onStack = new Set(); /** @type {number[]} */ const compBest = []; let n = 0;
    const visit = (/** @type {string} */ v) => { index.set(v, n); low.set(v, n); n++; stack.push(v); onStack.add(v); next.set(v, succ(v)); };
    for (const root of Object.keys(own)) {
      if (index.has(root)) continue;
      visit(root); /** @type {[string, number][]} */ const work = [[root, 0]];
      while (work.length) {
        const fr = work[work.length - 1]; const v = fr[0]; const ss = /** @type {string[]} */ (next.get(v));
        if (fr[1] < ss.length) {
          const w = ss[fr[1]++];
          if (!index.has(w)) { visit(w); work.push([w, 0]); } else if (onStack.has(w)) low.set(v, Math.min(/** @type {number} */ (low.get(v)), /** @type {number} */ (index.get(w))));
          continue;
        }
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low.set(u, Math.min(/** @type {number} */ (low.get(u)), /** @type {number} */ (low.get(v)))); }
        if (low.get(v) !== index.get(v)) continue;
        /** @type {string[]} */ const members = []; let w;
        do { w = /** @type {string} */ (stack.pop()); onStack.delete(w); members.push(w); comp.set(w, compBest.length); } while (w !== v);
        const cid = compBest.length; let b = -Infinity;
        for (const m of members) { b = Math.max(b, own[m]); for (const x of /** @type {string[]} */ (next.get(m))) { const c2 = comp.get(x); if (c2 !== undefined && c2 !== cid) b = Math.max(b, compBest[c2]); } }
        compBest.push(b);
      }
    }
    /** @type {Record<string, number>} */ const out = {};
    Object.keys(own).forEach(id => { out[id] = round(Math.max(own[id], compBest[/** @type {number} */ (comp.get(id))])); });
    return out;
  }
  return { DEFAULTS, NUM_KEYS, normalize, dueFactor, countFactor, ageFactor, terms, score, scoreAll, round };
});
