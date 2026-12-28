/* Architecture rule for the AI gate (js/core/core-state.js aiGate: no model call in the sample-data sandbox or while locked;
 * secrets redacted). A provider call is a request to the model provider; it may only sit inside a function that applies
 * the gate first, so a new caller cannot skip it. Behaviour: test/ai-gate.smoke.js.
 *   AIG-U01 js/ai/ai-writer.js: every provider call (postJSON / timedFetch to the provider) is inside a known function;
 *           the image and speech functions call gate( before it; webText is reached only from gated paths
 *   AIG-U01b js/ai/voice-capture.js (it replaces AFA.transcribe): its provider calls come after aiGate(
 *   AIG-U02 app/js: models are called only through CAP.sample (gated in core.js): nothing calls CAP.raw, sets CAP.gated, or
 *           keeps the claude.ai sampler outside core.js
 *   AIG-U03 the rule sees a provider call placed in a new function (it fails on such a call)
 * Run: node app/test/ai-gate.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { strip } = require("../../scripts/strip-comments.js");

const JS = path.join(__dirname, "..", "js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const read = f => strip(fs.readFileSync(path.join(JS, f), "utf8"));

/** The name of the function (declaration, or const / property arrow or function) that encloses offset i of src. */
function enclosing(src, i) {
  const re = /(?:async\s+)?function\s+([\w$]+)\s*\(|(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>|\b([\w$]+)\s*:\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/g;
  let best = null, m;
  while ((m = re.exec(src)) && m.index < i) {
    // the body that starts here: balanced braces (or one expression) after the head
    let j = re.lastIndex;
    if (/function/.test(m[0])) { let d = 1; while (d && j < src.length) { if (src[j] === "(") d++; else if (src[j] === ")") d--; j++; } } // past the parameters
    while (/\s/.test(src[j])) j++;
    if (src[j] === "{" || /function/.test(m[0])) { if (src[j] !== "{") j = src.indexOf("{", j); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}" && !--d) break; } if (i < k) best = { name: m[1] || m[2] || m[3], start: j }; }
    else { let d = 0, k = j; for (; k < src.length; k++) { const c = src[k]; if ("([{".includes(c)) d++; else if (")]}".includes(c)) { if (!d) break; d--; } else if ((c === ";" || c === ",") && !d) break; } if (i < k) best = { name: m[1] || m[2] || m[3], start: j }; }
  }
  return best;
}
/** Every provider call in src → [{fn, start, at}] (the definitions of postJSON / timedFetch excluded). */
const providerCalls = src => [...src.matchAll(/\b(postJSON|timedFetch)\s*\(/g)].filter(m => !/function\s+$/.test(src.slice(Math.max(0, m.index - 20), m.index))).map(m => Object.assign({ at: m.index }, enclosing(src, m.index)));
// the provider functions and what each must show before its call: gate( (image and speech), or nothing because it sends no
// user content (listModels) or is reached only through a gated path (webText, checked below); postJSON wraps timedFetch
const ALLOWED = { webText: null, generateImage: "gate(", editImage: "gate(", transcribe: "gate(", listModels: null, postJSON: null };
/** Problems with the provider calls of src. */
function check(src) {
  const bad = [];
  for (const c of providerCalls(src)) {
    if (!c.name || !(c.name in ALLOWED)) { bad.push("provider call outside the gated functions: " + (c.name || "?") + " @" + c.at); continue; }
    const need = ALLOWED[c.name]; if (need && !src.slice(c.start, c.at).includes(need)) bad.push(c.name + " calls the provider before " + need);
  }
  // webText: only from ask (after prepare) and the own-key adapter (installed as CAP.sample, so gated; askJSON uses it after prepare)
  for (const m of src.matchAll(/\bwebText\s*\(/g)) { const e = enclosing(src, m.index); if (e && !["webText", "ask", "json", "text", "webAdapter"].includes(e.name) && !/function\s+$/.test(src.slice(m.index - 20, m.index))) bad.push("webText called from " + e.name); }
  return bad;
}

const writer = read("ai/ai-writer.js");

ok("AIG-U01 ai-writer.js: provider calls only inside the gated functions", () => {
  const calls = providerCalls(writer);
  assert.ok(calls.length >= 5, "found the provider calls: " + calls.length);
  assert.deepEqual(check(writer), []);
  assert.match(writer, /const prepare = input => \{ input = gate\(input\)/, "ask and askJSON gate through prepare");
});

ok("AIG-U01b voice-capture.js: its speech-to-text provider calls are gated", () => {
  const vc = read("ai/voice-capture.js"); const bad = [];
  const calls = [...vc.matchAll(/\btfetch\s*\(/g)].map(m => Object.assign({ at: m.index }, enclosing(vc, m.index))).filter(c => c.name !== "tfetch");
  assert.ok(calls.length >= 2, "found the provider calls");
  for (const c of calls) {
    if (c.name === "transcribe") { if (!/aiGate\(/.test(vc.slice(c.start, c.at))) bad.push("transcribe calls the provider before aiGate("); }
    else if (c.name === "geminiTranscribe") { for (const m of vc.matchAll(/\bgeminiTranscribe\s*\(/g)) { const e = enclosing(vc, m.index); if (e && e.name !== "geminiTranscribe") { if (e.name !== "transcribe" || !/aiGate\(/.test(vc.slice(e.start, m.index))) bad.push("geminiTranscribe reached before aiGate( from " + e.name); } } }
    else bad.push("provider call outside the gated functions: " + c.name);
  }
  assert.deepEqual(bad, []);
});

ok("AIG-U02 models are called only through the gated CAP.sample", () => {
  const files = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith(".js")) files.push(p); } })(JS);
  const bad = [];
  for (const f of files) {
    const rel = path.relative(JS, f).replace(/\\/g, "/"); const s = strip(fs.readFileSync(f, "utf8"));
    if (/CAP\.raw\s*(?:\(|\.\s*(?:json|text)\s*\()/.test(s)) bad.push(rel + ": calls CAP.raw");
    if (rel !== "core/core-state.js" && /CAP\.gated\s*=/.test(s)) bad.push(rel + ": sets CAP.gated");
    for (const m of s.matchAll(/\.use\(\s*["']sample["']\s*\)/g)) if (rel !== "core/core-state.js" && !/^\)?\s*\.then\(\s*\(\)\s*=>/.test(s.slice(m.index + m[0].length))) bad.push(rel + ": keeps the claude.ai sampler");
  }
  assert.deepEqual(bad, []);
  const core = read("core/core-state.js");
  assert.match(core, /set sample\(s\) \{ this\.raw = s; this\.gated = s && Object\.assign\(typeof s == "function" \? \(x, o\) => s\(aiGate\(x\), o\)/, "CAP.sample wraps the sampler in aiGate");
});

ok("AIG-U03 the rule fails on a provider call placed outside the gated functions", () => {
  const extra = writer.replace("async function listModels() {", "async function sneak(p) { return postJSON(base(cfg()) + \"/x\", {}, { p }); }\n  async function listModels() {");
  assert.ok(check(extra).some(x => /outside the gated functions: sneak/.test(x)), "a new provider function is caught");
  const ungated = writer.replace(/prompt = gate\(String\(prompt \|\| ""\)\); T\.prompts\.push\(prompt\);\n(\s*const c = cfg\(\);\n\s*const j = await postJSON)/, "$1");
  assert.notEqual(ungated, writer, "the test edit applies");
  assert.ok(check(ungated).some(x => /generateImage calls the provider before gate/.test(x)), "generateImage without its gate is caught");
});

console.log(`ai-gate.test.js: ${n} checks passed`);
