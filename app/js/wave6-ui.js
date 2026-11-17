/* Trellis wave-6 UI fixes from the round-4 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (Todoist, Microsoft To Do, TickTick, Things 3, OmniFocus, Super Productivity, Mindwtr
 * docs); no code copied from Mindwtr or Vikunja (AGPL). Test ids W6U-xx (test/wave6-ui.smoke.js).
 *   1. Markdown in task names (Todoist): **bold**, *italic*, `code`, ~~strike~~ and [links](https://…) render in rows;
 *      the editor keeps the raw text. Links open in a new tab without opening the task.
 *   2. Reorder checklist steps (Microsoft To Do): drag a step (or its grip) onto another; grip + ↑/↓ or Alt+↑/↓ in a step.
 *   3. Project pickers (Mindwtr): active projects first, Someday / Waiting projects under their own heading.
 *   4. Sandbox samples (Mindwtr A18): localised titles and checklists (hook window.W6U_SB_FILL, js/wave5-big.js).
 *   5. Calendar (TickTick): public holidays from the holiday rules (js/org-extra.js) and optional Chinese lunar dates.
 *   6. Summary (TickTick) is a Smart list (shown by default; Settings → Appearance → Sidebar lists).
 *   7. Sidebar drag (Things): dropping a project on the top or bottom edge of another reorders it; the middle (or holding
 *      Alt) nests it as a sub-project. The drop line / outline says which.
 *   8. Insert a heading from the keyboard (Things Cmd+Shift+N, which browsers reserve): Alt+Shift+N in every preset.
 *   9. OmniFocus: a due-soon window for the app badge of its own; Quick Open (Ctrl/Cmd+O) jumps to projects, tags and
 *      perspectives only (the command palette stays on Ctrl/Cmd+K).
 *  10. Break reminder pictures (Super Productivity): bundled SVG illustrations, or your own pictures from this device.
 *  11. Notes preview: pipe tables and attachment images render (safe HTML built here, after the existing sanitiser).
 *  12. 400 px quick-add bar: the destination picker moves to the second line so the input keeps its width. */
