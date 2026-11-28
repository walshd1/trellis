#!/usr/bin/env node
"use strict";
/**
 * `trellis`: a Taskwarrior-style command-line client and full-screen terminal UI for the Trellis Sync Server.
 * Works over SSH on a plain terminal; no dependencies beyond Node ≥ 22. Reference: server/README.md "Command line
 * (`trellis`)" and docs/cli.md. Modules: src/cli/{term,config,http,envelope,model,backends,tui}.js.
 *
 *   trellis login [URL]                 save the server address and token (token from a no-echo prompt, never argv)
 *   trellis [filter] [next]             the default report, most urgent first
 *   trellis [filter] list|all|completed|waiting|someday|projects|tags|export
 *   trellis add <text and modifications>
 *   trellis <ids> done|delete|start|stop|info|edit|modify <mods>|annotate <text>|denotate <text>
 *   trellis undo | trellis tui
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
const { safeJsonParse } = require("./security");

const VERSION = require("../package.json").version;
const READ_CMDS = new Set([...M.REPORT_NAMES, "projects", "tags", "export", "info"]);
const ID_CMDS = new Set(["done", "delete", "start", "stop", "modify", "annotate", "denotate", "edit", "info"]);
const OTHER_CMDS = new Set(["add", "log", "undo", "tui", "login", "logout", "help", "version", "key", "config"]);
const ALL_CMDS = new Set([...READ_CMDS, ...ID_CMDS, ...OTHER_CMDS]);
const ALIASES = { ls: "list", rm: "delete", del: "delete", mod: "modify", ann: "annotate", show: "info", complete: "done", "?": "help" };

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
/** Split words into {filter, cmd, args} the Taskwarrior way: <filter> <command> <arguments>. */
function splitCommand(words) {
  const i = words.findIndex(w => ALL_CMDS.has(w) || Object.hasOwn(ALIASES, w));
  if (i < 0) {
    if (words.length && M.parseIdWords(words)) return { filter: words, cmd: "info", args: [] }; // `trellis 3` = info
    return { filter: words, cmd: "next", args: [] };
  }
  const cmd = ALIASES[words[i]] || words[i];
  return { filter: words.slice(0, i), cmd, args: words.slice(i + 1) };
}

const HELP = `trellis ${VERSION} — Trellis tasks on the command line (Taskwarrior style)

Usage: trellis [options] [filter] [command] [arguments]

Reports (filter first; --json for JSON):
  trellis [next]          actionable tasks, most urgent first (the default)
  list                    every open task          all        every task, done and deleted too
  completed               done and archived        waiting    waiting-for and deferred tasks
  someday                 Someday / Maybe          projects   projects with open counts
  tags                    tags with counts         export     Taskwarrior JSON (task export format)
  <ids> info              every detail of a task (also: trellis 3)

Changes:
  add <text> [mods]       new task; the text is read with the server's quick add (your quick-add style)
  log <text> [mods]       add a task that is already done
  <ids> done | delete | start | stop
  <ids> modify <mods>     project:Home +tag -tag @ctx due:fri scheduled:mon wait:2026-12-01 priority:H
                          status:waiting description:"new title" (other words become the new title)
  <ids> annotate <text>   add a comment              <ids> denotate <text>   remove a matching comment
  <ids> edit              edit in $EDITOR (YAML-style; --json for JSON)
  undo                    revert the last change this client made (repeatable)
  tui                     full-screen view (press ? inside for keys)

Filters: project:Home +tag -tag @ctx due.before:fri due:today priority:H status:pending|completed|deleted|waiting
  uuid:<id> limit:<n|page>, free words, virtual tags (+OVERDUE +TODAY +ACTIVE …), or/and/() for grouping.
IDs: 3, 1-4, 2,5 (the working set the last report numbered), uuid:<prefix>, or a full task id.

Setup: trellis login [https://sync.example.com]   (token from a no-echo prompt; config ~/.config/trellis, mode 0600)
  env: TRELLIS_URL, TRELLIS_TOKEN, TRELLIS_PASSPHRASE (encrypted sync), TRELLIS_CONFIG_DIR, NO_COLOR
  logout | key forget (drop a stored encryption key)
Options: --json --color --no-color --insecure-http --encrypted --store-key --data-dir DIR [--namespace HEX] --url URL --yes
`;

