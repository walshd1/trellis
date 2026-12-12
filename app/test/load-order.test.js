/* Load-order check for the start-up scripts (app/index.html, scripts/startup-metrics.js startupScripts), ids LO-xx: no
 * start-up file may use, while it loads, a global that only a later start-up file declares. "While it loads" is the code
 * that runs when the script runs: its top level and the bodies of functions it calls at once ((function () { … })(),
 * (() => { … })(), !function () { … }()); code in other functions runs later and is not checked. A global is a top-level
 * function, var, let, const or class (scripts/bundle.js analyse()) or a window.X / globalThis.X / self.X assignment made
 * while loading. A name the file declares itself, a local of a function it runs at once, and a typeof probe are fine.
 * Known exceptions are listed in app/test/load-order-baseline.json, a list that may only shrink: a new one fails, one
 * that no longer occurs is printed so it can be removed. Run by scripts/run-tests.js --unit; node app/test/load-order.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { analyse } = require("../../scripts/bundle.js");
const { startupScripts, APP } = require("../../scripts/startup-metrics.js");

const BASELINE = path.join(__dirname, "load-order-baseline.json");
const WIN = new Set(["window", "globalThis", "self"]);
const S = ts.SyntaxKind;

const isFn = n => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n);
const unparen = e => { while (e && ts.isParenthesizedExpression(e)) e = e.expression; return e; };
/** The function an expression calls at once: (function () {})(), (() => {})(), (function () {}).call(this), !function () {}(). */
function calledAtOnce(n) {
  if (!ts.isCallExpression(n)) return null;
  let callee = unparen(n.expression);
  if (ts.isPropertyAccessExpression(callee) && /^(call|apply)$/.test(callee.name.text)) callee = unparen(callee.expression);
  return callee && (ts.isFunctionExpression(callee) || ts.isArrowFunction(callee)) ? callee : null;
}
/** Binding names in a binding pattern or identifier. */
function names(b, out) {
  if (!b) return out;
  if (ts.isIdentifier(b)) out.add(b.text);
  else if (ts.isObjectBindingPattern(b) || ts.isArrayBindingPattern(b)) for (const e of b.elements) if (!ts.isOmittedExpression(e)) names(e.name, out);
  return out;
}
/** Every name a run-at-once function body declares (params, var / let / const / function / class, catch bindings), not
 *  looking into functions it does not call at once. Block scoping is ignored, which can only hide a use, never invent one. */
function localsOf(fn, out = new Set()) {
  for (const p of fn.parameters || []) names(p.name, out);
  if (fn.name && ts.isFunctionExpression(fn)) out.add(fn.name.text);
  const walk = n => {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) names(n.name, out);
    if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n)) && n.name) out.add(n.name.text);
    if (ts.isCatchClause(n) && n.variableDeclaration) names(n.variableDeclaration.name, out);
    if (isFn(n) || ts.isClassLike(n)) return;
    ts.forEachChild(n, walk);
  };
  ts.forEachChild(fn.body, walk);
  return out;
}

/** What a file does while it loads: {uses: Map(name → line), assigns: Set(window.X names)}. */
function loadTimeUses(src) {
  const sf = ts.createSourceFile("x.js", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const uses = new Map(), assigns = new Set();
  const line = n => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n, locals) => {
    const once = calledAtOnce(n);
    if (once) {
      const inner = localsOf(once, new Set(locals));
      ts.forEachChild(n, c => (c === n.expression ? null : visit(c, locals))); // the arguments
      if (once.body) visit(once.body, inner);
      return;
    }
    if (isFn(n)) return; // a function that is not called at once runs later
    if (ts.isMethodDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n) || ts.isConstructorDeclaration(n)) return;
    if (ts.isTypeOfExpression(n) && ts.isIdentifier(unparen(n.expression))) return; // typeof X: a probe, never throws
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === S.EqualsToken) {
      const l = unparen(n.left);
      if (ts.isPropertyAccessExpression(l) && ts.isIdentifier(l.expression) && WIN.has(l.expression.text) && !locals.has(l.expression.text)) assigns.add(l.name.text);
    }
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const declName = p && (ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isClassDeclaration(p) || ts.isClassExpression(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p) || ts.isPropertySignature(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name === n;
      const member = p && ((ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isBindingElement(p) && p.propertyName === n) || (ts.isPropertyAssignment(p) && p.name === n));
      const label = p && (ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p));
      if (!declName && !member && !label && !locals.has(n.text) && !uses.has(n.text)) uses.set(n.text, line(n));
      return;
    }
    ts.forEachChild(n, c => visit(c, locals));
  };
  visit(sf, new Set());
  return { uses, assigns };
}

const files = startupScripts();
const info = files.map(f => {
  const src = fs.readFileSync(path.join(APP, f), "utf8");
  const a = analyse(src), l = loadTimeUses(src);
  return { file: f, declares: new Set([...a.fn, ...a.lex, ...a.vars, ...l.assigns]), uses: l.uses };
});
/** name → index of the first start-up file that declares it. */
const firstDecl = new Map();
info.forEach((x, i) => { for (const d of x.declares) if (!firstDecl.has(d)) firstDecl.set(d, i); });
const found = [];
info.forEach((x, i) => {
  for (const [name, ln] of x.uses) {
    const at = firstDecl.get(name);
    if (at != null && at > i && !x.declares.has(name)) found.push({ key: `${x.file} ${name}`, msg: `${x.file}:${ln} uses ${name} while loading, but ${info[at].file} (later) declares it` });
  }
});
found.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
const base = JSON.parse(fs.readFileSync(BASELINE, "utf8"));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("LO-01 no start-up file uses a global only a later start-up file declares (beyond the baseline)", () => {
  const known = new Set(base.exceptions);
  const fresh = found.filter(f => !known.has(f.key));
  assert.deepStrictEqual(fresh.map(f => f.msg), [], "load order: move the declaration earlier, or the use into a function that runs later (Hooks, a boot callback)");
});

ok("LO-02 the analysis sees load-time uses, skips later code, typeof probes and locals", () => {
  const r = loadTimeUses("var A = B + 1; function f() { return C; } (function () { var D = 1; use(E, D, typeof F); })(); window.G = 1; x.H; ({ I: 1 });");
  assert.deepStrictEqual([...r.uses.keys()].sort(), ["B", "E", "use", "window", "x"]);
  assert.deepStrictEqual([...r.assigns], ["G"]);
  assert.ok(files.length > 100 && info.every(x => x.declares instanceof Set), "the start-up scripts were read");
});

const gone = base.exceptions.filter(k => !found.some(f => f.key === k));
if (gone.length) console.log("  note: these load-order exceptions no longer occur; remove them from app/test/load-order-baseline.json: " + gone.join(", "));
console.log(`load-order.test.js: ${n} checks passed (${files.length} start-up scripts, ${found.length} known exception(s))`);
if (process.argv.includes("--list")) for (const f of found) console.log("  " + f.msg);
