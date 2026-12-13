/* Server identity pinning and device proofs for requests to a Trellis Sync server (prefix tt, strings trust.*; docs/SECURITY-
 * MODEL.md "5h. Server identity, signed answers and proof of possession"; formats: lib/transport-sig.js; server:
 * server/src/transport-sec.js). Lazy group "trust" (js/sync/devices.js registers it; js/sync/trellis-sync-http.js routes every
 * request to a known server's API here: the sync client, attachments, events, devices, pairing, tokens …).
 *
 *  - Pin on first use: before the first request to a server address, its key document (GET /.well-known/trellis-server-key,
 *    signed by itself) is fetched and its key pinned for that address in localStorage "trellis-server-pins" (this device
 *    only: never synced, never in backups). Pairing hands the approving device's pin over in the sealed box, and a new
 *    device whose own first-use pin differs stops (devices-ui.js). A server without the document (an older version) is used
 *    unpinned and Settings → Sync says so; a pinned server is never used unsigned again.
 *  - Every answer is checked before anyone reads it: X-Trellis-Sig by the pinned key over this request's challenge,
 *    method, path, body hash and ETag; event streams frame by frame. A missing or wrong signature, or a different key with no
 *    rotation statement signed by the pinned key (inside its overlap window), is a hard stop: the request fails (status 0,
 *    code server_untrusted: never a removal, never a wipe) and a warning shows both fingerprints, with a deliberate
 *    "Trust the new key" that needs a confirmation box ticked.
 *  - Device proofs: a request with a device credential (tdv_) carries X-Trellis-Proof, signed with this device's
 *    non-extractable ECDSA P-256 key for that server (IndexedDB "trellis-transport", one per server identity: addresses pinned to
 *    the same key, a backup server or cluster nodes, share it; the same key type
 *    and storage as the device identity, lib §5a, but a separate key). After a good answer the device binds its credential
 *    to that key once (PUT /v1/devices/<id>/proof-key); pairing binds it at once. The clock offset is learnt from signed
 *    answers; a proof_stale answer is retried once with the server's time.
 * API: TrellisTrust = {fetch(base, input, init, raw), ensurePin(base, raw), pin(base), fp(base), proofKey(base), markBound(base,
 *   token), matchPin(base, serverKey), trustNew(base), alert(base), settingsHTML(), fpHTML(base), test}. Tests:
 *   test/server-trust.test.js, test/server-trust.smoke.js. */
