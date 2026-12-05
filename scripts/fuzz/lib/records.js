/* Concurrent record edits for the merge targets (sync-merge, crdt-fields, sync-delta; docs/testing-fuzz.md "Merge
 * targets"): a base set of tasks, projects and pages, then edits made on separate devices from that base, stamped the way
 * js/sync/crdt.js stamps a local write (field HLCs, CRDT step 2 item / block entries through CF.stamp, CF.fit, "@").
 *   world(rng, devices)   → {base: snapshot, snaps: [snapshot per device], edits: n}
 *   edit(coll, rec, change, at, node) → the edited record (rec is not changed)
 *   snap(recs)            → a trellis-sync snapshot of {tasks, projects, pages}
 *   NOW                   the fixed "now" of every merge
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";
const SM = require("../../../app/lib/sync-merge.js");
const H = require("../../../app/lib/hlc.js");
const CF = SM.CF;

const NOW = Date.UTC(2026, 10, 18, 12, 0, 0);
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const snap = recs => Object.assign({ format: SM.FORMAT, version: SM.VERSION, tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} }, clone(recs));
const WORDS = ["alpha", "beta", "", "gamma delta", "ünï", "a\nb", "<b>x</b>", "x".repeat(80)];

/** The base records: two tasks with steps, tags and notes, a project with sections, a page with a block body. */
function baseRecs() {
  const at = NOW - 3600e3;
  return {
    tasks: {
      t1: { id: "t1", title: "Call", notes: "one\n\ntwo\n\nthree", tags: ["a", "b"], contexts: ["home"], steps: [{ id: "s1", text: "a" }, { id: "s2", text: "b", done: true }], priority: 2, status: "next", createdAt: at, updatedAt: at },
      t2: { id: "t2", title: "Paint", notes: "", tags: [], steps: [], due: "2026-11-20", createdAt: at, updatedAt: at },
    },
    projects: { p1: { id: "p1", name: "Home", sections: [{ id: "x1", name: "Now" }, { id: "x2", name: "Later" }], tags: ["h"], createdAt: at, updatedAt: at } },
    pages: { g1: { id: "g1", title: "Doc", body: "# Head\n\npara one\n\n- item\n- item2\n\nend ^blk1", createdAt: at, updatedAt: at } },
  };
}

/** One local write: change(rec) mutates a copy; the changed fields get this write's HLC, family fields their entries. */
function edit(coll, rec, change, at, node) {
  const prev = rec ? clone(rec) : null;
  const r = rec ? clone(rec) : {};
  change(r);
  const fields = Object.keys(Object.assign({}, prev || {}, r)).filter(k => k !== "_clk" && k !== "updatedAt" && JSON.stringify(r[k]) !== JSON.stringify(prev ? prev[k] : undefined));
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const floor = Math.max(+r.createdAt || 0, plain(r._clk) ? +r._clk["@"] || 0 : 0);
  if (at <= floor) at = floor + 1;
  r.updatedAt = at;
  const hlc = H.encode(at, 0, node);
  const clk = plain(r._clk) ? Object.assign({}, r._clk) : {};
  fields.forEach(k => { clk[k] = hlc; });
  fields.forEach(k => { if (CF.kindOf(coll, k)) CF.stamp(coll, k, prev ? prev[k] : undefined, r, clk, hlc, { newId: () => node + Math.floor(at % 1e6).toString(36) + k.length, now: at }); });
  CF.fit(clk, coll);
  clk["@"] = at;
  r._clk = clk;
  return r;
}

/** A random change to one record of coll (rng: lib/rng.js). */
function change(rng, coll) {
  const w = () => rng.pick(WORDS) + (rng.chance(0.5) ? rng.int(100) : "");
  const ops = {
    tasks: [r => { r.title = w(); }, r => { r.notes = (r.notes || "") + "\n\n" + w(); }, r => { r.notes = String(r.notes || "").split("\n\n").slice(1).join("\n\n"); },
      r => { r.tags = (r.tags || []).concat(w()); }, r => { r.tags = (r.tags || []).slice(1); }, r => { r.steps = (r.steps || []).concat({ id: "s" + rng.int(1e6), text: w() }); },
      r => { if (r.steps && r.steps.length) r.steps[rng.int(r.steps.length)].done = rng.chance(0.5); }, r => { if (r.steps && r.steps.length) r.steps = r.steps.slice(0, -1); },
      r => { if (r.steps && r.steps.length > 1) r.steps = r.steps.slice(1).concat(r.steps[0]); }, r => { r.priority = rng.int(5); }, r => { r.status = rng.pick(["next", "done", "waiting"]); },
      r => { r.deletedAt = NOW - rng.int(1e6); }, r => { delete r.deletedAt; }],
    projects: [r => { r.name = w(); }, r => { r.sections = (r.sections || []).concat({ id: "x" + rng.int(1e6), name: w() }); }, r => { r.sections = (r.sections || []).slice(1); }, r => { r.tags = (r.tags || []).concat(w()); }],
    pages: [r => { r.title = w(); }, r => { r.body = (r.body || "") + "\n\n" + w(); }, r => { const b = String(r.body || "").split("\n\n"); b[rng.int(b.length)] = w(); r.body = b.join("\n\n"); }, r => { r.body = String(r.body || "").split("\n\n").slice(1).join("\n\n"); }],
  };
  return rng.pick(ops[coll]);
}

/** A base and a snapshot per device, each with a few random edits (some to new records) made from the base. */
function world(rng, devices = 2) {
  const base = baseRecs();
  const snaps = [];
  let edits = 0;
  for (let d = 0; d < devices; d++) {
    const node = "d" + d + rng.int(1000).toString(36), recs = clone(base);
    const n = 1 + rng.int(6);
    for (let i = 0; i < n; i++) {
      const coll = rng.pick(["tasks", "tasks", "projects", "pages"]);
      const ids = Object.keys(recs[coll]);
      const id = rng.chance(0.15) ? coll[0] + "n" + rng.int(3) : rng.pick(ids);
      const cur = recs[coll][id] || { id, createdAt: NOW - 1000 };
      recs[coll][id] = edit(coll, cur, change(rng, coll), NOW - 600e3 + rng.int(500e3), node);
      edits++;
    }
    snaps.push(snap(recs));
  }
  return { base: snap(base), snaps, edits };
}

module.exports = { world, edit, snap, change, baseRecs, NOW, clone };
