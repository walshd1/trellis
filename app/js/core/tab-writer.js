/* One writer tab and change notices between tabs. Suggestion 16; docs/SECURITY-MODEL.md "Tabs: one writer, change notices".
 * Loaded when the browser is next idle after start-up (Lazy group "tabs", registered in js/sync/auto-sync.js); not in the
 * sandbox, not on the claude.ai page (its db backend has live snapshots of its own) and not while the library is sealed
 * (encryption at rest: a notice could not be read back without the key, so nothing is sent).
 *
 * Writer: the Web Locks API elects one tab per origin ("trellis-writer", held until the tab closes; the next tab waiting
 * gets it then). Only the writer runs automatic sync (js/sync/auto-sync.js autoRun, js/sync/sync-settings.js pxAutoOk and
 * js/platform/platform.js runSync ask TrellisTabs.writer()), so the
 * sync bookkeeping (what the server acknowledged, the op log, tombstones) has one writer at a time. Without Web Locks
 * every tab counts as the writer, which is how Trellis behaved before.
 *
 * Change notices: after this tab's own writes reach storage, it posts on BroadcastChannel "trellis-changes" which records
 * changed: {v: 1, tab, tasks?: [id], projects?: [id], pages?: [id], settings?: true}. Ids only, never record content: a
 * locked tab or another page of the origin learns which records changed, not what they hold. The receiving tab checks the
 * notice at the inbound boundary (TrellisInbound, family "bc.changes"), reads those records from its own storage and puts
 * them into its state as loaded data (origin "load": nothing is written back, no sync op is made), so the next write of
 * the whole library (the localStorage blob) carries the other tab's changes instead of overwriting them. A record this tab
 * is still about to save (core.js debTimers) is left as it is.
 *
 * Global: TrellisTabs {writer(), state(), notice(msg) (tests), _apply(msg) (tests)}. Tests: test/tab-writer.smoke.js, test/sync-writer-tab.test.js. */
