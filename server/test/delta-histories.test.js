/* Seeded histories of the delta log (src/delta.js), pinned by hash before its long functions were split: every answer, every
   refusal, the order of the writes and the bytes of data.json, delta.json, haves.json and the space memory after every step
   (test/delta-world.js makes them on the real store and merge).
   DHI-01 60 histories of a plain library: pushes, pulls, resends, snapshot exchanges, restricted members, other writers
   DHI-02 60 histories of the encrypted relay: batches, HAVE statements, compaction, a full relay, lost logs
   Each also checks that the histories reach the outcomes they are there for. A wanted change of behaviour changes a hash: look
   at what moved first (run the world on the old and the new src folder and compare the traces), then pin the new one.
   Run: cd server && node --test test/delta-histories.test.js */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { run } = require("./delta-world.js");

const HISTORIES = 60;
/** Runs the histories of a mode → {hash of all traces, seen: how often each outcome came}. */
async function pinned(mode) {
  const h = crypto.createHash("sha256"), seen = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "delta-world-"));
  try {
    for (let seed = 0; seed < HISTORIES; seed++) {
      const one = path.join(dir, String(seed)), r = await run(path.join(__dirname, "../src"), one, seed, mode);
      h.update(r.trace.join("\n")); for (const k of Object.keys(r.seen)) seen[k] = (seen[k] || 0) + r.seen[k];
      fs.rmSync(one, { recursive: true });
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return { hash: h.digest("hex"), seen };
}
const reached = (seen, kinds) => assert.deepEqual(kinds.filter(k => !seen[k]), [], "every outcome is reached: " + JSON.stringify(seen));

test("DHI-01 histories of a plain library give the same answers, writes and files", async () => {
  const r = await pinned("plain");
  reached(r.seen, ["push", "push:changed", "push:epoch", "push:stale", "push:node_key", "push:truncated", "push:gap", "push:need", "step!forbidden", "step!invalid_delta"]);
  assert.equal(r.hash, "c2f31b97eb087aa54613a6de24933918785ba145776ed805cb0439d2c8af9e7a");
});

test("DHI-02 histories of the encrypted relay give the same answers, writes and files", async () => {
  const r = await pinned("enc");
  reached(r.seen, ["push", "push:changed", "push:epoch", "push:stale", "push:node_key", "push:truncated", "step!relay_full", "step!seq_conflict", "step!forbidden"]);
  assert.equal(r.hash, "b39e1b248677f8f5c0c32629e3618cbbfa960139850c880a4f917ccda29583da");
});
