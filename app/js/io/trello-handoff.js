/* Trello sign-in hand-off between tabs (W7D: merged test hook; prefix w7d). */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const IT = LXP("w7d.");
  const W = window.W7D = { msg: {}, busy: {}, test: {} };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = SafeJSON.or(localStorage.getItem("w7d-" + k), null); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w7d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w7d-msg" role="status" data-w7d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const $q = s => document.querySelector(s);
  const $qa = s => [...document.querySelectorAll(s)];
  const deviceId = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser");
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || IT("thisDevice", "another device");
  const directNet = () => !!window.TRELLIS_PLATFORM || !(window.claude && window.claude.use);
  const syncKick = (() => { let tm = null; return () => { clearTimeout(tm); tm = setTimeout(() => { try { const p = (META().get("sync", {}) || {}).provider; if (p && typeof syncNow === "function") syncNow(p).then(() => { if (typeof render === "function") render(); }, () => {}); } catch (e) {} }, 800); }; })();

  /* ======================================================================
     1. TRELLO SIGN-IN HAND-OFF (VK-S05). js/io/sign-in-import.js accepts the #token= fragment when the pending marker is in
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
    try { localStorage.removeItem("w5bTrelloPendingAt"); sessionStorage.removeItem("w5bTrelloPending"); } catch (e) {}
    if (typeof toast === "function") toast(IT("trAdopted", "Signed in with Trello. Press Load boards to pick a board."));
    refresh();
  }
  try { const bc = new BroadcastChannel("trellis-trello"); bc.onmessage = e => { const d = e.data || {}; if (d.type === "token") adoptTrello(d.token); }; W.trelloChannel = bc; } catch (e) {}
  /* rtc (SUP-05): the hand-off entry is a signal ({at}); the token is read from the encrypted vault that the other tab wrote
     (it can arrive a moment after the signal), and the entry is removed right after use. Older entries with a token still work. */
  const fromVault = (t0, tries) => {
    const go = () => (typeof TrellisVault !== "undefined" ? TrellisVault.reload() : Promise.resolve()).then(() => { const t = (META().get("w5bTrello", {}) || {}).token; if (t && Date.now() - t0 < 15 * 60000) { adoptTrello(t, true); try { localStorage.removeItem("w5bTrelloHandoff"); } catch (x) {} } else if (tries > 0) setTimeout(() => fromVault(t0, tries - 1), 250); });
    go().catch(() => {});
  };
  window.addEventListener("storage", e => { if (e.key !== "w5bTrelloHandoff" || !e.newValue) return; try { const d = SafeJSON.or(e.newValue, null, { maxBytes: 1048576, maxDepth: 32 }); if (d && Date.now() - (d.at || 0) < 15 * 60000) { if (d.token) { adoptTrello(d.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(d.at, 20); } } catch (x) {} });
  if (window.__w7dTrelloReturned) {
    // This tab was opened for the sign-in: the token is saved (shared with the original tab). Clean up and say so.
    setTimeout(() => { try { localStorage.removeItem("w5bTrelloHandoff"); } catch (e) {} }, 3000);
    const showDone = () => { if (!document.body || $q("#w7dTrDone")) return; const d = document.createElement("div"); d.id = "w7dTrDone"; d.className = "banner w7d-trdone"; d.setAttribute("role", "status"); d.innerHTML = `<span>${esc(IT("trDoneTab", "Signed in with Trello. You can close this tab and go back to the Trellis window you started from."))}</span><button type="button" class="btn sm" data-act="w7d-tr-close">${esc(IT("trClose", "Close this tab"))}</button>`; document.body.prepend(d); };
    if (document.body) showDone(); else document.addEventListener("DOMContentLoaded", showDone, { once: true });
  } else { try { const h = SafeJSON.or(localStorage.getItem("w5bTrelloHandoff"), null); if (h && Date.now() - (h.at || 0) < 15 * 60000) { if (h.token) { adoptTrello(h.token); localStorage.removeItem("w5bTrelloHandoff"); } else fromVault(h.at, 20); } else if (h) localStorage.removeItem("w5bTrelloHandoff"); } catch (e) {} }
  ACT["w7d-tr-close"] = () => { try { window.close(); } catch (e) {} const b = $q("#w7dTrDone"); if (b) b.remove(); };
  W._h = { META, refresh, say, msgHTML, cat, $q, $qa, deviceId, deviceName, directNet, syncKick }; // shared with the other w7d files

  addStyle(`
  .w7d-small{font-size:12px}.w7d-msg{margin:6px 0 0}
  .w7d-trdone{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  `);
})();
