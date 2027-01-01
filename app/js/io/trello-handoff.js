/* Trello sign-in hand-off between tabs (W7D: merged test hook; prefix w7d). Loads at start-up (index.html). ACT: w7d-tr-close.
 * Tests: test/wave7-data.smoke.js. */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const IT = LXP("w7d.");
  /** @type {any} open namespace: other code adds members (window.W7D is any in app/types/globals.d.ts) */ const W = window.W7D = { msg: {}, busy: {}, test: {} };
  const { META, refresh, say, msgHTML, cat, deviceId } = settingsKit(W, "w7d"); // js/core/core.js
  const $q = $, $qa = $$; // js/core/core.js
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || IT("thisDevice", "another device");
  const directNet = () => !!window.TRELLIS_PLATFORM || !(window.claude && window.claude.use);
  const syncKick = (() => { let tm = null; return () => { clearTimeout(tm); tm = setTimeout(() => { try { const p = (META().get("sync", {}) || {}).provider; if (p && typeof syncNow === "function") syncNow(p).then(() => { if (typeof render === "function") render(); }, () => {}); } catch (e) { /* the sync can be started by hand */ } }, 800); }; })();

  /* ======================================================================
     TRELLO SIGN-IN HAND-OFF (VK-S05). js/io/sign-in-import.js accepts the #token= fragment when the pending marker is in
        sessionStorage (same tab) or localStorage (a new tab opened by the installed web app), stores it, and announces
        it on BroadcastChannel("trellis-trello") and in localStorage "w5bTrelloHandoff". The original tab adopts it here;
        the new tab says where to continue.
     ====================================================================== */
  function adoptTrello(token, stored) {
    if (!/^[A-Za-z0-9]{32,256}$/.test(String(token || ""))) return;
    const cur = META().get("w5bTrello", {}) || {};
    if (cur.token === token && !stored) return;
    if (W.trelloLast === token) return;
    W.trelloLast = token;
    if (cur.token !== token) META().set("w5bTrello", Object.assign({}, cur, { token }));
    W.trelloAdopted = (W.trelloAdopted || 0) + 1;
    try { localStorage.removeItem("w5bTrelloPendingAt"); sessionStorage.removeItem("w5bTrelloPending"); } catch (e) { /* storage blocked: nothing was kept */ }
    if (typeof toast === "function") toast(IT("trAdopted", "Signed in with Trello. Press Load boards to pick a board."));
    refresh();
  }
  // another tab's hand-off (inbound boundary, lib/inbound.js): {type: "token", token} with a Trello token's shape only
  // only in the tab that asked for it (js/io/sign-in-import-settings.js "w5b-tr-signin" sets the mark in its sessionStorage)
  const waiting = () => { try { return !!sessionStorage.getItem("w5bTrelloPending"); } catch (e) { return false; } };
  const TOKEN = { type: "text", min: 32, max: 256, pattern: /^[A-Za-z0-9]+$/ };
  try { const bc = new BroadcastChannel("trellis-trello"); bc.onmessage = TrellisInbound.guard("bc.trello", { type: "object", extra: "drop", keys: { type: { type: "literal", value: "token" }, token: TOKEN } }, d => { if (waiting()) adoptTrello(d.token); }); W.trelloChannel = bc; } catch (e) { /* no BroadcastChannel: the storage event carries it */ }
  /* rtc (SUP-05): the hand-off entry is a signal ({at}); the token is read from the encrypted vault that the other tab wrote
     (it can arrive a moment after the signal), and the entry is removed right after use. Older entries with a token still work. */
  const fromVault = (t0, tries) => {
    const go = () => (typeof TrellisVault !== "undefined" ? TrellisVault.reload() : Promise.resolve()).then(() => { const t = (META().get("w5bTrello", {}) || {}).token; if (t && Date.now() - t0 < 15 * 60000) { adoptTrello(t, true); try { localStorage.removeItem("w5bTrelloHandoff"); } catch (x) { /* storage blocked: nothing was kept */ } } else if (tries > 0) setTimeout(() => fromVault(t0, tries - 1), 250); });
    go().catch(() => {});
  };
  const HANDOFF = { type: "object", extra: "drop", keys: { at: { type: "integer", min: 0, max: 864e13 }, token: Object.assign({ optional: true }, TOKEN) } };
  window.addEventListener("storage", e => { if (e.key !== "w5bTrelloHandoff" || !e.newValue) return; try { const d = TrellisInbound.json("storage.trello", e.newValue, HANDOFF, { maxBytes: 4096, maxDepth: 4 }); if (d && Date.now() - d.at < 15 * 60000) { if (d.token) { if (waiting()) adoptTrello(d.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(d.at, 20); } } catch (x) { /* not a hand-over of ours: ignored */ } });
  if (window.__w7dTrelloReturned) {
    // This tab was opened for the sign-in: the token is saved (shared with the original tab). Clean up and say so.
    setTimeout(() => { try { localStorage.removeItem("w5bTrelloHandoff"); } catch (e) { /* storage blocked: nothing was kept */ } }, 3000);
    /** In the tab that received the Trello token: a banner saying it went back to the first tab and this one can close. */
    const showDone = () => { if (!document.body || $q("#w7dTrDone")) return; const d = document.createElement("div"); d.id = "w7dTrDone"; d.className = "banner w7d-trdone"; d.setAttribute("role", "status"); d.innerHTML = `<span>${esc(IT("trDoneTab", "Signed in with Trello. You can close this tab and go back to the Trellis window you started from."))}</span><button type="button" class="btn sm" data-act="w7d-tr-close">${esc(IT("trClose", "Close this tab"))}</button>`; document.body.prepend(d); };
    if (document.body) showDone(); else document.addEventListener("DOMContentLoaded", showDone, { once: true });
  } else { try { const h = SafeJSON.or(localStorage.getItem("w5bTrelloHandoff"), null); if (h && Date.now() - (h.at || 0) < 15 * 60000) { if (h.token) { adoptTrello(h.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(h.at, 20); } else if (h) localStorage.removeItem("w5bTrelloHandoff"); } catch (e) { /* not a hand-over of ours: ignored */ } }
  ACT["w7d-tr-close"] = () => { try { window.close(); } catch (e) { /* the browser refused the window */ } const b = $q("#w7dTrDone"); if (b) b.remove(); };
  W._h = { META, refresh, say, msgHTML, cat, $q, $qa, deviceId, deviceName, directNet, syncKick }; // shared with the other w7d files

  addStyle(`
  .w7d-small{font-size:12px}.w7d-msg{margin:6px 0 0}
  .w7d-trdone{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  `);
})();
