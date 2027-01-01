/* Trellis direct sync between one user's devices (docs/P2P-MULTIUSER-PLAN.md 1.3–1.4, steps P2/P3; CONTRACT.md "Peer sync").
 * A classic script and a CommonJS module (app/test/p2p-converge.test.js). Off by default: nothing loads it at start-up and
 * nothing calls it unless the Labs flag (device meta p2p.on) is on and a group exists (js/spaces/p2p.js loads it, js/spaces/p2p-app.js runs it).
 *
 * Every device is its own relay. It seals its changes into signed v4 batches (js/sync/sync.js Keyring channel("p2p:<gid>"):
 * whole records from the committed store, purges as {rec: null, tomb}, changed settings keys, at most 500 records), keeps
 * them in its batch store next to the batches of every other roster node it has received, and forwards them verbatim:
 * a forwarding peer cannot alter or forge them (origin signature + roster node binding, checked before a batch is stored).
 *
 * A session (connect(link, opts)) runs lib/peer-proto.js over any link: the handshake, then
 *   HELLO (with a signed HAVE: what this device has applied) → roster ops when the heads differ → BATCH for every stored
 *   batch the peer's HAVE lacks (any node, in seq order per node) → HAVE again; each side answers a HAVE with what the
 *   other still lacks, and a new HAVE only when its own changed, so a session goes quiet once both hold the same.
 * The receiver opens batches in seq order per node (Keyring open: replay / gap / fork / tamper / epoch checks), merges each
 * with the encrypted relay's applyBatch (js/sync/sync-delta.js kit: the snapshot merge per record, unchanged) and republishes in
 * its next own batch what its merge holds that the sender lacks (later). Delivery order across nodes does not matter.
 *   - Withheld: a batch's sealed vector naming X:s this device lacks is remembered (need); after a peer's HAVE, a node it
 *     claims to hold but did not send is asked for by snapshot (SNAPW); status().withheld lists what no peer supplied yet.
 *   - Truncation: a peer whose store no longer has a needed batch answers SNAPW with SNAP, a snapshot sealed under the
 *     group key with its sealed coverage vector, signed by its producer (lib/peer-proto.js sealSnap); coverage is taken
 *     only from that sealed vector, never from the peer's word (red team R6-03).
 *   - Store compaction: a batch goes once the signed HAVE of every active roster device (not stale) covers it; caps of
 *     2,000 batches per node and 50 MB in all (the oldest go first; a peer that needed them gets SNAP).
 *   - Per session: 50 MB, 2,000 batches, a merge budget of 300k records (yielding between batches), and 5 failed
 *     verifications end the session and quarantine the peer's key for an hour.
 *   - Own op log: entries past this channel's cursor (state.sealed) are sealed; a gap in their sequence numbers (the log's
 *     bound dropped some) or a write the log could not describe (device meta deltaSnapGen moved) republishes every record.
 *     cursor() is this channel's position for the op log's channel cursors (js/sync/crdt.js hold, js/sync/sync.js syncChannels).
 *
 * State: device meta "p2pSync" {[ch]: {sealed, vector, set, full, ctr, gen, need, peers: {kid: {have, seen}}}}; the
 * channel's Keyring state is the caller's (js/spaces/p2p-app.js keeps it in device meta "p2pRing"); the batch store is memory, or
 * memory written through to storage (memoryBatches({onPut, onDel}) + load(list): step P4's IndexedDB "trellis-peer").
 * Step P4: conn.sync() makes a quiet session carry this device's later batches (and the roster ops made since the session
 * began); env.onRoster(addedIds) runs (awaited) when ROSTER brought new ops, before any later batch is opened, so the app
 * can take new key wraps (a rotation) and persist the ops.
 * Step P6: SIG {to, blob} (a sealed signalling message of lib/p2p-rdv.js) goes to env.onSig(msg, fromKid); conn.sig(to, blob)
 * sends one.
 *
 *   TrellisPeerSync.create({ch, gid, store, oplog, meta, node, identity {kid, signPub, dhPub, sign}, ring (Keyring),
 *     key(epoch) → CryptoKey, roster (lib/roster.js instance), buildSnapshot() → snapshot, mergeSnapshot(snap),
 *     applyRemote(ops), settings(), skip(), now?, keep?, onApplied?(keys), onRoster?(addedIds), onSig?(msg, fromKid), batches?, crypto?, staleDays?, clock?})
 *     → {produce(), connect(end, {role, mode, psk?, bind? (step P7a), sasLimiter?, hooks?}) → conn, markFull(keys), cursor(), status(),
 *        digest(), compactStore(), rosterState(), batches}
 *   opts.hooks (tests only): order(list) → the batches to send (shuffle, duplicate, forge), withhold(node), noSnap, haves(list) (the HAVEs forwarded),
 *   holdRoster(peerKid) (roster changes not pushed to that peer yet: p2p.smoke.js P2P-02),
 *   onFail(error), onSnapAsk(info)
 *   conn: {started, done: Promise<result>, session, close(code), confirmSas(ok), sync(), sig(to, blob)}; result {ok, code?, peer, sent, got, applied, snap, failures, withheld: {node: seq} still lacking}
 *   TrellisPeerSync.memoryBatches({perNode?, bytes?, onPut?(env), onDel?(node, seq)}) → the batch store {put, get, has, del,
 *     load(list), nodes, seqs, max, size, bytes} */
