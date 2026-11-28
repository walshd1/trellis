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
const at = (s, sub) => { const i = s.indexOf(sub); assert.ok(i >= 0, `missing ${sub}`); return i; };

/* ---------- HTML assembly ---------- */
const FRAG = `<title>Trellis Tasks</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
<style>:root{--bg:#fff}</style>
<div class="app" id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
<script src="https://unpkg.com/dompurify@3.4.18/dist/purify.min.js"></script>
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
  assert.ok(html.includes("fonts.googleapis.com"), "font stylesheet kept (falls back to system fonts offline)");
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

/* ---------- full builds ---------- */
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-build-"));
  try {
    const pwa = await B.build("pwa", { out: path.join(tmp, "pwa"), quiet: true });
    const files = f => fs.existsSync(path.join(pwa, f));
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
    t("service worker precaches the app shell", () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const cache = sw.match(/const CACHE = "([^"]+)"/)[1]; assert.ok(cache.startsWith("trellis-2.") && cache.includes(`-r${B.SW_REV}-`), cache);
      assert.ok(sw.includes(`const RUNTIME = "trellis-rt-r${B.SW_REV}"`), "versioned runtime cache");
      const shell = JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]);
      for (const f of shell) if (f !== "./") assert.ok(files(f.slice(2)), `precached ${f} exists`);
      for (const f of ["./", "./index.html", "./offline.html", "./js/platform/platform.js", "./js/core/core.js", "./js/i18n/i18n.js", "./vendor/Sortable.min.js", "./manifest.webmanifest", "./assets/icons/icon-192.png"]) assert.ok(shell.includes(f), f);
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
      // a ratchet on the file count (app/test/startup-baseline.json "precache", also checked without a build by
      // app/test/startup.test.js SU-03 through scripts/startup-metrics.js precacheCount, which must agree with the build)
      const base = JSON.parse(fs.readFileSync(path.join(ROOT, "app/test/startup-baseline.json"), "utf8")).precache;
      assert.ok(shell.length <= base, `precache holds ${shell.length} files, over the ratchet's ${base}: load new start-up code lazily`);
      assert.equal(require("./startup-metrics.js").precacheCount(), shell.length, "startup-metrics precacheCount() matches the build");
      console.log(`  note: PWA precache ${shell.length + 1} entries, ${(bytes / 1048576).toFixed(2)} MB (budget ${(B.PRECACHE_BUDGET / 1048576).toFixed(0)} MB)`);
    });
    t("everything else is cached on first use, by content hash", () => {
      const sw = fs.readFileSync(path.join(pwa, "sw.js"), "utf8");
      const shell = new Set(JSON.parse(sw.match(/const SHELL = (\[.*\]);/)[1]).map(f => f.slice(2)));
      const lazy = JSON.parse(sw.match(/const LAZY = (\{.*\});/)[1]);
      const all = []; const walk = d => fs.readdirSync(path.join(pwa, d), { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : all.push(path.join(d, e.name).split(path.sep).join("/")));
      walk("");
      for (const f of all) if (f !== "sw.js" && f !== ".nojekyll") assert.ok(shell.has(f) !== Object.prototype.hasOwnProperty.call(lazy, f), `${f} is either precached or loaded on first use`);
      for (const f of ["locales/de.json", "locales/ja.json", "js/spaces/live.js", "js/taskwarrior/reports-ui.js"]) assert.ok(lazy[f], f);
      const crypto = require("node:crypto");
      for (const [f, h] of Object.entries(lazy)) assert.equal(h, crypto.createHash("sha256").update(fs.readFileSync(path.join(pwa, f))).digest("hex").slice(0, 16), f);
      const locales = JSON.parse(sw.match(/const LOCALES = (\[.*\]);/)[1]);
      assert.ok(locales.includes("de") && locales.includes("zh-Hant") && !locales.includes("en") && !locales.includes("pending"), "languages the worker can warm at install");
    });
    t("built html references only shipped files", () => {
      const html = fs.readFileSync(path.join(pwa, "index.html"), "utf8");
      for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) { assert.ok(!/^https?:/.test(m[1]), m[1]); assert.ok(files(m[1]), m[1]); }
    });
    const again = await B.build("pwa", { out: path.join(tmp, "pwa2"), quiet: true });
    t("cache name is deterministic", () => assert.equal(fs.readFileSync(path.join(pwa, "sw.js"), "utf8").match(/CACHE = "[^"]+"/)[0], fs.readFileSync(path.join(again, "sw.js"), "utf8").match(/CACHE = "[^"]+"/)[0]));
    const desk = await B.build("desktop", { out: path.join(tmp, "desk"), quiet: true });
    t("desktop build", () => {
      assert.ok(fs.existsSync(path.join(desk, "capture.html")));
      assert.ok(!fs.existsSync(path.join(desk, "sw.js")) && !fs.existsSync(path.join(desk, "manifest.webmanifest")));
      assert.ok(fs.readFileSync(path.join(desk, "capture.html"), "utf8").includes('emitTo("main", "trellis://capture"'));
    });
    const web = await B.build("web", { out: path.join(tmp, "web"), quiet: true });
    t("web build", () => assert.ok(!fs.existsSync(path.join(web, "js", "platform", "platform.js"))));
    t("version file matches package.json and ships", () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
      const src = fs.readFileSync(B.VERSION_FILE, "utf8"); assert.equal(src, B.versionSource(pkg)); assert.equal(require(B.VERSION_FILE), pkg);
      assert.ok(fs.existsSync(path.join(web, "js", "core", "version.js")) && /src="js\/core\/version\.js"/.test(fs.readFileSync(path.join(web, "index.html"), "utf8")));
      assert.equal(B.syncVersionFile(), false, "already in sync after a build");
    });
    console.log(`ok ${n} build checks`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
