"use strict";
/**
 * Taskwarrior-style settings for the `trellis` command-line client: an rc file in the config dir, `rc.<name>=<value>`
 * overrides on any command line, and user aliases.
 *
 * File: $TRELLISRC, else <config dir>/trellisrc (docs/cli.md "Settings and aliases"). One `name=value` per line, `#` starts a
 * comment, `include <file>` reads another file (relative to the including one; at most 4 deep). Refused (with a message)
 * when other users may write it or it belongs to someone else, since an alias decides what a command does.
 * Overrides: a word `rc.<name>=<value>` or `rc.<name>:<value>` before any `--` sets <name> for this run only.
 * Settings read:
 *   defaultwidth=<n>        table width when it can't be measured (pipes); --width wins
 *   color=on|off            colours (--color / --no-color win)
 *   bulk=<n>                ask before changing more than n tasks (0: never ask); default: the app's bulk-confirm setting
 *                           (Taskwarrior → "Confirm before changing more than"), else 3
 *   confirmation=on|off     off: no questions at all (as --yes)
 *   default.command=<words> the command `trellis` alone runs (default: next)
 *   context=<name>|none     the context for this run, instead of the one `trellis context <name>` chose
 *   alias.<name>=<words>    `trellis <name> …` runs `trellis <words> …` (alias.rm=delete, alias.overdue=list +OVERDUE)
 * readRc(file) → {values, errors}; splitOverrides(words) → {words, overrides}; expandAliases(words, values, isCommand) → words;
 * setRcValue(file, name, value|null) writes the file (0600, atomically).
 */
const fs = require("node:fs");
const path = require("node:path");
const { CliError, writeText } = require("./config");

const KNOWN = ["defaultwidth", "color", "bulk", "confirmation", "default.command", "context"];
const NAME = /^[a-z][a-z0-9_.-]{0,80}$/i;

/** The rc file path for a config dir and environment. */
const rcFile = (dir, env) => (env.TRELLISRC ? path.resolve(env.TRELLISRC) : path.join(dir, "trellisrc"));

/** Read an rc file (and its includes) → {values: {name: value}, warnings: []}. A missing file is empty. */
function readRc(file, depth = 0, values = {}, warnings = []) {
  let st;
  try { st = fs.statSync(file); } catch (e) { if (e.code === "ENOENT") return { values, warnings }; throw e; }
  if (!st.isFile()) throw new CliError(`${file} is not a regular file`, 2);
  if (process.platform !== "win32") {
    if (st.mode & 0o022) throw new CliError(`refusing to read ${file}: other users can change it (mode ${(st.mode & 0o777).toString(8).padStart(4, "0")}); run \`chmod 600 ${file}\``, 2);
    if (typeof process.getuid === "function" && st.uid !== process.getuid()) throw new CliError(`refusing to read ${file}: it belongs to another user`, 2);
  }
  if (st.size > 256 * 1024) throw new CliError(`${file} is too large`, 2);
  fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) return;
    const inc = /^include\s+(\S.*)$/.exec(line);
    if (inc) {
      if (depth >= 4) { warnings.push(`${file}:${i + 1}: includes nested too deeply`); return; }
      readRc(path.resolve(path.dirname(file), inc[1].trim().replace(/^"(.*)"$/, "$1")), depth + 1, values, warnings); return;
    }
    const m = /^([^=\s]+)\s*=(.*)$/.exec(line);
    if (!m || !NAME.test(m[1])) { warnings.push(`${file}:${i + 1}: not 'name=value'`); return; }
    values[m[1].toLowerCase()] = m[2].trim().replace(/^"(.*)"$/, "$1");
  });
  return { values, warnings };
}

/** Take the rc.<name>=<value> words out of the command line (before `--`). */
function splitOverrides(words) {
  const out = [], overrides = {};
  let literal = false;
  for (const w of words) {
    let m;
    if (!literal && w === "--") literal = true;
    if (!literal && (m = /^rc\.([^=:\s]+)[=:](.*)$/i.exec(w)) && NAME.test(m[1])) { overrides[m[1].toLowerCase()] = m[2]; continue; }
    out.push(w);
  }
  return { words: out, overrides };
}

/** Settings names the client does not know (they are ignored; the caller warns). */
const unknownNames = values => Object.keys(values).filter(k => !KNOWN.includes(k) && !/^alias\.[^.\s]+$/.test(k));

/**
 * Replace the first command word that is a user alias by its words (aliases of aliases, at most 5 levels). isCommand(word)
 * says whether a word is a built-in command or alias: those stop the search and are never redefined.
 */
function expandAliases(words, values, isCommand) {
  let cur = words.slice();
  for (let level = 0; level < 5; level++) {
    const i = cur.findIndex(w => isCommand(w) || Object.hasOwn(values, "alias." + String(w).toLowerCase()));
    if (i < 0 || isCommand(cur[i])) return cur;
    const repl = String(values["alias." + cur[i].toLowerCase()] || "").trim().split(/\s+/).filter(Boolean);
    if (!repl.length) return cur;
    cur = cur.slice(0, i).concat(repl, cur.slice(i + 1));
  }
  throw new CliError("an alias refers to itself (or nests more than 5 levels)", 2);
}

/** Set (value a string) or remove (null) one setting in the rc file, keeping its other lines. */
function setRcValue(file, name, value) {
  if (!NAME.test(name)) throw new CliError(`'${name}' is not a setting name`, 2);
  if (value != null && /[\r\n]/.test(value)) throw new CliError("a setting is one line", 2);
  let lines = [];
  try { lines = fs.readFileSync(file, "utf8").split(/\r?\n/); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const re = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=`, "i");
  const had = lines.findIndex(l => re.test(l));
  if (value == null) { if (had >= 0) lines.splice(had, 1); }
  else if (had >= 0) lines[had] = `${name}=${value}`;
  else { while (lines.length && lines[lines.length - 1] === "") lines.pop(); lines.push(`${name}=${value}`); }
  writeText(file, lines.join("\n").replace(/(?<!\n)\n*$/, "\n"));
  return had >= 0 || value != null;
}

/** "on" / "off" style values → boolean (undefined when not one of them). */
function onOff(v) {
  if (v == null) return undefined;
  const s = String(v).trim().toLowerCase();
  if (["on", "yes", "true", "1", "y"].includes(s)) return true;
  if (["off", "no", "false", "0", "n"].includes(s)) return false;
  return undefined;
}

module.exports = { KNOWN, rcFile, readRc, splitOverrides, unknownNames, expandAliases, setRcValue, onOff };
