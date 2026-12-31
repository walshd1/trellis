#!/usr/bin/env node
/* Trellis bundler (no dependencies beyond the typescript devDependency's parser): turns a build folder's ~240 start-up
 * <script> tags and its lazily loaded files into a few minified, content-hashed bundles with the same run-time behaviour.
 * Used by scripts/build-web.js for every target (its --no-bundle flag skips it); docs/build.md explains the output.
 *
 *   node scripts/bundle.js DIR      bundle a build folder in place (DIR/index.html and DIR/js, DIR/lib, already stripped)
 *
 * Rules (each keeps what a file sees when it runs exactly as with one classic script per file):
 *   - Start-up: consecutive local <script src="js/…|lib/…"> tags with nothing but white space between them form a run; an
 *     inline script, a CDN or vendor script or any other element ends it. A run is cut into chunks of consecutive files
 *     of the same strictness (a strict chunk starts with its first file's own "use strict"; sloppy files never follow
 *     one), and a new chunk also starts before a file that would change what an earlier file of the chunk sees: a top-level
 *     function, let, const or class an earlier file probes (typeof X, window.X, globalThis.X, self.X, "X" in …; a hoisted
 *     function or a let in its dead zone would answer differently) or a name an earlier file declares where one of the two
 *     declarations is a function, let, const or class. No file is wrapped in a function: top-level let, const and class
 *     stay shared global lexical bindings. Files are joined with "\n;\n" so a file without a final semicolon cannot
 *     continue into the next.
 *   - Files that read document.currentScript or call Pipes.claimSecurity (js/core/ui-base.js and the security files: their
 *     identity is their script's URL) keep their own tag at their own path, and are never bundled.
 *   - Lazy groups (Lazy.group("id", {files: […]}), parsed by scripts/codemap.js lazyGroups): the files of a group that are in
 *     no other group, not at start-up and not named anywhere else (a "js/x.js" literal, lzJS("x")) form the group's bundle;
 *     a file between them that is not one of those cuts the group into consecutive runs, so the load order stays the
 *     same. Every other lazily loaded file (several groups, lzJS / lzSrc outside a group, a literal in a file that calls
 *     lzSrc) gets a bundle of its own. Each run is chunked like a start-up run.
 *   - window.TRELLIS_BUNDLES = {"<original src>": "<bundle src>"} (an inline script before the first app script) maps every
 *     lazily loaded file in a bundle to it; js/core/ui-base.js lzSrc / lzHint / lzUnhint map a src through it, so the files
 *     of one bundle share one load. Files nothing names statically keep loading from their own (stripped) path.
 *   - Minified token-safely: no renaming; indentation and blank lines go; a line break stays unless the token before it is
 *     ; { , ( [ or the one after it is } ) ] , ; (no automatic semicolon can depend on it there); a space stays only
 *     where two tokens would merge. Each bundle must compile (vm.Script); scripts/bundle.test.js checks that its token
 *     stream equals its files' token streams joined by ";".
 *   - Written as b/<name>.<sha256-8>.js with b/manifest.json (every bundle's files, kind and strictness, the map, and
 *     `covered`: the files whose code is reached only through bundles, which the service worker does not list).
 * API: bundle(dir, html, opts) → {html, manifest}; minify(src); tokens(src); analyse(src); chunk(files, infoOf);
 * startupCost(dir, html). Tests: scripts/bundle.test.js; scripts/build-web.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const vm = require("node:vm");
const { lazyGroups, lazyLoads } = require("./codemap.js");

let TS = null;
/** The typescript module (a devDependency), loaded on first use. */
const ts = () => TS || (TS = require("typescript"));
const parse = src => ts().createSourceFile("x.js", src, ts().ScriptTarget.Latest, true, ts().ScriptKind.JS);

/** The leaf tokens of src as the TypeScript parser reads them (so a regular expression, a template part and a division are
 *  told apart by the grammar, not guessed): [{text, start, end, kind}], comments and white space left out. */
function tokens(src, sf = parse(src)) {
  const S = ts().SyntaxKind, out = [];
  const walk = n => {
    if (n.kind >= S.FirstJSDocNode && n.kind <= S.LastJSDocNode) return;
    const ch = n.getChildren(sf);
    if (!ch.length) { const start = n.getStart(sf); if (n.end > start && n.kind !== S.EndOfFileToken) out.push({ text: src.slice(start, n.end), start, end: n.end, kind: n.kind }); return; }
    ch.forEach(walk);
  };
  walk(sf);
  return out;
}

