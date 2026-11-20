"use strict";
/* Document conversion with LibreOffice (src/convert.js, POST / GET /v1/convert; README "Document conversion").
   CV-S01 off by default; CV-S02 enabling (path / auto); CV-S03 auth and scopes; CV-S04 input checks (size cap, ODF signature,
   zip bombs, DTDs, targets); CV-S05 the soffice command line, profile and environment; CV-S06 sanitising before soffice;
   CV-S07 timeout kills the process tree; CV-S08 concurrency limit and queue; CV-S09 per-token rate limit; CV-S10 temporary
   files always removed; CV-S11 a real LibreOffice conversion when soffice is installed.
   soffice is mocked by a small script (test/fixtures are not needed: it is written per test) that records how it was run. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { execFileSync } = require("node:child_process");
const { startApp, TOKEN_A } = require("./helpers");
const { resolveSoffice, readOdfZip, REGISTRY } = require("../src/convert");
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
const alive = pid => { try { process.kill(pid, 0); } catch { return false; } try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8")); } catch { return true; } };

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
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin });
    try { const g = await h.api("GET", "/v1/convert"); assert.deepEqual(g.json, { available: true, formats: { odt: ["pdf", "docx"], ods: ["pdf", "xlsx"], odp: ["pdf", "pptx"] }, maxBytes: 20 * 1024 * 1024 }); } finally { await h.close(); }
  });
});

describe("CV-S03..S06 conversions with a fake soffice", () => {
  let h, fake, tmp;
  before(async () => {
    fake = fakeSoffice(); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-"));
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_MAX_BYTES: String(256 * 1024), TRELLIS_SYNC_CONVERT_RATE_MAX: "0" });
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
    const r = await h.api("POST", "/v1/convert?to=pdf&name=" + encodeURIComponent("../../etc/passwd; rm -rf /"), { raw: ODT(), headers: { "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="../../evil.odt"' } });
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

describe("CV-S07 a run past the timeout is killed with its whole process tree", () => {
  let h, fake, tmp;
  before(async () => { fake = fakeSoffice("hang"); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-")); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_TIMEOUT_MS: "700" }); });
  after(async () => { await h.close(); fake.rm(); fs.rmSync(tmp, { recursive: true, force: true }); });
  test("504 after the timeout; soffice and its children are gone; nothing is left in the temp directory", async () => {
    const t0 = Date.now(); const r = await post(h, ODT()); const took = Date.now() - t0;
    assert.equal(r.status, 504); assert.match(r.json.error, /too long/); assert.ok(took >= 650 && took < 5000, "took " + took);
    const [run] = fake.log(); assert.ok(run.grandchild > 0);
    for (let i = 0; i < 20 && (alive(run.pid) || alive(run.grandchild)); i++) await sleep(50);
    assert.equal(alive(run.pid), false, "soffice killed"); assert.equal(alive(run.grandchild), false, "its child killed too");
    assert.deepEqual(fs.readdirSync(tmp), [], "run directory removed"); assert.equal(h.app.converter.stats.timeouts, 1);
  });
});

describe("CV-S08 concurrency: N runs at a time, a bounded queue, 503 past it", () => {
  let h, fake, tmp;
  before(async () => { fake = fakeSoffice("slow"); tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-convert-root-")); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_CONCURRENCY: "1", TRELLIS_SYNC_CONVERT_QUEUE: "1", TRELLIS_SYNC_CONVERT_RATE_MAX: "0" }); });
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
  before(async () => { fake = fakeSoffice(); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_RATE_MAX: "2" }); });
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
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_LIBREOFFICE: fake.bin, TRELLIS_SYNC_CONVERT_TMP: tmp, TRELLIS_SYNC_CONVERT_RATE_MAX: "0" });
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
  });
});
