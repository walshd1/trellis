"use strict";
/* Trellis: search within a page's subtree or a folder, and for words that sit together (docs/benchmarks/
 * GAPS-INDUSTRY.md row D6).
 *
 * Three more search terms for notes and pages, added to the query language of js/notes/search-query.js through its
 * open table SearchQuery.more (key → value → test of a search document):
 *   under:Handbook   under:"Team handbook"   the page with that title (or id) and every page below it; also the
 *                    pages kept in a folder with that name, and in the folders inside it;
 *   line:"budget approved"      every word of the value on one line of the page;
 *   section:"budget approved"   every word in one section (a heading and the text up to the next heading; the text
 *                               before the first heading is a section too).
 * Each can be negated (-under:Archive) and combined with every other term. Tasks never match them.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). A search drawn before it loaded is drawn again.
 * Until then the three words are plain search words, as before. No start-up code beyond the table itself.
 * API: SearchQuery.scope = {sameLine(text, words), sameSection(markdown, words), wordsOf(value), under(page, value, o)}
 * with o = {get(id), title(page), folders()} (the page store and the folders, given by the caller so the functions stay
 * pure). Tests: test/industry-gaps.smoke.js (IG-50), test/industry-gaps.test.js (IGU-43).
 */
(function () {
  const wordsOf = v => String(v ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hasAll = (part, words) => { const s = part.toLowerCase(); return words.every(w => s.includes(w)); };
  /** Whether every word is on one line of a text. */
  const sameLine = (text, words) => words.length > 0 && String(text || "").split("\n").some(ln => hasAll(ln, words));
  /** Whether every word is in one section of a Markdown text: a heading with what follows it up to the next heading. Headings inside code blocks do not count. */
  function sameSection(md, words) {
    if (!words.length) return false; const parts = [[]]; let fence = "";
    String(md || "").split("\n").forEach(ln => { const f = /^\s*(```+|~~~+)/.exec(ln);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; } else if (!fence && /^#{1,6}\s/.test(ln)) parts.push([]);
      parts[parts.length - 1].push(ln); });
    return parts.some(p => hasAll(p.join("\n"), words));
  }
  /** Whether a page is the named page, below it, or kept in the named folder or a folder inside it. o: {get(id), title(page), folders()}. */
  function under(page, value, o) {
    const v = String(value ?? "").trim().toLowerCase(); if (!v || !page) return false;
    const named = x => !!x && (String(x.id).toLowerCase() === v || String(o.title(x) || "").trim().toLowerCase() === v);
    const seen = new Set(); for (let c = page; c && !seen.has(c.id); c = c.parentId ? o.get(c.parentId) : null) { if (named(c)) return true; seen.add(c.id); }
    const fs = o.folders(), byId = new Map(fs.map(f => [f.id, f]));
    return fs.some(f => { if (!(f.members || []).includes(page.id)) return false; const up = new Set();
      for (let c = f; c && !up.has(c.id); c = c.parentId ? byId.get(c.parentId) : null) { if (named(c)) return true; up.add(c.id); } return false; });
  }
  SearchQuery.scope = { wordsOf, sameLine, sameSection, under };
  if (!globalThis.document) return; // Node tests stop here
  const M = SearchQuery.more, O = { get: id => AFP.get(id), title: p => (p.otype ? p.title : AFP.titleOf(p)), folders: () => DocsOrg.folders() };
  const pageOf = d => (d.kind === "task" ? null : d.p);
  M.under = v => d => under(pageOf(d), v, O);
  M.line = v => { const w = wordsOf(v); return d => !!pageOf(d) && sameLine(d.text, w); };
  M.section = v => { const w = wordsOf(v); return d => !!pageOf(d) && sameSection(d.raw, w); };
  SearchQuery.FIELDS.push("under", "line", "section");
  if (S.search || /^w11s-s-/.test(String(S.route || ""))) scheduleRender(); // a search or saved search drawn before this file loaded read the three words as plain words; no other view is drawn again
})();
