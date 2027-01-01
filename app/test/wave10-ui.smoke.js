/* Wave-10 UI fixes (js/settings/settings-search.js, js/settings/date-display.js, js/core/save-safety.js, js/tasks/multi-select.js, js/tasks/inline-paste.js plus the table-toolbar fix in js/notes/editor.js). Test ids W10U-xx are cited in
   docs/benchmarks/FULL-*.md. Run: node app/test/wave10-ui.smoke.js [id-regex] */
"use strict";
const { onlyIds, bundled, browserType, grantClipboard, isChromium, firePaste } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const only = onlyIds();
let browser;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 860 }, colorScheme: o.dark ? "dark" : "light", locale: o.locale || "en-US", acceptDownloads: true, hasTouch: !!o.touch }); await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date(o.time || "2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W10U !== "undefined", null, { timeout: 20000 });
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  try { await fn({ p, ctx, ev, wait, ok, go, blur }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const toasts = h => h.ev(() => [...document.querySelectorAll("#toasts .toast")].map(t => t.textContent).join(" | "));
// Chromium: the real clipboard and Ctrl+V. Firefox / WebKit: the page cannot fill the system clipboard, so what Ctrl+V does
// with the text (browser-lib.js firePaste: the paste event, then the default insertion unless the app cancels it).
const paste = async (h, sel, text) => {
  if (isChromium) { await h.ev(t => navigator.clipboard.writeText(t), text); await h.p.focus(sel); await h.p.keyboard.press("Control+V"); }
  else { await h.p.focus(sel); await h.ev(firePaste, text); }
  await h.wait(250);
};

(async () => {
  browser = await browserType.launch();

  /* W10U-01 Mindwtr A24: a search box on the Settings pages finds a setting; Enter opens its page and highlights it */
  await T("W10U-01", async ({ p, ev, ok, go, wait }) => {
    await go("settings/general");
    const box = p.locator("#viewBody #w10u-ss-q"); ok(await box.count() === 1 && /search settings/i.test(await box.getAttribute("placeholder")), "Settings has a search box");
    const t0 = Date.now(); await box.type("Text size", { delay: 15 }); await p.waitForSelector("#w10u-ss-list .w10u-ss-item", { timeout: 15000 }).catch(() => {});
    const res = await ev(() => [...document.querySelectorAll("#w10u-ss-list .w10u-ss-item")].map(b => b.innerText.replace(/\s+/g, " ")));
    ok(res.length && /^Text size/.test(res[0]) && /Appearance/.test(res[0]), "first result is Text size under Appearance: " + JSON.stringify(res.slice(0, 3)) + " (" + (Date.now() - t0) + " ms)");
    await p.keyboard.press("Enter"); await wait(400);
    const r = await ev(() => { const h = document.querySelector("#viewBody [data-hl]"); return { route: S.route, hl: !!h, sel: !!(h && h.querySelector('select[data-act-change="afa-scale"]')), focus: document.activeElement && document.activeElement.dataset.actChange, q: (document.querySelector("#w10u-ss-q") || {}).value }; });
    ok(r.route === "settings/appearance" && r.hl && r.sel, "Enter opens Appearance and highlights the Text size row " + JSON.stringify(r));
    ok(r.focus === "afa-scale" && r.q === "", "the setting's control has focus and the search box is cleared");
    // arrows pick another result, words in any order, no match message
    await p.fill("#w10u-ss-q", "time default due"); await wait(200);
    ok(/Default due time/.test(await ev(() => (document.querySelector("#w10u-ss-list .w10u-ss-item") || {}).innerText || "")), "several words match a setting (Default due time)");
    await p.fill("#w10u-ss-q", "zzqqxx"); await wait(150);
    ok(/No settings match/.test(await p.textContent("#w10u-ss-list")), "no match says so");
    await p.fill("#w10u-ss-q", "density"); await wait(150); await p.keyboard.press("Enter"); await wait(400);
    ok(await ev(() => S.route === "settings/appearance" && !!document.querySelector('#viewBody [data-hl] select[data-act-change="px-density"]')), "density finds the list density setting");
  });

  /* W10U-02 Mindwtr A24: Ctrl+K lists settings; Enter jumps to the setting */
  /* W10U-01b: a settings section whose file arrives after the search index was built is found once it is in (it used to stay
     out of the index until the page was reloaded), and the open search shows it without another key. */
  await T("W10U-01b", async ({ p, ev, ok, go }) => {
    const src = bundled("js/settings/theme-files-ui.js"); let release = null; const held = new Promise(r => { release = r; });
    await p.route(u => u.pathname.endsWith("/" + src), async r => { await held; await r.continue(); });
    await go("settings/general"); const box = p.locator("#viewBody #w10u-ss-q");
    ok(await p.waitForFunction(() => W10U.buildIndex().length > 100, null, { timeout: 15000 }).then(() => true) && !(await ev(() => W10U.searchSettings("Text size", 5).some(x => /"Text size"/.test(JSON.stringify(x))))), "the index is built while the file is held back");
    await box.fill("Text size"); release();
    ok(await p.waitForFunction(() => /^Text size/.test((document.querySelector("#w10u-ss-list .w10u-ss-item") || {}).innerText || ""), null, { timeout: 15000 }).then(() => true, () => false), "the open search finds Text size once the file is in");
  });

  await T("W10U-02", async ({ p, ev, ok, wait, blur }) => {
    await blur(); await p.keyboard.press("Control+k"); await wait(250); await p.keyboard.type("Text size", { delay: 20 }); await p.waitForFunction(() => /Text size/.test((document.querySelector("#pl-pal-list .pl-pal-item.on") || {}).innerText || ""), null, { timeout: 15000 }).catch(() => {});
    const items = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.innerText.replace(/\s+/g, " ")));
    ok(items.some(x => /Text size/.test(x) && /Setting/.test(x)), "palette shows the Text size setting: " + JSON.stringify(items.slice(0, 4)));
    ok(await ev(() => /Text size/.test(document.querySelector("#pl-pal-list .pl-pal-item.on").innerText)), "it is the highlighted item");
    await p.keyboard.press("Enter"); await wait(500);
    ok(await ev(() => S.route === "settings/appearance" && !!document.querySelector('#viewBody [data-hl] select[data-act-change="afa-scale"]')), "Enter opens Appearance with Text size highlighted");
    await blur(); await p.keyboard.press("Control+k"); await wait(250);
    ok(!(await ev(() => document.querySelector("#pl-pal-list").innerText)).includes("Setting ·"), "settings are not listed while the palette box is empty");
  });

  /* W10U-03 Mindwtr A27: 12/24-hour time format independent of the language */
  await T("W10U-03", async ({ p, ev, ok, go, wait }) => {
    await go("settings/appearance");
    const sel = p.locator('#viewBody select[data-k="timeFormat"]'); ok(await sel.count() === 1, "Appearance has a Time format setting");
    const id = await ev(() => createTask({ title: "Timed call", status: "next", due: "2026-11-20T14:30" }).id);
    ok(await ev(() => /2:30\s?PM/.test(fmtTime("14:30"))), "en-US default follows the language (2:30 PM)");
    await sel.selectOption("24"); await wait(300);
    ok(await ev(() => S.settings.timeFormat === "24" && fmtTime("14:30") === "14:30" && /^0?9:05$/.test(fmtTime("09:05"))), "24-hour: fmtTime gives 14:30");
    await go("next"); const row = await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"]`).innerText, id);
    ok(/14:30/.test(row) && !/PM/.test(row), "the task row shows 14:30: " + row.replace(/\s+/g, " "));
    await ev(i => openDrawer(i), id); await wait(300);
    ok(/14:30/.test(await p.textContent("#drawer")) && !/2:30\s?PM/.test(await p.textContent("#drawer")), "the task panel shows 14:30");
    await ev(() => closeDrawer());
    ok(await ev(() => /14:30/.test(new Date(2026, 10, 20, 14, 30).toLocaleString()) && /14:30/.test(new Date(2026, 10, 20, 14, 30).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))), "other time displays (toLocaleString) follow it");
    await ev(() => { S.ui.calMode = "week"; S.ui.calDay = "2026-11-20"; }); await go("calendar");
    ok(!/\b\d{1,2}\s?(AM|PM)\b/.test(await p.textContent("#viewBody")), "calendar week view uses the 24-hour clock");
    await go("settings/appearance"); await p.selectOption('#viewBody select[data-k="timeFormat"]', "12"); await wait(300);
    await ev(() => { S.settings.language = "de"; saveSettings(); if (typeof I18n !== "undefined" && I18n.setLang) I18n.setLang("de"); }); await wait(200);
    ok(await ev(() => /2:30\s?PM/i.test(fmtTime("14:30"))), "12-hour also with a 24-hour language (German): " + await ev(() => fmtTime("14:30")));
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(300);
    ok(await ev(() => S.settings.timeFormat === "12"), "the choice survives a reload");
    ok(await ev(() => new Date(2026, 0, 1).toLocaleDateString(undefined, { month: "short", day: "numeric" }).indexOf(":") < 0), "dates without a time are unchanged");
  });

  /* W10U-04 Mindwtr A26: Show task age */
  await T("W10U-04", async ({ p, ev, ok, go, wait }) => {
    const ids = await ev(() => { const mk = (title, days, st) => { const t = createTask({ title, status: st || "next" }); t.createdAt = Date.now() - days * 864e5; saveTask(t); return t.id; }; return { old: mk("Old one", 40), mid: mk("Week one", 3), fresh: mk("Fresh one", 0), done: mk("Done one", 50, "done") }; });
    await go("next"); ok(!(await ev(() => document.querySelector("#viewBody .w10u-age"))), "off by default");
    await go("settings/appearance"); const sw = p.locator('#viewBody input[data-k="showTaskAge"]'); ok(await sw.count() === 1, "Appearance has Show task age");
    await sw.check(); await wait(250); await go("next");
    const age = i => ev(i => { const r = document.querySelector(`#viewBody .row[data-id="${i}"] .w10u-age`); return r ? r.textContent : null; }, i);
    ok(await age(ids.old) === "5 weeks old", "40-day-old task: " + await age(ids.old));
    ok(await age(ids.mid) === "3 days old", "3-day-old task: " + await age(ids.mid));
    ok(await age(ids.fresh) === null, "a task added today shows no age");
    await go("history"); ok(!(await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"] .w10u-age`), ids.done)), "done tasks show no age");
  });

  /* W10U-05 Mindwtr A31: a failed save raises a banner that stays, with Try again */
  await T("W10U-05", async ({ p, ev, ok, wait }) => {
    await ev(() => { window.__fail = true; const ls = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fail && /^trellis-tasks/.test(k)) throw new DOMException("quota", "QuotaExceededError"); return ls.apply(this, arguments); }; const op = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { if (window.__fail) throw new DOMException("disk full", "UnknownError"); return op.apply(this, arguments); }; });
    const id = await ev(() => createTask({ title: "Unsaved w10", status: "inbox" }).id); await wait(900);
    const b = async () => ev(() => { const el = document.querySelector("#w10u-savebar"); return el ? { t: el.innerText.replace(/\s+/g, " "), role: el.getAttribute("role"), btn: !!el.querySelector('[data-act="w10u-save-retry"]') } : null; });
    let s = await b(); ok(s && /could not be saved/.test(s.t) && s.role === "alert" && s.btn, "banner with Try again: " + JSON.stringify(s));
    ok(!/Couldn't save/.test(await toasts({ ev })), "no passing toast instead");
    await p.clock.runFor(8000); await wait(100); ok(!!(await b()), "the banner stays (8 s later)");
    await p.click('#w10u-savebar [data-act="w10u-save-retry"]'); await p.clock.runFor(1000); await wait(300);
    s = await b(); ok(s && /Still couldn't save/.test(s.t), "Try again while storage still fails keeps the banner: " + (s && s.t));
    await ev(() => { window.__fail = false; });
    await p.click('#w10u-savebar [data-act="w10u-save-retry"]'); await p.clock.runFor(1000); await wait(300);
    ok(!(await b()), "Try again after storage recovers closes the banner");
    ok(/changes are saved/.test(await toasts({ ev })), "and says the changes are saved");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(300);
    ok(await ev(i => !!S.tasks[i], id), "the task survives a reload");
    // the next edit retries in the background
    // wave 12: a full localStorage alone now moves the data to IndexedDB (js/core/storage.js), so IndexedDB fails here too
    await ev(() => { window.__fail = true; const ls = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fail && /^trellis-tasks/.test(k)) throw new DOMException("quota", "QuotaExceededError"); return ls.apply(this, arguments); }; const op = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { if (window.__fail) throw new DOMException("disk full", "UnknownError"); return op.apply(this, arguments); }; });
    const id2 = await ev(() => createTask({ title: "Second w10", status: "inbox" }).id); await p.clock.runFor(1000); await wait(200); ok(!!(await b()), "banner again");
    await ev(() => { window.__fail = false; }); await ev(i => updateTask(i, { notes: "later edit" }), id2); await p.clock.runFor(3000); await wait(300);
    ok(!(await b()), "the next edit after storage recovers closes it without a click");
  }, { noExamples: true });

  /* W10U-06 Mindwtr A15 note: changing lists clears a selection made in select mode */
  await T("W10U-06", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => { const p = createProject({ name: "Sel project" }); ["P1", "P2"].forEach(t => createTask({ title: t, status: "next", projectId: p.id })); return p.id; });
    await go("project-" + pid); await p.click("#viewHead .w9u-selbtn"); await wait(200);
    const rid = await ev(() => document.querySelector("#viewBody .row[data-id]").dataset.id);
    await p.click(`#viewBody .row[data-id="${rid}"] input.pick`); await wait(150);
    ok(await ev(() => S.sel.size === 1), "one task picked");
    await go("inbox");
    const st = await ev(() => ({ mode: !!S.ui.w9uSel, sel: S.sel.size, bar: (document.querySelector("#bulkbar") || {}).innerHTML || "" }));
    ok(!st.mode && st.sel === 0 && !st.bar, "after changing lists: no select mode, no selection, no bulk bar " + JSON.stringify(st).slice(0, 80));
    await go("next"); await ev(() => { const r = document.querySelector("#viewBody .row[data-id]"); S.sel.add(r.dataset.id); render(); }); await wait(150);
    await ev(() => { location.hash = "#inbox"; }); await wait(400);
    ok(await ev(() => S.sel.size === 0), "the back button / a link clears it too");
  });

  /* W10U-07 Mindwtr A30: Export selected as CSV saves a file in a plain browser */
  await T("W10U-07", async ({ p, ev, ok, go, wait }) => {
    const ids = await ev(() => ["Exp one", "Exp two", "Exp three"].map(t => createTask({ title: t, status: "next", contexts: ["home"] }).id));
    await go("next"); await p.click("#viewHead .w9u-selbtn"); await wait(200);
    for (const i of ids.slice(0, 2)) { await p.click(`#viewBody .row[data-id="${i}"] input.pick`); await wait(100); }
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 5000 }), p.click('#bulkbar [data-act="bulk-export"]')]);
    const csv = fs.readFileSync(await dl.path(), "utf8"); const lines = csv.trim().split(/\r?\n/);
    ok(/\.csv$/.test(dl.suggestedFilename()), "a .csv file is saved: " + dl.suggestedFilename());
    ok(lines.length === 3 && /Exp one/.test(csv) && /Exp two/.test(csv) && !/Exp three/.test(csv), "header and the 2 selected tasks");
    const tt = await toasts({ ev }); ok(/Saved 2 tasks to trellis-/.test(tt), "toast names the file: " + tt);
  });

  /* W10U-08 TickTick #116: lunar dates use numbers in the English UI, Chinese numerals in Chinese */
  await T("W10U-08", async ({ p, ev, ok, go, wait }) => {
    await ev(() => Lazy.load("calendar")); // lunar labels in the grid: the calendar page's Lazy group
    await ev(() => { S.settings.calLunar = true; S.settings.calHolidays = false; saveSettings(); S.ui.calMode = "month"; S.ui.calDay = "2027-02-10"; }); await go("calendar");
    const cell = d => ev(d => { const c = document.querySelector(`#viewBody .tc-cell[data-v="${d}"] .w6u-lunar`); return c ? [c.textContent, c.title] : null; }, d);
    const plain = await cell("2027-02-10"), first = await cell("2027-03-08"), ny = await cell("2027-02-06");
    ok(plain && plain[0] === "5" && /day 5 of month 1/.test(plain[1]) && /正月 初五/.test(plain[1]), "an ordinary day: " + JSON.stringify(plain));
    ok(first && first[0] === "Month 2", "the 1st of a lunar month names the month: " + JSON.stringify(first));
    ok(ny && /Spring Festival/.test(ny[0]), "festivals keep their translated names: " + JSON.stringify(ny));
    ok(!/[一-鿿]/.test(await ev(() => [...document.querySelectorAll("#viewBody .w6u-lunar")].map(x => x.textContent).join(""))), "no Chinese numerals in the English calendar");
    await ev(() => { S.settings.language = "zh-CN"; saveSettings(); if (I18n.setLang) I18n.setLang("zh-CN"); render(); }); await wait(300);
    const zh = await cell("2027-02-10"); ok(zh && zh[0] === "初五", "Chinese UI keeps 初五: " + JSON.stringify(zh));
  });

  /* W10U-09 TickTick gap 8 / Things gap 9: pasting several lines into inline new-task fields offers several tasks */
  await T("W10U-09", async ({ p, ev, ok, go, wait }) => {
    const s = await ev(() => { const p = createProject({ name: "Paste project" }); p.sections = [{ id: "sA", title: "Phase A", name: "Phase A" }]; saveProject(p); return { pid: p.id }; });
    await go("project-" + s.pid);
    await p.click('#viewBody [data-act="pj-sec-add"][data-v="sA"]'); await wait(250);
    const fsel = '#viewBody form[data-form="pj-sec-add"][data-v="sA"] input';
    await paste({ p, ev, wait }, fsel, "- Buy paint\n- Sand the door #diy\n  - Tape the edges\n- Paint the door");
    ok(/Add 4 tasks\?/.test(await ev(() => document.querySelector("#modalWrap").innerText)), "the section's add field asks: Add 4 tasks?");
    await p.click('#modalWrap [data-act="w10u-paste"][data-v="many"]'); await wait(400);
    const made = await ev(pid => all().filter(t => t.projectId === pid).map(t => ({ t: t.title, sec: t.sectionId, tags: t.tags, parent: ((t.relations || []).find(r => r.kind === "parenttask") || {}).taskId })), s.pid);
    ok(made.length === 4 && made.every(m => m.sec === "sA"), "4 tasks in section Phase A: " + JSON.stringify(made.map(m => m.t)));
    const sand = made.find(m => m.t === "Sand the door"), tape = made.find(m => m.t === "Tape the edges");
    ok(sand && sand.tags.includes("diy"), "quick-add syntax works per line (#diy)");
    ok(tape && sand && tape.parent && (await ev(([pid, t]) => all().find(x => x.projectId === pid && x.title === t).id, [s.pid, "Sand the door"])) === tape.parent, "the indented line is a subtask of the line above");
    // one line pastes normally; "Add as one task"; Esc creates nothing
    await paste({ p, ev, wait }, fsel, "Just one");
    ok(await ev(() => document.querySelector("#modalWrap").hidden) && await p.inputValue(fsel) === "Just one", "one line pastes as text");
    await p.fill(fsel, ""); await paste({ p, ev, wait }, fsel, "Line A\nLine B");
    await p.click('#modalWrap [data-act="w10u-paste"][data-v="one"]'); await wait(300);
    ok(await ev(pid => all().some(t => t.projectId === pid && t.title === "Line A Line B"), s.pid), "Add as one task makes one task");
    await paste({ p, ev, wait }, fsel, "Esc A\nEsc B"); await p.keyboard.press("Escape"); await wait(200);
    ok(await ev(pid => !all().some(t => t.projectId === pid && /^Esc/.test(t.title)), s.pid), "Esc creates nothing");
    // a board column's "+ Add a card" (k-a11y: Esc put focus back in the section's add field, and the body is not
    // redrawn while typing in it, so leave the field first, as a click elsewhere would)
    await ev(pid => { if (document.activeElement) document.activeElement.blur(); const p = S.projects[pid]; const v = ProjectUI.makeView("Board", "kanban", ""); p.views.push(v); p.viewId = v.id; saveProject(p); }, s.pid); await wait(300);
    const csel = '#viewBody form[data-form="pj-add-card"] input';
    ok(await p.locator(csel).count() > 0, "board has add-card fields");
    const col = await ev(() => document.querySelector('#viewBody form[data-form="pj-add-card"]').dataset.v);
    await paste({ p, ev, wait }, csel, "Card one\nCard two");
    await p.click('#modalWrap [data-act="w10u-paste"][data-v="many"]'); await wait(400);
    const cards = await ev(([pid, col]) => all().filter(t => t.projectId === pid && /^Card/.test(t.title)).map(t => Object.values(t.buckets || {})[0] === col), [s.pid, col]);
    ok(cards.length === 2 && cards.every(Boolean), "two cards in that column");
    // the Add-a-subtask dialog (Super Productivity keys, A): asks inside the dialog, makes one subtask per line
    const par = await ev(() => { S.settings.keyPreset = "superprod"; saveSettings(); return createTask({ title: "Parent w10", status: "next" }).id; });
    await go("next"); await ev(i => openDrawer(i), par); await wait(250); await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await p.keyboard.press("a"); await wait(250);
    const ssel = '#modalWrap form[data-form="kp-subtask"] input[name="title"]';
    ok(await p.locator(ssel).count() === 1, "Add a subtask dialog is open");
    await paste({ p, ev, wait }, ssel, "Sub one\nSub two\nSub three");
    ok(/Add 3 tasks\?/.test(await ev(() => (document.querySelector("#modalWrap .w10u-pinl") || {}).innerText || "")), "the dialog asks inside itself");
    await p.click('#modalWrap [data-act="w10u-paste"][data-v="many"]'); await wait(400);
    const subs = await ev(i => (S.tasks[i].relations || []).filter(r => r.kind === "subtask").map(r => S.tasks[r.taskId].title), par);
    ok(subs.length === 3 && subs.includes("Sub two"), "three subtasks under the parent: " + JSON.stringify(subs));
  });

  /* W10U-10 AppFlowy row 40: the project cover is drawn above the project title */
  await T("W10U-10", async ({ ev, ok, go, wait }) => {
    const pid = await ev(() => { const p = createProject({ name: "Covered" }); createTask({ title: "a", status: "next", projectId: p.id }); p.cover = { kind: "gradient", v: "linear-gradient(120deg,#84fab0,#8fd3f4)", y: 50 }; saveProject(p); return p.id; });
    await go("project-" + pid);
    const r = await ev(() => { const c = document.querySelector("#viewBody .w9u-pcover").getBoundingClientRect(); const h = document.querySelector("#viewHead h1").getBoundingClientRect(); const q = document.querySelector("#qa"); return { cb: c.bottom, ct: c.top, h1: h.top, qa: q ? q.getBoundingClientRect().top : 0, w: c.width, vw: innerWidth, sx: document.documentElement.scrollWidth }; });
    ok(r.cb <= r.h1 && r.ct >= 0 && r.cb <= r.qa, "cover sits above the title and quick add " + JSON.stringify(r));
    ok(r.w > 300, "cover spans the column");
    await ev(pid => { delete S.projects[pid].cover; saveProject(S.projects[pid]); }, pid); await wait(300);
    ok(await ev(() => document.querySelector("#viewHead h1").getBoundingClientRect().top < 120), "no space reserved without a cover");
  });
  await T("W10U-10m", async ({ ev, ok, go }) => {
    const pid = await ev(() => { const p = createProject({ name: "Covered" }); p.cover = { kind: "color", v: "#C9DFC4", y: 50 }; saveProject(p); return p.id; });
    await go("project-" + pid);
    const r = await ev(() => { const c = document.querySelector("#viewBody .w9u-pcover").getBoundingClientRect(); const h = document.querySelector("#viewHead h1").getBoundingClientRect(); return { cb: Math.round(c.bottom), h1: Math.round(h.top), l: c.left, r: c.right, vw: innerWidth, sx: document.documentElement.scrollWidth }; });
    ok(r.cb <= r.h1 && r.l >= 0 && r.r <= r.vw && r.sx <= r.vw, "400 px dark: cover above the title, no sideways scroll " + JSON.stringify(r));
  }, { width: 400, dark: true });

  /* W10U-11 AppFlowy bug 3: the table toolbar in the task drawer stays inside and below the table after a resize */
  await T("W10U-11", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => createTask({ title: "Doc", status: "reference" }).id);
    await ev(id => openDrawer(id), id); await wait(300);
    await p.click('#drawer [data-act="ux-notes-mode"][data-v="rich"]'); await wait(300);
    await p.click("#ux-rich"); await p.keyboard.press("Control+End"); await p.keyboard.type("/"); await wait(150); await p.keyboard.type("table"); await wait(150); await p.keyboard.press("Enter"); await wait(300);
    await p.click("#ux-rich table tbody tr:nth-child(1) td:nth-child(1)"); await p.keyboard.type("r1a", { delay: 8 }); await wait(400);
    const m = () => ev(() => { const bar = document.querySelector(".afe-tbar"); const t = document.querySelector("#ux-rich table"); const row2 = t.querySelector("tbody tr:nth-child(2)"); const dr = document.querySelector("#drawer").getBoundingClientRect(); const b = bar.getBoundingClientRect(), r = row2.getBoundingClientRect(), tb = t.getBoundingClientRect(); return { right: Math.round(b.right), left: Math.round(b.left), drawerRight: Math.round(dr.right), vw: innerWidth, overlapsRow2: b.top < r.bottom - 1 && b.bottom > r.top + 1, below: b.top >= tb.bottom - 1 }; });
    let r = await m(); ok(r.right <= Math.min(r.drawerRight, r.vw) && r.left >= 0, "toolbar inside the drawer " + JSON.stringify(r));
    ok(!r.overlapsRow2 && r.below, "toolbar below the table");
    // the table grows (long text wraps in the first row): the toolbar follows
    await p.keyboard.type(" and a much longer text that wraps onto several lines in this narrow column of the drawer table", { delay: 2 }); await wait(400);
    r = await m(); ok(!r.overlapsRow2 && r.below, "after the table grows the toolbar still sits below it " + JSON.stringify(r));
    await ev(() => { const t = document.querySelector("#ux-rich table"); t.rows[0].cells[0].style.width = "60px"; }); await wait(300);
    r = await m(); ok(!r.overlapsRow2 && r.below && r.right <= r.vw, "after a column resize too " + JSON.stringify(r));
  });

  /* W10U-12 phone width: settings search, banner and select mode fit at 400 px (dark) */
  await T("W10U-12", async ({ p, ev, ok, go, wait }) => {
    await go("settings");
    ok(await p.locator("#w10u-ss-q").isVisible(), "search box visible at 400 px");
    await p.fill("#w10u-ss-q", "theme"); await wait(200);
    const r = await ev(() => { const l = document.querySelector("#w10u-ss-list").getBoundingClientRect(); return { l: l.left, r: l.right, vw: innerWidth, sx: document.documentElement.scrollWidth, n: document.querySelectorAll("#w10u-ss-list .w10u-ss-item").length }; });
    ok(r.n > 0 && r.l >= 0 && r.r <= r.vw && r.sx <= r.vw, "results fit " + JSON.stringify(r));
    await p.locator("#w10u-ss-list .w10u-ss-item").first().tap(); await wait(400);
    ok(await ev(() => /^settings\//.test(S.route) && !!document.querySelector("#viewBody [data-hl]")), "tapping a result opens and highlights it");
    await ev(() => reportSaveError(new Error("x"), "test")); await wait(150);
    const b = await ev(() => { const e = document.querySelector("#w10u-savebar").getBoundingClientRect(); return { l: e.left, r: e.right, vw: innerWidth }; });
    ok(b.l >= 0 && b.r <= b.vw, "save banner fits " + JSON.stringify(b));
  }, { width: 400, dark: true, touch: true });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})();
