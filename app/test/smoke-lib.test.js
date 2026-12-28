// Unit tests of test/smoke-lib.js (the shared per-case runner of the smoke suites), against a stand-in browser: no
// browser needed. Ids SML-xx. Run: node app/test/smoke-lib.test.js
"use strict";
const assert = require("node:assert/strict");
const { suite, selector } = require("./smoke-lib.js");
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

/** A stand-in browser: contexts and pages that record what the runner asked of them. */
function fakeBrowser(log) {
  return {
    async newContext(o) {
      log.contexts = (log.contexts || 0) + 1; log.ctxOpts = o;
      return {
        async newPage() {
          const on = {};
          const page = {
            on: (ev, cb) => { (on[ev] = on[ev] || []).push(cb); },
            emit: (ev, x) => (on[ev] || []).forEach(cb => cb(x)),
            async route(re, h) { page.routeRe = re; page.routeH = h; },
            async addInitScript(f, a) { log.init = [f, a]; },
            clock: { async install(o) { log.clock = o.time; } },
            async goto(u) { log.url = u; },
            async waitForFunction() { return true; },
            async evaluate(f, a) { return typeof f === "function" ? f(a) : null; },
            async waitForTimeout() {},
          };
          log.pages = (log.pages || []).concat(page);
          return page;
        },
        async close() { log.closed = (log.closed || 0) + 1; },
      };
    },
    async close() { log.browserClosed = true; },
  };
}
/** Run a suite quietly (its console lines are not this test's output) and restore the exit code. */
async function quiet(fn) {
  const log = console.log, code = process.exitCode; const out = []; console.log = (...a) => out.push(a.join(" "));
  try { return { r: await fn(), out }; } finally { console.log = log; process.exitCode = code; }
}

