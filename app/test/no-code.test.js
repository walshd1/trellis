/* Input never runs as code: what the source itself may do (js/security/no-code.js, docs/SECURITY-MODEL.md "Input never runs").
 *   NCU-01 no eval, Function constructor, string timer or document.write in the app, the sync server or the service worker
 *   NCU-02 frames are filled and code addresses are made in one place, for the callers named here
 *   NCU-03 every page policy turns the browser's rule on; the plug-in loader, whose text the page's policy allows, does
 *          nothing outside a sandbox
 *   NCU-04 programs are started only from the files named here, with fixed arguments or after a question, never by a shell
 *   NCU-05 a page Trellis writes for the person to keep allows no script
 * Run: node app/test/no-code.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..", "..");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
/** The files of a folder with an extension → {path: source without its comment lines}. */
const load = (dir, ext) => Object.fromEntries(fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter(f => f.endsWith(ext)).map(f => path.posix.join(dir, f.split(path.sep).join("/"))).map(f => [f, read(f).replace(/^\s*(?:\/?\*|\/\/).*$/gm, "")]));
const app = Object.assign(load("app/js", ".js"), load("app/src/lib", ".js")), server = load("server/src", ".js"), rust = load("desktop/src-tauri/src", ".rs");
/** The files whose source matches re. */
const who = (set, re) => Object.keys(set).filter(f => re.test(set[f])).sort();

ok("NCU-01 no text is run as a script", () => {
  const all = Object.assign({ "scripts/build-web.js": read("scripts/build-web.js") }, app, server);
  for (const re of [/(?<![\w.$])eval\(/, /new Function\b/, /(?<![\w.$])Function\(/, /\b(?:setTimeout|setInterval)\(\s*["'`]/, /document\.write(?:ln)?\(/, /\bnode:vm\b|require\("vm"\)/, /\bsetHTMLUnsafe\b|\bparseHTMLUnsafe\b/]) assert.deepStrictEqual(who(all, re), [], String(re));
  assert.deepStrictEqual(who(all, /(?<![\w.$])import\(\s*[^"'\s]/), ["app/js/ai/stt-whisper-worker.js"], "a computed import: only the speech runtime, checked by its hash");
});
ok("NCU-02 frames and code addresses", () => {
  assert.deepStrictEqual(who(app, /\.srcdoc\s*=(?!=)|setAttribute\(\s*["']srcdoc/), ["app/js/security/no-code.js"]);
  assert.deepStrictEqual(who(app, /NoCode\.frame\(/), ["app/js/ai/ai-canvas.js", "app/js/integrations/plugin-runner.js", "app/js/notes/docs-code-blocks.js"]);
  assert.deepStrictEqual(who(app, /NoCode\.codeUrl\(/), ["app/js/ai/stt-local.js", "app/js/core/render-perf.js"], "the layout function of the graph, and the speech runtime the person chose");
  assert.deepStrictEqual(who(app, /createPolicy\(/), ["app/js/integrations/plugin-runner.js", "app/js/security/no-code.js"]);
});
ok("NCU-03 the rule is on everywhere", () => {
  const on = p => /require-trusted-types-for 'script'/.test(p);
  assert.ok(on(read("app/index.html")) && on(require(path.join(ROOT, "server/src/security.js")).webAppCsp("n")) && on(require(path.join(ROOT, "server/src/admin-page.js")).CSP));
  assert.strictEqual(JSON.parse(read("desktop/src-tauri/tauri.conf.json")).app.security.csp["require-trusted-types-for"], "'script'");
  const page = read("app/index.html"); assert.ok(page.indexOf('src="js/security/no-code.js"') < page.indexOf('src="js/core/engine.js"'), "before any other script of the app");
  const loader = JSON.parse(read("app/js/integrations/plugin-runner.js").match(/const FRAME_LOADER = (".*?");$/m)[1]);
  const ranIn = origin => { const made = []; const doc = { currentScript: {}, querySelectorAll: () => [{ textContent: "1" }], createElement: () => { const s = {}; made.push(s); return s; }, body: { appendChild() {} } }; vm.runInNewContext(loader, { self: { origin }, document: doc, URL: { createObjectURL: () => "blob:x" }, Blob: class {} }); return made.length; };
  assert.strictEqual(ranIn("null"), 1, "it runs a plug-in in its sandbox"); assert.strictEqual(ranIn("https://app.example"), 0, "and nothing on a page");
});
ok("NCU-04 programs", () => {
  assert.deepStrictEqual(who(server, /child_process/), ["server/src/cli.js", "server/src/convert.js"], "the operator's editor; the sandboxed document converter");
  assert.deepStrictEqual(who(server, /shell:(?!\s*false)/), []); assert.ok(!/\bexec(?:Sync)?\(\s*[`"']/.test(server["server/src/convert.js"] + server["server/src/cli.js"]));
  assert.deepStrictEqual(who(rust, /Command::new\(/), ["devcal.rs", "local_open.rs", "office.rs"].map(f => "desktop/src-tauri/src/" + f));
  const run = rust["desktop/src-tauri/src/local_open.rs"], marks = rust["desktop/src-tauri/src/signed_marks.rs"];
  assert.ok(run.indexOf("blocking_show()", run.indexOf("fn run_command")) < run.indexOf("Command::new(program)"), "a bookmark's command runs after the question that shows it");
  assert.deepStrictEqual(who(rust, /run_command\(/), ["desktop/src-tauri/src/local_open.rs", "desktop/src-tauri/src/signed_marks.rs"]);
  const open = marks.slice(marks.indexOf("fn bookmark_open(")); assert.ok(open.indexOf("signer(") > 0 && open.indexOf("signer(") < open.indexOf("match kind"), "only once its signature is checked");
  assert.ok(!/run_command|bookmark_run|bookmark_open_path/.test(rust["desktop/src-tauri/src/lib.rs"]), "and no command of the page runs one without");
  const { splitCommand } = require(path.join(ROOT, "app/js/projects/bookmarks.js")); for (const [t, w] of JSON.parse(read("desktop/src-tauri/testdata/split-command.json"))) assert.deepStrictEqual(splitCommand(t), w, JSON.stringify(t) + ": the page and the shell split a command alike");
  assert.ok(/\.env\("TRELLIS_CAL_JSON"/.test(rust["desktop/src-tauri/src/devcal.rs"]), "calendar data reaches the macOS script as data, not as part of it");
  assert.ok(!/"(?:sh|bash|cmd|powershell)(?:\.exe)?"/.test(who(rust, /Command::new\(/).map(f => rust[f].split("#[cfg(test)]")[0]).join("\n")), "no shell");
});
ok("NCU-05 pages to keep", () => {
  const D = require(path.join(ROOT, "app/lib/doc-render.js")), no = /<meta http-equiv="Content-Security-Policy" content="script-src 'none';/;
  assert.ok(no.test(D.page({ title: "t", bodyHTML: "" })));
  for (const f of who(app, /<!doctype html>(?:\\n)?<html lang/i)) assert.ok(no.test(app[f].replace(/\\"/g, '"')), f);
});
console.log(`no-code.test.js: ${n} checks passed`);
