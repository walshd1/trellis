/* Public test API (docs/REFACTOR-PLAN.md step 0.1): every global the test suites reach into exists with the right type
 * after the app has loaded. The refactor moves code between files and behind Store / hooks; these names must stay as
 * (compatibility) aliases until the very end. The list was taken from the globals app/test/*.js use in two or more suites,
 * plus every module hook object a suite uses. EAGER names (FUNCTIONS, OBJECTS) must exist right after load; LAZY names come
 * from a Lazy group (js/core/ui-base.js Lazy, CONTRACT.md section 5 "Lazy groups") and must exist after Lazy.loadAll(). A suite
 * that reaches into a LAZY name first runs `await page.evaluate(() => Lazy.load("<group>"))`. Moving code into a Lazy group
 * moves its names from EAGER to LAZY. Run: node app/test/globals.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("node:assert");

// EAGER: right after load
const FUNCTIONS = [
  // core.js / ui-base.js domain and view functions
  "go", "today", "all", "nowStr", "newId", "createTask", "createProject", "updateTask", "saveTask", "saveTaskSoon", "saveProject",
  "saveSettings", "completeTask", "completeProject", "reopenTask", "trashTask", "purgeTask", "relateTasks", "toggleDone", "isOpen",
  "isDoneStatus", "counts", "sweep", "quickAdd", "parseQuick", "qaOpts", "ensurePerson", "ensureTag", "allTags", "migrateDefaults",
  "render", "renderBody", "renderSide", "renderDrawer", "renderAlerts", "renderBulkBar", "scheduleRender", "routeMeta",
  "openDrawer", "closeDrawer", "openModal", "closeModal", "helpModal", "openPalette", "openCapture", "refreshSettings", "toast",
  "projectViewHTML", "compileFilter", "notesMarkdownHTML", "mdFallback", "fmtDate", "fmtTime", "parseYmd", "ymd", "diffDays",
  "lpGet", "lpSet", "tx", "L", "logActivity", "applyTemplate", "kbTask", "kbMove",
  // reminders
  "checkReminders", "activeReminderTimes", "remindersChanged", "snooze", "chime", "sysNotify",
  // calendar
  "calMode", "calDay", "calItems", "calDeleteAll", "calMoveBlock", "calResizeBlock", "listCalEvents",
  // time tracking
  "spStart", "spStop", "spBreakAlertFx", "spvSpawnMissed",
  // sync and storage
  "syncNow", "applySnapshot", "buildSnapshot", "syncLiveState", "registerSyncProvider", "allWorkspacesData",
  // attachments, recovery
  "localAttach", "attSrc", "taskNotesFiles", "recoverySnapshots",
];
// EAGER: right after load
const OBJECTS = [
  // state and registries
  "S", "CAP", "ACT", "BODY", "ROUTES", "NAV_EXTRA", "SWEEP_HOOKS", "SETTINGS_SECTIONS", "AFTER", "ROW_META", "STATUS", "ALL_MEMO",
  "SYNC_PROVIDERS", "PROP_TYPES",
  // pure modules
  "Engine", "Recur", "Zip", "I18n", "I18nX", "TrellisStorage", "Store", "TSTORE", "TrellisSync", "SyncEnc", "TrellisSanitize",
  "TrellisSyncMerge", "TrellisHLC", "TrellisCrdt", "TrellisCrdtFields", "Edgeless",
  "W11Query", "W11NCore", "W7Lunar", "Zettel", "Template",
  // feature modules and their test hooks
  "AFP", "AFE", "AFA", "AFDB", "AppflowyPages", "ZK", "SP", "SPX", "POMO", "OrgWs", "OrgX", "OrgPlugins", "GX", "GXUI", "IOXUI",
  "VX", "UX", "PX", "KP", "Interact", "ProjectUI", "LF", "TTX", "FDX", "FixesUI",
  "W5B", "W5BUI", "W5D", "W5U", "W6D", "W6U", "W7D", "W7U", "W9A", "W9D", "W9P", "W9U",
  "W10A", "W10D", "W10I", "W10IUI", "W10U", "W11N", "W11P", "W11S", "W11X",
];

// LAZY: {name: type} defined by a Lazy group, checked after Lazy.loadAll()
const LAZY = {
  // Lazy group "office" (js/notes/docs-io.js): office exports (lib/docmodel.js, lib/odf.js, lib/ooxml.js, js/notes/office-export.js)
  TrellisDocModel: "object", TrellisOdf: "object", TrellisOoxml: "object", OfficeExport: "object",
  // Lazy group "cite" (js/notes/search.js): W11Bib is Citations of js/notes/citations-core.js
  W11Bib: "object",
  // Lazy group "taskwarrior" (js/taskwarrior/reports.js): reports, timers and stats pages, user shortcuts
  TWRUI: "object", TW2UI: "object", TW4U: "object",
  // Lazy group "whiteboard" (js/whiteboard/whiteboard.js): the canvas (lib/edgeless-model.js, lib/edgeless-geom.js, js/whiteboard/edgeless*.js); Edgeless itself is made at start-up
  TrellisEdgeless: "object", TrellisEdgelessGeom: "object",
  // Lazy group "connectors" (js/integrations/connectors.js): Jira, OpenProject, OmniFocus and OmniPlan (js/integrations/jira-omni.js)
  Integrations: "object",
  // Lazy group "importers" (js/io/import-ui.js): the parsers (js/io/importers.js, importers-more.js), the preview, export formats
  Importers: "object", IOX: "object",
  // Lazy group "publish" (js/notes/docs-publish.js): the document renderer (lib/doc-render.js) with the Share dialogs (js/notes/docs-publish-ui.js)
  TrellisDocRender: "object",
  // the html tagged template (js/core/html-tag.js): js/core/ui-lazy.js loads it before any Lazy group's files
  HtmlTag: "object",
};

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
  await p.waitForTimeout(400);
  const types = await p.evaluate(names => Object.fromEntries(names.map(n => { try { return [n, (0, eval)("typeof " + n)]; } catch (e) { return [n, "error: " + e.message]; } })), [...FUNCTIONS, ...OBJECTS]);
  const bad = [];
  FUNCTIONS.forEach(n => { if (types[n] !== "function") bad.push(`${n}: expected function, got ${types[n]}`); });
  OBJECTS.forEach(n => { if (types[n] !== "object") bad.push(`${n}: expected object, got ${types[n]}`); });
  assert.strictEqual(await p.evaluate(() => typeof Lazy === "object" && typeof Lazy.loadAll), "function", "Lazy.loadAll()");
  await p.evaluate(() => Lazy.loadAll());
  const lazy = await p.evaluate(names => Object.fromEntries(names.map(n => { try { return [n, (0, eval)("typeof " + n)]; } catch (e) { return [n, "error: " + e.message]; } })), Object.keys(LAZY));
  Object.entries(LAZY).forEach(([n, t]) => { if (lazy[n] !== t) bad.push(`${n} (lazy): expected ${t} after Lazy.loadAll(), got ${lazy[n]}`); });
  await b.close();
  assert.deepStrictEqual(bad, [], "public test globals missing or of the wrong type:\n  " + bad.join("\n  "));
  assert.deepStrictEqual(errs, [], "page errors: " + errs.join("; "));
  console.log(`globals.smoke.js: ${FUNCTIONS.length} functions and ${OBJECTS.length} objects present at load, ${Object.keys(LAZY).length} after Lazy.loadAll()`);
})().catch(e => { console.error(e); process.exit(1); });
