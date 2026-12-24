/* Trellis: import a ClickUp CSV export (docs/benchmarks/GAPS-INDUSTRY.md row T40; Node: the pure part).
 *
 * What it is: ImportFormats.clickupCSV(text, opts) turns the CSV that ClickUp saves when a List, Folder or Space is
 * exported into an import plan (the same plan every importer returns, js/io/importers-more.js). Written from the column
 * names of the export as its users describe them, not from any ClickUp code; columns are found by name, in any order,
 * and a missing column is simply not read:
 *   - "List Name" → a project per list (the file's name when there is none); "Status" → a section of that project, and
 *     a status of complete / closed / done (or a "Date Closed" / "Date Done" value) completes the task;
 *   - "Task Name" → title, "Task Content" → notes, "Due Date" and "Start Date" (a number of milliseconds or a written
 *     date) → due and start, "Priority" (1 urgent … 4 low, or the names) → priority, "Tags" → tags, the first of
 *     "Assignees" → assignee, "Time Estimated" (milliseconds) → the estimate in minutes;
 *   - "Parent ID" naming another row's "Task ID" → a subtask of it.
 * Importing the same file again updates the same tasks (ext: system "clickup", the Task ID).
 * What loads it: the Lazy group "importers" (js/io/import-ui.js), after js/io/importers-more.js; the Settings → Import
 * card is in js/io/import-settings.js and the dispatch in js/io/import-preview.js (kind "clickup").
 * Tests: test/clickup-import.test.js (Node), test/industry-gaps.smoke.js (IG-40).
 */
"use strict";
(() => {
  const F = (() => { try { return ImportFormats; } catch (e) { return require("./importers-more.js"); } })();
  const K = F.kit;
  const COLS = { id: ["task id"], title: ["task name"], notes: ["task content", "description"], status: ["status"], due: ["due date"], start: ["start date"], created: ["date created"],
    closed: ["date closed", "date done"], parent: ["parent id"], assignees: ["assignees", "assignee"], tags: ["tags"], priority: ["priority"], list: ["list name", "list"], estimate: ["time estimated"] };
  /** "[a, b]" or "a, b" as a list of trimmed names. */
  const listOf = s => String(s || "").replace(/^\s*\[|\]\s*$/g, "").split(",").map(x => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
  /** A ClickUp date cell (milliseconds since 1970, or a written date) as a plan date, date only when it has no time of day. */
  function dateCell(v, o) {
    v = String(v || "").trim(); if (!v) return null;
    if (/^\d{11,14}$/.test(v)) { const d = new Date(+v), p = n => String(n).padStart(2, "0"), day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; return d.getHours() || d.getMinutes() ? `${day}T${p(d.getHours())}:${p(d.getMinutes())}` : day; }
    return K.dateOf(v, { order: "MDY", now: o.now, midnightIsDate: true });
  }
  const PRIO = { 1: 4, urgent: 4, 2: 3, high: 3, 3: 2, normal: 2, 4: 1, low: 1 };
  /** A ClickUp CSV export as an import plan; {error} when the text is not one. See the file header. */
  function clickupCSV(text, o = {}) {
    const rows = K.IMP.parseCSV(String(text || "").replace(/^\ufeff/, "")).filter(r => r.some(c => String(c || "").trim()));
    if (!rows.length) return { error: "The CSV file is empty." };
    const head = rows[0].map(h => String(h || "").trim().toLowerCase()), idx = {};
    Object.keys(COLS).forEach(k => { const i = head.findIndex(h => COLS[k].includes(h)); if (i >= 0) idx[k] = i; });
    if (!("title" in idx) || !("id" in idx)) return { error: "The CSV has no Task ID and Task Name columns, so it doesn't look like a ClickUp export." };
    const p = K.newPlan("clickup"), byId = new Map(), kids = [];
    p.mapping = [["List Name", "Project"], ["Status", "Section (complete, closed or done: the task is completed)"], ["Task Name / Task Content", "Title / notes"], ["Due Date / Start Date", "Due / start"], ["Priority", "Priority"], ["Tags", "Tags"], ["Assignees", "Assignee (the first)"], ["Time Estimated", "Estimate"], ["Parent ID", "Subtask"]];
    const fallback = String(o.name || "ClickUp").trim() || "ClickUp";
    rows.slice(1).forEach(r => {
      const col = k => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
      if (!col("title")) return;
      const pr = K.projectNamed(p, col("list") || fallback), id = col("id") || K.fnv(pr.name + "|" + col("title"));
      const t = K.task(p, col("title"), { projectKey: pr.key, notes: col("notes") });
      t.importId = "clickup:" + id; t.ext = { system: "clickup", id };
      const status = col("status"), isDone = /^(complete|completed|closed|done)$/i.test(status) || !!col("closed"), sec = status && !isDone ? K.section(pr, status) : null; if (sec) t.sectionKey = sec.key;
      t.due = dateCell(col("due"), o); t.start = dateCell(col("start"), o);
      t.priority = PRIO[col("priority").toLowerCase()] || 0; t.tags = listOf(col("tags"));
      const who = listOf(col("assignees"))[0]; if (who) t.assignee = who;
      const est = Math.round(+col("estimate") / 60000); if (est > 0) t.estimate = est;
      if (/^\d{11,14}$/.test(col("created"))) t.createdAt = +col("created");
      if (isDone) { t.status = "done"; t.completedAt = /^\d{11,14}$/.test(col("closed")) ? +col("closed") : ((o.now || new Date()).getTime()); }
      if (col("parent") && col("parent").toLowerCase() !== "null") kids.push([t, col("parent")]);
      byId.set(id, t.key);
    });
    kids.forEach(([t, parent]) => { if (byId.has(parent) && byId.get(parent) !== t.key) t.parentKey = byId.get(parent); });
    if (!p.tasks.length) return { error: "No tasks found in the CSV file." };
    return K.finish(p);
  }
  F.clickupCSV = clickupCSV;
  try { module.exports = { clickupCSV }; } catch (e) { /* browser */ }
})();
