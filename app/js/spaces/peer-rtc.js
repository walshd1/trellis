// @ts-check
/* Trellis direct sync over WebRTC with manual signalling (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P4; CONTRACT.md "Peer
 * sync"). A classic script (loaded on demand by js/spaces/p2p.js, never at start-up) and a CommonJS module (app/test/peer-rtc.test.js
 * runs the codecs in Node; the transport needs a browser).
 *
 * No server is involved: one device shows an offer (as text or a QR code, lib/qr.js), the other pastes or scans it and shows
 * an answer, the first pastes the answer, and a data channel opens. Every connection needs a fresh offer and answer (the
 * plan's "sync now with this device" sessions). ICE uses no STUN or TURN unless the user typed one (host candidates only by
 * default: the same network). The data channel carries lib/peer-proto.js frames; the WebRTC layer (DTLS) is not trusted for
 * anything: the session's own handshake authenticates (pairing secret or keys pinned in the signed roster).
 *
 * SDP minimiser. Only what a data-channel connection needs is kept, packed into bytes:
 *   [1 version][1 setup: 0 actpass | 1 active | 2 passive][1 n][ice-ufrag][1 n][ice-pwd][32 DTLS sha-256 fingerprint]
 *   [1 count ≤ 8] then per candidate [1 flags: bits 0-1 address kind (0 IPv4, 1 IPv6, 2 mDNS name "<uuid>.local", 3 other
 *   name), bit 2 TCP (passive), bits 3-4 type (host, srflx, prflx, relay)][address: 4 | 16 | 16 | 1 + n bytes][2 port]
 * and rebuilt into a minimal SDP (one data-channel m-line, mid 0, sctp-port 5000, end-of-candidates). Candidate priorities
 * are recomputed (type preference, then the order they were listed in).
 *
 * Pairing text: "TRELLIS-P2P:" + base45(bytes) (RFC 9285 alphabet = the QR alphanumeric set, so a QR code holds it compactly):
 *   [1 version = 1][1 kind] + body:
 *     kind 1 pair offer:  gid (16) + psk (16) + genesis id (32) + offering device's kid (17: its 26 base32 characters) + SDP
 *     kind 2 pair answer: SDP
 *     kind 3 sync offer:  gid (16) + offering device's kid (17) + SDP
 *     kind 4 sync answer: SDP
 *     kind 5 pairing on the local network (step P7a, js/spaces/p2p-lan.js): gid (16) + psk (16) + genesis id (32) + the offering
 *       device's kid (17), nothing after (no network details: the new device finds the offering one by its mDNS tag)
 *   Texts longer than 4,096 characters are refused before decoding.
 *
 * API: TrellisPeerRtc.base45.encode(bytes) / decode(text); minimise(sdp) → bytes; expand(bytes, role) → sdp;
 *      encodeText({kind, gid?, psk?, genesis?, kid?, sdp}) → text; decodeText(text) → {kind, gid?, psk?, genesis?, kid?, sdp};
 *      offer({iceServers?, timeoutMs?}) → {text-ready: {sdpBytes}, pc, accept(answerSdpBytes), channel(id), close()};
 *      answer(offerSdpBytes, {iceServers?}) → {sdpBytes, pc, channel(id), close()};
 *      link(dc) → a link end for lib/peer-proto.js / js/spaces/peer-sync.js {send(bytes) → bool, close(), onmessage, onclose, closed}.
 *   Channels: negotiated SCTP streams created on both sides at once (id 0: pairing, id 1: sync), so no renegotiation. */
