#!/usr/bin/env node
/* Generates app/lib/<name>.js from the ES module app/src/lib/<name>.js (docs/REFACTOR-PLAN.md "ES modules for lib/").
 *
 * The page has no build step: app/index.html loads lib/ files as classic <script> tags (from disk too, where Chromium
 * refuses module scripts), and Node (the tests, the server's vendor/ copies) require() them. So each generated file keeps
 * the shape the hand-written one had: one global (a top-level const shared by the page's scripts, or a property of the
 * global object for the files that were UMD), module.exports in Node, and the same public object. A source may also
 * import a third-party library that scripts/lib-bundle.js writes into app/lib, as "../bundled/<name>.js" (BUNDLED). The source is a real
 * ES module: named exports plus a default export (the public object); its imports of sibling lib modules become, in the
 * generated file, the sibling's page global or require("./sibling.js") in Node.
 *
 * The transform is a text splice over TypeScript's parse of the source (the typescript devDependency), not an emit:
 *   import X from "./y.js"          → const X = <y's global, else require("./y.js")>;  (also {a, b as c} and * as X)
 *   export { a, b as c };          → removed (the default export lists the same values)
 *   export const / function / class → the declaration without "export"
 *   export default <expr>;         → return <expr>;  (must be the module's last statement)
 * then comments are stripped (scripts/strip-comments.js, as every build does; the documentation lives in the source)
 * and the body is wrapped in an arrow function (the module scope). The code stays byte for byte as written, so the
 * start-up weight (app/test/startup.test.js) does not grow. ts.transpileModule's CommonJS emit is not used: it reprints
 * every line and adds __esModule / exports.x boilerplate, several KB over the start-up budget.
 *
 * Run: node scripts/esm-lib.js (writes the generated files), node scripts/esm-lib.js --check (CI: exit 1 when any
 * generated file is stale or missing, or app/lib has a file with no source). Tests: scripts/esm-lib.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { strip } = require("./strip-comments.js");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "app", "src", "lib");
const OUT = path.join(ROOT, "app", "lib");

/* Each module's page global and how the generated file publishes it:
 *   const   "use strict"; const G = (() => {…})(); module.exports = G in Node (most files)
 *   global  G also becomes a property of the global object where there is no module (scripts reading globalThis.G)
 *   prop    no top-level binding: module.exports in Node, else a property of the global object (the former UMD files)
 *   both    module.exports in Node and always a property of the global object (lib/ics-expand.js)
 *   none    side effects only (lib/inbound-schemas.js registers shapes with lib/inbound.js)
 * extra: a line after the declaration (lib/sync-merge.js's page-wide SafeJSON). */
const LIBS = {
  "applock": { global: "AppLockCore" },
  "atrest": { global: "AtRestCore" },
  "bw-sources": { global: "TrellisBwSources", kind: "prop" },
  "bytes": { global: "TrellisBytes" },
  "common-passwords": { global: "TRELLIS_COMMON_PW", kind: "global" },
  "crdt-fields": { global: "TrellisCrdtFields" },
  "device-auth": { global: "TrellisDeviceAuth", kind: "global" },
  "doc-render": { global: "TrellisDocRender" },
  "docmodel": { global: "TrellisDocModel" },
  "edgeless-geom": { global: "TrellisEdgelessGeom" },
  "edgeless-model": { global: "TrellisEdgeless" },
  "fileobj": { global: "FileObj" },
  "gc-mark": { global: "TrellisGcMark" },
  "hlc": { global: "TrellisHLC" },
  "ics-expand": { global: "TrellisIcsExpand", kind: "both" },
  "inbound": { global: "TrellisInbound" },
  "inbound-schemas": { kind: "none" },
  "kdf": { global: "TrellisKdf", kind: "global" },
  "live-text": { global: "TrellisLiveText" },
  "objmodel": { global: "ObjModel" },
  "odf": { global: "TrellisOdf" },
  "omniproject-source": { global: "TrellisOmniSource", kind: "prop" },
  "ooxml": { global: "TrellisOoxml" },
  "p2p-rdv": { global: "TrellisRdv" },
  "pass-strength": { global: "TrellisPassStrength", kind: "global" },
  "peer-proto": { global: "TrellisPeerProto" },
  "qr": { global: "TrellisQR" },
  "roster": { global: "TrellisRoster" },
  "search-rank": { global: "TrellisSearchRank", kind: "global" },
  "sync-delta": { global: "TrellisSyncDelta" },
  "sync-merge": { global: "TrellisSyncMerge", extra: "const SafeJSON = TrellisSyncMerge.safeJSON;" },
  "transport-sig": { global: "TrellisTransportSig" },
  "tw-prio": { global: "TwPrio", kind: "prop" },
  "tw-r2": { global: "TwR2Lib", kind: "prop" },
  "twb": { global: "TwbLib", kind: "prop" },
  "uda": { global: "TrellisUda", kind: "prop" },
  "urgency": { global: "UrgencyLib", kind: "prop" },
};
/* The third-party libraries scripts/lib-bundle.js writes into app/lib (no source here): file name → page global. A lib
 * module imports one as "../bundled/<name>.js" (app/src/bundled: the same library for Node's module loader). */
