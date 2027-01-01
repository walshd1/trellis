/* Wave-10 data / sync gaps (wave10-data.js (now js/sync/live-push.js, js/tasks/attachments-server.js, js/tasks/date-only-reminders.js) and targeted fixes in js/sync/sync.js, wave9-ai.js (now js/ai/copilot.js, js/ai/ramble.js, js/i18n/leftovers.js, js/notes/mentions.js), server/src/w10-data.js).
   Test ids W10D-xx are cited in docs/benchmarks/FULL-*.md. Tests that need the real Trellis Sync server start it as a child
   process (node server/src/server.js) and serve the app from it; every sync is a real HTTP round trip.
   W10D-01 date-only start / due reminders at a chosen time (Mindwtr A28)
   W10D-04 large attachments through the server's blob store; without a server they stay on their device (TickTick 37)
   W10D-05 a task created while a sync is in flight is kept and uploaded by a follow-up sync; 30-run stress across two
           devices with random server delays (FULL-MINDWTR 223 note)
   W10D-06 live push: a change on device A reaches device B within seconds without a manual sync or polling; presence
           start / stop arrive at once; no sync ping-pong; a change made while the stream was closed arrives with one catch-up sync on reconnect; polling fallback
           when the stream is unavailable (SP-X05)
   W10D-07 Ramble in Todoist style stores a spoken day as the task date (planned), Mindwtr style as due (Todoist 148)
   Run: node app/test/wave10-data.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const TOKEN = "wave10-data-token-0123456789abcdef";
let n = 0; const fails = []; let browser;
const J = JSON.stringify;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function startServer() {
  const h = await startSyncServer({ tmpPrefix: "w10d-sync-", probe: "/health", env: { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0" } });
  const { base } = h;
  const api = (p, o = {}) => fetch(base + p, Object.assign({}, o, { headers: Object.assign({ Authorization: "Bearer " + TOKEN }, o.headers || {}) }));
  return Object.assign(h, { api });
}
/** A device served by the sync server, with its own storage (device id), set up for the direct server provider. */
async function device(h, name, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  if (o.route) await o.route(p);
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); W10D.pushTick(); }, [h.base, TOKEN, name]);
  const D = { p, ctx, name, ev: (f, a) => p.evaluate(f, a) };
  D.sync = () => D.ev(() => syncNow("selfhosted-web").then(r => r.stats, e => ({ err: String(e && (e.message || e.code)) })));
  D.until = async (f, a, ms = 5000) => { const t0 = Date.now(); for (;;) { const v = await D.ev(f, a); if (v) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(50); } };
  return D;
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const devs = []; let h = null; const pages = [];
  try {
    if (o.server) h = await startServer();
    await fn({ h, ok, dev: async (name, opts) => { const D = await device(h, name, opts); devs.push(D); return D; },
      local: async (opts = {}) => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" }); const p = await ctx.newPage(); p.errs = [];
        p.on("pageerror", e => p.errs.push(e.message)); await p.route(/^https?:\/\//, r => r.abort());
        if (opts.time) await p.clock.install({ time: new Date(opts.time) });
        await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
        await p.addStyleTag({ content: "#alerts{display:none!important}" });
        const L = { p, ctx, ev: (f, a) => p.evaluate(f, a) }; pages.push(L); return L;
      } });
    const errs = [].concat(...devs.map(D => D.p.errs), ...pages.map(L => L.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs.concat(pages)) await D.ctx.close().catch(() => {}); if (h) h.close(); }
};

