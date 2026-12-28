/* Microsoft 365 and Google Workspace through the Trellis Sync server (wave Q; prefix qws, strings qws.*). The Lazy group
 * "workspace" (registered by js/integrations/automation.js; no Features switch), loaded on first use: its Settings section
 * (qws-ws) or the task menu's Link a cloud file. Tokens and webhook addresses stay on the server (server/src/int-ws.js): this
 * page only starts a connection (the sign-in opens in a new tab), switches features and shows their state.
 *   - Microsoft 365: Outlook calendar for dated tasks, push for Microsoft To Do, OneDrive / SharePoint links.
 *   - Google Workspace: starred or labelled Gmail to Inbox tasks, Calendar push, Drive links.
 *   - Teams and Google Chat: the daily digest and reminders posted to a channel.
 * Setup: docs/integrations/microsoft-365.md, docs/integrations/google-workspace.md.
 * ACT handlers: qws-load, qws-connect, qws-disconnect, qws-cal, qws-cal-sync, qws-subs, qws-gmail, qws-gmail-now, qws-gwatch,
 * form:qws-chat, qws-chat-test, form:qws-link. Globals on W10IUI: wsHTML, wsLink. Tests: test/workspace-connections.smoke.js, test/html-tag.smoke.js (HT-44). */
"use strict";
(function () {
  if (!globalThis.W10IUI || !W10IUI._h) return;
  const W = W10IUI;
  const { META, api, artifact, errMsg, msgHTML, refresh, say } = W._h;
  const IT = LXP("qws.");
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  /** The feature labels per provider, in the order the connect form lists them. */
  const FEAT = () => ({ microsoft: { calendar: IT("fCal", "Outlook calendar"), files: IT("fFiles", "OneDrive and SharePoint links"), todo: IT("fTodo", "Push updates for Microsoft To Do") }, google: { drive: IT("fDrive", "Google Drive links"), gmail: IT("fGmail", "Starred Gmail to Inbox"), calendar: IT("fGcal", "Google Calendar push") } });
  const NAME = p => (p === "microsoft" ? "Microsoft 365" : "Google Workspace");
  /** Remember on this device whether a cloud-file account is connected (the task menu shows Link a cloud file only then). */
  const flag = () => { const s = W.ws; try { META().set("qwsLink", !!(s && ((s.microsoft.connected && s.microsoft.features.includes("files")) || (s.google.connected && s.google.features.includes("drive"))))); } catch (e) { /* no meta */ } };
  const load = async () => { W.ws = await api("GET", "/v1/workspace"); flag(); refresh(); };
  /** Run one server call, then say ok (a string, or a function of the result) or the error, and reload the view. */
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) say("qws", ok instanceof Function ? ok(r) : ok, "ok"); await load(); } catch (e) { say("qws", errMsg(e), "err"); refresh(); } };
  /** One labelled switch that fires act when changed; dis greys it out. */
  const sw = (act, on, label, dis) => html`<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""} ${dis ? "disabled" : ""}><span>${label}</span></label>`;
  const when = t => (t ? String(t).slice(0, 16).replace("T", " ") : IT("never", "never"));
  /** One provider's block: not set up, the connect form, or the connected account and its feature controls. */
  function provHTML(p) {
    const s = W.ws[p]; const F = FEAT()[p];
    if (!W.ws.available[p]) return html`<p class="muted w10i-small">${IT("notSet", "{name} isn't set up on your Trellis Sync server. Its owner can follow the setup guide.", { name: NAME(p) })}</p>`;
    if (!s.connected) return html`<div class="stack w10i-form" data-qws-f="${p}"><div class="fl-inline w10i-evs">${Object.entries(F).map(([k, l]) => html`<label class="w10i-ev"><input type="checkbox" name="${k}" checked> ${l}</label>`)}</div><div class="fl-inline"><button type="button" class="btn sm" data-act="qws-connect" data-v="${p}">${IT("connect", "Connect {name}", { name: NAME(p) })}</button></div></div>`;
    const acct = html`<div class="hstack w10i-row"><span class="w10i-grow">${IT("as", "Connected as {who}", { who: (s.account && (s.account.email || s.account.name)) || "?" })}${s.needsReauth ? html` · <strong>${IT("reauth", "sign in again")}</strong>` : ""}</span><span class="muted w10i-small">${s.features.map(f => F[f] || f).join(", ")}</span><button type="button" class="btn sm" data-act="qws-disconnect" data-v="${p}">${IT("disconnect", "Disconnect")}</button></div>`;
    if (p === "microsoft") return html`${acct}${s.features.includes("calendar") ? html`${sw("qws-cal", s.calendar.on, IT("calOn", "Put tasks with due dates on my Outlook calendar, and follow changes made there"))}<div class="fl-inline"><span class="muted w10i-small">${IT("calState", "{n} linked · last sync {at}", { n: s.calendar.linked, at: when(s.calendar.lastSync) })}${s.calendar.lastError ? " · " + s.calendar.lastError : ""}</span>${s.calendar.on ? html`<button type="button" class="btn sm" data-act="qws-cal-sync">${IT("syncNow", "Sync now")}</button>` : ""}</div>` : ""}${s.features.includes("todo") ? html`<div class="fl-inline"><span class="muted w10i-small">${W.ws.available.push ? IT("subsState", "{n} To Do lists send changes to Trellis", { n: s.subscriptions.length }) : IT("noPush", "Push needs the server's public address (TRELLIS_SYNC_PUBLIC_URL).")}</span>${W.ws.available.push ? html`<button type="button" class="btn sm" data-act="qws-subs">${IT("subsNow", "Turn on push now")}</button>` : ""}</div>` : ""}`;
    return html`${acct}${s.features.includes("gmail") ? html`${sw("qws-gmail", s.gmail.on, IT("gmailOn", "Turn starred Gmail into Inbox tasks (checked every 5 minutes)"))}<div class="fl-inline"><span class="muted w10i-small">${IT("gmailState", "{n} imported · last check {at}", { n: s.gmail.imported, at: when(s.gmail.lastPoll) })}${s.gmail.lastError ? " · " + s.gmail.lastError : ""}</span>${s.gmail.on ? html`<button type="button" class="btn sm" data-act="qws-gmail-now">${IT("importNow", "Import now")}</button>` : ""}</div>` : ""}${s.features.includes("calendar") ? sw("qws-gwatch", s.calendarWatch.on, IT("gwatchOn", "Tell Trellis at once when my Google Calendar changes"), !W.ws.available.push) : ""}`;
  }
  /** The Teams or Google Chat webhook form (k is the channel); the saved address is never shown again. */
  function chatHTML(k, label, ph) {
    const n = W.ws.notify[k];
    return html`<form class="stack w10i-form" data-form="qws-chat" data-v="${k}" autocomplete="off"><div class="fl-grid"><label>${n.configured ? IT("urlSet", "{name} webhook address (saved; paste to replace)", { name: label }) : IT("url", "{name} webhook address", { name: label })}<input class="ctl" name="url" type="password" placeholder="${ph}" spellcheck="false"></label><label>${IT("time", "Digest time")}<input class="ctl" name="time" type="time" value="${n.time || "08:00"}"></label></div>
      <div class="fl-inline"><label class="switch"><input type="checkbox" name="digest" ${n.digest ? "checked" : ""}><span>${IT("digest", "Daily digest")}</span></label><label class="switch"><input type="checkbox" name="reminders" ${n.reminders ? "checked" : ""}><span>${IT("reminders", "Reminders")}</span></label></div>
      <div class="fl-inline"><button class="btn sm">${IT("save", "Save")}</button>${n.configured ? html`<button type="button" class="btn sm" data-act="qws-chat-test" data-v="${k}">${IT("test", "Post the digest now")}</button><button type="button" class="btn sm" data-act="qws-chat-off" data-v="${k}">${IT("remove", "Remove")}</button>` : ""}${n.lastError ? html`<span class="muted w10i-small">${n.lastError}</span>` : ""}</div></form>`;
  }
  W.wsHTML = () => {
    const intro = html`<p class="muted w10i-small">${IT("help", "Connect your organisation's Microsoft 365 or Google Workspace account to your Trellis Sync server. The server keeps the sign-in, so this works on every device. Setup for the server's owner: docs/integrations/microsoft-365.md and google-workspace.md.")}</p>`;
    if (artifact()) return String(html`${intro}<p class="callout w10i-note">${IT("artifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server.")}</p>`);
    if (!W.ws) return String(html`${intro}<div class="fl-inline"><button type="button" class="btn" data-act="qws-load">${IT("load", "Load from the server")}</button></div>${raw(msgHTML("qws"))}`);
    return String(html`${intro}<h4 class="w10i-h">Microsoft 365</h4>${provHTML("microsoft")}<h4 class="w10i-h">Google Workspace</h4>${provHTML("google")}
      <h4 class="w10i-h">${IT("chatTitle", "Microsoft Teams and Google Chat")}</h4>${chatHTML("teams", "Microsoft Teams", "https://…webhook.office.com/… or a Workflows address")}${chatHTML("gchat", "Google Chat", "https://chat.googleapis.com/v1/spaces/…")}${raw(msgHTML("qws"))}`);
  };
  /** The task menu's Link a cloud file: a OneDrive / SharePoint or Google Drive address, linked to the task by the server. */
  W.wsLink = id => {
    const s = W.ws; const opts = [["microsoft", "OneDrive / SharePoint"], ["google", "Google Drive"]].filter(([p]) => !s || (s[p].connected));
    openModal(String(html`<form data-form="qws-link" class="stack"><h2>${IT("linkTitle", "Link a cloud file")}</h2><label class="lbl">${IT("linkUrl", "The file's address")}<input class="ctl" name="url" type="url" required spellcheck="false"></label><label class="lbl">${IT("linkWhere", "Where it is")}<select class="ctl" name="p">${opts.map(([p, l]) => html`<option value="${p}">${l}</option>`)}</select></label><input type="hidden" name="id" value="${id}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${L("common.cancel")}</button><button class="btn primary">${IT("link", "Link")}</button></div></form>`));
  };
  ACT["form:qws-link"] = async f => {
    try { const r = await api("POST", `/v1/workspace/${f.p.value === "google" ? "google" : "microsoft"}/link`, { url: f.url.value.trim(), taskId: f.id.value }); closeModal(); toast(IT("linked", "Linked {name}. It shows on the task after the next sync.", { name: r.file.name })); }
    catch (e) { toast(errMsg(e)); }
  };
  ACT["qws-load"] = () => run(() => Promise.resolve());
  ACT["qws-connect"] = async el => {
    const p = el.dataset.v; const box = el.closest("[data-qws-f]"); const features = [...box.querySelectorAll("input:checked")].map(i => i.name);
    const tab = window.open("about:blank", "_blank"); // opened during the click, so pop-up blockers allow it
    try { const r = await api("POST", `/v1/workspace/${p}/connect`, { features }); // the server's page asks for r.code, so the person signing in is the one looking at this app (a link passed on connects nothing)
      const msg = r.code ? IT("codeMsg", "Type this code on the sign-in page: {code}. Finish signing in there, then press Load from the server.", { code: r.code }) : IT("connecting", "Finish signing in in the new tab, then press Load from the server."); // no code: a server from before the code
      if (tab) tab.location.href = r.url; else openModal(String(html`<h2>${IT("connect", "Connect {name}", { name: NAME(p) })}</h2><p>${msg}</p><div class="row-btns"><a class="btn primary" href="${r.url}" target="_blank" rel="noopener noreferrer">${IT("codeOpen", "Open the sign-in page")}</a></div>`));
      say("qws", msg, "ok"); W.ws = null; refresh(); }
    catch (e) { if (tab) tab.close(); say("qws", errMsg(e), "err"); }
  };
  ACT["qws-disconnect"] = el => run(() => api("DELETE", "/v1/workspace/" + el.dataset.v), IT("disconnected", "Disconnected."));
  ACT["qws-cal"] = el => run(() => api("PATCH", "/v1/workspace", { microsoft: { calendar: { on: !!el.checked, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "" } } }));
  ACT["qws-cal-sync"] = () => run(() => api("POST", "/v1/workspace/microsoft/calendar/sync"), r => r.error || IT("calDone", "Calendar synced: {c} added, {u} changed, {d} removed.", { c: r.created, u: r.updated + r.updatedTasks, d: r.deleted }));
  ACT["qws-subs"] = () => run(() => api("POST", "/v1/workspace/microsoft/subscriptions"), IT("subsDone", "Push is on."));
  ACT["qws-gmail"] = el => run(() => api("PATCH", "/v1/workspace", { google: { gmail: { on: !!el.checked } } }));
  ACT["qws-gmail-now"] = () => run(() => api("POST", "/v1/workspace/google/gmail/import"), r => r.error || IT("gmailDone", "{n} new tasks from Gmail.", { n: r.imported }));
  ACT["qws-gwatch"] = el => run(async () => { await api("PATCH", "/v1/workspace", { google: { calendarWatch: { on: !!el.checked } } }); return api("POST", "/v1/workspace/google/watch"); });
  ACT["form:qws-chat"] = f => { const k = f.dataset.v; const n = { digest: !!f.digest.checked, reminders: !!f.reminders.checked, time: f.time.value || "08:00" }; const u = f.url.value.trim(); if (u) n.url = u; return run(() => api("PATCH", "/v1/workspace", { notify: { [k]: n } }), IT("saved", "Saved.")); };
  ACT["qws-chat-test"] = el => run(() => api("POST", "/v1/workspace/notify/test", { channel: el.dataset.v }), r => (r.ok ? IT("posted", "Posted ({overdue} overdue, {today} today).", r) : IT("notPosted", "Not posted: {e}", { e: r.error || "?" })));
  ACT["qws-chat-off"] = el => run(() => api("PATCH", "/v1/workspace", { notify: { [el.dataset.v]: { url: "" } } }));
})();
