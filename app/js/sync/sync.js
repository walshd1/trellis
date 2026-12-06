/* Trellis sync layer — shared by the artifact and the native/PWA builds.
 *
 * Snapshot: {format:"trellis-sync", version:1, deviceId, deviceName, savedAt, tasks:{id:task}, projects:{id:project},
 *            tombstones:{id: purgedAt}, settings:{<syncable subset>}, settingsMeta:{key: changedAt}, settingsTombstones:{key:{itemId: ts}}}
 * Merge (pure, see mergeSnapshots):
 *   - tasks/projects per id: newest operation time max(updatedAt, deletedAt) wins; on a tie a soft-delete wins, then a
 *     deterministic content comparison (so every device converges on the same winner).
 *   - purged records travel as tombstones for 90 days; a tombstone removes any copy whose operation time is not newer.
 *   - settings arrays/maps merge per item id (contexts by name, tagColors by tag); a changed item comes from the side whose
 *     setting changed most recently (settingsMeta); items removed on a device travel as settingsTombstones.
 *   - log / metrics merge by date key keeping the larger counts.
 *   - plain-value settings (numbers, strings, booleans) take the side whose settingsMeta is newer; a tie keeps side a.
 *   - settings groups (SYNC_GROUPS, Settings → Sync): a device with a group off leaves its keys out of its snapshot and
 *     ignores them on apply (meta.syncGroups); records may carry workspaceId (js/projects/workspaces.js), which merges like any field.
 * File layout (Drive / WebDAV / folder): folder "Trellis Sync" with one file per device, trellis-sync-<deviceId>.json.
 *   A sync: list → read every device's file (including our own previous one) → merge into local → write our own file.
 * Providers (registerSyncProvider) decide where snapshots live. A "files" provider uses runFileSync with a transport
 *   {list() → [{id,name,modifiedTime}], read(id) → text, write(name, text, prevId?) → newId, remove(id)}.
 *   A "server" provider (e.g. Trellis Sync Server) pulls, merges and pushes itself and resolves {merged | remoteSnapshot, stats}.
 * Loads at start-up (index.html; TrellisSync; Node: module.exports). Tests: test/sync.test.js, test/crdt-converge.test.js, test/envelope4.test.js, test/sync-channels.test.js, test/wave11-sec.test.js. */
