"use strict";
/* Untrusted input reaching costly or dangerous sinks (the input-sanitisation audit): every test sends the input that used to
 * stall the event loop, escape a path or leak a token, and checks the answer and the time it took.
 * ISF-01..04 regex time on e-mail, link-preview and CalDAV input; ISF-05 IMAP memory; ISF-06 static-site redirect;
 * ISF-07 malformed percent-encoding; ISF-08 backup links; ISF-09 cross-origin "next" links. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { startApp, TOKEN_A } = require("./helpers");
const { readInbound, emailToTask, inertImages } = require("../src/email-in");
const { mailToTask, Conn } = require("../src/imap-watch");
const { parsePreview } = require("../src/link-preview");
const { createWebApp } = require("../src/webapp");
const backup = require("../src/backup");

/** ms taken by fn() */
const timed = fn => { const t = Date.now(); const r = fn(); return [Date.now() - t, r]; };
// the old code took tens of seconds (or hours) on these inputs; linear code takes milliseconds, so 1.5 s leaves room for a slow CI
const BUDGET = 1500;

describe("ISF untrusted input", () => {
  test("ISF-01 e-mail: an HTML part of 300k '<', a body of '](' repeated and a 5 MB body are parsed in linear time", () => {
    const raw = "From: a@example.com\r\nSubject: x\r\nContent-Type: text/html\r\n\r\n" + "<".repeat(300000);
    const [ms1, mail] = timed(() => readInbound("message/rfc822", Buffer.from(raw)));
    assert.ok(ms1 < BUDGET, `HTML strip took ${ms1} ms`);
    assert.equal(typeof mail.text, "string");
    const [ms2] = timed(() => inertImages("](".repeat(300000)));
    assert.ok(ms2 < BUDGET, `inertImages took ${ms2} ms`);
    const [ms3, t] = timed(() => emailToTask({ subject: "s", text: "](".repeat(2.5 * 1024 * 1024), from: "a@example.com" }));
    assert.ok(ms3 < BUDGET, `emailToTask took ${ms3} ms`);
    assert.ok(t.notes.length <= 20000);
    const [ms4, m] = timed(() => mailToTask(Buffer.from("Subject: s\r\nContent-Type: text/html\r\n\r\n" + "<".repeat(300000) + "](".repeat(300000))));
    assert.ok(ms4 < BUDGET, `IMAP mailToTask took ${ms4} ms`);
    assert.ok(m.notes.length <= 20020);
    // the embed-title strip still works on ordinary links
    assert.equal(inertImages('[doc](https://x.example/a.pdf "pdf")'), "[doc](https://x.example/a.pdf)");
  });

  test("ISF-02 link preview: 512 KB of '<meta ', '<title' or '<' in a title is parsed in linear time", () => {
    for (const body of ["<meta ".repeat(90000), "<title".repeat(90000), "<title>" + "<".repeat(500000), "<meta name=description content=\"" + "<".repeat(500000)]) {
      const [ms, r] = timed(() => parsePreview(body, "https://example.com/"));
      assert.ok(ms < BUDGET, `parsePreview took ${ms} ms on ${body.slice(0, 12)}…`);
      assert.equal(typeof r.title, "string");
    }
    const ok = parsePreview('<html><head><TITLE lang="en">Hello &amp; welcome</TITLE><meta property="og:description" content="Desc"></head>', "https://example.com/");
    assert.equal(ok.title, "Hello & welcome"); assert.equal(ok.description, "Desc");
  });

  describe("CalDAV and HTTP", () => {
    let h;
    before(async () => { h = await startApp(); });
    after(async () => { await h.close(); });
    const dav = (method, p, body) => fetch(h.base + p, { method, headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/xml", Depth: "1" }, body });

    test("ISF-03 CalDAV: PROPFIND / REPORT bodies of '<a ', '<!--' or '<prop-filter ' repeated answer quickly", async () => {
      for (const [method, p, body] of [
        ["PROPFIND", "/dav/", "<propfind>" + "<a ".repeat(400000)],
        ["PROPFIND", "/dav/", "<propfind>" + "<!--".repeat(400000)],
        ["PROPFIND", "/dav/", "<propfind>" + "<?".repeat(400000)],
        ["REPORT", "/dav/calendars/inbox/", "<calendar-query>" + "<prop-filter ".repeat(120000)],
        ["REPORT", "/dav/calendars/inbox/", "<calendar-query>" + "<comp-filter ".repeat(120000)],
      ]) {
        const t = Date.now(); const r = await dav(method, p, body); await r.text();
        assert.ok(Date.now() - t < BUDGET * 2, `${method} ${body.slice(0, 20)}… took ${Date.now() - t} ms`);
        assert.ok(r.status < 500, `${method} answered ${r.status}`);
      }
      // a normal PROPFIND still lists the requested properties
      const ok = await dav("PROPFIND", "/dav/", '<?xml version="1.0"?><!-- c --><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>');
      assert.equal(ok.status, 207); assert.match(await ok.text(), /resourcetype/);
    });

    test("ISF-07 malformed percent-encoding in a path is a 400, not a 500", async () => {
      for (const [m, p] of [["GET", "/v1/pages/%E0"], ["DELETE", "/v1/contexts/%E0"]]) {
        const r = await h.api(m, p);
        assert.equal(r.status, 400, `${m} ${p} answered ${r.status}`);
      }
      const mg = await dav("REPORT", "/dav/calendars/inbox/", '<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/></d:prop><d:href>/dav/calendars/inbox/%E0.ics</d:href></c:calendar-multiget>');
      assert.equal(mg.status, 207); assert.match(await mg.text(), /404/);
    });
  });

  test("ISF-05 IMAP: a server streaming literals or untagged lines is cut off before memory grows past the cap", () => {
    const sock = Object.assign(new EventEmitter(), { setTimeout() {}, write() {}, destroy() {} });
    const c = new Conn(sock, { maxLiteral: 5 * 1024 * 1024 });
    // 2,000 one-byte literals in one response (each costs ~14 bytes of line, so the 512 KB line cap never fired)
    let chunk = "* 1 FETCH (X {1}\r\nZ"; for (let i = 0; i < 2000; i++) chunk += " {1}\r\nZ";
    c.feed(Buffer.from(chunk));
    assert.ok(c.failed, "too many literals must fail the connection");
    assert.match(String(c.failed.message), /too many parts/);
    const c2 = new Conn(Object.assign(new EventEmitter(), { setTimeout() {}, write() {}, destroy() {} }), { maxLiteral: 5 * 1024 * 1024 });
    const big = Buffer.alloc(5 * 1024 * 1024 - 64, 65);
    for (let i = 0; i < 3 && !c2.failed; i++) c2.feed(Buffer.concat([Buffer.from(`* ${i + 1} FETCH (BODY[] {${big.length}}\r\n`), big, Buffer.from(")\r\n")]));
    assert.ok(c2.failed, "untagged responses past the per-command cap must fail the connection");
    assert.match(String(c2.failed.message), /more than Trellis keeps/);
  });

  test("ISF-06 static web app: a '//host/..' path never becomes an off-site redirect", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "isf-web-")); fs.mkdirSync(path.join(dir, "js")); fs.writeFileSync(path.join(dir, "index.html"), "x");
    const web = createWebApp(dir);
    const call = async p => { const res = { headers: null, code: 0, writeHead(c, h) { this.code = c; this.headers = h; }, end() {} }; await web.serve({ method: "GET", headers: {} }, res, p); return res; };
    for (const p of ["//evil.example/..%2Fjs", "//evil.example/../js", "/\\evil.example/../js", "/."]) {
      const r = await call(p);
      if (r.code === 301) assert.ok(/^\/(?![/\\])/.test(r.headers.Location), `${p} → ${r.headers.Location}`);
    }
    assert.equal((await call("/js")).headers.Location, "/js/");
  });

  test("ISF-08 backup restore refuses a backup whose files are symbolic links", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "isf-bk-"));
    const secret = path.join(root, "secret.txt"); fs.writeFileSync(secret, "outside the backup");
    const bk = path.join(root, "bk"); fs.mkdirSync(path.join(bk, "data"), { recursive: true });
    fs.symlinkSync(secret, path.join(bk, "data", "data.json"));
    const sha = require("node:crypto").createHash("sha256").update("outside the backup").digest("hex");
    fs.writeFileSync(path.join(bk, "backup.json"), JSON.stringify({ format: "trellis-backup", v: 1, files: [{ path: "data.json", sha256: sha }] }));
    assert.throws(() => backup.verify(bk), /link or a non-file/);
    const dirLink = path.join(root, "bk2"); fs.mkdirSync(path.join(dirLink, "data"), { recursive: true }); fs.mkdirSync(path.join(root, "elsewhere"));
    fs.writeFileSync(path.join(root, "elsewhere", "data.json"), "outside the backup");
    fs.symlinkSync(path.join(root, "elsewhere"), path.join(dirLink, "data", "ns"));
    fs.writeFileSync(path.join(dirLink, "backup.json"), fs.readFileSync(path.join(bk, "backup.json"), "utf8").replace('"data.json"', '"ns/data.json"'));
    assert.throws(() => backup.verify(dirLink), /link or a non-file/);
  });

  test("ISF-09 task sources follow a paging 'next' link only on the same origin (the token goes with it)", async () => {
    const GX = require("../vendor/integrations-extra.js");
    const seen = [];
    const fakeFetch = async (url, init) => {
      seen.push({ url: String(url), auth: (init && init.headers && (init.headers["PRIVATE-TOKEN"] || init.headers.Authorization)) || null });
      const first = seen.length === 1;
      return new Response(JSON.stringify(first ? [{ id: 1, iid: 1, project_id: 1, title: "a", state: "opened", updated_at: "2026-01-01T00:00:00Z", web_url: "https://gl.example/a" }] : []), {
        status: 200, headers: { "Content-Type": "application/json", Link: first ? '<https://attacker.example/steal?page=2>; rel="next"' : "" },
      });
    };
    await GX.SOURCES.gitlab.fetch({ baseUrl: "https://gl.example", token: "glpat-secret" }, { fetch: fakeFetch });
    assert.ok(seen.every(s => new URL(s.url).host === "gl.example"), "requests: " + seen.map(s => s.url).join(", "));
  });
});
