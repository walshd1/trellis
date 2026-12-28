/* Old global names, kept as read-only aliases of their descriptive names (docs/RESTRUCTURE-PLAN.md §4, clean code audit
 * A11 step 7). App code uses only the new names; tests may still use the old ones. Each alias is a getter on window that
 * names the new global in a function, so a top-level const of a lazily loaded file resolves once that file has run (until
 * then the alias reads undefined, as the old global did). An alias can't be reassigned.
 * Loaded at start-up, last (an index.html script). Tests: test/legacy-globals.test.js (LG-01 to LG-03). */
"use strict";
(function () {
  /** Old name → its descriptive global. */
  const ALIASES = {
    W11P: () => RenderPerf, // js/core/render-perf.js
    W5B_SANDBOX: () => Sandbox.active, // js/core/core-persist.js: true while the sandbox is open
    W7Lunar: () => Lunar, // js/calendar/lunar.js
    I18nX: () => Languages, // js/i18n/languages.js
    W12C: () => LiveUploadSwitch, // js/sync/live-upload-switch.js
    TW2: () => TwTimers, // js/taskwarrior/virtual-tags-and-timers.js
    TW2UI: () => TwTimersUI, // js/taskwarrior/timers-and-stats-ui.js
    GX: () => Sources, // js/integrations/sources.js (the server vendors it)
    GXUI: () => SourcesUI, // js/integrations/accounts.js
    W12S: () => IssueSourcesMore, // js/integrations/issue-sources-more.js
    IOX: () => ImportFormats, // js/io/importers-more.js
    IOXUI: () => ImportUI, // js/io/import-ui.js
    DocsR2: () => DocsViews, // js/notes/docs-png-export.js
    DXR: () => DocsViews,
    W9P: () => PagesStore, // js/notes/pages-store.js
    W11N: () => NoteTemplates, // js/notes/templates-and-daily.js
    W11NCore: () => WikiLinks, // js/notes/note-text.js
    W11S: () => Search, // js/notes/search.js
    W11Query: () => SearchQuery, // js/notes/search-query.js
    W11Bib: () => Citations, // js/notes/citations-core.js
    W12N: () => ZettelTools, // js/notes/zettel-tools.js
    W12Csl: () => Csl, // js/notes/csl.js
    W13C: () => LinkTitles, // js/tasks/link-titles.js
    W13B: () => ProjectTools, // js/core/ui-lazy.js (set by js/projects/project-tools.js)
    W13A: () => InlineRename, // js/tasks/interact.js
    W13AX: () => InlineRenameParts, // js/tasks/inline-rename.js
    W10D: () => ServerFeatures, // js/tasks/date-only-reminders.js (attachments-server.js and live-push.js add members)
  };
  Object.keys(ALIASES).forEach(k => Object.defineProperty(window, k, { get() { try { return ALIASES[k](); } catch (e) { return undefined; } } }));
})();
