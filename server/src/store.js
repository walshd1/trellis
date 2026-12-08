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
const { requestGuard } = require("./security");
const { noteWrite } = require("./ha-feed"); // replication change feed (package n-ha)

const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
const randomSecret = (prefix, bytes = 24) => prefix + crypto.randomBytes(bytes).toString("base64url");
/** The key (hash) under which the secrets file holds ns's secret of kind and id, or undefined. */
const hashOfSecret = (all, ns, kind, id) => Object.keys(all).find(k => all[k].ns === ns && all[k].kind === kind && all[k].id === id);
const etagOf = text => `"${sha256(text).slice(0, 32)}"`;

async function atomicWrite(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fh = await fsp.open(tmp, "w", 0o600);
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
  await fsp.rename(tmp, file);
  noteWrite(file); // a standby pulls it (src/ha-feed.js)
}

class Store {
  /** opts.maxDataBytes: size budget of one namespace's data.json (wave 11, red team SRV2-03); 0 / unset = no budget. */
  constructor(dataDir, { maxDataBytes = 0 } = {}) {
    this.dataDir = dataDir;
    this.maxDataBytes = Number(maxDataBytes) > 0 ? Number(maxDataBytes) : 0;
    this.locks = new Map();
    this.secrets = null; // lazy-loaded {hash: entry}
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }

  /** Run fn while holding the mutex for `key`; calls on the same key run one at a time. */
  withLock(key, fn) {
    const prev = this.locks.get(key) || Promise.resolve();
    const run = prev.then(() => fn());
    const tail = run.catch(() => {});
    this.locks.set(key, tail);
    tail.then(() => { if (this.locks.get(key) === tail) this.locks.delete(key); });
    return run;
  }

  nsDir(ns) { if (!/^[a-f0-9]{64}$/.test(ns)) throw new Error("bad namespace"); return path.join(this.dataDir, ns); }
  dataFile(ns) { return path.join(this.nsDir(ns), "data.json"); }
  attachmentsDir(ns) { return path.join(this.nsDir(ns), "attachments"); }

  /** @returns {Promise<{snapshot: object, etag: string, exists: boolean}>} */
  async read(ns) {
    try {
      const text = await fsp.readFile(this.dataFile(ns), "utf8");
      // text: the file as read (not enumerable), for the delta log's diff of what a writer changed (src/delta.js)
      return Object.defineProperty({ snapshot: JSON.parse(text), etag: etagOf(text), exists: true, bytes: Buffer.byteLength(text) }, "text", { value: text });
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      const snapshot = emptySnapshot(0);
      return { snapshot, etag: etagOf(JSON.stringify(snapshot)), exists: false, bytes: 0 };
    }
  }

  /** @returns {Promise<string>} the new etag */
  async write(ns, snapshot) {
    const text = JSON.stringify(snapshot);
    await atomicWrite(this.dataFile(ns), text);
    return etagOf(text);
  }

  /** read -> mutate -> write under the namespace lock. mutate may return {snapshot, result, write:false}.
      A write that would make data.json larger than maxDataBytes (and larger than it already is: a namespace over the
      budget can still shrink) is refused with 507 and nothing is written. This covers every writer: snapshot uploads,
      encrypted envelopes, REST, capture, e-mail in, webhooks, CalDAV, MCP. */
  update(ns, mutate) {
    return this.withLock("ns:" + ns, async () => {
      await requestGuard(ns); // a shared-space member's request re-checks its membership under the lock (src/spaces.js)
      const cur = await this.read(ns);
      const out = await mutate(cur);
      if (!out || out.write === false) {
        if (out && out.deltaWrite && this.deltaHook) await this.deltaHook.writeOnly(ns, out.deltaWrite, cur); // the delta log alone (src/delta.js)
        return Object.assign({ etag: cur.etag }, out);
      }
      const text = JSON.stringify(out.snapshot);
      const bytes = Buffer.byteLength(text);
      if (this.maxDataBytes && bytes > this.maxDataBytes && bytes > (cur.bytes || 0)) {
        const err = new Error(`the synced library would pass this server's limit of ${this.maxDataBytes} bytes per sync space`);
        err.status = 507; err.extra = { error: err.message, maxDataBytes: this.maxDataBytes };
        throw err;
      }
      const etag = etagOf(text);
      // delta sync (src/delta.js): the change goes into the namespace's delta log first, then data.json (a log whose etag is
      // not data.json's is reset, so a crash in between makes devices fall back to the snapshot exchange, never miss a change)
      const delta = this.deltaHook ? await this.deltaHook.onWrite(ns, cur, out, etag) : null;
      await atomicWrite(this.dataFile(ns), text);
      return Object.assign({}, out, { etag, delta });
    });
  }

