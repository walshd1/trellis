/* Targeted Settings redraws (js/settings/settings-page.js "body:draw"; CONTRACT.md section 5, window.refreshSettings): a redraw of the
 * Settings page on screen replaces only the sections whose HTML changed and keeps the other sections' nodes; typing in one
 * section survives updates of another; a new route draws the whole page; and drawing in place gives the same page as a
 * full draw in every category (no AFTER fn adds its widget twice to a kept section). The page is the "settingspage" Lazy group
 * (js/settings/settings-page.js): with no idle prefetch, a deep link, openSettingsAt and settings in Ctrl+K load it first.
 * Run: node app/test/settings-redraw.smoke.js */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const assert = require("node:assert");

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto("file://" + path.resolve(__dirname, "../index.html") + "#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
  const SC = require("./smoke-lib.js").serialChecks(); let n = 0; const ok = (c, m) => { n++; SC.check(c, m); };
  const ev = (f, a) => p.evaluate(f, a);
  const frames = () => ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
  /** Open a Settings route and wait until its lazy sections stop changing it (a redraw each round draws what loaded meanwhile). */
  const open = async route => {
    await ev(r => go(r), route);
    await p.waitForSelector("#viewBody .st-pane");
    let last = -1;
    for (let i = 0; i < 40; i++) { await frames(); const c = await ev(() => { renderBody(); return Flows.redraws.full + Flows.redraws.sections; }); if (c === last) break; last = c; }
  };

  // two sections of our own in General: A has a text field, B shows a counter that a timer changes
  await ev(() => {
    window.__rdB = 0;
    SETTINGS_SECTIONS.push({ id: "rdA", title: () => "Redraw A", html: () => `<form data-form="rd-a" autocomplete="off"><input class="ctl" name="q" aria-label="q"><input type="file" data-act-change="rd-file" hidden></form>` });
    SETTINGS_SECTIONS.push({ id: "rdB", title: () => "Redraw B", html: () => `<p class="rd-b">count ${window.__rdB}</p>` });
    SETTINGS_SECTIONS.push({ id: "rdD", title: () => "Redraw D", html: () => `<form data-form="rd-d" autocomplete="off"><input class="ctl" name="email" aria-label="e"><input class="ctl" type="password" name="passphrase" aria-label="p"><span class="rd-d">${window.__rdD || 0}</span></form>` });
    SETTINGS_SECTIONS.push({ id: "rdC", title: () => "Redraw C", html: () => `<select class="ctl rd-sel" aria-label="c"><option value="a" selected>a</option><option value="b">b</option></select><input class="ctl rd-c2" aria-label="c2" value="x">` });
  });
  await open("settings/general");
  const ids = () => ev(() => [...document.querySelectorAll("#viewBody .st-pane > section[data-sec]")].map(el => el.dataset.sec));
  const mark = () => ev(() => { window.__nodes = [...document.querySelectorAll("#viewBody .st-pane > section[data-sec]")]; window.__r0 = Object.assign({}, Flows.redraws); });
  const same = () => ev(() => [...document.querySelectorAll("#viewBody .st-pane > section[data-sec]")].map((el, i) => [el.dataset.sec, el === window.__nodes[i]]));
  ok((await ids()).includes("rdA") && (await ids()).includes("rdB"), "the test sections are drawn in Settings → General");

  // RD-01: nothing changed → no node replaced, no full redraw
  await mark();
  await ev(() => { refreshSettings(); }); await frames();
  let r = await same();
  ok(r.every(x => x[1]), "RD-01 a refresh with nothing changed keeps every section's DOM node");
  ok(await ev(() => Flows.redraws.full === window.__r0.full && Flows.redraws.sections === window.__r0.sections), "RD-01 and counts no full redraw and no section replacement");

  // RD-02: one section's HTML changed → only that section is replaced
  await mark();
  await ev(() => { window.__rdB++; refreshSettings(); }); await frames();
  r = await same();
  ok(r.find(x => x[0] === "rdB")[1] === false && await ev(() => document.querySelector("#viewBody .rd-b").textContent) === "count 1", "RD-02 a changed section is replaced with its new HTML");
  ok(r.filter(x => x[0] !== "rdB").every(x => x[1]), "RD-02 the unchanged sections keep their nodes");
  ok(await ev(() => Flows.redraws.full === window.__r0.full && Flows.redraws.sections === window.__r0.sections + 1), "RD-02 one section replacement, no full redraw");

  // RD-03: typing in A survives an update of B (a timer, not the user's event); A's file input is the same node
  await mark();
  const fileBefore = await ev(() => { window.__file = document.querySelector('#viewBody input[data-act-change="rd-file"]'); return !!window.__file; });
  await p.click('#viewBody form[data-form="rd-a"] input[name="q"]');
  await p.keyboard.type("half typ");
  await ev(() => new Promise(res => setTimeout(() => { window.__rdB++; refreshSettings(); res(); }, 0)));
  await frames();
  await p.keyboard.press("ArrowLeft"); await p.keyboard.type("X");
  const t = await ev(() => { const i = document.querySelector('#viewBody form[data-form="rd-a"] input[name="q"]'); return { v: i.value, focus: document.activeElement === i, b: document.querySelector("#viewBody .rd-b").textContent, file: document.querySelector('#viewBody input[data-act-change="rd-file"]') === window.__file }; });
  r = await same();
  ok(t.b === "count 2", "RD-03 the other section updates while the user types");
  ok(t.v === "half tyXp" && t.focus, "RD-03 the typed text, focus and caret stay in the field being typed into");
  ok(r.find(x => x[0] === "rdA")[1] && fileBefore && t.file, "RD-03 the section being typed into keeps its nodes (its file input too)");
  await p.keyboard.press("Tab");

  // RD-04: a held section (typed into, its HTML changed by a script) waits; the next render after typing draws it
  await ev(() => { SETTINGS_SECTIONS.find(x => x.id === "rdA").html = () => `<form data-form="rd-a" autocomplete="off"><input class="ctl" name="q" aria-label="q"><span class="rd-a2">v2</span></form>`; });
  await p.click('#viewBody form[data-form="rd-a"] input[name="q"]'); await p.keyboard.type("more");
  await ev(() => new Promise(res => setTimeout(() => { window.__rdB++; refreshSettings(); res(); }, 0))); await frames();
  const held = await ev(() => ({ a2: !!document.querySelector("#viewBody .rd-a2"), b: document.querySelector("#viewBody .rd-b").textContent, v: document.querySelector('#viewBody form[data-form="rd-a"] input[name="q"]').value }));
  ok(!held.a2 && held.b === "count 3" && held.v.endsWith("more"), "RD-04 a changed section being typed into waits while the others update");
  await ev(() => { document.activeElement.blur(); render(); }); await frames();
  ok(await ev(() => !!document.querySelector("#viewBody .rd-a2")), "RD-04 once the field is left, the next render draws it");

  // RD-05: a new route (category) draws the whole page
  await mark();
  await open("settings/appearance"); await open("settings/general");
  ok(await ev(() => Flows.redraws.full > window.__r0.full), "RD-05 a category change draws the whole page");

  // RD-06: in every category, a redraw in place gives the same page as a full draw (AFTER fns are idempotent on kept sections)
  const cats = await ev(() => [...document.querySelectorAll("#viewBody .st-cats [data-route]")].map(el => el.dataset.route));
  const bad = [];
  for (const c of cats) {
    await open(c);
    const full = await ev(() => document.querySelector("#viewBody .st-page").outerHTML);
    await ev(() => { window.__r1 = Flows.redraws.full; renderBody(); });
    const again = await ev(() => ({ html: document.querySelector("#viewBody .st-page").outerHTML, full: Flows.redraws.full - window.__r1 }));
    if (again.html !== full || again.full) bad.push(c + (again.full ? " (full redraw)" : " (differs)"));
  }
  ok(cats.length >= 10 && !bad.length, "RD-06 every category redraws in place to the same page: " + (bad.join(", ") || cats.length + " categories"));

  // RD-11: a section whose HTML is the same but whose control the user changed (a choice its handler refused) is drawn
  // again, as the whole-page redraw did (w13-wave-e W13E-05: Cancel leaves Settings → Sync's destination picker as it was)
  await open("settings/general"); await mark();
  await ev(() => { document.querySelector("#viewBody .rd-sel").value = "b"; refreshSettings(); }); await frames();
  r = await same();
  ok(await ev(() => document.querySelector("#viewBody .rd-sel").value) === "a" && r.find(x => x[0] === "rdC")[1] === false && r.filter(x => x[0] !== "rdC").every(x => x[1]), "RD-11 a changed control not being typed into is put back by redrawing its section only");

  // RD-13: an address typed into a form, then focus moved to the form's next field: a script's redraw of that section keeps
  // the address (the field's change event used to drop the "typing" mark, and the redraw wiped it: accounts PAS-07 on WebKit)
  await open("settings/general");
  await p.fill('form[data-form="rd-d"] input[name="email"]', "robin@example.org");
  await p.focus('form[data-form="rd-d"] input[name="passphrase"]');
  await ev(() => new Promise(r => setTimeout(() => { window.__rdD = (window.__rdD || 0) + 1; refreshSettings(); r(); }, 0))); await frames();
  ok(await p.inputValue('form[data-form="rd-d"] input[name="email"]') === "robin@example.org", "RD-13 a redraw after focus left a typed field keeps its text");
  await p.fill('form[data-form="rd-d"] input[name="passphrase"]', "typed"); await ev(() => document.activeElement.blur());
  await ev(() => new Promise(r => setTimeout(() => { window.__rdD = (window.__rdD || 0) + 1; refreshSettings(); r(); }, 0))); await frames();
  ok(await ev(() => { const f = document.querySelector('form[data-form="rd-d"]'); return f.email.value === "robin@example.org" && f.passphrase.value === "typed" && f.querySelector(".rd-d").textContent === String(window.__rdD); }), "RD-13 with focus outside the form both typed fields survive and the section still updates");

  // RD-07..10: the Settings page is the "settingspage" Lazy group (js/settings/settings-page.js), out of start-up. With the
  // idle prefetch held back, everything that needs it loads it first: a deep link, openSettingsAt, settings in Ctrl+K.
  const fresh = async hash => {
    const q = await (await b.newContext()).newPage(); q.on("pageerror", e => errs.push(e.message));
    await q.addInitScript(() => { window.requestIdleCallback = () => 0; }); // no idle prefetch (js/core/ui-base.js Lazy "idle")
    await q.goto("file://" + path.resolve(__dirname, "../index.html") + hash);
    await q.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    return q;
  };
  let q = await fresh("#inbox");
  ok(await q.evaluate(() => !Lazy.loaded("settingspage") && typeof refreshSettings === "function" && (refreshSettings(), true)), "RD-07 the Settings page is not loaded at start-up; refreshSettings is there and does nothing");
  await q.evaluate(() => openSettingsAt("pomo"));
  await q.waitForSelector('#viewBody [data-sec="pomo"]', { timeout: 15000 });
  ok(await q.evaluate(() => Lazy.loaded("settingspage") && S.route === "settings/time"), "RD-08 openSettingsAt loads the page and opens the section's category");
  await q.close();
  q = await fresh("#settings/data");
  await q.waitForSelector('#viewBody [data-sec="data"]', { timeout: 15000 });
  ok(true, "RD-09 a deep link to a Settings category loads the page and draws it");
  await q.close();
  q = await fresh("#inbox");
  await q.evaluate(() => openPalette()); await q.waitForSelector("#pl-pal-q");
  await q.type("#pl-pal-q", "Week starts");
  await q.waitForFunction(() => /Week starts on/.test((document.querySelector(".pl-pal") || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
  ok(await q.evaluate(() => Lazy.loaded("settingspage") && /Week starts on/.test(document.querySelector(".pl-pal").textContent)), "RD-10 settings in Ctrl+K load the page and list the matching setting");
  // RD-12: a section of a group whose start-up script has not run yet (a lazy file can run before later start-up scripts) is
  // left out instead of breaking the page; it shows on the next draw once the group is registered
  ok(await q.evaluate(() => { SETTINGS_SECTIONS.push({ id: "rd-early", lazy: "rd-not-yet", title: () => "Early", html: () => "<p>early</p>" });
    go("settings/general"); renderBody(); const fine = !!document.querySelector("#viewBody .fl-sec") && !document.querySelector('[data-sec="rd-early"]');
    SETTINGS_SECTIONS.pop(); return fine; }), "RD-12 a section of a not yet registered group is left out; the page still draws");
  await q.close();

  await b.close();
  assert.deepStrictEqual(errs, [], "page errors: " + errs.join("; "));
  console.log(`settings-redraw.smoke.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
