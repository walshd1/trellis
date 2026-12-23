"use strict";
/* Trellis: form logic (docs/benchmarks/GAPS-INDUSTRY.md row T17).
 *
 * What it is: in a project's Form view, a question can be shown only when an earlier question's answer matches. The form
 * editor gets a Logic block: for each question after the first, "Show … only when [earlier question] is [answer]". While
 * the form is filled in, a question whose rule is not met is hidden and its fields are disabled, so it is not sent and
 * cannot block the form; a question that depends on a hidden one is hidden too. An empty answer in the rule means any
 * answer. Answers compare as text without case: a choice by its name, a checkbox as "yes" when ticked.
 * Stored on the view: form.rules = {[question key]: {when: question key, is: text}} (a new field; a form without it
 * behaves as before).
 * What loads it: the Lazy group "database" (js/projects/database.js; eager "idle"), after js/projects/database-ui.js, so
 * it is no start-up code. Registers an AFTER entry (the Logic block and the first pass over a drawn form), a document
 * input / change listener, and the actions afl-when and afl-is.
 * API: AFDB.formLogic.met(rule, answers) → boolean; AFDB.formLogic.visible(keys, rules, answers) → the keys to show, in
 * order (answers: {[key]: string | string[]}).
 * Tests: test/industry-gaps.smoke.js (IG-19), test/industry-gaps.test.js (IGU-13).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("afl."), H = AFDB._h;
  const norm = s => String(s == null ? "" : s).trim().toLowerCase();
  /** Whether a rule holds for the answers so far: the named question has the rule's answer (any answer when the rule's is empty). */
  function met(rule, answers) {
    const a = [].concat(answers[rule.when] == null ? [] : answers[rule.when]).map(norm).filter(Boolean), want = norm(rule.is);
    return want ? a.includes(want) : a.length > 0;
  }
  /** The questions to show: one without a rule, or whose rule names an earlier, shown question and is met. */
  function visible(keys, rules, answers) {
    const shown = [];
    keys.forEach(k => { const r = (rules || {})[k]; if (!r || !r.when || (shown.includes(r.when) && keys.indexOf(r.when) < keys.indexOf(k) && met(r, answers))) shown.push(k); });
    return shown;
  }
  AFDB.formLogic = { met, visible };
  /** The question key of a drawn question (its first named field; a date range's two fields share one key). */
  const keyOf = q => { const f = q.querySelector("[name]"); return f ? f.getAttribute("name").replace(/:(start|end)$/, "") : ""; };
  /** The answer in a drawn question, as text: a choice by its name, ticked boxes by their labels, a lone checkbox as "yes". */
  function answerOf(q) {
    const out = [];
    q.querySelectorAll("[name]").forEach(f => {
      if (f.tagName === "SELECT") { const o = f.selectedOptions[0]; if (o && f.value) out.push(o.textContent); }
      else if (f.type === "checkbox") { if (f.checked) out.push(f.closest(".afd-mopt") ? f.closest(".afd-mopt").textContent : "yes"); }
      else if (f.value) out.push(f.value);
    });
    return out;
  }
  /** Hide and disable the questions of a drawn form whose rule is not met; show and enable the others. */
  function apply(form) {
    const c = H.viewOf(form), rules = c && c.view.form && c.view.form.rules; if (!rules || !Object.keys(rules).length) return;
    const qs = [...form.querySelectorAll(".afd-q")].map(q => ({ q, k: keyOf(q) })).filter(x => x.k), answers = {};
    qs.forEach(x => { answers[x.k] = answerOf(x.q); });
    const shown = visible(qs.map(x => x.k), rules, answers);
    qs.forEach(x => { const on = shown.includes(x.k); x.q.hidden = !on; x.q.querySelectorAll("[name]").forEach(f => { f.disabled = !on; }); });
  }
  /** The Logic block of the form editor: one row per chosen question after the first. */
  function editorBlock(card) {
    const c = H.viewOf(card); if (!c || card.querySelector(".afl-box")) return;
    const picks = [...card.querySelectorAll('.afd-colpick input[data-act-change="afd-form-field"]')].filter(i => i.checked).map(i => ({ k: i.dataset.v, label: i.parentElement.textContent.trim() }));
    const order = Array.isArray((c.view.form || {}).fields) ? c.view.form.fields : picks.map(p => p.k), qs = order.map(k => picks.find(p => p.k === k)).filter(Boolean), rules = (c.view.form || {}).rules || {};
    if (qs.length < 2) return;
    card.insertAdjacentHTML("beforeend", String(html`<div class="afl-box"><div class="lbl">${T("title", "Logic")}</div><p class="muted afl-sub">${T("sub", "Show a question only when an earlier answer matches. Leave the answer empty for any answer; a ticked checkbox answers “yes”.")}</p>
      ${qs.slice(1).map((q, i) => { const r = rules[q.k] || {}; return html`<div class="afl-row hstack" data-afl="${q.k}"><span>${T("row", "Show “{q}” only when", { q: q.label })}</span>
        <select class="ctl sm" data-act-change="afl-when" data-v="${q.k}" aria-label="${T("whenA", "Question that decides “{q}”", { q: q.label })}"><option value="">${T("always", "Always shown")}</option>${qs.slice(0, i + 1).map(p => html`<option value="${p.k}" ${r.when === p.k ? "selected" : ""}>${p.label}</option>`)}</select>
        ${r.when ? html`<span>${T("is", "is")}</span><input class="ctl sm" data-act-change="afl-is" data-v="${q.k}" value="${r.is || ""}" placeholder="${T("isPh", "Any answer")}" aria-label="${T("isA", "Answer that shows “{q}”", { q: q.label })}">` : ""}</div>`; })}</div>`));
  }
  AFTER.push(() => {
    document.querySelectorAll("form[data-afd-form]").forEach(apply);
    document.querySelectorAll(".afd-form.card .afd-colpick").forEach(el => editorBlock(el.closest(".afd-form")));
  });
  const onEdit = e => { const f = /** @type {HTMLElement} */ (e.target).closest && /** @type {HTMLElement} */ (e.target).closest("form[data-afd-form]"); if (f) apply(f); };
  document.addEventListener("input", onEdit); document.addEventListener("change", onEdit);
  /** Change one question's rule on the view of el; a rule without a deciding question is removed. */
  const setRule = (el, fn) => H.vset(el, v => { const rules = Object.assign({}, (v.form || {}).rules), r = fn(Object.assign({ when: "", is: "" }, rules[el.dataset.v])); if (r.when) rules[el.dataset.v] = r; else delete rules[el.dataset.v]; v.form = Object.assign({}, v.form, { rules }); });
  Object.assign(ACT, {
    "afl-when": el => setRule(el, r => ({ when: el.value, is: r.when === el.value ? r.is : "" })),
    "afl-is": el => setRule(el, r => ({ when: r.when, is: el.value.trim().slice(0, 200) })),
  });
  addStyle(`.afl-box{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}.afl-row{flex-wrap:wrap;gap:8px;margin:6px 0}.afl-sub{font-size:12.5px;margin:2px 0 8px}.afd-q[hidden]{display:none}`);
})();
