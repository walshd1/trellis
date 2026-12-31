/* The shared floating-menu helper Menu (js/core/ui-helpers.js, FEA-07) in the real page: a menu the test adds, then the
   task and project context menus and the quick-add popup that use it, and the menus' named slots (Pipes "menu:project",
   "menu:task"). Test ids MENU-xx.
   Run: node app/test/menu.smoke.js   (ONLY=MENU-01 runs a subset)
   Network is blocked. The menus' own suites still cover what their items do: fixes-ui and fixes-data (task menu), wave5-ui
   (quick-add popup), wave6-ui / wave7-ui (checklist step menu), edgeless (board menu). */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const { until, settle } = require("./wait-lib.js"); // wait for a state, never a fixed time
const S_ = suite("menu smoke");
/** Two test menus (#m1, #m2) with three items (the second disabled), an opener button #op and a log of closes. */
const playground = () => {
  const mk = id => `<div id="${id}" role="menu" style="position:fixed;width:120px"><button id="${id}a">a</button><button id="${id}b" disabled>b</button><button id="${id}c">c</button></div>`;
  document.body.insertAdjacentHTML("beforeend", `<div id="mp"><button id="op">open</button><button id="other">other</button>${mk("m1")}${mk("m2")}</div>`);
  window.mLog = [];
  window.openM = (id, o) => Menu.open(document.getElementById(id), Object.assign({ close: () => mLog.push("close " + id) }, o || {}));
  window.press = (key, o) => { const e = new KeyboardEvent("keydown", Object.assign({ key, bubbles: true, cancelable: true }, o || {})); (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented; };
  window.down = id => document.getElementById(id).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  window.fid = () => (document.activeElement || {}).id;
};
const T = (id, fn, o) => S_.T(id, async ({ p, ev, ok, wait }) => { await ev(playground); await fn({ p, ev, ok, wait }); }, o);

S_.run(async () => {
  /* MENU-01 open focuses the first enabled item; ArrowDown / ArrowUp move through the enabled items and wrap; Escape
     closes it once and returns the focus to the element that had it */
  await T("MENU-01", async ({ ev, ok }) => {
    const r = await ev(() => {
      document.getElementById("op").focus(); openM("m1"); const first = fid();
      press("ArrowDown"); const d1 = fid(); press("ArrowDown"); const d2 = fid(); press("ArrowUp"); const u1 = fid();
      const esc = press("Escape"); return { first, d1, d2, u1, esc, back: fid(), log: mLog.join("|"), open: !!Menu.el };
    });
    ok(r.first === "m1a", "the first enabled item has the focus");
    ok(r.d1 === "m1c" && r.d2 === "m1a" && r.u1 === "m1c", "the arrows skip the disabled item and wrap (" + [r.d1, r.d2, r.u1] + ")");
    ok(r.esc && r.back === "op" && r.log === "close m1" && !r.open, "Escape closes it once and returns the focus (" + r.back + ", " + r.log + ")");
  });

  /* MENU-02 what closes it: a press outside (not one inside it, nor on its opener o.at), a wheel outside, Tab (not
     prevented), opening another menu; opening the same menu again keeps it open */
  await T("MENU-02", async ({ ev, ok }) => {
    const r = await ev(() => {
      const out = [];
      openM("m1", { at: document.getElementById("op") }); down("m1c"); down("op"); out.push(Menu.el && Menu.el.id); down("other"); out.push(String(Menu.el)); // inside, opener, outside
      openM("m1"); document.getElementById("other").dispatchEvent(new WheelEvent("wheel", { bubbles: true })); out.push(String(Menu.el));
      openM("m1"); const tabPrevented = press("Tab"); out.push(String(Menu.el), tabPrevented);
      openM("m1"); openM("m1"); out.push(Menu.el && Menu.el.id); openM("m2"); out.push(Menu.el && Menu.el.id); Menu.close();
      return { out: out.join(), log: mLog.join("|") };
    });
    ok(r.out === "m1,null,null,null,false,m1,m2", "inside and opener presses keep it, outside / wheel / Tab close it, the same menu stays open, another replaces it (" + r.out + ")");
    ok(r.log === "close m1|close m1|close m1|close m1|close m2", "close() ran once per close (" + r.log + ")");
  });

  /* MENU-03 o.keys sees a key first; Menu.close(el) closes only el, Menu.close(null) nothing; with no menu open the keys
     pass through; place clamps to the window */
  await T("MENU-03", async ({ ev, ok }) => {
    const r = await ev(() => {
      openM("m1", { keys: e => { if (e.key === "ArrowDown") { mLog.push("keys"); return true; } return false; } }); press("ArrowDown"); const stay = fid();
      Menu.close(document.getElementById("m2")); Menu.close(null); const still = Menu.el && Menu.el.id; Menu.close(document.getElementById("m1"));
      const n = mLog.length; press("ArrowDown"); press("Escape"); const idle = !!Menu.el || mLog.length !== n;
      const m = document.getElementById("m2"); Menu.place(m, innerWidth + 500, -50); const b = m.getBoundingClientRect();
      return { stay, still, idle, log: mLog.join("|"), clamped: b.right <= innerWidth - 7 && b.top >= 7 };
    });
    ok(r.stay === "m1a" && r.log.startsWith("keys"), "o.keys handled ArrowDown, so the focus did not move");
    ok(r.still === "m1" && r.log === "keys|close m1", "Menu.close(other) and Menu.close(null) left it open; Menu.close(m1) closed it");
    ok(!r.idle, "with no menu open, keys close nothing");
    ok(r.clamped, "place keeps the menu inside the window");
  });

  /* MENU-04 the app's menus: the project menu (right-click a sidebar project) replaces the task menu and Escape returns
     to the sidebar row; the task menu opens with its first item focused and Escape closes it */
  await T("MENU-04", async ({ p, ev, ok }) => {
    await ev(() => { const pr = createProject({ name: "Garden" }); createTask({ title: "Rake leaves", status: "next", projectId: pr.id }); go("project-" + pr.id); });
    await until(p, () => !!document.querySelector("#viewBody .row[data-id]"));
    const row = p.locator('#viewBody .row[data-id]').first(); await row.click({ button: "right" }); await until(p, () => !document.getElementById("ctxMenu").hidden);
    const t = await ev(() => ({ open: !document.getElementById("ctxMenu").hidden, f: document.activeElement && document.activeElement.closest("#ctxMenu") ? 1 : 0 }));
    ok(t.open && t.f, "the task menu opens with the focus in it");
    await p.locator("#side [data-proj-drag]").first().click({ button: "right" }); await until(p, () => !!document.getElementById("pjMenu"));
    const pm = await ev(() => ({ task: document.getElementById("ctxMenu").hidden, pm: !!document.getElementById("pjMenu"), f: document.activeElement && document.activeElement.dataset.pm }));
    ok(pm.task && pm.pm && pm.f === "open", "the project menu replaced the task menu and has the focus (" + JSON.stringify(pm) + ")");
    await p.keyboard.press("ArrowUp"); const last = await ev(() => document.activeElement.dataset.pm);
    await p.keyboard.press("Escape"); await until(p, () => !document.getElementById("pjMenu"));
    const back = await ev(() => ({ gone: !document.getElementById("pjMenu"), row: !!(document.activeElement && document.activeElement.closest("#side [data-proj-drag]")) }));
    ok(last === "trash" && back.gone && back.row, "ArrowUp wraps to the last item; Escape removes it and focuses the sidebar row (" + last + " " + JSON.stringify(back) + ")");
  });

  /* MENU-08 a redraw of the sidebar replaces its entries: the focus stays on the same entry (it went to the page, so the
     keyboard started again from the top), also for the second of two alike, and a redraw never takes it from elsewhere */
  await T("MENU-08", async ({ ev, ok }) => {
    const r = await ev(() => {
      const pr = createProject({ name: "Orchard" }); createProject({ name: "Pond" }); renderSide();
      const row = () => document.querySelector(`#side [data-proj-drag="${pr.id}"] .nav`), nav = () => document.querySelector('#side .nav[data-route="today"]');
      const o = {}; row().focus(); const was = row(); renderSide(); o.project = document.activeElement === row() && row() !== was;
      nav().focus(); renderSide(); o.view = document.activeElement === nav();
      nav().after(nav().cloneNode(true)); SIDE_AFTER.push(s => { const n = s.querySelector('.nav[data-route="today"]'); n.after(n.cloneNode(true)); });
      document.querySelectorAll('#side .nav[data-route="today"]')[1].focus(); renderSide(); o.second = document.activeElement === document.querySelectorAll('#side .nav[data-route="today"]')[1];
      document.getElementById("op").focus(); renderSide(); o.elsewhere = fid(); return o;
    });
    ok(r.project && r.view, "a project's row and a view's entry keep the focus through a redraw (" + JSON.stringify(r) + ")");
    ok(r.second, "of two alike the same one keeps it"); ok(r.elsewhere === "op", "a redraw leaves the focus elsewhere alone");
  });

  /* PRESS-01 a redraw asked for before or during a press waits for its click (it replaced the pressed button and the click was
     lost: AFD-07 in CI); a long press, a release elsewhere and a drag let it through */
  await T("PRESS-01", async ({ p, ev, ok }) => {
    await ev(() => {
      const pr = createProject({ name: "Barn" }); createTask({ title: "Sweep", status: "next", projectId: pr.id }); go("project-" + pr.id);
      window.pClicks = 0; window.pDraws = 0; Hooks.on("render:end", () => { pDraws++; });
      document.addEventListener("click", e => { if (e.target.closest("#viewBody .row[data-id] .title, #viewBody .row[data-id]")) pClicks++; }, true);
    });
    await until(p, () => !!document.querySelector("#viewBody .row[data-id]")); await settle(p);
    const at = async () => { const b = await p.locator("#viewBody .row[data-id]").first().boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); };
    const frames = () => ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(pDraws)))));
    await ev(() => document.getElementById("search").focus()); // the press takes the focus from a field: its blur must not end the hold
    await at(); const n0 = await ev(() => { scheduleRender(); return pDraws; }); await p.mouse.down(); await ev(() => { invalidateHeader(); scheduleRender(); }); const n1 = await frames(); await p.mouse.up();
    ok(await until(p, n => pClicks === 1 && pDraws > n, n1), "the click arrives and the redraw follows (" + JSON.stringify(await ev(() => [pClicks, pDraws])) + ", before " + n0 + ")");
    await settle(p); await ev(() => { const d = document.getElementById("drawer"); if (d && !d.hidden) closeDrawer(); }); await settle(p);
    const n2 = await ev(() => pDraws); await p.mouse.move(5, 5); await p.mouse.down(); await ev(() => scheduleRender()); const n3 = await frames();
    ok(n3 === n2 && await until(p, n => pDraws > n, n2), "held while pressed, drawn during a long press"); await p.mouse.up();
    const n4 = await ev(() => { dispatchEvent(new PointerEvent("pointerdown")); scheduleRender(); dispatchEvent(new PointerEvent("pointercancel")); return pDraws; });
    ok(await until(p, n => pDraws > n, n4), "a cancelled press lets it through");
  });

  /* MENU-05 the quick-add popup: its button toggles it, the focus goes into it and Escape returns it to the button */
  await T("MENU-05", async ({ p, ev, ok }) => {
    await p.click("#qa"); await until(p, () => !!document.querySelector('#qaForm [data-act="w5u-qa-pop"][data-v="due"]'));
    const btn = '#qaForm [data-act="w5u-qa-pop"][data-v="due"]', open = () => !!document.querySelector(".w5u-qapop");
    await p.click(btn); await until(p, open);
    const a = await ev(() => ({ open: !!document.querySelector(".w5u-qapop"), f: !!(document.activeElement && document.activeElement.closest(".w5u-qapop")) }));
    ok(a.open && a.f, "the popup opens with the focus in it");
    await p.click(btn); ok(await until(p, () => !document.querySelector(".w5u-qapop")), "its button closes it again");
    await p.click(btn); await until(p, open); await p.keyboard.press("Escape"); await until(p, () => !document.querySelector(".w5u-qapop"));
    const b = await ev(() => ({ gone: !document.querySelector(".w5u-qapop"), f: document.activeElement && document.activeElement.dataset.act }));
    ok(b.gone && b.f === "w5u-qa-pop", "Escape closes it and returns the focus to its button");
  });

  /* MENU-06 the project page's ⋯ menu slot (Pipes "menu:project"): Theme and Cover are drawn with the menu, once each,
     after the first separator; another file's stage lands there too; the "Complete project?" step shows none of them
     (the Theme item used to be appended to it) */
  await T("MENU-06", async ({ p, ev, ok }) => {
    await ev(() => { const pr = createProject({ name: "Shed" }); Pipes.add("menu:project", (h, x) => h + `<button class="pj-mi" data-act="t-slot" data-v="${x.id}">Extra</button>`); go("project-" + pr.id); });
    const pop = '#viewHead [data-act="pj-pop"][data-v="menu"]', acts = () => [...document.querySelectorAll("#viewHead .pj-pop > *")].map(e => (e.classList.contains("pj-sep") ? "|" : e.dataset.act)).join(" ");
    await until(p, s => !!document.querySelector(s), pop); await p.click(pop);
    await until(p, () => !!document.querySelector("#viewHead .pj-pop"));
    const a = await ev(acts);
    ok(/^pj-complete-ask pj-cancel pj-archive \| ux-theme w9u-cover t-slot pj-views /.test(a), "the slot's items follow the first separator, in load order (" + a + ")");
    await ev(() => { render(); }); const b = await ev(acts);
    ok(b === a, "a redraw draws the same items, none twice");
    await p.click('#viewHead .pj-pop [data-act="pj-complete-ask"]'); await until(p, () => !!document.querySelector("#viewHead .pj-confirm"));
    const c = await ev(() => document.querySelectorAll('#viewHead .pj-pop [data-act="ux-theme"], #viewHead .pj-pop [data-act="w9u-cover"]').length);
    ok(c === 0, "the Complete project step has no Theme or Cover item (" + c + ")");
  });

  /* MENU-07 the task menu's slot (Pipes "menu:task"): right-clicking a task's complete button opens the menu with
     "Complete as of an earlier time…" at the top and focused; right-clicking the row does not show it */
  await T("MENU-07", async ({ p, ev, ok }) => {
    await ev(() => { createTask({ title: "Water plants", status: "next" }); go("next"); });
    const tg = '#viewBody .row[data-id] [data-act="toggle"]';
    await until(p, s => !!document.querySelector(s), tg);
    await p.click(tg, { button: "right" }); await until(p, () => !document.getElementById("ctxMenu").hidden);
    const a = await ev(() => { const m = document.getElementById("ctxMenu"), f = m.querySelector("button"); return { first: f && f.dataset.mg, focus: document.activeElement === f }; });
    ok(a.first === "asof" && a.focus, "the complete button's menu starts with Complete as of …, focused (" + JSON.stringify(a) + ")");
    await p.keyboard.press("Escape"); await until(p, () => document.getElementById("ctxMenu").hidden);
    await p.click('#viewBody .row[data-id] .title, #viewBody .row[data-id]', { button: "right", position: { x: 200, y: 10 } }); await until(p, () => !document.getElementById("ctxMenu").hidden);
    ok(await ev(() => !document.querySelector('#ctxMenu [data-mg="asof"]')), "the row's own menu has no Complete as of item");
  });
});
