/* Vendored from the Trellis app (lib/urgency.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/urgency.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
(api => { if (typeof module === "object" && module) module.exports = api; else globalThis.UrgencyLib = api; })((() => {
"use strict";
const DAY = 86400000;
const DEFAULTS = Object.freeze({
  next: 15, due: 12, blocking: 8, priorityH: 6, priorityM: 3.9, priorityL: 1.8, scheduled: 5, active: 4,
  age: 2, ageMax: 365, annotations: 1, tags: 1, project: 1, waiting: -3, blocked: -5, inherit: false,
  user: ([]),
});
const NUM_KEYS = ["next", "due", "blocking", "priorityH", "priorityM", "priorityL", "scheduled", "active", "age", "ageMax", "annotations", "tags", "project", "waiting", "blocked"];
const lc = ( s) => String(s == null ? "" : s).toLowerCase();
function normalize(c) {
 const o = Object.assign({}, DEFAULTS, { user: [] });
  if (!c || typeof c !== "object") return o;
  NUM_KEYS.forEach(k => { const v = c[k]; if (v !== "" && v != null && isFinite(+v)) o[k] = +v; });
  if (c.inherit != null) o.inherit = !!c.inherit;
  if (Array.isArray(c.user)) o.user = c.user.filter(( u) => u && ["tag", "project", "keyword", "prop"].includes(u.kind) && String(u.name || "").trim() && isFinite(+u.coef)).map(( u) => ({ kind: u.kind, name: String(u.name).trim(), value: u.value == null || u.value === "" ? undefined : String(u.value), coef: +u.coef }));
  return o;
}
function dueFactor(due, now) {
  if (due == null || !isFinite(due)) return 0;
  const overdue = (now - due) / DAY;
  if (overdue >= 7) return 1;
  if (overdue >= -14) return ((overdue + 14) * 0.8) / 21 + 0.2;
  return 0.2;
}
const countFactor = n => (!n || n < 1 ? 0 : n === 1 ? 0.8 : n === 2 ? 0.9 : 1);
function ageFactor(created, now, max) {
  if (created == null || !isFinite(created)) return 0;
  if (!max) return 1;
  const days = Math.max(0, (now - created) / DAY);
  return Math.min(1, days / max);
}
function terms(f, coef, now) {
  const c = coef && coef.__norm ? coef : normalize(coef); f = f || {};
  const out = ([]);
  const add = ( key, factor, k) => { if (factor && k) out.push({ key, factor, coef: k, value: factor * k }); };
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
  const propVal = ( name) => { const k = Object.keys(props).find(x => lc(x) === lc(name)); const v = k == null ? null : props[k]; return v == null || v === "" || (Array.isArray(v) && !v.length) ? null : v; };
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
const round = ( x) => Math.round(x * 1000) / 1000;
const score = (f, coef, now) => round(terms(f, coef, now).reduce((s, t) => s + t.value, 0));
function scoreAll(factsById, blocks, coef, now) {
  const c = normalize(coef); c.__norm = true;
 const own = {};
  Object.keys(factsById || {}).forEach(id => { own[id] = score(factsById[id], c, now); });
  if (!c.inherit) return own;
  const has = ( o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const succ = id => (has(blocks, id) && Array.isArray(blocks[id]) ? blocks[id] : []).filter(b => has(own, b));
 const index = new Map(), low = new Map(), comp = new Map();
 const next = new Map();
 const stack = []; const onStack = new Set(); const compBest = ([]); let n = 0;
  const visit = ( v) => { index.set(v, n); low.set(v, n); n++; stack.push(v); onStack.add(v); next.set(v, succ(v)); };
  for (const root of Object.keys(own)) {
    if (index.has(root)) continue;
    visit(root); const work = ([[root, 0]]);
    while (work.length) {
      const fr = work[work.length - 1]; const v = fr[0]; const ss = (next.get(v));
      if (fr[1] < ss.length) {
        const w = ss[fr[1]++];
        if (!index.has(w)) { visit(w); work.push([w, 0]); } else if (onStack.has(w)) low.set(v, Math.min( (low.get(v)), (index.get(w))));
        continue;
      }
      work.pop();
      if (work.length) { const u = work[work.length - 1][0]; low.set(u, Math.min( (low.get(u)), (low.get(v)))); }
      if (low.get(v) !== index.get(v)) continue;
 const members = []; let w;
      do { w = (stack.pop()); onStack.delete(w); members.push(w); comp.set(w, compBest.length); } while (w !== v);
      const cid = compBest.length; let b = -Infinity;
      for (const m of members) { b = Math.max(b, own[m]); for (const x of (next.get(m))) { const c2 = comp.get(x); if (c2 !== undefined && c2 !== cid) b = Math.max(b, compBest[c2]); } }
      compBest.push(b);
    }
  }
 const out = {};
  Object.keys(own).forEach(id => { out[id] = round(Math.max(own[id], compBest[ (comp.get(id))])); });
  return out;
}

return { DEFAULTS, NUM_KEYS, normalize, dueFactor, countFactor, ageFactor, terms, score, scoreAll, round };
})());
