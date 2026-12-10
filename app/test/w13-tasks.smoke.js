/* Round 10 clean-room build, wave A (task rows, keyboard, editor, display formats). Ids W13A-xx.
   W13A-01 A36: Settings → Keyboard → "Offer Undo after each change" off: no Undo notice, Ctrl+Z still undoes; per device.
   W13A-02 A35: Settings → Calendar system: row chips and calendar headers in another calendar; storage, CSV and quick add
           stay Gregorian; systems the browser rejects are not offered; back on Gregorian the output is unchanged.
   W13A-03 283: Font family → "Installed font…": the Local Font Access list (stubbed), the free-text fallback, the CSS name
           sanitiser, kept after a reload, nothing synced.
   W13A-04 69: Rename from the task menu in the row (Enter, Esc, empty, keys suspended, undo); F2 in the row per setting.
   W13A-05 264: Shift+Enter opens the selected task for editing (notes as an editor, caret in the title); Enter keeps the
           layout's Preview; the ? sheet lists it; Vim e does the same.
   W13A-06 N5: task menu Copy notes (only with notes, exact text) and Copy details (the drawer's text).
   W13A-07 guard 295 / A37: example data only, a 600 px tall window, the last Next Action's in-row editor starts at most
           12 px under its row (plain In-row mode and the Mindwtr look).
   Run: NODE_PATH=/opt/node22/lib/node_modules node app/test/w13-tasks.smoke.js   (ONLY=W13A-01 runs one). */
