/* Wave 11 notes (wave11-notes.js (now js/notes/note-text.js, js/notes/templates-and-daily-ui.js, js/notes/templates-and-daily.js, js/notes/wikilinks.js) + surgical edits in js/notes/zettel.js, js/notes/pages.js, js/notes/editor.js), ids W11N-xx,
   cited in docs/benchmarks/FULL-ZETTELKASTEN.md and FULL-APPFLOWY.md (row 170).
   Run: node app/test/wave11-notes.smoke.js   (ONLY=W11N-03 runs one) */
"use strict";
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = process.env.W11N_APP || "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id === x)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.dark ? "dark" : "light" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p); await p.evaluate(() => Lazy.load("editor")); // pages, wiki links and the slip-box note tools: the Lazy group "editor"
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    if (o.zk) await ev(() => { ZK.setCfg({ on: true }); ZK.test.popDelay = 0; });
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const ED = "#viewBody .afp-body .afp-seg [contenteditable=true]";
/** Click at the end of the page's first editor and type (keys like "Enter" are pressed). */
async function typeIn(p, parts, idx = 0) {
  await p.waitForSelector(ED, { timeout: 5000 }); const els = await p.$$(ED); const el = els[Math.min(idx, els.length - 1)];
  await el.click(); await p.keyboard.press("Control+End");
  for (const x of [].concat(parts)) { if (/^(Enter|ArrowDown|ArrowUp|Tab|Escape|Backspace|Shift\+Enter)$/.test(x)) await p.keyboard.press(x); else await p.keyboard.type(x, { delay: 15 }); await p.waitForTimeout(40); }
  await p.waitForTimeout(250);
}
const blur = p => p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
const body = (ev, id) => ev(id => AFP.get(id).body, id);
const noHScroll = ev => ev(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.getElementById("scroll").scrollWidth <= document.getElementById("scroll").clientWidth + 1);

