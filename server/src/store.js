"use strict";
/**
 * File storage. One directory per namespace (sha256 of the bearer token):
 *   DATA_DIR/<ns>/data.json        the merged snapshot
 *   DATA_DIR/<ns>/attachments/...  attachment files
 *   DATA_DIR/_secrets.json         hashed path/capture secrets -> namespace
 * Writes go to a temp file, are fsynced, then renamed over the target (atomic on
 * POSIX filesystems). A per-key in-process mutex serialises writers.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { emptySnapshot } = require("./merge");
const { requestGuard, requestContext, safeJsonParse } = require("./security");
const { noteWrite, noteDelete } = require("./ha-feed"); // replication change feed (package n-ha)
const LC = require("./lib-cache"); // the libraries this process wrote last, in memory (SRV-DATA-01)
const { lockKey, isLockKey } = require("./lock-keys"); // the lock names (SRV-18)

const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
const randomSecret = (prefix, bytes = 24) => prefix + crypto.randomBytes(bytes).toString("base64url");
/** Note on the request's context that it changed stored data (a cluster node then never replays it elsewhere after a move:
    src/cluster/node.js). */
const markWrote = () => { const c = requestContext.getStore(); if (c) c.wrote = true; };
const etagOf = text => `"${sha256(text).slice(0, 32)}"`;

async function atomicWrite(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fh = await fsp.open(tmp, "w", 0o600);
  let st;
  try { await fh.writeFile(data); await fh.sync(); st = await fh.stat(); } finally { await fh.close(); }
  await fsp.rename(tmp, file);
  noteWrite(file); // a standby pulls it (src/ha-feed.js)
  for (const h of writeHooks) { try { h(file); } catch (e) { /* a listener never fails a write */ } }
  return st; // the written file's stat (a rename keeps its inode, size and mtime)
}
/** The ETag of bytes buf (the same as etagOf of their text), hashed off the event loop. */
async function etagOfBytes(buf) {
  const d = Buffer.from(await crypto.webcrypto.subtle.digest("SHA-256", buf));
  return `"${d.toString("hex").slice(0, 32)}"`;
}
/* Listeners of atomic writes (a cluster node follows _published.json and _spaces.json: src/cluster/node.js); onWrite(fn) →
   a function that removes it. */
const writeHooks = new Set();
const onWrite = fn => { writeHooks.add(fn); return () => writeHooks.delete(fn); };

