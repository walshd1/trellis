/* Round 10 package "presets": tool preset defaults and small gaps (FULL-SUPERPROD, FULL-VIKUNJA, FULL-MSTODO, FULL-PLANE,
   FULL-ANYTYPE), ids R10P-xx. Real mouse and keyboard for the main action of each check where the page has one.
   R10P-01 To Do look / keys / preset: completion sound and confirm before deleting; R10P-02 Super Productivity preset and look
   (close warning, deleted tasks in search, shared text literally, Inbox as a project); R10P-03 Vikunja (trash 30 days,
   filters with empty values, pasted lines at once, Inbox as a project); R10P-04 the close warning (SP-FD08); R10P-05 focus
   sound without a timer (SP-F07); R10P-06 deleted tasks in search (SP-A22); R10P-07 shared text literally (SP-C23);
   R10P-08 pasted lines at once (VK-Q11); R10P-09 new saved filter's empty-value box (VK-F06); R10P-10 Vikunja f key opens
   the file picker (VK-T13); R10P-11 AI "Make changes" takes Urgent (Plane bug 5) and the share chooser label (bug 4);
   R10P-12 Your work charts and a member's page (Plane 99); R10P-13 line and table dashboard widgets (Plane 91);
   R10P-14 CSV collection opens on its grid (Anytype bug 3); R10P-15 featured property edited in place (Anytype 131).
   Tray tooltip timer (SP-X03): test/w13-native.test.js W13N-03c. Visitor comment confirmation (Plane bug 3): server/test/publish.test.js.
   Run: node app/test/r10-presets.smoke.js   (ONLY=R10P-04 runs one). */
"use strict";
const { harness } = require("./docs-lib");
const H = harness("r10-presets.smoke.js");
const { lazyIdle, until } = require("./wait-lib"); // R10P-14
const { T } = H;
const loadPresets = ev => ev(() => lzJS("settings/choices").then(() => lzJS("io/settings-file")).then(() => lzJS("settings/presets")));
const planKeys = (ev, id) => ev(id => Presets.plan(id).map(c => c.key + "=" + JSON.stringify(c.to)), id);

