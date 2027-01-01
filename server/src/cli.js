#!/usr/bin/env node
"use strict";
/**
 * `trellis`: a Taskwarrior-style command-line client and full-screen terminal UI for the Trellis Sync Server.
 * Works over SSH on a plain terminal; no dependencies beyond Node ≥ 22. Reference: server/README.md "Command line
 * (`trellis`)" and docs/cli.md. Modules: src/cli/{term,config,http,envelope,model,backends,tui,rc,reports}.js.
 *
 *   trellis login [URL]                 save the server address and token (token from a no-echo prompt, never argv)
 *   trellis [filter] [next]             the default report, most urgent first
 *   trellis [filter] list|all|completed|waiting|someday|projects|tags|export|count
 *   trellis [filter] calendar|summary|burndown[.daily|.weekly|.monthly]|history[.daily|.weekly|.monthly|.annual]|stats
 *   trellis add <text and modifications> | import <file>
 *   trellis <ids or filter> done|delete|start|stop|info|edit|modify <mods>|annotate <text>|denotate <text>
 *                           append <text>|prepend <text>|duplicate [mods]|purge|track [@n] [day] HH:MM - HH:MM|untrack @n
 *   trellis context [list|define|delete|<name>|none] | undo | tui | config [name [value]]
 *   trellis completion bash|zsh|fish | _commands | _projects | _tags   shell completion (src/cli/completion.js)
 *   trellis calc <expression>           a date (eom+2d, now+1wk) or a duration (2h30min) worked out (src/cli/calc.js)
 *   rc.<name>=<value> on any command line; settings and aliases in the rc file (src/cli/rc.js)
 */
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const term = require("./cli/term");
const { CliError, createConfig, promptSecret } = require("./cli/config");
const { createClient, ApiError, checkUrl } = require("./cli/http");
const M = require("./cli/model");
const B = require("./cli/backends");
const RC = require("./cli/rc");
const COMP = require("./cli/completion");
const TRK = require("./cli/track");
const { safeJsonParse } = require("./security");

const VERSION = require("../package.json").version;
const TEXT_REPORTS = ["count", "calendar", "summary", "stats", "burndown", "burndown.daily", "burndown.weekly", "burndown.monthly", "history", "history.daily", "history.weekly", "history.monthly", "history.annual"];
const READ_CMDS = new Set([...M.REPORT_NAMES, "projects", "tags", "export", "info", "_projects", "_tags", ...TEXT_REPORTS]);
const ID_CMDS = new Set(["done", "delete", "start", "stop", "modify", "annotate", "denotate", "edit", "info", "append", "prepend", "duplicate", "purge", "track", "untrack"]);
const OTHER_CMDS = new Set(["add", "log", "undo", "tui", "login", "logout", "devices", "setup-key", "help", "version", "key", "config", "import", "context", "completion", "calc", "_commands", "_projects", "_tags"]);
const ALL_CMDS = new Set([...READ_CMDS, ...ID_CMDS, ...OTHER_CMDS]);
const ALIASES = { ls: "list", rm: "delete", del: "delete", mod: "modify", ann: "annotate", show: "info", complete: "done", dup: "duplicate", cal: "calendar", "?": "help" };
/** Commands that ask before changing more than `bulk` tasks at once (Taskwarrior's rc.bulk, default 3). */
const BULK_CMDS = new Set(["done", "delete", "modify", "annotate", "denotate", "append", "prepend", "duplicate", "purge"]);
const isCommandWord = w => ALL_CMDS.has(w) || Object.hasOwn(ALIASES, w);

/* ---------- argv ---------- */
function parseArgv(argv) {
  const flags = {}; const words = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { words.push(...argv.slice(i)); break; }
    if (!a.startsWith("--") && a !== "-h") { words.push(a); continue; }
    const [k, inline] = a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, undefined];
    const val = () => { if (inline !== undefined) return inline; if (i + 1 >= argv.length) throw new CliError(`${k} needs a value`, 2); return argv[++i]; };
    switch (k) {
      case "--json": flags.json = true; break;
      case "--color": flags.color = true; break;
      case "--no-color": flags.color = false; break;
      case "--insecure-http": flags.insecureHttp = true; break;
      case "--trust-new-key": flags.trustNewKey = true; break;
      case "--encrypted": flags.encrypted = true; break;
      case "--store-key": flags.storeKey = true; break;
      case "--yes": case "--force": flags.yes = true; break;
      case "--data-dir": flags.dataDir = val(); break;
      case "--namespace": flags.namespace = val(); break;
      case "--url": flags.url = val(); break;
      case "--width": flags.width = Number(val()); break;
      case "--help": case "-h": flags.help = true; break;
      case "--version": flags.version = true; break;
      case "--token": case "--passphrase": throw new CliError(`${k} is not accepted on the command line (other users can read a process's arguments): use \`trellis login\` (a no-echo prompt) or the ${k === "--token" ? "TRELLIS_TOKEN" : "TRELLIS_PASSPHRASE"} environment variable`, 2);
      default: throw new CliError(`unknown option ${k} (see trellis help)`, 2);
    }
  }
  return { flags, words };
}
/**
 * Split words into {filter, cmd, args} the Taskwarrior way: <filter> <command> <arguments>. With no command word, ids alone
 * mean info, anything else runs defaultCmd (rc default.command, else next) with the words as its filter.
 */
function splitCommand(words, defaultCmd = null) {
  const i = words.findIndex(isCommandWord);
  if (i < 0) {
    if (words.length && M.parseIdWords(words)) return { filter: words, cmd: "info", args: [] }; // `trellis 3` = info
    const d = String(defaultCmd || "").trim().split(/\s+/).filter(Boolean);
    if (d.length && d.some(isCommandWord)) { const r = splitCommand(d); return { filter: words.concat(r.filter), cmd: r.cmd, args: r.args }; }
    return { filter: words, cmd: "next", args: [] };
  }
  const cmd = ALIASES[words[i]] || words[i];
  return { filter: words.slice(0, i), cmd, args: words.slice(i + 1) };
}

const HELP = `trellis ${VERSION} — Trellis tasks on the command line (Taskwarrior style)

Usage: trellis [options] [rc.<name>=<value>] [filter] [command] [arguments]

Reports (filter first; --json for JSON):
  trellis [next]          actionable tasks, most urgent first (the default)
  list                    every open task          all        every task, done and deleted too
  completed               done and archived        waiting    waiting-for and deferred tasks
  someday                 Someday / Maybe          projects   projects with open counts
  tags                    tags with counts         export     Taskwarrior JSON (task export format)
  count                   how many tasks match     <ids> info every detail of a task (also: trellis 3)
  calendar [YYYY-MM|YYYY] month grids with due dates            summary   per-project progress
  burndown[.daily|.weekly|.monthly]   history[.daily|.weekly|.monthly|.annual]   stats

Changes (ids, or a filter: every task it matches; more than 3 tasks ask first):
  add <text> [mods]       new task; the text is read with the server's quick add (your quick-add style)
  log <text> [mods]       add a task that is already done
  <ids> done | delete | start | stop | duplicate [mods] | purge (a deleted task, for good)
  <ids> modify <mods>     project:Home.Garden +tag -tag @ctx due:fri scheduled:mon wait:2026-12-01 priority:H
                          status:waiting description:"new title" (other words become the new title)
  <ids> append <text>     add words to the end of the description     <ids> prepend <text>   … to the start
  <ids> annotate <text>   add a comment              <ids> denotate <text>   remove a matching comment
  <ids> edit              edit in $EDITOR (YAML-style; --json for JSON)
  <id> track [YYYY-MM-DD] 9:00 - 10:30   add a time interval by clock time (Timewarrior's track; past midnight: 23:30 - 0:30)
  <id> track @2 9:00 - 10:30             correct interval 2      <id> untrack @2   remove it (info lists the intervals)
  import <file>|-         Taskwarrior JSON (task export), through the app's importer; known uuids are updated
  undo                    revert the last change this client made (repeatable)
  tui                     full-screen view (press ? inside for keys)
  calc <expression>       work out a date (eom+2d, now+1wk, fri) or a duration (2h30min, 3wks); --json for JSON
  completion bash|zsh|fish  print a shell completion script: eval "$(trellis completion bash)" in ~/.bashrc,
                          source <(trellis completion zsh) in ~/.zshrc; it lists _commands, _projects and _tags

Contexts (shared with the app's Taskwarrior contexts):
  context list | context define <name> <filter> | context <name> | context none | context delete <name>

Filters: project:Home +tag -tag @ctx due.before:fri due:today priority:H status:pending|completed|deleted|waiting
  uuid:<id or Taskwarrior uuid prefix> limit:<n|page>, free words, virtual tags (+OVERDUE +TODAY +ACTIVE +COMPLETED +DELETED …), or/and/() for grouping.
IDs: 3, 1-4, 2,5 (the working set the last report numbered), uuid:<prefix>, a full task id, or 8+ hex digits of the
  Taskwarrior uuid (3f2a91bc; info shows it).

Settings: rc.<name>=<value> for one command; the rc file (trellis config shows where) for good:
  trellis config alias.rm delete | config bulk 5 | config defaultwidth 100 | config default.command list | config <name>
  names: defaultwidth color bulk confirmation default.command context alias.<name>

Setup: trellis login [https://sync.example.com]   (token from a no-echo prompt; config ~/.config/trellis, mode 0600)
  env: TRELLIS_URL, TRELLIS_TOKEN, TRELLIS_PASSPHRASE (encrypted sync), TRELLIS_CONFIG_DIR, TRELLISRC, NO_COLOR
  logout | key forget (drop a stored encryption key)
Devices: trellis devices (list this library's devices) | trellis setup-key rotate (a new setup key, shown once; the server's
  configured token then stops working for this library: log in again with the new key)
Options: --json --color --no-color --insecure-http --trust-new-key --encrypted --store-key --data-dir DIR [--namespace HEX] --url URL --yes
`;

