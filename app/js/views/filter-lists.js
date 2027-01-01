/* Saved filters and search, Todoist style (tt): a /Section query names a section, and a comma-separated query shows one
 * group per part. The query atoms live in js/core/parse.js (todoistAtom, splitLists).
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  /* ======================================================================
     Todoist filters: section names and comma-separated lists
     ====================================================================== */
  const secMap = () => { const m = {}; Object.values(S.projects).forEach(p => (p.sections || []).forEach(x => { if (x && x.id) m[x.id] = x.title || x.name || ""; })); return m; };
  ["compile", "search"].forEach(k => Layers.add("filter:" + k, (a, inner) => inner([a[0], Object.assign({ sections: secMap() }, a[1] || {})])));
  /** The parts of a multi-part search ("a, b": compileSearchQuery or compileFilter); null for a single query or one that doesn't compile. */
  const partsOf = q => { try { const c = typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q); return c && c.parts && c.parts.length > 1 ? c.parts : null; } catch (e) { return null; } };
  /** One group per query part, each listing the matching tasks (narrowed by the view's own filter when it compiles). */
  function partsHTML(parts, key, viewFilter) {
    let pool = Object.values(S.tasks).filter(t => !t.deletedAt);
    if (viewFilter) { try { const vf = compileFilter(viewFilter); if (!(vf.errors || []).length) pool = pool.filter(vf.test); } catch (e) { /* the filter does not compile: not narrowed */ } }
    return parts.map((p, i) => groupHTML(`<span class="mono">${esc(p.query)}</span>`, pool.filter(p.test).sort(byDefault), { key: `${key}-${i}`, always: true, emptyText: esc(TT("partEmpty", "Nothing matches this part.")), rowOpts: { showStatus: true } })).join("");
  }
  Layers.add("body:savedfilter", (a, inner) => {
    const m = a[0]; const f = (S.settings.filters || []).find(x => x.id === m.fid);
    const v = f && (f.views || []).find(x => x.id === f.viewId);
    const parts = f && (!v || v.kind === "list") && viewSort("filter-" + f.id) === "default" && viewGroup("filter-" + f.id) === "default" ? partsOf(f.query) : null;
    if (!parts) return inner([m]);
    return `<div class="pv pv-list tt-parts">${partsHTML(parts, "ttp-" + f.id, v && v.filter)}</div>`;
  });
  Layers.add("body:search", (a, inner) => {
    const q = S.search; const parts = q ? partsOf(q) : null;
    if (!parts) return inner(a);
    const n = new Set(); const pool = Object.values(S.tasks).filter(t => !t.deletedAt); parts.forEach(p => pool.filter(p.test).forEach(t => n.add(t.id)));
    return `<div class="filters search-sub"><span class="sub muted">${esc(TT("partsCount", "{count} results in {lists} lists for", { count: n.size, lists: parts.length }))} <span class="mono">${esc(q)}</span></span><button class="btn sm" data-act="save-search">${ic("filter")}${esc(TT("saveFilter", "Save as filter"))}</button></div>` + partsHTML(parts, "ttps");
  });

})();
