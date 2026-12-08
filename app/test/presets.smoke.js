/* Settings → Choose how Trellis works → Presets (js/settings/presets.js), ids PRE-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/presets.smoke.js   (ONLY=PRE-03 runs one)
   PRE-01 every built-in value passes its key's shape; PRE-02 the page; PRE-03 preview; PRE-04..06 apply changes behaviour
   (Plane, Mindwtr, Taskwarrior); PRE-07 partial apply; PRE-08 undo and the reset preset; PRE-09 closest match; PRE-10..11
   your own presets and their sync key; PRE-12 the settings file; PRE-13..14 preset files incl. hostile ones; PRE-15 layout,
   keyboard, German. */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const { lazyIdle } = require("./wait-lib");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 900 }, locale: "en-US", colorScheme: o.scheme || "light", acceptDownloads: true }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    if (o.init) await p.addInitScript(o.init);
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    const openPresets = async () => { await go("settings/choices"); await p.waitForFunction(() => document.querySelectorAll(".pst-card").length > 10 && document.querySelectorAll(".cho-row").length > 40, null, { timeout: 10000 }); await lazyIdle(p); }; // (and its lazy redraws are over: PRE-15)
    const load = () => ev(() => lzJS("settings/choices").then(() => lzJS("io/settings-file")).then(() => lzJS("settings/presets")));
    await fn({ p, ctx, ev, wait, ok, go, openPresets, load });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const picks = () => [...document.querySelectorAll("#modalWrap [data-pst-pick]")].map(x => x.dataset.pstPick);

