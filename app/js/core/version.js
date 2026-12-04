/* App version for the artifact and the browser build. Kept in sync with package.json by scripts/build-web.js.
 * Loaded by a classic script tag in index.html before core.js (global TRELLIS_VERSION, shown in About and used for the
 * update check); Node: module.exports. No ACT, hooks or settings. Tests: test/parity3.smoke.js (About shows the version),
 * scripts/build-web.test.js. */
var TRELLIS_VERSION = "2.0.0-beta.1";
if (typeof module !== "undefined") module.exports = TRELLIS_VERSION;
