#!/usr/bin/env node
/* Move strings that only lazily loaded code shows out of the English catalogue (js/i18n/i18n-en.js, with its start-up subset in js/i18n/i18n.js)
 * into locales/lazy.json, and give each call site its English inline, so start-up carries less text (app/test/startup.test.js).
 *   node scripts/i18n-sweep.js           report what would move (nothing is written)
 *   node scripts/i18n-sweep.js --write   move them
 * A key moves only when all of these hold (anything unclear stays embedded):
 *  - its full key appears, quoted, in at least one script under app/js, and in no start-up script (scripts/startup-metrics.js)
 *    nor app/index.html;
 *  - every place it appears is a call the scan understands: LX("key", "English" …) (kept), or L("key" …) / I18n.t("key" …)
 *    (rewritten to LX("key", "English" …)); a key in an array, an attribute or a table stays;
 *  - no script builds keys under it from a prefix ("sync." + k, `sync.${k}`, LXP("sync.") …), since such calls cannot be
 *    seen to carry their English;
 *  - its English has no plural or select form (LX's inline fallback fills {name} only);
 *  - no L-kind helper of its prefix is called with anything but a literal (label(c) builds the key at run time, in any
 *    file, lazy ones included);
 *  - its English does not appear as a bare literal elsewhere (I7s("Done today"), a table label): I7s and the literal
 *    translation (I18nX.lits, js/i18n/languages.js) find the translation through the embedded English value.
 * app/test/lazy-strings.test.js and app/test/parity.smoke.js check the result; app/test/i18n-sweep.test.js the scan. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "..", "app");
const I18N = path.join(APP, "js", "i18n", "i18n.js"), I18N_EN = path.join(APP, "js", "i18n", "i18n-en.js"); // the start-up subset and the whole catalogue
const LAZY = path.join(APP, "locales", "lazy.json");
const { strip: stripComments } = require("./strip-comments.js");

const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The file-local string helpers in src: [{name, prefix, kind, span}]. kind "lx": calls carry their English (LXP("p.") or
 *  (k, fb, v) => LX("p." + k, fb, v)); kind "l": k => L("p." + k) or (k, v) => L / I18n.t("p." + k, v), whose calls the
 *  sweep can rewrite to LX("p.k", "English", v). A name defined twice in a file with different prefixes is no helper. */
