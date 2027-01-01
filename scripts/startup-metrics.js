/* Start-up measures shared by app/test/perf-app.js (startup.weightKB), scripts/codemap.js (--stats) and the
 * ratchet app/test/startup.test.js (baseline app/test/startup-baseline.json).
 *
 * The counts and the page's own bytes are taken as the bundled build ships them (scripts/bundle.js; CORE-01 step 3), so a
 * start-up file can be split by responsibility without a ratchet moving: the bundler joins consecutive start-up files into
 * one request again. Each measure is computed from app/ without building.
 *
 * weight(): the start-up code weight = app/index.html without its generated preload block and without its local start-up
 * <script src="js/…|lib/…"> tags (the build replaces both with a few bundle tags), plus every script it loads at start-up
 * (js/ and lib/), each counted in token bytes: the UTF-8 length of its code tokens (scripts/bundle.js tokens(), the
 * TypeScript parser), with no white space and no comments, so comments, indentation and line breaks cost nothing and
 * moving a file to lib/ does not make start-up look lighter. stripped is the older measure (comments removed, white
 * space kept; scripts/strip-comments.js) and raw the plain file sizes, both reported beside it (with the whole page).
 * requests(): the scripts the bundled page requests at start-up: one per start-up chunk (scripts/bundle.js startupRuns and
 * chunk: a bundle, or a file that keeps its own tag) plus every other script tag. scripts/bundle.test.js BND-06 checks
 * the same number on a real web build.
 * precacheCount(): the PWA precache entries the bundled build would make (scripts/build-web.js precachePlan: the pwa
 * document's local scripts and links with the bundled start-up files replaced by their bundles, index.html,
 * offline.html, the manifest, assets/icons/*, css/*.css; the worker's "./" entry is not counted);
 * scripts/build-web.test.js checks the real build gives the same number. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { codeBytes } = require("./strip-comments.js");
const { tokens, startupRuns, chunk, analyse } = require("./bundle.js");

const APP = path.join(__dirname, "..", "app");
const readHTML = () => fs.readFileSync(path.join(APP, "index.html"), "utf8");
const PRELOAD = /<!-- w12c:preload:begin[\s\S]*?w12c:preload:end -->/;
/** The start-up scripts (js/ and lib/), in index.html order (the preload block repeats them and is skipped). */
const startupScripts = (html = readHTML()) => [...html.replace(PRELOAD, "").matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(m => m[1]);
/** index.html as it counts toward the weight: no preload block, no local start-up script tags (the build writes both). */
const pageOf = html => html.replace(PRELOAD, "").split(/<script\b[^>]*\bsrc="(?:js|lib)\/[^"]+"[^>]*><\/script>\n?/).join("");
/** The start-up chunks of html, as scripts/bundle.js cuts them: [[file, …] (standalone: a file with its own tag), …]. */
function chunksOf(html) {
  const info = new Map(), infoOf = f => { if (!info.has(f)) info.set(f, analyse(fs.readFileSync(path.join(APP, f), "utf8"))); return info.get(f); };
  return startupRuns(html.replace(PRELOAD, "")).filter(r => r.files.every(f => fs.existsSync(path.join(APP, f)))).flatMap(r => chunk(r.files, infoOf));
}
/** The scripts the bundled page requests at start-up: one per chunk, plus every script tag outside the chunks. */
function requests(html = readHTML()) {
  const page = html.replace(PRELOAD, ""), ch = chunksOf(html), inRuns = ch.reduce((a, c) => a + c.length, 0);
  return ch.length + [...page.matchAll(/<script\b[^>]*\bsrc="[^"]+"/gi)].length - inRuns;
}
/** The UTF-8 bytes of src's code tokens: no white space, no comments (strings and template parts count in full). */
const tokenBytes = src => tokens(src).reduce((a, t) => a + Buffer.byteLength(t.text), 0);
/** {code, stripped, raw, scripts, html}: code = index.html + the token bytes of the start-up scripts; stripped = index.html
 *  + the scripts without comments; raw = the same with comments. A missing script throws. */
function weight(html = readHTML()) {
  const scripts = startupScripts(html), page = Buffer.byteLength(pageOf(html)); let code = page, stripped = Buffer.byteLength(html), raw = stripped;
  for (const s of scripts) { const src = fs.readFileSync(path.join(APP, s), "utf8"); code += tokenBytes(src); stripped += codeBytes(src); raw += Buffer.byteLength(src); }
  return { code, stripped, raw, scripts: scripts.length, html: page };
}
/** The number of files in the PWA service worker's SHELL list (its extra "./" entry not counted). */
function precacheCount(html = readHTML()) {
  const B = require("./build-web.js");
  const doc = B.buildHTML(html, "pwa", { storage: true, sync: true, syncHttp: false }).html;
  const refs = new Set([...doc.matchAll(/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)="([^"#?]+)"/gi)].map(m => m[1]).filter(s => !/^(https?:|data:|\/\/|fonts\/)/i.test(s))); // fonts/: cached when first used (build-web.js isShell)
  // the bundled build: each start-up chunk that is not a standalone file becomes one bundle in place of its files
  chunksOf(doc).forEach((c, i) => { if (!c.standalone) { c.forEach(f => refs.delete(f)); refs.add("b/startup-" + i); } });
  const list = d => (fs.existsSync(path.join(APP, d)) ? fs.readdirSync(path.join(APP, d), { withFileTypes: true }).filter(e => e.isFile()).map(e => d + "/" + e.name) : []);
  const files = new Set(["index.html", "offline.html", "manifest.webmanifest", ...refs, ...list("assets/icons"), ...list("css").filter(f => f.endsWith(".css"))]);
  return files.size;
}

module.exports = { weight, requests, tokenBytes, precacheCount, startupScripts, APP };
