#!/usr/bin/env node
/* Software bill of materials (CycloneDX 1.5 JSON) for a Trellis release.
 *   node scripts/sbom.js                 write dist/sbom.cdx.json
 *   node scripts/sbom.js --out <file>    write somewhere else ("-" = stdout)
 *   node scripts/sbom.js --part web      only the web app: its vendored libraries (SHA-384 pins) and CDN-loaded files
 *   node scripts/sbom.js --part server   only the sync server package: its npm packages (server/package-lock.json), the third-party files of
 *                                        server/vendor (hashed from disk, compared with their pins) and the web app it
 *                                        serves at "/"
 *   node scripts/sbom.js --all           all three in one run: dist/sbom.cdx.json, dist/sbom-web.cdx.json and
 *                                        dist/sbom-server.cdx.json; --out, --out-web and --out-server name other files
 *                                        (ci.yml and release.yml run this)
 * The container image's SBOM (SPDX, OS level) comes from anchore/sbom-action in .github/workflows/container.yml.
 * What it lists (one component tree under the "trellis" application, every version from the repository's own pins):
 *   - web app: the libraries scripts/build-web.js VENDOR copies into the builds (SHA-384 from the SRI pins), and the files
 *     the app loads from a CDN on first use without vendoring them (KaTeX with its SRI from js/notes/editor-core.js, the
 *     DejaVu fonts of js/io/pdf-unicode-writer.js, the Google Fonts families of index.html / js/settings/look-and-feel.js);
 *   - npm: every package in package-lock.json, desktop/package-lock.json and mobile/package-lock.json (SHA-512 from the
 *     lockfile integrity; dev-only tooling has scope "excluded", the root devDependencies that build-web vendors are listed
 *     again under the web app with scope "required");
 *   - server: trellis-sync-server and the packages of server/package-lock.json (a short list CI checks: scripts/server-deps.test.js);
 *   - desktop: every crate in desktop/src-tauri/Cargo.lock (SHA-256 checksums);
 *   - mobile: the Capacitor packages (mobile/package-lock.json). The Gradle and CocoaPods libraries of the generated native
 *     projects are not known until `npx cap add` runs, so they are not listed (a property on the mobile component says so).
 * Deterministic: the timestamp comes from SOURCE_DATE_EPOCH (else the last commit, else now) and the serial number is a
 * hash of the content, so the same tree gives the same file. Wired into .github/workflows/release.yml.
 * Tests: scripts/build-web.test.js ("SBOM ..." checks, including the --part documents).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const at = (...p) => path.join(ROOT, ...p);
const readJSON = f => JSON.parse(fs.readFileSync(f, "utf8"));
const b64hex = b64 => Buffer.from(b64, "base64").toString("hex");
const VCS = () => [{ type: "vcs", url: "https://github.com/walshd1/trellis" }]; // the repository, on each document's own component
const MIT = () => [{ license: { id: "MIT" } }]; // Trellis's own licence
const WEB_DESCRIPTION = "The Trellis web app (artifact, browser, PWA builds; the page inside the desktop and mobile shells)";
/** CycloneDX hash objects from an SRI / npm integrity string ("sha384-…", "sha512-…", several separated by spaces). */
function sriHashes(sri) {
  const alg = { sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512", sha1: "SHA-1" };
  return String(sri || "").split(/\s+/).filter(Boolean).map(s => { const [a, v] = s.split(/-(.+)/); return alg[a] ? { alg: alg[a], content: b64hex(v) } : null; }).filter(Boolean);
}
const prop = (name, value) => ({ name: `trellis:${name}`, value: String(value) });
/** The npm package URL for name@version (scoped names keep the @ encoded as %40). */
const npmPurl = (name, version) => `pkg:npm/${name.startsWith("@") ? "%40" + name.slice(1) : name}@${version}`;

/* ---------- web app ---------- */
/** Google Fonts family names in a css2 URL ("family=Inter:wght@400;500&family=…"). */
const fontFamilies = url => [...String(url).matchAll(/family=([^:&]+)/g)].map(m => decodeURIComponent(m[1].replace(/\+/g, " ")));
/** The web app's third-party code and assets: vendored libraries (scope required, or optional when the build may skip
 *  them) and CDN-loaded files that are never vendored. → components[] */
function webComponents() {
  const { VENDOR } = require("./build-web.js");
  const out = [], byPkg = new Map();
  for (const v of VENDOR) {
    const key = `${v.pkg}@${v.version}`;
    let c = byPkg.get(key);
    if (!c) {
      c = { type: "library", "bom-ref": `web:${key}`, name: v.pkg, version: v.version, purl: npmPurl(v.pkg, v.version), scope: v.optional ? "optional" : "required",
        externalReferences: [{ type: "distribution", url: `https://cdn.jsdelivr.net/npm/${v.pkg}@${v.version}/` }], properties: [prop("source", "scripts/build-web.js VENDOR (copied into dist/*/vendor, checked against its SRI)")], components: [] };
      byPkg.set(key, c); out.push(c);
    }
    c.components.push({ type: "file", "bom-ref": `web:${key}:${v.file}`, name: `vendor/${v.file}`, version: v.version, hashes: sriHashes(v.integrity), properties: [prop("from", v.from)] });
  }
  for (const c of out) if (c.components.length === 1) c.hashes = c.components[0].hashes; // one file: its hash is the library's
  // the npm packages scripts/lib-bundle.js joins into one file of app/lib each (HPKE, Yjs), at the versions package-lock.json pins
  const lock = readJSON(at("package-lock.json")).packages || {};
  for (const b of require("./lib-bundle.js").BUNDLES) for (const name of b.pkgs) {
    const e = lock["node_modules/" + name]; if (!e) continue;
    out.push({ type: "library", "bom-ref": `web:${name}@${e.version}`, name, version: e.version, purl: npmPurl(name, e.version), scope: "required", licenses: [{ expression: e.license || "MIT" }],
      hashes: sriHashes(e.integrity), externalReferences: [{ type: "distribution", url: e.resolved }], properties: [prop("source", `scripts/lib-bundle.js (its CommonJS files joined unchanged into lib/${b.file})`)] });
  }
  // CDN-only libraries with their SRI pins (js/notes/editor-core.js CDN + SRI tables)
  const ed = fs.readFileSync(at("app", "js", "notes", "editor-core.js"), "utf8");
  const katex = /KaTeX\/(\d+\.\d+\.\d+)\/katex\.min\.js/.exec(ed);
  if (katex) {
    const sri = k => (new RegExp(`\\b${k}: "(sha384-[^"]+)"`).exec(ed) || [])[1];
    out.push({ type: "library", "bom-ref": `web:katex@${katex[1]}`, name: "katex", version: katex[1], purl: npmPurl("katex", katex[1]), scope: "optional",
      externalReferences: [{ type: "distribution", url: `https://cdnjs.cloudflare.com/ajax/libs/KaTeX/${katex[1]}/` }], properties: [prop("source", "loaded from the CDN on first use with SRI (js/notes/editor-core.js); not vendored")],
      components: [["katex.min.js", sri("katex")], ["katex.min.css", sri("katexCss")]].map(([f, s]) => ({ type: "file", "bom-ref": `web:katex@${katex[1]}:${f}`, name: f, version: katex[1], hashes: sriHashes(s) })) });
  }
  const pdf = fs.readFileSync(at("app", "js", "io", "pdf-unicode-writer.js"), "utf8");
  const dejavu = /dejavu-fonts-ttf@(\d+\.\d+\.\d+)/.exec(pdf);
  if (dejavu) out.push({ type: "file", "bom-ref": `web:dejavu-fonts-ttf@${dejavu[1]}`, name: "dejavu-fonts-ttf", version: dejavu[1], purl: npmPurl("dejavu-fonts-ttf", dejavu[1]), scope: "optional",
    properties: [prop("source", "fetched from jsDelivr when a PDF export needs non-Latin glyphs (js/io/pdf-unicode-writer.js); not vendored")] });
  const fontUrls = [fs.readFileSync(at("app", "index.html"), "utf8"), fs.readFileSync(at("app", "js", "settings", "look-and-feel.js"), "utf8")]
    .flatMap(s => [...s.matchAll(/https:\/\/fonts\.googleapis\.com\/css2\?[^"'\s]+/g)].map(m => m[0]));
  for (const fam of [...new Set(fontUrls.flatMap(fontFamilies))].sort()) out.push({ type: "file", "bom-ref": `web:font:${fam}`, name: fam, scope: "optional",
    externalReferences: [{ type: "distribution", url: "https://fonts.google.com/" }], properties: [prop("source", "Google Fonts stylesheet loaded by the page; not vendored")] });
  return out;
}

/* ---------- npm lockfiles ---------- */
/** Components and dependency edges for one package-lock.json (lockfile v2/v3). ws names the workspace in bom-refs.
 *  → {components, deps: [{ref, dependsOn}], direct: [ref]} */
function npmComponents(lockFile, ws) {
  if (!fs.existsSync(lockFile)) return { components: [], deps: [], direct: [] };
  const lock = readJSON(lockFile); const pk = lock.packages || {};
  const ref = p => `npm:${ws}:${p.replace(/^node_modules\//, "").replace(/\/node_modules\//g, ">")}`;
  /** Node resolution: the installed path of dependency `name` as seen from package path `from`. */
  const resolve = (from, name) => {
    for (let base = from; ; ) {
      const cand = (base ? base + "/" : "") + "node_modules/" + name;
      if (pk[cand]) return cand;
      if (!base) return null;
      const i = base.lastIndexOf("/node_modules/"); base = i < 0 ? "" : base.slice(0, i);
    }
  };
  const components = [], deps = [];
  for (const [p, info] of Object.entries(pk)) {
    if (!p || info.link) continue;
    const name = info.name || p.slice(p.lastIndexOf("node_modules/") + 13);
    const c = { type: "library", "bom-ref": ref(p), name, version: info.version, purl: npmPurl(name, info.version), scope: info.dev ? "excluded" : info.optional ? "optional" : "required",
      properties: [prop("workspace", ws), prop("lockfile", path.relative(ROOT, lockFile).split(path.sep).join("/"))] };
    if (info.license) c.licenses = [{ expression: info.license }];
    if (info.integrity) c.hashes = sriHashes(info.integrity);
    if (info.resolved) c.externalReferences = [{ type: "distribution", url: info.resolved }];
    if (info.dev) c.properties.push(prop("dev", true));
    components.push(c);
    const on = Object.keys(Object.assign({}, info.dependencies, info.optionalDependencies)).map(d => resolve(p, d)).filter(Boolean).map(ref);
    deps.push({ ref: c["bom-ref"], dependsOn: on });
  }
  const top = pk[""] || {};
  const direct = Object.keys(Object.assign({}, top.dependencies, top.devDependencies, top.optionalDependencies)).map(d => resolve("", d)).filter(Boolean).map(ref);
  return { components, deps, direct };
}

/* ---------- Cargo.lock ---------- */
/** Parse the [[package]] tables of a Cargo.lock (name, version, source, checksum, dependencies). */
function parseCargoLock(text) {
  const pkgs = [];
  for (const block of text.split(/\n\[\[package\]\]\n/).slice(1)) {
    const get = k => (new RegExp(`^${k} = "([^"]*)"`, "m").exec(block) || [])[1];
    const depBlock = /^dependencies = \[([\s\S]*?)\]/m.exec(block);
    pkgs.push({ name: get("name"), version: get("version"), source: get("source"), checksum: get("checksum"), dependencies: depBlock ? [...depBlock[1].matchAll(/"([^"]+)"/g)].map(m => m[1]) : [] });
  }
  return pkgs;
}
/** Components and edges for desktop/src-tauri/Cargo.lock; the workspace crate itself is returned as root. */
function cargoComponents(lockFile) {
  if (!fs.existsSync(lockFile)) return { components: [], deps: [], root: null };
  const pkgs = parseCargoLock(fs.readFileSync(lockFile, "utf8"));
  const ref = p => `cargo:${p.name}@${p.version}`;
  const find = spec => { const [n, v] = spec.split(" "); const all = pkgs.filter(p => p.name === n); return (v ? all.find(p => p.version === v) : all[0]) || null; };
  const components = [], deps = []; let root = null;
  for (const p of pkgs) {
    const on = p.dependencies.map(find).filter(Boolean).map(ref);
    if (!p.source) { root = { pkg: p, dependsOn: on }; continue; } // the app crate (path source)
    const c = { type: "library", "bom-ref": ref(p), name: p.name, version: p.version, scope: "required", properties: [prop("lockfile", "desktop/src-tauri/Cargo.lock")] };
    if (p.source.startsWith("registry+")) c.purl = `pkg:cargo/${p.name}@${p.version}`;
    else c.externalReferences = [{ type: "vcs", url: p.source.replace(/^git\+/, "") }];
    if (p.checksum) c.hashes = [{ alg: "SHA-256", content: p.checksum }];
    components.push(c); deps.push({ ref: c["bom-ref"], dependsOn: on });
  }
  return { components, deps, root };
}

/* ---------- the document ---------- */
/** The release timestamp: SOURCE_DATE_EPOCH, else the last commit's time, else now (ISO, whole seconds). */
function timestamp() {
  let s = Number(process.env.SOURCE_DATE_EPOCH);
  if (!s) { try { s = Number(execFileSync("git", ["log", "-1", "--format=%ct"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()); } catch (e) { s = 0; } }
  return new Date((s || Math.floor(Date.now() / 1000)) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The third-party files server/scripts/vendor.js copies into server/vendor (its own list: ARGON), with their pins; the
 *  version is the web build's pin of the same file (scripts/build-web.js VENDOR, same SHA-384), else package-lock.json's.
 *  Each hash is of the file on disk, so a copy that drifted from its pin shows a different SHA-384. → components[] */
function serverVendorComponents() {
  const { VENDOR, sri } = require("./build-web.js");
  const { ARGON } = require("../server/scripts/vendor.js"); // the list only: requiring it copies nothing
  const dir = at("server", "vendor"); const out = [];
  for (const v of [ARGON]) {
    const f = path.join(dir, v.file);
    if (!fs.existsSync(f)) continue;
    const pkg = v.from.split("/").slice(0, v.from.startsWith("@") ? 2 : 1).join("/");
    const pin = VENDOR.find(w => w.pkg === pkg && w.integrity === v.integrity);
    const version = pin ? pin.version : ((readJSON(at("package-lock.json")).packages || {})["node_modules/" + pkg] || {}).version;
    const hash = sri(fs.readFileSync(f));
    out.push({ type: "library", "bom-ref": `server:${pkg}@${version}:${v.file}`, name: pkg, version, purl: npmPurl(pkg, version), scope: "required",
      hashes: sriHashes(hash), properties: [prop("file", `server/vendor/${v.file}`), prop("source", "server/scripts/vendor.js (copied byte for byte, checked against its SRI)"), prop("matches-pin", hash === v.integrity)] });
  }
  return out;
}

/** Wrap components into a CycloneDX 1.5 document around the metadata component meta; the serial number is a hash of the
 *  content, so the same tree gives the same file. */
function documentFor(meta, components, dependencies, version) {
  const doc = {
    bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
    metadata: { timestamp: timestamp(), tools: { components: [{ type: "application", name: "trellis scripts/sbom.js", version }] }, component: meta },
    components, dependencies,
  };
  const h = crypto.createHash("sha256").update(JSON.stringify(doc)).digest("hex");
  doc.serialNumber = `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return Object.assign({ bomFormat: doc.bomFormat, specVersion: doc.specVersion, serialNumber: doc.serialNumber }, doc);
}

/** One deliverable's SBOM: "web" (the web app and its vendored / CDN libraries) or "server" (the sync server package). */
function buildPart(part) {
  const version = readJSON(at("package.json")).version;
  const web = webComponents();
  const webApp = { type: "application", "bom-ref": "trellis-web", name: "trellis-web", version, description: WEB_DESCRIPTION, licenses: MIT(), externalReferences: VCS() };
  if (part === "web") return documentFor(webApp, web, [{ ref: "trellis-web", dependsOn: web.map(c => c["bom-ref"]) }], version);
  if (part !== "server") throw new Error(`unknown --part "${part}" (use web or server)`);
  const server = readJSON(at("server", "package.json"));
  const deps = Object.keys(Object.assign({}, server.dependencies, server.optionalDependencies));
  const vendored = serverVendorComponents(), npm = npmComponents(at("server", "package-lock.json"), "server");
  const meta = { type: "application", "bom-ref": "trellis-sync-server", name: server.name, version: server.version, description: "Trellis Sync Server (server/; the container image runs it and serves the web app at /)", licenses: MIT(), externalReferences: VCS(),
    properties: [prop("runtime-dependencies", deps.length ? deps.join(", ") : "none (Node.js built-ins only)")] };
  const webInServer = Object.assign({}, webApp, { properties: [prop("note", "served at / from TRELLIS_SYNC_WEB_DIR or the image's web/ directory (src/webapp.js)")] });
  return documentFor(meta, [webInServer, ...vendored, ...npm.components, ...web], [
    { ref: "trellis-sync-server", dependsOn: ["trellis-web", ...vendored.map(c => c["bom-ref"]), ...npm.direct] }, ...npm.deps,
    { ref: "trellis-web", dependsOn: web.map(c => c["bom-ref"]) },
  ], version);
}

/** Build the CycloneDX document (an object): every deliverable, or one when part is "web" or "server". */
function build(part) {
  if (part) return buildPart(part);
  const version = readJSON(at("package.json")).version;
  const server = readJSON(at("server", "package.json"));
  const serverDeps = Object.assign({}, server.dependencies, server.optionalDependencies);
  const web = webComponents();
  const root = npmComponents(at("package-lock.json"), "root");
  const desktopNpm = npmComponents(at("desktop", "package-lock.json"), "desktop");
  const mobile = npmComponents(at("mobile", "package-lock.json"), "mobile");
  const serverNpm = npmComponents(at("server", "package-lock.json"), "server");
  const cargo = cargoComponents(at("desktop", "src-tauri", "Cargo.lock"));
  const app = (ref, name, description, extra = {}) => Object.assign({ type: "application", "bom-ref": ref, name, version, description, licenses: MIT() }, extra);
  const parts = [
    app("trellis-web", "trellis-web", WEB_DESCRIPTION),
    app("trellis-sync-server", server.name, "Trellis Sync Server (server/)", { properties: [prop("runtime-dependencies", Object.keys(serverDeps).length ? Object.keys(serverDeps).join(", ") : "none (Node.js built-ins only)")] }),
    app("trellis-desktop", "trellis-desktop", "Desktop shell (Tauri v2, desktop/src-tauri)"),
    app("trellis-mobile", "trellis-mobile", "Mobile shell (Capacitor, mobile/)", { properties: [prop("note", "Gradle and CocoaPods libraries of the generated android/ and ios/ projects are not listed; they come from the Capacitor packages below")] }),
    app("trellis-build-tooling", "trellis-build-tooling", "Root package.json: test and build tooling and the sources of the vendored web libraries"),
  ];
  const components = [...parts, ...web, ...root.components, ...serverNpm.components, ...desktopNpm.components, ...mobile.components, ...cargo.components];
  const dependencies = [
    { ref: "trellis", dependsOn: parts.map(p => p["bom-ref"]) },
    { ref: "trellis-web", dependsOn: web.map(c => c["bom-ref"]) },
    { ref: "trellis-sync-server", dependsOn: serverNpm.direct },
    { ref: "trellis-desktop", dependsOn: ["trellis-web", ...(cargo.root ? cargo.root.dependsOn : []), ...desktopNpm.direct] },
    { ref: "trellis-mobile", dependsOn: ["trellis-web", ...mobile.direct] },
    { ref: "trellis-build-tooling", dependsOn: root.direct },
    ...root.deps, ...serverNpm.deps, ...desktopNpm.deps, ...mobile.deps, ...cargo.deps,
  ];
  return documentFor({ type: "application", "bom-ref": "trellis", name: "trellis", version, description: "Trellis GTD task manager: web app, sync server, desktop and mobile shells", licenses: MIT(),
    externalReferences: VCS() }, components, dependencies, version);
}

module.exports = { build, parseCargoLock, npmComponents, cargoComponents, webComponents, serverVendorComponents, sriHashes };

if (require.main === module) {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  /** Write one document (part: undefined = everything, "web", "server") to out, or the default dist/ file. */
  const write = (part, out) => {
    out = out || at("dist", part ? `sbom-${part}.cdx.json` : "sbom.cdx.json");
    const doc = build(part); const text = JSON.stringify(doc, null, 2) + "\n";
    if (out === "-") { process.stdout.write(text); return; }
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, text);
    const n = s => doc.components.filter(c => String(c["bom-ref"]).startsWith(s)).length;
    console.log(`[sbom] ${path.relative(process.cwd(), path.resolve(out)) || out}: ${doc.metadata.component.name}, ${doc.components.length} components (web ${n("web:")}, npm ${n("npm:")}, cargo ${n("cargo:")}, server ${n("server:")}), CycloneDX ${doc.specVersion}`);
  };
  if (process.argv.includes("--all")) {
    const outs = [arg("--out"), arg("--out-web"), arg("--out-server")];
    if (arg("--part") || outs.includes("-")) { console.error("sbom: --all writes every part to files (no --part, no \"-\")"); process.exit(2); }
    write(undefined, outs[0]); write("web", outs[1]); write("server", outs[2]);
  } else write(arg("--part"), arg("--out"));
}