class Store {
  /** opts.maxDataBytes: size budget of one namespace's data.json (wave 11, red team SRV2-03); 0 / unset = no budget. */
  /** opts.secretsJournalMin: entries from which secret changes go to the journal (see "secrets" below; default 5000). */
  /** opts.libraryCacheBytes: memory for the libraries kept parsed between writes (src/lib-cache.js); 0 = none. */
  constructor(dataDir, { maxDataBytes = 0, secretsJournalMin = 5000, libraryCacheBytes = 0 } = {}) {
    this.dataDir = dataDir;
    this.libCache = new LC.LibCache(libraryCacheBytes);
    this.maxDataBytes = Number(maxDataBytes) > 0 ? Number(maxDataBytes) : 0;
    this.locks = new Map();
    this.secrets = null; // lazy-loaded {hash: entry}
    this.byNs = new Map(); this.journalLines = 0;
    this.journalMin = Number.isFinite(Number(secretsJournalMin)) ? Number(secretsJournalMin) : 5000;
    /* cluster mode (src/cluster/node.js) sets clusterGuard(ns, "read" | "write") (async: waits while ns is frozen for a
       move, throws once it moved away) and clusterAway(ns) (sync: the error for a namespace this node does not serve, or
       null); outside a cluster both stay null and nothing changes */
    this.clusterGuard = null; this.clusterAway = null;
    /* warm standby with a witness (src/ha.js): writeGuard(ns) throws (503 no_lease) unless this server holds the write lease
       right now; checked again when a write commits, because the lease may have run out since the request passed the gate */
    this.writeGuard = null;
    /* shared spaces (src/spaces.js, WS4 G9): e2eNs(ns) → true for an end-to-end encrypted space's namespace; update() then
       refuses (409 encrypted) a snapshot that is not a sealed envelope, whoever writes it */
    this.e2eNs = null;
    /** @type {null | ((ns: string) => Promise<number | null>)} hosted mode: a library's own data.json budget (maxDataOf) */
    this.maxDataFor = null;
    /* delta sync (src/service.js sets it when TRELLIS_SYNC_DELTA is on): {onWrite, writeOnly} feeds the change log of every
       data.json write (src/delta.js) */
    this.deltaHook = null;
    /* a node in a cluster (src/cluster/node.js): onSecrets(changes) hears every change to the secrets map; it never fails
       a write */
    this.onSecrets = null;
    /* named extension points for secrets (clean code audit SRV-03), run in order of registration: secretOptions(ns, kind,
       opts) → opts before a secret is made (app.js: the recovery, device and library tags); onSecretCreated(ns, kind, opts,
       {secret, entry}) and onSecretRevoked(ns, kind, id, count) after (security.js: the audit line; bus/wire.js: the
       cluster cache invalidation). secretFilter(entry) → entry or null narrows each lookupSecret hit (src/untied-tokens.js:
       a legacy token past its lifetime is unknown); onSecretsChanged(changes, olds) runs after each persistSecrets, olds
       being the entries the changes replaced (src/accounts.js: the libraries of accounts). A hook that throws fails the
       call. Register with the methods of the same names. */
    this.secretHooks = { options: [], created: [], revoked: [], filters: [], changed: [] };
    /* onUpdated(ns, result) runs, in order of registration, after each update() that resolves (src/push-hooks.js: the
       outgoing webhooks of every write path); a hook that throws fails the call */
    this.updateHooks = [];
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }

  /** Run fn while holding the mutex for `key`; calls on the same key run one at a time. key comes from src/lock-keys.js
   * (lockKey(kind, id) or a GLOBAL name): any other key is refused, so a misspelt one cannot quietly skip the lock. */
  withLock(key, fn) {
    if (!isLockKey(key)) return Promise.reject(new Error("withLock: unknown lock key " + JSON.stringify(String(key)).slice(0, 80)));
    const prev = this.locks.get(key) || Promise.resolve();
    const run = prev.then(() => fn());
    const tail = run.catch(() => {});
    this.locks.set(key, tail);
    tail.then(() => { if (this.locks.get(key) === tail) this.locks.delete(key); });
    return run;
  }

  nsDir(ns) {
    if (!/^[a-f0-9]{64}$/.test(ns)) throw new Error("bad namespace");
    if (this.clusterAway) { const err = this.clusterAway(ns); if (err) throw err; } // moved away or moving in (cluster mode)
    return path.join(this.dataDir, ns);
  }
  dataFile(ns) { return path.join(this.nsDir(ns), "data.json"); }
  attachmentsDir(ns) { return path.join(this.nsDir(ns), "attachments"); }

  /** @returns {Promise<{snapshot: object, etag: string, exists: boolean}>} */
  read(ns) { return this._guarded(ns, "read", () => this.readRaw(ns)); }
  /** read without the cluster guard (update holds the namespace lock and has checked it already). */
  async readRaw(ns) {
    const file = this.dataFile(ns);
    // the copy this process wrote last, while data.json is still that file (src/lib-cache.js): a working copy of it
    const ent = this.libCache.peek(ns);
    if (ent) {
      let st = null; try { st = await fsp.stat(file); } catch (e) { st = null; }
      if (st && LC.sameStat(st, ent.stat) && this.libCache.peek(ns) === ent) {
        this.libCache.touch(ns);
        // [entry]: the version read (src/store.js update); recs / setJson: the records and settings before a write, for the
        // delta log's diff (src/delta.js before)
        const r = { snapshot: LC.working(ent), etag: ent.etag, exists: true, bytes: ent.bytes };
        return Object.defineProperties(r, { entry: { value: ent }, ver: { value: ent.ver }, recs: { value: new LC.RecView(ent) }, setJson: { value: ent.setJson() } });
      }
      this.libCache.drop(ns);
    }
    try {
      const buf = await fsp.readFile(file);
      const text = buf.toString("utf8");
      // text: the file as read (not enumerable), for the delta log's diff of what a writer changed (src/delta.js)
      return Object.defineProperty({ snapshot: JSON.parse(text), etag: await etagOfBytes(buf), exists: true, bytes: buf.length }, "text", { value: text });
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      const snapshot = emptySnapshot(0);
      return { snapshot, etag: etagOf(JSON.stringify(snapshot)), exists: false, bytes: 0 };
    }
  }

