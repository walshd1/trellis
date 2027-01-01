#!/usr/bin/env node
/* Tests for scripts/build-web.js: HTML assembly, vendoring, PWA output, icons. Run: node scripts/build-web.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const B = require("./build-web.js");

const ROOT = path.join(__dirname, "..");
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
const ta = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };
const at = (s, sub) => { const i = s.indexOf(sub); assert.ok(i >= 0, `missing ${sub}`); return i; };

/* ---------- HTML assembly ---------- */
const FRAG = `<title>Trellis Tasks</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
<style>:root{--bg:#fff}</style>
<div class="app" id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
<script src="https://unpkg.com/dompurify@3.5.1/dist/purify.min.js"></script>
<script src="js/core/engine.js"></script>
<script src="js/core/core.js"></script>
<script src="js/core/main.js"></script>`;

t("splitFragment", () => {
  const { head, body } = B.splitFragment(FRAG);
  assert.equal(head.length, 4);
  assert.ok(head[0].startsWith("<title>") && head[3].startsWith("<style>"));
  assert.ok(body.startsWith('<div class="app"'));
});

t("desktop document", () => {
  const { html, scripts } = B.buildHTML(FRAG, "desktop", {});
  assert.ok(html.startsWith('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'));
  assert.ok(at(html, "<title>Trellis Tasks</title>") < at(html, "</head>"));
  assert.ok(at(html, "<style>:root{--bg:#fff}</style>") < at(html, "</head>"));
  assert.ok(html.includes('<meta name="theme-color"'));
  assert.ok(!html.includes('rel="manifest"'), "manifest link is PWA-only");
  assert.ok(at(html, 'window.TRELLIS_PLATFORM = "desktop"') < at(html, "vendor/Sortable.min.js"), "platform flag before the first script");
  assert.ok(at(html, 'src="js/core/core.js"') < at(html, 'src="js/platform/platform.js"') && at(html, 'src="js/platform/platform.js"') < at(html, 'src="js/core/main.js"'), "platform.js right after core.js");
  assert.deepEqual(scripts.filter(s => s.startsWith("vendor/")), ["vendor/Sortable.min.js", "vendor/marked.min.js", "vendor/purify.min.js"]);
  assert.ok(!/<script[^>]+src="https?:/.test(html), "all CDN scripts vendored");
  assert.ok(/<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\//.test(html), "font stylesheet kept (falls back to system fonts offline)");
  assert.ok(!html.includes("serviceWorker"), "no service worker outside the PWA");
});

t("pwa document", () => {
  const { html } = B.buildHTML(FRAG, "pwa", {});
  assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert.ok(html.includes('navigator.serviceWorker.register("sw.js")'));
  assert.ok(html.includes('window.TRELLIS_PLATFORM = "pwa"'));
});

t("mobile document detects iOS/Android at runtime", () => {
  const { html } = B.buildHTML(FRAG, "mobile", {});
  assert.ok(/TRELLIS_PLATFORM = \(window\.Capacitor[^;]+"ios" : "android"/.test(html));
});

t("web document has no platform glue", () => {
  const { html } = B.buildHTML(FRAG, "web", {});
  assert.ok(!html.includes("TRELLIS_PLATFORM") && !html.includes("platform.js"));
  assert.ok(html.includes("vendor/Sortable.min.js"));
});

t("optional modules are wired when present", () => {
  const { html } = B.buildHTML(FRAG, "desktop", { storage: true, sync: true, syncHttp: true });
  const order = ["js/core/storage.js", "js/core/core.js", "js/sync/sync.js", "js/sync/trellis-sync-http.js", "js/platform/platform.js", "js/core/main.js"].map(s => at(html, `src="${s}"`));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const already = FRAG.replace('<script src="js/core/core.js"></script>', '<script src="js/core/storage.js"></script>\n<script src="js/core/core.js"></script>\n<script src="js/sync/sync.js"></script>');
  const h2 = B.buildHTML(already, "desktop", { storage: true, sync: true }).html;
  assert.equal(h2.split('src="js/core/storage.js"').length, 2, "storage.js not duplicated");
  assert.equal(h2.split('src="js/sync/sync.js"').length, 2, "sync.js not duplicated");
});

t("platform.js goes after the sync modules that follow core.js", () => {
  const withSync = FRAG.replace('<script src="js/core/core.js"></script>', '<script src="js/core/core.js"></script>\n<script src="js/sync/sync.js"></script>\n<script src="js/sync/trellis-sync-http.js"></script>\n<script src="js/sync/sync-selfhosted.js"></script>\n<script src="js/core/ui-base.js"></script>');
  const h = B.buildHTML(withSync, "desktop", { sync: true, syncHttp: true }).html;
  assert.ok(at(h, 'src="js/sync/sync-selfhosted.js"') < at(h, 'src="js/platform/platform.js"') && at(h, 'src="js/platform/platform.js"') < at(h, 'src="js/core/ui-base.js"'));
  assert.equal(h.split('src="js/sync/trellis-sync-http.js"').length, 2, "self-hosted client not duplicated");
});

t("sync client wrapping", () => {
  const classic = `const TrellisSyncHttp = (() => ({ createSelfHostedProvider: o => ({ o }) }))();\nif (typeof module !== "undefined") module.exports = TrellisSyncHttp;`;
  const esm = `export function createSelfHostedProvider(o) { return { o }; }\nexport const other = 1;`;
  for (const src of [classic, esm]) {
    const win = {}; new Function("window", "module", B.wrapSyncClient(src))(win, undefined);
    assert.equal(typeof win.createSelfHostedProvider, "function");
    assert.deepEqual(win.createSelfHostedProvider({ a: 1 }), { o: { a: 1 } });
  }
});

/* ---------- PNG / ICO / ICNS ---------- */
function parsePNG(buf) {
  assert.deepEqual([...buf.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let off = 8; const chunks = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString("ascii", off + 4, off + 8); const data = buf.slice(off + 8, off + 8 + len);
    assert.equal(buf.readUInt32BE(off + 8 + len), B.crc32(buf.slice(off + 4, off + 8 + len)), `CRC ${type}`);
    chunks.push({ type, data }); off += 12 + len;
  }
  const ihdr = chunks[0].data; const w = ihdr.readUInt32BE(0), h = ihdr.readUInt32BE(4);
  const raw = zlib.inflateSync(Buffer.concat(chunks.filter(c => c.type === "IDAT").map(c => c.data)));
  assert.equal(raw.length, (w * 4 + 1) * h);
  const px = (x, y) => [...raw.slice(y * (w * 4 + 1) + 1 + x * 4, y * (w * 4 + 1) + 1 + x * 4 + 4)];
  return { w, h, px, last: chunks[chunks.length - 1].type };
}
t("PNG encoder", () => {
  const rgba = Buffer.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 255, 255, 255, 255]);
  const p = parsePNG(B.encodePNG(2, 2, rgba));
  assert.equal(p.last, "IEND");
  assert.deepEqual(p.px(1, 0), [0, 255, 0, 128]);
  assert.deepEqual(p.px(1, 1), [255, 255, 255, 255]);
});
t("lattice icon render", () => {
  const p = parsePNG(B.renderMark(64));
  assert.equal(p.w, 64);
  assert.equal(p.px(0, 0)[3], 0, "transparent corner");
  const tile = p.px(32, 6); assert.deepEqual(tile.slice(0, 3), [0x2c, 0x6a, 0x55], "accent tile");
  const centre = p.px(32, 32); assert.ok(centre[0] > 200 && centre[1] > 200, "white lattice crossing in the centre");
  const mask = parsePNG(B.renderMark(32, { box: 1, radius: 0 })); assert.equal(mask.px(0, 0)[3], 255, "maskable is full bleed");
});
t("ICO and ICNS containers", () => {
  const png = B.renderMark(16);
  const ico = B.encodeICO([{ size: 16, png }, { size: 256, png }]);
  assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt16LE(4), 2); assert.equal(ico[6 + 16], 0, "256 encoded as 0");
  assert.equal(ico.readUInt32LE(6 + 12), 6 + 32);
  const icns = B.encodeICNS([{ type: "ic07", png }]);
  assert.equal(icns.toString("ascii", 0, 4), "icns"); assert.equal(icns.readUInt32BE(4), icns.length); assert.equal(icns.toString("ascii", 8, 12), "ic07");
});
t("committed icon sets exist", () => {
  for (const f of ["app/assets/icons/icon-192.png", "app/assets/icons/icon-512.png", "app/assets/icons/maskable-512.png", "app/assets/icons/apple-touch-icon.png", "app/assets/icons/icon.svg",
    "desktop/src-tauri/icons/32x32.png", "desktop/src-tauri/icons/128x128.png", "desktop/src-tauri/icons/128x128@2x.png", "desktop/src-tauri/icons/icon.ico", "desktop/src-tauri/icons/icon.icns", "desktop/src-tauri/icons/icon.png",
    "mobile/resources/icon-only.png", "mobile/resources/icon-foreground.png", "mobile/resources/icon-background.png", "mobile/resources/splash.png", "mobile/resources/splash-dark.png"])
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "desktop/src-tauri/tauri.conf.json"), "utf8"));
  conf.bundle.icon.forEach(f => assert.ok(fs.existsSync(path.join(ROOT, "desktop/src-tauri", f)), f));
  assert.equal(parsePNG(fs.readFileSync(path.join(ROOT, "app/assets/icons/icon-512.png"))).w, 512);
});

