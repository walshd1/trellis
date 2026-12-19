/* One writer tab and change notices between tabs (js/core/tab-writer.js, suggestion 16; docs/SECURITY-MODEL.md "Tabs: one
 * writer, change notices"), and strict IndexedDB durability for the sync bookkeeping (js/core/storage.js).
 *   TW-01 two tabs of one origin: the first is the writer, the second waits (Web Locks)
 *   TW-02 a task made in one tab shows in the other without a reload
 *   TW-03 a notice carries ids only: no title, notes or other record content
 *   TW-04 a notice with any other key (record content) is refused at the inbound boundary and changes nothing
 *   TW-05 both tabs' new tasks end up in the stored library (the blob is not overwritten by the other tab)
 *   TW-06 automatic sync does not run in a tab that is not the writer
 *   TW-07 the waiting tab becomes the writer when the writer tab closes
 *   TW-08 IndexedDB writes of the op log and device meta use durability "strict"; record writes alone do not
 *   TW-09 without Web Locks every tab is the writer (the behaviour before) */
"use strict";
const path = require("path");
const { browserType, serveApp, appDir } = require("./browser-lib.js");
(async () => {
  const b = await browserType.launch(); let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + m); else { fails++; console.log("FAIL " + m); } };
  const srv = await serveApp(appDir() || path.join(__dirname, ".."));
  const url = `http://127.0.0.1:${srv.address().port}/index.html#inbox`;
  const open = async ctx => {
    const p = await ctx.newPage(); p.on("pageerror", e => console.log("  pageerror: " + e.message));
    await p.goto(url); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.waitForFunction(() => window.TrellisTabs && TrellisTabs.state() !== "pending", null, { timeout: 15000 });
    return p;
  };
  try {
    const ctx = await b.newContext({ locale: "en-US" });
    const p1 = await open(ctx); const p2 = await open(ctx);
    ok(await p1.evaluate(() => TrellisTabs.state()) === "writer" && await p2.evaluate(() => TrellisTabs.state()) === "waiting", "TW-01 the first tab is the writer, the second waits");
    await p2.evaluate(() => { window.__seen = []; const c = new BroadcastChannel("trellis-changes"); c.onmessage = e => window.__seen.push(e.data); });
    const id1 = await p1.evaluate(() => { const t = createTask({ title: "Secret title TW", notes: "private notes TW", status: "inbox" }); saveTask(t); return t.id; });
    ok(await p2.waitForFunction(id => !!(S.tasks[id] && S.tasks[id].title === "Secret title TW"), id1, { timeout: 8000 }).then(() => true, () => false), "TW-02 the other tab shows the new task without a reload");
    const seen = await p2.evaluate(() => window.__seen);
    const txt = JSON.stringify(seen);
    ok(seen.length > 0 && seen.every(m => Object.keys(m).every(k => ["v", "tab", "tasks", "projects", "pages", "settings"].includes(k))) && txt.includes(id1) && !/Secret|private/.test(txt), "TW-03 notices carry ids only: " + txt.slice(0, 200));
    const forged = await p2.evaluate(async () => {
      const before = (TrellisInbound.stats() || {})["bc.changes"] || 0; const n0 = Object.keys(S.tasks).length;
      const c = new BroadcastChannel("trellis-changes"); c.postMessage({ v: 1, tab: "zz", tasks: ["nope"], rec: { id: "nope", title: "injected" } }); c.close();
      await new Promise(r => setTimeout(r, 400));
      return { refused: ((TrellisInbound.stats() || {})["bc.changes"] || 0) - before, same: Object.keys(S.tasks).length === n0 && !S.tasks.nope };
    });
    // the notice came from p2's own extra channel, so p1 checked it: count there
    const refusedP1 = await p1.evaluate(() => (TrellisInbound.stats() || {})["bc.changes"] || 0);
    ok(refusedP1 >= 1 && forged.same, "TW-04 a notice with record content is refused and changes nothing: " + JSON.stringify(forged) + " p1 refused " + refusedP1);
    const id2 = await p2.evaluate(() => { const t = createTask({ title: "From tab two", status: "inbox" }); saveTask(t); return t.id; });
    await p1.waitForFunction(id => !!S.tasks[id], id2, { timeout: 8000 }).catch(() => {});
    // a further edit in tab one writes the whole blob again: it must still hold tab two's task
    await p1.evaluate(id => { const t = S.tasks[id]; t.title = "Edited in tab one"; saveTask(t); }, id1);
    const stored = await p1.waitForFunction(([a, c]) => { try { TrellisStorage.current.flush(); } catch (e) {} const o = JSON.parse(localStorage.getItem(TrellisStorage.LS_KEY) || "{}"); return o.tasks && o.tasks[a] && o.tasks[c] && o.tasks[a].title === "Edited in tab one"; }, [id1, id2], { timeout: 8000 }).then(() => true, () => false);
    ok(stored, "TW-05 the stored library holds both tabs' tasks after a write from each");
    const runAuto = p => p.evaluate(async () => {
      let called = false; const was = window.pxRunSync; window.pxRunSync = async () => { called = true; };
      const m = TrellisStorage.meta; const keep = m.get("sync", {}); m.set("sync", { provider: "dropbox", auto: true, lastSyncAt: 1 });
      try { const r = await GXUI.autoRun("heartbeat"); return { r, called }; } finally { m.set("sync", keep); window.pxRunSync = was; }
    });
    const gate = await runAuto(p2);
    ok(gate.r === false && !gate.called, "TW-06 automatic sync does not run in the waiting tab: " + JSON.stringify(gate));
    await p1.close();
    ok(await p2.waitForFunction(() => TrellisTabs.state() === "writer", null, { timeout: 8000 }).then(() => true, () => false), "TW-07 the waiting tab becomes the writer once the writer tab closes");
    const after = await runAuto(p2);
    ok(after.called, "TW-07 and then runs automatic sync: " + JSON.stringify(after));
    const dur = await p2.evaluate(async () => {
      const seen = []; const orig = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (names, mode, o) { if (mode === "readwrite") seen.push({ names: [].concat(names).join(), d: o && o.durability || "" }); return orig.apply(this, arguments); };
      try {
        const st = TrellisStorage.IndexedDbStorage({ name: "tw-durability", noMeta: true, noTombstones: true });
        await st._open(); await st.putTask({ id: "tw1", title: "x" }); const recOnly = seen.slice();
        await st.putOps([{ id: "0001", at: 1, ops: [] }]); const withOps = seen.slice(recOnly.length);
        await st._close(); indexedDB.deleteDatabase("tw-durability");
        return { recOnly: recOnly.map(x => x.d), withOps: withOps.map(x => x.d) };
      } finally { IDBDatabase.prototype.transaction = orig; }
    });
    ok(dur.recOnly.length && dur.recOnly.every(d => d !== "strict") && dur.withOps.length && dur.withOps.every(d => d === "strict"), "TW-08 op log writes are strict, record writes alone are not: " + JSON.stringify(dur));
    await ctx.close();
    const ctx2 = await b.newContext({ locale: "en-US" });
    await ctx2.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined, configurable: true }); } catch (e) {} });
    const q1 = await open(ctx2); const q2 = await open(ctx2);
    ok(await q1.evaluate(() => TrellisTabs.state() === "fallback" && TrellisTabs.writer()) && await q2.evaluate(() => TrellisTabs.state() === "fallback" && TrellisTabs.writer()), "TW-09 without Web Locks every tab is the writer");
    await ctx2.close();
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close(); console.log(`${n} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
