/* Vendored from the Trellis app (js/taskwarrior/taskwarrior.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Taskwarrior gap wave A (docs/benchmarks/FULL-TASKWARRIOR.md, "Round-1 fixes"; prefix twa).
 * Taskwarrior is MIT-licensed; this is written from its documented behaviour (task(1), taskrc(5)), no code copied.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, taskwarrior chapter, "Module notes kept out of start-up files".
 * Loads at start-up (an index.html script), main global TWA.
 * ACT handlers: twa-exp, twa-ahead, twa-qo, twa-export, twa-set. Registers: ROUTES, AFTER ×2, NAV_EXTRA,
 *   DRAWER_SECTIONS, ROW_META, SETTINGS_SECTIONS, COMPLETE_HOOKS ×2, SWEEP_HOOKS ×2, BODY. Strings: io.*, twa.*.
 *   Routes: object, blocked.
 * Tests: r11.smoke.js, r11.test.js, r12.smoke.js, safe-json.test.js, taskwarrior-r2.smoke.js, taskwarrior-r2.test.js,
 *   taskwarrior.test.js.
 */
"use strict";
/* The import and export formats (readExport, toPlan, toExport, recurRule, …) are js/taskwarrior/tw-format.js, loaded with
   the "importers" Lazy group and by ACT twa-export; it adds them to TWA. Start-up keeps the short-id parser and the hooks. */