/* ---------- comment strip (scripts/strip-comments.js; every build target) ---------- */
const { strip } = require("./strip-comments.js");
const vm = require("node:vm");
t("comment strip keeps strings, templates, regular expressions, directives and licences; keeps line breaks", () => {
  const src = [
    "#!/usr/bin/env node",
    "/*! licence: keep me */",
    '"use strict";',
    "/* header */",
    "const a = \"// not a comment\", b = '/* nor this */'; // trailing",
    "const c = `x ${a /* in a substitution */ + `// ${b}`} /* kept */`;",
    "const r = /\\/\\/[/*]+/g, q = a.length / 2 / 1; // division",
    "const d = x => x /* one */ /* two */ - 1;",
    "let e = 1",
    "/* a line\n   break */(e)",
    "if (a) /re*/.test(b);",
    "return_ = typeof /x/;",
  ].join("\n");
  const out = strip(src);
  assert.equal(out, [
    "#!/usr/bin/env node",
    "/*! licence: keep me */",
    '"use strict";',
    "const a = \"// not a comment\", b = '/* nor this */';",
    "const c = `x ${a + `// ${b}`} /* kept */`;",
    "const r = /\\/\\/[/*]+/g, q = a.length / 2 / 1;",
    "const d = x => x - 1;",
    "let e = 1",
    "(e)",
    "if (a) /re*/.test(b);",
    "return_ = typeof /x/;",
  ].join("\n"));
  assert.equal(strip("a/**/b"), "a b", "two tokens never merge");
  assert.equal(strip("x = 1 /* c\n */ + 2"), "x = 1\n + 2", "a multi-line comment stays a line break (ASI sees the same code)");
});
t("comment strip: a Worker built from fn.toString() still runs", () => {
  const fnSrc = "function layout(n, edges, o = {}) {\n  // positions on a circle /* not a block */\n  const x = new Float64Array(n), y = new Float64Array(n); /* one per node */\n  const tag = `n=${n} // ${'/*'}`; const re = /\\/\\//;\n  for (let i = 0; i < n; i++) { x[i] = Math.cos(i) * (o.r || 1); y[i] = Math.sin(i) * (o.r || 1); } // done\n  return { x, y, tag, ok: re.test('//') };\n}";
  const run = code => { const fn = vm.runInNewContext("(" + code + ")"); return workerRun(fn, 5, [], { r: 2 }); };
  assert.deepEqual(run(strip(fnSrc)), run(fnSrc));
  assert.ok(!/one per node|positions on/.test(strip(fnSrc)), "comments gone");
});
/** js/core/render-perf.js workerFor: the worker source made from fn.toString(), run with a fake postMessage. */
function workerRun(fn, n, edges, o) {
  const src = `const layout = ${fn.toString()};\nonmessage = e => { const t0 = Date.now(); const r = layout(e.data.n, e.data.edges, e.data.o); postMessage({ id: e.data.id, x: r.x, y: r.y, tag: r.tag, ok: r.ok, ms: Date.now() - t0 }, [r.x.buffer, r.y.buffer]); };`;
  let got = null; const ctx = vm.createContext({ postMessage: m => { got = m; }, Float64Array, Float32Array, Math, Date, Map, Set, Array, Object, Number });
  vm.runInContext(src, ctx); ctx.onmessage({ data: { id: 1, n, edges, o } });
  return { x: Array.from(got.x), y: Array.from(got.y), tag: got.tag, ok: got.ok };
}

