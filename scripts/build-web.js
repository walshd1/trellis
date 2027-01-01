#!/usr/bin/env node
/* Trellis web build.
 *
 *   node scripts/build-web.js [web|pwa|desktop|mobile|android|ios|artifact|all] [--out DIR] [--no-bundle]
 *   node scripts/build-web.js icons        # regenerate committed icon sets only
 *
 * Copies app/ into dist/web-<target>/ (dist/web for "web"), turns the artifact fragment
 * app/index.html into a full HTML document, vendors CDN libraries into app/vendor/ so the
 * apps work offline, injects window.TRELLIS_PLATFORM + the platform glue (PLATFORM_FILES), and for "pwa" adds a
 * web manifest (installed-app features and generated screenshots), a service worker (precached app shell + versioned cache-on-first-use for everything else, lazily loaded
 * modules warmed in the background) and an offline page. Every target ships its js/ and lib/ scripts without comments
 * (scripts/strip-comments.js: token-safe, no renaming; scripts/build-web.test.js checks every file still parses to the same
 * tokens), then bundles them (scripts/bundle.js; docs/build.md): the ~240 start-up scripts become a few minified,
 * content-hashed b/startup-N.<hash>.js chunks (strictness and global declarations kept per file), each Lazy group's files
 * one b/lz-<group>.<hash>.js, other lazily loaded files a bundle of their own, with b/manifest.json and the
 * window.TRELLIS_BUNDLES map that js/core/ui-base.js lzSrc loads through; the individual stripped files stay as the
 * fallback for anything loaded by path. --no-bundle ships the individual files only (debugging). The service worker lists
 * the bundles, not the files they cover. "artifact" writes dist/artifact: index.html kept as the artifact fragment (CDN
 * tags, no platform glue), the bundles, locales and assets, without the files the bundles cover: a hosted static page.
 * Icons are rendered from the lattice mark with a small pure-Node PNG encoder (zlib only).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const https = require("node:https");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

/* ---------- app version file (the artifact has no build step, so app/js/core/version.js carries package.json's version) ---------- */
const VERSION_FILE = path.join(APP, "js", "core", "version.js");
/* App files this script names (relative to app/). Each must exist: a wrong path throws instead of silently changing the
 * build (a missing sync client would wrap the server's copy and inject a second provider; a missing storage.js would
 * inject a tag; a missing languages file would skip the strip step). scripts/codemap.js --check checks the list too. */
const APP_FILES = { storage: "js/core/storage.js", sync: "js/sync/sync.js", syncHttp: "js/sync/trellis-sync-http.js", platform: "js/platform/platform.js", languages: "js/i18n/languages.js" };
/* Scripts the generated service worker loads with importScripts (relative to the build root). */
/* The platform glue in load order (js/platform/platform.js last); builds without it (web, the artifact) drop all four. */
const PLATFORM_FILES = ["js/platform/platform-pure.js", "js/platform/platform-ics.js", "js/platform/platform-ai.js", APP_FILES.platform];
const SW_IMPORTS = ["lib/inbound.js", "js/platform/web-push.js", "js/platform/pwa-sw.js"]; // lib/inbound.js first: the inbound boundary the other two check pushes and shares with
/** The absolute path of an app file this script names (under app/, or under a build's output folder); throws when missing. */
function appFile(rel, base = APP) {
  const f = path.join(base, ...rel.split("/"));
  if (!fs.existsSync(f)) throw new Error(`${path.relative(ROOT, f).split(path.sep).join("/")} is missing (scripts/build-web.js names it)`);
  return f;
}
function versionSource(v = PKG.version) {
  // The full file header lives here: this template is the file's only source (syncVersionFile rewrites it on every build).
  return `/* App version for the artifact and the browser build. Kept in sync with package.json by scripts/build-web.js.
 * Loaded by a classic script tag in index.html before core.js (global TRELLIS_VERSION, shown in About and used for the
 * update check); Node: module.exports. No ACT, hooks or settings. Tests: test/parity3.smoke.js (About shows the version),
 * scripts/build-web.test.js. */\nvar TRELLIS_VERSION = ${JSON.stringify(v)};\nif (typeof module !== "undefined") module.exports = TRELLIS_VERSION;\n`;
}
/** Rewrite app/js/core/version.js when it no longer matches package.json. Returns true when the file changed. */
function syncVersionFile() {
  if (!fs.existsSync(VERSION_FILE)) throw new Error(`${path.relative(ROOT, VERSION_FILE)} is missing (scripts/build-web.js VERSION_FILE)`);
  const want = versionSource(); const cur = fs.readFileSync(VERSION_FILE, "utf8");
  if (cur === want) return false; fs.writeFileSync(VERSION_FILE, want); return true;
}

/* ---------- colours (from the app's design tokens in app/index.html) ---------- */
const TOKENS = { bg: "#F3F5F1", bgDark: "#111613", accent: "#2C6A55", accentSoft: "#DCEBE3", accentDark: "#72C2A0" };

/* ---------- targets ---------- */
const TARGETS = {
  web: { out: "dist/web", platform: null },
  pwa: { out: "dist/web-pwa", platform: "pwa" },
  desktop: { out: "dist/web-desktop", platform: "desktop" },
  mobile: { out: "dist/web-mobile", platform: "mobile" },
  artifact: { out: "dist/artifact", platform: null, fragment: true }, // the artifact fragment, bundled (no vendor/, no platform glue)
};
const ALIASES = { android: "mobile", ios: "mobile" };

/* ---------- vendored libraries ---------- */
// integrity: SHA-384 (SRI) of the exact pinned file, the same value app/index.html carries on the CDN <script> tag.
// ensureVendor refuses a copy (node_modules or CDN) that doesn't match (red-team SUP-03; test/redteam-client.smoke.js RTC-03).
const VENDOR = [
  { pkg: "sortablejs", version: "1.15.2", file: "Sortable.min.js", from: "Sortable.min.js", integrity: "sha384-BSxuMLxX+FCbTdYec3TbXlnMGEEM2QXTFdtDaveen71o+jswm2J36+xFqp8k4VHM" },
  { pkg: "marked", version: "12.0.2", file: "marked.min.js", from: "marked.min.js", integrity: "sha384-/TQbtLCAerC3jgaim+N78RZSDYV7ryeoBCVqTuzRrFec2akfBkHS7ACQ3PQhvMVi" },
  { pkg: "dompurify", version: "3.5.1", file: "purify.min.js", from: "dist/purify.min.js", integrity: "sha384-0wW2WsM7JTc/TTsxe+kNSzU+dvZH64ADzDeTAofsegjyZ0zHFqR13c2PNlRYidAV" },
  // Mermaid (diagrams in notes, FULL-ZETTELKASTEN 136): loaded on first use from vendor/ (js/notes/editor-core.js renderMermaid),
  // never at start-up, so it is cached on first use, not precached. optional: a build that cannot fetch it still succeeds
  // and the app falls back to the CDN copy (same pin); a copy that doesn't match the pin is still refused (and removed).
  // 10.9.8: the 10.x line with the upstream XSS fixes (the SHA-384 of the npm package's own file, which jsDelivr's /npm/ path serves).
  { pkg: "mermaid", version: "10.9.8", file: "mermaid.min.js", from: "dist/mermaid.min.js", integrity: "sha384-N3QqR/7q+xm3BGX+CBbNI8AUmRRqcsDzToy+0z1NLDI0QmTKW8zvwLvqulJgk3dP", optional: true },
  // Argon2id for sync passphrases (package l-crypto): hash-wasm's argon2 build (MIT, 29 kB, WebAssembly embedded). Never at
  // start-up: lib/kdf.js runs it in js/sync/kdf-worker.js on the first key derivation (main thread / CDN pin as fallback).
  // server/scripts/vendor.js copies the same pinned file for the `trellis` client.
  { pkg: "hash-wasm", version: "4.12.0", file: "argon2.umd.min.js", from: "dist/argon2.umd.min.js", integrity: "sha384-tP0Wy54CKmng7i9EoTlPySD0hBx6Octj0VS6MfwlnUu111MPa+JLm0CCbep6XJ1W" },
  // Offline speech (wave H): whisper.cpp for WebAssembly, the single-thread build of @fugood/node-whisper-wasm (MIT, 4.1 MB +
  // 130 kB). Never loaded at start-up or precached: js/ai/stt-local.js fetches both after the user downloads a speech model
  // (Settings → AI → Voice capture), checks the same SHA-384s (its BUILTIN table) and keeps them in Cache Storage;
  // js/ai/stt-whisper-worker.js runs them. optional: a build without them still succeeds; the built-in engine then says
  // it isn't included (a model manifest may still name its own runtime).
  { pkg: "@fugood/node-whisper-wasm", version: "1.1.3", file: "whisper-node.js", from: "wasm/whisper-node.js", integrity: "sha384-4Iz0U8DEMBL6VLa7e5ERJmTb6irmAiVTJ0prl9S6jV5Y/kFzNDxFMWuzVEZe8js0", optional: true },
  { pkg: "@fugood/node-whisper-wasm", version: "1.1.3", file: "whisper-node.wasm", from: "wasm/whisper-node.wasm", integrity: "sha384-AmuUOHn1trScWnNak7XEPkGFocH5NYJoH/C4Uwumcvc280fhuq4I+hAOaXW6UQTb", optional: true },
];
/** SRI string ("sha384-…") of a buffer. */
const sri = buf => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");