const ID = c => /[\w$\\#\u0080-\uffff]/.test(c);
const OP = "+-*/%<>=!&|^~?.:@";
const NL = /[\n\r\u2028\u2029]/;
/** Whether tokens p and c, written with nothing between them, could scan differently (merge into one, start a comment,
 *  give a regular expression extra flags, make a number take a dot). */
function merges(p, c) {
  const S = ts().SyntaxKind, a = p.text[p.text.length - 1], b = c.text[0];
  if (ID(a) && ID(b)) return true;
  if (OP.includes(a) && OP.includes(b)) return true;
  if (p.kind === S.RegularExpressionLiteral && ID(b)) return true;
  if ((p.kind === S.NumericLiteral || p.kind === S.BigIntLiteral) && b === ".") return true;
  return a === "." && /\d/.test(b);
}
/** src without indentation, blank lines and needless spaces or line breaks (see the header); every token is kept as written,
 *  and comments that survived scripts/strip-comments.js (licences) stay where they are. */
function minify(src) {
  const toks = tokens(src); let out = "", prev = null;
  for (const t of toks) {
    const gap = src.slice(prev ? prev.end : 0, t.start);
    if (/\S/.test(gap)) out += prev ? gap : gap.trim() + "\n"; // a kept comment (or a #! line): as written
    else if (prev && gap) {
      const keepNl = NL.test(gap) && !";{,([".includes(prev.text[prev.text.length - 1]) && !"})],;".includes(t.text[0]);
      out += keepNl ? "\n" : merges(prev, t) ? " " : "";
    }
    out += t.text; prev = t;
  }
  const tail = src.slice(prev ? prev.end : 0);
  return /\S/.test(tail) ? out + tail.replace(/\s+$/, "") : out;
}

/** Names a binding pattern declares. */
function bound(n, out = []) {
  const T = ts();
  if (T.isIdentifier(n)) out.push(n.text);
  else if (T.isObjectBindingPattern(n) || T.isArrayBindingPattern(n)) n.elements.forEach(e => { if (!T.isOmittedExpression(e)) bound(e.name, out); });
  return out;
}
const WIN = new Set(["window", "globalThis", "self", "W", "G", "win", "global"]);
/**
 * What concatenation could change for one file: {strict, standalone, fn, lex, vars, typeofs, win, ins}.
 * fn / lex / vars: the top-level function, let / const / class and var names it declares (a var or a block-level function
 * inside a top-level block counts as var); typeofs / win / ins: names it probes with typeof X, window.X (or globalThis,
 * self, W, G …) and "X" in …, anywhere in the file. standalone: it reads document.currentScript or calls
 * Pipes.claimSecurity (its script's URL is its identity).
 */
function analyse(src) {
  const T = ts(), sf = parse(src);
  const r = { strict: false, standalone: /currentScript|claimSecurity\(/.test(src), fn: new Set(), lex: new Set(), vars: new Set(), typeofs: new Set(), win: new Set(), ins: new Set(), parseErrors: sf.parseDiagnostics.length };
  for (const st of sf.statements) {
    if (!T.isExpressionStatement(st) || !T.isStringLiteral(st.expression)) break;
    const raw = src.slice(st.expression.getStart(sf), st.expression.end);
    if (raw === '"use strict"' || raw === "'use strict'") { r.strict = true; break; }
  }
  const isFn = n => T.isFunctionDeclaration(n) || T.isFunctionExpression(n) || T.isArrowFunction(n) || T.isMethodDeclaration(n) || T.isConstructorDeclaration(n) || T.isGetAccessor(n) || T.isSetAccessor(n) || T.isClassStaticBlockDeclaration(n);
  const top = (n, nested) => { // declarations: the top level and the blocks under it (not functions or classes)
    if (T.isFunctionDeclaration(n)) { if (n.name) (nested ? r.vars : r.fn).add(n.name.text); return; }
    if (T.isClassDeclaration(n)) { if (n.name && !nested) r.lex.add(n.name.text); return; }
    if (T.isVariableStatement(n)) {
      const lexical = n.declarationList.flags & (T.NodeFlags.Let | T.NodeFlags.Const);
      if (!lexical || !nested) for (const d of n.declarationList.declarations) bound(d.name).forEach(x => (lexical ? r.lex : r.vars).add(x));
    }
    if (T.isVariableDeclarationList(n) && !(n.flags & (T.NodeFlags.Let | T.NodeFlags.Const))) n.declarations.forEach(d => bound(d.name).forEach(x => r.vars.add(x))); // for (var …)
    if (isFn(n) || T.isClassExpression(n)) return;
    T.forEachChild(n, c => top(c, true));
  };
  sf.statements.forEach(s => top(s, false));
  const probe = n => {
    if (T.isTypeOfExpression(n)) { let e = n.expression; while (T.isParenthesizedExpression(e)) e = e.expression; if (T.isIdentifier(e)) r.typeofs.add(e.text); }
    else if (T.isPropertyAccessExpression(n) && T.isIdentifier(n.expression) && WIN.has(n.expression.text) && T.isIdentifier(n.name)) r.win.add(n.name.text);
    else if (T.isElementAccessExpression(n) && T.isIdentifier(n.expression) && WIN.has(n.expression.text) && T.isStringLiteral(n.argumentExpression)) r.win.add(n.argumentExpression.text);
    else if (T.isBinaryExpression(n) && n.operatorToken.kind === T.SyntaxKind.InKeyword && T.isStringLiteral(n.left)) r.ins.add(n.left.text);
    T.forEachChild(n, probe);
  };
  probe(sf);
  return r;
}

const meets = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
/**
 * Cut files (in load order) into chunks that can be concatenated (see the header): [[file, …], …]. infoOf(file) →
 * analyse() of it. A standalone file is a chunk of its own, marked {standalone: true}.
 */
function chunk(files, infoOf) {
  const out = []; let cur = null;
  for (const f of files) {
    const a = infoOf(f);
    if (a.standalone) { out.push(Object.assign([f], { standalone: true })); cur = null; continue; }
    const fits = cur && cur.strict === a.strict
      && !meets(a.fn, cur.all) && !meets(a.lex, cur.all) && !meets(a.vars, cur.fnLex) // a name declared twice, not var + var
      && !meets(a.lex, cur.typeofs) && !meets(a.fn, cur.probes) && !meets(a.vars, cur.ins); // a later declaration an earlier file probes
    if (!fits) { cur = Object.assign([], { strict: a.strict, all: new Set(), fnLex: new Set(), typeofs: new Set(), probes: new Set(), ins: new Set() }); out.push(cur); }
    cur.push(f);
    for (const x of [...a.fn, ...a.lex]) { cur.all.add(x); cur.fnLex.add(x); }
    for (const x of a.vars) cur.all.add(x);
    for (const x of a.typeofs) { cur.typeofs.add(x); cur.probes.add(x); }
    for (const x of a.win) cur.probes.add(x);
    for (const x of a.ins) { cur.ins.add(x); cur.probes.add(x); }
  }
  return out;
}

const SEP = "\n;\n";
const LOCAL = /^\s+src="((?:js|lib)\/[^"?#]+\.js)"\s*$/;
/** Every .js file under dir/js and dir/lib → Map(path relative to dir → text), in sorted order. */
function sources(dir) {
  const out = new Map();
  const walk = (d, rel) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) { if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + "/"); else if (e.name.endsWith(".js")) out.set(rel + e.name, fs.readFileSync(path.join(d, e.name), "utf8")); } };
  walk(path.join(dir, "js"), "js/"); walk(path.join(dir, "lib"), "lib/");
  return out;
}
/** The start-up script runs of html: [{start, end, files}] (see the header). */
function startupRuns(html) {
  const runs = []; let run = null, last = -1;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
    const loc = !m[2].trim() && LOCAL.exec(m[1]);
    if (!loc) { run = null; continue; }
    if (!run || /\S/.test(html.slice(last, m.index).split(/<!--[\s\S]*?-->/).join(""))) runs.push(run = { start: m.index, end: 0, files: [] });
    run.files.push(loc[1]); run.end = last = m.index + m[0].length;
  }
  return runs;
}
/** html without its start-up script tags and preload block: what scripts/codemap.js lazyLoads reads as inline code. */
const inlineOf = html => html.replace(/<!-- w12c:preload:begin[\s\S]*?w12c:preload:end -->/, "").replace(/<link\b[^>]*>/g, "").split(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/).join("");
/** Files named statically outside Lazy groups (scripts/codemap.js lazyLoads: "js/x.js" literals, lzJS("x")), split by how:
 *  lz = loaded through lzJS("x") / lzSrc("…"), or named in a file that calls lzSrc (it may pass the name on); named = named
 *  by a literal that is neither an lzSrc argument nor a group's file list (another loader, a Worker, importScripts …). */