/* ---------- full builds ---------- */
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-build-"));
  try {
    const pwa = await B.build("pwa", { out: path.join(tmp, "pwa"), quiet: true });
    const files = f => fs.existsSync(path.join(pwa, f));
    /* the build's bundles (scripts/bundle.js b/manifest.json): the bundle that holds file f, else f itself */
    const man = JSON.parse(fs.readFileSync(path.join(pwa, "b/manifest.json"), "utf8"));
    const holder = f => Object.keys(man.bundles).find(b => man.bundles[b].files.includes(f)) || f;
    t("pwa files", () => {
      for (const f of ["index.html", "manifest.webmanifest", "sw.js", "offline.html", ".nojekyll", "js/platform/platform.js", "js/core/core.js", "vendor/Sortable.min.js", "vendor/marked.min.js", "vendor/purify.min.js", "assets/icons/icon-192.png"]) assert.ok(files(f), f);
      assert.ok(!fs.readdirSync(path.join(pwa, "js")).some(f => /\.(test|smoke)\.js$/.test(f)), "no tests shipped");
    });
    t("pwa manifest", () => {
      const m = JSON.parse(fs.readFileSync(path.join(pwa, "manifest.webmanifest"), "utf8"));
      assert.equal(m.name, "Trellis Tasks"); assert.equal(m.short_name, "Trellis"); assert.equal(m.display, "standalone"); assert.equal(m.start_url, "./");
      assert.equal(m.theme_color, B.TOKENS.bg); assert.equal(m.background_color, B.TOKENS.bg);
      for (const i of m.icons) assert.ok(files(i.src), i.src);
      assert.ok(m.icons.some(i => i.purpose === "maskable"));
    });
    t("pwa manifest: the installed app's capabilities (share target with files, file and launch handling, shortcuts, screenshots)", () => {
      const m = JSON.parse(fs.readFileSync(path.join(pwa, "manifest.webmanifest"), "utf8"));
      const st = m.share_target;
      assert.equal(st.method, "POST"); assert.equal(st.enctype, "multipart/form-data"); assert.ok(st.action.startsWith("./?share-target"), "the worker answers this address");
      assert.deepEqual([st.params.title, st.params.text, st.params.url], ["title", "text", "url"], "text and links still shared");
      assert.equal(st.params.files[0].name, "files"); for (const a of ["image/*", "application/pdf", "text/*"]) assert.ok(st.params.files[0].accept.includes(a), a);
      const fh = m.file_handlers[0]; const exts = Object.values(fh.accept).flat();
      for (const x of [".md", ".txt", ".ics", ".csv", ".json", ".taskpaper"]) assert.ok(exts.includes(x), x);
      assert.ok(fh.action.startsWith("./"), "file handler action inside the scope");
      assert.deepEqual(m.launch_handler.client_mode, ["navigate-existing", "auto"]);
      const urls = m.shortcuts.map(s => s.url);
      assert.ok(urls.includes("./?pwa=quick-entry"), "the Quick entry shortcut (Quick Entry with Autofill)");
      for (const u of ["./#inbox", "./#focus", "./?pwa=quick-add", "./?pwa=mind-sweep", "./#review", "./#calendar", "./?pwa=search"]) assert.ok(urls.includes(u), u);
      for (const s of m.shortcuts) { assert.ok(s.name && s.short_name && s.url.startsWith("./"), s.name); for (const i of s.icons) assert.ok(files(i.src), i.src); }
      assert.equal(m.note_taking.new_note_url, "./?pwa=new-page");
      assert.equal(m.handle_links, "preferred"); assert.ok(m.edge_side_panel.preferred_width >= 300); assert.ok(m.categories.includes("productivity"));
      assert.deepEqual(m.protocol_handlers, [{ protocol: "web+trellis", url: "./?link=%s" }], "protocol handler kept");
      assert.deepEqual(m.display_override, ["window-controls-overlay", "standalone"], "window controls overlay first");
      assert.deepEqual(m.screenshots.map(s => s.form_factor).sort(), ["narrow", "wide"]);
      for (const s of m.screenshots) { const p = parsePNG(fs.readFileSync(path.join(pwa, s.src))); assert.equal(`${p.w}x${p.h}`, s.sizes, s.src); assert.ok(s.label, "screenshot label"); }
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      assert.ok(!JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]).some(f => f.includes("screenshots")), "screenshots are not precached");
      assert.ok(B.SW_IMPORTS.includes("js/platform/pwa-sw.js") && sw.includes("PWASW.install(self)"), "the worker installs the installed app's handlers");
      assert.ok(B.SW_REV >= 5, "SW_REV bumped for the new worker logic");
      assert.deepEqual(m.widgets.map(w => w.tag), ["today", "quickadd"]);
      for (const w of m.widgets) { assert.ok(files(w.ms_ac_template), w.ms_ac_template); assert.ok(/^widgets\/[\w-]+-data\.json$/.test(w.data) && !files(w.data), "widget data is answered by the worker"); assert.ok(w.screenshots.length && files(w.screenshots[0].src)); }
    });
    t("service worker precaches the app shell", () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const cache = sw.match(/const CACHE = "([^"]+)"/)[1]; assert.ok(cache.startsWith("trellis-2.") && cache.includes(`-r${B.SW_REV}-`), cache);
      assert.ok(sw.includes(`const RUNTIME = "trellis-rt-r${B.SW_REV}"`), "versioned runtime cache");
      const shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]);
      for (const f of shell) if (f !== "./") assert.ok(files(f.slice(2)), `precached ${f} exists`);
      for (const f of ["./", "./index.html", "./offline.html", "./js/platform/platform.js", "./js/core/core.js", "./js/i18n/i18n.js", "./vendor/Sortable.min.js", "./manifest.webmanifest", "./assets/icons/icon-192.png"]) assert.ok(shell.includes(f.length > 2 ? "./" + holder(f.slice(2)) : f), f);
      assert.ok(holder("js/core/core.js").startsWith("b/startup-"), "core.js is precached as part of its start-up bundle");
      for (const f of man.covered) assert.ok(!shell.includes("./" + f), `${f} is not precached (its bundle is)`);
      const html = fs.readFileSync(path.join(pwa, "index.html"), "utf8");
      for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) assert.ok(shell.includes("./" + m[1]), `the preload block's ${m[1]} is precached`);
      new Function(sw); // parses
    });
    t("precache: no tests, docs or extra languages, and within its budget", () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]).filter(f => f !== "./").map(f => f.slice(2));
      const bad = shell.filter(f => /\.(test|smoke)\.js$|\.md$|(^|\/)(tests?|docs?|samples?)\/|^locales\//i.test(f));
      assert.deepEqual(bad, [], "precached tests, docs or languages");
      const bytes = shell.reduce((s, f) => s + fs.statSync(path.join(pwa, f)).size, 0);
      assert.ok(B.PRECACHE_BUDGET <= 7 * 1024 * 1024, "the budget is not raised quietly");
      assert.ok(bytes <= B.PRECACHE_BUDGET, `precache ${(bytes / 1048576).toFixed(2)} MB over the ${(B.PRECACHE_BUDGET / 1048576).toFixed(0)} MB budget`);
      // a ratchet on the bundled file count (app/test/startup-baseline.json "precache", also checked without a build by
      // app/test/startup.test.js SU-03 through scripts/startup-metrics.js precacheCount, which must agree with the build)
      const base = JSON.parse(fs.readFileSync(path.join(ROOT, "app/test/startup-baseline.json"), "utf8")).precache;
      assert.ok(shell.length <= base, `precache holds ${shell.length} files, over the ratchet's ${base}: load new start-up code lazily`);
      // precacheCount() works out the bundled plan from app/ without building: it must give this build's number
      assert.equal(require("./startup-metrics.js").precacheCount(), shell.length, "startup-metrics precacheCount() matches the bundled build");
      const plainShell = B.precachePlan(pwa, B.buildHTML(fs.readFileSync(path.join(ROOT, "app/index.html"), "utf8"), "pwa", { storage: true, sync: true, syncHttp: false }).html).shell;
      assert.ok(shell.length < plainShell.length / 2, `bundled: ${shell.length} precached files (unbundled ${plainShell.length})`);
      console.log(`  note: PWA precache ${shell.length + 1} entries, ${(bytes / 1048576).toFixed(2)} MB (budget ${(B.PRECACHE_BUDGET / 1048576).toFixed(0)} MB)`);
    });
    t("everything else is cached on first use, by content hash", () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const shell = new Set(JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]).map(f => f.slice(2)));
      const lazy = JSON.parse(sw.match(/const LAZY = (\{.*\});/)[1]);
      const all = []; const walk = d => fs.readdirSync(path.join(pwa, d), { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : all.push(path.join(d, e.name).split(path.sep).join("/")));
      walk("");
      const covered = new Set(man.covered);
      for (const f of all) if (f !== "sw.js" && f !== ".nojekyll") assert.ok(covered.has(f) ? !shell.has(f) && !Object.prototype.hasOwnProperty.call(lazy, f) : shell.has(f) !== Object.prototype.hasOwnProperty.call(lazy, f), `${f} is either precached or loaded on first use (or, covered by a bundle, neither)`);
      for (const f of ["locales/de.json", "locales/ja.json", "js/spaces/live.js", holder("js/taskwarrior/reports-ui.js")]) assert.ok(lazy[f], f);
      assert.ok(holder("js/taskwarrior/reports-ui.js").startsWith("b/") && !lazy["js/taskwarrior/reports-ui.js"], "the worker lists the bundle, not the file it covers");
      const crypto = require("node:crypto");
      for (const [f, h] of Object.entries(lazy)) assert.equal(h, crypto.createHash("sha256").update(fs.readFileSync(path.join(pwa, f))).digest("hex").slice(0, 16), f);
      const locales = JSON.parse(sw.match(/const LOCALES = (\[.*\]);/)[1]);
      assert.ok(locales.includes("de") && locales.includes("zh-Hant") && !locales.includes("en") && !locales.includes("pending"), "languages the worker can warm at install");
    });
    t("built html references only shipped files", () => {
      const html = fs.readFileSync(path.join(pwa, "index.html"), "utf8");
      for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) { assert.ok(!/^https?:/.test(m[1]), m[1]); assert.ok(files(m[1]), m[1]); }
    });
    t("shipped scripts have no comments, still parse and keep every token (TypeScript scanner)", () => {
      const ts = require("typescript");
      const toks = src => { const sf = ts.createSourceFile("x.js", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS); const out = []; const walk = n => { if (n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode) return; const ch = n.getChildren(sf); if (!ch.length) { if (n.kind !== ts.SyntaxKind.EndOfFileToken) out.push(n.getText(sf)); return; } ch.forEach(walk); }; walk(sf); return { out: out.join("\u0000"), diag: sf.parseDiagnostics.length }; };
      let nFiles = 0, before = 0, after = 0;
      for (const d of ["js", "lib"]) for (const f of fs.readdirSync(path.join(pwa, d), { recursive: true })) {
        if (!String(f).endsWith(".js")) continue; const rel = d + "/" + String(f).split(path.sep).join("/");
        const built = fs.readFileSync(path.join(pwa, rel), "utf8"); nFiles++; after += built.length;
        new vm.Script(built, { filename: rel }); // parses
        if (rel === B.APP_FILES.languages) continue; // also loses its embedded catalogues (i18n-embed strip)
        const src = fs.readFileSync(path.join(ROOT, "app", rel), "utf8"); before += src.length;
        const a = toks(src), b = toks(built);
        assert.ok(a.out === b.out && b.diag <= a.diag, `${rel}: tokens changed by the comment strip`);
        assert.equal(strip(built), built, `${rel}: no comments left`);
      }
      assert.ok(nFiles > 300 && after < before, `${nFiles} scripts, ${before} -> ${after} chars`);
      assert.ok(!fs.readFileSync(path.join(pwa, "js/core/core.js"), "utf8").includes("Trellis core, part 1 of 5"), "core.js header comment gone");
      assert.ok(fs.readFileSync(path.join(ROOT, "app/js/core/core.js"), "utf8").includes("Trellis core, part 1 of 5"), "the source keeps it");
    });
    t("the slip-box graph layout worker (fn.toString(), js/core/render-perf.js) runs from the stripped build", () => {
      const ts = require("typescript");
      const fnOf = file => { const text = fs.readFileSync(file, "utf8"); const sf = ts.createSourceFile("z.js", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS); let hit = null; const v = n => { if (!hit && ts.isFunctionDeclaration(n) && n.name && n.name.text === "layout" && n.parameters.length === 3) hit = n.getText(sf); ts.forEachChild(n, v); }; v(sf); assert.ok(hit, file + ": function layout"); return hit; };
      const built = fnOf(path.join(pwa, "js/notes/zettel.js")), src = fnOf(path.join(ROOT, "app/js/notes/zettel.js"));
      const fnB = vm.runInNewContext("(" + built + ")"), fnS = vm.runInNewContext("(" + src + ")");
      const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]]; const o = { iterations: 20 };
      const rb = workerRun(fnB, 4, edges, o), rs = workerRun(fnS, 4, edges, o);
      assert.equal(rb.x.length, 4); assert.deepEqual(rb, rs, "same layout from the stripped worker source");
    });
    await ta("service worker warms every lazily loaded js/ and lib/ module into the runtime cache (offline after the first visit)", async () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]); const lazy = JSON.parse(sw.match(/const LAZY = (\{.*\});/)[1]);
      const want = Object.keys(lazy).filter(f => /^(js|lib|b)\//.test(f)), office = holder("js/notes/office-export.js");
      assert.ok(office.startsWith("b/lz-office") && holder("lib/ooxml.js") === office && want.includes(office) && want.includes(holder("js/taskwarrior/reports-ui.js")), "the Lazy groups' bundles are in LAZY");
      assert.ok(!shell.includes("./" + office), "and not precached");
      const caches = new Map(); const open = n => { if (!caches.has(n)) { const m = new Map(); caches.set(n, { m, match: async r => m.get(typeof r === "string" ? r : r.url) || undefined, put: async (r, res) => { m.set(typeof r === "string" ? r : r.url, res); }, keys: async () => [...m.keys()].map(url => ({ url })), delete: async r => m.delete(r.url) }); } return caches.get(n); };
      const H = {}; const fetched = [];
      const self = { location: new URL("https://app.example/"), addEventListener: (k, f) => { H[k] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, navigator: { languages: ["en"] } };
      const ctx = vm.createContext({ self, caches: { open: async n => open(n), keys: async () => [...caches.keys()], delete: async n => caches.delete(n) }, fetch: async req => { const u = typeof req === "string" ? req : req.url; fetched.push(u); const res = new Response("x", { status: 200, headers: { "content-type": "text/javascript" } }); Object.defineProperty(res, "type", { value: "basic" }); return res; },
        Request, Response, Headers, URL, Promise, Set, Map, Object, JSON, console, importScripts: () => {}, setTimeout, crypto: globalThis.crypto });
      ctx.registration = { scope: "https://app.example/" }; ctx.importScripts = f => vm.runInContext(fs.readFileSync(path.join(pwa, f), "utf8"), ctx); // the checker of messages, as the browser loads it: in its place in sw.js
      vm.runInContext(sw, ctx);
      const fire = async (k, data, from = "https://app.example/index.html") => { let p = Promise.resolve(); await H[k]({ data, source: { url: from }, waitUntil: x => { p = x; } }); await p; };
      await fire("install"); await fire("activate");
      const rt = [...caches.keys()].find(k => k.startsWith("trellis-rt-"));
      for (let i = 0; i < 200 && open(rt).m.size < want.length; i++) await new Promise(r => setTimeout(r, 5));
      const got = new Set([...open(rt).m.keys()].map(u => u.slice("https://app.example/".length)));
      assert.deepEqual(want.filter(f => !got.has(f)), [], "every js/ and lib/ LAZY file is in the runtime cache after activate");
      assert.equal(open(rt).m.get("https://app.example/" + office).headers.get("x-trellis-hash"), lazy[office], "tagged with this build's hash");
      const n0 = fetched.length; await fire("message", "warm-lazy"); assert.equal(fetched.length, n0, "warming again fetches nothing already warm");
      open(rt).m.clear(); await fire("message", "warm-lazy", "https://app.example.evil/"); await fire("message", "warm-lazy", null); assert.equal(fetched.length, n0, "asked by another page: nothing happens");
      await fire("message", "warm-lazy"); assert.ok(fetched.length > n0, "asked by its own page: it fetches again");
      const html = fs.readFileSync(path.join(pwa, "index.html"), "utf8"); assert.ok(html.includes('postMessage("warm-lazy")'), "the page asks the worker to warm when idle");
    });
    await ta("service worker: share target POST, notification actions, periodic and background sync (js/platform/pwa-sw.js in sw.js)", async () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const H = {}, posted = [], badges = [], fetched = [];
      const win = { postMessage: m => posted.push(m), focus: async () => { posted.push("focus"); } };
      let wins = [win];
      const self = { location: new URL("https://app.example/"), addEventListener: (k, f) => { (H[k] = H[k] || []).push(f); }, skipWaiting: async () => {}, registration: { showNotification: async () => {} },
        clients: { claim: async () => {}, matchAll: async () => wins, openWindow: async u => { posted.push("open " + u); } }, navigator: { languages: ["en"], setAppBadge: async n => { badges.push(n); }, clearAppBadge: async () => { badges.push(0); } },
        fetch: async u => { fetched.push(String(u.url || u)); return new Response("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", { status: 200 }); } };
      const ctx = vm.createContext({ self, caches: { open: async () => ({ match: async () => undefined, put: async () => {}, keys: async () => [], delete: async () => true }), keys: async () => [], delete: async () => true },
        fetch: self.fetch, Request, Response, Headers, URL, URLSearchParams, FormData, File, Blob, Promise, Set, Map, Object, JSON, console, setTimeout, crypto: globalThis.crypto });
      ctx.importScripts = (...list) => list.forEach(f => vm.runInContext(fs.readFileSync(path.join(pwa, f), "utf8"), ctx, { filename: f }));
      vm.runInContext(sw, ctx);
      assert.ok(H.fetch.length >= 2 && H.notificationclick.length >= 1 && H.widgetclick && H.periodicsync && H.sync, "handlers added");
      // stand-ins for IndexedDB (the worker's stores)
      vm.runInContext(`globalThis.__db = { shares: {}, queue: [], kv: { feeds: [{ id: "f1", url: "https://cal.example/a.ics" }, { id: "f2", url: "http://insecure.example/b.ics" }], badge: { n: 4 } } };
        PWASW.shares.put = async (g, id, v) => { __db.shares[id] = v; return id; }; PWASW.queue.add = async (g, v) => { __db.queue.push(v); return __db.queue.length; };
        PWASW.kv.get = async (g, k) => __db.kv[k]; PWASW.kv.put = async (g, k, v) => { __db.kv[k] = v; return true; };`, ctx);
      const fire = async (k, ev) => { const ps = []; let res = null; for (const f of H[k]) f(Object.assign({ waitUntil: p => ps.push(p), respondWith: p => { res = p; } }, ev)); await Promise.all(ps); return res && (await res); };
      // share target: a POST with files is kept, then a 303 to the app
      const fd = new FormData(); fd.append("title", "Trip"); fd.append("text", "Look"); fd.append("files", new File([new Uint8Array(8)], "beach.png", { type: "image/png" })); fd.append("files", new File(["MZ"], "tool.exe", { type: "application/x-msdownload" }));
      const navReq = (u, o) => Object.defineProperty(new Request(u, Object.assign({ referrer: "" }, o)), "mode", { value: "navigate" }); // what the system share sheet sends
      const r = await fire("fetch", { request: navReq("https://app.example/?share-target=1", { method: "POST", body: fd }) });
      assert.equal(r.status, 303); const loc = new URL(r.headers.get("location")); assert.equal(loc.searchParams.get("share-target"), "1");
      const kept = vm.runInContext("__db.shares", ctx)[loc.searchParams.get("shared")];
      assert.ok(kept && kept.title === "Trip" && kept.text === "Look" && kept.files.length === 1 && kept.files[0].name === "beach.png" && kept.skipped === 1, "the share is kept within its rules");
      // CPL-02: a form on another site (its referrer) or a POST that is not a navigation is not kept: a plain redirect to the app
      const n0 = Object.keys(vm.runInContext("__db.shares", ctx)).length;
      for (const rq of [navReq("https://app.example/?share-target=1", { method: "POST", body: fd, referrer: "https://evil.example/page" }), new Request("https://app.example/?share-target=1", { method: "POST", body: fd })]) {
        const x = await fire("fetch", { request: rq }); assert.ok(x && x.status === 303 && x.headers.get("location") === "https://app.example/", "CPL-02: answered with the app's address only");
      }
      assert.equal(Object.keys(vm.runInContext("__db.shares", ctx)).length, n0, "CPL-02: a cross-site or non-navigation share POST keeps nothing");
      const same = await fire("fetch", { request: navReq("https://app.example/?share-target=1", { method: "POST", body: fd, referrer: "https://app.example/#inbox" }) });
      assert.ok(same && /shared=/.test(same.headers.get("location")), "a share from the app's own page is kept");
      const g = await fire("fetch", { request: new Request("https://app.example/?share-target=1&text=x") }); assert.ok(!g || g.status !== 303, "a GET share is the page's (the app shell, no redirect)");
      assert.equal(await fire("fetch", { request: new Request("https://app.example/v1/data", { method: "POST", body: "{}" }) }), null, "other POSTs go to the network");
      // notification actions on the page's reminders: queued, open windows told; Web Push's handler leaves them alone
      const note = (action, data) => fire("notificationclick", { action, notification: { data, close() {} } });
      await note("complete", { local: true, taskId: "t1" });
      assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("__db.queue", ctx).map(q => [q.action, q.taskId]))), [["complete", "t1"]]);
      const plain = x => JSON.parse(JSON.stringify(x)); // objects made inside the vm
      assert.deepEqual(plain(posted), [{ type: "trellis-pwa", what: "queue" }], "the open window is told, nothing else happens");
      posted.length = 0; await note("", { local: true, taskId: "t1" });
      assert.deepEqual(plain(posted), [{ type: "trellis-open-task", id: "t1" }, "focus"], "a plain click focuses the task");
      posted.length = 0; wins = []; await note("snooze", { local: true, taskId: "t2" });
      assert.equal(vm.runInContext("__db.queue.length", ctx), 2, "with no window open the action waits in the queue"); assert.deepEqual(posted, []);
      // periodic refresh with no window: calendars (https only) into kv, the badge set
      fetched.length = 0; await fire("periodicsync", { tag: "trellis-refresh" });
      assert.deepEqual(fetched, ["https://cal.example/a.ics"]); assert.ok(vm.runInContext("!!__db.kv['ics:f1'] && !__db.kv['ics:f2']", ctx)); assert.deepEqual(badges, [4]);
      wins = [win]; posted.length = 0; await fire("periodicsync", { tag: "trellis-refresh" }); await fire("sync", { tag: "trellis-flush" }); await fire("sync", { tag: "other" });
      assert.deepEqual(posted.map(m => m.what), ["periodic", "flush"], "with a window open it refreshes and flushes itself");
      // a Web Push reminder still goes to its sync server (the same handler), not the queue
      fetched.length = 0; await note("complete", { actionUrl: "https://app.example/push/action/1", taskId: "t9" }); // the sync server that serves the app (another server must be in the lock flag's origins: test/wave10-int.test.js)
      assert.ok(fetched.some(u => u.startsWith("https://app.example/push/action/1?a=complete")) && vm.runInContext("__db.queue.length", ctx) === 2, "Web Push Complete posts to the sync server");
      // Windows widgets: the data answered from kv, Quick add queued as a capture, the widgets refreshed through self.widgets
      vm.runInContext(`__db.kv["widget-today"] = { title: "Today", items: [{ title: "Pay rent", when: "Today" }] }; __db.kv["widget-labels"] = { add: "Add" };`, ctx);
      const wd = await fire("fetch", { request: new Request("https://app.example/widgets/today-data.json") });
      assert.deepEqual(plain(await wd.json()), { title: "Today", empty: "Nothing due today", count: 1, items: [{ title: "Pay rent", when: "Today" }] });
      vm.runInContext(`__db.kv["widget-today"].locked = true;`, ctx);
      assert.equal((await (await fire("fetch", { request: new Request("https://app.example/widgets/today-data.json") })).json()).count, 0, "nothing shown while App Lock is on");
      const updated = []; self.widgets = { getByTag: async tag => ({ definition: { tag, msAcTemplate: "https://app.example/assets/widgets/" + (tag === "today" ? "today" : "quick-add") + ".json" } }), updateByTag: async (tag, x) => { updated.push([tag, JSON.parse(x.data)]); } };
      posted.length = 0; await fire("widgetclick", { action: "add", data: JSON.stringify({ text: "Buy stamps" }) });
      assert.ok(vm.runInContext("__db.queue.some(q => q.kind === 'capture' && q.text === 'Buy stamps')", ctx), "Quick add queues a capture");
      assert.deepEqual(posted.map(m => m.what), ["queue"]); assert.equal(updated[0][0], "quickadd");
      updated.length = 0; await fire("widgetinstall", { widget: { definition: { tag: "today" } } }); assert.equal(updated[0][0], "today");
      for (const f of Object.keys(B.WIDGET_TEMPLATES)) { const c = JSON.parse(fs.readFileSync(path.join(pwa, f), "utf8")); assert.equal(c.type, "AdaptiveCard", f); }
    });
    t("share target rules (PWASW.parseShare)", () => {
      const PW = require(path.join(ROOT, "app/js/platform/pwa-sw.js"));
      const fd = new FormData(); fd.append("text", "x".repeat(30000));
      for (let i = 0; i < 12; i++) fd.append("files", new File(["a"], `n${i}.md`, { type: "" }));
      const r = PW.parseShare(fd);
      assert.equal(r.text, "", "over 20,000 characters: refused at the inbound boundary (lib/inbound.js), not cut"); assert.equal(r.files.length, PW.MAX_FILES); assert.equal(r.skipped, 2);
      const ok = new FormData(); ok.append("title", "Line\none"); ok.append("text", "Bad\u0000text"); ok.append("url", "https://example.com/");
      assert.deepEqual([PW.parseShare(ok).title, PW.parseShare(ok).text, PW.parseShare(ok).url], ["Line\none", "", "https://example.com/"], "a NUL refuses that field only");
      const big = new FormData(); big.append("files", new File([new Uint8Array(PW.MAX_BYTES + 1)], "huge.png", { type: "image/png" }));
      assert.deepEqual([PW.parseShare(big).files.length, PW.parseShare(big).skipped], [0, 1], "over the size limit");
    });
    const again = await B.build("pwa", { out: path.join(tmp, "pwa2"), quiet: true });
    t("cache name is deterministic", () => assert.equal(fs.readFileSync(path.join(pwa, "sw.js"), "utf8").match(/CACHE = "[^"]+"/)[0], fs.readFileSync(path.join(again, "sw.js"), "utf8").match(/CACHE = "[^"]+"/)[0]));
    const desk = await B.build("desktop", { out: path.join(tmp, "desk"), quiet: true });
    t("desktop build", () => {
      assert.ok(fs.existsSync(path.join(desk, "capture.html")));
      assert.ok(!fs.existsSync(path.join(desk, "sw.js")) && !fs.existsSync(path.join(desk, "manifest.webmanifest")));
      assert.ok(fs.readFileSync(path.join(desk, "capture.html"), "utf8").includes('invoke("capture_forward"'));
    });
    { // Quick Entry with Autofill: the capture window fills in a copied link once when it opens (the script run in a stub)
      const capScript = fs.readFileSync(path.join(desk, "capture.html"), "utf8").match(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/i)[1];
      const el = { value: "", textContent: "", focus() {}, setSelectionRange() {}, addEventListener() {} };
      const capCtx = { window: {}, document: { getElementById: () => el }, navigator: { clipboard: { readText: async () => "https://example.com/article" } }, addEventListener() {} };
      vm.createContext(capCtx); vm.runInContext(capScript, capCtx); await new Promise(r => setTimeout(r, 20));
      t("desktop quick capture: a copied link fills the field (Quick Entry with Autofill)", () => assert.strictEqual(el.value, " https://example.com/article"));
    }
    const web = await B.build("web", { out: path.join(tmp, "web"), quiet: true });
    t("web build", () => assert.ok(!fs.existsSync(path.join(web, "js", "platform", "platform.js"))));
    t("version file matches package.json and ships", () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
      const src = fs.readFileSync(B.VERSION_FILE, "utf8"); assert.equal(src, B.versionSource(pkg)); assert.equal(require(B.VERSION_FILE), pkg);
      const wm = JSON.parse(fs.readFileSync(path.join(web, "b/manifest.json"), "utf8")), vb = wm.startup.find(b => wm.bundles[b].files.includes("js/core/version.js"));
      assert.ok(fs.existsSync(path.join(web, "js", "core", "version.js")) && vb && fs.readFileSync(path.join(web, "index.html"), "utf8").includes(`src="${vb}"`), "version.js ships and loads at start-up (in its start-up bundle)");
      assert.equal(B.syncVersionFile(), false, "already in sync after a build");
    });
    const V = require("./version.js");
    t("all versions agree (scripts/version.js --check: packages, lockfiles, server, Tauri, Cargo, version.js)", () => {
      assert.deepStrictEqual(V.check(), [], "run node scripts/version.js sync");
      assert.equal(require(path.join(ROOT, "server", "package.json")).version, V.rootVersion(), "the server reports the app version at /health");
    });
    t("version codes order pre-releases before the release", () => {
      const seq = ["1.9.9", "2.0.0-alpha.1", "2.0.0-beta.1", "2.0.0-beta.2", "2.0.0-rc.1", "2.0.0", "2.0.1", "2.1.0"];
      const codes = seq.map(v => V.androidVersion(v).versionCode);
      assert.deepStrictEqual(codes.slice().sort((a, b) => a - b), codes, codes.join(" < "));
      assert.deepStrictEqual(V.appleVersion("2.0.0-beta.1"), { marketingVersion: "2.0.0", buildNumber: "2000031" });
      assert.equal(V.wixVersion("2.0.0-beta.1"), "2.0.0.31"); assert.equal(V.wixVersion("2.0.0"), "2.0.0.99");
      for (const bad of ["2.0", "2.0.0-beta", "2.0.0-dev.1", "2.0.0-beta.30", "v2.0.0"]) assert.throws(() => V.parse(bad), /2\.0|v2|must/, bad);
      const P = require(path.join(ROOT, "app", "js", "platform", "platform.js"));
      for (let i = 1; i < seq.length; i++) { assert.equal(P.compareVersions(seq[i], seq[i - 1]), 1, `${seq[i]} > ${seq[i - 1]}`); assert.equal(P.compareVersions(seq[i - 1], seq[i]), -1); }
      assert.equal(P.compareVersions("v2.0.0-beta.1", "2.0.0-beta.1+build.7"), 0);
    });
    t("SBOM: CycloneDX 1.5 with every vendored library (SRI hashes), npm, Cargo, and the server's own packages", () => {
      const SB = require("./sbom.js"); const doc = SB.build();
      assert.equal(doc.bomFormat, "CycloneDX"); assert.equal(doc.specVersion, "1.5"); assert.match(doc.serialNumber, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      assert.equal(doc.metadata.component.version, V.rootVersion());
      const refs = new Set(["trellis"]); for (const c of doc.components) { assert.ok(!refs.has(c["bom-ref"]), "unique bom-ref " + c["bom-ref"]); refs.add(c["bom-ref"]); for (const s of c.components || []) refs.add(s["bom-ref"]); }
      for (const d of doc.dependencies) for (const r of [d.ref, ...d.dependsOn]) assert.ok(refs.has(r), "dependency graph names a listed component: " + r);
      const files = doc.components.filter(c => c["bom-ref"].startsWith("web:")).flatMap(c => c.components || [c]);
      for (const v of B.VENDOR) {
        const f = files.find(x => x.name === `vendor/${v.file}`); assert.ok(f, "SBOM lists vendor/" + v.file);
        assert.equal(f.hashes[0].alg, "SHA-384"); assert.equal(Buffer.from(f.hashes[0].content, "hex").toString("base64"), v.integrity.slice(7), v.file + " hash = its SRI pin");
      }
      assert.ok(doc.components.some(c => c.name === "katex") && doc.components.some(c => c.name === "Inter"), "CDN-only libraries and fonts are listed");
      assert.ok(doc.components.some(c => c["bom-ref"].startsWith("cargo:tauri@")) && doc.components.some(c => c["bom-ref"].startsWith("npm:mobile:@capacitor/core")), "Cargo and mobile npm packages");
      const srv = doc.components.find(c => c["bom-ref"] === "trellis-sync-server");
      assert.equal(srv.properties[0].value, "jose"); assert.deepStrictEqual(doc.dependencies.find(d => d.ref === "trellis-sync-server").dependsOn, ["npm:server:jose"]);
      assert.match(doc.components.find(c => c["bom-ref"] === "npm:server:jose").hashes[0].alg, /^SHA-/, "the server's package carries its lockfile hash");
      assert.deepStrictEqual(SB.parseCargoLock('version = 3\n\n[[package]]\nname = "a"\nversion = "1.0.0"\nsource = "registry+x"\ndependencies = [\n "b 2.0.0",\n]\n'), [{ name: "a", version: "1.0.0", source: "registry+x", checksum: undefined, dependencies: ["b 2.0.0"] }]);
      assert.equal(JSON.stringify(SB.build()), JSON.stringify(doc), "deterministic");
    });
    t("SBOM --part web / server: one deliverable each, valid graphs, server/vendor files hashed from disk and on their pins", () => {
      const SB = require("./sbom.js");
      const check = d => {
        assert.equal(d.bomFormat, "CycloneDX"); assert.equal(d.specVersion, "1.5"); assert.match(d.serialNumber, /^urn:uuid:/);
        const refs = new Set([d.metadata.component["bom-ref"]]); for (const c of d.components) { refs.add(c["bom-ref"]); for (const s of c.components || []) refs.add(s["bom-ref"]); }
        for (const x of d.dependencies) for (const r of [x.ref, ...x.dependsOn]) assert.ok(refs.has(r), "graph names a listed component: " + r);
        assert.ok(!d.components.some(c => /^(npm|cargo):/.test(c["bom-ref"]) && !c["bom-ref"].startsWith("npm:server:")), "no lockfile tooling in a per-deliverable SBOM (the server's own packages are part of the server)");
      };
      const web = SB.build("web"); check(web);
      assert.equal(web.metadata.component.name, "trellis-web");
      for (const v of B.VENDOR) assert.ok(web.components.some(c => (c.components || []).some(f => f.name === `vendor/${v.file}`)), "web SBOM lists vendor/" + v.file);
      const srv = SB.build("server"); check(srv);
      assert.equal(srv.metadata.component.name, "trellis-sync-server"); assert.equal(srv.metadata.component.version, V.rootVersion());
      const argon = srv.components.find(c => c["bom-ref"].startsWith("server:hash-wasm@"));
      assert.ok(argon, "server/vendor/argon2.umd.min.js is listed");
      const pin = B.VENDOR.find(v => v.file === "argon2.umd.min.js").integrity;
      assert.equal(Buffer.from(argon.hashes[0].content, "hex").toString("base64"), pin.slice(7), "the server's copy matches its pin");
      assert.ok(argon.properties.some(p => p.name === "trellis:matches-pin" && p.value === "true"));
      assert.equal(JSON.stringify(SB.build("server")), JSON.stringify(srv), "deterministic");
      assert.notEqual(web.serialNumber, srv.serialNumber);
      assert.throws(() => SB.build("desktop"), /unknown --part/);
    });
    t("SBOM --all: one run writes the three documents of the per-part runs; ci.yml and release.yml run it once", () => {
      const SB = require("./sbom.js"), { spawnSync } = require("node:child_process");
      const dir = fs.mkdtempSync(path.join(tmp, "sbom-")), f = n => path.join(dir, n);
      const env = Object.assign({}, process.env, { SOURCE_DATE_EPOCH: "1700000000" });
      const run = a => { const r = spawnSync(process.execPath, [path.join(__dirname, "sbom.js"), ...a], { encoding: "utf8", env }); assert.equal(r.status, 0, r.stderr); };
      run(["--all", "--out", f("a.json"), "--out-web", f("w.json"), "--out-server", f("s.json")]);
      run(["--out", f("a1.json")]); run(["--part", "web", "--out", f("w1.json")]); run(["--part", "server", "--out", f("s1.json")]);
      for (const [x, y] of [["a.json", "a1.json"], ["w.json", "w1.json"], ["s.json", "s1.json"]]) assert.equal(fs.readFileSync(f(x), "utf8"), fs.readFileSync(f(y), "utf8"), x);
      assert.notEqual(spawnSync(process.execPath, [path.join(__dirname, "sbom.js"), "--all", "--out", "-"], { encoding: "utf8", env }).status, 0, "--all never writes to stdout");
      for (const wf of ["ci.yml", "release.yml"]) {
        const y = fs.readFileSync(path.join(ROOT, ".github", "workflows", wf), "utf8");
        assert.equal((y.match(/node scripts\/sbom\.js\b/g) || []).length, 1, wf + ": one sbom.js run");
        assert.match(y, /node scripts\/sbom\.js --all\b/, wf);
      }
      const { ARGON } = require(path.join(ROOT, "server", "scripts", "vendor.js"));
      const argon = SB.serverVendorComponents();
      assert.deepStrictEqual(argon.map(c => c.properties.find(p => p.name === "trellis:file").value), [`server/vendor/${ARGON.file}`], "the server's own vendor list (ARGON)");
    });
    t("reproducible build: the PWA's file lists do not depend on directory order", () => {
      const dir = fs.mkdtempSync(path.join(tmp, "order-"));
      for (const f of ["index.html", "b.js", "a/z.js", "a/b.json", "css/x.css", "locales/de.json", "locales/en.json", "Z.txt"]) {
        fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), f);
      }
      const html = '<script src="b.js"></script>';
      const a = B.precachePlan(dir, html);
      const real = fs.readdirSync;
      fs.readdirSync = (...args) => real.apply(fs, args).reverse(); // another file system's order
      let b; try { b = B.precachePlan(dir, html); } finally { fs.readdirSync = real; }
      assert.deepStrictEqual(b.shell, a.shell); assert.deepStrictEqual(Object.keys(b.lazy), Object.keys(a.lazy)); assert.deepStrictEqual(b.locales, a.locales);
      assert.deepStrictEqual(a.shell, a.shell.slice().sort(), "sorted");
      assert.equal(B.serviceWorker("c", a.shell, a.lazy, a.locales), B.serviceWorker("c", b.shell, b.lazy, b.locales));
    });
    t("THIRD_PARTY_NOTICES.md names every vendored and CDN-loaded library with its pinned version", () => {
      const notes = fs.readFileSync(path.join(ROOT, "THIRD_PARTY_NOTICES.md"), "utf8");
      for (const v of B.VENDOR) assert.ok(notes.includes(`\`${v.pkg}\``) && notes.includes(v.version), `THIRD_PARTY_NOTICES.md: ${v.pkg} ${v.version}`);
      for (const c of require("./sbom.js").webComponents()) assert.ok(notes.includes(c.name) && (!c.version || notes.includes(c.version)), `THIRD_PARTY_NOTICES.md: ${c.name} ${c.version || ""}`);
    });
    t("OPERATIONS.md environment reference is current and lists every variable the server reads", () => {
      const E = require("./env-reference.js");
      assert.equal(fs.readFileSync(E.DOC, "utf8"), E.updated(), "run node scripts/env-reference.js");
      const block = E.render();
      for (const n of E.variables().keys()) assert.ok(block.includes("`" + n + "`"), n);
      assert.ok(E.variables().has("TRELLIS_SYNC_TRUST_PROXY") && !block.includes("Read by `server/src/"), "every variable has a default and a purpose");
      assert.equal(E.firstSentence("Listen address. More text (e.g. this)."), "Listen address.");
    });
    t("mobile native projects take the root version (setup-native.js)", () => {
      const S = require(path.join(ROOT, "mobile", "scripts", "setup-native.js"));
      const g = S.gradleWithVersion(`android {\n    defaultConfig {\n        applicationId "app.trellis.tasks"\n        versionCode 1\n        versionName "1.0"\n    }\n}\n`, "2.0.0-beta.1");
      assert.match(g, /versionCode 2000031\n/); assert.match(g, /versionName "2\.0\.0-beta\.1"/);
      const pbx = S.pbxprojWithVersion("\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n\t\t\t\tMARKETING_VERSION = 1.0;\n\t\t\t\tMARKETING_VERSION = 1.0;\n", "2.0.0-beta.1");
      assert.equal(pbx, "\t\t\t\tCURRENT_PROJECT_VERSION = 2000031;\n\t\t\t\tMARKETING_VERSION = 2.0.0;\n\t\t\t\tMARKETING_VERSION = 2.0.0;\n");
    });
    console.log(`ok ${n} build checks`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
