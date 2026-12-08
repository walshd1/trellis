/* Automation: outgoing webhooks, incoming URLs, Slack digest (prefix w10i). Loads at start-up (index.html). ACT: w10i-hooks-load,
 * form:w10i-hook-add, w10i-hook-del, w10i-hook-test, form:w10i-in-add, w10i-in-del, form:w10i-slack, w10i-slack-now,
 * w10i-slack-off. Registers: SETTINGS_SECTIONS, the Lazy group "slack" (js/integrations/slack.js: reminders, capture, Send to
 * Slack; its Settings section w10i-slack) and a TASK_MENU item (Send to Slack, shown once the server has a Slack webhook); the
 * Lazy group "nextcloud" (js/integrations/nextcloud.js, wave Q; Settings section qnc-nextcloud) and its task menu item.
 * Tests: test/wave10-int.smoke.js, test/d-integrations.smoke.js. */
"use strict";
(function () {
  if (!globalThis.W10IUI) return; // also skips Node (tests, the server vendor)
  const W = W10IUI;
  const { IT, api, artifact, cat, errMsg, msgHTML, refresh, say } = W._h;
  /* ---------------- 3. Automation: webhooks, incoming URLs, Slack digest ---------------- */
  const EV = () => ({ "task.created": IT("evCreated", "Task created"), "task.completed": IT("evCompleted", "Task completed"), "task.updated": IT("evUpdated", "Task changed"), "task.deleted": IT("evDeleted", "Task deleted") });
  /** Load the sync server's outgoing webhooks, incoming URLs and Slack digest settings for Settings → Automation. */
  async function hooksLoad() { W.busy.hooks = true; refresh(); try { W.hooks = await api("GET", "/v1/hooks"); slackFlag(); } catch (e) { W.hooks = null; say("hooks", errMsg(e), "err"); } finally { W.busy.hooks = false; refresh(); } }
  const slackFlag = () => { try { W._h.META().set("w10iSlack", !!(W.hooks && W.hooks.slack && W.hooks.slack.configured)); } catch (e) { /* no meta */ } }; // the task menu's Send to Slack
  const outBody = list => list.map(h => ({ id: h.id, url: h.url, events: h.events, active: h.active, label: h.label }));
  ACT["w10i-hooks-load"] = () => hooksLoad();
  ACT["form:w10i-hook-add"] = async f => {
    const url = f.url.value.trim(); const events = Object.keys(EV()).filter(k => f["ev-" + k] && f["ev-" + k].checked);
    if (!/^https?:\/\//i.test(url)) { say("hooks", IT("hookBadUrl", "Paste the webhook address from Zapier, Make, IFTTT or your own service (https://…)."), "err"); return; }
    if (!events.length) { say("hooks", IT("hookNoEv", "Pick at least one event."), "err"); return; }
    try {
      const cur = (W.hooks && W.hooks.outgoing) || [];
      const r = await api("PATCH", "/v1/hooks", { outgoing: outBody(cur).concat([{ url, events, label: f.label.value.trim() || null }]) });
      const added = r.outgoing.find(h => !cur.some(c => c.id === h.id));
      W.hooks = r; W.newSecret = added && r.secrets ? { id: added.id, secret: r.secrets[added.id] } : null; f.reset();
      say("hooks", IT("hookAdded", "Webhook added. Copy its signing secret now: it is shown only once."), "ok");
    } catch (e) { say("hooks", errMsg(e), "err"); }
  };
  ACT["w10i-hook-del"] = async el => { try { W.hooks = await api("PATCH", "/v1/hooks", { outgoing: outBody(W.hooks.outgoing.filter(h => h.id !== el.dataset.v)) }); W.newSecret = null; say("hooks", IT("hookRemoved", "Webhook removed."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-hook-test"] = async el => { try { const r = await api("POST", "/v1/hooks/test", { id: el.dataset.v }); say("hooks", r.ok ? IT("hookTestOk", "Test event delivered (HTTP {status}).", { status: r.status }) : IT("hookTestFail", "The test event wasn't accepted: {e}", { e: r.error || "HTTP " + r.status }), r.ok ? "ok" : "err"); await hooksLoad(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["form:w10i-in-add"] = async f => { try { const r = await api("POST", "/v1/hooks/incoming", { label: f.label.value.trim() || null }); W.newIncoming = r; f.reset(); await hooksLoad(); say("hooks", IT("inAdded", "Incoming webhook created. Copy the address now: it is shown only once."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-in-del"] = async el => { try { await api("DELETE", "/v1/hooks/incoming/" + encodeURIComponent(el.dataset.v)); W.newIncoming = null; await hooksLoad(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["form:w10i-slack"] = async f => {
    const body = { slack: { digest: !!f.digest.checked, time: f.time.value || "08:00" } }; const u = f.url.value.trim(); if (u) body.slack.url = u;
    try { W.hooks = await api("PATCH", "/v1/hooks", body); slackFlag(); f.url.value = ""; say("hooks", IT("slackSaved", "Slack digest saved."), "ok"); } catch (e) { say("hooks", errMsg(e), "err"); }
  };
  ACT["w10i-slack-now"] = async () => { try { const r = await api("POST", "/v1/hooks/slack/test"); say("hooks", r.ok ? IT("slackSent", "Digest posted to Slack ({overdue} overdue, {today} today).", r) : r.status ? IT("slackFail", "Slack didn't accept the digest (HTTP {status}).", r) : IT("slackUnreach", "The digest wasn't posted: {e}", { e: r.error || "error" }), r.ok ? "ok" : "err"); } catch (e) { say("hooks", errMsg(e), "err"); } };
  ACT["w10i-slack-off"] = async () => { try { W.hooks = await api("PATCH", "/v1/hooks", { slack: { url: "", digest: false } }); slackFlag(); refresh(); } catch (e) { say("hooks", errMsg(e), "err"); } };
  SETTINGS_SECTIONS.push({ id: "w10i-hooks", title: () => IT("hooksTitle", "Automation (Zapier, Make, IFTTT, Slack)"), html: () => {
    const intro = `<p class="muted w10i-small">${esc(IT("hooksHelp", "Your Trellis Sync server can tell other apps when tasks are created, changed or completed (signed webhooks, retried when the other side is down), take new tasks from them through a private address, and post a daily digest to a Slack channel. Recipes: docs/automation.md."))}</p>`;
    if (artifact()) return intro + `<p class="callout w10i-note">${esc(IT("hooksArtifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server. The claude.ai page can't manage it."))}</p>`;
    const h = W.hooks;
    if (!h) return intro + `<div class="fl-inline"><button type="button" class="btn" data-act="w10i-hooks-load" ${W.busy.hooks ? "disabled" : ""}>${esc(IT("hooksLoad", "Load automation settings from the server"))}</button></div>${msgHTML("hooks")}`;
    const evs = EV();
    const secret = W.newSecret ? `<div class="callout w10i-secret"><span>${esc(IT("hookSecret", "Signing secret (shown once):"))}</span> <code class="mono" data-w10i-secret>${esc(W.newSecret.secret)}</code></div>` : "";
    const newIn = W.newIncoming ? `<div class="callout w10i-secret"><span>${esc(IT("inUrl", "New incoming address (shown once):"))}</span> <code class="mono w10i-wrap" data-w10i-inurl>${esc(W.newIncoming.url)}</code></div>` : "";
    return intro + `<h4 class="w10i-h">${esc(IT("hooksOut", "When something happens in Trellis"))}</h4>
      ${(h.outgoing || []).map(x => `<div class="hstack w10i-row" data-w10i-hook="${esc(x.id)}"><span class="w10i-grow mono w10i-wrap">${esc(x.label ? x.label + " · " : "")}${esc(x.url)}</span><span class="muted w10i-small">${esc((x.events || []).map(e => evs[e] || e).join(", "))}${x.lastStatus != null ? " · " + esc(x.lastError ? IT("hookLastErr", "last: {e}", { e: x.lastError }) : IT("hookLastOk", "last: HTTP {s}", { s: x.lastStatus })) : ""}</span><button type="button" class="btn sm" data-act="w10i-hook-test" data-v="${esc(x.id)}">${esc(IT("hookTest", "Send test"))}</button><button type="button" class="btn sm" data-act="w10i-hook-del" data-v="${esc(x.id)}">${esc(IT("remove", "Remove"))}</button></div>`).join("")}${secret}
      <form class="stack w10i-form" data-form="w10i-hook-add" autocomplete="off"><div class="fl-grid"><label>${esc(IT("hookUrl", "Webhook address"))}<input class="ctl" name="url" type="url" placeholder="https://hooks.zapier.com/hooks/catch/…" spellcheck="false"></label><label>${esc(IT("hookLabel", "Name (optional)"))}<input class="ctl" name="label" maxlength="80"></label></div>
        <div class="fl-inline w10i-evs">${Object.entries(evs).map(([k, l]) => `<label class="w10i-ev"><input type="checkbox" name="ev-${k}" ${k !== "task.deleted" ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div>
        <div class="fl-inline"><button class="btn sm">${esc(IT("hookAdd", "Add webhook"))}</button></div></form>
      <h4 class="w10i-h">${esc(IT("hooksIn", "New tasks from other apps"))}</h4>
      ${(h.incoming || []).map(x => `<div class="hstack w10i-row"><span class="w10i-grow">${esc(x.label || IT("inUnnamed", "Incoming webhook"))}</span><span class="muted w10i-small">${esc(String(x.createdAt || "").slice(0, 10))}</span><button type="button" class="btn sm" data-act="w10i-in-del" data-v="${esc(x.id)}">${esc(IT("revoke", "Revoke"))}</button></div>`).join("")}${newIn}
      <form class="fl-inline w10i-form" data-form="w10i-in-add" autocomplete="off"><input class="ctl sm" name="label" placeholder="${esc(IT("inLabelPh", "Name, like Zapier or IFTTT"))}" aria-label="${esc(IT("inLabel", "Incoming webhook name"))}" maxlength="80"><button class="btn sm">${esc(IT("inAdd", "Create incoming address"))}</button></form>
      <p class="muted w10i-small">${esc(IT("inHelp", "Send a POST with JSON fields title (read like Quick add) and, if you like, notes, due (YYYY-MM-DD) and project. IFTTT's value1, value2 and value3 work too."))}</p>
      <h4 class="w10i-h">${esc(IT("slackTitle", "Slack daily digest"))}</h4>
      <form class="stack w10i-form" data-form="w10i-slack" autocomplete="off"><div class="fl-grid"><label>${esc(h.slack && h.slack.configured ? IT("slackUrlSet", "Slack webhook address (saved; paste to replace)") : IT("slackUrl", "Slack incoming-webhook address"))}<input class="ctl" name="url" type="password" placeholder="https://hooks.slack.com/services/…" spellcheck="false"></label><label>${esc(IT("slackTime", "Time"))}<input class="ctl" name="time" type="time" value="${esc((h.slack && h.slack.time) || "08:00")}"></label></div>
        <label class="switch"><input type="checkbox" name="digest" ${h.slack && h.slack.digest ? "checked" : ""}><span>${esc(IT("slackOn", "Post overdue and due-today tasks every day"))}</span></label>
        <div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button>${h.slack && h.slack.configured ? `<button type="button" class="btn sm" data-act="w10i-slack-now">${esc(IT("slackNow", "Post now"))}</button><button type="button" class="btn sm" data-act="w10i-slack-off">${esc(IT("slackRemove", "Remove Slack"))}</button>` : ""}</div></form>
      ${msgHTML("hooks")}`;
  } });
  cat("w10i-hooks", "integrations");
  // Slack beyond the digest: reminders, capture from Slack, Send to Slack (js/integrations/slack.js, loaded on first use)
  Lazy.group("slack", { files: ["js/integrations/slack.js"], area: "integrations", kb: 6 });
  Lazy.settings("slack", { id: "w10i-slack", title: () => IT("slkTitle", "Slack: reminders, capture and sending tasks"), html: () => W.slackHTML() });
  cat("w10i-slack", "integrations");
  // OmniProject, the hub over Jira, ServiceNow, SAP … (js/integrations/omniproject.js + lib/omniproject-source.js, loaded on first use)
  Lazy.group("omniproject", { files: ["lib/omniproject-source.js", "js/integrations/omniproject.js"], area: "integrations", kb: 18 });
  Lazy.settings("omniproject", { id: "omni-hub", title: () => IT("omniTitle", "OmniProject (Jira, ServiceNow, SAP …)"), html: () => W.omniHTML() });
  cat("omni-hub", "integrations");
  // wave Q: Microsoft 365 / Google Workspace through the server (js/integrations/workspace.js, loaded on first use)
  Lazy.group("workspace", { files: ["js/integrations/workspace.js"], area: "integrations", kb: 9 });
  Lazy.settings("workspace", { id: "qws-ws", title: () => LX("qws.title", "Microsoft 365 and Google Workspace"), html: () => W.wsHTML() });
  cat("qws-ws", "integrations");
  TASK_MENU.push({ html: (t, mb) => (!t.deletedAt && W._h.META().get("qwsLink", false) ? mb("qws-link", esc(LX("qws.linkTitle", "Link a cloud file")), "link") : ""), run: (cm, v, ids) => { if (cm !== "qws-link") return false; Lazy.load("workspace").then(() => W.wsLink(ids[0])); return true; } });
  // wave Q: Nextcloud, CalDAV accounts, Talk / Matrix notices (js/integrations/nextcloud.js, loaded on first use)
  Lazy.group("nextcloud", { files: ["js/integrations/nextcloud.js"], area: "integrations", kb: 20 });
  Lazy.settings("nextcloud", { id: "qnc-nextcloud", title: () => LX("qnc.title", "Nextcloud, CalDAV and chat notifications"), html: () => W.qncHTML() });
  cat("qnc-nextcloud", "integrations");
  TASK_MENU.push({ html: (t, mb) => (!t.deletedAt && W._h.META().get("qncFiles", false) ? mb("qnc-file", esc(LX("qnc.linkFile", "Link a Nextcloud file")), "link") : ""),
    run: (cm, v, ids) => { if (cm !== "qnc-file") return false; Lazy.load("nextcloud").then(() => W.qncPick(ids[0])); return true; } });
  TASK_MENU.push({
    html: (t, mb) => (!t.deletedAt && W._h.META().get("w10iSlack", false) ? mb("w10i-slack-send", esc(IT("slkSend", "Send to Slack")), "link") : ""),
    run: (cm, v, ids) => { if (cm !== "w10i-slack-send") return false; Lazy.load("slack").then(() => W.slackSend(ids)); return true; },
  });
})();
