"use strict";
/**
 * Optional document conversion with LibreOffice (POST /v1/convert, GET /v1/convert; README "Document conversion",
 * docs/SECURITY-MODEL.md). OFF by default: it runs only when TRELLIS_SYNC_LIBREOFFICE names a soffice binary (an absolute
 * path), or is "auto" and soffice is found in the usual places (the admin opting in to auto-detection).
 *
 * The app writes OpenDocument itself (app/lib/odf.js); this only turns an ODF package into PDF / DOCX / XLSX / PPTX.
 *   - input: the raw ODF bytes, at most TRELLIS_SYNC_CONVERT_MAX_BYTES; a ZIP whose first entry is a stored "mimetype"
 *     naming a text, spreadsheet or presentation document; inflated with size, count and ratio caps (zip bombs), no
 *     encrypted entries, no odd entry names;
 *   - sanitised before LibreOffice sees it (vendor/odf.js clean(): macros, scripts, event listeners, embedded objects, forms,
 *     DDE, database fields, linked sections / tables / fonts / templates, formulas and every external resource reference
 *     removed; DTDs refused), then re-packed (vendor/docmodel.js zip);
 *   - run: execFile-style spawn (no shell) of `soffice --headless --norestore --nolockcheck … --convert-to <filter>
 *     --outdir <tmp>/out <tmp>/input.<odt|ods|odp>` with a fresh -env:UserInstallation profile per run whose registry turns
 *     macros off (DisableMacrosExecution, MacroSecurityLevel 3), active content off, link updates and recalculation off;
 *     file names are fixed (never derived from the request); a minimal environment whose proxies point at a closed local
 *     port, so LibreOffice has nothing to fetch with (run the server without network access for real isolation);
 *   - limits: a wall-clock timeout that kills the whole process group, TRELLIS_SYNC_CONVERT_CONCURRENCY runs at a time with
 *     a bounded queue (503 when full), a per-token rate limit in src/app.js;
 *   - the temporary directory (input, profile, output) is removed after every run, and stale ones at start-up.
 * Test seam: opts.spawn (child_process.spawn signature). No dependencies.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawn: nodeSpawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { HttpError } = require("./trellis");

let Odf = null, Doc = null;
try { Odf = require("../vendor/odf.js"); Doc = require("../vendor/docmodel.js"); } catch (e) { Odf = Doc = null; } // node scripts/vendor.js ../app

/** LibreOffice export filters (explicit, so the output type never depends on guessing) and import filters by ODF kind. */
const TARGETS = {
  odt: { pdf: "pdf:writer_pdf_Export", docx: "docx:MS Word 2007 XML" },
  ods: { pdf: "pdf:calc_pdf_Export", xlsx: "xlsx:Calc MS Excel 2007 XML" },
  odp: { pdf: "pdf:impress_pdf_Export", pptx: "pptx:Impress MS PowerPoint 2007 XML" },
};
const INFILTER = { odt: "writer8", ods: "calc8", odp: "impress8" };
const OUT_MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
const FORMATS = Object.fromEntries(Object.entries(TARGETS).map(([k, v]) => [k, Object.keys(v)]));
const PREFIX = "trellis-convert-";

/* The profile's registry: macros never run, active content (OLE, DDE) is off, links are never updated, formulas are not
   recalculated on load, referer links from untrusted documents are blocked, no update check. */
