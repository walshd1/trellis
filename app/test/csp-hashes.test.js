/* The page's meta Content-Security-Policy (app/index.html) allows inline scripts only by their sha256: no 'unsafe-inline'.
 * The hashes are recomputed here from the page itself and from the plug-in frame's loader (js/integrations/plugin-runner.js
 * FRAME_LOADER: a plug-in's srcdoc frame inherits this policy), so editing an inline script without its hash fails here.
 * Also: the builds (scripts/build-web.js cspHashInline) add the hashes of the inline scripts they write, and the sync
 * server's nonce policy (server/src/security.js) leaves the hashed scripts' text unchanged.
 * Run: node app/test/csp-hashes.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ROOT = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(ROOT, "app", "index.html"), "utf8");
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL " + name); throw e; } };

const sha = s => `'sha256-${crypto.createHash("sha256").update(s, "utf8").digest("base64")}'`;
/** Directives of a policy string → {name: [sources]}. */
const parse = csp => Object.fromEntries(csp.split(";").map(d => d.trim().split(/\s+/)).filter(a => a[0]).map(a => [a[0].toLowerCase(), a.slice(1)]));
const metaOf = h => { const m = h.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/); return m ? parse(m[1]) : null; };
/** The text of every inline (no src) script of a page, as the browser hashes it. */
const inline = h => [...h.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
const loader = (() => { const m = fs.readFileSync(path.join(ROOT, "app", "js", "integrations", "plugin-runner.js"), "utf8").match(/const FRAME_LOADER = (".*?");$/m); assert.ok(m, "plugin-runner.js keeps FRAME_LOADER as one double-quoted literal"); return JSON.parse(m[1]); })();

const P = metaOf(html);
t("meta policy present", () => assert.ok(P && P["script-src"], "app/index.html has a meta CSP with script-src"));
const scripts = P["script-src"];

t("no inline script without its hash", () => {
  assert.ok(!scripts.includes("'unsafe-inline'"), "script-src has no 'unsafe-inline'");
  assert.ok(!scripts.includes("'unsafe-eval'"), "script-src has no 'unsafe-eval'");
  const pageScripts = inline(html);
  assert.equal(pageScripts.length, 2, "index.html has two inline scripts (theme / lock before paint, W13D): update this test when that changes");
  const want = new Set([...pageScripts.map(sha), sha(loader)]);
  const have = new Set(scripts.filter(s => /^'sha256-/.test(s)));
  for (const h of want) assert.ok(have.has(h), `script-src lacks ${h}: recompute the hash of the inline script you changed`);
  for (const h of have) assert.ok(want.has(h), `script-src lists ${h}, which matches no inline script any more: remove it`);
});

t("sources kept and narrowed", () => {
  for (const s of ["'self'", "blob:", "https://claude.ai", "https://*.claude.ai"]) assert.ok(scripts.includes(s), "script-src keeps " + s);
  assert.deepEqual(P["object-src"], ["'self'", "blob:", "https:"], "object-src: blob: PDF previews and https: PDFs by address (js/notes/app-link-previews.js pdfUrlOk), no data:");
  assert.ok(!P["frame-src"].includes("data:") && P["frame-src"].includes("blob:"), "frame-src has no data:");
  assert.deepEqual(P["base-uri"], ["'none'"], "base-uri 'none': no page or frame uses <base> (suggestion 18)");
  assert.ok(scripts.includes("blob:"), "script-src keeps blob: only for plug-in frames (srcdoc inherits this policy; js/integrations/plugin-runner.js FRAME_LOADER)");
});

t("builds hash the inline scripts they add", () => {
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  for (const target of ["web", "pwa", "mobile"]) {
    const out = B.buildHTML(html, target, {}).html; const p = metaOf(out);
    assert.ok(p, target + " build keeps the meta CSP");
    const ins = inline(out); assert.ok(ins.length >= 2, target + ": inline scripts found");
    for (const s of ins) assert.ok(p["script-src"].includes(sha(s)), `${target} build: inline script without its hash: ${s.slice(0, 60)}`);
    assert.ok(!p["script-src"].includes("'unsafe-inline'"), target + ": no 'unsafe-inline'");
  }
  assert.ok(!metaOf(B.buildHTML(html, "desktop", {}).html), "desktop: the shell's own CSP");
  assert.equal(B.cspHashInline(html), html, "index.html already lists every hash (cspHashInline adds none)");
});

t("server nonce policy", () => {
  const S = require(path.join(ROOT, "server", "src", "security.js"));
  const served = S.injectNonce(html, "TESTNONCE0123");
  assert.deepEqual(inline(served).map(sha), inline(html).map(sha), "the nonce goes on the tag, the hashed text is unchanged");
  const hdr = parse(S.webAppCsp("TESTNONCE0123"));
  assert.ok(!hdr["script-src"].includes("'unsafe-inline'") && hdr["script-src"].includes("'nonce-TESTNONCE0123'"), "the served policy allows inline scripts by nonce only");
});

/* SEC-CSP (CU-01 / SUPPLY-01 hardening): a CDN source in script-src is an exact pinned file, never a whole host (a CDN host
   serves any package or repository, and a host-allowed <script src> needs no hash or nonce). Every CDN script the app loads
   (the page's tags, js/notes/editor-core.js's KaTeX / Mermaid, lib/kdf.js's Argon2 fallback) is listed exactly, in the page's
   meta policy, in every build's and in the served policy; *.claudeusercontent.com (anyone's artifacts) is in none of them. */
const appCdn = () => {
  const src = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const urls = [...html.matchAll(/<script\b[^>]*\bsrc="(https:[^"]+)"/g)].map(m => m[1]);
  for (const f of ["app/js/notes/editor-core.js", "app/src/lib/kdf.js"]) for (const m of src(f).matchAll(/"(https:\/\/[^"]+\.js)"/g)) urls.push(m[1]);
  return [...new Set(urls)];
};
const thirdParty = list => list.filter(s => /^https:/.test(s) && !/^https:\/\/(\*\.)?claude\.ai$/.test(s));
const exactOnly = (list, where) => {
  for (const s of thirdParty(list)) assert.ok(/^https:\/\/[^/*]+\/.+\.js$/.test(s), `${where}: script-src source ${s} is a whole host or folder, not one pinned file`);
  for (const s of list) assert.ok(!/claudeusercontent|unpkg\.com/.test(s) && s !== "https:" && s !== "*", `${where}: script-src lists ${s}`);
};
t("SEC-CSP: script-src lists exact pinned CDN files, no bare third-party host", () => {
  const want = appCdn();
  assert.ok(want.length >= 6, "found the app's CDN scripts: " + want.join(" "));
  exactOnly(scripts, "app/index.html");
  for (const u of want) assert.ok(scripts.includes(u), "app/index.html script-src lacks " + u);
  for (const d of ["style-src", "font-src"]) for (const s of P[d]) assert.ok(!/^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com)\/?$/.test(s), `${d} lists the whole host ${s}`);
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  for (const target of ["web", "pwa", "mobile"]) {
    const p = metaOf(B.buildHTML(html, target, {}).html)["script-src"];
    exactOnly(p, target + " build");
    assert.ok(!p.some(s => /claude\.ai/.test(s)), target + " build: claude.ai sources are for the artifact page only");
    for (const u of want) assert.ok(p.includes(u), `${target} build script-src lacks ${u}`);
  }
  const S = require(path.join(ROOT, "server", "src", "security.js"));
  const hdr = parse(S.webAppCsp("N0NCE"));
  exactOnly(hdr["script-src"], "server webAppCsp");
  for (const u of want) assert.ok(hdr["script-src"].includes(u), "server webAppCsp script-src lacks " + u);
  for (const d of ["style-src", "font-src"]) for (const s of hdr[d]) assert.ok(!/^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com)\/?$/.test(s), `server ${d} lists the whole host ${s}`);
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, "desktop", "src-tauri", "tauri.conf.json"), "utf8")).app.security.csp;
  const ds = tauri["script-src"].split(/\s+/);
  assert.ok(!ds.includes("'unsafe-inline'") && !ds.includes("'unsafe-eval'"), "desktop script-src has no 'unsafe-inline' (the shell hashes the page's inline scripts)");
  exactOnly(ds, "desktop");
  assert.equal(tauri["base-uri"], "'none'", "desktop base-uri 'none'");
  assert.deepEqual(hdr["base-uri"], ["'none'"], "server base-uri 'none'");
  assert.deepEqual(hdr["object-src"], ["'self'", "blob:", "https:"], "server object-src: no data:");
});

console.log(`csp-hashes.test.js: ${n} checks passed`);