(async () => {
  await t("SML-01 selection: no value runs all; ids are exact; X* is a prefix; a list mixes both", async () => {
    assert.equal(selector("")("A-1"), true);
    const s = selector("A-1,B*");
    assert.deepEqual(["A-1", "A-10", "B-2", "BX", "C-1"].map(s), [true, false, true, true, false]);
  });

  await t("SML-02 ONLY picks the cases: an unselected case's body never runs and opens no context", async () => {
    const log = {}; const ran = [];
    const { r } = await quiet(() => { const S = suite("x", { launch: async () => fakeBrowser(log), only: "K-2" }); return S.run(async () => { await S.T("K-1", () => { ran.push(1); }); await S.T("K-2", () => { ran.push(2); }); }); });
    assert.equal(r, true); assert.deepEqual(ran, [2]); assert.equal(log.contexts, 1); assert.equal(log.closed, 1);
  });

  await t("SML-03 every http(s) request is aborted by default; the case's allow() and the sync server's address go through", async () => {
    const log = {}; const S = suite("x", { launch: async () => fakeBrowser(log), only: "" });
    await quiet(() => S.run(() => S.T("N-1", () => {}, { allow: u => u.startsWith("https://ok.example/") })));
    const p = log.pages[0]; const seen = [];
    const req = url => ({ request: () => ({ url: () => url }), abort: () => seen.push("abort " + url), continue: () => seen.push("go " + url) });
    assert.ok(p.routeRe.test("https://cdn.example/x.js") && p.routeRe.test("http://a.example/"), "the route covers http and https");
    await p.routeH(req("https://cdn.example/x.js")); await p.routeH(req("https://ok.example/a"));
    assert.deepEqual(seen, ["abort https://cdn.example/x.js", "go https://ok.example/a"]);
    assert.deepEqual(p.blocked, ["https://cdn.example/x.js"], "the aborted address is kept on the page");
    assert.match(log.url, /^file:\/\/.*index\.html#inbox$/, "the app opens from the file at #inbox");
  });

  await t("SML-04 a page error fails the case, the next case still runs, and run() reports the failure", async () => {
    const log = {}; let second = false;
    const { r, out } = await quiet(() => { const S = suite("errs", { launch: async () => fakeBrowser(log), only: "" }); return S.run(async () => {
      await S.T("E-1", ({ p, ok }) => { ok(true, "fine so far"); p.emit("pageerror", { message: "boom" }); });
      await S.T("E-2", ({ ok }) => { second = true; ok(true, "runs"); });
    }); });
    assert.equal(r, false); assert.equal(second, true);
    assert.ok(out.some(l => /FAIL - E-1: check failed: no page errors: boom/.test(l)), "the failure names the page error");
    assert.ok(out.some(l => /errs: 1 failed/.test(l)), "the summary counts it");
  });

  await t("SML-05 options: before(), init script, clock, viewport and colour scheme reach the page; checks are counted", async () => {
    const log = {}; const S = suite("x", { launch: async () => fakeBrowser(log), only: "" }); const f = a => a;
    const order = []; const before = async p => { order.push(p.routeRe ? "after route" : "before route"); log.url && order.push("after goto"); };
    const { out } = await quiet(() => S.run(() => S.T("O-1", ({ ok }) => { ok(1, "a"); ok(1, "b"); }, { init: [f, 7], time: "2026-11-18T10:00:00", width: 390, dark: true, hash: "#today", before })));
    assert.deepEqual(order, ["before route"], "o.before runs before the network rule and the first load");
    assert.deepEqual(log.init, [f, 7]); assert.equal(+log.clock, +new Date("2026-11-18T10:00:00"));
    assert.equal(log.ctxOpts.viewport.width, 390); assert.equal(log.ctxOpts.colorScheme, "dark"); assert.match(log.url, /#today$/);
    assert.equal(S.count(), 3, "two checks and the page-error check"); assert.ok(out.some(l => /x: 3 checks passed/.test(l)));
  });

  await t("SML-06 a browser that does not start fails the suite instead of passing it", async () => {
    const { r } = await quiet(() => suite("x", { launch: async () => { throw new Error("no browser"); }, only: "" }).run(async () => {}));
    assert.equal(r, false);
  });

  await t("SML-08 open() gives a second device: its own context and page, its page errors fail the case, both contexts close", async () => {
    const log = {};
    const { r, out } = await quiet(() => { const S = suite("dev", { launch: async () => fakeBrowser(log), only: "" }); return S.run(() => S.T("D-1", async ({ p, open, ok }) => {
      const q = await open({ hash: "#today" });
      ok(q !== p && q.ctx !== p.ctx && log.contexts === 2, "a second context and page");
      ok(/#today$/.test(log.url), "the second page opens with its own options");
      q.emit("pageerror", { message: "second boom" });
    })); });
    assert.equal(r, false); assert.equal(log.closed, 2, "both contexts close");
    assert.ok(out.some(l => /FAIL - D-1: check failed: no page errors: second boom/.test(l)), "the second page's error fails the case");
  });

  await t("SML-09 o.http serves the app folder on 127.0.0.1, opens the page there and lets its requests through", async () => {
    const log = {}; let base = null;
    await quiet(() => { const S = suite("web", { launch: async () => fakeBrowser(log), only: "" }); return S.run(() => S.T("W-1", async () => {
      base = log.url.replace(/\/index\.html#inbox$/, "");
      const r = await fetch(base + "/index.html"); assert.equal(r.status, 200, "the folder is served");
    }, { http: true })); });
    assert.match(log.url, /^http:\/\/127\.0\.0\.1:\d+\/index\.html#inbox$/);
    const p = log.pages[0]; const seen = [];
    await p.routeH({ request: () => ({ url: () => base + "/js/x.js" }), abort: () => seen.push("abort"), continue: () => seen.push("go") });
    assert.deepEqual(seen, ["go"]);
    await assert.rejects(fetch(base + "/index.html"), "the server stops with the case");
  });

  await t("SML-10 o.ignore leaves out the page errors a case causes on purpose, and only those; o.downloads reaches the context", async () => {
    const log = {};
    const { r, out } = await quiet(() => { const S = suite("ign", { launch: async () => fakeBrowser(log), only: "" }); return S.run(() => S.T("I-1", ({ p }) => {
      p.emit("pageerror", { message: "KDG boom on purpose" }); p.emit("pageerror", { message: "a real fault" });
    }, { ignore: /KDG boom/, downloads: true })); });
    assert.equal(r, false); assert.equal(log.ctxOpts.acceptDownloads, true);
    assert.ok(out.some(l => /no page errors: a real fault$/.test(l)), "the real fault fails the case, the expected one is left out: " + out.join(" / "));
  });

  await t("SML-07 ratchet: smoke suites with their own inline per-case runner may only fall (TST-02; migrate to test/smoke-lib.js)", async () => {
    // 122 suites had one when the shared runner came (2026-12-14); e-sec, net-sec and ai-gate were the pilot, and
    // save-errors, ws2-gaps, link-providers, d-plugins, audit8-app, ws1-gaps and the three sync suites (delta-sync,
    // inbox-sync, edgeless-sync), r15, r16, r10 and k-diag followed. Lower INLINE_MAX when the count falls; never raise
    // it.
    const INLINE_MAX = 106;
    const fs = require("node:fs"), path = require("node:path");
    const re = /(^|\n)[ \t]*(?:const|let) T = async\b|\basync function T\(/;
    assert.ok(re.test("const T = async (id, fn) => {}") && re.test("  async function T(id) {}") && !re.test("const { T, run } = suite(\"x\");"), "the check sees an inline runner, not the shared one");
    const own = fs.readdirSync(__dirname).filter(f => f.endsWith(".smoke.js") && re.test(fs.readFileSync(path.join(__dirname, f), "utf8")));
    assert.ok(own.length <= INLINE_MAX, `${own.length} smoke suites define their own runner (at most ${INLINE_MAX}): use test/smoke-lib.js suite()`);
    if (own.length < INLINE_MAX) console.log(`  note: inline runners fell to ${own.length}; lower INLINE_MAX in test/smoke-lib.test.js`);
  });

  await t("SML-11 serialChecks: a failed check is logged and the script goes on; the exit lists every failure and exits 1", async () => {
    const { execFileSync } = require("node:child_process"), path = require("node:path");
    const lib = JSON.stringify(path.join(__dirname, "smoke-lib.js"));
    const run = code => { try { return { out: execFileSync(process.execPath, ["-e", code], { encoding: "utf8" }), status: 0 }; } catch (e) { return { out: e.stdout, status: e.status }; } };
    const bad = run(`const SC = require(${lib}).serialChecks(); SC.check(true, "first"); SC.check(false, "second"); SC.check(false, "third"); console.log("after");`);
    assert.equal(bad.status, 1);
    assert.match(bad.out, /ok - first\nFAIL second\nFAIL third\nafter\n/, "the script went on after the failed check");
    assert.match(bad.out, /2 of 3 checks failed:\n  - second\n  - third/);
    const good = run(`const SC = require(${lib}).serialChecks(); SC.check(1, "a"); console.log(SC.count());`);
    assert.deepEqual([good.status, good.out], [0, "  ok - a\n1\n"]);
  });

  await t("SML-12 ratchet: no serial smoke script (no cases) ends at its first failed check (TST-09; use serialChecks)", async () => {
    const fs = require("node:fs"), path = require("node:path");
    const runner = /(^|\n)[ \t]*(?:const|let) T = async\b|\basync function T\(|\bsuite\(/;
    const hard = /\bconst ok = [^\n]*(?:throw new Error|assert\.ok\()/;
    assert.ok(hard.test('const ok = (c, m) => { if (!c) throw new Error("x"); };') && !hard.test("const ok = (c, m) => SC.check(c, m);"), "the check sees a throwing ok()");
    const serial = fs.readdirSync(__dirname).filter(f => f.endsWith(".smoke.js")).filter(f => { const s = fs.readFileSync(path.join(__dirname, f), "utf8"); return !runner.test(s) && hard.test(s); });
    assert.deepEqual(serial, [], "these serial smoke scripts stop at their first failed check: use serialChecks() from test/smoke-lib.js");
  });

  console.log(`smoke-lib.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
