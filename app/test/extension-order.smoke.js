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
           patches (Pipes "task:patch")
   Batch 4 (recorded on integ-v71 before converting):
     XO-29 parsed quick-add texts (QA_LAYERS, Pipes "quickadd:chips"): Todoist #Inbox / sections, estimates off, token
           switches, kept-literal ranges, new projects, spent time
     XO-30 fields from a parse (Pipes "quickadd:fields"); the highlight overlay and parseFull below the outer layers
     XO-31 submitting the quick-add box (Hooks "quickadd:submit" / "quickadd:submitted"): bar extras, literal reset, two
           lines, the add bar's fields, search mode, an empty box
     XO-32 the capture sheet (Hooks "capture:open" / "capture:opened") and dictation targets (DICTATION_TARGETS)
     XO-33 search queries (SEARCH_DIALECTS): the query language, the Vikunja / Trellis / Mindwtr dialects, errors
     XO-34 calendar events (Pipes "cal:events" / "px:events", "cal:cap"): hidden calendars, feed colours and areas, feeds
           hidden from Today and Upcoming, capacity chips
     XO-35 Google events normalised (Pipes "gcal:raw"); events copied to tasks (Hooks "event:toTask", the Make task button)
     XO-36 calendar items in each task's time zone (Pipes "cal:items"); lunar labels (Pipes "lunar:label")
     XO-37 reminder times (Pipes "reminders:claim" / "reminders:times"): date-only, task zones, off, sandbox, an
           isolated workspace; checkReminders firing
   Batch 5 (recorded on integ-v72 before converting):
     XO-38 time tracking from other files (Hooks "tracking:start" / "tracking:after"): presence taken over, live push,
           a stop request from another device, tracking off, a deleted task, a focus session; toggles inside
           js/tasks/time-tracking.js stay plain (they never went through the window functions)
     XO-39 Pomodoro finish (Hooks "pomo:finish" / "pomo:finished"): auto break off, auto work, overtime, flowtime,
           countdown, the Done button, focus records
     XO-40 attachment sources (ATTACHMENT_STORES): inline, linked, asset store, large local, Dropbox and sync-server files,
           with and without the server; new files: small, large, mixed, project, over the cap, uploadFiles with and
           without the asset store (renders, toasts, uploads in order; promises)
     XO-41 completeTask (Hooks "task:beforeComplete", "task:complete" / "task:completed"): uncompletable tasks, in-place
           repeats, subtasks first through the chain below it, Jira write-back, a copy whose successor exists (and its
           undo), nested and re-entrant completions, auto-completed parents and projects, return values, throwing guards
     XO-42 completeProject repeats (Hooks "project:complete" / "project:completed"), reopenTask write-back
           ("task:reopened"), trashTask confirm on delete keys ("task:beforeTrash")
     XO-43 drops on sidebar lists (DROP_TARGETS), next-action prompt skips (NEXT_ACTION_SKIP), URL actions (URL_ACTIONS)
   Batch 6 (recorded on integ-v73 before converting):
     XO-44 openModal decorations in DOM order (project form: single-action list before complete-with-last-action; area
           tags and workspace move; Calendar added to the views list; the filter builder), plain and odd calls, the
           reflection card
     XO-45 go(): selection, select mode and focus dropped in order on a route change (the default project view picked
           first), the trash, hash routes and a nested go; save-failure toasts become the banner (and a throwing banner
           shows no toast); settings saves re-send the push preferences after the write
     XO-46 the plug-in frame's boot code (every file's part, in order) and the issue-source labels in the Add source list
     XO-47 saveTask: comment mentions and Plane states set before the write, auto sync and calendar sync timers after it
           (and not for a throwing save), completion in a Plane project, debounced saves
     XO-48 render / renderBody deferred inside wsAllScope (the w5b render hook still runs), withoutRender, the sandbox
           banner; applySnapshot: plain, sandbox (nothing applied), null, shared with an isolated workspace, inside the
           isolated workspace (its records, areas and own settings), and a write after it
     XO-49b guards that throw (workspace isolation) leave the call, nothing applied; a toast no longer runs a save check
           (save failures come as the "save:failed" event), so a throwing translation does not stop it
     XO-49 the sandbox: the storage backend swapped, syncNow refused (live push sees the refusal), no recovery snapshot by any
           path (recoverySnapshot, recoverySnapshots.take, the TaskNotes export, Take a snapshot now: a toast instead),
           no reminder or digest by any path (checkReminders, visibilitychange, the start-up timer in js/core/main.js)
   Batch 7 (recorded on integ-v74 before converting):
     XO-50 render passes (js/core/render-perf.js): the pass and its memos around every hook of render, renderBody,
           renderSide and renderDrawer; counts and all() memoised within a pass and dropped by every task writer (also
           inside a pass and a workspace scope); nested passes; return values; throwing writers and renders
     XO-51 windowed lists: light rows past the budget, rowHTML outside a body, the open row kept full, withoutRender
           (no guard asked), kbMove onto a light row, the sidebar, hydrateAll
     XO-52 notes Markdown through the final passes (sanitiser, then client hardening) for hostile HTML and Markdown,
           byte for byte, with the fallback renderer; throwing passes fail closed, nested renders, no TrellisSafe
     XO-53 the same with marked + DOMPurify (served from app/vendor when it is there)
     XO-54 redaction: toasts (before every "toast:show" listener), the debug log by name and window.dlog, a throwing
           message, console errors; since the redaction was widened, also the file's own entries (window errors and
           unhandled rejections) and js/views/view-options.js's copy
   Leftover wrappers (recorded before they became Layers, CONTRACT.md section 5):
     XO-55 quickAdd: the default project, the add bar's fields, note and position, default estimates and notes template
     XO-56 render passes: Engine.laterMap once per pass; the slip-box index reused within a task, dropped by page and
           slip-box writes
     XO-57 SP.behindRoll per repeat mode, skipped repeat dates, single-action lists never stalled
     XO-58 the project form: repeat, complete with the last action and single-action list, in order
     XO-59 Add above / below next to the reference task
     XO-60 Focus: the companion card
     XO-61 duplicate a project with sub-projects, alert notes, note-list route meta, the planner's view filters */
