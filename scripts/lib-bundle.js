#!/usr/bin/env node
/* Generates the app's third-party libraries that npm ships as many files: each becomes one classic script in app/lib,
 * made from the packages at the versions package-lock.json pins.
 *
 *   app/lib/hpke.js  TrellisHpke  HPKE (RFC 9180): @hpke/core, @hpke/common (key wrapping, js/spaces/identity.js)
 *   app/lib/yjs.js   TrellisY     Yjs (shared text): yjs, lib0 (live character merge, lib/live-text.js)
 *
 * Why a generator: the app has no bundler and loads classic scripts (from disk too), and these packages ship many small
 * CommonJS files. This joins those files, unchanged, behind a small module table: each file becomes one function
 * (module, exports, require), and require() looks names up in a table worked out here (a package's own "exports" map,
 * read with the conditions browser, require, default). Nothing of a library is rewritten, so an update is
 * `npm install --save-dev --save-exact <package>@<version>` then `npm run gen`. The page gets one global per library
 * (the entry package's exports); Node gets the same through module.exports.
 *
 * It refuses to write when an installed package is not the version the lockfile pins or is not MIT licensed, when a file
 * uses a dynamic import, or when a file asks for something outside the library's packages. The one exception is a name
 * listed under `refuse` for that library: a Node built-in the library falls back to on a runtime without Web Crypto;
 * the bundle answers that request with an error, so a library runs on Web Crypto alone.
 *
 * Run: node scripts/lib-bundle.js (write), --check (CI and `npm run gen:check`: exit 1 when a file is stale).
 * Tests: scripts/lib-bundle.test.js; app/test/identity.test.js and app/test/live-text.test.js use the generated files. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { strip } = require("./strip-comments.js");

const ROOT = path.join(__dirname, "..");
const LIB = path.join(ROOT, "app", "lib");
const BUNDLES = [
  { file: "hpke.js", global: "TrellisHpke", entry: "@hpke/core", pkgs: ["@hpke/core", "@hpke/common"], refuse: ["crypto"],
    what: "HPKE (RFC 9180) for the browser", by: "Ajitomi Daisuke", use: "Loaded on first use by js/spaces/identity.js (key wrapping for shared spaces and direct sync).", tests: "scripts/lib-bundle.test.js, app/test/identity.test.js" },
  { file: "yjs.js", global: "TrellisY", entry: "yjs", pkgs: ["yjs", "lib0"], refuse: [],
    what: "Yjs (shared data types that merge) for the browser", by: "Kevin Jahns and the Yjs contributors", use: "Loaded with lib/live-text.js by js/spaces/live.js (the live character merge of open editors); the server vendors it to check live updates.", tests: "scripts/lib-bundle.test.js, app/test/live-text.test.js" },
];
const CONDITIONS = ["browser", "require", "default"];

/** The file a package's "exports" entry names for a classic browser script, or null. @param {any} e */
function pick(e) {
  if (typeof e === "string") return e;
  if (!e || typeof e !== "object") return null;
  for (const c of CONDITIONS) if (e[c] !== undefined) { const r = pick(e[c]); if (r) return r; }
  return null;
}
/** {name → {dir, version, json}} of a bundle's installed packages, each at the version package-lock.json pins. */
function packages(b) {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8")).packages;
  const out = {};
  for (const name of b.pkgs) {
    const pj = require.resolve(name + "/package.json"), p = JSON.parse(fs.readFileSync(pj, "utf8")), want = (lock["node_modules/" + name] || {}).version;
    if (p.version !== want) throw new Error(`${name} ${p.version} is installed but package-lock.json pins ${want}: run npm ci`);
    if (p.license !== "MIT") throw new Error(`${name} is now licensed ${p.license}: check THIRD_PARTY_NOTICES.md before bundling it`);
    out[name] = { dir: path.dirname(pj), version: p.version, json: p };
  }
  return out;
}
/** One bundle's text. */
function build(b) {
  const pk = packages(b);
  /** "yjs" or "lib0/array" → the file its package's exports map names. */
  const fileOf = spec => {
    const name = b.pkgs.find(n => spec === n || spec.startsWith(n + "/")); if (!name) return null;
    const sub = "." + spec.slice(name.length), rel = pick(pk[name].json.exports ? pk[name].json.exports[sub] : sub === "." ? pk[name].json.main : sub);
    if (!rel) throw new Error(`${name} does not export "${sub}" for a browser script`);
    return path.join(pk[name].dir, rel);
  };
  const idOf = f => { for (const [name, p] of Object.entries(pk)) if (f.startsWith(p.dir + path.sep)) return name + "/" + path.relative(p.dir, f).split(path.sep).join("/"); throw new Error("a file outside the packages: " + f); };
  const mods = new Map(); // id → {code, deps: {spec → id | null}}
  const entry = fileOf(b.entry), todo = [entry];
  while (todo.length) {
    const f = todo.pop(), id = idOf(f); if (mods.has(id)) continue;
    const code = fs.readFileSync(f, "utf8"), bare = strip(code); // (the checks read the code without its comments: JSDoc types say import("…"))
    if (/\bimport\s*\(/.test(bare)) throw new Error(id + " uses a dynamic import");
    const deps = {};
    for (const m of bare.matchAll(/\brequire\(\s*(["'])([^"']+)\1\s*\)/g)) {
      const spec = m[2]; let to;
      if (spec.startsWith(".")) to = path.resolve(path.dirname(f), spec);
      else if (b.refuse.includes(spec)) { deps[spec] = null; continue; }
      else to = fileOf(spec);
      if (!to) throw new Error(`${id} requires "${spec}", which is not one of ${b.pkgs.join(", ")}`);
      if (!fs.existsSync(to)) throw new Error(`${id} requires "${spec}", which is missing`);
      deps[spec] = idOf(to); todo.push(to);
    }
    mods.set(id, { code, deps });
  }
  const ids = [...mods.keys()].sort();
  const table = ids.map(id => `${JSON.stringify(id)}: [${JSON.stringify(mods.get(id).deps)}, function (module, exports, require) {\n${mods.get(id).code.trimEnd()}\n}]`).join(",\n");
  return `/* ${b.what}. GENERATED by scripts/lib-bundle.js: do not edit. The npm packages
 * ${b.pkgs.map(n => `${n} ${pk[n].version}`).join(" and ")} (MIT, Copyright (c) ${b.by}; THIRD_PARTY_NOTICES.md), their
 * CommonJS files joined unchanged behind a module table. One global, ${b.global} (the exports of ${b.entry}); in Node,
 * module.exports. ${b.use}
 * Tests: ${b.tests}. */
// @ts-nocheck: third-party code, checked by its own project
var ${b.global} = (function () {
  var table = {
${table}
  };
  var cache = {};
  function load(id) {
    if (cache[id]) return cache[id].exports;
    var entry = table[id], module = cache[id] = { exports: {} };
    entry[1].call(module.exports, module, module.exports, function (spec) {
      if (!entry[0][spec]) throw new Error("${b.global} needs Web Crypto (globalThis.crypto); it does not load " + spec);
      return load(entry[0][spec]);
    });
    return module.exports;
  }
  return load(${JSON.stringify(idOf(entry))});
})();
if (typeof module === "object" && module.exports) module.exports = ${b.global};
`;
}

module.exports = { BUNDLES, build, packages, LIB };
if (require.main === module) {
  let stale = 0;
  for (const b of BUNDLES) {
    const out = path.join(LIB, b.file), text = build(b), have = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : null;
    if (process.argv.includes("--check")) { if (have !== text) { console.error(`app/lib/${b.file} is stale: run node scripts/lib-bundle.js`); stale++; } }
    else if (have !== text) { fs.writeFileSync(out, text); console.log(`[lib-bundle] wrote app/lib/${b.file} (${text.length} bytes)`); }
  }
  if (stale) process.exit(1);
  console.log("[lib-bundle] " + BUNDLES.map(b => "app/lib/" + b.file).join(", ") + (process.argv.includes("--check") ? " are up to date" : " written or already up to date"));
}