/* ---------- main ---------- */
async function main(argv, io = {}) {
  io = Object.assign({ stdout: process.stdout, stderr: process.stderr, stdin: process.stdin, env: process.env, now: () => new Date(), fetchImpl: globalThis.fetch }, io);
  const out = s => io.stdout.write(s.endsWith("\n") ? s : s + "\n");
  const err = s => io.stderr.write(s.endsWith("\n") ? s : s + "\n");
  try {
    const parsed = parseArgv(argv);
    const { flags } = parsed;
    if (flags.version) { out(VERSION); return 0; }
    const config = createConfig(io.env);
    // settings: the rc file, then rc.<name>=<value> words of this command line; then user aliases
    const { words: plain, overrides } = RC.splitOverrides(parsed.words);
    const rcPath = RC.rcFile(config.dir, io.env);
    const file = RC.readRc(rcPath);
    const rc = Object.assign({}, file.values, overrides);
    file.warnings.forEach(w => err("trellis: " + term.clean(w)));
    RC.unknownNames(overrides).forEach(k => err(`trellis: unknown setting rc.${term.clean(k)} (ignored; see trellis help)`));
    const words = RC.expandAliases(plain, rc, isCommandWord);
    const { filter, cmd, args } = splitCommand(words, rc["default.command"]);
    if (flags.help || cmd === "help") { out(HELP); return 0; }
    if (cmd === "version") { out(VERSION); return 0; }
    const ctx = makeContext(flags, io, config, out, err, rc);
    ctx.rcPath = rcPath;
    if (cmd === "login") return await login(ctx, args);
    if (cmd === "logout") { const c = config.load(); delete c.token; delete c.encKey; config.save(c); out("Logged out: the token (and any stored encryption key) was removed from " + config.file); return 0; }
    if (cmd === "key") { if (args[0] !== "forget") throw new CliError("usage: trellis key forget", 2); const c = config.load(); delete c.encKey; config.save(c); out("The stored encryption key was removed."); return 0; }
    if (cmd === "config") return configCmd(ctx, args, file.values);
    if (cmd === "completion") { const sc = COMP.script(args[0]); if (!sc) throw new CliError("usage: trellis completion bash|zsh|fish", 2); io.stdout.write(sc); return 0; }
    if (cmd === "calc") { const r = require("./cli/calc").calc(args, { QuickAdd: M.QuickAdd, now: io.now() }); out(flags.json ? JSON.stringify(r) : r.text); return 0; }
    if (cmd === "_commands") { out(COMP.commands(ALL_CMDS, ALIASES, rc).join("\n")); return 0; }
    if (cmd === "devices" || cmd === "setup-key") return await devicesCmd(ctx, cmd, args);
    ctx.backend = backendFor(ctx);
    if (cmd === "tui") return await require("./cli/tui").runTui({ cli: module.exports, backend: ctx.backend, ctx, input: io.stdin, output: io.stdout, env: io.env, signals: io.stdin === process.stdin });
    return await runCommand(ctx, cmd, filter, args);
  } catch (e) {
    if (e instanceof CliError) { err("trellis: " + term.clean(e.message)); return e.exitCode || 1; }
    if (e && e.status && e.message) { err("trellis: " + term.clean((e.extra && e.extra.message) || e.message)); return 1; } // the server's record operations (local / encrypted)
    err("trellis: unexpected error: " + term.clean(e && e.message ? e.message : String(e)));
    return 1;
  }
}

function makeContext(flags, io, config, out, err, rc = {}) {
  const color = flags.color !== undefined ? flags.color : RC.onOff(rc.color);
  const paint = term.painter(term.colorOn(io.stdout, io.env, color));
  const dw = Number(rc.defaultwidth) > 0 ? Number(rc.defaultwidth) : 0;
  const cols = flags.width > 0 ? flags.width : io.stdout.isTTY ? io.stdout.columns || 80 : dw || Number(io.env.COLUMNS) || 0;
  const ask = q => {
    if (!io.stdin.isTTY) throw new CliError("this sync space is end-to-end encrypted: set TRELLIS_PASSPHRASE, or run on a terminal to be asked", 2);
    return promptSecret(q, { input: io.stdin, output: io.stderr });
  };
  if (RC.onOff(rc.confirmation) === false) flags = Object.assign({}, flags, { yes: true });
  return { flags, io, config, out, err, paint, cols, ask, now: io.now(), rc };
}

/** `trellis config`: where things are; `config <name> <value…>` sets a setting in the rc file, `config <name>` removes it. */
function configCmd(ctx, args, fileValues) {
  const { config, out } = ctx;
  if (!args.length) {
    const c = config.load();
    out(`config: ${config.file}\nserver: ${c.url ? term.clean(c.url) : "(none)"}\ntoken: ${c.token ? "saved (hidden)" : "none"}\nencryption key: ${c.encKey ? "stored" : "not stored"}\nsettings: ${ctx.rcPath}`);
    const names = Object.keys(fileValues).sort();
    names.forEach(k => out(`  ${term.clean(k)}=${term.clean(fileValues[k])}`));
    if (!names.length) out("  (none: trellis config <name> <value> adds one)");
    return 0;
  }
  const name = args[0].toLowerCase(); const value = args.slice(1).join(" ").trim();
  if (!RC.KNOWN.includes(name) && !/^alias\.[^.\s]+$/.test(name)) throw new CliError(`unknown setting '${name}': use ${RC.KNOWN.join(", ")} or alias.<name>`, 2);
  if (/^alias\./.test(name) && isCommandWord(name.slice(6))) throw new CliError(`'${name.slice(6)}' is a trellis command; an alias can't replace it`, 2);
  const changed = RC.setRcValue(ctx.rcPath, name, value === "" ? null : value);
  out(value === "" ? (changed ? `Removed '${name}' from ${ctx.rcPath}.` : `'${name}' was not set.`) : `Set ${name}=${term.clean(value)} in ${ctx.rcPath}.`);
  return 0;
}

function backendFor(ctx) {
  const { flags, io, config } = ctx;
  if (flags.dataDir) return B.localBackend({ dataDir: flags.dataDir, namespace: flags.namespace, token: io.env.TRELLIS_TOKEN || "", config, env: io.env, ask: ctx.ask });
  const envBoth = io.env.TRELLIS_URL && io.env.TRELLIS_TOKEN;
  const c = envBoth && !flags.url ? {} : config.load();
  const url = flags.url || io.env.TRELLIS_URL || c.url;
  const token = io.env.TRELLIS_TOKEN || c.token;
  if (!url) throw new CliError("no server: run `trellis login https://your-sync-server`, or set TRELLIS_URL and TRELLIS_TOKEN", 2);
  const client = createClient({ url, token, insecureHttp: !!(flags.insecureHttp || c.insecureHttp), fetchImpl: io.fetchImpl, warn: ctx.err, pins: config.pins(), trustNewKey: !!flags.trustNewKey });
  const enc = () => B.encryptedBackend(client, { token, config, env: io.env, ask: ctx.ask, storeKey: !!flags.storeKey });
  if (flags.encrypted) return enc();
  // the REST API until a task route answers 409 {encrypted: true}: then the encrypted snapshot path, for the rest of the run
  const rest = B.restBackend(client, { token });
  let cur = rest;
  const auto = { get kind() { return cur.kind; }, get key() { return cur.key; }, get writable() { return cur.writable; }, get describe() { return cur.describe; } };
  for (const m of ["load", "add", "addRaw", "patch", "complete", "remove", "purge", "reopen", "restore", "addComment", "removeComment", "createProject", "contexts", "defineContext", "removeContext", "importTw"]) {
    auto[m] = async (...a) => {
      try { return await cur[m](...a); }
      catch (e) { if (cur === rest && e instanceof ApiError && e.status === 409 && e.body && e.body.encrypted) { cur = enc(); return cur[m](...a); } throw e; }
    };
  }
  auto.refresh = () => { if (cur.refresh) cur.refresh(); };
  return auto;
}

/** `trellis devices` lists the library's devices (GET /v1/devices); `trellis setup-key rotate` makes a new setup key
 * (POST /v1/setup-key: the configured token stops working for this library), prints it once and saves it as this
 * client's token. Server text is cleaned of terminal escapes before printing. */
