/* Trellis end-to-end encrypted shared spaces, the device side (docs/P2P-MULTIUSER-PLAN.md 2.4, step S8; CONTRACT.md
 * "Shared spaces", "End-to-end encrypted spaces"; the server: server/src/space-e2e.js). Prefix e2e. A classic script loaded
 * on demand by js/spaces.js (with lib/roster.js and js/identity.js) once this device holds or creates an e2e space, and a
 * CommonJS module (app/test/spaces-e2e.test.js). Nothing runs at load. WebCrypto only.
 *
 * One handle per space (TrellisSpacesE2E.create(env)): env {spaceId, memberId, node, genesis?, identity (js/identity.js
 * API: get, signer, unwrap, wrapFor), api(method, path, body) → JSON (throws {status, body}), meta {get(k, d), set(k, v)}
 * (this space's device meta), role() → this member's role, Sync?, Roster?, now?}.
 *
 * Keys. The space key K_s (AES-256, random, one per epoch) is made by the creator (epoch 1, wrapped to itself in the signed
 * genesis) and by whoever rotates (epoch + 1 on every removal). A device holds K_s only as wraps to its own ECDH key that an
 * admin SIGNED in the roster (genesis wrap, add wrap, rotate wraps): GET …/keys/mine is a convenience, and a wrap the roster
 * does not hold for this kid is never opened (a hostile server can wrap a key of its choosing to anyone's public key; it
 * cannot sign). The one other source is a link invite: K_s wrapped with k_inv, a random key that travels only in the link's
 * fragment (the server keeps the wrap, never k_inv); it is kept on this device as a wrap to its own key (meta "selfWraps").
 * Wrap AAD = JSON ["trellis-space-key", spaceId, epoch, kid] (the member id is server-assigned, so not bound).
 * Raw K_s stays in memory only (to derive the live and comment keys); the channel keys in the Keyring are non-extractable.
 *
 * Roster (lib/roster.js, kind "space", channel "space:<spaceId>"): pinned to the genesis id the invite link named (or this
 * device made), so a server cannot present another roster; every op verified (signature, self-certifying key, role rules).
 *
 * Sync: codec(readOnly) is the object js/sync-delta.js encSync and js/sync.js runEncSnapshot drive: batches are envelope v4
 * on the space's channel (js/sync.js Keyring channel: replay, gap, fork, cutoff per node), opened only from roster members
 * whose role is editor or above (a removed one only up to its cutoff); snapshots are v4 "snap" envelopes signed by an
 * active editor or above, their sealed vector always present, a per-writer counter refusing rollbacks.
 *
 * Comments (commenters): signed sealed ops {coll, id, op: "put" | "del", item} posted to …/comments; every member opens
 * them in order and applies one only to the comments of that record, only to an item of the signer's own (item.kid = the
 * signing kid; a new item, or one the signer made), and only while the roster gives the signer commenter or above.
 *
 * Live (js/live.js): presence, cursors, ops and sync answers are sealed with HKDF(K_s, "trellis-live-v1") (AES-GCM, AAD
 * binds channel, epoch, kid, counter, tab, w, addressee), with a per-sender counter per tab and a 30 s window; op and sync
 * messages (w) are also signed, and taken only from roster editors and up. Cursors are not signed (spoofing a cursor is low
 * impact; signing costs about 1 ms per message).
 *
 * Attribution among editors is advisory: a batch's sender is authenticated, but a batch carries whole records that hold
 * other members' edits, so a field's clock node is not proof of who wrote it (docs/SECURITY-MODEL.md). */
