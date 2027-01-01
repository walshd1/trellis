/* Every regular expression of the app and the server stays fast on hostile text: notes, imports, e-mail and synced data are untrusted,
 * and one pattern whose time grows with the square of the text freezes the page (or the server) on a long line.
 *   RXS-01 each pattern that repeats something (a literal, or new RegExp of a fixed text) is timed on texts made from its own parts:
 *          one part over and over, two parts in turn, and a prefix followed by a repeat. Twice the text may take twice the time, not
 *          four times (asked of two sizes: a pattern with a length limit grows that way only up to the limit).
 *   RXS-02 the timing finds a known slow pattern (the test can fail)
 * The lint (npm run lint:regex) knows most of these shapes; this test also finds those it does not. What to do with a slow one: say after
 * the opening that no unclosed opening stands before it, \[(?<!\[[^\]]*?\[)[^\]]*\]\(, or that a run starts here, (?<!\s)\s+$.
 * Run: node app/test/regex-speed.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { Worker, isMainThread, parentPort } = require("node:worker_threads");
const { performance } = require("node:perf_hooks");

const ROOT = path.join(__dirname, "..", "..");
const SIZE = 20000, BUDGET_MS = 160, SHARE = { "\\s": " ", "\\d": "1", "\\w": "a", "\\n": "\n", "\\t": "\t", "\\S": "a", "\\D": "a", "\\W": "-" };

/** Patterns that only ever see a short text: file → why. */
const SHORT = { "app/js/views/filter-autocomplete.js": "the last 2,000 characters before the caret" };

/** The parts of a pattern as text: its literal runs and up to eight members of each character class. */
function partsOf(source) {
  const plain = source.replace(/\\[bBdDwWsSnrtfv0]|\\u\{?[0-9a-fA-F]{4,6}\}?|\\p\{[^}]*\}|\\x../g, m => SHARE[m] || (m.startsWith("\\u") ? String.fromCodePoint(parseInt(m.replace(/[^0-9a-fA-F]/g, ""), 16)) : ""))
    .replace(/\(\?(?:<?[=!]|:|<\w+>)/g, "(");
  const parts = new Set(), unescape = t => t.replace(/\\(.)/g, "$1");
  for (const t of plain.match(/\[(?:\\.|[^\]\\])*\]|\\.|[^\\()[\]{}|*+?^$.]+|./g) || []) {
    if (t[0] === "[" && t.length > 2) [...unescape(t.slice(1, -1).replace(/^\^/, ""))].slice(0, 8).forEach(c => parts.add(c));
    else if (t.length > 1 || !/[()[\]{}|*+?^$.]/.test(t)) parts.add(unescape(t));
  }
  return [...parts].filter(Boolean).slice(0, 24);
}
/** The texts to try, as [prefix, repeated part]; the likeliest first. */
function attacks(source) {
  const own = partsOf(source), all = [...new Set([...own, " ", "a", "1", "\n", "\t", "-"])], out = all.map(x => ["", x]);
  for (let i = 1; i < Math.min(own.length, 8); i++) { const pre = own.slice(0, i).join(""); out.push(["", pre + own[i]], [pre, own[i]], [pre, " "], [pre, "a"]); }
  own.forEach(x => all.slice(0, 16).forEach(y => out.push(["", x + y])));
  return out;
}
/** The attack text that makes the pattern's time grow faster than the text, as a message, or "". */
function slowOn({ source, flags }) {
  const re = new RegExp(source, flags.includes("g") ? flags : flags + "g"), until = performance.now() + BUDGET_MS;
  const time = ([pre, part], size) => { const text = pre + part.repeat(Math.ceil(size / part.length)) + "\u0001!"; const t = performance.now(); text.replace(re, ""); return performance.now() - t; };
  const best = (a, size) => Math.min(time(a, size), time(a, size), time(a, size));
  for (const a of attacks(source)) {
    if (time(a, SIZE) > 8 && best(a, SIZE) > 8) { const one = best(a, SIZE), two = best(a, 2 * SIZE); if (two > 2.8 * one && best(a, 4 * SIZE) > 2.8 * two) return `${Math.round(one)} ms, twice the text ${Math.round(two)} ms on ${JSON.stringify(a[0])} + ${JSON.stringify(a[1])} repeated`; }
    if (performance.now() > until) break;
  }
  return "";
}
if (!isMainThread) { parentPort.on("message", list => parentPort.postMessage(list.map(slowOn))); return; }

