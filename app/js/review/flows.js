/* Trellis UI flows, the start-up core (prefix fl): the Settings page frame (categories, sections, switches, the redraw guard),
   the next-action prompt, People, Contexts & Tags, the Examples loader, the helpers the flows share, and the routes and stubs
   of the flows that load on first use. Clean-room implementation from Mindwtr's user documentation (behaviour only).
   Loads at start-up (an index.html script). The big flows are Lazy groups registered here (CONTRACT.md section 5 "Lazy
   groups"; core features: no Features switch, loaded on first use and prefetched when the browser is idle):
     "clarify"   js/review/clarify.js        Clarify (process inbox): ACT process, data-do cl-*
     "review"    js/review/review-wizard.js  Weekly / Daily Review and the review overview: BODY review, daily,
                                               review-home, data-do rv-*, dv-*, rh-*, wf-*, sd-*
   Globals: Flows (a global const: the internals the group files share: DO, U, b, mShow, plural, …; startClarify loads "clarify" first),
     nextActionPrompt, refreshSettings, openSettingsAt, SETTINGS_CATEGORY_OF.
   ACT handlers: fl, fl-change, form:fl (data-do handlers in DO; one of a group not loaded yet loads the group first), tab-slot,
     nav-hide, about-update, settings, examples; stubs: process.
     Registers: ROUTES ×3, BODY (settings, people, contexts; stubs review, daily, review-home), Lazy groups,
     Hooks: body:guard, Layer points: body:contexts.
   Settings written (here and by the group files): areas, contexts, lastDailyReview (not in SYNC_KEYS), lastReview (not in
     SYNC_KEYS), people, pomo (not in SYNC_KEYS), quickAddModeChosen (not in SYNC_KEYS), reviewNotes (not in SYNC_KEYS),
     reviewState (not in SYNC_KEYS), tagColors, trashDaysSet (not in SYNC_KEYS). Stored: layout navHidden, layout tabSlot,
     layout theme, meta tombstones.
     Strings: cho.*, diag.*, nav.*, plx.*, pomo.*, review.*, settings.*, shell.*, w11x.*, w13e.*. Routes: review,
     daily, review-home, object, people, contexts.
   Tests: appflowy-ai.smoke.js, ui-flows.smoke.js, w13-wave-e.smoke.js, wave5-data.smoke.js, wave9-ai.smoke.js,
     features.smoke.js and features.test.js (the groups, always on), lazy.smoke.js. */