async function devicesCmd(ctx, cmd, args) {
  const { flags, io, config, out } = ctx;
  const c = config.load(); const url = flags.url || io.env.TRELLIS_URL || c.url; const token = io.env.TRELLIS_TOKEN || c.token;
  if (!url || !token) throw new CliError("no server: run `trellis login https://your-sync-server` first", 2);
  const client = createClient({ url, token, insecureHttp: !!(flags.insecureHttp || c.insecureHttp), fetchImpl: io.fetchImpl, warn: ctx.err, pins: config.pins(), trustNewKey: !!flags.trustNewKey });
  if (cmd === "devices") {
    const j = (await client.request("GET", "/v1/devices")).json || {};
    if (flags.json) { out(JSON.stringify(j)); return 0; }
    for (const d of j.devices || []) out(`${term.clean(d.name || "(unnamed)")}${d.current ? " (this)" : ""}  ${term.clean(d.platform || "")}  added ${term.clean(String(d.createdAt || "").slice(0, 10))} (${term.clean(d.how || "")})  last seen ${term.clean(String(d.lastSeenAt || "never").slice(0, 16))}  id ${term.clean(d.id)}`);
    if (!(j.devices || []).length) out("No devices yet.");
    return 0;
  }
  if (args[0] !== "rotate") throw new CliError("usage: trellis setup-key rotate", 2);
  if (!flags.yes && io.stdin.isTTY) {
    const ans = await promptLine("The server's configured token will stop working for this library. Type yes to go on: ", io);
    if (ans.toLowerCase() !== "yes") { out("Nothing changed."); return 1; }
  }
  const j = (await client.request("POST", "/v1/setup-key", {})).json || {};
  if (!j.key) throw new CliError("the server gave no key", 1);
  if (!(io.env.TRELLIS_TOKEN && !c.token)) config.save(Object.assign({}, c, { token: j.key }));
  out(`New setup key (shown once; keep it safe):\n${j.key}\nThe configured token no longer works for this library.${io.env.TRELLIS_TOKEN && !c.token ? "" : " Saved as this client's token in " + config.file + "."}`);
  return 0;
}

/* ---------- login ---------- */
async function login(ctx, args) {
  const { io, config, out, flags } = ctx;
  let url = args[0] || flags.url || io.env.TRELLIS_URL || config.load().url;
  if (!url) {
    if (!io.stdin.isTTY) throw new CliError("usage: trellis login https://your-sync-server", 2);
    url = await promptLine("Server address (https://…): ", io);
  }
  const { base } = checkUrl(url, { insecureHttp: !!flags.insecureHttp });
  const token = (await promptSecret("Token (input hidden): ", { input: io.stdin, output: io.stderr })).trim();
  if (!token) throw new CliError("no token entered", 2);
  const client = createClient({ url: base, token, insecureHttp: !!flags.insecureHttp, fetchImpl: io.fetchImpl, warn: ctx.err, pins: config.pins(), trustNewKey: !!flags.trustNewKey });
  const h = await client.request("GET", "/v1/health");
  if (!h.json || !h.json.capabilities) throw new CliError("the server did not accept that token (or is not a Trellis sync server)", 2);
  let encrypted = false;
  try { await client.request("GET", "/v1/tasks?limit=1"); } catch (e) { if (e instanceof ApiError && e.status === 409 && e.body && e.body.encrypted) encrypted = true; else if (!(e instanceof ApiError && e.status === 403)) throw e; }
  const c = config.load();
  config.save(Object.assign({}, c, { url: base, token, insecureHttp: flags.insecureHttp ? true : undefined, deviceId: c.deviceId || undefined }));
  config.deviceId();
  out(`Logged in to ${term.clean(base)}. Saved to ${config.file} (mode 0600).`);
  if (encrypted) out("This sync space is end-to-end encrypted: you'll be asked for the sync passphrase (or set TRELLIS_PASSPHRASE; --store-key keeps the derived key in the config).");
  return 0;
}
function promptLine(q, io) {
  return new Promise(resolve => {
    io.stderr.write(q); let buf = "";
    const on = d => { buf += d.toString("utf8"); const i = buf.indexOf("\n"); if (i >= 0) { io.stdin.removeListener("data", on); io.stdin.pause(); resolve(buf.slice(0, i).trim()); } };
    io.stdin.on("data", on); io.stdin.resume();
  });
}

/* ---------- state: working set, undo journal, started tasks, active context ---------- */
function stateFor(ctx) {
  const st = ctx.config.state(); const key = ctx.backend.key;
  if (!st.lib || st.lib.key !== key) st.lib = { key, ws: [], undo: [], active: {} };
  return st.lib;
}
function workingSet(ctx, data, rebuild) {
  const lib = stateFor(ctx);
  if (rebuild || !lib.ws.length) { lib.ws = M.buildWorkingSet(data.tasks); ctx.config.saveState(); }
  return lib.ws;
}
function journal(ctx, entry) {
  const lib = stateFor(ctx);
  lib.undo = (lib.undo || []).concat([Object.assign({ at: ctx.now.getTime() }, entry)]).slice(-20);
  ctx.config.saveState();
}
/** The library's contexts (GET /v1/contexts; a server without the route: none). Cached per run. */
async function libSettings(ctx) {
  if (ctx._libSettings) return ctx._libSettings;
  let r = { contexts: [] };
  try { r = Object.assign(r, await ctx.backend.contexts()); }
  catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  ctx._libSettings = r;
  return r;
}
/** The active context {name, filter} (rc.context for this run, else the one `trellis context <name>` chose), or null. */
async function activeContext(ctx) {
  const rc = ctx.rc || {};
  const want = rc.context != null ? (/^none$/i.test(String(rc.context).trim()) ? "" : String(rc.context).trim()) : stateFor(ctx).context || "";
  if (!want) return null;
  const c = (await libSettings(ctx)).contexts.find(x => String(x.name).toLowerCase() === want.toLowerCase());
  if (!c) { ctx.err(`trellis: the context '${term.clean(want)}' doesn't exist (any more); showing every task. \`trellis context none\` clears it.`); return null; }
  return c;
}
/** The active context's filter as {test, name}, or null. */
async function contextFilter(ctx, data) {
  const c = await activeContext(ctx);
  if (!c) return null;
  const f = M.compileFilter([String(c.filter || "")], { projects: data.projects, tasks: data.tasks, active: stateFor(ctx).active, now: ctx.now });
  return { test: f.test, name: c.name, filter: c.filter };
}
/** More than this many tasks ask first (Taskwarrior's rc.bulk; 0: never): rc.bulk, else 3. */
const bulkLimit = ctx => { const v = (ctx.rc || {}).bulk; return v != null && v !== "" && Number(v) >= 0 ? Math.floor(Number(v)) : 3; };
/** The tasks a filter matches for a command given no ids: open ones (deleted ones for purge), all with a status: term. */
function filterTasks(ctx, data, words, cmd, cf) {
  const f = M.compileFilter(words, { projects: data.projects, tasks: data.tasks, active: stateFor(ctx).active, now: ctx.now });
  const base = cmd === "purge" ? t => !!t.deletedAt : f.wantsDone || f.wantsDeleted ? t => f.wantsDeleted || !t.deletedAt : M.isOpen;
  const list = data.tasks.filter(t => base(t) && f.test(t) && (!cf || cmd === "purge" || cf.test(t)));
  list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  return typeof f.limit === "number" ? list.slice(0, f.limit) : list;
}

/* ---------- commands ---------- */
const title = t => `'${term.clean(t.title || "").slice(0, 80)}'`;
const notFoundComment = e => !!e && e.status === 404 && /comment not found/i.test(String(e.message || ""));
/** The fields of t that patch will change, as they are now (null for a field t lacks): what `undo` writes back. */
const before = (t, patch) => Object.fromEntries(Object.keys(patch).map(k => [k, t[k] === undefined ? null : t[k]]));

/** What each per-task command does to one task t (runCommand resolves the tasks first). e: the run's shared state
 * ({ctx, cmd, backend, data, lib, ws, rest, tasks, ops, out, num, bulkOk}); a handler that changes a task pushes its undo
 * record onto e.ops, which UNDO below reverts by its op name. info, the reports and add are handled before this. */
