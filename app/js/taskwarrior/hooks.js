/* Taskwarrior gap wave B, item 7: synchronous hooks (audit rows 161–165; prefix twh, strings twb.h.*).
 * Clean-room from Taskwarrior's documented hook points (on-launch, on-add, on-modify, on-exit: a hook sees the task,
 * may change it or reject the change).
 *   - In-page hooks: TWH.on("beforeAdd", fn(task)) and TWH.on("beforeModify", fn(old, task)) run synchronously inside
 *     the Store write (an interceptor), so they can change the task or reject the write before anything is stored or
 *     synced. A hook returns nothing (no change), a task object (its fields are applied), false or {reject: "why"}.
 *     Each call has a 50 ms budget: a hook that throws or runs longer is skipped (its answer ignored) and logged; three
 *     strikes switch it off for the session. TWH.on("launch" | "exit", fn) run when the app is ready / the page goes away.
 *   - Sandboxed plug-ins (js/integrations/plugins.js, still approved per device by SHA-256, js/integrations/plugins-api.js) register the same
 *     hooks with trellis.hooks.beforeAdd(fn) / beforeModify(fn) / onLaunch(fn) / onExit(fn). A plug-in frame cannot answer
 *     inside a synchronous write, so its answer is applied right after (within the same 50 ms budget, before the
 *     change syncs): a change becomes a follow-up edit, a rejection undoes the write (a new task goes to the Trash, a
 *     change is written back). A late answer is skipped and logged.
 *   - Server-side writes (REST, MCP, CalDAV) have their own optional before-write hook URL (server/src/push-hooks.js).
 * Settings → Integrations → Hooks shows the log and the server hook. API: TWH = {on(ev, fn, name?), off(ev, fn), log(),
 * fire(ev)}. Tests: test/taskwarrior-b.smoke.js TWB-4x, server/test/before-hook.test.js. */
