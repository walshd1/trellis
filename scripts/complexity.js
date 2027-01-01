"use strict";
/**
 * How complex each function is: the number of ways through it (1, plus one for every if, loop, case, catch, ?:, &&, ||
 * and ??), not counting the functions inside it. A new function may have at most LIMIT; for the functions above it from
 * before the rule, scripts/complexity-baseline.json keeps, per file, how many there are and the largest, and neither
 * may grow.
 *
 *   node scripts/complexity.js                   the 30 most complex functions, with where they are
 *   node scripts/complexity.js --write-baseline  after splitting functions: lower the baseline (it never raises a number)
 *
 * Loaded by: people, and scripts/complexity.test.js (the check, CPX-01 to CPX-04).
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ts = require("typescript");

const ROOT = path.join(__dirname, "..");
const BASELINE = path.join(__dirname, "complexity-baseline.json");
const LIMIT = 20;
const SOURCES = ["app/js/*.js", "app/src/*.js", "server/src/*.js", "server/scripts/*.js", "scripts/*.js"];

const K = ts.SyntaxKind;
const BRANCHES = new Set([K.IfStatement, K.ForStatement, K.ForInStatement, K.ForOfStatement, K.WhileStatement, K.DoStatement, K.CaseClause, K.CatchClause, K.ConditionalExpression]);
const SHORT_CIRCUITS = new Set([K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken]);
const isFunction = n => ts.isFunctionLike(n) && !!n.body;
const isBranch = n => BRANCHES.has(n.kind) || (n.kind === K.BinaryExpression && SHORT_CIRCUITS.has(n.operatorToken.kind));

/** The complexity of one function node. */
function complexityOf(fn) {
  let count = 1;
  const visit = n => { if (isFunction(n)) return; if (isBranch(n)) count++; ts.forEachChild(n, visit); };
  visit(fn.body); // the body itself: "a => a && b" has no block
  return count;
}
/** What to call a function in a report: its own name, or the name it is assigned to. */
function nameOf(fn) {
  const named = fn.name || (fn.parent && fn.parent.name);
  return named && named.getText ? named.getText() : "(anonymous)";
}
/** Every function of a source text → [{name, line, complexity}]. */
function measure(text, file = "x.js") {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const visit = n => {
    if (isFunction(n)) out.push({ name: nameOf(n), line: source.getLineAndCharacterOfPosition(n.getStart()).line + 1, complexity: complexityOf(n) });
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}
/** The hand-written source files git knows or would add, without tests. */
function sourceFiles() {
  const list = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...SOURCES], { cwd: ROOT, encoding: "utf8" });
  return [...new Set(list.split("\n"))].filter(f => f && !f.endsWith(".test.js") && fs.existsSync(path.join(ROOT, f))).sort();
}
/** Every function of the repository above LIMIT → [{file, name, line, complexity}]. */
const overLimit = () => sourceFiles().flatMap(file => measure(fs.readFileSync(path.join(ROOT, file), "utf8"), file).filter(x => x.complexity > LIMIT).map(x => ({ file, ...x })));
/** The functions above LIMIT, summed per file → {file: {count, max}}. */
function perFile(list) {
  const out = {};
  for (const { file, complexity } of list) {
    const e = out[file] = out[file] || { count: 0, max: 0 };
    e.count++; e.max = Math.max(e.max, complexity);
  }
  return out;
}
/** What grew beyond the baseline → messages (empty: nothing). */
function grown(now, base) {
  return Object.entries(now).flatMap(([file, n]) => {
    const b = base[file] || { count: 0, max: LIMIT }, out = [];
    if (n.count > b.count) out.push(`${file}: ${n.count} functions have more than ${LIMIT} paths (baseline ${b.count})`);
    if (n.max > b.max) out.push(`${file}: a function has ${n.max} paths (baseline ${b.max})`);
    return out;
  });
}
const readBaseline = () => JSON.parse(fs.readFileSync(BASELINE, "utf8")).files;

/** The command line. */
function main(args) {
  const list = overLimit(), now = perFile(list);
  if (!args.includes("--write-baseline")) {
    for (const x of list.sort((a, b) => b.complexity - a.complexity).slice(0, 30)) console.log(`${String(x.complexity).padStart(4)}  ${x.file}:${x.line}  ${x.name}`);
    console.log(`${list.length} functions above ${LIMIT}`);
    return 0;
  }
  const worse = fs.existsSync(BASELINE) ? grown(now, readBaseline()) : [];
  if (worse.length) { console.error("not written: " + worse.join("\n")); return 1; }
  const rows = Object.keys(now).sort().map(f => `    ${JSON.stringify(f)}: ${JSON.stringify(now[f])}`);
  fs.writeFileSync(BASELINE, `{\n  "limit": ${LIMIT},\n  "files": {\n${rows.join(",\n")}\n  }\n}\n`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { LIMIT, measure, overLimit, perFile, grown, readBaseline };
