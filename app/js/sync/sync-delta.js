/* Trellis delta sync, the device side (CONTRACT.md "Delta sync"; the server: server/src/delta.js, POST /v1/delta). Loaded
 * after crdt.js; a classic script and a CommonJS module. The run, its fallbacks, state and API: CONTRACT.md "Delta sync"
 * (module notes).
 * Tests: test/sync-delta-client.test.js, test/sync-delta-enc.test.js, test/sync-channels.test.js, test/crdt-converge.test.js, test/delta-sync.smoke.js, test/wave10-data.smoke.js. */
"use strict";
/** @typedef {{ get(k: string, def?: any): any, set(k: string, v: any): any, all?(): Record<string, any> }} DMeta device meta (js/core/storage.js meta, or a workspace view of it) */
/** @typedef {{ read(): Promise<any[]>, compact(mark: string, ws?: string): any }} DLog the op log (js/sync/crdt.js oplog) */
/** @typedef {{ committed(c: string, id: string): string | undefined, committedIds(c: string): string[], get?(c: string, id: string): any }} DStore the committed records (js/core/store.js) */
/** @typedef {{ meta: DMeta, store: DStore, oplog: DLog, key: string, node: string, ws?: string | null, keep?: ((c: string, id: string) => any) | null, codec?: any, settings(): any, skip?(): string[], applyRemote(ops: any[]): void, enabled(): boolean, [k: string]: any }} DEnv what create() is given (the header of create lists it) */
const TrellisDeltaSync = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../../lib/sync-delta.js");
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js");
  const COLLS = ["tasks", "projects", "pages"];
  const CHUNK = 400, MAX_ROUNDS = 8, UNSUPPORTED_MS = 3600000;
  const J = /** @param {any} v */ v => JSON.stringify(v === undefined ? null : v);
  const plain = /** @param {any} o */ o => !!o && typeof o === "object" && !Array.isArray(o);
  /** @type {Record<string, number>} */
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
  /** Whether an op-log entry has a positive integer seq and a list of known ops (settings ops must be "keys"). */
  const okEntry = /** @param {any} e */ e => plain(e) && Number.isInteger(e.seq) && e.seq > 0 && Array.isArray(e.ops) && e.ops.every(/** @param {any} o */ o => plain(o) && (o.coll === "settings" ? o.kind === "keys" : KINDS[o.kind]));
  /** This device's node key for node (made once per node id, kept in device meta "deltaNodeKey"). */
  /** @param {DMeta} meta @param {string} node */
  function nodeKey(meta, node) {
    const cur = meta.get("deltaNodeKey", null);
    if (plain(cur) && cur.node === node && typeof cur.key === "string" && /^[0-9a-f]{48}$/.test(cur.key)) return cur.key;
    const b = new Uint8Array(24);
    const wc = globalThis.crypto;
    if (wc && wc.getRandomValues) wc.getRandomValues(b);
    // @ts-expect-error: Node only (no @types/node here)
    else { const r = require("node:crypto").randomBytes(24); for (let i = 0; i < 24; i++) b[i] = r[i]; }
    const key = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
    meta.set("deltaNodeKey", { node, key });
    return key;
  }

  /** Device meta keys a workspace engine keeps under "ws:<id>:<key>" (crdt.js writes oplogSeq / oplogTrunc / deltaSnap
      there for the space's entries). */
  const WS_META = ["deltaSync", "deltaNodeKey", "deltaSnap", "oplogSeq", "oplogTrunc", "settingsTrack", "settingsTombstones", "tombstones", "settingsEdits", "syncGroups"];
  /** meta seen from workspace ws: WS_META keys read and write "ws:<id>:<key>". */
  /** @param {DMeta} meta @param {string} ws @returns {DMeta} */
  function wsMeta(meta, ws) {
    const k = /** @param {string} key */ key => (WS_META.includes(key) ? "ws:" + ws + ":" + key : key);
    return {
      get: (key, def) => meta.get(k(key), def),
      set: (key, v) => meta.set(k(key), v),
      all: () => { const o = Object.assign({}, meta.all ? meta.all() : {}); WS_META.forEach(key => { const v = meta.get(k(key), undefined); if (v === undefined) delete o[key]; else o[key] = v; }); return o; },
    };
  }
  /** The op log seen from ws (none: the personal entries, those without `ws`); compaction stays within it. */
  /** @param {DLog} oplog @param {string | null} ws @returns {DLog} */
  function wsLog(oplog, ws) {
    const mine = /** @param {any} e */ e => plain(e) && (e.ws || "") === (ws || "");
    return { read: () => Promise.resolve(oplog.read()).then(es => (Array.isArray(es) ? es.filter(mine) : [])), compact: mark => oplog.compact(mark, ws || undefined) };
  }
  /** The store seen through keep(coll, id): the records an engine digests, pushes and merges against. */
  /** @param {DStore} store @param {(c: string, id: string) => any} keep @returns {DStore} */
  function keptStore(store, keep) {
    const ok = /** @param {string} c @param {string} id */ (c, id) => { try { return !!keep(c, id); } catch (e) { return false; } };
    return {
      committed: (c, id) => (ok(c, id) ? store.committed(c, id) : undefined),
      committedIds: c => (store.committedIds(c) || []).filter(id => ok(c, id)),
      get: (c, id) => (store.get && ok(c, id) ? store.get(c, id) : undefined),
    };
  }

  /** Make one delta-sync engine for env (meta, store, oplog, key, node, request, codec for end-to-end encryption, ws /
   * keep to limit it to a workspace, snapshot fallbacks, hooks): returns {sync, localDigest, state, kit}. sync() sends
   * only what changed since the server's last acknowledged vector and falls back to the snapshot exchange whenever it
   * must (CONTRACT.md "Delta sync"); its state lives in device meta "deltaSync"[key]. */
  /** @param {DEnv} env0 */
  function create(env0) {
    const ws = env0.ws || null;
    const keep = env0.keep || (ws ? /** @param {string} c @param {string} id */ (c, id) => { const r = env0.store.get ? env0.store.get(c, id) : null; return !!r && r.workspaceId === ws; } : null);
    const env = Object.assign({}, env0, { meta: ws ? wsMeta(env0.meta, ws) : env0.meta, oplog: wsLog(env0.oplog, ws), store: keep ? keptStore(env0.store, keep) : env0.store });
    const meta = env.meta, store = env.store, oplog = env.oplog;
    const now = () => (env.now ? env.now() : Date.now());
    const all = () => meta.get("deltaSync", {}) || {};
    const load = () => Object.assign({ epoch: null, vector: {}, set: {}, full: [] }, all()[env.key] || {});
    const save = /** @param {any} st */ st => { const a = Object.assign({}, all()); a[env.key] = st; meta.set("deltaSync", a); };
    const acked = /** @param {any} st */ st => Math.max(0, Number(st.vector[env.node]) || 0);
    const myKey = () => nodeKey(meta, env.node);

    /* ---------- settings ---------- */
    /** The settings as a snapshot would carry them now ({settings, settingsMeta, settingsTombstones}); persists the stamping
        bookkeeping as sync.js buildSnapshot does. */
    /** @returns {any} */
    function settingsNow() {
      const m = Object.assign({}, meta.all ? meta.all() : {});
      ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits", "syncGroups"].forEach(k => { if (!(k in m)) m[k] = meta.get(k, undefined); });
      const /** @type {any} */ r = SM.buildSnapshotFrom({ tasks: {}, projects: {}, pages: {}, settings: env.settings() || {} }, m, now());
      ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => meta.set(k, r.meta[k]));
      return r.snapshot;
    }
    /** Take a settings key the server holds ({v, m, t}): planApply's rule (a key changed here since stays for the next push),
        then trackAfterApply's bookkeeping for it. Returns true when applied. */
    /** @param {string} k @param {any} p @param {Record<string, any>} patch @param {any} pushed */
    function takeSetting(k, p, patch, pushed) {
      if ((env.skip ? env.skip() : []).includes(k) || !SM.SYNC_KEYS.includes(k)) return false;
      const cur = (env.settings() || {})[k];
      const track = (meta.get("settingsTrack", {}) || {})[k];
      const here = pushed && Object.prototype.hasOwnProperty.call(pushed, k) ? J(pushed[k].v) : track ? track.hash : undefined;
      if (here !== undefined && J(cur) !== here) return false; // changed here since: the next push carries it
      if (J(cur) !== J(p.v)) patch[k] = p.v;
      const t = SM.trackAfterApply({ settingsTrack: {}, syncGroups: meta.get("syncGroups", null) }, { settings: { [k]: p.v }, settingsMeta: { [k]: p.m } }).settingsTrack[k];
      meta.set("settingsTrack", Object.assign({}, meta.get("settingsTrack", {}) || {}, { [k]: t }));
      const tombs = Object.assign({}, meta.get("settingsTombstones", {}) || {}); if (p.t) tombs[k] = p.t; else delete tombs[k]; meta.set("settingsTombstones", tombs);
      return true;
    }

    /* ---------- records ---------- */
    const keyOf = /** @param {string} c @param {string} id */ (c, id) => c + "/" + id;
    const split = /** @param {string} k */ k => { const i = k.indexOf("/"); return [k.slice(0, i), k.slice(i + 1)]; };
    const committed = /** @param {string} k */ k => { const [c, id] = split(k); return store.committed(c, id); };
    /** Records to push whole: chains of patches broken here (a remote apply or an unlogged write in between), "full" ops,
        and the ones carried over (st.full, need). */
    /** @param {any[]} entries @param {Set<string>} extra */
    function wholeRecords(entries, extra) {
      const per = new Map(); const out = new Map();
      entries.forEach(e => e.ops.forEach(/** @param {any} op */ op => { if (op.coll === "settings") return; const k = keyOf(op.coll, op.id); if (!per.has(k)) per.set(k, []); per.get(k).push(op); }));
      per.forEach((ops, k) => {
        let ok = true, h = null, tomb = 0;
        for (const op of ops) {
          if (op.kind === "full") { ok = false; continue; }
          if (op.kind === "purge") { h = ""; tomb = Math.max(tomb, Number(op.at) || 0); continue; }
          if (h !== null && op.b !== h && !(op.kind === "rec" && h === "")) ok = false;
          h = op.h;
        }
        const cj = committed(k); const ch = cj === undefined ? "" : D.rhash(cj);
        if (!ok || h !== ch) out.set(k, { tomb });
      });
      extra.forEach(k => { if (!out.has(k)) out.set(k, { tomb: 0 }); });
      // with another channel on (holdAck: sync.js), a record gone here goes as its tombstone (device meta "tombstones":
      // every delete, local or taken in on any channel), since it may have been purged on that channel
      const tombs = env.holdAck && env.holdAck() ? meta.get("tombstones", {}) || {} : {}; const tombOf = /** @param {string} id */ id => (Object.prototype.hasOwnProperty.call(tombs, id) ? Number(tombs[id]) || 0 : 0);
      return [...out.entries()].map(([k, x]) => { const [coll, id] = split(k); const cj = committed(k); const tomb = Math.max(x.tomb || 0, cj === undefined ? tombOf(id) : 0); return cj === undefined ? Object.assign({ coll, id, rec: null }, tomb ? { tomb } : {}) : { coll, id, rec: JSON.parse(cj) }; });
    }
    /** Apply the server's answer: entries in order, then the records sent back whole and the ones asked for. Returns the
        records to push whole next (merge results the server lacks, records changed on apply) and those that need fetching. */
    /** @param {any} res @param {any} pushedSettings */
    function applyAnswer(res, pushedSettings) {
      const view = new Map(); // key -> JSON as it will be after this answer (undefined: gone)
      const cur = /** @param {string} k */ k => (view.has(k) ? view.get(k) : committed(k));
      const writes = new Map(); const later = new Set(), unresolved = new Set(); const /** @type {Record<string, any>} */ patch = {}; let nset = 0;
      const set = /** @param {string} k @param {any} rec @param {any} [del] */ (k, rec, del) => { view.set(k, del ? undefined : J(rec)); writes.set(k, del ? { del } : { rec }); };
      // restricted projects (a shared space's member, server/src/space-share.js viewOf): records the server no longer shows this
      // member go from here without a tombstone (env.hide), and nothing of this answer touches them
      const hidden = new Set((Array.isArray(res.hide) ? res.hide : []).filter(/** @param {any} x */ x => plain(x) && COLLS.includes(x.coll) && typeof x.id === "string").map(/** @param {any} x */ x => keyOf(x.coll, x.id)));
      const take = /** @param {string} k @param {string} coll @param {any} rec @param {boolean} merge */ (k, coll, rec, merge) => {
        const cj = cur(k); const L = cj === undefined ? undefined : JSON.parse(cj);
        let m = merge && L ? SM.pickRecord(L, rec, coll) : rec;
        // tracked time: the copy here may count further than it was last saved (js/tasks/time-tracking.js ticks the live record and saves it
        // every 10 s): withTime against the live record, as planApply does against the live state
        const live = !view.has(k) && store.get ? store.get(coll, split(k)[1]) : null;
        if (coll === "tasks" && (L || live)) m = SM.withTime(m, live && L && (Number(live.tsdAt) || 0) > (Number(L.tsdAt) || 0) ? live : L || live);
        if (J(m) !== J(rec)) later.add(k); // the server lacks this result: push it whole
        set(k, m);
      };
      for (const e of res.entries || []) {
        if (e.st) Object.entries(e.st).forEach(([k, p]) => { if (takeSetting(k, p, patch, pushedSettings)) nset++; });
        for (const op of e.ops || []) {
          if (!D.okId(op.id)) continue; // a record without a usable id is never taken in (nor pushed back)
          const k = keyOf(op.coll, op.id); if (hidden.has(k)) continue; const cj = cur(k);
          const d = D.incoming(op.coll, op, cj);
          if (d.act === "put") take(k, op.coll, d.rec, false);
          else if (d.act === "merge") take(k, op.coll, d.rec, true);
          else if (d.act === "delete") set(k, null, { id: op.id, deletedAt: d.at });
          else if (d.act === "unresolved") unresolved.add(k);
        }
      }
      for (const m of (res.merged || []).concat(res.wanted || [])) {
        if (!D.okId(m.id)) continue;
        const k = keyOf(m.coll, m.id); unresolved.delete(k); if (hidden.has(k)) continue;
        if (plain(m.rec)) {
          const cj = cur(k);
          if (cj === undefined || cj === J(m.rec)) { if (cj === undefined) set(k, m.rec); continue; }
          take(k, m.coll, m.rec, true);
        } else if (cur(k) !== undefined) {
          const L = JSON.parse(cur(k)); const at = Number(m.tomb) || 0;
          const keep = !at || (L.deletedAt ? SM.opTime(L) > at : SM.liveSurvives(L, at, null));
          if (keep) later.add(k); else set(k, null, { id: m.id, deletedAt: at });
        }
      }
      Object.entries(res.mergedSettings || {}).forEach(([k, p]) => { if (takeSetting(k, p, patch, null)) nset++; });
      const ops = [];
      writes.forEach((w, k) => { const [coll] = split(k); ops.push(w.del ? { coll, kind: "delete", rec: w.del } : { coll, rec: w.rec }); });
      if (Object.keys(patch).length) ops.push({ coll: "settings", patch });
      if (ops.length) env.applyRemote(ops);
      if (hidden.size && env.hide) env.hide([...hidden].map(k => { const [coll, id] = split(k); return { coll, id }; }));
      // a record an interceptor changed on apply differs from the server's: push it whole
      writes.forEach((w, k) => { if (!w.del && committed(k) !== J(w.rec)) later.add(k); });
      hidden.forEach(k => { unresolved.delete(k); later.delete(k); });
      return { later, unresolved, applied: writes.size, settings: nset, hidden };
    }
    /** The digest of every record here (lib/sync-delta.js digest), and the bytes a snapshot of them would take. */
    function localDigest() {
      let d = D.DIGEST0, bytes = 0;
      COLLS.forEach(c => (store.committedIds(c) || []).forEach(id => { const j = store.committed(c, id); if (j === undefined) return; bytes += j.length; d = D.digestAdd(d, c, id, j); }));
      return { digest: d, bytes };
    }

    /* ---------- encrypted: sealed batches through the relay (CONTRACT.md "Encrypted relay") ---------- */
    const encKey = () => env.key + "|enc";
    /** The sequence number of this device's newest op-log entry (js/sync/crdt.js nextSeq), 0 before the first. */
    const lastSeq = () => Math.max(0, Number(meta.get("oplogSeq", 0)) || 0);
    const loadEnc = () => Object.assign({ epoch: null, vector: {}, claim: {}, set: {}, full: [], opAck: 0, snapEtag: null }, all()[encKey()] || {});
    /* Coverage only the server names (red team R6-03). st.vector holds what this device authenticated: batches it opened and
       sealed snapshot vectors. A snapshot without a complete sealed vector (an older client's, or one written on such a base:
       sealed partial) leaves the server's coverage vector unauthenticated: it goes into st.claim, used only as the position
       to fetch from (else a compacted relay would answer "truncated" for ever), to let that node's first batch past the
       authenticated position re-anchor (Keyring openBatch upTo: never a replay or gap because of the claim), and as the
       withheld threshold for that node; the claim goes once a batch of the node is authenticated. */
    const claimOf = /** @param {any} st @param {any} said */ (st, said) => { const /** @type {Record<string, number>} */ c = {}; [st.claim || {}, said || {}].forEach(o => Object.keys(o).forEach(n => { const v = Number(o[n]) || 0; if (v > (Number(st.vector[n]) || 0) && v > (c[n] || 0)) c[n] = v; })); return c; };
    const position = /** @param {any} st */ st => { const p = Object.assign({}, st.vector); Object.entries(st.claim || {}).forEach(([n, c]) => { if ((Number(c) || 0) > (Number(p[n]) || 0)) p[n] = Number(c); }); return p; };
    const saveEnc = /** @param {any} st */ st => { const a = Object.assign({}, all()); a[encKey()] = st; meta.set("deltaSync", a); };
    /** The encrypted snapshot exchange (env.encSnapshot: TrellisSync.runEncSnapshot + apply): reads the sealed snapshot (and
        writes one when its merge adds something, or force: a fallback or a compaction), with the vector it covers. Every
        op-log entry up to now is in it: acknowledged. */
    /** @param {any} st @param {string} why @param {any} opts @param {any} [out] */
    async function encSnap(st, why, opts, out) {
      const seq = lastSeq();
      const settings = settingsNow();
      const own = Number((env.codec.state() || {}).bseq) || 0;
      const V = Object.assign({}, st.vector, own ? { [env.node]: Math.max(own, Number(st.vector[env.node]) || 0) } : {});
      const said = opts && opts.snap && plain(opts.snap.vector) ? opts.snap.vector : null; // the server's word: unauthenticated
      const sameEpoch = !(opts && opts.epoch) || opts.epoch === st.epoch;
      const r = await env.encSnapshot({ force: !!(opts && opts.force), vector: V, claim: claimOf(sameEpoch ? st : Object.assign({}, st, { vector: {}, claim: {} }), said), node: env.node, key: myKey() }); // node (and its key): the relay knows this device again (after fallback "stale")
      st = loadEnc();
      const epoch = (r && r.delta && r.delta.epoch) || (opts && opts.epoch) || st.epoch;
      if (epoch !== st.epoch) { st.vector = {}; st.claim = {}; }
      st.epoch = epoch || null;
      // the vector the snapshot covers, as sealed in it (the server cannot claim more); R6-03: the server's coverage vector is
      // never taken as authenticated: without a complete sealed vector it is only a claim (see claimOf above)
      const vs = r && plain(r.vector) ? r.vector : null;
      Object.keys(vs || {}).forEach(n => { if ((Number(vs[n]) || 0) > (Number(st.vector[n]) || 0)) st.vector[n] = Number(vs[n]); });
      st.claim = !vs || (r && r.partial) ? claimOf(st, said) : {}; st.claimIv = {};
      // red team R13-05 (E2E codec): another member's coverage of nodes not its own comes as chain points {seq, iv}: only a
      // claim (never authenticated, never the server's word), taken as the position to fetch from while the relay holds that
      // far, and given up (back to what this device authenticated) when the node's next batch does not chain to it
      if (env.codec.chainClaims) {
        st.claim = {};
        for (const [n, c] of Object.entries(r && plain(r.claims) ? r.claims : {})) if (n !== env.node && plain(c) && Number.isSafeInteger(c.seq) && c.seq > (Number(st.vector[n]) || 0) && typeof c.iv === "string") { st.claim[n] = c.seq; st.claimIv[n] = c.iv; }
      }
      st.snapEtag = (r && r.etag) || st.snapEtag; st.opAck = seq; st.full = [];
      st.set = {}; SM.SYNC_KEYS.forEach(k => { if (settings.settings[k] !== undefined) st.set[k] = D.settingsSig(D.settingsPart(settings, k)); });
      saveEnc(st);
      if (meta.get("deltaSnap", false)) meta.set("deltaSnap", false);
      await compactTo(seq);
      return Object.assign(out || {}, { mode: out && out.rounds ? "delta" : "snapshot", enc: true, fallback: why, wrote: !!(r && r.wrote) });
    }
    /** Merge one batch's records and settings in (the snapshot merge: pickRecord against the record here, planApply's rule
        for settings); returns the keys whose merged copy the sender does not have (published in this device's next batch).
        Step P5: o = {gc, view}: gc collects in the merge; a copy differing only in tombstones under view is not sent back. */
    /** @param {any} payload @param {any} [o] */
    function applyBatch(payload, o) {
      const later = new Set(); const ops = []; const /** @type {Record<string, any>} */ patch = {}; let applied = 0;
      const g = o || (env.gc ? env.gc() : null) || (env.codec && env.codec.gcOpts ? env.codec.gcOpts() : null) || {}; const view = g.view || g.gc || null;
      const same = /** @param {any} a @param {any} b */ (a, b) => J(a) === J(b) || (!!view && J(SM.gcRecord(a, view)) === J(SM.gcRecord(b, view)));
      for (const x of Array.isArray(payload.recs) ? payload.recs : []) {
        if (!plain(x) || !COLLS.includes(x.coll) || !D.okId(x.id)) continue;
        const k = keyOf(x.coll, x.id); const cj = committed(k); const L = cj === undefined ? undefined : JSON.parse(cj);
        if (plain(x.rec) && x.rec.id === x.id) {
          const /** @type {any} */ A = { tasks: {}, projects: {}, pages: {}, tombstones: {} }, /** @type {any} */ B = { tasks: {}, projects: {}, pages: {}, tombstones: {} };
          if (L) A[x.coll][x.id] = L; B[x.coll][x.id] = x.rec;
          const tb = (meta.get("tombstones", {}) || {})[x.id]; if (tb) A.tombstones[x.id] = tb;
          const /** @type {any} */ M = SM.mergeSnapshots(Object.assign({ format: "trellis-sync", version: 1 }, A), Object.assign({ format: "trellis-sync", version: 1 }, B), Object.assign({ now: now() }, g.gc ? { gc: g.gc } : {})).snapshot;
          const m = M[x.coll][x.id];
          if (!m) { if (L) { ops.push({ coll: x.coll, kind: "delete", rec: { id: x.id, deletedAt: tb || now() } }); applied++; } continue; }
          if (J(m) !== cj) { ops.push({ coll: x.coll, rec: m }); applied++; }
          if (!same(m, x.rec)) later.add(k);
        } else if (L && Number(x.tomb) > 0) {
          const at = Number(x.tomb); const keep = L.deletedAt ? SM.opTime(L) > at : SM.liveSurvives(L, at, null);
          if (keep) later.add(k); else { ops.push({ coll: x.coll, kind: "delete", rec: { id: x.id, deletedAt: at } }); applied++; }
        }
      }
      if (plain(payload.settings)) {
        const sn = settingsNow();
        for (const [k, p] of Object.entries(payload.settings)) {
          if (!plain(p) || !SM.SYNC_KEYS.includes(k) || (env.skip ? env.skip() : []).includes(k)) continue;
          const /** @type {any} */ A = { format: "trellis-sync", version: 1, settings: {}, settingsMeta: {}, settingsTombstones: {} }, /** @type {any} */ B = { format: "trellis-sync", version: 1, settings: { [k]: p.v }, settingsMeta: { [k]: Number(p.m) || 0 }, settingsTombstones: plain(p.t) ? { [k]: p.t } : {} };
          if (sn.settings[k] !== undefined) { A.settings[k] = sn.settings[k]; A.settingsMeta[k] = sn.settingsMeta[k]; if (sn.settingsTombstones[k]) A.settingsTombstones[k] = sn.settingsTombstones[k]; }
          const /** @type {any} */ M = SM.mergeSnapshots(A, B, { now: now() }).snapshot;
          const /** @type {any} */ mp = { v: M.settings[k], m: Number(M.settingsMeta[k]) || 0 }; if (M.settingsTombstones[k]) mp.t = M.settingsTombstones[k];
          takeSetting(k, mp, patch, null);
        }
      }
      if (Object.keys(patch).length) ops.push({ coll: "settings", patch });
      if (ops.length) env.applyRemote(ops);
      return { later, applied };
    }
    // (scripts/mutate.js preset enc-sync: the refusal tests pin every check between these markers)
    // mutate:begin enc-sync
    /** Give up a claim on node n (it was authenticated, or found false: why). */
    /** @param {any} st @param {string} n @param {any} [out] @param {string} [why] */
    function dropClaim(st, n, out, why) {
      if (st.claim) { st.claim = Object.assign({}, st.claim); delete st.claim[n]; }
      if (st.claimIv) { st.claimIv = Object.assign({}, st.claimIv); delete st.claimIv[n]; }
      if (why && out) (out.claimsDropped = out.claimsDropped || []).push({ node: n, why });
      if (why && env.codec && env.codec.claimDropped instanceof Function) env.codec.claimDropped(n);
    }
    async function encSync() {
      const kr = env.codec; let st = loadEnc();
      /** @type {Record<string, any>} */
      const out = { mode: "delta", enc: true, rounds: 0, pushed: 0, applied: 0, sent: 0, received: 0 };
      if (st.unsupported && now() - st.unsupported < UNSUPPORTED_MS) return snapshotOnly("unsupported");
      if (!env.enabled()) return snapshotOnly("disabled");
      if (meta.get("deltaSnap", false)) return encSnap(st, "undescribed", { force: true }, out);
      if (!st.epoch) return encSnap(st, "epoch", { force: true }, out);
      let full = new Set(st.full || []);
      /** @type {{ list: any[], nodes: Set<string>, ahead: Record<string, number> }} */
      const held = { list: [], nodes: new Set(), ahead: {} }; // R14-07: batches held for this run (memory only)
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const hw0 = now(); // step P5: own operations before now are in the op log read below
        st = loadEnc();
        const entries = await oplog.read();
        if (!entries.every(okEntry)) return encSnap(st, "format", { force: true }, out);
        const pending = entries.filter(e => e.seq > st.opAck);
        if ((pending.length && pending[0].seq !== st.opAck + 1) || (!pending.length && (Number(meta.get("oplogSeq", 0)) || 0) > st.opAck)) return encSnap(st, "oplogTrunc", { force: true }, out);
        // this device's batch: a sealed one the server has not acknowledged goes again as it is (the same envelope); else the
        // records its unacknowledged entries wrote, whole, and the settings keys changed since they were acknowledged
        let batch = kr.pendingBatch(), cover = null;
        if (!batch && !kr.readOnly) { // (a read-only codec, E2E spaces' viewers and commenters, js/spaces/spaces-e2e.js: pulls only)
          const keys = new Set(full); pending.forEach(e => e.ops.forEach(/** @param {any} op */ op => { if (op.coll !== "settings") keys.add(keyOf(op.coll, op.id)); }));
          const /** @type {any[]} */ recs = []; const tombs = meta.get("tombstones", {}) || {};
          const list = [...keys]; list.slice(500).forEach(k => full.add(k)); // the rest go in the next batch
          const drained = list.length <= 500; // step P5: nothing of its own left unsealed
          list.slice(0, 500).forEach(k => { const [coll, id] = split(k); const cj = committed(k); recs.push(cj === undefined ? { coll, id, rec: null, tomb: Number(tombs[id]) || 0 } : { coll, id, rec: JSON.parse(cj) }); });
          const sn = settingsNow(); const /** @type {Record<string, any>} */ settings = {};
          SM.SYNC_KEYS.forEach(k => { if (sn.settings[k] === undefined) return; const p = D.settingsPart(sn, k); if (st.set[k] !== D.settingsSig(p)) settings[k] = p; });
          // freshness signals (js/sync/freshness.js): an idle device seals an empty batch now and then, its heartbeat
          if (recs.length || Object.keys(settings).length || (round === 0 && typeof kr.beatDue === "function" && kr.beatDue())) {
            const hw = kr.have ? (drained ? hw0 : Number(st.hw) || 0) : 0;
            batch = await kr.sealBatch(J({ recs, settings }), Object.assign({ node: env.node, vector: st.vector }, hw ? { hw } : {}));
            cover = Object.assign({ opTo: pending.length ? pending[pending.length - 1].seq : st.opAck, keys: recs.map(x => keyOf(x.coll, x.id)), settings }, hw ? { hw } : {});
            st.pend = { iv: batch.iv, cover }; saveEnc(st);
          }
        } else cover = st.pend && st.pend.iv === batch.iv ? st.pend.cover : null;
        if (!batch && !pending.length && !full.size && kr.have) st.hw = Math.max(Number(st.hw) || 0, hw0); // step P5: nothing unsealed
        const vec0 = position(st); for (const [n, q] of Object.entries(held.ahead)) if (q > (Number(vec0[n]) || 0)) vec0[n] = q; // R14-07: asked past held batches
        /** @type {any} */
        const body = { v: 1, enc: true, node: env.node, key: myKey(), device: env.device || undefined, epoch: st.epoch, vector: vec0, batch: batch || undefined };
        // step P5 (E2E spaces): this device's signed HAVE through the relay
        if (kr.have) { try { body.have = await kr.have({ vector: st.vector, own: Number(kr.state().bseq) || 0, hw: Number(st.hw) || null }); } catch (e) { body.have = undefined; } }
        let r;
        try { r = await env.request(body); }
        catch (/** @type {any} */ e) {
          const s = e && e.status, code = e && e.body && e.body.code;
          if (s === 404) { st.unsupported = now(); saveEnc(st); return snapshotOnly("unsupported"); }
          if (s === 507 && code === "relay_full") return encSnap(st, "relay_full", { force: true }, out);
          if (s === 409 && code === "seq_conflict") throw { code: "rollback", message: "The sync server holds another batch under this device's next number: it may have been rolled back or replayed. Sync from a device that has your latest data." };
          if (s === 400 || s === 413) return encSnap(st, "refused", { force: true }, out);
          throw e;
        }
        out.rounds++; out.sent += r.sent || J(body).length; out.received += r.bytes || J(r.json).length;
        const res = r.json || {};
        if (res.fallback) return encSnap(st, res.fallback, { force: true, epoch: res.epoch, snap: res.snap }, out);
        if (!res.ok) throw { code: "tool_error", message: "The sync server's delta answer was not understood." };
        // acknowledged: this device's batch is stored (the server's vector names its seq)
        if (batch && (Number(res.vector && res.vector[env.node]) || 0) >= batch.seq) {
          kr.batchAccepted(batch); out.pushed++;
          if (cover) { st.opAck = Math.max(st.opAck, cover.opTo); cover.keys.forEach(/** @param {string} k */ k => full.delete(k)); Object.entries(cover.settings || {}).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); }); if (cover.hw) st.hw = Math.max(Number(st.hw) || 0, cover.hw); }
          st.pend = null;
        }
        if (kr.takeHaves && Array.isArray(res.haves)) await kr.takeHaves(res.haves); // step P5
        // the other devices' batches, in order: each one checked (seal, node, seq, chain) before it is used
        const /** @type {Record<string, number>} */ need = {}; let again = false;
        const civ = plain(st.claimIv) ? st.claimIv : {};
        const list = Array.isArray(res.batches) ? res.batches : [];
        const take = /** @param {any} envB @param {any} o */ (envB, o) => {
          const payload = SJ.or(o.text, null, { maxDepth: 1024 });
          if (plain(payload)) { const got = applyBatch(payload); out.applied += got.applied; got.later.forEach(k => full.add(k)); }
          kr.commitBatch(envB); st.vector[envB.node] = envB.seq; if (st.claim && st.claim[envB.node] !== undefined) dropClaim(st, envB.node);
          Object.entries(plain(o.meta.vector) ? o.meta.vector : {}).forEach(([n, s]) => { if (n !== env.node && (Number(s) || 0) > (need[n] || 0)) need[n] = Number(s); });
        };
        for (let bi = 0; bi < list.length; bi++) {
          const envB = list[bi];
          if (held.nodes.has(envB.node)) { held.list.push(envB); continue; } // (R14-07: behind a held batch of its node)
          const auth = Number(st.vector[envB.node]) || 0, cl = Number((st.claim || {})[envB.node]) || 0;
          const chain = cl > auth && Object.prototype.hasOwnProperty.call(civ, envB.node) ? { seq: cl, iv: civ[envB.node] } : null;
          let o;
          // a claimed node re-anchors on its first batch (R6-03); a chain-point claim only if that batch follows it (R13-05)
          // (later: the rest of this answer, for a codec that walks a chain ahead, E2E R13-06; canDefer: the codec may hold
          // a batch whose chain goes on past this answer, R14-07)
          try { o = await kr.openBatch(envB, auth, chain ? 0 : cl > auth ? cl + 1 : 0, Object.assign({ later: list.slice(bi + 1), canDefer: true, final: !res.more }, chain ? { chain } : {})); }
          catch (/** @type {any} */ e) { if (!(e && e.code === "claim_chain" && chain)) throw e; dropClaim(st, envB.node, out, "claim_chain"); again = true; break; }
          if (o.defer) { held.nodes.add(envB.node); held.list.push(envB); continue; }
          if (o.dup) continue;
          take(envB, o);
        }
        /* Red team R14-07: batches held (a removed member's, whose hash chain to the batch its removal pins goes on past an
           answer: the relay's answer budget, or a server paging on purpose) are offered again with everything held after
           them and this answer; the relay is asked past them (ahead) until the pinned batch comes, and only when it has no
           more is a batch that still does not chain refused (never committed on a partial chain). */
        if (held.list.length && !again) {
          const pend = held.list.splice(0); held.nodes.clear();
          for (let i = 0; i < pend.length; i++) {
            const envB = pend[i];
            if (held.nodes.has(envB.node)) { held.list.push(envB); continue; }
            const o = await kr.openBatch(envB, Number(st.vector[envB.node]) || 0, 0, { later: pend.slice(i + 1).concat(list), canDefer: true, final: !res.more });
            if (o.defer) { held.nodes.add(envB.node); held.list.push(envB); continue; }
            if (!o.dup) take(envB, o);
          }
        }
        held.ahead = {}; for (const e of held.list) held.ahead[e.node] = Math.max(held.ahead[e.node] || 0, e.seq);
        // R13-05: a chain-point claim past what the relay holds for that node (its HAVE) is dropped: fetch from the
        // authenticated position instead (never skip a node's batches on another member's word)
        // (a server that names no HAVE gets no claim used at all)
        if (!res.more && !again) for (const n of Object.keys(civ)) if (!plain(res.have) || (Number((st.claim || {})[n]) || 0) > (Number(res.have[n]) || 0)) { dropClaim(st, n, out, "claim_have"); again = true; }
        // red team R14-10: a claim past every position an authenticated batch names for that node, while those batches show
        // the node has batches this device has not authenticated, is not corroborated (one member's word, and a server
        // that inflates its HAVE to match): dropped, so the node is fetched from what this device authenticated and the
        // withheld check below runs against that (a claim never lifts it past what authenticated batches report)
        if (!res.more && !again) for (const n of Object.keys(civ)) { const c = Number((st.claim || {})[n]) || 0, s = need[n] || 0; if (s > (Number(st.vector[n]) || 0) && c > s) { dropClaim(st, n, out, "claim_uncorroborated"); again = true; } }
        if (again) { st.full = [...full]; saveEnc(st); continue; }
        // a batch of another device that the server withholds: a later batch (of anyone) says its sender had applied it
        if (!res.more) for (const [n, s] of Object.entries(need)) if (Math.max(Number(st.vector[n]) || 0, Number((st.claim || {})[n]) || 0) < s) throw { code: "withheld", node: n, message: "The sync server is holding back changes another device has already seen, so this sync stopped. Sync again later; if it keeps happening, the server is dropping data." };
        // this device's own batches the server no longer names: dropped
        if ((Number(res.vector && res.vector[env.node]) || 0) < (Number(kr.state().bseq) || 0)) throw { code: "rollback", message: "The sync server no longer has changes this device sent: it may have been rolled back. Sync from a device that has your latest data." };
        st.full = [...full]; saveEnc(st); await compactTo(st.opAck);
        // a new sealed snapshot (a compaction, an older client's upload): read it once (writing back only what it lacks)
        if (res.snap && res.snap.etag && res.snap.etag !== st.snapEtag) { await encSnap(st, "snapshot", { force: false, snap: res.snap }, out); st = loadEnc(); full = new Set(st.full); }
        if (res.compact) return encSnap(loadEnc(), "compact", { force: true }, out);
        const left = (await oplog.read()).some(e => e.seq > loadEnc().opAck);
        if (!res.more && !left && (!full.size || kr.readOnly) && !kr.pendingBatch()) break;
      }
      return out;
    }
    // mutate:end enc-sync
    /** Encryption on but no delta exchange here (clocks off, an older server, a 404): the sealed snapshot exchange, never
        env.snapshot (a space's is plain): an engine without env.encSnapshot fails here. */
    /** @param {string} why */
    const snapshotOnly = why => encSnap(loadEnc(), why, { force: true });

    /* ---------- a run ---------- */
    /** @param {any} st @param {string} why @param {any} [res] */
    async function snapshotRun(st, why, res) {
      const seq = lastSeq();
      const settings = settingsNow(); // the settings the snapshot carries (stamped the same way)
      const r = await env.snapshot(seq);
      const d = r && r.delta;
      st = load(); // the snapshot run may have changed other state
      if (d && d.epoch && plain(d.vector)) {
        st.epoch = d.epoch; st.vector = Object.assign({}, d.vector); if ((Number(st.vector[env.node]) || 0) < seq) st.vector[env.node] = seq;
        st.set = {}; SM.SYNC_KEYS.forEach(k => { if (settings.settings[k] !== undefined) st.set[k] = D.settingsSig(D.settingsPart(settings, k)); });
        st.full = []; st.safe = {}; // confirmed by the next clean delta round
      } else { st.epoch = null; st.vector = {}; st.safe = {}; }
      save(st);
      if (meta.get("deltaSnap", false)) meta.set("deltaSnap", false);
      await compactTo(seq);
      return Object.assign({ rounds: 0, pushed: 0, applied: 0, sent: 0, received: 0 }, res || {}, { mode: "snapshot", fallback: why, result: r });
    }
    /** @param {number} seq */
    async function compactTo(seq) {
      const es = await oplog.read(); let mark = "";
      es.forEach(e => { if ((Number(e.seq) || Infinity) <= seq || !Number.isInteger(e.seq)) mark = e.id > mark ? e.id : mark; });
      if (mark) await oplog.compact(mark);
    }

    async function sync() {
      if (env.codec && env.codec.on) return encSync(); // end-to-end encryption: sealed batches through the relay
      let st = load();
      if (st.unsupported && now() - st.unsupported < UNSUPPORTED_MS) return snapshotRun(st, "unsupported");
      if (!env.enabled()) return snapshotRun(st, "disabled");
      if (meta.get("deltaSnap", false)) return snapshotRun(st, "undescribed");
      if (!st.epoch) return snapshotRun(st, "epoch");
      let entries = await oplog.read();
      if (!entries.every(okEntry)) return snapshotRun(st, "format");
      const ack = acked(st);
      let pending = entries.filter(e => e.seq > ack);
      const trunc = String(meta.get("oplogTrunc", "") || "");
      // entries the server has not acknowledged were dropped from the log (bounded): only a snapshot carries them
      if ((pending.length && pending[0].seq !== ack + 1) || (!pending.length && (Number(meta.get("oplogSeq", 0)) || 0) > ack) || (trunc && pending.length && trunc >= pending[0].id && pending[0].seq !== ack + 1)) return snapshotRun(st, "oplogTrunc");
      /** @type {Record<string, any>} */
      const out = { mode: "delta", rounds: 0, pushed: 0, applied: 0, settings: 0, sent: 0, received: 0 };
      // records a push carried whose answer was lost: the server may have merged them otherwise (its "merged" list is gone
      // with the answer), so they are fetched whole and merged in the next round
      // and records the last answer could not rebuild here (st.want: kept with the vector that passed them)
      let full = new Set(st.full || []), want = new Set([...(st.inflight || []), ...(st.want || [])]), more = false;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        st = load(); const a = acked(st);
        entries = await oplog.read(); pending = entries.filter(e => e.seq > a);
        if (!pending.every(okEntry)) return snapshotRun(st, "format", out);
        if (pending.length && pending[0].seq !== a + 1) return snapshotRun(st, "oplogTrunc", out);
        const chunk = pending.slice(0, CHUNK).map(e => ({ id: e.id, at: e.at, node: e.node, seq: e.seq, ops: e.ops.filter(/** @param {any} o */ o => o.coll !== "settings") }));
        const whole = wholeRecords(chunk, full);
        const sn = settingsNow(); const /** @type {Record<string, any>} */ settings = {};
        SM.SYNC_KEYS.forEach(k => { if (sn.settings[k] === undefined) return; const p = D.settingsPart(sn, k); if (st.set[k] !== D.settingsSig(p)) settings[k] = p; });
        const quiet = !chunk.length && !whole.length && !Object.keys(settings).length && !want.size;
        if (quiet && round > 0 && !more) break;
        // ack: the vector of this device's last clean round (everything applied, nothing left to fetch or push back): the
        // server collects tombstones only behind every known device's ack, never behind an answer this device lost. A device
        // that also syncs on another channel (env.holdAck(): direct sync, sync.js) acknowledges nothing: peers the server
        // does not know may still hold those tombstones and would bring them back (the group watermark is step P5)
        const body = { v: 1, node: env.node, key: myKey(), device: env.device || undefined, epoch: st.epoch, vector: st.vector, ack: env.holdAck && env.holdAck() ? {} : st.safe || {}, entries: chunk, full: whole, settings, want: [...want].map(k => { const [coll, id] = split(k); return { coll, id }; }), digest: true };
        st.inflight = [...new Set(chunk.flatMap(e => e.ops.map(/** @param {any} op */ op => keyOf(op.coll, op.id))).concat(whole.map(w => keyOf(w.coll, w.id))))]; save(st);
        let r;
        try { r = await env.request(body); }
        catch (/** @type {any} */ e) {
          const s = e && e.status;
          if (s === 404) { st.unsupported = now(); save(st); return snapshotRun(st, "unsupported", out); }
          if (s === 400 || s === 413 || s === 409) return snapshotRun(st, s === 409 ? "encrypted" : "refused", out);
          throw e;
        }
        out.rounds++; out.sent += r.sent || J(body).length; out.received += r.bytes || J(r.json).length;
        const res = r.json || {};
        if (res.fallback) return snapshotRun(st, res.fallback, out);
        if (res.need) { res.need.forEach(/** @param {any} n */ n => full.add(keyOf(n.coll, n.id))); continue; }
        if (!res.ok) throw { code: "tool_error", message: "The sync server's delta answer was not understood." };
        // acknowledged: what this push carried
        out.pushed += res.applied || 0;
        whole.forEach(w => full.delete(keyOf(w.coll, w.id)));
        const got = applyAnswer(res, settings);
        out.applied += got.applied; out.settings += got.settings;
        got.later.forEach(k => full.add(k)); got.hidden.forEach(k => full.delete(k)); want = got.unresolved; more = !!res.more;
        st = load(); st.epoch = res.epoch; st.vector = Object.assign({}, res.vector);
        if (!got.unresolved.size && !got.later.size && !full.size && !res.more) st.safe = Object.assign({}, res.vector);
        Object.keys(settings).forEach(k => { if (!res.mergedSettings || !res.mergedSettings[k]) st.set[k] = D.settingsSig(settings[k]); });
        Object.entries(res.mergedSettings || {}).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); });
        Object.entries((res.entries || []).reduce(/** @param {any} o @param {any} e */ (o, e) => Object.assign(o, e.st || {}), {})).forEach(([k, p]) => { const sn2 = (env.settings() || {})[k]; if (J(sn2) === J(p.v)) st.set[k] = D.settingsSig(p); });
        st.full = [...full]; st.want = [...want]; st.inflight = []; save(st);
        await compactTo(acked(st));
        // nothing left: compare digests (divergence means a snapshot exchange)
        const left = (await oplog.read()).some(e => e.seq > acked(st));
        if (!left && !full.size && !want.size && !more && res.digest) {
          const ld = localDigest(); out.snapshotBytes = ld.bytes;
          if (ld.digest !== res.digest) { if (env.onDivergence) { try { await env.onDivergence(); } catch (e) { /* tests only */ } } return snapshotRun(st, "digest", out); }
          out.digest = ld.digest; break;
        }
      }
      return out;
    }
    /* The pieces another channel builds its batches from (js/spaces/peer-sync.js, CONTRACT.md "Peer sync"): the encrypted relay's
       whole-record batch merge (applyBatch: the snapshot merge per record, planApply's rule for settings), the settings as a
       snapshot carries them, and the store seen through keep. Nothing here talks to a server. */
    const kit = { applyBatch, settingsNow, localDigest, committed, keyOf, split, store, meta };
    return { sync, localDigest, state: load, kit };
  }
  /** Add record keys ("coll/id") to the records engine `key` pushes whole next time (plain and encrypted state): a device on
      several channels republishes on this one what it took in on another (js/spaces/peer-sync.js, CONTRACT.md "Peer sync"). */
  /** @param {DMeta} meta @param {string} key @param {Iterable<string>} keys */
  function markFull(meta, key, keys) {
    const list = [...keys]; if (!list.length) return;
    const all = Object.assign({}, meta.get("deltaSync", {}) || {});
    [key, key + "|enc"].forEach(k => { if (!plain(all[k])) return; all[k] = Object.assign({}, all[k], { full: [...new Set([...(all[k].full || []), ...list])] }); });
    meta.set("deltaSync", all);
  }
  /** The op-log sequence number engine `key` has acknowledged (plain: its own node's position in the server's vector;
      enc: the encrypted engine's opAck), or null when that engine has no state yet (sync.js channel cursors, CONTRACT.md
      "Op log"). */
  /** @param {DMeta} meta @param {string} key @param {string} node @param {boolean} [enc] */
  function ackOf(meta, key, node, enc) {
    const st = (meta.get("deltaSync", {}) || {})[enc ? key + "|enc" : key];
    if (!plain(st) || !st.epoch) return null;
    return Math.max(0, Number(enc ? st.opAck : plain(st.vector) ? st.vector[node] : 0) || 0);
  }
  return { create, CHUNK, nodeKey, wsMeta, WS_META, markFull, ackOf };
})();
if (typeof module === "object" && module) module.exports = TrellisDeltaSync;