function namedFiles(srcs, html) {
  const all = [...srcs.values(), inlineOf(html)];
  const count = (re, f = x => x) => { const c = new Map(); for (const s of all) for (const m of s.matchAll(re)) c.set(f(m[1]), (c.get(f(m[1])) || 0) + 1); return c; };
  const lit = count(/["'`]((?:js|lib)\/[\w./-]+\.js)["'`]/g), call = count(/\blzSrc\(\s*["'`]((?:js|lib)\/[\w./-]+\.js)["'`]/g);
  const viaJS = count(/\blzJS\(\s*["'`]([\w./-]+)["'`]/g, x => "js/" + x + ".js");
  const grp = new Map(); for (const s of all) for (const g of lazyGroups(s)) for (const f of g.files) grp.set(f, (grp.get(f) || 0) + 1);
  const lz = new Set([...call.keys(), ...viaJS.keys()]), named = new Set();
  for (const [f, by] of Object.entries(lazyLoads(srcs, html))) {
    if (by.some(b => !/ Lazy\.group\("/.test(b) && srcs.has(b) && /\blzSrc\(/.test(srcs.get(b)))) lz.add(f);
    if ((lit.get(f) || 0) - (call.get(f) || 0) - (grp.get(f) || 0) > 0) named.add(f);
  }
  return { lz, named };
}
const hash8 = s => crypto.createHash("sha256").update(s).digest("hex").slice(0, 8);

/**
 * Bundle the build folder dir in place for the document html (a full page or the artifact fragment; dir/js and dir/lib
 * hold the stripped scripts). opts.keep: files that must stay reachable at their own path (the service worker's
 * importScripts). Writes dir/b/*.js and dir/b/manifest.json; the individual files stay as the fallback.
 * @returns {{html: string, manifest: object}} html with the start-up tags, preload links and TRELLIS_BUNDLES rewritten
 */
function bundle(dir, html, opts = {}) {
  const srcs = sources(dir), info = new Map(), mins = new Map();
  const infoOf = f => { if (!info.has(f)) info.set(f, analyse(srcs.get(f))); return info.get(f); };
  const minOf = f => { if (!mins.has(f)) mins.set(f, minify(srcs.get(f))); return mins.get(f); };
  const keep = new Set(opts.keep || []);
  const bdir = path.join(dir, "b"); fs.rmSync(bdir, { recursive: true, force: true }); fs.mkdirSync(bdir, { recursive: true });
  const manifest = { bundles: {}, startup: [], map: {}, covered: [] };
  const write = (name, files, kind, extra) => {
    const code = files.map(minOf).join(SEP) + SEP;
    try { new vm.Script(code, { filename: name }); } catch (e) { throw new Error(`bundle ${name} (${files.join(", ")}) does not compile: ${e.message}`, { cause: e }); }
    const rel = `b/${name}.${hash8(code)}.js`;
    fs.writeFileSync(path.join(dir, rel), code);
    manifest.bundles[rel] = Object.assign({ kind, strict: infoOf(files[0]).strict, files: files.slice(), bytes: Buffer.byteLength(code) }, extra);
    return rel;
  };
  // start-up
  const runs = startupRuns(html).filter(r => r.files.every(f => srcs.has(f)));
  const startupFiles = new Set(runs.flatMap(r => r.files));
  const { lz, named } = namedFiles(srcs, html);
  const bundled = new Set(); let k = 0, out = "", at = 0, preloads = [];
  for (const r of runs) {
    const tags = chunk(r.files, infoOf).map(c => {
      if (c.standalone) return `<script src="${c[0]}"></script>`;
      const rel = write(`startup-${++k}`, c, "startup"); c.forEach(f => bundled.add(f)); manifest.startup.push(rel); preloads.push(rel);
      return `<script src="${rel}"></script>`;
    });
    out += html.slice(at, r.start) + tags.join("\n"); at = r.end;
  }
  html = out + html.slice(at);
  // lazy groups
  const groups = []; for (const [f, s] of srcs) for (const g of lazyGroups(s)) groups.push(Object.assign(g, { by: f }));
  for (const g of lazyGroups(html)) groups.push(Object.assign(g, { by: "index.html" }));
  const inGroups = new Map(); for (const g of groups) for (const f of new Set(g.files)) inGroups.set(f, (inGroups.get(f) || 0) + 1);
  const ok = f => srcs.has(f) && !startupFiles.has(f) && !infoOf(f).standalone;
  const exclusive = f => ok(f) && inGroups.get(f) === 1 && !lz.has(f) && !named.has(f);
  const singles = new Set(), ids = {};
  for (const g of groups) {
    const n = (ids[g.id] = (ids[g.id] || 0) + 1), base = "lz-" + g.id + (n > 1 ? "-" + n : ""); let run = [], part = 0;
    const flush = () => { for (const c of run.length ? chunk(run, infoOf) : []) { const rel = write(part++ ? `${base}.${part}` : base, c, "group", { group: g.id }); c.forEach(f => { manifest.map[f] = rel; bundled.add(f); }); } run = []; };
    for (const f of g.files) { if (exclusive(f)) run.push(f); else { flush(); if (ok(f)) singles.add(f); } }
    flush();
  }
  for (const f of lz) if (ok(f)) singles.add(f);
  for (const f of [...singles].sort()) if (!manifest.map[f]) { manifest.map[f] = write("f-" + f.replace(/\.js$/, "").replace(/[^\w-]+/g, "-"), [f], "file"); bundled.add(f); }
  manifest.covered = [...bundled].filter(f => !named.has(f) && !keep.has(f)).sort();
  // the page: the map before the first app script, preload links for the start-up bundles in place of the files' own
  const map = Object.keys(manifest.map).sort().reduce((o, f) => ((o[f] = manifest.map[f]), o), {});
  manifest.map = map;
  if (Object.keys(map).length) {
    const first = html.search(/<script\b[^>]*\bsrc="(?:js|lib|b)\//i);
    if (first >= 0) html = html.slice(0, first) + `<script>window.TRELLIS_BUNDLES=${JSON.stringify(map)};</script>\n` + html.slice(first);
  }
  let placed = false;
  html = html.replace(/<link rel="preload" as="script" href="((?:js|lib)\/[^"]+)">\n?/g, (all, f) => {
    if (!bundled.has(f) || !startupFiles.has(f)) return all;
    if (placed) return ""; placed = true;
    return preloads.map(p => `<link rel="preload" as="script" href="${p}">\n`).join("");
  });
  fs.writeFileSync(path.join(bdir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  return { html, manifest };
}

/** What a page loads at start-up: {requests, raw, gzip, html} for html (its own bytes counted in raw and gzip) and every
 *  local script it names (src attributes, gzip level 9, each file on its own like an HTTP response). */
function startupCost(dir, html) {
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(m => m[1]).filter(s => !/^(https?:|\/\/)/i.test(s));
  const gz = b => zlib.gzipSync(b, { level: 9 }).length;
  let raw = Buffer.byteLength(html), gzip = gz(Buffer.from(html));
  for (const s of srcs) { const b = fs.readFileSync(path.join(dir, s)); raw += b.length; gzip += gz(b); }
  return { requests: srcs.length, raw, gzip, html: Buffer.byteLength(html) };
}

module.exports = { bundle, sources, minify, tokens, analyse, chunk, startupRuns, namedFiles, startupCost, merges, SEP };

if (require.main === module) {
  const dir = process.argv[2]; if (!dir) { console.error("usage: node scripts/bundle.js DIR   (a build folder: DIR/index.html, DIR/js, DIR/lib)"); process.exit(2); }
  const file = path.join(dir, "index.html");
  const r = bundle(dir, fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, r.html);
  console.log(`[bundle] ${Object.keys(r.manifest.bundles).length} bundles (${r.manifest.startup.length} at start-up), ${Object.keys(r.manifest.map).length} lazily loaded files mapped`);
}
