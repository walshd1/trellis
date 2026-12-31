/* The fuzz engine (docs/testing-fuzz.md "How it works"): makes one input per (seed, target, iteration), runs it against a
 * target with a prototype-pollution guard, classifies the outcome, de-duplicates failures by signature and minimises them.
 *   loadTarget(name)                  → the target module (scripts/fuzz/targets/<name>.js) with its corpus loaded once
 *   makeInput(target, seed, iter)     → the input (corpus entries first, then mutations; or the target's own generate())
 *   runOne(target, input)             → null when the target behaved, else {sig, name, message, stack}
 *   minimise(target, input, sig, beat) → a smaller input that fails with the same signature (bounded attempts)
 *   encode(v) / decode(j)             fixture codec: Uint8Array ↔ {"$b64"}, everything else JSON (own __proto__ keys kept)
 *   TARGETS                           the target names, in the order the runner uses
 * A target: {name, corpus() → [input], run(input) (throws or rejects on a bug; may be async), allowed(err)? (an expected,
 * documented error such as "not a ZIP file"), generate(rng, corpus, M)?, ci?: iterations in CI mode, mode?: "main" (runs in the
 * runner's thread: server, browser), setup?/teardown?, timeoutMs?}.
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";
const path = require("node:path");
const { rngFor } = require("./rng.js");
const M = require("./mutate.js");
const { PropertyError, protoGuard } = require("./check.js");

const TARGETS = ["csv", "importers", "importers-more", "jira-omni", "plane", "taskwarrior", "ics", "zip", "odf", "parse", "recur",
  "formula", "citations", "search-query", "cli", "slip-box", "canvas", "small-readers",
  "safejson", "sync-merge", "crdt-fields", "sync-delta", "roster", "device-auth", "webauthn", "cbor", "replica", "inert", "account-zip", "ical", "kafka-codec", "amqp-codec", "dav-xml", "imap-reader", "server", "sanitizer", "settings-file"];

const cache = new Map();
/** The target module by name, its corpus computed once. */
function loadTarget(name) {
  if (cache.has(name)) return cache.get(name);
  const t = require(path.join(__dirname, "..", "targets", name + ".js"));
  t.name = t.name || name;
  t._corpus = t.corpus();
  cache.set(name, t);
  return t;
}

/** The input of one iteration: the corpus entries first (unchanged), then mutations of them (or the target's generator). */
function makeInput(t, seed, iter) {
  const rng = rngFor(seed, t.name, iter), c = t._corpus;
  if (t.generate) return t.generate(rng, c, M, iter);
  if (iter < c.length) return c[iter];
  return M.mutate(rng, c[rng.int(c.length)], c);
}

/** By default only plain Error (and subclasses other than the built-in programming errors) is an allowed, handled failure. */
const BUG_ERRORS = new Set(["TypeError", "RangeError", "ReferenceError", "SyntaxError", "EvalError", "URIError", "PropertyError", "InternalError"]);
const defaultAllowed = e => e instanceof Error && !BUG_ERRORS.has(e.name) && !BUG_ERRORS.has(e.constructor && e.constructor.name);

