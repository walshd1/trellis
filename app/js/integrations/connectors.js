/* Connectors at start-up: the "connectors" Lazy group (Jira through the viewer's Atlassian connector, OpenProject CSV,
 * OmniFocus CSV / JSON and OmniPlan CSV, all in js/integrations/jira-omni.js, global Integrations) and what must be in place
 * before it loads, at the position the whole file used to hold in index.html so registry order is unchanged.
 * Registers: ROUTES "jira" (the page's title and its Import & export action), BODY "jira" and ACT "integrations" (Lazy stubs),
 * NAV_EXTRA Jira (hidden while the group is off), Hooks "task:complete" / "task:completed" (completing a Jira-linked task offers
 * to close the issue: the offer itself is Integrations.offerClose), Hooks "route:change" (Settings → Integrations loads the
 * group, for js/review/flows.js's Integrations section), and the global integrationDrawerHTML(t) that js/tasks/drawer.js calls.
 * Settings → Choose how Trellis works → Features → Jira and Omni apps (featConnectors, on by default): on, the group loads on
 * first use (the Jira page, Settings → Integrations, a Jira-linked task's drawer, Import & export); off, nothing loads (a linked
 * task's data still syncs, exports and backs up). Node: requiring this file gives jira-omni.js's module
 * (test/integrations.test.js tests its pure part). Tests: test/integrations.smoke.js, test/features.smoke.js FT-xx.
 * CONTRACT.md section 5 "Lazy groups". */
"use strict";
/** Globals this file defines for the other scripts (app/types/globals.d.ts reads them from here):
 * @typedef {{ integrationDrawerHTML: typeof integrationDrawerHTML }} Globals */
if (!globalThis.window) module.exports = require("./jira-omni.js");
else {
  Lazy.group("connectors", { files: ["js/integrations/jira-omni.js"], needs: ["importers"], key: "featConnectors", kb: 86, area: "integrations",
    label: () => LX("lzf.conn", "Jira and Omni apps"), help: () => LX("lzf.connH", "Sync with Jira, and import or export OpenProject, OmniFocus and OmniPlan files.") });
  ROUTES.push(route => route === "jira" ? { kind: "jira", title: "Jira", sub: I7s("Pull your Jira issues into Trellis and send updates back."), noQuickAdd: true, actions: `<button class="btn" data-act="integrations">${ic("archive")}Import &amp; export</button>` } : null);
  Lazy.body("connectors", "jira");
  Lazy.act("connectors", "integrations");
  Lazy.nav("connectors", { group: "more", route: "jira", label: "Jira", icon: "link" });
  Hooks.on("task:complete", c => { const before = S.tasks[c.id]; c.jiraWasOpen = before && !isDoneStatus(before); });
  Hooks.on("task:completed", c => { const t = S.tasks[c.id]; if (c.jiraWasOpen && t && t.ext && t.ext.system === "jira" && Lazy.on("connectors")) Lazy.use("connectors", () => Integrations.offerClose(c)); });
  /** Settings → Integrations (route settings/integrations) shows the group's section: load it there while the feature is on.
   *  Only that page: a load elsewhere would redraw Settings under a form being filled in (a picked import file). */
  const onSettings = r => { if (r === "settings/integrations" && Lazy.on("connectors")) Lazy.load("connectors").catch(() => {}); };
  Hooks.on("route:change", ({ to }) => onSettings(to));
  whenReady(() => onSettings(S.route));
}
/** The task drawer's Jira section (js/tasks/drawer.js): Integrations.drawerSection once the group is loaded; before that "",
 *  and a Jira-linked task, or any task once Jira is connected, loads the group (while it is on) and redraws the drawer. */
function integrationDrawerHTML(t) {
  if (Lazy.loaded("connectors")) return Integrations.drawerSection(t);
  if (t && ((t.ext && t.ext.system === "jira") || (S.settings.jira && S.settings.jira.cloudId)) && Lazy.on("connectors")) Lazy.use("connectors", () => renderDrawer());
  return "";
}