"use strict";
const TrellisPeerRtc = (() => {
  // @ts-ignore: a page global (lib/bytes.js loads first), required in Node
  const { cat, hex: bytesToHex } = /** @type {any} */ ((typeof TrellisBytes === "object" && TrellisBytes) || require("../../lib/bytes.js")); // lib/bytes.js
  // @ts-ignore: a page global (lib/inbound.js loads first), required in Node
  const IN = /** @type {any} */ ((typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js")); // the inbound boundary (lib/inbound.js)
  const FRAME_IN = { type: "bytes", min: 1, max: 65536 + 4 }; // one peer frame at most (lib/peer-proto.js MAX_FRAME + its length); peer-proto then checks the frame and its message SHAPES
  const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  const PREFIX = "TRELLIS-P2P:", MAX_TEXT = 4096, V = 1, SDP_V = 1, MAX_CANDS = 8;
  const KINDS = { pairOffer: 1, pairAnswer: 2, syncOffer: 3, syncAnswer: 4, lanPair: 5 };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  const err = (/** @type {string} */ code, /** @type {string} */ message) => ({ code, message });
  const bad = () => err("bad_code", "That is not a Trellis pairing code (or it was cut short).");

  /* ---------- base45 (RFC 9285) ---------- */
  const base45 = {
    /** @param {Uint8Array} u */
    encode(u) {
      let out = "";
      for (let i = 0; i + 1 < u.length; i += 2) { let n = u[i] * 256 + u[i + 1]; const c = n % 45; n = (n - c) / 45; const d = n % 45; out += B45[c] + B45[d] + B45[(n - d) / 45]; }
      if (u.length % 2) { const n = u[u.length - 1]; out += B45[n % 45] + B45[Math.floor(n / 45)]; }
      return out;
    },
    /** @param {string} s */
    decode(s) {
      s = String(s); if (s.length % 3 === 1) throw err("bad_base45", "Not base45 text.");
      const val = (/** @type {string} */ ch) => { const i = B45.indexOf(ch); if (i < 0) throw err("bad_base45", "Not base45 text."); return i; };
      const out = new Uint8Array(Math.floor(s.length / 3) * 2 + (s.length % 3 === 2 ? 1 : 0)); let o = 0;
      for (let i = 0; i < s.length; i += 3) {
        if (i + 2 < s.length) { const n = val(s[i]) + val(s[i + 1]) * 45 + val(s[i + 2]) * 2025; if (n > 65535) throw err("bad_base45", "Not base45 text."); out[o++] = n >> 8; out[o++] = n & 255; }
        else { const n = val(s[i]) + val(s[i + 1]) * 45; if (n > 255) throw err("bad_base45", "Not base45 text."); out[o++] = n; }
      }
      return out;
    },
  };

  /* ---------- bytes ---------- */
  const ascii = (/** @type {string} */ s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 126 || c < 33) throw err("bad_sdp", "Unexpected characters in the connection details."); u[i] = c; } return u; };
  const unascii = (/** @type {Uint8Array} */ u) => String.fromCharCode(...u);
  /** A reader over bytes that throws bad_code past the end. @param {Uint8Array} u */
  function reader(u) {
    let p = 0;
    const r = {
      get left() { return u.length - p; },
      u8() { if (p >= u.length) throw bad(); return u[p++]; },
      bytes(/** @type {number} */ n) { if (p + n > u.length) throw bad(); const b = u.slice(p, p + n); p += n; return b; },
      u16() { return r.u8() * 256 + r.u8(); },
      rest() { const b = u.slice(p); p = u.length; return b; },
    };
    return r;
  }
  const hexToBytes = (/** @type {string} */ h) => { const u = new Uint8Array(h.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(h.substr(i * 2, 2), 16); return u; };
  /** kid (26 base32 characters, 130 bits) ↔ 17 bytes. @param {string} kid */
  function kidBytes(kid) {
    if (!/^[a-z2-7]{26}$/.test(String(kid))) throw err("bad_kid", "Not a device fingerprint.");
    const out = new Uint8Array(17); let bits = 0, val = 0, o = 0;
    for (const ch of kid) { val = (val << 5) | B32.indexOf(ch); bits += 5; while (bits >= 8) { out[o++] = (val >>> (bits - 8)) & 255; bits -= 8; } val &= (1 << bits) - 1; }
    out[o] = (val << (8 - bits)) & 255; // the last 2 bits, left aligned
    return out;
  }
  /** @param {Uint8Array} u */
  function kidText(u) { let out = "", bits = 0, val = 0; for (const b of u) { val = (val << 8) | b; bits += 8; while (bits >= 5 && out.length < 26) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } val &= (1 << bits) - 1; } return out; }
  /** base64url (no padding) of bytes. */
  const b64u = (/** @type {Uint8Array} */ u) => { let s = ""; u.forEach(x => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  /** Bytes of a base64url string (padding optional). */
  const fromB64u = (/** @type {string} */ s) => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(t + "===".slice((t.length + 3) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };

  /* ---------- SDP minimiser ---------- */
  const SETUP = ["actpass", "active", "passive"], TYPES = ["host", "srflx", "prflx", "relay"], TYPE_PREF = [126, 100, 110, 0];
  const UUID_RE = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;
  /** @param {string} ip */
  function ipv6Bytes(ip) {
    const [head, tail] = ip.includes("::") ? ip.split("::") : [ip, null];
    const h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
    const groups = tail === null ? h : h.concat(new Array(8 - h.length - t.length).fill("0"), t);
    if (groups.length !== 8 || !groups.every(g => /^[0-9a-f]{1,4}$/i.test(g))) return null;
    const u = new Uint8Array(16); groups.forEach((g, i) => { const n = parseInt(g, 16); u[i * 2] = n >> 8; u[i * 2 + 1] = n & 255; }); return u;
  }
  /** @param {Uint8Array} u */
  const ipv6Text = u => { const g = []; for (let i = 0; i < 16; i += 2) g.push(((u[i] << 8) | u[i + 1]).toString(16)); return g.join(":"); };
  /** The parts of an SDP a data channel needs → bytes. @param {string} sdp */
  function minimise(sdp) {
    const lines = String(sdp).split(/\r?\n/);
    const val = (/** @type {string} */ k) => { const l = lines.find(x => x.startsWith("a=" + k + ":")); return l ? l.slice(k.length + 3).trim() : null; };
    const ufrag = val("ice-ufrag"), pwd = val("ice-pwd"), fp = val("fingerprint"), setup = val("setup");
    if (!ufrag || !pwd || !fp || !/^[A-Za-z0-9+/]{4,32}$/.test(ufrag) || !/^[A-Za-z0-9+/]{22,64}$/.test(pwd)) throw err("bad_sdp", "The connection details are incomplete.");
    const fm = /^sha-256 ((?:[0-9A-F]{2}:){31}[0-9A-F]{2})$/i.exec(fp); if (!fm) throw err("bad_sdp", "The connection has no SHA-256 certificate fingerprint.");
    const si = SETUP.indexOf(setup || "actpass"); if (si < 0) throw err("bad_sdp", "Unknown DTLS role.");
    /** @type {Uint8Array[]} */ const cands = [];
    for (const l of lines) {
      if (cands.length >= MAX_CANDS) break;
      const m = /^a=candidate:\S+ 1 (udp|tcp) \d+ (\S+) (\d+) typ (host|srflx|prflx|relay)(.*)$/i.exec(l.trim()); if (!m) continue;
      const tcp = m[1].toLowerCase() === "tcp"; if (tcp && !/tcptype passive/.test(m[5])) continue; // only passive TCP can be dialled
      const addr = m[2], port = Number(m[3]), type = TYPES.indexOf(m[4].toLowerCase()); if (!(port > 0 && port < 65536)) continue;
      let kind, ab;
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(addr)) { kind = 0; ab = Uint8Array.from(addr.split(".").map(Number)); if (ab.some(x => x > 255)) continue; }
      else if (addr.includes(":")) { kind = 1; const b = ipv6Bytes(addr); if (!b) continue; ab = b; }
      else if (UUID_RE.test(addr)) { kind = 2; ab = hexToBytes(addr.slice(0, 36).replace(/-/g, "").toLowerCase()); }
      else if (/^[A-Za-z0-9.-]{1,63}$/.test(addr)) { kind = 3; ab = cat(new Uint8Array([addr.length]), ascii(addr)); }
      else continue;
      cands.push(cat(new Uint8Array([kind | (tcp ? 4 : 0) | (type << 3)]), ab, new Uint8Array([port >> 8, port & 255])));
    }
    const u = ascii(ufrag), p = ascii(pwd);
    return cat(new Uint8Array([SDP_V, si, u.length]), u, new Uint8Array([p.length]), p, hexToBytes(fm[1].replace(/:/g, "")), new Uint8Array([cands.length]), ...cands);
  }
  /** Bytes → {setup, ufrag, pwd, fp, cands: [{proto, addr, port, type}]}. @param {Uint8Array} bytes */
  function parseMin(bytes) {
    const r = reader(bytes);
    if (r.u8() !== SDP_V) throw err("bad_code", "This pairing code is from a newer Trellis.");
    const si = r.u8(); if (si > 2) throw bad();
    const ul = r.u8(); if (ul < 4 || ul > 32) throw bad(); const ufrag = unascii(r.bytes(ul));
    const pl = r.u8(); if (pl < 22 || pl > 64) throw bad(); const pwd = unascii(r.bytes(pl));
    if (!/^[A-Za-z0-9+/]+$/.test(ufrag + pwd)) throw bad();
    const fp = r.bytes(32); const n = r.u8(); if (n > MAX_CANDS) throw bad();
    const cands = [];
    for (let i = 0; i < n; i++) {
      const f = r.u8(); const kind = f & 3, tcp = !!(f & 4), type = (f >> 3) & 3; if (f >> 5) throw bad();
      let addr;
      if (kind === 0) addr = Array.from(r.bytes(4)).join(".");
      else if (kind === 1) addr = ipv6Text(r.bytes(16));
      else if (kind === 2) { const h = bytesToHex(r.bytes(16)); addr = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`; }
      else { const l = r.u8(); if (!l || l > 63) throw bad(); addr = unascii(r.bytes(l)); if (!/^[A-Za-z0-9.-]+$/.test(addr)) throw bad(); }
      const port = r.u16(); if (!port) throw bad();
      cands.push({ tcp, addr, port, type: TYPES[type] });
    }
    return { setup: SETUP[si], ufrag, pwd, fp: Array.from(fp, x => x.toString(16).padStart(2, "0").toUpperCase()).join(":"), cands, rest: r.left };
  }
  /** Bytes → a minimal SDP for a data-channel connection. @param {Uint8Array} bytes */
  function expand(bytes) {
    const m = parseMin(bytes); if (m.rest) throw bad();
    const r2 = crypto.getRandomValues(new Uint32Array(2)), rnd = String(1e15 + (r2[0] % 1048576) * 4294967296 + r2[1]); // the SDP session id, 16 digits
    const L = ["v=0", "o=- " + rnd + " 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0", "a=msid-semantic: WMS", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
      "a=ice-ufrag:" + m.ufrag, "a=ice-pwd:" + m.pwd, "a=ice-options:trickle", "a=fingerprint:sha-256 " + m.fp, "a=setup:" + m.setup, "a=mid:0", "a=sctp-port:5000", "a=max-message-size:262144"];
    m.cands.forEach((c, i) => {
      const prio = TYPE_PREF[TYPES.indexOf(c.type)] * 16777216 + (65535 - i) * 256 + 255;
      L.push(`a=candidate:${i + 1} 1 ${c.tcp ? "tcp" : "udp"} ${prio} ${c.addr} ${c.port} typ ${c.type}${c.type !== "host" ? " raddr 0.0.0.0 rport 0" : ""}${c.tcp ? " tcptype passive" : ""}`);
    });
    L.push("a=end-of-candidates");
    return L.join("\r\n") + "\r\n";
  }

  /* ---------- the pairing text ---------- */
  /** @param {{kind: number, gid?: string, psk?: Uint8Array, genesis?: string, kid?: string, sdp?: Uint8Array}} o */
  function encodeText(o) {
    /** @type {Uint8Array[]} */ const parts = [new Uint8Array([V, o.kind])];
    const gid = () => { const g = fromB64u(String(o.gid)); if (g.length !== 16) throw err("bad_group", "Not a group id."); return g; };
    if (o.kind === KINDS.pairOffer || o.kind === KINDS.lanPair) {
      if (!(o.psk instanceof Uint8Array) || o.psk.length !== 16 || !/^[0-9a-f]{64}$/.test(String(o.genesis))) throw err("bad_group", "The pairing details are incomplete.");
      parts.push(gid(), o.psk, hexToBytes(String(o.genesis)), kidBytes(String(o.kid)));
    } else if (o.kind === KINDS.syncOffer) parts.push(gid(), kidBytes(String(o.kid)));
    else if (o.kind !== KINDS.pairAnswer && o.kind !== KINDS.syncAnswer) throw err("bad_kind", "Unknown pairing code kind.");
    if (o.kind !== KINDS.lanPair) parts.push(o.sdp instanceof Uint8Array ? o.sdp : new Uint8Array(0));
    return PREFIX + base45.encode(cat(...parts));
  }
  /** @param {string} text */
  function decodeText(text) {
    const t = String(text || "").replace(/[\r\n\t]+/g, "").trimStart(); // base45 has a space in its alphabet: only line breaks and leading spaces go
    if (t.length > MAX_TEXT) throw err("too_large", "That pairing code is too long.");
    if (t.slice(0, PREFIX.length).toUpperCase() !== PREFIX) throw bad();
    let u; try { u = base45.decode(t.slice(PREFIX.length).toUpperCase()); } catch (e) { throw bad(); }
    const r = reader(u);
    if (r.u8() !== V) throw err("bad_code", "This pairing code is from a newer Trellis.");
    const kind = r.u8(); /** @type {any} */ const out = { kind };
    if (kind === KINDS.pairOffer || kind === KINDS.lanPair) { out.gid = b64u(r.bytes(16)); out.psk = r.bytes(16); out.genesis = bytesToHex(r.bytes(32)); out.kid = kidText(r.bytes(17)); }
    else if (kind === KINDS.syncOffer) { out.gid = b64u(r.bytes(16)); out.kid = kidText(r.bytes(17)); }
    else if (kind !== KINDS.pairAnswer && kind !== KINDS.syncAnswer) throw bad();
    if (kind === KINDS.lanPair) { if (r.left) throw bad(); out.sdp = null; return out; }
    out.sdp = r.rest(); parseMin(out.sdp); // checked here: a bad code fails before anything is set up
    return out;
  }

  /* ---------- the WebRTC transport (browser only) ---------- */
  const HIGH = 1048576, LOW = 262144;
  /** A link end over an open-or-opening data channel (binary frames, backpressure by bufferedAmount). @param {any} dc */
  function link(dc) {
    dc.binaryType = "arraybuffer"; dc.bufferedAmountLowThreshold = LOW;
    /** @type {Uint8Array[]} */ const q = []; let closed = false;
    /** @type {Uint8Array[]} */ const inbox = []; /** @type {any} */ let handler = null; // frames that arrive before a session takes the link wait (at most 256)
    const flush = () => { while (q.length && dc.readyState === "open" && dc.bufferedAmount < HIGH) { const b = /** @type {Uint8Array} */ (q.shift()); try { dc.send(b); } catch (e) { end.close(); return; } } };
    /** @type {any} */ const end = {
      onclose: null,
      get onmessage() { return handler; },
      set onmessage(/** @type {any} */ f) { handler = f; while (handler && inbox.length && !closed) handler(/** @type {Uint8Array} */ (inbox.shift())); },
      get closed() { return closed; },
      send(/** @type {Uint8Array} */ bytes) { if (closed) return false; q.push(bytes); flush(); return true; },
      close() { if (closed) return; closed = true; q.length = 0; try { dc.close(); } catch (e) { /* closed */ } if (end.onclose) { try { end.onclose(); } catch (e) { /* ignore */ } } },
    };
    end.ready = new Promise(res => { if (dc.readyState === "open") res(end); dc.onopen = () => { flush(); res(end); }; });
    dc.onbufferedamountlow = flush;
    dc.onmessage = (/** @type {any} */ ev) => { if (closed) return; const u = ev.data instanceof ArrayBuffer ? IN.accept("p2p.rtc", ev.data, FRAME_IN) : undefined; if (!u) { end.close(); return; } if (handler) handler(u); else if (inbox.length < 256) inbox.push(u); else end.close(); };
    dc.onclose = () => { if (!closed) end.close(); };
    return end;
  }
  /** Wait until ICE gathering completes (or timeoutMs: whatever candidates there are by then). @param {any} pc @param {number} ms */
  const gathered = (pc, ms) => new Promise(res => {
    if (pc.iceGatheringState === "complete") return res(null);
    const t = setTimeout(res, ms); pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(null); } });
  });
  /** @param {any} o */
  function newPc(o) {
    const G = /** @type {any} */ (globalThis);
    if (!G.RTCPeerConnection) throw err("no_webrtc", "This browser or app can't make direct connections (WebRTC is unavailable).");
    const servers = (Array.isArray(o.iceServers) ? o.iceServers : []).filter((/** @type {any} */ s) => s && typeof s.urls === "string" && /^(stun|turns?):[^\s]{1,200}$/.test(s.urls)).slice(0, 4);
    const pc = new G.RTCPeerConnection({ iceServers: servers, iceTransportPolicy: "all" });
    /** @type {Map<number, any>} */ const chans = new Map();
    const channel = (/** @type {number} */ id) => { if (!chans.has(id)) chans.set(id, link(pc.createDataChannel("trellis-" + id, { negotiated: true, id, ordered: true }))); return chans.get(id); };
    channel(0); channel(1); // both streams exist from the start, on both sides (negotiated: no renegotiation later)
    const close = () => { chans.forEach(c => c.close()); try { pc.close(); } catch (e) { /* closed */ } };
    return { pc, channel, close };
  }
  /** The offering side: → {sdpBytes, accept(answerBytes), channel(id), close(), pc}. @param {{iceServers?: any[], timeoutMs?: number}} [o] */
  async function offer(o = {}) {
    const x = newPc(o);
    await x.pc.setLocalDescription(await x.pc.createOffer());
    await gathered(x.pc, o.timeoutMs || 4000);
    const sdpBytes = minimise(x.pc.localDescription.sdp);
    let accepted = false;
    return Object.assign(x, { sdpBytes, async accept(/** @type {Uint8Array} */ ans) { if (accepted) throw err("used", "This offer was answered already."); accepted = true; await x.pc.setRemoteDescription({ type: "answer", sdp: expand(ans) }); } });
  }
  /** The answering side. @param {Uint8Array} offerBytes @param {{iceServers?: any[], timeoutMs?: number}} [o] */
  async function answer(offerBytes, o = {}) {
    const x = newPc(o);
    await x.pc.setRemoteDescription({ type: "offer", sdp: expand(offerBytes) });
    await x.pc.setLocalDescription(await x.pc.createAnswer());
    await gathered(x.pc, o.timeoutMs || 4000);
    return Object.assign(x, { sdpBytes: minimise(x.pc.localDescription.sdp) });
  }
  /** Resolves with channel id's link end once its data channel is open (rejects when the connection fails, or after ms). @param {any} pcx @param {number} id @param {number} [ms] */
  function opened(pcx, id, ms = 30000) {
    const end = pcx.channel(id);
    return new Promise((res, rej) => {
      let done = false; /** @type {any} */ let t = null;
      const fin = (/** @type {any} */ f) => (/** @type {any} */ x) => { if (!done) { done = true; clearInterval(t); f(x); } };
      const ok = fin(res), no = fin(rej);
      end.ready.then(ok);
      const t0 = Date.now();
      t = setInterval(() => { const st = pcx.pc.connectionState; if (st === "failed" || st === "closed" || end.closed) no(err("rtc_failed", "The direct connection could not be made.")); else if (Date.now() - t0 > ms) no(err("rtc_timeout", "The other device did not connect in time.")); }, 200);
    });
  }

  return { base45, minimise, expand, parseMin, encodeText, decodeText, kidBytes, kidText, offer, answer, opened, link, KINDS, PREFIX, MAX_TEXT, b64u, fromB64u };
})();
if (typeof module === "object" && module) module.exports = TrellisPeerRtc;
