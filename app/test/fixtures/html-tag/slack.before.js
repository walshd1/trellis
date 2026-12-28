/* Fixture for app/test/html-tag.smoke.js (HT-60): js/integrations/slack.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Slack beyond the daily digest, through the Trellis Sync server (prefix w10i, strings w10i.slk*). The Lazy group "slack"
 * (registered by js/integrations/automation.js; no Features switch), loaded on first use: its Settings section (w10i-slack) or
 * the task menu's Send to Slack. Secrets stay on the server: the incoming-webhook address and the Slack app's signing secret are
 * sent once and never read back (server/src/w10-int.js).
 *   - Reminders: the server posts each reminder to the Slack channel when it comes due (the same times as e-mail reminders).
 *   - Send to Slack: the task menu posts the chosen tasks (this device renders them, so encrypted accounts work too).
 *   - Capture: a Slack app's slash command and message action post to a secret server address; the server checks Slack's
 *     request signature and adds an Inbox task. Setup: docs/automation.md "Slack".
 * ACT handlers: w10i-slk-load, w10i-slk-rem, form:w10i-slk-cap, w10i-slk-cap-off. Globals on W10IUI: slackHTML, slackSend.
 * Tests: test/d-integrations.smoke.js (DI-S05, DI-S06), server/test/d-integrations.test.js (DIS-02). */
"use strict";
(function () {
  if (!globalThis.W10IUI || !W10IUI._h) return;
  const W = W10IUI;
  const { IT, META, api, artifact, errMsg, msgHTML, refresh, say } = W._h;
  const slack = () => (W.hooks && W.hooks.slack) || null;
  /** Remember on this device whether the server has a Slack webhook (the task menu shows Send to Slack only then). */
  const flag = () => { try { META().set("w10iSlack", !!(slack() && slack().configured)); } catch (e) { /* no meta: the menu item stays hidden */ } };
  /** Reload the server's hook settings after a change (keeps W.hooks and the device flag current). */
  const reload = async () => { W.hooks = await api("GET", "/v1/hooks"); flag(); refresh(); };
  /** The Settings section: reminders switch, the task menu note, and the capture setup (signing secret, secret address). */
  W.slackHTML = () => {
    const intro = `<p class="muted w10i-small">${esc(IT("slkHelp", "With a Slack incoming webhook saved under Automation, your Trellis Sync server can also post reminders when they come due, and the task menu can send tasks to the channel. A Slack app of your own can add tasks from Slack with a slash command or a message action. Setup: docs/automation.md."))}</p>`;
    if (artifact()) return intro + `<p class="callout w10i-note">${esc(IT("hooksArtifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server. The claude.ai page can't manage it."))}</p>`;
    const s = slack();
    if (!W.hooks) return intro + `<div class="fl-inline"><button type="button" class="btn" data-act="w10i-slk-load" ${W.busy.hooks ? "disabled" : ""}>${esc(IT("hooksLoad", "Load automation settings from the server"))}</button></div>${msgHTML("slk")}`;
    flag();
    const url = W.slackCapUrl ? `<div class="callout w10i-secret"><span>${esc(IT("slkCapUrl", "Request URL for your Slack app (shown once):"))}</span> <code class="mono w10i-wrap" data-w10i-slkurl>${esc(W.slackCapUrl)}</code></div>` : "";
    return intro + (s && s.configured ? `<label class="switch"><input type="checkbox" data-act-change="w10i-slk-rem" ${s.reminders ? "checked" : ""}><span>${esc(IT("slkRem", "Post reminders to Slack when they come due"))}</span></label>
      <p class="muted w10i-small">${esc(IT("slkSendHelp", "Send to Slack is in each task's menu (right-click or ⋯)."))}</p>` : `<p class="muted w10i-small">${esc(IT("slkNoHook", "Save a Slack incoming-webhook address under Automation first to post reminders and send tasks."))}</p>`)
      + `<h4 class="w10i-h">${esc(IT("slkCapTitle", "Add tasks from Slack"))}</h4>
      <form class="stack w10i-form" data-form="w10i-slk-cap" autocomplete="off"><div class="fl-grid"><label>${esc(s && s.capture ? IT("slkSecretSet", "Signing secret (saved; paste to replace)") : IT("slkSecret", "Your Slack app's signing secret"))}<input class="ctl" name="secret" type="password" spellcheck="false" autocomplete="off"></label></div>
        <div class="fl-inline"><button class="btn sm">${esc(IT("slkCapMake", "Save and create the request URL"))}</button>${s && s.capture ? `<button type="button" class="btn sm" data-act="w10i-slk-cap-off">${esc(IT("slkCapOff", "Turn off capture"))}</button>` : ""}</div></form>${url}
      <p class="muted w10i-small">${esc(IT("slkCapHelp", "In your Slack app, use the request URL for a slash command (for example /trellis, read like Quick add) and under Interactivity for a message shortcut (the message becomes an Inbox task). Requests without Slack's valid signature are refused."))}</p>${msgHTML("slk")}`;
  };
  /** Post tasks ids to the server's Slack webhook, rendered here (title, project, due, the start of the notes). */
  W.slackSend = async ids => {
    const tasks = (ids || []).map(id => S.tasks[id]).filter(t => t && !t.deletedAt).slice(0, 20).map(t => ({ id: t.id, title: t.title, project: t.projectId && S.projects[t.projectId] ? S.projects[t.projectId].name : undefined, due: t.due || undefined, notes: String(t.notes || "").slice(0, 600) || undefined }));
    if (!tasks.length) return;
    try { const r = await api("POST", "/v1/hooks/slack/send", { tasks }); toast(r.ok ? IT("slkSent", "Sent to Slack.") : IT("slkFail", "Slack didn't accept it ({e}).", { e: r.error || "HTTP " + r.status })); }
    catch (e) { toast(errMsg(e)); }
  };
  ACT["w10i-slk-load"] = async () => { try { await reload(); } catch (e) { say("slk", errMsg(e), "err"); } };
  ACT["w10i-slk-rem"] = async el => { try { W.hooks = await api("PATCH", "/v1/hooks", { slack: { reminders: !!el.checked } }); flag(); say("slk", IT("slkSaved", "Saved."), "ok"); } catch (e) { say("slk", errMsg(e), "err"); } };
  ACT["form:w10i-slk-cap"] = async f => {
    const secret = f.secret.value.trim(); const s = slack();
    if (!secret && !(s && s.capture)) { say("slk", IT("slkNeedSecret", "Paste the signing secret from your Slack app (Basic Information → App Credentials)."), "err"); return; }
    try { if (secret) await api("PATCH", "/v1/hooks", { slack: { signingSecret: secret } }); W.slackCapUrl = (await api("POST", "/v1/hooks/slack/capture")).url; f.reset(); await reload(); say("slk", IT("slkCapMade", "Capture is on. Copy the request URL now: it is shown only once."), "ok"); }
    catch (e) { say("slk", errMsg(e), "err"); }
  };
  ACT["w10i-slk-cap-off"] = async () => { try { await api("DELETE", "/v1/hooks/slack/capture"); await api("PATCH", "/v1/hooks", { slack: { signingSecret: "" } }); W.slackCapUrl = null; await reload(); } catch (e) { say("slk", errMsg(e), "err"); } };
})();
