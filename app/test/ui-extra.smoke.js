/* Smoke test for ui-extra.js (now js/settings/key-rebinding.js, js/settings/list-themes.js, js/tasks/editor-layout.js, js/tasks/quick-add-tokens.js, js/tasks/rich-text-editor.js): list themes and backgrounds, rich-text notes, task editor layout, quick-add
   highlighting and token switches, per-key rebinding and the Microsoft To Do key preset.
   Run: node test/ui-extra.smoke.js (SHOTS=1 saves screenshots to a temporary folder). Check ids (UX-xx) are cited in docs/benchmarks/FULL-*.md. */
const { browserType: chromium, saveShot, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const FILE = "file://" + path.resolve(__dirname, "../index.html");
let n = 0;
const SC = require("./smoke-lib.js").serialChecks(); const ok = (name, cond, info) => { n++; SC.check(cond, name + (!cond && info !== undefined ? ": " + JSON.stringify(info) : "")); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8DwnwEJMDGgAQYGBgB8BQMB3aqJkQAAAABJRU5ErkJggg==", "base64");

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\//, r => r.abort()); // offline, as the checks expect (no CDN DOMPurify): CI runners have the internet
  await ctx.route("**/vendor/purify.min.js", r => r.abort()); // a build (TRELLIS_APP_DIR) ships DOMPurify in vendor/ too
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push("console: " + m.text()); });
  await page.goto(FILE);
  await page.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  const ev = (fn, a) => page.evaluate(fn, a);
  const wait = ms => page.waitForTimeout(ms);
  await ev(() => { S.settings.quickAddMode = "mindwtr"; S.settings.confirmDelete = false; });

  /* ---------- UX-01 list themes and backgrounds (MS To Do 6 / 18, Vikunja VK-P06) ---------- */
  await ev(() => go("myday")); await settle(page);
  ok("UX-01 My Day has a background image by default", await ev(() => getComputedStyle(document.querySelector("#view, #main")).backgroundImage !== "none" && document.body.classList.contains("ux-themed")));
  ok("UX-01 My Day default changes daily", await ev(() => document.body.dataset.uxBg === "daily" && UX.resolveBg("daily", "2026-11-16").preset !== UX.resolveBg("daily", "2026-11-17").preset));
  ok("UX-01 palette button in the My Day header", await ev(() => /theme|background/i.test((document.querySelector('#viewHead [data-act="ux-theme"]') || {}).title || "")));
  const pid = await ev(() => createProject({ name: "Food shop" }).id);
  await ev(id => go("project-" + id), pid); await settle(page);
  ok("UX-01 theme control on a list header (Q18)", await ev(() => [...document.querySelectorAll("#viewHead [data-act], #viewHead [title]")].some(x => /theme|background|colou?r/i.test((x.dataset.act || "") + ":" + (x.title || "")))));
  ok("UX-01 a project starts without a background", await ev(() => !document.body.classList.contains("ux-themed")));
  await page.click('#viewHead [data-act="pj-pop"][data-v="menu"]'); await settle(page);
  ok("UX-01 project menu offers a background image (VK-P06)", /background image/i.test(await ev(() => document.body.innerText)));
  await page.click('#viewHead .pj-pop [data-act="ux-theme"]'); await settle(page);
  ok("UX-01 theme dialog lists bundled backgrounds", await ev(() => document.querySelectorAll('#modalWrap [data-act="ux-bg-set"][data-v^="preset:"]').length >= 12));
  await page.click('#modalWrap [data-act="ux-bg-set"][data-v="preset:ocean"]'); await settle(page);
  ok("UX-01 picking a background stores it on the project", await ev(id => S.projects[id].theme && S.projects[id].theme.bg === "preset:ocean", pid));
  ok("UX-01 background applied behind the list", await ev(() => /linear-gradient/.test(getComputedStyle(document.querySelector("#scroll")).backgroundImage) && getComputedStyle(document.querySelector("#view")).backgroundImage !== "none"));
  await page.locator("#uxDim").fill("60"); await page.locator("#uxDim").dispatchEvent("input"); await wait(450);
  ok("UX-01 dimming slider saved (Vikunja background brightness)", await ev(id => S.projects[id].theme.dim === 60, pid));
  ok("UX-01 dimming changes the scrim", await ev(() => /60%/.test(document.querySelector("#scroll").style.getPropertyValue("--ux-scrim"))));
  await page.setInputFiles('#modalWrap input[type=file][data-act-change="ux-bg-upload"]', { name: "beach.png", mimeType: "image/png", buffer: PNG }); await wait(500);
  ok("UX-01 uploaded photo becomes the background", await ev(id => /^img:/.test(S.projects[id].theme.bg) && /blob:|data:/.test(getComputedStyle(document.querySelector("#scroll")).backgroundImage), pid));
  ok("UX-01 photo tile listed in the dialog", await ev(() => document.querySelectorAll('#modalWrap [data-act="ux-bg-set"][data-v^="img:"]').length === 1));
  await page.setInputFiles('#modalWrap input[type=file][data-act-change="ux-bg-upload"]', { name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 10) }); await settle(page);
  ok("UX-01 photos over 5 MB are refused", (await ev(() => document.querySelector("#toasts").innerText)).includes("over 5 MB") && await ev(() => UX.imgMeta.length === 1));
  await ev(() => closeModal());
  const imgBg = await ev(id => S.projects[id].theme.bg, pid);
  ok("UX-01 project theme is part of the project record (syncs)", await ev(id => !!S.projects[id].theme, pid));
  await page.emulateMedia({ colorScheme: "dark" }); await settle(page);
  const lum = await ev(() => { const c = getComputedStyle(document.querySelector("#viewBody")).backgroundColor; const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = c.startsWith("color(") ? m.slice(0, 3).map(x => x * 255) : m; return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; });
  ok("UX-01 list card stays dark in the dark theme (readable)", lum < 0.25, lum);
  await page.emulateMedia({ colorScheme: "light" });
  // reload: the photo comes back from IndexedDB
  await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await ev(() => UX.ready); await ev(id => go("project-" + id), pid); await settle(page);
  ok("UX-01 photo kept on this device across reloads", await ev(bg => S.projects[Object.keys(S.projects).find(k => S.projects[k].name === "Food shop")].theme.bg === bg && /blob:/.test(getComputedStyle(document.querySelector("#scroll")).backgroundImage), imgBg));
  await ev(() => { delete S.settings.listThemes; S.settings.quickAddMode = "mindwtr"; S.settings.confirmDelete = false; });
  await ev(() => ACT["ux-theme"]({ dataset: {} })); await settle(page);
  await page.click('#modalWrap [data-act="ux-bg-set"][data-v="none"]'); await settle(page);
  ok("UX-01 None removes the background", await ev(id => !S.projects[id].theme && !document.body.classList.contains("ux-themed"), pid));
  await ev(() => closeModal());
  await ev(() => { go("inbox"); }); await settle(page);
  await ev(() => ACT["ux-theme"]({ dataset: {} })); await settle(page);
  await page.click('#modalWrap [data-act="ux-bg-set"][data-v="preset:c-purple"]'); await settle(page); await ev(() => closeModal());
  ok("UX-01 built-in lists keep their own colour theme (settings.listThemes)", await ev(() => S.settings.listThemes.inbox.bg === "preset:c-purple" && document.body.classList.contains("ux-themed")));
  await ev(() => go("next")); await settle(page);
  ok("UX-01 other lists are unaffected", await ev(() => !document.body.classList.contains("ux-themed")));
  ok("UX-01 listThemes, keyMap, editorLayout and qaTokens sync", await ev(() => ["listThemes", "keyMap", "editorLayout", "qaTokens"].every(k => TrellisSync.SYNC_KEYS.includes(k))));
  await ev(() => go("settings/appearance")); await settle(page);
  ok("UX-01 Settings → Appearance: List backgrounds with the My Day choice and photos", await ev(() => /List backgrounds/.test(document.querySelector("#viewBody").innerText) && !!document.querySelector('#viewBody [data-act="ux-theme"][data-route="myday"]') && document.querySelectorAll('#viewBody [data-act="ux-img-del"]').length === 1));
  await page.click('#viewBody [data-act="ux-img-del"]'); await page.click('#viewBody [data-act="ux-img-del"]'); await settle(page);
  ok("UX-01 photo deleted after a second click", await ev(() => UX.imgMeta.length === 0));

  /* ---------- UX-02 rich-text notes (Vikunja VK-T04) ---------- */
  const NOTES = "# Head\n\n**bold** and *it*\n\n- [ ] one\n- [x] two\n\n1. first\n2. second\n\n> quote\n\nSee [site](https://example.com)";
  await ev(() => Lazy.load("drawer")); // js/tasks/rich-text-edit.js
  ok("UX-02 Markdown → rich → Markdown round-trips", await ev(nt => UX.roundTrip(nt) === nt, NOTES), await ev(nt => UX.roundTrip(nt), NOTES));
  ok("UX-02 nested lists and code blocks round-trip", await ev(() => { const s = "- a\n  - b\n  - c\n- d\n\n```\nx = 1\n```"; return UX.roundTrip(s) === s; }), await ev(() => UX.roundTrip("- a\n  - b\n  - c\n- d\n\n```\nx = 1\n```")));
  ok("UX-02 round trip is stable for loose Markdown", await ev(() => { const a = UX.roundTrip("# T\ntext\n* x\n* y"); return UX.roundTrip(a) === a; }));
  const nid = await ev(nt => createTask({ title: "Notes task", status: "next", notes: nt }).id, NOTES);
  await ev(id => { go("next"); openDrawer(id); }, nid); await settle(page);
  ok("UX-02 notes header offers Rich text", await ev(() => !!document.querySelector('#drawer [data-act="ux-notes-mode"][data-v="rich"]')));
  await page.click('#drawer [data-act="ux-notes-mode"][data-v="rich"]'); await settle(page);
  ok("UX-02 WYSIWYG editor shown", await ev(() => !!document.querySelector("#drawer [contenteditable=true]#ux-rich")));
  ok("UX-02 headings, bold, lists, checklists, quote and links rendered", await ev(() => { const e = document.querySelector("#ux-rich"); return !!(e.querySelector("h1") && e.querySelector("strong") && e.querySelector("em") && e.querySelector("ol li") && e.querySelectorAll("input[type=checkbox]").length === 2 && e.querySelector("input:checked") && e.querySelector("blockquote") && e.querySelector('a[href="https://example.com"]')); }));
  await page.click("#ux-rich h1"); await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter"); await page.keyboard.type("## Plan"); await settle(page);
  ok("UX-02 '## ' turns the line into a heading while typing", await ev(() => !!document.querySelector("#ux-rich h2") && /Plan/.test(document.querySelector("#ux-rich h2").textContent)));
  await page.keyboard.press("Enter"); await page.keyboard.type("- milk"); await page.keyboard.press("Enter"); await page.keyboard.type("eggs"); await settle(page);
  await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await page.keyboard.type("Buy **fresh** bread"); await settle(page);
  const md1 = await ev(id => S.tasks[id].notes, nid);
  ok("UX-02 typed content saved as Markdown", /## Plan/.test(md1) && /- milk\n- eggs/.test(md1) && /Buy \*\*fresh\*\* bread/.test(md1), md1);
  ok("UX-02 existing content kept", md1.startsWith("# Head\n\n**bold** and *it*\n\n- [ ] one\n- [x] two"), md1);
  await page.locator("#ux-rich input[type=checkbox]").first().click(); await settle(page);
  ok("UX-02 ticking a checklist box in the editor saves [x]", /- \[x\] one/.test(await ev(id => S.tasks[id].notes, nid)));
  await page.keyboard.press("Control+End"); await page.keyboard.press("Enter"); await page.keyboard.type("[ ] call back"); await settle(page);
  ok("UX-02 '[ ] ' starts a checklist item", /- \[ \] call back/.test(await ev(id => S.tasks[id].notes, nid)), await ev(id => S.tasks[id].notes, nid));
  // toolbar: select the word "bread" and make it italic
  await ev(() => { const ed = document.querySelector("#ux-rich"); const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let nd; while ((nd = w.nextNode())) { const i = nd.nodeValue.indexOf("bread"); if (i >= 0) { const r = document.createRange(); r.setStart(nd, i); r.setEnd(nd, i + 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r); break; } } });
  await page.click('#drawer .ux-rt-bar [data-v="italic"]'); await settle(page);
  ok("UX-02 toolbar formatting saved", /\*bread\*/.test(await ev(id => S.tasks[id].notes, nid)), await ev(id => S.tasks[id].notes, nid));
  // paste Markdown text: converted to formatting
  await page.click("#ux-rich h1"); await page.keyboard.press("Control+End"); await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
  await ev(() => { const dt = new DataTransfer(); dt.setData("text/plain", "### Pasted\n- alpha\n- beta"); document.querySelector("#ux-rich").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await settle(page);
  ok("UX-02 pasted Markdown converted", await ev(() => !!document.querySelector("#ux-rich h3")) && /### Pasted/.test(await ev(id => S.tasks[id].notes, nid)) && /- alpha\n- beta/.test(await ev(id => S.tasks[id].notes, nid)));
  ok("UX-02 tests run with the CDN blocked (no DOMPurify)", await ev(() => !window.DOMPurify));
  await ev(() => { const dt = new DataTransfer(); dt.setData("text/html", '<b>safe</b><img src=x onerror="window.__xss=1"><script>window.__xss=2<\/script>'); dt.setData("text/plain", "safe text"); document.querySelector("#ux-rich").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await settle(page);
  // wave 8 (js/notes/editor.js, AFE-06): pasted HTML is sanitised by the editor's own allow-list and round-tripped through Markdown, so it no longer needs DOMPurify; formatting (bold) is kept, scripts and handlers never are.
  ok("UX-02 pasted HTML is sanitised without DOMPurify (bold kept, no image handler or script)", await ev(() => !document.querySelector("#ux-rich img, #ux-rich script") && !window.__xss) && /\*\*safe\*\*/.test(await ev(id => S.tasks[id].notes, nid)));
  const xid = await ev(() => createTask({ title: "XSS", status: "next", notes: '<img src=x onerror="window.__xss=3"> **x**' }).id);
  await ev(id => { S.ui.notesMode[id] = "rich"; openDrawer(id); }, xid); await settle(page);
  ok("UX-02 HTML in notes is shown as text, never run", await ev(() => !document.querySelector("#ux-rich img") && !window.__xss && /<img/.test(document.querySelector("#ux-rich").textContent)));
  await ev(id => openDrawer(id), nid); await settle(page);
  await page.click('#drawer [data-act="d-notes-mode"][data-v="edit"], #drawer [data-act="ux-notes-mode"][data-v="edit"]'); await settle(page);
  ok("UX-02 back to Markdown shows the same notes", await ev(id => document.querySelector("#d-notes") && document.querySelector("#d-notes").value === S.tasks[id].notes, nid));
  await ev(() => { S.settings.editorLayout = { notes: "rich" }; }); const rid = await ev(() => createTask({ title: "Fresh", status: "next", notes: "# Hi" }).id);
  await ev(id => openDrawer(id), rid); await settle(page);
  ok("UX-02 'Notes open in: Rich text' opens tasks in the rich editor", await ev(() => !!document.querySelector("#drawer [contenteditable=true]")));
  await ev(() => { delete S.settings.editorLayout; closeDrawer(); }); await settle(page);

  /* ---------- UX-03 task editor layout (Mindwtr 295) ---------- */
  await ev(() => go("settings/focus")); await settle(page);
  ok("UX-03 Settings → Focus & review: Task editor layout with In-row / Pop-up (SET-07)", await ev(() => /Task editor layout/.test(document.querySelector("#viewBody").textContent) && /In-row/.test(document.body.textContent) && /Pop-up/.test(document.body.textContent)));
  await page.uncheck('#viewBody [data-act-change="ux-el-show"][data-v="priority"]'); await settle(page);
  await page.uncheck('#viewBody [data-act-change="ux-el-show"][data-v="estimate"]'); await settle(page);
  ok("UX-03 hidden fields saved", await ev(() => S.settings.editorLayout.hidden.priority && S.settings.editorLayout.hidden.estimate));
  const lid = await ev(() => createTask({ title: "Layout me", status: "next" }).id), lid2 = await ev(() => createTask({ title: "Has prio", status: "next", priority: 3, estimate: 30 }).id);
  await ev(id => { go("next"); openDrawer(id); }, lid); await settle(page);
  await ev(() => { for (let i = 0; i < 5; i++) { const h = document.querySelector('#drawer .dsec:not(.open) .dsec-h'); if (!h) break; h.click(); } }); await settle(page);
  ok("UX-03 empty hidden field is not shown", await ev(() => { const b = document.querySelector('#drawer [data-act="d-prio"]'); return !b || b.offsetParent === null; }));
  ok("UX-03 'Show more fields' offered", /Show 2 more fields/.test(await ev(() => (document.querySelector("#drawer .ux-more") || {}).textContent || "")));
  await page.click('#drawer [data-act="ux-more"]'); await settle(page);
  ok("UX-03 Show more fields reveals them", await ev(() => { const b = document.querySelector('#drawer [data-act="d-prio"]'); return !!b && b.offsetParent !== null; }));
  await ev(id => openDrawer(id), lid2); await settle(page);
  ok("UX-03 a hidden field with a value still shows", await ev(() => { const b = document.querySelector('#drawer [data-act="d-prio"]'); return !!b && b.offsetParent !== null && !document.querySelector("#drawer .ux-more"); }));
  await ev(() => { closeDrawer(); go("settings/focus"); }); await settle(page);
  await page.click('#viewBody [data-act="ux-el-move"][data-v="field:due:1"]'); await settle(page);
  await page.click('#viewBody [data-act="ux-el-move"][data-v="sec:details:-1"]'); await page.click('#viewBody [data-act="ux-el-move"][data-v="sec:details:-1"]'); await settle(page);
  ok("UX-03 field and section order saved", await ev(() => { const e = S.settings.editorLayout; return e.fields.indexOf("planned") < e.fields.indexOf("due") && e.order[0] === "details"; }), await ev(() => S.settings.editorLayout));
  await ev(id => { go("next"); openDrawer(id); }, lid2); await settle(page);
  await ev(() => { for (let i = 0; i < 5; i++) { const h = document.querySelector('#drawer .dsec:not(.open) .dsec-h'); if (!h) break; h.click(); } }); await settle(page);
  ok("UX-03 drawer follows the field order", await ev(() => { const a = document.querySelector("#d-planned"), b = document.querySelector("#d-due"); return a && b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  ok("UX-03 drawer follows the section order", await ev(() => [...document.querySelectorAll("#drawer .dsecs > .dsec")].map(s => s.dataset.dsec).join() === "basic,details,scheduling,organization"), await ev(() => [...document.querySelectorAll("#drawer .dsecs > .dsec")].map(s => s.dataset.dsec).join()));
  await ev(() => { S.settings.editorLayout.mode = "popup"; saveSettings(); }); await ev(id => openDrawer(id), lid2); await settle(page);
  const box = await page.locator("#drawer").boundingBox();
  ok("UX-03 Pop-up editor is centred", box && box.x > 100 && box.x + box.width < 1180 && box.y > 0 && box.width > 600, box);
  await ev(() => { closeDrawer(); S.settings.editorLayout.mode = "inrow"; saveSettings(); }); await settle(page);
  await page.click(`#viewBody .row[data-id="${lid}"] .row-title`).catch(() => ev(id => openDrawer(id), lid)); await settle(page);
  ok("UX-03 In-row editor opens right under the task's row", await ev(id => { const dr = document.querySelector("#drawer"), row = document.querySelector(`#viewBody .row[data-id="${id}"]`), gap = row && row.nextElementSibling; if (!dr || dr.hidden || !gap || !gap.classList.contains("ux-inrow-gap") || dr.parentElement.id !== "scroll") return false; const rr = row.getBoundingClientRect(), dd = dr.getBoundingClientRect(); return Math.abs(dd.top - rr.bottom) < 24 && Math.abs(dd.left - rr.left) < 2 && Math.abs(gap.offsetHeight - dr.offsetHeight - 12) < 3; }, lid));
  ok("UX-03 In-row editor has no scrim", await ev(() => getComputedStyle(document.querySelector("#scrim")).display === "none"));
  await ev(() => closeDrawer()); await settle(page);
  ok("UX-03 closing removes the in-row gap", await ev(() => !document.querySelector(".ux-inrow-gap")));
  await ev(() => go("settings/focus")); await settle(page); await page.click('#viewBody [data-act="ux-el-reset"]'); await settle(page);
  await ev(id => { go("next"); openDrawer(id); }, lid); await settle(page);
  ok("UX-03 reset puts the side panel back", await ev(() => !S.settings.editorLayout && document.querySelector("#drawer").parentElement === document.body && document.body.dataset.uxEditor === "panel"));
  await ev(() => closeDrawer());

  /* ---------- UX-04 quick add: inline highlighting, click to keep literal, token switches (Todoist 4/16, SP-C15/C16) ---------- */
  const MODES = [["mindwtr", "Call Ana @phone #work /due:friday", ["context", "tag", "date"]], ["todoist", "Buy milk tomorrow p1 @shop", ["date", "priority", "tag"]], ["vikunja", "Fix bug *work !3 tomorrow", ["tag", "priority", "date"]],
    ["trellis", "Call Ana fri 3pm @phone p2", ["date", "context", "priority"]], ["ticktick", "Pay rent #home !high tomorrow", ["tag", "priority", "date"]], ["superprod", "Write docs #docs 30m @tomorrow", ["tag", "estimate", "date"]]];
  for (const [mode, text, kinds] of MODES) {
    await ev(m => { S.settings.quickAddMode = m; go("inbox"); }, mode); await wait(150);
    await page.fill("#qa", text); await wait(150);
    const got = await ev(() => [...document.querySelectorAll("#qa")[0].parentElement.querySelectorAll("mark.qa-hl")].map(m => m.dataset.kind));
    ok(`UX-04 ${mode}: recognised tokens highlighted inline`, kinds.every(k => got.includes(k)) && got.length === kinds.length, got);
  }
  await ev(() => { S.settings.quickAddMode = "todoist"; go("inbox"); }); await wait(150);
  await page.fill("#qa", "Buy milk tomorrow p1 @shop"); await wait(150);
  ok("UX-04 R4: highlight elements inside the composer", await ev(() => document.querySelector("#qa").parentElement.querySelectorAll('mark, .qa-hl, .hl, [class*="highlight"]').length) > 0);
  ok("UX-04 highlight sits exactly over the typed word", await ev(() => { const ta = document.querySelector("#qa").getBoundingClientRect(); const m = document.querySelector("#qaForm mark.qa-hl").getBoundingClientRect(); return m.top >= ta.top - 1 && m.bottom <= ta.bottom + 1 && m.left >= ta.left && m.right <= ta.right; }));
  await page.fill("#qa", "Read paper tomorrow"); await wait(150);
  const mk = await page.locator('#qaForm mark.qa-hl[data-kind="date"]').boundingBox();
  await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2); await wait(150);
  ok("UX-04 clicking a highlighted token un-highlights it (Todoist 16)", await ev(() => !document.querySelector("#qaForm mark.qa-hl") && !!document.querySelector("#qaForm .ux-lit")));
  ok("UX-04 preview no longer shows the date", !/Tomorrow/.test(await ev(() => document.querySelector("#qaPreview").textContent)));
  await page.click("#qa"); await page.keyboard.press("Home"); await page.keyboard.type("Re-"); await wait(150);
  ok("UX-04 the plain-text choice follows edits before it", await ev(() => (document.querySelector("#qaForm .ux-lit") || {}).textContent === "tomorrow"));
  await page.keyboard.press("Enter"); await wait(250);
  const lt = await ev(() => Object.values(S.tasks).find(t => /paper/.test(t.title)));
  ok("UX-04 the token stays literal in the saved title", lt && lt.title === "Re-Read paper tomorrow" && !lt.planned && !lt.due, lt && [lt.title, lt.planned, lt.due]);
  await page.fill("#qa", "Ship it tomorrow"); await wait(150);
  ok("UX-04 a new entry highlights again", await ev(() => !!document.querySelector('#qaForm mark.qa-hl[data-kind="date"]') && !document.querySelector("#qaForm .ux-lit")));
  const mk2 = await page.locator('#qaForm mark.qa-hl[data-kind="date"]').boundingBox();
  await page.mouse.click(mk2.x + 3, mk2.y + mk2.height / 2); await wait(120);
  const lit2 = await page.locator("#qaForm .ux-lit").boundingBox();
  await page.mouse.click(lit2.x + 3, lit2.y + lit2.height / 2); await wait(120);
  ok("UX-04 clicking the plain-text word again re-highlights it", await ev(() => !!document.querySelector('#qaForm mark.qa-hl[data-kind="date"]')));
  await page.fill("#qa", "");
  await ev(() => openCapture("Call @home")); await wait(250);
  ok("UX-04 capture sheet input highlights too", await ev(() => !!document.querySelector("#capText").parentElement.querySelector("mark.qa-hl")));
  await ev(() => closeCapture()); await settle(page);
  await ev(() => go("settings/quickadd")); await settle(page);
  ok("UX-04 Settings → Quick add has per-token switches (SP-C15)", await ev(() => /tag syntax/i.test(document.querySelector("#viewBody").innerText) && /priority syntax/i.test(document.querySelector("#viewBody").innerText) && /deadline syntax/i.test(document.querySelector("#viewBody").innerText)));
  await page.uncheck('#viewBody [data-act-change="ux-qa-tok"][data-v="date"]'); await settle(page);
  ok("UX-04 switch saved", await ev(() => S.settings.qaTokens.date === false));
  await ev(() => { go("inbox"); }); await settle(page);
  await page.fill("#qa", "Call mum tomorrow p1"); await wait(150); // the highlights are drawn after a pause in typing
  ok("UX-04 a switched-off kind is not highlighted", await ev(() => [...document.querySelectorAll("#qaForm mark.qa-hl")].map(m => m.dataset.kind).join() === "priority"));
  await page.keyboard.press("Enter"); await settle(page);
  const t2 = await ev(() => Object.values(S.tasks).find(t => /^Call mum/.test(t.title)));
  ok("UX-04 a switched-off kind stays in the title", t2 && t2.title === "Call mum tomorrow" && !t2.planned && !t2.due && t2.priority === 4, t2 && [t2.title, t2.planned, t2.priority]);
  await ev(() => { S.settings.quickAddMode = "mindwtr"; S.settings.qaTokens = { tag: false }; });
  const t3 = await ev(() => quickAdd("Pay #bills @home", { status: "inbox" }, { silent: true }));
  ok("UX-04 tag switch off (Mindwtr #tag stays literal, @context still parsed)", t3.title === "Pay #bills" && !(t3.tags || []).length && (t3.contexts || []).includes("home"), [t3.title, t3.tags, t3.contexts]);
  await ev(() => { S.settings.qaTokens = {}; S.settings.qaHighlight = false; go("inbox"); }); await settle(page);
  await page.fill("#qa", "Call Ana @phone"); await settle(page);
  ok("UX-04 highlighting can be turned off", await ev(() => !document.querySelector("#qaForm mark.qa-hl")));
  await page.fill("#qa", ""); await ev(() => { delete S.settings.qaHighlight; });

  /* ---------- UX-05 per-key rebinding (SP-K07, OmniFocus 74) and the MS To Do preset (MS To Do 56) ---------- */
  await ev(() => go("settings/keyboard")); await settle(page);
  ok("UX-05 rebinding UI in Settings → Keyboard (SP-K07)", await ev(() => document.querySelectorAll('#viewBody [data-act="ux-rebind"]').length >= 25 && /Customise shortcuts/.test(document.querySelector("#viewBody").innerText)));
  ok("UX-05 keymap actions registered (OF-keys-rebind)", await ev(() => Object.keys(ACT).some(k => /keymap/.test(k))));
  await page.click('#viewBody [data-act="ux-rebind"][data-v="complete"]'); await settle(page);
  ok("UX-05 recording state shown", /Press a key/.test(await ev(() => document.querySelector('#viewBody [data-kact="complete"]').innerText)));
  await page.keyboard.press("Shift+KeyD"); await settle(page);
  ok("UX-05 new key recorded and saved (synced settings.keyMap)", await ev(() => S.settings.keyMap.complete === "D"));
  ok("UX-05 row marked as custom", await ev(() => document.querySelector('#viewBody [data-kact="complete"]').classList.contains("custom") && /Shift\+D/.test(document.querySelector('#viewBody [data-kact="complete"] .ux-kkey').textContent)));
  const ka = await ev(() => createTask({ title: "Key A", status: "next" }).id), kb = await ev(() => createTask({ title: "Key B", status: "next" }).id);
  await ev(() => go("next")); await settle(page);
  const hl = async id => { await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id); rows.forEach((r, i) => r.classList.toggle("kb", i === S.kb)); document.activeElement && document.activeElement.blur(); }, id); };
  await hl(ka); await page.keyboard.press("Shift+KeyD"); await settle(page);
  ok("UX-05 the new key runs the action", await ev(id => S.tasks[id].status === "done", ka));
  await hl(kb); await page.keyboard.press("e"); await settle(page);
  ok("UX-05 the old default key no longer runs it", await ev(id => S.tasks[id].status !== "done", kb));
  await ev(() => go("settings/keyboard")); await settle(page);
  await page.click('#viewBody [data-act="ux-rebind"][data-v="add"]'); await page.keyboard.press("j"); await settle(page);
  ok("UX-05 conflict warning", /Same key as Next task/.test(await ev(() => document.querySelector('#viewBody [data-kact="add"]').innerText)));
  await page.click('#viewBody [data-act="ux-rebind"][data-v="add"]'); await page.keyboard.press("Escape"); await settle(page);
  ok("UX-05 Escape cancels recording", await ev(() => S.settings.keyMap.add === "j" && !UX.rec));
  await ev(() => { S.settings.keyMap = Object.assign({}, S.settings.keyMap, { add: "Ctrl+n" }); refreshSettings(); }); await wait(100);
  ok("UX-05 browser-reserved keys are flagged", /Browsers keep this key/.test(await ev(() => document.querySelector('#viewBody [data-kact="add"]').innerText)));
  await page.click('#viewBody [data-act="ux-keymap-reset"][data-v="add"]'); await settle(page);
  ok("UX-05 reset one key", await ev(() => !("add" in S.settings.keyMap)));
  await page.click('#viewBody [data-act="ux-keymap-clear"][data-v="delete"]'); await settle(page);
  ok("UX-05 remove a key", await ev(() => S.settings.keyMap.delete === ""));
  await ev(() => helpModal()); await settle(page);
  ok("UX-05 help sheet lists your keys", /Your keys/.test(await ev(() => document.querySelector("#modalWrap").textContent)) && /Shift\+D/.test(await ev(() => document.querySelector("#modalWrap").textContent)));
  await ev(() => closeModal());
  await page.click('#viewBody [data-act="ux-keymap-reset-all"]'); await page.click('#viewBody [data-act="ux-keymap-reset-all"]'); await settle(page);
  ok("UX-05 reset all keys (two clicks)", await ev(() => Object.keys(S.settings.keyMap).length === 0));
  // custom keys win over a preset's keys
  await ev(() => { S.settings.keyPreset = "todoist"; S.settings.keyMap = { complete: "y" }; go("next"); }); await settle(page);
  const kc = await ev(() => createTask({ title: "Key C", status: "next" }).id); await settle(page);
  await hl(kc); await page.keyboard.press("y"); await settle(page);
  ok("UX-05 custom key beats the Todoist preset's own key", await ev(id => S.tasks[id].status === "done", kc));
  await ev(() => { S.settings.keyMap = {}; });
  // Microsoft To Do preset
  await ev(() => go("settings/keyboard")); await settle(page);
  ok("UX-05 Microsoft To Do preset offered (Q56)", await ev(() => !!KP.P.mstodo && !!document.querySelector('#viewBody select[data-k="keyPreset"] option[value="mstodo"]')));
  await page.selectOption('#viewBody select[data-k="keyPreset"]', "mstodo"); await settle(page);
  ok("UX-05 preset chosen", await ev(() => S.settings.keyPreset === "mstodo"));
  const kd = await ev(() => createTask({ title: "Key D", status: "next" }).id);
  await ev(() => go("next")); await settle(page);
  await hl(kd); await page.keyboard.press("Alt+KeyT"); await settle(page);
  ok("UX-05 To Do: Alt+T (Ctrl+T) adds to My Day", await ev(id => S.tasks[id].myDay === today(), kd));
  await hl(kd); await page.keyboard.press("Control+KeyD"); await settle(page);
  ok("UX-05 To Do: Ctrl+D completes", await ev(id => S.tasks[id].status === "done", kd));
  await page.keyboard.press("Alt+KeyN"); await settle(page);
  ok("UX-05 To Do: Alt+N (Ctrl+N) focuses new task", await ev(() => document.activeElement && document.activeElement.id === "qa"));
  await ev(() => document.activeElement.blur());
  await page.keyboard.press("Alt+Digit2"); await settle(page);
  ok("UX-05 To Do: Alt+2 opens Important", await ev(() => S.route === "important"));
  await ev(() => { window.__sync = 0; const o = window.manualSync; window.manualSync = () => { window.__sync++; }; window.__restoreSync = () => { window.manualSync = o; }; });
  await page.keyboard.press("F5"); await settle(page);
  ok("UX-05 To Do: F5 syncs instead of reloading", await ev(() => window.__sync === 1 && S.route === "important"));
  await ev(() => window.__restoreSync());
  await page.keyboard.press("Control+KeyF"); await settle(page);
  ok("UX-05 To Do: Ctrl+F searches", await ev(() => document.activeElement && document.activeElement.id === "search"));
  await ev(() => { document.activeElement.blur(); helpModal(); }); await settle(page);
  ok("UX-05 To Do help sheet", /Microsoft To Do preset/.test(await ev(() => document.querySelector("#modalWrap").innerText)) && /Ctrl\+D/.test(await ev(() => document.querySelector("#modalWrap").innerText)));
  await ev(() => { closeModal(); S.settings.keyPreset = "standard"; });

  /* ---------- UX-06 phone width, both themes ---------- */
  await page.setViewportSize({ width: 400, height: 800 });
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const r of ["settings/keyboard", "settings/focus", "settings/quickadd", "settings/appearance", "myday"]) {
      await ev(r => go(r), r); await settle(page);
      ok(`UX-06 ${r} fits 400px (${scheme})`, await ev(() => document.documentElement.scrollWidth <= 401 && document.querySelector("#scroll").scrollWidth <= 401), await ev(() => [document.documentElement.scrollWidth, document.querySelector("#scroll").scrollWidth]));
    }
    await ev(() => ACT["ux-theme"]({ dataset: { route: "myday" } })); await settle(page);
    ok(`UX-06 theme dialog fits 400px (${scheme})`, await ev(() => { const m = document.querySelector("#modalWrap .modal"); return m && m.getBoundingClientRect().right <= 401 && m.scrollWidth <= m.clientWidth + 1; }));
    await saveShot(page, `ui-extra-theme-400-${scheme}.png`);
    await ev(() => closeModal());
  }
  await ev(() => { go("inbox"); S.settings.quickAddMode = "todoist"; }); await settle(page); await page.fill("#qa", "Buy milk tomorrow p1 @shop"); await settle(page);
  ok("UX-06 highlight aligned at phone width", await ev(() => { const ta = document.querySelector("#qa").getBoundingClientRect(); return [...document.querySelectorAll("#qaForm mark.qa-hl")].every(m => { const r = m.getBoundingClientRect(); return r.left >= ta.left - 1 && r.right <= ta.right + 1 && r.top >= ta.top - 1 && r.bottom <= ta.bottom + 1; }); }));

  ok("no page errors", errors.length === 0, errors);
  await browser.close();
  console.log(`ui-extra smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
