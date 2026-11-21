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
 *   - sanitised before LibreOffice sees it (vendor/odf.js clean(), namespace-aware: macros, scripts, event listeners,
 *     embedded objects, forms, DDE, database fields, linked sections / tables / fonts / templates, formulas and every
 *     external resource reference removed; DTDs, foreign encodings and aliased / re-bound namespace prefixes refused), then
 *     re-packed (vendor/docmodel.js zip);
 *   - run: execFile-style spawn (no shell) of `soffice --headless --norestore --nolockcheck … --convert-to <filter>
 *     --outdir <tmp>/out <tmp>/input.<odt|ods|odp>` with a fresh -env:UserInstallation profile per run whose registry turns
 *     macros off (DisableMacrosExecution, MacroSecurityLevel 3), active content off, link updates and recalculation off,
 *     trusts no location and removes LibreOffice's http / https / WebDAV / CMIS content providers (no URL can be fetched);
 *     file names are fixed (never derived from the request); a minimal environment whose proxies point at a closed local
 *     port (file:// never goes through a proxy: that is the sandbox's job);
 *   - sandboxed (Linux, detected at start-up: bubblewrap, else unshare + chroot; TRELLIS_SYNC_CONVERT_SANDBOX,
 *     TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED, TRELLIS_SYNC_CONVERT_SANDBOX_BIND): soffice sees the system's binaries and
 *     libraries read-only, an empty /tmp and its own run directory (the only writable place), no network and never the
 *     server's data directory; without a sandbox the server warns at start-up (or refuses to convert when one is required);
 *   - limits: a wall-clock timeout that kills the whole process group, TRELLIS_SYNC_CONVERT_CONCURRENCY runs at a time with
 *     a bounded queue (503 when full), a per-token rate limit in src/app.js;
 *   - the temporary directory (input, profile, output) is removed after every run, and stale ones at start-up.
 * Test seams: opts.spawn (child_process.spawn signature), opts.spawnSync (the start-up probe), opts.sandbox (null or
 * {kind, path}: skip detection), opts.testRawInput (skip the sanitiser, to test the layers behind it). No dependencies.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawn: nodeSpawn, spawnSync: nodeSpawnSync } = require("node:child_process");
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
   recalculated on load, referer links from untrusted documents are blocked and no location is trusted (SecureURL empty), no
   update check. Defence in depth for external resources (red team R7-01): LibreOffice has no switch that stops style,
   background, fill or header images from loading a URL (BlockUntrustedRefererLinks covers inline draw:image only), so
     - the UCB content providers for http, https, WebDAV and CMIS are removed: LibreOffice has no way left to fetch a URL
       (the file provider stays, LibreOffice needs it for the input file itself: file:// is what the sandbox is for);
     - its own proxy setting points at a closed local port as well, in case a fetch path reads that instead of the providers.
   None of this covers file:// (local paths never go through a proxy or a network provider): the sanitiser removes those
   references and the filesystem sandbox (below) leaves nothing to read. */
const item = (p, name, v) => `<item oor:path="${p}"><prop oor:name="${name}" oor:op="fuse"><value>${v}</value></prop></item>`;
const UCB_REMOVE = ["Provider3", "Provider4", "Provider4a", "Provider12", "Provider12a", "Provider12b", "Provider43"]; // http, vnd.sun.star.webdav, webdav, https, vnd.sun.star.webdavs, webdavs, vnd.libreoffice.cmis
const removeProvider = n => `<item oor:path="/org.openoffice.ucb.Configuration/ContentProviders/Local/SecondaryKeys/Office/ProviderData"><node oor:name="${n}" oor:op="remove"/></item>`;
const REGISTRY = `<?xml version="1.0" encoding="UTF-8"?>\n<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
  + item("/org.openoffice.Office.Common/Security/Scripting", "DisableMacrosExecution", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "MacroSecurityLevel", "3")
  + item("/org.openoffice.Office.Common/Security/Scripting", "DisableActiveContent", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "BlockUntrustedRefererLinks", "true")
  + item("/org.openoffice.Office.Common/Security/Scripting", "CheckDocumentEvents", "true")
  + `<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="SecureURL" oor:op="fuse"><value/></prop></item>`
  + item("/org.openoffice.Inet/Settings", "ooInetProxyType", "2")
  + item("/org.openoffice.Inet/Settings", "ooInetHTTPProxyName", "127.0.0.1") + item("/org.openoffice.Inet/Settings", "ooInetHTTPProxyPort", "9")
  + item("/org.openoffice.Inet/Settings", "ooInetHTTPSProxyName", "127.0.0.1") + item("/org.openoffice.Inet/Settings", "ooInetHTTPSProxyPort", "9")
  + item("/org.openoffice.Inet/Settings", "ooInetNoProxy", "")
  + UCB_REMOVE.map(removeProvider).join("")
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

/* ---------------- filesystem / network sandbox around soffice ----------------
   An allow-list root: the system's binaries and libraries read-only (/usr, /bin, /lib*, /sbin), the few /etc files
   LibreOffice needs (fonts, the loader cache, alternatives), the LibreOffice installation when it lives elsewhere, extra
   read-only paths from TRELLIS_SYNC_CONVERT_SANDBOX_BIND, an empty /tmp, a minimal /dev, its own /proc — and the run directory,
   the only writable place. No network (a new network namespace with nothing but loopback), its own PID namespace (killing
   the launcher kills everything inside). The server's data directory is never visible: it is outside the root, and covered
   with an empty tmpfs if it sits under one of the read-only paths. Two implementations, detected at start-up by running
   `true` inside each: bubblewrap (bwrap) and util-linux unshare + chroot (a private mount namespace built by a small sh
   script). firejail is not used: without a profile it starts from the whole filesystem and hides things (a deny list). */
const SANDBOX_ROOTS = ["/usr", "/bin", "/lib", "/lib32", "/lib64", "/libx32", "/sbin"];
const SANDBOX_ETC = ["/etc/fonts", "/etc/ld.so.cache", "/etc/ld.so.conf", "/etc/ld.so.conf.d", "/etc/alternatives", "/etc/libreoffice", "/etc/localtime"];
const under = (p, root) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
const realOr = p => { try { return fs.realpathSync(p); } catch { return p; } };
/** The LibreOffice installation to expose: …/program/soffice → its parent; else the binary's own directory. */
function installRoot(bin) { const dir = path.dirname(realOr(bin)); return path.basename(dir) === "program" ? path.dirname(dir) : dir; }
/** What the sandbox sees: [{kind: "link" | "dir" | "file" | "mask", path, target?}] (the run directory is added per run). */
function sandboxPlan({ bin, extra = [], dataDir }) {
  const plan = [], roots = [];
  for (const p of SANDBOX_ROOTS) {
    let st; try { st = fs.lstatSync(p); } catch { continue; }
    if (st.isSymbolicLink()) plan.push({ kind: "link", path: p, target: fs.readlinkSync(p) });
    else if (st.isDirectory()) { plan.push({ kind: "dir", path: p, base: true }); roots.push(p); }
  }
  const ro = SANDBOX_ETC.concat([installRoot(bin)], extra);
  for (const p of ro) {
    if (!path.isAbsolute(p) || roots.some(r => under(p, r)) || plan.some(e => e.path === p)) continue;
    if (dataDir && (under(p, dataDir) || under(realOr(p), realOr(dataDir)))) continue; // nothing inside the data directory
    if (["/tmp", "/proc", "/dev"].some(s => under(s, p))) continue; // never / or /tmp itself (soffice needs a writable /tmp for its pipe)
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (st.isDirectory()) { plan.push({ kind: "dir", path: p }); roots.push(p); } else if (st.isFile()) plan.push({ kind: "file", path: p });
  }
  // the data directory (and its real path) must never be readable, even when an operator keeps it under /usr or /opt
  for (const d of new Set([dataDir, dataDir && realOr(dataDir)].filter(Boolean))) if (roots.some(r => under(d, r))) plan.push({ kind: "mask", path: d });
  return plan;
}
/** bwrap command line for one run. */
function bwrapArgs(plan, work, bin, args) {
  const a = ["--unshare-all", "--die-with-parent", "--cap-drop", "ALL"];
  for (const e of plan) if (e.kind === "link") a.push("--symlink", e.target, e.path); else if (e.kind === "dir" && e.base) a.push("--ro-bind", e.path, e.path);
  a.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"); // before the other binds: one of them may live under /tmp
  for (const e of plan) if ((e.kind === "dir" && !e.base) || e.kind === "file") a.push("--ro-bind", e.path, e.path);
  for (const e of plan) if (e.kind === "mask") a.push("--tmpfs", e.path);
  a.push("--bind", work, work, "--chdir", work, "--", bin, ...args);
  return a;
}
/* unshare: a new mount, network and PID namespace (and a user namespace when the server is not root); the script mounts an
   empty tmpfs root inside the run directory, binds the plan into it read-only, the run directory read-write, then chroots
   and drops into the run directory. Every path is an argument, never part of the script text. */
const UNSHARE_SCRIPT = [
  "set -eu", 'PATH="$PATH:/usr/sbin:/sbin"', 'R=$1; shift', 'mount -t tmpfs -o mode=0755 trellis-root "$R"',
  'mkdir -p "$R/proc" "$R/dev" "$R/tmp"', 'mount -t proc proc "$R/proc"', 'mount -t tmpfs -o mode=1777 tmp "$R/tmp"',
  'mount -t tmpfs -o mode=0755 dev "$R/dev"', 'for d in null zero full random urandom tty; do : > "$R/dev/$d"; mount --bind "/dev/$d" "$R/dev/$d"; done',
  'mkdir -p "$R/dev/shm" "$R/dev/pts"; mount -t tmpfs -o mode=1777 shm "$R/dev/shm"; ln -s /proc/self/fd "$R/dev/fd"',
  'while [ "$1" != "--" ]; do k=$1; p=$2; shift 2; case "$k" in',
  '  link) mkdir -p "$R$(dirname "$p")"; ln -s "$(readlink "$p")" "$R$p";;',
  '  dir) mkdir -p "$R$p"; mount --bind "$p" "$R$p"; mount -o remount,bind,ro "$R$p";;',
  '  file) mkdir -p "$R$(dirname "$p")"; : > "$R$p"; mount --bind "$p" "$R$p"; mount -o remount,bind,ro "$R$p";;',
  '  mask) mount -t tmpfs -o mode=0700,size=64k trellis-mask "$R$p";;',
  '  work) mkdir -p "$R$p"; mount --bind "$p" "$R$p"; W=$p;;',
  "esac; done; shift",
  'exec chroot "$R" /bin/sh -c \'cd -- "$1" && shift && exec "$@"\' sh "$W" "$@"',
].join("\n");
function unshareArgs(plan, work, bin, args) {
  const a = ["--mount", "--net", "--pid", "--fork", "--kill-child", "--propagation", "private"];
  if (typeof process.getuid === "function" && process.getuid() !== 0) a.push("--user", "--map-root-user");
  a.push("--", "/bin/sh", "-c", UNSHARE_SCRIPT, "sh", path.join(work, "root"));
  for (const e of plan) a.push(e.kind, e.path);
  a.push("work", work, "--", bin, ...args);
  return a;
}
const SANDBOXES = { bwrap: { tool: "bwrap", args: bwrapArgs }, unshare: { tool: "unshare", args: unshareArgs } };
/** The sandbox wrapper for a run: {cmd, args} (cmd = bin itself when there is none). Pure; exported for the tests. */
function sandboxCommand(sb, plan, work, bin, args) {
  if (!sb) return { cmd: bin, args };
  return { cmd: sb.path, args: SANDBOXES[sb.kind].args(plan, work, bin, args) };
}
function findTool(name, env) {
  const dirs = String(env.PATH || "").split(path.delimiter).filter(d => path.isAbsolute(d)).concat(["/usr/bin", "/bin", "/usr/sbin", "/sbin", "/usr/local/bin"]);
  for (const d of dirs) { const p = path.join(d, name); if (executable(p)) return p; }
  return "";
}
/** Start-up detection: the first sandbox (auto: bwrap, then unshare) that runs `true` with this plan, and then
    `soffice --version` when `bin` is given (a LibreOffice that needs paths outside the plan is reported, not used). */
function detectSandbox(mode, plan, tmpRoot, env, spawnSyncFn, bin = "", logger = null) {
  if (process.platform !== "linux" || /^(off|none|0|false|no)$/i.test(mode)) return null;
  const kinds = mode === "auto" || !mode ? ["bwrap", "unshare"] : SANDBOXES[mode] ? [mode] : [];
  const tru = ["/usr/bin/true", "/bin/true"].find(executable);
  if (!tru) return null;
  for (const kind of kinds) {
    const tool = findTool(SANDBOXES[kind].tool, env); if (!tool) continue;
    let work = "";
    try {
      work = fs.mkdtempSync(path.join(tmpRoot, PREFIX + "probe-"));
      if (kind === "unshare") fs.mkdirSync(path.join(work, "root"));
      const sb = { kind, path: tool }, c = sandboxCommand(sb, plan, work, tru, []);
      const r = spawnSyncFn(c.cmd, c.args, { cwd: work, env: { PATH: "/usr/bin:/bin" }, stdio: ["ignore", "ignore", "pipe"], timeout: 10000 });
      if (r.status !== 0) continue;
      if (bin) {
        const v = sandboxCommand(sb, plan, work, bin, ["--headless", "--version"]);
        const rv = spawnSyncFn(v.cmd, v.args, { cwd: work, env: { PATH: [path.dirname(bin), "/usr/bin", "/bin"].join(path.delimiter), HOME: work, TMPDIR: work, LANG: "C.UTF-8", SAL_USE_VCLPLUGIN: "svp" }, stdio: ["ignore", "ignore", "pipe"], timeout: 30000 });
        if (rv.status !== 0) { if (logger) logger.warn(`document conversion: LibreOffice does not start inside the ${kind} sandbox (add the paths it needs with TRELLIS_SYNC_CONVERT_SANDBOX_BIND)`, { err: String(rv.stderr || rv.error || "").slice(0, 300) }); continue; }
      }
      return sb;
    } catch { /* not usable */ } finally { if (work) try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* raced */ } }
  }
  return null;
}

function createConverter(config, opts = {}) {
  const logger = opts.logger || { warn() {}, info() {}, error() {} };
  const spawnFn = opts.spawn || nodeSpawn;
  let bin = Odf && Doc ? resolveSoffice(config.libreoffice, opts.env || process.env) : "";
  if (config.libreoffice && !/^(off|0|false|no)$/i.test(config.libreoffice) && !bin) logger.warn("document conversion is off: soffice not found or not executable", { setting: String(config.libreoffice).slice(0, 200), vendored: !!Odf });
  const tmpRoot = path.resolve(config.convertTmpDir || os.tmpdir());
  const maxBytes = config.convertMaxBytes || 20 * 1024 * 1024, maxOutput = config.convertMaxOutputBytes || 100 * 1024 * 1024;
  const timeoutMs = config.convertTimeoutMs || 60000, limit = Math.max(1, config.convertConcurrency || 2), queueMax = config.convertQueue == null ? 8 : config.convertQueue;
  // stale run directories (a crash or a kill -9 of the server): removed at start
  if (bin) { try { for (const n of fs.readdirSync(tmpRoot)) if (n.startsWith(PREFIX)) { const f = path.join(tmpRoot, n); try { if (Date.now() - fs.statSync(f).mtimeMs > 3600000) fs.rmSync(f, { recursive: true, force: true }); } catch { /* raced */ } } } catch { /* no tmp dir */ } }
  // the sandbox, detected once at start-up (opts.sandbox / opts.spawnSync are test seams)
  let sandbox = null, plan = [];
  const sbMode = String(config.convertSandbox == null ? "auto" : config.convertSandbox).toLowerCase();
  if (bin) {
    plan = sandboxPlan({ bin, extra: config.convertSandboxBind || [], dataDir: config.dataDir ? path.resolve(config.dataDir) : "" });
    try { fs.mkdirSync(tmpRoot, { recursive: true }); } catch { /* the probe reports it */ }
    sandbox = opts.sandbox !== undefined ? opts.sandbox : detectSandbox(sbMode, plan, tmpRoot, opts.env || process.env, opts.spawnSync || nodeSpawnSync, bin, logger);
    if (sandbox) logger.info("document conversion: soffice runs in a " + sandbox.kind + " sandbox", { tool: sandbox.path });
    else if (config.convertSandboxRequired) {
      logger.error("document conversion is off: TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED is set but no sandbox works here (install bubblewrap, or allow user namespaces)", { mode: sbMode });
      bin = "";
    } else logger.warn(/^(off|none|0|false|no)$/.test(sbMode) ? "document conversion: soffice runs without a filesystem sandbox (TRELLIS_SYNC_CONVERT_SANDBOX=off)"
      : "document conversion: no filesystem sandbox works here (install bubblewrap); soffice can read every file the server can and reach the network. TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED=1 refuses to convert without one", { mode: sbMode });
  }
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
        if (sandbox && sandbox.kind === "unshare") fs.mkdirSync(path.join(work, "root"), { mode: 0o700 });
        const c = sandboxCommand(sandbox, plan, work, bin, args);
        try { child = spawnFn(c.cmd, c.args, { cwd: work, env, stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32", windowsHide: true, shell: false }); }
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
    enabled: !!bin, bin, stats, sandbox: sandbox ? sandbox.kind : "",
    /** GET /v1/convert: what the app may offer ("PDF via LibreOffice" …). */
    info() { return bin ? { available: true, formats: FORMATS, maxBytes } : { available: false }; },
    /** POST /v1/convert body + target → {bytes, type, ext}. Throws HttpError. */
    async convert(buf, to) {
      if (!bin) throw new HttpError(404, "document conversion is not enabled on this server");
      to = String(to || "").toLowerCase();
      if (!OUT_MIME[to]) throw bad("`to` must be pdf, docx, xlsx or pptx");
      if (!Buffer.isBuffer(buf) || buf.length > maxBytes) throw new HttpError(413, "the document is too large to convert", { limitBytes: maxBytes });
      let cleaned;
      try {
        if (opts.testRawInput) { const ents = readOdfZip(buf); cleaned = { kind: Odf.kindOf(Buffer.from(ents[0].data).toString("utf8")), files: ents }; } // tests of the layers behind the sanitiser only
        else cleaned = Odf.clean(readOdfZip(buf));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        if (e && e.code === "odf_unsafe") throw bad(/DTD|entit/i.test(e.message) ? "the document declares a DTD or entities, so it is not converted" : `${e.message}, so it is not converted`, 415);
        throw bad(e && e.code === "odf_invalid" ? e.message : "not an OpenDocument file", 415);
      }
      if (!TARGETS[cleaned.kind][to]) throw bad(`a ${cleaned.kind === "odt" ? "text document" : cleaned.kind === "ods" ? "spreadsheet" : "presentation"} can't be converted to ${to}`);
      const bytes = Buffer.from(Doc.zip(cleaned.files));
      await acquire();
      try { return { bytes: await run(bytes, cleaned.kind, to), type: OUT_MIME[to], ext: to }; } finally { release(); }
    },
  };
}

module.exports = { createConverter, resolveSoffice, readOdfZip, REGISTRY, TARGETS, FORMATS, OUT_MIME, sandboxPlan, sandboxCommand, detectSandbox, UNSHARE_SCRIPT };
