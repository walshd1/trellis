"use strict";
/* One way for a test to skip a check whose prerequisite is missing (the server/ checkout, the vendored libraries in
 * app/vendor, a git checkout), so that a skip is never silent:
 *
 *   const { skip } = require("./skip-lib.js");
 *   if (!has) return skip("e2e-spaces-hostile.test.js", "no server/ checkout");
 *
 * skip() prints "SKIP <id>: <reason>", which scripts/run-tests.js counts and lists in its summary. With
 * TRELLIS_NO_SKIP=1 (set in CI, where every prerequisite exists) it throws instead, so a check that should have run
 * fails the suite rather than passing without running. Checks that need a tool CI does not install (LibreOffice) do
 * not use it. */

/** Report a skipped check → undefined (so `return skip(...)` ends the check). Throws under TRELLIS_NO_SKIP=1. */
function skip(id, reason) {
  const line = `SKIP ${id}: ${reason}`;
  if (noSkip()) throw new Error(`${line} (TRELLIS_NO_SKIP=1: a skipped check fails)`);
  console.log(line);
}
const noSkip = () => process.env.TRELLIS_NO_SKIP === "1";

module.exports = { skip, noSkip };