"use strict";
const TrellisSpacesE2E = (() => {
  const G = /** @type {any} */ (globalThis);
  const lib = (name, path) => (typeof G[name] === "object" && G[name]) || (typeof module === "object" && module ? require(path) : null);
  const subtle = () => G.crypto.subtle;
  const te = new TextEncoder(), td = new TextDecoder();
  const toB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000))); return G.btoa ? G.btoa(s) : G.Buffer.from(s, "binary").toString("base64"); };
  const fromB64 = s => { const b = G.atob ? G.atob(String(s)) : G.Buffer.from(String(s), "base64").toString("binary"); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const b64u = u => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const fromB64u = s => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); return fromB64(t + "===".slice((t.length + 3) % 4)); };
  const rand = n => { const b = new Uint8Array(n); G.crypto.getRandomValues(b); return b; };
  const cat = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; };
  const sha = async b => new Uint8Array(await subtle().digest("SHA-256", b));
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const own = (o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const isFn = f => f instanceof Function;
  const ERR = (code, message, extra) => Object.assign({ code, message }, extra || {});
  const EDIT = { owner: 1, admin: 1, editor: 1 }, COMMENT = { owner: 1, admin: 1, editor: 1, commenter: 1 };
  const KID_RE = /^[a-z2-7]{26}$/, IV_RE = /^[A-Za-z0-9+/]{16}$/, SIG_RE = /^[A-Za-z0-9+/]{43,120}={0,2}$/, MID_RE = /^m[0-9a-f]{16}$/, CID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const LIVE_WINDOW = 30000, CMT_MAX_TEXT = 10000;
  const keyAad = (spaceId, epoch, kid) => JSON.stringify(["trellis-space-key", spaceId, epoch, kid]);
  const invAad = (spaceId, epoch) => te.encode(JSON.stringify(["trellis-invite-v1", spaceId, epoch]));
  async function hkdfKey(raw, info) {
    const base = await subtle().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  /* ---------- link invites: K_s wrapped with k_inv (the link fragment's key) ---------- */
  /** → {keyWrap: "i1.<epoch>.<iv>.<ct>", kinv: base64url of k_inv}. */
  async function inviteWrap(spaceId, epoch, raw) {
    const kinv = rand(32); const k = await subtle().importKey("raw", kinv, { name: "AES-GCM" }, false, ["encrypt"]);
    const iv = rand(12); const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: invAad(spaceId, epoch) }, k, raw));
    return { keyWrap: ["i1", String(epoch), b64u(iv), b64u(ct)].join("."), kinv: b64u(kinv) };
  }
  /** keyWrap + kinv → {epoch, raw}; {code: "bad_wrap"} when it does not open (the server changed it, or a wrong link). */
  async function openInviteWrap(spaceId, keyWrap, kinv) {
    const p = typeof keyWrap === "string" ? keyWrap.split(".") : [];
    const epoch = Number(p[1]);
    if (p.length !== 4 || p[0] !== "i1" || !Number.isSafeInteger(epoch) || epoch < 1) throw ERR("bad_wrap", "The invite's key is not readable.");
    try {
      const k = await subtle().importKey("raw", fromB64u(kinv), { name: "AES-GCM" }, false, ["decrypt"]);
      const raw = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: fromB64u(p[2]), additionalData: invAad(spaceId, epoch) }, k, fromB64u(p[3])));
      if (raw.length !== 32) throw new Error("len");
      return { epoch, raw };
    } catch (e) { throw ERR("bad_wrap", "The invite's key did not open: the link is wrong, or the server changed it."); }
  }

  /** A link joiner's proof that it holds the space key of epoch (the server cannot make one): "p1.<epoch>.<mac>", mac =
      HMAC-SHA256(HKDF(K_s, "trellis-join-v1"), JSON [spaceId, epoch, kid]). Admins' devices let in (sign add for) a member
      that joined by link only with a valid proof, so a server cannot slip its own key in as a "link member". */
  async function joinProof(spaceId, epoch, raw, kid) {
    const base = await subtle().importKey("raw", raw, "HKDF", false, ["deriveBits"]);
    const bits = await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode("trellis-join-v1") }, base, 256);
    const k = await subtle().importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return "p1." + epoch + "." + b64u(new Uint8Array(await subtle().sign("HMAC", k, te.encode(JSON.stringify([spaceId, epoch, kid])))));
  }

  /** The sealed snapshot exchange of an e2e space (js/sync-delta.js env.encSnapshot): js/sync.js runEncSnapshot with this
      space's codec. A read-only member (viewer, commenter) never writes: its push is replaced by probe() → the relay's epoch
      (POST /v1/delta {enc: true} without a batch), so it carries on with batches from the vector the snapshot sealed. */
  async function runSnapshot(TS, o) {
    const ro = !!o.readOnly; const x = o.opts || {};
    const client = ro ? { pull: o.client.pull, push: async () => ({ delta: null }) } : o.client;
    let r;
    try { r = await TS.runEncSnapshot({ client, local: o.local, vector: x.vector, claim: x.claim, force: !!x.force && !ro, node: x.node, key: x.key, codec: o.codec }); }
    catch (e) {
      // the server's copy was sealed by someone who may no longer write it (removed, demoted): an admin's device (o.reseal)
      // seals this device's own copy in its place, sight unseen (members' batches carry what they wrote since)
      if (!(e && e.code === "snap_signer" && o.reseal && !ro)) throw e;
      const pull = async () => { const g = await o.client.pull(); return { snapshot: null, etag: g && g.etag }; };
      r = await TS.runEncSnapshot({ client: { pull, push: o.client.push }, local: o.local, vector: x.vector, claim: x.claim, force: true, node: x.node, key: x.key, codec: o.codec });
    }
    if (ro && !(r.delta && r.delta.epoch) && isFn(o.probe)) { const ep = await o.probe(); if (ep) r.delta = { epoch: ep }; }
    return r;
  }

  function create(env) {
    const TS = env.Sync || lib("TrellisSync", "./sync.js");
    const R = env.Roster || lib("TrellisRoster", "../lib/roster.js");
    const ID = env.identity;
    const spaceId = env.spaceId, ch = "space:" + spaceId;
    const now = () => (env.now ? env.now() : Date.now());
    const M = (k, d) => { const v = env.meta.get(k, d); return v === undefined ? d : v; };
    const MS = (k, v) => env.meta.set(k, v);
    const ring = TS.Keyring({ ch: M("ring", undefined) || undefined, onState: st => MS("ring", st.ch || {}) });
    const chan = ring.channel(ch);
    const raws = new Map(); // epoch → raw K_s (memory only)
    const derived = new Map(); // "live|e" / "cmt|e" → CryptoKey
    let roster = null, rosterAt = 0, me = null; // me: {kid, signPub, dhPub}
    const T = { liveCtr: 0, liveSeen: new Map() };

    const ident = async () => me || (me = await ID.get());
    const signer = async () => (isFn(ID.signer) ? ID.signer() : { kid: (await ident()).kid, sign: b => ID.sign(b) });
    const st = () => { if (!roster) throw ERR("no_roster", "The space's member list has not been read yet."); return roster; };
    const epochNow = () => (roster ? roster.epoch : 1);
    async function setKey(epoch, raw) { raws.set(epoch, raw); await chan.setKey(epoch, raw); }
    async function derive(kind, epoch) {
      const k = kind + "|" + epoch; if (derived.has(k)) return derived.get(k);
      const raw = raws.get(epoch); if (!raw) throw ERR("needs_key", "This device doesn't hold the space key for that epoch.", { epoch });
      const key = await hkdfKey(raw, kind === "live" ? "trellis-live-v1" : "trellis-comment-v1"); derived.set(k, key); return key;
    }
    const maxEpoch = () => Math.max(0, ...raws.keys());

    /* ---------- roster and keys ---------- */
    /** Read the roster (verified from the pinned genesis) and this device's signed key wraps. → the roster state. */
    async function refresh(force) {
      if (!force && roster && now() - rosterAt < 2000) return roster;
      const r = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster");
      const gid = M("genesis", null) || env.genesis || null;
      if (!gid) throw ERR("no_genesis", "This device does not know which roster the space started with.");
      const ro = R.create(ch, { genesis: gid });
      await ro.add(Array.isArray(r && r.ops) ? r.ops.slice(0, R.LIMITS.MAX_OPS) : []);
      const s = await ro.build();
      if (s.genesis !== gid || s.ignored.has(gid)) throw ERR("roster_genesis", "The server sent a member list that does not start where this space started: it was not used.");
      roster = s; rosterAt = now(); env.rosterOps = ro;
      const mine = await ident();
      // wraps: only those the signed roster holds for this kid (a server-made wrap is never opened)
      let k = null; try { k = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/keys/mine"); } catch (e) { if (e && e.status !== 404) throw e; }
      const wraps = plain(k && k.wraps) ? k.wraps : {};
      for (const e of Object.keys(wraps)) {
        const ep = Number(e); if (!Number.isSafeInteger(ep) || ep < 1 || raws.has(ep)) continue;
        if (s.wrapFor(mine.kid, ep) !== wraps[e]) continue; // not signed by an admin for this kid: ignored
        try { await setKey(ep, await ID.unwrap(wraps[e], keyAad(spaceId, ep, mine.kid))); } catch (er) { /* a wrap that does not open: no key for that epoch */ }
      }
      // wraps the roster holds that keys/mine left out (a withholding server: the roster is the source)
      for (const [ep, m] of s.wraps) if (!raws.has(ep) && m.has(mine.kid)) { try { await setKey(ep, await ID.unwrap(m.get(mine.kid), keyAad(spaceId, ep, mine.kid))); } catch (er) { /* no key */ } }
      // a link invite's key, kept as a wrap to this device's own key
      const sw = M("selfWraps", {}) || {};
      for (const e of Object.keys(sw)) { const ep = Number(e); if (!raws.has(ep)) { try { await setKey(ep, await ID.unwrap(sw[e], keyAad(spaceId, ep, mine.kid))); } catch (er) { /* gone */ } } }
      return s;
    }
    /** The current roster's heads (parents of the next op). */
    const heads = () => (env.rosterOps ? env.rosterOps.heads() : []);
    let hlcN = 0;
    const hlc = () => { const t = now(); return Math.floor(t).toString(36).padStart(9, "0").slice(-9) + (++hlcN % 1679616).toString(36).padStart(4, "0") + String(env.node || "e2e").slice(0, 16); };
    async function post(ops) { const r = await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops }); await refresh(true); return r; }
    async function signOp(body) { return R.signOp({ ch, parents: heads(), at: hlc(), op: body }, await signer()); }
    async function wrapTo(dhPub, kid, epoch, raw) { return (ID.wrapFor || lib("TrellisIdentity", "./identity.js").wrapFor)(dhPub, raw, keyAad(spaceId, epoch, kid)); }

    /** The creator starts the roster: epoch 1's key, wrapped to itself in the signed genesis. */
    async function genesis(name) {
      const mine = await ident(); const raw = rand(32);
      const op = await R.signOp({ ch, parents: [], at: hlc(), op: { type: "genesis", admin: mine.kid, signPub: mine.signPub, dhPub: mine.dhPub, name: String(name || "").slice(0, 128), kind: "space", nodes: env.node ? [env.node] : undefined, wrap: await wrapTo(mine.dhPub, mine.kid, 1, raw) } }, await signer());
      MS("genesis", op.id);
      await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops: [op] });
      await setKey(1, raw); await refresh(true);
      return op.id;
    }
    /** Let a member in (approve mode) or confirm one who joined by link: signed add, the current key wrapped to it. */
    async function add(m, role) {
      await refresh(true);
      if (!m || !KID_RE.test(String(m.kid)) || typeof m.signPub !== "string" || typeof m.dhPub !== "string") throw ERR("bad_member", "That member has no device key.");
      if (await R.fingerprint(m.signPub, m.dhPub) !== m.kid) throw ERR("bad_member", "That member's keys do not match its fingerprint.");
      const ep = epochNow(); const raw = raws.get(ep); if (!raw) throw ERR("needs_key", "This device doesn't hold the current space key.");
      const op = await signOp({ type: "add", kid: m.kid, signPub: m.signPub, dhPub: m.dhPub, role, nodes: Array.isArray(m.nodes) ? m.nodes.slice(0, 8) : undefined, name: String(m.name || "").slice(0, 128) || undefined, wrap: await wrapTo(m.dhPub, m.kid, ep, raw) });
      return post([op]);
    }
    async function setRole(kid, role) { await refresh(true); return post([await signOp({ type: "role", kid, role })]); }
    async function transfer(kid) { await refresh(true); return post([await signOp({ type: "transfer", to: kid })]); }
    /** A new epoch: a fresh key wrapped to every active member (the removed are left out). */
    async function rotateOp(exclude) {
      const s = st(); const raw = rand(32); const ep = s.epoch + 1; const wraps = {};
      for (const [kid, m] of s.members) if (m.status === "active" && kid !== exclude && m.dhPub) wraps[kid] = await wrapTo(m.dhPub, kid, ep, raw);
      return { raw, ep, body: { type: "rotate", epoch: ep, wraps } };
    }
    /** Remove a member: signed remove with its nodes' cutoff (the last batch of each this device applied), then rotate so
        it cannot open anything written afterwards. Leaving (kid = own): remove only (an admin rotates, maintain()). */
    async function remove(kid) {
      await refresh(true); const s = st(); const mine = await ident(); const t = s.members.get(kid);
      if (!t) throw ERR("bad_member", "That key is not in the member list.");
      const seen = chan.state().bseen || {}; const cutoff = {}; for (const n of t.nodes || []) cutoff[n] = Number(own(seen, n) ? seen[n] : 0) || 0;
      const rm = await signOp({ type: "remove", kid, cutoff });
      if (kid === mine.kid) return env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/roster", { ops: [rm] });
      const r = await rotateOp(kid);
      const rot = await R.signOp({ ch, parents: [rm.id], at: hlc(), op: r.body }, await signer());
      const out = await post([rm, rot]); await setKey(r.ep, r.raw); return out;
    }
    async function rotate() { await refresh(true); const r = await rotateOp(null); const out = await post([await signOp(r.body)]); await setKey(r.ep, r.raw); return out; }
    /** Admin upkeep after reading the space (view: GET /v1/spaces/:id): a member who joined by link and is not in the roster
        yet gets its signed add (the link was the admin's decision); a removal not followed by a rotation (someone left)
        gets one. Never lets in an approve-mode member: a person does that. → what it did. */
    async function maintain(view) {
      const s = await refresh(); const mine = await ident(); const role = s.role(mine.kid); const done = [];
      if (role !== "owner" && role !== "admin") return done;
      const can = r => (role === "owner" ? r !== "owner" : r === "editor" || r === "commenter" || r === "viewer");
      for (const m of (view && Array.isArray(view.members) ? view.members : [])) {
        if (!m || !KID_RE.test(String(m.kid)) || s.members.has(m.kid) || !can(m.role)) continue;
        // only a member that proves it opened the link's key (a server cannot make that proof)
        const pm = /^p1\.(\d{1,9})\.([A-Za-z0-9_-]{43})$/.exec(String(m.proof || "")); const pe = pm ? Number(pm[1]) : 0;
        if (!pm || !raws.has(pe) || (await joinProof(spaceId, pe, raws.get(pe), m.kid)) !== m.proof) { done.push({ skip: m.kid, code: "no_proof" }); continue; }
        try { await add(m, m.role); done.push({ add: m.kid }); } catch (e) { done.push({ fail: m.kid, code: e && e.code }); }
      }
      // a removal after the last rotation (the order): rotate
      const s2 = roster; let lastRm = -1, lastRot = -1;
      s2.order.forEach((id, i) => { if (!s2.applied.has(id)) return; const op = env.rosterOps && env.rosterOps.ops().find(o => o.id === id); if (!op) return; if (op.op.type === "remove") lastRm = i; if (op.op.type === "rotate") lastRot = i; });
      if (lastRm > lastRot) { try { await rotate(); done.push({ rotate: roster.epoch }); } catch (e) { done.push({ fail: "rotate", code: e && e.code }); } }
      return done;
    }
    /** A link invite's key wrap for the current epoch. */
    async function linkWrap() { await refresh(); const ep = epochNow(); const raw = raws.get(ep); if (!raw) throw ERR("needs_key", "This device doesn't hold the current space key."); return inviteWrap(spaceId, ep, raw); }
    /** Joined by a link: keep the invite's key as a wrap to this device's own key. */
    async function takeInvite(keyWrap, kinv) {
      const o = await openInviteWrap(spaceId, keyWrap, kinv); const mine = await ident();
      const sw = Object.assign({}, M("selfWraps", {}) || {}); sw[o.epoch] = await wrapTo(mine.dhPub, mine.kid, o.epoch, o.raw); MS("selfWraps", sw);
      await setKey(o.epoch, o.raw); return { epoch: o.epoch, proof: await joinProof(spaceId, o.epoch, o.raw, mine.kid) };
    }

    /* ---------- the sync codec (js/sync-delta.js encSync, js/sync.js runEncSnapshot) ---------- */
    const roleOk = (mem, table) => !!mem && own(table, mem.role);
    function codec(opts = {}) {
      const ro = !!opts.readOnly;
      const c = {
        on: true, readOnly: ro, lastMeta: null,
        async sealBatch(text, m) { if (ro) throw ERR("read_only", "Your role in this space does not write."); await refresh(); return chan.seal(text, { node: env.node, vector: m.vector || {} }, await signer()); },
        pendingBatch: () => (ro ? null : chan.pending()),
        batchAccepted: b => chan.accepted(b),
        async openBatch(b, expect, upTo) {
          const s = await refresh();
          const o = await chan.open(b, { roster: s, expect, upTo });
          if (o.dup) return o;
          if (!roleOk(s.member(b.kid), EDIT)) throw ERR("not_editor", "A sync batch came from a member who may not edit this space: it was not used.", { kid: b.kid, node: b.node, seq: b.seq });
          return o;
        },
        commitBatch: b => chan.commit(b),
        state: () => ({ bseq: Number(chan.state().bseq) || 0 }),
        endMigration() {}, committed() {},
        async encode(text, meta) {
          await refresh(); const ep = maxEpoch(); const key = raws.get(ep); if (!key) throw ERR("needs_key", "This device doesn't hold the space key.");
          const seen = M("snapSeen", {}) || {}; const mine = await ident();
          const ctr = Math.max((own(seen, mine.kid) ? Number(seen[mine.kid][0]) : 0) + 1, now());
          const k = await subtle().importKey("raw", key, { name: "AES-GCM" }, false, ["encrypt"]);
          const e = await TS.encryptSnap4(text, k, { ch, epoch: ep }, Object.assign({ ctr, vector: (meta && meta.vector) || {} }, meta && meta.partial ? { partial: true } : {}, meta && typeof meta.deviceId === "string" ? { deviceId: meta.deviceId } : {}), await signer());
          MS("snapSeen", Object.assign({}, seen, { [mine.kid]: [ctr, e.iv] }));
          return JSON.stringify(e);
        },
        async decode(text) {
          let e = null; try { e = typeof text === "string" ? JSON.parse(text) : text; } catch (x) { e = null; }
          if (!plain(e) || e.format !== "trellis-sync-enc") throw ERR("plaintext_rejected", "The space's copy on the server is not sealed: it was not used.");
          if (e.v !== 4 || e.kind !== "snap" || e.ch !== ch) throw ERR("bad_file", "The space's copy on the server is not a sealed snapshot of this space.");
          const s = await refresh(); const mem = s.member(e.kid);
          if (!mem || mem.status !== "active" || !roleOk(mem, EDIT)) throw ERR("snap_signer", "The space's copy on the server was written by someone who may not (or no longer) write it: it was not used.", { kid: e.kid });
          const raw = raws.get(e.epoch); if (!raw) throw ERR("needs_key", "This device doesn't hold the space key for the server's copy.", { epoch: e.epoch });
          const k = await subtle().importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
          const o = await TS.decryptSnap4(e, k, mem.signPub);
          const seen = Object.assign({}, M("snapSeen", {}) || {}); const ctr = Number(o.meta.ctr) || 0; const prev = own(seen, e.kid) ? seen[e.kid] : null;
          if (prev && (ctr < prev[0] || (ctr === prev[0] && prev[1] !== e.iv))) throw ERR("rollback", "The space's copy on the server is older than one this device has seen: it may have been rolled back, so it was not used.");
          seen[e.kid] = [ctr, e.iv]; MS("snapSeen", seen);
          const vec = {}; const v0 = plain(o.meta.vector) ? o.meta.vector : {};
          for (const n of Object.keys(v0)) if (/^[0-9a-z]{1,16}$/.test(n) && Number.isSafeInteger(v0[n]) && v0[n] > 0 && s.nodeOwner(n)) vec[n] = v0[n];
          c.lastMeta = { vector: vec, partial: o.meta.partial === true };
          return o.text;
        },
      };
      return c;
    }

    /* ---------- sealed comment operations ---------- */
    const cmtAad = e => te.encode(JSON.stringify(["trellis-space-cmt", 1, e.ch, e.epoch, e.kid, e.ctr, e.iv]));
    /** Seal and sign a comment operation {coll, id, op: "put" | "del", item}. */
    async function sealComment(o) {
      await refresh(); const ep = maxEpoch(); const key = await derive("cmt", ep); const mine = await ident(); const sg = await signer();
      const ctr = Math.max((Number(M("cmtCtr", 0)) || 0) + 1, now()); MS("cmtCtr", ctr);
      const item = Object.assign({}, o.item, { kid: mine.kid, by: env.memberId });
      const e = { format: "trellis-space-cmt", v: 1, ch, epoch: ep, kid: mine.kid, ctr, iv: toB64(rand(12)), data: "", sig: "" };
      e.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: cmtAad(e) }, key, te.encode(JSON.stringify({ v: 1, coll: o.coll, id: o.id, op: o.op, item, at: now() })))));
      const s = await sg.sign(cat(cmtAad(e), await sha(te.encode(e.data)))); e.sig = typeof s === "string" ? s : toB64(new Uint8Array(s));
      return e;
    }
    async function postComment(o) { const e = await sealComment(o); await env.api("POST", "/v1/spaces/" + encodeURIComponent(spaceId) + "/comments", { sealed: e }); return e; }
    /** Open one sealed comment op from the log ({n, member, env}) → {coll, id, op, item, kid} or null (refused: reason in .why). */
    async function openComment(entry, memberOfKid) {
      const e = entry && entry.env; const why = w => ({ refused: w });
      if (!plain(e) || e.format !== "trellis-space-cmt" || e.v !== 1 || e.ch !== ch || !KID_RE.test(String(e.kid)) || !IV_RE.test(String(e.iv)) || !SIG_RE.test(String(e.sig)) || typeof e.data !== "string" || e.data.length > 16384 || !Number.isSafeInteger(e.ctr)) return why("shape");
      const s = await refresh(); const mem = s.member(e.kid);
      if (!mem || mem.status !== "active" || !roleOk(mem, COMMENT)) return why("role");
      const seen = Object.assign({}, M("cmtSeen", {}) || {}); if (own(seen, e.kid) && e.ctr <= seen[e.kid]) return why("replay");
      if (!(await TS.verifySig(mem.signPub, cat(cmtAad(e), await sha(te.encode(e.data))), e.sig))) return why("signature");
      let p; try { const key = await derive("cmt", e.epoch); p = JSON.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(e.iv), additionalData: cmtAad(e) }, key, fromB64(e.data)))); } catch (x) { return why(x && x.code === "needs_key" ? "needs_key" : "tampered"); }
      seen[e.kid] = e.ctr; MS("cmtSeen", seen);
      if (!plain(p) || p.v !== 1 || !/^(tasks|projects|pages)$/.test(p.coll) || typeof p.id !== "string" || !p.id || p.id.length > 80 || (p.op !== "put" && p.op !== "del") || !plain(p.item)) return why("shape");
      const it = p.item;
      if (it.kid !== e.kid || typeof it.id !== "string" || !CID_RE.test(it.id)) return why("not_own");
      // the member id shown with the comment must be the one the space lists for this key
      const mid = memberOfKid ? memberOfKid(e.kid) : null;
      if (!MID_RE.test(String(it.by)) || (mid && it.by !== mid)) return why("not_own");
      const clean = { id: it.id, kid: e.kid, by: it.by, text: typeof it.text === "string" ? it.text.slice(0, CMT_MAX_TEXT) : "", at: Number.isFinite(it.at) ? it.at : now() };
      ["parent", "bid", "quote"].forEach(k => { if (typeof it[k] === "string") clean[k] = it[k].slice(0, k === "quote" ? 500 : 80); });
      ["start", "end"].forEach(k => { if (Number.isSafeInteger(it[k]) && it[k] >= 0) clean[k] = it[k]; });
      if (it.resolved === true) { clean.resolved = true; if (Number.isFinite(it.resolvedAt)) clean.resolvedAt = it.resolvedAt; }
      if (Number.isFinite(it.editedAt)) clean.editedAt = it.editedAt;
      return { coll: p.coll, id: p.id, op: p.op, item: clean, kid: e.kid };
    }
    /** A record's comments after one opened op: only the signer's own items change; anything else → null (ignored). */
    function applyComment(rec, o) {
      if (!rec || !o) return null;
      const list = Array.isArray(rec.comments) ? rec.comments.filter(c => c && typeof c === "object") : [];
      const i = list.findIndex(c => c.id === o.item.id);
      if (i >= 0 && list[i].kid !== o.kid) return null; // someone else's comment (or one made before keys): never changed
      if (o.op === "del") { if (i < 0) return null; const out = list.slice(); out.splice(i, 1); return out; }
      if (i >= 0 && JSON.stringify(list[i]) === JSON.stringify(o.item)) return null;
      if (i < 0 && list.length >= 2000) return null;
      const out = list.slice(); if (i >= 0) out[i] = o.item; else out.push(o.item); return out;
    }
    /** Read the sealed comment ops after this device's cursor → [{coll, id, op, item, kid}] to apply (refused ones dropped). */
    async function pullComments(memberOfKid) {
      const out = []; let since = Number(M("cmtSince", 0)) || 0;
      for (let round = 0; round < 10; round++) {
        const r = await env.api("GET", "/v1/spaces/" + encodeURIComponent(spaceId) + "/comments?since=" + since);
        const ops = Array.isArray(r && r.ops) ? r.ops : [];
        for (const x of ops) { if (!plain(x) || !Number.isSafeInteger(x.n) || x.n <= since) continue; since = x.n; const o = await openComment(x, memberOfKid); if (o && !o.refused) out.push(o); }
        MS("cmtSince", since);
        if (!r || !r.more) break;
      }
      return out;
    }

    /* ---------- sealed live messages (js/live.js) ---------- */
    const liveAad = d => te.encode(JSON.stringify(["trellis-live-v1", ch, d.epoch, d.kid, d.ctr, d.tab, !!d.w, d.to || ""]));
    /** A live message {kind, …} → the sealed message to POST ({kind: "sealed", tab, w, epoch, kid, ctr, iv, data, sig?, to?, toTab?}). */
    async function sealLive(msg, tab) {
      await refresh(); const ep = maxEpoch(); const key = await derive("live", ep); const mine = await ident();
      const w = msg.kind === "op" || msg.kind === "sync";
      T.liveCtr = Math.max(T.liveCtr + 1, now() * 1000);
      const inner = Object.assign({}, msg); delete inner.to; delete inner.toTab;
      const d = { kind: "sealed", tab, w, epoch: ep, kid: mine.kid, ctr: T.liveCtr, iv: toB64(rand(12)), data: "" };
      if (msg.to) { d.to = msg.to; d.toTab = msg.toTab || null; }
      d.data = toB64(new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: fromB64(d.iv), additionalData: liveAad(d) }, key, te.encode(JSON.stringify({ at: now(), m: inner })))));
      if (w) { const s = await (await signer()).sign(cat(liveAad(d), await sha(te.encode(d.data)))); d.sig = typeof s === "string" ? s : toB64(new Uint8Array(s)); }
      return d;
    }
    /** A "sealed" event from the server → the inner message (with member, name, tab from the event) or null (refused). */
    async function openLive(d) {
      if (!plain(d) || !KID_RE.test(String(d.kid)) || !IV_RE.test(String(d.iv)) || typeof d.data !== "string" || !Number.isSafeInteger(d.ctr) || !Number.isSafeInteger(d.epoch)) return null;
      const tab = typeof d.tab === "string" ? d.tab : "t";
      const s = await refresh(); const mem = s.member(d.kid); if (!mem || mem.status !== "active") return null;
      const k = d.kid + "|" + tab; if ((T.liveSeen.get(k) || 0) >= d.ctr) return null; // a replay, or older than one taken
      if (d.w) { if (!roleOk(mem, EDIT) || typeof d.sig !== "string" || !(await TS.verifySig(mem.signPub, cat(liveAad(d), await sha(te.encode(d.data))), d.sig))) return null; }
      let p; try { const key = await derive("live", d.epoch); p = JSON.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: fromB64(d.iv), additionalData: liveAad(d) }, key, fromB64(d.data)))); } catch (e) { return null; }
      if (!plain(p) || !plain(p.m) || !Number.isFinite(p.at) || Math.abs(now() - p.at) > LIVE_WINDOW) return null;
      const kind = p.m.kind; if (!/^(presence|cursor|op|sync)$/.test(String(kind))) return null;
      if ((kind === "op" || kind === "sync") !== !!d.w) return null; // an editing message only with its signature
      T.liveSeen.set(k, d.ctr); if (T.liveSeen.size > 2000) T.liveSeen.delete(T.liveSeen.keys().next().value);
      return Object.assign({}, p.m, { member: d.member, name: mem.name || d.name || "", tab, kid: d.kid }, d.to ? { to: d.to, toTab: d.toTab || null } : {});
    }

    return {
      spaceId, ch, refresh, genesis, add, setRole, transfer, remove, rotate, maintain, linkWrap, takeInvite, codec,
      sealComment, postComment, openComment, applyComment, pullComments, sealLive, openLive,
      roster: () => roster, epoch: () => epochNow(), hasKey: ep => raws.has(ep == null ? epochNow() : ep), channel: chan, me: ident,
      test: T,
    };
  }
  return { create, runSnapshot, inviteWrap, openInviteWrap, joinProof, keyAad };
})();
if (typeof module === "object" && module) module.exports = TrellisSpacesE2E;
