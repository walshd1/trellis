/* Trellis direct sync between one user's devices (docs/P2P-MULTIUSER-PLAN.md 1.3–1.4, steps P2/P3; CONTRACT.md "Peer sync").
 * A classic script and a CommonJS module (app/test/p2p-converge.test.js). Off by default: nothing loads it at start-up and
 * nothing calls it unless the Labs flag (device meta p2p.on) is on and a group exists (js/p2p.js loads it, js/p2p-app.js runs it).
 *
 * Every device is its own relay. It seals its changes into signed v4 batches (js/sync.js Keyring channel("p2p:<gid>"):
 * whole records from the committed store, purges as {rec: null, tomb}, changed settings keys, at most 500 records), keeps
 * them in its batch store next to the batches of every other roster node it has received, and forwards them verbatim:
 * a forwarding peer cannot alter or forge them (origin signature + roster node binding, checked before a batch is stored).
 *
 * A session (connect(link, opts)) runs lib/peer-proto.js over any link: the handshake, then
 *   HELLO (with a signed HAVE: what this device has applied) → roster ops when the heads differ → BATCH for every stored
 *   batch the peer's HAVE lacks (any node, in seq order per node) → HAVE again; each side answers a HAVE with what the
 *   other still lacks, and a new HAVE only when its own changed, so a session goes quiet once both hold the same.
 * The receiver opens batches in seq order per node (Keyring open: replay / gap / fork / tamper / epoch checks), merges each
 * with the encrypted relay's applyBatch (js/sync-delta.js kit: the snapshot merge per record, unchanged) and republishes in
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
 *     cursor() is this channel's position for the op log's channel cursors (js/crdt.js hold, js/sync.js syncChannels).
 *
 * State: device meta "p2pSync" {[ch]: {sealed, vector, set, full, ctr, gen, need, peers: {kid: {have, seen}}}}; the
 * channel's Keyring state is the caller's (js/p2p-app.js keeps it in device meta "p2pRing"); the batch store is memory, or
 * memory written through to storage (memoryBatches({onPut, onDel}) + load(list): step P4's IndexedDB "trellis-peer").
 * Step P4: conn.sync() makes a quiet session carry this device's later batches (and the roster ops made since the session
 * began); env.onRoster(addedIds) runs (awaited) when ROSTER brought new ops, before any later batch is opened, so the app
 * can take new key wraps (a rotation) and persist the ops.
 *
 *   TrellisPeerSync.create({ch, gid, store, oplog, meta, node, identity {kid, signPub, dhPub, sign}, ring (Keyring),
 *     key(epoch) → CryptoKey, roster (lib/roster.js instance), buildSnapshot() → snapshot, mergeSnapshot(snap),
 *     applyRemote(ops), settings(), skip(), now?, keep?, onApplied?(keys), onRoster?(addedIds), batches?, crypto?, staleDays?})
 *     → {produce(), connect(end, {role, mode, psk?, sasLimiter?, hooks?}) → conn, markFull(keys), cursor(), status(),
 *        digest(), compactStore(), rosterState(), batches}
 *   opts.hooks (tests only): order(list) → the batches to send (shuffle, duplicate, forge), withhold(node), noSnap,
 *   onFail(error), onSnapAsk(info)
 *   conn: {started, done: Promise<result>, session, close(code), confirmSas(ok), sync()}; result {ok, code?, peer, sent, got, applied, snap, failures, withheld: {node: seq} still lacking}
 *   TrellisPeerSync.memoryBatches({perNode?, bytes?, onPut?(env), onDel?(node, seq)}) → the batch store {put, get, has, del,
 *     load(list), nodes, seqs, max, size, bytes} */
