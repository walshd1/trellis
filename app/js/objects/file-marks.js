"use strict";
/* Trellis: a PDF file's pages and highlights (docs/benchmarks/GAPS-INDUSTRY.md row D21).
 *
 * On the page of a PDF file (js/objects/files.js) a section "Pages and highlights":
 *  - a page number with "Go to page" (the preview shows that page: the browser's own PDF viewer is given #page=<n>) and
 *    "Copy link to this page": the link `[[file:<attachment id>#page=<n>|<name>, p. <n>]]`, to paste into a page or a note.
 *    Its chip opens the route "file-<id>@<n>": the file's page, shown at that page (js/objects/files.js).
 *  - highlights: a passage copied from the PDF with its page number, kept on the file's record (new field
 *    `marks: [{id, page, text, at}]`, at most 200, each text at most 2000 characters), listed by page; each one jumps to
 *    its page, gives its link, and can be removed. They sync with the file's record like its tags.
 * The app draws no PDF itself, so a highlight is a quoted passage beside the viewer, not a mark painted on the page.
 * What loads it: js/objects/files.js, the first time a PDF's page is shown (its after()). No start-up code.
 * Actions: fom-go, fom-jump, fom-copy, fom-del, form fom-add. API: FilesUI.marks = {MAX, pageNo(v), linkTo(e, page), list(e), add(id, page, text), remove(id, markId)}.
 * Strings: fom.* (lazy). Tests: test/industry-gaps.smoke.js (IG-65), test/industry-gaps.test.js (IGU-55).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before js/objects/files.js
  const T = LXP("fom."), MAX = 200, MAX_TEXT = 2000;
  /** A page number as typed: a whole number from 1 to 99999, else 0. */
  const pageNo = v => { const n = Math.floor(Number(v)); return n >= 1 && n <= 99999 ? n : 0; };
  /** The Markdown link to a page of a file: a chip that opens the file at that page. */
  const linkTo = (e, page) => `[[file:${e.id}#page=${page}|${String(e.name).replace(/[\]|\n]/g, "").trim()}, ${T("p", "p. {n}", { n: page })}]]`;
  /** A file's highlights, by page and then by the time they were added. */
  const list = e => (e && e.rec && Array.isArray(e.rec.marks) ? e.rec.marks : []).filter(m => m && m.id && pageNo(m.page) && typeof m.text === "string").sort((a, b) => a.page - b.page || (a.at || 0) - (b.at || 0));
  /** Add a highlight to a file. @returns {object | null} the highlight; null for no text, a wrong page, a full list or a view-only file */
  function add(id, page, text) {
    const e = FilesUI.entry(id), pg = pageNo(page), t = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    if (!e || FilesUI.locked(e) || !pg || !t || list(e).length >= MAX) return null;
    const m = { id: newId(), page: pg, text: t, at: Date.now() }; FilesUI.patch(id, { marks: list(e).concat([m]) }); return m;
  }
  /** Remove a highlight. @returns {boolean} whether it was there */
  function remove(id, markId) { const e = FilesUI.entry(id), l = list(e); if (!e || FilesUI.locked(e) || !l.some(m => m.id === markId)) return false; FilesUI.patch(id, { marks: l.filter(m => m.id !== markId) }); return true; }
  FilesUI.sections.push((e, lock) => {
    if (FilesUI.previewKind(e) !== "pdf") return "";
    const l = list(e), cur = FilesUI.pageAt(e.id) || 1;
    return html`<div class="fo-sec fom" data-fom="${e.id}"><div class="om-sec-t">${T("title", "Pages and highlights")}</div>
      <div class="hstack fom-go"><label>${T("page", "Page")} <input type="number" class="ctl sm" min="1" max="99999" step="1" value="${cur}" data-fom-n></label><button type="button" class="btn sm" data-act="fom-go" data-v="${e.id}">${T("go", "Go to page")}</button><button type="button" class="btn sm" data-act="fom-copy" data-v="${e.id}">${T("copy", "Copy link to this page")}</button></div>
      ${l.length ? html`<ul class="fom-list">${l.map(m => html`<li><button type="button" class="chip" data-act="fom-jump" data-v="${e.id}" data-page="${m.page}">${T("p", "p. {n}", { n: m.page })}</button><q dir="auto">${m.text}</q><button type="button" class="btn sm afp-ghost" data-act="fom-copy" data-v="${e.id}" data-page="${m.page}">${T("link", "Copy link")}</button>${lock ? "" : html`<button type="button" class="btn sm afp-ghost" data-act="fom-del" data-v="${e.id}" data-id="${m.id}">${LX("afp.remove", "Remove")}</button>`}</li>`)}</ul>` : html`<p class="muted">${T("none", "No highlights yet.")}</p>`}
      ${lock ? "" : html`<form class="fom-add" data-form="fom-add" data-id="${e.id}"><textarea class="ctl" name="t" rows="2" maxlength="${MAX_TEXT}" required dir="auto" placeholder="${T("hint", "Paste a passage from the PDF; it is kept with the page number above.")}" aria-label="${T("text", "Highlighted text")}"></textarea><button type="submit" class="btn sm primary">${T("add", "Add highlight")}</button></form>`}</div>`;
  });
  const typed = el => { const i = el.closest(".fom") && el.closest(".fom").querySelector("[data-fom-n]"); return pageNo(i ? i.value : 0); };
  Object.assign(ACT, {
    "fom-go": el => { const n = typed(el); if (n) FilesUI.showPage(el.dataset.v, n); else toast(T("bad", "Type a page number first.")); },
    "fom-jump": el => FilesUI.showPage(el.dataset.v, pageNo(el.dataset.page)),
    "fom-copy": el => {
      const e = FilesUI.entry(el.dataset.v), n = pageNo(el.dataset.page) || typed(el); if (!e || !n) { toast(T("bad", "Type a page number first.")); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(linkTo(e, n)) : Promise.reject(new Error("no clipboard"))).then(() => toast(T("copied", "Link copied. Paste it into a page or a note.")), () => toast(T("noCopy", "The link could not be copied.")));
    },
    "fom-del": el => { if (remove(el.dataset.v, el.dataset.id)) renderBody(); },
    "form:fom-add": f => { const n = typed(f); if (!n) { toast(T("bad", "Type a page number first.")); return; } if (add(f.dataset.id, n, f.t.value)) { FilesUI.showPage(f.dataset.id, n); renderBody(); } else toast(T("full", "The highlight could not be added.")); },
  });
  FilesUI.marks = { MAX, pageNo, linkTo, list, add, remove };
  addStyle(`.fom-go{gap:8px;align-items:center;flex-wrap:wrap}.fom-go input{width:6em}.fom-list{list-style:none;margin:8px 0;padding:0;display:flex;flex-direction:column;gap:6px}.fom-list li{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
  .fom-list q{flex:1;min-width:200px;quotes:none;border-inline-start:3px solid var(--accent);padding-inline-start:8px}.fom-add{display:flex;flex-direction:column;gap:6px;align-items:flex-start}.fom-add textarea{width:100%}`);
})();
