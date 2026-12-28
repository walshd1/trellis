/* Smoke test for the second Mindwtr parity pass: Trash retention + multi-select, quick-add Enter keys, bulk dates,
   saved-filter list toolbar, swipe actions + row actions button, phone tab slot, sync encryption (UI + file sync),
   Emacs preset, s-chord undo, History completion grouping, Focus-only folding, Add to checklist, reference archive filter.
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); the swipe actions need CDP touch input, so only Chromium
   checks them (other engines print a "skip - parity2 swipe actions: needs Chromium" line).
   Run: node test/parity2.smoke.js */
const path = require("path");
const { browserType, isChromium, skipChromiumOnly, until, settle } = require("./browser-lib.js");
const url = "file://" + path.resolve(__dirname, "../index.html");
const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };

(async () => {
  const b = await browserType.launch();
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(url + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 120) => p.waitForTimeout(ms);
  await ev(() => ACT.examples()); await settle(p);
  await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });

  /* ---------- Trash: 90-day default, migration, multi-select ---------- */
  ok(await ev(() => S.settings.trashDays === 90 && Engine.trashDaysLeft(Date.now(), new Date(), {}) === 90), "Trash keeps items 90 days by default");
  ok(await ev(() => { const keep = S.settings.trashDays; S.settings.trashDays = 30; migrateDefaults({ trashDays: 30 }); const a = S.settings.trashDays; S.settings.trashDays = 30; migrateDefaults({ trashDays: 30, trashDaysSet: true }); const b2 = S.settings.trashDays; S.settings.trashDays = 30; migrateDefaults({ trashDays: 30, defaultsRev: 1 }); const c = S.settings.trashDays; S.settings.trashDays = keep; return a === 90 && b2 === 30 && c === 30; }), "migration moves an unchanged 30 to 90, never an explicit choice, and runs once");
  const ids = await ev(() => { const a = createTask({ title: "Trash me A", status: "next" }); const b2 = createTask({ title: "Trash me B", status: "next" }); const c = createTask({ title: "Trash me C", status: "next" }); [a, b2, c].forEach(t => trashTask(t.id, { silent: true })); return [a.id, b2.id, c.id]; });
  await ev(() => go("trash")); await settle(p);
  ok(await p.locator('#viewBody [data-act="trash-selall"]').count() === 1, "Trash has Select all");
  await p.click(`#viewBody input.pick[data-id="${ids[0]}"]`); await settle(p);
  await p.click(`#viewBody input.pick[data-id="${ids[1]}"]`); await settle(p);
  ok(await p.locator('#bulkbar [data-act="trash-bulk-restore"]').count() === 1 && await p.locator('#bulkbar [data-act="bulk-done"]').count() === 0, "Trash selection shows Restore / Delete, not the live bulk bar");
  await p.click('#bulkbar [data-act="trash-bulk-restore"]'); await settle(p);
  ok(await ev(i => !S.tasks[i[0]].deletedAt && !S.tasks[i[1]].deletedAt && !!S.tasks[i[2]].deletedAt, ids), "Restore selected restores only the selection");
  await p.click('#viewBody [data-act="trash-selall"]'); await settle(p);
  ok(await ev(() => S.sel.size) >= 1, "Select all selects every trashed task");
  await p.click('#bulkbar [data-act="trash-bulk-purge"]'); await settle(p);
  ok(await ev(i => !!S.tasks[i[2]], ids), "Delete selected asks for confirmation first");
  await p.click('#bulkbar [data-act="trash-bulk-purge"]'); await settle(p);
  ok(await ev(i => !S.tasks[i[2]] && S.sel.size === 0, ids), "Delete selected purges after confirming");
  await ev(() => { const t = createTask({ title: "Sel leak", status: "next" }); trashTask(t.id, { silent: true }); S.sel.add(t.id); go("inbox"); }); await settle(p);
  ok(await ev(() => S.sel.size === 0), "leaving the Trash clears its selection");

  /* ---------- Quick add: Enter / Shift+Enter / Ctrl+Enter ---------- */
  await ev(() => go("inbox")); await settle(p);
  const before = await ev(() => Object.keys(S.tasks).length);
  await p.fill("#qa", "Shift enter keeps going"); await p.press("#qa", "Shift+Enter"); await settle(p);
  ok(await ev(() => all().some(t => t.title === "Shift enter keeps going")) && await ev(() => document.activeElement.id === "qa" && $("#qa").value === ""), "Shift+Enter saves and keeps the field open");
  await p.fill("#qa", "Open me after save"); await p.press("#qa", "Control+Enter");
  ok(await until(p, () => { const t = all().find(x => x.title === "Open me after save"); return t && S.openId === t.id; }), "Ctrl+Enter saves and opens the editor");
  await ev(() => closeDrawer());
  await ev(() => { const q = $("#qa"); q.value = "line one\nline two"; q.focus(); q.setSelectionRange(q.value.length, q.value.length); });
  await p.press("#qa", "Shift+Enter"); await settle(p);
  ok(await ev(() => $("#qa").value.split("\n").length === 3), "Shift+Enter adds a line once the text already has several lines");
  await p.press("#qa", "Enter");
  ok(await until(p, b0 => Object.keys(S.tasks).length === b0 + 4, before), "Enter on a multi-line text adds one task per line");
  await ev(() => { const st = S.ui.qaCap || (S.ui.qaCap = {}); st.star = false; st.dest = "inbox"; });
  await p.fill("#qa", "Keep destination"); await p.press("#qa", "Shift+Enter"); await settle(p);
  ok(await ev(() => S.ui.qaCap.dest === "inbox"), "Shift+Enter keeps the chosen destination for the next task");
  await ev(() => { S.ui.qaCap.dest = ""; render(); });

  /* ---------- Bulk organize dates ---------- */
  await ev(() => go("next")); await settle(p);
  const bulkIds = await ev(() => all().filter(t => t.status === "next").slice(0, 2).map(t => t.id));
  await ev(i => { i.forEach(id => S.sel.add(id)); render(); }, bulkIds); await settle(p);
  ok(await p.locator('#bulkbar [data-act-change="bulk-dates"]').count() === 1, "bulk bar has a Dates menu");
  await p.selectOption('#bulkbar [data-act-change="bulk-dates"]', "due:tomorrow");
  ok(await until(p, i => i.every(id => dateOf(S.tasks[id].due) === addDays(today(), 1)), bulkIds), "Dates → Due tomorrow sets every selected task");
  await p.selectOption('#bulkbar [data-act-change="bulk-dates"]', "reviewAt:pick"); await settle(p);
  await p.fill('[data-form="bulk-date"] input[name="d"]', "2027-01-05"); await p.click('[data-form="bulk-date"] button.primary');
  ok(await until(p, i => i.every(id => S.tasks[id].reviewAt === "2027-01-05"), bulkIds), "Pick a date sets the review date");
  await p.selectOption('#bulkbar [data-act-change="bulk-dates"]', "due:clear"); await settle(p);
  ok(await ev(i => i.every(id => !S.tasks[id].due), bulkIds), "Clear removes the due date");
  await ev(() => { S.settings.somedaySections = (S.settings.somedaySections || []).concat([{ id: "sdx", name: "Travel ideas" }]); saveSettings(); render(); }); await settle(p);
  ok(await p.locator('#bulkbar [data-act-change="bulk-project"] option[value="sd:sdx"]').count() === 1, "bulk move lists Someday sections");
  await ev(() => { S.sel.clear(); render(); });

  /* ---------- Saved filter: shared list toolbar ---------- */
  await ev(() => go("filter-f-low")); await settle(p);
  ok(await p.locator('#viewHead [data-act-change="ltb-sort"]').count() === 1, "saved filter page has the list toolbar");
  await p.selectOption('#viewHead [data-act-change="ltb-group"]', "context");
  ok(await until(p, () => JSON.parse(localStorage.getItem("trellis-layout-v1"))["group:filter-f-low"] === "context"), "saved filter remembers its grouping");
  await p.selectOption('#viewHead [data-act-change="ltb-group"]', "default"); await settle(p);

  /* ---------- History: completion-date grouping ---------- */
  await ev(() => { const t = createTask({ title: "Done today x", status: "next" }); completeTask(t.id); go("history"); }); await settle(p);
  ok(await p.locator("#viewBody .group-h", { hasText: "Today" }).count() >= 1, "Done groups by completion date (Today …)");
  ok(await p.locator('#viewHead [data-act-change="ltb-group"]').count() === 1, "History has the list toolbar");

  /* ---------- Focus only folds the other sections with counts ---------- */
  await ev(() => go("focus")); await settle(p);
  await p.click('#viewHead [data-act="focus-only"]'); await settle(p);
  ok(await p.locator("#viewBody .group-h.fo-fold").count() >= 2 && await p.locator("#viewBody .group-h.fo-fold .n").count() >= 2, "Focus only folds sections to headings with counts");
  await p.click('#viewHead [data-act="focus-only"]'); await settle(p);

  /* ---------- Context menu: Dates panel, Add to checklist ---------- */
  await ev(() => go("inbox")); await settle(p);
  const inboxId = await ev(() => createTask({ title: "Checklist candidate", status: "inbox" }).id); await settle(p);
  const targetId = await ev(() => createTask({ title: "Target with steps", status: "next" }).id); await settle(p);
  await ev(i => Interact.openMenu(i, 200, 200), inboxId); await settle(p);
  ok(await p.locator('#ctxMenu [data-cm="to-checklist"]').count() === 1 && await p.locator('#ctxMenu [data-cm="panel"][data-v="dates"]').count() === 1, "task menu has Dates and (for Inbox items) Add to checklist");
  await p.click('#ctxMenu [data-cm="to-checklist"]'); await settle(p);
  await p.fill("#clSearch", "Target with"); await settle(p);
  await p.click(`.cl-pick[data-id="${targetId}"]`); await settle(p);
  ok(await ev(a => S.tasks[a[0]].deletedAt && S.tasks[a[1]].steps.some(s => s.text === "Checklist candidate" && !s.done), [inboxId, targetId]), "Add to checklist: step added, Inbox item trashed");
  await ev(() => S.lastUndo && S.lastUndo()); await settle(p);
  ok(await ev(a => !S.tasks[a[0]].deletedAt && !S.tasks[a[1]].steps.some(s => s.text === "Checklist candidate"), [inboxId, targetId]), "Undo puts both back");
  await ev(i => Interact.openMenu(i, 200, 200, "dates"), targetId); await settle(p);
  await p.click(`#ctxMenu [data-cm="date"][data-v="start:${await ev(() => today())}"]`);
  ok(await until(p, i => dateOf(S.tasks[i].start) === today(), targetId), "Dates panel sets a start date");
  await ev(i => { updateTask(i, { start: today() + "T10:00", end: today() + "T11:00" }); Interact.openMenu(i, 200, 200, "dates"); }, targetId); await settle(p);
  await p.click('#ctxMenu [data-cm="unschedule"]'); await settle(p);
  ok(await ev(i => !S.tasks[i].start && !S.tasks[i].end, targetId), "Remove from calendar clears the scheduled block");

  /* ---------- Row actions button (accessible alternative to swipe) ---------- */
  await ev(() => go("next")); await settle(p);
  const rowBtn = p.locator("#viewBody .row[data-id] .row-acts").first();
  ok(await rowBtn.count() === 1 && /Actions for/.test(await rowBtn.getAttribute("aria-label")), "each row has a labelled Actions button");
  await rowBtn.focus(); await p.keyboard.press("Enter"); await settle(p);
  ok(await ev(() => !document.getElementById("ctxMenu").hidden), "the Actions button opens the task menu");
  await p.keyboard.press("Escape"); await settle(p);

  /* ---------- Keyboard: s-chord undo toast, Emacs preset, help sheet ---------- */
  await ev(() => { S.kb = 0; render(); }); await settle(p);
  const kbId = await ev(() => document.querySelectorAll("#viewBody .row[data-id]")[0].dataset.id);
  await ev(() => { document.activeElement && document.activeElement.blur(); S.kb = 0; kbMove(0); }); await settle(p);
  await p.keyboard.press("s"); await p.keyboard.press("w");
  ok(await until(p, i => S.tasks[i].status === "waiting" && typeof S.lastUndo === "function", kbId), "s w sets Waiting with an undo");
  await ev(() => { S.lastUndo(); S.lastUndo = null; });
  ok(await until(p, i => S.tasks[i].status === "next", kbId), "undo restores the status");
  await ev(() => { S.settings.keyPreset = "emacs"; saveSettings(); go("next"); }); await settle(p);
  await ev(() => { document.activeElement && document.activeElement.blur(); S.kb = -1; }); await p.keyboard.press("Alt+n"); await settle(p);
  ok(await ev(() => S.kb === 0 && document.querySelector("#viewBody .row.kb")), "Emacs M-n moves the selection");
  const ekId = await ev(() => document.querySelector("#viewBody .row.kb").dataset.id);
  await p.keyboard.press("Control+d");
  ok(await until(p, i => isDoneStatus(S.tasks[i]), ekId), "Emacs C-d marks done");
  await ev(i => reopenTask(i), ekId);
  await p.keyboard.press("Control+c"); await p.keyboard.press("i");
  ok(await until(p, () => S.route === "inbox"), "Emacs C-c i goes to the Inbox");
  await ev(() => helpModal()); await settle(p);
  ok(await p.locator("#modalWrap .help-h").count() === 1 && await p.locator("#modalWrap", { hasText: "Emacs preset" }).count() === 1, "help sheet shows the Emacs keys and the quick-add table");
  await ev(() => { closeModal(); S.settings.keyPreset = "standard"; saveSettings(); });
  await ev(() => helpModal()); await settle(p);
  ok(await p.locator("#modalWrap", { hasText: "Ctrl/Cmd+Enter" }).count() === 1, "standard help lists the quick-add keys");
  await ev(() => closeModal());

  /* ---------- Settings: time estimates toggle, timer switches, Emacs option, tab slot ---------- */
  await ev(() => { S.settings.estimates = false; saveSettings(); });
  ok(await ev(() => parseQuick("Write memo /estimate:30m").estimate === undefined && parseQuick("Write memo ~30m").estimate === undefined), "estimates off ignores the estimate token");
  await ev(() => { S.settings.estimates = true; saveSettings(); });
  await ev(() => go("settings/keyboard")); await settle(p);
  ok(await p.locator('select[data-k="keyPreset"] option[value="emacs"]').count() === 1, "Emacs is a keyboard preset option");

  /* ---------- Project references include tag-matched Reference items; project colour can follow the area ---------- */
  const pid = await ev(() => { const pr = createProject({ name: "Trip planning" }); pr.tags = ["travel"]; saveProject(pr); createTask({ title: "Passport checklist note", status: "reference", tags: ["travel"] }); return pr.id; });
  await ev(i => go("project-" + i), pid); await settle(p);
  ok(await p.locator("#viewBody .pj-refs .row-title", { hasText: "Passport checklist note" }).count() === 1, "project References include Reference items sharing a project tag");
  await ev(() => ACT["edit-project"]({ dataset: { id: S.route.slice(8) } }, {}, {})); await settle(p);
  ok(await p.locator('#modalWrap input[name="color"][value="__area"]').count() === 1, "project colour offers Use the area's colour");
  await ev(() => closeModal());

  /* ---------- Reference: include archived projects ---------- */
  await ev(() => { const pr = createProject({ name: "Old proj" }); createTask({ title: "Archived ref note", status: "reference", projectId: pr.id }); pr.status = "archived"; saveProject(pr); go("reference"); }); await settle(p);
  ok(await p.locator("#viewBody .row-title", { hasText: "Archived ref note" }).count() === 0, "reference hides archived projects' items by default");
  await p.check('[data-act-change="ref-archived"]'); await settle(p);
  ok(await p.locator("#viewBody .row-title", { hasText: "Archived ref note" }).count() === 1, "Include archived projects shows them");

  /* ---------- Sync encryption: UI states and an encrypted memory-folder round trip ---------- */
  const enc = await ev(async () => {
    const tr = TrellisSync.MemoryTransport();
    registerSyncProvider({ id: "mem-test", label: "Memory", kind: "files", available: () => true, sync: (local, ctx) => TrellisSync.runFileSync({ transport: tr, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }) });
    TrellisStorage.meta.patch("sync", { provider: "mem-test" });
    await SyncEnc.enable("correct horse battery", { remember: false });
    await syncNow("mem-test");
    const files = await tr.list(); const raw = await tr.read(files[0].id);
    const sealed = JSON.parse(raw).format === "trellis-sync-enc" && !raw.includes("Trash me") && !raw.includes("Checklist candidate");
    const metaHasPass = JSON.stringify(TrellisStorage.meta.all()).includes("correct horse");
    SyncEnc.lock();
    let locked = null; try { await syncNow("mem-test"); } catch (e) { locked = e.code; }
    let wrong = null; try { await SyncEnc.withPassphrase("wrong passphrase!", () => syncNow("mem-test")); } catch (e) { wrong = e.code; }
    let good = false; try { await SyncEnc.withPassphrase("correct horse battery", () => syncNow("mem-test")); good = true; } catch (e) { good = e.code; }
    return { sealed, metaHasPass, locked, wrong, good, state: SyncEnc.state() };
  });
  ok(enc.sealed, "encrypted sync writes only a trellis-sync-enc envelope");
  ok(!enc.metaHasPass, "the passphrase is never stored on the device");
  ok(enc.locked === "needs_passphrase", "a locked device asks for the passphrase instead of syncing");
  ok(enc.wrong === "bad_passphrase", "a wrong passphrase is reported clearly");
  ok(enc.good === true && enc.state.unlocked, "the right passphrase unlocks and syncs");
  await ev(() => go("settings/sync")); await settle(p);
  ok(await p.locator("#pxEnc").count() === 1 && await p.locator('#pxEnc [data-act="px-enc-off"]').count() === 1, "Settings → Sync shows the Encryption panel");
  ok(await p.locator('#pxEnc [data-act-change="px-enc-remember"]').count() === 1, "Remember on this device is offered");
  await p.check('#pxEnc [data-act-change="px-enc-remember"]'); await settle(p);
  ok(await ev(() => !!TrellisStorage.meta.get("syncEncKeys", null)), "Remember stores the derived key, not the passphrase");
  await p.click('#pxEnc [data-act="px-enc-off"]'); await settle(p); await p.click('#pxEnc [data-act="px-enc-off"]'); await settle(p);
  ok(await ev(async () => { const st = SyncEnc.state(); return !st.on && !TrellisStorage.meta.get("syncEncKeys", null); }), "Turn off encryption (confirmed) clears the key");
  await ev(() => go("settings/sync")); await settle(p);
  ok(await p.locator('#pxEnc form[data-form="px-enc-on"]').count() === 1, "with encryption off, the panel offers to turn it on");
  await ev(() => go("settings/about")); await settle(p);
  ok(await p.locator('[data-act="px-diag"]').count() === 1, "About offers Copy diagnostics");
  ok(await ev(() => !/correct horse|Checklist candidate/.test(pxDiagnostics())), "diagnostics contain no task text or secrets");

  /* ---------- Phone: tab slot setting and swipe actions ---------- */
  const m = await b.newPage({ viewport: { width: 400, height: 820 }, hasTouch: true });
  m.on("pageerror", e => errs.push(e.message));
  await m.goto(url + "#next"); await m.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await m.evaluate(() => ACT.examples()); await m.waitForTimeout(300);
  await m.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
  ok(await m.locator('#tabbar [data-route="review-home"]').count() === 1, "fourth tab is Review by default");
  await m.evaluate(() => go("settings/appearance")); await m.waitForTimeout(150);
  await m.selectOption('[data-act-change="tab-slot"]', "projects"); await m.waitForTimeout(150);
  ok(await m.locator('#tabbar [data-route="projects"]').count() === 1 && await m.locator('#tabbar [data-route="review-home"]').count() === 0, "the fourth tab can be changed to Projects");
  await m.evaluate(() => go("next")); await m.waitForTimeout(200);
  if (isChromium) { // a finger swipe needs CDP touch input (Input.dispatchTouchEvent): Playwright's tap is one touch
    const row = m.locator("#viewBody .row[data-id]").first(); const rid = await row.getAttribute("data-id");
    const box = await row.boundingBox();
    const swipe = async (dx) => {
      const cdp = await m.context().newCDPSession(m);
      const y = box.y + box.height / 2, x0 = box.x + box.width / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
      for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + dx * i / 6, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await m.waitForTimeout(150);
    };
    await swipe(150);
    ok(await m.locator(".swipe-tray [data-sw-act='done']").count() === 1 && await m.locator(".swipe-tray [data-sw-act='focus']").count() === 1, "swipe right reveals Done and Focus");
    await m.click(".swipe-tray [data-sw-act='done']"); await m.waitForTimeout(150);
    ok(await m.evaluate(i => isDoneStatus(S.tasks[i]), rid), "tapping Done completes the task");
    const row2 = m.locator("#viewBody .row[data-id]").first(); const rid2 = await row2.getAttribute("data-id");
    Object.assign(box, await row2.boundingBox());
    await swipe(-150);
    ok(await m.locator(".swipe-tray [data-sw-act='organize']").count() === 1 && await m.locator(".swipe-tray [data-sw-act='dates']").count() === 1 && await m.locator(".swipe-tray [data-sw-act='delete']").count() === 1, "swipe left reveals Organize, Dates and Delete");
    await m.click(".swipe-tray [data-sw-act='dates']"); await m.waitForTimeout(150);
    ok(await m.evaluate(() => !document.getElementById("ctxMenu").hidden && !!document.querySelector('#ctxMenu [data-cm="date"]')), "Dates opens the dates menu");
    await m.evaluate(() => Interact.closeMenu());
    ok(await m.evaluate(i => !S.tasks[i].deletedAt, rid2), "swiping alone changes nothing");
  } else skipChromiumOnly("parity2 swipe actions", "CDP touch input: swipe right / left trays");
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no horizontal page scroll at 400px");

  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close();
  console.log(`parity2 smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