/* ======================================================================
   PNG encoder + lattice icon rasteriser
   ====================================================================== */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** Encode an RGBA buffer (width*height*4) as PNG. */
function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
// The in-app brand mark (ui-base.js): a diamond lattice in a rounded square, 26-unit viewBox.
const LATTICE = [[4, 22, 22, 4], [4, 13, 13, 22], [13, 4, 22, 13], [4, 4, 22, 22], [13, 22, 22, 13], [4, 13, 13, 4]];
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1; const t = clamp01(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy));
  const qx = x1 + t * dx - px, qy = y1 + t * dy - py; return Math.sqrt(qx * qx + qy * qy);
}
function sdRoundRect(px, py, cx, cy, half, r) {
  const qx = Math.abs(px - cx) - half + r, qy = Math.abs(py - cy) - half + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}
/**
 * Render the mark.
 * @param size canvas size (px)
 * @param o.canvas background colour of the canvas or null (transparent)
 * @param o.box fraction of the canvas the rounded tile occupies (1 = full bleed)
 * @param o.radius tile corner radius as a fraction of the tile (0 = square)
 * @param o.tile tile colour or null (lattice only)
 * @param o.lattice fraction of the tile covered by the lattice
 * @param o.line lattice colour
 */
function renderMark(size, o = {}) {
  const opt = Object.assign({ canvas: null, box: 0.875, radius: 0.22, tile: TOKENS.accent, lattice: 0.62, line: "#FFFFFF", stroke: 0.085 }, o);
  const buf = Buffer.alloc(size * size * 4);
  const cv = opt.canvas ? hex(opt.canvas) : null, tc = opt.tile ? hex(opt.tile) : null, lc = hex(opt.line);
  const c = size / 2, tileHalf = size * opt.box / 2, r = tileHalf * 2 * opt.radius;
  const lat = tileHalf * 2 * opt.lattice; const s = lat / 18; const ox = c - lat / 2 - 4 * s;
  const segs = LATTICE.map(([a, b, d, e]) => [ox + a * s, ox + b * s, ox + d * s, ox + e * s]);
  const hw = lat * opt.stroke / 2;
  const lo = c - lat / 2 - hw - 2, hi = c + lat / 2 + hw + 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = x + 0.5, py = y + 0.5; let R = 0, G = 0, B = 0, A = 0;
    if (cv) { R = cv[0]; G = cv[1]; B = cv[2]; A = 1; }
    if (tc) {
      const a = opt.box >= 1 && opt.radius === 0 ? 1 : clamp01(0.5 - sdRoundRect(px, py, c, c, tileHalf, r));
      if (a > 0) { const na = a + A * (1 - a); R = (tc[0] * a + R * A * (1 - a)) / na; G = (tc[1] * a + G * A * (1 - a)) / na; B = (tc[2] * a + B * A * (1 - a)) / na; A = na; }
    }
    if (px > lo && px < hi && py > lo && py < hi) {
      let d = Infinity; for (const g of segs) d = Math.min(d, segDist(px, py, g[0], g[1], g[2], g[3]));
      const a = clamp01(hw + 0.5 - d);
      if (a > 0) { const na = a + A * (1 - a); R = (lc[0] * a + R * A * (1 - a)) / na; G = (lc[1] * a + G * A * (1 - a)) / na; B = (lc[2] * a + B * A * (1 - a)) / na; A = na; }
    }
    const i = (y * size + x) * 4; buf[i] = Math.round(R); buf[i + 1] = Math.round(G); buf[i + 2] = Math.round(B); buf[i + 3] = Math.round(A * 255);
  }
  return encodePNG(size, size, buf);
}
/** Splash: a plain background with the tile in the centre (rendered directly at full size). */
function renderSplash(size, bg) { return renderMark(size, { canvas: bg, box: 0.2, radius: 0.22 }); }
function encodeICO(pngs) { // [{size, png}]
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = 6 + 16 * pngs.length; const entries = [];
  for (const { size, png } of pngs) {
    const e = Buffer.alloc(16); e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size; e[2] = 0; e[3] = 0;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png.length, 8); e.writeUInt32LE(off, 12); off += png.length; entries.push(e);
  }
  return Buffer.concat([head, ...entries, ...pngs.map(p => p.png)]);
}
function encodeICNS(items) { // [{type, png}]
  const parts = items.map(({ type, png }) => { const h = Buffer.alloc(8); h.write(type, 0, "ascii"); h.writeUInt32BE(png.length + 8, 4); return Buffer.concat([h, png]); });
  const body = Buffer.concat(parts); const h = Buffer.alloc(8); h.write("icns", 0, "ascii"); h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect x="32" y="32" width="448" height="448" rx="98" fill="${TOKENS.accent}"/><g transform="translate(117 117) scale(15.44)" fill="none" stroke="#fff" stroke-width="1.53" stroke-linecap="round"><path d="M0 18 18 0M0 9l9 9M9 0l9 9M0 0l18 18M9 18 18 9M0 9 9 0"/></g></svg>\n`;

/** Write every committed icon set. Returns the list of files written. */
function generateIcons() {
  const written = [];
  const put = (rel, data) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); written.push(rel); };
  const cache = {}; const any = n => cache["a" + n] || (cache["a" + n] = renderMark(n));
  // Web / PWA
  put("app/assets/icons/icon.svg", ICON_SVG);
  [16, 32, 192, 512].forEach(n => put(`app/assets/icons/icon-${n}.png`, any(n)));
  put("app/assets/icons/maskable-512.png", renderMark(512, { box: 1, radius: 0, lattice: 0.5 }));
  put("app/assets/icons/maskable-192.png", renderMark(192, { box: 1, radius: 0, lattice: 0.5 }));
  put("app/assets/icons/apple-touch-icon.png", renderMark(180, { canvas: TOKENS.accent, box: 1, radius: 0, lattice: 0.56 }));
  // Tauri (desktop/src-tauri/icons)
  const T = "desktop/src-tauri/icons";
  put(`${T}/32x32.png`, any(32)); put(`${T}/128x128.png`, any(128)); put(`${T}/128x128@2x.png`, any(256)); put(`${T}/icon.png`, any(512));
  put(`${T}/tray.png`, renderMark(64, { box: 1, radius: 0.22, lattice: 0.66, stroke: 0.11 }));
  [30, 44, 71, 89, 107, 142, 150, 284, 310].forEach(n => put(`${T}/Square${n}x${n}Logo.png`, any(n)));
  put(`${T}/StoreLogo.png`, any(50));
  put(`${T}/icon.ico`, encodeICO([16, 24, 32, 48, 64, 256].map(n => ({ size: n, png: any(n) }))));
  put(`${T}/icon.icns`, encodeICNS([["ic11", 32], ["ic12", 64], ["ic07", 128], ["ic13", 256], ["ic08", 256], ["ic14", 512], ["ic09", 512], ["ic10", 1024]].map(([type, n]) => ({ type, png: any(n) }))));
  // Capacitor (mobile/resources) — consumed by mobile/scripts/setup-native.js and @capacitor/assets
  const M = "mobile/resources";
  put(`${M}/icon-only.png`, renderMark(1024, { canvas: TOKENS.accent, box: 1, radius: 0, lattice: 0.56 }));
  put(`${M}/icon-foreground.png`, renderMark(1024, { tile: null, box: 1, lattice: 0.42 }));
  put(`${M}/icon-background.png`, renderMark(1024, { canvas: TOKENS.accent, tile: null, lattice: 0, line: TOKENS.accent }));
  put(`${M}/splash.png`, renderSplash(2732, TOKENS.bg));
  put(`${M}/splash-dark.png`, renderSplash(2732, TOKENS.bgDark));
  return written;
}

/* ======================================================================
   HTML processing
   ====================================================================== */
/** Split the artifact fragment into leading head elements and the body. */
function splitFragment(html) {
  const headRe = /^\s*(<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->)/i;
  let rest = html; const head = [];
  for (let m; (m = rest.match(headRe));) { head.push(m[1]); rest = rest.slice(m[0].length); }
  return { head, body: rest.trim() };
}
function vendorSrcFor(url) {
  const v = VENDOR.find(x => new RegExp(`(^|[/@])${x.pkg}(@|/)`, "i").test(url.replace(/^https?:\/\/[^/]+/, "")));
  return v ? `vendor/${v.file}` : null;
}
function platformScript(target) {
  const e = process.env; const gid = k => e[`TRELLIS_GOOGLE_CLIENT_ID_${k}`] || e.TRELLIS_GOOGLE_CLIENT_ID || "";
  const build = { target, version: PKG.version, googleClientId: e.TRELLIS_GOOGLE_CLIENT_ID || "", googleClientIds: { desktop: gid("DESKTOP"), android: gid("ANDROID"), ios: gid("IOS") } };
  const plat = target === "mobile"
    ? `(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios") ? "ios" : "android"`
    : JSON.stringify(TARGETS[target].platform);
  return `<script>window.TRELLIS_PLATFORM = ${plat};window.TRELLIS_BUILD = ${JSON.stringify(build)};</script>`;
}
/** The page's meta CSP allows inline scripts only by their sha256 (no 'unsafe-inline'; app/test/csp-hashes.test.js): add the
 *  hashes of the inline scripts a build writes (platform settings, service worker registration) to its script-src. */
function cspHashInline(html) {
  const sha = s => `'sha256-${crypto.createHash("sha256").update(s, "utf8").digest("base64")}'`;
  const want = new Set([...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => sha(m[1])));
  return html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src 'self')([^;"]*)/i, (all, a, b) => a + [...want].filter(h => !b.includes(h)).map(h => " " + h).join("") + b);
}
/**
 * Build the full document for a target.
 * @returns {{html: string, scripts: string[]}} scripts = local script paths referenced
 */
function buildHTML(fragment, target, extras = {}) {
  const isDoc = /^\s*<!doctype/i.test(fragment);
  let head, body;
  if (isDoc) { const m = fragment.match(/<head[^>]*>([\s\S]*?)<\/head>[\s\S]*?<body[^>]*>([\s\S]*?)<\/body>/i); head = m ? [m[1].trim()] : []; body = m ? m[2].trim() : fragment; head = head.filter(h => !/<meta charset|name="viewport"/i.test(h)); }
  else ({ head, body } = splitFragment(fragment.replace(/^\s*<meta charset="utf-8">\s*/i, ""))); // the page's own charset line (file:// pages); the build writes its own
  // Rewrite CDN scripts to vendored copies (their SRI attributes go: ensureVendor checked the bytes against the same hash,
  // and a CORS-mode request for a file on the app's own custom scheme can fail in the native shells).
  const noSri = s => s.replace(/\s+integrity="[^"]*"/gi, "").replace(/\s+crossorigin(="[^"]*")?/gi, "");
  const toVendor = (all, a, src, b) => { const v = vendorSrcFor(src); return v ? `<script${noSri(a)}src="${v}"${noSri(b)}></script>` : all; };
  body = body.replace(/<script\b([^>]*?)\bsrc="(https?:\/\/[^"]+)"([^>]*)><\/script>/gi, toVendor);
  head = head.map(h => h.replace(/<script\b([^>]*?)\bsrc="(https?:\/\/[^"]+)"([^>]*)><\/script>/gi, toVendor));
  // CDN preload links (scripts/preload-sync.js): builds load the vendored copies, so the CDN fetch would be wasted
  head = head.filter(h => !(/^<link\b[^>]*\brel="preload"/i.test(h) && vendorSrcFor((h.match(/\bhref="(https?:\/\/[^"]+)"/i) || [])[1] || "")));
  // claude.ai script sources are for the artifact page only (the source page and the artifact target): no other build runs there.
  head = head.map(h => /http-equiv="Content-Security-Policy"/i.test(h) ? h.replace(/(script-src[^;"]*?) https:\/\/claude\.ai https:\/\/\*\.claude\.ai(?=[;"])/i, "$1") : h);
  // The desktop shell has its own, stricter CSP (desktop/src-tauri/tauri.conf.json); the page's meta CSP is for browsers.
  if (target === "desktop") head = head.filter(h => !/http-equiv="Content-Security-Policy"/i.test(h));
  const has = f => new RegExp(`src="${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(body);
  // Optional modules from parallel work: make sure builds load them even if index.html doesn't yet.
  if (extras.storage && !has("js/core/storage.js")) body = body.replace(/(<script\b[^>]*src="js\/core\/core\.js"[^>]*><\/script>)/, `<script src="js/core/storage.js"></script>\n$1`);
  const after = [];
  if (extras.sync && !has("js/sync/sync.js")) after.push(...(has("lib/sync-merge.js") ? [] : [`<script src="lib/crdt-fields.js"></script>`, `<script src="lib/sync-merge.js"></script>`]), `<script src="js/sync/sync.js"></script>`); // js/sync/sync.js needs the pure merge first
  if (extras.syncHttp && !has("js/sync/trellis-sync-http.js")) after.push(`<script src="js/sync/trellis-sync-http.js"></script>`);
  // The platform glue (not in the plain web build): the pure helpers, the calendar-feed and AI-key parts, then platform.js, which calls them.
  if (target !== "web") after.push(`<script src="js/platform/platform-pure.js"></script>`, `<script src="js/platform/platform-ics.js"></script>`, `<script src="js/platform/platform-ai.js"></script>`, `<script src="js/platform/platform.js"></script>`);
  if (after.length) {
    if (!/src="js\/core\/core\.js"/.test(body)) throw new Error("app/index.html has no js/core/core.js script tag");
    // Right after core.js, or after the sync modules that follow it, so their registries exist.
    const anchors = ["js/sync/sync-selfhosted.js", "js/sync/trellis-sync-http.js", "js/sync/sync.js", "js/core/core.js"];
    const coreAt = body.search(/src="js\/core\/core\.js"/);
    const anchor = anchors.find(a => has(a) && body.indexOf(`src="${a}"`) >= coreAt);
    const re = new RegExp(`(<script\\b[^>]*src="${anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*><\\/script>)`);
    body = body.replace(re, `$1\n${after.join("\n")}`);
  }
  if (target !== "web") body = body.replace(/<script\b/, `${platformScript(target)}\n<script`);
  // the page asks the worker to warm the lazily loaded modules once it is idle (the worker also starts on activate)
  if (target === "pwa") body += `\n<script>if ("serviceWorker" in navigator && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(r => (window.requestIdleCallback || (f => setTimeout(f, 5000)))(() => r.active && r.active.postMessage("warm-lazy"))).catch(() => {}));</script>`;
  const title = head.find(h => /^<title>/i.test(h)) || "<title>Trellis Tasks</title>";
  const rest = head.filter(h => h !== title);
  const meta = [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">`,
    title,
    `<meta name="description" content="Trellis Tasks: a GTD task manager that works offline.">`,
    `<meta name="theme-color" content="${TOKENS.bg}" media="(prefers-color-scheme: light)">`,
    `<meta name="theme-color" content="${TOKENS.bgDark}" media="(prefers-color-scheme: dark)">`,
    `<link rel="icon" href="assets/icons/icon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="assets/icons/icon-32.png" sizes="32x32" type="image/png">`,
    `<link rel="apple-touch-icon" href="assets/icons/apple-touch-icon.png">`,
  ];
  if (target === "pwa") meta.push(`<link rel="manifest" href="manifest.webmanifest">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-title" content="Trellis">`);
  const html = cspHashInline(`<!doctype html>\n<html lang="en">\n<head>\n${meta.join("\n")}\n${rest.join("\n")}\n</head>\n<body>\n${body}\n</body>\n</html>\n`);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(m => m[1]).filter(s => !/^https?:/i.test(s));
  return { html, scripts };
}

/* Files the installed app opens (manifest file_handlers; js/platform/pwa-plus.js shows the matching importer's preview). */
const FILE_TYPES = { "text/markdown": [".md", ".markdown"], "text/plain": [".txt", ".taskpaper"], "text/calendar": [".ics"], "text/csv": [".csv"], "application/json": [".json"] };
/* What the share target accepts besides text and links (js/platform/pwa-sw.js parseShare applies the same rule and its limits). */
const SHARE_ACCEPT = ["image/*", "application/pdf", "text/*", ".md", ".markdown", ".txt", ".csv", ".ics", ".json", ".taskpaper", ".pdf"];
/* Screenshots generated into the PWA build (renderScreenshot): the richer install dialog of Chrome and Edge. */
const SCREENSHOTS = [{ file: "assets/screenshots/wide.png", w: 1280, h: 800, form_factor: "wide", label: "Trellis on a desktop: lists, a task list and quick add" },
  { file: "assets/screenshots/narrow.png", w: 540, h: 1080, form_factor: "narrow", label: "Trellis on a phone: today's tasks" }];
/** The installed app's shortcut (manifest shortcuts): a name, a short name and where it opens. */
const shortcut = (name, short_name, url, description) => ({ name, short_name, url, description, icons: [{ src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png" }] });
/** The web app manifest of the PWA build (install, share target, file and link handling, shortcuts, screenshots). */
function manifest() {
  return {
    id: "./", name: "Trellis Tasks", short_name: "Trellis", description: "A GTD task manager that works offline.",
    start_url: "./", scope: "./", display: "standalone", display_override: ["window-controls-overlay", "standalone"], orientation: "any",
    theme_color: TOKENS.bg, background_color: TOKENS.bg, categories: ["productivity", "utilities", "business"],
    icons: [
      { src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "assets/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "assets/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "assets/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    // POST multipart, handled in the service worker (js/platform/pwa-sw.js): text, links and files become one Inbox task
    share_target: { action: "./?share-target=1", method: "POST", enctype: "multipart/form-data", params: { title: "title", text: "text", url: "url", files: [{ name: "files", accept: SHARE_ACCEPT }] } },
    file_handlers: [{ action: "./?file-handler=1", accept: FILE_TYPES, launch_type: "single-client" }],
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    handle_links: "preferred",
    protocol_handlers: [{ protocol: "web+trellis", url: "./?link=%s" }],
    shortcuts: [shortcut("Inbox", "Inbox", "./#inbox", "Open the Inbox"), shortcut("Today's Focus", "Focus", "./#focus", "Open Today's Focus"),
      shortcut("Quick add", "Add", "./?pwa=quick-add", "Add a task to the Inbox"), shortcut("Mind sweep", "Sweep", "./?pwa=mind-sweep", "Empty your head into the Inbox"),
      shortcut("Weekly review", "Review", "./#review", "Start the weekly review"), shortcut("Calendar", "Calendar", "./#calendar", "Open the calendar"),
      shortcut("Search", "Search", "./?pwa=search", "Search tasks and pages"), shortcut("Quick entry", "Entry", "./?pwa=quick-entry", "Add a task filled in from the link you copied")],
    note_taking: { new_note_url: "./?pwa=new-page" },
    edge_side_panel: { preferred_width: 420 },
    screenshots: SCREENSHOTS.map(x => ({ src: x.file, sizes: `${x.w}x${x.h}`, type: "image/png", form_factor: x.form_factor, label: x.label })),
    // Windows widgets (Edge on Windows 11, experimental): Adaptive Card templates written by the build (WIDGET_TEMPLATES), data
    // answered by the service worker from what the page keeps (js/platform/pwa-sw.js)
    widgets: [widget("Today", "today", "assets/widgets/today.json", "widgets/today-data.json", "Tasks due today in Trellis"),
      widget("Quick add", "quickadd", "assets/widgets/quick-add.json", "widgets/quick-add-data.json", "Add a task to the Trellis Inbox")],
  };
}
/** A manifest widget entry (Windows widgets board): its Adaptive Card template, its data and a picture for the picker. */
const widget = (name, tag, tpl, data, description) => ({ name, short_name: name, description, tag, template: tag, ms_ac_template: tpl, data, type: "application/json", auth: false, update: 900,
  icons: [{ src: "assets/icons/icon-192.png", sizes: "192x192" }], screenshots: [{ src: SCREENSHOTS[1].file, sizes: `${SCREENSHOTS[1].w}x${SCREENSHOTS[1].h}`, label: name }] });
/* The widgets' Adaptive Card templates (${...} filled from the data the service worker answers). */
const WIDGET_TEMPLATES = {
  "assets/widgets/today.json": { type: "AdaptiveCard", $schema: "http://adaptivecards.io/schemas/adaptive-card.json", version: "1.5", body: [
    { type: "TextBlock", text: "${title}", weight: "Bolder", size: "Medium" },
    { type: "TextBlock", text: "${empty}", isSubtle: true, wrap: true, $when: "${count == 0}" },
    { type: "Container", $data: "${items}", items: [{ type: "ColumnSet", columns: [{ type: "Column", width: "stretch", items: [{ type: "TextBlock", text: "${title}", wrap: true, maxLines: 2 }] }, { type: "Column", width: "auto", items: [{ type: "TextBlock", text: "${when}", isSubtle: true, size: "Small" }] }] }] }],
    actions: [{ type: "Action.Execute", title: "Trellis", verb: "open" }] },
  "assets/widgets/quick-add.json": { type: "AdaptiveCard", $schema: "http://adaptivecards.io/schemas/adaptive-card.json", version: "1.5", body: [
    { type: "Input.Text", id: "text", placeholder: "${placeholder}", maxLength: 500 }],
    actions: [{ type: "Action.Execute", title: "${add}", verb: "add" }] },
};
/**
 * A plain screenshot-style picture of the app for the install dialog (no text): sidebar, header, quick-add bar and task rows
 * in the design tokens' colours, drawn as rectangles and rings with no anti-aliasing.
 * @param w width (px) @param h height (px) @param narrow phone layout (no sidebar)
 */
function renderScreenshot(w, h, narrow) {
  const buf = Buffer.alloc(w * h * 4); const C = { bg: hex(TOKENS.bg), side: hex("#E8ECE5"), card: hex("#FFFFFF"), line: hex("#D7DDD3"), ink: hex("#17201B"), muted: hex("#9AA59E"), accent: hex(TOKENS.accent), soft: hex(TOKENS.accentSoft) };
  const rect = (x, y, rw, rh, c) => { for (let j = Math.max(0, y | 0); j < Math.min(h, (y + rh) | 0); j++) for (let i = Math.max(0, x | 0); i < Math.min(w, (x + rw) | 0); i++) { const k = (j * w + i) * 4; buf[k] = c[0]; buf[k + 1] = c[1]; buf[k + 2] = c[2]; buf[k + 3] = 255; } };
  const ring = (cx, cy, r, c) => { for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) { const d = Math.hypot(i - cx, j - cy); if (d <= r && d >= r - 2.2) rect(i, j, 1, 1, c); } };
  rect(0, 0, w, h, C.bg);
  const sw = narrow ? 0 : Math.round(w * 0.2);
  if (sw) { rect(0, 0, sw, h, C.side); rect(24, 28, 30, 30, C.accent); for (let i = 0; i < 9; i++) rect(24, 96 + i * 40, sw * (i % 3 === 0 ? 0.55 : 0.45), 12, i === 1 ? C.accent : C.muted); }
  const x0 = sw + (narrow ? 20 : 48), cw = w - x0 - (narrow ? 20 : 48);
  rect(x0, 36, cw * 0.32, 22, C.ink); rect(x0, 70, cw * 0.5, 10, C.muted);
  rect(x0, 104, cw, 46, C.card); rect(x0, 104, cw, 1, C.line); rect(x0 + 18, 122, cw * 0.4, 10, C.muted);
  const rowH = narrow ? 64 : 52;
  for (let i = 0, y = 176; y + rowH < h - 20; i++, y += rowH) {
    const mid = y + ((rowH - 6) / 2 | 0);
    rect(x0, y, cw, rowH - 6, C.card); ring(x0 + 26, mid, 9, i % 4 === 2 ? C.accent : C.muted);
    rect(x0 + 50, mid - 6, cw * (0.3 + ((i * 37) % 40) / 100), 11, C.ink);
    if (i % 3 !== 1) rect(x0 + cw - 120, mid - 8, 90, 16, C.soft);
  }
  return encodePNG(w, h, buf);
}
function offlineHTML() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trellis is offline</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif;background:${TOKENS.bg};color:#17201B}
@media (prefers-color-scheme:dark){body{background:${TOKENS.bgDark};color:#E4E9E5}}main{max-width:360px;padding:24px;text-align:center}img{width:72px;height:72px}button{font:inherit;padding:8px 14px;border-radius:9px;border:0;background:${TOKENS.accent};color:#fff;cursor:pointer}</style></head>
<body><main><img src="assets/icons/icon.svg" alt=""><h1>You're offline</h1><p>Trellis hasn't finished saving itself on this device yet. Connect once and reload; after that it opens without a connection.</p><button onclick="location.reload()">Try again</button></main></body></html>\n`;
}
/** Bump when the service worker logic changes: a new cache name makes existing installs drop their old caches. */
const SW_REV = 6; // 6: bundles (b/*.js) are static files and warmed like js/ and lib/
/** Most bytes the PWA may precache at install (the app shell: index.html, the preload block's scripts, CSS, icons, the
    manifest and the offline page). Everything else is cached on first use. scripts/build-web.test.js enforces it. */
const PRECACHE_BUDGET = 7 * 1024 * 1024;
/** Files the PWA precaches: the start-up path and offline core. */
function isShell(f, scripts) {
  if (/\.(test|smoke)\.js$|\.md$|(^|\/)(tests?|docs?|samples?)\//i.test(f)) return false;
  return f === "index.html" || f === "offline.html" || f === "manifest.webmanifest" || scripts.has(f) || /^assets\/icons\//.test(f) || /^css\/[^/]+\.css$/.test(f);
}
/** Split a PWA build's files into the precached shell and the files cached on first use (each with its content hash).
 *  skip: files neither list names (the files a bundle covers, scripts/bundle.js manifest.covered: the page loads the bundle). */
function precachePlan(out, html, skip = new Set()) {
  const refs = new Set([...html.matchAll(/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)="([^"#?]+)"/gi)].map(m => m[1]).filter(s => !/^(https?:|data:|\/\/)/i.test(s)));
  const files = listFiles(out).filter(f => f !== "sw.js" && f !== ".nojekyll" && !skip.has(f));
  const shell = files.filter(f => isShell(f, refs));
  const lazy = {}; for (const f of files) if (!shell.includes(f)) lazy[f] = crypto.createHash("sha256").update(fs.readFileSync(path.join(out, f))).digest("hex").slice(0, 16);
  const bytes = shell.reduce((s, f) => s + fs.statSync(path.join(out, f)).size, 0);
  const locales = Object.keys(lazy).map(f => (f.match(/^locales\/([A-Za-z-]+)\.json$/) || [])[1]).filter(c => c && c !== "en" && c !== "pending");
  return { shell, lazy, locales, bytes };
}
function serviceWorker(cacheName, files, lazy = {}, locales = []) {
  return `/* Trellis service worker. Generated by scripts/build-web.js.
   Caches only the app's own static files, chosen by an allow-list. Everything else goes to the network untouched: above
   all the Trellis Sync server's API when that server also serves this app at "/" (/v1/*, /push/*, /hooks/*, /caldav,
   /.well-known/*, /mcp, /healthz), any request with an Authorization header, any non-GET and any request made with
   cache: "no-store". (Before rev 2 every same-origin GET was cached, so GET /v1/data kept answering with the first
   snapshot; activate() below drops such caches.)
   Two caches (rev 3):
   - CACHE, the precache: the app shell (SHELL: index.html, the preload block's scripts, icons, manifest, offline page),
     named by its content and fetched at install, so the task app works offline from the first visit. Cache first.
   - RUNTIME: every other static file of the build (LAZY: lazily loaded modules, interface languages, ...) on first use;
     the lazily loaded modules (js/, lib/) are also warmed into it in the background once the worker is active (rev 4), so
     features that load on demand work offline after the first online visit without counting toward the precache.
     Each copy carries the content hash of the build it was fetched for (header x-trellis-hash): a copy whose hash is
     the running build's is served as it is (stale-while-revalidate with nothing to revalidate); a copy from another
     build is replaced from the network first and served only offline; static files outside the build manifest are
     stale-while-revalidate. Install also warms the interface language the browser asks for. On activate, older
     caches go, after handing over the files this build would load on first use that are still byte-identical.
   Rev 5: js/platform/pwa-sw.js (PWASW, loaded with importScripts) adds the installed app's handlers: the share target (a
   POST with files, the only non-GET request this worker answers), Done / Snooze on the page's reminder notifications, and
   Periodic Background Sync / Background Sync. */
"use strict";
const CACHE = ${JSON.stringify(cacheName)};
const RUNTIME = "trellis-rt-r${SW_REV}";
const SHELL = ${JSON.stringify(files, null, 0)};
const LAZY = ${JSON.stringify(lazy, null, 0)};
const LOCALES = ${JSON.stringify(locales, null, 0)};
const FONT_CACHE = "trellis-fonts-v1";
const HASH = "x-trellis-hash";
const BASE = new URL("./", self.location.href).pathname; // the folder the app is served from
const SHELL_PATHS = new Set(SHELL.map(f => new URL(f, self.location.href).pathname));
const NEVER = /^(v1|push|hooks|caldav|\\.well-known|mcp|healthz|api)(\\/|$)/i;
const STATIC = /^(js|lib|b|css|vendor|assets|locales|fonts|icons|img|images|sounds)\\/[^?#]*\\.(m?js|css|json|png|svg|ico|jpe?g|webp|gif|woff2?|ttf|txt|mp3|wav|ogg|wasm)$/i;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const relPath = url => (url.origin === self.location.origin && url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) : null);
const abs = rel => new URL(rel, self.location.href).href;
/** True only for the app's own static files. */
function allowed(url) {
  const rel = relPath(url);
  if (rel == null || NEVER.test(rel)) return false;
  return SHELL_PATHS.has(url.pathname) || own(LAZY, rel) || STATIC.test(rel);
}
const plainGet = req => req.method === "GET" && req.cache !== "no-store" && !req.headers.has("authorization") && !req.headers.has("range");
const storable = res => res && res.ok && res.type === "basic" && !/no-store/i.test(res.headers.get("Cache-Control") || "");
/** The interface language the browser asks for, as js/i18n/languages.js resolve() picks it (Automatic). */
function pickLocale() {
  const nav = (self.navigator && (self.navigator.languages && self.navigator.languages.length ? self.navigator.languages : [self.navigator.language])) || [];
  const has = c => (LOCALES.includes(c) ? c : null);
  for (let v of nav) {
    if (!v) continue; const lo = String(v).toLowerCase().replace(/_/g, "-"); const prim = lo.split("-")[0].replace(/^iw$/, "he").replace(/^in$/, "id");
    if (prim === "en") return null; // English is built in (js/i18n/i18n.js)
    const c = LOCALES.find(x => x.toLowerCase() === lo) || (/^zh-(?:hant|tw|hk|mo)\\b/.test(lo) && has("zh-Hant")) || (/^zh\\b/.test(lo) && has("zh-CN")) || LOCALES.find(x => x.toLowerCase().split("-")[0] === prim);
    if (c) return c;
  }
  return null;
}
/** A copy of res that names the build hash it was fetched for. */
async function tagged(res, hash) {
  if (!hash) return res;
  const h = new Headers(res.headers); h.set(HASH, hash);
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h });
}
async function sha16(res) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", await res.arrayBuffer()));
  return Array.from(d.slice(0, 8), b => b.toString(16).padStart(2, "0")).join("");
}
const fetchFresh = async url => { for (let i = 0; ; i++) { try { const r = await fetch(new Request(url, { cache: "reload" })); if (r.ok) return r; throw new Error(url + ": HTTP " + r.status); } catch (err) { if (i >= 2) throw err; } } };
/** Put a build file into the runtime cache now (install: the browser's interface language). */
async function warm(rel) {
  if (!own(LAZY, rel)) return;
  const rt = await caches.open(RUNTIME); const hit = await rt.match(abs(rel));
  if (hit && hit.headers.get(HASH) === LAZY[rel]) return;
  const res = await fetchFresh(abs(rel)); if (storable(res)) await rt.put(abs(rel), await tagged(res, LAZY[rel]));
}
/** Every lazily loaded module (LAZY under js/ and lib/) into the runtime cache, a few at a time; files already there with
    this build's hash are skipped, so the page can ask again (message "warm-lazy") at no cost. */
async function warmLazy() {
  const l = Object.keys(LAZY).filter(f => /^(js|lib|b)\\//.test(f));
  for (let i = 0; i < l.length; i += 4) await Promise.all(l.slice(i, i + 4).map(f => warm(f).catch(() => { /* fetched on first use instead */ })));
}
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    // Every shell file or no install (each gets three tries). Each answer goes into the cache as it arrives: holding
    // ~150 unread bodies until all have arrived stalls the browser's few connections per host (cache.addAll does the
    // same internally). A failed install leaves correct entries behind (the name is the content's hash), and files
    // already in this precache (e.g. after a build that changed only lazily loaded files) are not fetched again.
    const c = await caches.open(CACHE);
    const have = new Set((await c.keys()).map(r => r.url));
    await Promise.all(SHELL.filter(u => !have.has(abs(u))).map(async u => c.put(abs(u), await fetchFresh(abs(u)))));
    const lang = pickLocale(); if (lang) await warm("locales/" + lang + ".json").catch(() => { /* fetched on first use instead */ });
    await self.skipWaiting();
  })());
});
/** From an older build's cache: the files this build loads on first use whose bytes have not changed (and of the
    interface languages only the browser's), so they stay available offline after the update. */
async function adopt(old, rt) {
  const lang = pickLocale();
  for (const r of await old.keys()) {
    const rel = relPath(new URL(r.url));
    if (rel == null || !own(LAZY, rel) || (/^locales\\//.test(rel) && rel !== "locales/" + lang + ".json")) continue;
    const key = abs(rel); const cur = await rt.match(key);
    if (cur && cur.headers.get(HASH) === LAZY[rel]) continue;
    const res = await old.match(r); if (!res || !res.ok) continue;
    if ((await sha16(res.clone())) === LAZY[rel]) await rt.put(key, await tagged(res, LAZY[rel]));
  }
}
const KEEP = [CACHE, RUNTIME, FONT_CACHE];
/** Delete this app's caches of other builds again (activate deleted them once): the worker being replaced can still finish a
    cache write it started before it was replaced (the pre-fix worker cached every GET, the snapshot /v1/data too), and that
    write creates its old cache anew after the cleanup. Nothing reads those caches; this keeps a poisoned answer from staying
    on the device. Run 2 s after activate and on every page load. */
async function sweepStale() { for (const k of await caches.keys()) if (!KEEP.includes(k) && k.startsWith("trellis-")) await caches.delete(k); }
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keep = new Set(KEEP);
    const rt = await caches.open(RUNTIME);
    for (const k of await caches.keys()) {
      if (keep.has(k) || !k.startsWith("trellis-")) continue;
      try { await adopt(await caches.open(k), rt); } catch (err) { /* best effort: fetched on first use instead */ }
      await caches.delete(k);
    }
    // runtime copies of files this build no longer ships (or anything that is not a static file) go
    for (const r of await rt.keys()) { const u = new URL(r.url); const rel = relPath(u); if (rel == null || !own(LAZY, rel)) await rt.delete(r); }
    await self.clients.claim();
    warmLazy(); // in the background: activation does not wait for it
    setTimeout(() => sweepStale().catch(() => null), 2000); // and again once the replaced worker's last writes have landed
  })());
});
// Web Push reminders with Trellis closed (js/platform/web-push.js: Complete / Snooze actions call back to the sync server).
// The installed app (rev 5, js/platform/pwa-sw.js): the share target (POST with files), Done / Snooze on the page's reminder
// notifications, Periodic Background Sync and Background Sync.
try { importScripts(${SW_IMPORTS.map(f => JSON.stringify("./" + f)).join(", ")}); if (typeof W10I !== "undefined") W10I.swInstall(self); if (typeof PWASW !== "undefined") PWASW.install(self); } catch (e) { /* push reminders and the installed app's extras unavailable */ }
if (typeof TrellisInbound === "object") self.addEventListener("message", TrellisInbound.guard("sw.control", { type: "enum", values: ["skip-waiting", "warm-lazy"] }, (what, e) => { if (what === "skip-waiting") self.skipWaiting(); else if (e.waitUntil) e.waitUntil(warmLazy()); })); // from this app's pages only; after importScripts, which loads the checker
async function fromCache(key) {
  return (await (await caches.open(CACHE)).match(key)) || (await (await caches.open(RUNTIME)).match(key)) || null;
}
/** A file loaded on first use (see the header comment). */
async function runtime(e, req, key, rel) {
  const rt = await caches.open(RUNTIME);
  const hit = await rt.match(key);
  const want = own(LAZY, rel) ? LAZY[rel] : null;
  if (hit && want && hit.headers.get(HASH) === want) return hit;
  const net = fetch(req).then(async res => { if (storable(res)) await rt.put(key, await tagged(res.clone(), want)); return res; });
  if (hit && !want) { e.waitUntil(net.catch(() => null)); return hit; }
  return net.catch(() => hit || Response.error());
}
self.addEventListener("fetch", e => {
  const req = e.request;
  if (!plainGet(req)) return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!allowed(url)) return; // the sync server's API and anything else dynamic: straight to the network, never cached
    const rel = relPath(url);
    if (req.mode === "navigate" && (rel === "" || rel === "index.html")) {
      e.waitUntil(sweepStale().catch(() => null)); // a cache of another build that came back after activate (see sweepStale)
      e.respondWith(fromCache(BASE + "index.html").then(hit => hit || fetch(req).catch(() => fromCache(BASE + "offline.html").then(o => o || Response.error()))));
      return;
    }
    const key = url.origin + url.pathname;
    if (!SHELL_PATHS.has(url.pathname)) { e.respondWith(runtime(e, req, key, rel)); return; }
    e.respondWith(fromCache(key).then(hit => hit || fetch(req).then(res => {
      if (storable(res)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    })));
    return;
  }
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONT_CACHE).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
  }
  // Anything else (sync servers on other addresses, calendars, AI providers) goes straight to the network.
});
`;
}
/** The desktop app's quick capture window (capture.html, opened by the global shortcut): one field that sends its text to the
 *  main window, filled with a link copied to the clipboard (Quick Entry with Autofill). */
function captureHTML() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quick capture</title>
<style>:root{--bg:${TOKENS.bg};--fg:#17201B;--line:#D7DDD3;--accent:${TOKENS.accent};color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:${TOKENS.bgDark};--fg:#E4E9E5;--line:#2D3530;--accent:${TOKENS.accentDark}}}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
form{display:flex;flex-direction:column;gap:8px;padding:14px}label{font-size:12px;opacity:.75}
input{font:inherit;color:inherit;background:transparent;border:1px solid var(--line);border-radius:10px;padding:10px 12px;outline:none}input:focus{border-color:var(--accent)}
.hint{font-size:12px;opacity:.7;display:flex;justify-content:space-between}</style></head>
<body><form id="f" autocomplete="off"><label for="t">Add to Trellis inbox</label><input id="t" autofocus placeholder="Call Ana fri 3pm @phone #work"><div class="hint"><span id="h">Enter to add</span><span>Esc to close</span></div></form>
<script>
"use strict";
const T = window.__TAURI__;
const hide = () => { try { T.window.getCurrentWindow().hide(); } catch (e) { window.close(); } };
document.getElementById("f").addEventListener("submit", async ev => {
  ev.preventDefault(); const i = document.getElementById("t"); const text = i.value.trim(); if (!text) return;
  try { await T.core.invoke("capture_forward", { text }); } catch (e) { return; } // the one thing this window may send
  i.value = ""; hide();
});
addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
// Quick Entry with Autofill (Things): a link on the clipboard fills the field when the window opens, once per link; a
// webview that won't let the page read the clipboard leaves the field empty. Native autofill from the frontmost app: deferred.
let lastClip = "";
async function autofill() {
  const i = document.getElementById("t"); if (i.value) return;
  let c = ""; try { c = String(await navigator.clipboard.readText() || "").trim(); } catch (e) { return; }
  if (!/^https?:\\/\\/\\S+$/i.test(c) || c.length > 2000 || c === lastClip) return;
  lastClip = c; i.value = " " + c; i.setSelectionRange(0, 0); document.getElementById("h").textContent = "Link from the clipboard: type a title before it";
}
addEventListener("focus", () => { document.getElementById("t").focus(); autofill(); });
autofill();
</script></body></html>\n`;
}