const TWA = (() => {
  const hooks = {}; // hooks.afterApply(plan) → (rec, keyToId) => void, installed by the browser part below
  /** Task numbers from a Taskwarrior id list ("3", "2-5", "1,4,7"), or null when it is not one. */
  function parseIds(spec) {
    const s = String(spec || "").trim().replace(/^#/, ""); if (!/^\d+(?:-\d+)?(?:,\s*#?\d+(?:-\d+)?)*$/.test(s)) return null;
    const out = [];
    for (const part of s.split(/,\s*#?/)) { const [a, b] = part.split("-").map(Number); const lo = Math.min(a, b || a), hi = Math.max(a, b || a); if (hi - lo > 500) return null; for (let i = lo; i <= hi; i++) if (!out.includes(i)) out.push(i); }
    return out.length && out.length <= 500 ? out : null;
  }
  return { parseIds, hooks };
})();
// Node (unit tests): the whole module, formats included (the browser loads tw-format.js on demand)
if (typeof window === "undefined" && typeof require === "function") Object.assign(TWA, require("./tw-format.js"));
try { module.exports = TWA; } catch (e) { /* the browser: TWA is a global */ }

/* ======================================================================================================================
   Browser part (registries from js/core/ui-base.js and js/core/core.js).
   ====================================================================================================================== */
(function () {
  const inApp = (() => { try { return !!(ACT && BODY && SETTINGS_SECTIONS && S); } catch (e) { return false; } })();
  if (!inApp) return;
  const TT = LXP("twa.");
  const W = { sid: { route: null, byNum: {}, byId: {}, next: 1 }, expired: [], ahead: 0 }; Object.assign(window, { TWAUI: W }); // state + test hooks
  const live = t => !!t && !t.deletedAt;
  /** Whether this device may write the record: a space it only views (viewer, commenter, pending) is never touched by a
      sweep here (red team R11-02: a viewer's sweep copied a space's tasks into Personal). */
  const writable = t => { const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; return !(SP && SP.isSpaceRec && SP.isSpaceRec(t) && !SP.canEdit(t.workspaceId)); };
  /** Whether this device fills a series ahead: a writable record, and in a space only the member who made the carrier
      (the space's server keeps createdBy per record, so two members making the same occurrence id would be refused). */
  const fillsHere = t => { if (!writable(t)) return false; const SP = typeof TrellisSpaces === "object" ? TrellisSpaces : null; if (!(SP && SP.isSpaceRec && SP.isSpaceRec(t))) return true; const s = SP.get(t.workspaceId); return !t.createdBy || !!(s && s.memberId === t.createdBy); };

  /* ---------- filters: blocked / active / short-id lookups (js/core/parse.js Filter.setTasks) ---------- */
  Filter.setTasks(() => Object.assign({ byId: S.tasks, activeId: (S.settings.tracking && S.settings.tracking.taskId) || null, shortIds: S.settings.twaShortIds ? W.sid.byNum : null }, globalThis.TwTimers && TwTimers.filterCtx ? TwTimers.filterCtx() : null)); // round 2: several timers, +ORPHAN (virtual-tags-and-timers.js)

  /* ---------- Blocked view (bug 4) ---------- */
  const blockedList = () => { const later = Engine.laterMap(S.projects, all(), ctx()); return all().filter(t => later.blocked.has(t.id)); };
  const blockersOf = t => (t.relations || []).filter(r => r.kind === "blocked").map(r => S.tasks[r.taskId]).filter(x => live(x) && isOpen(x));
  W.blockedList = blockedList;
  NAV_EXTRA.push({ group: "more", route: "blocked", get label() { return TT("navBlocked", "Blocked"); }, icon: "lock" });
  ROUTES.push(route => (route === "blocked" ? { kind: "twa-blocked", title: TT("navBlocked", "Blocked"), sub: TT("blockedSub", "Tasks waiting on another open task. They come back to Next when it is done."), noQuickAdd: true } : null));
  BODY["twa-blocked"] = () => {
    const ts = blockedList().sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (!ts.length) return emptyHTML("lock", esc(TT("blockedEmpty", "Nothing is blocked")), esc(TT("blockedEmptyText", "A task with an open “Blocked by” task waits here until that task is done.")));
    return `${listOpen(0, "twa-blocked")}${ts.map((t, i) => rowHTML(t, { ps: i + 1, sz: ts.length }) + `<div class="twa-by" role="listitem">${ic("lock")}<span>${esc(TT("waitingOn", "Waiting on"))}</span> ${blockersOf(t).map(b => `<button type="button" class="chip twa-bychip" data-act="open" data-id="${esc(b.id)}">${esc(b.title || "")}</button>`).join(" ")}</div>`).join("")}</div>`;
  };
  COMPLETE_HOOKS.push(t => {
    const freed = all().filter(x => isOpen(x) && (x.relations || []).some(r => r.kind === "blocked" && r.taskId === t.id) && !Engine.isBlocked(x, S.tasks));
    if (freed.length) toast(TT("nowAvail", "Now available: {title}", { title: freed.slice(0, 3).map(x => x.title).join(", ") + (freed.length > 3 ? " …" : "") }));
  });

  /* ---------- comment lines under titles (gap #8): the newest 1–3 comments with their dates, in every list ---------- */
  function commentLines() {
    const on = !!S.settings.twaComments;
    document.querySelectorAll("#viewBody .twa-anns").forEach(x => { if (!on) x.remove(); });
    if (!on) return;
    document.querySelectorAll("#viewBody .row[data-id]").forEach(row => {
      const t = S.tasks[row.dataset.id]; const main = row.querySelector(".row-main"); if (!t || !main) return;
      const cs = (t.comments || []).filter(c => c && c.text).slice(-3).reverse();
      const html = cs.map(c => `<span class="twa-ann"><span class="twa-ann-d">${esc(new Date(c.at || 0).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</span> ${esc(String(c.text).split(/\r?\n/)[0].slice(0, 140))}</span>`).join("");
      let box = main.querySelector(".twa-anns");
      if (!html) { if (box) box.remove(); return; }
      if (!box) { const title = main.querySelector(".row-title"); title.insertAdjacentHTML("afterend", '<div class="twa-anns"></div>'); box = main.querySelector(".twa-anns"); }
      if (box.innerHTML !== html) box.innerHTML = html;
    });
  }
  W.commentLines = commentLines;
  AFTER.push(commentLines);

  /* ---------- expiry date (gap #14, Taskwarrior until) ---------- */
  const expired = (t, now) => !!t.expires && (String(t.expires).length > 10 ? t.expires <= now.str : t.expires.slice(0, 10) < now.day);
  /** Move open tasks whose expiry passed to Trash (default) or Archive (settings.twaExpire = "archive"); one Undo toast. */
  function expireSweep() {
    const now = { str: nowStr(), day: today() }; const how = S.settings.twaExpire === "archive" ? "archive" : "trash";
    const hit = Object.values(S.tasks).filter(t => live(t) && isOpen(t) && expired(t, now) && writable(t));
    if (!hit.length) return [];
    const before = hit.map(t => clone(t));
    hit.forEach(t => {
      if (t.recurrence) t.recurrence = Object.assign({}, t.recurrence, { ends: { type: "on", date: String(t.expires).slice(0, 10) } }); // until ends the series
      logActivity(t, "expired", null, how);
      if (how === "archive") { Object.assign(t, { status: "archived", archivedAt: Date.now(), focused: false, expiredAt: Date.now() }); saveTask(t); }
      else { t.expiredAt = Date.now(); trashTask(t.id, { silent: true }); }
    });
    W.expired = hit.map(t => t.id);
    toast(TT("expiredToast", "Expired tasks moved away: {count}", { count: hit.length }), () => { before.forEach(b => { const t = S.tasks[b.id]; if (!t) return; Object.keys(t).forEach(k => { if (!(k in b)) delete t[k]; }); Object.assign(t, b); saveTask(t); }); scheduleRender(); });
    scheduleRender();
    return W.expired;
  }
  W.expireSweep = expireSweep;
  SWEEP_HOOKS.push(expireSweep);
  ROW_META.push(t => (t.expires && isOpen(t) ? `<span class="twa-exp" title="${esc(TT("expiresOn", "Expires {when}", { when: fmtExact(t.expires) }))}">${ic("clock")}${esc(TT("expiresOn", "Expires {when}", { when: fmtWhen(t.expires) }))}</span>` : ""));
  ACT["twa-exp"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t) return; const v = el.value || null;
    const patch = { expires: v };
    if (t.recurrence) patch.recurrence = Object.assign({}, t.recurrence, { ends: v ? { type: "on", date: v.slice(0, 10) } : { type: "never" } });
    updateTask(t.id, patch); renderDrawer(); scheduleRender();
  };

  /* ---------- N occurrences ahead (gap #13, Taskwarrior recurrence.limit) ----------
     recurrence.ahead = N (0–10) on a repeating task keeps N future occurrences as real tasks. The rule lives on the last of
     them (the carrier); the earlier ones are plain tasks (twaSeries = the series id) that can be completed early without
     making a new one. Whenever fewer than N are open, the carrier's next occurrence is created and takes the rule over.
     Bounded: at most 10 ahead and 30 new tasks per pass, and only while the series has occurrences left.
     Only on devices that may edit the record (writable); in a shared space only the member who made the carrier fills it
     (fillsHere: one generator per series). Idempotent across that person's devices: an occurrence's id is derived from
     (series, anchor date), so two devices filling the same series make the same record, and an occurrence that already
     exists here (open, done or trashed) stops the fill instead of being made again. */
  /* Round 3 (bug 11): the series never ends because one occurrence went away, and an occurrence that exists is stepped
     over, not a stop. (a) The carrier trashed: the rule goes to the latest open occurrence left (handOver), so the
     series continues from there. (b) The next date's occurrence exists (open, done or trashed; e.g. the carrier moved
     back a day sits on the next date's id): the fill steps past it and goes on. The rule remembers the furthest date it
     has made (recurrence.twaLast), and dates up to it are never made again, so a purged middle occurrence stays gone
     (R11-02). Deterministic ids, one generator per space series and read-only spaces are unchanged. */
  const AHEAD_MAX = 10;
  const occDigits = nx => String(nx.due || nx.start || nx.reviewAt || nx.planned || "").slice(0, 16).replace(/[^0-9]/g, "");
  const occId = (sid, nx) => { const d = occDigits(nx); return d ? (String(sid) + "o" + d).slice(0, 200) : null; };
  const occKey = nx => { const d = occDigits(nx); return d ? (d + "0000").slice(0, 12) : ""; };
  /** The time a repeat counts from: its due, start, review or planned date, else now. */
  const fromAnchor = t => { const a = t.due || t.start || t.reviewAt || t.planned; if (!a) return Date.now(); const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(a); return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59).getTime(); };
  const seriesOf = t => (t.recurrence && t.recurrence.series) || t.id;
  /** (a) A trashed carrier hands its rule to the latest open occurrence of its series that is left. */
  function handOver() {
    let n = 0;
    Object.values(S.tasks).filter(t => t && t.deletedAt && t.recurrence && (t.recurrence.ahead || 0) > 0 && fillsHere(t)).forEach(gone => {
      const sid = seriesOf(gone);
      if (Object.values(S.tasks).some(x => live(x) && x.recurrence && seriesOf(x) === sid)) return; // the series still has a carrier
      // red team R12-05: only an occurrence in the carrier's workspace, and in a space one its member made, takes the rule
      const wsOf = r => (window.OrgWs && OrgWs.of ? OrgWs.of(r) : r.workspaceId || "default"); const home = wsOf(gone);
      const SPX = typeof TrellisSpaces === "object" && TrellisSpaces.isSpaceRec ? TrellisSpaces : null; const inSpace = !!(SPX && SPX.isSpaceRec(gone));
      const left = Object.values(S.tasks).filter(x => live(x) && isOpen(x) && x.twaSeries === sid && writable(x) && wsOf(x) === home && (!inSpace || x.createdBy === gone.createdBy)).sort((x, y) => (occKey(x) < occKey(y) ? 1 : occKey(x) > occKey(y) ? -1 : 0));
      if (!left.length) return;
      const to = left[0]; const last = [gone.recurrence.twaLast || "", occKey(gone)].sort().pop();
      to.recurrence = Object.assign({}, gone.recurrence, { series: sid, twaLast: last }); delete to.twaSeries; saveTask(to);
      if (!Store.get("tasks", to.id) || !Store.get("tasks", to.id).recurrence) return; // refused (roleGuard)
      gone.recurrence = null; gone.twaSeries = sid; saveTask(gone); n++; // restored later, it is a plain occurrence
    });
    return n;
  }
  /** Keep each repeating task's next occurrences made ahead of time (recurrence.ahead) on the device that fills them. → how many were made */
  function fillAhead() {
    let made = 0;
    handOver();
    const carriers = Object.values(S.tasks).filter(t => live(t) && isOpen(t) && t.recurrence && (t.recurrence.ahead || 0) > 0 && !t.recurrence.paused && fillsHere(t));
    carriers.forEach(car => {
      let cur = car, base = car; const sid = cur.recurrence.series || cur.id;
      const want = Math.min(AHEAD_MAX, Math.max(0, Math.floor(+cur.recurrence.ahead) || 0));
      const openCopies = () => Object.values(S.tasks).filter(x => live(x) && isOpen(x) && x.twaSeries === sid).length;
      let steps = 0;
      while (openCopies() < want && made < 30 && steps++ < 60) {
        const r = Engine.complete(clone(base), { now: new Date(), newId, completedAt: new Date(fromAnchor(base)) });
        if (!r.next) break;
        const nx = r.next; nx.recurrence = Object.assign({}, nx.recurrence, { series: sid }); delete nx.twaSeries;
        const oid = occId(sid, nx); const k = occKey(nx); const floor = (cur.recurrence && cur.recurrence.twaLast) || "";
        // (b) a date this series has reached already, or an occurrence that exists: step over it
        if ((k && floor && k <= floor) || (oid && Store.get("tasks", oid))) { base = nx; continue; }
        if (oid) nx.id = oid;
        nx.recurrence.twaLast = k > floor ? k : floor;
        placeInBuckets(nx, "new"); saveTask(nx); if (!Store.get("tasks", nx.id)) break; // refused (roleGuard): stop
        cur.recurrence = null; cur.twaSeries = sid; saveTask(cur);
        cur = nx; base = nx; made++;
      }
    });
    W.ahead += made; if (made) scheduleRender();
    return made;
  }
  W.fillAhead = fillAhead;
  SWEEP_HOOKS.push(fillAhead);
  COMPLETE_HOOKS.push(() => { setTimeout(fillAhead, 0); });
  ACT["twa-ahead"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return;
    const n = Math.min(AHEAD_MAX, Math.max(0, Math.floor(+el.value) || 0));
    updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { ahead: n, series: t.recurrence.series || t.id }) }); fillAhead(); renderDrawer();
  };
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const exp = `<label class="lbl twa-field">${esc(TT("expires", "Expires"))}<input class="ctl sm" type="date" data-act-change="twa-exp" data-id="${esc(t.id)}" value="${esc(t.expires ? String(t.expires).slice(0, 10) : "")}"></label>`;
    const ahead = t.recurrence ? `<label class="lbl twa-field">${esc(TT("ahead", "Occurrences ahead"))}<input class="ctl sm" type="number" min="0" max="${AHEAD_MAX}" data-act-change="twa-ahead" data-id="${esc(t.id)}" value="${esc(t.recurrence.ahead || 0)}"></label>` : "";
    return `<div class="twa-drawer">${exp}${ahead}</div>`;
  });

  /* ---------- short working-set ids (gap #15) ---------- */
  function numberRows() {
    const sid = W.sid; const on = !!S.settings.twaShortIds;
    if (!on) { document.querySelectorAll("#viewBody .twa-sid").forEach(x => x.remove()); return; }
    if (sid.route !== S.route) { sid.route = S.route; sid.byNum = {}; sid.byId = {}; sid.next = 1; } // renumber when the view opens
    document.querySelectorAll("#viewBody .row[data-id]").forEach(row => {
      const id = row.dataset.id; if (!S.tasks[id]) return;
      if (!sid.byId[id]) { sid.byId[id] = sid.next; sid.byNum[sid.next] = id; sid.next++; }
      const title = row.querySelector(".row-title"); if (!title) return;
      const old = title.querySelector(".twa-sid"); const n = String(sid.byId[id]);
      if (old) { if (old.textContent !== n) old.textContent = n; } else title.insertAdjacentHTML("afterbegin", `<span class="twa-sid mono">${n}</span>`);
    });
  }
  W.numberRows = numberRows;
  AFTER.push(numberRows);
  const idsFor = spec => { const ns = TWA.parseIds(spec); return ns ? ns.map(n => W.sid.byNum[n]).filter(id => live(S.tasks[id])) : null; };
  W.idsFor = idsFor;
  const isSpec = q => S.settings.twaShortIds && /^#?\d+(?:-\d+)?(?:,\s*#?\d+(?:-\d+)?)*$/.test(q) && (/^#/.test(q) || /[-,]/.test(q));
  /** In Quick Open, offer the tasks a typed id list names (#3, 2-5 …) above the other results. */
  function qoShortIds() {
    const inp = document.getElementById("w6u-qo-q"), box = document.getElementById("w6u-qo-list"); if (!inp || !box) return;
    box.querySelectorAll(".twa-qo").forEach(x => x.remove());
    const q = inp.value.trim(); if (!isSpec(q)) return;
    const ids = idsFor(q) || [];
    const one = ids.length === 1 && !/[-,]/.test(q);
    const label = !ids.length ? TT("qoNone", "No task has number {spec} in this list.", { spec: q }) : one ? TT("qoOpen", "Open task {n}: {title}", { n: q.replace(/^#/, ""), title: S.tasks[ids[0]].title || "" }) : TT("qoSelect", "Select tasks {spec} ({count})", { count: ids.length, spec: q.replace(/^#/, "") });
    box.insertAdjacentHTML("afterbegin", `<button type="button" class="w6u-qo-it twa-qo on" role="option" data-act="twa-qo" data-v="${esc(q)}" ${ids.length ? "" : "disabled"}><span class="w6u-qo-k">${ic("list")}</span><span class="w6u-qo-l">${esc(label)}</span></button>`);
    box.querySelectorAll(".w6u-qo-it:not(.twa-qo).on").forEach(x => x.classList.remove("on"));
  }
  /** Open the task a Quick Open id names, or select the tasks of an id list. → whether it named any */
  function qoPick(spec) {
    const ids = idsFor(spec) || []; if (!ids.length) return false;
    closeModal();
    if (ids.length === 1 && !/[-,]/.test(spec)) { openDrawer(ids[0]); return true; }
    S.sel = new Set(ids); scheduleRender(); return true;
  }
  W.qoPick = qoPick;
  ACT["twa-qo"] = el => qoPick(el.dataset.v);
  document.addEventListener("input", e => { if (e.target && e.target.id === "w6u-qo-q") qoShortIds(); });
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target && e.target.id === "w6u-qo-q" && document.querySelector("#w6u-qo-list .twa-qo:not([disabled])")) { e.preventDefault(); e.stopImmediatePropagation(); qoPick(e.target.value.trim()); } }, true);

  /* ---------- import plan extras: dependencies and properties after the tasks exist (js/io/import-ui.js applyPlan) ---------- */
  function afterApply(plan) {
    // keys: a slice of plan.twMeta's keys (js/io/import-ui.js applies them slice by slice, fn.keys() lists them); the index of
    // existing Taskwarrior tasks is built once, on the first slice (every task of the import exists by then)
    let extIdx = null;
    const fn = (rec, keyToId, keys) => {
      if (!extIdx) { extIdx = Object.create(null); Object.values(S.tasks).forEach(t => { if (live(t) && t.ext && t.ext.system === "taskwarrior") { extIdx[t.ext.id] = t.id; const r = t.ext.raw || {}; [r.task, r.template].concat(r.history || []).forEach(x => { if (x && x.uuid) extIdx[x.uuid] = t.id; }); } }); }
      const idOfUuid = u => keyToId[plan.twUuidKey[u]] || extIdx[u] || null;
      (keys || Object.keys(plan.twMeta)).forEach(key => {
        const id = keyToId[key]; const t = S.tasks[id]; if (!t) return; const m = plan.twMeta[key];
        m.depends.forEach(u => { const b = idOfUuid(u); if (b && b !== id && !(t.relations || []).some(r => r.kind === "blocked" && r.taskId === b)) relateTasks(id, b, "blocked"); });
        const p = S.projects[t.projectId];
        if (p && Object.keys(m.uda).length) {
          const cf = Object.assign({}, t.cf || {}); let grew = false; // the project is saved only when it gets a new property or option
          Object.keys(m.uda).forEach(name => {
            const def = plan.twFields.find(f => f.name === name) || { type: "text", options: [] };
            let f = (p.fields || []).find(x => String(x.name).toLowerCase() === name.toLowerCase());
            if (!f) { f = { id: newId(), name, type: def.type, icon: "" }; if (def.type === "select") f.options = []; if (def.type === "number") f.format = { style: "plain", decimals: "" }; p.fields = (p.fields || []).concat([f]); grew = true; }
            const v = m.uda[name];
            if (f.type === "select") { let o = (f.options || []).find(x => x.name === String(v)); if (!o) { o = { id: newId(), name: String(v), color: "" }; f.options = (f.options || []).concat([o]); grew = true; } cf[f.id] = o.id; }
            else if (f.type === "number") cf[f.id] = +v;
            else if (f.type === "date") { const ms = TWA.parseDate(v); cf[f.id] = ms == null ? String(v) : TWA.local(ms); }
            else cf[f.id] = String(v);
          });
          if (grew) saveProject(p); t.cf = cf;
        }
        t.ext = Object.assign({}, t.ext, { importedAt: Date.now() }); saveTask(t);
      });
    };
    fn.keys = () => Object.keys(plan.twMeta);
    fn.waits = key => ((plan.twMeta[key] || {}).depends || []).map(u => plan.twUuidKey[u]).filter(Boolean);
    return fn;
  }
  // io-extra's parseKind builds the plan through TWA.toPlan: each plan gets its after-apply step.
  TWA.hooks.afterApply = afterApply;

  /* ---------- Settings → Data → Taskwarrior ---------- */
  // → Promise of the records: the export format (js/taskwarrior/tw-format.js) loads first
  ACT["twa-export"] = () => lzSrc("js/taskwarrior/tw-format.js").then(() => {
    const d = window.ImportUI && ImportUI.dataNow ? ImportUI.dataNow() : { tasks: all(), projects: Object.values(S.projects) };
    const recs = TWA.toExport(d.tasks, d.projects);
    if (window.ImportUI && ImportUI.deliver) ImportUI.deliver(`trellis-${today()}.taskwarrior.json`, JSON.stringify(recs, null, 1), "application/json");
    return recs;
  });
  // only the keys of this section's own controls
  ACT["twa-set"] = el => { const k = el.dataset.k; if (!/^twa(Comments|ShortIds|Expire)$/.test(k)) return; S.settings[k] = el.type === "checkbox" ? el.checked || null : el.value || null; saveSettings(); scheduleRender(); };
  Object.assign(window.SETTINGS_CATEGORY_OF || {}, { twa: "data" });
  SETTINGS_SECTIONS.push({ id: "twa", title: () => "Taskwarrior", html: () => `<div class="fl-inline"><label class="btn sm io-file">${ic("note")}${esc(LX("io.twBtn", "Taskwarrior export (JSON)"))}<input type="file" hidden accept=".json,.jsonl,.txt,application/json,text/plain" data-act-change="io-import-taskwarrior"></label><button type="button" class="btn sm" data-act="twa-export">${ic("archive")}${esc(TT("expBtn", "Export Taskwarrior JSON"))}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaComments" ${S.settings.twaComments ? "checked" : ""}><span>${esc(TT("showComments", "Show comments under task titles"))}</span></label>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaShortIds" ${S.settings.twaShortIds ? "checked" : ""}><span>${esc(TT("shortIds", "Short task numbers in lists"))}<div class="sub">${esc(TT("shortIdsSub", "Each list numbers its tasks 1, 2, 3… when you open it. Type #12 or 12-15 in Quick Open or a filter."))}</div></span></label>
    <label class="lbl">${esc(TT("expAction", "When a task's expiry date passes"))}<select class="ctl" data-act-change="twa-set" data-k="twaExpire"><option value="" ${S.settings.twaExpire !== "archive" ? "selected" : ""}>${esc(TT("expTrash", "Move it to the Trash"))}</option><option value="archive" ${S.settings.twaExpire === "archive" ? "selected" : ""}>${esc(TT("expArchive", "Archive it"))}</option></select></label>` });

  addStyle(`.twa-by{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:2px 12px 8px 44px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line)}.twa-by .i{width:13px;height:13px}
.twa-bychip{font-size:12px}.twa-anns{display:flex;flex-direction:column;gap:1px;margin-top:2px}.twa-ann{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.twa-ann-d{font-variant-numeric:tabular-nums;opacity:.8}
.twa-sid{display:inline-block;min-width:1.6em;margin-right:6px;padding:0 4px;border-radius:4px;background:var(--surface-2);color:var(--muted);font-size:11px;text-align:center;vertical-align:1px}
.twa-drawer{display:flex;flex-wrap:wrap;gap:12px;margin:8px 0}.twa-field{display:flex;flex-direction:column;gap:4px;min-width:160px}.twa-small{font-size:12px}`);
})();