/* ---------- main ---------- */
async function main(argv, io = {}) {
  io = Object.assign({ stdout: process.stdout, stderr: process.stderr, stdin: process.stdin, env: process.env, now: () => new Date(), fetchImpl: globalThis.fetch }, io);
  const out = s => io.stdout.write(s.endsWith("\n") ? s : s + "\n");
  const err = s => io.stderr.write(s.endsWith("\n") ? s : s + "\n");
  try {
    const { flags, words } = parseArgv(argv);
    if (flags.version) { out(VERSION); return 0; }
    const { filter, cmd, args } = splitCommand(words);
    if (flags.help || cmd === "help") { out(HELP); return 0; }
    if (cmd === "version") { out(VERSION); return 0; }
    const config = createConfig(io.env);
    const ctx = makeContext(flags, io, config, out, err);
    if (cmd === "login") return await login(ctx, args);
    if (cmd === "logout") { const c = config.load(); delete c.token; delete c.encKey; config.save(c); out("Logged out: the token (and any stored encryption key) was removed from " + config.file); return 0; }
    if (cmd === "key") { if (args[0] !== "forget") throw new CliError("usage: trellis key forget", 2); const c = config.load(); delete c.encKey; config.save(c); out("The stored encryption key was removed."); return 0; }
    if (cmd === "config") { const c = config.load(); out(`config: ${config.file}\nserver: ${c.url ? term.clean(c.url) : "(none)"}\ntoken: ${c.token ? "saved (hidden)" : "none"}\nencryption key: ${c.encKey ? "stored" : "not stored"}`); return 0; }
    ctx.backend = backendFor(ctx);
    if (cmd === "tui") return await require("./cli/tui").runTui({ backend: ctx.backend, ctx, input: io.stdin, output: io.stdout, env: io.env, signals: io.stdin === process.stdin });
    return await runCommand(ctx, cmd, filter, args);
  } catch (e) {
    if (e instanceof CliError) { err("trellis: " + term.clean(e.message)); return e.exitCode || 1; }
    if (e && e.status && e.message) { err("trellis: " + term.clean((e.extra && e.extra.message) || e.message)); return 1; } // the server's record operations (local / encrypted)
    err("trellis: unexpected error: " + term.clean(e && e.message ? e.message : String(e)));
    return 1;
  }
}

function makeContext(flags, io, config, out, err) {
  const paint = term.painter(term.colorOn(io.stdout, io.env, flags.color));
  const cols = flags.width > 0 ? flags.width : io.stdout.isTTY ? io.stdout.columns || 80 : Number(io.env.COLUMNS) || 0;
  const ask = q => {
    if (!io.stdin.isTTY) throw new CliError("this sync space is end-to-end encrypted: set TRELLIS_PASSPHRASE, or run on a terminal to be asked", 2);
    return promptSecret(q, { input: io.stdin, output: io.stderr });
  };
  return { flags, io, config, out, err, paint, cols, ask, now: io.now() };
}

