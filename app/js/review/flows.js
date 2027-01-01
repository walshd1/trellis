/* Trellis UI flows, the start-up core (prefix fl): the Settings route and categories (the page is a Lazy group),
   the next-action prompt, People, Contexts & Tags, the Examples loader, the helpers the flows share, and the routes and stubs
   of the flows that load on first use. Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads at start-up (an index.html script). The big flows are Lazy groups registered here (CONTRACT.md section 5 "Lazy
   groups"; core features: no Features switch, loaded on first use and prefetched when the browser is idle):
     "clarify"   js/review/clarify.js        Clarify (process inbox): ACT process, data-do cl-*
     "review"    js/review/review-wizard.js  Weekly / Daily Review and the review overview: BODY review, daily,
                                               review-home, data-do rv-*, dv-*, rh-*, wf-*, sd-*
     "sweep"     js/review/mind-sweep.js     Mind Sweep and Paste list: ACT mindsweep, braindump, data-do sweep-*, bd-*
     "flowsdata" js/review/flows-data.js     Settings → Data's export, restore and import plans: data-do export-*,
                                               copy-export, restore-*, imp-*, csv-*, back-settings
     "settingspage" js/settings/settings-page.js  The Settings page: BODY settings, data-do set, set-btn, pomo, gcal-sync
     "checkins", "rewards"  js/review/cue-card.js with checkin-core.js, checkins.js / rewards-core.js, rewards.js
     "coach"     js/review/coach-core.js, js/review/coach.js  The Coach page: BODY coach (route coach), ACT coach-*
     "agendas"   js/review/agenda-core.js, js/review/agendas.js  Agendas and agenda templates: BODY agenda (routes agendas,
                                               agenda-templates, agenda-<id>), data-do agd-*, the Agendas sidebar entry
   Globals: Flows (a global const: the internals the group files share: DO, U, b, mShow, plural, …; startClarify loads "clarify" first),
     nextActionPrompt, refreshSettings, openSettingsAt, SETTINGS_CATEGORY_OF.
   ACT handlers: fl, fl-change, form:fl (data-do handlers in DO; one of a group not loaded yet loads the group first), settings, examples; stubs: process, mindsweep, braindump.
     Registers: ROUTES ×4, BODY (people, contexts; stubs settings, review, daily, review-home, agenda), NAV_EXTRA, Lazy groups,
     Layer points: body:contexts.
   Settings written (here and by the group files): areas, contexts, lastDailyReview (not in SYNC_KEYS), lastReview (not in
     SYNC_KEYS), people, pomo (not in SYNC_KEYS), quickAddModeChosen (not in SYNC_KEYS), reviewNotes (not in SYNC_KEYS),
     reviewState (not in SYNC_KEYS), tagColors, trashDaysSet (not in SYNC_KEYS). Stored (here and by the group
     files): layout navHidden, layout tabSlot, meta tombstones.
     Strings: cho.*, diag.*, nav.*, plx.*, pomo.*, review.*, settings.*, shell.*, w11x.*, w13e.*. Routes: review,
     daily, review-home, object, people, contexts, agendas, agenda-templates, agenda-<id>.
   Tests: ai-writer.smoke.js, ui-flows.smoke.js, w13-wave-e.smoke.js, wave5-data.smoke.js, wave9-ai.smoke.js,
     features.smoke.js and features.test.js (the groups, always on), lazy.smoke.js, agendas.smoke.js. */