(async () => {
  browser = await chromium.launch();

  /* ---------- PRE-01: every value of every built-in preset passes its key's shape ---------- */
  await T("PRE-01", async ({ ev, ok, load }) => {
    await load();
    const r = await ev(() => {
      const shapes = Choices.shapes(); const bad = []; const per = {};
      const sfOk = (shape, v) => { const c = SafeJSON.check(v, shape); return c.value !== undefined && !c.issues.length && JSON.stringify(c.value) === JSON.stringify(v) && (!shape.test || v === null || shape.test(v)); };
      Presets.builtins().forEach(p => {
        const dropped = []; const es = Presets.entries(p, dropped); per[p.id] = es.length; dropped.forEach(d => bad.push(p.id + " dropped " + d));
        es.forEach(e => {
          const where = p.id + " " + e.id + "=" + JSON.stringify(e.value);
          if (!Presets.valid(e.scope, e.key, e.value)) bad.push(where + " (valid)");
          const ck = e.scope === "device" ? "lp:" + e.key : e.key; const cs = shapes[ck];
          if (e.key === "keyPreset") { if (!KEY_PRESET_IDS.includes(e.value) || !shapes.keyPreset.options.includes(e.value)) bad.push(where + " (key preset)"); return; }
          if (e.key === "lookFeel") { if (!LF.MODES[e.value]) bad.push(where + " (look)"); return; }
          if (e.key === "notesLook") { if (!(e.value in LF.NOTES)) bad.push(where + " (notes look)"); return; }
          if (cs) { const okv = cs.type === "int" ? Number.isInteger(e.value) && e.value >= cs.min && e.value <= cs.max : cs.type === "time" ? e.value === null || /^\d{2}:\d{2}$/.test(e.value) : cs.type === "bool" ? typeof e.value === "boolean" : cs.options.some(o => JSON.stringify(o) === JSON.stringify(e.value)); if (!okv) bad.push(where + " (Choices.shapes)"); return; }
          const sf = SettingsFile.keysOf(e.scope === "device")[e.key];
          if (sf && !sfOk(sf, e.value)) bad.push(where + " (settings file shape)");
          if (!sf && !["priorities", "estimates", "urgencyBadge", "reviewContexts", "density"].includes(e.key)) bad.push(where + " (no shape)");
          if (SF_DENY.test(e.key) || SettingsFile.refused(e.key)) bad.push(where + " (secret or library)");
        });
      });
      const tools = Object.keys(Choices.tools()).filter(t => !Presets.get(t));
      return { bad, per, tools, n: Presets.builtins().length };
    });
    ok(r.bad.length === 0, "every value passes its shape (CHOICES row options, the settings file's shape, the key preset / look lists): " + (r.bad.slice(0, 5).join(" ; ") || "none failed"));
    ok(r.tools.length === 0 && r.n >= 16, `a preset for every tool in TOOLS, plus AppFlowy and Trellis defaults (${r.n})`);
    ok(r.per.mindwtr >= 30 && r.per.todoist >= 30 && r.per.things >= 30 && r.per.plane >= 10 && r.per.taskwarrior >= 15 && r.per.trellis >= 60, "each covers its tool's clear choices: " + JSON.stringify(r.per));
  });

  /* ---------- PRE-02: the page ---------- */
  await T("PRE-02", async ({ p, ev, ok, wait, go, openPresets }) => {
    await openPresets();
    const r = await ev(() => ({ first: document.querySelector(".st-pane [data-sec]").dataset.sec, title: document.querySelector('[data-sec="pst"] h3').textContent,
      cards: [...document.querySelectorAll(".pst-card")].map(c => ({ id: c.dataset.pst, name: c.querySelector(".pst-nm").textContent, about: (c.querySelector(".sub") || {}).textContent || "", n: c.querySelector(".pst-n").textContent })),
      close: document.querySelector(".pst-close").textContent, raw: /\bpst\.[a-zA-Z]/.test(document.querySelector(".st-pane").textContent), upgrade: !!document.querySelector('.cho-pre [data-act="pst-open"]') }));
    ok(r.first === "pst" && r.title === "Presets", "Presets is the top card of Choose how Trellis works");
    const plane = r.cards.find(c => c.id === "plane");
    ok(r.cards.length >= 16 && plane && plane.name === "Plane" && /boards/.test(plane.about) && /Changes \d+ settings/.test(plane.n), "a card per tool: name, one line on how it works, how many settings it changes: " + plane.n);
    ok(r.cards.some(c => c.id === "trellis" && c.name === "Trellis defaults"), "a Trellis defaults card");
    ok(/^Matches \w[\w ]*: \d+ of \d+ settings$/.test(r.close) && !r.raw, "shows the closest preset: " + r.close);
    ok(r.upgrade, "Start from a tool links to the presets");
    // the command palette reaches it
    await go("inbox"); await ev(() => W10U.buildIndex(true)); await wait(300);
    await p.keyboard.press("Control+k"); await wait(250); await p.keyboard.type("Presets", { delay: 20 }); await wait(400);
    const items = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.innerText.replace(/\s+/g, " ")));
    ok(items.some(x => /^Presets/.test(x)), "the command palette finds it: " + JSON.stringify(items.slice(0, 3)));
    await p.keyboard.press("Escape"); await go("settings/general");
    await ev(() => ACT["pst-open"]()); await wait(500);
    ok(await ev(() => S.route === "settings/choices" && !!document.querySelector('[data-sec="pst"]')), "pst-open (the Start from a tool button) opens it");
  });

  /* ---------- PRE-03: the preview lists the right changes ---------- */
  await T("PRE-03", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    await p.click('.pst-card[data-pst="plane"] [data-act="pst-preview"]'); await wait(250);
    const r = await ev(() => ({ title: document.querySelector(".pst-offer h2").textContent, ids: [...document.querySelectorAll("#modalWrap [data-pst-pick]")].map(x => x.dataset.pstPick), plan: Presets.plan("plane").map(c => c.id),
      areas: [...document.querySelectorAll(".pst-area legend")].map(x => x.textContent), qa: [...document.querySelectorAll(".pst-pl")].find(l => l.querySelector('[data-pst-pick="settings:quickAddMode"]')).textContent,
      look: [...document.querySelectorAll(".pst-pl")].find(l => l.querySelector('[data-pst-pick="settings:lookFeel"]')).textContent }));
    ok(r.title === "Work like Plane" && JSON.stringify(r.ids.slice().sort()) === JSON.stringify(r.plan.slice().sort()), "lists every change the plan has: " + r.ids.length);
    ok(["settings:quickAddMode", "settings:keyPreset", "settings:lookFeel", "settings:defaultView", "settings:cycleAutoRollover", "settings:density"].every(id => r.ids.includes(id)), "quick add, keys, look, default view, cycles, density");
    ok(/Mindwtr → Trellis/.test(r.qa) && /Trellis → Plane-style/.test(r.look), "current → new: " + r.qa.replace(/\s+/g, " ") + " | " + r.look.replace(/\s+/g, " "));
    ok(r.areas.length >= 4 && r.areas.includes("Look and feel") && r.areas.includes("Keyboard"), "grouped by area: " + r.areas.join(" · "));
    ok(await ev(() => [...document.querySelectorAll("#modalWrap [data-pst-pick]")].every(x => x.checked && x.closest("label"))), "each change has a labelled tick, ticked");
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(150);
    ok(await ev(() => S.settings.quickAddMode !== "trellis" && !S.settings.lookFeel), "nothing changes before Apply");
  });

  /* ---------- PRE-04: Plane → quick-add style, keys, look, views ---------- */
  await T("PRE-04", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    const before = await ev(() => QuickAdd.parse("Fix login +errand", qaOpts()));
    await p.click('.pst-card[data-pst="plane"] [data-act="pst-preview"]'); await wait(250);
    await p.click('#modalWrap [data-act="pst-apply"]'); await wait(400);
    const r = await ev(() => ({ qa: S.settings.quickAddMode, chosen: S.settings.quickAddModeChosen, keys: S.settings.keyPreset, look: S.settings.lookFeel, cls: document.body.classList.contains("lf-plane"), view: S.settings.defaultView, roll: S.settings.cycleAutoRollover,
      density: S.settings.density, ed: (S.settings.editorLayout || {}).mode, parsed: QuickAdd.parse("Fix login +errand", qaOpts()), toast: document.querySelector("#toasts").textContent }));
    ok(r.qa === "trellis" && r.chosen === true, "quick-add style set through the quick-add setter (chosen, never migrated)");
    ok((before.tags || []).length === 0 && (r.parsed.tags || []).includes("errand"), "quick add now reads +word as a tag (Trellis syntax): " + JSON.stringify(r.parsed.tags));
    ok(r.keys === "plane" && r.look === "plane" && r.cls && r.ed === "panel", "Plane keys, the Plane look (body class) and its details peek");
    ok(r.view === "kanban" && r.roll === true && r.density === "compact", "new projects open as a board; cycles roll over; compact rows");
    ok(/Changed \d+ settings/.test(r.toast) && /Undo/.test(r.toast), "one notice with Undo: " + r.toast);
    const p2 = await ev(() => { const x = createProject({ name: "Board probe" }); return { v: (S.projects[x.id].view || S.projects[x.id].defaultView || ""), prefer: S.settings.defaultView }; });
    ok(p2.prefer === "kanban", "the project default view reads kanban");
  });

  /* ---------- PRE-05: Mindwtr → Clarify and the Inbox ---------- */
  await T("PRE-05", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    await ev(() => Presets.apply("todoist"));
    ok(await ev(() => S.settings.clarifyMode === "quick" && S.settings.todayModel === "today" && S.settings.homeRoute === "today"), "Todoist: Quick clarify, a Today list, home is Today");
    await p.click('.pst-card[data-pst="todoist"] [data-act="pst-preview"]'); await wait(250);
    ok(await ev(() => document.querySelectorAll("#modalWrap [data-pst-pick]").length === 0 && /Inbox works as a project \(Todoist\)/.test(document.querySelector(".pst-ibx").textContent)), "the Inbox mode is a workspace record: the step says how Todoist keeps it, links to it, and changes nothing");
    await p.click('#modalWrap [data-act="close-modal"]'); await wait(100);
    await ev(() => Presets.apply("mindwtr"));
    const r = await ev(() => ({ c: S.settings.clarifyMode, tm: S.settings.todayModel, home: S.settings.homeRoute, qa: S.settings.quickAddMode, keys: S.settings.keyPreset || "standard", look: S.settings.lookFeel, rc: S.settings.reviewContexts, nav: [...document.querySelectorAll("#side [data-route]")].map(x => x.dataset.route) }));
    ok(r.c === "guided" && r.rc === true, "Mindwtr: guided Clarify, the contexts step in the weekly review");
    ok(r.tm === "focus" && r.home === "focus" && !r.nav.includes("today") && r.nav.includes("focus"), "Focus as the today list and home; Today leaves the sidebar");
    ok(r.qa === "mindwtr" && r.keys === "standard" && r.look === "mindwtr", "Mindwtr syntax, keys and look");
  });

  /* ---------- PRE-06: Taskwarrior → keys and syntax ---------- */
  await T("PRE-06", async ({ p, ev, ok, wait, load, go }) => {
    await load(); await go("inbox");
    await ev(() => { createTask({ title: "Mow the lawn", status: "inbox" }); render(); Presets.apply("taskwarrior"); });
    const r = await ev(() => ({ keys: S.settings.keyPreset, qa: S.settings.quickAddMode, fd: filterMode(), order: S.settings.listOrder, badge: S.settings.urgencyBadge, home: S.settings.homeRoute, parsed: QuickAdd.parse("Pay rent +bills", qaOpts()) }));
    ok(r.keys === "vim" && r.qa === "trellis" && r.fd === "mindwtr" && (r.parsed.tags || []).includes("bills"), "vim keys, +tag syntax, attribute filters (attr:value)");
    ok(r.order === "urgency" && r.badge === true && r.home === "next", "urgency order with the badge on rows; home is Next (task next)");
    await go("inbox"); await ev(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
    await p.keyboard.press("j"); await wait(150); await p.keyboard.press("x"); await wait(250);
    ok(await ev(() => Object.values(S.tasks).find(t => t.title === "Mow the lawn").status === "done"), "x completes the selected task (vim keys)");
  });

  /* ---------- PRE-07: partial apply ---------- */
  await T("PRE-07", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    await p.click('.pst-card[data-pst="things"] [data-act="pst-preview"]'); await wait(250);
    const all = await ev(picks);
    await p.uncheck('#modalWrap [data-pst-pick="settings:lookFeel"]'); await p.uncheck('#modalWrap [data-pst-pick="settings:keyPreset"]'); await p.uncheck('#modalWrap [data-pst-pick="settings:weekStart"]');
    await p.click('#modalWrap [data-act="pst-apply"]'); await wait(300);
    const r = await ev(() => ({ look: S.settings.lookFeel || "trellis", keys: S.settings.keyPreset || "standard", ws: S.settings.weekStart, prio: S.settings.priorities, cm: S.settings.clarifyMode, left: Presets.plan("things").map(c => c.id) }));
    ok(r.look === "trellis" && r.keys === "standard" && r.ws !== 0, "unticked changes stay as they were");
    ok(r.prio === false && r.cm === "quick", "ticked ones apply (no priorities, Quick clarify)");
    ok(JSON.stringify(r.left.sort()) === JSON.stringify(["settings:keyPreset", "settings:lookFeel", "settings:weekStart"]), `only the skipped ones remain (${all.length} listed): ` + r.left.join(","));
    // mixing: applying a preset changes only what it lists
    await ev(() => { S.settings.lfNotesSerif = true; S.settings.pomo = { work: 40 }; Presets.apply("obsidian"); });
    ok(await ev(() => S.settings.notesLook === "obsidian" && S.settings.lfNotesSerif === true && S.settings.pomo.work === 40 && S.settings.priorities === false), "Obsidian changes only its own keys; unlisted ones stay");
  });

  /* ---------- PRE-08: one Undo restores everything; the reset preset ---------- */
  await T("PRE-08", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    const snap = () => ev(() => JSON.stringify({ s: S.settings, nav: lpGet("navHidden", null), f2: lpGet("f2Mode", null) }));
    const before = await snap();
    await p.click('.pst-card[data-pst="mstodo"] [data-act="pst-preview"]'); await wait(250);
    await p.click('#modalWrap [data-act="pst-apply"]'); await wait(300);
    ok(await ev(() => S.settings.lookFeel === "mstodo" && (lpGet("navHidden") || []).includes("waiting") && S.settings.confirmDelete === true), "To Do applied (look, sidebar items, Confirm before deleting)");
    await p.click("#toasts .toast button"); await wait(400);
    const after = await snap();
    const strip = s => { const o = JSON.parse(s); delete o.s.defaultsRev; delete o.s.digestFired; return JSON.stringify(o); }; // timers, not the preset
    if (strip(after) !== strip(before)) { const A = JSON.parse(strip(after)), B = JSON.parse(strip(before)); console.log("DIFF", JSON.stringify(Object.keys(Object.assign({}, A.s, B.s)).filter(k => JSON.stringify(A.s[k]) !== JSON.stringify(B.s[k])).map(k => [k, B.s[k], A.s[k]])), A.nav, B.nav); }
    ok(strip(after) === strip(before), "Undo puts every setting and device pref back");
    ok(await ev(() => !document.body.classList.contains("lf-mstodo")), "…and the look");
    // reset everything to Trellis defaults
    await ev(() => { Presets.apply("plane"); Presets.apply("things"); });
    await ev(() => Presets.apply("trellis"));
    const r = await ev(() => ({ look: S.settings.lookFeel, keys: S.settings.keyPreset || "standard", qa: S.settings.quickAddMode, nav: lpGet("navHidden", null), left: Presets.plan("trellis").length, d: S.settings.density }));
    ok(!r.look && r.keys === "standard" && r.qa === "mindwtr" && r.nav === null && r.d === "comfortable" && r.left === 0, "Trellis defaults puts every preset key back to its default");
  });

  /* ---------- PRE-09: which preset the settings are closest to ---------- */
  await T("PRE-09", async ({ ev, ok, wait, openPresets }) => {
    await openPresets();
    await ev(() => Presets.apply("vikunja")); await wait(300);
    const r = await ev(() => ({ c: Presets.closest(), text: document.querySelector(".pst-close").textContent, m: Presets.matches("vikunja") }));
    ok(r.c.id === "vikunja" && r.m.n === r.m.total, "after Vikunja every one of its settings matches");
    ok(r.text === `Matches Vikunja: ${r.m.n} of ${r.m.total} settings`, "the page says so: " + r.text);
    await ev(() => { S.settings.quickAddMode = "todoist"; saveSettings(); window.refreshSettings(); }); await wait(200);
    ok(await ev(() => Presets.matches("vikunja").n === Presets.matches("vikunja").total - 1), "one setting changed by hand: one fewer match");
  });

  /* ---------- PRE-10: your own presets ---------- */
  await T("PRE-10", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    await ev(() => Presets.apply("ticktick")); await wait(300); // the apply redraws the dialog: type into the new name box
    await p.fill("#pst-name", "My TickTick"); await p.press("#pst-name", "Enter");
    await p.waitForFunction(() => Object.keys(S.settings.userPresets || {}).length > 0, null, { timeout: 5000 }); await wait(100);
    const s1 = await ev(() => { const m = S.settings.userPresets; const id = Object.keys(m)[0]; return { id, x: m[id], cards: [...document.querySelectorAll(".pst-card")].filter(c => c.querySelector('[data-act="pst-del"]')).map(c => c.querySelector(".pst-nm").textContent) }; });
    ok(s1.x.name === "My TickTick" && s1.x.settings.quickAddMode === "ticktick" && s1.x.settings.lookFeel === "ticktick" && s1.x.updatedAt > 0 && s1.cards.includes("My TickTick"), "Save current settings keeps every preset key (" + Object.keys(s1.x.settings).length + " settings) under its name");
    await ev(() => Presets.apply("trellis"));
    await p.click(`.pst-card[data-pst="${s1.id}"] [data-act="pst-preview"]`); await wait(250);
    ok(await ev(() => document.querySelector(".pst-offer h2").textContent === "My TickTick" && document.querySelectorAll("#modalWrap [data-pst-pick]").length > 5), "previews like a built-in one");
    await p.click('#modalWrap [data-act="pst-apply"]'); await wait(300);
    ok(await ev(() => S.settings.quickAddMode === "ticktick" && S.settings.lookFeel === "ticktick" && Presets.plan("ticktick").length === 0), "and applies: back to the saved TickTick setup");
    await p.click(`.pst-card[data-pst="${s1.id}"] [data-act="pst-ren"]`); await wait(200);
    await p.fill('#modalWrap [name="name"]', "Ticky"); await p.press('#modalWrap [name="name"]', "Enter"); await wait(300);
    ok(await ev(id => S.settings.userPresets[id].name === "Ticky" && !!document.querySelector(`.pst-card[data-pst="${id}"]`) && document.querySelector(`.pst-card[data-pst="${id}"] .pst-nm`).textContent === "Ticky", s1.id), "rename");
    await p.click(`.pst-card[data-pst="${s1.id}"] [data-act="pst-del"]`); await wait(300);
    ok(await ev(id => !S.settings.userPresets && !document.querySelector(`.pst-card[data-pst="${id}"]`), s1.id), "delete");
    await p.click("#toasts .toast:last-child button"); await wait(300);
    ok(await ev(id => S.settings.userPresets && S.settings.userPresets[id].name === "Ticky", s1.id), "…with Undo");
    ok(await ev(() => { const id = Presets.user.save("  <b>x</b>\u0007  "); return S.settings.userPresets[id].name; }) === "bx/b", "names are plain text (no markup, no control characters)");
    ok(await ev(() => { S.settings.userPresets.uEvil = { name: "Evil", settings: { quickAddMode: "nope", syncToken: "s", lookFeel: "plane" } }; return Presets.user.list().find(p => p.id === "uEvil").settings; }).then(s => JSON.stringify(s) === JSON.stringify({ lookFeel: "plane" })), "a synced preset is read through the same checks (bad values and secrets dropped)");
  });

  /* ---------- PRE-11: the userPresets key syncs with the "choices" group ---------- */
  await T("PRE-11", async ({ ev, ok, load }) => {
    await load();
    const r = await ev(() => {
      const g = TrellisSync.SYNC_GROUPS.find(x => x.id === "choices");
      const a = TrellisSync.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { userPresets: { uA: { name: "A", updatedAt: 10, settings: { density: "compact" }, device: {} } } } }, { deviceId: "a", settingsTrack: { userPresets: { hash: "x", stamp: 5 } } }, 1000).snapshot;
      const b = TrellisSync.buildSnapshotFrom({ tasks: {}, projects: {}, settings: { userPresets: { uB: { name: "B", updatedAt: 20, settings: { density: "spacious" }, device: {} } } } }, { deviceId: "b", settingsTrack: { userPresets: { hash: "y", stamp: 6 } } }, 1000).snapshot;
      const m = TrellisSync.mergeSnapshots(a, b, { now: 2000 }).snapshot.settings.userPresets;
      return { inGroup: g.keys.includes("userPresets") && TrellisSync.SYNC_KEYS.includes("userPresets"), off: TrellisSync.skippedKeys({ choices: false }).includes("userPresets"), merged: Object.keys(m || {}).sort().join() };
    });
    ok(r.inGroup && r.off, "userPresets is a synced key in the \"choices\" group (off with the group)");
    ok(r.merged === "uA,uB", "two devices' presets merge per preset: " + r.merged);
  });

  /* ---------- PRE-12: the settings file carries your presets, strictly ---------- */
  await T("PRE-12", async ({ ev, ok, load }) => {
    await load();
    const r = await ev(async () => {
      await lzJS("io/settings-file"); Presets.user.save("Mine");
      const f = SettingsFile.build(); const id = Object.keys(S.settings.userPresets)[0];
      const good = JSON.parse(JSON.stringify(f)); good.settings.userPresets[id].name = "Renamed";
      const evil = JSON.parse(JSON.stringify(f)); evil.settings.userPresets.uBad = { name: "Bad", settings: { syncToken: "x" } }; evil.settings.userPresets.uOk = { name: "Ok", settings: { density: "compact" } };
      const evil2 = JSON.parse(JSON.stringify(f)); evil2.settings.userPresets.uX = { name: "X", settings: { density: "huge" } };
      const p1 = SettingsFile.plan(JSON.stringify(good)), p2 = SettingsFile.plan(JSON.stringify(evil)), p3 = SettingsFile.plan(JSON.stringify(evil2));
      const c2 = p2.changes.find(c => c.key === "userPresets");
      return { has: !!f.settings.userPresets && f.settings.userPresets[id].name === "Mine", c1: p1.changes.map(c => c.key), c2: c2 ? Object.keys(c2.to).sort().join() : "", c3: (p3.changes.find(c => c.key === "userPresets") || { to: {} }).to.uX };
    });
    ok(r.has, "Export settings includes your presets");
    ok(r.c1.includes("userPresets"), "an edited file previews the change");
    ok(!r.c2.includes("uBad") && r.c2.includes("uOk") && r.c3 === undefined, "a preset naming a secret or a bad value is left out on import: " + r.c2);
  });

  /* ---------- PRE-13: export / import a preset file ---------- */
  await T("PRE-13", async ({ p, ev, ok, wait, openPresets }) => {
    await openPresets();
    await ev(() => { Presets.apply("superprod"); Presets.user.save("SP way"); Presets.apply("trellis"); }); await wait(300);
    const id = await ev(() => Object.keys(S.settings.userPresets)[0]);
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click(`.pst-card[data-pst="${id}"] [data-act="pst-export"]`)]);
    const text = require("fs").readFileSync(await dl.path(), "utf8"); const f = JSON.parse(text);
    ok(dl.suggestedFilename() === "trellis-preset-sp-way.json" && f.format === "trellis-preset" && f.version === 1 && f.name === "SP way" && f.settings.quickAddMode === "superprod", "Export: {format: trellis-preset, version: 1, name, settings, device}");
    ok(!/syncToken|tasks|\"pages\"/.test(text), "no secrets or library data in it");
    await ev(() => { delete S.settings.userPresets; saveSettings(); window.refreshSettings(); }); await wait(200);
    await p.setInputFiles('.pst-imp input[type=file]', { name: "sp.json", mimeType: "application/json", buffer: Buffer.from(text) }); await wait(400);
    const r = await ev(() => { const x = Object.values(S.settings.userPresets || {})[0]; return { name: x && x.name, qa: x && x.settings.quickAddMode, toast: document.querySelector("#toasts").textContent }; });
    ok(r.name === "SP way" && r.qa === "superprod" && /Imported “SP way”/.test(r.toast), "Import adds it to your presets: " + r.toast);
    ok(await ev(() => { const id = Object.keys(S.settings.userPresets)[0]; Presets.apply(id); return S.settings.quickAddMode === "superprod" && S.settings.lookFeel === "superprod"; }), "…and it applies like the others");
  });

  /* ---------- PRE-14: hostile preset files ---------- */
  await T("PRE-14", async ({ p, ev, ok, wait, load }) => {
    await load();
    const r = await ev(() => {
      const base = { format: "trellis-preset", version: 1, name: "X", settings: { density: "compact" } };
      const t = o => Presets.readFile(typeof o === "string" ? o : JSON.stringify(o));
      const proto = t('{"format":"trellis-preset","version":1,"name":"P","settings":{"__proto__":{"polluted":1},"density":"compact"}}');
      const ctor = t('{"format":"trellis-preset","version":1,"name":"P","settings":{"constructor":{"prototype":{"polluted":1}}}}');
      return {
        ok: t(base).ok, proto: proto.ok, ctor: ctor.ok, polluted: ({}).polluted === undefined,
        secret: t(Object.assign({}, base, { settings: { syncToken: "abc", density: "compact" } })).ok,
        apiKey: t(Object.assign({}, base, { device: { aiApiKey: "k" } })).ok,
        lib: t(Object.assign({}, base, { tasks: { a: { title: "x" } } })).ok, libKey: t(Object.assign({}, base, { settings: { areas: [] } })).ok, sync: t(Object.assign({}, base, { settings: { sync: { url: "x" } } })).ok,
        unknown: t(Object.assign({}, base, { settings: { density: "compact", fooBar: 1, quickAddMode: "emacs" }, extra: 1 })),
        big: t(JSON.stringify(Object.assign({}, base, { pad: "x".repeat(70000) }))).ok, fmt: t({ format: "trellis-settings", version: 1 }).ok, ver: t({ format: "trellis-preset", version: "1" }).ok, json: t("{nope").ok,
        deep: t('{"format":"trellis-preset","version":1,"settings":' + "[".repeat(20) + "]".repeat(20) + "}").ok,
        name: t(Object.assign({}, base, { name: "<img src=x onerror=alert(1)>" + "y".repeat(100) })).preset.name,
      };
    });
    ok(r.ok, "a plain preset file reads");
    ok(!r.proto && !r.ctor && r.polluted, "prototype keys: refused, nothing polluted");
    ok(!r.secret && !r.apiKey, "a secret anywhere refuses the whole file");
    ok(!r.lib && !r.libKey && !r.sync, "library data and sync settings refuse it too");
    ok(r.unknown.ok && JSON.stringify(r.unknown.preset.settings) === JSON.stringify({ density: "compact" }) && ["extra", "settings:fooBar", "settings:quickAddMode"].every(k => r.unknown.skipped.includes(k)), "unknown keys and bad values are skipped and listed: " + r.unknown.skipped.join(","));
    ok(!r.big && !r.fmt && !r.ver && !r.json && !r.deep, "oversize, another format, a bad version, broken or deep JSON: refused");
    ok(r.name.length <= 60 && !/[<>]/.test(r.name), "the name is plain text, at most 60 characters");
    await ev(() => Presets.importText(JSON.stringify({ format: "trellis-preset", version: 1, name: "S", settings: { syncToken: "x" } }))); await wait(200);
    ok(await ev(() => /nothing was imported/.test(document.querySelector("#modalWrap").textContent) && !S.settings.userPresets), "the refusal is shown and nothing is saved");
  });

  /* ---------- PRE-15: 400 px, light and dark, keyboard, German ---------- */
  for (const scheme of ["light", "dark"]) {
    await T("PRE-15-" + scheme, async ({ p, ev, ok, wait, openPresets }) => {
      await openPresets();
      const r = await ev(() => { const de = document.documentElement; const wide = [...document.querySelectorAll(".pst-card")].filter(x => x.getBoundingClientRect().right > innerWidth + 1).length;
        const c = document.querySelector(".pst-card"); return { sw: de.scrollWidth, cw: de.clientWidth, wide, fg: getComputedStyle(c).color, bg: getComputedStyle(c).backgroundColor }; });
      ok(r.sw <= r.cw + 1 && r.wide === 0, `400 px: no horizontal scroll (${r.sw}/${r.cw}), every card fits`);
      ok(r.fg !== r.bg, `${scheme}: text ${r.fg} on ${r.bg}`);
      await p.focus('.pst-card[data-pst="todoist"] [data-act="pst-preview"]'); await p.keyboard.press("Enter");
      // the preview step is drawn by a lazily loaded file: wait for it (and for focus to move into it) instead of a fixed 300 ms
      await p.waitForFunction(() => document.querySelector("#modalWrap .pst-offer") && document.activeElement && document.activeElement.matches("#modalWrap input, #modalWrap button"), null, { timeout: 10000 }).catch(() => {});
      ok(await ev(() => document.querySelector("#modalWrap .pst-offer") && document.activeElement && document.activeElement.matches("#modalWrap input, #modalWrap button")), "Preview opens from the keyboard and focus moves into the step");
      const m = await ev(() => { const de = document.documentElement; return { sw: de.scrollWidth, cw: de.clientWidth }; });
      ok(m.sw <= m.cw + 1, "the step fits at 400 px");
    }, { width: 400, scheme });
  }
  await T("PRE-15-de", async ({ ev, ok, openPresets }) => {
    await openPresets();
    const r = await ev(() => ({ t: document.querySelector('[data-sec="pst"] h3').textContent, raw: /\bpst\.[a-zA-Z]/.test(document.querySelector(".st-pane").textContent), about: document.querySelector('.pst-card[data-pst="things"] .sub').textContent }));
    ok(r.t === "Vorlagen" && !r.raw && /Prioritäten/.test(r.about), "German: " + r.t + " · " + r.about);
  }, { init: () => { try { localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: {}, settings: { language: "de" } })); } catch (e) {} } });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `presets.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
