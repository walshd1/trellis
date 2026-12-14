/* Failed writes are reported, not swallowed (js/core/core.js reportSaveError → Hooks "save:failed"; the banner of
 * js/core/save-safety.js listens to the event, not to a toast's text). Node parts: test/save-errors.test.js.
 *   SE-01 the event raises the banner (quiet ones do not); a toast with the old message text no longer does
 *   SE-02 leaving the page (js/core/flush-pending-writes.js): a store flush that fails is reported
 *   SE-03 W9P.flush (js/notes/pages-store.js): one page that cannot be written is reported once; the next page is still written
 *   SE-04 switching into an isolated workspace (js/projects/workspace-isolation.js): no reload after a failed save
 *   SE-05 automatic backups (js/io/backups.js): failures are reported quietly and Settings says so after the second one
 *   SE-06 a failed backup run that several triggers wait for at once is counted and reported once
 * Run: node app/test/save-errors.smoke.js   (ONLY=SE-03 or ONLY='SE-0*' to run some cases) */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const S_ = suite("save-errors smoke");
/* Every case records the "save:failed" events it sees in window.__se before it starts. */
const T = (id, fn) => S_.T(id, async c => {
  await c.ev(() => { window.__se = []; Hooks.on("save:failed", e => { window.__se.push(e.where + (e.quiet ? ":quiet" : "")); }); });
  await fn(c);
});
const bar = ev => ev(() => { const el = document.getElementById("w10u-savebar"); return el && !el.hidden ? el.textContent : null; });

S_.run(async () => {
  await T("SE-01", async ({ ev, ok, wait }) => {
    await ev(() => reportSaveError(new Error("x"), "test", 1)); await wait();
    ok(!(await bar(ev)) && (await ev(() => window.__se.join())) === "test:quiet", "a quiet report: the event, no banner");
    await ev(() => toast(tx("toast.saveFailed"))); await wait();
    ok(!(await bar(ev)), "a toast with the save-failed text raises no banner");
    await ev(() => reportSaveError(new DOMException("quota", "QuotaExceededError"), "test")); await wait();
    ok(/Storage is full/.test(await bar(ev) || ""), "a report raises the banner (storage full)");
  });

  await T("SE-02", async ({ ev, ok, wait }) => {
    await ev(() => { TrellisStorage.current.flush = () => Promise.reject(new Error("disk")); flushPendingWrites("test"); }); await wait(300);
    ok((await ev(() => window.__se.join())) === "flush", "the failed flush is reported");
    ok(!!(await bar(ev)), "and the banner shows");
  });

  await T("SE-03", async ({ ev, ok }) => {
    const r = await ev(() => {
      const a = AFP.create({ title: "Page A", body: "a" }), b = AFP.create({ title: "Page B", body: "b" }); W9P.flush();
      const all = Store.all("pages"); all[a.id].body = "a2"; all[b.id].body = "b2";
      const st = TrellisStorage.current, put = st.putPage; st.putPage = g => { if (g.id === a.id) throw new Error("disk"); return put.call(st, g); };
      let threw = false, n = 0; try { n = W9P.flush(); } catch (e) { threw = true; } st.putPage = put;
      return { threw, n, aDirty: Store.dirty("pages", all[a.id]), bDirty: Store.dirty("pages", all[b.id]), se: window.__se.join() };
    });
    ok(!r.threw && r.n === 1, "flush goes on after the page that failed: " + JSON.stringify(r));
    ok(!r.bDirty, "the other page is written");
    ok(r.se === "pages", "reported once");
  });

  await T("SE-04", async ({ ev, ok, wait }) => {
    const r0 = await ev(() => W5BUI.reloads || 0);
    await ev(() => { W5BUI.test.noReload = true; TrellisStorage.current.flush = () => Promise.reject(new Error("disk")); const id = OrgWs.active(); ACT["w5b-ws-sync"]({ dataset: { v: id }, value: "own" }); }); await wait(300);
    ok((await ev(() => window.__se.join())) === "workspace", "the failed save is reported");
    ok((await ev(() => W5BUI.reloads || 0)) === r0, "and the page does not reload");
  });

  await T("SE-05", async ({ ev, ok, wait }) => {
    await ev(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { if (this.name === "snaps") throw new DOMException("disk", "UnknownError"); return put.apply(this, arguments); }; });
    for (let i = 0; i < 2; i++) { await ev(k => { createTask({ title: "Backup me " + k, status: "next" }); lpSet("ioBackupAt", 0); document.dispatchEvent(new Event("visibilitychange")); }, i); await wait(400); }
    const r = await ev(() => [window.__se.join(), IOXUI.bkFails]);
    ok(/^backup:quiet(,backup:quiet)+$/.test(r[0]) && r[1] === r[0].split(",").length, "each failed backup is reported quietly and counted: " + r);
    await ev(() => go("settings/data")); await wait(400);
    ok(await ev(() => /Automatic backups keep failing/.test(document.body.textContent)), "Settings says backups keep failing");
  });

  await T("SE-06", async ({ ev, ok, wait }) => {
    // window.__runs: backup runs that reached the store (each one fails); two triggers at once share one run
    await ev(() => { window.__runs = 0; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { if (this.name === "snaps") { window.__runs++; throw new DOMException("disk", "UnknownError"); } return put.apply(this, arguments); }; });
    await ev(() => { createTask({ title: "Backup me", status: "next" }); lpSet("ioBackupAt", 0); document.dispatchEvent(new Event("visibilitychange")); document.dispatchEvent(new Event("visibilitychange")); }); await wait(400);
    const r = await ev(() => [window.__se.length, IOXUI.bkFails, window.__runs]);
    ok(r[2] >= 1 && r[0] === r[2] && r[1] === r[2], "each failed run is reported and counted once, however many triggers wait for it (reports, count, runs): " + r);
  });
});
