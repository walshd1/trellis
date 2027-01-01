/* Trellis cross-tool features from the benchmarks (docs/BENCH-CLOSED.md, BENCH-SUPERPROD.md, BENCH-VIKUNJA.md):
   1. Calendar events (Google Calendar overlay + native ICS overlays) as read-only rows in Today and Upcoming
   2. Email-in capture address and the iCal feed address in Settings → Integrations (the Trellis Sync Server: the apps'
      self-hosted provider, or the web page's server from Settings → Sync)
   3. Themes: accent colour and list background tint (per device); emoji icons for projects and saved filters
   4. Weekly goal, days off and vacation (pause the goal streak) on Progress
   5. Per-project backlog (Super Productivity): hidden from Today, Focus and Next; own collapsed section in the project
   6. Default project for new tasks and default project view (Vikunja); Upcoming custom date range
   7. Hover preview of list rows (desktop) and Vikunja scoped search in the search box
   Everything plugs in through hooks (BODY wrappers, AFTER, ROW_META, DRAWER_SECTIONS, SETTINGS_SECTIONS) or wraps a
   global function, so the files it touches only carry one-line call sites.
   Loads at start-up (an index.html script).
   ACT handlers: ev-toggle, up-range, up-range-clear, ei-create, ei-revoke, ical-create, ical-revoke, acc-set, acc-tint, icon-open, icon-set,
     form:icon-set, pg-weekly, pg-off, pg-vacmode, pg-vac, bl-toggle, bl-view, def-set. Registers: AFTER ×2,
     DRAWER_SECTIONS, ROW_META, SETTINGS_SECTIONS ×3, SIDE_AFTER, Hooks: route:change, Layers: body:today,
     body:upcoming, act:up-days, quickAdd. Settings written: daysOff (not in SYNC_KEYS), listEvents (not in
     SYNC_KEYS), vacationMode (not in SYNC_KEYS), vacations (not in SYNC_KEYS), weeklyGoal (not in SYNC_KEYS). Stored:
     layout accent, layout listTint. Strings: bench.*, common.*.
   Tests: bench-features.smoke.js. */
"use strict";
const BX = LXP("bench.");
if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { emailin: "integrations", accent: "appearance", defaults: "general" });

/* ======================================================================
   Calendar events inside Today and Upcoming (Things, OmniFocus Forecast, TickTick, Todoist)
   ====================================================================== */
/** Read-only events between lo and hi (inclusive days): Google Calendar overlay (js/integrations/google-connectors.js) + native ICS overlays.
 *  opts.lists: the Today / Upcoming lists. */
