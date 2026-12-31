"use strict";
/* Document conversion with LibreOffice (src/convert.js, POST / GET /v1/convert; README "Document conversion").
   CV-S01 off by default; CV-S02 enabling (path / auto); CV-S03 auth and scopes; CV-S04 input checks (size cap, ODF signature,
   zip bombs, DTDs, targets); CV-S05 the soffice command line, profile and environment; CV-S06 sanitising before soffice;
   CV-S07 timeout kills the process tree; CV-S08 concurrency limit and queue; CV-S09 per-token rate limit; CV-S10 temporary
   files always removed; CV-S11 a real LibreOffice conversion when soffice is installed; CV-S12 red team R7-01 end to end
   with the real soffice (namespace-aliased payloads refused, canonical ones stripped: no local file in the output, no request
   to a local listener); CV-S13 the hardened profile (no network providers, proxies, trusted locations); CV-S14 the
   filesystem sandbox (plan, command lines, start-up detection, TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED); CV-S15 each layer
   behind the sanitiser on its own with the real soffice: the profile stops the fetches, the sandbox stops local reads and
   hides the data directory, the timeout still kills a sandboxed run; CV-S16 each sandbox on its own with a shell in place
   of soffice, so it runs where LibreOffice is missing or loads no linked files.
   soffice is mocked by a small script (test/fixtures are not needed: it is written per test) that records how it was run. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const http = require("node:http");
const { execFileSync, spawnSync } = require("node:child_process");
const { startApp, TOKEN_A } = require("./helpers");
const { resolveSoffice, readOdfZip, REGISTRY, createConverter, sandboxPlan, sandboxCommand, detectSandbox } = require("../src/convert");
const D = require("../vendor/docmodel.js");
const O = require("../vendor/odf.js");

const ODT = () => Buffer.from(O.odt(D.fromMarkdown("# Hello\n\nA *converted* page.", { title: "Doc" })));
const ODS = () => Buffer.from(O.ods(D.sheetModel({ sheets: [{ name: "S", columns: [{ label: "A", type: "number" }], rows: [[1], [2]] }] })));
const ODP = () => Buffer.from(O.odp(D.slidesFromDoc(D.fromMarkdown("## One\n- a\n## Two\n- b"), { title: "Deck" })));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A fake soffice in its own directory: behaviour from ./mode (ok | slow | hang | fail | noout), every run appended to ./log. */
function fakeSoffice(mode = "ok") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-fake-soffice-"));
  const bin = path.join(dir, "soffice");
  fs.writeFileSync(bin, `#!${process.execPath}
"use strict";
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const here = __dirname; const mode = fs.readFileSync(path.join(here, "mode"), "utf8").trim();
const args = process.argv.slice(2); const at = k => args[args.indexOf(k) + 1];
const outdir = at("--outdir"), filter = at("--convert-to"), input = args[args.length - 1];
const prof = (args.find(a => a.startsWith("-env:UserInstallation=")) || "").slice(22);
let reg = ""; try { reg = fs.readFileSync(new URL(prof + "/user/registrymodifications.xcu"), "utf8"); } catch (e) {}
const inBytes = fs.readFileSync(input);
const rec = { args, cwd: process.cwd(), pid: process.pid, env: process.env, input, inputBin: inBytes.toString("latin1"), reg, start: Date.now() };
const log = o => fs.appendFileSync(path.join(here, "log"), JSON.stringify(o) + "\\n");
const finish = () => { const ext = filter.split(":")[0]; fs.writeFileSync(path.join(outdir, path.basename(input).replace(/\\.[^.]+$/, "") + "." + ext), "CONVERTED:" + ext); rec.end = Date.now(); log(rec); };
if (mode === "ok") finish();
else if (mode === "slow") setTimeout(finish, 400);
else if (mode === "fail") { log(rec); process.exit(3); }
else if (mode === "noout") { log(rec); process.exit(0); }
else if (mode === "hang") { const g = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); rec.grandchild = g.pid; log(rec); setInterval(() => {}, 1000); }
`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "mode"), mode);
  return { dir, bin, mode: m => fs.writeFileSync(path.join(dir, "mode"), m), log: () => { try { return fs.readFileSync(path.join(dir, "log"), "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } }, clear: () => { try { fs.unlinkSync(path.join(dir, "log")); } catch {} }, rm: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const post = (h, body, to = "pdf", o = {}) => h.api("POST", "/v1/convert?to=" + to, Object.assign({ raw: body, headers: { "Content-Type": "application/vnd.oasis.opendocument.text" } }, o));
/** Running (a zombie — killed, waiting for a reaper that a container's PID 1 may never be — counts as gone). */
/** Whether process pid runs (a zombie does not). When /proc has no entry, ask again: it can end between the two looks, and
 *  only a system without /proc still knows the process then. */
const alive = (pid, exists = p => { try { process.kill(p, 0); return true; } catch { return false; } }, stat = p => fs.readFileSync(`/proc/${p}/stat`, "utf8")) => {
  if (!exists(pid)) return false;
  try { return !/^\d+ \(.*\) Z/.test(stat(pid)); } catch { return exists(pid); }
};

describe("CV-S01 conversion is off by default", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(async () => { await h.close(); });
  test("GET /v1/convert reports it unavailable; POST answers 404 without running anything", async () => {
    const g = await h.api("GET", "/v1/convert"); assert.equal(g.status, 200); assert.deepEqual(g.json, { available: false });
    const r = await post(h, ODT()); assert.equal(r.status, 404); assert.match(r.json.error, /not enabled/);
    assert.equal(h.app.converter.enabled, false);
  });
});

describe("CV-S02 enabling: an absolute soffice path, or auto-detection when the admin asks for it", () => {
  let fake;
  before(() => { fake = fakeSoffice(); });
  after(() => fake.rm());
  test("resolveSoffice", () => {
    assert.equal(resolveSoffice(""), ""); assert.equal(resolveSoffice("off"), "");
    assert.equal(resolveSoffice(fake.bin), fake.bin, "an executable absolute path");
    assert.equal(resolveSoffice("soffice"), "", "a bare name is never looked up (use auto)");
    assert.equal(resolveSoffice(path.relative(process.cwd(), fake.bin)), "", "relative paths are refused");
    assert.equal(resolveSoffice("/nonexistent/soffice"), "");
    fs.writeFileSync(path.join(fake.dir, "notexec"), "x", { mode: 0o644 }); assert.equal(resolveSoffice(path.join(fake.dir, "notexec")), "", "not executable");
    assert.equal(resolveSoffice("auto", { PATH: fake.dir }), fake.bin, "auto finds soffice on PATH");
    assert.equal(resolveSoffice("auto", { PATH: "relative/dir" + path.delimiter + fake.dir }), fake.bin, "relative PATH entries are skipped");
  });
  test("a configured path that is missing leaves conversion off", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: "/nonexistent/soffice" });
    try { assert.deepEqual((await h.api("GET", "/v1/convert")).json, { available: false }); assert.equal((await post(h, ODT())).status, 404); } finally { await h.close(); }
  });
  test("enabled: GET lists the formats and the size cap", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off" });
    try { const g = await h.api("GET", "/v1/convert"); assert.deepEqual(g.json, { available: true, formats: { odt: ["pdf", "docx"], ods: ["pdf", "xlsx"], odp: ["pdf", "pptx"] }, maxBytes: 20 * 1024 * 1024 }); } finally { await h.close(); }
  });
});

