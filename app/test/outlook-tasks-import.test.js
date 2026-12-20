/* Wave 13 C, N6: Microsoft To Do import from a classic Outlook Tasks CSV (js/io/outlook-tasks.js outlookTasksCSV on the
   io-extra plan kit). Parse-level checks of SPEC acceptance 1, 2 and 4; applying, re-importing (3) and undo (5) run in the
   page: test/w13-cal.smoke.js W13C-06. Run: node app/test/outlook-tasks-import.test.js */
"use strict";
process.env.TZ = process.env.TZ || "UTC";
const test = require("node:test");
const assert = require("node:assert");
const M = require("../js/io/outlook-tasks.js");

const NOW = new Date(2026, 10, 17, 10, 0);
const EN_HEAD = ["Subject", "Start Date", "Due Date", "Reminder On/Off", "Date Completed", "% Complete", "Categories", "Notes", "Priority", "Status"];
const ZH_HEAD = ["主题", "开始日期", "截止日期", "提醒开/关", "完成日期", "完成率", "类别", "备注", "优先级", "状态"];
const q = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
const csv = (head, rows) => [head].concat(rows).map(r => r.map(q).join(",")).join("\r\n") + "\r\n";
const EN_ROWS = [
  ["Send the report", "11/2/2026", "11/6/2026", "False", "11/5/2026", "100", "", "Quarterly numbers", "High", "Completed"],
  ["Hear back from the landlord", "", "11/20/2026", "False", "", "0", "", "", "Normal", "Waiting on someone else"],
  ["Buy light bulbs", "", "", "False", "", "0", "Home;Errands", "", "Low", "Not Started"],
  ["", "", "", "False", "", "0", "", "orphan note", "Normal", "Not Started"],
];
const ZH_ROWS = [
  ["Send the report", "2026-11-02", "2026-11-06", "否", "2026-11-05", "100", "", "Quarterly numbers", "高", "已完成"],
  ["Hear back from the landlord", "", "2026-11-20", "否", "", "0", "", "", "普通", "正在等待其他人"],
  ["Buy light bulbs", "", "", "否", "", "0", "Home;Errands", "", "低", "未开始"],
  ["", "", "", "否", "", "0", "", "", "普通", "未开始"],
];
const ymdLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function check(p) {
  assert.ok(!p.error, p.error);
  assert.strictEqual(p.tasks.length, 3); assert.strictEqual(p.counts.skipped, 1, "the row without a subject is skipped and counted");
  assert.deepStrictEqual(p.projects.map(x => x.name), ["Tasks-Work"], "one project named after the file");
  const [a, b, c] = p.tasks;
  assert.deepStrictEqual([a.status, b.status, c.status], ["done", "waiting", "next"]);
  assert.strictEqual(ymdLocal(a.completedAt), "2026-11-05", "completedAt from Date Completed");
  assert.deepStrictEqual([a.start, a.due, b.due], ["2026-11-02", "2026-11-06", "2026-11-20"]);
  assert.deepStrictEqual(c.tags, ["home", "errands"]); assert.deepStrictEqual([a.priority, b.priority, c.priority], [3, 0, 1]);
  assert.strictEqual(a.notes, "Quarterly numbers");
  assert.ok(p.tasks.every(t => /^outlook-csv:Tasks-Work:/.test(t.importId) && t.ext.system === "outlook-csv" && t.projectKey === p.projects[0].key));
  return p;
}

test("W13M-01 English Outlook Tasks CSV: 3 tasks and 1 skipped, statuses, tags, completedAt (acceptance 1)", () => {
  const p = check(M.outlookTasksCSV(csv(EN_HEAD, EN_ROWS), { fileName: "Tasks-Work.csv", now: NOW }));
  assert.ok(!p.warnings.some(w => /day\/month/.test(w)), "11/20/2026 settles month/day");
});

test("W13M-02 the Simplified Chinese headers import the same (acceptance 2)", () => {
  const en = M.outlookTasksCSV(csv(EN_HEAD, EN_ROWS), { fileName: "Tasks-Work.csv", now: NOW });
  const zh = check(M.outlookTasksCSV(csv(ZH_HEAD, ZH_ROWS), { fileName: "Tasks-Work.csv", now: NOW }));
  assert.deepStrictEqual(zh.tasks.map(t => t.importId), en.tasks.map(t => t.importId), "same rows → same import ids, whatever the language");
});

