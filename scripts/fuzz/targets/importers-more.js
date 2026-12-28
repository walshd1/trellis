/* Fuzz target "importers-more": js/io/importers-more.js Vikunja, Trello, Wekan, Planka, Microsoft To Do, iCalendar VTODO,
 * Reminders CSV, TaskPaper / OmniFocus, Obsidian vaults (Markdown checkboxes, front matter, TaskNotes) and detectJSON, plus
 * the TaskPaper round trip. Property: no exception, a valid plan (or {error}); toTaskPaper → taskpaper keeps plain titles.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
globalThis.Recur = require("../../../app/js/core/recur.js");
const ImportFormats = require("../../../app/js/io/importers-more.js");
const H = require("../lib/harvest.js");
const { formatTarget, NOW } = require("../lib/formats.js");
const { validPlan, assert } = require("../lib/check.js");

const o = { now: NOW };
/** Obsidian: the text split into notes at lines "=== path" (so mutations reach paths and front matter too). */
function obsidian(text) {
  const files = []; let cur = { path: "Inbox.md", text: "" };
  for (const line of text.split("\n")) { if (line.startsWith("=== ")) { files.push(cur); cur = { path: line.slice(4), text: "" }; } else cur.text += line + "\n"; }
  files.push(cur);
  return ImportFormats.obsidian(files, Object.assign({ vault: "V" }, o));
}
/** TaskPaper import, then export of the plan's tasks and import again: plain titles survive. */
function taskpaper(text) {
  const p = ImportFormats.taskpaper(text, o);
  if (p.error) return p;
  validPlan(p);
  const tasks = p.tasks.filter(t => t.title.trim()).map((t, i) => ({ id: "t" + i, title: t.title, status: "next", tags: [], contexts: [] }));
  const back = ImportFormats.taskpaper(ImportFormats.toTaskPaper({ tasks, projects: [] }), o);
  if (!back.error) {
    const norm = s => s.replace(/\s+/g, " ").trim();
    const got = new Set(back.tasks.map(t => norm(t.title)));
    for (const t of tasks) if (/^[\w ,.!?'-]{1,80}$/.test(t.title) && !/^\s*-|:\s*$/.test(t.title)) assert(got.has(norm(t.title)), "TaskPaper round trip keeps the title " + JSON.stringify(t.title));
  }
  return p;
}
/** detectJSON, frontmatter and htmlText on any text. */
function misc(t) {
  let j; try { j = JSON.parse(t); } catch (e) { j = undefined; }
  if (j !== undefined) ImportFormats.detectJSON(j);
  ImportFormats.frontmatter(t); ImportFormats.htmlText(t);
  return { tasks: [] };
}
const note = f => "=== " + f + "\n" + H.fixture("io/" + f);
const vault = ["vault/Projects/Launch.md", "vault/Daily/2026-11-16.md", "vault/Notes/Reading.md", "tasknotes/TaskNotes/Review report.md", "tasknotes/Other.md"].map(note).join("\n");
module.exports = formatTarget({
  ci: 600,
  formats: {
    vikunja: t => ImportFormats.vikunja(t, o), trello: t => ImportFormats.trello(t, o), wekan: t => ImportFormats.wekan(t, o), planka: t => ImportFormats.planka(t, o),
    mstodo: t => ImportFormats.msTodo(t, o), ics: t => ImportFormats.ics(t, o), reminders: t => ImportFormats.remindersCSV(t, o), taskpaper, obsidian, misc,
  },
  corpus: [
    { fmt: "vikunja", text: H.fixture("io/vikunja-data.json") }, { fmt: "trello", text: H.fixture("io/trello-board.json") },
    { fmt: "wekan", text: H.fixture("io/wekan-board.json") }, { fmt: "planka", text: H.fixture("io/planka-board.json") },
    { fmt: "mstodo", text: H.fixture("io/mstodo-lists.json") }, { fmt: "ics", text: H.fixture("io/reminders.ics") },
    { fmt: "reminders", text: H.fixture("io/reminders.csv") }, { fmt: "taskpaper", text: H.fixture("io/omnifocus.taskpaper") },
    { fmt: "obsidian", text: vault }, { fmt: "misc", text: H.fixture("tw-export.json") },
    { fmt: "obsidian", text: "---\ntitle: T\nstatus: open\ntags: [task]\ndue: 2026-11-20\n---\nBody\n- [ ] one #tag 📅 2026-11-20\n  - [x] sub ✅ 2026-11-01\n" },
  ],
});
