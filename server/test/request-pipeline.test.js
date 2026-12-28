"use strict";
/**
 * The request pipeline (src/request-pipeline.js) and the order of the app's stages (src/request-stages.js; clean code
 * audit SRV-02 steps 3 and 5). A change of the order is a change of which check answers first: it must be made here on purpose, next
 * to test/refusal-order.test.js. Ids: RP-01 to RP-03.
 */
const test = require("node:test");
const assert = require("node:assert");
const { createPipeline } = require("../src/request-pipeline");
const { startApp } = require("./helpers");

test("RP-01 stages run in order until one answers; a throw ends the request; nothing answering gives null", async () => {
  const seen = [];
  const mk = (name, answer) => ({ name, run: async rc => { seen.push(name); rc.n = (rc.n || 0) + 1; if (answer instanceof Error) throw answer; return answer; } });
  const p = createPipeline([mk("a", false), mk("b", undefined), mk("c", true), mk("d", true)]);
  const rc = {};
  assert.strictEqual(await p.run(rc), "c");
  assert.deepStrictEqual(seen, ["a", "b", "c"]); assert.strictEqual(rc.n, 3, "stages share rc");
  assert.deepStrictEqual(p.names, ["a", "b", "c", "d"]);
  await assert.rejects(createPipeline([mk("x", new Error("boom")), mk("y", true)]).run({}), /boom/);
  assert.strictEqual(await createPipeline([mk("z", 1)]).run({}), null, "only true answers");
});

test("RP-02 a stage needs a unique name and a run function", () => {
  assert.throws(() => createPipeline([{ name: "a", run: async () => true }, { name: "a", run: async () => true }]), /two pipeline stages/);
  assert.throws(() => createPipeline([{ name: "", run: async () => true }]), /needs a name/);
  assert.throws(() => createPipeline([{ name: "a" }]), /needs a name/);
});

test("RP-03 the app's stages, in the order of the checks", async () => {
  const h = await startApp({});
  try {
    assert.deepStrictEqual(h.app.stages, [
      "signing", "admin", "accountApi", "stripeWebhook", "accountsReady", "publicApi", "headers", "options", "ready", "health",
      "replica", "haGate", "signalOnly", "perIpLimit", "edge", "pushHooks", "omni", "workspace", "published", "connect",
      "emailIn", "join", "pairRequest", "v1", "wellKnown", "dav", "calendar", "mcp", "broker", "webapp", "notFound",
    ]);
  } finally { await h.close(); }
});
