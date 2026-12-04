/* Fuzz target "parse": js/core/parse.js — QuickAdd.parse / parseBatch in every quick-add style and the filter language
 * (Filter.compile / validate / search). Inputs {kind: "qa" | "filter", mode, text}; corpus: the inputs of test/parse.test.js.
 * Properties: no exception or hang; a parsed task has a string title, real dates, string tags and contexts and a repeat rule
 * that Recur.next accepts; a compiled filter has an error list and a test() that never throws on sample tasks.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
globalThis.Recur = require("../../../app/js/core/recur.js");
const { QuickAdd, Filter } = require("../../../app/js/core/parse.js");
const H = require("../lib/harvest.js");
const { assert, validWhen, plainData } = require("../lib/check.js");
const { NOW } = require("../lib/formats.js");

const MODES = ["mindwtr", "trellis", "vikunja", "todoist", "ticktick", "superprod"];
const projects = [{ id: "fam", name: "Family" }, { id: "home", name: "Home" }, { id: "reno", name: "Home Reno" }, { id: "work", name: "Work Stuff" }];
const areas = [{ id: "aw", name: "Work" }, { id: "ap", name: "Personal" }];
const people = ["Jim Smith", "Tom", "Anna Lee"];
const TASKS = [
  { id: "t1", title: "Call mom", status: "next", priority: 4, due: "2026-11-15", contexts: ["phone"], tags: ["family"], projectId: "fam", createdAt: 1 },
  { id: "t2", title: "Paint", notes: "blue", status: "waiting", priority: 2, due: "2026-11-15T09:00", start: "2026-11-10", contexts: ["home"], tags: ["diy", "health/diet"], estimate: 120, energy: "high", assignee: "Tom", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } } },
  { id: "t3", title: "", status: "done", priority: 0, contexts: [], tags: [], completedAt: 5, starred: true, myDay: "2026-11-15", reviewAt: "2026-11-22", location: "x" },
  { id: "t4", status: "next", contexts: null, tags: undefined },
];

/** The quick-add inputs and filter queries of the parse unit test. */
function corpus() {
  const src = fs.readFileSync(path.join(H.TEST, "parse.test.js"), "utf8"), out = [];
  const lit = s => { try { return new Function(`"use strict"; return ${s};`)(); } catch (e) { return null; } };
  for (const m of src.matchAll(/\bqa\("(\w+)",\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g)) { const t = lit(m[2]); if (typeof t === "string") out.push({ kind: "qa", mode: m[1], text: t }); }
  for (const m of src.matchAll(/\b(?:fq|ferr)\(("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g)) { const t = lit(m[1]); if (typeof t === "string") out.push({ kind: "filter", mode: "", text: t }); }
  return out;
}

module.exports = {
  ci: 1500,
  corpus,
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const b = c[rng.int(c.length)];
    const texts = c.map(x => x.text);
    let text = M.mutateText(rng, b.text, texts);
    if (rng.chance(0.2)) text += " " + rng.pick(texts); // two inputs glued together
    const kind = rng.chance(0.1) ? (b.kind === "qa" ? "filter" : "qa") : b.kind;
    return { kind, mode: kind === "qa" ? (rng.chance(0.3) ? rng.pick(MODES) : b.mode || rng.pick(MODES)) : "", text };
  },
  run(x) {
    if (x.kind === "qa") {
      const o = { mode: x.mode, now: NOW, projects, areas, people };
      const r = QuickAdd.parse(x.text, o);
      assert(r && typeof r.title === "string", "QuickAdd.parse gives a string title");
      for (const f of ["due", "start", "end", "reviewAt", "planned"]) if (r[f] != null) assert(typeof r[f] === "string" && validWhen(r[f]), `QuickAdd ${f} is a date: ${JSON.stringify(r[f])}`);
      for (const f of ["tags", "contexts"]) if (r[f] != null) assert(Array.isArray(r[f]) && r[f].every(s => typeof s === "string"), `QuickAdd ${f} are strings`);
      if (r.recurrence) { const n = globalThis.Recur.next({ recurrence: r.recurrence, due: r.due || "2026-11-15" }, { now: NOW }); assert(n == null || typeof n === "object", "Recur.next accepts the parsed rule"); if (n && n.due) assert(validWhen(n.due), "the next due date is a date: " + JSON.stringify(n.due)); }
      plainData(Object.assign({}, r, { chips: undefined }), "quickadd");
      if (x.text.length < 20000) { const b = QuickAdd.parseBatch(x.text.split(/[,;]/).slice(0, 20).join("\n"), o); assert(Array.isArray(b), "parseBatch gives a list"); }
    } else {
      const f = Filter.compile(x.text, { now: NOW, projects, areas, includeNulls: false, weekStart: 1 });
      assert(f && Array.isArray(f.errors) && typeof f.test === "function", "Filter.compile gives {errors, test}");
      TASKS.forEach(t => f.test(t));
      assert(Array.isArray(Filter.validate(x.text, { now: NOW, projects, areas })), "Filter.validate gives a list");
      Filter.dialect(x.text);
    }
  },
};
