/* Wave-6 UI fixes (js/tasks/checklist-drag.js, js/projects/picker-groups.js, js/core/sandbox-samples.js, js/calendar/holidays.js, js/tasks/task-names.js, js/projects/sections.js, js/tasks/badge-due-soon.js, js/views/quick-open.js, js/tasks/break-pictures.js, js/tasks/notes-preview.js, js/projects/sidebar-drag.js plus small edits in wave5-big, ui-extra, views-extra). Test ids W6U-xx are cited in
   docs/benchmarks/FULL-*.md. Run: node app/test/wave6-ui.smoke.js [id-regex] */
"use strict";
const { onlyIds, browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
let n = 0; const fails = [];
const only = onlyIds();
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light", locale: "en-US" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.route("**/vendor/{marked,purify}.min.js", r => r.abort()); // a build (TRELLIS_APP_DIR) ships them in vendor/: blocked like the CDN
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date(o.time || "2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W6U !== "undefined");
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => settle(p));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  try { await fn({ p, ctx, ev, wait, ok, go, blur }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* W6U-01 Todoist #145: Markdown in task names renders in rows; the editor keeps the raw text */
  await T("W6U-01", async ({ p, ev, ok, go }) => {
    const id = await ev(() => createTask({ title: "Read **this** [article](https://example.com/a) with `code` and *care*", status: "next" }).id);
    const x = await ev(() => createTask({ title: "Plain 5 * 3 = 15", status: "next" }).id);
    await go("next");
    const h = await ev(id => { const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); return r && { strong: !!r.querySelector(".row-title strong"), em: !!r.querySelector(".row-title em"), code: !!r.querySelector(".row-title code"), link: !!r.querySelector('.row-title a[href="https://example.com/a"][target="_blank"]'), text: r.querySelector(".row-title").textContent }; }, id);
    ok(h && h.strong && h.em && h.code && h.link, "bold, italic, code and link render in the row " + JSON.stringify(h));
    ok(!/\*\*|\]\(/.test(h.text), "no raw markers in the row text");
    ok(await ev(x => document.querySelector(`#viewBody .row[data-id="${x}"] .row-title`).textContent.includes("5 * 3 = 15"), x), "a lone asterisk stays plain text");
    ok(await ev(() => /<script/i.test(W6U.titleHTML("**<script>x</script>**") || "") === false && W6U.titleHTML("[x](javascript:alert(1))") === null), "HTML is escaped and javascript: links stay text");
    await ev(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await p.click(`#viewBody .row[data-id="${id}"] .row-title a`); await settle(p);
    ok(await ev(() => window.__opened[0] === "https://example.com/a" && !S.openId), "clicking the link opens it in a new tab, not the task");
    await ev(id => openDrawer(id), id);
    ok(await until(p, () => document.querySelector("#d-title").value.startsWith("Read **this** [article](")), "the editor shows the raw Markdown");
    await ev(() => { closeDrawer(); S.settings.mdTitles = false; saveSettings(); render(); }); await settle(p);
    ok(await ev(id => !document.querySelector(`#viewBody .row[data-id="${id}"] .row-title strong`), id), "Settings switch turns the formatting off");
  });

  /* W6U-02 Microsoft To Do #76: reorder checklist steps by dragging and with the keyboard */
  await T("W6U-02", async ({ p, ev, ok }) => {
    const id = await ev(() => createTask({ title: "Steps order", status: "next", steps: [{ id: "s1", text: "First", done: false }, { id: "s2", text: "Second", done: false }, { id: "s3", text: "Third", done: false }] }).id);
    await ev(id => openDrawer(id), id); await settle(p);
    const order = () => ev(id => S.tasks[id].steps.map(s => s.text).join("/"), id);
    ok(await ev(() => [...document.querySelectorAll("#drawer .step")].filter(s => s.querySelector(".grip")).length) === 3, "every step has a drag grip");
    await p.locator("#drawer .step").nth(2).dragTo(p.locator("#drawer .step").nth(0)); await settle(p);
    ok(await order() === "Third/First/Second", "dragging Third onto First moves it to the top: " + await order());
    await p.locator("#drawer .step").nth(0).locator(".grip").dragTo(p.locator("#drawer .step").nth(2)); await settle(p);
    ok(await order() === "First/Second/Third", "dragging by the grip down to the last step: " + await order());
    await p.focus('#drawer .w6u-grip[data-v="s1"]'); await p.keyboard.press("ArrowDown"); await settle(p);
    ok(await order() === "Second/First/Third" && await ev(() => document.activeElement && document.activeElement.dataset.v === "s1"), "grip + ArrowDown moves the step and keeps focus " + await order() + " " + await ev(() => document.activeElement && document.activeElement.outerHTML.slice(0, 90)));
    await p.focus('#drawer input[data-f="stepText"][data-sid="s3"]'); await p.keyboard.press("Alt+ArrowUp"); await settle(p);
    ok(await order() === "Second/Third/First", "Alt+ArrowUp inside a step moves it up: " + await order());
    ok(/position 2 of 3/.test(await ev(async () => { await Lazy.load("a11y"); return document.querySelector("#a11yLive").textContent; })), "the move is announced");
  });

  /* W6U-03 Mindwtr A20: project pickers list active projects first, then Someday / Waiting under their own heading */
  await T("W6U-03", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { createProject({ name: "Active Alpha" }); const b = createProject({ name: "Dormant Beta" }); b.status = "someday"; saveProject(b); const c = createProject({ name: "Waiting Gamma" }); c.status = "waiting"; saveProject(c); const t = createTask({ title: "Picker probe", status: "next" }); return { t: t.id, b: b.id }; });
    await go("next"); await ev(i => openDrawer(i), ids.t); await settle(p);
    const opts = await ev(() => [...document.querySelectorAll('#drawer [data-f="projectId"] option, #drawer [data-f="projectId"] optgroup')].map(o => (o.tagName === "OPTGROUP" ? "## " + o.label : o.textContent.trim())));
    const head = opts.findIndex(o => /^## .*(Someday|waiting)/i.test(o));
    ok(head > opts.indexOf("Active Alpha") && head < opts.indexOf("Dormant Beta") && head < opts.indexOf("Waiting Gamma") && opts.indexOf("Refresh the kitchen") < head, "task panel: active first, parked under a heading " + JSON.stringify(opts));
    await ev(i => { const s = document.querySelector('#drawer [data-f="projectId"]'); s.value = i; s.dispatchEvent(new Event("change", { bubbles: true })); }, ids.b); await settle(p);
    ok(await ev(i => S.tasks[i.t].projectId === i.b, ids), "a parked project can still be picked");
    await ev(() => closeDrawer()); await go("inbox"); await settle(p);
    const qd = await ev(() => { const s = document.querySelector("#qaForm .qa-dest"); return s ? [...s.querySelectorAll("optgroup")].map(g => g.label + ":" + [...g.children].map(o => o.textContent).join(",")) : null; });
    ok(qd && /Someday and waiting projects:Dormant Beta,Waiting Gamma/.test(qd.join("|")) && !/Projects:[^|]*Dormant/.test(qd.join("|")), "quick-add destination groups them too " + JSON.stringify(qd));
  });

  /* W6U-04 Mindwtr A18: sandbox samples have checklists and use translatable keys */
  await T("W6U-04", async ({ p, ev, ok }) => {
    await ev(() => { W5BUI.test.noReload = true; }); // uses the shipped Italian catalogue (locales/it.json)
    await ev(() => W5BUI.enterSandbox()); await settle(p);
    const en = await ev(() => ({ chk: Object.values(S.tasks).filter(t => (t.steps || []).length).map(t => t.title + ":" + t.steps.length), proj: Object.values(S.projects).map(p => p.name) }));
    ok(en.chk.length >= 3 && en.chk.some(x => /^Renew the passport:3/.test(x)), "samples include checklists " + JSON.stringify(en.chk));
    // wave 11: languages load on demand (file:// page: locales/it.js), so load the Italian catalogue before the samples are made
    await ev(() => ACT["w5b-sb-exit"]()); await ev(() => { S.settings.language = "it"; return typeof I18nX !== "undefined" && I18nX.preload ? I18nX.preload().then(() => null) : null; });
    await ev(() => { S.settings.language = "it"; if (typeof applyLanguage === "function") applyLanguage(); else I18n.setLanguage("it"); W5BUI.sandbox = false; window.W5B_SANDBOX = false; W5BUI.enterSandbox(); }); await settle(p);
    const it = await ev(() => { const kit = I18n.t("w6u.sb.kitchen"), stp = I18n.t("w6u.sb.s22a"); return { kit, stp, proj: Object.values(S.projects).map(p => p.name), step: (Object.values(S.tasks).find(t => (t.steps || []).some(s => s.text === stp)) || {}).title }; });
    ok(it.kit !== "Refresh the kitchen" && it.proj.includes(it.kit) && !!it.step, "titles and checklist items come from the language catalogue " + JSON.stringify(it));
  });

  /* W6U-04b: an edit that can't be saved keeps the sandbox shut (it would be lost behind the samples); the other edits are saved */
  await T("W6U-04b", async ({ p, ev, ok }) => {
    const r = await ev(() => {
      const a = createTask({ title: "Fails" }), b = createTask({ title: "Saves" }), put = Store.put, saved = [], told = [];
      Hooks.on("save:failed", x => told.push(x.where)); a.notes = b.notes = "typed"; saveTaskSoon(a); saveTaskSoon(b);
      Store.put = function (coll, t) { if (t.id === a.id) throw new Error("full"); saved.push(t.title); return put.apply(this, arguments); };
      W5BUI.enterSandbox(); const shut = !W5BUI.sandbox; Store.put = put; W5BUI.enterSandbox(); const open = !!W5BUI.sandbox; ACT["w5b-sb-exit"]();
      return { saved, told, shut, open };
    });
    ok(r.shut && r.told.includes("sandbox"), "it stays shut and the error is told: " + JSON.stringify(r)); ok(r.saved.includes("Saves"), "the other edit is saved"); ok(r.open, "it opens once every edit is saved");
  });

  /* W6U-05 TickTick #116: holidays and lunar dates in the calendar */
  await T("W6U-05", async ({ p, ev, ok, go }) => {
    await ev(() => Lazy.load("calendar")); // holidays and lunar dates: the calendar page's Lazy group
    await go("calendar"); await ev(() => { S.ui.calMode = "month"; S.ui.calDay = "2026-12-10"; render(); }); await settle(p);
    const t = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Christmas Day/.test(t), "December month view names Christmas Day");
    ok(await ev(() => !!document.querySelector('#viewBody .tc-cell[data-v="2026-12-25"] .w6u-hol')), "on the 25th");
    ok(await ev(() => W6U.holidayNames("US", 2027)["2027-12-24"] === "Christmas Day (observed)" && W6U.holidayNames("GB", 2026)["2026-12-28"] === "Boxing Day (observed)"), "observed days are named");
    ok(await ev(() => !document.querySelector("#viewBody .w6u-lunar")), "lunar dates are off by default");
    await go("settings/calendar"); await settle(p);
    await p.check('#viewBody [data-act-change="w6u-set"][data-k="calLunar"]'); await settle(p);
    await go("calendar"); await settle(p);
    const lun = await ev(() => { const c = document.querySelector('#viewBody .tc-cell[data-v="2026-12-10"] .w6u-lunar'); return c && c.textContent; });
    ok(lun === "2", "lunar date on Dec 10 2026 = " + lun + " (day 2; numbers in the English UI since wave 10, W10U-08)");
    await ev(() => { S.ui.calMode = "schedule"; S.ui.calDay = "2026-12-24"; createTask({ title: "Wrap gifts", status: "next", due: "2026-12-25" }); render(); }); await settle(p);
    ok(/Christmas Day/.test(await ev(() => document.querySelector("#viewBody").innerText)), "schedule view names the holiday");
    await ev(() => { S.settings.calHolidays = false; saveSettings(); S.ui.calMode = "month"; render(); }); await settle(p);
    ok(!/Christmas Day/.test(await ev(() => document.querySelector("#viewBody").innerText)), "holidays can be switched off");
  });
  /* W6U-05b: when today is a holiday, today's number keeps its own colours (the ink on the accent circle), not the
     holiday red on the accent circle, which was too faint to read; another holiday's number is still red. Found by
     the a11y audit on a 25 December. */
  await T("W6U-05b", async ({ p, ev, ok, go }) => {
    await ev(() => Lazy.load("calendar"));
    const days = await ev(() => { const t = today(), o = addDays(t, t.slice(8) === "15" ? 1 : (15 - Number(t.slice(8)))); S.settings.holidayCountry = "none"; S.settings.holidayDates = [t, o]; saveSettings(); S.ui.calMode = "month"; S.ui.calDay = t; return { t, o }; });
    await go("calendar"); await p.waitForSelector(`#viewBody .tc-cell.today.w6u-holday[data-v="${days.t}"]`, { timeout: 15000 }); await settle(p);
    const c = await ev(d => { const css = (el, k) => getComputedStyle(el)[k], num = v => document.querySelector(`#viewBody .tc-cell[data-v="${v}"] .tc-dn`), probe = document.createElement("i");
      document.body.appendChild(probe); const col = v => { probe.style.color = `var(${v})`; return css(probe, "color"); }; const ink = col("--accent-ink"), red = col("--p1"), acc = col("--accent"); probe.remove();
      return { today: css(num(d.t), "color") === ink && css(num(d.t), "backgroundColor") === acc, other: css(num(d.o), "color") === red, marked: document.querySelector(`#viewBody .tc-cell[data-v="${d.o}"]`).classList.contains("w6u-holday") }; }, days);
    ok(c.today, "today's number on a holiday has the accent circle and its ink");
    ok(c.other && c.marked, "another holiday's number is red");
  });

  /* W6U-06 TickTick: Summary is a Smart list in the sidebar */
  await T("W6U-06", async ({ ev, ok }) => {
    ok(await ev(() => !!document.querySelector('#side [data-nav-group="smart"] [data-route="summary"]')), "Summary sits in Smart lists (open by default)");
    ok(await ev(() => !document.querySelector('#side [data-nav-group="smart"] .nav-items[hidden]')), "the Smart lists group is open");
  });

  /* W6U-07 Things #66: sidebar drag reorders by default; the middle of a project (or Alt) nests */
  await T("W6U-07", async ({ p, ev, ok, wait }) => {
    const r = await ev(() => { const a = S.settings.areas[0]; const x = createProject({ name: "Alpha side", areaId: a.id }); const y = createProject({ name: "Omega side", areaId: a.id }); const z = createProject({ name: "Zeta side", areaId: a.id }); render(); return { x: x.id, y: y.id, z: z.id }; }); await wait(300);
    const order = () => ev(() => [...document.querySelectorAll("#side [data-proj-drag]")].map(e => e.innerText.trim().split("\n")[0]).filter(x => /side/.test(x)));
    await p.locator(`#side [data-proj-drag="${r.y}"]`).dragTo(p.locator(`#side [data-proj-drag="${r.x}"]`), { targetPosition: { x: 20, y: 3 } }); await wait(400);
    ok(JSON.stringify(await order()) === JSON.stringify(["Omega side", "Alpha side", "Zeta side"]) && await ev(r => !S.projects[r.y].parentId, r), "top edge: Omega moves above Alpha, not nested " + JSON.stringify(await order()));
    const box = await p.locator(`#side [data-proj-drag="${r.z}"]`).boundingBox();
    await p.locator(`#side [data-proj-drag="${r.y}"]`).dragTo(p.locator(`#side [data-proj-drag="${r.z}"]`), { targetPosition: { x: 20, y: box.height - 2 } }); await wait(400);
    ok(JSON.stringify(await order()) === JSON.stringify(["Alpha side", "Zeta side", "Omega side"]), "bottom edge: below Zeta " + JSON.stringify(await order()));
    ok(await ev(r => !S.projects[r.y].parentId, r), "and not nested");
    { // wave 7 (Things): nesting needs a short hover on the middle (a quick drop there reorders), see W7U-11
      const s0 = await p.locator(`#side [data-proj-drag="${r.x}"]`).boundingBox(), d0 = await p.locator(`#side [data-proj-drag="${r.z}"]`).boundingBox();
      await p.mouse.move(s0.x + 20, s0.y + s0.height / 2); await p.mouse.down(); await p.mouse.move(s0.x + 24, s0.y + s0.height / 2 + 6, { steps: 3 });
      await p.mouse.move(d0.x + 20, d0.y + d0.height / 2, { steps: 5 }); await wait(800); await p.mouse.move(d0.x + 22, d0.y + d0.height / 2, { steps: 2 }); await wait(100); await p.mouse.up(); await wait(400);
    }
    ok(await ev(r => S.projects[r.x].parentId === r.z, r), "middle (after a short hover): Alpha becomes a sub-project of Zeta");
    ok(await ev(() => /Make sub-project/.test(document.querySelector("#side [data-proj-drag]").getAttribute("data-w6u-hint"))), "the nest drop zone has a label");
    await ev(r => W6U.sideReorder(r.x, r.y, false), r); await wait(200);
    { const o = await order(); const pa = await ev(r => S.projects[r.x].parentId || null, r); ok(!pa && o.indexOf("Alpha side") === o.indexOf("Omega side") - 1, "reordering a sub-project next to a top-level one takes it out again " + JSON.stringify(o) + " parent=" + pa); }
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(300);
    ok((await order()).join() === "Zeta side,Alpha side,Omega side", "kept after reload: " + (await order()).join());
  }, { height: 1600 });

  /* W6U-08 Things: Alt+Shift+N inserts a heading (above the highlighted to-do, or at the end) */
  await T("W6U-08", async ({ p, ev, ok, go, blur }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Heads" }); ["One", "Two", "Three"].forEach(t => createTask({ title: t, status: "next", projectId: pj.id })); return pj.id; });
    await go("project-" + pid); await blur();
    for (let i = 0; i < 2; i++) { await p.keyboard.press("j"); await settle(p); }
    const hl = await ev(() => kbTask() && kbTask().title);
    await p.keyboard.press("Alt+Shift+N"); await settle(p);
    ok(await ev(() => !!document.querySelector("#viewBody .w5u-hd-ins input")), "an inline heading field opens above the highlighted to-do (" + hl + ")");
    await p.fill("#viewBody .w5u-hd-ins input", "Later"); await p.press("#viewBody .w5u-hd-ins input", "Enter"); await settle(p);
    const st = await ev(pid => { const pj = S.projects[pid]; const sec = (pj.sections || []).find(s => s.title === "Later"); return sec && Object.values(S.tasks).filter(t => t.sectionId === sec.id).map(t => t.title).sort(); }, pid);
    ok(st && st.length >= 1 && st.includes(hl), "heading made; the highlighted to-do and those below join it " + JSON.stringify(st));
    await ev(() => { S.kb = -1; }); await go("project-" + pid); await blur(); await ev(() => { S.kb = -1; });
    await p.keyboard.press("Alt+Shift+N"); await settle(p);
    ok(await ev(() => !!document.querySelector('#modalWrap form[data-form="w6u-hd"]')), "without a highlighted to-do a dialog asks for the name");
    await p.fill('#modalWrap form[data-form="w6u-hd"] input', "Wrap-up"); await p.press('#modalWrap form[data-form="w6u-hd"] input', "Enter");
    ok(await until(p, pid => S.projects[pid].sections.slice(-1)[0].title === "Wrap-up", pid), "heading added at the end");
    ok(await ev(() => KP.P.things.help.some(h => h[0] === "Alt+Shift+N")), "listed in the Things key help");
  });

  /* W6U-09 OmniFocus: due-soon badge window of its own; Quick Open lists projects, tags and perspectives only */
  await T("W6U-09", async ({ p, ev, ok, go, blur }) => {
    await ev(() => { createTask({ title: "Due in 4", status: "next", due: addDays(today(), 4) }); createTask({ title: "Due tomorrow", status: "next", due: addDays(today(), 1), tags: ["errand"] }); S.settings.badgeCount = "duesoon"; saveSettings(); });
    const soon = () => ev(() => window.badgeIsDueSoon(Object.values(S.tasks).find(t => t.title === "Due in 4")));
    ok(!(await soon()), "follows the app window (2 days) at first");
    await go("settings/appearance"); await settle(p);
    ok(await p.locator('#viewBody select[data-act-change="w6u-bsoon"]').count() === 1, "badge section has its own due-soon window");
    await p.selectOption('#viewBody select[data-act-change="w6u-bsoon"]', "7"); await settle(p);
    ok(await soon() && await ev(() => S.settings.badgeSoonDays === 7 && (S.settings.dueSoonDays === undefined || S.settings.dueSoonDays === 2) && !isDueSoon(Object.values(S.tasks).find(t => t.title === "Due in 4"))), "badge window 7 days counts the +4d task; the app-wide window is unchanged");
    await go("inbox"); await blur(); await p.keyboard.press("Control+o"); await settle(p);
    ok(await p.locator("#w6u-qo-q").count() === 1, "Ctrl+O opens Quick Open");
    const kinds = await ev(() => [...document.querySelectorAll("#w6u-qo-list .w6u-qo-h")].map(x => x.textContent));
    ok(kinds.every(k => /Project|Tag|perspective|Perspective/.test(k)) && kinds.some(k => /Tag/.test(k)) && kinds.some(k => /Project/.test(k)), "only projects, tags and perspectives " + JSON.stringify([...new Set(kinds)]));
    await p.fill("#w6u-qo-q", "Due tomorrow"); await settle(p);
    ok(await ev(() => !document.querySelector("#w6u-qo-list .w6u-qo-it")), "tasks are not listed");
    await p.fill("#w6u-qo-q", "kitchen"); await settle(p); await p.keyboard.press("Enter");
    ok(await until(p, () => S.route === "project-" + Object.values(S.projects).find(x => x.name === "Refresh the kitchen").id), "Enter jumps to the project");
    await p.keyboard.press("Control+o"); await settle(p); await p.fill("#w6u-qo-q", "errand"); await settle(p); await p.keyboard.press("Enter");
    ok(await until(p, () => S.route === "tag-errand"), "a tag: " + await ev(() => S.route));
    await p.keyboard.press("Control+o"); await settle(p); await p.fill("#w6u-qo-q", "forec"); await settle(p); await p.keyboard.press("Enter");
    ok(await until(p, () => S.route === "forecast"), "a perspective (Forecast)");
    await p.keyboard.press("Control+k"); await settle(p);
    ok(await p.locator("#pl-pal-q").count() === 1, "Ctrl+K still opens the command palette");
    await ev(() => { closeModal(); helpModal(); });
    ok(await until(p, () => /Ctrl\/Cmd\+O/.test(document.querySelector("#modalWrap").innerText) && /Alt\+Shift\+N/.test(document.querySelector("#modalWrap").innerText)), "keyboard help lists Quick Open and the heading key");
  });

  /* W6U-10 Super Productivity SP-I09: pictures with the break reminder (built-in SVGs, or your own) */
  await T("W6U-10", async ({ p, ev, ok, go }) => {
    await ev(() => { S.settings.sp = Object.assign({}, S.settings.sp, { idleOn: false, breakOn: true, breakMin: 10 }); saveSettings(); });
    await go("settings/time"); await settle(p);
    ok(await p.locator('#viewBody [data-act-change="w6u-brk-img"]').isChecked(), "pictures are on by default");
    const a = await ev(() => createTask({ title: "Work", status: "next" }).id); await ev(a => spStart(a), a);
    for (let i = 0; i < 11; i++) { await p.clock.runFor(60000); await p.mouse.move(100 + i, 100); }
    await settle(p);
    const card = await ev(() => { const c = document.querySelector(".alert.sp-break"); return c && { svg: !!c.querySelector(".w6u-brkimg svg"), img: c.querySelectorAll("img[src^='http']").length, text: c.textContent }; });
    ok(card && card.svg && !card.img && /Take a break/.test(card.text), "the break card shows a bundled illustration " + JSON.stringify(card && { svg: card.svg }));
    await go("settings/time"); await settle(p);
    await p.locator('#viewBody input[data-act-change="w6u-brk-add"]').setInputFiles({ name: "beach.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }); await settle(p);
    ok(await ev(() => (S.settings.sp.breakPics || []).length === 1 && /^data:image\/jpeg;base64,/.test(S.settings.sp.breakPics[0].data)), "your own picture is kept (small JPEG in settings)");
    await ev(() => { document.querySelectorAll(".alert.sp-break .w6u-brkimg").forEach(x => x.remove()); renderAlerts(); }); await settle(p);
    ok(await ev(() => !!document.querySelector(".alert.sp-break .w6u-brkimg img[src^='data:image/jpeg']")), "then the card shows your picture");
    await p.uncheck('#viewBody [data-act-change="w6u-brk-img"]'); await settle(p); await ev(() => { document.querySelectorAll(".alert.sp-break .w6u-brkimg").forEach(x => x.remove()); renderAlerts(); });
    ok(await ev(() => !document.querySelector(".alert.sp-break .w6u-brkimg")), "and pictures can be switched off");
  });

  /* W6U-11 Desktop bookmarks: the bar shows a new file / command bookmark right away */
  await T("W6U-11", async ({ p, ev, ok, go }) => {
    const pid = await ev(() => createProject({ name: "Site" }).id); await go("project-" + pid);
    await ev(() => { window.__TAURI__ = { core: { invoke: async () => ({ k: "ab", s: "cd" }) } }; W5BUI.test.tauri = true; });
    await p.click('[data-act="ox-bookmarks"]'); await settle(p);
    ok(/No bookmarks|bookmark/i.test(await ev(() => document.querySelector("#viewBody").innerText)), "bookmarks area open");
    await p.fill('#viewBody .w5b-bmform input[name="target"]', "/Users/me/Plan.pdf"); await p.click("#viewBody .w5b-bmform button:not([type=button])"); await until(p, () => !!document.querySelector("#viewBody .ox-bmbar .w5b-bm")); await settle(p);
    ok(await ev(() => !!document.querySelector('#viewBody .ox-bmbar .w5b-bm') && /Plan\.pdf/.test(document.querySelector("#viewBody .ox-bmbar").innerText)), "the new file bookmark is in the bar at once");
  });

  /* W6U-12 400 px quick-add bar: placeholder and destination picker not truncated (light, dark, RTL) */
  for (const [v, o] of [["light", {}], ["dark", { dark: true }], ["rtl", { rtl: true }]]) {
    await T("W6U-12-" + v, async ({ p, ev, ok }) => {
      if (o.rtl) { await ev(() => { S.settings.language = "ar"; saveSettings(); if (typeof applyLanguage === "function") applyLanguage(); render(); }); await settle(p); }
      const m = await ev(() => {
        const q = document.querySelector("#qa"), s = document.querySelector("#qaForm .qa-dest"); const cs = getComputedStyle(q);
        const c = document.createElement("canvas").getContext("2d"); c.font = cs.fontSize + " " + cs.fontFamily; const phW = c.measureText(q.placeholder).width;
        const sc = getComputedStyle(s); c.font = sc.fontSize + " " + sc.fontFamily; const optW = c.measureText(s.options[s.selectedIndex].text).width;
        return { qa: q.clientWidth, phW, sel: s.clientWidth, optW, scroll: document.documentElement.scrollWidth - innerWidth, qaTop: q.getBoundingClientRect().top, selTop: s.getBoundingClientRect().top };
      });
      ok(m.qa >= m.phW + 8, `placeholder fits on one line (input ${m.qa}px, text ${Math.round(m.phW)}px)`);
      ok(m.sel >= m.optW + 20, `destination picker shows its label (${m.sel}px for ${Math.round(m.optW)}px of text)`);
      ok(m.scroll <= 1, "no horizontal page scroll");
    }, Object.assign({ width: 400 }, o));
  }

  /* W6U-13 Notes: Preview renders tables and attachment images; rich editor upload at the cursor; pasted tables convert */
  await T("W6U-13", async ({ p, ev, ok }) => {
    const id = await ev(png => { const t = createTask({ title: "Notes", status: "next" }); t.attachments = [{ id: "att1", name: "pic.png", type: "image/png", size: 68, data: "data:image/png;base64," + png }]; t.notes = "# List\n\n| Item | Qty |\n| --- | ---: |\n| **Milk** | 2 l ![pic.png](attachment:att1) |\n\n![pic.png](attachment:att1)\n\n![bad](attachment:nope)\n\nText <img src=x onerror=alert(1)>"; saveTask(t); return t.id; }, PNG);
    await ev(id => openDrawer(id), id); await settle(p);
    const pv = await ev(() => { const e = document.querySelector("#d-notes-preview"); return e && { table: !!e.querySelector("table td strong"), right: (e.querySelector("table td:last-child") || {}).style.textAlign, imgs: [...e.querySelectorAll("img")].map(i => i.getAttribute("src").slice(0, 22)), raw: /\| --- \||!\[pic|data:image/.test(e.textContent), bad: !!e.querySelector("img[onerror]"), missing: /bad/.test(e.textContent) }; });
    ok(pv && pv.table && pv.right === "right", "preview renders the pipe table (bold cell, alignment) " + JSON.stringify(pv));
    ok(pv.imgs.length === 2 && pv.imgs.every(s => s.startsWith("data:image/png;base64")) && !pv.raw, "attachment images render as images; no raw Markdown or data: URL text");
    ok(!pv.bad && pv.missing, "raw HTML stays inert; a missing attachment shows its alt text");
    // rich editor: pasted pipe table converts
    await ev(id => updateTask(id, { notes: "" }), id); await ev(() => closeDrawer()); await ev(id => openDrawer(id), id); await settle(p);
    await p.click('#drawer [data-act="ux-notes-mode"][data-v="rich"]'); await settle(p); await p.click("#ux-rich");
    await ev(() => { const dt = new DataTransfer(); dt.setData("text/plain", "| a | b |\n| --- | --- |\n| 1 | 2 |"); document.querySelector("#ux-rich").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    ok(await until(p, () => document.querySelectorAll("#ux-rich table td").length === 2), "a pasted Markdown table becomes a table");
    // upload from the image picker lands at the cursor (in the 2nd cell)
    await p.click("#ux-rich table tbody td:last-child"); await p.keyboard.press("End"); await p.keyboard.type(" x", { delay: 5 }); await settle(p);
    await p.click('#drawer [data-act="ux-rt"][data-v="image"]'); await settle(p);
    await p.locator("#drawer .w5b-imgpick input[type=file]").setInputFiles({ name: "up.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }); await settle(p);
    const pos = await ev(() => { const i = document.querySelector("#ux-rich img[data-att]"); return i ? (i.closest("td") ? "cell" : "elsewhere") : "none"; });
    ok(pos === "cell", "an uploaded image goes in at the cursor (" + pos + ")");
  });

  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  " + f)); process.exit(1); }
})();
