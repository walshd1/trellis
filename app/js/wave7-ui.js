/* Trellis wave-7 UI fixes from the round-5 audits (docs/benchmarks/FULL-*.md). Clean-room: behaviour from the products'
 * public docs and general knowledge (TickTick, Todoist, Microsoft To Do, Things 3, OmniFocus, Super Productivity, Mindwtr
 * docs); no code copied from Mindwtr or Vikunja (AGPL). Test ids W7U-xx (test/wave7-ui.smoke.js).
 *   1. Calendar (TickTick): week numbers in the month, week, day and schedule views (ISO 8601 by default, or by language
 *      and region, or off: Settings → Calendar); holidays show in the schedule view on days with nothing planned.
 *   2. Markdown in task names also renders in calendar chips and blocks, Gantt / Timeline bars and the Plan panel, and is
 *      stripped cleanly in notifications, tooltips and the window title.
 *   3. Break message (Super Productivity): ${duration} becomes the time worked since the last break.
 *   4. Checklist items (Mindwtr A23): a menu with Move to top / Move to bottom / Add item below, and the keys
 *      Alt+Shift+↑ / Alt+Shift+↓ / Alt+Enter in an item.
 *   5. Quick tour (Super Productivity SP-X04): points at the real controls; first run, Help, the command palette.
 *   6. Template gallery (Todoist #147): bundled project templates, created through the templates engine (js/tasks/templates.js).
 *   7. Move starred (important) tasks to the top of lists (Microsoft To Do #77), a setting.
 *   8. Quick Open (OmniFocus): exact > prefix > word > partial match whatever the type; recent places first when empty.
 *   9. Things: sidebar nesting needs a short hover on a project's middle (or Alt); the Convert-to-project checklist default
 *      is explained in the dialog, with a link to its setting.
 *  10. 400 px fixes for the wave 5–7 pages (light, dark, RTL). */