(async () => {
  browser = await chromium.launch();

  /* W10D-01 Mindwtr A28: "Remind at HH:MM" for start / due dates without a time. Existing, imported and synced
     date-only tasks get the reminder; the dates stay date-only; off by default; past days and "skip" tasks are left out. */
  await T("W10D-01", async ({ ok, local }) => {
    const L = await local({ time: "2026-11-16T08:00:00" });
    const ids = await L.ev(() => ({
      due: createTask({ title: "Pay rent", status: "next", due: "2026-11-16" }).id,
      start: createTask({ title: "Start the essay", status: "next", start: "2026-11-16" }).id,
      later: createTask({ title: "Book flights", status: "next", due: "2026-11-18" }).id,
      past: createTask({ title: "Old one", status: "next", due: "2026-11-15" }).id,
      timed: createTask({ title: "Dentist", status: "next", due: "2026-11-16T14:00" }).id,
      skip: (() => { const t = createTask({ title: "Quiet", status: "next", due: "2026-11-16" }); t.remindMode = "skip"; saveTask(t); return t.id; })(),
    }));
    const rem = id => L.ev(id => activeReminderTimes(S.tasks[id]).map(x => x.key + "@" + x.at), id);
    ok(!(await rem(ids.due)).some(k => /due-day/.test(k)), "off by default: a date-only due date has no reminder");
    await L.ev(() => go("settings/reminders")); await L.p.waitForTimeout(300);
    // the section's HTML is a Lazy group (js/tasks/date-only-reminders-section.js), drawn once it has loaded
    await L.p.waitForSelector("#w10dRemTime", { timeout: 10000 }).catch(() => {});
    ok(await L.ev(() => !!document.querySelector("#w10dRemTime")), "Settings shows the “Remind at” time field");
    await L.ev(() => { const el = document.querySelector("#w10dRemTime"); el.value = "09:30"; el.dispatchEvent(new Event("change", { bubbles: true })); });
    const cfg = await L.ev(() => S.settings.w10dDateRem);
    ok(J(cfg) === J({ time: "09:30", start: true, due: true }), "setting saved: " + J(cfg));
    ok((await rem(ids.due)).includes("due-day@2026-11-16T09:30"), "date-only due today reminds at 09:30: " + J(await rem(ids.due)));
    ok((await rem(ids.start)).includes("start-day@2026-11-16T09:30"), "date-only start reminds at 09:30");
    ok((await rem(ids.later)).includes("due-day@2026-11-18T09:30"), "a later date reminds on its day");
    ok(!(await rem(ids.past)).length, "yesterday's date is not reminded (no flood when turning it on)");
    ok(J(await rem(ids.timed)) === J(["due@2026-11-16T14:00"]), "a timed due date keeps only its own reminder");
    ok(!(await rem(ids.skip)).length, "a task set to skip reminders gets none");
    // imported / synced: a date-only task that arrives through applySnapshot (the sync path) is reminded too
    const imp = await L.ev(() => { const s = buildSnapshot(); s.tasks.imp1 = { id: "imp1", title: "Synced from phone", status: "next", due: "2026-11-16", createdAt: Date.now(), updatedAt: Date.now() }; applySnapshot(s); return activeReminderTimes(S.tasks.imp1).map(x => x.key + "@" + x.at); });
    ok(imp.includes("due-day@2026-11-16T09:30"), "a synced date-only task gets the reminder: " + J(imp));
    // it fires at 09:30 and the data stays date-only
    await L.p.clock.setSystemTime(new Date("2026-11-16T09:31:00"));
    const fired = await L.ev(id => { checkReminders(); return { alerts: S.alerts.filter(a => a.type === "task").map(a => S.tasks[a.id].title + ":" + a.label).sort(), due: S.tasks[id].due, keys: Object.keys(S.tasks[id].firedKeys || {}) }; }, ids.due);
    ok(fired.alerts.includes("Pay rent:Due today") && fired.alerts.includes("Start the essay:Starts today") && fired.alerts.includes("Synced from phone:Due today"), "fires at 09:30: " + J(fired.alerts));
    ok(!fired.alerts.some(a => /Quiet|Book flights|Old one/.test(a)), "nothing else fires");
    ok(fired.due === "2026-11-16" && fired.keys.includes("due-day@2026-11-16T09:30"), "the due date is still date-only after the reminder: " + J(fired));
    const again = await L.ev(() => { const n0 = S.alerts.length; S.alerts = []; checkReminders(); return S.alerts.length; });
    ok(again === 0, "fires once");
    await L.ev(() => { const el = document.querySelector('[data-act-change="w10d-rem"][data-k="due"]'); el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); });
    ok(!(await rem(ids.later)).length && (await rem(ids.start)).length === 1, "unticking Due dates leaves only start reminders");
    await L.ev(() => { const el = document.querySelector("#w10dRemTime"); el.value = ""; el.dispatchEvent(new Event("change", { bubbles: true })); });
    ok(!(await rem(ids.start)).length, "clearing the time turns it off");
  });

  /* W10D-07 Todoist 148: Ramble maps a spoken day to the task's date in Todoist style, to due in Mindwtr style. */
  await T("W10D-07", async ({ ok, local }) => {
    const L = await local({ time: "2026-11-16T10:00:00" });
    await L.ev(() => Lazy.load("ai")); // Ramble: the "ai" Lazy group (js/ai/, idle-loaded)
    const add = mode => L.ev(mode => {
      S.settings.quickAddMode = mode; const RB = W9A.test.RB; RB.items = [{ title: "Call the plumber", due: "2026-11-20", projectId: null }, { title: "Water plants", due: null, projectId: null }];
      document.querySelectorAll("[data-w9a-rb]").forEach(x => x.remove());
      document.body.insertAdjacentHTML("beforeend", '<input type="checkbox" checked data-w9a-rb="0"><input type="checkbox" checked data-w9a-rb="1">');
      const made = W9A.rbAdd(); document.querySelectorAll("[data-w9a-rb]").forEach(x => x.remove());
      return made.map(t => ({ title: t.title, due: t.due || null, planned: t.planned || null, status: t.status }));
    }, mode);
    const td = await add("todoist");
    ok(td[0].planned === "2026-11-20" && !td[0].due, "Todoist style: the spoken Friday is the task date (planned), not a deadline: " + J(td[0]));
    ok(!td[1].planned && !td[1].due && td[1].status === "inbox", "a task without a day gets no date");
    const mw = await add("mindwtr");
    ok(mw[0].due === "2026-11-20" && !mw[0].planned, "Mindwtr style keeps it as the due date: " + J(mw[0]));
  });

  /* W10D-05 FULL-MINDWTR 223 note. The first WebDAV sync of a second device missed device A's task because A's own upload
     lacked it: a sync already in flight (the apps' start-up sync) took its snapshot before the task was created, the manual
     "Sync now" shared that run, and applying its result deleted the new local task. Now the apply keeps it and the late
     caller gets a follow-up sync. Deterministic case with a slowed server, then a 30-run stress across two devices. */
  await T("W10D-05", async ({ h, ok, dev }) => {
    let delay = 0; let puts = 0, gets = 0; let gate = null;
    // an upload: a snapshot PUT, or a delta request (POST /v1/delta; js/sync/sync-delta.js): each sync run reaches the server slowed,
    // or held until the test opens the gate
    const A = await dev("Laptop", { route: p => p.route(/\/v1\/(data|delta)$/, async r => { const m = r.request().method(); if (m === "PUT" || m === "POST") puts++; if (m === "GET") gets++; if (gate) await gate.p; if (delay) await sleep(delay); r.continue(); }) });
    const B = await dev("Phone");
    await A.sync(); await B.sync();
    const hold = () => { let open; gate = { p: new Promise(res => (open = res)) }; gate.open = () => { gate = null; open(); }; return gate; };
    const untilServer = async () => { const t0 = Date.now(); while (puts + gets < 1) { if (Date.now() - t0 > 30000) throw new Error("the first sync never reached the server"); await sleep(20); } };
    // the first sync is held at the server (so it has taken its snapshot, however busy the machine) while the task is created
    let g = hold(); puts = gets = 0;
    await A.ev(() => { window.__w10p1 = syncNow("selfhosted-web"); });
    await untilServer();
    const same = await A.ev(() => { window.__w10t = createTask({ title: "Created during the sync", status: "inbox" }); window.__w10p2 = syncNow("selfhosted-web"); return window.__w10p1 === window.__w10p2; });
    g.open();
    const r = await A.ev(async () => {
      await Promise.all([window.__w10p1, window.__w10p2]); const t = window.__w10t;
      return { here: !!(S.tasks[t.id] && !S.tasks[t.id].deletedAt), inflight: !!_syncInFlight };
    });
    r.same = same;
    ok(r.here, "the task created while a sync was in flight is still here after that sync applied its result");
    ok(!r.same && puts >= 2, `the second caller got its own follow-up sync (${puts} uploads)`);
    ok(!r.inflight, "no sync left in flight");
    const srv = await (await h.api("/v1/tasks?query=" + encodeURIComponent("Created during"))).json();
    ok(srv.tasks.length === 1, "the server has it");
    // a caller with nothing new shares the running sync (no extra upload)
    g = hold(); puts = gets = 0;
    await A.ev(() => { window.__w10p1 = syncNow("selfhosted-web"); });
    await untilServer();
    // (the first call can itself have waited behind an automatic sync: the run is then the same one, its promise another)
    const second = () => A.ev(() => {
      const before = _syncMark, now = _syncLocalMark(), p2 = window.__w10p2 = syncNow("selfhosted-web"); let i = 0; while (i < now.length && before && before[i] === now[i]) i++;
      return { shared: p2 === window.__w10p1 || (!_syncQueued && p2 === _syncInFlight), changed: before === now ? "" : String(before).slice(Math.max(0, i - 60), i + 60) + " → " + now.slice(Math.max(0, i - 60), i + 60) };
    });
    let sec = await second();
    g.open(); await A.ev(() => Promise.all([window.__w10p1, window.__w10p2]));
    ok(sec.shared, "nothing changed meanwhile: the second caller shares the running sync " + sec.changed);
    // the same when the running sync was queued behind another one
    delay = 1000;
    const late = await A.ev(async () => {
      const first = syncNow("selfhosted-web"); createTask({ title: "Queues a sync", status: "inbox" }); const p1 = window.__w10p1 = syncNow("selfhosted-web"); await first;
      while (_syncQueued || _syncMark !== _syncLocalMark()) await new Promise(r => setTimeout(r, 5)); // the follow-up runs and has taken its snapshot
      return !!_syncInFlight && p1 !== _syncInFlight;
    });
    sec = await second(); await A.ev(() => Promise.all([window.__w10p1, window.__w10p2])); delay = 0;
    ok(late, "a follow-up sync is running");
    ok(sec.shared, "nor does it start one when the running sync was itself a follow-up " + sec.changed);
    // stress: random server delay and random moment of the edit, 30 runs, B must see every task
    let missing = []; const titles = [];
    for (let i = 0; i < 30; i++) {
      delay = Math.floor(Math.random() * 250); const wait = Math.floor(Math.random() * 300); const title = "Stress " + i; titles.push(title);
      await A.ev(async ([wait, title]) => {
        const p1 = syncNow("selfhosted-web").catch(() => null);
        await new Promise(res => setTimeout(res, wait));
        createTask({ title, status: "inbox" });
        await Promise.all([p1, syncNow("selfhosted-web").catch(() => null)]);
      }, [wait, title]);
      await B.sync();
      const has = await B.ev(t => Object.values(S.tasks).some(x => x.title === t && !x.deletedAt), title);
      if (!has) missing.push(title);
    }
    delay = 0;
    ok(!missing.length, "30 random-timing runs: device B received every task from A" + (missing.length ? " — missing " + missing.join(", ") : ""));
    const lostOnA = await A.ev(ts => ts.filter(t => !Object.values(S.tasks).some(x => x.title === t && !x.deletedAt)), titles);
    ok(!lostOnA.length, "and none was lost on A");
  }, { server: true });

  /* W10D-06 SP-X05: Server-Sent Events push channel. */
  await T("W10D-06", async ({ h, ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    await A.sync(); await B.sync();
    // the first sync gives each device its own credential, which reopens the stream (and runs one catch-up sync): do that
    // now rather than when the 3-second check gets to it in the middle of the test (it raced the push in CI)
    await A.ev(() => W10D.pushTick()); await B.ev(() => W10D.pushTick());
    const live = await B.until(() => W10D.push.state === "live", null, 8000);
    ok(live >= 0, "B's live stream is connected");
    ok(await A.until(() => W10D.push.state === "live", null, 8000) >= 0, "A's too");
    await sleep(1500); // the catch-up syncs of the reopened streams
    const pollsB = await B.ev(() => W9D.polls), syncsB = await B.ev(() => W10D.push.syncs);
    const t0 = Date.now();
    await A.ev(() => { createTask({ title: "Pushed from the laptop", status: "inbox" }); return syncNow("selfhosted-web"); });
    const got = await B.until(() => Object.values(S.tasks).some(t => t.title === "Pushed from the laptop"), null, 6000);
    // on a miss, say what each device's push channel saw (CI only: this failed there and passed on every local run)
    const why = got >= 0 ? "" : " — push A " + J(await A.ev(() => ({ state: W10D.push.state, nudges: W10D.push.nudges, syncs: W10D.push.syncs, err: W10D.push.lastError }))) + ", B " + J(await B.ev(() => ({ state: W10D.push.state, nudges: W10D.push.nudges, syncs: W10D.push.syncs, err: W10D.push.lastError, polls: W9D.polls })));
    ok(got >= 0 && Date.now() - t0 < 4000, `B has A's new task ${Date.now() - t0} ms after A's sync, without a manual sync${why}`);
    ok((await B.ev(() => W9D.polls)) === pollsB && (await B.ev(() => W10D.push.syncs)) > syncsB, "it came through the push channel, not a poll");
    // no ping-pong: the answering sync uploads nothing new, so nobody is nudged again
    await sleep(1500);
    const s1 = await Promise.all([A.ev(() => W10D.push.syncs), B.ev(() => W10D.push.syncs)]);
    await sleep(3000);
    const s2 = await Promise.all([A.ev(() => W10D.push.syncs), B.ev(() => W10D.push.syncs)]);
    ok(J(s1) === J(s2), `devices settle: push syncs ${J(s1)} → ${J(s2)} over 3 s`);
    // a change made while B's stream was closed (no one told B) arrives when the stream opens again: one catch-up sync
    await B.ev(() => W10D.disconnect());
    await A.ev(() => { createTask({ title: "Made while B was away", status: "inbox" }); return syncNow("selfhosted-web"); });
    await sleep(500); // the server announces a change after 100 ms of coalescing and a content check: B's stream is still closed then
    await B.ev(() => { W10D.connect(); }); // connect() settles only when the stream ends: not awaited
    const back = await B.until(() => Object.values(S.tasks).some(t => t.title === "Made while B was away"), null, 6000);
    ok(back >= 0 && (await B.ev(() => W10D.push.lastWhy)) === "reconnect", "a change made while B's stream was closed arrives when it reconnects (catch-up sync)");
    await sleep(1500);
    // presence: starting the timer on A shows on B at once
    const tid = await A.ev(() => Object.values(S.tasks).find(t => t.title === "Pushed from the laptop").id);
    const p0 = Date.now();
    await A.ev(id => spStart(id, { silent: true }), tid);
    const seen = await B.until(id => W9D.othersTracking().some(e => e.taskId === id), tid, 6000);
    ok(seen >= 0 && Date.now() - p0 < 4000, `B knows A is tracking ${Date.now() - p0} ms after the start (no poll, no manual sync)`);
    ok(await B.ev(() => Object.values(W10D.push.presence).some(e => e.on && e.deviceName === "Laptop")), "B received the presence event");
    const q0 = Date.now();
    await A.ev(() => spStop({ silent: true }));
    const gone = await B.until(() => !W9D.othersTracking().length, null, 6000);
    ok(gone >= 0 && Date.now() - q0 < 4000, `A's stop disappears from B after ${Date.now() - q0} ms`);
    // fallback: a device whose stream can't open (older server) keeps polling / manual sync and works
    // a stream that can't open: the connection drops (an unsigned 404 from a stand-in would be refused as an interception)
    const C = await dev("Tablet", { route: p => p.route(/\/v1\/events/, r => r.abort()) });
    await sleep(800);
    ok(await C.ev(() => W10D.push.state) === "polling", "without the stream: state polling, " + await C.ev(() => W10D.push.lastError));
    await C.sync();
    ok(await C.ev(() => Object.values(S.tasks).some(t => t.title === "Pushed from the laptop")), "and syncing still works");
    await A.ev(() => go("settings/data")); await A.p.waitForTimeout(300);
    await A.p.waitForSelector("[data-w10d-push]", { timeout: 10000 }).catch(() => {}); // a Lazy group (js/sync/live-push-section.js)
    ok(await A.ev(() => /arrive within seconds/.test((document.querySelector('[data-w10d-push]') || {}).textContent || "")), "Settings says live updates are connected");
  }, { server: true });

  /* W10D-04 TickTick 37 / OmniFocus 36: files over 5 MB go to the server's blob store and other devices fetch them. */
  await T("W10D-04", async ({ h, ok, dev, local }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    await A.sync(); await B.sync();
    await A.p.waitForTimeout(400);
    const mk = `(name) => { const n = 6 * 1024 * 1024 + 123; const u = new Uint8Array(n); const head = new TextEncoder().encode("W10D-BIG-START"); u.set(head, 0); for (let i = head.length; i < n; i++) u[i] = i % 251; return new File([u], name, { type: "video/mp4" }); }`;
    const id = await A.ev(async mk => { const make = eval(mk); const t = createTask({ title: "Site visit video", status: "next" }); await localAttach(t, [make("visit.mp4")]); return t.id; }, mk);
    const up = await A.until(id => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob; }, id, 15000);
    ok(up >= 0, "A uploads the 6 MB file to the server and records its hash");
    const att = await A.ev(id => S.tasks[id].attachments[0], id);
    const expect = await A.ev(async id => { const b = await W7D.files.getFile(S.tasks[id].attachments[0].id); const h = await crypto.subtle.digest("SHA-256", await b.arrayBuffer()); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join(""); }, id);
    ok(att.local === "idb" && att.blob === expect && att.size === 6 * 1024 * 1024 + 123, "attachment keeps local:idb and gets blob = SHA-256 of the file");
    const head = await h.api("/v1/attachments/blobs/" + att.blob, { method: "HEAD" });
    ok(head.status === 200 && +head.headers.get("content-length") === att.size, "the server holds it (" + head.headers.get("content-length") + " bytes)");
    await A.ev(id => openDrawer(id), id); await A.p.waitForTimeout(300);
    ok(/syncs through your sync server/.test(await A.ev(() => document.querySelector("#drawer").textContent)) && !/doesn't sync/.test(await A.ev(() => document.querySelector("#drawer").textContent)), "A's drawer says the file syncs through the server");
    // dedupe: the same content attached to another task is not uploaded twice
    const id2 = await A.ev(async mk => { const make = eval(mk); const t = createTask({ title: "Same video again", status: "next" }); await localAttach(t, [make("copy.mp4")]); return t.id; }, mk);
    await A.until(id => { const a = (S.tasks[id].attachments || [])[0]; return a && a.blob; }, id2, 15000);
    const files = fs.readdirSync(h.dataDir, { recursive: true }).filter(f => /blobs[\\/][0-9a-f]{64}$/.test(f));
    ok(files.length === 1 && (await A.ev(id => S.tasks[id].attachments[0].blob, id2)) === att.blob, "same content → one blob on the server: " + J(files));
    await A.sync(); await B.sync();
    // B: the file downloads when the task is opened
    await B.ev(id => openDrawer(id), id);
    const dl = await B.until(id => { const a = S.tasks[id].attachments[0]; return !!W7D.files.urls.get(a.id); }, id, 15000);
    ok(dl >= 0, "B downloads the file from the server on demand");
    const bytes = await B.ev(async id => { const a = S.tasks[id].attachments[0]; const u = attSrc(a); const b = await (await fetch(u)).blob(); return { u: u.slice(0, 5), size: b.size, head: await b.slice(0, 14).text() }; }, id);
    ok(bytes.u === "blob:" && bytes.size === att.size && bytes.head === "W10D-BIG-START", "B opens the same file: " + J(bytes));
    await B.p.waitForTimeout(300);
    ok(/came from your sync server/.test(await B.ev(() => document.querySelector("#drawer").textContent)), "B's drawer says it came from the server");
    // after a reload B shows it from its own storage (no new download)
    await B.p.reload(); await B.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    const again = await B.until(id => !!W7D.files.urls.get(S.tasks[id].attachments[0].id), id, 8000);
    ok(again >= 0 && (await B.ev(() => W10D.blob.down)) === 0, "after a reload B shows its kept copy without downloading again");
    // without a server: the file stays on the device, as before
    const L = await local();
    const loc = await L.ev(async mk => { const make = eval(mk); const t = createTask({ title: "Offline video", status: "next" }); await localAttach(t, [make("offline.mp4")]); await new Promise(r => setTimeout(r, 300)); openDrawer(t.id); await new Promise(r => setTimeout(r, 300)); return { a: S.tasks[t.id].attachments[0], text: document.querySelector("#drawer").textContent, handles: W10D.blobHandles(S.tasks[t.id].attachments[0]) }; }, mk);
    ok(loc.a.local === "idb" && !loc.a.blob && !loc.handles && /doesn't sync/.test(loc.text), "no server: kept on this device only, drawer says so");
  }, { server: true });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nwave10-data smoke: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
