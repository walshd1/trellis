/* What the accessibility settings rest on, checked in the files themselves, without a browser (docs/ACCESSIBILITY.md):
     AX-U01 every font a rule or the font choice names is shipped in app/fonts, with its licence
     AX-U02 nothing in the app, its content-security policies or the server asks Google for a font
     AX-U03 no text is set smaller than 12 px (single characters in a fixed circle aside)
     AX-U04 no interface text is longer than 50 words
     AX-U05 every choice of the page is applied: its data-ax word has a rule
   Run: node app/test/accessibility.test.js */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("node:assert"), test = require("node:test");
const APP = path.resolve(__dirname, ".."), ROOT = path.join(APP, "..");
const read = f => fs.readFileSync(f, "utf8");
const scripts = (dir = path.join(APP, "js")) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? scripts(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []));

test("AX-U01 the fonts are shipped", () => {
  const css = read(path.join(APP, "fonts/fonts.css")), files = [...css.matchAll(/url\("?([^")]+)"?\)/g)].map(m => m[1]);
  assert.ok(files.length >= 30);
  for (const f of files) assert.equal(fs.readFileSync(path.join(APP, "fonts", f)).subarray(0, 4).toString(), "wOF2", f);
  assert.deepEqual(fs.readdirSync(path.join(APP, "fonts")).filter(f => f.endsWith(".woff2") && !files.includes(f)), [], "no file without a rule");
  const shipped = new Set([...css.matchAll(/font-family:\s*["']?([^"';]+)/g)].map(m => m[1]));
  for (const f of ["Inter", "Bricolage Grotesque", "JetBrains Mono", "Atkinson Hyperlegible Next", "OpenDyslexic"]) assert.ok(shipped.has(f), f);
  const choices = read(path.join(APP, "js/settings/theme-files.js"));
  assert.match(choices, /readable: '"Atkinson Hyperlegible Next"/); assert.match(choices, /dyslexic: "OpenDyslexic/);
  assert.match(read(path.join(APP, "fonts/OFL.txt")), /SIL OPEN FONT LICENSE/i);
});

test("AX-U02 no font comes from Google", () => {
  const files = [...scripts(), path.join(APP, "index.html"), path.join(ROOT, "server/src/security.js"), path.join(ROOT, "desktop/src-tauri/tauri.conf.json"), path.join(ROOT, "scripts/build-web.js")];
  assert.deepEqual(files.filter(f => /fonts\.(googleapis|gstatic)\.com/.test(read(f))).map(f => path.relative(ROOT, f)), []);
});

test("AX-U03 no text under 12 px", () => {
  const ONE_CHARACTER = /\.(spv-n|tb-arrow sub|spc-asg-chip \.spc-av|afe-fav|plv-av)\b/; // one digit, letter or arrow in a circle of fixed size, said in words beside it or in its name
  const small = [...scripts(), path.join(APP, "index.html")].flatMap(f => read(f).split("\n").filter(l => /font-size:\s*(?:\d|1[01])(?:\.\d+)?px/.test(l) && !ONE_CHARACTER.test(l)).map(l => path.basename(f) + ": " + l.trim().slice(0, 90)));
  assert.deepEqual(small, []);
});

test("AX-U04 no text over 50 words", () => {
  const en = JSON.parse(read(path.join(APP, "locales/en.json")));
  assert.deepEqual(Object.keys(en).filter(k => String(en[k]).split(/\s+/).length > 50), []);
});

test("AX-U05 every choice has its rules", () => {
  const s = read(path.join(APP, "js/settings/accessibility.js")), words = /const on = \{([^}]+)\}/.exec(s)[1].split(",").map(x => x.split(":")[0].trim());
  assert.ok(words.length >= 7);
  for (const w of words) assert.ok(s.includes(`[data-ax~=${w}]`), w);
});
