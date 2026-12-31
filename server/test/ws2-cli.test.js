"use strict";
// Workstream 2 of the December 2026 gap re-audit (docs/GAP-REAUDIT-2026-12.md) for the `trellis` command-line client:
// G4 `trellis calc <expression>` (FULL-TASKWARRIOR row 229) and G5 Taskwarrior uuid prefixes as id words and in uuid:
// (row 49). Test ids WS2-Cxx.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");
const { runCli, tmpConfig } = require("./cli-helpers");
const M = require("../src/cli/model");
const C = require("../src/cli/calc");

describe("WS2-C01..05 trellis calc", () => {
  const NOW = new Date(2026, 11, 11, 10, 15); // Friday 11 December 2026, 10:15 local
  const calc = (argv, o = {}) => runCli(null, ["calc", ...argv], Object.assign({ now: NOW }, o));

  test("WS2-C01 dates: Taskwarrior date words with arithmetic, in local time", async () => {
    for (const [expr, want] of [["eom+2d", "2027-01-02 (Sat)"], ["now+1wk", "2026-12-18 10:15 (Fri)"], ["eom", "2026-12-31 (Thu)"], ["fri", "2026-12-18 (Fri)"], ["sow", "2026-12-07 (Mon)"], ["2026-12-24", "2026-12-24 (Thu)"], ["2026-12-24T09:00", "2026-12-24 09:00 (Thu)"], ["now+90min", "2026-12-11 11:45 (Fri)"]]) {
      const r = await calc([expr]); assert.equal(r.code, 0, `${expr}: ${r.err}`); assert.equal(r.out.trim(), want, expr);
    }
    const sp = await calc(["now", "+", "2h"]); assert.equal(sp.out.trim(), "2026-12-11 12:15 (Fri)", "an expression typed with spaces");
  });

  test("WS2-C02 durations: ISO 8601 and a short reading; several parts add up", async () => {
    for (const [expr, want] of [["2h30min", "PT2H30M (2h 30min)"], ["3wks", "P21D (3w)"], ["PT1H30M", "PT1H30M (1h 30min)"], ["1d+4h", "P1DT4H (1d 4h)"], ["1.5h", "PT1H30M (1h 30min)"], ["90s", "PT1M30S (1min 30s)"]]) {
      const r = await calc([expr]); assert.equal(r.code, 0, `${expr}: ${r.err}`); assert.equal(r.out.trim(), want, expr);
    }
  });

  test("WS2-C02b a date past the year 9999 or a count no calendar or number holds is a usage error", async () => {
    for (const expr of ["9999-12-31+1d", "eom+99999999d", "9".repeat(400) + "h", "9".repeat(30) + "d", "9".repeat(30) + ".5h"]) { const r = await calc([expr]); assert.equal(r.code, 2, `${expr}: ${r.out}`); assert.match(r.err, /can't read/); }
  });

  test("WS2-C03 --json gives the type and the values", async () => {
    const d = JSON.parse((await calc(["eom+2d", "--json"])).out);
    assert.deepEqual([d.expression, d.type, d.value, d.timed], ["eom+2d", "date", "2027-01-02", false]);
    assert.equal(d.iso, new Date(2027, 0, 2).toISOString());
    const t = JSON.parse((await calc(["--json", "now+1wk"])).out);
    assert.deepEqual([t.type, t.value, t.timed], ["date", "2026-12-18T10:15", true]);
    const u = JSON.parse((await calc(["2h30min", "--json"])).out);
    assert.deepEqual([u.type, u.seconds, u.iso], ["duration", 9000, "PT2H30M"]);
  });

  test("WS2-C04 a parse error or no expression: exit 2 with the usage; no server needed", async () => {
    const bad = await calc(["bogus"]); assert.equal(bad.code, 2); assert.match(bad.err, /can't read 'bogus' as a date or a duration/); assert.match(bad.err, /usage: trellis calc <expression>/);
    const none = await calc([]); assert.equal(none.code, 2); assert.match(none.err, /usage: trellis calc/);
    assert.throws(() => C.calc(["2h30"], { QuickAdd: M.QuickAdd, now: NOW }), /can't read/);
  });

  test("WS2-C05 calc is in the help and the completion word list", async () => {
    assert.match((await runCli(null, ["help"])).out, /calc <expression>/);
    assert.ok((await runCli(null, ["_commands"])).out.trim().split("\n").includes("calc"));
    assert.equal(C.isoDuration(0), "PT0S"); assert.equal(C.shortDuration(3600 * 49), "2d 1h");
  });
});

describe("WS2-C06..09 Taskwarrior uuid prefixes", () => {
  let h, cfg;
  const cli = (argv, o = {}) => runCli(h, argv, Object.assign({ config: cfg }, o));
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  before(async () => { h = await startApp(); cfg = tmpConfig(); });
  after(() => h.close());

  test("WS2-C06 parseIdWords: 8+ hex digits in the uuid's dash layout are an id; a date is not", () => {
    assert.deepEqual(M.parseIdWords(["3f2a91bc"]), [{ ref: "3f2a91bc" }]);
    assert.deepEqual(M.parseIdWords(["3f2a91bc-1d2e"]), [{ ref: "3f2a91bc-1d2e" }]);
    assert.deepEqual(M.parseIdWords(["uuid:3f2a91bc"]), [{ ref: "3f2a91bc" }]);
    assert.equal(M.parseIdWords(["2026-12-24"]), null);
    assert.equal(M.parseIdWords(["3f2a91b"]), null, "7 digits are too few");
    assert.equal(M.parseIdWords(["3f2a91bcz"]), null);
  });

  test("WS2-C07 a prefix of the export uuid names the task as an id word and in uuid:", async () => {
    await cli(["add", "Water", "the", "plants"]); await cli(["add", "Call", "the", "plumber"]);
    const t = (await tasks()).find(x => x.title === "Water the plants");
    const u = M.uuidFor(t.id);
    const info = await cli([u.slice(0, 8), "info"]); assert.equal(info.code, 0, info.err); assert.match(info.out, /Water the plants/); assert.match(info.out, new RegExp(u));
    const bare = await cli([u.slice(0, 8)]); assert.equal(bare.code, 0, bare.err); assert.match(bare.out, /Water the plants/, "a bare uuid prefix alone means info");
    const list = await cli(["list", `uuid:${u.slice(0, 13)}`]); assert.equal(list.code, 0, list.err); assert.match(list.out, /Water the plants/); assert.doesNotMatch(list.out, /plumber/);
    const grouped = await cli(["list", `(uuid:${u.slice(0, 8)}`, "or", "+none)"]); assert.equal(grouped.code, 0, grouped.err); assert.match(grouped.out, /Water the plants/); assert.doesNotMatch(grouped.out, /plumber/, "inside a grouped filter too (vendor/parse.js uuid:)");
    const done = await cli([u.slice(0, 8), "done"]); assert.equal(done.code, 0, done.err);
    assert.equal((await tasks()).find(x => x.id === t.id).status, "done");
  });

  test("WS2-C08 an imported task answers to the uuid in the file", async () => {
    const rec = { uuid: "0badc0de-1111-4222-8333-444455556666", description: "Imported chore", status: "pending", entry: "20261201T080000Z" };
    const r = await cli(["import", "-"], { stdin: JSON.stringify([rec]) }); assert.equal(r.code, 0, r.err);
    const i = await cli(["0badc0de", "info"]); assert.equal(i.code, 0, i.err); assert.match(i.out, /Imported chore/); assert.match(i.out, /0badc0de-1111-4222-8333-444455556666/, "info shows the file's uuid");
    const l = await cli(["list", "uuid:0badc0de-1111"]); assert.equal(l.code, 0, l.err); assert.match(l.out, /Imported chore/);
  });

  test("WS2-C09 an ambiguous prefix is refused with the count", () => {
    const ts = [{ id: "a1", title: "One", status: "next", ext: { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000001" } }, { id: "a2", title: "Two", status: "next", ext: { system: "taskwarrior", id: "abcdef01-0000-4000-8000-000000000002" } }];
    assert.throws(() => M.resolveIds([{ ref: "abcdef01" }], ts, []), /matches 2 tasks; type more of it/);
    assert.throws(() => M.compileFilter(["uuid:abcdef01"], { tasks: ts }), /uuid prefix 'abcdef01' matches 2 tasks/);
    assert.deepEqual(M.resolveIds([{ ref: "abcdef01-0000-4000-8000-000000000002" }], ts, []).map(t => t.title), ["Two"]);
    assert.throws(() => M.compileFilter(["(uuid:abcdef01", "or", "+x)"], { tasks: ts }), /The uuid prefix 'abcdef01' matches 2 tasks/, "grouped: vendor/parse.js reports it");
  });
});