const BUNDLED = { hpke: "TrellisHpke", yjs: "TrellisY" };
const GLOBALS = new Set(Object.values(LIBS).map(l => l.global).filter(Boolean).concat("SafeJSON"));
const EXPORTS = 'if (typeof module === "object" && module) module.exports = ';

/** A sibling lib module as an expression: its page global when defined, else require() (Node), else undefined (a
 *  worker that imported this file alone; using the binding then fails, as a missing global would). */
function resolve(spec, from) {
  const m = /^\.\/([a-z0-9-]+)\.js$/.exec(spec);
  const b = /^\.\.\/bundled\/([a-z0-9-]+)\.js$/.exec(spec);
  if (b && BUNDLED[b[1]]) return `typeof ${BUNDLED[b[1]]} !== "undefined" ? ${BUNDLED[b[1]]} : typeof require === "function" ? require("./${b[1]}.js") : undefined`;
  if (!m || !LIBS[m[1]] || !LIBS[m[1]].global) throw new Error(`${from}: import "${spec}" is not a sibling lib module with a global`);
  const g = LIBS[m[1]].global;
  return `typeof ${g} !== "undefined" ? ${g} : typeof require === "function" ? require("${spec}") : undefined`;
}

/** The generated file for app/src/lib/<name>.js's source text. */
function generate(name, text) {
  const ts = require("typescript");
  const lib = LIBS[name];
  if (!lib) throw new Error(`app/src/lib/${name}.js has no entry in scripts/esm-lib.js LIBS`);
  const file = `app/src/lib/${name}.js`;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const edits = []; // [start, end, replacement]
  const stmts = sf.statements;
  let hasDefault = false;
  const local = n => { if (GLOBALS.has(n)) throw new Error(`${file}: the import binding ${n} hides a lib global`); return n; };
  stmts.forEach((st, i) => {
    const at = [st.getStart(sf), st.getEnd()];
    if (ts.isImportDeclaration(st)) {
      const spec = st.moduleSpecifier.text, c = st.importClause, expr = resolve(spec, file), out = [];
      if (!c) throw new Error(`${file}: side-effect import "${spec}" is not supported`);
      if (c.isTypeOnly) { edits.push([...at, ""]); return; }
      if (c.name) out.push(`const ${local(c.name.text)} = ${expr};`);
      const nb = c.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) out.push(`const ${local(nb.name.text)} = ${expr};`);
      else if (nb && nb.elements.length) {
        const parts = nb.elements.filter(e => !e.isTypeOnly).map(e => (e.propertyName ? `${e.propertyName.text}: ${local(e.name.text)}` : local(e.name.text)));
        out.push(`const { ${parts.join(", ")} } = ${c.name ? c.name.text : expr};`);
      }
      edits.push([...at, out.join("\n")]);
    } else if (ts.isExportDeclaration(st)) {
      if (st.moduleSpecifier) throw new Error(`${file}: re-exports (export … from) are not supported`);
      edits.push([...at, ""]);
    } else if (ts.isExportAssignment(st)) {
      if (st.isExportEquals || i !== stmts.length - 1) throw new Error(`${file}: export default must be the last statement`);
      edits.push([at[0], st.expression.getStart(sf), "return "]); hasDefault = true;
    } else {
      const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) || [] : [];
      const ex = mods.find(m => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ex) {
        if (mods.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) throw new Error(`${file}: use "export default <expression>;" as the last statement`);
        let e = ex.getEnd(); while (/\s/.test(text[e])) e++;
        edits.push([ex.getStart(sf), e, ""]);
      }
    }
  });
  if ((lib.kind || "const") !== "none" && !hasDefault) throw new Error(`${file}: no default export (the public object)`);
  let body = text;
  for (const [a, b, r] of edits.sort((x, y) => y[0] - x[0])) body = body.slice(0, a) + r + body.slice(b);
  body = strip(body).replace(/^\s*\n/, "").replace(/\s+$/, "");
  const G = lib.global, kind = lib.kind || "const";
  const head = `// Generated from app/src/lib/${name}.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.\n`;
  if (kind === "none") return `${head}"use strict";\n(() => {\n${body}\n})();\n`;
  if (kind === "prop" || kind === "both") {
    const pub = kind === "prop" ? `${EXPORTS}api; else globalThis.${G} = api;` : `${EXPORTS}api; globalThis.${G} = api;`;
    return `${head}(api => { ${pub} })((() => {\n"use strict";\n${body}\n})());\n`;
  }
  return `${head}"use strict";\nconst ${G} = (() => {\n${body}\n})();\n${lib.extra ? lib.extra + "\n" : ""}${EXPORTS}${G};\n${kind === "global" ? `else globalThis.${G} = ${G};\n` : ""}`;
}

