/* Trellis sync channels — sync-channels.js: envelope v4 (signed sealed batches on a channel) and the Keyring's channel
 * handles, split out of js/sync/sync.js so they are not start-up code (only direct sync and end-to-end shared spaces use them).
 * Loads lazily (lazy, loaded by js/sync/sync.js useChannels(), lzSrc, which js/spaces/p2p.js and js/spaces/spaces.js wait on
 * before any code that opens a channel; Keyring channel(id) starts the load too); Node: required by js/sync/sync.js. One
 * global, TrellisSyncChannels = {make(I)}: js/sync/sync.js calls make with its crypto internals I (AES-GCM, base64,
 * verifySig, sigHash, the size cap) and shows the result as
 * TrellisSync.encryptBatch4 / decryptBatch4 and Keyring channel(id). No ACT, hooks or settings.
 *
 * Envelope v4 (docs/P2P-MULTIUSER-PLAN.md "F-B"; CONTRACT.md "Envelope v4"):
 *   {format:"trellis-sync-enc", v:4, ch, epoch, iv, data, node, seq, kid, sig}. Only for the channels ("p2p:<gid>",
 *   "space:<id>"), opt-in: the server relay with a passphrase keeps v3. The key is a random AES-256 group key per channel and
 *   epoch (lib/roster.js rotate), never passphrase-derived. kid = the signer's identity fingerprint (js/spaces/identity.js);
 *   sig = ECDSA P-256 / SHA-256 (IEEE P1363, base64) over aad4 || SHA-256(UTF-8 of data), aad4 = JSON [format, v, ch, epoch,
 *   iv, node, seq, kid], which is also the AES-GCM associated data. Plaintext "TRELLIS-ENC4\n" + {node, seq, prev, vector,
 *   low, at} + "\n" + payload, as v3 plus low (an HLC watermark) and at (sealing time). A group key holder can still read, but
 *   can no longer forge another device's batch: the signature names the key, and the roster binds the node to that key.
 * Channels: a channel has its own state {bseq, bprev, bpend, bseen, bseenIv}, persisted in the Keyring state under ch[id]
 *   (device meta syncEnc.ch), so a P2P channel and the server relay never share a seq stream (the server's 409 seq_conflict
 *   needs a stream without holes), and its own keys per epoch (memory only). It does not depend on the passphrase or on
 *   cfg.on, and it has no plaintext path.
 * Tests: test/envelope4.test.js, test/spaces-e2e.test.js, test/peer-proto.test.js, test/e2e-spaces-hostile.test.js … test/r17.test.js,
 * test/p2p.smoke.js, test/sync-split.test.js. */