const RUN = {
  async done(e, t, ver) {
    const { out, num } = e;
    if (M.isDone(t)) { out(`Task ${num(t)} ${title(t)} is already done.`); return; }
    const r = await e.backend.complete(t.id, ver);
    e.ops.push({ op: "done", id: t.id, title: t.title, status: t.status, base: t.updatedAt, after: r.task.updatedAt, nextId: r.next ? r.next.id : null });
    delete e.lib.active[t.id];
    out(`Completed task ${num(t)} ${title(t)}.` + (r.next ? ` The next occurrence was created${r.next.due ? ` (due ${term.clean(r.next.due)})` : ""}.` : ""));
  },
  async delete(e, t) {
    const { out, num } = e;
    if (t.deletedAt) { out(`Task ${num(t)} ${title(t)} is already deleted.`); return; }
    if (!e.bulkOk && !(await confirm(e.ctx, `Delete task ${num(t)} ${title(t)}? (y/N) `))) { out(`Task ${num(t)} not deleted.`); return; }
    await e.backend.remove(t.id);
    e.ops.push({ op: "delete", id: t.id, title: t.title });
    delete e.lib.active[t.id];
    out(`Deleted task ${num(t)} ${title(t)} (in Trash; \`trellis undo\` brings it back).`);
  },
  async purge(e, t) {
    await e.backend.purge(t.id);
    delete e.lib.active[t.id];
    e.out(`Purged task ${title(t)}: it is gone for good.`);
  },
  async start(e, t) {
    const { out, num, lib } = e;
    if (!M.isOpen(t)) throw new CliError(`task ${num(t)} is not open`, 2);
    if (lib.active[t.id]) { out(`Task ${num(t)} ${title(t)} is already started.`); return; }
    lib.active[t.id] = e.ctx.now.getTime(); e.ops.push({ op: "start", id: t.id, title: t.title });
    out(`Starting task ${num(t)} ${title(t)}.`);
  },
  async stop(e, t, ver) {
    const { out, num, lib, ctx } = e;
    const since = lib.active[t.id];
    if (!since) { out(`Task ${num(t)} ${title(t)} is not started.`); return; }
    const min = Math.round((ctx.now.getTime() - since) / 60000);
    let after = null;
    // round 11 (row 200): the stop records the interval and the time per day, as the app's timer does (src/cli/track.js)
    let was = Number(t.timeSpent) || 0;
    if (min > 0) {
      const r = TRK.trackPatch(t, { s: since, e: ctx.now.getTime() }, null, ctx.now);
      was = before(t, r.patch);
      const res = await e.backend.patch(t.id, r.patch, ver); after = (res.task || res).updatedAt;
    }
    delete lib.active[t.id];
    e.ops.push({ op: "stop", id: t.id, title: t.title, since, min, before: was, base: t.updatedAt, after });
    out(`Stopped task ${num(t)} ${title(t)}${min > 0 ? ` (${min} min added to its tracked time)` : ""}.`);
  },
  async modify(e, t, ver) {
    const { cmd, rest, ctx } = e;
    let patch;
    if (cmd === "modify") {
      const mods = M.parseMods(rest, { now: ctx.now });
      patch = M.patchFor(t, mods);
      if (mods.project !== undefined) patch.projectId = mods.project === null ? null : await projectId(ctx, e.data, mods.project);
      if (!Object.keys(patch).length) throw new CliError("modify needs modifications (for example: trellis 3 modify due:fri +home)", 2);
    } else {
      const text = rest.join(" ").trim();
      if (!text) throw new CliError(`${cmd} needs the words to add (for example: trellis 3 ${cmd} today)`, 2);
      patch = { title: (cmd === "append" ? `${t.title || ""} ${text}` : `${text} ${t.title || ""}`).trim().slice(0, 500) };
    }
    const was = before(t, patch);
    const r = await e.backend.patch(t.id, patch, ver);
    const task = r.task || r;
    e.ops.push({ op: "modify", id: t.id, title: t.title, before: was, base: t.updatedAt, after: task.updatedAt });
    e.out(cmd === "modify" ? `Modified task ${e.num(t)} ${title(task)}.` : `${cmd === "append" ? "Appended to" : "Prepended to"} task ${e.num(t)}: ${title(task)}.`);
  },
  async duplicate(e, t) {
    const task = await duplicate(e.ctx, e.data, t, e.rest);
    e.ops.push({ op: "add", id: task.id, title: task.title });
    let label = task.id.slice(0, 8);
    if (M.isOpen(task)) { e.ws.push(task.id); label = String(e.ws.length); }
    e.out(`Created task ${label} ${title(task)} (a duplicate of task ${e.num(t)}).`);
  },
  async annotate(e, t, ver) {
    const text = e.rest.join(" ").trim();
    if (!text) throw new CliError("annotate needs the text", 2);
    const r = await e.backend.addComment(t.id, text, ver);
    e.ops.push({ op: "annotate", id: t.id, title: t.title, commentId: r.comment.id, base: t.updatedAt, after: r.task.updatedAt });
    e.out(`Annotated task ${e.num(t)} ${title(t)}.`);
  },
  async denotate(e, t, ver) {
    const text = e.rest.join(" ").trim().toLowerCase();
    const cs = (t.comments || []).filter(c => c && typeof c.text === "string");
    const c = cs.find(x => x.text.toLowerCase() === text) || (text ? cs.find(x => x.text.toLowerCase().includes(text)) : cs[cs.length - 1]);
    if (!c) { if (e.tasks.length > 1) return; throw new CliError(`task ${e.num(t)} has no annotation matching that text`, 2); }
    const r = await e.backend.removeComment(t.id, c.id, ver);
    // journalled with the comment itself, so `undo` puts it back (with its id and time) before older entries are undone
    e.ops.push({ op: "denotate", id: t.id, title: t.title, comment: { id: c.id, text: c.text, at: Number(c.at) || e.ctx.now.getTime() }, base: t.updatedAt, after: (r && (r.task || r).updatedAt) || null });
    e.out(`Removed the annotation '${term.clean(c.text).slice(0, 60)}' from task ${e.num(t)}.`);
  },
  async track(e, t, ver) {
    const { cmd, rest, ctx } = e;
    let r;
    if (cmd === "track") { const iv = TRK.parseTrack(rest, ctx.now); if (iv.error) throw new CliError(iv.error, 2); r = TRK.trackPatch(t, iv, iv.n, ctx.now); }
    else r = TRK.untrackPatch(t, Number(String(rest[0] || "").replace(/^@/, "")), ctx.now);
    if (r.error) throw new CliError(r.error, 2);
    const was = before(t, r.patch);
    const res = await e.backend.patch(t.id, r.patch, ver); const task = res.task || res;
    e.ops.push({ op: "modify", id: t.id, title: t.title, before: was, base: t.updatedAt, after: task.updatedAt });
    e.out(`${cmd === "untrack" ? "Removed an interval from" : r.old ? "Corrected an interval of" : "Tracked an interval on"} task ${e.num(t)} ${title(t)}; ${Math.round(Number(task.timeSpent) || 0)} min tracked in all.`);
  },
  async edit(e, t, ver) {
    const r = await edit(e.ctx, e.data, t, ver);
    if (r) e.ops.push(r);
  },
};
RUN.append = RUN.prepend = RUN.modify;
RUN.untrack = RUN.track;

/** How `undo` reverts each journalled op (the records RUN, add and edit push). u: {ctx, backend, lib, byId, changed,
 * relink, lines}; t is the task as loaded now (or undefined), ver its version, name its quoted title. */
const UNDO = {
  async add(u, op, t, ver, name) { if (t && !t.deletedAt) await u.backend.remove(op.id); delete u.lib.active[op.id]; u.lines.push(`Removed the added task ${name} (it is in Trash).`); },
  async delete(u, op, t, ver, name) { await u.backend.restore(op.id); u.lines.push(`Restored task ${name}.`); },
  async done(u, op, t, ver, name) {
    if (u.changed(op)) throw new CliError(`task ${name} changed after it was completed; not undone`);
    const next = op.nextId && u.byId.get(op.nextId);
    if (next && !next.deletedAt) await u.backend.remove(op.nextId);
    u.relink(op, await u.backend.reopen(op.id, ["next", "inbox", "waiting", "someday"].includes(op.status) ? op.status : "next", ver));
    u.lines.push(`Reopened task ${name}${op.nextId ? " (and removed its next occurrence)" : ""}.`);
  },
  async modify(u, op, t, ver, name) {
    if (u.changed(op)) throw new CliError(`task ${name} changed after this client modified it; not undone`);
    u.relink(op, await u.backend.patch(op.id, op.before, ver)); u.lines.push(`Reverted the modification of task ${name}.`);
  },
  async annotate(u, op, t, ver, name) {
    // a comment already gone (removed in the app, or by a denotate whose own entry was dropped) is nothing to undo
    try { u.relink(op, await u.backend.removeComment(op.id, op.commentId, ver)); u.lines.push(`Removed the annotation added to task ${name}.`); }
    catch (e) { if (!notFoundComment(e)) throw e; u.lines.push(`The annotation added to task ${name} was already removed.`); }
  },
  async denotate(u, op, t, ver, name) {
    if (!t || t.deletedAt) throw new CliError(`task ${name} is gone; its annotation can't be put back`);
    u.relink(op, await u.backend.addComment(op.id, op.comment.text, ver, { id: op.comment.id, at: op.comment.at }));
    u.lines.push(`Put back the annotation '${term.clean(op.comment.text).slice(0, 60)}' on task ${name}.`);
  },
  async start(u, op, t, ver, name) { delete u.lib.active[op.id]; u.lines.push(`Task ${name} is no longer started.`); },
  async stop(u, op, t, ver, name) {
    if (op.min > 0) { if (u.changed(op)) throw new CliError(`task ${name} changed after it was stopped; not undone`); u.relink(op, await u.backend.patch(op.id, op.before && typeof op.before === "object" ? op.before : { timeSpent: op.before }, ver)); }
    u.lib.active[op.id] = op.since; u.lines.push(`Task ${name} is started again.`);
  },
  async edit(u, op, t, ver, name) {
    if (u.changed(op)) throw new CliError(`task ${name} changed after it was edited; not undone`);
    u.relink(op, await u.backend.patch(op.id, op.before, ver)); u.lines.push(`Reverted the edit of task ${name}.`);
  },
};

/** Commands that take no filter and load what they need themselves: (ctx, args) → exit code. */
const DIRECT = {
  undo: ctx => undo(ctx),
  add: (ctx, args) => add(ctx, args, false),
  log: (ctx, args) => add(ctx, args, true),
  import: importCmd,
  context: contextCmd,
};
/** One name per line (the `_projects` and `_tags` lists shell completion reads). */
function nameLines(ctx, names) { if (names.length) ctx.out(names.map(x => term.clean(x)).join("\n")); return 0; }
/** `trellis export`: done tasks too; deleted ones with status:deleted. */
function exportCmd({ ctx, data, lib, words }) {
  const f = M.compileFilter(words, { projects: data.projects, tasks: data.tasks, active: lib.active, now: ctx.now });
  const list = data.tasks.filter(t => (f.wantsDeleted || !t.deletedAt) && f.test(t));
  ctx.out(JSON.stringify(M.twExport(list, data.projects), null, ctx.flags.json ? 0 : 1));
  return 0;
}
/** Commands that show the library, besides the reports. v: {ctx, cmd, data, lib, words: the filter words}. */
const VIEWS = {
  projects: v => projects(v.ctx, v.data, v.words),
  _projects: v => nameLines(v.ctx, COMP.projectNames(v.data, M.projPath)),
  _tags: v => nameLines(v.ctx, COMP.tagNames(v.data, M.isOpen)),
  tags: v => tags(v.ctx, v.data, v.words),
  export: exportCmd,
};
/** How to answer a command that only shows the library (a report, or one of VIEWS), or null for one on tasks. */
function viewOf(cmd) {
  if (M.REPORTS[cmd]) return async v => report(v.ctx, cmd, v.data, v.words, await contextFilter(v.ctx, v.data));
  if (TEXT_REPORTS.includes(cmd)) return async v => textReport(v.ctx, cmd, v.data, v.words, await contextFilter(v.ctx, v.data));
  return Object.hasOwn(VIEWS, cmd) ? VIEWS[cmd] : null;
}
/**
 * The words of a command on tasks: ids before the command (Taskwarrior) or right after it; a filter before the command and
 * no ids: every task it matches (Taskwarrior's `task +home modify …`); ids and filter words together: those ids the filter
 * keeps. → {refs: the ids (null: none given), filterWords, rest: what follows the ids after the command}
 */
