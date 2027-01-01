"use strict";
/**
 * `trellis tui`: a full-screen task view in the manner of taskwarrior-tui, written with plain ANSI escapes (no curses, no
 * dependencies). Alternate screen buffer, hidden cursor, raw-mode keyboard; redraws on resize; the terminal is restored on
 * quit, on Ctrl-C / SIGINT / SIGTERM / SIGHUP, on an uncaught error and at process exit.
 *
 * Keys: the KEYS table below (it also makes the help overlay and the footer hint); Esc closes a pane or prompt.
 * Every change goes through the command-line client's own commands (src/cli.js runCommand), so it lands in the same
 * working set and undo journal. Task text is cleaned (src/cli/term.js clean) before it reaches the screen.
 *
 * renderFrame(state, {cols, rows, paint}) is pure: the tests render frames into a buffer and read them.
 */
const term = require("./term");
const M = require("./model");

/** The list view's keys, in help order. One table feeds the help overlay (HELP_LINES), the footer hint (FOOT) and the
 * dispatcher's read-only refusal (write: true), so a new key is added once. keys: the names keysOf yields; show: how help
 * writes them (default the first key); foot: the footer's word for it. */
const KEYS = [
  { keys: ["j", "down", "k", "up"], show: "j / k, ↓ / ↑", help: "move down / up" },
  { keys: ["g", "home", "G", "end"], show: "g / G", help: "first / last task" },
  { keys: ["pgdn", "pgup"], show: "PgDn / PgUp", help: "page down / up" },
  { keys: ["enter"], show: "Enter", help: "show / hide the details pane", foot: "details" },
  { keys: ["J", "K"], show: "J / K", help: "scroll the details pane" },
  { keys: ["/"], help: "filter (the trellis filter language)", foot: "filter" },
  { keys: ["r"], help: "switch report (next, list, all, …)", foot: "reports" },
  { keys: ["a"], help: "add a task (quick add + modifications)", foot: "add", write: true },
  { keys: ["d"], help: "mark done", foot: "done", write: true },
  { keys: ["x"], help: "delete (asks first)", write: true },
  { keys: ["s"], help: "start / stop", foot: "start/stop", write: true },
  { keys: ["m"], help: "modify (project:… +tag due:…)", foot: "modify", write: true },
  { keys: ["A"], help: "annotate", write: true },
  { keys: ["e"], help: "edit in $EDITOR", foot: "edit", write: true },
  { keys: ["U"], help: "undo the last change", write: true },
  { keys: ["u"], help: "refresh from the server" },
  { keys: ["?"], help: "this help", foot: "help" },
  { keys: ["q"], help: "quit", foot: "quit" },
];
const keyOf = k => KEYS.find(e => e.keys.includes(k));
const HELP_LINES = KEYS.map(e => (e.show || e.keys[0]).padEnd(16) + e.help);
const FOOT = ["q", "?", "/", "enter", "a", "d", "m", "e", "s", "r"].map(k => `${keyOf(k).show || k} ${keyOf(k).foot}`).join("  ");
const WRITE_KEYS = new Set(KEYS.filter(e => e.write).flatMap(e => e.keys));
const PROMPTS = { filter: "Filter: ", add: "Add: ", modify: "Modify: ", annotate: "Annotate: ", confirm: "" };

