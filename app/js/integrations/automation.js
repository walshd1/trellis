/* Automation and the server integrations' start-up part (prefix w10i). Loads at start-up (index.html). Registers: the Lazy
 * group "w10i-hooks" (js/integrations/automation-settings.js: Settings → Automation, webhooks, incoming URLs and the Slack
 * digest; its handlers through Lazy.act stubs, so a direct ACT call works) and its Settings section, the Lazy group "slack" (js/integrations/slack.js: reminders, capture, Send to
 * Slack; its Settings section w10i-slack) and a TASK_MENU item (Send to Slack, shown once the server has a Slack webhook); the
 * Lazy group "nextcloud" (js/integrations/nextcloud.js, wave Q; Settings section qnc-nextcloud) and its task menu item.
 * Tests: test/wave10-int.smoke.js, test/d-integrations.smoke.js. */
"use strict";
(function () {
  if (!globalThis.W10IUI) return; // also skips Node (tests, the server vendor)
  const W = W10IUI;
  const { IT, cat } = W._h;
  // Settings → Automation (webhooks, incoming URLs, the Slack digest): js/integrations/automation-settings.js, loaded when the
  // section is first drawn
  Lazy.group("w10i-hooks", { files: ["js/integrations/automation-settings.js"], area: "integrations", kb: 9 });
  Lazy.act("w10i-hooks", "w10i-hooks-load", "form:w10i-hook-add", "w10i-hook-del", "w10i-hook-test", "form:w10i-in-add", "w10i-in-del", "form:w10i-slack", "w10i-slack-now", "w10i-slack-off");
  Lazy.settings("w10i-hooks", { id: "w10i-hooks", title: () => IT("hooksTitle", "Automation (Zapier, Make, IFTTT, Slack)") });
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
