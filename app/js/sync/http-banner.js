/* A banner while syncing over plain HTTP, dismissible per destination (W6D; prefix w6d).
 * Loads at start-up (index.html). Registers: AFTER (the banner); ACT w6d-http-hide. Tests: test/wave6-data.smoke.js. */
"use strict";
(() => {
  if (!window.W6D) return;
  const W = W6D;
  const IT = LXP("w6d.");
  const { META } = W._h;

  /* ======================================================================
     5. HTTP SYNC BANNER (Mindwtr A19): dismissible per destination
     ====================================================================== */
  const loopback = h => { h = String(h || "").toLowerCase().replace(/^\[|\]$/g, ""); return h === "localhost" || h.endsWith(".localhost") || /^127\./.test(h) || h === "::1"; };
  /** The address the chosen sync provider talks to, when it is plain http to a host other than this computer. */
  function insecureDest() {
    let prov = ""; try { prov = (META().get("sync", {}) || {}).provider || ""; } catch (e) {}
    let url = "";
    try {
      if (prov === "selfhosted-web") url = (META().get("w5dServer", {}) || {}).url || "";
      else if (prov === "selfhosted" && typeof TrellisPlatform !== "undefined" && TrellisPlatform.config) url = ((TrellisPlatform.config().sync || {}).selfhosted || {}).url || "";
      else if (prov === "webdav") url = (META().get("webdav", {}) || {}).url || (typeof TrellisPlatform !== "undefined" && TrellisPlatform.config ? ((TrellisPlatform.config().sync || {}).webdav || {}).url || "" : "");
    } catch (e) { url = ""; }
    let u; try { u = new URL(String(url).trim()); } catch (e) { return null; }
    if (u.protocol !== "http:" || loopback(u.hostname)) return null;
    return u.origin;
  }
  W.insecureDest = insecureDest;
  const hiddenFor = () => META().get("w6dHttpHidden", {}) || {};
  /** The warning banner when sync goes to a plain-HTTP address (unless dismissed for that host), with a button to hide
   * it. */
  function bannerHTML() {
    const d = insecureDest(); if (!d || hiddenFor()[d]) return "";
    return `<div class="banner w6d-http" role="status"><span>${ic("lock")} ${esc(IT("httpBanner", "Sync with {host} uses plain HTTP: your tasks and access token travel unencrypted. Use an https:// address when you can.", { host: d.replace(/^http:\/\//, "") }))}</span><button type="button" class="icon-btn sm" data-act="w6d-http-hide" data-v="${esc(d)}" aria-label="${esc(IT("httpHide", "Dismiss for this server"))}" title="${esc(IT("httpHide", "Dismiss for this server"))}">${ic("x")}</button></div>`;
  }
  AFTER.push(() => {
    const vb = document.getElementById("viewBody"); if (!vb) return;
    const old = vb.querySelector(":scope > .w6d-http"); const h = bannerHTML();
    if (!h) { if (old) old.remove(); return; }
    if (old) return; vb.insertAdjacentHTML("afterbegin", h);
  });
  ACT["w6d-http-hide"] = el => { const m = Object.assign({}, hiddenFor(), { [el.dataset.v]: Date.now() }); META().set("w6dHttpHidden", m); const b = el.closest(".w6d-http"); if (b) b.remove(); };

  addStyle(`
    .w6d-http{display:flex;align-items:center;gap:8px;justify-content:space-between}.w6d-http span{display:flex;gap:6px;align-items:center;min-width:0;overflow-wrap:anywhere}
  `);
})();