describe("CV-S03..S06 conversions with a fake soffice", () => {
  let h, fake, tmp;
  before(async () => {
    fake = fakeSoffice(); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-"));
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_MAX_BYTES: String(256 * 1024), TRELLIS_SYNC_CONVERT_RATE_MAX: "0" });
  });
  after(async () => { await h.close(); fake.rm(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test("CV-S03 auth: no token 401; capture-only 403; API tokens need read (write alone or project limits are refused)", async () => {
    assert.equal((await post(h, ODT(), "pdf", { token: null })).status, 401);
    assert.equal((await h.api("GET", "/v1/convert", { token: null })).status, 401);
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json.token;
    assert.equal((await post(h, ODT(), "pdf", { token: cap })).status, 403);
    const mk = async body => (await h.api("POST", "/v1/api-tokens", { body: Object.assign({ label: "t" }, body) })).json.token;
    const read = await mk({ scopes: ["read"] }), write = await mk({ scopes: ["write"] }), pj = await mk({ scopes: ["read", "write"], projects: ["p1"] });
    const r = await post(h, ODT(), "pdf", { token: read }); assert.equal(r.status, 200, r.text); assert.equal(r.text, "CONVERTED:pdf");
    assert.equal((await post(h, ODT(), "pdf", { token: write })).status, 403, "write without read");
    assert.equal((await post(h, ODT(), "pdf", { token: pj })).status, 403, "project-limited tokens can't convert");
    assert.equal((await h.api("GET", "/v1/convert", { token: read })).json.available, true);
  });

  test("CV-S04 input checks: size cap, ODF signature, encrypted / bomb / odd entries, DTDs, targets", async () => {
    const big = Buffer.concat([ODT(), Buffer.alloc(300 * 1024)]);
    let r = await post(h, big); assert.equal(r.status, 413); assert.equal(r.json.limitBytes, 256 * 1024);
    r = await post(h, Buffer.from("%PDF-1.4 not a package".padEnd(100))); assert.equal(r.status, 415);
    r = await post(h, Buffer.from(D.zip([{ name: "content.xml", data: "<a/>" }, { name: "mimetype", data: O.MIME.odt }]))); assert.equal(r.status, 415, "mimetype must come first");
    r = await post(h, Buffer.from(D.zip([{ name: "mimetype", data: "application/zip" }, { name: "content.xml", data: "<a/>" }]))); assert.equal(r.status, 415);
    r = await post(h, Buffer.from(D.zip([{ name: "mimetype", data: O.MIME.odt }, { name: "content.xml", data: '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "a">]><x>&a;</x>' }]))); assert.equal(r.status, 415); assert.match(r.json.error, /DTD/);
    // a deflated entry that unpacks far beyond its size (zip bomb), and one that lies about its size
    const bomb = zlib.deflateRawSync(Buffer.alloc(70 * 1024 * 1024));
    const withEntry = (name, data, size, flags = 0) => { const z = Buffer.from(D.zip([{ name: "mimetype", data: O.MIME.odt }, { name, data: Buffer.alloc(data.length) }])); const i = z.indexOf(Buffer.from(name)); data.copy(z, i + name.length); z.writeUInt16LE(8, i - 30 + 8); z.writeUInt32LE(size, i - 30 + 22); const c = z.lastIndexOf(Buffer.from([0x50, 0x4b, 1, 2])); z.writeUInt16LE(8, c + 10); z.writeUInt16LE(flags, c + 8); z.writeUInt32LE(size, c + 24); return z; };
    assert.throws(() => readOdfZip(withEntry("content.xml", bomb, 70 * 1024 * 1024)), e => e.status === 413);
    assert.throws(() => readOdfZip(withEntry("content.xml", zlib.deflateRawSync(Buffer.alloc(5000)), 10)), e => e.status === 400, "a size that lies");
    assert.throws(() => readOdfZip(withEntry("content.xml", zlib.deflateRawSync(Buffer.from("<a/>")), 4, 1)), e => e.status === 400 && /encrypted/.test(e.message));
    const sneaky = Buffer.from(Buffer.from(D.zip([{ name: "mimetype", data: O.MIME.odt }, { name: "aa/bb/cc.xml", data: "<a/>" }])).toString("latin1").split("aa/bb/cc.xml").join("../../cc.xml"), "latin1");
    assert.throws(() => readOdfZip(sneaky), e => e.status === 400 && /unsafe name/.test(e.message), "path traversal in an entry name");
    r = await post(h, ODT(), "xlsx"); assert.equal(r.status, 400); assert.match(r.json.error, /text document can't be converted to xlsx/);
    r = await post(h, ODT(), "exe"); assert.equal(r.status, 400);
    r = await post(h, ODT(), ""); assert.equal(r.status, 400);
    assert.equal((await h.api("PUT", "/v1/convert", { raw: ODT() })).status, 405);
    assert.equal((await post(h, ODS(), "xlsx")).text, "CONVERTED:xlsx"); assert.equal((await post(h, ODP(), "pptx")).text, "CONVERTED:pptx");
  });

  test("CV-S05 the command line: no shell, fixed file names, a fresh isolated profile with macros off, a minimal environment", async () => {
    fake.clear(); process.env.TRELLIS_TEST_SECRET = "leak-me";
    // a caller-chosen file name never reaches the converter: the inbound gate refuses the unknown query key (src/inbound-routes.js)
    const named = await h.api("POST", "/v1/convert?to=pdf&name=" + encodeURIComponent("../../etc/passwd; rm -rf /"), { raw: ODT(), headers: { "Content-Type": "text/plain" } });
    assert.equal(named.status, 400); assert.equal(named.json.reason, "unknown_key"); assert.equal(fake.log().length, 0);
    const r = await h.api("POST", "/v1/convert?to=pdf", { raw: ODT(), headers: { "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="../../evil.odt"' } });
    delete process.env.TRELLIS_TEST_SECRET;
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/pdf"); assert.equal(r.headers.get("content-disposition"), 'attachment; filename="document.pdf"'); assert.equal(r.headers.get("cache-control"), "no-store");
    const [run] = fake.log(); const a = run.args;
    for (const flag of ["--headless", "--norestore", "--nolockcheck", "--invisible", "--nodefault", "--nologo"]) assert.ok(a.includes(flag), flag);
    assert.equal(a[a.indexOf("--convert-to") + 1], "pdf:writer_pdf_Export"); assert.ok(a.includes("--infilter=writer8"));
    const work = path.dirname(run.input);
    assert.equal(path.basename(run.input), "input.odt", "the input name is fixed"); assert.equal(path.dirname(work), fs.realpathSync(tmp) === tmp ? tmp : path.dirname(work)); assert.match(path.basename(work), /^trellis-convert-/);
    assert.equal(a[a.indexOf("--outdir") + 1], path.join(work, "out")); assert.equal(run.cwd, work);
    const prof = a.find(x => x.startsWith("-env:UserInstallation=")); assert.equal(prof, "-env:UserInstallation=file://" + path.join(work, "profile"));
    assert.ok(!a.some(x => /passwd|evil|rm -rf/.test(x)), "nothing from the request reaches the command line");
    assert.match(run.reg, /DisableMacrosExecution[^]*<value>true<\/value>/); assert.match(run.reg, /MacroSecurityLevel[^]*<value>3<\/value>/); assert.match(run.reg, /DisableActiveContent[^]*<value>true/);
    assert.equal(run.reg, REGISTRY);
    assert.equal(run.env.TRELLIS_TEST_SECRET, undefined, "the server's environment is not inherited"); assert.equal(run.env.TRELLIS_SYNC_TOKENS, undefined);
    assert.equal(run.env.http_proxy, "http://127.0.0.1:9"); assert.equal(run.env.HTTPS_PROXY, "http://127.0.0.1:9"); assert.equal(run.env.HOME, work);
    const r2 = await post(h, ODT()); assert.equal(r2.status, 200);
    const runs = fake.log(); assert.notEqual(path.dirname(runs[1].input), work, "every run gets its own directory and profile");
  });

  test("CV-S06 soffice only ever sees the sanitised package (no macros, scripts, external links or formulas)", async () => {
    fake.clear();
    const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="${O.NS.office}" xmlns:text="${O.NS.text}" xmlns:draw="${O.NS.draw}" xmlns:xlink="${O.NS.xlink}" xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0" office:version="1.3"><office:scripts><office:event-listeners><script:event-listener script:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.Module1.Pwn?language=Basic&amp;location=document"/></office:event-listeners></office:scripts><office:body><office:text><text:p>Hi<draw:frame><draw:image xlink:href="https://tracker.example/pixel.png"/></draw:frame></text:p><text:section text:name="s"><text:section-source xlink:href="file:///etc/passwd"/></text:section></office:text></office:body></office:document-content>`;
    const evil = Buffer.from(D.zip([{ name: "mimetype", data: O.MIME.odt }, { name: "content.xml", data: content }, { name: "Basic/Standard/Module1.xml", data: "<script:module>Shell(\"calc\")</script:module>" }, { name: "Scripts/python/x.py", data: "import os" }, { name: "META-INF/manifest.xml", data: "<x/>" }]));
    const r = await post(h, evil); assert.equal(r.status, 200, r.text);
    const seen = fake.log()[0].inputBin;
    for (const bad of ["Basic/", "Scripts/", "office:scripts", "event-listener", "tracker.example", "file:///etc/passwd", "Shell("]) assert.ok(!seen.includes(bad), "removed before soffice: " + bad);
    assert.ok(seen.startsWith("PK") && seen.includes("mimetype" + O.MIME.odt) && seen.includes("Hi"), "a re-packed ODF with the text");
  });
});

test("CV-S07 the tests' own look at a process: one that ends between the two looks is gone, one without /proc runs", () => {
  const gone = () => { throw new Error("ENOENT"); }; let looks = 0;
  assert.equal(alive(1, () => looks++ === 0, gone), false, "ended between the looks");
  assert.equal(alive(1, () => true, gone), true, "no /proc on this system"); assert.equal(alive(1, () => true, () => "1 (x) Z 1"), false, "a zombie");
  assert.equal(alive(process.pid), true, "this process");
});

describe("CV-S07 a run past the timeout is killed with its whole process tree", () => {
  let h, fake, tmp;
  before(async () => { fake = fakeSoffice("hang"); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-")); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_TIMEOUT_MS: "700" }); });
  after(async () => { await h.close(); fake.rm(); fs.rmSync(tmp, { recursive: true, force: true }); });
  test("504 after the timeout; soffice and its children are gone; nothing is left in the temp directory", async () => {
    const t0 = Date.now(); const r = await post(h, ODT()); const took = Date.now() - t0;
    assert.equal(r.status, 504); assert.match(r.json.error, /too long/); assert.ok(took >= 650 && took < 5000, "took " + took);
    const [run] = fake.log(); assert.ok(run.grandchild > 0);
    // up to 5 s for the kernel to take the killed group down (a loaded CI runner can be slower than 1 s)
    for (let i = 0; i < 100 && (alive(run.pid) || alive(run.grandchild)); i++) await sleep(50);
    assert.equal(alive(run.pid), false, "soffice killed"); assert.equal(alive(run.grandchild), false, "its child killed too");
    assert.deepEqual(fs.readdirSync(tmp), [], "run directory removed"); assert.equal(h.app.converter.stats.timeouts, 1);
  });
});

describe("CV-S08 concurrency: N runs at a time, a bounded queue, 503 past it", () => {
  let h, fake, tmp;
  before(async () => { fake = fakeSoffice("slow"); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-")); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_CONCURRENCY: "1", TRELLIS_SYNC_CONVERT_QUEUE: "1", TRELLIS_SYNC_CONVERT_RATE_MAX: "0" }); });
  after(async () => { await h.close(); fake.rm(); fs.rmSync(tmp, { recursive: true, force: true }); });
  test("one runs, one waits, the third is turned away; the two runs never overlap", async () => {
    const rs = await Promise.all([post(h, ODT()), post(h, ODT()), post(h, ODT())]);
    const codes = rs.map(r => r.status).sort(); assert.deepEqual(codes, [200, 200, 503]);
    const busy = rs.find(r => r.status === 503); assert.match(busy.json.error, /busy/); assert.ok(+busy.headers.get("retry-after") > 0);
    const runs = fake.log().sort((a, b) => a.start - b.start); assert.equal(runs.length, 2);
    assert.ok(runs[1].start >= runs[0].end, "the queued run starts after the first ends");
    assert.equal(h.app.converter.stats.peak, 1); assert.deepEqual(fs.readdirSync(tmp), []);
  });
});

describe("CV-S09 per-token rate limit", () => {
  let h, fake;
  before(async () => { fake = fakeSoffice(); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_RATE_MAX: "2" }); });
  after(async () => { await h.close(); fake.rm(); });
  test("the third conversion in the window answers 429 with Retry-After; other tokens are not affected", async () => {
    assert.equal((await post(h, ODT())).status, 200); assert.equal((await post(h, ODT())).status, 200);
    const r = await post(h, ODT()); assert.equal(r.status, 429); assert.match(r.json.error, /too many conversions/); assert.equal(r.headers.get("retry-after"), "60");
    assert.equal(fake.log().length, 2, "no third run");
    assert.equal((await h.api("GET", "/v1/convert")).status, 200, "capability checks don't count");
    const { TOKEN_B } = require("./helpers"); assert.equal((await post(h, ODT(), "pdf", { token: TOKEN_B })).status, 200);
  });
});

describe("CV-S10 temporary files are always removed", () => {
  let h, fake, tmp;
  before(async () => {
    fake = fakeSoffice("fail"); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-"));
    const stale = path.join(tmp, "trellis-convert-stale1"); fs.mkdirSync(stale); fs.writeFileSync(path.join(stale, "input.odt"), "old"); const old = new Date(Date.now() - 2 * 3600 * 1000); fs.utimesSync(stale, old, old);
    fs.mkdirSync(path.join(tmp, "trellis-convert-fresh1")); fs.mkdirSync(path.join(tmp, "unrelated"));
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_RATE_MAX: "0" });
  });
  after(async () => { await h.close(); fake.rm(); fs.rmSync(tmp, { recursive: true, force: true }); });
  test("stale run directories go at start; failed, empty and successful runs leave nothing behind", async () => {
    assert.deepEqual(fs.readdirSync(tmp).sort(), ["trellis-convert-fresh1", "unrelated"], "only the old run directory was swept");
    let r = await post(h, ODT()); assert.equal(r.status, 422); assert.match(r.json.error, /could not convert/);
    fake.mode("noout"); r = await post(h, ODT()); assert.equal(r.status, 422);
    fake.mode("ok"); r = await post(h, ODT()); assert.equal(r.status, 200);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ["trellis-convert-fresh1", "unrelated"]);
    assert.equal(fake.log().length, 3);
  });
});

let SOFFICE = ""; try { SOFFICE = execFileSync("sh", ["-c", "command -v soffice"], { encoding: "utf8" }).trim(); } catch { SOFFICE = ""; }
describe("CV-S11 real LibreOffice (skipped when soffice is not installed)", { skip: !SOFFICE && "soffice not installed" }, () => {
  let h, tmp;
  before(async () => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-real-")); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fs.realpathSync(SOFFICE), TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_TIMEOUT_MS: "120000", TRELLIS_SYNC_CONVERT_RATE_MAX: "0" }); });
  after(async () => { await h.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  test("ODT → PDF and DOCX, ODS → XLSX, ODP → PPTX", { timeout: 300000 }, async () => {
    const res = async (body, to) => { const r = await fetch(h.base + "/v1/convert?to=" + to, { method: "POST", headers: { Authorization: "Bearer " + TOKEN_A }, body }); assert.equal(r.status, 200, await r.clone().text()); return Buffer.from(await r.arrayBuffer()); };
    const pdf = await res(ODT(), "pdf"); assert.equal(pdf.slice(0, 5).toString(), "%PDF-");
    const docx = await res(ODT(), "docx"); assert.equal(docx.slice(0, 2).toString(), "PK"); assert.ok(docx.includes(Buffer.from("word/document.xml")));
    const xlsx = await res(ODS(), "xlsx"); assert.ok(xlsx.includes(Buffer.from("xl/workbook.xml")));
    const pptx = await res(ODP(), "pptx"); assert.ok(pptx.includes(Buffer.from("ppt/presentation.xml")));
    assert.deepEqual(fs.readdirSync(tmp), [], "nothing left behind");
    if (process.platform === "linux" && findBin("bwrap")) assert.equal(h.app.converter.sandbox, "bwrap", "auto-detected: soffice runs in bubblewrap");
  });
});

/* ---------- red team round 7 (R7-01): namespace-prefix aliasing past clean(), and the layers behind it ---------- */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==", "base64");
const XL = "http://www.w3.org/1999/xlink";
const STD = `xmlns:office="${O.NS.office}" xmlns:style="${O.NS.style}" xmlns:text="${O.NS.text}" xmlns:table="${O.NS.table}" xmlns:draw="${O.NS.draw}" xmlns:svg="${O.NS.svg}" xmlns:fo="${O.NS.fo}" xmlns:xlink="${XL}"`;
const findBin = n => ["/usr/bin", "/bin", "/usr/local/bin", "/usr/sbin"].map(d => path.join(d, n)).find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || "";
const manifestFor = names => `<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="${O.NS.manifest}" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="${O.MIME.odt}"/>${names.map(n => `<manifest:file-entry manifest:full-path="${n}" manifest:media-type="text/xml"/>`).join("")}</manifest:manifest>`;
function odfPkg(content, styles) {
  const files = [{ name: "mimetype", data: O.MIME.odt }, { name: "content.xml", data: content }];
  if (styles) files.push({ name: "styles.xml", data: styles });
  files.push({ name: "META-INF/manifest.xml", data: manifestFor(styles ? ["content.xml", "styles.xml"] : ["content.xml"]) });
  return Buffer.from(D.zip(files));
}
const contentXml = (body, extra = "", auto = "") => `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${STD}${extra} office:version="1.3">${auto ? `<office:automatic-styles>${auto}</office:automatic-styles>` : ""}<office:body><office:text><text:h>Invoice</text:h>${body}</office:text></office:body></office:document-content>`;
const stylesXml = (inner, extra = "") => `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${STD}${extra} office:version="1.3">${inner}</office:document-styles>`;
/** The R7 payloads; p = the xlink prefix to use ("xl" with an alias declaration, "xlink" canonical). */
const R7 = {
  background: (h, p) => odfPkg(contentXml(`<text:p text:style-name="P1"> </text:p>`, p === "xl" ? ` xmlns:xl="${XL}"` : "", `<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:padding="2cm"><style:background-image ${p}:href="${h}" style:position="center center" style:repeat="stretch"/></style:paragraph-properties></style:style>`)),
  fill: (h, p) => odfPkg(contentXml(`<text:p><draw:frame draw:style-name="grX" svg:width="4cm" svg:height="2cm"><draw:text-box><text:p>y</text:p></draw:text-box></draw:frame></text:p>`),
    stylesXml(`<office:styles><draw:fill-image draw:name="FI" ${p}:href="${h}"/><style:style style:name="grX" style:family="graphic"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="FI"/></style:style></office:styles>`, p === "xl" ? ` xmlns:xl="${XL}"` : "")),
  header: (h, p) => odfPkg(contentXml(`<text:p>z</text:p>`),
    stylesXml(`<office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm"/><style:header-style/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"><style:header><text:p><draw:frame text:anchor-type="as-char" svg:width="3cm" svg:height="1cm"><draw:image ${p}:href="${h}" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame></text:p></style:header></style:master-page></office:master-styles>`, p === "xl" ? ` xmlns:xl="${XL}"` : "")),
  image: (h, p) => odfPkg(contentXml(`<text:p><draw:frame text:anchor-type="as-char" svg:width="4cm" svg:height="1.3cm"><draw:image ${p}:href="${h}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame></text:p>`, p === "xl" ? ` xmlns:xl="${XL}"` : "")),
};
const pdfHasImage = b => /\/Subtype\s*\/Image/.test(b.toString("latin1"));
async function listener() {
  const hits = []; const srv = http.createServer((q, s) => { hits.push(q.url); s.setHeader("Content-Type", "image/png"); s.end(PNG); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  return { hits, url: p => `http://127.0.0.1:${srv.address().port}/${p}`, close: () => new Promise(r => srv.close(r)) };
}

describe("CV-S12 R7-01 end to end with the real soffice: aliased namespaces refused, canonical references stripped", { skip: !SOFFICE && "soffice not installed" }, () => {
  let h, tmp, net, secret;
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-r7-")); net = await listener();
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fs.realpathSync(SOFFICE), TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_TIMEOUT_MS: "120000", TRELLIS_SYNC_CONVERT_RATE_MAX: "0" });
    secret = path.join(h.dataDir, "secret_marker_image.png"); fs.writeFileSync(secret, PNG); // a file in the server's own data directory
  });
  after(async () => { await h.close(); await net.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const post2 = body => fetch(h.base + "/v1/convert?to=pdf", { method: "POST", headers: { Authorization: "Bearer " + TOKEN_A }, body });
  test("the red team's payloads (aliased xlink on background / fill / header / inline images; file:// and http://) are refused with 415", { timeout: 300000 }, async () => {
    for (const [k, mk] of Object.entries(R7)) for (const href of [`file://${secret}`, net.url(k)]) {
      const r = await post2(mk(href, "xl")); const j = await r.json();
      assert.equal(r.status, 415, k + " " + href); assert.match(j.error, /alias|namespace/, k);
    }
    // re-bound prefixes; aliased script, OLE, DDE and section elements
    for (const [body, extra] of [
      [`<text:p><draw:frame xmlns:xlink="urn:evil"><draw:image xlink:href="Pictures/x.png"/></draw:frame></text:p>`, ""],
      [`<text:p xmlns:draw="${O.NS.text}"><draw:span>x</draw:span></text:p>`, ""],
      [`<tz:section tz:name="leak"><tz:section-source xl:href="file://${secret}" tz:filter-name="Text"/></tz:section>`, ` xmlns:xl="${XL}" xmlns:tz="${O.NS.text}"`],
      [`<text:p><s:event-listener xmlns:s="urn:oasis:names:tc:opendocument:xmlns:script:1.0" s:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.M.X?language=Basic&amp;location=document"/></text:p>`, ""],
      [`<text:p><d:object-ole xmlns:d="${O.NS.draw}" xlink:href="./Object 1"/></text:p>`, ""],
      [`<o:dde-source xmlns:o="${O.NS.office}" o:dde-application="soffice" o:dde-topic="file://${secret}"/>`, ""],
    ]) assert.equal((await post2(odfPkg(contentXml(body, extra)))).status, 415, body);
    assert.equal(net.hits.length, 0); assert.deepEqual(fs.readdirSync(tmp), [], "refused before any run");
  });
  test("the canonical forms convert, with the reference stripped: no local file in the PDF, no request to the listener", { timeout: 300000 }, async () => {
    for (const [k, mk] of Object.entries(R7)) for (const href of [`file://${secret}`, net.url(k)]) {
      const r = await post2(mk(href, "xlink")); assert.equal(r.status, 200, k);
      const pdf = Buffer.from(await r.arrayBuffer()); assert.equal(pdf.slice(0, 5).toString(), "%PDF-");
      assert.ok(!pdfHasImage(pdf), `${k} ${href}: no image in the PDF`);
    }
    await sleep(300); assert.deepEqual(net.hits, [], "no request reached the local listener");
  });
});

describe("CV-S13 the hardened LibreOffice profile", () => {
  test("network content providers removed, LibreOffice's own proxy at a closed port, no trusted locations", () => {
    for (const p of ["Provider3", "Provider4", "Provider4a", "Provider12", "Provider12a", "Provider12b", "Provider43"]) assert.ok(REGISTRY.includes(`<node oor:name="${p}" oor:op="remove"/>`), p);
    assert.ok(!REGISTRY.includes('"Provider2" oor:op="remove"'), "the file provider stays (the input file needs it)");
    assert.match(REGISTRY, /ooInetProxyType[^]*?<value>2<\/value>/); assert.match(REGISTRY, /ooInetHTTPSProxyPort[^]*?<value>9<\/value>/);
    assert.match(REGISTRY, /SecureURL" oor:op="fuse"><value\/>/); assert.match(REGISTRY, /BlockUntrustedRefererLinks[^]*?<value>true/);
  });
});

describe("CV-S14 the filesystem sandbox: plan, command lines, detection, required", () => {
  let tmp;
  before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sbx-")); });
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  test("the plan: system directories read-only, the data directory masked or left out, nothing inside it bound", () => {
    const extra = path.join(tmp, "opt"); fs.mkdirSync(path.join(extra, "data", "fonts"), { recursive: true });
    const plan = sandboxPlan({ bin: "/usr/bin/soffice", extra: [extra, path.join(extra, "data", "fonts"), "relative/x"], dataDir: path.join(extra, "data") });
    assert.ok(plan.some(e => e.path === "/usr" && e.kind === "dir"));
    assert.ok(plan.some(e => e.path === extra && e.kind === "dir"), "an extra read-only path");
    assert.ok(plan.some(e => e.path === path.join(extra, "data") && e.kind === "mask"), "the data directory under it is covered");
    assert.ok(!plan.some(e => e.path === path.join(extra, "data", "fonts")), "nothing inside the data directory is bound");
    assert.ok(!plan.some(e => e.path === "relative/x"));
    assert.ok(!plan.some(e => e.path === "/etc" || e.path === "/home" || e.path === "/root" || e.path === "/tmp" || e.path === "/var"), "no broad directories");
  });
  test("bwrap and unshare command lines: no network, one writable directory, the binary and its arguments last", () => {
    const plan = [{ kind: "dir", path: "/usr", base: true }, { kind: "link", path: "/bin", target: "usr/bin" }, { kind: "dir", path: "/opt/lo" }, { kind: "file", path: "/etc/ld.so.cache" }, { kind: "mask", path: "/opt/lo/data" }];
    const b = sandboxCommand({ kind: "bwrap", path: "/usr/bin/bwrap" }, plan, "/tmp/trellis-convert-x", "/usr/bin/soffice", ["--headless", "in"]);
    assert.equal(b.cmd, "/usr/bin/bwrap");
    for (const f of ["--unshare-all", "--die-with-parent"]) assert.ok(b.args.includes(f), f);
    const at = (...xs) => { for (let i = 0; i < b.args.length; i++) if (xs.every((x, k) => b.args[i + k] === x)) return i; return -1; };
    assert.ok(at("--ro-bind", "/usr", "/usr") >= 0 && at("--symlink", "usr/bin", "/bin") >= 0);
    assert.ok(at("--tmpfs", "/tmp") < at("--ro-bind", "/opt/lo", "/opt/lo"), "/tmp is emptied before the other binds");
    assert.ok(at("--ro-bind", "/opt/lo", "/opt/lo") < at("--tmpfs", "/opt/lo/data"), "the mask comes after the bind it covers");
    assert.equal(b.args.filter(x => x === "--bind").length, 1, "one writable bind"); assert.ok(at("--bind", "/tmp/trellis-convert-x", "/tmp/trellis-convert-x") >= 0);
    assert.deepEqual(b.args.slice(-4), ["--", "/usr/bin/soffice", "--headless", "in"]);
    const u = sandboxCommand({ kind: "unshare", path: "/usr/bin/unshare" }, plan, "/tmp/trellis-convert-x", "/usr/bin/soffice", ["--headless", "in"]);
    for (const f of ["--mount", "--net", "--pid", "--fork", "--kill-child"]) assert.ok(u.args.includes(f), f);
    assert.deepEqual(u.args.slice(-6), ["work", "/tmp/trellis-convert-x", "--", "/usr/bin/soffice", "--headless", "in"]);
    assert.ok(!u.args[u.args.indexOf("-c") + 1].includes("/opt/lo"), "paths are arguments, never script text");
    assert.deepEqual(sandboxCommand(null, plan, "/w", "/usr/bin/soffice", ["a"]), { cmd: "/usr/bin/soffice", args: ["a"] });
  });
  test("start-up detection runs `true` in each sandbox and takes the first that works; off means none", { skip: process.platform !== "linux" && "linux only" }, () => {
    const calls = []; const spawnSync = ok => (cmd, args) => { calls.push(path.basename(cmd)); return { status: ok(path.basename(cmd)) ? 0 : 1 }; };
    const plan = sandboxPlan({ bin: "/usr/bin/soffice", dataDir: tmp });
    const env = { PATH: "/usr/bin:/bin" };
    if (findBin("bwrap")) assert.equal(detectSandbox("auto", plan, tmp, env, spawnSync(() => true)).kind, "bwrap");
    if (findBin("unshare")) { calls.length = 0; assert.equal(detectSandbox("auto", plan, tmp, env, spawnSync(n => n === "unshare")).kind, "unshare", "falls back to unshare"); }
    assert.equal(detectSandbox("auto", plan, tmp, env, spawnSync(() => false)), null);
    assert.equal(detectSandbox("off", plan, tmp, env, spawnSync(() => true)), null);
    assert.equal(detectSandbox("firejail", plan, tmp, env, spawnSync(() => true)), null, "unknown kinds are never run");
    if (findBin("bwrap")) {
      const warns = [];
      assert.equal(detectSandbox("bwrap", plan, tmp, env, (cmd, args) => ({ status: args.includes("--version") ? 1 : 0 }), "/usr/bin/soffice", { warn: m => warns.push(m) }), null, "a LibreOffice that does not start inside is not used");
      assert.ok(warns.some(w => /does not start inside the bwrap sandbox/.test(w)));
      assert.equal(detectSandbox("bwrap", plan, tmp, env, () => ({ status: 0 }), "/usr/bin/soffice").kind, "bwrap");
    }
    assert.deepEqual(fs.readdirSync(tmp).filter(n => n.startsWith("trellis-convert-")), [], "probe directories removed");
  });
  test("the run goes through the sandbox; no sandbox warns; TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED turns conversion off without one", async () => {
    const fake = fakeSoffice();
    try {
      const calls = [], warns = [], errors = [];
      const logger = { info() {}, warn: (m) => warns.push(m), error: (m) => errors.push(m) };
      const { EventEmitter } = require("node:events");
      const spawn = (cmd, args, o) => { calls.push({ cmd, args, o }); const c = new EventEmitter(); c.pid = 0; c.stderr = new EventEmitter(); setImmediate(() => c.emit("close", 1)); return c; };
      const conv = createConverter({ libreoffice: fake.bin, convertTmpDir: tmp, dataDir: tmp }, { logger, spawn, sandbox: { kind: "bwrap", path: "/usr/bin/bwrap" } });
      assert.equal(conv.sandbox, "bwrap");
      await assert.rejects(conv.convert(ODT(), "pdf"), e => e.status === 422);
      assert.equal(calls[0].cmd, "/usr/bin/bwrap"); assert.ok(calls[0].args.includes(fake.bin) && calls[0].args.includes("--unshare-all"));
      const none = createConverter({ libreoffice: fake.bin, convertTmpDir: tmp, dataDir: tmp }, { logger, spawn, sandbox: null });
      assert.ok(none.enabled && warns.some(w => /no filesystem sandbox/.test(w)), "a start-up warning without a sandbox");
      const req = createConverter({ libreoffice: fake.bin, convertTmpDir: tmp, dataDir: tmp, convertSandboxRequired: true }, { logger, spawn, sandbox: null });
      assert.equal(req.enabled, false); assert.deepEqual(req.info(), { available: false }); assert.ok(errors.some(e => /SANDBOX_REQUIRED/.test(e)));
      const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_SANDBOX: "off", TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED: "1" });
      try { assert.deepEqual((await h.api("GET", "/v1/convert")).json, { available: false }); assert.equal(h.config.convertSandbox, "off"); assert.equal(h.config.convertSandboxRequired, true); } finally { await h.close(); }
    } finally { fake.rm(); }
  });
});

const KINDS = process.platform === "linux" ? ["bwrap", "unshare"].filter(k => findBin(k)) : [];
describe("CV-S16 the sandbox itself, without LibreOffice: a program run in it reads the bound path, not the data directory, and has no network", () => {
  for (const kind of KINDS) test(kind, { timeout: 60000 }, async t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sandbox-")), visible = path.join(tmp, "visible"), dataDir = path.join(visible, "data"), other = path.join(tmp, "other"), work = path.join(tmp, "work");
    for (const d of [visible, dataDir, other, work, path.join(work, "root")]) fs.mkdirSync(d);
    for (const d of [visible, dataDir, other]) fs.writeFileSync(path.join(d, "f"), "text of " + path.basename(d));
    try {
      const plan = sandboxPlan({ bin: "/bin/sh", extra: [visible], dataDir });
      const sb = detectSandbox(kind, plan, tmp, process.env, spawnSync); if (!sb) { t.skip(`${kind} does not work on this machine`); return; }
      const script = 'for f in "$@"; do if [ -r "$f" ]; then cat "$f"; else printf no; fi; printf "|"; done; (: > "$1.new") 2>/dev/null && printf written || printf read-only; printf "|"; tail -n +3 /proc/net/dev | grep -vc "^ *lo:"';
      const c = sandboxCommand(sb, plan, work, "/bin/sh", ["-c", script, "sh", ...[visible, dataDir, other].map(d => path.join(d, "f"))]);
      const r = spawnSync(c.cmd, c.args, { cwd: work, env: { PATH: "/usr/bin:/bin" }, encoding: "utf8", timeout: 30000 });
      assert.equal(r.stdout.trim(), "text of visible|no|no|read-only|0", r.stderr);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe("CV-S15 the layers behind the sanitiser, each on its own, with the real soffice (sanitiser bypassed)", { skip: !SOFFICE && "soffice not installed" }, () => {
  let tmp, dataDir, visible, net;
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-layers-")); net = await listener();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-data-")); fs.writeFileSync(path.join(dataDir, "secret.png"), PNG);
    visible = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-visible-")); fs.writeFileSync(path.join(visible, "shown.png"), PNG);
  });
  after(async () => { await net.close(); for (const d of [tmp, dataDir, visible]) fs.rmSync(d, { recursive: true, force: true }); });
  const conv = (mode, extra = {}) => createConverter(Object.assign({ libreoffice: fs.realpathSync(SOFFICE), convertTmpDir: tmp, convertTimeoutMs: 120000, dataDir, convertSandbox: mode, convertSandboxBind: [visible] }, extra), { testRawInput: true });
  test("the profile alone (no sandbox): style, fill, header and inline images fetch nothing", { timeout: 300000 }, async () => {
    const c = conv("off"); assert.equal(c.sandbox, "");
    for (const [k, mk] of Object.entries(R7)) { const r = await c.convert(mk(net.url("profile-" + k), "xl"), "pdf"); assert.equal(r.bytes.slice(0, 5).toString(), "%PDF-"); }
    await sleep(300); assert.deepEqual(net.hits, [], "the removed network providers leave LibreOffice nothing to fetch with");
  });
  // whether this LibreOffice loads a linked picture at all, with no sandbox and its own default profile: some builds do not,
  // and then "no picture in the PDF" says nothing about the layers (the direct check below does not depend on it)
  let loads = null;
  const loadsLinks = () => {
    if (loads !== null) return loads;
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-links-"));
    try {
      fs.writeFileSync(path.join(d, "a.odt"), R7.background(`file://${path.join(visible, "shown.png")}`, "xlink"));
      execFileSync(SOFFICE, [`-env:UserInstallation=file://${d}/profile`, "--headless", "--convert-to", "pdf", "--outdir", d, path.join(d, "a.odt")], { stdio: "ignore", timeout: 120000 });
      loads = pdfHasImage(fs.readFileSync(path.join(d, "a.pdf")));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    return loads;
  };
  for (const kind of KINDS) {
    test(`${kind}: no local file outside the sandbox, the data directory hidden, no network; a bound path is readable (control)`, { timeout: 300000 }, async t => {
      const links = loadsLinks(); if (!links) t.diagnostic("this LibreOffice loads no linked pictures: the picture controls are left out; the sandbox itself is checked directly in the next case");
      const c = conv(kind); assert.equal(c.sandbox, kind);
      for (const [k, mk] of Object.entries(R7)) {
        assert.ok(!pdfHasImage((await c.convert(mk(`file://${path.join(dataDir, "secret.png")}`, "xl"), "pdf")).bytes), `${k}: the data directory is not readable`);
        assert.ok(!pdfHasImage((await c.convert(mk(net.url(kind + "-" + k), "xl"), "pdf")).bytes), `${k}: no fetch`);
      }
      if (links) assert.ok(pdfHasImage((await c.convert(R7.background(`file://${path.join(visible, "shown.png")}`, "xl"), "pdf")).bytes), "control: the same payload does read a file the sandbox shows");
      await sleep(300); assert.deepEqual(net.hits, []);
      // the data directory under a read-only bind is covered, not shown
      fs.mkdirSync(path.join(visible, "data"), { recursive: true }); fs.writeFileSync(path.join(visible, "data", "inner.png"), PNG);
      const masked = createConverter({ libreoffice: fs.realpathSync(SOFFICE), convertTmpDir: tmp, convertTimeoutMs: 120000, dataDir: path.join(visible, "data"), convertSandbox: kind, convertSandboxBind: [visible] }, { testRawInput: true });
      if (links) assert.ok(pdfHasImage((await masked.convert(R7.background(`file://${path.join(visible, "shown.png")}`, "xl"), "pdf")).bytes), "control: the bound path is still readable");
      assert.ok(!pdfHasImage((await masked.convert(R7.background(`file://${path.join(visible, "data", "inner.png")}`, "xl"), "pdf")).bytes), "a data directory under a bound path is masked");
      assert.deepEqual(fs.readdirSync(tmp), [], "run directories removed");
    });
    test(`${kind}: the timeout kills the sandboxed run and everything in it`, { timeout: 120000 }, async () => {
      const c = conv(kind, { convertTimeoutMs: 400 });
      await assert.rejects(c.convert(R7.image("Pictures/none.png", "xlink"), "pdf"), e => e.status === 504);
      await sleep(500);
      const left = fs.readdirSync("/proc").filter(p => /^\d+$/.test(p)).filter(p => { try { return fs.readFileSync(`/proc/${p}/cmdline`, "utf8").includes(tmp) && !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${p}/stat`, "utf8")); } catch { return false; } });
      assert.deepEqual(left, [], "no process of the run is left"); assert.deepEqual(fs.readdirSync(tmp), []);
    });
  }
});
