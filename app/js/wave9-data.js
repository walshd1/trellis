/* Wave-9 data / sync / integration gaps (prefix w9d). Tests: test/wave9-data.smoke.js (W9D-xx ids cited in
 * docs/benchmarks/FULL-*.md). Targeted fixes live where the behaviour belongs and point here:
 *   - js/core/engine.js               Engine.complete: repeat modes "byDate" (no successor on completion) and "inPlace"
 *                                (Engine.advanceInPlace: the same task's dates move forward). Vendored into server/.
 *   - js/integrations-extra.js   Planner: plan / bucket names and "assigned to me" on ref; unassigned plan tasks only
 *                                when the source opts in (src.includeUnassigned). Vendored into server/.
 *   - js/tasks/time-tracking.js                completion keeps the timer running when settings.keepTrackingOnDone is on
 *   - server/src/trellis.js      in-place repeats log "repeat" instead of "done"; server/src/integrations.js keeps
 *                                includeUnassigned on a source
 * Sections below:
 *   1. Plug-in object model (OmniFocus 60): flags, repeat rules, reminders, review dates, attachment metadata;
 *      unsupported or read-only fields are errors; per-call and per-item limits, batch calls, paging (OF gap 10)
 *   2. Default due / defer / planned times wherever a date is set (OmniFocus 80)
 *   3. Show or hide one subscribed calendar in Today and Upcoming (Things 68)
 *   4. Export everything as one ZIP with attachment files, including large IndexedDB files (VK-S01)
 *   5. 30-day trash preset (VK-TR05)
 *   6. Keep the timer running when the tracked task is done (SP-TT05)
 *   7. Repeat modes: create repeats by date (SP-R04) and move the same task forward (VK-D09)
 *   8. Nested project folders: areas inside areas (SP-A14)
 *   9. Microsoft Planner: plan / bucket on imported tasks, "Assigned to me" list, unassigned opt-in (MS To Do 48 / 11)
 *  10. Tracking presence sooner: sync on start / stop and poll while another device tracks (SP-X05) */