function backendFor(ctx) {
  const { flags, io, config } = ctx;
  if (flags.dataDir) return B.localBackend({ dataDir: flags.dataDir, namespace: flags.namespace, token: io.env.TRELLIS_TOKEN || "", config, env: io.env, ask: ctx.ask });
  const envBoth = io.env.TRELLIS_URL && io.env.TRELLIS_TOKEN;
  const c = envBoth && !flags.url ? {} : config.load();
  const url = flags.url || io.env.TRELLIS_URL || c.url;
  const token = io.env.TRELLIS_TOKEN || c.token;
  if (!url) throw new CliError("no server: run `trellis login https://your-sync-server`, or set TRELLIS_URL and TRELLIS_TOKEN", 2);
  const client = createClient({ url, token, insecureHttp: !!(flags.insecureHttp || c.insecureHttp), fetchImpl: io.fetchImpl, warn: ctx.err });
  const enc = () => B.encryptedBackend(client, { token, config, env: io.env, ask: ctx.ask, storeKey: !!flags.storeKey });
  if (flags.encrypted) return enc();
  // the REST API until a task route answers 409 {encrypted: true}: then the encrypted snapshot path, for the rest of the run
  const rest = B.restBackend(client, { token });
  let cur = rest;
  const auto = { get kind() { return cur.kind; }, get key() { return cur.key; }, get writable() { return cur.writable; }, get describe() { return cur.describe; } };
  for (const m of ["load", "add", "patch", "complete", "remove", "reopen", "restore", "addComment", "removeComment", "createProject"]) {
    auto[m] = async (...a) => {
      try { return await cur[m](...a); }
      catch (e) { if (cur === rest && e instanceof ApiError && e.status === 409 && e.body && e.body.encrypted) { cur = enc(); return cur[m](...a); } throw e; }
    };
  }
  auto.refresh = () => { if (cur.refresh) cur.refresh(); };
  return auto;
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
  const client = createClient({ url: base, token, insecureHttp: !!flags.insecureHttp, fetchImpl: io.fetchImpl, warn: ctx.err });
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

/* ---------- state: working set, undo journal, started tasks ---------- */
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

/* ---------- commands ---------- */
const title = t => `'${term.clean(t.title || "").slice(0, 80)}'`;
/** picked: tasks chosen already (the TUI's selection) instead of id words. */
async function runCommand(ctx, cmd, filter, args, picked = null) {
  const { out, backend, flags } = ctx;
  if (cmd === "undo") return undo(ctx);
  if (cmd === "add" || cmd === "log") return add(ctx, args, cmd === "log");
  if (!backend.writable && !READ_CMDS.has(cmd)) throw new CliError(`${cmd}: ` + "this backend is read-only (" + backend.describe + ")", 2);
  const data = await backend.load();
  const now = ctx.now; const lib = stateFor(ctx);
  const words = filter.concat(cmd === "info" ? [] : args); // a report takes filter words before and after its name (`trellis list +home`)
  if (M.REPORTS[cmd]) return report(ctx, cmd, data, words);
  if (cmd === "projects") return projects(ctx, data, words);
  if (cmd === "tags") return tags(ctx, data, words);
  if (cmd === "export") {
    const f = M.compileFilter(words, { projects: data.projects, tasks: data.tasks, active: lib.active, now });
    const list = data.tasks.filter(t => (f.wantsDeleted || !t.deletedAt) && f.test(t)); // done tasks too; deleted ones with status:deleted
    out(JSON.stringify(M.twExport(list, data.projects), null, flags.json ? 0 : 1));
    return 0;
  }
  // id commands: ids before the command (Taskwarrior) or right after it
  let idWords = filter, rest = args;
  if (!picked && !idWords.length) { const n = args.findIndex(w => !M.parseIdWords([w])); idWords = n < 0 ? args : args.slice(0, n); rest = n < 0 ? [] : args.slice(n); }
  const refs = picked ? [] : idWords.length ? M.parseIdWords(idWords) : null;
  if (!picked && (!refs || !refs.length)) throw new CliError(`${cmd} needs task ids (for example: trellis 3 ${cmd})`, 2);
  const ws = workingSet(ctx, data, false);
  const tasks = picked ? picked.map(p => data.tasks.find(t => t.id === p.id)).filter(Boolean) : M.resolveIds(refs, data.tasks, ws);
  if (!tasks.length) throw new CliError("that task is gone (reload the list)", 2);
  const num = t => { const i = ws.indexOf(t.id); return i >= 0 ? String(i + 1) : t.id.slice(0, 8); };
  if (cmd === "info") return info(ctx, data, tasks, ws);
  if (tasks.length > 3 && ["done", "delete", "modify"].includes(cmd) && !(await confirm(ctx, `This command will change ${tasks.length} tasks. Proceed? (y/N) `))) { out("No changes made."); return 1; }
  const ops = [];
  try {
    for (const t of tasks) {
      const ver = data.versions[t.id];
      if (cmd === "done") {
        if (M.isDone(t)) { out(`Task ${num(t)} ${title(t)} is already done.`); continue; }
        const r = await backend.complete(t.id, ver);
        ops.push({ op: "done", id: t.id, title: t.title, status: t.status, after: r.task.updatedAt, nextId: r.next ? r.next.id : null });
        delete lib.active[t.id];
        out(`Completed task ${num(t)} ${title(t)}.` + (r.next ? ` The next occurrence was created${r.next.due ? ` (due ${term.clean(r.next.due)})` : ""}.` : ""));
      } else if (cmd === "delete") {
        if (t.deletedAt) { out(`Task ${num(t)} ${title(t)} is already deleted.`); continue; }
        if (!(await confirm(ctx, `Delete task ${num(t)} ${title(t)}? (y/N) `))) { out(`Task ${num(t)} not deleted.`); continue; }
        await backend.remove(t.id);
        ops.push({ op: "delete", id: t.id, title: t.title });
        delete lib.active[t.id];
        out(`Deleted task ${num(t)} ${title(t)} (in Trash; \`trellis undo\` brings it back).`);
      } else if (cmd === "start") {
        if (!M.isOpen(t)) throw new CliError(`task ${num(t)} is not open`, 2);
        if (lib.active[t.id]) { out(`Task ${num(t)} ${title(t)} is already started.`); continue; }
        lib.active[t.id] = now.getTime(); ops.push({ op: "start", id: t.id, title: t.title });
        out(`Starting task ${num(t)} ${title(t)}.`);
      } else if (cmd === "stop") {
        const since = lib.active[t.id];
        if (!since) { out(`Task ${num(t)} ${title(t)} is not started.`); continue; }
        const min = Math.round((now.getTime() - since) / 60000);
        let after = null;
        if (min > 0) after = (await backend.patch(t.id, { timeSpent: (Number(t.timeSpent) || 0) + min }, ver)).updatedAt;
        delete lib.active[t.id];
        ops.push({ op: "stop", id: t.id, title: t.title, since, min, before: Number(t.timeSpent) || 0, after });
        out(`Stopped task ${num(t)} ${title(t)}${min > 0 ? ` (${min} min added to its tracked time)` : ""}.`);
      } else if (cmd === "modify") {
        const mods = M.parseMods(rest, { now });
        const patch = M.patchFor(t, mods);
        if (mods.project !== undefined) patch.projectId = mods.project === null ? null : await projectId(ctx, data, mods.project);
        if (!Object.keys(patch).length) throw new CliError("modify needs modifications (for example: trellis 3 modify due:fri +home)", 2);
        const before = Object.fromEntries(Object.keys(patch).map(k => [k, t[k] === undefined ? null : t[k]]));
        const r = await backend.patch(t.id, patch, ver);
        const task = r.task || r;
        ops.push({ op: "modify", id: t.id, title: t.title, before, after: task.updatedAt });
        out(`Modified task ${num(t)} ${title(task)}.`);
      } else if (cmd === "annotate") {
        const text = rest.join(" ").trim();
        if (!text) throw new CliError("annotate needs the text", 2);
        const r = await backend.addComment(t.id, text, ver);
        ops.push({ op: "annotate", id: t.id, title: t.title, commentId: r.comment.id, after: r.task.updatedAt });
        out(`Annotated task ${num(t)} ${title(t)}.`);
      } else if (cmd === "denotate") {
        const text = rest.join(" ").trim().toLowerCase();
        const cs = (t.comments || []).filter(c => c && typeof c.text === "string");
        const c = cs.find(x => x.text.toLowerCase() === text) || (text ? cs.find(x => x.text.toLowerCase().includes(text)) : cs[cs.length - 1]);
        if (!c) throw new CliError(`task ${num(t)} has no annotation matching that text`, 2);
        await backend.removeComment(t.id, c.id, ver);
        out(`Removed the annotation '${term.clean(c.text).slice(0, 60)}' from task ${num(t)}.`);
      } else if (cmd === "edit") {
        const r = await edit(ctx, data, t, ver);
        if (r) ops.push(r);
      }
    }
  } finally {
    if (ops.length) journal(ctx, { cmd, ops }); else ctx.config.saveState();
  }
  return 0;
}

async function confirm(ctx, q) {
  if (ctx.flags.yes || !ctx.io.stdin.isTTY) return true;
  const a = await promptLine(q, ctx.io);
  return /^y(es)?$/i.test(a);
}
async function projectId(ctx, data, name) {
  const p = M.projectByName(data.projects, name);
  if (p) return p.id;
  const leaf = String(name).split(".").pop();
  const np = await ctx.backend.createProject(leaf);
  data.projects[np.id] = np;
  ctx.out(`Created project '${term.clean(leaf)}'.`);
  return np.id;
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
  if (mods.addTags.length) { const p = await backend.patch(task.id, { tags: [...new Set((task.tags || []).concat(mods.addTags))] }); task = p.task || p; }
  if (log) { const r = await backend.complete(task.id); task = r.task || task; } // log: added and completed the Trellis way (completedAt, the done log)
  const ws = workingSet(ctx, data, false);
  let label = task.id.slice(0, 8);
  if (M.isOpen(task)) { ws.push(task.id); label = String(ws.length); }
  journal(ctx, { cmd: "add", ops: [{ op: "add", id: task.id, title: task.title }] });
  if (ctx.flags.json) { out(JSON.stringify(task)); return 0; }
  out(log ? `Logged task ${title(task)}.` : `Created task ${label}${task.title !== input ? ` ${title(task)}` : ""}.`);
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
  try {
    for (const op of entry.ops.slice().reverse()) {
      const t = byId.get(op.id); const ver = t ? data.versions[op.id] : undefined;
      const name = `'${term.clean(op.title || "").slice(0, 60)}'`;
      if (op.op === "add") { if (t && !t.deletedAt) await backend.remove(op.id); delete lib.active[op.id]; lines.push(`Removed the added task ${name} (it is in Trash).`); }
      else if (op.op === "delete") { await backend.restore(op.id); lines.push(`Restored task ${name}.`); }
      else if (op.op === "done") {
        if (changed(op)) throw new CliError(`task ${name} changed after it was completed; not undone`);
        if (op.nextId && byId.get(op.nextId) && !byId.get(op.nextId).deletedAt) await backend.remove(op.nextId);
        await backend.reopen(op.id, ["next", "inbox", "waiting", "someday"].includes(op.status) ? op.status : "next", ver);
        lines.push(`Reopened task ${name}${op.nextId ? " (and removed its next occurrence)" : ""}.`);
      } else if (op.op === "modify") {
        if (changed(op)) throw new CliError(`task ${name} changed after this client modified it; not undone`);
        await backend.patch(op.id, op.before, ver); lines.push(`Reverted the modification of task ${name}.`);
      } else if (op.op === "annotate") { await backend.removeComment(op.id, op.commentId, ver); lines.push(`Removed the annotation added to task ${name}.`); }
      else if (op.op === "start") { delete lib.active[op.id]; lines.push(`Task ${name} is no longer started.`); }
      else if (op.op === "stop") {
        if (op.min > 0) { if (changed(op)) throw new CliError(`task ${name} changed after it was stopped; not undone`); await backend.patch(op.id, { timeSpent: op.before }, ver); }
        lib.active[op.id] = op.since; lines.push(`Task ${name} is started again.`);
      } else if (op.op === "edit") {
        if (changed(op)) throw new CliError(`task ${name} changed after it was edited; not undone`);
        await backend.patch(op.id, op.before, ver); lines.push(`Reverted the edit of task ${name}.`);
      }
    }
  } catch (e) { lib.undo.push(entry); ctx.config.saveState(); throw e; }
  ctx.config.saveState();
  lines.forEach(l => out(l));
  return 0;
}

/* ---------- reports ---------- */
function taskJson(t, ws, urg) { const i = ws.indexOf(t.id); return Object.assign({}, t, { wid: i >= 0 ? i + 1 : null, urgency: Math.round((urg[t.id] || 0) * 1000) / 1000 }); }
function report(ctx, name, data, filter) {
  const { out, paint, now, flags } = ctx;
  const lib = stateFor(ctx);
  const ws = workingSet(ctx, data, true);
  const R = M.REPORTS[name];
  const { rows, urg, limit } = M.runReport(name, data, filter, { active: lib.active, now });
  let shown = rows;
  const pageRows = Math.max(5, (ctx.io.stdout.rows || 0) - 4);
  if (limit === "page" || (limit == null && R.page && ctx.io.stdout.isTTY && !flags.json && ctx.io.stdout.rows)) shown = rows.slice(0, pageRows);
  else if (typeof limit === "number") shown = rows.slice(0, limit);
  if (flags.json) { out(JSON.stringify(shown.map(t => taskJson(t, ws, urg)))); return 0; }
  if (!shown.length) { out("No matches."); return rows.length ? 0 : 1; }
  out(renderTaskTable(name, shown, { data, ws, urg, active: lib.active, now, paint, width: ctx.cols }).join("\n"));
  out(shown.length < rows.length ? `\n${shown.length} of ${rows.length} tasks shown (add limit:${rows.length} to see all)` : `\n${shown.length} task${shown.length === 1 ? "" : "s"}`);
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

/** The info lines of one task (also the TUI's detail pane). */
function infoLines(t, { data, ws, active, now, width = 80, paint = term.painter(false) }) {
  const C = term.clean; const i = ws.indexOf(t.id);
  const urgTerms = M.isOpen(t) ? M.urgencyTerms(t, data.tasks, { projects: data.projects, active, settings: data.settings || {}, now }) : [];
  const urg = urgTerms.reduce((n, x) => n + x.value, 0);
  const date = v => (v ? `${C(v)}${M.isOpen(t) ? ` (${M.relDate(v, now)})` : ""}` : "");
  const stamp = ms => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");
  const rows = [
    ["ID", i >= 0 ? String(i + 1) : "-"], ["Task id", C(t.id)], ["UUID (Taskwarrior)", M.uuidFor(t.id)], ["Description", C(t.title || "")],
    ["Status", `${C(t.status || "")}${t.deletedAt ? " (deleted)" : ""}${t.cancelled ? " (cancelled)" : ""} — ${M.twStatus(t, now)}`],
    ["Project", C(M.projPath(data.projects, t.projectId).reverse().join("."))], ["Tags", C((t.tags || []).join(" "))], ["Contexts", C((t.contexts || []).map(x => "@" + x).join(" "))],
    ["Priority", t.priority ? `${t.priority}${M.TP.letter(t.priority) ? " (" + M.TP.letter(t.priority) + ")" : ""}` : ""], ["Due", date(t.due)], ["Scheduled", date(t.planned)], ["Wait (start)", date(t.start)],
    ["Recurrence", t.recurrence ? C(safeDescribe(t.recurrence)) : ""], ["Energy", C(t.energy || "")], ["Estimate", t.estimate ? `${t.estimate} min` : ""],
    ["Tracked", t.timeSpent ? `${Math.round(t.timeSpent)} min` : ""], ["Started", Object.hasOwn(active, t.id) ? stamp(active[t.id]) + " (on this machine)" : ""],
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
    const m = /^([a-z]+):(?: (.*)|)$/.exec(line.replace(/\s+$/, ""));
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
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, t[k] === undefined ? null : t[k]]));
    const r = await ctx.backend.patch(t.id, patch, ver);
    const task = r.task || r;
    out(`Edited task ${title(task)} (${Object.keys(patch).join(", ")}).`);
    return { op: "edit", id: t.id, title: t.title, before, after: task.updatedAt };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { main, parseArgv, splitCommand, runCommand, renderTaskTable, infoLines, editView, parseEditView, stateFor, workingSet, journal, makeContext, backendFor, HELP };

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { process.stderr.write("trellis: " + term.clean(e && e.message) + "\n"); process.exitCode = 1; });
}