function helpers(src) {
  const out = [];
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*LXP\(\s*["'`]([\w.-]+)["'`]\s*\)/g)) out.push({ name: m[1], prefix: m[2], kind: "lx", span: [m.index, m.index + m[0].length] });
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*\(\s*(\w+)\s*,\s*(\w+)\s*(?:,\s*(\w+)\s*)?\)\s*=>\s*LX\(\s*["'`]([\w.-]+)["'`]\s*\+\s*\2\s*,\s*\3\b/g)) out.push({ name: m[1], prefix: m[5], kind: "lx", span: [m.index, m.index + m[0].length] });
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*\(?\s*(\w+)\s*(?:,\s*(\w+)\s*)?\)?\s*=>\s*(?:L|I18n\.t)\(\s*["'`]([\w.-]+)["'`]\s*\+\s*\2\s*(?:,\s*\3\s*)?\)/g)) out.push({ name: m[1], prefix: m[4], kind: "l", span: [m.index, m.index + m[0].length] });
  const pre = {}; out.forEach(h => { (pre[h.name] = pre[h.name] || new Set()).add(h.prefix); });
  return out.filter(h => pre[h.name].size === 1);
}

/** Key prefixes a source builds keys from outside its recognised helpers: "p." + x, `p.${x}`, LXP("p.") passed around. */
function dynamicPrefixes(src, hs = helpers(src)) {
  let s = src; hs.slice().sort((a, b) => b.span[0] - a.span[0]).forEach(h => { s = s.slice(0, h.span[0]) + " ".repeat(h.span[1] - h.span[0]) + s.slice(h.span[1]); });
  const out = new Set();
  for (const m of s.matchAll(/["'`]([\w.-]*\.)["'`]\s*\+/g)) out.add(m[1]);
  for (const m of s.matchAll(/`([\w.-]*\.)\$\{/g)) out.add(m[1]);
  for (const m of s.matchAll(/LXP\(\s*["'`]([\w.-]+)["'`]\s*\)/g)) out.add(m[1]);
  return out;
}

/** The string literal starting at src[i] (after optional spaces and one comma): {start, end, value} or null when it is not a
 *  plain literal ("…", '…', or `…` without ${}). */
function literalAfterComma(src, i) {
  const m = src.slice(i).match(/^\s*,\s*(["'`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/);
  if (!m || (m[1] === "`" && m[2].includes("${"))) return null;
  const body = m[1] === '"' ? m[2] : m[2].replace(/\\(['`])/g, "$1").replace(/(^|[^\\])((?:\\\\)*)"/g, '$1$2\\"');
  try { const value = JSON.parse('"' + body.replace(/\n/g, "\\n") + '"'); const start = i + m[0].length - m[2].length - 2; return { start, end: i + m[0].length, value }; } catch (e) { return null; }
}

/** How a source uses key k: {n, ok, rewrite: [[start, end, replacement]]}; ok false when one use is not a call the scan
 *  understands. hs: the file's helpers; a call helper("rest" …) of a helper with prefix p counts as a use of p + rest. */
function uses(src, k, en, hs = []) {
  let n = 0, ok = true; const rewrite = [];
  // a call that already carries English must carry the catalogue's (the inline text may have drifted from it): rewrite the
  // literal to it, or block the move when it is not a plain literal
  const keepEnglish = at => { const lit = literalAfterComma(src, at); if (!lit) return false; if (lit.value !== en) rewrite.push([lit.start, lit.end, JSON.stringify(en)]); return true; };
  for (const m of src.matchAll(new RegExp("[\"'`]" + reEsc(k) + "[\"'`]", "g"))) {
    n++;
    const before = src.slice(Math.max(0, m.index - 12), m.index); const after = src.slice(m.index + m[0].length, m.index + m[0].length + 3);
    const call = before.match(/(?<![\w.$])(LX|L|I18n\.t)\(\s*$/);
    if (!call) { ok = false; continue; }
    if (call[1] === "LX") { if (!keepEnglish(m.index + m[0].length)) ok = false; continue; } // LX with its English already
    // L("k") / I18n.t("k") [, vars]: becomes LX("k", "English" [, vars]); call.index is where the helper's name starts in `before`
    rewrite.push([m.index - before.length + call.index, m.index + m[0].length, `LX(${JSON.stringify(k)}, ${JSON.stringify(en)}`]);
  }
  for (const h of hs) {
    if (!k.startsWith(h.prefix)) continue;
    const rest = k.slice(h.prefix.length);
    for (const m of src.matchAll(new RegExp("(?<![\\w.$])" + reEsc(h.name) + "\\(\\s*[\"'`]" + reEsc(rest) + "[\"'`]", "g"))) {
      n++;
      if (h.kind === "lx") { if (!keepEnglish(m.index + m[0].length)) ok = false; continue; }
      rewrite.push([m.index, m.index + m[0].length, `LX(${JSON.stringify(k)}, ${JSON.stringify(en)}`]);
    }
  }
  return { n, ok, rewrite };
}

/** The keys that may move, with the rewrites per file: {move: [key], edits: Map(file → [[start, end, text]]), stats}. */
function plan({ EN, files, startup }) {
  files.forEach(f => { f.hs = helpers(f.src); });
  const prefixes = new Set(); files.forEach(f => dynamicPrefixes(f.src, f.hs).forEach(p => prefixes.add(p))); startup.forEach(src => dynamicPrefixes(src).forEach(p => prefixes.add(p)));
  // a helper defined in start-up code: its prefix's keys are shown by start-up code
  const startupHelperPrefixes = startup.flatMap(src => helpers(src).map(h => h.prefix));
  // an L-kind helper called with a non-literal (label(c), .map(label)) builds keys at run time
  files.concat(startup.map(src => ({ src, hs: helpers(src) }))).forEach(f => f.hs.forEach(h => {
    if (h.kind !== "l") return;
    const body = f.src.slice(0, h.span[0]) + f.src.slice(h.span[1]);
    for (const m of body.matchAll(new RegExp("(?<![\\w.$])" + reEsc(h.name) + "\\b(\\s*\\(\\s*[\"'`])?", "g"))) if (!m[1]) { prefixes.add(h.prefix); break; }
  }));
  const pre = [...prefixes].filter(p => p.length > 1);
  // English values used as bare literals (not as the English of an LX call): I7s / I18nX.lits look them up by value
  const bare = new Map();
  files.concat(startup.map(src => ({ src, hs: helpers(src) }))).forEach(({ src, hs }) => {
    const carriers = new Set(["LX", "I7", "LXP"].concat(hs.map(h => h.name)));
    const code = stripComments(src); const lit = "([\"'])((?:\\\\.|(?!\\3)[^\\\\\\n])*)\\3";
    for (const m of code.matchAll(new RegExp("(?<![\\w.$])(I7s)\\(\\s*()" + lit, "g"))) bare.set(m[4], (bare.get(m[4]) || 0) + 1);
    for (const m of code.matchAll(new RegExp("(?<![\\w.$])(\\w+)\\(\\s*[\"'][\\w.-]+[\"']\\s*,\\s*()" + lit, "g"))) if (!carriers.has(m[1])) bare.set(m[4], (bare.get(m[4]) || 0) + 1);
  });
  const move = [], edits = new Map(), why = { startup: 0, unused: 0, dynamic: 0, plural: 0, odd: 0, literal: 0 };
  for (const [k, en] of Object.entries(EN)) {
    if (/\{\s*\w+\s*,\s*(plural|select|selectordinal)\s*,/.test(en)) { why.plural++; continue; }
    if (pre.some(p => k.startsWith(p))) { why.dynamic++; continue; }
    if (en.length > 1 && bare.get(en)) { why.literal++; continue; }
    if (startupHelperPrefixes.some(p => k.startsWith(p))) { why.startup++; continue; }
    if (startup.some(s => new RegExp("[\"'`]" + reEsc(k) + "[\"'`]").test(s))) { why.startup++; continue; }
    const found = files.map(f => [f, uses(f.src, k, en, f.hs)]).filter(([, u]) => u.n);
    if (!found.length) { why.unused++; continue; }
    if (!found.every(([, u]) => u.ok)) { why.odd++; continue; }
    move.push(k);
    found.forEach(([f, u]) => { if (u.rewrite.length) edits.set(f.file, (edits.get(f.file) || []).concat(u.rewrite)); });
  }
  return { move, edits, why };
}

function main() {
  const write = process.argv.includes("--write");
  const M = require("./startup-metrics.js");
  const startupSet = new Set(M.startupScripts().map(f => path.join(APP, f)));
  const all = walk(path.join(APP, "js"));
  const files = all.filter(f => !startupSet.has(f) && f !== I18N && f !== I18N_EN).map(file => ({ file, src: fs.readFileSync(file, "utf8") }));
  const startup = [...startupSet].filter(f => f !== I18N && fs.existsSync(f)).map(f => fs.readFileSync(f, "utf8")).concat([fs.readFileSync(path.join(APP, "index.html"), "utf8")]);
  // lib/ scripts have no LX: a key a lib/ script quotes stays embedded (counted as start-up use)
  walk(path.join(APP, "lib")).forEach(f => startup.push(fs.readFileSync(f, "utf8")));
  delete require.cache[require.resolve(I18N)];
  const EN = require(I18N).EN;
  const p = plan({ EN, files, startup });
  const bytes = p.move.reduce((a, k) => a + JSON.stringify(k).length + JSON.stringify(EN[k]).length + 8, 0);
  console.log(`i18n-sweep: ${p.move.length} of ${Object.keys(EN).length} embedded strings can move (about ${bytes} B of start-up code); kept: ${JSON.stringify(p.why)}; ${[...p.edits.values()].reduce((a, e) => a + e.length, 0)} call sites to rewrite in ${p.edits.size} files`);
  if (!write || !p.move.length) return;
  for (const [file, list] of p.edits) {
    let src = fs.readFileSync(file, "utf8");
    list.sort((a, b) => b[0] - a[0]).forEach(([s, e, t]) => { src = src.slice(0, s) + t + src.slice(e); });
    fs.writeFileSync(file, src);
  }
  const moving = new Set(p.move);
  for (const f of [I18N_EN, I18N]) { // the whole catalogue and its start-up subset (scripts/i18n-embed.js keeps them in step)
    const lines = fs.readFileSync(f, "utf8").split("\n");
    const kept = lines.filter(l => { const m = l.match(/^ {4}"([^"]+)": /); return !(m && moving.has(m[1])); });
    fs.writeFileSync(f, kept.join("\n"));
  }
  require("./i18n-embed.js").pending().filter(t => t.file === I18N).forEach(t => fs.writeFileSync(t.file, t.content)); // trailing commas
  const lazy = JSON.parse(fs.readFileSync(LAZY, "utf8"));
  const have = new Set(lazy.keys); p.move.forEach(k => { if (!have.has(k)) lazy.keys.push(k); });
  fs.writeFileSync(LAZY, JSON.stringify(lazy, null, 2) + "\n");
  console.log(`i18n-sweep: moved ${p.move.length} strings; rewrote ${p.edits.size} files`);
}

if (require.main === module) main();
module.exports = { helpers, dynamicPrefixes, literalAfterComma, uses, plan };