function taskWords(filter, args) {
  const isId = w => !!M.parseIdWords([w]);
  let idWords, rest = args, filterWords = [];
  if (filter.length) { idWords = filter.filter(isId); filterWords = filter.filter(w => !isId(w)); }
  else { const n = args.findIndex(w => !isId(w)); idWords = n < 0 ? args : args.slice(0, n); rest = n < 0 ? [] : args.slice(n); }
  return { refs: idWords.length ? M.parseIdWords(idWords) : null, filterWords, rest };
}
/** The tasks a command names (by id, or by filter) → a list, or null when a filter matches none (said here). */
async function namedTasks({ ctx, cmd, data, lib, ws }, { refs, filterWords }) {
  if (refs && refs.length) {
    const tasks = M.resolveIds(refs, data.tasks, ws);
    if (!filterWords.length) return tasks;
    const f = M.compileFilter(filterWords, { projects: data.projects, tasks: data.tasks, active: lib.active, now: ctx.now }); return tasks.filter(f.test);
  }
  if (!filterWords.length && cmd !== "purge") throw new CliError(`${cmd} needs task ids or a filter (for example: trellis 3 ${cmd}, or trellis +home ${cmd})`, 2);
  const tasks = filterTasks(ctx, data, filterWords, cmd, await contextFilter(ctx, data));
  if (tasks.length) return tasks;
  ctx.out(cmd === "purge" ? "No deleted tasks match." : "No matches."); return null;
}
/** Whether a command changes so many tasks that it asks first (see bulkLimit). */
function asksFirst(ctx, cmd, tasks) {
  if (!BULK_CMDS.has(cmd) || tasks.length <= 1) return false;
  const lim = bulkLimit(ctx);
  return lim > 0 && tasks.length > lim;
}
/** `purge` removes only deleted tasks, and asks (strictly: see confirmStrict) unless the bulk question was answered. */
async function confirmPurge(ctx, tasks, num, asked) {
  const bad = tasks.find(t => !t.deletedAt);
  if (bad) throw new CliError(`task ${num(bad)} ${title(bad)} is not deleted: purge removes deleted tasks for good (delete it first)`, 2);
  return asked || confirmStrict(ctx, `Remove ${tasks.length === 1 ? `task ${title(tasks[0])}` : `${tasks.length} deleted tasks`} for good? This can't be undone. (y/N) `);
}
/** Run a command's step (RUN) on each of its tasks; what was done is journalled for `undo`, also when a later task fails. */
async function runSteps(e) {
  try {
    const run = Object.hasOwn(RUN, e.cmd) ? RUN[e.cmd] : null; // a command with no per-task step changes nothing
    if (run) for (const t of e.tasks) await run(e, t, e.data.versions[t.id]);
  } finally {
    if (e.ops.length) journal(e.ctx, { cmd: e.cmd, ops: e.ops }); else e.ctx.config.saveState();
  }
}

/** Run one command → exit code. filter: the words before the command, args: those after it; picked: tasks chosen already
 *  (the TUI's selection) instead of id words, which also answers the bulk question. */
async function runCommand(ctx, cmd, filter, args, picked = null) {
  const { out, backend } = ctx;
  if (Object.hasOwn(DIRECT, cmd)) return DIRECT[cmd](ctx, args);
  if (!backend.writable && !READ_CMDS.has(cmd)) throw new CliError(`${cmd}: ` + "this backend is read-only (" + backend.describe + ")", 2);
  const data = await backend.load();
  const lib = stateFor(ctx);
  const view = viewOf(cmd);
  if (view) return view({ ctx, cmd, data, lib, words: filter.concat(args) }); // a report takes filter words before and after its name (`trellis list +home`)
  const words = picked ? { rest: args } : taskWords(filter, args);
  const ws = workingSet(ctx, data, false);
  const tasks = picked ? picked.map(p => data.tasks.find(t => t.id === p.id)).filter(Boolean) : await namedTasks({ ctx, cmd, data, lib, ws }, words);
  if (!tasks) return 1;
  if (!tasks.length) throw new CliError("that task is gone (reload the list)", 2);
  if (cmd === "info") return info(ctx, data, tasks, ws);
  const num = t => { const i = ws.indexOf(t.id); return i >= 0 ? String(i + 1) : t.id.slice(0, 8); };
  const asked = !picked && asksFirst(ctx, cmd, tasks);
  const go = (!asked || await confirm(ctx, `This command will change ${tasks.length} tasks. Proceed? (y/N) `)) && (cmd !== "purge" || await confirmPurge(ctx, tasks, num, asked));
  if (!go) { out("No changes made."); return 1; }
  await runSteps({ ctx, cmd, backend, data, lib, ws, rest: words.rest, tasks, ops: [], out, num, bulkOk: asked });
  return 0;
}

/** A copy of task t (Taskwarrior duplicate): its fields and checklist (unticked), open again, with mods applied. → new task */
async function duplicate(ctx, data, t, words) {
  const mods = M.parseMods(words, { now: ctx.now });
  const props = {};
  for (const k of ["notes", "projectId", "sectionId", "areaId", "contexts", "tags", "priority", "energy", "estimate", "start", "due", "planned", "recurrence", "links", "location", "color", "workspaceId"]) if (t[k] !== undefined && t[k] !== null) props[k] = structuredClone(t[k]);
  props.status = M.isOpen(t) ? t.status : "next";
  if (Array.isArray(t.steps)) props.steps = t.steps.filter(s => s && typeof s === "object").map(s => Object.assign({}, s, { done: false }));
  Object.assign(props, M.patchFor(Object.assign({}, t, props), Object.assign({}, mods, { text: "" })));
  if (mods.project !== undefined) props.projectId = mods.project === null ? null : await projectId(ctx, data, mods.project);
  const name = mods.text || mods.set.title || t.title || "(untitled)";
  delete props.title;
  const r = await ctx.backend.addRaw(name, props);
  return r.task || r;
}

async function confirm(ctx, q) {
  if (ctx.flags.yes || !ctx.io.stdin.isTTY) return true;
  const a = await promptLine(q, ctx.io);
  return /^y(es)?$/i.test(a);
}
/** Like confirm, but without a terminal only --yes (or rc.confirmation=off) says yes: for what can't be undone. */
async function confirmStrict(ctx, q) {
  if (ctx.flags.yes) return true;
  if (!ctx.io.stdin.isTTY) throw new CliError("this can't be undone: run it on a terminal to be asked, or add --yes", 2);
  return /^y(es)?$/i.test(await promptLine(q, ctx.io));
}
/** The id of project `name`; "A.B.C" is a path: each level is reused when it exists, else created under its parent. */
async function projectId(ctx, data, name) {
  const p = M.projectByName(data.projects, name);
  if (p) return p.id;
  const parts = String(name).split(".").map(s => s.trim()).filter(Boolean);
  if (!parts.length) throw new CliError(`'${term.clean(name)}' is not a project name`, 2);
  let parentId = null;
  for (let i = 0; i < parts.length; i++) {
    const full = parts.slice(0, i + 1).join(".").toLowerCase();
    const had = Object.values(data.projects).find(x => x && !x.deletedAt && M.projPath(data.projects, x.id).reverse().join(".").toLowerCase() === full);
    if (had) { parentId = had.id; continue; }
    const np = await ctx.backend.createProject(parts[i], parentId);
    data.projects[np.id] = np; parentId = np.id;
    ctx.out(`Created project '${term.clean(parts.slice(0, i + 1).join("."))}'.`);
  }
  return parentId;
}

async function add(ctx, args, log) {
  const { backend, out, now } = ctx;
  if (!backend.writable) throw new CliError("add: this backend is read-only (" + backend.describe + ")", 2);
  const mods = M.parseMods(args, { now, forAdd: true });
  if (!mods.text && !mods.set.title) throw new CliError("add needs a description (for example: trellis add Buy milk due:tomorrow +errand)", 2);
  const data = await backend.load();
  const props = Object.assign({}, mods.set);
  const input = mods.text || props.title; delete props.title;
  if (mods.project !== undefined) props.projectId = mods.project === null ? null : await projectId(ctx, data, mods.project);
  let task = await backend.add(input, props);
  // the active context's write defaults (Taskwarrior context.<name>.write; the app's lib/twb.js impliedDefaults): its tags,
  // contexts, project and priority, where the new task has none of its own
  const c = await activeContext(ctx);
  const d = c ? M.impliedDefaults(c.filter) : { tags: [], contexts: [], project: null, priority: null };
  const fix = {};
  const tagsWanted = [...new Set((task.tags || []).concat(mods.addTags, d.tags.map(x => String(x).toLowerCase())))];
  if (tagsWanted.length !== (task.tags || []).length) fix.tags = tagsWanted;
  const ctxWanted = [...new Set((task.contexts || []).concat(d.contexts.map(x => String(x).toLowerCase())))];
  if (ctxWanted.length !== (task.contexts || []).length) fix.contexts = ctxWanted;
  if (d.project && !task.projectId) fix.projectId = await projectId(ctx, data, d.project);
  if (d.priority && !task.priority && props.priority === undefined) fix.priority = d.priority;
  if (Object.keys(fix).length) { const p = await backend.patch(task.id, fix); task = p.task || p; }
  if (log) { const r = await backend.complete(task.id); task = r.task || task; } // log: added and completed the Trellis way (completedAt, the done log)
  const ws = workingSet(ctx, data, false);
  let label = task.id.slice(0, 8);
  if (M.isOpen(task)) { ws.push(task.id); label = String(ws.length); }
  journal(ctx, { cmd: "add", ops: [{ op: "add", id: task.id, title: task.title }] });
  if (ctx.flags.json) { out(JSON.stringify(task)); return 0; }
  out(log ? `Logged task ${title(task)}.` : `Created task ${label}${task.title !== input ? ` ${title(task)}` : ""}.`);
  return 0;
}