/* ======================================================================
   File helpers
   ====================================================================== */
function copyDir(src, dst, filter = () => true) {
  if (!fs.existsSync(src)) return [];
  const out = [];
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (!filter(s, e)) continue;
    if (e.isDirectory()) out.push(...copyDir(s, d, filter).map(f => path.join(e.name, f)));
    else { fs.mkdirSync(dst, { recursive: true }); fs.copyFileSync(s, d); out.push(e.name); }
  }
  return out;
}
function download(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "user-agent": "trellis-build" } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return resolve(download(new URL(res.headers.location, url).href));
      if (res.statusCode !== 200) return reject(new Error(`GET ${url} → ${res.statusCode}`));
      const parts = []; res.on("data", d => parts.push(d)); res.on("end", () => resolve(Buffer.concat(parts)));
    }).on("error", reject);
  });
}
/** Make sure app/vendor/ holds every library (from node_modules, else the CDN once), each matching its pinned SHA-384. */
async function ensureVendor(log, opts = {}) {
  const dir = opts.dir || path.join(APP, "vendor"); fs.mkdirSync(dir, { recursive: true });
  const get = opts.download || download; const list = opts.vendor || VENDOR; const root = opts.root || ROOT;
  const ok = (buf, v) => !v.integrity || sri(buf) === v.integrity;
  for (const v of list) {
    const dst = path.join(dir, v.file);
    const nm = path.join(root, "node_modules", v.pkg, v.from);
    let ver = null; try { ver = JSON.parse(fs.readFileSync(path.join(root, "node_modules", v.pkg, "package.json"), "utf8")).version; } catch (e) {}
    const have = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    if (have && ok(have, v) && !(fs.existsSync(nm) && ver === v.version && !have.equals(fs.readFileSync(nm)) && ok(fs.readFileSync(nm), v))) continue;
    if (have && !ok(have, v)) { log(`app/vendor/${v.file} doesn't match its pinned SHA-384; replacing it`); fs.rmSync(dst); } // never left behind if the new copy can't be had
    let buf = null, from = "";
    if (fs.existsSync(nm) && ver === v.version) { const b = fs.readFileSync(nm); if (ok(b, v)) { buf = b; from = "node_modules"; } else log(`node_modules/${v.pkg}/${v.from} doesn't match its pinned SHA-384; not used`); }
    if (!buf) {
      const url = `https://cdn.jsdelivr.net/npm/${v.pkg}@${v.version}/${v.from}`;
      let b; try { b = await get(url); } catch (e) { if (!v.optional) throw e; log(`not vendoring ${v.pkg}@${v.version} (${(e && e.message) || e}); the app loads it from its CDN`); continue; }
      if (!ok(b, v)) throw new Error(`${url} doesn't match the pinned SHA-384 (${v.integrity}); refusing to vendor it`);
      buf = b; from = url;
    }
    fs.writeFileSync(dst, buf); log(`vendored ${v.pkg}@${v.version} from ${from}`);
  }
}
/** Wrap the self-hosted sync client (CommonJS or ESM) so it defines window.createSelfHostedProvider. */
function wrapSyncClient(src) {
  if (!/^\s*export\s/m.test(src)) {
    // Already a classic script (defines a global such as TrellisSyncHttp): keep it as is.
    return `/* Copied from server/client/trellis-sync-http.js by scripts/build-web.js */\n${src}\n;(function () { if (typeof window === "undefined") return; var ns = typeof TrellisSyncHttp !== "undefined" ? TrellisSyncHttp : null; if (ns) { window.TrellisSyncHttp = window.TrellisSyncHttp || ns; if (!window.createSelfHostedProvider && ns.createSelfHostedProvider) window.createSelfHostedProvider = ns.createSelfHostedProvider; } })();\n`;
  }
  const names = [];
  let code = src.replace(/^(\s*)export\s+((?:async\s+)?function\s*\*?\s*(\w+)|(?:const|let|var|class)\s+(\w+))/gm, (m, ws, decl, f, v) => { names.push([f || v, f || v]); return ws + decl; });
  code = code.replace(/^\s*export\s+default\s+/m, "module.exports.default = ");
  code = code.replace(/^\s*export\s*\{([^}]*)\}\s*;?/gm, (m, list) => { list.split(",").map(s => s.trim()).filter(Boolean).forEach(s => { const [a, b] = s.split(/\s+as\s+/); names.push([b || a, a]); }); return ""; });
  const tail = names.map(([k, v]) => `module.exports.${k} = ${v};`).join("\n");
  return `/* Wrapped from server/client/trellis-sync-http.js by scripts/build-web.js */\n(function () {\nvar module = { exports: {} }; var exports = module.exports;\n${code}\n${tail}\nvar m = module.exports; var f = m.createSelfHostedProvider || (m.default && m.default.createSelfHostedProvider) || (typeof m === "function" ? m : null);\nif (f && typeof window !== "undefined" && !window.createSelfHostedProvider) window.createSelfHostedProvider = f;\n})();\n`;
}
function sha(files, base) { const h = crypto.createHash("sha256"); files.sort().forEach(f => { h.update(f); h.update(fs.readFileSync(path.join(base, f))); }); return h.digest("hex").slice(0, 10); }