"use strict";
const TrellisTrust = (() => {
  const TS = /** @type {any} */ ((typeof TrellisTransportSig === "object" && TrellisTransportSig) || require("../../lib/transport-sig.js"));
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // no prototype keys, bounded depth
  const G = /** @type {any} */ (globalThis);
  const TE = new TextEncoder();
  const T = (k, fb, v) => (typeof LX === "function" ? LX("trust." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] != null ? v[n] : m)));
  const PINS = "trellis-server-pins", BOUND = "trellis-server-bound";
  const norm = b => String(b || "").trim().replace(/\/+$/, "");
  const test = { stores: null, now: null, verified: 0, refused: 0, proofs: 0, enrolled: 0, stale: 0 };
  const now = () => (test.now ? test.now() : Date.now());
  /* ---------- device-local records (localStorage; tests replace them) ---------- */
  const ls = () => { try { return G.localStorage || null; } catch (e) { return null; } };
  const mem = {};
  /** A device-local record (localStorage key, or test.stores) → object ({} when missing or unreadable). */
  function readRec(key) { if (test.stores) return test.stores[key] || (test.stores[key] = {}); try { const v = SJ.or((ls() && ls().getItem(key)) || "{}", null, { maxDepth: 6 }); return v && typeof v === "object" ? v : (mem[key] || {}); } catch (e) { return mem[key] || {}; } }
  /** Save a device-local record (memory only when localStorage refuses). */
  function writeRec(key, v) { if (test.stores) { test.stores[key] = v; return; } mem[key] = v; try { if (ls()) ls().setItem(key, JSON.stringify(v)); } catch (e) { /* memory only */ } }
  const pin = base => { const p = readRec(PINS)[norm(base)]; return p && p.kid && p.publicKey ? p : null; };
  /** Pin key d {kid, publicKey} for base (how: first-use | rotation | trusted) → the stored pin. Its group names the server
   *  identity this device's proof key belongs to: kept from the address's previous pin (a signed rotation, or "Trust the new
   *  key"), else taken from another address pinned to the same key (a backup server or another node of the same cluster,
   *  which share the key file), else the key id; so a credential bound at one address keeps working at the others. */
  async function setPin(base, d, how, extra) {
    const all = readRec(PINS); const prev = all[norm(base)];
    const same = Object.values(all).find(p => p && p.kid === d.kid && p.publicKey === d.publicKey);
    const group = (prev && (prev.group || prev.kid)) || (same && (same.group || same.kid)) || d.kid;
    all[norm(base)] = Object.assign({ kid: d.kid, publicKey: d.publicKey, fp: await TS.fingerprintOf(d.publicKey), pinnedAt: new Date(now()).toISOString(), how, group }, d.sig === 2 ? { b: 1 } : {}, extra || {});
    writeRec(PINS, all); return all[norm(base)];
  }
  const fp = base => { const p = pin(base); return p ? p.fp : null; };
  /* ---------- this device's proof key per server (non-extractable, IndexedDB) ---------- */
  const keys = new Map();
  /** The IndexedDB database "trellis-transport" (store "keys": this device's proof keys per server). */
  function idb() {
    return new Promise((res, rej) => { try { const r = G.indexedDB.open("trellis-transport", 1); r.onupgradeneeded = () => r.result.createObjectStore("keys"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
  }
  /** Run fn(store) in one transaction of mode → the request's result once it completed. */
  const idbDo = (mode, fn) => idb().then(db => new Promise((res, rej) => { const tx = db.transaction("keys", mode); const q = fn(tx.objectStore("keys")); tx.oncomplete = () => { res(q && q.result); db.close(); }; tx.onerror = () => { rej(tx.error); db.close(); }; }));
  /** This device's proof key for base → {priv, spki, keyId} (made on first use; memory only without IndexedDB). One key per
   *  server identity (the pin's group, see setPin; the address while unpinned), so failover and cluster addresses share it. */
  async function proofKey(base) {
    base = norm(base); const pn = pin(base); const id = pn ? "id:" + (pn.group || pn.kid) : base;
    if (!keys.has(id) && id !== base && keys.has(base)) keys.set(id, keys.get(base)); // the key made here while unpinned (as below)
    if (keys.has(id)) return keys.get(id);
    const p = (async () => {
      let rec = null; if (G.indexedDB && !test.stores) { try { rec = (await idbDo("readonly", s => s.get(id))) || (id !== base ? await idbDo("readonly", s => s.get(base)) : null); } catch (e) { rec = null; } } // (a key an earlier build kept per address)
      if (rec && rec.priv && id !== base && G.indexedDB && !test.stores) { try { await idbDo("readwrite", s => s.put(rec, id)); } catch (e) { /* read again next time */ } }
      if (!rec || !rec.priv) {
        const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
        const spki = TS.b64u(new Uint8Array(await crypto.subtle.exportKey("spki", k.publicKey)));
        rec = { priv: k.privateKey, spki, keyId: await TS.kidOf(spki), at: now() };
        if (G.indexedDB && !test.stores) { try { await idbDo("readwrite", s => s.put(rec, id)); } catch (e) { /* memory only */ } }
      }
      return rec;
    })();
    keys.set(id, p); p.catch(() => keys.delete(id));
    return p;
  }
  const bound = (base, th) => (readRec(BOUND)[norm(base)] || {})[th] || null;
  /** Record that the credential token is bound at base (to this device's key id, or val: "conflict"). */
  async function markBound(base, token, val) { const th = await TS.hashB64u(token); const all = readRec(BOUND); const b = norm(base); all[b] = Object.assign({}, all[b] || {}, { [th]: val || (await proofKey(b)).keyId }); writeRec(BOUND, all); }
  /* ---------- alerts (hard stops) ---------- */
  const alerts = new Map(); // base → {code, pinned, seen, at}
  /** A hard stop for base: remember and show the alert, → the error to throw (status 0, code server_untrusted). */
  const untrusted = (base, code, extra) => {
    const a = Object.assign({ code, at: now() }, extra || {}); alerts.set(norm(base), a); test.refused++;
    showAlert(norm(base));
    return Object.assign(new Error(code === "key_changed" ? T("errKey", "The sync server's identity key changed. Trellis stopped syncing until you check it.") : T("errSig", "An answer from the sync server wasn't signed by its key. Trellis didn't use it: someone may be intercepting the connection.")), { status: 0, code: "server_untrusted", reason: code });
  };
  // (scripts/mutate.js preset trusted-fetch: the refusal tests pin every check between these markers)
  // mutate:begin trusted-fetch
  /* ---------- the key document ---------- */
  const NO_DOC = new Set([404, 405, 410]); // the answers of a server that has no key document route
  /** GET base/.well-known/trellis-server-key, checked against its own signature → {kid, publicKey, rotation} | null (none);
   *  throws {status, code: "unavailable"} on another failure. */
  async function keyDoc(base, raw) {
    const nonce = TS.nonce(); const target = "/.well-known/trellis-server-key";
    // v2 asked for always: a server with TRELLIS_SYNC_SIG_V1=off signs nothing else; an older one answers v1, still checked
    const r = await raw(norm(base) + target, { headers: { Accept: "application/json", "X-Trellis-Challenge": nonce, "X-Trellis-Sig-Version": "2" }, cache: "no-store" });
    if (!r.ok) {
      try { if (r.body) r.body.cancel().catch(() => {}); } catch (e) { /* gone */ }
      if (NO_DOC.has(r.status)) return null; // no such route: an older server
      // anything else (a warm standby's 503, a server starting, a proxy's 502) says nothing about the key: this request fails
      // as unavailable and the next one asks again, instead of using the server unpinned (and without proofs) for a while
      throw Object.assign(new Error(T("unavail", "The sync server is unavailable (HTTP {s}); try again shortly.", { s: r.status })), { status: r.status, code: "unavailable" });
    }
    const bytes = new Uint8Array(await r.arrayBuffer());
    const d = SJ.or(new TextDecoder().decode(bytes), null, { maxDepth: 8 });
    if (!d || typeof d !== "object" || !("publicKey" in d)) return null; // not a key document (an older server, a proxy page): unpinned; a pinned server never takes this path
    if (typeof d.publicKey !== "string" || !TS.RE.spki.test(d.publicKey) || (await TS.kidOf(d.publicKey)) !== d.kid) throw untrusted(base, "bad_doc");
    if (!(await answerOk(r, bytes, d, { method: "GET", target, nonce }))) throw untrusted(base, "bad_doc");
    return { kid: d.kid, publicKey: d.publicKey, rotation: Array.isArray(d.rotation) ? d.rotation : [], sig: d.sig === 2 ? 2 : 1 };
  }
  const legacy = new Map(); // base → time a server answered without a key document (asked again after 10 minutes)
  /** The pin for base, pinning on first use → pin | null (an older server without a key document). */
  async function ensurePin(base, raw) {
    base = norm(base); const p = pin(base); if (p) return p;
    const l = legacy.get(base); if (l && now() - l < 600000) return null;
    const d = await keyDoc(base, raw || G.fetch.bind(G));
    if (!d) { legacy.set(base, now()); return null; }
    legacy.delete(base);
    return setPin(base, d, "first-use");
  }
  /** Whether an answer is signed by key over this request (the body as received; mode s: the head). A v2 signature also
   *  covers this request's credential (cred: its hash) and the epoch; a pin whose server signs v2 (b) takes nothing else.
   *  @param {any} r @param {Uint8Array | null} bytes @param {any} key @param {{method: string, target: string, nonce: any, cred?: string | null}} q @param {string} [mode] */
  async function answerOk(r, bytes, key, { method, target, nonce, cred }, mode) {
    const s = TS.parseSig(r.headers.get("x-trellis-sig"));
    if (!s || s.kid !== key.kid || s.mode !== (mode || "b") || s.nonce !== nonce || (key.b && s.v !== 2)) return false;
    const bodyHash = bytes && (await TS.hashB64u(bytes));
    // a named cookie session ("s:<id>"): the answer is for that session, or for none ("s:-": the server did not use the
    // cookie, so no other session's answer can pass as ours)
    for (const c of /^s:/.test(cred || "") && s.v === 2 ? [cred, "s:-"] : [cred]) if (await TS.verify(key.publicKey, TS.respText({ v: s.v, kid: s.kid, status: r.status, method, target, nonce, t: s.t, mode: s.mode, bodyHash, etag: r.headers.get("etag") || "", cred: c, epoch: r.headers.get("x-trellis-epoch") }), s.sig)) return true;
    return false;
  }
  /* Credentials (their hashes) this page sent to each server, newest last, at most 8: a cache replaying an earlier answer
     may have stored one made for another of them (the app's device token, a test's API token) */
  const used = new Map();
  /** answerOk for any of creds. */
  const anyOk = async (r, bytes, key, o, creds) => { for (const cred of new Set(creds)) if (await answerOk(r, bytes, key, Object.assign({}, o, { cred }))) return true; return false; };
  /** The public id of this page's cookie session at base (js/sync/account.js keeps it), for a request without a token. */
  const sidOf = base => { try { const v = G.location && G.location.origin === base ? G.localStorage.getItem("trellis-sid:" + base) : ""; return /^[A-Za-z0-9_-]{22}$/.test(v || "") ? v : ""; } catch (e) { return ""; } };
  /** A signature by another kid than the pinned one: follow a rotation statement signed by the pinned key, else stop. */
  async function newKid(base, kid, raw) {
    const p = pin(base); const d = await keyDoc(base, raw);
    if (!d) throw untrusted(base, "unsigned");
    const reached = await TS.checkRotation(p, d.rotation, now());
    if (reached.kid === d.kid && d.kid === kid) return setPin(base, d, "rotation", { rotatedFrom: p.kid });
    throw untrusted(base, "key_changed", { pinned: { kid: p.kid, fp: p.fp }, seen: { kid: d.kid, fp: await TS.fingerprintOf(d.publicKey), publicKey: d.publicKey } });
  }
  /* ---------- requests ---------- */
  /** The request body's exact bytes (and the type a FormData / URLSearchParams body gets), so the proof covers what is sent. */
  async function bodyOf(b) {
    if (b == null) return { bytes: new Uint8Array(0) };
    if (typeof b === "string") return { bytes: TE.encode(b) };
    if (b instanceof ArrayBuffer) return { bytes: new Uint8Array(b) };
    if (ArrayBuffer.isView(b)) return { bytes: new Uint8Array(b.buffer, b.byteOffset, b.byteLength) };
    if (typeof Blob !== "undefined" && b instanceof Blob) return { bytes: new Uint8Array(await b.arrayBuffer()), type: b.type || null };
    const q = new Request("https://trellis.invalid/", { method: "POST", body: b }); // FormData, URLSearchParams, a stream: encoded once, sent as is
    return { bytes: new Uint8Array(await q.arrayBuffer()), type: q.headers.get("content-type") };
  }
  const OUTAGE = new Set([429, 502, 503, 504]);
  /** An unsigned 429 / 502 / 503 / 504 (the cluster's routing proxy answers these itself) → the status alone: its body and
   *  headers are dropped (only a numeric Retry-After is kept), so an interceptor gains nothing it could not get by dropping
   *  the connection, and no alert is raised. */
  function outage(r) {
    try { if (r.body) r.body.cancel().catch(() => {}); } catch (e) { /* gone */ }
    const ra = String(r.headers.get("retry-after") || ""); const hd = { "content-type": "application/json" }; if (/^\d{1,5}$/.test(ra)) hd["retry-after"] = ra;
    return new Response(JSON.stringify({ error: "the sync server is busy or unavailable; try again", code: "unavailable" }), { status: r.status, headers: hd });
  }
  const offsets = new Map(); // base → server time minus this device's (seconds), learnt from signed answers
  const nowS = base => Math.floor(now() / 1000) + (offsets.get(norm(base)) || 0);
  /** fetch(input, init) to the server at base through the pin and the proof (see the header) → a Response whose body was
   *  checked; throws server_untrusted on a hard stop. raw: the fetch underneath (the page's own, or the native one). */
  async function trustedFetch(base, input, init, raw, again) {
    base = norm(base); raw = raw || G.fetch.bind(G);
    if (alerts.has(base)) { const a = alerts.get(base); throw Object.assign(new Error(T("blocked", "Syncing with this server is stopped until you check its identity (Settings → Sync).")), { status: 0, code: "server_untrusted", reason: a.code }); }
    let url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
    let i = Object.assign({}, init || {});
    if (typeof input === "object" && input && input.url && !init) i = { method: input.method, headers: input.headers, body: /^(GET|HEAD)$/.test(input.method) ? undefined : await input.arrayBuffer(), signal: input.signal };
    let p = await ensurePin(base, raw);
    if (!p) return noEpoch(await raw(url, i)); // an older server: unpinned (Settings → Sync says so)
    // a pin made before its server signed v2: its key document (signed, so the offer cannot be stripped) is read once a session
    if (!p.b && !rechecked.has(base)) { rechecked.add(base); try { const d = await keyDoc(base, raw); if (d && d.kid === p.kid && d.sig === 2) { const all = readRec(PINS); all[base] = Object.assign({}, all[base], { b: 1 }); writeRec(PINS, all); p = pin(base); } } catch (e) { /* asked again next session */ } }
    const method = String(i.method || "GET").toUpperCase();
    const u = new URL(url, G.location ? G.location.href : undefined); const target = u.pathname.slice(new URL(base).pathname.replace(/\/+$/, "").length) + u.search;
    const h = new Headers(i.headers || {});
    const { bytes, type } = await bodyOf(i.body);
    if (i.body != null) { i.body = bytes; if (type && !h.has("content-type")) h.set("content-type", type); }
    const nonce = TS.nonce(); h.set("X-Trellis-Challenge", nonce); h.set("X-Trellis-Sig-Version", "2"); // a pin with b takes v2 only (answerOk)
    const tok = (/^Bearer\s+(\S+)\s*$/i.exec(h.get("authorization") || "") || [])[1] || "";
    const sid = tok ? "" : sidOf(base); if (sid) h.set("X-Trellis-Session", sid); // answers name the cookie session (v2)
    const cred = tok ? await TS.hashB64u(tok) : sid ? "s:" + sid : null;
    if (cred) { const k = used.get(base) || new Set(); k.delete(cred); k.add(cred); if (k.size > 8) k.delete(k.values().next().value); used.set(base, k); }
    if (/^tdv_/.test(tok) && G.crypto && G.crypto.subtle) {
      try {
        const k = await proofKey(base); const t = nowS(base); const bodyHash = await TS.hashB64u(bytes);
        const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, TE.encode(TS.proofText({ method, target, bodyHash, t, nonce, tokenHash: await TS.hashB64u(tok) }))));
        h.set("X-Trellis-Proof", TS.fmtProof({ keyId: k.keyId, t, nonce, bodyHash, sig: TS.b64u(sig) })); test.proofs++;
      } catch (e) { /* no key here: the server decides (a bound credential is refused without its proof) */ }
    }
    i.headers = Object.fromEntries(h.entries()); // a plain object: fetch wrappers underneath copy headers with Object.assign (live-push.js), which skips a Headers instance
    const r = await raw(url, i);
    const s = TS.parseSig(r.headers.get("x-trellis-sig"));
    if (!s && OUTAGE.has(r.status)) return outage(r); // a cluster proxy's own busy / moving / no-node answer: an outage, never data
    let key = pin(base);
    try { // a refused answer's body is cancelled: left unread it keeps the request open (a connection, a service worker waiting to take over)
      if (!s) throw untrusted(base, "unsigned");
      if (s.kid !== key.kid) key = await newKid(base, s.kid, raw);
      if (s.nonce !== nonce) {
        // a genuine answer to an earlier request (signed by the pinned key, for this method and path, another nonce) is a
        // replay: a cache did it (an old service worker, a proxy) as easily as an attacker, and refusing its content is all
        // that matters, so it fails like a lost connection (retried later) instead of stopping the sync with a warning
        const old = s.mode === "b" ? new Uint8Array(await r.arrayBuffer()) : null;
        if (old && s.kid === key.kid && (await anyOk(r, old, key, { method, target, nonce: s.nonce }, [cred, ...(used.get(base) || [])]))) { test.stale++; throw Object.assign(new Error(T("stale", "The sync server's answer was an old copy (a cache replayed it). Trellis didn't use it; it will ask again.")), { status: 0, code: "stale_answer" }); }
        throw untrusted(base, "bad_sig");
      }
      if (s.mode === "s" && (!/^text\/event-stream/i.test(r.headers.get("content-type") || "") || !(await answerOk(r, null, key, { method, target, nonce, cred }, "s")))) throw untrusted(base, "bad_sig");
    } catch (e) { try { if (r.body && !r.bodyUsed) r.body.cancel().catch(() => {}); } catch (x) { /* gone */ } throw e; }
    if (s.mode === "s") {
      offsets.set(base, s.t - Math.floor(now() / 1000)); test.verified++;
      return new Response(frames(base, r.body, key, nonce, s.kid), { status: r.status, statusText: r.statusText, headers: epochOf(r, s) });
    }
    const body = new Uint8Array(await r.arrayBuffer());
    if (!(await answerOk(r, body, key, { method, target, nonce, cred }))) throw untrusted(base, "bad_sig");
    offsets.set(base, s.t - Math.floor(now() / 1000)); test.verified++;
    if (r.status === 401 && !again) {
      const j = SJ.or(new TextDecoder().decode(body), null, { maxDepth: 8 });
      if (j && j.code === "proof_stale" && Number.isFinite(j.serverTime)) { offsets.set(base, j.serverTime - Math.floor(now() / 1000)); return trustedFetch(base, url, Object.assign({}, init || {}, { headers: init && init.headers }), raw, true); }
    }
    if (r.ok && /^tdv_/.test(tok) && !/\/proof-key$/.test(u.pathname)) enrollSoon(base, tok, raw);
    return new Response(r.status === 204 || r.status === 304 || method === "HEAD" ? null : body, { status: r.status, statusText: r.statusText, headers: epochOf(r, s) });
  }
  // mutate:end trusted-fetch
  const rechecked = new Set();
  /** The answer's headers, X-Trellis-Epoch only when a v2 signature covered it (js/sync/trellis-sync-http.js ratchets on it). */
  function epochOf(r, s) { const hd = new Headers(r.headers); if (!s || s.v !== 2) hd.delete("x-trellis-epoch"); return hd; }
  const noEpoch = r => (r.headers.has("x-trellis-epoch") ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: epochOf(r, null) }) : r);
  /** An event stream's body checked frame by frame (signature, this stream's nonce, frame counter); a bad frame ends it. */
  function frames(base, src, key, nonce, kid) {
    const rd = src.getReader(); const dec = new TextDecoder(); let buf = "", seq = 0;
    return new ReadableStream({
      async pull(ctl) {
        for (;;) {
          const { value, done } = await rd.read();
          if (done) { ctl.close(); return; }
          buf += dec.decode(value, { stream: true });
          const { frames: fs, rest } = TS.splitFrames(buf); buf = rest;
          let out = "";
          for (const f of fs) {
            if (!f) continue;
            const { body, sig } = TS.frameSig(f); seq++;
            if (!sig || !(await TS.verify(key.publicKey, TS.sseText({ kid, nonce, seq, frameHash: await TS.hashB64u(body) }), sig))) { const e = untrusted(base, "bad_sig"); try { await rd.cancel(); } catch (x) { /* closed */ } ctl.error(e); return; }
            out += body + "\n\n";
          }
          if (out) { ctl.enqueue(TE.encode(out)); return; }
        }
      },
      cancel(why) { return rd.cancel(why); },
    });
  }
  /* ---------- binding this device's credential to its key ---------- */
  const enrollTried = new Map();
  /** After a good answer: bind the device credential tok to this device's key once (the web page's own server only). */
  function enrollSoon(base, tok, raw) {
    const c = (G.TrellisStorage && TrellisStorage.meta && TrellisStorage.meta.get("w5dServer", {})) || {};
    if (norm(c.url) !== base || !c.deviceId || c.token !== tok) return;
    TS.hashB64u(tok).then(th => {
      if (bound(base, th) || now() - (enrollTried.get(base + th) || 0) < 600000) return;
      enrollTried.set(base + th, now());
      return enroll(base, tok, c.deviceId, raw);
    }).catch(() => {});
  }
  /** Bind the device credential tok of device deviceId to this device's key at base → the answer's status. */
  async function enroll(base, tok, deviceId, raw) {
    await ensurePin(base, raw); const k = await proofKey(base); // pinned first: the key belongs to the server's identity
    const r = await trustedFetch(base, base + "/v1/devices/" + encodeURIComponent(deviceId) + "/proof-key", { method: "PUT", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ proofKey: k.spki }) }, raw);
    if (r.status === 200) { await markBound(base, tok); test.enrolled++; }
    else if (r.status === 409) await markBound(base, tok, "conflict");
    return r.status;
  }
  /** Whether the approving device's pin (from the pairing box) is this device's pin for base. A box without one (an older
   *  app) matches; a box with one when this device has none (the server's key document was hidden from it) does not. */
  function matchPin(base, sk) { if (!sk || typeof sk !== "object") return true; const p = pin(base); return !!p && p.kid === sk.kid && p.publicKey === sk.publicKey; }
  /** "Trust the new key": pin the key the warning showed (fetched again and checked against it), then sync. */
  async function trustNew(base, raw) {
    base = norm(base); const a = alerts.get(base);
    if (!a || a.code !== "key_changed") { alerts.delete(base); hideAlert(); return false; }
    alerts.delete(base);
    const d = await keyDoc(base, raw || G.fetch.bind(G));
    if (!d || d.kid !== a.seen.kid) { alerts.set(base, a); return false; }
    await setPin(base, d, "trusted", { trustedOver: a.pinned.kid });
    hideAlert(); return true;
  }
  /* ---------- the warning ---------- */
  const esc2 = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  /** The warning's markup for base (both fingerprints and the confirmation for a changed key). */
  function alertHTML(base) {
    const a = alerts.get(base); if (!a) return "";
    const kc = a.code === "key_changed";
    return `<div class="tt-box"><h2 id="ttTitle">${esc2(T("title", "Trellis stopped talking to your sync server"))}</h2>
      <p>${esc2(kc ? T("keyBody", "The server at {base} now identifies itself with a different key than the one this device trusts, and the old key didn't vouch for it. That happens when the server's key was replaced, or when someone is intercepting the connection.", { base }) : T("sigBody", "An answer from {base} wasn't signed by the key this device trusts, or was changed on the way. Trellis didn't use it. Someone on this network may be intercepting the connection: try another network, and tell the server's operator.", { base }))}</p>
      ${kc ? `<dl class="tt-fps"><dt>${esc2(T("pinned", "Trusted key"))}</dt><dd class="mono" data-tt-fp="pinned">${esc2(a.pinned.fp)}</dd><dt>${esc2(T("seen", "Key the server shows now"))}</dt><dd class="mono" data-tt-fp="seen">${esc2(a.seen.fp)}</dd></dl>
      <p class="muted">${esc2(T("compare", "Trust the new key only if it matches the fingerprint on the server's admin page (/admin) or what its operator told you."))}</p>
      <label class="switch"><input type="checkbox" data-tt="confirm"><span>${esc2(T("confirm", "I compared the new fingerprint and it matches"))}</span></label>` : ""}
      <div class="row-btns">${kc ? `<button type="button" class="btn danger" data-tt="trust" disabled>${esc2(T("trust", "Trust the new key"))}</button>` : ""}<button type="button" class="btn" data-tt="later">${esc2(kc ? T("notNow", "Keep blocking") : T("dismiss", "Close"))}</button></div></div>`;
  }
  /** Show (or redraw) the warning dialog #ttAlert for base and wire its buttons. */
  function showAlert(base) {
    if (!G.document || !document.body) return;
    let el = document.getElementById("ttAlert");
    if (!el) { el = document.createElement("div"); el.id = "ttAlert"; el.className = "tt-alert"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "ttTitle"); document.body.appendChild(el); }
    el.dataset.base = base; el.dataset.code = alerts.get(base).code; el.innerHTML = alertHTML(base);
    const cb = el.querySelector('[data-tt="confirm"]'), tr = el.querySelector('[data-tt="trust"]');
    if (cb && tr) cb.addEventListener("change", () => { tr.disabled = !cb.checked; });
    if (tr) tr.addEventListener("click", async () => { if (!cb.checked) return; const ok = await trustNew(base).catch(() => false); if (ok) { if (typeof toast === "function") toast(T("trusted", "The new key is trusted. Syncing…")); if (typeof syncNow === "function") try { const pv = ((TrellisStorage.meta.get("sync", {}) || {}).provider); if (pv) syncNow(pv); } catch (e) { /* next sync */ } } else showAlert(base); });
    const later = el.querySelector('[data-tt="later"]'); if (later) later.addEventListener("click", () => { if (alerts.get(base) && alerts.get(base).code !== "key_changed") alerts.delete(base); hideAlert(); });
    const f = el.querySelector("button:not([disabled]), input"); if (f) f.focus();
  }
  function hideAlert() { const el = G.document && document.getElementById("ttAlert"); if (el) el.remove(); }
  /* ---------- Settings → Sync → Server identity ---------- */
  /** The fingerprint line shown next to a server address (also under "Allow insecure connections"). */
  function fpHTML(base) {
    const p = pin(base); if (!norm(base)) return "";
    return p ? `<p class="muted tt-fp" data-tt-pinned="${esc2(p.fp)}">${esc2(T("fpLine", "Server fingerprint: {fp}", { fp: p.fp }))}</p>`
      : `<p class="muted tt-fp" data-tt-pinned="">${esc2(T("fpNone", "This server doesn't sign its answers yet (an older version), so this device can't check its identity."))}</p>`;
  }
  /** Settings → Sync → Server identity for the configured server: alert, fingerprint, how it was trusted, binding state. */
  function settingsHTML() {
    const c = (G.TrellisStorage && TrellisStorage.meta.get("w5dServer", {})) || {}; const base = norm(c.url);
    if (!base) return `<p class="muted tt-small">${esc2(T("none", "Connect a Trellis Sync server to see its identity here."))}</p>`;
    const p = pin(base); const a = alerts.get(base);
    const th = c.token ? (readRec(BOUND)[base] || {}) : {}; const isDev = /^tdv_/.test(String(c.token || ""));
    const boundVal = isDev ? Object.values(th)[0] : null; // the credential's hash is the key; one credential per server
    const bind = !c.token ? "" : !isDev ? `<p class="px-msg tt-legacy" data-tt-legacy="token">${esc2(T("legacyToken", "This device still signs in with the library's token. Anyone who copies it off the network can use it from anywhere. Trellis replaces it with a credential of this device's own, bound to this device's key, at the next sync."))}</p>`
      : boundVal === "conflict" ? `<p class="px-msg err" data-tt-legacy="conflict">${esc2(T("conflict", "This device's credential is bound to a key this device no longer has. Remove this device from another one and pair it again."))}</p>`
      : boundVal ? `<p class="muted tt-small" data-tt-bound="1">${esc2(T("bound", "This device's credential only works together with this device's key, so a copy of it is useless elsewhere."))}</p>`
      : `<p class="px-msg tt-legacy" data-tt-legacy="unbound">${esc2(T("unbound", "This device's credential isn't bound to its key yet; that happens at the next sync."))}</p>`;
    return `${a ? `<p class="px-msg err" role="alert" data-tt-alert="${esc2(a.code)}">${esc2(a.code === "key_changed" ? T("errKey", "The sync server's identity key changed. Trellis stopped syncing until you check it.") : T("errSig", "An answer from the sync server wasn't signed by its key. Trellis didn't use it: someone may be intercepting the connection."))} <button type="button" class="btn sm" data-act="tt-show">${esc2(T("details", "Details"))}</button></p>` : ""}
      ${fpHTML(base)}${p ? `<p class="muted tt-small">${esc2(T("pinnedHow", "Trusted since {when} ({how}). Compare it with the fingerprint on the server's admin page; a different key stops syncing until you check it.", { when: new Date(p.pinnedAt).toLocaleDateString(), how: { "first-use": T("howFirst", "first connection"), pairing: T("howPair", "from the device that added this one"), rotation: T("howRot", "rotated by the server, signed by the old key"), trusted: T("howTrusted", "trusted by you after a key change") }[p.how] || p.how }))}</p>` : ""}${bind}`;
  }
  if (typeof ACT !== "undefined") ACT["tt-show"] = () => { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; if (alerts.has(norm(c.url))) showAlert(norm(c.url)); };
  if (typeof addStyle === "function") addStyle(`.tt-alert{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px}.tt-box{max-width:min(560px,100%);max-height:100%;overflow:auto;background:var(--bg,#fff);color:var(--fg,#111);border:2px solid var(--danger,#b00020);border-radius:12px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.35)}.tt-fps{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:10px 0}.tt-fps dd{margin:0;font-size:15px;letter-spacing:.04em}.tt-small{font-size:12px}.tt-fp{margin:4px 0;font-size:12px}`);
  return { fetch: trustedFetch, ensurePin, pin, fp, proofKey, markBound, matchPin, trustNew, alert: base => alerts.get(norm(base)) || null, alerts, settingsHTML, fpHTML, enroll, keyDoc, test };
})();
globalThis.TrellisTrust = TrellisTrust;
if (typeof module !== "undefined" && module.exports) module.exports = TrellisTrust;
