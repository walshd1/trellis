/* Settings → Notifications of project updates: the section's HTML (section plr-notif), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/plane/required-and-updates.js, which hands the names it needs over in Lazy.ctx("plr-notif"). Loads lazily: the Lazy group
 * "plr-notif" (js/plane/required-and-updates.js), when Settings first draws the section. Tests: test/r2-plane.smoke.js. */
"use strict";
(function () {
  const T = LXP("plx.");
  const C = Lazy.ctx("plr-notif");
  const { H, EVENTS, pref } = C;
  C["plr-notif"] = () => `<p class="muted">${esc(T("notifPrefSub", "For the items you follow: what shows in the Notifications inbox, and what the sync server e-mails you (at most every 15 minutes; it needs e-mail set up under Integrations)."))}</p><table class="plr-np"><thead><tr><th></th><th>${esc(T("inApp", "In the app"))}</th><th>${esc(T("byMail", "E-mail"))}</th></tr></thead><tbody>${EVENTS().map(([k, l]) => `<tr><th scope="row">${esc(l)}</th><td><input type="checkbox" data-act-change="plr-np" data-k="${k}" data-c="app" ${pref(k, "app") ? "checked" : ""} aria-label="${esc(l + " · " + T("inApp", "In the app"))}"></td><td><input type="checkbox" data-act-change="plr-np" data-k="${k}" data-c="mail" ${pref(k, "mail") ? "checked" : ""} aria-label="${esc(l + " · " + T("byMail", "E-mail"))}"></td></tr>`).join("")}</tbody></table><p class="muted pl-small plr-npst" role="status">${esc(H.mailMsg || "")}</p>`;
})();
