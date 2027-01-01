/* The bookmarklet (spv): ?title=&url=&description= opens a prefilled add dialog; the link to drag is in Settings.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  /* ======================================================================
     Vikunja bookmarklet: ?title=&url=&description= opens a prefilled add dialog
     ====================================================================== */
  function bookmarkParams() {
    let q; try { q = new URLSearchParams(location.search); } catch (e) { return null; }
    if (q.get("share-target") != null) return null;
    const v = { title: q.get("title") || "", url: q.get("url") || "", description: q.get("description") || "" };
    return v.title || v.url || v.description ? v : null;
  }
  /** The add dialog for a bookmarklet or ?title=&url=&description= link: title, notes with the address and description; Enter adds it to the Inbox with the link. */
  function openBookmarkDialog(v) {
    const notes = [v.url, v.description].filter(Boolean).join("\n\n");
    openModal(`<h2>${esc(T("bmTitle"))}</h2><p class="sub">${esc(T("bmSub"))}</p><form class="stack" data-form="spv-bm" autocomplete="off"><label class="lbl">${esc(T("bmName"))}<input class="ctl" name="title" value="${esc(v.title || v.url)}" required></label><label class="lbl">${esc(T("bmNotes"))}<textarea class="ctl" name="notes" rows="4">${esc(notes)}</textarea></label><input type="hidden" name="url" value="${esc(v.url)}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(T("cancel"))}</button><button class="btn primary">${esc(T("bmAdd"))}</button></div></form>`);
    const i = $('#modalWrap input[name="title"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
  window.spvOpenBookmark = openBookmarkDialog;
  (function waitForBookmark() {
    const v = bookmarkParams(); if (!v) return;
    let n = 0; const tick = () => {
      if (typeof S !== "undefined" && S.ready) { try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* the address bar stays as it is */ } openBookmarkDialog(v); return; }
      if (++n < 200) setTimeout(tick, 50);
    };
    setTimeout(tick, 0);
  })();
  /** The javascript: bookmarklet that opens this page with the current page's title, address and selected text. */
  const bookmarkletCode = () => { const base = String(location.href).split(/[?#]/)[0]; return `javascript:(function(){var u=${JSON.stringify(base).replace(/%/g, "%25")};window.open(u+'?title='+encodeURIComponent(document.title)+'&url='+encodeURIComponent(location.href)+'&description='+encodeURIComponent(String(window.getSelection?getSelection():'')))})();`; };
  ACT["spv-bm-noop"] = () => toast(T("bmHelp"));
  Object.assign(spvChecklist._h, { bookmarkletCode });
})();
