/* Export a page as PDF with the built-in writer, from the page's More dialog (W9P; prefix w9p). */
"use strict";
(() => {
  if (!window.W9P) return;
  const W = W9P;
  const IT = LXP("w9p.");
  const { PDF } = Wave9Pages;
  const { $1 } = W._h;

  /* ======================================================================
     6. EXPORT AS PDF
     ====================================================================== */
  const safeName = s => String(s || "page").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "page";
  function deliver(filename, bytes, type) {
    W.lastFile = { filename, size: bytes.length, type, bytes };
    if (W.test.noDownload) return;
    const blob = new Blob([bytes], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) { Promise.resolve(CAP.downloads.save(new File([blob], filename, { type }))).then(() => toast(IT("saved", "Saved {name}", { name: filename })), () => toast(IT("notSaved", "The file wasn't saved."))); return; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(IT("saved", "Saved {name}", { name: filename })); } catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  function pagePdf(id) {
    const A = window.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return null;
    const d = new Date(); const pad = n => String(n).padStart(2, "0");
    return PDF.build(String(p.title || "").trim() || IT("untitled", "Untitled"), p.body || "", { titleOf: pid => { const x = A.get(pid); return x ? A.titleOf(x) : ""; }, date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` });
  }
  W.pagePdf = pagePdf;
  ACT["w9p-pdf"] = (el, e, c) => {
    const id = (c && c.v) || (el && el.dataset.v); if (typeof closeModal === "function") closeModal();
    const r = pagePdf(id); if (!r) return;
    if (r.bad.length) { W.pdfFallback = (W.pdfFallback || 0) + 1; toast(IT("pdfFallback", "This page has characters the built-in PDF writer can't draw ({chars}), so the print dialog opens instead: choose “Save as PDF” there.", { chars: r.bad.slice(0, 6).join(" ") })); if (ACT["afp-print"]) ACT["afp-print"](el, e, c); return; }
    const A = window.AFP; deliver(safeName(A.titleOf(A.get(id))) + ".pdf", r.bytes, "application/pdf");
  };
  // "Export as PDF" goes into the page's More dialog, before "Print or save as PDF"
  if (ACT["afp-more"]) {
    const o = ACT["afp-more"];
    ACT["afp-more"] = function (el, e, c) {
      const r = o.apply(this, arguments);
      try { const pr = $1('#modalWrap [data-act="afp-print"]'); if (pr && !$1('#modalWrap [data-act="w9p-pdf"]')) { const b = document.createElement("button"); b.type = "button"; b.className = "choice afp-mi"; b.dataset.act = "w9p-pdf"; b.dataset.v = pr.dataset.v; b.innerHTML = `${ic("copy")}<b>${esc(IT("pdf", "Export as PDF"))}</b>`; pr.before(b); } } catch (x) {}
      return r;
    };
  }
})();