"use strict";
const { browserType: chromium, buildSkip } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const PRINT = !!process.env.PRINT;
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const VENDOR = n => path.join(path.resolve(__dirname, ".."), "vendor", n);
const T = async (id, fn, opt = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  if (buildSkip(id)) return; // against a build (TRELLIS_APP_DIR): checks only the plain page can pass
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const same = (got, want, m) => { if (PRINT) { console.log("@@" + id + "|" + m + "|" + JSON.stringify(got)); return; } ok(JSON.stringify(got) === JSON.stringify(want), m + (JSON.stringify(got) === JSON.stringify(want) ? "" : "\n    got:  " + JSON.stringify(got) + "\n    want: " + JSON.stringify(want))); };
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  // a build (TRELLIS_APP_DIR) also ships marked and DOMPurify in vendor/: blocked like the CDN, so the page renders Markdown
  // as the pins were recorded (the fallback renderer, or the libraries a check serves itself with opt.libs)
  if (!opt.libs) await p.route("**/vendor/{marked,purify}.min.js", r => r.abort());
  if (opt.libs) for (const [re, f] of [[/cdnjs\.cloudflare\.com\/ajax\/libs\/marked\//, "marked.min.js"], [/cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\//, "purify.min.js"]]) await p.route(re, r => !require("fs").existsSync(VENDOR(f)) ? r.abort() : r.fulfill({ status: 200, contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: require("fs").readFileSync(VENDOR(f)) }));
  await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
  await p.goto(APP + "#inbox"); await ready(p);
  await p.evaluate(() => Lazy.load("ai")); // the "ai" Lazy group (js/ai/, idle-loaded; the fake clock holds idle callbacks): AI on as before
  p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms);
  await p.ev(() => Lazy.load("a11y")); // dialog names (aria-labelledby) are in the pins; the group loads when idle, which raced the first dialog (XO-69)
  await p.ev(() => Lazy.load("plugins")); // the plug-in files were start-up scripts when these pins were recorded (Lazy group "plugins" since d-plugins)
  // wave R moved these from start-up into idle-loaded groups (the fake clock holds idle callbacks); the pins were recorded with them loaded
  await p.ev(() => Promise.all(["settingspage", "zkview", "editor", "planepages", "gantt", "sppages", "ttpages", "spvpages", "pnpages", "vwpages", "trackers", "agendas"].filter(g => Lazy.list().some(x => x.id === g)).map(g => Lazy.load(g))));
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
    await p.ev(() => Lazy.load("timetracking")); // the Settings section is drawn by js/tasks/time-tracking-ui.js (idle-loaded)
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
    // "Starter space (AI)": js/ai/chat.js (AI builder), registered at chat.js's slot
    same(await p.ev(() => { const q = document.getElementById("pl-pal-q"); q.value = "theme"; return Plane.palAll().filter(x => ["Commands", "Navigate", "Help", "Create"].includes(x.group)).map(x => x.group + ":" + x.label); }).then(l => l.slice(l.indexOf("Commands:Lock now"))), ["Commands:Lock now","Help:Quick tour","Create:Starter space (AI)","Commands:Today's note","Commands:Daily notes: pick a day","Commands:New page from a template","Create:New object type","Create:New object…","Create:New Page","Create:New query (set)","Navigate:Library: all objects","Navigate:Library: types","Navigate:Library: properties","Navigate:Library: files","Navigate:Graph of all objects","Navigate:Today's date page","Create:New whiteboard","Navigate:Whiteboards","Commands:Undo history","Navigate:Filter contexts","Navigate:Theme","Navigate:Colour theme","Navigate:Font and theme file","Navigate:Export theme (JSON)","Navigate:Import theme…","Navigate:Customise theme","Commands:Say hello","Navigate:Weeds","Navigate:Bibliography"], "palette entries from PAL_EXTRA");
    same(await p.ev(() => PAL_EXTRA.map(x => (x.w7d ? "w7d:" : x.w10u ? "w10u:" : x.w11s ? "w11s:" : x.zk ? "zk:" : "") + x.group).filter((x, i, a) => x !== a[i - 1])), ["Commands","Help","zk:Commands","Create","Commands","Create","Navigate","Contextual","Commands","Create","Navigate","Commands","Navigate","w10u:Navigate","w7d:Commands","w11s:Navigate"], "PAL_EXTRA in order (runs collapsed: how many settings-search entries there are depends on lazily loaded sections)");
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
    // "Add to agenda…" (js/review/agendas.js, the agendas group) was added after these were recorded; not on a deleted task
    same(await items(ids.a), "<hr>ol-indent=Make subtask of previousfx-add-above=Add task abovefx-add-below=Add task belowvx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do itagd-pick=Add to agenda…", "menu of a task in the list");
    same(await items(ids.b), "<hr>ol-indent=Make subtask of previousol-skip=Skip this occurrenceol-pause data-v=\"1\"=Pause repeatol-detach=Detach this occurrencevx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do itagd-pick=Add to agenda…", "menu of a repeating task");
    same(await items(ids.c), "<hr>ol-indent=Make subtask of previousvx-pin=Pin to topvx-note=Convert to note<hr>w7d-plg data-v=\"xo|c1\"=Do itagd-pick=Add to agenda…", "menu of a task not on screen");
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
    same(await bar(), "bar:bulkbar b:2 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived bulk-project o: o:__none o:<id1> o:area:ar1 o:sd:new o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear", "two selected in Next");
    await p.ev(() => { go("history"); S.sel.add(Object.values(S.tasks)[0].id); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:1 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived o:done bulk-project o: o:__none o:<id1> o:area:ar1 o:sd:new o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear", "History");
    await p.ev(() => { go("next"); S.sel.clear(); W9U.setSelectMode(true); renderBulkBar(); });
    same(await bar(), "bar:bulkbar w9u-selbar b:Click tasks to select them w9u-sel-all w9u-select", "select mode, nothing selected");
    await p.ev(() => { S.sel.add(Object.values(S.tasks)[1].id); renderBulkBar(); });
    same(await bar(), "bar:bulkbar b:1 selected bulk-status o: o:inbox o:next o:waiting o:someday o:reference o:archived bulk-project o: o:__none o:<id1> o:area:ar1 o:sd:new o:__newproj o:__newarea bulk-tag bulk-ctx bulk-dates w13b-est plv-b-state plv-b-prio plv-b-asg plv-b-parent plv-b-archive bulk-done bulk-export bulk-trash bulk-clear w9u-sel-all w9u-select", "select mode, one selected");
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
    same(await p.ev(() => { const ph = document.querySelectorAll("#viewBody .w11p-ph"); const full = document.querySelectorAll("#viewBody .row:not(.w11p-ph)"); const last = full[full.length - 1]; return [ph.length > 0, full.length, xoN(last.querySelector(".row-title").innerHTML), xoN(([...ph].find(x => /\*\*/.test(x.textContent)) || {}).outerHTML)]; }), [true,150,"<span class=\"w6u-md\">Item 147 <strong>big</strong></span>","<div class=\"row w11p-ph\" data-act=\"open\" data-id=\"<id4>\" aria-busy=\"true\" role=\"listitem\" aria-level=\"1\" aria-posinset=\"152\" aria-setsize=\"202\"><span class=\"w11p-ph-c\" aria-hidden=\"true\"></span><div class=\"row-main\"><div class=\"row-title\">Item 149 **big**</div></div></div>"], "windowed list");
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
    await p.ev(() => Lazy.load("pnpages")); // forecastData is js/tasks/planning-pages.js's (the "pnpages" Lazy group) since it left start-up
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
    await p.ev(() => Lazy.load("calendar")); // calTitle and the toolbar: the calendar page (the "calendar" Lazy group, idle-loaded)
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
    same(await mdOut(p), ["fallback","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <span class=\"md-link gone\" title=\"This project no longer exists\">Gone project</span></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled=\"\" aria-readonly=\"true\">open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked=\"\" disabled=\"\" aria-readonly=\"true\">done item</li></ul><p><input type=\"checkbox\" class=\"md-task\" disabled=\"\" aria-label=\"Not done\"> loose box</p>","<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div>","<img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"pic\" loading=\"lazy\" referrerpolicy=\"no-referrer\"><p><span class=\"w6u-img-missing\">missing</span> and <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a> and <span class=\"md-link gone afp-mention gone\">Lost</span></p>","<div class=\"afe-callout\" data-kind=\"note\"><span class=\"afe-co-ic\">💡</span><div class=\"afe-co-body\"><p>Heads up<br>inside <strong>callout</strong> with <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></p></div></div><p>After</p>","<div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-atom afe-imath\" contenteditable=\"false\" data-md=\"$a+b$\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-atom afe-date\" contenteditable=\"false\" data-md=\"@date(2026-11-20)\" data-date=\"2026-11-20\">📅 Fri, Nov 20</span></p>","<details class=\"afe-toggle\"><summary><span class=\"afe-sum\">More</span></summary><div class=\"afe-tg-body\"><p>Hidden <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">Linked task</a></p></div></details><div class=\"afe-cols\" data-n=\"1\"><div class=\"afe-col\"><p>Left</p></div><div class=\"afe-col\"><p>Right</p></div></div>","<div class=\"afe-code\" data-lang=\"js\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">js</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-javascript\"><span class=\"afe-tk-kw\">const</span> x = <span class=\"afe-tk-num\">1</span>;</code></pre></div><p>&lt;img src=x onerror=alert(1)&gt;&lt;a href=\"javascript:alert(2)\"&gt;bad&lt;/a&gt;&lt;style&gt;p{}&lt;/style&gt;&lt;p style=\"position:fixed\" class=\"afe-c-red bogus\"&gt;styled&lt;/p&gt;</p>","<table class=\"ux-table\"><thead><tr><th>T</th><th>U</th></tr></thead><tbody><tr><td>a<br>b</td><td>c</td></tr></tbody></table><figure class=\"afe-fig\" data-align=\"\" style=\"width:200px\"><img src=\"https://img.test/a.png\" alt=\"w\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><figcaption>w</figcaption></figure>","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <a href=\"#\" class=\"md-link\" data-act=\"nav\" data-route=\"project-nope\">Gone project</a></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled>open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked disabled>done item</li></ul><p>[ ] loose box</p>","",""], "notes Markdown, fallback renderer");
    same(await mdDrawer(p, id), "<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div><div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-atom afe-imath\" contenteditable=\"false\" data-md=\"$a+b$\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-atom afe-date\" contenteditable=\"false\" data-md=\"@date(2026-11-20)\" data-date=\"2026-11-20\">📅 Fri, Nov 20</span></p>", "drawer preview");
  });

  await T("XO-26", async (p, ok, same) => {
    if (!require("fs").existsSync(VENDOR("marked.min.js"))) { console.log("  skip - XO-26: no app/vendor"); return; }
    await norm(p); const id = await mdSeed(p); await p.wait();
    same(await mdOut(p), ["libs","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <span class=\"md-link gone\" title=\"This project no longer exists\">Gone project</span></p>\n<ul>\n<li><input disabled=\"\" type=\"checkbox\" aria-readonly=\"true\"> open item</li>\n<li><input checked=\"\" disabled=\"\" type=\"checkbox\" aria-readonly=\"true\"> done item<br><input type=\"checkbox\" class=\"md-task\" disabled=\"\" aria-label=\"Not done\"> loose box</li>\n</ul>\n","<div class=\"w6u-tblwrap\"><table class=\"w6u-tbl\"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td><img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"img\" loading=\"lazy\" referrerpolicy=\"no-referrer\"></td><td><a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></td></tr></tbody></table></div>\n","<img class=\"w6u-nimg\" src=\"data:image/png;base64,iVBORw0KGgo=\" alt=\"pic\" loading=\"lazy\" referrerpolicy=\"no-referrer\">\n<p><span class=\"w6u-img-missing\">missing</span> and <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a> and <span class=\"md-link gone afp-mention gone\">Lost</span></p>\n","<div class=\"afe-callout\" data-kind=\"note\"><span class=\"afe-co-ic\">💡</span><div class=\"afe-co-body\"><p>Heads up<br>inside <strong>callout</strong> with <a href=\"#\" class=\"md-link afp-mention\" data-act=\"nav\" data-route=\"page-<id2>\">Real page</a></p>\n</div></div><p>After</p>\n","<div class=\"afe-code\" data-lang=\"mermaid\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">mermaid</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code class=\"language-mermaid\">graph TD; A--&gt;B</code></pre><div class=\"afe-mermaid\" data-src=\"graph TD; A--&gt;B\"></div></div><div class=\"afe-math\" data-tex=\"x^2\"><math display=\"block\"><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow></math></div><p>Inline <span class=\"afe-imath\" data-tex=\"a+b\"><math><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow></math></span> and <mark>mark</mark> and <span class=\"afe-date\">📅 Fri, Nov 20</span></p>\n","<details class=\"afe-toggle\"><summary><span class=\"afe-sum\">More</span></summary><div class=\"afe-tg-body\"><p>Hidden <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">Linked task</a></p>\n</div></details><div class=\"afe-cols\" data-n=\"1\"><div class=\"afe-col\"><p>Left</p>\n</div><div class=\"afe-col\"><p>Right</p>\n</div></div>","<pre><code class=\"language-js\"><span class=\"afe-tk-kw\">const</span> x = <span class=\"afe-tk-num\">1</span>;\n</code></pre>\n<p><img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a>bad</a></p><p class=\"afe-c-red\">styled</p><p></p>\n","<table class=\"ux-table\"><thead><tr><th>T</th><th>U</th></tr></thead><tbody><tr><td>a<br>b</td><td>c</td></tr></tbody></table><figure class=\"afe-fig\" data-align=\"\" style=\"width:200px\"><img src=\"https://img.test/a.png\" alt=\"w\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><figcaption>w</figcaption></figure>","<p>Intro with <strong>bold</strong>, a <a href=\"https://x.test\" target=\"_blank\" rel=\"noopener noreferrer\">link</a> and <a href=\"#\" class=\"md-link\" data-act=\"open\" data-id=\"<id1>\">the task</a> and <a href=\"#\" class=\"md-link\" data-act=\"nav\" data-route=\"project-nope\">Gone project</a></p><ul><li class=\"ux-task\"><input type=\"checkbox\" disabled>open item</li><li class=\"ux-task\"><input type=\"checkbox\" checked disabled>done item</li></ul><p>[ ] loose box</p>","",""], "notes Markdown, marked + DOMPurify");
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

  /* ---------- batch 4 (recorded on integ-v71 before converting) ---------- */
  const qaSig = p => p.ev(() => {
    window.xoQ = txt => { const p = parseQuick(txt); const o = {}; ["title", "projectId", "sectionId", "status", "estimate", "due", "start", "planned", "priority", "newProjectName", "notes", "timeSpentToday"].forEach(k => { if (p[k] !== undefined && p[k] !== null) o[k] = p[k]; }); if ((p.tags || []).length) o.tags = p.tags; if ((p.contexts || []).length) o.contexts = p.contexts; o.chips = (p.chips || []).map(c => c.kind + ":" + c.label); if ((p.warnings || []).length) o.warn = p.warnings; o.prev = previewChips(p); return xoN(JSON.stringify(o)); };
  });
  await T("XO-29", async (p, ok, same) => {
    await norm(p); await qaSig(p);
    same(await p.ev(() => {
      createProject({ name: "Garden" }); S.settings.inboxSections = [{ id: "s1", name: "Errands" }, { id: "s2", name: "Errands later" }]; saveSettings(); const r = [];
      const run = (mode, txts) => { S.settings.quickAddMode = mode; txts.forEach(x => r.push(mode + "|" + x + " => " + xoQ(x))); };
      run("todoist", ["Buy milk #Inbox /Errands p1 tomorrow", "Buy #inbox /Errands later", "Call #Garden today", "#Inbox", "* Header line #Inbox"]);
      run("mindwtr", ["Write report /estimate:30m @desk #paper", "Plant +Garden tomorrow", "Start +New_Thing", "Nothing special"]);
      run("trellis", ["Read ~30m #Garden p2", "Quick ~1h"]);
      run("superprod", ["Fix 1h/2h +Garden", "Tidy 30m"]);
      S.settings.estimates = false; run("mindwtr", ["Write report /estimate:30m @desk"]); run("trellis", ["Read ~30m #Garden", "~45m only"]); run("todoist", ["Draft for 30 min #Inbox"]); delete S.settings.estimates;
      S.settings.qaTokens = { date: false }; run("mindwtr", ["Call Sam tomorrow @phone #x", "Due {fri} /due:tomorrow"]);
      S.settings.qaTokens = { tag: false, project: false }; run("mindwtr", ["Plant #seeds +Garden @yard"]); run("todoist", ["Weed @label #Inbox /Errands"]);
      S.settings.estimates = false; S.settings.qaTokens = { context: false }; run("trellis", ["Read ~30m @home #Garden tomorrow"]); delete S.settings.estimates; S.settings.qaTokens = {};
      // keep-literal ranges on the composers (click to keep a word as text)
      S.settings.quickAddMode = "mindwtr"; const qa = document.getElementById("qa"); qa.value = "Call tomorrow @phone"; UX.toggleLiteral("qa", 5, 13);
      r.push("lit|" + xoQ("Call tomorrow @phone")); qa.value = "  Call tomorrow @phone  "; r.push("lit trimmed|" + xoQ("Call tomorrow @phone")); qa.value = "";
      return r;
    }), ["todoist|Buy milk #Inbox /Errands p1 tomorrow => {\"title\":\"Buy milk\",\"sectionId\":\"s1\",\"status\":\"inbox\",\"planned\":\"2026-11-18\",\"priority\":4,\"chips\":[\"planned:Planned Tomorrow\",\"priority:Urgent\",\"project:Inbox / Errands\"],\"prev\":\"<span class=\\\"chip\\\">Planned Tomorrow</span><span class=\\\"chip\\\">Urgent</span><span class=\\\"chip\\\">Inbox / Errands</span>\"}","todoist|Buy #inbox /Errands later => {\"title\":\"Buy\",\"sectionId\":\"s2\",\"status\":\"inbox\",\"chips\":[\"project:Inbox / Errands later\"],\"prev\":\"<span class=\\\"chip\\\">Inbox / Errands later</span>\"}","todoist|Call #Garden today => {\"title\":\"Call\",\"projectId\":\"<id1>\",\"planned\":\"2026-11-17\",\"chips\":[\"project:Garden\",\"planned:Planned Today\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span><span class=\\\"chip\\\">Planned Today</span>\"}","todoist|#Inbox => {\"title\":\"\",\"status\":\"inbox\",\"chips\":[\"project:Inbox\"],\"prev\":\"<span class=\\\"chip\\\">Inbox</span>\"}","todoist|* Header line #Inbox => {\"title\":\"* Header line\",\"status\":\"inbox\",\"chips\":[\"project:Inbox\"],\"prev\":\"<span class=\\\"chip\\\">Inbox</span>\"}","mindwtr|Write report /estimate:30m @desk #paper => {\"title\":\"Write report\",\"estimate\":30,\"tags\":[\"paper\"],\"contexts\":[\"desk\"],\"chips\":[\"context:@desk\",\"tag:#paper\",\"estimate:30 min\"],\"prev\":\"<span class=\\\"chip\\\">@desk</span><span class=\\\"chip\\\">#paper</span><span class=\\\"chip\\\">30 min</span>\"}","mindwtr|Plant +Garden tomorrow => {\"title\":\"Plant\",\"projectId\":\"<id1>\",\"due\":\"2026-11-18\",\"chips\":[\"project:Garden\",\"due:Tomorrow\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span><span class=\\\"chip\\\">Tomorrow</span>\"}","mindwtr|Start +New_Thing => {\"title\":\"Start\",\"newProjectName\":\"New_Thing\",\"chips\":[\"project:New_Thing (new project)\"],\"prev\":\"<span class=\\\"chip\\\">New_Thing (new project)</span>\"}","mindwtr|Nothing special => {\"title\":\"Nothing special\",\"chips\":[],\"prev\":\"\"}","trellis|Read ~30m #Garden p2 => {\"title\":\"Read\",\"projectId\":\"<id1>\",\"estimate\":30,\"priority\":3,\"chips\":[\"project:Garden\",\"priority:High\",\"estimate:30 min\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span><span class=\\\"chip\\\">High</span><span class=\\\"chip\\\">30 min</span>\"}","trellis|Quick ~1h => {\"title\":\"Quick\",\"estimate\":60,\"chips\":[\"estimate:1h\"],\"prev\":\"<span class=\\\"chip\\\">1h</span>\"}","superprod|Fix 1h/2h +Garden => {\"title\":\"Fix\",\"projectId\":\"<id1>\",\"estimate\":120,\"timeSpentToday\":60,\"chips\":[\"project:Garden\",\"estimate:2h\",\"spent:Spent today 1h\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span><span class=\\\"chip\\\">2h</span><span class=\\\"chip\\\">Spent today 1h</span>\"}","superprod|Tidy 30m => {\"title\":\"Tidy\",\"estimate\":30,\"chips\":[\"estimate:30 min\"],\"prev\":\"<span class=\\\"chip\\\">30 min</span>\"}","mindwtr|Write report /estimate:30m @desk => {\"title\":\"Write report /estimate:30m\",\"contexts\":[\"desk\"],\"chips\":[\"context:@desk\"],\"prev\":\"<span class=\\\"chip\\\">@desk</span>\"}","trellis|Read ~30m #Garden => {\"title\":\"Read ~30m\",\"projectId\":\"<id1>\",\"chips\":[\"project:Garden\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span>\"}","trellis|~45m only => {\"title\":\"~45m only\",\"chips\":[],\"prev\":\"\"}","todoist|Draft for 30 min #Inbox => {\"title\":\"Draft\",\"status\":\"inbox\",\"chips\":[\"project:Inbox\"],\"prev\":\"<span class=\\\"chip\\\">Inbox</span>\"}","mindwtr|Call Sam tomorrow @phone #x => {\"title\":\"Call Sam tomorrow\",\"tags\":[\"x\"],\"contexts\":[\"phone\"],\"chips\":[\"context:@phone\",\"tag:#x\"],\"prev\":\"<span class=\\\"chip\\\">@phone</span><span class=\\\"chip\\\">#x</span>\"}","mindwtr|Due {fri} /due:tomorrow => {\"title\":\"Due /due:tomorrow\",\"due\":\"2026-11-20\",\"chips\":[\"due:Deadline Friday\"],\"prev\":\"<span class=\\\"chip\\\">Deadline Friday</span>\"}","mindwtr|Plant #seeds +Garden @yard => {\"title\":\"Plant #seeds +Garden\",\"contexts\":[\"yard\"],\"chips\":[\"context:@yard\"],\"prev\":\"<span class=\\\"chip\\\">@yard</span>\"}","todoist|Weed @label #Inbox /Errands => {\"title\":\"Weed @label\",\"sectionId\":\"s1\",\"status\":\"inbox\",\"chips\":[\"project:Inbox / Errands\"],\"prev\":\"<span class=\\\"chip\\\">Inbox / Errands</span>\"}","trellis|Read ~30m @home #Garden tomorrow => {\"title\":\"Read ~30m @home\",\"projectId\":\"<id1>\",\"due\":\"2026-11-18\",\"chips\":[\"project:Garden\",\"due:Tomorrow\"],\"prev\":\"<span class=\\\"chip\\\">Garden</span><span class=\\\"chip\\\">Tomorrow</span>\"}","lit|{\"title\":\"Call tomorrow\",\"contexts\":[\"phone\"],\"chips\":[\"context:@phone\"],\"prev\":\"<span class=\\\"chip\\\">@phone</span>\"}","lit trimmed|{\"title\":\"Call\",\"due\":\"2026-11-18\",\"contexts\":[\"phone\"],\"chips\":[\"due:Tomorrow\",\"context:@phone\"],\"prev\":\"<span class=\\\"chip\\\">Tomorrow</span><span class=\\\"chip\\\">@phone</span>\"}"], "parsed quick-add texts");
  });

  await T("XO-30", async (p, ok, same) => {
    await norm(p); await qaSig(p);
    same(await p.ev(() => {
      const r = []; createProject({ name: "Garden" });
      S.settings.defaultStartTime = "07:15"; S.settings.defaultPlannedTime = "13:00"; S.settings.defaultDueTime = "09:30"; saveSettings();
      const show = f => xoN(JSON.stringify(Object.keys(f).sort().reduce((o, k) => { o[k] = k === "reminders" ? f[k].map(x => x.type + ":" + (x.at || x.offsetMin)) : f[k]; return o; }, {})));
      const both = (mode, txt, defaults) => { S.settings.quickAddMode = mode; const p = parseQuick(txt); r.push(mode + "|" + txt + " => " + show(fieldsFromParsed(p, defaults))); };
      both("todoist", "* Header #Inbox", { status: "next" }); both("todoist", "*  Spaced header", {}); both("todoist", "*nospace", {}); both("mindwtr", "* not todoist", {});
      both("superprod", "Fix 1h/2h", { status: "next" }); both("superprod", "Fix 0m/2h", {});
      both("mindwtr", "Plan /start:tomorrow /planned:friday", { tags: ["keep"] }); both("mindwtr", "Plan /start:2026-11-20T10:00", {}); both("trellis", "Due tomorrow #Garden +tag @ctx", { status: "next", contexts: ["here"] });
      r.push("crafted => " + show(fieldsFromParsed({ title: "* x", timeSpentToday: 30, start: "2026-11-19", planned: "2026-11-20", due: "2026-11-21", contexts: [], tags: [] }, {})));
      S.settings.quickAddMode = "todoist"; r.push("crafted todoist => " + show(fieldsFromParsed({ title: "* x", timeSpentToday: 30, start: "2026-11-19T08:00", planned: "2026-11-20" }, { status: "inbox" })));
      // the whole add: a task made by quickAdd
      S.settings.quickAddMode = "todoist"; const t = quickAdd("* Section head #Inbox /Errands", { status: "next" }, { silent: true }); const k = S.tasks[t.id];
      r.push("added => " + xoN([k.title, k.status, k.uncompletable, k.sectionId || "", k.projectId || ""].join("|")));
      return r;
    }), ["todoist|* Header #Inbox => {\"projectId\":null,\"sectionId\":null,\"status\":\"inbox\",\"title\":\"Header\",\"uncompletable\":true}","todoist|*  Spaced header => {\"title\":\"Spaced header\",\"uncompletable\":true}","todoist|*nospace => {\"title\":\"*nospace\"}","mindwtr|* not todoist => {\"title\":\"* not todoist\"}","superprod|Fix 1h/2h => {\"estimate\":120,\"status\":\"next\",\"timeSpent\":60,\"title\":\"Fix\",\"tsd\":{\"2026-11-17\":3600}}","superprod|Fix 0m/2h => {\"estimate\":120,\"title\":\"Fix\"}","mindwtr|Plan /start:tomorrow /planned:friday => {\"planned\":\"2026-11-20T13:00\",\"start\":\"2026-11-18T07:15\",\"tags\":[\"keep\"],\"title\":\"Plan\"}","mindwtr|Plan /start:2026-11-20T10:00 => {\"start\":\"2026-11-20T10:00\",\"title\":\"Plan\"}","trellis|Due tomorrow #Garden +tag @ctx => {\"contexts\":[\"here\",\"ctx\"],\"due\":\"2026-11-18T09:30\",\"projectId\":\"<id1>\",\"status\":\"next\",\"tags\":[\"tag\"],\"title\":\"\"}","crafted => {\"due\":\"2026-11-21\",\"planned\":\"2026-11-20T13:00\",\"start\":\"2026-11-19T07:15\",\"timeSpent\":30,\"title\":\"* x\",\"tsd\":{\"2026-11-17\":1800}}","crafted todoist => {\"planned\":\"2026-11-20T13:00\",\"start\":\"2026-11-19T08:00\",\"status\":\"inbox\",\"timeSpent\":30,\"title\":\"x\",\"tsd\":{\"2026-11-17\":1800},\"uncompletable\":true}","added => Section head /Errands|inbox|true||"], "fields from parsed quick add");
    // the composer's highlight overlay parses below the outer layers (no Todoist #Inbox handling there)
    await p.ev(() => { go("inbox"); render(); });
    await p.wait();
    same(await p.ev(() => {
      const r = []; const qa = document.getElementById("qa");
      [["todoist", {}, "Buy milk #Inbox /Errands p1 tomorrow"], ["todoist", { priority: false }, "Buy milk #Inbox p1 tomorrow"], ["mindwtr", { date: false }, "Call Sam tomorrow @phone"], ["trellis", {}, "Read ~30m #Garden"]].forEach(([mode, tok, v]) => {
        S.settings.quickAddMode = mode; S.settings.qaTokens = tok; S.settings.estimates = mode === "trellis" ? false : undefined; qa.value = v; UX.renderHL(qa);
        const ov = qa.parentElement.querySelector(".ux-hl"); const f = UX.parseFull(v);
        r.push(mode + "|" + v + " => " + xoN((ov ? ov.innerHTML : "no overlay") + " | " + JSON.stringify({ t: f.p.title, auto: f.auto, g: UX.tokenGroups(v, f.p, f.ranges).map(g => g.kind + ":" + g.text) })));
      });
      qa.value = ""; S.settings.qaTokens = {}; delete S.settings.estimates; return r;
    }), ["todoist|Buy milk #Inbox /Errands p1 tomorrow => Buy milk <mark class=\"qa-hl ux-k-project\" data-s=\"9\" data-e=\"15\" data-kind=\"project\">#Inbox</mark> /Errands <mark class=\"qa-hl ux-k-priority\" data-s=\"25\" data-e=\"27\" data-kind=\"priority\">p1</mark> <mark class=\"qa-hl ux-k-date\" data-s=\"28\" data-e=\"36\" data-kind=\"date\">tomorrow</mark>​ | {\"t\":\"Buy milk /Errands\",\"auto\":[],\"g\":[\"project:#Inbox\",\"priority:p1\",\"date:tomorrow\"]}","todoist|Buy milk #Inbox p1 tomorrow => Buy milk <mark class=\"qa-hl ux-k-project\" data-s=\"9\" data-e=\"15\" data-kind=\"project\">#Inbox</mark> p1 <mark class=\"qa-hl ux-k-date\" data-s=\"19\" data-e=\"27\" data-kind=\"date\">tomorrow</mark>​ | {\"t\":\"Buy milk p1\",\"auto\":[[16,18]],\"g\":[\"project:#Inbox\",\"date:tomorrow\"]}","mindwtr|Call Sam tomorrow @phone => Call Sam tomorrow <mark class=\"qa-hl ux-k-context\" data-s=\"18\" data-e=\"24\" data-kind=\"context\">@phone</mark>​ | {\"t\":\"Call Sam tomorrow\",\"auto\":[[9,17]],\"g\":[\"context:@phone\"]}","trellis|Read ~30m #Garden => Read ~30m <mark class=\"qa-hl ux-k-project\" data-s=\"10\" data-e=\"17\" data-kind=\"project\">#Garden</mark>​ | {\"t\":\"Read ~30m\",\"auto\":[],\"g\":[\"project:#Garden\"]}"], "highlight overlay and parseFull");
  });

  await T("XO-31", async (p, ok, same) => {
    await norm(p); await qaSig(p);
    // creation order: a stable sort on createdAt keeps S.tasks' insertion order for tasks made in the same millisecond (CI
    // once made two lines of one quick add in the same ms, and a title tie-break then swapped them)
    const st = () => p.ev(() => ({ tasks: Object.values(S.tasks).filter(t => !t.deletedAt).sort((a, b) => a.createdAt - b.createdAt).map(t => xoN([t.title, t.status, t.due || "", t.myDay || "", (t.tags || []).join("+"), (t.reminders || []).map(x => x.type + ":" + x.at).join("+"), t.recurrence ? t.recurrence.freq + "/" + t.recurrence.interval : "", t.projectId ? S.projects[t.projectId].name : "", t.estimate || "", t.notes || ""].join("|"))), qa: (document.getElementById("qa") || {}).value, pv: (document.getElementById("qaPreview") || {}).innerHTML, w5u: JSON.stringify(S.ui.w5uQa || {}), spv: JSON.stringify(S.ui.spvQa || {}) }));
    await p.ev(() => { S.settings.quickAddMode = "mindwtr"; saveSettings(); go("inbox"); render(); });
    await p.wait();
    const r = [];
    r.push(await p.ev(() => { const qa = document.getElementById("qa"); qa.value = "Call tomorrow @phone"; UX.toggleLiteral("qa", 5, 13); S.ui.w5uQa = { due: "2026-11-20", rem: "2026-11-19T09:00", rep: "week" }; submitQuickAdd(); return "submitted"; }));
    await p.wait(); r.push(await st());
    r.push(await p.ev(() => { const qa = document.getElementById("qa"); qa.value = "Call tomorrow @phone"; return xoQ("Call tomorrow @phone"); }));
    r.push(await p.ev(() => { const qa = document.getElementById("qa"); qa.value = "Two\nlines"; S.ui.w5uQa = { due: "2026-11-21" }; submitQuickAdd(); return "two"; }));
    await p.wait(); r.push(await st());
    // the add bar (js/tasks/sp-vikunja-extras.js): picked fields, then search mode adds an existing task
    r.push(await p.ev(() => { const qa = document.getElementById("qa"); qa.value = "Grout"; S.ui.spvQa = { fields: { tags: ["bar"], estimate: 20 }, note: false, search: false, sel: 0 }; S.ui.w5uQa = { rep: "day" }; submitQuickAdd(); return "bar"; }));
    await p.wait(); r.push(await st());
    r.push(await p.ev(() => { go("myday"); render(); const qa = document.getElementById("qa"); qa.value = "grout"; S.ui.spvQa = Object.assign({}, S.ui.spvQa, { search: true, sel: 0 }); S.ui.w5uQa = { due: "2026-11-25" }; UX.toggleLiteral("qa", 0, 5); submitQuickAdd(); return "search:" + xoQ("grout"); }));
    await p.wait(); r.push(await st());
    r.push(await p.ev(() => { const qa = document.getElementById("qa"); qa.value = "   "; S.ui.spvQa = { fields: {}, note: false, search: false, sel: 0 }; submitQuickAdd(); return "empty"; }));
    await p.wait(); r.push(await st());
    same(r, ["submitted",{"tasks":["Call tomorrow|inbox|2026-11-20|||abs:2026-11-19T09:00|week/1|||"],"qa":"","pv":"","w5u":"{}","spv":"{\"fields\":{},\"note\":false,\"search\":false,\"sel\":0,\"noteText\":\"\"}"},"{\"title\":\"Call\",\"due\":\"2026-11-18\",\"contexts\":[\"phone\"],\"chips\":[\"due:Tomorrow\",\"context:@phone\"],\"prev\":\"<span class=\\\"chip\\\">Tomorrow</span><span class=\\\"chip\\\">@phone</span>\"}","two",{"tasks":["Call tomorrow|inbox|2026-11-20|||abs:2026-11-19T09:00|week/1|||","Two|inbox|2026-11-21|||||||","lines|inbox|2026-11-21|||||||"],"qa":"","pv":"","w5u":"{}","spv":"{\"fields\":{},\"note\":false,\"search\":false,\"sel\":0,\"noteText\":\"\"}"},"bar",{"tasks":["Call tomorrow|inbox|2026-11-20|||abs:2026-11-19T09:00|week/1|||","Two|inbox|2026-11-21|||||||","lines|inbox|2026-11-21|||||||","Grout|inbox|2026-11-17||bar||day/1||20|"],"qa":"","pv":"","w5u":"{}","spv":"{\"fields\":{},\"note\":false,\"search\":false,\"sel\":0,\"noteText\":\"\"}"},"search:{\"title\":\"grout\",\"chips\":[],\"prev\":\"\"}",{"tasks":["Call tomorrow|inbox|2026-11-20|||abs:2026-11-19T09:00|week/1|||","Two|inbox|2026-11-21|||||||","lines|inbox|2026-11-21|||||||","Grout|next|2026-11-17|2026-11-17|bar||day/1||20|"],"qa":"","pv":"","w5u":"{\"due\":\"2026-11-25\"}","spv":"{\"fields\":{},\"note\":false,\"search\":false,\"sel\":0,\"noteText\":\"\"}"},"empty",{"tasks":["Call tomorrow|inbox|2026-11-20|||abs:2026-11-19T09:00|week/1|||","Two|inbox|2026-11-21|||||||","lines|inbox|2026-11-21|||||||","Grout|next|2026-11-17|2026-11-17|bar||day/1||20|"],"qa":"   ","pv":"","w5u":"{\"due\":\"2026-11-25\"}","spv":"{\"fields\":{},\"note\":false,\"search\":false,\"sel\":0}"}], "quick add submit: extras, literals, add bar, search mode, empty");
  });

  await T("XO-32", async (p, ok, same) => {
    await norm(p); await qaSig(p);
    same(await p.ev(() => {
      const r = []; S.settings.quickAddMode = "mindwtr"; S.settings.templates = [{ id: "tp1", name: "Tpl", kind: "task", title: "From tpl" }]; saveSettings(); createProject({ name: "Garden" });
      const sig = () => { const w = document.getElementById("capSheet"); if (!w) return "none"; return xoN([w.hidden ? "hidden" : "shown", [...w.querySelectorAll("form > *, .tpl-capbtn button")].map(x => x.className || x.tagName).join(","), (document.getElementById("capText") || {}).value, (document.getElementById("capPreview") || {}).innerHTML, (document.getElementById("capDest") || {}).textContent].join(" | ")); };
      openCapture(); r.push(sig()); openCapture("Plant +Garden tomorrow"); r.push(sig());
      const ta = document.getElementById("capText"); ta.value = "Call tomorrow"; UX.toggleLiteral("capText", 5, 13); r.push("lit:" + xoQ("Call tomorrow"));
      closeCapture(); openCapture("Call tomorrow"); r.push(sig()); r.push("reopened:" + xoQ("Call tomorrow"));
      closeCapture(); r.push(sig());
      // dictation targets
      go("inbox"); render(); const t = createTask({ title: "Dictated", status: "next", notes: "" }); S.openId = t.id; S.ui.afaTx = {};
      const qa = document.getElementById("qa"); qa.value = "";
      DICT.target = "qa"; pxDictAppend("  hello"); pxDictAppend(" world"); pxDictAppend(""); r.push("qa:" + qa.value + "|" + document.getElementById("qaPreview").innerHTML);
      DICT.target = "notes"; pxDictAppend("  first"); pxDictAppend(" second"); r.push("notes:" + S.tasks[t.id].notes);
      DICT.target = "afa"; pxDictAppend("  one"); pxDictAppend("two"); pxDictAppend(" three "); pxDictAppend(""); r.push("afa:" + JSON.stringify(S.ui.afaTx[t.id]) + "|" + qa.value + "|" + S.tasks[t.id].notes);
      S.openId = null; pxDictAppend("lost"); r.push("afa closed:" + xoN(JSON.stringify(S.ui.afaTx)));
      DICT.target = "other"; pxDictAppend("nowhere"); DICT.target = null; pxDictAppend("nowhere"); r.push("none:" + qa.value + "|" + S.tasks[t.id].notes);
      return r;
    }), ["shown | cap-top,cap-text,tpl-capbtn,btn sm,cap-dest,qa-preview,cap-help |  |  | Goes to: Inbox","shown | cap-top,cap-text,tpl-capbtn,btn sm,cap-dest,qa-preview,cap-help | Plant +Garden tomorrow | <span class=\"chip\">Garden</span><span class=\"chip\">Tomorrow</span> | Goes to: Garden","lit:{\"title\":\"Call tomorrow\",\"chips\":[],\"prev\":\"\"}","shown | cap-top,cap-text,tpl-capbtn,btn sm,cap-dest,qa-preview,cap-help | Call tomorrow | <span class=\"chip\">Tomorrow</span> | Goes to: Inbox","reopened:{\"title\":\"Call\",\"due\":\"2026-11-18\",\"chips\":[\"due:Tomorrow\"],\"prev\":\"<span class=\\\"chip\\\">Tomorrow</span>\"}","hidden |  |  |  | ","qa:hello world|","notes:first second","afa:\"one two three \"|hello world|first second","afa closed:{\"<id1>\":\"one two three \"}","none:hello world|first second"], "capture window and dictation targets");
  });

  await T("XO-33", async (p, ok, same) => {
    await norm(p);
    same(await p.ev(() => {
      const pj = createProject({ name: "Garden" }); const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      mk("Weed beds", { tags: ["garden"], projectId: pj.id, priority: 3, notes: "spring weeds" }); mk("Buy seeds", { tags: ["shop"], due: "2026-11-17" }); mk("Done thing", { status: "done", completedAt: Date.now() - 3600e3, tags: ["garden"] }); mk("Call Ana", { contexts: ["phone"], assignee: "Ana", notes: "about weeds" }); mk("Regex 42", { notes: "id-42-x" });
      const qs = ["", "   ", "weed", "  weed  ", "#garden", "+garden", "@phone", "in:task weed", "in:note weed", "in:page x", "weed in:task", "garden && done = false", "priority >= 3 || #shop", "!3", "#garden & weed", "#garden | #shop", "/weed/i", "/\\d+/", "title:weed", "status:done", "done", "due:today", "\"Call Ana\"", "-#garden", "not weed", "weed OR seeds", "tag:garden AND NOT done", "(", "/[/", "priority:H", "urgency > 0"];
      return qs.map(q => { let c; try { c = compileSearchQuery(q); } catch (e) { return q + " => throws " + e.message; } const hits = Object.values(S.tasks).filter(t => { try { return c.test(t); } catch (e) { return false; } }).map(t => t.title).sort(); return q + " => " + [c.dialect || "", (c.errors || []).length, hits.join(",")].join(" | "); });
    }), [" => trellis | 0 | Buy seeds,Call Ana,Regex 42,Weed beds","    => trellis | 0 | Buy seeds,Call Ana,Regex 42,Weed beds","weed => trellis | 0 | Call Ana,Weed beds","  weed   => trellis | 0 | Call Ana,Weed beds","#garden => trellis | 0 | Weed beds","+garden => trellis | 0 | Weed beds","@phone => trellis | 0 | Call Ana","in:task weed => trellis | 0 | Call Ana,Weed beds","in:note weed => w11s | 0 | ","in:page x => w11s | 0 | ","weed in:task => trellis | 0 | Call Ana,Weed beds","garden && done = false => vikunja | 1 | ","priority >= 3 || #shop => vikunja | 0 | Buy seeds,Weed beds","!3 => vikunja-search | 0 | Weed beds","#garden & weed => trellis | 0 | Weed beds","#garden | #shop => trellis | 0 | Buy seeds,Weed beds","/weed/i => w11s | 0 | Call Ana,Weed beds","/\\d+/ => w11s | 0 | Regex 42","title:weed => w11s | 0 | Weed beds","status:done => mindwtr | 0 | Done thing","done => trellis | 0 | Done thing","due:today => mindwtr | 0 | Buy seeds","\"Call Ana\" => trellis | 0 | Call Ana","-#garden => mindwtr | 0 | Buy seeds,Call Ana,Regex 42","not weed => trellis | 0 | ","weed OR seeds => mindwtr | 0 | Buy seeds,Call Ana,Weed beds","tag:garden AND NOT done => mindwtr | 0 | Weed beds","( => w11s | 1 | Buy seeds,Call Ana,Regex 42,Weed beds","/[/ => trellis | 0 | ","priority:H => trellis | 0 | Weed beds","urgency > 0 => trellis | 0 | Buy seeds,Weed beds"], "search queries routed to the query language or the task filter");
  });

  /* calendar events: two overlay feeds with categories, a hidden calendar, feed colours and areas, a feed hidden in lists */
  const calSeed = p => p.ev(() => {
    const D = today(), N = addDays(D, 1);
    window.TRELLIS_CALENDAR_OVERLAYS = [(lo, hi) => [
      { id: "e1", title: "Standup", start: D + "T09:30", end: D + "T10:00", source: "Work", feedId: "f1", categories: ["Meetings"] },
      { id: "e2", title: "Review", start: D + "T14:00", end: D + "T15:30", source: "Work", feedId: "f1", categories: ["Reviews"] },
      { id: "e3", title: "Lunch talk", start: D + "T12:00", end: D + "T13:00", source: "Home", feedId: "f2" },
      { id: "e4", title: "Holiday", start: N, allDay: true, source: "Holidays", feedId: "f3" },
      { id: "e5", title: "Gym", start: N + "T07:00", end: N + "T08:00", source: "Home", feedId: "f2" },
      { id: "e6", title: "Loose", start: D + "T16:00", source: "Other" },
      { id: "e1", title: "Standup", start: D + "T09:30", end: D + "T10:00", source: "Work", feedId: "f1", categories: ["Meetings"] },
    ].filter(e => e.start.slice(0, 10) >= lo && e.start.slice(0, 10) <= hi)];
    S.settings.areas = [{ id: "A", name: "Work" }, { id: "B", name: "Home" }];
    S.settings.gxFeeds = { f1: { areas: ["A"], color: "#ff0000" }, f2: { areas: ["B"] } };
    S.settings.workHours = { enabled: true, start: "09:00", end: "17:00", lunch: false };
    saveSettings();
  });
  await T("XO-34", async (p, ok, same) => {
    await p.ev(() => Lazy.load("calendar")); // calCapHTML: the calendar page (the "calendar" Lazy group)
    await norm(p); await calSeed(p);
    const snap = () => p.ev(() => { const D = today(), N = addDays(D, 1); if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; const xoEv = l => (l || []).map(e => [e.id, e.title, e.calKey || "", e.color || "", e.calName || ""].join("/")); return {
      list: xoEv(listCalEvents(D, N)), px: xoEv(pxAllEvents()),
      today: xoN(calEventsTodayHTML()), day: xoN(calEventsDayHTML(D)), next: xoN(calEventsDayHTML(N)), cap: calCapHTML(D, {}, {}), capN: calCapHTML(N, {}, {}) }; });
    const r = [];
    r.push(await snap());
    await p.ev(() => { localStorage.setItem("trellis-gx-hidden-cal-v1", JSON.stringify({ "f1::Reviews": true, f3: true })); });
    r.push(await snap());
    await p.ev(() => { S.ui.areaFilter = { B: "in" }; });
    r.push(await snap());
    await p.ev(() => { S.settings.w9dCalHide = { f2: true }; saveSettings(); });
    r.push(await snap());
    await p.ev(() => { S.ui.areaFilter = {}; S.settings.listEvents = false; saveSettings(); });
    r.push(await snap());
    await p.ev(() => { S.settings.listEvents = true; S.settings.w9dCalHide = {}; localStorage.removeItem("trellis-gx-hidden-cal-v1"); saveSettings(); go("today"); render(); });
    await p.wait();
    r.push(await p.ev(() => xoN([...document.querySelectorAll("#viewBody .ev-row")].map(x => x.getAttribute("title") + "|" + (x.style.getPropertyValue("--gx-ev") || "") + "|" + (x.dataset.gxCal || "")).join(" ; "))));
    await p.ev(() => { go("calendar-week-" + today()); render(); });
    await p.wait();
    r.push(await p.ev(() => xoN([...document.querySelectorAll("#viewBody .tc-cap")].map(x => x.textContent + "|" + x.getAttribute("title")).join(" ; "))));
    same(r, [{"list":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e2/Review/f1::Reviews/#2C9A6A/Reviews","e3/Lunch talk/f2/#2A8FA0/Home","e4/Holiday/f3/#9A7A1E/Holidays","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"px":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e2/Review/f1::Reviews/#2C9A6A/Reviews","e3/Lunch talk/f2/#2A8FA0/Home","e4/Holiday/f3/#9A7A1E/Holidays","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other","e1/Standup/f1::Meetings/#C23B6E/Meetings"],"today":"<div class=\"group ev-group\" data-ev-day=\"2026-11-17\"><div class=\"group-h\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Calendar<span class=\"n\">4</span><span style=\"flex:1\"></span><button type=\"button\" class=\"chip btnchip ev-toggle on\" data-act=\"ev-toggle\" aria-pressed=\"true\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Show calendar events</button></div><div class=\"list ev-list\" role=\"list\"><div class=\"ev-row\" role=\"listitem\" title=\"9:30 AM–10:00 AM · Standup (Work, read-only)\" aria-label=\"9:30 AM–10:00 AM · Standup (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">9:30 AM–10:00 AM</span><span class=\"ev-title\">Standup</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"2:00 PM–3:30 PM · Review (Work, read-only)\" aria-label=\"2:00 PM–3:30 PM · Review (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">2:00 PM–3:30 PM</span><span class=\"ev-title\">Review</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div></div>","day":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-17\"><div class=\"ev-row\" role=\"listitem\" title=\"9:30 AM–10:00 AM · Standup (Work, read-only)\" aria-label=\"9:30 AM–10:00 AM · Standup (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">9:30 AM–10:00 AM</span><span class=\"ev-title\">Standup</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"2:00 PM–3:30 PM · Review (Work, read-only)\" aria-label=\"2:00 PM–3:30 PM · Review (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">2:00 PM–3:30 PM</span><span class=\"ev-title\">Review</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div>","next":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-18\"><div class=\"ev-row\" role=\"listitem\" title=\"All day · Holiday (Holidays, read-only)\" aria-label=\"All day · Holiday (Holidays, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">All day</span><span class=\"ev-title\">Holiday</span><span class=\"ev-src\">Holidays</span></div><div class=\"ev-row\" role=\"listitem\" title=\"7:00 AM–8:00 AM · Gym (Home, read-only)\" aria-label=\"7:00 AM–8:00 AM · Gym (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">7:00 AM–8:00 AM</span><span class=\"ev-title\">Gym</span><span class=\"ev-src\">Home</span></div></div>","cap":"<span class=\"tc-cap \" title=\"Planned 0h of 4h available (4h in calendar events)\">0h / 4h (0%)</span>","capN":"<span class=\"tc-cap \" title=\"Planned 0h of 8h available\">0h / 8h (0%)</span>"},{"list":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"px":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other","e1/Standup/f1::Meetings/#C23B6E/Meetings"],"today":"<div class=\"group ev-group\" data-ev-day=\"2026-11-17\"><div class=\"group-h\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Calendar<span class=\"n\">3</span><span style=\"flex:1\"></span><button type=\"button\" class=\"chip btnchip ev-toggle on\" data-act=\"ev-toggle\" aria-pressed=\"true\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Show calendar events</button></div><div class=\"list ev-list\" role=\"list\"><div class=\"ev-row\" role=\"listitem\" title=\"9:30 AM–10:00 AM · Standup (Work, read-only)\" aria-label=\"9:30 AM–10:00 AM · Standup (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">9:30 AM–10:00 AM</span><span class=\"ev-title\">Standup</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div></div>","day":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-17\"><div class=\"ev-row\" role=\"listitem\" title=\"9:30 AM–10:00 AM · Standup (Work, read-only)\" aria-label=\"9:30 AM–10:00 AM · Standup (Work, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">9:30 AM–10:00 AM</span><span class=\"ev-title\">Standup</span><span class=\"ev-src\">Work</span></div><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div>","next":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-18\"><div class=\"ev-row\" role=\"listitem\" title=\"7:00 AM–8:00 AM · Gym (Home, read-only)\" aria-label=\"7:00 AM–8:00 AM · Gym (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">7:00 AM–8:00 AM</span><span class=\"ev-title\">Gym</span><span class=\"ev-src\">Home</span></div></div>","cap":"<span class=\"tc-cap \" title=\"Planned 0h of 5.5h available (2.5h in calendar events)\">0h / 5.5h (0%)</span>","capN":"<span class=\"tc-cap \" title=\"Planned 0h of 8h available\">0h / 8h (0%)</span>"},{"list":["e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"px":["e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"today":"<div class=\"group ev-group\" data-ev-day=\"2026-11-17\"><div class=\"group-h\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Calendar<span class=\"n\">2</span><span style=\"flex:1\"></span><button type=\"button\" class=\"chip btnchip ev-toggle on\" data-act=\"ev-toggle\" aria-pressed=\"true\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Show calendar events</button></div><div class=\"list ev-list\" role=\"list\"><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div></div>","day":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-17\"><div class=\"ev-row\" role=\"listitem\" title=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\" aria-label=\"12:00 PM–1:00 PM · Lunch talk (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">12:00 PM–1:00 PM</span><span class=\"ev-title\">Lunch talk</span><span class=\"ev-src\">Home</span></div><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div>","next":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-18\"><div class=\"ev-row\" role=\"listitem\" title=\"7:00 AM–8:00 AM · Gym (Home, read-only)\" aria-label=\"7:00 AM–8:00 AM · Gym (Home, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">7:00 AM–8:00 AM</span><span class=\"ev-title\">Gym</span><span class=\"ev-src\">Home</span></div></div>","cap":"<span class=\"tc-cap \" title=\"Planned 0h of 5.5h available (2.5h in calendar events)\">0h / 5.5h (0%)</span>","capN":"<span class=\"tc-cap \" title=\"Planned 0h of 8h available\">0h / 8h (0%)</span>"},{"list":["e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"px":["e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"today":"<div class=\"group ev-group\" data-ev-day=\"2026-11-17\"><div class=\"group-h\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Calendar<span class=\"n\">1</span><span style=\"flex:1\"></span><button type=\"button\" class=\"chip btnchip ev-toggle on\" data-act=\"ev-toggle\" aria-pressed=\"true\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Show calendar events</button></div><div class=\"list ev-list\" role=\"list\"><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div></div>","day":"<div class=\"list ev-list\" role=\"list\" data-ev-day=\"2026-11-17\"><div class=\"ev-row\" role=\"listitem\" title=\"4:00 PM · Loose (Other, read-only)\" aria-label=\"4:00 PM · Loose (Other, read-only)\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg><span class=\"ev-time mono\">4:00 PM</span><span class=\"ev-title\">Loose</span><span class=\"ev-src\">Other</span></div></div>","next":"","cap":"<span class=\"tc-cap \" title=\"Planned 0h of 5.5h available (2.5h in calendar events)\">0h / 5.5h (0%)</span>","capN":"<span class=\"tc-cap \" title=\"Planned 0h of 8h available\">0h / 8h (0%)</span>"},{"list":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other"],"px":["e1/Standup/f1::Meetings/#C23B6E/Meetings","e3/Lunch talk/f2/#2A8FA0/Home","e5/Gym/f2/#2A8FA0/Home","e6/Loose/src:Other/#5A6B7D/Other","e1/Standup/f1::Meetings/#C23B6E/Meetings"],"today":"<div class=\"filters ev-bar\"><button type=\"button\" class=\"chip btnchip ev-toggle \" data-act=\"ev-toggle\" aria-pressed=\"false\"><svg class=\"i\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2\"/></svg>Show calendar events (2)</button></div>","day":"","next":"","cap":"<span class=\"tc-cap \" title=\"Planned 0h of 5.5h available (2.5h in calendar events)\">0h / 5.5h (0%)</span>","capN":"<span class=\"tc-cap \" title=\"Planned 0h of 8h available\">0h / 8h (0%)</span>"},"9:30 AM–10:00 AM · Standup (Work, read-only)|#C23B6E|f1::Meetings ; 12:00 PM–1:00 PM · Lunch talk (Home, read-only)|#2A8FA0|f2 ; 2:00 PM–3:30 PM · Review (Work, read-only)|#2C9A6A|f1::Reviews ; 4:00 PM · Loose (Other, read-only)|#5A6B7D|src:Other","0h / 8h (0%)|Planned 0h of 8h available ; 0h / 4h (0%)|Planned 0h of 4h available (4h in calendar events) ; 0h / 8h (0%)|Planned 0h of 8h available ; 0h / 8h (0%)|Planned 0h of 8h available ; 0h / 8h (0%)|Planned 0h of 8h available ; 0h / 8h (0%)|Planned 0h of 8h available ; 0h / 8h (0%)|Planned 0h of 8h available"], "calendar event lists, Today and Upcoming rows, capacity");
  });

  await T("XO-35", async (p, ok, same) => {
    await norm(p); await calSeed(p);
    same(await p.ev(() => {
      const r = [];
      const t1 = createTask({ title: "Mirrored", status: "next" }); t1.gxCal = { id: "g1" }; saveTask(t1);
      const t2 = createTask({ title: "Pushed", status: "next" }); t2.calEvents = { due: "g2", start: { id: "g7" } }; saveTask(t2);
      const ev = (id, o) => Object.assign({ id, summary: "Ev " + id, start: { dateTime: "2026-11-18T09:00:00" }, end: { dateTime: "2026-11-18T10:00:00" }, htmlLink: "https://cal.test/" + id }, o);
      const list = [ev("g1"), ev("g2"), ev("g3", { description: "made by trellis:task/abc123" }), ev("g4"), ev("g5", { status: "cancelled" }), null, ev("g6", { summary: "Reminder: thing" }), ev("g7"), ev("g8", { start: { date: "2026-11-19" }, end: { date: "2026-11-20" } }), ev("g9", { start: null })];
      r.push(JSON.stringify(pxNormEvents(list)));
      r.push(JSON.stringify(pxNormEvents([])));
      try { r.push(JSON.stringify(pxNormEvents(null))); } catch (e) { r.push("null throws"); }
      // event → task copies
      const show = t => t ? xoN([t.title, t.status, t.due || "", t.start || "", t.estimate || "", t.location || "", JSON.stringify(t.notes || "")].join("|")) : String(t);
      const mk = e => { const t = eventToTask(e); return show(t && S.tasks[t.id]); };
      r.push(mk({ title: "Dentist", start: "2026-11-18T09:30", end: "2026-11-18T10:15", location: "Main St", description: "Bring card", calName: "Work cal", source: "Work" }));
      r.push(mk({ title: "Party", start: "2026-11-20", allDay: true, source: "Home" }));
      r.push(mk({ title: "Named", start: "2026-11-20T08:00", description: "Seen in Work cal", calName: "Work cal" }));
      r.push(mk({ title: "Bare", start: "2026-11-21T08:00" }));
      r.push(mk({ title: "Nested", start: "2026-11-21T08:00", url: "https://x.test", calName: "Cal", source: "Src" }));
      return r;
    }), ["[{\"id\":\"g4\",\"title\":\"Ev g4\",\"start\":\"2026-11-18T09:00\",\"end\":\"2026-11-18T10:00\",\"allDay\":false,\"url\":\"https://cal.test/g4\"},{\"id\":\"g8\",\"title\":\"Ev g8\",\"start\":\"2026-11-19\",\"end\":\"2026-11-20\",\"allDay\":true,\"url\":\"https://cal.test/g8\"}]","[]","[]","Dentist|next||2026-11-18T09:30|45|Main St|\"Calendar: Work cal\\n\\nBring card\"","Party|next|2026-11-20||||\"Calendar: Home\"","Named|next||2026-11-20T08:00|||\"Seen in Work cal\"","Bare|next||2026-11-21T08:00|||\"\"","Nested|next||2026-11-21T08:00|||\"Calendar: Cal\\n\\nhttps://x.test\""], "Google Calendar events normalised, events copied to tasks");
    // the calendar view's Make task button (its own path through ACT ev-task)
    await p.ev(() => Lazy.load("calendar")); // the day grid: the calendar page (the "calendar" Lazy group, idle-loaded)
    await p.ev(() => { go("calendar-day-" + today()); render(); });
    await p.wait();
    same(await p.ev(() => { const b = document.querySelector('#viewBody [data-act="ev-task"]'); if (!b) return "no button"; const before = new Set(Object.keys(S.tasks)); b.click(); const id = Object.keys(S.tasks).find(k => !before.has(k)); const t = S.tasks[id]; return t ? xoN([t.title, t.start || "", t.estimate || "", JSON.stringify(t.notes || ""), S.openId === id].join("|")) : "none"; }), "Standup|2026-11-17T09:30|30|\"Calendar: Meetings\"|true", "Make task from the calendar view");
  });

  await T("XO-36", async (p, ok, same) => {
    await p.ev(() => Lazy.load("calendar")); // w7dLunarOf: js/calendar/lunar-festivals.js (the "calendar" Lazy group)
    await norm(p);
    same(await p.ev(() => {
      const r = []; const D = today();
      S.settings.timeZone = "Europe/Berlin"; saveSettings();
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      mk("Floating block", { start: D + "T10:00", estimate: 60 }); mk("NY block", { start: D + "T10:00", estimate: 60, tz: "America/New_York" });
      mk("Tokyo late", { start: D + "T23:00", estimate: 120, tz: "Asia/Tokyo" }); mk("Berlin same", { start: D + "T08:00", tz: "Europe/Berlin" }); mk("NY due", { due: addDays(D, 1) + "T09:00", tz: "America/New_York" });
      mk("Date only", { due: addDays(D, 1), tz: "America/New_York" }); mk("Late floating", { start: D + "T23:30", estimate: 90 }); mk("Bad zone", { start: D + "T11:00", tz: "Nowhere/Zone" });
      r.push(calItems(addDays(D, -1), addDays(D, 2)).map(i => [i.t.title, i.kind, i.day, i.min, i.dur, i.cont ? "cont" : "", i.tz || "", i.ghost ? "g" : ""].join("/")).sort());
      r.push(calItems(D, D).length);
      // lunar labels: festival, solar term, the 1st of a month, a plain day, a leap-month day, out of range
      r.push(["2026-02-17", "2026-03-03", "2026-04-05", "2026-11-17", "2026-12-09", "2025-07-25", "2025-08-23", "1899-01-01"].map(d => { const x = window.w7dLunarOf ? window.w7dLunarOf(d) : "no fn"; return d + " => " + JSON.stringify(x); }));
      return r;
    }), [["Bad zone/block/2026-11-17/660/30///","Berlin same/block/2026-11-17/480/30///","Date only/due/2026-11-18//0///","Floating block/block/2026-11-17/600/60///","Late floating/block/2026-11-17/1410/90///","Late floating/block/2026-11-18/0/60/cont//","NY block/block/2026-11-17/960/60//America/New_York/","NY due/due/2026-11-18/900/0//America/New_York/","Tokyo late/block/2026-11-17/900/120//Asia/Tokyo/"],6,["2026-02-17 => {\"text\":\"Spring Festival\",\"label\":\"Lunar date: day 1 of month 1 (正月 初一) · Spring Festival (春节)\",\"festival\":\"springFestival\",\"term\":null}","2026-03-03 => {\"text\":\"Lantern Festival\",\"label\":\"Lunar date: day 15 of month 1 (正月 十五) · Lantern Festival (元宵节)\",\"festival\":\"lantern\",\"term\":null}","2026-04-05 => {\"text\":\"Qingming\",\"label\":\"Lunar date: day 18 of month 2 (二月 十八) · Solar term: Qingming (清明)\",\"festival\":null,\"term\":\"clearBright\"}","2026-11-17 => {\"text\":\"9\",\"label\":\"Lunar date: day 9 of month 10 (十月 初九)\",\"festival\":null,\"term\":null}","2026-12-09 => {\"text\":\"Month 11\",\"label\":\"Lunar date: day 1 of month 11 (冬月 初一)\",\"festival\":null,\"term\":null}","2025-07-25 => {\"text\":\"Leap month 6\",\"label\":\"Lunar date: day 1 of leap month 6 (闰六月 初一)\",\"festival\":null,\"term\":null}","2025-08-23 => {\"text\":\"End of Heat\",\"label\":\"Lunar date: day 1 of month 7 (七月 初一) · Solar term: End of Heat (处暑)\",\"festival\":null,\"term\":\"heatEnds\"}","1899-01-01 => null"]], "calendar items in each task's time zone; lunar labels");
  });

  await T("XO-37", async (p, ok, same) => {
    await norm(p);
    const times = () => p.ev(() => Object.values(allWorkspacesData().tasks).filter(t => !t.deletedAt).sort((a, b) => a.title.localeCompare(b.title)).map(t => t.title + " => " + activeReminderTimes(t).map(x => [x.key, x.at, x.label, x.dateOnly ? "d" : "", x.nag ? "n" : ""].join("/")).join(" ; ")));
    await p.ev(() => {
      const D = today(), N = addDays(D, 1); S.settings.timeZone = "Europe/Berlin"; saveSettings();
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      mk("Abs reminder", { due: N + "T15:00", reminders: [{ id: "r1", type: "abs", at: N + "T08:00" }, { id: "r2", type: "rel", anchor: "due", offsetMin: -30 }] });
      mk("NY timed", { due: N + "T15:00", start: D + "T09:00", tz: "America/New_York" });
      mk("Date only due", { due: N }); mk("Date only start NY", { start: D, tz: "America/New_York" }); mk("Past date", { due: addDays(D, -2) });
      mk("Skip mode", { due: N + "T10:00", remindMode: "skip" }); mk("Nagging", { due: D + "T08:00", nagMin: 30 }); mk("Done one", { due: N + "T10:00", status: "done", completedAt: Date.now() });
    });
    const r = [];
    r.push(await times());
    await p.ev(() => { S.settings.w10dDateRem = { time: "08:30", start: true, due: true }; saveSettings(); });
    r.push(await times());
    await p.ev(() => { S.settings.w10dDateRem = { time: "08:30", start: false, due: true }; saveSettings(); });
    r.push(await times());
    await p.ev(() => { S.settings.spvRemOff = true; saveSettings(); });
    r.push(await times());
    await p.ev(() => { S.settings.spvRemOff = false; S.settings.w10dDateRem = { time: "08:30", start: true, due: true }; saveSettings(); W5BUI.sandbox = true; });
    r.push(await times());
    await p.ev(() => { W5BUI.sandbox = false; });
    // an isolated workspace that is not open sends no reminders (its date-only ones are added after that check)
    await p.ev(() => { OrgWs.add("Work"); const w = OrgWs.list().find(x => x.name === "Work").id; OrgWs.switchTo(w); createTask({ title: "Work timed", status: "next", due: addDays(today(), 1) + "T11:00" }); createTask({ title: "Work date", status: "next", due: addDays(today(), 1) }); OrgWs.switchTo("default"); });
    await p.wait(300);
    r.push(await times());
    await p.ev(() => { const w = OrgWs.list().find(x => x.name === "Work").id; const c = Object.assign({}, TrellisStorage.meta.get("wsConf", {}) || {}); c[w] = Object.assign({}, c[w] || {}, { sync: "own" }); TrellisStorage.meta.set("wsConf", c); });
    r.push(await times());
    same(r, [["Abs reminder => r1/2026-11-18T08:00/Reminder// ; r2/2026-11-18T14:30/30 min before due// ; due/2026-11-18T15:00/Due now//","Date only due => ","Date only start NY => ","Done one => ","Nagging => due/2026-11-17T08:00/Due now// ; nag/2026-11-17T11:00/Still due// ; nag-next/2026-11-17T11:30/Still due//n","NY timed => start/2026-11-17T15:00/Starts now// ; due/2026-11-18T21:00/Due now//","Past date => ","Skip mode => "],["Abs reminder => r1/2026-11-18T08:00/Reminder// ; r2/2026-11-18T14:30/30 min before due// ; due/2026-11-18T15:00/Due now//","Date only due => due-day/2026-11-18T08:30/Due today/d/","Date only start NY => start-day/2026-11-17T08:30/Starts today/d/","Done one => ","Nagging => due/2026-11-17T08:00/Due now// ; nag/2026-11-17T11:00/Still due// ; nag-next/2026-11-17T11:30/Still due//n","NY timed => start/2026-11-17T15:00/Starts now// ; due/2026-11-18T21:00/Due now//","Past date => ","Skip mode => "],["Abs reminder => r1/2026-11-18T08:00/Reminder// ; r2/2026-11-18T14:30/30 min before due// ; due/2026-11-18T15:00/Due now//","Date only due => due-day/2026-11-18T08:30/Due today/d/","Date only start NY => ","Done one => ","Nagging => due/2026-11-17T08:00/Due now// ; nag/2026-11-17T11:00/Still due// ; nag-next/2026-11-17T11:30/Still due//n","NY timed => start/2026-11-17T15:00/Starts now// ; due/2026-11-18T21:00/Due now//","Past date => ","Skip mode => "],["Abs reminder => ","Date only due => ","Date only start NY => ","Done one => ","Nagging => ","NY timed => ","Past date => ","Skip mode => "],["Abs reminder => ","Date only due => due-day/2026-11-18T08:30/Due today/d/","Date only start NY => start-day/2026-11-17T08:30/Starts today/d/","Done one => ","Nagging => ","NY timed => ","Past date => ","Skip mode => "],["Abs reminder => r1/2026-11-18T08:00/Reminder// ; r2/2026-11-18T14:30/30 min before due// ; due/2026-11-18T15:00/Due now//","Date only due => due-day/2026-11-18T08:30/Due today/d/","Date only start NY => start-day/2026-11-17T08:30/Starts today/d/","Done one => ","Nagging => due/2026-11-17T08:00/Due now// ; nag/2026-11-17T11:00/Still due// ; nag-next/2026-11-17T11:30/Still due//n","NY timed => start/2026-11-17T15:00/Starts now// ; due/2026-11-18T21:00/Due now//","Past date => ","Skip mode => ","Work date => due-day/2026-11-18T08:30/Due today/d/","Work timed => due/2026-11-18T11:00/Due now//"],["Abs reminder => r1/2026-11-18T08:00/Reminder// ; r2/2026-11-18T14:30/30 min before due// ; due/2026-11-18T15:00/Due now//","Date only due => due-day/2026-11-18T08:30/Due today/d/","Date only start NY => start-day/2026-11-17T08:30/Starts today/d/","Done one => ","Nagging => due/2026-11-17T08:00/Due now// ; nag/2026-11-17T11:00/Still due// ; nag-next/2026-11-17T11:30/Still due//n","NY timed => start/2026-11-17T15:00/Starts now// ; due/2026-11-18T21:00/Due now//","Past date => ","Skip mode => ","Work date => due-day/2026-11-18T08:30/Due today/d/","Work timed => "]], "reminder times: date-only, per-task zone, switched off, sandbox, workspace isolation");
    // checkReminders fires what is due (the latest per task) once
    same(await p.ev(() => {
      const D = today(); S.alerts = [];
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      mk("Fire abs", { reminders: [{ id: "f1", type: "abs", at: D + "T09:00" }, { id: "f2", type: "abs", at: D + "T09:30" }] }); mk("Fire date only", { due: D }); mk("Fire NY", { start: D + "T03:30", tz: "America/New_York" }); mk("Too old", { reminders: [{ id: "f3", type: "abs", at: addDays(D, -9) + "T09:00" }] }); mk("Future", { reminders: [{ id: "f4", type: "abs", at: addDays(D, 1) + "T09:00" }] });
      checkReminders(); const a = S.alerts.filter(x => x.type === "task").map(x => (S.tasks[x.id] || allWorkspacesData().tasks[x.id] || {}).title + "|" + x.at + "|" + x.label).sort();
      const fk = Object.values(allWorkspacesData().tasks).filter(t => t.firedKeys && Object.keys(t.firedKeys).length).map(t => t.title + ":" + Object.keys(t.firedKeys).sort().join(",")).sort();
      S.alerts = []; checkReminders(); return [a, fk, S.alerts.filter(x => x.type === "task").length];
    }), [["Date only start NY|2026-11-17T08:30|Starts today","Fire NY|2026-11-17T09:30|Starts now","Fire abs|2026-11-17T09:30|Reminder","Fire date only|2026-11-17T08:30|Due today","Nagging|2026-11-17T11:00|Still due"],["Date only start NY:start-day@2026-11-17T08:30","Fire NY:start@2026-11-17T09:30","Fire abs:f1@2026-11-17T09:00,f2@2026-11-17T09:30","Fire date only:due-day@2026-11-17T08:30","Nagging:due@2026-11-17T08:00,nag@2026-11-17T11:00"],0], "checkReminders");
  });


  /* Batch 5 (recorded on integ-v72 before converting) */
  const spyToasts = p => p.ev(() => { window.__xt = []; const t0 = window.toast; window.toast = function (m) { window.__xt.push(String(m)); return t0.apply(this, arguments); }; });
  const PAUSE = p => p.clock.pauseAt(new Date("2026-11-17T10:05:00"));

  await T("XO-38", async (p, ok, same) => {
    await p.clock.pauseAt(new Date("2026-11-17T10:01:00")); await spyToasts(p); // not near the 5-minute blob check, which drops the server cache
    await p.ev(() => {
      window.__xp = []; window.__pc = 0;
      const pc0 = W7D.presenceCheck; W7D.presenceCheck = function () { window.__pc++; return pc0.apply(this, arguments); };
      W6D.syncServer = async () => ({ base: "https://srv.test", token: "t" }); W10D._h.srvReset(); W10D.push.state = "live";
      const f0 = window.fetch; window.fetch = function (u, o) { if (/\/v1\/presence$/.test(String(u))) { const b = JSON.parse(o.body); window.__xp.push((b.on ? "on:" : "off:") + ((S.tasks[b.taskId] || {}).title || "")); return Promise.resolve(new Response("{}", { status: 200 })); } return f0.apply(this, arguments); };
      const mk = title => createTask({ title, status: "next" });
      window.__x = { a: mk("Alpha"), b: mk("Beta"), c: mk("Gone") }; trashTask(__x.c.id, { silent: true });
    });
    const sig = () => p.ev(() => {
      const tr = S.settings.tracking; const P = S.settings.trackPresence || {}; const me = W7D._h.deviceId();
      return [tr ? S.tasks[tr.taskId].title : "-", "pc" + __pc, __xp.splice(0).join(","), __xt.splice(0).join(" | "), ["a", "b"].map(k => Math.round(spTotalSec(S.tasks[__x[k].id]))).join("/"),
        Object.keys(P).map(k => k.startsWith("stop:") ? "stop" : k === me ? "me:" + (P[k].on ? (S.tasks[P[k].taskId] || {}).title : "off") : k + ":" + (P[k].on ? "on" : "off")).sort().join(","), "focus" + W5D.focusStarts + (POMO.running ? ":" + POMO.mode : "")].join(" ; ");
    });
    const out = [];
    const step = async (k, f) => { await p.ev(f); await p.clock.runFor(100); out.push(k + " => " + await sig()); };
    await step("start", () => spStart(__x.a.id));
    await step("start same", () => spStart(__x.a.id));
    await step("switch, taken over", () => { S.settings.trackPresence = Object.assign({}, S.settings.trackPresence, { "dev-phone": { device: "Phone", taskId: __x.b.id, title: "Beta", since: Date.now() - 600000, on: true, updatedAt: 1 } }); spStart(__x.b.id); });
    await step("stop", () => { S.settings.trackPresence = Object.assign({}, S.settings.trackPresence, { "dev-phone": { device: "Phone", on: false, updatedAt: 2 } }); spStop(); });
    await step("stop idle", () => spStop());
    await step("tracking off", () => { S.settings.timeTracking = false; spStart(__x.a.id); spToggle(__x.b.id); });
    await step("stop request", () => { delete S.settings.timeTracking; S.settings.trackPresence = Object.assign({}, S.settings.trackPresence, { ["stop:" + W7D._h.deviceId()]: { at: Date.now() + 1000, by: "Tablet", updatedAt: 3 } }); spStart(__x.a.id); });
    await step("deleted task", () => { const P = Object.assign({}, S.settings.trackPresence); delete P["stop:" + W7D._h.deviceId()]; S.settings.trackPresence = P; spStart(__x.c.id); });
    await step("focus session", () => { S.settings.trackFocus = true; POMO.kind = "pomodoro"; POMO.running = false; spStart(__x.a.id); });
    await step("toggle", () => { S.settings.trackFocus = false; POMO.running = false; POMO.mode = "work"; spToggle(__x.a.id); spToggle(__x.b.id); });
    await step("toggle off", () => spToggle(__x.b.id));
    same(out, ["start => Alpha ; pc1 ; on:Alpha ; Tracking time on “Alpha” ; 0/0 ; me:Alpha ; focus0","start same => Alpha ; pc1 ;  ;  ; 0/0 ; me:Alpha ; focus0","switch, taken over => Beta ; pc2 ; on:Beta ; Tracking time on “Beta” ; 0/600 ; dev-phone:on,me:Beta ; focus0","stop => - ; pc3 ; off: ; Stopped. 10m on “Beta” today. ; 0/600 ; dev-phone:off,me:off ; focus0","stop idle => - ; pc3 ;  ;  ; 0/600 ; dev-phone:off,me:off ; focus0","tracking off => - ; pc3 ;  ; Time tracking is off. Turn it on in Settings → Time tracking. | Time tracking is off. Turn it on in Settings → Time tracking. ; 0/600 ; dev-phone:off,me:off ; focus0","stop request => - ; pc5 ; off: ; Tracking time on “Alpha” | Tracking was stopped from Tablet. ; 0/600 ; dev-phone:off,me:off,stop ; focus0","deleted task => - ; pc5 ;  ;  ; 0/600 ; dev-phone:off,me:off ; focus0","focus session => Alpha ; pc6 ; on:Alpha ; Tracking time on “Alpha” | Focus session started ; 0/600 ; dev-phone:off,me:Alpha ; focus1:work","toggle => Beta ; pc6 ;  ; Stopped. 0m on “Alpha” today. | Tracking time on “Beta” ; 0/600 ; dev-phone:off,me:Beta ; focus1","toggle off => - ; pc6 ;  ; Stopped. 10m on “Beta” today. ; 0/600 ; dev-phone:off,me:off ; focus1"], "tracking start / stop: presence, live push, focus sessions, tracking off");
  });

  await T("XO-39", async (p, ok, same) => {
    await PAUSE(p); await spyToasts(p);
    await p.ev(() => { window.__x = createTask({ title: "Focus me", status: "next" }); go("focus"); render(); });
    const sig = () => p.ev(() => {
      const m = (S.settings.metrics || {})[typeof spDay === "function" ? spDay() : today()] || {};
      return [POMO.kind, POMO.mode, POMO.running ? "run" : "stop", POMO.over ? "over" : "-", "c" + (POMO.cycle || 0), (m.focusSessions || []).map(f => f.mode + ":" + f.minutes).join(","),
        S.settings.tracking ? "tr:" + S.tasks[S.settings.tracking.taskId].title : "-", Math.round(spTotalSec(S.tasks[__x.id]) / 60) + "min", __xt.splice(0).join(" | "), document.getElementById("pomoTime") ? "shown" : "-"].join(" ; ");
    });
    const out = [];
    const run = async (k, f, ms) => { await p.ev(f); if (ms) await p.clock.runFor(ms); out.push(k + " => " + await sig()); };
    await run("no auto break", () => { S.settings.pomo = { autoBreak: false, work: 1, brk: 1 }; pomoStartFor(__x.id, "pomodoro"); render(); }, 62000);
    await run("skip break", () => pomoFinish(true), 1000);
    await run("skip work", () => { S.settings.pomo = { work: 2, brk: 1 }; pomoRun("work"); }, 60000);
    await run("skipped", () => pomoFinish(true), 1000);
    await run("auto work", () => { S.settings.pomo = { autoWork: true, work: 1, brk: 1 }; pomoFinish(false); }, 1000);
    await run("overtime", () => { S.settings.pomo = { overtime: true, work: 1, brk: 1 }; }, 62000);
    await run("overtime done", () => pomoFinish(false), 1000);
    await run("overtime skip", () => { pomoRun("work"); }, 125000);
    await run("overtime skipped", () => pomoFinish(true), 1000);
    await run("flowtime", () => { S.settings.pomo = { work: 1, brk: 1 }; S.settings.flowtime = { breakEnabled: true }; pomoStartFor(__x.id, "flowtime"); }, 10 * 60000);
    await run("flowtime done", () => pomoFinish(false), 1000);
    await run("break over", () => pomoFinish(false), 1000);
    await run("countdown", () => { S.settings.countdownLast = 1; pomoStartFor(__x.id, "countdown"); }, 62000);
    await run("done button", () => { pomoStartFor(__x.id, "pomodoro"); ACT["pomo-done"](); }, 1000);
    same(out, ["no auto break => pomodoro ; brk ; stop ; - ; c1 ; pomodoro:1 ; - ; 1min ; Session done. Take a 1 minute break. ; -","skip break => pomodoro ; work ; stop ; - ; c1 ; pomodoro:1 ; - ; 1min ;  ; -","skip work => pomodoro ; work ; run ; - ; c1 ; pomodoro:1 ; tr:Focus me ; 2min ;  ; shown","skipped => pomodoro ; brk ; run ; - ; c2 ; pomodoro:1 ; - ; 2min ;  ; shown","auto work => pomodoro ; work ; run ; - ; c2 ; pomodoro:1 ; tr:Focus me ; 2min ; Break's over. Ready when you are. | Next focus session started. ; shown","overtime => pomodoro ; work ; run ; over ; c2 ; pomodoro:1 ; tr:Focus me ; 3min ; Session time is up. Keep going, or start your break. ; shown","overtime done => pomodoro ; brk ; run ; - ; c3 ; pomodoro:1,pomodoro:1 ; - ; 3min ; Session done. Take a 1 minute break. ; shown","overtime skip => pomodoro ; work ; run ; over ; c3 ; pomodoro:1,pomodoro:1 ; tr:Focus me ; 5min ; Session time is up. Keep going, or start your break. ; shown","overtime skipped => pomodoro ; long ; run ; - ; c4 ; pomodoro:1,pomodoro:1,pomodoro:2 ; - ; 5min ;  ; shown","flowtime => flowtime ; work ; run ; - ; c0 ; pomodoro:1,pomodoro:1,pomodoro:2 ; tr:Focus me ; 15min ;  ; shown","flowtime done => flowtime ; brk ; run ; - ; c0 ; pomodoro:1,pomodoro:1,pomodoro:2,flowtime:10 ; - ; 15min ; You focused for 10 min. Take a 2 minute break. ; shown","break over => flowtime ; work ; stop ; - ; c0 ; pomodoro:1,pomodoro:1,pomodoro:2,flowtime:10 ; - ; 15min ; Break's over. Ready when you are. ; -","countdown => countdown ; work ; stop ; - ; c0 ; pomodoro:1,pomodoro:1,pomodoro:2,flowtime:10,countdown:1 ; tr:Focus me ; 16min ; Countdown finished. ; -","done button => pomodoro ; brk ; run ; - ; c1 ; pomodoro:1,pomodoro:1,pomodoro:2,flowtime:10,countdown:1 ; - ; 16min ; Completed “Focus me” ; shown"], "pomodoro finish: auto break off, auto work, overtime, flowtime, countdown, focus records");
  });

  await T("XO-40", async (p, ok, same) => {
    await spyToasts(p);
    same(await p.ev(async () => {
      const me = W7D._h.deviceId(); const files = W7D.files; const log = [];
      const f0 = window.fetch; window.fetch = function (u, o) { const s = String(u); if (/srv\.test/.test(s)) { const m = (o && o.method) || "GET"; log.push("fetch:" + m + " " + s.replace("https://srv.test", "").replace(/[0-9a-f]{64}/, "<sha>")); return Promise.resolve(new Response("", { status: m === "PUT" ? 200 : 404 })); } return f0.apply(this, arguments); };
      const r0 = window.renderDrawer; window.renderDrawer = function () { log.push("render"); return r0.apply(this, arguments); };
      const t0 = window.toast; window.toast = function (m) { log.push("toast:" + m); return t0.apply(this, arguments); };
      const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
      files.urls.set("big-here", "blob:here"); files.urls.set("blob-here", "blob:fromserver");
      const A = o => Object.assign({ name: "big.bin", size: 6e6, type: "application/octet-stream" }, o);
      const cases = [["inline", { id: "i1", data: "data:text/plain,hi" }], ["link", { id: "u1", url: "https://e.x/a.png" }], ["blob link", { id: "u2", url: "blob:zz" }], ["asset store", { id: "s1" }],
        ["large here", A({ id: "big-here", local: "idb", device: me })], ["large loading", A({ id: "big-l", local: "idb", device: me })], ["large away", A({ id: "big-a", local: "idb", device: "dev-x", deviceName: "Laptop" })],
        ["large away unnamed", A({ id: "big-u", local: "idb", device: "dev-x" })], ["dropbox", A({ id: "dbx1", local: "idb", device: "dev-x", dbx: 1, blob: "abc" })], ["server here", A({ id: "blob-here", local: "idb", device: "dev-x", blob: "abc" })],
        ["server away", A({ id: "blob-a", local: "idb", device: "dev-x", blob: "abc" })], ["server mine", A({ id: "blob-m", local: "idb", device: me, blob: "abc" })]];
      const short = s => typeof s === "string" && s.startsWith("data:text/plain;charset") ? "msg:" + decodeURIComponent(s.split(",")[1]) : s;
      const out = cases.map(([k, a]) => "src " + k + " => " + short(attSrc(a)));
      W6D.syncServer = async () => ({ base: "https://srv.test", token: "t" }); W10D._h.srvReset(); await W10D._h.server();
      out.push(...cases.map(([k, a]) => "src+server " + k + " => " + short(attSrc(a))));
      await Promise.allSettled(Object.values(W10D.blob.busy)); await tick(30); /* the downloads attSrc started, however slow (XO-40 used to give them 30 ms) */ out.push("download: " + JSON.stringify(W10D.blob.err) + " " + log.splice(0).join(","));
      // where new files go
      const t = createTask({ title: "Files", status: "next" }); const pj = createProject({ name: "Docs" }); S.openId = t.id; renderDrawer(); log.length = 0;
      const F = (n, size, type = "text/plain") => new File([new Uint8Array(size)], n, { type });
      const atts = o => ((S.tasks[o.id] || S.projects[o.id]).attachments || []).map(a => a.name + ":" + (a.data ? "inline" : "") + (a.local || "") + (a.device === me ? "@me" : "") + (a.blob ? "+blob" : "")).join(",");
      const go = async (k, f) => { log.length = 0; __xt.length = 0; const r = f(); const isP = r instanceof Promise; const v = await r; await tick(120); await W10D.uploadPending() /* the upload the attach started, however slow: XO-40 used to race it */; out.push(k + " => " + (isP ? "promise:" : "value:") + v + " ; " + log.join(",") + " ; " + atts(t) + " | " + atts(pj)); };
      await go("small", () => localAttach(t, [F("a.txt", 10)]));
      await go("big", () => localAttach(t, [F("b.bin", 6 * 1024 * 1024, "application/octet-stream")]));
      await go("mixed", () => localAttach(t, [F("c.bin", 6 * 1024 * 1024, "application/octet-stream"), F("d.txt", 5)]));
      await go("project", () => localAttach(pj, [F("e.txt", 7), F("f.bin", 6 * 1024 * 1024)], "project"));
      await go("none", () => localAttach(t, []));
      await go("over cap", () => { TrellisStorage.meta.set("w7dAttCap", 5); return localAttach(t, [F("g.bin", 6 * 1024 * 1024)]); });
      await go("upload, no asset store", () => uploadFiles(t, [F("h.txt", 3)]));
      CAP.assets = { upload: async (file, o) => ({ id: "as-" + file.name, sizeBytes: file.size, contentType: (o && o.type) || file.type }), delete: async () => {} };
      await go("upload, asset store", () => uploadFiles(t, [F("i.csv", 4, "")]));
      await go("local, asset store", () => localAttach(t, [F("j.txt", 2)]));
      delete CAP.assets;
      W6D.syncServer = async () => null; W10D._h.srvReset(); await W10D._h.server();
      await go("big, no server", () => localAttach(t, [F("k.bin", 5 * 1024 * 1024 + 1)]));
      return out;
    }), ["src inline => data:text/plain,hi","src link => https://e.x/a.png","src blob link => blob:zz","src asset store => /_blob/s1","src large here => blob:here","src large loading => msg:big.bin is still loading from this device's storage. Try again in a moment.","src large away => msg:big.bin is stored on Laptop only (over 5 MB, files that size don't sync). Open it on that device.","src large away unnamed => msg:big.bin is stored on another device only (over 5 MB, files that size don't sync). Open it on that device.","src dropbox => msg:big.bin is in Dropbox; it downloads here when this device syncs with Dropbox.","src server here => blob:fromserver","src server away => msg:big.bin is stored on another device only (over 5 MB, files that size don't sync). Open it on that device.","src server mine => msg:big.bin is still loading from this device's storage. Try again in a moment.","src+server inline => data:text/plain,hi","src+server link => https://e.x/a.png","src+server blob link => blob:zz","src+server asset store => /_blob/s1","src+server large here => blob:here","src+server large loading => msg:big.bin is still loading from this device's storage. Try again in a moment.","src+server large away => msg:big.bin is stored on Laptop only (over 5 MB, files that size don't sync). Open it on that device.","src+server large away unnamed => msg:big.bin is stored on another device only (over 5 MB, files that size don't sync). Open it on that device.","src+server dropbox => msg:big.bin is in Dropbox; it downloads here when this device syncs with Dropbox.","src+server server here => blob:fromserver","src+server server away => msg:big.bin is downloading from your sync server. Try again in a moment.","src+server server mine => msg:big.bin is still loading from this device's storage. Try again in a moment.","download: {\"blob-a\":\"The sync server doesn't have big.bin (yet).\"} fetch:GET /v1/attachments/blobs/abc","small => promise:undefined ; render,render ; a.txt:inline | ","big => promise:undefined ; toast:b.bin (6.0 MB) is kept on this device only: files over 5 MB don't sync.,render,fetch:PUT /v1/attachments/blobs/<sha>,render ; a.txt:inline,b.bin:idb@me+blob | ","mixed => promise:undefined ; render,toast:c.bin (6.0 MB) is kept on this device only: files over 5 MB don't sync.,render,fetch:PUT /v1/attachments/blobs/<sha>,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob | ","project => promise:undefined ; toast:f.bin (6.0 MB) is kept on this device only: files over 5 MB don't sync.,fetch:PUT /v1/attachments/blobs/<sha>,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob | e.txt:inline,f.bin:idb@me+blob","none => promise:undefined ;  ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob | e.txt:inline,f.bin:idb@me+blob","over cap => promise:undefined ; toast:g.bin is 6.0 MB: over this device's limit of 5 MB for large files. Raise it in Settings → Data → Large attachments, or attach a link instead.,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob | e.txt:inline,f.bin:idb@me+blob","upload, no asset store => promise:undefined ; render,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob,h.txt:inline | e.txt:inline,f.bin:idb@me+blob","upload, asset store => promise:undefined ; render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob,h.txt:inline,i.csv: | e.txt:inline,f.bin:idb@me+blob","local, asset store => promise:undefined ; render,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob,h.txt:inline,i.csv:,j.txt:inline | e.txt:inline,f.bin:idb@me+blob","big, no server => promise:undefined ; toast:k.bin is 5.0 MB: over this device's limit of 5 MB for large files. Raise it in Settings → Data → Large attachments, or attach a link instead.,render ; a.txt:inline,b.bin:idb@me+blob,d.txt:inline,c.bin:idb@me+blob,h.txt:inline,i.csv:,j.txt:inline | e.txt:inline,f.bin:idb@me+blob"], "attachment src for inline, linked, large, Dropbox and server files; where new files go");
  });

  await T("XO-41", async (p, ok, same) => {
    await PAUSE(p); await spyToasts(p);
    await p.ev(() => {
      window.__cl = []; COMPLETE_HOOKS.push((t, nxt) => __cl.push("done:" + t.title + (nxt ? ">" + nxt.title + "@" + (nxt.due || "") : "") + (S.olBulk ? "[bulk]" : "")));
      window.__mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      window.__st = t => { const x = S.tasks[t.id]; return x ? x.status + (x.due ? "@" + x.due : "") + (x.recurrence ? "+rec" : "") : "gone"; };
      window.__out = [];
      window.__run = (k, f) => { __cl.length = 0; __xt.length = 0; let r, err = ""; try { r = f(); } catch (e) { err = " ; throw"; } __out.push(k + " => " + (r === undefined ? "undef" : r && r.id ? "task:" + r.title + (r === S.tasks[r.id] ? "" : "(copy)") : String(r)) + " ; " + __cl.join(",") + " ; " + __xt.join(" | ") + err); return r; };
      window.__REC = (o = {}) => Object.assign({ freq: "day", interval: 1, strategy: "strict", ends: { type: "never" }, occurrence: 1 }, o);
    });
    const flush = async () => { await p.clock.runFor(500); await p.ev(() => { closeModal(); const j = [...document.querySelectorAll("#toasts .toast")].map(x => x.textContent).filter(x => /Jira/.test(x)); if (j.length) __out.push("  jira toasts: " + j.join(" | ")); document.getElementById("toasts").innerHTML = ""; }); };
    await p.ev(() => {
      const D = today(); const a = __mk("Plain");
      __run("plain", () => completeTask(a.id)); __run("again", () => completeTask(a.id)); __run("missing", () => completeTask("nope"));
      const u = __mk("Header", { uncompletable: true }); __run("uncompletable", () => completeTask(u.id)); __out.push("  " + __st(u));
      __run("uncompletable via updateTask", () => updateTask(u.id, { status: "done" })); __out.push("  " + __st(u));
      const ip = __mk("In place", { due: D, recurrence: __REC({ mode: "inPlace" }) }); __run("in place", () => completeTask(ip.id)); __out.push("  " + __st(ip));
      const ipu = __mk("In place header", { due: D, uncompletable: true, recurrence: __REC({ mode: "inPlace" }) }); __run("in place uncompletable", () => completeTask(ipu.id)); __out.push("  " + __st(ipu));
      const ipp = __mk("In place paused", { due: D, recurrence: __REC({ mode: "inPlace", paused: true }) }); __run("in place paused", () => completeTask(ipp.id)); __out.push("  " + __st(ipp));
      const cp = __mk("Copy", { due: D, recurrence: __REC() }); const r = __run("copy", () => completeTask(cp.id, { completedAt: new Date(Date.now() - 3600e3) })); __out.push("  " + __st(cp) + " completedAt " + (new Date(S.tasks[cp.id].completedAt).getTime() === Date.now() - 3600e3));
      // a recurring copy whose successor exists
      const kp = __mk("Keep copies", { due: D, recurrence: __REC() }); const succ = __mk("Successor", { due: addDays(D, 1) }); kp.repeatedTo = succ.id; saveTask(kp);
      const n0 = Object.keys(S.tasks).length; __run("successor exists", () => completeTask(kp.id)); __out.push("  " + __st(kp) + " new tasks " + (Object.keys(S.tasks).length - n0));
      S.lastUndo(); __out.push("  undo: " + __st(kp));
    });
    await flush();
    await p.ev(() => {
      // subtasks first (setting on): the subtasks go through the chain below it
      S.settings.completeSubtasks = true; const D = today();
      const par = __mk("Parent"); const k1 = __mk("Kid header", { uncompletable: true }); const k2 = __mk("Kid in place", { due: D, recurrence: __REC({ mode: "inPlace" }) }); const k3 = __mk("Kid done"); const k4 = __mk("Kid ref", { status: "reference" });
      [k1, k2, k3, k4].forEach(k => relateTasks(par.id, k.id, "subtask")); completeTask(k3.id); const g = __mk("Grandkid"); relateTasks(k2.id, g.id, "subtask");
      __run("subtasks first", () => completeTask(par.id)); __out.push("  " + [par, k1, k2, k3, k4, g].map(__st).join(", ") + " bulk " + S.olBulk);
      const up = __mk("Header parent", { uncompletable: true }); const uk = __mk("Header kid"); relateTasks(up.id, uk.id, "subtask");
      __run("uncompletable parent", () => completeTask(up.id)); __out.push("  " + [up, uk].map(__st).join(", "));
      const ipar = __mk("In place parent", { due: D, recurrence: __REC({ mode: "inPlace" }) }); const ik = __mk("In place kid"); relateTasks(ipar.id, ik.id, "subtask");
      __run("in place parent", () => completeTask(ipar.id)); __out.push("  " + [ipar, ik].map(__st).join(", "));
      // re-entrant: a completion hook completes another task through the whole chain
      const other = __mk("Other header", { uncompletable: true }); const other2 = __mk("Other plain"); const trig = __mk("Trigger");
      COMPLETE_HOOKS.push(t => { if (t.title === "Trigger") { __cl.push("nested:" + completeTask(other.id) + "/" + (completeTask(other2.id) || {}).title); } });
      __run("re-entrant", () => completeTask(trig.id)); __out.push("  " + [trig, other, other2].map(__st).join(", "));
      S.settings.completeSubtasks = false;
    });
    await flush();
    await p.ev(() => {
      // Jira write-back offer, and a parent / project completed by the last child
      S.settings.jira = { cloudId: "c1", siteUrl: "https://x.atlassian.net" };
      const j = __mk("Jira task", { ext: { system: "jira", key: "PRJ-1", statusCategory: "new" } }); __run("jira", () => completeTask(j.id));
      const jd = __mk("Jira done", { ext: { system: "jira", key: "PRJ-2", statusCategory: "done" } }); __run("jira closed", () => completeTask(jd.id));
      S.settings.autoCompleteParent = true; const pa = __mk("Auto parent"); const c1 = __mk("Child one"); const c2 = __mk("Child two"); relateTasks(pa.id, c1.id, "subtask"); relateTasks(pa.id, c2.id, "subtask");
      __run("child one", () => completeTask(c1.id)); __run("child two", () => completeTask(c2.id)); window.__pa = pa;
      const pj = createProject({ name: "Auto project", autoComplete: true }); const p1 = __mk("Last action", { projectId: pj.id }); window.__pj = pj;
      __run("last action", () => completeTask(p1.id)); __out.push("  project " + S.projects[pj.id].status);
    });
    await flush();
    await p.ev(() => {
      __out.push("  later: " + __st(__pa) + " " + __cl.join(","));
      S.settings.autoCompleteParent = false;
      // a throwing guard still stops the completion
      const t0 = window.toast; window.toast = function (m) { if (/can't be completed|Moved to/.test(String(m))) throw new Error("toast failed"); return t0.apply(this, arguments); };
      const u = __mk("Header 2", { uncompletable: true }); try { completeTask(u.id); } catch (e) { /* the old chain threw */ } __out.push("throwing veto: " + __st(u));
      const ip = __mk("In place 2", { due: today(), recurrence: __REC({ mode: "inPlace" }) }); try { completeTask(ip.id); } catch (e) { /* the old chain threw */ } __out.push("throwing in place: " + __st(ip));
      window.toast = t0;
    });
    await flush();
    same(await p.ev(() => __out), ["plain => task:Plain ; done:Plain ; Completed “Plain”","again => undef ;  ; ","missing => undef ;  ; ","uncompletable => undef ;  ; “Header” can't be completed. Turn that off in its details.","  next","uncompletable via updateTask => undef ;  ; “Header” can't be completed. Turn that off in its details.","  next","in place => task:In place ;  ; Done. Moved to Tomorrow.","  next@2026-11-18+rec","in place uncompletable => task:In place header ;  ; Done. Moved to Tomorrow.","  next@2026-11-18+rec","in place paused => task:In place paused ; done:In place paused ; Completed. The repeat is paused, so no next occurrence was added.","  done@2026-11-17+rec","copy => task:Copy ; done:Copy>Copy@2026-11-18 ; Done. Next one is due tomorrow.","  done@2026-11-17+rec completedAt true","successor exists => task:Keep copies ; done:Keep copies ; Completed “Keep copies”","  done@2026-11-17+rec new tasks 0","  undo: done@2026-11-17","subtasks first => task:Parent ; done:Grandkid[bulk],done:Kid in place[bulk],done:Kid header[bulk],done:Parent ; Completed “Grandkid” | Completed “Kid in place” | Completed “Kid header” | Completed “Parent”","  done, done, next@2026-11-18+rec, done, reference, done bulk undefined","uncompletable parent => undef ;  ; “Header parent” can't be completed. Turn that off in its details.","  next, next","in place parent => task:In place parent ;  ; Done. Moved to Tomorrow.","  next@2026-11-18+rec, next","re-entrant => task:Trigger ; done:Trigger,done:Other plain,nested:undefined/Other plain ; Completed “Trigger” | “Other header” can't be completed. Turn that off in its details. | Completed “Other plain”","  done, next, done","jira => task:Jira task ; done:Jira task ; Completed “Jira task”","jira closed => task:Jira done ; done:Jira done ; Completed “Jira done”","child one => task:Child one ; done:Child one ; Completed “Child one”","child two => task:Child two ; done:Child two ; Completed “Child two”","last action => task:Last action ; done:Last action ; Completed “Last action” | Completed project “Auto project”","  project archived","  jira toasts: PRJ-1 is still open in Jira.Also close in Jira","  later: done done:Last action,done:Auto parent","throwing veto: next","throwing in place: next@2026-11-18+rec"], "completeTask: vetoes, in-place repeats, subtasks first, Jira, successor copies, nested completions, return values");
  });

  await T("XO-42", async (p, ok, same) => {
    await PAUSE(p); await spyToasts(p);
    same(await p.ev(() => {
      const out = []; const D = today();
      const sig = () => Object.values(S.projects).filter(x => !x.deletedAt).map(x => x.name + ":" + (x.status || "active") + (x.start ? "@" + x.start : "") + "[" + projectTasks(x.id).map(t => t.title + "=" + t.status).join(",") + "]").join(" ") + " ; " + __xt.splice(0).join(" | ");
      const rp = createProject({ name: "Weekly", start: D, recurrence: { freq: "week", interval: 1, strategy: "strict" } }); createTask({ title: "Plan", status: "next", projectId: rp.id }); createTask({ title: "Dropped", status: "next", projectId: rp.id, cancelled: true });
      out.push("repeat => " + String(completeProject(rp.id)) + " ; " + sig());
      const np = createProject({ name: "Once" }); createTask({ title: "Ship", status: "next", projectId: np.id });
      out.push("once => " + String(completeProject(np.id)) + " ; " + sig());
      out.push("missing => " + String(completeProject("nope")) + " ; " + sig());
      const pp = createProject({ name: "Paused", recurrence: { freq: "week", interval: 1, paused: true } });
      out.push("paused => " + String(completeProject(pp.id)) + " ; " + sig());
      // reopen: the Obsidian write-back
      const ob = createTask({ title: "Vault task", status: "next", ext: { system: "obsidian", id: "n.md#3" } }); completeTask(ob.id); W5BUI.lastWb = null;
      out.push("reopen obsidian => " + String(reopenTask(ob.id)) + " ; " + S.tasks[ob.id].status + " wb " + (W5BUI.lastWb instanceof Promise));
      const pl = createTask({ title: "Plain reopen", status: "next" }); completeTask(pl.id); W5BUI.lastWb = null;
      out.push("reopen plain => " + String(reopenTask(pl.id)) + " ; " + S.tasks[pl.id].status + " wb " + (W5BUI.lastWb instanceof Promise) + " ; " + reopenTask("nope"));
      // trash with "Confirm before deleting": a delete key asks twice; clicks and confirmed calls go through
      __xt.length = 0; S.settings.confirmDelete = true;
      const tr = (k, id, opts) => { let r; const h = () => { try { r = trashTask(id, opts); } catch (e) { r = "threw"; } }; if (k) { document.addEventListener("keydown", h, { once: true }); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" })); } else h(); return String(r) + ":" + (S.tasks[id].deletedAt ? "trashed" : "kept"); };
      const x1 = createTask({ title: "Key delete", status: "next" }); const x2 = createTask({ title: "Click delete", status: "next" }); const x3 = createTask({ title: "Confirmed", status: "next" }); const x4 = createTask({ title: "Other key", status: "next" });
      out.push("trash => " + [tr(1, x1.id), tr(1, x4.id), tr(1, x1.id), tr(1, x1.id), tr(0, x2.id), tr(1, x3.id, { confirmed: true }), tr(1, x4.id)].join(",") + " ; " + __xt.splice(0).join(" | "));
      S.settings.confirmDelete = false; const x5 = createTask({ title: "Off", status: "next" }); out.push("trash off => " + tr(1, x5.id) + " ; " + __xt.splice(0).join(" | "));
      S.settings.confirmDelete = true; const x6 = createTask({ title: "Silent", status: "next" }); out.push("trash silent => " + tr(1, x6.id, { silent: true }) + " ; " + __xt.splice(0).join(" | "));
      const t0 = window.toast; window.toast = function (m) { if (/Press the key again/.test(String(m))) throw new Error("toast failed"); return t0.apply(this, arguments); };
      const x7 = createTask({ title: "Throwing", status: "next" }); let thr = ""; try { tr(1, x7.id); } catch (e) { thr = "threw"; } window.toast = t0; out.push("trash throwing toast => " + (S.tasks[x7.id].deletedAt ? "trashed" : "kept"));
      return out;
    }), ["repeat => undefined ; Weekly:archived@2026-11-17[Plan=done,Dropped=done] Weekly:active@2026-11-24[Plan=next] ; Completed project “Weekly” | Duplicated as “Weekly (Copy)” | Weekly repeats. The next one is ready for Nov 24.","once => undefined ; Weekly:archived@2026-11-17[Plan=done,Dropped=done] Weekly:active@2026-11-24[Plan=next] Once:archived[Ship=done] ; Completed project “Once”","missing => undefined ; Weekly:archived@2026-11-17[Plan=done,Dropped=done] Weekly:active@2026-11-24[Plan=next] Once:archived[Ship=done] ; ","paused => undefined ; Weekly:archived@2026-11-17[Plan=done,Dropped=done] Weekly:active@2026-11-24[Plan=next] Once:archived[Ship=done] Paused:archived[] ; Completed project “Paused”","reopen obsidian => undefined ; next wb true","reopen plain => undefined ; next wb false ; undefined","trash => undefined:kept,undefined:kept,undefined:kept,undefined:trashed,undefined:trashed,undefined:trashed,undefined:kept ; Press the key again to move “Key delete” to Trash | Press the key again to move “Other key” to Trash | Press the key again to move “Key delete” to Trash | Moved to Trash | Moved to Trash | Moved to Trash | Press the key again to move “Other key” to Trash","trash off => undefined:trashed ; Moved to Trash","trash silent => undefined:kept ; Press the key again to move “Silent” to Trash","trash throwing toast => kept"], "completeProject repeats, reopenTask write-back, trashTask confirm");
  });

  await T("XO-43", async (p, ok, same) => {
    await PAUSE(p); await spyToasts(p); await p.ev(() => Lazy.load("importers")); // trellis://paste: IOX.taskpaper (the "importers" Lazy group)
    same(await p.ev(() => {
      const out = []; const D = today();
      const mk = (title, o) => createTask(Object.assign({ title, status: "next" }, o));
      const sig = ts => ts.map(t => { const x = S.tasks[t.id]; return x.title + ":" + x.status + (x.myDay ? "/md" : "") + (x.starred ? "/*" : "") + (x.planned ? "/p" + x.planned : ""); }).join(",");
      const drop = (route, ts) => { __xt.length = 0; const r = dropOnStatus(ts.map(t => S.tasks[t.id]), route); const m = document.querySelector("#modalWrap form"); const res = route + " => " + r + " ; " + sig(ts) + " ; " + __xt.join(" | ") + (m ? " ; modal " + m.dataset.form : "") + " ; " + S.route; closeModal(); return res; };
      const a = mk("A", { status: "inbox" }); const b = mk("B"); const c = mk("C", { status: "someday" });
      ["next", "next", "waiting", "history", "inbox", "myday", "myday", "important", "today", "tomorrow", "upcoming", "calendar", "nowhere", "trash"].forEach(r => out.push(drop(r, [a, b, c])));
      go("inbox"); S.ui.calHand = null;
      // next-action prompt skips
      const nap = pj => { closeModal(); W6D.skippedPrompt = 0; nextActionPrompt(pj, null); const m = document.querySelector("#modalWrap form"); const r = (m ? m.dataset.do : "none") + " skipped " + W6D.skippedPrompt; closeModal(); return r; };
      const p1 = createProject({ name: "Normal" }); const p2 = createProject({ name: "Loose", singleActions: true }); const p3 = createProject({ name: "Fed", integration: "x" }); const p4 = createProject({ name: "Both", singleActions: true, integration: "x" });
      out.push("prompt => " + [p1, p2, p3, p4, null].map(nap).join(" | "));
      // URL actions
      const u = (a, prm) => { __xt.length = 0; const n0 = Object.keys(S.tasks).length; const r = trellisUrlAction(a, prm); return a + " => " + r + " +" + (Object.keys(S.tasks).length - n0) + " ; " + __xt.join(" | "); };
      // creating from a link needs the URL token or a paired link provider (js/core/url-scheme.js); the URL token runs at once
      const at = "0123456789abcdef01234567"; S.settings.urlToken = at;
      out.push(u("paste", { content: "- Buy milk\n- Call Ann @phone", target: "Errands", "auth-token": at }), u("paste", { content: "  ", "auth-token": at }), u("paste"), u("add", { title: "x" }), u("add", { title: "Thing", when: "today", "auth-token": at }), u("show", { id: "today" }), u("nope", {}));
      out.push("paste project: " + Object.values(S.projects).filter(x => x.name === "Errands").map(x => projectTasks(x.id).map(t => t.title + ":" + t.status).join(",")).join(""));
      const io = window.IOXUI.applyPlan; window.IOXUI.applyPlan = () => { throw new Error("bad plan"); }; out.push(u("paste", { content: "- Y", "auth-token": at })); window.IOXUI.applyPlan = io; S.settings.urlToken = null;
      return out;
    }), ["next => true ; A:next,B:next,C:next ; Moved 2 to Next action ; inbox","next => false ; A:next,B:next,C:next ;  ; inbox","waiting => true ; A:waiting,B:waiting,C:waiting ; Moved 3 to Waiting for ; inbox","history => true ; A:done,B:done,C:done ; Completed “A” | Completed “B” | Completed “C” | Moved 3 to Done ; inbox","inbox => true ; A:inbox,B:inbox,C:inbox ; Moved 3 to Inbox ; inbox","myday => true ; A:inbox/md,B:inbox/md,C:inbox/md ; Added 3 to My Day ; inbox","myday => false ; A:inbox/md,B:inbox/md,C:inbox/md ;  ; inbox","important => true ; A:inbox/md/*,B:inbox/md/*,C:inbox/md/* ; Marked 3 as important ; inbox","today => true ; A:next/md/*/p2026-11-17,B:next/md/*/p2026-11-17,C:next/md/*/p2026-11-17 ; Planned 3 tasks for today ; inbox","tomorrow => true ; A:next/md/*/p2026-11-18,B:next/md/*/p2026-11-18,C:next/md/*/p2026-11-18 ; Planned 3 tasks for tomorrow ; inbox","upcoming => true ; A:next/md/*/p2026-11-18,B:next/md/*/p2026-11-18,C:next/md/*/p2026-11-18 ;  ; modal fx-up-pick ; inbox","calendar => true ; A:next/md/*/p2026-11-18,B:next/md/*/p2026-11-18,C:next/md/*/p2026-11-18 ;  ; calendar-day-2026-11-17","nowhere => false ; A:next/md/*/p2026-11-18,B:next/md/*/p2026-11-18,C:next/md/*/p2026-11-18 ;  ; calendar-day-2026-11-17","trash => false ; A:next/md/*/p2026-11-18,B:next/md/*/p2026-11-18,C:next/md/*/p2026-11-18 ;  ; calendar-day-2026-11-17","prompt => nap-add skipped 0 | none skipped 0 | none skipped 1 | none skipped 1 | none skipped 0","paste => true +2 ; Pasted 2 tasks from TaskPaper","paste => true +0 ; The paste link has no TaskPaper text.","paste => true +0 ; Links can't add tasks until you allow the app that sends them. Pair it in Settings → Integrations → URL scheme → Link providers.","add => true +0 ; Links can't add tasks until you allow the app that sends them. Pair it in Settings → Integrations → URL scheme → Link providers.","add => true +1 ; Added “Thing”","show => true +0 ; ","nope => true +0 ; Trellis refused that link: unknown action.","paste project: Buy milk:next,Call Ann:next","paste => true +0 ; bad plan"], "drops on sidebar lists, next-action prompt skips, URL actions");
  });

  /* ---------- batch 6 (recorded on integ-v73 before converting) ---------- */
  await T("XO-44", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = [];
      const sig = () => {
        const f = document.querySelector("#modalWrap form");
        if (!f) return "no form: " + document.getElementById("modalWrap").innerHTML.replace(/\s+/g, " ").slice(0, 120);
        return (f.dataset.form || f.className) + ": " + [...f.querySelectorAll("label, .vx-fb-box, .row-btns, select[name=kind] option")].map(e => e.tagName === "OPTION" ? "opt:" + e.value + "=" + e.textContent : (e.className || e.tagName.toLowerCase()) + (e.querySelector("input[name], select[name]") ? "[" + [...e.querySelectorAll("input[name], select[name]")].filter(i => i.type !== "radio").map(i => i.name + (i.type === "checkbox" ? (i.checked ? "+" : "-") : "")).join(",") + "]" : "")).join(" | ");
      };
      const op = (label, fn) => { closeModal(); let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } out.push(label + " => " + String(r) + " ; " + sig()); };
      S.settings.projectAutoComplete = true; saveSettings();
      op("new project", () => ACT["new-project"]({ dataset: {} }));
      const pj = createProject({ name: "Loose", singleActions: true, autoComplete: false });
      op("edit project", () => ACT["edit-project"]({ dataset: { id: pj.id } }));
      S.settings.projectAutoComplete = false; saveSettings();
      const pj2 = createProject({ name: "Auto", autoComplete: true });
      op("edit auto project", () => ACT["edit-project"]({ dataset: { id: pj2.id } }));
      S.settings.areas = (S.settings.areas || []).concat([{ id: "xa1", name: "Home", color: "#CF3E33", tags: ["home", "health"] }]); saveSettings();
      op("new area", () => ACT["new-area"]());
      op("edit area", () => ACT["edit-area"]({ dataset: { id: "xa1" } }));
      OrgWs.add("Work");
      op("edit area, two workspaces", () => ACT["edit-area"]({ dataset: { id: "xa1" } }));
      op("add view", () => openModal(`<form class="stack pj-addview" data-form="pj-add-view"><select class="ctl" name="kind"><option value="list">List</option><option value="board">Board</option></select><div class="row-btns"></div></form>`));
      op("add view with calendar", () => openModal(`<form class="stack pj-addview" data-form="pj-add-view"><select class="ctl" name="kind"><option value="calendar">Cal</option></select></form>`));
      op("new filter", () => ACT["new-filter"]());
      op("plain", () => openModal("<p>Hello</p>"));
      op("no html", () => openModal());
      op("two args", () => openModal("<p>Two</p>", "extra"));
      // the project form opened again from its own HTML: each decoration once
      op("project twice", () => { ACT["edit-project"]({ dataset: { id: pj.id } }); return openModal(document.getElementById("modalWrap").querySelector(".modal").innerHTML); });
      closeModal();
      out.push("reflectionCard " + typeof window.reflectionCard + "/" + window.reflectionCard.length);
      return out;
    }), ["new project => undefined ; pj-project: lbl[name] | lbl[parentId] | lbl[areaId,newArea] | pj-sw pj-sw-area[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | lbl[identifier] | lbl[status] | lbl[flow] | lbl[start] | lbl[due] | lbl[reviewAt] | lbl[reviewN,reviewUnit] | lbl[tags] | lbl | pj-check w5d-single[w5dSingle-] | pj-check fd-auto[fdAuto+] | pj-check[favorite-] | row-btns","edit project => undefined ; pj-project: lbl[name] | lbl[parentId] | lbl[areaId,newArea] | pj-sw pj-sw-area[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | lbl[identifier] | lbl[status] | lbl[flow] | lbl[start] | lbl[due] | lbl[reviewAt] | lbl[reviewN,reviewUnit] | lbl[tags] | lbl | pj-check w5d-single[w5dSingle+] | pj-check fd-auto[fdAuto-] | pj-check[favorite-] | btn sm | row-btns","edit auto project => undefined ; pj-project: lbl[name] | lbl[parentId] | lbl[areaId,newArea] | pj-sw pj-sw-area[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | lbl[identifier] | lbl[status] | lbl[flow] | lbl[start] | lbl[due] | lbl[reviewAt] | lbl[reviewN,reviewUnit] | lbl[tags] | lbl | pj-check w5d-single[w5dSingle-] | pj-check fd-auto[fdAuto+] | pj-check[favorite-] | btn sm | row-btns","new area => undefined ; pj-area: lbl[name] | lbl w9d-parent[w9dParent] | lbl[oxtags] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | row-btns","edit area => undefined ; pj-area: lbl[name] | lbl[oxtags] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | row-btns","edit area, two workspaces => undefined ; pj-area: lbl[name] | lbl[oxtags] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | lbl ox-move-ws | row-btns","add view => undefined ; pj-add-view: opt:list=List | opt:board=Board | opt:calendar=Calendar | row-btns","add view with calendar => undefined ; pj-add-view: opt:calendar=Cal","new filter => undefined ; pj-filter: lbl[name] | lbl | vx-fb-box | lbl vx-fb-match | lbl | pj-check[includeNulls-] | pj-check[favorite-] | row-btns","plain => undefined ; no form: <div class=\"modal\" role=\"dialog\" aria-modal=\"true\" tabindex=\"-1\"><p>Hello</p></div>","no html => undefined ; no form: <div class=\"modal\" role=\"dialog\" aria-modal=\"true\" tabindex=\"-1\">undefined</div>","two args => undefined ; no form: <div class=\"modal\" role=\"dialog\" aria-modal=\"true\" tabindex=\"-1\"><p>Two</p></div>","project twice => undefined ; pj-project: lbl[name] | lbl[parentId] | lbl[areaId,newArea] | pj-sw pj-sw-area[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | pj-sw[] | lbl[identifier] | lbl[status] | lbl[flow] | lbl[start] | lbl[due] | lbl[reviewAt] | lbl[reviewN,reviewUnit] | lbl[tags] | lbl | pj-check w5d-single[w5dSingle+] | pj-check fd-auto[fdAuto-] | pj-check[favorite-] | btn sm | row-btns","reflectionCard function/2"]);
    same(await p.ev(async () => { const b = await window.reflectionCard("minimal", "Hello"); const c = await window.reflectionCard(); return [b && b.type, c && c.type]; }), ["image/png","image/png"], "reflection card blobs");
  });

  await T("XO-45", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = []; const log = [];
      const t1 = createTask({ title: "A", status: "next" }); const t2 = createTask({ title: "B", status: "next" });
      const clr = S.sel.clear.bind(S.sel); S.sel.clear = () => { log.push("clear@" + S.route.replace(/^project-.*/, "project-*") + "/w9u" + !!S.ui.w9uSel); clr(); };
      const inp = document.createElement("input"); inp.id = "xoIn";
      inp.addEventListener("blur", () => log.push("blur@" + S.route + " sel" + S.sel.size + " w9u" + !!S.ui.w9uSel + (window.__pj ? " view " + S.projects[__pj.id].viewId : "")));
      const focusIn = () => { document.getElementById("viewBody").appendChild(inp); inp.focus(); };
      const step = (label, fn) => { log.length = 0; let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } out.push(label + " => " + String(r) + " ; " + log.join(",") + " ; route " + S.route.replace(/^project-.*/, "project-*") + " sel " + S.sel.size + " w9u " + !!S.ui.w9uSel + " ae " + ((document.activeElement && document.activeElement.id) || "-")); };
      go("next");
      step("same route", () => { S.sel.add(t1.id); S.ui.w9uSel = true; focusIn(); return go("next"); });
      step("other route", () => { S.sel.add(t1.id); S.ui.w9uSel = true; focusIn(); return go("waiting"); });
      step("no selection", () => { S.ui.w9uSel = true; focusIn(); return go("inbox"); });
      step("focus outside", () => { S.sel.add(t2.id); document.body.appendChild(inp); inp.focus(); return go("next"); });
      const pj = createProject({ name: "Board proj" }); pj.views = [{ id: "v1", kind: "list", title: "List" }, { id: "v2", kind: "board", title: "Board" }]; pj.viewId = "v1"; saveProject(pj); window.__pj = pj;
      S.settings.defaultView = "board";
      step("project default view", () => { focusIn(); return go("project-" + pj.id); });
      S.settings.defaultView = null; inp.remove();
      step("to trash", () => { S.sel.add(t1.id); return go("trash"); });
      step("from trash", () => { S.sel.add(t2.id); return go("next"); });
      step("hash", () => { S.sel.add(t1.id); location.hash = "someday"; window.dispatchEvent(new HashChangeEvent("hashchange")); return S.sel.size; });
      step("nested", () => { const off = Hooks.on("render:after", () => { off(); go("inbox"); }); S.sel.add(t1.id); return go("next"); });
      S.sel.clear = clr;
      // toasts; save failures (reportSaveError → "save:failed") raise the banner instead (js/core/save-safety.js)
      const toastSig = () => { const ts = [...document.querySelectorAll("#toasts .toast")].map(x => x.textContent); document.getElementById("toasts").innerHTML = ""; const b = document.getElementById("w10u-savebar"); const r = ts.join("|") + " ; bar " + (b ? b.textContent : "none") + " ; failing " + W10U.saveState.failing + " quota " + W10U.saveState.quota; if (b) b.remove(); W10U.saveState.failing = false; W10U.saveState.quota = false; return r; };
      out.push("toast plain => " + String(toast("Hello")) + " ; " + toastSig());
      out.push("report saveFailed => " + String(reportSaveError(new Error("x"), "test")) + " ; " + toastSig());
      out.push("report quota => " + String(reportSaveError(new DOMException("q", "QuotaExceededError"), "test")) + " ; " + toastSig());
      out.push("toast undo => " + String(toast("Did it", () => {})) + " ; " + toastSig());
      out.push("toast non-string => " + String(toast(42)) + " ; " + toastSig());
      const g0 = document.getElementById; document.getElementById = function (id) { if (id === "w10u-savebar") throw new Error("dom"); return g0.call(document, id); };
      try { reportSaveError(new Error("x"), "test"); } catch (e) { out.push("report threw"); } document.getElementById = g0;
      out.push("report throwing banner => " + toastSig().split(" ; ")[0]);
      // settings saves re-send the push preferences 1.5 s later (js/platform/web-push-settings.js)
      const w = W10IUI; const a0 = w.prefsTimer; const r = saveSettings(); const a1 = w.prefsTimer; saveSettings(); const a2 = w.prefsTimer;
      let seen = null; Store.on("change", cs => { if (seen === "arm" && cs.ops.some(o => o.coll === "settings")) seen = w.prefsTimer === a2 ? "before the timer" : "after the timer"; });
      seen = "arm"; saveSettings(); out.push("saveSettings => " + String(r) + " ; timer " + (a1 !== a0) + " " + (a2 !== a1) + " ; change seen " + seen);
      return out;
    }), ["same route => undefined ;  ; route next sel 1 w9u true ae xoIn","other route => undefined ; blur@next sel1 w9utrue,clear@next/w9utrue,blur@next sel0 w9ufalse ; route waiting sel 0 w9u false ae -","no selection => undefined ; blur@waiting sel0 w9ufalse ; route inbox sel 0 w9u false ae -","focus outside => undefined ; clear@inbox/w9ufalse ; route next sel 0 w9u false ae xoIn","project default view => undefined ; blur@next sel0 w9ufalse view v1,blur@next sel0 w9ufalse view v2 ; route project-* sel 0 w9u false ae -","to trash => undefined ; clear@project-*/w9ufalse,clear@project-*/w9ufalse ; route trash sel 0 w9u false ae -","from trash => undefined ; clear@trash/w9ufalse,clear@trash/w9ufalse ; route next sel 0 w9u false ae -","hash => 0 ; clear@someday/w9ufalse ; route someday sel 0 w9u false ae -","nested => undefined ; clear@someday/w9ufalse ; route inbox sel 0 w9u false ae -","toast plain => undefined ; Hello ; bar none ; failing false quota false","report saveFailed => undefined ;  ; bar Your latest changes could not be saved. They are kept in this window for now. Check your storage or connection, then try again.Try again ; failing true quota false","report quota => undefined ;  ; bar Your latest changes could not be saved. Storage is full. Empty the trash or delete old tasks, then try again.Try again ; failing true quota true","toast undo => undefined ; Did itUndo ; bar none ; failing false quota false","toast non-string => undefined ; 42 ; bar none ; failing false quota false","report throwing banner => ","saveSettings => undefined ; timer true true ; change seen before the timer"]);
  });

  await T("XO-46", async (p, ok, same) => {
    same(await p.ev(() => {
      localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "xo", name: "XO", code: "console.log(1)", on: true }] }));
      OrgPlugins.sync(); const f = document.querySelector('#oxPluginHost iframe[data-plugin="xo"]'); const s = f ? f.srcdoc : "";
      const at = k => s.indexOf(k);
      const d = document.createElement("div"); d.innerHTML = GXUI._h.sourcesHTML();
      return ["frame " + !!f + " len " + s.length + " fnv " + W5B.fnv(s) + " lines " + s.split("\n").length, "order " + [at("t.projects.add="), at("t.tags="), at("T.hooks="), at("console.log(1)")].map(i => i > 0).join(",") + " " + (at("t.projects.add=") < at("T.hooks=")),
        "sources " + [...d.querySelectorAll("select[name=type] option")].map(o => o.value + "=" + o.textContent).join(" | ")];
    }), ["frame true len 5888 fnv gbubt2 lines 20","order true,true,true,true true","sources github=GitHub issues assigned to me | gitlab=GitLab issues assigned to me | mstodo=Microsoft To Do | outlookMail=Flagged email (Outlook) | planner=Microsoft Planner | gitea=Gitea issues assigned to me | redmine=Redmine issues assigned to me | jira=Jira issues assigned to me | openproject=OpenProject work packages assigned to me | azdo=Azure DevOps work items assigned to me | linear=Linear issues assigned to me | clickup=ClickUp tasks assigned to me | trello=Trello cards I'm a member of | deck=Nextcloud Deck cards assigned to me | youtrack=YouTrack: assigned to me | bugzilla=Bugzilla: assigned to me | pagure=Pagure: assigned to me | taiga=Taiga: assigned to me | phabricator=Phabricator: assigned to me | todoist=Todoist: assigned to me | kanboard=Kanboard: assigned to me | shortcut=Shortcut: assigned to me | trac=Trac: assigned to me"]);
  });

  await T("XO-47", async (p, ok, same) => {
    await PAUSE(p); await p.ev(() => Lazy.load("calsync")); // two-way calendar sync: the "calsync" Lazy group (at start-up once it is switched on)
    await p.ev(() => {
      window.__log = [];
      TrellisStorage.meta.patch("sync", { provider: "xo-mem", auto: true }); PX.syncConsent = true;
      window.pxRunSync = () => { __log.push("px run"); return Promise.resolve(); };
      S.settings.gxCal = { on: true, auto: true, consent: true, inbox: true }; saveSettings(); GXUI.calDebounceMs = 1000;
      GX.cal.run = async () => { __log.push("cal run"); return { created: 0, updatedRemote: 0, updatedLocal: 0, deletedRemote: 0, imported: 0, conflicts: 0, errors: [] }; };
      S.settings.people = [{ name: "Priya" }]; saveSettings();
      window.__px0 = pxEditTimer;
      Store.on("change", cs => cs.ops.forEach(op => {
        const r = op.rec; if (op.coll !== "tasks" || !r || !/^XO /.test(r.title || "")) return;
        const pj = S.projects[r.projectId]; const st = pj && pj.states ? (pj.states.find(s => s.id === r.state) || {}).name : "-";
        __log.push("stored " + r.title + " " + r.status + " state " + st + " cmt " + (r.comments || []).map(c => c.text + "@" + JSON.stringify(c.mentions || null)).join("/") + " px " + (pxEditTimer === __px0 ? "old" : "new")); __px0 = pxEditTimer;
      }));
    });
    const step = (label, fn) => p.ev(([label, src]) => { __log.length = 0; const px = pxEditTimer; __px0 = px; let r; try { r = (0, eval)("(" + src + ")")(); } catch (e) { r = "threw " + e.constructor.name; } return label + " => " + String(r) + " ; " + __log.join(" | ") + " ; px timer " + (pxEditTimer === px ? "same" : "new"); }, [label, String(fn)]);
    const later = async ms => { await p.clock.runFor(ms); return p.ev(() => "later: " + __log.splice(0).join(" | ")); };
    const out = [];
    out.push(await step("plain", () => { const t = createTask({ title: "XO plain", status: "next", due: today() + "T15:00" }); window.__t = t; __log.length = 0; return saveTask(t); }));
    out.push(await later(1100)); out.push(await later(30000));
    out.push(await step("plane", () => { const pj = createProject({ name: "Web" }); pj.states = Plane.defaultStates(newId); saveProject(pj); window.__pj = pj; const t = createTask({ title: "XO plane", status: "next", projectId: pj.id }); __log.length = 0; t.status = "someday"; saveTask(t); t.status = "waiting"; return saveTask(t); }));
    out.push(await step("plane complete", () => { const t = createTask({ title: "XO done", status: "next", projectId: __pj.id }); __log.length = 0; return String(!!completeTask(t.id)); }));
    out.push(await step("mention", () => { const t = __t; openDrawer(t.id); const ta = document.getElementById("d-cmt"); ta.value = "Ask @Priya today"; ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true })); return (S.tasks[t.id].comments || []).length; }));
    out.push(await step("no task", () => saveTask(null)));
    out.push(await step("debounced", () => { const t = createTask({ title: "XO later", status: "next" }); __log.length = 0; return saveTaskSoon(t); }));
    out.push(await later(500));
    out.push(await later(31000));
    same(out, ["plain => undefined ; stored XO plain next state - cmt  px new ; px timer new","later: stored XO plain next state - cmt  px new | cal run","later: px run | px run","plane => undefined ; stored XO plane someday state Backlog cmt  px new | stored XO plane waiting state Todo cmt  px new ; px timer new","plane complete => true ; stored XO done done state Done cmt  px new ; px timer new","mention => 1 ; stored XO plain next state - cmt Ask @Priya today@[\"Priya\"] px old ; px timer new","no task => threw TypeError ;  ; px timer same","debounced => undefined ;  ; px timer new","later: stored XO later next state - cmt  px new","later: cal run | px run | px run"]);
  });

  await T("XO-48", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = []; let before = 0, after = 0, body = 0;
      Hooks.on("render:before", () => before++); Hooks.on("render:after", () => after++); AFTER.push(() => body++);
      OrgWs.add("Work"); W5BUI.test.noReload = true;
      const bn = () => { const b = document.getElementById("w5bSandbox"); if (b) b.remove(); return !!b; };
      const cnt = () => { const r = `before ${before} after ${after} body ${body} banner ${bn()}`; before = after = body = 0; return r; };
      cnt();
      const step = (label, fn) => { let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } out.push(label + " => " + String(r) + " ; " + cnt()); };
      step("render", () => render());
      step("renderBody", () => renderBody());
      step("scope render", () => wsAllScope(() => render()));
      step("scope body", () => wsAllScope(() => renderBody()));
      step("without render", () => withoutRender(() => renderBody()));
      W5BUI.sandbox = true;
      step("sandbox render", () => render());
      step("sandbox scope render", () => wsAllScope(() => { render(); return "in scope " + !!document.getElementById("w5bSandbox"); }));
      W5BUI.sandbox = false; bn();
      // applySnapshot
      const plan = r => (r && typeof r === "object" ? Object.keys(r).map(k => k + ":" + (Array.isArray(r[k]) ? r[k].length : typeof r[k])).join(",") : String(r));
      const rec = (id, title, o) => Object.assign({ v: 2, id, title, status: "next", contexts: [], tags: [], createdAt: Date.now(), updatedAt: Date.now() + 9e5 }, o);
      const areas = () => allWorkspacesData().areas.map(a => a.name + "@" + (a.workspaceId ? OrgWs.name(a.workspaceId) : "-")).join(",");
      step("apply", () => { const s = buildSnapshot(); s.tasks.xa = rec("xa", "Remote A"); return plan(applySnapshot(s)) + " xa " + !!S.tasks.xa; });
      W5BUI.sandbox = true;
      step("sandbox apply", () => { const s = buildSnapshot(); s.tasks.xb = rec("xb", "Remote B"); return plan(applySnapshot(s)) + " xb " + !!S.tasks.xb; });
      W5BUI.sandbox = false; bn();
      step("apply nothing", () => { try { return plan(applySnapshot(null)); } catch (e) { return "threw"; } });
      const work = OrgWs.list().find(x => x.name === "Work").id;
      OrgWs.switchTo(work); S.settings.areas.push({ id: "a-off", name: "Office", color: "#CF3E33" }); saveSettings(); createTask({ title: "Work report", status: "next" }); OrgWs.switchTo("default");
      TrellisStorage.meta.set("wsConf", { [work]: { sync: "own" } });
      step("shared apply", () => { const s = buildSnapshot(); s.tasks.zz = rec("zz", "Old shared copy", { workspaceId: work }); s.tasks.xc = rec("xc", "Shared C"); s.settings.areas = (s.settings.areas || []).filter(a => a.workspaceId !== work).concat([{ id: "a-sh", name: "Shared area", color: "#123456" }]); return plan(applySnapshot(s, null)) + " zz " + !!S.tasks.zz + " xc " + !!S.tasks.xc + " areas " + areas(); });
      OrgWs.switchTo(work);
      step("iso apply", () => { const s = buildSnapshot(); s.tasks.iw = rec("iw", "Iso remote"); s.settings = Object.assign({}, s.settings, { areas: [{ id: "a-lab", name: "Lab", color: "#123456" }], dueSoonDays: 9 }); const r = applySnapshot(s, buildSnapshot()); const t = allWorkspacesData().tasks.find(x => x.id === "iw"); return plan(r) + " iw " + (t ? OrgWs.name(t.workspaceId || "default") : "none") + " dueSoon " + S.settings.dueSoonDays + " areas " + areas(); });
      step("after iso apply, a new task", () => { const t = createTask({ title: "Made after", status: "next" }); return OrgWs.name(t.workspaceId || "default"); });
      OrgWs.switchTo("default");
      return out;
    }), ["render => undefined ; before 1 after 1 body 1 banner false","renderBody => undefined ; before 0 after 0 body 1 banner false","scope render => undefined ; before 0 after 0 body 0 banner false","scope body => undefined ; before 0 after 0 body 0 banner false","without render => undefined ; before 0 after 0 body 0 banner false","sandbox render => undefined ; before 1 after 1 body 1 banner true","sandbox scope render => in scope true ; before 0 after 0 body 0 banner true","apply => putTasks:1,delTasks:0,putProjects:0,delProjects:0,putPages:0,delPages:0,settings:object xa true ; before 0 after 0 body 0 banner false","sandbox apply => putTasks:0,delTasks:0,putProjects:0,delProjects:0,putPages:0,delPages:0,settings:object xb false ; before 0 after 0 body 0 banner false","apply nothing => threw ; before 0 after 0 body 0 banner false","shared apply => putTasks:1,delTasks:0,putProjects:0,delProjects:0,putPages:0,delPages:0,settings:object zz false xc true areas Shared area@Personal,Office@Work ; before 2 after 2 body 2 banner false","iso apply => putTasks:1,delTasks:0,putProjects:0,delProjects:0,putPages:0,delPages:0,settings:object iw Work dueSoon 2 areas Shared area@Personal,Lab@Work ; before 1 after 1 body 1 banner false","after iso apply, a new task => Work ; before 0 after 0 body 0 banner false"]);
  });

  await T("XO-49", async (p, ok, same) => {
    await PAUSE(p);
    const out = [];
    out.push(...await p.ev(async () => {
      const o = []; W5BUI.test.noReload = true;
      const P = W10D.push;
      const T = TrellisSync.MemoryTransport();
      registerSyncProvider({ id: "xo-mem", label: "XO memory", kind: "files", sync: (local, ctx) => TrellisSync.runFileSync({ transport: T, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }) });
      TrellisStorage.meta.patch("sync", { provider: "xo-mem" });
      P.lastStats = "x"; const r0 = await syncNow().then(r => "ok " + Object.keys(r || {}).join(","), e => "rejected " + (e && e.code)); o.push("syncNow => " + r0 + " ; lastStats " + (P.lastStats && typeof P.lastStats));
      S.settings.digests = { morning: "06:00" }; saveSettings(); S.alerts = [];
      o.push("checkReminders => " + checkReminders() + " ; alerts " + S.alerts.map(a => a.type).join(","));
      const n0 = recoverySnapshots().length; const rs = recoverySnapshot("XO real"); o.push("recoverySnapshot => " + (rs && rs.label) + " +" + (recoverySnapshots().length - n0));
      const real = store;
      W5BUI.enterSandbox();
      o.push("sandbox store " + store.kind + " real " + (W5BUI.realStore === real) + " " + (TrellisStorage.current === real) + " flag " + W5BUI.sandbox + " " + window.W5B_SANDBOX);
      P.lastStats = "x"; let res; try { res = await syncNow("xo-mem").then(() => "ok", e => "rejected " + e.code + " " + e.message); } catch (e) { res = "threw"; }
      o.push("sandbox syncNow => " + res + " ; lastStats " + P.lastStats);
      const n1 = recoverySnapshots().length;
      o.push("sandbox recoverySnapshot => " + recoverySnapshot("XO sandbox") + " +" + (recoverySnapshots().length - n1));
      o.push("sandbox take => " + recoverySnapshots.take("XO take") + " +" + (recoverySnapshots().length - n1));
      const t0 = document.querySelectorAll(".toast").length; ACT["rec-take"]();
      o.push("sandbox rec-take => +" + (recoverySnapshots().length - n1) + " toast " + [...document.querySelectorAll(".toast")].slice(t0).map(x => x.textContent.trim()).join("|"));
      const dl = CAP.downloads; CAP.downloads = { save: async () => {} }; try { await ACT["export-tasknotes"](); } finally { CAP.downloads = dl; }
      o.push("sandbox TaskNotes export => +" + (recoverySnapshots().length - n1));
      S.settings.digests = { morning: "06:00" }; S.settings.digestFired = {}; S.alerts = [];
      o.push("sandbox checkReminders => " + checkReminders() + " ; alerts " + S.alerts.map(a => a.type).join(","));
      document.dispatchEvent(new Event("visibilitychange")); o.push("sandbox visible => alerts " + S.alerts.map(a => a.type).join(","));
      return o;
    }));
    await p.clock.runFor(15100);
    out.push(await p.ev(() => "sandbox after the timer => alerts " + S.alerts.map(a => a.type).join(",")));
    same(out, ["syncNow => ok merged,stats,devices,skipped,delta ; lastStats object","checkReminders => undefined ; alerts digest","recoverySnapshot => XO real +1","sandbox store sandbox real true true flag true true","sandbox syncNow => rejected sandbox Sync is off in the sandbox. ; lastStats x","sandbox recoverySnapshot => null +0","sandbox take => null +0","sandbox rec-take => +0 toast Snapshots are off in the sandbox.","sandbox TaskNotes export => +0","sandbox checkReminders => undefined ; alerts ","sandbox visible => alerts ","sandbox after the timer => alerts "]);
  });

  await T("XO-49b", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = []; let before = 0; Hooks.on("render:before", () => before++);
      W5BUI.test.noReload = true; OrgWs.add("Work");
      const step = (label, fn) => { let r; before = 0; try { r = fn(); } catch (e) { r = "threw " + e.message; } out.push(label + " => " + String(r) + " ; before " + before); };
      const rec = (id, title) => ({ v: 2, id, title, status: "next", contexts: [], tags: [], createdAt: Date.now(), updatedAt: Date.now() + 9e5 });
      const act = OrgWs.active; OrgWs.active = () => { throw new Error("boom"); };
      step("apply, isolation throws", () => { const s = buildSnapshot(); s.tasks.xt = rec("xt", "Remote T"); try { return String(applySnapshot(s)); } finally { out.push("xt applied " + !!S.tasks.xt); } });
      OrgWs.active = act;
      const t0 = I18n.t; let shown = 0; const n0 = document.querySelectorAll(".toast").length;
      I18n.t = () => { throw new Error("tx boom"); };
      step("toast, translation throws", () => { try { return String(toast("XO hello")); } finally { I18n.t = t0; shown = document.querySelectorAll(".toast").length - n0; } });
      out.push("toasts shown " + shown);
      return out;
    }), ["xt applied false","apply, isolation throws => threw boom ; before 0","toast, translation throws => undefined ; before 0","toasts shown 1"]);
  });

  /* Batch 7: render passes and memos (js/core/render-perf.js), the sanitiser's final passes, redaction */
  const XO_HOSTILE = [
    "<script>alert(1)</script>after", "<img src=x onerror=alert(1)>", "<a href=\"javascript:alert(1)\">j</a>", "<a href=\" JaVa&#x09;ScRiPt:alert(1)\">k</a>",
    "<a href=\"data:text/html,<script>alert(1)</script>\">d</a>", "<iframe src=\"https://evil.test/\"></iframe>", "<iframe srcdoc=\"<script>alert(1)</script>\"></iframe>",
    "<svg onload=alert(1)><circle r=2></circle></svg>", "<math><mi xlink:href=\"javascript:alert(1)\">x</mi></math>", "<style>body{display:none}</style>s",
    "<div style=\"position:fixed;top:0;left:0;width:100%;background:url(https://t.test/b)\">o</div>", "<object data=\"data:text/html,x\"></object><embed src=\"javascript:1\">",
    "<base href=\"https://evil.test/\"><meta http-equiv=\"refresh\" content=\"0;url=https://evil.test\"><link rel=\"import\" href=\"https://evil.test\">",
    "<form action=\"javascript:1\"><input formaction=\"javascript:2\" type=\"submit\"><input type=\"checkbox\" checked></form>",
    "<video poster=\"javascript:1\" src=\"https://t.test/v.mp4\" autoplay></video><audio src=\"https://t.test/a.mp3\" autoplay></audio>",
    "<img src=\"https://t.test/p.png\" srcset=\"https://t.test/a.png 1x\"><a href=\"data:image/png;base64,AAAA\">pic</a>",
    "<details open ontoggle=alert(1)><summary>s</summary>x</details><input type=\"image\" src=\"https://t.test/i.png\">",
    "<p id=\"toasts\" class=\"toast afe-c-red\">id</p><a href=\"https://ok.test/\" target=\"_blank\">ok</a><a href=\"/rel\">rel</a><a href=\"mailto:a@b.test\">m</a>",
    "<div data-act=\"nav\" data-route=\"settings\">click</div><button onclick=\"alert(1)\" data-act=\"x\">b</button>",
    "<!-- c --><noscript><img src=x onerror=1></noscript><picture><source srcset=\"https://t.test/s.png\"><img src=\"https://t.test/y.png\"></picture>",
    "<a ping=\"https://t.test/p\" href=\"https://t.test/y\">ping</a><x-foo onclick=\"1\">xf</x-foo><template><img src=x onerror=1></template>",
    "<a href=\"vbscript:msgbox(1)\">v</a><a href=\"attachment:att1\">att</a><a href=\"blob:https://x.test/1\">b</a><img src=\"data:image/svg+xml;base64,PHN2Zz4=\">",
  ];
  const XO_MD = ["[x](javascript:alert(1)) and [y](https://ok.test)", "[[task:NOPE|gone]] **b** <b onclick=1>raw</b>", "```\n<script>alert(1)</script>\n```", "- [ ] <img src=x onerror=1> task", "> <a href=\"javascript:1\">q</a>"];
  // raw HTML straight into the final passes: an outermost MD_LAYERS layer that skips the core renderer for "RAW:" sources
  const xoRawLayer = p => p.ev(() => { MD_LAYERS.push((src, inner) => (typeof src === "string" && src.startsWith("RAW:") ? src.slice(4) : inner(src))); });
  const xoMdAll = p => p.ev(([H, M]) => { const r = s => { try { return notesMarkdownHTML(s); } catch (e) { return "threw " + e.message; } }; return [mdLibs() ? "libs" : "fallback"].concat(H.map(h => r("RAW:" + h)), H.map(h => r(h)), M.map(r)); }, [XO_HOSTILE, XO_MD]);
  const xoMdThrows = p => p.ev(() => {
    const out = []; const TS = window.TrellisSafe; const r = s => { try { return "ok " + notesMarkdownHTML(s); } catch (e) { return "threw " + e.message; } };
    const c0 = TS.cleanStyles; TS.cleanStyles = () => { throw new Error("styles"); }; out.push("cleanStyles throws => " + r("RAW:<p style=\"color:red\">x</p>")); TS.cleanStyles = c0;
    const u0 = TS.url; TS.url = () => { throw new Error("url"); }; out.push("url throws => " + r("RAW:<a href=\"https://x.test\">x</a>")); out.push("url throws, no link => " + r("RAW:<p>plain</p>")); TS.url = u0;
    const off = Pipes.add("md:html", () => { throw new Error("md:html"); }); out.push("md:html stage throws => " + r("plain *text*")); off();
    MD_LAYERS.push(() => { throw new Error("layer"); }); out.push("a layer throws => " + r("x")); MD_LAYERS.pop();
    MD_LAYERS.push((src, inner) => (src === "NEST" ? "<div class=\"nest\">" + notesMarkdownHTML("RAW:<img src=x onerror=1><a href=\"javascript:1\">n</a>") + "</div><script>1</script>" : inner(src))); out.push("nested => " + r("NEST")); MD_LAYERS.pop();
    const t0 = window.TrellisSafe; window.TrellisSafe = undefined; out.push("no TrellisSafe => " + r("RAW:<p style=\"color:red\">s</p><video src=\"https://t.test/v\"></video><picture></picture>")); window.TrellisSafe = t0;
    window.TrellisSpaces = { holdImages: () => true }; out.push("space holds images => " + r("RAW:<img src=\"https://t.test/i.png\" alt=\"A\"><img src=\"http://localhost:1/i.png\">"));
    window.TrellisSpaces = { holdImages: () => { throw new Error("hold"); } }; out.push("holdImages throws => " + r("RAW:<img src=\"https://t.test/i.png\">")); delete window.TrellisSpaces;
    out.push("non-string => " + r(42) + " | " + r(null) + " | " + r({ toString: () => "obj" }));
    return out;
  });

  await T("XO-50", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = []; const log = [];
      const st = () => ALL_MEMO.on + "/" + W11P.pass + (ALL_MEMO.list ? "+" : "-");
      ["render:guard", "render:before", "render:after", "render:end", "body:guard", "task:save", "task:saved", "task:beforeTrash", "snapshot:apply", "snapshot:applied"].forEach(k => { Hooks.on(k, () => { log.push(k + "<" + st()); }, -1e6); Hooks.on(k, () => { log.push(k + ">" + st()); }, 1e6); });
      SIDE_AFTER.push(() => log.push("side " + st())); AFTER.push(() => log.push("after " + st())); DRAWER_AFTER.push(() => log.push("drawer " + st()));
      const step = (label, fn) => { log.length = 0; let r; try { r = fn(); } catch (e) { r = "threw " + (e && e.constructor.name); } out.push(label + " => " + (r && typeof r === "object" ? "obj" : String(r)) + " ; " + log.join(",") + " ; now " + st()); };
      const t = createTask({ title: "Pass task", status: "inbox" }); go("inbox");
      step("render", () => render());
      step("renderBody", () => renderBody());
      step("renderSide", () => renderSide());
      openDrawer(t.id); step("renderDrawer", () => renderDrawer()); closeDrawer();
      step("withoutRender body", () => withoutRender(() => renderBody()));
      // counts are memoised within a pass: a change made without a writer is not seen until a writer drops the memo
      step("counts in a pass", () => { let r = ""; const off = Hooks.on("render:before", () => { const a = counts().inbox; S.tasks[t.id].status = "next"; const b = counts().inbox; const l1 = all().length; saveTask(S.tasks[t.id]); const c = counts().inbox; S.tasks[t.id].status = "inbox"; const d = counts().inbox; trashTask(t.id); const e = counts().inbox; restoreTask(t.id); r = [a, b, c, d, e, l1].join("/") + " " + st(); }); render(); off(); return r; });
      step("counts outside", () => { const a = counts().inbox; S.tasks[t.id].status = "next"; const b = counts().inbox; S.tasks[t.id].status = "inbox"; return a + "/" + b; });
      step("all() in a pass", () => { let r = ""; const off = Hooks.on("render:before", () => { const a = all(); const b = all(); createTask({ title: "Mid pass", status: "inbox" }); const c = all(); r = (a !== b) + " " + (a.length === b.length) + " " + (c.length - a.length) + " " + st(); }); render(); off(); return r; });
      step("nested pass", () => { let r = ""; const off = Hooks.on("render:before", () => { off(); renderBody(); r = "inner " + st(); }); render(); return r; });
      step("writer inside a scope", () => inAllWorkspaces(() => { saveTask(S.tasks[t.id]); return "scope " + st(); }));
      step("wsAllScope value", () => wsAllScope(() => 42));
      step("inAllWorkspaces throws", () => inAllWorkspaces(() => { throw new RangeError("x"); }));
      step("saveTask throws in a pass", () => { let r = ""; const off = Hooks.on("render:before", () => { all(); try { saveTask(null); } catch (e) { r = "caught " + st(); } }); render(); off(); return r; });
      step("render throws", () => { const s0 = S.settings; S.settings = null; try { return render(); } finally { S.settings = s0; } });
      step("persistTask", () => persistTask(S.tasks[t.id]));
      step("saveTaskSoon", () => saveTaskSoon(S.tasks[t.id]));
      step("createTask", () => createTask({ title: "Made", status: "next" }).title);
      step("trashTask", () => trashTask(t.id));
      step("restoreTask", () => restoreTask(t.id));
      step("purgeTask", () => { const x = createTask({ title: "Gone", status: "next" }); log.length = 0; return purgeTask(x.id); });
      step("migrateIfNeeded", () => migrateIfNeeded());
      step("applySnapshot", () => { const s = buildSnapshot(); return Object.keys(applySnapshot(s) || {}).join(","); });
      return out;
    }), ["render => undefined ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,render:before>1/1-,side 2/2+,body:guard<2/2+,body:guard>2/2+,after 2/2+,render:after<1/1+,render:after>1/1+,render:end<1/1+,render:end>1/1+ ; now 0/0-","renderBody => undefined ; body:guard<1/1-,body:guard>1/1-,after 1/1+ ; now 0/0-","renderSide => undefined ; side 1/1+ ; now 0/0-","renderDrawer => undefined ; drawer 1/1+ ; now 0/0-","withoutRender body => undefined ;  ; now 0/0-","counts in a pass => 1/1/0/0/0/1 1/1- ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,task:save<1/1-,task:save>1/1-,task:saved<1/1-,task:saved>1/1-,task:beforeTrash<1/1-,task:beforeTrash>1/1-,task:save<1/1-,task:save>1/1-,task:saved<1/1-,task:saved>1/1-,task:save<1/1-,task:save>1/1-,task:saved<1/1-,task:saved>1/1-,render:before>1/1-,side 2/2+,body:guard<2/2+,body:guard>2/2+,after 2/2+,render:after<1/1+,render:after>1/1+,render:end<1/1+,render:end>1/1+ ; now 0/0-","counts outside => 1/0 ;  ; now 0/0-","all() in a pass => true true 1 1/1+ ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,task:save<1/1-,task:save>1/1-,task:saved<1/1-,task:saved>1/1-,render:before>1/1+,side 2/2+,body:guard<2/2+,body:guard>2/2+,after 2/2+,render:after<1/1+,render:after>1/1+,render:end<1/1+,render:end>1/1+ ; now 0/0-","nested pass => inner 1/1+ ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,body:guard<2/2-,body:guard>2/2-,after 2/2+,render:before>1/1+,side 2/2+,body:guard<2/2+,body:guard>2/2+,after 2/2+,render:after<1/1+,render:after>1/1+,render:end<1/1+,render:end>1/1+ ; now 0/0-","writer inside a scope => scope 0/0- ; task:save<0/0-,task:save>0/0-,task:saved<0/0-,task:saved>0/0- ; now 0/0-","wsAllScope value => 42 ;  ; now 0/0-","inAllWorkspaces throws => threw RangeError ;  ; now 0/0-","saveTask throws in a pass => caught 1/1- ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,task:save<1/1-,task:save>1/1-,render:before>1/1-,side 2/2+,body:guard<2/2+,body:guard>2/2+,after 2/2+,render:after<1/1+,render:after>1/1+,render:end<1/1+,render:end>1/1+ ; now 0/0-","render throws => threw TypeError ; render:guard<1/1-,render:guard>1/1-,render:before<1/1-,render:before>1/1- ; now 0/0-","persistTask => undefined ;  ; now 0/0-","saveTaskSoon => undefined ;  ; now 0/0-","createTask => Made ; task:save<0/0-,task:save>0/0-,task:saved<0/0-,task:saved>0/0- ; now 0/0-","trashTask => undefined ; task:beforeTrash<0/0-,task:beforeTrash>0/0-,task:save<0/0-,task:save>0/0-,task:saved<0/0-,task:saved>0/0- ; now 0/0-","restoreTask => undefined ; task:save<0/0-,task:save>0/0-,task:saved<0/0-,task:saved>0/0- ; now 0/0-","purgeTask => undefined ;  ; now 0/0-","migrateIfNeeded => undefined ;  ; now 0/0-","applySnapshot => putTasks,delTasks,putProjects,delProjects,putPages,delPages,settings ; snapshot:apply<0/0-,snapshot:apply>0/0-,snapshot:applied<0/0-,snapshot:applied>0/0- ; now 0/0-"], "passes, memos, writers, return values and throws");
  });

  await T("XO-51", async (p, ok, same) => {
    await PAUSE(p); await norm(p);
    same(await p.ev(() => {
      const out = [];
      for (let i = 0; i < 300; i++) createTask({ title: "Row " + String(i).padStart(3, "0"), status: "next" });
      lpSet("sort:next", "title"); go("next"); render();
      const sig = () => { const ph = document.querySelectorAll("#viewBody .w11p-ph"); const full = document.querySelectorAll("#viewBody .row:not(.w11p-ph)"); return "light " + ph.length + " full " + full.length + " stats " + JSON.stringify(W11P.stats); };
      out.push("windowed: " + sig());
      const t250 = all().find(t => t.title === "Row 250");
      out.push("rowHTML outside a body: " + /w11p-ph/.test(rowHTML(t250)) + " " + typeof rowHTML(t250, { depth: 2 }));
      S.openId = t250.id; renderBody(); out.push("open row kept full: " + !!document.querySelector(`#viewBody .row[data-id="${t250.id}"]:not(.w11p-ph)`) + " " + sig()); S.openId = null;
      let guards = 0; const off = Hooks.on("body:guard", () => { guards++; }); withoutRender(() => renderBody()); out.push("withoutRender: guards " + guards); renderBody(); out.push("plain: guards " + guards); off();
      renderBody();
      S.kb = 149; const r = kbMove(1); const kb = document.querySelector("#viewBody .row.kb"); out.push("kbMove => " + String(r) + " ; kb row light " + kb.classList.contains("w11p-ph") + " title " + (kb.querySelector(".row-title") || {}).textContent + " " + sig());
      S.kb = 200; kbMove(1); const kb2 = document.querySelector("#viewBody .row.kb"); out.push("kbMove far => kb row light " + kb2.classList.contains("w11p-ph") + " title " + (kb2.querySelector(".row-title") || {}).textContent);
      renderSide(); out.push("side: light " + document.querySelectorAll("#side .w11p-ph").length);
      out.push("hydrateAll " + W11P.hydrateAll() + " " + sig());
      return out;
    }), ["windowed: light 150 full 150 stats {\"passes\":0,\"light\":300,\"hydrated\":0}","rowHTML outside a body: false string","open row kept full: true light 149 full 151 stats {\"passes\":0,\"light\":449,\"hydrated\":0}","withoutRender: guards 0","plain: guards 1","kbMove => undefined ; kb row light false title Row 150 light 149 full 151 stats {\"passes\":0,\"light\":749,\"hydrated\":1}","kbMove far => kb row light false title Row 201","side: light 0","hydrateAll 148 light 0 full 300 stats {\"passes\":0,\"light\":749,\"hydrated\":150}"], "windowed list, kbMove, sidebar");
  });

  await T("XO-52", async (p, ok, same) => {
    await norm(p); await xoRawLayer(p); await p.wait();
    same(await xoMdAll(p), ["fallback","after","<img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","<a>j</a>","<a>k</a>","<a>d</a>","","","<svg><circle r=\"2\"></circle></svg>","<math><mi>x</mi></math>","s","<div style=\"top:0;left:0;width:100%\">o</div>","","","<form><input type=\"submit\"><input type=\"checkbox\" checked=\"\"></form>","<video src=\"https://t.test/v.mp4\" preload=\"none\" controls=\"\"></video><audio src=\"https://t.test/a.mp3\" preload=\"none\" controls=\"\"></audio>","<img src=\"https://t.test/p.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a href=\"#\" data-act=\"att-open\" data-src=\"data:image/png;base64,AAAA\">pic</a>","<details open=\"\"><summary>s</summary>x</details>","<p id=\"toasts\" class=\"toast afe-c-red\">id</p><a href=\"https://ok.test/\" target=\"_blank\" rel=\"noopener noreferrer\">ok</a><a>rel</a><a href=\"mailto:a@b.test\" rel=\"noopener noreferrer\">m</a>","<div data-act=\"nav\" data-route=\"settings\">click</div><button data-act=\"x\">b</button>","<!-- c --><picture><img src=\"https://t.test/y.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\"></picture>","<a href=\"https://t.test/y\" rel=\"noopener noreferrer\">ping</a><x-foo>xf</x-foo><template><img src=\"x\" onerror=\"1\"></template>","<a>v</a><a href=\"attachment:att1\" rel=\"noopener noreferrer\">att</a><a href=\"blob:https://x.test/1\" rel=\"noopener noreferrer\">b</a><img referrerpolicy=\"no-referrer\" loading=\"lazy\">","<p>&lt;script&gt;alert(1)&lt;/script&gt;after</p>","<p>&lt;img src=x onerror=alert(1)&gt;</p>","<p>&lt;a href=\"javascript:alert(1)\"&gt;j&lt;/a&gt;</p>","<p>&lt;a href=\" JaVa&amp;#x09;ScRiPt:alert(1)\"&gt;k&lt;/a&gt;</p>","<p>&lt;a href=\"data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;\"&gt;d&lt;/a&gt;</p>","<p>&lt;iframe src=\"https://evil.test/\"&gt;&lt;/iframe&gt;</p>","<p>&lt;iframe srcdoc=\"&lt;script&gt;alert(1)&lt;/script&gt;\"&gt;&lt;/iframe&gt;</p>","<p>&lt;svg onload=alert(1)&gt;&lt;circle r=2&gt;&lt;/circle&gt;&lt;/svg&gt;</p>","<p>&lt;math&gt;&lt;mi xlink:href=\"javascript:alert(1)\"&gt;x&lt;/mi&gt;&lt;/math&gt;</p>","<p>&lt;style&gt;body{display:none}&lt;/style&gt;s</p>","<p>&lt;div style=\"position:fixed;top:0;left:0;width:100%;background:url(<a href=\"https://t.test/b\" target=\"_blank\" rel=\"noopener noreferrer\">https://t.test/b</a>)\"&gt;o&lt;/div&gt;</p>","<p>&lt;object data=\"data:text/html,x\"&gt;&lt;/object&gt;&lt;embed src=\"javascript:1\"&gt;</p>","<p>&lt;base href=\"https://evil.test/\"&gt;&lt;meta http-equiv=\"refresh\" content=\"0;url=https://evil.test\"&gt;&lt;link rel=\"import\" href=\"https://evil.test\"&gt;</p>","<p>&lt;form action=\"javascript:1\"&gt;&lt;input formaction=\"javascript:2\" type=\"submit\"&gt;&lt;input type=\"checkbox\" checked&gt;&lt;/form&gt;</p>","<p>&lt;video poster=\"javascript:1\" src=\"https://t.test/v.mp4\" autoplay&gt;&lt;/video&gt;&lt;audio src=\"https://t.test/a.mp3\" autoplay&gt;&lt;/audio&gt;</p>","<p>&lt;img src=\"https://t.test/p.png\" srcset=\"https://t.test/a.png 1x\"&gt;&lt;a href=\"data:image/png;base64,AAAA\"&gt;pic&lt;/a&gt;</p>","<details class=\"afe-toggle\" open=\"\"><summary><span class=\"afe-sum\">s</span></summary><div class=\"afe-tg-body\"></div></details>","<p>&lt;p id=\"toasts\" class=\"toast afe-c-red\"&gt;id&lt;/p&gt;&lt;a href=\"https://ok.test/\" target=\"_blank\"&gt;ok&lt;/a&gt;&lt;a href=\"/rel\"&gt;rel&lt;/a&gt;&lt;a href=\"mailto:a@b.test\"&gt;m&lt;/a&gt;</p>","<p>&lt;div data-act=\"nav\" data-route=\"settings\"&gt;click&lt;/div&gt;&lt;button onclick=\"alert(1)\" data-act=\"x\"&gt;b&lt;/button&gt;</p>","<p>&lt;!-- c --&gt;&lt;noscript&gt;&lt;img src=x onerror=1&gt;&lt;/noscript&gt;&lt;picture&gt;&lt;source srcset=\"https://t.test/s.png\"&gt;&lt;img src=\"https://t.test/y.png\"&gt;&lt;/picture&gt;</p>","<p>&lt;a ping=\"https://t.test/p\" href=\"https://t.test/y\"&gt;ping&lt;/a&gt;&lt;x-foo onclick=\"1\"&gt;xf&lt;/x-foo&gt;&lt;template&gt;&lt;img src=x onerror=1&gt;&lt;/template&gt;</p>","<p>&lt;a href=\"vbscript:msgbox(1)\"&gt;v&lt;/a&gt;&lt;a href=\"attachment:att1\"&gt;att&lt;/a&gt;&lt;a href=\"blob:https://x.test/1\"&gt;b&lt;/a&gt;&lt;img src=\"data:image/svg+xml;base64,PHN2Zz4=\"&gt;</p>","<p>x) and <a href=\"https://ok.test\" target=\"_blank\" rel=\"noopener noreferrer\">y</a></p>","<p><span class=\"md-link gone\" title=\"This task no longer exists\">gone</span> <strong>b</strong> &lt;b onclick=1&gt;raw&lt;/b&gt;</p>","<div class=\"afe-code\" data-lang=\"\"><div class=\"afe-code-bar\"><span class=\"afe-code-l\">Plain text</span><button type=\"button\" class=\"afe-code-copy\">Copy</button></div><pre spellcheck=\"false\"><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre></div>","<ul><li class=\"ux-task\"><input type=\"checkbox\" disabled=\"\" aria-readonly=\"true\">&lt;img src=x onerror=1&gt; task</li></ul>","<blockquote><p>&lt;a href=\"javascript:1\"&gt;q&lt;/a&gt;</p></blockquote>"], "hostile HTML and Markdown, fallback renderer");
    same(await xoMdThrows(p), ["cleanStyles throws => threw styles","url throws => threw url","url throws, no link => ok <p>plain</p>","md:html stage throws => ok <p>plain <em>text</em></p>","a layer throws => threw layer","nested => ok <div class=\"nest\"><img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a>n</a></div>","no TrellisSafe => ok <p>s</p>","space holds images => ok <img src=\"https://t.test/i.png\" alt=\"A\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><img src=\"http://localhost:1/i.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","holdImages throws => ok <img src=\"https://t.test/i.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","non-string => ok <p>42</p> | ok  | ok <p>obj</p>"], "throwing and nested final passes");
  });

  await T("XO-53", async (p, ok, same) => {
    if (!require("fs").existsSync(VENDOR("marked.min.js"))) { console.log("  skip - XO-53: no app/vendor"); return; }
    await norm(p); await xoRawLayer(p); await p.wait();
    same(await xoMdAll(p), ["libs","after","<img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","<a>j</a>","<a>k</a>","<a>d</a>","","","<svg><circle r=\"2\"></circle></svg>","<math><mi>x</mi></math>","s","<div style=\"top:0;left:0;width:100%\">o</div>","","","<form><input type=\"submit\"><input type=\"checkbox\" checked=\"\"></form>","<video src=\"https://t.test/v.mp4\" preload=\"none\" controls=\"\"></video><audio src=\"https://t.test/a.mp3\" preload=\"none\" controls=\"\"></audio>","<img src=\"https://t.test/p.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a href=\"#\" data-act=\"att-open\" data-src=\"data:image/png;base64,AAAA\">pic</a>","<details open=\"\"><summary>s</summary>x</details>","<p id=\"toasts\" class=\"toast afe-c-red\">id</p><a href=\"https://ok.test/\" target=\"_blank\" rel=\"noopener noreferrer\">ok</a><a>rel</a><a href=\"mailto:a@b.test\" rel=\"noopener noreferrer\">m</a>","<div data-act=\"nav\" data-route=\"settings\">click</div><button data-act=\"x\">b</button>","<!-- c --><picture><img src=\"https://t.test/y.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\"></picture>","<a href=\"https://t.test/y\" rel=\"noopener noreferrer\">ping</a><x-foo>xf</x-foo><template><img src=\"x\" onerror=\"1\"></template>","<a>v</a><a href=\"attachment:att1\" rel=\"noopener noreferrer\">att</a><a href=\"blob:https://x.test/1\" rel=\"noopener noreferrer\">b</a><img referrerpolicy=\"no-referrer\" loading=\"lazy\">","after","<img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","<p><a>j</a></p>\n","<p><a>k</a></p>\n","<p><a>d</a></p>\n","","","<p></p>\n","<p></p>\n","s","<div>o</div>","<p></p>\n","","<input type=\"submit\" disabled=\"\" aria-readonly=\"true\"><input type=\"checkbox\" checked=\"\" disabled=\"\" aria-readonly=\"true\">","<p><video src=\"https://t.test/v.mp4\" preload=\"none\" controls=\"\"></video><audio src=\"https://t.test/a.mp3\" preload=\"none\" controls=\"\"></audio></p>\n","<p><img src=\"https://t.test/p.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a>pic</a></p>\n","<details class=\"afe-toggle\" open=\"\"><summary><span class=\"afe-sum\">s</span></summary><div class=\"afe-tg-body\"></div></details>","<p class=\"afe-c-red\" id=\"user-content-toasts\">id</p><a href=\"https://ok.test/\" target=\"_blank\" rel=\"noopener noreferrer\">ok</a><a target=\"_blank\" rel=\"noopener noreferrer\">rel</a><a href=\"mailto:a@b.test\" target=\"_blank\" rel=\"noopener noreferrer\">m</a>","<div>click</div>b","<img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><source><img src=\"https://t.test/y.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","<p><a href=\"https://t.test/y\" target=\"_blank\" rel=\"noopener noreferrer\">ping</a>xf</p>\n","<p><a>v</a><a>att</a><a>b</a><img referrerpolicy=\"no-referrer\" loading=\"lazy\"></p>\n","<p><a>x</a> and <a href=\"https://ok.test\" target=\"_blank\" rel=\"noopener noreferrer\">y</a></p>\n","<p><span class=\"md-link gone\" title=\"This task no longer exists\">gone</span> <strong>b</strong> <b>raw</b></p>\n","<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;\n</code></pre>\n","<ul>\n<li><input disabled=\"\" type=\"checkbox\" aria-readonly=\"true\"> <img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"> task</li>\n</ul>\n","<blockquote>\n<p><a>q</a></p>\n</blockquote>\n"], "hostile HTML and Markdown, marked + DOMPurify");
    same(await xoMdThrows(p), ["cleanStyles throws => threw styles","url throws => threw url","url throws, no link => ok <p>plain</p>","md:html stage throws => ok <p>plain <em>text</em></p>\n","a layer throws => threw layer","nested => ok <div class=\"nest\"><img src=\"x\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><a>n</a></div>","no TrellisSafe => ok <p>s</p>","space holds images => ok <img src=\"https://t.test/i.png\" alt=\"A\" referrerpolicy=\"no-referrer\" loading=\"lazy\"><img src=\"http://localhost:1/i.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","holdImages throws => ok <img src=\"https://t.test/i.png\" referrerpolicy=\"no-referrer\" loading=\"lazy\">","non-string => ok <p>42</p>\n | ok  | ok <p>obj</p>\n"], "throwing and nested final passes");
  }, { libs: true });

  await T("XO-54", async (p, ok, same) => {
    await PAUSE(p);
    const out = await p.ev(() => {
      const o = []; const SEC = "hunter2-SECRET-xyz-998877";
      W11X.addSecret(SEC); lpSet("debugLog", true);
      const log = []; Hooks.on("toast:show", c => { log.push("first " + c.msg); }, -1e6); Hooks.on("toast:show", c => { log.push("last " + c.msg); }, 1e6);
      const shown = () => { const r = [...document.querySelectorAll("#toasts .toast")].map(x => x.textContent).join("|"); document.getElementById("toasts").innerHTML = ""; return r; };
      const step = (label, fn) => { log.length = 0; let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } o.push(label + " => " + String(r) + " ; " + log.join(",") + " ; shown " + shown()); };
      step("toast secret", () => toast("pw " + SEC + " here", null, false, "extra"));
      step("toast token", () => toast("Authorization: Bearer abcdefghijklmnop1234 and sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV"));
      step("toast number", () => toast(42));
      step("toast object", () => toast({ toString: () => "obj " + SEC }));
      step("toast undo", () => toast(SEC, () => {}));
      const dl = () => { const a = JSON.parse(localStorage.getItem("trellis-debug-log-v1") || "[]"); localStorage.removeItem("trellis-debug-log-v1"); return a.map(e => e.level + ":" + e.msg).join(" | "); };
      dl();
      o.push("window.dlog => " + String(window.dlog("info", "key " + SEC)) + " ; " + dl());
      o.push("dlog name => " + String(dlog("warn", null)) + " " + String(dlog("x", 123)) + " " + String(dlog("y")) + " ; " + dl());
      let th; try { window.dlog("info", { toString() { throw new Error("boom"); } }); th = "no"; } catch (e) { th = "threw " + e.message; } o.push("dlog throwing msg => " + th + " ; " + dl());
      console.error("upstream " + SEC); o.push("console.error => " + dl());
      ACT["dlog-toggle"]({ checked: true }); o.push("own toggle => " + dl());
      // js/views/view-options.js's debug log (recoverySnapshots.log) is redacted too
      W11X.addSecret("Pomodoro session started");
      S.settings.rowPlay = "pomodoro"; POMO.kind = "pomodoro"; const t = createTask({ title: "Focus me", status: "next" }); dl();
      try { ACT["sp-play"]({ closest: () => true }, null, { id: t.id, task: t }); } catch (e) { o.push("sp-play threw " + e.message); }
      o.push("view-options dlog => " + dl() + " ; global " + (window.dlog("info", "Pomodoro session started again"), dl()));
      return o;
    });
    // the file's own listeners (window errors, unhandled rejections) are redacted before they are stored
    out.push(await p.ev(() => { localStorage.removeItem("trellis-debug-log-v1"); window.dispatchEvent(new ErrorEvent("error", { message: "boom hunter2-SECRET-xyz-998877" })); const a = JSON.parse(localStorage.getItem("trellis-debug-log-v1") || "[]"); return "error event => " + a.map(e => e.level + ":" + e.msg).join(" | "); }));
    out.push(await p.ev(async () => { localStorage.removeItem("trellis-debug-log-v1"); const ev = new Event("unhandledrejection"); ev.reason = new Error("lost Bearer abcdefghijklmnop1234 hunter2-SECRET-xyz-998877"); window.dispatchEvent(ev); const a = JSON.parse(localStorage.getItem("trellis-debug-log-v1") || "[]"); return "rejection event => " + a.map(e => e.level + ":" + e.msg).join(" | "); }));
    // a real uncaught error whose message holds a secret: the stored debug log has it redacted
    await p.ev(() => { localStorage.removeItem("trellis-debug-log-v1"); queueMicrotask(() => { throw new Error("uncaught hunter2-SECRET-xyz-998877 sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV"); }); });
    await p.wait(100); p.errs = p.errs.filter(m => !/^uncaught /.test(m));
    out.push(await p.ev(() => { const raw = localStorage.getItem("trellis-debug-log-v1") || "[]"; const a = JSON.parse(raw); return "uncaught error => " + a.map(e => e.level + ":" + e.msg.replace(/ \(.*\)$/, "")).join(" | ") + (/hunter2|sk-ant/.test(raw) ? " LEAKED" : ""); }));
    out.push(await p.ev(() => "flags " + !!window.toast._w11x + " " + typeof window.dlog));
    same(out, ["toast secret => undefined ; first pw [redacted] here,last pw [redacted] here ; shown pw [redacted] here","toast token => undefined ; first Authorization: Bearer [redacted] and [redacted],last Authorization: Bearer [redacted] and [redacted] ; shown Authorization: Bearer [redacted] and [redacted]","toast number => undefined ; first 42,last 42 ; shown 42","toast object => undefined ; first obj hunter2-SECRET-xyz-998877,last obj hunter2-SECRET-xyz-998877 ; shown obj hunter2-SECRET-xyz-998877","toast undo => undefined ; first [redacted],last [redacted] ; shown [redacted]Undo","window.dlog => undefined ; info:key [redacted]","dlog name => undefined undefined undefined ; warn: | x:123 | y:","dlog throwing msg => threw boom ; ","console.error => error:upstream [redacted]","own toggle => info:Debug log turned on","view-options dlog => info:[redacted] from a task row ; global info:[redacted] again","error event => error:boom [redacted]","rejection event => error:Unhandled promise rejection: lost Bearer [redacted] [redacted]","uncaught error => error:Uncaught Error: uncaught [redacted] [redacted]","flags true function"], "toasts, debug log and console redaction");
  });

  /* Leftover wrappers (recorded on the unconverted tree, before they became Layers): quick add, render-perf's object-method
     memos, repeat and next-action guards, the project form, Add above / below, Focus, duplicate with sub-projects, alert notes,
     note lists, the planner's view filters */
  const xoOps = () => { const ops = []; const off = Store.on("change", cs => (cs.ops || []).forEach(o => ops.push(o.coll + ":" + ((o.rec && (o.rec.title || o.rec.name)) || o.kind)))); return { ops, off, take: () => { const r = ops.filter((x, i, a) => x !== a[i - 1]).join(","); ops.length = 0; return r; } }; };
  await T("XO-55", async (p, ok, same) => {
    await PAUSE(p); await norm(p);
    same(await p.ev(xoOpsSrc => {
      const xoOps = (0, eval)(xoOpsSrc); const O = xoOps(); const out = []; const toasts = [];
      Hooks.on("toast:show", c => { toasts.push(String(c.msg)); }, 1e6);
      const pj = createProject({ name: "Default" }); const pk = createProject({ name: "Given" });
      const sig = t => (t ? xoN([t.title, t.status, t.projectId ? S.projects[t.projectId].name : "-", t.estimate || "", (t.tags || []).join("+"), (t.notes || "").replace(/\n/g, "/"), t.due || "", t.recurrence ? t.recurrence.freq : "", JSON.stringify(t.pos || null), t.focusOrder == null ? "" : "fo"].join("|")) : String(t));
      const step = (label, fn) => { O.take(); toasts.length = 0; const before = new Set(Object.keys(S.tasks)); let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } const made = Object.values(S.tasks).filter(t => !before.has(t.id)).sort((a, b) => a.createdAt - b.createdAt || a.title.localeCompare(b.title)).map(sig); out.push(label + " => " + (r && typeof r === "object" ? sig(Array.isArray(r) ? r[0] : r) : String(r)) + " ; made " + made.join(" / ") + " ; ops " + O.take() + " ; toasts " + toasts.join(" / ")); };
      go("inbox"); render();
      step("plain", () => quickAdd("Plain one", { status: "inbox" }));
      S.settings.defaultProjectId = pj.id; saveSettings();
      step("default project", () => quickAdd("Defaulted", { status: "next" }));
      step("defaults.projectId wins", () => quickAdd("Given one", { status: "next", projectId: pk.id }));
      step("no defaults", () => quickAdd("Bare"));
      step("silent", () => quickAdd("Quiet", undefined, { silent: true }));
      S.settings.spvEstTask = 15; S.settings.spvEstSub = 5; S.settings.spvNotesTpl = "TPL"; saveSettings();
      step("estimate and template", () => quickAdd("Estimated"));
      step("two lines", () => quickAdd("Parent\n  Child"));
      S.settings.spvAddTop = true; saveSettings();
      step("bar", () => { qaSubmitting++; try { S.ui.spvQa = { fields: { tags: ["bar"], projectId: pk.id, recurrence: { freq: "daily", interval: 1 } }, note: true, search: false, sel: 0, noteText: "Bar note" }; return quickAdd("Bar task", { tags: ["given"] }); } finally { qaSubmitting--; } });
      out.push("spvQa after " + JSON.stringify(S.ui.spvQa));
      step("bar, default project", () => { qaSubmitting++; try { S.ui.spvQa = { fields: { estimate: 40 }, note: false, search: false, sel: 0, noteText: "" }; return quickAdd("Bar plain", {}); } finally { qaSubmitting--; } });
      step("empty", () => quickAdd("   "));
      step("archived default", () => { pj.status = "archived"; saveProject(pj); return quickAdd("After archive"); });
      step("non-string", () => quickAdd(null));
      O.off(); return out;
    }, xoOps.toString()), ["plain => Plain one|inbox|-||||||{}| ; made Plain one|inbox|-||||||{}| ; ops tasks:Plain one ; toasts Added to Inbox","default project => Defaulted|next|Default||||||{}| ; made Defaulted|next|Default||||||{}| ; ops projects:Default,tasks:Defaulted ; toasts Added to Default","defaults.projectId wins => Given one|next|Given||||||{}| ; made Given one|next|Given||||||{}| ; ops projects:Given,tasks:Given one ; toasts Added to Given","no defaults => Bare|inbox|Default||||||{}| ; made Bare|inbox|Default||||||{}| ; ops projects:Default,tasks:Bare ; toasts Added to Inbox","silent => Quiet|inbox|Default||||||{}| ; made Quiet|inbox|Default||||||{}| ; ops projects:Default,tasks:Quiet ; toasts ","estimate and template => Estimated|inbox|Default|15||TPL|||{}| ; made Estimated|inbox|Default|15||TPL|||{}| ; ops projects:Default,tasks:Estimated ; toasts Added to Inbox","two lines => Parent|inbox|Default|15||TPL|||{}| ; made Child|inbox|Default|5|||||{}| / Parent|inbox|Default|15||TPL|||{}| ; ops projects:Default,tasks:Parent,projects:Default,tasks:Child,tasks:Parent,tasks:Child,tasks:Parent,tasks:Child ; toasts Added 2 tasks","bar => Bar task|inbox|Given|15|given+bar|TPL//Bar note|2026-11-17|daily|{\"r:inbox\":-1}| ; made Bar task|inbox|Given|15|given+bar|TPL//Bar note|2026-11-17|daily|{\"r:inbox\":-1}| ; ops projects:Given,tasks:Bar task ; toasts Added to Inbox","spvQa after {\"fields\":{},\"note\":true,\"search\":false,\"sel\":0,\"noteText\":\"\"}","bar, default project => Bar plain|inbox|Default|40||TPL|||{\"r:inbox\":-2}| ; made Bar plain|inbox|Default|40||TPL|||{\"r:inbox\":-2}| ; ops projects:Default,tasks:Bar plain ; toasts Added to Inbox","empty => null ; made  ; ops  ; toasts ","archived default => After archive|inbox|-|15||TPL|||{}| ; made After archive|inbox|-|15||TPL|||{}| ; ops projects:Default,tasks:After archive ; toasts Added to Inbox","non-string => threw Cannot read properties of null (reading 'trim') ; made  ; ops  ; toasts "], "quickAdd: default project, the add bar, estimates, template, top placement, return values");
  });

  await T("XO-56", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = [];
      const pj = createProject({ name: "Seq", sequential: true }); createTask({ title: "S1", status: "next", projectId: pj.id }); createTask({ title: "S2", status: "next", projectId: pj.id });
      // Engine.laterMap: once per pass for (S.projects, all()); anything else goes to the engine
      const lm = () => { const a = all(); const r1 = Engine.laterMap(S.projects, a), r2 = Engine.laterMap(S.projects, a), r3 = Engine.laterMap(S.projects, a.slice()), r4 = Engine.laterMap(Object.assign({}, S.projects), a), r5 = Engine.laterMap(S.projects, a, {}), r6 = Engine.laterMap(S.projects, a.slice(1));
        return [r1 === r2, r1 === r3, r1 === r4, r1 === r5, r1 === r6, r1 instanceof Map ? "map" + r1.size : typeof r1].join(","); };
      out.push("outside a pass " + lm());
      let inPass = ""; const off = Hooks.on("render:before", () => { inPass = lm(); const a1 = Engine.laterMap(S.projects, all()); createTask({ title: "Mid", status: "next" }); inPass += " | after a write " + (Engine.laterMap(S.projects, all()) === a1); }); render(); off();
      out.push("in a pass " + inPass);
      // ZK.index: reused within one task, dropped by page and slip-box writes
      ZK.setCfg({ on: true });
      const n = () => ZK.indexBuilds || 0; const st = (label, fn) => { const a = ZK.index(); const b0 = n(); let r; try { r = fn(); } catch (e) { r = "threw " + e.message; } const b = ZK.index(); out.push(label + " => " + (r && typeof r === "object" ? (r.id ? "rec" : "obj") : String(r)) + " ; same " + (a === b) + " ; builds +" + (n() - b0)); };
      st("nothing", () => 1);
      const pg = AFP.create({ title: "Page one" });
      st("AFP.create", () => AFP.create({ title: "Page two" }));
      st("AFP.update", () => AFP.update(pg.id, { body: "x [[Page two]]" }));
      st("AFP.update missing", () => AFP.update("nope", { body: "y" }));
      st("AFP.duplicate", () => AFP.duplicate(pg.id));
      st("AFP.move", () => AFP.move(pg.id, null));
      st("AFP.trash", () => AFP.trash(pg.id));
      st("AFP.restore", () => AFP.restore(pg.id));
      const nt = ZK.createNote({ title: "Note A", body: "a" });
      st("ZK.createNote", () => ZK.createNote({ title: "Note B", body: "b [[Note A]]" }));
      st("ZK.setZk", () => ZK.setZk(nt.id, { tags: ["t1"] }));
      st("ZK.setType", () => ZK.setType(nt.id, "literature"));
      st("ZK.linkMention", () => ZK.linkMention(nt.id, "Note A"));
      st("ZK.addToBox", () => ZK.addToBox(nt.id));
      st("ZK.newRelated", () => ZK.newRelated(nt.id));
      st("AFP.purge", () => AFP.purge(pg.id));
      const a = ZK.index(); out.push("same task " + (a === ZK.index()));
      return Promise.resolve().then(() => Promise.resolve()).then(() => { out.push("next task " + (a === ZK.index())); return out; });
    }), ["outside a pass false,false,false,false,false,object","in a pass true,true,false,false,false,object | after a write false","nothing => 1 ; same true ; builds +0","AFP.create => rec ; same true ; builds +0","AFP.update => rec ; same true ; builds +0","AFP.update missing => null ; same true ; builds +0","AFP.duplicate => rec ; same true ; builds +0","AFP.move => true ; same true ; builds +0","AFP.trash => 1 ; same true ; builds +0","AFP.restore => 1 ; same true ; builds +0","ZK.createNote => rec ; same false ; builds +1","ZK.setZk => rec ; same false ; builds +1","ZK.setType => undefined ; same false ; builds +1","ZK.linkMention => false ; same true ; builds +0","ZK.addToBox => rec ; same true ; builds +0","ZK.newRelated => rec ; same false ; builds +1","AFP.purge => 1 ; same true ; builds +0","same task true","next task true"], "laterMap per pass, the slip-box index reused within a task and dropped by writes");
  });

  await T("XO-57", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const T = today(); const mk = (mode, extra) => Object.assign({ id: "x" + mode, title: mode, status: "next", due: "2026-11-01", recurrence: Object.assign({ freq: "day", interval: 1, strategy: "strict", behind: "latest" }, mode ? { mode } : {}) }, extra || {});
      const roll = t => { const r = SP.behindRoll(t, T, Recur); return r ? (r.due || "") + "/" + r.recurrence.occurrence : String(r); };
      const out = ["none " + roll(mk("")), "copy " + roll(mk("copy")), "byDate " + roll(mk("byDate")), "inPlace " + roll(mk("inPlace")), "no rec " + roll({ title: "n", status: "next" }), "null " + (() => { try { return roll(null); } catch (e) { return "threw " + e.constructor.name; } })()];
      const rt = { id: "r1", title: "r", status: "next", due: "2026-11-17", recurrence: { freq: "day", interval: 1, strategy: "strict", skipDates: ["2026-11-19"] } };
      out.push("occ " + Recur.occurrences(rt, "2026-11-18", "2026-11-21").join(",") + " / max2 " + Recur.occurrences(rt, "2026-11-18", "2026-11-30", 2).join(",") + " / plain " + Recur.occurrences(Object.assign({}, rt, { recurrence: Object.assign({}, rt.recurrence, { skipDates: [] }) }), "2026-11-18", "2026-11-20").join(","));
      const p1 = createProject({ name: "Loose", singleActions: true }), p2 = createProject({ name: "Plain" }); createTask({ title: "In plain", status: "next", projectId: p2.id });
      const ts = all();
      out.push("has next " + [Engine.projectHasNextAction(p1, ts), Engine.projectHasNextAction(p2, ts), Engine.projectHasNextAction(p2, []), Engine.projectHasNextAction(Object.assign({}, p2, { singleActions: 1 }), []), (() => { try { return Engine.projectHasNextAction(null, ts); } catch (e) { return "threw " + e.constructor.name; } })()].join(","));
      return out;
    }), ["none 2026-11-17/17","copy 2026-11-17/17","byDate null","inPlace null","no rec null","null threw TypeError","occ 2026-11-18,2026-11-20,2026-11-21 / max2 2026-11-18 / plain 2026-11-18,2026-11-19,2026-11-20","has next true,true,false,true,threw TypeError"], "behindRoll per repeat mode; single-action lists are never stalled");
  });

  await T("XO-58", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(xoOpsSrc => {
      const out = []; const seen = []; const offOps = Store.on("change", cs => (cs.ops || []).forEach(o => { if (o.coll === "projects" && o.rec) seen.push(psig(o.rec)); }));
      const O = { take: () => { const r = seen.join(","); seen.length = 0; return r; }, off: offOps };
      const psig = p => (p ? [p.name, p.autoComplete === undefined ? "-" : String(p.autoComplete), p.singleActions ? "single" : "", p.recurrence ? p.recurrence.freq + "/" + p.recurrence.interval + "/" + p.recurrence.strategy + (p.recurrence.occurrence ? "#" + p.recurrence.occurrence : "") : "norep"].join("|") : "none");
      const submit = (label, open, set) => {
        closeModal(); open(); const f = document.querySelector('#modalWrap form[data-form="pj-project"]'); if (!f) { out.push(label + " => no form"); return; }
        set(f); O.take(); const before = new Set(Object.keys(S.projects)); let r; try { r = ACT["form:pj-project"](f); } catch (e) { r = "threw " + e.message; }
        const made = Object.values(S.projects).filter(x => !before.has(x.id)); const id = f.dataset.id;
        out.push(label + " => " + String(r) + " ; " + (id ? psig(S.projects[id]) : made.map(psig).join(" / ")) + " ; ops " + O.take());
      };
      const val = (f, n, v) => { const e = f.querySelector(`[name="${n}"]`); if (!e) return; if (e.type === "checkbox") e.checked = !!v; else e.value = v; };
      submit("new, all extras", () => ACT["new-project"]({ dataset: {} }), f => { val(f, "name", "Alpha"); val(f, "fdAuto", true); val(f, "w5dSingle", true); val(f, "pnRepFreq", "week"); val(f, "pnRepN", "2"); val(f, "pnRepMode", "fluid"); });
      submit("new, none", () => ACT["new-project"]({ dataset: {} }), f => { val(f, "name", "Beta"); val(f, "fdAuto", false); val(f, "w5dSingle", false); val(f, "pnRepFreq", ""); });
      const a = Object.values(S.projects).find(x => x.name === "Alpha");
      submit("edit, turn off", () => ACT["edit-project"]({ dataset: { id: a.id } }), f => { val(f, "fdAuto", false); val(f, "w5dSingle", false); val(f, "pnRepFreq", "month"); val(f, "pnRepN", "3"); });
      submit("edit, unchanged", () => ACT["edit-project"]({ dataset: { id: a.id } }), f => {});
      submit("new, no name", () => ACT["new-project"]({ dataset: {} }), f => { val(f, "name", ""); val(f, "fdAuto", true); });
      // a bare form without the extra boxes
      O.take(); const bare = document.createElement("form"); bare.innerHTML = '<input name="name" value="Gamma">'; let r; try { r = ACT["form:pj-project"](bare); } catch (e) { r = "threw " + e.message; }
      out.push("bare form => " + String(r) + " ; " + Object.values(S.projects).filter(x => x.name === "Gamma").map(psig).join(" / ") + " ; ops " + O.take());
      closeModal(); O.off(); return out;
    }, xoOps.toString()), ["new, all extras => undefined ; Alpha|true|single|week/2/fluid ; ops Alpha|-||norep,Alpha|-||week/2/fluid,Alpha|true||week/2/fluid,Alpha|true|single|week/2/fluid","new, none => undefined ; Beta|-||norep ; ops Beta|-||norep","edit, turn off => undefined ; Alpha|false||month/3/fluid ; ops Alpha|true|single|week/2/fluid,Alpha|true|single|month/3/fluid,Alpha|false|single|month/3/fluid,Alpha|false||month/3/fluid","edit, unchanged => undefined ; Alpha|false||month/3/fluid ; ops Alpha|false||month/3/fluid","new, no name => undefined ;  ; ops ","bare form => threw Cannot read properties of undefined (reading 'value') ;  ; ops "], "the project form: auto-complete, single-action list and repeat fields, in order");
  });

  await T("XO-59", async (p, ok, same) => {
    await PAUSE(p); await norm(p);
    same(await p.ev(xoOpsSrc => {
      const O = (0, eval)(xoOpsSrc)(); const out = [];
      const ins = (refT, where, text) => { const f = document.createElement("form"); f.dataset.ref = refT.id; f.dataset.where = where; f.innerHTML = `<input name="title" value="${text}">`; document.getElementById("viewBody").appendChild(f); O.take(); let r; try { r = ACT["form:fx-ins"](f); } catch (e) { r = "threw " + e.message; } return String(r) + " ; ops " + O.take(); };
      const rows = () => { renderBody(); return [...document.querySelectorAll("#viewBody .row[data-id]")].map(e => (S.tasks[e.dataset.id] || {}).title).join(","); };
      const a = createTask({ title: "A", status: "next" }), b = createTask({ title: "B", status: "next" }); createTask({ title: "C", status: "next" });
      go("next"); render();
      out.push("next, above B => " + ins(b, "above", "N1") + " ; " + rows());
      out.push("next, below A => " + ins(a, "below", "N2") + " ; " + rows());
      const pj = createProject({ name: "P" }); const pa = createTask({ title: "PA", status: "next", projectId: pj.id }); createTask({ title: "PB", status: "next", projectId: pj.id });
      go("project-" + pj.id); render();
      out.push("project, below PA => " + ins(pa, "below", "PN") + " ; " + rows());
      go("next"); render();
      out.push("empty text => " + ins(a, "above", "") + " ; " + rows());
      out.push("missing ref => " + ins({ id: "nope" }, "above", "X") + " ; " + rows());
      O.off(); return out;
    }, xoOps.toString()), ["next, above B => undefined ; ops tasks:N1,tasks:A,tasks:N1,tasks:B,tasks:C,tasks:A,tasks:N1,tasks:B,tasks:C ; A,N1,B,C","next, below A => undefined ; ops tasks:N2,tasks:N1,tasks:B,tasks:C,tasks:N2,tasks:N1,tasks:B,tasks:C ; A,N2,N1,B,C","project, below PA => undefined ; ops projects:P,tasks:PN,tasks:PA,tasks:PN,tasks:PB ; PA,PN,PB","empty text => undefined ; ops  ; A,N2,N1,B,C,PA,PB,PN","missing ref => undefined ; ops  ; A,N2,N1,B,C,PA,PB,PN"], "Add above / below: the new task next to its reference, in order");
  });

  await T("XO-60", async (p, ok, same) => {
    await PAUSE(p);
    same(await p.ev(() => {
      const out = []; const sig = h => [...new DOMParser().parseFromString("<div>" + h + "</div>", "text/html").body.firstChild.children].map(e => e.tagName.toLowerCase() + "." + String(e.className).split(" ").join(".")).join(" ");
      go("focus"); const m = routeMeta("focus");
      out.push("plain " + sig(BODY.focus(m)));
      const t = createTask({ title: "Focus me", status: "next", notes: "n" }); S.ui.focusTask = t.id;
      out.push("focus task " + sig(BODY.focus(m)));
      S.ui.focusTask = "gone"; out.push("gone task " + sig(BODY.focus(m)));
      return out;
    }), ["plain div.vx-snd-open div.focus-sec div.empty div.callout","focus task div.card.vx-focus div.focus-sec div.group","gone task div.vx-snd-open div.focus-sec div.group"], "Focus: the companion card before the page while a task is focused");
  });

  await T("XO-61", async (p, ok, same) => {
    await PAUSE(p); await norm(p);
    same(await p.ev(xoOpsSrc => {
      const O = (0, eval)(xoOpsSrc)(); const out = []; const toasts = []; Hooks.on("toast:show", c => { toasts.push(String(c.msg)); }, 1e6);
      // duplicate a project with its sub-projects: one toast, the copies' own toasts quiet
      const a = createProject({ name: "Top" }); const b = createProject({ name: "Mid", parentId: a.id }); createProject({ name: "Leaf", parentId: b.id }); createTask({ title: "Work", status: "next", projectId: b.id });
      const lone = createProject({ name: "Lone" });
      const tree = () => Object.values(S.projects).filter(p => !p.deletedAt).sort((x, y) => x.createdAt - y.createdAt || x.name.localeCompare(y.name)).map(p => p.name + (p.parentId ? "<" + S.projects[p.parentId].name : "")).join(",");
      const dup = (label, id) => { toasts.length = 0; O.take(); let r; try { r = duplicateProject(id); } catch (e) { r = "threw " + e.message; } out.push(label + " => " + (r && r.name ? r.name + (r._kids !== undefined ? " kids " + r._kids : "") : String(r)) + " ; toasts " + toasts.join(" / ") + " ; ops " + O.take() + " ; " + tree()); };
      dup("with sub-projects", a.id); dup("alone", lone.id); dup("missing", "nope");
      out.push("toast after " + (toasts.length = 0, toast("After"), toasts.join("/")));
      // alert notes: each new alert noted once, before the alerts render
      const t = createTask({ title: "Ring", status: "next" }); localStorage.removeItem("trellis-layout-v1:spvNotes"); lpSet("spvNotes", null);
      const t2 = createTask({ title: "Ring two", status: "next" }); S.alerts = [{ type: "task", id: t.id, at: "2026-11-17T10:00", label: "Reminder" }, { type: "task", id: t2.id, at: "2026-11-17T09:00", label: "Due" }];
      renderAlerts(); renderAlerts();
      out.push("notes " + JSON.stringify(lpGet("spvNotes", []).map(x => xoN(x.k) + ":" + x.title + ":" + x.label)) + " ; alerts " + document.querySelectorAll("#alerts .alert").length);
      S.alerts = []; renderAlerts();
      // note lists: quick add makes notes there
      const nl = createProject({ name: "Notes" }); nl.noteList = true; saveProject(nl); const pl = createProject({ name: "Plainp" });
      const rm = r => { const m = routeMeta(r); return m ? [m.kind, JSON.stringify(m.defaults || null), m.placeholder || "", Object.getPrototypeOf(m) === Object.prototype ? "own" : "derived"].join("|") : String(m); };
      out.push("routeMeta " + [rm("project-" + nl.id), rm("project-" + pl.id), rm("inbox"), rm("nope-x")].map(xoN).join(" // "));
      // the planner's view filters (vx- scopes): filterState, activeFilterCount, and areaFiltered narrowed for the view's render
      const tb = createTask({ title: "Bob's", status: "next", due: today(), assignee: "Bob" }); createTask({ title: "Ann's", status: "next", due: today(), assignee: "Ann" });
      out.push("filterState " + JSON.stringify(filterState("vx-today")) + " ; plain " + JSON.stringify(filterState("next")));
      S.ui.vxF["vx-today"].assignee = "bob";
      out.push("count " + activeFilterCount("vx-today") + "/" + activeFilterCount("next") + " ; outside " + areaFiltered(all()).filter(x => /'s$/.test(x.title)).map(x => x.title).join(","));
      go("today"); render();
      out.push("today rows " + [...document.querySelectorAll("#viewBody .row[data-id]")].map(e => (S.tasks[e.dataset.id] || {}).title).filter(x => /'s$/.test(x)).join(",") + " ; after " + areaFiltered(all()).filter(x => /'s$/.test(x.title)).length);
      let inner = ""; const off = Hooks.on("body:guard", () => { inner = typeof areaFiltered; }); render(); off(); out.push("areaFiltered is a " + inner);
      O.off(); return out;
    }, xoOps.toString()), ["with sub-projects => Top (Copy) ; toasts Duplicated “Top (Copy)” with 2 sub-projects ; ops projects:Top (Copy),projects:Mid (Copy),tasks:Work,projects:Mid,projects:Leaf (Copy),projects:Leaf,projects:Top (Copy) ; Leaf<Mid,Leaf<Mid,Lone,Mid<Top,Mid<Top (Copy),Top,Top (Copy)","alone => Lone (Copy) ; toasts Duplicated as “Lone (Copy)” ; ops projects:Lone (Copy) ; Leaf<Mid,Leaf<Mid,Lone,Lone (Copy),Mid<Top,Mid<Top (Copy),Top,Top (Copy)","missing => undefined ; toasts  ; ops  ; Leaf<Mid,Leaf<Mid,Lone,Lone (Copy),Mid<Top,Mid<Top (Copy),Top,Top (Copy)","toast after After","notes [\"task:<id1>:2026-11-17T09:00:Ring two:Due\",\"task:<id2>:2026-11-17T10:00:Ring:Reminder\"] ; alerts 2","routeMeta project|{\"projectId\":\"<id3>\",\"status\":\"reference\",\"note\":true}|Add a note to Notes|derived // project|{\"projectId\":\"<id4>\",\"status\":\"next\"}|Add a task to Plainp|own // inbox|{\"status\":\"inbox\"}|Capture a thought, task or idea…|own // null","filterState {\"ctx\":[],\"ctxMode\":\"any\",\"noContext\":false,\"tags\":[],\"energy\":null,\"time\":null,\"project\":\"\",\"area\":\"\",\"due\":\"\",\"prio\":[],\"assignee\":\"\",\"q\":\"\"} ; plain {\"ctx\":[],\"ctxMode\":\"any\",\"energy\":null,\"time\":null,\"tags\":[]}","count 1/0 ; outside Bob's,Ann's","today rows Bob's ; after 2","areaFiltered is a function"], "duplicate with sub-projects, alert notes, note-list route meta, planner view filters");
  });

  /* ACT / BODY entries and object methods wrapped by later files (recorded on the unconverted tree, before they became
     Layers "act:…" / "body:…" and owner-declared layers). xoK.tr(label, fn) runs fn and reports its return value (or
     throw), the Store ops and toasts in order, the hash and the open modal (a hash of its HTML and its controls); xoK.sig
     gives an HTML string's top-level elements and a hash of it, so a part added in another place or order changes it. */
  const xoKit = p => p.ev(() => {
    const ops = [], toasts = [];
    Store.on("change", cs => (cs.ops || []).forEach(o => ops.push(o.coll + ":" + ((o.rec && (o.rec.title || o.rec.name)) || o.kind))));
    Hooks.on("toast:show", c => { toasts.push(String(c.msg)); }, 1e6);
    const H = s => { s = xoN(String(s)); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
    const sig = html => { const d = document.createElement("div"); d.innerHTML = String(html); return [...d.children].map(e => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).join(".") : "")).join(" ") + " #" + H(html); };
    const modal = () => { const w = document.getElementById("modalWrap"); if (!w || w.hidden || !w.innerHTML.trim()) return "-"; return H(w.innerHTML) + " " + [...w.querySelectorAll("[data-act],[data-form]")].map(e => e.dataset.act || e.dataset.form).join(",") + " /" + w.querySelectorAll("[name]").length; };
    const val = r => (r === undefined ? "undef" : r && typeof r.then === "function" ? "promise" : typeof r === "string" ? (r.length > 60 ? sig(r) : r) : JSON.stringify(r));
    const line = (label, r) => xoN(label + " => " + r + " ; ops " + ops.filter((x, i, a) => x !== a[i - 1]).join(",") + " ; toasts " + toasts.join("/") + " ; hash " + location.hash + " ; modal " + modal());
    const reset = () => { ops.length = 0; toasts.length = 0; };
    window.xoK = { H, sig, modal, val,
      tr: (label, fn) => { reset(); let r; try { r = val(fn()); } catch (e) { r = "threw " + e.message; } return line(label, r); },
      atr: async (label, fn) => { reset(); let r; try { const x = fn(); r = val(x); if (x && typeof x.then === "function") r += " " + val(await x); } catch (e) { r = "threw " + (e && e.message); } return line(label, r); },
      el: (data, o) => Object.assign({ dataset: Object.assign({}, data), closest: () => null, value: "", checked: false }, o || {}) };
  });

  // XO-62 calendar actions: the hash follows (view-options), the year mode (todoist-ticktick-extras), the body
  await T("XO-62", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p); await p.ev(() => Lazy.load("calendar")); // BODY.calendar: the calendar page (the "calendar" Lazy group)
    same(await p.ev(() => {
      const out = []; const st = () => " | " + S.route + " " + S.ui.calMode + " " + S.ui.calDay + " " + (S.ui.calAnchor || "");
      const b = v => xoK.el({ v });
      go("calendar"); render();
      for (const mode of ["month", "week", "day", "schedule", "year"]) {
        out.push(xoK.tr(mode + " mode", () => ACT["tc-mode"](b(mode))) + st());
        out.push(xoK.tr(mode + " next", () => ACT["tc-nav"](b("1"))) + st());
        out.push(xoK.tr(mode + " prev", () => ACT["tc-nav"](b("-2"))) + st());
        out.push("body " + xoK.sig(BODY.calendar(routeMeta("calendar"))));
        out.push(xoK.tr(mode + " today", () => ACT["tc-nav"](b("0"))) + st());
      }
      out.push(xoK.tr("day pick", () => ACT["tc-day"](b("2026-12-03"), { target: document.body })) + st());
      out.push(xoK.tr("chip click", () => ACT["tc-day"](b("2026-12-09"), { target: { closest: () => ({}) } })) + st());
      out.push(xoK.tr("year day", () => ACT["tt-yday"](b("2026-10-05"), null, { v: "2026-10-05" })) + st());
      go("inbox"); out.push(xoK.tr("outside the calendar", () => ACT["tc-nav"](b("1"))) + st());
      out.push(xoK.tr("tc-mode outside", () => ACT["tc-mode"](b("week"))) + st());
      return out.map(xoN);
    }), ["month mode => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-17 ; modal - | calendar-month-2026-11-17 month 2026-11-17 ","month next => undef ; ops  ; toasts  ; hash #calendar-month-2026-12-17 ; modal - | calendar-month-2026-12-17 month 2026-12-17 ","month prev => undef ; ops  ; toasts  ; hash #calendar-month-2026-10-17 ; modal - | calendar-month-2026-10-17 month 2026-10-17 ","body div.tcal div.callout #6e15e970","month today => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-17 ; modal - | calendar-month-2026-11-17 month 2026-11-17 ","week mode => undef ; ops  ; toasts  ; hash #calendar-week-2026-11-17 ; modal - | calendar-week-2026-11-17 week 2026-11-17 ","week next => undef ; ops  ; toasts  ; hash #calendar-week-2026-11-24 ; modal - | calendar-week-2026-11-24 week 2026-11-24 ","week prev => undef ; ops  ; toasts  ; hash #calendar-week-2026-11-10 ; modal - | calendar-week-2026-11-10 week 2026-11-10 ","body div.tcal div.callout #dfe3321","week today => undef ; ops  ; toasts  ; hash #calendar-week-2026-11-17 ; modal - | calendar-week-2026-11-17 week 2026-11-17 ","day mode => undef ; ops  ; toasts  ; hash #calendar-day-2026-11-17 ; modal - | calendar-day-2026-11-17 day 2026-11-17 ","day next => undef ; ops  ; toasts  ; hash #calendar-day-2026-11-18 ; modal - | calendar-day-2026-11-18 day 2026-11-18 ","day prev => undef ; ops  ; toasts  ; hash #calendar-day-2026-11-16 ; modal - | calendar-day-2026-11-16 day 2026-11-16 ","body div.tcal div.callout #4ef0aab1","day today => undef ; ops  ; toasts  ; hash #calendar-day-2026-11-17 ; modal - | calendar-day-2026-11-17 day 2026-11-17 ","schedule mode => undef ; ops  ; toasts  ; hash #calendar-schedule-2026-11-17 ; modal - | calendar-schedule-2026-11-17 schedule 2026-11-17 ","schedule next => undef ; ops  ; toasts  ; hash #calendar-schedule-2026-11-24 ; modal - | calendar-schedule-2026-11-24 schedule 2026-11-24 ","schedule prev => undef ; ops  ; toasts  ; hash #calendar-schedule-2026-11-10 ; modal - | calendar-schedule-2026-11-10 schedule 2026-11-10 ","body div.tcal div.callout #174230d3","schedule today => undef ; ops  ; toasts  ; hash #calendar-schedule-2026-11-17 ; modal - | calendar-schedule-2026-11-17 schedule 2026-11-17 ","year mode => undef ; ops  ; toasts  ; hash #calendar-year-2026-11-17 ; modal - | calendar-year-2026-11-17 year 2026-11-17 ","year next => undef ; ops  ; toasts  ; hash #calendar-year-2027-11-17 ; modal - | calendar-year-2027-11-17 year 2027-11-17 ","year prev => undef ; ops  ; toasts  ; hash #calendar-year-2025-11-17 ; modal - | calendar-year-2025-11-17 year 2025-11-17 ","body div.tcal #62e3204f","year today => undef ; ops  ; toasts  ; hash #calendar-year-2026-11-17 ; modal - | calendar-year-2026-11-17 year 2026-11-17 ","day pick => undef ; ops  ; toasts  ; hash #calendar-year-2026-12-03 ; modal - | calendar-year-2026-12-03 year 2026-12-03 ","chip click => undef ; ops  ; toasts  ; hash #calendar-year-2026-12-03 ; modal - | calendar-year-2026-12-03 year 2026-12-03 ","year day => undef ; ops  ; toasts  ; hash #calendar-day-2026-10-05 ; modal - | calendar-day-2026-10-05 day 2026-10-05 ","outside the calendar => undef ; ops  ; toasts  ; hash #inbox ; modal - | inbox day 2026-10-06 ","tc-mode outside => undef ; ops  ; toasts  ; hash #inbox ; modal - | inbox week 2026-10-06 "], "calendar: hash, year mode, bodies");
    // a freshly opened calendar bookmark keeps its hash until the person acts (js/calendar/bookmark-hash.js)
    const r = [];
    for (const [label, code] of [["untouched", ""], ["tc-mode", 'ACT["tc-mode"](xoK.el({ v: "month" }))'], ["tc-day", 'ACT["tc-day"](xoK.el({ v: "2026-11-03" }), { target: document.body })'],
      ["tc-nav", 'ACT["tc-nav"](xoK.el({ v: "1" }))'], ["tt-yday", 'ACT["tt-yday"](xoK.el({ v: "2026-11-03" }), null, { v: "2026-11-03" })'], ["nav", 'ACT.nav(xoK.el({ route: "calendar-month-2026-11-03" }))']]) {
      await p.goto(APP + "?xo=" + r.length + "#calendar-month-2026-11-03"); await ready(p); await norm(p); await xoKit(p);
      r.push(await p.ev(([label, code]) => {
        const a = xoK.tr(label, () => (code ? (0, eval)(code) : undefined)); const r0 = S.route + " " + S.ui.calMode + " " + S.ui.calDay;
        S.ui.calDay = "2026-11-20"; S.ui.calMode = "week"; render();
        return a + " | " + r0 + " | then " + S.route + " " + S.ui.calMode + " " + S.ui.calDay + " " + location.hash;
      }, [label, code]));
    }
    same(r, ["untouched => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-03 ; modal - | calendar-month-2026-11-03 month 2026-11-03 | then calendar-month-2026-11-03 month 2026-11-03 #calendar-month-2026-11-03","tc-mode => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-03 ; modal - | calendar-month-2026-11-03 month 2026-11-03 | then calendar-month-2026-11-03 week 2026-11-20 #calendar-month-2026-11-03","tc-day => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-03 ; modal - | calendar-month-2026-11-03 month 2026-11-03 | then calendar-month-2026-11-03 week 2026-11-20 #calendar-month-2026-11-03","tc-nav => undef ; ops  ; toasts  ; hash #calendar-month-2026-12-03 ; modal - | calendar-month-2026-12-03 month 2026-12-03 | then calendar-month-2026-12-03 week 2026-11-20 #calendar-month-2026-12-03","tt-yday => undef ; ops  ; toasts  ; hash #calendar-day-2026-11-03 ; modal - | calendar-day-2026-11-03 day 2026-11-03 | then calendar-day-2026-11-03 week 2026-11-20 #calendar-day-2026-11-03","nav => undef ; ops  ; toasts  ; hash #calendar-month-2026-11-03 ; modal - | calendar-month-2026-11-03 month 2026-11-03 | then calendar-month-2026-11-03 week 2026-11-20 #calendar-month-2026-11-03"], "a fresh calendar bookmark: kept until an action touches it");
  });

  // XO-63 Today and Upcoming: events and the events toggle (cross-tool-extras), the planner's bar, filters and boards
  await T("XO-63", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p);
    const run = () => p.ev(() => {
      const out = []; const T0 = today();
      const rev = () => S.ui.upcomingRev || 0;
      for (const lay of ["list", "board"]) {
        lpSet("vxLayout:today", lay); lpSet("vxLayout:upcoming", lay);
        go("today"); out.push(lay + " today " + xoK.sig(BODY.today(routeMeta("today"))));
        const r0 = rev(); out.push(lay + " upcoming " + xoK.sig(BODY.upcoming(routeMeta("upcoming"))) + " rev+" + (rev() - r0));
        S.ui.vxF = S.ui.vxF || {}; filterState("vx-today").assignee = "bob"; out.push(lay + " today, Bob's " + xoK.sig(BODY.today(routeMeta("today")))); filterState("vx-today").assignee = "";
        go("today"); render(); out.push(lay + " rendered " + xoK.H(document.getElementById("viewBody").innerHTML));
      }
      lpSet("vxLayout:today", "list"); lpSet("vxLayout:upcoming", "list");
      S.ui.upcoming.from = addDays(T0, 2); S.ui.upcoming.to = addDays(T0, 4);
      out.push(xoK.tr("up-days 14", () => ACT["up-days"](xoK.el({ v: "14" }), null, { v: "14" })) + " | " + JSON.stringify(S.ui.upcoming));
      out.push(xoK.tr("up-days 30 via click", () => { const b = document.createElement("button"); b.dataset.act = "up-days"; b.dataset.v = "30"; document.getElementById("viewBody").appendChild(b); b.click(); }) + " | " + JSON.stringify(S.ui.upcoming));
      return out;
    });
    await p.ev(() => { const T0 = today(); createTask({ title: "Late", status: "next", due: addDays(T0, -2) }); createTask({ title: "Now", status: "next", due: T0, assignee: "Bob" }); createTask({ title: "Plan", status: "next", planned: T0 });
      createTask({ title: "Soon", status: "next", due: addDays(T0, 3) }); createTask({ title: "Ann's", status: "next", due: T0, assignee: "Ann" }); });
    const a = await run();
    await calSeed(p);
    const b = await run();
    await p.ev(() => { S.settings.listEvents = false; saveSettings(); });
    const c = await run();
    same([a, b, c], [["list today div.filters.listbar.vx-bar div.group div.group div.group #7d9459e1","list upcoming div.filters.listbar.vx-bar div.filters div.group div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day #62b144cf rev+1","list today, Bob's div.filters.listbar.vx-bar div.group #d74600ce","list rendered 985b4a65","board today div.filters.listbar.vx-bar div.vx-cols-wrap #5ad8c0de","board upcoming div.filters.listbar.vx-bar div.vx-cols-wrap #d9b4ab57 rev+0","board today, Bob's div.filters.listbar.vx-bar div.vx-cols-wrap #85c66327","board rendered 2b619dac","up-days 14 => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":14,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}","up-days 30 via click => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":30,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}"],["list today div.filters.listbar.vx-bar div.group.ev-group div.group div.group div.group #99649dc3","list upcoming div.filters.listbar.vx-bar div.filters.ev-bar div.filters div.group div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day #56cf75cc rev+1","list today, Bob's div.filters.listbar.vx-bar div.group.ev-group div.group #83e11d72","list rendered 7ff5d453","board today div.filters.listbar.vx-bar div.vx-cols-wrap #e1e878f4","board upcoming div.filters.listbar.vx-bar div.vx-cols-wrap #9a431db4 rev+0","board today, Bob's div.filters.listbar.vx-bar div.vx-cols-wrap #9bf6ed5","board rendered 52d3b0c8","up-days 14 => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":14,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}","up-days 30 via click => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":30,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}"],["list today div.filters.listbar.vx-bar div.filters.ev-bar div.group div.group div.group #dbb43681","list upcoming div.filters.listbar.vx-bar div.filters.ev-bar div.filters div.group div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day div.group.up-day #c9885c50 rev+1","list today, Bob's div.filters.listbar.vx-bar div.filters.ev-bar div.group #307256b4","list rendered c94f245a","board today div.filters.listbar.vx-bar div.vx-cols-wrap #e1e878f4","board upcoming div.filters.listbar.vx-bar div.vx-cols-wrap #9a431db4 rev+0","board today, Bob's div.filters.listbar.vx-bar div.vx-cols-wrap #9bf6ed5","board rendered 52d3b0c8","up-days 14 => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":14,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}","up-days 30 via click => undef ; ops  ; toasts  ; hash #today ; modal - | {\"days\":30,\"overdue\":true,\"undated\":false,\"from\":null,\"to\":null}"]], "Today and Upcoming without events, with events, events hidden");
  });

  // XO-64 search: the results page (projects, Todoist parts, workspaces, pages, AI overview, the query language plan),
  // the filter context (sections, planned overdue), the slip-box search and its bar
  await T("XO-64", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p);
    same(await p.ev(() => {
      const out = []; const T0 = today();
      const pj = createProject({ name: "Garden beds", notes: "soil" }); pj.sections = [{ id: "sA", title: "Alpha" }, { id: "sB", title: "Beta" }]; saveProject(pj);
      createProject({ name: "House garden" });
      createTask({ title: "Weed the garden", status: "next", projectId: pj.id, sectionId: "sA", tags: ["green"] });
      createTask({ title: "Buy garden hose", status: "next", contexts: ["@shop"], planned: addDays(T0, -1) });
      createTask({ title: "Paint fence", status: "next", projectId: pj.id, sectionId: "sB", due: addDays(T0, -1) });
      createTask({ title: "Read garden book", status: "someday" });
      try { AFP.create({ title: "Garden diary", body: "garden notes and beds" }); } catch (e) { out.push("no pages " + e.message); }
      const body = () => xoK.sig(BODY.search(routeMeta("search")));
      const qs = ["", "garden", "garden hose", "garden, fence", "#green | @shop", "title:garden", "/Alpha", "overdue", "garden AND NOT hose"];
      for (const q of qs) { S.search = q; out.push("search " + JSON.stringify(q) + " " + body()); }
      S.search = "garden"; filterState("search").scope = "tasks"; out.push("tasks scope " + body()); filterState("search").scope = "all";
      S.settings.workspaces = [{ id: "w2", name: "Work" }]; saveSettings(); const wt = createTask({ title: "Garden at work", status: "next" }); wt.workspaceId = "w2"; saveTask(wt);
      out.push("two workspaces " + body()); lpSet("oxSearchAllWs", true); out.push("all workspaces " + body()); lpSet("oxSearchAllWs", false);
      S.settings.workspaces = []; saveSettings();
      go("search"); render(); out.push("rendered " + xoK.H(document.getElementById("viewBody").innerHTML));
      // the filter context
      const names = (r) => r.errors && r.errors.length ? "err " + r.errors.join("/") : Object.values(S.tasks).filter(t => !t.deletedAt && r.test(t)).map(t => t.title).sort().join(",");
      for (const po of [undefined, true, false]) {
        S.settings.plannedOverdue = po; saveSettings();
        for (const q of ["/Alpha", "/*", "overdue", "/Beta & overdue", "/Al*"]) out.push("filter " + po + " " + q + " compile " + names(Filter.compile(q)) + " ; search " + names(Filter.search(q)) + " ; own ctx " + names(Filter.compile(q, { sections: { sA: "Beta" }, plannedOverdue: false })));
      }
      return out.map(xoN);
    }), ["search \"\" div.filters.search-sub p.muted div.list #2ea52d91","search \"garden\" div.afa-ov.card div.filters.search-sub div.group.mg-sproj p.muted div.group.afp-search.w11s-group div.list #1f13e76c","search \"garden hose\" div.afa-ov.card div.filters.search-sub p.muted div.list #ab74dece","search \"garden, fence\" div.afa-ov.card div.filters.search-sub div.group div.group #2305c6db","search \"#green | @shop\" div.afa-ov.card div.filters.search-sub p.muted div.list #36bf51b8","search \"title:garden\" div.afa-ov.card div.filters.search-sub p.muted div.group.afp-search.w11s-group div.list #25b0e98d","search \"/Alpha\" div.afa-ov.card div.filters.search-sub p.muted div.list #973b6171","search \"overdue\" div.afa-ov.card div.filters.search-sub p.muted div.list #4c04799b","search \"garden AND NOT hose\" div.afa-ov.card div.filters.search-sub p.muted div.group.afp-search.w11s-group div.list #77d5b57d","tasks scope div.afa-ov.card div.filters.search-sub p.muted div.group.afp-search.w11s-group div.list #2e37a809","two workspaces div.afa-ov.card div.ox-ws-search div.filters.search-sub div.group.mg-sproj p.muted div.group.afp-search.w11s-group div.list #4dd7d0be","all workspaces div.afa-ov.card div.ox-ws-search div.filters.search-sub div.group.mg-sproj p.muted div.group.afp-search.w11s-group div.list #bf867291","rendered fd47f3a5","filter undefined /Alpha compile Weed the garden ; search Weed the garden ; own ctx ","filter undefined /* compile Paint fence,Weed the garden ; search Paint fence,Weed the garden ; own ctx Weed the garden","filter undefined overdue compile Paint fence ; search Paint fence ; own ctx Paint fence","filter undefined /Beta & overdue compile Paint fence ; search Paint fence ; own ctx ","filter undefined /Al* compile Weed the garden ; search Weed the garden ; own ctx ","filter true /Alpha compile Weed the garden ; search Weed the garden ; own ctx ","filter true /* compile Paint fence,Weed the garden ; search Paint fence,Weed the garden ; own ctx Weed the garden","filter true overdue compile Buy garden hose,Paint fence ; search Buy garden hose,Paint fence ; own ctx Paint fence","filter true /Beta & overdue compile Paint fence ; search Paint fence ; own ctx ","filter true /Al* compile Weed the garden ; search Weed the garden ; own ctx ","filter false /Alpha compile Weed the garden ; search Weed the garden ; own ctx ","filter false /* compile Paint fence,Weed the garden ; search Paint fence,Weed the garden ; own ctx Weed the garden","filter false overdue compile Paint fence ; search Paint fence ; own ctx Paint fence","filter false /Beta & overdue compile Paint fence ; search Paint fence ; own ctx ","filter false /Al* compile Weed the garden ; search Weed the garden ; own ctx "], "search results page and filter context");
    // search ranking (lib/search-rank.js) loads lazily, and once loaded it reorders hits: load it first, so the order does not
    // depend on whether an earlier step already loaded it (the bundled build did, the plain one did not)
    await p.ev(() => lzSrc("lib/search-rank.js").then(() => !!window.TrellisSearchRank));
    same(await p.ev(() => {
      const out = []; S.settings.zk = { on: true }; saveSettings();
      try {
        const a = ZK.createNote({ title: "Rose care", body: "roses need sun #plants", type: "permanent" }); const b = ZK.createNote({ title: "Fleeting rose", body: "rose idea", type: "fleeting" });
        const c = ZK.createNote({ title: "Soil", body: "loam #plants/soil", type: "literature" });
        // equal scores fall back to the newest save: fixed save times, so a slow runner (notes saved in different ms) reads the same order
        [c, b, a].forEach((n, i) => { AFP.get(n.id).updatedAt = 1797000000000 + i; });
        const show = h => (Array.isArray(h) ? h.map(x => (x && (x.p || x.page || x).id && AFP.titleOf(x.p || x.page || x)) || typeof x).join(",") : xoK.sig(typeof h === "string" ? h : JSON.stringify(h)));
        for (const [q, o] of [["", {}], ["rose", {}], ["rose", { type: "fleeting" }], ["plants", { tag: "plants" }], ["title:soil", {}], ["rose OR soil", { type: "permanent" }]]) out.push("zk " + JSON.stringify(q) + JSON.stringify(o) + " " + show(ZK.search(q, o)));
        go("zk"); const m = routeMeta("zk"); out.push("zk body " + xoK.sig(BODY.zk(m))); out.push("zk body other " + xoK.sig(BODY.zk(Object.assign({}, m, { zk: "graph" }))));
        S.settings.w11sSaved = [{ id: "s1", name: "Roses", q: "rose", where: "zk" }]; saveSettings(); out.push("zk body chips " + xoK.sig(BODY.zk(m)));
        out.push("a " + !!a);
      } catch (e) { out.push("threw " + e.message); }
      return out.map(xoN);
    }), ["zk \"\"{} Rose care,Fleeting rose,Soil","zk \"rose\"{} Fleeting rose,Rose care","zk \"rose\"{\"type\":\"fleeting\"} Fleeting rose","zk \"plants\"{\"tag\":\"plants\"} Soil,Rose care","zk \"title:soil\"{} Soil","zk \"rose OR soil\"{\"type\":\"permanent\"} Rose care","zk body nav.zk-tabs div.zk-bar div.seg.zk-seg div #7dfc1ba5","zk body other p.muted #14bb5d64","zk body chips nav.zk-tabs div.zk-bar div.w11s-zchips div.seg.zk-seg div #2d0551a6","a true"], "slip-box search and bar");
  });

  // XO-65 projects and areas: the project dialog's additions (templates, repeat, attachments, gallery), the area dialog
  // (tags, parent folder, delete), task → project, the project page (views bar, calendar settings, cover), saved filters
  await T("XO-65", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p); await p.ev(() => Lazy.load("database")); // the project calendar view's settings: drawn by the database group once loaded (idle-loaded; the calendar group's idle load beside it made the timing vary)
    same(await p.ev(() => {
      const out = []; const E = xoK.el;
      const pj = createProject({ name: "Alpha" }); const tk = createTask({ title: "Step task", status: "next", projectId: pj.id, steps: [{ id: "s1", text: "one" }, { id: "s2", text: "two" }] });
      S.settings.toProjExpand = "on"; saveSettings();
      out.push(xoK.tr("new project", () => ACT["new-project"](E({}))));
      out.push(xoK.tr("new project (parent)", () => ACT["new-project"](E({ parent: pj.id }))));
      out.push(xoK.tr("edit project", () => ACT["edit-project"](E({ id: pj.id }))));
      go("project-" + pj.id); out.push(xoK.tr("edit project from its page", () => ACT["edit-project"](E({}))));
      out.push(xoK.tr("template pick", () => ACT["tpl-pick"](E({ v: "project" }))));
      out.push(xoK.tr("template pick, task", () => ACT["tpl-pick"](E({ v: "task" }))));
      closeModal();
      S.settings.areas = [{ id: "A1", name: "Home", tags: ["h"] }, { id: "A2", name: "Kids", parentId: "A1" }, { id: "A3", name: "Work" }]; saveSettings();
      out.push(xoK.tr("new area", () => ACT["new-area"](E({}))));
      out.push(xoK.tr("edit area", () => ACT["edit-area"](E({ id: "A1" }))));
      const form = () => document.querySelector('#modalWrap form[data-form="pj-area"]');
      const fill = (n, v) => { const e = form().querySelector(`[name="${n}"]`); if (e) e.value = v; return !!e; };
      out.push("fields " + [fill("name", "Home 2"), fill("oxtags", "a, #b"), fill("w9dParent", "A3")].join(","));
      out.push(xoK.tr("save area", () => ACT["form:pj-area"](form())) + " | " + JSON.stringify(S.settings.areas.map(a => [a.name, a.parentId || "", (a.tags || []).join("+")])));
      ACT["new-area"](E({})); fill("name", "Fresh"); fill("oxtags", "x"); fill("w9dParent", "A1");
      out.push(xoK.tr("save new area", () => ACT["form:pj-area"](form())) + " | " + JSON.stringify(S.settings.areas.map(a => [a.name, a.parentId || "", (a.tags || []).join("+")])));
      out.push(xoK.tr("delete area, first click", () => ACT["pj-area-del"](E({ id: "A1" }))) + " | " + S.settings.areas.length);
      out.push(xoK.tr("delete area, confirm", () => ACT["pj-area-del"](E({ id: "A1" }))) + " | " + JSON.stringify(S.settings.areas.map(a => [a.name, a.parentId || ""])));
      out.push(xoK.tr("delete a missing area", () => ACT["pj-area-del"](E({ id: "nope" }))));
      closeModal(); openDrawer(tk.id);
      out.push(xoK.tr("task to project", () => ACT["d-to-project"]()) + " | expand " + (document.querySelector('#modalWrap input[name="expand"]') || {}).checked);
      S.settings.toProjExpand = "off"; saveSettings(); out.push(xoK.tr("task to project, off", () => ACT["d-to-project"]()) + " | expand " + (document.querySelector('#modalWrap input[name="expand"]') || {}).checked);
      closeModal(); closeDrawer();
      // the project page
      const pb = () => xoK.sig(BODY.project(routeMeta("project-" + pj.id)));
      go("project-" + pj.id); out.push("project " + pb());
      pj.cover = { kind: "color", v: "#336699" }; saveProject(pj); out.push("cover " + pb());
      pj.noteList = true; saveProject(pj); out.push("note list " + pb()); pj.noteList = false; saveProject(pj);
      pj.views = [{ id: "v1", kind: "calendar", name: "Cal" }]; pj.viewId = "v1"; saveProject(pj); out.push("calendar view " + pb());
      pj.views[0].hideWeekends = true; saveProject(pj); out.push("calendar view, settings " + pb());
      out.push("missing " + xoK.sig(BODY.project({ kind: "project", pid: "nope" })));
      // saved filters
      S.settings.filters = [{ id: "f1", name: "Two", query: "#a, #b" }, { id: "f2", name: "Avail", query: "#a", availability: "available" }, { id: "f3", name: "One", query: "#b" }]; saveSettings();
      createTask({ title: "Tag a", status: "next", tags: ["a"] }); createTask({ title: "Tag b", status: "next", tags: ["b"] }); createTask({ title: "Later a", status: "next", tags: ["a"], defer: addDays(today(), 3) });
      for (const f of ["f1", "f2", "f3"]) { go("filter-" + f); out.push("filter " + f + " " + xoK.sig(BODY.savedfilter(routeMeta("filter-" + f)))); }
      return out.map(xoN);
    }), ["new project => undef ; ops  ; toasts  ; hash #inbox ; modal 3a01fa04 tpl-pick,w7u-gallery,pj-project,close-modal /30","new project (parent) => undef ; ops  ; toasts  ; hash #inbox ; modal 3e6bbc2a tpl-pick,w7u-gallery,pj-project,close-modal /30","edit project => undef ; ops  ; toasts  ; hash #inbox ; modal 4b3bb4e0 pj-project,close-modal /30","edit project from its page => undef ; ops  ; toasts  ; hash #project-<id1> ; modal fe047e7e pj-project,close-modal /30","template pick => undef ; ops  ; toasts  ; hash #project-<id1> ; modal e72736fb w7u-gallery,nav,close-modal /0","template pick, task => undef ; ops  ; toasts  ; hash #project-<id1> ; modal 5832e19c nav,close-modal /0","new area => undef ; ops  ; toasts  ; hash #project-<id1> ; modal e3fbb2f4 pj-area,close-modal,edit-area,edit-area,edit-area /12","edit area => undef ; ops  ; toasts  ; hash #project-<id1> ; modal eddcc60b pj-area,pj-area-del,close-modal,edit-area,edit-area,edit-area /12","fields true,true,true","save area => undef ; ops settings:put ; toasts  ; hash #project-<id1> ; modal - | [[\"Home 2\",\"A3\",\"a+b\"],[\"Kids\",\"A1\",\"\"],[\"Work\",\"\",\"\"]]","save new area => undef ; ops settings:put ; toasts  ; hash #project-<id1> ; modal - | [[\"Home 2\",\"A3\",\"a+b\"],[\"Kids\",\"A1\",\"\"],[\"Work\",\"\",\"\"],[\"Fresh\",\"A1\",\"x\"]]","delete area, first click => undef ; ops  ; toasts  ; hash #project-<id1> ; modal 251287a0 pj-area,pj-area-del,close-modal,edit-area,edit-area,edit-area,edit-area /12 | 4","delete area, confirm => undef ; ops settings:put ; toasts Deleted area “Home 2”. Its projects are kept under No area. ; hash #project-<id1> ; modal - | [[\"Kids\",\"A3\"],[\"Work\",\"\"],[\"Fresh\",\"A3\"]]","delete a missing area => undef ; ops  ; toasts  ; hash #project-<id1> ; modal -","task to project => undef ; ops  ; toasts  ; hash #project-<id1> ; modal 4003109 mg-toproj,w7u-tp-set,close-modal /2 | expand true","task to project, off => undef ; ops  ; toasts  ; hash #project-<id1> ; modal b4d42081 mg-toproj,w7u-tp-set,close-modal /2 | expand false","project div.filters.listbar.vx-bar div.pv.pv-list #416e9151","cover div.w9u-pcover div.filters.listbar.vx-bar div.pv.pv-list #a84aa464","note list div.w9u-pcover div.filters.listbar.vx-bar div.vx-notes #cc01e20e","calendar view div.w9u-pcover div.filters.listbar.vx-bar div.filters.afd-bar.afd-calset div.vx-pcal #fc503940","calendar view, settings div.w9u-pcover div.filters.listbar.vx-bar div.pv.pv-calendar #633c11ba","missing  #811c9dc5","filter f1 div.pv.pv-list.tt-parts #5d2bbd46","filter f2 div.pv.pv-list #9fe41aae","filter f3 div.pv.pv-list #4392feb4"], "project and area dialogs, task to project, project page, saved filters");
  });

  // XO-66 pages and the slip box: the page body (slip box, daily and template panels, references), More (PDF), the
  // Trash's Pages tab, page links in task notes, Unsplash covers, the slip-box import (BibTeX), deleting a workspace
  await T("XO-66", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p);
    same(await p.ev(async () => {
      const out = []; const E = xoK.el;
      S.settings.zk = { on: true }; saveSettings();
      out.push("bib import " + JSON.stringify(ZK.importFiles([{ name: "refs.bib", text: "@book{knuth84, title={Literate Programming}, author={Knuth, Donald}, year={1984}}" }, { name: "Note one.md", text: "# Note one\nbody [@knuth84]" }]).map(x => typeof x === "object" ? Object.keys(x).length : x)) + " " + JSON.stringify(window.W11S && W11S.lastBibImport || null));
      const pg = AFP.create({ title: "Plain page", body: "Cites [@knuth84] here" });
      const note = ZK.createNote({ title: "A note", body: "note body [@knuth84]", type: "permanent" });
      const box = ZK.boxPage ? ZK.boxPage() : null;
      const pages = [["plain", pg], ["note", note], ["box", box]].concat(AFP.list ? [] : []);
      for (const [label, x] of pages) if (x) { go("page-" + x.id); out.push("page " + label + " " + xoK.sig(BODY["afp-page"]({ kind: "afp-page", pageId: x.id }))); }
      if (window.W11N && W11N.openDaily) { try { W11N.openDaily(today()); const d = Object.values(S.pages || {}).find(x => x.daily); if (d) out.push("daily " + xoK.sig(BODY["afp-page"]({ kind: "afp-page", pageId: d.id }))); } catch (e) { out.push("daily threw " + e.message); } }
      out.push(xoK.tr("more", () => ACT["afp-more"](E({ v: pg.id }), null, { v: pg.id })));
      out.push(xoK.tr("more, missing", () => ACT["afp-more"](E({ v: "nope" }), null, { v: "nope" })));
      closeModal();
      // page links in task notes
      const t = createTask({ title: "Linker", status: "next", notes: "see [[" }); openDrawer(t.id);
      out.push(xoK.tr("link a page", () => ACT["lp-pick"](E({ k: "page", v: pg.id }))) + " | " + xoN(S.tasks[t.id].notes));
      const t2 = createTask({ title: "Target task", status: "next" }); S.tasks[t.id].notes = "x [["; saveTask(S.tasks[t.id]);
      out.push(xoK.tr("link a task", () => ACT["lp-pick"](E({ k: "task", v: t2.id }))) + " | " + xoN(S.tasks[t.id].notes));
      closeDrawer();
      // Unsplash: a page cover, else a list background
      W7D.uns.results = [{ id: "ph1", url: "https://images.unsplash.com/photo-1", thumb: "https://images.unsplash.com/photo-1t", author: "Ann", authorUrl: "https://unsplash.com/@ann" }];
      out.push(xoK.tr("cover from Unsplash", () => ACT["w7d-uns-use"](E({ v: "ph1", route: "afpcover-" + pg.id }))) + " | " + JSON.stringify(AFP.get(pg.id).cover));
      out.push(xoK.tr("list background from Unsplash", () => ACT["w7d-uns-use"](E({ v: "ph1", route: "inbox" }))) + " | " + JSON.stringify((lpGet("uxThemes", null) || S.settings.uxThemes || {}).inbox || null));
      out.push(xoK.tr("Unsplash, unknown photo", () => ACT["w7d-uns-use"](E({ v: "zz", route: "afpcover-" + pg.id }))));
      // the Trash
      const gone = AFP.create({ title: "Old page" }); AFP.trash(gone.id); trashTask(createTask({ title: "Old task", status: "next" }).id);
      for (const tab of ["tasks", "pages"]) { S.ui.trashTab = tab; out.push("trash " + tab + " " + xoK.sig(BODY.trash(routeMeta("trash"))) + " tab after " + S.ui.trashTab); }
      S.ui.trashTab = "tasks";
      // the slip-box import
      out.push(xoK.tr("import dialog", () => ACT["zk-import"]()) + " | " + [...document.querySelectorAll("#modalWrap input[type=file]")].map(i => i.accept).join(" / "));
      const file = (n, t) => new File([t], n, { type: "text/plain" });
      out.push(await xoK.atr("import a .bib", () => ACT["zk-import-files"]({ files: [file("more.bib", "@article{doe20, title={On Things}, author={Doe, J}, year={2020}}")], value: "x" })) + " | " + Object.keys(S.settings.w11sBib || {}).sort().join(","));
      out.push(await xoK.atr("import .bib and .md", () => ACT["zk-import-files"]({ files: [file("b.bib", "@misc{x1, title={X}}"), file("Mixed.md", "# Mixed\ntext")], value: "x" })) + " | " + Object.keys(S.settings.w11sBib || {}).sort().join(",") + " | " + Object.values(S.pages || {}).filter(x => /Mixed/.test(AFP.titleOf(x))).length);
      out.push(await xoK.atr("import .md only", () => ACT["zk-import-files"]({ files: [file("Solo.md", "# Solo\ntext")], value: "x" })) + " | " + Object.values(S.pages || {}).filter(x => /Solo/.test(AFP.titleOf(x))).length);
      // deleting a workspace
      S.settings.workspaces = [{ id: "w2", name: "Work" }]; saveSettings(); go("settings");
      out.push(xoK.tr("delete workspace, first", () => ACT["ox-ws-del"](E({}), null, { v: "w2" })) + " | " + JSON.stringify(S.settings.workspaces.map(w => w.id)));
      out.push(xoK.tr("delete workspace, confirm", () => ACT["ox-ws-del"](E({}), null, { v: "w2" })) + " | " + JSON.stringify(S.settings.workspaces.map(w => w.id)));
      return out.map(xoN);
    }), ["bib import [18] {\"found\":1,\"added\":1,\"updated\":0}","page plain article.afp-doc.afp-afe-doc #7fc3fda2","page note article.afp-doc.afp-afe-doc #49cd0d45","page box article.afp-doc.afp-afe-doc #22f6f82c","more => undef ; ops  ; toasts  ; hash #page-<id3> ; modal 138b1252 afp-turn,afp-move,afp-icon,afp-cover,afp-exp-md,w9p-pdf,afp-print,xo-open-page,afp-dup,afp-import,plr-pg-move,dxh-open,dxp-open,dxp-html-page,dxk-pagelink,dxa-mind,dxa-slides,dxa-slides-board,dxi-copymd,dxo-pg-coll,dxo-pg-folder,dxr-png,om-desc-tg,om-type-pick,om-tpl-use,om-home,om-widget-add,om-layout,om-related,afp-trash,close-modal /0","more, missing => undef ; ops  ; toasts  ; hash #page-<id3> ; modal 138b1252 afp-turn,afp-move,afp-icon,afp-cover,afp-exp-md,w9p-pdf,afp-print,xo-open-page,afp-dup,afp-import,plr-pg-move,dxh-open,dxp-open,dxp-html-page,dxk-pagelink,dxa-mind,dxa-slides,dxa-slides-board,dxi-copymd,dxo-pg-coll,dxo-pg-folder,dxr-png,om-desc-tg,om-type-pick,om-tpl-use,om-home,om-widget-add,om-layout,om-related,afp-trash,close-modal /0","link a page => undef ; ops tasks:Linker ; toasts  ; hash #page-<id3> ; modal - | see [[page:<id1>|Plain page]]","link a task => undef ; ops tasks:Linker ; toasts  ; hash #page-<id3> ; modal - | x [[task:<id5>|Target task]]","cover from Unsplash => undef ; ops pages:Plain page ; toasts  ; hash #page-<id3> ; modal - | {\"kind\":\"url\",\"v\":\"https://images.unsplash.com/photo-1\",\"y\":50,\"credit\":{\"author\":\"Ann\",\"authorUrl\":\"https://unsplash.com/@ann\",\"id\":\"ph1\"}}","list background from Unsplash => undef ; ops settings:put ; toasts  ; hash #page-<id3> ; modal - | null","Unsplash, unknown photo => undef ; ops  ; toasts  ; hash #page-<id3> ; modal -","trash tasks div.tabbar.trash-bar p.muted div.list #caa3bb67 tab after tasks","trash pages div.tabbar.trash-bar p.muted div.list.afp-trash #c23b7398 tab after pages","import dialog => undef ; ops  ; toasts  ; hash #page-<id3> ; modal 78dea196 close-modal /0 | .md,.markdown,.txt,.zip,image/*,.pdf,.bib,.json / ","import a .bib => promise undef ; ops settings:put ; toasts Imported 1 reference. ; hash #page-<id3> ; modal - | doe20,knuth84","import .bib and .md => promise undef ; ops settings:put,pages:Mixed ; toasts Imported 1 reference./Imported 1 note. ; hash #zk ; modal - | doe20,knuth84,x1 | 1","import .md only => promise undef ; ops pages:Solo ; toasts Imported 1 note. ; hash #zk ; modal - | 1","delete workspace, first => undef ; ops  ; toasts  ; hash #settings ; modal - | [\"w2\"]","delete workspace, confirm => undef ; ops settings:put ; toasts Deleted the workspace. Its items moved to Personal. ; hash #settings ; modal - | [\"default\"]"], "pages, slip box, Trash, links, covers, import, workspaces");
  });

  // XO-67 habits, focus and time: habit sections and archived habits, the counter form, focus records, repeats by lunar
  // month, the end-of-day save, reports and the work log, the forecast's due-soon group, row play, subtask estimates,
  // completing a project with open tasks, boards and panel rules
  await T("XO-67", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p); await p.ev(() => Lazy.load("reports").then(() => Lazy.load("timetracking"))); // metrics, celebration: the "reports" Lazy group; Worklog and Finish day: "timetracking" (both idle-loaded)
    same(await p.ev(() => {
      const out = []; const E = xoK.el; const T0 = today();
      S.settings.counters = [{ id: "c1", title: "Water", type: "click", section: "morning" }, { id: "c2", title: "Read", type: "click" }, { id: "c3", title: "Old", type: "click", archived: true }]; saveSettings();
      go("habits"); out.push("habits " + xoK.sig(BODY.habits(routeMeta("habits"))) + " | " + S.settings.counters.map(c => c.id).join(","));
      S.settings.counters.forEach(c => delete c.section); out.push("habits, no sections " + xoK.sig(BODY.habits(routeMeta("habits"))) + " | " + S.settings.counters.map(c => c.id).join(","));
      S.settings.counters = S.settings.counters.filter(c => !c.archived); out.push("habits, none archived " + xoK.sig(BODY.habits(routeMeta("habits"))));
      out.push(xoK.tr("new counter", () => ACT["sp-c-new"](E({}), null, {})));
      const sec = document.querySelector('#modalWrap [name="ttSection"]'); if (sec) sec.value = sec.options[1] ? sec.options[1].value : "";
      const fm = document.querySelector("#modalWrap form"); if (fm && fm.title) fm.title.value = "Stretch";
      out.push(xoK.tr("save counter", () => ACT["form:sp-c-save"](fm)) + " | " + JSON.stringify(S.settings.counters.map(c => [c.title, c.section || ""])));
      out.push(xoK.tr("edit counter", () => ACT["sp-c-edit"](E({ v: "c1" }), null, { v: "c1" })));
      const fm2 = document.querySelector("#modalWrap form"); out.push(xoK.tr("save edit", () => ACT["form:sp-c-save"](fm2)) + " | " + JSON.stringify(S.settings.counters.map(c => [c.title, c.section || ""])));
      go("tt-focus"); out.push("focus " + xoK.sig(BODY["tt-focus"](routeMeta("tt-focus"))));
      const lt = createTask({ title: "Lunar", status: "next" });
      out.push(xoK.tr("lunar repeat", () => ACT["tt-srep"](E({}, { value: "lunarM" }), null, { id: lt.id })) + " | " + (S.tasks[lt.id].due || "-") + " " + JSON.stringify(S.tasks[lt.id].ttRepeat || null));
      out.push(xoK.tr("weekly repeat", () => ACT["tt-srep"](E({}, { value: "" }), null, { id: lt.id })) + " | " + (S.tasks[lt.id].due || "-"));
      closeModal();
      // reports
      const dn = createTask({ title: "Done one", status: "next", timeSpent: { [T0]: 1800000 } }); completeTask(dn.id);
      go("progress"); out.push("progress " + xoK.sig(BODY.progress(routeMeta("progress"))));
      go("worklog"); out.push("worklog " + xoK.sig(BODY.worklog(routeMeta("worklog"))));
      out.push(xoK.tr("end of day save", () => ACT["sp-fd-save"]()) + " | confetti " + document.querySelectorAll(".vx-confetti, [class*=confetti]").length);
      S.settings.vxCelebrate = false; out.push(xoK.tr("end of day save, quiet", () => ACT["sp-fd-save"]()));
      createTask({ title: "Due in two", status: "next", due: addDays(T0, 2) }); S.settings.badgeSoonDays = 3; saveSettings();
      go("forecast"); out.push("forecast " + xoK.sig(BODY.forecast(routeMeta("forecast")))); S.ui.fcDay = addDays(T0, 1); out.push("forecast tomorrow " + xoK.sig(BODY.forecast(routeMeta("forecast")))); S.ui.fcDay = null;
      // row play
      const pt = createTask({ title: "Play me", status: "next" }); go("next"); render();
      const row = () => document.querySelector(`#viewBody .row[data-id="${pt.id}"] [data-act="sp-play"]`) || E({});
      const ev = { stopPropagation() {} };
      out.push(xoK.tr("play, tracking", () => ACT["sp-play"](row(), ev, { id: pt.id, task: S.tasks[pt.id] })) + " | " + JSON.stringify(typeof SP !== "undefined" && SP.cur ? SP.cur() : null) + " " + S.ui.focusTask);
      S.settings.rowPlay = "pomodoro"; saveSettings();
      out.push(xoK.tr("play, pomodoro", () => ACT["sp-play"](row(), ev, { id: pt.id, task: S.tasks[pt.id] })) + " | " + S.ui.focusTask + " " + POMO.mode + " " + POMO.running);
      out.push(xoK.tr("play, pomodoro again", () => ACT["sp-play"](row(), ev, { id: pt.id, task: S.tasks[pt.id] })) + " | " + POMO.running);
      out.push(xoK.tr("play outside a row", () => ACT["sp-play"](E({}), ev, { id: pt.id, task: S.tasks[pt.id] })) + " | " + POMO.running);
      S.settings.rowPlay = ""; saveSettings();
      // subtask estimates
      S.settings.spvEstSub = 15; S.settings.spvEstTask = 30; saveSettings();
      const par = createTask({ title: "Parent", status: "next" }); const kf = document.createElement("form"); kf.dataset.id = par.id; kf.innerHTML = '<input name="title" value="Child ~5m">';
      out.push(xoK.tr("subtask", () => ACT["form:kp-subtask"](kf)) + " | " + Object.values(S.tasks).filter(t => /Child/.test(t.title)).map(t => t.title + ":" + (t.estimate || 0)).join(","));
      kf.innerHTML = '<input name="title" value="Child two">'; out.push(xoK.tr("subtask, no estimate", () => ACT["form:kp-subtask"](kf)) + " | " + Object.values(S.tasks).filter(t => /Child/.test(t.title)).map(t => t.title + ":" + (t.estimate || 0)).join(","));
      // completing a project with open tasks
      const cp = createProject({ name: "Wrap up" }); const keep = createProject({ name: "Keep" }); createTask({ title: "Open A", status: "next", projectId: cp.id }); createTask({ title: "Open B", status: "next", projectId: cp.id });
      go("project-" + cp.id); S.ui.w5uPcOpen = "p:" + keep.id;
      out.push(xoK.tr("complete project, move open tasks", () => ACT["pj-complete"](E({ id: cp.id }), null, { id: cp.id })) + " | " + Object.values(S.tasks).filter(t => /^Open/.test(t.title)).map(t => t.title + ">" + ((S.projects[t.projectId] || {}).name || t.status)).join(","));
      closeModal(); go("inbox"); out.push(xoK.tr("complete project, off its page", () => ACT["pj-complete"](E({ id: keep.id }), null, { id: keep.id })));
      closeModal();
      // boards and panel rules
      S.settings.boards = [{ id: "b1", title: "Board", panels: [{ id: "p1", title: "Short", estMax: 30 }, { id: "p2", title: "Overdue", dueRange: "overdue" }, { id: "p3", title: "All" }] }, { id: "b2", title: "Listy", layout: "list", panels: [{ id: "q1", title: "Backlog", backlog: "only" }] }]; saveSettings();
      createTask({ title: "Quick", status: "next", estimate: 10 }); createTask({ title: "Late", status: "next", due: addDays(T0, -1), estimate: 60 }); const bl = createTask({ title: "Someday-ish", status: "next" }); bl.backlog = true; saveTask(bl);
      go("boards"); out.push("boards " + xoK.sig(BODY.boards(routeMeta("boards"))));
      for (const b of S.settings.boards) { go("board-" + b.id); const m = routeMeta("board-" + b.id) || { kind: "sp-board", board: b }; out.push("board " + b.id + " " + xoK.sig(BODY["sp-board"](m))); }
      out.push("match " + Object.values(S.tasks).filter(t => !t.deletedAt).map(t => t.title + ":" + S.settings.boards[0].panels.map(pp => SP.matchPanel(t, pp) ? 1 : 0).join("")).join(","));
      return out.map(xoN);
    }), ["habits h3.tt-hsec div.sp-cards h3.tt-hsec div.sp-cards div.w5u-harch #aa05a961 | c1,c2,c3","habits, no sections div.sp-cards div.w5u-harch #c14557bb | c1,c2,c3","habits, none archived div.sp-cards #eca73e5f","new counter => undef ; ops  ; toasts  ; hash #habits ; modal a480dd1c sp-c-save,close-modal /19","save counter => undef ; ops settings:put ; toasts  ; hash #habits ; modal - | [[\"Water\",\"\"],[\"Read\",\"\"],[\"Stretch\",\"afternoon\"]]","edit counter => undef ; ops  ; toasts  ; hash #habits ; modal 2e989899 sp-c-save,close-modal /19","save edit => undef ; ops settings:put ; toasts  ; hash #habits ; modal - | [[\"Water\",\"\"],[\"Read\",\"\"],[\"Stretch\",\"afternoon\"]]","focus div.filters.w5u-frec-bar div.filters div.tt-tiles div.empty #885deee","lunar repeat => undef ; ops tasks:Lunar ; toasts  ; hash #focus ; modal - | 2026-11-17 {\"kind\":\"lunarM\",\"stage\":0}","weekly repeat => undef ; ops tasks:Lunar ; toasts  ; hash #focus ; modal - | 2026-11-17","progress div.stats div.card div.card.pg-week div.card.vx-metrics #312caee4","worklog div.empty #9a6b681a","end of day save => undef ; ops tasks:Done one,settings:put ; toasts  ; hash #focus ; modal - | confetti 1","end of day save, quiet => undef ; ops settings:put ; toasts  ; hash #focus ; modal -","forecast div.fc-strip-wrap h2.fc-h div.group div.group #76fc4de2","forecast tomorrow div.fc-strip-wrap h2.fc-h div.empty #d1376387","play, tracking => undef ; ops tasks:Play me,settings:put ; toasts Tracking time on “Play me” ; hash #next ; modal - | null null","play, pomodoro => undef ; ops  ; toasts Focus session started: Play me ; hash #next ; modal - | <id8> work true","play, pomodoro again => undef ; ops tasks:Play me,settings:put,tasks:Play me,settings:put ; toasts  ; hash #next ; modal - | false","play outside a row => undef ; ops settings:put ; toasts Tracking time on “Play me” ; hash #next ; modal - | false","subtask => undef ; ops tasks:Child ~5m,tasks:Parent,tasks:Child ~5m ; toasts Subtask added ; hash #next ; modal - | Child ~5m:15","subtask, no estimate => undef ; ops tasks:Child two,tasks:Parent,tasks:Child two ; toasts Subtask added ; hash #next ; modal - | Child ~5m:15,Child two:15","complete project, move open tasks => undef ; ops tasks:Open A,tasks:Open B,projects:Wrap up ; toasts Completed project “Wrap up” ; hash #project-<id3> ; modal ce27a214 w5u-sum-undo,nav,close-modal /0 | Open A>Keep,Open B>Keep","complete project, off its page => undef ; ops  ; toasts  ; hash #inbox ; modal -","boards div.sp-cards div.hstack p.muted.vx-note #b43e9ef8","board b1 div.filters.vx-bar div.sp-board div.vx-rules-row #e475335c","board b2 div.filters.vx-bar div.vx-lrow div.vx-rules-row #cd2d36b3","match Lunar:001,Done one:001,Due in two:001,Play me:001,Parent:001,Child ~5m:101,Child two:101,Open A:001,Open B:001,Quick:101,Late:011,Someday-ish:001"], "habits, focus, reports, forecast, row play, subtasks, project completion, boards");
  });

  // XO-68 lists and bulk actions: search filters cleared, Done ↔ Archived and new destinations, snapshots before bulk
  // deletes, the CSV export, select mode, folds remembered, the contexts browser, Someday projects, Inbox snoozes and
  // sections, the templates page, the task menu's target, voice comments
  await T("XO-68", async (p, ok, same) => {
    await PAUSE(p); await norm(p); await xoKit(p); await p.ev(() => Promise.all([Lazy.load("gallery"), Lazy.load("importers")])); // the Templates page's gallery section (a Lazy group, idle-loaded); the CSV export's Importers
    same(await p.ev(() => {
      const out = []; const E = xoK.el; const T0 = today();
      const snaps = () => (window.recoverySnapshots() || []).map(s => s.label).join("/");
      const a = createTask({ title: "Alpha", status: "next", contexts: ["@home"] }), b = createTask({ title: "Beta", status: "done" }), c = createTask({ title: "Gamma", status: "next", contexts: ["@work"] });
      completeTask(b.id); updateTask(b.id, { status: "archived" });
      // search filters
      Object.assign(filterState("search"), { status: ["next"], scope: "tasks", loc: "x", incDone: true, incArch: true });
      const sc = document.createElement("div"); sc.dataset.fscope = "search"; const btn = document.createElement("button"); sc.appendChild(btn); document.body.appendChild(sc);
      out.push(xoK.tr("clear search filters", () => ACT["f-clear"](btn)) + " | " + JSON.stringify(filterState("search")));
      const nx = document.createElement("div"); nx.dataset.fscope = "next"; const b2 = document.createElement("button"); nx.appendChild(b2); document.body.appendChild(nx); filterState("next").tags = ["x"];
      out.push(xoK.tr("clear next filters", () => ACT["f-clear"](b2)) + " | " + JSON.stringify(filterState("next").tags));
      // bulk status / project
      S.sel = new Set([b.id]); out.push(xoK.tr("archived back to done", () => ACT["bulk-status"](E({}, { value: "done" }))) + " | " + S.tasks[b.id].status + " " + S.sel.size);
      S.sel = new Set([b.id]); out.push(xoK.tr("done to archived", () => ACT["bulk-status"](E({}, { value: "archived" }))) + " | " + S.tasks[b.id].status + " " + S.sel.size);
      S.sel = new Set([a.id]); out.push(xoK.tr("plain status", () => ACT["bulk-status"](E({}, { value: "waiting" }))) + " | " + S.tasks[a.id].status);
      const pj = createProject({ name: "Dest" }); S.sel = new Set([a.id, c.id]);
      out.push(xoK.tr("bulk to project", () => ACT["bulk-project"](E({}, { value: pj.id }))) + " | " + [a, c].map(t => (S.projects[S.tasks[t.id].projectId] || {}).name).join(","));
      S.sel = new Set([a.id]); const np = E({}, { value: "__newproj" }); out.push(xoK.tr("bulk to a new project", () => ACT["bulk-project"](np)) + " | " + np.value); closeModal();
      // snapshots before bulk deletes
      S.sel = new Set([a.id, c.id]); out.push(xoK.tr("bulk trash", () => ACT["bulk-trash"](E({}))) + " | " + snaps());
      S.sel = new Set([createTask({ title: "Solo", status: "next" }).id]); out.push(xoK.tr("bulk trash one", () => ACT["bulk-trash"](E({}))) + " | " + snaps());
      go("trash"); S.sel = new Set([a.id]); const pu = document.createElement("button");
      out.push(xoK.tr("purge, first click", () => ACT["trash-bulk-purge"](pu)) + " | " + snaps());
      out.push(xoK.tr("purge, confirm", () => ACT["trash-bulk-purge"](pu)) + " | " + snaps() + " | " + !!S.tasks[a.id]);
      const em = document.createElement("button"); out.push(xoK.tr("empty, first", () => ACT["trash-empty"](em)) + " | " + snaps()); out.push(xoK.tr("empty, confirm", () => ACT["trash-empty"](em)) + " | " + snaps());
      // export, select mode, open
      go("next"); const d = createTask({ title: "Delta", status: "next" }), e2 = createTask({ title: "Eps", status: "next" }); render();
      S.sel = new Set([d.id]); out.push(xoK.tr("export csv", () => ACT["bulk-export"]()));
      S.ui.w9uSel = true; out.push(xoK.tr("clear selection", () => ACT["bulk-clear"]()) + " | " + S.ui.w9uSel + " " + S.sel.size);
      out.push(xoK.tr("open", () => ACT.open(E({}), null, { id: d.id, task: S.tasks[d.id] })) + " | open " + S.openId + " sel " + S.sel.size); closeDrawer();
      S.ui.w9uSel = true; out.push(xoK.tr("open in select mode", () => ACT.open(E({}), null, { id: e2.id, task: S.tasks[e2.id] })) + " | open " + S.openId + " sel " + [...S.sel].length); S.ui.w9uSel = false; S.sel.clear();
      S.sel = new Set([d.id]); out.push(xoK.tr("open with a selection", () => ACT.open(E({}), null, { id: e2.id, task: S.tasks[e2.id] })) + " | open " + S.openId + " sel " + [...S.sel].length); S.sel.clear();
      // folds
      S.ui.expanded = { "p-x": false }; out.push(xoK.tr("fold", () => ACT.twist(E({ default: "open" }), { stopPropagation() {} }, { v: "grp-a" })) + " | " + JSON.stringify(S.ui.expanded) + " " + JSON.stringify(lpGet("expanded", null)));
      // contexts, someday, inbox, templates
      go("contexts"); out.push("contexts " + xoK.sig(BODY.contexts(routeMeta("contexts"))));
      S.settings.somedaySections = [{ id: "sd1", title: "Ideas" }]; createProject({ name: "Dreams", status: "someday" }); saveSettings();
      go("someday"); out.push("someday " + xoK.sig(BODY.someday(routeMeta("someday"))));
      const i1 = createTask({ title: "Inbox one", status: "inbox" }); const i2 = createTask({ title: "Snoozed", status: "inbox" }); i2.snoozedUntil = addDays(T0, 3); saveTask(i2);
      go("inbox"); out.push("inbox " + xoK.sig(BODY.inbox(routeMeta("inbox"))));
      S.settings.inboxSections = [{ id: "is1", title: "Calls" }]; saveSettings(); const i3 = createTask({ title: "Call Bob", status: "inbox" }); i3.sectionId = "is1"; saveTask(i3);
      out.push("inbox sections " + xoK.sig(BODY.inbox(routeMeta("inbox"))));
      go("templates"); out.push("templates " + xoK.sig(BODY.templates(routeMeta("templates"))));
      // the task menu's target
      go("next"); render();
      out.push(xoK.tr("menu", () => Interact.openMenu(d.id, 40, 40)) + " | " + S.ui.cmTarget + " " + (document.querySelector("#ctxMenu") ? xoK.H(document.querySelector("#ctxMenu").innerHTML) : "-"));
      Interact.closeMenu();
      // voice comments
      const vt = createTask({ title: "Voice", status: "next", comments: [{ id: "cm1", text: "hi", voice: "att1" }, { id: "cm2", text: "plain" }], attachments: [{ id: "att1", name: "v.webm" }, { id: "att2", name: "x" }] }); openDrawer(vt.id);
      out.push(xoK.tr("delete voice comment", () => ACT["cmt-del"](E({}), null, { v: "cm1" })) + " | " + JSON.stringify([(S.tasks[vt.id].comments || []).map(x => x.id), (S.tasks[vt.id].attachments || []).map(x => x.id)]));
      out.push(xoK.tr("delete plain comment", () => ACT["cmt-del"](E({}), null, { v: "cm2" })) + " | " + JSON.stringify([(S.tasks[vt.id].comments || []).map(x => x.id), (S.tasks[vt.id].attachments || []).map(x => x.id)]));
      closeDrawer(); sc.remove(); nx.remove();
      return out.map(xoN);
    }), ["clear search filters => undef ; ops  ; toasts  ; hash #inbox ; modal - | {\"ctx\":[],\"ctxMode\":\"any\",\"noContext\":false,\"tags\":[],\"project\":\"\",\"area\":\"\",\"due\":\"\",\"q\":\"\",\"status\":[],\"scope\":\"all\",\"loc\":\"\",\"incDone\":false,\"incArch\":false,\"energy\":null,\"time\":null,\"prio\":[]}","clear next filters => undef ; ops  ; toasts  ; hash #inbox ; modal - | []","archived back to done => undef ; ops tasks:Beta ; toasts Moved 1 back to Done ; hash #inbox ; modal - | done 0","done to archived => undef ; ops tasks:Beta ; toasts Moved 1 to Archived ; hash #inbox ; modal - | archived 0","plain status => undef ; ops tasks:Alpha ; toasts Moved 1 to Waiting for ; hash #inbox ; modal - | waiting","bulk to project => undef ; ops tasks:Alpha,tasks:Gamma ; toasts Moved ; hash #inbox ; modal - | Dest,Dest","bulk to a new project => undef ; ops  ; toasts  ; hash #inbox ; modal f33d83ab mg-bulknew,close-modal /1 | ","bulk trash => undef ; ops tasks:Alpha,tasks:Gamma ; toasts Moved 2 to Trash ; hash #inbox ; modal - | Before deleting 2 tasks","bulk trash one => undef ; ops tasks:Solo ; toasts Moved 1 to Trash ; hash #inbox ; modal - | Before deleting 2 tasks","purge, first click => undef ; ops  ; toasts  ; hash #trash ; modal - | Before deleting 2 tasks","purge, confirm => undef ; ops tasks:Alpha ; toasts Deleted 1 item for good ; hash #trash ; modal - | Before deleting 2 tasks/Before permanent delete | false","empty, first => undef ; ops  ; toasts  ; hash #trash ; modal - | Before deleting 2 tasks/Before permanent delete","empty, confirm => undef ; ops tasks:Gamma,tasks:Solo ; toasts Trash emptied ; hash #trash ; modal - | Before deleting 2 tasks/Before permanent delete","export csv => undef ; ops  ; toasts Saved 1 task to trellis-2026-11-17.csv ; hash #next ; modal -","clear selection => undef ; ops  ; toasts  ; hash #next ; modal - | false 0","open => undef ; ops  ; toasts  ; hash #next ; modal - | open <id4> sel 0","open in select mode => undef ; ops  ; toasts  ; hash #next ; modal - | open null sel 1","open with a selection => undef ; ops  ; toasts  ; hash #next ; modal - | open null sel 2","fold => undef ; ops  ; toasts  ; hash #next ; modal - | {\"p-x\":false,\"grp-a\":false} {\"grp-a\":false}","contexts div.card.mg-cb h3.fl-h form.fl-inline div.fl-tree h3.fl-h form.fl-inline div.fl-tree #9d48cef8","someday div.group div.group div.group.mg-sdproj form.inline-add #3ab41103","inbox div.list div.group div.ox-isec-bar #a1314561","inbox sections div.list div.group div.group.ox-isec div.ox-isec-bar #2d0d2e60","templates div.empty section.w7u-gal.w10a-gal #aa38b247","menu => undef ; ops  ; toasts  ; hash #next ; modal - | <id4> 849de5a7","delete voice comment => undef ; ops tasks:Voice ; toasts  ; hash #next ; modal - | [[\"cm2\"],[\"att2\"]]","delete plain comment => undef ; ops tasks:Voice ; toasts  ; hash #next ; modal - | [[],[\"att2\"]]"], "search filters, bulk actions, snapshots, export, select mode, folds, list pages, task menu, comments");
  });

  // XO-69 list backgrounds and themes (photo sync notes, Unsplash panel), the Jira source form, settings sections' extra
  // rows, plug-in objects and calls, view groupers and property hooks, the desktop folder in an isolated workspace
  await T("XO-69", async (p, ok, same) => {
    await norm(p); await xoKit(p); await p.ev(() => Lazy.load("calendar")); // the vx-ics settings rows: js/calendar/subscriptions-ui.js (the "calendar" Lazy group)
    same(await p.ev(async () => {
      const out = []; const E = xoK.el; const thm = () => JSON.stringify((S.settings.listThemes || {}).inbox || null);
      const sub = () => (document.querySelector("#modalWrap .ux-theme-modal .sub") || {}).textContent || "-";
      const uns = () => document.querySelectorAll("#modalWrap .w7d-uns").length;
      go("inbox"); render();
      out.push(xoK.tr("theme dialog", () => ACT["ux-theme"](E({ route: "inbox" }), { stopPropagation() {} })) + " | " + xoN(sub()) + " | uns " + uns());
      out.push(xoK.tr("set a colour", () => ACT["ux-bg-set"](E({ route: "inbox", v: "c:#336699" }))) + " | " + thm() + " | " + xoN(sub()) + " | uns " + uns());
      lpSet("w5bBgSync", false); out.push(xoK.tr("set a gradient, sync off", () => ACT["ux-bg-set"](E({ route: "inbox", v: "g:sunset" }))) + " | " + thm() + " | " + xoN(sub()));
      lpSet("w5bBgSync", true);
      out.push(await xoK.atr("upload a text file", () => ACT["ux-bg-upload"](E({ route: "inbox" }, { files: [new File(["x"], "a.txt", { type: "text/plain" })], value: "x" }))) + " | " + thm() + " | " + xoN(sub()) + " | uns " + uns());
      S.settings.bgPhotos = [{ id: "ph9", name: "p.jpg", size: 10 }]; saveSettings();
      const del = E({ v: "ph9" }, { textContent: "" });
      out.push(xoK.tr("delete a photo, first click", () => ACT["ux-img-del"](del)) + " | " + JSON.stringify(S.settings.bgPhotos.map(x => x.id)) + " " + JSON.stringify(del.dataset));
      out.push(await xoK.atr("delete a photo, confirm", () => ACT["ux-img-del"](del)) + " | " + JSON.stringify(S.settings.bgPhotos.map(x => x.id)));
      closeModal();
      // the Jira source form
      go("settings/integrations"); render();
      const f = () => document.querySelector('form[data-form="gx-src-add"]');
      const add = (type, base, user) => { const fm = f(); fm.type.value = type; if (fm.baseUrl) fm.baseUrl.value = base; if (fm.w10iUser) fm.w10iUser.value = user; if (fm.token) fm.token.value = "tok"; return xoK.tr("add " + type + " " + (base || "-") + " " + (user || "-"), () => ACT["form:gx-src-add"](fm)) + " | " + JSON.stringify((GXUI.srcList ? GXUI.srcList() : []).map(s => [s.type, s.user || "", s.baseUrl || ""])) + " | " + xoN(JSON.stringify(GXUI.msg && GXUI.msg.src || null)); };
      out.push(add("jira", "", "")); render(); out.push(add("jira", "https://x.atlassian.net", "")); render(); out.push(add("jira", "https://x.atlassian.net", "me@x.test")); render(); out.push(add("github", "", "ignored@x.test"));
      // settings sections' extra rows
      S.settings.vxIcs = [{ id: "f1", name: "Holidays", url: "" }]; S.settings.w9dCalHide = { f1: true }; saveSettings();
      for (const id of ["vx-ics", "w6d-planner", "tt-pomo", "vx-badge"]) { const s = SETTINGS_SECTIONS.find(x => x.id === id); out.push("section " + id + " " + (s ? xoK.sig(s.html()) : "none")); }
      // plug-in objects and calls
      const pj = createProject({ name: "Plug" }); const t = createTask({ title: "Plugged", status: "next", starred: true, projectId: pj.id, recurrence: { freq: "week", interval: 2, strategy: "strict", ends: { type: "never" } } });
      out.push("pluginTask " + xoN(JSON.stringify(OrgX.pluginTask(S.tasks[t.id], S.projects)).replace(/"(createdAt|updatedAt)":\d+/g, '"$1":N')));
      const r = { name: "P", commands: [], adds: 0 }; const API = OrgPlugins.API; const call = (label, fn) => { let v; try { v = xoN(JSON.stringify(fn())); } catch (e) { v = "threw " + e.message; } return label + " => " + v; };
      out.push(call("command", () => API.command(["c1", "Do it"], r)) + " | " + JSON.stringify(r.commands));
      out.push(call("projects.update", () => API["projects.update"]([pj.id, { name: "Plug 2", reviewEvery: { n: 2, unit: "week" } }], r)) + " | " + xoN(JSON.stringify([S.projects[pj.id].name, S.projects[pj.id].reviewEvery || null])));
      out.push(call("projects.update bad", () => API["projects.update"]([pj.id, { nope: 1 }], r)));
      out.push(call("projects.update missing", () => API["projects.update"](["zz", {}], r)));
      // view groupers and property hooks
      const cyc = { kind: "cycle", o: { projectId: pj.id } }, prj = { kind: "project", o: { id: pj.id } };
      out.push("defaultGroup " + JSON.stringify([[cyc, "kanban"], [cyc, "table"], [prj, "kanban"], [{ kind: "module", o: {} }, "list"], [prj, "table"]].map(([R, k]) => AFDB.defaultGroup(R, { kind: k }))));
      out.push("avail " + JSON.stringify(["pl:cycle", "pl:module"].map(k => [AFDB.GROUPERS[k].avail(prj), AFDB.GROUPERS[k].avail(cyc)])));
      S.projects[pj.id].features = { cycles: false }; saveProject(S.projects[pj.id]);
      out.push("avail, cycles off " + JSON.stringify(["pl:cycle", "pl:module"].map(k => [AFDB.GROUPERS[k].avail(prj), AFDB.GROUPERS[k].avail(cyc)])));
      out.push("propsOf " + xoN(JSON.stringify(TWU.propsOf(S.tasks[t.id]))));
      // the folder provider (not in an isolated workspace here): Chromium offers the web folder (G8, js/sync/folder-fsa.js)
      const fp = (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : []).find(x => x.id === "folder");
      out.push("folder available " + (fp ? String(fp.available()) : "none"));
      return out.map(xoN);
    }), ["theme dialog => undef ; ops  ; toasts  ; hash #inbox ; modal 195f54de ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | The choice syncs with your lists. Uploaded photos sync too, made smaller (up to 400 KB); a photo that can't be made that small stays on this device. | uns 1","set a colour => undef ; ops settings:put ; toasts  ; hash #inbox ; modal 1a42121a ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | {\"bg\":\"c:#336699\"} | The choice syncs with your lists. Uploaded photos sync too, made smaller (up to 400 KB); a photo that can't be made that small stays on this device. | uns 1","set a gradient, sync off => undef ; ops settings:put ; toasts  ; hash #inbox ; modal 296b5ffc ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | {\"bg\":\"g:sunset\"} | The choice syncs with your lists. Photos you upload stay on this device (photo sync is off in Settings → Appearance).","upload a text file => promise undef ; ops  ; toasts Choose an image file (JPEG, PNG, WebP or GIF). ; hash #inbox ; modal 1a42121a ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | {\"bg\":\"g:sunset\"} | The choice syncs with your lists. Uploaded photos sync too, made smaller (up to 400 KB); a photo that can't be made that small stays on this device. | uns 1","delete a photo, first click => undef ; ops  ; toasts  ; hash #inbox ; modal 1a42121a ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | [\"ph9\"] {\"v\":\"ph9\",\"confirm\":\"1\"}","delete a photo, confirm => undef ; ops  ; toasts  ; hash #inbox ; modal 1a42121a ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,ux-bg-set,w7d-uns-key,close-modal /1 | [\"ph9\"]","add jira - - => undef ; ops  ; toasts  ; hash #settings/integrations ; modal - | [] | {\"msg\":\"Enter the server address for this source.\",\"kind\":\"err\"}","add jira https://x.atlassian.net - => undef ; ops  ; toasts  ; hash #settings/integrations ; modal - | [] | {\"msg\":\"Enter the e-mail address of your Jira account.\",\"kind\":\"err\"}","add jira https://x.atlassian.net me@x.test => undef ; ops  ; toasts  ; hash #settings/integrations ; modal - | [[\"jira\",\"me@x.test\",\"https://x.atlassian.net\"]] | {\"msg\":\"Source added. Press Sync now to import.\",\"kind\":\"ok\"}","add github - ignored@x.test => undef ; ops  ; toasts  ; hash #settings/integrations ; modal - | [[\"jira\",\"me@x.test\",\"https://x.atlassian.net\"],[\"github\",\"ignored@x.test\",\"\"]] | {\"msg\":\"Source added. Press Sync now to import.\",\"kind\":\"ok\"}","section vx-ics p.muted.vx-note div.vx-feed form.hstack.vx-feed-add div #954b618","section w6d-planner p.muted #e4456283","section tt-pomo div.fl-grid label.switch label.switch label.lbl #47797112","section vx-badge label.lbl p.muted.vx-note label.lbl.w6u-bsoon #dbf67c70","pluginTask {\"id\":\"<id1>\",\"title\":\"Plugged\",\"notes\":\"\",\"status\":\"next\",\"done\":false,\"due\":null,\"planned\":null,\"start\":null,\"tags\":[],\"contexts\":[],\"priority\":0,\"projectId\":\"<id2>\",\"project\":\"Plug\",\"timeSpent\":0,\"estimate\":null,\"flagged\":true,\"starred\":true,\"focused\":false,\"recurrence\":{\"freq\":\"week\",\"interval\":2,\"strategy\":\"strict\",\"ends\":{\"type\":\"never\"}},\"repeat\":\"Every 2 weeks\",\"rrule\":\"FREQ=WEEKLY;INTERVAL=2\",\"reminders\":[],\"reviewAt\":null,\"attachments\":[],\"createdAt\":N,\"updatedAt\":N,\"completedAt\":null,\"uda\":null}","command => true | [{\"id\":\"c1\",\"label\":\"Do it\"}]","projects.update => {\"id\":\"<id2>\",\"name\":\"Plug 2\",\"status\":\"active\",\"reviewAt\":null,\"reviewEvery\":{\"n\":2,\"unit\":\"week\"}} | [\"Plug 2\",{\"n\":2,\"unit\":\"week\"}]","projects.update bad => threw unsupported field: nope","projects.update missing => threw project not found","defaultGroup [\"pl:stateGroup\",\"\",\"\",\"pl:stateGroup\",\"\"]","avail [[false,false],[false,false]]","avail, cycles off [[false,false],[false,false]]","propsOf {}","folder available true"], "themes, Jira form, settings rows, plug-ins, groupers, folder");
  });

  // XO-70 AI chat page, Ramble's add (keep the recording), the AI status and offline Ramble; whiteboard style pickers,
  // pen widths, the image tool and web embeds
  await T("XO-70", async (p, ok, same) => {
    await norm(p); await xoKit(p);
    same(await p.ev(async () => {
      const out = []; const E = xoK.el;
      const st = () => xoN(JSON.stringify(AFA.status()));
      out.push("status " + st());
      localStorage.setItem("trellis-afa-ai-v1", JSON.stringify({ enabled: true, provider: "gemini" })); out.push("status gemini " + st());
      localStorage.setItem("trellis-afa-ai-v1", JSON.stringify({ enabled: true, provider: "openai" })); out.push("status openai " + st());
      localStorage.removeItem("trellis-afa-ai-v1");
      out.push(await xoK.atr("askJSON", () => AFA.askJSON("x")));
      // the chat page carries the "Make changes" switch (AI builder)
      go("ai-chat"); const m = routeMeta("ai-chat"); out.push("chat " + (m && BODY["afa-chat"] ? xoK.sig(BODY["afa-chat"](m)) : "none"));
      // Ramble's add: the picked items become tasks; with Keep the recording they get it attached
      const RB = W9A.test.RB; RB.items = [{ title: "Call mum" }, { title: "Buy bread", due: "2026-11-20" }]; RB.state = "review";
      document.body.insertAdjacentHTML("beforeend", '<div id="xoRb"><input type="checkbox" data-w9a-rb="0" checked><input type="checkbox" data-w9a-rb="1" checked><input type="checkbox" id="w10aKeep"></div>');
      out.push(xoK.tr("ramble add", () => { const r = ACT["w9a-rb-add"](); return Array.isArray(r) ? r.map(t => t.title) : r; }) + " | " + Object.values(S.tasks).filter(t => /Call mum|Buy bread/.test(t.title)).map(t => t.title + ":" + (t.due || "")).join(","));
      document.getElementById("xoRb").remove();
      return out.map(xoN);
    }), ["status {\"ok\":false,\"kind\":null,\"label\":\"AI unavailable\",\"why\":\"Add an Anthropic or OpenAI-compatible endpoint and your key in Settings → AI.\"}","status gemini {\"ok\":true,\"kind\":\"web\",\"label\":\"Your own AI provider: Gemini · gemini-2.5-flash\",\"images\":false,\"stt\":true}","status openai {\"ok\":true,\"kind\":\"web\",\"label\":\"Your own AI provider: OpenAI-compatible · ?\",\"images\":false,\"stt\":true}","askJSON => threw Add an Anthropic or OpenAI-compatible endpoint and your key in Settings → AI. ; ops  ; toasts  ; hash #inbox ; modal -","chat div.w10a-chatwrap #8f6b7b51","ramble add => [\"Call mum\",\"Buy bread\"] ; ops tasks:Call mum,tasks:Buy bread ; toasts Added 2 tasks to the Inbox ; hash #ai-chat ; modal - | Call mum:,Buy bread:2026-11-20"], "AI status, chat page, Ramble");
    // the whiteboard
    const id = await p.ev(() => { const pg = AFP.create({ title: "Board" }); go("page-" + pg.id); return pg.id; }); await p.wait(300);
    await p.click(`#viewBody [data-act="edg-mode"][data-v="edgeless"]`).catch(() => {}); await p.waitForSelector("#viewBody .edg", { timeout: 10000 }).catch(() => {});
    same(await p.ev(id => {
      const out = []; const R = Edgeless._; const S2 = () => Edgeless.state; const E = xoK.el;
      if (!S2()) return ["no board"];
      const els = () => xoN(JSON.stringify(((AFP.get(id) || {}).edgeless || []).map(e => [e.type, e.mode || "", e.sa || "", e.ea || "", e.layout || "", e.ms || "", e.url || ""])));
      R.add([{ id: "c1", type: "connector", from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, mode: "elbow", sa: "none", ea: "arrow", x: 0, y: 0, w: 0, h: 0 }, { id: "n1", type: "shape", x: 200, y: 0, w: 80, h: 40 }, { id: "m1", type: "mindmap", text: "Root", x: 300, y: 200, w: 0, h: 0, layout: "right", ms: 0 }], { label: "xo" });
      const sel = ids => { const s = S2(); s.sel.clear(); ids.forEach(i => s.sel.add(i)); };
      sel(["c1"]); out.push(xoK.tr("connector mode", () => ACT["edg-setsel"](E({ k: "mode" }, { value: "straight" }), null, {})) + " | " + els());
      out.push(xoK.tr("connector end arrow", () => ACT["edg-setsel"](E({ k: "ea" }, { value: "none" }), null, {})) + " | " + els());
      sel(["n1"]); out.push(xoK.tr("shape fill", () => ACT["edg-setsel"](E({ k: "fill" }, { value: "blue" }), null, {})) + " | " + els());
      out.push(xoK.tr("mind map layout, no map", () => ACT["edg-setsel"](E({ k: "mm-layout" }, { value: "right" }), null, {})) + " | " + els());
      sel(["m1"]); out.push(xoK.tr("mind map layout", () => ACT["edg-setsel"](E({ k: "mm-layout" }, { value: "down" }), null, {})) + " | " + els());
      out.push(xoK.tr("mind map style", () => ACT["edg-setsel"](E({ k: "mm-style" }, { value: "2" }), null, {})) + " | " + els());
      out.push(xoK.tr("pen width", () => ACT["edg-sub"](E({}), null, { v: "penw:4" })) + " | " + JSON.stringify(S2().sub));
      out.push(xoK.tr("other sub", () => ACT["edg-sub"](E({}), null, { v: "shape:rect" })) + " | " + JSON.stringify(S2().sub));
      out.push(xoK.tr("tool pen", () => ACT["edg-tool"](E({}), null, { v: "pen" })) + " | " + S2().tool);
      out.push(xoK.tr("setTool select", () => R.setTool("select")) + " | " + S2().tool);
      const embed = R.types.embed; out.push("embed html " + xoK.sig(embed.html({ url: "https://www.youtube.com/watch?v=abc" }, { w: 100, h: 80 })) + " | " + xoK.sig(embed.html({ url: "https://nope.test/x" }, { w: 100, h: 80 })));
      return out.map(xoN);
    }, id), ["connector mode => undef ; ops pages:Board ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"arrow\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"right\",\"\",\"\"]]","connector end arrow => undef ; ops pages:Board ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"none\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"right\",\"\",\"\"]]","shape fill => undef ; ops pages:Board ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"none\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"right\",\"\",\"\"]]","mind map layout, no map => undef ; ops  ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"none\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"right\",\"\",\"\"]]","mind map layout => undef ; ops pages:Board ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"none\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"down\",\"\",\"\"]]","mind map style => undef ; ops pages:Board ; toasts  ; hash #page-<id1> ; modal - | [[\"connector\",\"straight\",\"none\",\"none\",\"\",\"\",\"\"],[\"shape\",\"\",\"\",\"\",\"\",\"\",\"\"],[\"mindmap\",\"\",\"\",\"\",\"down\",2,\"\"]]","pen width => undef ; ops  ; toasts  ; hash #page-<id1> ; modal - | {\"penw\":\"4\"}","other sub => undef ; ops  ; toasts  ; hash #page-<id1> ; modal - | {\"penw\":\"4\",\"shape\":\"rect\"}","tool pen => undef ; ops  ; toasts  ; hash #page-<id1> ; modal - | pen","setTool select => undef ; ops  ; toasts  ; hash #page-<id1> ; modal - | select","embed html div.edg-card #112f6e3d | div.edg-card #74fc8e09"], "whiteboard styles, widths, tools, embeds");
  });

  await browser.close();
  if (fails.length) { console.log(`\nextension-order smoke: ${fails.length} failed\n  ` + fails.join("\n  ")); process.exit(1); }
  console.log(`extension-order smoke: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
