/* Plug-in object model and limits (W9D: the merged test hook and the shared Settings helpers W9D._h; prefix w9d, strings w9d.*).
 * What plug-ins may write: reminders, attachments, recurrence, UDAs and the other task fields, each checked and capped (W9D.LIMITS,
 * W9D.modelFields), a per-plug-in quota of new tasks, and the PLUGIN_BOOT additions that give plug-ins the wider API.
 * Also the W9D hub other w9d files use (W9D._h: META, refresh, say, msgHTML, deviceId, deviceName, sec, swHTML …), so it loads
 * at start-up. Registers: Layers "orgx:pluginTask" and "plugin:projects.update"; PLUGIN_BOOT. Tests: test/org-extra.smoke.js,
 * test/wave7-data.smoke.js, test/wave9-data.smoke.js. */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return;
  const W = window.W9D = { msg: {}, busy: {}, polls: 0 };
  const { META, msgHTML, cat, deviceId } = settingsKit(W, "w9d"); // js/core/core.js (refresh and say stay: Settings, else the body)
  /** Redraw after a change: Settings while a Settings page is open, else the body. */
  const refresh = () => { if (typeof window.refreshSettings === "function" && /^settings/.test(String(S.route || ""))) window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const $q = $; // js/core/core.js
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, DT_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, TIME_RE = /^\d{2}:\d{2}$/;
  const deviceName = () => META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "") || "";
  const J = JSON.stringify;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const live = t => !!(t && !t.deletedAt);
  const sec = (id, title, html, c) => { SETTINGS_SECTIONS.push({ id, title, html }); cat(id, c); };
  /** A switch row (checkbox with label and optional sub-line) bound to ACT act. */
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
  /** An attachment as plug-ins see it: id, name, type, size, kind (link, device, inline, file), dates and URL; never the stored data. */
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
  /** A task's UDAs as plug-ins see them: namespaced keys only, unsafe names left out. → object or null */
  const udaOut = m => { if (!m || typeof m !== "object") return null; const o = Object.create(null); let n = 0; Object.keys(m).forEach(k => { const i = k.indexOf("."), ns = k.slice(0, i), nm = k.slice(i + 1); if (i > 0 && !BAD.test(ns) && !BAD.test(nm)) { (o[ns] = o[ns] || Object.create(null))[nm] = clone(m[k]); n++; } }); return n ? o : null; };
  let UP = null;
  /** Load lib/uda.js once (UDA validation for plug-in writes). → Promise<TrellisUda> */
  const udaLib = () => UP || (UP = new Promise((res, rej) => { if (window.TrellisUda) return res(window.TrellisUda); const s = document.createElement("script"); s.src = "lib/uda.js"; s.onload = () => res(window.TrellisUda); s.onerror = () => { UP = null; rej(new Error("lib/uda.js didn't load")); }; document.head.appendChild(s); }));
  if (typeof OrgX !== "undefined" && OrgX.pluginTask) Layers.add("orgx:pluginTask", (args, inner) => {
      const t = args[0]; const o = inner(args); if (!t) return o;
      let repeat = null, rrule = null;
      if (t.recurrence && typeof Recur !== "undefined") { try { repeat = Recur.describe(t.recurrence); } catch (e) { repeat = null; } try { rrule = Recur.toRRule(t.recurrence); } catch (e) { rrule = null; } }
      return Object.assign(o, {
        flagged: !!t.starred, starred: !!t.starred, focused: !!VS(t, "focused"),
        recurrence: t.recurrence ? ruleOut(t.recurrence) : null, repeat, rrule,
        reminders: (t.reminders || []).slice(0, 50).map(r => (r.type === "rel" ? { id: r.id, type: "rel", anchor: r.anchor, offsetMin: r.offsetMin } : { id: r.id, type: "abs", at: r.at })),
        reviewAt: t.reviewAt || null,
        attachments: (t.attachments || []).slice(0, LIMITS.attachments).map(attOut),
        createdAt: t.createdAt || null, updatedAt: t.updatedAt || null, completedAt: t.completedAt || null,
        uda: udaOut(t.uda),
      });
  });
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
  /** Reminders from a plug-in, checked (a list, at most LIMITS.reminders, valid times and offsets). Throws a readable message. → the clean list */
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
  /** Attachment changes from a plug-in (rename, remove, add links), checked against the task's current attachments and the limits. Throws. → the new list */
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
  /** Count n new tasks against the plug-in's per-minute quota (LIMITS.newPerMinute); throws when it would go over. */
  function quota(r, n) {
    const now = Date.now(); r.w9dAdds = (r.w9dAdds || []).filter(x => now - x < 60000);
    if (r.w9dAdds.length + n > LIMITS.newPerMinute) throw new Error(`a plug-in can add at most ${LIMITS.newPerMinute} tasks a minute; try again shortly`);
    for (let i = 0; i < n; i++) r.w9dAdds.push(now);
  }
  function addOne(f) { const t = createTask(Object.assign({ status: "inbox" }, f), { by: f.__by }); return t; }
  /** Check one task a plug-in wants to add (modelFields; a title is required); throws with the item's index. → the fields */
  function checkAdd(x, i) {
    const { fields, errors } = modelFields(x, null);
    if (!errors.length && !fields.title) errors.push("title is required");
    if (errors.length) throw new Error((i == null ? "" : `item ${i}: `) + errors.join("; "));
    return fields;
  }
  /** Check one update of task id by a plug-in (the task must be live); throws with the item's index. → the fields */
  function checkUpdate(id, x, i) {
    const t = S.tasks[id]; const pre = i == null ? "" : `item ${i}: `;
    if (!live(t)) throw new Error(pre + "task not found");
    const { fields, errors } = modelFields(x, t);
    if (errors.length) throw new Error(pre + errors.join("; "));
    return fields;
  }
  /** A plug-in's list argument, checked: an array of at most LIMITS.itemsPerCall items. */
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
    const PKEYS = ["name", "notes", "status", "color", "reviewAt", "reviewEvery", "id"];
    Layers.add("plugin:projects.update", (args, inner) => {
      let [id, f] = args[0]; const r = args[1];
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
      const out = inner([[id, rest], r]);
      if (every !== undefined) { const q = S.projects[id]; q.reviewEvery = every; saveProject(q); }
      const q = S.projects[id];
      return Object.assign({}, out, { reviewAt: q.reviewAt || null, reviewEvery: q.reviewEvery || null });
    });
    API["projects.list"] = () => activeProjects().map(p => ({ id: p.id, name: p.name, status: p.status, areaId: p.areaId || null, reviewAt: p.reviewAt || null, reviewEvery: p.reviewEvery || null, lastReviewedAt: p.lastReviewedAt || null, due: p.due || null, start: p.start || null }));
  }
  const BOOT9 = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="w9"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;t.tasks.addMany=function(l){return c("tasks.addMany",[l])};t.tasks.updateMany=function(l){return c("tasks.updateMany",[l])};t.tasks.page=function(q,o){return c("tasks.page",[q||"",o||{}])};t.limits=function(){return c("limits",[])};})();`;
  PLUGIN_BOOT.push(BOOT9);
  W._h = { META, refresh, say, msgHTML, $q, DATE_RE, TIME_RE, deviceId, deviceName, live, sec, swHTML }; // shared with the other w9d files

  addStyle(`.w9d-small{font-size:12px}.w9d-msg{margin-top:6px}`);
})();
