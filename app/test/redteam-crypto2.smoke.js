/* Red team round 2, crypto team: the browser side of the CRY-R2 fixes, against the real Trellis Sync server (started as a
   child process, the app served from it; every sync and blob transfer is a real HTTP round trip). Node unit tests for the
   same findings: test/redteam-crypto2.test.js. Ids RC2-Sxx:
     RC2-S01 CRY-R2-01 / 03  turning encryption on uploads only this device's data (another device's plaintext on the server
                             is never merged); a second device turns it on later with the same passphrase and joins the
                             library salt (saved on the device after its write); turning encryption off keeps the salt and
                             the replay state
     RC2-S02 CRY-R2-04       large attachments are sealed with a key derived from the sync key and stored under the hash of
                             the ciphertext: the server never holds the file or its plaintext hash; the other device opens
                             it; a file uploaded before encryption (plain blob) still downloads; nothing uploads while locked
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/redteam-crypto2.smoke.js   (ONLY=RC2-S02 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const crypto = require("crypto");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "redteam-crypto2-token-0123456789abcdef";
const PASS = "correct horse battery staple";
let n = 0; const fails = []; let browser;
const J = JSON.stringify;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const sha = b => crypto.createHash("sha256").update(b).digest("hex");

async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "rc2-sync-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/health").catch(() => null)); if (!up) await sleep(100); }
  if (!up) throw new Error("sync server did not start: " + log);
  const api = (p, o = {}) => fetch(base + p, Object.assign({}, o, { headers: Object.assign({ Authorization: "Bearer " + TOKEN }, o.headers || {}) }));
  const blobs = () => fs.readdirSync(dataDir, { recursive: true }).filter(f => /blobs[\\/][0-9a-f]{64}$/.test(f)).map(f => ({ name: f.slice(-64), body: fs.readFileSync(path.join(dataDir, f)) }));
  return { base, dataDir, api, blobs, log: () => log, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); }, [h.base, TOKEN, name]);
  const D = { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
  D.sync = pass => D.ev(pass => SyncEnc.withPassphrase(pass, () => syncNow("selfhosted-web")).then(r => r.stats, e => ({ err: String(e && (e.code || e.message)) })), pass || null);
  D.enable = pass => D.ev(async pass => { await SyncEnc.enable(pass, { derive: false }); return SyncEnc.withPassphrase(pass, () => syncNow("selfhosted-web")).then(r => r.stats, e => ({ err: String(e && (e.code || e.message)) })); }, pass);
  D.titles = () => D.ev(() => Object.values(S.tasks).filter(t => !t.deletedAt).map(t => t.title).sort());
  D.until = async (f, a, ms = 5000) => { const t0 = Date.now(); for (;;) { const v = await D.ev(f, a); if (v) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(50); } };
  return D;
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const devs = []; let h = null;
  try {
    h = await startServer();
    await fn({ h, ok, dev: async name => { const D = await device(h, name); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); if (h) h.close(); }
};
const MK = `(name, marker) => { const n = 6 * 1024 * 1024 + 77; const u = new Uint8Array(n); const head = new TextEncoder().encode(marker); u.set(head, 0); for (let i = head.length; i < n; i++) u[i] = (i * 7) % 251; return new File([u], name, { type: "application/pdf" }); }`;

(async () => {
  browser = await chromium.launch();

  await T("RC2-S01", async ({ h, ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    await A.ev(() => createTask({ title: "A before encryption", status: "next" })); await A.sync();
    await B.sync(); await B.ev(() => createTask({ title: "B plain edit", status: "next" })); await B.sync();
    const plainTxt = await (await h.api("/v1/data")).text();
    ok(/A before encryption/.test(plainTxt) && /B plain edit/.test(plainTxt), "the server holds the plain library of A and B");
    const r = await A.enable(PASS);
    ok(!r.err, "A turns encryption on and syncs: " + J(r));
    ok(J(await A.titles()) === J(["A before encryption"]), "A uploaded only its own data: B's plaintext on the server was not merged: " + J(await A.titles()));
    const sealedTxt = await (await h.api("/v1/data")).text();
    ok(/trellis-sync-enc/.test(sealedTxt) && !/B plain edit|A before encryption/.test(sealedTxt), "the server now holds only a sealed copy");
    const encA = await A.ev(() => TrellisStorage.meta.get("syncEnc"));
    ok(encA.on && encA.salt && encA.migrate === false, "A saved its own salt; the migration ended");
    // B turns encryption on later with the same passphrase and joins
    const rb = await B.enable(PASS);
    ok(!rb.err, "B turns encryption on and syncs: " + J(rb));
    ok(J(await B.titles()) === J(["A before encryption", "B plain edit"]), "B keeps its own data and receives A's: " + J(await B.titles()));
    const encB = await B.ev(() => TrellisStorage.meta.get("syncEnc"));
    ok(encB.salt === encA.salt && encB.fresh === false, "B joined A's salt and saved it after its write succeeded");
    await A.sync();
    ok(J(await A.titles()) === J(["A before encryption", "B plain edit"]), "A receives B's data through the sealed copy");
    // turning encryption off keeps the salt and the replay state; on again with the same passphrase gives the same key
    const before = await B.ev(() => TrellisStorage.meta.get("syncEnc"));
    await B.ev(() => SyncEnc.disable(null));
    const off = await B.ev(() => TrellisStorage.meta.get("syncEnc"));
    ok(!off.on && off.salt === before.salt && J(off.seen) === J(before.seen) && J(off.seenIv) === J(before.seenIv) && off.ctr === before.ctr && off.seenV2, "turning encryption off keeps salt, seen, seenIv, ctr and seenV2");
    const re = await B.enable(PASS);
    ok(!re.err && (await B.ev(() => SyncEnc.state().salt)) === before.salt, "turning it on again uses the same salt: " + J(re));
    // the plaintext-rejected text no longer tells anyone to toggle encryption
    const msg = await B.ev(async () => { const k = TrellisSync.Keyring({ on: true, migrate: true }); await k.unlock("any passphrase 1"); return k.decode('{"format":"trellis-sync","version":1,"tasks":{}}').then(() => "", e => e.message); });
    ok(msg && !/off and on/i.test(msg) && /same passphrase on every device/.test(msg), "the plaintext-rejected message no longer advises toggling encryption: " + msg);
  });

  await T("RC2-S02", async ({ h, ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    ok(!(await A.enable(PASS)).err && !(await B.enable(PASS)).err, "both devices encrypt with the same passphrase");
    const salt = await A.ev(() => SyncEnc.state().salt);
    ok(salt && salt === (await B.ev(() => SyncEnc.state().salt)), "one library salt");
    const MARK = "RC2-SECRET-PAYLOAD-0001";
    const id = await A.ev(async ([mk, m]) => { const make = eval(mk); const t = createTask({ title: "Contract scan", status: "next" }); await localAttach(t, [make("contract.pdf", m)]); return t.id; }, [MK, MARK]);
    ok((await A.until(id => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob; }, id, 20000)) >= 0, "A uploads the 6 MB file");
    const att = await A.ev(id => S.tasks[id].attachments[0], id);
    const plainHash = await A.ev(async id => { const b = await W7D.files.getFile(S.tasks[id].attachments[0].id); const h = await crypto.subtle.digest("SHA-256", await b.arrayBuffer()); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join(""); }, id);
    ok(att.blobEnc && att.blobEnc.v === 1 && att.blobEnc.salt === salt, "the record says the blob is sealed under the library salt: " + J(att.blobEnc));
    ok(att.blob !== plainHash, "the blob name is not the SHA-256 of the file (no known-file oracle)");
    const stored = h.blobs();
    ok(stored.length === 1 && stored[0].name === att.blob && sha(stored[0].body) === att.blob, "the server stores one body, named by its own SHA-256");
    ok(!stored[0].body.includes(Buffer.from(MARK)) && stored[0].body.subarray(0, 4).toString() === "TRB1" && stored[0].body.length === att.size + 4 + 12 + 16, "the stored body is ciphertext, not the file");
    ok((await h.api("/v1/attachments/blobs/" + plainHash, { method: "HEAD" })).status === 404, "nothing is stored under the plaintext hash");
    // dedup still works under one key
    const id2 = await A.ev(async ([mk, m]) => { const make = eval(mk); const t = createTask({ title: "Same scan", status: "next" }); await localAttach(t, [make("copy.pdf", m)]); return t.id; }, [MK, MARK]);
    await A.until(id => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob; }, id2, 20000);
    ok(h.blobs().length === 1 && (await A.ev(id => S.tasks[id].attachments[0].blob, id2)) === att.blob, "the same file under the same key is stored once");
    // B opens it
    await A.sync(); await B.sync();
    await B.ev(id => openDrawer(id), id);
    ok((await B.until(id => !!W7D.files.urls.get(S.tasks[id].attachments[0].id), id, 20000)) >= 0, "B downloads and opens the sealed file");
    const got = await B.ev(async id => { const a = S.tasks[id].attachments[0]; const b = await (await fetch(attSrc(a))).blob(); return { size: b.size, head: await b.slice(0, 23).text() }; }, id);
    ok(got.size === att.size && got.head === MARK, "B gets the original bytes: " + J(got));
    // SYNC-01 (r3): a body longer than the record says is refused before it is buffered
    const cap = await B.ev(async () => { const r = (body, max) => W10D.readBlobCapped(new Response(body), max).then(b => b.size, e => "refused"); return [await r(new Uint8Array(1000), 100), await r(new Uint8Array(100), 100), await r(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(65536)); } }), 200000)]; });
    ok(cap[0] === "refused" && cap[1] === 100 && cap[2] === "refused", "an over-long or endless blob body is refused, an exact one passes: " + J(cap));
    // a file uploaded before encryption was turned on (plain blob, no blobEnc) still downloads
    const plain = Buffer.alloc(6 * 1024 * 1024 + 5, 7); plain.write("LEGACY-PLAIN-BLOB", 0); const ph = sha(plain);
    const put = await h.api("/v1/attachments/blobs/" + ph, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: plain });
    ok(put.ok, "a plain blob from before encryption is on the server");
    const leg = await B.ev(async ([ph, size]) => {
      const t = createTask({ title: "Old attachment", status: "next" }); const a = { id: "legacy1", name: "old.bin", local: "idb", blob: ph, device: "old-device", size, type: "application/octet-stream" };
      t.attachments = [a]; saveTask(t); const okd = await W10D.download(S.tasks[t.id].attachments[0], true); const b = await (await fetch(W7D.files.urls.get("legacy1"))).blob();
      return { okd, size: b.size, head: await b.slice(0, 17).text() };
    }, [ph, plain.length]);
    ok(leg.okd && leg.size === plain.length && leg.head === "LEGACY-PLAIN-BLOB", "a legacy plain blob still downloads: " + J(leg));
    // a sealed record whose body was swapped by the server is refused
    const swap = await B.ev(async ph => {
      const t = createTask({ title: "Swapped", status: "next" }); t.attachments = [{ id: "swap1", name: "swap.bin", local: "idb", blob: ph, blobEnc: { v: 1, salt: SyncEnc.state().salt }, device: "x", size: 10, type: "application/octet-stream" }]; saveTask(t);
      const okd = await W10D.download(S.tasks[t.id].attachments[0], true); return { okd, err: W10D.blob.err.swap1 || "" };
    }, ph);
    ok(!swap.okd && swap.err, "a plain body under a sealed record is refused: " + swap.err);
    // locked: nothing is uploaded in the clear
    await A.ev(() => SyncEnc.lock());
    const id3 = await A.ev(async ([mk]) => { const make = eval(mk); const t = createTask({ title: "While locked", status: "next" }); await localAttach(t, [make("locked.pdf", "LOCKED-FILE-MARKER")]); return t.id; }, [MK]);
    await A.p.waitForTimeout(1500); await A.ev(() => W10D.uploadPending());
    ok(!(await A.ev(id => S.tasks[id].attachments[0].blob, id3)) && h.blobs().length === 2, "with encryption on but locked, nothing is uploaded");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed, ${n} checks passed:\n` + fails.join("\n") : `\nredteam-crypto2 smoke: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
