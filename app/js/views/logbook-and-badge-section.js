/* Settings → Appearance → Badge: the section's HTML (section vx-badge), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/views/logbook-and-badge.js, which hands the names it needs over in Lazy.ctx("vx-badge"). Loads lazily: the Lazy group
 * "vx-badge" (js/views/logbook-and-badge.js), when Settings first draws the section. Tests: views-extra.smoke.js. */
"use strict";
(function () {
  const C = Lazy.ctx("vx-badge");
  const { VT, badgeMode } = C;
  C["vx-badge"] = () => `<label class="lbl">${esc(VT("badgeShow", "Badge count on the app icon"))}<select class="ctl" data-act-change="vx-set-sel" data-k="badgeCount" style="max-width:280px">${[["today", VT("bToday", "Today")], ["today-inbox", VT("bTodayInbox", "Today and Inbox")], ["inbox", VT("bInbox", "Inbox")], ["overdue", VT("bOverdue", "Overdue")], ["duesoon", LX("w5d.badgeSoon", "Overdue and due soon")], ["flagged", LX("w5d.badgeFlagged", "Flagged")], ["off", VT("bOff", "Off")]].map(([v, l]) => `<option value="${v}" ${badgeMode() === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted vx-note">${esc(VT("badgeSub", "Shows on the installed app (desktop or home-screen web app) where the system supports badges."))}</p>`;
})();
