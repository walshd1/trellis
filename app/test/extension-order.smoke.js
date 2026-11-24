/* Order pins for the extension points that replaced function wrappers (restructure step 5, batch 1). Each check builds
   the same state and compares what the user sees with the output the old wrapper chains produced (recorded before the
   conversion), so a registration that runs in a different place or order fails here. Ids XO-xx.
   Run: NODE_PATH=<repo>/node_modules node app/test/extension-order.smoke.js   (ONLY=XO-01 runs one; PRINT=1 prints)
     XO-01 sidebar (SIDE_AFTER): groups, entries and decorations of #side in DOM order, Trellis look
     XO-02 sidebar with a look-and-feel regrouping (Things look): regrouped entries come last
     XO-03 alerts (ALERT_AFTER): task alert and break card, in order: Start / My Day buttons, break picture, message, docking
     XO-04 Super Productivity settings (Pipes "sp:settings"): the break section's extra rows in order
     XO-05 notifications and the break alert: plain-text titles (Pipes "notify:text"), the ${duration} message
           (Pipes "break:msg"), the break sound and the completion chime pitch (SOUNDS)
     XO-06 command palette (PALETTE_PROVIDERS): entries in order (static, settings search, plug-in commands, saved searches)
     XO-07 keyboard help (HELP_SECTIONS): the added sections in order, standard and Emacs presets
     XO-08 the first Ctrl+K after Taskwarrior user shortcuts loaded opens (the settings index is built once, not re-entered
           through its own palette provider) and lists settings hits
   Batch 2 (recorded on integ-v69 before converting):
     XO-09 task drawer (DRAWER_BEFORE / DRAWER_AFTER): every DOM change the drawer render makes, in order, for a full task
           (project, checklist, notes, comments, attachment, AI copilot), the rich editor, the Things look in row mode
     XO-10 drawer render with no task (closes it; the after-render decorations still run) and the checklist item menu kept
           open with its focus across a re-render (the checklist's before / after pair)
     XO-11 a pending editor block (?afeblock=...#task-...) opens the task's notes in the rich editor at that block
     XO-12 opening and closing (Hooks "drawer:open" / "drawer:close" / "drawer:closed"): notes mode preference, workspace
           switch, the empty Alt+Enter checklist item dropped, the in-row gap removed
     XO-13 header cache (invalidateHeader): Reverse order and Mark all as read redraw the header
     XO-14 Settings search builds its index off-screen (withoutRender): the view on screen is not redrawn, the route is kept
     XO-15 language change: the next render switches language, redraws the header and translates the shell */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const PRINT = !!process.env.PRINT;
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const same = (got, want, m) => { if (PRINT) { console.log("@@" + id + "|" + m + "|" + JSON.stringify(got)); return; } ok(JSON.stringify(got) === JSON.stringify(want), m + (JSON.stringify(got) === JSON.stringify(want) ? "" : "\n    got:  " + JSON.stringify(got) + "\n    want: " + JSON.stringify(want))); };
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
  await p.goto(APP + "#inbox"); await ready(p);
  p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms);
  try { await fn(p, ok, same); if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

/* A library that makes every sidebar decoration show: tags, perspectives with colours and an order, projects, pages, the
   slip box, a pinned saved search, an empty smart list hidden. */
const seedSide = p => p.ev(() => {
  const pj = createProject({ name: "Garden" }); createProject({ name: "House" });
  createTask({ title: "Weed #garden", status: "next", tags: ["garden"], projectId: pj.id }); createTask({ title: "Paint", status: "next", tags: ["house", "paint"] });
  S.settings.filters = [{ id: "fa", name: "Alpha", query: "#garden", color: "#ff0000", order: 2 }, { id: "fb", name: "Beta", query: "#house", order: 1 }];
  S.settings.hideEmptySmart = true;
  S.settings.w11sSaved = [{ id: "ss1", name: "Weeds", q: "weed", where: "all", pinned: true, updatedAt: 1 }];
  saveSettings(); if (typeof ZK !== "undefined") ZK.setCfg({ on: true });
});
const sideSig = p => p.ev(() => {
  const side = document.getElementById("side"); const out = [];
  side.querySelectorAll('[data-nav-group], [data-lf-group], .ox-ws-side, .nav[data-route], [data-act="w11n-today"], [data-act="afp-new"], [data-act="zk-new"], [data-act="w11s-manage"], [data-proj-drag]').forEach(el => {
    if (el.dataset.lfGroup) out.push("lf:" + el.dataset.lfGroup + (el.style.order ? "@" + el.style.order : ""));
    else if (el.dataset.navGroup) out.push("g:" + el.dataset.navGroup + (el.style.order ? "@" + el.style.order : "") + (el.classList.contains("lf-empty") ? "!" : ""));
    else if (el.classList.contains("ox-ws-side")) out.push("ws");
    else if (el.dataset.projDrag) out.push("pd" + (el.dataset.w6uHint ? "+h" : ""));
    else if (el.dataset.act && el.dataset.act !== "nav") out.push("a:" + el.dataset.act);
    else if (!el.closest('[data-nav-group="extras"]')) { const i = el.querySelector("svg, .ic-glyph, .ic"); out.push("r:" + el.dataset.route.replace(/^project-.*/, "project-*") + (el.dataset.oxDrag ? "+d" : "") + (i && i.style.color ? "+" + i.style.color : "")); }
  });
  return out;
});

(async () => {
  browser = await chromium.launch();

  await T("XO-01", async (p, ok, same) => {
    await seedSide(p); await p.ev(() => renderSide()); await p.wait();
    same(await sideSig(p), ["r:inbox","r:focus","g:lists","r:next","r:waiting","r:someday","r:reference","r:projects","g:smart","r:upcoming","r:all","r:forecast","r:outline","r:summary","g:projects","pd+h","r:project-*","pd+h","r:project-*","g:afp-pages","a:w11n-today","a:afp-new","g:dxo-org","r:docs","g:om-side","r:library","r:library-types","r:files","r:graph","g:zk","a:zk-new","r:zk","r:zk-inbox","r:zk-graph","r:zk-tree","r:zk-review","r:zk-tags","g:organize","r:contexts","r:calendar","r:board","r:review-home","g:ox-tags","r:tag-garden","r:tag-house","r:tag-paint","g:filters","r:filter-fb+d","r:filter-fa+d+rgb(255, 0, 0)","g:w11s","a:w11s-manage","r:w11s-s-ss1","g:extras","r:settings"], "sidebar entries and decorations");
  });

  await T("XO-02", async (p, ok, same) => {
    await seedSide(p); await p.ev(() => { S.settings.lookFeel = "things"; saveSettings(); renderSide(); }); await p.wait();
    same(await sideSig(p), ["lf:a@1","r:inbox","lf:b@2","r:upcoming","r:anytime","r:someday","lf:c@3","r:history","r:trash","r:focus","g:lists","r:next","r:waiting","r:reference","r:projects","g:smart","r:all","r:forecast","r:outline","r:summary","g:projects@4","pd+h","r:project-*","pd+h","r:project-*","g:afp-pages","a:w11n-today","a:afp-new","g:dxo-org","r:docs","g:om-side","r:library","r:library-types","r:files","r:graph","g:zk","a:zk-new","r:zk","r:zk-inbox","r:zk-graph","r:zk-tree","r:zk-review","r:zk-tags","g:organize","r:contexts","r:calendar","r:board","r:review-home","g:ox-tags","r:tag-garden","r:tag-house","r:tag-paint","g:filters","r:filter-fb+d","r:filter-fa+d+rgb(255, 0, 0)","g:w11s","a:w11s-manage","r:w11s-s-ss1","g:extras","r:settings"], "sidebar regrouped by the Things look");
  });

  await T("XO-03", async (p, ok, same) => {
    await p.ev(() => {
      const t = createTask({ title: "Call **Bob**", status: "next" });
      S.settings.sp = Object.assign({}, S.settings.sp || {}, { breakMsg: "Stretch for ${duration}" }); saveSettings();
      S.alerts = [{ type: "task", id: t.id, at: "2026-11-17T09:58", label: "Reminder" }];
      SPX.breakAlert = true; SPX.noBreak = 3720;
      renderAlerts();
    });
    await p.wait();
    same(await p.ev(() => {
      const el = document.getElementById("alerts");
      return [el.className, ...[...el.children].map(c => c.className + " > " + [...c.querySelectorAll("*")].filter(x => x.className && typeof x.className === "string" && /^(a-|w\d|alert|row-meta)/.test(x.className) || (x.dataset && x.dataset.act)).map(x => (x.dataset && x.dataset.act) || x.className.split(" ")[0]).join(","))
        , ...[...el.querySelectorAll(".w5u-brkmsg")].map(x => "msg:" + x.textContent), "title:" + document.title];
    }), ["alerts stacked","al-head > ","alert  > a-k,a-t,a-btns,al-done,al-snooze,al-snooze,al-snooze,al-open,sp-al-start,sp-al-myday,sp-al-tomorrow,al-dismiss","alert sp-break > w6u-brkimg,a-k,w5u-brkmsg,a-btns,sp-brk,sp-brk,sp-brk","msg:Stretch for 1h 02m","title:(1) Trellis Tasks"], "alert cards and their decorations");
  });

  await T("XO-04", async (p, ok, same) => {
    same(await p.ev(() => {
      const h = spSettingsHTML(); const i = h.indexOf("<h3>Break reminder</h3>"); const sec = h.slice(i, h.indexOf("</section>", i));
      return [...sec.matchAll(/class="([^"]*)"|data-k="([^"]*)"|data-act-change="([^"]*)"/g)].map(m => m[1] ? "c:" + m[1] : m[2] ? "k:" + m[2] : "a:" + m[3]).filter(x => !/^c:(ctl|lbl sp-fl|switch|sub muted)/.test(x));
    }), ["a:sp-set","k:sp.breakOn","a:sp-set","k:sp.breakMin","a:sp-set","k:sp.breakSnooze","a:sp-set","k:sp.breakMsg","c:muted w7u-small w7u-brkhint","a:w5u-brk-sound","c:w6u-brkset","a:w6u-brk-img","c:muted w6u-small","c:w6u-brkpics","c:btn sm","a:w6u-brk-add"], "break reminder section rows");
  });

  await T("XO-05", async (p, ok, same) => {
    same(await p.ev(() => {
      const shown = []; window.Notification = function (title, o) { shown.push(title + " | " + (o && o.body)); }; window.Notification.permission = "granted";
      const freqs = []; const node = () => ({ connect() {}, start() {}, stop() {}, frequency: { set value(v) { freqs.push(Math.round(v)); } }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
      AC = { currentTime: 0, state: "running", destination: {}, createOscillator: node, createGain: node }; // js/tasks/reminders.js's audio context
      S.settings.sound = true;
      sysNotify("Pay **rent** [now](https://x.test)", "Due *today*", null);
      S.settings.sp = Object.assign({}, S.settings.sp || {}, { breakMsg: "Stretch for ${duration}", breakSound: "bell" });
      spBreakAlertFx("1:02");
      const kept = S.settings.sp.breakMsg;
      S.settings.sp = Object.assign({}, S.settings.sp, { breakMsg: "", breakSound: "chime" }); spBreakAlertFx("0:45");
      chime(); chime({ pitch: 2 });
      return { shown, kept, freqs, sounds: (W5U.sounds || []).slice(-2) };
    }), {"shown":["Pay rent now | Due today","Time for a break | Stretch for 1:02","Time for a break | You've been working for 0:45 without a break."],"kept":"Stretch for ${duration}","freqs":[880,1760,2640,784,1175,1568,784,1175,1568,1568,2350,3136],"sounds":["break:bell","break:chime"]}, "notification texts, the break message and sounds");
  });

  await T("XO-06", async (p, ok, same) => {
    await p.ev(() => {
      S.settings.w11sSaved = [{ id: "ss1", name: "Weeds", q: "weed", where: "all", pinned: true, updatedAt: 1 }]; saveSettings();
      if (window.OrgPlugins) OrgPlugins.running = { fake: { name: "Fake", commands: [{ id: "hello", label: "Say hello" }] } };
      openPalette();
    });
    await p.wait(300);
    same(await p.ev(() => { const q = document.getElementById("pl-pal-q"); q.value = "theme"; return Plane.palAll().filter(x => ["Commands", "Navigate", "Help", "Create"].includes(x.group)).map(x => x.group + ":" + x.label); }).then(l => l.slice(l.indexOf("Commands:Lock now"))), ["Commands:Lock now","Help:Quick tour","Commands:Today's note","Commands:Daily notes: pick a day","Commands:New page from a template","Create:New object type","Create:New object…","Create:New Page","Create:New query (set)","Navigate:Library: all objects","Navigate:Library: types","Navigate:Library: properties","Navigate:Library: files","Navigate:Graph of all objects","Navigate:Today's date page","Create:New whiteboard","Navigate:Whiteboards","Commands:Undo history","Navigate:Filter contexts","Navigate:Theme","Navigate:Colour theme","Navigate:Font and theme file","Navigate:Export theme (JSON)","Navigate:Import theme…","Navigate:Customise theme","Commands:Say hello","Navigate:Weeds","Navigate:Bibliography"], "palette entries from PAL_EXTRA");
    same(await p.ev(() => PAL_EXTRA.map(x => (x.w7d ? "w7d:" : x.w10u ? "w10u:" : x.w11s ? "w11s:" : x.zk ? "zk:" : "") + x.group).filter((x, i, a) => x !== a[i - 1])), ["Commands","Help","zk:Commands","Commands","Create","Navigate","Contextual","Commands","Create","Navigate","Commands","Navigate","w10u:Navigate","w7d:Commands","w11s:Navigate"], "PAL_EXTRA in order (runs collapsed: how many settings-search entries there are depends on lazily loaded sections)");
  });

  await T("XO-07", async (p, ok, same) => {
    const sig = () => p.ev(() => { const m = document.querySelector("#modalWrap .modal") || document.querySelector("#modalWrap"); return [...m.querySelectorAll("h2, h3, .help-grid, .w7u-tourbtn, .row-btns, .w6u-help")].map(x => x.tagName + "." + String(x.className).split(" ").join(".") + (x.classList.contains("help-grid") ? "#" + x.children.length + (x.querySelector(".w6u-help") ? "+w6u" : "") : "")); });
    await p.ev(() => { S.settings.keyMap = { search: "Alt+s" }; helpModal(); }); await p.wait();
    same(await sig(), ["H2.","DIV.w7u-tourbtn","DIV.help-grid#25+w6u","DIV.w6u-help","DIV.w6u-help","DIV.w6u-help","H3.help-h","DIV.help-grid#23","H3.help-h.ux-khelp","DIV.help-grid.ux-khelp#1","DIV.row-btns"], "standard preset help sheet");
    await p.ev(() => { closeModal(); S.settings.keyPreset = "emacs"; helpModal(); }); await p.wait();
    same(await sig(), ["H2.","DIV.w7u-tourbtn","DIV.help-grid#18+w6u","DIV.w6u-help","DIV.w6u-help","DIV.w6u-help","H3.help-h","DIV.help-grid#23","H3.help-h.ux-khelp","DIV.help-grid.ux-khelp#1","DIV.row-btns"], "Emacs preset help sheet");
  });

  await T("XO-08", async (p, ok) => {
    await p.ev(() => { S.settings.userShortcuts = { slots: [{ n: 1, target: "cmd:Undo history" }, { n: 2, target: "cmd:Quick tour" }], scripts: [] }; saveSettings(); });
    await p.ev(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/taskwarrior/shortcuts.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
    const run = p.ev(() => { openPalette(); const q = document.getElementById("pl-pal-q"); q.value = "theme"; q.dispatchEvent(new Event("input", { bubbles: true })); return [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(x => x.textContent); });
    const items = await Promise.race([run, new Promise(r => setTimeout(() => r(null), 20000))]);
    ok(items !== null, "the palette opens (no endless index rebuild)");
    ok(items.some(t => /Setting/.test(t) && /Theme/i.test(t)), "settings hits are listed: " + items.slice(0, 3).join(" / "));
  });

  /* ---------- batch 2: task drawer, header cache, off-screen Settings, language ---------- */
  // Every DOM change under #drawer (and the drawer's own class and place) during the code, in order: the base render shows
  // as one "+…" record on #drawer, then each decoration as it runs.
  const drawerSeq = (p, code) => p.ev(code => {
    const lab = n => n.nodeType === 1 ? (n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).join(".") : "") + (n.tagName === "OPTION" ? "=" + n.value : "")) : n.nodeType === 3 ? "#text" : "?";
    const dr = document.getElementById("drawer");
    const mo = new MutationObserver(() => {}); mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "data-w5b", "data-w6u-sid", "data-vx-done", "data-afe"], attributeOldValue: true });
    (0, eval)(code);
    const recs = mo.takeRecords(); mo.disconnect();
    return recs.filter(r => r.target === dr || dr.contains(r.target) || [...r.addedNodes, ...r.removedNodes].some(n => n === dr || (n.classList && n.classList.contains("ux-inrow-gap")))).map(r => r.type === "attributes" ? "@" + lab(r.target) + " " + r.attributeName + ":" + (r.oldValue || "") + ">" + (r.target.getAttribute(r.attributeName) || "")
      : lab(r.target) + (r.addedNodes.length ? " +" + [...r.addedNodes].filter(n => n.nodeType === 1).slice(0, 3).map(lab).join(",") + (r.addedNodes.length > 3 ? "…" : "") : "") + (r.removedNodes.length ? " -" + [...r.removedNodes].filter(n => n.nodeType === 1).slice(0, 3).map(lab).join(",") + "(" + r.removedNodes.length + ")" : ""));
  }, code);
  const seedTask = p => p.ev(() => {
    const pj = createProject({ name: "Garden" });
    const t = createTask({ title: "Weed **beds**", status: "next", projectId: pj.id, notes: "Some *notes* here\n\n- a\n- b ^blk123",
      steps: [{ id: "s1", text: "One", done: false }, { id: "s2", text: "Two", done: true }], comments: [{ id: "c1", text: "Hello @bob", at: Date.parse("2026-11-16T09:00:00"), author: "me" }],
      attachments: [{ id: "a1", name: "plan.pdf", type: "application/pdf", size: 1200, url: "https://x.test/plan.pdf" }], uncompletable: true });
    S.settings.aiSuggest = true; CAP.sample = { json: async () => ({}), text: async () => "" }; saveSettings();
    window.__t = t.id; return t.id;
  });

  await T("XO-09", async (p, ok, same) => {
    await seedTask(p);
    same(await drawerSeq(p, "openDrawer(window.__t)"), ["@aside#drawer.drawer hidden:>","aside#drawer.drawer +div.d-top,div.d-body,div.d-foot…","div.hstack +button.btn.sm.fd-rec","span.fd-rec-l + -(1)","select#d-proj.ctl +option=__fxnew","@div.file data-vx-done:>1","div.files +div.vx-prev","span.seg.sm +button.ux-rich-btn","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec.open(1)","div.dsecs +section.dsec.open","@aside#drawer.drawer class:drawer>drawer","@div.cmt data-w5b:>1","span.cmt-body +p -p(1)","div.cmt +div.w5b-reacts","@div.cmt data-w5b:>1","div.stack +div.w5b-cmt-tools","select.ctl.sm +option=lunarM","div.d-title +span.w5u-nocheck -button.check.p4(1)","div.hstack.pn-when-btns +input.ctl.sm.w5u-when-nl","@div.step data-w6u-sid:>s1","div.step +button.w6u-grip.grip.icon-btn.sm","@div.step.done data-w6u-sid:>s2","div.step.done +button.w6u-grip.grip.icon-btn.sm","div.step +button.icon-btn.sm.w7u-stepmore","div.step.done +button.icon-btn.sm.w7u-stepmore","span.hstack +button.btn.sm.afa-btn","div.d-body +div#w9aCop.w9a-cop","div#w9aCop.w9a-cop +span.lbl,button.btn.sm.w9a-cop-go"], "full task: open");
    await p.wait();
    same(await drawerSeq(p, "renderDrawer()"), ["aside#drawer.drawer +div.d-top,div.d-body,div.d-foot… -div.d-top,div.d-body,div.d-foot(5)","div.hstack +button.btn.sm.fd-rec","span.fd-rec-l + -(1)","select#d-proj.ctl +option=__fxnew","@div.file data-vx-done:>1","div.files +div.vx-prev","span.seg.sm +button.ux-rich-btn","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec.open(1)","div.dsecs +section.dsec.open","@aside#drawer.drawer class:drawer>drawer","@div.cmt data-w5b:>1","span.cmt-body +p -p(1)","div.cmt +div.w5b-reacts","@div.cmt data-w5b:>1","div.stack +div.w5b-cmt-tools","select.ctl.sm +option=lunarM","div.d-title +span.w5u-nocheck -button.check.p4(1)","div.hstack.pn-when-btns +input.ctl.sm.w5u-when-nl","@div.step data-w6u-sid:>s1","div.step +button.w6u-grip.grip.icon-btn.sm","@div.step.done data-w6u-sid:>s2","div.step.done +button.w6u-grip.grip.icon-btn.sm","div.step +button.icon-btn.sm.w7u-stepmore","div.step.done +button.icon-btn.sm.w7u-stepmore","span.hstack +button.btn.sm.afa-btn","div.d-body +div#w9aCop.w9a-cop","div#w9aCop.w9a-cop +span.lbl,button.btn.sm.w9a-cop-go"], "full task: re-render");
    await p.ev(() => { closeDrawer(); (S.ui.notesMode = S.ui.notesMode || {})[window.__t] = "rich"; }); await p.wait();
    same(await drawerSeq(p, "openDrawer(window.__t)"), ["@aside#drawer.drawer hidden:>","aside#drawer.drawer +div.d-top,div.d-body,div.d-foot… -div.d-top,div.d-body,div.d-foot(5)","div.hstack +button.btn.sm.fd-rec","span.fd-rec-l + -(1)","select#d-proj.ctl +option=__fxnew","@div.file data-vx-done:>1","div.files +div.vx-prev","span.seg.sm +button.ux-rich-btn.on","@button class:>","@button class:on>","div +div.ux-rt.afe-wrap -div#d-notes-preview.md-notes(1)","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec.open(1)","div.dsecs +section.dsec.open","@aside#drawer.drawer class:drawer>drawer","@div.cmt data-w5b:>1","span.cmt-body +p -p(1)","div.cmt +div.w5b-reacts","@div.cmt data-w5b:>1","div.stack +div.w5b-cmt-tools","select.ctl.sm +option=lunarM","div.d-title +span.w5u-nocheck -button.check.p4(1)","div.hstack.pn-when-btns +input.ctl.sm.w5u-when-nl","@div.step data-w6u-sid:>s1","div.step +button.w6u-grip.grip.icon-btn.sm","@div.step.done data-w6u-sid:>s2","div.step.done +button.w6u-grip.grip.icon-btn.sm","div.step +button.icon-btn.sm.w7u-stepmore","div.step.done +button.icon-btn.sm.w7u-stepmore","div#ux-rich.ux-rich.md-notes.afe-ed +p,ul -p,ul(2)","div.ux-rt-bar +button.ux-rt-b.afe-rtb,button.ux-rt-b.afe-rtb,button.ux-rt-b.afe-rtb…","@div#ux-rich.ux-rich.md-notes.afe-ed data-afe:>1","@div#ux-rich.ux-rich.md-notes.afe-ed class:ux-rich md-notes>ux-rich md-notes afe-ed","@div.ux-rt.afe-wrap class:ux-rt>ux-rt afe-wrap","div.ux-rt.afe-wrap +div.afe-count.afe-ui.muted","div.afe-count.afe-ui.muted +","span.hstack +button.btn.sm.afa-btn","div.d-body +div#w9aCop.w9a-cop","div#w9aCop.w9a-cop +span.lbl,button.btn.sm.w9a-cop-go"], "rich editor: open");
    await p.ev(() => { closeDrawer(); delete S.ui.notesMode[window.__t]; S.settings.lookFeel = "things"; S.settings.editorLayout = { mode: "inrow" }; saveSettings(); go("next"); render(); }); await p.wait();
    same(await drawerSeq(p, "openDrawer(window.__t)"), ["@aside#drawer.drawer.w12u-compact.ux-inrow hidden:>","aside#drawer.drawer.w12u-compact.ux-inrow +div.d-top,div.d-body,div.d-foot… -div.d-top,div.d-body,div.d-foot(5)","div.hstack +button.btn.sm.fd-rec","span.fd-rec-l + -(1)","select#d-proj.ctl +option=__fxnew","@div.file data-vx-done:>1","div.files +div.vx-prev","span.seg.sm +button.ux-rich-btn","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec.open(1)","div.dsecs +section.dsec.open","@aside#drawer.drawer.w12u-compact.ux-inrow class:drawer>drawer w12u-compact ux-inrow","div.d-body -div.d-title(1)","aside#drawer.drawer.w12u-compact.ux-inrow +div.w12u-card","body.lf-things.lf-on -aside#drawer.drawer.w12u-compact.ux-inrow(1)","div#scroll.scroll +aside#drawer.drawer.w12u-compact.ux-inrow","@aside#drawer.drawer.w12u-compact.ux-inrow class:drawer w12u-compact>drawer w12u-compact ux-inrow","@aside#drawer.drawer.w12u-compact.ux-inrow class:drawer w12u-compact ux-inrow>drawer w12u-compact ux-inrow","div.list +div.ux-inrow-gap","@div.cmt data-w5b:>1","span.cmt-body +p -p(1)","div.cmt +div.w5b-reacts","@div.cmt data-w5b:>1","div.stack +div.w5b-cmt-tools","select.ctl.sm +option=lunarM","div.d-title +span.w5u-nocheck -button.check.p4(1)","div.hstack.pn-when-btns +input.ctl.sm.w5u-when-nl","@div.step data-w6u-sid:>s1","div.step +button.w6u-grip.grip.icon-btn.sm","@div.step.done data-w6u-sid:>s2","div.step.done +button.w6u-grip.grip.icon-btn.sm","div.step +button.icon-btn.sm.w7u-stepmore","div.step.done +button.icon-btn.sm.w7u-stepmore","span.hstack +button.btn.sm.afa-btn","div.w12u-card +div#w9aCop.w9a-cop","div#w9aCop.w9a-cop +span.lbl,button.btn.sm.w9a-cop-go"], "Things look, in-row editor: open");
  });

  await T("XO-10", async (p, ok, same) => {
    await seedTask(p);
    await p.ev(() => openDrawer(window.__t)); await p.wait();
    same(await drawerSeq(p, "S.openId = 'gone'; renderDrawer()"), ["@aside#drawer.drawer hidden:>","@aside#drawer.drawer class:drawer>drawer","@aside#drawer.drawer class:drawer>drawer","div.d-body -div#w9aCop.w9a-cop(1)"], "no task: the drawer closes, after-render decorations still run");
    same(await p.ev(() => [S.openId, document.getElementById("drawer").hidden, !!document.getElementById("w9aCop")]), [null,true,false], "closed state");
    await p.ev(() => openDrawer(window.__t)); await p.wait();
    await p.ev(() => { const b = document.querySelector('#drawer .w7u-stepmore[data-v="s2"]'); ACT["w7u-step-menu"](b, null); const it = document.querySelectorAll("#drawer .w7u-stepmenu .w7u-smi:not([disabled])"); it[1].focus(); });
    same(await drawerSeq(p, "renderDrawer()"), ["aside#drawer.drawer +div.d-top,div.d-body,div.d-foot… -div.d-top,div.d-body,div.d-foot(5)","div.hstack +button.btn.sm.fd-rec","span.fd-rec-l + -(1)","select#d-proj.ctl +option=__fxnew","@div.file data-vx-done:>1","div.files +div.vx-prev","span.seg.sm +button.ux-rich-btn","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec(1)","div.dsecs +section.dsec","div.dsecs -section.dsec.open(1)","div.dsecs +section.dsec.open","@aside#drawer.drawer class:drawer>drawer","@div.cmt data-w5b:>1","span.cmt-body +p -p(1)","div.cmt +div.w5b-reacts","@div.cmt data-w5b:>1","div.stack +div.w5b-cmt-tools","select.ctl.sm +option=lunarM","div.d-title +span.w5u-nocheck -button.check.p4(1)","div.hstack.pn-when-btns +input.ctl.sm.w5u-when-nl","@div.step data-w6u-sid:>s1","div.step +button.w6u-grip.grip.icon-btn.sm","@div.step.done data-w6u-sid:>s2","div.step.done +button.w6u-grip.grip.icon-btn.sm","div.step +button.icon-btn.sm.w7u-stepmore","div.step.done +button.icon-btn.sm.w7u-stepmore","div.step.done +div.w7u-stepmenu","span.hstack +button.btn.sm.afa-btn","div.d-body +div#w9aCop.w9a-cop","div#w9aCop.w9a-cop +span.lbl,button.btn.sm.w9a-cop-go"], "step menu: re-render");
    same(await p.ev(() => { const ae = document.activeElement; const m = document.querySelector("#drawer .w7u-stepmenu"); return [m && m.dataset.sid, ae && ae.dataset.v, !!ae && ae.closest(".w7u-stepmenu") === m]; }), ["s2","below",true], "step menu reopened with the focus on the same item");
  });

  await T("XO-11", async (p, ok, same) => {
    const id = await seedTask(p); await p.wait(600);
    await p.goto(APP + "?afeblock=blk123#task-" + id); await ready(p); await p.wait(400);
    same(await p.ev(id => [S.openId === id, (S.ui.notesMode || {})[id] || null, !!document.querySelector("#drawer #ux-rich[data-afe]"), !!document.querySelector('#drawer [data-bid="blk123"]'), location.search], id), [true,"rich",true,true,""], "the block's task opens in the rich editor");
  });

  await T("XO-12", async (p, ok, same) => {
    const ids = await p.ev(() => {
      const a = createTask({ title: "Here", status: "next", notes: "x" }); const w = OrgWs.add("Work"); const b = createTask({ title: "There", status: "next", notes: "y" }); b.workspaceId = w.id; saveTask(b);
      S.settings.editorLayout = { mode: "inrow", notes: "edit" }; saveSettings(); go("next"); render();
      return [a.id, b.id, w.id];
    });
    await p.wait();
    const state = code => p.ev(code => {
      const out = []; const ws0 = OrgWs.active(); const op = S.openId;
      const off = Store.on("change", cs => { (cs.ops || []).forEach(o => out.push(o.coll + ":" + (o.rec && (o.rec.title || o.rec.id === "settings" && "settings") || o.kind) + (OrgWs.active() === ws0 ? "" : "@ws1") + (S.openId === op ? "" : "@moved") + (document.getElementById("drawer").hidden ? "@hidden" : ""))); }); const t0 = op && S.tasks[op];
      (0, eval)(code); try { if (typeof off === "function") off(); } catch (e) { /* */ }
      return { changes: out.filter((x, i, a) => x !== a[i - 1]), ws: OrgWs.active() === ws0 ? "same" : "switched", openChanged: S.openId !== op, mode: (S.ui.notesMode || {})[S.openId] || null,
        prevSteps: t0 ? (S.tasks[t0.id].steps || []).map(s => s.text || "-") : null, gap: document.querySelectorAll(".ux-inrow-gap").length, cls: document.getElementById("drawer").className };
    }, code);
    await p.ev(id => { openDrawer(id); }, ids[0]); await p.wait();
    await p.ev(() => { const t = S.tasks[S.openId]; t.steps = [{ id: "k1", text: "Keep", done: false }]; saveTask(t); renderDrawer(); W7U.stepAction("k1", "below"); });
    same(await state("openDrawer(" + JSON.stringify(ids[1]) + ")"), {"changes":["tasks:Here"],"ws":"switched","openChanged":true,"mode":"edit","prevSteps":["Keep"],"gap":1,"cls":"drawer ux-inrow"}, "open a task of another workspace with an empty new item");
    await p.wait();
    await p.ev(() => { const t = S.tasks[S.openId]; t.steps = [{ id: "k2", text: "Keep", done: false }]; saveTask(t); renderDrawer(); W7U.stepAction("k2", "below"); });
    same(await state("closeDrawer()"), {"changes":["tasks:There"],"ws":"same","openChanged":true,"mode":null,"prevSteps":["Keep"],"gap":0,"cls":"drawer ux-inrow"}, "close with an empty new item");
  });

  await T("XO-13", async (p, ok, same) => {
    await p.ev(() => { createTask({ title: "B", status: "next" }); createTask({ title: "A", status: "next" }); lpSet("sort:next", "title"); go("next"); render(); });
    await p.wait();
    same(await p.ev(() => {
      const rev = document.querySelector("#viewHead .tt-rev"); if (!rev) return "no reverse button";
      document.getElementById("viewHead").insertAdjacentHTML("beforeend", '<i id="xo12m"></i>'); ACT["tt-rev"](rev, null, { v: rev.dataset.v }); return "toggled";
    }), "toggled", "Reverse order button");
    await p.wait();
    same(await p.ev(() => [!document.getElementById("xo12m"), (document.querySelector("#viewHead .tt-rev") || {}).className || ""]), [true,"btn sm tt-rev on"], "header redrawn after Reverse order");
    same(await p.ev(() => { go("inbox"); render(); document.getElementById("viewHead").insertAdjacentHTML("beforeend", '<i id="xo12m"></i>'); ACT["w9a-men-all"](); return !document.getElementById("xo12m"); }), true, "Mark all as read redraws the header");
  });

  await T("XO-14", async (p, ok, same) => {
    same(await p.ev(() => {
      let calls = 0;
      SETTINGS_SECTIONS.push({ id: "xo13", title: () => "XO thirteen", html: () => { calls++; renderBody(); if (typeof refreshSettings === "function") refreshSettings(); return `<section data-sec="xo13"><h3>XO thirteen</h3><label>Zebra knob</label></section>`; } });
      go("inbox"); render(); document.getElementById("viewBody").insertAdjacentHTML("afterbegin", '<i id="xo13m"></i>');
      // the render-pass wrappers around renderBody (js/core/render-perf.js re-observes light rows after each body render) stay idle too
      let passes = 0; const qsa = document.querySelectorAll; document.querySelectorAll = function (q) { if (q === "#viewBody .w11p-ph, #side .w11p-ph") passes++; return qsa.apply(this, arguments); };
      const r0 = S.route; let idx; try { idx = W10U.buildIndex(true); } finally { document.querySelectorAll = qsa; }
      return [calls > 0, !!document.getElementById("xo13m"), S.route === r0, idx.some(e => e.text === "Zebra knob"), typeof renderBody, typeof refreshSettings, passes];
    }), [true,true,true,true,"function","function",0], "index built off-screen; the view on screen untouched");
    same(await p.ev(() => { renderBody(); return !document.getElementById("xo13m"); }), true, "renderBody works again afterwards");
  });

  await T("XO-15", async (p, ok, same) => {
    await p.ev(() => { go("inbox"); render(); S.settings.language = "de"; render(); });
    await p.waitForFunction(() => I18n.lang === "de" && /Eingang/.test(document.getElementById("viewHead").textContent), null, { timeout: 15000 }).catch(() => {});
    same(await p.ev(() => [I18n.lang, document.documentElement.lang, document.getElementById("viewHead").textContent.replace(/\s+/g, " ").trim().slice(0, 40), (document.querySelector("#search") || {}).placeholder || "", document.querySelector('#side .nav[data-route="inbox"]').textContent.trim()]), ["de","de","EingangErfasse hier alles und kläre es d","Suchen oder filtern  ( / )","Eingang"], "German after the next render");
  });

  await browser.close();
  if (fails.length) { console.log(`\nextension-order smoke: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`extension-order smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
