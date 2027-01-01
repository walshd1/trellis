/* Features: optional Lazy groups switched in Settings → Choose how Trellis works → Features (js/core/ui-base.js Lazy,
 * js/settings/choices.js rows F-<group>; CONTRACT.md section 5 "Lazy groups"), ids FT-xx. A profile with the features off
 * requests none of their files; turning one on loads it without a reload; every group's `when` is covered; presets switch
 * groups; the feature keys survive a settings file round trip. Run: node app/test/features.smoke.js (ONLY=FT-03 runs one) */
"use strict";
const { browserType: chromium, onLoad, appPath, bundled, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
/* The files of each group, and the global each one defines once loaded */
const GROUPS = {
  office: { files: ["lib/docmodel.js", "lib/odf.js", "lib/ooxml.js", "js/notes/office-export.js"], global: "OfficeExport", key: "featOffice" },
  taskwarrior: { files: ["js/taskwarrior/reports-ui.js", "js/taskwarrior/timers-and-stats-ui.js", "js/taskwarrior/shortcuts.js"], global: "TWRUI", key: "featTaskwarrior" },
  zettelkasten: { files: ["js/notes/zettel-more-ui.js"], key: "featZettelkasten" },
  activity: { files: ["js/projects/activity-log-ui.js"], key: "featActivity" },
  places: { files: ["js/projects/places.js"], key: "featPlaces" }, // off by default (G14; test/places.smoke.js)
  gallery: { files: ["js/tasks/template-gallery.js", "js/tasks/template-gallery-categories.js"], global: "galleryHTML", key: "featGallery" },
  reports: { files: ["js/views/reports.js"], key: "featReports" },
  whiteboard: { files: ["lib/edgeless-model.js", "lib/edgeless-geom.js", "js/whiteboard/edgeless.js", "js/whiteboard/edgeless-geometry.js", "js/whiteboard/edgeless-render.js", "js/whiteboard/edgeless-inspector.js",
    "js/whiteboard/edgeless-input.js", "js/whiteboard/edgeless-elements.js", "js/whiteboard/edgeless-arrange.js", "js/whiteboard/edgeless-notes.js", "js/whiteboard/edgeless-mindmap.js",
    "js/whiteboard/edgeless-present.js", "js/whiteboard/edgeless-export.js", "js/whiteboard/edgeless-templates.js", "js/whiteboard/edgeless-frame-pictures.js", "js/whiteboard/edgeless-note-order.js",
    "js/whiteboard/edgeless-embeds.js", "js/whiteboard/edgeless-quick-connect.js"], global: "TrellisEdgelessGeom", key: "featWhiteboard" },
  connectors: { files: ["js/integrations/jira-omni.js"], global: "Integrations", key: "featConnectors" },
  obsidian: { files: ["js/integrations/obsidian-watch.js"], key: "featObsidian" },
  calsync: { files: ["js/integrations/sources-cal.js", "js/calendar/google-calendar.js", "js/calendar/two-way-sync.js"], key: "featCalSync" },
  planehome: { files: ["js/plane/home-ui.js", "js/plane/home-widgets.js"], key: "featPlaneHome" },
  importers: { files: ["js/taskwarrior/tw-format.js", "js/io/import-read.js", "js/io/import-plan.js", "js/io/importers.js", "js/io/importers-more.js", "js/io/clickup-csv.js", "js/io/import-preview.js", "js/io/export-formats.js"], global: "IOX", key: "featImporters" },
  history: { files: ["js/notes/docs-history-ui.js"], key: "featDocsHistory" },
  publish: { files: ["lib/doc-render.js", "js/notes/docs-publish-ui.js", "js/notes/docs-publish-tree.js"], global: "TrellisDocRender", key: "featPublish" },
  comments: { files: ["js/notes/docs-comments-ui.js"], key: "featDocComments" },
  docsai: { files: ["js/notes/docs-ai-ui.js"], key: "featDocsAI" },
  docsorg: { files: ["js/notes/docs-org-ui.js"] },
  timetracking: { files: ["js/tasks/time-tracking-ui.js", "js/tasks/billable.js"], key: "featTimeTracking" },
  plugins: { files: ["js/integrations/plugin-runner.js", "js/integrations/plugins-api.js", "js/integrations/plugin-api-folders.js", "js/integrations/plugin-commands.js", "js/integrations/plugin-objects.js", "js/integrations/plugin-packages.js"], global: "OrgPlugins", key: "featPlugins" }, // test/plugins-switch.smoke.js DPL-xx
  ai: { files: ["js/ai/speech-and-suggestions.js", "js/ai/dictation.js", "js/ai/ai-writer.js", "js/ai/copilot.js", "js/ai/ramble.js", "js/ai/chat.js", "js/ai/voice-capture.js"], key: "featAI" }, // Features → AI (js/settings/ai-switch.js; test/ai-switch.smoke.js)
  filterbuilder: { files: ["js/views/filter-builder.js", "js/views/view-subs.js"], always: true }, // no switch: part of the saved filter dialog
  database: { files: ["js/projects/database-ui.js", "js/projects/database-calendar.js", "js/projects/form-logic.js", "js/projects/formula.js", "js/projects/prop-types-more.js"], always: true }, // no switch: the database views (Tier 2)
  editor: { files: ["js/notes/editor-caret.js", "js/notes/editor.js", "js/notes/editor-tables.js", "js/notes/pages-view.js", "js/notes/wikilinks.js", "js/notes/zettel-note-tools.js", "js/notes/docs-blocksel.js", "js/notes/docs-views.js", "js/notes/docs-code-blocks.js", "js/notes/page-verify.js", "js/notes/page-hover.js", "js/notes/search-scope.js", "js/notes/page-marks.js", "js/notes/page-archive.js", "js/notes/page-present.js", "js/notes/page-buttons.js", "js/notes/page-readtime.js", "js/notes/page-folds.js", "js/notes/page-links.js", "js/notes/page-bookmarks.js", "js/notes/page-news.js", "js/notes/page-suggest.js", "js/notes/page-langs.js", "js/notes/page-mail.js", "js/notes/wiki-extras.js"], always: true }, // no switch: the block editor's editing part, wiki links, slip-box note tools, block selection, docs views and code-block tools
  zkview: { files: ["js/notes/zettel-views.js"], always: true }, // no switch: the slip-box views (js/notes/zettel.js, notes start-up split; at boot while Zettelkasten mode is on, else on first use)
  cite: { files: ["js/notes/citations-core.js", "js/notes/citations.js", "js/notes/csl.js", "js/io/pdf-writer.js", "js/notes/citation-styles.js"], always: true }, // no switch: citations (js/notes/search.js; at boot once the bibliography has references)
  clarify: { files: ["js/review/clarify.js"], always: true }, // no switch: Clarify (process inbox) (js/review/flows.js)
  review: { files: ["js/review/review-wizard.js"], always: true }, // no switch: Weekly / Daily Review and the review overview (js/review/flows.js)
  sweep: { files: ["js/review/mind-sweep.js"], always: true }, // no switch: Mind Sweep and Paste list (js/review/flows.js)
  agendas: { files: ["js/review/agenda-core.js", "js/review/agendas.js"], always: true }, // no switch: the agenda builder (js/review/flows.js; on first use or when idle)
  hostlock: { files: ["js/security/host-lock.js"], always: true }, // its own switch is settings.hostLock (test/host-lock.smoke.js)
  cues: { files: ["js/review/cue-card.js"], always: true }, // no switch: the card of the next two, loaded before them
  checkins: { files: ["js/review/checkin-core.js", "js/review/checkins.js", "js/review/checkin-desktop.js"], always: true }, // its own switch is settings.checkinMode (test/checkins.smoke.js)
  rewards: { files: ["js/review/rewards-core.js", "js/review/rewards.js"], always: true }, // on while settings.rewardMode is (test/rewards.smoke.js)
  coach: { files: ["js/review/coach-core.js", "js/review/coach.js"], always: true }, // the Coach page; its own switch is settings.coachMode (test/coach.smoke.js)
  flowsdata: { files: ["js/review/flows-data.js"], always: true }, // no switch: Settings → Data's export, restore and import plans (js/review/flows.js)
  settingspage: { files: ["js/settings/settings-page.js", "js/io/import-settings.js"], always: true }, // no switch: the Settings page, moved out of start-up (js/review/flows.js)
  calendar: { files: ["js/calendar/calendar-page.js", "js/calendar/lunar-festivals.js", "js/calendar/holidays.js", "js/calendar/week-numbers.js", "js/calendar/subscriptions-ui.js", "js/calendar/external-calendars-ui.js"], always: true }, // no switch: the calendar page, its decorations and Settings UI (js/calendar/calendar.js)
  "io-backup": { files: ["js/io/backups-settings.js"], always: true }, // no switch: Settings → Automatic backups, loaded when the section is first drawn or one of its actions runs (js/io/backups.js)
  "w5b-imp": { files: ["js/io/sign-in-import-settings.js"], always: true }, // no switch: Settings → Import by signing in, loaded when the section is first drawn or one of its actions runs (js/io/sign-in-import.js)
  "mg-settings": { files: ["js/io/recovery-settings.js"], always: true }, // no switch: Settings → Debug log and Recovery snapshots, loaded when the section is first drawn or one of its actions runs (js/io/recovery-snapshots.js)
  "ox-hol": { files: ["js/calendar/holiday-settings.js"], always: true }, // no switch: Settings → Holidays and workdays, loaded when the section is first drawn or one of its actions runs (js/calendar/holiday-repeats.js)
  "w10i-push": { files: ["js/platform/web-push-section.js"], always: true }, // no switch: Settings → Notifications with Trellis closed, loaded when the section is first drawn or one of its actions runs (js/platform/web-push-settings.js)
  "zk-settings": { files: ["js/notes/zettel-settings.js"], always: true }, // no switch: Settings → Zettelkasten, loaded when the section is first drawn or one of its actions runs (js/notes/zettel.js)
  "w10u-display": { files: ["js/settings/date-display-section.js"], always: true }, // no switch: Settings → Appearance → Time format and task rows, loaded when the section is first drawn or one of its actions runs (js/settings/date-display.js)
  "tt-pomo": { files: ["js/tasks/pomodoro-options-section.js"], always: true }, // no switch: Settings → Focus → Pomodoro, loaded when the section is first drawn or one of its actions runs (js/tasks/pomodoro-options.js)
  "fx-url": { files: ["js/core/url-scheme-section.js"], always: true }, // no switch: Settings → URL scheme, loaded when the section is first drawn or one of its actions runs (js/core/url-scheme.js)
  "w5b-bm": { files: ["js/projects/bookmark-run.js", "js/projects/bookmark-link.js"], always: true }, // no switch: a file or command bookmark, loaded on the first click (js/projects/bookmarks.js)
  "w5b-bg": { files: ["js/tasks/rich-notes-section.js"], always: true }, // no switch: Settings → Background sync of rich notes, loaded when the section is first drawn or one of its actions runs (js/tasks/rich-notes.js)
  "vx-track": { files: ["js/views/focus-page-section.js"], always: true }, // no switch: Settings → Focus → Tracking, loaded when the section is first drawn or one of its actions runs (js/views/focus-page.js)
  "w11x-rot": { files: ["js/sync/sync-safety-section.js"], always: true }, // no switch: Settings → Sync → Key rotation, loaded when the section is first drawn or one of its actions runs (js/sync/sync-safety.js)
  "w10d-daterem": { files: ["js/tasks/date-only-reminders-section.js"], always: true }, // no switch: Settings → Reminders → Date-only reminders, loaded when the section is first drawn or one of its actions runs (js/tasks/date-only-reminders.js)
  "plr-notif": { files: ["js/plane/required-and-updates-section.js"], always: true }, // no switch: Settings → Notifications of project updates, loaded when the section is first drawn or one of its actions runs (js/plane/required-and-updates.js)
  "w5b-wl": { files: ["js/integrations/issue-sources-section.js"], always: true }, // no switch: Settings → Integrations → Worklogs, loaded when the section is first drawn or one of its actions runs (js/integrations/issue-sources.js)
  "tt-lists": { files: ["js/settings/smart-lists-and-completion-section.js"], always: true }, // no switch: Settings → Smart lists, loaded when the section is first drawn or one of its actions runs (js/settings/smart-lists-and-completion.js)
  "w5b-wssync": { files: ["js/projects/workspace-isolation-section.js"], always: true }, // no switch: Settings → Data → Workspace sync, loaded when the section is first drawn or one of its actions runs (js/projects/workspace-isolation.js)
  "vx-badge": { files: ["js/views/logbook-and-badge-section.js"], always: true }, // no switch: Settings → Appearance → Badge, loaded when the section is first drawn or one of its actions runs (js/views/logbook-and-badge.js)
  "fd-play": { files: ["js/tasks/play-button-section.js"], always: true }, // no switch: Settings → Focus → Play button, loaded when the section is first drawn or one of its actions runs (js/tasks/play-button.js)
  "ox-sync": { files: ["js/sync/settings-sync-groups-section.js"], always: true }, // no switch: Settings → Sync → Settings that sync, loaded when the section is first drawn or one of its actions runs (js/sync/settings-sync-groups.js)
  "tw2": { files: ["js/taskwarrior/virtual-tags-and-timers-section.js"], always: true }, // no switch: Settings → Taskwarrior, loaded when the section is first drawn or one of its actions runs (js/taskwarrior/virtual-tags-and-timers.js)
  "w10d-push": { files: ["js/sync/live-push-section.js"], always: true }, // no switch: Settings → Sync → Live push, loaded when the section is first drawn or one of its actions runs (js/sync/live-push.js)
  "w11n": { files: ["js/notes/templates-and-daily-ui-section.js"], always: true }, // no switch: Settings → Notes → Templates and daily notes, loaded when the section is first drawn or one of its actions runs (js/notes/templates-and-daily-ui.js)
  "twa": { files: ["js/taskwarrior/taskwarrior-section.js"], always: true }, // no switch: Settings → Data → Taskwarrior, loaded when the section is first drawn or one of its actions runs (js/taskwarrior/taskwarrior.js)
  "dxr-editor": { files: ["js/notes/docs-png-export-section.js"], always: true }, // no switch: Settings → Notes → Editor, loaded when the section is first drawn or one of its actions runs (js/notes/docs-png-export.js)
  "fd-dates": { files: ["js/tasks/due-soon-section.js"], always: true }, // no switch: Settings → Overdue and due soon, loaded when the section is first drawn or one of its actions runs (js/tasks/due-soon.js)
  "vx-logbook": { files: ["js/views/logbook-section.js"], always: true }, // no switch: Settings → Logbook, loaded when the section is first drawn or one of its actions runs (js/views/logbook-and-badge.js)
  "w5b-sandbox": { files: ["js/core/sandbox-section.js"], always: true }, // no switch: Settings → Sandbox (sample data), loaded when the section is first drawn or one of its actions runs (js/core/sandbox.js)
  "ox-forecast": { files: ["js/projects/tags-section.js"], always: true }, // no switch: Settings → Forecast tag, loaded when the section is first drawn or one of its actions runs (js/projects/tags.js)
  "w9u-thkeys": { files: ["js/settings/things-keys-section.js"], always: true }, // no switch: Settings → Things keys in a browser, loaded when the section is first drawn or one of its actions runs (js/settings/things-keys.js)
  "w5u-lists": { files: ["js/settings/adding-and-planning-section.js"], always: true }, // no switch: Settings → Adding and planning, loaded when the section is first drawn or one of its actions runs (js/settings/adding-and-planning.js)
  "spv-add": { files: ["js/settings/add-and-reminder-options-section.js"], always: true }, // no switch: Settings → Adding tasks, loaded when the section is first drawn or one of its actions runs (js/settings/add-and-reminder-options.js)
  "datefmt": { files: ["js/views/date-format-section.js"], always: true }, // no switch: Settings → Date format, loaded when the section is first drawn or one of its actions runs (js/views/view-options.js)
  "w10i-hooks": { files: ["js/integrations/automation-settings.js"], always: true }, // no switch: Settings → Automation, loaded when the section is first drawn (js/integrations/automation.js)
  slack: { files: ["js/integrations/slack.js"], always: true }, // no switch: Slack reminders, capture and Send to Slack (js/integrations/automation.js)
  omniproject: { files: ["lib/omniproject-source.js", "js/integrations/omniproject.js"], always: true }, // no switch: Settings → OmniProject (js/integrations/automation.js)
  workspace: { files: ["js/integrations/workspace.js"], always: true }, // no switch: Microsoft 365 / Google Workspace through the server (js/integrations/automation.js)
  nextcloud: { files: ["js/integrations/nextcloud.js"], always: true }, // no switch: Nextcloud / CalDAV accounts, Talk and Matrix notices (js/integrations/automation.js)
  "w5d-mail": { files: ["js/tasks/email-reminders-ui.js"], always: true }, // no switch: Settings → E-mail notifications (js/tasks/email-reminders.js; loaded on first use)
  tabs: { files: ["js/core/tab-writer.js"], always: true }, // no switch: one writer tab and change notices between tabs (js/sync/auto-sync.js; loaded when idle)
  acct: { files: ["js/sync/account.js"], always: true }, // no switch: hosted accounts (loaded when idle); does nothing unless the page's own server runs them (js/sync/devices.js)
  devices: { files: ["lib/device-auth.js", "js/sync/access-ui.js", "js/sync/devices-ui.js"] }, // core, no switch: the Devices section, pairing, removal notices (js/sync/devices.js)
  a11y: { files: ["js/core/a11y.js", "js/core/a11y-rows.js"], always: true }, // no switch: dialog names and focus, row focus, the sync live region (js/core/ui-layout.js; loaded when idle)
  passcheck: { files: ["lib/common-passwords.js", "lib/pass-strength.js", "js/security/pass-ui.js"], always: true }, // no switch: the passphrase rules and meter (js/sync/sync-settings.js; loaded on the first keystroke in a new-passphrase field)
  trust: { files: ["lib/transport-sig.js", "js/sync/server-trust.js", "js/sync/server-trust-ui.js"], always: true }, // no switch: signed-answer checks and the server pin (js/sync/devices.js; loaded with the first Trellis Sync request)
  linkcheck: { files: ["js/notes/link-check.js"], always: true }, // no switch: a page's More → Check web links… (js/notes/docs-io.js; loaded on first use)
  gantt: { files: ["js/projects/project-gantt.js"], always: true }, // no switch: the Gantt view and the Timeline page (js/projects/project-pages.js; split out for the start-up weight)
  planeimport: { files: ["js/plane/importers.js"], always: true }, // no switch: the Jira / Linear / Asana import wizard and pull-request linking (js/plane/pr-links.js; loaded on first use)
  planepages: { files: ["js/plane/plane-pages.js", "js/plane/types-pages.js", "js/plane/milestones.js", "js/plane/key-links.js", "js/plane/dep-dates.js", "js/plane/merge-tasks.js", "js/plane/time-in-state.js", "js/plane/cfd.js", "js/plane/approvals.js", "js/plane/workload.js", "js/plane/similar-add.js", "js/plane/step-details.js", "js/plane/comment-replies.js", "js/plane/releases.js", "js/plane/workflow-rules.js", "js/plane/baselines.js", "js/plane/critical-path.js", "js/plane/gantt-tools.js", "js/plane/goal-targets.js", "js/plane/rules.js", "js/plane/sprint-plan.js", "js/plane/auto-assign.js", "js/plane/votes.js", "js/plane/multi-home.js", "js/plane/tag-groups.js", "js/plane/on-time.js", "js/plane/commit-links.js", "js/plane/column-actions.js", "js/plane/project-links.js", "js/plane/type-states.js", "js/plane/response-targets.js", "js/plane/history-query.js", "js/plane/image-pins.js"], always: true }, // no switch: the Plane-style project settings, cycle, module, analytics and stickies pages (js/plane/plane.js; split out for the start-up weight)
  gtasks: { files: ["js/integrations/google-tasks.js", "js/integrations/google-tasks-ui.js"] }, // no switch of its own: on while featCalSync is (Google Tasks sync, js/sync/auto-sync.js)
  // Pages and tracker runners that left start-up (test/startup-split.test.js): no switch; loaded on first use or when idle.
  sppages: { files: ["js/tasks/time-tracking-pages.js"], always: true }, // habits and boards pages (js/tasks/time-tracking.js)
  ttpages: { files: ["js/views/smart-list-pages.js"], always: true }, // planned / tomorrow / all / countdowns pages (js/views/smart-lists.js)
  spvpages: { files: ["js/tasks/spv-pages.js"], always: true }, // recurring page, saved-filter and kanban forms (js/tasks/repeat-options.js, js/projects/kanban-filter-buckets.js)
  pnpages: { files: ["js/tasks/planning-pages.js"], always: true }, // Forecast and Projects outline (js/tasks/planning.js)
  vwpages: { files: ["js/views/views-pages.js"], always: true }, // history, trash and progress pages (js/views/views.js)
  trackers: { files: ["js/integrations/tracker-sources.js"], always: true }, // Jira / OpenProject / Azure DevOps / Linear runners (js/integrations/task-sources.js)
  sources: { files: ["js/integrations/task-sources-run.js"], always: true }, // task source sync and its settings (js/integrations/task-sources.js)
  gmail: { files: ["js/integrations/gmail-capture.js"], always: true }, // Gmail capture on claude.ai (js/integrations/google-connectors.js)
  ax: { files: ["js/settings/accessibility.js"], always: true }, // no switch: Settings → Accessibility (js/settings/theme-files.js)
  "theme-files": { files: ["js/settings/theme-files-ui.js"], always: true }, // font, custom theme and theme file settings (js/settings/theme-files.js)
  richnotes: { files: ["js/tasks/rich-text-edit.js"], always: true }, // the rich-text notes editor; "drawer" and "editor" need it (js/tasks/rich-text-editor.js)
  tour: { files: ["js/settings/quick-tour-ui.js"], always: true }, // the quick tour (js/settings/quick-tour.js)
  // Start-up weight split (test/startup-lazy.smoke.js): no switch; loaded on first use or when idle.
  pjpages: { files: ["js/projects/project-pages-ui.js"], always: true }, // projects list page, project header, list / kanban / table views and modals (js/projects/project-pages.js)
  drawer: { files: ["js/tasks/drawer-ui.js"], always: true }, // the task drawer's body, editors and handlers (js/tasks/drawer.js)
};
const ALL = Object.values(GROUPS).filter(g => !g.always).flatMap(g => g.files); // the files of the optional features
/* A profile stored before the page loads (the plain page keeps its data in localStorage) */
const profile = settings => ([s, pages]) => { try { localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: pages || {}, settings: s })); } catch (e) {} };

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.loaded = []; await onLoad(p, u => { const r = appPath(u); if (r) p.loaded.push(r); });
    await p.route(/^https?:\/\//, r => r.abort());
    if (o.settings) await p.addInitScript(profile(o.settings), [o.settings, o.pages || null]);
    await p.goto(APP + "#inbox"); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    const idle = () => ev(() => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => setTimeout(r, 50), { timeout: 3000 }) : setTimeout(r, 300))));
    await fn({ p, ok, ev, wait, idle });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