function listCalEvents(lo, hi, opts) {
  const out = [];
  if (S.settings.gcalOverlay && typeof PX !== "undefined" && PX.gcal) out.push(...PX.gcal.events.map(e => Object.assign({ source: "Google Calendar" }, e)));
  (window.TRELLIS_CALENDAR_OVERLAYS || []).forEach(fn => { try { const r = fn(lo, hi); if (Array.isArray(r)) out.push(...r.filter(e => e && e.start)); } catch (e) { console.error(e); } });
  const seen = new Set();
  return Pipes.run("cal:events", out.filter(e => { const k = (e.source || "") + "|" + (e.id || e.title + e.start); if (seen.has(k)) return false; seen.add(k); return true; }), lo, hi, opts);
}
/** The calendar events on day d (all-day ones by their exclusive end, timed ones that start, end or span it), from list or the calendar feeds. */
function calEventsOn(d, list) {
  return (list || listCalEvents(d, d)).filter(e => {
    if (e.allDay || String(e.start).length === 10) { const endEx = e.end && e.end.length === 10 ? e.end : addDays(e.start.slice(0, 10), 1); return e.start.slice(0, 10) <= d && d < endEx; }
    const ed = (e.end || e.start).slice(0, 10); return e.start.slice(0, 10) <= d && d <= ed;
  }).sort((a, b) => (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || String(a.start).localeCompare(String(b.start)));
}
const calEventsHaveSource = () => !!(S.settings.gcalOverlay || (window.TRELLIS_CALENDAR_OVERLAYS || []).length);
const calEventsOnInLists = () => S.settings.listEvents !== false;
/** A list row for calendar event e on day d: time or All day (continuing ones marked), title, calendar colour and location. */
function calEventRow(e, d) {
  const allDay = e.allDay || String(e.start).length === 10;
  const startsToday = String(e.start).slice(0, 10) === d;
  const time = allDay ? BX("allDay", "All day") : startsToday ? fmtTime(e.start.slice(11, 16)) + (e.end && e.end.slice(0, 10) === d && e.end.length > 10 ? "–" + fmtTime(e.end.slice(11, 16)) : "") : BX("continues", "Continues");
  const label = `${time} · ${e.title} (${e.source || "Calendar"}, read-only)`;
  const inner = `<span class="ev-time mono">${esc(time)}</span><span class="ev-title">${esc(e.title)}</span><span class="ev-src">${esc(e.source || "Calendar")}</span>`;
  return e.url && safeUrl(e.url) ? `<a class="ev-row" href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer" title="${esc(label)}" aria-label="${esc(label)}">${ic("cal")}${inner}</a>`
    : `<div class="ev-row" role="listitem" title="${esc(label)}" aria-label="${esc(label)}">${ic("cal")}${inner}</div>`;
}
/** The "Show calendar events" chip of Today / Upcoming, with the hidden count n while off. */
const calToggleBtn = n => `<button type="button" class="chip btnchip ev-toggle ${calEventsOnInLists() ? "on" : ""}" data-act="ev-toggle" aria-pressed="${calEventsOnInLists()}">${ic("cal")}${esc(BX("showEvents", "Show calendar events"))}${n != null && !calEventsOnInLists() ? ` (${n})` : ""}</button>`;
/** Today: events at the top, timed ones in time order. */
function calEventsTodayHTML() {
  if (!calEventsHaveSource()) return "";
  const T = today(); const evs = calEventsOn(T, listCalEvents(T, T, { lists: true }));
  if (!calEventsOnInLists()) return `<div class="filters ev-bar">${calToggleBtn(evs.length)}</div>`;
  return `<div class="group ev-group" data-ev-day="${T}"><div class="group-h">${ic("cal")}${esc(BX("calendar", "Calendar"))}<span class="n">${evs.length}</span><span style="flex:1"></span>${calToggleBtn()}</div><div class="list ev-list" role="list">${evs.length ? evs.map(e => calEventRow(e, T)).join("") : `<p class="muted pad">${esc(BX("noEvents", "No events today."))}</p>`}</div></div>`;
}
/** Upcoming: rows for one day (inserted under that day's heading by ui-base.js). */
function calEventsDayHTML(d) {
  if (!calEventsHaveSource() || !calEventsOnInLists()) return "";
  const lo = S.ui.upcoming && S.ui.upcoming.from || today();
  if (!calEventsDayHTML.cache || calEventsDayHTML.cache.key !== lo + S.ui.upcomingRev) calEventsDayHTML.cache = { key: lo + S.ui.upcomingRev, list: listCalEvents(lo, addDays(lo, 62), { lists: true }) };
  const evs = calEventsOn(d, calEventsDayHTML.cache.list);
  return evs.length ? `<div class="list ev-list" role="list" data-ev-day="${d}">${evs.map(e => calEventRow(e, d)).join("")}</div>` : "";
}
Layers.add("body:today", (a, inner) => calEventsTodayHTML() + inner(a));
Layers.add("body:upcoming", (a, inner) => { S.ui.upcomingRev = (S.ui.upcomingRev || 0) + 1; return (calEventsHaveSource() ? `<div class="filters ev-bar">${calToggleBtn()}</div>` : "") + inner(a); });
ACT["ev-toggle"] = () => { setSetting("listEvents", !calEventsOnInLists()); renderBody(); };

/* ======================================================================
   Upcoming custom date range (Vikunja)
   ====================================================================== */
function upRange() { const u = S.ui.upcoming || {}; if (!u.from && !u.to) return null; const from = u.from || today(); const to = u.to && u.to >= from ? u.to : addDays(from, u.days || 7); return { from, to }; }
/** Upcoming's date range inputs (from, to) with Clear. */
function upRangeHTML() {
  const u = S.ui.upcoming || {}; const r = upRange();
  return `<span class="up-range"><label class="lbl">${esc(BX("from", "From"))} <input type="date" class="ctl sm" data-act-change="up-range" data-v="from" value="${esc(u.from || "")}" aria-label="${esc(BX("rangeFrom", "Range start"))}"></label><label class="lbl">${esc(BX("to", "to"))} <input type="date" class="ctl sm" data-act-change="up-range" data-v="to" value="${esc(u.to || "")}" aria-label="${esc(BX("rangeTo", "Range end"))}"></label>${r ? `<button type="button" class="chip btnchip" data-act="up-range-clear">${esc(BX("clearRange", "Clear range"))}</button>` : ""}</span>`;
}
ACT["up-range"] = el => { S.ui.upcoming[el.dataset.v] = el.value || null; renderBody(); };
ACT["up-range-clear"] = () => { S.ui.upcoming.from = S.ui.upcoming.to = null; renderBody(); };
/* Hooks that need definitions from files loaded after this one run once every script has run (DOMContentLoaded): a bare
   setTimeout(0) can fire between two script loads, e.g. when a CSP makes the browser fetch each script asynchronously. */
const afterAllScripts = f => (typeof document !== "undefined" && document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => setTimeout(f, 0), { once: true }) : setTimeout(f, 0));
afterAllScripts(() => Layers.add("act:up-days", (a, inner) => { S.ui.upcoming.from = S.ui.upcoming.to = null; inner(a); })); // outermost, as the wrapper it replaced

/* ======================================================================
   Email-in capture (Settings → Integrations)
   ====================================================================== */
const EMAILIN = { busy: false, url: "", msg: "", kind: "", exists: null };
const ICALFEED = { busy: false, url: "", msg: "", kind: "" };
/** The sync server this device is connected to ({P, url} in the apps: the self-hosted provider of TrellisPlatform's config;
 *  {url, token} on the web page and in the installed web app: device meta "w5dServer" from Settings → Sync); null without one
 *  (round 11, TickTick K2: the web build said a server was needed while connected to one). */
function emailInServer() {
  const P = typeof TrellisPlatform === "object" ? TrellisPlatform : null;
  const cfg = P && P.config ? P.config() : null;
  const url = cfg && cfg.sync && cfg.sync.selfhosted && (cfg.sync.selfhosted.url || "").trim().replace(/(?<!\/)\/+$/, "");
  if (url) return { P, url };
  let w = null; try { w = TrellisStorage.meta.get("w5dServer", {}) || {}; } catch (e) { w = null; }
  const base = w && String(w.url || "").trim().replace(/(?<!\/)\/+$/, "");
  return base && w.token && /^https?:\/\//i.test(base) ? { url: base, token: String(w.token) } : null;
}
/** A client for the sync server's secret-URL endpoints (/v1/email-in, /v1/calendar-feed), signed with the stored server
 *  token; throws without a server. */
