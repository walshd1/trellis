"use strict";
/* Trellis: a preview of the linked page on hovering a page link (docs/benchmarks/GAPS-INDUSTRY.md row D4).
 *
 * What it is: resting the pointer on a link to a page (a [[wiki link]] or an @page mention in a page or a note), or
 * moving keyboard focus to one, shows a small card next to it: the page's icon and title, where it sits in the page
 * tree, and the start of its text. Moving away, clicking or pressing Escape closes it. Nothing is loaded for it: the
 * text comes from the page already on the device. A trashed page shows no card.
 * With Zettelkasten mode on, the slip box's own preview (js/notes/zettel-views.js) is shown instead, never both.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js), with the page view. No start-up code.
 * API: AFP.hoverCard(page) → {title, icon, path, text} (path: the titles of the pages above it, outermost first);
 * AFP.showHover(linkElement), AFP.hideHover(); AFP.test.hoverDelay (ms, default 350).
 * Strings: pgh.* (lazy). Tests: test/industry-gaps.smoke.js (IG-48), test/industry-gaps.test.js (IGU-42).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgh."), H = AFP._h, SEL = "[data-zk-prev], .afp-mention[data-route^='page-']", MAX = 320;
  let timer = 0;
  /** What the card of a page shows: its title and icon, the titles of the pages above it, and the start of its text. */
  function hoverCard(p) {
    const text = String(H.plain(p.body) || "").replace(/\s+/g, " ").trim();
    return { title: H.titleOf(p), icon: p.icon || "", path: H.ancestors(p).map(a => H.titleOf(a)), text: text.length > MAX ? text.slice(0, MAX).trimEnd() + "…" : text };
  }
  const box = () => document.getElementById("pgh-pop");
  const hideHover = () => { clearTimeout(timer); const b = box(); if (b) b.hidden = true; };
  /** Show the card of the page a link points to, under the link or above it when there is no room. */
  function showHover(el) {
    const id = el.dataset.zkPrev || (/^page-(.+)$/.exec(el.dataset.route || "") || [])[1], p = id && AFP.get(id); if (!p || p.deletedAt) return hideHover();
    let b = box(); if (!b) { b = document.createElement("div"); b.id = "pgh-pop"; b.className = "pgh-pop"; b.setAttribute("role", "tooltip"); document.body.appendChild(b); }
    const c = hoverCard(p);
    b.innerHTML = String(html`${c.path.length ? html`<div class="pgh-path muted">${c.path.join(" › ")}</div>` : ""}<div class="pgh-h">${c.icon ? html`<span class="pgh-icon" aria-hidden="true">${H.iconH(c.icon)}</span>` : ""}<b>${c.title}</b></div><div class="pgh-b">${c.text || html`<span class="muted">${T("empty", "This page has no text yet.")}</span>`}</div>`);
    const r = el.getBoundingClientRect(), w = Math.min(320, innerWidth - 16); b.style.width = w + "px"; b.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px"; b.hidden = false;
    const h = b.offsetHeight; b.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
  }
  const target = t => (t && t.closest && !Zettel.on() ? t.closest(SEL) : null); // the slip box draws its own preview while it is on
  document.addEventListener("mouseover", e => { const el = target(e.target); if (!el) return; clearTimeout(timer); timer = setTimeout(() => showHover(el), AFP.test.hoverDelay ?? 350); });
  document.addEventListener("mouseout", e => { if (target(e.target)) { clearTimeout(timer); timer = setTimeout(hideHover, 120); } });
  document.addEventListener("focusin", e => { const el = target(e.target); if (el && el.matches("button,[tabindex]")) showHover(el); else hideHover(); });
  document.addEventListener("click", hideHover, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") hideHover(); }, true);
  Object.assign(AFP, { hoverCard, showHover, hideHover });
  addStyle(`.pgh-pop{position:fixed;z-index:80;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:10px 12px;font-size:13px;pointer-events:none;max-block-size:260px;overflow:hidden;text-align:start}
  .pgh-path{font-size:12px;margin-block-end:2px}.pgh-h{display:flex;gap:6px;align-items:center;margin-block-end:4px}.pgh-b{overflow-wrap:anywhere}`);
})();
