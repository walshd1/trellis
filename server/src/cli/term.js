"use strict";
/**
 * Terminal helpers for the `trellis` command-line client (src/cli.js): untrusted-text cleaning, display width, colours and
 * aligned tables sized to the terminal.
 *
 * Task titles, notes, project names and tags come from the sync server (other devices, captures, e-mail in, webhooks), so
 * they are untrusted: clean() removes every escape sequence (CSI, OSC, DCS, APC, PM, SOS, single-character ESC forms) and
 * every C0 / C1 control character and bidirectional override before anything is written to the terminal. A title can
 * therefore never move the cursor, change the window title, set colours, write to the clipboard (OSC 52) or hide text.
 */

// ESC-introduced sequences: CSI (ESC [ … final), OSC / DCS / SOS / PM / APC (… BEL or ST), two-character ESC forms
const ESC_SEQ = /\x1b(?:\[[0-?]*[ -/]*[@-~]?|[\]PX^_][\s\S]*?(?:\x07|\x1b\\|$)|[ -/]*[0-~]?)/g;
// 8-bit forms: CSI (0x9b), OSC / DCS / SOS / PM / APC (0x9d 0x90 0x98 0x9e 0x9f) up to ST (0x9c) or BEL
const C1_SEQ = /\u009b[0-?]*[ -/]*[@-~]?|[\u009d\u0090\u0098\u009e\u009f][\s\S]*?(?:\u0007|\u009c|$)/g; // eslint-disable-line regexp/no-super-linear-move -- always matches: to its end or the end of the text
// every remaining control character (C0 except tab / newline, DEL, C1), bidi embeddings / overrides / isolates, line separators
const CTRL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029\ufeff]/g;

/** Untrusted text → safe for a terminal. opts.multiline keeps newlines (tabs become spaces); otherwise every line break and
 *  tab becomes a space. */
function clean(s, { multiline = false } = {}) {
  let v = String(s == null ? "" : s).replace(ESC_SEQ, "").replace(C1_SEQ, "").replace(/\r\n?/g, "\n");
  v = v.replace(/\t/g, " ").replace(CTRL, "");
  return multiline ? v : v.replace(/\n+/g, " ");
}

/* ---------- display width (East Asian wide / fullwidth = 2, combining marks and zero-width = 0) ---------- */
const WIDE = [[0x1100, 0x115f], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1f64f], [0x1f900, 0x1f9ff], [0x20000, 0x3fffd]];
function cpWidth(cp) {
  if (cp === 0x200b || cp === 0x200c || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if ((cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x20d0 && cp <= 0x20ff)) return 0;
  for (const [a, b] of WIDE) if (cp >= a && cp <= b) return 2;
  return 1;
}
const SGR = /\x1b\[[0-9;]*m/g;
/** Columns a string takes (our own colour codes are skipped). */
function width(s) { let w = 0; for (const ch of String(s).replace(SGR, "")) w += cpWidth(ch.codePointAt(0)); return w; }
/** Cut plain text (no escape codes) to at most n columns, with "…" when cut. */
function truncate(s, n) {
  s = String(s);
  if (n <= 0) return "";
  if (width(s) <= n) return s;
  let out = "", w = 0;
  for (const ch of s) { const cw = cpWidth(ch.codePointAt(0)); if (w + cw > n - 1) break; out += ch; w += cw; }
  return out + "…";
}
const pad = (s, n, right = false) => { const gap = Math.max(0, n - width(s)); return right ? " ".repeat(gap) + s : s + " ".repeat(gap); };
/** Word-wrap plain text to n columns (long words are cut). */
function wrap(s, n) {
  const out = [];
  for (const para of String(s).split("\n")) {
    if (width(para) <= n) { out.push(para); continue; }
    let line = "";
    for (const word of para.split(/ +/)) {
      let w = word;
      while (width(w) > n) { if (line) { out.push(line); line = ""; } const cut = truncate(w, n + 1).slice(0, -1) || w.slice(0, 1); out.push(cut); w = w.slice(cut.length); }
      if (!line) line = w; else if (width(line) + 1 + width(w) <= n) line += " " + w; else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/* ---------- colours ---------- */
const CODES = { bold: "1", dim: "2", underline: "4", inverse: "7", red: "31", green: "32", yellow: "33", blue: "34", magenta: "35", cyan: "36", gray: "90", bgred: "41" };
/** Whether to colour: --color / --no-color win, then NO_COLOR (any value), TERM=dumb, and whether the stream is a TTY. */
function colorOn(stream, env, flag) {
  if (flag === true) return true;
  if (flag === false) return false;
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.TERM === "dumb") return false;
  return !!(stream && stream.isTTY);
}
function painter(on) {
  const p = (style, s) => (on && style ? `\x1b[${style.split(/\s+/).map(k => CODES[k]).filter(Boolean).join(";")}m${s}\x1b[0m` : String(s));
  p.on = on;
  return p;
}

/**
 * An aligned table. cols: [{key, label, right?, min?, flex?, drop?}] — drop: the order in which columns go when the terminal is
 * too narrow (higher drops first; 0 = never); flex: the column that shrinks (truncated with "…"). rows: [{cells: {key: text},
 * style?: painter style for the row, cellStyle?: {key: style}}]. Cell text must already be cleaned.
 */
function table(cols, rows, { width: maxW = 0, paint = painter(false), header = true } = {}) {
  let use = cols.slice();
  const natural = c => Math.max(header ? width(c.label) : 0, ...rows.map(r => width(r.cells[c.key] == null ? "" : r.cells[c.key])));
  const total = list => list.reduce((n, c) => n + c.w, 0) + Math.max(0, list.length - 1);
  use.forEach(c => { c.w = natural(c); });
  use = use.filter(c => c.w > 0 || c.keep);
  if (maxW > 0) {
    const flex = use.find(c => c.flex);
    const flexMin = c => Math.min(c.w, c.min || 12);
    // drop optional columns (highest drop first) while even the shrunk flexible column can't fit
    const droppable = use.filter(c => c.drop).sort((a, b) => b.drop - a.drop);
    while (droppable.length && total(use.map(c => (c === flex ? Object.assign({}, c, { w: flexMin(c) }) : c))) > maxW) { const d = droppable.shift(); use = use.filter(c => c !== d); }
    if (flex && total(use) > maxW) flex.w = Math.max(1, flex.w - (total(use) - maxW));
  }
  const line = (cells, styleOf) => use.map((c, i) => { const raw = truncate(cells[c.key] == null ? "" : String(cells[c.key]), c.w); const txt = i === use.length - 1 && !c.right ? raw : pad(raw, c.w, c.right); const st = styleOf ? styleOf(c) : null; return st ? paint(st, txt) : txt; }).join(" ").trimEnd();
  const out = [];
  if (header) out.push(paint("underline", use.map((c, i) => (i === use.length - 1 && !c.right ? c.label : pad(c.label, c.w, c.right))).join(" ")));
  for (const r of rows) out.push(line(r.cells, c => (r.cellStyle && r.cellStyle[c.key]) || r.style || null));
  return out;
}

module.exports = { clean, width, truncate, pad, wrap, colorOn, painter, table, cpWidth };