"use strict";
const TrellisPeerSync = (() => {
  const P = (typeof TrellisPeerProto === "object" && TrellisPeerProto) || require("../lib/peer-proto.js");
  const DS = (typeof TrellisDeltaSync === "object" && TrellisDeltaSync) || require("./sync-delta.js");
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../lib/sync-delta.js");
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../lib/sync-merge.js");
  const COLLS = ["tasks", "projects", "pages"];
  const MAX_RECS = 500, MAX_PER_NODE = 2000, MAX_BYTES = 50 * 1048576, MERGE_ITEMS = 300000, QUARANTINE_MS = 3600000, DAY = 86400000;
  const J = v => JSON.stringify(v === undefined ? null : v);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const isFn = f => f instanceof Function;
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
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
    const load = () => { const s = all()[ch]; return Object.assign({ sealed: 0, vector: {}, set: {}, full: [], ctr: 0, gen: 0, need: {}, peers: {}, claims: {} }, plain(s) ? JSON.parse(JSON.stringify(s)) : {}); };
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
      st = load(); const chn = ring();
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
      if (recs.length || Object.keys(settings).length) {
        out = await chn.seal(J({ recs, settings }), { node, vector: Object.assign({}, st.vector), at: now() }, me);
        store.put(out); chn.accepted(out); st.vector[node] = out.seq;
        take.forEach(k => full.delete(k));
        Object.entries(settings).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); });
      }
      st.full = [...full]; st.sealed = Math.max(st.sealed, opTo); save();
      await compactLog();
      return out;
    }
    /** Compact the op log up to this channel's cursor (js/crdt.js keeps what other channels still need). */
    async function compactLog() {
      const es = await env.oplog.read(); let mark = "";
      es.forEach(e => { if (plain(e) && !e.ws && Number(e.seq) <= st.sealed && e.id > mark) mark = e.id; });
      if (mark) await env.oplog.compact(mark);
    }

    /* ---------- receiving ---------- */
    async function myHave() {
      st = load(); st.ctr = (Number(st.ctr) || 0) + 1; save();
      return P.signHave({ devId: me.kid, node, vector: Object.assign({}, st.vector), low: null, at: now(), ctr: st.ctr }, me);
    }
    /** Open every stored batch that follows what this device has applied, node by node. → {applied, failures: [code]} */
    async function applyReady(conn) {
      const R = await roster(); const out = { applied: 0, failures: [] }; let more = true;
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
              let payload = null; try { payload = JSON.parse(o.text); } catch (e) { payload = null; }
              if (conn) { conn.items += Array.isArray(payload && payload.recs) ? payload.recs.length : 0; if (conn.items > MERGE_ITEMS) throw { code: "merge_budget", message: "This sync session merged as much as one session may." }; }
              const full = new Set(load().full || []);
              if (plain(payload)) { const got = applyPayload(payload); out.applied += got.applied; got.later.forEach(k => full.add(k)); }
              ring().commit(env4);
              st = load(); st.full = [...full]; st.vector[n] = s;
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
      const got = kit.applyBatch(payload);
      const t2 = env.meta.get("tombstones", {}) || {};
      recs.forEach(x => { if (plain(x) && plain(x.rec) && COLLS.includes(x.coll) && typeof x.id === "string" && num(t2, x.id) > 0 && kit.committed(kit.keyOf(x.coll, x.id)) === undefined) got.later.add(kit.keyOf(x.coll, x.id)); });
      return got;
    }
    /** Merge a sealed snapshot and take its sealed coverage. */
    async function takeSnap(snapEnv, conn) {
      const R = await roster();
      const o = await P.openSnap(snapEnv, { ch, roster: R, key: env.key }, crypto);
      let snap; try { snap = JSON.parse(o.text); } catch (e) { throw { code: "bad_file", message: "A sealed snapshot is not readable." }; }
      if (!plain(snap)) throw { code: "bad_file", message: "A sealed snapshot is not readable." };
      await env.mergeSnapshot(snap);
      st = load(); const full = new Set(st.full || []);
      // what this device holds that the snapshot lacks goes into its next batch
      COLLS.forEach(c => { const theirs = plain(snap[c]) ? snap[c] : {}; const ids = new Set([...(kit.store.committedIds(c) || []), ...Object.keys(theirs)]); ids.forEach(id => { const k = kit.keyOf(c, id); const cj = kit.committed(k); if (cj !== undefined && cj !== J(theirs[id])) full.add(k); }); });
      // red team R13-05: the producer vouches only for its own nodes (anchored); another device's position is a claim, a
      // chain point {seq, iv}, kept only within what the producer's signed HAVE says it holds, and used only when that
      // node's next batch follows it (applyReady); the batches from this device's own position are never skipped
      const anchor = {}, ivs = {}; const pv = conn && conn.peerHave && plain(conn.peerHave.vector) ? conn.peerHave.vector : {};
      st.claims = plain(st.claims) ? st.claims : {};
      Object.entries(o.meta.vector).forEach(([n, v]) => {
        if (n === node || v <= vec(n)) return;
        if (R.nodeOwner(n) === o.kid) { anchor[n] = v; st.vector[n] = v; if (o.meta.ivs[n]) ivs[n] = o.meta.ivs[n]; }
        else if (o.meta.ivs[n] && v <= num(pv, n) && !(ownKey(st.claims, n) && st.claims[n].seq >= v)) st.claims[n] = { seq: v, iv: o.meta.ivs[n] };
      });
      ring().anchor(anchor, ivs);
      st.full = [...full]; save(); flushApplied();
      return Object.keys(anchor).length;
    }
    async function makeSnap() {
      st = load(); const epochs = ring().epochs(); const epoch = epochs[epochs.length - 1]; const key = await env.key(epoch);
      if (!key) throw { code: "needs_key", message: "No group key to seal a snapshot with." };
      const rs = ring().state(); const ivs = {}; Object.keys(st.vector).forEach(n => { if (ownKey(rs.bseenIv, n)) ivs[n] = rs.bseenIv[n]; });
      return P.sealSnap({ ch, epoch, key, node, signer: me, meta: { vector: Object.assign({}, st.vector), ivs, at: now() }, text: J(await env.buildSnapshot()) }, crypto);
    }

    /* ---------- a session ---------- */
    function connect(end, o = {}) {
      const hooks = o.hooks || {};
      const conn = { items: 0, closed: false, peerHave: null, sent: new Set(), lastHave: "", helloSent: false, snapAsked: false, snapSent: false, budget: P.budget(),
        result: { ok: false, code: null, peer: null, sent: 0, got: 0, dup: 0, applied: 0, snap: 0, failures: [], withheldAsked: [] } };
      let resolve; conn.done = new Promise(r => { resolve = r; });
      const s = P.session({ role: o.role, mode: o.mode || "known", me, gid, psk: o.psk, sasLimiter: o.sasLimiter, crypto,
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
        const head = rosterHead(); if (head !== conn.myHead) { conn.myHead = head; await send({ t: "ROSTER", ops: env.roster.ops() }); }
        await sendHave(false);
      }).catch(e => finish((e && e.code) || "error", false)));
      conn.confirmSas = async ok => { const held = s.confirmSas(ok); if (!ok) return finish("sas_rejected", false); await hello(); for (const m of held) await onMsg(m); };
      async function hello() {
        if (conn.helloSent) return; conn.helloSent = true;
        await produce();
        const have = await myHave(); conn.lastHave = J(have.vector);
        conn.myHead = rosterHead();
        await send({ t: "HELLO", gid, devId: me.kid, node, rosterHead: conn.myHead, caps: ["batch4", "snap4", "sig"], have });
      }
      async function sendHave(force) {
        await produce(); await pushMissing(); // a batch just sealed goes before the HAVE that names it
        const v = J(load().vector); if (!force && v === conn.lastHave) return;
        conn.lastHave = v; await send({ t: "HAVE", have: await myHave() });
      }
      /** Send every stored batch the peer's HAVE lacks (and this session has not sent yet). */
      async function pushMissing() {
        const pv = conn.peerHave ? conn.peerHave.vector : {}; const list = [];
        for (const n of store.nodes()) {
          if (hooks.withhold && hooks.withhold(n)) continue; // tests: a peer that holds back a node's batches
          for (const s0 of store.seqs(n)) if (s0 > num(pv, n) && !conn.sent.has(n + ":" + s0)) list.push(store.get(n, s0));
        }
        const order = hooks.order ? hooks.order(list) : list; // tests: other node orders, duplicates
        for (const b of order) { conn.sent.add(b.node + ":" + b.seq); conn.result.sent++; await send({ t: "BATCH", env: b }); }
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
        try { await P.verify4(b, ch, R, crypto); } catch (e) { return failed(e); }
        conn.result.got++;
        if (b.node === node) return; // this device's own batch, echoed back
        const have = store.get(b.node, b.seq);
        if (have) { conn.result.dup++; if (have.iv !== b.iv) { conn.result.failures.push("fork"); } return; }
        if (b.seq <= vec(b.node)) { conn.result.dup++; return; } // applied already (and compacted away here)
        store.put(b);
        const r = await applyReady(conn); conn.result.applied += r.applied;
        for (const f of r.failures) await failed({ code: f });
      }
      async function onMsg(m) {
        if (conn.closed) return;
        const peer = s.peer;
        switch (m.t) {
          case "HELLO": case "HAVE": {
            const h = m.have;
            if (m.t === "HELLO" && (m.gid !== gid || m.devId !== peer.kid)) { await send({ t: "BYE", code: "wrong_group" }); return finish("wrong_group", false); }
            if (h.devId !== peer.kid || !(await P.verifyHave(h, peer.signPub, crypto))) return failed({ code: "bad_have" });
            const prev = st.peers && st.peers[peer.kid]; if (prev && prev.have && prev.have.ctr > h.ctr) return failed({ code: "old_have" });
            conn.peerHave = h; st = load(); st.peers = Object.assign({}, st.peers, { [peer.kid]: { have: h, seen: now() } }); save();
            if (m.t === "HELLO" && m.rosterHead !== rosterHead()) await send({ t: "ROSTER", ops: env.roster.ops() });
            await pushMissing();
            if (m.t === "HAVE") await checkGaps();
            await sendHave(m.t === "HELLO");
            return;
          }
          case "ROSTER": {
            if (m.ops && m.ops.length) { const r = await (env.roster.addSettled ? env.roster.addSettled(m.ops) : env.roster.add(m.ops)); if (r.added.length) { rosterSt = null; if (env.onRoster) await env.onRoster(r.added); } } // step P4: the app takes new key wraps and persists the ops; R14-03: ops that would not settle are taken back
            if (m.want) await send({ t: "ROSTER", ops: env.roster.ops() });
            return;
          }
          case "BATCH": await onBatch(m.env); return; // answered once the peer's HAVE closes its run of batches
          case "WANT": { for (let x = m.from; x <= m.to; x++) { const b = store.get(m.node, x); if (b) { conn.result.sent++; await send({ t: "BATCH", env: b }); } } return; }
          case "SNAPW": { if (conn.snapSent || hooks.noSnap) return; /* hooks.noSnap: tests (a peer that withholds) */ conn.snapSent = true; await send({ t: "SNAP", env: await makeSnap() }); return; }
          case "SNAP": {
            // red team R13-05: only the one snapshot this session asked for (SNAPW)
            if (!conn.snapAsked || conn.snapTaken) return failed({ code: "unsolicited_snap" });
            conn.snapTaken = true;
            try { conn.result.snap += 1; await takeSnap(m.env, conn); } catch (e) { return failed(e); }
            const r = await applyReady(conn); conn.result.applied += r.applied; for (const f of r.failures) await failed({ code: f });
            await sendHave(false); return;
          }
          case "SIG": return; // relayed signalling: step P6
          case "PING": await send({ t: "PONG", n: m.n }); return;
          case "PONG": return;
          case "BYE": return finish(m.code === "done" ? "done" : "peer_" + m.code, m.code === "done");
        }
      }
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

    /** Drop stored batches every active, non-stale roster device's signed HAVE already covers. → number dropped. */
    async function compactStore() {
      const R = await roster(); st = load(); const t = now(); const vecs = [];
      for (const [kid, m] of R.members) {
        if (m.status !== "active") continue;
        if (kid === me.kid) { vecs.push(st.vector); continue; }
        const p = st.peers && st.peers[kid];
        if (!p || !p.have) { if (m.nodes.size) return 0; continue; } // a device never heard from: keep everything
        if (t - (Number(p.seen) || 0) > staleMs) continue;
        vecs.push(p.have.vector);
      }
      let n = 0;
      for (const x of store.nodes()) { const low = Math.min(...vecs.map(v => num(v, x))); for (const s of store.seqs(x)) if (s <= low) { store.del(x, s); n++; } }
      return n;
    }
    const status = () => { st = load(); const withheld = {}; Object.keys(st.need || {}).forEach(n => { if (num(st.need, n) > vec(n)) withheld[n] = num(st.need, n); }); return { vector: Object.assign({}, st.vector), sealed: st.sealed, withheld, full: (st.full || []).length, store: { batches: store.size, bytes: store.bytes }, peers: Object.keys(st.peers || {}) }; };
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