/** A failure's signature: the error class, its message with numbers and quoted parts blanked, and the first app frame. */
function signature(e) {
  const msg = String(e && e.message || e).split("\n")[0].replace(/^(Cannot use 'in' operator to search for '[^']*') in .*$/, "$1 in _").replace(/^(.{0,40}?) is not (a function|iterable|valid JSON).*$/, "_ is not $2").replace(/"[^"]*"|“[^”]*”|'[^']*'/g, "_").replace(/\d+/g, "N").slice(0, 120);
  const frame = (String(e && e.stack || "").split("\n").find(l => /\/(app|server)\/(js|lib|src|vendor)\//.test(l)) || "").replace(/:\d+:\d+\)?$/, "").replace(/^.*\/(app|server)\//, "$1/").trim();
  return `${e && e.name || "Error"}: ${msg} @ ${frame}`;
}

/** Run one input; null when the target behaved (returned, or threw an allowed error), else the failure. */
async function runOne(t, input) {
  const guard = protoGuard();
  let fail = null;
  try { await t.run(input); }
  catch (e) {
    const allowed = !(e instanceof PropertyError) && (t.allowed ? t.allowed(e) : defaultAllowed(e));
    if (!allowed) fail = e instanceof Error ? e : Object.assign(new Error(String(e)), { name: "NonError" });
  }
  try { guard.check(); } catch (e) { fail = fail || e; }
  return fail && { sig: signature(fail), name: fail.name, message: String(fail.message).slice(0, 500), stack: String(fail.stack || "").split("\n").slice(0, 8).join("\n") };
}

/** Smaller candidates of an input: halves and chunks removed (text, bytes, arrays), keys dropped, leaves emptied. */
function* shrinkCandidates(v) {
  if (typeof v === "string" || v instanceof Uint8Array) {
    const len = v.length;
    for (let size = Math.max(1, len >> 1); size >= 1; size >>= 1) {
      for (let at = 0; at < len; at += size) yield v instanceof Uint8Array ? concat(v.subarray(0, at), v.subarray(at + size)) : v.slice(0, at) + v.slice(at + size);
      if (size === 1) break;
    }
    return;
  }
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) {
    for (let size = Math.max(1, v.length >> 1); size >= 1; size >>= 1) { for (let at = 0; at < v.length; at += size) yield v.slice(0, at).concat(v.slice(at + size)); if (size === 1) break; }
  } else for (const k of Object.keys(v)) { const o = M.clone(encode(v)); delete o[k]; yield decode(o); }
  // shrink inside each child
  for (const k of Object.keys(v)) for (const c of shrinkCandidates(v[k])) { const o = Array.isArray(v) ? v.slice() : Object.assign(Object.create(null), v); Object.defineProperty(o, k, { value: c, enumerable: true, writable: true, configurable: true }); yield Array.isArray(v) ? o : decode(encode(o)); }
}
const concat = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

/** Greedy minimisation: take the first smaller candidate that fails with the same signature, until none does or the budget ends. */
async function minimise(t, input, sig, beat = () => {}, budget = { tries: 600, ms: 15000 }) {
  let cur = input, tries = 0;
  const t0 = Date.now();
  let improved = true;
  while (improved && tries < budget.tries && Date.now() - t0 < budget.ms) {
    improved = false;
    for (const c of shrinkCandidates(cur)) {
      if (++tries > budget.tries || Date.now() - t0 > budget.ms) break;
      beat();
      const r = await runOne(t, c);
      if (r && r.sig === sig) { cur = c; improved = true; break; }
    }
  }
  return cur;
}

/** Fixture codec: bytes as {"$b64": …}; JSON.parse on the way back keeps own "__proto__" keys as data. */
function encode(v) {
  if (v instanceof Uint8Array) return { $b64: Buffer.from(v).toString("base64") };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) Object.defineProperty(o, k, { value: encode(v[k]), enumerable: true, writable: true, configurable: true }); return o; }
  if (typeof v === "number" && !Number.isFinite(v)) return { $num: String(v) };
  return v;
}
/** The inverse of encode. */
function decode(j) {
  if (Array.isArray(j)) return j.map(decode);
  if (j && typeof j === "object") {
    const keys = Object.keys(j);
    if (keys.length === 1 && keys[0] === "$b64") return new Uint8Array(Buffer.from(j.$b64, "base64"));
    if (keys.length === 1 && keys[0] === "$num") return Number(j.$num);
    const o = {}; for (const k of keys) Object.defineProperty(o, k, { value: decode(j[k]), enumerable: true, writable: true, configurable: true }); return o;
  }
  return j;
}

module.exports = { TARGETS, loadTarget, makeInput, runOne, minimise, signature, encode, decode, defaultAllowed, shrinkCandidates };
