"use strict";
/* Trellis: five small page tools a wiki offers (docs/benchmarks/GAPS-XWIKI.md rows 19, 8, 4, 13 and 14).
 *
 * - Likes (row 19): the page header has a heart; a click adds or removes your name (Settings → your name; "You" without
 *   one). Stored on the page: page.likes = [name, …], at most 200. It syncs with the page; two people who like the same
 *   page at the same moment on different devices can lose one of the two likes (the field merges as a whole).
 * - A page that takes no sub-pages (row 8): Page More → "Do not allow sub-pages" sets page.noSubs = true (refused while
 *   the page has sub-pages). js/notes/pages.js then puts a page made "under" it beside it and refuses a move into it;
 *   the Sub-page button says why (js/notes/pages-view.js afp-sub).
 * - Edit one section (row 4): a heading's block menu has "Edit section as Markdown": the heading and everything up to
 *   the next heading of the same or a higher level, in a text area. Saving puts the text back in that place; when the
 *   page changed in between, nothing is saved and a toast says so.
 * - HTML of a page with its sub-pages (row 13): Page More → "Export with sub-pages as HTML (.zip)": one standalone HTML
 *   file per page (the renderer of the published copies, lib/doc-render.js: no script, pictures inline), in folders like
 *   the Markdown export, each with links to its parent and its sub-pages; links between the exported pages work.
 * - CSV to pages (row 14): importing a .csv file on its own makes a page named after the file with one sub-page per row:
 *   the title from the column "title", "name" or "page" (else the first column), the other cells as "**Column:** value"
 *   lines, a column "body", "content" or "text" as the text below them. At most 2,000 rows. (CSV files inside a Notion
 *   export still become databases; CSV for tasks is Settings → Import.)
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js), with the page view. No start-up code.
 * Places: AFP.headExtras, AFP.moreItems, AFE.registerBlockMenu, AFP.importers.
 * Actions: wkx-like, wkx-nosubs, wkx-sec (opened from the block menu), form:wkx-sec, wkx-html.
 * API: AFP.wikiX = {like(pid, name?), section(body, k) → {a, b, text} or null, putSection(pid, k, was, text) → boolean,
 *   htmlFiles(pid) → Promise<[{name, data}]>, csvPages(name, text, parentId) → [page]}.
 * Strings: wkx.* (lazy), afp.save, afp.subPages. Tests: test/wiki-tools.smoke.js (WKT-20 to WKT-24).
 */
