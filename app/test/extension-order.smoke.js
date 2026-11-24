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
     XO-15 language change: the next render switches language, redraws the header and translates the shell
   Batch 3 (recorded on integ-v70 before converting):
     XO-16 task menu (TASK_MENU): the items for a task in a list, a task not on screen and a deleted task, and what each
           item's action does (add above, pin, note, plug-in command, indent; an unknown op is left alone)
     XO-17 bulk bar (BULK_AFTER): its controls and options with a selection, on History, in select mode with and without a
           selection, in the Trash
     XO-18 task rows (Pipes "row:html"): Markdown titles with badges, details on and off, a nested row, and a windowed list
           (light rows past the budget, hydrated later)
     XO-19 nested rows (Pipes "rows:nested"): starred tasks first with subtasks under their parents; not in Important
     XO-20 sort (Pipes "tasks:sort") with the added keys and Reverse order, and the list toolbar (Pipes "toolbar:html")
     XO-21 forecast (Pipes "forecast"): the forecast tag adds tasks to today's planned items
     XO-22 calendar title (Pipes "cal:title") in every mode, the year mode included
     XO-23 kanban column menu (BUCKET_MENU): manual and filter buckets, colours, a read-only board
     XO-24 typing detection (TYPING_TARGETS): inputs, the block editor and its pop-ups, a read-only editor, nothing focused
     XO-25 notes Markdown (MD_LAYERS, Pipes "md:src" / "md:html", MD_FALLBACK): tables, attachments, page and task links,
           task checkboxes, callouts, previews, mermaid and math, through the sanitiser, with the built-in fallback
     XO-26 the same notes rendered by marked + DOMPurify (served from app/vendor when it is there)
     XO-27 tag and context lists with dropped items (Pipes "tags:all" / "contexts:all"), nested-area filtering
           (Pipes "areas:filter") with the view filters on top
     XO-28 default fields: new projects that complete with their last action (Pipes "project:new"), default times on task
           patches (Pipes "task:patch") */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const PRINT = !!process.env.PRINT;
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const VENDOR = n => path.join(path.resolve(__dirname, ".."), "vendor", n);
const T = async (id, fn, opt = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const same = (got, want, m) => { if (PRINT) { console.log("@@" + id + "|" + m + "|" + JSON.stringify(got)); return; } ok(JSON.stringify(got) === JSON.stringify(want), m + (JSON.stringify(got) === JSON.stringify(want) ? "" : "\n    got:  " + JSON.stringify(got) + "\n    want: " + JSON.stringify(want))); };
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (opt.libs) for (const [re, f] of [[/cdnjs\.cloudflare\.com\/ajax\/libs\/marked\//, "marked.min.js"], [/cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\//, "purify.min.js"]]) await p.route(re, r => !require("fs").existsSync(VENDOR(f)) ? r.abort() : r.fulfill({ status: 200, contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: require("fs").readFileSync(VENDOR(f)) }));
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

  /* ---------- batch 3 ---------- */
  const norm = p => p.ev(() => { const m = new Map(); window.xoN = s => String(s).replace(/ data-w11p="[^"]*"/g, "").replace(/\b(?:pg)?[a-z][0-9a-z]{15}\b/g, id => { if (!m.has(id)) m.set(id, "<id" + (m.size + 1) + ">"); return m.get(id); }); });

  await T("XO-16", async (p, ok, same) => {
    await norm(p);
    const ids = await p.ev(() => {
      OrgPlugins.running.xo = { name: "XO", commands: [{ id: "c1", label: "Do it", context: "task" }, { id: "c2", label: "Global" }], frame: { contentWindow: { postMessage: m => { (window.xoMsgs = window.xoMsgs || []).push(m.oxEvent); } } } };
      const a = createTask({ title: "Alpha", status: "next" }); const b = createTask({ title: "Beta", status: "next", recurrence: { freq: "weekly", interval: 1 }, due: "2026-11-18" });
      const c = createTask({ title: "Gamma", status: "waiting" }); const d = createTask({ title: "Gone", status: "next" }); trashTask(d.id);
      go("next"); render(); return { a: a.id, b: b.id, c: c.id, d: d.id };
    });
    await p.wait();
    const items = id => p.ev(id => { const mb = (cm, label, icon, extra) => cm + (extra ? " " + extra.replace(/title="[^"]*"/, "").trim() : "") + "=" + label; return xoN(taskMenuExtrasHTML(S.tasks[id], mb)); }, id);
    same(await items(ids.a), "<hr>ol-indent=Make subtask of previousfx-add-above=Add task abovefx-add-below=Add task belowvx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do it", "menu of a task in the list");
    same(await items(ids.b), "<hr>ol-indent=Make subtask of previousol-skip=Skip this occurrenceol-pause data-v=\"1\"=Pause repeatol-detach=Detach this occurrencevx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do it", "menu of a repeating task");
    same(await items(ids.c), "<hr>ol-indent=Make subtask of previousvx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do it", "menu of a task not on screen");
    same(await items(ids.d), "<hr>w7d-plg data-v=\"xo|c1\"=Do it", "menu of a deleted task");
    const run = (cm, v, id) => p.ev(([cm, v, id]) => { const r = runTaskMenuExtra(cm, v, [id]); return r; }, [cm, v, id]);
    same(await run("fx-add-below", "", ids.a), true, "add below handled");
    await p.wait();
    same(await p.ev(() => [...document.querySelectorAll("#viewBody .fx-ins")].map(f => f.dataset.where + ":" + (f.previousElementSibling && S.tasks[f.previousElementSibling.dataset.id] ? S.tasks[f.previousElementSibling.dataset.id].title : "-"))), ["below:Alpha"], "inline add form placed");
    same(await Promise.all([run("vx-pin", "", ids.a), run("vx-note", "", ids.c), run("w7d-plg", "xo|c1", ids.a), run("ol-skip", "", ids.b), run("xo-none", "", ids.a)]), [true,true,true,true,false], "pin, note, plug-in, skip, unknown");
    await p.wait();
    same(await p.ev(ids => [S.tasks[ids.a].pinned, !!S.tasks[ids.c].note, window.xoMsgs, W7D.lastRun, S.tasks[ids.b].due, Object.values(S.tasks).filter(t => t.title === "Beta").length], ids), [true,true,["command:c1"],"xo|c1","2026-11-18",2], "their effects");
  });

  await T("XO-17", async (p, ok, same) => {
    await norm(p); await p.ev(() => w13b()); // the time estimate control loads on first use
    await p.ev(() => { const pj = createProject({ name: "Garden" }); S.settings.areas = [{ id: "ar1", name: "Home" }]; ["One", "Two", "Three"].forEach((x, i) => createTask({ title: x, status: "next", tags: ["t" + i], projectId: i ? null : pj.id })); saveSettings(); go("next"); render(); });
    await p.wait();
    const bar = () => p.ev(() => { const el = document.getElementById("bulkbar"); return xoN([...el.querySelectorAll(".bulkbar, b, select, button, option")].map(x => x.tagName === "OPTION" ? (x.parentElement.dataset.actChange === "bulk-status" || x.parentElement.dataset.actChange === "bulk-project" || x.parentElement.tagName === "OPTGROUP" && 0 ? "o:" + x.value : null) : x.tagName === "B" ? "b:" + x.textContent : x.classList.contains("bulkbar") ? "bar:" + x.className : (x.dataset.act || x.dataset.actChange)).filter(Boolean).join(" ")); });
    await p.ev(() => { Object.values(S.tasks).slice(0, 2).forEach(t => S.sel.add(t.id)); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:2 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived bulk-project o: o:__none o:<id1> o:area:ar1 o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear", "two selected in Next");
    await p.ev(() => { go("history"); S.sel.add(Object.values(S.tasks)[0].id); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:1 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived o:done bulk-project o: o:__none o:<id1> o:area:ar1 o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear", "History");
    await p.ev(() => { go("next"); S.sel.clear(); W9U.setSelectMode(true); renderBulkBar(); });
    same(await bar(), "bar:bulkbar w9u-selbar b:Click tasks to select them w9u-sel-all w9u-select", "select mode, nothing selected");
    await p.ev(() => { S.sel.add(Object.values(S.tasks)[1].id); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:1 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived bulk-project o: o:__none o:<id1> o:area:ar1 o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear w9u-sel-all w9u-select", "select mode, one selected");
    await p.ev(() => { const t = Object.values(S.tasks)[2]; trashTask(t.id); go("trash"); S.ui.w9uSel = true; S.sel.clear(); S.sel.add(t.id); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:1 selected trash-bulk-restore trash-bulk-purge bulk-clear w9u-sel-all w9u-select", "Trash, select mode");
    await p.ev(() => { S.ui.w9uSel = false; S.sel.clear(); renderBulkBar(); });
    same(await p.ev(() => document.getElementById("bulkbar").innerHTML), "", "nothing selected");
  });

  await T("XO-18", async (p, ok, same) => {
    await norm(p);
    const ids = await p.ev(() => {
      const pj = createProject({ name: "Garden" });
      const a = createTask({ title: "**Bold** and `code` [site](https://x.test) <b>raw</b>", status: "next", starred: true, due: "2026-11-17", projectId: pj.id, notes: "First *line*\nsecond", priority: 2, recurrence: { freq: "daily", interval: 1 }, color: "#ff0000" });
      const b = createTask({ title: "Plain & simple", status: "waiting", assignee: "Ann", focused: true });
      const c = createTask({ title: "_under_ ~~gone~~", status: "next" });
      return { a: a.id, b: b.id, c: c.id };
    });
    const rows = () => p.ev(ids => xoN([rowHTML(S.tasks[ids.a]), rowHTML(S.tasks[ids.a], { details: false }), rowHTML(S.tasks[ids.b], { depth: 2, crumb: "<span>Parent › </span>" }), rowHTML(S.tasks[ids.c], { later: true })].join("\n").replace(/\s+/g, " ")), ids);
    same(await rows(), "<div class=\"row \" data-act=\"open\" data-id=\"<id1>\" style=\"--tc:#ff0000;\" draggable=\"true\" data-task-drag=\"<id1>\"> <button class=\"check p3\" data-act=\"toggle\" data-id=\"<id1>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\"><span class=\"tdot\"></span><span class=\"w6u-md\"><strong>Bold</strong> and <code>code</code> <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"w6u-tl\" data-act=\"w6u-link\">site</a> &lt;b&gt;raw&lt;/b&gt;</span></div><div class=\"row-desc\">First <em>line</em></div><div class=\"row-meta\"><span class=\"m-due m-today\" title=\"Due Tue, Nov 17, 2026\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/><circle cx=\"12\" cy=\"15\" r=\"1.6\"/></svg>Today</span><span title=\"Every day\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M17 2.5l3 3-3 3\"/><path d=\"M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3\"/><path d=\"M20 13v1.5a4 4 0 0 1-4 4H4\"/></svg></span><span class=\"prio p3\">P3</span><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 3.5h9l3.5 3.5V20.5H6z\"/><path d=\"M9 11h6M9 14.5h6M9 18h3\"/></svg></span><span><span class=\"dot\" style=\"background:#2C6A55;margin:0;width:8px;height:8px\"></span>Garden</span><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id1>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id1>\" aria-label=\"Actions for **Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id1>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star on\" data-act=\"star\" data-id=\"<id1>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row \" data-act=\"open\" data-id=\"<id1>\" style=\"--tc:#ff0000;\" draggable=\"true\" data-task-drag=\"<id1>\"> <button class=\"check p3\" data-act=\"toggle\" data-id=\"<id1>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main compact\"><div class=\"row-title\"><span class=\"tdot\"></span><span class=\"w6u-md\"><strong>Bold</strong> and <code>code</code> <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"w6u-tl\" data-act=\"w6u-link\">site</a> &lt;b&gt;raw&lt;/b&gt;</span></div><div class=\"row-meta\"><span class=\"m-due m-today\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/><circle cx=\"12\" cy=\"15\" r=\"1.6\"/></svg>Today</span><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M17 2.5l3 3-3 3\"/><path d=\"M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3\"/><path d=\"M20 13v1.5a4 4 0 0 1-4 4H4\"/></svg></span><span><span class=\"dot\" style=\"background:#2C6A55;margin:0;width:8px;height:8px\"></span>Garden</span></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id1>\" aria-label=\"Actions for **Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id1>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star on\" data-act=\"star\" data-id=\"<id1>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row \" data-act=\"open\" data-id=\"<id2>\" data-depth=\"2\" style=\"--depth:2\" draggable=\"true\" data-task-drag=\"<id2>\"> <button class=\"check p4\" data-act=\"toggle\" data-id=\"<id2>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\"><span>Parent › </span>Plain &amp; simple</div><div class=\"row-meta\"><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"8\" r=\"3.5\"/><path d=\"M5 20a7 7 0 0 1 14 0\"/></svg>Ann</span><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id2>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id2>\" aria-label=\"Actions for Plain &amp; simple\">Actions</button> <button class=\"tog focus on\" data-act=\"focus\" data-id=\"<id2>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star \" data-act=\"star\" data-id=\"<id2>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row is-later \" data-act=\"open\" data-id=\"<id3>\" draggable=\"true\" data-task-drag=\"<id3>\"> <button class=\"check p4\" data-act=\"toggle\" data-id=\"<id3>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\"><span class=\"w6u-md\"><em>under</em> <del>gone</del></span> <span class=\"later-tag\">Later in sequence</span></div><div class=\"row-meta\"><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id3>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id3>\" aria-label=\"Actions for _under_ ~~gone~~\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id3>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star \" data-act=\"star\" data-id=\"<id3>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div>", "row HTML, details on");
    await p.ev(() => { S.settings.mdTitles = false; saveSettings(); });
    same(await rows(), "<div class=\"row \" data-act=\"open\" data-id=\"<id1>\" style=\"--tc:#ff0000;\" draggable=\"true\" data-task-drag=\"<id1>\"> <button class=\"check p3\" data-act=\"toggle\" data-id=\"<id1>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\"><span class=\"tdot\"></span>**Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;</div><div class=\"row-desc\">First <em>line</em></div><div class=\"row-meta\"><span class=\"m-due m-today\" title=\"Due Tue, Nov 17, 2026\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/><circle cx=\"12\" cy=\"15\" r=\"1.6\"/></svg>Today</span><span title=\"Every day\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M17 2.5l3 3-3 3\"/><path d=\"M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3\"/><path d=\"M20 13v1.5a4 4 0 0 1-4 4H4\"/></svg></span><span class=\"prio p3\">P3</span><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 3.5h9l3.5 3.5V20.5H6z\"/><path d=\"M9 11h6M9 14.5h6M9 18h3\"/></svg></span><span><span class=\"dot\" style=\"background:#2C6A55;margin:0;width:8px;height:8px\"></span>Garden</span><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id1>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id1>\" aria-label=\"Actions for **Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id1>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star on\" data-act=\"star\" data-id=\"<id1>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row \" data-act=\"open\" data-id=\"<id1>\" style=\"--tc:#ff0000;\" draggable=\"true\" data-task-drag=\"<id1>\"> <button class=\"check p3\" data-act=\"toggle\" data-id=\"<id1>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main compact\"><div class=\"row-title\"><span class=\"tdot\"></span>**Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;</div><div class=\"row-meta\"><span class=\"m-due m-today\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/><circle cx=\"12\" cy=\"15\" r=\"1.6\"/></svg>Today</span><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M17 2.5l3 3-3 3\"/><path d=\"M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3\"/><path d=\"M20 13v1.5a4 4 0 0 1-4 4H4\"/></svg></span><span><span class=\"dot\" style=\"background:#2C6A55;margin:0;width:8px;height:8px\"></span>Garden</span></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id1>\" aria-label=\"Actions for **Bold** and `code` [site](https://x.test) &lt;b&gt;raw&lt;/b&gt;\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id1>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star on\" data-act=\"star\" data-id=\"<id1>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row \" data-act=\"open\" data-id=\"<id2>\" data-depth=\"2\" style=\"--depth:2\" draggable=\"true\" data-task-drag=\"<id2>\"> <button class=\"check p4\" data-act=\"toggle\" data-id=\"<id2>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\"><span>Parent › </span>Plain &amp; simple</div><div class=\"row-meta\"><span><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"8\" r=\"3.5\"/><path d=\"M5 20a7 7 0 0 1 14 0\"/></svg>Ann</span><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id2>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id2>\" aria-label=\"Actions for Plain &amp; simple\">Actions</button> <button class=\"tog focus on\" data-act=\"focus\" data-id=\"<id2>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star \" data-act=\"star\" data-id=\"<id2>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div> <div class=\"row is-later \" data-act=\"open\" data-id=\"<id3>\" draggable=\"true\" data-task-drag=\"<id3>\"> <button class=\"check p4\" data-act=\"toggle\" data-id=\"<id3>\" aria-label=\"Complete\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg></button> <div class=\"row-main \"><div class=\"row-title\">_under_ ~~gone~~ <span class=\"later-tag\">Later in sequence</span></div><div class=\"row-meta\"><button class=\"sp-play \" data-act=\"sp-play\" data-id=\"<id3>\" aria-label=\"Start tracking\" title=\"Start tracking (Y)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 5v14l11-7z\"/></svg></button></div></div> <button type=\"button\" class=\"row-acts\" data-act=\"row-menu\" data-id=\"<id3>\" aria-label=\"Actions for _under_ ~~gone~~\">Actions</button> <button class=\"tog focus \" data-act=\"focus\" data-id=\"<id3>\" aria-label=\"Today's Focus\" title=\"Today's Focus\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/></svg></button> <button class=\"tog star \" data-act=\"star\" data-id=\"<id3>\" aria-label=\"Important\" title=\"Important\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/></svg></button></div>", "row HTML, Markdown titles off");
    await p.ev(() => { S.settings.mdTitles = true; saveSettings(); for (let i = 0; i < 200; i++) createTask({ title: "Item " + String(i).padStart(3, "0") + (i % 2 ? " **big**" : ""), status: "next" }); lpSet("sort:next", "title"); go("next"); render(); });
    await p.wait(300);
    same(await p.ev(() => { const ph = document.querySelectorAll("#viewBody .w11p-ph"); const full = document.querySelectorAll("#viewBody .row:not(.w11p-ph)"); const last = full[full.length - 1]; return [ph.length > 0, full.length, xoN(last.querySelector(".row-title").innerHTML), xoN(([...ph].find(x => /\*\*/.test(x.textContent)) || {}).outerHTML)]; }), [true,150,"<span class=\"w6u-md\">Item 147 <strong>big</strong></span>","<div class=\"row w11p-ph\" data-act=\"open\" data-id=\"<id4>\" aria-busy=\"true\"><span class=\"w11p-ph-c\" aria-hidden=\"true\"></span><div class=\"row-main\"><div class=\"row-title\">Item 149 **big**</div></div></div>"], "windowed list");
    same(await p.ev(() => { const ph = [...document.querySelectorAll("#viewBody .w11p-ph")].find(x => /\*\*/.test(x.textContent)); const id = ph.dataset.id; W11P.hydrateAll(); const r = document.querySelector(`#viewBody .row[data-id="${id}"]`); return xoN(r.querySelector(".row-title").innerHTML); }), "<span class=\"w6u-md\">Item 149 <strong>big</strong></span>", "hydrated light row");
  });

  await T("XO-19", async (p, ok, same) => {
    await norm(p);
    await p.ev(() => {
      const par = createTask({ title: "Parent", status: "next" }); const k1 = createTask({ title: "Kid one", status: "next" }); const k2 = createTask({ title: "Kid two", status: "next", starred: true });
      relateTasks(par.id, k1.id, "subtask"); relateTasks(par.id, k2.id, "subtask");
      createTask({ title: "Lone", status: "next" }); createTask({ title: "Star", status: "next", starred: true }); createTask({ title: "Done star", status: "done", starred: true });
      S.settings.starredTop = true; saveSettings();
    });
    const nest = route => p.ev(route => { S.route = route; const ts = Object.values(S.tasks).sort((a, b) => a.title.localeCompare(b.title)); return [...nestedRowsHTML(ts, t => ({ extra: t.title === "Lone" ? "<i>x</i>" : "" })).matchAll(/data-act="open" data-id="([^"]+)"(?: data-depth="(\d)")?/g)].map(m => S.tasks[m[1]].title + (m[2] ? "@" + m[2] : "")); }, route);
    same(await nest("next"), ["Star","Done star","Lone","Parent","Kid two@1","Kid one@1"], "starred first, nested");
    same(await nest("important"), ["Done star","Lone","Parent","Kid one@1","Kid two@1","Star"], "Important keeps the order");
    await p.ev(() => { S.settings.starredTop = false; saveSettings(); });
    same(await nest("next"), ["Done star","Lone","Parent","Kid one@1","Kid two@1","Star"], "setting off");
  });

  await T("XO-20", async (p, ok, same) => {
    await p.ev(() => { createTask({ title: "Bravo", status: "next", priority: 1, due: "2026-11-20" }); createTask({ title: "Alpha", status: "next", priority: 3 }); createTask({ title: "Charlie", status: "next", due: "2026-11-18" }); go("next"); render(); });
    const sorts = () => p.ev(() => { const ts = Object.values(S.tasks); return ["default", "title", "due", "priority", "urgency", "nope"].map(h => h + ":" + sortTasks(ts, h).map(t => t.title[0]).join("")); });
    same(await sorts(), ["default:BAC","title:ABC","due:CBA","priority:ABC","urgency:BCA","nope:BAC"], "sorts");
    await p.ev(() => { lpSet("sort:next", "title"); lpSet("sortRev", { next: true }); });
    same(await sorts(), ["default:BAC","title:CBA","due:ABC","priority:CBA","urgency:ACB","nope:CAB"], "sorts reversed in Next");
    same(await p.ev(() => [...listToolbarHTML("next").matchAll(/data-act(?:-change)?="([^"]+)"/g)].map(m => m[1]).concat([...listToolbarHTML("next").matchAll(/class="btn sm tt-rev ([^"]*)"/g)].map(m => "rev:" + m[1]))), ["ltb-more","ltb-sort","ltb-group","ltb-details","sub-hide-done","ltb-density","tt-rev","rev:on"], "toolbar with a sort");
    same(await p.ev(() => { lpSet("sort:next", null); return [...listToolbarHTML("next").matchAll(/data-act(?:-change)?="([^"]+)"/g)].map(m => m[1]); }), ["ltb-more","ltb-sort","ltb-group","ltb-details","sub-hide-done","ltb-density"], "toolbar without a sort");
  });

  await T("XO-21", async (p, ok, same) => {
    await p.ev(() => {
      createTask({ title: "Due today", status: "next", due: "2026-11-17" }); createTask({ title: "Tagged", status: "next", tags: ["fc"] }); createTask({ title: "Tagged due", status: "next", tags: ["fc"], due: "2026-11-17" });
      createTask({ title: "Tagged later", status: "next", tags: ["fc"], start: "2026-11-25" }); createTask({ title: "Tagged someday", status: "someday", tags: ["fc"] }); createTask({ title: "Planned", status: "next", planned: "2026-11-18" });
    });
    const fc = () => p.ev(() => { const F = forecastData(); const sum = d => { const x = F.day(d); return d + " " + ["due", "planned", "defer", "repeats", "events"].map(k => k + ":" + x[k].map(t => t.title || "?").join(",")).join(" "); }; return [F.T, F.end, sum(F.T), sum(addDays(F.T, 1)), F.past.length]; });
    same(await fc(), ["2026-11-17","2026-11-30","2026-11-17 due:Due today,Tagged due planned: defer: repeats: events:","2026-11-18 due: planned:Planned defer: repeats: events:",0], "forecast without a tag");
    await p.ev(() => { S.settings.forecastTag = "fc"; saveSettings(); });
    same(await fc(), ["2026-11-17","2026-11-30","2026-11-17 due:Due today,Tagged due planned:Tagged defer: repeats: events:","2026-11-18 due: planned:Planned defer: repeats: events:",0], "forecast with a tag");
  });

  await T("XO-22", async (p, ok, same) => {
    await p.ev(() => { go("calendar"); render(); });
    same(await p.ev(() => ["month", "week", "day", "schedule", "year", "3day"].map(m => { S.ui.calMode = m; S.ui.calDay = "2026-11-17"; let t; try { t = calTitle(); } catch (e) { t = "throws"; } return m + ":" + t; })), ["month:November 2026","week:Nov 16 – Nov 22, 2026","day:Tuesday, November 17, 2026","schedule:Nov 17 – Jan 15, 2027","year:2026","3day:November 2026"], "calendar titles");
    same(await p.ev(() => { S.ui.calMode = "year"; S.ui.calDay = "2027-02-03"; render(); return (document.querySelector("#viewBody .tc-title") || {}).textContent || ""; }), "2027", "year title on screen");
  });

  await T("XO-23", async (p, ok, same) => {
    await norm(p);
    const pid = await p.ev(() => { const pj = createProject({ name: "Board" }); const v = pj.views.find(x => x.kind === "kanban"); pj.viewId = v.id; saveProject(pj); createTask({ title: "Card", status: "next", projectId: pj.id }); go("project-" + pj.id); render(); return pj.id; });
    await p.wait();
    const menu = () => p.ev(() => { const btn = document.querySelector('#viewBody .kb-col[data-bucket] [data-act="pj-pop"]'); if (!btn) return "no button"; ACT["pj-pop"](btn); render(); const m = document.querySelector("#viewBody .pj-pop"); return m ? xoN([...m.querySelectorAll("[data-act], form, .afd-bcolors, .pj-sep")].map(x => x.dataset.act ? x.dataset.act + (x.dataset.c !== undefined ? "(" + x.dataset.c + ")" : "") + (x.classList.contains("on") ? "*" : "") : x.tagName === "FORM" ? "form:" + x.dataset.form : x.className).join(" ")) : "no menu"; });
    same(await menu(), "form:pj-b-limit pj-b-rename pj-b-done pj-b-collapse pj-b-move pj-sep spv-kb-mode afd-bcolors afd-bcolor()* afd-bcolor(#2a78d6) afd-bcolor(#eb6834) afd-bcolor(#1baf7a) afd-bcolor(#eda100) afd-bcolor(#e87ba4) afd-bcolor(#008300) afd-bcolor(#6250d6) afd-bcolor(#e34948) pj-sep pj-b-del-ask", "manual column menu");
    await p.ev(pid => { const pj = S.projects[pid]; const v = pj.views.find(x => x.id === pj.viewId); v.bucketMode = "filter"; v.buckets[0].filter = "#x"; v.buckets[0].color = "#e8a33d"; saveProject(pj); S.ui.pj.pop = null; render(); }, pid);
    same(await menu(), "form:pj-b-limit pj-b-rename pj-b-done pj-b-collapse pj-b-move pj-sep spv-kb-mode form:spv-kb-filter afd-bcolors afd-bcolor() afd-bcolor(#2a78d6) afd-bcolor(#eb6834) afd-bcolor(#1baf7a) afd-bcolor(#eda100) afd-bcolor(#e87ba4) afd-bcolor(#008300) afd-bcolor(#6250d6) afd-bcolor(#e34948) pj-sep pj-b-del-ask", "filter column menu with a colour");
  });

  await T("XO-24", async (p, ok, same) => {
    same(await p.ev(() => {
      const vb = document.getElementById("viewBody"); const out = [];
      vb.insertAdjacentHTML("beforeend", `<div id="xo24"><input id="xi" type="text"><input id="xc" type="checkbox"><div class="afe-wrap" id="xw"><div contenteditable="true" id="xe">x</div><button id="xb">b</button></div><div class="afe-wrap afe-ro"><div contenteditable="true"></div><button id="xr">r</button></div><div class="afe-pop"><button id="xp">p</button></div><div class="ux-rt-wrap"><div contenteditable="true"></div><span tabindex="0" id="xu">u</span></div><button id="xn">n</button></div>`);
      const box = document.getElementById("xo24");
      ["xi", "xc", "xe", "xb", "xr", "xp", "xu", "xn"].forEach(id => { document.getElementById(id).focus(); out.push(id + ":" + JSON.stringify(typingIn(vb)) + "/" + JSON.stringify(typingIn(document.getElementById("xw"))) + "/" + JSON.stringify(typingIn(document.getElementById("xb")))); });
      document.activeElement.blur(); out.push("none:" + JSON.stringify(typingIn(vb))); box.remove();
      try { document.getElementById("search").focus(); out.push("null el:" + JSON.stringify(typingIn(null))); } catch (e) { out.push("null el throws"); }
      return out;
    }), ["xi:true/false/false","xc:false/false/false","xe:true/true/false","xb:true/true/false","xr:false/false/false","xp:true/false/false","xu:true/false/false","xn:false/false/false","none:false","null el throws"], "typing detection");
  });

  const MD_NOTES = [
    "Intro with **bold**, a [link](https://x.test) and [[task:TASKID|the task]] and [[project:nope|Gone project]]\n- [ ] open item\n- [x] done item\n[ ] loose box",
    "| A | B |\n|---|---|\n| 1 | 2 |\n| ![img](attachment:att1) | [[page:PAGEID|Old title]] |",
    "![pic](attachment:att1)\n\n![missing](attachment:nope) and [[page:PAGEID]] and [[page:zzzzzzzzzzzzzzzz|Lost]]",
    "> [!note] 💡 Heads up\n> inside **callout** with [[page:PAGEID|p]]\n\nAfter",
    "```mermaid\ngraph TD; A-->B\n```\n\n$$\nx^2\n$$\n\nInline $a+b$ and ==mark== and @date(2026-11-20)",
    "<details><summary>More</summary>\n\nHidden [[task:TASKID]]\n\n</details>\n\n:::columns\n:::column\nLeft\n:::column\nRight\n:::\n:::",
    "```js\nconst x = 1;\n```\n\n<img src=x onerror=alert(1)><a href=\"javascript:alert(2)\">bad</a><style>p{}</style><p style=\"position:fixed\" class=\"afe-c-red bogus\">styled</p>",
    "| T | U |\n|---|---|\n| a<br>b | c |\n\n![w|200](https://img.test/a.png)",
  ];
  const mdSeed = p => p.ev(notes => {
    const t = createTask({ title: "Linked task", status: "next" }); const pg = AFP.create({ title: "Real page", body: "x" });
    const h = createTask({ title: "Holder", status: "next", attachments: [{ id: "att1", name: "a.png", type: "image/png", data: "data:image/png;base64,iVBORw0KGgo=" }] });
    window.xoMd = notes.map(n => n.replace(/TASKID/g, t.id).replace(/PAGEID/g, pg.id)); return h.id;
  }, MD_NOTES);
  const mdOut = p => p.ev(() => [mdLibs() ? "libs" : "fallback"].concat(xoMd.map(n => xoN(notesMarkdownHTML(n))), [xoN(mdFallback(xoMd[0])), xoN(notesMarkdownHTML(undefined)), xoN(notesMarkdownHTML(""))]));
  const mdDrawer = (p, id) => p.ev(id => { S.openId = null; openDrawer(id); const t = S.tasks[id]; t.notes = xoMd[1] + "\n\n" + xoMd[4]; saveTask(t); (S.ui.notesMode = S.ui.notesMode || {})[id] = "preview"; renderDrawer(); const el = document.getElementById("d-notes-preview"); return el ? xoN(el.innerHTML) : "no preview"; }, id);

  await T("XO-25", async (p, ok, same) => {
    await norm(p); const id = await mdSeed(p); await p.wait();
    same(await mdOut(p), ["fallback","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <span class=\"md-link gone\" title=\"This project no longer exists\">Gone project</span></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled=\"\" aria-readonly=\"true\">open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked=\"\" disabled=\"\" aria-readonly=\"true\">done item</li></ul><p><input type=\"checkbox\" class=\"md-task\" disabled=\"\" aria-label=\"Not done\"> loose box</p>","<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div>","<img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"pic\" loading=\"lazy\" referrerpolicy=\"no-referrer\"><p><span class=\"w6u-img-missing\">missing</span> and <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a> and <span class=\"md-link gone afp-mention gone\">Lost</span></p>","<div class=\"afe-callout\" data-kind=\"note\"><span class=\"afe-co-ic\">💡</span><div class=\"afe-co-body\"><p>Heads up<br>inside <strong>callout</strong> with </p></div></div><p>After</p>","<div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-atom afe-imath\" contenteditable=\"false\" data-md=\"$a+b$\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-atom afe-date\" contenteditable=\"false\" data-md=\"@date(2026-11-20)\" data-date=\"2026-11-20\">📅 Fri, Nov 20</span></p>","<details class=\"afe-toggle\"><summary><span class=\"afe-sum\">More</span></summary><div class=\"afe-tg-body\"><p>Hidden <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">Linked task</a></p></div></details><div class=\"afe-cols\" data-n=\"1\"><div class=\"afe-col\"><p>Left</p></div><div class=\"afe-col\"><p>Right</p></div></div>","<div class=\"afe-code\" data-lang=\"js\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">js</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-javascript\"><span class=\"afe-tk-kw\">const</span> x = <span class=\"afe-tk-num\">1</span>;</code></pre></div><p>&lt;img src=x onerror=alert(1)&gt;&lt;a href=\"javascript:alert(2)\"&gt;bad&lt;/a&gt;&lt;style&gt;p{}&lt;/style&gt;&lt;p style=\"position:fixed\" class=\"afe-c-red bogus\"&gt;styled&lt;/p&gt;</p>","<table class=\"ux-table\"><thead><tr><th>T</th><th>U</th></tr></thead><tbody><tr><td>a<br>b</td><td>c</td></tr></tbody></table><figure class=\"afe-fig\" data-align=\"\" style=\"width:200px\"><img src=\"https://img.test/a.png\" alt=\"w\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><figcaption>w</figcaption></figure>","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <a href=\"#\" class=\"md-link\" data-act=\"nav\" data-route=\"project-nope\">Gone project</a></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled>open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked disabled>done item</li></ul><p>[ ] loose box</p>","",""], "notes Markdown, fallback renderer");
    same(await mdDrawer(p, id), "<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div><div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-atom afe-imath\" contenteditable=\"false\" data-md=\"$a+b$\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-atom afe-date\" contenteditable=\"false\" data-md=\"@date(2026-11-20)\" data-date=\"2026-11-20\">📅 Fri, Nov 20</span></p>", "drawer preview");
  });

  await T("XO-26", async (p, ok, same) => {
    if (!require("fs").existsSync(VENDOR("marked.min.js"))) { console.log("  skip - XO-26: no app/vendor"); return; }
    await norm(p); const id = await mdSeed(p); await p.wait();
    same(await mdOut(p), ["libs","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <span class=\"md-link gone\" title=\"This project no longer exists\">Gone project</span></p>\n<ul>\n<li><input disabled=\"\" type=\"checkbox\" aria-readonly=\"true\"> open item</li>\n<li><input checked=\"\" disabled=\"\" type=\"checkbox\" aria-readonly=\"true\"> done item<br><input type=\"checkbox\" class=\"md-task\" disabled=\"\" aria-label=\"Not done\"> loose box</li>\n</ul>\n","<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div>\n","<img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"pic\" loading=\"lazy\" referrerpolicy=\"no-referrer\">\n<p><span class=\"w6u-img-missing\">missing</span> and <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a> and <span class=\"md-link gone afp-mention gone\">Lost</span></p>\n","<div class=\"afe-callout\" data-kind=\"note\"><span class=\"afe-co-ic\">💡</span><div class=\"afe-co-body\"><p>Heads up<br>inside <strong>callout</strong> with </p>\n</div></div><p>After</p>\n","<div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-imath\" data-tex=\"a+b\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-date\">📅 Fri, Nov 20</span></p>\n","<details class=\"afe-toggle\"><summary><span class=\"afe-sum\">More</span></summary><div class=\"afe-tg-body\"><p>Hidden <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">Linked task</a></p>\n</div></details><div class=\"afe-cols\" data-n=\"1\"><div class=\"afe-col\"><p>Left</p>\n</div><div class=\"afe-col\"><p>Right</p>\n</div></div>","<pre><code class=\"language-js\"><span class=\"afe-tk-kw\">const</span> x = <span class=\"afe-tk-num\">1</span>;\n</code></pre>\n<p><img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a>bad</a></p><p class=\"afe-c-red\">styled</p><p></p>\n","<table class=\"ux-table\"><thead><tr><th>T</th><th>U</th></tr></thead><tbody><tr><td>a<br>b</td><td>c</td></tr></tbody></table><figure class=\"afe-fig\" data-align=\"\" style=\"width:200px\"><img src=\"https://img.test/a.png\" alt=\"w\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><figcaption>w</figcaption></figure>","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <a href=\"#\" class=\"md-link\" data-act=\"nav\" data-route=\"project-nope\">Gone project</a></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled>open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked disabled>done item</li></ul><p>[ ] loose box</p>","",""], "notes Markdown, marked + DOMPurify");
    same(await mdDrawer(p, id), "<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div>\n<div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-imath\" data-tex=\"a+b\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-date\">📅 Fri, Nov 20</span></p>\n", "drawer preview");
  }, { libs: true });

  await T("XO-27", async (p, ok, same) => {
    await p.ev(() => {
      S.settings.contexts = ["home", "work/desk"]; S.settings.tagColors = { colour: "#f00" };
      createTask({ title: "a", status: "next", tags: ["old", "new"], contexts: ["home/garden", "errands"] }); createTask({ title: "b", status: "next", tags: ["keep"], contexts: ["work/desk/left"] });
      S.settings.tagDropped = { old: true, "@home": true, "@work/desk": true }; saveSettings();
    });
    same(await p.ev(() => [allTags(), allTags({ withDropped: true }), allContexts(), allContexts({ withDropped: true })]), [["colour","keep","new"],["colour","keep","new","old"],["errands","work"],["errands","home","home/garden","work","work/desk","work/desk/left"]], "tags and contexts with dropped items");
    await p.ev(() => {
      S.settings.areas = [{ id: "A", name: "Top" }, { id: "B", name: "Mid", parentId: "A" }, { id: "C", name: "Leaf", parentId: "B" }, { id: "D", name: "Other" }]; saveSettings();
      const pa = createProject({ name: "PA", areaId: "A" }); const pc = createProject({ name: "PC", areaId: "C" });
      createTask({ title: "in A", status: "next", projectId: pa.id }); createTask({ title: "in B", status: "next", areaId: "B" }); createTask({ title: "in C", status: "next", projectId: pc.id }); createTask({ title: "in D", status: "next", areaId: "D" }); createTask({ title: "none", status: "next" });
      go("next");
    });
    const af = f => p.ev(f => { S.ui.areaFilter = f; const r = areaFiltered(all()).map(t => t.title).filter(t => /^in |^none/.test(t)).sort(); return [r.join(","), JSON.stringify(S.ui.areaFilter)]; }, f);
    same(await Promise.all([af({ A: "in" }), af({ B: "out" }), af({ A: "in", C: "out" }), af({}), af({ D: "in" })]), [["in A,in B,in C","{\"A\":\"in\"}"],["in A,in D,none","{\"B\":\"out\"}"],["in A,in B","{\"A\":\"in\",\"C\":\"out\"}"],["in A,in B,in C,in D,none","{}"],["in D","{\"D\":\"in\"}"]], "nested-area filter");
    same(await p.ev(() => { S.ui.areaFilter = { A: "in" }; S.route = "inbox"; const r = areaFiltered(all()).length; S.route = "next"; return r === all().length; }), true, "not applied to the Inbox");
  });

  await T("XO-28", async (p, ok, same) => {
    same(await p.ev(() => { const r = []; S.settings.projectAutoComplete = true; r.push(createProject({ name: "A" }).autoComplete, createProject({ name: "B", autoComplete: false }).autoComplete, createProject().autoComplete, createProject().name); S.settings.projectAutoComplete = false; r.push(createProject({ name: "C" }).autoComplete === undefined); return r; }), [true,false,true,"New project",true], "new projects");
    same(await p.ev(() => {
      S.settings.defaultDueTime = "09:30"; S.settings.defaultStartTime = "07:00"; saveSettings(); const t = createTask({ title: "x", status: "next" }); const r = [];
      updateTask(t.id, { due: "2026-11-20" }); r.push(S.tasks[t.id].due); updateTask(t.id, { due: "2026-11-20" }); r.push(S.tasks[t.id].due);
      updateTask(t.id, { start: "2026-11-19", due: "2026-11-21T10:00" }); r.push(S.tasks[t.id].start, S.tasks[t.id].due);
      updateTask(t.id, { due: "2026-11-22" }, { by: "sync" }); r.push(S.tasks[t.id].due); updateTask(t.id, { due: "2026-11-23" }, { by: "you" }); r.push(S.tasks[t.id].due);
      const u = createTask({ title: "y", status: "next" }); const res = updateTask(u.id, { status: "done", due: "2026-11-24" }); r.push(S.tasks[u.id].status, S.tasks[u.id].due || null, typeof res);
      r.push(updateTask("nope", { due: "2026-11-20" })); return r;
    }), ["2026-11-20T09:30","2026-11-20","2026-11-19T07:00","2026-11-21T10:00","2026-11-22","2026-11-23T09:30","done","2026-11-24T09:30","object",null], "default times on task patches");
  });

  await browser.close();
  if (fails.length) { console.log(`\nextension-order smoke: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`extension-order smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