"use strict";
const { browserType: chromium, onLoad, appPath, bundled } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const until = async (p, fn, arg, ms = 6000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 860 }, locale: "en-US" });
  if (o.init) await ctx.addInitScript(o.init);
  // clipboard: record what the page writes (file:// pages get no clipboard permission)
  await ctx.addInitScript(() => { window.__clip = []; try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: t => { window.__clip.push(t); return Promise.resolve(); }, readText: () => Promise.resolve(window.__clip[window.__clip.length - 1] || "") } }); } catch (e) {} });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.scripts = [];
    p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    await onLoad(p, (u, t) => { if (t === "script") p.scripts.push(appPath(u) || u); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date(o.clock || "2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    const reload = async () => { await p.reload(); await ready(p); await p.addStyleTag({ content: "#alerts{display:none!important}" }); };
    await fn({ p, ctx, ev, wait, ok, go, reload });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const blur = p => p.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
const row = id => `#viewBody .row[data-id="${id}"]`;

(async () => {
  browser = await chromium.launch();

  await T("W13A-01", async ({ p, ev, ok, wait, go, reload }) => {
    const id = await ev(() => createTask({ title: "Undo probe", status: "next" }).id);
    // on (default): an Undo button
    await go("next"); await p.click(`${row(id)} .check`); await wait(200);
    ok(await ev(() => [...document.querySelectorAll("#toasts .toast")].some(t => t.querySelector("button"))), "on: completing shows a notice with an Undo button");
    await p.keyboard.press("Control+z"); await wait(200);
    ok(await ev(i => !isDoneStatus(S.tasks[i]), id), "Ctrl+Z reopens it");
    // the switch in Settings → Keyboard, found by Settings search
    await go("settings/general"); await p.fill("#viewBody #w10u-ss-q", "undo"); await wait(250);
    const hits = await ev(() => [...document.querySelectorAll("#w10u-ss-list .w10u-ss-item")].map(b => b.innerText.replace(/\s+/g, " ")));
    ok(hits.some(h => /Offer Undo after each change/.test(h) && /Keyboard/.test(h)), "Settings search for “undo” finds the switch under Keyboard: " + JSON.stringify(hits.slice(0, 4)));
    await ev(() => { S.ui.w10uSq = ""; }); await go("settings/keyboard");
    const box = p.locator('#viewBody input[data-act-change="w13a.undo"]');
    ok(await box.isChecked(), "the switch is on by default");
    await box.uncheck(); await wait(100);
    ok(await ev(() => lpGet("undoToasts") === false && !("undoToasts" in S.settings)), "off is stored on this device only");
    // off: no Undo notice, Ctrl+Z still undoes
    await ev(() => { document.querySelectorAll("#toasts .toast").forEach(t => t.remove()); }); await go("next"); await blur(p);
    await p.click(`${row(id)} .check`); await wait(200);
    ok(await ev(i => isDoneStatus(S.tasks[i]), id), "the task is completed");
    ok(await ev(() => ![...document.querySelectorAll("#toasts .toast")].some(t => t.querySelector("button"))), "off: no notice with an Undo button");
    await p.keyboard.press("Control+z"); await wait(250);
    ok(await ev(i => { const t = S.tasks[i]; return t && !t.deletedAt && !isDoneStatus(t); }, id), "off: Ctrl+Z still makes it live and open again");
    // notices without Undo are not affected; an action toast that must be seen passes keep
    await ev(() => { toast("Plain info"); toast("Must see", () => {}, true); });
    ok(await ev(() => { const ts = [...document.querySelectorAll("#toasts .toast")].map(t => [t.innerText, !!t.querySelector("button")]); return ts.some(([x, b]) => /Plain info/.test(x) && !b) && ts.some(([x, b]) => /Must see/.test(x) && !b); }), "informational notices still show; keep shows the text without the button");
    // the z key (Standard preset) too
    await p.click(`${row(id)} .check`); await wait(200); await blur(p); await p.keyboard.press("z"); await wait(250);
    ok(await ev(i => !isDoneStatus(S.tasks[i]), id), "off: z undoes as well");
    await reload();
    ok(await ev(() => lpGet("undoToasts") === false && !("undoToasts" in S.settings)), "kept after a reload, not in S.settings");
    await go("settings/keyboard");
    ok(!(await p.locator('#viewBody input[data-act-change="w13a.undo"]').isChecked()), "the switch shows off after the reload");
  });

  await T("W13A-02", async ({ p, ev, ok, wait, go }) => {
    await ev(() => Lazy.load("calendar")); // calTitle: the calendar page (the "calendar" Lazy group)
    // weekday names win within the coming week, so the clock sits three weeks before the due date
    const id = await ev(() => createTask({ title: "Persian probe", status: "next", due: "2026-11-21" }).id);
    await go("next");
    const before = await ev(() => ["2026-11-21", "2026-12-24", "2027-02-03", "2025-06-30", "2026-11-03T14:30"].map(d => [fmtWhen(d), fmtExact(d)]));
    const chip0 = await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"] .m-due`).innerText, id);
    await go("calendar"); const title0 = await ev(() => { S.ui.calMode = "month"; S.ui.calDay = "2026-11-17"; render(); return calTitle(); });
    // the setting (Settings → General, next to Date format)
    await go("settings/general");
    const opts = await ev(() => [...document.querySelectorAll('#viewBody select[data-act-change="w13a.cal"] option')].map(o => o.value));
    ok(opts[0] === "gregory" && opts.includes("persian") && opts.includes("hebrew") && opts.includes("islamic-umalqura"), "Calendar system offers the supported systems: " + opts.join());
    ok(await ev(() => { const s = document.querySelector('#viewBody [data-sec="w13a-cal"]'), d = document.querySelector('#viewBody [data-sec="datefmt"]'); return !!s && !!d; }), "it is on the same Settings page as Date format");
    await p.selectOption('#viewBody select[data-act-change="w13a.cal"]', "persian"); await wait(200);
    ok(await ev(() => S.settings.calendarSystem === "persian"), "stored as settings.calendarSystem (synced, appearance group)");
    ok(await ev(() => TrellisSync.SYNC_GROUPS.find(g => g.id === "appearance").keys.includes("calendarSystem") && TrellisSync.SYNC_KEYS.includes("calendarSystem")), "calendarSystem is a synced key in the appearance group");
    await go("next");
    const chip = await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"] .m-due`).innerText, id);
    ok(/1405/.test(chip) && chip !== chip0, `the row chip shows a Persian date (${chip}; was ${chip0})`);
    ok(await ev(i => S.tasks[i].due === "2026-11-21", id), "the stored due date is still 2026-11-21");
    ok(await ev(() => fmtDate("2026-11-18") === fmtDate(addDays(today(), 17)) && /Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Monday/.test(fmtDate(addDays(today(), 3))) && fmtDate(today()) === "Today"), "Today / weekday words still win within the week");
    // the custom Date format presets apply to the Persian numbers; ISO stays Gregorian
    const fm = await ev(() => { const r = {}; ["dmy", "iso"].forEach(f => { S.settings.dateFormat = f; r[f] = fmtDate("2026-11-21"); }); S.settings.dateFormat = null; return r; });
    ok(fm.dmy === "30/08/1405" && fm.iso === "2026-11-21", "dmy reads the Persian day/month/year; ISO stays Gregorian " + JSON.stringify(fm));
    // calendar month title
    await go("calendar"); await ev(() => { S.ui.calMode = "month"; S.ui.calDay = "2026-11-17"; render(); }); await wait(200);
    const title = await ev(() => calTitle());
    ok(title !== "November 2026" && /Aban|Azar/.test(title) && /1405/.test(title), `the month view title is in the Persian calendar: ${title} (was ${title0})`);
    // exports and quick add stay Gregorian
    await ev(() => Lazy.load("importers")); // Importers (Lazy group "importers")
    ok(await ev(() => Importers.toMindwtrCSV({ tasks: Object.values(S.tasks), projects: [], areas: [] }).includes("2026-11-21")), "the CSV export still has 2026-11-21");
    const q = await ev(() => { const r = parseQuick("Pay rent tomorrow"); return r.due || r.start || null; });
    ok(String(q).slice(0, 10) === "2026-11-02", "quick add “tomorrow” sets the Gregorian next day: " + q);
    // back on Gregorian: exactly as before
    await go("settings/general"); await p.selectOption('#viewBody select[data-act-change="w13a.cal"]', "gregory"); await wait(150);
    ok(await ev(() => S.settings.calendarSystem == null), "Gregorian clears the setting");
    const after = await ev(() => ["2026-11-21", "2026-12-24", "2027-02-03", "2025-06-30", "2026-11-03T14:30"].map(d => [fmtWhen(d), fmtExact(d)]));
    ok(JSON.stringify(after) === JSON.stringify(before), "dates read exactly as before: " + JSON.stringify(after));
    await go("next"); ok(await ev(i => document.querySelector(`#viewBody .row[data-id="${i}"] .m-due`).innerText, id) === chip0, "the row chip is back to " + chip0);
    await go("calendar"); ok(await ev(() => calTitle()) === "November 2026", "the month title is back to November 2026");
  }, { clock: "2026-11-01T10:00:00" });

  await T("W13A-02b", async ({ p, ev, ok, go }) => {
    // quick add at the convention clock (2026-11-17): tomorrow is 2026-11-18 with a Persian calendar on
    await ev(() => { S.settings.calendarSystem = "persian"; saveSettings(); });
    const q = await ev(() => { const r = parseQuick("Pay rent tomorrow"); return r.due || r.start || null; });
    ok(String(q).slice(0, 10) === "2026-11-18", "“tomorrow” is 2026-11-18: " + q);
    await p.fill("#qa", "Water plants tomorrow"); await p.press("#qa", "Enter"); await p.waitForTimeout(300);
    ok(await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Water plants"); return t && String(t.due || t.start || "").slice(0, 10); }) === "2026-11-18", "a task typed in quick add is stored with 2026-11-18");
    // a calendar the browser refuses is not offered
    await go("settings/general");
    ok(!(await ev(() => [...document.querySelectorAll('#viewBody select[data-act-change="w13a.cal"] option')].some(o => o.value === "chinese"))), "a rejected system (stubbed: chinese) is not in the list");
  }, { init: () => { const D = Intl.DateTimeFormat; const F = function (l, o) { if (o && o.calendar === "chinese") throw new RangeError("Invalid calendar"); return new D(l, o); }; F.prototype = D.prototype; F.supportedLocalesOf = D.supportedLocalesOf; Intl.DateTimeFormat = F; } });

  const FONTS_STUB = () => { window.__fontAsks = 0; window.queryLocalFonts = () => { window.__fontAsks++; return Promise.resolve([{ family: "Fira Sans" }, { family: "Fira Sans" }, { family: "Noto Serif" }]); }; };
  await T("W13A-03", async ({ p, ev, ok, wait, go, reload }) => {
    ok(await ev(() => window.__fontAsks === 0), "the font list is not read before the user asks for it");
    await go("settings/appearance");
    await p.selectOption('#viewBody select[data-act-change="afa-font"]', "custom");
    ok(await until(p, () => document.querySelectorAll("#viewBody .w13a-font-item").length > 0), "choosing “Installed font…” lists the installed fonts");
    const names = await ev(() => [...document.querySelectorAll("#viewBody .w13a-font-item")].map(b => b.textContent));
    ok(JSON.stringify(names) === JSON.stringify(["Fira Sans", "Noto Serif"]), "deduplicated and sorted: " + names.join(", "));
    await p.fill("#viewBody .w13a-fontq", "not"); await wait(100);
    ok(JSON.stringify(await ev(() => [...document.querySelectorAll("#viewBody .w13a-font-item")].map(b => b.textContent))) === '["Noto Serif"]', "typing narrows the list");
    await p.click('#viewBody .w13a-font-item[data-v="Noto Serif"]'); await wait(200);
    ok(/^"Noto Serif"/.test(await ev(() => getComputedStyle(document.body).fontFamily)), "picking Noto Serif applies it: " + await ev(() => getComputedStyle(document.body).fontFamily));
    ok(await ev(() => /,\s*\S/.test(getComputedStyle(document.body).fontFamily)), "with the theme font behind it");
    await reload();
    ok(/^"Noto Serif"/.test(await ev(() => getComputedStyle(document.body).fontFamily)), "kept after a reload");
    ok(await ev(() => lpGet("afaFont") === "custom" && lpGet("afaFontName") === "Noto Serif" && !Object.keys(S.settings).some(k => /font/i.test(k))), "stored on this device; S.settings has no font key");
    ok(await ev(() => AFA.themeJSON().font.name === "Noto Serif"), "the theme file carries font.name");
    // a theme naming a font this device does not have leaves the font alone
    await ev(() => AFA.importTheme({ format: "trellis-theme", font: { family: "custom", name: "Surely Not Installed Font Xyz" } }));
    ok(await ev(() => lpGet("afaFontName") === "Noto Serif"), "importing a theme with a missing font.name ignores it");
    // Theme default clears it
    await go("settings/appearance"); await p.selectOption('#viewBody select[data-act-change="afa-font"]', "theme"); await wait(150);
    ok(await ev(() => !lpGet("afaFont") && !lpGet("afaFontName") && !/Noto Serif/.test(getComputedStyle(document.body).fontFamily)), "Theme default clears it");
  }, { init: FONTS_STUB });

  await T("W13A-03b", async ({ p, ev, ok, wait, go }) => {
    await go("settings/appearance");
    await p.selectOption('#viewBody select[data-act-change="afa-font"]', "custom"); await wait(300);
    ok(await ev(() => !!document.querySelector("#viewBody .w13a-fontq") && !document.querySelector("#viewBody .w13a-font-item")), "without the API: a Font name field and no list");
    ok(/theme font/.test(await ev(() => document.querySelector('#viewBody [data-sec="afa-look"]').innerText)), "it says a missing font falls back to the theme font");
    await p.fill("#viewBody .w13a-fontq", "Georgia"); await p.press("#viewBody .w13a-fontq", "Tab"); await wait(150);
    ok(/^"?Georgia/.test(await ev(() => getComputedStyle(document.body).fontFamily)), "the typed name applies the same way: " + await ev(() => getComputedStyle(document.body).fontFamily));
    await p.fill("#viewBody .w13a-fontq", 'x";}body{display:none'); await p.press("#viewBody .w13a-fontq", "Tab"); await wait(150);
    const r = await ev(() => ({ name: lpGet("afaFontName"), css: document.getElementById("afaLook").textContent, disp: getComputedStyle(document.body).display }));
    ok(r.name === "xbodydisplaynone" && !/[;{}]\s*body\s*\{\s*display/.test(r.css.replace(/body,input/g, "")) && r.disp !== "none", "the injection is stripped and the body stays visible: " + JSON.stringify(r.name));
  }, { init: () => { try { delete window.queryLocalFonts; } catch (e) {} } });

  await T("W13A-04", async ({ p, ev, ok, wait, go }) => {
    const id = await ev(() => createTask({ title: "Old name", status: "next" }).id);
    const id2 = await ev(() => createTask({ title: "Second row", status: "next" }).id);
    await go("next");
    const rename = async () => { await p.click(`${row(id)} .row-title`, { button: "right" }); await p.click('#ctxMenu [data-cm="rename"]'); return until(p, i => !!document.querySelector(`#viewBody .row[data-id="${i}"] input.w13a-rename`), id); };
    ok(await rename(), "right-click → Rename puts an input.w13a-rename in the row");
    const st = await ev(i => { const x = document.querySelector(`#viewBody .row[data-id="${i}"] input.w13a-rename`); return { v: x.value, a: x.selectionStart, b: x.selectionEnd, f: document.activeElement === x, dr: !$("#drawer").hidden }; }, id);
    ok(st.v === "Old name" && st.a === 0 && st.b === 8 && st.f && !st.dr, "its value is the title, all selected, focused; the drawer stays closed " + JSON.stringify(st));
    // keys are suspended while renaming
    const kb0 = await ev(() => S.kb);
    await p.keyboard.type("j"); ok(await ev(k => S.kb === k, kb0), "typing j does not move the selection");
    await p.fill(`${row(id)} input.w13a-rename`, "  New name  "); await p.keyboard.press("Enter"); await wait(250);
    ok(await ev(i => S.tasks[i].title === "New name" && !document.querySelector("#viewBody input.w13a-rename") && document.querySelector(`#viewBody .row[data-id="${i}"] .row-title`).textContent.includes("New name"), id), "Enter saves the trimmed title and the row shows it");
    await blur(p); await p.keyboard.press("Control+z"); await wait(250);
    ok(await ev(i => S.tasks[i].title === "Old name", id), "Ctrl+Z restores the old title");
    await rename(); await p.fill(`${row(id)} input.w13a-rename`, "X"); await p.keyboard.press("Escape"); await wait(200);
    ok(await ev(i => S.tasks[i].title === "Old name" && document.querySelector(`#viewBody .row[data-id="${i}"] .row-title`).offsetParent !== null, id), "Escape keeps the old title and shows it again");
    await rename(); await p.fill(`${row(id)} input.w13a-rename`, "   "); await p.keyboard.press("Enter"); await wait(200);
    ok(await ev(i => S.tasks[i].title === "Old name", id), "an empty title is not saved");
    await rename(); await p.fill(`${row(id)} input.w13a-rename`, "Clicked away +Proj #tag"); await p.click(`${row(id2)} .row-title`); await wait(300);
    ok(await ev(i => S.tasks[i].title === "Clicked away +Proj #tag" && !S.tasks[i].tags.length, id), "clicking another row saves; quick-add tokens are not parsed");
    // the row ⋯ menu has it too
    await ev(() => closeDrawer()); await go("next");
    ok(await ev(i => { Interact.openMenu(i, 100, 100); return !!document.querySelector('#ctxMenu [data-cm="rename"]'); }, id), "the row menu offers Rename");
    await ev(() => Interact.closeMenu());
    // F2: in the editor in the Trellis look (unchanged), in the row with "F2 renames: In its row" and in the Mindwtr look
    await blur(p); await p.keyboard.press("j"); await wait(50); const sel = await ev(() => kbTask().id);
    await p.keyboard.press("F2"); await wait(300);
    ok(await ev(() => !$("#drawer").hidden && document.activeElement.id === "d-title" && !document.querySelector("#viewBody input.w13a-rename")), "Trellis look: F2 focuses the editor's title as before");
    await ev(() => closeDrawer()); await go("settings/keyboard");
    ok(await ev(() => document.querySelector('#viewBody select[data-act-change="w13a.f2"]').value === "ed"), "the F2 setting shows “In the task editor” by default in the Trellis look");
    await p.selectOption('#viewBody select[data-act-change="w13a.f2"]', "row"); await go("next"); await blur(p);
    await p.keyboard.press("j"); await wait(50); const sel2 = await ev(() => kbTask().id); await p.keyboard.press("F2");
    ok(await until(p, i => !!document.querySelector(`#viewBody .row[data-id="${i}"] input.w13a-rename`) && $("#drawer").hidden, sel2), "with “In its row”: F2 renames the selected row in place");
    await p.keyboard.press("Escape"); await wait(100);
    await ev(() => { lpSet("f2Mode", null); LF.setMode("mindwtr"); }); await go("next"); await blur(p);
    await p.keyboard.press("j"); await wait(50); const sel3 = await ev(() => kbTask().id); await p.keyboard.press("F2");
    ok(await until(p, i => !!document.querySelector(`#viewBody .row[data-id="${i}"] input.w13a-rename`), sel3), "Mindwtr look: F2 renames in the row by default");
    await p.keyboard.type("Mindwtr renamed"); await p.keyboard.press("Enter"); await wait(200);
    ok(await ev(i => S.tasks[i].title === "Mindwtr renamed", sel3), "and Enter saves there too");
    ok(sel && p.scripts.includes(bundled("js/tasks/inline-rename.js")), "js/tasks/inline-rename.js loaded on first use"); // a bundled build: the bundle that holds it
  });

  await T("W13A-05", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { S.settings.editorLayout = Object.assign({}, S.settings.editorLayout, { notes: "preview" }); saveSettings(); createTask({ title: "Edit probe", status: "next", notes: "Some **notes**" }); });
    await go("next"); await blur(p);
    await p.keyboard.press("j"); await wait(50); const id = await ev(() => kbTask().id);
    await p.keyboard.press("Shift+Enter"); await wait(300);
    const a = await ev(i => ({ open: !$("#drawer").hidden && S.openId === i, focus: document.activeElement && document.activeElement.id, edit: !!document.querySelector("#drawer #d-notes"), prev: !!document.querySelector("#drawer #d-notes-preview") }), id);
    ok(a.open && a.focus === "d-title" && a.edit && !a.prev, "Shift+Enter: the drawer opens in edit state, caret in the title " + JSON.stringify(a));
    ok(await ev(() => { const x = document.activeElement; return x.selectionStart === x.value.length; }), "the caret is at the end of the title");
    await ev(() => { closeDrawer(); S.ui.notesMode = {}; }); await go("next"); await blur(p);
    await p.keyboard.press("j"); await wait(50); await p.keyboard.press("Enter"); await wait(300);
    const b = await ev(() => ({ open: !$("#drawer").hidden, focus: document.activeElement && document.activeElement.id, prev: !!document.querySelector("#drawer #d-notes-preview") }));
    ok(b.open && b.prev && b.focus !== "d-title", "Enter: the layout's Preview, title not focused " + JSON.stringify(b));
    await ev(() => closeDrawer()); await go("next"); await blur(p);
    await p.keyboard.press("?"); await wait(200);
    ok(await ev(() => /Shift\+Enter/.test(document.querySelector("#modalWrap .help-grid").innerText) && /Enter/.test(document.querySelector("#modalWrap .help-grid").innerText)), "the ? sheet lists Enter and Shift+Enter");
    await ev(() => closeModal());
    // Vim: e opens for editing
    await ev(() => { S.settings.keyPreset = "vim"; saveSettings(); S.ui.notesMode = {}; }); await go("next"); await blur(p);
    await p.keyboard.press("j"); await wait(50); await p.keyboard.press("e"); await wait(300);
    ok(await ev(() => !$("#drawer").hidden && document.activeElement.id === "d-title" && !!document.querySelector("#drawer #d-notes")), "Vim e opens it for editing too");
    await ev(() => { closeDrawer(); S.settings.keyPreset = "emacs"; saveSettings(); S.ui.notesMode = {}; }); await go("next"); await blur(p);
    await p.keyboard.press("Alt+n"); await wait(50); await p.keyboard.press("Control+e"); await wait(300);
    ok(await ev(() => !$("#drawer").hidden && document.activeElement.id === "d-title"), "Emacs Ctrl+E opens it for editing");
    await ev(() => { closeDrawer(); S.settings.keyPreset = "standard"; saveSettings(); });
    // quick add keeps its own Shift+Enter (add, keep the destination): nothing opens
    await p.fill("#qa", "Typed in quick add"); await p.press("#qa", "Shift+Enter"); await wait(300);
    ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Typed in quick add") && $("#drawer").hidden), "Shift+Enter in quick add still adds the task");
  });

  await T("W13A-06", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const pr = createProject({ name: "Home" }); return [createTask({ title: "With notes", status: "next", notes: "line1\n**bold**", projectId: pr.id, due: "2026-11-20", steps: [{ id: "s1", text: "one", done: true }, { id: "s2", text: "two", done: false }] }).id, createTask({ title: "No notes", status: "next" }).id]; });
    await go("next");
    await p.click(`${row(ids[0])} .row-title`, { button: "right" });
    ok(await p.locator('#ctxMenu [data-cm="copy-desc"]').count() === 1 && /Copy notes/.test(await p.locator('#ctxMenu').innerText()) && await p.locator('#ctxMenu [data-cm="copy-title"]').count() === 1, "a task with notes offers Copy notes; Copy title stays");
    await p.click('#ctxMenu [data-cm="copy-desc"]'); await wait(150);
    ok(await ev(() => window.__clip[window.__clip.length - 1]) === "line1\n**bold**", "the clipboard holds the notes exactly as stored");
    ok(await ev(() => /Notes copied/.test(document.querySelector("#toasts").innerText)), "a “Notes copied” notice");
    await p.click(`${row(ids[1])} .row-title`, { button: "right" });
    ok(await p.locator('#ctxMenu [data-cm="copy-desc"]').count() === 0, "a task without notes does not");
    await p.keyboard.press("Escape");
    await p.click(`${row(ids[0])} .row-title`, { button: "right" }); await p.click('#ctxMenu [data-cm="copy-details"]'); await wait(150);
    const fromRow = await ev(() => window.__clip[window.__clip.length - 1]);
    await ev(i => openDrawer(i), ids[0]); await wait(200); await ev(() => ACT["d-copy-details"]()); await wait(150);
    const fromDrawer = await ev(() => window.__clip[window.__clip.length - 1]);
    ok(fromRow === fromDrawer && /With notes/.test(fromRow) && /Home/.test(fromRow) && /\[x\] one/.test(fromRow) && /\[ \] two/.test(fromRow) && /\*\*bold\*\*/.test(fromRow), "Copy details from the row and from the drawer give identical text:\n" + fromRow);
  });

  /* guard 295 / A37 (round-9 scenario): example data only, a 600 px tall window */
  await T("W13A-07", async ({ p, ev, ok, wait, go }) => {
    await ev(() => ACT.examples()); await wait(400);
    for (const look of ["inrow", "mindwtr"]) {
      await ev(l => { if (l === "inrow") { LF.setMode("trellis"); S.settings.editorLayout = Object.assign({}, S.settings.editorLayout, { mode: "inrow" }); saveSettings(); } else LF.setMode(l); }, look); await wait(300);
      await ev(() => closeDrawer()); await go("next");
      const last = await ev(() => { const rs = [...document.querySelectorAll("#viewBody .row[data-id]")]; return rs.length ? rs[rs.length - 1].dataset.id : null; });
      ok(!!last, `${look}: Next has example tasks`);
      await ev(() => { const sc = document.querySelector("#scroll"); if (sc) sc.scrollTop = sc.scrollHeight; }); await wait(200);
      await p.click(`${row(last)} .row-title`); await wait(700);
      const g = await ev(i => { const r = document.querySelector(`#viewBody .row[data-id="${i}"]`).getBoundingClientRect(), d = document.querySelector("#drawer").getBoundingClientRect(); return { dy: Math.round(d.top - r.bottom), inrow: document.querySelector("#drawer").classList.contains("ux-inrow") }; }, last);
      ok(g.inrow && g.dy >= 0 && g.dy <= 12, `${look}: the last Next Action's editor starts ${g.dy} px under its row (at most 12)`);
    }
  }, { viewport: { width: 1280, height: 600 } });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})();
