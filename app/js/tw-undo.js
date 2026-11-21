/* Taskwarrior gap wave B, item 6: multi-level undo and redo (audit row 115; prefix twj, strings twb.j.*).
 * Clean-room from Taskwarrior's documented `undo` (an operation journal) and taskwarrior-tui's u key.
 *   - An operation journal of the last 100 user actions on this device (localStorage, never synced): every local write of
 *     a task or project (add, modify, complete, delete, move, bulk changes) is recorded as before / after values per
 *     field; writes made in the same tick are one action (a bulk change, a completion that spawns the next repeat).
 *   - Ctrl/Cmd+Z (and z) step back one action at a time, Shift+Ctrl/Cmd+Z (or Ctrl+Y) redo, outside text editors.
 *     A toast's own Undo is tied to its journal entry, so it is never applied twice.
 *   - Undo writes the old values again through the Store as a new local edit (no clock rewind), so it syncs like any edit.
 *     A field whose value changed since the action (on another device, or later here) is left as it is and reported.
 *   - The Undo history (Settings → Data, or Ctrl+K "Undo history") lists the actions with their field changes, like
 *     Taskwarrior's `info` change log, and offers "Undo to here" and Redo.
 * Builds on the existing undo: core.js toast() → UNDO_WRAP, S.lastUndo (main.js's Ctrl+Z / z) falls back to the journal.
 * API: TWJ = {undo(), redo(), undoTo(entryId), entries(), redoable(), clear(), flush(), open()}.
 * Tests: test/taskwarrior-b.smoke.js TWB-1x; the audit's UNDO-multi probe. */
