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
 *   - Keys from the group id (gid: 128 random bits only paired devices hold): HKDF-SHA256(gid, salt "trellis lan keys v1"),
 *     info "bind" → the binding secret every LAN session mixes into its handshake keys (lib/peer-proto.js bind), info "tag"
 *     → the key of the advertised tag. A stranger on the network can complete no handshake (the identity boxes don't open
 *     without the binding secret), so it learns no device id or key from either side.
 *   - Advertisement: instance and host name "trellis-<6 random base32>" (new at every start), TXT t = the first 10 bytes
 *     (hex) of HMAC-SHA256(tag key, "trellis-lan-tag-v1\n" + day + "\n" + instance + "\n" + kid), recomputed each UTC day.
 *     Devices of the group try every active roster kid (today and yesterday) to tell which device a service is; anyone
 *     else sees a random value that changes with every start and every day. A copied tag replayed from another address
 *     gets nowhere: the handshake still needs the binding secret and then the keys pinned in the roster.
 *   - Who dials: the device whose kid sorts first, every 4 s while a device of the group is found and not connected (one
 *     attempt per device each 15 s); "Connect" on the list dials at once. The dialling side runs the session as initiator.
 *   - Inbound connections: the first frame must be a handshake HS1. "known" → a sync session (responder, bound); "psk" →
 *     the pairing of the code this device showed (pairOffer, at most one at a time, 10 minutes); anything else is closed.
 *     A session whose handshake has not finished 10 s after the connection is closed (a silent or slow stranger holds no slot).
 *   - Pairing on this network: the admin's device shows a code (lib/peer-rtc.js kind 5: gid, pairing secret, genesis, its
 *     kid; no network details); the new device pastes it, finds the advertisement whose tag matches the admin device's kid,
 *     connects and runs the existing pairing exchange in "psk" mode (js/spaces/p2p-app.js pairOn / joinOn: both screens show
 *     the fingerprints for the person to confirm), then dials again for a sync session.
 *
 *   TrellisP2PLan.native(globalThis?) → {kind, call(cmd, args), listen(fn)} or null
 *   TrellisP2PLan.keys(gid) → {bind: Uint8Array(32), tag: Uint8Array(32)};  tagOf(tagKey, day, inst, kid) → 20 hex
 *   TrellisP2PLan.link(nat, conn) → a link end {send(bytes) → bool, close(), onmessage, onclose, closed, whenClosed(fn), hold(frame), pump()}
 *   TrellisP2PLan.transport(nat) → {start(tagFor(inst)), retag(tag), stop(), discover(), dial(handle) → link, tick(), on, inst, links}
 *   TrellisP2PLan.firstMode(frame) → "known" | "psk" | "sas" | null
 *   TrellisP2PLan.attach(app, x) → {available, kind, status(), set(on), list(), connect(handle), pairOffer() → text, join(decoded), tick(), stop(), test}
 *   x: {group(), identity(), conf(), save(patch), emit(), peers() → Set of connected kids, startOn(end, role, {bind}) → conn,
 *       pairOn(end, psk, {hsMs}) → Promise (admin side), joinOn(end, decoded, {hsMs}) → Promise (new device), requireAdmin()} */
