"use strict";
/* Ratchet on blocking file calls in the sync server (clean code audit SRV-16).

   SIO-01  the fs.*Sync( calls in each file of server/src are at most the number in test/sync-io-baseline.json, and a
           file not listed there has none. Each call blocks every other request while it runs; most are at start-up or
           in command-line tools, so the ratchet stops new ones on request paths without forcing a rewrite. When a
           number falls, lower it in the baseline (the failure message says so); never raise one.

   Run: cd server && node --test test/sync-io.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
const BASE = path.join(__dirname, "sync-io-baseline.json");

function counts() {
  const out = {};
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".js")) {
        const n = (fs.readFileSync(p, "utf8").match(/\bfs\.[a-zA-Z]+Sync\(/g) || []).length;
        if (n) out[path.relative(SRC, p).split(path.sep).join("/")] = n;
      }
    }
  })(SRC);
  return out;
}

test("SIO-01 fs.*Sync( calls per file in server/src do not rise above the baseline", () => {
  const base = JSON.parse(fs.readFileSync(BASE, "utf8")).files;
  const now = counts();
  const over = Object.keys(now).filter(f => now[f] > (base[f] || 0)).map(f => `${f}: ${now[f]} (baseline ${base[f] || 0})`);
  assert.deepEqual(over, [], "new blocking file calls; use fs.promises on request paths");
  const fell = Object.keys(base).filter(f => (now[f] || 0) < base[f]).map(f => `${f}: ${now[f] || 0} (baseline ${base[f]})`);
  if (fell.length) console.log("SIO-01: lower these in test/sync-io-baseline.json: " + fell.join(", "));
});
