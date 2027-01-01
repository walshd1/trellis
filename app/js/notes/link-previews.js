/* Link preview cards fetched through the sync server (PagesStore; prefix w9p): a bare link in a page gets a card with its title,
 * description and picture when a sync server is set up (the server fetches the page; consent and hostOk rules as in
 * docs/SECURITY-MODEL.md), cached per device (localStorage). Settings → Look up link titles (layout lookupTitles) switches it.
 * Adds to PagesStore (js/notes/pages-store.js). Loads at start-up.
 * Tests: test/wave9-pages.smoke.js, test/wave10-ai.smoke.js, test/net-sec.smoke.js, test/link-preview-net.test.js. */
"use strict";
(() => {
  if (!window.PagesStore) return;
  const W = PagesStore;
  const IT = LXP("w9p.");
  const { $all, lsGet, lsSet, server, api, known } = W._h;

  /* ======================================================================
     LINK PREVIEW CARDS through the sync server
     ====================================================================== */
  const LP_KEY = "w9p-lp-v1", LP_TTL = 7 * 864e5;
  const lpMem = new Map(); const lpPending = new Map();
  const lpCache = () => lsGet(LP_KEY, {}) || {};
  /** Cache a link preview for a URL (the newest 150 kept, per device). */
  function lpStore(url, v) {
    const c = lpCache(); c[url] = { v, at: Date.now() };
    const keys = Object.keys(c).sort((a, b) => c[b].at - c[a].at); keys.slice(150).forEach(k => delete c[k]); lsSet(LP_KEY, c);
  }
  const safeImg = u => /^https:\/\/[^\s"'<>()]+$/i.test(String(u || ""));
  /** {title, description, image, siteName} for a URL, or null (no server, blocked, not a web page). */
  async function preview(url) {
    url = String(url || ""); if (!/^https?:\/\//i.test(url)) return null;
    if (lpMem.has(url)) return lpMem.get(url);
    const c = lpCache()[url]; if (c && Date.now() - c.at < LP_TTL) { lpMem.set(url, c.v); return c.v; }
    if (lpPending.has(url)) return lpPending.get(url);
    const p = (async () => {
      const srv = await server(); if (!srv) return null;
      try { const v = await api("/v1/link-preview?url=" + encodeURIComponent(url)); const out = { title: String(v.title || "").slice(0, 300), description: String(v.description || "").slice(0, 500), image: safeImg(v.image) ? v.image : "", siteName: String(v.siteName || "").slice(0, 100) }; lpMem.set(url, out); lpStore(url, out); return out; }
      catch (e) { lpMem.set(url, null); return null; }
      finally { lpPending.delete(url); }
    })();
    lpPending.set(url, p); return p;
  }
  W.preview = preview;
  W.previewOn = () => !!known();
  W.cardNote = () => (known() ? IT("cardNote", "The card shows the page's title, description and picture, fetched by your Trellis Sync server.") : null);
  /** Fill a link card with a fetched preview: title, description, site name and its picture (lazy, no referrer, dropped if it fails to load). */
  function fillCard(a, v) {
    if (!v || !a.isConnected) return;
    const tx = a.querySelector(".afe-card-tx"); if (!tx) return;
    const b = tx.querySelector("b"); if (b && v.title) b.textContent = v.title;
    if (v.description && !tx.querySelector(".w9p-lp-d")) { const d = document.createElement("span"); d.className = "w9p-lp-d"; d.textContent = v.description; tx.insertBefore(d, tx.lastElementChild); }
    const host = tx.lastElementChild; if (host && v.siteName && host.classList.contains("muted") && !host.dataset.w9p) { host.dataset.w9p = "1"; host.textContent = v.siteName + " · " + host.textContent; }
    if (v.image && !a.querySelector(".w9p-lp-img")) { const im = document.createElement("img"); im.className = "w9p-lp-img"; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = v.image; im.onerror = () => im.remove(); a.appendChild(im); }
    a.classList.add("w9p-lp");
  }
  /** Fetch previews for the link cards under root while Look up link titles is on (else wait for the user to turn it on). @returns {number} cards asked for */
  function enhanceCards(root) {
    if (!known()) return 0; let n = 0;
    if (lpGet("lookupTitles", null) !== true) { if (document.querySelector(".afe-card-a")) LinkTitles.whenLook(() => enhanceCards(), "w9p-cards"); return 0; }
    $all(".afe-e-card a.afe-card-a:not([data-w9p-lp])", root || document).forEach(a => {
      const url = a.getAttribute("href") || ""; if (!/^https?:\/\//i.test(url)) return;
      a.dataset.w9pLp = "1"; n++;
      preview(url).then(v => fillCard(a, v));
    });
    return n;
  }
  W.enhanceCards = enhanceCards;
  let cardTimer = null;
  const mo = new MutationObserver(() => { if (cardTimer || !known()) return; cardTimer = setTimeout(() => { cardTimer = null; enhanceCards(); }, 120); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* no page to watch */ }

  const css = document.createElement("style");
  css.textContent = `.afe-card-a.w9p-lp{align-items:stretch}.w9p-lp-d{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:12.5px;color:var(--fg-2,var(--muted))}.w9p-lp-img{flex:none;width:96px;height:64px;object-fit:cover;border-radius:6px;margin-left:auto}
  @media (max-width:520px){.w9p-lp-img{width:64px;height:48px}.w9p-tok{flex-wrap:wrap}}`;
  document.head.appendChild(css);
})();
