"use strict";
const { inertImages } = require("./email-in");
const { AsyncLocalStorage } = require("node:async_hooks");
const { stripProtoKeys, requestContext } = require("./security");
/** Operations shared by the REST API, the MCP endpoint and the broker binding. */
const { mergeSnapshots, mergeInto, mergeCost, validateSnapshot, mergeWork, tooDeep, MAX_DEPTH, SKEW_MS } = require("./merge");
const { createDelta } = require("./delta");
const LC = require("./lib-cache");
const T = require("./trellis");
const { HttpError } = T;

/* End-to-end encrypted sync: the client seals the whole snapshot with a passphrase-derived key
   ({format:"trellis-sync-enc", v:1, kdf, salt, iv, data}). The server can't read it, so it stores and returns the
   envelope as-is (after an If-Match check) and the client merges locally. Routes that need task data refuse with 409. */
const ENC_FORMAT = "trellis-sync-enc";
const isEncrypted = s => !!s && typeof s === "object" && s.format === ENC_FORMAT;
function validateEnvelope(s, maxLen = 64 * 1024 * 1024, e2e = false) {
  // step S8: a member of an end-to-end encrypted space uploads signed v4 snapshots only (shape and signer: src/space-e2e.js)
  if (e2e) return s.v !== 4 ? "an end-to-end encrypted space takes signed v4 snapshots only" : typeof s.data === "string" && s.data.length > maxLen ? "encrypted data is too large" : null;
  if (s.v !== 1 && s.v !== 2) return `unsupported encrypted envelope version ${s.v}`; // v2: wave 11 (header bound as AEAD data)
  const b64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
  for (const k of ["salt", "iv", "data"]) if (typeof s[k] !== "string" || !s[k] || !b64.test(s[k])) return `${k} must be a base64 string`;
  if (s.data.length > maxLen) return "encrypted data is too large";
  if (!s.kdf || typeof s.kdf !== "object" || typeof s.kdf.name !== "string") return "kdf must describe the key derivation";
  const extra = Object.keys(s).filter(k => !["format", "v", "kdf", "salt", "iv", "data", "deviceId", "savedAt"].includes(k));
  if (extra.length) return `unexpected field ${extra[0]} in an encrypted envelope`;
  return null;
}
const encryptedError = () => new HttpError(409, "this sync space is end-to-end encrypted; the server can't read tasks. Use a Trellis app with the passphrase.", { encrypted: true });

/** The write paths of the service: each runs the after-write hooks (onWrite). test/write-hooks.test.js keeps the list whole. */
const WRITE_PATHS = ["putData", "mutate", "capture", "emailIn", "formIn", "delta"];
const DEV_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const cleanDev = v => (typeof v === "string" && DEV_RE.test(v) ? v : null);
/** The device a write names: the snapshot PUT's device (or its deviceId), the delta push's node; null for the others. */
function writerOf(kind, args) {
  if (kind === "putData") return cleanDev((args[1] && args[1].device) || (args[0] && args[0].deviceId));
  if (kind === "delta") return cleanDev((args[1] && args[1].device) || (args[0] && args[0].device));
  return null;
}

