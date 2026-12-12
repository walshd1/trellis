/* Task-list polish gaps G1–G3 (docs/GAP-REAUDIT-2026-12.md, workstream WS1), ids WS1-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/ws1-gaps.smoke.js   (ONLY=WS1-G2 runs one)
   WS1-G1: the project's own list rows show the IDENT-n identifier (Vikunja VK-T26; js/core/ui-base.js rowMeta).
   WS1-G2: "Show deadlines as days left" (Choose how Trellis works C78, dueCountdown) works in every look; unset follows the
           Things look; it has a settings-file shape and syncs with the choices group.
   WS1-G3: Finish day offers the unfinished-day warning once (SuperProd SP-FD08; js/tasks/time-tracking-ui.js spFdOffer). */
"use strict";
const { browserType: chromium, buildSkip } = require("./browser-lib.js");
const path = require("path");
const { until, settle, lazyIdle } = require("./wait-lib");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  if (buildSkip(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\/(?!127\.0\.0\.1[:/]|localhost[:/])/, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    const ev = (f, a) => p.evaluate(f, a);
    const go = async r => { await ev(r => go(r), r); await settle(p); };
    await fn({ p, ev, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();

  await T("WS1-G1", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => {
      const home = createProject({ name: "Home", identifier: "HOME" }); const plain = createProject({ name: "Plain" });
      const a = createTask({ title: "Fix the gate", projectId: home.id, status: "next" }); const b = createTask({ title: "Paint the shed", projectId: home.id, status: "next" });
      createTask({ title: "No identifier here", projectId: plain.id, status: "next" });
      return { home: home.id, plain: plain.id, nums: [S.tasks[a.id].num, S.tasks[b.id].num] };
    });
    ok(ids.nums[0] === 1 && ids.nums[1] === 2, "tasks of the project get numbers 1 and 2");
    await go("project-" + ids.home);
    ok(await until(p, () => document.querySelectorAll("#viewBody .row").length >= 2), "the project page lists its rows");
    const r = await ev(() => [...document.querySelectorAll("#viewBody .row")].map(x => ({ t: x.querySelector(".row-title").textContent, id: (x.querySelector(".m-ident") || {}).textContent || "" })));
    ok(r.find(x => /Fix the gate/.test(x.t)).id === "HOME-1" && r.find(x => /Paint the shed/.test(x.t)).id === "HOME-2", "each row shows its identifier: " + JSON.stringify(r));
    ok(await ev(() => ![...document.querySelectorAll("#viewBody .row-meta")].some(m => /Home/.test(m.textContent.replace(/HOME-\d/g, "")))), "the project name itself is still left out of its own rows");
    await go("project-" + ids.plain);
    ok(await until(p, () => /No identifier here/.test(document.getElementById("viewBody").textContent)), "a project without an identifier lists its row");
    ok(await ev(() => !document.querySelector("#viewBody .m-ident")), "and shows no identifier chip");
    await go("next");
    ok(await until(p, () => /HOME-1/.test(document.getElementById("viewBody").textContent)), "cross-project rows still show name and identifier");
    ok(await ev(() => !document.querySelector("#viewBody .m-ident")), "there the identifier stays inside the project chip (no duplicate)");
  });

  await T("WS1-G2", async ({ p, ev, ok, go }) => {
    await ev(() => { createTask({ title: "Renew passport", status: "next", due: addDays(today(), 4) }); createTask({ title: "Late form", status: "next", due: addDays(today(), -2) }); });
    const chip = () => ev(() => [...document.querySelectorAll("#viewBody .row")].map(r => (r.querySelector(".th-left") || {}).textContent || "").filter(Boolean).sort().join(" | "));
    await go("next"); await until(p, () => /Renew passport/.test(document.getElementById("viewBody").textContent));
    ok(await chip() === "", "unset in the default look: no countdown");
    await ev(() => lzJS("settings/choices")); await lazyIdle(p);
    ok(await ev(() => Choices.get("C78") === false), "the choice reads Off by default");
    await ev(() => Choices.set("C78", true)); await go("next");
    ok(await until(p, () => document.querySelectorAll("#viewBody .th-left").length === 2), "turned on: due chips count down");
    ok(await chip() === "2 days ago | 4 days left", "reads “4 days left” and “2 days ago”: " + await chip());
    await ev(() => { delete S.settings.dueCountdown; S.settings.lookFeel = "things"; saveSettings(); scheduleRender(); }); await settle(p);
    ok(await chip() === "2 days ago | 4 days left" && await ev(() => Choices.get("C78") === true), "unset in the Things look: on, as before");
    await ev(() => Choices.set("C78", false)); await settle(p);
    ok(await chip() === "", "turned off in the Things look: no countdown");
    ok(await ev(() => Choices.plan("things").some(x => x.id === "C78" && x.to === true)), "“Work like Things” turns it on");
    await go("settings/choices");
    ok(await until(p, () => !!document.querySelector('[data-cho="C78"]')), "Choose how Trellis works lists the row");
    ok(await ev(() => /Show deadlines as days left/.test(document.querySelector('[data-cho="C78"]').textContent)), "with its label");
    const sh = await ev(() => Choices.shapes().dueCountdown); ok(sh && sh.type === "bool", "a settings-file shape: " + JSON.stringify(sh));
    ok(await ev(() => TrellisSyncMerge.SYNC_KEYS.includes("dueCountdown") && TrellisSyncMerge.SYNC_GROUPS.find(g => g.id === "choices").keys.includes("dueCountdown")), "syncs with the choices group");
  });

  await T("WS1-G3", async ({ p, ev, ok, go }) => {
    await ev(() => { const t = createTask({ title: "Write report", status: "next" }); const x = S.tasks[t.id]; x.tsd = { [spDay()]: 1800 }; saveTask(x); });
    await go("finish-day");
    ok(await until(p, () => !!document.querySelector("#viewBody .sp-fd-offer")), "a tracked, unfinished day: Finish day offers the warning");
    ok(await ev(() => /Warn me before closing with the day unfinished\?/.test(document.querySelector(".sp-fd-offer").textContent)), "worded as a question");
    await p.click('[data-act="sp-fd-offer"][data-v="on"]'); await settle(p);
    ok(await ev(() => S.settings.warnUnfinishedDay === true && lpGet("fdOfferShown") === true), "Turn on sets the warning and remembers the offer");
    ok(await ev(() => !document.querySelector("#viewBody .sp-fd-offer")), "the offer goes away");
    await ev(() => { delete S.settings.warnUnfinishedDay; saveSettings(); }); await go("focus"); await go("finish-day");
    ok(await ev(() => !document.querySelector("#viewBody .sp-fd-offer")), "shown once per device, even if the setting is unset again");
    await ev(() => { lpSet("fdOfferShown", null); }); await go("focus"); await go("finish-day");
    ok(await until(p, () => !!document.querySelector("#viewBody .sp-fd-offer")), "a device that never saw it gets it");
    await p.click('[data-act="sp-fd-offer"][data-v="off"]'); await settle(p);
    ok(await ev(() => S.settings.warnUnfinishedDay === false && lpGet("fdOfferShown") === true), "No thanks stores Off and remembers the offer");
    await ev(() => { delete S.settings.warnUnfinishedDay; lpSet("fdOfferShown", null); S.settings.warnUnfinishedDay = true; saveSettings(); }); await go("focus"); await go("finish-day");
    ok(await ev(() => !document.querySelector("#viewBody .sp-fd-offer")), "not offered once the warning was set (the Super Productivity look)");
    await ev(() => { delete S.settings.warnUnfinishedDay; saveSettings(); }); await go("focus"); await go("finish-day");
    ok(await until(p, () => !!document.querySelector("#viewBody .sp-fd-offer")), "offered again while unset and unseen");
    await p.click('[data-act="sp-fd-save"]'); await settle(p);
    ok(await ev(() => lpGet("fdOfferShown") === true && S.settings.warnUnfinishedDay === undefined), "Save and go home without answering: not offered again, setting left unset");
    await ev(() => { lpSet("fdOfferShown", null); }); await go("finish-day");
    ok(await ev(() => !document.querySelector("#viewBody .sp-fd-offer")), "a finished day gets no offer");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
