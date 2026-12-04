"use strict";
/**
 * Where the `trellis` command-line client reads and writes tasks. Every backend offers:
 *   load() → {tasks: [every task, done and deleted too], projects: {id: project}, settings, versions: {taskId: version}}
 *   add(input, props), patch(id, fields, version), complete(id, version), remove(id), reopen(id, status, version),
 *   restore(id), addComment(id, text, version, restore?), removeComment(id, commentId, version), createProject(name, parentId?),
 *   addRaw(title, props) (a title taken as typed: duplicate), purge(id) (a deleted task, for good), contexts() → {contexts},
 *   defineContext(name, filter), removeContext(idOrName), importTw(text) → {added, updated, …}
 *   writable, describe, key (names the library for the working set and undo journal; a hash, never the token)
 *
 * rest       the sync server's REST API (/v1/tasks …, If-Match with the task versions GET /v1/tasks sends).
 * local      --data-dir on the server host: reads data.json through the server's own store (src/store.js). Read-only: the
 *            store's write lock is an in-process mutex of the running server, so a second process writing data.json could
 *            lose a write the server makes at the same moment.
 * encrypted  a namespace with sync encryption on (task routes answer 409): GET /v1/data, decrypt with the passphrase as the
 *            app does (envelope.js), apply the edit with the server's own record operations (src/trellis.js) on the
 *            decrypted snapshot, seal it again and PUT /v1/data with If-Match; on 412 the newer copy is fetched and merged
 *            with the server's merge (src/merge.js → vendor/sync-merge.js, the app's merge) and the upload retried.
 */
const os = require("node:os");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const T = require("../trellis");
const { mergeSnapshots, validateSnapshot } = require("../merge");
const { safeJsonParse } = require("../security");
const E = require("./envelope");
const { CliError } = require("./config");
const { ApiError } = require("./http");

const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const enc = encodeURIComponent;

function restBackend(client, { token }) {
  const R = client.request;
  const key = "lib:" + sha(client.base + "\n" + sha(token)).slice(0, 24); // the same library key as the encrypted path (the working set survives the switch)
  async function pages(p, field) {
    const out = [];
    for (let offset = 0, i = 0; i < 200; i++) {
      const r = await R("GET", `${p}${p.includes("?") ? "&" : "?"}limit=1000&offset=${offset}`);
      const list = r.json && Array.isArray(r.json[field]) ? r.json[field] : [];
      out.push(...list.filter(x => x && typeof x === "object" && typeof x.id === "string"));
      if (r.json && r.json.versions && typeof r.json.versions === "object") out.versions = Object.assign(out.versions || {}, r.json.versions);
      offset += list.length;
      if (!list.length || offset >= (Number(r.json && r.json.total) || 0)) break;
    }
    return out;
  }
  return {
    kind: "rest", key, writable: true, describe: client.base,
    async load() {
      const tasks = await pages("/v1/tasks?all=1&deleted=1", "tasks");
      const projects = await pages("/v1/projects", "projects");
      return { tasks, projects: Object.fromEntries(projects.map(p => [p.id, p])), settings: {}, versions: tasks.versions || {} };
    },
    async add(input, props) { return (await R("POST", "/v1/tasks", { body: { input, props } })).json; },
    async patch(id, fields, version) { return (await R("PATCH", `/v1/tasks/${enc(id)}`, { body: fields, ifMatch: version })).json; },
    async complete(id, version) { return (await R("POST", `/v1/tasks/${enc(id)}/complete`, { body: {}, ifMatch: version })).json; },
    async remove(id) { return (await R("DELETE", `/v1/tasks/${enc(id)}`)).json.task; },
    async reopen(id, status, version) { return (await R("POST", `/v1/tasks/${enc(id)}/reopen`, { body: { status }, ifMatch: version })).json; },
    async restore(id) { return (await R("POST", `/v1/tasks/${enc(id)}/restore`)).json; },
    async addRaw(title, props) { return (await R("POST", "/v1/tasks", { body: { title, props } })).json; },
    async purge(id) { return (await R("DELETE", `/v1/tasks/${enc(id)}?purge=1`)).json; },
    async contexts() { return (await R("GET", "/v1/contexts")).json; },
    async defineContext(name, filter) { return (await R("POST", "/v1/contexts", { body: { name, filter } })).json; },
    async removeContext(idOrName) { return (await R("DELETE", `/v1/contexts/${enc(idOrName)}`)).json.context; },
    async importTw(text) { return (await R("POST", "/v1/import", { body: { format: "taskwarrior", text } })).json; },
    async addComment(id, text, version, restore) {
      try { return (await R("POST", `/v1/tasks/${enc(id)}/comments`, { body: restore ? { text, restore } : { text }, ifMatch: version })).json; }
      catch (e) { if (e instanceof ApiError && e.status === 404 && e.message === "not found") throw new CliError("this sync server is too old for annotations (POST /v1/tasks/:id/comments); update it"); throw e; }
    },
    async removeComment(id, cid, version) { return (await R("DELETE", `/v1/tasks/${enc(id)}/comments/${enc(cid)}`, { ifMatch: version })).json; },
    async createProject(name, parentId) { return (await R("POST", "/v1/projects", { body: parentId ? { name, parentId } : { name } })).json; },
  };
}

