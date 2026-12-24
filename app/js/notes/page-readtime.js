"use strict";
/* Trellis: a page's estimated reading time under its title (docs/benchmarks/GAPS-INDUSTRY.md row D15).
 *
 * A page with at least MIN_WORDS words shows "N min read" among the chips under its title: AFE.readMinutes of its text
 * (js/notes/editor.js: 200 words a minute, the words counted as the word count does). Shorter pages show nothing: an
 * estimate for a few lines is noise. The figure is worked out when the page head is drawn, so it follows the text at
 * the next redraw, not at every key. The editor's own count line (task notes and other editors) carries the same
 * figure after its word and character counts.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Places: AFP.headExtras (.pgr-rt). API: AFP.readTime(page) → minutes, 0 for a page under MIN_WORDS words.
 * Strings: afe.readTime (lazy). Test: test/industry-gaps.smoke.js (IG-58).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const MIN_WORDS = 100;
  /** The minutes a page takes to read; 0 for a page with fewer than MIN_WORDS words. */
  const readTime = p => (p && AFE.stats(p.body).words >= MIN_WORDS ? AFE.readMinutes(p.body) : 0);
  AFP.readTime = readTime;
  AFP.headExtras.push((p, kind) => { const min = kind === "pages" ? readTime(p) : 0; return min ? html`<span class="muted pgr-rt">${LX("afe.readTime", "{min} min read", { min })}</span>` : ""; });
  addStyle(`.pgr-rt{font-size:12.5px;align-self:center}`);
})();