"use strict";
const Wave7UI = (() => {
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w7u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.W7U = { test: {} };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const wrapGlobal = (name, mk) => { if (typeof window[name] !== "function") return false; const o = window[name]; const f = mk(o); try { window[name] = f; } catch (e) { return false; } return true; };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const visible = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none"; };

  /* ======================================================================
     1. WEEK NUMBERS (TickTick) AND HOLIDAYS ON EMPTY SCHEDULE DAYS
     ====================================================================== */
  const wkMode = () => { const v = S.settings.calWeekNumbers; return v === "off" || v === "locale" ? v : "iso"; };
  const ymdOf = (y, m, d) => { const x = new Date(y, m, d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const pd = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  /** Locale week rule: {first: 0..6 (0 = Sunday), minDays: 1..7}. */
  function localeWeekRule() {
    const first = typeof calWeekStart === "function" ? calWeekStart() : (S.settings.weekStart === 0 ? 0 : 1);
    let minDays = null;
    try {
      const lang = (typeof I18n !== "undefined" && I18n.lang) || navigator.language || "en-US";
      const loc = new Intl.Locale(lang.includes("-") ? lang : (navigator.language && navigator.language.startsWith(lang) ? navigator.language : lang));
      const wi = typeof loc.getWeekInfo === "function" ? loc.getWeekInfo() : loc.weekInfo;
      if (wi && wi.minimalDays) minDays = wi.minimalDays;
    } catch (e) {}
    if (!minDays) minDays = first === 1 ? 4 : 1;
    return { first, minDays };
  }
  /** Week number of a date under a rule {first, minDays}; ISO 8601 = {first: 1, minDays: 4}. */
  function weekNumber(d, rule) {
    const r = rule || { first: 1, minDays: 4 }; const dt = pd(d);
    const sow = x => { const k = (x.getDay() - r.first + 7) % 7; return new Date(x.getFullYear(), x.getMonth(), x.getDate() - k); };
    const w1 = y => { const j = new Date(y, 0, 1); const s = sow(j); const inYear = 7 - dayDiff(s, j); return inYear >= r.minDays ? s : new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7); };
    const s = sow(dt); const y = dt.getFullYear();
    let start = w1(y + 1); if (dayDiff(start, s) >= 0) return 1;
    start = w1(y); if (dayDiff(start, s) < 0) start = w1(y - 1);
    return Math.floor(dayDiff(start, s) / 7) + 1;
  }
  W.weekNumber = weekNumber;
  const ISO = { first: 1, minDays: 4 };
  /** Week number for the calendar row/column that starts on `rowStart` (the app's week start), or null when off. */
  function weekOfRow(rowStart) {
    const m = wkMode(); if (m === "off") return null;
    const rule = m === "iso" ? ISO : localeWeekRule();
    const ws = typeof calWeekStart === "function" ? calWeekStart() : 1;
    const dt = pd(rowStart); const off = (rule.first - ws + 7) % 7;
    return weekNumber(ymdOf(dt.getFullYear(), dt.getMonth(), dt.getDate() + off), rule);
  }
  W.weekOfRow = weekOfRow;
  const wkLabel = n => IT("wkShort", "W{n}", { n });
  const wkTitle = n => IT("wkLong", "Week {n}", { n });
  const wkSpan = (n, cls = "") => `<span class="w7u-wknum ${cls}" title="${esc(wkTitle(n))}" aria-label="${esc(wkTitle(n))}">${esc(wkLabel(n))}</span>`;
  function calendarWeekNumbers() {
    if (wkMode() === "off") return;
    $all("#viewBody .tc-month .tc-mrow").forEach(row => {
      if (row.classList.contains("tc-wd") || row.querySelector(".w7u-wknum")) return;
      const c = row.querySelector(".tc-cell[data-v]"); if (!c) return; const n = weekOfRow(c.dataset.v); if (n == null) return;
      c.insertAdjacentHTML("afterbegin", wkSpan(n, "w7u-wk-m"));
    });
    const gut = $1("#viewBody .tc-wk-head > .tc-gut:first-child"); const dh = $1("#viewBody .tc-wk-head .tc-dh[data-v]");
    if (gut && dh && !gut.querySelector(".w7u-wknum")) { const ws = typeof calStartOfWeek === "function" ? calStartOfWeek(dh.dataset.v) : dh.dataset.v; const n = weekOfRow(ws); if (n != null) gut.insertAdjacentHTML("afterbegin", wkSpan(n, "w7u-wk-g")); }
    let last = null;
    $all("#viewBody .tc-agenda .tc-ag-day[data-day] > h3").forEach(h => {
      const d = h.parentElement.dataset.day; const ws = typeof calStartOfWeek === "function" ? calStartOfWeek(d) : d;
      if (ws === last) return; last = ws; if (h.querySelector(".w7u-wknum")) return; const n = weekOfRow(ws); if (n != null) h.insertAdjacentHTML("beforeend", " " + wkSpan(n, "w7u-wk-a"));
    });
  }
  window.calHolidayAt = d => { try { return window.W6U && W6U.holidayOn ? W6U.holidayOn(d) : ""; } catch (e) { return ""; } };
  AFTER.push(meta => { if (!meta || (meta.kind !== "calendar" && !/^calendar/.test(String(S.route || "")))) return; try { calendarWeekNumbers(); } catch (e) { console.error(e); } });
  W.test.calendarWeekNumbers = calendarWeekNumbers;

  /* ======================================================================
     2. MARKDOWN IN TASK NAMES: CALENDAR, GANTT / TIMELINE, NOTIFICATIONS, WINDOW TITLE (Todoist #145)
     ====================================================================== */
  const mdOn = () => S.settings.mdTitles !== false;
  const mdHTML = s => (window.W6U && typeof W6U.titleHTML === "function" ? W6U.titleHTML(s) : null);
  const plainMemo = new Map();
  /** Task name without Markdown markers ("Pay **rent** [link](https://…)" → "Pay rent link"). */
  function mdPlain(s) {
    s = String(s == null ? "" : s); if (!s || !/[*_`~[]/.test(s)) return s;
    if (plainMemo.has(s)) return plainMemo.get(s);
    const h = mdHTML(s); let out = s;
    if (h) { const d = document.createElement("div"); d.innerHTML = h; out = d.textContent; }
    if (plainMemo.size > 500) plainMemo.clear(); plainMemo.set(s, out); return out;
  }
  W.mdPlain = mdPlain;
  /** Inline formatting for places inside buttons (chips, bars): links become plain styled text. */
  const mdInlineNoLink = s => { const h = mdHTML(s); return h ? h.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, '<span class="w7u-ln">$1</span>') : null; };
  W.mdInlineNoLink = mdInlineNoLink;
  const MD_SPOTS = [
    [".tc-chip[data-id] .tc-cn", "data-id"], [".tc-block[data-id] .tc-bt", "data-id"], [".tc-ag[data-id] .tc-ag-n", "data-id"], [".tc-pt[data-id]", "data-id"],
    [".g-bar[data-gbar] .g-lbl", "data-gbar"], [".tl-bar[data-tlbar] .g-lbl", "data-tlbar"], [".g-open[data-id]", "data-id"], [".tc-pi .tc-pt", "data-id"],
  ];
  function decorateMd(root) {
    if (!mdOn() || !root) return;
    MD_SPOTS.forEach(([sel, attr]) => $all(sel, root).forEach(el => {
      if (el.dataset.w7uMd) return; const host = el.closest(`[${attr}]`); const t = host && S.tasks[host.getAttribute(attr)]; if (!t || !t.title) return;
      el.dataset.w7uMd = "1";
      if (el.textContent.trim() !== t.title.trim()) return;
      const h = mdInlineNoLink(t.title); if (!h) return; el.innerHTML = `<span class="w6u-md">${h}</span>`;
      const p = mdPlain(t.title); [host, el].forEach(x => ["title", "aria-label"].forEach(a => { const v = x.getAttribute(a); if (v && v.includes(t.title)) x.setAttribute(a, v.split(t.title).join(p)); }));
    }));
    // due flags in the time grid: "⚑ 9:00 Pay **rent**" (icon + text)
    $all(".tc-flag[data-id]", root).forEach(el => {
      if (el.dataset.w7uMd) return; el.dataset.w7uMd = "1"; const t = S.tasks[el.dataset.id]; if (!t || !t.title) return;
      const tn = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.includes(t.title)); if (!tn) return; const h = mdInlineNoLink(t.title); if (!h) return;
      const i = tn.nodeValue.indexOf(t.title); const before = tn.nodeValue.slice(0, i), after = tn.nodeValue.slice(i + t.title.length);
      const span = document.createElement("span"); span.className = "w6u-md"; span.innerHTML = h; tn.nodeValue = before; tn.after(span); if (after) span.after(document.createTextNode(after));
      const a = el.getAttribute("aria-label"); if (a && a.includes(t.title)) el.setAttribute("aria-label", a.split(t.title).join(mdPlain(t.title)));
    });
  }
  W.decorateMd = decorateMd;
  AFTER.push(() => { try { decorateMd($1("#viewBody")); } catch (e) { console.error(e); } });
  let mdQueued = false;
  const mdObs = new MutationObserver(() => { if (mdQueued) return; mdQueued = true; Promise.resolve().then(() => { mdQueued = false; try { decorateMd($1("#viewBody")); } catch (e) {} }); });
  (() => { const vb = $1("#viewBody"); if (vb) mdObs.observe(vb, { childList: true, subtree: true }); })();
  // Notifications: plain text (no ** or link syntax) in the title and body.
  wrapGlobal("sysNotify", orig => function (title, body, id) { try { if (mdOn()) { title = mdPlain(title); body = mdPlain(body); } } catch (e) {} return orig.call(this, title, body, id); });
  // Window title while tracking ("▶ 0:12 Pay **rent**" → "▶ 0:12 Pay rent"); js/tasks/time-tracking.js sets it every tick.
  function plainTitle() {
    try {
      if (!mdOn()) return; const tr = S.settings.tracking; const t = tr && S.tasks[tr.taskId]; if (!t || !t.title) return;
      const raw = t.title.slice(0, 40); const pl = mdPlain(t.title); if (pl === t.title || !document.title.includes(raw)) return;
      document.title = document.title.replace(raw, pl.slice(0, 40));
    } catch (e) {}
  }
  W.plainTitle = plainTitle;
  try { const tEl = document.querySelector("title") || document.head.appendChild(document.createElement("title")); new MutationObserver(plainTitle).observe(tEl, { childList: true, characterData: true, subtree: true }); } catch (e) {}

  /* ======================================================================
     3. BREAK MESSAGE ${duration} (Super Productivity SP-I09)
     ====================================================================== */
  const DUR = "${duration}";
  const workedText = () => { try { return typeof SPX !== "undefined" && typeof SP !== "undefined" ? SP.fmtHM(SPX.noBreak) : ""; } catch (e) { return ""; } };
  W.fillBreak = (msg, dur) => String(msg || "").split(DUR).join(dur == null ? workedText() : dur);
  if (typeof window.spBreakAlertFx === "function") {
    const f0 = window.spBreakAlertFx;
    window.spBreakAlertFx = function (hm) {
      const sp = S.settings.sp; const raw = sp && sp.breakMsg;
      if (raw && raw.includes(DUR)) { sp.breakMsg = W.fillBreak(raw, hm); try { return f0.apply(this, arguments); } finally { sp.breakMsg = raw; } }
      return f0.apply(this, arguments);
    };
  }
  wrapGlobal("renderAlerts", orig => function () {
    const r = orig.apply(this, arguments);
    try { $all(".alert.sp-break .w5u-brkmsg").forEach(m => { const raw = ((S.settings.sp || {}).breakMsg || "").trim(); if (raw.includes(DUR)) m.textContent = W.fillBreak(raw); }); } catch (e) {}
    return r;
  });
  wrapGlobal("spSettingsHTML", orig => function () {
    const h = orig.apply(this, arguments); const i = h.indexOf('data-k="sp.breakMsg"'); if (i < 0) return h; const j = h.indexOf("</label>", i); if (j < 0) return h;
    return h.slice(0, j + 8) + `<p class="muted w7u-small w7u-brkhint">${esc(IT("brkDur", "Tip: ${duration} in the message shows how long you have worked since your last break."))}</p>` + h.slice(j + 8);
  });

  /* ======================================================================
     4. CHECKLIST ITEMS: MOVE TO TOP / BOTTOM, ADD ITEM BELOW (Mindwtr A23)
     ====================================================================== */
  const stepsOf = () => { const t = S.tasks[S.openId]; return t ? t.steps || [] : []; };
  const newStepIds = new Set(); W.newSteps = newStepIds; // js/wave9-ui.js drops an empty one when the drawer closes (Esc)
  function focusStep(sid, grip) {
    const f = () => { const el = $1(grip ? `#drawer .w6u-grip[data-v="${CSS.escape(sid)}"]` : `#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (el && document.activeElement !== el) el.focus(); };
    f(); setTimeout(f, 0); setTimeout(f, 60);
  }
  const say = msg => { const l = $1("#w6uLive") || $1("#w7uLive"); if (l) l.textContent = msg; };
  function stepAction(sid, what, focusGrip) {
    const t = S.tasks[S.openId]; if (!t) return false; const st = t.steps || []; const i = st.findIndex(s => s.id === sid); if (i < 0) return false;
    // keep text typed but not yet saved
    const inp = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (inp && inp.value !== st[i].text) t.steps[i] = Object.assign({}, st[i], { text: inp.value });
    closeStepMenu();
    if (what === "below") {
      const id = newId(); const ns = t.steps.slice(); ns.splice(i + 1, 0, { id, text: "", done: false }); newStepIds.add(id);
      updateTask(t.id, { steps: ns }); if (typeof renderDrawer === "function") renderDrawer(); focusStep(id, false);
      say(IT("stepAdded", "New item added below")); return true;
    }
    const to = what === "top" ? 0 : st.length - 1; if (to === i) { focusStep(sid, focusGrip); return false; }
    const moved = window.W6U && W6U.moveStep ? W6U.moveStep(t.id, sid, to) : false;
    if (moved) { focusStep(sid, focusGrip); say(what === "top" ? IT("stepTop", "Moved to the top") : IT("stepBottom", "Moved to the bottom")); }
    return moved;
  }
  W.stepAction = stepAction;
  let menuSid = null; // open menu survives drawer re-renders (debounced saves re-render the drawer)
  function closeStepMenu(refocus) { menuSid = null; const m = $1("#drawer .w7u-stepmenu"); if (!m) return; const sid = m.dataset.sid; m.remove(); const b = sid && $1(`#drawer .w7u-stepmore[data-v="${CSS.escape(sid)}"]`); if (b) { b.setAttribute("aria-expanded", "false"); if (refocus) b.focus(); } }
  function openStepMenu(btn, keep) {
    const sid = btn.dataset.v; const was = $1("#drawer .w7u-stepmenu"); const same = was && was.dataset.sid === sid; if (!keep) { closeStepMenu(); if (same) return; }
    const st = stepsOf(); const i = st.findIndex(s => s.id === sid); if (i < 0) return;
    const item = (v, label, key, dis) => `<button type="button" role="menuitem" class="w7u-smi" data-act="w7u-step-do" data-v="${v}" data-sid="${esc(sid)}" ${dis ? 'aria-disabled="true" disabled' : ""}><span>${esc(label)}</span><span class="muted mono w7u-key">${esc(key)}</span></button>`;
    btn.insertAdjacentHTML("afterend", `<div class="w7u-stepmenu" role="menu" data-sid="${esc(sid)}" aria-label="${esc(IT("stepMenu", "Checklist item actions"))}">${item("top", IT("mTop", "Move to top"), "Alt+Shift+↑", i === 0)}${item("bottom", IT("mBottom", "Move to bottom"), "Alt+Shift+↓", i === st.length - 1)}${item("below", IT("mBelow", "Add item below"), "Alt+Enter")}</div>`);
    btn.setAttribute("aria-expanded", "true"); menuSid = sid;
    const items = $all("#drawer .w7u-stepmenu .w7u-smi:not([disabled])"); const f = items[keep && keep.idx >= 0 ? Math.min(keep.idx, items.length - 1) : 0]; if (f && (!keep || keep.focus)) f.focus();
  }
  ACT["w7u-step-menu"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); openStepMenu(el); };
  ACT["w7u-step-do"] = (el, e) => { if (e && e.stopPropagation) e.stopPropagation(); stepAction(el.dataset.sid, el.dataset.v, false); };
  function decorateStepMenus() {
    $all("#drawer .steps > .step[data-w6u-sid]").forEach(el => {
      if (el.querySelector(".w7u-stepmore")) return; const sid = el.dataset.w6uSid; const del = el.querySelector('[data-act="del-step"]');
      const b = `<button type="button" class="icon-btn sm w7u-stepmore" data-act="w7u-step-menu" data-v="${esc(sid)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(IT("stepMore", "More actions for this item"))}" title="${esc(IT("stepMoreT", "Move to top or bottom, add an item below"))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg></button>`;
      if (del) del.insertAdjacentHTML("beforebegin", b); else el.insertAdjacentHTML("beforeend", b);
    });
  }
  wrapGlobal("renderDrawer", orig => function () {
    const ae = document.activeElement; const inMenu = !!(ae && ae.closest && ae.closest("#drawer .w7u-stepmenu")); const idx = inMenu ? $all("#drawer .w7u-stepmenu .w7u-smi:not([disabled])").indexOf(ae) : -1; const sid = menuSid;
    const r = orig.apply(this, arguments);
    try { decorateStepMenus(); if (sid && !$1("#drawer .w7u-stepmenu")) { const b = $1(`#drawer .w7u-stepmore[data-v="${CSS.escape(sid)}"]`); if (b) openStepMenu(b, { idx, focus: inMenu }); else menuSid = null; } } catch (e) { console.error(e); }
    return r;
  });
  // Keys (window capture: before the one-step Alt+↑/↓ move in js/wave6-ui.js)
  window.addEventListener("keydown", e => {
    const el = e.target; if (!S.openId || !el || !el.closest) return;
    const menu = el.closest("#drawer .w7u-stepmenu");
    if (menu) {
      const items = $all(".w7u-smi:not([disabled])", menu); const k = items.indexOf(el);
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeStepMenu(true); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const n = items[(k + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); return; }
      if (e.key === "Tab") { closeStepMenu(); return; }
      return;
    }
    if (!el.closest("#drawer .steps")) return;
    const grip = el.classList && el.classList.contains("w6u-grip"); const inStep = el.dataset && el.dataset.f === "stepText";
    if (!grip && !inStep) return; const sid = grip ? el.dataset.v : el.dataset.sid;
    if (e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); e.stopImmediatePropagation(); stepAction(sid, e.key === "ArrowUp" ? "top" : "bottom", grip); return; }
    if (inStep && e.altKey && !e.shiftKey && e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); stepAction(sid, "below"); }
  }, true);
  document.addEventListener("click", e => { const m = $1("#drawer .w7u-stepmenu"); if (m && !e.target.closest(".w7u-stepmenu, .w7u-stepmore")) closeStepMenu(); }, true);
  // An item added with "Add item below" and left empty goes away again.
  document.addEventListener("focusout", e => {
    const el = e.target; if (!el || !el.dataset || el.dataset.f !== "stepText" || !newStepIds.has(el.dataset.sid)) return;
    const sid = el.dataset.sid; setTimeout(() => {
      const t = S.tasks[S.openId]; if (!t) return; const cur = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); if (cur && document.activeElement === cur) return;
      const s = (t.steps || []).find(x => x.id === sid); newStepIds.delete(sid);
      if (s && !String((cur ? cur.value : s.text) || "").trim()) { updateTask(t.id, { steps: t.steps.filter(x => x.id !== sid) }); if (typeof renderDrawer === "function") renderDrawer(); }
    }, 0);
  });

  /* ======================================================================
     5. QUICK TOUR (Super Productivity SP-X04)
     ====================================================================== */
  const TOUR_KEY = "trellis-w7u-tour-v1";
  const narrow = () => innerWidth < 760;
  const firstVisible = sels => { for (const s of sels) { const el = typeof s === "function" ? s() : $1(s); if (el && visible(el)) return el; } return null; };
  const TOUR = () => [
    { id: "capture", title: IT("tCapT", "Capture"), text: IT("tCap", "Type a task here and press Enter. Quick add understands dates, #tags, @contexts and !priority as you type."), target: () => firstVisible(["#qaForm", "#qa", '[data-act="mp-add"]', ".magic-plus", "#tabbar"]) },
    { id: "lists", title: IT("tListsT", "Lists"), text: IT("tLists", "Inbox, Today, Upcoming and your other lists. Everything you capture lands in the Inbox until you sort it."), target: () => firstVisible(['#side .nav [data-route="inbox"]', '#side [data-route="inbox"]', "#tabbar", "#side"]) },
    { id: "sidebar", title: IT("tSideT", "Sidebar"), text: IT("tSide", "Projects, areas, tags and saved filters live in the sidebar. Drag projects to reorder them."), target: () => firstVisible(narrow() ? ['.menu-btn', '#tabbar [data-act="menu"]', "#side"] : ["#side", ".menu-btn", '#tabbar [data-act="menu"]']) },
    { id: "details", title: IT("tDetT", "Task details"), text: IT("tDet", "Click a task to open its details: dates, checklist, notes, reminders and repeats."), target: () => firstVisible(["#viewBody .row[data-id]", "#viewBody .list", "#viewBody"]) },
    { id: "search", title: IT("tSearchT", "Search"), text: IT("tSearch", "Search titles and notes, or type a filter such as due:today. Press / to jump here."), target: () => firstVisible(["#search", ".search-btn"]) },
    { id: "settings", title: IT("tSetT", "Settings"), text: IT("tSet", "Language, theme, keyboard shortcuts, sync and backups."), target: () => firstVisible([".top-settings", '#side [data-route="settings"]', '#tabbar [data-act="menu"]']), more: true },
    { id: "help", title: IT("tHelpT", "Help"), text: IT("tHelp", "Keyboard shortcuts and this tour are under Help (?). Open it any time to see the tour again."), target: () => firstVisible(['.top [data-act="help"]', '[data-act="help"]', '#tabbar [data-act="menu"]']), more: true },
  ].reduce((out, st, i, all) => { out.push(st); (typeof window.tourExtraSteps === "function" ? window.tourExtraSteps(firstVisible, narrow) : []).filter(x => x.after === st.id).forEach(x => out.push(x)); return out; }, []); // wave 9 adds time tracking and Planner after "details" (js/wave9-ui.js)
  W.TOUR = TOUR;
  const TS = { on: false, i: 0, back: null };
  function tourPlace() {
    const box = $1("#w7u-tour"); if (!box) return; const steps = TOUR(); const st = steps[TS.i]; if (!st) return;
    const target = st.target(); const spot = $1("#w7u-tour-spot"), card = $1("#w7u-tour-card");
    const M = 16, vw = document.documentElement.clientWidth, vh = innerHeight;
    if (target) {
      try { target.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {}
      const r = target.getBoundingClientRect(); const pad = 4;
      const x = Math.max(2, r.left - pad), y = Math.max(2, r.top - pad), w = Math.min(vw - 4, r.right + pad) - x, h = Math.min(vh - 4, r.bottom + pad) - y;
      Object.assign(spot.style, { display: "block", left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" });
      box.classList.remove("w7u-tour-center");
      const cw = Math.min(340, vw - 2 * M); card.style.width = cw + "px"; const ch = card.offsetHeight || 180;
      let top = r.bottom + 12; if (top + ch > vh - M) top = r.top - ch - 12; if (top < M) top = Math.max(M, Math.min(vh - ch - M, r.top + 12));
      const rtl = document.documentElement.dir === "rtl";
      let left = rtl ? r.right - cw : r.left; left = Math.max(M, Math.min(vw - cw - M, left));
      Object.assign(card.style, { left: left + "px", top: top + "px" });
      box.dataset.target = st.id;
    } else {
      spot.style.display = "none"; box.classList.add("w7u-tour-center"); const cw = Math.min(340, vw - 2 * M); card.style.width = cw + "px";
      Object.assign(card.style, { left: Math.round((vw - cw) / 2) + "px", top: Math.max(M, Math.round((vh - (card.offsetHeight || 180)) / 2)) + "px" });
      box.dataset.target = "";
    }
  }
  function tourRender() {
    const steps = TOUR(); const st = steps[TS.i]; const card = $1("#w7u-tour-card"); if (!card || !st) return;
    const last = TS.i === steps.length - 1;
    card.innerHTML = `<p class="w7u-tour-n muted">${esc(IT("tStep", "Step {n} of {count}", { n: TS.i + 1, count: steps.length }))}</p><h2 id="w7u-tour-h">${esc(st.title)}</h2><p id="w7u-tour-p">${esc(st.text)}${st.more && (st.target() || {}).closest && st.target().closest("#tabbar") ? " " + esc(IT("tPhoneMore", "On a small screen, open More to find it.")) : ""}</p>
      <div class="w7u-tour-btns"><button type="button" class="btn sm w7u-tour-skip" data-act="w7u-tour" data-v="skip">${esc(last ? IT("tClose", "Close") : IT("tSkip", "Skip tour"))}</button><span class="w7u-tour-sp"></span>${TS.i ? `<button type="button" class="btn sm" data-act="w7u-tour" data-v="back">${esc(IT("tBack", "Back"))}</button>` : ""}<button type="button" class="btn sm primary w7u-tour-next" data-act="w7u-tour" data-v="next">${esc(last ? IT("tDone", "Done") : IT("tNext", "Next"))}</button></div>`;
    tourPlace();
    const nb = $1("#w7u-tour-card .w7u-tour-next"); if (nb) nb.focus();
  }
  function startTour(from) {
    if (TS.on) endTour(false);
    if (typeof closeModal === "function" && $1("#modalWrap") && !$1("#modalWrap").hidden) closeModal();
    if (typeof S !== "undefined" && S.ui) { const mw = $1("#side"); if (mw && document.body.classList.contains("side-open")) document.body.classList.remove("side-open"); }
    TS.on = true; TS.i = 0; TS.back = document.activeElement && document.activeElement !== document.body ? document.activeElement : null; TS.from = from || "help";
    const d = document.createElement("div"); d.id = "w7u-tour"; d.className = "w7u-tour";
    d.innerHTML = `<div class="w7u-tour-back" data-act="w7u-tour" data-v="noop"></div><div id="w7u-tour-spot" class="w7u-tour-spot" aria-hidden="true"></div><div id="w7u-tour-card" class="w7u-tour-card" role="dialog" aria-modal="true" aria-labelledby="w7u-tour-h" aria-describedby="w7u-tour-p"></div>`;
    document.body.appendChild(d); tourRender();
    lsSet(TOUR_KEY, { seen: Date.now() });
  }
  function endTour(restore = true) {
    const d = $1("#w7u-tour"); if (d) d.remove(); const was = TS.on; TS.on = false;
    if (was && restore) { const b = TS.back; if (b && b.isConnected && b.focus) b.focus(); else { const h = $1('.top [data-act="help"]'); if (h) h.focus(); } }
  }
  W.startTour = startTour; W.endTour = endTour; window.startQuickTour = startTour;
  ACT["w7u-tour"] = (el, e, c) => {
    const v = c.v; const n = TOUR().length;
    if (v === "noop") return;
    if (v === "start") { if (typeof closeModal === "function") closeModal(); setTimeout(() => startTour("help"), 0); return; }
    if (v === "skip") return endTour();
    if (v === "back") { TS.i = Math.max(0, TS.i - 1); return tourRender(); }
    if (v === "next") { if (TS.i >= n - 1) return endTour(); TS.i++; return tourRender(); }
  };
  window.addEventListener("keydown", e => {
    if (!TS.on) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); endTour(); return; }
    if (e.key === "Tab") { // keep focus inside the tour card
      const f = $all("#w7u-tour-card button:not([disabled])"); if (!f.length) return; const i = f.indexOf(document.activeElement);
      e.preventDefault(); e.stopImmediatePropagation(); (f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length] || f[0]).focus(); return;
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const fwd = (e.key === "ArrowRight") !== (document.documentElement.dir === "rtl"); e.preventDefault(); e.stopImmediatePropagation(); ACT["w7u-tour"](null, e, { v: fwd ? "next" : "back" }); return; }
    if (!e.target || !e.target.closest || !e.target.closest("#w7u-tour")) { e.stopImmediatePropagation(); if (e.key !== "Enter" && e.key !== " ") e.preventDefault(); }
  }, true);
  window.addEventListener("resize", () => { if (TS.on) tourPlace(); });
  document.addEventListener("scroll", () => { if (TS.on) tourPlace(); }, true);
  // Help (?) gets a "Quick tour" button; the command palette a "Quick tour" command.
  wrapGlobal("helpModal", orig => function () {
    const r = orig.apply(this, arguments);
    try {
      const m = $1("#modalWrap .modal") || $1("#modalWrap"); if (m && !m.querySelector(".w7u-tourbtn")) {
        const h2 = m.querySelector("h2"); const html = `<div class="w7u-tourbtn"><button type="button" class="btn sm" data-act="w7u-tour" data-v="start">${esc(IT("tOpen", "Quick tour"))}</button><span class="muted w7u-small">${esc(IT("tOpenSub", "A short walk through capture, lists, the sidebar, details, search and settings."))}</span></div>`;
        if (h2) h2.insertAdjacentHTML("afterend", html); else m.insertAdjacentHTML("afterbegin", html);
      }
    } catch (e) { console.error(e); }
    return r;
  });
  window.PAL_EXTRA = (window.PAL_EXTRA || []).concat([{ group: "Help", label: () => IT("tOpen", "Quick tour"), hint: () => IT("tPalHint", "Getting started"), run: () => setTimeout(() => startTour("palette"), 0) }]);
  // First run: an empty library on a device that has not seen the tour (not under automation unless asked).
  function maybeAutoTour() {
    try {
      if (TS.on || lsGet(TOUR_KEY, null)) return; if (navigator.webdriver && !window.W7U_TOUR_AUTO) return;
      if (S.settings && S.settings.tourOff) return;
      const any = Object.values(S.tasks || {}).some(t => !t.deletedAt) || Object.values(S.projects || {}).some(p => !p.deletedAt); if (any) return;
      if ($1("#modalWrap") && !$1("#modalWrap").hidden) return;
      startTour("first-run");
    } catch (e) {}
  }
  W.maybeAutoTour = maybeAutoTour;
  (function waitReady(n) { if (typeof S !== "undefined" && S.ready) setTimeout(maybeAutoTour, 700); else if (n < 200) setTimeout(() => waitReady(n + 1), 100); })(0);

  /* ======================================================================
     6. TEMPLATE GALLERY (Todoist #147)
     ====================================================================== */
  const D0 = "2000-01-03"; // reference Monday for the relative dates of dated gallery templates
  const dAt = n => (typeof Template !== "undefined" ? Template.pure.addD(D0, n) : D0);
  const G = (k, fb) => IT("g." + k, fb);
  function galleryTemplates() {
    const mk = (id, name, notes, sections, tasks, dated) => {
      const secs = sections.map((s, i) => ({ key: "s" + i, name: s }));
      const ts = tasks.map((x, i) => ({ key: "k" + i, parent: x.parent != null ? "k" + x.parent : null, section: x.sec != null ? "s" + x.sec : null, f: Object.assign({ title: x.title, status: "next" }, x.steps ? { steps: x.steps } : {}, x.notes ? { notes: x.notes } : {}, x.due != null ? { due: dAt(x.due) } : {}, x.rec ? { recurrence: x.rec } : {}, x.est ? { estimate: x.est } : {}) }));
      const dues = ts.map(x => x.f.due).filter(Boolean).sort();
      return { id: "gallery-" + id, gallery: true, kind: "project", name, ref: dated ? { first: D0, lastDue: dues[dues.length - 1] || null } : { first: null, lastDue: null }, project: { name, notes, flow: "parallel", tags: [], start: null, due: null, sections: secs }, tasks: ts };
    };
    return [
      mk("weekly", G("weekly", "Weekly review"), G("weeklyN", "A recurring checklist to get clear, get current and get creative (GTD)."), [G("wClear", "Get clear"), G("wCurrent", "Get current"), G("wCreative", "Get creative")], [
        { title: G("w1", "Collect loose papers and notes"), sec: 0 }, { title: G("w2", "Empty the inbox"), sec: 0, steps: [G("w2a", "Email"), G("w2b", "Messages"), G("w2c", "Notes app")] },
        { title: G("w3", "Review the past week's calendar"), sec: 1 }, { title: G("w4", "Review the coming two weeks"), sec: 1 }, { title: G("w5", "Review the Waiting list"), sec: 1 }, { title: G("w6", "Review each project and its next action"), sec: 1 },
        { title: G("w7", "Review Someday / Maybe"), sec: 2 }, { title: G("w8", "Note new ideas and projects"), sec: 2 },
      ]),
      mk("trip", G("trip", "Trip planning"), G("tripN", "Dates count back from the day you leave, set when you create the project."), [G("tBook", "Book"), G("tPrep", "Prepare"), G("tPack", "Pack")], [
        { title: G("t1", "Book flights or trains"), sec: 0, due: 0 }, { title: G("t2", "Book accommodation"), sec: 0, due: 2 }, { title: G("t3", "Check passport and visas"), sec: 1, due: 3 },
        { title: G("t4", "Arrange travel insurance"), sec: 1, due: 7 }, { title: G("t5", "Plan the itinerary"), sec: 1, due: 10 }, { title: G("t6", "Pack"), sec: 2, due: 20, steps: [G("t6a", "Documents and cards"), G("t6b", "Chargers and adapters"), G("t6c", "Clothes"), G("t6d", "Toiletries and medicine")] },
        { title: G("t7", "Check in online"), sec: 2, due: 20 },
      ], true),
      mk("move", G("move", "Moving house"), G("moveN", "From giving notice to unpacking. Dates follow the start date you choose."), [G("mBefore", "Before the move"), G("mDay", "Moving day"), G("mAfter", "After the move")], [
        { title: G("m1", "Give notice or set the sale date"), sec: 0, due: 0 }, { title: G("m2", "Get quotes from movers"), sec: 0, due: 3 }, { title: G("m3", "Declutter and donate"), sec: 0, due: 10 },
        { title: G("m4", "Order boxes and packing tape"), sec: 0, due: 14 }, { title: G("m5", "Change address"), sec: 0, due: 21, steps: [G("m5a", "Bank"), G("m5b", "Employer"), G("m5c", "Doctor and dentist"), G("m5d", "Post forwarding")] },
        { title: G("m6", "Set up internet and utilities"), sec: 0, due: 24 }, { title: G("m7", "Take meter readings"), sec: 1, due: 30 }, { title: G("m8", "Hand over the keys"), sec: 1, due: 30 },
        { title: G("m9", "Unpack the essentials box"), sec: 2, due: 31 }, { title: G("m10", "Register with local services"), sec: 2, due: 37 },
      ], true),
      mk("launch", G("launch", "Product launch"), G("launchN", "Plan, build, launch and follow up. Dates lead up to launch day."), [G("lPlan", "Plan"), G("lBuild", "Build"), G("lLaunch", "Launch"), G("lFollow", "Follow up")], [
        { title: G("l1", "Define goals and success metrics"), sec: 0, due: 0 }, { title: G("l2", "Pick the launch date and channels"), sec: 0, due: 2 }, { title: G("l3", "Write the announcement"), sec: 1, due: 10 },
        { title: G("l4", "Prepare screenshots and demo"), sec: 1, due: 12 }, { title: G("l5", "Update the website and docs"), sec: 1, due: 14 }, { title: G("l6", "Final checks"), sec: 2, due: 20, steps: [G("l6a", "Pricing and sign-up"), G("l6b", "Support ready"), G("l6c", "Analytics")] },
        { title: G("l7", "Publish and share"), sec: 2, due: 21 }, { title: G("l8", "Collect feedback"), sec: 3, due: 24 }, { title: G("l9", "Review the metrics"), sec: 3, due: 35 },
      ], true),
      mk("reading", G("reading", "Reading list"), G("readingN", "Books to read, in progress and finished. Add one task per book."), [G("rToRead", "To read"), G("rReading", "Reading"), G("rDone", "Finished")], [
        { title: G("r1", "Add the next book you want to read"), sec: 0, notes: G("r1n", "Author, where to get it, who recommended it.") }, { title: G("r2", "Pick a book to start this week"), sec: 1 }, { title: G("r3", "Write a short note on the last book you finished"), sec: 2 },
      ]),
    ];
  }
  W.galleryTemplates = galleryTemplates;
  const galById = id => galleryTemplates().find(t => t.id === id);
  const gSum = t => { const s = typeof Template !== "undefined" ? Template.pure.summary(t) : { tasks: t.tasks.length, sections: 0 }; return IT("gSum", "{tasks} tasks · {sections} sections", { tasks: s.tasks, sections: s.sections }); };
  function galleryHTML() {
    return `<section class="w7u-gal" aria-labelledby="w7u-gal-h"><h2 id="w7u-gal-h" class="w7u-gal-h">${esc(IT("galTitle", "Template gallery"))}</h2><p class="muted w7u-small">${esc(IT("galSub", "Ready-made projects. Use one as it is, or save a copy to your templates and change it."))}</p>
      <div class="w7u-gal-grid">${galleryTemplates().map(t => `<div class="card w7u-gal-card" data-gal="${esc(t.id)}"><b>${esc(t.name)}</b><p class="muted w7u-small">${esc(t.project.notes)}</p><p class="muted w7u-small mono">${esc(gSum(t))}</p>
        <div class="w7u-gal-acts"><button type="button" class="btn sm primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${ic("plus")}${esc(IT("galUse", "Use template"))}</button><button type="button" class="btn sm" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${ic("copy")}${esc(IT("galCopy", "Save a copy"))}</button></div></div>`).join("")}</div></section>`;
  }
  W.galleryHTML = galleryHTML;
  if (BODY.templates) { const b0 = BODY.templates; BODY.templates = function () { return b0.apply(this, arguments) + galleryHTML(); }; }
  function galleryModal() {
    openModal(`<h2>${esc(IT("galTitle", "Template gallery"))}</h2><p class="sub">${esc(IT("galPick", "Pick a ready-made project."))}</p><div class="stack w7u-gal-pick">${galleryTemplates().map(t => `<button type="button" class="choice" data-act="w7u-gal-use" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="muted">${esc(gSum(t))}</span></button>`).join("")}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  }
  W.galleryModal = galleryModal;
  ACT["w7u-gallery"] = () => galleryModal();
  ACT["w7u-gal-use"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const dated = !!t.ref.first;
    openModal(`<h2>${esc(IT("galUseT", "Use “{name}”", { name: t.name }))}</h2><p class="sub">${esc(gSum(t))}</p><form class="stack" data-form="w7u-gal" data-id="${esc(t.id)}" autocomplete="off">
      <label class="lbl">${esc(IT("galName", "Project name"))}<input class="ctl" name="name" value="${esc(t.name)}" required maxlength="200"></label>
      ${dated ? `<label class="lbl">${esc(IT("galStart", "Start on"))}<input class="ctl" type="date" name="anchor" value="${esc(today())}" required></label><p class="muted w7u-small">${esc(IT("galDates", "Due dates keep their spacing from this day."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("galCreate", "Create project"))}</button></div></form>`);
  };
  ACT["form:w7u-gal"] = f => {
    const t = galById(f.dataset.id); if (!t || typeof window.applyTemplate !== "function") return closeModal();
    const r = window.applyTemplate(t, { name: f.name.value.trim() || t.name, anchor: f.anchor ? f.anchor.value || null : null, kind: "start" }); closeModal();
    toast(IT("galMade", "Created “{name}” from the gallery", { name: r.project ? r.project.name : t.name }), () => { r.made.forEach(x => purgeTask(x.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); });
    if (r.project) go("project-" + r.project.id);
  };
  ACT["w7u-gal-copy"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const copy = JSON.parse(JSON.stringify(t)); delete copy.gallery; copy.id = newId(); copy.createdAt = copy.updatedAt = Date.now();
    S.settings.templates = (S.settings.templates || []).concat([copy]); saveSettings(); scheduleRender();
    toast(IT("galCopied", "Saved “{name}” to your templates", { name: t.name }));
  };
  // "Template gallery" next to "From template…" in the New project dialog and in the project template picker.
  const np0 = ACT["new-project"];
  if (np0) ACT["new-project"] = function () { const r = np0.apply(this, arguments); try { const b = $1("#modalWrap .tpl-npbtn"); if (b && !b.querySelector(".w7u-galbtn")) b.insertAdjacentHTML("beforeend", ` <button type="button" class="btn sm w7u-galbtn" data-act="w7u-gallery">${ic("copy")}${esc(IT("galTitle", "Template gallery"))}</button>`); } catch (e) {} return r; };
  const tp0 = ACT["tpl-pick"];
  if (tp0) ACT["tpl-pick"] = function (el) { const r = tp0.apply(this, arguments); try { const kind = el && el.dataset ? el.dataset.v || "" : ""; const rb = $1("#modalWrap .row-btns"); if (kind !== "task" && rb && !$1("#modalWrap .w7u-galbtn")) rb.insertAdjacentHTML("afterbegin", `<button type="button" class="btn w7u-galbtn" data-act="w7u-gallery">${esc(IT("galTitle", "Template gallery"))}</button>`); } catch (e) {} return r; };

  /* ======================================================================
     7. MOVE STARRED (IMPORTANT) TASKS TO THE TOP (Microsoft To Do #77)
     ====================================================================== */
  const starTop = () => !!S.settings.starredTop;
  wrapGlobal("nestedRowsHTML", orig => function (ts, o) {
    try {
      if (starTop() && Array.isArray(ts) && ts.length > 1 && S.route !== "important") {
        const up = [], rest = []; ts.forEach(t => ((t && t.starred && !(typeof isDoneStatus === "function" ? isDoneStatus(t) : t.status === "done")) ? up : rest).push(t));
        if (up.length && rest.length) ts = up.concat(rest);
      }
    } catch (e) {}
    return orig.call(this, ts, o);
  });

  /* ======================================================================
     8. QUICK OPEN: RECENT PLACES FIRST WHEN THE QUERY IS EMPTY (OmniFocus)
     ====================================================================== */
  const RECENT_KEY = "trellis-w7u-recent-v1";
  const recents = () => { const v = lsGet(RECENT_KEY, []); return Array.isArray(v) ? v : []; };
  window.qoRecentRank = route => { const i = recents().indexOf(route); return i < 0 ? 1e9 : i; };
  let lastRoute = null;
  AFTER.push(() => {
    const r = String(S.route || ""); if (r === lastRoute) return; lastRoute = r;
    if (!/^(project-|tag-|filter-)/.test(r) && !["inbox", "projects", "contexts", "forecast", "important", "review-home", "next", "waiting", "someday", "calendar", "history", "summary"].includes(r)) return;
    lsSet(RECENT_KEY, [r].concat(recents().filter(x => x !== r)).slice(0, 12));
  });

  /* ======================================================================
     9. THINGS: NESTING NEEDS A SHORT HOVER (OR ALT); CONVERT-TO-PROJECT DEFAULT EXPLAINED
     ====================================================================== */
  const NEST_MS = 600;
  const sd = { id: null, el: null, since: 0, timer: null };
  const middle = (el, e) => { const r = el.getBoundingClientRect(); const y = e.clientY - r.top; return y >= r.height * 0.3 && y <= r.height * 0.7; };
  const clearHints = () => $all("#side .w7u-sd-wait").forEach(x => x.classList.remove("w7u-sd-wait"));
  window.addEventListener("dragstart", e => { const el = e.target.closest && e.target.closest(".pnav[data-proj-drag]"); sd.id = el ? el.dataset.projDrag : null; sd.el = null; }, true);
  window.addEventListener("dragover", e => {
    if (!sd.id) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]");
    if (!el || el.dataset.projDrag === sd.id) { sd.el = null; clearHints(); return; }
    if (sd.el !== el) { sd.el = el; sd.since = Date.now(); clearHints(); }
    if (e.altKey || !middle(el, e)) { el.classList.remove("w7u-sd-wait"); return; } // edges: reorder (js/wave6-ui.js); Alt: nest now
    if (Date.now() - sd.since >= NEST_MS) { el.classList.remove("w7u-sd-wait"); return; } // hovered long enough: nesting offered (dashed outline)
    // not yet: show the reorder line for the nearer half, plus a "hold to nest" hint
    e.preventDefault(); e.stopImmediatePropagation();
    $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in, #side .pj-over").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in", "pj-over"));
    const r = el.getBoundingClientRect(); el.classList.add(e.clientY - r.top < r.height / 2 ? "w6u-sd-before" : "w6u-sd-after", "w7u-sd-wait");
    try { e.dataTransfer.dropEffect = "move"; } catch (err) {}
    clearTimeout(sd.timer); sd.timer = setTimeout(() => { if (sd.el === el && el.classList.contains("w7u-sd-wait")) { el.classList.remove("w6u-sd-before", "w6u-sd-after", "w7u-sd-wait"); el.classList.add("w6u-sd-in"); } }, NEST_MS + 20);
  }, true);
  window.addEventListener("drop", e => {
    if (!sd.id) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearTimeout(sd.timer); clearHints();
    if (!el || el.dataset.projDrag === sd.id || e.altKey || !middle(el, e)) return;
    const dwell = sd.el === el ? Date.now() - sd.since : 0; if (dwell >= NEST_MS) return; // nest (js/projects/project-pages.js)
    e.preventDefault(); e.stopImmediatePropagation();
    $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in, .pj-over").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in", "pj-over"));
    const r = el.getBoundingClientRect(); const id = sd.id; sd.id = null;
    if (window.W6U && W6U.sideReorder) W6U.sideReorder(id, el.dataset.projDrag, e.clientY - r.top >= r.height / 2);
  }, true);
  window.addEventListener("dragend", () => { sd.id = null; sd.el = null; clearTimeout(sd.timer); clearHints(); }, true);
  AFTER.push(() => { $all("#side [data-proj-drag]").forEach(el => { const h = IT("sideHold", "Hold to make a sub-project"); if (el.getAttribute("data-w7u-hold") !== h) el.setAttribute("data-w7u-hold", h); }); });
  // Convert to project: say where the default comes from.
  if (ACT["d-to-project"]) {
    const c0 = ACT["d-to-project"];
    ACT["d-to-project"] = function () {
      const r = c0.apply(this, arguments);
      try {
        const x = $1('#modalWrap input[name="expand"]'); const lab = x && x.closest("label");
        if (lab && !$1("#modalWrap .w7u-tpdef")) {
          const v = S.settings.toProjExpand; const things = S.settings.keyPreset === "things";
          const why = v === "on" ? IT("tpDefOn", "On by default (your setting).") : v === "off" ? IT("tpDefOff", "Off by default (your setting).") : things ? IT("tpDefThings", "On by default because you use the Things keys.") : IT("tpDefMw", "Off by default (Mindwtr); on by default with the Things keys.");
          lab.insertAdjacentHTML("afterend", `<p class="muted w7u-small w7u-tpdef">${esc(why)} <button type="button" class="linkbtn w7u-link" data-act="w7u-tp-set">${esc(IT("tpChange", "Change the default"))}</button></p>`);
        }
      } catch (e) {}
      return r;
    };
  }
  ACT["w7u-tp-set"] = () => { if (typeof closeModal === "function") closeModal(); go("settings/general"); setTimeout(() => { const s = $1('#viewBody select[data-k="toProjExpand"]'); if (s) { try { s.scrollIntoView({ block: "center" }); } catch (e) {} s.focus(); } }, 120); };

  /* ======================================================================
     SETTINGS
     ====================================================================== */
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w7u-wk", title: () => IT("wkTitle", "Week numbers"), html: () => {
      const cur = wkMode(); const opts = [["iso", IT("wkIso", "ISO 8601 (weeks start on Monday)")], ["locale", IT("wkLocale", "By language and region")], ["off", IT("wkOff", "Don't show week numbers")]];
      return `<label class="lbl">${esc(IT("wkLabel", "Show week numbers in the calendar"))}<select class="ctl sm" data-act-change="w7u-wk" style="max-width:320px">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted w7u-small">${esc(IT("wkSub", "Shown beside each row of the month view, in the week and day views and in the schedule."))}</p>`;
    } });
    cat("w7u-wk", "calendar");
    SETTINGS_SECTIONS.push({ id: "w7u-star", title: () => IT("starTitle", "Starred tasks"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w7u-set" data-k="starredTop" ${starTop() ? "checked" : ""}><span>${esc(IT("starTop", "Move starred (important) tasks to the top of lists"))}<div class="sub">${esc(IT("starSub", "Starred tasks show first; the rest keep their order below."))}</div></span></label>` });
    cat("w7u-star", "general");
  }
  ACT["w7u-wk"] = el => { if (el.value === "iso") delete S.settings.calWeekNumbers; else S.settings.calWeekNumbers = el.value; saveSettings(); scheduleRender(); };
  ACT["w7u-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); scheduleRender(); };

  const live = () => { if ($1("#w7uLive") || !document.body) return; const d = document.createElement("div"); d.id = "w7uLive"; d.className = "w6u-sr"; d.setAttribute("aria-live", "polite"); document.body.appendChild(d); };
  live();

  addStyle(`
  .w7u-small{font-size:12.5px;margin:4px 0}
  .w7u-wknum{font-size:10.5px;color:var(--muted);font-family:var(--f-mono);line-height:1.2;white-space:nowrap}
  .tc-cell{position:relative}
  .w7u-wk-m{position:absolute;top:6px;inset-inline-end:5px;pointer-events:none}
  .tc-wk-head > .tc-gut:first-child{display:flex;align-items:center;justify-content:center}
  .w7u-wk-a{margin-inline-start:6px;vertical-align:middle}
  .tc-ag-holonly .list:empty{display:none}
  .w7u-ln{text-decoration:underline;text-underline-offset:2px}
  .tc-chip .w6u-md code,.g-lbl .w6u-md code,.tc-bt .w6u-md code{font-family:var(--f-mono);font-size:.92em;background:var(--surface-2);padding:0 3px;border-radius:3px}
  #drawer .steps > .step{position:relative}
  .w7u-stepmore{flex:none;color:var(--muted)}
  .w7u-stepmenu{position:absolute;z-index:30;top:100%;inset-inline-end:0;min-width:200px;max-width:calc(100vw - 32px);background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;display:flex;flex-direction:column}
  .w7u-smi{display:flex;justify-content:space-between;gap:12px;align-items:center;background:none;border:0;color:var(--fg);font:inherit;padding:7px 9px;border-radius:7px;text-align:start;cursor:pointer}
  .w7u-smi:hover,.w7u-smi:focus-visible{background:var(--accent-soft)} .w7u-smi[disabled]{opacity:.45;cursor:default}
  .w7u-key{font-size:11px}
  .w7u-tour{position:fixed;inset:0;z-index:1000}
  .w7u-tour-back{position:absolute;inset:0;background:transparent}
  .w7u-tour.w7u-tour-center .w7u-tour-back{background:rgba(0,0,0,.45)}
  .w7u-tour-spot{position:fixed;border-radius:10px;box-shadow:0 0 0 2px var(--accent),0 0 0 9999px rgba(0,0,0,.45);pointer-events:none;transition:all .18s ease}
  .w7u-tour-card{position:fixed;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);padding:14px 16px;max-width:calc(100vw - 32px);box-sizing:border-box}
  .w7u-tour-card h2{margin:2px 0 6px;font-size:17px;font-family:var(--f-display)} .w7u-tour-card p{margin:0 0 10px;overflow-wrap:anywhere}
  .w7u-tour-n{font-size:12px}
  .w7u-tour-btns{display:flex;gap:6px;align-items:center;flex-wrap:wrap} .w7u-tour-sp{flex:1}
  @media (prefers-reduced-motion: reduce){.w7u-tour-spot{transition:none}}
  .w7u-tourbtn{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px}
  .w7u-gal{margin-top:18px} .w7u-gal-h{font-size:16px;margin:0 0 2px;font-family:var(--f-display)}
  .w7u-gal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:10px;margin-top:8px}
  .w7u-gal-card{display:flex;flex-direction:column;gap:2px;min-width:0} .w7u-gal-card b{overflow-wrap:anywhere}
  .w7u-gal-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .w7u-gal-pick .choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:start}
  .tpl-npbtn{display:flex;gap:6px;flex-wrap:wrap}
  #side .pnav.w7u-sd-wait{position:relative}
  #side .pnav.w7u-sd-wait::after{content:attr(data-w7u-hold);position:absolute;inset-inline-end:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--muted);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  .w7u-link{background:none;border:0;padding:0;color:var(--accent);text-decoration:underline;cursor:pointer;font:inherit}
  `);

  return W;
})();
if (typeof module !== "undefined") module.exports = Wave7UI;
