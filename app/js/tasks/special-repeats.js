/* Special repeats (tt): the forgetting curve (review after 1, 2, 4, 7, 15 and 30 days) and yearly on a lunar date.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  /* Special repeats (TickTick): the forgetting curve (review after 1, 2, 4, 7, 15 and 30 days) and yearly on a lunar date. */
  const EBB = [1, 1, 2, 3, 8, 15]; // gaps between reviews: days 1, 2, 4, 7, 15 and 30 after the first time
  /** The Chinese lunar month and day of d ("M-D"), from the embedded table (Lunar) or Intl's Chinese calendar; null when neither knows. */
  const lunarMD = d => { if (typeof Lunar !== "undefined") { const k = Lunar.monthDayKey(d); if (k) return k; } /* w7d: embedded 1900–2100 table, not ICU */ try { const p = new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric" }).formatToParts(parseYmd(d)); return (p.find(x => x.type === "month") || {}).value + "/" + (p.find(x => x.type === "day") || {}).value; } catch (e) { return null; } };
  /** The next day after d (300 to 420 days on) with the same lunar month and day; null when none is found. */
  function lunarNext(d) { const want = lunarMD(d); if (!want) return null; for (let i = 300; i <= 420; i++) { const x = addDays(d, i); if (lunarMD(x) === want) return x; } return null; }
  W.lunarNext = lunarNext;
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return ""; const k = (t.ttRepeat || {}).kind || "";
    return `<div class="tt-srep"><label class="lbl">${esc(TT("srLabel", "Special repeat"))}<select class="ctl sm" data-act-change="tt-srep" data-id="${esc(t.id)}">${[["", TT("srNone", "None")], ["ebb", TT("srEbb", "Forgetting curve (1, 2, 4, 7, 15, 30 days)")], ["lunar", TT("srLunar", "Every year on this lunar date")]].map(([v, l]) => `<option value="${v}" ${k === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>${k === "ebb" ? `<span class="muted">${esc(t.ttRepeat.stage ? TT("srStage", "Review {n} of {total}", { n: t.ttRepeat.stage, total: EBB.length }) : TT("srFirst", "First time; 6 reviews follow"))}</span>` : ""}</div>`;
  });
  ACT["tt-srep"] = (el, e, c) => { const t = S.tasks[c.id]; if (!t) return; const v = el.value; const patch = { ttRepeat: v ? { kind: v, stage: 0 } : null }; if (v && t.recurrence) patch.recurrence = null; if (v === "lunar" && !t.due) patch.due = today(); updateTask(t.id, patch); if (typeof renderDrawer === "function") renderDrawer(); };
  actLayers("tt-srep");
  COMPLETE_HOOKS.push((t, next) => {
    const r = t && t.ttRepeat; if (!r || next || t.recurrence) return;
    const T = today(); let due = null, nr = null;
    if (r.kind === "ebb") { const st = r.stage || 0; if (st >= EBB.length) { toast(TT("srDone", "Finished the review cycle for “{title}”", { title: t.title.slice(0, 40) })); return; } due = addDays(T, EBB[st]); nr = { kind: "ebb", stage: st + 1 }; }
    else if (r.kind === "lunar") { due = lunarNext(t.due ? dateOf(t.due) : T); nr = { kind: "lunar" }; }
    if (!due) return;
    if (t.due && t.due.length > 10) due += t.due.slice(10);
    const f = { title: t.title, notes: t.notes || "", projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, status: "next", contexts: (t.contexts || []).slice(), tags: (t.tags || []).slice(), priority: t.priority || 0, steps: (t.steps || []).map(s => Object.assign({}, s, { done: false })), due, ttRepeat: nr };
    const nt = createTask(f, { implicitStatus: false });
    toast(TT("srNext", "Next review {when}", { when: fmtWhen(due).toLowerCase() }), () => purgeTask(nt.id));
  });


  addStyle(`
  .tt-srep{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-top:8px}
  `);
})();