/* ---------- rendering (pure) ---------- */
const SEL = s => `\x1b[7m${s}\x1b[0m`; // selection: reverse video (an attribute, not a colour: kept with NO_COLOR)
const plain = s => String(s).replace(/\x1b\[[0-9;]*m/g, "");
function fit(s, cols) { const p = plain(s); return term.width(p) > cols ? term.truncate(p, cols) : s; }

function renderFrame(st, { cols = 80, rows = 24, paint = term.painter(false) } = {}) {
  cols = Math.max(20, cols); rows = Math.max(6, rows);
  const lines = [];
  const R = M.REPORTS[st.report] || M.REPORTS.next;
  const count = st.loading && !st.rows.length ? "loading…" : `${st.rows.length} task${st.rows.length === 1 ? "" : "s"}`;
  const head = ` trellis · ${R.title}${st.filter ? " · " + term.clean(st.filter) : ""} · ${count}${st.readOnly ? " · read-only" : ""}`;
  lines.push(SEL(term.pad(term.truncate(head, cols), cols)));
  const footer = 2; // status line + key / input line
  let bodyRows = rows - 1 - footer;
  let detailRows = 0;
  if (st.detail && st.rows.length) { detailRows = Math.max(3, Math.floor(bodyRows / 2)); bodyRows -= detailRows; }
  // list
  const listRows = Math.max(1, bodyRows - 1); // minus the table header
  if (st.sel >= st.rows.length) st.sel = Math.max(0, st.rows.length - 1);
  if (st.sel < st.top) st.top = st.sel;
  if (st.sel >= st.top + listRows) st.top = st.sel - listRows + 1;
  const slice = st.rows.slice(st.top, st.top + listRows);
  if (!st.rows.length) {
    lines.push(""); lines.push(st.loading ? "  Loading…" : "  No matches." + (st.filter ? " (press / to change the filter)" : ""));
    while (lines.length < 1 + bodyRows) lines.push("");
  } else {
    const table = st.renderTable(slice, cols);
    lines.push(fit(table[0], cols));
    slice.forEach((t, i) => { const l = table[i + 1] || ""; lines.push(st.top + i === st.sel ? SEL(term.pad(term.truncate(plain(l), cols), cols)) : fit(l, cols)); });
    while (lines.length < 1 + bodyRows) lines.push("");
  }
  // details pane
  if (detailRows) {
    lines.push(paint("dim", "─".repeat(cols)));
    const info = st.renderInfo(st.rows[st.sel], cols);
    const scroll = Math.min(st.detailTop || 0, Math.max(0, info.length - (detailRows - 1)));
    info.slice(scroll, scroll + detailRows - 1).forEach(l => lines.push(fit(l, cols)));
    while (lines.length < 1 + bodyRows + detailRows) lines.push("");
  }
  // status + key line
  lines.push(st.msg ? fit(st.msgErr ? paint("red", term.clean(st.msg)) : term.clean(st.msg), cols) : "");
  if (st.mode && st.mode !== "help" && st.mode !== "reports") {
    const label = st.mode === "confirm" ? st.confirmText : PROMPTS[st.mode];
    const shown = label + term.clean(st.input);
    lines.push(term.width(shown) >= cols ? "…" + term.truncate(shown, cols - 1).slice(-(cols - 2)) : shown);
  } else lines.push(paint("dim", term.truncate(FOOT, cols)));
  // overlays
  if (st.mode === "help") overlay(lines, "Keys", HELP_LINES, cols, rows);
  if (st.mode === "reports") overlay(lines, "Reports", M.REPORT_NAMES.map((n, i) => `${i === st.reportSel ? "›" : " "} ${i + 1}  ${n.padEnd(10)} ${M.REPORTS[n].about}`), cols, rows);
  return lines.slice(0, rows);
}
function overlay(lines, title, body, cols, rows) {
  const w = Math.min(cols - 2, Math.max(...body.map(l => term.width(l))) + 4, 90);
  const h = Math.min(rows - 2, body.length + 2);
  const top = Math.max(0, Math.floor((rows - h) / 2)), left = Math.max(0, Math.floor((cols - w) / 2));
  const box = ["┌─ " + title + " " + "─".repeat(Math.max(0, w - 5 - term.width(title))) + "┐"];
  body.slice(0, h - 2).forEach(l => box.push("│ " + term.pad(term.truncate(l, w - 4), w - 4) + " │"));
  box.push("└" + "─".repeat(w - 2) + "┘");
  box.forEach((b, i) => { if (top + i < lines.length) lines[top + i] = " ".repeat(left) + b; });
}

/* ---------- keys ---------- */
/** Split raw input into key names: "up", "down", "pgup", "pgdn", "home", "end", "enter", "esc", "backspace", "ctrl-c" … or the character. */
const SEQ = { "[A": "up", "[B": "down", "[C": "right", "[D": "left", OA: "up", OB: "down", OC: "right", OD: "left", "[5~": "pgup", "[6~": "pgdn", "[H": "home", "[F": "end", "[1~": "home", "[4~": "end", OH: "home", OF: "end", "[3~": "delete" };
const CTRL = { "\r": "enter", "\n": "enter", "\x7f": "backspace", "\b": "backspace", "\x03": "ctrl-c", "\x04": "ctrl-d", "\x15": "ctrl-u", "\x06": "pgdn", "\x02": "pgup", "\x0c": "ctrl-l", "\t": "tab" };
function keysOf(data) {
  const s = data.toString("utf8"); const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\x1b") {
      const m = /^\x1b(\[[0-9;]*[A-Za-z~]|O[A-Z])/.exec(s.slice(i));
      if (m) { out.push(SEQ[m[1]] || "unknown"); i += m[0].length - 1; } else out.push("esc");
      continue;
    }
    if (Object.hasOwn(CTRL, c)) out.push(CTRL[c]);
    else if (c >= " ") out.push(c);
  }
  return out;
}