"use strict";
const Flows = (() => {
  /* ---------- small helpers ---------- */
  const DO = {}, F = {}; // DO: the data-do handlers of ACT.fl / fl-change / form:fl; F: Flows (returned at the end)
  /* data-do names whose handlers live in this file's Lazy groups (the rest are here). One clicked before its group is loaded
     loads the group, then runs. */
  const LZ_DO = [[/^cl-/, "clarify"], [/^(rv|dv|rh|wf|sd)-/, "review"], [/^(sweep|bd)-/, "sweep"], [/^(export-|copy-export$|restore-|imp-|csv-|back-settings$)/, "flowsdata"], [/^(set|set-btn|pomo|gcal-sync)$/, "settingspage"], [/^agd-/, "agendas"]];
  /** Run the DO handler named by el.dataset.do (a button, field or form). One owned by a Lazy group that isn't loaded yet runs once
   *  the group is (→ that Promise, for callers that wait); an unknown name does nothing. */
  function run(el, ev, c) {
    const n = el.dataset.do, f = DO[n];
    if (f) { f(el, ev, c); return; }
    const g = LZ_DO.find(x => x[0].test(n || ""));
    if (g) return Lazy.use(g[1], () => { if (DO[n]) DO[n](el, ev, c); });
  }
  ACT.fl = (el, ev, c) => run(el, ev, c || {});
  ACT["fl-change"] = (el, ev, c) => run(el, ev, c || {});
  ACT["form:fl"] = (form, ev) => { if (ev && ev.preventDefault) ev.preventDefault(); return run(form, ev, {}); };
  const U = () => (S.ui.fl = S.ui.fl || { skipped: {}, confirm: null, ai: {}, finished: {}, peopleEdit: null, ctxEdit: null, tagEdit: null });
  const uniq = a => [...new Set(a.filter(Boolean))];
  const plural = I7p; // js/i18n/i18n.js; the group files read it from Flows
  /** A flows button: data-act="fl" with data-do=doName; o: {submit, cls, id, v, disabled, attrs, icon}. The label goes through I7h (translated, escaped). */
  const b = (doName, label, o = {}) => `<button type="${o.submit ? "submit" : "button"}" class="btn ${o.cls || ""}" data-act="fl" data-do="${doName}"${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.v != null ? ` data-v="${esc(o.v)}"` : ""}${o.disabled ? " disabled" : ""}${o.attrs || ""}>${o.icon ? ic(o.icon) : ""}${I7h(label)}</button>`;
  const liveTasks = () => all();
  const fv = (form, n) => form.querySelector(`[name="${n}"]`);
  /** Toast why AI suggestions failed (not allowed on this page, rate limited, or anything else). */
  function aiErr(e) {
    const c = e && e.code;
    toast(c === "not_granted" ? "AI suggestions are turned off for this page. You can allow them from the page's permissions." : c === "rate_limited" ? "Too many AI requests right now. Try again in a minute." : "Couldn't get suggestions this time. Try again.");
  }
  /** Search for q: setSearch where it is loaded, else S.search, the search box and a render. */
  function openSearch(q) {
    if (typeof setSearch === "function") { setSearch(q); return; }
    S.search = q; const i = $("#search"); if (i) i.value = q; scheduleRender();
  }
  const mwEl = () => $("#modalWrap");
  /** Show (or replace) one of this file's modals. */
  function mShow(kind, html, o = {}) {
    const mw = mwEl();
    const cur = mw && !mw.hidden ? mw.querySelector("[data-flm]") : null;
    const body = `<div data-flm="${kind}">${html}</div>`;
    let m;
    if (cur && cur.parentElement) { m = cur.parentElement; const st = m.scrollTop; m.innerHTML = body; m.scrollTop = o.keepScroll ? st : 0; }
    else { openModal(body); m = mw.querySelector(".modal"); }
    if (m) m.classList.toggle("fl-wide", !!o.wide);
    return m;
  }
  const modalKind = () => { const mw = mwEl(); const x = mw && !mw.hidden && mw.querySelector("[data-flm]"); return x ? x.dataset.flm : null; };

  addStyle(`
.modal.fl-wide{width:min(760px,100%)}
.fl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;font-size:12px;color:var(--muted)}
.fl-top .fl-x{margin-left:auto}
.fl-hint{font-size:12px;color:var(--muted);margin-top:4px}
.fl-box{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface-2);margin-top:12px}
.fl-box h4{margin:0 0 6px;font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.fl-step>.muted{margin:0 0 12px}
.fl-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 12px}
.fl-grid label,.fl-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);min-width:0}
.fl-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:18px}
.fl-foot .sp{flex:1}
.fl-lines .ctl{width:100%}
.choice.fl-on{border-color:var(--accent);background:var(--accent-soft)}
.fl-zero{text-align:center;padding:18px 6px}
.fl-zero svg{width:54px;height:54px;stroke:var(--accent);fill:none;stroke-width:1.4}
.fl-zero h2{margin-top:8px}
.fl-prog{list-style:none;display:flex;gap:4px;padding:0;margin:4px 0 16px;overflow-x:auto;scrollbar-width:thin}
.fl-prog li{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);padding:5px 10px 5px 5px;border-radius:999px;background:var(--surface-2);white-space:nowrap;flex:none}
.fl-prog li span{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--surface);font-weight:600;font-size:12px}
.fl-prog li.done span{background:var(--accent-soft);color:var(--accent)}
.fl-prog li.on{background:var(--accent);color:var(--accent-ink)}
.fl-prog li.on span{background:var(--accent-ink);color:var(--accent)}
@media (max-width:620px){.fl-prog li:not(.on) b{display:none}.fl-prog li:not(.on){padding-right:5px}}
.fl-sbody>.muted{margin:0 0 14px}
.fl-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;align-self:center}
.fl-acts .btn{padding:3px 8px;font-size:12px}
.fl-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px}
.fl-card.flag{border-color:var(--warn)}
.fl-card h4{margin:0;font-size:15px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fl-card .meta{font-size:12px;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap;margin-top:3px}
.fl-flag{color:var(--warn);font-weight:600;font-size:12px}
.fl-inline{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}
.fl-inline .ctl{flex:1;min-width:160px}
.fl-stat .i{color:var(--accent);margin-top:1px}
.fl-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 14px}
.fl-kpi{background:var(--surface-2);border-radius:12px;padding:10px 12px}
.fl-kpi b{display:block;font-family:var(--f-display);font-size:24px}
.fl-kpi span{font-size:12px;color:var(--muted)}
.fl-sec{border-top:1px solid var(--line);padding:4px 0}
.fl-sec>summary{cursor:pointer;font-weight:600;padding:10px 2px;list-style:none;display:flex;justify-content:space-between;align-items:center}
.fl-sec>summary::-webkit-details-marker{display:none}
.fl-sec>summary::after{content:"+";color:var(--muted);font-weight:400;font-size:18px}
.fl-sec[open]>summary::after{content:"–"}
.fl-sec>.stack{padding:2px 2px 14px}
.fl-ex{font-family:var(--f-mono);font-size:12px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere}
.fl-warn{background:var(--surface-2);border-left:3px solid var(--warn);border-radius:8px;padding:8px 12px;font-size:13px}
.fl-warn ul{margin:4px 0 0;padding-left:18px}
.fl-err{color:var(--p1);font-size:13px}
.fl-tree{display:flex;flex-direction:column}
.fl-node{display:flex;align-items:center;gap:8px;padding:6px 4px 6px calc(4px + var(--d,0) * 18px);border-bottom:1px solid var(--line);flex-wrap:wrap}
.fl-node .nm{font-weight:500;text-align:left;color:var(--fg)}
.fl-node .nm:hover{text-decoration:underline}
.fl-node .n{font-size:12px;color:var(--muted)}
.fl-node .sp{flex:1}
.fl-node input[type=color]{width:26px;height:22px;border:1px solid var(--line);border-radius:6px;padding:0;background:none;cursor:pointer}
.fl-person{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.fl-person .sp{flex:1}
.fl-note{font-size:13px;color:var(--muted);margin-top:4px;overflow-wrap:anywhere}
.fl-h{font-family:var(--f-display);font-size:17px;margin:22px 0 8px}
  `);

  /* ---------- CLARIFY / PROCESS INBOX: js/review/clarify.js, the "clarify" Lazy group ---------- */
  Lazy.group("clarify", { files: ["js/review/clarify.js"], eager: "idle", kb: 33, area: "review" });
  Lazy.act("clarify", "process");
  /** Start Clarify (process inbox; o.onDone runs at inbox zero): at once when js/review/clarify.js is loaded, else after its load. */
  const startClarify = o => (F.clarifyStart ? F.clarifyStart(o) : Lazy.use("clarify", () => F.clarifyStart(o)));
  const steps = () => Object.assign({ twoMin: true, projectEarly: true, contexts: true, schedule: true, reference: true }, S.settings.clarifySteps || {});

  /* ---------- NEXT ACTION PROMPT (after a project's / section's last next action) ---------- */
  function nextActionPrompt(project, sectionId, now) {
    for (let i = NEXT_ACTION_SKIP.length - 1; i >= 0; i--) if (NEXT_ACTION_SKIP[i](project)) return;
    const p = project && (S.projects[project.id] || project); if (!p) return;
    const how = S.settings.nextActionPrompt; if (how === "off") return; // C12: unset = this dialog
    if (how === "toast" && !now) { toastActions(L("cho.napT", { name: p.name }), [{ label: I7s("Add next action"), fn: () => nextActionPrompt(p, sectionId, 1) }]); return; }
    const sec = sectionId && (p.sections || []).find(s => s.id === sectionId);
    mShow("nap", `<h2>What's the next action for ${esc(p.name)}?</h2>
      <p class="sub">${sec ? `The section “${esc(sec.title || sec.name || "")}” has no next action left.` : "This project has no next action left."} Quick-add syntax works.</p>
      <form data-form="fl" data-do="nap-add" data-id="${esc(p.id)}" data-sid="${esc(sectionId || "")}" autocomplete="off"><input class="ctl" id="flNap" name="text" placeholder="e.g. Call the supplier about delivery @phone" aria-label="Next action"></form>
      <div class="row-btns">${b("nap-complete", "Complete project", { id: p.id, icon: "done" })}<button type="button" class="btn" data-act="close-modal">Not now</button>${b("nap-edit", "Save &amp; edit", { id: p.id })}${b("nap-add-btn", "Add next action", { cls: "primary", id: p.id, icon: "plus" })}</div>`);
    const i = $("#flNap"); if (i) i.focus();
  }
  window.nextActionPrompt = nextActionPrompt;
  /** Create the next action typed in the next-action prompt (first line, quick-add syntax, in its project and section). → the task, or null with a toast when nothing is typed. */
  function napCreate(silent) {
    const f = $("#modalWrap form[data-do='nap-add']"); if (!f) return null;
    const text = f.querySelector("input").value.trim();
    if (!text) { toast("Type the next action first."); return null; }
    const t = quickAdd(text.split(/\r?\n/)[0], { status: "next", projectId: f.dataset.id, sectionId: f.dataset.sid || null }, { silent });
    if (t && f.dataset.sid && t.sectionId !== f.dataset.sid && t.projectId === f.dataset.id) updateTask(t.id, { sectionId: f.dataset.sid });
    return t;
  }
  DO["nap-add"] = () => { if (napCreate(false)) closeModal(); };
  DO["nap-add-btn"] = DO["nap-add"];
  DO["nap-edit"] = () => { const t = napCreate(true); if (t) { closeModal(); openDrawer(t.id); } };
  DO["nap-complete"] = (el) => { closeModal(); completeProject(el.dataset.id); };

  /* ---------- 3 + 4. WEEKLY AND DAILY REVIEW (route wizards) ---------- */
  ROUTES.push(route => route === "review" ? { kind: "review", get title() { return L("nav.weeklyReview"); }, noQuickAdd: true, get sub() { const l = S.settings.lastReview; return l ? I7("lastFinished", "Last finished {when}.", { when: fmtDate(l).toLowerCase() === "today" ? I7("todayLc", "today") : fmtDate(l) }) : I7("rvMotto", "Get clear, get current, get creative."); } }
    : route === "daily" ? { kind: "daily", get title() { return L("nav.dailyReview"); }, noQuickAdd: true, get sub() { return I7("dailySub", "A few minutes to get current for today."); } }
    : route === "review-home" ? { kind: "review-home", title: L("review.title"), sub: L("review.sub"), noQuickAdd: true } : null);
  /* The review wizards and the review overview are js/review/review-wizard.js, the "review" Lazy group (the routes above and the
     Settings switch below stay here). */
  Lazy.group("review", { files: ["js/review/review-wizard.js"], eager: "idle", kb: 33, area: "review" });
  Lazy.body("review", "review"); Lazy.body("review", "daily"); Lazy.body("review", "review-home");
  const T0 = () => today();
  const rvCtxSw = () => swc("reviewContexts", esc(L("w13e.rvCtx")), esc(L("w13e.rvCtxSub")));

  /* ---------- 5 + 6. MIND SWEEP AND PASTE LIST: js/review/mind-sweep.js, the "sweep" Lazy group ---------- */
  Lazy.group("sweep", { files: ["js/review/mind-sweep.js"], eager: "idle", kb: 11, area: "review" });
  Lazy.act("sweep", "mindsweep", "braindump");

  /* ---------- SETTINGS ---------- */
  const getK = (k, def) => { const v = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), S.settings); return v === undefined ? def : v; };
  /** Set a dotted settings key ("a.b.c") in S.settings, copying each object on the way (not saved). */
  function setK(k, v) {
    const parts = k.split("."); let o = S.settings;
    for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = Object.assign({}, o[parts[i]] || {}); o = o[parts[i]]; }
    o[parts[parts.length - 1]] = v;
  }
  /** A Settings switch for dotted key k (data-do="set", boolean), with an optional sub-line. */
  const swc = (k, label, sub, def = false) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="bool" ${getK(k, def) ? "checked" : ""}><span>${I7h(label)}${sub ? `<div class="sub">${I7h(sub)}</div>` : ""}</span></label>`;
  /* Settings is a routed page (#settings/<category>): category list on the left (a drill-in list on phones), sections on the right.
     Sections keep their ids; SEC_CAT maps each id (including SETTINGS_SECTIONS from other modules) to a category; unknown ids go to General.
     The page itself (its sections, redraws and data-do handlers) is js/settings/settings-page.js, the "settingspage" Lazy group:
     it loads when a Settings route opens (the BODY stub), when settings search or Export / Import settings need it, when a
     data-do handler of it runs (run() above), and when the browser is idle after start-up. What stays here is what other pages
     and start-up need: the route, the categories (openSettingsAt, settingsCategory) and the small helpers the review shares. */
  Lazy.group("settingspage", { files: ["js/settings/settings-page.js", "js/io/import-settings.js"], eager: "idle", kb: 38, area: "settings" });
  Lazy.body("settingspage", "settings");
  // js/settings/settings-page.js redraws the page; until it has loaded there is no Settings page on screen to redraw (the
  // BODY stub draws it once the group is in)
  window.refreshSettings = () => { if (F.refreshSettings) F.refreshSettings(); };
  const SETTINGS_CATS = [["general", "sliders"], ["choices", "gear"], ["appearance", "sun"], ["access", "person"], ["quickadd", "plus"], ["focus", "focus"], ["reminders", "bell"], ["time", "clock"], ["calendar", "cal"], ["sync", "repeat"], ["integrations", "link"], ["ai", "spark"], ["data", "archive"], ["keyboard", "list"], ["about", "note"]];
  const SEC_CAT = { home: "general", prio: "general", manage: "general", look: "appearance", appearance: "appearance", sidebar: "appearance", qa: "quickadd", focus: "focus", clarify: "focus", goal: "focus",
    rem: "reminders", pomo: "time", sp: "time", cal: "calendar", gcal: "calendar", sync: "sync", native: "sync", integrations: "integrations", email: "integrations", ai: "ai",
    life: "data", data: "data", import: "data", keys: "keyboard", about: "about", cho: "choices" };
  window.SETTINGS_CATEGORY_OF = SEC_CAT;
  const catOf = id => SETTINGS_CATS.some(c => c[0] === SEC_CAT[id]) ? SEC_CAT[id] : "general";
  const isSettingsRoute = () => /^settings(\/|$)/.test(S.route || "") && !S.search;
  ROUTES.push(route => /^settings(\/|$)/.test(route) ? { kind: "settings", title: L("settings.title"), sub: L("settings.sub"), noQuickAdd: true, headKey: route } : null);
  const refreshPage = () => { if (isSettingsRoute()) renderBody(); };
  ACT.settings = () => { U().confirm = null; go("settings"); };
  /** Open Settings at a section: its category's page, scrolled to the section (once the page has loaded and drawn). */
  window.openSettingsAt = id => { U().confirm = null; go("settings/" + catOf(id)); Lazy.use("settingspage", () => setTimeout(() => { const el = $(`#viewBody [data-sec="${id}"]`); if (el) el.scrollIntoView({ block: "start" }); }, 30)); };
  /* ---------- data: export, restore and imports: js/review/flows-data.js, the "flowsdata" Lazy group ----------
     Settings → Data's buttons run their data-do handlers from there (run() loads the group first). */
  Lazy.group("flowsdata", { files: ["js/review/flows-data.js"], eager: "idle", kb: 23, area: "review" });


  /* ---------- PEOPLE ---------- */
  ROUTES.push(route => route === "people" ? { kind: "people", title: "People", sub: "Reusable names for delegated and person-centred work.", noQuickAdd: true }
    : route === "contexts" ? { kind: "contexts", title: "Contexts & Tags", sub: "Rename, merge, colour or remove them everywhere at once.", noQuickAdd: true } : null);
  const sameName = (a, c) => String(a || "").toLowerCase() === String(c || "").toLowerCase();
  /** The People page: add a person, and each person with their open and waiting tasks, note and link, edit and remove. */
  BODY.people = () => {
    const u = U(); const people = (S.settings.people || []).slice().sort((a, c) => a.name.localeCompare(c.name));
    let h = `<form class="fl-inline" data-form="fl" data-do="person-add" autocomplete="off" style="margin-bottom:14px"><input class="ctl" name="name" placeholder="${esc(I7s("Add a person"))}" aria-label="${esc(I7s("New person name"))}"><button type="submit" class="btn">${ic("plus")}Add</button></form>`;
    if (!people.length) return h + emptyHTML("people", "No people yet", "Add someone here, or type a name when you delegate a task.");
    h += people.map(p => {
      const open = liveTasks().filter(t => isOpen(t) && sameName(t.assignee, p.name));
      const waiting = open.filter(t => t.status === "waiting").length;
      if (u.peopleEdit === p.id) return `<div class="fl-card"><form class="stack" data-form="fl" data-do="person-save" data-id="${esc(p.id)}" autocomplete="off"><label>Name<input class="ctl" name="name" value="${esc(p.name)}" required></label><label>Note<input class="ctl" name="note" value="${esc(p.note || "")}" placeholder="${esc(I7s("Role, team, how to reach them"))}"></label><label>Link<input class="ctl" name="link" value="${esc(p.link || "")}" placeholder="https://…"></label><div class="fl-inline"><button type="submit" class="btn primary">Save</button>${b("person-cancel", "Cancel")}</div></form></div>`;
      const conf = u.confirm === "person-" + p.id;
      return `<div class="fl-card"><div class="fl-person">${ic("person")}<b>${esc(p.name)}</b><button type="button" class="chip btnchip" data-act="fl" data-do="search" data-v="${esc(`%"${p.name}"`)}">${plural(open.length, "task")}${waiting ? ` · ${esc(I7("nWaiting", "{n} waiting", { n: waiting }))}` : ""}</button><span class="sp"></span>
        ${b("person-edit", "Edit", { cls: "sm", id: p.id, icon: "edit" })}${conf ? b("person-del", "Confirm delete", { cls: "sm danger", id: p.id }) : b("person-del", "Delete", { cls: "sm", id: p.id, icon: "trash" })}</div>
        ${p.note ? `<div class="fl-note">${esc(p.note)}</div>` : ""}${p.link ? `<div class="fl-note"><a ${linkHref(p.link) ? `href="${esc(linkHref(p.link))}"` : ""} target="_blank" rel="noopener">${esc(p.link)}</a></div>` : ""}
        ${conf ? `<div class="fl-note">${esc(I7s("Their tasks stay; only the assignee is cleared."))}</div>` : ""}</div>`;
    }).join("");
    return h;
  };
  // Tag links search with the explicit tag: operator, which means the same in every quick-add mode ("#x" is a project
  // in the Trellis/Todoist dialects); contexts use context: for the same reason.
  const opQ = (op, v) => op + (/[\s"]/.test(v) ? `"${v.replace(/"/g, "")}"` : v);
  /** Search for a person, #tag or @context (as a tag: / context: filter). */
  DO["search"] = (el) => { const v = el.dataset.v || ""; openSearch(v[0] === "#" && v.length > 1 ? opQ("tag:", v.slice(1)) : v[0] === "@" && v.length > 1 ? opQ("context:", v.slice(1)) : v); };
  /** Add a person by name (refused when one of that name exists). */
  DO["person-add"] = (form) => { const n = fv(form, "name").value.trim(); if (!n) return; if ((S.settings.people || []).some(p => sameName(p.name, n))) { toast(I7("t.isalreadyinyourlist", "{name} is already in your list.", { name: n })); return; } ensurePerson(n); fv(form, "name").value = ""; fv(form, "name").blur(); renderBody(); };
  DO["person-edit"] = (el) => { U().peopleEdit = el.dataset.id; renderBody(); };
  DO["person-cancel"] = () => { U().peopleEdit = null; renderBody(); };
  /** Save an edited person: a new name is carried to their tasks; note and link kept. */
  DO["person-save"] = (form) => {
    const p = (S.settings.people || []).find(x => x.id === form.dataset.id); if (!p) return;
    const name = fv(form, "name").value.trim(); if (!name) { toast("A person needs a name."); return; }
    if (!sameName(name, p.name) && S.settings.people.some(x => x.id !== p.id && sameName(x.name, name))) { toast(I7("t.isalreadyinyourlist", "{name} is already in your list.", { name: name })); return; }
    const old = p.name;
    if (name !== old) liveTasks().forEach(t => { if (sameName(t.assignee, old)) updateTask(t.id, { assignee: name }); });
    Object.assign(p, { name, note: fv(form, "note").value.trim(), link: fv(form, "link").value.trim() });
    U().peopleEdit = null; saveSettings();
    const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody();
  };
  /** Remove a person after a confirming second press; their tasks keep going without an assignee. */
  DO["person-del"] = (el) => {
    const u = U(); const id = el.dataset.id;
    if (u.confirm !== "person-" + id) { u.confirm = "person-" + id; renderBody(); return; }
    u.confirm = null;
    const p = (S.settings.people || []).find(x => x.id === id); if (!p) return;
    liveTasks().forEach(t => { if (sameName(t.assignee, p.name)) updateTask(t.id, { assignee: "" }); });
    setSetting("people", S.settings.people.filter(x => x.id !== id));
    toast(I7("t.RemovedTheirtasksarekept", "Removed {name}. Their tasks are kept.", { name: p.name }));
  };

  /* ---------- AGENDAS (Lazy group "agendas": js/review/agenda-core.js, js/review/agendas.js) ----------
     A standing agenda per person and recurring meeting, one-off meeting agendas and their templates. Start-up keeps the routes
     (agendas, agenda-templates, agenda-<id>), the BODY stub, the sidebar entry and the data-do prefix agd- (LZ_DO above). */
  Lazy.group("agendas", { files: ["js/review/agenda-core.js", "js/review/agendas.js"], eager: "idle", kb: 58, area: "review" });
  Lazy.body("agendas", "agenda");
  ROUTES.push(r => (/^agenda(s|-[\w-]+)$/.test(r) ? { kind: "agenda", noQuickAdd: true, headKey: r, get title() { return Lazy.loaded("agendas") ? Agendas.title(r) : LX("agd.title", "Agendas"); } } : null));
  NAV_EXTRA.push({ group: "more", route: "agendas", get label() { return LX("agd.title", "Agendas"); }, icon: "people" }); // a getter: the label follows the UI language

  /* Coach (js/review/coach-core.js, js/review/coach.js): one suggestion, guided sessions for sorting, planning and starting,
     and the methods behind them. Start-up keeps the route, the BODY stub and the sidebar entry; the group loads on first
     use, or when idle while Coaching mode (settings.coachMode) is on, which shows its suggestion on the Focus page. */
  Lazy.group("coach", { files: ["js/review/coach-core.js", "js/review/coach.js"], eagerWhen: s => s.coachMode, kb: 107, area: "review" });
  Lazy.body("coach", "coach");
  ROUTES.push(r => (r === "coach" ? { kind: "coach", noQuickAdd: true, title: LX("coach.title", "Coach") } : null));
  NAV_EXTRA.push({ group: "more", route: "coach", get label() { return LX("coach.title", "Coach"); }, icon: "spark" });

  /* Check-ins and rewards (js/review/checkins.js, js/review/rewards.js; both off by default): a short question now and then that keeps the
     list true, and a garden that grows with finished tasks. Start-up keeps the Settings section's stub and the page's route. */
  /* Only contact the places I use (js/security/host-lock.js): at start while it is on. */
  Lazy.group("hostlock", { files: ["js/security/host-lock.js"], eagerWhen: s => s.hostLock, kb: 7, area: "security" });
  Lazy.settings("hostlock", { id: "hl", title: () => LX("hl.title", "Where Trellis may connect") });
  Lazy.group("cues", { files: ["js/review/cue-card.js"], kb: 3, area: "review" });
  Lazy.group("checkins", { needs: ["cues"], files: ["js/review/checkin-core.js", "js/review/checkins.js", "js/review/checkin-desktop.js"], eagerWhen: s => s.checkinMode, kb: 27, area: "review" });
  Lazy.settings("checkins", { id: "ckn", title: () => LX("ckn.title", "Check-ins and rewards") }); SEC_CAT.ckn = "focus";
  Lazy.group("rewards", { needs: ["cues"], files: ["js/review/rewards-core.js", "js/review/rewards.js"], when: s => s.rewardMode === true, eagerWhen: s => s.rewardMode, kb: 17, area: "review" });
  Lazy.body("rewards", "rewards");
  Lazy.nav("rewards", { group: "more", route: "rewards", get label() { return LX("rwd.title", "Garden"); }, icon: "spark" });
  ROUTES.push(r => (r === "rewards" ? { kind: "rewards", noQuickAdd: true, title: LX("rwd.title", "Garden") } : null));

  /* ---------- CONTEXTS & TAGS ---------- */
  const under = (c, root) => c === root || c.startsWith(root + "/");
  const remap = (c, from, to) => c === from ? to : c.startsWith(from + "/") ? to + c.slice(from.length) : c;
  /** The Contexts & Tags page: the context tree with counts (add, rename, remove) and the tags with colours (add, rename,
   * remove); js/views/view-options.js layers it (body:contexts). */
  BODY.contexts = () => {
    const u = U(); const ts = liveTasks().filter(isOpen);
    const ctxs = allContexts();
    let h = `<h3 class="fl-h" style="margin-top:4px">Contexts</h3><form class="fl-inline" data-form="fl" data-do="ctx-add" autocomplete="off"><input class="ctl" name="name" placeholder="Add a context, e.g. work/meetings" aria-label="New context"><button type="submit" class="btn">${ic("plus")}Add</button></form><div class="fl-tree" style="margin-top:8px">`;
    h += ctxs.length ? ctxs.map(c => {
      const depth = c.split("/").length - 1; const n = ts.filter(t => (t.contexts || []).some(x => under(x, c))).length;
      if (u.ctxEdit === c) return `<form class="fl-node" style="--d:${depth}" data-form="fl" data-do="ctx-rename" data-v="${esc(c)}" autocomplete="off"><input class="ctl" name="name" value="${esc(c)}" aria-label="${esc(I7s("Rename context"))}" style="flex:1;min-width:140px"><button type="submit" class="btn sm primary">Rename</button>${b("ctx-cancel", "Cancel", { cls: "sm" })}</form>`;
      const conf = u.confirm === "ctx-" + c;
      return `<div class="fl-node" style="--d:${depth}"><button type="button" class="nm" data-act="fl" data-do="search" data-v="@${esc(c)}">@${esc(depth ? c.split("/").pop() : c)}</button><span class="n">${n}</span><span class="sp"></span>${b("ctx-edit", "Rename", { cls: "sm", v: c })}${conf ? b("ctx-del", "Confirm delete", { cls: "sm danger", v: c }) : b("ctx-del", "Delete", { cls: "sm", v: c })}</div>`;
    }).join("") : `<p class="muted">${esc(I7s("No contexts yet."))}</p>`;
    h += `</div><h3 class="fl-h">Tags</h3><form class="fl-inline" data-form="fl" data-do="tag-add" autocomplete="off"><input class="ctl" name="name" placeholder="Add a tag" aria-label="New tag"><button type="submit" class="btn">${ic("plus")}Add</button></form><div class="fl-tree" style="margin-top:8px">`;
    const tags = allTags();
    h += tags.length ? tags.map(tg => {
      const n = ts.filter(t => (t.tags || []).includes(tg)).length; const col = (S.settings.tagColors || {})[tg];
      if (u.tagEdit === tg) return `<form class="fl-node" data-form="fl" data-do="tag-rename" data-v="${esc(tg)}" autocomplete="off"><input class="ctl" name="name" value="${esc(tg)}" aria-label="${esc(I7s("Rename tag"))}" style="flex:1;min-width:140px"><button type="submit" class="btn sm primary">Rename</button>${b("tag-cancel", "Cancel", { cls: "sm" })}</form>`;
      const conf = u.confirm === "tag-" + tg;
      return `<div class="fl-node"><input type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(col || "") ? col : "#6B7A72")}" data-act-change="fl-change" data-do="tag-color" data-v="${esc(tg)}" aria-label="${esc(I7("colourForTag", "Colour for #{tag}", { tag: tg }))}"><button type="button" class="nm" data-act="fl" data-do="search" data-v="#${esc(tg)}" style="color:${esc(tagInk(tg))}">#${esc(tg)}</button><span class="n">${n}</span><span class="sp"></span>${b("tag-edit", "Rename", { cls: "sm", v: tg })}${conf ? b("tag-del", "Confirm delete", { cls: "sm danger", v: tg }) : b("tag-del", "Delete", { cls: "sm", v: tg })}</div>`;
    }).join("") : `<p class="muted">No tags yet.</p>`;
    return h + `</div>`;
  };
  bodyLayers("contexts");
  const cleanName = (s, sym) => String(s || "").trim().toLowerCase().replace(sym, "").replace(/\s+/g, "-").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
  function blurRender() { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody(); }
  DO["ctx-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^@/); if (!n) return; ensureContext(n); fv(form, "name").value = ""; blurRender(); };
  DO["ctx-edit"] = (el) => { U().ctxEdit = el.dataset.v; renderBody(); const i = $("form[data-do='ctx-rename'] input"); if (i) i.focus(); };
  DO["ctx-cancel"] = () => { U().ctxEdit = null; blurRender(); };
  /** Rename a context and every context under it, on tasks and in the list. */
  DO["ctx-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^@/);
    U().ctxEdit = null;
    if (!to || to === from) { blurRender(); return; }
    let n = 0;
    liveTasks().forEach(t => { if ((t.contexts || []).some(c => under(c, from))) { updateTask(t.id, { contexts: uniq(t.contexts.map(c => remap(c, from, to))) }); n++; } });
    S.settings.contexts = uniq((S.settings.contexts || []).map(c => remap(c, from, to)));
    saveSettings(); toast(`Renamed @${from} to @${to}${n ? ` on ${plural(n, "task")}` : ""}`); blurRender();
  };
  /** Remove a context and those under it from tasks and the list, after a confirming second press. */
  DO["ctx-del"] = (el) => {
    const c = el.dataset.v; const u = U();
    if (u.confirm !== "ctx-" + c) { u.confirm = "ctx-" + c; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.contexts || []).some(x => under(x, c))) updateTask(t.id, { contexts: t.contexts.filter(x => !under(x, c)) }); });
    setSetting("contexts", (S.settings.contexts || []).filter(x => !under(x, c)));
    toast(I7("t.RemovedCtx", "Removed @{c}", { c: c }));
  };
  /** Add a tag (unless Taskwarrior's virtual tags refuse the name) and redraw. */
  DO["tag-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^[#+*]/); if (!n || (globalThis.TwTimers && TwTimers.refuseTag && TwTimers.refuseTag(n))) return; ensureTag(n); fv(form, "name").value = ""; blurRender(); };
  DO["tag-edit"] = (el) => { U().tagEdit = el.dataset.v; renderBody(); const i = $("form[data-do='tag-rename'] input"); if (i) i.focus(); };
  DO["tag-cancel"] = () => { U().tagEdit = null; blurRender(); };
  /** Rename a tag on every task, keeping its colour. */
  DO["tag-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^[#+*]/);
    U().tagEdit = null;
    if (!to || to === from) { blurRender(); return; }
    liveTasks().forEach(t => { if ((t.tags || []).includes(from)) updateTask(t.id, { tags: uniq(t.tags.map(x => x === from ? to : x)) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); if (tc[from] && !tc[to]) tc[to] = tc[from]; delete tc[from]; S.settings.tagColors = tc;
    saveSettings(); toast(I7("t.Renamedto", "Renamed #{from} to #{to}", { from: from, to: to })); blurRender();
  };
  /** Remove a tag from every task and its colour, after a confirming second press. */
  DO["tag-del"] = (el) => {
    const tg = el.dataset.v; const u = U();
    if (u.confirm !== "tag-" + tg) { u.confirm = "tag-" + tg; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.tags || []).includes(tg)) updateTask(t.id, { tags: t.tags.filter(x => x !== tg) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); delete tc[tg]; setSetting("tagColors", tc);
    toast(I7("t.RemovedTag", "Removed #{tg}", { tg: tg }));
  };
  DO["tag-color"] = (el) => { setSetting("tagColors", Object.assign({}, S.settings.tagColors || {}, { [el.dataset.v]: el.value })); };

  /* ---------- EXAMPLES ---------- */
  function loadExamples() {
    if (liveTasks().some(t => (t.tags || []).includes("example"))) { toast("Example tasks are already loaded. Remove them from Settings."); return; }
    const T = T0(), D = n => addDays(T, n);
    ensureTag("example");
    const tag = ["example"];
    S.settings.areas = S.settings.areas || [];
    const area = name => { let a = visibleAreas().find(x => sameName(x.name, name)); if (!a) { a = { id: newId(), name, color: PALETTE[visibleAreas().length % PALETTE.length], example: true }; S.settings.areas.push(a); } return a.id; };
    const home = area("Home"), work = area("Work");
    ["home", "computer", "phone", "errands"].forEach(ensureContext);
    const priya = ensurePerson("Priya");
    saveSettings();
    const secs = [{ id: newId(), title: "Plan", flow: "sequential" }, { id: newId(), title: "Buy", flow: "sequential" }, { id: newId(), title: "Paint", flow: "sequential" }];
    const kitchen = createProject({ name: "Refresh the kitchen", areaId: home, flow: "seq-section", sections: secs, notes: "Goal: lighter cabinets and new handles before the holidays.", example: true });
    const news = createProject({ name: "Launch the club newsletter", areaId: work, flow: "parallel", notes: "First issue out by the end of the month.", example: true });
    const mk = (f, implicit) => createTask(Object.assign({ tags: tag.slice() }, f), { implicitStatus: !!implicit });
    mk({ title: "Measure the cabinet doors", status: "next", projectId: kitchen.id, sectionId: secs[0].id, contexts: ["home"], estimate: 30, energy: "low" });
    mk({ title: "Choose a paint colour", status: "next", projectId: kitchen.id, sectionId: secs[0].id, contexts: ["home"], estimate: 15 });
    mk({ title: "Order paint, primer and brushes", status: "next", projectId: kitchen.id, sectionId: secs[1].id, contexts: ["computer"], estimate: 15 });
    mk({ title: "Pick up new cabinet handles", status: "next", projectId: kitchen.id, sectionId: secs[1].id, contexts: ["errands"] });
    mk({ title: "Paint the cabinet doors", status: "next", projectId: kitchen.id, sectionId: secs[2].id, contexts: ["home"], start: `${D(6)}T10:00`, end: `${D(6)}T13:00`, estimate: 180, energy: "high" });
    const tool = mk({ title: "Pick a newsletter tool", status: "next", projectId: news.id, contexts: ["computer"], estimate: 30, priority: 3, focused: true });
    const draft = mk({ title: "Draft the first issue", status: "next", projectId: news.id, contexts: ["computer"], due: `${D(3)}T17:00`, estimate: 60, priority: 2,
      reminders: [{ id: newId(), type: "rel", anchor: "due", offsetMin: -120 }], notes: "Sections: welcome, upcoming events, member spotlight." });
    relateTasks(tool.id, draft.id, "blocking");
    mk({ title: "Logo files for the masthead", status: "waiting", projectId: news.id, assignee: priya, reviewAt: D(2), notes: "Waiting for: the logo in SVG and PNG." });
    mk({ title: "Outline the newsletter", status: "next", projectId: news.id, contexts: ["computer"], start: `${D(1)}T09:00`, end: `${D(1)}T11:00`, estimate: 120 });
    // Example reminders never start in the past: after 14:30 the sync moves to tomorrow (it repeats on that weekday).
    const syncDay = nowStr() < `${T}T14:30` ? T : D(1);
    mk({ title: "Weekly team sync", status: "next", contexts: ["phone"], start: `${syncDay}T15:00`, end: `${syncDay}T15:30`, areaId: work,
      recurrence: { freq: "week", interval: 1, byDay: [parseYmd(syncDay).getDay()], strategy: "strict", ends: { type: "never" } }, reminders: [{ id: newId(), type: "rel", anchor: "start", offsetMin: -10 }] });
    mk({ title: "Water the plants", status: "next", contexts: ["home"], due: T, estimate: 5, areaId: home,
      recurrence: { freq: "week", interval: 1, byDay: [1, 4], strategy: "strict", ends: { type: "never" } } });
    const firstNext = (() => { const d = parseYmd(T); d.setMonth(d.getMonth() + 1, 1); return ymd(d); })();
    mk({ title: "Pay the rent", status: "next", due: firstNext, areaId: home, priority: 4, recurrence: { freq: "month", interval: 1, byMonthDay: [1], strategy: "strict", ends: { type: "never" } },
      reminders: [{ id: newId(), type: "abs", at: [`${addDays(firstNext, -1)}T09:00`, `${D(1)}T09:00`].sort()[1] }] });
    mk({ title: "Book a dentist check-up", status: "next", contexts: ["phone"], due: D(-1), estimate: 10, areaId: home });
    mk({ title: "Call the bank about the card fee", status: "inbox" });
    mk({ title: "Idea: a weekend bike route along the river", status: "inbox" });
    mk({ title: "Book flights for the March conference", status: "inbox", notes: "Check the early-bird deadline." });
    mk({ title: "Learn to bake sourdough", status: "someday", reviewAt: D(10), incubated: true });
    mk({ title: "Visit Lisbon in the spring", status: "someday" });
    mk({ title: "Cabin Wi-Fi details", status: "reference", areaId: home, notes: "Network: cabin-guest\nThe router is behind the bookshelf." });
    // Safety net: mark any example reminder moment that is already due as fired, so loading examples never raises "Missed" alerts.
    const now = nowStr(); liveTasks().filter(t => (t.tags || []).includes("example")).forEach(t => { const past = activeReminderTimes(t).filter(x => x.at <= now); if (!past.length) return; t.firedKeys = Object.assign({}, t.firedKeys); past.forEach(x => { t.firedKeys[`${x.key}@${x.at}`] = true; }); saveTask(t); });
    toast("Example tasks loaded. They're tagged #example.");
    refreshPage();
  }
  ACT.examples = () => loadExamples();
  DO["load-examples"] = () => loadExamples();
  /** Remove the example tasks and the example projects left empty, after a confirming second press. */
  DO["rm-examples"] = () => {
    const u = U();
    if (u.confirm !== "rm-examples") { u.confirm = "rm-examples"; refreshPage(); return; }
    u.confirm = null;
    Object.values(S.tasks).filter(t => (t.tags || []).includes("example")).forEach(t => purgeTask(t.id));
    Object.values(S.projects).filter(p => p.example).forEach(p => {
      if (Object.values(S.tasks).some(t => t.projectId === p.id)) return;
      delete S.projects[p.id]; persistProject(p, true);
    });
    S.settings.areas = (S.settings.areas || []).filter(a => !a.example || !Store.visible("areas", a) || Object.values(S.projects).some(p => p.areaId === a.id)); // the open workspace's example areas
    saveSettings(); toast("Example tasks removed."); refreshPage();
  };
  /* The internals the Lazy group files (js/review/clarify.js, review-wizard.js, mind-sweep.js, flows-data.js) share. */
  return Object.assign(F, { DO, SEC_CAT, SETTINGS_CATS, T0, U, aiErr, b, catOf, getK, isSettingsRoute, liveTasks, mShow, modalKind, plural, refreshPage, rvCtxSw, setK, startClarify, steps, swc, uniq });
})();
