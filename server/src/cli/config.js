"use strict";
/**
 * Configuration and local state of the `trellis` command-line client.
 *
 * Directory: $TRELLIS_CONFIG_DIR, else $XDG_CONFIG_HOME/trellis, else ~/.config/trellis (created with mode 0700).
 *   config.json        {url, token, insecureHttp?, deviceId, encKey?: {salt, iterations | kdf, key}}  — mode 0600, enforced:
 *                      a file other users can read (any group / other permission bit) is refused, never read.
 *   state.json         working set (short ids), undo journal, started tasks, the active context, the encrypted-mode replay
 *                      counters — mode 0600.
 *   trellisrc          settings and aliases (src/cli/rc.js), Taskwarrior style — mode 0600 when the client writes it.
 *   pins.json          the pinned identity key of each server address ({<base>: {kid, publicKey, pinnedAt}}; src/cli/http.js;
 *                      docs/SECURITY-MODEL.md 5h) — mode 0600.
 * Every write goes to a temporary file (mode 0600) that is renamed over the target.
 * The token and passphrase never come from argv: login reads the token from a no-echo prompt on the terminal (or one line of
 * standard input when it is not a terminal); the passphrase comes from a no-echo prompt or TRELLIS_PASSPHRASE.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { safeJsonParse } = require("../security");

class CliError extends Error {
  constructor(message, code = 1) { super(message); this.exitCode = code; }
}

function configDir(env) {
  if (env.TRELLIS_CONFIG_DIR) return path.resolve(env.TRELLIS_CONFIG_DIR);
  const base = env.XDG_CONFIG_HOME ? path.resolve(env.XDG_CONFIG_HOME) : path.join(env.HOME || os.homedir(), ".config");
  return path.join(base, "trellis");
}
const checkPerms = process.platform !== "win32";

/** Read a JSON file of the config dir; null when it doesn't exist. Refuses (CliError) a file other users may read. */
function readPrivate(file, { what = "file" } = {}) {
  let st;
  try { st = fs.statSync(file); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  if (!st.isFile()) throw new CliError(`${file} is not a regular file`);
  if (checkPerms && (st.mode & 0o077)) {
    throw new CliError(`refusing to read ${file}: its mode is ${(st.mode & 0o777).toString(8).padStart(4, "0")}, so other users can read it. The ${what} holds secrets; run \`chmod 600 ${file}\` (and change your token if others may have read it).`, 2);
  }
  if (checkPerms && typeof process.getuid === "function" && st.uid !== process.getuid()) throw new CliError(`refusing to read ${file}: it belongs to another user`, 2);
  if (st.size > 4 * 1024 * 1024) throw new CliError(`${file} is too large`);
  try { const v = safeJsonParse(fs.readFileSync(file, "utf8"), { maxDepth: 32 }); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  catch { throw new CliError(`${file} is not valid JSON`); }
}
/** Write text to a file of the config dir: a 0600 temporary file renamed over the target (the rc file, JSON files). */
function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fd = fs.openSync(tmp, "wx", 0o600);
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (checkPerms) fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}
const writePrivate = (file, value) => writeText(file, JSON.stringify(value, null, 2) + "\n");

function createConfig(env) {
  const dir = configDir(env);
  const cfgFile = path.join(dir, "config.json"), stateFile = path.join(dir, "state.json");
  let cfg = null, state = null;
  const api = {
    dir, file: cfgFile, stateFile,
    load() { if (!cfg) cfg = readPrivate(cfgFile, { what: "config" }) || {}; return cfg; },
    save(next) { cfg = Object.assign({}, next); writePrivate(cfgFile, cfg); return cfg; },
    /** This client's device id in sealed snapshots: kept in config.json, or in state.json when only the environment configures it. */
    deviceId() {
      const c = fs.existsSync(cfgFile) ? api.load() : null;
      if (c && c.deviceId) return c.deviceId;
      const s = api.state();
      const id = s.deviceId || "cli-" + crypto.randomBytes(5).toString("hex");
      if (c) { c.deviceId = id; api.save(c); } else if (!s.deviceId) { s.deviceId = id; api.saveState(); }
      return id;
    },
    state() { if (!state) state = readPrivate(stateFile, { what: "state file" }) || {}; return state; },
    /** The pinned server keys: {get(base), set(base, pin)} over pins.json. */
    pins() {
      const file = path.join(dir, "pins.json");
      return { get: base => { const all = readPrivate(file, { what: "pins file" }) || {}; const v = Object.hasOwn(all, base) ? all[base] : null; return v && typeof v === "object" ? v : null; },
        set: (base, v) => { const all = readPrivate(file, { what: "pins file" }) || {}; all[base] = v; writePrivate(file, all); } };
    },
    saveState() { if (state) writePrivate(stateFile, state); },
  };
  return api;
}

/* ---------- no-echo prompt ---------- */
/**
 * Ask for a secret. On a terminal, raw mode is on while typing (nothing echoes; backspace works; Ctrl-C / Ctrl-D cancel) and
 * the prompt goes to stderr. Without a terminal, one line of the input stream is read (so `printf %s "$T" | trellis login URL`
 * works without the token in argv or the environment). Resolves the secret (never logged).
 */
function promptSecret(question, { input = process.stdin, output = process.stderr } = {}) {
  return new Promise((resolve, reject) => {
    let buf = "";
    const tty = !!input.isTTY && typeof input.setRawMode === "function";
    output.write(question);
    const done = (err, val) => {
      input.removeListener("data", onData); input.removeListener("end", onEnd);
      if (tty) { try { input.setRawMode(false); } catch { /* closed */ } }
      if (typeof input.pause === "function") input.pause();
      if (tty) output.write("\n");
      if (err) reject(err); else resolve(val);
    };
    const onEnd = () => done(null, buf.replace(/\r?\n$/, ""));
    const onData = chunk => {
      const s = chunk.toString("utf8");
      for (const ch of s) {
        if (ch === "\u0003" || (ch === "\u0004" && tty && !buf)) return done(new CliError("cancelled", 130));
        if (ch === "\r" || ch === "\n") return done(null, buf);
        if (ch === "\u007f" || ch === "\b") { buf = Array.from(buf).slice(0, -1).join(""); continue; }
        if (ch === "\u0015") { buf = ""; continue; } // Ctrl-U
        if (ch < " ") continue;
        buf += ch;
        if (buf.length > 4096) return done(new CliError("input too long"));
      }
    };
    if (tty) input.setRawMode(true);
    input.on("data", onData); input.on("end", onEnd);
    if (typeof input.resume === "function") input.resume();
  });
}

module.exports = { CliError, configDir, readPrivate, writePrivate, writeText, createConfig, promptSecret };