/* ---------- what the keys do ---------- */
/* Every handler takes the running UI (ui, in runTui) and changes ui.st. It returns nothing when the screen is to be drawn
   again, and something (the promise of a load or a command, or true) when that has been or will be done. */
const selected = ({ st }) => st.rows[st.sel];
/** One row further (the details pane starts at its top again). */
const down = ({ st }) => { st.sel = Math.min(st.rows.length - 1, st.sel + 1); st.detailTop = 0; };
const up = ({ st }) => { st.sel = Math.max(0, st.sel - 1); st.detailTop = 0; };
const first = ({ st }) => { st.sel = 0; };
const last = ({ st }) => { st.sel = Math.max(0, st.rows.length - 1); };
/** Ask for a line of text; what it is for is the mode (PROMPTS, SUBMIT). */
const prompt = (st, mode, input = "") => { st.mode = mode; st.input = input; };
const promptForTask = mode => ui => { if (selected(ui)) prompt(ui.st, mode); };
const quitKey = ui => { ui.quit(0); return true; };
const refresh = ui => { ui.say(""); return ui.load(true); };
function askDelete(ui) {
  const t = selected(ui); if (!t) return;
  ui.st.mode = "confirm"; ui.st.confirmText = `Delete '${term.truncate(term.clean(t.title || ""), 40)}'? (y/n) `;
}
function startStop(ui) {
  const t = selected(ui); if (!t) return undefined;
  return ui.act(Object.hasOwn(ui.cli.stateFor(ui.ctx).active, t.id) ? "stop" : "start");
}
/** The list view's keys (KEYS has their help; ctrl-c, ctrl-d, ctrl-l and esc are aliases it leaves out). */
const LIST_KEYS = {
  q: quitKey, "ctrl-c": quitKey, "ctrl-d": quitKey,
  j: down, down, k: up, up,
  g: first, home: first, G: last, end: last,
  pgdn: ({ st, page }) => { st.sel = Math.min(st.rows.length - 1, st.sel + page()); },
  pgup: ({ st, page }) => { st.sel = Math.max(0, st.sel - page()); },
  J: ({ st }) => { st.detailTop = (st.detailTop || 0) + 1; },
  K: ({ st }) => { st.detailTop = Math.max(0, (st.detailTop || 0) - 1); },
  enter: ({ st }) => { st.detail = !st.detail; st.detailTop = 0; },
  esc: ({ st }) => { st.detail = false; st.msg = ""; },
  "?": ({ st }) => { st.mode = "help"; },
  r: ({ st }) => { st.mode = "reports"; st.reportSel = Math.max(0, M.REPORT_NAMES.indexOf(st.report)); },
  "/": ({ st }) => prompt(st, "filter", st.filter),
  u: refresh, "ctrl-l": refresh,
  a: ({ st }) => prompt(st, "add"),
  m: promptForTask("modify"),
  A: promptForTask("annotate"),
  d: ui => ui.act("done"),
  x: askDelete,
  s: startStop,
  e: ui => ui.edit(),
  U: ui => ui.act("undo", [], { pick: false }),
};
/** A key in the list view; one that changes something is refused on a read-only library. */
function listKey(ui, k, backend) {
  if (ui.st.readOnly && WRITE_KEYS.has(k)) { ui.say("read-only (" + backend.describe + ")", true); return undefined; }
  return Object.hasOwn(LIST_KEYS, k) ? LIST_KEYS[k](ui) : undefined;
}
/** A key in the report switcher: move, choose (Enter, or 1 to 9 at once), close. */
function reportsKey({ st, load }, k) {
  const end = M.REPORT_NAMES.length - 1, digit = /^[1-9]$/.test(k);
  if (k === "j" || k === "down") st.reportSel = Math.min(end, st.reportSel + 1);
  else if (k === "k" || k === "up") st.reportSel = Math.max(0, st.reportSel - 1);
  else if (k === "enter" || digit) { if (digit) st.reportSel = Math.min(end, +k - 1); st.report = M.REPORT_NAMES[st.reportSel]; st.mode = null; return load(false); }
  else if (k === "esc" || k === "q" || k === "r") st.mode = null;
  return undefined;
}
/** The question before a delete: y does it, any other key does not. */
function confirmKey({ st, act, say }, k) {
  if (k === "esc" || k === "ctrl-c") { prompt(st, null); return undefined; }
  st.mode = null;
  if (k === "y" || k === "Y") return act("delete");
  say("Not deleted."); return undefined;
}
/** What the text typed at a prompt does, by the prompt's mode. An empty line does nothing (an empty filter: every task). */
const SUBMIT = {
  add: (act, text) => act("add", wordsOf(text), { pick: false }),
  modify: (act, text) => act("modify", wordsOf(text)),
  annotate: (act, text) => act("annotate", [text]),
};
/** Words as a shell would split them: "a b" stays one. */
const wordsOf = text => text.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
function submit({ st, act, load }) {
  const mode = st.mode, text = st.input.trim(); prompt(st, null);
  if (mode === "filter") { st.filter = text; return load(false); }
  return text && Object.hasOwn(SUBMIT, mode) ? SUBMIT[mode](act, text) : undefined;
}
/** A key while a line of text is typed. */
function promptKey(ui, k) {
  const { st } = ui;
  if (k === "enter") return submit(ui);
  if (k === "esc" || k === "ctrl-c") prompt(st, null);
  else if (k === "backspace") st.input = Array.from(st.input).slice(0, -1).join("");
  else if (k === "ctrl-u") st.input = "";
  else if (k.length === 1 && st.input.length < 2000) st.input += k;
  return undefined;
}
/** The modes with keys of their own; every other mode is a prompt (promptKey). */
const MODES = { help: ({ st }) => { st.mode = null; }, reports: reportsKey, confirm: confirmKey };