  /** @returns {Promise<string>} the new etag */
  async write(ns, snapshot) {
    const text = JSON.stringify(snapshot);
    this.libCache.drop(ns);
    await atomicWrite(this.dataFile(ns), text);
    return etagOf(text);
  }
  /** Forget the in-memory copy of ns (src/lib-cache.js; a stat check catches any other writer of data.json too). */
  forgetLibrary(ns) { this.libCache.drop(ns); }

  /** The data.json budget of ns: its own (hosted mode: the account's plan, through maxDataFor = async ns → bytes | null,
      set by src/accounts.js) when one is given (0 = none), else maxDataBytes. */
  async maxDataOf(ns) {
    if (this.maxDataFor) { let b = null; try { b = await this.maxDataFor(ns); } catch (e) { b = null; } if (Number.isFinite(b) && b >= 0) return b; }
    return this.maxDataBytes;
  }

  /** read -> mutate -> write under the namespace lock. mutate may return {snapshot, result, write:false}.
      A write that would make data.json larger than maxDataBytes (and larger than it already is: a namespace over the
      budget can still shrink) is refused with 507 and nothing is written. This covers every writer: snapshot uploads,
      encrypted envelopes, REST, capture, e-mail in, webhooks, CalDAV, MCP. */
  update(ns, mutate) {
    const done = this._update(ns, mutate), H = this.updateHooks;
    return H.length ? done.then(async r => { for (const f of H) await f(ns, r); return r; }) : done;
  }
  /** Register fn(ns, result), awaited after each update() that resolves. */
  onUpdated(fn) { this.updateHooks.push(fn); }
  _update(ns, mutate) {
    // a move's write pause or a namespace moved away (cluster mode) is checked before the lock (see _guarded)
    return this._guarded(ns, "write", () => this.withLock(lockKey("ns", ns), async () => {
      await requestGuard(ns); // a shared-space member's request re-checks its membership under the lock (src/spaces.js)
      const cur = await this.readRaw(ns);
      const out = await mutate(cur);
      if (this.writeGuard && out && (out.write !== false || out.deltaWrite)) this.writeGuard(ns); // the lease, at commit time
      if (!out || out.write === false) {
        if (out && out.deltaWrite && this.deltaHook) await this.deltaHook.writeOnly(ns, out.deltaWrite, cur); // the delta log alone (src/delta.js)
        return Object.assign({ etag: cur.etag }, out);
      }
      if (this.e2eNs && this.e2eNs(ns) && !(out.snapshot && out.snapshot.format === "trellis-sync-enc")) {
        const err = new Error("this space is end-to-end encrypted: the server stores no plain copy of its library");
        err.status = 409; err.extra = { error: err.message, code: "encrypted", encrypted: true };
        throw err;
      }
      // SRV-DATA-01: a working copy of the library this process wrote last is written from its stored bytes, serialising
      // only the records the writer touched (src/lib-cache.js); anything else is serialised whole
      const ent = cur.entry && cur.ver === cur.entry.ver && this.libCache.peek(ns) === cur.entry ? cur.entry : null;
      const plan = ent ? LC.assemble(out.snapshot, ent) : null;
      const bytes = plan ? plan.len : null;
      const max = await this.maxDataOf(ns);
      const over = n => max && n > max && n > (cur.bytes || 0);
      const refuse = () => {
        const err = new Error(`the synced library would pass this server's limit of ${max} bytes per sync space`);
        err.status = 507; err.extra = { error: err.message, maxDataBytes: max };
        return err;
      };
      if (plan && over(bytes)) throw refuse();
      const buf = plan ? Buffer.concat(plan.parts, plan.len) : Buffer.from(JSON.stringify(out.snapshot));
      if (!plan && over(buf.length)) throw refuse();
      const etag = await etagOfBytes(buf);
      // delta sync (src/delta.js): the change goes into the namespace's delta log first, then data.json (a log whose etag is
      // not data.json's is reset, so a crash in between makes devices fall back to the snapshot exchange, never miss a change)
      // info: the records the write changed (from the plan), so the log is not a diff of every record
      const info = plan ? { before: cur.recs, after: new LC.RecView(ent, plan.changes), changes: plan.changes } : null;
      const delta = this.deltaHook ? await this.deltaHook.onWrite(ns, cur, out, etag, info) : null;
      let st;
      try { st = await atomicWrite(this.dataFile(ns), buf); } catch (e) { this.libCache.drop(ns); throw e; }
      markWrote();
      this.remember(ns, plan ? LC.commit(ent, plan, etag, st) : null, buf, out.snapshot, etag, st);
      return Object.assign({}, out, { etag, delta });
    }));
  }

