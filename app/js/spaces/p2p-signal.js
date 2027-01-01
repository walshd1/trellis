/* Trellis direct sync: automatic connections between paired devices (docs/P2P-MULTIUSER-PLAN.md 1.2 and step P6; CONTRACT.md
 * "Peer sync", "Signalling"). Loaded on demand by js/spaces/p2p.js with js/spaces/p2p-app.js (never at start-up), and it does nothing
 * until the person turns on "Connect automatically" in the direct-sync screen (device meta p2p.auto).
 *
 * Paired devices find each other and exchange WebRTC offers and answers through a relay, instead of a code pair:
 *   - the user's Trellis sync server (device meta w5dServer {url, token}) when it runs the signalling relay
 *     (server/src/signal.js, TRELLIS_SYNC_SIGNAL=1): POST a blob to the room, long-poll the room;
 *   - another device of the group both are connected to (SIG through js/spaces/peer-sync.js, forwarded to the device it names).
 * Every message is sealed and signed (lib/p2p-rdv.js): the room id comes from the group key per epoch and day, so a removed
 * device (no key for the new epoch) can neither find the room nor seal for it, and the relay sees only sizes and timing.
 * The relay can drop or delay messages; whatever it changes, replays or makes up is refused (lib/p2p-rdv.js open), and a
 * session that does start still authenticates both keys against the signed roster (lib/peer-proto.js "known" mode).
 *
 * Protocol. hello {to: "*"} says "I am here"; a device that hears a hello from an active member it is not connected to
 * offers if its kid sorts first, else answers with its own hello (at most every 20 s per device), so exactly one side
 * offers. offer {to, sdp, n} → answer {to, sdp, re: n}: the answer must come from the device the offer went to and name the
 * offer's nonce. The offering side runs the session as responder, the other as initiator (as with code pairs). A hello
 * goes out when the screen turns this on, at start, 2.5 s after a session ends and every 45 s while an active device is
 * not connected; an attempt that is not answered within 30 s is dropped.
 *
 *   TrellisP2PSignal.attach(app, x) → {status(), set(on), onSig(msg, fromKid), stop(), test}
 *   x: {group(), identity(), iceOpts(), startSync(pcx, role) → conn, peers() → Set of connected kids, relay(to, blob), conf(), save(patch), emit()} */
