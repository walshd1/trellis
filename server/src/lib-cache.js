"use strict";
/**
 * The libraries this process wrote last, kept in memory per namespace (SRV-DATA-01), so a small write costs what it changes
 * rather than a parse, a serialisation and a diff of the whole library.
 *
 * An entry holds data.json as written: its top-level fields as JSON, and for tasks, projects and pages one buffer per record
 * (`"<id>":<record JSON>`, exactly the bytes JSON.stringify wrote), with the file's ETag and its stat (device, inode, size,
 * mtime). The store hands a reader or writer a working copy (working()): top-level fields parsed, and each collection an
 * object whose records are parsed on first access (an accessor that replaces itself with the parsed record, so the copy
 * behaves as a fresh JSON.parse: changes stay in the copy). A record nobody touched is still an accessor when the write is
 * serialised, so its bytes are reused and it is no change; only touched, new and removed records are serialised and diffed
 * (assemble()). The data.json file stays the whole library, written atomically (temp file, fsync, rename): only the work
 * around it changes.
 *
 * Validity: an entry is used only while data.json's stat is the one this process saw when it wrote it (src/store.js
 * readRaw), so a file written by anything else (a standby's copy, a cluster move, a restore, an edit by hand) is read again
 * from disk. Entries are made only from bytes this process wrote (JSON.stringify output), never from a file read from disk.
 * The cache is bounded by bytes (TRELLIS_SYNC_LIBRARY_CACHE_MB; 0 turns it off), least recently used first out.
 */
const { safeJsonParse } = require("./security");
const COLLS = new Set(["tasks", "projects", "pages"]);
const LAZY = new WeakMap(); // a collection of a working copy → {entry, ver, m, claimed}
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const omitted = v => v === undefined || typeof v === "function" || typeof v === "symbol";
const keyLen = id => Buffer.byteLength(JSON.stringify(id)) + 1;
/** A record's JSON from its buffer (`"<id>":<JSON>`). */
const recJson = (id, buf) => buf.toString("utf8", keyLen(id));
const B = s => Buffer.from(s);
const COMMA = B(","), CLOSE = B("}");

class Entry {
  constructor(order, top, colls, bytes, records) {
    this.order = order; // top-level keys in file order
    this.top = top; // key → value JSON (fields other than the record collections)
    this.colls = colls; // "tasks" | "projects" | "pages" → Map id → Buffer
    this.bytes = bytes; this.records = records;
    this.etag = null; this.stat = null; this.ver = 0;
    this.claimed = null; // a shared space's workspace every stored record carries (src/service.js claim), or null
  }
  /** Memory charged to the cache: the bytes (records may still point into the buffer they were cut from) and the maps. */
  cost() { return this.bytes * 2 + this.records * 120; }
  /** JSON of {settings, settingsMeta, settingsTombstones} as src/delta.js setOf makes it. */
  setJson() {
    const f = k => { const j = this.top.get(k); return j !== undefined && j.charCodeAt(0) === 0x7b ? j : "{}"; };
    return `{"settings":${f("settings")},"settingsMeta":${f("settingsMeta")},"settingsTombstones":${f("settingsTombstones")}}`;
  }
}

/* ---------- working copies ---------- */
function lazyColl(entry, m) {
  const o = {};
  for (const [id, buf] of m) {
    const put = v => { Object.defineProperty(o, id, { value: v, writable: true, enumerable: true, configurable: true }); };
    Object.defineProperty(o, id, { enumerable: true, configurable: true, get() { const v = safeJsonParse(recJson(id, buf)); put(v); return v; }, set: put });
  }
  LAZY.set(o, { entry, ver: entry.ver, m, claimed: null });
  return o;
}
/** A working copy of entry (see the header): the caller may change it freely. */
function working(entry) {
  const s = {};
  for (const k of entry.order) {
    const m = entry.colls.get(k);
    Object.defineProperty(s, k, { value: m ? lazyColl(entry, m) : safeJsonParse(entry.top.get(k)), writable: true, enumerable: true, configurable: true });
  }
  return s;
}
/** The current lazy state of a collection object, or null (a plain object, or a copy of an entry written since). */
function lazyOf(o) {
  const z = o !== null && typeof o === "object" ? LAZY.get(o) : undefined;
  return z && z.ver === z.entry.ver ? z : null;
}
/** Is o[id] a record of a working copy nobody has read or written yet (its stored bytes are its value)? With anyVersion, also
    in a copy of a version written over since (the record is then as it was in that version). */
function untouched(o, id, anyVersion = false) {
  if (!(anyVersion ? o !== null && typeof o === "object" && LAZY.has(o) : lazyOf(o))) return false;
  const d = Object.getOwnPropertyDescriptor(o, id);
  return !!(d && d.get);
}

/** The records of collection o as stored, without parsing them: Map id → record JSON (the bytes JSON.stringify wrote), or
    null when o is not a working copy of the current version. src/service.js mutate compares a write's tasks with it. */