/** Read all of standard input (a piped file for `trellis import -`), at most max bytes. */
function readAll(stream, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    stream.on("data", c => { n += c.length; if (n > max) { reject(new CliError("the input is too large", 2)); return; } chunks.push(Buffer.from(c)); });
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    stream.on("error", reject);
    if (typeof stream.resume === "function") stream.resume();
  });
}
/** `trellis import <file>|-`: a Taskwarrior export (JSON array or one task per line) through the app's importer. */
async function importCmd(ctx, args) {
  const { backend, out, io } = ctx;
  if (!backend.writable) throw new CliError("import: this backend is read-only (" + backend.describe + ")", 2);
  const MAX = 50 * 1024 * 1024;
  const src = args[0];
  let text;
  if (!src || src === "-") {
    if (io.stdin.isTTY) throw new CliError("usage: trellis import <file> (or pipe the file in: trellis import - < tasks.json)", 2);
    text = await readAll(io.stdin, MAX);
  } else {
    let st; try { st = fs.statSync(src); } catch { throw new CliError(`can't read ${term.clean(src)}`, 2); }
    if (!st.isFile()) throw new CliError(`${term.clean(src)} is not a file`, 2);
    if (st.size > MAX) throw new CliError(`${term.clean(src)} is too large (at most 50 MB)`, 2);
    text = fs.readFileSync(src, "utf8");
  }
  const r = await backend.importTw(text);
  if (ctx.flags.json) { out(JSON.stringify(r)); return 0; }
  const n = r.added + r.updated;
  out(`Imported ${n} task${n === 1 ? "" : "s"}: ${r.added} added, ${r.updated} updated${r.projects ? `; ${r.projects} project${r.projects === 1 ? "" : "s"} created` : ""}.`);
  (r.warnings || []).forEach(w => out("  " + term.clean(w)));
  return 0;
}

/** `trellis context …`: list, define <name> <filter>, delete <name>, <name> (make it active on this client), none, show. */
async function contextCmd(ctx, args) {
  const { out, backend } = ctx;
  const lib = stateFor(ctx);
  const sub = (args[0] || "show").toLowerCase();
  const list = () => libSettings(ctx).then(r => r.contexts);
  if (sub === "list") {
    const cs = await list();
    if (ctx.flags.json) { out(JSON.stringify(cs.map(c => ({ name: c.name, filter: c.filter, active: !!lib.context && c.name.toLowerCase() === String(lib.context).toLowerCase() })))); return 0; }
    if (!cs.length) { out("No contexts defined. Define one: trellis context define work +work or project:Job"); return 0; }
    const rows = cs.map(c => { const on = !!lib.context && c.name.toLowerCase() === String(lib.context).toLowerCase(); return { cells: { name: term.clean(c.name), filter: term.clean(c.filter || ""), on: on ? "yes" : "" }, style: on ? "bold" : null }; });
    out(term.table([{ key: "name", label: "Name", keep: true }, { key: "filter", label: "Filter", flex: true, min: 10 }, { key: "on", label: "Active" }], rows, { width: ctx.cols, paint: ctx.paint }).join("\n"));
    out(`\n${cs.length} context${cs.length === 1 ? "" : "s"} (shared with the app)`);
    return 0;
  }
  if (sub === "define") {
    const name = args[1]; const filter = args.slice(2).join(" ").trim();
    if (!name || !filter) throw new CliError("usage: trellis context define <name> <filter> (for example: trellis context define work +work or project:Job)", 2);
    if (isCommandWord(name.toLowerCase()) || ["list", "define", "delete", "none", "show"].includes(name.toLowerCase())) throw new CliError(`'${term.clean(name)}' can't be a context name`, 2);
    M.compileFilter([filter], { now: ctx.now }); // refuse a filter the client can't read
    const c = await backend.defineContext(name, filter);
    out(`Context '${term.clean(c.name)}' defined (filter: ${term.clean(c.filter)}). Use \`trellis context ${term.clean(c.name)}\` to make it active.`);
    return 0;
  }
  if (sub === "delete") {
    if (!args[1]) throw new CliError("usage: trellis context delete <name>", 2);
    const c = await backend.removeContext(args[1]);
    if (lib.context && String(lib.context).toLowerCase() === String(c.name).toLowerCase()) delete lib.context;
    ctx.config.saveState();
    out(`Context '${term.clean(c.name)}' deleted.`);
    return 0;
  }
  if (sub === "none") { delete lib.context; ctx.config.saveState(); out("Context cleared: every task shows again."); return 0; }
  if (sub === "show") {
    const c = await activeContext(ctx);
    if (ctx.flags.json) { out(JSON.stringify(c ? { name: c.name, filter: c.filter } : null)); return 0; }
    out(c ? `Context '${term.clean(c.name)}' is active (filter: ${term.clean(c.filter)}).` : "No context is active.");
    return 0;
  }
  const c = (await list()).find(x => String(x.name).toLowerCase() === sub);
  if (!c) throw new CliError(`no context named '${term.clean(args[0])}' (trellis context list)`, 2);
  lib.context = c.name; ctx.config.saveState();
  out(`Context '${term.clean(c.name)}' set (filter: ${term.clean(c.filter)}). Use \`trellis context none\` to remove it.`);
  return 0;
}

async function undo(ctx) {
  const { backend, out } = ctx;
  if (!backend.writable) throw new CliError("undo: this backend is read-only", 2);
  const lib = stateFor(ctx);
  const entry = (lib.undo || []).pop();
  if (!entry) { out("Nothing to undo: this client has made no change it can revert (undo covers this client's own changes only)."); return 0; }
  const data = await backend.load();
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  const changed = (op, field = "after") => { const t = byId.get(op.id); return op[field] != null && t && t.updatedAt !== op[field]; };
  const lines = [];
  // the task's version after undoing op: older entries that recorded the version this op started from now expect this one
  // (so modify, annotate, denotate, undo, undo, undo walks back through this client's own changes)
  const relink = (op, r) => {
    const at = r && ((r.task && r.task.updatedAt) || r.updatedAt);
    if (!at || op.base == null) return;
    for (const e of lib.undo) for (const o of e.ops) if (o.id === op.id && o.after === op.base) o.after = at;
    const t = byId.get(op.id); if (t) byId.set(op.id, Object.assign({}, t, { updatedAt: at }));
  };
  try {
    for (const op of entry.ops.slice().reverse()) {
      const t = byId.get(op.id); const ver = t ? data.versions[op.id] : undefined;
      const name = `'${term.clean(op.title || "").slice(0, 60)}'`;
      const u = { ctx, backend, lib, byId, changed, relink, lines };
      if (Object.hasOwn(UNDO, op.op)) await UNDO[op.op](u, op, t, ver, name); // an op name this client does not know is skipped
    }
  } catch (e) { lib.undo.push(entry); ctx.config.saveState(); throw e; }
  ctx.config.saveState();
  lines.forEach(l => out(l));
  return 0;
}

