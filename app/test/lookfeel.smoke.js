/* Look-and-feel modes (js/settings/look-and-feel.js) smoke tests, ids LF-xx.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/lookfeel.smoke.js   (ONLY=LF-02 runs one; LF_SHOTS=<dir> saves screenshots) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US", colorScheme: o.scheme || "light" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    await p.addStyleTag({ content: "#alerts,.toasts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    if (o.examples !== false) await ev(async () => { ACT.examples(); await new Promise(r => setTimeout(r, 300)); const ts = Object.values(S.tasks).filter(t => t.status === "next").slice(0, 3); ts.forEach((t, i) => { t.status = "inbox"; t.priority = [4, 3, 0][i]; }); saveSettings(); go("inbox"); });
    await wait(250);
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const shot = async (p, name) => { if (process.env.LF_SHOTS) await p.screenshot({ path: path.join(process.env.LF_SHOTS, name + ".png") }); };
const MODES = ["mindwtr", "todoist", "mstodo", "appflowy", "ticktick", "things", "omnifocus", "superprod", "vikunja", "plane"];

/* measurements of the current page: sidebar width, first row, nav height, the sidebar's visible route order, detail type */
const measure = () => {
  const px = v => parseFloat(v) || 0;
  const side = document.getElementById("side"); const row = document.querySelector("#viewBody .row[data-id]");
  const ck = row && row.querySelector(".check"); const cs = ck && getComputedStyle(ck); const rs = row && getComputedStyle(row);
  const nav = document.querySelector("#side .lf-group .nav") || document.querySelector("#side .nav");
  const kids = Array.from(side.children).map((el, i) => ({ el, i, o: +getComputedStyle(el).order || 0 })).filter(x => getComputedStyle(x.el).display !== "none").sort((a, b) => a.o - b.o || a.i - b.i);
  const routes = []; kids.forEach(k => k.el.querySelectorAll(".nav[data-route]").forEach(b => { if (!b.closest(".pnav")) routes.push(b.dataset.route); }));
  const groups = kids.map(k => (k.el.dataset.lfGroup ? "lf:" + k.el.dataset.lfGroup : "") || k.el.dataset.navGroup || k.el.className.split(" ")[0]);
  return { sideW: Math.round(side.getBoundingClientRect().width), rowPad: row ? px(rs.paddingTop) : null, rowH: row ? Math.round(row.getBoundingClientRect().height) : null, rowMinH: row ? px(rs.minHeight) : null,
    check: ck ? Math.round(px(cs.width)) : null, checkRadius: cs ? cs.borderTopLeftRadius : null, title: row ? px(getComputedStyle(row.querySelector(".row-title")).fontSize) : null,
    navH: nav ? Math.round(nav.getBoundingClientRect().height) : null, routes, groups, cls: document.body.className };
};
const detail = () => {
  const d = document.getElementById("drawer"); const r = d.getBoundingClientRect(); const vw = innerWidth;
  const app = document.querySelector(".app"); const scrim = document.getElementById("scrim");
  return { hidden: d.hidden, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), vw, inScroll: d.parentElement && d.parentElement.id === "scroll", inrow: d.classList.contains("ux-inrow"),
    appMargin: parseFloat(getComputedStyle(app).marginRight) || 0, scrimShown: !scrim.hidden && getComputedStyle(scrim).display !== "none", editor: document.body.dataset.uxEditor };
};
/* WCAG contrast of the theme tokens (text pairs), resolving the body's custom properties */
const contrast = () => {
  const cv = document.createElement("canvas").getContext("2d");
  const rgb = c => { cv.fillStyle = "#000"; cv.fillStyle = c; const s = cv.fillStyle; if (s[0] === "#") return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); const m = s.replace(/^color\(srgb/, "").match(/[\d.]+/g).map(Number); return /^color\(srgb/.test(s) ? m.slice(0, 3).map(x => x * 255) : m.slice(0, 3); };
  const lum = c => { const a = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const st = getComputedStyle(document.body); const v = k => st.getPropertyValue("--" + k).trim();
  const pairs = [["fg", "bg"], ["fg", "surface"], ["muted", "bg"], ["muted", "surface"], ["accent", "surface"], ["accent-ink", "accent"], ["fg", "lf-side"], ["muted", "lf-side"], ["fg", "accent-soft"]];
  const out = {}; pairs.forEach(([a, b]) => { if (v(a) && v(b)) out[a + "/" + b] = Math.round(ratio(v(a), v(b)) * 100) / 100; });
  /* the active sidebar item: its text colour on its resolved background */
  const on = document.querySelector("#side .nav.on");
  if (on) { const c = getComputedStyle(on); let bg = c.backgroundColor; if (/rgba\(.*,\s*0\)$/.test(bg) || bg === "transparent") bg = v("lf-side") || v("bg"); out["nav.on"] = Math.round(ratio(c.color, bg) * 100) / 100; }
  return out;
};

(async () => {
  browser = await chromium.launch();

  /* LF-01: "Trellis" (the default) changes nothing; the Appearance page lists every look, Mindwtr-style first after Trellis. */
  await T("LF-01", async ({ ev, ok, go, wait }) => {
    const base = await ev(() => ({ mode: LF.mode(), cls: document.body.className, groups: document.querySelectorAll("#side .lf-group").length, sideW: Math.round(document.getElementById("side").getBoundingClientRect().width), lfStyle: getComputedStyle(document.body).getPropertyValue("--lf-side").trim(), editor: (S.settings.editorLayout || {}).mode || "panel" }));
    ok(base.mode === "trellis" && !/\blf-/.test(base.cls) && base.groups === 0, "default mode is Trellis: no lf-* body class, sidebar not regrouped");
    ok(base.sideW === 256 && !base.lfStyle, "Trellis sidebar keeps its 256 px width and no look tokens are set");
    await go("settings/appearance"); await wait(200);
    const cards = await ev(() => Array.from(document.querySelectorAll('[data-sec="lf-look"] input[name="lfMode"]')).map(i => i.value + (i.checked ? "*" : "")));
    ok(cards.join(",") === "trellis*,mindwtr,todoist,mstodo,appflowy,ticktick,things,omnifocus,superprod,vikunja,plane", "Settings → Appearance → Look and feel lists the presets, Trellis selected: " + cards.join(","));
    ok(await ev(() => /Mindwtr-style/.test(document.querySelector('[data-sec="lf-look"]').textContent)), "labels read “<tool>-style”");
  });

  /* LF-02: each mode applies its measured properties (sidebar width, row padding, checkbox size and shape, title size,
     nav height, sidebar section order) and its detail-pane type. */
  for (const m of MODES) {
    await T("LF-02-" + m, async ({ p, ev, ok, wait, go }) => {
      await ev(m => LF.setMode(m), m); await go("inbox"); await wait(200);
      const spec = await ev(m => LF.MODES[m].spec, m); const seq = await ev(m => LF.MODES[m].seq.filter(x => x[0] === "lf").map(x => x[3]), m);
      const r = await ev(measure);
      ok(r.cls.includes("lf-" + m) && r.cls.includes("lf-on"), m + ": body class lf-" + m);
      ok(Math.abs(r.sideW - spec.sideW) <= 1, `${m}: sidebar ${r.sideW} px (spec ${spec.sideW})`);
      ok(Math.abs(r.rowPad - spec.rowPad) < 0.6, `${m}: row padding ${r.rowPad} px (spec ${spec.rowPad})`);
      if (spec.rowMinH) ok(r.rowH >= spec.rowMinH, `${m}: row height ${r.rowH} ≥ ${spec.rowMinH} px`);
      ok(r.check === spec.check, `${m}: checkbox ${r.check} px (spec ${spec.check})`);
      ok(r.checkRadius === spec.checkRadius, `${m}: checkbox shape ${r.checkRadius} (spec ${spec.checkRadius === "50%" ? "circle" : "rounded square " + spec.checkRadius})`);
      ok(r.title === spec.title, `${m}: title ${r.title} px (spec ${spec.title})`);
      ok(Math.abs(r.navH - spec.navH) <= 1, `${m}: nav item ${r.navH} px (spec ${spec.navH})`);
      const want = seq.flat().filter(x => r.routes.includes(x));
      ok(r.routes[0] === want[0] && JSON.stringify(r.routes.filter(x => want.includes(x))) === JSON.stringify(want), `${m}: sidebar sections in order: ${want.join(" › ")}`);
      const gs = await ev(m => LF.MODES[m].seq.map(x => (x[0] === "lf" ? "lf:" : "") + x[1]), m); const seen = r.groups.filter(g => gs.includes(g));
      ok(JSON.stringify(seen) === JSON.stringify(gs.filter(g => seen.includes(g))), `${m}: section order ${seen.join(" › ")}`);
      // detail pane
      await ev(() => { const row = document.querySelector("#viewBody .row[data-id]"); openDrawer(row.dataset.id); }); await wait(350);
      const d = await ev(detail); const type = await ev(m => LF.MODES[m].detail, m); const dock = await ev(m => !!LF.MODES[m].dock, m);
      ok(d.editor === type, `${m}: detail pane is “${type}”`);
      if (type === "popup") ok(d.left > 40 && d.right < d.vw - 40, `${m}: centred window (${d.left}–${d.right} of ${d.vw})`);
      if (type === "panel") ok(d.right === d.vw && d.w <= 440, `${m}: side panel at the right edge (${d.w} px)`);
      if (type === "inrow") ok(d.inScroll && d.inrow, `${m}: opens in place under the row`);
      if (dock) ok(d.appMargin >= 300 && !d.scrimShown, `${m}: docked beside the list (list shrinks by ${d.appMargin} px, no scrim)`);
      await shot(p, "lf02-" + m);
      await ev(() => closeDrawer());
    });
  }

  /* LF-03: text contrast ≥ 4.5:1 for every mode in light and dark (tokens and the active sidebar item). */
  for (const scheme of ["light", "dark"]) {
    await T("LF-03-" + scheme, async ({ ev, ok, wait, go }) => {
      for (const m of MODES) {
        await ev(m => LF.setMode(m), m); await go("inbox"); await wait(120);
        const c = await ev(contrast); const low = Object.entries(c).filter(([, v]) => v < 4.5);
        ok(!low.length, `${m} ${scheme}: all text pairs ≥ 4.5:1 (min ${Math.min(...Object.values(c))})` + (low.length ? " LOW " + JSON.stringify(low) : ""));
      }
    }, { scheme });
  }

  /* LF-04: picking a look offers the matching quick-add syntax and shortcuts; Trellis restores the previous detail pane. */
  await T("LF-04", async ({ p, ev, ok, wait, go }) => {
    await go("settings/appearance"); await wait(200);
    await p.click('[data-sec="lf-look"] input[value="todoist"]', { force: true }); await wait(300);
    ok(await ev(() => LF.mode() === "todoist" && document.body.classList.contains("lf-todoist")), "clicking the Todoist-style card applies it");
    const offer = await ev(() => { const o = document.querySelector(".lf-offer"); return o && o.textContent; });
    ok(offer && /Todoist quick-add syntax/.test(offer) && /keyboard shortcuts/.test(offer), "offers the Todoist quick-add syntax and keyboard preset");
    await p.click('.lf-offer [data-v="both"]'); await wait(200);
    ok(await ev(() => S.settings.quickAddMode === "todoist" && S.settings.keyPreset === "todoist" && !document.querySelector(".lf-offer")), "“Switch both” sets quickAddMode and keyPreset");
    await p.click('[data-sec="lf-look"] input[value="mindwtr"]', { force: true }); await wait(300);
    await p.click('.lf-offer [data-v="no"]'); await wait(200);
    // (changed with Choose how Trellis works, C31: a picked look offers its detail pane with the syntax and keys; "Switch both"
    // above applied Todoist's pop-up, and "Keep my settings" now keeps that too instead of silently setting the in-row editor)
    ok(await ev(() => S.settings.quickAddMode === "todoist" && (S.settings.editorLayout || {}).mode === "popup"), "“Keep my settings” leaves the syntax and the detail pane alone");
    await p.click('[data-sec="lf-look"] input[value="trellis"]', { force: true }); await wait(300);
    const back = await ev(() => ({ cls: document.body.className, groups: document.querySelectorAll("#side .lf-group").length, editor: (S.settings.editorLayout || {}).mode, lf: S.settings.lookFeel, w: Math.round(document.getElementById("side").getBoundingClientRect().width) }));
    ok(!/\blf-/.test(back.cls) && back.groups === 0 && back.lf === undefined && back.w === 256, "back to Trellis: classes and sidebar regrouping removed");
    ok(back.editor === "panel", "back to Trellis: the previous detail pane (side panel) is restored");
  });

  /* LF-05: 400 px phones — no horizontal scroll, sidebar off-canvas, tab bar shown, in every mode (light and dark). */
  for (const scheme of ["light", "dark"]) {
    await T("LF-05-" + scheme, async ({ p, ev, ok, wait, go }) => {
      for (const m of MODES) {
        await ev(m => LF.setMode(m), m);
        for (const r of ["inbox", "today", "upcoming"]) {
          await go(r);
          const s = await ev(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, side: (r => r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth)(document.getElementById("side").getBoundingClientRect()), tab: getComputedStyle(document.getElementById("tabbar")).display }));
          ok(s.sw <= s.cw && s.side && s.tab !== "none", `${m} ${scheme} ${r} at 400 px: no horizontal scroll, sidebar hidden, tab bar shown`);
        }
        await ev(() => { const row = document.querySelector("#viewBody .row[data-id]"); openDrawer(row.dataset.id); }); await wait(300);
        const d = await ev(() => { const r = document.getElementById("drawer").getBoundingClientRect(); return { l: r.left, r: r.right, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
        ok(d.l >= -1 && d.r <= 401 && d.sw <= d.cw, `${m} ${scheme}: the detail pane fits the 400 px screen`);
        await shot(p, `lf05-${m}-${scheme}`);
        await ev(() => closeDrawer());
      }
    }, { width: 400, scheme });
  }

  /* LF-06: right-to-left — the sidebar flips, the priority strip sits on the leading (right) edge, no horizontal scroll. */
  await T("LF-06", async ({ ev, ok, wait, go }) => {
    await ev(() => { S.settings.language = "he"; saveSettings(); LF.setMode("mindwtr"); render(); }); await go("inbox"); await wait(300);
    ok(await ev(() => document.documentElement.getAttribute("dir") === "rtl"), "Hebrew interface: the page is right-to-left");
    const r = await ev(() => { const row = document.querySelector('#viewBody .row:has(> .check.p1)'); const rr = row.getBoundingClientRect(); const b = getComputedStyle(row, "::before"); const side = document.getElementById("side").getBoundingClientRect(); return { right: parseFloat(b.right), left: b.left, sideL: side.left, vw: innerWidth, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
    ok(r.sideL > r.vw / 2, "RTL: the sidebar is on the right");
    ok(r.right <= 3, "RTL: the Mindwtr priority strip is on the row's leading (right) edge");
    ok(r.sw <= r.cw, "RTL: no horizontal scroll");
    await ev(() => LF.setMode("mstodo")); await go("inbox");
    await ev(() => { openDrawer(document.querySelector("#viewBody .row[data-id]").dataset.id); }); await wait(300);
    const d = await ev(() => ({ ml: parseFloat(getComputedStyle(document.querySelector(".app")).marginLeft) || 0 }));
    ok(d.ml >= 300, "RTL: the docked panel reserves space on the inline end (left)");
  });

  /* LF-07: keyboard focus rings survive every mode. */
  await T("LF-07", async ({ p, ev, ok, go }) => {
    for (const m of MODES) {
      await ev(m => LF.setMode(m), m); await go("inbox");
      await p.focus("#side .nav[data-route='inbox']"); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
      const f = await ev(() => { const a = document.activeElement; const s = getComputedStyle(a); return { route: a.dataset && a.dataset.route, style: s.outlineStyle, w: parseFloat(s.outlineWidth) }; });
      ok(f.style !== "none" && f.w >= 2, `${m}: focused sidebar item shows a ${f.w}px focus ring`);
    }
  });

  /* LF-08: Vikunja-style shows a priority label for high priorities (ROW_META); other modes don't. */
  await T("LF-08", async ({ ev, ok, go }) => {
    await ev(() => LF.setMode("vikunja")); await go("inbox");
    const v = await ev(() => Array.from(document.querySelectorAll("#viewBody .lf-vprio")).map(e => e.textContent));
    ok(v.includes("! Urgent") && v.includes("! High"), "Vikunja-style: “! Urgent” and “! High” labels: " + v.join(", "));
    await ev(() => LF.setMode("todoist")); await go("inbox");
    ok(await ev(() => !document.querySelector("#viewBody .lf-vprio")), "Todoist-style: no Vikunja label");
  });

  /* LF-09: notes looks apply only to the slip box while Zettelkasten mode is on. */
  await T("LF-09", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { ZK.setCfg({ on: true }); ZK.test.noDownload = true; const a = ZK.createNote({ title: "Atomic notes", body: "One idea per note. See [[Linking]]." }); const b = ZK.createNote({ title: "Linking", body: "Links make the slip box. [[Atomic notes]]" }); return [a.id, b.id]; });
    await ev(() => LF.setNotesLook("obsidian")); await go("zk"); await wait(200);
    let s = await ev(() => ({ scope: document.body.classList.contains("lfz-scope"), bg: getComputedStyle(document.body).getPropertyValue("--bg").trim() }));
    ok(s.scope && s.bg === "#1E1E1E", "Obsidian-style: dark first on the slip box even with a light system theme (" + s.bg + ")");
    await go("inbox");
    s = await ev(() => ({ scope: document.body.classList.contains("lfz-scope"), bg: getComputedStyle(document.body).getPropertyValue("--bg").trim() }));
    ok(!s.scope && s.bg !== "#1E1E1E", "task views keep the task look");
    await go("page-" + ids[0]); await wait(400);
    const g = await ev(() => { const a = document.querySelector("article.afp-doc").getBoundingClientRect(); const pnl = document.querySelector(".zk-panel").getBoundingClientRect(); return { scope: document.body.classList.contains("lfz-scope"), right: pnl.left > a.left + a.width / 2, top: pnl.top < a.top + 300 }; });
    ok(g.scope && g.right && g.top, "Obsidian-style note page: backlinks / local graph panel in a right sidebar");
    await go("zk-graph"); await wait(300);
    ok(await ev(() => getComputedStyle(document.querySelector(".zk-gwrap")).backgroundColor === "rgb(30, 30, 30)"), "Obsidian-style graph view on a dark canvas");
    await shot(p, "lf09-obsidian-graph");
    await ev(() => { LF.setNotesLook("zettlr"); S.settings.lfNotesSerif = true; LF.applyClasses(); }); await go("page-" + ids[0]); await wait(300);
    ok(await ev(() => /Crimson Pro/.test(getComputedStyle(document.querySelector(".afp-body")).fontFamily) && document.body.classList.contains("lfz-serif")), "Zettlr-style: readable serif option");
    await ev(() => LF.setNotesLook("archive")); await go("zk"); await wait(200);
    const a = await ev(() => ({ pos: getComputedStyle(document.querySelector(".zk-bar")).position, h: Math.round(document.querySelector("#zk-q").getBoundingClientRect().height) }));
    ok(a.pos === "sticky" && a.h >= 38, "The Archive-style: a sticky search-or-create bar on top");
    await go("page-" + ids[1]); await wait(300);
    ok(await ev(() => /JetBrains Mono|monospace/.test(getComputedStyle(document.querySelector(".afp-body")).fontFamily)), "The Archive-style: monospace editor");
    await ev(() => ZK.setCfg({ on: false })); await go("inbox"); await wait(200);
    ok(await ev(() => !document.body.classList.contains("lfz-scope")), "with Zettelkasten mode off the notes look has no effect");
  });

  /* LF-10: the slip-box notes-look picker in Settings. */
  await T("LF-10", async ({ p, ev, ok, wait, go }) => {
    await go("settings/appearance"); await wait(200);
    await p.selectOption("#lf-notes-sel", "obsidian"); await wait(200);
    ok(await ev(() => S.settings.notesLook === "obsidian"), "the Notes look select sets settings.notesLook");
    ok(await ev(() => LF.mode() === "trellis"), "the notes look is separate from the task look");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failing: \n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
