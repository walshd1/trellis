/* Pure helpers of the w5b files (W5B: each file adds its part in the page). Run: node test/wave5-big.test.js */
"use strict";
const assert = require("node:assert");
const W5B = Object.assign({}, ...["projects/workspace-isolation", "tasks/time-zones", "tasks/comments", "integrations/obsidian-vault", "tasks/rich-notes",
  "projects/bookmarks", "integrations/issue-sources", "io/sign-in-import"].map(f => require("../js/" + f + ".js")));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

t("W5B-U01 time zones: wall time in a fixed zone converts to another zone, across DST, date-only untouched", () => {
  assert.strictEqual(W5B.convertWall("2026-11-20T09:00", "America/New_York", "Europe/Berlin"), "2026-11-20T15:00");
  assert.strictEqual(W5B.convertWall("2026-07-20T09:00", "America/New_York", "Europe/Berlin"), "2026-07-20T15:00");
  assert.strictEqual(W5B.convertWall("2026-11-20T22:30", "America/Los_Angeles", "Asia/Tokyo"), "2026-11-21T15:30");
  assert.strictEqual(W5B.convertWall("2026-03-29T12:00", "Europe/London", "UTC"), "2026-03-29T11:00"); // BST started that morning
  assert.strictEqual(W5B.convertWall("2026-11-20", "America/New_York", "Asia/Tokyo"), "2026-11-20");
  assert.strictEqual(W5B.convertWall("2026-11-20T09:00", "Not/AZone", "UTC"), "2026-11-20T09:00");
  const ms = W5B.wallToMs("2026-11-20T09:00", "America/New_York"); assert.strictEqual(new Date(ms).toISOString(), "2026-11-20T14:00:00.000Z");
  assert.strictEqual(W5B.msToWall(ms, "Asia/Kolkata"), "2026-11-20T19:30");
});

t("W5B-U02 Markdown tables split out of notes (not inside code fences) and round-trip", () => {
  const md = "Intro line\n\n| Item | Qty |\n| --- | ---: |\n| Paint | 2 |\n| Brush \\| roller | 1 |\n\nAfter\n```\n| a | b |\n|---|---|\n```";
  const segs = W5B.splitTables(md);
  assert.strictEqual(segs.length, 3);
  assert.deepStrictEqual(segs[1].table.head, ["Item", "Qty"]);
  assert.deepStrictEqual(segs[1].table.align, ["", "right"]);
  assert.deepStrictEqual(segs[1].table.rows, [["Paint", "2"], ["Brush | roller", "1"]]);
  assert.ok(segs[2].text.includes("```\n| a | b |"), "table inside a code fence stays text");
  const back = W5B.tableToMd([segs[1].table.head].concat(segs[1].table.rows), segs[1].table.align);
  assert.strictEqual(back, "| Item | Qty |\n| --- | ---: |\n| Paint | 2 |\n| Brush \\| roller | 1 |");
});

t("W5B-U03 Obsidian write-back changes only the checkbox marker; stale lines fall back to the title; ambiguity fails safely", () => {
  const note = "# Website\n- [ ] Draft homepage copy 📅 2026-11-25 #writing\n  - [ ] Collect quotes\n- [x] Pick domain name";
  let r = W5B.toggleCheckbox(note, { line: 2, title: "Draft homepage copy" }, true);
  assert.strictEqual(r.text, note.replace("- [ ] Draft", "- [x] Draft"));
  r = W5B.toggleCheckbox(note, { line: 9, title: "Collect quotes" }, true);
  assert.strictEqual(r.line, 3); assert.ok(r.text.includes("  - [x] Collect quotes"));
  r = W5B.toggleCheckbox(note, { line: 4, title: "Pick domain name" }, false); assert.ok(r.text.endsWith("- [ ] Pick domain name"));
  assert.strictEqual(W5B.toggleCheckbox("- [ ] A\n- [ ] A", { title: "A" }, true).error, "ambiguous");
  assert.strictEqual(W5B.toggleCheckbox(note, { title: "Nope" }, true).error, "not_found");
  const tn = "---\ntitle: Review report\nstatus: open\npriority: high\n---\n## Notes\nx";
  const d = W5B.setTaskNoteStatus(tn, true, "2026-11-16").text;
  assert.ok(/status: done/.test(d) && /completedDate: 2026-11-16/.test(d) && /priority: high/.test(d) && d.endsWith("## Notes\nx"));
  assert.ok(/status: open/.test(W5B.setTaskNoteStatus(d, false).text) && !/completedDate/.test(W5B.setTaskNoteStatus(d, false).text));
});

t("W5B-U04 Gitea and Redmine issues normalize like GitHub / GitLab items", () => {
  const g = W5B.normalizeGitea([{ number: 7, title: "Fix login", body: "steps", html_url: "https://git.example/o/r/issues/7", state: "open", updated_at: "2026-11-15T10:00:00Z", due_date: "2026-11-30T00:00:00Z", labels: [{ name: "bug" }], repository: { full_name: "o/r" } }]);
  assert.deepStrictEqual([g[0].key, g[0].state, g[0].due, g[0].labels[0], g[0].ref.repo], ["o/r#7", "open", "2026-11-30", "bug", "o/r"]);
  const r = W5B.normalizeRedmine([{ id: 42, subject: "Printer", status: { id: 5, name: "Closed", is_closed: true }, updated_on: "2026-11-14T08:00:00Z", project: { name: "Office" }, tracker: { name: "Support" }, priority: { name: "High" } }, { id: 43, subject: "Desk", status: { id: 1, name: "New" } }], "https://rm.example/");
  assert.deepStrictEqual([r[0].key, r[0].state, r[0].url, r[0].priority, r[1].state], ["42", "closed", "https://rm.example/issues/42", 3, "open"]);
});

t("W5B-U05 worklog: only time not yet uploaded, whole minutes", () => {
  assert.deepStrictEqual(W5B.worklogDelta({ "2026-11-15": 5400, "2026-11-16": 1830 }, { "2026-11-15": 3600 }), [{ day: "2026-11-15", seconds: 1800 }, { day: "2026-11-16", seconds: 1800 }]);
  assert.deepStrictEqual(W5B.worklogDelta({ "2026-11-15": 3630 }, { "2026-11-15": 3600 }), []);
  assert.strictEqual(W5B.worklogComment("2026-11-16", 5400, ""), "Worked 1h 30m on 2026-11-16. Logged from Trellis.");
});

t("W5B-U06 mentions, command splitting, Trello / Graph shapes", () => {
  assert.deepStrictEqual(W5B.mentionsIn("Ask @priya shah and @Sam about it, not mail@sam.dev", ["Priya Shah", "Priya", "Sam"]), ["Priya Shah", "Sam"]);
  assert.deepStrictEqual(W5B.splitCommand(`code "/Users/me/My Project" --new-window`), ["code", "/Users/me/My Project", "--new-window"]);
  const ex = W5B.trelloBoardToExport({ id: "b1", name: "Home", lists: [{ id: "l1" }], cards: [{ id: "c1", idList: "l1" }] });
  assert.ok(Array.isArray(ex.checklists) && ex.cards.length === 1 && ex.name === "Home");
  assert.deepStrictEqual(W5B.graphToTodo([{ id: "x", displayName: "Tasks", tasks: [{ id: "t" }] }])[0].tasks.length, 1);
});

console.log(`wave5-big.test.js: ${n} groups passed`);
