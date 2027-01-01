/* Unsplash list backgrounds with the user's own access key (W7D, created by js/io/trello-handoff.js; prefix w7d, strings w7d.*):
 * search Unsplash (or the sync server's Unsplash proxy, PagesStore.unsplashServer), use a photo by its Unsplash URL, trigger the
 * download endpoint and credit the photographer under the list. Draws inside the theme modal of js/settings/list-themes.js
 * (UX.themeOf). The key is kept on this device (META "w7dUnsplash"). Loads at start-up (index.html). ACT: form:w7d-uns-key,
 * w7d-uns-forget, form:w7d-uns-q, w7d-uns-use. Registers: AFTER (the credit line). Tests: test/wave7-data.smoke.js,
 * test/page-tree.smoke.js. */
"use strict";
(() => {
  if (!window.W7D) return;
  const W = W7D;
  const IT = LXP("w7d.");
  const { META, say, msgHTML, $q, directNet } = W._h;

  /* ======================================================================
     UNSPLASH BACKGROUNDS (VK-P06): search with the user's own Unsplash access key (the API allows CORS), use the
        photo by its Unsplash URL (hotlinking, as Unsplash's API guidelines require), trigger the download endpoint,
        and credit the photographer under the list. The claude.ai page can't reach Unsplash: the search is offered in
        the apps and the installed web app.
     ====================================================================== */
  const UNS = () => META().get("w7dUnsplash", {}) || {};
  const UTM = "utm_source=trellis&utm_medium=referral";
  /** An Unsplash https link with the UTM referral parameters Unsplash's API guidelines ask for; anything that is not an
   * https URL becomes the Unsplash home page. */
  const withUtm = u => { try { const x = new URL(u); if (!/^https:$/.test(x.protocol)) return "https://unsplash.com/?" + UTM; x.search += (x.search ? "&" : "") + UTM; return x.toString(); } catch (e) { return "https://unsplash.com/?" + UTM; } };
  const IMG_OK = u => /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/.test(String(u || ""));
  W.uns = { results: [], q: "" };
  /** Search Unsplash photos for q, with the user's own access key or else the sync server's Unsplash proxy
   * (PagesStore.unsplashServer); keeps only results whose photos are images.unsplash.com URLs in W.uns.results and sets the
   * message shown on errors, a refused key or no results. Redraws the photo panel before and after. */
  async function unsSearch(q) {
    const key = UNS().key; const srv = !key && window.PagesStore && PagesStore.unsplashServer ? await PagesStore.unsplashServer() : null; // wave 9: the sync server's Unsplash proxy (operator key)
    if (!key && !srv) { say("uns", IT("unsNeedKey", "Add your Unsplash access key first."), "err"); return; }
    W.busy.uns = true; W.uns.q = q; reUns();
    try {
      const r = srv ? await (W.test.fetch || fetch)(`${srv.base}/v1/unsplash/search?query=${encodeURIComponent(q)}`, { headers: { Authorization: "Bearer " + srv.token } })
        : await (W.test.fetch || fetch)(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=12&orientation=landscape&content_filter=high`, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" } });
      if (r.status === 401 || r.status === 403) throw new Error(IT("unsBadKey", "Unsplash refused the access key."));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await TrellisInbound.answer("unsplash", r, null, { must: true });
      W.uns.results = ((j && j.results) || []).filter(p => p && p.id && p.urls && IMG_OK(p.urls.regular) && IMG_OK(p.urls.thumb || p.urls.small)).map(p => ({ id: p.id, thumb: p.urls.small || p.urls.thumb, url: p.urls.regular, alt: p.alt_description || p.description || "", author: (p.user && p.user.name) || "Unsplash", authorUrl: (p.user && p.user.links && p.user.links.html) || "https://unsplash.com", dl: p.links && p.links.download_location }));
      W.msg.uns = W.uns.results.length ? null : { msg: IT("unsNone", "No photos found. Try another word."), kind: "" };
    } catch (e) { W.uns.results = []; W.msg.uns = { msg: IT("unsErr", "Unsplash search didn't work: {msg}", { msg: (e && e.message) || String(e) }), kind: "err" }; }
    finally { W.busy.uns = false; reUns(); }
  }
  /** The "Photos from Unsplash" part of the theme modal for a route: the current photo's credit, the search form and
   * results when a key (own or the server's) is there, else the form to enter an access key; a page that cannot reach
   * Unsplash gets a note instead. */
  function unsHTML(route) {
    if (!directNet()) return `<div class="w7d-uns"><div class="lbl">${esc(IT("unsTitle", "Photos from Unsplash"))}</div><p class="muted w7d-small">${esc(IT("unsPage", "Unsplash search needs the Trellis apps or the installed web app; this page can't reach Unsplash."))}</p></div>`;
    const ownKey = UNS().key; const key = ownKey || (window.PagesStore && PagesStore.unsplashReady && PagesStore.unsplashReady()); const th = window.UX && UX.themeOf ? UX.themeOf(route) || {} : {}; const cr = th.credit && String(th.bg || "") === "url:" + th.credit.url ? th.credit : null;
    return `<div class="w7d-uns"><div class="lbl">${esc(IT("unsTitle", "Photos from Unsplash"))}</div>
      ${cr ? `<p class="w7d-small w7d-uns-cur">${creditHTML(cr)}</p>` : ""}
      ${key ? `<form class="hstack w7d-uns-f" data-form="w7d-uns-q" data-route="${esc(route)}" autocomplete="off"><input class="ctl" name="q" value="${esc(W.uns.q || "")}" placeholder="${esc(IT("unsPh", "Search photos, e.g. mountains"))}" aria-label="${esc(IT("unsPh", "Search photos, e.g. mountains"))}"><button class="btn sm" ${W.busy.uns ? "disabled" : ""}>${esc(W.busy.uns ? IT("unsBusy", "Searching…") : IT("unsGo", "Search"))}</button></form>
        <div class="w7d-uns-grid">${W.uns.results.map(p => `<figure class="w7d-uns-p"><button type="button" class="ux-sw" data-act="w7d-uns-use" data-route="${esc(route)}" data-v="${esc(p.id)}" title="${esc(p.alt || p.author)}" aria-label="${esc(IT("unsUse", "Use this photo by {name}", { name: p.author }))}"><span class="ux-sw-img" style="background-image:url(&quot;${esc(p.thumb)}&quot;);background-size:cover"></span></button><figcaption class="w7d-small"><a href="${esc(withUtm(p.authorUrl))}" target="_blank" rel="noopener">${esc(p.author)}</a></figcaption></figure>`).join("")}</div>
        <p class="muted w7d-small">${IT("unsPowered", "Photos from {unsplash}. The photographer is credited under the list.", { unsplash: `<a href="https://unsplash.com/?${UTM}" target="_blank" rel="noopener">Unsplash</a>` })} ${ownKey ? `<button type="button" class="btn sm link" data-act="w7d-uns-forget">${esc(IT("unsForget", "Forget my key"))}</button>` : ""}</p>`
        : `<p class="muted w7d-small">${esc(IT("unsKeyHelp", "Search Unsplash with your own access key (free at unsplash.com/developers → New application → Access Key). It is kept on this device."))}</p><form class="hstack" data-form="w7d-uns-key" autocomplete="off"><input class="ctl" name="key" placeholder="${esc(IT("unsKeyPh", "Unsplash access key"))}" aria-label="${esc(IT("unsKeyPh", "Unsplash access key"))}"><button class="btn sm">${esc(IT("unsSave", "Save"))}</button></form>`}
      ${msgHTML("uns")}</div>`;
  }
  /** "Photo by <name> on Unsplash" with both links carrying the UTM parameters (cr: {author, authorUrl}). */
  function creditHTML(cr) {
    return IT("unsCredit", "Photo by {name} on {unsplash}", { name: `<a href="${esc(withUtm(cr.authorUrl))}" target="_blank" rel="noopener">${esc(cr.author)}</a>`, unsplash: `<a href="https://unsplash.com/?${UTM}" target="_blank" rel="noopener">Unsplash</a>` });
  }
  /** Redraw the Unsplash panel inside the open theme modal in place (or insert it when it is missing). */
  function reUns() { const box = $q("#modalWrap .ux-theme-modal"); if (!box) return; const old = box.querySelector(".w7d-uns"); const route = S.ui.uxThemeRoute; if (!route) return; const h = unsHTML(route); if (old) old.outerHTML = h; else { const anchor = box.querySelector(".ux-dimrow"); if (anchor) anchor.insertAdjacentHTML("beforebegin", h); else box.insertAdjacentHTML("beforeend", h); } }
  W.reUns = reUns;
  ["ux-theme", "ux-bg-set", "ux-bg-upload"].forEach(k => { if (ACT[k]) Layers.add("act:" + k, (args, inner) => { const r = inner(args); Promise.resolve(r).then(() => reUns()); reUns(); return r; }); });
  ACT["form:w7d-uns-key"] = f => { const k = f.key.value.trim(); if (!/^[A-Za-z0-9_-]{10,128}$/.test(k)) { say("uns", IT("unsKeyBad", "That doesn't look like an Unsplash access key."), "err"); reUns(); return; } META().set("w7dUnsplash", { key: k }); W.msg.uns = null; reUns(); setTimeout(() => { const i = $q('#modalWrap form[data-form="w7d-uns-q"] input'); if (i) i.focus(); }, 0); };
  ACT["w7d-uns-forget"] = () => { META().set("w7dUnsplash", {}); W.uns.results = []; reUns(); };
  ACT["form:w7d-uns-q"] = f => { const q = f.q.value.trim(); if (q) unsSearch(q); };
  ACT["w7d-uns-use"] = el => {
    const p = W.uns.results.find(x => x.id === el.dataset.v); const route = el.dataset.route; if (!p || !route || !IMG_OK(p.url)) return;
    const b = document.createElement("button"); b.dataset.route = route; b.dataset.v = "url:" + p.url; ACT["ux-bg-set"](b, new MouseEvent("click"), { v: b.dataset.v });
    const credit = { url: p.url, author: p.author, authorUrl: p.authorUrl, id: p.id };
    if (route.startsWith("project-")) { const pj = S.projects[route.slice(8)]; if (pj && pj.theme) { pj.theme = Object.assign({}, pj.theme, { credit }); saveProject(pj); } }
    else { const lt = Object.assign({}, S.settings.listThemes || {}); if (lt[route]) { lt[route] = Object.assign({}, lt[route], { credit }); setSetting("listThemes", lt); } }
    // Unsplash API guideline: tell Unsplash the photo was used (download endpoint)
    const key = UNS().key; if (p.dl && key && /^https:\/\/api\.unsplash\.com\//.test(p.dl)) Promise.resolve((W.test.fetch || fetch)(p.dl, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" } })).catch(() => {});
    else if (p.dl && !key && window.PagesStore && PagesStore.unsplashPing) PagesStore.unsplashPing(p.dl); // wave 9: through the sync server
    reUns(); drawCredit();
  };
  actLayers("w7d-uns-use");
  /** Show, update or remove the photographer credit under the list (#w7dCredit in #scroll) for the current route's
   * Unsplash background. Runs from AFTER. */
  function drawCredit() {
    const sc = $q("#scroll"); if (!sc) return; let el = $q("#w7dCredit");
    const th = window.UX && UX.themeOf ? UX.themeOf(String(S.route || "")) : null; const cr = th && th.credit && String(th.bg || "") === "url:" + th.credit.url ? th.credit : null;
    if (!cr) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("p"); el.id = "w7dCredit"; el.className = "w7d-credit"; sc.appendChild(el); }
    const h = creditHTML(cr); if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
  }
  AFTER.push(() => { try { drawCredit(); } catch (e) { /* an extra on the page: it works without */ } });

  addStyle(`
  .w7d-uns{margin:10px 0}.w7d-uns-f{gap:6px}.w7d-uns-f .ctl{flex:1;min-width:0}.w7d-uns-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin:8px 0}
  .w7d-uns-p{margin:0;min-width:0}.w7d-uns-p .ux-sw{width:100%}.w7d-uns-p figcaption{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w7d-credit{position:sticky;bottom:0;margin:12px 0 0;text-align:right;font-size:11.5px;opacity:.85}.w7d-credit a{color:inherit}
  `);
})();
