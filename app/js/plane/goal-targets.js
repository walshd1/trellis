"use strict";
/* Trellis: a measurable target on an initiative (docs/benchmarks/GAPS-INDUSTRY.md row T26).
 *
 * What it is: an initiative can carry a target of one of four kinds: a number (from a start value to a target value,
 * with a unit), an amount of money (the same, with a currency code), yes / no, or linked work (the share of its
 * projects' and epics' tasks that are done, which rolls up by itself). The initiative's page gains a Target block with
 * a progress bar, the current value to update, and Set / Change / Remove; each card of the Initiatives page shows the
 * target's progress on one line. A target that counts down (start above target) works the same way.
 * The target is the new initiative field `goal` = {kind: "number" | "money" | "yesno" | "work", from, to, now, unit}.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds an AFTER
 * entry (the block and the card lines) and the actions plgo-edit, plgo-now, plgo-remove and form:plgo.
 * API: Plane.goalProgress(goal, work) → {pct, text, reached} (work = {done, total, pct}, used by the "work" kind).
 * Tests: test/industry-gaps.smoke.js (IG-26), test/industry-gaps.test.js (IGU-21).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.goal."), P = Plane;
  const KINDS = { number: () => T("k.number", "Number"), money: () => T("k.money", "Money"), yesno: () => T("k.yesno", "Yes / no"), work: () => T("k.work", "Linked work") };
  const n = v => { const x = +v; return isFinite(x) ? x : 0; };
  /** A value with its unit: money through the browser's currency format when the unit is a currency code, else "12 km". */
  function show(g, v) {
    if (g.kind === "money" && /^[A-Za-z]{3}$/.test(g.unit || "")) { try { return new Intl.NumberFormat(undefined, { style: "currency", currency: g.unit.toUpperCase(), maximumFractionDigits: 2 }).format(v); } catch (e) { /* not a currency the browser knows: fall through */ } }
    return String(Math.round(v * 100) / 100) + (g.unit ? " " + g.unit : "");
  }
  /** How far a target is: a percentage from 0 to 100, a line of text and whether it is reached. */
  function goalProgress(g, work) {
    if (!g) return null;
    if (g.kind === "work") { const w = work || { done: 0, total: 0, pct: 0 }; return { pct: w.pct, text: T("workText", "{done} of {total} linked tasks done", w), reached: w.total > 0 && w.done === w.total }; }
    if (g.kind === "yesno") return { pct: g.now ? 100 : 0, text: g.now ? T("reached", "Reached") : T("notYet", "Not reached yet"), reached: !!g.now };
    const from = n(g.from), to = n(g.to), now = g.now == null || g.now === "" ? from : n(g.now);
    const pct = to === from ? (now >= to ? 100 : 0) : Math.max(0, Math.min(100, Math.round((now - from) / (to - from) * 100)));
    return { pct, text: T("of", "{now} of {to}", { now: show(g, now), to: show(g, to) }), reached: pct >= 100 };
  }
  P.goalProgress = goalProgress;
  const find = id => (S.settings.initiatives || []).find(x => x.id === id);
  const progressOf = ini => goalProgress(ini.goal, ini.goal && ini.goal.kind === "work" ? PLT.initProgress(ini) : null);
  const save = () => { saveSettings(); renderBody(); };
  /** The Target block of an initiative's page. */
  const block = ini => { const g = ini.goal, pr = progressOf(ini);
    return html`<div class="card pl-sec plgo-box" data-plgo="${ini.id}"><div class="section-t">${T("title", "Target")}</div>
      ${g ? html`<div class="plgo-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pr.pct}" aria-label="${T("title", "Target")}"><i style="width:${pr.pct}%"></i></div><div class="hstack pl-wrap"><b class="plgo-pct">${pr.pct}%</b><span class="plgo-text">${pr.text}</span>
        ${g.kind === "yesno" ? html`<label class="lbl pj-check"><input type="checkbox" data-act-change="plgo-now" data-v="${ini.id}" ${g.now ? "checked" : ""}> ${T("reached", "Reached")}</label>` : g.kind === "work" ? "" : html`<label class="lbl">${T("now", "Current value")} <input type="number" step="any" class="ctl sm plgo-now" data-act-change="plgo-now" data-v="${ini.id}" value="${g.now == null ? n(g.from) : g.now}"></label>`}
        <button class="btn sm" data-act="plgo-edit" data-v="${ini.id}">${T("change", "Change target")}</button><button class="btn sm" data-act="plgo-remove" data-v="${ini.id}">${T("remove", "Remove target")}</button></div>`
      : html`<div class="hstack pl-wrap"><span class="muted">${T("none", "No target yet")}</span><button class="btn sm" data-act="plgo-edit" data-v="${ini.id}">${T("set", "Set a target")}</button></div>`}</div>`; };
  AFTER.push(() => {
    const r = String(S.route || ""), body = document.getElementById("viewBody"); if (!body) return;
    if (r.startsWith("initiative-")) { const ini = find(r.slice(11)); if (ini && !body.querySelector(".plgo-box")) body.insertAdjacentHTML("afterbegin", String(block(ini))); return; }
    if (r !== "initiatives") return;
    body.querySelectorAll('.plt-icard[data-route^="initiative-"]').forEach(card => { const ini = find(card.dataset.route.slice(11)), pr = ini && !card.querySelector(".plgo-line") && progressOf(ini);
      if (pr) card.insertAdjacentHTML("beforeend", String(html`<div class="pl-small plgo-line">${T("line", "Target: {pct}% · {text}", pr)}</div>`)); });
  });
  /** The set / change target dialog. */
  function editor(ini) {
    const g = ini.goal || { kind: "number", from: 0, to: 100, unit: "" };
    openModal(String(html`<h2>${T("title", "Target")}: ${ini.name}</h2><form class="stack" data-form="plgo" data-v="${ini.id}">
      <label>${T("kind", "Measured as")}<select class="ctl" name="kind">${Object.keys(KINDS).map(k => html`<option value="${k}" ${g.kind === k ? "selected" : ""}>${KINDS[k]()}</option>`)}</select></label>
      <div class="pl-2col"><label>${T("from", "Start value")}<input type="number" step="any" class="ctl" name="from" value="${n(g.from)}"></label><label>${T("to", "Target value")}<input type="number" step="any" class="ctl" name="to" value="${n(g.to)}"></label></div>
      <label>${T("unit", "Unit, or a currency code for money (EUR, USD)")}<input class="ctl" name="unit" maxlength="12" value="${g.unit || ""}"></label>
      <p class="muted pl-small">${T("help", "Yes / no and Linked work need no values: linked work counts the done tasks of this initiative's projects and epics.")}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${L("common.cancel")}</button><button class="btn primary">${L("drawer.save")}</button></div></form>`));
  }
  Object.assign(ACT, {
    "plgo-edit": el => { const ini = find(el.dataset.v); if (ini) editor(ini); },
    "plgo-remove": el => { const ini = find(el.dataset.v); if (!ini) return; const prev = ini.goal; ini.goal = null; save(); toast(T("removed", "Target removed"), () => { ini.goal = prev; save(); }); },
    "plgo-now": el => { const ini = find(el.dataset.v); if (!ini || !ini.goal) return; ini.goal = Object.assign({}, ini.goal, { now: ini.goal.kind === "yesno" ? !!el.checked : n(el.value) }); save(); },
    "form:plgo": f => { const ini = find(f.dataset.v); if (!ini) return; const kind = Object.keys(KINDS).includes(f.kind.value) ? f.kind.value : "number", old = ini.goal || {};
      ini.goal = kind === "work" ? { kind } : kind === "yesno" ? { kind, now: old.kind === "yesno" ? !!old.now : false } : { kind, from: n(f.from.value), to: n(f.to.value), unit: f.unit.value.trim().slice(0, 12), now: old.kind === kind && old.now != null ? old.now : n(f.from.value) };
      closeModal(); save(); },
  });
  addStyle(`.plgo-bar{height:8px;border-radius:5px;background:var(--surface-2);overflow:hidden;margin:6px 0 8px}.plgo-bar i{display:block;height:100%;background:var(--accent);border-radius:5px}.plgo-now{width:110px}.plgo-line{margin-top:4px}`);
})();
