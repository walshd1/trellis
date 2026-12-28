#!/usr/bin/env node
/* Helm's `toYaml` (sigs.k8s.io/yaml → go-yaml v2) for the data the chart's PrometheusRule renders: maps with string keys,
 * lists and strings (package o-ops). Helm is not installed everywhere the rule files change, but the rendered manifests
 * deploy/k8s/<mode>/trellis.yaml embed the rules (values-<mode>.yaml turn the PrometheusRule on), and CI checks them
 * against a real `helm template` (scripts/k8s-render.js --check). This reproduces go-yaml v2's choices byte for byte
 * for that data: keys sorted, block sequences not indented under their key, multi-line strings as literal blocks
 * (|, |- or |+), single quotes when a plain scalar is not allowed, and folding at a space once the line is past column 80.
 *   node scripts/helm-toyaml.js           rewrite the PrometheusRule groups in deploy/k8s/{single,ha,cluster}/trellis.yaml
 *   node scripts/helm-toyaml.js --check   exit 1 when they differ from the rule files
 * Tests: deploy/test/observability.test.js (OOPS-B10: the committed manifests match, and the emitter reproduces them).
 * Scope: strings only (no numbers, booleans or nulls), as in deploy/observability/rules; anything else throws.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const YAML = require("yaml");

const ROOT = path.join(__dirname, "..");
const BEST_WIDTH = 80;
const MODES = ["single", "ha", "cluster"];

/** go-yaml v2's map key order for plain words (keyList.Less): letters compared as runes, digits as numbers. */
function keyLess(a, b) {
  const ar = [...a], br = [...b];
  let digits = false;
  for (let i = 0; i < ar.length && i < br.length; i++) {
    if (ar[i] === br[i]) { digits = /[0-9]/.test(ar[i]); continue; }
    const al = /\p{L}/u.test(ar[i]), bl = /\p{L}/u.test(br[i]);
    if (al && bl) return ar[i] < br[i];
    if (al || bl) return bl;
    let an, bn;
    if (digits) { an = 0; bn = 0; } else { an = -1; bn = -1; }
    // numbers compare by value (rare in our keys; kept simple)
    const am = /^[0-9]+/.exec(ar.slice(i).join("")), bm = /^[0-9]+/.exec(br.slice(i).join(""));
    if (am && bm) { an = Number(am[0]); bn = Number(bm[0]); if (an !== bn) return an < bn; }
    return ar[i] < br[i];
  }
  return ar.length < br.length;
}
const sortKeys = keys => keys.slice().sort((x, y) => (keyLess(x, y) ? -1 : keyLess(y, x) ? 1 : 0));

/** Strings go-yaml would read back as another type (bool, null, number, timestamp): emitted double-quoted. */
function resolvesNonString(s) {
  if (/^(y|Y|yes|Yes|YES|n|N|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF|null|Null|NULL|~|)$/.test(s)) return true;
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(s)) return true;
  if (/^[-+]?0x[0-9a-fA-F]+$/.test(s) || /^[-+]?0b[01]+$/.test(s) || /^[-+]?(\.inf|\.Inf|\.INF)$/.test(s) || /^(\.nan|\.NaN|\.NAN)$/.test(s)) return true;
  if (/^\d{4}-\d\d?-\d\d?([Tt ].*)?$/.test(s)) return true;
  return false;
}

/** yaml_emitter_analyze_scalar, reduced to what decides plain vs single-quoted in block context. */
function blockPlainAllowed(s) {
  if (!s.length) return false;
  if (/^\s|\s$/.test(s)) return false;
  if (s.startsWith("---") || s.startsWith("...")) return false;
  let block = false;
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i], next = chars[i + 1], spaceOrEnd = next === undefined || next === " " || next === "\t";
    if (i === 0) {
      if ("#,[]{}&*!|>'\"%@`".includes(c)) block = true;
      if ((c === "?" || c === ":") && spaceOrEnd) block = true;
      if (c === "-" && spaceOrEnd) block = true;
    } else {
      if (c === ":" && spaceOrEnd) block = true;
      if (c === "#" && (chars[i - 1] === " " || chars[i - 1] === "\t")) block = true;
    }
    if (c === "\t" || c.charCodeAt(0) < 0x20) return false;
  }
  return !block;
}

/** Emitter state: the output and the current column (go-yaml counts characters). */
function emitter() {
  const e = { out: "", column: 0 };
  e.write = s => { for (const ch of s) { e.out += ch; e.column = ch === "\n" ? 0 : e.column + 1; } };
  e.indent = n => { e.write("\n" + " ".repeat(n)); };
  return e;
}

