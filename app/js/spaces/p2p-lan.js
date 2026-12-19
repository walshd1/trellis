/* Trellis direct sync on the local network (docs/P2P-MULTIUSER-PLAN.md 1.2 and steps P7a / P7b; CONTRACT.md "Peer sync").
 * A classic script loaded on demand by js/spaces/p2p.js with js/spaces/p2p-app.js (never at start-up), and a CommonJS module
 * (app/test/p2p-lan.test.js). It does nothing until the person turns on "Local network (apps only)" in the direct-sync
 * screen (device meta p2p.lan, off by default) or pairs a device on this network, and only in an app that has the native
 * commands: the desktop app (desktop/src-tauri/src/p2p_lan.rs) or, once step P7b is built, a mobile app whose Capacitor
 * plugin "TrellisP2P" answers the same shapes. A plain browser has no such transport (WebRTC is its local path).
 *
 * The native side only discovers services (mDNS "_trellis-p2p._tcp") and moves opaque bytes over TCP; everything else is
 * here and in lib/peer-proto.js / js/spaces/peer-sync.js, unchanged from WebRTC: the frames, the handshake, the sealed
 * session, pairing, the roster checks, revocation. Being found on the network is not authentication.
 *   - Keys from the current group key (red team P2P-12: not from the group id, which every pairing and sync code shows in
 *     plain text): per epoch e this device holds, HKDF-SHA256(ikm = K_g of e, salt "trellis lan keys v1\n" + gid, info
 *     "bind\n" + e) → the binding secret a LAN session mixes into its handshake keys (lib/peer-proto.js bind), info "tag\n" + e
 *     → the key of the advertised tag. A stranger, or anyone who saw a code, completes no handshake (the identity boxes
 *     don't open without the binding secret), so it learns no device id or key from either side; a removed device gets no
 *     key for the epoch its removal rotated to, so it can neither recognise nor reach the devices that moved on.
 *   - Advertisement: instance and host name "trellis-<6 random base32>" (new at every start), TXT t = the first 10 bytes
 *     (hex) of HMAC-SHA256(tag key of the newest epoch held, "trellis-lan-tag-v1\n" + day + "\n" + instance + "\n" + kid),
 *     recomputed each UTC day and at each rotation. Devices of the group try every active roster kid, today and yesterday,
 *     under each of the 4 newest epochs they hold, to tell which device a service is and under which epoch; anyone else
 *     sees a random value that changes with every start, day and rotation.
 *   - Epochs: a session uses the binding secret of the responder's newest epoch (the dialler takes the epoch from the tag
 *     it matched; the responder always uses its newest). A device that missed a rotation still advertises the older epoch;
 *     a device that holds it recognises it and dials it at once, whatever the kid order, and the session brings it the
 *     rotation (one handshake can't try several secrets, so the epoch choice is the dialler's, from the tag).
 *   - Who dials: the device whose kid sorts first, at once; the other one too once a found device has stayed unconnected
 *     for 20 s (a firewall on one side then still lets the other connect); each found device at most every 15 s; "Connect"
 *     dials at once. The dialling side runs the session as initiator.
 *   - Inbound connections: the first frame must be a handshake HS1. "known" → a sync session (responder, bound); "psk" →
 *     the pairing of the code this device showed (pairOffer, at most one at a time, 10 minutes); anything else is closed.
 *     A session whose handshake has not finished 10 s after the connection is closed (a silent or slow stranger holds no slot).
 *   - Pairing on this network: the admin's device shows a code (js/spaces/peer-rtc.js kind 5: gid, pairing secret, genesis, its
 *     kid; no network details) and, while it is shown, advertises TXT p = HMAC(pairing secret, "trellis-lan-pair-v1\n" +
 *     instance)[0..10]; the new device pastes the code, finds that advertisement, connects and runs the existing pairing
 *     exchange in "psk" mode (js/spaces/p2p-app.js pairOn / joinOn: both screens show the fingerprints for the person to
 *     confirm), then dials again for a sync session.
 *   - Off: the switch (p2p.lan) or the Labs switch (p2p.on) off stops everything, as does every page load of the desktop
 *     window (the native side resets itself: P2P-09).
 *
 *   TrellisP2PLan.native(globalThis?) → {kind, call(cmd, args), listen(fn)} or null
 *   TrellisP2PLan.keys(raw, gid, epoch) → {bind: Uint8Array(32), tag: Uint8Array(32)};  tagOf(tagKey, day, inst, kid) → 20 hex;
 *   pairTag(psk, inst) → 20 hex
 *   TrellisP2PLan.link(nat, conn) → a link end {send(bytes) → bool, close(), onmessage, onclose, closed, whenClosed(fn), hold(frame), pump()}
 *   TrellisP2PLan.transport(nat) → {start(tagsFor(inst) → {tag, ptag}), retag({tag, ptag}), stop(), discover(), dial(handle) → link, tick(), on, inst, links}
 *   TrellisP2PLan.firstMode(frame) → "known" | "psk" | "sas" | null
 *   TrellisP2PLan.attach(app, x) → {available, kind, status(), set(on), list(), connect(handle), pairOffer() → text, join(decoded), tick(), stop(), test}
 *   x: {group() → {gid, roster, raws: Map(epoch → K_g bytes)}, identity(), conf(), save(patch), emit(), peers() → Set of connected kids, startOn(end, role, {bind}) → conn,
 *       pairOn(end, psk, {hsMs}) → Promise (admin side), joinOn(end, decoded, {hsMs}) → Promise (new device), requireAdmin()} */
