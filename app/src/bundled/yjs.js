/* The Yjs library for the ES module sources in app/src/lib when Node runs them as modules (scripts/esm-lib.test.js):
 * the default export is app/lib/yjs.js, the npm packages joined by scripts/lib-bundle.js. The generated app/lib files do
 * not load this file: scripts/esm-lib.js turns `import Y from "../bundled/yjs.js"` into the page global TrellisY, or
 * require("./yjs.js") in Node. The type check reads yjs.d.ts beside it instead.
 * Tests: scripts/esm-lib.test.js (ESM-02), app/test/live-text.test.js. */
import { createRequire } from "node:module";
export default createRequire(import.meta.url)("../../lib/yjs.js");