/* through bundled(): in a bundled build (TRELLIS_APP_DIR) a file counts as requested, or as having its tag, when its bundle does */
/* js/core/html-tag.js loads before any Lazy group's files (js/core/ui-lazy.js): "planepages", always on, loads it when the
   browser is idle, so neither its request nor its script tag says whether another group loaded. */
const SHARED = new Set(["js/core/html-tag.js"]);
const requested = (p, files) => files.filter(f => !SHARED.has(f) && p.loaded.includes(bundled(f)));
const tagsOf = (ev, files) => ev(fs => fs.filter(f => document.querySelector(`script[src="${f}"]`)), files.filter(f => !SHARED.has(f)).map(f => bundled(f)));

(async () => {
  browser = await chromium.launch();

  await T("FT-01", async ({ p, ok, ev, idle }) => {
    ok(JSON.stringify(await ev(() => Lazy.list().map(g => g.id).sort())) === JSON.stringify(Object.keys(GROUPS).sort()), "the registered groups are the ones this suite covers: " + Object.keys(GROUPS).join(", "));
    ok(await ev(g => Lazy.list().every(x => JSON.stringify(x.files) === JSON.stringify(g[x.id].files) && x.key === g[x.id].key), GROUPS), "each group's files and key");
    const html = require("fs").readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    ok(Object.values(GROUPS).flatMap(g => g.files).every(f => !html.includes(`src="${f}"`) && !html.includes(`href="${f}"`)), "no group file is a start-up script or preload of index.html");
    await idle();
    ok(await until(p, () => Lazy.loaded("office") && typeof OfficeExport === "object" && typeof TrellisOoxml === "object"), "default profile: the office group loads when the browser is idle (today's behaviour)");
    ok(!(await ev(() => Lazy.loaded("taskwarrior"))) && requested(p, GROUPS.taskwarrior.files).length === 0, "Taskwarrior tools still load only on first use");
    ok(!(await ev(() => Lazy.loaded("activity"))) && requested(p, GROUPS.activity.files).length === 0 && (await ev(() => !!document.querySelector('#side [data-route="activity"]'))), "the Activity page loads only on first visit; its sidebar entry shows by default");
    ok(await ev(() => Lazy.loaded("gallery") && typeof galleryHTML === "function"), "the template gallery loads when the browser is idle (today: at start-up)");
    await ev(() => go("templates"));
    ok(await until(p, () => document.querySelectorAll("#viewBody .w7u-gal-card").length >= 40), "the Templates page shows the gallery");
    ok(await ev(() => Lazy.loaded("reports") && typeof VX.metricsHTML === "function"), "reports load when the browser is idle");
    await ev(() => go("progress")); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .vx-metrics") && !!document.querySelector('#side [data-route="summary"]')), "Progress shows the metrics charts; the Summary entry shows");
    await ev(() => go("inbox"));
    ok(!(await ev(() => Lazy.loaded("zettelkasten"))) && requested(p, GROUPS.zettelkasten.files).length === 0, "slip box tools do not load while Zettelkasten is off");
    ok(!(await ev(() => Lazy.loaded("zkview"))) && requested(p, GROUPS.zkview.files).length === 0, "the slip-box views do not load while Zettelkasten is off (notes start-up split)");
    ok(await ev(() => /Burndown and history/.test(document.querySelector("#side").textContent)), "the Taskwarrior sidebar entry shows by default");
    await p.waitForFunction(() => Lazy.loaded("whiteboard"), null, { timeout: 15000 }).catch(() => {}); // 13 files, idle-loaded beside the "ai" group
    ok(await ev(() => Lazy.loaded("whiteboard") && typeof Edgeless.mount === "function" && typeof TrellisEdgelessGeom === "object"), "default profile: the whiteboard loads when the browser is idle");
    ok(await ev(() => /Whiteboards/.test(document.querySelector("#side").textContent)), "the Whiteboards sidebar entry shows by default");
    ok(!(await ev(() => Lazy.loaded("connectors"))) && requested(p, GROUPS.connectors.files).length === 0, "Jira and Omni apps load only on first use");
    ok(!(await ev(() => Lazy.loaded("obsidian"))) && requested(p, GROUPS.obsidian.files).length === 0, "the Obsidian vault watch does not load without a connected vault");
    ok(await ev(() => [...document.querySelectorAll("#side [data-route]")].some(a => a.dataset.route === "jira")), "the Jira sidebar entry shows by default");
    ok(await ev(() => Lazy.loaded("timetracking") && typeof SP._h.settingsHTML === "function"), "Worklog and Finish day load when the browser is idle");
    ok(await ev(() => ["worklog", "finish-day"].every(r => document.querySelector(`#side [data-route="${r}"]`))), "the Worklog and Finish day sidebar entries show by default");
    ok(await ev(() => Lazy.loaded("filterbuilder") && typeof VX.fbParse === "function" && Lazy.on("filterbuilder")), "the filter builder (no switch) loads when the browser is idle");
    ok(await ev(() => Lazy.loaded("database") && typeof AFDB._ui.view === "function" && Lazy.on("database")), "the database views (no switch) load when the browser is idle");
    ok(await ev(() => Lazy.loaded("editor") && typeof AFE.mount === "function" && Lazy.on("editor")), "the block editor's editing part (no switch) loads when the browser is idle");
    ok(await ev(() => ["clarify", "review", "sweep", "flowsdata", "settingspage"].every(id => Lazy.on(id) && Lazy.loaded(id)) && typeof Flows.clarifyStart === "function"), "the review flows and the Settings page (no switch) load when the browser is idle");
    await ev(() => go("settings/integrations")); await settle(p);
    await p.waitForFunction(() => Lazy.loaded("connectors") && /OpenProject/.test(document.querySelector("#viewBody").textContent), null, { timeout: 15000 }).catch(() => {}); // a big group; the idle-loaded "ai" group may load beside it
    ok(await ev(() => Lazy.loaded("connectors") && typeof Integrations === "object" && /OpenProject/.test(document.querySelector("#viewBody").textContent)), "opening Settings loads them and shows their Integrations section");
    await ev(() => go("inbox"));
  });

  await T("FT-02", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p); await ev(() => { go("inbox"); go("upcoming"); }); await idle(); await settle(p);
    ok(requested(p, ALL).length === 0, "a profile with every feature off requests none of their files (network log): " + requested(p, ALL).join(", "));
    ok((await tagsOf(ev, ALL)).length === 0, "and adds none of their script tags");
    ok(await ev(() => typeof OfficeExport === "undefined" && typeof TrellisDocModel === "undefined" && typeof TWRUI === "undefined" && typeof Integrations === "undefined"), "their globals are not defined");
    ok(!(await ev(() => [...document.querySelectorAll("#side [data-route]")].some(a => a.dataset.route === "jira"))), "the Jira sidebar entry is hidden");
    ok(!(await ev(() => /Burndown and history|Active timers|Statistics/.test(document.querySelector("#side").textContent))), "Taskwarrior sidebar entries are hidden");
    ok(!(await ev(() => /Whiteboards/.test(document.querySelector("#side").textContent))) && (await ev(() => typeof Edgeless === "object" && typeof Edgeless.mount)) === "undefined", "the Whiteboards sidebar entry is hidden and the canvas is not loaded");
    await ev(() => go("settings")); await settle(p);
    ok(!(await ev(() => !!document.querySelector('[data-sec="tw4-usc"], #set-tw4-usc') || /User shortcuts/.test(document.querySelector("#viewBody, #modalWrap").textContent))), "the Taskwarrior settings section is hidden");
    ok(!(await ev(() => ["worklog", "finish-day"].some(r => document.querySelector(`#side [data-route="${r}"]`)))), "the Worklog and Finish day sidebar entries are hidden");
    // Settings → CSS snippets (zkx-css) is drawn by zettel-more-ui.js and Settings → Time tracking, breaks and timers by
    // time-tracking-ui.js (its timers keep running while the pages are off): those sections load their file on first use
    const noZk = ALL.filter(f => !GROUPS.zettelkasten.files.includes(f) && !GROUPS.timetracking.files.includes(f));
    ok(requested(p, noZk).length === 0, "opening Settings loads none of the others: " + requested(p, noZk).join(", "));
    ok(!(await ev(() => !!document.querySelector('#side [data-route="activity"]'))), "the Activity sidebar entry is hidden");
    await ev(() => go("templates")); await settle(p);
    ok(!(await ev(() => !!document.querySelector("#viewBody .w7u-gal"))) && requested(p, GROUPS.gallery.files).length === 0, "the Templates page shows no gallery and loads none of its files");
    await ev(() => go("progress")); await settle(p);
    ok(!(await ev(() => !!document.querySelector("#viewBody .vx-metrics"))) && !(await ev(() => !!document.querySelector('#side [data-route="summary"]'))), "Progress shows no metrics charts and the Summary entry is hidden");
    ok(requested(p, GROUPS.reports.files).length === 0, "reports.js is not requested");
    await ev(() => go("inbox"));
  }, { settings: { featOffice: false, featTaskwarrior: false, featZettelkasten: false, zk: { on: false }, featActivity: false, featGallery: false, featReports: false, featWhiteboard: false, featConnectors: false, featObsidian: false, featDocsHistory: false, featPublish: false, featDocComments: false, featDocsAI: false, featImporters: false, featCalSync: false, featPlaneHome: false, featTimeTracking: false, featPlugins: false, featAI: false } });

  await T("FT-03", async ({ p, ok, ev }) => {
    await settle(p);
    ok(!(await ev(() => Lazy.loaded("office"))) && requested(p, GROUPS.office.files).length === 0, "off at start: not loaded");
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-office", { timeout: 10000 });
    ok(await ev(() => document.querySelector('.cho-area[data-cho-area="features"]') === document.querySelector(".cho-area")), "Features is the first area of Choose how Trellis works");
    ok(await ev(() => !document.querySelector("#cho-F-office").checked && /About \d+ KB/.test(document.querySelector('[data-cho="F-office"]').textContent) && /next time Trellis starts/.test(document.querySelector('[data-cho="F-office"]').textContent)), "its switch is off and shows the size and when off applies");
    await p.click("#cho-F-office"); await p.waitForFunction(() => typeof OfficeExport === "object", null, { timeout: 10000 });
    ok(await ev(() => S.settings.featOffice === true && Lazy.loaded("office")), "turning it on saves featOffice and loads the group without a reload");
    ok(requested(p, GROUPS.office.files).length === 4 && (await tagsOf(ev, GROUPS.office.files)).length === 4, "all four files, once");
    await p.click("#cho-F-taskwarrior"); await settle(p);
    ok(await ev(() => S.settings.featTaskwarrior === true && /Burndown and history/.test(document.querySelector("#side").textContent)), "turning Taskwarrior tools on shows its sidebar entries at once");
  }, { settings: { featOffice: false, featTaskwarrior: false } });

  await T("FT-04", async ({ ok, ev }) => {
    const KEYED = [["office", "featOffice"], ["taskwarrior", "featTaskwarrior"], ["activity", "featActivity"], ["gallery", "featGallery"], ["reports", "featReports"], ["whiteboard", "featWhiteboard"], ["connectors", "featConnectors"], ["obsidian", "featObsidian"],
      ["history", "featDocsHistory"], ["publish", "featPublish"], ["comments", "featDocComments"], ["docsai", "featDocsAI"],
      ["importers", "featImporters"], ["calsync", "featCalSync"], ["planehome", "featPlaneHome"], ["timetracking", "featTimeTracking"], ["plugins", "featPlugins"], ["ai", "featAI"]];
    const cases = await ev(KEYED => {
      const keep = S.settings; const out = {};
      const at = (s, id) => { S.settings = s; try { return Lazy.on(id); } finally { S.settings = keep; } };
      for (const [id, key] of KEYED) out[id] = [at({}, id), at({ [key]: false }, id), at({ [key]: true }, id)];
      out.places = [at({}, "places"), at({ featPlaces: false }, "places"), at({ featPlaces: true }, "places")];
      out.zettelkasten = [at({}, "zettelkasten"), at({ zk: { on: true } }, "zettelkasten"), at({ zk: { on: true }, featZettelkasten: false }, "zettelkasten"), at({ zk: { on: false }, featZettelkasten: true }, "zettelkasten")];
      return out;
    }, KEYED);
    for (const [id, key] of KEYED) ok(JSON.stringify(cases[id]) === "[true,false,true]", `${id}: on unless ${key} is false`);
    ok(JSON.stringify(cases.places) === "[false,false,true]", "places (Nearby, G14): off unless featPlaces is true");
    ok(JSON.stringify(cases.zettelkasten) === "[false,true,false,true]", "zettelkasten: unset follows zk.on; the feature key wins once set");
    ok(await ev(() => Lazy.on("filterbuilder") && !Lazy.list().find(g => g.id === "filterbuilder").key), "filterbuilder: always on (no key)");
    ok(await ev(() => Lazy.on("docsorg") && !Lazy.list().find(g => g.id === "docsorg").key), "docsorg: always on (no switch; loaded on first use)");
    ok(await ev(() => Lazy.on("zkview") && !Lazy.list().find(g => g.id === "zkview").key), "zkview: always on (no switch; at boot while Zettelkasten mode is on, else on first use)");
    ok(await ev(() => Lazy.on("database") && !Lazy.list().find(g => g.id === "database").key), "database: always on (no key)");
    ok(await ev(() => Lazy.on("calendar") && !Lazy.list().find(g => g.id === "calendar").key), "calendar: always on (no key; the calendar page, loaded on first draw or when idle)");
    // The page and tracker groups that left start-up (startup-split.test.js; pjpages and drawer: startup-lazy.smoke.js): no switch; loaded on first use or when idle.
    const PAGES = ["sppages", "ttpages", "spvpages", "pnpages", "vwpages", "trackers", "agendas", "coach", "pjpages", "drawer", "sources", "gmail", "theme-files", "tour", "richnotes"]; // coach: its own switch is settings.coachMode, on the Coach page
    ok(await ev(ids => ids.every(id => Lazy.on(id) && !Lazy.list().find(g => g.id === id).key), PAGES), "page and tracker groups: always on (no key; loaded on first use)");
    // Settings sections that left start-up (Lazy.settings): no switch; each loads when Settings first draws its section.
    const SECTIONS = ["checkins", "cues", "hostlock", "w10i-hooks", "io-backup", "w5b-imp", "mg-settings", "ox-hol", "w10i-push", "zk-settings", "w10u-display", "tt-pomo", "fx-url", "w5b-bg", "w5b-bm", "vx-track", "w11x-rot", "w10d-daterem", "plr-notif", "w5b-wl", "tt-lists", "w5b-wssync", "vx-badge", "fd-play", "ox-sync", "tw2", "w10d-push", "w11n", "twa", "dxr-editor", "fd-dates", "vx-logbook", "w5b-sandbox", "ox-forecast", "w9u-thkeys", "w5u-lists", "spv-add", "datefmt"];
    ok(await ev(ids => ids.every(id => Lazy.on(id) && !Lazy.list().find(g => g.id === id).key), SECTIONS), "Settings section groups: always on (no key; loaded when the section is first drawn)");
    ok(await ev(ids => Lazy.list().every(g => ids.includes(g.id)), KEYED.map(k => k[0]).concat(SECTIONS, ["rewards", "places", "zettelkasten", "docsorg", "filterbuilder", "database", "editor", "clarify", "review", "sweep", "flowsdata", "settingspage", "calendar", "coach", "cite", "slack", "omniproject", "workspace", "nextcloud", "gtasks", "devices", "acct", "tabs", "w5d-mail", "a11y", "ax", "passcheck", "trust", "zkview", "gantt", "linkcheck", "planeimport", "planepages"]).concat(PAGES)), "every group's when is covered above");
    ok(await ev(() => Lazy.on("nextcloud") && !Lazy.list().find(g => g.id === "nextcloud").key), "nextcloud: always on (no key; the Settings section, loaded on first use)");
    ok(await ev(() => Lazy.on("w5d-mail") && !Lazy.list().find(g => g.id === "w5d-mail").key), "w5d-mail: always on (no key; the e-mail notifications section, loaded on first use)");
    ok(await ev(() => Lazy.on("trust") && !Lazy.list().find(g => g.id === "trust").key), "trust: always on (no key; signed-answer checks and the server pin, loaded with the first Trellis Sync request)");
    ok(await ev(() => Lazy.on("passcheck") && !Lazy.list().find(g => g.id === "passcheck").key), "passcheck: always on (no key; the passphrase rules and meter, loaded on the first keystroke)");
    ok(await ev(() => Lazy.on("a11y") && !Lazy.list().find(g => g.id === "a11y").key), "a11y: always on (no key; dialog focus, row focus and the live region, loaded when idle)");
    ok(await ev(() => ["gantt", "planeimport", "planepages"].every(id => Lazy.on(id) && !Lazy.list().find(g => g.id === id).key)), "gantt, planeimport, planepages: always on (no key; split out of start-up, loaded when idle or on first use)");
    ok(await ev(() => { const keep = S.settings; const at = s => { S.settings = s; try { return Lazy.on("gtasks"); } finally { S.settings = keep; } }; return [at({}), at({ featCalSync: false }), at({ featCalSync: true })].join(); }) === "true,false,true" && await ev(() => !Lazy.list().find(g => g.id === "gtasks").key), "gtasks: no switch of its own, on unless featCalSync is false");
  });

  await T("FT-05", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p);
    // more groups load when idle since the start-up split (the page and tracker groups), so a busy machine can need a few idle turns
    await ev(() => new Promise(r => { const t0 = Date.now(); const f = () => (Lazy.loaded("zettelkasten") || Date.now() - t0 > 8000 ? r() : setTimeout(f, 100)); f(); }));
    ok(await ev(() => Lazy.loaded("zettelkasten")), "with Zettelkasten on (zk.on), slip box tools load when idle");
  }, { settings: { zk: { on: true } } });

  await T("FT-10", async ({ p, ok, ev }) => {
    await ev(() => localStorage.setItem("w5b-obs-v1", JSON.stringify({ group: "note", writeBack: true, vault: "Notes" })));
    await p.reload(); await ready(p);
    ok(await until(p, () => Lazy.loaded("obsidian") && typeof W5BUI.writeBack === "function"), "a vault connected on this device loads the watch at start-up");
    await ev(() => { S.settings.featObsidian = false; saveSettings(); if (window.flushPendingWrites) flushPendingWrites(); }); await settle(p); await p.reload(); await ready(p); await settle(p);
    ok(!(await ev(() => Lazy.loaded("obsidian"))), "switched off, it does not load even with a vault");
  });

  await T("FT-11", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p);
    ok(!(await ev(() => Lazy.loaded("importers"))) && requested(p, GROUPS.importers.files).length === 0, "the importers and export formats load only on first use");
    ok(await ev(() => typeof IOXUI.deliver === "function" && typeof IOXUI.applyPlan === "function" && typeof IOXUI.checkDue === "function"), "saving files, applying plans and backups stay at start-up");
    await ev(() => go("settings/data")); await settle(p);
    ok(await ev(() => /More importers/.test(document.querySelector("#viewBody").textContent) && /Export formats/.test(document.querySelector("#viewBody").textContent)) && !(await ev(() => Lazy.loaded("importers"))) && requested(p, GROUPS.importers.files).length === 0, "Settings → Data shows both sections without loading them");
    await ev(() => ACT["io-export-html"]()); await p.waitForFunction(() => IOXUI.saved.some(f => /\.html$/.test(f.filename)), null, { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("importers") && typeof Importers.backup === "function" && typeof IOXUI.parseKind === "function"), "an export button loads the group and runs the export (parsers and preview are there too)");
  });

  await T("FT-12", async ({ p, ok, ev, wait }) => {
    ok(await ev(() => IOXUI.runBackup("manual").then(r => !!r)) && !(await ev(() => Lazy.loaded("importers"))), "with the feature off a backup is still made, without loading the importers");
    await ev(() => go("settings/data")); await wait(700);
    ok(!/More importers|Export formats/.test(await ev(() => document.querySelector("#viewBody").textContent)) && requested(p, GROUPS.importers.files).length === 0, "Settings → Data hides both sections and loads nothing");
    ok(await ev(() => Lazy.use("importers").then(() => Importers.backup(JSON.stringify({ version: 2, tasks: [], projects: [] })).ok)), "a restore still loads the parsers it needs (Lazy.use)");
  }, { settings: { featImporters: false } });

  await T("FT-13", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p);
    ok(!(await ev(() => Lazy.loaded("calsync"))) && requested(p, GROUPS.calsync.files).length === 0, "two-way calendar sync does not load while it isn't set up");
    await ev(() => go("settings/calendar")); await settle(p);
    ok(await ev(() => Lazy.loaded("calsync") && typeof GXUI.calSyncNow === "function" && !!document.querySelector('#viewBody [data-act-change="gx-cal-on"]')), "its Settings section loads it and shows the switch");
  });

  await T("FT-14", async ({ p, ok, ev, wait }) => {
    ok(await until(p, () => Lazy.loaded("calsync") && typeof GXUI.calSyncNow === "function"), "switched on in its section (gxCal.on), it loads at start-up (eagerWhen), so its hook and timer run from boot");
  }, { settings: { gxCal: { on: true, provider: "google" } } });

  await T("FT-15", async ({ p, ok, ev }) => {
    await settle(p); await ev(() => go("settings/calendar")); await settle(p);
    ok(!(await ev(() => Lazy.loaded("calsync"))) && requested(p, GROUPS.calsync.files).length === 0 && !(await ev(() => /Two-way calendar sync/.test(document.querySelector("#viewBody").textContent))), "set up but switched off: it does not load and its section hides");
  }, { settings: { gxCal: { on: true, provider: "google" }, featCalSync: false } });

  await T("FT-16", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p);
    ok(!(await ev(() => Lazy.loaded("planehome"))) && requested(p, GROUPS.planehome.files).length === 0, "Plane Home, widgets and analytics load only on first use");
    ok(await ev(() => ["home", "your-work", "dashboards"].every(r => !!document.querySelector(`#side [data-route="${r}"]`))), "the Home, Your work and Dashboards sidebar entries show by default");
    ok(await ev(() => typeof PLH.kinds.push === "function" && typeof PLH.layout === "function" && typeof Plane.featureOn === "function"), "widget kinds, the layout and per-project features stay at start-up");
    const t = await ev(() => createTask({ title: "Made here", status: "next" }).createdBy);
    ok(!!t, "new items still record who created them: " + t);
    await ev(() => go("home")); await p.waitForSelector("#viewBody .plh-grid", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("planehome") && !!document.querySelector("#viewBody .plr-addw")), "opening Home loads the group and shows the widgets and the Add a widget bar");
  });

  await T("FT-17", async ({ p, ok, ev }) => {
    await settle(p);
    ok(!(await ev(() => ["home", "your-work", "dashboards"].some(r => !!document.querySelector(`#side [data-route="${r}"]`)))), "switched off: the Home, Your work and Dashboards entries are hidden");
    ok(await ev(() => !!createTask({ title: "Made here", status: "next" }).createdBy), "and new items still record who created them");
    ok(requested(p, GROUPS.planehome.files).length === 0, "nothing of the group is requested");
  }, { settings: { featPlaneHome: false } });

  await T("FT-09", async ({ p, ok, ev, idle }) => {
    await idle(); await settle(p);
    ok(!(await ev(() => Lazy.loaded("zettelkasten"))) && requested(p, GROUPS.zettelkasten.files).length === 0, "Zettelkasten on but slip box tools switched off: nothing preloads (the slip box still loads them on first use)");
  }, { settings: { zk: { on: true }, featZettelkasten: false } });

  await T("FT-06", async ({ p, ok, ev, wait }) => {
    await ev(() => lzJS("settings/choices").then(() => lzJS("settings/presets")));
    const plan = await ev(() => Presets.plan("taskwarrior").filter(c => /^feat/.test(c.key)).map(c => c.key + ":" + c.to));
    ok(JSON.stringify(plan) === '["featTaskwarrior:true"]', "the Taskwarrior preset turns Taskwarrior tools on: " + plan);
    await ev(() => Presets.apply("taskwarrior"));
    ok(await until(p, () => S.settings.featTaskwarrior === true && Lazy.on("taskwarrior") && /Burndown and history/.test(document.querySelector("#side").textContent)), "applying it switches the group on");
    ok(await ev(() => Presets.plan("zettlr").some(c => c.key === "featZettelkasten" && c.to === true)), "the Zettlr preset turns slip box tools on");
    await ev(() => { S.settings.featWhiteboard = false; });
    ok(await ev(() => Presets.plan("affine").some(c => c.key === "featWhiteboard" && c.to === true)), "the AFFiNE preset turns whiteboards on");
    await ev(() => { S.settings.featOffice = false; Presets.apply("trellis"); });
    ok(await until(p, () => S.settings.featOffice === true && S.settings.featTaskwarrior === true), "Trellis defaults put the features back to their defaults");
  }, { settings: { featTaskwarrior: false } });

  await T("FT-07", async ({ ok, ev }) => {
    const r = await ev(async () => {
      await lzJS("io/settings-file"); S.settings.featOffice = false; S.settings.featTaskwarrior = true; S.settings.featZettelkasten = false; saveSettings();
      const file = SettingsFile.text();
      const out = JSON.parse(file).settings;
      S.settings.featOffice = true; S.settings.featTaskwarrior = false; delete S.settings.featZettelkasten; saveSettings();
      const pl = SettingsFile.plan(file); SettingsFile.apply(pl);
      const bad = SettingsFile.plan(JSON.stringify({ format: "trellis-settings", version: 1, settings: { featOffice: "yes" } }));
      return { out: [out.featOffice, out.featTaskwarrior, out.featZettelkasten], back: [S.settings.featOffice, S.settings.featTaskwarrior, S.settings.featZettelkasten], badSkipped: !(bad.changes || []).some(c => c.key === "featOffice") };
    });
    ok(JSON.stringify(r.out) === "[false,true,false]", "the settings file carries the feature keys");
    ok(JSON.stringify(r.back) === "[false,true,false]", "importing it puts them back");
    ok(r.badSkipped, "a non-boolean feature value is refused");
    ok(await ev(() => { const g = TrellisSync.SYNC_GROUPS.find(x => x.id === "choices"); return ["featOffice", "featTaskwarrior", "featZettelkasten", "featWhiteboard"].every(k => g.keys.includes(k)); }), "the feature keys sync in the choices group");
  });

  await T("FT-08", async ({ p, ok, ev }) => {
    await settle(p);
    ok(!(await ev(() => Lazy.loaded("office"))), "office off and not loaded");
    await ev(() => ACT["xo-open-tasks"]()); await p.waitForSelector("#modalWrap .xo-fmt", { timeout: 10000 });
    ok(await ev(() => typeof OfficeExport === "object"), "an office action still loads the group on first use and opens its dialog");
    await ev(() => closeModal());
  }, { settings: { featOffice: false } });

  /* FT-10: whiteboards switched off: nothing of the canvas preloads and doc pages lose the Page / Edgeless switch, but a board's
     record is still in the backup snapshot (so it syncs, exports and backs up), and opening the board loads the group. */
  const BOARD = { wb1: { id: "wb1", title: "Plan board", body: "", mode: "edgeless", edgeless: [{ id: "s1", type: "shape", kind: "rect", x: 10, y: 10, w: 80, h: 40, z: "a0", text: "Kick-off" }], createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" },
    doc1: { id: "doc1", title: "Notes", body: "hello", createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" } };
  await T("FT-10", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await settle(p);
    ok(!(await ev(() => Lazy.loaded("whiteboard"))) && requested(p, GROUPS.whiteboard.files).length === 0, "off at start: none of the canvas files is requested");
    await ev(() => go("page-doc1")); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .afp-doc") && !document.querySelector('#viewBody [data-act="edg-mode"]')), "a doc page has no Page / Edgeless switch while the feature is off");
    ok(await ev(() => { const ps = buildSnapshot().pages; const pg = Array.isArray(ps) ? ps.find(x => x.id === "wb1") : ps && ps.wb1; return !!pg && pg.mode === "edgeless" && pg.edgeless.length === 1 && pg.edgeless[0].text === "Kick-off"; }), "the board's record (mode and elements) is in the backup snapshot");
    await ev(() => go("page-wb1")); await p.waitForSelector("#viewBody .edg", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("whiteboard") && Edgeless.state && Edgeless.state.pid === "wb1" && Edgeless.state.els.size === 1), "opening the board loads the canvas on first use and shows its element");
  }, { settings: { featWhiteboard: false }, pages: BOARD });

  /* FT-11 / FT-12: the docs page features (js/notes/docs-*.js). By default each UI part loads on first use and its menu entries
     show; switched off, they hide and their files are not requested, while what they record (versions) still happens. */
  const DOC = { pg1: { id: "pg1", title: "Spec", body: "First line", createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" } };
  const moreMenu = async (p, ev, wait) => { await ev(() => go("page-pg1")); await settle(p); await p.click('#viewBody [data-act="afp-more"]'); await settle(p); return ev(() => document.querySelector("#modalWrap").textContent); };
  await T("FT-11", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await settle(p);
    const menu = await moreMenu(p, ev, wait);
    ok(!(await ev(() => Lazy.loaded("history"))) && requested(p, GROUPS.history.files).length === 0, "page history: the history browser is not loaded by a page view");
    ok(await ev(() => Lazy.loaded("comments") && !!document.querySelector("#viewBody .afp-tools .dxc-btn")), "comments: the first page view loads the comment UI and shows the Comments button");
    ok(/Mind map \(AI\)/.test(menu) && (await ev(() => !!document.querySelector("#viewBody .afp-tools .dxa-btn"))), "page AI tools: the More menu items and the Ask AI button show by default");
    ok(!(await ev(() => Lazy.loaded("docsai"))) && requested(p, GROUPS.docsai.files).length === 0, "without an AI provider the tools are not preloaded");
    ok(!(await ev(() => Lazy.loaded("docsorg"))) && (await ev(() => !!document.querySelector('#side [data-nav-group="dxo-org"]'))), "docs organisation: the sidebar group shows, the All docs page is not loaded yet");
    await ev(() => go("docs")); await p.waitForSelector("#viewBody .dxo-bar", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("docsorg") && /Spec/.test(document.querySelector("#viewBody").textContent)), "opening All docs loads the page and lists the docs");
    ok(/Version history/.test(menu), "the More menu shows Version history by default");
    await p.click('#modalWrap [data-act="dxh-open"]'); await p.waitForSelector("#modalWrap .dxh", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("history") && typeof DXH.diff === "function"), "choosing it loads the history browser and opens it");
    await ev(() => closeModal());
    ok(/Share and publish/.test(menu) && /Export as standalone HTML/.test(menu), "publishing: the More menu shows Share and publish and the HTML export by default");
    ok(!(await ev(() => Lazy.loaded("publish"))) && requested(p, GROUPS.publish.files).length === 0, "the Share dialog and lib/doc-render.js are not loaded by a page view");
    await moreMenu(p, ev, wait); await p.click('#modalWrap [data-act="dxp-open"]'); await p.waitForSelector("#modalWrap .dxp", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("publish") && typeof TrellisDocRender === "object" && typeof DXP.htmlOf === "function"), "choosing it loads the group and opens the Share dialog");
    await ev(() => closeModal());
    await ev(() => go("page-pg1")); await settle(p); await p.click('#viewBody [data-act="dxa-open"]'); await p.waitForSelector("#dxa-panel:not([hidden])", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("docsai") && typeof DXA.chat.open === "function"), "Ask AI loads the tools and opens the chat beside the page");
    await ev(() => ACT["dxa-close"]());
  }, { settings: {}, pages: DOC });
  await T("FT-12", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(300);
    const menu = await moreMenu(p, ev, wait);
    ok(!/Version history/.test(menu), "page history off: the More menu has no Version history");
    ok(!/Share and publish|Export as standalone HTML/.test(menu), "publishing off: no Share and publish or HTML export");
    await ev(() => closeModal());
    ok(!(await ev(() => !!document.querySelector("#viewBody .dxc-btn"))) && !(await ev(() => Lazy.loaded("comments"))), "comments off: a page shows no Comments button and the UI does not load");
    ok(!/Mind map \(AI\)|Slides \(AI\)/.test(menu) && !(await ev(() => !!document.querySelector("#viewBody .dxa-btn"))), "page AI tools off: no AI items in the More menu and no Ask AI button");
    ok(await ev(() => { const it = AFE._k.EXTRA_SLASH.filter(x => /^dxa-(mind|slides)$/.test(x.id)); return it.length === 2 && it.every(x => x.when && !x.when()); }), "page AI tools off: the Mind map (AI) and Slides (AI) slash items are hidden (their when() is false)");
    ok(await ev(() => { const c = DXC.add("pg1", null, "A note on the spec"); return !!c && DXC.roots("pg1").length === 1 && DXC.notified.length === 1; }), "the comment model still works (a comment syncs with the page and raises its notice)");
    await ev(() => { AFP.update("pg1", { body: "First line, edited" }); }); await wait(300);
    ok(await ev(() => DXH.list("pg1").then(l => l.length >= 1)), "versions are still recorded");
    await ev(() => go("settings/sync")); await wait(500);
    ok(!(await ev(() => /Published to the web/.test(document.querySelector("#viewBody").textContent))), "Settings has no Published to the web section");
    await ev(() => go("inbox"));
    const docFiles = ["history", "publish", "comments", "docsai"].flatMap(k => GROUPS[k].files);
    ok(requested(p, docFiles).length === 0, "none of the docs UI files is requested: " + requested(p, docFiles).join(", "));
    /* a page published earlier on this device still updates by itself: the auto-update builds its copy (loading lib/doc-render.js
       for it) and publishes (here without a server, so the upload itself fails quietly); the dialogs stay unloaded */
    await ev(() => { DXP.test.autoDelay = 0; DX.sl("dxp-pubs-v1", { "page:pg1": { id: "x1", url: "https://example.invalid/p/x1", auto: true } }); AFP.update("pg1", { body: "First line, edited again" }); });
    await p.waitForFunction(() => typeof TrellisDocRender === "object", null, { timeout: 10000 });
    ok(requested(p, ["lib/doc-render.js"]).length === 1 && requested(p, ["js/notes/docs-publish-ui.js"]).length === 0, "publishing off: a published page's change still runs the auto-update (doc-render loads, the dialogs do not)");
  }, { settings: { featDocsHistory: false, featPublish: false, featDocComments: false, featDocsAI: false }, pages: DOC });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