"use strict";
const TrellisP2PLan = (() => {
  const P = (typeof TrellisPeerProto === "object" && TrellisPeerProto) || require("../../lib/peer-proto.js");
  const IN = (typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js"); // the inbound boundary (lib/inbound.js)
  const te = new TextEncoder();
  const LIM = { HS_MS: 10000, QUEUE: 64 * 1048576, SEND_MAX: 196608, INBOX: 64, TICK_MS: 4000, OTHER_MS: 20000, POLL_MS: 500, IDLE_MS: 3000, RETRY_MS: 15000, PAIR_MS: 600000, FIND_MS: 30000, BUSY_MS: 25 };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  const DAY = 86400000;
  const MOBILE = { p2p_lan_start: "start", p2p_lan_stop: "stop", p2p_discover: "discover", p2p_connect: "connect", p2p_accept: "accept", p2p_send: "send", p2p_recv: "recv", p2p_close: "close" };
  // dup-ok: Node-required (test/p2p-lan.test.js), loads without core.js
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ERR = (code, message) => ({ code, message });
  const isFn = f => f instanceof Function;
  const T = (k, fb, v) => { try { return LX("p2p." + k, fb, v); } catch (e) { return fb; } }; // LX: the shared script scope (none in Node)
  const wc = () => globalThis.crypto;
  const hex = u => Array.from(u, x => x.toString(16).padStart(2, "0")).join("");
  const rand = n => wc().getRandomValues(new Uint8Array(n));
  const randInst = () => Array.from(rand(6), x => B32[x & 31]).join("");
  const isStr = (s, re) => typeof s === "string" && re.test(s);

  /** The native commands of this app, or null (a browser, or an app without them). */
  function native(G = globalThis) {
    const tc = G && G.__TAURI__ && G.__TAURI__.core;
    if (tc && isFn(tc.invoke)) {
      return { kind: "desktop", call: (cmd, args) => tc.invoke(cmd, args || {}),
        listen: fn => { try { const ev = G.__TAURI__.event; return ev && isFn(ev.listen) ? ev.listen("p2p-lan", () => fn()) : null; } catch (e) { return null; } } };
    }
    const cap = G && G.Capacitor; const pl = cap && cap.Plugins && cap.Plugins.TrellisP2P; // step P7b (not built yet)
    if (pl && isFn(pl.start) && (!isFn(cap.isPluginAvailable) || cap.isPluginAvailable("TrellisP2P"))) {
      return { kind: "mobile", call: (cmd, args) => (MOBILE[cmd] && isFn(pl[MOBILE[cmd]]) ? pl[MOBILE[cmd]](args || {}) : Promise.reject(ERR("no_command", cmd))),
        listen: fn => { try { return isFn(pl.addListener) ? pl.addListener("lan", () => fn()) : null; } catch (e) { return null; } } };
    }
    return null;
  }

  /* ---------- keys and tags ---------- */
  /** The local-network keys of one epoch: from that epoch's group key (P2P-12), bound to the group id and the epoch. */
  async function keys(raw, gid, epoch) {
    if (!(raw instanceof Uint8Array) || raw.length < 16) throw ERR("bad_group", "No group key.");
    const k = await wc().subtle.importKey("raw", raw, "HKDF", false, ["deriveBits"]);
    const d = async info => new Uint8Array(await wc().subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: te.encode("trellis lan keys v1\n" + gid), info: te.encode(info + "\n" + epoch) }, k, 256));
    return { bind: await d("bind"), tag: await d("tag"), epoch };
  }
  const hmacKeys = new WeakMap();
  /** The local-network announcement tag for one day, instance and device kid: HMAC-SHA256 under the epoch's tag key
   * (cached per key), first 10 bytes as hex. */
  async function tagOf(tagKey, day, inst, kid) {
    let k = hmacKeys.get(tagKey); if (!k) { k = await wc().subtle.importKey("raw", tagKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); hmacKeys.set(tagKey, k); }
    const mac = new Uint8Array(await wc().subtle.sign("HMAC", k, te.encode("trellis-lan-tag-v1\n" + day + "\n" + inst + "\n" + kid)));
    return hex(mac.subarray(0, 10));
  }
  /** The pairing tag a device showing a local-network pairing code advertises (only the code's holder can compute it). */
  async function pairTag(psk, inst) {
    const k = await wc().subtle.importKey("raw", psk, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(new Uint8Array(await wc().subtle.sign("HMAC", k, te.encode("trellis-lan-pair-v1\n" + inst))).subarray(0, 10));
  }
  const dayOf = ms => Math.floor(ms / DAY);
  /** The mode of a connection's first frame (a handshake HS1), or null for anything else. */
  function firstMode(f) {
    try { const u = P.unframe(f); if (u.kind !== P.KIND_HS) return null; const m = P.parseJson(u.body, P.LIMITS.MAX_HS); return m.t === "HS1" && P.MODES.includes(m.mode) ? m.mode : null; } catch (e) { return null; }
  }

  /* ---------- a link end over one native connection ---------- */
  // the native shell's p2p_recv answer (inbound boundary): base64 text within the queue cap, and whether the socket closed;
  // the deframer and lib/peer-proto.js (frame lengths, handshake, message SHAPES) check the bytes after it
  const RECV = { type: "object", extra: "drop", keys: { data: { type: "text", max: 8 * 1048576, pattern: /^[A-Za-z0-9+/=_-]*$/, optional: true, nullable: true }, closed: { type: "boolean", optional: true } } };
  /** The link end over native connection conn (send, onmessage, whenClosed, hold, close): what p2p_recv answers passes RECV,
   *  then the deframer, before onmessage sees a frame. */
  function link(nat, conn) {
    const df = P.deframer(); const q = []; let qBytes = 0, closed = false, flushing = false, pumping = false, handler = null; const inbox = [], closers = [];
    const deliver = f => { if (closed) return; if (handler) handler(f); else if (inbox.length < LIM.INBOX) inbox.push(f); else end.close(); };
    async function flush() {
      if (flushing) return; flushing = true;
      try {
        while (q.length && !closed) {
          let n = 0, k = 0; while (k < q.length && (k === 0 || n + q[k].length <= LIM.SEND_MAX)) { n += q[k].length; k++; }
          const out = new Uint8Array(n); let o = 0; for (let i = 0; i < k; i++) { out.set(q[i], o); o += q[i].length; }
          try { await nat.call("p2p_send", { conn, data: P.toB64(out) }); }
          catch (e) { if (/busy/.test(String((e && e.message) || e))) { await sleep(LIM.BUSY_MS); continue; } end.close(); return; }
          q.splice(0, k); qBytes -= n;
        }
      } finally { flushing = false; }
    }
    const end = {
      onclose: null,
      get onmessage() { return handler; },
      set onmessage(f) { handler = f; while (handler && inbox.length && !closed) handler(inbox.shift()); },
      get closed() { return closed; },
      get conn() { return conn; },
      send(bytes) { if (closed) return false; if (qBytes + bytes.length > LIM.QUEUE) { end.close(); return false; } q.push(bytes); qBytes += bytes.length; flush(); return true; },
      /** fn() runs once the link closes (the session's own onclose may be replaced; these stay). */
      whenClosed(fn) { if (closed) fn(); else closers.push(fn); },
      /** Put a frame back in front (the first frame, once its mode chose who takes the link); the handler is cleared. */
      hold(f) { handler = null; inbox.unshift(f); },
      /** Read what arrived (until nothing is left); frames go to the handler. */
      async pump() {
        if (pumping || closed) return; pumping = true;
        try {
          for (let i = 0; i < 64 && !closed; i++) {
            let r; try { r = await nat.call("p2p_recv", { conn }); } catch (e) { end.close(); return; }
            r = IN.accept("p2p.lan", r || {}, RECV); if (!r) { end.close(); return; } // inbound boundary (lib/inbound.js): {data: base64, closed}
            const data = r.data || "";
            if (data) { let frames; try { frames = df.push(P.fromB64(data)); } catch (e) { end.close(); return; } frames.forEach(deliver); } // a malformed length or base64: the link ends
            if (r && r.closed) { end.close(); return; }
            if (!data) return;
          }
        } finally { pumping = false; }
      },
      close() {
        if (closed) return; closed = true; q.length = 0; qBytes = 0; inbox.length = 0;
        Promise.resolve().then(() => nat.call("p2p_close", { conn })).catch(() => {});
        closers.splice(0).forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
        if (end.onclose) { try { end.onclose(); } catch (e) { /* ignore */ } }
      },
    };
    return end;
  }

  /* ---------- the transport: listener, discovery, connections ---------- */
  function transport(nat, o = {}) {
    const links = new Map(); let on = false, inst = "", unlisten = null, timer = null, ticking = false;
    const t = {
      onIncoming: null, onChange: null,
      get on() { return on; }, get inst() { return inst; }, links,
      /** Listen and advertise; tagsFor(inst) → {tag, ptag?} to advertise for this start's instance name. */
      async start(tagsFor) {
        // red team P2P-06: a page that starts afresh (a reload) first drops what an earlier page left in the native side
        // (connections nobody reads any more would hold their slots for good)
        if (!on) { inst = randInst(); await Promise.resolve(nat.call("p2p_lan_stop")).catch(() => {}); }
        const tg = await tagsFor(inst);
        await nat.call("p2p_lan_start", { inst, tag: tg.tag, ptag: tg.ptag || "" });
        if (!on) { on = true; try { unlisten = nat.listen ? nat.listen(() => t.tick()) : null; } catch (e) { unlisten = null; } schedule(); }
      },
      retag: tg => (on ? nat.call("p2p_lan_start", { inst, tag: tg.tag, ptag: tg.ptag || "" }) : Promise.resolve()),
      async stop() {
        on = false; if (timer) { clearTimeout(timer); timer = null; }
        try { const u = await unlisten; if (isFn(u)) u(); else if (u && isFn(u.remove)) u.remove(); } catch (e) { /* gone */ } unlisten = null;
        links.forEach(l => l.close()); links.clear();
        await Promise.resolve(nat.call("p2p_lan_stop")).catch(() => {});
      },
      async discover() {
        if (!on) return [];
        const r = await nat.call("p2p_discover");
        return (r && Array.isArray(r.peers) ? r.peers : []).filter(p => p && isStr(p.handle, /^[0-9a-f]{16}$/) && isStr(p.inst, /^[a-z2-7]{6}$/) && isStr(p.tag, /^[0-9a-f]{8,64}$/) && (p.ptag === undefined || p.ptag === "" || isStr(p.ptag, /^[0-9a-f]{8,64}$/))).slice(0, 64);
      },
      async dial(handle) {
        if (!on) throw ERR("lan_off", "Local network sync is off.");
        const r = await nat.call("p2p_connect", { handle });
        if (!r || !isStr(r.conn, /^[0-9a-f]{16}$/)) throw ERR("lan_failed", "The connection could not be made.");
        return track(r.conn);
      },
      /** Take new inbound connections and read what arrived on every link. */
      async tick() {
        if (!on || ticking) return; ticking = true;
        try {
          const a = await nat.call("p2p_accept").catch(() => null);
          for (const c of (a && Array.isArray(a.conns) ? a.conns : [])) {
            if (!isStr(c, /^[0-9a-f]{16}$/) || links.has(c)) continue;
            const l = track(c); if (t.onIncoming) t.onIncoming(l); else l.close();
          }
          const before = [...links.values()];
          await Promise.all(before.map(l => l.pump()));
        } finally { ticking = false; }
      },
    };
    function track(conn) { const l = link(nat, conn); links.set(conn, l); l.whenClosed(() => links.delete(conn)); return l; }
    function schedule() {
      if (!on) return;
      if (o.manual) return; // (tests call tick())
      timer = setTimeout(async () => { timer = null; try { await t.tick(); } catch (e) { /* next round */ } schedule(); }, links.size ? LIM.POLL_MS : LIM.IDLE_MS);
    }
    return t;
  }

  /* ---------- the controller the direct-sync app uses ---------- */
  function attach(app, x) {
    const nat = x.nat || native(); // (x.nat: tests, a stub of the native commands)
    const st = { state: "off", found: [], others: 0, error: null, pairing: null, joining: false, refused: {} };
    const tries = new Map(), firstSeen = new Map(), tagCache = new Map(), keyCache = new Map();
    let tp = null, day = -1, adEpoch = -1, adPtag = "", timer = null, busy = false;
    const conf = () => x.conf();
    // P2P-09: both switches must be on (the Labs switch p2p.on, and p2p.lan)
    const on = () => !!nat && conf().on === true && conf().lan === true && !!x.group();
    const refuse = code => { st.refused[code] = (st.refused[code] || 0) + 1; };
    /** The local-network keys of the epochs this device holds, newest first (at most 4). */
    async function epochKeys() {
      const G = x.group(); if (!G || !G.raws || !G.raws.size) return [];
      const eps = [...G.raws.keys()].sort((a, b) => b - a).slice(0, 4); const out = [];
      for (const e of eps) { const ck = G.gid + ":" + e; if (!keyCache.has(ck)) keyCache.set(ck, await keys(G.raws.get(e), G.gid, e)); out.push(keyCache.get(ck)); }
      return out;
    }
    const newest = async () => (await epochKeys())[0] || null;
    /** What to advertise: the tag under the newest epoch held (a device not in a group yet: a random one), and the pairing tag. */
    async function tagsFor(inst) {
      const k = await newest(); const id = await x.identity(); day = dayOf(Date.now()); adEpoch = k ? k.epoch : -1;
      const p = st.pairing && st.pairing.until > Date.now() ? st.pairing : null; adPtag = p ? await pairTag(p.psk, inst) : "";
      return { tag: k ? await tagOf(k.tag, day, inst, id.kid) : hex(rand(10)), ptag: adPtag };
    }
    const retag = async () => { if (tp && tp.on) await tp.retag(await tagsFor(tp.inst)); };
    /** Who a discovered service is: {kid, epoch} of the active roster kid whose tag (today or yesterday, any held epoch) matches, or null. */
    async function whoIs(p, kids) {
      const key = p.inst + ":" + p.tag; if (tagCache.has(key)) return tagCache.get(key);
      let who = null; const d = dayOf(Date.now());
      outer: for (const k of await epochKeys()) for (const kid of kids) for (const dd of [d, d - 1]) if ((await tagOf(k.tag, dd, p.inst, kid)) === p.tag) { who = { kid, epoch: k.epoch, k }; break outer; }
      if (tagCache.size > 512) tagCache.clear(); tagCache.set(key, who); return who;
    }
    async function ensure() {
      if (!nat) throw ERR("lan_unavailable", T("lanUnavailable", "Sync on the local network needs the Trellis desktop app."));
      if (!tp) { tp = transport(nat, { manual: x.manual }); tp.onIncoming = incoming; }
      if (!tp.on) await tp.start(tagsFor);
      return tp;
    }
    /** An inbound connection: its first frame decides who takes it; the handshake has 10 s. */
    function incoming(l) {
      const G = x.group(); let conn = null;
      const timer0 = setTimeout(() => { const open = conn && conn.session && conn.session.state === "open"; if (!open && !l.closed) { refuse("hs_timeout"); if (conn && conn.close) conn.close("timeout"); l.close(); } }, LIM.HS_MS);
      l.whenClosed(() => clearTimeout(timer0));
      l.onmessage = f => {
        const mode = firstMode(f); l.hold(f);
        if (mode === "known" && G) {
          // the responder uses its newest epoch, the one it advertises (the dialler matched that tag)
          newest().then(k => { if (!k || l.closed) { l.close(); return; } conn = x.startOn(l, "R", { bind: k.bind }); }, () => l.close());
          return;
        }
        if (mode === "psk" && st.pairing && st.pairing.until > Date.now() && !st.pairing.busy) {
          const p = st.pairing; p.busy = true; conn = { session: { state: "open" } }; // (the pairing exchange has its own timeouts)
          x.pairOn(l, p.psk, { hsMs: LIM.HS_MS }).then(() => { if (st.pairing === p) { st.pairing = null; retag().catch(() => {}); } x.emit(); }, e => { p.busy = false; st.error = (e && e.code) || "error"; l.close(); x.emit(); });
          return;
        }
        refuse(mode ? "mode_" + mode : "not_hs1"); l.close();
      };
    }
    /** Dial a found device with the binding secret of the epoch its tag was made under (k; default: the newest held). */
    async function dialKid(handle, kid, k) {
      k = k || (await newest()); if (!k) return null;
      tries.set(handle, Date.now());
      const l = await tp.dial(handle);
      const conn = x.startOn(l, "I", { bind: k.bind });
      const t0 = setTimeout(() => { if (!(conn.session && conn.session.state === "open") && !l.closed) { refuse("hs_timeout"); conn.close("timeout"); } }, LIM.HS_MS);
      l.whenClosed(() => clearTimeout(t0));
      return conn;
    }
    /** One round: off when a switch is off, retag at a new day / epoch / pairing state, read connections, list who is on
        the network, dial whom this device should. */
    async function tick() {
      if (busy || !tp || !tp.on) return; busy = true;
      try {
        if (conf().on !== true && !st.joining) { busy = false; await stop(); x.emit(); return; } // P2P-09: the Labs switch went off
        if (st.pairing && st.pairing.until <= Date.now() && !st.pairing.busy) st.pairing = null;
        const k0 = await newest(); const wantPtag = !!(st.pairing && st.pairing.until > Date.now());
        if ((x.group() && (dayOf(Date.now()) !== day || (k0 ? k0.epoch : -1) !== adEpoch)) || wantPtag !== !!adPtag) await retag();
        await tp.tick();
        const G = x.group(); const found = []; let others = 0;
        if (G) {
          const s = await G.roster.build(); const id = await x.identity();
          const kids = [...s.members.values()].filter(m => m.role === "device" && m.status === "active" && m.kid !== id.kid).map(m => m.kid);
          const live = x.peers(); const now = Date.now();
          for (const p of await tp.discover()) {
            const who = await whoIs(p, kids);
            if (!who) { others++; continue; }
            const m = s.member(who.kid); found.push({ handle: p.handle, kid: who.kid, name: (m && m.name) || "", connected: live.has(who.kid), epoch: who.epoch, k: who.k });
          }
          for (const f of found) { if (f.connected) firstSeen.delete(f.kid); else if (!firstSeen.has(f.kid)) firstSeen.set(f.kid, now); }
          if (on()) for (const f of found) {
            if (f.connected || now - (tries.get(f.handle) || 0) <= LIM.RETRY_MS) continue;
            // the lower kid at once; anyone for a device on an older epoch (it can't recognise us); the other side after 20 s
            const mine = id.kid < f.kid || (k0 && f.epoch < k0.epoch) || now - (firstSeen.get(f.kid) || now) >= LIM.OTHER_MS;
            if (mine) dialKid(f.handle, f.kid, f.k).catch(e => { st.error = (e && e.code) || "lan_failed"; });
          }
        } else others = (await tp.discover()).length;
        const pub = found.map(f => ({ handle: f.handle, kid: f.kid, name: f.name, connected: f.connected }));
        const sig = JSON.stringify([pub, others]); const changed = sig !== JSON.stringify([st.found, st.others]);
        st.found = pub; st.others = others; st.state = "on"; if (changed) x.emit();
      } catch (e) { st.error = (e && e.code) || String((e && e.message) || e).slice(0, 80); }
      finally { busy = false; }
    }
    function schedule() { if (timer || x.manual) return; const run = async () => { timer = null; if (!tp || !tp.on) return; await tick(); timer = setTimeout(run, LIM.TICK_MS); }; timer = setTimeout(run, 50); }
    async function start() { await ensure(); st.state = "on"; schedule(); }
    async function stop() { if (timer) { clearTimeout(timer); timer = null; } st.pairing = null; st.found = []; st.state = "off"; firstSeen.clear(); adPtag = ""; if (tp) await tp.stop(); }
    const ctl = {
      available: !!nat, kind: nat ? nat.kind : null,
      status: () => ({ on: on(), state: st.state, found: st.found.slice(), others: st.others, error: st.error, pairing: !!(st.pairing && st.pairing.until > Date.now()), joining: st.joining, refused: Object.assign({}, st.refused) }),
      /** The "Local network" switch (device meta p2p.lan). */
      async set(v) { x.save({ lan: !!v }); if (v && on()) await start(); else await stop(); x.emit(); },
      list: () => st.found.slice(),
      /** Connect to a device of the group found on the network (either side may; the session decides nothing by who dialled). */
      async connect(handle) {
        await ensure(); const f = st.found.find(d => d.handle === handle); if (!f) throw ERR("lan_gone", T("lanGone", "That device is no longer on this network."));
        const p = (await tp.discover()).find(d => d.handle === handle); const s = await x.group().roster.build(); const id = await x.identity();
        const who = p ? await whoIs(p, [...s.members.values()].filter(m => m.status === "active" && m.kid !== id.kid).map(m => m.kid)) : null;
        return dialKid(handle, f.kid, who && who.k);
      },
      /** The admin's device: a pairing code for a new device on this network (needs the admin key). */
      async pairOffer() {
        const G = x.group(); if (!G) throw ERR("no_group", "No group.");
        await x.requireAdmin(); const id = await x.identity();
        if (conf().lan !== true) x.save({ lan: true });
        await start();
        const psk = rand(16); st.pairing = { psk, until: Date.now() + LIM.PAIR_MS, busy: false };
        await retag(); // advertise the pairing tag while the code is shown
        const RTC = typeof TrellisPeerRtc === "object" ? TrellisPeerRtc : require("./peer-rtc.js");
        return RTC.encodeText({ kind: RTC.KINDS.lanPair, gid: G.gid, psk, genesis: conf().genesis, kid: id.kid });
      },
      /** The new device: find the device that showed the code (its pairing tag), pair, then connect for sync. */
      async join(d) {
        if (x.group()) throw ERR("in_group", "This device is already in a group.");
        await ensure(); st.joining = true; x.emit();
        try {
          const t0 = Date.now(); let hit = null;
          while (!hit && Date.now() - t0 < LIM.FIND_MS) {
            for (const p of await tp.discover()) if (p.ptag && (await pairTag(d.psk, p.inst)) === p.ptag) { hit = p; break; }
            if (!hit) { await tp.tick(); await sleep(x.manual ? 5 : 500); }
          }
          if (!hit) throw ERR("lan_not_found", T("lanNotFound", "The device that showed the code was not found on this network."));
          const l = await tp.dial(hit.handle);
          await x.joinOn(l, d, { hsMs: LIM.HS_MS });
          x.save({ lan: true }); keyCache.clear(); tagCache.clear(); await retag();
          await sleep(x.manual ? 5 : 200); await dialKid(hit.handle, d.kid);
          schedule();
        } catch (e) { if (!x.group()) await stop(); throw e; } // (not paired: nothing keeps listening)
        finally { st.joining = false; x.emit(); }
      },
      tick, stop, start,
      test: { st, transport: () => tp, LIM },
    };
    ctl.resume = () => { if (on()) start().catch(e => { st.error = (e && e.code) || "error"; x.emit(); }); else if (tp && tp.on && !st.joining) stop().catch(() => {}); };
    return ctl;
  }

  return { native, keys, tagOf, pairTag, dayOf, firstMode, link, transport, attach, LIM, MOBILE };
})();
if (typeof module === "object" && module) module.exports = TrellisP2PLan;
