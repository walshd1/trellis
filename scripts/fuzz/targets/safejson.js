/* Fuzz target "safejson": SafeJSON (lib/sync-merge.js safeJSON), the one parser for JSON from outside — parse with the
 * want / schema options, or() and check() with mutated shapes. Inputs {text, opts}; corpus: the JSON strings of
 * test/safe-json.test.js and test/sync-merge.test.js and the JSON fixtures, with the settings-like schema of SJ-09.
 * Properties: never throws; a refusal has a known code; an accepted value is plain data with no prototype key at any depth
 * and survives JSON.stringify → parse unchanged; text that JSON.parse reads within the limits (no Infinity, not too deep) is
 * accepted (no false refusal); check() gives a value of the requested shape (or undefined) and a list of issues.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const SM = require("../../../app/lib/sync-merge.js");
const H = require("../lib/harvest.js");
const { assert, plainData } = require("../lib/check.js");
const SJ = SM.safeJSON;

const CODES = new Set(["type", "size", "depth", "nodes", "syntax", "schema", "number"]);
const SHAPE = { type: "object", keys: { theme: { type: "string", enum: ["light", "dark"] }, n: { type: "integer", min: 0, max: 10 }, f: { type: "number" }, b: { type: "boolean" },
  s: { type: "string", max: 5 }, list: { type: "array", max: 3, items: { type: "string" } }, map: { type: "object", values: { type: "number" } }, nul: { type: "string", nullable: true },
  either: { type: ["string", "number"] } } };
/** JSON texts: string literals of the safe-json and sync-merge tests that look like JSON, and the JSON fixtures. */
function corpus() {
  const texts = H.stringsOf("safe-json.test.js", 2).concat(H.stringsOf("sync-merge.test.js", 8)).filter(t => /^\s*[[{"]/.test(t));
  const dir = path.join(H.TEST, "fixtures", "io");
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".json"))) texts.push(fs.readFileSync(path.join(dir, f), "utf8").slice(0, 200000));
  texts.push(H.fixture("tw-export.json"), JSON.stringify({ theme: "dark", n: 3, f: 1.5, b: false, s: "abc", list: ["a", 1], map: { x: 1, y: "no" }, nul: null, either: 2, extra: 1 }));
  return [...new Set(texts)].map((text, i) => ({ text, opts: i % 3 === 0 ? { schema: SHAPE } : i % 3 === 1 ? { want: "object" } : null }));
}
/** No "__proto__" / "constructor" / "prototype" key anywhere in v. */
function noProtoKeys(v, d = 0) {
  if (!v || typeof v !== "object" || d > 300) return;
  for (const k of Object.keys(v)) { assert(!SM.UNSAFE_KEY(k), "a prototype key survived: " + k); noProtoKeys(v[k], d + 1); }
}
/** Nesting depth of a parsed value (bounded walk). */
function depthOf(v, d = 0) { if (!v || typeof v !== "object" || d > 400) return d; let m = d; for (const k of Object.keys(v)) m = Math.max(m, depthOf(v[k], d + 1)); return m; }

module.exports = {
  ci: 1500,
  corpus,
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const b = c[rng.int(c.length)];
    let text = b.text;
    if (rng.chance(0.5)) { try { text = JSON.stringify(M.mutateValue(rng, JSON.parse(text), c.map(x => x.text))); } catch (e) { text = M.mutateText(rng, text, c.map(x => x.text)); } }
    else text = M.mutateText(rng, text, c.map(x => x.text));
    let opts = b.opts;
    // schemas are the app's own code (trusted): the shape is varied, never mutated (a mutated enum: 5 is not a list)
    if (rng.chance(0.2)) opts = { schema: rng.chance(0.5) ? SHAPE : Object.assign({}, SHAPE, { extra: "keep" }) };
    if (rng.chance(0.1)) opts = { want: rng.pick(["object", "array", "x"]), maxDepth: rng.int(300), maxNodes: rng.int(1e5) };
    if (rng.chance(0.05)) text = M.nastyValue(rng);
    return { text, opts };
  },
  run(x) {
    const r = SJ.parse(x.text, x.opts);
    assert(r && typeof r.ok === "boolean", "parse gives {ok}");
    if (!r.ok) {
      assert(r.value === undefined && r.error && CODES.has(r.error.code) && typeof r.error.message === "string", "a refusal has a known code: " + JSON.stringify(r.error));
      if (typeof x.text === "string" && !x.opts) {
        let v, ok = true; try { v = JSON.parse(x.text.replace(/^﻿/, "")); } catch (e) { ok = false; }
        if (ok && depthOf(v) < 200 && x.text.length < SJ.LIMITS.maxBytes && !/[0-9][eE]|\d{300}/.test(x.text)) assert(false, "JSON that JSON.parse reads was refused: " + r.error.code);
      }
      return;
    }
    plainData(r.value, "safejson");
    noProtoKeys(r.value);
    assert(Array.isArray(r.issues) && Array.isArray(r.dropped), "issues and dropped are lists");
    const again = SJ.parse(JSON.stringify(r.value), x.opts && x.opts.want ? { want: x.opts.want } : undefined);
    assert(again.ok && JSON.stringify(again.value) === JSON.stringify(r.value), "an accepted value survives stringify → parse");
    if (x.opts && x.opts.schema) { const c2 = SJ.check(r.value, x.opts.schema); assert(Array.isArray(c2.issues), "check gives issues"); }
    const c = SJ.check(r.value, SHAPE);
    assert(c && Array.isArray(c.issues), "check gives issues");
    if (c.value !== undefined) { assert(c.value && typeof c.value === "object" && !Array.isArray(c.value), "check gives an object for an object shape"); for (const k of Object.keys(c.value)) assert(Object.prototype.hasOwnProperty.call(SHAPE.keys, k), "check keeps only known keys: " + k); }
    assert(SJ.or(x.text, "FALLBACK", x.opts) !== "FALLBACK", "or() agrees with parse()");
  },
};
