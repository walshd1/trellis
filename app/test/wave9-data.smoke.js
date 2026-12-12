/* Wave-9 data / sync / integration gaps (wave9-data.js (now js/calendar/subscription-visibility.js, js/integrations/microsoft-planner.js, js/integrations/plugin-objects.js, js/io/export-zip.js, js/projects/nested-areas.js, js/tasks/default-times.js, js/tasks/repeat-modes.js, js/tasks/tracking-presence-sooner.js) and targeted fixes in js/core/engine.js, integrations-extra.js (now js/calendar/external-calendars.js, js/calendar/two-way-sync.js, js/integrations/accounts.js, js/integrations/task-sources.js, js/sync/auto-sync.js, js/integrations/sources.js),
   js/tasks/time-tracking.js). Test ids W9D-xx are cited in docs/benchmarks/FULL-*.md.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave9-data.smoke.js */
"use strict";
const { browserType: chromium, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }).then(() => p.evaluate(() => Lazy.load("plugins"))); // + the "plugins" Lazy group (start-up scripts before d-plugins)
async function page(ctx, o = {}) {
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  return p;
}
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", acceptDownloads: true }, o.ctx || {}));
  let p;
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    p = await page(ctx, o); const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    await fn({ p, ctx, ev, wait, ok, go, until: (f, a, ms) => until(p, f, a, ms) });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const J = JSON.stringify;