/* ---------- the running UI ---------- */
/** cli: the command-line client (src/cli.js) that starts this, whose commands and tables it uses. */
function runTui({ cli, backend, ctx, input, output, env = process.env, signals = true }) {
  if (!output.isTTY || !input.isTTY || typeof input.setRawMode !== "function") { ctx.err("trellis tui needs a terminal (stdin and stdout); use the reports (trellis next, list …) when piping"); return Promise.resolve(2); }
  if (env.TERM === "dumb") { ctx.err("trellis tui needs a terminal that understands cursor movement (TERM=dumb); use the reports instead"); return Promise.resolve(2); }
  const paint = ctx.paint;
  const st = { report: "next", filter: "", rows: [], data: null, ws: [], urg: {}, sel: 0, top: 0, detail: false, detailTop: 0, mode: null, input: "", msg: "", msgErr: false, loading: true, reportSel: 0, readOnly: !backend.writable };
  st.renderTable = (list, cols) => cli.renderTaskTable(st.report, list, { data: st.data, ws: st.ws, urg: st.urg, active: cli.stateFor(ctx).active, now: new Date(), paint, width: cols });
  st.renderInfo = (t, cols) => (t ? cli.infoLines(t, { data: st.data, ws: st.ws, active: cli.stateFor(ctx).active, now: new Date(), width: cols, paint }) : []);
  // the client's commands with their output turned into the status line
  let said = [];
  const sub = Object.assign({}, ctx, { out: s => said.push(String(s).trim()), err: s => said.push(String(s).trim()), flags: Object.assign({}, ctx.flags, { yes: true, json: false }) });

  let restored = false, resolveDone;
  const write = s => output.write(s);
  function enter() { write("\x1b[?1049h\x1b[?25l\x1b[H\x1b[2J"); input.setRawMode(true); if (input.resume) input.resume(); }
  function leave() { write("\x1b[0m\x1b[?25h\x1b[?1049l"); try { input.setRawMode(false); } catch { /* closed */ } }
  function restore() { if (restored) return; restored = true; leave(); }
  function draw() {
    if (restored) return;
    const lines = renderFrame(st, { cols: output.columns || 80, rows: output.rows || 24, paint });
    write(lines.map((l, i) => `\x1b[${i + 1};1H${l}\x1b[K`).join("") + `\x1b[${lines.length + 1};1H\x1b[J`);
  }
  const say = (m, isErr = false) => { st.msg = m; st.msgErr = isErr; };
  /** Fetch and run the report. A new report or filter (keepSel false) clears the rows first: drawing the new title over the
      old report's rows and count ("Someday · 3 tasks" listing the Next tasks) until the data came was wrong (CLI-T-01). */
  async function load(keepSel) {
    if (!keepSel) { st.rows = []; st.sel = 0; st.top = 0; }
    st.loading = true; draw();
    try {
      if (backend.refresh) backend.refresh();
      const data = await backend.load();
      const sel = st.rows[st.sel] && st.rows[st.sel].id;
      st.data = data; ctx.now = new Date(); sub.now = ctx.now;
      st.ws = cli.workingSet(ctx, data, true);
      const r = M.runReport(st.report, data, st.filter ? st.filter.split(/\s+/) : [], { active: cli.stateFor(ctx).active, now: ctx.now });
      st.rows = r.rows; st.urg = r.urg;
      const i = keepSel && sel ? st.rows.findIndex(t => t.id === sel) : -1;
      st.sel = i >= 0 ? i : Math.min(st.sel, Math.max(0, st.rows.length - 1)); if (!keepSel) { st.sel = 0; st.top = 0; }
    } catch (e) { say(e.message || String(e), true); }
    st.loading = false; draw();
  }
  async function act(cmd, args = [], { pick = true, reload = true } = {}) {
    const t = st.rows[st.sel];
    if (pick && !t) { say("no task selected", true); return; }
    said = [];
    try { sub.backend = backend; await cli.runCommand(sub, cmd, [], args, pick ? [t] : null); say(said.filter(Boolean).join(" ") || "Done."); }
    catch (e) { say(e.message || String(e), true); }
    if (reload) await load(true); else draw();
  }
  async function edit() {
    const t = st.rows[st.sel]; if (!t) return;
    leave();
    said = [];
    try { await cli.runCommand(sub, "edit", [], [], [t]); say(said.filter(Boolean).join(" ")); } catch (e) { say(e.message || String(e), true); }
    enter(); await load(true);
  }

  let busy = Promise.resolve();
  /* What the key handlers work with (LIST_KEYS, MODES above). page: how many rows PgUp / PgDn move. */
  const ui = { st, ctx, cli, say, load, act, edit, quit, page: () => Math.max(1, (output.rows || 24) - 6) };
  async function onKey(k) {
    const drawn = st.mode ? (Object.hasOwn(MODES, st.mode) ? MODES[st.mode] : promptKey)(ui, k) : listKey(ui, k, backend);
    if (drawn) return drawn;
    draw();
  }

  const onData = d => { for (const k of keysOf(d)) busy = busy.then(() => onKey(k)).catch(e => say(e.message || String(e), true)); };
  const onResize = () => draw();
  const onSignal = sig => { restore(); cleanup(); if (signals) process.exit(sig === "SIGINT" ? 130 : 143); };
  const onExit = () => restore();
  const onCrash = e => { restore(); cleanup(); process.stderr.write("trellis tui: " + term.clean(e && e.stack ? e.stack : String(e)) + "\n"); process.exit(1); };
  function cleanup() {
    input.removeListener("data", onData); output.removeListener("resize", onResize);
    if (signals) { process.removeListener("SIGINT", onSignal); process.removeListener("SIGTERM", onSignal); process.removeListener("SIGHUP", onSignal); process.removeListener("exit", onExit); process.removeListener("uncaughtException", onCrash); }
    if (input.pause) input.pause();
  }
  function quit(code) { restore(); cleanup(); resolveDone(code); }
  return new Promise(resolve => {
    resolveDone = resolve;
    if (signals) { process.on("SIGINT", onSignal); process.on("SIGTERM", onSignal); process.on("SIGHUP", onSignal); process.on("exit", onExit); process.on("uncaughtException", onCrash); }
    input.on("data", onData); output.on("resize", onResize);
    enter();
    load(false);
  });
}

module.exports = { runTui, renderFrame, keysOf, HELP_LINES, KEYS, LIST_KEYS };
