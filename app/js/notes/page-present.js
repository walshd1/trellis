"use strict";
/* Trellis: present a page as slides inside the app (docs/benchmarks/GAPS-INDUSTRY.md row D11).
 *
 * Page More → "Present" shows the page over the whole window, one slide at a time. A new slide starts at a rule
 * (---) and at a heading of the page's highest heading level (and at level 2 as well when that is level 1); the
 * first slide holds the page's title and whatever comes before the first break. Nothing is saved: the slides are
 * cut from the page's Markdown each time, and each is drawn by a read-only editor (AFE.mount), so tables, code,
 * formulas and pictures look as they do on the page.
 * Keys: → ↓ PageDown Space Enter go forward; ← ↑ PageUp Backspace go back; Home and End jump; F switches the
 * browser's full screen where there is one; Esc leaves. While it is open no other shortcut of the app runs.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Actions: pgp-open, pgp-next, pgp-prev, pgp-full, pgp-close. Element: #pgp (.pgp-slide, .pgp-bar, .pgp-n).
 * API: AFP.slidesOf(markdown) → string[] (pure); AFP.present(pageId, at?) → slides shown; AFP.presenting() →
 * {i, n} or null; AFP.presentEnd().
 * Strings: pgp.* (lazy). Tests: test/industry-gaps.smoke.js (IG-55), test/industry-gaps.test.js (IGU-48).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgp."), MAX = 500;
  /** A page's Markdown cut into slides: at each rule (dropped) and at each heading of the highest level used (and of
   *  level 2 when that is level 1); lines inside code blocks never cut; a [[toc]] line is left out. @returns {string[]} */
  function slidesOf(md) {
    const L = String(md || "").replace(/\r\n?/g, "\n").split("\n"); let fence = "";
    const kind = L.map(ln => { const f = /^\s*(```+|~~~+)/.exec(ln); if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; return 0; }
      if (fence) return 0; const h = /^(#{1,6})\s+\S/.exec(ln); return h ? h[1].length : /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln) ? -1 : /^\s*\[\[toc\]\]\s*$/i.test(ln) ? -2 : 0; }); // heading level, -1 rule, -2 left out
    const top = Math.min(7, ...kind.filter(k => k > 0)), out = []; let cur = [];
    const push = () => { const s = cur.join("\n").trim(); if (s && out.length < MAX) out.push(s); cur = []; };
    L.forEach((ln, i) => { const k = kind[i]; if (k === -2) return; if (k === -1 || k === top || (top === 1 && k === 2)) { push(); if (k > 0) cur.push(ln); } else cur.push(ln); });
    push(); return out;
  }
  /** The slides of a page: its title first (with what comes before the first break), unless the page starts with its own title as a heading. */
  function deck(p) {
    const parts = slidesOf(p.body), title = AFP.titleOf(p), lead = /^#{1,6}\s/.test(parts[0] || "") ? "" : parts.shift() || "";
    const h = /^#{1,6}\s+(\S.*)$/.exec((parts[0] || "").split("\n")[0]);
    if (lead || !h || h[1].trim() !== title) parts.unshift("# " + title.replace(/\s+/g, " ") + (lead ? "\n\n" + lead : ""));
    return parts;
  }
  let P = null; // the open presentation: {slides, i, el, back}
  /** Show slide i (kept inside the deck): draw it, update the counter and the Previous / Next buttons. */
  function show(i) {
    const n = P.slides.length, host = P.el.querySelector(".pgp-slide"); P.i = Math.max(0, Math.min(n - 1, i));
    AFE.mount(host, { value: P.slides[P.i], readOnly: true, placeholder: false, label: T("slide", "Slide {n} of {total}", { n: P.i + 1, total: n }) }); host.scrollTop = 0;
    P.el.querySelector(".pgp-n").textContent = (P.i + 1) + " / " + n;
    P.el.querySelector('[data-act="pgp-prev"]').disabled = P.i === 0; P.el.querySelector('[data-act="pgp-next"]').disabled = P.i === n - 1;
  }
  /** Switch the browser's full screen for the presentation on or off (nothing where the browser has none). */
  const full = () => { if (!P || !P.el.requestFullscreen) return; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else P.el.requestFullscreen().catch(() => {}); };
  const KEYS = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 };
  /** Keys while presenting: move, jump, full screen, leave; every other key stays here, so no shortcut of the app runs under the slides. */
  function onKey(e) {
    if (!P || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Tab") { e.stopPropagation(); return; } // the bar's buttons stay reachable
    const onBtn = e.target.closest && e.target.closest(".pgp-bar button") && (e.key === " " || e.key === "Enter"); // a focused button answers Space and Enter itself
    e.stopPropagation(); if (onBtn) return; e.preventDefault();
    if (e.key === "Escape") presentEnd(); else if (e.key === "Home") show(0); else if (e.key === "End") show(P.slides.length - 1); else if (e.key === "f" || e.key === "F") full(); else if (KEYS[e.key]) show(P.i + KEYS[e.key]);
  }
  /** Keep the focus inside the presentation. */
  const onFocus = e => { if (P && !P.el.contains(e.target)) P.el.focus(); };
  /** Leave the presentation and give the focus back. */
  function presentEnd() {
    if (!P) return; const { el, back } = P; P = null;
    document.removeEventListener("keydown", onKey, true); document.removeEventListener("focusin", onFocus, true);
    if (document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
    el.remove(); if (back && back.isConnected && back.focus) back.focus();
  }
  /** Present a page from slide `at` (0 by default). @returns {number} the number of slides, 0 without the page */
  function present(pid, at) {
    const p = AFP.get(pid); if (!p) return 0; presentEnd();
    const el = document.createElement("div"); el.id = "pgp"; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", T("aria", "Presentation: {title}", { title: AFP.titleOf(p) }));
    const b = (act, label, text) => html`<button type="button" class="btn sm" data-act="${act}" aria-label="${label}" title="${label}">${text}</button>`;
    el.innerHTML = String(html`<div class="pgp-slide"></div><div class="pgp-bar" role="toolbar" aria-label="${T("bar", "Presentation controls")}">${b("pgp-prev", T("prev", "Previous slide"), "←")}<span class="pgp-n" aria-live="polite"></span>${b("pgp-next", T("next", "Next slide"), "→")}${el.requestFullscreen ? b("pgp-full", T("full", "Full screen"), "⛶") : ""}${b("pgp-close", T("close", "Close the presentation"), "✕")}</div>`);
    P = { slides: deck(p), i: 0, el, back: document.activeElement }; document.body.appendChild(el);
    document.addEventListener("keydown", onKey, true); document.addEventListener("focusin", onFocus, true);
    show(at || 0); el.focus(); return P.slides.length;
  }
  Object.assign(AFP, { slidesOf, present, presentEnd, presenting: () => (P ? { i: P.i, n: P.slides.length } : null) });
  Object.assign(ACT, {
    "pgp-open": (el, e, c) => { closeModal(); present(c.v); },
    "pgp-next": () => { if (P) show(P.i + 1); }, "pgp-prev": () => { if (P) show(P.i - 1); }, "pgp-full": full, "pgp-close": presentEnd,
  });
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("pgp-open", "play", T("menu", "Present"))));
  addStyle(`#pgp{position:fixed;inset:0;z-index:1000;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;outline:none}
  .pgp-slide{flex:1;overflow:auto;display:flex;padding:4vh 7vw;font-size:clamp(18px,2.1vw,32px)}.pgp-slide>.afe-wrap{margin:auto;inline-size:100%;max-inline-size:1100px}
  .pgp-slide .afe-count{display:none}.pgp-slide table,.pgp-slide pre{font-size:.75em}.pgp-slide h1{font-size:2em}.pgp-slide h2{font-size:1.6em}.pgp-bar{display:flex;gap:8px;align-items:center;justify-content:center;padding:8px;border-block-start:1px solid var(--line)}
  .pgp-n{min-inline-size:5em;text-align:center;font-variant-numeric:tabular-nums;color:var(--muted)}#pgp:fullscreen .pgp-bar{opacity:.35}#pgp:fullscreen .pgp-bar:hover,#pgp:fullscreen .pgp-bar:focus-within{opacity:1}`);
})();