(function () {
  const { html, raw } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("wkx."), MAX_LIKES = 200, MAX_ROWS = 2000;

  /* ---------- likes ---------- */
  const likesOf = p => (Array.isArray(p && p.likes) ? p.likes.filter(n => typeof n === "string" && n).slice(0, MAX_LIKES) : []);
  const myName = () => String(S.settings.myName || "").trim().slice(0, 100) || T("you", "You");
  /** Add or remove a name (your own by default) on a page's likes. @returns {string[]|null} the names after the change */
  function like(pid, name = myName()) {
    const p = AFP.get(pid); if (!p || p.deletedAt) return null;
    const l = likesOf(p), i = l.indexOf(name); if (i >= 0) l.splice(i, 1); else if (l.length < MAX_LIKES) l.push(name);
    AFP.update(pid, { likes: l }); return l;
  }
  AFP.headExtras.push((p, kind) => { if (kind !== "pages" || p.deletedAt) return "";
    const l = likesOf(p), on = l.includes(myName());
    return html`<button type="button" class="chip btnchip wkx-like ${on ? "on" : ""}" data-act="wkx-like" data-v="${p.id}" aria-pressed="${on}" aria-label="${T("like", "Like this page")}" title="${l.length ? T("liked", "Liked by {names}", { names: l.join(", ") }) : T("like", "Like this page")}">♥${l.length ? html` <span>${l.length}</span>` : ""}</button>`; });
  ACT["wkx-like"] = (el, e, c) => { if (like(c.v)) renderBody(); };

  /* ---------- a page that takes no sub-pages ---------- */
  AFP.moreItems.push((p, b) => (p.deletedAt || p.locked ? "" : b("wkx-nosubs", "afpage", p.noSubs ? T("subsOk", "Allow sub-pages") : T("noSubs", "Do not allow sub-pages"))));
  ACT["wkx-nosubs"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!p) return; closeModal();
    if (!p.noSubs && AFP.children(p.id).length) { toast(T("hasSubs", "Move this page's sub-pages away first.")); return; }
    AFP.update(p.id, { noSubs: !p.noSubs }); renderBody();
  };

  /* ---------- edit one section ---------- */
  /** Heading k (0-based, in reading order, code left out) of a body: its first line, the line after its section, the text. */
  function section(body, k) {
    const L = String(body || "").split("\n"), hs = WikiLinks.headingsOf(body), h = hs[k]; if (!h) return null;
    const nx = hs.slice(k + 1).find(x => x.level <= h.level), b = nx ? nx.line : L.length;
    return { a: h.line, b, text: L.slice(h.line, b).join("\n").replace(/\n+$/, "") };
  }
  /** Put text in place of section k, only while that section still reads `was`. @returns {boolean} whether it was saved */
  function putSection(pid, k, was, text) {
    PagesStore.flush(); const p = AFP.get(pid), s = p && !p.locked && !p.deletedAt ? section(p.body, k) : null; if (!s || s.text !== was) return false;
    const L = String(p.body || "").split("\n"), tail = L.slice(s.b), mid = String(text).replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    AFP.update(pid, { body: L.slice(0, s.a).concat(mid ? [mid] : [], tail.length ? [""] : [], tail).join("\n").replace(/\n{3,}/g, "\n\n") }); PagesStore.flush();
    return true;
  }
  AFE.registerBlockMenu((st, blk) => {
    const body = /^H[1-6]$/.test(blk.tagName) && !st.opts.readOnly ? blk.closest(".afp-body[data-afp-doc]") : null; if (!body) return [];
    const pid = body.getAttribute("data-afp-doc"), k = [...body.querySelectorAll(":scope > .afp-seg .afe-ed > :is(h1,h2,h3,h4,h5,h6)")].indexOf(blk);
    return k < 0 || !AFP.get(pid) ? [] : [{ icon: "✎", label: T("secEdit", "Edit section as Markdown"), run: () => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); PagesStore.flush();
      const s = section(AFP.get(pid).body, k); if (!s) return;
      openModal(String(html`<h2>${T("secEdit", "Edit section as Markdown")}</h2><form data-form="wkx-sec" data-v="${pid}" data-k="${k}" class="stack">
        <textarea class="ctl mono wkx-ta" name="text" rows="14" spellcheck="true" dir="auto" aria-label="${T("secEdit", "Edit section as Markdown")}">${s.text}</textarea>
        <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("afp.save", "Save")}</button></div></form>`));
      const f = document.querySelector('#modalWrap form[data-form="wkx-sec"]'); if (f) f.dataset.was = s.text;
    } }];
  });
  ACT["form:wkx-sec"] = f => {
    const ok = putSection(f.dataset.v, +f.dataset.k, f.dataset.was || "", f.text.value);
    if (!ok) { toast(T("secChanged", "The page changed in the meantime. Nothing was saved.")); return; }
    closeModal(); renderBody();
  };

  /* ---------- HTML of a page with its sub-pages ---------- */
  const LINK = "https://trellis-export.invalid/p/"; // stands in for a link to an exported page until its file is written
  const safe = s => DX.safeName(s);
  /** The files of the export: one HTML document per page, in folders by parent. @returns {Promise<{name: string, data: string}[]>} */
  async function htmlFiles(pid) {
    const root = AFP.get(pid); if (!root) return [];
    await lzSrc("lib/doc-render.js"); const R = TrellisDocRender, paths = {}, used = new Set();
    const walk = (p, dir) => { let n = (dir ? dir + "/" : "") + safe(AFP.titleOf(p)), i = 1; while (used.has(n.toLowerCase())) n = (dir ? dir + "/" : "") + safe(AFP.titleOf(p)) + " " + (++i); used.add(n.toLowerCase()); paths[p.id] = n; AFP.children(p.id).forEach(k => walk(k, n)); };
    walk(root, "");
    const rel = (from, to) => { const a = paths[from].split("/").slice(0, -1), b = paths[to].split("/"); let i = 0; while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++; return "../".repeat(a.length - i) + b.slice(i).map(encodeURIComponent).join("/") + ".html"; };
    const a = (from, to, text) => `<a href="${R.esc(rel(from, to))}">${R.esc(text)}</a>`;
    return Object.keys(paths).map(id => {
      const p = AFP.get(id), kids = AFP.children(id).filter(k => paths[k.id]);
      const md = String(AFP.pageMd(p, q => (paths[q.id] ? LINK + q.id : ""))).replace(/^# .*\n+/, ""), d = DocsPublish.pageDoc(id, md || " ");
      const body = R.render(d.md, { images: d.images }).replace(/https:\/\/trellis-export\.invalid\/p\/([A-Za-z0-9_-]+)/g, (m, q) => (paths[q] ? R.esc(rel(id, q)) : m));
      const nav = (id !== root.id && p.parentId && paths[p.parentId] ? `<p>↑ ${a(id, p.parentId, AFP.titleOf(AFP.get(p.parentId)))}</p>` : "")
        + (kids.length ? `<h2>${R.esc(LX("afp.subPages", "Sub-pages"))}</h2><ul>${kids.map(k => `<li>${a(id, k.id, AFP.titleOf(k))}</li>`).join("")}</ul>` : "");
      return { name: paths[id] + ".html", data: R.page({ title: AFP.titleOf(p), bodyHTML: body + nav, lang: document.documentElement.lang || "en", footer: LX("dx.pub.footer", "Exported from Trellis on {date}", { date: new Date().toLocaleDateString() }) }) };
    });
  }
  AFP.moreItems.push((p, b) => (AFP.children(p.id).length ? b("wkx-html", "copy", T("expHtml", "Export with sub-pages as HTML (.zip)")) : ""));
  ACT["wkx-html"] = async (el, e, c) => { const p = AFP.get(c.v); if (!p) return; closeModal(); PagesStore.flush(); const files = await htmlFiles(p.id); if (files.length) DX.deliver(safe(AFP.titleOf(p)) + " (HTML).zip", Zip.write(files), "application/zip"); };

  /* ---------- CSV to pages ---------- */
  /** A CSV text as a page with one sub-page per row. @returns {object[]} the pages made, the parent first */
  function csvPages(name, text, parentId) {
    const rows = Importers.parseCSV(String(text)).filter(r => r.some(c => String(c).trim())), head = (rows.shift() || []).map(h => String(h).trim());
    const col = names => head.findIndex(h => names.includes(h.toLowerCase())), ti = Math.max(0, col(["title", "name", "page"])), bi = col(["body", "content", "text"]);
    const top = AFP.create({ title: String(name).replace(/\.csv$/i, ""), parentId: parentId || null, soon: true }), out = [top];
    rows.slice(0, MAX_ROWS).forEach(r => {
      const props = head.map((h, i) => (i === ti || i === bi || !h || !String(r[i] || "").trim() ? "" : `**${h.replace(/[*_\\]/g, "\\$&")}:** ${String(r[i]).replace(/\s*\n\s*/g, " ").trim()}`)).filter(Boolean);
      out.push(AFP.create({ title: String(r[ti] || "").trim().slice(0, 300), body: props.join("\n\n") + (bi >= 0 && String(r[bi] || "").trim() ? (props.length ? "\n\n" : "") + String(r[bi]).trim() : ""), parentId: top.id, soon: true }));
    });
    return out;
  }
  AFP.importers.push({ match: f => /\.csv$/i.test(f.name), run: async (f, parentId) => { await Lazy.load("importers"); return { pages: csvPages(f.name.split("/").pop(), await f.text(), parentId) }; } });

  AFP.wikiX = { like, section, putSection, htmlFiles, csvPages };
  addStyle(`.wkx-like{align-self:flex-start;cursor:pointer}.wkx-like.on{color:var(--danger);border-color:currentColor}.wkx-ta{width:100%;min-height:220px;resize:vertical}`);
})();