/* ======================================================================
   Build
   ====================================================================== */
async function build(targetArg = "web", opts = {}) {
  const target = ALIASES[targetArg] || targetArg;
  if (!TARGETS[target]) throw new Error(`Unknown target "${targetArg}". Use web, pwa, desktop, mobile (android/ios), artifact or all.`);
  const fragment = !!TARGETS[target].fragment;
  const log = opts.quiet ? () => {} : m => console.log(`[build-web:${target}] ${m}`);
  const out = path.resolve(ROOT, opts.out || TARGETS[target].out);
  if (!fs.existsSync(path.join(APP, "assets", "icons", "icon-512.png"))) { log("generating icons"); generateIcons(); }
  await ensureVendor(log);
  if (syncVersionFile()) log(`app/js/core/version.js set to ${PKG.version}`);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  // Copy app files (not tests or docs).
  copyDir(path.join(APP, "js"), path.join(out, "js"), s => !/\.test\.js$|\.smoke\.js$/.test(s));
  copyDir(path.join(APP, "lib"), path.join(out, "lib"), s => !/\.test\.js$|\.smoke\.js$/.test(s)); // pure modules shared with the server (lib/sync-merge.js)
  if (!fragment) copyDir(path.join(APP, "vendor"), path.join(out, "vendor")); // the artifact keeps its CDN tags (and lazy CDN fallbacks)
  copyDir(path.join(APP, "assets"), path.join(out, "assets"));
  copyDir(path.join(APP, "locales"), path.join(out, "locales"), s => !/\.js$/.test(s)); // the builds fetch the JSON; locales/<code>.js is the file:// page's fallback
  if (target === "web" || fragment) for (const f of PLATFORM_FILES) fs.rmSync(appFile(f, out));
  // Interface languages: js/i18n/languages.js loads locales/<code>.json on demand (the plain page also falls back to the generated
  // locales/<code>.js where it cannot fetch; the builds always can, so that fallback is switched off here).
  { const ix = appFile(APP_FILES.languages, out); const before = fs.statSync(ix).size; fs.writeFileSync(ix, require("./i18n-embed.js").strip(fs.readFileSync(ix, "utf8"))); log(`js/i18n/languages.js ${(before / 1024).toFixed(0)} KB -> ${(fs.statSync(ix).size / 1024).toFixed(0)} KB (languages load from locales/*.json)`); }
  // Comments out of every shipped script (all targets; the sources keep them): strings, templates and regular expressions
  // stay byte for byte and nothing is renamed, so code built from fn.toString() (js/core/render-perf.js's layout worker) runs.
  { const r = stripScripts(out); log(`comments stripped from ${r.files} scripts: ${(r.before / 1024).toFixed(0)} KB -> ${(r.after / 1024).toFixed(0)} KB`); }
  // The app ships storage.js, sync.js and its own copy of the self-hosted client (APP_FILES), so buildHTML injects none of
  // them; appFile throws when one is missing rather than wrapping the server's client or injecting tags.
  appFile(APP_FILES.storage); appFile(APP_FILES.sync); appFile(APP_FILES.syncHttp);
  const extras = { storage: true, sync: true, syncHttp: false };
  const source = fs.readFileSync(path.join(APP, "index.html"), "utf8");
  let html = fragment ? source : buildHTML(source, target, extras).html, covered = new Set();
  if (opts.bundle !== false) {
    // scripts/bundle.js: start-up chunks, Lazy group bundles, TRELLIS_BUNDLES (whose inline script needs its CSP hash)
    const BU = require("./bundle.js"), r = BU.bundle(out, html, { keep: target === "pwa" ? SW_IMPORTS : [] });
    html = cspHashInline(r.html); covered = new Set(r.manifest.covered);
    const n = Object.values(r.manifest.bundles), c = BU.startupCost(out, html);
    log(`bundled ${n.reduce((s, b) => s + b.files.length, 0)} scripts into ${n.length} bundles (${r.manifest.startup.length} at start-up); start-up ${c.requests} scripts, ${(c.raw / 1024).toFixed(0)} KB (${(c.gzip / 1024).toFixed(0)} KB gzip)`);
    // the artifact is a hosted page: the covered files go (nothing names them; every other build keeps them as the fallback)
    if (fragment) for (const f of covered) fs.rmSync(path.join(out, f));
  }
  fs.writeFileSync(path.join(out, "index.html"), html);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(m => m[1]).filter(s => !/^https?:/i.test(s));
  for (const s of scripts) if (!fs.existsSync(path.join(out, s))) throw new Error(`index.html references ${s}, which is missing from the build`);
  if (target === "pwa") for (const s of SW_IMPORTS) appFile(s, out); // the service worker's importScripts sits in a try: check its paths here
  if (target === "desktop") fs.writeFileSync(path.join(out, "capture.html"), captureHTML());
  if (target === "pwa") {
    fs.writeFileSync(path.join(out, "manifest.webmanifest"), JSON.stringify(manifest(), null, 2) + "\n");
    fs.writeFileSync(path.join(out, "offline.html"), offlineHTML());
    for (const [f, card] of Object.entries(WIDGET_TEMPLATES)) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), JSON.stringify(card) + "\n"); }
    for (const x of SCREENSHOTS) { fs.mkdirSync(path.dirname(path.join(out, x.file)), { recursive: true }); fs.writeFileSync(path.join(out, x.file), renderScreenshot(x.w, x.h, x.form_factor === "narrow")); }
    fs.writeFileSync(path.join(out, ".nojekyll"), "");
    const plan = precachePlan(out, html, covered);
    if (plan.bytes > PRECACHE_BUDGET) throw new Error(`the PWA precache is ${(plan.bytes / 1048576).toFixed(2)} MB, over its ${(PRECACHE_BUDGET / 1048576).toFixed(0)} MB budget: load large or rarely used code lazily`);
    const cacheName = `trellis-${PKG.version}-r${SW_REV}-${sha(plan.shell.slice(), out)}`;
    fs.writeFileSync(path.join(out, "sw.js"), serviceWorker(cacheName, ["./", ...plan.shell.map(f => "./" + f)], plan.lazy, plan.locales));
    log(`service worker cache ${cacheName}: precache ${plan.shell.length} files, ${(plan.bytes / 1048576).toFixed(2)} MB; ${Object.keys(plan.lazy).length} files on first use`);
  }
  log(`wrote ${path.relative(ROOT, out)}${fragment ? ` (${listFiles(out).length} files)` : ""}`);
  return out;
}
/** Strip comments from every .js file under out/js and out/lib (scripts/strip-comments.js). → {files, before, after} bytes. */
function stripScripts(out) {
  const { strip } = require("./strip-comments.js"); const r = { files: 0, before: 0, after: 0 };
  for (const d of ["js", "lib"]) for (const f of listFiles(path.join(out, d))) {
    if (!f.endsWith(".js")) continue;
    const p = path.join(out, d, f); const src = fs.readFileSync(p, "utf8"); const s = strip(src);
    r.files++; r.before += Buffer.byteLength(src); r.after += Buffer.byteLength(s); if (s !== src) fs.writeFileSync(p, s);
  }
  return r;
}
/** Every file under dir as a "/"-separated path relative to it, sorted by code unit: directory order differs between
 *  file systems and checkouts, and sw.js lists these paths, so sorting keeps the build reproducible (docs/RELEASING.md). */
