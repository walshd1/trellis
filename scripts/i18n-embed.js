#!/usr/bin/env node
/* Embed app/locales/<code>.json (every language except English) into app/js/i18n-extra.js, between the
 * "ix-catalogues:begin" and "ix-catalogues:end" markers, as JSON strings parsed on first use.
 * The artifact cannot fetch files, so the page needs this embedded copy; test/i18n-extra.test.js checks it matches.
 *   node scripts/i18n-embed.js           rewrite the block
 *   node scripts/i18n-embed.js --check   exit 1 when the block is out of date
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "..", "app");
const FILE = path.join(APP, "js", "i18n-extra.js");
const CODES = ["es", "de", "fr", "pt-BR", "ar"];

/* One shared key list (the union of the catalogues' keys, in EN order where known) and, per language, the values in
 * that order joined by newlines ("" = missing, falls back to English). Keys are stored once to keep the page small. */
const SEP = "\n";
function catalogues() { const out = {}; CODES.forEach(c => { out[c] = JSON.parse(fs.readFileSync(path.join(APP, "locales", c + ".json"), "utf8")); }); return out; }
function block() {
  const cats = catalogues();
  const en = JSON.parse(fs.readFileSync(path.join(APP, "locales", "en.json"), "utf8"));
  const keys = []; const seen = new Set();
  Object.keys(en).concat(...CODES.map(c => Object.keys(cats[c]))).forEach(k => { if (!seen.has(k) && CODES.some(c => cats[c][k] !== undefined)) { seen.add(k); keys.push(k); } });
  for (const k of keys) if (k.includes(SEP)) throw new Error("separator in key " + k);
  const lines = [`  CATS.__keys = ${JSON.stringify(keys.join(SEP))};`];
  CODES.forEach(c => { const vals = keys.map(k => { const v = cats[c][k]; if (v !== undefined && (v.includes(SEP) || v === "")) throw new Error(`bad value ${c} ${k}`); return v === undefined ? "" : v; }); lines.push(`  CATS[${JSON.stringify(c)}] = ${JSON.stringify(vals.join(SEP))};`); });
  return lines.join("\n");
}
/** Decode the embedded block back into {code: {key: value}} (used by the parity test). */
function decode(CATS) { const keys = CATS.__keys.split(SEP); const out = {}; CODES.forEach(c => { const vals = (CATS[c] || "").split(SEP); const o = {}; keys.forEach((k, i) => { if (vals[i]) o[k] = vals[i]; }); out[c] = o; }); return out; }
function render(src) {
  const re = /(\/\* ix-catalogues:begin[^\n]*\*\/\n)[\s\S]*?(\s*\/\* ix-catalogues:end \*\/)/;
  if (!re.test(src)) throw new Error("ix-catalogues markers not found in " + FILE);
  return src.replace(re, (m, a, b) => a + block() + b);
}
if (require.main === module) {
  const src = fs.readFileSync(FILE, "utf8"); const out = render(src);
  if (process.argv.includes("--check")) { if (out !== src) { console.error("app/js/i18n-extra.js is out of date: run node scripts/i18n-embed.js"); process.exit(1); } console.log("embedded catalogues up to date"); }
  else { if (out !== src) fs.writeFileSync(FILE, out); console.log(out !== src ? "updated app/js/i18n-extra.js" : "already up to date"); }
}
module.exports = { render, CODES, decode, catalogues };
