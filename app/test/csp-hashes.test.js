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
  for (const s of ["'self'", "blob:", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://unpkg.com", "https://claude.ai", "https://*.claude.ai", "https://*.claudeusercontent.com"]) assert.ok(scripts.includes(s), "script-src keeps " + s);
  assert.deepEqual(P["object-src"], ["'self'", "blob:", "https:"], "object-src: blob: PDF previews and https: PDFs by address (js/notes/app-link-previews.js pdfUrlOk), no data:");
  assert.ok(!P["frame-src"].includes("data:") && P["frame-src"].includes("blob:"), "frame-src has no data:");
  assert.deepEqual(P["base-uri"], ["'self'"]);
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

console.log(`csp-hashes.test.js: ${n} checks passed`);
