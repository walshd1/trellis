/* Red team round 4, R4-01: a record or a restored collection nested thousands of levels deep is pruned at the Store seam
   (js/security/client-hardening.js interceptor), so saving, reloading and building the sync snapshot never overflow the stack. R4-02: a
   record id with selector characters is refused at the Store seam and can't break row lookups. */
const path = require("path");
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
(async () => {
  const b = await chromium.launch(); let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (c) console.log("  ok - " + m); else { fails++; console.log("FAIL " + m); } };
  try {
    const ctx = await b.newContext({ locale: "en-US" }); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", e => errs.push(String(e.message)));
    await p.goto("file://" + path.join(__dirname, "..", "index.html") + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const nest = k => { let s = "1"; for (let i = 0; i < k; i++) s = '{"a":' + s + "}"; return JSON.parse(s); };
      const depth = o => { let d = 0; while (o && typeof o === "object") { o = o.a; d++; } return d; };
      const t = createTask({ title: "deep", status: "inbox" }); t.meta = nest(15000); saveTask(t);
      const putDepth = depth(S.tasks[t.id].meta);
      // a restore-style replace of a whole collection
      const all = Object.assign({}, Store.all("projects")); all.pdeep = { id: "pdeep", name: "Deep", updatedAt: Date.now(), extra: nest(15000) };
      Store.replaceAll({ projects: all }, { origin: "restore" });
      const repDepth = depth(Store.get("projects", "pdeep").extra);
      let snapOk = true; try { JSON.stringify(TrellisSync.buildSnapshotFrom({ tasks: Store.all("tasks"), projects: Store.all("projects"), pages: Store.all("pages"), settings: S.settings }, {}, Date.now())); } catch (e) { snapOk = String(e.message); }
      let saveOk = true; try { if (TrellisStorage.current && TrellisStorage.current.flush) TrellisStorage.current.flush(); } catch (e) { saveOk = String(e.message); }
      return { putDepth, repDepth, snapOk, saveOk, max: TrellisSyncMerge.MAX_DEPTH };
    });
    ok(r.putDepth > 0 && r.putDepth < r.max, "a saved record is pruned below the depth limit: " + JSON.stringify(r));
    ok(r.repDepth > 0 && r.repDepth < r.max, "a restored collection is pruned too");
    ok(r.snapOk === true && r.saveOk === true, "the sync snapshot builds and storage saves without a stack overflow");
    const sel = await p.evaluate(() => { const t = createTask({ title: "odd id", status: "inbox" }); const odd = 'a"] , *'; delete S.tasks[t.id]; t.id = odd; Store.put("tasks", t); go("inbox"); render();
      try { const k = Store.get("tasks", odd); return !k && document.querySelectorAll(`#viewBody .row[data-id="${CSS.escape(odd)}"]`).length === 0; } catch (e) { return String(e.message); } });
    // since the audit fixes the Store seam refuses such an id outright (js/core/ids.js isId); rendering must not throw either
    ok(sel === true, "a record id with selector characters is refused at the Store and nothing breaks: " + sel);
    ok(!errs.some(e => /Maximum call stack|selector/i.test(e)), "no stack-overflow or selector errors on the page: " + JSON.stringify(errs.slice(0, 3)));
    await ctx.close();
  } catch (e) { fails++; console.log("FAIL " + e.message); }
  await b.close(); console.log(`${n} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