/* ---------- snapshot backends (local, encrypted): the server's record operations on a snapshot ---------- */
function snapshotOps(getSnap, mutate) {
  const versions = s => Object.fromEntries(Object.values(s.tasks || {}).map(t => [t.id, T.taskVersion(t)]));
  const clone = x => structuredClone(x);
  return {
    async load() {
      const s = await getSnap();
      return { tasks: Object.values(s.tasks || {}).filter(t => t && typeof t === "object" && typeof t.id === "string"), projects: Object.assign({}, s.projects || {}), settings: s.settings || {}, versions: versions(s) };
    },
    add: (input, props) => mutate((s, now) => {
      const { fields, explicitStatus } = T.fieldsFromQuickAdd(s, input, now);
      const extra = T.cleanTaskFields(props || {}, { allowTitle: false });
      return clone(T.createTask(s, Object.assign(fields, extra), now, { explicitStatus: !!explicitStatus || "status" in extra, by: "cli" }));
    }),
    patch: (id, fields, version) => mutate((s, now) => { T.checkVersion(T.getTask(s, id), version); return clone(T.patchTask(s, id, fields, now).task); }),
    complete: (id, version) => mutate((s, now) => { T.checkVersion(T.getTask(s, id), version); return clone(T.completeTask(s, id, now)); }),
    remove: id => mutate((s, now) => clone(T.deleteTask(s, id, now))),
    reopen: (id, status, version) => mutate((s, now) => { const t = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null; if (t) T.checkVersion(t, version); return clone(T.reopenTask(s, id, status, now).task); }),
    restore: id => mutate((s, now) => clone(T.restoreTask(s, id, now).task)),
    addRaw: (title, props) => mutate((s, now) => clone(T.createTask(s, Object.assign(T.cleanTaskFields(props || {}, { allowTitle: false }), { title }), now, { explicitStatus: true, by: "cli" }))),
    purge: id => mutate((s, now) => T.purgeTask(s, id, now)),
    contexts: async () => ({ contexts: T.listContexts(await getSnap()) }),
    defineContext: (name, filter) => mutate((s, now) => clone(T.defineContext(s, { name, filter }, now))),
    removeContext: idOrName => mutate((s, now) => clone(T.removeContext(s, idOrName, now))),
    importTw: text => mutate((s, now) => require("../tw-import").importTaskwarrior(s, text, now)),
    addComment: (id, text, version, restore) => mutate((s, now) => { T.checkVersion(T.getTask(s, id), version); return clone(T.addComment(s, id, text, now, restore || null)); }),
    removeComment: (id, cid, version) => mutate((s, now) => { T.checkVersion(T.getTask(s, id), version); return clone(T.removeComment(s, id, cid, now)); }),
    createProject: (name, parentId) => mutate((s, now) => clone(T.createProject(s, parentId ? { name, parentId } : { name }, now))),
  };
}
/** Opens an encrypted envelope: a stored derived key (config encKey) or the passphrase (TRELLIS_PASSPHRASE or a prompt). */
function keyring({ config, env, ask, storeKey = false }) {
  const keys = new Map(); let pending = null;
  async function keyFor(envelope) {
    const k = E.kdfOf(envelope); const id = k.id;
    if (keys.has(id)) return keys.get(id);
    const c = config.load(); let key = null;
    // a stored key names its salt and settings: iterations (PBKDF2, as before) or kdf (Argon2id, package l-crypto)
    const sameKdf = e => (k.kdf ? !!e.kdf && e.kdf.name === "argon2id" && e.kdf.m === k.kdf.m && e.kdf.t === k.kdf.t && e.kdf.p === k.kdf.p : !e.kdf && e.iterations === k.iterations);
    const stored = c.encKey && c.encKey.salt === k.salt && sameKdf(c.encKey) && typeof c.encKey.key === "string";
    if (stored) key = await E.importKey(c.encKey.key);
    else {
      // a stored key for another salt or settings: a device moved the library to a new key (passphrase change, or Argon2id,
      // package l-crypto). Say so rather than only asking for the passphrase.
      const stale = !!(c.encKey && typeof c.encKey.key === "string");
      let pass = env.TRELLIS_PASSPHRASE;
      if (!pass) { try { pass = await ask("Sync passphrase: "); } catch (e) { if (stale && e instanceof CliError) throw new CliError("the sync data is now sealed with a newer key than the one stored for this client (a device changed the passphrase or moved to Argon2id): set TRELLIS_PASSPHRASE once, with --store-key to keep the new key", e.exitCode || 2); throw e; } }
      key = await E.deriveKey(pass, k.salt, k.kdf || k.iterations);
    }
    keys.set(id, key);
    if (storeKey && !stored) pending = { key, kdf: k };
    return key;
  }
  /** The derived key to save (--store-key) once it opened an envelope, or null. */
  const takePending = () => { const p = pending; pending = null; return p; };
  return { keyFor, takePending };
}
function parseSnap(text) {
  let s; try { s = safeJsonParse(text, { maxDepth: 1024 }); } catch { throw new CliError("the decrypted sync data is not valid JSON"); }
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new CliError("the decrypted sync data is not a Trellis snapshot");
  const err = validateSnapshot(Object.assign({ tasks: {}, projects: {} }, s), { maxItems: 200000 });
  if (err) throw new CliError(`the decrypted sync data is not a Trellis snapshot (${err})`);
  return Object.assign({ format: "trellis-sync", version: 1, tasks: {}, projects: {}, settings: {}, tombstones: {} }, s);
}