(async () => {
  browser = await chromium.launch();

  /* W9D-01 OmniFocus 60 + gap 10: the plug-in object model reads and sets flags, repeat rules, reminders, review dates and
     attachment metadata; unsupported / read-only fields are errors (nothing applied); per-item and per-call limits. */
  await T("W9D-01", async ({ p, ev, ok, go, wait }) => {
    const tid = await ev(() => {
      createProject({ name: "Reviewed project" });
      const t = createTask({ title: "Model probe", status: "next", starred: true, due: "2026-11-18", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" } },
        attachments: [{ id: "att1", name: "notes.txt", type: "text/plain", size: 5, data: "data:text/plain;base64,aGVsbG8=", addedAt: 1 }] });
      return t.id;
    });
    await go("settings/integrations");
    await p.locator('input[data-act-change="ox-plg-enable"]').check(); await wait(200);
    const code = `trellis.command("probe", "Probe", async () => {
  const out = {}; const E = async (k, f) => { try { const r = await f(); out[k] = r === undefined ? "ok" : r; } catch (e) { out[k] = "err " + e.message; } };
  const t = (await trellis.tasks.list("Model probe"))[0]; out.keys = Object.keys(t).sort(); out.rec0 = t.recurrence; out.flag0 = t.flagged; out.att0 = t.attachments;
  await E("u1", () => trellis.tasks.update(t.id, { flagged: false, reviewEvery: 7 }).then(() => "ok"));
  await E("u2", () => trellis.tasks.update(t.id, { flagged: false, recurrence: null, reminders: [{ at: "2026-11-20T09:00" }, { anchor: "due", offsetMin: -30 }], reviewAt: "2026-12-01" }).then(() => "ok"));
  await E("u3", () => trellis.tasks.update(t.id, { timeSpent: 99 }).then(() => "ok"));
  const t1 = (await trellis.tasks.list("Model probe"))[0];
  await E("u3b", () => trellis.tasks.update(t1.id, Object.assign({}, t1, { title: "Model probe" })).then(() => "ok"));
  await E("u4", () => trellis.tasks.update(t.id, { recurrence: "FREQ=WEEKLY;BYDAY=MO", flagged: true }).then(() => "ok"));
  await E("u4b", () => trellis.tasks.update(t.id, { recurrence: { freq: "fortnight" } }).then(() => "ok"));
  const t2 = (await trellis.tasks.list("Model probe"))[0]; out.after = { flagged: t2.flagged, rec: t2.recurrence, rem: t2.reminders, reviewAt: t2.reviewAt };
  await E("u5", () => trellis.tasks.update(t.id, { attachments: [{ id: "att1", name: "renamed.txt" }] }).then(r => r.attachments[0].name));
  await E("u6", () => trellis.tasks.update(t.id, { attachments: [{ name: "new.txt", data: "x" }] }).then(() => "ok"));
  await E("a1", () => trellis.tasks.add({ title: "x".repeat(501) }).then(() => "ok"));
  await E("a2", () => trellis.tasks.add({ title: "Flagged new", flagged: true, reviewAt: "2026-12-24", recurrence: { freq: "day", mode: "inPlace" } }).then(r => [r.flagged, r.reviewAt, r.recurrence && r.recurrence.mode, !!r.due].join(",")));
  const many = []; for (let i = 0; i < 101; i++) many.push({ title: "bulk " + i });
  await E("m1", () => trellis.tasks.addMany(many).then(() => "ok"));
  await E("m2", () => trellis.tasks.addMany(many.slice(0, 100)).then(r => r.length));
  await E("m3", () => trellis.tasks.addMany([{ title: "bulk ok" }, { title: "bad", nope: 1 }]).then(r => r.length));
  await E("m4", () => trellis.tasks.updateMany([{ id: t.id, fields: { focused: true } }]).then(r => r[0].focused));
  await E("page", () => trellis.tasks.page("bulk", { offset: 90, limit: 20 }).then(r => r.total + "/" + r.items.length));
  out.limits = await trellis.limits();
  const pr = (await trellis.projects.list()).find(x => x.name === "Reviewed project");
  await E("p1", () => trellis.projects.update(pr.id, { reviewEvery: { n: 2, unit: "week" }, reviewAt: "2026-12-05" }).then(r => J2(r)));
  await E("p2", () => trellis.projects.update(pr.id, { flagged: true }).then(() => "ok"));
  await trellis.tasks.add({ title: "probe-result", notes: JSON.stringify(out) });
});
function J2(r) { return JSON.stringify([r.reviewAt, r.reviewEvery]); }`;
    await p.fill('form[data-form="ox-plg-add"] input[name="name"]', "Probe"); await p.fill('form[data-form="ox-plg-add"] textarea[name="code"]', code);
    await p.click('form[data-form="ox-plg-add"] button.primary'); await wait(900);
    await p.locator('[data-act="ox-plg-run"][data-v="probe"]').first().click();
    await p.waitForFunction(() => all().some(t => t.title === "probe-result"), null, { timeout: 15000 });
    const out = await ev(() => JSON.parse(all().find(t => t.title === "probe-result").notes));
    const t = await ev(id => S.tasks[id], tid);
    ok(["flagged", "starred", "recurrence", "reminders", "reviewAt", "attachments", "repeat", "focused"].every(k => out.keys.includes(k)) && out.flag0 === true && out.rec0 && out.rec0.freq === "week" && out.att0[0].name === "notes.txt" && !("data" in out.att0[0]), "a plug-in reads flags, repeat rule, reminders, review date and attachment metadata (no file data): " + J(out.keys));
    ok(/unsupported field: reviewEvery/.test(out.u1), "an unsupported field is an error, not a silent ok: " + out.u1);
    ok(/timeSpent is read-only/.test(out.u3) && out.u3b === "ok", "changing a read-only field is an error; sending it back unchanged is fine: " + out.u3 + " / " + out.u3b);
    ok(out.u2 === "ok" && out.u4 === "ok", "flag, repeat, reminders and review date updates apply: " + out.u2 + " / " + out.u4);
    ok(out.after.flagged === true && out.after.rec && out.after.rec.freq === "week" && J(out.after.rec.byDay) === "[1]" && out.after.rem.length === 2 && out.after.rem[1].type === "rel" && out.after.reviewAt === "2026-12-01", "after: flagged again, RRULE weekly on Monday, 2 reminders, review 2026-12-01: " + J(out.after));
    ok(/freq must be/.test(out.u4b), "an invalid repeat rule is rejected: " + out.u4b);
    ok(t.starred === true && t.reminders.length === 2 && t.reviewAt === "2026-12-01" && t.focused === true && t.attachments[0].name === "renamed.txt" && out.u5 === "renamed.txt", "the task itself changed (flag, reminders, review, focus via updateMany, attachment renamed)");
    ok(/adding files isn't supported/.test(out.u6), "adding a file through attachments is an error: " + out.u6);
    ok(/title is longer than 500/.test(out.a1), "per-item limit: a 501-character title is an error (no silent truncation): " + out.a1);
    ok(out.a2 === "true,2026-12-24,inPlace,true", "a new task can carry flag, review date and repeat mode: " + out.a2);
    ok(/at most 100 items per call/.test(out.m1) && out.m2 === 100, "per-call limit: 101 items rejected, 100 accepted (no 100-per-session cap): " + out.m1 + " / " + out.m2);
    ok(/item 1: unsupported field: nope/.test(out.m3) && (await ev(() => !all().some(t => t.title === "bulk ok"))), "a batch with one bad item adds nothing and names the item: " + out.m3);
    ok(out.m4 === true && out.page === "100/10", "updateMany works; tasks.page pages through results: " + out.page);
    ok(out.limits.itemsPerCall === 100 && out.limits.titleChars === 500 && out.limits.newPerMinute === 500, "trellis.limits() reports the limits: " + J(out.limits));
    ok(out.p1 === J(["2026-12-05", { n: 2, unit: "week" }]) && /unsupported field: flagged/.test(out.p2), "projects: review date and review interval set; unknown field rejected: " + out.p1 + " / " + out.p2);
  });

  /* W9D-02 OmniFocus 80: default due / defer / planned times apply wherever a date is set. */
  await T("W9D-02", async ({ p, ev, ok, go, wait }) => {
    await go("settings/general");
    const fields = await ev(() => [...document.querySelectorAll('#viewBody input[type=time][data-act-change="w9d-time"]')].map(x => x.dataset.k));
    ok(J(fields) === J(["defaultDueTime", "defaultStartTime", "defaultPlannedTime"]), "Settings → General has default due, defer and planned times: " + J(fields));
    for (const [k, v] of [["defaultDueTime", "17:00"], ["defaultStartTime", "08:00"], ["defaultPlannedTime", "09:30"]]) { const el = p.locator(`input[data-k="${k}"]`); await el.fill(v); await el.dispatchEvent("change"); }
    ok(await ev(() => S.settings.defaultStartTime === "08:00" && S.settings.defaultPlannedTime === "09:30"), "saved");
    const id = await ev(() => createTask({ title: "Drawer date", status: "next" }).id);
    await ev(id => { S.ui.dsec = { basic: 1, scheduling: 1, organization: 1, details: 1 }; openDrawer(id); }, id); await wait(300);
    for (const [f, d] of [["due", "2026-11-20"], ["start", "2026-11-19"], ["planned", "2026-11-18"]]) { const el = p.locator(`#drawer input[data-f="${f}"][data-part="date"]`); await el.fill(d); await el.dispatchEvent("change"); await wait(150); }
    let t = await ev(id => S.tasks[id], id);
    ok(t.due === "2026-11-20T17:00" && t.start === "2026-11-19T08:00" && t.planned === "2026-11-18T09:30", "dates picked in the drawer get the default times: " + J([t.due, t.start, t.planned]));
    const tm = p.locator('#drawer input[data-f="due"][data-part="time"]'); await tm.fill(""); await tm.dispatchEvent("change"); await wait(150);
    t = await ev(id => S.tasks[id], id);
    ok(t.due === "2026-11-20", "clearing the time of the same day keeps it date-only: " + t.due);
    await ev(id => updateTask(id, { planned: "2026-11-25" }), id);
    ok((await ev(id => S.tasks[id].planned, id)) === "2026-11-25T09:30", "any other date change (reschedule, picker) gets it too");
    await ev(id => updateTask(id, { start: "2026-11-26" }, { by: "automation" }), id);
    ok((await ev(id => S.tasks[id].start, id)) === "2026-11-26", "automations / integrations (updates that name who made them) stay date-only");
    const q = await ev(() => { S.settings.quickAddMode = "mindwtr"; const t = quickAdd("Pay bills tomorrow", {}, { silent: true }); return t.due; });
    ok(q === "2026-11-17T17:00", "quick add keeps its default due time: " + q);
    const q2 = await ev(() => { const f = fieldsFromParsed({ title: "x", start: "2026-11-30", planned: "2026-12-01" }, {}); const g = fieldsFromParsed({ title: "y" }, { planned: "2026-12-02" }); return [f.start, f.planned, g.planned]; });
    ok(J(q2) === J(["2026-11-30T08:00", "2026-12-01T09:30", "2026-12-02"]), "typed defer / planned dates in quick add get their default times; a list's own default date does not: " + J(q2));
  });

  /* W9D-03 Things 68: hide one subscribed calendar in Today and Upcoming without removing it. */
  await T("W9D-03", async ({ p, ev, ok, go, wait, until }) => {
    const ics = (uid, title) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:20261116T150000\r\nDTEND:20261116T160000\r\nSUMMARY:${title}\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:${uid}b\r\nDTSTART:20261118T150000\r\nDTEND:20261118T160000\r\nSUMMARY:${title} again\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    await ev(([a, b]) => { VX.addFeedText("Work", a); VX.addFeedText("Family", b); }, [ics("w1", "Standup meeting"), ics("f1", "Piano lesson")]);
    // the .ics parser (lib/ics-expand.js) loads on first use and the feeds wait for it (CI, WebKit: Today was read before it had)
    await ev(() => VX.icsReady());
    const today = () => document.querySelector("#viewBody").innerText;
    await go("today"); await until(() => /Standup/.test(document.querySelector("#viewBody").innerText) && /Piano/.test(document.querySelector("#viewBody").innerText)); const t1 = await ev(today);
    ok(/Standup/.test(t1) && /Piano/.test(t1), "both calendars show in Today");
    await go("settings/calendar");
    const box = p.locator('.vx-feed', { hasText: "Family" }).locator('input[type=checkbox]');
    ok((await box.count()) === 1 && (await box.isChecked()), "each subscription row has a Show in Today and Upcoming switch");
    await box.uncheck();
    await go("today"); await until(() => /Standup/.test(document.querySelector("#viewBody").innerText) && !/Piano/.test(document.querySelector("#viewBody").innerText)); const t2 = await ev(today);
    ok(/Standup/.test(t2) && !/Piano/.test(t2), "Family hidden from Today, Work still shown");
    await go("upcoming"); await until(() => /Standup meeting again/.test(document.querySelector("#viewBody").innerText)); const t3 = await ev(today);
    ok(/Standup meeting again/.test(t3) && !/Piano lesson again/.test(t3), "and from Upcoming");
    const kept = await ev(() => ({ feeds: (S.settings.vxIcs || []).map(f => f.name), cal: listCalEvents("2026-11-16", "2026-11-16").map(e => e.title) }));
    ok(J(kept.feeds) === J(["Work", "Family"]) && kept.cal.includes("Piano lesson"), "still subscribed and still in the Calendar view's events: " + J(kept));
    await go("settings/calendar"); await p.locator('.vx-feed', { hasText: "Family" }).locator('input[type=checkbox]').check(); await go("today");
    ok(await until(() => /Piano/.test(document.querySelector("#viewBody").innerText)), "switching it back on shows it again");
  });

  /* W9D-04 VK-S01: export everything as one ZIP with attachment files (inline and large IndexedDB files); restore from it. */
  await T("W9D-04", async ({ p, ev, ok, go, wait }) => {
    const r = await ev(async () => {
      const big = new Uint8Array(70000); for (let i = 0; i < big.length; i++) big[i] = i % 251;
      await W7D.files.putFile("attbig", new Blob([big], { type: "application/octet-stream" }));
      const t = createTask({ title: "With files", status: "next", attachments: [
        { id: "attsmall", name: "hello.txt", type: "text/plain", size: 5, data: "data:text/plain;base64,aGVsbG8=", addedAt: 1 },
        { id: "attbig", name: "big.bin", type: "application/octet-stream", size: big.length, local: "idb", device: TrellisStorage.deviceId(), deviceName: "This", addedAt: 2 },
        { id: "attaway", name: "away.mov", type: "video/quicktime", size: 9e6, local: "idb", device: "other-device", deviceName: "Laptop", addedAt: 3 },
        { id: "lnk", kind: "link", name: "Spec", url: "https://example.com" }] });
      const { bytes, manifest } = await W9D.buildZip();
      const ents = await Zip.read(bytes);
      const get = nm => ents.find(e => e.name === nm);
      const bj = JSON.parse(new TextDecoder().decode(get("backup.json").data));
      const small = ents.find(e => /attsmall-hello\.txt$/.test(e.name)); const bg = ents.find(e => /attbig-big\.bin$/.test(e.name));
      return { names: ents.map(e => e.name), tasks: bj.tasks.length, hasTask: bj.tasks.some(x => x.id === t.id), small: small && new TextDecoder().decode(small.data), bigOk: !!bg && bg.data.length === 70000 && bg.data[300] === 300 % 251, missing: manifest.missing.map(m => m.name + ":" + m.why), files: manifest.files.length, id: t.id };
    });
    ok(r.names[0] === "backup.json" && r.names[1] === "manifest.json" && r.hasTask, "ZIP holds backup.json (every task) and manifest.json: " + J(r.names));
    ok(r.small === "hello" && r.bigOk && r.files === 2, "inline file and the 70 KB IndexedDB file are in attachments/ byte-exact");
    ok(J(r.missing) === J(["away.mov:on Laptop"]), "a file kept on another device is listed as missing: " + J(r.missing));
    await go("settings/data");
    const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await p.click('[data-act="w9d-zip"]'); const d = await dl; await wait(300);
    ok(d && /^trellis-export-2026-11-16\.zip$/.test(d.suggestedFilename()), "Settings → Data → Export ZIP downloads trellis-export-<date>.zip: " + (d && d.suggestedFilename()));
    // restore on a device that lost the large file
    const back = await ev(async () => {
      const bytes = W9D.saved.bytes; await W7D.files.delFile("attbig");
      const gone = !(await W7D.files.getFile("attbig"));
      const put = await W9D.restoreZip(new File([bytes], "x.zip", { type: "application/zip" }));
      const b = await W7D.files.getFile("attbig");
      return { gone, put, size: b && b.size, modal: (document.querySelector("#modalWrap") || {}).innerText || "" };
    });
    ok(back.gone && back.put === 1 && back.size === 70000 && /Restore from backup/.test(back.modal), "Restore from ZIP puts the large file back and opens the usual Replace / Merge restore: " + J([back.put, back.size]));
  });

  /* W9D-05 VK-TR05: 30-day trash preset (survives the old 30 → 90 migration). */
  await T("W9D-05", async ({ p, ev, ok, go, wait }) => {
    await go("settings/data");
    await p.click('[data-act="w9d-trash"][data-v="30"]'); await wait(200);
    ok(await ev(() => S.settings.trashDays === 30 && S.settings.trashDaysSet === true), "the 30-day preset sets trashDays 30 as an explicit choice");
    await p.reload(); await ready(p);
    ok(await ev(() => S.settings.trashDays === 30), "still 30 after a reload (not migrated to 90)");
    const left = await ev(() => Engine.trashDaysLeft(Date.now() - 3 * 864e5, new Date(), S.settings));
    ok(left === 27, "days left count from 30: " + left);
  });

  /* W9D-06 SP-TT05: option to keep the timer running when the tracked task is done. */
  await T("W9D-06", async ({ p, ev, ok, go, wait }) => {
    const r = await ev(() => {
      const a = createTask({ title: "Write report", status: "next" }).id;
      spStart(a, { silent: true }); completeTask(a); const off = S.settings.tracking ? S.settings.tracking.taskId : null;
      S.settings.keepTrackingOnDone = true; saveSettings();
      const b = createTask({ title: "Review deck", status: "next" }).id;
      spStart(b, { silent: true }); completeTask(b); const on = S.settings.tracking ? S.settings.tracking.taskId : null;
      return { off, on, b, done: S.tasks[b].status };
    });
    ok(r.off === null, "default: completing the tracked task stops the timer");
    ok(r.on === r.b && r.done === "done", "with the option on, the timer keeps running on the done task");
    await go("settings/time");
    ok(await p.locator('input[data-act-change="w9d-keep"]').isChecked(), "the switch is in Settings → Time tracking");
  });

  /* W9D-07 SP-R04 and VK-D09: repeat modes. */
  await T("W9D-07", async ({ p, ev, ok, go, wait }) => {
    // VK-D09: the same task moves forward
    const a = await ev(() => {
      const t = createTask({ title: "Water plants", status: "next", due: "2026-11-16", recurrence: { freq: "week", interval: 1, strategy: "exact", ends: { type: "never" }, mode: "inPlace" }, steps: [{ id: "s1", text: "ferns", done: true }], comments: [{ id: "c1", text: "kept", at: 1 }], reminders: [{ id: "r1", type: "abs", at: "2026-11-16T08:00" }] });
      const n0 = Object.keys(S.tasks).length, log0 = (S.settings.log || {})[today()] || 0;
      completeTask(t.id);
      const x = S.tasks[t.id];
      return { same: x.id === t.id, status: x.status, due: x.due, steps: x.steps.map(s => s.done), comments: x.comments.length, rem: x.reminders[0].at, count: Object.keys(S.tasks).length - n0, log: ((S.settings.log || {})[today()] || 0) - log0, doneCount: x.doneCount, act: x.activity.slice(-1)[0].field };
    });
    ok(a.same && a.status === "next" && a.due === "2026-11-23" && a.count === 0, "in-place repeat: the same task stays open with its date a week later, no copy: " + J(a));
    ok(J(a.steps) === "[false]" && a.comments === 1 && a.rem === "2026-11-23T08:00" && a.log === 1 && a.doneCount === 1 && a.act === "repeat", "checklist reset, comments kept, reminder moved, completion counted, history notes the repeat");
    const e = await ev(() => { const r = Engine.complete({ id: "x", title: "x", status: "next", due: "2026-11-16", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, mode: "inPlace" }, steps: [] }, { now: new Date(), newId }); const r2 = Engine.complete({ id: "y", title: "y", status: "next", due: "2026-11-16", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, mode: "byDate" } }, { now: new Date(), newId }); return [r.inPlace, r.task.id, r.task.due, r.next, r2.byDate, r2.next, r2.task.status]; });
    ok(J(e) === J([true, "x", "2026-11-17", null, true, null, "done"]), "Engine.complete (also used by the sync server) handles both modes: " + J(e));
    // drawer select
    await ev(id => openDrawer(id), await ev(() => all().find(t => t.title === "Water plants").id)); await wait(300);
    const opts = await ev(() => [...document.querySelectorAll('#drawer select[data-act-change="w9d-rmode"] option')].map(o => o.value + (o.selected ? "*" : "") + (o.disabled ? "!" : "")));
    ok(J(opts) === J(["copy", "inPlace*", "byDate!"]), "the drawer offers the repeat mode (by date only for fixed schedules): " + J(opts));
    await ev(() => closeDrawer());
    // SP-R04: instances by date, done or not
    const b = await ev(() => {
      const t = createTask({ title: "Stand-up notes", status: "next", due: "2026-11-14", recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, mode: "byDate" } });
      const made = W9D.spawnByDate();
      const list = () => all().filter(x => x.title === "Stand-up notes" && !x.deletedAt).map(x => x.due + ":" + x.status).sort();
      const l1 = list();
      const nw = all().find(x => x.title === "Stand-up notes" && x.due === "2026-11-16");
      completeTask(nw.id); const l2 = list();
      const again = W9D.spawnByDate();
      return { made, l1, l2, again };
    });
    ok(b.made === 1 && J(b.l1) === J(["2026-11-14:next", "2026-11-16:next"]), "by date: today's instance is added although the earlier one is still open (missed days not back-filled): " + J(b.l1));
    ok(J(b.l2) === J(["2026-11-14:next", "2026-11-16:done"]) && b.again === 0, "completing adds nothing ahead of its date: " + J(b.l2));
    await p.clock.fastForward(24 * 3600e3); await wait(100);
    const c = await ev(() => { W9D.spawnByDate(); return { again: W9D.spawnByDate(), l: all().filter(x => x.title === "Stand-up notes" && !x.deletedAt).map(x => x.due + ":" + x.status).sort() }; });
    ok(c.again === 0 && J(c.l) === J(["2026-11-14:next", "2026-11-16:done", "2026-11-17:next"]), "the next day the next instance appears on its own: " + J(c.l));
  });

  /* W9D-08 SP-A14: nested project folders (areas inside areas). */
  await T("W9D-08", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { S.settings.areas = [{ id: "aw", name: "Work", color: "#3366cc" }, { id: "ah", name: "Home", color: "#33aa66" }]; saveSettings(); createProject({ name: "Budget", areaId: "aw" }); createProject({ name: "Garden", areaId: "ah" }); render(); });
    await ev(() => ACT["new-area"]()); // the area dialog is drawn by the lazy project pages group
    await p.waitForSelector('#modalWrap select[name="w9dParent"]', { timeout: 10000 }).catch(() => {});
    ok((await p.locator('#modalWrap select[name="w9dParent"]').count()) === 1, "the area dialog has an Inside (folder) choice");
    await p.fill('#modalWrap form[data-form="pj-area"] input[name="name"]', "Clients"); await p.selectOption('#modalWrap select[name="w9dParent"]', "aw");
    await p.click('#modalWrap form[data-form="pj-area"] button.primary'); await wait(200);
    const cl = await ev(() => S.settings.areas.find(a => a.name === "Clients"));
    ok(cl && cl.parentId === "aw", "Clients is inside Work");
    const pid = await ev(id => { const pr = createProject({ name: "Acme site", areaId: id }); createTask({ title: "Acme kickoff", status: "next", projectId: pr.id }); createTask({ title: "Mow lawn", status: "next", projectId: Object.values(S.projects).find(x => x.name === "Garden").id }); render(); return pr.id; }, cl.id);
    await wait(200);
    const side = await ev(() => [...document.querySelectorAll('#side [data-nav-group="projects"] .nav-items > *')].map(el => (el.classList.contains("area-name") ? "#" : "") + el.innerText.trim().split("\n")[0] + (el.style.marginInlineStart ? "@" + el.style.marginInlineStart : "")));
    const iW = side.indexOf("#Work"), iC = side.findIndex(x => /^#Clients@12px/.test(x)), iH = side.indexOf("#Home");
    ok(iW >= 0 && iC > iW && iH > iC && side.some(x => /^Acme site@12px/.test(x)), "sidebar: Clients (and its projects) sit under Work, indented, before Home: " + J(side));
    await p.click(`#side [data-act="w9d-fold"][data-v="aw"]`); await wait(200);
    ok(await ev(() => { const h = document.querySelector('#side [data-area-drop]:not([data-area-drop="aw"])'); return [...document.querySelectorAll('#side [data-area-drop]')].find(x => x.dataset.areaDrop !== "aw" && /Clients/.test(x.innerText)).hidden === true; }), "folding Work hides the folders inside it");
    await p.click(`#side [data-act="w9d-fold"][data-v="aw"]`); await wait(100);
    await go("next");
    const f = await ev(() => { S.ui.areaFilter = { aw: "in" }; const r = areaFiltered(all()).map(t => t.title); S.ui.areaFilter = {}; return r; });
    ok(f.includes("Acme kickoff") && !f.includes("Mow lawn"), "the Area filter on Work includes the folders inside it: " + J(f));
    await go("projects");
    const groups = await ev(() => [...document.querySelectorAll("#viewBody .pjl > .pjl-group")].map(g => g.dataset.pjlGroup + (g.style.marginInlineStart ? "@" + g.style.marginInlineStart : "")));
    ok(groups[0] === "aw" && /@16px$/.test(groups[1]) && groups[2] === "ah", "Projects page lists folders depth-first, indented: " + J(groups));
    await ev(() => ACT["edit-area"]({ dataset: { id: "aw" } })); await wait(150);
    const opts = await ev(() => [...document.querySelectorAll('#modalWrap select[name="w9dParent"] option')].map(o => o.textContent.trim()));
    ok(!opts.includes("Work") && !opts.includes("Clients"), "an area can't be put inside itself or its own folders: " + J(opts));
    await ev(() => { ACT["pj-area-del"]({ dataset: { id: "aw" } }); ACT["pj-area-del"]({ dataset: { id: "aw" } }); });
    ok(await ev(() => !S.settings.areas.find(a => a.name === "Clients").parentId), "deleting a folder moves the folders inside it up a level");
    void pid;
  });

  /* W9D-09 MS To Do 48 / 11: Planner plan and bucket on imported tasks; Assigned to me; unassigned plan tasks only on opt-in. */
  await T("W9D-09", async ({ p, ev, ok, go, wait }) => {
    await ev(() => {
      const G = window.__G = { calls: [], me: "U-me", n: 0, tasks: [
        { id: "P1", title: "Q4 plan", percentComplete: 0, planId: "PL1", bucketId: "B1", createdDateTime: "2026-11-10T07:00:00Z", "@odata.etag": 'W/"e1"', assignments: { "U-me": {} } },
        { id: "P2", title: "Someone else's", percentComplete: 0, planId: "PL1", bucketId: "B2", "@odata.etag": 'W/"e2"', assignments: { "U-x": {} } },
        { id: "P3", title: "Unassigned plan task", percentComplete: 0, planId: "PL1", bucketId: "B2", "@odata.etag": 'W/"e3"', assignments: {} }] };
      TrellisStorage.meta.set("gxMs", { accessToken: "ms-token" });
      TrellisStorage.meta.set("gxSources", [{ id: "pl1", type: "planner", projectName: "Planner", writeBack: true, planId: "PL1", planTitle: "Marketing launch" }]);
      GXUI.fetch = async (url, o = {}) => {
        const u = new URL(url); const m = o.method || "GET"; G.calls.push(m + " " + u.pathname);
        const Jr = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
        const pth = u.pathname.replace(/^\/v1\.0/, "");
        if (pth === "/me") return Jr({ id: G.me });
        if (pth === "/me/planner/tasks") return Jr({ value: G.tasks.filter(t => t.assignments[G.me]) });
        if (pth === "/me/planner/plans") return Jr({ value: [{ id: "PL1", title: "Marketing launch" }] });
        if (pth === "/planner/plans/PL1/tasks") return Jr({ value: G.tasks });
        if (pth === "/planner/plans/PL1/buckets") return Jr({ value: [{ id: "B1", name: "To do" }, { id: "B2", name: "In progress" }] });
        return Jr({ error: { code: "NotFound" } }, 404);
      };
    });
    await ev(() => GXUI.syncSources(null, true)); await wait(300);
    const imp = await ev(() => all().filter(t => t.ext && t.ext.system === "planner").map(t => t.title + "|" + t.ext.ref.plan + "|" + t.ext.ref.bucket + "|" + t.ext.ref.mine));
    ok(J(imp) === J(["Q4 plan|Marketing launch|To do|true"]), "with a default plan, only tasks assigned to me import (unassigned and others' stay out); plan and bucket names ride along: " + J(imp));
    const pj = await ev(() => all().find(t => t.title === "Q4 plan").projectId);
    await go("project-" + pj);
    const row = await ev(() => { const t = all().find(x => x.title === "Q4 plan"); const r = document.querySelector(`#viewBody .row[data-id="${t.id}"]`); return r ? r.innerText : ""; });
    ok(/Marketing launch · To do/.test(row), "the row shows the plan and bucket: " + row.replace(/\s+/g, " "));
    await go("settings/integrations");
    const box = p.locator('input[data-act-change="w9d-pl-un"]');
    ok((await box.count()) === 1 && !(await box.isChecked()), "the Planner card offers “Also import the plan's unassigned tasks”, off by default");
    await box.check(); await wait(100);
    ok(await ev(() => GXUI.srcList()[0].includeUnassigned === true), "opt-in saved on the source");
    await ev(() => GXUI.syncSources(null, true)); await wait(300);
    const imp2 = await ev(() => all().filter(t => t.ext && t.ext.system === "planner").map(t => t.title).sort());
    ok(J(imp2) === J(["Q4 plan", "Unassigned plan task"]), "after opting in the unassigned plan task imports, other people's still don't: " + J(imp2));
    await ev(() => { createTask({ title: "Call the printer", status: "next", assignee: "Sam" }); createTask({ title: "Waiting on Kim", status: "waiting", assignee: "Kim" }); });
    await go("assigned");
    let txt = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Q4 plan/.test(txt) && !/Unassigned plan task/.test(txt) && !/Call the printer/.test(txt) && /Marketing launch · To do/.test(txt), "Assigned to me lists Planner tasks assigned to me, grouped by plan and bucket");
    await p.fill('form[data-form="w9d-me"] input[name="me"]', "Sam"); await p.click('form[data-form="w9d-me"] button'); await wait(200);
    txt = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Call the printer/.test(txt) && !/Waiting on Kim/.test(txt), "with your name set, tasks with you as the person show too");
    ok(await ev(() => (typeof SMART_NAV_ALL !== "undefined" && SMART_NAV_ALL.includes("assigned")) && !!document.querySelector('#side [data-route="assigned"], #side [href="#assigned"], #side [data-v="assigned"]') || navCatalog().items.assigned), "it is a sidebar list (Extras, can be moved to Smart lists)");
  });

  /* W9D-10 SP-X05: presence moves sooner: publish on start / stop at once; light sync polling while another device tracks. */
  await T("W9D-10", async ({ p, ev, ok, go, wait }) => {
    await ev(() => { window.__syncs = 0; syncNow = () => { window.__syncs++; return Promise.resolve(); }; TrellisStorage.meta.set("sync", { provider: "test" }); }); // eslint-disable-line no-global-assign
    ok(await ev(() => { W9D.pollTick(); return window.__syncs; }) === 0, "nobody tracking: no polling");
    await ev(() => { S.settings.trackPresence = { "dev-b": { device: "Laptop", taskId: null, title: "Deck", since: Date.now() - 60000, on: true, updatedAt: Date.now() } }; S.settings.trackPresence["dev-b"].taskId = createTask({ title: "Deck", status: "next" }).id; saveSettings(); });
    await wait(50);
    const a = await ev(async () => { W9D.pollTick(); await Promise.resolve(); const one = window.__syncs; W9D.pollTick(); return [one, window.__syncs]; });
    ok(a[0] === 1 && a[1] === 1, "another device tracking: a light sync runs, and not again right away: " + J(a));
    await p.clock.fastForward(21000); await wait(50);
    ok(await ev(() => { W9D.pollTick(); return window.__syncs; }) >= 2, "…and again after 20 seconds");
    const pub = await ev(() => { S.settings.trackPresence = {}; const id = createTask({ title: "Mine", status: "next" }).id; spStart(id, { silent: true }); const e = (S.settings.trackPresence || {})[TrellisStorage.deviceId()]; return e && e.on && e.taskId === id; });
    ok(pub, "starting a timer publishes presence at once (not on the next periodic check)");
    const off = await ev(() => { spStop({ silent: true }); const e = (S.settings.trackPresence || {})[TrellisStorage.deviceId()]; return e && e.on === false; });
    ok(off, "stopping publishes at once too");
  });

  /* W9D-11 the drawer's "Repeat mode" select fits a 400 px window (light and dark); it used to end at 428 px. */
  for (const scheme of ["light", "dark"]) {
    await T("W9D-11", async ({ ev, ok, wait }) => {
      const id = await ev(() => createTask({ title: "Rep layout", status: "next", due: today(), recurrence: { freq: "day", interval: 1, strategy: "strict", ends: { type: "never" } } }).id);
      await ev(id => openDrawer(id), id); await wait(400);
      const m = await ev(() => { const s = document.querySelector('#drawer select[data-act-change="w9d-rmode"]'); const b = s && s.getBoundingClientRect(); const d = document.querySelector("#drawer"); return { sw: document.documentElement.scrollWidth, vw: innerWidth, sel: b ? [Math.round(b.left), Math.round(b.right)] : null, dsw: d ? d.scrollWidth - d.clientWidth : null }; });
      ok(m.sel && m.sel[0] >= 0 && m.sel[1] <= m.vw && m.sw <= m.vw && m.dsw <= 0, `${scheme}: the repeat mode select stays inside the 400 px window: ${J(m)}`);
    }, { width: 400, ctx: { colorScheme: scheme } });
  }

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