/* ---------- reports ---------- */
function taskJson(t, ws, urg) { const i = ws.indexOf(t.id); return Object.assign({}, t, { wid: i >= 0 ? i + 1 : null, urgency: Math.round((urg[t.id] || 0) * 1000) / 1000 }); }
function report(ctx, name, data, filter, cf = null) {
  const { out, paint, now, flags } = ctx;
  const lib = stateFor(ctx);
  const ws = workingSet(ctx, data, true);
  const R = M.REPORTS[name];
  const { rows, urg, limit } = M.runReport(name, data, filter, { active: lib.active, now, also: cf ? cf.test : null });
  let shown = rows;
  const pageRows = Math.max(5, (ctx.io.stdout.rows || 0) - 4);
  if (limit === "page" || (limit == null && R.page && ctx.io.stdout.isTTY && !flags.json && ctx.io.stdout.rows)) shown = rows.slice(0, pageRows);
  else if (typeof limit === "number") shown = rows.slice(0, limit);
  if (flags.json) { out(JSON.stringify(shown.map(t => taskJson(t, ws, urg)))); return 0; }
  const ctxNote = cf ? `\nContext '${term.clean(cf.name)}' is active (\`trellis context none\` shows every task).` : "";
  if (!shown.length) { out("No matches." + ctxNote); return rows.length ? 0 : 1; }
  out(renderTaskTable(name, shown, { data, ws, urg, active: lib.active, now, paint, width: ctx.cols }).join("\n"));
  out((shown.length < rows.length ? `\n${shown.length} of ${rows.length} tasks shown (add limit:${rows.length} to see all)` : `\n${shown.length} task${shown.length === 1 ? "" : "s"}`) + ctxNote);
  return 0;
}
/** count, calendar, summary, burndown, history, stats (src/cli/reports.js) on the tasks the filter and the context keep. */
function textReport(ctx, cmd, data, words, cf) {
  const { out, now, flags } = ctx;
  const Rp = require("./cli/reports");
  const lib = stateFor(ctx);
  let rest = words, start = null, months = 3;
  if (cmd === "calendar") { // calendar [YYYY-MM | YYYY | <month> <year>], then filter words
    const take = [];
    rest = words.filter(w => { let m; if ((m = /^(\d{4})-(\d{1,2})$/.exec(w)) && +m[2] >= 1 && +m[2] <= 12) { take.push(["m", +m[1], +m[2] - 1]); return false; } if (/^\d{4}$/.test(w) && +w >= 1900 && +w <= 2999) { take.push(["y", +w]); return false; } if (/^\d{1,2}$/.test(w) && +w >= 1 && +w <= 12) { take.push(["mo", +w - 1]); return false; } return true; });
    const y = take.find(x => x[0] === "y"), mo = take.find(x => x[0] === "mo"), ym = take.find(x => x[0] === "m");
    if (ym) { start = new Date(ym[1], ym[2], 1); months = 1; }
    else if (y && mo) { start = new Date(y[1], mo[1], 1); months = 1; }
    else if (y) { start = new Date(y[1], 0, 1); months = 12; }
    else if (mo) { start = new Date(now.getFullYear(), mo[1], 1); months = 1; }
  }
  const f = M.compileFilter(rest, { projects: data.projects, tasks: data.tasks, active: lib.active, now });
  const widened = f.wantsDone || f.wantsDeleted;
  const base = cmd === "stats" || /^(burndown|history)/.test(cmd) ? () => true : cmd === "calendar" ? M.isOpen : widened ? t => f.wantsDeleted || !t.deletedAt : t => !t.deletedAt;
  const list = data.tasks.filter(t => base(t) && f.test(t) && (!cf || cf.test(t)));
  if (cmd === "count") { out(String(list.length)); return 0; }
  const [kind, variant] = cmd.split(".");
  const opt = { now, paint: ctx.paint, width: ctx.cols || 80, active: lib.active, rows: Math.max(8, (ctx.io.stdout.isTTY && ctx.io.stdout.rows ? ctx.io.stdout.rows : 28) - 8) };
  const r = kind === "calendar" ? Rp.calendar(list, Object.assign(opt, { start, months }))
    : kind === "summary" ? Rp.summary(list, data, opt)
      : kind === "burndown" ? Rp.burndown(list, variant || "weekly", opt)
        : kind === "history" ? Rp.history(list, variant || "monthly", opt)
          : Rp.stats(list, data, opt);
  if (flags.json) { out(JSON.stringify(r.json)); return 0; }
  out(r.lines.join("\n"));
  if (cf) out(`\nContext '${term.clean(cf.name)}' is active (\`trellis context none\` shows every task).`);
  return 0;
}
/** Report table lines (also used by the TUI). */
function renderTaskTable(name, list, { data, ws, urg, active, now, paint, width, header = true }) {
  const R = M.REPORTS[name] || M.REPORTS.list;
  const C = term.clean;
  const cols = [{ key: "id", label: "ID", right: true, keep: true }];
  if (R.done) cols.push({ key: "uuid", label: "UUID", drop: 7 });
  cols.push({ key: "age", label: "Age", drop: 8 });
  if (R.status) cols.push({ key: "st", label: "St", drop: 5 });
  cols.push({ key: "p", label: "P", drop: 3 }, { key: "project", label: "Project", drop: 4 }, { key: "tags", label: "Tags", drop: 6 });
  if (name === "waiting") cols.push({ key: "wait", label: "Wait", drop: 2 });
  if (R.done) cols.push({ key: "end", label: "End", drop: 2 }); else cols.push({ key: "due", label: "Due", drop: 1 });
  cols.push({ key: "desc", label: "Description", flex: true, min: 16, keep: true });
  if (!R.done) cols.push({ key: "urg", label: "Urg", right: true, drop: 5 });
  const ST = { inbox: "I", next: "N", waiting: "W", someday: "S", reference: "R", done: "D", archived: "A" };
  const rows = list.map(t => {
    const i = ws.indexOf(t.id);
    const n = (t.comments || []).filter(c => c && c.text).length;
    const cells = {
      id: i >= 0 ? String(i + 1) : "-", uuid: t.id.slice(0, 8), age: M.ago(t.createdAt || now.getTime(), now), st: t.deletedAt ? "X" : ST[t.status] || "?",
      p: M.TP.letter(t.priority || 0) || "", project: C(M.projPath(data.projects, t.projectId).reverse().join(".")), tags: C((t.tags || []).join(" ")),
      wait: t.start ? M.relDate(t.start, now) : t.status === "waiting" ? "(waiting)" : "", due: t.due ? M.relDate(t.due, now) : "",
      end: t.completedAt || t.archivedAt || t.deletedAt ? M.ymd(new Date(t.completedAt || t.archivedAt || t.deletedAt)) : "",
      desc: C(t.title || "") + (n ? ` [${n}]` : ""), urg: M.isOpen(t) ? M.fmtUrg(urg[t.id]) : "",
    };
    let style = null; const cellStyle = {};
    if (!M.isOpen(t)) style = "gray";
    else if (Object.hasOwn(active, t.id)) style = "green bold";
    else if (M.overdue(t, now)) cellStyle.due = "red bold";
    else if (M.dueToday(t, now)) cellStyle.due = "yellow";
    if (M.isOpen(t) && (t.priority || 0) >= 3) cellStyle.p = "bold";
    if (style && cellStyle.due) delete cellStyle.due;
    return { cells, style, cellStyle };
  });
  return term.table(cols, rows, { width, paint, header });
}

function projects(ctx, data, filter) {
  const { out, paint } = ctx;
  const live = Object.values(data.projects).filter(p => !p.deletedAt);
  const q = filter.join(" ").toLowerCase();
  const list = live.map(p => {
    const ts = data.tasks.filter(t => t.projectId === p.id && !t.deletedAt);
    return { id: p.id, name: M.projPath(data.projects, p.id).reverse().join("."), status: p.status || "active", open: ts.filter(M.isOpen).length, done: ts.filter(M.isDone).length };
  }).filter(p => !q || p.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const none = data.tasks.filter(t => M.isOpen(t) && !t.projectId).length;
  if (ctx.flags.json) { out(JSON.stringify(list)); return 0; }
  if (!list.length) { out(`No projects. (${none} open tasks without a project)`); return 0; }
  const rows = list.map(p => ({ cells: { name: term.clean(p.name), open: String(p.open), done: String(p.done), status: term.clean(p.status) }, style: p.status !== "active" ? "gray" : null }));
  out(term.table([{ key: "name", label: "Project", flex: true, keep: true }, { key: "status", label: "Status", drop: 2 }, { key: "open", label: "Open", right: true }, { key: "done", label: "Done", right: true, drop: 1 }], rows, { width: ctx.cols, paint }).join("\n"));
  out(`\n${list.length} project${list.length === 1 ? "" : "s"}; ${none} open task${none === 1 ? "" : "s"} without a project`);
  return 0;
}
function tags(ctx, data, filter) {
  const { out, paint } = ctx;
  const count = new Map();
  for (const t of data.tasks) if (M.isOpen(t)) for (const g of t.tags || []) count.set(g, (count.get(g) || 0) + 1);
  const q = filter.join(" ").toLowerCase();
  const list = [...count].filter(([g]) => !q || String(g).toLowerCase().includes(q)).sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([tag, n]) => ({ tag, count: n }));
  if (ctx.flags.json) { out(JSON.stringify(list)); return 0; }
  if (!list.length) { out("No tags on open tasks."); return 0; }
  out(term.table([{ key: "tag", label: "Tag", flex: true, keep: true }, { key: "n", label: "Count", right: true }], list.map(x => ({ cells: { tag: term.clean(x.tag), n: String(x.count) } })), { width: ctx.cols, paint }).join("\n"));
  out(`\n${list.length} tag${list.length === 1 ? "" : "s"}`);
  return 0;
}