  /* ---------- secrets (capture tokens, calendar / MCP / broker path secrets) ---------- */
  secretsFile() { return path.join(this.dataDir, "_secrets.json"); }
  async loadSecrets() {
    if (this.secrets) return this.secrets;
    try { this.secrets = JSON.parse(await fsp.readFile(this.secretsFile(), "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; this.secrets = {}; }
    return this.secrets;
  }
  /** Look up a presented secret. Secrets are stored only as sha256 hashes. */
  async lookupSecret(plain) {
    if (typeof plain !== "string" || plain.length < 16 || plain.length > 256) return null;
    const all = await this.loadSecrets();
    const e = all[sha256(plain)];
    return e ? Object.assign({}, e) : null;
  }
  /**
   * Create a secret of `kind` for `ns`. With `replace`, earlier secrets of that kind are
   * revoked (one live calendar feed / MCP URL / broker URL per namespace). `secret`: a secret the
   * caller made (the recovery-phrase sign-in token, wave G) instead of a random one; refused (409)
   * when another entry already has it.
   */
  createSecret(ns, kind, { label = null, replace = false, prefix = "ts_", max = 0, extra = null, bytes = 24, secret: given = null } = {}) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const mine = Object.entries(all).filter(([, e]) => e.ns === ns && e.kind === kind);
      if (replace) mine.forEach(([h]) => delete all[h]);
      else if (max && mine.length >= max) { const err = new Error(`limit of ${max} reached`); err.status = 409; throw err; }
      const secret = given || randomSecret(prefix, bytes);
      if (given && all[sha256(given)]) { const err = new Error("that secret is in use"); err.status = 409; throw err; }
      const entry = Object.assign({ id: crypto.randomUUID(), ns, kind, label: label ? String(label).slice(0, 100) : null, createdAt: new Date().toISOString() }, extra || {}); // extra: API token scopes / projects / expiresAt (wave 9)
      all[sha256(secret)] = entry;
      await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return { secret, entry };
    });
  }
  async listSecrets(ns, kind) {
    const all = await this.loadSecrets();
    return Object.values(all).filter(e => e.ns === ns && e.kind === kind).map(({ id, label, createdAt, scopes, projects, expiresAt }) => Object.assign({ id, label, createdAt }, scopes ? { scopes, projects: projects || [], expiresAt: expiresAt || null } : {}));
  }
  /** Revoke every secret created through ns's recovery-phrase sign-in (entries tagged viaRecovery = ns by app.js
   * tagRecoverySecrets, whatever their kind or namespace). Returns the number removed. */
  revokeViaRecovery(ns) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      let n = 0;
      for (const [h, e] of Object.entries(all)) if (e.viaRecovery === ns) { delete all[h]; n++; }
      if (n) await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return n;
    });
  }
  /** Revoke every secret whose field `field` equals value (viaDevice = "<ns>:<device id>": what a removed device created,
   * src/devices.js). Returns the number removed. */
  revokeVia(field, value) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      let n = 0;
      for (const [h, e] of Object.entries(all)) if (e[field] === value) { delete all[h]; n++; }
      if (n) await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return n;
    });
  }
  /** Merge patch into ns's secret of kind and id (the hash stays) → the updated entry, or null when there is none. */
  updateSecret(ns, kind, id, patch) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const h = hashOfSecret(all, ns, kind, id);
      if (!h) return null;
      Object.assign(all[h], patch, { ns, kind, id });
      await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return Object.assign({}, all[h]);
    });
  }
  /** Turn ns's secret of kind and id into kind newKind under the same hash, with patch merged in (a removed device's
   * tombstone: its credential keeps answering "removed", never authenticates) → the old entry, or null. */
  retireSecret(ns, kind, id, newKind, patch = {}) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const h = hashOfSecret(all, ns, kind, id);
      if (!h) return null;
      const old = Object.assign({}, all[h]);
      all[h] = Object.assign({ id, ns, kind: newKind, label: old.label || null, createdAt: old.createdAt }, patch);
      await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return old;
    });
  }
  /** Move ns's secret of kind and id to the hash of a new secret (a device's new credential after a key rotation); the old
   * hash stops working at once. → true, or false when there is no such entry or the new secret is taken. */
  rekeySecret(ns, kind, id, secret) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const h = hashOfSecret(all, ns, kind, id);
      const nh = sha256(secret);
      if (!h || (all[nh] && nh !== h)) return false;
      const e = all[h]; delete all[h]; all[nh] = Object.assign({}, e, { rekeyedAt: new Date().toISOString() });
      await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return true;
    });
  }
  /** Drop ns's secrets of kind made (removedAt, else createdAt) before beforeMs, and all but the newest max. → removed. */
  pruneKind(ns, kind, beforeMs, max) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      const t = e => Date.parse(e.removedAt || e.createdAt || "") || 0;
      const mine = Object.entries(all).filter(([, e]) => e.ns === ns && e.kind === kind).sort((a, b) => t(b[1]) - t(a[1]));
      let n = 0;
      mine.forEach(([h, e], i) => { if (i >= max || t(e) < beforeMs) { delete all[h]; n++; } });
      if (n) await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return n;
    });
  }
  /** Revoke by id, or every secret of the kind when id is null. Returns the number removed. */
  revokeSecret(ns, kind, id = null) {
    return this.withLock("secrets", async () => {
      const all = await this.loadSecrets();
      let n = 0;
      for (const [h, e] of Object.entries(all)) if (e.ns === ns && e.kind === kind && (id === null || e.id === id)) { delete all[h]; n++; }
      if (n) await atomicWrite(this.secretsFile(), JSON.stringify(all));
      return n;
    });
  }
}

module.exports = { Store, sha256, etagOf, atomicWrite, randomSecret };
