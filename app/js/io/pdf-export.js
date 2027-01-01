/* Export a page as PDF with the built-in writer (js/io/pdf-writer.js, which js/io/pdf-unicode.js loads first), from the page's More dialog (PagesStore; prefix w9p). Loads at start-up (index.html).
 * ACT: w9p-pdf. Registers: Layers: act:afp-more. Tests: test/wave9-pages.smoke.js. */
"use strict";
(() => {
  if (!window.PagesStore) return;
  const W = PagesStore;
  const IT = LXP("w9p.");
  const { $1 } = W._h;

  /* ======================================================================
     EXPORT AS PDF
     ====================================================================== */
  /** Save the PDF (saveDownload) and toast the result; W.lastFile keeps it for tests, W.test.noDownload skips the save. */
  function deliver(filename, bytes, type) {
    W.lastFile = { filename, size: bytes.length, type, bytes };
    if (W.test.noDownload) return;
    saveDownload(filename, bytes, type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  /** A page as PDF bytes from the built-in writer (title, body, page links by title, a timestamp). → result or null */
  function pagePdf(id) {
    const A = window.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return null;
    const d = new Date();
    return Wave9Pages.PDF.build(String(p.title || "").trim() || IT("untitled", "Untitled"), p.body || "", { titleOf: pid => { const x = A.get(pid); return x ? A.titleOf(x) : ""; }, date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` });
  }
  W.pagePdf = pagePdf;
  ACT["w9p-pdf"] = (el, e, c) => {
    const id = (c && c.v) || (el && el.dataset.v); closeModal();
    const r = pagePdf(id); if (!r) return;
    if (r.bad.length) { W.pdfFallback = (W.pdfFallback || 0) + 1; toast(IT("pdfFallback", "This page has characters the built-in PDF writer can't draw ({chars}), so the print dialog opens instead: choose “Save as PDF” there.", { chars: r.bad.slice(0, 6).join(" ") })); if (ACT["afp-print"]) ACT["afp-print"](el, e, c); return; }
    const A = window.AFP; deliver(Zip.safeName(A.titleOf(A.get(id)), "page") + ".pdf", r.bytes, "application/pdf");
  };
  // "Export as PDF" goes into the page's More dialog, before "Print or save as PDF"
  if (ACT["afp-more"]) Layers.add("act:afp-more", (args, inner) => {
      const r = inner(args);
      try { const pr = $1('#modalWrap [data-act="afp-print"]'); if (pr && !$1('#modalWrap [data-act="w9p-pdf"]')) { const b = document.createElement("button"); b.type = "button"; b.className = "choice afp-mi"; b.dataset.act = "w9p-pdf"; b.dataset.v = pr.dataset.v; b.innerHTML = `${ic("copy")}<b>${esc(IT("pdf", "Export as PDF"))}</b>`; pr.before(b); } } catch (x) { /* an extra on the page: it works without */ }
      return r;
  });
})();