"use strict";
const TrellisPeerSync = (() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const P = (typeof TrellisPeerProto === "object" && TrellisPeerProto) || require("../../lib/peer-proto.js");
  const DS = (typeof TrellisDeltaSync === "object" && TrellisDeltaSync) || require("../sync/sync-delta.js");
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../../lib/sync-delta.js");
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js");
  const GM = (typeof TrellisGcMark === "object" && TrellisGcMark) || require("../../lib/gc-mark.js");
  const COLLS = ["tasks", "projects", "pages"];
  const MAX_RECS = 500, MAX_MINE = 2000, MAX_LOW_HAVES = 32, MAX_PER_NODE = 2000, MAX_BYTES = 50 * 1048576, MERGE_ITEMS = 300000, QUARANTINE_MS = 3600000, DAY = 86400000;
  const J = v => JSON.stringify(v === undefined ? null : v);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const isFn = f => f instanceof Function;
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
  /** Whether an op-log entry has a positive integer seq and a list of known ops (settings ops must be "keys"). */
  const okEntry = e => plain(e) && Number.isInteger(e.seq) && e.seq > 0 && Array.isArray(e.ops) && e.ops.every(o => plain(o) && (o.coll === "settings" ? o.kind === "keys" : KINDS[o.kind]));
  const ownKey = (o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const num = (o, k) => (ownKey(o, k) ? Number(o[k]) || 0 : 0);

  /** The batch store: envelopes by [node, seq], capped per node and in bytes (oldest first). */
  function memoryBatches(o = {}) {
    const perNode = o.perNode || MAX_PER_NODE, maxBytes = o.bytes || MAX_BYTES;
    /** @type {Map<string, Map<number, any>>} */ const m = new Map(); let bytes = 0, size = 0, loading = false;
    const len = env => (env && typeof env.data === "string" ? env.data.length : 0) + 300;
    const api = {
      get: (n, s) => (m.has(n) ? m.get(n).get(s) || null : null),
      has: (n, s) => !!(m.has(n) && m.get(n).has(s)),
      del(n, s) { const x = m.get(n); if (!x || !x.has(s)) return; bytes -= len(x.get(s)); size--; x.delete(s); if (!x.size) m.delete(n); if (!loading && o.onDel) o.onDel(n, s); },
      put(env) {
        if (api.has(env.node, env.seq)) return false;
        if (!loading && o.onPut) o.onPut(env);
        if (!m.has(env.node)) m.set(env.node, new Map());
        m.get(env.node).set(env.seq, env); bytes += len(env); size++;
        const x = m.get(env.node); while (x.size > perNode) api.del(env.node, Math.min(...x.keys()));
        while (bytes > maxBytes && size > 1) { let big = null; m.forEach((v, k) => { if (!big || v.size > m.get(big).size) big = k; }); api.del(big, Math.min(...m.get(big).keys())); }
        return api.has(env.node, env.seq);
      },
      /** Fill the store from persisted envelopes (step P4: the IndexedDB "peer" database), without calling onPut / onDel. */
      load(list) { loading = true; try { (Array.isArray(list) ? list : []).forEach(e => { if (plain(e) && typeof e.node === "string" && Number.isSafeInteger(e.seq)) api.put(e); }); } finally { loading = false; } },
      nodes: () => [...m.keys()].sort(),
      seqs: n => (m.has(n) ? [...m.get(n).keys()].sort((a, b) => a - b) : []),
      max: n => (m.has(n) && m.get(n).size ? Math.max(...m.get(n).keys()) : 0),
      get size() { return size; }, get bytes() { return bytes; },
    };
    return api;
  }

  /** Make the peer-sync engine for one group channel (env: ch, gid, node, identity, crypto, batch store, roster, store
   * / meta access, now …): seals local changes into signed batches, stores and forwards every roster node's batches,
   * and runs sessions with connected peers. Returns {produce, connect, compactStore, status, batches, snapshot,
   * markFull, …}. */
  function create(env) {
    const ch = env.ch, gid = env.gid, node = env.node, me = env.identity, crypto = env.crypto || null;
    const now = () => (env.now ? env.now() : Date.now());
    const store = env.batches || memoryBatches();
    const staleMs = (env.staleDays || 90) * DAY;
    const changed = new Set(); // record keys the current apply wrote (for onApplied)
    const applyRemote = ops => {
      env.applyRemote(ops);
      (ops || []).forEach(op => { if (op && COLLS.includes(op.coll) && op.rec && op.rec.id != null) changed.add(op.coll + "/" + op.rec.id); });
    };
    const engine = DS.create({ store: env.store, oplog: env.oplog, meta: env.meta, node, key: ch, now, settings: env.settings, skip: env.skip || (() => []), applyRemote, keep: env.keep, enabled: () => true, request: () => { throw { code: "no_server" }; } });
    const kit = engine.kit;
    const ring = () => env.ring.channel(ch);
    const all = () => env.meta.get("p2pSync", {}) || {};
    const load = () => { const s = all()[ch]; return Object.assign({ sealed: 0, vector: {}, set: {}, full: [], ctr: 0, gen: 0, need: {}, peers: {}, claims: {}, hw: null, hwAt: {}, low: {}, mine: [], join: null }, plain(s) ? JSON.parse(JSON.stringify(s)) : {}); };
    let st = load();
    const save = () => { const a = Object.assign({}, all()); a[ch] = st; env.meta.set("p2pSync", a); };
    const vec = n => num(st.vector, n);
    /** @type {Map<string, number>} */ const quarantine = new Map();
    let rosterSt = null;
    const roster = async () => rosterSt || (rosterSt = await env.roster.build());
    /** A short digest of the roster heads (FNV-1a, two lanes): only compared for equality, to know when to send ROSTER. */
    const rosterHead = () => { const t = env.roster.heads().join(","); let a = 0x811c9dc5, b = 0x01000193 ^ t.length; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; } return env.roster.size + ":" + a.toString(16) + b.toString(16); };
    const flushApplied = () => { if (!changed.size) return; const keys = [...changed]; changed.clear(); if (env.onApplied) { try { env.onApplied(keys); } catch (e) { /* the other channel's bookkeeping */ } } };

    /* ---------- producing this device's batch ---------- */
    let producing = null;
    /** Seal this device's next batch (if anything changed since the cursor) into the store. → the envelope or null. */
    function produce() { return producing || (producing = produceNow().finally(() => { producing = null; })); }
    async function produceNow() {
      const hw0 = now(); // step P5: every operation of this device before this moment is in the op log read below
      st = load(); const chn = ring();
      if (plain(st.stale)) return null; // step P5: a device back from being stale seals nothing until it took a snapshot
      // red team R16-09: a device that joins with a library of its own (synced elsewhere before) does not publish it as it is
      // (its copies may hold items the group removed and collected without it): it asks for a snapshot first (joinFilter),
      // and what it holds that the snapshot lacks goes out then
      if (st.join == null) {
        st.join = !Object.keys(st.vector).length && !st.sealed && !Object.keys(st.peers || {}).length && COLLS.some(c => (kit.store.committedIds(c) || []).length > 0);
        if (st.join) { st.sealed = Math.max(0, Number(env.meta.get("oplogSeq", 0)) || 0); st.gen = Number(env.meta.get("deltaSnapGen", 0)) || 0; st.full = []; }
        save();
      }
      const pend0 = chn.pending(); // sealed but not stored (an interrupted run): store it as it is
      if (pend0 && !store.has(pend0.node, pend0.seq)) { store.put(pend0); chn.accepted(pend0); st.vector[node] = pend0.seq; save(); }
      const entries = (await env.oplog.read()).filter(e => plain(e) && !e.ws);
      const full = new Set(st.full || []);
      const top = Math.max(0, Number(env.meta.get("oplogSeq", 0)) || 0), gen = Number(env.meta.get("deltaSnapGen", 0)) || 0;
      const pending = entries.filter(e => e.seq > st.sealed);
      const trunc = !entries.every(okEntry) || (pending.length && pending[0].seq !== st.sealed + 1) || (!pending.length && top > st.sealed);
      if (trunc || gen !== st.gen) { // republish everything this device holds (the channel's fallback)
        COLLS.forEach(c => (kit.store.committedIds(c) || []).forEach(id => full.add(kit.keyOf(c, id))));
        st.gen = gen;
      }
      const opTo = trunc ? top : pending.length ? pending[pending.length - 1].seq : st.sealed;
      if (!trunc) pending.forEach(e => e.ops.forEach(op => { if (op.coll !== "settings" && COLLS.includes(op.coll)) full.add(kit.keyOf(op.coll, op.id)); }));
      const list = [...full]; const take = list.slice(0, MAX_RECS);
      const tombs = env.meta.get("tombstones", {}) || {}; const recs = [];
      take.forEach(k => { const [coll, id] = kit.split(k); const cj = kit.committed(k); recs.push(cj === undefined ? { coll, id, rec: null, tomb: Number(ownKey(tombs, id) ? tombs[id] : 0) || 0 } : { coll, id, rec: JSON.parse(cj) }); });
      const sn = kit.settingsNow(); const settings = {};
      SM.SYNC_KEYS.forEach(k => { if (sn.settings[k] === undefined) return; const p = D.settingsPart(sn, k); if (st.set[k] !== D.settingsSig(p)) settings[k] = p; });
      let out = null;
      const drained = take.length === list.length; // step P5: nothing of this device's own left unsealed after this batch
      if (recs.length || Object.keys(settings).length) {
        out = await chn.seal(J({ recs, settings }), Object.assign({ node, vector: Object.assign({}, st.vector), at: now() }, drained ? { hw: hw0 } : typeof st.hw === "number" ? { hw: st.hw } : {}), me);
        store.put(out); chn.accepted(out); st.vector[node] = out.seq;
        take.forEach(k => full.delete(k));
        Object.entries(settings).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); });
        noteMine(out.seq, take);
      }
      if (drained) { st.hw = Math.max(Number(st.hw) || 0, hw0); floor(st.hw); }
      st.full = [...full]; st.sealed = Math.max(st.sealed, opTo); save();
      await compactLog();
      return out;
    }
    /** Red team R16-06: this device's clock never stamps below a coverage it stated (hw), even once its wall clock is set
        back: the HLC clock (env.clock, else the page's js/sync/crdt.js one) is raised to it, and device meta "hlcFloor" keeps it
        for the next start (lib/hlc.js create floor). */
    function floor(hw) {
      if (!Number.isSafeInteger(hw) || hw <= 0) return;
      const clk = env.clock || (typeof TrellisCrdt === "object" && TrellisCrdt ? TrellisCrdt.clock : null);
      const h = hw.toString(36).padStart(9, "0") + "0000" + node;
      if (clk && isFn(clk.recv)) clk.recv(h, hw);
      if (String(env.meta.get("hlcFloor", "") || "") < h) env.meta.set("hlcFloor", h);
    }
    floor(Number(st.hw));
    /** Step P5: the records each of this device's batches carried, until every peer holds it (a device back from being stale
        keeps its own copy of these when it takes a snapshot); past MAX_MINE keys it stops keeping them (mineLost: then it
        keeps its own copy of everything, merging, as before P5). */
    function noteMine(seq, keys) {
      const mine = Array.isArray(st.mine) ? st.mine : []; mine.push([seq, keys.slice()]);
      let n = 0; for (const e of mine) n += e[1].length;
      while (n > MAX_MINE && mine.length) { n -= mine.shift()[1].length; st.mineLost = true; }
      st.mine = mine;
    }
    /** Red team R16-03: the records each other node's batch carried (st.seen {node: [[seq, keys]]}, MAX_MINE keys in all, the
        oldest first out; st.seenFloor[node]: the highest seq whose keys are not known, trimmed or reached by a snapshot), so
        a device back from being stale keeps its own copy of what its partners changed past the snapshot's vector. */
    function noteSeen(n, seq, keys) {
      const sn = plain(st.seen) ? st.seen : {}; const fl = plain(st.seenFloor) ? st.seenFloor : {};
      (sn[n] = Array.isArray(sn[n]) ? sn[n] : []).push([seq, keys.slice(0, MAX_RECS)]);
      let tot = 0; Object.values(sn).forEach(l => l.forEach(e => { tot += e[1].length; }));
      while (tot > MAX_MINE) { let o = null; Object.keys(sn).forEach(k => { if (sn[k].length && (!o || sn[k][0][0] < sn[o][0][0])) o = k; }); if (!o) break; const e = sn[o].shift(); tot -= e[1].length; fl[o] = Math.max(num(fl, o), e[0]); if (!sn[o].length) delete sn[o]; }
      st.seen = sn; st.seenFloor = fl;
    }
    /** Compact the op log up to this channel's cursor (js/sync/crdt.js keeps what other channels still need). */
    async function compactLog() {
      const es = await env.oplog.read(); let mark = "";
      es.forEach(e => { if (plain(e) && !e.ws && Number(e.seq) <= st.sealed && e.id > mark) mark = e.id; });
      if (mark) await env.oplog.compact(mark);
    }

    /* ---------- receiving ---------- */
    async function myHave() {
      const w = await mark(); st = load(); st.ctr = (Number(st.ctr) || 0) + 1; save();
      const lg = legacyAt();
      return P.signHave(Object.assign({ devId: me.kid, node, vector: Object.assign({}, st.vector), low: Object.assign({}, st.low), at: now(), ctr: st.ctr, ch }, // (ch: red team R16 info, bound to this group)
        w.local && w.gcMax ? { gc: w.gcMax, cnt: Number(st.gcCnt) || w.counted.length } : {}, lg !== null ? { legacyAt: lg } : {}), me);
    }

    /* ---------- step P5: the tombstone watermark (lib/gc-mark.js; docs/P2P-MULTIUSER-PLAN.md 1.6) ---------- */
    const legacyAt = () => { const v = env.legacyAt ? Number(env.legacyAt()) : NaN; return Number.isSafeInteger(v) && v > 0 ? v : null; };
    /** Members and their nodes from the verified roster. */
    function members(R) { const out = []; for (const [kid, m] of R.members) out.push({ kid, status: m.status, nodes: [...m.nodes], addedAt: m.addedAt, cut: cutsOf(R, m) }); return out; }
    /** A removed member's cutoffs {node: seq} (R16-05: lib/gc-mark.js clamps positions to them). */
    const cutsOf = (R, m) => (m.status === "removed" ? Object.fromEntries([...m.nodes].map(n => [n, R.cutoffFor(n)])) : null);
    const peerMap = () => { const m = new Map(); Object.entries(plain(st.peers) ? st.peers : {}).forEach(([k, p]) => { if (plain(p)) m.set(k, p); }); return m; };
    /** This device's coverage (raised, never lowered: st.low) and the group watermark it may collect below. local: this
        device collects in its merges (env.gc() true: js/spaces/p2p-app.js, when no other channel bridges the library elsewhere);
        else it only uses the watermark to not send back a copy that differs in collectable tombstones alone. */
    async function mark() {
      const R = await roster(); st = load();
      const nodes = new Map(); for (const [kid, m] of R.members) if (m.status === "active") m.nodes.forEach(n => nodes.set(n, kid));
      const haves = new Map(); peerMap().forEach((p, k) => { if (p.have) haves.set(k, p.have); });
      const low = GM.raise(st.low, GM.coverage({ nodes, own: node, ownHw: st.hw, vector: st.vector, hwAt: st.hwAt, haves, now: now() }));
      const hist = GM.record(st.hist, vec(node), low);
      if (J(low) !== J(st.low) || J(hist) !== J(st.hist)) { st.low = low; st.hist = hist; save(); }
      const w = GM.watermark({ members: members(R), me: me.kid, myNode: node, myVector: st.vector, myHist: hist, myLegacyAt: legacyAt(), peers: peerMap(), now: now(), staleMs });
      lastMark = Object.assign(w, { local: !!(env.gc && env.gc()) });
      /* Red team R16-03: a HAVE states the highest watermark this device ever collected under (st.gcMax, the active nodes'),
         not only the current one: once two parts of a group that each collected without the other meet again, each one's
         current watermark counts the other again, yet what it collected stays collected, so every device of the other part
         (not only the first to meet it) finds itself stale and takes a snapshot first. */
      if (lastMark.local && w.below.size) { const g = GM.raise(st.gcMax, GM.toObj(w.below)); if (J(g) !== J(st.gcMax)) { st.gcMax = g; st.gcCnt = w.counted.length; save(); } }
      const gm = {}; Object.entries(plain(st.gcMax) ? st.gcMax : {}).forEach(([n, v]) => { if (nodes.has(n)) gm[n] = v; });
      lastMark.gcMax = Object.keys(gm).length ? gm : null;
      return lastMark;
    }
    let lastMark = null;
    let gcView = null; // the last watermark computed (a {gc, view} for kit.applyBatch)
    async function gcOpts() { const w = await mark(); const g = w.below.size ? { below: w.below } : null; gcView = { gc: w.local ? g : null, view: g }; return gcView; }
    /** Collect, in the records here, the tombstones under the watermark (when this device collects and it moved): written as
        a remote apply, so nothing is logged or republished; the other devices collect the same ones by the same rule. */
    async function sweep() {
      const g = await gcOpts(); if (!g.gc) return 0;
      const sig = J(GM.toObj(g.gc.below)); if (sig === sweptAt) return 0;
      const ops = [];
      COLLS.forEach(c => (kit.store.committedIds(c) || []).forEach(id => {
        const cj = kit.committed(kit.keyOf(c, id)); if (cj === undefined || cj.indexOf("\"~") < 0) return;
        const r = JSON.parse(cj); const r2 = SM.gcRecord(r, g.gc); if (r2 !== r) ops.push({ coll: c, rec: r2 });
      }));
      if (ops.length) env.applyRemote(ops);
      sweptAt = sig; return ops.length;
    }
    let sweptAt = "";
    /** Open every stored batch that follows what this device has applied, node by node. → {applied, failures: [code]} */
    async function applyReady(conn) {
      const R = await roster(); const out = { applied: 0, failures: [] }; let more = true;
      await gcOpts(); // step P5: the watermark the merges below collect under
      while (more) {
        more = false;
        for (const n of store.nodes()) {
          if (n === node) continue;
          let s = vec(n) + 1; let env4 = store.get(n, s);
          // red team R13-05: a snapshot's claim on this node (a chain point {seq, iv}) is used only when the batch after it
          // is here and follows its IV; the authenticated position goes first (never skipped)
          let cl = !env4 && plain(st.claims) && ownKey(st.claims, n) && plain(st.claims[n]) ? st.claims[n] : null;
          if (cl) { if (cl.seq < s) { delete st.claims[n]; save(); cl = null; } else { s = cl.seq + 1; env4 = store.get(n, s); if (!env4) cl = null; } }
          while (env4) {
            let o;
            try { o = await ring().open(env4, Object.assign({ roster: R }, cl ? { chain: cl } : {})); }
            catch (e) {
              if (e && e.code === "replay") { st.vector[n] = Math.max(vec(n), s); save(); s++; env4 = store.get(n, s); continue; } // applied already (a SNAP anchored it)
              if (e && e.code === "claim_chain") { st = load(); delete st.claims[n]; save(); break; } // a false claim: dropped, not the forwarder's fault
              if (e && (e.code === "needs_key" || e.code === "cutoff_chain")) break; // a rotation this device has not taken yet, or a removed device's chain not checkable here: kept, not the forwarder's fault
              store.del(n, s); out.failures.push((e && e.code) || "error"); break;
            }
            if (cl) { st = load(); delete st.claims[n]; save(); cl = null; }
            if (!o.dup) {
              const payload = SJ.or(o.text, null, { maxDepth: 1024 });
              if (conn) { conn.items += Array.isArray(payload && payload.recs) ? payload.recs.length : 0; if (conn.items > MERGE_ITEMS) throw { code: "merge_budget", message: "This sync session merged as much as one session may." }; }
              const full = new Set(load().full || []);
              if (plain(payload)) { const got = applyPayload(payload); out.applied += got.applied; got.later.forEach(k => full.add(k)); }
              ring().commit(env4);
              st = load(); st.full = [...full]; st.vector[n] = s;
              noteSeen(n, s, plain(payload) && Array.isArray(payload.recs) ? payload.recs.filter(x => plain(x) && COLLS.includes(x.coll) && typeof x.id === "string").map(x => kit.keyOf(x.coll, x.id)) : []);
              if (Number.isSafeInteger(o.meta.hw) && o.meta.hw >= 0) st.hwAt[n] = { seq: s, hw: o.meta.hw }; // step P5: the origin's own coverage
              Object.entries(plain(o.meta.vector) ? o.meta.vector : {}).forEach(([x, v]) => { if (x !== node && v > num(st.need, x)) st.need[x] = v; });
              save(); flushApplied();
            } else { st.vector[n] = Math.max(vec(n), s); save(); }
            more = true; s++; env4 = store.get(n, s);
            await null; // R5-02: yield between batches
          }
        }
      }
      return out;
    }
    /** kit.applyBatch, plus the purges of records this device does not hold: their tombstones are kept (device meta
        "tombstones", as the storage backend keeps every delete's) so a copy arriving later on any channel is removed too;
        and a record a tombstone here removed goes back out as that tombstone (its sender still holds the record). */
    function applyPayload(payload) {
      const recs = Array.isArray(payload.recs) ? payload.recs : [];
      const tombs = Object.assign({}, env.meta.get("tombstones", {}) || {}); let nt = false;
      recs.forEach(x => { if (plain(x) && COLLS.includes(x.coll) && typeof x.id === "string" && x.rec == null && Number(x.tomb) > 0 && kit.committed(kit.keyOf(x.coll, x.id)) === undefined && Number(x.tomb) > num(tombs, x.id)) { tombs[x.id] = Number(x.tomb); nt = true; } });
      if (nt) env.meta.set("tombstones", tombs);
      const got = kit.applyBatch(payload, gcView || undefined);
      const t2 = env.meta.get("tombstones", {}) || {};
      recs.forEach(x => { if (plain(x) && plain(x.rec) && COLLS.includes(x.coll) && typeof x.id === "string" && num(t2, x.id) > 0 && kit.committed(kit.keyOf(x.coll, x.id)) === undefined) got.later.add(kit.keyOf(x.coll, x.id)); });
      return got;
    }
    /** Merge a sealed snapshot and take its sealed coverage. */
    async function takeSnap(snapEnv, conn) {
      const R = await roster();
      const o = await P.openSnap(snapEnv, { ch, roster: R, key: env.key }, crypto);
      const sr = SJ.parse(o.text, { maxDepth: 1024 }); if (!sr.ok) throw { code: "bad_file", message: "A sealed snapshot is not readable." }; let snap = sr.value;
      if (!plain(snap)) throw { code: "bad_file", message: "A sealed snapshot is not readable." };
      const stale0 = load().stale, wasStale = plain(stale0); const back = wasStale ? await backFromStale(snap, o, conn) : null;
      const joining = !!load().join; if (joining) await joinFilter(snap, conn);
      if (env.gc && env.gc() && !back) { // step P5: a peer that knows less (it had not seen a removal) cannot bring back what this device collected
        const local = {}; COLLS.forEach(c => { local[c] = {}; Object.keys(plain(snap[c]) ? snap[c] : {}).forEach(id => { const cj = kit.committed(kit.keyOf(c, id)); if (cj !== undefined) local[c][id] = JSON.parse(cj); }); });
        snap = GM.filterKnown(snap, local, load().low, SM.clkOf);
      }
      await env.mergeSnapshot(snap);
      st = load(); const full = new Set(st.full || []);
      if (back) [...full].forEach(k => { if (!back.has(k)) full.delete(k); });
      // R16-03: back from being stale, this device takes the producer's highest watermark as its own (what it collected
      // apart is given up: the residual), so the rest of its part of the group finds itself stale when it meets this device
      // (PEER-01: within this device's clock; it decides which part comes back, never by itself that a device is stale)
      if (back && conn && conn.peerHave && plain(conn.peerHave.gc)) { st.gcMax = GM.bound(conn.peerHave.gc, now()); st.gcCnt = Number(conn.peerHave.cnt) || 0; }
      if (wasStale) { delete st.stale; save(); }
      if (joining) { st.join = false; save(); }
      // what this device holds that the snapshot lacks goes into its next batch
      COLLS.forEach(c => { const theirs = plain(snap[c]) ? snap[c] : {}; const ids = new Set([...(kit.store.committedIds(c) || []), ...Object.keys(theirs)]); ids.forEach(id => { const k = kit.keyOf(c, id); const cj = kit.committed(k); if (cj !== undefined && cj !== J(theirs[id])) full.add(k); }); });
      // red team R13-05: the producer vouches only for its own nodes (anchored); another device's position is a claim, a
      // chain point {seq, iv}, kept only within what the producer's signed HAVE says it holds, and used only when that
      // node's next batch follows it (applyReady); the batches from this device's own position are never skipped
      const anchor = {}, ivs = {}; const pv = conn && conn.peerHave && plain(conn.peerHave.vector) ? conn.peerHave.vector : {};
      st.claims = plain(st.claims) ? st.claims : {};
      Object.entries(o.meta.vector).forEach(([n, v]) => {
        if (n === node || v <= vec(n)) return;
        if (R.nodeOwner(n) === o.kid) { anchor[n] = v; st.vector[n] = v; if (o.meta.ivs[n]) ivs[n] = o.meta.ivs[n]; st.seenFloor = Object.assign({}, st.seenFloor, { [n]: v }); } // (R16-03: keys not known up to v)
        else if (o.meta.ivs[n] && v <= num(pv, n) && !(ownKey(st.claims, n) && st.claims[n].seq >= v)) st.claims[n] = { seq: v, iv: o.meta.ivs[n] };
      });
      ring().anchor(anchor, ivs);
      st.full = [...full]; save(); flushApplied();
      return Object.keys(anchor).length;
    }
    /** Step P5: this device was not counted in a peer's watermark (stale: lib/gc-mark.js stale()), so that peer may have
        collected removals it never applied. Before the snapshot's merge, every record it did not change since the producer
        last had its batches becomes the snapshot's copy (gone when the snapshot lacks it); the records it did change (its
        batches past the snapshot's sealed vector, its unsealed op-log entries, st.full when the stale state began) merge as
        usual: the residual (docs/P2P-MULTIUSER-PLAN.md 1.6). Red team R16-03: when the snapshot covers less of another node
        than this device applied (two parts of the group apart), the records those later batches carried are kept too (st.seen);
        only when their keys are not known (trimmed, or reached by a snapshot), or this device stopped keeping its batches'
        records (mineLost), does it merge, as before P5. → the keys kept (Set), or null.
        Red team PEER-01: the snapshot is its producer's word, so it is taken over this device's copy only as far as that is
        sound. A record replaced by the snapshot's copy is one whose every clock lies under the watermark this device vouched
        for when it went stale (st.stale.gc) and under the producer's own signed coverage (lib/gc-mark.js filterKnown, as
        joinFilter does): every removal in it may have been collected, and the producer has applied all of it. And absence
        from the snapshot deletes nothing: the watermark collects tombstones of items and blocks inside records, never a
        record's purge (that travels in the snapshot's tombstones, which the merge applies as everywhere else; past their
        90 days a purged record comes back, the bound every other channel has), so a missing record proves no removal. */
    async function backFromStale(snap, o, conn) {
      const pend = await ownPending(); st = load(); const sv = plain(o.meta.vector) ? o.meta.vector : {};
      const extra = Object.keys(st.vector).filter(n => n !== node && vec(n) > num(sv, n)), sf = plain(st.seenFloor) ? st.seenFloor : {};
      if (st.mineLost || extra.some(n => num(sf, n) > num(sv, n))) return null;
      const keep = new Set(Array.isArray(st.stale.keys) ? st.stale.keys : []); pend.forEach(k => keep.add(k));
      extra.forEach(n => (plain(st.seen) && Array.isArray(st.seen[n]) ? st.seen[n] : []).forEach(([seq, keys]) => { if (seq > num(sv, n)) keys.forEach(k => keep.add(k)); }));
      (Array.isArray(st.mine) ? st.mine : []).forEach(([seq, keys]) => { if (seq > num(sv, node)) keys.forEach(k => keep.add(k)); });
      const t0 = now(), pk = conn && conn.session && conn.session.peer ? conn.session.peer.kid : null;
      const ph = o.kid === pk && conn.peerHave ? conn.peerHave : plain(st.peers) && plain(st.peers[o.kid]) ? st.peers[o.kid].have : null;
      const plow = GM.fromObj(GM.bound(ph && plain(ph.low) ? ph.low : {}, t0)), cover = {};
      GM.fromObj(GM.bound(plain(st.stale.gc) ? st.stale.gc : {}, t0)).forEach((v, n) => { if (plow.has(n)) cover[n] = Math.min(v, plow.get(n)); });
      const local = {}, theirs = {};
      COLLS.forEach(c => {
        local[c] = {}; theirs[c] = plain(snap[c]) ? snap[c] : {};
        Object.keys(theirs[c]).forEach(id => { const k = kit.keyOf(c, id); if (keep.has(k) || !plain(theirs[c][id])) return; const cj = kit.committed(k); if (cj !== undefined && cj !== J(theirs[c][id])) { const v = SM.safeJSON.or(cj, null); if (v) local[c][id] = v; }; });
      });
      const out = GM.filterKnown(local, theirs, cover, SM.clkOf, true); const ops = [];
      COLLS.forEach(c => Object.keys(local[c]).forEach(id => { if (out[c] && out[c][id] !== local[c][id]) ops.push({ coll: c, rec: theirs[c][id] }); }));
      if (ops.length) env.applyRemote(ops);
      return keep;
    }
    /** Red team R16-09: a device joining with a library of its own (an older copy synced another way) takes, of each record
        it holds too, the snapshot's copy when every clock of its own copy lies under the peer's signed coverage (lib/gc-mark.js
        filterKnown with the low of the peer's HAVE): such a copy carries nothing the peer has not applied, only items the group may
        have removed and collected since; a record with a newer clock (its own edits) merges as usual (the residual). */
    async function joinFilter(snap, conn) { // (not the peer's gc: a device just added holds the peer's watermark back)
      const gc = conn && conn.peerHave && plain(conn.peerHave.low) ? GM.bound(conn.peerHave.low, now()) : null; if (!gc) return 0; // (PEER-01: never past this clock)
      const local = {}; COLLS.forEach(c => { local[c] = {}; Object.keys(plain(snap[c]) ? snap[c] : {}).forEach(id => { const cj = kit.committed(kit.keyOf(c, id)); if (cj !== undefined) local[c][id] = JSON.parse(cj); }); });
      const theirs = {}; COLLS.forEach(c => { theirs[c] = plain(snap[c]) ? snap[c] : {}; });
      const out = GM.filterKnown(local, theirs, gc, SM.clkOf); const ops = [];
      COLLS.forEach(c => Object.keys(out[c] || {}).forEach(id => { if (out[c][id] !== local[c][id]) ops.push({ coll: c, rec: out[c][id] }); }));
      if (ops.length) env.applyRemote(ops);
      return ops.length;
    }
    /** Red team PEER-01: the part of a peer's gc this device can vouch for (lib/gc-mark.js bound + vouched). A peer's gc is
        signed by the peer's own key only, so it proves nothing by itself; but every device's coverage of node n comes from
        what n's owner signed, so an honest W[n] is never past the highest coverage of n its owner stated: this device's own
        low for its own nodes, the peer's low (in the same signed HAVE) for the peer's nodes, else the owner's latest verified
        HAVE (direct or forwarded) or the hw of its batches applied here. A node of no active member, or with no statement
        known here, is left out. A claim on this device's own node past its own low (the PoC) is thereby void. */
    async function vouchedGc(h) {
      const R = await roster(); st = load(); const t = now(); const cred = {}; const hg = GM.bound(h.gc, t);
      const peerLow = GM.bound(plain(h.low) ? h.low : {}, t);
      Object.keys(hg).forEach(n => {
        const k = R.nodeOwner(n); const m = k ? R.member(k) : null; if (!m || m.status !== "active") return;
        let c = -1; const up = v => { if (Number.isSafeInteger(v) && v > c) c = v; };
        if (k === me.kid) up(ownKey(st.low, n) ? st.low[n] : null);
        else if (k === h.devId) up(ownKey(peerLow, n) ? peerLow[n] : null);
        else { const p = plain(st.peers) && plain(st.peers[k]) ? st.peers[k] : null; if (p && p.have && plain(p.have.low) && ownKey(p.have.low, n)) up(Math.min(Number(p.have.low[n]), t + GM.SKEW_MS)); }
        if (k !== me.kid && plain(st.hwAt) && plain(st.hwAt[n])) up(Math.min(Number(st.hwAt[n].hw), t + GM.SKEW_MS));
        if (c >= 0) cred[n] = c;
      });
      return GM.vouched(hg, cred);
    }
    /** Step P5: whether this device was left out of the watermark a peer collects below (lib/gc-mark.js stale()). When each
        side left the other out (two parts of the group apart for staleDays: this device did not count the peer either just
        before its statement came), the side that counted fewer devices (then the larger kid) is the one that comes back.
        → the vouched watermark that makes this device stale (PEER-01: only what vouchedGc keeps of the peer's claim
        counts), or null. */
    async function iAmStale(h, pre) {
      const w = await mark(); const g = await vouchedGc(h); if (!GM.stale(g, st.low)) return null;
      /* Red team R16-03: two parts of the group that each collected without the other. A watermark that dominates the
         other's (within SKEW_MS: it took that part's collection in) decides at once: the part taken in comes back. Else, a
         first meeting of the two parts (each one's highest watermark past the other's low), the part that counted more
         devices when it collected stays, then the one whose watermark is larger (the same on every quiet device of a part,
         so every pair across the two parts decides alike), then the larger kid comes back; the side that stays takes the
         other's watermark in, and the side that comes back takes the producer's (takeSnap), so the rest of each part
         follows. */
      /* PEER-01: only the vouched part (g) can make this device stale (above, and vouchedGc vouches afresh for every claim,
         gcMax included), and only g bounds what the snapshot may replace (st.stale.gc). Which part comes back is decided on
         the claims as stated, within this device's clock (hg, hl: bound leaves honest values be), so that both sides of a
         meeting, and every device of a part, read them alike. Not mutual: the peer counted this device out while this
         device still counts the peer; the snapshot that follows replaces only records lying wholly under g, and deletes
         none (backFromStale). */
      const t = now(), hg = GM.bound(h.gc, t), hl = GM.bound(plain(h.low) ? h.low : {}, t);
      const mine = w.gcMax, dom = (x, y) => !!x && Object.keys(y || {}).every(n => num(x, n) >= y[n] - GM.SKEW_MS);
      if (mine && dom(mine, hg)) return null;
      if (mine && dom(hg, mine)) return g;
      const mutual = (!!mine && GM.stale(mine, hl)) || (pre && pre.local && pre.below.size && !pre.counted.includes(h.devId));
      if (!mutual) return g;
      const sum = x => Object.values(plain(x) ? x : {}).reduce((a, b) => a + (Number(b) || 0), 0);
      const mg = mine || (pre ? GM.toObj(pre.below) : {});
      const a = [Number(h.cnt) || 0, sum(hg), J(hg)], b = [Number(st.gcCnt) || (pre ? pre.counted.length : 0), sum(mg), J(mg)];
      let back = h.devId < me.kid; for (let i = 0; i < 3; i++) if (a[i] !== b[i]) { back = a[i] > b[i]; break; }
      if (!back) { st = load(); st.gcMax = GM.raise(st.gcMax, hg); save(); }
      return back ? g : null;
    }
    /** Step P5: enter the stale state (see backFromStale): what this device changed itself is noted, nothing is sealed until a
        snapshot is taken. */
    async function goStale(gc) {
      st = load(); if (plain(st.stale)) return;
      st.stale = { at: now(), keys: (st.full || []).slice(0, 20000), gc: plain(gc) ? gc : {} }; save(); // gc: the vouched watermark (PEER-01)
    }
    /** The records this device's unsealed op-log entries wrote (nothing is sealed while stale, so: every edit since). */
    async function ownPending() {
      const out = new Set(); const sealed = load().sealed;
      (await env.oplog.read()).forEach(e => { if (plain(e) && !e.ws && e.seq > sealed && Array.isArray(e.ops)) e.ops.forEach(op => { if (plain(op) && COLLS.includes(op.coll)) out.add(kit.keyOf(op.coll, op.id)); }); });
      return out;
    }
    async function makeSnap() {
      st = load(); const epochs = ring().epochs(); const epoch = epochs[epochs.length - 1]; const key = await env.key(epoch);
      if (!key) throw { code: "needs_key", message: "No group key to seal a snapshot with." };
      const rs = ring().state(); const ivs = {}; Object.keys(st.vector).forEach(n => { if (ownKey(rs.bseenIv, n)) ivs[n] = rs.bseenIv[n]; });
      return P.sealSnap({ ch, epoch, key, node, signer: me, meta: { vector: Object.assign({}, st.vector), ivs, at: now() }, text: J(await env.buildSnapshot()) }, crypto);
    }

    const haveSig = h => J([h.vector, h.low, h.gc || null]);
    /** Step P5: a peer's statements [[its own seq, low]] (lib/gc-mark.js record). */
    const histOf = (prev, h) => (plain(h.low) ? GM.record(prev && prev.hist, num(h.vector, h.node), GM.bound(h.low, now())) : (prev && prev.hist) || []); // (PEER-01: bound)
    /** A batch of kid's: it was heard from now (step P5: staleness), its last HAVE kept. */
    function seenNow(kid, t) { if (kid === me.kid) return; st = load(); const p = plain(st.peers[kid]) ? st.peers[kid] : { have: null, seen: 0 }; if (!(Number(p.seen) >= t)) { st.peers = Object.assign({}, st.peers, { [kid]: Object.assign({}, p, { seen: t }) }); save(); } }

    /* ---------- a session ---------- */
    function connect(end, o = {}) {
      const hooks = o.hooks || {};
      const conn = { items: 0, closed: false, peerHave: null, sent: new Set(), fwd: new Map(), lowHaves: 0, lastVec: "", lastHave: "", helloSent: false, snapAsked: false, snapSent: false, budget: P.budget(),
        result: { ok: false, code: null, peer: null, sent: 0, got: 0, dup: 0, applied: 0, snap: 0, failures: [], withheldAsked: [] } };
      let resolve; conn.done = new Promise(r => { resolve = r; });
      const s = P.session({ role: o.role, mode: o.mode || "known", me, gid, psk: o.psk, bind: o.bind, sasLimiter: o.sasLimiter, crypto,
        trust: async p => { const R = await roster(); const m = R.member(p.kid); return !!m && m.status === "active" && m.signPub === p.signPub && m.dhPub === p.dhPub && !((quarantine.get(p.kid) || 0) > now()); } });
      conn.session = s;
      const finish = (code, ok) => { if (conn.closed) return; conn.closed = true; conn.result.ok = !!ok; conn.result.code = code; conn.result.peer = s.peer ? s.peer.kid : null; conn.result.withheld = status().withheld; flushApplied(); try { end.close(); } catch (e) { /* closed */ } resolve(conn.result); };
      const out = frames => { for (const f of frames) if (!end.send(f)) return false; return true; };
      const send = async m => { if (conn.closed || s.state !== "open") return; out(await s.send(m)); };
      const failed = async e => {
        conn.result.failures.push((e && e.code) || "error"); if (hooks.onFail) hooks.onFail(e);
        if (conn.budget.fail()) { if (s.peer) quarantine.set(s.peer.kid, now() + QUARANTINE_MS); await send({ t: "BYE", code: "too_many_failures" }); finish("too_many_failures", false); }
      };
      conn.close = async (code = "done") => { await chain; try { await send({ t: "BYE", code }); } catch (e) { /* closed */ } finish(code, code === "done"); };
      /** Step P4: an open session that went quiet carries this device's later changes (and roster ops made since it began). */
      conn.sync = () => (chain = chain.then(async () => {
        if (conn.closed || !conn.helloSent || !conn.peerHave) return;
        const head = rosterHead(); if (head !== conn.myHead && !(hooks.holdRoster && hooks.holdRoster(s.peer && s.peer.kid))) { conn.myHead = head; await send({ t: "ROSTER", ops: env.roster.ops() }); } // hooks.holdRoster: tests
        await sendHave(false);
      }).catch(e => finish((e && e.code) || "error", false)));
      conn.sig = (to, blob) => (chain = chain.then(() => send({ t: "SIG", to, blob })).catch(() => {}));
      conn.confirmSas = async ok => { const held = s.confirmSas(ok); if (!ok) return finish("sas_rejected", false); await hello(); for (const m of held) await onMsg(m); };
      async function hello() {
        if (conn.helloSent) return; conn.helloSent = true;
        await produce();
        const have = await myHave(); conn.lastHave = haveSig(have); conn.lastVec = J(have.vector);
        conn.myHead = rosterHead();
        await send({ t: "HELLO", gid, devId: me.kid, node, rosterHead: conn.myHead, caps: ["batch4", "snap4", "sig"], have });
      }
      async function sendHave(force) {
        await produce(); await pushMissing(); // a batch just sealed goes before the HAVE that names it
        const w = await mark(); const v = J([load().vector, st.low, w.local ? GM.toObj(w.below) : null]); if (!force && v === conn.lastHave) return;
        // (a statement that changed only in its low or watermark goes at most MAX_LOW_HAVES times a session: never a loop)
        const vOnly = J(load().vector); if (!force && vOnly === conn.lastVec && ++conn.lowHaves > MAX_LOW_HAVES) return;
        const h = await myHave(); conn.lastHave = haveSig(h); conn.lastVec = J(h.vector); await send({ t: "HAVE", have: h });
        await forward();
      }
      /** Step P5: the other devices' latest signed HAVEs this peer was not given yet (the watermark needs every device's low). */
      async function forward() {
        const list = []; const pk = s.peer && s.peer.kid;
        Object.entries(load().peers || {}).forEach(([kid, p]) => { if (kid !== pk && plain(p) && p.have && conn.fwd.get(kid) !== p.have.ctr) { conn.fwd.set(kid, p.have.ctr); list.push(p.have); } });
        if (hooks.haves) list.splice(0, list.length, ...hooks.haves(list)); // tests: a forwarder that forges, lowers or replays
        for (let i = 0; i < list.length; i += P.LIMITS.MAX_HAVES) await send({ t: "HAVES", haves: list.slice(i, i + P.LIMITS.MAX_HAVES) });
      }
      /** Send every stored batch the peer's HAVE lacks (and this session has not sent yet). */
      async function pushMissing() {
        const pv = conn.peerHave ? conn.peerHave.vector : {}; const list = []; const R = await roster();
        for (const n of store.nodes()) {
          if (hooks.withhold && hooks.withhold(n)) continue; // tests: a peer that holds back a node's batches
          const cut = R.cutoffFor(n); // red team R15-04: never a removed device's batch past its cutoff (null: active)
          for (const s0 of store.seqs(n)) if (s0 > num(pv, n) && !conn.sent.has(n + ":" + s0) && (cut === null || s0 <= cut)) list.push(store.get(n, s0));
        }
        const order = hooks.order ? hooks.order(list) : list; // tests: other node orders, duplicates
        for (const b of order) { conn.sent.add(b.node + ":" + b.seq); conn.result.sent++; await send({ t: "BATCH", env: b }); }
      }
      /** Step P5: a peer collecting below a watermark this device was not counted in: a snapshot first (backFromStale). Run
          on the peer's HAVE and again once forwarded HAVEs came (PEER-01: they may vouch for its watermark); a snapshot this
          session asked for already (a gap) and has not taken yet is then taken as a stale one; one taken already leaves the
          stale state for the next session's snapshot (nothing is sealed meanwhile). */
      async function staleCheck() {
        const h = conn.peerHave; if (!h || !h.gc || plain(load().stale) || load().join) return; // (R16-09: a joiner's snapshot is its own case)
        const g = await iAmStale(h, conn.pre); if (!g) return;
        await goStale(g); if (!conn.snapAsked) await askSnap();
      }
      async function checkGaps() {
        const pv = conn.peerHave ? conn.peerHave.vector : {}; let ask = false;
        Object.keys(pv).forEach(n => { if (n !== node && num(pv, n) > vec(n) && !store.has(n, vec(n) + 1)) ask = true; });
        Object.keys(st.need || {}).forEach(n => { const want = num(st.need, n); if (want > vec(n)) { if (num(pv, n) >= want) ask = true; else if (!conn.result.withheldAsked.includes(n)) conn.result.withheldAsked.push(n); } });
        if (ask && !conn.snapAsked) { conn.snapAsked = true; if (hooks.onSnapAsk) hooks.onSnapAsk({ pv, vector: st.vector, need: st.need, stored: store.nodes().map(n => [n, store.seqs(n)]) }); await send({ t: "SNAPW" }); }
      }
      async function onBatch(b) {
        const over = conn.budget.batch(); if (over) { await send({ t: "BYE", code: over }); return finish(over, false); }
        const R = await roster();
        // red team R15-04: a removed device's batch past its cutoff is dropped, not counted against the peer that forwarded it
        // (it may have stored it before it heard of the removal)
        try { await P.verify4(b, ch, R, crypto); } catch (e) { if (e && e.code === "cutoff") { conn.result.dropped = (conn.result.dropped || 0) + 1; return; } return failed(e); }
        conn.result.got++;
        if (b.node === node) return; // this device's own batch, echoed back
        seenNow(b.kid, now());
        const have = store.get(b.node, b.seq);
        if (have) { conn.result.dup++; if (have.iv !== b.iv) { conn.result.failures.push("fork"); } return; }
        if (b.seq <= vec(b.node)) { conn.result.dup++; return; } // applied already (and compacted away here)
        store.put(b);
        await applyAndCount();
      }
      /* ---------- what each message does (ON below; the chain runs one message at a time, in the order received) ---------- */
      /** Ask for the one snapshot of this session. */
      async function askSnap() { conn.snapAsked = true; await send({ t: "SNAPW" }); }
      /** Apply what the store now has in order; what failed is counted against the peer. */
      async function applyAndCount() { const r = await applyReady(conn); conn.result.applied += r.applied; for (const f of r.failures) await failed({ code: f }); }
      /** Is h signed by the peer, and for this channel? (a statement of another group or space: R16 info) */
      const peersOwn = async (h, peer) => h.devId === peer.kid && (h.ch === undefined || h.ch === ch) && !!(await P.verifyHave(h, peer.signPub, crypto));
      /** HELLO and HAVE: the peer's statement is checked and kept, then answered: a snapshot asked for first when this
          device joins or is stale, the batches the peer lacks, then this device's own HAVE (which names them). */
      async function onHave(m) {
        const peer = s.peer, h = m.have;
        if (m.t === "HELLO" && (m.gid !== gid || m.devId !== peer.kid)) { await send({ t: "BYE", code: "wrong_group" }); return finish("wrong_group", false); }
        if (!(await peersOwn(h, peer))) return failed({ code: "bad_have" });
        const prev = st.peers && st.peers[peer.kid]; if (prev && prev.have && prev.have.ctr > h.ctr) return failed({ code: "old_have" });
        const pre = h.gc ? await mark() : null; // (the watermark before this statement counts its device again)
        conn.peerHave = h; st = load(); st.peers = Object.assign({}, st.peers, { [peer.kid]: { have: h, seen: now(), hist: histOf(prev, h) } }); save();
        if (m.t === "HELLO" && m.rosterHead !== rosterHead()) await send({ t: "ROSTER", ops: env.roster.ops() });
        // step P5: a peer collecting below a watermark this device was not counted in: a snapshot first (backFromStale)
        if (!conn.snapAsked && load().join) await askSnap(); // R16-09: a joiner takes a snapshot first
        conn.pre = pre;
        if (!conn.snapAsked && plain(load().stale)) await askSnap();
        await staleCheck();
        await pushMissing();
        if (m.t === "HAVE") await checkGaps();
        await sendHave(m.t === "HELLO");
        await sweep();
      }
      /** HAVES (step P5): other devices' signed statements, forwarded: each one is taken from its own signature, never on the
          peer's word. */
      async function onHaves(m) {
        const R = await roster();
        for (const h of m.haves) {
          const mem = R.member(h.devId); if (!mem || mem.status !== "active" || h.devId === me.kid || h.devId === s.peer.kid) continue;
          const prev = load().peers[h.devId]; if (prev && prev.have && prev.have.ctr >= h.ctr) continue;
          if (!(await P.verifyHave(h, mem.signPub, crypto)) || (h.ch !== undefined && h.ch !== ch)) { await failed({ code: "bad_have" }); continue; } // (an older client's carries no ch)
          st = load(); const seen = Math.max(prev ? Number(prev.seen) || 0 : 0, Math.min(h.at, now())); // its own clock, never past ours
          st.peers = Object.assign({}, st.peers, { [h.devId]: { have: h, seen, hist: histOf(prev, h) } }); save();
        }
        await staleCheck(); // PEER-01: the owners' statements just taken may vouch for the peer's watermark now
        await sendHave(false); await sweep();
      }
      /** ROSTER: the peer's roster ops (verified by the roster itself); want: it asks for this device's. */
      async function onRoster(m) {
        if (m.ops && m.ops.length) { const r = await (env.roster.addSettled ? env.roster.addSettled(m.ops) : env.roster.add(m.ops)); if (r.added.length) { rosterSt = null; if (env.onRoster) await env.onRoster(r.added); await dropCut(); } } // step P4: the app takes new key wraps and persists the ops; R14-03: ops that would not settle are taken back; R15-04: a removal purges
        if (m.want) await send({ t: "ROSTER", ops: env.roster.ops() });
      }
      /** WANT: the stored batches of a node in a range of sequence numbers. */
      async function onWant(m) { for (let x = m.from; x <= m.to; x++) { const b = store.get(m.node, x); if (b) { conn.result.sent++; await send({ t: "BATCH", env: b }); } } }
      /** SNAPW: one snapshot a session. */
      async function onSnapAsked() { if (conn.snapSent || hooks.noSnap) return; /* hooks.noSnap: tests (a peer that withholds) */ conn.snapSent = true; await send({ t: "SNAP", env: await makeSnap() }); }
      /** SNAP: the snapshot is taken in first, then the batches that now follow it. */
      async function onSnap(m) {
        // red team R13-05: only the one snapshot this session asked for (SNAPW)
        if (!conn.snapAsked || conn.snapTaken) return failed({ code: "unsolicited_snap" });
        conn.snapTaken = true;
        try { conn.result.snap += 1; await takeSnap(m.env, conn); } catch (e) { return failed(e); }
        await applyAndCount();
        await sendHave(false); await sweep();
      }
      /** Message type → its handler (lib/peer-proto.js checks the type and shape of every message; another type does nothing). */
      const ON = {
        HELLO: onHave, HAVE: onHave, HAVES: onHaves, ROSTER: onRoster,
        BATCH: m => onBatch(m.env), // answered once the peer's HAVE closes its run of batches
        WANT: onWant, SNAPW: onSnapAsked, SNAP: onSnap,
        SIG: m => (env.onSig ? env.onSig(m, s.peer ? s.peer.kid : null) : undefined), // step P6: relayed signalling (js/spaces/p2p-signal.js)
        PING: m => send({ t: "PONG", n: m.n }),
        BYE: m => finish(m.code === "done" ? "done" : "peer_" + m.code, m.code === "done"),
      };
      async function onMsg(m) { if (!conn.closed && ownKey(ON, m.t)) await ON[m.t](m); }
      let chain = Promise.resolve();
      end.onmessage = bytes => (chain = chain.then(async () => {
        if (conn.closed) return;
        const over = conn.budget.add(bytes.length); if (over) { await send({ t: "BYE", code: over }); return finish(over, false); }
        let r; try { r = await s.receive(bytes); } catch (e) { return finish((e && e.code) || "error", false); }
        out(r.send);
        if (s.state === "open" && !conn.helloSent) await hello();
        for (const m of r.msgs) { try { await onMsg(m); } catch (e) { if (e && e.code === "merge_budget") { await send({ t: "BYE", code: e.code }); return finish(e.code, false); } throw e; } }
      }).catch(e => finish((e && e.code) || "error", false)));
      end.onclose = () => { chain.then(() => finish("link_closed", false)); };
      conn.started = (async () => { try { out(await s.start()); } catch (e) { finish((e && e.code) || "error", false); } })();
      return conn;
    }

    /** Red team R15-04: drop the stored batches of removed devices past their cutoff (no peer takes them). → number dropped. */
    async function dropCut() {
      const R = await roster(); let n = 0;
      for (const x of store.nodes()) { const cut = R.cutoffFor(x); if (cut === null) continue; for (const s of store.seqs(x)) if (s > cut) { store.del(x, s); n++; } }
      return n;
    }
    /** Drop stored batches every active, non-stale roster device's signed HAVE already covers, and removed devices'
        batches past their cutoff (R15-04). → number dropped. */
    async function compactStore() {
      const R = await roster(); st = load(); const t = now(); const vecs = [];
      const cutN = await dropCut();
      for (const [kid, m] of R.members) {
        if (m.status !== "active") continue;
        if (kid === me.kid) { vecs.push(st.vector); continue; }
        const p = st.peers && st.peers[kid];
        if (!p || !p.have) { if (m.nodes.size) return 0; continue; } // a device never heard from: keep everything
        if (t - (Number(p.seen) || 0) > staleMs) continue;
        vecs.push(p.have.vector);
      }
      let n = cutN;
      for (const x of store.nodes()) { const low = Math.min(...vecs.map(v => num(v, x))); for (const s of store.seqs(x)) if (s <= low) { store.del(x, s); n++; } }
      return n;
    }
    const status = () => { st = load(); const withheld = {}; Object.keys(st.need || {}).forEach(n => { if (num(st.need, n) > vec(n)) withheld[n] = num(st.need, n); }); return { vector: Object.assign({}, st.vector), sealed: st.sealed, withheld, low: Object.assign({}, st.low), stale: plain(st.stale),
      gc: lastMark ? { below: GM.toObj(lastMark.below), why: lastMark.why, stale: lastMark.stale.slice(), collecting: lastMark.local } : null, full: (st.full || []).length, store: { batches: store.size, bytes: store.bytes }, peers: Object.keys(st.peers || {}) }; };
    return {
      produce, connect, compactStore, status, batches: store, snapshot: () => makeSnap(),
      /** Records to republish on this channel (taken in on another one). */
      markFull(keys) { const list = [...keys]; if (!list.length) return; st = load(); st.full = [...new Set([...(st.full || []), ...list])]; save(); },
      /** This channel's op-log cursor (the highest sequence number sealed into a batch). */
      cursor: () => load().sealed,
      digest: () => kit.localDigest().digest,
      rosterState: roster, rosterChanged: () => { rosterSt = null; },
      quarantined: kid => (quarantine.get(kid) || 0) > now(),
    };
  }
  return { create, memoryBatches, MAX_RECS };
})();
if (typeof module === "object" && module) module.exports = TrellisPeerSync;