"use strict";
const Wave9Data = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w9d." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W9D = { msg: {}, busy: {}, polls: 0 };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w9d-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w9d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w9d-msg" role="status" data-w9d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const $q = s => document.querySelector(s);
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, DT_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, TIME_RE = /^\d{2}:\d{2}$/;
  const deviceId = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser");
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || "";
  const J = JSON.stringify;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const live = t => !!(t && !t.deletedAt);
  const sec = (id, title, html, c) => { SETTINGS_SECTIONS.push({ id, title, html }); cat(id, c); };
  const swHTML = (act, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;

  /* ======================================================================
     1. PLUG-IN OBJECT MODEL (OmniFocus 60) AND LIMITS (OmniFocus gap 10)
        Read: every task from the plug-in API also carries flagged (= starred), focused, recurrence (+ repeat text),
        reminders, reviewAt, attachments (metadata only: id, name, type, size, kind), createdAt / updatedAt / completedAt.
        Write: tasks.add / tasks.update accept flagged | starred, focused, recurrence (rule object, RRULE text or null),
        reminders, reviewAt and attachments ([{id, name} | {id, remove: true}]: rename or remove; files can't be added).
        Any other field is an error ("unsupported field"), and so is changing a read-only one; nothing is applied then.
        Limits: an item's title ≤ 500 characters, notes ≤ 20,000, ≤ 30 tags / contexts, ≤ 20 reminders; a call takes
        ≤ 100 items (tasks.addMany / updateMany) and returns ≤ 500 (tasks.page pages through more); a plug-in may add
        500 tasks a minute (replaces the old 100 per session). trellis.limits() returns these numbers.
     ====================================================================== */
  const LIMITS = { titleChars: 500, notesChars: 20000, tags: 30, reminders: 20, attachments: 100, itemsPerCall: 100, listPerCall: 500, newPerMinute: 500, callsPerSecond: 60 };
  W.LIMITS = LIMITS;
  const BASE_KEYS = ["title", "notes", "due", "planned", "start", "status", "tags", "contexts", "priority", "estimate", "projectId"];
  const EXTRA_KEYS = ["flagged", "starred", "focused", "recurrence", "reminders", "reviewAt", "attachments"];
  const READ_ONLY = ["id", "done", "project", "timeSpent", "repeat", "rrule"]; // must be left out or sent back unchanged
  const STAMPS = ["createdAt", "updatedAt", "completedAt", "completedOn"]; // timestamps of the copy that was read: ignored
  const FREQS = ["hour", "day", "week", "month", "year"], STRATS = ["strict", "fluid", "exact", "defer"], MODES = ["copy", "byDate", "inPlace"];
  const RULE_KEYS = ["freq", "interval", "byDay", "byMonthDay", "nthWeekday", "lastWeekdayOfMonth", "strategy", "ends", "mode", "paused", "skipHolidays", "anchorDay", "occurrence", "resetChecklist"];
  function ruleOut(r) { const o = {}; RULE_KEYS.forEach(k => { if (r[k] !== undefined) o[k] = clone(r[k]); }); return o; }
  function attOut(a) {
    const kind = a.kind === "link" ? "link" : a.local === "idb" ? "device" : a.data ? "inline" : "file";
    const o = { id: a.id, name: String(a.name || ""), type: a.type || "", size: a.size || 0, kind, addedAt: a.addedAt || null };
    if (kind === "link" && a.url) o.url = a.url;
    if (kind === "device") o.device = a.deviceName || "";
    return o;
  }
  /* Plug-in attributes (Taskwarrior row 19): task.uda {"<plug-in>.<name>": JSON value}; read as {plug-in: {name: value}},
     written through tasks.add / update / addMany / updateMany as {uda: {name: value | null}} into the caller's own namespace
     (lib/uda.js, loaded on the first call that sends uda, checks names, JSON values and sizes). */
  const UOK = new WeakSet(), BAD = /^(__proto__|constructor|prototype)$/;
  const udaOut = m => { if (!m || typeof m !== "object") return null; const o = Object.create(null); let n = 0; Object.keys(m).forEach(k => { const i = k.indexOf("."), ns = k.slice(0, i), nm = k.slice(i + 1); if (i > 0 && !BAD.test(ns) && !BAD.test(nm)) { (o[ns] = o[ns] || Object.create(null))[nm] = clone(m[k]); n++; } }); return n ? o : null; };
  let UP = null;
  const udaLib = () => UP || (UP = new Promise((res, rej) => { if (window.TrellisUda) return res(window.TrellisUda); const s = document.createElement("script"); s.src = "lib/uda.js"; s.onload = () => res(window.TrellisUda); s.onerror = () => { UP = null; rej(new Error("lib/uda.js didn't load")); }; document.head.appendChild(s); }));
  if (typeof OrgX !== "undefined" && OrgX.pluginTask) {
    const pt0 = OrgX.pluginTask;
    OrgX.pluginTask = function (t) {
      const o = pt0.apply(this, arguments); if (!t) return o;
      let repeat = null, rrule = null;
      if (t.recurrence && typeof Recur !== "undefined") { try { repeat = Recur.describe(t.recurrence); } catch (e) { repeat = null; } try { rrule = Recur.toRRule(t.recurrence); } catch (e) { rrule = null; } }
      return Object.assign(o, {
        flagged: !!t.starred, starred: !!t.starred, focused: !!t.focused,
        recurrence: t.recurrence ? ruleOut(t.recurrence) : null, repeat, rrule,
        reminders: (t.reminders || []).slice(0, 50).map(r => (r.type === "rel" ? { id: r.id, type: "rel", anchor: r.anchor, offsetMin: r.offsetMin } : { id: r.id, type: "abs", at: r.at })),
        reviewAt: t.reviewAt || null,
        attachments: (t.attachments || []).slice(0, LIMITS.attachments).map(attOut),
        createdAt: t.createdAt || null, updatedAt: t.updatedAt || null, completedAt: t.completedAt || null,
        uda: udaOut(t.uda),
      });
    };
  }
  /** Clean recurrence rule from a plug-in (object or RRULE text). Throws a readable message. */
  function ruleIn(v, cur) {
    if (v === null) return null;
    if (typeof v === "string") {
      if (typeof Recur === "undefined" || !Recur.fromRRule) throw new Error("recurrence text isn't supported here");
      let r = null; try { r = Recur.fromRRule(v.slice(0, 500)); } catch (e) { r = null; }
      if (!r || !r.freq) throw new Error("recurrence: not a valid RRULE");
      return Object.assign({ interval: 1, strategy: "strict", ends: { type: "never" } }, r);
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("recurrence must be an object, RRULE text or null");
    const bad = Object.keys(v).filter(k => !RULE_KEYS.includes(k)); if (bad.length) throw new Error("recurrence: unsupported field " + bad.join(", "));
    const r = {};
    if (!FREQS.includes(v.freq)) throw new Error("recurrence.freq must be one of " + FREQS.join(", "));
    r.freq = v.freq;
    const iv = v.interval === undefined ? 1 : Math.round(+v.interval); if (!(iv >= 1 && iv <= 999)) throw new Error("recurrence.interval must be 1–999"); r.interval = iv;
    if (v.byDay !== undefined) { if (!Array.isArray(v.byDay) || !v.byDay.length || v.byDay.some(d => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("recurrence.byDay must list weekdays 0–6"); r.byDay = [...new Set(v.byDay)].sort(); }
    if (v.byMonthDay !== undefined) { if (!Array.isArray(v.byMonthDay) || !v.byMonthDay.length || v.byMonthDay.some(d => !Number.isInteger(d) || d === 0 || d < -1 || d > 31)) throw new Error("recurrence.byMonthDay must list 1–31 or -1"); r.byMonthDay = [...new Set(v.byMonthDay)]; }
    if (v.nthWeekday !== undefined) { const n = v.nthWeekday; if (!n || ![1, 2, 3, 4, -1].includes(n.n) || !Number.isInteger(n.wd) || n.wd < 0 || n.wd > 6) throw new Error("recurrence.nthWeekday must be {n: 1–4 or -1, wd: 0–6}"); r.nthWeekday = { n: n.n, wd: n.wd }; }
    if (v.lastWeekdayOfMonth !== undefined) r.lastWeekdayOfMonth = !!v.lastWeekdayOfMonth;
    const st = v.strategy === undefined ? (cur && cur.strategy) || "strict" : v.strategy; if (!STRATS.includes(st)) throw new Error("recurrence.strategy must be one of " + STRATS.join(", ")); r.strategy = st;
    const e = v.ends === undefined ? { type: "never" } : v.ends;
    if (!e || !["never", "on", "after"].includes(e.type)) throw new Error("recurrence.ends must be {type: never | on | after}");
    if (e.type === "on" && !DATE_RE.test(String(e.date || ""))) throw new Error("recurrence.ends.date must be YYYY-MM-DD");
    if (e.type === "after" && !(Number.isInteger(e.count) && e.count >= 1 && e.count <= 9999)) throw new Error("recurrence.ends.count must be 1–9999");
    r.ends = e.type === "on" ? { type: "on", date: e.date } : e.type === "after" ? { type: "after", count: e.count } : { type: "never" };
    if (v.mode !== undefined && v.mode !== null) { if (!MODES.includes(v.mode)) throw new Error("recurrence.mode must be one of " + MODES.join(", ")); if (v.mode !== "copy") r.mode = v.mode; }
    if (r.mode === "byDate" && r.strategy !== "strict") throw new Error("recurrence.mode byDate needs strategy strict");
    ["paused", "skipHolidays", "resetChecklist"].forEach(k => { if (v[k] !== undefined) r[k] = !!v[k]; });
    if (v.anchorDay !== undefined && Number.isInteger(v.anchorDay)) r.anchorDay = v.anchorDay;
    r.occurrence = Number.isInteger(v.occurrence) && v.occurrence >= 1 ? v.occurrence : (cur && cur.occurrence) || 1;
    return Object.assign({}, cur && cur.tpl ? { tpl: cur.tpl } : {}, cur && cur.skipDates ? { skipDates: cur.skipDates } : {}, r);
  }
  function remindersIn(v) {
    if (!Array.isArray(v)) throw new Error("reminders must be a list");
    if (v.length > LIMITS.reminders) throw new Error(`at most ${LIMITS.reminders} reminders`);
    return v.map((x, i) => {
      if (!x || typeof x !== "object") throw new Error(`reminders[${i}] must be an object`);
      const bad = Object.keys(x).filter(k => !["id", "type", "at", "anchor", "offsetMin"].includes(k)); if (bad.length) throw new Error(`reminders[${i}]: unsupported field ${bad.join(", ")}`);
      const id = typeof x.id === "string" && x.id ? x.id.slice(0, 40) : newId();
      const type = x.type || (x.anchor !== undefined ? "rel" : "abs");
      if (type === "abs") { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(x.at || ""))) throw new Error(`reminders[${i}].at must be YYYY-MM-DDTHH:MM`); return { id, type: "abs", at: x.at }; }
      if (type === "rel") { if (!["due", "start", "end"].includes(x.anchor)) throw new Error(`reminders[${i}].anchor must be due, start or end`); const m = Math.round(+x.offsetMin); if (!Number.isFinite(m) || Math.abs(m) > 525600) throw new Error(`reminders[${i}].offsetMin must be minutes`); return { id, type: "rel", anchor: x.anchor, offsetMin: m }; }
      throw new Error(`reminders[${i}].type must be abs or rel`);
    });
  }
  function attachmentsIn(v, t) {
    if (!Array.isArray(v)) throw new Error("attachments must be a list");
    if (v.length > LIMITS.attachments) throw new Error(`at most ${LIMITS.attachments} attachments`);
    const cur = ((t && t.attachments) || []).slice(); const byId = new Map(cur.map(a => [a.id, a]));
    const ren = {}, rm = new Set();
    v.forEach((x, i) => {
      if (!x || typeof x !== "object" || !x.id) throw new Error(`attachments[${i}]: adding files isn't supported (attach files in the app); pass {id, name} to rename or {id, remove: true}`);
      const a = byId.get(x.id); if (!a) throw new Error(`attachments[${i}]: no attachment ${String(x.id).slice(0, 40)} on this task`);
      const view = attOut(a);
      Object.keys(x).forEach(k => {
        if (k === "id") return;
        if (k === "name") { if (typeof x.name !== "string" || !x.name.trim() || x.name.length > 200) throw new Error(`attachments[${i}].name must be 1–200 characters`); if (x.name !== a.name) ren[a.id] = x.name.trim(); return; }
        if (k === "remove") { if (x.remove) rm.add(a.id); return; }
        if (J(x[k]) !== J(view[k])) throw new Error(`attachments[${i}].${k} is read-only`);
      });
    });
    return cur.filter(a => !rm.has(a.id)).map(a => (ren[a.id] ? Object.assign({}, a, { name: ren[a.id] }) : a));
  }
  /** Validate plug-in task fields against the full object model. t = the task being changed (null when adding).
   *  Returns {fields, errors}; any error means nothing is applied. */
  function modelFields(o, t) {
    const errors = [];
    if (!o || typeof o !== "object" || Array.isArray(o)) return { fields: {}, errors: ["fields must be an object"] };
    const cur = t && typeof OrgX !== "undefined" ? OrgX.pluginTask(t, S.projects) : null;
    for (const k of Object.keys(o)) {
      if (BASE_KEYS.includes(k) || EXTRA_KEYS.includes(k)) continue;
      if (k === "uda" && UOK.has(o.uda)) continue; // checked by lib/uda.js (plug-in attributes, below)
      if (STAMPS.includes(k)) continue;
      if ((k === "repeat" || k === "rrule") && o.recurrence !== undefined) continue; // they describe the rule sent with them
      if (READ_ONLY.includes(k)) { if (o[k] === undefined) continue; if (!cur || J(o[k]) !== J(cur[k] === undefined ? null : cur[k])) errors.push(k + " is read-only"); continue; }
      errors.push("unsupported field: " + String(k).slice(0, 40));
    }
    // per-item limits are errors, not silent truncation
    if (typeof o.title === "string" && o.title.trim().length > LIMITS.titleChars) errors.push(`title is longer than ${LIMITS.titleChars} characters`);
    if (o.notes != null && String(o.notes).length > LIMITS.notesChars) errors.push(`notes are longer than ${LIMITS.notesChars} characters`);
    ["tags", "contexts"].forEach(k => { if (Array.isArray(o[k]) && o[k].length > LIMITS.tags) errors.push(`at most ${LIMITS.tags} ${k}`); });
    const base = {}; BASE_KEYS.forEach(k => { if (o[k] !== undefined) base[k] = o[k]; });
    const r = OrgX.pluginFields(base); errors.push(...r.errors);
    const f = r.fields;
    if (f.projectId && !S.projects[f.projectId]) errors.push("projectId does not match a project");
    const fl = o.flagged !== undefined ? o.flagged : o.starred;
    if (o.flagged !== undefined && o.starred !== undefined && !!o.flagged !== !!o.starred) errors.push("flagged and starred disagree");
    if (fl !== undefined) { if (typeof fl !== "boolean") errors.push("flagged must be true or false"); else f.starred = fl; }
    if (o.focused !== undefined) { if (typeof o.focused !== "boolean") errors.push("focused must be true or false"); else f.focused = o.focused; }
    if (o.reviewAt !== undefined) { if (o.reviewAt === null || o.reviewAt === "") f.reviewAt = null; else if (typeof o.reviewAt === "string" && DT_RE.test(o.reviewAt)) f.reviewAt = o.reviewAt; else errors.push("reviewAt must be YYYY-MM-DD"); }
    const tryIt = (k, fn) => { if (o[k] === undefined) return; try { f[k] = fn(); } catch (e) { errors.push(String(e.message || e)); } };
    tryIt("recurrence", () => ruleIn(o.recurrence, t && t.recurrence));
    tryIt("reminders", () => remindersIn(o.reminders));
    if (o.attachments !== undefined) { if (!t) errors.push("attachments can't be added by a plug-in (attach files in the app)"); else tryIt("attachments", () => attachmentsIn(o.attachments, t)); }
    if (UOK.has(o.uda)) f.uda = o.uda;
    if (f.recurrence && !(f.due || f.start || (t && (t.due || t.start))) && f.due !== null) f.due = today(); // a repeat needs a date (as the drawer does)
    return { fields: f, errors };
  }
  W.modelFields = modelFields;
  const pluginBy = r => "plugin " + ((r && r.name) || "");
  function quota(r, n) {
    const now = Date.now(); r.w9dAdds = (r.w9dAdds || []).filter(x => now - x < 60000);
    if (r.w9dAdds.length + n > LIMITS.newPerMinute) throw new Error(`a plug-in can add at most ${LIMITS.newPerMinute} tasks a minute; try again shortly`);
    for (let i = 0; i < n; i++) r.w9dAdds.push(now);
  }
  function addOne(f) { const t = createTask(Object.assign({ status: "inbox" }, f), { by: f.__by }); return t; }
  function checkAdd(x, i) {
    const { fields, errors } = modelFields(x, null);
    if (!errors.length && !fields.title) errors.push("title is required");
    if (errors.length) throw new Error((i == null ? "" : `item ${i}: `) + errors.join("; "));
    return fields;
  }
  function checkUpdate(id, x, i) {
    const t = S.tasks[id]; const pre = i == null ? "" : `item ${i}: `;
    if (!live(t)) throw new Error(pre + "task not found");
    const { fields, errors } = modelFields(x, t);
    if (errors.length) throw new Error(pre + errors.join("; "));
    return fields;
  }
  const items = list => { if (!Array.isArray(list)) throw new Error("expected a list"); if (list.length > LIMITS.itemsPerCall) throw new Error(`at most ${LIMITS.itemsPerCall} items per call`); return list; };
  const OP = () => window.OrgPlugins || null;
  if (OP() && OP().API) {
    const API = OP().API;
    API["tasks.add"] = ([f], r) => { const fields = checkAdd(f); quota(r, 1); const t = createTask(Object.assign({ status: "inbox" }, fields), { by: pluginBy(r) }); return OrgX.pluginTask(t, S.projects); };
    API["tasks.update"] = ([id, f], r) => { const fields = checkUpdate(id, f); updateTask(id, fields, { by: pluginBy(r) }); return OrgX.pluginTask(S.tasks[id], S.projects); };
    API["tasks.addMany"] = ([list], r) => { const all = items(list).map((x, i) => checkAdd(x, i)); quota(r, all.length); return all.map(f => OrgX.pluginTask(createTask(Object.assign({ status: "inbox" }, f), { by: pluginBy(r) }), S.projects)); };
    API["tasks.updateMany"] = ([list], r) => { const all = items(list).map((x, i) => { if (!x || typeof x !== "object") throw new Error(`item ${i}: expected {id, fields}`); return [x.id, checkUpdate(x.id, x.fields, i)]; }); return all.map(([id, f]) => { updateTask(id, f, { by: pluginBy(r) }); return OrgX.pluginTask(S.tasks[id], S.projects); }); };
    const hasU = x => !!x && typeof x === "object" && own(x, "uda");
    ["tasks.add", "tasks.update", "tasks.addMany", "tasks.updateMany"].forEach(k => {
      const f0 = API[k], many = /Many$/.test(k), upd = /update/.test(k);
      API[k] = (a, r) => {
        const list = many ? (Array.isArray(a[0]) ? a[0] : []) : [upd ? { id: a[0], fields: a[1] } : a[0]];
        const fOf = x => (upd ? x && x.fields : x), tOf = x => (upd && x ? S.tasks[x.id] : null), put = (x, g) => (upd ? { ...x, fields: g } : g);
        const call = out => f0(many ? [out] : upd ? [a[0], out[0].fields] : [out[0]], r);
        if (!list.some(x => hasU(fOf(x)))) return f0(a, r);
        // a copy read from the API and sent back (uda null, or the same view) changes nothing, like the read-only fields
        const pre = list.map(x => { const f = fOf(x); if (!hasU(f)) return x; const t = tOf(x); if (f.uda !== null && J(f.uda) !== J(udaOut(t && t.uda))) return x; const g = { ...f }; delete g.uda; return put(x, g); });
        if (!pre.some(x => hasU(fOf(x)))) return call(pre);
        return udaLib().then(U => {
          const P = OP().running; const ns = U.nsOf(Object.keys(P).find(id => P[id] === r));
          return call(pre.map((x, i) => {
            const f = fOf(x); if (!hasU(f)) return x;
            const t = tOf(x); const res = U.apply(t ? t.uda : null, ns, f.uda);
            if (res.errors.length) throw new Error((many ? `item ${i}: ` : "") + res.errors.join("; "));
            UOK.add(res.uda); return put(x, { ...f, uda: res.uda });
          }));
        });
      };
    });
    API["tasks.page"] = ([q, o]) => {
      o = o && typeof o === "object" ? o : {}; let list = all(); if (q) { const c = compileFilter(String(q)); list = list.filter(c.test); }
      const offset = Math.max(0, Math.round(+o.offset) || 0), limit = Math.max(1, Math.min(LIMITS.listPerCall, Math.round(+o.limit) || LIMITS.listPerCall));
      return { total: list.length, offset, items: list.slice(offset, offset + limit).map(t => OrgX.pluginTask(t, S.projects)) };
    };
    API["limits"] = () => Object.assign({}, LIMITS);
    // projects: review dates and review interval; unknown fields are errors
    const pu0 = API["projects.update"];
    const PKEYS = ["name", "notes", "status", "color", "reviewAt", "reviewEvery", "id"];
    API["projects.update"] = ([id, f], r) => {
      const p = S.projects[id]; if (!p || p.deletedAt) throw new Error("project not found");
      f = f && typeof f === "object" ? f : {};
      const bad = Object.keys(f).filter(k => !PKEYS.includes(k)); if (bad.length) throw new Error("unsupported field: " + bad.join(", "));
      if (f.id !== undefined && f.id !== id) throw new Error("id is read-only");
      let every;
      if (f.reviewEvery !== undefined) {
        const v = f.reviewEvery;
        if (v === null) every = null;
        else if (typeof v === "number" && v >= 1 && v <= 3650) every = { n: Math.round(v), unit: "day" };
        else if (v && typeof v === "object" && Number.isInteger(v.n) && v.n >= 1 && v.n <= 365 && ["day", "week", "month"].includes(v.unit)) every = { n: v.n, unit: v.unit };
        else throw new Error("reviewEvery must be days, {n, unit: day | week | month} or null");
      }
      const rest = Object.assign({}, f); delete rest.reviewEvery; delete rest.id;
      const out = pu0 ? pu0([id, rest], r) : { id };
      if (every !== undefined) { const q = S.projects[id]; q.reviewEvery = every; saveProject(q); }
      const q = S.projects[id];
      return Object.assign({}, out, { reviewAt: q.reviewAt || null, reviewEvery: q.reviewEvery || null });
    };
    API["projects.list"] = () => activeProjects().map(p => ({ id: p.id, name: p.name, status: p.status, areaId: p.areaId || null, reviewAt: p.reviewAt || null, reviewEvery: p.reviewEvery || null, lastReviewedAt: p.lastReviewedAt || null, due: p.due || null, start: p.start || null }));
  }
  const BOOT9 = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="w9"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;t.tasks.addMany=function(l){return c("tasks.addMany",[l])};t.tasks.updateMany=function(l){return c("tasks.updateMany",[l])};t.tasks.page=function(q,o){return c("tasks.page",[q||"",o||{}])};t.limits=function(){return c("limits",[])};})();`;
  window.OXPLG_BOOT = String(window.OXPLG_BOOT || "") + "\n" + BOOT9;

  /* ======================================================================
     2. DEFAULT TIMES FOR DUE, DEFER AND PLANNED DATES (OmniFocus 80)
        settings.defaultDueTime (existing, quick add), defaultStartTime, defaultPlannedTime ("HH:MM" or null). A date
        set without a time — in the drawer, a date picker, a quick date, a reschedule, quick add — gets the default time
        of its field. Clearing the time of a date (same day) keeps it date-only; automations, sync, imports and plug-ins
        (updates that name who made them) are left alone.
     ====================================================================== */
  const DEF_KEY = { due: "defaultDueTime", start: "defaultStartTime", planned: "defaultPlannedTime" };
  const defTime = f => { const v = S.settings[DEF_KEY[f]]; return typeof v === "string" && TIME_RE.test(v) ? v : null; };
  W.defTime = defTime;
  function withDefaults(patch, prev) {
    let out = patch;
    Object.keys(DEF_KEY).forEach(f => {
      const v = patch[f]; if (typeof v !== "string" || !DATE_RE.test(v)) return;
      const tm = defTime(f); if (!tm) return;
      const before = prev && prev[f] ? String(prev[f]) : "";
      if (before && before.slice(0, 10) === v) return; // same day: the time was cleared on purpose
      if (out === patch) out = Object.assign({}, patch);
      out[f] = v + "T" + tm;
    });
    return out;
  }
  W.withDefaults = withDefaults;
  if (typeof updateTask === "function") {
    const u0 = updateTask;
    updateTask = function (id, patch, opts) { // eslint-disable-line no-global-assign
      const t = S.tasks[id];
      if (t && patch && typeof patch === "object" && !(opts && opts.by && opts.by !== "you")) patch = withDefaults(patch, t);
      return u0.call(this, id, patch, opts);
    };
  }
  if (typeof fieldsFromParsed === "function") {
    const ff0 = fieldsFromParsed;
    fieldsFromParsed = function (p) { // eslint-disable-line no-global-assign
      const f = ff0.apply(this, arguments);
      if (!p) return f;
      const typed = {}; ["start", "planned"].forEach(k => { if (typeof p[k] === "string" && DATE_RE.test(p[k]) && f[k] === p[k]) typed[k] = p[k]; });
      return Object.assign(f, withDefaults(typed, null));
    };
  }
  const timeIn = (k, label) => `<label class="lbl">${esc(label)}<input class="ctl" type="time" value="${esc(S.settings[k] || "")}" data-act-change="w9d-time" data-k="${k}" style="max-width:160px"></label>`;
  sec("w9d-times", () => IT("timesTitle", "Default times"), () => `<p class="muted w9d-small">${esc(IT("timesSub", "A date you set without a time gets this time: in the task details, date pickers, quick dates and quick add. Leave a field empty to keep those dates date-only."))}</p>
    <div class="fl-grid">${timeIn("defaultDueTime", IT("timeDue", "Due"))}${timeIn("defaultStartTime", IT("timeStart", "Start / defer"))}${timeIn("defaultPlannedTime", IT("timePlanned", "Planned"))}</div>`, "general");
  ACT["w9d-time"] = el => { const k = el.dataset.k; if (!Object.values(DEF_KEY).includes(k)) return; S.settings[k] = TIME_RE.test(el.value) ? el.value : null; saveSettings(); };

  /* ======================================================================
     3. SHOW OR HIDE ONE SUBSCRIBED CALENDAR IN TODAY AND UPCOMING (Things 68)
        settings.w9dCalHide {feedId: true} (synced). The calendar stays subscribed and keeps showing in Calendar,
        the Planner and free-time counts; only the Today and Upcoming lists leave its events out.
     ====================================================================== */
  const calHide = () => S.settings.w9dCalHide || {};
  let inLists = 0;
  if (typeof listCalEvents === "function") {
    const lc0 = listCalEvents;
    listCalEvents = function () { // eslint-disable-line no-global-assign
      const r = lc0.apply(this, arguments);
      if (!inLists || !Array.isArray(r)) return r;
      const h = calHide(); return Object.keys(h).length ? r.filter(e => !(e && e.feedId && h[e.feedId])) : r;
    };
  }
  ["calEventsTodayHTML", "calEventsDayHTML"].forEach(name => {
    if (typeof window[name] !== "function") return;
    const f0 = window[name];
    const f = function () { inLists++; try { return f0.apply(this, arguments); } finally { inLists--; } };
    Object.defineProperty(f, "cache", { get: () => f0.cache, set: v => { f0.cache = v; }, configurable: true });
    window[name] = f;
  });
  const vxSec = SETTINGS_SECTIONS.find(x => x && x.id === "vx-ics");
  if (vxSec) {
    const h0 = vxSec.html;
    vxSec.html = function () {
      const html = h0.apply(this, arguments); const fs = S.settings.vxIcs || []; let i = 0; const h = calHide();
      return html.replace(/<div class="vx-feed"><b>([\s\S]*?)<\/b>/g, (m, name) => {
        const f = fs[i++]; if (!f) return m;
        return `<div class="vx-feed" data-w9d-feed="${esc(f.id)}"><b>${name}</b><label class="switch w9d-calshow"><input type="checkbox" data-act-change="w9d-cal-show" data-v="${esc(f.id)}" ${h[f.id] ? "" : "checked"}><span>${esc(IT("calShow", "Show in Today and Upcoming"))}</span></label>`;
      });
    };
  }
  ACT["w9d-cal-show"] = el => {
    const h = Object.assign({}, calHide()); if (el.checked) delete h[el.dataset.v]; else h[el.dataset.v] = true;
    S.settings.w9dCalHide = h; if (typeof calEventsDayHTML === "function") calEventsDayHTML.cache = null; saveSettings();
  };

  /* ======================================================================
     4. EXPORT EVERYTHING AS ONE ZIP (VK-S01)
        trellis-export-<date>.zip: backup.json (the normal JSON backup of every workspace, restorable on its own),
        attachments/<task or project id>/<attachment id>-<name> (inline files, files in the asset store and large files
        kept in this device's IndexedDB), manifest.json (what is where, and files that live on another device).
        Restore from ZIP puts the large files back into this device's storage and hands backup.json to the usual
        Replace / Merge restore.
     ====================================================================== */
  const safeName = s => String(s || "file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
  const exportObj = () => { const d = typeof allWorkspacesData === "function" ? (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(allWorkspacesData()) : allWorkspacesData()) : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings }; return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; };
  function dataUrlBytes(u) {
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(u || "")); if (!m) return null;
    if (m[2]) { const bin = atob(m[3]); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new TextEncoder().encode(decodeURIComponent(m[3]));
  }
  async function attBytes(a) {
    if (a.kind === "link") return null;
    if (a.data) return dataUrlBytes(a.data);
    if (a.local === "idb") {
      if (a.device && a.device !== deviceId()) return null;
      const files = window.W7D && W7D.files; if (!files) return null;
      const b = await files.getFile(a.id).catch(() => null); return b ? new Uint8Array(await b.arrayBuffer()) : null;
    }
    const src = typeof attSrc === "function" ? attSrc(a) : a.url;
    if (!src || /^data:text\/plain/.test(src)) return null;
    try { const r = await (W.fetch || fetch)(src); if (!r.ok) return null; return new Uint8Array(await r.arrayBuffer()); } catch (e) { return null; }
  }
  async function buildZip() {
    const data = exportObj(); const files = [{ name: "backup.json", data: JSON.stringify(data, null, 2) }];
    const manifest = { format: "trellis-export", version: 1, exportedAt: data.exportedAt, device: deviceName() || deviceId(), files: [], missing: [] };
    const owners = data.tasks.map(t => ["task", t]).concat(data.projects.map(p => ["project", p]));
    const used = new Set();
    for (const [kind, o] of owners) {
      for (const a of (o && o.attachments) || []) {
        if (!a || !a.id || a.kind === "link") continue;
        const bytes = await attBytes(a);
        if (!bytes) { manifest.missing.push({ owner: o.id, kind, id: a.id, name: a.name || "", why: a.local === "idb" && a.device !== deviceId() ? "on " + (a.deviceName || "another device") : "unavailable" }); continue; }
        let path = `attachments/${o.id}/${a.id}-${safeName(a.name)}`; if (used.has(path)) path += "-" + used.size; used.add(path);
        files.push({ name: path, data: bytes });
        manifest.files.push({ path, owner: o.id, kind, id: a.id, name: a.name || "", size: bytes.length, type: a.type || "", local: a.local === "idb" });
      }
    }
    files.splice(1, 0, { name: "manifest.json", data: JSON.stringify(manifest, null, 2) });
    return { bytes: Zip.write(files), manifest };
  }
  W.buildZip = buildZip;
  function deliver(filename, data, type) {
    W.saved = { filename, size: data.length, bytes: data };
    const blob = new Blob([data], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) {
      Promise.resolve(CAP.downloads.save(new File([blob], filename, { type }))).then(() => toast(IT("zipSaved", "Saved {name}", { name: filename })), () => toast(IT("zipNotSaved", "The file wasn't saved.")));
      return;
    }
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("zipSaved", "Saved {name}", { name: filename }));
    } catch (e) { toast(IT("zipNotSaved", "The file wasn't saved.")); }
  }
  ACT["w9d-zip"] = async () => {
    if (W.busy.zip || typeof Zip === "undefined" || !Zip.write) return;
    W.busy.zip = true; say("zip", IT("zipBusy", "Collecting tasks and files…"));
    try {
      const { bytes, manifest } = await buildZip();
      deliver(`trellis-export-${today()}.zip`, bytes, "application/zip");
      say("zip", manifest.missing.length ? IT("zipMissing", "Files exported: {count}. Files kept on another device, not in the ZIP: {missing} (see manifest.json).", { count: manifest.files.length, missing: manifest.missing.length }) : IT("zipDone", "Exported your data. Files included: {count}.", { count: manifest.files.length }), manifest.missing.length ? "" : "ok");
    } catch (e) { say("zip", IT("zipFail", "Couldn't build the ZIP: {msg}", { msg: String((e && e.message) || e).slice(0, 160) }), "err"); }
    finally { W.busy.zip = false; refresh(); }
  };
  /** Restore: large files back into this device's storage, then backup.json through the usual restore screen. */
  async function restoreZip(file) {
    const entries = await Zip.read(file);
    const get = n => entries.find(e => e.name === n);
    const bj = get("backup.json"); if (!bj) throw new Error(IT("zipNoBackup", "This ZIP has no backup.json."));
    const data = JSON.parse(new TextDecoder().decode(bj.data));
    let man = null; try { const m = get("manifest.json"); man = m ? JSON.parse(new TextDecoder().decode(m.data)) : null; } catch (e) { man = null; }
    const files = window.W7D && W7D.files; let put = 0;
    if (man && Array.isArray(man.files) && files) {
      const byId = {}; man.files.filter(x => x.local).forEach(x => { byId[x.id] = x; });
      for (const coll of [data.tasks || [], data.projects || []]) for (const o of coll) for (const a of (o && o.attachments) || []) {
        const x = a && byId[a.id]; const e = x && get(x.path); if (!e) continue;
        await files.putFile(a.id, new Blob([e.data], { type: a.type || "application/octet-stream" }));
        a.device = deviceId(); a.deviceName = deviceName() || a.deviceName || ""; put++;
      }
    }
    W.lastRestore = { put };
    const json = new File([JSON.stringify(data)], "backup.json", { type: "application/json" });
    if (ACT["fl-change"]) ACT["fl-change"]({ files: [json], value: "", dataset: { do: "restore-file" } }, null, {});
    return put;
  }
  W.restoreZip = restoreZip;
  ACT["w9d-zip-restore"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    try { const n = await restoreZip(f); say("zip", n ? IT("zipRestored", "Large files back on this device: {count}. Choose Replace or Merge to restore the rest.", { count: n }) : ""); }
    catch (e) { say("zip", IT("zipBad", "Couldn't read this ZIP: {msg}", { msg: String((e && e.message) || e).slice(0, 160) }), "err"); }
  };
  sec("w9d-zip", () => IT("zipTitle", "Export everything (ZIP)"), () => `<p class="muted w9d-small">${esc(IT("zipSub", "One ZIP with your full backup (every workspace) and every attached file, including large files kept on this device."))}</p>
    <div class="fl-inline"><button type="button" class="btn" data-act="w9d-zip" ${W.busy.zip ? "disabled" : ""}>${ic("archive")}${esc(IT("zipBtn", "Export ZIP"))}</button><label class="btn" style="cursor:pointer">${ic("history")}${esc(IT("zipRestore", "Restore from ZIP"))}<input type="file" hidden accept=".zip,application/zip" data-act-change="w9d-zip-restore"></label></div>${msgHTML("zip")}`, "data");

  /* ======================================================================
     5. TRASH: 30-DAY PRESET (VK-TR05). Same setting as "Keep trash for (days)"; an explicit choice is never migrated.
     ====================================================================== */
  const TRASH = [[30, () => IT("trash30", "30 days (Vikunja)")], [90, () => IT("trash90", "90 days (Mindwtr)")]];
  sec("w9d-trash", () => IT("trashTitle", "Empty the trash after"), () => { const d = S.settings.trashDays || 90; return `<span class="seg" role="group" aria-label="${esc(IT("trashTitle", "Empty the trash after"))}">${TRASH.map(([n, l]) => `<button type="button" class="${d === n ? "on" : ""}" aria-pressed="${d === n}" data-act="w9d-trash" data-v="${n}">${esc(l())}</button>`).join("")}</span>${TRASH.some(([n]) => n === d) ? "" : ` <span class="muted w9d-small">${esc(IT("trashOther", "Now: {count, plural, one {# day} other {# days}}", { count: d }))}</span>`}`; }, "data");
  ACT["w9d-trash"] = el => { const n = +el.dataset.v; if (![30, 90].includes(n)) return; S.settings.trashDays = n; S.settings.trashDaysSet = true; saveSettings(); refresh(); };

  /* ======================================================================
     6. KEEP THE TIMER RUNNING WHEN THE TRACKED TASK IS DONE (SP-TT05). settings.keepTrackingOnDone (synced);
        js/tasks/time-tracking.js's completion hook checks it, so the timer, its time and the "start the next My Day task" choice
        are left alone while it is on.
     ====================================================================== */
  sec("w9d-track", () => IT("trackTitle", "When the tracked task is done"), () => swHTML("w9d-keep", !!S.settings.keepTrackingOnDone, IT("trackKeep", "Keep the timer running"), IT("trackKeepSub", "Like Super Productivity: time keeps counting on the done task until you stop or switch. Off: tracking stops (or moves to the next My Day task)."), ""), "time");
  ACT["w9d-keep"] = el => { S.settings.keepTrackingOnDone = !!el.checked; saveSettings(); };

  /* ======================================================================
     7. REPEAT MODES (recurrence.mode, Engine.complete in js/core/engine.js)
        "copy" (default, absent): completing keeps a done copy and adds the next instance.
        "byDate" (Super Productivity SP-R04): each instance is added on its date, whether or not the previous one is
          done; completing adds nothing. The sweep (load, hourly, after completing) adds the latest instance whose date
          has come (missed older dates are not back-filled). Fixed schedules only (strategy strict).
        "inPlace" (Vikunja VK-D09): completing moves this same task's dates (start, due, end, review, reminders) to the
          next occurrence and resets its checklist; it stays open, keeps its id, comments and history.
     ====================================================================== */
  const anchorOf = x => { const a = x && (x.due || x.start || x.reviewAt); return a ? String(a).slice(0, 10) : null; };
  function spawnByDate() {
    if (typeof Recur === "undefined") return 0;
    const T0 = today(); let made = 0;
    const succ = new Set(); Object.values(S.tasks).forEach(x => { if (live(x) && x.copiedFrom) succ.add(x.copiedFrom); });
    all().filter(t => live(t) && t.recurrence && t.recurrence.mode === "byDate" && !t.recurrence.paused && !t.recurrence.cancelledSeries && !t.cancelled && t.status !== "archived"
      && (!t.recurrence.strategy || t.recurrence.strategy === "strict") && !succ.has(t.id) && !(t.repeatedTo && live(S.tasks[t.repeatedTo]))).forEach(t => {
      if (!anchorOf(t) || anchorOf(t) >= T0) return;
      let cur = t, last = null; const skip = (t.recurrence.skipDates || []);
      for (let i = 0; i < 800; i++) {
        let r = null; try { r = Recur.skip(cur, { now: new Date() }); } catch (e) { r = null; }
        if (!r || r.ended) break;
        const d = String(r.due || r.start || r.reviewAt || "").slice(0, 10); if (!d || d > T0) break;
        if (!skip.includes(d)) last = r;
        cur = Object.assign({}, cur, { start: r.start || null, due: r.due || null, end: r.end || null, reviewAt: r.reviewAt || null, recurrence: Object.assign({}, cur.recurrence, { occurrence: r.occurrence }, r.anchorDay ? { anchorDay: r.anchorDay } : {}) });
      }
      if (!last) return;
      const nx = Engine.buildNext(t, last, new Date(), newId);
      nx.activity = [{ at: Date.now(), field: "created", from: null, to: null, by: "automation" }];
      if (typeof placeInBuckets === "function") placeInBuckets(nx, "new");
      const p = S.projects[nx.projectId]; if (p) { nx.num = p.nextNum || 1; p.nextNum = nx.num + 1; saveProject(p); }
      Store.place("tasks", nx); saveTask(nx);
      const real = S.tasks[t.id]; const [x, y] = Engine.relate(nx, real, "copiedfrom"); Object.assign(nx, x); Object.assign(real, y);
      real.repeatedTo = nx.id; saveTask(real); saveTask(nx); remindersChanged(nx);
      const pid = Engine.parentOf ? Engine.parentOf(real, S.tasks) : null; if (pid && typeof relateTasks === "function") relateTasks(pid, nx.id, "subtask");
      made++;
    });
    W.lastSpawn = made;
    return made;
  }
  W.spawnByDate = spawnByDate;
  // js/tasks/time-tracking.js "If you fall behind → only keep the latest" rolls an overdue repeat forward; a by-date or in-place
  // series keeps its instances where they are.
  if (typeof SP !== "undefined" && SP && typeof SP.behindRoll === "function") { const br0 = SP.behindRoll; SP.behindRoll = function (t) { return t && t.recurrence && t.recurrence.mode && t.recurrence.mode !== "copy" ? null : br0.apply(this, arguments); }; }
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(spawnByDate);
  COMPLETE_HOOKS.push(t => { if (t && t.recurrence && t.recurrence.mode === "byDate") setTimeout(() => { try { if (spawnByDate()) scheduleRender(); } catch (e) { console.error(e); } }, 0); });
  if (typeof completeTask === "function") {
    const c0 = completeTask;
    completeTask = function (id, opts = {}) { // eslint-disable-line no-global-assign
      const t = S.tasks[id];
      if (!t || isDoneStatus(t) || !t.recurrence || t.recurrence.mode !== "inPlace" || t.recurrence.paused || typeof Recur === "undefined") return c0.apply(this, arguments);
      const before = clone(t);
      const r = Engine.complete(t, { now: new Date(), newId, completedAt: opts.completedAt });
      if (!r.inPlace) return c0.apply(this, arguments); // series ended: a normal last completion
      Object.keys(r.task).forEach(k => { if (r.task[k] === undefined) delete t[k]; });
      Object.assign(t, JSON.parse(JSON.stringify(r.task)));
      logActivity(t, "repeat", anchorOf(before), anchorOf(t), "you");
      saveTask(t); remindersChanged(t); logCompletion(1);
      S.alerts = (S.alerts || []).filter(x => x !== id);
      const tr = S.settings.tracking; if (tr && tr.taskId === id && !S.settings.keepTrackingOnDone && typeof spStop === "function") spStop({ silent: true });
      const when = t.due || t.start; W.lastInPlace = id;
      toast(when ? IT("inPlaceDone", "Done. Moved to {when}.", { when: typeof fmtWhen === "function" ? fmtWhen(when) : when }) : IT("inPlaceDone2", "Done. Its next occurrence is set."), () => {
        Object.keys(t).forEach(k => { if (!(k in before)) delete t[k]; }); Object.assign(t, before); saveTask(t); remindersChanged(t); logCompletion(-1);
      });
      return t;
    };
  }
  const MODE_L = () => [["copy", IT("modeCopy", "Keep a done copy, then add the next one")], ["inPlace", IT("modeInPlace", "Move this task's dates forward (Vikunja)")], ["byDate", IT("modeByDate", "Add each repeat on its date, done or not (Super Productivity)")]];
  DRAWER_SECTIONS.push(t => {
    if (!t || !t.recurrence || t.deletedAt) return "";
    const m = t.recurrence.mode || "copy"; const fixed = !t.recurrence.strategy || t.recurrence.strategy === "strict";
    return `<div class="w9d-rmode"><label class="lbl">${esc(IT("modeTitle", "Repeat mode"))}<select class="ctl sm" data-act-change="w9d-rmode" data-id="${esc(t.id)}">${MODE_L().map(([v, l]) => `<option value="${v}" ${m === v ? "selected" : ""} ${v === "byDate" && !fixed ? "disabled" : ""}>${esc(l)}</option>`).join("")}</select></label></div>`;
  });
  ACT["w9d-rmode"] = el => {
    const t = S.tasks[el.dataset.id]; if (!t || !t.recurrence) return;
    const v = el.value; const rec = Object.assign({}, t.recurrence); if (v === "copy") delete rec.mode; else if (MODES.includes(v)) rec.mode = v; else return;
    if (v === "byDate" && rec.strategy && rec.strategy !== "strict") return;
    updateTask(t.id, { recurrence: rec }); if (v === "byDate") spawnByDate(); if (S.openId && typeof renderDrawer === "function") renderDrawer();
  };

  /* ======================================================================
     8. NESTED PROJECT FOLDERS (SP-A14): area.parentId puts an area inside another area (any depth). The sidebar and
        the Projects page list folders depth-first and indented; a folder with folders inside can be folded (per
        device, layout pref w9dFold). The Area filter on a folder includes the folders inside it. Set it in the area
        dialog ("Inside"). Deleting a folder moves the folders inside it up a level.
     ====================================================================== */
  const areasAll = () => visibleAreas().filter(Boolean);
  const parentOf = a => { const p = a && a.parentId && areasAll().find(x => x.id === a.parentId); return p || null; };
  function descendants(id) { const out = new Set(); let grew = true; while (grew) { grew = false; areasAll().forEach(a => { if (a.parentId && (a.parentId === id || out.has(a.parentId)) && !out.has(a.id) && a.id !== id) { out.add(a.id); grew = true; } }); } return out; }
  function depthOf(a) { let d = 0, cur = a; const seen = new Set(); while (cur && cur.parentId && !seen.has(cur.id) && d < 12) { seen.add(cur.id); cur = parentOf(cur); if (cur) d++; } return d; }
  /** Area ids depth-first (children right after their parent, original order among siblings). */
  function areaOrder() {
    const list = areasAll(); const ids = new Set(list.map(a => a.id)); const out = []; const seen = new Set();
    const kids = pid => list.filter(a => (a.parentId && ids.has(a.parentId) ? a.parentId : null) === pid);
    const walk = (pid, d) => kids(pid).forEach(a => { if (seen.has(a.id) || d > 12) return; seen.add(a.id); out.push(a.id); walk(a.id, d + 1); });
    walk(null, 0); list.forEach(a => { if (!seen.has(a.id)) out.push(a.id); }); // cycles: keep them listed
    return out;
  }
  W.areaOrder = areaOrder; W.descendants = descendants;
  const nested = () => areasAll().some(a => a.parentId && parentOf(a));
  const folded = () => (typeof lpGet === "function" ? lpGet("w9dFold", {}) : {}) || {};
  function nestSide() {
    if (!nested()) return;
    const box = $q('#side [data-nav-group="projects"] .nav-items'); if (!box) return;
    const kids = [...box.children]; const blocks = []; let cur = null;
    kids.forEach(el => { if (el.classList.contains("area-name")) { cur = { id: el.hasAttribute("data-area-drop") ? el.getAttribute("data-area-drop") : null, els: [el] }; blocks.push(cur); } else if (cur) cur.els.push(el); else blocks.push({ id: null, els: [el] }); });
    const byId = {}; blocks.forEach(b => { if (b.id) byId[b.id] = b; });
    const first = blocks.findIndex(b => b.id); if (first < 0) return;
    const order = areaOrder().filter(id => byId[id]); const fo = folded();
    const hiddenBy = id => { let a = areasAll().find(x => x.id === id); const seen = new Set(); while (a && a.parentId && !seen.has(a.id)) { seen.add(a.id); if (fo[a.parentId]) return true; a = parentOf(a); } return false; };
    const lastArea = blocks.length - 1 - blocks.slice().reverse().findIndex(b => b.id);
    const nextEl = (blocks.slice(lastArea + 1).find(b => !b.id) || { els: [null] }).els[0];
    const frag = document.createDocumentFragment();
    order.forEach(id => {
      const b = byId[id]; const a = areasAll().find(x => x.id === id); const d = depthOf(a); const hasKids = descendants(id).size > 0;
      b.els.forEach(el => { el.style.marginInlineStart = d ? d * 12 + "px" : ""; el.classList.toggle("w9d-sub", d > 0); if (hiddenBy(id)) el.hidden = true; });
      const head = b.els[0];
      if (hasKids && !head.querySelector(".w9d-fold")) head.insertAdjacentHTML("beforeend", `<button type="button" class="w9d-fold" data-act="w9d-fold" data-v="${esc(id)}" aria-expanded="${!fo[id]}" aria-label="${esc(IT("foldFolder", "Show or hide the folders inside"))}"><svg class="i mini fold ${fo[id] ? "" : "open"}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.arrowr}</svg></button>`);
      b.els.forEach(el => frag.appendChild(el));
    });
    box.insertBefore(frag, nextEl && nextEl.parentNode === box ? nextEl : null);
  }
  W.nestSide = nestSide;
  if (typeof renderSide === "function") renderSide = (orig => function () { const r = orig.apply(this, arguments); try { nestSide(); } catch (e) { console.error(e); } return r; })(renderSide); // eslint-disable-line no-global-assign
  ACT["w9d-fold"] = (el, e) => { if (e) e.stopPropagation(); const f = Object.assign({}, folded()); if (f[el.dataset.v]) delete f[el.dataset.v]; else f[el.dataset.v] = true; lpSet("w9dFold", f); if (typeof renderSide === "function") renderSide(); };
  AFTER.push(meta => {
    if (!meta || meta.kind !== "projects" || !nested()) return;
    const root = $q("#viewBody .pjl"); if (!root) return;
    const groups = [...root.querySelectorAll(":scope > .pjl-group")]; const by = {}; groups.forEach(g => { by[g.dataset.pjlGroup] = g; });
    const none = by[""]; areaOrder().forEach(id => { const g = by[id]; if (!g) return; const d = depthOf(areasAll().find(x => x.id === id)); g.style.marginInlineStart = d ? d * 16 + "px" : ""; root.insertBefore(g, none || null); });
  });
  if (typeof areaFiltered === "function") {
    const af0 = areaFiltered;
    areaFiltered = function () { // eslint-disable-line no-global-assign
      const f = S.ui.areaFilter; if (!f || !nested() || !Object.keys(f).length) return af0.apply(this, arguments);
      const x = Object.assign({}, f); Object.keys(f).forEach(id => { if (f[id]) descendants(id).forEach(k => { if (!f[k]) x[k] = f[id]; }); });
      S.ui.areaFilter = x; try { return af0.apply(this, arguments); } finally { S.ui.areaFilter = f; }
    };
  }
  function parentSelect(a) {
    const bad = a ? descendants(a.id) : new Set(); if (a) bad.add(a.id);
    const opts = areaOrder().map(id => areasAll().find(x => x.id === id)).filter(x => x && !bad.has(x.id));
    return `<label class="lbl w9d-parent">${esc(IT("inside", "Inside"))}<select class="ctl" name="w9dParent"><option value="">${esc(IT("insideNone", "No folder (top level)"))}</option>${opts.map(x => `<option value="${esc(x.id)}" ${a && a.parentId === x.id ? "selected" : ""}>${esc(" ".repeat(depthOf(x)) + x.name)}</option>`).join("")}</select></label>`;
  }
  function injectParent(a) {
    const form = $q('#modalWrap form[data-form="pj-area"]'); if (!form || form.querySelector(".w9d-parent") || !areasAll().filter(x => !a || x.id !== a.id).length) return;
    const name = form.querySelector('label.lbl'); if (name) name.insertAdjacentHTML("afterend", parentSelect(a));
  }
  ["new-area", "edit-area", "pj-area-del"].forEach(k => {
    const f0 = ACT[k]; if (!f0) return;
    ACT[k] = function (el) { const r = f0.apply(this, arguments); try { const id = el && el.dataset && el.dataset.id; const a = id ? areasAll().find(x => x.id === id) : null; if (k !== "pj-area-del" || a) injectParent(k === "new-area" ? null : a); } catch (e) { console.error(e); } return r; };
  });
  if (ACT["pj-area-del"]) {
    const d0 = ACT["pj-area-del"];
    ACT["pj-area-del"] = function (el) {
      const id = el && el.dataset.id; const a = areasAll().find(x => x.id === id); const up = a ? a.parentId || null : null;
      const r = d0.apply(this, arguments);
      if (a && !areasAll().some(x => x.id === id)) { let ch = false; areasAll().forEach(x => { if (x.parentId === id) { if (up) x.parentId = up; else delete x.parentId; x.updatedAt = Date.now(); ch = true; } }); if (ch) saveSettings(); }
      return r;
    };
  }
  if (ACT["form:pj-area"]) {
    const s0 = ACT["form:pj-area"];
    ACT["form:pj-area"] = function (form) {
      const sel = form.querySelector('[name="w9dParent"]'); const want = sel ? sel.value || null : undefined; const id = form.dataset.id; const before = new Set(areasAll().map(a => a.id));
      const r = s0.apply(this, arguments);
      if (want !== undefined) {
        const a = id ? areasAll().find(x => x.id === id) : areasAll().find(x => !before.has(x.id));
        if (a && (a.parentId || null) !== want && (!want || (want !== a.id && !descendants(a.id).has(want)))) { if (want) a.parentId = want; else delete a.parentId; a.updatedAt = Date.now(); saveSettings(); }
      }
      return r;
    };
  }

  /* ======================================================================
     9. MICROSOFT PLANNER (MS To Do 48 / 11)
        Imported Planner tasks show "plan · bucket" (ext.ref.plan / ext.ref.bucket, js/integrations-extra.js).
        "Assigned to me" (route assigned): open Planner tasks assigned to the signed-in user, plus tasks whose person is
        your own name (settings.myName). With a default plan, unassigned plan tasks import only when the source opts in.
     ====================================================================== */
  const plRef = t => (t && t.ext && t.ext.system === "planner" && t.ext.ref) || null;
  ROW_META.push(t => { const r = plRef(t); if (!r || !(r.plan || r.bucket)) return ""; const s = [r.plan, r.bucket].filter(Boolean).join(" · "); return `<span class="w9d-plan" title="${esc(IT("plannerAt", "Microsoft Planner: {where}", { where: s }))}">${ic("list")}${esc(s)}</span>`; });
  DRAWER_SECTIONS.push(t => { const r = plRef(t); if (!r || !(r.plan || r.bucket)) return ""; return `<p class="muted w9d-small w9d-plan-d">${esc(IT("plannerAt", "Microsoft Planner: {where}", { where: [r.plan, r.bucket].filter(Boolean).join(" · ") }))}</p>`; });
  const myName = () => String(S.settings.myName || "").trim().toLowerCase();
  function assignedToMe(t) {
    if (!live(t) || !isOpen(t)) return false;
    const r = plRef(t); if (r && r.mine !== false && !r.unassigned) return true;
    const me = myName(); return !!me && [].concat(t.assignees || [], t.assignee || []).some(n => String(n).trim().toLowerCase() === me); // several assignees (js/plane/work-items.js)
  }
  W.assignedToMe = assignedToMe;
  if (typeof SMART_NAV_ALL !== "undefined" && Array.isArray(SMART_NAV_ALL) && !SMART_NAV_ALL.includes("assigned")) SMART_NAV_ALL.push("assigned");
  NAV_EXTRA.push({ group: "more", route: "assigned", label: IT("asgTitle", "Assigned to me"), icon: "person", count: () => all().filter(assignedToMe).length || "" });
  ROUTES.push(route => (route === "assigned" ? { kind: "w9d-assigned", title: IT("asgTitle", "Assigned to me"), sub: IT("asgSub", "Planner tasks assigned to you, and tasks with your name as the person."), noQuickAdd: true } : null));
  BODY["w9d-assigned"] = () => {
    const list = areaFiltered(all().filter(assignedToMe)).sort(typeof byDefault === "function" ? byDefault : () => 0);
    const form = `<form class="hstack w9d-me" data-form="w9d-me" autocomplete="off"><label class="lbl">${esc(IT("asgName", "Your name as a person on tasks"))}<input class="ctl sm" name="me" value="${esc(S.settings.myName || "")}" maxlength="80" list="w9dPeople"></label><datalist id="w9dPeople">${(S.settings.people || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist><button class="btn sm">${esc(IT("asgSave", "Save"))}</button></form>`;
    if (!list.length) return form + emptyHTML("person", IT("asgEmpty", "Nothing assigned to you"), IT("asgEmptySub", "Connect Microsoft Planner in Settings → Integrations, or set your name above."));
    const by = {}; list.forEach(t => { const r = plRef(t); const k = r ? [r.plan || "Planner", r.bucket].filter(Boolean).join(" · ") : IT("asgOther", "Other tasks"); (by[k] = by[k] || []).push(t); });
    return form + Object.keys(by).map(k => groupHTML(k, by[k], { key: "w9d-asg-" + k })).join("");
  };
  ACT["form:w9d-me"] = form => { S.settings.myName = form.me.value.trim().slice(0, 80) || null; saveSettings(); renderBody(); };
  const plSec = SETTINGS_SECTIONS.find(x => x && x.id === "w6d-planner");
  if (plSec) {
    const h0 = plSec.html;
    plSec.html = function () {
      let html = h0.apply(this, arguments);
      const srcs = (() => { try { return (window.GXUI && GXUI.srcList ? GXUI.srcList() : META().get("gxSources", [])) || []; } catch (e) { return []; } })();
      srcs.filter(s => s.type === "planner").forEach(s => {
        const box = `<div class="w9d-pl-un">${`<label class="switch"><input type="checkbox" data-act-change="w9d-pl-un" data-v="${esc(s.id)}" ${s.includeUnassigned ? "checked" : ""} ${s.planId ? "" : "disabled"}><span>${esc(IT("plUnassigned", "Also import the plan's unassigned tasks"))}<div class="sub">${esc(IT("plUnassignedSub", "Off: only tasks assigned to you come in, like To Do's Assigned to me."))}</div></span></label>`}</div>`;
        const marker = `data-src="${esc(s.id)}">`; const i = html.indexOf(marker); if (i < 0) return;
        const end = html.indexOf("</div>", html.indexOf("fl-grid", i)); // after the plan / bucket grid
        html = end > 0 ? html.slice(0, end + 6) + box + html.slice(end + 6) : html;
      });
      return html;
    };
  }
  ACT["w9d-pl-un"] = el => {
    if (!(window.GXUI && GXUI.srcList && GXUI.srcSave)) return;
    GXUI.srcSave(GXUI.srcList().map(s => (s.id === el.dataset.v ? Object.assign({}, s, { includeUnassigned: !!el.checked, sentToServer: false }) : s)));
    refresh();
  };

  /* ======================================================================
     10. TRACKING PRESENCE SOONER (SP-X05). js/wave7-data.js publishes settings.trackPresence and kicks a sync when
         tracking starts or stops. Here: starting / stopping publishes at once (not on the next 3-second check), and
         while another device is tracking (or this one is, so a "stop" from elsewhere arrives) a light sync runs every
         20 s (60 s when only this device tracks) while the page is visible, and when it becomes visible again.
         No push channel exists on the sync server, so this is polling; each poll is one normal sync.
     ====================================================================== */
  const POLL_OTHER = 20000, POLL_SELF = 60000, STALE = 18 * 3600e3;
  const provider = () => { try { return (META().get("sync", {}) || {}).provider || ""; } catch (e) { return ""; } };
  function othersTracking() {
    const P = S.settings.trackPresence && typeof S.settings.trackPresence === "object" ? S.settings.trackPresence : {}; const me = deviceId(); const now = Date.now();
    return Object.keys(P).filter(k => !k.startsWith("stop:") && k !== me).map(k => Object.assign({ id: k }, P[k])).filter(e => e && e.on && e.taskId && e.since && now - e.since < STALE && !((P["stop:" + e.id] || {}).at >= e.since));
  }
  W.othersTracking = othersTracking;
  let lastPoll = 0, polling = false;
  function lightSync(why) {
    const p = provider(); if (!p || polling || window.W5B_SANDBOX || typeof syncNow !== "function") return false;
    polling = true; lastPoll = Date.now(); W.polls++; W.lastPollWhy = why;
    Promise.resolve().then(() => syncNow(p)).then(() => { if (window.W7D && W7D.presenceCheck) W7D.presenceCheck(); }, () => {}).finally(() => { polling = false; });
    return true;
  }
  W.lightSync = lightSync;
  function pollTick() {
    if (!S.ready || document.visibilityState === "hidden") return;
    const others = othersTracking().length > 0, self = !!S.settings.tracking;
    if (!others && !self) return;
    const every = others ? POLL_OTHER : POLL_SELF;
    if (Date.now() - lastPoll >= every) lightSync(others ? "other" : "self");
  }
  W.pollTick = pollTick;
  setInterval(() => { try { pollTick(); } catch (e) {} }, 5000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (othersTracking().length || S.settings.tracking) && Date.now() - lastPoll > 5000) lightSync("visible"); });
  ["spStart", "spStop"].forEach(name => {
    if (typeof window[name] !== "function") return;
    const f0 = window[name];
    window[name] = function () { const before = S.settings.tracking ? S.settings.tracking.since : 0; const r = f0.apply(this, arguments); const after = S.settings.tracking ? S.settings.tracking.since : 0; if (before !== after && window.W7D && W7D.presenceCheck) { try { W7D.presenceCheck(); } catch (e) {} } return r; };
  });

  addStyle(`.w9d-small{font-size:12px}.w9d-msg{margin-top:6px}
.w9d-calshow{font-size:12px;margin-left:auto}
.w9d-plan{display:inline-flex;align-items:center;gap:3px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.w9d-fold{background:none;border:0;color:var(--muted);padding:0 2px;margin-inline-start:auto;cursor:pointer;display:inline-flex}
.w9d-rmode{margin-top:8px;min-width:0;max-width:100%}.w9d-rmode .lbl{display:block;min-width:0;max-width:100%}.w9d-rmode select{display:block;box-sizing:border-box;width:100%;max-width:100%;min-width:0;text-overflow:ellipsis}.w9d-pl-un{margin-top:6px}.w9d-me{flex-wrap:wrap;align-items:flex-end;margin-bottom:10px}`);

  return { W, modelFields, withDefaults, buildZip, restoreZip, spawnByDate, areaOrder, assignedToMe, lightSync };
})();