/** A scalar value after "key:" (or "- "); indent = the column continuation lines take. */
function scalar(e, s, indent) {
  if (typeof s !== "string") throw new Error(`helm-toyaml: only strings are supported (got ${typeof s})`);
  if (s.includes("\n")) {
    // literal block: chomping indicator from the trailing newlines; an indentation indicator when it starts with a space
    const chomp = !s.endsWith("\n") ? "-" : s.endsWith("\n\n") ? "+" : "";
    const ind = /^[ \n]/.test(s) ? "2" : "";
    e.write(" |" + ind + chomp);
    const body = chomp === "" ? s.slice(0, -1) : chomp === "+" ? s.slice(0, -1) : s;
    for (const line of body.split("\n")) { e.write("\n"); if (line) e.write(" ".repeat(indent) + line); }
    return;
  }
  if (resolvesNonString(s)) { e.write(" " + JSON.stringify(s)); return; }
  const plain = blockPlainAllowed(s);
  e.write(plain ? " " : " '");
  const chars = [...s];
  let spaces = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === " ") {
      const inner = plain || (i > 0 && i < chars.length - 1);
      if (!spaces && e.column > BEST_WIDTH && inner && chars[i + 1] !== " ") e.indent(indent);
      else e.write(c);
      spaces = true;
    } else { e.write(!plain && c === "'" ? "''" : c); spaces = false; }
  }
  if (!plain) e.write("'");
}

/** A block node at `indent` (the column of its keys or dashes). first: already positioned after "- ". */
function node(e, v, indent, first) {
  if (Array.isArray(v)) {
    v.forEach((item, i) => {
      if (i > 0 || !first) e.indent(indent);
      e.write("-");
      if (item && typeof item === "object") { e.write(" "); node(e, item, indent + 2, true); } else scalar(e, item, indent + 2);
    });
    return;
  }
  sortKeys(Object.keys(v)).forEach((k, i) => {
    if (i > 0 || !first) e.indent(indent);
    e.write(k + ":");
    const x = v[k];
    if (Array.isArray(x)) node(e, x, indent, false); // sequences are not indented under their key
    else if (x && typeof x === "object") node(e, x, indent + 2, false);
    else scalar(e, x, indent + 2);
  });
}

/** toYaml(value) as Helm prints it (no trailing newline). */
function toYaml(v) {
  const e = emitter();
  node(e, v, 0, true);
  return e.out.replace(/^\n/, "");
}
/** nindent n: a newline, then every line indented by n. */
const nindent = (s, n) => "\n" + s.split("\n").map(l => " ".repeat(n) + l).join("\n");

/** The groups the chart's PrometheusRule renders: concat of the SLO and alert files' groups (templates/monitoring.yaml). */
function ruleGroups(dir = path.join(ROOT, "deploy", "helm", "trellis", "files", "rules")) {
  const read = f => YAML.parse(fs.readFileSync(path.join(dir, f), "utf8")).groups;
  return read("trellis-slo.rules.yml").concat(read("trellis-alerts.rules.yml"));
}
const START = "kind: PrometheusRule\n";
const GROUPS = "spec:\n  groups:";
/** A manifest's text with its PrometheusRule groups replaced by `groups` rendered (trailing whitespace stripped, as k8s-render). */
function replaceRules(text, groups) {
  const a = text.indexOf(START); if (a < 0) throw new Error("no PrometheusRule");
  const g = text.indexOf(GROUPS, a) + GROUPS.length;
  const end = text.indexOf("\n---\n", g);
  return text.slice(0, g) + nindent(toYaml(groups), 4).replace(/[ \t]+$/gm, "") + text.slice(end);
}

if (require.main === module) {
  const groups = ruleGroups();
  let bad = 0;
  for (const mode of MODES) {
    const file = path.join(ROOT, "deploy", "k8s", mode, "trellis.yaml");
    const cur = fs.readFileSync(file, "utf8"), want = replaceRules(cur, groups);
    if (process.argv.includes("--check")) { if (cur !== want) { console.error(`out of date: deploy/k8s/${mode}/trellis.yaml (node scripts/helm-toyaml.js)`); bad++; } }
    else if (cur !== want) { fs.writeFileSync(file, want); console.log(`updated deploy/k8s/${mode}/trellis.yaml`); }
  }
  process.exit(bad ? 1 : 0);
}
module.exports = { toYaml, nindent, ruleGroups, replaceRules };