"use strict";
const TrellisP2PSignal = (() => {
  const RV = TrellisRdv, RTC = TrellisPeerRtc;
  const HELLO_MS = 45000, AGAIN_MS = 2500, REPLY_MS = 20000, TRY_MS = 30000, WAIT_S = 20, TICK_MS = 1000, FWD_MAX = 60;
  /** Attach automatic connections to the direct-sync app (x: its group, keys, peers, conf …): while "Connect
   * automatically" is on, exchange sealed and signed offers and answers through the sync server's signalling relay or a
   * connected group device (forwarding a bounded number for others), with replay and retry limits. Returns {status, …}
   * controls. */
  function attach(app, x) {
    const st = { state: "off", sent: 0, got: 0, refused: {}, posted: [], polled: [] };
    const seen = RV.replayCache(), tries = new Map(), replied = new Map(), fwd = new Map();
    let ctl = null, polling = false, cursor = 0, roomsKey = "", lastHello = 0, lastPeers = new Set(), timer = null;
    const on = () => x.conf().auto === true && !!x.group();
    const server = () => { try { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; const base = String(c.url || "").trim().replace(/(?<!\/)\/+$/, ""); return /^https?:\/\//i.test(base) && c.token ? { url: base + "/v1/signal", token: String(c.token), host: base.replace(/^https?:\/\//i, "") } : null; } catch (e) { return null; } };
    const refuse = code => { st.refused[code] = (st.refused[code] || 0) + 1; };
    /** This device's keys for now: the newest epoch it holds, its rooms (today's first), the roster to check senders. */
    async function keys() {
      const G = x.group(); if (!G) return null;
      const s = await G.roster.build(); const id = await x.identity();
      const ep = G.raws.has(s.epoch) ? s.epoch : Math.max(0, ...G.raws.keys()); const raw = G.raws.get(ep); if (!raw) return null;
      const rooms = await RV.rooms(raw, G.gid, ep, Date.now());
      return { s, id, ep, raw, gid: G.gid, rooms, me: id.kid, active: s.isActive(id.kid) };
    }
    /** Seal and send one message: to the server's room (if there is one) and, addressed, through the connected devices. */
    async function send(msg, viaPeers) {
      const k = await keys(); if (!k) return;
      const blob = await RV.seal({ raw: k.raw, gid: k.gid, epoch: k.ep, slot: k.rooms[0].slot, msg: Object.assign({ from: k.me, n: RV.nonce(), at: Date.now() }, msg), sign: k.id.sign });
      const srv = server();
      if (srv && st.state !== "unsupported" && st.state !== "denied") {
        st.posted.push(k.rooms[0].room); if (st.posted.length > 20) st.posted.shift();
        fetch(srv.url, { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json" }, body: JSON.stringify({ room: k.rooms[0].room, blob }) }).then(r => { if (r.ok) st.sent++; }, () => {});
      }
      if (viaPeers && msg.to !== "*") x.relay(msg.to, blob);
      return blob;
    }
    const mine = (a, b) => a < b; // the device whose kid sorts first offers
    async function inbound(blob) {
      const k = await keys(); if (!k || !k.active) return;
      let r;
      try { r = await RV.open(blob, { keys: k.rooms.map(o => ({ raw: k.raw, gid: k.gid, epoch: k.ep, slot: o.slot })), member: kid => (k.s.isActive(kid) && k.s.member(kid).role === "device" ? k.s.member(kid) : null), me: k.me, now: Date.now(), seen }); }
      catch (e) { if (e && e.code !== "self" && e.code !== "not_mine") refuse((e && e.code) || "error"); return; }
      st.got++; const m = r.msg, from = m.from;
      if (m.k === "hello") {
        if (x.peers().has(from)) return; // connected already (an offer is answered even then: the other side saw that session end)
        if (mine(k.me, from)) return offer(from);
        if (Date.now() - (replied.get(from) || 0) > REPLY_MS) { replied.set(from, Date.now()); await send({ k: "hello", to: "*" }, false); await send({ k: "hello", to: from }, true); }
        return;
      }
      if (m.k === "offer") {
        if (!mine(from, k.me)) return refuse("glare"); // only the device that sorts first offers
        const t = tries.get(from); if (t && t.live) return;
        if (t && t.pcx) { try { t.pcx.close(); } catch (e) { /* closed */ } }
        const e = { kind: "answer", at: Date.now(), pcx: null, live: false }; tries.set(from, e);
        try {
          e.pcx = await RTC.answer(RV.fromB64u(m.sdp), x.iceOpts());
          run(from, e, "I");
          await send({ k: "answer", to: from, re: m.n, sdp: RV.b64u(e.pcx.sdpBytes) }, true);
        } catch (err) { drop(from, e); refuse((err && err.code) || "rtc"); }
        return;
      }
      const t = tries.get(from); // an answer: only to the offer this device made to that device
      if (!t || t.kind !== "offer" || t.n !== m.re || t.answered || !t.pcx) return refuse("unasked");
      t.answered = true;
      try { await t.pcx.accept(RV.fromB64u(m.sdp)); run(from, t, "R"); } catch (err) { drop(from, t); refuse((err && err.code) || "rtc"); }
    }
    function run(kid, e, role) {
      x.startSync(e.pcx, role).then(conn => { e.live = true; conn.done.then(() => { if (tries.get(kid) === e) tries.delete(kid); }); }, () => drop(kid, e));
    }
    function drop(kid, e) { if (tries.get(kid) === e) tries.delete(kid); if (e.pcx && !e.live) { try { e.pcx.close(); } catch (err) { /* closed */ } } }
    async function offer(kid) {
      if (tries.has(kid)) return;
      const e = { kind: "offer", n: RV.nonce(), at: Date.now(), pcx: null, live: false, answered: false }; tries.set(kid, e);
      try {
        e.pcx = await RTC.offer(x.iceOpts());
        if (tries.get(kid) !== e) return drop(kid, e);
        await send({ k: "offer", to: kid, n: e.n, sdp: RV.b64u(e.pcx.sdpBytes) }, true);
      } catch (err) { drop(kid, e); }
    }
    /** Long-poll the server's rooms while this is on. */
    async function poll() {
      if (polling) return; polling = true; let back = 2000;
      try {
        while (on()) {
          const srv = server(); if (!srv) { st.state = "peers"; await sleep(5000); continue; }
          const k = await keys(); if (!k) { await sleep(2000); continue; }
          if (!k.active) { st.state = "removed"; await sleep(10000); continue; }
          const rk = k.rooms.map(o => o.room).join(","); if (rk !== roomsKey) { roomsKey = rk; cursor = 0; } // a new day or epoch: a fresh listing
          ctl = new AbortController();
          try {
            st.polled.push(k.rooms[0].room); if (st.polled.length > 20) st.polled.shift();
            const r = await fetch(srv.url + "?rooms=" + rk + (cursor ? "&after=" + cursor : "") + "&wait=" + WAIT_S, { headers: { Authorization: "Bearer " + srv.token }, signal: ctl.signal, cache: "no-store" });
            if (r.status === 404) { st.state = "unsupported"; x.emit(); await sleep(60000); continue; }
            if (r.status === 401 || r.status === 403) { st.state = "denied"; x.emit(); await sleep(60000); continue; }
            if (!r.ok) throw new Error(String(r.status));
            const j = await TrellisInbound.answer("server.signal", r, null, { must: true }); if (st.state !== "listening") { st.state = "listening"; x.emit(); }
            back = 2000; cursor = Number(j.cursor) || cursor;
            for (const m of Array.isArray(j.msgs) ? j.msgs : []) await inbound(String(m && m.blob));
          } catch (e) {
            if (!on()) break;
            if (st.state !== "offline") { st.state = "offline"; x.emit(); }
            await sleep(back); back = Math.min(back * 2, 60000);
          }
        }
      } finally { polling = false; ctl = null; if (!on()) st.state = "off"; }
    }
    /** Once a second: start polling, drop stale attempts, say hello when an active device is missing. */
    async function tick() {
      if (!on()) { if (ctl) ctl.abort(); return; }
      poll().catch(() => {});
      const now = Date.now(); const peers = x.peers();
      for (const [kid, e] of tries) if (!e.live && now - e.at > TRY_MS) drop(kid, e);
      if ([...lastPeers].some(kid => !peers.has(kid))) lastHello = Math.min(lastHello, now - HELLO_MS + AGAIN_MS); // a session ended: hello again soon
      lastPeers = peers;
      if (now - lastHello < HELLO_MS) return;
      const k = await keys(); if (!k || !k.active) return;
      const missing = [...k.s.members.values()].filter(m => m.role === "device" && m.status === "active" && m.kid !== k.me && !peers.has(m.kid) && !tries.has(m.kid));
      if (!missing.length) return;
      lastHello = now;
      await send({ k: "hello", to: "*" }, false);
      if (peers.size) for (const m of missing.slice(0, 8)) await send({ k: "hello", to: m.kid }, true);
    }
    /** SIG from a connected device: for this device, or forwarded once to the device it names (bounded per minute). */
    async function onSig(m, fromKid) {
      const k = await keys(); if (!k || !on()) return;
      if (m.to === k.me) return inbound(m.blob);
      const minute = Math.floor(Date.now() / 60000); const f = fwd.get(fromKid) || { minute, n: 0 }; if (f.minute !== minute) { f.minute = minute; f.n = 0; }
      if (++f.n > FWD_MAX || m.to === fromKid || !x.peers().has(m.to)) { fwd.set(fromKid, f); return; }
      fwd.set(fromKid, f); x.relay(m.to, m.blob, fromKid);
    }
    function start() { if (!timer) timer = setInterval(() => { tick().catch(() => {}); }, TICK_MS); lastHello = 0; tick().catch(() => {}); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } if (ctl) ctl.abort(); for (const [kid, e] of tries) drop(kid, e); st.state = "off"; }
    const api = {
      status: () => { const srv = server(); return { on: on(), state: on() ? (srv ? st.state : "peers") : "off", server: srv ? srv.host : null, sent: st.sent, got: st.got, refused: Object.assign({}, st.refused), trying: tries.size }; },
      set(v) { x.save({ auto: !!v }); if (v) start(); else stop(); x.emit(); },
      onSig, stop,
      test: { inbound, hello: () => send({ k: "hello", to: "*" }, false), posted: st.posted, polled: st.polled, keys },
    };
    if (x.conf().auto === true) start();
    return api;
  }
  return { attach };
})();
if (typeof module === "object" && module) module.exports = TrellisP2PSignal;