function encryptedBackend(client, { token, config, env, ask, storeKey = false }) {
  const { keyFor, takePending } = keyring({ config, env, ask, storeKey });
  const R = client.request;
  const key = "lib:" + sha(client.base + "\n" + sha(token)).slice(0, 24);
  const deviceId = config.deviceId();
  let cur = null;
  const st = () => { const s = config.state(); if (!s.enc || s.enc.key !== key) s.enc = { key, ctr: 0, seen: {} }; return s.enc; };
  async function pull() {
    const r = await R("GET", "/v1/data", { max: client.MAX_DATA });
    const envl = r.json;
    if (!E.isEnvelope(envl)) throw new CliError("this sync space is not encrypted (or no device has synced yet); leave out --encrypted");
    const k = await keyFor(envl);
    const o = await E.open(envl, k);
    // replay protection as the app's keyring: never accept an older copy from a writer than one already seen
    const meta = o.meta || {}; const dev = typeof meta.deviceId === "string" ? meta.deviceId : ""; const c = Number(meta.ctr) || 0; const s = st();
    if (dev && (Number(s.seen[dev]) || 0) > c) throw new CliError("the encrypted sync data is older than data this client has already seen (it may have been rolled back or replayed); not used");
    if (dev && c) { s.seen[dev] = Math.max(Number(s.seen[dev]) || 0, c); config.saveState(); }
    cur = { snap: parseSnap(o.text), etag: r.etag, meta, kdf: E.kdfOf(envl), key: k };
    const p = takePending(); // --store-key: the derived key (never the passphrase) goes into the 0600 config
    if (p) config.save(Object.assign({}, config.load(), { encKey: Object.assign({ salt: p.kdf.salt }, p.kdf.kdf ? { kdf: p.kdf.kdf } : { iterations: p.kdf.iterations }, { key: await E.exportKey(p.key) }) }));
    return cur;
  }
  async function push(snap, base) {
    const s = st(); const now = Date.now();
    const ctr = Math.max((Number(s.ctr) || 0) + 1, now); s.ctr = ctr;
    const vector = base.meta && base.meta.vector && typeof base.meta.vector === "object" ? base.meta.vector : {};
    const body = Object.assign({}, snap, { deviceId, deviceName: `trellis CLI (${os.hostname().slice(0, 40)})`, savedAt: now });
    // gen / retired: the key generation sealed in the copy read (package l-crypto), kept since this writes under the same key
    const bm = base.meta || {};
    const meta = Object.assign({ deviceId, savedAt: now, ctr, vector }, bm.partial === true ? { partial: true } : {}, Number.isSafeInteger(bm.gen) ? { gen: bm.gen } : {}, Array.isArray(bm.retired) ? { retired: bm.retired.slice(0, 32) } : {});

    const envl = await E.seal(JSON.stringify(body), base.key, base.kdf, meta);
    s.seen[deviceId] = ctr; config.saveState();
    const q = "?vector=" + Buffer.from(JSON.stringify(vector)).toString("base64url");
    const r = await R("PUT", "/v1/data" + q, { body: envl, ifMatch: base.etag || "*" });
    return r.etag;
  }
  async function mutate(fn) {
    const base = cur || (await pull());
    let work = structuredClone(base.snap);
    const result = fn(work, new Date());
    let b = base;
    for (let attempt = 0; ; attempt++) {
      try { const etag = await push(work, b); cur = Object.assign({}, b, { snap: work, etag }); return result; }
      catch (e) {
        if (!(e instanceof ApiError && e.status === 412) || attempt >= 3) throw e;
        b = await pull(); // someone wrote in between: merge our edited copy with theirs (the app's merge), then upload again
        work = mergeSnapshots(work, b.snap, { now: Date.now() }).snapshot;
      }
    }
  }
  return Object.assign({ kind: "encrypted", key, writable: true, describe: `${client.base} (end-to-end encrypted)` }, snapshotOps(async () => (cur || (await pull())).snap, mutate), { refresh: () => { cur = null; } });
}