H.run(async () => {
  await T("R10P-01", async ({ p, ev, ok, wait, go }) => {
    await loadPresets(ev);
    const pk = await planKeys(ev, "mstodo");
    ok(pk.includes("completeSound=true") && pk.includes("confirmDelete=true"), "the Microsoft To Do preset turns on the completion sound and confirm before deleting: " + pk.join(" "));
    await go("settings/appearance"); await p.waitForSelector('#viewBody input[name="lfMode"][value="mstodo"]', { timeout: 10000 });
    await p.click('#viewBody input[name="lfMode"][value="mstodo"]'); await wait(400);
    const txt = await ev(() => (document.querySelector("#viewBody .lf-offer") || {}).textContent || "");
    ok(/completion sound/.test(txt) && /confirm before deleting/.test(txt), "picking the To Do look offers both: " + txt.slice(0, 160));
    await p.click('#viewBody .lf-offer [data-act="lf-offer"][data-v="beh"]'); await wait(600);
    ok(await ev(() => S.settings.completeSound === true && S.settings.confirmDelete === true), "Defaults only switches both on");
    ok(await ev(() => S.settings.keyPreset !== "mstodo"), "…and leaves the keys as they were");
    ok(await ev(() => Choices.offerKeys("mstodo").length === 0), "the To Do key preset has nothing left to offer");
    await ev(() => { delete S.settings.completeSound; delete S.settings.confirmDelete; saveSettings(); });
    ok(await ev(() => Choices.offerKeys("mstodo").map(x => x.id).sort().join() === "C28,C76"), "the To Do key preset offers both too");
    ok(await ev(() => !S.settings.completeSound && Choices.get("C76") === false && Choices.get("C28") === false), "elsewhere both stay off (Trellis defaults)");
  });

  await T("R10P-02", async ({ p, ev, ok, wait, go }) => {
    await loadPresets(ev);
    const pk = await planKeys(ev, "superprod");
    ok(["warnUnfinishedDay=true", "searchTrash=true", "shareLiteral=true"].every(k => pk.includes(k)), "the Super Productivity preset: close warning, deleted tasks in search, shared text literally: " + pk.join(" "));
    await go("settings/choices"); await p.waitForSelector('.pst-card [data-act="pst-preview"][data-v="superprod"]', { timeout: 10000 });
    await p.click('.pst-card [data-act="pst-preview"][data-v="superprod"]'); await p.waitForSelector('#modalWrap [data-act="pst-apply"]');
    await p.click('#modalWrap [data-act="pst-apply"]');
    await p.waitForSelector('#modalWrap [data-act="ibx-go"]', { timeout: 5000 });
    ok(true, "after applying, it offers the Inbox as a project (SP-T11)");
    await p.click('#modalWrap [data-act="ibx-go"]'); await wait(400);
    ok(await ev(() => !!Engine.liveInbox(Store.all("projects"), wsActive())), "accepting makes the Inbox a project");
    ok(await ev(() => S.settings.warnUnfinishedDay === true && S.settings.searchTrash === true && S.settings.shareLiteral === true), "the three switches are on");
    // the look alone offers the warning and the Inbox mode too
    await ev(() => { delete S.settings.warnUnfinishedDay; saveSettings(); });
    await go("settings/appearance"); await p.click('#viewBody input[name="lfMode"][value="trellis"]'); await wait(200); await p.click('#viewBody input[name="lfMode"][value="superprod"]'); await wait(400);
    ok(/warning before closing/.test(await ev(() => (document.querySelector("#viewBody .lf-offer") || {}).textContent || "")), "the Super Productivity look offers the close warning");
  });

  await T("R10P-03", async ({ p, ev, ok, wait, go }) => {
    await loadPresets(ev);
    const pk = await planKeys(ev, "vikunja");
    ok(["trashDays=30", "filterIncludeEmpty=true", "pasteLinesDirect=true"].every(k => pk.includes(k)), "the Vikunja preset: trash 30 days, filters with empty values, pasted lines at once: " + pk.join(" "));
    ok(!(await planKeys(ev, "plane")).some(k => /filterIncludeEmpty=true/.test(k)), "the Plane preset keeps empty values out");
    await go("settings/appearance"); await p.waitForSelector('#viewBody input[name="lfMode"][value="vikunja"]', { timeout: 10000 });
    await p.click('#viewBody input[name="lfMode"][value="vikunja"]'); await wait(400);
    const txt = await ev(() => (document.querySelector("#viewBody .lf-offer") || {}).textContent || "");
    ok(/30 days/.test(txt) && /without a value/.test(txt) && /pasted lines/.test(txt) && /Inbox as a project/.test(txt), "the Vikunja look offers them with the Inbox as a project (VK-P01): " + txt.slice(0, 200));
    await p.click('#viewBody .lf-offer [data-act="lf-offer"][data-v="beh"]');
    await p.waitForSelector('#modalWrap [data-act="ibx-go"]', { timeout: 5000 }); await p.click('#modalWrap [data-act="ibx-go"]'); await wait(400);
    ok(await ev(() => S.settings.trashDays === 30 && S.settings.filterIncludeEmpty === true && S.settings.pasteLinesDirect === true && !!Engine.liveInbox(Store.all("projects"), wsActive())), "Defaults only applies them and the Inbox becomes a project");
  });

  await T("R10P-04", async ({ ev, ok }) => {
    const ask = () => ev(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    await ev(() => { const t = createTask({ title: "Tracked today", status: "next" }); updateTask(t.id, { tsd: { [spDay()]: 3600 } }); });
    ok(!(await ask()), "off by default: no warning");
    await ev(() => { S.settings.warnUnfinishedDay = true; saveSettings(); });
    ok(await ask(), "on, time tracked today and Finish day not saved: the browser asks before closing (SP-FD08)");
    await ev(() => { spMetrics().finished = true; saveSettings(); });
    ok(!(await ask()), "once Finish day is saved: no warning");
    await ev(() => { delete S.settings.metrics; Object.values(S.tasks).forEach(t => purgeTask(t.id)); saveSettings(); });
    ok(!(await ask()), "nothing tracked today: no warning");
  });

  await T("R10P-05", async ({ p, ev, ok, wait, go }) => {
    await go("focus");
    ok(await ev(() => !document.querySelector('#viewBody select[data-k="kind"]') && !!document.querySelector('#viewBody [data-act="vx-snd-open"]')), "no task in focus and no timer: a Focus sound button, not the whole card");
    await p.click('#viewBody [data-act="vx-snd-open"]'); await wait(300);
    ok(await ev(() => document.activeElement && document.activeElement.matches('select[data-k="kind"]')), "it opens the sound controls (focused) without a timer (SP-F07)");
    await p.selectOption('#viewBody select[data-k="kind"]', "rain"); await p.click('#viewBody [data-act="vx-snd-play"]'); await wait(200);
    ok(await ev(() => VX.sound) === "rain", "Play now plays it");
    await p.click('#viewBody [data-act="vx-snd-play"]'); await wait(200);
    await ev(() => { S.ui.vxSndOpen = false; S.settings.lookFeel = "superprod"; render(); }); await wait(300);
    ok(await ev(() => !!document.querySelector('#viewBody select[data-k="kind"]')), "the Super Productivity look shows the card at once");
  });

  await T("R10P-06", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => { const t = createTask({ title: "Zebra crossing", status: "next" }); trashTask(t.id); return t.id; });
    const search = async q => { await p.fill("#search", q); await p.keyboard.press("Enter"); await wait(400); };
    await search("zebra");
    ok(await ev(() => !document.querySelector("#viewBody .search-trash")), "off: trashed tasks stay out of search");
    await ev(() => { S.settings.searchTrash = true; saveSettings(); render(); }); await wait(300);
    ok(await ev(() => /Zebra crossing/.test((document.querySelector("#viewBody .search-trash") || {}).textContent || "")), "on: the trashed match shows under In the Trash (SP-A22)");
    await p.click('#viewBody .search-trash [data-act="trash-restore"]'); await wait(300);
    ok(await ev(id => !S.tasks[id].deletedAt, id), "Restore brings it back");
  });

  await T("R10P-07", async ({ ev, ok }) => {
    // adding from a link needs a paired link provider (js/core/link-providers.js): pair one that adds silently
    const tok = await ev(async () => { await lzJS("core/link-providers"); return (await LinkProviders.pair("Test", { mode: "silent" })).token; });
    const add = txt => ev(async ([t, k]) => { trellisOpenLink("trellis://add?text=" + encodeURIComponent(t) + "&token=" + k); await FixesUI.lastLink; const x = Object.values(S.tasks).find(y => y.title.startsWith(t.split(" ")[0])); return x && { title: x.title, tags: x.tags || [] }; }, [txt, tok]);
    const a = await add("Parsed tomorrow #reading");
    ok(a && a.title === "Parsed" && a.tags.includes("reading"), "off: a shared title goes through quick-add syntax: " + JSON.stringify(a));
    await ev(() => { S.settings.shareLiteral = true; saveSettings(); });
    const b = await add("Literal tomorrow #reading");
    ok(b && b.title === "Literal tomorrow #reading" && !b.tags.length, "on: stored literally (SP-C23): " + JSON.stringify(b));
    ok(await ev(() => { const t = quickAdd("Typed tomorrow #x"); return t.title === "Typed" && t.tags.includes("x"); }), "typing in quick add still parses");
  });

  await T("R10P-08", async ({ p, ev, ok, wait, go }) => {
    await go("inbox");
    const paste = () => ev(() => { const qa = document.querySelector("#qa"); qa.focus(); const dt = new DataTransfer(); dt.setData("text/plain", "First line\nSecond line\nThird line"); qa.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await paste(); await wait(300);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-act="w9u-paste"]')), "off: pasting lines asks first");
    await p.keyboard.press("Escape"); await ev(() => closeModal()); await ev(() => { S.settings.pasteLinesDirect = true; saveSettings(); });
    await paste(); await wait(400);
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="w9u-paste"]') && ["First line", "Second line", "Third line"].every(t => Object.values(S.tasks).some(x => x.title === t))), "on: one task per line, at once (VK-Q11)");
  });

  await T("R10P-09", async ({ p, ev, ok, wait }) => {
    const box = async () => { await ev(() => ACT["new-filter"]()); await wait(400); return ev(() => { const b = document.querySelector("#modalWrap [data-pj-fq-nulls]"); return b ? b.checked : null; }); };
    const off = await box();
    ok(off === false, "a new saved filter starts with the box off (Trellis, Plane)");
    await ev(() => { closeModal(); S.settings.filterIncludeEmpty = true; saveSettings(); });
    ok(await box() === true, "with the Vikunja default it starts on (VK-F06)");
  });

  await T("R10P-10", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { S.settings.keyPreset = "vikunja"; saveSettings(); }); await go("next");
    const id = await ev(() => createTask({ title: "Attach here", status: "next" }).id); await wait(200);
    await ev(id => openDrawer(id), id); await wait(300); await ev(() => document.activeElement && document.activeElement.blur());
    const fc = p.waitForEvent("filechooser", { timeout: 3000 }).catch(() => null);
    await p.keyboard.press("f");
    ok(!!(await fc), "Vikunja keys: f opens the file picker on the open task (VK-T13)");
  });

  await T("R10P-11", async ({ ev, ok }) => {
    await ev(() => lzJS("core/html-tag").then(() => lzJS("ai/ai-build"))); // as js/ai/chat.js loads it: the html tag first
    const r = await ev(() => { const t = createTask({ title: "Ship it", status: "next" }); return AIB.norm([{ do: "update_task", id: t.id, priority: 4 }, { do: "create_task", title: "Hot fix", priority: "urgent" }, { do: "create_task", title: "Odd", priority: 9 }]).ops.map(o => o.f.priority); });
    ok(r[0] === 4 && r[1] === 4 && r[2] === undefined, "AI Make changes takes Urgent as 4 or the word, and drops a value off the scale: " + JSON.stringify(r));
    ok(await ev(() => L("dx.pub.shareView") === "This view as a public page"), "the share chooser no longer says read-only table");
  });

  await T("R10P-12", async ({ p, ev, ok, wait, go }) => {
    await ev(() => Lazy.load("planehome"));
    await ev(() => {
      S.settings.myName = "Sam"; saveSettings();
      const mk = (title, who, f) => { const t = createTask({ title, status: "next" }); updateTask(t.id, Object.assign({ assignees: [who], assignee: who }, f || {})); return t; };
      mk("Mine urgent", "Sam", { priority: 4 }); mk("Mine low", "Sam", { priority: 1 }); mk("Done last week", "Sam", { status: "done", completedAt: Date.now() - 6 * 864e5 });
      mk("Ann's task", "Ann", { priority: 3 });
    });
    await go("your-work"); await p.waitForSelector("#viewBody .pld-charts", { timeout: 10000 });
    const t = await ev(() => document.querySelector("#viewBody .pld-charts").textContent);
    ok(/Open items by priority/.test(t) && /Urgent|P1/.test(t) && /Items by state/.test(t) && /12 weeks/.test(t), "charts: open items by priority, items by state, completions over 12 weeks (Plane 99)");
    const wk = await ev(() => document.querySelector("#viewBody .pld-wk svg").getAttribute("aria-label").split(": ").pop().split(", ").map(Number));
    ok(wk.length === 12 && wk.reduce((a, b) => a + b, 0) === 1 && wk[11] + wk[10] === 1, "the weekly chart counts the one completion, in a recent week: " + wk.join(","));
    await p.selectOption('#viewBody select[data-act-change="pld-who"]', "ann"); await wait(300);
    ok(await ev(() => /Ann/.test(document.querySelector("#viewBody .pld-name").textContent) && [...document.querySelectorAll("#viewBody .row .row-title")].map(x => x.textContent).join("|").includes("Ann's task")), "Work of: Ann opens the same page for her");
  });

  await T("R10P-13", async ({ p, ev, ok, wait, go }) => {
    await ev(() => Lazy.load("planehome"));
    const ids = await ev(() => {
      const f = { id: "flt1", name: "Hot", query: "priority >= 3" }; S.settings.filters = [f];
      const a = createTask({ title: "A", status: "next" }); updateTask(a.id, { priority: 4 }); const b = createTask({ title: "B", status: "next" }); updateTask(b.id, { priority: 3 }); toggleDone(b.id);
      const d = { id: "pldT", name: "Board", updatedAt: Date.now(), widgets: [{ id: "wl", kind: "dash", chart: "line", axis: "priority", src: "filter:flt1", w: 2, h: 2 }, { id: "wt", kind: "dash", chart: "table", axis: "priority", src: "filter:flt1", w: 2, h: 2 }] };
      S.settings.dashboards = [d]; saveSettings(); return d.id;
    });
    await go("dash-" + ids); await p.waitForSelector('#viewBody [data-pld-w="wl"]', { timeout: 10000 }); await wait(300);
    ok(await ev(() => document.querySelectorAll('#viewBody [data-pld-w="wl"] .plr-line polyline').length === 2), "a line widget: created and completed over time (Plane 91)");
    const rows = await ev(() => [...document.querySelectorAll('#viewBody [data-pld-w="wt"] .plr-tbl tbody tr')].map(r => r.textContent));
    ok(rows.length >= 1 && rows.some(r => /Urgent|P1/.test(r)), "a table widget bound to the saved filter, one row per value: " + rows.join(" | "));
    ok(await ev(() => [...document.querySelectorAll('#viewBody [data-act-change="plr-d-set"][data-k="chart"] option')].map(o => o.value).join() .includes("line,table")), "the chart picker offers Line and Table");
  });

  await T("R10P-14", async ({ p, ev, ok, wait, go }) => {
    // Settings → Data redraws as its lazy sections arrive: a file given to an input that a redraw then replaced was lost (the
    // dialog never came; 30 s timeout under load). Wait until no lazy file is loading, then for the dialog, then for the grid.
    await go("settings/data"); await p.waitForSelector('#viewBody input[data-act-change="iop-csv"]', { state: "attached", timeout: 10000 }); await lazyIdle(p);
    await p.setInputFiles('#viewBody input[data-act-change="iop-csv"]', { name: "Fruit.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Price\nApple,1.5\nBanana,2\n") });
    await p.waitForSelector('#modalWrap [data-act="iop-csv-go"]', { timeout: 10000 });
    await p.click('#modalWrap [data-act="iop-csv-go"]');
    await until(p, () => /^coll-/.test(S.route) && /1\.5/.test(document.querySelector("#viewBody").innerText));
    const txt = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/^coll-/.test(await ev(() => S.route)) && /Price/.test(txt) && /1\.5/.test(txt), "the new collection opens on its grid of imported columns (Anytype bug 3)");
  });

  await T("R10P-15", async ({ p, ev, ok, wait }) => {
    const ids = await ev(() => { const pr = OM.createProp({ name: "Budget", ptype: "number" }); const a = AFP.create({ title: "Brief", body: "x" }); OM.patchRec("pages", a.id, { lprops: [pr.id], featured: [pr.id] }); OM.setVal("pages", a.id, pr.id, 42); W9P.flush(); go("page-" + a.id); return { a: a.id, pr: pr.id }; });
    await p.waitForSelector("#viewBody .om-feat .om-featv", { timeout: 10000 });
    ok(await ev(() => /Budget\s*42/.test(document.querySelector("#viewBody .om-feat").textContent)), "the featured value shows under the title");
    await p.click("#viewBody .om-feat .om-featv"); await wait(200);
    ok(await ev(() => document.activeElement && document.activeElement.matches('.om-feat input[type="number"]')), "clicking it opens the property's editor in place (Anytype 131)");
    await p.fill(".om-feat input[type=number]", "77"); await p.keyboard.press("Tab"); await wait(500);
    ok(await ev(ids => (AFP.get(ids.a).cf || {})[ids.pr] === 77, ids), "the new value is saved on the object");
    ok(await ev(() => /Budget\s*77/.test(document.querySelector("#viewBody .om-feat").textContent)), "the line shows the new value");
  });
});
