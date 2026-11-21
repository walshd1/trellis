"use strict";
/**
 * The server's memory of a plain shared space (red team R8-01 / R8-02; app/CONTRACT.md "Shared spaces", content rules):
 * what it held and let go of, so the content rules (src/space-content.js) can tell a device's honest copy of it (another
 * member's writes the device got from the server earlier) from a forged one. Server-private, never served, not data.json:
 *   DATA_DIR/<ns>/grave.json {v: 1, p: {"coll/id": {r, t, at}}}: a record's last stored copy (r) when a tombstone (t) took
 *     it out of the stored copy (a delta push, a snapshot upload, a REST purge). A device that had not seen the purge may
 *     revive it with its own edit; the content rules check the push against this copy and the merge keeps its values.
 *     Dropped when the record is stored again, after the tombstone TTL (90 days), oldest first past MAX_P records / MAX_BYTES.
 *   DATA_DIR/<ns>/seen.json {v: 1, f: [fingerprint]}: the `_clk` entries the stored copy let go of, each with the value it
 *     described (src/space-content.js fingerprint): superseded by a newer write, collected (item and block tombstones), or
 *     purged with their record. A device that has not caught up may still carry one (an older version it trashed or
 *     restored whole, a tombstone the server has since collected): with the same value it is the server's own entry.
 *     The most recent MAX_SEEN (oldest first out).
 * Lost or bounded memory only makes the rules stricter (a write it would have admitted is refused 403 forged_clock); it never
 * admits more. Written under the namespace lock by src/delta.js onWrite, before data.json.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { atomicWrite } = require("./store");
const { fingerprint } = require("./space-content");

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const TTL = 90 * 864e5, MAX_P = 2000, MAX_BYTES = 4 * 1024 * 1024, MAX_SEEN = 50000;

function createGrave({ store, clock = () => new Date(), logger = null }) {
  const files = ns => ({ p: path.join(store.nsDir(ns), "grave.json"), s: path.join(store.nsDir(ns), "seen.json") });
  /* parsed files as last read or written, never changed in place (the namespace lock orders every reader and writer):
     file → {p} | {set} | null */
  const cache = new Map();
  const keep = (f, o) => { cache.delete(f); cache.set(f, o); while (cache.size > 32) cache.delete(cache.keys().next().value); };
  async function load(f, seenFile) {
    if (cache.has(f)) return cache.get(f);
    let o = null;
    try { o = JSON.parse(await fsp.readFile(f, "utf8")); } catch (e) { if (e.code !== "ENOENT" && logger) logger.warn("space memory unreadable", { err: String(e.message).slice(0, 200) }); }
    o = !isObj(o) || o.v !== 1 ? null : seenFile ? { set: new Set(Array.isArray(o.f) ? o.f.filter(x => typeof x === "string") : []) } : { p: isObj(o.p) ? o.p : {} };
    keep(f, o); return o;
  }
  /** The memory of a namespace: {p: {"coll/id": {r, t, at}}, seen: Set(fingerprint)} (read only; empty when none). */
  async function read(ns) {
    const fs = files(ns); const g = await load(fs.p, false), s = await load(fs.s, true);
    return { p: g ? g.p : {}, seen: s ? s.set : new Set() };
  }
  function fitP(p, now) {
    const ks = Object.keys(p).filter(k => { const x = p[k]; if (!isObj(x) || !isObj(x.r) || !(now - (Number(x.at) || 0) <= TTL)) { delete p[k]; return false; } return true; });
    ks.sort((a, b) => (Number(p[a].at) || 0) - (Number(p[b].at) || 0));
    const size = {}; let bytes = 0; for (const k of ks) { size[k] = JSON.stringify(p[k]).length + k.length; bytes += size[k]; }
    let n = ks.length; for (const k of ks) { if (n <= MAX_P && bytes <= MAX_BYTES) break; bytes -= size[k]; n--; delete p[k]; }
  }
  /**
   * Note one write of a space's namespace: before = Map("coll/id" → JSON) of the stored records before it, changed =
   * Map("coll/id" → JSON | undefined) of the records it changed, snap = the snapshot written. Writes what changed.
   */
  async function note(ns, before, changed, snap) {
    const tombs = isObj(snap && snap.tombstones) ? snap.tombstones : {};
    const gone = [], back = [], left = [];
    for (const [k, nj] of changed) {
      const oj = before.get(k); const i = k.indexOf("/"); const coll = k.slice(0, i), id = k.slice(i + 1);
      if (nj === undefined) { if (oj !== undefined && Number(tombs[id]) > 0) gone.push([k, oj, Number(tombs[id])]); }
      else if (oj === undefined) back.push(k);
      if (oj === undefined || oj === nj) continue;
      // the entries the stored copy let go of, with their values
      let o = null, n = null; try { o = JSON.parse(oj); n = nj === undefined ? null : JSON.parse(nj); } catch (e) { continue; }
      if (!isObj(o) || !isObj(o._clk)) continue;
      const mo = new Map(), mn = new Map();
      for (const key of Object.keys(o._clk)) {
        if (key === "@" || typeof o._clk[key] !== "string" || key.endsWith("$")) continue;
        const f = fingerprint(coll, id, o, key, mo);
        if (n && isObj(n._clk) && n._clk[key] === o._clk[key] && fingerprint(coll, id, n, key, mn) === f) continue; // still held
        left.push(f);
      }
    }
    const fs = files(ns); const now = clock().getTime();
    if (gone.length || back.length) {
      const g = await load(fs.p, false); const p = Object.assign({}, g ? g.p : {}); let ch = false;
      for (const k of back) if (Object.prototype.hasOwnProperty.call(p, k)) { delete p[k]; ch = true; }
      for (const [k, oj, t] of gone) { p[k] = { r: JSON.parse(oj), t, at: now }; ch = true; }
      if (ch) { fitP(p, now); await atomicWrite(fs.p, JSON.stringify({ v: 1, p })); keep(fs.p, { p }); }
    }
    if (left.length) {
      const s = await load(fs.s, true); const set = new Set(s ? s.set : []);
      for (const f of left) { set.delete(f); set.add(f); } // most recent last
      let arr = [...set]; if (arr.length > MAX_SEEN) arr = arr.slice(arr.length - MAX_SEEN);
      await atomicWrite(fs.s, JSON.stringify({ v: 1, f: arr })); keep(fs.s, { set: new Set(arr) });
    }
  }
  /** Forget the cached copies of a namespace (a deleted space). */
  const forget = ns => { const fs = files(ns); cache.delete(fs.p); cache.delete(fs.s); };
  return { read, note, forget };
}

module.exports = { createGrave };