/** --data-dir: the server's store on this host, read-only. ns: --namespace, else sha256(TRELLIS_TOKEN), else the only one. */
function localBackend({ dataDir, namespace, token, config, env, ask }) {
  const dir = path.resolve(dataDir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new CliError(`no data directory at ${dir}`, 2);
  let ns = namespace || (token ? sha(token) : null);
  if (!ns) {
    const all = fs.readdirSync(dir).filter(n => /^[a-f0-9]{64}$/.test(n));
    if (all.length !== 1) throw new CliError(all.length ? `${dir} holds ${all.length} sync spaces: name one with --namespace <hex> or set TRELLIS_TOKEN (its sha256 is the namespace)` : `${dir} holds no sync space yet`, 2);
    ns = all[0];
  }
  if (!/^[a-f0-9]{64}$/.test(ns)) throw new CliError("--namespace takes the 64-character hex directory name", 2);
  const { Store } = require("../store");
  const store = new Store(dir);
  const { keyFor } = keyring({ config, env, ask });
  let snap = null;
  async function getSnap() {
    if (snap) return snap;
    const r = await store.read(ns);
    if (E.isEnvelope(r.snapshot)) { const o = await E.open(r.snapshot, await keyFor(r.snapshot)); snap = parseSnap(o.text); }
    else snap = r.snapshot;
    return snap;
  }
  const readOnly = () => { throw new CliError("local mode (--data-dir) is read-only: the running server serialises writes with a lock inside its own process, so another process writing data.json could lose changes. Make changes through the server's API (`trellis login`).", 2); };
  return Object.assign({ kind: "local", key: "local:" + sha(dir + "\n" + ns).slice(0, 24), writable: false, describe: `${dir} (read-only)` }, snapshotOps(getSnap, readOnly), { refresh: () => { snap = null; } });
}

module.exports = { restBackend, encryptedBackend, localBackend, parseSnap };
