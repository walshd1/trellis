/* PDF export with an embedded Unicode font (W10A; prefix w10a): the writer, js/io/pdf-unicode-writer.js, loads on the first
 * PDF export (start-up weight). Here, at this slot: ACT w9p-pdf (replacing js/io/pdf-export.js's) and W10A.exportPdf, which
 * load it and then call it. W10A.parseTTF / subsetTTF / segment exist once it has loaded.
 * Loads at start-up (index.html). ACT: w9p-pdf. Tests: test/wave10-ai.smoke.js. */
"use strict";
(() => {
  if (!W10A.test) return;
  const load = () => lzJS("io/pdf-writer").then(() => lzJS("io/pdf-unicode-writer"));
  if (window.PagesStore && ACT["w9p-pdf"]) {
    ACT["w9p-pdf"] = (el, e, c) => load().then(() => W10A.pdfAct(el, e, c), x => {
      console.error(x); closeModal(); // the writer could not load (offline before first use): print instead
      if (ACT["afp-print"]) ACT["afp-print"](el, e, c);
    });
  }
  W10A.exportPdf = (...a) => load().then(() => W10A.exportPdf(...a));
})();
