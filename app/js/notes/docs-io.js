/* Import and export for pages (prefix dxi; FULL-AFFINE 133, 138, 140, 142, 143, 144; FULL-ANYTYPE 117). Clean-room.
 * Plugs into the page importer (pages.js AFP.importers; Pages → Import, or Import here in a page's More menu):
 *  - Markdown ZIP (and Notion export) with media: images next to the Markdown files (relative paths, URL-encoded or not)
 *    become data: images in the pages (shrunk to at most 1600 px when large) instead of broken links.
 *  - HTML files (.html / .htm): sanitised (DOMPurify, else the app's allow-list sanitiser), then turned into blocks by the
 *    editor's own HTML → Markdown converter; title from <title> or the first heading; inline data: images kept.
 *  - Word documents (.docx): a small pure-JS reader of the OOXML package (word/document.xml, numbering, relationships, media):
 *    headings (Heading 1–6, Title), paragraphs with bold / italic / underline / strike / links / line breaks, bulleted and
 *    numbered lists with levels, tables, and pictures (data: images).
 *  - OpenDocument text (.odt): content.xml's headings, paragraphs, lists, tables, inline styles, links and pictures
 *    (the reader is in docs-io-readers.js).
 *  - Obsidian vaults (.zip with a .obsidian/ folder, or wiki-linked Markdown without Notion ids) into ordinary pages: folders
 *    become parent pages, notes pages; [[Note]], [[Note|alias]], [[Note#Heading]] become page links; ![[image.png]] and
 *    ![](image.png) become images; front matter's title and tags are kept (tags as a "Tags:" line). The slip-box importer
 *    (zettel.js) still imports a vault as notes.
 * Export: "Export as standalone HTML" (docs-publish.js) and "Copy as Markdown" (page More menu). ODF / DOCX / XLSX writers
 * belong to app/lib/odf.js (another wave) and are not touched here.
 * API: DXI = {docxToMd(bytes) → Promise<{title, md}>, htmlToPage(text, name, parentId), importDocx(file, parentId),
 *   obsidian(entries, parentId), inlineZipImages(entries), test}. Tests: test/docs-io.smoke.js (DXI-xx). */