async function emailInClient() {
  const s = emailInServer(); if (!s) throw new Error(BX("emailNoServer", "Set up a self-hosted Trellis Sync Server first."));
  const token = s.P ? (s.P.secrets && s.P.secrets.get ? await s.P.secrets.get("selfhosted-token") : null) : s.token;
  const env = s.P && s.P.env ? s.P.env() : {};
  const NS = typeof TrellisSyncHttp !== "undefined" ? TrellisSyncHttp : null;
  if (!NS || !NS.createSelfHostedProvider) throw new Error("The sync client isn't loaded.");
  return NS.createSelfHostedProvider({ baseUrl: s.url, token, fetch: env.app && s.P.nativeFetch ? s.P.nativeFetch : undefined });
}
/** Whether Turn off was pressed once in the last 3.5 s (kept in the section's state, so a redraw of Settings between the two
 *  presses, as a lazy section arriving makes, keeps it; test/bench-features.smoke.js). */
const armed = st => !!st.armed && Date.now() - st.armed < 3500;
/** The create (copy) / turn off buttons, the URL shown once and the status line of one secret-URL section. */
const secretUrlCtl = (st, act, copyLabel, urlLabel) => `<div class="fl-inline"><button type="button" class="btn primary" data-act="${act}-create" ${st.busy ? "disabled" : ""}>${ic("copy")}${esc(st.busy ? BX("emailBusy", "Working…") : copyLabel)}</button><button type="button" class="btn" data-act="${act}-revoke" ${st.busy ? "disabled" : ""}>${ic("x")}${esc(armed(st) ? BX("emailRevokeConfirm", "Confirm: turn off the address") : BX("emailRevoke", "Turn off"))}</button></div>
    ${st.url ? `<label class="lbl">${esc(urlLabel)}<input class="ctl mono ${act}-url" readonly value="${esc(st.url)}" aria-label="${esc(urlLabel)}"></label>` : ""}
    ${st.msg ? `<p class="px-msg ${st.kind || ""}" role="status">${esc(st.msg)}</p>` : ""}`;
/** Settings → E-mail to Trellis: the capture address and the calendar (iCal) feed address from the sync server, and how to
 *  connect a mail service. */