test("W13M-03 re-import identity: the same file gives the same ids; a changed row a new one", () => {
  const a = M.outlookTasksCSV(csv(EN_HEAD, EN_ROWS), { fileName: "Tasks-Work.csv", now: NOW });
  const b = M.outlookTasksCSV(csv(EN_HEAD, EN_ROWS), { fileName: "Tasks-Work.csv", now: NOW });
  assert.deepStrictEqual(a.tasks.map(t => t.ext.id), b.tasks.map(t => t.ext.id));
  const rows = EN_ROWS.map(r => r.slice()); rows[2][2] = "12/1/2026";
  const c = M.outlookTasksCSV(csv(EN_HEAD, rows), { fileName: "Tasks-Work.csv", now: NOW });
  assert.deepStrictEqual(c.tasks.map((t, i) => t.ext.id === a.tasks[i].ext.id), [true, true, false]);
});

test("W13M-04 another export language is refused with the expected headers named (acceptance 4)", () => {
  const de = ["Betreff", "Beginnt am", "Fällig am", "Erinnerung Ein/Aus", "Erledigt am", "% erledigt", "Kategorien", "Notizen", "Priorität", "Status"];
  const p = M.outlookTasksCSV(csv(de, [["Bericht senden", "", "", "Aus", "", "0", "", "", "Normal", "Nicht begonnen"]]), { fileName: "Aufgaben.csv" });
  assert.ok(p.error && /Subject \/ 主题/.test(p.error) && /Due Date \/ 截止日期/.test(p.error) && /Status \/ 状态/.test(p.error), p.error);
});

test("W13M-05 encodings: UTF-8 with BOM, UTF-16 LE / BE; a legacy encoding warns", () => {
  const text = csv(ZH_HEAD, ZH_ROWS);
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  const be = Buffer.from(le); for (let i = 0; i < be.length; i += 2) { const x = be[i]; be[i] = be[i + 1]; be[i + 1] = x; }
  for (const [name, b] of [["bom", bom], ["le", le], ["be", be], ["le-nobom", Buffer.from(text, "utf16le")]]) {
    const d = M.decodeCsv(b); assert.strictEqual(d.text.replace(/^﻿/, ""), text, name); assert.strictEqual(d.legacy, false, name);
    check(M.outlookTasksCSV(d.text, { fileName: "Tasks-Work.csv", now: NOW, legacy: d.legacy }));
  }
  const gbkish = Buffer.from([0xd6, 0xf7, 0xcc, 0xe2, 0x2c, 0x53, 0x75, 0x62, 0x6a, 0x65, 0x63, 0x74, 0x0d, 0x0a, 0x78, 0x2c, 0x79]); // "主题" in GBK + ",Subject"
  const d = M.decodeCsv(gbkish); assert.strictEqual(d.legacy, true);
  const p = M.outlookTasksCSV(d.text, { fileName: "x.csv", now: NOW, legacy: true });
  assert.ok(p.warnings.some(w => /CSV UTF-8/.test(w)), "suggests re-saving as CSV UTF-8");
});

test("W13M-06 formula prefixes stay text; ambiguous dates warn with the chosen reading; size and row caps", () => {
  const rows = [["=HYPERLINK(\"http://x\")", "03/04/2026", "", "False", "", "0", "", "+1 call", "Normal", "Not Started"], ["@home -tidy", "", "", "False", "", "0", "", "", "Normal", "Deferred"]];
  const p = M.outlookTasksCSV(csv(EN_HEAD, rows), { fileName: "Odd.csv", now: NOW });
  assert.deepStrictEqual(p.tasks.map(t => t.title), ["=HYPERLINK(\"http://x\")", "@home -tidy"]); assert.strictEqual(p.tasks[0].notes, "+1 call");
  assert.strictEqual(p.tasks[1].status, "someday", "Deferred → someday");
  assert.strictEqual(p.tasks[0].start, "2026-03-04", "comma files read month/day when nothing settles it");
  assert.ok(p.warnings.some(w => /03\/04\/2026 → 2026-03-04/.test(w)), p.warnings.join(" | "));
  const noDone = M.outlookTasksCSV(csv(EN_HEAD, [["Done thing", "", "", "False", "", "100", "", "", "Normal", "Completed"]]), { fileName: "a.csv", now: NOW });
  assert.strictEqual(noDone.tasks[0].completedAt, NOW.getTime()); assert.strictEqual(noDone.warnings.length, 1, "warns about the missing completion date");
  assert.ok(M.outlookTasksCSV("Subject\r\n" + "x".repeat(21 * 1048576), { fileName: "big.csv" }).error);
  assert.ok(M.outlookTasksCSV("Subject\r\n" + "a\r\n".repeat(50001), { fileName: "rows.csv" }).error);
});
