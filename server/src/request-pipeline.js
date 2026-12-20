"use strict";
/**
 * The request pipeline (clean code audit SRV-02 step 3): an ordered list of named stages, each async (rc) → true when it
 * answered the request. run(rc) calls them in order and stops at the first that answers; a stage that throws ends the
 * request with that error (src/app.js turns it into the answer). rc is the request's shared state ({req, res, url, p, ip,
 * …}); a stage may set a field that later stages read. The list is built once, at start; its names must be unique.
 *
 * Loaded by: src/app.js (route). Tests: server/test/request-pipeline.test.js, server/test/refusal-order.test.js.
 */

/** [{name, run}] → {names, run(rc) → Promise<string | null>} (the name of the stage that answered, or null). */
function createPipeline(stages) {
  const seen = new Set();
  for (const s of stages) {
    if (!s || typeof s.name !== "string" || !s.name || typeof s.run !== "function") throw new Error("a pipeline stage needs a name and a run function");
    if (seen.has(s.name)) throw new Error("two pipeline stages are named " + s.name);
    seen.add(s.name);
  }
  const list = stages.slice();
  return {
    names: list.map(s => s.name),
    async run(rc) {
      for (const s of list) if (await s.run(rc) === true) return s.name;
      return null;
    },
  };
}

module.exports = { createPipeline };