"use strict";
/** @typedef {{format: string, v: number, ch: string, epoch: number, iv: string, data: string, node: string, seq: number, kid: string, sig: string}} Env4 a v4 envelope */
/** @typedef {{node: string, seq: number, prev: string, vector: Record<string, number>, low: unknown, at: number, rh?: string[], re?: number, ph?: string, hw?: number}} Meta4 the sealed header */
/** @typedef {{kid: string, sign(bytes: Uint8Array): Promise<Uint8Array | string> | Uint8Array | string}} Signer4 */
/** @typedef {{member(kid: string): {status: string, signPub?: unknown} | null | undefined, nodeOwner(node: string): string | null | undefined, cutoffFor?(node: string): unknown, cutoffPoint?(node: string): {seq: number, iv: string, h?: string} | null}} Roster4 the lib/roster.js state calls used here */
/** @typedef {{roster?: Roster4, verify?: (pub: string, bytes: Uint8Array, sig: string) => Promise<boolean> | boolean, expect?: number, upTo?: number, minEpoch?: number, chain?: {seq: number, iv: string} | null, chainOk?: boolean}} OpenCtx4 */
/** @typedef {{has(id: string): boolean, set(id: string, keys: Map<number, CryptoKey>): unknown, get(id: string): Map<number, CryptoKey>, delete(id: string): unknown}} KeyMap */
/** @typedef {{bseq: number, bprev: string, bpend: Env4 | null, bseen: Record<string, number>, bseenIv: Record<string, string>, bseenSig?: Record<string, string>, bprevSig?: string}} ChanState */
/** @typedef {{ENC_FORMAT: string, NODE_RE: RegExp, isEnvelope(x: unknown): boolean, tooLarge(n: number): object, subtle(): SubtleCrypto, randBytes(n: number): Uint8Array<ArrayBuffer>, toB64(b: Uint8Array | ArrayBuffer): string, fromB64(s: string): Uint8Array<ArrayBuffer>, SJ: {or(text: string, fallback: unknown, opts?: object): any}, pruneDeep(o: object): void, maxSyncBytes(): number, sigHash(sig: string): Promise<string>, verifySig(pub: string, bytes: Uint8Array, sig: string): Promise<boolean>, PLAIN_REJECTED: string}} SyncInternals js/sync/sync.js's crypto internals */
const TrellisSyncChannels = (() => {
  const KID_RE = /^[a-z2-7]{26}$/, CH_RE = /^(p2p|space):[A-Za-z0-9_-]{1,64}$/; // an identity fingerprint, a channel id
  /** @param {unknown} f @returns {f is Function} */
  const isFn = f => f instanceof Function;
  /** @param {unknown} o @param {string} k @returns {o is Record<string, any>} */
  const ownKey = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k); // node ids such as "constructor" are valid
  /** A batch that does not chain to the node's previous one (a fork or a substitute). */
  /** @param {string} node @param {number} seq */
  const forked = (node, seq) => ({ code: "fork", node, seq, message: "A batch of changes from another device does not follow the one before it: it was not used." });
  /** A channel batch sealed under an epoch whose key this device does not hold. */
  /** @param {string} ch @param {number} epoch */
  const noChannelKey = (ch, epoch) => ({ code: "needs_key", ch, epoch, message: "This device doesn't hold the key for that sync channel." });
  /** The v4 envelope functions and the channel handle factory over js/sync/sync.js's internals I. @param {SyncInternals} I */
  function make(I) {
    const { ENC_FORMAT, NODE_RE, isEnvelope, tooLarge, subtle, randBytes, toB64, fromB64, SJ, pruneDeep, maxSyncBytes, sigHash, verifySig, PLAIN_REJECTED } = I;
    const PT4 = "TRELLIS-ENC4\n";
    const IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/;
    const ENV4_KEYS = ["format", "v", "ch", "epoch", "iv", "data", "node", "seq", "kid", "sig"];
    /** @param {Env4} env */
    const aad4 = env => new TextEncoder().encode(JSON.stringify([env.format, env.v, env.ch, env.epoch, env.iv, env.node, env.seq, env.kid]));
    /** The bytes a v4 envelope signature covers: its AAD followed by the SHA-256 of its data. @param {Env4} env */
    async function sigInput4(env) {
      const a = aad4(env); const h = new Uint8Array(await subtle().digest("SHA-256", new TextEncoder().encode(env.data)));
      const out = new Uint8Array(a.length + h.length); out.set(a, 0); out.set(h, a.length); return out;
    }
    /** A flat v4 envelope with well-formed fields, on channel ch (caps: CRY-03; nothing nested: R4-01). @param {any} env untrusted @returns {"bad_file" | "too_large" | null} */
    function shape4(env) {
      if (!isEnvelope(env) || env.v !== 4 || Array.isArray(env)) return "bad_file";
      if (!Object.keys(env).every(k => ENV4_KEYS.includes(k))) return "bad_file";
      if (typeof env.ch !== "string" || !CH_RE.test(env.ch) || !Number.isSafeInteger(env.epoch) || env.epoch < 1) return "bad_file";
      if (typeof env.iv !== "string" || !IV_RE.test(env.iv) || typeof env.data !== "string" || !NODE_RE.test(String(env.node)) || typeof env.node !== "string") return "bad_file";
      if (!Number.isSafeInteger(env.seq) || env.seq < 1 || typeof env.kid !== "string" || !KID_RE.test(env.kid) || typeof env.sig !== "string" || !SIG_RE.test(env.sig)) return "bad_file";
      if (env.data.length > maxSyncBytes() * 1.4) return "too_large";
      return null;
    }
    /** Seal and sign one v4 batch. hdr {ch, epoch}; meta {node, seq, prev, vector, low?, at?, rh?, re?, ph?, hw?}; signer {kid, sign(bytes) → Uint8Array | base64}.
        @param {string} text @param {CryptoKey} key @param {{ch: string, epoch: number}} hdr @param {{node: string, seq: number, prev?: string, vector?: Record<string, number>, low?: unknown, at?: any, rh?: unknown, re?: unknown, ph?: unknown, hw?: any}} meta @param {Signer4} signer @returns {Promise<Env4>} */
    async function encryptBatch4(text, key, hdr, meta, signer) {
      const iv = randBytes(12);
      const env = { format: ENC_FORMAT, v: 4, ch: hdr.ch, epoch: hdr.epoch, iv: toB64(iv), data: "", node: meta.node, seq: meta.seq, kid: signer.kid, sig: "" };
      /** @type {Meta4} */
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
    /** Decrypt a v4 batch (shape, signature and replay checked by the caller) → {text, meta}; {code:"tampered"} otherwise. @param {Env4} env @param {CryptoKey} key @returns {Promise<{text: string, meta: Meta4}>} */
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
    /* ---------- the checks of open(), in its order (each throws its own code) ---------- */
    /** A well-formed v4 envelope delivered on its own channel. @param {any} env untrusted @param {string} id */
    function checkDelivered(env, id) {
      if (!isEnvelope(env)) throw { code: "plaintext_rejected", message: PLAIN_REJECTED };
      const bad = shape4(env); if (bad) throw bad === "too_large" ? tooLarge(env.data.length) : { code: "bad_file", message: "Not a signed Trellis sync batch." };
      if (env.ch !== id) throw { code: "wrong_channel", ch: env.ch, message: "A sync batch for another channel was delivered here: it was not used." };
    }
    /** The roster member that signed env: in the roster, and the owner of the node it claims. Nothing is known of the
        signature yet. @param {Env4} env @param {Roster4 | undefined} R @returns {{status: string, signPub: string}} */
    function signerOf(env, R) {
      const node = env.node, seq = env.seq;
      if (!R || !isFn(R.member) || !isFn(R.nodeOwner)) throw { code: "no_roster", message: "No device list to check the sync batch against." };
      const mem = R.member(env.kid);
      if (!mem || (mem.status !== "active" && mem.status !== "removed") || typeof mem.signPub !== "string") throw { code: "unknown_signer", kid: env.kid, node, seq, message: "A sync batch was signed by a device that isn't in this group: it was not used." };
      if (R.nodeOwner(node) !== env.kid) throw { code: "node_not_owned", kid: env.kid, node, seq, message: "A sync batch claims to come from another device than the one that signed it: it was not used." };
      return { status: mem.status, signPub: mem.signPub };
    }
    /** A removed signer's batch is one it wrote before its removal: not past the cutoff, and on the chain the remover
        pinned. @param {Env4} env @param {OpenCtx4} ctx @param {Roster4} R */
    async function checkCutoff(env, ctx, R) {
      const node = env.node, seq = env.seq;
      const cut = isFn(R.cutoffFor) ? Number(R.cutoffFor(node)) || 0 : 0; const bad = { code: "cutoff", kid: env.kid, node, seq, cutoff: cut, message: "A sync batch from a removed device was written after it was removed: it was not used." };
      if (seq > cut) throw bad;
      // R13-06: a chain point {seq, iv, h?}: the batch at seq is exactly the one the remover applied (IV, and the
      // SHA-256 of its signature); one before it only when the caller has walked its hash chain to that batch
      const pt = isFn(R.cutoffPoint) ? R.cutoffPoint(node) : null;
      if (pt && seq === pt.seq && (env.iv !== pt.iv || (pt.h && (await sigHash(env.sig)) !== pt.h))) throw bad;
      if (pt && pt.h && seq < pt.seq && ctx.chainOk !== true) throw Object.assign(bad, { code: "cutoff_chain", message: "A sync batch from a removed device could not be checked against the end of its chain at the removal: it was not used." });
    }
    /** @template T @param {Record<string, T> | undefined} o @param {string} node @returns {T | undefined} */
    const seen = (o, node) => (ownKey(o, node) ? o[node] : undefined);
    /** ctx.chain {seq, iv}, when it can be used at all: a position another member's snapshot claims for this node (red team
        R13-05): its next batch may follow the claim instead of what this device authenticated, but only if it chains to
        the claimed IV (checkLinked). @param {OpenCtx4} ctx @param {number} have */
    const claimed = (ctx, have) => (ctx.chain && Number.isSafeInteger(ctx.chain.seq) && ctx.chain.seq >= have && typeof ctx.chain.iv === "string" ? ctx.chain : null);
    /** Where env stands against what was applied of its node (s: the channel's state): the next batch, or one the caller
        lets past → {prev, prevIv: the last one applied, next: the seq that follows, claim}; null: exactly the last one
        applied, again. Throws replay or gap. @param {Env4} env @param {ChanState} s @param {OpenCtx4} ctx */
    function placeOf(env, s, ctx) {
      const node = env.node, seq = env.seq;
      const prev = Number(seen(s.bseen, node)) || 0, prevIv = seen(s.bseenIv, node) || "";
      const have = Math.max(prev, Number(ctx.expect) || 0);
      if (seq <= have) { if (seq === prev && prevIv && prevIv === env.iv) return null; throw { code: "replay", node, seq, message: "A sync batch this device has already seen (or another one in its place) arrived again: it may have been replayed, so it was not used." }; }
      const next = have + 1, claim = claimed(ctx, have);
      if (claim ? seq !== next && seq !== claim.seq + 1 : seq !== next && !(Number(ctx.upTo) > 0 && seq <= Number(ctx.upTo))) throw { code: "gap", node, seq, expected: next, message: "A batch of changes from another device is missing, so the later ones were not used yet." };
      return { prev, prevIv, next, claim };
    }
    /** The opened batch follows the one before it: its sealed prev names that one's IV, and ph its signature (a fork or a
        substitute otherwise); one that starts from a claim follows the claimed one.
        @param {Env4} env @param {ChanState} s @param {{prev: number, prevIv: string, next: number, claim: {seq: number, iv: string} | null}} at @param {Meta4} meta */
    async function checkLinked(env, s, { prev, prevIv, next, claim }, meta) {
      const node = env.node, seq = env.seq;
      if (prev && prev === seq - 1 && prevIv && meta.prev !== prevIv) throw forked(node, seq);
      if (prev && prev === seq - 1 && typeof meta.ph === "string" && ownKey(s.bseenSig, node) && (await sigHash(s.bseenSig[node])) !== meta.ph) throw forked(node, seq);
      if (claim && seq === claim.seq + 1 && seq !== next && meta.prev !== claim.iv) throw { code: "claim_chain", node, seq, message: "A snapshot claimed a position for another device's changes that its next batch does not follow: the claim was dropped." };
    }
    /** A sealed vector as it may be used: well-formed nodes the roster knows only (R6-02). @param {any} v @param {Roster4} R */
    function knownNodes(v, R) {
      /** @type {Record<string, number>} */
      const vec = {}; const v0 = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      for (const n of Object.keys(v0)) if (NODE_RE.test(n) && Number.isSafeInteger(v0[n]) && v0[n] > 0 && R.nodeOwner(n)) vec[n] = v0[n];
      return vec;
    }
    /** The handle of channel id over a Keyring's state K {cfg() → its cfg, chKeys: Map(channel id → Map(epoch → key)),
        changed()}: {id, setKey, hasKey, epochs, forget, state, anchor, seal, accepted, pending, open, commit, peek}.
        @param {{cfg: () => {ch: Record<string, ChanState>}, chKeys: KeyMap, changed: () => void}} K @param {string} id
        cfg().ch is made here when missing; chKeys is a Map, read with get only after has / set. */
    function channel(K, id) {
      const C = K.cfg, chKeys = K.chKeys, changed = K.changed;
      if (typeof id !== "string" || !CH_RE.test(id)) throw { code: "bad_channel", message: "Not a sync channel id." };
      /** @returns {ChanState} */
      const st = () => { if (!C().ch || typeof C().ch !== "object") C().ch = {}; if (!ownKey(C().ch, id)) C().ch[id] = { bseq: 0, bprev: "", bpend: null, bseen: {}, bseenIv: {} }; return C().ch[id]; };
      /** @returns {Map<number, CryptoKey>} */
      const keysOf = () => { if (!chKeys.has(id)) chKeys.set(id, new Map()); return chKeys.get(id); };
      const h = {
        id,
        /** The group key for an epoch: a CryptoKey (AES-GCM) or 32 raw bytes (imported non-extractable). */
        /** @param {number} epoch @param {CryptoKey | Uint8Array<ArrayBuffer>} key */
        async setKey(epoch, key) {
          if (!Number.isSafeInteger(epoch) || epoch < 1) throw { code: "bad_file", message: "Not a key epoch." };
          const k = key instanceof Uint8Array ? (key.length === 32 ? await subtle().importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]) : null) : key;
          if (!k || !k.type) throw { code: "bad_file", message: "Not a 256-bit channel key." };
          keysOf().set(epoch, k); return h;
        },
        hasKey: /** @param {number} epoch */ epoch => keysOf().has(epoch),
        epochs: () => [...keysOf().keys()].sort((a, b) => a - b),
        forget() { chKeys.delete(id); },
        state: () => JSON.parse(JSON.stringify(st())),
        /** Start from authenticated positions (a signed HAVE or a sealed snapshot vector at pairing or join, CRY-R2-02):
            never lowers a position this device already applied. vector {node: seq}, ivs {node: iv} optional.
            @param {Record<string, unknown>} vector @param {Record<string, unknown> | null} [ivs] */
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
            caller resends pending() after a lost store or send, as with v3). m {node, vector, low?, at?, epoch? (default: the highest key held), rh?, re? (sealed: the writer's roster heads and epoch)}.
            @param {string} text @param {{node: string, vector?: Record<string, number>, low?: unknown, at?: number, epoch?: number, rh?: string[], re?: number, hw?: number}} m @param {Signer4} signer */
        async seal(text, m, signer) {
          if (!m || typeof m.node !== "string" || !NODE_RE.test(m.node)) throw { code: "bad_file", message: "No node id for the sync batch." };
          if (!signer || !isFn(signer.sign) || !KID_RE.test(String(signer.kid))) throw { code: "no_identity", message: "No device key to sign the sync batch with." };
          const ep = m.epoch != null ? m.epoch : Math.max(0, ...h.epochs()); const key = keysOf().get(ep);
          if (!key) throw noChannelKey(id, ep);
          const s = st();
          const ph = typeof s.bprevSig === "string" && s.bprevSig ? await sigHash(s.bprevSig) : undefined;
          const env = await encryptBatch4(text, key, { ch: id, epoch: ep }, Object.assign({ node: m.node, seq: (Number(s.bseq) || 0) + 1, prev: s.bprev || "", vector: m.vector || {}, low: m.low, at: m.at }, Array.isArray(m.rh) ? { rh: m.rh, re: m.re } : {}, ph ? { ph } : {}, Number.isSafeInteger(m.hw) ? { hw: m.hw } : {}), signer);
          s.bpend = env; changed(); return env;
        },
        /** This device's batch was stored (P2P: in its own batch store, the device is its own relay): the next one follows it. @param {Env4} env */
        accepted(env) {
          const s = st(); s.bseq = env.seq; s.bprev = env.iv; s.bprevSig = env.sig; if (s.bpend && s.bpend.iv === env.iv) s.bpend = null;
          s.bseen = Object.assign({}, s.bseen, { [env.node]: env.seq }); s.bseenIv = Object.assign({}, s.bseenIv, { [env.node]: env.iv }); s.bseenSig = Object.assign({}, s.bseenSig, { [env.node]: env.sig }); changed();
        },
        pending: () => st().bpend || null,
        /** Open a v4 batch. ctx {roster, verify?, expect?, upTo?, minEpoch?, chain?}: roster = a lib/roster.js state (member(kid),
            nodeOwner(node), cutoffFor(node)). Checks, in order: shape and caps; channel; kid in the roster and active (a
            removed kid only up to its cutoff for that node); node owned by kid; signature; replay / gap per channel (v3's
            rule, CRY-R2-02); epoch key; AES-GCM and the sealed node / seq; fork (prev). → {text, meta} or {dup: true};
            commit() once applied. The sealed vector is trimmed to well-formed roster nodes (R6-02).
            @param {any} env untrusted @param {OpenCtx4} [ctx] @returns {Promise<{text: string, meta: Meta4} | {dup: true}>} */
        async open(env, ctx = {}) {
          checkDelivered(env, id);
          const R = /** @type {Roster4} */ (ctx.roster), node = env.node, seq = env.seq, mem = signerOf(env, R);
          if (mem.status === "removed") await checkCutoff(env, ctx, R);
          const ok = await (isFn(ctx.verify) ? ctx.verify : verifySig)(mem.signPub, await sigInput4(env), env.sig);
          if (!ok) throw { code: "bad_signature", kid: env.kid, node, seq, message: "A sync batch's signature doesn't match the device that sent it (it was changed or forged): it was not used." };
          const s = st(), at = placeOf(env, s, ctx); if (!at) return { dup: true };
          if (Number(ctx.minEpoch) > 0 && env.epoch < Number(ctx.minEpoch)) throw { code: "old_epoch", epoch: env.epoch, node, seq, message: "A sync batch was sealed under a key this group no longer uses: it was not used." };
          const key = keysOf().get(env.epoch);
          if (!key) throw noChannelKey(id, env.epoch);
          const o = await decryptBatch4(env, key);
          await checkLinked(env, s, at, o.meta);
          o.meta.vector = knownNodes(o.meta.vector, R);
          return o;
        },
        /** A batch is applied (o.noChain: its position taken without its IV and signature, a batch whose content was refused). @param {Env4} env @param {{noChain?: boolean}} [o] */
        commit(env, o) {
          const s = st(); s.bseen = Object.assign({}, s.bseen, { [env.node]: env.seq }); s.bseenIv = Object.assign({}, s.bseenIv, { [env.node]: env.iv }); s.bseenSig = Object.assign({}, s.bseenSig, { [env.node]: env.sig });
          if (o && o.noChain) { delete s.bseenIv[env.node]; delete s.bseenSig[env.node]; }
          changed();
        },
        /** The sealed header of a v4 batch of this channel, without any position check (R13-06: walking a chain to a
            removal's cutoff): shape, roster signer, signature, key, seal. → meta. @param {any} env untrusted @param {{roster?: any}} [ctx] roster: as open()'s, checked here */
        async peek(env, ctx = {}) {
          if (!isEnvelope(env) || shape4(env) || env.ch !== id) throw { code: "bad_file", message: "Not a signed Trellis sync batch." };
          const R = ctx.roster; const mem = R && isFn(R.member) ? R.member(env.kid) : null;
          if (!mem || typeof mem.signPub !== "string" || R.nodeOwner(env.node) !== env.kid) throw { code: "unknown_signer", message: "A sync batch was signed by a device that isn't in this group." };
          if (!(await verifySig(mem.signPub, await sigInput4(env), env.sig))) throw { code: "bad_signature", message: "A sync batch's signature doesn't match." };
          const key = keysOf().get(env.epoch); if (!key) throw noChannelKey(id, env.epoch);
          return (await decryptBatch4(env, key)).meta;
        },
      };
      return h;
    }
    return { encryptBatch4, decryptBatch4, sigInput4, shape4, channel };
  }
  return Object.freeze({ make });
})();
if (typeof module === "object" && module) module.exports = TrellisSyncChannels;