"use strict";
const TWJ = (() => {
  if (!globalThis.document) return {};
  const T = (k, fb, v) => LX("twb.j." + k, fb, v);
  const KEY = "trellis-twb-undo-v1", MAX = 100;
  const IGNORE = new Set(["updatedAt", "modifiedBy", "activity", "_clk", "firedKeys", "calEvents", "timeSpent"]); // bookkeeping: a write that only restamps these is not an action
  const SKIP_ORIGINS = ["remote", "sync", "load", "migrate", "restore", "import", "sandbox", "timer", "system"];
  const J = v => (v === undefined ? "null" : JSON.stringify(v));
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  /* The journal is read from storage on first use (an undo, a recorded action, the history), not while the page starts. */
  let state = null;
  const st = () => {
    if (state) return state;
    state = { entries: [], redo: [] };
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && Array.isArray(s.entries)) state = { entries: s.entries.slice(-MAX), redo: Array.isArray(s.redo) ? s.redo.slice(-MAX) : [] }; } catch (e) { /* no storage */ }
    return state;
  };
  let saveT = null;
  const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { let s = JSON.stringify(state); while (s.length > 1500000 && st().entries.length > 1) { st().entries.shift(); s = JSON.stringify(state); } localStorage.setItem(KEY, s); } catch (e) { /* storage full: the journal stays in memory */ } }, 300); };
  const closures = new Map(); // entry id → the toast's own undo (this session only)
  let applying = 0, pending = null; // pending: the action being recorded (the writes of one task, closed in a microtask)

  /* ---------------------------------------------------------------- recording */
  function diff(prev, next) {
    const out = {}; const keys = new Set(Object.keys(prev || {}).concat(Object.keys(next || {})));
    keys.forEach(k => { if (IGNORE.has(k)) return; const a = prev ? prev[k] : undefined, b = next ? next[k] : undefined; if (J(a) !== J(b)) out[k] = [clone(a), clone(b)]; });
    return out;
  }
  function record(op) {
    if (op.coll !== "tasks" && op.coll !== "projects") return;
    if (op.id == null || op.kind === "replace") return;
    let prev = null; try { prev = op.prev ? JSON.parse(op.prev) : null; } catch (e) { prev = null; }
    let x;
    if (op.kind === "delete") { if (!prev) return; x = { coll: op.coll, id: op.id, kind: "purge", rec: prev, title: prev.title || prev.name || "" }; }
    else if (!prev) { if (!op.rec) return; x = { coll: op.coll, id: op.id, kind: "add", rec: clone(op.rec), title: op.rec.title || op.rec.name || "" }; }
    else { const f = diff(prev, op.rec); if (!Object.keys(f).length) return; x = { coll: op.coll, id: op.id, kind: "mod", fields: f, title: (op.rec && (op.rec.title || op.rec.name)) || "" }; }
    if (!pending) { pending = { id: "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), ops: [], byKey: new Map() }; const mine = pending; queueMicrotask(() => { if (pending === mine) flush(); }); }
    const key = x.coll + "\u0000" + x.id; const same = pending.byKey.get(key); // a bulk change records thousands of writes: look up, don't scan
    if (!same) { pending.ops.push(x); pending.byKey.set(key, x); return; }
    if (same.kind === "add" && x.kind === "mod") { same.rec = clone(Store.get(x.coll, x.id) || same.rec); return; }
    if (same.kind === "mod" && x.kind === "mod") { Object.entries(x.fields).forEach(([k, v]) => { if (same.fields[k]) same.fields[k][1] = v[1]; else same.fields[k] = v; }); Object.keys(same.fields).forEach(k => { if (J(same.fields[k][0]) === J(same.fields[k][1])) delete same.fields[k]; }); return; }
    pending.ops.push(x);
  }
  function labelOf(e) {
    const ops = e.ops; const first = ops[0] || {}; const name = first.title ? `“${String(first.title).slice(0, 40)}”` : "";
    if (ops.length > 1 && !ops.every(o => o.id === first.id) && !(ops.length === 2 && ops.some(o => o.kind === "add") && ops.some(o => o.fields && o.fields.status))) return T("lChanged", "Changed {n} items", { n: new Set(ops.map(o => o.id)).size });
    const f = first.fields || {};
    if (first.kind === "add") return T("lAdded", "Added {name}", { name });
    if (first.kind === "purge") return T("lDeleted", "Deleted {name}", { name });
    if (f.deletedAt) return f.deletedAt[1] ? T("lDeleted", "Deleted {name}", { name }) : T("lRestored", "Restored {name}", { name });
    if (f.status && (f.status[1] === "done" || f.status[1] === "archived")) return T("lCompleted", "Completed {name}", { name });
    if (f.projectId || f.workspaceId) return T("lMoved", "Moved {name}", { name });
    return T("lModified", "Changed {name}: {fields}", { name, fields: Object.keys(f).slice(0, 3).join(", ") });
  }
  function flush() {
    const e = pending; pending = null;
    if (!e || !e.ops.length) return;
    delete e.byKey; // not stored
    e.label = labelOf(e);
    st().entries.push(e); if (st().entries.length > MAX) { const gone = st().entries.splice(0, st().entries.length - MAX); gone.forEach(g => closures.delete(g.id)); }
    st().redo = []; persist(); refreshOpen();
  }
  /* The lifecycle sweep (core.js sweep(): on load and hourly; auto-archive, repeats, roll-overs and the other SWEEP_HOOKS) is
     not a user action: its writes are not journalled, so Ctrl+Z never undoes them, and a load that rolls thousands of tasks
     over does not diff and journal each one. */
  Store.on("change", cs => {
    if (applying || sweepRunning()) return;
    cs.ops.forEach(op => { const os = op.origins || cs.origins; if (os.some(o => SKIP_ORIGINS.includes(o))) return; try { record(op); } catch (e) { console.error(e); } });
  }, Store.PRIO.OBSERVE);
  /* a toast's Undo belongs to the action that showed the toast */
  let toastTie = null, toastAt = 0; // the entry the last toast's Undo belongs to (null: a toast for something the journal doesn't keep)
  UNDO_WRAP.push(fn => {
    const e = pending; toastAt = Date.now(); toastTie = e ? e.id : null; if (!e) return fn;
    closures.set(e.id, fn); flush(); // a toast ends its action: what follows in the same task is the next action (two completions in a row are two undo steps)
    return function () {
      if (!closures.has(e.id)) return; // already undone through the journal
      closures.delete(e.id); flush();
      applying++; try { fn.apply(this, arguments); } finally { applying--; }
      const i = st().entries.findIndex(x => x.id === e.id);
      if (i >= 0) { const [x] = st().entries.splice(i, 1); st().redo.push(x); persist(); refreshOpen(); }
    };
  });

  /* ---------------------------------------------------------------- applying an entry backwards or forwards */
  function apply(e, dir) {
    const skipped = []; const ops = dir === "undo" ? e.ops.slice().reverse() : e.ops.slice();
    applying++;
    try {
      Store.batch(() => ops.forEach(op => {
        const cur = Store.get(op.coll, op.id);
        if (op.kind === "add") {
          if (dir === "undo") { if (cur && !cur.deletedAt) { cur.deletedAt = Date.now(); if (cur.focused) cur.focused = false; Store.put(op.coll, cur); } }
          else if (cur) { if (cur.deletedAt) { cur.deletedAt = null; Store.put(op.coll, cur); } }
          else Store.put(op.coll, clone(op.rec));
          return;
        }
        if (op.kind === "purge") {
          if (dir === "undo") { if (!cur) Store.put(op.coll, clone(op.rec)); }
          else if (cur) { if (op.coll === "tasks") purgeTask(op.id); else { cur.deletedAt = cur.deletedAt || Date.now(); Store.put(op.coll, cur); } }
          return;
        }
        if (!cur) { Object.keys(op.fields).forEach(k => skipped.push({ title: op.title, field: k })); return; }
        let changed = false;
        Object.entries(op.fields).forEach(([k, [before, after]]) => {
          const want = dir === "undo" ? before : after, expect = dir === "undo" ? after : before;
          if (J(cur[k]) === J(want)) return;
          if (J(cur[k]) !== J(expect)) { skipped.push({ title: op.title, field: k }); return; }
          if (want === undefined) delete cur[k]; else cur[k] = clone(want);
          changed = true;
        });
        if (changed) Store.put(op.coll, cur);
      }));
    } finally { applying--; }
    e.ops.forEach(op => { const t = op.coll === "tasks" && Store.get("tasks", op.id); if (t) try { remindersChanged(t); } catch (x) { /* reminders unavailable */ } });
    e.skipped = skipped;
    return skipped;
  }
  const report = (msg, skipped) => toast(skipped.length ? msg + " · " + T("skipped", "{n} fields changed elsewhere were left as they are", { n: skipped.length }) : msg);
  function undo(o = {}) {
    flush(); const e = st().entries.pop(); if (!e) { if (!o.quiet) toast(T("nothing", "Nothing to undo")); return null; }
    const fn = closures.get(e.id); let skipped = [];
    if (fn && !o.generic) { closures.delete(e.id); applying++; try { fn(); } finally { applying--; } e.skipped = []; }
    else { closures.delete(e.id); skipped = apply(e, "undo"); }
    st().redo.push(e); persist(); refreshOpen(); scheduleRender();
    if (!o.quiet) report(T("undid", "Undid: {label}", { label: e.label }), skipped);
    return e;
  }
  function redo(o = {}) {
    flush(); const e = st().redo.pop(); if (!e) { if (!o.quiet) toast(T("nothingRedo", "Nothing to redo")); return null; }
    const skipped = apply(e, "redo"); st().entries.push(e); persist(); refreshOpen(); scheduleRender();
    if (!o.quiet) report(T("redid", "Redid: {label}", { label: e.label }), skipped);
    return e;
  }
  function undoTo(id) {
    flush(); const i = st().entries.findIndex(e => e.id === id); if (i < 0) return 0;
    let n = 0, sk = 0; while (st().entries.length > i) { const e = undo({ quiet: true, generic: true }); if (!e) break; n++; sk += (e.skipped || []).length; }
    toast(T("undidN", "Undid {n} changes", { n }) + (sk ? " · " + T("skipped", "{n} fields changed elsewhere were left as they are", { n: sk }) : ""));
    return n;
  }

  /* ---------------------------------------------------------------- S.lastUndo: the toast's undo, else the journal */
  const editing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  let lastToastUndo = S.lastUndo || null;
  Object.defineProperty(S, "lastUndo", {
    configurable: true,
    get: () => {
      const last = pending || st().entries[st().entries.length - 1];
      if (lastToastUndo && (!last || (toastTie ? toastTie === last.id : toastAt >= last.at))) return lastToastUndo; // the toast is for the latest action
      return !editing() && last ? () => undo() : lastToastUndo;
    },
    set: v => { lastToastUndo = v instanceof Function ? v : null; },
  });
  window.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase(); const isRedo = (k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey && !e.metaKey);
    if (!isRedo || editing() || (e.target && e.target.isContentEditable)) return;
    e.preventDefault(); e.stopImmediatePropagation(); redo();
  }, true);

  /* ---------------------------------------------------------------- the Undo history */
  const when = at => { const d = new Date(at); return fmtDate(ymd(d)) + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const val = v => { if (v == null || v === "") return "—"; const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + "…" : s; };
  const opHTML = o => o.kind === "add" ? `<li>${esc(T("lAdded", "Added {name}", { name: o.title || o.id }))}</li>` : o.kind === "purge" ? `<li>${esc(T("lDeleted", "Deleted {name}", { name: o.title || o.id }))}</li>`
    : `<li><b>${esc(o.title || o.id)}</b><table class="twj-f">${Object.entries(o.fields).map(([k, [a, b]]) => `<tr><td class="mono">${esc(k)}</td><td>${esc(val(a))}</td><td aria-hidden="true">→</td><td>${esc(val(b))}</td></tr>`).join("")}</table></li>`;
  const entryHTML = (e, done) => `<li class="twj-e ${done ? "is-undone" : ""}"><details><summary><span>${esc(e.label || labelOf(e))}</span><span class="muted twj-at">${esc(when(e.at))}</span></summary><ul class="twj-ops">${e.ops.map(opHTML).join("")}</ul>${(e.skipped || []).length ? `<p class="muted">${esc(T("skipped", "{n} fields changed elsewhere were left as they are", { n: e.skipped.length }))}</p>` : ""}</details>${done ? "" : `<button type="button" class="btn sm" data-act="twj-to" data-v="${esc(e.id)}">${esc(T("undoHere", "Undo to here"))}</button>`}</li>`;
  function historyHTML() {
    flush();
    const list = st().entries.slice().reverse(); const red = st().redo.slice().reverse();
    return `<p class="muted">${esc(T("intro", "The last 100 changes made on this device. Undo writes the old values again; a field changed since on another device is left as it is."))}</p>
      <div class="row-btns"><button type="button" class="btn sm" data-act="twj-undo" ${list.length ? "" : "disabled"}>${ic("back")}${esc(LX("toast.undo", "Undo"))}</button><button type="button" class="btn sm" data-act="twj-redo" ${red.length ? "" : "disabled"}>${esc(T("redo", "Redo"))}</button></div>
      ${list.length || red.length ? `<ol class="twj-list">${red.map(e => entryHTML(e, true)).join("")}${list.map(e => entryHTML(e, false)).join("")}</ol>` : `<p class="muted">${esc(T("empty", "No changes yet on this device"))}</p>`}`;
  }
  function open() { openModal(`<div class="twj-modal"><h2>${esc(T("title", "Undo history"))}</h2><div id="twj-body">${historyHTML()}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button></div></div>`); }
  function refreshOpen() { const b = document.getElementById("twj-body"); if (b) b.innerHTML = historyHTML(); }
  Object.assign(ACT, { "twj-open": () => open(), "twj-undo": () => undo(), "twj-redo": () => redo(), "twj-to": el => undoTo(el.dataset.v) });
  SETTINGS_SECTIONS.push({ id: "twj-undo", title: () => T("title", "Undo history"), html: () => `<p class="muted">${esc(T("setSub", "Ctrl+Z steps back through your last 100 changes on this device; Shift+Ctrl+Z redoes."))}</p><button type="button" class="btn sm" data-act="twj-open">${esc(T("show", "Show undo history"))}</button>` });
  SETTINGS_CATEGORY_OF["twj-undo"] = "data";
  globalThis.PAL_EXTRA = (globalThis.PAL_EXTRA || []).concat([{ group: "Commands", label: () => T("title", "Undo history"), run: () => setTimeout(open, 0) }]);
  window.addEventListener("pagehide", () => { flush(); clearTimeout(saveT); if (!state) return; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full */ } });
  addStyle(`.twj-list{list-style:none;padding:0;margin:8px 0;display:flex;flex-direction:column;gap:6px;max-height:55vh;overflow:auto}
  .twj-e{display:flex;gap:8px;align-items:flex-start;justify-content:space-between;border-bottom:1px solid var(--line);padding:4px 0}.twj-e details{flex:1;min-width:0}
  .twj-e summary{cursor:pointer;display:flex;gap:8px;justify-content:space-between}.twj-e.is-undone summary span:first-child{text-decoration:line-through;opacity:.7}
  .twj-at{font-size:12px;white-space:nowrap}.twj-ops{margin:4px 0 0 0;padding-left:16px;font-size:12.5px}.twj-f td{padding:1px 6px 1px 0;vertical-align:top;word-break:break-word}`);
  return { undo, redo, undoTo, flush, open, entries: () => { flush(); return st().entries.slice(); }, redoable: () => st().redo.slice(), clear: () => { state = { entries: [], redo: [] }; closures.clear(); persist(); } };
})();
