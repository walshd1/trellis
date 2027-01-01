/* Check a page's web links (prefix dxl; the XWiki comparison row 24, docs/benchmarks/GAPS-XWIKI.md). Lazy: the Lazy group
 * "linkcheck" declared in js/notes/docs-io.js, loaded the first time a page's More → Check web links… is used.
 * Lists every http(s) address in the page (Markdown links and bare addresses, at most 200) and, on Check now, asks each one
 * from the browser (a HEAD request without cookies or referrer, mode no-cors, 8 s each, four at a time). The answer of a
 * no-cors request cannot be read, so a site that answers with an error page (a 404) still counts as answering; only no
 * answer at all (no such host, refused, timed out) is reported. Results last until the app is reloaded.
 * Registers: ACT dxl-open, dxl-run. Tests: test/wiki-tools.smoke.js WKT-12. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const IT = LXP("dx.lk.");
  const seen = new Map(); // url → "ok" | "bad" | "wait"
  /** The distinct web addresses in a page's text, in order. @param {string} md @returns {string[]} */
  function urlsOf(md) {
    const out = new Set();
    for (const m of String(md || "").matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) {
      let u = m[0].replace(/(?<![.,;:!?*_~\])])[.,;:!?*_~\])]+$/, ""); // punctuation and closing brackets after the address are the sentence's or the Markdown link's …
      for (let k = u.length; m[0][k] === ")" && u.split("(").length > u.split(")").length; k++) u += ")"; // … but a ")" that closes a "(" inside the address is its own
      try { new URL(u); out.add(u); } catch (e) { /* not an address */ }
      if (out.size >= 200) break;
    }
    return [...out];
  }
  /** The state chip of one address: Answered, No answer, Checking… or Not checked. */
  const chip = st => st === "ok" ? `<span class="chip dxl-ok">${esc(IT("ok", "Answered"))}</span>` : st === "bad" ? `<span class="chip dxl-bad">${esc(IT("bad", "No answer"))}</span>` : st === "wait" ? `<span class="chip">${esc(IT("wait", "Checking…"))}</span>` : `<span class="chip muted">${esc(IT("not", "Not checked"))}</span>`;
  /** The summary line under the list ("" before anything was checked). */
  const sum = urls => { const bad = urls.filter(u => seen.get(u) === "bad").length, done = urls.filter(u => seen.get(u) === "ok" || seen.get(u) === "bad").length; return done ? IT("sum", "Checked {done} of {n}; {bad} did not answer.", { done, n: urls.length, bad }) : ""; };
  /** Draw one page's list into the open dialog (rows keyed by their index). */
  function paint(urls) {
    const box = $("#modalWrap .dxl-list"); if (!box) return;
    urls.forEach((u, i) => { const r = box.querySelector(`[data-dxl="${i}"] .dxl-st`); if (r) r.innerHTML = chip(seen.get(u)); });
    const s = $("#modalWrap .dxl-sum"); if (s) s.textContent = sum(urls);
  }
  /** Ask one address; resolves "ok" when any answer came back, else "bad". @param {string} u */
  async function probe(u) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
    try { await fetch(u, { method: "HEAD", mode: "no-cors", credentials: "omit", cache: "no-store", redirect: "follow", referrerPolicy: "no-referrer", signal: ac.signal }); return "ok"; } catch (e) { return "bad"; } finally { clearTimeout(t); }
  }
  const pageUrls = id => { const p = AFP.get(id); return p ? urlsOf(p.body) : []; };
  /** Open the dialog: the page's addresses with what is known of each, and Check now. */
  ACT["dxl-open"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!p) return; const urls = pageUrls(p.id);
    const rows = urls.map((u, i) => `<li data-dxl="${i}"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="dxl-u">${esc(u.length > 90 ? u.slice(0, 87) + "…" : u)}</a> <span class="dxl-st">${chip(seen.get(u))}</span></li>`).join("");
    openModal(`<h2>${esc(IT("title", "Check web links"))}</h2><p class="sub">${esc(IT("sub", "Asks each web address in this page whether it answers. Your browser contacts each site. A site that answers with an error page still counts as answering."))}</p>`
      + (urls.length ? `<ul class="dxl-list">${rows}</ul><p class="muted dxl-sum" role="status">${esc(sum(urls))}</p>` : `<p class="muted">${esc(IT("none", "This page has no web links."))}</p>`)
      + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.close"))}</button>${urls.length ? `<button type="button" class="btn primary" data-act="dxl-run" data-v="${esc(p.id)}">${esc(IT("run", "Check now"))}</button>` : ""}</div>`);
  };
  /** Check now: ask every address, four at a time, updating the open dialog as answers come. */
  ACT["dxl-run"] = async (el, e, c) => {
    const urls = pageUrls(c.v); if (!urls.length) return; if (el) el.disabled = true;
    urls.forEach(u => seen.set(u, "wait")); paint(urls);
    let next = 0; const worker = async () => { while (next < urls.length) { const u = urls[next++]; seen.set(u, await probe(u)); paint(urls); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (el && el.isConnected) el.disabled = false;
  };
  addStyle(`.dxl-list{list-style:none;padding:0;margin:8px 0;max-height:50vh;overflow:auto}.dxl-list li{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line)}.dxl-u{overflow-wrap:anywhere}.dxl-ok{color:var(--ok,green)}.dxl-bad{color:var(--danger,#c00)}`);
  DocsIO.linkCheck = { urlsOf };
})();
