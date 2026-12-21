/* Habits (tt): sections (morning, afternoon, evening), a month calendar with stats, and back-filling past days.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  /* ======================================================================
     Habits: sections, month calendar, stats, back-filling past days
     ====================================================================== */
  /** @type {[string, () => string][]} the habit sections: key and label */ const HSECS = [["morning", () => TT("hMorning", "Morning")], ["afternoon", () => TT("hAfternoon", "Afternoon")], ["evening", () => TT("hEvening", "Evening")], ["", () => TT("hOther", "Any time")]];
  const hNeed = c => (c.type === "stopwatch" ? Math.max(1, c.streakMin || 1) * 60 : Math.max(1, c.streakMin || 1));
  const hMet = (c, d) => ((c.countOnDay || {})[d] || 0) >= hNeed(c);
  const hSched = (c, d) => !(c.streakWeekDays && c.streakWeekDays.length && c.streakWeekDays.length < 7) || c.streakWeekDays.includes(parseYmd(d).getDay());
  const hToday = () => (typeof spDay === "function" ? spDay() : today());
  /** Stats for one habit: month rate, days met, current and best streaks, total check-in days. */
  function habitStats(c, month = hToday().slice(0, 7), T = hToday()) {
    const cod = c.countOnDay || {}; const keys = Object.keys(cod).filter(k => cod[k] > 0).sort();
    const first = keys[0] || T; let best = 0, run = 0;
    for (let d = first; d <= T; d = addDays(d, 1)) { if (!hSched(c, d)) continue; if (hMet(c, d)) { run++; best = Math.max(best, run); } else if (d !== T) run = 0; }
    let cur = 0; for (let d = T, i = 0; i < 3660; i++, d = addDays(d, -1)) { if (!hSched(c, d)) continue; if (hMet(c, d)) cur++; else if (d !== T) break; }
    const mStart = month + "-01", mEnd = ymd(new Date(+month.slice(0, 4), +month.slice(5, 7), 0)); let sched = 0, met = 0;
    for (let d = mStart; d <= mEnd && d <= T; d = addDays(d, 1)) { if (!hSched(c, d)) continue; sched++; if (hMet(c, d)) met++; }
    return { month, met, sched, rate: sched ? Math.round(met / sched * 100) : 0, current: cur, best, total: keys.filter(k => hMet(c, k)).length };
  }
  W.habitStats = habitStats;
  Layers.add("body:habits", (args, inner) => {
    const m = args[0];
    const cs = S.settings.counters || [];
    const addCal = h => h.replace(/<button class="btn sm" data-act="sp-c-note" data-v="([^"]+)">/g, (x, id) => `<button class="btn sm" data-act="tt-hcal" data-v="${id}">${ic("cal")}${esc(TT("hCalBtn", "Calendar"))}</button>` + x);
    if (!cs.some(c => c.section)) return addCal(inner([m]));
    let h = "";
    HSECS.forEach(([k, label]) => { const sub = cs.filter(c => (c.section || "") === k); if (!sub.length) return; S.settings.counters = sub; try { h += `<h3 class="tt-hsec">${esc(label())}<span class="muted"> ${sub.length}</span></h3>` + addCal(inner([m])); } finally { S.settings.counters = cs; } });
    return h;
  });
  // The counter form lives inside js/tasks/time-tracking.js's block scope: add the Section field to the open dialog instead.
  function addSectionField(c) {
    const f = $('#modalWrap [data-form="sp-c-save"]'); if (!f || f.ttSection) return;
    const cur = (c && c.section) || "";
    const btns = [...f.querySelectorAll(".row-btns")].pop();
    const html = `<label class="lbl">${esc(TT("hSection", "Section"))}<select class="ctl" name="ttSection">${HSECS.map(([k, l]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label>`;
    if (btns) btns.insertAdjacentHTML("beforebegin", html); else f.insertAdjacentHTML("beforeend", html);
  }
  ["sp-c-new", "sp-c-edit"].forEach(k => { if (ACT[k]) Layers.add("act:" + k, (args, inner) => { const c = args[2]; const r = inner(args); addSectionField(k === "sp-c-edit" && c ? hById(c.v) : null); return r; }); });
  if (ACT["form:sp-c-save"]) Layers.add("act:form:sp-c-save", (args, inner) => {
    const f = args[0]; const sec = f.ttSection ? f.ttSection.value : null; const id = f.dataset.v; const n0 = (S.settings.counters || []).length;
    const r = inner(args);
    if (sec !== null) { const cs = S.settings.counters || []; const c = id ? cs.find(x => x.id === id) : cs.length > n0 ? cs[cs.length - 1] : null; if (c) { if (sec) c.section = sec; else delete c.section; saveSettings(); } }
    return r;
  });
  const hById = id => (S.settings.counters || []).find(x => x.id === id);

  Object.assign(TTX._h, { hById, hMet, hNeed, hSched, hToday, habitStats });

  addStyle(`
  .tt-hsec{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:16px 0 8px}
  .tt-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin:10px 0}
  .tt-tile{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface);display:flex;flex-direction:column}
  .tt-tile b{font-size:18px}
  .tt-hnav{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
  .tt-hcal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
  .tt-hwd{font-size:11px;color:var(--muted);text-align:center}
  .tt-hd{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:8px;padding:4px 0;display:flex;flex-direction:column;align-items:center;font:inherit;cursor:pointer;min-width:0}
  .tt-hd small{font-size:10px;color:var(--muted);min-height:12px}
  .tt-hd.met{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)} .tt-hd.met small{color:var(--accent-ink)}
  .tt-hd.part{background:var(--accent-soft)} .tt-hd.off{opacity:.55} .tt-hd.today{outline:2px solid var(--accent);outline-offset:1px}
  .tt-hd:disabled{opacity:.35;cursor:default}
  `);
})();
