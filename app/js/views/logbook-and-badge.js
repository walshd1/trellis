/* Logbook timing and the app icon badge (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: vx-logbook-now, vx-set-sel. Registers: AFTER ×2, SETTINGS_SECTIONS ×2, COMPLETE_HOOKS, Layer points:
 *   settings:vx-badge.html. Stored: trellis-vx-linger-v1. Strings: w5d.*.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, $all, VT, curRoute, lsGet, lsSet } = W._h;
  /* ======================================================================
     13. Logbook timing (Things 61) and app icon badge (Things 11)
     ====================================================================== */
  const LB_KEY = "trellis-vx-linger-v1";
  const lbMode = () => (["daily", "manual"].includes(S.settings.logbookMove) ? S.settings.logbookMove : "immediately");
  let linger = lsGet(LB_KEY, {});
  const saveLinger = () => lsSet(LB_KEY, linger);
  COMPLETE_HOOKS.push(t => { if (lbMode() === "immediately" || !t) return; const r = curRoute(); if (!r || /^(history|logbook|trash|settings)/.test(r)) return; linger[t.id] = { route: r, day: today() }; saveLinger(); });
  /** Tasks completed in this list that stay shown until the logbook moves them (daily, or until the route changes), pruning the ones that went. → the tasks */
  function lingering(route) {
    const T = today(); let changed = false; const out = [];
    Object.keys(linger).forEach(id => { const x = linger[id]; const t = S.tasks[id]; if (!t || t.deletedAt || isOpen(t) || (lbMode() === "daily" && x.day < T) || lbMode() === "immediately") { delete linger[id]; changed = true; return; } if (x.route === route) out.push(t); });
    if (changed) saveLinger(); return out;
  }
  W.lingering = lingering;
  AFTER.push(m => {
    if (!m || lbMode() === "immediately") return; const r = curRoute(); const ts = lingering(r); if (!ts.length) return;
    const vb = $1("#viewBody"); const shown = new Set($all("#viewBody .row[data-id]").map(x => x.dataset.id)); const list = ts.filter(t => !shown.has(t.id)); if (!list.length) return;
    const hd = esc(lbMode() === "daily" ? VT("lingerDaily", "Completed today · moves to the Logbook tonight") : VT("lingerManual", "Completed · stays until you move it to the Logbook"));
    vb.insertAdjacentHTML("beforeend", `<div class="group vx-linger"><div class="group-h">${ic("done")}${hd}<span class="n">${list.length}</span><span style="flex:1"></span><button class="btn sm" data-act="vx-logbook-now">${esc(VT("moveLogbook", "Move to Logbook"))}</button></div>${listHTML(list.sort((a, b) => (a.completedAt || 0) - (b.completedAt || 0)), 0, hd)}</div>`);
  });
  ACT["vx-logbook-now"] = () => { const r = curRoute(); Object.keys(linger).forEach(id => { if (linger[id].route === r) delete linger[id]; }); saveLinger(); renderBody(); toast(VT("movedLogbook", "Moved to the Logbook")); };
  SETTINGS_SECTIONS.push({ id: "vx-logbook", title: () => VT("lbTitle", "Logbook"), html: () => `<label class="lbl">${esc(VT("lbMove", "Move completed items to the Logbook"))}<select class="ctl" data-act-change="vx-set-sel" data-k="logbookMove" style="max-width:280px">${[["immediately", VT("lbNow", "Immediately")], ["daily", VT("lbDaily", "Daily (at the end of the day)")], ["manual", VT("lbManual", "Manually")]].map(([v, l]) => `<option value="${v}" ${lbMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("lbSub", "Daily and Manually keep checked items at the bottom of the list where you completed them, so you can see what you finished. History holds everything completed."))}</p>` });
  ACT["vx-set-sel"] = el => { S.settings[el.dataset.k] = el.value; saveSettings(); scheduleRender(); };
  // App icon badge (Badging API: installed PWA / desktop; ignored where unsupported)
  const badgeMode = () => S.settings.badgeCount || "today";
  /** The app badge number for Settings → Badge: off, inbox, today and inbox, overdue, due soon or flagged. */
  function badgeCount() {
    const m = badgeMode(); if (m === "off") return 0; const c = typeof counts === "function" ? counts() : { today: 0, inbox: 0 };
    if (m === "inbox") return c.inbox; if (m === "today-inbox") return c.today + c.inbox;
    if (m === "overdue") { const T = today(); return heldOut(all().filter(t => isOpen(t) && t.due && dateOf(t.due) < T && !["someday", "reference"].includes(t.status))).length; }
    // OmniFocus badge options (wave 5, js/views/karma-and-filter-colors.js tests): Due soon = overdue + due inside the due-soon window; Flagged = open flagged.
    if (m === "duesoon") { const T = today(); return heldOut(all().filter(t => isOpen(t) && !["someday", "reference"].includes(t.status) && t.due && (dateOf(t.due) < T || (typeof window.badgeIsDueSoon === "function" ? window.badgeIsDueSoon(t) : typeof isDueSoon === "function" && isDueSoon(t))))).length; } // badgeIsDueSoon: own window (js/tasks/badge-due-soon.js)
    if (m === "flagged") return heldOut(all().filter(t => isOpen(t) && t.starred && !["someday", "reference"].includes(t.status))).length;
    return c.today;
  }
  let badgeLast = null;
  /** Set the app icon badge (navigator.setAppBadge) to badgeCount when it changed (force: always); noted in VX.badge for tests. */
  function updateBadge(force) {
    if (!S.ready) return; let n; try { n = badgeCount(); } catch (e) { return; }
    if (!force && n === badgeLast) return; badgeLast = n; W.badge.push(n);
    try { if (n > 0 && typeof navigator.setAppBadge === "function") Promise.resolve(navigator.setAppBadge(n)).catch(() => {}); else if (typeof navigator.clearAppBadge === "function") Promise.resolve(navigator.clearAppBadge()).catch(() => {}); else if (typeof navigator.setAppBadge === "function") Promise.resolve(navigator.setAppBadge(0)).catch(() => {}); } catch (e) {}
  }
  W.updateBadge = updateBadge;
  let badgeT = null; AFTER.push(() => { clearTimeout(badgeT); badgeT = setTimeout(() => updateBadge(false), 400); });
  setInterval(() => updateBadge(true), 60000);
  SETTINGS_SECTIONS.push({ id: "vx-badge", title: () => VT("badgeTitle", "App icon badge"), html: () => `<label class="lbl">${esc(VT("badgeShow", "Badge count on the app icon"))}<select class="ctl" data-act-change="vx-set-sel" data-k="badgeCount" style="max-width:280px">${[["today", VT("bToday", "Today")], ["today-inbox", VT("bTodayInbox", "Today and Inbox")], ["inbox", VT("bInbox", "Inbox")], ["overdue", VT("bOverdue", "Overdue")], ["duesoon", typeof LX === "function" ? LX("w5d.badgeSoon", "Overdue and due soon") : "Overdue and due soon"], ["flagged", typeof LX === "function" ? LX("w5d.badgeFlagged", "Flagged") : "Flagged"], ["off", VT("bOff", "Off")]].map(([v, l]) => `<option value="${v}" ${badgeMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("badgeSub", "Shows on the installed app (desktop or home-screen web app) where the system supports badges."))}</p>` });
  entryLayers(SETTINGS_SECTIONS.find(x => x.id === "vx-badge"), "settings:vx-badge.")("html");

  addStyle(`
  .vx-linger .row{opacity:.8}
  `);
})();
