/* Fixture for app/test/lazy.smoke.js: the first file of a test Lazy group. Records its load order and registers the real
 * ACT / BODY / settings entries that the group's stubs stand in for. */
"use strict";
(window.__lzOrder = window.__lzOrder || []).push("a");
window.__lzRuns = (window.__lzRuns || 0) + 1;
ACT["lz-t"] = (el, e, c) => { window.__lzActed = (c && c.v) || "yes"; };
BODY["lz-k"] = () => '<p id="lz-real">real body</p>';
window.LZFIX = { settingsHTML: () => '<p id="lz-set">real settings</p>' };
