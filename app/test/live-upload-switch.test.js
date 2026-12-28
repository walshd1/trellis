/* Wave 12 builder A (js/sync/live-upload-switch.js and the hardening fixes around it): Node checks, ids W12C-Nxx.
   Run: node app/test/live-upload-switch.test.js */
"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const assert = require("assert");
const ROOT = path.resolve(__dirname, "..", "..");
const APP = path.join(ROOT, "app");
let n = 0, fails = 0;
const t = (id, m, fn) => { try { fn(); n++; console.log("  ok - " + id + ": " + m); } catch (e) { fails++; console.log("FAIL " + id + ": " + m + " — " + e.message); } };
const html = fs.readFileSync(path.join(APP, "index.html"), "utf8");
const sri = buf => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

/* W12C-N01: DOMPurify is on a patched release (npm audit: every release up to 3.4.16 has high-severity advisories) and every
   pin agrees: package.json, scripts/build-web.js VENDOR (version + SRI), the CDN tag in index.html (URL + SRI), app/vendor. */
t("W12C-N01", "DOMPurify ≥ 3.4.17 with one version and one SHA-384 everywhere", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const ver = pkg.devDependencies.dompurify; assert.ok(/^\d+\.\d+\.\d+$/.test(ver), "exact pin, got " + ver);
  assert.ok(cmp(ver, "3.4.17") >= 0, "patched release, got " + ver);
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  const v = B.VENDOR.find(x => x.pkg === "dompurify"); assert.strictEqual(v.version, ver, "build-web.js VENDOR version");
  const tag = html.match(/<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\/([\d.]+)\/purify\.min\.js" integrity="([^"]+)" crossorigin="anonymous"><\/script>/);
  assert.ok(tag, "CDN script tag with SRI"); assert.strictEqual(tag[1], ver, "CDN URL version"); assert.strictEqual(tag[2], v.integrity, "SRI on the tag = VENDOR integrity");
  const nm = path.join(ROOT, "node_modules", "dompurify", "dist", "purify.min.js");
  if (fs.existsSync(nm) && JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", "dompurify", "package.json"), "utf8")).version === ver) assert.strictEqual(sri(fs.readFileSync(nm)), v.integrity, "SRI = SHA-384 of the npm file");
  const vend = path.join(APP, "vendor", "purify.min.js");
  if (fs.existsSync(vend)) assert.strictEqual(sri(fs.readFileSync(vend)), v.integrity, "app/vendor/purify.min.js is the pinned file (run node scripts/build-web.js web to refresh)");
  else skip("W12C-N01 vendored DOMPurify", "app/vendor/purify.min.js missing (node scripts/build-web.js web fills app/vendor)");
});
t("W12C-N02", "marked and Sortable pins agree between index.html and build-web.js", () => {
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  // Mermaid is not in index.html (loaded on first use): its pin must agree with js/notes/editor-core.js's CDN URL and SRI (R10N-08)
  const core = fs.readFileSync(path.join(ROOT, "app", "js", "notes", "editor-core.js"), "utf8");
  B.VENDOR.filter(x => x.pkg === "mermaid").forEach(v => assert.ok(core.includes(`mermaid@${v.version}/dist/mermaid.min.js`) && core.includes(`mermaid: "${v.integrity}"`), "mermaid " + v.version + " pinned in editor-core.js"));
  // hash-wasm (Argon2id) is no script tag either: loaded on first key derivation, its pin must agree with lib/kdf.js (LCR)
  const kdf = fs.readFileSync(path.join(ROOT, "app", "lib", "kdf.js"), "utf8");
  B.VENDOR.filter(x => x.pkg === "hash-wasm").forEach(v => assert.ok(kdf.includes(`hash-wasm@${v.version}/dist/${v.file}`) && kdf.includes(`"${v.integrity}"`), "hash-wasm " + v.version + " pinned in lib/kdf.js"));
  for (const v of B.VENDOR.filter(x => x.pkg !== "dompurify" && x.pkg !== "mermaid" && x.pkg !== "@fugood/node-whisper-wasm" && x.pkg !== "hash-wasm")) { // the speech runtime is no script tag (js/ai/stt-local.js BUILTIN, test/speech-offline.test.js)
    const re = new RegExp(`<script src="https://[^"]*${v.pkg === "sortablejs" ? "sortablejs@" : "marked/"}${v.version.replace(/\./g, "\\.")}[^"]*" integrity="${v.integrity.replace(/[+/]/g, m => "\\" + m)}"`);
    assert.ok(re.test(html), v.pkg + " " + v.version);
  }
});

/* W12C-N03: cold start. The meta CSP turns off Chromium's preload scanner, so every script tag has a <link rel="preload">
   right after the CSP (scripts/preload-sync.js), CDN ones with the same SRI. */
t("W12C-N03", "the preload block lists every script, in order, after the meta CSP", () => {
  const P = require(path.join(ROOT, "scripts", "preload-sync.js"));
  assert.strictEqual(P.sync(html), html, "app/index.html preload block is out of date: run node scripts/preload-sync.js");
  const at = s => html.indexOf(s);
  assert.ok(at('http-equiv="Content-Security-Policy"') < at(P.BEGIN), "the policy comes first, so it covers the preloads");
  const links = [...html.matchAll(/<link rel="preload" as="script" href="((?:js|lib)\/[^"]+)">/g)].map(m => m[1]);
  // plus one preload that is not a start-up script: the whole English catalogue, run by js/i18n/i18n.js (docs/build.md "Start-up weight")
  assert.deepStrictEqual(links, P.localScripts(html).concat(["js/i18n/i18n-en.js"]));
  assert.ok(links.includes("js/sync/live-upload-switch.js") && links.length > 60, links.length + " scripts");
  for (const c of P.cdnScripts(html)) assert.ok(html.includes(`<link rel="preload" as="script" href="${c.src}" integrity="${c.integrity}" crossorigin="anonymous">`), c.src);
});
t("W12C-N04", "builds drop the CDN preloads (they load the vendored copies) and keep the local ones", () => {
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  const { html: out } = B.buildHTML(html, "pwa", {});
  assert.ok(!/<link rel="preload"[^>]*https:/.test(out), "no CDN preload in the PWA build");
  assert.ok(out.includes('<link rel="preload" as="script" href="js/core/core.js">'), "local preloads kept");
});

/* W12C-N05: the pending security strings (round-9 Mindwtr row 285) and this wave's strings are in every locale. */
t("W12C-N05", "the 6 security strings and the w12c strings are translated in all 29 locales", () => {
  const D = path.join(APP, "locales"); const en = JSON.parse(fs.readFileSync(path.join(D, "en.json"), "utf8"));
  const keys = ["rtc.aiRemote", "rtc.aiRemoteUnknown", "w10i.shaOfCode", "w10i.shaOfFiles", "w10i.shaOfZip", "w10i.shaPinOk"].concat(Object.keys(en).filter(k => k.startsWith("w12c.")));
  const codes = fs.readdirSync(D).filter(f => f.endsWith(".json") && !["en.json", "pending.json", "lazy.json"].includes(f));
  assert.strictEqual(codes.length, 29);
  for (const f of codes) { const L = JSON.parse(fs.readFileSync(path.join(D, f), "utf8")); for (const k of keys) { assert.ok(typeof L[k] === "string" && L[k], f + " " + k); for (const ph of (en[k].match(/\{\w+\}/g) || [])) assert.ok(L[k].includes(ph), f + " " + k + " keeps " + ph); } }
  const pend = JSON.parse(fs.readFileSync(path.join(D, "pending.json"), "utf8")).keys;
  assert.ok(!keys.some(k => pend.includes(k)), "none of them pending");
});

console.log(`${n + fails} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
