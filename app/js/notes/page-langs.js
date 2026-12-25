"use strict";
/* Trellis: language versions of a page (docs/benchmarks/GAPS-XWIKI.md row 5).
 *
 * A page can have versions in other languages. Each version is a page of its own (a sub-page of the original when it
 * is made), linked by two new page fields: `lang` (a language code of the interface's list, on any page) and `langOf`
 * (on a version: the id of the page it is a version of). A page and its versions show a row of language buttons under
 * the title; the one in the reader's interface language is marked. The title and the text of a page with a language
 * carry it as their `lang` attribute, so a screen reader reads them in the right voice.
 * More → "Language versions…" opens the dialog: the language of the original, the versions (each can be unlinked;
 * the page stays), and a form that adds a version: a copy of the original's title and text to translate.
 * A version whose original is gone or in the Trash is an ordinary page again (the fields stay).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Actions: lgv-open-dlg, lgv-add, lgv-unlink, lgv-set (change). API: AFP.langs = {originOf(page), family(page), add(pid, code), unlink(pid), setLang(pid, code)}.
 * Strings: lgv.* (lazy). Tests: test/wiki-tools.smoke.js (WKT-18).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("lgv.");
  const CODES = () => I18n.languages();
  const known = c => CODES().some(l => l.code === c);
  const nameOf = c => { const l = CODES().find(x => x.code === c); return l ? l.name : c; };
  /** The page a page is a version of (itself when it is no version, or its original is gone). */
  function originOf(p) { const o = p && p.langOf && p.langOf !== p.id ? AFP.get(p.langOf) : null; return o && !o.deletedAt && !o.langOf ? o : p; }
  /** A page's original and its versions, the original first, then by language name; [] for a page without versions. */
  function family(p) {
    if (!p || p.deletedAt) return [];
    const o = originOf(p), vs = AFP.pages().filter(x => x.id !== o.id && x.langOf === o.id && known(x.lang));
    return vs.length ? [o].concat(vs.sort((a, b) => nameOf(a.lang).localeCompare(nameOf(b.lang)))) : [];
  }
  /** Set (or with "" clear) the language of a page. */
  function setLang(pid, code) { const p = AFP.get(pid); if (!p || p.locked || (code && !known(code))) return false; AFP.update(pid, { lang: code || null }); return true; }
  /** Add a version of page pid in language code: a sub-page of the original with its title and text. Returns it, or null (unknown or taken language, a page in the Trash). */
  function add(pid, code) {
    const o = originOf(AFP.get(pid)); if (!o || o.deletedAt || o.noSubs || !known(code) || o.lang === code || family(o).some(x => x.lang === code)) return null;
    const v = AFP.create({ title: o.title, body: o.body, parentId: o.id }); AFP.update(v.id, { lang: code, langOf: o.id });
    return AFP.get(v.id);
  }
  /** Make a version an ordinary page again (it keeps its language). */
  function unlink(pid) { const p = AFP.get(pid); if (!p || !p.langOf) return false; AFP.update(pid, { langOf: null }); return true; }

  /** The options of a language list: sel chosen, the codes in skip left out, with "Not set" first when blank. */
  const opts = (sel, skip, blank) => [blank ? html`<option value="">${T("notSet", "Not set")}</option>` : "", CODES().filter(l => !skip.includes(l.code)).map(l => html`<option value="${l.code}" ${l.code === sel ? "selected" : ""}>${l.name}</option>`)];
  /** Open (or draw again) the dialog of a page's language versions. */
  function dialog(pid) {
    const o = originOf(AFP.get(pid)); if (!o || o.deletedAt) return;
    const vs = family(o).slice(1), taken = vs.map(v => v.lang).concat(o.lang ? [o.lang] : []), ro = !!o.locked;
    openModal(String(html`<h2>${T("title", "Language versions")}</h2><p class="muted">${T("hint", "Each version is a page of its own, linked to this one. Readers switch between them under the title.")}</p>
      <label class="lgv-row"><span>${T("thisIn", "This page is in")}</span><select class="ctl" data-act-change="lgv-set" data-v="${o.id}" ${ro ? "disabled" : ""}>${opts(o.lang || "", vs.map(v => v.lang), true)}</select></label>
      ${vs.length ? html`<ul class="lgv-list">${vs.map(v => html`<li><button type="button" class="lgv-link" data-act="nav" data-route="page-${v.id}" lang="${v.lang}">${nameOf(v.lang)}</button><span class="muted" dir="auto">${AFP.titleOf(v)}</span><button type="button" class="btn sm" data-act="lgv-unlink" data-v="${v.id}" data-k="${o.id}" aria-label="${T("unlinkA", "Unlink {name}", { name: nameOf(v.lang) })}">${T("unlink", "Unlink")}</button></li>`)}</ul>` : html`<p class="muted">${T("none", "No other versions yet.")}</p>`}
      <div class="lgv-row"><label for="lgvNew">${T("addIn", "Add a version in")}</label><select class="ctl" id="lgvNew">${opts(taken.includes(I18n.lang) ? "" : I18n.lang, taken, false)}</select><button type="button" class="btn primary" data-act="lgv-add" data-v="${o.id}">${T("add", "Add version")}</button></div>
      <div class="hstack"><button type="button" class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div>`));
  }
  Object.assign(ACT, {
    "lgv-open-dlg": (el, e, c) => { closeModal(); dialog(c.v); },
    "lgv-set": (el, e, c) => { if (setLang(c.v, el.value)) { render(); dialog(c.v); } },
    "lgv-unlink": (el, e, c) => { if (unlink(c.v)) { render(); dialog(el.dataset.k); } },
    "lgv-add": (el, e, c) => {
      const s = /** @type {HTMLSelectElement|null} */ (document.getElementById("lgvNew")), v = s ? add(c.v, s.value) : null; if (!v) return;
      closeModal(); go("page-" + v.id); toast(T("added", "{name} version added. Translate its text.", { name: nameOf(v.lang) }));
    },
  });
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("lgv-open-dlg", "copy", T("menu", "Language versions…"))));
  AFP.headExtras.push((p, kind) => {
    const f = kind === "pages" ? family(p) : []; if (!f.length) return "";
    return html`<nav class="lgv" aria-label="${T("nav", "Languages")}">${f.map(x => html`<button type="button" class="chip lgv-chip ${x.lang === I18n.lang ? "lgv-mine" : ""}" data-act="nav" data-route="page-${x.id}" ${x.id === p.id ? html`aria-current="page"` : ""} ${x.lang ? html`lang="${x.lang}"` : ""}>${x.lang ? nameOf(x.lang) : T("original", "Original")}</button>`)}</nav>`;
  });
  /** The open page's title and text carry the page's language. */
  function mark(m) {
    const p = m && m.kind === "afp-page" ? AFP.get(m.pageId) : null, doc = p ? document.querySelector(`#viewBody .afp-doc[data-afp-page="${CSS.escape(p.id)}"]`) : null; if (!doc) return;
    doc.querySelectorAll(".afp-title, [data-afp-doc]").forEach(el => { if (known(p.lang)) el.setAttribute("lang", p.lang); else el.removeAttribute("lang"); });
  }
  AFTER.push(mark);
  AFP.langs = { originOf, family, add, unlink, setLang };
  addStyle(`.lgv{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center}.lgv-chip{cursor:pointer}.lgv-chip[aria-current]{font-weight:600;border-color:var(--accent)}.lgv-mine{text-decoration:underline}
  .lgv-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}.lgv-list{list-style:none;padding:0;margin:8px 0}.lgv-list li{display:flex;gap:8px;align-items:center;padding:4px 0}.lgv-list li .btn{margin-inline-start:auto}
  .lgv-link{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--accent);cursor:pointer}.lgv-link:hover{text-decoration:underline}`);
})();
