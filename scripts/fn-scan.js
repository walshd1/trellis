/* Shared parse for the duplicate-function and comment-coverage ratchets (scripts/dup-metrics.js, scripts/comment-metrics.js).
 * Parses every app/js and app/src/lib script (tests excluded; app/lib is generated from app/src/lib by scripts/esm-lib.js) with the TypeScript compiler API (the typescript devDependency
 * the type check already uses; nothing here runs in the app) and lists each file's module-level named functions:
 * function declarations and `const x = (…) =>` / `function` expressions at script top level or directly in a top-level
 * IIFE body. For each: name, line, bytes, normalised-token count, a hash of the body with locals renamed (two functions
 * with the same hash are copies of each other), whether a comment documents it, and a `// dup-ok: <reason>` marker.
 *
 * API: scan({srcs?}) → {files: {rel: {header, fns: [{name, line, bytes, tokens, hash, doc, dupOk}]}}}; srcs (tests) maps
 * a relative path to its source instead of reading app/. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");

const APP = path.join(__dirname, "..", "app");
const FN = new Set([ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.FunctionExpression, ts.SyntaxKind.ArrowFunction]);

/** Every app script (relative to app/, "/"-separated), tests excluded. */
function appFiles() {
  const out = [];
  const walk = d => { for (const e of fs.readdirSync(path.join(APP, d), { withFileTypes: true })) { const r = d + "/" + e.name; if (e.isDirectory()) walk(r); else if (e.name.endsWith(".js") && !/\.(test|smoke)\.js$/.test(e.name)) out.push(r); } };
  walk("js"); walk("src/lib");
  return out.sort();
}
/** The function's tokens with its own locals renamed $0, $1, … (property names and globals kept). */
function normalise(node, sf) {
  const locals = new Map();
  const declare = n => { if (!n) return; if (ts.isIdentifier(n)) { if (!locals.has(n.text)) locals.set(n.text, "$" + locals.size); } else if (ts.isObjectBindingPattern(n) || ts.isArrayBindingPattern(n)) n.elements.forEach(e => e.name && declare(e.name)); };
  (function collect(n) {
    if (ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) declare(n.name);
    if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n)) && n.name && n !== node) declare(n.name);
    if (ts.isCatchClause(n) && n.variableDeclaration) declare(n.variableDeclaration.name);
    ts.forEachChild(n, collect);
  })(node);
  const out = [];
  (function emit(n) {
    if (n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const kids = n.getChildren(sf);
    if (!kids.length) {
      if (n.kind === ts.SyntaxKind.EndOfFileToken) return;
      if (ts.isIdentifier(n)) { const p = n.parent; const prop = p && ((ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n)); out.push(!prop && locals.has(n.text) ? locals.get(n.text) : n.text); }
      else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(JSON.stringify(n.text));
      else out.push(n.getText(sf));
      return;
    }
    kids.forEach(emit);
  })(node.body || node);
  return out;
}
function fnName(node) {
  if (ts.isFunctionDeclaration(node)) return node.name ? node.name.text : null;
  const p = node.parent;
  return p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) ? p.name.text : null;
}
/** 0 = script top level, 1 = directly in a top-level IIFE body, 2 = anything deeper. */
function depthOf(node) {
  let d = 0, n = node.parent;
  while (n && !ts.isSourceFile(n)) {
    if (FN.has(n.kind)) {
      let p = n.parent; while (p && ts.isParenthesizedExpression(p)) p = p.parent;
      const iife = p && ts.isCallExpression(p) && (p.expression === n || (ts.isParenthesizedExpression(p.expression) && p.expression.expression === n));
      if (iife && d === 0) {
        let q = p.parent; while (q && (ts.isParenthesizedExpression(q) || ts.isVariableDeclaration(q) || ts.isVariableDeclarationList(q) || ts.isExpressionStatement(q) || ts.isVariableStatement(q) || ts.isPrefixUnaryExpression(q))) q = q.parent;
        if (q && ts.isSourceFile(q)) { d = 1; n = q; continue; }
      }
      return 2;
    }
    n = n.parent;
  }
  return d;
}
/** The statement that holds a declaration (its leading comments document it). */
function holder(node) { let n = node; while (n.parent && !ts.isSourceFile(n.parent) && !ts.isBlock(n.parent)) n = n.parent; return n; }
/** The comment that documents a declaration: one right before its statement (not the file header in front of a file's
 *  first statement), or a trailing comment on its first line. */
function docOf(text, node, sf) {
  const h = holder(node);
  let lead = ts.getLeadingCommentRanges(text, h.getFullStart()) || [];
  if (h === sf.statements[0]) lead = lead.slice(1);
  if (lead.length) return lead.map(r => text.slice(r.pos, r.end)).join("\n");
  const start = h.getStart(sf); const eol = text.indexOf("\n", start);
  const tr = ts.getTrailingCommentRanges(text, h.getEnd()) || [];
  if (tr.length && (eol < 0 || tr[0].pos < eol || text.slice(h.getEnd(), tr[0].pos).indexOf("\n") < 0)) return text.slice(tr[0].pos, tr[0].end);
  return "";
}
/** The file header: the comments before the first statement (or before the second, after "use strict"). */
function headerOf(text, sf) {
  const st = sf.statements; if (!st.length) return "";
  const at = i => (st[i] ? (ts.getLeadingCommentRanges(text, st[i].getFullStart()) || []).map(r => text.slice(r.pos, r.end)).join("\n") : "");
  const h = at(0); if (h) return h;
  return /^\s*["']use strict["']/.test(st[0].getText(sf)) ? at(1) : "";
}
function scanFile(rel, text) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const fns = [];
  (function visit(n) {
    if (FN.has(n.kind) && n.body) {
      const name = fnName(n);
      if (name && depthOf(n) <= 1) {
        const toks = normalise(n, sf); const doc = docOf(text, n, sf);
        const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
        const src = text.split("\n"); const near = (src[line - 2] || "") + "\n" + (src[line - 1] || "");
        const m = /\/\/\s*dup-ok:\s*(.+)$/m.exec(doc) || /\/\/\s*dup-ok:\s*(.+)$/m.exec(near);
        fns.push({ name, line, bytes: n.getEnd() - n.getStart(sf), tokens: toks.length, hash: crypto.createHash("sha1").update(toks.join(" ")).digest("hex").slice(0, 16), doc: !!doc && !/^\/\/\s*dup-ok:/.test(doc.trim()), dupOk: m ? m[1].trim() : null });
      }
    }
    ts.forEachChild(n, visit);
  })(sf);
  return { header: headerOf(text, sf), fns };
}
/** {files: {rel: {header, fns}}} for every app script (or for opts.srcs). */
function scan(opts = {}) {
  const srcs = opts.srcs || Object.fromEntries(appFiles().map(f => [f, fs.readFileSync(path.join(APP, f), "utf8")]));
  const files = {};
  for (const [rel, text] of Object.entries(srcs)) files[rel] = scanFile(rel, text);
  return { files };
}

module.exports = { scan, scanFile, appFiles, APP };