/** An interval as "YYYY-MM-DD HH:MM–HH:MM (N min)" in local time. */
function ivText(iv) {
  const f = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const d = new Date(iv.s); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${day} ${f(iv.s)}–${f(iv.e)} (${Math.round((iv.e - iv.s) / 60000)} min)`;
}
/** The info lines of one task (also the TUI's detail pane). */
function infoLines(t, { data, ws, active, now, width = 80, paint = term.painter(false) }) {
  const C = term.clean; const i = ws.indexOf(t.id);
  const urgTerms = M.isOpen(t) ? M.urgencyTerms(t, data.tasks, { projects: data.projects, active, settings: data.settings || {}, now }) : [];
  const urg = urgTerms.reduce((n, x) => n + x.value, 0);
  const date = v => (v ? `${C(v)}${M.isOpen(t) ? ` (${M.relDate(v, now)})` : ""}` : "");
  const stamp = ms => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");
  const rows = [
    ["ID", i >= 0 ? String(i + 1) : "-"], ["Task id", C(t.id)], ["UUID (Taskwarrior)", (t.ext && t.ext.system === "taskwarrior" && typeof t.ext.id === "string" && t.ext.id) || M.uuidFor(t.id)], ["Description", C(t.title || "")],
    ["Status", `${C(t.status || "")}${t.deletedAt ? " (deleted)" : ""}${t.cancelled ? " (cancelled)" : ""} — ${M.twStatus(t, now)}`],
    ["Project", C(M.projPath(data.projects, t.projectId).reverse().join("."))], ["Tags", C((t.tags || []).join(" "))], ["Contexts", C((t.contexts || []).map(x => "@" + x).join(" "))],
    ["Priority", t.priority ? `${t.priority}${M.TP.letter(t.priority) ? " (" + M.TP.letter(t.priority) + ")" : ""}` : ""], ["Due", date(t.due)], ["Scheduled", date(t.planned)], ["Wait (start)", date(t.start)],
    ["Recurrence", t.recurrence ? C(safeDescribe(t.recurrence)) : ""], ["Energy", C(t.energy || "")], ["Estimate", t.estimate ? `${t.estimate} min` : ""],
    ["Tracked", t.timeSpent ? `${Math.round(t.timeSpent)} min` : ""], ...TRK.intervals(t).map((iv, k) => [`Interval @${k + 1}`, ivText(iv)]), ["Started", Object.hasOwn(active, t.id) ? stamp(active[t.id]) + " (on this machine)" : ""],
    ["Entered", stamp(t.createdAt)], ["Modified", stamp(t.updatedAt)], ["Completed", stamp(t.completedAt)], ["Deleted", stamp(t.deletedAt)],
    ["Urgency", M.isOpen(t) ? M.fmtUrg(urg) : ""],
  ].filter(r => r[1] !== "");
  const lines = term.table([{ key: "k", label: "Name" }, { key: "v", label: "Value", flex: true, min: 20 }], rows.map(([k, v]) => ({ cells: { k, v } })), { width, paint });
  const sub = (h, list) => { if (!list.length) return; lines.push("", paint("bold", h)); list.forEach(l => term.wrap(l, Math.max(20, (width || 80) - 2)).forEach(x => lines.push("  " + x))); };
  sub("Notes", t.notes ? C(t.notes, { multiline: true }).split("\n") : []);
  sub("Checklist", (t.steps || []).filter(s => s && typeof s === "object").map(s => `[${s.done ? "x" : " "}] ${C(s.title || s.text || "")}`));
  sub("Annotations", (t.comments || []).filter(c => c && c.text).map(c => `${c.at ? M.ymd(new Date(c.at)) + " " : ""}${C(c.text)}`));
  if (urgTerms.length) sub("Urgency terms", urgTerms.filter(x => x.value).map(x => `${x.key.padEnd(12)} ${String(Math.round(x.factor * 100) / 100).padStart(5)} × ${String(x.coef).padStart(4)} = ${M.fmtUrg(x.value)}`));
  return lines;
}
const safeDescribe = r => { try { return M.QuickAdd.describeRule(r) || r.freq; } catch { return String(r.freq || "repeats"); } };
function info(ctx, data, tasks, ws) {
  const lib = stateFor(ctx);
  if (ctx.flags.json) { const urg = M.urgencies(data.tasks, { projects: data.projects, active: lib.active, settings: data.settings || {}, now: ctx.now }); ctx.out(JSON.stringify(tasks.length === 1 ? taskJson(tasks[0], ws, urg) : tasks.map(t => taskJson(t, ws, urg)))); return 0; }
  tasks.forEach((t, n) => { if (n) ctx.out(""); ctx.out(infoLines(t, { data, ws, active: lib.active, now: ctx.now, width: ctx.cols, paint: ctx.paint }).join("\n")); });
  return 0;
}

/* ---------- edit ---------- */
const EDIT_KEYS = ["title", "status", "project", "tags", "contexts", "priority", "due", "scheduled", "wait", "energy", "estimate"];
function editView(t, projectsById) {
  const C = term.clean;
  const v = {
    title: C(t.title || ""), status: t.status || "", project: C(M.projPath(projectsById, t.projectId).reverse().join(".")), tags: C((t.tags || []).join(", ")), contexts: C((t.contexts || []).join(", ")),
    priority: t.priority ? String(t.priority) : "0", due: t.due || "", scheduled: t.planned || "", wait: t.start || "", energy: t.energy || "", estimate: t.estimate == null ? "" : String(t.estimate),
  };
  const lines = ["# Edit the task, save and quit; lines starting with # are ignored. Leave a value empty to clear it.",
    "# status: inbox, next, waiting, someday, reference, done, archived · priority: 0–5 or H, M, L · dates: YYYY-MM-DD[THH:MM], or fri, eom, now+2d",
    "# Notes go under 'notes: |', indented by two spaces.", ""];
  EDIT_KEYS.forEach(k => lines.push(`${k}: ${v[k]}`));
  lines.push("notes: |");
  C(t.notes || "", { multiline: true }).split("\n").forEach(l => lines.push("  " + l));
  return lines.join("\n") + "\n";
}
/** Parse the edited text (no YAML library: key: value lines and one indented notes block). */
function parseEditView(text) {
  const out = {}; let inNotes = false; const notes = [];
  String(text).replace(/\r\n?/g, "\n").split("\n").forEach((line, i) => {
    if (inNotes) { if (/^ {2}/.test(line) || line === "") { notes.push(line.slice(2)); return; } inNotes = false; }
    if (/^\s*#/.test(line) || !line.trim()) return;
    const m = /^([a-z]+):(?: (.*)|)$/.exec(line.trimEnd());
    if (!m) throw new CliError(`line ${i + 1} is not 'name: value': ${term.clean(line).slice(0, 60)}`, 2);
    if (m[1] === "notes") { if ((m[2] || "").trim() !== "|") { notes.push(m[2] || ""); } inNotes = true; return; }
    if (!EDIT_KEYS.includes(m[1])) throw new CliError(`line ${i + 1}: unknown field '${m[1]}'`, 2);
    out[m[1]] = (m[2] || "").trim();
  });
  while (notes.length && notes[notes.length - 1] === "") notes.pop();
  out.notes = notes.join("\n");
  return out;
}
async function edit(ctx, data, t, ver) {
  const { io, out, now, flags } = ctx;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-edit-"));
  const file = path.join(dir, flags.json ? "task.json" : "task.yaml");
  const json = flags.json;
  const original = json ? JSON.stringify({ title: t.title || "", notes: t.notes || "", status: t.status, projectId: t.projectId || null, tags: t.tags || [], contexts: t.contexts || [], priority: t.priority || 0, due: t.due || null, planned: t.planned || null, start: t.start || null, energy: t.energy || null, estimate: t.estimate == null ? null : t.estimate }, null, 2) + "\n" : editView(t, data.projects);
  fs.writeFileSync(file, original, { mode: 0o600 });
  try {
    if (io.editor) await io.editor(file);
    else {
      const cmd = String(io.env.VISUAL || io.env.EDITOR || "vi").trim().split(/\s+/);
      const r = spawnSync(cmd[0], cmd.slice(1).concat([file]), { stdio: "inherit" });
      if (r.error || r.status !== 0) throw new CliError(`the editor (${term.clean(cmd[0])}) did not exit cleanly; nothing changed`);
    }
    const text = fs.readFileSync(file, "utf8");
    if (text.length > 1024 * 1024) throw new CliError("the edited file is too large");
    if (text === original) { out("No changes."); return null; }
    let patch = {};
    if (json) {
      let v; try { v = safeJsonParse(text, { maxDepth: 8 }); } catch { throw new CliError("the edited file is not valid JSON; nothing changed", 2); }
      if (!v || typeof v !== "object" || Array.isArray(v)) throw new CliError("the edited JSON must be an object", 2);
      for (const k of ["title", "notes", "status", "projectId", "tags", "contexts", "priority", "due", "planned", "start", "energy", "estimate"]) if (Object.hasOwn(v, k) && JSON.stringify(v[k]) !== JSON.stringify(t[k] === undefined ? null : t[k])) patch[k] = v[k];
    } else {
      const v = parseEditView(text);
      const cur = parseEditView(original);
      const words = [];
      const dateKeys = { due: "due", scheduled: "planned", wait: "start" };
      for (const k of EDIT_KEYS) {
        if (v[k] === undefined || v[k] === cur[k]) continue;
        if (k === "title") { if (!v.title) throw new CliError("the title can't be empty", 2); patch.title = v.title; }
        else if (k === "status") words.push(`status:${v.status}`);
        else if (k === "project") patch.projectId = v.project ? await projectId(ctx, data, v.project) : null;
        else if (k === "tags" || k === "contexts") patch[k] = [...new Set(v[k].split(/[,\s]+/).map(x => x.replace(/^[@#+]/, "").toLowerCase()).filter(Boolean))];
        else if (k === "priority") words.push(`priority:${v.priority === "0" ? "" : v.priority}`);
        else if (dateKeys[k]) { const m = M.parseMods([`${k === "wait" ? "wait" : k}:${v[k]}`], { now }); Object.assign(patch, m.set); }
        else words.push(`${k}:${v[k]}`);
      }
      if (words.length) Object.assign(patch, M.parseMods(words, { now }).set);
      if (v.notes !== cur.notes) patch.notes = v.notes;
    }
    if (!Object.keys(patch).length) { out("No changes."); return null; }
    const was = before(t, patch);
    const r = await ctx.backend.patch(t.id, patch, ver);
    const task = r.task || r;
    out(`Edited task ${title(task)} (${Object.keys(patch).join(", ")}).`);
    return { op: "edit", id: t.id, title: t.title, before: was, base: t.updatedAt, after: task.updatedAt };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { main, parseArgv, splitCommand, runCommand, RUN, UNDO, BULK_CMDS, renderTaskTable, infoLines, editView, parseEditView, stateFor, workingSet, journal, makeContext, backendFor, HELP };

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { process.stderr.write("trellis: " + term.clean(e && e.message) + "\n"); process.exitCode = 1; });
}
