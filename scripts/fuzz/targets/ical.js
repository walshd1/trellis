/* Fuzz target "ical": the sync server's CalDAV iCalendar code (server/src/ical.js parse / fold / escText / toTrellis /
 * durationMin, and server/src/caldav.js icsToFields / taskToIcs, the VTODO <-> task mapping behind PUT and GET on /dav).
 * Inputs {task, mutate, k, text?} (text: a fixture's own VTODO): a generated task (titles, notes and locations in many scripts with line breaks, commas,
 * semicolons and backslashes; dates and times; percent, priority, tags, contexts, reminders) written with taskToIcs, then
 * used as is or edited (the text mutator, plus iCalendar-shaped edits: DTSTART / DUE / TRIGGER / DURATION / COMPLETED values
 * out of range, TZID and VALUE parameters, folded and unfolded lines, deep BEGIN nesting).
 * Properties: icsToFields only refuses with an HttpError (400 / 403) or the parser's 413 Error; start, due and absolute
 * reminders are null or real "YYYY-MM-DD[THH:MM]" dates; relative reminders are finite and not after their anchor;
 * percent is 0-100 and priority 0-5; an unedited task reads back with the same title, notes, location, start and due;
 * every folded line is at most 75 octets and unfolds to the original line.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const I = require("../../../server/src/ical.js");
const { taskToIcs, icsToFields } = require("../../../server/src/caldav.js");
const { HttpError } = require("../../../server/src/http-util.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert, validWhen } = require("../lib/check.js");

const TEXT = ["Buy milk", "Ünïcödé ✓ 日本語", "a,b;c\\d", "line one\nline two", "tab\there", "x".repeat(200), "😀".repeat(40), "é", "  spaced  ", "BEGIN:VEVENT", "a:b", "\"quoted\""];
const DAYS = ["2026-12-06", "2026-02-28", "2024-02-29", "1999-12-31", "2026-12-06T09:30", "2026-01-01T00:00", "2026-06-30T23:59"];
/** A generated task as the sync server holds it. */
function task(r) {
  const t = { id: "t" + r.int(1e6), title: r.pick(TEXT), status: r.pick(["next", "done", "inbox"]), createdAt: 1.7e12 + r.int(1e10), updatedAt: 1.75e12 };
  if (r.chance(0.6)) t.notes = r.pick(TEXT) + (r.chance(0.5) ? "\n" + r.pick(TEXT) : "");
  if (r.chance(0.3)) t.location = r.pick(TEXT);
  if (r.chance(0.7)) t.start = r.pick(DAYS);
  if (r.chance(0.7)) t.due = r.pick(DAYS);
  if (r.chance(0.3)) t.percent = r.pick([0, 1, 50, 99]);
  if (r.chance(0.3)) t.priority = r.int(6);
  if (r.chance(0.3)) t.tags = ["work", "a b", "ünï"].slice(0, r.int(4));
  if (r.chance(0.3)) t.reminders = [r.chance(0.5) ? { id: "r1", type: "abs", at: r.pick(DAYS.filter(d => d.length > 10)) } : { id: "r2", type: "rel", anchor: "due", offsetMin: -r.pick([0, 15, 1440]) }];
  return t;
}
const VALUES = ["20260231", "20261301", "20260100", "20261206T250000", "20261206T236000Z", "00500101T120000Z", "99991231T235959Z", "20261206T120000", "2026-12-06", "20261206T1200", "", "P", "-PT15M", "P99999999999999999999W", "PT9999999999999999H", "-P1D", "P1W2DT3H4M5S", "+PT0S", "2026-02-31", "2026-13-01T10:00", "2026-12-06T24:00"];
const PARAMS = ["", ";VALUE=DATE", ";VALUE=DATE-TIME", ";TZID=Europe/Paris", ";TZID=/America/New_York", ";TZID=Not/AZone", ";TZID=\"Asia/Tokyo\"", ";RELATED=START", ";X=\"a:b;c\""];
/** iCalendar-shaped edits of a VTODO text. */
function icsEdit(r, s) {
  const lines = s.split("\r\n"), at = Math.max(1, lines.indexOf("END:VTODO"));
  for (let n = r.range(1, 3); n > 0; n--) {
    const k = r.int(6);
    if (k <= 2) lines.splice(at, 0, `${r.pick(["DTSTART", "DUE", "X-TRELLIS-START", "COMPLETED", "LAST-MODIFIED", "DURATION", "PERCENT-COMPLETE", "PRIORITY"])}${r.pick(PARAMS)}:${r.pick(VALUES)}`);
    else if (k === 3) lines.splice(at, 0, "BEGIN:VALARM", `TRIGGER${r.pick(PARAMS)}:${r.pick(VALUES)}`, "END:VALARM");
    else if (k === 4) lines.splice(at, 0, ...Array.from({ length: r.pick([5, 13, 40]) }, () => "BEGIN:X"));
    else { const i = r.int(lines.length); lines[i] = I.fold(lines[i] + ";" + "x".repeat(r.int(200))); }
  }
  return lines.join("\r\n");
}

module.exports = {
  ci: 500,
  corpus: () => [],
  generate(rng) { return { task: task(rng), mutate: rng.int(3), k: rng.int(2 ** 31) }; },
  /** Only the documented refusals: an HttpError (400 not iCalendar, 403 not a VTODO) or the parser's 413 Error. */
  allowed: e => (e instanceof HttpError && (e.status === 400 || e.status === 403)) || (e instanceof Error && e.status === 413 && e.constructor === Error),
  run(x) {
    const r = Rng(x.k >>> 0), t = x.task;
    let text = taskToIcs(t, { tasks: {} });
    for (const l of text.split("\r\n")) assert(Buffer.byteLength(l) <= 75, "every folded line is at most 75 octets");
    if (x.mutate === 1) text = icsEdit(r, text);
    if (x.mutate === 2) text = M.mutateText(r, text, [text]);
    if (typeof x.text === "string") text = x.text; // a fixture carries its own text
    const f = icsToFields(text, 1.8e12);
    assert(typeof f.title === "string" && f.title.length > 0 && f.title.length <= 500, "a title of 1-500 characters");
    for (const k of ["start", "due"]) if (f[k] != null) assert(validWhen(f[k]), `${k} is a real date\n${JSON.stringify(f[k])}`);
    for (const rm of f.reminders) {
      if (rm.type === "abs") assert(validWhen(rm.at), `an absolute reminder is a real date\n${JSON.stringify(rm.at)}`);
      else assert(Number.isFinite(rm.offsetMin) && rm.offsetMin <= 0, "a relative reminder is finite and not after its anchor");
    }
    assert(f.percent >= 0 && f.percent <= 100 && f.priority >= 0 && f.priority <= 5, "percent 0-100, priority 0-5");
    if (f._completedAt != null) assert(Number.isFinite(f._completedAt), "a completion time is a number");
    if (x.mutate === 0) {
      const norm = s => String(s || "").replace(/\r\n?/g, "\n");
      assert(f.title === (t.title.replace(/\s+/g, " ").trim() || "Untitled").slice(0, 500), "the title reads back");
      assert(f.notes === norm(t.notes), "the notes read back");
      assert(f.location === norm(t.location), "the location reads back");
      assert(f.start === (t.start || null) && f.due === (t.due || null), `start and due read back (${f.start} / ${f.due} for ${t.start} / ${t.due})`);
    }
    // folding: every line unfolds to itself
    const line = "DESCRIPTION:" + I.escText(t.notes || t.title);
    assert(I.fold(line).replace(/\r\n[ \t]/g, "") === line, "a folded line unfolds to the original");
  },
};
