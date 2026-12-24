"use strict";
/* Trellis: fold any heading or list in a page, in place (docs/benchmarks/GAPS-INDUSTRY.md row D17).
 *
 * A folded heading hides everything below it up to the next heading of the same or a higher level (text, lists, tables,
 * page cards and linked views alike); a folded list hides its sub-items. A folded block shows "⋯". The page's text is
 * never changed and nothing syncs: which blocks are folded is kept on this device (localStorage "trellis-page-folds-v1":
 * {<doc key>: [fold keys]}, at most MAX_DOCS documents), keyed by the block's text, so a fold follows its heading when
 * other text is added or removed and is forgotten when the heading itself is renamed.
 * How: the editor's blocks are not touched. The folds are drawn by one style sheet (#pgf-style) of nth-child rules
 * for the document on screen, rebuilt after every redraw (AFTER) and after every change of an editor's blocks (a
 * MutationObserver on each page editor). So the editor's own state, its undo steps and the Markdown it writes know
 * nothing of folds. If the caret lands in a hidden block (Enter at the end of a folded heading, a search hit), that
 * block's fold opens.
 * Places: the block menu of a heading or a list ("Fold" / "Unfold", AFE.registerBlockMenu); a click on the "⋯" after a
 * folded heading; Page More → "Fold all" / "Unfold all" (AFP.moreItems, data-act pgf-all).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * API: AFP.folds = {plan(seq, folded) (pure), keys(docKey), toggle(docKey, key), setAll(docKey, on), apply(), scan(body)}.
 * Strings: pgf.* (lazy). Tests: test/industry-gaps.smoke.js (IG-60), test/industry-gaps.test.js (IGU-51).
 */
