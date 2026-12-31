/* Fixture for app/test/html-tag.smoke.js (HT-71): js/notes/citation-styles.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Citation styles and export with citations (W12N, shared with js/notes/zettel-tools.js; prefix w12n): CSL style files imported
 * in Settings → Citation styles (settings.w12nCsl, this device only; formatted by js/notes/csl.js W12Csl), IEEE and Harvard
 * built in, the picker writing settings.w11sStyle; and a page exported with its citations rendered as PDF (js/io/pdf-export.js)
 * or .docx (lib/ooxml.js through the Lazy group "office", Lazy.use).
 * CSL locale files (terms, month names) load with the same button. Registers: ACT w12n-csl-file, w12n-csl-del, w12n-csl-loc-del,
 * w12n-exp-pdf, w12n-exp-docx; W12N.cslSettingsHTML (Settings → Citation styles, a Lazy.settings entry of js/notes/zettel-tools.js).
 * Lazy: the Lazy group "cite" of js/notes/search.js, after js/notes/csl.js (the office and zettelkasten groups need it).
 * Tests: test/wave12-notes.smoke.js, test/ooxml.test.js (the citation .docx), test/d-notes.smoke.js. */
"use strict";
(() => {
  if (!W12N) return;
  const W = W12N;
  const IT = LXP("w12n.");
  const zkOn = () => !!(ZK.on && ZK.on());
  const titleOf = p => AFP.titleOf(p);

  /* ======================================================================
     CITATION STYLES (CSL) AND EXPORT WITH CITATIONS AS PDF / DOCX
     ====================================================================== */
  const B = () => (window.W11S && W11S.B) || null;
  const userStyles = () => (S.settings.w12nCsl && typeof S.settings.w12nCsl === "object" && !Array.isArray(S.settings.w12nCsl) ? S.settings.w12nCsl : {});
  const compiled = new Map();
  /* CSL locale files (FULL-ZETTELKASTEN 86): a locales-xx-XX.xml loaded with the same button replaces the English terms and
     month names of every CSL style (settings.w12nCslLocale {lang, xml}, this device only). */
  const localeXml = () => { const l = S.settings.w12nCslLocale; return l && typeof l.xml === "string" ? l.xml : null; };
  /** Take a CSL locale file: store it and compile the styles with it. @returns {boolean} whether the text was a locale file */
  function loadLocale(xml) {
    const l = W12Csl.readLocale(xml); if (!l) return false;
    setSetting("w12nCslLocale", { lang: String(l.lang).slice(0, 20), xml: String(xml).slice(0, 400000) }); registerAll();
    toast(IT("cslLocLoaded", "Citation terms now in {lang}.", { lang: l.lang || "?" })); renderBody(); return true;
  }
  W.loadLocale = loadLocale;
  /** The Settings line for the CSL locale file: the loaded language with Remove, or a hint. */
  const localeRow = () => { const l = S.settings.w12nCslLocale; return l && l.xml ? `<p class="w12n-small">${esc(IT("cslLoc", "Citation terms and months: {lang} (CSL locale file)", { lang: l.lang || "?" }))} <button type="button" class="btn sm" data-act="w12n-csl-loc-del">${esc(IT("remove", "Remove"))}</button></p>` : `<p class="muted w12n-small">${esc(IT("cslLocHint", "A CSL locale file (locales-de-DE.xml, …) loaded with the same button puts the terms and month names in that language."))}</p>`; };
  ACT["w12n-csl-loc-del"] = () => { delete S.settings.w12nCslLocale; saveSettings(); registerAll(); renderBody(); };
  /** Compile a CSL style and add it to the citation styles (built-in and user styles keep their keys). @returns {object|null} the style */
  function register(id, xml, label) {
    const b = B(); if (!b || !b.ext) return null; const st = W12Csl.compile(xml, id, { locale: localeXml() }); const key = id.startsWith("csl:") || BUILT[id] ? id : st.id;
    b.ext[key] = { label: label || st.title, numeric: st.numeric, cluster: st.cluster, entry: st.entry, bibliography: st.bibliography }; compiled.set(key, st); return key;
  }
  const BUILT = { ieee: "IEEE", harvard: "Harvard" };
  /** Register the built-in and user CSL styles again (dropping ones that are gone). */
  function registerAll() {
    const b = B(); if (!b || !b.ext) return; Object.keys(b.ext).forEach(k => { if (!BUILT[k] && !userStyles()[k]) delete b.ext[k]; });
    Object.keys(BUILT).forEach(k => { try { register(k, W12Csl.BUILTIN[k], BUILT[k]); } catch (e) { console.error(e); } });
    Object.entries(userStyles()).forEach(([k, v]) => { try { register(k, v.xml, v.title); } catch (e) { console.error(e); } });
  }
  registerAll(); whenReady(registerAll);
  /** Load a CSL style file (text). Returns the style id (and makes it the citation style) or throws. */
  function loadStyle(xml, name) {
    const st = W12Csl.compile(xml, name, { locale: localeXml() }); const all = Object.assign({}, userStyles()); const keep = Object.keys(all).length >= 20 ? null : st.id;
    if (!keep && !all[st.id]) throw new Error("too many");
    all[st.id] = { title: st.title, xml: String(xml).slice(0, 400000), updatedAt: Date.now() }; S.settings.w12nCsl = all; register(st.id, xml, st.title);
    setSetting("w11sStyle", st.id); return st.id;
  }
  W.loadStyle = loadStyle;
  ACT["w12n-csl-file"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    try { if (f.size > 400000) throw new Error("big"); const txt = await f.text(); if (loadLocale(txt)) return; const id = loadStyle(txt, f.name.replace(/\.(csl|xml)$/i, "")); toast(IT("cslLoaded", "Loaded the citation style “{name}”.", { name: (B().ext[id] || {}).label || id })); renderBody(); }
    catch (e) { toast(IT("cslBad", "That file isn't a CSL citation style Trellis can read.")); }
  };
  ACT["w12n-csl-del"] = (el, e, c) => { const all = Object.assign({}, userStyles()); delete all[c.v]; S.settings.w12nCsl = all; if (S.settings.w11sStyle === c.v) S.settings.w11sStyle = "chicago"; saveSettings(); registerAll(); renderBody(); };
  /** Settings → Citation styles: the style picker, the CSL locale line, the file button and the loaded styles. */
  W.cslSettingsHTML = () => {
      const b = B(); const cur = S.settings.w11sStyle || "chicago"; const us = userStyles();
      const opts = [["chicago", IT("chicago", "Chicago author-date")], ["apa", IT("apa", "APA")]].concat(b && b.ext ? Object.keys(b.ext).map(k => [k, b.ext[k].label]) : []);
      return `<p class="muted w12n-small">${esc(IT("cslSub", "How citations like [@ahrens2017] look in notes and in exports (Markdown, PDF, Word). APA, Chicago, IEEE and Harvard are built in; load any CSL style file (.csl) for others."))}</p>
        <label class="lbl">${esc(IT("cslStyle", "Citation style"))}<select class="ctl" data-act-change="w11s-style" style="max-width:320px">${opts.map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? "selected" : ""}${k === "chicago" || k === "apa" ? "" : " data-ix-skip"}>${esc(l)}</option>`).join("")}</select></label>
        ${localeRow()}<label class="btn sm">${esc(IT("cslLoad", "Load a CSL style file"))}<input type="file" accept=".csl,.xml,application/xml,text/xml" hidden data-act-change="w12n-csl-file"></label>
        ${Object.keys(us).length ? `<ul class="w12n-csl-list">${Object.entries(us).map(([k, v]) => `<li><span>${esc(v.title || k)}</span><button type="button" class="btn sm" data-act="w12n-csl-del" data-v="${esc(k)}">${esc(IT("remove", "Remove"))}</button></li>`).join("")}</ul>` : ""}`;
  };

  /* ---------- export with citations ---------- */
  const REFS_RE = /(^|\n)#{2,3} (References|Bibliography)\n[\s\S]*?(?=\n#{1,3} |$)/;
  /** Light HTML → Markdown for formatted references (bold, italic, entities). */
  const htmlToMdLite = h => String(h || "").replace(/<b>([\s\S]*?)<\/b>/g, "**$1**").replace(/<i>([\s\S]*?)<\/i>/g, "*$1*").split(/<[^>]+>/).join("").replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[e]));
  /** {title, body (citations as text), refs: [{md, text}], heading} for page pid in the current citation style. */
  function citedDoc(pid) {
    const p = AFP.get(pid); const b = B(); if (!p || !b) return null; const lib = S.settings.w11sBib && typeof S.settings.w11sBib === "object" ? S.settings.w11sBib : {};
    const style = S.settings.w11sStyle === "apa" || (b.ext && b.ext[S.settings.w11sStyle]) ? S.settings.w11sStyle : "chicago";
    const md = String(p.body || "").replace(REFS_RE, "$1").replace(/\s+$/, ""); const keys = b.keysIn(md, k => !!lib[k]);
    const body = b.renderText(md, lib, style).replace(/\[\[page:[^|\]]*(?:\|([^\]]*))?\]\]/g, "$1").replace(/\[\[([^\]\n]+)\]\]/g, (m, inner) => { const bar = inner.indexOf("|"); if (bar >= 0) return inner.slice(bar + 1); const ix = zkOn() ? ZK.index() : null; const l = ZK.core.parseLinks(m)[0]; const q = ix && l ? ix.resolve(l) : null; return q ? (l.rest || titleOf(q)) : inner; });
    const refs = b.bibliography(keys, lib, style).map(e => ({ md: htmlToMdLite(e.html), text: e.text }));
    return { title: titleOf(p), body, refs, heading: IT("refs", "References") };
  }
  W.citedDoc = citedDoc;
  const safeName = s => String(s || "note").replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "note";
  /** Save an export with citations (W.files keeps it for the tests; W.test.noDownload skips the download) through core.js saveDownload, toasting saved or not saved. @param {string} filename @param {Uint8Array} bytes @param {string} type */
  function deliver(filename, bytes, type) {
    W.files.push({ filename, type, bytes }); if (W.test.noDownload) return;
    saveDownload(filename, bytes, type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  /** Export a page with its citations as PDF (the pages PDF writer), references in the chosen style. */
  function exportPdf(pid) {
    const d = citedDoc(pid); if (!d) return null; const P = window.W9P && W9P.PDF; if (!P) { toast(IT("pdfOff", "PDF export isn't available here.")); return null; }
    const md = d.body + (d.refs.length ? `\n\n## ${d.heading}\n\n` + d.refs.map(r => r.md).join("\n\n") : "") + "\n";
    const now = new Date(); const pad = n => String(n).padStart(2, "0");
    const r = P.build(d.title, md, { titleOf: id => { const x = AFP.get(id); return x ? titleOf(x) : ""; }, date: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}` });
    if (r.bad && r.bad.length) toast(IT("pdfChars", "Some characters can't be drawn by the built-in PDF fonts and show as “?”: {chars}", { chars: r.bad.slice(0, 6).join(" ") }));
    deliver(safeName(d.title) + ".pdf", r.bytes, "application/pdf"); return { md, bytes: r.bytes };
  }
  /* Word document: lib/ooxml.js from the shared document model (lib/docmodel.js; CONTRACT.md "Office exports"), the same one the
     OpenDocument writers read. refs become hanging-indent Bibliography paragraphs under a References heading. */
  function docxBytes(title, md, refs, heading) {
    return TrellisOoxml.docx(TrellisDocModel.fromMarkdown(md, { title, refs: refs || [], refsHeading: heading || "References" }));
  }
  W.docxBytes = docxBytes;
  /** Export a page with its citations as Word (.docx). */
  function exportDocx(pid) {
    const d = citedDoc(pid); if (!d) return null; const bytes = docxBytes(d.title, d.body, d.refs.map(r => r.md), d.heading);
    deliver(safeName(d.title) + ".docx", bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); return { bytes };
  }
  W.exportPdf = exportPdf; W.exportDocx = exportDocx;
  ACT["w12n-exp-pdf"] = (el, e, c) => exportPdf(c.v);
  ACT["w12n-exp-docx"] = (el, e, c) => Lazy.use("office", () => exportDocx(c.v)); // docxBytes needs the office writers (js/notes/docs-io.js)

  addStyle(`
  .w12n-qi:hover{background:var(--surface-2)}
  .w12n-csl-list{list-style:none;padding:0;margin:6px 0;display:flex;flex-direction:column;gap:4px}
  `);
})();
