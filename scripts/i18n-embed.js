#!/usr/bin/env node
/* Embed app/locales/<code>.json (every language except English) into app/js/i18n-extra.js, between the
 * "ix-catalogues:begin" and "ix-catalogues:end" markers, as JSON strings parsed on first use.
 * The artifact cannot fetch files, so the page needs this embedded copy; test/i18n-extra.test.js checks it matches.
 *   node scripts/i18n-embed.js           rewrite the block
 *   node scripts/i18n-embed.js --check   exit 1 when the block is out of date
 * Also warns about EN keys a locale lacks (the i18n test fails on those unless app/locales/pending.json lists them).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "..", "app");
const FILE = path.join(APP, "js", "i18n-extra.js");
const CODES = ["es", "de", "fr", "pt-BR", "ar", "it", "nl", "pl", "ja", "zh-CN", "ko", "ru", "tr", "fa", "zh-Hant", "hi", "vi", "uk", "cs", "sv", "da", "hu", "id", "th", "el", "ro", "he", "bg", "fi"];

/* One shared key list (the union of the catalogues' keys, in EN order where known) and, per language, the values in
 * that order joined by newlines ("" = missing, falls back to English). Keys are stored once to keep the page small. */
const SEP = "\n";
/* Values may contain line breaks: inside the embedded block a backslash is written as "\\\\" and a line break as "\\n"
 * (js/i18n-extra.js unesc() reverses this when it unpacks a catalogue). */
const esc = v => String(v).replace(/\\/g, "\\\\").replace(/\n/g, "\\n");
const unesc = v => (v.indexOf("\\") < 0 ? v : v.replace(/\\(\\|n)/g, (m, c) => (c === "n" ? "\n" : "\\")));
function catalogues() { const out = {}; CODES.forEach(c => { const f = path.join(APP, "locales", c + ".json"); out[c] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}; }); return out; }
function block() {
  const cats = catalogues();
  const en = JSON.parse(fs.readFileSync(path.join(APP, "locales", "en.json"), "utf8"));
  const keys = []; const seen = new Set();
  Object.keys(en).concat(...CODES.map(c => Object.keys(cats[c]))).forEach(k => { if (!seen.has(k) && CODES.some(c => cats[c][k] !== undefined)) { seen.add(k); keys.push(k); } });
  for (const k of keys) if (k.includes(SEP)) throw new Error("separator in key " + k);
  const lines = [`  CATS.__keys = ${JSON.stringify(keys.join(SEP))};`];
  CODES.forEach(c => { const vals = keys.map(k => { const v = cats[c][k]; if (v === "") throw new Error(`bad value ${c} ${k}`); return v === undefined ? "" : esc(v); }); lines.push(`  CATS[${JSON.stringify(c)}] = ${JSON.stringify(vals.join(SEP))};`); });
  return lines.join("\n");
}
/** Decode the embedded block back into {code: {key: value}} (used by the parity test). */
function decode(CATS) { const keys = CATS.__keys.split(SEP); const out = {}; CODES.forEach(c => { const vals = (CATS[c] || "").split(SEP); const o = {}; keys.forEach((k, i) => { if (vals[i]) o[k] = unesc(vals[i]); }); out[c] = o; }); return out; }
function render(src) {
  const re = /(\/\* ix-catalogues:begin[^\n]*\*\/\n)[\s\S]*?(\s*\/\* ix-catalogues:end \*\/)/;
  if (!re.test(src)) throw new Error("ix-catalogues markers not found in " + FILE);
  return src.replace(re, (m, a, b) => a + block() + b);
}
/** The same file without the embedded catalogues, for builds that can fetch app/locales/<code>.json (scripts/build-web.js):
 * the block becomes CATS.__fetch = true and js/i18n-extra.js loads each language's JSON on first use. */
function strip(src) {
  const re = /(\/\* ix-catalogues:begin[^\n]*\*\/\n)[\s\S]*?(\s*\/\* ix-catalogues:end \*\/)/;
  if (!re.test(src)) throw new Error("ix-catalogues markers not found");
  return src.replace(re, (m, a, b) => a + "  CATS.__fetch = true; // catalogues are fetched from locales/<code>.json (stripped by scripts/build-web.js)" + b);
}
if (require.main === module) {
  const src = fs.readFileSync(FILE, "utf8"); const out = render(src);
  if (process.argv.includes("--check")) { if (out !== src) { console.error("app/js/i18n-extra.js is out of date: run node scripts/i18n-embed.js"); process.exit(1); } console.log("embedded catalogues up to date"); }
  else { if (out !== src) { const tmp = FILE + ".tmp" + process.pid; fs.writeFileSync(tmp, out); fs.renameSync(tmp, FILE); } console.log(out !== src ? "updated app/js/i18n-extra.js" : "already up to date"); }
  // Untranslated EN keys make test/i18n-extra.test.js (IX-U1) fail unless listed in app/locales/pending.json.
  const en = JSON.parse(fs.readFileSync(path.join(APP, "locales", "en.json"), "utf8")), cats = catalogues();
  let pending = []; try { pending = JSON.parse(fs.readFileSync(path.join(APP, "locales", "pending.json"), "utf8")).keys || []; } catch (e) { /* none */ }
  const isPending = k => pending.some(p => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
  CODES.forEach(c => { const miss = Object.keys(en).filter(k => cats[c][k] === undefined && !isPending(k)); if (miss.length) console.warn(`warning: ${c} lacks ${miss.length} EN keys (${miss.slice(0, 4).join(", ")}…): translate them or list them in app/locales/pending.json`); });
}
module.exports = { render, strip, CODES, decode, catalogues, esc, unesc };
