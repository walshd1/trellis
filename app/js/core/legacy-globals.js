/* Old global names, kept as read-only aliases of their descriptive names (docs/RESTRUCTURE-PLAN.md §4, clean code audit
 * A11 step 7). App code uses only the new names; tests may still use the old ones. Each alias is a getter on window that
 * names the new global in a function, so a top-level const of a lazily loaded file resolves once that file has run (until
 * then the alias reads undefined, as the old global did). An alias can't be reassigned.
 * Loaded at start-up, last (an index.html script). Tests: test/legacy-globals.test.js (LG-01 to LG-03). */
"use strict";
(function () {
  /** Old name → its descriptive global. */
  const ALIASES = {
    IOX: () => ImportFormats, // js/io/importers-more.js
    IOXUI: () => ImportUI, // js/io/import-ui.js
  };
  Object.keys(ALIASES).forEach(k => Object.defineProperty(window, k, { get() { try { return ALIASES[k](); } catch (e) { return undefined; } } }));
})();
