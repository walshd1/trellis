"use strict";
/**
 * Serves the Trellis web app (a static build: dist/web-pwa or dist/web) from the sync server at "/", so one
 * container or process gives you both the app and its sync backend on the same origin.
 * Directory: TRELLIS_SYNC_WEB_DIR, else ./web next to src/ (the Docker image), else ../dist/web-pwa or ../dist/web in a
 * repository checkout. TRELLIS_SYNC_WEB_DIR=off disables it.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { webAppCsp, newNonce, injectNonce } = require("./security"); // wave 11: CSP with a per-response nonce
const { openFile, sendFile } = require("./http-util");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".map": "application/json; charset=utf-8", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg" };

function findWebDir(env = process.env) {
  const v = env.TRELLIS_SYNC_WEB_DIR;
  if (v && /^(off|0|false|none)$/i.test(v)) return null;
  const here = path.resolve(__dirname, "..");
  const cands = v ? [path.resolve(v)] : [path.join(here, "web"), path.join(here, "..", "dist", "web-pwa"), path.join(here, "..", "dist", "web")];
  return cands.find(d => { try { return fs.statSync(path.join(d, "index.html")).isFile(); } catch { return false; } }) || null;
}

function createWebApp(dir) {
  if (!dir) return null;
  const root = path.resolve(dir);
  const cache = new Map();
  /** Returns true when it answered the request. */
  async function serve(req, res, pathname) {
    if (req.method !== "GET" && req.method !== "HEAD") return false;
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return false; }
    if (rel.includes("\0")) return false;
    if (rel.endsWith("/")) rel += "index.html";
    const full = path.resolve(root, "." + rel);
    if (full !== root && !full.startsWith(root + path.sep)) return false;
    // dot-files and dot-folders inside the web folder stay hidden; the folder's own path may have them (~/.local/share/…)
    if (path.relative(root, full).split(path.sep).some(seg => seg.startsWith(".") && seg.length > 1)) return false;
    let st;
    try { st = await fsp.stat(full); } catch { return false; }
    // the redirect is built from the resolved folder, never the raw path ("//evil.example/..%2Fjs" would answer Location: //evil.example/…)
    if (st.isDirectory()) { const r = path.relative(root, full); res.writeHead(301, { Location: r ? "/" + r.split(path.sep).map(encodeURIComponent).join("/") + "/" : "/" }); res.end(); return true; }
    if (!st.isFile()) return false;
    const key = `${full}|${st.size}|${st.mtimeMs}`;
    let etag = cache.get(key);
    if (!etag) { etag = `"${crypto.createHash("sha256").update(key).digest("hex").slice(0, 24)}"`; cache.set(key, etag); }
    const ext = path.extname(full).toLowerCase();
    const html = ext === ".html";
    // The API's locked-down CSP (src/security.js) is for JSON; pages get their own (with a nonce for their inline scripts),
    // and other files none: a CSP on sw.js would limit what the service worker may fetch.
    res.removeHeader("Content-Security-Policy");
    if (!html) res.removeHeader("X-Frame-Options");
    const headers = { "Content-Type": TYPES[ext] || "application/octet-stream", "Content-Length": String(st.size), ETag: etag,
      "Cache-Control": ext === ".html" || path.basename(full) === "sw.js" || ext === ".webmanifest" ? "no-cache" : "public, max-age=3600", "X-Content-Type-Options": "nosniff" };
    if (html) headers["X-Frame-Options"] = "SAMEORIGIN";
    // Integrity-Policy in report-only mode (suggestion 17): the browser reports, in its console, scripts the page loads
    // without integrity metadata; nothing is blocked. The release's file manifest (scripts/web-manifest.js) covers the files.
    if (html) headers["Integrity-Policy-Report-Only"] = "blocked-destinations=(script)";
    if (path.basename(full) === "sw.js") headers["Service-Worker-Allowed"] = "/";
    const inm = req.headers["if-none-match"];
    if (inm && inm.split(",").map(s => s.trim()).includes(etag)) { res.writeHead(304, { ETag: etag }); res.end(); return true; }
    if (html && process.env.TRELLIS_SYNC_WEB_CSP !== "off") {
      // Each answer gets a fresh nonce on every <script> tag and in the CSP. A 304 above carries no CSP, so a browser keeps
      // the policy stored with the cached page, whose nonce matches that page.
      const nonce = newNonce();
      const body = Buffer.from(injectNonce(await fsp.readFile(full, "utf8"), nonce));
      headers["Content-Security-Policy"] = webAppCsp(nonce); headers["Content-Length"] = String(body.length);
      res.writeHead(200, headers); res.end(req.method === "HEAD" ? undefined : body); return true;
    }
    res.writeHead(200, headers);
    if (req.method === "HEAD") { res.end(); return true; }
    const o = await openFile(full); // a file gone since the stat above: the connection ends (its head is sent)
    if (!o) { res.destroy(); return true; }
    sendFile(res, o.fh, Math.min(st.size, o.st.size)); // never more bytes than the Content-Length sent
    return true;
    return true;
  }
  return { serve, dir: root };
}

module.exports = { createWebApp, findWebDir };
