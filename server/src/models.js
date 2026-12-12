"use strict";
/* Wave H (offline speech engine): GET /v1/models/… serves speech models from a folder on this server to its own users, so the
 * app's offline transcription (app/js/ai/stt-local.js) can stay self-hosted: Settings → AI → Voice capture uses
 * <server>/v1/models when its model address is left empty, sending the sync token.
 *   GET|HEAD /v1/models/manifest.json  the folder's manifest.json if there is one, else one made from the model files in it:
 *            ggml-tiny*.bin → "tiny", ggml-base*.bin → "base" (".en" in the name: language "en", else "multi"), each with its
 *            SHA-256 (worked out once per file size and modification time, then remembered) and size. No "runtime": the
 *            app's built-in whisper.cpp engine runs them.
 *   GET|HEAD /v1/models/<file>         one regular file of the folder (no sub-folders, no dot files, no symbolic links).
 * The folder is TRELLIS_SYNC_MODELS_DIR (default <TRELLIS_SYNC_DATA_DIR>/models; "off" turns the routes off: 404). Only the
 * server's operator puts files there; any full token (and API tokens with the read permission) may read them; capture-only
 * tokens and shared-space members may not (the route gates in src/app.js). Tests: test/h-speech-models.test.js. */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError, openFile, sendFile } = require("./http-util");
const { safeJsonParse } = require("./security"); // safe JSON (depth-limited)

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MODEL_RE = /^ggml-(tiny|base)(\.en)?(?:[.-][A-Za-z0-9]+|_[A-Za-z0-9]+)*\.bin$/;
const MANIFEST_MAX = 64 * 1024;

/** SHA-256 hex of a file, streamed. */
function hashFile(full) {
  return new Promise((res, rej) => { const h = crypto.createHash("sha256"); fs.createReadStream(full).on("data", d => h.update(d)).on("error", rej).on("end", () => res(h.digest("hex"))); });
}

/** The /v1/models routes over config.modelsDir (src/config.js; null: off). → {dir, route} */
function createModels({ config, send }) {
  const dir = config.modelsDir === undefined ? path.join(config.dataDir, "models") : config.modelsDir;
  const hashes = new Map(); // name → {key: size:mtime, sha256}
  /** A regular file of the folder by name (lstat: a symbolic link is refused), or null. */
  async function fileOf(name) {
    if (!dir || !NAME_RE.test(name) || name.includes("..")) return null;
    const full = path.join(dir, name);
    if (path.dirname(full) !== dir) return null;
    const st = await fsp.lstat(full).catch(() => null);
    return st && st.isFile() ? { full, st } : null;
  }
  /** The manifest: the folder's own manifest.json (checked to be JSON with models), else one made from its ggml files. */
  async function manifest() {
    const own = await fileOf("manifest.json");
    if (own) {
      if (own.st.size > MANIFEST_MAX) throw new HttpError(500, "manifest.json is too large");
      const m = safeJsonParse(await fsp.readFile(own.full, "utf8"), { maxDepth: 8 });
      if (!m || typeof m !== "object" || !m.models || typeof m.models !== "object") throw new HttpError(500, "manifest.json has no models");
      return m;
    }
    const names = (await fsp.readdir(dir).catch(() => [])).filter(n => MODEL_RE.test(n)).sort();
    const models = {};
    for (const name of names) {
      const f = await fileOf(name); if (!f) continue;
      const id = MODEL_RE.exec(name)[1]; if (models[id]) continue; // the first file (by name) of each size wins
      const key = f.st.size + ":" + Math.floor(f.st.mtimeMs);
      let h = hashes.get(name); if (!h || h.key !== key) { h = { key, sha256: await hashFile(f.full) }; hashes.set(name, h); }
      models[id] = { url: name, sha256: h.sha256, bytes: f.st.size, language: /\.en[._-]|\.en\.bin$/.test(name) ? "en" : "multi" };
    }
    if (!Object.keys(models).length) return null;
    return { models };
  }
  /** Route GET/HEAD /v1/models/<name>. seg is the path after /v1 (["models", name]). */
  async function route(req, res, { seg, M }) {
    if (!dir) throw new HttpError(404, "not found");
    if (M !== "GET" && M !== "HEAD") return send(res, 405, { error: "GET only" }, { Allow: "GET, HEAD" });
    if (seg.length !== 2) throw new HttpError(404, "not found");
    let name; try { name = decodeURIComponent(seg[1]); } catch (e) { throw new HttpError(400, "invalid file name"); }
    if (name === "manifest.json") {
      const m = await manifest();
      if (!m) throw new HttpError(404, "this server hosts no speech models (put ggml model files or a manifest.json in its models folder)");
      return send(res, 200, m, { "Cache-Control": "private, no-store" });
    }
    const f0 = await fileOf(name);
    const o = f0 && await openFile(f0.full); // size, hash and body from one open file (src/http-util.js sendFile)
    if (!o) throw new HttpError(404, "not found");
    const { fh, st } = o;
    try {
      if (M === "GET" && res.trellisFileHash) res.trellisBodyHash = await res.trellisFileHash(f0.full, st, fh); // the signed answer's body hash (src/transport-sec.js)
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": String(st.size), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ETag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"` });
    } catch (e) { await fh.close().catch(() => {}); throw e; }
    if (M === "HEAD") { await fh.close().catch(() => {}); return res.end(); }
    return sendFile(res, fh, st.size);
  }
  return { dir, route };
}

module.exports = { createModels, MODEL_RE };
