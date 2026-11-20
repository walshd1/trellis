/* Trellis delta sync, the device side (CONTRACT.md "Delta sync"; the server: server/src/delta.js, POST /v1/delta). Loaded
 * after js/crdt.js; a classic script and a CommonJS module (app/test/sync-delta-client.test.js drives it against the server).
 *
 * One run (TrellisDeltaSync.create(env).sync()):
 *   1. Checks that a delta exchange can describe what changed here: clocks on (js/crdt.js), no device meta "deltaSnap" (a
 *      write the op log could not describe), every op-log entry the server has not acknowledged still in the log (its
 *      sequence numbers follow on from the acknowledged one; device meta "oplogTrunc" names dropped entries), every entry in
 *      the delta format, a log epoch from the server. Otherwise: the snapshot exchange (env.snapshot(seq)), whose answer
 *      names the epoch and vector to continue from.
 *   2. Pushes the unacknowledged entries (at most CHUNK per request), the records whose chain of patches is broken here or
 *      that the server asked for (need) whole, and the settings keys changed since they were acknowledged, with this
 *      device's vector; applies what comes back in log order through Store.applyRemote (origin "remote": nothing is logged
 *      or uploaded again): lib/sync-delta.js incoming() per op (planApply's rule), the records the server merged otherwise
 *      (merged), settings keys (planApply's rule: a key changed here since is left for the next push), the records asked for
 *      (want: a patch for a version this device does not hold). A merge result the server does not have yet, or a record an
 *      interceptor changed on apply, is pushed whole in the next round.
 *   3. Acknowledges: the server's vector is kept, the op log is compacted up to the acknowledged sequence number.
 *   4. When nothing is left to push or fetch, compares a digest of every record with the server's (lib/sync-delta.js
 *      digest): a mismatch means divergence, and the snapshot exchange follows.
 * Fallbacks to the snapshot exchange: the server's answer {fallback: "epoch" | "truncated" | "gap" | "stale"}, a digest
 * mismatch, an older server without the endpoint (404: remembered for an hour), a request the server refuses as malformed or
 * too large (400 / 413), an encrypted sync space (409: the snapshot path asks for the passphrase), the checks of step 1.
 * After a snapshot exchange the vector is the one its answer names (PUT /v1/data?delta=<node>:<seq>), the op log is
 * acknowledged up to seq, and the settings keys it carried are acknowledged.
 *
 * State: device meta "deltaSync" {[key]: {epoch, vector, set: {key: signature}, full: ["coll/id"], unsupported?: ms}} per
 * server (key = provider and address).
 *
 *   TrellisDeltaSync.create({store, oplog, meta, node, key, request(body) → {json, bytes}, snapshot(seq) → {delta} | null,
 *     settings() → the synced settings, skip() → [keys not synced here], enabled() → bool, now?}) → {sync() → Promise<result>}
 *   result: {mode: "delta" | "snapshot", fallback?, rounds, pushed, applied, sent, received, digest?} */
