/* Fuzz target "cli": what the `trellis` command reads from its command line and its settings file (server/src/cli/model.js
 * compileFilter, parseMods, parseIdWords; calc.js; track.js; rc.js expandAliases). Inputs {kind: "filter" | "mods" | "calc" |
 * "track" | "ids" | "alias", text}; the text is split into words at spaces, as a shell would.
 * Properties: the only exception is a CliError (a worded usage error); a filter answers for every task; dates set by a
 * modification are real; a calculated date is real and its instant names the same local time, a duration is finite; a
 * tracked interval ends after it starts; an alias that names itself ends.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const M = require("../../../server/src/cli/model.js");
const { calc } = require("../../../server/src/cli/calc.js");
const { parseTrack } = require("../../../server/src/cli/track.js");
const RC = require("../../../server/src/cli/rc.js");
const { CliError } = require("../../../server/src/cli/config.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert, validWhen } = require("../lib/check.js");

const now = new Date(2026, 10, 15, 10, 0);
const projects = { p1: { id: "p1", name: "Home" }, p2: { id: "p2", name: "Garden", parentId: "p1" } };
const TASKS = [
  { id: "aaaa1111", title: "Call mom", status: "next", priority: 4, due: "2026-11-15", tags: ["family"], projectId: "p2", createdAt: 1 },
  { id: "bbbb2222", title: "Paint", notes: "blue", status: "waiting", due: "2026-11-15T09:00", start: "2026-11-10", contexts: ["home"], tags: ["a/b"], estimate: 120 },
  { id: "cccc3333", title: "", status: "done", completedAt: 5, tags: [] }, { id: "dddd4444", title: "x", deletedAt: 9 },
];
const words = t => t.slice(0, 20000).split(/\s+/).filter(Boolean); // longer than any command someone types
/** f(), or undefined for the CLI's own worded refusal. */
const said = f => { try { return f(); } catch (e) { if (e instanceof CliError && e.message) return undefined; throw e; } };
module.exports = kindTarget({
  ci: 1000,
  kinds: {
    filter: { corpus: ["+family -work due.before:eom", "project:Home.Garden status:pending", "( +a/b or priority:H ) and -OVERDUE", "uuid:aaaa1111", "+COMPLETED limit:3", "due:today estimate>60 urgency.over:5", 'title:"Call mom" or /pa.nt/', "status:deleted", "due.after:now+1wk", "project.not:Home"], run(text) {
      const f = said(() => M.compileFilter(words(text), { projects, tasks: TASKS, now })); if (!f) return;
      const test = typeof f === "function" ? f : f.test; assert(typeof test === "function", "a filter has a test"); TASKS.forEach(t => test(t));
    } },
    mods: { corpus: ["Buy milk due:fri+2d +shop -old priority:H project:Home", "due: wait:som recur:weekly until:eoy", "depends:1,2 estimate:2h /old/new/", "-- due:x +y", "scheduled:2026-12-01T10:00 notes:hi", "due:2026-02-30", "recur:3mo due:eom"], run(text) {
      const m = said(() => M.parseMods(words(text), { now })); if (!m) return;
      const seen = JSON.stringify(m); for (const k of ["due", "start", "end", "planned", "expires", "reviewAt"]) for (const o of [m, m.set || {}, m.fields || {}, m.patch || {}]) if (typeof o[k] === "string" && o[k]) assert(validWhen(o[k]), `${k} is a real date: ${o[k]}`);
      for (const t of TASKS) { const p = said(() => M.patchFor(t, m)); if (p) JSON.stringify(p); } assert(JSON.stringify(m) === seen, "using the changes does not alter them");
    } },
    calc: { corpus: ["eom+2d", "now+1wk", "2h30min", "PT1H30M", "1d+4h", "1.5h", "fri", "2026-12-24", "easter-2d", "P1W", "2026-12-24 10:30", "sow+3mo", "9999-12-31+1d", "eoy-400y"], run(text) {
      const r = said(() => calc(words(text), { QuickAdd: M.QuickAdd, now })); if (!r) return;
      if (r.type === "duration") { assert(Number.isFinite(r.seconds) && /^-?P/.test(r.iso), "a duration is finite: " + r.seconds + " " + r.iso); return; }
      assert(r.type === "date" && validWhen(r.value), "a date is real: " + r.value);
      const d = new Date(r.iso), p = n => String(n).padStart(2, "0"); assert(r.value.startsWith(`${String(d.getFullYear()).padStart(4, "0")}-${p(d.getMonth() + 1)}-${p(d.getDate())}`), `the instant ${r.iso} is on ${r.value}`);
    } },
    track: { corpus: ["9:00 - 10:00", "@2 2026-11-14 23:00 to 01:30", "9:00 10:00", "@1 9:00-10:00", "24:00 25:00"], run(text) {
      const r = parseTrack(words(text), now); assert(r && typeof r === "object", "parseTrack answers"); if (!r.error) assert(Number.isFinite(r.s) && Number.isFinite(r.e) && r.e > r.s, `an interval ends after it starts: ${r.s} ${r.e}`);
    } },
    ids: { corpus: ["1,3-5 7", "aaaa1111 2", "1-99999999", "5-1", "0"], run(text) { const r = said(() => M.parseIdWords(words(text))); if (r) JSON.stringify(r); } },
    alias: { corpus: ["alias.a=b alias.b=a a x", "alias.ls=list_+next ls", "alias.w=w_w w", "rc.x=1 rc.alias.q:list q"], run(text) {
      const vals = Object.create(null), rest = []; for (const w of words(text)) { const m = /^(alias\.[^=]+)=(.*)$/.exec(w); if (m) vals[m[1]] = m[2].replace(/_/g, " "); else rest.push(w); }
      const s = said(() => RC.splitOverrides(rest)); if (s) JSON.stringify(s); const r = said(() => RC.expandAliases(rest, vals, w => w === "list")); if (r) assert(JSON.stringify(r).length < 1e6, "an alias stays short");
    } },
  },
});