  /** Keep what was just written to ns in the library cache: the entry a plan committed, else one cut from the bytes written
      (a plain snapshot small enough to keep; never an encrypted one). */
  remember(ns, committed, buf, snapshot, etag, st) {
    const c = this.libCache;
    if (!c.enabled) return;
    if (committed) { c.set(ns, committed); return; }
    c.drop(ns);
    if (!snapshot || snapshot.format !== "trellis-sync" || buf.length * 2 > c.max) return;
    const ent = LC.scan(buf); if (!ent) return;
    ent.etag = etag; ent.stat = LC.statOf(st);
    c.set(ns, ent);
  }

  /* ---------- secrets (capture tokens, calendar / MCP / broker path secrets) ----------
     Kept in memory as {hash: entry} with a per-namespace index (byNs: ns → Set of hashes), so a lookup by namespace or
     id never walks every entry (package o-scale: a node with many libraries). On disk: DATA_DIR/_secrets.json (the
     whole map) and, once the map holds TRELLIS_SYNC_SECRETS_JOURNAL_MIN entries or more (default 5000), an append-only
     journal DATA_DIR/_secrets.journal (one JSON line per change: {h, e} with e null for a removal, fsynced) folded back
     into _secrets.json when it grows past an eighth of the map (at least 1000 lines). A small server never writes the
     journal: it rewrites _secrets.json as before, and a data directory from before this change reads unchanged. */
  secretsFile() { return path.join(this.dataDir, "_secrets.json"); }
  secretsJournal() { return path.join(this.dataDir, "_secrets.journal"); }
  async loadSecrets() {
    if (this.secrets) return this.secrets;
    let all = {};
    try { all = safeJsonParse(await fsp.readFile(this.secretsFile(), "utf8"), { maxBytes: 1 << 30, maxNodes: 1e8 }); } catch (e) { if (e.code !== "ENOENT") throw e; all = {}; }
    let lines = 0;
    try {
      const text = await fsp.readFile(this.secretsJournal(), "utf8");
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        let j; try { j = safeJsonParse(line, { maxDepth: 8 }); } catch (e) { continue; } // a torn last line (a crash mid-append): skipped
        if (!j || typeof j.h !== "string" || !/^[a-f0-9]{64}$/.test(j.h)) continue;
        if (j.e && typeof j.e === "object") all[j.h] = j.e; else delete all[j.h];
        lines++;
      }
    } catch (e) { if (e.code !== "ENOENT") throw e; }
    const byNs = new Map();
    for (const [h, e] of Object.entries(all)) { if (!e || typeof e.ns !== "string") continue; let set = byNs.get(e.ns); if (!set) byNs.set(e.ns, set = new Set()); set.add(h); }
    if (this.secrets) return this.secrets; // another load finished first
    this.byNs = byNs; this.journalLines = lines; this.secrets = all;
    return all;
  }
  /** Entries of ns (optionally of one kind) as [hash, entry] pairs, from the per-namespace index. */
  secretsOf(ns, kind = null) {
    const set = this.byNs && this.byNs.get(ns); if (!set) return [];
    const out = []; for (const h of set) { const e = this.secrets[h]; if (e && (kind === null || e.kind === kind)) out.push([h, e]); }
    return out;
  }
  /** Apply changes ([hash, entry | null]) to the map and its index, then make them durable (journal or whole file). The
      caller holds the "secrets" lock. onSecrets (a node in a cluster, src/cluster/node.js) hears every change. */
  async persistSecrets(changes) {
    if (!changes.length) return;
    const all = this.secrets, H = this.secretHooks.changed;
    const olds = H.length ? changes.map(([h]) => all[h] || null) : null;
    for (const [h, e] of changes) {
      const old = all[h];
      if (old && this.byNs.has(old.ns)) { const s = this.byNs.get(old.ns); s.delete(h); if (!s.size) this.byNs.delete(old.ns); }
      if (e) { all[h] = e; let s = this.byNs.get(e.ns); if (!s) this.byNs.set(e.ns, s = new Set()); s.add(h); } else delete all[h];
    }
    const n = Object.keys(all).length;
    const min = Number.isFinite(this.journalMin) ? this.journalMin : 5000;
    if (n >= min || this.journalLines > 0) {
      const text = changes.map(([h, e]) => JSON.stringify({ h, e: e || null })).join("\n") + "\n";
      const f = this.secretsJournal();
      const fh = await fsp.open(f, "a", 0o600);
      try { await fh.appendFile(text); await fh.sync(); } finally { await fh.close(); }
      this.journalLines += changes.length;
      noteWrite(f);
      if (this.journalLines > Math.max(1000, n / 8) || n < min) await this.compactSecrets();
    } else await atomicWrite(this.secretsFile(), JSON.stringify(all));
    markWrote();
    if (this.onSecrets) { try { this.onSecrets(changes); } catch (e) { /* a listener never fails a write */ } }
    for (const f of H) await f(changes, olds);
  }
  /** Register fn(changes, olds), awaited after each persistSecrets that wrote something. */
  onSecretsChanged(fn) { this.secretHooks.changed.push(fn); }
  /** Register fn(entry) → entry or null, applied to each lookupSecret hit in order (null: unknown). */
  secretFilter(fn) { this.secretHooks.filters.push(fn); }
  /** Fold the journal into _secrets.json (written whole, atomically) and remove it. A crash in between replays the journal
      over a map that already holds its changes: the same result. */
  async compactSecrets() {
    await atomicWrite(this.secretsFile(), JSON.stringify(this.secrets));
    try { await fsp.unlink(this.secretsJournal()); noteDelete(this.secretsJournal()); } catch (e) { if (e.code !== "ENOENT") throw e; }
    this.journalLines = 0;
  }
  /** Look up a presented secret. Secrets are stored only as sha256 hashes. */
  async lookupSecret(plain) {
    if (typeof plain !== "string" || plain.length < 16 || plain.length > 256) return null;
    const all = await this.loadSecrets();
    const hit = all[sha256(plain)];
    let e = hit ? Object.assign({}, hit) : null;
    for (const f of this.secretHooks.filters) { if (!e) break; e = await f(e); }
    return e || null;
  }
  /**
   * Create a secret of `kind` for `ns`. With `replace`, earlier secrets of that kind are
   * revoked (one live calendar feed / MCP URL / broker URL per namespace). `secret`: a secret the
   * caller made (the recovery-phrase sign-in token, wave G) instead of a random one; refused (409)
   * when another entry already has it.
   */
  createSecret(ns, kind, opts = {}) {
    const H = this.secretHooks;
    for (const f of H.options) opts = f(ns, kind, opts);
    const made = this._createSecret(ns, kind, opts); // called at once: a writer that passed the guard queues on the lock now
    return H.created.length ? made.then(async r => { for (const f of H.created) await f(ns, kind, opts, r); return r; }) : made;
  }
  /** Register fn(ns, kind, opts) → opts, run before each createSecret. */
  secretOptions(fn) { this.secretHooks.options.push(fn); }
  /** Register fn(ns, kind, opts, {secret, entry}), awaited after each createSecret. */
  onSecretCreated(fn) { this.secretHooks.created.push(fn); }
  /** Register fn(ns, kind, id, count), awaited after each revokeSecret (count may be 0). */
  onSecretRevoked(fn) { this.secretHooks.revoked.push(fn); }
  _createSecret(ns, kind, { label = null, replace = false, prefix = "ts_", max = 0, extra = null, bytes = 24, secret: given = null } = {}) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const mine = this.secretsOf(ns, kind);
      const changes = [];
      if (replace) mine.forEach(([h]) => changes.push([h, null]));
      else if (max && mine.length >= max) { const err = new Error(`limit of ${max} reached`); err.status = 409; throw err; }
      const secret = given || randomSecret(prefix, bytes);
      if (given && all[sha256(given)]) { const err = new Error("that secret is in use"); err.status = 409; throw err; }
      const entry = Object.assign({ id: crypto.randomUUID(), ns, kind, label: label ? String(label).slice(0, 100) : null, createdAt: new Date().toISOString() }, extra || {}); // extra: API token scopes / projects / expiresAt (wave 9)
      changes.push([sha256(secret), entry]);
      await this.persistSecrets(changes);
      return { secret, entry };
    }));
  }
  async listSecrets(ns, kind) {
    await this.loadSecrets();
    return this.secretsOf(ns, kind).map(([, e]) => e).map(({ id, label, createdAt, scopes, projects, expiresAt, lastUsedAt }) => Object.assign({ id, label, createdAt }, scopes ? { scopes, projects: projects || [], expiresAt: expiresAt || null } : {}, lastUsedAt ? { lastUsedAt } : {}));
  }
  /** Revoke every secret created through ns's recovery-phrase sign-in (entries tagged viaRecovery = ns by app.js
   * tagRecoverySecrets, whatever their kind or namespace). Returns the number removed. */
  revokeViaRecovery(ns) { return this.revokeWhere(e => e.viaRecovery === ns, ns); }
  /** Revoke every secret whose field `field` equals value (viaDevice = "<ns>:<device id>": what a removed device created,
   * src/devices.js). Returns the number removed. */
  revokeVia(field, value) { return this.revokeWhere(e => e[field] === value, typeof value === "string" && /^[a-f0-9]{64}:/.test(value) ? value.slice(0, 64) : null); }
  /** Remove every entry pred accepts (a scan of the whole map: removals by tag are rare) → the number removed. */
  revokeWhere(pred, ns = null) {
    const run = () => this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const changes = [];
      for (const [h, e] of Object.entries(all)) if (pred(e)) changes.push([h, null]);
      await this.persistSecrets(changes);
      return changes.length;
    });
    return ns ? this._guarded(ns, "write", run) : run();
  }
  /** The hash of ns's secret of kind and id, or undefined. */
  findSecret(ns, kind, id) { const hit = this.secretsOf(ns, kind).find(([, e]) => e.id === id); return hit ? hit[0] : undefined; }
  /** Merge patch into ns's secret of kind and id (the hash stays) → the updated entry, or null when there is none. */
  updateSecret(ns, kind, id, patch) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const h = this.findSecret(ns, kind, id);
      if (!h) return null;
      const e = Object.assign({}, all[h], patch, { ns, kind, id });
      await this.persistSecrets([[h, e]]);
      return Object.assign({}, e);
    }));
  }
  /** Turn ns's secret of kind and id into kind newKind under the same hash, with patch merged in (a removed device's
   * tombstone: its credential keeps answering "removed", never authenticates) → the old entry, or null. */
  retireSecret(ns, kind, id, newKind, patch = {}) { return this.retireSecrets(ns, kind, [id], newKind, patch).then(m => m.get(id) || null); }
  /** retireSecret for several ids in one write → Map of id → the old entry (ids with no such secret are left out). */
  retireSecrets(ns, kind, ids, newKind, patch = {}) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      const all = await this.loadSecrets(), olds = new Map(), changes = [];
      for (const id of new Set(ids)) {
        const h = this.findSecret(ns, kind, id);
        if (!h) continue;
        const old = Object.assign({}, all[h]);
        olds.set(id, old); changes.push([h, Object.assign({ id, ns, kind: newKind, label: old.label || null, createdAt: old.createdAt }, patch)]);
      }
      if (changes.length) await this.persistSecrets(changes);
      return olds;
    }));
  }
  /** Move ns's secret of kind and id to the hash of a new secret (a device's new credential after a key rotation); the old
   * hash stops working at once. → true, or false when there is no such entry or the new secret is taken. */
  rekeySecret(ns, kind, id, secret) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const h = this.findSecret(ns, kind, id);
      const nh = sha256(secret);
      if (!h || (all[nh] && nh !== h)) return false;
      const e = Object.assign({}, all[h], { rekeyedAt: new Date().toISOString() });
      await this.persistSecrets(nh === h ? [[h, e]] : [[h, null], [nh, e]]);
      return true;
    }));
  }
  /** Drop ns's secrets of kind made (removedAt, else createdAt) before beforeMs, and all but the newest max. → removed. */
  pruneKind(ns, kind, beforeMs, max) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      await this.loadSecrets();
      const t = e => Date.parse(e.removedAt || e.createdAt || "") || 0;
      const mine = this.secretsOf(ns, kind).sort((a, b) => t(b[1]) - t(a[1]));
      const changes = [];
      mine.forEach(([h, e], i) => { if (i >= max || t(e) < beforeMs) changes.push([h, null]); });
      await this.persistSecrets(changes);
      return changes.length;
    }));
  }
  /** Revoke by id, or every secret of the kind when id is null. Returns the number removed. */
  revokeSecret(ns, kind, id = null) {
    const H = this.secretHooks, done = this._revokeSecret(ns, kind, id);
    return H.revoked.length ? done.then(async n => { for (const f of H.revoked) await f(ns, kind, id, n); return n; }) : done;
  }
  _revokeSecret(ns, kind, id) {
    return this._guarded(ns, "write", () => this.withLock("secrets", async () => {
      await this.loadSecrets();
      const changes = this.secretsOf(ns, kind).filter(([, e]) => id === null || e.id === id).map(([h]) => [h, null]);
      await this.persistSecrets(changes);
      return changes.length;
    }));
  }
  /** Run fn once ns passes the cluster guard (src/cluster/node.js): synchronously when ns is free, so a writer that passed
      is queued on its lock before a move's freeze takes the same lock (the freeze then waits for it); after a wait the
      guard is asked again; a refusal (moved away) rejects. Outside a cluster fn runs at once. */
  _guarded(ns, mode, fn) {
    if (!this.clusterGuard) return fn();
    let g;
    try { g = this.clusterGuard(ns, mode); } catch (e) { return Promise.reject(e); }
    return g ? Promise.resolve(g).then(() => this._guarded(ns, mode, fn)) : fn();
  }
}

module.exports = { Store, sha256, etagOf, etagOfBytes, atomicWrite, randomSecret, markWrote, onWrite };