"use strict";
const TWH = (() => {
  if (!globalThis.document) return {};
  const T = LXP("twb.h.");
  const BUDGET = 50, STRIKES = 3, EVENTS = ["beforeAdd", "beforeModify", "launch", "exit"];
  const hooks = { beforeAdd: [], beforeModify: [], launch: [], exit: [] };
  const logs = [];
  /** Record a hook event in the last 50 (slow or failing hooks also warned in the console). */
  const note = (e) => { logs.unshift(Object.assign({ at: Date.now() }, e)); logs.length = Math.min(logs.length, 50); if (e.kind === "slow" || e.kind === "error") try { console.warn("[hooks]", e.hook, e.name, e.kind, e.msg || ""); } catch (x) { /* no console */ } };
  /** Register a hook fn for event ev (on-add, on-modify, …) under a name; throws for an unknown event. → a function that removes it */
  function on(ev, fn, name) { if (!EVENTS.includes(ev) || !(fn instanceof Function)) throw new Error("TWH.on: unknown event or not a function"); const h = { fn, name: String(name || fn.name || "hook"), strikes: 0, off: false }; hooks[ev].push(h); return () => off(ev, fn); }
  function off(ev, fn) { if (hooks[ev]) hooks[ev] = hooks[ev].filter(h => h.fn !== fn); }
  const SAFE_SKIP = new Set(["id", "createdAt", "v", "_clk"]);
  /** Run one hook with the budget; returns {ok, value} (ok false: skipped). */
  function call(h, ev, args) {
    if (h.off) return { ok: false };
    const t0 = performance.now(); let value;
    try { value = h.fn.apply(null, args); } catch (e) { h.strikes++; note({ hook: ev, name: h.name, kind: "error", msg: String(e && e.message || e).slice(0, 200) }); if (h.strikes >= STRIKES) { h.off = true; note({ hook: ev, name: h.name, kind: "disabled" }); } return { ok: false }; }
    const ms = Math.round(performance.now() - t0);
    if (ms > BUDGET) { h.strikes++; note({ hook: ev, name: h.name, kind: "slow", ms }); if (h.strikes >= STRIKES) { h.off = true; note({ hook: ev, name: h.name, kind: "disabled" }); } return { ok: false }; }
    return { ok: true, value, ms };
  }
  const refusal = v => (v === false ? T("refused", "refused") : v && typeof v === "object" && v.reject ? String(v.reject).slice(0, 200) : null);
  /** Apply a hook's returned changes to a record (bookkeeping fields skipped). → whether any field changed (false for a refusal) */
  function applyChange(rec, v) { if (!v || typeof v !== "object" || v.reject) return false; let n = 0; Object.keys(v).forEach(k => { if (SAFE_SKIP.has(k)) return; if (JSON.stringify(rec[k]) !== JSON.stringify(v[k])) { rec[k] = clone(v[k]); n++; } }); return n > 0; }
  /** Put a record back to its saved JSON (fields it did not have are removed). */
  function restore(rec, json) { let old = null; try { old = JSON.parse(json); } catch (e) { return; } Object.keys(rec).forEach(k => { if (!(k in old)) delete rec[k]; }); Object.assign(rec, old); }

  /* ---------------------------------------------------------------- in-page hooks: inside the Store write */
  let busy = false;
  Store.intercept((op, origins) => {
    if (busy || op.coll !== "tasks" || op.kind !== "put" || !op.rec || !op.touch || origins.some(o => o !== "local")) return;
    const prevJSON = Store.committed("tasks", op.id); const ev = prevJSON === undefined ? "beforeAdd" : "beforeModify";
    const list = hooks[ev].filter(h => !h.off); if (!list.length) return;
    busy = true;
    try {
      const old = prevJSON === undefined ? null : JSON.parse(prevJSON);
      for (const h of list) {
        const r = call(h, ev, ev === "beforeAdd" ? [clone(op.rec)] : [clone(old), clone(op.rec)]); if (!r.ok) continue;
        const why = refusal(r.value);
        if (why) { op.reject = why; if (prevJSON !== undefined) restore(op.rec, prevJSON); note({ hook: ev, name: h.name, kind: "rejected", msg: why }); toast(T("rejected", "A hook refused this change: {why}", { why })); return; }
        if (applyChange(op.rec, r.value)) note({ hook: ev, name: h.name, kind: "changed", ms: r.ms });
      }
    } catch (e) { console.error(e); } finally { busy = false; }
  }, Store.PRIO.INTERCEPT + 5);

  /* ---------------------------------------------------------------- sandboxed plug-ins: answers applied right after the write */
  /* The plug-in runner loads with the "plugins" Lazy group (js/integrations/plugins.js; Features → Plug-ins). Once the whole group
     is loaded (Hooks "plugins:loaded", before any plug-in starts) the hook boot code goes last into PLUGIN_BOOT, as when every
     plug-in file loaded at start-up, and the hook calls join the API; while the group is off there are no plug-ins to call. */
  let PLG = null;
  const plgHooks = new Map(); // plug-in id → Set of events
  const waiting = new Map(); // request id → {id, ev, plugin, at, timer}
  let seqN = 0;
  Hooks.on("plugins:loaded", P => {
    PLG = P;
    PLUGIN_BOOT.push(`(function(){var T=window.trellis;if(!T)return;var H={};function reg(ev,f){(H[ev]=H[ev]||[]).push(f);parent.postMessage({oxCall:"hooks.register",id:0,args:[ev]},"*");}
T.on("hook:call",function(d){var out=null;(H[d.ev]||[]).forEach(function(f){if(out&&(out===false||out.reject))return;try{var r=d.ev==="beforeAdd"?f(out&&typeof out==="object"?out:d.task):f(d.old,out&&typeof out==="object"?out:d.task);if(r===false||(r&&typeof r==="object"))out=r;}catch(e){console.error(e)}});parent.postMessage({oxCall:"hooks.answer",id:0,args:[d.req,out]},"*");});
T.on("hook:event",function(d){(H[d.ev]||[]).forEach(function(f){try{f()}catch(e){console.error(e)}});});
T.hooks={beforeAdd:function(f){reg("beforeAdd",f)},beforeModify:function(f){reg("beforeModify",f)},onLaunch:function(f){reg("launch",f)},onExit:function(f){reg("exit",f)}};})();`);
    const pluginOf = r => Object.keys(PLG.running).find(k => PLG.running[k] === r);
    Object.assign(PLG.API, {
      "hooks.register": ([ev], r) => { if (!EVENTS.includes(ev)) throw new Error("unknown hook " + String(ev).slice(0, 20)); const id = pluginOf(r); if (!id) return false; if (!plgHooks.has(id)) plgHooks.set(id, new Set()); plgHooks.get(id).add(ev); if (ev === "launch" && S.ready) post(id, "hook:event", { ev: "launch" }); return true; },
      "hooks.answer": ([req, out], r) => { const w = waiting.get(req); if (!w || w.plugin !== pluginOf(r)) return false; waiting.delete(req); clearTimeout(w.timer); const ms = Date.now() - w.at;
        if (ms > BUDGET) { note({ hook: w.ev, name: r.name, kind: "slow", ms }); return false; }
        answer(w, out, r.name); return true; },
    });
  });
  /** Send an event to a running plug-in's frame (ignored when the frame is gone). */
  function post(id, event, data) { const r = PLG && PLG.running[id]; if (!r) return; try { r.frame.contentWindow.postMessage({ oxEvent: event, data }, "*"); } catch (e) { /* frame gone */ } }
  /** Act on a plug-in hook's answer: a refusal undoes the change (noted, with a toast), changes are applied as a system write. */
  function answer(w, out, name) {
    const t = Store.get("tasks", w.id); if (!t) return;
    const why = refusal(out);
    if (why) {
      note({ hook: w.ev, name, kind: "rejected", msg: why });
      Store.withOrigin("system", () => { if (w.ev === "beforeAdd") { t.deletedAt = Date.now(); saveTask(t); } else if (w.old) { const keep = t.updatedAt; restore(t, JSON.stringify(w.old)); t.updatedAt = keep; saveTask(t); } });
      toast(T("rejected", "A hook refused this change: {why}", { why })); return;
    }
    if (out && typeof out === "object") {
      const { fields } = OrgX.pluginFields(out); const before = JSON.stringify(t);
      if (fields.projectId && !S.projects[fields.projectId]) delete fields.projectId; // as tasks.update (red team R11-01)
      Object.keys(fields).forEach(k => { if (!SAFE_SKIP.has(k)) t[k] = fields[k]; });
      if (JSON.stringify(t) !== before) { Store.withOrigin("system", () => saveTask(t)); note({ hook: w.ev, name, kind: "changed" }); }
    }
  }
  const inOpenWs = rec => { const O = window.OrgWs; return Store.visible("tasks", rec) && (!O || !O.of || O.of(rec) === O.active()); };
  Store.on("change", cs => {
    if (!plgHooks.size || cs.origins.some(o => o !== "local") || sweepRunning()) return; // the lifecycle sweep is not a user write
    cs.ops.forEach(op => {
      // Only records of the open workspace reach a plug-in: a write elsewhere (another workspace, a space, a sweep across
      // workspaces) is none of its business (red team R11-01). Store.visible alone says yes to everything inside
      // withView(null) (the sweep, "all workspaces" scopes), so the record's workspace is compared with the open one too.
      if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || op.rec.deletedAt || !inOpenWs(op.rec)) return;
      const ev = op.prev === undefined ? "beforeAdd" : "beforeModify"; let old = null; try { old = op.prev ? JSON.parse(op.prev) : null; } catch (e) { old = null; }
      plgHooks.forEach((evs, id) => {
        if (!evs.has(ev) || !PLG.running[id]) return;
        const req = "h" + (++seqN); const w = { id: op.id, ev, plugin: id, at: Date.now(), old };
        w.timer = setTimeout(() => { if (waiting.delete(req)) note({ hook: ev, name: PLG.running[id] ? PLG.running[id].name : id, kind: "slow", ms: BUDGET }); }, BUDGET + 10);
        waiting.set(req, w);
        post(id, "hook:call", { req, ev, task: OrgX.pluginTask(op.rec, S.projects), old: old ? OrgX.pluginTask(old, S.projects) : null });
      });
    });
  }, Store.PRIO.OBSERVE);

  /* ---------------------------------------------------------------- launch and exit */
  function fire(ev) {
    hooks[ev].forEach(h => call(h, ev, []));
    plgHooks.forEach((evs, id) => { if (evs.has(ev)) post(id, "hook:event", { ev }); });
  }
  whenReady(() => fire("launch"));
  window.addEventListener("pagehide", () => fire("exit"));

  /* ---------------------------------------------------------------- Settings → Integrations → Hooks */
  const KIND = { slow: () => T("kSlow", "too slow, skipped"), error: () => T("kError", "failed, skipped"), disabled: () => T("kOff", "switched off after 3 problems"), rejected: () => T("kRejected", "refused a change"), changed: () => T("kChanged", "changed a task") };
  /** Settings → Hooks: how many hooks are registered, each with its strikes and on / off, and the recent hook log. */
  function settingsHTML() {
    const n = EVENTS.reduce((a, e) => a + hooks[e].length, 0) + [...plgHooks.values()].reduce((a, s) => a + s.size, 0);
    return `<p class="muted">${esc(T("intro", "Plug-ins can check, change or refuse a task before it is saved (beforeAdd, beforeModify) and run when Trellis starts or closes. Each hook has 50 ms; a slow or failing hook is skipped and listed here."))}</p>
      <p>${esc(T("count", "Hooks registered on this device: {n}", { n }))}</p>
      ${logs.length ? `<ol class="twh-log">${logs.slice(0, 20).map(l => `<li><span class="mono">${esc(new Date(l.at).toLocaleTimeString())}</span> <b>${esc(l.name)}</b> ${esc(l.hook)}: ${esc((KIND[l.kind] || (() => l.kind))())}${l.ms ? ` (${l.ms} ms)` : ""}${l.msg ? ` · ${esc(l.msg)}` : ""}</li>`).join("")}</ol>` : `<p class="muted">${esc(T("noLog", "Nothing logged yet"))}</p>`}
      <details><summary>${esc(T("api", "Hook API"))}</summary><pre class="code">trellis.hooks.beforeAdd(task => { if (!task.title.trim()) return { reject: "a title is required" }; })
trellis.hooks.beforeModify((old, task) => (task.status === "done" ? { tags: task.tags.concat("closed") } : undefined))
trellis.hooks.onLaunch(() => …); trellis.hooks.onExit(() => …)</pre></details>
      <p class="muted">${esc(T("server", "Writes made on your Trellis Sync server (REST, MCP, CalDAV) can call your own before-write hook URL: PUT /v1/hooks/before {url}. Off by default."))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "twh-hooks", title: () => T("title", "Hooks"), html: settingsHTML });
  SETTINGS_CATEGORY_OF["twh-hooks"] = "integrations";
  addStyle(`.twh-log{font-size:12.5px;padding-left:18px;display:flex;flex-direction:column;gap:2px}`);
  return { on, off, fire, log: () => logs.slice(), BUDGET, waiting: () => waiting.size, plgHooks };
})();
