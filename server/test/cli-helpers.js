"use strict";
// Shared by the command-line client's suites (cli.test.js, cli-encrypted.test.js, cli-tui.test.js).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { main } = require("../src/cli");

/** A fresh config dir (mode 0700) for one test. */
const tmpConfig = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-cli-test-"));

/**
 * Run `trellis argv…` in-process against a test server. Returns {code, out, err}.
 * o: env (merged over TRELLIS_URL / TRELLIS_TOKEN / TRELLIS_CONFIG_DIR), stdin (a string: piped input), tty (stdout and
 * stdin are terminals), columns, rows, fetchImpl, now (a Date), editor (async file => void).
 */
async function runCli(h, argv, o = {}) {
  let out = "", err = "";
  const stdout = { write: s => { out += s; return true; }, isTTY: !!o.tty, columns: o.columns || 80, rows: o.rows || 24 };
  const stdin = fakeStdin(o.stdin, !!o.ttyIn);
  const env = Object.assign({ TRELLIS_CONFIG_DIR: o.config || tmpConfig() }, h ? { TRELLIS_URL: h.base, TRELLIS_TOKEN: o.token || require("./helpers").TOKEN_A } : {}, o.env || {});
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const io = { stdout, stderr: { write: s => { err += s; return true; } }, stdin, env };
  if (o.fetchImpl) io.fetchImpl = o.fetchImpl;
  if (o.now) io.now = () => o.now;
  if (o.editor) io.editor = o.editor;
  const code = await main(argv, io);
  return { code, out, err };
}
/** Standard input: piped text (not a terminal) or a terminal that types `text` once a listener is attached. */
function fakeStdin(text, tty) {
  const e = new EventEmitter();
  e.isTTY = tty;
  e.raw = [];
  if (tty) e.setRawMode = v => { e.raw.push(v); return e; };
  e.resume = () => { if (text != null && !e.sent) { e.sent = true; setImmediate(() => { e.emit("data", Buffer.from(text)); if (!tty) e.emit("end"); }); } return e; };
  e.pause = () => e;
  return e;
}

/** A fake terminal pair for the TUI: keys go in with type(), frames come out in a screen buffer. */
function fakeTty({ columns = 80, rows = 20 } = {}) {
  const input = new EventEmitter();
  input.isTTY = true; input.raw = [];
  input.setRawMode = v => { input.raw.push(v); return input; };
  input.resume = () => input; input.pause = () => input;
  const output = new EventEmitter();
  output.isTTY = true; output.columns = columns; output.rows = rows; output.chunks = [];
  output.write = s => { output.chunks.push(s); return true; };
  output.raw = () => output.chunks.join("");
  /** The screen as text lines, by replaying the cursor-positioned writes of the last frame. */
  output.screen = () => {
    const raw = output.raw();
    const last = raw.lastIndexOf("\x1b[1;1H");
    const frame = last >= 0 ? raw.slice(last) : raw;
    const lines = [];
    const re = /\x1b\[(\d+);1H([\s\S]*?)(?=\x1b\[\d+;1H|$)/g; let m;
    while ((m = re.exec(frame))) lines[+m[1] - 1] = m[2].replace(/\x1b\[K|\x1b\[J/g, "");
    return lines.map(l => (l || "").replace(/\x1b\[[0-9;]*m/g, ""));
  };
  const type = s => input.emit("data", Buffer.from(s));
  return { input, output, type };
}
const settle = (ms = 30) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error("timed out waiting"); await settle(15); } }

module.exports = { runCli, tmpConfig, fakeStdin, fakeTty, settle, until };