function listFiles(dir) {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.relative(dir, path.join(d, e.name)).split(path.sep).join("/")]);
  return walk(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // once, over the whole list
}

module.exports = { APP_FILES, PLATFORM_FILES, SW_IMPORTS, FILE_TYPES, SCREENSHOTS, WIDGET_TEMPLATES, renderScreenshot, build, buildHTML, cspHashInline, stripScripts, ensureVendor, sri, syncVersionFile, versionSource, VERSION_FILE, splitFragment, generateIcons, encodePNG, renderMark, encodeICO, encodeICNS, manifest, serviceWorker, precachePlan, PRECACHE_BUDGET, SW_REV, wrapSyncClient, crc32, TARGETS, VENDOR, TOKENS };

if (require.main === module) {
  const args = process.argv.slice(2); const oi = args.indexOf("--out"); const out = oi >= 0 ? args.splice(oi, 2)[1] : undefined;
  const nb = args.indexOf("--no-bundle"), bundle = nb < 0; if (nb >= 0) args.splice(nb, 1); // --no-bundle: the individual files only (debugging)
  const t = args[0] || "web";
  (async () => {
    if (t === "version") { console.log(`[build-web] version.js ${syncVersionFile() ? "updated to" : "already at"} ${PKG.version}`); return; }
    if (t === "icons") { const w = generateIcons(); console.log(`[build-web] wrote ${w.length} icon files`); return; }
    if (t === "all") { for (const k of Object.keys(TARGETS)) await build(k, { bundle }); return; }
    await build(t, { out, bundle });
  })().catch(e => { console.error(`[build-web] ${e.message}`); process.exit(1); });
}
