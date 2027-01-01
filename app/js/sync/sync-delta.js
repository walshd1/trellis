/* Trellis delta sync, the device side (CONTRACT.md "Delta sync"; the server: server/src/delta.js, POST /v1/delta): the engine,
 * TrellisDeltaSync.create. Loaded by js/sync/sync-delta-state.js TrellisDeltaSync.load() before the first sync with a server
 * or a shared space; that start-up file has the bookkeeping. A classic script and a CommonJS module. The run, its fallbacks, state and API: CONTRACT.md "Delta sync"
 * (module notes).
 * Tests: test/sync-delta-client.test.js, test/sync-delta-enc.test.js, test/sync-channels.test.js, test/crdt-converge.test.js, test/delta-sync.smoke.js, test/wave10-data.smoke.js. */
"use strict";
/** @typedef {{ get(k: string, def?: any): any, set(k: string, v: any): any, all?(): Record<string, any> }} DMeta device meta (js/core/storage.js meta, or a workspace view of it) */
/** @typedef {{ read(): Promise<any[]>, compact(mark: string, ws?: string): any }} DLog the op log (js/sync/crdt.js oplog) */
/** @typedef {{ committed(c: string, id: string): string | undefined, committedIds(c: string): string[], get?(c: string, id: string): any }} DStore the committed records (js/core/store.js) */
/** @typedef {{ meta: DMeta, store: DStore, oplog: DLog, key: string, node: string, ws?: string | null, keep?: ((c: string, id: string) => any) | null, codec?: any, settings(): any, skip?(): string[], applyRemote(ops: any[]): void, enabled(): boolean, [k: string]: any }} DEnv what create() is given (the header of create lists it) */
(() => {
  const STATE = (typeof TrellisDeltaSync === "object" && TrellisDeltaSync) || require("./sync-delta-state.js"); // js/sync/sync-delta-state.js
  const { wsMeta, nodeKey, plain } = STATE;
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../../lib/sync-delta.js");
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js");
  /** A count, sequence or time from stored or received state: 0 when missing or not a number (Number(x) || 0; not
   *  lib/sync-merge.js num, which also refuses numeric strings). */
  const n0 = /** @param {unknown} x */ x => Number(x) || 0;
  const COLLS = ["tasks", "projects", "pages"];
  const CHUNK = 400, MAX_ROUNDS = 8, UNSUPPORTED_MS = 3600000;
  const J = /** @param {any} v */ v => JSON.stringify(v === undefined ? null : v);
  /** @type {Record<string, number>} */
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
  /** Whether an op-log entry has a positive integer seq and a list of known ops (settings ops must be "keys"). */
  const okEntry = /** @param {any} e */ e => plain(e) && Number.isInteger(e.seq) && e.seq > 0 && Array.isArray(e.ops) && e.ops.every(/** @param {any} o */ o => plain(o) && (o.coll === "settings" ? o.kind === "keys" : KINDS[o.kind]));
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
    const acked = /** @param {any} st */ st => Math.max(0, n0(st.vector[env.node]));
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
          if (op.kind === "purge") { h = ""; tomb = Math.max(tomb, n0(op.at)); continue; }
          if (h !== null && op.b !== h && !(op.kind === "rec" && h === "")) ok = false;
          h = op.h;
        }
        const cj = committed(k); const ch = cj === undefined ? "" : D.rhash(cj);
        if (!ok || h !== ch) out.set(k, { tomb });
      });
      extra.forEach(k => { if (!out.has(k)) out.set(k, { tomb: 0 }); });
      // with another channel on (holdAck: sync.js), a record gone here goes as its tombstone (device meta "tombstones":
      // every delete, local or taken in on any channel), since it may have been purged on that channel
      const tombs = env.holdAck && env.holdAck() ? meta.get("tombstones", {}) || {} : {}; const tombOf = /** @param {string} id */ id => (Object.prototype.hasOwnProperty.call(tombs, id) ? n0(tombs[id]) : 0);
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
        if (coll === "tasks" && (L || live)) m = SM.withTime(m, live && L && n0(live.tsdAt) > n0(L.tsdAt) ? live : L || live);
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
          const L = JSON.parse(cur(k)); const at = n0(m.tomb);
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
    const claimOf = /** @param {any} st @param {any} said */ (st, said) => { const /** @type {Record<string, number>} */ c = {}; [st.claim || {}, said || {}].forEach(o => Object.keys(o).forEach(n => { const v = n0(o[n]); if (v > n0(st.vector[n]) && v > (c[n] || 0)) c[n] = v; })); return c; };
    const position = /** @param {any} st */ st => { const p = Object.assign({}, st.vector); Object.entries(st.claim || {}).forEach(([n, c]) => { if (n0(c) > n0(p[n])) p[n] = Number(c); }); return p; };
    const saveEnc = /** @param {any} st */ st => { const a = Object.assign({}, all()); a[encKey()] = st; meta.set("deltaSync", a); };
    /** The encrypted snapshot exchange (env.encSnapshot: TrellisSync.runEncSnapshot + apply): reads the sealed snapshot (and
        writes one when its merge adds something, or force: a fallback or a compaction), with the vector it covers. Every
        op-log entry up to now is in it: acknowledged. */
    /** @param {any} st @param {string} why @param {any} opts @param {any} [out] */
    async function encSnap(st, why, opts, out) {
      const seq = lastSeq();
      const settings = settingsNow();
      const own = Number((env.codec.state() || {}).bseq) || 0;
      const V = Object.assign({}, st.vector, own ? { [env.node]: Math.max(own, n0(st.vector[env.node])) } : {});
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
      Object.keys(vs || {}).forEach(n => { if (n0(vs[n]) > n0(st.vector[n])) st.vector[n] = Number(vs[n]); });
      st.claim = !vs || (r && r.partial) ? claimOf(st, said) : {}; st.claimIv = {};
      // red team R13-05 (E2E codec): another member's coverage of nodes not its own comes as chain points {seq, iv}: only a
      // claim (never authenticated, never the server's word), taken as the position to fetch from while the relay holds that
      // far, and given up (back to what this device authenticated) when the node's next batch does not chain to it
      if (env.codec.chainClaims) {
        st.claim = {};
        for (const [n, c] of Object.entries(r && plain(r.claims) ? r.claims : {})) if (n !== env.node && plain(c) && Number.isSafeInteger(c.seq) && c.seq > n0(st.vector[n]) && typeof c.iv === "string") { st.claim[n] = c.seq; st.claimIv[n] = c.iv; }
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
          const /** @type {any} */ A = { format: "trellis-sync", version: 1, settings: {}, settingsMeta: {}, settingsTombstones: {} }, /** @type {any} */ B = { format: "trellis-sync", version: 1, settings: { [k]: p.v }, settingsMeta: { [k]: n0(p.m) }, settingsTombstones: plain(p.t) ? { [k]: p.t } : {} };
          if (sn.settings[k] !== undefined) { A.settings[k] = sn.settings[k]; A.settingsMeta[k] = sn.settingsMeta[k]; if (sn.settingsTombstones[k]) A.settingsTombstones[k] = sn.settingsTombstones[k]; }
          const /** @type {any} */ M = SM.mergeSnapshots(A, B, { now: now() }).snapshot;
          const /** @type {any} */ mp = { v: M.settings[k], m: n0(M.settingsMeta[k]) }; if (M.settingsTombstones[k]) mp.t = M.settingsTombstones[k];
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
    /* What both runs need (the plain one is sync() below). */
    const NOT_UNDERSTOOD = () => ({ code: "tool_error", message: "The sync server's delta answer was not understood." });
    /** Why the op log cannot tell what happened since acknowledged entry ack (only a snapshot carries it then): an entry
        that is not well formed, or ones dropped from the bounded log → a fallback code, or null. @param {any[]} entries @param {number} ack */
    function logGap(entries, ack) {
      if (!entries.every(okEntry)) return "format";
      const first = entries.find(e => e.seq > ack);
      return (first ? first.seq !== ack + 1 : (Number(meta.get("oplogSeq", 0)) || 0) > ack) ? "oplogTrunc" : null;
    }
    /** The settings keys whose value, stamp or tombstones differ from what the server acknowledged, as {key: {v, m, t}}. @param {any} st */
    function changedSettings(st) {
      const sn = settingsNow(); const /** @type {Record<string, any>} */ settings = {};
      SM.SYNC_KEYS.forEach(k => { if (sn.settings[k] === undefined) return; const p = D.settingsPart(sn, k); if (st.set[k] !== D.settingsSig(p)) settings[k] = p; });
      return settings;
    }
    /** Count a round and its bytes in the run's report. @param {Record<string, any>} out @param {any} r @param {any} body */
    function countRound(out, r, body) { out.rounds++; out.sent += r.sent || J(body).length; out.received += r.bytes || J(r.json).length; }
    /* One run, a round per request. A round's steps, in this order (nothing is reordered: each rests on the one before):
         1 the state and the op log are read again: another tab, an edit or a snapshot may have changed them since the last round
         2 this device's batch: the unacknowledged one as it is, or a new one, whose cover (what it carries) is saved
           before it is sent, so a lost answer is made up by sending the same envelope
         3 the request; a refusal or a fallback ends the run with the sealed snapshot exchange
         4 the acknowledgement: only now does the op log position move (in memory) and the batch count as sent
         5 the other devices' batches, each checked before it is used; claims found false are dropped and the round is asked again
         6 the withheld and rollback checks: they throw before anything is saved, so the saved position never passes a
           batch the server holds back
         7 the state is saved, and only then is the op log compacted: entries go once the saved position covers them
         8 a new sealed snapshot or a compaction, then the question whether anything is left.
       run: {kr: the codec, st: the stored state (read again each round), full: keys to push whole, held: R14-07, out: the report}. */
    /** @typedef {{ kr: any, st: any, full: Set<string>, held: { list: any[], nodes: Set<string>, ahead: Record<string, number> }, out: Record<string, any> }} EncRun */
    async function encSync() {
      const st = loadEnc();
      /** @type {Record<string, any>} */
      const out = { mode: "delta", enc: true, rounds: 0, pushed: 0, applied: 0, sent: 0, received: 0 };
      if (st.unsupported && now() - st.unsupported < UNSUPPORTED_MS) return snapshotOnly("unsupported");
      if (!env.enabled()) return snapshotOnly("disabled");
      if (meta.get("deltaSnap", false)) return encSnap(st, "undescribed", { force: true }, out);
      if (!st.epoch) return encSnap(st, "epoch", { force: true }, out);
      /** @type {EncRun} */
      const run = { kr: env.codec, st, full: new Set(st.full || []), held: { list: [], nodes: new Set(), ahead: {} }, out }; // R14-07: batches held for this run (memory only)
      for (let round = 0; round < MAX_ROUNDS; round++) { const end = await encRound(run, round); if (end) return end; }
      return out;
    }
    /** One round of encSync (the steps above) → the run's result when it ends here, null to go on with another round. */
    /** @param {EncRun} run @param {number} round @returns {Promise<any>} */
    async function encRound(run, round) {
      const { kr, full, out } = run;
      const hw0 = now(); // step P5: own operations before now are in the op log read below
      const st = run.st = loadEnc();
      const entries = await oplog.read();
      const gap = logGap(entries, st.opAck); if (gap) return encSnap(st, gap, { force: true }, out);
      const { batch, cover } = await ownBatch(run, entries.filter(e => e.seq > st.opAck), round, hw0);
      const asked = await askRelay(run, batch); if (asked.end) return asked.end;
      const res = asked.res;
      if (batch && n0(res.vector && res.vector[env.node]) >= batch.seq) acknowledged(run, batch, cover); // (the server's vector names its seq: stored)
      if (kr.takeHaves && Array.isArray(res.haves)) await kr.takeHaves(res.haves); // step P5
      if (await takeBatches(run, res)) { st.full = [...full]; saveEnc(st); return null; }
      st.full = [...full]; saveEnc(st); await compactTo(st.opAck);
      // a new sealed snapshot (a compaction, an older client's upload): read it once (writing back only what it lacks)
      if (res.snap && res.snap.etag && res.snap.etag !== st.snapEtag) { await encSnap(st, "snapshot", { force: false, snap: res.snap }, out); run.st = loadEnc(); run.full = new Set(run.st.full); }
      if (res.compact) return encSnap(loadEnc(), "compact", { force: true }, out);
      const left = (await oplog.read()).some(e => e.seq > loadEnc().opAck);
      return !res.more && !left && (!run.full.size || kr.readOnly) && !kr.pendingBatch() ? out : null;
    }
    /** This device's batch of a round and what it covers: a sealed one the server has not acknowledged goes again as it is
        (the same envelope); else a new one of what is unsent, if anything. @param {EncRun} run @param {any[]} pending the
        op-log entries not acknowledged @param {number} round @param {number} hw0 @returns {Promise<{batch: any, cover: any}>} */
    async function ownBatch(run, pending, round, hw0) {
      const { kr, st, full } = run; let own = { batch: kr.pendingBatch(), cover: /** @type {any} */ (null) };
      if (!own.batch && !kr.readOnly) { // (a read-only codec, E2E spaces' viewers and commenters, js/spaces/spaces-e2e.js: pulls only)
        const todo = unsent(run, pending, round, hw0);
        if (todo) own = await sealOwn(run, todo, pending);
      } else if (own.batch) own.cover = st.pend && st.pend.iv === own.batch.iv ? st.pend.cover : null; // (none: a member made read-only while a batch was waiting)
      if (!own.batch && !pending.length && !full.size && kr.have) st.hw = Math.max(n0(st.hw), hw0); // step P5: nothing unsealed
      return own;
    }
    /** What a new batch carries: the records its unacknowledged entries wrote and those to push whole (at most 500; the
        rest stay in full for the next batch), and the settings keys changed since they were acknowledged → {recs, settings,
        hw}, or null when there is nothing to seal. @param {EncRun} run @param {any[]} pending @param {number} round @param {number} hw0 */
    function unsent({ kr, st, full }, pending, round, hw0) {
      const keys = new Set(full); pending.forEach(e => e.ops.forEach(/** @param {any} op */ op => { if (op.coll !== "settings") keys.add(keyOf(op.coll, op.id)); }));
      const /** @type {any[]} */ recs = []; const tombs = meta.get("tombstones", {}) || {};
      const list = [...keys]; list.slice(500).forEach(k => full.add(k)); // the rest go in the next batch
      const drained = list.length <= 500; // step P5: nothing of its own left unsealed
      list.slice(0, 500).forEach(k => { const [coll, id] = split(k); const cj = committed(k); recs.push(cj === undefined ? { coll, id, rec: null, tomb: n0(tombs[id]) } : { coll, id, rec: JSON.parse(cj) }); });
      const settings = changedSettings(st);
      // freshness signals (js/sync/freshness.js): an idle device seals an empty batch now and then, its heartbeat
      if (!(recs.length || Object.keys(settings).length || (round === 0 && typeof kr.beatDue === "function" && kr.beatDue()))) return null;
      return { recs, settings, hw: kr.have ? (drained ? hw0 : n0(st.hw)) : 0 };
    }
    /** Seal a new batch and save what it covers before it is sent: after a lost answer, or a restart, the same envelope
        goes again and its cover is still known. @param {EncRun} run @param {{recs: any[], settings: Record<string, any>, hw: number}} todo @param {any[]} pending */
    async function sealOwn({ kr, st }, { recs, settings, hw }, pending) {
      const batch = await kr.sealBatch(J({ recs, settings }), Object.assign({ node: env.node, vector: st.vector }, hw ? { hw } : {}));
      const cover = Object.assign({ opTo: pending.length ? pending[pending.length - 1].seq : st.opAck, keys: recs.map(x => keyOf(x.coll, x.id)), settings }, hw ? { hw } : {});
      st.pend = { iv: batch.iv, cover }; saveEnc(st);
      return { batch, cover };
    }
    /** The round's request → {res: the relay's answer}, or {end: the run's result} when it refused or asked for the
        snapshot exchange. @param {EncRun} run @param {any} batch @returns {Promise<{res?: any, end?: any}>} */
    async function askRelay(run, batch) {
      const { kr, st, held, out } = run;
      const vec0 = position(st); for (const [n, q] of Object.entries(held.ahead)) if (q > n0(vec0[n])) vec0[n] = q; // R14-07: asked past held batches
      /** @type {any} */
      const body = { v: 1, enc: true, node: env.node, key: myKey(), device: env.device || undefined, epoch: st.epoch, vector: vec0, batch: batch || undefined };
      // step P5 (E2E spaces): this device's signed HAVE through the relay
      if (kr.have) { try { body.have = await kr.have({ vector: st.vector, own: Number(kr.state().bseq) || 0, hw: Number(st.hw) || null }); } catch (e) { body.have = undefined; } }
      let r; try { r = await env.request(body); } catch (e) { return { end: await relayRefused(run, e) }; }
      countRound(out, r, body);
      const res = r.json || {};
      if (res.fallback) return { end: await encSnap(st, res.fallback, { force: true, epoch: res.epoch, snap: res.snap }, out) };
      if (!res.ok) throw NOT_UNDERSTOOD();
      return { res };
    }
    /** The relay refused the request: the snapshot exchange that answers it, or the error when nothing here does.
        @param {EncRun} run @param {any} e @returns {Promise<any>} */
    async function relayRefused({ st, out }, e) {
      const s = e && e.status, code = e && e.body && e.body.code;
      if (s === 404) { st.unsupported = now(); saveEnc(st); return snapshotOnly("unsupported"); }
      if (s === 507 && code === "relay_full") return encSnap(st, "relay_full", { force: true }, out);
      if (s === 409 && code === "seq_conflict") throw { code: "rollback", message: "The sync server holds another batch under this device's next number: it may have been rolled back or replayed. Sync from a device that has your latest data." };
      if (s === 400 || s === 413) return encSnap(st, "refused", { force: true }, out);
      throw e;
    }
    /** This device's batch is stored on the relay: what it covered is acknowledged. @param {EncRun} run @param {any} batch @param {any} cover */
    function acknowledged({ kr, st, full, out }, batch, cover) {
      kr.batchAccepted(batch); out.pushed++;
      if (cover) { st.opAck = Math.max(st.opAck, cover.opTo); cover.keys.forEach(/** @param {string} k */ k => full.delete(k)); Object.entries(cover.settings || {}).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); }); if (cover.hw) st.hw = Math.max(n0(st.hw), cover.hw); }
      st.pend = null;
    }
    /** The other devices' batches of an answer, in order: each one checked (seal, node, seq, chain) before it is used →
        true when a claim was found false, so the relay must be asked again from the authenticated position. Throws
        when the answer shows that the relay holds something back. @param {EncRun} run @param {any} res */
    async function takeBatches(run, res) {
      const { st, held } = run;
      const /** @type {Record<string, number>} */ need = {}; // node → the newest seq an authenticated batch names for it
      const civ = plain(st.claimIv) ? st.claimIv : {}; // (the claims this answer started from: dropClaim makes new objects)
      const list = Array.isArray(res.batches) ? res.batches : [];
      let again = await openBatches(run, res, list, civ, need);
      if (held.list.length && !again) await reofferHeld(run, res, list, need);
      held.ahead = {}; for (const e of held.list) held.ahead[e.node] = Math.max(held.ahead[e.node] || 0, e.seq);
      if (!res.more && !again) again = dropFalseClaims(run, res, civ, need);
      if (!again) checkWithheld(run, res, need);
      return again;
    }
    /** Use an opened batch: its records and settings are merged in, then the codec and the position take its seq, and what
        its sender had applied is noted for the withheld check. @param {EncRun} run @param {any} envB @param {any} o @param {Record<string, number>} need */
    function useBatch({ kr, st, full, out }, envB, o, need) {
      const payload = SJ.or(o.text, null, { maxDepth: 1024 });
      if (plain(payload)) { const got = applyBatch(payload); out.applied += got.applied; got.later.forEach(k => full.add(k)); }
      kr.commitBatch(envB); st.vector[envB.node] = envB.seq; if (st.claim && st.claim[envB.node] !== undefined) dropClaim(st, envB.node);
      Object.entries(plain(o.meta.vector) ? o.meta.vector : {}).forEach(([n, s]) => { if (n !== env.node && n0(s) > (need[n] || 0)) need[n] = Number(s); });
    }
    /** Hold a batch for this run (R14-07), and with it every later one of its node. @param {EncRun} run @param {any} envB */
    const hold = ({ held }, envB) => { held.nodes.add(envB.node); held.list.push(envB); };
    /** Open an answer's batches and use them → true when a chain-point claim did not hold (the rest is asked for again).
        @param {EncRun} run @param {any} res @param {any[]} list @param {Record<string, string>} civ @param {Record<string, number>} need */
    async function openBatches(run, res, list, civ, need) {
      const { kr, st, held, out } = run;
      for (let bi = 0; bi < list.length; bi++) {
        const envB = list[bi];
        if (held.nodes.has(envB.node)) { held.list.push(envB); continue; } // (R14-07: behind a held batch of its node)
        const auth = n0(st.vector[envB.node]), cl = Number((st.claim || {})[envB.node]) || 0;
        const chain = cl > auth && Object.prototype.hasOwnProperty.call(civ, envB.node) ? { seq: cl, iv: civ[envB.node] } : null;
        let o;
        // a claimed node re-anchors on its first batch (R6-03); a chain-point claim only if that batch follows it (R13-05)
        // (later: the rest of this answer, for a codec that walks a chain ahead, E2E R13-06; canDefer: the codec may hold
        // a batch whose chain goes on past this answer, R14-07)
        try { o = await kr.openBatch(envB, auth, chain ? 0 : cl > auth ? cl + 1 : 0, Object.assign({ later: list.slice(bi + 1), canDefer: true, final: !res.more }, chain ? { chain } : {})); }
        catch (/** @type {any} */ e) { if (!(e && e.code === "claim_chain" && chain)) throw e; dropClaim(st, envB.node, out, "claim_chain"); return true; }
        if (o.defer) hold(run, envB); else if (!o.dup) useBatch(run, envB, o, need);
      }
      return false;
    }
    /** Red team R14-07: batches held (a removed member's, whose hash chain to the batch its removal pins goes on past an
        answer: the relay's answer budget, or a server paging on purpose) are offered again with everything held after
        them and this answer; the relay is asked past them (ahead) until the pinned batch comes, and only when it has no
        more is a batch that still does not chain refused (never committed on a partial chain).
        @param {EncRun} run @param {any} res @param {any[]} list @param {Record<string, number>} need */
    async function reofferHeld(run, res, list, need) {
      const { kr, st, held } = run, pend = held.list.splice(0); held.nodes.clear();
      for (let i = 0; i < pend.length; i++) {
        const envB = pend[i];
        if (held.nodes.has(envB.node)) { held.list.push(envB); continue; }
        const o = await kr.openBatch(envB, n0(st.vector[envB.node]), 0, { later: pend.slice(i + 1).concat(list), canDefer: true, final: !res.more });
        if (o.defer) hold(run, envB); else if (!o.dup) useBatch(run, envB, o, need);
      }
    }
    /** Once the relay has no more: drop the chain-point claims its answer does not bear out → true when one was dropped.
        @param {EncRun} run @param {any} res @param {Record<string, string>} civ @param {Record<string, number>} need */
    function dropFalseClaims({ st, out }, res, civ, need) {
      let again = false; const claimed = /** @param {string} n */ n => Number((st.claim || {})[n]) || 0;
      // R13-05: a chain-point claim past what the relay holds for that node (its HAVE) is dropped: fetch from the
      // authenticated position instead (never skip a node's batches on another member's word)
      // (a server that names no HAVE gets no claim used at all)
      for (const n of Object.keys(civ)) if (!plain(res.have) || claimed(n) > n0(res.have[n])) { dropClaim(st, n, out, "claim_have"); again = true; }
      // red team R14-10: a claim past every position an authenticated batch names for that node, while those batches show
      // the node has batches this device has not authenticated, is not corroborated (one member's word, and a server
      // that inflates its HAVE to match): dropped, so the node is fetched from what this device authenticated and the
      // withheld check below runs against that (a claim never lifts it past what authenticated batches report)
      if (!again) for (const n of Object.keys(civ)) { const c = claimed(n), s = need[n] || 0; if (s > n0(st.vector[n]) && c > s) { dropClaim(st, n, out, "claim_uncorroborated"); again = true; } }
      return again;
    }
    /** Does the relay hold something back? Throws, before anything of the answer is saved. @param {EncRun} run @param {any} res @param {Record<string, number>} need */
    function checkWithheld({ kr, st }, res, need) {
      // a batch of another device that the server withholds: a later batch (of anyone) says its sender had applied it
      if (!res.more) for (const [n, s] of Object.entries(need)) if (Math.max(n0(st.vector[n]), Number((st.claim || {})[n]) || 0) < s) throw { code: "withheld", node: n, message: "The sync server is holding back changes another device has already seen, so this sync stopped. Sync again later; if it keeps happening, the server is dropping data." };
      // this device's own batches the server no longer names: dropped
      if (n0(res.vector && res.vector[env.node]) < (Number(kr.state().bseq) || 0)) throw { code: "rollback", message: "The sync server no longer has changes this device sent: it may have been rolled back. Sync from a device that has your latest data." };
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
        st.epoch = d.epoch; st.vector = Object.assign({}, d.vector); if (n0(st.vector[env.node]) < seq) st.vector[env.node] = seq;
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

    /* One plain run, a round per request. A round reads the state and the op log again, notes the records it is about to send
       (st.inflight, saved before the request: after a lost answer they are fetched whole and merged), asks, applies the
       answer, saves the new position, and only then compacts the op log behind it.
       run: {full: keys to push whole, want: keys to fetch whole, more: the server has more, out: the report}. */
    /** @typedef {{ full: Set<string>, want: Set<string>, more: boolean, out: Record<string, any> }} PlainRun */
    async function sync() {
      if (env.codec && env.codec.on) return encSync(); // end-to-end encryption: sealed batches through the relay
      const st = load();
      if (st.unsupported && now() - st.unsupported < UNSUPPORTED_MS) return snapshotRun(st, "unsupported");
      if (!env.enabled()) return snapshotRun(st, "disabled");
      if (meta.get("deltaSnap", false)) return snapshotRun(st, "undescribed");
      if (!st.epoch) return snapshotRun(st, "epoch");
      // entries the server has not acknowledged were dropped from the log (bounded): only a snapshot carries them
      const gap = logGap(await oplog.read(), acked(st)); if (gap) return snapshotRun(st, gap);
      // want: records a push carried whose answer was lost: the server may have merged them otherwise (its "merged" list is
      // gone with the answer), so they are fetched whole and merged in the next round
      // and records the last answer could not rebuild here (st.want: kept with the vector that passed them)
      /** @type {PlainRun} */
      const run = { full: new Set(st.full || []), want: new Set([...(st.inflight || []), ...(st.want || [])]), more: false, out: { mode: "delta", rounds: 0, pushed: 0, applied: 0, settings: 0, sent: 0, received: 0 } };
      for (let round = 0; round < MAX_ROUNDS; round++) { const end = await plainRound(run, round); if (end) return end; }
      return run.out;
    }
    /** One round of sync → the run's result when it ends here, null to go on with another round. */
    /** @param {PlainRun} run @param {number} round @returns {Promise<any>} */
    async function plainRound(run, round) {
      const { full, out } = run, st = load(), a = acked(st);
      const pending = (await oplog.read()).filter(e => e.seq > a);
      if (!pending.every(okEntry)) return snapshotRun(st, "format", out);
      if (pending.length && pending[0].seq !== a + 1) return snapshotRun(st, "oplogTrunc", out);
      const push = nextPush(st, pending, full);
      const quiet = !push.entries.length && !push.full.length && !Object.keys(push.settings).length && !run.want.size;
      if (quiet && round > 0 && !run.more) return out;
      const body = pushBody(st, push, run.want);
      st.inflight = [...new Set(push.entries.flatMap(e => e.ops.map(/** @param {any} op */ op => keyOf(op.coll, op.id))).concat(push.full.map(w => keyOf(w.coll, w.id))))]; save(st);
      let r; try { r = await env.request(body); } catch (e) { return pushRefused(st, e, out); }
      countRound(out, r, body);
      const res = r.json || {};
      if (res.fallback) return snapshotRun(st, res.fallback, out);
      if (res.need) { res.need.forEach(/** @param {any} n */ n => full.add(keyOf(n.coll, n.id))); return null; }
      if (!res.ok) throw NOT_UNDERSTOOD();
      const saved = takeAnswer(run, res, push);
      await compactTo(acked(saved));
      const left = (await oplog.read()).some(e => e.seq > acked(saved));
      return !left && !full.size && !run.want.size && !run.more && res.digest ? compareDigests(saved, res, out) : null;
    }
    /** What a round pushes: the next op-log entries (without their settings ops), the records that must go whole, and the
        changed settings keys. @param {any} st @param {any[]} pending @param {Set<string>} full */
    function nextPush(st, pending, full) {
      const entries = pending.slice(0, CHUNK).map(e => ({ id: e.id, at: e.at, node: e.node, seq: e.seq, ops: e.ops.filter(/** @param {any} o */ o => o.coll !== "settings") }));
      return { entries, full: wholeRecords(entries, full), settings: changedSettings(st) };
    }
    /** The request of a round. @param {any} st @param {{entries: any[], full: any[], settings: Record<string, any>}} push @param {Set<string>} want */
    function pushBody(st, push, want) {
      // ack: the vector of this device's last clean round (everything applied, nothing left to fetch or push back): the
      // server collects tombstones only behind every known device's ack, never behind an answer this device lost. A device
      // that also syncs on another channel (env.holdAck(): direct sync, sync.js) acknowledges nothing: peers the server
      // does not know may still hold those tombstones and would bring them back (the group watermark is step P5)
      return { v: 1, node: env.node, key: myKey(), device: env.device || undefined, epoch: st.epoch, vector: st.vector, ack: env.holdAck && env.holdAck() ? {} : st.safe || {}, entries: push.entries, full: push.full, settings: push.settings, want: [...want].map(k => { const [coll, id] = split(k); return { coll, id }; }), digest: true };
    }
    /** The server refused the request: the snapshot exchange that answers it, or the error when nothing here does.
        @param {any} st @param {any} e @param {Record<string, any>} out */
    function pushRefused(st, e, out) {
      const s = e && e.status;
      if (s === 404) { st.unsupported = now(); save(st); return snapshotRun(st, "unsupported", out); }
      if (s === 400 || s === 413 || s === 409) return snapshotRun(st, s === 409 ? "encrypted" : "refused", out);
      throw e;
    }
    /** Take an answer in: what the push carried is acknowledged, the entries are applied, and the position after them is
        saved in one write with what is still to push and to fetch → the state saved (read again after the apply, which may
        have changed it). @param {PlainRun} run @param {any} res @param {{full: any[], settings: Record<string, any>}} push */
    function takeAnswer(run, res, push) {
      const { full, out } = run;
      out.pushed += res.applied || 0;
      push.full.forEach(w => full.delete(keyOf(w.coll, w.id)));
      const got = applyAnswer(res, push.settings);
      out.applied += got.applied; out.settings += got.settings;
      got.later.forEach(k => full.add(k)); got.hidden.forEach(k => full.delete(k)); run.want = got.unresolved; run.more = !!res.more;
      const st = load(); st.epoch = res.epoch; st.vector = Object.assign({}, res.vector);
      if (!got.unresolved.size && !got.later.size && !full.size && !res.more) st.safe = Object.assign({}, res.vector);
      settingsAcknowledged(st, res, push.settings);
      st.full = [...full]; st.want = [...run.want]; st.inflight = []; save(st);
      return st;
    }
    /** Note the settings the server now holds as this device does: pushed and not merged otherwise, merged, or taken from
        an entry. @param {any} st @param {any} res @param {Record<string, any>} settings the keys pushed */
    function settingsAcknowledged(st, res, settings) {
      Object.keys(settings).forEach(k => { if (!res.mergedSettings || !res.mergedSettings[k]) st.set[k] = D.settingsSig(settings[k]); });
      Object.entries(res.mergedSettings || {}).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); });
      Object.entries((res.entries || []).reduce(/** @param {any} o @param {any} e */ (o, e) => Object.assign(o, e.st || {}), {})).forEach(([k, p]) => { const sn2 = (env.settings() || {})[k]; if (J(sn2) === J(p.v)) st.set[k] = D.settingsSig(p); });
    }
    /** Nothing left: compare digests (divergence means a snapshot exchange) → the run's result. @param {any} st @param {any} res @param {Record<string, any>} out */
    async function compareDigests(st, res, out) {
      const ld = localDigest(); out.snapshotBytes = ld.bytes;
      if (ld.digest !== res.digest) { if (env.onDivergence) { try { await env.onDivergence(); } catch (e) { /* tests only */ } } return snapshotRun(st, "digest", out); }
      out.digest = ld.digest; return out;
    }
    /* The pieces another channel builds its batches from (js/spaces/peer-sync.js, CONTRACT.md "Peer sync"): the encrypted relay's
       whole-record batch merge (applyBatch: the snapshot merge per record, planApply's rule for settings), the settings as a
       snapshot carries them, and the store seen through keep. Nothing here talks to a server. */
    const kit = { applyBatch, settingsNow, localDigest, committed, keyOf, split, store, meta };
    return { sync, localDigest, state: load, kit };
  }
  Object.assign(STATE, { create, CHUNK });
  if (typeof module === "object" && module) module.exports = STATE;
})();
