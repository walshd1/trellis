/* Fixture for app/test/html-tag.smoke.js (HT-38): js/integrations/omniproject.js exactly as it was before its markup
 * moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and
 * requires the same markup. Never loaded by the app. The original header follows. */
/* OmniProject, the project-tool hub (Jira, ServiceNow, SAP and its other connectors), through the Trellis Sync server
 * (prefix omni, strings omni.*). The Lazy group "omniproject" (registered by js/integrations/automation.js; no Features
 * switch), loaded on first use: its Settings section (omni-hub). Loads lib/omniproject-source.js first (the source on the
 * GX.SOURCES contract), so the app's own source list knows the type too.
 *   - Connect: OmniProject address, an API token (sent once, never read back), who you are there (the assignee name or
 *     e-mail), an optional project filter and write-back; the server checks them against the hub before saving.
 *   - What the hub offers: its connectors and projects (GET /v1/integrations/omniproject/catalogue).
 *   - Sync now, and the refresh address for OmniProject's outbound webhook (shown once; the signing secret is pasted here).
 *   - Notifications: reminders go to the hub's notification ingest, which routes them to Slack, Teams or e-mail; the Slack
 *     webhook under Automation stands in when the hub routes them to no chat.
 * Server side: server/src/int-omniproject.js. Setup: docs/integrations/omniproject.md.
 * ACT handlers: omni-load, form:omni-connect, omni-cat, omni-sync, omni-off, form:omni-notify, omni-ntest, omni-hook, omni-hook-off.
 * Globals on W10IUI: omniHTML. Tests: test/qc-omniproject.smoke.js, server/test/qc-omniproject.test.js. */
