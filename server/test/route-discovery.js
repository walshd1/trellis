"use strict";
/* The /v1 route families named in the server's source, found by the same patterns for every test that needs them
   (clean code audit TST-17): `seg[0] === "x"` either way round, "/v1/x" in strings and regular expressions, and the keys of
   an object looked up with Object.hasOwn(table, seg[0]). Comments are stripped first, so a family named only in a
   comment is not a route. Used by space-authz.test.js (the role matrix must cover every family) and
   inbound-routes.test.js (the inbound gate must declare every family); each passes the files it scans. No tests of its
   own: both users compare its result with their own tables. */
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");
/** The source without block comments and line comments (a `//` inside a string stays when it follows a word character). */
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(),])\/\/.*$/gm, "$1");
/** src/*.js and the .js files of src/handlers, src/admin and src/cluster, as paths relative to src/, minus the names in `exclude`. */
const srcFiles = (exclude = []) => ["", "handlers/", "admin/", "cluster/"].flatMap(d => fs.readdirSync(path.join(SRC, d)).filter(f => f.endsWith(".js")).map(f => d + f)).filter(f => !exclude.includes(f));
/** A file of src/, comments stripped. */
const read = f => strip(fs.readFileSync(path.join(SRC, f), "utf8"));

/** The /v1 route families in the given src/ files, as {family: [file, …]}. */
function discoverFamilies(files) {
  const out = {};
  const add = (fam, f) => { (out[fam] = out[fam] || new Set()).add(f); };
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/\bseg\[0\]\s*[!=]==?\s*["'`]([a-z0-9][a-z0-9_-]*)["'`]/g)) add(m[1], f);
    for (const m of src.matchAll(/["'`]([a-z0-9][a-z0-9_-]*)["'`]\s*[!=]==?\s*seg\[0\]/g)) add(m[1], f);
    for (const m of src.matchAll(/(?<![\w\\])\/v1\/([a-z0-9][a-z0-9_-]*)/g)) add(m[1], f);
    for (const m of src.matchAll(/\\\/v1\\\/([a-z0-9][a-z0-9_-]*)/g)) add(m[1], f);
    for (const m of src.matchAll(/Object\.hasOwn\((\w+),\s*seg\[0\]\)/g)) {
      const i = src.search(new RegExp(`\\b(?:const|let|var)\\s+${m[1]}\\s*=\\s*\\{`)); if (i < 0) continue;
      let depth = 0, j = src.indexOf("{", i); const start = j;
      for (; j < src.length; j++) { if (src[j] === "{") depth++; else if (src[j] === "}" && --depth === 0) break; }
      const body = src.slice(start + 1, j); let d = 0, top = "";
      for (const ch of body) { if (ch === "{" || ch === "[") d++; else if (ch === "}" || ch === "]") d--; else if (d === 0) top += ch; }
      for (const k of top.matchAll(/["']?([a-z0-9][a-z0-9_-]*)["']?\s*:/g)) add(k[1], f);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

module.exports = { discoverFamilies, srcFiles, read, strip, SRC };
