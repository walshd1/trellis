/* Microsoft To Do from a classic Outlook Tasks CSV export (lazy: LinkTitles.call; merged into W13CM; Node: the pure parts; prefix w13c).
 * Loaded lazily (loaded by js/tasks/link-titles.js). Tests: test/outlook-tasks-import.test.js. */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const OT = (k, fb, v) => { try { return LX("w13c." + k, fb, v); } catch (e) { return String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); } };
  const IOXr = () => { try { return ImportFormats; } catch (e) { return require("./importers-more.js"); } };
  /* One table of the header names classic Outlook for Windows writes when it exports the Tasks folder (File → Open &
     Export → Import/Export → Export to a file → Comma Separated Values), per interface language: English, Simplified
     Chinese. Add a language by adding a name to each list (and its values to OL_VAL). */
  const OL_COLS = {
    subject: ["Subject", "主题"], notes: ["Notes", "备注"], start: ["Start Date", "开始日期"], due: ["Due Date", "截止日期"],
    completed: ["Date Completed", "完成日期"], complete: ["Complete", "% Complete", "完成", "完成率"], status: ["Status", "状态"],
    priority: ["Priority", "优先级"], categories: ["Categories", "类别"],
  };
  const OL_VAL = {
    done: ["completed", "已完成"], waiting: ["waiting on someone else", "正在等待其他人", "等待其他人"], someday: ["deferred", "已推迟", "推迟"],
    high: ["high", "高"], low: ["low", "低"], yes: ["true", "yes", "是", "100", "100%", "100.00%"],
  };
  /** CSV bytes → {text, legacy}: UTF-8 (with or without BOM) and UTF-16 LE / BE; legacy when characters didn't decode. */
  function decodeCsv(buf) {
    const b = new Uint8Array(buf); let enc = "utf-8", off = 0;
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) off = 3;
    else if (b[0] === 0xff && b[1] === 0xfe) { enc = "utf-16le"; off = 2; } else if (b[0] === 0xfe && b[1] === 0xff) { enc = "utf-16be"; off = 2; }
    else { let ev = 0, od = 0; const n = Math.min(b.length, 2000); for (let i = 0; i < n; i++) if (!b[i]) { if (i % 2) od++; else ev++; } if (od > n / 10 && od > ev * 4) enc = "utf-16le"; else if (ev > n / 10 && ev > od * 4) enc = "utf-16be"; } // no BOM: ASCII punctuation shows the byte order
    const text = new TextDecoder(enc).decode(b.subarray(off));
    return { text, legacy: text.includes("\uFFFD") };
  }
  /** A classic Outlook Tasks CSV export → an import plan (folders become lists, categories tags, status, dates and reminders kept). */
  function outlookTasksCSV(text, o = {}) {
    const K = IOXr().kit; const IMP = K.IMP; const err = msg => ({ error: msg });
    text = String(text || "").replace(/^﻿/, "");
    if (text.length > 20 * 1048576) return err(OT("olBig", "The file is larger than 20 MB."));
    const delim = IMP.detectDelimiter(text); const rows = IMP.parseCSV(text, delim).filter(r => r.some(c => String(c || "").trim()));
    if (rows.length > 50001) return err(OT("olRows", "The file has more than 50,000 rows."));
    const head = (rows[0] || []).map(h => String(h || "").trim().toLowerCase()); const idx = {};
    Object.keys(OL_COLS).forEach(k => { const i = head.findIndex(h => OL_COLS[k].some(n => n.toLowerCase() === h)); if (i >= 0) idx[k] = i; });
    if (!("subject" in idx)) return err(OT("olHeaders", "This file doesn't have the columns of an Outlook Tasks export in a language Trellis reads. Expected headers: {headers}.", { headers: Object.values(OL_COLS).map(l => l.join(" / ")).join(", ") }));
    const name = String(o.fileName || "Outlook").replace(/\.[^.]*$/, "").trim() || "Outlook";
    const p = o.plan || K.newPlan("outlook-csv"); p.src = "Outlook Tasks CSV";
    p.mapping = [["Subject", "Title"], ["Notes", "Notes"], ["Start Date / Due Date", "Start / Due"], ["Status / Complete", "Status"], ["Priority", "Priority"], ["Categories", "Tags"], ["Date Completed", "Completed"]];
    const body = rows.slice(1); const col = (r, k) => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
    const none = v => !v || /^(none|无|1\/1\/4501)$/i.test(v);
    const dv = []; body.forEach(r => ["start", "due", "completed"].forEach(k => { const v = col(r, k); if (!none(v)) dv.push(v); }));
    const order = IMP.detectDateFormat(dv, delim);
    const slashed = dv.filter(v => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(v));
    const d8 = v => (none(v) ? null : K.dateOf(v, { order, now: o.now, dateOnly: true }));
    if (slashed.length && !slashed.some(v => { const m = /^(\d{1,2})[/.-](\d{1,2})/.exec(v); return +m[1] > 12 || +m[2] > 12; })) p.warnings.push(OT("olAmbig", "Dates such as {sample} could be day/month or month/day. They were read as {sample} → {result}.", { sample: slashed[0], result: d8(slashed[0]) || "?" }));
    const is = (list, v) => OL_VAL[list].includes(String(v || "").toLowerCase());
    const pr = K.projectNamed(p, name); let skipped = 0, noDate = 0;
    body.forEach(r => {
      const title = col(r, "subject"); if (!title) { skipped++; return; }
      const t = K.task(p, title, { projectKey: pr.key, notes: col(r, "notes") });
      t.start = d8(col(r, "start")); t.due = d8(col(r, "due"));
      const st = col(r, "status"), pv = col(r, "priority");
      t.priority = is("high", pv) ? 3 : is("low", pv) ? 1 : 0;
      t.tags = col(r, "categories").split(/[;,；，]/).map(x => x.trim()).filter(Boolean);
      if (is("done", st) || is("yes", col(r, "complete"))) {
        t.status = "done"; const c = d8(col(r, "completed"));
        if (c) t.completedAt = new Date(+c.slice(0, 4), +c.slice(5, 7) - 1, +c.slice(8, 10), 12).getTime(); else { t.completedAt = (o.now || new Date()).getTime(); noDate++; }
      } else t.status = is("waiting", st) ? "waiting" : is("someday", st) ? "someday" : "next";
      const sig = K.fnv([t.title, t.start || "", t.due || "", t.status].join("|"));
      t.importId = "outlook-csv:" + name + ":" + sig; t.ext = { system: "outlook-csv", id: name + ":" + sig };
    });
    if (skipped) p.warnings.push(OT("olSkipped", "{count, plural, one {# row without a subject was skipped} other {# rows without a subject were skipped}}", { count: skipped }));
    if (noDate) p.warnings.push(OT("olNoDone", "{count, plural, one {# completed task has no readable completion date: today was used} other {# completed tasks have no readable completion date: today was used}}", { count: noDate }));
    if (o.legacy) p.warnings.push(OT("olLegacy", "Some characters couldn't be read. Save the file as “CSV UTF-8” (in Outlook or Excel) and import it again."));
    if (!p.tasks.length) return err(OT("olEmpty", "No tasks found in the file."));
    const out = K.finish(p); out.counts.skipped = skipped; return out;
  }
  /** Read the picked CSV (encoding detected) as an import file. → Promise<[{name, path, text}]> */
  async function readOutlook(el) {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return [];
    const d = decodeCsv(await f.arrayBuffer()); return [{ name: f.name, path: f.name, text: d.text, legacy: d.legacy }];
  }

  const api = { outlookTasksCSV, decodeCsv, readOutlook, OL_COLS };
  if (typeof ImportFormats === "object" && ImportFormats) ImportFormats.outlookTasksCSV = api.outlookTasksCSV; // the import preview reads it
  if (W.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api); // the lazy w13c modules merge into W13CM
  try { module.exports = api; } catch (e) { /* browser */ }
})();