"use strict";
const TrellisP2PLan = (() => {
  const P = (typeof TrellisPeerProto === "object" && TrellisPeerProto) || require("../../lib/peer-proto.js");
  const te = new TextEncoder();
  const LIM = { HS_MS: 10000, QUEUE: 64 * 1048576, SEND_MAX: 196608, INBOX: 64, TICK_MS: 4000, POLL_MS: 500, IDLE_MS: 3000, RETRY_MS: 15000, PAIR_MS: 600000, FIND_MS: 30000, BUSY_MS: 25 };
  const B32 = "abcdefghijklmnopqrstuvwxyz234567";
  const DAY = 86400000;
  const MOBILE = { p2p_lan_start: "start", p2p_lan_stop: "stop", p2p_discover: "discover", p2p_connect: "connect", p2p_accept: "accept", p2p_send: "send", p2p_recv: "recv", p2p_close: "close" };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ERR = (code, message) => ({ code, message });
  const isFn = f => f instanceof Function;
  const T = (k, fb, v) => { const lx = globalThis.LX; return isFn(lx) ? lx("p2p." + k, fb, v) : fb; };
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
  async function keys(gid) {
    const t = String(gid || "").replace(/-/g, "+").replace(/_/g, "/"); let bin = ""; try { bin = atob(t + "===".slice((t.length + 3) % 4)); } catch (e) { /* below */ }
    const ikm = Uint8Array.from(bin, c => c.charCodeAt(0)); if (ikm.length !== 16) throw ERR("bad_group", "Not a group id.");
    const k = await wc().subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const d = async info => new Uint8Array(await wc().subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: te.encode("trellis lan keys v1"), info: te.encode(info) }, k, 256));
    return { bind: await d("bind"), tag: await d("tag") };
  }
  const hmacKeys = new WeakMap();
  async function tagOf(tagKey, day, inst, kid) {
    let k = hmacKeys.get(tagKey); if (!k) { k = await wc().subtle.importKey("raw", tagKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); hmacKeys.set(tagKey, k); }
    const mac = new Uint8Array(await wc().subtle.sign("HMAC", k, te.encode("trellis-lan-tag-v1\n" + day + "\n" + inst + "\n" + kid)));
    return hex(mac.subarray(0, 10));
  }
  const dayOf = ms => Math.floor(ms / DAY);
  /** The mode of a connection's first frame (a handshake HS1), or null for anything else. */
  function firstMode(f) {
    try { const u = P.unframe(f); if (u.kind !== P.KIND_HS) return null; const m = P.parseJson(u.body, P.LIMITS.MAX_HS); return m.t === "HS1" && P.MODES.includes(m.mode) ? m.mode : null; } catch (e) { return null; }
  }

  /* ---------- a link end over one native connection ---------- */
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
            const data = r && typeof r.data === "string" ? r.data : "";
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
      /** Listen and advertise; tagFor(inst) → the tag to advertise for this start's instance name. */
      async start(tagFor) {
        // red team P2P-06: a page that starts afresh (a reload) first drops what an earlier page left in the native side
        // (connections nobody reads any more would hold their slots for good)
        if (!on) { inst = randInst(); await Promise.resolve(nat.call("p2p_lan_stop")).catch(() => {}); }
        await nat.call("p2p_lan_start", { inst, tag: await tagFor(inst) });
        if (!on) { on = true; try { unlisten = nat.listen ? nat.listen(() => t.tick()) : null; } catch (e) { unlisten = null; } schedule(); }
      },
      retag: tag => (on ? nat.call("p2p_lan_start", { inst, tag }) : Promise.resolve()),
      async stop() {
        on = false; if (timer) { clearTimeout(timer); timer = null; }
        try { const u = await unlisten; if (isFn(u)) u(); else if (u && isFn(u.remove)) u.remove(); } catch (e) { /* gone */ } unlisten = null;
        links.forEach(l => l.close()); links.clear();
        await Promise.resolve(nat.call("p2p_lan_stop")).catch(() => {});
      },
      async discover() {
        if (!on) return [];
        const r = await nat.call("p2p_discover");
        return (r && Array.isArray(r.peers) ? r.peers : []).filter(p => p && isStr(p.handle, /^[0-9a-f]{16}$/) && isStr(p.inst, /^[a-z2-7]{6}$/) && isStr(p.tag, /^[0-9a-f]{8,64}$/)).slice(0, 64);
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
    const tries = new Map(); const tagCache = new Map();
    let tp = null, K = null, Kgid = "", day = -1, timer = null, busy = false;
    const conf = () => x.conf();
    const on = () => !!nat && conf().lan === true && !!x.group();
    const refuse = code => { st.refused[code] = (st.refused[code] || 0) + 1; };
    async function groupKeys() { const G = x.group(); if (!G) return null; if (!K || Kgid !== G.gid) { K = await keys(G.gid); Kgid = G.gid; tagCache.clear(); } return K; }
    /** The tag to advertise: from the group's tag key (a device not in a group yet advertises a random one). */
    async function tagFor(inst) { const k = await groupKeys(); const id = await x.identity(); day = dayOf(Date.now()); return k ? tagOf(k.tag, day, inst, id.kid) : hex(rand(10)); }
    /** Who a discovered service is: the active roster kid whose tag (today or yesterday) matches, or null. */
    async function whoIs(p, kids) {
      const key = p.inst + ":" + p.tag; if (tagCache.has(key)) return tagCache.get(key);
      const k = await groupKeys(); let who = null;
      if (k) { const d = dayOf(Date.now()); outer: for (const kid of kids) for (const dd of [d, d - 1]) if ((await tagOf(k.tag, dd, p.inst, kid)) === p.tag) { who = kid; break outer; } }
      if (tagCache.size > 512) tagCache.clear(); tagCache.set(key, who); return who;
    }
    async function ensure() {
      if (!nat) throw ERR("lan_unavailable", T("lanUnavailable", "Sync on the local network needs the Trellis desktop app."));
      if (!tp) { tp = transport(nat, { manual: x.manual }); tp.onIncoming = incoming; }
      if (!tp.on) await tp.start(tagFor);
      return tp;
    }
    /** An inbound connection: its first frame decides who takes it; the handshake has 10 s. */
    function incoming(l) {
      const G = x.group(); let conn = null;
      const timer0 = setTimeout(() => { const open = conn && conn.session && conn.session.state === "open"; if (!open && !l.closed) { refuse("hs_timeout"); if (conn && conn.close) conn.close("timeout"); l.close(); } }, LIM.HS_MS);
      l.whenClosed(() => clearTimeout(timer0));
      l.onmessage = f => {
        const mode = firstMode(f); l.hold(f);
        if (mode === "known" && G && K && Kgid === G.gid) { conn = x.startOn(l, "R", { bind: K.bind }); return; }
        if (mode === "psk" && st.pairing && st.pairing.until > Date.now() && !st.pairing.busy) {
          const p = st.pairing; p.busy = true; conn = { session: { state: "open" } }; // (the pairing exchange has its own timeouts)
          x.pairOn(l, p.psk, { hsMs: LIM.HS_MS }).then(() => { if (st.pairing === p) st.pairing = null; x.emit(); }, e => { p.busy = false; st.error = (e && e.code) || "error"; l.close(); x.emit(); });
          return;
        }
        refuse(mode ? "mode_" + mode : "not_hs1"); l.close();
      };
    }
    async function dialKid(handle, kid) {
      const k = await groupKeys(); if (!k) return null;
      tries.set(handle, Date.now());
      const l = await tp.dial(handle);
      const conn = x.startOn(l, "I", { bind: k.bind });
      const t0 = setTimeout(() => { if (!(conn.session && conn.session.state === "open") && !l.closed) { refuse("hs_timeout"); conn.close("timeout"); } }, LIM.HS_MS);
      l.whenClosed(() => clearTimeout(t0));
      return conn;
    }
    /** One round: retag at a new day, read connections, list who is on the network, dial whom this device should. */
    async function tick() {
      if (busy || !tp || !tp.on) return; busy = true;
      try {
        if (x.group() && dayOf(Date.now()) !== day) await tp.retag(await tagFor(tp.inst));
        await tp.tick();
        const G = x.group(); const found = []; let others = 0;
        if (G) {
          const s = await G.roster.build(); const id = await x.identity();
          const kids = [...s.members.values()].filter(m => m.role === "device" && m.status === "active" && m.kid !== id.kid).map(m => m.kid);
          const live = x.peers();
          for (const p of await tp.discover()) {
            const kid = await whoIs(p, kids);
            if (!kid) { others++; continue; }
            const m = s.member(kid); found.push({ handle: p.handle, kid, name: (m && m.name) || "", connected: live.has(kid) });
          }
          if (on()) for (const f of found) if (!f.connected && id.kid < f.kid && Date.now() - (tries.get(f.handle) || 0) > LIM.RETRY_MS) dialKid(f.handle, f.kid).catch(e => { st.error = (e && e.code) || "lan_failed"; });
        } else others = (await tp.discover()).length;
        const sig = JSON.stringify([found, others]); const changed = sig !== JSON.stringify([st.found, st.others]);
        st.found = found; st.others = others; st.state = "on"; if (changed) x.emit();
      } catch (e) { st.error = (e && e.code) || String((e && e.message) || e).slice(0, 80); }
      finally { busy = false; }
    }
    function schedule() { if (timer || x.manual) return; const run = async () => { timer = null; if (!tp || !tp.on) return; await tick(); timer = setTimeout(run, LIM.TICK_MS); }; timer = setTimeout(run, 50); }
    async function start() { await ensure(); st.state = "on"; schedule(); }
    async function stop() { if (timer) { clearTimeout(timer); timer = null; } st.pairing = null; st.found = []; st.state = "off"; if (tp) await tp.stop(); }
    const ctl = {
      available: !!nat, kind: nat ? nat.kind : null,
      status: () => ({ on: on(), state: st.state, found: st.found.slice(), others: st.others, error: st.error, pairing: !!(st.pairing && st.pairing.until > Date.now()), joining: st.joining, refused: Object.assign({}, st.refused) }),
      /** The "Local network" switch (device meta p2p.lan). */
      async set(v) { x.save({ lan: !!v }); if (v && x.group()) await start(); else await stop(); x.emit(); },
      list: () => st.found.slice(),
      /** Connect to a device of the group found on the network (either side may; the session decides nothing by who dialled). */
      async connect(handle) { await ensure(); const f = st.found.find(d => d.handle === handle); if (!f) throw ERR("lan_gone", T("lanGone", "That device is no longer on this network.")); return dialKid(handle, f.kid); },
      /** The admin's device: a pairing code for a new device on this network (needs the admin key). */
      async pairOffer() {
        const G = x.group(); if (!G) throw ERR("no_group", "No group.");
        await x.requireAdmin(); const id = await x.identity();
        if (conf().lan !== true) x.save({ lan: true });
        await start();
        const psk = rand(16); st.pairing = { psk, until: Date.now() + LIM.PAIR_MS, busy: false };
        const RTC = typeof TrellisPeerRtc === "object" ? TrellisPeerRtc : require("./peer-rtc.js");
        return RTC.encodeText({ kind: RTC.KINDS.lanPair, gid: G.gid, psk, genesis: conf().genesis, kid: id.kid });
      },
      /** The new device: find the device that showed the code (its tag names its kid), pair, then connect for sync. */
      async join(d) {
        if (x.group()) throw ERR("in_group", "This device is already in a group.");
        await ensure(); st.joining = true; x.emit();
        try {
          const k = await keys(d.gid); const t0 = Date.now(); let hit = null;
          while (!hit && Date.now() - t0 < LIM.FIND_MS) {
            for (const p of await tp.discover()) { const dd = dayOf(Date.now()); if ((await tagOf(k.tag, dd, p.inst, d.kid)) === p.tag || (await tagOf(k.tag, dd - 1, p.inst, d.kid)) === p.tag) { hit = p; break; } }
            if (!hit) await sleep(500);
          }
          if (!hit) throw ERR("lan_not_found", T("lanNotFound", "The device that showed the code was not found on this network."));
          const l = await tp.dial(hit.handle);
          await x.joinOn(l, d, { hsMs: LIM.HS_MS });
          x.save({ lan: true }); K = null; await tp.retag(await tagFor(tp.inst));
          await sleep(200); await dialKid(hit.handle, d.kid);
          schedule();
        } catch (e) { if (!x.group()) await stop(); throw e; } // (not paired: nothing keeps listening)
        finally { st.joining = false; x.emit(); }
      },
      tick, stop, start,
      test: { st, transport: () => tp, LIM },
    };
    ctl.resume = () => { if (on()) start().catch(e => { st.error = (e && e.code) || "error"; x.emit(); }); };
    return ctl;
  }

  return { native, keys, tagOf, dayOf, firstMode, link, transport, attach, LIM, MOBILE };
})();
if (typeof module === "object" && module) module.exports = TrellisP2PLan;