"use strict";
const Wave6UI = (() => {
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w6u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.W6U = { test: {} };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const wrapGlobal = (name, mk) => { if (typeof window[name] !== "function") return false; const o = window[name]; const f = mk(o); try { window[name] = f; } catch (e) { return false; } return true; };

  /* ======================================================================
     1. MARKDOWN IN TASK NAMES (Todoist #145)
     ====================================================================== */
  const MD_HINT = /\*\*?[^*\s]|__[^_]|(^|[\s(])_[^_\s]|`[^`]+`|~~[^~]|\[[^\]]+\]\((?:https?:|mailto:)/;
  /** Inline Markdown → safe HTML (mdInline escapes first). Links get their own action so a click doesn't open the task. */
  function titleHTML(title) {
    const s = String(title || "");
    if (!MD_HINT.test(s) || typeof mdInline !== "function") return null;
    const h = mdInline(s);
    if (h === esc(s)) return null;
    return h.replace(/<a href="([^"]*)">/g, (m, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer" class="w6u-tl" data-act="w6u-link">`);
  }
  W.titleHTML = titleHTML;
  const mdTitlesOn = () => S.settings.mdTitles !== false;
  wrapGlobal("rowHTML", orig => function (t, o) {
    const h = orig.apply(this, arguments);
    try {
      if (!t || !t.title || !mdTitlesOn()) return h; const md = titleHTML(t.title); if (!md) return h;
      const at = h.indexOf('class="row-title">'); if (at < 0) return h; const raw = esc(t.title); const i = h.indexOf(raw, at); if (i < 0) return h;
      return h.slice(0, i) + `<span class="w6u-md">${md}</span>` + h.slice(i + raw.length);
    } catch (e) { return h; }
  });
  ACT["w6u-link"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); const u = el.getAttribute("href") || ""; if (/^(https?:|mailto:)/i.test(u)) { try { window.open(u, "_blank", "noopener"); } catch (err) {} } };

  /* ======================================================================
     2. REORDER CHECKLIST STEPS (Microsoft To Do #76)
     ====================================================================== */
  function moveStep(tid, sid, to) {
    const t = S.tasks[tid]; if (!t) return false; const st = (t.steps || []).slice(); const i = st.findIndex(s => s.id === sid); if (i < 0) return false;
    to = Math.max(0, Math.min(st.length - 1, to)); if (to === i) return false;
    const [s] = st.splice(i, 1); st.splice(to, 0, s); updateTask(tid, { steps: st });
    if (typeof renderDrawer === "function") renderDrawer();
    return true;
  }
  W.moveStep = moveStep;
  function decorateSteps() {
    const box = $1("#drawer .steps"); if (!box) return;
    $all(":scope > .step", box).forEach(el => {
      const inp = el.querySelector("input[data-sid]"); if (!inp || el.dataset.w6uSid) return;
      el.dataset.w6uSid = inp.dataset.sid;
      el.insertAdjacentHTML("afterbegin", `<button type="button" class="w6u-grip grip icon-btn sm" data-act="w6u-step-move" data-v="${esc(inp.dataset.sid)}" aria-label="${esc(IT("stepGrip", "Move step (drag, or use the arrow keys)"))}" title="${esc(IT("stepGripT", "Drag to reorder"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/></svg></button>`);
    });
  }
  wrapGlobal("renderDrawer", orig => function () { const r = orig.apply(this, arguments); try { decorateSteps(); applyStepFocus(); } catch (e) { console.error(e); } return r; });
  ACT["w6u-step-move"] = () => {}; // the grip itself: drag or arrow keys
  const stepIdx = sid => { const t = S.tasks[S.openId]; return t ? (t.steps || []).findIndex(s => s.id === sid) : -1; };
  // Keep focus on the moved step across drawer re-renders (the move itself re-renders, and so may the next scheduled render).
  let stepFocus = null;
  const applyStepFocus = () => {
    if (!stepFocus || Date.now() > stepFocus.until) { stepFocus = null; return; }
    const sel = stepFocus.grip ? `#drawer .w6u-grip[data-v="${CSS.escape(stepFocus.sid)}"]` : `#drawer input[data-f="stepText"][data-sid="${CSS.escape(stepFocus.sid)}"]`;
    const el = $1(sel); if (el && document.activeElement !== el) el.focus();
  };
  const refocusGrip = (sid, grip = true) => { stepFocus = { sid, grip, until: Date.now() + 1500 }; applyStepFocus(); setTimeout(applyStepFocus, 0); };
  document.addEventListener("keydown", e => {
    if (!S.openId || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    const el = e.target; if (!el || !el.closest || !el.closest("#drawer .steps")) return;
    const grip = el.classList && el.classList.contains("w6u-grip"); const inStep = el.dataset && el.dataset.f === "stepText" && e.altKey;
    if (!grip && !inStep) return;
    const sid = grip ? el.dataset.v : el.dataset.sid; const i = stepIdx(sid); if (i < 0) return;
    e.preventDefault(); e.stopPropagation();
    if (inStep && el.value !== (S.tasks[S.openId].steps[i] || {}).text) { const t = S.tasks[S.openId]; t.steps[i] = Object.assign({}, t.steps[i], { text: el.value }); }
    if (moveStep(S.openId, sid, i + (e.key === "ArrowUp" ? -1 : 1))) {
      refocusGrip(sid, grip);
      const t = S.tasks[S.openId]; const n = stepIdx(sid);
      const live = $1("#w6uLive"); if (live) live.textContent = IT("stepMoved", "Step moved to position {n} of {count}", { n: n + 1, count: t.steps.length });
    }
  }, true);
  // Pointer drag: from the grip or anywhere on the step row (a vertical move onto another step reorders).
  let sd = null;
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0) return; const row = e.target.closest && e.target.closest("#drawer .steps > .step[data-w6u-sid]"); if (!row) return;
    if (e.target.closest('input[type="checkbox"], button:not(.w6u-grip)')) return;
    sd = { sid: row.dataset.w6uSid, y: e.clientY, row, over: null, after: false, moving: false };
    if (e.target.closest(".w6u-grip")) e.preventDefault();
  }, true);
  const clearStepOver = () => $all("#drawer .w6u-step-before, #drawer .w6u-step-after, #drawer .w6u-step-drag").forEach(x => x.classList.remove("w6u-step-before", "w6u-step-after", "w6u-step-drag"));
  document.addEventListener("pointermove", e => {
    if (!sd) return; if (!sd.moving && Math.abs(e.clientY - sd.y) < 6) return;
    const el = document.elementFromPoint(e.clientX, e.clientY); const over = el && el.closest && el.closest("#drawer .steps > .step[data-w6u-sid]");
    clearStepOver(); sd.row.classList.add("w6u-step-drag");
    if (!over || over === sd.row) { sd.over = null; if (sd.moving) e.preventDefault(); return; }
    sd.moving = true; e.preventDefault(); try { const s = getSelection(); if (s && s.removeAllRanges) s.removeAllRanges(); } catch (err) {}
    const from = stepIdx(sd.sid), to = stepIdx(over.dataset.w6uSid); sd.over = over; sd.after = to > from;
    over.classList.add(sd.after ? "w6u-step-after" : "w6u-step-before");
  }, true);
  const endStepDrag = () => {
    const d = sd; sd = null; clearStepOver(); if (!d || !d.moving || !d.over) return;
    const to = stepIdx(d.over.dataset.w6uSid); if (to < 0) return; moveStep(S.openId, d.sid, to);
  };
  document.addEventListener("pointerup", endStepDrag, true);
  document.addEventListener("pointercancel", () => { sd = null; clearStepOver(); }, true);

  /* ======================================================================
     3. PROJECT PICKERS: ACTIVE FIRST, SOMEDAY / WAITING UNDER THEIR OWN HEADING (Mindwtr A20)
     ====================================================================== */
  const PARKED = new Set(["someday", "waiting"]);
  const projOfVal = v => { if (!v) return null; const id = String(v).replace(/^p:/, ""); const p = S.projects && S.projects[id]; return p && !p.deletedAt ? p : null; };
  function groupProjectSelect(sel) {
    if (!sel || sel.tagName !== "SELECT" || sel.multiple) return false;
    const opts = [...sel.querySelectorAll("option")]; if (!opts.some(o => projOfVal(o.value))) return false;
    const parked = opts.filter(o => { const p = projOfVal(o.value); return p && PARKED.has(p.status); });
    let grp = sel.querySelector(":scope > optgroup.w6u-parked");
    if (!parked.length) { if (grp && !grp.children.length) grp.remove(); return false; }
    if (parked.every(o => o.parentElement === grp) && grp === sel.lastElementChild) return false;
    if (!grp) { grp = document.createElement("optgroup"); grp.className = "w6u-parked"; grp.label = IT("pgParked", "Someday and waiting projects"); }
    const v = sel.value;
    parked.sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach(o => grp.appendChild(o));
    sel.appendChild(grp); [...sel.querySelectorAll("optgroup:not(.w6u-parked)")].forEach(g => { if (!g.children.length) g.remove(); });
    if (sel.value !== v) sel.value = v;
    return true;
  }
  W.groupProjectSelect = groupProjectSelect;
  const groupAll = root => { try { $all("select", root || document).forEach(groupProjectSelect); } catch (e) { console.error(e); } };
  let pgQueued = false;
  const pgObs = new MutationObserver(muts => {
    if (pgQueued) return;
    if (!muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.tagName === "SELECT" || n.tagName === "OPTION" || (n.querySelector && n.querySelector("select")))))) return;
    pgQueued = true; Promise.resolve().then(() => { pgQueued = false; groupAll(); });
  });
  if (document.body) pgObs.observe(document.body, { childList: true, subtree: true });

  /* ======================================================================
     4. SANDBOX SAMPLES: LOCALISED, WITH CHECKLISTS (Mindwtr A18)
     ====================================================================== */
  const SB_TXT = {
    "Refresh the kitchen": ["sb.kitchen", "Refresh the kitchen"], "Launch the club newsletter": ["sb.news", "Launch the club newsletter"],
    "Goal: lighter cabinets and new handles before the holidays.": ["sb.kitchenNote", "Goal: lighter cabinets and new handles before the holidays."],
    "First issue out by the end of the month.": ["sb.newsNote", "First issue out by the end of the month."],
    "Plan": ["sb.secPlan", "Plan"], "Buy": ["sb.secBuy", "Buy"], "Paint": ["sb.secPaint", "Paint"], "Home": ["sb.areaHome", "Home"], "Work": ["sb.areaWork", "Work"],
    "Measure the cabinet doors": ["sb.t1", "Measure the cabinet doors"], "Choose a paint colour": ["sb.t2", "Choose a paint colour"],
    "Order paint, primer and brushes": ["sb.t3", "Order paint, primer and brushes"], "Pick up new cabinet handles": ["sb.t4", "Pick up new cabinet handles"],
    "Paint the cabinet doors": ["sb.t5", "Paint the cabinet doors"], "Pick a newsletter tool": ["sb.t6", "Pick a newsletter tool"],
    "Draft the first issue": ["sb.t7", "Draft the first issue"], "Sections: welcome, upcoming events, member spotlight.": ["sb.t7n", "Sections: welcome, upcoming events, member spotlight."],
    "Logo files for the masthead": ["sb.t8", "Logo files for the masthead"], "Waiting for: the logo in SVG and PNG.": ["sb.t8n", "Waiting for: the logo in SVG and PNG."],
    "Outline the newsletter": ["sb.t9", "Outline the newsletter"], "Weekly team sync": ["sb.t10", "Weekly team sync"], "Water the plants": ["sb.t11", "Water the plants"],
    "Pay the rent": ["sb.t12", "Pay the rent"], "Book a dentist check-up": ["sb.t13", "Book a dentist check-up"], "Call the bank about the card fee": ["sb.t14", "Call the bank about the card fee"],
    "Idea: a weekend bike route along the river": ["sb.t15", "Idea: a weekend bike route along the river"], "Book flights for the March conference": ["sb.t16", "Book flights for the March conference"],
    "Check the early-bird deadline.": ["sb.t16n", "Check the early-bird deadline."], "Learn to bake sourdough": ["sb.t17", "Learn to bake sourdough"],
    "Visit Lisbon in the spring": ["sb.t18", "Visit Lisbon in the spring"], "Cabin Wi-Fi details": ["sb.t19", "Cabin Wi-Fi details"],
    "Network: cabin-guest\nThe router is behind the bookshelf.": ["sb.t19n", "Network: cabin-guest\nThe router is behind the bookshelf."],
    "Sketch the garden plan": ["sb.t20", "Sketch the garden plan"], "Reply to the venue about dates": ["sb.t21", "Reply to the venue about dates"], "Renew the passport": ["sb.t22", "Renew the passport"],
  };
  const SB_STEPS = {
    "Order paint, primer and brushes": [["sb.s3a", "Paint (2 litres)"], ["sb.s3b", "Primer"], ["sb.s3c", "Two brushes and a roller"]],
    "Draft the first issue": [["sb.s7a", "Welcome note"], ["sb.s7b", "Upcoming events"], ["sb.s7c", "Member spotlight"]],
    "Renew the passport": [["sb.s22a", "New photo"], ["sb.s22b", "Fill in the form"], ["sb.s22c", "Pay the fee"]],
    "Pick a newsletter tool": [["sb.s6a", "Compare three tools"], ["sb.s6b", "Check the free plan limits"]],
  };
  const sbT = s => { const m = SB_TXT[s]; return m ? IT(m[0], m[1]) : s; };
  function sandboxFill() {
    if (!window.W5B_SANDBOX) return;
    Object.values(S.tasks).forEach(t => {
      const steps = SB_STEPS[t.title];
      if (steps && !(t.steps || []).length) t.steps = steps.map(([k, fb], i) => ({ id: newId(), text: IT(k, fb), done: i === 0 && t.title === "Renew the passport" }));
      t.title = sbT(t.title); if (t.notes) t.notes = sbT(t.notes);
    });
    Object.values(S.projects).forEach(p => { p.name = sbT(p.name); if (p.notes) p.notes = sbT(p.notes); (p.sections || []).forEach(s => { s.title = sbT(s.title); }); });
    (S.settings.areas || []).forEach(a => { a.name = sbT(a.name); });
  }
  window.W6U_SB_FILL = sandboxFill;

  /* ======================================================================
     5. CALENDAR: HOLIDAYS AND LUNAR DATES (TickTick #116)
     ====================================================================== */
  const HN = { // names of OrgX.COUNTRIES rules, in rule order
    US: ["newYear", "mlk", "presidents", "memorial", "juneteenth", "independence", "labor", "columbus", "veterans", "thanksgiving", "christmas"],
    GB: ["newYear", "goodFriday", "easterMonday", "earlyMay", "springBank", "summerBank", "christmas", "boxing"],
    CA: ["newYear", "goodFriday", "victoria", "canada", "labour", "truth", "thanksgiving", "remembrance", "christmas", "boxing"],
    AU: ["newYear", "australia", "goodFriday", "easterMonday", "anzac", "kingsBirthday", "christmas", "boxing"],
    DE: ["newYear", "goodFriday", "easterMonday", "labourDay", "ascension", "whitMonday", "germanUnity", "christmas", "christmas2"],
    FR: ["newYear", "easterMonday", "labourDay", "veDay", "ascension", "whitMonday", "bastille", "assumption", "allSaints", "armistice", "christmas"],
    ES: ["newYear", "epiphany", "goodFriday", "labourDay", "assumption", "spainDay", "allSaints", "constitution", "immaculate", "christmas"],
    NL: ["newYear", "easterMonday", "kingsDay", "ascension", "whitMonday", "christmas", "christmas2"],
  };
  const HNAME = {
    newYear: "New Year's Day", mlk: "Martin Luther King Jr. Day", presidents: "Presidents' Day", memorial: "Memorial Day", juneteenth: "Juneteenth",
    independence: "Independence Day", labor: "Labor Day", columbus: "Columbus Day", veterans: "Veterans Day", thanksgiving: "Thanksgiving", christmas: "Christmas Day",
    goodFriday: "Good Friday", easterMonday: "Easter Monday", earlyMay: "Early May bank holiday", springBank: "Spring bank holiday", summerBank: "Summer bank holiday",
    boxing: "Boxing Day", victoria: "Victoria Day", canada: "Canada Day", labour: "Labour Day", truth: "National Day for Truth and Reconciliation",
    remembrance: "Remembrance Day", australia: "Australia Day", anzac: "Anzac Day", kingsBirthday: "King's Birthday", labourDay: "Labour Day",
    ascension: "Ascension Day", whitMonday: "Whit Monday", germanUnity: "German Unity Day", christmas2: "Second Day of Christmas", veDay: "Victory in Europe Day",
    bastille: "Bastille Day", assumption: "Assumption Day", allSaints: "All Saints' Day", armistice: "Armistice Day", epiphany: "Epiphany",
    spainDay: "National Day of Spain", constitution: "Constitution Day", immaculate: "Immaculate Conception", kingsDay: "King's Day",
  };
  const holName = k => IT("hol." + k, HNAME[k] || k);
  const hmemo = {};
  /** {"YYYY-MM-DD": name} for one country and year: the rule days, observed substitutes, and the user's own holiday dates. */
  function holidayNames(country, year) {
    const key = country + year; if (hmemo[key]) return hmemo[key];
    const out = {}; const OX = typeof OrgX !== "undefined" ? OrgX : null; const C = OX && OX.COUNTRIES && OX.COUNTRIES[country];
    if (C) {
      const names = HN[country] || [];
      C.rules.forEach(([fn, , from], i) => { if (from && year < from) return; try { const d = OX.ymd(fn(year)); out[d] = names[i] ? holName(names[i]) : IT("holiday", "Holiday"); } catch (e) {} });
      const direct = Object.assign({}, out); const all = OX.holidays(country, year);
      all.forEach(d => {
        if (out[d]) return; let near = null;
        for (let k = 1; k <= 3 && !near; k++) near = direct[addDays(d, -k)] || direct[addDays(d, k)] || null;
        out[d] = near ? IT("holObserved", "{name} (observed)", { name: near }) : IT("holiday", "Holiday");
      });
    }
    return (hmemo[key] = out);
  }
  W.holidayNames = holidayNames;
  const holOn = () => S.settings.calHolidays !== false;
  const lunarOn = () => !!S.settings.calLunar;
  function holidayOn(d) {
    if (!holOn()) return "";
    const cfg = typeof window.holidayConfig === "function" ? window.holidayConfig() : { country: "", dates: [] };
    const own = (cfg.dates || []).some(x => x === d || (/^\d{2}-\d{2}$/.test(x) && d.slice(5) === x));
    const n = cfg.country ? holidayNames(cfg.country, +d.slice(0, 4))[d] : "";
    return n || (own ? IT("holiday", "Holiday") : "");
  }
  W.holidayOn = holidayOn;
  const CN_NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  const cnDay = n => (n <= 10 ? "初" + CN_NUM[n] : n < 20 ? "十" + CN_NUM[n - 10] : n === 20 ? "二十" : n < 30 ? "廿" + CN_NUM[n - 20] : "三十");
  let lunarFmt = null;
  /** Chinese lunisolar date (Intl): day 1 shows the month name. → {text, label} | null */
  function lunarOf(d) {
    if (typeof window.w7dLunarOf === "function") { const r = window.w7dLunarOf(d); if (r) return r; } // w7d: embedded table + festivals and solar terms (js/wave7-data.js)
    try {
      if (!lunarFmt) lunarFmt = new Intl.DateTimeFormat("zh-u-ca-chinese", { month: "long", day: "numeric" });
      const p = lunarFmt.formatToParts(parseYmd(d)); const day = +((p.find(x => x.type === "day") || {}).value); const mon = (p.find(x => x.type === "month") || {}).value || "";
      if (!day) return null;
      return { text: day === 1 ? mon : cnDay(day), label: IT("lunarLabel", "Lunar date: {month} {day}", { month: mon, day: cnDay(day) }) };
    } catch (e) { return null; }
  }
  W.lunarOf = lunarOf;
  function calExtrasHTML(d) {
    const h = holidayOn(d); const l = lunarOn() ? lunarOf(d) : null; if (!h && !l) return "";
    return `<span class="w6u-calx">${l ? `<span class="w6u-lunar" title="${esc(l.label)}">${esc(l.text)}</span>` : ""}${h ? `<span class="w6u-hol" title="${esc(h)}">${esc(h)}</span>` : ""}</span>`;
  }
  function calendarExtras() {
    $all("#viewBody .tc-cell[data-v]").forEach(c => { if (c.querySelector(".w6u-calx")) return; const x = calExtrasHTML(c.dataset.v); if (!x) return; const dn = c.querySelector(".tc-dn"); if (dn) dn.insertAdjacentHTML("afterend", x); if (holidayOn(c.dataset.v)) c.classList.add("w6u-holday"); });
    $all("#viewBody .tc-dh[data-v]").forEach(c => { if (c.querySelector(".w6u-calx")) return; const x = calExtrasHTML(c.dataset.v); if (x) c.insertAdjacentHTML("beforeend", x); });
    $all("#viewBody .tc-ag-day[data-day] > h3").forEach(h => { if (h.querySelector(".w6u-calx")) return; const x = calExtrasHTML(h.parentElement.dataset.day); if (x) h.insertAdjacentHTML("beforeend", " " + x); });
  }
  AFTER.push(meta => { if (!meta || (meta.kind !== "calendar" && !/^calendar/.test(String(S.route || "")))) return; try { calendarExtras(); } catch (e) { console.error(e); } });

  /* ======================================================================
     6. SUMMARY AS A SMART LIST (TickTick)
     ====================================================================== */
  try { if (typeof SMART_NAV_ALL !== "undefined" && !SMART_NAV_ALL.includes("summary")) { SMART_NAV_ALL.push("summary"); SMART_NAV_DEFAULT.push("summary"); } } catch (e) {}

  /* ======================================================================
     7. SIDEBAR: DRAG REORDERS PROJECTS; MIDDLE (OR ALT) NESTS (Things #66)
     ====================================================================== */
  let sdrag = null;
  const sideArea = x => (x.areaId && typeof areaById === "function" && areaById(x.areaId) ? x.areaId : null);
  function sideReorder(pid, targetId, after) {
    const p = S.projects[pid], t = S.projects[targetId]; if (!p || !t || pid === targetId) return false;
    if (typeof projectDescendants === "function" && projectDescendants(pid).includes(targetId)) { toast(IT("sideSelf", "A project can't go inside itself or one of its sub-projects.")); return false; }
    const parentId = t.parentId && S.projects[t.parentId] && !S.projects[t.parentId].deletedAt ? t.parentId : null;
    const areaId = parentId ? (S.projects[parentId].areaId || null) : sideArea(t);
    const sibs = activeProjects().filter(x => x.id !== pid && (x.parentId && S.projects[x.parentId] && !S.projects[x.parentId].deletedAt ? x.parentId : null) === parentId && (parentId || sideArea(x) === areaId))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)).map(x => x.id);
    let i = sibs.indexOf(targetId); if (i < 0) i = sibs.length; else if (after) i++;
    sibs.splice(i, 0, pid);
    p.parentId = parentId; p.areaId = areaId;
    sibs.forEach((id, k) => { const x = S.projects[id]; if (x.order !== k || id === pid) { x.order = k; saveProject(x); } });
    // after the drag has ended: re-rendering the sidebar mid-drop would detach the drag source (no dragend)
    setTimeout(() => { if (typeof renderSide === "function") renderSide(); scheduleRender(); }, 0);
    return true;
  }
  W.sideReorder = sideReorder;
  const sideZone = (el, e) => { const r = el.getBoundingClientRect(); const y = e.clientY - r.top; if (e.altKey) return "in"; return y < r.height * 0.3 ? "before" : y > r.height * 0.7 ? "after" : "in"; };
  const clearSide = () => $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in"));
  document.addEventListener("dragstart", e => { // the row may have been re-rendered (detached) between mousedown and dragstart
    const el = e.target.closest && e.target.closest(".pnav[data-proj-drag]"); sdrag = el && (el.closest("#side") || !el.isConnected) ? el.dataset.projDrag : null;
  }, true);
  document.addEventListener("dragover", e => {
    if (!sdrag) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearSide();
    if (!el || el.dataset.projDrag === sdrag) return;
    const z = sideZone(el, e); if (z === "in") { el.classList.add("w6u-sd-in"); return; } // ui-project.js shows its outline and nests on drop
    e.preventDefault(); e.stopImmediatePropagation(); el.classList.add(z === "before" ? "w6u-sd-before" : "w6u-sd-after");
    try { e.dataTransfer.dropEffect = "move"; } catch (err) {}
  }, true);
  document.addEventListener("drop", e => {
    if (!sdrag) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearSide();
    if (!el || el.dataset.projDrag === sdrag) return; const z = sideZone(el, e); if (z === "in") return;
    e.preventDefault(); e.stopImmediatePropagation(); const id = sdrag; sdrag = null; $all(".pj-over").forEach(x => x.classList.remove("pj-over"));
    sideReorder(id, el.dataset.projDrag, z === "after");
  }, true);
  document.addEventListener("dragend", () => { sdrag = null; clearSide(); }, true);

  /* ======================================================================
     8. INSERT A HEADING FROM THE KEYBOARD (Things Cmd+Shift+N → Alt+Shift+N)
     ====================================================================== */
  const typing = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable);
  function insertHeading() {
    const r = String(S.route || ""); if (!r.startsWith("project-")) { toast(IT("hdOnlyProj", "Headings go in projects. Open a project first.")); return false; }
    const p = S.projects[r.slice(8)]; if (!p) return false;
    const t = typeof kbTask === "function" ? kbTask() : null;
    if (t && t.projectId === p.id && window.W5U && W5U.mpInsertAt && W5U.mpInsertAt(t.id, "above", true)) return true;
    openModal(`<h2>${esc(IT("hdNew", "New heading"))}</h2><p class="sub">${esc(IT("hdSub", "Adds a heading at the end of “{name}”. Highlight a to-do first to insert the heading above it.", { name: p.name }))}</p><form class="stack" data-form="w6u-hd" data-id="${esc(p.id)}" autocomplete="off"><input class="ctl" name="title" required maxlength="120" aria-label="${esc(IT("hdNew", "New heading"))}" placeholder="${esc(IT("hdPh", "Heading name"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("hdAdd", "Add heading"))}</button></div></form>`);
    setTimeout(() => { const i = $1('#modalWrap form[data-form="w6u-hd"] input'); if (i) i.focus(); }, 0);
    return true;
  }
  W.insertHeading = insertHeading;
  ACT["form:w6u-hd"] = f => { const p = S.projects[f.dataset.id]; const name = f.title.value.trim(); if (!p || !name) return; p.sections = (p.sections || []).concat([{ id: newId(), title: name.slice(0, 120) }]); saveProject(p); closeModal(); toast(IT("hdMade", "Added heading “{name}”", { name })); scheduleRender(); };
  window.addEventListener("keydown", e => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyN" || e.defaultPrevented) return;
    if (typing(e.target) || !$1("#modalWrap").hidden) return;
    if (insertHeading() !== false) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Keyboard help (every preset): the two wave-6 keys and the sidebar drag rule.
  wrapGlobal("helpModal", orig => function () {
    const r = orig.apply(this, arguments);
    try {
      const g = $1("#modalWrap .help-grid"); if (g && !g.querySelector(".w6u-help")) g.insertAdjacentHTML("beforeend", [["Ctrl/Cmd+O", IT("helpQo", "Quick Open: jump to a project, tag or perspective")], ["Alt+Shift+N", IT("helpHd", "New heading in a project")], [IT("helpDragK", "Drag a project"), IT("helpDrag", "In the sidebar: drop on a project's top or bottom edge to reorder, on its middle (or hold Alt) to make it a sub-project")]].map(([k, d]) => `<div class="w6u-help"><span class="kbd">${esc(k)}</span> ${esc(d)}</div>`).join(""));
    } catch (e) {}
    return r;
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.things) KP.P.things.help.push(["Alt+Shift+N", IT("thHeading", "New heading in a project (Cmd+Shift+N in Things; browsers keep Ctrl+Shift+N)")]);

  /* ======================================================================
     9a. DUE-SOON WINDOW FOR THE APP BADGE (OmniFocus)
     ====================================================================== */
  const badgeSoon = () => { const v = S.settings.badgeSoonDays; return v === undefined || v === null || v === "" ? null : Math.max(0, Math.min(14, +v || 0)); };
  window.badgeIsDueSoon = t => {
    const n = badgeSoon(); if (n === null) return typeof isDueSoon === "function" && isDueSoon(t);
    if (!t || !t.due || !isOpen(t)) return false; const d = dateOf(t.due), T = today(); return d >= T && d <= addDays(T, n);
  };
  const BADGE_OPTS = () => [["", IT("bsSame", "Same as the app (Settings → General)")], ["0", IT("bsToday", "Today")], ["1", IT("bs1", "24 hours")], ["2", IT("bsN", "{n} days", { n: 2 })], ["3", IT("bsN", "{n} days", { n: 3 })], ["5", IT("bsN", "{n} days", { n: 5 })], ["7", IT("bsWeek", "1 week")], ["14", IT("bs2w", "2 weeks")]];
  function badgeSoonHTML() {
    const cur = badgeSoon(); return `<label class="lbl w6u-bsoon">${esc(IT("bsLabel", "Due soon for the badge means due within"))}<select class="ctl" data-act-change="w6u-bsoon" style="max-width:280px">${BADGE_OPTS().map(([v, l]) => `<option value="${v}" ${String(cur === null ? "" : cur) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  }
  ACT["w6u-bsoon"] = el => { S.settings.badgeSoonDays = el.value === "" ? null : +el.value; saveSettings(); if (window.VX && VX.updateBadge) VX.updateBadge(true); scheduleRender(); };
  (() => { const s = (typeof SETTINGS_SECTIONS !== "undefined" ? SETTINGS_SECTIONS : []).find(x => x.id === "vx-badge"); if (!s) return; const h0 = s.html; s.html = function () { return h0.apply(this, arguments) + badgeSoonHTML(); }; })();

  /* ======================================================================
     9b. QUICK OPEN: PROJECTS, TAGS AND PERSPECTIVES ONLY (OmniFocus, Ctrl/Cmd+O)
     ====================================================================== */
  const QO = { sel: 0, items: [] };
  const PERSPECTIVES = () => [["inbox", "nav.inbox", "Inbox"], ["projects", "nav.projects", "Projects"], ["contexts", "nav.contexts", "Contexts"], ["forecast", "plan.forecastNav", "Forecast"], ["important", "nav.important", "Flagged"], ["review-home", "nav.review", "Review"], ["next", "nav.next", "Next actions"], ["waiting", "nav.waiting", "Waiting"], ["someday", "nav.someday", "Someday"], ["calendar", "nav.calendar", "Calendar"], ["history", "nav.history", "Completed"], ["summary", "vx.summary", "Summary"]];
  function qoAll() {
    const out = []; const label = (k, fb) => { const v = typeof LX === "function" ? LX(k, fb) : fb; return v === k ? fb : v; };
    activeProjects().filter(p => p.status !== "done" && p.status !== "completed").forEach(p => out.push({ kind: "project", label: p.name, route: "project-" + p.id, hint: PARKED.has(p.status) ? IT("qoParked", "Project · {status}", { status: p.status }) : IT("qoProject", "Project") }));
    (typeof allTags === "function" ? allTags() : []).forEach(tg => out.push({ kind: "tag", label: "#" + tg, route: "tag-" + encodeURIComponent(tg), hint: IT("qoTag", "Tag") }));
    (S.settings.filters || []).forEach(f => out.push({ kind: "perspective", label: f.name, route: "filter-" + f.id, hint: IT("qoPersp", "Perspective") }));
    PERSPECTIVES().forEach(([r, k, fb]) => { if (typeof routeMeta === "function" && !routeMeta(r)) return; out.push({ kind: "perspective", label: label(k, fb), route: r, hint: IT("qoBuiltin", "Built-in perspective") }); });
    if (typeof window.qoExtraItems === "function") try { out.push(...window.qoExtraItems()); } catch (e) {} // pages and more (js/wave9-ui.js)
    return out;
  }
  function qoScore(q, s) {
    q = String(q || "").toLowerCase().trim(); s = String(s || "").toLowerCase().replace(/^[#@]/, ""); if (!q) return 1;
    if (s === q) return 500; // exact name (wave 7: exact > prefix > word > partial, whatever the type)
    if (s.startsWith(q)) return 400 - s.length / 100; if (s.split(/[\s/-]+/).some(w => w.startsWith(q))) return 300; if (s.includes(q)) return 200;
    let i = 0; for (const ch of s) { if (ch === q[i]) i++; if (i === q.length) return 100; } return 0;
  }
  function qoRender() {
    const inp = $1("#w6u-qo-q"), box = $1("#w6u-qo-list"); if (!inp || !box) return; const q = inp.value;
    const ord = { project: 0, page: 1, tag: 2, perspective: 3 };
    QO.items = qoAll().map(x => Object.assign(x, { s: qoScore(q, x.label) })).filter(x => x.s > 0).sort((a, b) => (q.trim() ? b.s - a.s : (typeof window.qoRecentRank === "function" ? window.qoRecentRank(a.route) - window.qoRecentRank(b.route) : 0)) || ord[a.kind] - ord[b.kind]).slice(0, q.trim() ? 12 : 30);
    QO.sel = Math.max(0, Math.min(QO.items.length - 1, QO.sel));
    box.innerHTML = QO.items.map((x, i) => `<button type="button" class="w6u-qo-it ${i === QO.sel ? "on" : ""}" role="option" id="w6u-qo-${i}" aria-selected="${i === QO.sel}" data-act="w6u-qo-go" data-v="${i}"><span class="w6u-qo-k">${x.icon || ic(x.kind === "project" ? "folder" : x.kind === "tag" ? "at" : "filter")}</span><span class="w6u-qo-l">${esc(x.label)}</span><span class="muted w6u-qo-h">${esc(x.hint)}</span></button>`).join("") || `<p class="muted">${esc(IT("qoNone", "Nothing matches. Quick Open finds projects, tags and perspectives; use Ctrl+K for commands and tasks."))}</p>`;
    inp.setAttribute("aria-activedescendant", QO.items.length ? "w6u-qo-" + QO.sel : "");
    const on = box.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function qoGo(i) {
    const x = QO.items[i]; if (!x) return; closeModal();
    S.search = ""; go(x.route);
  }
  function openQuickOpen() {
    QO.sel = 0;
    openModal(`<div class="w6u-qo"><h2 class="w6u-qo-t">${esc(IT("qoTitle", "Quick Open"))}</h2><input id="w6u-qo-q" class="ctl" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="w6u-qo-list" aria-label="${esc(IT("qoAria", "Jump to a project, tag or perspective"))}" placeholder="${esc(IT("qoPh", "Jump to a project, tag or perspective…"))}"><div id="w6u-qo-list" class="w6u-qo-list" role="listbox"></div><p class="muted w6u-small">${esc(IT("qoFoot", "↑ ↓ to choose, Enter to open. Ctrl/Cmd+K opens the command palette."))}</p></div>`);
    qoRender(); setTimeout(() => { const i = $1("#w6u-qo-q"); if (i) i.focus(); }, 0);
  }
  W.openQuickOpen = openQuickOpen; window.openQuickOpen = openQuickOpen;
  ACT["w6u-qo-go"] = (el, e, c) => qoGo(+c.v);
  ACT["w6u-qo"] = () => openQuickOpen();
  document.addEventListener("input", e => { if (e.target && e.target.id === "w6u-qo-q") { QO.sel = 0; qoRender(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "w6u-qo-q") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); QO.sel = Math.max(0, Math.min(QO.items.length - 1, QO.sel + (e.key === "ArrowDown" ? 1 : -1))); qoRender(); }
    else if (e.key === "Enter") { e.preventDefault(); qoGo(QO.sel); }
  });
  window.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== "KeyO") return;
    if (e.target && e.target.isContentEditable) return;
    e.preventDefault(); e.stopImmediatePropagation(); if ($1("#w6u-qo-q")) closeModal(); else openQuickOpen();
  }, true);

  /* ======================================================================
     10. BREAK REMINDER PICTURES (Super Productivity SP-I09)
     ====================================================================== */
  // Bundled illustrations, drawn here (no external images). Colours come from the theme tokens.
  const BREAK_ART = [
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><circle cx="118" cy="26" r="12" fill="var(--p3)"/><path d="M0 78 L42 34 L70 62 L96 40 L160 82 V90 H0Z" fill="var(--accent)" opacity=".75"/><path d="M0 84 L30 62 L58 80 L90 58 L130 84 L160 70 V90 H0Z" fill="var(--accent)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--surface-2)"/><path d="M56 40 h40 v22 a16 16 0 0 1 -16 16 h-8 a16 16 0 0 1 -16 -16z" fill="var(--accent)"/><path d="M96 46 h6 a8 8 0 0 1 0 16 h-6" fill="none" stroke="var(--accent)" stroke-width="4"/><path d="M66 32 q-4 -8 2 -14 M78 32 q-4 -8 2 -14 M90 32 q-4 -8 2 -14" fill="none" stroke="var(--muted)" stroke-width="3" stroke-linecap="round"/><rect x="46" y="78" width="70" height="4" rx="2" fill="var(--muted)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><path d="M68 82 h24 l-4 -22 h-16z" fill="var(--p2)"/><path d="M80 60 V30" stroke="var(--ok)" stroke-width="4"/><ellipse cx="68" cy="40" rx="12" ry="6" transform="rotate(-30 68 40)" fill="var(--ok)"/><ellipse cx="92" cy="34" rx="12" ry="6" transform="rotate(30 92 34)" fill="var(--ok)"/><ellipse cx="80" cy="22" rx="6" ry="10" fill="var(--ok)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--surface-2)"/><circle cx="80" cy="20" r="8" fill="var(--accent)"/><path d="M80 28 V58 M80 58 L66 80 M80 58 L94 80 M80 36 L58 22 M80 36 L102 22" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M20 84 H140" stroke="var(--muted)" stroke-width="3" stroke-linecap="round"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><circle cx="40" cy="28" r="10" fill="var(--p3)"/><path d="M0 52 q20 -10 40 0 t40 0 t40 0 t40 0 V90 H0Z" fill="var(--accent)" opacity=".55"/><path d="M0 64 q20 -10 40 0 t40 0 t40 0 t40 0 V90 H0Z" fill="var(--accent)"/></svg>`,
  ];
  W.BREAK_ART = BREAK_ART;
  const spS = () => S.settings.sp || {};
  const brkImgOn = () => spS().breakImgs !== false;
  const myPics = () => (Array.isArray(spS().breakPics) ? spS().breakPics : []).filter(x => x && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x.data || ""));
  let brkPick = null;
  function breakPicHTML() {
    const mine = myPics(); const pool = mine.length ? mine.map(m => ({ img: m })) : BREAK_ART.map(a => ({ svg: a }));
    if (brkPick === null || brkPick >= pool.length) brkPick = Math.floor(Math.random() * pool.length);
    const x = pool[brkPick]; return `<div class="w6u-brkimg" aria-hidden="true">${x.svg || `<img src="${esc(x.img.data)}" alt="">`}</div>`;
  }
  wrapGlobal("renderAlerts", orig => function () {
    const r = orig.apply(this, arguments);
    try {
      const cards = $all(".alert.sp-break"); if (!cards.length) brkPick = null;
      if (brkImgOn()) cards.forEach(c => { if (c.querySelector(".w6u-brkimg")) return; const k = c.querySelector(".a-k"); if (k) k.insertAdjacentHTML("beforebegin", breakPicHTML()); });
    } catch (e) { console.error(e); }
    return r;
  });
  wrapGlobal("spSettingsHTML", orig => function () {
    const h = orig.apply(this, arguments); const i = h.indexOf("<h3>Break reminder</h3>"); if (i < 0) return h; const j = h.indexOf("</section>", i); if (j < 0) return h;
    const pics = myPics();
    const extra = `<div class="w6u-brkset"><label class="switch"><input type="checkbox" data-act-change="w6u-brk-img" ${brkImgOn() ? "checked" : ""}><span>${esc(IT("brkImgs", "Show a picture with the break reminder"))}</span></label>
      <p class="muted w6u-small">${esc(pics.length ? IT("brkMine", "One of your pictures is shown at random.") : IT("brkBuiltin", "A built-in illustration is shown at random. Add your own pictures to use them instead."))}</p>
      <div class="w6u-brkpics">${pics.map(p => `<span class="w6u-brkpic"><img src="${esc(p.data)}" alt="${esc(p.name || "")}"><button type="button" class="icon-btn sm" data-act="w6u-brk-del" data-v="${esc(p.id)}" aria-label="${esc(IT("brkDel", "Remove picture {name}", { name: p.name || "" }))}">${ic("x")}</button></span>`).join("")}
      ${pics.length < 4 ? `<label class="btn sm">${esc(IT("brkAdd", "Add your own picture…"))}<input type="file" accept="image/*" data-act-change="w6u-brk-add" hidden></label>` : ""}</div></div>`;
    return h.slice(0, j) + extra + h.slice(j);
  });
  const setSp = patch => { S.settings.sp = Object.assign({}, S.settings.sp || {}, patch); saveSettings(); scheduleRender(); };
  ACT["w6u-brk-img"] = el => setSp({ breakImgs: !!el.checked });
  ACT["w6u-brk-del"] = (el, e, c) => setSp({ breakPics: myPics().filter(p => p.id !== c.v) });
  /** Local picture → small JPEG data URL (≤ 480 px, kept in settings so other devices get it). */
  function shrinkImage(file, max = 480) {
    return new Promise((res, rej) => {
      const rd = new FileReader(); rd.onerror = () => rej(new Error("read"));
      rd.onload = () => { const img = new Image(); img.onerror = () => rej(new Error("decode")); img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.8));
      }; img.src = rd.result; };
      rd.readAsDataURL(file);
    });
  }
  ACT["w6u-brk-add"] = async el => {
    const f = el.files && el.files[0]; if (!f) return; if (!/^image\//.test(f.type || "")) { toast(IT("brkNotImg", "Choose an image file.")); return; }
    try { const data = await shrinkImage(f); setSp({ breakPics: myPics().concat([{ id: newId(), name: String(f.name || "").slice(0, 80), data }]).slice(-4) }); toast(IT("brkAdded", "Picture added")); }
    catch (e) { toast(IT("brkFail", "Couldn't read that picture. Try another one.")); }
  };

  /* ======================================================================
     11. NOTES PREVIEW: PIPE TABLES AND ATTACHMENT IMAGES (Vikunja VK-T04 / SP notes)
     ====================================================================== */
  const IMG_RE = /!\[([^\]\n]*)\]\((attachment:[A-Za-z0-9_-]+|https:\/\/[^\s)]+)\)/g;
  const safeSrc = s => /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i.test(s) || /^blob:/i.test(s) || /^https:\/\/[^\s"'<>]+$/i.test(s);
  function imgTag(alt, src) {
    let real = src;
    if (src.startsWith("attachment:")) { const id = src.slice(11); real = window.W5BRich && W5BRich.attData ? W5BRich.attData(id) : ""; }
    if (!real || !safeSrc(real)) return `<span class="w6u-img-missing">${esc(alt || IT("imgMissing", "Image not available"))}</span>`;
    return `<img class="w6u-nimg" src="${esc(real)}" alt="${esc(alt)}" loading="lazy">`;
  }
  const inl = s => { s = String(s || ""); let out = "", last = 0; s.replace(IMG_RE, (m, alt, src, i) => { out += (typeof mdInline === "function" ? mdInline(s.slice(last, i)) : esc(s.slice(last, i))) + imgTag(alt, src); last = i + m.length; return m; }); return out + (typeof mdInline === "function" ? mdInline(s.slice(last)) : esc(s.slice(last))); };
  const tableHTML = tb => `<div class="w6u-tblwrap"><table class="w6u-tbl"><thead><tr>${tb.head.map((c, i) => `<th${tb.align && tb.align[i] ? ` style="text-align:${tb.align[i]}"` : ""}>${inl(c)}</th>`).join("")}</tr></thead><tbody>${tb.rows.map(r => `<tr>${tb.head.map((_, i) => `<td${tb.align && tb.align[i] ? ` style="text-align:${tb.align[i]}"` : ""}>${inl(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  function previewHTML(orig, src) {
    let text = String(src || ""); const parts = [];
    const tok = h => { parts.push(h); return `W6UBLK${parts.length - 1}X`; };
    if (text.includes("|") && typeof W5B !== "undefined" && W5B.splitTables) {
      const segs = W5B.splitTables(text); if (segs.some(s => s.table)) text = segs.map(s => (s.table ? "\n\n" + tok(tableHTML(s.table)) + "\n\n" : s.text)).join("\n");
    }
    if (text.includes("![")) {
      const lines = text.split("\n"); let fence = false;
      text = lines.map(l => { if (/^\s*```/.test(l)) { fence = !fence; return l; } return fence ? l : l.replace(IMG_RE, (m, alt, s) => tok(imgTag(alt, s))); }).join("\n");
    }
    let html = orig(text);
    if (parts.length) html = String(html).replace(/<p>\s*W6UBLK(\d+)X\s*<\/p>/g, (m, i) => parts[+i] || "").replace(/W6UBLK(\d+)X/g, (m, i) => parts[+i] || "");
    return html;
  }
  W.previewHTML = src => previewHTML(s => notesMarkdownHTML(s), src);
  wrapGlobal("notesMarkdownHTML", orig => function (src) {
    try { if (typeof src === "string" && (src.includes("|") || src.includes("!["))) return previewHTML(s => orig.call(this, s), src); } catch (e) { console.error(e); }
    return orig.apply(this, arguments);
  });

  /* ======================================================================
     SETTINGS: Calendar (holidays, lunar dates) and task names
     ====================================================================== */
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w6u-cal", title: () => IT("calTitle", "Holidays and lunar dates in the calendar"), html: () => {
      const cfg = typeof window.holidayConfig === "function" ? window.holidayConfig() : { country: "" };
      const cn = cfg.country && typeof OrgX !== "undefined" && OrgX.COUNTRIES[cfg.country] ? OrgX.COUNTRIES[cfg.country].name : "";
      return `<label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="calHolidays" data-def="1" ${holOn() ? "checked" : ""}><span>${esc(IT("calHol", "Show public holidays"))}</span></label>
        <p class="muted w6u-small">${esc(cn ? IT("calHolFrom", "From the holiday calendar: {name}. Change it under Holidays and workdays.", { name: cn }) : IT("calHolNone", "Pick a holiday calendar under Holidays and workdays to see public holidays."))}</p>
        <label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="calLunar" ${lunarOn() ? "checked" : ""}><span>${esc(IT("calLunar", "Show Chinese lunar dates"))}</span></label>`;
    } });
    cat("w6u-cal", "calendar");
    SETTINGS_SECTIONS.push({ id: "w6u-md", title: () => IT("mdTitle", "Formatting in task names"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w6u-set" data-k="mdTitles" data-def="1" ${mdTitlesOn() ? "checked" : ""}><span>${esc(IT("mdOn", "Show Markdown in task names formatted"))}</span></label><p class="muted w6u-small">${esc(IT("mdSub", "**bold**, *italic*, `code`, ~~strikethrough~~ and [links](https://…) show formatted in lists; the task editor keeps the text as typed."))}</p>` });
    cat("w6u-md", "appearance");
  }
  ACT["w6u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };

  /* live region for keyboard moves */
  const live = () => { if ($1("#w6uLive") || !document.body) return; const d = document.createElement("div"); d.id = "w6uLive"; d.className = "w6u-sr"; d.setAttribute("aria-live", "polite"); document.body.appendChild(d); };
  live();

  addStyle(`
  .w6u-md a.w6u-tl{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
  .w6u-md code{font-family:var(--f-mono);font-size:.92em;background:var(--surface-2);padding:0 4px;border-radius:4px}
  .w6u-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  #drawer .steps > .step[data-w6u-sid]{position:relative}
  .w6u-grip{cursor:grab;color:var(--muted);flex:none;width:22px;padding:0;touch-action:none;opacity:.6}
  .w6u-grip:hover,.w6u-grip:focus-visible{opacity:1;color:var(--fg)}
  #drawer .step.w6u-step-drag{opacity:.5}
  #drawer .step.w6u-step-before{box-shadow:0 -2px 0 var(--accent)} #drawer .step.w6u-step-after{box-shadow:0 2px 0 var(--accent)}
  .w6u-calx{display:flex;flex-direction:column;gap:1px;min-width:0;font-size:10.5px;line-height:1.2}
  .tc-dh .w6u-calx{align-items:center}
  .w6u-hol{color:var(--p1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
  .w6u-lunar{color:var(--muted)}
  .tc-ag-day h3 .w6u-calx{display:inline-flex;flex-direction:row;gap:6px;vertical-align:middle}
  .tc-cell.w6u-holday .tc-dn{color:var(--p1)}
  #side .pnav.w6u-sd-before{box-shadow:inset 0 2px 0 var(--accent)} #side .pnav.w6u-sd-after{box-shadow:inset 0 -2px 0 var(--accent)}
  #side .pnav.w6u-sd-in{outline:2px dashed var(--accent);outline-offset:-2px;border-radius:8px;position:relative}
  #side .pnav.w6u-sd-in::after{content:attr(data-w6u-hint);position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--accent);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  .w6u-qo-t{margin:0 0 8px;font-size:16px}
  .w6u-qo-list{display:flex;flex-direction:column;gap:2px;max-height:min(50vh,360px);overflow-y:auto;margin-top:8px}
  .w6u-qo-it{display:flex;align-items:center;gap:8px;padding:7px 9px;border:0;border-radius:8px;background:none;color:var(--fg);text-align:start;font:inherit;cursor:pointer;min-width:0}
  .w6u-qo-it.on,.w6u-qo-it:hover{background:var(--accent-soft)}
  .w6u-qo-l{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .w6u-qo-h{font-size:12px;flex:none}
  .w6u-small{font-size:12.5px;margin:4px 0}
  .w6u-brkimg{margin:0 0 6px} .w6u-brkimg svg,.w6u-brkimg img{display:block;width:100%;max-width:240px;height:auto;max-height:135px;object-fit:cover;border-radius:10px}
  .w6u-brkset{margin-top:8px} .w6u-brkpics{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .w6u-brkpic{position:relative;display:inline-block} .w6u-brkpic img{width:72px;height:48px;object-fit:cover;border-radius:6px;display:block}
  .w6u-brkpic .icon-btn{position:absolute;top:-6px;right:-6px;background:var(--surface);border:1px solid var(--line);border-radius:50%}
  .w6u-tblwrap{overflow-x:auto;max-width:100%;margin:6px 0}
  .w6u-tbl{border-collapse:collapse;font-size:13px} .w6u-tbl th,.w6u-tbl td{border:1px solid var(--line);padding:4px 8px;vertical-align:top} .w6u-tbl th{background:var(--surface-2);text-align:start}
  .w6u-nimg{max-width:100%;height:auto;border-radius:6px;vertical-align:middle} .w6u-tbl .w6u-nimg{max-width:180px}
  .w6u-img-missing{color:var(--muted);font-style:italic}
  @media (max-width:520px){#qaForm .qa-cap{order:10}#qaForm .qa-cap .qa-dest{max-width:180px}#qaForm .qa-cap .qa-sec{max-width:140px}#qaForm #qa{min-width:0;flex:1 1 160px}}
  `);
  /* 12. 400 px quick-add bar: a placeholder too long for the input becomes a short one (the full text stays as the tooltip). */
  let phCanvas = null;
  function fitPlaceholder() {
    const q = $1("#qa"); if (!q) return;
    const full = q.dataset.w6uPh && (q.placeholder === q.dataset.w6uShort) ? q.dataset.w6uPh : q.placeholder; if (!full) return;
    // wide windows keep the full text: decide before reading layout (clientWidth / getComputedStyle force a layout of the whole page)
    if (window.innerWidth > 600) { if (q.placeholder !== full) q.placeholder = full; return; } // wave 11 (js/wave11-perf.js)
    if (!q.clientWidth) return;
    const cs = getComputedStyle(q); phCanvas = phCanvas || document.createElement("canvas"); const c = phCanvas.getContext("2d"); c.font = cs.fontSize + " " + cs.fontFamily;
    const room = q.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 4;
    if (window.innerWidth > 600 || c.measureText(full).width <= room) { if (q.placeholder !== full) q.placeholder = full; return; }
    // the leading clause first ("Add next action, e.g. …" → "Add next action…"), then a generic short text
    const lead = full.split(/,\s|\s[—–-]\s|[;:(]|\s(?:e\.g\.|z\. B\.|p\. ex\.|p\. ej\.)/)[0].replace(/[\s.…]+$/, "") + "…";
    const short = lead.length < full.length && c.measureText(lead).width <= room ? lead : IT("qaShort", "Add a task…");
    q.dataset.w6uPh = full; q.dataset.w6uShort = short; q.placeholder = short; q.title = full;
  }
  W.fitPlaceholder = fitPlaceholder;
  AFTER.push(() => { try { fitPlaceholder(); } catch (e) {} });
  window.addEventListener("resize", () => { try { fitPlaceholder(); } catch (e) {} });
  // Hint text for the "nest" drop zone
  AFTER.push(() => { $all("#side [data-proj-drag]:not([data-w6u-hint])").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); });
  if (typeof renderSide === "function") wrapGlobal("renderSide", orig => function () { const r = orig.apply(this, arguments); try { $all("#side [data-proj-drag]").forEach(el => el.setAttribute("data-w6u-hint", IT("sideNest", "Make sub-project"))); } catch (e) {} return r; });

  return W;
})();
if (typeof module !== "undefined") module.exports = Wave6UI;