/** Every different repeating pattern in the source files → [{source, flags, at}]. */
function patterns() {
  const acorn = require("acorn"), seen = new Map();
  const files = ["app/js", "app/src", "server/src"].flatMap(d => fs.readdirSync(path.join(ROOT, d), { recursive: true }).filter(f => f.endsWith(".js")).map(f => path.posix.join(d, f.split(path.sep).join("/"))));
  const visit = (n, file) => {
    const fixed = (n.type === "NewExpression" || n.type === "CallExpression") && n.callee.name === "RegExp" && n.arguments[0] && typeof n.arguments[0].value === "string";
    const re = n.regex || (fixed && { pattern: n.arguments[0].value, flags: (n.arguments[1] && n.arguments[1].value) || "" });
    if (re && /[*+]|\{\d*,/.test(re.pattern) && !seen.has(re.pattern + "/" + re.flags)) seen.set(re.pattern + "/" + re.flags, { source: re.pattern, flags: re.flags, at: file + ":" + n.loc.start.line });
    for (const k in n) { const v = n[k]; if (k === "loc" || k === "regex" || !v || typeof v !== "object") continue; (Array.isArray(v) ? v : [v]).forEach(x => x && x.type && visit(x, file)); }
  };
  for (const f of files) visit(acorn.parse(fs.readFileSync(path.join(ROOT, f), "utf8"), { ecmaVersion: "latest", sourceType: f.startsWith("app/src/") ? "module" : "script", locations: true, allowReturnOutsideFunction: true, allowHashBang: true }), f);
  return [...seen.values()];
}
/** Time the patterns in a worker; one that never comes back is stopped and named. */
function timed(list) {
  return new Promise((resolve, reject) => {
    const out = [], chunk = 20; let i = 0, size = chunk, w, timer;
    const start = () => { w = new Worker(__filename); w.on("error", reject); w.on("message", r => { clearTimeout(timer); r.forEach((m, k) => m && out.push(list[i + k].at + " /" + list[i + k].source.slice(0, 120) + "/: " + m)); i += size; next(); }); };
    const next = () => {
      if (i >= list.length) { w.terminate(); resolve(out); return; }
      if (i % chunk === 0) size = chunk;
      const part = list.slice(i, i + size); size = part.length;
      timer = setTimeout(() => { w.terminate(); start(); if (size === 1) { out.push(list[i].at + " /" + list[i].source.slice(0, 120) + "/: never ends"); i++; } size = 1; next(); }, size === 1 ? 20000 : 60000);
      w.postMessage(part);
    };
    start(); next();
  });
}
(async () => {
  const known = await timed([{ source: "\\[[^\\]]*\\]\\(", flags: "g", at: "probe" }]);
  assert.strictEqual(known.length, 1, "a known slow pattern is found"); console.log("  ok - RXS-02 the timing finds a known slow pattern");
  const all = patterns(), list = all.filter(p => !SHORT[p.at.replace(/:\d+$/, "")]); assert.ok(list.length > 1200, "the patterns were read: " + list.length);
  Object.keys(SHORT).forEach(f => assert.ok(all.some(p => p.at.startsWith(f + ":")), f + " is no longer there: take it off the list"));
  const half = Math.ceil(list.length / 2), slow = (await Promise.all([timed(list.slice(0, half)), timed(list.slice(half))])).flat();
  assert.deepStrictEqual(slow, [], "patterns whose time grows faster than the text");
  console.log("  ok - RXS-01 " + list.length + " patterns stay fast on texts made from their own parts");
  console.log("regex-speed.test.js: 2 checks passed");
})().catch(e => { console.error(e); process.exit(1); });