"use strict";
const TrellisDeltaSync = (() => {
  const D = (typeof TrellisSyncDelta === "object" && TrellisSyncDelta) || require("../lib/sync-delta.js");
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../lib/sync-merge.js");
  const COLLS = ["tasks", "projects", "pages"];
  const CHUNK = 400, MAX_ROUNDS = 8, UNSUPPORTED_MS = 3600000;
  const J = v => JSON.stringify(v === undefined ? null : v);
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const KINDS = { patch: 1, rec: 1, purge: 1, full: 1 };
  const okEntry = e => plain(e) && Number.isInteger(e.seq) && e.seq > 0 && Array.isArray(e.ops) && e.ops.every(o => plain(o) && (o.coll === "settings" ? o.kind === "keys" : KINDS[o.kind]));

  function create(env) {
    const meta = env.meta, store = env.store, oplog = env.oplog;
    const now = () => (env.now ? env.now() : Date.now());
    const all = () => meta.get("deltaSync", {}) || {};
    const load = () => Object.assign({ epoch: null, vector: {}, set: {}, full: [] }, all()[env.key] || {});
    const save = st => { const a = Object.assign({}, all()); a[env.key] = st; meta.set("deltaSync", a); };
    const acked = st => Math.max(0, Number(st.vector[env.node]) || 0);

    /* ---------- settings ---------- */
    /** The settings as a snapshot would carry them now ({settings, settingsMeta, settingsTombstones}); persists the stamping
        bookkeeping as js/sync.js buildSnapshot does. */
    function settingsNow() {
      const m = Object.assign({}, meta.all ? meta.all() : {});
      ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits", "syncGroups"].forEach(k => { if (!(k in m)) m[k] = meta.get(k, undefined); });
      const r = SM.buildSnapshotFrom({ tasks: {}, projects: {}, pages: {}, settings: env.settings() || {} }, m, now());
      ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => meta.set(k, r.meta[k]));
      return r.snapshot;
    }
    /** Take a settings key the server holds ({v, m, t}): planApply's rule (a key changed here since stays for the next push),
        then trackAfterApply's bookkeeping for it. Returns true when applied. */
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
    const keyOf = (c, id) => c + "/" + id;
    const split = k => { const i = k.indexOf("/"); return [k.slice(0, i), k.slice(i + 1)]; };
    const committed = k => { const [c, id] = split(k); return store.committed(c, id); };
    /** Records to push whole: chains of patches broken here (a remote apply or an unlogged write in between), "full" ops,
        and the ones carried over (st.full, need). */
    function wholeRecords(entries, extra) {
      const per = new Map(); const out = new Map();
      entries.forEach(e => e.ops.forEach(op => { if (op.coll === "settings") return; const k = keyOf(op.coll, op.id); if (!per.has(k)) per.set(k, []); per.get(k).push(op); }));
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
      return [...out.entries()].map(([k, x]) => { const [coll, id] = split(k); const cj = committed(k); return cj === undefined ? Object.assign({ coll, id, rec: null }, x.tomb ? { tomb: x.tomb } : {}) : { coll, id, rec: JSON.parse(cj) }; });
    }
    /** Apply the server's answer: entries in order, then the records sent back whole and the ones asked for. Returns the
        records to push whole next (merge results the server lacks, records changed on apply) and those that need fetching. */
    function applyAnswer(res, pushedSettings) {
      const view = new Map(); // key -> JSON as it will be after this answer (undefined: gone)
      const cur = k => (view.has(k) ? view.get(k) : committed(k));
      const writes = new Map(); const later = new Set(), unresolved = new Set(); const patch = {}; let nset = 0;
      const set = (k, rec, del) => { view.set(k, del ? undefined : J(rec)); writes.set(k, del ? { del } : { rec }); };
      const take = (k, coll, rec, merge) => {
        const cj = cur(k); const L = cj === undefined ? undefined : JSON.parse(cj);
        let m = merge && L ? SM.pickRecord(L, rec, coll) : rec;
        if (coll === "tasks" && L) m = SM.withTime(m, L);
        if (J(m) !== J(rec)) later.add(k); // the server lacks this result: push it whole
        set(k, m);
      };
      for (const e of res.entries || []) {
        if (e.st) Object.entries(e.st).forEach(([k, p]) => { if (takeSetting(k, p, patch, pushedSettings)) nset++; });
        for (const op of e.ops || []) {
          const k = keyOf(op.coll, op.id); const cj = cur(k);
          const d = D.incoming(op.coll, op, cj);
          if (d.act === "put") take(k, op.coll, d.rec, false);
          else if (d.act === "merge") take(k, op.coll, d.rec, true);
          else if (d.act === "delete") set(k, null, { id: op.id, deletedAt: d.at });
          else if (d.act === "unresolved") unresolved.add(k);
        }
      }
      for (const m of (res.merged || []).concat(res.wanted || [])) {
        const k = keyOf(m.coll, m.id); unresolved.delete(k);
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
      // a record an interceptor changed on apply differs from the server's: push it whole
      writes.forEach((w, k) => { if (!w.del && committed(k) !== J(w.rec)) later.add(k); });
      return { later, unresolved, applied: writes.size, settings: nset };
    }
    /** The digest of every record here (lib/sync-delta.js digest), and the bytes a snapshot of them would take. */
    function localDigest() {
      let d = D.DIGEST0, bytes = 0;
      COLLS.forEach(c => (store.committedIds(c) || []).forEach(id => { const j = store.committed(c, id); if (j === undefined) return; bytes += j.length; d = D.digestAdd(d, c, id, j); }));
      return { digest: d, bytes };
    }

    /* ---------- a run ---------- */
    async function snapshotRun(st, why, res) {
      const seq = Math.max(0, Number(meta.get("oplogSeq", 0)) || 0);
      const settings = settingsNow(); // the settings the snapshot carries (stamped the same way)
      const r = await env.snapshot(seq);
      const d = r && r.delta;
      st = load(); // the snapshot run may have changed other state
      if (d && d.epoch && plain(d.vector)) {
        st.epoch = d.epoch; st.vector = Object.assign({}, d.vector); if ((Number(st.vector[env.node]) || 0) < seq) st.vector[env.node] = seq;
        st.set = {}; SM.SYNC_KEYS.forEach(k => { if (settings.settings[k] !== undefined) st.set[k] = D.settingsSig(D.settingsPart(settings, k)); });
        st.full = [];
      } else { st.epoch = null; st.vector = {}; }
      save(st);
      if (meta.get("deltaSnap", false)) meta.set("deltaSnap", false);
      await compactTo(seq);
      return Object.assign({ mode: "snapshot", fallback: why, rounds: 0, pushed: 0, applied: 0, sent: 0, received: 0 }, res || {}, { result: r });
    }
    async function compactTo(seq) {
      const es = await oplog.read(); let mark = "";
      es.forEach(e => { if ((Number(e.seq) || Infinity) <= seq || !Number.isInteger(e.seq)) mark = e.id > mark ? e.id : mark; });
      if (mark) await oplog.compact(mark);
    }

    async function sync() {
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
      const out = { mode: "delta", rounds: 0, pushed: 0, applied: 0, settings: 0, sent: 0, received: 0 };
      let full = new Set(st.full || []), want = new Set(), more = false;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        st = load(); const a = acked(st);
        entries = await oplog.read(); pending = entries.filter(e => e.seq > a);
        if (!pending.every(okEntry)) return snapshotRun(st, "format", out);
        if (pending.length && pending[0].seq !== a + 1) return snapshotRun(st, "oplogTrunc", out);
        const chunk = pending.slice(0, CHUNK).map(e => ({ id: e.id, at: e.at, node: e.node, seq: e.seq, ops: e.ops.filter(o => o.coll !== "settings") }));
        const whole = wholeRecords(chunk, full);
        const sn = settingsNow(); const settings = {};
        SM.SYNC_KEYS.forEach(k => { if (sn.settings[k] === undefined) return; const p = D.settingsPart(sn, k); if (st.set[k] !== D.settingsSig(p)) settings[k] = p; });
        const quiet = !chunk.length && !whole.length && !Object.keys(settings).length && !want.size;
        if (quiet && round > 0 && !more) break;
        const body = { v: 1, node: env.node, epoch: st.epoch, vector: st.vector, entries: chunk, full: whole, settings, want: [...want].map(k => { const [coll, id] = split(k); return { coll, id }; }), digest: true };
        let r;
        try { r = await env.request(body); }
        catch (e) {
          const s = e && e.status;
          if (s === 404) { st.unsupported = now(); save(st); return snapshotRun(st, "unsupported", out); }
          if (s === 400 || s === 413 || s === 409) return snapshotRun(st, s === 409 ? "encrypted" : "refused", out);
          throw e;
        }
        out.rounds++; out.sent += r.sent || J(body).length; out.received += r.bytes || J(r.json).length;
        const res = r.json || {};
        if (res.fallback) return snapshotRun(st, res.fallback, out);
        if (res.need) { res.need.forEach(n => full.add(keyOf(n.coll, n.id))); continue; }
        if (!res.ok) throw { code: "tool_error", message: "The sync server's delta answer was not understood." };
        // acknowledged: what this push carried
        out.pushed += res.applied || 0;
        whole.forEach(w => full.delete(keyOf(w.coll, w.id)));
        const got = applyAnswer(res, settings);
        out.applied += got.applied; out.settings += got.settings;
        got.later.forEach(k => full.add(k)); want = got.unresolved; more = !!res.more;
        st = load(); st.epoch = res.epoch; st.vector = Object.assign({}, res.vector);
        Object.keys(settings).forEach(k => { if (!res.mergedSettings || !res.mergedSettings[k]) st.set[k] = D.settingsSig(settings[k]); });
        Object.entries(res.mergedSettings || {}).forEach(([k, p]) => { st.set[k] = D.settingsSig(p); });
        Object.entries((res.entries || []).reduce((o, e) => Object.assign(o, e.st || {}), {})).forEach(([k, p]) => { const sn2 = (env.settings() || {})[k]; if (J(sn2) === J(p.v)) st.set[k] = D.settingsSig(p); });
        st.full = [...full]; save(st);
        await compactTo(acked(st));
        // nothing left: compare digests (divergence means a snapshot exchange)
        const left = (await oplog.read()).some(e => e.seq > acked(st));
        if (!left && !full.size && !want.size && !more && res.digest) {
          const ld = localDigest(); out.snapshotBytes = ld.bytes;
          if (ld.digest !== res.digest) return snapshotRun(st, "digest", out);
          out.digest = ld.digest; break;
        }
      }
      return out;
    }
    return { sync, localDigest, state: load };
  }
  return { create, CHUNK };
})();
if (typeof module === "object" && module) module.exports = TrellisDeltaSync;
