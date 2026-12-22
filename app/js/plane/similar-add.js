"use strict";
/* Trellis: similar tasks while adding one (docs/benchmarks/GAPS-INDUSTRY.md row T14).
 *
 * What it is: as you type a new task in the quick-add field (#qa), up to three open tasks whose titles share words with
 * it are listed under the field, so a duplicate is noticed before it is made. Choosing one opens it. The list goes when
 * the field is emptied or the task is added.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Listens for
 * `input`, `keydown` (Enter) and `submit` on the document; draws #qaSimilar after #qaPreview.
 * API: Plane.similarOpen(title) → the matching tasks, best first (a title needs two words of three letters or more; a
 * task matches when it shares at least two of them, or every word of the shorter title).
 * Tests: test/industry-gaps.smoke.js (IG-15).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.sim.");
  /** The words of a title that count: letters and digits, three characters or more, lower case, quick-add tokens (#tag, @context, ~list, !priority) left out. */
  const wordsOf = s => new Set(String(s || "").toLowerCase().replace(/(^|\s)[#@~!+][^\s]*/g, " ").match(/[\p{L}\p{N}]{3,}/gu) || []);
  /** Up to three open tasks whose titles share words with title; [] for a title of fewer than two counted words. */
  function similarOpen(title) {
    const w = wordsOf(title); if (w.size < 2) return [];
    return all().filter(t => !t.deletedAt && !isDoneStatus(t) && t.title).map(t => { const o = wordsOf(t.title); let n = 0; w.forEach(x => { if (o.has(x)) n++; }); return { t, n, full: n > 0 && n === Math.min(w.size, o.size) }; })
      .filter(x => x.n >= 2 || x.full).sort((a, b) => b.n - a.n || (b.t.updatedAt || 0) - (a.t.updatedAt || 0)).slice(0, 3).map(x => x.t);
  }
  Plane.similarOpen = similarOpen;
  const clear = () => { const el = document.getElementById("qaSimilar"); if (el) el.remove(); };
  /** Draw (or remove) the list under the quick-add field for what is typed in it now. */
  function draw() {
    const qa = document.getElementById("qa"), after = document.getElementById("qaPreview"); if (!qa || !after) return clear();
    const list = similarOpen(qa.value); if (!list.length) return clear();
    let el = document.getElementById("qaSimilar"); if (!el) { el = document.createElement("div"); el.id = "qaSimilar"; el.className = "qa-similar"; el.setAttribute("role", "status"); after.insertAdjacentElement("afterend", el); }
    el.innerHTML = String(html`<span class="pl-small muted">${T("label", "Similar tasks:")}</span>${list.map(t => html`<button type="button" class="chip btnchip qa-sim" data-act="open" data-id="${t.id}">${t.title}</button>`)}`);
  }
  let timer = 0;
  document.addEventListener("input", e => { const el = /** @type {HTMLElement} */ (e.target); if (el && el.id === "qa") { clearTimeout(timer); timer = setTimeout(draw, 250); } });
  document.addEventListener("submit", e => { const f = /** @type {HTMLElement} */ (e.target); if (f && f.id === "qaForm") { clearTimeout(timer); clear(); } }, true);
  // Enter in the field adds the task without a submit event (js/core/main.js handles the key): the list goes once the field is empty
  document.addEventListener("keydown", e => { const el = /** @type {HTMLTextAreaElement} */ (e.target); if (e.key === "Enter" && el && el.id === "qa") setTimeout(() => { if (!el.value.trim() || !el.isConnected) { clearTimeout(timer); clear(); } }, 0); });
  addStyle(`.qa-similar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 8px}.qa-sim{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
})();
