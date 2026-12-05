/* Wave G, package "g-platform": sync-server addresses on the web page, repeat previews in Upcoming, hidden records, reminders
   at planned times. The real Trellis Sync server (node server/src/server.js, a child process) serves the app; run it from a
   copy outside a dot-folder (the server refuses to serve paths under one). Test ids GPL-xx.
   GPL-01 TickTick K2 (rows 6, 69), Plane row 76: Settings → Email to Trellis on the web page connected to a server (device meta
          w5dServer) shows the setup, not "needs a server"; Copy my capture URL creates the address on the server and a posted
          e-mail is accepted there; Copy my feed address creates the iCal feed, which the server answers; Turn off revokes it.
   GPL-02 TickTick round-10 bug 3: a repeat preview row in Upcoming can be dragged (real drag and drop) to another day:
          "Only this occurrence" makes a one-off task there and leaves that day out of the series (recurrence.skipDays);
          "This and all later ones" moves the series by the same number of days.
   GPL-03 wave E observation: a record hidden by a newly restricted project (TrellisSpaces.hideRecords) leaves the open list and
          the drawer at once, without waiting for the next frame.
   GPL-04 OmniFocus #67, Todoist row 33: with "Remind at a timed planned date" on, a timed planned date reminds (off by default;
          on in the OmniFocus and Todoist tool presets).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/g-platform.smoke.js */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "g-platform-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