function createService(store, config, clock = () => new Date()) {
  /* after-write hooks, run in order of registration once a write path resolves: fn(kind, ns, by, result), by = the device
     the write names or null. A delta call that changed nothing runs none. A hook never fails the write (src/bus/wire.js:
     library-changed events; src/event-stream.js: event-stream nudges). */
  const writeHooks = [];
  const hooked = (kind, f) => async function (ns, ...args) {
    const r = await f.call(this, ns, ...args);
    if (writeHooks.length && !(kind === "delta" && !(r && r.changed))) {
      let by = null; try { by = writerOf(kind, args); } catch (e) { /* a strange argument names no device */ }
      for (const h of writeHooks) { try { h(kind, ns, by, r); } catch (e) { /* never fail the write */ } }
    }
    return r;
  };
  /* Shared spaces (src/spaces.js): nsWorkspace(ns) → the workspace id every record of a space's namespace carries ("sp" +
     spaceId, the same on every member's device), or null. Every merge and server-side write into such a namespace gives each
     record that workspace, so records created over REST and records a member pushed with another workspace are the space's
     like the rest, and members' copies (which take the space's workspace on apply) stay identical to the server's. */
  let nsWorkspace = null;
  // uploads answered with a clock-skew warning (the device's clock is more than SKEW_MS off, or records dated in the
  // future were clamped): counted for trellis_sync_clock_skew_warnings_total (src/node-metrics.js), never per device
  let clockSkewWarnings = 0;
  /* the content rules of a shared space's member making this request (src/space-content.js, set by src/spaces.js authorize),
     or null: every write path of the request (delta, PUT /v1/data, REST) applies them */
  const content = () => { const c = requestContext.getStore(); return (c && c.content) || null; };
  /* a member of an end-to-end encrypted space (step S8, set by src/spaces.js authorize): v4 envelopes only */
  const isE2E = () => { const c = requestContext.getStore(); return !!(c && c.e2e); };
  function claim(ns, snap) {
    const w = nsWorkspace ? nsWorkspace(ns) : null; if (!w || !snap || typeof snap !== "object") return 0;
    let n = 0;
    for (const c of ["tasks", "projects", "pages"]) {
      const m = snap[c]; if (!m || typeof m !== "object") continue;
      // a store working copy whose stored records all carry w already: only the records this write touched (src/lib-cache.js)
      const skip = LC.claimedAs(m, w);
      for (const id of Object.keys(m)) { if (skip && LC.untouched(m, id)) continue; const r = m[id]; if (r && typeof r === "object" && r.workspaceId !== w) { r.workspaceId = w; n++; } }
      if (!skip) LC.markClaimed(m, w);
    }
    return n;
  }
  // delta sync (src/delta.js): POST /v1/delta, and the change log every write of data.json feeds (src/store.js deltaHook)
  const delta = createDelta({ store, config, clock, merge: { mergeSnapshots, validateSnapshot, mergeWork, claim, content, grave: ns => !!(nsWorkspace && nsWorkspace(ns)) } });
  if (delta.enabled) store.deltaHook = delta;
  /* restricted projects (src/space-share.js viewOf, put on the request context by src/spaces.js authorize): the member's
     view, or null. Every read through getData / getPlain leaves out what it hides; its ETag carries the view's signature
     (viewTag), so a change of what the member may see is a change of its copy (no 304 for a stale view). */
  const view = () => { const c = requestContext.getStore(); return (c && c.view) || null; };
  const viewTag = (etag, v) => (v && typeof etag === "string" ? etag.replace(/"?$/, m => "~" + v.sig + m) : etag);
  /** A plain snapshot as the request's member may see it: {snapshot, etag} (unchanged without a view). */
  function seen(r) {
    const v = view(); if (!v || isEncrypted(r.snapshot)) return r;
    return Object.assign({}, r, { snapshot: Object.assign(v.filter(r.snapshot), { scoped: true }), etag: viewTag(r.etag, v) });
  }
  /** GET /v1/data */
  async function getData(ns) {
    const { snapshot, etag, exists } = seen(await store.read(ns));
    return { snapshot, etag, exists };
  }

  /** Read a snapshot that routes can work with; refuses (409) when the namespace holds encrypted data. */
  async function getPlain(ns) {
    const r = await store.read(ns);
    if (isEncrypted(r.snapshot)) throw encryptedError();
    return seen(r);
  }
  /**
   * A member's upload without the records its view hides (restricted projects): those whose stored copy is hidden, and
   * new ones (no stored copy) that would land hidden; their tombstones too. Changes incoming in place; returns the keys
   * taken out ({coll, id}), which the answer names in `hide` so the device drops its copies (nothing of them is merged, so
   * a stale copy of a project the member lost cannot bring anything back or reveal anything). Null without a view.
   */
  function stripHidden(cur, incoming) {
    const v = view(); if (!v || !incoming || typeof incoming !== "object") return null;
    const hid = v.hidden(cur); const out = [];
    for (const c of ["tasks", "projects", "pages"]) {
      const m = incoming[c]; if (!m || typeof m !== "object") continue;
      for (const id of Object.keys(m)) {
        const stored = cur[c] && Object.hasOwn(cur[c], id) ? cur[c][id] : undefined;
        if (hid.has(c + "/" + id) || (stored === undefined && v.recHidden(c, id, m[id], hid))) { delete m[id]; out.push({ coll: c, id }); }
      }
    }
    const tb = incoming.tombstones;
    if (tb && typeof tb === "object") for (const id of Object.keys(tb)) { const c = ["tasks", "projects", "pages"].find(k => hid.has(k + "/" + id)); if (c) { delete tb[id]; if (!out.some(x => x.id === id)) out.push({ coll: c, id }); } }
    return out;
  }
  /** The delta epoch a member with a view is told (16 hex: the log's epoch and the view's signature), so a change of its
      view sends its devices to the snapshot exchange. */
  const viewEpoch = (e, v = view()) => (v && typeof e === "string" ? require("node:crypto").createHash("sha256").update(e + ":" + v.sig).digest("hex").slice(0, 16) : e);

  /** PUT /v1/data: validate, merge into the stored copy, write atomically.
      An encrypted envelope (or a plain snapshot replacing an encrypted one) is stored as-is, never merged:
      it needs If-Match with the current etag once the namespace has data, so a client can't overwrite a copy it hasn't merged. */
  async function putData(ns, incoming, { ifMatch = null, deltaAck = null, deltaVector = null, deltaKey = null, hook = false } = {}) {
    // ?delta=<node>:<seq> (a plain snapshot exchange of a delta device), ?vector=<…> (an encrypted one: the relay compacts)
    const ack = enc => (enc ? delta.snapshotAck(deltaAck, deltaVector, deltaKey) : delta.snapshotAck(deltaAck, null, deltaKey));
    stripProtoKeys(incoming); // wave 11: no __proto__ / constructor / prototype keys reach the merge (src/security.js)
    const enc = isEncrypted(incoming);
    const err = enc ? (incoming && typeof incoming === "object" ? validateEnvelope(incoming, config.maxBody ? config.maxBody * 2 : undefined, isE2E()) : "snapshot must be a JSON object") : validateSnapshot(incoming, { maxItems: config.maxItems });
    if (err) throw new HttpError(400, err);
    const v = view(); let hide = null;
    return store.update(ns, async cur => {
      const matches = ifMatch && (ifMatch === "*" || ifMatch.split(",").map(s => s.trim().replace(/^W\//, "")).some(t => t === cur.etag || (v && t === viewTag(cur.etag, v))));
      if (ifMatch && !matches) {
        throw new HttpError(412, "snapshot changed since it was read (If-Match mismatch)", { etag: cur.etag });
      }
      const cc = content(); // a shared space's member: settings allow-list, createdBy, clock ownership (src/space-content.js)
      if (v && !enc && !isEncrypted(cur.snapshot)) hide = stripHidden(cur.snapshot, incoming); // restricted projects
      if (cc) {
        if (enc || isEncrypted(cur.snapshot)) cc.refuseEncrypted();
        // the space's memory of what it purged and collected (src/space-grave.js), and the upload's writing node (?delta=)
        const node = typeof deltaAck === "string" ? deltaAck.split(":")[0] : null;
        cc.check(cur.snapshot, incoming, cc.pushedSettings(cur.snapshot, incoming), { grave: delta.readGrave ? await delta.readGrave(ns) : null, node });
      }
      if (enc || isEncrypted(cur.snapshot)) {
        if (cur.exists && (!ifMatch || ifMatch === "*")) {
          throw new HttpError(enc ? 428 : 409, enc ? "send If-Match with the etag from GET /v1/data: encrypted data replaces the stored copy, so merge it on the device first" : "the stored data is end-to-end encrypted; turn on sync encryption on this device, or send If-Match after merging to replace it", { etag: cur.etag, encrypted: isEncrypted(cur.snapshot) });
        }
        const now = clock().getTime();
        const stored = enc ? Object.assign({}, incoming) : Object.assign({}, incoming, { lastWriter: { deviceId: incoming.deviceId ?? null, deviceName: incoming.deviceName ?? null, at: now } });
        return Object.assign({ snapshot: stored, result: { ok: true, stored: enc ? "encrypted" : "replaced", stats: null, clockSkewWarning: null } }, ack(enc));
      }
      const now = clock().getTime();
      // red team R5-02: one upload may not need more per-item merge work than the budget (the merge runs on the event loop)
      const maxWork = config.maxMergeItems;
      if (maxWork) {
        // SRV-DATA-01: the records the merge goes over count too (src/merge.js mergeCost), not only the per-item merges
        const work = mergeCost(cur.snapshot, incoming);
        if (work > maxWork) throw new HttpError(413, `this upload needs too much merge work: ${work} records, checklist items and text lines (the server merges at most ${maxWork} per upload; sync fewer changes at once, or raise TRELLIS_SYNC_MAX_MERGE_ITEMS)`, { mergeItems: work, maxMergeItems: maxWork });
      }
      // a shared space's member: merged against the server's reference copies, then checked again on the result (S4)
      // an upload naming few of a large library's records merges those only (src/merge.js mergeInto)
      const size = (s, k) => (s && s[k] && typeof s[k] === "object" ? Object.keys(s[k]).length : 0);
      const had = ["tasks", "projects", "pages"].map(k => size(cur.snapshot, k));
      // reuse: the stored copy is not read after the merge unless the before-write hook compares against it
      const { snapshot, stats, upToDate } = mergeInto(cc ? cc.reference(cur.snapshot) : cur.snapshot, incoming, { now, reuse: !hook });
      if (cc) cc.verify(snapshot);
      // the before-write hook sees the tasks this upload adds or changes (the merged copy against the stored one; R11-04)
      if (hook) await checkWrite(ns, cur.snapshot.tasks, snapshot, clock());
      const claimed = claim(ns, snapshot); // a shared space's records carry its workspace
      // the record ceiling holds for the merged library, not only for each upload (wave 11, red team SRV2-03): several
      // uploads of distinct records each under the cap no longer add up past it. A kind already over the cap (a lowered
      // setting) may stay there but not grow.
      const max = config.maxItems || 50000;
      for (const [i, k] of ["tasks", "projects", "pages"].entries()) {
        const n = size(snapshot, k);
        if (n > max && n > had[i]) throw new HttpError(507, `this library would hold more than the ${max} ${k} the server keeps`, { error: `this library would hold more than the ${max} ${k} the server keeps`, maxItems: max });
      }
      const skew = typeof incoming.savedAt === "number" ? incoming.savedAt - now : 0;
      let clockSkewWarning = null;
      if (Math.abs(skew) > SKEW_MS || stats.futureTimestampClamps > 0) {
        const ms = Math.max(Math.abs(skew), stats.maxClockSkewMs);
        clockSkewWarnings++;
        clockSkewWarning = { skewMs: ms, message: `This device's clock looks about ${Math.round(ms / 60000)} minute(s) off the server's. Fix the device clock: newest-edit-wins merging depends on it.` };
      }
      snapshot.lastWriter = { deviceId: incoming.deviceId ?? null, deviceName: incoming.deviceName ?? null, at: now };
      return Object.assign({ snapshot, result: { ok: true, stats, clockSkewWarning, upToDate: upToDate === true && !claimed } }, ack(false) || { legacyUpload: true }); // upToDate: the uploader already has all of it; legacyUpload: a client without delta sync (src/delta.js)
    }).then(r => Object.assign({}, r.result, { etag: viewTag(r.etag, v) }, r.delta ? { delta: v ? Object.assign({}, r.delta, { epoch: viewEpoch(r.delta.epoch, v) }) : r.delta } : {}, hide && hide.length ? { hide } : {})); // delta: {epoch, vector} to continue a delta sync from; hide: records this member's device drops (restricted projects)
  }

  /* Before-write hook (Taskwarrior on-add / on-modify, wave B item 7; src/push-hooks.js beforeWrite): when the account has
     one, every server-side write (REST, MCP, CalDAV, capture, e-mail in, forms) and every sync write made with an API token
     or through MCP (PUT /v1/data, POST /v1/delta: red team R11-04) sends its new and changed tasks to the hook URL before
     it is stored; the answer may change them or reject the write. The app's own sync with the account's full token is
     not checked here (a refused upload would leave the device unable to sync its own edit; the app's in-page hooks run
     before a write is stored on the device: js/taskwarrior/hooks.js). Off unless configured. */
  let beforeWrite = null;
  /** Run the hook over the tasks of `next` (changed in place by its answer) that differ from `prev` (the stored tasks). */
  async function checkWrite(ns, prev, next, now) {
    if (!beforeWrite || !(await beforeWrite.wants(ns))) return;
    const changes = []; const P = prev && typeof prev === "object" ? prev : {};
    const N = (next && next.tasks) || {};
    for (const [id, t] of Object.entries(N)) {
      const was = Object.hasOwn(P, id) ? P[id] : undefined;
      if (was !== undefined && JSON.stringify(was) === JSON.stringify(t)) continue;
      changes.push({ event: was === undefined ? "beforeAdd" : "beforeModify", task: t, old: was === undefined ? null : JSON.parse(JSON.stringify(was)) });
    }
    // red team R12-03: a stored task the write removes (a tombstone in an upload or a delta push purges it) is a change too
    changes.push(...deletions(P, N));
    if (changes.length) await runHook(ns, next, changes, now); // throws to reject (nothing is written)
  }
  /** beforeDelete changes for the tasks of prev that next no longer holds (purged by a tombstone or a REST purge). */
  function deletions(prev, next) {
    const out = [];
    for (const [id, was] of Object.entries(prev || {})) {
      if (Object.hasOwn(next || {}, id) || !was || typeof was !== "object") continue;
      const old = JSON.parse(JSON.stringify(was)); if (!old.id) old.id = id;
      out.push({ event: "beforeDelete", task: old, old: JSON.parse(JSON.stringify(old)) });
    }
    return out;
  }
  /* Changes checked per HTTP request (red team R12, info): an MCP JSON-RPC batch holds up to 50 calls, each its own
     write; the bound of 500 changes holds for the whole request, not for each write (src/mcp.js runs a batch in
     withHookBudget). Outside a budget (REST, sync, the server's own task-source writes) each write is bounded alone. */
  const hookBudget = new AsyncLocalStorage();
  async function runHook(ns, s, changes, now) {
    const b = hookBudget.getStore();
    const prior = b ? b.used : 0; if (b) b.used += changes.length;
    return beforeWrite.run(ns, s, changes, now, { prior });
  }
  const withHookBudget = fn => hookBudget.run({ used: 0 }, fn);
  /** Take the records the request's view hides out of s (in place); → {restore()} that puts them back, or null. A record
      the write created with a hidden record's id is refused (409): ids are random, so this is a forged one. */
  function hideAside(s) {
    const v = view(); if (!v) return null;
    const hid = v.hidden(s); if (!hid.size) return null;
    const kept = [];
    for (const k of hid) { const i = k.indexOf("/"); const c = k.slice(0, i), id = k.slice(i + 1); if (s[c] && Object.hasOwn(s[c], id)) { kept.push([c, id, s[c][id]]); delete s[c][id]; } }
    return { restore() { for (const [c, id, r] of kept) { if (!s[c] || typeof s[c] !== "object") s[c] = {}; if (Object.hasOwn(s[c], id)) throw new HttpError(409, "an item with that id exists", { code: "id_taken" }); s[c][id] = r; } } };
  }
  /** Mutate the namespace snapshot with a Trellis operation under the write lock. */
  async function mutate(ns, fn) {
    const r = await store.update(ns, async cur => {
      const s = cur.snapshot;
      if (isEncrypted(s)) throw encryptedError();
      // restricted projects: a member's write works on the library it may see (hidden records are set aside: a REST, MCP or
      // comment write cannot find, change, return or delete them; 404 like a missing record) and they go back unchanged
      const aside = hideAside(s);
      const hook = beforeWrite ? await beforeWrite.wants(ns) : false;
      // the tasks before the write as JSON: from a working copy's stored bytes (no record is parsed: src/lib-cache.js), else
      // serialised
      const beforeTasks = hook ? LC.storedJson(s.tasks) || new Map(Object.entries(s.tasks || {}).map(([id, t]) => [id, JSON.stringify(t)])) : null;
      const now = clock();
      const count = () => ["tasks", "projects", "pages"].map(k => (s[k] && typeof s[k] === "object" ? Object.keys(s[k]).length : 0));
      const before = count();
      // a shared space's member: the settings it may change, and createdBy on what it creates (src/space-content.js)
      const cc = content(); const was = cc ? { settings: JSON.parse(JSON.stringify(s.settings || {})), ids: ["tasks", "projects", "pages"].map(k => new Set(Object.keys(s[k] || {}))) } : null;
      // a member with project roles or page shares (round 10, src/space-content.js scope): the copies before, to check
      // every record the write changes
      const scopeBefore = cc && cc.scoped && !cc.trusted ? Object.fromEntries(["tasks", "projects", "pages"].map(k => [k, new Map(Object.entries(s[k] || {}).map(([id, r]) => [id, [JSON.stringify(r), structuredClone(r)]]))])) : null;
      const result = await fn(s, now, cur);
      if (result && result.__noWrite) return { write: false, result: result.value };
      if (beforeTasks) {
        const changes = [];
        const N0 = s.tasks || {};
        for (const id of Object.keys(N0)) { if (LC.untouched(N0, id)) continue; const t = N0[id]; const was = beforeTasks.get(id); if (was === JSON.stringify(t)) continue; changes.push({ event: was === undefined ? "beforeAdd" : "beforeModify", task: t, old: was === undefined ? null : JSON.parse(was) }); }
        const N = s.tasks || {}; for (const [id, was] of beforeTasks) if (!Object.hasOwn(N, id)) { const old = JSON.parse(was); if (old && typeof old === "object") changes.push({ event: "beforeDelete", task: old, old: JSON.parse(was) }); } // a purge (R12-03)
        if (changes.length) await runHook(ns, s, changes, now); // throws to reject (nothing is written); may change s.tasks
      }
      if (cc) {
        if (scopeBefore) cc.scopeWrites(scopeBefore, s);
        cc.settings(cc.changedSettings(was.settings, s.settings));
        ["tasks", "projects", "pages"].forEach((k, i) => Object.keys(s[k] || {}).forEach(id => { if (was.ids[i].has(id)) return; const r = s[k][id]; if (r && typeof r === "object" && r.createdBy === undefined) r.createdBy = cc.memberId; })); // new records only (reading every record would parse a working copy whole: src/lib-cache.js)
      }
      if (aside) aside.restore();
      claim(ns, s); // a shared space's records carry its workspace (REST, capture: every server-side write)
      // the same record ceiling as a snapshot upload (TRELLIS_SYNC_MAX_ITEMS) for every server-side create: REST, capture,
      // e-mail in, incoming webhooks, CalDAV, MCP (wave 11, red team SRV residual); nothing is written past it
      const max = config.maxItems || 50000; const after = count();
      if (after.some((n, i) => n > before[i] && n > max)) throw new HttpError(507, `this library already holds the most records the server keeps (${max} per kind)`, { maxItems: max });
      s.savedAt = now.getTime();
      return { snapshot: s, result };
    });
    return r.result;
  }

  /** Create an Inbox task from captured text (first line = title, full text = notes). */
  /* restricted (wave 11, red team SRV-02): the caller is a capture-only token (or an API token with only the capture scope).
     Its text is not read as quick-add, so it can't create projects or set tags, contexts, priority or dates: the first line
     is the title as typed, the task lands in the Inbox with no project. */
  async function capture(ns, { text, captureId = null, recordedAt = null, attachment = null, restricted = false }) {
    text = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
    if (!text && !attachment) throw new HttpError(400, "send the captured text in `text` (or `transcription` / `title`), or an `audio` recording");
    if (text.length > 20000) throw new HttpError(413, "captured text is too long", { limitBytes: 20000 });
    if (captureId !== null && (typeof captureId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(captureId))) throw new HttpError(400, "captureId must be a UUID");
    return mutate(ns, (s, now) => {
      // a replay of a restricted caller (capture-only token) answers with the id only: captureId is caller-chosen, so the full
      // record would let a capture token read any task by its id (wave 11, red team SRV2-04)
      if (captureId && s.tasks && Object.hasOwn(s.tasks, captureId)) return { __noWrite: true, value: { task: restricted ? { id: captureId } : s.tasks[captureId], replayed: true } };
      const [first, ...rest] = (text || "Voice note").split("\n");
      let createdAt = null;
      if (recordedAt != null) {
        const ms = /^\d+$/.test(String(recordedAt)) ? Number(recordedAt) : Date.parse(recordedAt);
        if (Number.isFinite(ms) && ms <= now.getTime()) createdAt = ms;
      }
      const { fields } = restricted ? { fields: { title: first.trim().slice(0, 500), status: "inbox", projectId: null } } : T.captureFields(s, first.trim().slice(0, 500), now); // first line read with the user's quick-add style
      if (!fields.title) fields.title = "Voice note";
      const task = T.createTask(s, Object.assign(fields, { notes: rest.length ? inertImages(text) : (fields.notes || "") }), now, { explicitStatus: true, id: captureId, createdAt, by: "capture" }); // captured text: images and embeds stay text (email-in.js)
      if (attachment) task.attachments = (task.attachments || []).concat([Object.assign({ addedAt: now.getTime() }, attachment)]);
      return { task, replayed: false };
    });
  }

  /** Create an Inbox task from an inbound email (see email-in.js). captureId (from the Message-ID) makes retries idempotent. */
  async function emailIn(ns, { title, notes = "", captureId = null }) {
    return mutate(ns, (s, now) => {
      if (captureId && s.tasks && Object.hasOwn(s.tasks, captureId)) return { __noWrite: true, value: { task: { id: captureId }, replayed: true } }; // id only (SRV2-04)
      const { fields } = T.captureFields(s, title, now); // the subject is read with the user's quick-add style
      const task = T.createTask(s, Object.assign(fields, { title: fields.title || title, notes: [fields.notes, notes].filter(Boolean).join("\n\n") }), now, { explicitStatus: true, id: captureId, by: "email" });
      return { task, replayed: false };
    });
  }

  /** A public form answer (src/publish.js) → an Inbox task (no project, quick-add not applied: the text is a stranger's). */
  async function formIn(ns, { form, sub }) {
    const { answerToTask } = require("./publish");
    return mutate(ns, (s, now) => {
      const f = answerToTask(form, sub);
      const m = /^form:([A-Za-z0-9_-]{1,80})$/.exec(String(form.ref || "")); const pid = m && s.projects && Object.hasOwn(s.projects, m[1]) && !s.projects[m[1]].deletedAt ? m[1] : null; // a project's form: the answer joins its intake
      const mail = ((sub.fields || []).find(x => x && /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(String(x.value || "").trim())) || {}).value; // the submitter's e-mail (validated by the form)
      const task = T.createTask(s, { title: f.title, notes: inertImages(f.notes), status: "inbox", projectId: pid, formSource: Object.assign({ pub: form.id, title: String(form.title || "").slice(0, 300), ref: String(form.ref || "").slice(0, 200) }, mail ? { email: String(mail).slice(0, 254) } : {}) }, now, { explicitStatus: true, by: "form" });
      return { task };
    });
  }

  async function search(ns, { query = "", taskLimit = 50, taskOffset = 0, projectLimit = 50, projectOffset = 0 } = {}) {
    const { snapshot } = await getPlain(ns);
    const tasks = T.listTasks(snapshot, { query, all: true });
    const projects = T.listProjects(snapshot, { query });
    return {
      query, tasks: tasks.slice(taskOffset, taskOffset + taskLimit), projects: projects.slice(projectOffset, projectOffset + projectLimit),
      taskTotal: tasks.length, projectTotal: projects.length, taskLimit, taskOffset, projectLimit, projectOffset,
    };
  }

  /** POST /v1/delta (src/delta.js). R4-01: the body is checked for depth before anything walks it. */
  async function deltaSync(ns, body, opts = {}) {
    if (!delta.enabled) throw new HttpError(404, "not found");
    if (tooDeep(body, MAX_DEPTH + 8)) throw new HttpError(400, `delta request is nested more than ${MAX_DEPTH} levels deep`, { code: "too_deep" });
    const cc = content(); if (cc && body && typeof body === "object" && body.enc === true) cc.refuseEncrypted(); // a plain space's content is checked
    // opts.hook: an API token's (or MCP's) push runs the before-write hook over the records it adds or changes (R11-04)
    // restricted projects: the member's view filters what the pull sends and what the push may touch (src/delta.js)
    const v = view();
    return delta.handle(ns, body, Object.assign({}, opts, { view: v ? { hidden: v.hidden, recHidden: v.recHidden, epoch: e => viewEpoch(e, v) } : null, check: opts.hook ? (stored, merged, now) => checkWrite(ns, stored.tasks, merged, now) : null }));
  }

  const W = { putData, mutate, capture, emailIn, formIn, delta: deltaSync };
  for (const k of WRITE_PATHS) W[k] = hooked(k, W[k]);
  return { stats: () => ({ clockSkewWarnings }), getData, getPlain, putData: W.putData, mutate: W.mutate, withHookBudget, capture: W.capture, emailIn: W.emailIn, formIn: W.formIn, search, delta: W.delta, deltaLog: delta,
    /** Register fn(kind, ns, by, result), run after each write path (see writeHooks). */
    onWrite: fn => { writeHooks.push(fn); }, setNsWorkspace: fn => { nsWorkspace = fn || null; }, setBeforeWrite: h => { beforeWrite = h || null; } };
}

module.exports = { WRITE_PATHS, createService, isEncrypted, ENC_FORMAT };