/** Files of app/lib that another generator writes (scripts/lib-bundle.js, from npm packages). */
const OTHER_GENERATED = Object.keys(BUNDLED).map(n => n + ".js");
/** [{name, out, text}] for every source, plus the names of app/lib files with no source. */
function plan() {
  const names = fs.readdirSync(SRC).filter(f => f.endsWith(".js")).map(f => f.slice(0, -3)).sort();
  const files = names.map(n => ({ name: n, out: path.join(OUT, n + ".js"), text: generate(n, fs.readFileSync(path.join(SRC, n + ".js"), "utf8")) }));
  const orphans = fs.readdirSync(OUT).filter(f => f.endsWith(".js") && !names.includes(f.slice(0, -3)) && !OTHER_GENERATED.includes(f));
  const unused = Object.keys(LIBS).filter(n => !names.includes(n));
  return { files, orphans, unused };
}

if (require.main === module) {
  const check = process.argv.includes("--check");
  const { files, orphans, unused } = plan();
  let bad = 0;
  for (const o of orphans) { console.error(`esm-lib: app/lib/${o} has no source app/src/lib/${o}`); bad++; }
  for (const u of unused) { console.error(`esm-lib: LIBS lists ${u}, which has no app/src/lib/${u}.js`); bad++; }
  for (const f of files) {
    const cur = fs.existsSync(f.out) ? fs.readFileSync(f.out, "utf8") : null;
    if (cur === f.text) continue;
    if (check) { console.error(`esm-lib: app/lib/${f.name}.js is stale: run node scripts/esm-lib.js`); bad++; }
    else { fs.writeFileSync(f.out, f.text); console.log(`esm-lib: wrote app/lib/${f.name}.js`); }
  }
  if (bad) process.exit(1);
  if (check) console.log(`esm-lib: ${files.length} generated lib files up to date`);
}

module.exports = { LIBS, generate, plan, resolve, SRC, OUT, BUNDLED };
