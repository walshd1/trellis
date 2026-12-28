#!/usr/bin/env node
/* Tests for scripts/bundle.js (the build's bundler), ids BND-xx, and the bundled start-up budget (scripts/bundle-baseline.json).
 *   BND-01 chunks keep strictness: a strict chunk starts with its first file's "use strict"; sloppy files never follow it
 *   BND-02 a new chunk starts before a declaration an earlier file probes or declares again (var + var is fine); files
 *          that read document.currentScript or claim a security stage stay on their own
 *   BND-03 minify keeps every token (automatic semicolons, restricted productions, regex / division, templates, numbers)
 *          and drops indentation and blank lines
 *   BND-04 lazy groups in a scratch folder: one bundle per group; a shared file, an lzJS file or a start-up file cuts the
 *          run and the shared / lzJS files get a bundle of their own; TRELLIS_BUNDLES and the preload links are rewritten
 *   BND-05 a real web build: every bundle compiles and its token stream equals its files' token streams joined by ";";
 *          the start-up bundles hold index.html's scripts once each, in order; the map names every lazily bundled file;
 *          covered files are named nowhere else; the --no-bundle build references the individual files
 *   BND-06 the bundled start-up budget: what the built web index.html loads at start-up (requests, raw and gzip bytes) stays
 *          within scripts/bundle-baseline.json (prints the source-mode numbers beside it)
 *   BND-07 the artifact target: a fragment (no doctype, no platform glue, CDN tags kept), bundles, locales, assets, far
 *          fewer files than app/
 * Run: node scripts/bundle.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const BU = require("./bundle.js");

const ROOT = path.join(__dirname, "..");
let n = 0;
const t = (name, fn) => { try { fn(); n++; console.log("  ok - " + name); } catch (e) { console.error("FAIL " + name); throw e; } };
const texts = src => BU.tokens(src).map(x => x.text);
/** infoOf for chunk() over a {file: src} object. */
const infoFrom = files => f => BU.analyse(files[f]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-bundle-"));

t("BND-01 chunks keep each file's strictness", () => {
  const files = { a: '"use strict";\nvar a = 1;', b: "'use strict'\nvar b = 2;", c: "var c = 3; with (Math) c = PI;", d: '"use strict"; var d;', e: 'x(); "use strict";' };
  const ch = BU.chunk(["a", "b", "c", "d", "e"], infoFrom(files));
  assert.deepEqual(ch.map(c => [...c]), [["a", "b"], ["c"], ["d"], ["e"]]);
  assert.deepEqual(ch.map(c => c.strict), [true, false, true, false], "a directive only counts at the start");
  assert.equal(BU.analyse('/*! licence */\n"use strict";').strict, true, "a kept licence comment before the directive");
});

t("BND-02 hazards cut chunks; standalone files stay alone", () => {
  const f = {
    probe: 'if (typeof Later !== "undefined") Later.go();', later: "const Later = { go() {} };",
    winProbe: "if (window.hoisted) x();", hoisted: "function hoisted() {}",
    v1: "var shared = shared || {};", v2: "var shared = shared || {}; shared.x = 1;",
    f1: "function dup() { return 1; }", f2: "function dup() { return 2; }",
    inProbe: 'if ("flag" in window) y();', flag: "var flag = 1;",
    ui: "const me = document.currentScript;", sec: 'const SEC = Pipes.claimSecurity("x");', after: "var z;",
    local: "function f(cur) { return typeof cur; }", lexAfter: "let cur = 1;",
  };
  const cut = list => BU.chunk(list, infoFrom(f)).map(c => c.length);
  assert.deepEqual(cut(["probe", "later"]), [1, 1], "typeof of a later let / const (dead zone) cuts");
  assert.deepEqual(cut(["later", "probe"]), [2], "a probe of an earlier declaration is fine");
  assert.deepEqual(cut(["winProbe", "hoisted"]), [1, 1], "window.X of a later (hoisted) function cuts");
  assert.deepEqual(cut(["v1", "v2"]), [2], "var + var is fine");
  assert.deepEqual(cut(["f1", "f2"]), [1, 1], "a function declared twice cuts");
  assert.deepEqual(cut(["inProbe", "flag"]), [1, 1], '"X" in window of a later var cuts');
  const sa = BU.chunk(["v1", "ui", "v2", "sec", "after"], infoFrom(f));
  assert.deepEqual(sa.map(c => [c.length, !!c.standalone]), [[1, false], [1, true], [1, false], [1, true], [1, false]]);
  assert.deepEqual(cut(["local", "lexAfter"]), [1, 1], "conservative: any typeof of the name cuts");
});

t("BND-03 minify keeps every token and drops the white space", () => {
  const cases = [
    "a = b\n(c)", "return\nx", "x\n++y", "a\n/re/g.test(b)", "a = b / c / d", "1 .toString(); 1.5.toFixed()", "x = /x/ instanceof RegExp",
    "a - -b; a + +b; a - --b; a+ ++b", "s = `one\n  two ${ a +\n b } three`", "if (a) {\n    b();\n\n\n    c();\n}", "label:\nfor (;;) { break\nlabel }",
    "x = async\nfunction f() {}", "x = a ? .5 : 1", "y = a < !b", "throw new Error(\"no\")", "let { a, b: [c] } = o", "z = a\n?.b", "\"use strict\"\n;(function () {})()",
    "class A { #p = 1; get p() { return this.#p } }", "x = 1n + 2n", "x = '\\u0041' + \"\\\n continued\"", "/*! licence */\nvar kept = 1;",
  ];
  for (const src of cases) {
    const m = BU.minify(src);
    assert.deepEqual(texts(m), texts(src), `tokens of ${JSON.stringify(src)} -> ${JSON.stringify(m)}`);
    new (require("node:vm").Script)("(function(){" + m + "\n})", {}); // still parses
  }
  assert.equal(BU.minify("if (a) {\n    b();\n\n\n    c();\n}"), "if(a){b();c();}");
  assert.equal(BU.minify("return\nx"), "return\nx", "a line break after return stays");
  assert.equal(BU.minify("x\n++y"), "x\n++y", "a line break before ++ stays");
  assert.equal(BU.minify("1 .toString()"), "1 .toString()");
  assert.ok(BU.minify("/*! licence */\nvar kept = 1;").startsWith("/*! licence */"), "licence kept");
});

t("BND-04 lazy groups, singles and the page rewrite (scratch folder)", () => {
  const d = path.join(tmp, "mini"); const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
  w("js/a.js", '"use strict";\nconst A = 1;'); w("js/b.js", '"use strict";\nconst B = 2;');
  w("js/main.js", `"use strict";\nLazy.group("g1", { files: ["js/g/x.js", "js/g/shared.js", "js/g/y.js", "js/g/z.js"] });\nLazy.group("g2", { files: ["js/g/shared.js", "js/g/solo.js"] });\nconst k = () => lzJS("g/z");\nconst lzSrc = s => s;\n`);
  for (const f of ["x", "shared", "y", "z", "solo"]) w(`js/g/${f}.js`, `"use strict";\nwindow.${f.toUpperCase()} = 1;`);
  const html = `<!doctype html><head>\n<link rel="preload" as="script" href="js/a.js">\n<link rel="preload" as="script" href="js/b.js">\n</head><body>\n<script>var inline = 1;</script>\n<script src="js/a.js"></script>\n<script src="js/b.js"></script>\n<script src="js/main.js"></script>\n</body>`;
  w("index.html", html);
  const r = BU.bundle(d, html), m = r.manifest;
  const byFiles = Object.fromEntries(Object.entries(m.bundles).map(([k, v]) => [v.files.join(","), k]));
  assert.ok(byFiles["js/a.js,js/b.js,js/main.js"], "one start-up chunk: " + Object.keys(byFiles).join(" | "));
  assert.ok(byFiles["js/g/x.js"] && byFiles["js/g/y.js"] && byFiles["js/g/shared.js"] && byFiles["js/g/z.js"] && byFiles["js/g/solo.js"], "runs cut at the shared file; z (lzJS) and shared on their own: " + Object.keys(byFiles).join(" | "));
  assert.equal(m.bundles[byFiles["js/g/x.js"]].kind, "group"); assert.equal(m.bundles[byFiles["js/g/shared.js"]].kind, "file");
  assert.equal(m.map["js/g/x.js"], byFiles["js/g/x.js"]); assert.equal(m.map["js/g/shared.js"], byFiles["js/g/shared.js"]);
  for (const k of Object.keys(m.bundles)) assert.match(k, /^b\/[\w.-]+\.[0-9a-f]{8}\.js$/, "content-hashed name");
  assert.ok(r.html.includes(`<script src="${byFiles["js/a.js,js/b.js,js/main.js"]}"></script>`) && !r.html.includes('src="js/a.js"'), "start-up tags rewritten");
  assert.ok(r.html.indexOf("window.TRELLIS_BUNDLES=") < r.html.indexOf('src="b/') && r.html.indexOf("var inline") < r.html.indexOf("TRELLIS_BUNDLES"), "the map goes before the first app script");
  assert.deepEqual(JSON.parse(r.html.match(/TRELLIS_BUNDLES=(\{.*?\});/)[1]), m.map);
  assert.equal((r.html.match(/rel="preload"/g) || []).length, 1, "one preload link for the one start-up bundle");
  assert.ok(fs.existsSync(path.join(d, "js/g/x.js")), "the individual files stay");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, "b/manifest.json"), "utf8")), m);
  w("js/b.js", "const = 1;");
  assert.throws(() => BU.bundle(d, html), e => /does not compile/.test(e.message) && e.cause instanceof SyntaxError);
});