"use strict";
(function () {
  const G = /** @type {any} */ (globalThis);
  if (G.TrellisTabs) return;
  const TS = G.TrellisStorage;
  const COLLS = ["tasks", "projects", "pages"];
  const tab = Math.random().toString(36).slice(2, 10);
  /** "pending" until Web Locks answers, then "writer" or "waiting" (until the writer tab closes); "fallback" without Web
   * Locks. The first request asks only if the lock is free (ifAvailable), so the answer is definite whenever the browser
   * gives it: some engines answer after a later task, and a timer guess left such a tab "waiting" with nobody syncing. */
  let role = "pending";
  const locks = (() => { try { return navigator.locks && navigator.locks.request ? navigator.locks : null; } catch (e) { return null; } })();
  const hold = () => { role = "writer"; return new Promise(() => {}); }; // held until the tab closes
  if (!locks) role = "fallback";
  else {
    try {
      locks.request("trellis-writer", { ifAvailable: true }, (/** @type {any} */ l) => {
        if (l) return hold();
        role = "waiting"; locks.request("trellis-writer", hold).catch(() => { role = "fallback"; });
      }).catch(() => { role = "fallback"; });
    } catch (e) { role = "fallback"; }
  }
  /** Whether this tab writes the sync bookkeeping: the elected tab, every tab without Web Locks, and a tab whose answer has
   * not come yet (as before this file loads: a trigger in that moment is not lost). */
  const writer = () => role !== "waiting";

  /** The storage backend this tab reads notices from, or null when notices are off for it (see the header). */
  function backend() {
    const st = TS && TS.current;
    if (!st || st.sealed || Sandbox.active || G.W5B_SANDBOX) return null;
    return st.kind === "local" || st.kind === "indexeddb" ? st : null;
  }
  const ID = { type: "array", items: { type: "id", max: 128 }, max: 5000, optional: true };
  const SPEC = { type: "object", keys: { v: { type: "literal", value: 1 }, tab: { type: "id", max: 16 }, tasks: ID, projects: ID, pages: ID, settings: { type: "boolean", optional: true } } };

  /* ---------- sending ---------- */
  /** @type {Record<string, Set<string>>} */ let pend = {}; let pendSettings = false; let /** @type {any} */ timer = null;
  /** @type {BroadcastChannel | null} */ let bc = null;
  try { bc = new BroadcastChannel("trellis-changes"); } catch (e) { bc = null; }
  /** Post the ids collected since the last notice, once this tab's writes have reached storage (st.flush), so a tab that reloads them reads the new values. */
  async function send() {
    timer = null; const st = backend(); if (!bc || !st) { pend = {}; pendSettings = false; return; }
    /** @type {any} */ const msg = { v: 1, tab };
    COLLS.forEach(c => { if (pend[c] && pend[c].size) msg[c] = [...pend[c]].slice(0, 5000); });
    if (pendSettings) msg.settings = true;
    pend = {}; pendSettings = false;
    if (Object.keys(msg).length <= 2) return;
    try { await (st.flush ? st.flush() : null); } catch (e) { /* the write reports its own failure */ }
    try { bc.postMessage(msg); } catch (e) { /* channel closed */ }
  }
  Store.on("change", cs => {
    if (!bc || Store.from(cs, "load", "sandbox")) return;
    cs.ops.forEach(op => {
      if (op.stored) return; // already in storage when it came (a load, a live snapshot): not this tab's write
      if (op.coll === "settings") pendSettings = true;
      else if (COLLS.includes(op.coll)) { const id = op.id != null ? op.id : op.rec && op.rec.id; if (typeof id === "string") (pend[op.coll] || (pend[op.coll] = new Set())).add(id); }
    });
    if (!timer && (pendSettings || COLLS.some(c => pend[c] && pend[c].size))) timer = setTimeout(send, 400);
  }, Store.PRIO.OBSERVE);

  /* ---------- receiving ---------- */
  const req = TS.idbReq; // an IndexedDB request as a promise (js/core/storage.js)
  /** The records named by msg (null for a record that is gone) and, when asked, the stored settings, read from storage. */
  async function read(/** @type {any} */ st, /** @type {any} */ msg) {
    /** @type {any} */ const out = { settings: undefined };
    if (st.kind === "local" && st.where && st.where() === "localStorage") {
      let o = null; try { o = SafeJSON.or(localStorage.getItem(TS.LS_KEY), null); } catch (e) { return null; }
      if (!o || typeof o !== "object") return null;
      COLLS.forEach(c => { out[c] = {}; (msg[c] || []).forEach((/** @type {string} */ id) => { const r = o[c] && Object.prototype.hasOwnProperty.call(o[c], id) ? o[c][id] : null; out[c][id] = r && typeof r === "object" && r.id === id ? r : null; }); });
      if (msg.settings) out.settings = o.settings && typeof o.settings === "object" ? o.settings : null;
      return out;
    }
    const idb = G.indexedDB; if (!idb) return null;
    const db = await req(idb.open(st.kind === "local" ? TS.WEB_IDB : (TS.opts && TS.opts.name) || "trellis"));
    try {
      const tx = db.transaction(["tasks", "projects", "pages", "kv"], "readonly");
      for (const c of COLLS) { out[c] = {}; for (const id of msg[c] || []) { const r = await req(tx.objectStore(c).get(id)); out[c][id] = r && typeof r === "object" && r.id === id ? r : null; } }
      if (msg.settings) { const s = await req(tx.objectStore("kv").get("settings")); out.settings = s && typeof s === "object" ? s : null; }
    } finally { db.close(); }
    return out;
  }
  /** Put the records a notice names into this tab's state as loaded data. Resolves to the number of records changed. */
  async function apply(/** @type {any} */ msg) {
    const st = backend(); if (!st || !msg || msg.tab === tab) return 0;
    let got; try { got = await read(st, msg); } catch (e) { return 0; }
    if (!got) return 0;
    const busy = (/** @type {string} */ id) => typeof debTimers === "object" && !!debTimers[id];
    /** @type {any} */ const next = {}; let n = 0;
    COLLS.forEach(c => {
      const ids = Object.keys(got[c] || {}).filter(id => !busy(id)); if (!ids.length) return;
      const m = Object.assign({}, Store.all(/** @type {any} */ (c)));
      ids.forEach(id => { const r = got[c][id]; if (r) m[id] = r; else delete m[id]; n++; });
      next[c] = m;
    });
    if (got.settings) { next.settings = Object.assign(defaultSettings(), got.settings); n++; }
    if (!n) return 0;
    Store.replaceAll(next, { origin: "load" });
    try { scheduleRender(); } catch (e) { /* no view (tests) */ }
    return n;
  }
  if (bc && typeof TrellisInbound === "object") bc.onmessage = TrellisInbound.guard("bc.changes", SPEC, (/** @type {any} */ m) => { apply(m); });

  G.TrellisTabs = Object.freeze({ writer, state: () => role, tab, notice: (/** @type {any} */ m) => (bc ? bc.postMessage(m) : undefined), _apply: apply });
})();