"use strict";
(function () {
  if (!globalThis.W10IUI || !W10IUI._h) return;
  const W = W10IUI;
  const { api, artifact, errMsg, msgHTML, refresh, say } = W._h;
  const IT = LXP("omni.");
  const O = W.omni = W.omni || { v: null, cat: null, hookUrl: null, busy: false };
  try { if (globalThis.TrellisOmniSource && GX.SOURCES) TrellisOmniSource.installSources(GX); } catch (e) { /* GX (js/integrations/sources.js) missing: the app's source list just won't offer it */ }
  /** Read the server's OmniProject settings (no token or secret ever comes back). */
  const load = async () => { O.busy = true; refresh(); try { O.v = await api("GET", "/v1/integrations/omniproject"); } catch (e) { O.v = null; say("omni", errMsg(e), "err"); } finally { O.busy = false; refresh(); } };
  const when = ms => (ms ? new Date(ms).toLocaleString() : IT("never", "never"));
  /** The hub's connectors and projects, once listed (after connecting or Show connectors and projects). */
  function catHTML() {
    const c = O.cat; if (!c) return "";
    return `<h4 class="w10i-h">${esc(IT("catTitle", "What your OmniProject offers"))}</h4>
      <p class="muted w10i-small">${esc(IT("catConn", "Connectors: {list}", { list: c.connectors.map(x => `${x.name} (${x.projects})`).join(", ") || "-" }))}</p>
      <ul class="w10i-small" data-omni-projects>${c.projects.slice(0, 50).map(p => `<li><span class="mono">${esc(p.id)}</span> ${esc(p.name)} <span class="muted">${esc(p.via)}</span></li>`).join("")}</ul>`;
  }
  W.omniHTML = () => {
    const intro = `<p class="muted w10i-small">${esc(IT("help", "OmniProject is a hub over your other project tools (Jira, ServiceNow, SAP and more). Connect it once and the work assigned to you there shows up here as linked tasks, with a link back and the tool's name. Trellis keeps only the title, status, due date and link, and refreshes them; nothing else is copied. Setup: docs/integrations/omniproject.md."))}</p>`;
    if (artifact()) return intro + `<p class="callout w10i-note">${esc(IT("artifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server."))}</p>`;
    const v = O.v;
    if (!v) return intro + `<div class="fl-inline"><button type="button" class="btn" data-act="omni-load" ${O.busy ? "disabled" : ""}>${esc(IT("load", "Load OmniProject settings from the server"))}</button></div>${msgHTML("omni")}`;
    const s = v.source; const n = v.notify || {}; const hk = v.webhook || {};
    const connect = `<form class="stack w10i-form" data-form="omni-connect" autocomplete="off"><div class="fl-grid">
        <label>${esc(IT("base", "OmniProject address"))}<input class="ctl" name="baseUrl" type="url" placeholder="https://omniproject.example.org" value="${esc((s && s.baseUrl) || "")}" spellcheck="false"></label>
        <label>${esc(s && s.hasToken ? IT("tokenSet", "API token (saved; paste to replace)") : IT("token", "API token"))}<input class="ctl" name="token" type="password" spellcheck="false" autocomplete="off"></label>
        <label>${esc(IT("user", "You in OmniProject (assignee e-mail or name; several with commas)"))}<input class="ctl" name="user" value="${esc((s && s.user) || "")}" spellcheck="false"></label>
        <label>${esc(IT("projects", "Only these project ids (optional, commas)"))}<input class="ctl" name="projects" value="${esc((s && s.projects) || "")}" spellcheck="false"></label></div>
      <label class="switch"><input type="checkbox" name="includeUnassigned" ${s && s.includeUnassigned ? "checked" : ""}><span>${esc(IT("unassigned", "Also bring in unassigned items"))}</span></label>
      <label class="switch"><input type="checkbox" name="writeBack" ${s && s.writeBack ? "checked" : ""}><span>${esc(IT("writeBack", "Completing the task closes it there (needs write access in OmniProject)"))}</span></label>
      <div class="fl-inline"><button class="btn sm">${esc(s ? IT("save", "Save") : IT("connect", "Connect"))}</button>${s ? `<button type="button" class="btn sm" data-act="omni-cat">${esc(IT("catBtn", "Show connectors and projects"))}</button><button type="button" class="btn sm" data-act="omni-sync">${esc(IT("sync", "Sync now"))}</button><button type="button" class="btn sm" data-act="omni-off">${esc(IT("off", "Disconnect"))}</button>` : ""}</div></form>`;
    const status = s ? `<p class="muted w10i-small" data-omni-status>${esc(IT("last", "Last sync: {t}", { t: when(s.lastSync) }))}${s.lastError ? " · " + esc(s.lastError) : ""}</p>` : "";
    const notify = s ? `<h4 class="w10i-h">${esc(IT("nTitle", "Notifications through OmniProject"))}</h4>
      <form class="stack w10i-form" data-form="omni-notify" autocomplete="off"><div class="fl-grid">
        <label>${esc(n.hasSecret ? IT("nSecretSet", "Ingest secret (saved; paste to replace)") : IT("nSecret", "OmniProject's ingest secret (NOTIFY_INGEST_SECRET)"))}<input class="ctl" name="secret" type="password" spellcheck="false" autocomplete="off"></label>
        <label>${esc(IT("nKind", "Kind (decides OmniProject's route: mention goes to e-mail and chat)"))}<input class="ctl" name="kind" value="${esc(n.kind || "mention")}" spellcheck="false"></label>
        <label>${esc(IT("nTarget", "Your e-mail in OmniProject (optional)"))}<input class="ctl" name="target" type="email" value="${esc(n.target || "")}"></label></div>
      <label class="switch"><input type="checkbox" name="on" ${n.on ? "checked" : ""}><span>${esc(IT("nOn", "Send reminders to OmniProject when they come due"))}</span></label>
      <label class="switch"><input type="checkbox" name="fallbackSlack" ${n.fallbackSlack !== false ? "checked" : ""}><span>${esc(IT("nFallback", "Post to the Slack webhook under Automation when OmniProject sends it to no chat"))}</span></label>
      <div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button>${n.hasSecret ? `<button type="button" class="btn sm" data-act="omni-ntest">${esc(IT("nTest", "Send a test"))}</button>` : ""}</div></form>
      ${n.lastAt ? `<p class="muted w10i-small">${esc(IT("nLast", "Last sent: {t} ({via})", { t: when(n.lastAt), via: n.lastVia || "-" }))}${n.lastError ? " · " + esc(n.lastError) : ""}</p>` : ""}
      <h4 class="w10i-h">${esc(IT("hTitle", "Refresh when OmniProject says something changed"))}</h4>
      <p class="muted w10i-small">${esc(IT("hHelp", "Ask your OmniProject admin to add a webhook to this address for the notification event, then paste the signing secret OmniProject shows here. Without it, Trellis refreshes on the automatic sync interval for task sources."))}</p>
      ${O.hookUrl ? `<div class="callout w10i-secret"><span>${esc(IT("hUrl", "Webhook address (shown once):"))}</span> <code class="mono w10i-wrap" data-omni-hook>${esc(O.hookUrl)}</code></div>` : ""}
      <form class="fl-inline w10i-form" data-form="omni-hook" autocomplete="off"><input class="ctl sm" name="secret" type="password" placeholder="${esc(hk.hasSecret ? IT("hSecretSet", "Signing secret (saved)") : IT("hSecret", "Signing secret"))}" aria-label="${esc(IT("hSecret", "Signing secret"))}"><button class="btn sm">${esc(hk.address ? IT("hSave", "Save secret") : IT("hMake", "Create the address and save"))}</button>${hk.address ? `<button type="button" class="btn sm" data-act="omni-hook-off">${esc(IT("hOff", "Revoke address"))}</button>` : ""}</form>` : "";
    return intro + connect + status + catHTML() + notify + msgHTML("omni");
  };
  const run = async (fn, okMsg) => { try { await fn(); if (okMsg) say("omni", okMsg, "ok"); } catch (e) { say("omni", errMsg(e), "err"); } refresh(); };
  ACT["omni-load"] = () => load();
  ACT["form:omni-connect"] = f => run(async () => {
    const body = { baseUrl: f.baseUrl.value.trim(), user: f.user.value.trim(), projects: f.projects.value.trim(), includeUnassigned: !!f.includeUnassigned.checked, writeBack: !!f.writeBack.checked };
    if (f.token.value.trim()) body.token = f.token.value.trim();
    const r = await api("POST", "/v1/integrations/omniproject/connect", body); O.cat = r.catalogue || null; delete r.catalogue; O.v = r; f.token.value = "";
  }, IT("connected", "Connected. Sync now, or wait for the automatic sync interval for task sources."));
  ACT["omni-cat"] = () => run(async () => { O.cat = await api("GET", "/v1/integrations/omniproject/catalogue"); });
  ACT["omni-sync"] = () => run(async () => { const r = await api("POST", "/v1/integrations/omniproject/sync", {}); const x = (r.results || [])[0] || {}; if (x.error) throw { message: x.error }; O.v = await api("GET", "/v1/integrations/omniproject"); say("omni", IT("synced", "Synced: {c} new, {u} changed, {d} completed.", { c: x.created || 0, u: x.updated || 0, d: x.completed || 0 }), "ok"); });
  ACT["omni-off"] = () => run(async () => { O.v = await api("DELETE", "/v1/integrations/omniproject/connect"); O.cat = null; O.hookUrl = null; }, IT("offDone", "Disconnected. Linked tasks stay in Trellis; the token and secrets were deleted from the server."));
  ACT["form:omni-notify"] = f => run(async () => {
    const nb = { kind: f.kind.value.trim() || "mention", target: f.target.value.trim(), fallbackSlack: !!f.fallbackSlack.checked, on: !!f.on.checked };
    if (f.secret.value.trim()) nb.secret = f.secret.value.trim();
    O.v = await api("PATCH", "/v1/integrations/omniproject", { notify: nb }); f.secret.value = "";
  }, IT("saved", "Saved."));
  ACT["omni-ntest"] = () => run(async () => { const r = await api("POST", "/v1/integrations/omniproject/notify/test"); if (!r.ok) throw { message: r.error || IT("nTestFail", "Nothing was delivered.") }; say("omni", IT("nTestOk", "Test sent ({via}).", { via: r.via }), "ok"); });
  ACT["form:omni-hook"] = f => run(async () => {
    const secret = f.secret.value.trim();
    if (secret) await api("PATCH", "/v1/integrations/omniproject", { webhookSecret: secret });
    if (!O.v.webhook.address) O.hookUrl = (await api("POST", "/v1/integrations/omniproject/webhook")).url;
    O.v = await api("GET", "/v1/integrations/omniproject"); f.secret.value = "";
  }, IT("hSaved", "Saved. Copy the address now if it is shown: it is shown only once."));
  ACT["omni-hook-off"] = () => run(async () => { await api("DELETE", "/v1/integrations/omniproject/webhook"); O.hookUrl = null; O.v = await api("GET", "/v1/integrations/omniproject"); });
})();
