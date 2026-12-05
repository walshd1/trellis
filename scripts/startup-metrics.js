/* Start-up measures shared by app/test/perf-app.js (startup.weightKB), scripts/codemap.js (the CODEMAP header) and the
 * ratchet app/test/startup.test.js (baseline app/test/startup-baseline.json).
 *
 * weight(): the start-up code weight = app/index.html plus every script it loads at start-up (js/ and lib/), each
 * counted without comments (scripts/strip-comments.js), so documenting code costs nothing and moving a file to lib/
 * does not make start-up look lighter. raw is the same sum with comments, reported beside it.
 * precacheCount(): the PWA precache entries the build would make (scripts/build-web.js precachePlan: the pwa document's
 * local scripts and links, index.html, offline.html, the manifest, assets/icons/*, css/*.css; the worker's "./" entry is
 * not counted), computed from app/ without building; scripts/build-web.test.js checks the real build gives the same number. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { codeBytes } = require("./strip-comments.js");

const APP = path.join(__dirname, "..", "app");
const readHTML = () => fs.readFileSync(path.join(APP, "index.html"), "utf8");
/** The start-up scripts (js/ and lib/), in index.html order (the preload block repeats them and is skipped). */
const startupScripts = (html = readHTML()) => [...html.replace(/<!-- w12c:preload:begin[\s\S]*?w12c:preload:end -->/, "").matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(m => m[1]);
/** {code, raw, scripts, html}: code = index.html + start-up scripts without comments; raw = the same with comments. A missing script throws. */
function weight(html = readHTML()) {
  const scripts = startupScripts(html); let code = Buffer.byteLength(html), raw = code;
  for (const s of scripts) { const src = fs.readFileSync(path.join(APP, s), "utf8"); code += codeBytes(src); raw += Buffer.byteLength(src); }
  return { code, raw, scripts: scripts.length, html: Buffer.byteLength(html) };
}
/** The number of files in the PWA service worker's SHELL list (its extra "./" entry not counted). */
function precacheCount(html = readHTML()) {
  const B = require("./build-web.js");
  const doc = B.buildHTML(html, "pwa", { storage: true, sync: true, syncHttp: false }).html;
  const refs = new Set([...doc.matchAll(/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)="([^"#?]+)"/gi)].map(m => m[1]).filter(s => !/^(https?:|data:|\/\/)/i.test(s)));
  const list = d => (fs.existsSync(path.join(APP, d)) ? fs.readdirSync(path.join(APP, d), { withFileTypes: true }).filter(e => e.isFile()).map(e => d + "/" + e.name) : []);
  const files = new Set(["index.html", "offline.html", "manifest.webmanifest", ...refs, ...list("assets/icons"), ...list("css").filter(f => f.endsWith(".css"))]);
  return files.size;
}

module.exports = { weight, precacheCount, startupScripts, APP };