const B = require("./build-web.js");
(async () => {
  try {
    const web = await B.build("web", { out: path.join(tmp, "web"), quiet: true });
    const plain = await B.build("web", { out: path.join(tmp, "plain"), quiet: true, bundle: false });
    const html = fs.readFileSync(path.join(web, "index.html"), "utf8"), m = JSON.parse(fs.readFileSync(path.join(web, "b/manifest.json"), "utf8"));
    t("BND-05 the web build: bundles compile, keep every token, cover start-up once and in order", () => {
      const src = rel => fs.readFileSync(path.join(web, rel), "utf8");
      let files = 0;
      for (const [rel, b] of Object.entries(m.bundles)) {
        const code = src(rel); new (require("node:vm").Script)(code, { filename: rel });
        const want = b.files.flatMap(f => texts(src(f)).concat(";")), got = texts(code);
        assert.ok(got.length === want.length && got.every((x, i) => x === want[i]), `${rel}: token stream differs from ${b.files.join(", ")}`);
        assert.equal(BU.analyse(code).strict, b.strict, `${rel}: strictness`);
        files += b.files.length;
      }
      const plainHtml = fs.readFileSync(path.join(plain, "index.html"), "utf8");
      const order = [...plainHtml.matchAll(/<script\b[^>]*\bsrc="((?:js|lib)\/[^"]+)"/g)].map(x => x[1]);
      const now = [...html.matchAll(/<script\b[^>]*\bsrc="((?:js|lib|b)\/[^"]+)"/g)].flatMap(x => (m.bundles[x[1]] ? m.bundles[x[1]].files : [x[1]]));
      assert.deepEqual(now, order, "the start-up scripts run once each, in index.html order");
      assert.ok(m.startup.length >= 1 && m.startup.length < order.length / 4, `${m.startup.length} start-up bundles for ${order.length} scripts`);
      for (const [f, b] of Object.entries(m.map)) assert.ok(m.bundles[b].files.includes(f) && m.bundles[b].kind !== "startup", f);
      const lazyFiles = Object.values(m.bundles).filter(b => b.kind !== "startup").flatMap(b => b.files);
      assert.equal(new Set(lazyFiles).size, lazyFiles.length, "no lazily loaded file is in two bundles");
      assert.deepEqual(lazyFiles.filter(f => !m.map[f]), [], "every lazily bundled file is in the map");
      const named = BU.namedFiles(BU.sources(web), plainHtml).named; assert.deepEqual(m.covered.filter(f => named.has(f)), [], "no covered file is named anywhere");
      assert.ok(m.map["js/review/contexts-step.js"] && m.map["js/taskwarrior/reports-ui.js"], "lzJS / lzSrc files are bundled");
      assert.ok(!html.includes('src="js/core/engine.js"') && html.includes('src="js/core/ui-base.js"') && html.includes('src="js/security/sanitizer.js"'), "ui-base.js and the security files keep their own tags");
      assert.ok(plainHtml.includes('src="js/core/engine.js"') && !plainHtml.includes("TRELLIS_BUNDLES") && !fs.existsSync(path.join(plain, "b")), "--no-bundle: the individual files");
      assert.ok(files > 300, files + " files in bundles");
    });
    t("BND-06 bundled start-up within scripts/bundle-baseline.json", () => {
      const base = JSON.parse(fs.readFileSync(path.join(__dirname, "bundle-baseline.json"), "utf8"));
      const c = BU.startupCost(web, html), s = BU.startupCost(plain, fs.readFileSync(path.join(plain, "index.html"), "utf8"));
      console.log(`  note: start-up (web build) source mode ${s.requests} scripts, ${s.raw} B raw, ${s.gzip} B gzip; bundled ${c.requests} scripts, ${c.raw} B raw, ${c.gzip} B gzip`);
      assert.equal(base.rawLimit, base.raw + base.rawHeadroom, "rawLimit = raw + rawHeadroom"); assert.equal(base.gzipLimit, base.gzip + base.gzipHeadroom, "gzipLimit = gzip + gzipHeadroom");
      assert.ok(c.requests <= base.requests, `${c.requests} start-up scripts, over the baseline's ${base.requests}`);
      assert.equal(require("./startup-metrics.js").requests(), c.requests, "scripts/startup-metrics.js requests() (app/test/startup.test.js SU-01) gives this build's number");
      assert.ok(c.raw <= base.rawLimit, `bundled start-up ${c.raw} B, over its limit ${base.rawLimit} B: load more lazily`);
      assert.ok(c.gzip <= base.gzipLimit, `bundled start-up ${c.gzip} B gzip, over its limit ${base.gzipLimit} B`);
      if (c.raw < base.raw || c.gzip < base.gzip || c.requests < base.requests) console.log(`  note: the bundled start-up fell; lower scripts/bundle-baseline.json: raw ${c.raw}, gzip ${c.gzip}, requests ${c.requests} (limits = these + headroom)`);
    });
    const art = await B.build("artifact", { out: path.join(tmp, "artifact"), quiet: true });
    t("BND-07 the artifact target: a bundled fragment with far fewer files than app/", () => {
      const a = fs.readFileSync(path.join(art, "index.html"), "utf8");
      assert.ok(!/<!doctype|<html|<body/i.test(a) && !a.includes("TRELLIS_PLATFORM") && !fs.existsSync(path.join(art, "js/platform/platform.js")), "a fragment without platform glue");
      assert.ok(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/sortablejs@[^"]+" integrity=/.test(a) && !fs.existsSync(path.join(art, "vendor")), "CDN tags kept, no vendor/");
      for (const x of a.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) if (!/^https:/.test(x[1])) assert.ok(fs.existsSync(path.join(art, x[1])), x[1]);
      const am = JSON.parse(fs.readFileSync(path.join(art, "b/manifest.json"), "utf8"));
      for (const f of am.covered) assert.ok(!fs.existsSync(path.join(art, f)), "covered file removed: " + f);
      for (const b of Object.keys(am.bundles)) assert.ok(fs.existsSync(path.join(art, b)), b);
      assert.ok(fs.existsSync(path.join(art, "locales/de.json")) && fs.existsSync(path.join(art, "assets/icons/icon.svg")));
      const count = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length;
      const nArt = count(art), nApp = count(path.join(ROOT, "app"));
      console.log(`  note: dist/artifact has ${nArt} files (app/ ${nApp})`);
      assert.ok(nArt * 2 < nApp, `${nArt} files vs app/'s ${nApp}`);
      assert.match(a, /script-src 'self' 'sha256-/, "the map's inline script hash is in the CSP");
    });
    console.log(`bundle.test.js: ${n} checks passed`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
