/* Accessibility gaps closed after the k-a11y audit (docs/ACCESSIBILITY.md "What is tested"), in Chromium through Playwright
   with the network blocked:
     A11YG-01 task lists are named ARIA lists: rows are listitems, subtasks carry aria-level, posinset / setsize per level,
              and the roles come back after a re-render (js/core/a11y.js, part 6);
     A11YG-02 the calendar month view is an ARIA grid: column headers, aria-selected, aria-current="date", one Tab stop
              (roving tabindex) and arrows / Home / End / PageUp / PageDown between days (js/calendar/calendar-page.js);
     A11YG-03 whiteboard shapes move (arrows, Shift: 10) and resize (Alt + arrows, Shift: 10) from the keyboard, Tab reaches
              them, and the live region says the new position or size (js/whiteboard/edgeless.js);
     A11YG-04 forced colours (Windows high contrast): only a finished task shows a tick, in its row's round check button;
     A11YG-05 phone and tablet width: the closed menu is out of the Tab order (keyboard, switch and voice control), opens
              with focus inside, and is out again once closed.
   Run: NODE_PATH=/path/to/node_modules node app/test/a11y-gaps.smoke.js   (ONLY=A11YG-02 runs one) */
"use strict";
const { browserType } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { until } = require("./wait-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;

/** Run one test in a fresh page (network blocked, start-up done, the a11y group loaded); fn gets {p, ok, ev, wait}. */
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    await p.evaluate(() => Lazy.load("a11y"));
    await p.addStyleTag({ content: "#alerts{display:none!important}.local-banner{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await fn({ p, ok, ev, wait });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (e.stack || e.message)); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await browserType.launch();

  await T("A11YG-01", async ({ p, ok, ev, wait }) => {
    const ids = await ev(() => {
      const a = createTask({ title: "Parent A" }).id, b = createTask({ title: "Child A1" }).id, c = createTask({ title: "Child A2" }).id;
      const g = createTask({ title: "Grandchild" }).id, d = createTask({ title: "Parent B" }).id;
      makeSubtask(b, a); makeSubtask(c, a); makeSubtask(g, b); go("inbox"); return { a, b, c, g, d };
    });
    await wait(400);
    const r = await ev(ids => {
      const row = id => document.querySelector(`#viewBody .row[data-id="${id}"]`);
      const at = (id, k) => row(id) && row(id).getAttribute(k);
      const list = row(ids.a).parentElement;
      return {
        listRole: list.getAttribute("role"), listName: list.getAttribute("aria-label"), isList: list.classList.contains("list"),
        roles: Object.values(ids).map(id => at(id, "role")), lv: Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, at(id, "aria-level")])),
        pos: [at(ids.b, "aria-posinset"), at(ids.b, "aria-setsize"), at(ids.c, "aria-posinset"), at(ids.g, "aria-setsize")],
        top: [at(ids.a, "aria-setsize"), at(ids.d, "aria-setsize")],
        stray: [...list.children].filter(k => !k.getAttribute("role")).length,
        sel: document.querySelectorAll("#viewBody .list .row[data-id]").length,
      };
    }, ids);
    ok(r.isList && r.listRole === "list", "the #viewBody .list holding the rows is role=list (classes and markup unchanged)");
    ok(r.listName === "Inbox", "the list is named after the page heading: " + r.listName);
    ok(r.roles.every(x => x === "listitem"), "every .row[data-id] is a listitem");
    ok(r.lv.a === "1" && r.lv.b === "2" && r.lv.c === "2" && r.lv.g === "3" && r.lv.d === "1", "aria-level follows the subtask depth: " + JSON.stringify(r.lv));
    ok(r.pos.join() === "1,2,2,1", "posinset / setsize count the siblings at each level: " + r.pos.join());
    ok(r.top[0] === r.top[1] && Number(r.top[0]) >= 2, "top-level rows share one set: " + r.top.join());
    ok(r.stray === 0 && r.sel >= 5, "no child of the list is left without a role; .row[data-id] selectors still match");
    await ev(id => { updateTask(id, { title: "Parent B renamed" }); }, ids.d); await wait(400);
    ok(await ev(id => { const x = document.querySelector(`#viewBody .row[data-id="${id}"]`); return x.getAttribute("role") === "listitem" && x.parentElement.getAttribute("role") === "list"; }, ids.d), "the roles come back after a re-render");
    await ev(() => { S.ui.expanded = S.ui.expanded || {}; go("today"); }); await wait(300);
    await ev(() => { const t = createTask({ title: "Due today", due: today() }); return t.id; });
    // wait for the Today group's list instead of a fixed 400 ms (WebKit in CI read the view before it held one)
    await p.waitForFunction(() => document.querySelector("#viewBody .list[role=list] .row[data-id]"), null, { timeout: 5000 }).catch(() => {});
    const g = await ev(() => [...document.querySelectorAll("#viewBody .list[role=list]")].map(l => l.getAttribute("aria-label")));
    const why = g.length ? "" : await ev(() => JSON.stringify({ hash: location.hash, view: S.view, groups: [...document.querySelectorAll("#viewBody .group-h")].map(x => x.textContent.trim()), lists: document.querySelectorAll("#viewBody .list").length, rows: document.querySelectorAll("#viewBody .row[data-id]").length, dueToday: all().filter(t => t.due && dateOf(t.due) === today()).map(t => [t.title, t.status, t.due]), body: (document.getElementById("viewBody") || {}).textContent.replace(/\s+/g, " ").trim().slice(0, 300) }));
    ok(g.length >= 1 && g.every(Boolean), "lists in grouped views are named too: " + g.map(x => JSON.stringify(x)).join(" | ") + why);
  });

  await T("A11YG-02", async ({ p, ok, ev, wait }) => {
    await ev(() => { S.ui.calMode = "month"; S.ui.calDay = today(); go("calendar"); }); await p.evaluate(() => Lazy.load("calendar")); await ev(() => renderBody()); await wait(500);
    await p.waitForSelector("#viewBody .tc-month");
    const r = await ev(() => {
      const g = document.querySelector("#viewBody .tc-month");
      const cells = [...g.querySelectorAll("[role=gridcell]")];
      return {
        role: g.getAttribute("role"), name: g.getAttribute("aria-label"), rows: g.querySelectorAll("[role=row]").length,
        heads: g.querySelectorAll("[role=columnheader]").length, cells: cells.length,
        selected: cells.filter(c => c.getAttribute("aria-selected") === "true").map(c => c.dataset.v),
        unselected: cells.filter(c => c.getAttribute("aria-selected") === "false").length,
        current: cells.filter(c => c.getAttribute("aria-current") === "date").map(c => c.dataset.v),
        stops: [...g.querySelectorAll("button")].filter(b => b.tabIndex >= 0).filter(b => !b.closest(".tc-cell.sel")).length,
        dayStops: [...g.querySelectorAll(".tc-dn")].filter(b => b.tabIndex === 0).map(b => b.dataset.v), today: today(),
      };
    });
    ok(r.role === "grid" && !!r.name && r.rows === 7 && r.heads === 7 && r.cells === 42, `role=grid named "${r.name}" with 7 rows, 7 column headers and 42 gridcells`);
    ok(r.selected.length === 1 && r.selected[0] === r.today && r.unselected === 41, "exactly one gridcell is aria-selected (the selected day)");
    ok(r.current.length === 1 && r.current[0] === r.today, 'today\'s gridcell has aria-current="date"');
    ok(r.dayStops.length === 1 && r.dayStops[0] === r.today && r.stops === 0, "roving tabindex: one day button is a Tab stop; other days' buttons and chips are tabindex -1");
    const key = async (k, ms = 350) => { await p.keyboard.press(k); await wait(ms); };
    const focused = () => ev(() => { const a = document.activeElement; return a && a.classList.contains("tc-dn") ? { v: a.dataset.v, tab: a.tabIndex, sel: a.closest("[role=gridcell]").getAttribute("aria-selected") } : null; });
    const day = (d, n) => ev(([d, n]) => addDays(d, n), [d, n]);
    await p.focus(`#viewBody .tc-month .tc-dn[data-v="${r.today}"]`);
    await key("ArrowRight"); let f = await focused();
    ok(f && f.v === await day(r.today, 1) && f.tab === 0 && f.sel === "true", "ArrowRight moves focus and selection to the next day: " + JSON.stringify(f));
    await key("ArrowDown"); f = await focused(); ok(f && f.v === await day(r.today, 8), "ArrowDown moves a week down");
    await key("ArrowUp"); await key("ArrowLeft"); f = await focused(); ok(f && f.v === r.today, "ArrowUp / ArrowLeft come back to today");
    await key("Home"); f = await focused(); const ws = await ev(d => calStartOfWeek(d), r.today); ok(f && f.v === ws, "Home goes to the first day of the week: " + (f && f.v));
    await key("End"); f = await focused(); const eow = await day(ws, 6); ok(f && f.v === eow, "End goes to the last day of the week");
    // End can land in the next month (the grid follows focus across a month boundary, the WAI-ARIA grid pattern), so the
    // month now shown is the end-of-week day's month; Ctrl+Home and the steps after it track that, not necessarily today's.
    const fom = eow.slice(0, 8) + "01";
    await key("Control+Home"); f = await focused(); ok(f && f.v === fom, "Ctrl+Home goes to the first day of the month");
    await key("PageDown"); f = await focused(); const next = await ev(d => addMonths(d, 1), fom);
    ok(f && f.v === next && (await ev(() => S.ui.calDay)) === next, "PageDown moves a month on and the grid follows: " + (f && f.v));
    await key("Shift+PageUp"); f = await focused(); const back = await ev(d => addMonths(d, -12), next); ok(f && f.v === back, "Shift+PageUp moves a year back: " + (f && f.v));
    await key("Enter"); ok((await ev(() => S.ui.calDay)) === back && (await focused()), "Enter keeps the day selected and focused");
    ok(await ev(() => calGridKey("2026-03-10", "ArrowLeft", { rtl: true }) === "2026-03-11" && calGridKey("2026-03-10", "x") === null), "right-to-left pages mirror Left / Right; other keys do nothing");
  });

  await T("A11YG-03", async ({ p, ok, ev, wait }) => {
    await ev(() => Lazy.load("whiteboard"));
    const pid = await ev(() => AFP.create({ title: "Board", body: "" }).id);
    await ev(id => go("page-" + id), pid); await wait(300);
    await p.click(`#viewBody [data-act="edg-mode"][data-v="edgeless"]`); await p.waitForSelector("#viewBody .edg"); await wait(300);
    await ev(() => { const R = Edgeless._; R.add([{ id: "s1", type: "shape", kind: "rect", x: 100, y: 100, w: 120, h: 80 }, { id: "s2", type: "shape", kind: "ellipse", x: 400, y: 120, w: 60, h: 60 }], { select: false }); R.commit("add"); }); await wait(300);
    const el = id => ev(([pid, id]) => (AFP.get(pid).edgeless || []).find(e => e.id === id), [pid, id]);
    const live = () => ev(async () => { await Lazy.load("a11y"); return document.querySelector("#a11yLive").textContent; }); // the shared live region (js/core/a11y.js)
    const key = async k => { await p.keyboard.press(k); await wait(120); };
    await p.focus("#viewBody .edg"); await key("Tab");
    let sel = await ev(() => [...Edgeless.state.sel]);
    ok(sel.length === 1 && /Selected/.test(await live()), "Tab reaches a shape and the live region says which: " + (await live()));
    if (sel[0] !== "s1") { await key("Tab"); sel = await ev(() => [...Edgeless.state.sel]); }
    ok(sel[0] === "s1", "Tab cycles to the next shape");
    await key("ArrowRight"); let e = await el("s1"); ok(e.x === 101 && e.y === 100, "ArrowRight moves the shape 1 unit");
    ok(/Moved to 101, 100/.test(await live()), "the move is announced: " + (await live()));
    await key("Shift+ArrowDown"); e = await el("s1"); ok(e.x === 101 && e.y === 110, "Shift+ArrowDown moves it 10 units");
    await key("Alt+ArrowRight"); e = await el("s1"); ok(Math.round(e.w) === 121 && Math.round(e.h) === 80 && Math.round(e.x) === 101 && Math.round(e.y) === 110, "Alt+ArrowRight widens it by 1, keeping the top-left corner: " + JSON.stringify(e));
    ok(/Size 121 by 80/.test(await live()), "the resize is announced: " + (await live()));
    await key("Alt+Shift+ArrowDown"); e = await el("s1"); ok(Math.round(e.h) === 90, "Alt+Shift+ArrowDown makes it 10 units taller");
    await key("Alt+Shift+ArrowLeft"); await key("Alt+ArrowUp"); e = await el("s1"); ok(Math.round(e.w) === 111 && Math.round(e.h) === 89, "Alt+Left / Alt+Up shrink it");
    await key("Control+z"); e = await el("s1"); ok(Math.round(e.h) === 90, "a keyboard resize is one undo step");
    ok(await ev(() => document.activeElement && document.activeElement.closest(".edg") !== null), "focus stays on the board");
  });

  /* The tick is hidden by a transparent colour, which forced colours replace: a task not done would look done. */
  await T("A11YG-04", async ({ p, ok, ev }) => {
    const ids = await ev(() => { const a = createTask({ title: "Still open" }).id, b = createTask({ title: "Finished" }).id; go("inbox"); return { a, b }; });
    await until(p, ids => document.querySelectorAll(`#viewBody .row[data-id="${ids.a}"], #viewBody .row[data-id="${ids.b}"]`).length === 2, ids);
    /** Both ticks' visibility. The second row gets the class every done row carries in the same step, so a redraw cannot take it off in between. */
    const ticks = () => ev(ids => { const row = id => document.querySelector(`#viewBody .row[data-id="${id}"]`); row(ids.b).classList.add("is-done"); return [ids.a, ids.b].map(id => getComputedStyle(row(id).querySelector(".check svg")).visibility); }, ids);
    await p.emulateMedia({ forcedColors: "active" });
    ok(await ev(() => matchMedia("(forced-colors: active)").matches), "forced colours are on");
    const on = await ticks();
    ok(on[0] === "hidden", "an open task shows no tick: " + on[0]);
    ok(on[1] === "visible", "a finished task shows its tick: " + on[1]);
    await p.emulateMedia({ forcedColors: "none" });
    ok((await ticks()).every(v => v === "visible"), "the tick is drawn as before without forced colours (the hover tick still works)");
  });

  await T("A11YG-05", async ({ p, ok, ev }) => {
    const inMenu = () => ev(() => !!document.activeElement.closest("#side"));
    /** Waits until the slide has ended and the menu is "visible" or "hidden". */
    const menuIs = v => until(p, v => { const m = document.getElementById("side"); return getComputedStyle(m).visibility === v && !m.getAnimations().length; }, v);
    /** Press Tab n times from the top of the page; returns how many of the stops were inside the menu. */
    const stopsInMenu = async n => { await ev(() => { document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute("tabindex"); }); let c = 0; for (let i = 0; i < n; i++) { await p.keyboard.press("Tab"); if (await inMenu()) c++; } return c; };
    for (const [name, width] of [["phone", 390], ["tablet", 800]]) {
      await p.setViewportSize({ width, height: 844 }); await ev(() => { setNavOpen(false); go("inbox"); }); await menuIs("hidden");
      const closed = await stopsInMenu(12);
      ok(closed === 0, name + ": no Tab stop inside the closed menu: " + closed);
      // a busy computer can reach the focus call before it has drawn a frame: the menu must take the focus from the first moment
      ok(await ev(() => { const m = document.getElementById("side"); m.classList.add("open"); m.querySelector(".nav").focus(); const got = m.contains(document.activeElement); document.activeElement.blur(); m.classList.remove("open"); return got; }), name + ": the menu can take the focus the moment it opens"); await menuIs("hidden");
      await ev(() => setNavOpen(true)); await until(p, () => !!document.activeElement.closest("#side"));
      ok(await inMenu(), name + ": opening the menu moves focus into it");
      await p.keyboard.press("Tab"); ok(await inMenu(), name + ": Tab moves on inside the open menu");
      await p.keyboard.press("Escape"); await menuIs("hidden");
      ok(!await inMenu() && await stopsInMenu(12) === 0, name + ": Esc closes it and it leaves the Tab order again");
    }
    await p.setViewportSize({ width: 1280, height: 860 }); await menuIs("visible");
    ok(await stopsInMenu(6) > 0, "desktop: the sidebar stays in the Tab order");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join("\n  ")}` : `\na11y-gaps.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