function emailInHTML() {
  const srv = emailInServer(); const e = EMAILIN;
  const how = `<details class="ei-how"><summary>${esc(BX("emailHow", "Connect a mail service"))}</summary><ul class="ei-list">
    <li><b>Mailgun Routes</b>: ${esc(BX("emailMailgun", "add a route with the action forward(\"<your URL>\")."))}</li>
    <li><b>Postmark</b>: ${esc(BX("emailPostmark", "paste the URL as the inbound webhook of your inbound stream."))}</li>
    <li><b>Cloudflare Email Workers</b>: ${esc(BX("emailCloudflare", "route an address to a worker that POSTs message.raw to the URL with Content-Type message/rfc822."))}</li>
    <li><b>SendGrid Inbound Parse</b>: ${esc(BX("emailSendgrid", "use the URL as the destination."))}</li></ul>
    <p class="muted" style="margin:0;font-size:12px">${esc(BX("emailMap", "Each email becomes an Inbox task: the subject is the title, the text body goes into the notes, and the sender is added as a “From:” line. Forwarded and reply prefixes (Fwd:, Re:) are removed. Attachments are ignored."))}</p></details>`;
  if (!srv) return `<p class="muted ei-needs" style="margin:0;font-size:13px">${esc(BX("emailNeedsAny", "Email to Trellis and the calendar feed need a Trellis Sync Server. Connect one in Settings → Sync (Trellis Sync Server), then come back here."))}</p>${how}`;
  const host = srv.url.replace(/^https?:\/\//, "");
  return `<p class="muted" style="margin:0;font-size:13px">${esc(BX("emailIntro", "Forward emails to your own address and they land in the Inbox. Your server {host} gives you a secret capture URL; an inbound-mail service posts each email to it.", { host }))}</p>
    ${secretUrlCtl(e, "ei", BX("emailCopy", "Copy my capture URL"), BX("emailUrl", "Your capture URL (shown once; creating a new one turns the old one off)"))}${how}
    <h4 class="ei-feed-h" style="margin:14px 0 4px">${esc(BX("feedTitle", "Calendar feed (iCal)"))}</h4>
    <p class="muted" style="margin:0;font-size:13px">${esc(BX("feedIntro", "Subscribe to this address in Google Calendar, Outlook or Apple Calendar to see your dated tasks there. {host} builds it from what this device syncs.", { host }))}</p>
    ${secretUrlCtl(ICALFEED, "ical", BX("feedCopy", "Copy my feed address"), BX("feedUrl", "Your feed address (shown once; creating a new one turns the old one off)"))}`;
}
const eiRefresh = () => refreshSettings();
/** The create / turn off actions of one secret URL on the sync server (path: /v1/email-in, /v1/calendar-feed; key: the
 *  answer's field). Create copies the new URL (also shown once in the field); turn off asks for a second click. */
function secretUrlActs(act, st, path, key, t) {
  ACT[act + "-create"] = async () => {
    if (st.busy) return; st.busy = true; st.msg = ""; eiRefresh();
    try {
      const c = await emailInClient();
      const r = await c.request("POST", path);
      st.url = r.json && r.json[key] && r.json[key].url || "";
      if (!st.url) throw new Error("The server didn't return a URL.");
      let copied = false; try { await navigator.clipboard.writeText(st.url); copied = true; } catch (e) { /* shown in the field */ }
      st.msg = copied ? t.copied : BX("emailShown", "Copy the URL from the field below."); st.kind = "ok";
    } catch (e) { st.msg = t.fail((e && e.message) || String(e)); st.kind = "err"; }
    finally { st.busy = false; eiRefresh(); }
  };
  ACT[act + "-revoke"] = async el => {
    if (!armed(st)) { st.armed = Date.now(); eiRefresh(); setTimeout(() => { if (st.armed && !armed(st)) { st.armed = 0; eiRefresh(); } }, 3600); return; }
    st.armed = 0;
    st.busy = true; eiRefresh();
    try { const c = await emailInClient(); await c.request("DELETE", path); st.url = ""; st.msg = t.off; st.kind = "ok"; }
    catch (e) { st.msg = t.fail((e && e.message) || String(e)); st.kind = "err"; }
    finally { st.busy = false; eiRefresh(); }
  };
}
secretUrlActs("ei", EMAILIN, "/v1/email-in", "email", { copied: BX("emailCopied", "Copied. Paste it into your mail service."), fail: msg => BX("emailFail", "Couldn't create the capture URL: {msg}", { msg }), off: BX("emailOff", "The capture URL is off. Emails sent to it are refused.") });
secretUrlActs("ical", ICALFEED, "/v1/calendar-feed", "calendar", { copied: BX("feedCopied", "Copied. Paste it into your calendar app as a subscription."), fail: msg => BX("feedFail", "Couldn't create the feed address: {msg}", { msg }), off: BX("feedOff", "The feed address is off. Calendars subscribed to it stop updating.") });
SETTINGS_SECTIONS.push({ id: "emailin", title: () => BX("emailTitle", "Email to Trellis"), html: emailInHTML });

/* ======================================================================
   Themes (per device) and emoji icons
   ====================================================================== */
const ACCENTS = {
  green: null,
  blue: ["#3570C6", "#DCE6F6", "#7FA8E8", "#1C2A40"], purple: ["#8E5BB5", "#EDE3F5", "#BB94DB", "#2C2238"], pink: ["#C2477A", "#F7DFE9", "#E58BB0", "#3A1F2B"],
  red: ["#CF3E33", "#F8E0DD", "#EE8A80", "#3C1F1C"], orange: ["#B8620C", "#F8E6D2", "#F0A65A", "#3B2A17"], teal: ["#2F8A7B", "#D8EEEA", "#6FC7B8", "#183330"], slate: ["#5A6B78", "#E3E8EC", "#A3B3C0", "#232A30"],
};
/** Apply the chosen accent colour (light and dark values) and the list tint as a style element; none for the default green. */
function applyAccent() {
  const a = ACCENTS[lpGet("accent", "green")]; const tint = !!lpGet("listTint", false);
  let el = document.getElementById("benchTheme"); if (!el) { el = document.createElement("style"); el.id = "benchTheme"; document.head.appendChild(el); }
  const dark = a ? `--accent:${a[2]};--accent-soft:${a[3]};--accent-ink:#0E1418;` : "";
  el.textContent = (a ? `:root{--accent:${a[0]};--accent-soft:${a[1]};--accent-ink:#FFFFFF}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${dark}}}:root[data-theme="dark"]{${dark}}` : "")
    + (tint ? `#viewBody{--tint:color-mix(in srgb,var(--accent) 7%,var(--bg))}.view{background:var(--tint)}#viewBody .list,#viewBody .row{background:color-mix(in srgb,var(--accent) 4%,var(--surface))}` : "");
  document.documentElement.dataset.accent = lpGet("accent", "green");
}
applyAccent();
/** The accent colour picker (radio buttons of swatches) and the list tint switch. */
function accentHTML() {
  const cur = lpGet("accent", "green");
  return `<div class="fl-field">${esc(BX("accent", "Accent colour"))}<div class="acc-row" role="radiogroup" aria-label="${esc(BX("accent", "Accent colour"))}">${Object.keys(ACCENTS).map(k => `<button type="button" role="radio" aria-checked="${cur === k}" class="acc-sw ${cur === k ? "on" : ""}" data-act="acc-set" data-v="${k}" style="background:${k === "green" ? "#2C6A55" : ACCENTS[k][0]}" title="${esc(k[0].toUpperCase() + k.slice(1))}" aria-label="${esc(k[0].toUpperCase() + k.slice(1))}"></button>`).join("")}</div><div class="sub" style="margin-top:4px">${esc(BX("accentSub", "Saved on this device only."))}</div></div>
    <label class="switch"><input type="checkbox" data-act-change="acc-tint" ${lpGet("listTint", false) ? "checked" : ""}><span>${esc(BX("tint", "Tint the list background"))}<div class="sub">${esc(BX("tintSub", "A light wash of the accent colour behind lists (this device)."))}</div></span></label>`;
}
ACT["acc-set"] = (el, e, c) => { lpSet("accent", c.v === "green" ? null : c.v); applyAccent(); refreshSettings(); };
ACT["acc-tint"] = el => { lpSet("listTint", el.checked ? true : null); applyAccent(); };
SETTINGS_SECTIONS.push({ id: "accent", title: () => BX("themeTitle", "Colours"), html: accentHTML });

const ICON_CHOICES = ["📁", "🏠", "💼", "🛒", "📚", "💡", "🎯", "🧪", "🛠️", "✈️", "💪", "❤️", "🎨", "🎵", "🌱", "💰", "📅", "⭐", "🔥", "🧹", "🐾", "🍽️", "🚗", "🎓"];
function iconOwner(kind, id) { return kind === "filter" ? (S.settings.filters || []).find(f => f.id === id) : S.projects[id]; }
/** The icon dialog for a project, area or saved filter: a grid of choices, any typed emoji, and Remove. */
function iconModal(kind, id) {
  const o = iconOwner(kind, id); if (!o) return;
  openModal(`<h2>${esc(BX("iconTitle", "Icon for “{name}”", { name: o.name }))}</h2><p class="sub">${esc(BX("iconSub", "Shown in the sidebar and on the page. Pick one or type any emoji."))}</p>
    <div class="ic-grid">${ICON_CHOICES.map(x => `<button type="button" class="ic-pick ${o.icon === x ? "on" : ""}" data-act="icon-set" data-kind="${kind}" data-id="${esc(id)}" data-v="${x}" aria-label="${esc(x)}">${x}</button>`).join("")}</div>
    <form class="hstack" data-form="icon-set" data-kind="${kind}" data-id="${esc(id)}"><input class="ctl" name="icon" maxlength="8" value="${esc(o.icon || "")}" placeholder="🙂" aria-label="${esc(BX("iconType", "Type an emoji"))}" style="max-width:120px"><button class="btn sm primary">${esc(BX("iconUse", "Use"))}</button>${o.icon ? `<button type="button" class="btn sm" data-act="icon-set" data-kind="${kind}" data-id="${esc(id)}" data-v="">${esc(BX("iconRemove", "Remove icon"))}</button>` : ""}</form>
    <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button></div>`);
}
/** Set (or clear) the icon of a project, area or saved filter (at most 8 characters), save, close the dialog and redraw. */
function setIcon(kind, id, v) {
  const o = iconOwner(kind, id); if (!o) return;
  o.icon = String(v || "").trim().slice(0, 8) || null;
  if (kind === "filter") saveSettings(); else saveProject(o);
  closeModal(); renderSide(); renderBody();
}
ACT["icon-open"] = el => iconModal(el.dataset.kind, el.dataset.id);
ACT["icon-set"] = el => setIcon(el.dataset.kind, el.dataset.id, el.dataset.v);
ACT["form:icon-set"] = f => setIcon(f.dataset.kind, f.dataset.id, f.icon.value);
const iconSpan = x => `<span class="ic-emoji" aria-hidden="true">${esc(x)}</span>`;
SIDE_AFTER.push(() => {
  $$('#side .nav[data-route^="project-"]').forEach(b => { const p = S.projects[b.dataset.route.slice(8)]; const dot = b.querySelector(".dot"); if (p && p.icon && dot) dot.outerHTML = iconSpan(p.icon); });
  $$('#side .nav[data-route^="filter-"]').forEach(b => { const f = (S.settings.filters || []).find(x => x.id === b.dataset.route.slice(7)); const svg = b.querySelector("svg"); if (f && f.icon && svg) svg.outerHTML = iconSpan(f.icon); });
});
AFTER.push(m => {
  const r = String(S.route || "");
  if (r.startsWith("project-")) {
    const p = S.projects[r.slice(8)]; const h1 = $("#viewBody .pj-head h1") || $(".pj-head h1"); if (!p || !h1 || h1.querySelector(".ic-btn")) return;
    const dot = h1.querySelector(".pj-dot"); const btn = `<button type="button" class="ic-btn" data-act="icon-open" data-kind="project" data-id="${esc(p.id)}" title="${esc(BX("iconSet", "Set icon"))}" aria-label="${esc(BX("iconSet", "Set icon"))}">${p.icon ? esc(p.icon) : `<span class="pj-dot" style="background:${esc(p.color || "var(--muted)")}"></span>`}</button>`;
    if (dot) dot.outerHTML = btn; else h1.insertAdjacentHTML("afterbegin", btn);
  } else if (r.startsWith("filter-")) {
    const f = (S.settings.filters || []).find(x => x.id === r.slice(7)); const acts = $(".pj-actions"); if (!f || !acts || acts.querySelector(".ic-btn")) return;
    acts.insertAdjacentHTML("afterbegin", `<button type="button" class="btn ic-btn" data-act="icon-open" data-kind="filter" data-id="${esc(f.id)}">${f.icon ? esc(f.icon) : ic("star")}${esc(BX("iconSet", "Set icon"))}</button>`);
  }
});

/* ======================================================================
   Weekly goal, days off and vacation (Todoist Karma goals)
   ====================================================================== */
function isDayOff(d) {
  const st = S.settings; const wd = parseYmd(d).getDay();
  if ((st.daysOff || []).includes(wd)) return true;
  if ((st.vacations || []).some(v => v.from && d >= v.from && d <= (v.to || v.from))) return true;
  return !!st.vacationMode && d === today();
}
/** Daily-goal streak that skips days off and vacation days (they neither break nor extend it). */
function goalStreak(log, goal, T) {
  let streak = 0, d = T;
  if ((log[T] || 0) < goal) d = addDays(T, -1);
  for (let i = 0; i < 3660; i++, d = addDays(d, -1)) { if (isDayOff(d)) continue; if ((log[d] || 0) >= goal) streak++; else break; }
  return streak;
}
const weekStartOf = d => { const ws = calWeekStart(); const x = parseYmd(d); return addDays(d, -((x.getDay() - ws + 7) % 7)); };
function weekDone(start, log) { let n = 0; for (let i = 0; i < 7; i++) n += log[addDays(start, i)] || 0; return n; }
/** Consecutive weeks (this week counts once met) at or above the weekly goal; weeks that are all days off are skipped. */
function weekStreak(log, goal, T) {
  let n = 0, w = weekStartOf(T);
  if (weekDone(w, log) < goal) w = addDays(w, -7);
  for (let i = 0; i < 520; i++, w = addDays(w, -7)) { const off = Array.from({ length: 7 }, (_, k) => addDays(w, k)).every(isDayOff); if (off) continue; if (weekDone(w, log) >= goal) n++; else break; }
  return n;
}
/** Progress page extras: weekly goal progress, week streak, days off, karma, completions per day and the goal settings. */
function progressExtrasHTML() {
  const st = S.settings; const T = today(); const log = st.log || {}; const goal = +st.weeklyGoal || 25;
  const w = weekStartOf(T); const done = weekDone(w, log); const pct = Math.min(100, Math.round(done / goal * 100)); const ws = weekStreak(log, goal, T);
  const off = st.daysOff || []; const vac = (st.vacations || [])[0] || {};
  const wdName = d => parseYmd(addDays("2026-11-15", d)).toLocaleDateString(undefined, { weekday: "short" }); // 2026-11-15 is a Sunday
  return `<div class="card pg-week" style="margin-top:12px"><div class="section-t">${esc(BX("weekly", "Weekly goal"))}</div>
    <div class="stats"><div class="stat"><div class="k">${esc(BX("thisWeek", "This week"))}</div><div class="v mono">${done}<span style="font-size:15px;color:var(--muted)"> / ${goal}</span></div></div>
    <div class="stat"><div class="k">${esc(BX("weekStreak", "Weekly streak"))}</div><div class="v mono">${ws}<span style="font-size:15px;color:var(--muted)"> ${ws === 1 ? "week" : "weeks"}</span></div></div>
    <div class="stat"><div class="k">${esc(BX("today", "Today"))}</div><div class="v">${isDayOff(T) ? esc(BX("dayOff", "Day off")) : esc(BX("workday", "Counting"))}</div></div></div>
    <div class="bar pg-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(BX("weekly", "Weekly goal"))}"><i style="width:${pct}%"></i></div>
    <div class="fl-grid pg-grid"><label class="lbl">${esc(BX("weeklyLabel", "Tasks per week"))}<input class="ctl" type="number" min="1" max="500" value="${goal}" data-act-change="pg-weekly" style="max-width:120px"></label>
    <div class="lbl">${esc(BX("daysOff", "Days off"))}<div class="hstack pg-off">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="chip btnchip ${off.includes(d) ? "on" : ""}"><input type="checkbox" hidden data-act-change="pg-off" data-v="${d}" ${off.includes(d) ? "checked" : ""}>${esc(wdName(d))}</label>`).join("")}</div></div></div>
    <label class="switch" style="margin-top:10px"><input type="checkbox" data-act-change="pg-vacmode" ${st.vacationMode ? "checked" : ""}><span>${esc(BX("vacMode", "Vacation mode"))}<div class="sub">${esc(BX("vacModeSub", "While on, each day counts as a day off, so your streaks are kept."))}</div></span></label>
    <div class="hstack pg-vac"><label class="lbl">${esc(BX("vacFrom", "Vacation from"))}<input type="date" class="ctl sm" data-act-change="pg-vac" data-v="from" value="${esc(vac.from || "")}"></label><label class="lbl">${esc(BX("to", "to"))}<input type="date" class="ctl sm" data-act-change="pg-vac" data-v="to" value="${esc(vac.to || "")}"></label></div>
    <p style="font-size:12px;color:var(--muted);margin:8px 0 0">${esc(BX("offNote", "Days off and vacation days pause the daily and weekly streaks: they neither break nor extend them."))}</p></div>`;
}
ACT["pg-weekly"] = el => { setSetting("weeklyGoal", Math.max(1, Math.min(500, +el.value || 25))); };
ACT["pg-off"] = el => { const d = +el.dataset.v; const s = new Set(S.settings.daysOff || []); if (el.checked) s.add(d); else s.delete(d); setSetting("daysOff", [...s].sort()); };
ACT["pg-vacmode"] = el => { setSetting("vacationMode", !!el.checked); };
ACT["pg-vac"] = el => { const v = Object.assign({}, (S.settings.vacations || [])[0] || {}); v[el.dataset.v] = el.value || null; setSetting("vacations", v.from || v.to ? [v] : []); };

/* ======================================================================
   Per-project backlog (Super Productivity)
   ====================================================================== */
function toggleBacklog(id) {
  const t = S.tasks[id]; if (!t) return;
  if (!t.projectId && !t.backlog) { toast(BX("blNeedsProject", "Only tasks in a project can go to its backlog.")); return; }
  updateTask(id, { backlog: !t.backlog, ...(t.backlog ? {} : { focused: false }) });
  toast(t.backlog ? BX("blIn", "Moved to the project backlog") : BX("blOut", "Moved out of the backlog"), () => updateTask(id, { backlog: !S.tasks[id].backlog }));
  if (S.openId === id && typeof renderDrawer === "function") renderDrawer();
}
/** Show or hide the open project's backlog view (per project in S.ui.blOpen). → false outside a project */
function toggleBacklogView() { const pid = String(S.route || "").startsWith("project-") ? S.route.slice(8) : null; if (!pid) return false; S.ui.blOpen = Object.assign({}, S.ui.blOpen, { [pid]: !(S.ui.blOpen || {})[pid] }); renderBody(); }
ACT["bl-toggle"] = (el, e, c) => toggleBacklog(c.id || S.openId);
ACT["bl-view"] = () => toggleBacklogView();
ROW_META.push(t => t.backlog ? `<span class="m-bl">${esc(BX("backlog", "Backlog"))}</span>` : "");
DRAWER_SECTIONS.push(t => t && t.projectId && !t.deletedAt ? `<div class="tpl-drawer bl-drawer"><button type="button" class="btn sm" data-act="bl-toggle" data-id="${esc(t.id)}">${ic("archive")}${esc(t.backlog ? BX("blOutBtn", "Move out of backlog") : BX("blInBtn", "Move to backlog"))}</button></div>` : "");
AFTER.push(m => {
  const r = String(S.route || ""); if (!r.startsWith("project-")) return;
  const pid = r.slice(8); const rows = $$("#viewBody .row[data-id]").filter(el => { const t = S.tasks[el.dataset.id]; return t && t.backlog && t.projectId === pid; });
  if (!rows.length) return;
  const open = !!(S.ui.blOpen || {})[pid]; const host = rows[0].closest(".pj-list, .pj-body, #viewBody") || $("#viewBody");
  const g = document.createElement("div"); g.className = "group bl-group";
  g.innerHTML = `<div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="bl-view" aria-label="${esc(BX("blShow", "Show or hide the backlog"))}" aria-expanded="${open}">${ic("arrowr")}</button>${esc(BX("backlog", "Backlog"))}<span class="n">${rows.length}</span></div>${listOpen(esc(BX("backlog", "Backlog")), "bl-list", open ? "" : " hidden")}</div>`;
  const list = g.querySelector(".bl-list"); rows.forEach(el => list.appendChild(el));
  host.appendChild(g); // js/core/a11y.js renumbers the moved rows (its AFTER entry runs later)
});

/* ======================================================================
   Default project and default view (Vikunja); include-nulls default for saved searches
   ====================================================================== */
function defaultsHTML() {
  const st = S.settings; const ps = activeProjects().sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="fl-grid"><label>${esc(BX("defProject", "Default project for new tasks"))}<select class="ctl" data-act-change="def-set" data-k="defaultProjectId"><option value="">${esc(BX("defNone", "None (Inbox)"))}</option>${ps.map(p => `<option value="${esc(p.id)}" ${st.defaultProjectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label>${esc(BX("defView", "Projects open in"))}<select class="ctl" data-act-change="def-set" data-k="defaultView">${[["", BX("defLast", "The last view used")], ["list", "List"], ["kanban", "Kanban"], ["table", "Table"], ["gantt", "Gantt"]].map(([v, l]) => `<option value="${v}" ${(st.defaultView || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>
    <p class="muted" style="margin:0;font-size:12px">${esc(BX("defSub", "Quick add files tasks without a #project in the default project. A project typed in the text still wins."))}</p>`;
}
ACT["def-set"] = el => { S.settings[el.dataset.k] = el.value || null; saveSettings(); };
SETTINGS_SECTIONS.push({ id: "defaults", title: () => BX("defTitle", "Defaults"), html: defaultsHTML });
Layers.add("quickAdd", (args, inner) => { // quick add files a task without a project in the default project (inner to add-bar.js's layer)
  let [text, defaults = {}, opts = {}] = args;
  const pid = S.settings.defaultProjectId; const p = pid && S.projects[pid];
  if (p && !p.deletedAt && p.status !== "archived" && !defaults.projectId) defaults = Object.assign({}, defaults, { projectId: pid });
  return inner([text, defaults, opts]);
});
// The default project view, first thing go() does (Hooks "route:change" at -1000, before every other listener, as the outermost
// go wrapper it replaced), from the moment every script has run (as that wrapper was added then).
afterAllScripts(() => { Hooks.on("route:change", ({ to }) => {
  const kind = S.settings.defaultView;
  if (kind && typeof to === "string" && to.startsWith("project-") && to !== S.route) { const p = S.projects[to.slice(8)]; const v = p && (p.views || []).find(x => x.kind === kind); if (v) p.viewId = v.id; }
}, -1000); }, 0);
// A filter saved from search keeps "include tasks without a value" off (it used to start on for the Vikunja dialect), like a new saved filter.

/* ======================================================================
   Search box: Vikunja scoped prefixes; hover preview
   ====================================================================== */
/* SEARCH_DIALECTS: fns(q, core) → compiled | null; the first non-null result wins, else core(q) (app/CONTRACT.md section 5). */
const SEARCH_DIALECTS = [];
/** Compile a search query: the first SEARCH_DIALECTS entry that returns a result, else searchQueryCore. */
function compileSearchQuery(q) {
  for (const f of SEARCH_DIALECTS) { const c = f(q, searchQueryCore); if (c != null) return c; }
  return searchQueryCore(q);
}
/** The core task search: Filter.search with the project and area names it needs (compileFilter when Filter.search is missing). */
function searchQueryCore(q) {
  const projects = {}; Object.values(S.projects).forEach(p => { projects[p.id] = { name: p.name, parentId: p.parentId, inbox: p.inbox }; });
  const areas = {}; visibleAreas().forEach(a => { areas[a.id] = { name: a.name }; });
  if (typeof Filter === "undefined" || !Filter.search) return compileFilter(q);
  return Filter.search(q, { now: new Date(), projects, areas, includeNulls: false, weekStart: calWeekStart(), mode: filterMode() });
}
const HOVER = { timer: null, id: null };
function hoverHide() { clearTimeout(HOVER.timer); HOVER.id = null; const el = $("#hoverPrev"); if (el) el.hidden = true; }
/** Show the hover preview for a row: the task's first notes lines, checklist and dates in a tooltip next to it. */
function hoverShow(row) {
  const t = S.tasks[row.dataset.id]; if (!t || !row.isConnected) return;
  let el = $("#hoverPrev"); if (!el) { el = document.createElement("div"); el.id = "hoverPrev"; el.className = "hover-prev"; el.setAttribute("role", "tooltip"); document.body.appendChild(el); }
  const lines = String(t.notes || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 3).map(x => x.replace(/^#{1,6}\s+|^[-*+]\s+(\[[ xX]\]\s+)?|^>\s?/g, ""));
  const meta = (typeof rowMeta === "function" ? rowMeta(t, { details: true }) : []).slice(0, 8).join("");
  el.innerHTML = `<div class="hp-title">${esc(t.title || "Untitled")}</div>${lines.length ? `<div class="hp-notes">${lines.map(esc).join("<br>")}</div>` : ""}${meta ? `<div class="row-meta hp-meta">${meta}</div>` : ""}`;
  el.hidden = false;
  const r = row.getBoundingClientRect(); const w = Math.min(360, window.innerWidth - 24);
  el.style.width = w + "px"; el.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + 40)) + "px";
  const h = el.offsetHeight; el.style.top = (r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
}
document.addEventListener("mouseover", e => {
  if (!(typeof finePointer === "function" && finePointer()) || S.settings.hoverPreview === false) return;
  const row = e.target.closest && e.target.closest("#viewBody .row[data-id]");
  if (!row) { if (HOVER.id && !(e.target.closest && e.target.closest("#hoverPrev"))) hoverHide(); return; }
  if (HOVER.id === row.dataset.id) return;
  hoverHide(); HOVER.id = row.dataset.id; const hid = row.dataset.id; HOVER.timer = setTimeout(() => { const cur = $(`#viewBody .row[data-id="${CSS.escape(String(hid))}"]`); if (HOVER.id === hid && cur && !S.dragging) hoverShow(cur); }, 500); // the row may have been re-rendered meanwhile
});
document.addEventListener("mouseout", e => { const row = e.target.closest && e.target.closest("#viewBody .row[data-id]"); if (row && HOVER.id === row.dataset.id && !(e.relatedTarget && row.contains(e.relatedTarget)) && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(`#viewBody .row[data-id="${CSS.escape(String(row.dataset.id))}"]`))) hoverHide(); });
["mousedown", "keydown"].forEach(ev => document.addEventListener(ev, hoverHide, { capture: true, passive: true }));
// Scrolling hides a shown preview but keeps a pending one (it only opens if the pointer is still on the row).
["scroll", "wheel"].forEach(ev => document.addEventListener(ev, () => { const el = $("#hoverPrev"); if (el && !el.hidden) hoverHide(); }, { capture: true, passive: true }));

addStyle(`
.ev-group .group-h{gap:6px}.ev-list{display:flex;flex-direction:column}
.ev-row{display:flex;align-items:center;gap:8px;padding:7px 12px;border-bottom:1px solid var(--line);color:var(--fg);text-decoration:none;font-size:14px;min-width:0;background:var(--surface-2)}
.ev-row:last-child{border-bottom:0}.ev-row .i{color:var(--accent);flex:none}.ev-time{flex:none;font-size:12px;color:var(--muted);min-width:64px}
.ev-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ev-src{flex:none;font-size:12px;color:var(--muted);max-width:30%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
a.ev-row:hover{background:var(--accent-soft)}.ev-bar{margin-bottom:6px}.group .ev-list{border-top:1px solid var(--line)}
.up-range{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}.up-range .lbl{display:inline-flex;align-items:center;gap:4px}.up-range input{max-width:150px}
.acc-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.acc-sw{width:28px;height:28px;border-radius:50%;border:2px solid var(--surface);box-shadow:0 0 0 1px var(--line);cursor:pointer}
.acc-sw.on{box-shadow:0 0 0 2px var(--fg)}
.ic-emoji{display:inline-flex;width:16px;justify-content:center;font-size:13px;line-height:1;flex:none}
.ic-btn{border:0;background:none;padding:0 2px;cursor:pointer;font-size:inherit;line-height:1;display:inline-flex;align-items:center}.btn.ic-btn{padding:6px 10px;border:1px solid var(--line);background:var(--surface);font-size:13px;gap:4px}
.ic-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:6px;margin:8px 0 12px}.ic-pick{font-size:20px;height:40px;border-radius:8px;border:1px solid var(--line);background:var(--surface);cursor:pointer}.ic-pick.on{border-color:var(--accent);background:var(--accent-soft)}
.pg-bar{height:8px;border-radius:4px;background:var(--surface-2);overflow:hidden;margin:8px 0 12px}.pg-off{flex-wrap:wrap;gap:4px;margin-top:4px}.pg-vac{flex-wrap:wrap;gap:8px;margin-top:8px}
.m-bl{color:var(--muted);border:1px dashed var(--line);border-radius:6px;padding:0 5px}.bl-group{margin-top:14px;opacity:.95}
.hover-prev{position:fixed;z-index:60;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:10px 12px;pointer-events:none;font-size:13px}
.hp-title{font-weight:600;margin-bottom:4px;overflow-wrap:anywhere}.hp-notes{color:var(--muted);margin-bottom:6px;overflow-wrap:anywhere}.hp-meta{flex-wrap:wrap}
.ei-how summary{cursor:pointer;font-size:13px}.ei-list{margin:6px 0;padding-left:18px;font-size:13px}.ei-url{font-size:12px}
`);