/** The sync server serving the app from app/, with one token. */
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "g-platform-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}` });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").then(r => r.ok, () => false)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start (run this from a copy outside a dot-folder): " + log);
  return { base, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
/** One device: the app from the server, outside hosts blocked; connected = the server set up in Settings → Sync. */
async function device(h, connected) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: h.base });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  if (connected) await p.evaluate(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); }, [h.base, TOKEN]);
  return { p, ctx, ev: (f, a) => p.evaluate(f, a) };
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async c => { const D = await device(h, c); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
const secText = D => D.ev(() => (document.querySelector("#viewBody [data-sec='emailin']") || {}).textContent || "");

(async () => {
  browser = await chromium.launch();

  await T("GPL-01", async ({ h, ok, dev }) => {
    const off = await dev(false);
    await off.ev(() => go("settings/integrations")); await off.p.waitForSelector("#viewBody [data-sec='emailin']", { timeout: 10000 });
    ok(/need a Trellis Sync Server/.test(await secText(off)) && !(await off.p.$('#viewBody [data-act="ei-create"]')), "without a server: what is needed, no buttons");
    const D = await dev(true);
    await D.ev(() => go("settings/integrations")); await D.p.waitForSelector('#viewBody [data-act="ei-create"]', { timeout: 10000 });
    const txt = await secText(D);
    ok(!/need a Trellis Sync Server/.test(txt) && txt.includes(h.base.replace(/^https?:\/\//, "")), "connected web page: the setup for its server, not 'needs a server'");
    await D.p.click('#viewBody [data-act="ei-create"]');
    await D.p.waitForSelector("#viewBody .ei-url", { timeout: 10000 });
    const url = await D.p.inputValue("#viewBody .ei-url");
    ok(url.startsWith(h.base + "/v1/email-in/tmail_"), "Copy my capture URL: the server made the address " + url.replace(/tmail_.*/, "tmail_…"));
    ok((await D.ev(() => navigator.clipboard.readText())) === url, "and it is on the clipboard");
    const mail = "From: Ana <ana@example.com>\r\nTo: inbox@example.com\r\nSubject: Fwd: Book the venue\r\nContent-Type: text/plain\r\n\r\nFor the offsite.\r\n";
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "message/rfc822" }, body: mail });
    ok(r.status === 201, "an e-mail posted to it becomes a task on the server (" + r.status + ")");
    await D.p.click('#viewBody [data-act="ical-create"]');
    await D.p.waitForSelector("#viewBody .ical-url", { timeout: 10000 });
    const feed = await D.p.inputValue("#viewBody .ical-url");
    const g = await fetch(feed); const body = await g.text();
    ok(feed.startsWith(h.base + "/calendar/tcal_") && g.status === 200 && body.includes("BEGIN:VCALENDAR"), "Copy my feed address: the iCal feed is created and served (" + g.status + ")");
    await D.p.click('#viewBody [data-act="ical-revoke"]'); await D.p.click('#viewBody [data-act="ical-revoke"]');
    await D.p.waitForFunction(() => !document.querySelector("#viewBody .ical-url"), null, { timeout: 10000 });
    ok((await fetch(feed)).status === 404, "Turn off (confirmed) revokes the feed address");
  });

  await T("GPL-02", async ({ ok, dev }) => {
    const D = await dev(false);
    // the Lazy groups that load when the browser is idle redraw the page when they arrive; a redraw during a drag moved the
    // rows under the mouse (a later preview row was dragged, or the drop missed): load them first, and before each drag
    // wait until the row being dragged stays put
    await D.ev(() => Promise.all(Lazy.list().filter(g => g.eager && Lazy.on(g.id)).map(g => Lazy.load(g.id).catch(() => {}))));
    const steady = async sel => { let last = ""; for (let i = 0; i < 50; i++) { const b = JSON.stringify(await D.p.locator(sel).boundingBox().catch(() => null)); if (b !== "null" && b === last) return; last = b; await D.p.waitForTimeout(150); } };
    const ids = await D.ev(() => { const T0 = today(); const t = createTask({ title: "Water the plants", status: "next", due: addDays(T0, 1), recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } }); S.ui.upcoming.days = 7; go("upcoming"); render(); return { id: t.id, d1: addDays(T0, 1), d3: addDays(T0, 3), d5: addDays(T0, 5), d2: addDays(T0, 2), d4: addDays(T0, 4) }; });
    const ghost = d => `#viewBody .group[data-tt-day="${d}"] .up-ghost[data-ghost-day="${d}"]`;
    await D.p.waitForSelector(ghost(ids.d3), { timeout: 10000 });
    ok(await D.p.$eval(ghost(ids.d3), e => e.getAttribute("draggable") === "true" && !!e.dataset.ghost), "a repeat preview row is draggable and carries its task");
    await steady(ghost(ids.d3)); await D.p.dragAndDrop(ghost(ids.d3), `#viewBody .group[data-tt-day="${ids.d5}"] .group-h`);
    await D.p.waitForSelector('#modalWrap [data-act="pn-ghost-move"][data-v="one"]', { timeout: 5000 });
    ok(!!(await D.p.$('#modalWrap [data-act="pn-ghost-move"][data-v="series"]')), "the drop asks: only this occurrence, or this and all later ones");
    await D.p.click('#modalWrap [data-act="pn-ghost-move"][data-v="one"]');
    // the move is stored and Upcoming redrawn after the click: wait for the moved row (not a fixed 300 ms), then check it all
    await D.p.waitForFunction(ids => Object.values(S.tasks).some(c => c.id !== ids.id && c.title === "Water the plants" && !c.deletedAt && document.querySelector(`#viewBody .group[data-tt-day="${ids.d5}"] .row[data-id="${c.id}"]`)) && !document.querySelector(`#viewBody .up-ghost[data-ghost-day="${ids.d3}"]`), ids, { timeout: 10000 }).catch(() => {});
    const a = await D.ev(ids => { const t = S.tasks[ids.id]; const copies = Object.values(S.tasks).filter(x => x.id !== ids.id && x.title === "Water the plants" && !x.deletedAt); return { skip: t.recurrence.skipDays, due: t.due, copies: copies.map(c => [c.due, !!c.recurrence]), ghost3: !!document.querySelector(`#viewBody .up-ghost[data-ghost-day="${ids.d3}"]`), row5: copies.some(c => document.querySelector(`#viewBody .group[data-tt-day="${ids.d5}"] .row[data-id="${c.id}"]`)) }; }, ids);
    ok(JSON.stringify(a.skip) === JSON.stringify([ids.d3]) && a.due === ids.d1 && a.copies.length === 1 && a.copies[0][0] === ids.d5 && !a.copies[0][1], "only this occurrence: a one-off task on the new day, that day left out of the series " + JSON.stringify(a));
    ok(!a.ghost3 && a.row5, "Upcoming shows the moved occurrence on its new day and no preview on the old one");
    await steady(ghost(ids.d2)); await D.p.dragAndDrop(ghost(ids.d2), `#viewBody .group[data-tt-day="${ids.d4}"] .group-h`);
    await D.p.waitForSelector('#modalWrap [data-act="pn-ghost-move"][data-v="series"]', { timeout: 5000 });
    await D.p.click('#modalWrap [data-act="pn-ghost-move"][data-v="series"]');
    await D.p.waitForFunction(ids => S.tasks[ids.id].due === ids.d3, ids, { timeout: 10000 }).catch(() => {});
    ok((await D.ev(id => S.tasks[id].due, ids.id)) === ids.d3, "this and all later ones: the series moves by the same two days");
  });

  await T("GPL-03", async ({ ok, dev }) => {
    const D = await dev(false);
    const r = await D.ev(async () => {
      const t = createTask({ title: "Merger due diligence", status: "next" }); go("next"); render(); openDrawer(t.id);
      await new Promise(z => setTimeout(z, 150));
      const before = !!document.querySelector(`#viewBody .row[data-id="${t.id}"]`) && S.openId === t.id;
      const raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; // no next frame: only an immediate redraw counts
      TrellisSpaces.hideRecords(Store.get("tasks", t.id).workspaceId, [{ coll: "tasks", id: t.id }]);
      const after = { row: !!document.querySelector(`#viewBody .row[data-id="${t.id}"]`), open: S.openId, drawer: document.getElementById("drawer").textContent.includes("Merger due diligence") };
      window.requestAnimationFrame = raf; return { before, after };
    });
    ok(r.before && !r.after.row && !r.after.open && !r.after.drawer, "the hidden task leaves the open list and the drawer at once: " + JSON.stringify(r));
  });

  await T("GPL-04", async ({ ok, dev }) => {
    const D = await dev(false);
    const r = await D.ev(async () => {
      const at = stamp(new Date(wallNow().getTime() - 2 * 60000));
      const t = createTask({ title: "Call the plumber", status: "next", planned: at });
      const offTimes = activeReminderTimes(S.tasks[t.id]).map(x => x.key);
      S.settings.remindAtPlanned = true; saveSettings();
      const onTimes = activeReminderTimes(S.tasks[t.id]).map(x => x.key);
      checkRemindersNow();
      const alert = S.alerts.find(a => a.id === t.id);
      await lzJS("settings/choices");
      const row = CHOICES.find(c => c.id === "C75d");
      const on = row && row.options.find(o => o.value === true).tools, offT = row && row.options.find(o => o.value === false).tools;
      return { offTimes, onTimes, alert: alert && alert.label, def: row && row.def, on, offT };
    }).catch(e => ({ err: String(e) }));
    ok(r.offTimes && !r.offTimes.includes("planned"), "off by default: no reminder at a timed planned date " + JSON.stringify(r));
    ok(r.onTimes.includes("planned") && r.alert === "Planned now", "on: the planned time reminds (alert “Planned now”)");
    ok(r.def === false && r.on.includes("omnifocus") && r.on.includes("todoist") && r.offT.includes("things"), "Choices row C75d: off by default, on in the OmniFocus and Todoist presets");
  });

  await browser.close();
  console.log(`g-platform.smoke.js: ${n} checks passed, ${fails.length} failed`);
  if (fails.length) process.exit(1);
})().catch(async e => { console.error(e); try { await browser.close(); } catch (x) { /* */ } process.exit(1); });