(async () => {
  browser = await chromium.launch();

  /* W11N-01 (rows 88, 89): templates with variables, per-type defaults for slip-box notes, new page / note from a template,
     the editor's "Template" slash command, {{cursor}} places the caret. */
  await T("W11N-01", async ({ p, ev, ok, wait, go }) => {
    const x = await ev(() => { const C = W11N.core; const d = new Date(2026, 10, 17, 9, 5, 7); const r = C.expand("{{date}} {{time}} {{date:dddd D MMMM YYYY}} {{date:[week] ww, YY/M/D hh:mm A}} {{title}} {{id}} {{ unknown }} [{{cursor}}] {{cursor}}", { date: d, title: "My note", id: "202611170905", lang: "en" }); return r; });
    ok(x.text === "2026-11-17 09:05 Tuesday 17 November 2026 week 47, 26/11/17 09:05 AM My note 202611170905 {{ unknown }} [] " && x.cursor === x.text.indexOf("[]") + 1, "variables {{date}}, {{time}}, {{date:FORMAT}}, {{title}}, {{id}}; {{cursor}} is removed and its place returned: " + JSON.stringify(x.text) + " @" + x.cursor);
    // starter templates from Settings; they become the defaults
    await go("settings/general"); await wait(200);
    // the section loads with its Lazy group (w11n, js/notes/templates-and-daily-ui-section.js) after the page is drawn
    await p.waitForFunction(() => !!document.querySelector('#viewBody select[data-act-change="w11n-set-def"][data-what="daily"]'), null, { timeout: 8000 }).catch(() => {});
    ok(await ev(() => !!document.querySelector('#viewBody select[data-act-change="w11n-set-def"][data-what="daily"]')), "Settings has a Templates and daily notes section");
    await p.click('#viewBody [data-act="w11n-starters"]'); await wait(300);
    const st = await ev(() => ({ n: W11N.templates().length, box: !!W11N.templates()[0] && AFP.get(W11N.templates()[0].parentId).tplBox === true, daily: (W11N.dailyTpl() || {}).title, meeting: W11N.templates().some(t => t.title === "Meeting") }));
    ok(st.n === 6 && st.box && st.daily === "Daily note" && st.meeting, "“Add starter templates” makes 6 template pages under the Templates page: " + JSON.stringify(st));
    // per-type defaults (Zettelkasten mode)
    await ev(() => ZK.setCfg({ on: true })); await go("settings/general"); await wait(200);
    const sel = await ev(() => [...document.querySelectorAll('#viewBody select[data-act-change="w11n-set-def"]')].map(s => s.dataset.what + "=" + (s.selectedOptions[0] || {}).textContent));
    ok(sel.join("|") === "fleeting=Fleeting note|literature=Literature note|permanent=Permanent note|structure=Structure note|daily=Daily note", "each note type has a default template, and daily notes too: " + sel.join("|"));
    const custom = await ev(() => { const t = AFP.create({ title: "Idea card", body: "Card {{title}}\n\nID {{id}}, {{date:D MMM YYYY}}\n\n{{cursor}}\n\n## Sources", parentId: W11N.tplBox().id }); return t.id; });
    await p.selectOption('#viewBody select[data-what="fleeting"]', custom); await wait(200);
    ok(await ev(id => W11N.tplFor("fleeting").id === id && !W11N.templates().some(t => t.id !== id && (t.tpl.types || []).includes("fleeting")), custom), "choosing another template moves the default (one template per type)");
    // a new fleeting note from the slip box uses it, with the caret at {{cursor}}
    await go("zk"); await p.click('[data-act="zk-new"] >> visible=true'); await wait(700);
    const nn = await ev(() => { const p = AFP.get(String(S.route).slice(5)); return { body: p.body, id: p.zk.id, focus: document.activeElement && document.activeElement.dataset.afpTitle === p.id }; });
    ok(nn.body === "Card\n\nID 202611171000, 17 Nov 2026\n\n## Sources" && !nn.body.includes("\u2063"), "a new fleeting note starts from its type's template, variables filled, cursor marker gone: " + JSON.stringify(nn.body));
    ok(nn.focus, "an untitled note still asks for its title first");
    await p.keyboard.type("Fresh idea"); await p.keyboard.press("Enter"); await wait(200); await p.keyboard.type("typed at the cursor"); await wait(500); await blur(p); await wait(300);
    ok(/ID 202611171000, 17 Nov 2026\n\ntyped at the cursor\n\n## Sources/.test(await ev(() => AFP.get(String(S.route).slice(5)).body)), "Enter in the title jumps to the {{cursor}} place: " + JSON.stringify(await ev(() => AFP.get(String(S.route).slice(5)).body)));
    // new page / note from a template (palette command → modal)
    await p.keyboard.press("Control+k"); await wait(200); await p.keyboard.type("New page from a template"); await wait(250); await p.keyboard.press("Enter"); await wait(300);
    ok(await ev(() => !!document.getElementById("w11n-tpl-title") && !!document.querySelector('[data-act="w11n-tpl-make"]')), "the palette command opens “New page from a template”");
    await p.fill("#w11n-tpl-title", "Weekly sync"); await p.selectOption("#w11n-tpl-kind", "page");
    await p.click('[data-act="w11n-tpl-make"]:has-text("Meeting")'); await wait(600);
    const pg = await ev(() => { const p = AFP.get(String(S.route).slice(5)); return { title: p.title, body: p.body, zk: !!p.zk, sel: (() => { const s = getSelection(); const n = s.rangeCount && s.getRangeAt(0).startContainer; const el = n && (n.nodeType === 1 ? n : n.parentElement); return el ? el.closest("p,h2,li") && el.closest("p,h2,li").previousElementSibling && el.closest("p,h2,li").previousElementSibling.textContent : ""; })() }; });
    ok(pg.title === "Weekly sync" && !pg.zk && pg.body.startsWith("Tuesday 17 November 2026, 10:00\n\n## Notes\n\n## Actions") && pg.sel === "Notes", "a page from the Meeting template: title, {{date:FORMAT}}, caret under Notes: " + JSON.stringify(pg));
    await ev(() => W11N.tplModal({ kind: "note" })); await wait(200);
    await p.fill("#w11n-tpl-title", "On sources"); await p.selectOption("#w11n-tpl-kind", "note:literature"); await p.click('[data-act="w11n-tpl-make"]:has-text("Literature note")');
    ok(await until(p, () => { const p = AFP.get(String(S.route).slice(5)); return p.zk && p.zk.type === "literature" && p.title === "On sources" && /^## Source\n\n- Author: ?\n- Title: ?\n\n## In my own words/.test(p.body); }), "“New note from template” makes a slip-box note of the chosen type");
    // the slash command inserts a template into the open page
    const host = await ev(() => { const p = AFP.create({ title: "Slash host", body: "Intro" }); go("page-" + p.id); return p.id; }); await wait(400);
    await typeIn(p, ["Enter", "/templ"]); await wait(250);
    await p.keyboard.press("Enter"); await wait(300);
    ok(await ev(() => !!document.querySelector('[data-act="w11n-tpl-ins"]')), "the editor's slash menu offers Template");
    await p.click('[data-act="w11n-tpl-ins"]:has-text("Permanent note")'); await wait(500); await p.keyboard.type("Claim"); await wait(400); await blur(p); await wait(300);
    const hb = await body(ev, host);
    ok(/^Intro\n\nClaim\n\n## Related notes\n\n-/.test(hb), "the template is inserted at the caret and the caret sits at {{cursor}}: " + JSON.stringify(hb));
    // the template page itself explains the variables and its defaults
    await go("page-" + custom); await wait(200);
    ok(await ev(() => /\{\{date\}\}/.test(document.querySelector(".w11n-tplpanel").textContent) && document.querySelector('.w11n-tplpanel input[data-what="fleeting"]').checked), "a template page shows the variables and what it is the default for");
  });

  /* W11N-02 (row 90): daily notes: command + shortcut, template, previous / next day, a day without a note, calendar picker,
     the day's completed and planned tasks; the title format setting. */
  await T("W11N-02", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { W11N.addStarters(); const a = createTask({ title: "Write report", planned: "2026-11-17" }); const b = createTask({ title: "Pay rent", due: "2026-11-17" }); const c = createTask({ title: "Buy milk" }); completeTask(c.id); const d = createTask({ title: "Old thing", planned: "2026-11-20" }); void a; void b; void d; });
    await go("inbox"); await p.keyboard.press("Alt+Shift+J"); await wait(600);
    const d1 = await ev(() => { const p = AFP.get(String(S.route).slice(5)); return p && { title: p.title, daily: p.daily, parent: AFP.get(p.parentId).dailyBox && AFP.get(p.parentId).title, body: p.body }; });
    ok(d1 && d1.title === "2026-11-17" && d1.daily === "2026-11-17" && d1.parent === "Daily notes" && /^## Plan\n\n## Log$/.test(d1.body.trim()), "Alt+Shift+J opens today's note under Daily notes, made from the daily template: " + JSON.stringify(d1));
    const tasks = await ev(() => ({ pl: [...document.querySelectorAll('.w11n-daytasks [data-w11n-part="planned"] .row')].map(r => r.textContent), dn: [...document.querySelectorAll('.w11n-daytasks [data-w11n-part="done"] .row')].map(r => r.textContent) }));
    ok(tasks.pl.length === 2 && tasks.pl.some(t => t.includes("Write report")) && tasks.pl.some(t => t.includes("Pay rent")) && tasks.dn.length === 1 && tasks.dn[0].includes("Buy milk"), "the daily note lists the day's planned / due tasks and the tasks completed that day: " + JSON.stringify(tasks));
    const id1 = await ev(() => String(S.route).slice(5));
    // each day button names its day (data-v): click the next one only once the bar has been redrawn for the day it went to
    // (CI WebKit: a second click on the old bar went to the same day again, so "Previous day" stopped a day short)
    const hop = async btn => { const r0 = await ev(() => String(S.route)); await p.click("#viewBody .w11n-daybar " + btn); await until(p, r0 => String(S.route) !== r0, r0); await settle(p); };
    await p.keyboard.press("Alt+Shift+J"); await wait(400);
    ok(await ev(id => String(S.route) === "page-" + id && AFP.pages().filter(p => p.daily === "2026-11-17").length === 1, id1), "the command opens the same note again (no duplicate)");
    await hop(".w11n-next");
    ok(await until(p, () => String(S.route) === "w11n-day-2026-11-18" && /There is no note for this day yet/.test(document.querySelector("#viewBody").textContent)), "Next day goes to a day without a note, which offers to create it");
    await hop(".w11n-next"); await hop(".w11n-next");
    ok(await until(p, () => String(S.route) === "w11n-day-2026-11-20" && [...document.querySelectorAll('.w11n-daytasks [data-w11n-part="planned"] .row')].some(r => r.textContent.includes("Old thing"))), "a day without a note still lists that day's planned tasks");
    await p.click('#viewBody [data-act="w11n-day-new"]');
    ok(await until(p, () => { const p = AFP.get(String(S.route).slice(5)); return p && p.daily === "2026-11-20" && p.title === "2026-11-20"; }), "“Create the note” makes that day's note");
    await hop(".w11n-prev"); await hop(".w11n-prev"); await hop(".w11n-prev");
    ok(await until(p, id => String(S.route) === "page-" + id, id1), "Previous day walks back to the existing note");
    await p.click('#viewBody .w11n-daybar [data-act="w11n-cal"]'); await wait(300);
    const cal = await ev(() => ({ has: [...document.querySelectorAll("#w11n-cal .w11n-cd.has")].map(b => b.dataset.v), now: (document.querySelector("#w11n-cal .w11n-cd.now") || {}).dataset }));
    ok(cal.has.join() === "2026-11-17,2026-11-20" && cal.now && cal.now.v === "2026-11-17", "the calendar picker marks days that have a note and today: " + JSON.stringify(cal));
    await p.click('#w11n-cal [data-act="w11n-cal"][aria-label="Previous month"]');
    ok(await until(p, () => document.querySelector("#w11n-cal").dataset.ym === "2026-10"), "the calendar moves between months");
    await p.click('#w11n-cal [data-v="2026-10-03"]');
    ok(await until(p, () => String(S.route) === "w11n-day-2026-10-03"), "a click opens that day");
    // title format setting
    await go("settings/general"); await wait(200);
    await p.fill('#viewBody input[data-act-change="w11n-set-fmt"]', "dddd D MMMM YYYY"); await p.press('#viewBody input[data-act-change="w11n-set-fmt"]', "Tab"); await wait(300);
    await ev(() => W11N.openDay("2026-11-21", { create: true }));
    ok(await until(p, () => AFP.get(String(S.route).slice(5)).title === "Saturday 21 November 2026"), "the daily note title format is configurable");
    ok(await ev(() => !!document.querySelector('#side [data-nav-group="afp-pages"] [data-act="w11n-today"]')), "the Pages sidebar section has a Today's note button");
    // the new note's editor can take the focus a moment after it is drawn, and then catches Ctrl+K: press again until the palette opens
    for (let k = 0; k < 3; k++) { await blur(p); await p.keyboard.press("Control+k"); if (await until(p, () => !!document.querySelector("#pl-pal-list"), undefined, 2000)) break; }
    await p.keyboard.type("Today's note");
    ok(await until(p, () => [...document.querySelectorAll("#pl-pal-list *")].some(x => /Today's note/.test(x.textContent))), "the command palette lists Today's note: " + await ev(() => { const l = document.querySelector("#pl-pal-list"); return l ? l.textContent.slice(0, 200) : "no palette; focus " + (document.activeElement && document.activeElement.className); }));
  });

  /* W11N-03 (row 23): the inline [[ picker: no modal, fuzzy search of titles / IDs / aliases, arrows + Enter, "Create note". */
  await T("W11N-03", async ({ p, ev, ok, wait, go }) => {
    const [a, b, host] = await ev(() => [AFP.create({ title: "Supplier contacts" }).id, AFP.create({ title: "Support rota" }).id, AFP.create({ title: "Renovation" }).id]);
    await go("page-" + host); await typeIn(p, ["See [["]);
    let st = await ev(() => ({ inline: !!document.querySelector("#w11n-lp"), modal: !!document.getElementById("afp-pq") || !document.getElementById("modalWrap").hidden }));
    ok(st.inline && !st.modal, "typing [[ opens an inline list at the caret, not a modal");
    await p.keyboard.type("sppl"); await wait(250);
    let items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items[0].startsWith("Supplier contacts") && items.some(t => /Create page “sppl”/.test(t)), "fuzzy matching: “sppl” finds Supplier contacts; a Create item ends the list: " + JSON.stringify(items));
    await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.type("su"); await wait(250);
    items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    const second = items[1].replace(/Renovation$/, "");
    await p.keyboard.press("ArrowDown");
    ok(await until(p, () => document.querySelector("#w11n-lp .w11n-lp-i.on").dataset.i === "1"), "ArrowDown moves the highlight");
    await p.keyboard.press("Enter"); await wait(400); await blur(p); await wait(200);
    const want = second.startsWith("Support") ? b : a;
    ok(await ev(([h, w]) => new RegExp("^See \\[\\[page:" + w + "\\|S[a-z ]+\\]\\]$").test(AFP.get(h).body.trim()) && !document.querySelector("#w11n-lp"), [host, want]), "Enter inserts the highlighted page as a rename-safe mention: " + await body(ev, host));
    ok(await ev(w => !!document.querySelector(`#viewBody .afp-mention[data-route="page-${w}"]`), want), "the mention becomes a chip right away");
    // Escape closes without inserting
    await typeIn(p, [" [[rot", "Escape"]); await wait(150);
    ok(await ev(() => !document.querySelector("#w11n-lp")), "Escape closes the list");
    // Zettelkasten mode: IDs, aliases, [[ID Title]] form, Create note makes a slip-box note
    await ev(() => { ZK.setCfg({ on: true }); const n1 = ZK.createNote({ title: "Permanent notes stand alone", type: "permanent" }); const n2 = ZK.createNote({ title: "Luhmann's slip box", type: "permanent" }); ZK.setZk(n2.id, { aliases: ["Zettelkasten method"] }); });
    const zhost = await ev(() => { const h = ZK.createNote({ title: "Hub", type: "structure" }); go("page-" + h.id); return h.id; }); await wait(400);
    await typeIn(p, ["Links: [[", "202611171001"]); await wait(250);
    items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items[0].startsWith("Luhmann's slip box") && items[0].includes("202611171001"), "a note ID finds the note (the ID is shown): " + JSON.stringify(items[0]));
    for (let k = 0; k < 12; k++) await p.keyboard.press("Backspace"); await p.keyboard.type("zettelkasten meth"); await wait(250);
    items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items[0].startsWith("Luhmann's slip box") && /alias: Zettelkasten method/.test(items[0]), "an alias finds the note: " + JSON.stringify(items[0]));
    await p.keyboard.press("Enter"); await wait(300);
    for (const ch of [" [[", "Brand new thought"]) await p.keyboard.type(ch, { delay: 10 }); // wave 12: no automatic space after a picked link (round-9 audit row 23), so type it await wait(250);
    items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items[items.length - 1] === "+Create note “Brand new thought”", "in Zettelkasten mode the last item is “Create note”: " + JSON.stringify(items));
    await p.keyboard.press("ArrowUp"); await p.keyboard.press("Enter"); await wait(400); await blur(p); await wait(300);
    const z = await ev(h => { const p = AFP.get(h); const n = AFP.pages().find(x => x.title === "Brand new thought"); return { body: p.body, note: n && n.zk && n.zk.id, type: n && n.zk && n.zk.type, inBox: n && AFP.get(n.parentId).zk && AFP.get(n.parentId).zk.box }; }, zhost);
    ok(z.note && z.inBox && z.body === `Links: [[202611171001 Luhmann's slip box]] [[${z.note} Brand new thought]]`, "picks insert [[ID Title]]; “Create note” made a slip-box note: " + JSON.stringify(z));
    ok(await ev(() => document.querySelectorAll("#viewBody .afp-seg .zk-atom").length === 2), "both links render as note chips");
  }, {});

  /* W11N-04 (rows 26, 35): unresolved links look different; a click creates the note (slip-box note in Zettelkasten mode). */
  await T("W11N-04", async ({ p, ev, ok, go }) => {
    const host = await ev(() => { const t = ZK.createNote({ title: "Target note", type: "permanent" }); const h = ZK.createNote({ title: "Source", body: "Known [[Target note]] and unknown [[Missing idea]] and [[Other|shown text]].", type: "permanent" }); go("page-" + h.id); return h.id; }); await settle(p);
    const s = await ev(() => { const u = document.querySelector("#viewBody .w11n-unres"); const k = document.querySelector("#viewBody .zk-atom"); const cu = getComputedStyle(u), ck = getComputedStyle(k); return { n: document.querySelectorAll("#viewBody .w11n-unres").length, t: [...document.querySelectorAll("#viewBody .w11n-unres")].map(x => x.textContent), ub: cu.borderBottomStyle, kb: ck.borderBottomStyle, uc: cu.color, kc: ck.color, fs: cu.fontStyle }; });
    ok(s.n === 2 && s.t.join("|") === "Missing idea|shown text" && s.ub === "dotted" && s.kb !== "dotted" && s.fs === "italic" && (s.uc !== s.kc || s.ub !== s.kb), "unresolved links are dotted, italic, muted chips (resolved ones are not): " + JSON.stringify(s));
    await p.click("#viewBody .w11n-unres >> nth=0"); await settle(p);
    const made = await ev(() => { const p = AFP.get(String(S.route).slice(5)); return { title: p.title, zk: p.zk && p.zk.id, type: p.zk && p.zk.type }; });
    ok(made.title === "Missing idea" && made.zk && made.type === "fleeting", "a click creates the slip-box note with that title and opens it: " + JSON.stringify(made));
    await go("page-" + host);
    ok(await until(p, () => document.querySelectorAll("#viewBody .w11n-unres").length === 1 && [...document.querySelectorAll("#viewBody .zk-atom")].some(x => x.textContent === "Missing idea")), "back in the source the link now resolves");
    ok(await body(ev, host) === "Known [[Target note]] and unknown [[Missing idea]] and [[Other|shown text]].", "the Markdown is unchanged");
    // outside Zettelkasten mode on an ordinary page: same style, the click makes a page
    await ev(() => ZK.setCfg({ on: false }));
    const ph = await ev(() => { const h = AFP.create({ title: "Plain", body: "Go to [[Garden plan]]." }); go("page-" + h.id); return h.id; }); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .w11n-unres")), "unresolved links are styled on ordinary pages too");
    await p.click("#viewBody .w11n-unres"); await settle(p);
    ok(await ev(ph => { const p = AFP.get(String(S.route).slice(5)); return p.title === "Garden plan" && !p.zk && p.parentId === ph; }, ph), "outside Zettelkasten mode the click makes a sub-page");
  }, { zk: true });

  /* W11N-05 (rows 32, 33): [[Note#Heading]] and [[Note#^id]] links scroll to and highlight the target; # and #^ autocomplete. */
  await T("W11N-05", async ({ p, ev, ok, wait, go }) => {
    const long = Array.from({ length: 40 }, (_, i) => "Filler paragraph " + i).join("\n\n");
    const [tgt, host] = await ev(lg => { const t = ZK.createNote({ title: "Method", type: "permanent", body: "Intro\n\n" + lg + "\n\n## Deep work\n\nFocus for hours.\n\n" + lg + "\n\nThe key claim is here ^claim1\n\nA second idea without id" }); const h = ZK.createNote({ title: "Reader", type: "permanent", body: "See [[Method#Deep work]] and [[" + t.zk.id + " Method#^claim1]]." }); go("page-" + h.id); return [t.id, h.id]; }, long); await wait(500);
    const chips = await ev(() => [...document.querySelectorAll("#viewBody .w11n-link")].map(c => c.textContent + "|" + (c.dataset.h || "") + "|" + (c.dataset.b || "")));
    ok(chips.join(" ; ") === "Method › Deep work|Deep work| ; Method › ^claim1||claim1", "heading and block links render as chips: " + chips.join(" ; "));
    await p.click("#viewBody .w11n-link >> nth=0"); await wait(700);
    const j1 = await ev(() => { const h = [...document.querySelectorAll("#viewBody .afp-seg h2")].find(x => x.textContent === "Deep work"); const r = h.getBoundingClientRect(); return { route: S.route, j: W11N.lastJump, vis: r.top > 0 && r.bottom < innerHeight, flash: h.classList.contains("w11n-flash") }; });
    ok(j1.route === "page-" + tgt && j1.j.ok && j1.vis && j1.flash, "a heading link opens the note, scrolls the heading into view and highlights it: " + JSON.stringify(j1));
    await go("page-" + host); await p.click("#viewBody .w11n-link >> nth=1"); await wait(700);
    const j2 = await ev(() => { const b = document.querySelector('#viewBody .afp-seg [data-bid="claim1"]'); const r = b.getBoundingClientRect(); return { j: W11N.lastJump, vis: r.top > 0 && r.bottom < innerHeight, flash: b.classList.contains("w11n-flash"), text: b.textContent }; });
    ok(j2.j.ok && j2.vis && j2.flash && /key claim/.test(j2.text), "a block link scrolls to and highlights the block: " + JSON.stringify(j2));
    // autocomplete after # and #^
    await go("page-" + host); await typeIn(p, [" [[Method#"]); await wait(250);
    let items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items.length === 1 && items[0].startsWith("#Deep work"), "after # the list shows the note's headings: " + JSON.stringify(items));
    await p.keyboard.press("Enter"); await wait(300);
    await p.keyboard.type(" [[Meth", { delay: 10 }); await wait(250); await p.keyboard.press("Tab"); await wait(250); // wave 12: the space is typed (no automatic trailing space)
    ok(await ev(() => W11N.picker.open && /#$/.test(W11N.picker.q)), "Tab completes the note and continues with # for headings: " + JSON.stringify(await ev(() => W11N.picker.q)));
    await p.keyboard.type("^second", { delay: 10 }); await wait(250);
    items = await ev(() => [...document.querySelectorAll("#w11n-lp .w11n-lp-i")].map(b => b.textContent));
    ok(items[0].startsWith("A second idea without id"), "after #^ the list shows the note's blocks: " + JSON.stringify(items));
    await p.keyboard.press("Enter"); await wait(400); await blur(p); await wait(300);
    const r = await ev(([t, h]) => ({ t: AFP.get(t).body.split("\n").pop(), h: AFP.get(h).body }), [tgt, host]);
    const bid = (/A second idea without id \^([a-z0-9]{6})$/.exec(r.t) || [])[1];
    ok(!!bid && r.h.endsWith(`[[202611171000 Method#Deep work]] [[202611171000 Method#^${bid}]]`), "picking a block without an id gives it one and links to it: " + JSON.stringify(r));
    await ev(() => { const b = [...document.querySelectorAll("#viewBody .w11n-link")].pop(); b.click(); }); await wait(700);
    ok(await ev(b => W11N.lastJump.ok && W11N.lastJump.b === b, bid), "the new block link works");
    // a link to a heading of the same page
    const self = await ev(() => { const h = AFP.create({ title: "Self", body: "Top [[#Bottom]]\n\n" + Array.from({ length: 40 }, (_, i) => "P" + i).join("\n\n") + "\n\n## Bottom\n\nEnd" }); go("page-" + h.id); return h.id; }); await wait(400);
    await p.click("#viewBody .w11n-link");
    ok(await until(p, s => String(S.route) === "page-" + s && W11N.lastJump.ok && W11N.lastJump.h === "Bottom", self), "[[#Heading]] jumps within the page");
    const [pa, pb] = await ev(() => { const a = AFP.create({ title: "Plain target", body: "## Part\n\nx" }); const b = AFP.create({ title: "Plain source", body: "See [[page:" + a.id + "#Part|Plain target]]" }); return [a.id, b.id]; });
    await go("page-" + pb);
    ok(await until(p, () => (document.querySelector("#viewBody .w11n-link") || {}).textContent === "Plain target › Part"), "a page heading link written by the picker ([[page:id#Heading|Title]]) renders as a chip");
    await go("page-" + pa); await wait(200);
    ok(await ev(pb => !!document.querySelector(`.afp-back [data-route="page-${pb}"]`), pb), "and counts in the page's Linked from list");
  }, { zk: true });

  /* W11N-06 (row 34): ![[Note]], ![[Note#Heading]], ![[Note#^id]] transclusion: live, read-only, "Open source", cycle guard. */
  await T("W11N-06", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => {
      const a = ZK.createNote({ title: "Alpha", type: "permanent", body: "Alpha intro with **bold**.\n\n## Part one\n\nFirst part text.\n\n### Sub\n\nSub text.\n\n## Part two\n\nSecond part.\n\nQuoted claim ^qte001" });
      const host = ZK.createNote({ title: "Host", type: "structure", body: "Before\n\n![[Alpha]]\n\n![[Alpha#Part one]]\n\n![[" + a.zk.id + " Alpha#^qte001]]\n\n![[Nowhere]]\n\nAfter" });
      const c1 = ZK.createNote({ title: "Loop one", type: "permanent", body: "One says ![[Loop two]] inline\n\n![[Loop two]]" });
      const c2 = ZK.createNote({ title: "Loop two", type: "permanent", body: "Two\n\n![[Loop one]]" });
      const self = ZK.createNote({ title: "Selfie", type: "permanent", body: "Me\n\n![[Selfie]]" });
      return { a: a.id, host: host.id, c1: c1.id, self: self.id };
    });
    await go("page-" + ids.host); await wait(400);
    const e = await ev(() => [...document.querySelectorAll("#viewBody .afp-seg .afe-ed > .w11n-embed")].map(x => ({ t: x.querySelector(".w11n-emb-t") && x.querySelector(".w11n-emb-t").textContent, b: (x.querySelector(".w11n-emb-b") || x).innerText.replace(/\s+/g, " ").trim(), ce: x.contentEditable, miss: x.classList.contains("w11n-emb-miss") })));
    ok(e.length === 4, "four embed blocks: " + e.length);
    ok(e[0].t === "↪ Alpha" && /Alpha intro with bold\. Part one First part text\. Sub Sub text\. Part two Second part\. Quoted claim$/.test(e[0].b) && e[0].ce === "false", "![[Note]] shows the whole note, read-only: " + JSON.stringify(e[0]));
    ok(e[1].t === "↪ Alpha › Part one" && e[1].b === "Part one First part text. Sub Sub text.", "![[Note#Heading]] shows that section with its sub-headings only: " + JSON.stringify(e[1]));
    ok(e[2].t === "↪ Alpha › ^qte001" && e[2].b === "Quoted claim", "![[Note#^id]] shows the block: " + JSON.stringify(e[2]));
    ok(e[3].miss && /Nowhere/.test(e[3].b), "an embed of a missing note says so and offers to create it");
    ok(await ev(() => !!document.querySelector("#viewBody .w11n-embed b, #viewBody .w11n-embed strong")), "embedded Markdown is rendered (bold)");
    // live: editing the source updates the embed
    await ev(a => { const p = AFP.get(a); AFP.update(a, { body: p.body.replace("First part text.", "First part, edited elsewhere.") }); W9P.flush(); scheduleRender(); }, ids.a);
    ok(await until(p, () => /First part, edited elsewhere\./.test(document.querySelectorAll("#viewBody .afe-ed > .w11n-embed")[1].innerText)), "the embed follows changes to its source (live)");
    // editing the host keeps the embed Markdown
    await p.click("#viewBody .afe-ed > p:last-of-type"); await p.keyboard.press("End"); await p.keyboard.type(" end"); await wait(300); await blur(p); await wait(500);
    ok(await body(ev, ids.host) === "Before\n\n![[Alpha]]\n\n![[Alpha#Part one]]\n\n![[202611171000 Alpha#^qte001]]\n\n![[Nowhere]]\n\nAfter end", "editing the host page keeps the embeds as ![[…]]: " + JSON.stringify(await body(ev, ids.host)));
    // open source
    await p.click("#viewBody .w11n-embed >> nth=1 >> .w11n-emb-open"); await wait(700);
    ok(await ev(a => String(S.route) === "page-" + a && W11N.lastJump.ok && W11N.lastJump.h === "Part one", ids.a), "“Open source” opens the note at the embedded heading");
    // cycles
    await go("page-" + ids.c1); await wait(400);
    const loop = await ev(() => ({ loops: [...document.querySelectorAll("#viewBody .w11n-emb-loop")].map(x => x.textContent), nested: document.querySelectorAll("#viewBody .w11n-embed .w11n-embed").length, inl: !!document.querySelector("#viewBody .w11n-emb-inl") }));
    ok(loop.loops.length === 1 && /“Loop one” is already shown above/.test(loop.loops[0]) && loop.nested === 1 && loop.inl, "A embeds B embeds A: the second A is not embedded again (cycle guard); inline embeds are chips: " + JSON.stringify(loop));
    await go("page-" + ids.self);
    ok(await until(p, () => document.querySelectorAll("#viewBody .w11n-emb-loop").length === 1), "a note embedding itself is guarded");
    // typing ![[ + pick makes an embed block at once
    const nh = await ev(() => { const h = ZK.createNote({ title: "New host", type: "permanent", body: "Top" }); go("page-" + h.id); return h.id; }); await wait(400);
    await typeIn(p, ["Enter", "![[Alph"]); await wait(250); await p.keyboard.press("Enter"); await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .afe-ed > .w11n-embed")), "picking after ![[ renders the embed block right away");
    await blur(p); await wait(300);
    ok(await body(ev, nh) === "Top\n\n![[202611171000 Alpha]]", "and saves it as ![[ID Title]]: " + JSON.stringify(await body(ev, nh)));
  }, { zk: true });

  /* W11N-07 (row 99 extended, 104): renaming a note rewrites embeds too; import keeps #heading. */
  await T("W11N-07", async ({ p, ev, ok, wait }) => {
    const r = await ev(() => {
      const t = ZK.createNote({ title: "Old name", type: "permanent", body: "## Why\n\nBecause ^b1" });
      const s = ZK.createNote({ title: "User", type: "permanent", body: "![[Old name]]\n\n![[Old name#Why]] and ![[Old name#^b1]] and [[Old name#Why|why]]\n\n`![[Old name]]` code" });
      ZK.renameNote(t.id, "New name"); return AFP.get(s.id).body;
    });
    ok(r === "![[New name]]\n\n![[New name#Why]] and ![[New name#^b1]] and [[New name#Why|why]]\n\n`![[Old name]]` code", "renaming rewrites ![[Old]], ![[Old#heading]], ![[Old#^block]] (code left alone): " + JSON.stringify(r));
    const imp = await ev(() => { const ps = ZK.importFiles([{ name: "202001011200 Topic.md", text: "## Detail\n\ntext" }, { name: "202001011201 Ref.md", text: "See [[Topic#Detail]] and ![[Topic#Detail]]" }]); return ps.find(p => p.title === "Ref").body; });
    ok(imp === "See [[202001011200 Topic#Detail]] and ![[202001011200 Topic#Detail]]", "Obsidian import keeps the #heading part of links and embeds: " + JSON.stringify(imp));
    ok(await ev(() => { const ix = ZK.index(); const ref = AFP.pages().find(p => p.title === "Ref"); const top = AFP.pages().find(p => p.title === "Topic"); return ix.out.get(ref.id).has(top.id) && ZK.backlinks(top.id).length === 1; }), "heading links and embeds count as links (backlinks)");
  }, { zk: true });

  /* W11N-08 (row 22): the alias editor in the note panel. */
  await T("W11N-08", async ({ p, ev, ok, go }) => {
    const id = await ev(() => { const n = ZK.createNote({ title: "Spaced repetition", type: "permanent" }); go("page-" + n.id); return n.id; }); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .w11n-alias input")), "the note panel has an alias editor");
    await p.fill("#viewBody .w11n-alias input", "SRS"); await p.press("#viewBody .w11n-alias input", "Enter"); await settle(p);
    await p.fill("#viewBody .w11n-alias input", "Leitner [[box]]"); await p.press("#viewBody .w11n-alias input", "Enter"); await settle(p);
    await p.fill("#viewBody .w11n-alias input", "srs"); await p.press("#viewBody .w11n-alias input", "Enter"); await settle(p);
    const al = await ev(id => ({ a: AFP.get(id).zk.aliases, chips: [...document.querySelectorAll("#viewBody .w11n-al-chip")].map(c => c.firstChild.textContent), focus: document.activeElement && document.activeElement.matches(".w11n-al-in") }), id);
    ok(al.a.join("|") === "SRS|Leitner box" && al.chips.join("|") === "SRS|Leitner box" && al.focus, "Enter adds aliases (link characters removed, duplicates refused), focus stays: " + JSON.stringify(al));
    ok(await ev(id => W11N.resolveBase("leitner box") && W11N.resolveBase("leitner box").id === id && ZK.index().byAlias.get("srs").id === id, id), "the aliases resolve links");
    await p.click('#viewBody .w11n-al-x[data-a="SRS"]');
    ok(await until(p, id => AFP.get(id).zk.aliases.join() === "Leitner box", id), "× removes an alias");
    await p.click('#viewBody .w11n-al-x[data-a="Leitner box"]'); await settle(p);
    ok(await ev(id => AFP.get(id).zk.aliases === undefined, id), "removing the last alias clears the list");
  }, { zk: true });

  /* W11N-09 (FULL-APPFLOWY 170): paragraph and heading alignment from the block menu and the floating toolbar, saved in Markdown. */
  await T("W11N-09", async ({ p, ev, ok, go }) => {
    const id = await ev(() => { const g = AFP.create({ title: "Align", body: "# Title\n\nFirst paragraph\n\nSecond paragraph ^keep01" }); go("page-" + g.id); return g.id; }); await settle(p);
    const blockMenu = async (sel, item) => { await p.hover(sel); await settle(p); await p.click("#viewBody .afe-grip"); await settle(p); await p.click(`#viewBody .afe-block-menu .afe-mi:has-text("${item}")`); await settle(p); };
    await blockMenu("#viewBody .afe-ed > h1", "Align centre");
    await blockMenu("#viewBody .afe-ed > p:nth-of-type(2)", "Align right");
    await blur(p); await settle(p);
    let md = await body(ev, id);
    ok(md === "# Title <!-- align:center -->\n\nFirst paragraph\n\nSecond paragraph <!-- align:right --> ^keep01", "the block menu aligns a heading and a paragraph; saved as a trailing comment before the block id: " + JSON.stringify(md));
    // floating toolbar on a selection
    await p.click("#viewBody .afe-ed > p:nth-of-type(1)", { clickCount: 3 }); await settle(p);
    await p.click('#viewBody .afe-float [data-fv="al-center"]'); await settle(p); await blur(p); await settle(p);
    md = await body(ev, id); ok(md.includes("First paragraph <!-- align:center -->"), "the floating toolbar aligns the selected paragraph: " + JSON.stringify(md));
    await go("inbox"); await go("page-" + id); await settle(p);
    const css = await ev(() => [...document.querySelectorAll("#viewBody .afe-ed > h1, #viewBody .afe-ed > p")].map(e => e.dataset.align + ":" + getComputedStyle(e).textAlign + ":" + e.textContent));
    ok(css.join("|") === "center:center:Title|center:center:First paragraph|right:right:Second paragraph", "after a reload the blocks render aligned, without the comment in the text: " + css.join("|"));
    ok(await ev(() => AFE.roundTrip("## H <!-- align:right -->\n\npara <!-- align:center --> ^ab12cd\n\n- list") === "## H <!-- align:right -->\n\npara <!-- align:center --> ^ab12cd\n\n- list"), "Markdown round trip keeps alignment and block ids");
    await blockMenu("#viewBody .afe-ed > h1", "Align left"); await blur(p); await settle(p);
    ok((await body(ev, id)).startsWith("# Title\n\n"), "Align left (the default) removes the marker");
    await blockMenu("#viewBody .afe-ed > p:nth-of-type(1)", "Turn into: Heading 2"); await blur(p); await settle(p);
    ok((await body(ev, id)).includes("## First paragraph <!-- align:center -->"), "turning a block into another type keeps its alignment");
    ok(await ev(() => /<!--/.test(AFE.renderHTML("x <!-- align:center -->")) === false && /data-align="center"/.test(AFE.renderHTML("x <!-- align:center -->"))), "read-only rendering applies it too");
  });

  /* W11N-10: layout at 400 px in light and dark: the picker, daily notes, embeds and the alias editor fit without horizontal scroll. */
  for (const dark of [false, true]) await T("W11N-10" + (dark ? "d" : "l"), async ({ p, ev, ok, go }) => {
    await ev(() => { W11N.addStarters(); createTask({ title: "A long planned task title that wraps on a phone screen", planned: "2026-11-17" }); });
    await p.keyboard.press("Alt+Shift+J"); await settle(p);
    ok(await noHScroll(ev), "today's note with its tasks fits at 400 px");
    await p.click('#viewBody .w11n-daybar [data-act="w11n-cal"]');
    ok(await until(p, () => { const c = document.querySelector("#w11n-cal").getBoundingClientRect(); return c.right <= innerWidth && c.left >= 0; }), "the calendar picker fits");
    await p.keyboard.press("Escape"); await ev(() => closeModal()); await settle(p);
    const id = await ev(() => { const a = ZK.createNote({ title: "A note with a rather long title for the embed header", type: "permanent", body: "Body text that is long enough to wrap across several lines on a narrow phone screen." }); const h = ZK.createNote({ title: "Host", type: "permanent", body: "![[" + a.zk.id + "]]\n\nText" }); go("page-" + h.id); return h.id; }); await settle(p);
    await p.click("#viewBody .afe-ed > p:last-of-type"); await p.keyboard.press("End"); await p.keyboard.type(" [[a", { delay: 20 }); await settle(p);
    const lp = await ev(() => { const r = document.querySelector("#w11n-lp").getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
    ok(lp.l >= 0 && lp.r <= lp.w, "the inline picker stays inside the screen: " + JSON.stringify(lp));
    ok(await noHScroll(ev), "a note with an embed and the alias editor fits at 400 px");
    const col = await ev(() => { const b = getComputedStyle(document.body); return b.backgroundColor; });
    ok(dark ? /rgb\((1\d|2\d|3\d),/.test(col) : /rgb\(2[0-9]{2},/.test(col), "theme " + (dark ? "dark" : "light") + ": " + col);
    void id;
  }, { width: 400, dark, zk: true });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