function storedJson(o) {
  const z = lazyOf(o);
  return z ? new Map([...z.m].map(([id, buf]) => [id, recJson(id, buf)])) : null;
}

/* ---------- shared spaces (src/service.js claim) ---------- */
/** Do the untouched records of collection o all carry workspace w (so a claim needs to look at touched records only)? */
const claimedAs = (o, w) => { const z = lazyOf(o); return !!z && (z.claimed === w || z.entry.claimed === w); };
/** A claim went over every record of o and gave each workspace w. */
const markClaimed = (o, w) => { const z = lazyOf(o); if (z) z.claimed = w; };

/* ---------- serialising a write ---------- */
/**
 * The bytes of snapshot s, written from entry where s is entry's working copy (possibly changed): {parts, len, changes,
 * puts, order, top, records, claimed}. changes: "coll/id" → the record's new JSON (undefined: gone) for each record whose JSON
 * changed; puts: the entry's map updates to make once the file is written. null when s is not such a copy (a collection
 * replaced by a plain object, a copy of an older version, another format): the caller then serialises it whole.
 */
function assemble(s, entry) {
  if (!isObj(s) || s.format !== "trellis-sync") return null;
  for (const k of entry.colls.keys()) { const z = lazyOf(s[k]); if (!z || z.entry !== entry) return null; }
  const parts = []; let len = 0; const push = b => { parts.push(b); len += b.length; };
  const order = [], top = new Map(), changes = new Map(), puts = [];
  let records = 0, first = true;
  // a shared space's workspace every record still carries after this write (the entry's or a full claim's), else null
  let claimed;
  push(B("{"));
  for (const k of Object.keys(s)) {
    const v = s[k];
    if (omitted(v)) continue;
    const z = COLLS.has(k) ? lazyOf(v) : null;
    if (z) {
      if (z.entry !== entry) return null;
      const w = z.claimed || entry.claimed;
      claimed = claimed === undefined ? w : claimed === w ? w : null;
      push(B((first ? "" : ",") + JSON.stringify(k) + ":{")); first = false;
      const m = z.m; let n = 0, kept = 0;
      for (const id of Object.keys(v)) {
        const d = Object.getOwnPropertyDescriptor(v, id);
        let b = null;
        if (d.get) { b = m.get(id); kept++; } // untouched: the stored bytes
        else {
          const val = d.value; if (omitted(val)) continue;
          const j = JSON.stringify(val); if (j === undefined) continue;
          if (claimed && !(isObj(val) && val.workspaceId === claimed)) claimed = null;
          const old = m.get(id);
          if (old !== undefined) kept++;
          if (old !== undefined && recJson(id, old) === j) b = old;
          else { b = B(JSON.stringify(id) + ":" + j); changes.set(k + "/" + id, j); puts.push([m, id, b]); }
        }
        if (n++) push(COMMA);
        push(b); records++;
      }
      if (kept < m.size) for (const id of m.keys()) { const d = Object.getOwnPropertyDescriptor(v, id); if (!d || (!d.get && omitted(d.value))) { changes.set(k + "/" + id, undefined); puts.push([m, id, undefined]); } }
      push(CLOSE);
    } else {
      if (COLLS.has(k) && isObj(v)) return null; // a collection that is not this entry's copy: serialised whole
      const j = JSON.stringify(v); if (j === undefined) continue;
      top.set(k, j);
      push(B((first ? "" : ",") + JSON.stringify(k) + ":" + j)); first = false;
    }
    order.push(k);
  }
  push(CLOSE);
  return { parts, len, changes, puts, order, top, records, claimed: claimed || null };
}
/** After the file is written: entry becomes what assemble wrote (the working copies made before are now stale). */
function commit(entry, plan, etag, stat) {
  for (const [m, id, b] of plan.puts) { if (b === undefined) m.delete(id); else m.set(id, b); }
  entry.order = plan.order; entry.top = plan.top; entry.bytes = plan.len; entry.records = plan.records;
  entry.claimed = plan.claimed; entry.etag = etag; entry.stat = statOf(stat); entry.ver++;
  return entry;
}

