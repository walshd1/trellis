"use strict";
/* Trellis: response-time targets per priority, with a countdown (docs/benchmarks/GAPS-INDUSTRY.md row T43).
 *
 * What it is: a project can say how many hours a task of each priority may stay open. It is kept on the project in a
 * new field, `targets` = {[priority 1 to 5]: hours} (no entry or 0: no target). The clock starts when the task is
 * created and follows the task's current priority. An open task with a target shows a countdown in its panel ("3 h
 * 20 min left"), which turns to the warning colour once the target has passed; rows show a chip only for a task that
 * is late or has under a quarter of its time left. A completed task says whether it was done within the target. A
 * cancelled or deleted task, a task with no priority, and a task outside a project have none.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * Plane.psSections entry (.plrt-ps), a DRAWER_SECTIONS entry (.plrt-row), a ROW_META entry (.plrt-chip), ACT plrt-set
 * and, only while an open panel shows a countdown, a one-minute timer that rewrites its text.
 * API: Plane.targetOf(task, project, now) → null or {dueAt, left (ms, negative when late), state: "ok" | "soon" |
 * "late" | "met" | "missed"}; Plane.spanText(ms, lang) → the two largest units of a time span, in the language.
 * Tests: test/industry-gaps.smoke.js (IG-43), test/industry-gaps.test.js (IGU-37).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.rt."), P = Plane, H = 3600e3;
  /** A task's response target; see the file header. */
  function targetOf(t, p, now) {
    const hours = t && p && p.targets && +p.targets[t.priority || 0]; if (!(hours > 0) || t.deletedAt || t.cancelled || !t.createdAt) return null;
    const dueAt = t.createdAt + hours * H, done = isDoneStatus(t);
    if (done) return t.completedAt ? { dueAt, left: dueAt - t.completedAt, state: t.completedAt <= dueAt ? "met" : "missed" } : null;
    const left = dueAt - now; return { dueAt, left, state: left < 0 ? "late" : left < hours * H / 4 ? "soon" : "ok" };
  }
  /** A time span as its two largest units (days, hours, minutes), written in the language: "2 d 3 h", "45 min". */
  function spanText(ms, lang) {
    const m = Math.max(1, Math.round(Math.abs(ms) / 60e3)), parts = [["day", Math.floor(m / 1440)], ["hour", Math.floor(m % 1440 / 60)], ["minute", m % 60]].filter(x => x[1]);
    return parts.slice(0, 2).map(([unit, n]) => new Intl.NumberFormat(lang, /** @type {Intl.NumberFormatOptions} */ ({ style: "unit", unit, unitDisplay: "short" })).format(+n)).join(" ");
  }
  Object.assign(P, { targetOf, spanText });
  const lang = () => document.documentElement.lang || undefined;
  /** The sentence for a target's state. */
  const say = r => { const time = spanText(r.left, lang()); return r.state === "met" ? T("met", "Done within the response target") : r.state === "missed" ? T("missed", "Done after the response target ({time} late)", { time }) : r.state === "late" ? T("late", "Response target missed by {time}", { time }) : T("left", "{time} left to respond", { time }); };
  const of = t => targetOf(t, S.projects[t.projectId], Date.now());
  ROW_META.push(t => { const r = of(t); return r && (r.state === "late" || r.state === "soon") ? String(html`<span class="pl-chip plrt-chip ${r.state}" title="${say(r)}">${spanText(r.left, lang())}</span>`) : ""; });
  let ticking = false; // a one-minute timer runs only while an open panel shows a countdown
  /** Rewrite the countdown in the open panel, and come back in a minute while there is one. */
  const tick = () => { const els = document.querySelectorAll("#drawer .plrt-row[data-plrt]"); ticking = els.length > 0;
    els.forEach(el => { const t = S.tasks[el.dataset.plrt], r = t && of(t); if (r) { el.textContent = say(r); el.className = "sec-row plrt-row " + r.state; } });
    if (ticking) setTimeout(tick, 60e3); };
  DRAWER_SECTIONS.push(t => { const r = of(t); if (r && !ticking) { ticking = true; setTimeout(tick, 60e3); }
    return r ? String(html`<div class="sec-row plrt-row ${r.state}" data-plrt="${t.id}">${say(r)}</div>`) : ""; });
  P.psSections.push(p => String(html`<section class="plrt-ps"><h3>${T("title", "Response targets")}</h3><p class="muted pl-small">${T("sub", "Hours a task of each priority may stay open, counted from when it was created. Empty: no target.")}</p>
    <div class="hstack pl-wrap">${prioChoices().filter(c => c[0] > 0).map(([v, l]) => html`<label class="lbl">${l} <input class="ctl sm plrt-in" type="number" min="0" max="8760" step="any" data-act-change="plrt-set" data-pid="${p.id}" data-v="${v}" value="${(p.targets && p.targets[v]) || ""}" aria-label="${T("hoursA", "Hours for priority {name}", { name: l })}"></label>`)}</div></section>`));
  Object.assign(ACT, {
    "plrt-set": el => { const p = S.projects[el.dataset.pid], v = +el.dataset.v; if (!p || !(v >= 1 && v <= 5)) return; const h = Math.min(8760, Math.max(0, +el.value || 0)), next = Object.assign({}, p.targets);
      next[v] = h; Object.keys(next).forEach(k => { if (!(+next[k] > 0)) delete next[k]; }); // entries without hours are not kept
      if (Object.keys(next).length) p.targets = next; else delete p.targets;
      P._psSave(p); scheduleRender(); },
  });
  addStyle(".plrt-row.ok,.plrt-row.met{color:var(--muted)}.plrt-row.soon,.plrt-chip.soon{color:var(--warn,#b7791f)}.plrt-row.late,.plrt-row.missed,.plrt-chip.late{color:var(--danger)}.plrt-in{inline-size:5.5em}");
})();
