/* Files the sync server held in the clear are sealed once sync encryption is turned on (js/tasks/attachments-reseal.js,
 * js/sync/sync-rot.js stale()), ids RSP-xx. The real server serves the page; the check reads its data directory as a thief would.
 *   RSP-01 a large attachment, a synced page version and a voice note sent to the server, all stored while the library was plain:
 *          after encryption is turned on and a sync, the records name sealed copies; three days later none of the three
 *          can be found on the server's disk. (Regression: they stayed there in the clear for good.)
 *   RSP-02 a second device that joins with the passphrase opens all three.
 *   RSP-03 with nothing left to do a sync starts no pass.
 * Needs the sync server serving the page, so run it from a copy of app/ and server/ outside .claude/.
 * Run: node app/test/reseal-plain.smoke.js */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const { until } = require("./wait-lib.js");
const TOKEN = "rsp-smoke-library-token-0123456789", PASS = "a passphrase for the sealed files";
let n = 0; const fails = []; let id = "RSP-00";
const ok = (c, m) => { n++; if (!c) { fails.push(id + ": " + m); console.log("FAIL " + id + ": " + m); } else console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch(); let srv = null; const errs = [];
  try {
    srv = await startSyncServer({ env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_RATE_LIMIT: "100000", TRELLIS_SYNC_WEB_DIR: path.resolve(__dirname, ".."), TRELLIS_SYNC_LOG_LEVEL: "error" }, tmpPrefix: "rsp-" }); const base = srv.base;
    const dir = srv.dataDir; if (!dir) throw new Error("startSyncServer gives no data directory");
    /** The files of the server's disk that hold word. */
    const holding = word => fs.readdirSync(dir, { recursive: true }).map(f => path.join(dir, String(f))).filter(f => fs.statSync(f).isFile() && fs.readFileSync(f).includes(word)).map(f => path.relative(dir, f));
    const dev = async () => {
      const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } }), p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message));
      await p.goto(base + "/index.html#inbox"); await until(p, () => typeof S !== "undefined" && S.ready);
      await p.evaluate(o => { TrellisStorage.meta.set("w5dServer", { url: o.base, token: o.token }); TrellisStorage.meta.set("sync", { provider: "selfhosted-web" }); }, { base, token: TOKEN });
      return p;
    };
    const sync = p => p.evaluate(() => syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.status || e.message))));
    const A = await dev(); id = "RSP-01";
    const ids = await A.evaluate(async () => {
      const u = new Uint8Array(6 * 1024 * 1024); u.set(new TextEncoder().encode("PAYSLIPMARK")); const t = createTask({ title: "With a file", status: "next" }); await localAttach(t, [new File([u], "payslip.bin", { type: "application/octet-stream" })]);
      const pg = AFP.create({ title: "Diary", body: "DIARYMARK one" }); W9P.flush();
      return { t: t.id, p: pg.id || pg };
    });
    await until(A, id => ((S.tasks[id].attachments || [])[0] || {}).blob, ids.t);
    await A.evaluate(async pid => { const H = DocsHistory; H.test.alwaysUpload = true; await H.record(pid, null, { force: true }); await H.close(pid); await H.upload(pid, true); }, ids.p);
    await until(A, pid => (S.pages[pid].hist || []).length > 0, ids.p);
    ok((await sync(A)) === "ok", "the plain library syncs");
    const fd = new FormData(); fd.append("text", "Voice note"); fd.append("audio", new Blob([Buffer.from("RIFF0000WAVEfmt VOICEMARK" + "x".repeat(200))], { type: "audio/wav" }), "note.wav");
    const c = await fetch(base + "/v1/capture", { method: "POST", headers: { Authorization: "Bearer " + TOKEN }, body: fd }); ok(c.status === 201, "another app sends a voice note: " + c.status);
    ok((await sync(A)) === "ok", "it arrives");
    for (const w of ["PAYSLIPMARK", "DIARYMARK", "VOICEMARK"]) ok(holding(w).length > 0, "readable on the server so far: " + w);
    const on = await A.evaluate(async pass => { await SyncEnc.enable(pass, { remember: true, derive: true }); return syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.message))); }, PASS); ok(on === "ok", "encryption is turned on: " + on);
    await until(A, o => { const s = SyncEnc.state().salt, f = (S.tasks[o.t].attachments || [])[0], v = Object.values(S.tasks).flatMap(t => t.attachments || []).find(a => /^capture\//.test(a.id)); return f.blobEnc && f.blobEnc.salt === s && v && v.blobEnc && !v.url && S.pages[o.p].hist.every(h => h.enc && h.enc.salt === s); }, ids);
    ok(true, "the three records name sealed copies");
    ok((await sync(A)) === "ok", "the records sync");
    await A.evaluate(() => ServerFeatures.reseal.pass(Date.now() + ServerFeatures.reseal.GRACE + 1000));
    for (const w of ["PAYSLIPMARK", "DIARYMARK", "VOICEMARK"]) ok(!holding(w).length, "nowhere on the server's disk any more: " + w + " " + holding(w).join(", "));
    id = "RSP-02";
    const B = await dev(); const j = await B.evaluate(async pass => { await SyncEnc.enable(pass, { remember: true, derive: false }); return SyncEnc.withPassphrase(pass, () => syncNow("selfhosted-web")).then(() => "ok", e => "err:" + (e && (e.code || e.message))); }, PASS); ok(j === "ok", "a second device joins: " + j);
    for (let i = 0; i < 5 && !(await B.evaluate(id => !!S.tasks[id].attachments[0].blobEnc, ids.t)); i++) await sync(B); // the snapshot first, then what A changed since
    const got = await B.evaluate(async o => {
      ServerFeatures._h.srvReset(); const out = {};
      const f = S.tasks[o.t].attachments[0], v = Object.values(S.tasks).flatMap(t => t.attachments || []).find(a => /^capture\//.test(a.id));
      for (const [k, a] of [["file", f], ["voice", v]]) { if (!(await ServerFeatures.download(a, true))) return { err: k + ": " + ServerFeatures.blob.err[a.id] + JSON.stringify(a) }; out[k] = (await (await W7D.files.getFile(a.id)).text()).slice(0, 40); }
      out.page = JSON.stringify(await DocsHistory.full(o.p, (await DocsHistory.list(o.p)).find(x => x.stub))); return out;
    }, ids);
    ok(/PAYSLIPMARK/.test(got.file) && /VOICEMARK/.test(got.voice) && /DIARYMARK/.test(got.page), "it opens the file, the voice note and the page version: " + JSON.stringify(got).slice(0, 900));
    id = "RSP-03";
    const runs = await A.evaluate(async () => { let k = 0; const R = ServerFeatures.reseal, pass = R.pass; R.pass = (...a) => { k++; return pass(...a); }; try { await syncNow("selfhosted-web"); await lzJS("tasks/attachments-reseal"); } finally { R.pass = pass; } return k; });
    ok(runs === 0, "no pass is started: " + runs); ok(!errs.length, "no page errors: " + errs.join("; "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.stack); } finally { await browser.close(); if (srv) await srv.close(); }
  console.log(fails.length ? `${fails.length} failed:\n${fails.join("\n")}` : `All ${n} checks passed`); process.exit(fails.length ? 1 : 0);
})();