/* ---------- an entry from bytes JSON.stringify wrote ---------- */
function skipString(buf, i) {
  for (let j = i + 1; ;) {
    const q = buf.indexOf(0x22, j); if (q < 0) return -1;
    let p = q - 1, bs = 0; while (p > i && buf[p] === 0x5c) { bs++; p--; }
    if (bs % 2 === 0) return q + 1;
    j = q + 1;
  }
}
function skipValue(buf, i) {
  const c = buf[i];
  if (c === 0x22) return skipString(buf, i);
  if (c === 0x7b || c === 0x5b) {
    let depth = 0;
    for (let j = i; j < buf.length;) {
      const x = buf[j];
      if (x === 0x22) { j = skipString(buf, j); if (j < 0) return -1; continue; }
      if (x === 0x7b || x === 0x5b) depth++;
      else if (x === 0x7d || x === 0x5d) { if (--depth === 0) return j + 1; }
      j++;
    }
    return -1;
  }
  let j = i; while (j < buf.length && buf[j] !== 0x2c && buf[j] !== 0x7d && buf[j] !== 0x5d) j++;
  return j > i ? j : -1;
}
/** An entry from buf (the output of JSON.stringify of a plain snapshot), or null. Records are views into buf. */
function scan(buf) {
  if (buf[0] !== 0x7b) return null;
  const order = [], top = new Map(), colls = new Map(); let records = 0, i = 1;
  if (buf[i] === 0x7d) i++;
  else for (;;) {
    if (buf[i] !== 0x22) return null;
    const ks = i; i = skipString(buf, i); if (i < 0) return null;
    const key = safeJsonParse(buf.toString("utf8", ks, i));
    if (buf[i++] !== 0x3a) return null;
    if (COLLS.has(key) && buf[i] === 0x7b) {
      const m = new Map(); i++;
      if (buf[i] === 0x7d) i++;
      else for (;;) {
        const rs = i; if (buf[i] !== 0x22) return null;
        i = skipString(buf, i); if (i < 0) return null;
        const id = safeJsonParse(buf.toString("utf8", rs, i));
        if (buf[i] !== 0x3a) return null;
        i = skipValue(buf, i + 1); if (i < 0) return null;
        m.set(id, buf.subarray(rs, i)); records++;
        if (buf[i] === 0x2c) { i++; continue; }
        if (buf[i] === 0x7d) { i++; break; }
        return null;
      }
      colls.set(key, m);
    } else {
      const vs = i; i = skipValue(buf, i); if (i < 0) return null;
      top.set(key, buf.toString("utf8", vs, i));
    }
    order.push(key);
    if (buf[i] === 0x2c) { i++; continue; }
    if (buf[i] === 0x7d) { i++; break; }
    return null;
  }
  if (i !== buf.length || top.get("format") !== '"trellis-sync"') return null;
  return new Entry(order, top, colls, buf.length, records);
}

/* ---------- the record view src/delta.js diffs against ---------- */
/** "coll/id" → record JSON (object records only, as src/delta.js recsOf), of entry with changes (from assemble) over it. */
class RecView {
  constructor(entry, changes = null) { this.e = entry; this.c = changes; }
  get(k) {
    let j;
    if (this.c && this.c.has(k)) j = this.c.get(k);
    else { const i = k.indexOf("/"); const m = this.e.colls.get(k.slice(0, i)); const id = k.slice(i + 1); const b = m && m.get(id); j = b === undefined ? undefined : recJson(id, b); }
    return j !== undefined && j.charCodeAt(0) === 0x7b ? j : undefined;
  }
  has(k) { return this.get(k) !== undefined; }
  *[Symbol.iterator]() {
    for (const [c, m] of this.e.colls) {
      if (!COLLS.has(c)) continue;
      for (const id of m.keys()) { const k = c + "/" + id; const j = this.get(k); if (j !== undefined) yield [k, j]; }
    }
    if (this.c) for (const [k, j] of this.c) {
      if (j === undefined || j.charCodeAt(0) !== 0x7b) continue;
      const i = k.indexOf("/"); const m = this.e.colls.get(k.slice(0, i));
      if (!m || !m.has(k.slice(i + 1))) yield [k, j];
    }
  }
  entries() { return this[Symbol.iterator](); }
  *keys() { for (const [k] of this) yield k; }
}

/* ---------- the cache ---------- */
const sameStat = (a, b) => !!a && !!b && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs;
const statOf = st => ({ dev: st.dev, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs });
class LibCache {
  constructor(maxBytes) { this.max = Math.max(0, Number(maxBytes) || 0); this.map = new Map(); this.used = 0; }
  get enabled() { return this.max > 0; }
  peek(ns) { return this.map.get(ns) || null; }
  touch(ns) { const e = this.map.get(ns); if (e) { this.map.delete(ns); this.map.set(ns, e); } }
  drop(ns) { const e = this.map.get(ns); if (e) { this.used -= e.charged; this.map.delete(ns); } }
  /** Keep entry as ns's (the newest), within the bound; one larger than the bound is not kept. */
  set(ns, entry) {
    this.drop(ns);
    const c = entry.cost(); if (!this.enabled || c > this.max) return;
    entry.charged = c; this.map.set(ns, entry); this.used += c;
    for (const [k, e] of this.map) { if (this.used <= this.max) break; this.used -= e.charged; this.map.delete(k); }
  }
  clear() { this.map.clear(); this.used = 0; }
}

module.exports = { LibCache, Entry, RecView, working, assemble, commit, scan, untouched, storedJson, claimedAs, markClaimed, lazyOf, sameStat, statOf, COLLS };