(function () {
  const T = LXP("pgf."), LS = "trellis-page-folds-v1", MAX_DOCS = 300;
  /** Which blocks are hidden and which are drawn folded. seq: the document's blocks in order, each {kind: "h", level, key},
   *  {kind: "l", key} (a list with sub-items) or {kind: "x"}; folded: a Set of keys. A heading inside a folded section is
   *  hidden and its own fold does not count until the section opens. @returns {{hide: boolean, folded: boolean}[]} */
  function plan(seq, folded) {
    let level = 0; // the level of the folded heading whose section is being hidden; 0: none
    return seq.map(b => {
      if (b.kind === "h" && level && b.level <= level) level = 0;
      const hide = !!level, on = !hide && b.kind !== "x" && folded.has(b.key);
      if (on && b.kind === "h") level = b.level;
      return { hide, folded: on };
    });
  }
  const all = () => { const o = lsGetJSON(LS, {}); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; };
  /** The fold keys kept for a document. @returns {Set<string>} */
  const keys = doc => new Set((Array.isArray(all()[doc]) ? all()[doc] : []).filter(k => typeof k === "string"));
  /** Keep a document's fold keys (none: the document is forgotten); the oldest documents go once there are more than MAX_DOCS. */
  function save(doc, set) {
    const o = all(); delete o[doc]; if (set.size) o[doc] = [...set].slice(0, 500);
    const ks = Object.keys(o); ks.slice(0, Math.max(0, ks.length - MAX_DOCS)).forEach(k => delete o[k]);
    lsSetJSON(LS, ks.length ? o : null);
  }
  /** The document key of the page body an element sits in ("" outside one). */
  const docKey = el => { const b = el.closest(".afp-body[data-afp-doc]"); return b ? b.getAttribute("data-afp-doc") || "" : ""; };
  const txt = el => String(el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  /** A document body's blocks in order, each with its key, element and a CSS selector that finds it without touching it. */
  function scan(body) {
    const seq = [], seen = new Map(), base = `.afp-body[data-afp-doc="${CSS.escape(docKey(body))}"]`;
    const key = (k, t) => { const s = k + "|" + t, n = seen.get(s) || 0; seen.set(s, n + 1); return s + "|" + n; };
    [...body.children].forEach((seg, i) => {
      const sel = `${base} > :nth-child(${i + 1})`, ed = seg.classList.contains("afp-seg") ? seg.querySelector(".afe-ed") : null;
      if (!ed) { seq.push({ kind: "x", el: seg, sel }); return; }
      [...ed.children].forEach((b, j) => {
        const bs = `${sel} .afe-ed > :nth-child(${j + 1})`, h = /^H([1-6])$/.exec(b.tagName);
        if (h) seq.push({ kind: "h", level: +h[1], key: key("h" + h[1], txt(b)), el: b, sel: bs });
        else if (/^(UL|OL)$/.test(b.tagName) && b.querySelector("li ul, li ol")) seq.push({ kind: "l", key: key("l", txt(b.querySelector("li").firstChild || b)), el: b, sel: bs });
        else seq.push({ kind: "x", el: b, sel: bs });
      });
    });
    return seq;
  }
  /** Rebuild the fold style sheet for every page body on screen; a fold that hides the caret opens first. */
  function apply() {
    const css = [], sel = getSelection(), a = sel && sel.anchorNode, at = a && document.activeElement && document.activeElement.contains(a) ? a : null;
    document.querySelectorAll(".afp-body[data-afp-doc]").forEach(body => {
      const doc = docKey(body), set = keys(doc); if (!set.size) return;
      const seq = scan(body); let pl = plan(seq, set);
      if (at) { // the caret is in a block a fold hides: open that fold
        let opener = null; seq.forEach((b, i) => { if (pl[i].folded) { if (b.kind === "h") opener = b; else if ([...b.el.querySelectorAll("li ul, li ol")].some(x => x.contains(at))) { set.delete(b.key); } } if (pl[i].hide && b.el.contains(at) && opener) set.delete(opener.key); });
        if (set.size !== keys(doc).size) { save(doc, set); pl = plan(seq, set); }
      }
      seq.forEach((b, i) => {
        if (pl[i].hide) css.push(`${b.sel}{display:none!important}`);
        else if (pl[i].folded && b.kind === "h") css.push(`${b.sel}::after{content:"⋯";margin-inline-start:.5em;padding:0 .4em;border-radius:6px;background:var(--surface-2);color:var(--muted);font-size:.8em;font-weight:400;cursor:pointer}`);
        else if (pl[i].folded) css.push(`${b.sel} li > ul,${b.sel} li > ol{display:none!important}`, `${b.sel} li:has(> ul,> ol)::after{content:"⋯";margin-inline-start:.5em;color:var(--muted)}`);
      });
    });
    let st = document.getElementById("pgf-style"); if (!st) { st = document.createElement("style"); st.id = "pgf-style"; document.head.appendChild(st); }
    const text = css.join("\n"); if (st.textContent !== text) st.textContent = text;
  }
  /** Fold or unfold one block of a document by its key. @returns {boolean} whether it is folded now */
  function toggle(doc, key) { const set = keys(doc), on = !set.has(key); if (on) set.add(key); else set.delete(key); save(doc, set); apply(); return on; }
  /** Fold every heading and every list with sub-items of the document on screen (on), or open them all. @returns {number} how many are folded now */
  function setAll(doc, on) {
    const body = document.querySelector(`.afp-body[data-afp-doc="${CSS.escape(doc)}"]`), set = new Set(on && body ? scan(body).filter(b => b.kind !== "x").map(b => b.key) : []);
    if (on) dropCaret(); // or the caret would open its own section again
    save(doc, set); apply(); return set.size;
  }
  /** The block of a document an element is, as scan() sees it (or null). */
  const blockOf = el => { const body = el.closest(".afp-body[data-afp-doc]"); return body ? scan(body).find(b => b.el === el) || null : null; };
  /** Drop the caret, so that folding the section it is in does not open it again at once. */
  const dropCaret = () => { const s = getSelection(); if (s) s.removeAllRanges(); };

  let due = 0; const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; apply(); }); };
  const watched = new WeakSet(), mo = new MutationObserver(soon);
  AFTER.push(() => { document.querySelectorAll(".afp-body[data-afp-doc] .afe-ed").forEach(ed => { if (!watched.has(ed)) { watched.add(ed); mo.observe(ed, { childList: true, characterData: true, subtree: true }); } }); apply(); });
  document.addEventListener("selectionchange", () => { const st = document.getElementById("pgf-style"); if (st && st.textContent) soon(); });
  // a click on the "⋯" after a folded heading (to the right of its text) opens it
  document.addEventListener("click", e => {
    const h = e.target instanceof Element && /^H[1-6]$/.test(e.target.tagName) ? e.target : null, b = h && blockOf(h); if (!b || !keys(docKey(h)).has(b.key)) return;
    const r = document.createRange(); r.selectNodeContents(h); const rs = r.getClientRects(), last = rs[rs.length - 1];
    if (last && (getComputedStyle(h).direction === "rtl" ? e.clientX < last.left - 2 : e.clientX > last.right + 2)) toggle(docKey(h), b.key);
  });
  AFE.registerBlockMenu((st, blk) => { const b = blockOf(blk); if (!b || b.kind === "x") return []; const doc = docKey(blk), on = keys(doc).has(b.key);
    return [{ icon: on ? "▾" : "▸", label: on ? T("unfold", "Unfold") : T("fold", "Fold"), run: () => { if (!on) dropCaret(); toggle(doc, b.key); } }]; });
  ACT["pgf-all"] = (el, e, c) => { closeModal(); const on = !keys(c.v).size; setAll(c.v, on); };
  AFP.moreItems.push((p, b) => (p.deletedAt || p.mode === "edgeless" || !/^(?:#{1,6} |[ \t]+(?:[-*+]|\d+[.)]) )/m.test(p.body || "") ? "" : b("pgf-all", "afpout", keys(p.id).size ? T("unfoldAll", "Unfold all") : T("foldAll", "Fold all"))));
  AFP.folds = { plan, keys, toggle, setAll, apply, scan };
})();