"use strict";
const DocsIO = (() => {
  if (!globalThis.document) return {};
  const { IT, esc } = DX;
  const W = { test: {} };
  const utf8 = b => new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
  const IMG_EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
  const extOf = n => (/\.([a-z0-9]+)$/i.exec(n) || [])[1] ? (/\.([a-z0-9]+)$/i.exec(n))[1].toLowerCase() : "";
  const norm = Zip.normPath, dec = Zip.decodePath; // js/io/zip.js
  const dirOf = p => p.split("/").slice(0, -1).join("/");
  /** An imported image as a data URL; one over 400 KB is shrunk to a JPEG of at most 1600 px first. @param {Uint8Array} bytes @param {string} mime @returns {Promise<string>} */
  async function dataUrlOf(bytes, mime) {
    const blob = new Blob([bytes], { type: mime });
    if (bytes.length > 400 * 1024) { try { return await DX.shrinkImage(blob, 1600, "image/jpeg", 0.82); } catch (e) { /* keep the original */ } }
    return "data:" + mime + ";base64," + DX.b64(bytes);
  }

  /* ---------- Markdown ZIP: images next to the Markdown ---------- */
  async function inlineZipImages(entries) {
    const byPath = new Map(entries.map(e => [norm(e.name).toLowerCase(), e]));
    const cache = new Map();
    const out = [];
    for (const e of entries) {
      if (!/\.md$/i.test(e.name)) { out.push(e); continue; }
      let text = e.text != null ? e.text : utf8(e.data); const here = dirOf(norm(e.name));
      const refs = [...text.matchAll(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)];
      for (const m of refs) {
        const u = m[2]; if (/^[a-z]+:/i.test(u)) continue;
        const p = norm((here ? here + "/" : "") + dec(u)).toLowerCase(); const img = byPath.get(p); const mime = IMG_EXT[extOf(p)];
        if (!img || !mime) continue;
        if (!cache.has(p)) cache.set(p, await dataUrlOf(img.data, mime));
        text = text.split(m[0]).join(`![${m[1]}](${cache.get(p)})`);
      }
      out.push({ name: e.name, text, data: e.data });
    }
    return out;
  }
  AFP.importers.push({ prepZip: inlineZipImages });

  /* ---------- HTML files ---------- */
  function cleanHTML(html) {
    if (window.DOMPurify) return DOMPurify.sanitize(html, { WHOLE_DOCUMENT: false, FORBID_TAGS: ["style", "form", "input", "button", "select", "textarea", "iframe", "object", "embed", "svg", "math"], FORBID_ATTR: ["style", "class", "id"] });
    try { return TrellisSanitize.html(html); } catch (e) { return String(html).replace(/<(?<!<[^>]*?<)[^>]*>/g, " "); }
  }
  /** Import an HTML file as a page: its title (or first heading, else the file name) and its body, cleaned (cleanHTML), as Markdown. @param {string} text @param {string} name @param {string|null} parentId */
  function htmlToPage(text, name, parentId) {
    const doc = new DOMParser().parseFromString(String(text), "text/html");
    const t = (doc.querySelector("title") || {}).textContent || ""; const h1 = doc.querySelector("h1");
    const title = (t || (h1 && h1.textContent) || String(name || "").replace(/\.html?$/i, "")).trim().slice(0, 300) || IT("untitled", "Untitled");
    if (h1 && h1.textContent.trim() === title) h1.remove();
    const holder = document.implementation.createHTMLDocument("").createElement("div"); holder.innerHTML = cleanHTML((doc.body || doc.documentElement).innerHTML);
    holder.querySelectorAll("img").forEach(img => { const s = img.getAttribute("src") || ""; if (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(s) && !/^https:\/\//.test(s)) img.remove(); else { img.dataset.src = s; img.dataset.alt = img.getAttribute("alt") || ""; img.removeAttribute("src"); } }); // data-src: no fetch in the converter
    const md = AFE.htmlToMd(holder);
    return AFP.create({ title, body: md, parentId: parentId || null });
  }
  W.htmlToPage = htmlToPage;
  AFP.importers.push({ match: f => /\.html?$/i.test(f.name), run: async (f, parentId) => ({ pages: [htmlToPage(await f.text(), f.name, parentId)] }) });

  /* ---------- .docx ---------- */
  /* The .docx reader (a small pure-JS reader of the OOXML package) and the Obsidian vault import are js/notes/docs-io-readers.js,
     loaded on first use (start-up weight): these load it, then run it. */
  const readers = () => lzJS("notes/docs-io-readers").then(() => W._r);
  async function docxToMd(bytes) { return (await readers()).docxToMd(bytes); }
  async function importDocx(f, parentId) { return (await readers()).importDocx(f, parentId); }
  AFP.importers.push({ match: f => /\.docx$/i.test(f.name), run: async (f, parentId) => ({ pages: [await importDocx(f, parentId)] }) });
  AFP.importers.push({ match: f => /\.odt$/i.test(f.name), run: async (f, parentId) => ({ pages: [await (await readers()).importOdt(f, parentId)] }) }); // OpenDocument text (docs-io-readers.js)

  /* ---------- Obsidian vault → ordinary pages ---------- */
  const isVault = ents => ents.some(e => /(^|\/)\.obsidian\//.test(e.name)) || (!ents.some(e => /\.csv$/i.test(e.name)) && !ents.some(e => /\s[0-9a-f]{32}\.md$/i.test(e.name)) && ents.some(e => /\.md$/i.test(e.name) && /\[\[(?<!\[\[[^\]]*?\[\[)[^\]]+\]\]/.test(utf8(e.data).slice(0, 200000))));
  async function obsidian(ents, parentId) { return (await readers()).obsidian(ents, parentId); }
  W.obsidian = obsidian;
  AFP.importers.push({ match: async f => { if (!/\.zip$/i.test(f.name)) return false; const ents = await Zip.read(f); W.zipCache = { f, ents }; return isVault(ents); }, run: async (f, parentId) => obsidian(W.zipCache && W.zipCache.f === f ? W.zipCache.ents : await Zip.read(f), parentId) });

  /* ---------- export: Copy as Markdown ---------- */
  AFP.moreItems.push((p, b) => b("dxi-copymd", "copy", IT("io.copyMd", "Copy as Markdown")));
  /* Check web links (js/notes/link-check.js, loaded on first use; test/wiki-tools.smoke.js WKT-12) */
  Lazy.group("linkcheck", { files: ["js/notes/link-check.js"], area: "notes", kb: 5 }); Lazy.act("linkcheck", "dxl-open", "dxl-run");
  AFP.moreItems.push((p, b) => b("dxl-open", "link", IT("lk.menu", "Check web links…")));
  ACT["dxi-copymd"] = (el, e, c) => { closeModal(); const p = DX.page(c.v); if (p) DX.copy(AFP.pageMd(p), IT("io.copiedMd", "Copied the page as Markdown")); };

  W._h = { utf8, IMG_EXT, extOf, norm, dirOf, dec, dataUrlOf }; // for js/notes/docs-io-readers.js
  return Object.assign(W, { docxToMd, importDocx, inlineZipImages, isVault, esc });
})();
const DXI = DocsIO;
/* Office exports (js/notes/office-export.js on lib/docmodel.js, lib/odf.js and lib/ooxml.js; CONTRACT.md "Office exports" and
   section 5 "Lazy groups"): a Lazy group, loaded when the browser is idle while Settings → Choose how Trellis works → Features
   has it on (featOffice, on by default), and by its first xo-* action either way. Other users of the writers (database
   .xlsx, citation and slip-box .docx, the desktop app's LibreOffice bridge) load it with Lazy.use("office", …). */
if (globalThis.document) {
  Lazy.group("office", { files: ["lib/docmodel.js", "lib/odf.js", "lib/ooxml.js", "js/notes/office-export.js"], needs: ["cite"], key: "featOffice", eager: "idle", kb: 128, area: "notes",
    label: () => LX("lzf.office", "Office documents"), help: () => LX("lzf.officeH", "Save pages, tasks and tables as Word, Excel and OpenDocument files.") });
  Lazy.act("office", "xo-export", "xo-open-page", "xo-open-task", "xo-open-project", "xo-open-view", "xo-open-tasks", "xo-cited-odt");
}