"use strict";
const Flows = (() => {
  /* ---------- small helpers ---------- */
  const DO = {}, F = {}; // DO: the data-do handlers of ACT.fl / fl-change / form:fl; F: Flows (returned at the end)
  /* data-do names whose handlers live in this file's Lazy groups (the rest are here). One clicked before its group is loaded
     loads the group, then runs. */
  const LZ_DO = [[/^cl-/, "clarify"], [/^(rv|dv|rh|wf|sd)-/, "review"]];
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
  const plural = (n, one, many) => (typeof I7p === "function" ? I7p(n, one, many) : `${n} ${n === 1 ? one : (many || one + "s")}`);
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
.fl-title{font-size:16px;font-weight:500;padding:9px 10px}
.fl-hint{font-size:12px;color:var(--muted);margin-top:4px}
.fl-back{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--warn);background:var(--surface-2);border-radius:999px;padding:3px 10px;margin-bottom:8px}
.fl-box{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface-2);margin-top:12px}
.fl-box h4{margin:0 0 6px;font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.fl-sim{display:flex;gap:8px;align-items:baseline;justify-content:space-between;font-size:13px;padding:2px 0}
.fl-sim span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fl-step{margin-top:16px}
.fl-step h3{font-family:var(--f-display);font-size:19px;margin:0 0 4px;letter-spacing:-.01em}
.fl-step>.muted{margin:0 0 12px}
.fl-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 12px}
.fl-grid label,.fl-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);min-width:0}
.fl-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:18px}
.fl-foot .sp{flex:1}
.fl-lines{display:flex;flex-direction:column;gap:6px}
.fl-lines .ctl{width:100%}
.choice.fl-on{border-color:var(--accent);background:var(--accent-soft)}
.fl-zero{text-align:center;padding:18px 6px}
.fl-zero svg{width:54px;height:54px;stroke:var(--accent);fill:none;stroke-width:1.4}
.fl-zero h2{margin-top:8px}
.fl-wiz{max-width:860px}
.fl-prog{list-style:none;display:flex;gap:4px;padding:0;margin:4px 0 16px;overflow-x:auto;scrollbar-width:thin}
.fl-prog li{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);padding:5px 10px 5px 5px;border-radius:999px;background:var(--surface-2);white-space:nowrap;flex:none}
.fl-prog li span{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--surface);font-weight:600;font-size:11px}
.fl-prog li.done span{background:var(--accent-soft);color:var(--accent)}
.fl-prog li.on{background:var(--accent);color:var(--accent-ink)}
.fl-prog li.on span{background:var(--accent-ink);color:var(--accent)}
@media (max-width:620px){.fl-prog li:not(.on) b{display:none}.fl-prog li:not(.on){padding-right:5px}}
.fl-skip{font-size:12px;color:var(--muted);background:var(--surface-2);border-radius:8px;padding:6px 10px;margin:0 0 10px;display:flex;gap:6px;align-items:center}
.fl-sbody h2{font-family:var(--f-display);font-size:22px;margin:0 0 4px;letter-spacing:-.01em}
.fl-sbody>.muted{margin:0 0 14px}
.fl-nav{display:flex;gap:8px;justify-content:space-between;margin-top:22px;padding-top:14px;border-top:1px solid var(--line)}
.fl-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;align-self:center}
.fl-acts .btn{padding:3px 8px;font-size:12px}
.fl-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px}
.fl-card.flag{border-color:var(--warn)}
.fl-card h4{margin:0;font-size:15px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fl-card .meta{font-size:12px;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap;margin-top:3px}
.fl-flag{color:var(--warn);font-weight:600;font-size:12px}
.fl-inline{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}
.fl-inline .ctl{flex:1;min-width:160px}
.fl-ai{font-size:12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:4px 10px 8px 42px;color:var(--fg)}
.fl-ai b{color:var(--accent)}
.fl-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.fl-stat{display:flex;gap:10px;align-items:flex-start;padding:6px 0;font-size:14px}
.fl-stat .i{color:var(--accent);margin-top:1px}
.fl-stat.warn .i{color:var(--warn)}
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
.fl-scroll{overflow-x:auto;max-width:100%;border:1px solid var(--line);border-radius:10px}
.fl-table{border-collapse:collapse;font-size:12px;width:100%}
.fl-table th,.fl-table td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
.fl-table th{background:var(--surface-2);font-weight:600}
.fl-table select{min-width:120px}
.fl-warn{background:var(--surface-2);border-left:3px solid var(--warn);border-radius:8px;padding:8px 12px;font-size:13px}
.fl-warn ul{margin:4px 0 0;padding-left:18px}
.fl-err{color:var(--p1);font-size:13px}
.fl-pv{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto}
.fl-pv label{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:var(--fg);cursor:pointer}
.fl-pv input{width:17px;height:17px;accent-color:var(--accent);margin-top:2px;flex:none}
.fl-pv .qa-preview{margin-top:3px;display:flex;flex-wrap:wrap;gap:4px}
.fl-sw textarea{width:100%;min-height:58px;resize:vertical}
.fl-sw .fl-field{margin-bottom:10px}
.fl-sw .fl-field b{color:var(--fg);font-size:14px;font-weight:500}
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
.fl-ref textarea{width:100%;min-height:60px}
`);

  /* ---------- 1. CLARIFY / PROCESS INBOX: js/review/clarify.js, the "clarify" Lazy group ---------- */
  Lazy.group("clarify", { files: ["js/review/clarify.js"], eager: "idle", kb: 33, area: "review" });
  Lazy.act("clarify", "process");
  /** Start Clarify (process inbox; o.onDone runs at inbox zero): at once when js/review/clarify.js is loaded, else after its load. */
  const startClarify = o => (F.clarifyStart ? F.clarifyStart(o) : Lazy.use("clarify", () => F.clarifyStart(o)));
  const steps = () => Object.assign({ twoMin: true, projectEarly: true, contexts: true, schedule: true, reference: true }, S.settings.clarifySteps || {});

  /* ---------- 2. NEXT ACTION PROMPT (after a project's / section's last next action) ---------- */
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
  DO["sweep-open"] = () => openSweep();

  /* ---------- 5. MIND SWEEP ---------- */
  const SWEEP = [
    { area: "Work", prompts: [I7s("Commitments to your boss or team"), I7s("Projects started but not finished"), I7s("Emails, calls or messages to return"), I7s("Meetings to prepare for or follow up"), I7s("Reports, budgets or admin coming due")] },
    { area: "Home", prompts: [I7s("Repairs and maintenance"), I7s("Bills, banking and paperwork"), I7s("Shopping and supplies to restock"), I7s("Chores and cleaning"), I7s("Car, garden or appliances")] },
    { area: "People", prompts: [I7s("Calls to return"), I7s("Promises to family or friends"), I7s("Birthdays, gifts and cards"), I7s("Things to ask or tell someone"), I7s("People to thank or reconnect with")] },
    { area: "Errands", prompts: [I7s("Pickups and drop-offs"), I7s("Appointments to book"), I7s("Returns and exchanges"), I7s("Things to buy in town")] },
    { area: "Someday", prompts: [I7s("Places to visit"), I7s("Skills to learn"), I7s("Books, films or courses"), I7s("Things to build or make"), I7s("Ideas you keep coming back to")] },
  ];
  let SW = null;
  function openSweep() { SW = { i: 0, vals: {}, made: null }; renderSweep(); }
  ACT.mindsweep = () => openSweep();
  const sweepLines = v => String(v || "").split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  function sweepHarvest() { $$("#modalWrap [data-sw]").forEach(el => { SW.vals[el.dataset.sw] = el.value; }); }
  function sweepCount() { return Object.values(SW.vals).reduce((n, v) => n + sweepLines(v).length, 0); }
  /** Draw Mind Sweep: the trigger prompts page by page with a box for what they bring to mind (Back / Next / Add to inbox), or once done what was captured, with Process inbox now. */
  function renderSweep() {
    if (SW.made) {
      const by = SW.made;
      const total = Object.values(by).reduce((n, x) => n + x, 0);
      mShow("sweep", `<div class="fl-zero">${ic("sweep", "i")}<h2>${esc(I7s("Mind sweep done"))}</h2><p class="sub">${total ? esc(I7("captured", "Captured {items} to your inbox.", { items: plural(total, "item") })) : I7s("Nothing captured this time. That's a clear head.")}</p>
        ${total ? `<div class="fl-chips" style="justify-content:center;margin-bottom:8px">${Object.entries(by).filter(([, n]) => n).map(([a, n]) => `<span class="chip">${esc(I7s(a))}: ${n}</span>`).join("")}</div>` : ""}
        <div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-act="close-modal">Done</button>${total ? b("sweep-process", "Process inbox now", { cls: "primary", icon: "arrowr" }) : ""}</div></div>`);
      return;
    }
    const a = SWEEP[SW.i];
    mShow("sweep", `<div class="fl-top"><span>${esc(I7("sweepOf", "Mind sweep · {n} of {total}", { n: SW.i + 1, total: SWEEP.length }))}</span><button type="button" class="icon-btn fl-x" data-act="close-modal" aria-label="Close">${ic("x")}</button></div>
      <ol class="fl-prog">${SWEEP.map((x, i) => `<li class="${i < SW.i ? "done" : ""} ${i === SW.i ? "on" : ""}"><span>${i < SW.i ? "✓" : i + 1}</span><b>${esc(I7s(x.area))}</b></li>`).join("")}</ol>
      <h2>${esc(I7s(a.area))}</h2><p class="sub">${esc(I7s("Write anything these bring to mind, one item per line. Don't organize yet; it all goes to your inbox."))}</p>
      <div class="fl-sw">${a.prompts.map((p, j) => `<label class="fl-field"><b>${esc(I7s(p))}</b><textarea class="ctl" data-sw="${SW.i}-${j}" rows="2" aria-label="${esc(I7s(p))}">${esc(SW.vals[`${SW.i}-${j}`] || "")}</textarea></label>`).join("")}</div>
      <div class="fl-foot">${SW.i ? b("sweep-nav", "Back", { v: -1 }) : ""}<span class="sp"></span><span class="muted" style="font-size:12px" id="flSwCount">${esc(I7("soFar", "{items} so far", { items: plural(sweepCount(), "item") }))}</span>${SW.i < SWEEP.length - 1 ? b("sweep-nav", "Next", { cls: "primary", v: 1 }) : b("sweep-finish", "Add to inbox", { cls: "primary", icon: "inbox" })}</div>`);
    const f = $("#modalWrap [data-sw]"); if (f) f.focus();
  }
  DO["sweep-nav"] = (el) => { sweepHarvest(); SW.i = Math.max(0, Math.min(SWEEP.length - 1, SW.i + +el.dataset.v)); renderSweep(); };
  DO["sweep-finish"] = () => {
    sweepHarvest(); const by = {};
    SWEEP.forEach((a, i) => a.prompts.forEach((p, j) => sweepLines(SW.vals[`${i}-${j}`]).forEach(line => {
      const t = quickAdd(line, { status: "inbox" }, { silent: true });
      if (t) by[a.area] = (by[a.area] || 0) + 1;
    })));
    SW.made = by; renderSweep();
  };
  DO["sweep-process"] = () => { closeModal(); startClarify(); };

  /* ---------- 6. PASTE LIST / BRAIN DUMP ---------- */
  let BD = null;
  /** Mindwtr paste rule: any blank line → one task (lines joined); otherwise one task per non-blank line. */
  function pasteSplit(text) {
    const t = String(text || "").replace(/\r\n?/g, "\n").replace(/^\s*\n|\n\s*$/g, "");
    const lines = t.split("\n").map(l => l.trim());
    if (!lines.some(Boolean)) return { single: false, items: [] };
    if (lines.some(l => !l)) return { single: true, items: [lines.filter(Boolean).join(" ")] };
    return { single: false, items: lines.filter(Boolean) };
  }
  /** Open Paste a list: a text box (or a .txt file) whose lines become tasks, or one task when the text has a blank line, with a live hint, Add each line and Sort it out with AI. */
  function openDump() {
    BD = { preview: null, source: null };
    mShow("dump", `<h2>${esc(I7s("Paste a list"))}</h2><p class="sub">${esc(I7s("Paste a list or type everything on your mind. With no blank lines, each line becomes its own task; if the text has a blank line, it's kept as one task. Quick-add syntax works on each line."))}</p>
      <div class="stack"><textarea class="ctl" id="flBdText" style="min-height:170px;font:inherit" aria-label="${esc(I7s("List to add"))}" placeholder="${esc(I7("bdPh", "Call plumber about the leak tomorrow\nBuy a birthday gift for Ana\nMaybe learn Spanish"))}"></textarea>
      <div class="fl-hint" id="flBdHint">${esc(I7s("Nothing to add yet."))}</div>
      <div id="flBdOut"></div>
      <div class="row-btns" id="flBdBtns" style="margin-top:0"><label class="btn" style="margin-right:auto;cursor:pointer">${ic("note")}${esc(I7s("Import .txt file"))}<input type="file" accept=".txt,text/plain" hidden data-act-change="fl-change" data-do="bd-file"></label><button type="button" class="btn" data-act="close-modal">Cancel</button>${b("bd-lines", "Add each line", { id: "x", attrs: ' id="flBdAdd"' })}${CAP.sample ? b("bd-ai", "Sort it out with AI", { cls: "primary", icon: "spark" }) : ""}</div></div>`);
    const ta = $("#flBdText");
    if (ta) { ta.focus(); ta.addEventListener("input", bdHint); }
  }
  /** Update Paste a list's hint: how many tasks the text adds, or that it becomes one task. */
  function bdHint() {
    const h = $("#flBdHint"); const add = $("#flBdAdd"); if (!h) return;
    const r = pasteSplit(($("#flBdText") || {}).value);
    h.textContent = !r.items.length ? "Nothing to add yet." : r.single ? I7s("This text has a blank line, so it will be added as one task.") : `This adds ${plural(r.items.length, "task")}, one per line.`;
    if (add) add.innerHTML = r.single ? I7s("Add as one task") : r.items.length > 1 ? `Add ${r.items.length} tasks` : "Add each line";
  }
  ACT.braindump = () => openDump();
  /** Add each line as a task through quick add (defaults: Inbox), with one undo toast. → the tasks made. */
  function addLines(items, defaults = { status: "inbox" }) {
    const made = [];
    items.forEach(line => { const t = quickAdd(line, defaults, { silent: true }); if (t) made.push(t); });
    if (made.length) toast(`Added ${plural(made.length, "task")}`, () => made.forEach(t => purgeTask(t.id)));
    return made;
  }
  DO["bd-lines"] = () => {
    const r = pasteSplit(($("#flBdText") || {}).value);
    if (!r.items.length) { toast("Type or paste something first."); return; }
    closeModal(); addLines(r.items);
  };
  /** Show the parsed preview of lines (title and chips, each with a box to leave it out) before adding them. */
  function bdPreview(lines, label) {
    BD.preview = lines;
    $("#flBdOut").innerHTML = `<div class="fl-box"><h4>${esc(label)}</h4><div class="fl-pv">${lines.map((l, i) => { const p = parseQuick(l); return `<label><input type="checkbox" checked data-bd="${i}"><span><span>${esc(p.title || l)}</span><span class="qa-preview">${previewChips(p)}</span></span></label>`; }).join("")}</div></div>`;
    $("#flBdBtns").innerHTML = `<button type="button" class="btn" data-act="close-modal">Cancel</button>${b("bd-add", `Add selected`, { cls: "primary", icon: "plus" })}`;
  }
  DO["bd-add"] = () => {
    const pick = $$("#modalWrap [data-bd]").filter(x => x.checked).map(x => BD.preview[+x.dataset.bd]);
    if (!pick.length) { toast("Select at least one task."); return; }
    closeModal(); addLines(pick);
  };
  DO["bd-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    const lines = text.replace(/\r\n?/g, "\n").split("\n").map(l => l.trim()).filter(Boolean).slice(0, 500);
    if (!lines.length) { toast("That file has no lines to add."); return; }
    bdPreview(lines, `${plural(lines.length, "task")} from ${f.name}`);
  };
  DO["bd-ai"] = async (el) => {
    const text = (($("#flBdText") || {}).value || "").trim(); if (!text) { toast("Type or paste something first."); return; }
    el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
    const mode = S.settings.quickAddMode || "mindwtr";
    const help = (typeof QuickAdd !== "undefined" && QuickAdd.help ? QuickAdd.help(mode) : []).map(([a, c]) => `- ${a}: ${c}`).join("\n");
    const prompt = `Turn this brain dump into separate tasks for a GTD task manager. Write each task as one line of quick-add text in the "${mode}" syntax below, adding tokens only when the text clearly implies them. Phrase each action so it starts with a verb. Merge duplicates. Reply with only a JSON array of strings.
Syntax:
${help || "- plain text titles"}
Existing projects: ${activeProjects().map(p => p.name).join(", ") || "none"}
Existing contexts: ${(S.settings.contexts || []).join(", ")}
People: ${(S.settings.people || []).map(p => p.name).join(", ") || "none"}

Brain dump:
${text.slice(0, 6000)}`;
    try {
      const arr = await CAP.sample.json(prompt, { modelTier: "default" });
      const lines = (Array.isArray(arr) ? arr : []).filter(x => typeof x === "string" && x.trim()).map(x => x.trim()).slice(0, 60);
      if (!lines.length) throw { code: "empty" };
      bdPreview(lines, I7s("Check the tasks to add"));
    } catch (e) { aiErr(e); if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}Sort it out with AI`; } }
  };

  /* ---------- 7. SETTINGS ---------- */
  const getK = (k, def) => { const v = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), S.settings); return v === undefined ? def : v; };
  /** Set a dotted settings key ("a.b.c") in S.settings, copying each object on the way (not saved). */
  function setK(k, v) {
    const parts = k.split("."); let o = S.settings;
    for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = Object.assign({}, o[parts[i]] || {}); o = o[parts[i]]; }
    o[parts[parts.length - 1]] = v;
  }
  /** A Settings switch for dotted key k (data-do="set", boolean), with an optional sub-line. */
  const swc = (k, label, sub, def = false) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="bool" ${getK(k, def) ? "checked" : ""}><span>${I7h(label)}${sub ? `<div class="sub">${I7h(sub)}</div>` : ""}</span></label>`;
  /** A Settings select for dotted key k, its options [[value, label]], typed str / num / bool. */
  const selc = (k, label, opts, type = "str", def) => { const cur = getK(k, def); return `<label>${I7h(label)}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="${type}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select></label>`; };
  /** A Settings number field for dotted key k, between min and max. */
  const numc = (k, label, min, max, def) => `<label>${I7h(label)}<input class="ctl" type="number" min="${min}" max="${max}" value="${esc(getK(k, def) ?? "")}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="max-width:140px"></label>`;
  /** A Settings time field for dotted key k (empty means none). */
  const timec = (k, label) => `<label>${I7h(label)}<input class="ctl" type="time" value="${esc(getK(k, "") || "")}" data-act-change="fl-change" data-do="set" data-k="${k}" data-type="strnull" style="max-width:160px"></label>`;
  /* Settings is a routed page (#settings/<category>): category list on the left (a drill-in list on phones), sections on the right.
     Sections keep their ids; SEC_CAT maps each id (including SETTINGS_SECTIONS from other modules) to a category; unknown ids go to General. */
  const secBox = (id, title, body) => `<section class="fl-sec st-sec" data-sec="${id}"><h3>${title}</h3><div class="stack">${body}</div></section>`;
  const SETTINGS_CATS = [["general", "sliders"], ["choices", "gear"], ["appearance", "sun"], ["quickadd", "plus"], ["focus", "focus"], ["reminders", "bell"], ["time", "clock"], ["calendar", "cal"], ["sync", "repeat"], ["integrations", "link"], ["ai", "spark"], ["data", "archive"], ["keyboard", "list"], ["about", "note"]];
  const SEC_CAT = { home: "general", prio: "general", manage: "general", look: "appearance", appearance: "appearance", sidebar: "appearance", qa: "quickadd", focus: "focus", clarify: "focus", goal: "focus",
    rem: "reminders", pomo: "time", sp: "time", cal: "calendar", gcal: "calendar", sync: "sync", native: "sync", integrations: "integrations", email: "integrations", ai: "ai",
    life: "data", data: "data", import: "data", keys: "keyboard", about: "about", cho: "choices" };
  window.SETTINGS_CATEGORY_OF = SEC_CAT;
  const catOf = id => SETTINGS_CATS.some(c => c[0] === SEC_CAT[id]) ? SEC_CAT[id] : "general";
  const isSettingsRoute = () => /^settings(\/|$)/.test(S.route || "") && !S.search;
  const CAT_ALIAS = { import: "data", export: "data", backup: "data" }; // #settings/import etc. (js/io/import-ui.js) open Data
  const routeCat = () => { const c0 = String(S.route || "").split("/")[1]; const c = CAT_ALIAS[c0] || c0; return SETTINGS_CATS.some(x => x[0] === c) ? c : null; };
  ROUTES.push(route => /^settings(\/|$)/.test(route) ? { kind: "settings", title: L("settings.title"), sub: L("settings.sub"), noQuickAdd: true, headKey: route } : null);
  const QA_EX = {
    trellis: "Call Ana fri 3pm @phone +work #Launch p2",
    mindwtr: "Call Ana @phone #work +Launch /due:friday /priority:high",
    vikunja: "Call Ana friday at 15:00 *work +Launch !3",
    todoist: "Call Ana friday 3pm @work #Launch p2",
    ticktick: "Call Ana friday 3pm-4pm #work ~Launch !high", // js/tasks/todoist-ticktick-extras.js
    superprod: "Call Ana @friday 15:00 #work +Launch p2 30m",
  };
  const qaEx = m => (typeof W9A !== "undefined" && W9A.qaExample ? W9A.qaExample(QA_EX[m]) : QA_EX[m]); // localised example title (js/i18n/leftovers.js)
  /** A file picker button that runs data-do=doName on change (accept, multiple). */
  const fileBtn = (doName, label, accept, multi) => `<label class="btn" style="cursor:pointer">${ic("note")}${label}<input type="file" hidden accept="${accept}" ${multi ? "multiple" : ""} data-act-change="fl-change" data-do="${doName}"></label>`;
  /** HTML of the settings sections in one category (all categories when `only` is empty), in display order. */
  function settingsSections(only) {
    const st = S.settings; const o = () => false; const want = id => !only || catOf(id) === only;
    const sec = (id, title, body) => want(id) ? secBox(id, title, body) : "";
    let h = "";
    const mode = st.quickAddMode || "mindwtr";
    const exChips = m => { if (typeof QuickAdd === "undefined") return ""; try { const p = QuickAdd.parse(qaEx(m), Object.assign(qaOpts(), { mode: m })); return `<span class="qa-preview" style="display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:6px">${previewChips(p)}</span>`; } catch (e) { return ""; } };
    const pomo = st.pomo || {}; const preset = pomo.preset || `${pomo.work || 25}/${pomo.brk || 5}`;
    const examples = liveTasks().filter(t => (t.tags || []).includes("example")).length;
    const homeOpts = [["focus", L("nav.focus")], ["inbox", L("nav.inbox")], ["next", L("nav.next")], ["myday", L("nav.myday")], ["today", L("nav.today")], ["calendar", L("nav.calendar")]];
    if (want("home")) h += sec("home", esc(L("settings.home")), `<div class="fl-grid">${selc("homeRoute", L("settings.homeRoute"), homeOpts.concat(homeOpts.some(x => x[0] === st.homeRoute) || !st.homeRoute ? [] : [[st.homeRoute, (routeMeta(st.homeRoute) || {}).title || st.homeRoute]]), "str", "focus")}</div>`);
    if (want("look")) h += sec("look", esc(L("settings.theme")), themeHTML());
    if (want("keys")) h += sec("keys", esc(L("settings.keys")), `<div class="fl-grid">${selc("keyPreset", L("settings.keyPreset"), [["standard", L("settings.keyStandard")], ["vim", L("settings.keyVim")], ["emacs", L("settings.keyEmacs")]].concat(typeof KEY_PRESET_LABELS !== "undefined" ? KEY_PRESET_IDS.filter(k => !["standard", "vim", "emacs"].includes(k)).map(k => [k, KEY_PRESET_LABELS[k] || k]) : []), "str", "standard")}</div><div><button type="button" class="btn" data-act="help">${ic("list")}${esc(L("settings.keyShow"))}</button></div>`);
    if (want("about")) h += sec("about", esc(L("settings.about")), aboutHTML());
    h += sec("qa", esc(L("settings.qa")), `<div class="fl-field">Syntax style${["mindwtr", "trellis", "vikunja", "todoist", "ticktick", "superprod"].map(m => `<label class="switch" style="margin-top:4px"><input type="radio" name="flQaMode" value="${m}" ${mode === m ? "checked" : ""} data-act-change="fl-change" data-do="set" data-k="quickAddMode" data-type="str"><span>${m === "superprod" ? "Super Productivity" : m[0].toUpperCase() + m.slice(1)}<div class="fl-ex">${esc(qaEx(m))}</div>${mode === m ? exChips(m) : ""}</span></label>`).join("")}</div>
      ${swc("detectDates", "Detect natural dates", "Words like “tomorrow” or “next fri 3pm” set the date.", true)}
      ${swc("cleanDates", "Clean up date text", "Remove recognised date words from the title.", true)}
      ${timec("defaultDueTime", "Default due time (leave empty for date-only)")}`, o("qa"));
    h += sec("prio", esc(L("settings.prio")), `${swc("priorities", "Show priorities", "Priority flags on tasks and in sorting.", true)}${swc("estimates", esc(L("settings.estimates")), esc(L("settings.estimatesSub")), true)}
      <div class="fl-grid">${selc("priorityStyle", "Style", [["todoist", "Todoist (P1–P4)"], ["mindwtr", "Mindwtr (Low–Urgent)"], ["vikunja", "Vikunja (1–5)"]])}
      ${selc("minPriorityBadge", "Show the badge from", [[1, "Low and up"], [2, "Medium and up"], [3, "High and up"], [4, "Urgent and up"]], "num", 1)}</div>`, o("prio"));
    h += sec("focus", esc(L("settings.focus")), `<div class="fl-grid">${numc("focusLimit", "Today's Focus limit", 1, 20, 5)}</div>
      ${swc("includeStartingToday", "Include tasks starting today in Today", "", true)}
      ${swc("includeFocusStep", "Include the Focus step in Daily Review", "", true)}${rvCtxSw()}`, o("focus"));
    const cs = steps();
    h += sec("clarify", esc(L("settings.clarify")), `<div class="fl-field">Mode<span class="seg">${[["guided", "Guided"], ["quick", "Quick"]].map(([v, l]) => `<button type="button" class="${(st.clarifyMode || "guided") === v ? "on" : ""}" data-act="fl" data-do="set-btn" data-k="clarifyMode" data-v="${v}">${l}</button>`).join("")}</span><div class="sub" style="margin-top:4px">Guided walks through each GTD question; Quick shows one compact screen.</div></div>
      ${[["twoMin", "Show the 2-minute question"], ["projectEarly", "Ask “More than one step?” early"], ["contexts", "Pick contexts and tags"], ["schedule", "Offer scheduling (start later, due dates)"], ["reference", "Offer Reference"]].map(([k, l]) => `<label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="clarifySteps.${k}" data-type="bool" ${cs[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}`, o("clarify"));
    h += sec("life", esc(L("settings.life")), `<div class="fl-grid">${selc("autoArchiveDays", "Archive done tasks after", [["", "Never"], [1, "1 day"], [3, "3 days"], [7, "7 days"], [14, "14 days"], [30, "30 days"]], "numnull", 7)}
      ${numc("trashDays", "Keep trash for (days)", 1, 365, 90)}
      ${selc("archiveRetentionDays", "Delete archived tasks after", [["", "Never"], [30, "30 days"], [90, "90 days"], [180, "180 days"], [365, "1 year"]], "numnull", null)}</div>`, o("life"));
    const dg = st.digests || {};
    h += sec("rem", esc(L("settings.rem")), `${swc("remindAtStart", "Remind at a timed start", "", true)}${swc("remindAtDue", "Remind at a timed due date", "", true)}${swc("sound", "Play a chime", "", true)}
      ${swc("gcal", "Add reminders to Google Calendar", "New and changed reminders create calendar events.", false)}
      ${st.gcal && typeof gcalSyncAll === "function" ? `<div>${b("gcal-sync", "Sync existing reminders", { cls: "sm", icon: "cal" })}</div>` : ""}
      <div class="fl-grid">${timec("digests.morning", "Morning briefing")}${timec("digests.evening", "Evening review")}
      ${selc("digests.weeklyDay", "Weekly review reminder", [["", "Off"], [0, "Sunday"], [1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"]], "str", dg.weeklyDay ?? "")}
      ${dg.weeklyDay !== "" && dg.weeklyDay != null ? timec("digests.weeklyTime", "Weekly reminder time") : ""}</div>`, o("rem"));
    h += sec("pomo", esc(L("settings.pomo")), `${swc("pomo.enabled", "Enable the focus timer", "", true)}${swc("pomo.link", L("pomo.linkSetting"), L("pomo.linkSettingSub"), true)}${swc("pomo.alert", L("pomo.alertSetting"), L("pomo.alertSettingSub"), true)}
      <div class="fl-field">Work / break minutes<span class="seg">${["15/3", "25/5", "50/10", "custom"].map(v => `<button type="button" class="${preset === v ? "on" : ""}" data-act="fl" data-do="pomo" data-v="${v}">${v === "custom" ? "Custom" : v.replace("/", " / ")}</button>`).join("")}</span></div>
      ${preset === "custom" ? `<div class="fl-grid">${numc("pomo.custom.work", "Work minutes", 5, 180, 45)}${numc("pomo.custom.brk", "Break minutes", 1, 60, 10)}</div>` : ""}`, o("pomo"));
    h += sec("cal", esc(L("settings.cal")), `${swc("showFutureRecurrence", "Show future occurrences of repeating tasks", "", true)}
      <div class="fl-grid">${selc("weekStart", "Week starts on", [[1, "Monday"], [0, "Sunday"], [6, "Saturday"]], "num", 1)}</div>`, o("cal"));
    h += sec("manage", esc(L("settings.manage")), `<p class="muted" style="margin:0">Rename, merge, colour and delete them on their own pages.</p><div class="fl-inline"><button type="button" class="btn" data-act="nav" data-route="contexts">${ic("at")}Contexts &amp; tags</button><button type="button" class="btn" data-act="nav" data-route="people">${ic("people")}People</button><button type="button" class="btn" data-act="nav" data-route="projects">${ic("area")}${esc(L("settings.manageAreas"))}</button><button type="button" class="btn" data-act="nav" data-route="someday">${ic("someday")}${esc(L("settings.manageSomeday"))}</button></div>`, o("manage"));
    h += sec("goal", esc(L("settings.goal")), `<div class="fl-grid">${numc("dailyGoal", "Tasks completed per day", 1, 100, 5)}</div>`, o("goal"));
    h += sec("data", esc(L("settings.data")), `<div class="fl-inline">${b("export-json", "Export backup (JSON)", { icon: "archive" })}${fileBtn("restore-file", "Restore from backup", ".json,application/json")}</div>
      <p class="muted" style="margin:0;font-size:12px">Restore checks the file first, then lets you replace your data or merge it in. You can undo right after.</p>
      ${examples ? `<div>${U().confirm === "rm-examples" ? b("rm-examples", `Confirm: remove ${plural(examples, "example task")}`, { cls: "danger", icon: "trash" }) : b("rm-examples", "Remove example tasks", { icon: "trash" })}</div>` : `<div>${b("load-examples", "Load example tasks", { icon: "plus" })}</div>`}`, o("data"));
    h += sec("import", esc(L("settings.import")), `<p class="muted" style="margin:0;font-size:12px">Every import shows a preview with counts and warnings first, and can be undone afterwards.</p>
      <div class="fl-inline">${fileBtn("imp-todoist", "Todoist CSV or ZIP", ".csv,.zip,text/csv,application/zip", true)}${fileBtn("imp-ticktick", "TickTick CSV or ZIP", ".csv,.zip,text/csv,application/zip")}${fileBtn("imp-mindwtr", "Mindwtr CSV", ".csv,text/csv")}${fileBtn("imp-generic", "Other CSV…", ".csv,.tsv,.txt,text/csv")}${fileBtn("imp-dgt", "DGT GTD (JSON or ZIP)", ".json,.zip,application/json,application/zip")}</div>
      <p class="muted" style="margin:0;font-size:12px">Todoist: choose a backup ZIP, or one or more “Export as CSV” files (one per project). ZIP backups from TickTick and DGT GTD work too; they are unpacked on this device.</p>
      <div>${b("export-mwcsv", "Export Mindwtr CSV", { icon: "table" })}</div>`, o("import"));
    if (typeof Integrations !== "undefined" && Integrations.settingsHTML) h += sec("integrations", esc(L("settings.integrations")), Integrations.settingsHTML(), o("integrations"));
    if (typeof spSettingsHTML === "function") h += sec("sp", esc(L("settings.sp")), spSettingsHTML(), o("sp"));
    if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.forEach(x => { if (!want(x.id) || !lazyShown(x)) return; try { h += sec(x.id, esc(x.title()), x.html()); } catch (e) { console.error(e); } });
    if (want("sidebar")) h += sec("sidebar", esc(L("settings.sidebar")), sidebarHTML());
    return h;
  }
  /** Settings → Theme (System / Light / Dark) as a radio group. */
  function themeHTML() {
    const cur = lpGet("theme", "system");
    return `<div class="fl-field">${esc(L("settings.themeLabel"))}<span class="seg theme-seg" role="radiogroup" aria-label="${esc(L("settings.themeLabel"))}">${[["system", L("settings.themeSystem")], ["light", L("settings.themeLight")], ["dark", L("settings.themeDark")]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-act="set-theme" data-v="${v}">${esc(l)}</button>`).join("")}</span><div class="sub" style="margin-top:4px">${esc(L("settings.themeSub"))}</div></div>${typeof paletteHTML === "function" ? paletteHTML() : ""}`;
  }
  /** Settings → Sidebar: a switch per sidebar entry to show or hide it (navCatalog / navHidden). */
  function sidebarHTML() {
    if (typeof navCatalog !== "function") return "";
    const cat = navCatalog(); const hid = navHidden();
    const keys = [...cat.groups.top, ...cat.groups.lists, ...(cat.groups.smart || []), ...cat.groups.organize, ...(cat.groups.work || []), ...cat.groups.extras].filter(k => cat.items[k] && !cat.items[k].fixed);
    const slot = lpGet("tabSlot", "review");
    const slotKeys = Object.keys(cat.items).filter(k => !["inbox", "focus"].includes(k));
    const slotHTML = `<label class="fl-field">${esc(L("settings.tabSlot"))}<select class="ctl" data-act-change="tab-slot" style="max-width:240px">${slotKeys.map(k => `<option value="${esc(k)}" ${slot === k ? "selected" : ""}>${esc(cat.items[k].label)}</option>`).join("")}</select><span class="sub">${esc(L("settings.tabSlotSub"))}</span></label>`;
    return slotHTML + `<p class="muted" style="margin:0;font-size:12px">${esc(L("settings.sidebarSub"))}</p><div class="st-check">${keys.map(k => `<label class="switch"><input type="checkbox" data-act-change="nav-hide" data-v="${esc(k)}" ${hid.includes(k) ? "" : "checked"}><span>${esc(cat.items[k].label)}</span></label>`).join("")}</div>${typeof smartNavSettingsHTML === "function" ? smartNavSettingsHTML(cat) : ""}`;
  }
  ACT["tab-slot"] = el => { lpSet("tabSlot", el.value === "review" ? null : el.value); if (typeof renderTabbar === "function") renderTabbar(); };
  ACT["nav-hide"] = el => { const k = el.dataset.v; const hid = navHidden().filter(x => x !== k); if (!el.checked) hid.push(k); lpSet("navHidden", hid.length ? hid : null); renderSide(); };
  /** Settings → About: the version (and a check for a newer release), where the data is kept, the task count, keyboard shortcuts, diagnostics to copy, backup and report links. */
  function aboutHTML() {
    const b = window.TRELLIS_BUILD || {};
    const store = S.mode === "db" ? L("shell.synced") : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
    const ver = b.version || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "");
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; const native = !!(P && P.env && P.env().app);
    const up = U().update;
    const upd = native ? `<button type="button" class="btn" data-act="about-update" ${up === "busy" ? "disabled" : ""}>${ic("review")}${esc(LX("settings.aboutCheck", "Check for updates"))}</button>`
      : `<a class="btn" href="${RELEASES_URL}" target="_blank" rel="noopener">${ic("review")}${esc(LX("settings.aboutReleases", "Releases and updates"))}</a>`;
    const upMsg = up && up !== "busy" ? `<p class="muted about-upd" role="status" style="margin:0;font-size:13px">${up.error ? esc(LX("settings.aboutCheckFail", "Couldn't check for updates: {msg}", { msg: up.error })) : up.newer ? `${esc(LX("settings.aboutNewer", "Version {v} is available.", { v: up.latest }))} <a href="${esc(up.url || RELEASES_URL)}" target="_blank" rel="noopener">${esc(LX("settings.aboutGet", "Get it"))}</a>` : esc(LX("settings.aboutLatest", "You have the latest version ({v}).", { v: ver }))}</p>` : "";
    return `<div class="px-kv"><span>${esc(L("settings.aboutApp"))}</span><b>Trellis Tasks</b><span>${esc(LX("settings.aboutVersion", "Version"))}</span><b class="mono about-ver">${esc(ver || "unknown")}</b><span>${esc(L("settings.aboutStorage"))}</span><b>${esc(store)}</b><span>${esc(L("settings.aboutTasks"))}</span><b>${all().length}</b></div>
      <p class="muted" style="margin:0;font-size:13px">${esc(L("settings.aboutText"))}</p><div class="fl-inline"><button type="button" class="btn" data-act="help">${ic("list")}${esc(L("settings.keyShow"))}</button>${ACT["px-diag"] ? `<button type="button" class="btn" data-act="px-diag" title="${esc(L("diag.sub"))}">${ic("copy")}${esc(L("diag.copy"))}</button>` : ""}<button type="button" class="btn" data-act="nav" data-route="settings/data">${ic("archive")}${esc(L("settings.aboutBackup"))}</button></div>
      <div class="fl-inline"><a class="btn about-issue" href="${ISSUES_URL}" target="_blank" rel="noopener">${ic("note")}${esc(LX("settings.aboutReport", "Report a problem"))}</a>${upd}</div>${upMsg}`;
  }
  const ISSUES_URL = "https://github.com/walshd1/trellis/issues", RELEASES_URL = "https://github.com/walshd1/trellis/releases";
  ACT["about-update"] = async () => {
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null; if (!P || !P.checkForUpdates) return;
    U().update = "busy"; refreshPage();
    try { U().update = await P.checkForUpdates(); } catch (e) { U().update = { error: (e && e.message) || String(e) }; }
    refreshPage();
  };
  /** The Settings page: the category list and the open category's sections (SETTINGS_SECTIONS filed under it by SETTINGS_CATEGORY_OF). */
  function settingsPage() {
    const cat = routeCat(); const shown = cat || "general";
    const label = c => L("settings.cat." + c);
    const nav = SETTINGS_CATS.map(([c, icon]) => `<button type="button" class="nav ${cat ? (c === cat ? "on" : "") : (c === "general" ? "on desk-on" : "")}" data-act="nav" data-route="settings/${c}" ${c === shown ? 'aria-current="page"' : ""}>${ic(icon)}<span class="t">${esc(label(c))}</span></button>`).join("");
    const secs = settingsSections(shown);
    return `<div class="st-page ${cat ? "has-cat" : ""}"><nav class="st-cats" aria-label="${esc(L("settings.cats"))}">${nav}</nav>
      <div class="st-pane" data-cat="${shown}" ${shown === "sync" ? 'data-flm="settings"' : ""}><button type="button" class="btn sm st-back" data-act="nav" data-route="settings">${ic("back")}${esc(L("settings.allSettings"))}</button><h2>${esc(label(shown))}</h2>${secs || `<p class="muted">${esc(L("settings.empty"))}</p>`}</div></div>`;
  }
  BODY.settings = () => settingsPage();
  function openSettings() { if (isSettingsRoute()) renderBody(); else go("settings"); }
  const refreshPage = () => { if (isSettingsRoute()) renderBody(); };
  ACT.settings = () => { U().confirm = null; go("settings"); };
  /* Async redraws of Settings wait while a field is being typed into, a choice in a form is not submitted yet, or a file
     picker is open (CONTRACT.md section 5, window.refreshSettings). */
  let typedIn = null, picked = null, picking = null, heldOn = "";
  const pickable = t => t && t.closest && t.closest("#viewBody") && (t.tagName === "SELECT" || /^(checkbox|radio|file)$/.test(t.type));
  const onCap = (n, f) => document.addEventListener(n, f, true);
  onCap("input", e => { const t = e.target; typedIn = t && t.closest && t.closest("#viewBody") ? t : null; });
  onCap("change", e => { const t = e.target; typedIn = null; if (t === picking) picking = null; if (pickable(t) && !t.dataset.actChange && t.closest("form[data-form]")) { picked = t.closest("form"); heldOn = S.route; } });
  ["submit", "reset"].forEach(n => onCap(n, e => { if (n === "submit") typedIn = null; if (e.target === picked) picked = null; }));
  onCap("click", e => { const t = e.target; if (pickable(t) && t.type === "file") { picking = t; heldOn = S.route; } });
  onCap("cancel", e => { if (e.target === picking) picking = null; });
  /** Whether the user is still typing into a Settings field (input since its last change, focus in it or its form): refreshSettings waits then. */
  const midEdit = () => { const ae = document.activeElement; return !!(typedIn && ae && typedIn.isConnected && (ae === typedIn || (ae.form && ae.form === typedIn.form)) && typingIn($("#viewBody"))); };
  const byUser = () => { const e = window.event; return !!(e && /^(click|dbl|submit|reset|input|change|key|pointer|mouse|touch|drop|paste|cut|hash|pop)/.test(e.type)); }; // not a script's load
  const held = () => !byUser() && isSettingsRoute() && S.route === heldOn && ((picked && picked.isConnected) || (picking && picking.isConnected));
  Hooks.on("body:guard", () => { if (!held()) return; bodyDeferred = true; return false; });
  window.refreshSettings = () => {
    if (renderOff) return;
    if (window.event == null && isSettingsRoute() && midEdit()) { bodyDeferred = true; return; }
    refreshPage();
  };
  window.openSettingsAt = id => { U().confirm = null; go("settings/" + catOf(id)); setTimeout(() => { const el = $(`#viewBody [data-sec="${id}"]`); if (el) el.scrollIntoView({ block: "start" }); }, 30); };
  DO["set"] = (el) => {
    const k = el.dataset.k, ty = el.dataset.type; let v;
    if (ty === "bool") v = el.checked;
    else if (ty === "num") { v = Number(el.value); if (!Number.isFinite(v) || el.value === "") v = Number(el.dataset.min || 0) || getK(k, 0); if (el.dataset.min) v = Math.max(+el.dataset.min, v); if (el.dataset.max) v = Math.min(+el.dataset.max, v); }
    else if (ty === "numnull") v = el.value === "" ? null : Number(el.value);
    else if (ty === "strnull") v = el.value || null;
    else v = el.value;
    // Mindwtr: turning on (or shortening) archive retention asks first, listing what would be deleted (js/io/recovery-snapshots.js).
    if (k === "archiveRetentionDays" && typeof confirmRetention === "function" && confirmRetention(v)) { refreshPage(); return; }
    setK(k, v);
    if (k === "quickAddMode") S.settings.quickAddModeChosen = true; // an explicit choice is never migrated (core.js migrateQuickAddMode)
    if (k === "trashDays") S.settings.trashDaysSet = true; // an explicit choice is never migrated to a new default
    if (k === "pomo.custom.work" || k === "pomo.custom.brk") { const p = S.settings.pomo; if (p.preset === "custom") { p.work = p.custom.work; p.brk = p.custom.brk; } }
    saveSettings();
    if (/^(autoArchiveDays|trashDays|archiveRetentionDays)$/.test(k) && typeof sweep === "function") sweep();
    headKey = null;
    refreshPage();
  };
  DO["set-btn"] = (el) => { setK(el.dataset.k, el.dataset.v); saveSettings(); refreshPage(); };
  DO["pomo"] = (el) => {
    const v = el.dataset.v; const p = Object.assign({ enabled: true, work: 25, brk: 5, custom: { work: 45, brk: 10 } }, S.settings.pomo || {});
    p.preset = v;
    if (v === "custom") { p.work = (p.custom || {}).work || 45; p.brk = (p.custom || {}).brk || 10; } else { const [w, r] = v.split("/").map(Number); p.work = w; p.brk = r; }
    S.settings.pomo = p; saveSettings(); refreshPage();
  };
  DO["gcal-sync"] = (el) => { if (typeof gcalSyncAll === "function") gcalSyncAll(el); };

  /* ---------- data: export / restore ---------- */
  const spx = d => (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(d) : d); // shared spaces only when chosen (js/spaces/spaces.js)
  const exportObj = () => { const d = spx(allWorkspacesData()); return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; }; // every workspace (js/projects/workspaces.js)
  /** Save an export: claude.ai's downloads capability, else (outside claude.ai: browser, PWA, apps, file://) a download link
   *  (saveDownload), else a box to copy the text from. A failed claude.ai save toasts; a failed link opens the copy box. */
  function deliver(filename, data, type) {
    const cap = !!(CAP.downloads && CAP.downloads.save);
    if (cap || !(window.claude && window.claude.use)) return void saveDownload(filename, data, type).then(ok => (ok ? toast(I7("t.Saved", "Saved {filename}", { filename })) : cap ? toast("The file wasn't saved.") : copyBox(filename, data)));
    copyBox(filename, data);
  }
  /** The copy box: the export's text to select and save by hand, where nothing can download. */
  function copyBox(filename, data) {
    mShow("export", `<h2>${esc(I7s("Copy your export"))}</h2><p class="sub">${esc(I7s("Downloads aren't available on this page, so copy the text below and save it as"))} <span class="mono">${esc(filename)}</span>.</p>
      <textarea class="ctl mono" id="flExportText" readonly style="min-height:220px;font-size:12px">${esc(data)}</textarea>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">Close</button>${b("copy-export", "Copy text", { cls: "primary", icon: "copy" })}</div>`);
  }
  DO["copy-export"] = () => {
    const ta = $("#flExportText"); if (!ta) return;
    const fallback = () => { ta.focus(); ta.select(); toast("Text selected. Press Ctrl+C (or Cmd+C) to copy."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => toast("Copied"), fallback); else fallback();
  };
  DO["export-json"] = () => deliver(`trellis-backup-${T0()}.json`, JSON.stringify(exportObj(), null, 2), "application/json");
  DO["export-mwcsv"] = async () => {
    await Lazy.use("importers"); // Importers (js/io/importers.js)
    const d = spx(allWorkspacesData()); // every workspace
    const csv = Importers.toMindwtrCSV({ tasks: d.tasks.filter(t => !t.deletedAt), projects: d.projects.filter(p => !p.deletedAt), areas: d.areas || [] });
    deliver(`trellis-mindwtr-${T0()}.csv`, csv, "text/csv");
  };
  const FL = { snapshot: null, restore: null, plan: null, lastImport: null, csv: null };
  function replaceState(tasks, projects, settings) { return Store.withOrigin("restore", () => replaceStateNow(tasks, projects, settings)); } // js/core/store.js origin
  /** Replace all data with a backup's tasks, projects and settings (other workspaces' records kept): records the backup lacks are deleted, then everything is saved, migrated and drawn. */
  function replaceStateNow(tasks, projects, settings) {
    tasks = keepOtherWorkspaces("tasks", tasks); projects = keepOtherWorkspaces("projects", projects); settings = keepOtherWorkspaces("settings", settings);
    ownRecords(S.tasks).forEach(t => { if (!tasks[t.id]) persistTask(t, true); }); // every workspace: a full backup replaces them all
    ownRecords(S.projects).forEach(p => { if (!projects[p.id]) persistProject(p, true); });
    Store.replaceAll({ tasks, projects, settings });
    Object.values(tasks).forEach(t => persistTask(t)); Object.values(projects).forEach(p => persistProject(p));
    if (typeof migrateIfNeeded === "function") migrateIfNeeded();
    persistSettings(); headKey = null; scheduleRender();
  }
  const byId = list => { const o = {}; (list || []).forEach(x => { o[x.id] = x; }); return o; };
  /* A restore must win over deletes made elsewhere: a task or page purged on another device after the backup leaves a
     sync tombstone newer than the backup's copy, which would delete the restored record again at the next sync. Restored
     records get a fresh updatedAt (so they are the newest operation everywhere) and this device forgets its own
     tombstones for them. */
  function freshen(...maps) {
    const now = Date.now(); const ids = [];
    maps.forEach(m => Object.keys(m || {}).forEach(id => { const r = m[id]; if (r && typeof r === "object") { r.updatedAt = Math.max(now, Number(r.updatedAt) || 0); ids.push(id); } }));
    const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null; const tb = TS && TS.meta.get("tombstones", null);
    if (tb && ids.some(id => id in tb)) { const o = Object.assign({}, tb); ids.forEach(id => { delete o[id]; }); TS.meta.set("tombstones", o); }
  }
  DO["restore-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    await Lazy.use("importers");
    const r = Importers.backup(text);
    if (!r.ok) { mShow("restore", `<h2>${esc(I7s("Can't restore this file"))}</h2><p class="fl-err">${esc(r.error)}</p><p class="sub">${esc(I7s("Your data hasn't changed."))}</p><div class="row-btns">${b("back-settings", "Back to settings")}</div>`); return; }
    FL.restore = r.data; const s = r.summary;
    mShow("restore", `<h2>Restore from backup</h2><p class="sub">${esc(f.name)}${s.exportedAt ? ` · exported ${esc(String(s.exportedAt).slice(0, 10))}` : ""}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${s.tasks}</b><span>tasks (${s.doneTasks} done)</span></div><div class="fl-kpi"><b>${s.projects}</b><span>projects</span></div><div class="fl-kpi"><b>${s.areas}</b><span>areas</span></div><div class="fl-kpi" data-w11x="pages"><b>${s.pages || 0}</b><span>${esc(typeof LX === "function" ? LX("w11x.restorePages", "pages") : "pages")}</span></div><div class="fl-kpi" data-w11x="notes"><b>${s.notes || 0}</b><span>${esc(typeof LX === "function" ? LX("w11x.restoreNotes", "notes") : "notes")}</span></div></div>
      ${r.warnings.length ? `<div class="fl-warn">Check before you continue<ul>${r.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
      <p class="sub" style="margin-top:12px"><b>Replace</b> swaps everything on this page for the backup. <b>Merge</b> adds what's missing and keeps the newer copy of anything in both. Either way you can undo right after.</p>
      <div class="row-btns">${b("back-settings", "Cancel")}${b("restore-merge", "Merge")}${b("restore-replace", "Replace my data", { cls: "primary" })}</div>`);
  };
  DO["back-settings"] = () => { closeModal(); if (!isSettingsRoute()) go("settings/data"); };
  /** After a restore: a toast with Undo and a dialog that offers Undo restore. */
  function afterRestore(msg) {
    toast(msg, () => DO["restore-undo"]());
    mShow("restore", `<h2>${esc(msg)}</h2><p class="sub">${esc(I7s("Not what you expected? Undo puts your previous data back."))}</p><div class="row-btns">${b("restore-undo", "Undo restore", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`);
  }
  DO["restore-replace"] = () => {
    const d = FL.restore; if (!d) return;
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (replace)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    const settings = Object.assign(defaultSettings(), d.settings || clone(S.settings));
    if (Array.isArray(d.areas)) settings.areas = d.areas.filter(a => !a.deletedAt);
    // Document pages (js/notes/pages-store.js) live in S.pages; backups carry them as settings.pages. Replace must put the
    // backup's pages back exactly — the one-time migration would keep newer local copies and skip purged pages.
    const bPages = settings.pages && typeof settings.pages === "object" && window.W9P && W9P.replacePages ? clone(settings.pages) : null;
    if (bPages) settings.pages = {};
    const rTasks = byId(clone(d.tasks)), rProjects = byId(clone(d.projects || []));
    freshen(rTasks, rProjects, bPages);
    replaceState(rTasks, rProjects, settings);
    if (bPages) W9P.replacePages(bPages);
    afterRestore(`Restored ${plural(d.tasks.filter(t => !t.deletedAt).length, "task")} from the backup`);
  };
  DO["restore-merge"] = () => {
    const d = FL.restore; if (!d) return;
    if (typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before restore (merge)"));
    FL.snapshot = clone(Store.snapshot()); // every workspace (js/core/store.js)
    const r = Importers.mergeBackupWithStats(clone(exportObj()), clone(Object.assign({}, d, { settings: undefined })));
    const settings = clone(S.settings); if (Array.isArray(r.data.areas)) settings.areas = r.data.areas;
    replaceState(byId(r.data.tasks), byId(r.data.projects || []), settings);
    // Document pages (slip-box notes included) travel as settings.pages (S.pages since wave 9): merged page by page, newer copy wins
    const bp = d.settings && d.settings.pages && typeof d.settings.pages === "object" && !Array.isArray(d.settings.pages) ? d.settings.pages : Array.isArray(d.pages) ? byId(d.pages) : null;
    const ps = bp && window.W9P && W9P.mergePages ? W9P.mergePages(clone(bp)) : { added: 0, updated: 0 };
    afterRestore(`Merged: ${r.stats.added + ps.added} added, ${r.stats.updated + ps.updated} updated`);
  };
  DO["restore-undo"] = () => {
    const s = FL.snapshot; if (!s) return;
    FL.snapshot = null;
    freshen(s.tasks, s.projects, s.pages); // records the restore removed left tombstones; the undone state must win over them at the next sync
    replaceState(s.tasks, s.projects, s.settings);
    if (s.pages && window.W9P && W9P.replacePages) W9P.replacePages(s.pages); // undo puts document pages back too
    toast("Your previous data is back."); if (modalKind() === "restore") closeModal();
  };

  /* ---------- imports ---------- */
  // ZIP backups (Todoist, TickTick, DGT GTD) are unpacked in the browser (js/io/zip.js); each CSV/JSON entry becomes a file.
  const readFiles = async el => {
    const fs = [...(el.files || [])]; const out = []; el.value = "";
    for (const f of fs) {
      if (/\.zip$/i.test(f.name) && typeof Zip !== "undefined") { try { const inner = await Zip.textFiles(f); out.push(...(inner.length ? inner : [{ name: f.name, text: "", zipError: I7s("That ZIP file has no CSV or JSON files inside.") }])); } catch (e) { out.push({ name: f.name, text: "", zipError: String((e && e.message) || e) }); } }
      else out.push({ name: f.name, text: /\.zip$/i.test(f.name) ? "" : await f.text() });
    }
    if (out.length && typeof recoverySnapshot === "function") recoverySnapshot(I7s("Before import"));
    return out;
  };
  const zipErr = files => (files.find(f => f.zipError) || {}).zipError;
  const pickFile = (files, re) => files.find(f => re.test(f.name) && !f.zipError) || files[0];
  DO["imp-todoist"] = async (el) => {
    const files = await readFiles(el); if (!files.length) return;
    const zerr = zipErr(files); const ok = files.filter(f => !f.zipError);
    if (!ok.length && zerr) return planError("Todoist", zerr);
    await Lazy.use("importers");
    const plan = Importers.todoist(ok, { now: new Date() });
    if (zerr) plan.warnings.unshift(zerr);
    showPlan(plan, "Todoist");
  };
  DO["imp-ticktick"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.csv$/i); if (!f) return;
    if (f.zipError) return planError("TickTick", f.zipError);
    await Lazy.use("importers");
    const plan = Importers.ticktick(f.text, { now: new Date() });
    if (plan.error) return planError("TickTick", plan.error);
    showPlan(plan, "TickTick");
  };
  DO["imp-mindwtr"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    const existingIds = new Set(), existingFingerprints = new Set();
    allWorkspacesData().tasks.forEach(t => { if (!t.importId) return; /* dedupe across every workspace */ (t.importIdKind === "fingerprint" ? existingFingerprints : existingIds).add(t.importId); });
    await Lazy.use("importers");
    const plan = Importers.mindwtrCSV(f.text, { existingIds, existingFingerprints, fileName: f.name });
    if (plan.error) return planError("Mindwtr CSV", plan.error);
    showPlan(plan, "Mindwtr CSV");
  };
  DO["imp-dgt"] = async (el) => {
    const f = pickFile(await readFiles(el), /\.json$/i); if (!f) return;
    if (f.zipError) return planError("DGT GTD", f.zipError);
    const existingIds = new Set(allWorkspacesData().tasks.filter(t => t.importIdKind === "dgt" && t.importId).map(t => t.importId));
    await Lazy.use("importers");
    const plan = Importers.dgtGTD(f.text, { existingIds });
    if (plan.error) return planError("DGT GTD", plan.error);
    showPlan(plan, "DGT GTD");
  };
  /** Show why an import can't run (nothing imported). */
  function planError(src, msg) { mShow("import", `<h2>Can't import from ${esc(src)}</h2><p class="fl-err">${esc(msg)}</p><p class="sub">Nothing was imported.</p><div class="row-btns">${b("back-settings", "Back to settings")}</div>`, { wide: true }); }
  /** Show an import plan for review: counts, a sample of tasks with their projects, warnings, and Import / Cancel. */
  function showPlan(plan, src) {
    FL.plan = { plan, src };
    const c = plan.counts || {};
    const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sample = (plan.tasks || []).slice(0, 10);
    mShow("import", `<h2>Import from ${esc(src)}</h2><p class="sub">${esc(I7s("Check the preview. Nothing is added until you confirm."))}</p>
      <div class="fl-kpis"><div class="fl-kpi"><b>${c.tasks || 0}</b><span>tasks</span></div><div class="fl-kpi"><b>${c.projects || 0}</b><span>projects</span></div>${c.sections ? `<div class="fl-kpi"><b>${c.sections}</b><span>sections</span></div>` : ""}${c.areas ? `<div class="fl-kpi"><b>${c.areas}</b><span>areas</span></div>` : ""}${c.steps ? `<div class="fl-kpi"><b>${c.steps}</b><span>checklist items</span></div>` : ""}</div>
      ${(plan.warnings || []).length ? `<div class="fl-warn">${plural(plan.warnings.length, "warning")}<ul>${plan.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
      ${sample.length ? `<div class="fl-scroll" style="margin-top:12px"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Status</th><th>Due</th><th>Tags</th></tr></thead><tbody>${sample.map(t => `<tr><td>${esc(t.title)}</td><td>${esc(pname[t.projectKey] || "")}</td><td>${esc(STATUS[t.status] || t.status)}</td><td>${esc(t.due || "")}</td><td>${esc((t.tags || []).join(", "))}</td></tr>`).join("")}</tbody></table></div>${(plan.tasks || []).length > sample.length ? `<p class="muted" style="font-size:12px">and ${plan.tasks.length - sample.length} more</p>` : ""}` : `<p class="muted">${esc(I7s("No tasks found to import."))}</p>`}
      <div class="row-btns">${b("back-settings", "Cancel")}${b("imp-apply", `Import ${plural(c.tasks || 0, "task")}`, { cls: "primary", disabled: !(c.tasks || 0) })}</div>`, { wide: true });
  }
  /** Turn an importer plan into real projects/tasks. Returns created ids for undo. */
  function applyPlan(plan) {
    const made = { tasks: [], projects: [], areas: [] };
    const areaId = {}, projId = {}, secId = {}, taskId = {};
    S.settings.areas = S.settings.areas || [];
    (plan.areas || []).forEach(a => {
      let ex = visibleAreas().find(x => x.name.toLowerCase() === String(a.name).toLowerCase());
      if (!ex) { ex = { id: newId(), name: a.name, color: PALETTE[visibleAreas().length % PALETTE.length] }; S.settings.areas.push(ex); made.areas.push(ex.id); }
      areaId[a.key] = ex.id;
    });
    if (made.areas.length) saveSettings();
    const names = new Set(Object.values(S.projects).filter(p => !p.deletedAt).map(p => p.name.toLowerCase()));
    (plan.projects || []).forEach(pr => {
      let name = pr.name || "Imported";
      if (names.has(name.toLowerCase())) name += " (Imported)";
      names.add(name.toLowerCase());
      const sections = (pr.sections || []).map(s => { const id = newId(); secId[s.key] = id; return { id, title: s.title, flow: "parallel" }; });
      const p = createProject({ name, areaId: areaId[pr.areaKey] || null, sections, status: ["active", "someday", "waiting", "archived"].includes(pr.status) ? pr.status : "active" });
      projId[pr.key] = p.id; made.projects.push(p.id);
    });
    const batch = newId();
    (plan.tasks || []).forEach(pt => {
      const f = clone(pt);
      ["key", "projectKey", "sectionKey", "areaKey", "parentKey"].forEach(k => delete f[k]);
      f.projectId = projId[pt.projectKey] || null;
      f.sectionId = secId[pt.sectionKey] || null;
      f.areaId = f.projectId ? null : (areaId[pt.areaKey] || null);
      f.steps = (pt.steps || []).map(s => ({ id: newId(), text: s.text, done: !!s.done }));
      f.reminders = (pt.reminders || []).map(r => Object.assign({}, r, { id: newId() }));
      f.contexts = uniq((pt.contexts || []).map(ensureContext));
      f.tags = uniq((pt.tags || []).map(ensureTag));
      if (f.assignee) f.assignee = ensurePerson(f.assignee);
      ["createdAt", "completedAt", "archivedAt", "order"].forEach(k => { if (f[k] == null) delete f[k]; });
      if (!f.status) f.status = "inbox";
      f.importBatch = batch;
      const t = createTask(f);
      taskId[pt.key] = t.id; made.tasks.push(t.id);
    });
    (plan.tasks || []).forEach(pt => { if (pt.parentKey && taskId[pt.parentKey] && taskId[pt.key]) relateTasks(taskId[pt.parentKey], taskId[pt.key], "subtask"); });
    return made;
  }
  /** Undo an import: delete the tasks, projects and areas it made. */
  function undoImport(made) {
    if (!made) return;
    made.tasks.forEach(id => { if (S.tasks[id]) purgeTask(id); });
    made.projects.forEach(id => { const p = S.projects[id]; if (p) { delete S.projects[id]; persistProject(p, true); } });
    if (made.areas.length) { S.settings.areas = (S.settings.areas || []).filter(a => !made.areas.includes(a.id) || Object.values(S.projects).some(p => p.areaId === a.id)); saveSettings(); }
    scheduleRender();
  }
  DO["imp-apply"] = () => {
    if (!FL.plan) return;
    const { plan, src } = FL.plan; FL.plan = null;
    const made = applyPlan(plan); FL.lastImport = made;
    const msg = `Imported ${plural(made.tasks.length, "task")}${made.projects.length ? ` into ${plural(made.projects.length, "project")}` : ""} from ${src}`;
    toast(msg, () => { undoImport(made); if (FL.lastImport === made) FL.lastImport = null; });
    mShow("import", `<h2>${esc(msg)}</h2><p class="sub">Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again.</p>
      <div class="row-btns">${b("imp-undo", "Undo import", { icon: "history" })}<button type="button" class="btn primary" data-act="close-modal">Done</button></div>`, { wide: true });
  };
  DO["imp-undo"] = () => { const m = FL.lastImport; FL.lastImport = null; undoImport(m); toast("Import undone"); closeModal(); };

  /* --- generic CSV wizard --- */
  const CSV_FIELDS = [["ignore", I7s("Ignore")], ["title", "Title"], ["description", "Description"], ["due", "Due date"], ["start", "Start date"], ["end", I7s("End date")], ["priority", "Priority"], ["labels", I7s("Labels / tags")], ["project", "Project"], ["reminder", "Reminder"], ["assignee", LX("plx.assignee", "Assignee")], ["done", LX("plx.doneOrCompleted", "Done / completed date")]];
  DO["imp-generic"] = async (el) => {
    const [f] = await readFiles(el); if (!f) return;
    await Lazy.use("importers");
    const det = Importers.csvDetect(f.text);
    if (!det.headers.length) return planError("CSV", I7s("The file is empty."));
    FL.csv = { det, name: f.name, map: Object.assign({}, det.suggestedMap), skip: 0, fmt: det.dateFormat };
    renderCsv();
  };
  /** The import plan of the CSV being mapped (column map, date format, rows after the skipped ones). */
  function csvPlan() { const c = FL.csv; const rows = c.det.allRows.slice(c.skip); return Importers.csvBuild(rows, { map: c.map, dateFormat: c.fmt, hasHeader: true, now: new Date() }); }
  /** Draw the CSV import mapper: a field select per column with a sample value, the date format, rows to skip, and the plan's preview. */
  function renderCsv() {
    const c = FL.csv; const rows = c.det.allRows.slice(c.skip); const head = rows[0] || [];
    const plan = csvPlan(); const pname = {}; (plan.projects || []).forEach(p => { pname[p.key] = p.name; });
    const sampleVal = i => { const r = rows.slice(1).find(x => String(x[i] || "").trim()); return r ? String(r[i]).trim() : ""; };
    mShow("csv", `<h2>${esc(I7s("Import a CSV file"))}</h2><p class="sub">${esc(c.name)} · ${plural(Math.max(0, rows.length - 1), "row")}. Match each column to a task field.</p>
      <div class="fl-scroll"><table class="fl-table"><thead><tr><th>${esc(I7s("Column"))}</th><th>${esc(I7s("Example"))}</th><th>Field</th></tr></thead><tbody>${head.map((h, i) => `<tr><td>${esc(h || `Column ${i + 1}`)}</td><td>${esc(sampleVal(i))}</td><td><select class="ctl" data-act-change="fl-change" data-do="csv-map" data-i="${i}">${CSV_FIELDS.map(([v, l]) => `<option value="${v}" ${(c.map[i] || "ignore") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>
      <div class="fl-grid" style="margin-top:12px"><label>${esc(I7s("Skip rows before the header"))}<input class="ctl" type="number" min="0" max="50" value="${c.skip}" data-act-change="fl-change" data-do="csv-skip"></label>
      <label>${esc(I7s("Date order"))}<select class="ctl" data-act-change="fl-change" data-do="csv-fmt">${[["YMD", "Year-Month-Day"], ["DMY", "Day/Month/Year"], ["MDY", "Month/Day/Year"]].map(([v, l]) => `<option value="${v}" ${c.fmt === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <h3 class="fl-h">Preview</h3>
      ${plan.error ? `<p class="fl-err">${esc(plan.error)}</p>` : `<div class="fl-scroll"><table class="fl-table"><thead><tr><th>Title</th><th>Project</th><th>Due</th><th>Start</th><th>Priority</th><th>Tags</th><th>${esc(LX("plx.assignee", "Assignee"))}</th><th>Done</th></tr></thead><tbody>${plan.tasks.slice(0, 10).map(t => `<tr><td>${esc(t.title)}</td><td>${esc(pname[t.projectKey] || "")}</td><td>${esc(t.due || "")}</td><td>${esc(t.start || "")}</td><td>${t.priority || ""}</td><td>${esc((t.tags || []).join(", "))}</td><td>${esc(t.assignee || "")}</td><td>${t.status === "done" ? "✓" : ""}</td></tr>`).join("")}</tbody></table></div>
      ${plan.warnings.length ? `<div class="fl-warn" style="margin-top:10px"><ul>${plan.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}`}
      <div class="row-btns">${b("back-settings", "Cancel")}${b("csv-next", "Continue", { cls: "primary", disabled: !!plan.error })}</div>`, { wide: true, keepScroll: true });
  }
  DO["csv-map"] = (el) => { FL.csv.map[el.dataset.i] = el.value; renderCsv(); };
  DO["csv-skip"] = (el) => { FL.csv.skip = Math.max(0, Math.min(50, +el.value || 0)); renderCsv(); };
  DO["csv-fmt"] = (el) => { FL.csv.fmt = el.value; renderCsv(); };
  DO["csv-next"] = () => { const plan = csvPlan(); if (plan.error) return; showPlan(plan, "CSV"); };

  /* ---------- 8. PEOPLE ---------- */
  ROUTES.push(route => route === "people" ? { kind: "people", title: "People", sub: "Reusable names for delegated and person-centred work.", noQuickAdd: true }
    : route === "contexts" ? { kind: "contexts", title: "Contexts & Tags", sub: "Rename, merge, colour or remove them everywhere at once.", noQuickAdd: true } : null);
  const sameName = (a, c) => String(a || "").toLowerCase() === String(c || "").toLowerCase();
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
  DO["search"] = (el) => { const v = el.dataset.v || ""; openSearch(v[0] === "#" && v.length > 1 ? opQ("tag:", v.slice(1)) : v[0] === "@" && v.length > 1 ? opQ("context:", v.slice(1)) : v); };
  DO["person-add"] = (form) => { const n = fv(form, "name").value.trim(); if (!n) return; if ((S.settings.people || []).some(p => sameName(p.name, n))) { toast(I7("t.isalreadyinyourlist", "{name} is already in your list.", { name: n })); return; } ensurePerson(n); fv(form, "name").value = ""; fv(form, "name").blur(); renderBody(); };
  DO["person-edit"] = (el) => { U().peopleEdit = el.dataset.id; renderBody(); };
  DO["person-cancel"] = () => { U().peopleEdit = null; renderBody(); };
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
  DO["person-del"] = (el) => {
    const u = U(); const id = el.dataset.id;
    if (u.confirm !== "person-" + id) { u.confirm = "person-" + id; renderBody(); return; }
    u.confirm = null;
    const p = (S.settings.people || []).find(x => x.id === id); if (!p) return;
    liveTasks().forEach(t => { if (sameName(t.assignee, p.name)) updateTask(t.id, { assignee: "" }); });
    S.settings.people = S.settings.people.filter(x => x.id !== id); saveSettings();
    toast(I7("t.RemovedTheirtasksarekept", "Removed {name}. Their tasks are kept.", { name: p.name }));
  };

  /* ---------- 9. CONTEXTS & TAGS ---------- */
  const under = (c, root) => c === root || c.startsWith(root + "/");
  const remap = (c, from, to) => c === from ? to : c.startsWith(from + "/") ? to + c.slice(from.length) : c;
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
      return `<div class="fl-node"><input type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(col || "") ? col : "#6B7A72")}" data-act-change="fl-change" data-do="tag-color" data-v="${esc(tg)}" aria-label="${esc(I7("colourForTag", "Colour for #{tag}", { tag: tg }))}"><button type="button" class="nm" data-act="fl" data-do="search" data-v="#${esc(tg)}" style="color:${esc(tagColor(tg))}">#${esc(tg)}</button><span class="n">${n}</span><span class="sp"></span>${b("tag-edit", "Rename", { cls: "sm", v: tg })}${conf ? b("tag-del", "Confirm delete", { cls: "sm danger", v: tg }) : b("tag-del", "Delete", { cls: "sm", v: tg })}</div>`;
    }).join("") : `<p class="muted">No tags yet.</p>`;
    return h + `</div>`;
  };
  bodyLayers("contexts");
  const cleanName = (s, sym) => String(s || "").trim().toLowerCase().replace(sym, "").replace(/\s+/g, "-").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
  function blurRender() { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody(); }
  DO["ctx-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^@/); if (!n) return; ensureContext(n); fv(form, "name").value = ""; blurRender(); };
  DO["ctx-edit"] = (el) => { U().ctxEdit = el.dataset.v; renderBody(); const i = $("form[data-do='ctx-rename'] input"); if (i) i.focus(); };
  DO["ctx-cancel"] = () => { U().ctxEdit = null; blurRender(); };
  DO["ctx-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^@/);
    U().ctxEdit = null;
    if (!to || to === from) { blurRender(); return; }
    let n = 0;
    liveTasks().forEach(t => { if ((t.contexts || []).some(c => under(c, from))) { updateTask(t.id, { contexts: uniq(t.contexts.map(c => remap(c, from, to))) }); n++; } });
    S.settings.contexts = uniq((S.settings.contexts || []).map(c => remap(c, from, to)));
    saveSettings(); toast(`Renamed @${from} to @${to}${n ? ` on ${plural(n, "task")}` : ""}`); blurRender();
  };
  DO["ctx-del"] = (el) => {
    const c = el.dataset.v; const u = U();
    if (u.confirm !== "ctx-" + c) { u.confirm = "ctx-" + c; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.contexts || []).some(x => under(x, c))) updateTask(t.id, { contexts: t.contexts.filter(x => !under(x, c)) }); });
    S.settings.contexts = (S.settings.contexts || []).filter(x => !under(x, c)); saveSettings();
    toast(I7("t.RemovedCtx", "Removed @{c}", { c: c }));
  };
  DO["tag-add"] = (form) => { const n = cleanName(fv(form, "name").value, /^[#+*]/); if (!n || (globalThis.TW2 && TW2.refuseTag && TW2.refuseTag(n))) return; ensureTag(n); fv(form, "name").value = ""; blurRender(); };
  DO["tag-edit"] = (el) => { U().tagEdit = el.dataset.v; renderBody(); const i = $("form[data-do='tag-rename'] input"); if (i) i.focus(); };
  DO["tag-cancel"] = () => { U().tagEdit = null; blurRender(); };
  DO["tag-rename"] = (form) => {
    const from = form.dataset.v, to = cleanName(fv(form, "name").value, /^[#+*]/);
    U().tagEdit = null;
    if (!to || to === from) { blurRender(); return; }
    liveTasks().forEach(t => { if ((t.tags || []).includes(from)) updateTask(t.id, { tags: uniq(t.tags.map(x => x === from ? to : x)) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); if (tc[from] && !tc[to]) tc[to] = tc[from]; delete tc[from]; S.settings.tagColors = tc;
    saveSettings(); toast(I7("t.Renamedto", "Renamed #{from} to #{to}", { from: from, to: to })); blurRender();
  };
  DO["tag-del"] = (el) => {
    const tg = el.dataset.v; const u = U();
    if (u.confirm !== "tag-" + tg) { u.confirm = "tag-" + tg; renderBody(); return; }
    u.confirm = null;
    liveTasks().forEach(t => { if ((t.tags || []).includes(tg)) updateTask(t.id, { tags: t.tags.filter(x => x !== tg) }); });
    const tc = Object.assign({}, S.settings.tagColors || {}); delete tc[tg]; S.settings.tagColors = tc; saveSettings();
    toast(I7("t.RemovedTag", "Removed #{tg}", { tg: tg }));
  };
  DO["tag-color"] = (el) => { S.settings.tagColors = Object.assign({}, S.settings.tagColors || {}, { [el.dataset.v]: el.value }); saveSettings(); };

  /* ---------- 10. EXAMPLES ---------- */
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
    if (typeof activeReminderTimes === "function") { const now = nowStr(); liveTasks().filter(t => (t.tags || []).includes("example")).forEach(t => { const past = activeReminderTimes(t).filter(x => x.at <= now); if (!past.length) return; t.firedKeys = Object.assign({}, t.firedKeys); past.forEach(x => { t.firedKeys[`${x.key}@${x.at}`] = true; }); saveTask(t); }); }
    toast("Example tasks loaded. They're tagged #example.");
    refreshPage();
  }
  ACT.examples = () => loadExamples();
  DO["load-examples"] = () => loadExamples();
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
  /* The internals the Lazy group files (js/review/clarify.js, review-wizard.js) share. */
  return Object.assign(F, { DO, T0, U, aiErr, b, liveTasks, mShow, plural, rvCtxSw, startClarify, steps, uniq });
})();
