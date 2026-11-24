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
     XO-07 keyboard help (HELP_SECTIONS): the added sections in order, standard and Emacs presets */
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
    same(await p.ev(() => PAL_EXTRA.map(x => (x.w7d ? "w7d:" : x.w10u ? "w10u:" : x.w11s ? "w11s:" : x.zk ? "zk:" : "") + x.group)), ["Commands","Help","zk:Commands","zk:Commands","zk:Commands","zk:Commands","Commands","Commands","Commands","Commands","Create","Create","Create","Create","Navigate","Navigate","Navigate","Navigate","Navigate","Navigate","Contextual","Contextual","Contextual","Contextual","Commands","Create","Navigate","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Commands","Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w10u:Navigate","w7d:Commands","w11s:Navigate","w11s:Navigate"], "PAL_EXTRA in order");
  });

  await T("XO-07", async (p, ok, same) => {
    const sig = () => p.ev(() => { const m = document.querySelector("#modalWrap .modal") || document.querySelector("#modalWrap"); return [...m.querySelectorAll("h2, h3, .help-grid, .w7u-tourbtn, .row-btns, .w6u-help")].map(x => x.tagName + "." + String(x.className).split(" ").join(".") + (x.classList.contains("help-grid") ? "#" + x.children.length + (x.querySelector(".w6u-help") ? "+w6u" : "") : "")); });
    await p.ev(() => { S.settings.keyMap = { search: "Alt+s" }; helpModal(); }); await p.wait();
    same(await sig(), ["H2.","DIV.w7u-tourbtn","DIV.help-grid#25+w6u","DIV.w6u-help","DIV.w6u-help","DIV.w6u-help","H3.help-h","DIV.help-grid#23","H3.help-h.ux-khelp","DIV.help-grid.ux-khelp#1","DIV.row-btns"], "standard preset help sheet");
    await p.ev(() => { closeModal(); S.settings.keyPreset = "emacs"; helpModal(); }); await p.wait();
    same(await sig(), ["H2.","DIV.w7u-tourbtn","DIV.help-grid#18+w6u","DIV.w6u-help","DIV.w6u-help","DIV.w6u-help","H3.help-h","DIV.help-grid#23","H3.help-h.ux-khelp","DIV.help-grid.ux-khelp#1","DIV.row-btns"], "Emacs preset help sheet");
  });

  await browser.close();
  if (fails.length) { console.log(`\nextension-order smoke: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`extension-order smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
