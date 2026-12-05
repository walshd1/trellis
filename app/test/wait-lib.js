/* Condition waits shared by the smoke suites, in place of fixed sleeps that were too short on a busy machine.
 * Used by: wave7-ui (W7U-11), restore-pages (RP-04, RP-06), mindwtr-gaps (MG-08, MG-09), w13-cal (W13C-03, W13C-05), presets
 * (PRE-15), choices (CHO-03), r10-views (R10V-07), r10-presets (R10P-14), io-more (IOP-06), appflowy-editor (AFE-17) smoke suites.
 *
 * lazyIdle(page): resolves once every lazy file the page has asked for (lzSrc / lzJS memo `lzP`, js/core/ui-base.js) has
 *   loaded and the callbacks after it have run, including the ones that ask for more files. Settings pages draw some
 *   sections from lazy files and redraw when each arrives (window.refreshSettings), so an element picked before that can
 *   be replaced under the test.
 * until(page, fn, arg, ms): page.waitForFunction that doesn't throw on timeout (the assertion that follows reports what
 *   is wrong, with its own message).
 */
"use strict";

/** Wait until the page has no lazy file loading (see the header). */
const lazyIdle = page => page.evaluate(async () => {
  for (let i = 0; i < 100; i++) {
    const n = Object.keys(lzP).length;
    await Promise.allSettled(Object.values(lzP)); await new Promise(r => setTimeout(r, 50));
    if (Object.keys(lzP).length === n) return true;
  }
  return false;
});

/** Wait for fn(arg) to be truthy in the page, up to ms (default 10 s); never throws on timeout. */
const until = (page, fn, arg, ms = 10000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

module.exports = { lazyIdle, until };
