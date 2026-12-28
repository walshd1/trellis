/* Note templates ({{date}} … {{cursor}}, a default per note type) and daily notes with their day view (NoteTemplates: merged test hook; prefix w11n). */
"use strict";
const NoteTemplates = (() => {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof S === "undefined" || typeof ACT === "undefined" || typeof AFP === "undefined" || !AFP.create) return { core: WikiLinks };
  const C = WikiLinks;
  const IT = LXP("w11n.");
  /** @type {any} open namespace: other code adds members (window.NoteTemplates is any in app/types/globals.d.ts) */ const W = window.NoteTemplates = { core: C, test: {} };
  const $q = $; // core.js
  const $qa = $$;
  const ZKo = () => (window.ZK && typeof ZK.on === "function" ? ZK : null);
  const zkOn = () => { const z = ZKo(); return !!(z && z.on()); };
  const isNote = ZK.isNote; // js/notes/zettel.js
  const titleOf = p => (AFP.titleOf ? AFP.titleOf(p) : (p && p.title) || "");
  const lang = () => { try { return (typeof I18n !== "undefined" && I18n.lang) || document.documentElement.lang || "en"; } catch (e) { return "en"; } };
  const now = wallNow, todayYmd = today; // core.js
  const ymdOf = ymd; // core.js (Engine.ymd)
  const dateOfYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const shiftDay = (s, n) => { const d = dateOfYmd(s); d.setDate(d.getDate() + n); return ymdOf(d); };
  const TYPES = ["fleeting", "literature", "permanent", "structure"];
  const AT = LXP("afp."); // reuse js/notes/pages.js strings
  const ZT = LXP("zk."); // reuse js/notes/zettel.js strings
  /** A slip-box note type's label (fleeting, literature, permanent, structure). */
  const typeLabel = t => ({ fleeting: ZT("tFleeting", "Fleeting"), literature: ZT("tLiterature", "Literature"), permanent: ZT("tPermanent", "Permanent"), structure: ZT("tStructure", "Structure") }[t] || t);
  const flush = () => { if (window.PagesStore && PagesStore.flush) PagesStore.flush(); };
  const curPid = () => (/^page-(.+)$/.exec(String(S.route || "")) || [])[1] || null;
  /** The id of the page whose document holds the editor (or any element) ed, or null. */
  const pidOf = ed => { const d = ed.closest(".afp-doc[data-afp-page]"); return d ? d.dataset.afpPage : null; };
  if (typeof ICONS === "object") Object.assign(ICONS, { w11nday: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3v3H8z"/>' });

  /* ======================================================================
     TEMPLATES
     ====================================================================== */
  const pagesNow = () => AFP.pages();
  /** The open workspace's container page for templates / daily notes (made on first use, collapsed in the tree). */
  function boxOf(flag, title, icon, init) {
    let b = pagesNow().find(p => p[flag]);
    if (!b) { b = AFP.create({ title, icon }); AFP.update(b.id, { [flag]: init }); if (S.ui.expanded) S.ui.expanded["pg-" + b.id] = false; }
    return b;
  }
  const tplBox = () => boxOf("tplBox", IT("tplBox", "Templates"), "📋", true);
  const dailyBox = () => boxOf("dailyBox", IT("dailyBox", "Daily notes"), "📅", { fmt: "YYYY-MM-DD" });
  const findBox = flag => pagesNow().find(p => p[flag]) || null;
  /** Template pages: the live children of the Templates page. */
  function templates() { const b = findBox("tplBox"); if (!b) return []; return pagesNow().filter(p => p.parentId === b.id).sort((a, c) => (a.order ?? 1e15) - (c.order ?? 1e15) || (a.createdAt || 0) - (c.createdAt || 0)); }
  const isTpl = p => { const b = p && p.parentId ? AFP.get(p.parentId) : null; return !!(b && b.tplBox && !p.deletedAt); };
  const tplFor = type => templates().find(t => t.tpl && Array.isArray(t.tpl.types) && t.tpl.types.includes(type)) || null;
  const dailyTpl = () => templates().find(t => t.tpl && t.tpl.daily) || null;
  /** Make template `tid` the default for `what` ("daily" or a note type); "" clears it. Only one template holds each default. */
  function setDefault(what, tid) {
    templates().forEach(t => {
      const tp = Object.assign({ types: [], daily: false }, t.tpl || {}); let types = (tp.types || []).slice(); let daily = !!tp.daily;
      if (what === "daily") daily = t.id === tid; else { types = types.filter(x => x !== what); if (t.id === tid) types.push(what); }
      if (daily !== !!tp.daily || types.join() !== (tp.types || []).join()) AFP.update(t.id, { tpl: { types, daily } }, true);
    });
    flush();
  }
  const ctxFor = (o = {}) => ({ date: o.date || now(), title: o.title || "", id: o.id || "", lang: lang() });
  /** Body for a new slip-box note of `type` from its default template ("" when there is none). Called by js/notes/zettel.js. */
  function typeBody(type, o = {}) { const t = tplFor(type); return t ? C.expand(t.body || "", ctxFor(o)).marked : ""; }
  /** Create a page or slip-box note from a template and open it. o = {title, kind: "page"|"note", type}. */
  function newFromTemplate(tid, o = {}) {
    const t = AFP.get(tid); const title = String(o.title || "").trim().slice(0, 300); let p;
    if (o.kind === "note" && zkOn()) { p = ZK.createNote({ title, type: TYPES.includes(o.type) ? o.type : "permanent", body: "" }); }
    else p = AFP.create({ title, parentId: o.parentId || null });
    const body = t ? C.expand(t.body || "", ctxFor({ title, id: p.zk && p.zk.id ? p.zk.id : p.id })).marked : "";
    AFP.update(p.id, { body }); flush();
    go("page-" + p.id); return p;
  }
  /** The starter templates offered in Settings: fleeting, literature, permanent and structure notes, a daily note and a meeting, with their variables. */
  const STARTERS = () => [
    { name: IT("stFleeting", "Fleeting note"), types: ["fleeting"], body: "{{date}} {{time}}\n\n{{cursor}}" },
    { name: IT("stLiterature", "Literature note"), types: ["literature"], body: `## ${IT("stSource", "Source")}\n\n- ${IT("stAuthor", "Author")}: \n- ${IT("stTitle", "Title")}: \n\n## ${IT("stOwnWords", "In my own words")}\n\n{{cursor}}` },
    { name: IT("stPermanent", "Permanent note"), types: ["permanent"], body: `{{cursor}}\n\n## ${IT("stRelated", "Related notes")}\n\n- ` },
    { name: IT("stStructure", "Structure note"), types: ["structure"], body: `## ${IT("stOverview", "Overview")}\n\n{{cursor}}\n\n## ${IT("stEntries", "Entry points")}\n\n- ` },
    { name: IT("stDaily", "Daily note"), daily: true, body: `## ${IT("stPlan", "Plan")}\n\n{{cursor}}\n\n## ${IT("stLog", "Log")}\n\n` },
    { name: IT("stMeeting", "Meeting"), body: `{{date:dddd D MMMM YYYY}}, {{time}}\n\n## ${IT("stNotes", "Notes")}\n\n{{cursor}}\n\n## ${IT("stActions", "Actions")}\n\n- [ ] ` },
  ];
  /** Add the starter templates (names that already exist are skipped); defaults go to types / daily notes that have none. */
  function addStarters() {
    const box = tplBox(); const have = new Set(templates().map(t => titleOf(t).toLowerCase())); let n = 0;
    STARTERS().forEach(s => {
      if (have.has(s.name.toLowerCase())) return;
      const types = (s.types || []).filter(x => !tplFor(x)); const daily = !!s.daily && !dailyTpl();
      const p = AFP.create({ title: s.name, body: s.body, parentId: box.id, soon: true }); AFP.update(p.id, { tpl: { types, daily } }, true); n++;
    });
    flush(); return n;
  }
  /** The text a new page gets from template tid, its variables filled in (o: {title, id}); "" when it is gone. */
  W.bodyOf = (tid, o = {}) => { const t = AFP.get(tid); return t && !t.deletedAt ? C.expand(t.body || "", ctxFor(o)).marked : ""; };
  W.templates = templates; W.tplBox = tplBox; W.typeBody = typeBody; W.setDefault = setDefault; W.newFromTemplate = newFromTemplate; W.addStarters = addStarters; W.tplFor = tplFor; W.dailyTpl = dailyTpl;

  /* ---------- {{cursor}}: put the caret where the template asked, then drop the marker ---------- */
  let pendCaret = null; // {pid, si, bi, off} when the title still needs a name first (a path, so editor re-mounts don't lose it)
  /** Caret position as {si: segment index, bi: top-level block index, off: characters before it in that block}. */
  function caretPath(r) {
    const c = r.startContainer; const el = c.nodeType === 1 ? c : c.parentElement; const ed = el && el.closest("[contenteditable=true]"); const seg = ed && ed.closest(".afp-seg"); if (!seg) return null;
    let blk = el; while (blk && blk.parentElement !== ed) blk = blk.parentElement; if (!blk) return null;
    const pre = document.createRange(); pre.setStart(blk, 0); pre.setEnd(c, r.startOffset);
    return { si: seg.dataset.afpI, bi: [...ed.children].indexOf(blk), off: pre.toString().length, empty: !blk.textContent.replace(/[\s\u200b]/g, "") };
  }
  /** A DOM range at a saved position (segment index and text offset) in the open page's editor, or null. */
  function rangeAt(pid, path) {
    const ed = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg[data-afp-i="${CSS.escape(String(path.si))}"] [contenteditable=true]`); let blk = ed && ed.children[path.bi]; if (!ed) return null;
    if (path.empty && !(blk && blk.tagName === "P" && !blk.textContent.replace(/[\s\u200b]/g, ""))) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; if (blk) blk.before(p); else ed.appendChild(p); blk = p; } // the empty line went away when the editor re-mounted
    if (!blk) return null;
    const r = document.createRange(); const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let t, pos = 0;
    while ((t = w.nextNode())) { if (pos + t.nodeValue.length >= path.off) { r.setStart(t, path.off - pos); r.collapse(true); return { ed, r }; } pos += t.nodeValue.length; }
    r.setStart(blk, 0); r.collapse(true); return { ed, r };
  }
  /** Put the caret at the {{cursor}} marker of a new page from a template (the marker is removed); with the title still empty, the title gets the focus first and the caret waits. @returns {boolean} whether a marker was found */
  function placeCursor(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); if (!doc) return false;
    const eds = $qa(".afp-seg [contenteditable=true]", doc); let hit = null;
    for (const ed of eds) { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { const i = t.nodeValue.indexOf(C.CUR); if (i >= 0) { hit = { ed, t, i }; break; } } if (hit) break; }
    if (!hit) { const p = AFP.get(pid); if (p && String(p.body || "").includes(C.CUR) && !eds.length) AFP.update(pid, { body: p.body.split(C.CUR).join("") }, true); return false; }
    hit.t.deleteData(hit.i, 1); const r = document.createRange(); r.setStart(hit.t, hit.i); r.collapse(true);
    const blk = hit.t.parentElement && hit.t.parentElement.closest("p,li,h1,h2,h3,h4,h5,h6,td,th,summary");
    if (blk && !blk.textContent.replace(/[\s​]/g, "") && !blk.querySelector("br,img,.afe-atom")) { hit.t.remove(); blk.appendChild(document.createElement("br")); r.setStart(blk, 0); r.collapse(true); } // an empty line needs a <br> to hold the caret
    const st = window.AFE && AFE.state ? AFE.state(hit.ed) : null; if (st && AFE.commit) AFE.commit(st); else hit.ed.dispatchEvent(new Event("input", { bubbles: true }));
    const p = AFP.get(pid); const ttl = $q(`[data-afp-title="${CSS.escape(pid)}"]`);
    if (p && !String(p.title || "").trim() && ttl) { pendCaret = Object.assign({ pid }, caretPath(r) || {}); setTimeout(() => ttl.focus(), 90); }
    else { setTimeout(() => { hit.ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 90); }
    return true;
  }
  // Enter in the title of a page that waits for its caret: jump to the {{cursor}} place (js/notes/pages.js focuses the body first)
  document.addEventListener("keydown", e => {
    const el = e.target; if (!pendCaret || !el || !el.dataset || el.dataset.afpTitle !== pendCaret.pid || e.key !== "Enter") return;
    const pc = pendCaret; pendCaret = null; if (pc.bi == null) return; let typed = false;
    const mark = ev => { if (ev.target && ev.target.isContentEditable) typed = true; }; document.addEventListener("beforeinput", mark, true);
    const put = () => { if (typed) return; const x = rangeAt(pc.pid, pc); if (!x) return; if (document.activeElement !== x.ed) x.ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(x.r); };
    [0, 40, 120].forEach(ms => setTimeout(put, ms)); setTimeout(() => document.removeEventListener("beforeinput", mark, true), 400); // the editor may restore or re-mount first
  });

  /* ======================================================================
     DAILY NOTES
     ====================================================================== */
  const dayFmt = () => { const b = findBox("dailyBox"); return (b && b.dailyBox && b.dailyBox.fmt) || "YYYY-MM-DD"; };
  const dailyOf = date => pagesNow().find(p => p.daily === date) || null;
  /** Create the daily note of a date in the daily-notes box, titled by the date format and filled from the daily template. @param {string} date YYYY-MM-DD @returns {object} the page */
  function createDaily(date) {
    const box = dailyBox(); const d = dateOfYmd(date); const t = now(); d.setHours(t.getHours(), t.getMinutes(), 0, 0);
    const title = C.formatDate(d, dayFmt(), lang()) || date; const tp = dailyTpl();
    const p = AFP.create({ title, parentId: box.id }); const body = tp ? C.expand(tp.body || "", ctxFor({ date: d, title, id: p.id })).marked : "";
    AFP.update(p.id, { daily: date, body }); flush(); return p;
  }
  /** Open the daily note of `date` (create it with o.create); a day without a note opens the w11n-day view. */
  function openDay(date, o = {}) {
    if (!dateOfYmd(date)) return null; closeModal();
    let p = dailyOf(date); if (!p && o.create) p = createDaily(date);
    go(p ? "page-" + p.id : "w11n-day-" + date); return p;
  }
  const openToday = () => openDay(todayYmd(), { create: true });
  /** That day's completed tasks and open tasks planned or due on it. */
  function dayTasks(date) {
    const ts = typeof all === "function" ? all() : Object.values(S.tasks).filter(t => !t.deletedAt);
    const open = t => (typeof isOpen === "function" ? isOpen(t) : t.status !== "done");
    const done = ts.filter(t => t.completedAt && !open(t) && ymdOf(new Date(t.completedAt)) === date).sort((a, b) => a.completedAt - b.completedAt);
    const planned = ts.filter(t => open(t) && (String(t.planned || "").slice(0, 10) === date || String(t.due || "").slice(0, 10) === date));
    return { done, planned };
  }
  /** The tasks of a day under its daily note: those done that day and those planned for it. */
  function dayTasksHTML(date) {
    const { done, planned } = dayTasks(date);
    const part = (h, ts, empty, k) => `<div class="w11n-dt-part" data-w11n-part="${k}"><h3>${esc(h)} <span class="muted">${ts.length}</span></h3>${ts.length ? rowsList(esc(h), ts) : `<p class="muted w11n-small">${esc(empty)}</p>`}</div>`;
    return `<section class="w11n-daytasks" data-w11n-day="${esc(date)}">${part(IT("planned", "Planned for this day"), planned, IT("noPlanned", "No tasks planned or due on this day."), "planned")}${part(IT("completed", "Completed this day"), done, IT("noDone", "No tasks completed on this day."), "done")}</section>`;
  }
  function dayLabel(date) { const d = dateOfYmd(date); return d ? C.formatDate(d, "dddd D MMMM YYYY", lang()) : date; }
  /** The daily note's bar: previous and next day, today, the calendar, and the date. */
  function dayBarHTML(date) {
    const b = (act, v, label, inner, cls = "") => `<button type="button" class="btn sm ${cls}" data-act="${act}" data-v="${esc(v)}" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
    return `<div class="w11n-daybar" role="toolbar" aria-label="${esc(IT("dailyBox", "Daily notes"))}">${b("w11n-day", shiftDay(date, -1), IT("prevDay", "Previous day"), "‹", "w11n-prev")}<span class="w11n-daylbl">${esc(dayLabel(date))}</span>${b("w11n-day", shiftDay(date, 1), IT("nextDay", "Next day"), "›", "w11n-next")}${date !== todayYmd() ? b("w11n-today", "", IT("today", "Today's note"), esc(IT("todayShort", "Today"))) : ""}${b("w11n-cal", date.slice(0, 7), IT("calendar", "Pick a day"), ic("w11nday"))}</div>`;
  }
  /** Month grid: days with a daily note are marked; a click opens that day. */
  function calHTML(ym) {
    const first = dateOfYmd(ym + "-01"); const ws = calWeekStart(); const lead = (first.getDay() - ws + 7) % 7; const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const have = new Set(pagesNow().filter(p => p.daily && String(p.daily).slice(0, 7) === ym).map(p => p.daily)); const T = todayYmd();
    const wd = [...Array(7)].map((_, k) => C.formatDate(new Date(2024, 0, 7 + ((k + ws) % 7)), "ddd", lang()));
    let cells = ""; for (let k = 0; k < lead; k++) cells += `<span class="w11n-cd out"></span>`;
    for (let d = 1; d <= days; d++) { const k = ym + "-" + pad(d); cells += `<button type="button" class="w11n-cd ${have.has(k) ? "has" : ""} ${k === T ? "now" : ""}" data-act="w11n-day" data-v="${k}" aria-label="${esc(dayLabel(k) + (have.has(k) ? " · " + IT("hasNote", "has a note") : ""))}">${d}</button>`; }
    const prev = ymdOf(new Date(first.getFullYear(), first.getMonth() - 1, 1)).slice(0, 7), next = ymdOf(new Date(first.getFullYear(), first.getMonth() + 1, 1)).slice(0, 7);
    return `<div class="w11n-cal" id="w11n-cal" data-ym="${ym}"><div class="w11n-cal-h"><button type="button" class="icon-btn sm" data-act="w11n-cal" data-v="${prev}" aria-label="${esc(AT("prevMonth", "Previous month"))}">‹</button><b>${esc(C.formatDate(first, "MMMM YYYY", lang()))}</b><button type="button" class="icon-btn sm" data-act="w11n-cal" data-v="${next}" aria-label="${esc(AT("nextMonth", "Next month"))}">›</button></div><div class="w11n-cal-g">${wd.map(x => `<span class="w11n-cw">${esc(x)}</span>`).join("")}${cells}</div></div>`;
  }
  /** The daily notes calendar of a month (days with a note marked), in a modal or refreshing the open one. @param {string} [ym] YYYY-MM */
  function openCal(ym) {
    ym = /^\d{4}-\d{2}$/.test(ym || "") ? ym : todayYmd().slice(0, 7);
    const box = $q("#w11n-cal"); if (box && $q("#modalWrap") && !$q("#modalWrap").hidden) { box.outerHTML = calHTML(ym); return; }
    openModal(`<h2>${esc(IT("dailyBox", "Daily notes"))}</h2><p class="sub">${esc(IT("calSub", "Pick a day to open its note. Marked days already have one."))}</p>${calHTML(ym)}<div class="row-btns"><button class="btn" data-act="w11n-today">${esc(IT("today", "Today's note"))}</button><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  }
  ACT["w11n-day"] = (el, e, c) => openDay(c.v);
  ACT["w11n-day-new"] = (el, e, c) => openDay(c.v, { create: true });
  ACT["w11n-today"] = () => openToday();
  ACT["w11n-cal"] = (el, e, c) => openCal(c.v);
  ROUTES.push(route => { const m = /^w11n-day-(\d{4}-\d{2}-\d{2})$/.exec(String(route || "")); if (!m || !dateOfYmd(m[1])) return null; return { kind: "w11n-day", day: m[1], title: dayLabel(m[1]), noQuickAdd: true, headKey: "w11n" + m[1] }; });
  BODY["w11n-day"] = m => `<div class="w11n-dayv">${dayBarHTML(m.day)}<div class="card w11n-nonote"><p>${esc(IT("noNote", "There is no note for this day yet."))}</p><button type="button" class="btn primary" data-act="w11n-day-new" data-v="${esc(m.day)}">${ic("plus")}<span>${esc(IT("createDay", "Create the note"))}</span></button></div>${dayTasksHTML(m.day)}</div>`;
  W.openDay = openDay; W.openToday = openToday; W.dailyOf = dailyOf; W.dayTasks = dayTasks; W.openCal = openCal; W.dailyBox = dailyBox;
  W._h = { $q, $qa, ZKo, zkOn, isNote, titleOf, lang, now, todayYmd, TYPES, ZT, typeLabel, flush, curPid, pidOf, pagesNow, isTpl, dayBarHTML, dayTasksHTML, placeCursor, ctxFor, dayFmt }; // shared with js/notes/wikilinks.js and templates-and-daily-ui.js

  addStyle(`
  .w11n-small{font-size:12px}
  .w11n-daybar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0}
  .w11n-daylbl{font-weight:600;padding:0 4px}
  .w11n-daytasks{margin-top:22px;border-top:1px solid var(--line);padding-top:8px;display:grid;gap:12px}
  .w11n-daytasks h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 0 4px}
  .w11n-dayv{max-width:760px} .w11n-nonote{padding:14px;margin:10px 0;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .w11n-cal-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
  .w11n-cal-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
  .w11n-cw{text-align:center;font-size:11px;color:var(--muted)}
  .w11n-cd{min-height:34px;border-radius:7px;border:1px solid var(--line);background:var(--surface);color:var(--fg);font:inherit;cursor:pointer;position:relative}
  .w11n-cd.out{border:0;background:none;cursor:default}
  .w11n-cd.has::after{content:"";position:absolute;bottom:4px;inset-inline-start:calc(50% - 3px);width:6px;height:6px;border-radius:50%;background:var(--accent)}
  .w11n-cd.now{outline:2px solid var(--accent)}
  `);
  return W;
})();
