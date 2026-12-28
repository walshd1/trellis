"use strict";
/* Trellis: archive a page (docs/benchmarks/GAPS-INDUSTRY.md row D8).
 *
 * What it is: a third place for a page besides the tree and the Trash. An archived page, with the pages below it,
 * leaves the sidebar, the Pages list, search, link suggestions and every other list of pages, but is kept as it is:
 * it is never emptied like the Trash, links to it still open it, and it can be put back where it was.
 * Stored on the page: archivedAt (ms) and, on the pages archived with another one, archivedWith (that page's id).
 * Both sync with the page. AFP.pages() leaves archived pages out unless asked ({archived: true}; js/notes/pages.js).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code beyond that filter.
 * Places: AFP.moreItems ("Archive" or "Restore from the archive", and "Archived pages…" while there are any),
 * AFP.headExtras (the chip .pga-chip on an archived page).
 * Actions: pga-archive, pga-restore, pga-list.
 * API: AFP.archive(id) → pages archived; AFP.unarchive(id) → pages restored; AFP.archived() → the archived pages that
 * were archived by themselves (not with a parent), newest first; AFP.archiveSet(page, descendants, now) → the pages an
 * archive of that page changes (pure).
 * Strings: pga.* (lazy). Tests: test/industry-gaps.smoke.js (IG-52), test/industry-gaps.test.js (IGU-45).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pga.");
  /** What archiving a page changes: [{id, patch}] for the page and for each page below it that is neither archived nor in the Trash. */
  const archiveSet = (p, below, now) => (!p || p.deletedAt || p.archivedAt ? [] : [{ id: p.id, patch: { archivedAt: now, archivedWith: null } }]
    .concat(below.filter(k => !k.deletedAt && !k.archivedAt).map(k => ({ id: k.id, patch: { archivedAt: now, archivedWith: p.id } }))));
  const all = () => AFP.pages({ all: true, archived: true });
  const archive = id => { const set = archiveSet(AFP.get(id), AFP._h.descendants(id), Date.now()); set.forEach(x => AFP.update(x.id, x.patch)); return set.length; };
  /** Put an archived page back, with the pages that were archived with it. @returns {number} pages restored */
  function unarchive(id) {
    const p = AFP.get(id); if (!p || !p.archivedAt) return 0; const set = [p].concat(all().filter(k => k.archivedWith === id && k.archivedAt));
    set.forEach(k => AFP.update(k.id, { archivedAt: null, archivedWith: null })); return set.length;
  }
  const archived = () => all().filter(p => p.archivedAt && !p.archivedWith).sort((a, b) => b.archivedAt - a.archivedAt);
  Object.assign(AFP, { archiveSet, archive, unarchive, archived });
  AFP.headExtras.push((p, kind) => (kind === "pages" && p.archivedAt ? html`<button type="button" class="chip pga-chip" data-act="pga-restore" data-v="${p.archivedWith || p.id}">${T("chip", "Archived · Restore")}</button>` : ""));
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : (p.archivedAt ? b("pga-restore", "archive", T("restore", "Restore from the archive")).replace(`data-v="${esc(p.id)}"`, `data-v="${esc(p.archivedWith || p.id)}"`) : b("pga-archive", "archive", T("archive", "Archive"))) + (archived().length ? b("pga-list", "archive", T("list", "Archived pages…")) : "")));
  Object.assign(ACT, {
    "pga-archive": (el, e, c) => { closeModal(); const n = archive(c.v); if (!n) return; toast(n > 1 ? T("doneN", "Archived the page and the {n} pages below it.", { n: n - 1 }) : T("done", "Archived the page."), () => { unarchive(c.v); render(); }); if (S.route === "page-" + c.v) go("pages"); else render(); },
    "pga-restore": (el, e, c) => { const n = unarchive(c.v); if (!n) return; toast(T("restored", "Restored from the archive.")); if (document.querySelector("#modalWrap .pga-list")) ACT["pga-list"](); else render(); },
    "pga-list": () => { const rows = archived();
      openModal(String(html`<div class="pga-list"><h2>${T("title", "Archived pages")}</h2><p class="sub">${T("sub", "Archived pages are kept, out of the lists and the search. Restoring puts a page back where it was, with the pages below it.")}</p>
        ${rows.length ? html`<ul class="pga-rows">${rows.map(p => html`<li class="pga-row"><button type="button" class="chip btnchip pga-open" data-act="nav" data-route="page-${p.id}">${AFP.titleOf(p)}</button><span class="muted pga-when">${fmtAgo(p.archivedAt)}</span><button type="button" class="btn sm" data-act="pga-restore" data-v="${p.id}">${T("restoreBtn", "Restore")}</button></li>`)}</ul>` : html`<p class="muted pga-none">${T("none", "Nothing is archived.")}</p>`}
        <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div></div>`)); },
  });
  addStyle(`.pga-chip{align-self:flex-start;cursor:pointer;background:color-mix(in srgb,var(--muted) 20%,transparent)}.pga-rows{list-style:none;padding:0;margin-block:8px}
  .pga-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-block:6px;border-block-end:1px solid var(--line)}.pga-when{flex:1;font-size:12px}`);
})();