const item = (p, name, v) => `<item oor:path="${p}"><prop oor:name="${name}" oor:op="fuse"><value>${v}</value></prop></item>`;
const REGISTRY = `<?xml version="1.0" encoding="UTF-8"?>\n<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
  + item("/org.openoffice.Office.Common/Security/Scripting", "DisableMacrosExecution", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "MacroSecurityLevel", "3")
  + item("/org.openoffice.Office.Common/Security/Scripting", "DisableActiveContent", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "BlockUntrustedRefererLinks", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "CheckDocumentEvents", "true")
  + item("/org.openoffice.Office.Writer/Content/Update", "Link", "0")
  + item("/org.openoffice.Office.Writer/Content/Update", "Field", "false")
  + item("/org.openoffice.Office.Calc/Content/Update", "Link", "1")
  + item("/org.openoffice.Office.Calc/Formula/Load", "ODFRecalcMode", "1")
  + item("/org.openoffice.Office.Calc/Formula/Load", "OOXMLRecalcMode", "1")
  + item("/org.openoffice.Office.Common/Misc", "FirstRun", "false")
  + item("/org.openoffice.Office.Jobs/Jobs/org.openoffice.Office.Jobs:Job['UpdateCheck']/Arguments", "AutoCheckEnabled", "false")
  + `</oor:items>\n`;

const CANDIDATES = ["/usr/bin/soffice", "/usr/local/bin/soffice", "/usr/lib/libreoffice/program/soffice", "/opt/libreoffice/program/soffice", "/snap/bin/libreoffice",
  "/Applications/LibreOffice.app/Contents/MacOS/soffice", "C:\\Program Files\\LibreOffice\\program\\soffice.exe", "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe"];
function executable(p) { try { const st = fs.statSync(p); if (!st.isFile()) return false; fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }
/** The soffice binary to run, or "" (conversion off). setting: "" | "off" | "auto" | an absolute path. */
function resolveSoffice(setting, env = process.env) {
  const v = String(setting || "").trim();
  if (!v || /^(off|0|false|no)$/i.test(v)) return "";
  if (/^auto$/i.test(v)) {
    const dirs = String(env.PATH || "").split(path.delimiter).filter(d => path.isAbsolute(d));
    for (const d of dirs) for (const n of ["soffice", "soffice.exe", "libreoffice"]) { const p = path.join(d, n); if (executable(p)) return p; }
    for (const p of CANDIDATES) if (executable(p)) return p;
    return "";
  }
  return path.isAbsolute(v) && executable(v) ? v : "";
}

/* ---------------- ZIP reading with caps (the ODF package) ---------------- */
const MAX_ENTRIES = 2000, MAX_ENTRY = 64 * 1024 * 1024, MAX_TOTAL = 160 * 1024 * 1024, MAX_RATIO = 200;
const bad = (msg, status = 400) => new HttpError(status, msg);
function readOdfZip(buf) {
  if (buf.length < 64 || buf.readUInt32LE(0) !== 0x04034b50) throw bad("not an OpenDocument file (it is not a ZIP package)", 415);
  if (buf.readUInt16LE(8) !== 0 || buf.slice(30, 38).toString("latin1") !== "mimetype") throw bad("not an OpenDocument file (the first entry must be a stored “mimetype”)", 415);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (eocd < 0 || eocd + 22 > buf.length) throw bad("the document's ZIP directory is damaged");
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw bad("the document has too many parts");
  const out = []; let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad("the document's ZIP directory is damaged");
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString("utf8");
    p += 46 + nl + xl + cl;
    if (flags & 1) throw bad("encrypted documents can't be converted");
    if (!name || name.includes("\0") || name.includes("\\") || name.startsWith("/") || /(^|\/)\.\.(\/|$)/.test(name)) throw bad("the document has a part with an unsafe name");
    if (name.endsWith("/")) continue;
    if (size > MAX_ENTRY || (total += size) > MAX_TOTAL || (csize && size / csize > MAX_RATIO && size > 1024 * 1024)) throw bad("the document unpacks to more than the server converts", 413);
    if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) throw bad("the document's ZIP entries are damaged");
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28); const raw = buf.slice(start, start + csize);
    let data;
    try { data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, size) }) : null; } catch { throw bad("the document's ZIP entries are damaged"); }
    if (!data || data.length !== size) throw bad("the document's ZIP entries are damaged");
    out.push({ name, data });
  }
  if (!out.length || out[0].name !== "mimetype") throw bad("not an OpenDocument file (the first entry must be a stored “mimetype”)", 415);
  return out;
}

/** Kill a child and everything it started (soffice → oosplash → soffice.bin share its process group). */
function killTree(child, spawnFn) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") { try { spawnFn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); } catch { /* gone */ } return; }
  try { process.kill(-child.pid, "SIGKILL"); } catch { /* group gone */ }
  try { child.kill("SIGKILL"); } catch { /* gone */ }
}

function createConverter(config, opts = {}) {
  const logger = opts.logger || { warn() {}, info() {}, error() {} };
  const spawnFn = opts.spawn || nodeSpawn;
  const bin = Odf && Doc ? resolveSoffice(config.libreoffice, opts.env || process.env) : "";
  if (config.libreoffice && !/^(off|0|false|no)$/i.test(config.libreoffice) && !bin) logger.warn("document conversion is off: soffice not found or not executable", { setting: String(config.libreoffice).slice(0, 200), vendored: !!Odf });
  const tmpRoot = path.resolve(config.convertTmpDir || os.tmpdir());
  const maxBytes = config.convertMaxBytes || 20 * 1024 * 1024, maxOutput = config.convertMaxOutputBytes || 100 * 1024 * 1024;
  const timeoutMs = config.convertTimeoutMs || 60000, limit = Math.max(1, config.convertConcurrency || 2), queueMax = config.convertQueue == null ? 8 : config.convertQueue;
  // stale run directories (a crash or a kill -9 of the server): removed at start
  if (bin) { try { for (const n of fs.readdirSync(tmpRoot)) if (n.startsWith(PREFIX)) { const f = path.join(tmpRoot, n); try { if (Date.now() - fs.statSync(f).mtimeMs > 3600000) fs.rmSync(f, { recursive: true, force: true }); } catch { /* raced */ } } } catch { /* no tmp dir */ } }
  let active = 0; const waiting = [];
  const stats = { runs: 0, timeouts: 0, failures: 0, peak: 0, rejected: 0 };
  function acquire() {
    if (active < limit) { active++; stats.peak = Math.max(stats.peak, active); return Promise.resolve(); }
    if (waiting.length >= queueMax) { stats.rejected++; return Promise.reject(Object.assign(new HttpError(503, "the converter is busy; try again shortly"), { retryAfter: Math.ceil(timeoutMs / 1000) })); }
    return new Promise((resolve, reject) => {
      const w = { resolve, timer: setTimeout(() => { const i = waiting.indexOf(w); if (i >= 0) waiting.splice(i, 1); stats.rejected++; reject(new HttpError(503, "the converter is busy; try again shortly")); }, timeoutMs) };
      waiting.push(w);
    });
  }
  function release() { const w = waiting.shift(); if (w) { clearTimeout(w.timer); w.resolve(); } else active--; }

  async function run(bytes, kind, to) {
    const work = await fsp.mkdtemp(path.join(tmpRoot, PREFIX)); // mode 0700, a fresh random name per run
    let child = null;
    try {
      const profile = path.join(work, "profile"), outDir = path.join(work, "out");
      await fsp.mkdir(path.join(profile, "user"), { recursive: true, mode: 0o700 }); await fsp.mkdir(outDir, { mode: 0o700 });
      await fsp.writeFile(path.join(profile, "user", "registrymodifications.xcu"), REGISTRY, { mode: 0o600 });
      const input = path.join(work, "input." + kind); // fixed name: nothing from the request reaches the file system
      await fsp.writeFile(input, bytes, { mode: 0o600 });
      const args = ["--headless", "--invisible", "--nologo", "--nodefault", "--nofirststartwizard", "--norestore", "--nolockcheck",
        `-env:UserInstallation=${pathToFileURL(profile).href}`, `--infilter=${INFILTER[kind]}`, "--convert-to", TARGETS[kind][to], "--outdir", outDir, input];
      const dead = "http://127.0.0.1:9"; // discard port: nothing answers
      const env = { PATH: [path.dirname(bin), "/usr/bin", "/bin"].join(path.delimiter), HOME: work, TMPDIR: work, TMP: work, TEMP: work, LANG: "C.UTF-8", LC_ALL: "C.UTF-8",
        SAL_USE_VCLPLUGIN: "svp", http_proxy: dead, https_proxy: dead, HTTP_PROXY: dead, HTTPS_PROXY: dead, ftp_proxy: dead, all_proxy: dead, ALL_PROXY: dead, no_proxy: "", NO_PROXY: "" };
      if (process.platform === "win32") for (const k of ["SystemRoot", "windir", "ProgramFiles"]) if (process.env[k]) env[k] = process.env[k];
      let timedOut = false, errText = "";
      const code = await new Promise((resolve, reject) => {
        try { child = spawnFn(bin, args, { cwd: work, env, stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32", windowsHide: true, shell: false }); }
        catch (e) { reject(e); return; }
        const timer = setTimeout(() => { timedOut = true; killTree(child, spawnFn); }, timeoutMs);
        if (child.stderr) child.stderr.on("data", d => { if (errText.length < 2000) errText += d.toString("utf8"); });
        child.on("error", e => { clearTimeout(timer); reject(e); });
        child.on("close", c => { clearTimeout(timer); resolve(c); });
      });
      if (timedOut) { stats.timeouts++; throw new HttpError(504, "LibreOffice took too long to convert the document"); }
      const out = path.join(outDir, "input." + to);
      let st; try { st = await fsp.lstat(out); } catch { st = null; }
      if (!st || !st.isFile() || !st.size) { stats.failures++; logger.warn("LibreOffice produced no file", { code, err: errText.slice(0, 400) }); throw new HttpError(422, "LibreOffice could not convert this document"); }
      if (st.size > maxOutput) throw new HttpError(502, "the converted file is larger than the server returns");
      stats.runs++;
      return await fsp.readFile(out);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      stats.failures++; logger.error("document conversion failed", { err: String(e && e.message || e).slice(0, 400) });
      throw new HttpError(500, "the conversion failed");
    } finally {
      killTree(child, spawnFn); // soffice.bin can outlive the launcher
      await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
    }
  }

  return {
    enabled: !!bin, bin, stats,
    /** GET /v1/convert: what the app may offer ("PDF via LibreOffice" …). */
    info() { return bin ? { available: true, formats: FORMATS, maxBytes } : { available: false }; },
    /** POST /v1/convert body + target → {bytes, type, ext}. Throws HttpError. */
    async convert(buf, to) {
      if (!bin) throw new HttpError(404, "document conversion is not enabled on this server");
      to = String(to || "").toLowerCase();
      if (!OUT_MIME[to]) throw bad("`to` must be pdf, docx, xlsx or pptx");
      if (!Buffer.isBuffer(buf) || buf.length > maxBytes) throw new HttpError(413, "the document is too large to convert", { limitBytes: maxBytes });
      let cleaned;
      try { cleaned = Odf.clean(readOdfZip(buf)); } catch (e) {
        if (e instanceof HttpError) throw e;
        if (e && e.code === "odf_unsafe") throw bad("the document declares a DTD or entities, so it is not converted", 415);
        throw bad(e && e.code === "odf_invalid" ? e.message : "not an OpenDocument file", 415);
      }
      if (!TARGETS[cleaned.kind][to]) throw bad(`a ${cleaned.kind === "odt" ? "text document" : cleaned.kind === "ods" ? "spreadsheet" : "presentation"} can't be converted to ${to}`);
      const bytes = Buffer.from(Doc.zip(cleaned.files));
      await acquire();
      try { return { bytes: await run(bytes, cleaned.kind, to), type: OUT_MIME[to], ext: to }; } finally { release(); }
    },
  };
}

module.exports = { createConverter, resolveSoffice, readOdfZip, REGISTRY, TARGETS, FORMATS, OUT_MIME };