"use strict";
const TrellisSync = (() => {
  /* The pure merge lives in lib/sync-merge.js (TrellisSyncMerge; also vendored to the server). In Node it is required. */
  const SM = (typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js");
  const { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, skippedKeys, TTL, SKEW_MS, num, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply,
    validSnapshot, UNSAFE_KEY, dropProtoKeys, pruneDeep, clampFuture, pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage } = SM;
  const SJ = SM.safeJSON; // the safe JSON parser (CONTRACT.md "Safe JSON")
  const FOLDER = "Trellis Sync", PREFIX = "trellis-sync-";
  const fileName = id => `${PREFIX}${id}.json`;
  const isSyncFile = n => typeof n === "string" && /^trellis-sync-[A-Za-z0-9_.-]+\.json$/.test(n);
  const deviceOfFile = n => (isSyncFile(n) ? n.slice(PREFIX.length, -5) : null);
  /** Parse and check a sync file (text or object): size, depth and record-count limits, prototype keys dropped, format
   * and version checked; returns the snapshot with empty collections filled in. Throws {code: bad_file | too_large}. */
  function parseSnapshot(text) {
    if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length); // wave 11 (CRY-03)
    let s; try { s = typeof text === "string" ? SJ.parse(text, { maxBytes: MAX_SYNC_BYTES, maxDepth: 1024 }) : { ok: true, value: dropProtoKeys(text) }; if (!s.ok) throw 0; s = s.value; } catch (e) { throw { code: "bad_file", message: "Not valid JSON" }; }
    pruneDeep(s); // R4-01: nothing nested deeper than MAX_DEPTH reaches the merge or storage
    if (s && typeof s === "object" && ["tasks", "projects", "pages"].reduce((n, k) => n + (s[k] && typeof s[k] === "object" ? Object.keys(s[k]).length : 0), 0) > MAX_RECORDS) throw { code: "too_large", message: "The sync data holds too many records, so this device didn't open it." };
    if (!validSnapshot(s)) throw { code: "bad_file", message: s && s.format === FORMAT ? "Made by a newer version of Trellis" : "Not a Trellis sync file" };
    return Object.assign({ projects: {}, pages: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }, s);
  }

  /* ---------- end-to-end encryption (optional) ----------
     Envelope v2 (wave 11 security pass, docs/SECURITY-MODEL.md):
       {format:"trellis-sync-enc", v:2, kdf:{name:"PBKDF2", hash:"SHA-256", iterations}, salt, iv, data} (base64).
       AES-256-GCM with the header (format, v, kdf, salt, iv) as associated data, so none of it can change undetected. The
       plaintext is "TRELLIS-ENC2\n" + meta + "\n" + snapshot, meta = {deviceId, savedAt, ctr}: ctr is the writing device's
       monotonic counter. Meta sits inside the ciphertext (the server learns no device ids) and is authenticated with it.
     Key: PBKDF2-SHA256 over the passphrase and the envelope's salt with the envelope's iterations (an integer between
       ENC_ITER and ENC_ITER_MAX; anything else is refused) → AES-256-GCM. The passphrase is never stored or synced; a Keyring
       keeps derived keys per salt (and iteration count, "salt#iterations" when it differs from ours) in memory, and only if
       the user asks, on this device. A wrong passphrase fails AES-GCM authentication → {code:"bad_passphrase"}.
     Integrity of the sync stream (red team CRY-01, round 2 CRY-R2-01/02/03):
       - with encryption on, a plaintext snapshot from the server or a sync folder is never merged ({code:"plaintext_rejected"}),
         not even on the first sync after encryption was turned on. The data this device had before encryption is its own
         local state, which every sync uploads anyway, so nothing needs reading from the server: server sync drops a plain
         server copy and replaces it with this device's sealed copy (a visible warning unless this is the first sync after
         turning encryption on, cfg.migrate, when a plain copy is expected); file sync skips plain files and lists them.
         Other devices keep their own data and add it when they turn encryption on with the same passphrase (they read the
         sealed copy, merge their local state and write it back sealed); another device's plaintext is never merged;
       - rollback / replay: the keyring remembers the highest ctr seen per writing device, and the IV of the envelope that
         carried it, and refuses an older envelope, or a different envelope with the same counter ({code:"rollback"}); once a
         v2 envelope was seen, a v1 envelope (no counter) is refused the same way. This state survives turning encryption
         off and on again (the salt is kept), so an old sealed copy can't be replayed after re-enabling;
       - v1 envelopes (no associated data, no meta) still decrypt until then, so older data keeps opening.
     Salt (CRY-R2-03): a device writes with its own random salt until it has opened an envelope under another salt, which
       proves the salt came from a device that knows the passphrase (the server can't make one); then, if it has not written
       yet, it joins that salt so the library keeps one salt and one key. The joined salt is only saved on the device once
       a write under it succeeded (committed()); a salt the server merely names is only used to try to read.
     Size (CRY-03): sync texts over maxSyncBytes() (50 MB; TrellisSync.setMaxBytes) are refused before parsing ({code:"too_large"}).
     Argon2id (package l-crypto, docs/SECURITY-MODEL.md section 5): a new salt gets kdf {name:"argon2id", m, t, p} (lib/kdf.js,
       loaded on the first derivation; m 64 MiB, t 3, p 1), bound into the associated data as [format, v, "argon2id", m, t, p,
       salt, iv] (v3 adds node, seq); parameters outside lib/kdf.js LIMITS are refused. Where WebAssembly can't run, a new salt
       gets PBKDF2 with ENC_ITER_NEW (600,000) iterations instead. PBKDF2 envelopes (310,000 and up) keep opening. Older
       versions refuse an Argon2id envelope ("key-derivation settings Trellis doesn't accept"): they merge and write nothing.
     Key generations (l-crypto, closes the wave-K rotation limit): the sealed meta of every envelope this version writes names
       gen (the generation of the key that sealed it: 0 at first, +1 per rotation or KDF upgrade) and retired (salts that key
       replaced). A device that opens an envelope under another salt naming a higher generation (ties: the greater salt) writes
       only under that key from then on and never under a retired salt again, so neither a server nor a holder of an old key
       can move it back (Keyring learn / switchTo). A device holding a PBKDF2 write key that is given the passphrase prepares
       an Argon2id key under a new salt and switches to it at its next write, once the passphrase has opened data (upgrade). */
  const PLAIN_REJECTED = "Sync encryption is on, but this sync data was not encrypted, so it was not used: it may have been written by a device without encryption, or replaced by someone with access to the server or folder. This device writes its own encrypted copy instead. Turn encryption on with the same passphrase on every device.";
  const ENC_FORMAT = "trellis-sync-enc", ENC_ITER = 310000, ENC_ITER_NEW = 600000, ENC_ITER_MAX = 10000000, ENC_V = 2, PT2 = "TRELLIS-ENC2\n";
  let MAX_SYNC_BYTES = 50 * 1024 * 1024; const MAX_RECORDS = 200000;
  const maxSyncBytes = () => MAX_SYNC_BYTES;
  const setMaxBytes = n => { if (Number.isFinite(n) && n > 0) MAX_SYNC_BYTES = Math.floor(n); return MAX_SYNC_BYTES; };
  /** The too_large error for sync data of n bytes (over MAX_SYNC_BYTES). */
  const tooLarge = n => ({ code: "too_large", size: n, limit: MAX_SYNC_BYTES, message: `The sync data is larger than ${Math.round(MAX_SYNC_BYTES / 1048576)} MB, so this device didn't open it.` });
  const iterOf = n => (Number.isInteger(n) && n >= ENC_ITER && n <= ENC_ITER_MAX ? n : null);
  /** The refusal for key-derivation settings outside what this version accepts (also what older versions say for Argon2id). */
  const badKdf = () => ({ code: "bad_file", message: "The encrypted sync data uses key-derivation settings Trellis doesn't accept (it may come from a newer version of Trellis, or be damaged)." });
  /* ---------- key derivation settings (PBKDF2 or Argon2id) ---------- */
  const pbk = it => ({ name: "PBKDF2", hash: "SHA-256", iterations: it });
  const isArgon = k => !!k && typeof k === "object" && k.name === "argon2id";
  /** lib/kdf.js (TrellisKdf), loaded on the first Argon2id derivation or envelope: lzSrc in the page, require in Node. */
  async function kdfLib() {
    if (typeof TrellisKdf === "object" && TrellisKdf) return TrellisKdf;
    if (typeof lzSrc === "function") { try { await lzSrc("lib/kdf.js"); } catch (e) { throw { code: "kdf_unavailable", message: "Trellis couldn't load its key-derivation code. Check the connection and try again." }; } return globalThis.TrellisKdf; }
    return require("../../lib/kdf.js");
  }
  /** The checked key-derivation settings of an envelope (v1: PBKDF2, 310,000 iterations unless it names others; v2 / v3:
   * PBKDF2-SHA-256 with iterOf iterations, or Argon2id inside lib/kdf.js LIMITS) → {name, hash, iterations} | {name, m, t, p}.
   * Throws badKdf otherwise (an older version throws the same for Argon2id). */
  async function kdfOf(env) {
    const k = env && env.kdf;
    if (env && env.v === 1) { const it = k && k.iterations != null ? iterOf(k.iterations) : ENC_ITER; if (!it) throw badKdf(); return pbk(it); }
    if (k && k.name === "PBKDF2" && k.hash === "SHA-256" && iterOf(k.iterations)) return pbk(k.iterations);
    if (isArgon(k)) { const a = (await kdfLib()).argonOf(k); if (a) return a; }
    throw badKdf();
  }
  /** A kdf argument (an iteration count or a settings object) → the settings written into an envelope. */
  const kdfField = k => (isArgon(k) ? { name: "argon2id", m: k.m, t: k.t, p: k.p } : pbk(iterOf(k && typeof k === "object" ? k.iterations : k) || ENC_ITER));
  /** The KDF part of the associated data: PBKDF2 [name, hash, iterations] (as wave 11), Argon2id [name, m, t, p]. */
  const kdfAad = k => (isArgon(k) ? [k.name, k.m, k.t, k.p] : [k && k.name, k && k.hash, k && k.iterations]);
  /** WebCrypto's SubtleCrypto, or throw {code: no_crypto} when the browser has none. */
  const subtle = () => { const c = (typeof globalThis !== "undefined" && globalThis.crypto) || null; if (!c || !c.subtle) throw { code: "no_crypto", message: "This browser can't encrypt (WebCrypto is unavailable)." }; return c.subtle; };
  const randBytes = n => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; };
  /** Base64 of bytes (btoa in chunks, Buffer in Node). */
  const toB64 = bytes => { let bin = ""; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64"); };
  /** Bytes (Uint8Array) of a base64 string (atob, Buffer in Node). */
  const fromB64 = s => { const bin = typeof atob === "function" ? atob(String(s)) : Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const isEnvelope = o => !!o && typeof o === "object" && o.format === ENC_FORMAT;
  /** The encryption envelope in text (an envelope object, or JSON text containing one), or null when it is not
   * encrypted. */
  function asEnvelope(text) { if (isEnvelope(text)) return text; if (typeof text !== "string" || text.indexOf(ENC_FORMAT) < 0) return null; const o = SJ.or(text, null, { maxDepth: 16 }); return isEnvelope(o) ? o : null; }
  const newSalt = () => toB64(randBytes(16));
  /** The AES-GCM 256 key (extractable) for a passphrase and base64 salt: kdf an iteration count or {name: "PBKDF2",
   * iterations} (PBKDF2-SHA-256, checked by iterOf), or {name: "argon2id", m, t, p} (lib/kdf.js; kdf_unavailable where
   * WebAssembly can't run). Throws needs_passphrase without one. */
  async function deriveKey(passphrase, saltB64, iterations = ENC_ITER) {
    if (!passphrase) throw { code: "needs_passphrase", message: "Enter the sync passphrase." };
    if (isArgon(iterations)) return subtle().importKey("raw", await (await kdfLib()).derive(passphrase, fromB64(saltB64), iterations), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
    const it = iterOf(iterations && typeof iterations === "object" ? iterations.iterations : iterations); if (!it) throw badKdf();
    const base = await subtle().importKey("raw", new TextEncoder().encode(String(passphrase)), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations: it }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  }
  /** Additional authenticated data of a v2 envelope: its format, version, KDF parameters, salt and IV, so none of them
   * can be changed without failing decryption. */
  const aadOf = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, ...kdfAad(env.kdf), env.salt, env.iv]));
  /** Encrypt text (with meta as a JSON header line) into a v2 envelope {format, v, kdf, salt, iv, data} with a fresh
   * 12-byte IV; iterations: an iteration count or the key's settings (kdfField). */
  async function encryptText(text, key, saltB64, iterations = ENC_ITER, meta = null) {
    const iv = randBytes(12);
    const env = { format: ENC_FORMAT, v: ENC_V, kdf: kdfField(iterations), salt: saltB64, iv: toB64(iv) };
    const pt = PT2 + JSON.stringify(meta || {}) + "\n" + text;
    env.data = toB64(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aadOf(env) }, key, new TextEncoder().encode(pt)));
    return env;
  }
  /** Decrypt an envelope → {text, meta, v}. v2 authenticates the header; v1 (wave ≤ 10) has neither header binding nor meta. */
  async function openEnvelope(env, key) {
    if (!isEnvelope(env) || (env.v !== 1 && env.v !== 2)) throw { code: "bad_file", message: "Made by a newer version of Trellis" };
    if (typeof env.iv !== "string" || typeof env.data !== "string") throw { code: "bad_file", message: "The encrypted sync data is damaged." };
    if (env.v === 2) await kdfOf(env);
    if (typeof env.data === "string" && env.data.length > MAX_SYNC_BYTES * 1.4) throw tooLarge(env.data.length);
    let pt;
    try { pt = await subtle().decrypt(env.v === 2 ? { name: "AES-GCM", iv: fromB64(env.iv), additionalData: aadOf(env) } : { name: "AES-GCM", iv: fromB64(env.iv) }, key, fromB64(env.data)); }
    catch (e) { throw { code: "bad_passphrase", salt: env.salt, message: "The sync passphrase is wrong, so the encrypted sync data couldn't be opened." }; }
    const text = new TextDecoder().decode(pt);
    if (env.v === 1) return { text, meta: null, v: 1 };
    const a = text.indexOf("\n", PT2.length);
    if (!text.startsWith(PT2) || a < 0) throw { code: "bad_file", message: "The encrypted sync data is damaged." };
    const meta = SJ.or(text.slice(PT2.length, a), null, { maxBytes: 1048576, maxDepth: 32 });
    return { text: text.slice(a + 1), meta: meta && typeof meta === "object" ? meta : {}, v: 2 };
  }
  async function decryptEnvelope(env, key) { return (await openEnvelope(env, key)).text; }
  /* ---------- sealed delta batches (envelope v3; CONTRACT.md "Delta sync", "Encrypted relay") ----------
     {format:"trellis-sync-enc", v:3, kdf, salt, iv, data, node, seq}: the batch's sender (its HLC node id) and its own
     sequence number travel in clear, so the server can store and relay batches by node and seq without reading them, and are
     bound as associated data with the header (AES-256-GCM), so a batch moved to another node or seq does not open. Plaintext
     "TRELLIS-ENC3\n" + meta + "\n" + payload, meta = {node, seq, prev, vector}: prev = the IV of the sender's previous batch
     (a chain: a substituted or forked batch is seen), vector = what the sender had applied when it sealed it (a batch of
     another node the server withholds is seen). */
  const PT3 = "TRELLIS-ENC3\n";
  const NODE_RE = /^[0-9a-z]{1,16}$/;
  /** Additional authenticated data of a v3 batch envelope: as v2 plus the sender node and sequence number. */
  const aad3 = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, ...kdfAad(env.kdf), env.salt, env.iv, env.node, env.seq]));
  /** Encrypt a delta batch into a v3 envelope bound to meta.node and meta.seq (meta also travels as the header line). */
  async function encryptBatch(text, key, saltB64, iterations, meta) {
    const iv = randBytes(12);
    const env = { format: ENC_FORMAT, v: 3, kdf: kdfField(iterations), salt: saltB64, iv: toB64(iv), node: meta.node, seq: meta.seq };
    env.data = toB64(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad3(env) }, key, new TextEncoder().encode(PT3 + JSON.stringify(meta) + "\n" + text)));
    return env;
  }
  /** Open a v3 batch → {text, meta}. {code:"tampered"} when it does not authenticate under the key (moved to another node or
      seq, changed), or its sealed node / seq differ from the clear ones. */
  async function openBatch(env, key) {
    if (!isEnvelope(env) || env.v !== 3 || typeof env.iv !== "string" || typeof env.data !== "string" || !NODE_RE.test(String(env.node)) || !Number.isInteger(env.seq)) throw { code: "bad_file", message: "Not a sealed Trellis sync batch." };
    await kdfOf(env);
    if (env.data.length > MAX_SYNC_BYTES * 1.4) throw tooLarge(env.data.length);

    let pt; try { pt = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(env.iv), additionalData: aad3(env) }, key, fromB64(env.data)); }
    catch (e) { throw { code: "tampered", node: env.node, seq: env.seq, message: "A sync batch from the server did not authenticate (it was changed, or moved to another device or position), so it was not used." }; }
    const text = new TextDecoder().decode(pt); const a = text.indexOf("\n", PT3.length);
    let meta = null; if (text.startsWith(PT3) && a > 0) { meta = SJ.or(text.slice(PT3.length, a), null, { maxBytes: 1048576, maxDepth: 32 }); }
    if (!meta || meta.node !== env.node || meta.seq !== env.seq) throw { code: "tampered", node: env.node, seq: env.seq, message: "A sync batch's sealed sender or position differs from the one it was delivered under: it was not used." };
    return { text: text.slice(a + 1), meta };
  }
  /* ---------- envelope v4: signed sealed batches on a channel (docs/P2P-MULTIUSER-PLAN.md "F-B"; CONTRACT.md "Envelope v4") ----------
     {format:"trellis-sync-enc", v:4, ch, epoch, iv, data, node, seq, kid, sig}. Only for the new channels ("p2p:<gid>",
     "space:<id>"), opt-in: the server relay with a passphrase keeps v3 and nothing sends v4 yet. The key is a random
     AES-256 group key per channel and epoch (lib/roster.js rotate), never passphrase-derived. kid = the signer's identity
     fingerprint (js/spaces/identity.js); sig = ECDSA P-256 / SHA-256 (IEEE P1363, base64) over aad4 || SHA-256(UTF-8 of data), aad4 =
     JSON [format, v, ch, epoch, iv, node, seq, kid], which is also the AES-GCM associated data. Plaintext "TRELLIS-ENC4\n" +
     {node, seq, prev, vector, low, at} + "\n" + payload, as v3 plus low (an HLC watermark) and at (sealing time). A group
     key holder can still read, but can no longer forge another device's batch: the signature names the key, and the
     roster binds the node to that key. */
  const PT4 = "TRELLIS-ENC4\n";
  const KID_RE = /^[a-z2-7]{26}$/, CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/, IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/;
  const isFn = f => f instanceof Function;
  const ownKey = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k); // node ids such as "constructor" are valid
  const ENV4_KEYS = ["format", "v", "ch", "epoch", "iv", "data", "node", "seq", "kid", "sig"];
  const aad4 = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.seq, env.kid]));
  /** SHA-256 of a signature's text, base64 (a batch's identity in a hash chain, R13-06). */
  async function sigHash(sig) { return toB64(new Uint8Array(await subtle().digest("SHA-256", new TextEncoder().encode(String(sig))))); }
  /** The bytes a v4 envelope signature covers: its AAD followed by the SHA-256 of its data. */
  async function sigInput4(env) {
    const a = aad4(env); const h = new Uint8Array(await subtle().digest("SHA-256", new TextEncoder().encode(env.data)));
    const out = new Uint8Array(a.length + h.length); out.set(a, 0); out.set(h, a.length); return out;
  }
  const pub4 = new Map();
  /** ECDSA P-256 / SHA-256 verify with a base64 SPKI public key (false on any malformed input). */
  async function verifySig(spki, bytes, sigB64) {
    try {
      let k = pub4.get(spki);
      if (!k) { k = await subtle().importKey("spki", fromB64(spki), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]); if (pub4.size > 1000) pub4.clear(); pub4.set(spki, k); }
      return !!(await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, fromB64(sigB64), bytes));
    } catch (e) { return false; }
  }
  /** A flat v4 envelope with well-formed fields, on channel ch (caps: CRY-03; nothing nested: R4-01). */
  function shape4(env) {
    if (!isEnvelope(env) || env.v !== 4 || Array.isArray(env)) return "bad_file";
    if (!Object.keys(env).every(k => ENV4_KEYS.includes(k))) return "bad_file";
    if (typeof env.ch !== "string" || !CH_RE.test(env.ch) || !Number.isSafeInteger(env.epoch) || env.epoch < 1) return "bad_file";
    if (typeof env.iv !== "string" || !IV_RE.test(env.iv) || typeof env.data !== "string" || !NODE_RE.test(String(env.node)) || typeof env.node !== "string") return "bad_file";
    if (!Number.isSafeInteger(env.seq) || env.seq < 1 || typeof env.kid !== "string" || !KID_RE.test(env.kid) || typeof env.sig !== "string" || !SIG_RE.test(env.sig)) return "bad_file";
    if (env.data.length > MAX_SYNC_BYTES * 1.4) return "too_large";
    return null;
  }
  /** Seal and sign one v4 batch. hdr {ch, epoch}; meta {node, seq, prev, vector, low?, at?, rh?, re?, ph?, hw?}; signer {kid, sign(bytes) → Uint8Array | base64}. */
  async function encryptBatch4(text, key, hdr, meta, signer) {
    const iv = randBytes(12);
    const env = { format: ENC_FORMAT, v: 4, ch: hdr.ch, epoch: hdr.epoch, iv: toB64(iv), data: "", node: meta.node, seq: meta.seq, kid: signer.kid, sig: "" };
    const m = { node: meta.node, seq: meta.seq, prev: meta.prev || "", vector: meta.vector || {}, low: meta.low || null, at: Number.isFinite(meta.at) ? meta.at : Date.now() };
    // red team R13-10 (E2E spaces): the writer's roster heads and epoch when it sealed, so a reader can tell a batch sealed
    // under an epoch its writer knew was replaced from one sealed on a stale (or forked) roster
    if (Array.isArray(meta.rh)) { m.rh = meta.rh.slice(0, 16); m.re = Number(meta.re) || 0; }
    // red team R13-06: ph = SHA-256 (base64) of the previous batch's signature: the chain is hash-linked (prev, an IV the
    // writer chooses, is not binding against the writer itself), so a removal's cutoff can pin a whole chain
    if (typeof meta.ph === "string") m.ph = meta.ph;
    // step P5: hw = the writer's own coverage (every operation of its node before hw is in this batch or an earlier one)
    if (Number.isSafeInteger(meta.hw) && meta.hw >= 0) m.hw = meta.hw;
    env.data = toB64(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad4(env) }, key, new TextEncoder().encode(PT4 + JSON.stringify(m) + "\n" + text)));
    const s = await signer.sign(await sigInput4(env));
    env.sig = typeof s === "string" ? s : toB64(s);
    return env;
  }
  /** Decrypt a v4 batch (shape, signature and replay checked by the caller) → {text, meta}; {code:"tampered"} otherwise. */
  async function decryptBatch4(env, key) {
    let pt; try { pt = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(env.iv), additionalData: aad4(env) }, key, fromB64(env.data)); }
    catch (e) { throw { code: "tampered", node: env.node, seq: env.seq, message: "A signed sync batch did not decrypt under the channel key: it was not used." }; }
    const text = new TextDecoder().decode(pt); const a = text.indexOf("\n", PT4.length);
    let meta = null;
    if (text.startsWith(PT4) && a > 0 && a - PT4.length <= 1048576) { meta = SJ.or(text.slice(PT4.length, a), null, { maxBytes: 1048576, maxDepth: 1024 }); }
    if (meta && typeof meta === "object") pruneDeep(meta); // R4-01
    if (!meta || typeof meta !== "object" || meta.node !== env.node || meta.seq !== env.seq) throw { code: "tampered", node: env.node, seq: env.seq, message: "A sync batch's sealed sender or position differs from the one it was delivered under: it was not used." };
    return { text: text.slice(a + 1), meta };
  }
  const exportKey = async key => toB64(await subtle().exportKey("raw", key));
  const importKey = b64 => subtle().importKey("raw", fromB64(b64), { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
  /* ---------- attachment blobs under sync encryption (red team CRY-R2-04) ----------
     With encryption on, a large attachment goes to the sync server's blob store sealed: body = "TRB1" + iv(12) + AES-256-GCM
     ciphertext (associated data "TRB1"). The keys come from the sync key of the salt in use, through HKDF-SHA256 (separate
     infos for the cipher key and the IV key), so a blob opens on every device that holds the sync key. The IV is
     HMAC-SHA256(ivKey, file)[0..12] (deterministic, SIV style): the same file under the same key gives the same blob, so the
     server still stores it once, and different files never share an IV. The blob's name is the SHA-256 of that body, so
     the server's hash check still works but tells it nothing about the file (no known-file oracle). The attachment record
     carries {blob: <sha256 of body>, blobEnc: {v: 1, salt}} inside the sealed snapshot. */
  const BLOB_MAGIC = "TRB1"; const blobKeyCache = new WeakMap();
  /** Keys for encrypted attachment files derived from the sync key with HKDF (an AES-GCM key and an HMAC key for
   * deterministic IVs); cached per sync key. */
  async function blobKeys(syncKey) {
    if (blobKeyCache.has(syncKey)) return blobKeyCache.get(syncKey);
    const raw = await subtle().exportKey("raw", syncKey);
    const base = await subtle().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    const hk = info => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode(info) });
    const out = {
      enc: await subtle().deriveKey(hk("trellis-blob-enc-v1"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
      iv: await subtle().deriveKey(hk("trellis-blob-iv-v1"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
    };
    blobKeyCache.set(syncKey, out); return out;
  }
  /** A Uint8Array view of a Uint8Array, ArrayBuffer or typed array; null for anything else. */
  const blobBytes = b => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : null);
  /** Seal a file's bytes with the sync key → Uint8Array body for the blob store. */
  async function sealBlob(bytes, syncKey) {
    const pt = blobBytes(bytes); if (!pt) throw { code: "bad_file", message: "Not a file." };
    const k = await blobKeys(syncKey); const magic = new TextEncoder().encode(BLOB_MAGIC);
    const iv = new Uint8Array(await subtle().sign("HMAC", k.iv, pt)).slice(0, 12);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: magic }, k.enc, pt));
    const out = new Uint8Array(magic.length + iv.length + ct.length); out.set(magic, 0); out.set(iv, magic.length); out.set(ct, magic.length + iv.length);
    return out;
  }
  /** Open a sealed blob body → Uint8Array of the file. {code:"bad_file"} when it isn't one or doesn't authenticate. */
  async function openBlob(bytes, syncKey) {
    const b = blobBytes(bytes); const magic = new TextEncoder().encode(BLOB_MAGIC);
    if (!b || b.length < magic.length + 12 + 16 || String.fromCharCode(...b.subarray(0, magic.length)) !== BLOB_MAGIC) throw { code: "bad_file", message: "The file from the sync server isn't an encrypted Trellis file." };
    const k = await blobKeys(syncKey);
    try { return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: b.slice(magic.length, magic.length + 12), additionalData: magic }, k.enc, b.subarray(magic.length + 12))); }
    catch (e) { throw { code: "bad_file", message: "The file from the sync server couldn't be decrypted: it was changed, or needs another sync passphrase." }; }
  }
  /** SHA-256 hex of bytes (the blob store's name for a body). */
  async function sha256Hex(bytes) { const h = new Uint8Array(await subtle().digest("SHA-256", blobBytes(bytes))); let o = ""; for (const x of h) o += x.toString(16).padStart(2, "0"); return o; }
  /** A codec turns sync text into what's stored (encode) and back (decode). PLAIN passes text through but refuses envelopes. */
  const PLAIN = {
    on: false,
    async encode(text) { return text; },
    async decode(text) {
      if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length);
      const env = asEnvelope(text); if (env) throw { code: "needs_passphrase", salts: [env.salt], encryptedOff: true, message: "The sync data is encrypted. Turn on sync encryption and enter the passphrase." }; return text;
    },
  };
  /** Keyring codec: cfg {on, salt, iterations, kdf, gen, retired, ctr, seen, seenIv, seenV2, migrate, fresh, writePlain, onState,
      onSwitch}. Keys are CryptoKeys per key id: the salt (PBKDF2 with cfg.iterations, the wave-11 form, so remembered keys keep
      their ids), "salt#iterations" for another iteration count, "salt#argon2id:m:t:p" for Argon2id. cfg.kdf is the write key's
      settings (absent: PBKDF2 with cfg.iterations); gen its generation, retired the salts it replaced (never written again).
      The passphrase only passes through unlock(). */
  function Keyring(cfg = {}) {
    const keys = new Map();
    const ownIter = () => iterOf(cfg.iterations) || ENC_ITER;
    const keyId = (salt, k) => (isArgon(k) ? `${salt}#argon2id:${k.m}:${k.t}:${k.p}` : (() => { const it = k && typeof k === "object" ? k.iterations : k; return !it || it === ownIter() ? salt : salt + "#" + it; })());
    const splitId = id => {
      const s = String(id); const i = s.indexOf("#"); if (i < 0) return [s, pbk(ownIter())];
      const rest = s.slice(i + 1), a = /^argon2id:(\d+):(\d+):(\d+)$/.exec(rest);
      return [s.slice(0, i), a ? { name: "argon2id", m: +a[1], t: +a[2], p: +a[3] } : pbk(iterOf(Number(rest)) || ownIter())];
    };
    const writeKdf = () => (isArgon(cfg.kdf) ? cfg.kdf : cfg.kdf && iterOf(cfg.kdf.iterations) ? pbk(cfg.kdf.iterations) : pbk(ownIter()));
    const writeId = () => (cfg.salt ? keyId(cfg.salt, writeKdf()) : null);
    const changed = () => { try { if (typeof cfg.onState === "function") cfg.onState(kr.state()); } catch (e) { /* never fail a sync */ } };
    /* CRY-R2-03: join the salt of an envelope that opened (only a passphrase holder can make one) while nothing was written
       under ours yet; saved once a write under it succeeds (committed). Any KDF: the joined key's settings become ours. */
    const joinable = env => cfg.fresh && !cfg.adopted && env.salt && env.salt !== cfg.salt && !retiredHas(env.salt);
    const adopt = (salt, k) => { cfg.prevSalt = cfg.salt; cfg.prevKdf = cfg.kdf || null; cfg.salt = salt; cfg.kdf = k; cfg.adopted = true; };
    /* ---------- key generations (l-crypto; see the header) ---------- */
    const retiredHas = s => Array.isArray(cfg.retired) && cfg.retired.includes(s);
    const ownGen = () => (Number.isSafeInteger(cfg.gen) && cfg.gen >= 0 ? cfg.gen : -1);
    const SALT_RE = /^[A-Za-z0-9+/=]{8,64}$/;
    /** Never write under salt s again (kept: the newest 32). */
    const retire = s => { if (!s || retiredHas(s) || !SALT_RE.test(s)) return; cfg.retired = [...(Array.isArray(cfg.retired) ? cfg.retired : []), s].slice(-32); };
    /** Write under salt s with settings k as generation n from now on; the old write salt is retired. via: "follow" | "upgrade"
        (cfg.onSwitch runs: re-register this device, re-seal the snapshot) | "rotate" (the caller does that itself). */
    function switchTo(s, k, n, via) {
      if (cfg.salt && cfg.salt !== s) retire(cfg.salt);
      if (cfg.adopted && cfg.prevSalt && cfg.prevSalt !== s) retire(cfg.prevSalt);
      cfg.salt = s; cfg.kdf = k; cfg.gen = n; cfg.adopted = false; cfg.prevSalt = null; cfg.prevKdf = null; cfg.fresh = false; cfg.upgrade = null;
      if (Array.isArray(cfg.retired) && cfg.retired.includes(s)) cfg.retired = cfg.retired.filter(x => x !== s);
      changed();
      if (via !== "rotate" && cfg.onSwitch) { try { cfg.onSwitch({ salt: s, gen: n, via }); } catch (e) { /* never fail a sync */ } }
    }
    /** After an envelope (v2) or batch (v3) under key id opened with sealed meta: join or follow a newer key generation, and
        take the retired list sealed under the key this device writes with (an old key's holder can't seal under it). */
    function learn(env, k, meta, id) {
      if (cfg.upgrade && !cfg.upgrade.ok && (cfg.upgrade.with || []).includes(id)) cfg.upgrade.ok = true; // the passphrase opened data
      const n = meta && Number.isSafeInteger(meta.gen) && meta.gen >= 0 && meta.gen <= 1e6 ? meta.gen : null;
      let ch = false;
      if (joinable(env)) { adopt(env.salt, k); if (n != null) cfg.gen = n; ch = true; }
      else if (n != null && env.salt !== cfg.salt && !retiredHas(env.salt) && (n > ownGen() || (n === ownGen() && String(env.salt) > String(cfg.salt)))) { switchTo(env.salt, k, n, "follow"); ch = true; }
      if (env.salt === cfg.salt && meta && Array.isArray(meta.retired)) meta.retired.slice(0, 32).forEach(s => { if (typeof s === "string" && s !== cfg.salt && !retiredHas(s)) { retire(s); ch = true; } });
      if (env.salt !== cfg.salt) { cfg.oldAt = Date.now(); ch = true; }
      return ch;
    }
    /** Before a write: a prepared Argon2id key (unlock) replaces a PBKDF2 write key once the passphrase opened data; it is
        dropped when the write key is already Argon2id (another device upgraded first and this one followed). */
    function maybeUpgrade() {
      const u = cfg.upgrade; if (!u) return;
      const id = keyId(u.salt, u.kdf);
      if (isArgon(writeKdf()) || !keys.has(id)) { if (u.salt !== cfg.salt && u.salt !== cfg.prevSalt) keys.delete(id); cfg.upgrade = null; return; }
      if (u.ok) switchTo(u.salt, u.kdf, Math.max(0, ownGen()) + 1, "upgrade");
    }
    /** This key's generation and the salts it replaced, sealed in the meta of every envelope written. */
    const genMeta = () => Object.assign({ gen: Math.max(0, ownGen()) }, Array.isArray(cfg.retired) && cfg.retired.length ? { retired: cfg.retired.slice(-32) } : {});
    const oldKeyGone = () => ({ code: "bad_file", old: true, message: "This sync data is sealed with an older key that this device has forgotten, so it was not used. Sync the device that wrote it with the current passphrase." });
    /** The settings for a new salt → {kdf, key}: with cfg.auto (the app's SyncEnc) Argon2id (lib/kdf.js DEFAULT), or PBKDF2 at
        ENC_ITER_NEW where it can't run; without it (a bare Keyring, as before) PBKDF2 with cfg.iterations. */
    async function freshKey(passphrase, s) {
      if (!cfg.auto) { const k = pbk(ownIter()); return { kdf: null, key: await deriveKey(passphrase, s, k) }; }
      try { const k = (await kdfLib()).DEFAULT; return { kdf: kdfField(k), key: await deriveKey(passphrase, s, k) }; }
      catch (e) { if (!(e && e.code === "kdf_unavailable")) throw e; cfg.noArgon = true; return { kdf: pbk(ENC_ITER_NEW), key: await deriveKey(passphrase, s, ENC_ITER_NEW) }; }
    }
    const rollback = (dev, v1) => ({ code: "rollback", device: dev || null, message: v1 ? "The sync data is an older, unprotected copy (or a Trellis version too old to sync with this one): it was not used. Update Trellis on every device, then sync again." : "The sync data is older than data this device has already seen, so it may have been rolled back or replayed: it was not used. Sync from a device that has your latest data." });
    const chKeys = new Map(); // channel id → Map(epoch → AES-GCM CryptoKey), memory only
    const kr = {
      get on() { return !!cfg.on; }, get salt() { return cfg.salt || null; }, get iterations() { return ownIter(); },
      /** The write key's settings ({name: "PBKDF2", hash, iterations} | {name: "argon2id", m, t, p}), its generation and key id. */
      get kdf() { return writeKdf(); }, get gen() { return ownGen(); }, get writeId() { return writeId(); },
      /** The salt to save on this device: a joined salt (CRY-R2-03) only once a write under it succeeded. */
      get savedSalt() { return (cfg.adopted ? cfg.prevSalt : cfg.salt) || null; },
      configure(c) { cfg = Object.assign({}, cfg, c); return kr; },
      /** Whether the key of id is held; the current salt alone means the write key, whatever its settings. */
      hasKey(salt = cfg.salt) { return !!salt && (keys.has(salt) || (salt === cfg.salt && keys.has(writeId()))); },
      salts() { return [...keys.keys()]; },
      setKey(salt, key) { keys.set(salt, key); },
      /** The key of id (the current salt alone: the write key). */
      getKey(salt) { return keys.get(salt) || (salt && salt === cfg.salt ? keys.get(writeId()) : null) || null; },
      forget(salt) { if (salt) keys.delete(salt); else keys.clear(); },
      /** Make this device write under key (settings k) of a new salt from now on (SyncEnc.rotate): the next generation, the old
          write salt retired. Keys of older salts stay, read-only, until forgetOld(). */
      rotateTo(s, k, key) { keys.set(keyId(s, k), key); switchTo(s, k, Math.max(0, ownGen()) + 1, "rotate"); },
      /** rotateTo a new salt and the key passphrase gives it (freshKey: Argon2id with cfg.auto) → the salt. */
      async rotateWith(passphrase) { const s = newSalt(); const f = await freshKey(passphrase, s); kr.rotateTo(s, f.kdf, f.key); return s; },
      /** Drop every key but the write key (and a prepared upgrade): "Forget old keys" once the data was sealed again. → count. */
      forgetOld() { const keep = new Set([writeId(), cfg.upgrade && keyId(cfg.upgrade.salt, cfg.upgrade.kdf)]); let n = 0; for (const id of [...keys.keys()]) if (!keep.has(id)) { keys.delete(id); n++; } cfg.oldAt = 0; changed(); return n; },
      /** Older keys held (read-only) and when one last opened data: {count, at}. */
      oldKeys() { const w = writeId(); return { count: [...keys.keys()].filter(id => id !== w && !(cfg.upgrade && id === keyId(cfg.upgrade.salt, cfg.upgrade.kdf))).length, at: Number(cfg.oldAt) || 0 }; },
      /** Replay-protection state to persist on this device: {ctr, seen: {deviceId: ctr}, seenIv: {deviceId: iv}, seenV2,
          migrate, fresh} (fresh: nothing written under the saved salt yet, so it may still join the library's salt). */
      state() { return { ctr: cfg.ctr || 0, seen: Object.assign({}, cfg.seen || {}), seenIv: Object.assign({}, cfg.seenIv || {}), seenV2: !!cfg.seenV2, migrate: !!cfg.migrate, fresh: !!(cfg.adopted || cfg.fresh),
        // l-crypto: the saved write key's settings (a joined key's only once committed, like its salt), generation, retired salts
        ...((cfg.adopted ? cfg.prevKdf : cfg.kdf) ? { kdf: cfg.adopted ? cfg.prevKdf : cfg.kdf } : {}), ...(ownGen() >= 0 && !cfg.adopted ? { gen: ownGen() } : {}),
        ...(Array.isArray(cfg.retired) && cfg.retired.length ? { retired: cfg.retired.slice() } : {}), ...(cfg.oldAt ? { oldAt: cfg.oldAt } : {}),
        // sealed delta batches: this device's last accepted batch (seq, IV), a sealed batch not yet acknowledged, and per node the
        // last batch applied (seq, IV): replay protection extended to per-node sequence numbers (CONTRACT.md "Encrypted relay")
        bseq: cfg.bseq || 0, bprev: cfg.bprev || "", bpend: cfg.bpend || null, bseen: Object.assign({}, cfg.bseen || {}), bseenIv: Object.assign({}, cfg.bseenIv || {}),
        // envelope v4 channels (channel()): their own seq streams, only once a channel was used
        ...(cfg.ch && typeof cfg.ch === "object" && Object.keys(cfg.ch).length ? { ch: JSON.parse(JSON.stringify(cfg.ch)) } : {}) }; },
      /** Derive keys for our salt and for the other key ids the sync data names. Without a salt of our own we make a random
          one; salts named by the sync data are only read with (a salt is joined after an envelope opened with it, CRY-R2-03).
          A key already held is kept: after a key rotation elsewhere a device asked for the new passphrase must not replace
          the working key of its own (older) salt with one derived from the new passphrase, or it would seal its next copy
          under a key no other device has (they then fail with bad_passphrase; k-data, test/wave11-sec.test.js W11X-U08). */
      async unlock(passphrase, salts = []) {
        const derived = [];
        if (!cfg.salt) { // a new salt: Argon2id (PBKDF2 600k where it can't run); it may still join the library's (CRY-R2-03)
          const s = newSalt(), f = await freshKey(passphrase, s);
          cfg.salt = s; cfg.kdf = f.kdf; cfg.fresh = true; cfg.adopted = false; cfg.prevSalt = null; keys.set(keyId(s, f.kdf), f.key); derived.push(keyId(s, f.kdf));
          if (isArgon(f.kdf)) cfg.upgrade = { salt: s, kdf: f.kdf, ok: true, with: [] }; // joining a PBKDF2 library: back to it at the next write
          changed();
        }
        const want = [...new Set([writeId(), ...salts])].filter(id => !keys.has(id));
        for (const id of want) { const [s, k] = splitId(id); keys.set(id, await deriveKey(passphrase, s, k)); derived.push(id); }
        // l-crypto: a PBKDF2 write key gets an Argon2id successor under a new salt, used from the next write once this
        // passphrase has opened data (a key held already is compared now: a wrong passphrase prepares nothing)
        if (cfg.auto && cfg.on && !isArgon(writeKdf()) && !cfg.noArgon && !(cfg.upgrade && keys.has(keyId(cfg.upgrade.salt, cfg.upgrade.kdf)))) {
          let ok = false;
          if (!derived.includes(writeId())) { try { ok = (await exportKey(await deriveKey(passphrase, cfg.salt, writeKdf()))) === (await exportKey(keys.get(writeId()))); } catch (e) { ok = false; } if (!ok) return cfg.salt; }
          const s = newSalt(); let f = null;
          try { f = await freshKey(passphrase, s); } catch (e) { f = null; }
          if (f && isArgon(f.kdf)) { keys.set(keyId(s, f.kdf), f.key); cfg.upgrade = { salt: s, kdf: f.kdf, ok, with: derived.slice() }; }
        } else if (cfg.upgrade && !cfg.upgrade.ok) cfg.upgrade.with = [...new Set([...(cfg.upgrade.with || []), ...derived])];
        return cfg.salt;
      },
      /** The first pull after turning encryption on is over (a plain server copy was expected then; later it is warned about). */
      endMigration() { if (cfg.migrate) { cfg.migrate = false; changed(); } },
      /** The encrypted copy was written: the migration is over, and a joined salt is now this device's salt (saved). */
      committed() {
        if (!cfg.on || cfg.writePlain) return;
        let ch = false;
        if (cfg.migrate) { cfg.migrate = false; ch = true; }
        if (cfg.adopted) { if (cfg.prevSalt && cfg.prevSalt !== cfg.salt) { keys.delete(cfg.prevSalt); keys.delete(keyId(cfg.prevSalt, cfg.prevKdf || pbk(ownIter()))); } cfg.adopted = false; cfg.prevSalt = null; cfg.prevKdf = null; ch = true; }
        if (ch) changed();
      },
      /** meta: {deviceId, savedAt} of the snapshot being written (sealed inside the envelope with a fresh counter). */
      async encode(text, meta = {}) {
        if (!cfg.on) return text;
        if (!cfg.writePlain) maybeUpgrade();
        const key = cfg.salt && keys.get(writeId());
        if (!key) throw { code: "needs_passphrase", salts: cfg.salt ? [writeId()] : [], message: "Enter the sync passphrase to sync." };
        if (cfg.writePlain) return text; // turning encryption off: read with the key, write plain
        cfg.fresh = false; if (ownGen() < 0 && !cfg.adopted) cfg.gen = 0;
        const ctr = Math.max((Number(cfg.ctr) || 0) + 1, Date.now()); const dev = meta && typeof meta.deviceId === "string" ? meta.deviceId : null;
        cfg.ctr = ctr; cfg.seenV2 = true; // cfg.migrate ends in committed(), once the encrypted copy was written
        // vector (delta sync): the batches of each node this snapshot carries, sealed with it so the server cannot claim more;
        // gen / retired (l-crypto): this key's generation and the salts it replaced
        const env = await encryptText(text, key, cfg.salt, writeKdf(), Object.assign({ deviceId: dev, savedAt: meta && meta.savedAt != null ? meta.savedAt : null, ctr }, meta && meta.vector && typeof meta.vector === "object" ? { vector: meta.vector } : {}, meta && meta.partial === true ? { partial: true } : {}, genMeta()));
        if (dev) { cfg.seen = Object.assign({}, cfg.seen, { [dev]: ctr }); cfg.seenIv = Object.assign({}, cfg.seenIv, { [dev]: env.iv }); }
        changed();
        return JSON.stringify(env);
      },
      async decode(text) {
        if (typeof text === "string" && text.length > MAX_SYNC_BYTES) throw tooLarge(text.length);
        const env = asEnvelope(text);
        if (!env) {
          // CRY-R2-01: never merged while encryption is on, not even on the first sync after turning it on (migrating)
          if (cfg.on && !cfg.writePlain) throw { code: "plaintext_rejected", migrating: !!cfg.migrate, message: PLAIN_REJECTED };
          return text; // encryption off, or turning it off (writePlain: read with the key, write plain)
        }
        if (!cfg.on) return PLAIN.decode(text);
        const k = await kdfOf(env);
        const id = keyId(env.salt, k);
        const key = keys.get(id);
        if (!key) throw retiredHas(env.salt) ? oldKeyGone() : { code: "needs_passphrase", salts: [id], message: "Enter the sync passphrase to open the encrypted sync data." };
        const o = await openEnvelope(env, key);
        kr.lastMeta = o.meta || null; // the sealed meta of the envelope just opened (its vector: sync-delta.js)
        if (o.v === 1) { if (cfg.seenV2) throw rollback(null, true); if (joinable(env)) { adopt(env.salt, k); changed(); } return o.text; }
        const dev = typeof o.meta.deviceId === "string" ? o.meta.deviceId : ""; const c = Number(o.meta.ctr) || 0;
        const seen = cfg.seen || {}, seenIv = cfg.seenIv || {}; const prev = Number(seen[dev]) || 0;
        if (dev && prev > c) throw rollback(dev, false);
        // CRY-R2-02: the same counter on a different envelope (another IV) is a replay or a forked writer, never the copy we saw
        if (dev && c && prev === c && seenIv[dev] && seenIv[dev] !== env.iv) throw rollback(dev, false);
        let ch = false;
        if (!cfg.seenV2) { cfg.seenV2 = true; ch = true; }
        if (dev && c && (c > prev || !seenIv[dev])) { cfg.seen = Object.assign({}, seen, { [dev]: c }); cfg.seenIv = Object.assign({}, seenIv, { [dev]: env.iv }); ch = true; }
        if (learn(env, k, o.meta, id)) ch = true;
        if (ch) changed();
        return o.text;
      },
      /* ---------- sealed delta batches (envelope v3, see openBatch above) ---------- */
      /** Seal this device's next batch (text = the payload JSON): seq = the last accepted one + 1, prev = its IV. Kept as
          pending until the server acknowledges it (batchAccepted), so a lost answer resends the same envelope. */
      async sealBatch(text, m) {
        if (!cfg.on || cfg.writePlain) throw { code: "plaintext_rejected", message: PLAIN_REJECTED };
        maybeUpgrade();
        const key = cfg.salt && keys.get(writeId());
        if (!key) throw { code: "needs_passphrase", salts: cfg.salt ? [writeId()] : [], message: "Enter the sync passphrase to sync." };
        if (!NODE_RE.test(String(m && m.node))) throw { code: "bad_file", message: "No node id for the sync batch." };
        cfg.fresh = false; if (ownGen() < 0 && !cfg.adopted) cfg.gen = 0;
        const env = await encryptBatch(text, key, cfg.salt, writeKdf(), Object.assign({ node: m.node, seq: (Number(cfg.bseq) || 0) + 1, prev: cfg.bprev || "", vector: m.vector || {} }, genMeta()));
        cfg.bpend = env; changed(); return env;
      },
      /** The server stored this device's batch (its vector names the seq): the next one follows it. */
      batchAccepted(env) { cfg.bseq = env.seq; cfg.bprev = env.iv; if (cfg.bpend && cfg.bpend.iv === env.iv) cfg.bpend = null; cfg.bseen = Object.assign({}, cfg.bseen, { [env.node]: env.seq }); cfg.bseenIv = Object.assign({}, cfg.bseenIv, { [env.node]: env.iv }); changed(); },
      pendingBatch() { return cfg.bpend || null; },
      /** Open a batch from the server, with replay protection per node (CRY-R2-02 extended to sequence numbers): a plain
          object is never used while encryption is on (plaintext_rejected); a seq at or below the last one applied from that
          node is a replay ({code: "replay"}; the very same envelope again is {dup: true}); a seq past the next one expected
          (expect = the node's seq this device has, from batches or an authenticated snapshot) is a batch the server dropped
          ({code: "gap"}), except up to upTo: a node whose coverage only the server names (a snapshot without a complete sealed
          vector, red team R6-03) re-anchors on its first batch past what this device authenticated, at most upTo (that
          coverage + 1), so an inflated number can never make a genuine batch a replay; a batch whose sealed prev is not the
          IV of the node's previous batch is a fork or a substitute ({code: "fork"}). Returns {text, meta} (commitBatch once
          applied). */
      async openBatch(env, expect, upTo) {
        if (!isEnvelope(env)) { if (cfg.on && !cfg.writePlain) throw { code: "plaintext_rejected", message: PLAIN_REJECTED }; throw { code: "bad_file", message: "Not a sealed Trellis sync batch." }; }
        const k = await kdfOf(Object.assign({}, env, { v: 3 }));
        const id = keyId(env.salt, k); const key = keys.get(id);
        if (!key) throw retiredHas(env.salt) ? oldKeyGone() : { code: "needs_passphrase", salts: [id], message: "Enter the sync passphrase to open the encrypted sync data." };
        const node = String(env.node), seq = Number(env.seq) || 0;
        const prev = Number((cfg.bseen || {})[node]) || 0, prevIv = (cfg.bseenIv || {})[node] || "";
        const have = Math.max(prev, Number(expect) || 0); // applied from batches, or carried by an authenticated snapshot
        if (seq <= have) { if (seq === prev && prevIv && prevIv === env.iv) return { dup: true }; throw { code: "replay", node, seq, message: "The sync server sent a batch this device has already seen (or another one in its place): it may have been replayed, so it was not used." }; }
        const next = have + 1;
        if (seq !== next && !(Number(upTo) > 0 && seq > have && seq <= Number(upTo))) throw { code: "gap", node, seq, expected: next, message: "The sync server left out a batch of changes from another device, so the later ones were not used. Sync again; if it keeps happening, the server is dropping data." };
        const o = await openBatch(env, key);
        if (prev && prev === seq - 1 && prevIv && o.meta.prev !== prevIv) throw { code: "fork", node, seq, message: "A batch of changes from another device does not follow the one before it: it was not used." };
        if (learn(env, k, o.meta, id)) changed();
        return o;
      },

      commitBatch(env) { cfg.bseen = Object.assign({}, cfg.bseen, { [env.node]: env.seq }); cfg.bseenIv = Object.assign({}, cfg.bseenIv, { [env.node]: env.iv }); changed(); },
      /* ---------- channels and envelope v4 (see encryptBatch4 above; CONTRACT.md "Envelope v4") ----------
         A channel ("p2p:<gid>" | "space:<id>") has its own state {bseq, bprev, bpend, bseen, bseenIv}, persisted in the
         Keyring state under ch[id] (device meta syncEnc.ch), so a P2P channel and the server relay never share a seq stream
         (the server's 409 seq_conflict needs a stream without holes), and its own keys per epoch (memory only). It does not
         depend on the passphrase or on cfg.on, and it has no plaintext path. */
      /** The handle of channel id: {id, setKey, hasKey, epochs, forget, state, anchor, seal, accepted, pending, open, commit, peek}. */
      channel(id) {
        if (typeof id !== "string" || !CH_RE.test(id)) throw { code: "bad_channel", message: "Not a sync channel id." };
        const st = () => { if (!cfg.ch || typeof cfg.ch !== "object") cfg.ch = {}; if (!ownKey(cfg.ch, id)) cfg.ch[id] = { bseq: 0, bprev: "", bpend: null, bseen: {}, bseenIv: {} }; return cfg.ch[id]; };
        const keysOf = () => { if (!chKeys.has(id)) chKeys.set(id, new Map()); return chKeys.get(id); };
        const seen = (o, node) => (ownKey(o, node) ? o[node] : undefined);
        const h = {
          id,
          /** The group key for an epoch: a CryptoKey (AES-GCM) or 32 raw bytes (imported non-extractable). */
          async setKey(epoch, key) {
            if (!Number.isSafeInteger(epoch) || epoch < 1) throw { code: "bad_file", message: "Not a key epoch." };
            const k = key instanceof Uint8Array ? (key.length === 32 ? await subtle().importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]) : null) : key;
            if (!k || !k.type) throw { code: "bad_file", message: "Not a 256-bit channel key." };
            keysOf().set(epoch, k); return h;
          },
          hasKey: epoch => keysOf().has(epoch),
          epochs: () => [...keysOf().keys()].sort((a, b) => a - b),
          forget() { chKeys.delete(id); },
          state: () => JSON.parse(JSON.stringify(st())),
          /** Start from authenticated positions (a signed HAVE or a sealed snapshot vector at pairing or join, CRY-R2-02):
              never lowers a position this device already applied. vector {node: seq}, ivs {node: iv} optional. */
          anchor(vector, ivs) {
            const s = st(); let ch = false;
            for (const n of Object.keys(vector || {})) {
              const v = Number(vector[n]);
              if (!NODE_RE.test(n) || !Number.isSafeInteger(v) || v < 1 || v <= (Number(seen(s.bseen, n)) || 0)) continue;
              s.bseen = Object.assign({}, s.bseen, { [n]: v });
              const iv = ivs && ownKey(ivs, n) && typeof ivs[n] === "string" ? ivs[n] : "";
              const next = Object.assign({}, s.bseenIv); if (iv) next[n] = iv; else delete next[n]; s.bseenIv = next; ch = true;
              if (s.bseenSig && ownKey(s.bseenSig, n)) { s.bseenSig = Object.assign({}, s.bseenSig); delete s.bseenSig[n]; }
            }
            if (ch) changed(); return h;
          },
          /** Seal and sign this device's next batch: seq = the last accepted + 1, prev = its IV; kept pending until accepted (a
              caller resends pending() after a lost store or send, as with v3). m {node, vector, low?, at?, epoch? (default: the highest key held), rh?, re? (sealed: the writer's roster heads and epoch)}. */
          async seal(text, m, signer) {
            if (!m || typeof m.node !== "string" || !NODE_RE.test(m.node)) throw { code: "bad_file", message: "No node id for the sync batch." };
            if (!signer || !isFn(signer.sign) || !KID_RE.test(String(signer.kid))) throw { code: "no_identity", message: "No device key to sign the sync batch with." };
            const ep = m.epoch != null ? m.epoch : Math.max(0, ...h.epochs()); const key = keysOf().get(ep);
            if (!key) throw { code: "needs_key", ch: id, epoch: ep, message: "This device doesn't hold the key for that sync channel." };
            const s = st();
            const ph = typeof s.bprevSig === "string" && s.bprevSig ? await sigHash(s.bprevSig) : undefined;
            const env = await encryptBatch4(text, key, { ch: id, epoch: ep }, Object.assign({ node: m.node, seq: (Number(s.bseq) || 0) + 1, prev: s.bprev || "", vector: m.vector || {}, low: m.low, at: m.at }, Array.isArray(m.rh) ? { rh: m.rh, re: m.re } : {}, ph ? { ph } : {}, Number.isSafeInteger(m.hw) ? { hw: m.hw } : {}), signer);
            s.bpend = env; changed(); return env;
          },
          /** This device's batch was stored (P2P: in its own batch store, the device is its own relay): the next one follows it. */
          accepted(env) {
            const s = st(); s.bseq = env.seq; s.bprev = env.iv; s.bprevSig = env.sig; if (s.bpend && s.bpend.iv === env.iv) s.bpend = null;
            s.bseen = Object.assign({}, s.bseen, { [env.node]: env.seq }); s.bseenIv = Object.assign({}, s.bseenIv, { [env.node]: env.iv }); s.bseenSig = Object.assign({}, s.bseenSig, { [env.node]: env.sig }); changed();
          },
          pending: () => st().bpend || null,
          /** Open a v4 batch. ctx {roster, verify?, expect?, upTo?, minEpoch?, chain?}: roster = a lib/roster.js state (member(kid),
              nodeOwner(node), cutoffFor(node)). Checks, in order: shape and caps; channel; kid in the roster and active (a
              removed kid only up to its cutoff for that node); node owned by kid; signature; replay / gap per channel (v3's
              rule, CRY-R2-02); epoch key; AES-GCM and the sealed node / seq; fork (prev). → {text, meta} or {dup: true};
              commit() once applied. The sealed vector is trimmed to well-formed roster nodes (R6-02). */
          async open(env, ctx = {}) {
            if (!isEnvelope(env)) throw { code: "plaintext_rejected", message: PLAIN_REJECTED };
            const bad = shape4(env); if (bad) throw bad === "too_large" ? tooLarge(env.data.length) : { code: "bad_file", message: "Not a signed Trellis sync batch." };
            if (env.ch !== id) throw { code: "wrong_channel", ch: env.ch, message: "A sync batch for another channel was delivered here: it was not used." };
            const R = ctx.roster; const node = env.node, seq = env.seq;
            if (!R || !isFn(R.member) || !isFn(R.nodeOwner)) throw { code: "no_roster", message: "No device list to check the sync batch against." };
            const mem = R.member(env.kid);
            if (!mem || (mem.status !== "active" && mem.status !== "removed") || typeof mem.signPub !== "string") throw { code: "unknown_signer", kid: env.kid, node, seq, message: "A sync batch was signed by a device that isn't in this group: it was not used." };
            if (R.nodeOwner(node) !== env.kid) throw { code: "node_not_owned", kid: env.kid, node, seq, message: "A sync batch claims to come from another device than the one that signed it: it was not used." };
            if (mem.status === "removed") {
              const cut = isFn(R.cutoffFor) ? Number(R.cutoffFor(node)) || 0 : 0; const bad = { code: "cutoff", kid: env.kid, node, seq, cutoff: cut, message: "A sync batch from a removed device was written after it was removed: it was not used." };
              if (seq > cut) throw bad;
              // R13-06: a chain point {seq, iv, h?}: the batch at seq is exactly the one the remover applied (IV, and the
              // SHA-256 of its signature); one before it only when the caller has walked its hash chain to that batch
              const pt = isFn(R.cutoffPoint) ? R.cutoffPoint(node) : null;
              if (pt && seq === pt.seq && (env.iv !== pt.iv || (pt.h && (await sigHash(env.sig)) !== pt.h))) throw bad;
              if (pt && pt.h && seq < pt.seq && ctx.chainOk !== true) throw Object.assign(bad, { code: "cutoff_chain", message: "A sync batch from a removed device could not be checked against the end of its chain at the removal: it was not used." });
            }
            const ok = await (isFn(ctx.verify) ? ctx.verify : verifySig)(mem.signPub, await sigInput4(env), env.sig);
            if (!ok) throw { code: "bad_signature", kid: env.kid, node, seq, message: "A sync batch's signature doesn't match the device that sent it (it was changed or forged): it was not used." };
            const s = st(); const prev = Number(seen(s.bseen, node)) || 0, prevIv = seen(s.bseenIv, node) || "";
            const have = Math.max(prev, Number(ctx.expect) || 0);
            if (seq <= have) { if (seq === prev && prevIv && prevIv === env.iv) return { dup: true }; throw { code: "replay", node, seq, message: "A sync batch this device has already seen (or another one in its place) arrived again: it may have been replayed, so it was not used." }; }
            const next = have + 1;
            // ctx.chain {seq, iv}: a position another member's snapshot claims for this node (red team R13-05): its next
            // batch may follow the claim instead of what this device authenticated, but only if it chains to the claimed IV
            const ch4 = ctx.chain && Number.isSafeInteger(ctx.chain.seq) && ctx.chain.seq >= have && typeof ctx.chain.iv === "string" ? ctx.chain : null;
            if (ch4 ? seq !== next && seq !== ch4.seq + 1 : seq !== next && !(Number(ctx.upTo) > 0 && seq <= Number(ctx.upTo))) throw { code: "gap", node, seq, expected: next, message: "A batch of changes from another device is missing, so the later ones were not used yet." };
            if (Number(ctx.minEpoch) > 0 && env.epoch < Number(ctx.minEpoch)) throw { code: "old_epoch", epoch: env.epoch, node, seq, message: "A sync batch was sealed under a key this group no longer uses: it was not used." };
            const key = keysOf().get(env.epoch);
            if (!key) throw { code: "needs_key", ch: id, epoch: env.epoch, message: "This device doesn't hold the key for that sync channel." };
            const o = await decryptBatch4(env, key);
            if (prev && prev === seq - 1 && prevIv && o.meta.prev !== prevIv) throw { code: "fork", node, seq, message: "A batch of changes from another device does not follow the one before it: it was not used." };
            if (prev && prev === seq - 1 && typeof o.meta.ph === "string" && ownKey(s.bseenSig, node) && (await sigHash(s.bseenSig[node])) !== o.meta.ph) throw { code: "fork", node, seq, message: "A batch of changes from another device does not follow the one before it: it was not used." };
            if (ch4 && seq === ch4.seq + 1 && seq !== next && o.meta.prev !== ch4.iv) throw { code: "claim_chain", node, seq, message: "A snapshot claimed a position for another device's changes that its next batch does not follow: the claim was dropped." };
            const vec = {}; const v0 = o.meta.vector && typeof o.meta.vector === "object" && !Array.isArray(o.meta.vector) ? o.meta.vector : {};
            for (const n of Object.keys(v0)) if (NODE_RE.test(n) && Number.isSafeInteger(v0[n]) && v0[n] > 0 && R.nodeOwner(n)) vec[n] = v0[n];
            o.meta.vector = vec;
            return o;
          },
          /** A batch is applied (o.noChain: its position taken without its IV and signature, a batch whose content was refused). */
          commit(env, o) {
            const s = st(); s.bseen = Object.assign({}, s.bseen, { [env.node]: env.seq }); s.bseenIv = Object.assign({}, s.bseenIv, { [env.node]: env.iv }); s.bseenSig = Object.assign({}, s.bseenSig, { [env.node]: env.sig });
            if (o && o.noChain) { delete s.bseenIv[env.node]; delete s.bseenSig[env.node]; }
            changed();
          },
          /** The sealed header of a v4 batch of this channel, without any position check (R13-06: walking a chain to a
              removal's cutoff): shape, roster signer, signature, key, seal. → meta. */
          async peek(env, ctx = {}) {
            if (!isEnvelope(env) || shape4(env) || env.ch !== id) throw { code: "bad_file", message: "Not a signed Trellis sync batch." };
            const R = ctx.roster; const mem = R && isFn(R.member) ? R.member(env.kid) : null;
            if (!mem || typeof mem.signPub !== "string" || R.nodeOwner(env.node) !== env.kid) throw { code: "unknown_signer", message: "A sync batch was signed by a device that isn't in this group." };
            if (!(await verifySig(mem.signPub, await sigInput4(env), env.sig))) throw { code: "bad_signature", message: "A sync batch's signature doesn't match." };
            const key = keysOf().get(env.epoch); if (!key) throw { code: "needs_key", ch: id, epoch: env.epoch, message: "This device doesn't hold the key for that sync channel." };
            return (await decryptBatch4(env, key)).meta;
          },
        };
        return h;
      },
      /** Envelope v4 on channel ch: shorthands for channel(ch).seal / .accepted / .open / .commit. */
      sealBatch4(ch, text, m, signer) { return kr.channel(ch).seal(text, m, signer); },
      batchAccepted4(ch, env) { return kr.channel(ch).accepted(env); },
      openBatch4(ch, env, ctx) { return kr.channel(ch).open(env, ctx); },
      commitBatch4(ch, env) { return kr.channel(ch).commit(env); },
    };
    return kr;
  }
  /** Read a fetch Response's text, refusing more than maxSyncBytes() (declared Content-Length first, then while streaming). */
  async function readCapped(res, max = MAX_SYNC_BYTES) {
    const declared = Number(res && res.headers && typeof res.headers.get === "function" ? res.headers.get("content-length") : NaN);
    if (Number.isFinite(declared) && declared > max) { try { if (res.body && res.body.cancel) res.body.cancel(); } catch (e) { /* closed */ } throw tooLarge(declared); }
    if (res && res.body && typeof res.body.getReader === "function" && typeof TextDecoder !== "undefined") {
      const rd = res.body.getReader(); const dec = new TextDecoder(); let n = 0, out = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { rd.cancel(); } catch (e) { /* closed */ } throw tooLarge(n); } out += dec.decode(value, { stream: true }); }
      return out + dec.decode();
    }
    const t = await res.text(); if (t.length > max) throw tooLarge(t.length); return t;
  }
  let warnHook = null; const setWarningHook = fn => { warnHook = typeof fn === "function" ? fn : null; };
  let activeCodec = PLAIN;
  const setCodec = c => { activeCodec = c || PLAIN; return activeCodec; };
  const getCodec = () => activeCodec;

  /* ---------- server sync with client-side merge (used when encryption is on) ----------
     client: {pull() → {snapshot, etag}, push(body, {ifMatch})}. Pull, decrypt, merge locally, encrypt, push with If-Match;
     a 412 (someone wrote in between) retries from the pull.
     A plain server copy while encryption is on (CRY-R2-01) is never merged: this device's sealed copy replaces it (If-Match
     guarded). That is expected on the first sync after turning encryption on (codec.state().migrate); any later time it
     means a device without encryption or someone with access to the server wrote it, so a warning is raised. */
  async function runServerSync({ client, local, since, now = Date.now(), codec = activeCodec, retries = 2 }) {
    codec = codec || PLAIN;
    const migrating = !!(codec.on && typeof codec.state === "function" && codec.state().migrate);
    for (let attempt = 0; ; attempt++) {
      const { snapshot: remote, etag } = (await client.pull()) || {};
      let remoteSnap = null;
      if (remote && (isEnvelope(remote) || (remote.tasks && Object.keys(remote.tasks).length) || (remote.projects && Object.keys(remote.projects).length) || (remote.pages && Object.keys(remote.pages).length) || remote.settings && Object.keys(remote.settings).length)) {
        try { remoteSnap = parseSnapshot(await codec.decode(isEnvelope(remote) ? JSON.stringify(remote) : JSON.stringify(Object.assign({ format: FORMAT, version: VERSION }, remote)))); }
        catch (e) {
          if (!(e && e.code === "plaintext_rejected")) throw e;
          remoteSnap = null; // overwritten by the sealed push below; nothing of it is merged
          if (!migrating && typeof warnHook === "function") { try { warnHook({ kind: "rejected", server: true, files: [{ name: "server", code: e.code, message: e.message }] }); } catch (x) { /* UI only */ } }
        }
      }
      if (typeof codec.endMigration === "function") codec.endMigration();
      let merged = local, conflicts = 0, conflictIds = [];
      if (remoteSnap) { const m = mergeSnapshots(local, remoteSnap, { now, since }); merged = m.snapshot; conflicts = m.stats.conflicts; conflictIds = m.stats.conflictIds; }
      merged = Object.assign({}, merged, { deviceId: local.deviceId, deviceName: local.deviceName || "", savedAt: now });
      const body = JSON.parse(await codec.encode(JSON.stringify(merged), { deviceId: merged.deviceId, savedAt: now }));
      try { await client.push(body, etag ? { ifMatch: etag } : {}); }
      catch (e) { if (e && e.status === 412 && attempt < retries) continue; throw e; }
      if (typeof codec.committed === "function") codec.committed();
      return { merged, stats: Object.assign(diffStats(local, merged), { conflicts, conflictIds }) };
    }
  }

  /* ---------- the encrypted snapshot exchange of delta sync (CONTRACT.md "Encrypted relay") ----------
     As runServerSync, plus: the sealed snapshot carries the vector of relay batches it covers (sealed meta.vector: the server
     cannot claim more), the upload names it (PUT /v1/data?vector=…: the relay drops the batches it covers), and a device that
     only reads (force false) writes nothing when its merge adds nothing to the server's copy, so devices re-reading a new
     snapshot do not answer each other's uploads for ever. Returns {merged, wrote, etag, vector (the snapshot's), partial,
     delta}. partial (red team R6-03): the snapshot's sealed vector may be below what it carries, because it descends from a
     snapshot an older client wrote (no vector): a snapshot read without a vector or with sealed partial, and one written on
     such a base while claim (the coverage only the server named, sync-delta.js) goes past the vector sealed, says so in
     its sealed meta. A device then takes the server's coverage as a claim (what to fetch from), never as authenticated. */
  const sameRecords = (a, b) => ["tasks", "projects", "pages", "tombstones", "settings", "settingsMeta", "settingsTombstones"].every(k => {
    const x = (a && a[k]) || {}, y = (b && b[k]) || {}; const kx = Object.keys(x); if (kx.length !== Object.keys(y).length) return false;
    return kx.every(id => Object.prototype.hasOwnProperty.call(y, id) && JSON.stringify(x[id]) === JSON.stringify(y[id]));
  });
  const b64url = s => toB64(new TextEncoder().encode(s)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  /** One snapshot exchange with a server client through the codec (plain or end-to-end): pull, decode and merge the
   * remote copy (a plain copy is replaced when plaintext is refused), and push the merged snapshot with the version
   * vector and If-Match when it differs; a 412 retries up to retries times. Returns {merged, wrote, etag, vector,
   * partial, claims, stats}. */
  async function runEncSnapshot({ client, local, vector = {}, claim = null, force = false, node = null, key = null, now = Date.now(), since, codec = activeCodec, retries = 2 }) {
    codec = codec || PLAIN;
    for (let attempt = 0; ; attempt++) {
      const { snapshot: remote, etag } = (await client.pull()) || {};
      let remoteSnap = null, vs = null, rp = false, write = force, cl = null;
      if (remote && (isEnvelope(remote) || (remote.tasks && Object.keys(remote.tasks).length) || (remote.projects && Object.keys(remote.projects).length) || (remote.pages && Object.keys(remote.pages).length) || (remote.settings && Object.keys(remote.settings).length))) {
        try { remoteSnap = parseSnapshot(await codec.decode(isEnvelope(remote) ? JSON.stringify(remote) : JSON.stringify(Object.assign({ format: FORMAT, version: VERSION }, remote)))); vs = (codec.lastMeta && codec.lastMeta.vector && typeof codec.lastMeta.vector === "object") ? codec.lastMeta.vector : null; rp = !vs || !!(codec.lastMeta && codec.lastMeta.partial === true); cl = codec.lastMeta && codec.lastMeta.claims && typeof codec.lastMeta.claims === "object" ? codec.lastMeta.claims : null; }
        catch (e) { if (!(e && e.code === "plaintext_rejected")) throw e; remoteSnap = null; write = true; } // a plain server copy is replaced, never merged (CRY-R2-01)
      } else write = true;
      if (codec.endMigration) codec.endMigration();
      if (remoteSnap && codec.gcFilter instanceof Function) remoteSnap = codec.gcFilter(remoteSnap, local); // step P5 (E2E spaces): nothing this device already applied comes back
      let merged = local, conflicts = 0, conflictIds = [];
      if (remoteSnap) { const m = mergeSnapshots(local, remoteSnap, { now, since }); merged = m.snapshot; conflicts = m.stats.conflicts; conflictIds = m.stats.conflictIds; if (!sameRecords(merged, remoteSnap)) write = true; }
      const stats = Object.assign(diffStats(local, merged), { conflicts, conflictIds });
      // claims: another writer's coverage of nodes not its own, as chain points {node: {seq, iv}} (E2E codec, red team R13-05)
      if (!write) return { merged, wrote: false, etag, vector: vs, partial: rp, claims: cl, stats };
      const V = Object.assign({}, vs || {}); Object.keys(vector || {}).forEach(k => { if ((Number(vector[k]) || 0) > (Number(V[k]) || 0)) V[k] = Number(vector[k]); });
      const partial = rp && Object.keys(claim || {}).some(k => (Number(claim[k]) || 0) > (Number(V[k]) || 0));
      merged = Object.assign({}, merged, { deviceId: local.deviceId, deviceName: local.deviceName || "", savedAt: now });
      const body = JSON.parse(await codec.encode(JSON.stringify(merged), Object.assign({ deviceId: merged.deviceId, savedAt: now, vector: V }, partial ? { partial: true } : {})));
      let res;
      try { res = await client.push(body, Object.assign(etag ? { ifMatch: etag } : {}, { query: "vector=" + b64url(JSON.stringify(V)) + (node && /^[0-9a-z]{1,16}$/.test(node) ? "&delta=" + node + ":0" + (key && /^[A-Za-z0-9_-]{16,128}$/.test(key) ? "&dk=" + key : "") : "") })); }
      catch (e) { if (e && e.status === 412 && attempt < retries) continue; throw e; }
      if (codec.committed) codec.committed();
      return { merged, wrote: true, etag: res && res.etag, vector: V, partial, claims: cl, delta: res && res.delta, stats };
    }
  }

  /* ---------- file sync over any transport ---------- */
  async function runFileSync({ transport, local, deviceId, since, now = Date.now(), codec = activeCodec }) {
    codec = codec || PLAIN;
    const listed = await transport.list();
    const files = (listed || []).filter(f => f && isSyncFile(f.name));
    const ownName = fileName(deviceId);
    const own = files.filter(f => f.name === ownName).sort((x, y) => String(y.modifiedTime || "").localeCompare(String(x.modifiedTime || "")));
    let merged = local; let conflicts = 0; const conflictIds = []; const devices = []; const skipped = []; const rejected = []; const needSalts = [];
    const migrating = !!(codec.on && typeof codec.state === "function" && codec.state().migrate); // this device's own plain file is expected then
    for (const f of files) {
      let snap;
      try { snap = parseSnapshot(await codec.decode(await transport.read(f.id))); }
      catch (e) {
        if (e && e.code === "needs_passphrase") { (e.salts || []).forEach(x => { if (!needSalts.includes(x)) needSalts.push(x); }); continue; }
        if (e && (e.code === "bad_file" || e.code === "too_large")) { skipped.push(f.name); continue; }
        // encryption on (wave 11, CRY-01): a plain file, or an envelope older than one already seen, is never merged
        if (e && (e.code === "plaintext_rejected" || e.code === "rollback")) { skipped.push(f.name); if (!(migrating && e.code === "plaintext_rejected" && f.name === ownName)) rejected.push({ name: f.name, code: e.code, message: e.message }); continue; }
        throw e;
      }
      const r = mergeSnapshots(merged, snap, { now, since });
      merged = r.snapshot; conflicts += r.stats.conflicts; conflictIds.push(...r.stats.conflictIds);
      if (snap.deviceId !== deviceId) devices.push({ deviceId: snap.deviceId, deviceName: snap.deviceName || "", savedAt: snap.savedAt != null && num(snap.savedAt) <= now + SKEW_MS ? snap.savedAt : null, modifiedTime: f.modifiedTime || null });
    }
    if (needSalts.length) throw { code: "needs_passphrase", salts: needSalts, message: "The sync files are encrypted. Enter the sync passphrase." }; // write nothing we can't merge
    if (typeof codec.endMigration === "function") codec.endMigration();
    if (rejected.length && typeof warnHook === "function") { try { warnHook({ kind: "rejected", files: rejected.slice() }); } catch (e) { /* UI only */ } } // visible warning (js/sync/sync-safety.js)
    merged = Object.assign({}, merged, { deviceId, deviceName: local.deviceName || "", savedAt: now });
    const fileId = await transport.write(ownName, await codec.encode(JSON.stringify(merged), { deviceId, savedAt: now }), own[0] ? own[0].id : undefined);
    if (typeof codec.committed === "function") codec.committed();
    for (const f of own.slice(1)) { if (f.id !== fileId) { try { await transport.remove(f.id); } catch (e) {} } }
    const byDev = new Map(); devices.forEach(d => { const p = byDev.get(d.deviceId); if (!p || num(d.savedAt) > num(p.savedAt)) byDev.set(d.deviceId, d); }); // far-future savedAt was dropped above: it never wins
    return { merged, stats: Object.assign(diffStats(local, merged), { conflicts, conflictIds }), devices: [...byDev.values()], skipped, rejected, fileId };
  }

  /* ---------- transports ---------- */
  function MemoryTransport(opts = {}) {
    const files = opts.files || new Map(); let n = 0; let clock = opts.clock || (() => new Date().toISOString());
    return {
      kind: "memory", files,
      async list() { return [...files.values()].filter(f => !f.trashed).map(f => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime })); },
      async read(id) { const f = files.get(id); if (!f || f.trashed) throw { code: "tool_error", message: "File not found" }; return f.text; },
      async write(name, text, prevId) {
        const id = `m${Date.now().toString(36)}${++n}${Math.random().toString(36).slice(2, 5)}`;
        files.set(id, { id, name, text, modifiedTime: clock(), trashed: false });
        if (prevId && files.has(prevId)) files.get(prevId).trashed = true;
        return id;
      },
      async remove(id) { if (files.has(id)) files.get(id).trashed = true; },
    };
  }
  /* Google Drive through the claude.ai connector. update_file can't change content, so write = create a new file, then trash the old one. */
  function b64ToText(s) {
    const clean = String(s).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length < 4) return null;
    try {
      const bin = typeof atob === "function" ? atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "=")) : Buffer.from(clean, "base64").toString("binary");
      const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) { return null; }
  }
  /** The snapshot text in a Drive connector download payload: the longest string that is JSON (directly or
   * base64-decoded), else the payload itself when it is a snapshot, else any decodable or first string. */
  function decodeContent(payload) {
    const strings = [];
    const walk = (v, d) => { if (d > 5 || v == null) return; if (typeof v === "string") strings.push(v); else if (Array.isArray(v)) v.forEach(x => walk(x, d + 1)); else if (typeof v === "object") Object.values(v).forEach(x => walk(x, d + 1)); };
    walk(payload, 0); strings.sort((x, y) => y.length - x.length);
    const isJson = s => { const o = SJ.or(s, null, { maxDepth: 1024 }); return !!o && typeof o === "object"; };
    for (const s of strings) { if (isJson(s)) return s; const dec = b64ToText(s); if (dec != null && isJson(dec)) return dec; }
    if (payload && typeof payload === "object" && payload.format === FORMAT) return JSON.stringify(payload);
    for (const s of strings) { const dec = b64ToText(s); if (dec != null) return dec; }
    return strings[0] || "";
  }
  /** The file list in a Drive connector payload, normalised to [{id, name, modifiedTime, parentId}]. */
  function extractFiles(payload) {
    if (!payload || typeof payload !== "object") return [];
    const arr = Array.isArray(payload) ? payload : payload.files || payload.items || payload.results || (payload.data && (payload.data.files || payload.data.items)) || [];
    return (Array.isArray(arr) ? arr : []).map(f => ({ id: f.id || f.fileId, name: f.title || f.name || "", modifiedTime: f.modifiedTime || f.modified_time || f.updatedTime || "", parentId: f.parentId || (Array.isArray(f.parents) ? f.parents[0] : null) })).filter(f => f.id);
  }
  /** The file id in a Drive connector create payload (object fields, or an id found in text), or null. */
  function extractId(payload) {
    if (!payload) return null; if (typeof payload === "string") { const m = /"?id"?\s*[:=]\s*"?([A-Za-z0-9_-]{10,})/.exec(payload); return m ? m[1] : null; }
    return payload.id || payload.fileId || (payload.file && (payload.file.id || payload.file.fileId)) || (Array.isArray(payload.files) && payload.files[0] && payload.files[0].id) || null;
  }
  /** A files transport over the Google Drive connector in claude.ai (MCP callTool): list / read / write / remove
   * trellis-sync-* files in the "Trellis Sync" folder (the Drive root when folders are not supported); a write creates
   * a new file and trashes the previous one. */
  function DriveConnectorTransport(opts = {}) {
    const server = opts.server || "Google Drive"; const getMcp = opts.getMcp; const state = opts.state || {};
    async function call(tool, args) {
      const m = getMcp ? await getMcp() : null; if (!m) throw { code: "no_mcp" };
      const r = await m.callTool(server, tool, args);
      return r && typeof r === "object" && "payload" in r ? r.payload : r;
    }
    async function ensureFolder() {
      if (state.folderId !== undefined) return state.folderId;
      try {
        const found = extractFiles(await call("search_files", { query: `title = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, pageSize: 5, excludeContentSnippets: true }));
        if (found.length) return (state.folderId = found[0].id);
        const id = extractId(await call("create_file", { title: FOLDER, contentMimeType: "application/vnd.google-apps.folder" }));
        return (state.folderId = id || null);
      } catch (e) {
        if (e && e.code && e.code !== "tool_error" && e.code !== "bad_request") throw e; // auth / consent problems surface to the user
        return (state.folderId = null); // folders unsupported: keep files in the Drive root, still prefixed trellis-sync-
      }
    }
    return {
      kind: "gdrive", server, state,
      async list() { return extractFiles(await call("search_files", { query: "title contains 'trellis-sync-' and trashed = false", pageSize: 100, excludeContentSnippets: true, orderBy: "modifiedTime desc" })); },
      async read(id) { return decodeContent(await call("download_file_content", { fileId: id })); },
      async write(name, text, prevId) {
        const parentId = await ensureFolder();
        const args = { title: name, textContent: text, contentMimeType: "application/json", disableConversionToGoogleType: true };
        if (parentId) args.parentId = parentId;
        const id = extractId(await call("create_file", args));
        if (!id) throw { code: "tool_error", message: "Drive didn't return the new file's id." };
        if (prevId && prevId !== id) { try { await call("trash_file", { fileId: prevId }); } catch (e) {} }
        return id;
      },
      async remove(id) { await call("trash_file", { fileId: id }); },
    };
  }
  /**
   * The sync server's WebDAV relay (server/src/webdav-proxy.js) as a fetch for WebDavTransport: the plain web page reaches a
   * WebDAV folder that sends no CORS headers through the user's own Trellis Sync server. proxy {base, token, fetch?};
   * folder: the WebDAV folder address, saved on the server first (the relay only reaches that folder).
   */
  function WebDavRelay(proxy, folder) {
    const pf = proxy.fetch || ((u, o) => globalThis.fetch(u, o));
    const api = (p, o) => pf(String(proxy.base || "").replace(/\/+$/, "") + p, Object.assign({}, o, { headers: { Authorization: "Bearer " + proxy.token, "Content-Type": "application/json" } }));
    let want = String(folder || ""); try { const u = new URL(want); u.pathname = u.pathname.replace(/\/*$/, "/"); want = u.href; } catch (e) { /* the server refuses it */ }
    let ready = null;
    const ensure = () => ready || (ready = (async () => {
      const r = await api("/v1/webdav", { method: "GET" });
      if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : "server_unavailable", message: r.status === 404 ? "Your sync server can't relay WebDAV (update it, or ask its admin to allow it)." : `The sync server's WebDAV relay answered HTTP ${r.status}.` };
      const j = await r.json().catch(() => null);
      if (!j || j.url !== want) {
        const put = await api("/v1/webdav", { method: "PUT", body: JSON.stringify({ url: want }) });
        if (!put.ok) { const e = await put.json().catch(() => null); throw { code: "tool_error", message: "The sync server won't relay to this WebDAV address: " + ((e && (e.message || e.error)) || "HTTP " + put.status) }; }
      }
    })().catch(e => { ready = null; throw e; }));
    return async (url, init = {}) => {
      await ensure();
      const r = await api("/v1/webdav/request", { method: "POST", body: JSON.stringify({ method: init.method || "GET", url, headers: init.headers || {}, body: init.body == null ? undefined : String(init.body) }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) return { ok: false, status: r.status === 403 ? 403 : 502, headers: { get: () => null }, text: async () => String((j && (j.message || j.error)) || "") };
      const h = j.headers || {};
      return { ok: j.status >= 200 && j.status < 300, status: j.status, headers: { get: k => h[String(k).toLowerCase()] || null }, text: async () => String(j.body || "") };
    };
  }
  /* WebDAV: native/PWA builds directly; the plain web page directly when the server sends CORS headers, else through the sync
     server's relay (opts.proxy {base, token}: WebDavRelay; opts.via "auto" | "direct" | "proxy"). id = absolute file URL. */
  function WebDavTransport(opts = {}) {
    const direct = opts.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    const relay = opts.proxy && opts.proxy.base && opts.proxy.token ? WebDavRelay(opts.proxy, opts.url) : null;
    let via = relay ? opts.via || "auto" : "direct";
    // a browser refusing a cross-origin answer (no CORS headers) throws a TypeError, like a network failure: then the relay
    const f = async (url, init) => {
      if (via !== "proxy") {
        try { return await direct(url, init); }
        catch (e) { if (!relay || via === "direct" || !(e instanceof TypeError)) throw e; via = "proxy"; }
      }
      return relay(url, init);
    };
    let base = String(opts.url || "").replace(/\/+$/, "") + "/" + encodeURIComponent(opts.folder || FOLDER) + "/";
    const headers = extra => Object.assign({}, opts.username || opts.password ? { Authorization: "Basic " + (typeof btoa === "function" ? btoa(unescape(encodeURIComponent(`${opts.username || ""}:${opts.password || ""}`))) : Buffer.from(`${opts.username || ""}:${opts.password || ""}`).toString("base64")) } : {}, extra || {});
    const fail = r => { throw { code: r.status === 401 || r.status === 403 ? "needs_reauth" : r.status >= 500 ? "server_unavailable" : "tool_error", message: `WebDAV ${r.status}` }; };
    let ready = false;
    async function ensure() { if (ready) return; const r = await f(base, { method: "MKCOL", headers: headers() }); if (!(r.ok || r.status === 405 || r.status === 301)) { if (r.status === 401 || r.status === 403) fail(r); } ready = true; }
    return {
      kind: "webdav",
      /** "direct" or "proxy": how this transport reaches the folder now. */
      get via() { return via; },
      async list() {
        await ensure();
        const r = await f(base, { method: "PROPFIND", headers: headers({ Depth: "1", "Content-Type": "application/xml" }), body: `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/></d:prop></d:propfind>` });
        if (!r.ok && r.status !== 207) fail(r);
        const xml = await r.text(); const out = [];
        xml.split(/<(?:[a-zA-Z]+:)?response[\s>]/).slice(1).forEach(chunk => {
          const href = (/<(?:[a-zA-Z]+:)?href>([^<]+)</.exec(chunk) || [])[1]; if (!href) return;
          const name = decodeURIComponent(href.replace(/\/+$/, "").split("/").pop());
          const mod = (/<(?:[a-zA-Z]+:)?getlastmodified>([^<]+)</.exec(chunk) || [])[1];
          if (isSyncFile(name)) out.push({ id: new URL(href, base).href, name, modifiedTime: mod ? new Date(mod).toISOString() : "" });
        });
        return out;
      },
      async read(id) { const r = await f(id, { headers: headers() }); if (!r.ok) fail(r); return readCapped(r); },
      async write(name, text) { await ensure(); const url = base + encodeURIComponent(name); const r = await f(url, { method: "PUT", headers: headers({ "Content-Type": "application/json" }), body: text }); if (!r.ok) fail(r); return url; },
      async remove(id) { const r = await f(id, { method: "DELETE", headers: headers() }); if (!r.ok && r.status !== 404) fail(r); },
    };
  }
  /* Local/cloud folder (Syncthing, iCloud Drive, Dropbox…) — native builds pass a bridge {list, read, write, remove}. */
  function FolderTransport(bridge) {
    const need = () => { if (!bridge) throw { code: "server_not_connected", message: "No folder bridge on this platform" }; return bridge; };
    return { kind: "folder", list: () => need().list(), read: id => need().read(id), write: (n, t, p) => need().write(n, t, p), remove: id => need().remove(id) };
  }

  /* ---------- provider registry ---------- */
  const providers = [];
  /** p: {id, label, kind?:"files"|"server", available() → bool, appsOnly?, settingsHTML?(), sync(localSnapshot, ctx) → Promise<{merged | remoteSnapshot, stats?, devices?}>} */
  function registerSyncProvider(p) {
    if (!p || !p.id || typeof p.sync !== "function") throw new Error("A sync provider needs an id and a sync() function");
    const i = providers.findIndex(x => x.id === p.id); if (i >= 0) providers[i] = p; else providers.push(p);
    return p;
  }
  /** Run one provider against a local snapshot; normalises the result to {merged, stats, devices}. */
  async function runProvider(p, local, ctx = {}) {
    const r = (await p.sync(local, ctx)) || {};
    let merged = r.merged, stats = r.stats;
    if (!merged && r.remoteSnapshot) { const m = mergeSnapshots(local, parseSnapshot(r.remoteSnapshot), { now: ctx.now, since: ctx.since }); merged = m.snapshot; stats = Object.assign(diffStats(local, merged), { conflicts: m.stats.conflicts, conflictIds: m.stats.conflictIds }, stats || {}); }
    if (!merged) throw { code: "tool_error", message: "The sync provider returned no data." };
    return { merged, stats: Object.assign({ conflicts: 0 }, diffStats(local, merged), stats || {}), devices: r.devices || [], skipped: r.skipped || [], delta: r.delta || null };
  }

  return { FORMAT, VERSION, SYNC_KEYS, SYNC_GROUPS, skippedKeys, TTL, FOLDER, fileName, isSyncFile, deviceOfFile, buildSnapshotFrom, trackAfterApply, mergeSnapshots, diffStats, planApply, parseSnapshot, validSnapshot,
    pageUnits, joinUnits, stampPageBlocks, mergePageBodies, pickPage,
    runFileSync, runServerSync, runProvider, MemoryTransport,
    clampFuture, SKEW_MS, ENC_FORMAT, ENC_ITER, ENC_ITER_NEW, ENC_ITER_MAX, ENC_V, kdfOf, encryptBatch, openBatch, encryptBatch4, decryptBatch4, verifySig, sigHash, runEncSnapshot, maxSyncBytes, setMaxBytes, readCapped, setWarningHook, openEnvelope, isEnvelope, asEnvelope, newSalt, deriveKey, encryptText, decryptEnvelope, exportKey, importKey, sealBlob, openBlob, sha256Hex, BLOB_MAGIC, Keyring, PLAIN, setCodec, getCodec, DriveConnectorTransport, WebDavTransport, WebDavRelay, FolderTransport, decodeContent, extractFiles, extractId, b64ToText,
    providers, registerSyncProvider };
})();
const SYNC_PROVIDERS = TrellisSync.providers;
const registerSyncProvider = TrellisSync.registerSyncProvider;
const mergeSnapshots = TrellisSync.mergeSnapshots;

/* ---------- browser glue: build/apply against the live state S ---------- */
/** Debounced task saves still waiting (saveTaskSoon) are written first: a sync carries them. */
function syncFlushSaves() { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { clearTimeout(debTimers[id]); delete debTimers[id]; if (S.tasks[id] && typeof saveTask === "function") saveTask(S.tasks[id]); }); }
/** buildSnapshot() → snapshot of the live state (also updates device meta). buildSnapshot(state, meta, now) → pure {snapshot, meta}. */
function buildSnapshot(state, meta, now) {
  if (state) return TrellisSync.buildSnapshotFrom(state, meta, now);
  syncFlushSaves();
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const m = TS ? TS.meta.all() : {};
  m.deviceId = TS ? TS.deviceId() : (m.deviceId || "browser"); m.deviceName = m.deviceName || defaultDeviceName();
  const r = TrellisSync.buildSnapshotFrom(syncLiveState(), m, Date.now());
  if (TS) ["settingsTrack", "settingsTombstones", "tombstones", "settingsEdits"].forEach(k => TS.meta.set(k, r.meta[k]));
  return r.snapshot;
}
/* settingsMeta stamps the time of each settings edit (refactor step 1.6; lib/sync-merge.js buildSnapshotFrom): the Store's
   settings ops name the top-level keys a write changed (op.keys); a synced key's edit time goes to device meta
   settingsEdits. Writes from a sync ("remote") or a load are not edits. */
function recordSettingsEdits(cs) {
  const TS = typeof TrellisStorage === "object" ? TrellisStorage : null; if (!TS) return;
  let edits = null;
  cs.ops.forEach(op => {
    if (op.coll !== "settings" || op.kind !== "put") return;
    const os = op.origins || cs.origins; if (os.includes("remote") || os.includes("load")) return;
    const ks = op.keys; if (!ks || !ks.length) return;
    ks.forEach(k => { if (TrellisSync.SYNC_KEYS.includes(k)) { edits = edits || Object.assign({}, TS.meta.get("settingsEdits", {}) || {}); edits[k] = cs.at; } });
  });
  if (edits) TS.meta.set("settingsEdits", edits);
}
if (typeof window === "object" && typeof Store === "object") Store.on("change", recordSettingsEdits, Store.PRIO.OBSERVE);
/** A default name for this device: the app platform (Desktop app, Android, iPhone / iPad, Installed web app) or the
 * browser's operating system. */
function defaultDeviceName() {
  const p = typeof window !== "undefined" && window.TRELLIS_PLATFORM;
  if (p) return { desktop: "Desktop app", android: "Android", ios: "iPhone / iPad", pwa: "Installed web app" }[p] || p;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return /Android/i.test(ua) ? "Android browser" : /iPhone|iPad/i.test(ua) ? "iOS browser" : /Mac/i.test(ua) ? "Mac browser" : /Windows/i.test(ua) ? "Windows browser" : "Browser";
}
/** Write a merged snapshot into the live state and storage without bumping updatedAt. Returns the apply plan. */
/** Live state for sync: every workspace's records (js/core/store.js Store.snapshot(); js/projects/workspaces.js adds every workspace's areas). */
/* The sync snapshot (js/core/store.js Store.snapshot({sync: true})): js/notes/pages-store.js writes pages edited in place first,
   js/projects/workspaces.js normalises and copies the settings, js/projects/workspace-isolation.js keeps an isolated workspace apart (snapshot hooks). */
function syncLiveState() { return Store.snapshot({ sync: true }); }
/* Hooks.ask("snapshot:apply", c = {snapshot, base, after, ok, result}) (false: return c.result, or throw c.error; a listener may replace c.snapshot / c.base),
   the apply (its writes are "remote", js/core/store.js), "snapshot:applied" (skipped on a throw), then c.after fns, last pushed
   first, in a finally (c.ok: the apply went through). CONTRACT.md section 5. */
function applySnapshot(snapshot, base) { return RenderPass.write(() => { // outermost: the render-pass memos dropped (js/core/core.js)
  const c = { snapshot, base, after: [], ok: false };
  if (!Hooks.ask("snapshot:apply", c)) { if (c.error) throw c.error; return c.result; } // c.error: a guard that failed (thrown, as before)
  try { c.result = Store.withOrigin("remote", () => applySnapshotNow(c.snapshot, c.base)); Hooks.emit("snapshot:applied", c); c.ok = true; return c.result; }
  finally { for (let i = c.after.length - 1; i >= 0; i--) c.after[i](c); }
}); }
/** Apply a merged snapshot to the live state as one batch of remote writes (Store.applyRemote), keeping changes made
 * after base (planApply), then update the settings tracking and tombstones in meta, migrate and redraw. Returns the
 * plan. */
function applySnapshotNow(snapshot, base) {
  const TS0 = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  const plan = TrellisSync.planApply(syncLiveState(), snapshot, { skip: TrellisSync.skippedKeys(TS0 ? TS0.meta.get("syncGroups", null) : null), base: base || null });
  // one batch of "remote" writes (js/core/store.js Store.applyRemote): placed at once, stored and observed as one change set
  const ops = [];
  const puts = (coll, list) => list.forEach(rec => ops.push({ coll, rec }));
  const dels = (coll, list) => list.forEach(([id, ts]) => ops.push({ coll, kind: "delete", rec: { id, deletedAt: ts } }));
  puts("tasks", plan.putTasks); dels("tasks", plan.delTasks);
  puts("projects", plan.putProjects); dels("projects", plan.delProjects);
  puts("pages", plan.putPages); dels("pages", plan.delPages); // document pages (js/notes/pages-store.js)
  if (Object.keys(plan.settings).length) ops.push({ coll: "settings", patch: plan.settings });
  Store.applyRemote(ops);
  const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null;
  if (TS) { const m = TrellisSync.trackAfterApply(TS.meta.all(), snapshot); ["settingsTrack", "settingsTombstones", "tombstones"].forEach(k => TS.meta.set(k, m[k])); }
  if (typeof migrateIfNeeded === "function") migrateIfNeeded();
  if (typeof scheduleRender === "function") { headKey = null; scheduleRender(); }
  return plan;
}

/* ---------- built-in providers ---------- */
const SyncEnv = { mcp: null, mcpP: null };
/** The claude.ai MCP client for sync providers, asked for once (SyncEnv.mcpP) and kept in SyncEnv.mcp; null outside
 * claude.ai. */
function syncGetMcp() {
  if (!SyncEnv.mcpP) SyncEnv.mcpP = (typeof window !== "undefined" && window.claude && typeof window.claude.use === "function") ? Promise.resolve(window.claude.use("mcp")).then(m => (SyncEnv.mcp = m || null), () => null) : Promise.resolve(null);
  return SyncEnv.mcpP;
}
registerSyncProvider({
  id: "gdrive", label: "Google Drive (claude.ai connector)", kind: "files",
  available: () => typeof window !== "undefined" && !!window.claude && typeof window.claude.use === "function" && !window.TRELLIS_PLATFORM,
  sync: (local, ctx) => {
    const st = (ctx.providerState = ctx.providerState || {});
    return TrellisSync.runFileSync({ transport: TrellisSync.DriveConnectorTransport({ getMcp: syncGetMcp, state: st }), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now });
  },
});
registerSyncProvider({
  // the apps directly; the plain web page directly when the WebDAV server allows this page (CORS), else through the user's
  // Trellis Sync server (its WebDAV relay, FULL-SUPERPROD SP-D04); not in the claude.ai artifact (its CSP blocks both)
  id: "webdav", label: "WebDAV", kind: "files",
  available: () => typeof window !== "undefined" && (!!window.TRELLIS_PLATFORM || (!!window.fetch && !(window.claude && window.claude.use))),
  settingsHTML: () => { const c = (typeof TrellisStorage !== "undefined" && TrellisStorage.meta.get("webdav", {})) || {}; const e = typeof esc === "function" ? esc : String;
    return `<div class="fl-grid"><label>Server folder URL<input class="ctl" data-px-webdav="url" value="${e(c.url || "")}" placeholder="https://cloud.example.com/remote.php/dav/files/me"></label><label>User name<input class="ctl" data-px-webdav="username" value="${e(c.username || "")}" autocomplete="username"></label><label>Password or app token<input class="ctl" type="password" data-px-webdav="password" value="${e(c.password || "")}" autocomplete="current-password"></label></div><p class="muted" style="margin:0;font-size:12px">Saved on this device only. Trellis creates a “Trellis Sync” folder there. In the browser, a server that doesn’t allow this page (CORS) is reached through your Trellis Sync server when one is set up.</p>`; },
  sync: async (local, ctx) => {
    const c = TrellisStorage.meta.get("webdav", {}); if (!c.url) throw { code: "selection_required", message: "Enter the WebDAV server URL first." };
    const proxy = !window.TRELLIS_PLATFORM && window.W6D && W6D.syncServer ? await W6D.syncServer().catch(() => null) : null;
    return TrellisSync.runFileSync({ transport: TrellisSync.WebDavTransport(Object.assign({}, c, proxy ? { proxy } : {})), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now });
  },
});
registerSyncProvider({
  id: "folder", label: "Folder on this device (apps only)", kind: "files", appsOnly: true,
  available: () => typeof window !== "undefined" && !!(window.TrellisNative && window.TrellisNative.folder),
  sync: (local, ctx) => TrellisSync.runFileSync({ transport: TrellisSync.FolderTransport(window.TrellisNative && window.TrellisNative.folder), local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }),
});

/* ---------- sync encryption state on this device ----------
   Device meta "syncEnc" {on, salt, iterations, remember, phrase} (no secrets; phrase: the passphrase is a recovery phrase); "syncEncKeys" {salt: raw key, base64} only when the
   user chose "Remember on this device". The passphrase itself is never stored: it lives in local variables while keys are derived. */
const SyncEnc = (() => {
  const M = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : null);
  const saved = () => (M() && M().get("syncEnc", null)) || {};
  // replay-protection state (ctr, seen, seenIv, seenV2, migrate, fresh: wave 11 + red team round 2) is kept with the rest and
  // saved whenever it changes. The salt saved is ring.savedSalt: a salt joined from the sync data only once a write under it
  // succeeded (CRY-R2-03). Turning encryption off keeps the salt and the replay state (CRY-R2-01).
  const ring = TrellisSync.Keyring({ on: !!saved().on, salt: saved().salt || null, iterations: saved().iterations || TrellisSync.ENC_ITER, ctr: saved().ctr || 0, seen: saved().seen || {}, seenIv: saved().seenIv || {}, seenV2: !!saved().seenV2, migrate: !!saved().migrate, fresh: !!saved().fresh,
    bseq: saved().bseq || 0, bprev: saved().bprev || "", bpend: saved().bpend || null, bseen: saved().bseen || {}, bseenIv: saved().bseenIv || {}, ch: saved().ch || {}, onState: () => persist(),
    // l-crypto: Argon2id for new salts and the upgrade of a PBKDF2 key; the write key's settings, generation and retired salts
    auto: true, kdf: saved().kdf || null, gen: saved().gen, retired: saved().retired || [], oldAt: saved().oldAt || 0, onSwitch: sw => switched(sw) });
  /** The write key changed without a rotation here (it followed a newer key generation, or upgraded to Argon2id): the next
   * sync seals the whole snapshot again, and js/sync/devices.js re-registers this device's credential, keeping the others.
   * An upgrade here keeps the passphrase, so registered recovery words still open the key: their noted salt (device meta
   * rpSignin, js/security/recovery-phrase.js) follows, and Settings does not warn they may be out of date. */
  function switched(sw) {
    if (M()) { M().set("deltaSnap", true); const rs = M().get("rpSignin", null); if (sw && sw.via === "upgrade" && rs && rs.salt) M().set("rpSignin", Object.assign({}, rs, { salt: sw.salt })); }
    try { Hooks.emit("syncEnc:switched", sw); } catch (e) { /* UI only (no Hooks in Node) */ }
  }
  TrellisSync.setCodec(ring);
  let remember = !!saved().remember; let pending = []; let phrase = !!saved().phrase; // phrase: keys come from a recovery phrase (js/security/recovery-phrase.js)
  /** Put the remembered keys (meta syncEncKeys, sealed in the vault or, in the apps, kept in the OS keychain) into the
   * keyring; keys already there stay. */
  async function importRemembered() {
    const keys = M() && M().get("syncEncKeys", null);
    if (keys && typeof keys === "object") for (const [salt, raw] of Object.entries(keys)) { if (ring.hasKey(salt)) continue; try { ring.setKey(salt, await TrellisSync.importKey(raw)); } catch (e) {} }
  }
  const loaded = (async () => {
    if (typeof TrellisVault !== "undefined" && TrellisVault.ready) { try { await TrellisVault.ready; } catch (e) { /* none */ } } // rtc (WEB-03): remembered keys live in the vault (js/security/secrets-and-allowlists.js)
    await importRemembered();
  })();
  // the apps read the keychain after this file ran (js/platform/platform.js vaultHome): read the remembered keys again then
  if (globalThis.addEventListener) globalThis.addEventListener("trellis-vault-change", () => { if (remember) importRemembered(); });
  /** Save the sync encryption state (on, the saved salt, iterations, remember, phrase, the keyring's replay state,
   * remoteSealed) in meta syncEnc, and the remembered keys when remember is on. */
  function persist() { if (M()) M().set("syncEnc", Object.assign({ on: ring.on, salt: ring.savedSalt, iterations: ring.iterations, remember }, ring.on && phrase ? { phrase: true } : {}, ring.state(), !ring.on && saved().remoteSealed ? { remoteSealed: true } : {})); if (remember) storeKeys(); }
  /** Save every key in the keyring (exported, by salt) in meta syncEncKeys, which the vault keeps encrypted. */
  async function storeKeys() {
    if (!M()) return; const out = {};
    for (const s of ring.salts()) { try { out[s] = await TrellisSync.exportKey(ring.getKey(s)); } catch (e) {} }
    M().set("syncEncKeys", out);
  }
  function setRemember(on) { remember = !!on; if (remember) storeKeys(); else if (M()) M().set("syncEncKeys", null); persist(); }
  /** Run fn (a sync). If the data needs keys for salts we don't hold, derive them from `passphrase` once and retry.
      A wrong passphrase drops the keys derived here, so the next attempt asks again. */
  async function withPassphrase(passphrase, fn) {
    const before = new Set(ring.salts());
    const dropNew = () => ring.salts().forEach(s => { if (!before.has(s)) ring.forget(s); });
    try {
      if (passphrase) await ring.unlock(passphrase, pending);
      try { const r = await fn(); pending = []; return r; }
      catch (e) {
        if (!(e && e.code === "needs_passphrase" && passphrase && (e.salts || []).some(s => !ring.hasKey(s)))) throw e;
        await ring.unlock(passphrase, e.salts || []);
        const r = await fn(); pending = []; return r;
      }
    } catch (e) {
      if (e && e.code === "bad_passphrase") dropNew();
      if (e && e.code === "needs_passphrase") pending = [...new Set([...pending, ...(e.salts || [])])];
      throw e;
    } finally { persist(); }
  }
  return {
    ring, loaded, persist, setRemember, withPassphrase,
    state: () => ({ on: ring.on, unlocked: ring.on && ring.hasKey(), remember, pending: pending.slice(), salt: ring.salt, phrase: ring.on && phrase, remoteSealed: !ring.on && !!saved().remoteSealed, kdf: ring.kdf.name, gen: ring.gen, old: ring.oldKeys() }),
    /** "Forget old keys" (Settings → Sync, after a passphrase change once every device synced): drop the read-only keys of
        older salts on this device (remembered ones too). Data still sealed under them no longer opens here. → count. */
    forgetOld() { const n = ring.forgetOld(); persist(); return n; },
    /** A sync found the sync location sealed while encryption is off here (a fresh device): Settings → Sync then asks for the
        passphrase or the recovery phrase instead of offering to turn encryption on (FULL-ANYTYPE bug 2). Device meta only. */
    markRemoteSealed(on) { if (!M() || !!saved().remoteSealed === !!on) return; M().set("syncEnc", Object.assign({}, saved(), { remoteSealed: !!on })); },
    /** Turn encryption on (keys derived now; the next sync writes encrypted data). */
    async enable(passphrase, opts = {}) {
      if (!passphrase || String(passphrase).length < 8) throw { code: "weak_passphrase", message: "Use a passphrase of at least 8 characters." };
      // turning it on (not re-entering it): the next sync uploads this device's data sealed and replaces a plain server copy
      // without a warning; plain data from the server is never read (CRY-R2-01)
      ring.configure({ on: true, writePlain: false, migrate: !ring.on || !!ring.state().migrate }); remember = !!opts.remember; phrase = !!opts.phrase;
      if (opts.derive !== false) await ring.unlock(passphrase, pending);
      persist(); return true;
    },
    /** Unlock an encrypted sync location on this device. */
    async unlock(passphrase, opts = {}) { if (opts.remember !== undefined) remember = !!opts.remember; if (opts.phrase !== undefined) phrase = !!opts.phrase; if (opts.derive !== false) await ring.unlock(passphrase, pending); persist(); },
    /** Turn encryption off. With `rewrite` (a function running one sync) the data is read with the key and written back plain first. */
    async disable(rewrite) {
      if (rewrite && ring.on) { ring.configure({ writePlain: true }); try { await rewrite(); } finally { ring.configure({ writePlain: false }); } }
      // the salt and the replay state stay (CRY-R2-01): turning encryption on again with the same passphrase gives the same
      // key, and an old sealed copy from before can't be replayed then; only the keys are dropped
      ring.configure({ on: false, salt: ring.savedSalt, adopted: false, prevSalt: null, migrate: false }); ring.forget(); remember = false; pending = []; phrase = false;
      if (M()) M().set("syncEncKeys", null); persist();
    },
    lock() { ring.forget(); if (M()) M().set("syncEncKeys", null); remember = false; persist(); },
    /** The person confirmed that the sync server was restored from a backup (Settings → Sync after a rollback error, k-data):
        forget the highest counter seen per writer, so the next sync reads the older sealed copy and merges it with this
        device's data (its newer changes and deletions win, as in any merge) and uploads the result, instead of refusing it. */
    acceptOlder() { ring.configure({ seen: {}, seenIv: {} }); persist(); return true; },
    /** A paired device (js/sync/devices-ui.js): take the library's keys the approving device sealed to this one ({salt,
        iterations, keys: {salt: raw key base64}, phrase}). Encryption turns on with them and they are remembered on this
        device (there is no passphrase here to derive them again); nothing plain is read from the server afterwards. */
    async adopt(o) {
      if (!o || typeof o.salt !== "string" || !o.keys || typeof o.keys !== "object") throw { code: "bad_keys", message: "The keys from the other device are incomplete." };
      const kdf = o.kdf ? await TrellisSync.kdfOf({ v: 2, kdf: o.kdf }) : null; // the write key's settings (l-crypto), checked
      if (!Object.keys(o.keys).some(id => id === o.salt || id.startsWith(o.salt + "#"))) throw { code: "bad_keys", message: "The keys from the other device are incomplete." };
      for (const [salt, raw] of Object.entries(o.keys)) ring.setKey(salt, await TrellisSync.importKey(raw));
      ring.configure({ on: true, writePlain: false, migrate: false, salt: o.salt, iterations: TrellisSync.ENC_ITER, kdf, gen: Number.isSafeInteger(o.gen) ? o.gen : undefined, retired: Array.isArray(o.retired) ? o.retired.filter(s => typeof s === "string").slice(-32) : [], fresh: false, adopted: false, prevSalt: null });
      if (Number(o.iterations) > 0) ring.configure({ iterations: Number(o.iterations) });
      if (!ring.hasKey()) throw { code: "bad_keys", message: "The keys from the other device are incomplete." };
      remember = true; phrase = !!o.phrase; pending = []; persist(); await storeKeys();
      return true;
    },
    /** This device's keys to hand to a device being paired: {salt, iterations, keys, phrase}, or null while locked or off. */
    async exportFor() {
      if (!ring.on || !ring.hasKey()) return null; const keys = {};
      for (const s of ring.salts()) { try { keys[s] = await TrellisSync.exportKey(ring.getKey(s)); } catch (e) { /* not extractable */ } }
      return { salt: ring.salt, iterations: ring.iterations, kdf: ring.kdf, gen: Math.max(0, ring.gen), retired: ring.state().retired || [], keys, phrase: !!phrase };
    },
    /** Key rotation (wave 11): a new salt and a key from the new passphrase (Argon2id; PBKDF2 600k where it can't run), the next
        key generation; the next sync writes with it and seals the whole snapshot again. Keys for older salts stay (in memory,
        or remembered), read-only, so data not yet rewritten still opens, until "Forget old keys"; other devices are asked
        for the new passphrase once they meet the new salt, and then write only under it (l-crypto: key generations).
        A new passphrase has at least 12 characters (the strength rules are the dialog's, lib/pass-strength.js).
        opts.phrase: the new passphrase is a recovery phrase (Change recovery phrase).
        Layers "syncEnc.rotate" run around it (CONTRACT.md section 5): js/sync/devices.js re-registers this device's
        credential under the new key, removing the other devices, before it returns. */
    rotate() { const L = globalThis.Layers; return L ? L.run("syncEnc.rotate", this.rotateBase, arguments, this) : this.rotateBase.apply(this, arguments); },
    /** rotate() without its layers. */
    async rotateBase(newPassphrase, opts = {}) {
      if (!ring.on || !ring.hasKey()) throw { code: "needs_passphrase", message: "Unlock sync encryption first." };
      if (!newPassphrase || String(newPassphrase).length < 12) throw { code: "weak_passphrase", message: "Use a passphrase of at least 12 characters." };
      const salt = await ring.rotateWith(newPassphrase); phrase = !!opts.phrase; persist();

      // the next sync rewrites the whole sealed copy under the new key (a delta sync would otherwise send only what changed,
      // leaving the server's snapshot under the old key, still open to the old passphrase and closed to the new one)
      if (M()) M().set("deltaSnap", true);
      return salt;
    },
  };
})();

/** Sync now with a provider id (default: the one chosen in device meta). Resolves {merged, stats, devices}; rejects with {code}. */
let _syncInFlight = null;
/** Run a sync; concurrent callers (manual button, web auto-sync, native auto-sync) share one in-flight run.
    A caller that arrives while a run is in flight and finds local data changed since that run took its snapshot gets one
    follow-up run after it (shared by every such caller), so its changes are not left out. Without this the first sync of a
    new device raced the apps' start-up sync (js/platform/platform.js, 1.5 s after load): a task created and synced by hand while
    that run was in flight was missing from the uploaded file (FULL-MINDWTR 223 note; app/test/wave10-data.smoke.js W10D-05). */
let _syncMark = null, _syncQueued = null;
/** A fingerprint of the local data (per collection the record count and newest change time, plus the settings) used to
 * tell whether anything changed since a sync started. */
function _syncLocalMark() {
  try {
    const st = syncLiveState(); const n = v => (typeof v === "number" && isFinite(v) ? v : 0); let out = "";
    ["tasks", "projects", "pages"].forEach(k => { const c = st[k] || {}; let cnt = 0, mx = 0; for (const id in c) { const r = c[id]; if (!r) continue; cnt++; mx = Math.max(mx, n(r.updatedAt), n(r.deletedAt), n(r.tsdAt)); } out += k + cnt + ":" + mx + ";"; });
    return out + JSON.stringify(st.settings || {});
  } catch (e) { return String(Math.random()); }
}
/** Start a sync run and keep it as _syncInFlight until it settles. */
function _syncStart(providerId) {
  const p = _syncNowImpl(providerId).finally(() => { if (_syncInFlight === p) _syncInFlight = null; });
  _syncInFlight = p; return p;
}
/* SYNC_HOOKS.start: functions run when syncNow is called, before anything else (js/sync/live-upload.js: the sync carries the
   edits waiting for a live upload). The synchronous part of a sync run is origin "sync" (js/core/store.js): what it writes
   (debounced saves, pages flushed into the snapshot, settings bookkeeping) is not a local edit. */
const SYNC_HOOKS = { start: [] };
/* Hooks.ask("sync:before", c = {providerId, result}) (false: return c.result), then the sync; Hooks "sync:after" with c.result,
   also after a refusal (not when the sync threw). CONTRACT.md section 5. */
function syncNow(providerId) {
  const c = { providerId };
  if (Hooks.ask("sync:before", c)) {
    SYNC_HOOKS.start.forEach(fn => { try { fn(providerId); } catch (e) { console.error(e); } });
    c.result = Store.withOrigin("sync", () => syncNowRun(providerId));
    // the sync location holds sealed data and encryption is off here: Settings → Sync asks for the passphrase or phrase;
    // the server's copy is older than one seen (rollback: restored from a backup?): js/sync/restored-notice.js says so, for
    // automatic syncs too (once per restore, a banner that does not take the focus; a failed load of it is ignored: Boolean)
    if (c.result) Promise.resolve(c.result).then(() => SyncEnc.markRemoteSealed(false), e => { if (e?.code === "needs_passphrase" && e.encryptedOff) SyncEnc.markRemoteSealed(true); if (e?.code === "rollback") lzJS("sync/restored-notice").then(() => RestoredNotice.raise(), Boolean); });
  }
  Hooks.emit("sync:after", c);
  return c.result;
}
/** Start a sync, or while one runs queue a single follow-up (shared by every caller) unless nothing changed locally
 * since the running one started, in which case the running one is returned. */
function syncNowRun(providerId) {
  if (!_syncInFlight) return _syncStart(providerId);
  if (_syncQueued) return _syncQueued;
  if (_syncMark !== null && _syncLocalMark() === _syncMark) return _syncInFlight;
  const prev = _syncInFlight;
  _syncQueued = prev.then(() => {}, () => {}).then(() => { _syncQueued = null; return _syncStart(providerId); });
  _syncInFlight = _syncQueued; // callers polling _syncInFlight wait for the follow-up too
  return _syncQueued;
}
/** One sync with providerId (default: the saved one): through the sync channels when they are on, delta sync for a
 * server that supports it, else build the snapshot, run the provider, apply the merged result as a remote change,
 * record the run in meta sync and compact the op log. A server holding encrypted data while encryption is off gives
 * needs_passphrase. */
async function _syncNowImpl(providerId, viaChannels) {
  if (!viaChannels && syncChannelsOn()) return syncChannelsRun(providerId, pid => _syncNowImpl(pid, true)); // step P3 (below): Labs only
  const TS = TrellisStorage; const cfg = TS.meta.get("sync", {});
  const id = providerId || cfg.provider; const p = SYNC_PROVIDERS.find(x => x.id === id);
  if (!p) throw { code: "selection_required", message: "Choose where to sync first." };
  // Layers "sync:prepare" (provider, id): async work before a provider runs (js/sync/devices.js: a device registers its own
  // credential, or re-registers it after a key rotation)
  if (globalThis.Layers) await globalThis.Layers.run("sync:prepare", () => null, [p, id], null);
  // delta sync (sync-delta.js, CONTRACT.md "Delta sync"): a provider that talks to the Trellis server (deltaClient) sends
  // only what changed; the engine falls back to the snapshot exchange below whenever it must
  if (p.deltaClient && typeof TrellisDeltaSync === "object" && typeof TrellisCrdt === "object" && TrellisCrdt && TrellisCrdt.oplog.ready()) {
    let client = null; try { client = await p.deltaClient(); } catch (e) { client = null; }
    if (client && client.delta) return _deltaSyncRun(p, id, cfg, client);
  }
  const local = buildSnapshot(); const now = Date.now(); _syncMark = _syncLocalMark();
  // the op log entries this snapshot covers (crdt.js; the debounced saves buildSnapshot flushed are in it)
  const opMark = typeof TrellisCrdt === "object" && TrellisCrdt ? TrellisCrdt.oplog.mark() : "";
  const ctx = { deviceId: local.deviceId, deviceName: local.deviceName, since: cfg.lastSyncAt || null, now, providerState: (SyncEnv[id] = SyncEnv[id] || {}) };
  let r;
  try { r = await TrellisSync.runProvider(p, local, ctx); }
  catch (e) {
    if (e && e.status === 409 && e.body && e.body.encrypted) throw { code: "needs_passphrase", encryptedOff: !SyncEnc.state().on, message: "The sync server holds encrypted data. Turn on sync encryption and enter the passphrase." };
    throw e;
  }
  SyncEnc.persist();
  // local = what this run uploaded: changes made meanwhile survive (planApply opts.base). The origin covers the wrappers of
  // applySnapshot too (js/projects/workspaces.js, js/projects/workspace-isolation.js tidy up after it): none of it is a local edit.
  Store.withOrigin("remote", () => applySnapshot(r.merged, local));
  const seen = Object.assign({}, cfg.devices || {}); r.devices.forEach(d => { seen[d.deviceId] = d; });
  TS.meta.patch("sync", { lastSyncAt: now, lastStats: r.stats, devices: seen, lastError: null, lastProvider: id });
  if (opMark) TrellisCrdt.oplog.compact(opMark); // the op log up to this snapshot is acknowledged (crdt.js)
  return r;
}
/** One delta sync with provider p (see _syncNowImpl). The snapshot exchange it may fall back to is the provider's own (with
    ?delta=<node>:<seq>), or with encryption on TrellisSync.runEncSnapshot on the same server; both apply through
    applySnapshot. Resolves like a snapshot sync ({merged: null, stats, devices}); stats.delta = {mode, fallback, sent,
    received, snapshot} (bytes; js/sync/sync-settings.js shows what the delta saved). */
async function _deltaSyncRun(p, id, cfg, client) {
  const TS = TrellisStorage; const now = Date.now();
  syncFlushSaves(); // as buildSnapshot
  // the task being tracked counts on in place and is saved every 10 s (js/tasks/time-tracking.js): what it counted since goes with this push,
  // as a snapshot of the live state carries it
  const trk = S.settings && S.settings.tracking; const tt = trk && Store.get("tasks", trk.taskId); if (tt && Store.dirty("tasks", tt)) Store.put("tasks", tt, { touch: false });
  _syncMark = _syncLocalMark();
  // an isolated workspace syncs a shaped snapshot (js/projects/workspace-isolation.js): the delta exchange describes the whole library, so not then
  const live = syncLiveState();
  // shared spaces (js/spaces/spaces.js) are not part of the personal library: their records are left out of this engine (keep) and
  // of the comparison, so having a space does not turn the personal delta exchange off
  const SPC = typeof TrellisSpaces === "object" && TrellisSpaces.any() ? TrellisSpaces : null;
  const personal = SPC ? (c, id) => !SPC.isSpaceRec(Store.get(c, id)) : null;
  const isolated = ["tasks", "projects", "pages"].some(c => { const a = live[c] || {}, b = Store.all(c); const ka = Object.keys(a); const kb = personal ? Object.keys(b).filter(k => personal(c, k)) : Object.keys(b); return ka.length !== kb.length || ka.some(k => a[k] !== b[k]); });
  const ctx = { deviceId: TS.deviceId(), since: cfg.lastSyncAt || null, now, providerState: (SyncEnv[id] = SyncEnv[id] || {}) };
  let snap = null;
  const codec = TrellisSync.getCodec();
  const engine = TrellisDeltaSync.create({
    store: Store, oplog: TrellisCrdt.oplog, meta: TS.meta, node: TrellisCrdt.node, device: typeof W10D === "object" && W10D && W10D.wireDevice ? W10D.wireDevice() : TS.deviceId(), key: id + "|" + (client.base || ""), codec: codec && codec.on ? codec : null, // device: the push channel (js/sync/live-push.js) does not nudge the device that wrote
    request: body => client.delta(body),
    keep: personal || undefined,
    applyRemote: ops => { Store.withOrigin("remote", () => Store.applyRemote(ops)); try { headKey = null; scheduleRender(); } catch (e) { /* no view (tests) */ } },
    snapshot: async seq => {
      const local = buildSnapshot();
      const r = await TrellisSync.runProvider(p, local, Object.assign({}, ctx, { deltaQuery: seq != null ? "delta=" + TrellisCrdt.node + ":" + seq + "&dk=" + TrellisDeltaSync.nodeKey(TS.meta, TrellisCrdt.node) : null }));
      Store.withOrigin("remote", () => applySnapshot(r.merged, local)); snap = r;
      return { delta: r.delta || null };
    },
    encSnapshot: async o => {
      const local = buildSnapshot();
      const r = await TrellisSync.runEncSnapshot({ client, local, vector: o.vector, claim: o.claim, force: o.force, node: o.node, key: o.key, since: ctx.since, now: Date.now() });
      Store.withOrigin("remote", () => applySnapshot(r.merged, local)); snap = { stats: r.stats, devices: [] };
      return r;
    },
    settings: () => syncLiveState().settings, skip: () => TrellisSync.skippedKeys(TS.meta.get("syncGroups", null)), enabled: () => TrellisCrdt.enabled() && !isolated,
    holdAck: () => syncEnabledChannels().length > 0, // step P3: peers the server does not know may hold tombstones
  });
  let r;
  try { r = await engine.sync(); }
  catch (e) {
    if (e && e.status === 409 && e.body && e.body.encrypted) throw { code: "needs_passphrase", encryptedOff: !SyncEnc.state().on, message: "The sync server holds encrypted data. Turn on sync encryption and enter the passphrase." };
    throw e;
  }
  SyncEnc.persist();
  const stats = Object.assign({ added: 0, updated: 0, removed: 0, conflicts: 0 }, snap && snap.stats ? snap.stats : { updated: r.applied || 0 });
  stats.delta = { mode: r.mode, fallback: r.fallback || null, sent: r.sent || 0, received: r.received || 0, snapshot: r.snapshotBytes || null };
  const seen = Object.assign({}, cfg.devices || {}); ((snap && snap.devices) || []).forEach(d => { seen[d.deviceId] = d; });
  TS.meta.patch("sync", { lastSyncAt: now, lastStats: stats, devices: seen, lastError: null, lastProvider: id });
  return { merged: null, stats, devices: (snap && snap.devices) || [], skipped: (snap && snap.skipped) || [], delta: r };
}
/* ---------- sync channels (docs/P2P-MULTIUSER-PLAN.md 1.7, step P3; CONTRACT.md "Op log", "Peer sync") ----------
   Off by default: with device meta p2p.on not true (the Labs flag) or no channel registered, syncNow is exactly the single
   provider run above. Otherwise a run is the provider's run, then every enabled channel's run (js/spaces/peer-sync.js: seal what
   changed, sessions with linked peers), with coexistence rules:
   - op-log cursors: each channel and each server engine registers its position with the op log (TrellisCrdt.oplog.hold),
     so compact() keeps every entry the slowest one still needs (bounded by the log's own cap; past it that channel falls
     back: the server to the snapshot exchange, a direct channel to republishing every record);
   - bridging: records the provider run wrote (origin "remote") are republished on each channel (markFull), and records a
     channel took in are pushed whole by every server engine next time (syncChannelsFeed → TrellisDeltaSync.markFull).
   A channel: {cursor() → op-log seq | null, markFull(keys), run() → result, enabled?() → bool}; P4 registers the direct one. */
const SYNC_CHANNELS = new Map();
function syncChannelsOn() { const p = TrellisStorage.meta.get("p2p", null); return !!(p && p.on === true) && SYNC_CHANNELS.size > 0; }
/** The registered sync channels that are on (empty unless sync channels are enabled). */
function syncEnabledChannels() { if (!syncChannelsOn()) return []; return [...SYNC_CHANNELS].filter(([, c]) => !(c.enabled instanceof Function) || c.enabled()); }
function syncRegisterChannel(name, ch) { if (ch) SYNC_CHANNELS.set(String(name), ch); else SYNC_CHANNELS.delete(String(name)); syncInstallCursors(); }
/** Server engines' state keys (device meta deltaSync: "<provider>|<address>", its encrypted twin "…|enc"). */
function syncServerKeys() { return Object.keys(TrellisStorage.meta.get("deltaSync", {}) || {}).filter(k => !/\|enc$/.test(k)); }
/** (Re)register the op-log cursors of the enabled channels and of every server engine; none when no channel is on. */
function syncInstallCursors() {
  if (typeof TrellisCrdt !== "object" || !TrellisCrdt || typeof TrellisDeltaSync !== "object") return;
  const log = TrellisCrdt.oplog; const on = syncEnabledChannels(); const want = new Set();
  if (on.length) {
    on.forEach(([n, c]) => { want.add("ch:" + n); log.hold("ch:" + n, () => c.cursor()); });
    const enc = () => { const c = TrellisSync.getCodec(); return !!(c && c.on); };
    syncServerKeys().forEach(k => { want.add("srv:" + k); log.hold("srv:" + k, () => TrellisDeltaSync.ackOf(TrellisStorage.meta, k, TrellisCrdt.node, enc())); });
  }
  log.holders().forEach(n => { if (!want.has(n)) log.hold(n, null); });
}
/** Records channel `from` took in: every server engine and every other channel republishes them. */
function syncChannelsFeed(from, keys) {
  const list = [...keys]; if (!list.length) return;
  if (typeof TrellisDeltaSync === "object") syncServerKeys().forEach(k => TrellisDeltaSync.markFull(TrellisStorage.meta, k, list));
  syncEnabledChannels().forEach(([n, c]) => { if (n !== from) c.markFull(list); });
}
/** One run with channels: the provider's (impl), then each enabled channel's. Resolves the provider's result plus
    channels: {name: result | {error}}; a provider error is rethrown after the channels ran ("choose where to sync" first is
    not an error when a channel is on). */
async function syncChannelsRun(providerId, impl) {
  syncInstallCursors();
  const keys = new Set();
  const off = Store.on("change", cs => { if (!Store.from(cs, "remote")) return; cs.ops.forEach(op => { if (op.id != null && ["tasks", "projects", "pages"].includes(op.coll)) keys.add(op.coll + "/" + op.id); }); });
  let r = null, failure = null;
  try { r = await impl(providerId); } catch (e) { if (!(e && e.code === "selection_required")) failure = e; } finally { off(); }
  const out = {};
  for (const [n, c] of syncEnabledChannels()) {
    try { c.markFull(keys); out[n] = await c.run(); } catch (e) { out[n] = { error: (e && e.code) || "error", message: e && e.message }; }
  }
  if (failure) throw Object.assign(failure, { channels: out });
  return Object.assign(r || { merged: null, stats: {}, devices: [] }, { channels: out });
}
if (typeof module !== "undefined") module.exports = Object.assign({}, TrellisSync, { TrellisSync, buildSnapshot: TrellisSync.buildSnapshotFrom,
  channels: { syncChannelsOn, syncEnabledChannels, syncRegisterChannel, syncInstallCursors, syncChannelsFeed, syncChannelsRun, SYNC_CHANNELS } }); // app/test/sync-channels.test.js
