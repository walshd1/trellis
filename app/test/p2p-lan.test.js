"use strict";
/* node app/test/p2p-lan.test.js — direct sync on the local network (step P7a; js/spaces/p2p-lan.js over a stub of the native
   commands of desktop/src-tauri/src/p2p_lan.rs; docs/P2P-MULTIUSER-PLAN.md "P7a status"; CONTRACT.md "Peer sync").
   The stub (stubNet below) answers the same command shapes as the desktop app (and as step P7b's Capacitor plugin must):
   p2p_lan_start {inst, tag} → {port}, p2p_discover → {peers: [{handle, inst, tag}]}, p2p_connect {handle} → {conn}
   (only handles it handed out), p2p_accept → {conns}, p2p_send {conn, data} → {queued} (busy past 1 MB unread),
   p2p_recv {conn} → {data, closed} (≤ 256 KB, cut at arbitrary byte boundaries), p2p_close, p2p_lan_stop. Devices are
   app/test/fixtures/p2p-world.js group members (real js/core/store.js, js/sync/crdt.js, js/spaces/peer-sync.js, lib/peer-proto.js).
     LAN-01 two devices find each other by tag and converge over the transport (edits both ways, open session carries later ones)
     LAN-02 a stranger on the network (no group id) completes no handshake and learns no device id; a device with the
            group id but no roster entry is refused (unknown_peer)
     LAN-03 garbage, HTTP, oversized length prefixes, a psk handshake with no pairing shown, a silent connection: closed
     LAN-04 tags: per day, instance and device; only the group's devices are recognised; a copied tag under another
            instance is not; malformed discovery entries are dropped
     LAN-05 the controller (attach): the switch, recognition, the lower kid dials, convergence, off closes everything
     LAN-06 a removed device can no longer start a session over the network
     LAN-07 the pairing code for the local network (kind 5) round-trips and carries no network details
     LAN-08 feature detection: desktop (Tauri invoke) and mobile (Capacitor plugin TrellisP2P) give the same command names
     LAN-09 red team P2P-06: a fresh page first drops what an earlier page left in the native side
     LAN-10 P2P-09 the Labs switch off stops the native side   LAN-11 P2P-12 keys per epoch, a lagging device is reached
     LAN-12 the other device dials after 20 s   LAN-13 pairing on the network by the pairing tag */
const assert = require("node:assert");
const wc = require("node:crypto").webcrypto;
if (!globalThis.crypto) globalThis.crypto = wc;
const CC = require("./fixtures/crdt-world.js");
const PW = require("./fixtures/p2p-world.js");
const P = require("../lib/peer-proto.js");
const L = require("../js/spaces/p2p-lan.js");
const RTC = require("../js/spaces/peer-rtc.js");
const R = require("../lib/roster.js");
const H = require("../lib/hlc.js");
const I = require("../js/spaces/identity.js");
const { World, stable } = CC;

let n = 0;
const okA = async (name, fn) => { const t0 = Date.now(); await fn(); n++; console.log(`  ok - ${name} (${Date.now() - t0} ms)`); };
const realNow = Date.now;
const b64 = u => Buffer.from(u).toString("base64");
const unb64 = s => new Uint8Array(Buffer.from(s, "base64"));
const hexId = () => Buffer.from(wc.getRandomValues(new Uint8Array(8))).toString("hex");
const gidNew = () => RTC.b64u(wc.getRandomValues(new Uint8Array(16)));
/** A group key per epoch (the LAN keys come from it: P2P-12). */
const RAW = { 1: wc.getRandomValues(new Uint8Array(32)), 2: wc.getRandomValues(new Uint8Array(32)) };
const kOf = (gid, e = 1) => L.keys(RAW[e], gid, e);
const raws = (...eps) => new Map(eps.map(e => [e, RAW[e]]));

/** An in-memory network of nodes answering the native command shapes. */
function stubNet() {
  const nodes = new Set(); const conns = new Map(); // conn id → {node, inq: Uint8Array[], peer: id, closed}
  function node(name) {
    const me = { name, on: false, inst: "", tag: "", handles: new Map(), incoming: [], calls: [], listeners: new Set() };
    const kick = () => me.listeners.forEach(f => f());
    const pair = (from, to) => {
      const a = hexId(), b = hexId();
      conns.set(a, { node: from, inq: [], peer: b, closed: false }); conns.set(b, { node: to, inq: [], peer: a, closed: false });
      to.incoming.push(b); setImmediate(() => to.kick()); return a;
    };
    me.kick = kick;
    const own = id => { const c = conns.get(id); if (!c || c.node !== me) throw new Error("unknown connection"); return c; };
    const cmds = {
      p2p_lan_start({ inst, tag, ptag }) { if (!/^[a-z2-7]{6}$/.test(inst) || !/^[0-9a-f]{8,64}$/.test(tag) || !(ptag === undefined || ptag === "" || /^[0-9a-f]{8,64}$/.test(ptag))) throw new Error("bad instance or tag"); me.on = true; me.inst = inst; me.tag = tag; me.ptag = ptag || ""; nodes.add(me); return { port: 40000 }; },
      p2p_lan_stop() { me.on = false; nodes.delete(me); me.handles.clear(); me.incoming.length = 0; for (const [id, c] of conns) if (c.node === me) { c.closed = true; const p = conns.get(c.peer); if (p) { p.closed = true; p.node.kick(); } conns.delete(id); } return null; },
      p2p_discover() {
        if (!me.on) return { peers: [] };
        const out = [];
        for (const o of nodes) if (o !== me && o.on) { let h = [...me.handles].find(([, v]) => v === o); h = h ? h[0] : hexId(); me.handles.set(h, o); out.push({ handle: h, inst: o.inst, tag: o.tag, ptag: o.ptag || "" }); }
        return { peers: out.concat(me.extra || []) };
      },
      p2p_connect({ handle }) { if (!me.on) throw new Error("local network sync is off"); if (me.failConnect) throw new Error("connection refused"); const o = me.handles.get(handle); if (!o || !o.on) throw new Error("unknown handle"); return { conn: pair(me, o) }; },
      p2p_accept() { return { conns: me.incoming.splice(0) }; },
      p2p_send({ conn, data }) {
        const c = own(conn); if (c.closed) throw new Error("closed"); const u = unb64(data); if (u.length > 262144) throw new Error("too large");
        const p = conns.get(c.peer); if (!p) throw new Error("closed");
        if (p.inq.reduce((s, x) => s + x.length, 0) > 1048576) throw new Error("busy");
        // cut into arbitrary pieces, as TCP may
        for (let i = 0; i < u.length;) { const k = 1 + Math.floor(Math.random() * 9000); p.inq.push(u.slice(i, i + k)); i += k; }
        setImmediate(() => p.node.kick()); return { queued: 0 };
      },
      p2p_recv({ conn }) {
        const c = own(conn); const parts = []; let len = 0;
        while (c.inq.length && len + c.inq[0].length <= 262144) { const x = c.inq.shift(); parts.push(x); len += x.length; }
        const out = Buffer.concat(parts.map(x => Buffer.from(x))); const closed = c.closed && !c.inq.length;
        if (closed) conns.delete(conn);
        return { data: out.toString("base64"), closed };
      },
      p2p_close({ conn }) { const c = conns.get(conn); if (!c || c.node !== me) return null; c.closed = true; conns.delete(conn); const p = conns.get(c.peer); if (p) { p.closed = true; setImmediate(() => p.node.kick()); } return null; },
    };
    me.nat = { kind: "desktop", call: async (cmd, args) => { me.calls.push(cmd); if (!cmds[cmd]) throw new Error("no command " + cmd); return cmds[cmd](args || {}); }, listen: fn => { me.listeners.add(fn); return () => me.listeners.delete(fn); } };
    /** Raw access for a stranger: write bytes on a connection, read what came back. */
    me.raw = { connect: handle => cmds.p2p_connect({ handle }).conn, write: (conn, u) => cmds.p2p_send({ conn, data: b64(u) }), read: conn => cmds.p2p_recv({ conn }), discover: () => cmds.p2p_discover().peers };
    return me;
  }
  return { node, conns };
}
/** Tick transports until until() has held for a while (or ms of real time). */
async function settle(ts, until, ms = 8000) {
  const t0 = realNow(); let quiet = 0;
  while (realNow() - t0 < ms) { for (const t of ts) await t.tick(); await new Promise(r => setTimeout(r, 2)); if (until && until()) { if (++quiet > 15) return true; } else quiet = 0; }
  return false;
}
const tagFor = (k, kid) => async inst => ({ tag: await L.tagOf(k.tag, L.dayOf(Date.now()), inst, kid) });
/** W.edit restores the real Date.now: put the world clock back. */
const edit = (W, D) => { W.edit(D); Date.now = () => W.T; };

(async () => {
  await okA("LAN-01 two devices find each other by tag on the network and converge over the native transport (edits both ways; the open session carries later ones)", async () => {
    const W = World(51000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      const gid = gidNew(); const k = await kOf(gid); const net = stubNet(); const na = net.node("A"), nb = net.node("B");
      const ta = L.transport(na.nat, { manual: true }), tb = L.transport(nb.nat, { manual: true });
      await ta.start(tagFor(k, A.id.kid)); await tb.start(tagFor(k, B.id.kid));
      assert.notStrictEqual(ta.inst, tb.inst); assert.match(ta.inst, /^[a-z2-7]{6}$/);
      for (let i = 0; i < 5; i++) { W.T += 1000; edit(W, A); edit(W, B); }
      let cb = null;
      tb.onIncoming = l => { l.onmessage = f => { assert.strictEqual(L.firstMode(f), "known"); l.hold(f); cb = B.ps.connect(l, { role: "R", mode: "known", bind: k.bind, hooks: B.hooks }); }; };
      const peers = await ta.discover(); assert.strictEqual(peers.length, 1);
      const p = peers[0]; assert.strictEqual(p.tag, await L.tagOf(k.tag, L.dayOf(Date.now()), p.inst, B.id.kid), "B is recognised by its tag");
      const la = await ta.dial(p.handle);
      const ca = A.ps.connect(la, { role: "I", mode: "known", bind: k.bind, hooks: A.hooks });
      const same = () => stable(W.records(A)) === stable(W.records(B));
      await ca.started; await settle([ta, tb], () => !!cb && cb.session.state === "open" && same());
      assert.ok(cb && cb.session.state === "open" && ca.session.state === "open", "both sessions open");
      assert.strictEqual(ca.session.peer.kid, B.id.kid); assert.strictEqual(cb.session.peer.kid, A.id.kid);
      assert.strictEqual(stable(W.records(A)), stable(W.records(B)), "converged");
      // later edits travel over the same open session
      for (let i = 0; i < 4; i++) { W.T += 1000; edit(W, A); edit(W, B); }
      ca.sync(); cb.sync(); await settle([ta, tb], same);
      assert.strictEqual(stable(W.records(A)), stable(W.records(B)), "converged again");
      assert.strictEqual(PW.digestOf(A), PW.digestOf(B));
      assert.ok(!la.closed, "the session stays open while quiet");
      await ta.stop(); await settle([tb], () => cb.closed, 3000);
      assert.ok(la.closed && (await cb.done).code === "link_closed", "stopping closes the connections on both sides");
      await tb.stop();
    } finally { Date.now = realNow; }
  });

  await okA("LAN-02 a stranger on the network, or anyone who saw a code (the group id), completes no handshake and learns no device id; a holder of the group key with no roster entry is refused", async () => {
    const W = World(52000, ["new", "new"]); const [A] = await PW.setup(W, W.devices); const had = stable(W.records(A));
    Date.now = () => W.T;
    try {
      const gid = gidNew(); const k = await kOf(gid); const net = stubNet(); const na = net.node("A"), ns = net.node("stranger");
      const ta = L.transport(na.nat, { manual: true }); await ta.start(tagFor(k, A.id.kid));
      const results = [];
      ta.onIncoming = l => { l.onmessage = f => { l.hold(f); const c = A.ps.connect(l, { role: "R", mode: "known", bind: k.bind, hooks: A.hooks }); results.push(c); }; };
      const ts = L.transport(ns.nat, { manual: true }); await ts.start(async () => ({ tag: "00112233445566778899" }));
      const stranger = I.create({ store: I.memoryStore() }); const sp = await stranger.get(); const ss = await stranger.signer();
      const me = { kid: sp.kid, signPub: sp.signPub, dhPub: sp.dhPub, sign: ss.sign };
      async function attempt(bind) {
        const [p] = await ts.discover(); const l = await ts.dial(p.handle);
        const sess = P.session({ role: "I", mode: "known", me, gid: PW.GID, bind, trust: async () => true, crypto: wc });
        let err = null;
        l.onmessage = async f => { try { const r = await sess.receive(f); r.send.forEach(x => l.send(x)); } catch (e) { err = e; l.close(); } };
        (await sess.start()).forEach(x => l.send(x));
        await settle([ta, ts], () => l.closed, 3000);
        return { sess, err, l };
      }
      // no binding secret (a stranger has no group id): the responder's identity box does not open
      const r1 = await attempt(undefined);
      assert.strictEqual(r1.sess.peer, null, "the stranger learned no device id"); assert.strictEqual(r1.err && r1.err.code, "handshake_failed");
      // a made-up binding secret: the same
      const r2 = await attempt(wc.getRandomValues(new Uint8Array(32)));
      assert.strictEqual(r2.sess.peer, null); assert.strictEqual(r2.err && r2.err.code, "handshake_failed");
      // P2P-12: the group id (in every code) with another key: the same
      const r2b = await attempt((await L.keys(wc.getRandomValues(new Uint8Array(32)), gid, 1)).bind);
      assert.strictEqual(r2b.sess.peer, null); assert.strictEqual(r2b.err && r2b.err.code, "handshake_failed");
      // with the epoch's group key but no active roster entry: the device refuses it
      const r3 = await attempt(k.bind);
      const last = await results[results.length - 1].done;
      assert.strictEqual(last.code, "unknown_peer", "pinned keys are still required: " + last.code);
      for (const c of results.slice(0, 3)) { assert.strictEqual(c.session.peer, null, "the device took no identity from the strangers"); assert.strictEqual((await c.done).ok, false); }
      assert.strictEqual(stable(W.records(A)), had, "none of the attempts changed the device's records");
      void r3;
      await ta.stop(); await ts.stop();
    } finally { Date.now = realNow; }
  });

  await okA("LAN-03 garbage, an HTTP request, oversized length prefixes, a psk handshake with no pairing shown and a silent connection are closed", async () => {
    const W = World(53000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    const gid = gidNew(); const net = stubNet(); const na = net.node("A"), ns = net.node("stranger");
    const app = { }; let G = { gid, roster: A.roster, raws: raws(1) };
    const conns = [];
    const x = { nat: na.nat, manual: true, group: () => G, identity: async () => A.id, conf: () => ({ on: true, lan: true, gid }), save: () => {}, emit: () => {}, peers: () => new Set(),
      startOn: (end, role, o) => { const c = A.ps.connect(end, { role, mode: "known", bind: o.bind, hooks: A.hooks }); conns.push(c); return c; },
      pairOn: () => Promise.reject(new Error("no")), joinOn: () => Promise.reject(new Error("no")), requireAdmin: async () => ({}) };
    const old = L.LIM.HS_MS; L.LIM.HS_MS = 150;
    try {
      const ctl = L.attach(app, x); await ctl.start(); assert.ok(ctl.status().on);
      const ts = L.transport(ns.nat, { manual: true }); await ts.start(async () => ({ tag: "aa00bb11cc22dd33ee44" }));
      const [p] = ns.raw.discover();
      const probe = async (bytes, label) => {
        const c = ns.raw.connect(p.handle); if (bytes) ns.raw.write(c, bytes);
        for (let i = 0; i < 40; i++) { await ctl.tick(); await new Promise(r => setTimeout(r, 5)); const r = ns.raw.read(c); if (r.closed) return true; }
        assert.fail(label + ": still open");
      };
      await probe(new TextEncoder().encode("GET / HTTP/1.1\r\nHost: x\r\n\r\n"), "HTTP");
      await probe(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 1, 2, 3]), "a 4 GB length prefix");
      await probe(Uint8Array.from([0, 1, 0, 1, 1, 123]), "a frame past 64 KB");
      await probe(Uint8Array.from([0, 0, 0, 0]), "a zero-length frame");
      await probe(P.frame(2, new Uint8Array(40)), "a sealed frame before any handshake");
      await probe(P.frame(1, new TextEncoder().encode(JSON.stringify({ t: "HS1", v: 1, mode: "psk", e: "x", n: "y" }))), "psk with no pairing shown");
      await probe(P.frame(1, new TextEncoder().encode("{\"t\":\"HS1\",\"mode\":" + "[".repeat(50))), "deep nesting");
      await probe(null, "a silent connection (handshake timeout)");
      const ref = ctl.status().refused;
      assert.ok(ref.not_hs1 === 2 && ref.mode_psk === 1 && ref.hs_timeout >= 1, JSON.stringify(ref));
      assert.strictEqual(conns.length, 0, "no session was started for any of them");
      await ctl.stop(); assert.ok(!ctl.test.transport().on, "the listener is off");
      await ts.stop();
      void B;
    } finally { L.LIM.HS_MS = old; }
  });

  await okA("LAN-04 tags: per day, instance and device; only the group's devices are recognised; a copied tag under another instance is not; malformed discovery entries are dropped", async () => {
    const g0 = gidNew(); const k = await kOf(g0), k2 = await kOf(gidNew());
    const kid = "abcdefghijklmnopqrstuvwxyz", kid2 = "bbcdefghijklmnopqrstuvwxyz";
    const t = await L.tagOf(k.tag, 20000, "aaaaaa", kid);
    assert.match(t, /^[0-9a-f]{20}$/);
    assert.strictEqual(await L.tagOf(k.tag, 20000, "aaaaaa", kid), t, "deterministic");
    for (const other of [await L.tagOf(k.tag, 20001, "aaaaaa", kid), await L.tagOf(k.tag, 20000, "aaaaab", kid), await L.tagOf(k.tag, 20000, "aaaaaa", kid2), await L.tagOf(k2.tag, 20000, "aaaaaa", kid)]) assert.notStrictEqual(other, t);
    assert.notDeepStrictEqual(Array.from(k.bind), Array.from(k.tag), "separate keys for binding and tags");
    await assert.rejects(L.keys(new Uint8Array(3), g0, 1), e => e.code === "bad_group");
    // P2P-12: the keys come from the epoch's group key: the group id alone (shown in every code) gives neither, and each epoch has its own
    const kOther = await L.keys(wc.getRandomValues(new Uint8Array(32)), g0, 1), kE2 = await kOf(g0, 2);
    assert.notDeepStrictEqual(Array.from(kOther.bind), Array.from(k.bind)); assert.notDeepStrictEqual(Array.from(kE2.bind), Array.from(k.bind)); assert.notDeepStrictEqual(Array.from(kE2.tag), Array.from(k.tag));
    const pt = await L.pairTag(new Uint8Array(16).fill(7), "aaaaaa");
    assert.match(pt, /^[0-9a-f]{20}$/); assert.notStrictEqual(pt, await L.pairTag(new Uint8Array(16).fill(7), "aaaaab")); assert.notStrictEqual(pt, await L.pairTag(new Uint8Array(16).fill(8), "aaaaaa"));
    const net = stubNet(); const na = net.node("A"), nb = net.node("B");
    const ta = L.transport(na.nat, { manual: true }), tb = L.transport(nb.nat, { manual: true });
    await ta.start(async () => ({ tag: "0011223344556677889a" })); await tb.start(async () => ({ tag: "aabbccddeeff00112233" }));
    na.extra = [{ handle: "../../etc", inst: "aaaaaa", tag: "00112233" }, { handle: "0123456789abcdef", inst: "AAAAAA", tag: "00112233" }, { handle: "0123456789abcdef", inst: "aaaaaa", tag: "<script>" }, null, "x"];
    const list = await ta.discover();
    assert.strictEqual(list.length, 1, "only the well-formed entry: " + JSON.stringify(list));
    await assert.rejects(ta.dial("0123456789abcdef"), /unknown handle/, "a handle discovery did not return");
    await ta.stop(); await assert.rejects(ta.dial(list[0].handle), e => e.code === "lan_off");
    await tb.stop();
  });

  await okA("LAN-05 the controller: the switch, recognition by tag, the lower kid dials, convergence; off closes everything", async () => {
    const W = World(55000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      const gid = gidNew(); const net = stubNet();
      const mk = (D, node) => {
        const cf = { on: true, lan: false, gid }; const conns = new Map(); let id = 0;
        const x = { nat: node.nat, manual: true, group: () => ({ gid, roster: D.roster, raws: raws(1) }), identity: async () => D.id, conf: () => cf, save: p => Object.assign(cf, p), emit: () => {},
          peers: () => new Set([...conns.values()].map(c => c.session.peer && c.session.peer.kid).filter(Boolean)),
          startOn: (end, role, o) => { const c = D.ps.connect(end, { role, mode: "known", bind: o.bind, hooks: D.hooks }); const i = ++id; conns.set(i, c); c.done.then(() => conns.delete(i)); return c; },
          pairOn: () => Promise.reject(new Error("no")), joinOn: () => Promise.reject(new Error("no")), requireAdmin: async () => ({}) };
        return { ctl: L.attach({}, x), cf, conns, node };
      };
      const a = mk(A, net.node("A")), b = mk(B, net.node("B"));
      assert.ok(a.ctl.available && a.ctl.kind === "desktop");
      assert.strictEqual(a.ctl.status().on, false, "off by default");
      assert.ok(!a.node.calls.includes("p2p_lan_start"), "nothing listens while off");
      await a.ctl.set(true); await b.ctl.set(true);
      assert.strictEqual(a.cf.lan, true);
      for (let i = 0; i < 6; i++) { W.T += 1000; edit(W, A); edit(W, B); }
      await settle([a.ctl, b.ctl], () => stable(W.records(A)) === stable(W.records(B)) && a.ctl.status().found.length === 1 && b.ctl.status().found.length === 1 && a.ctl.status().found[0].connected);
      const sa = a.ctl.status(), sb = b.ctl.status();
      assert.strictEqual(sa.found.length, 1); assert.strictEqual(sa.found[0].kid, B.id.kid, "A recognised B"); assert.strictEqual(sb.found[0].kid, A.id.kid);
      const lower = A.id.kid < B.id.kid ? a : b;
      assert.ok(lower.node.calls.includes("p2p_connect") && !(lower === a ? b : a).node.calls.includes("p2p_connect"), "only the device whose kid sorts first dialled");
      assert.strictEqual(stable(W.records(A)), stable(W.records(B)), "converged");
      assert.ok(a.ctl.status().found[0].connected, "shown as connected");
      await a.ctl.set(false); await settle([b.ctl], () => a.conns.size + b.conns.size === 0, 3000);
      assert.strictEqual(a.cf.lan, false); assert.ok(a.node.calls.includes("p2p_lan_stop"));
      assert.strictEqual(a.conns.size + b.conns.size, 0, "off ends the sessions on both sides");
      await b.ctl.stop();
    } finally { Date.now = realNow; }
  });

  await okA("LAN-06 a removed device can no longer start a session over the network (the roster decides, not discovery)", async () => {
    const W = World(56000, ["new", "new", "new"]); const [A, B, C] = await PW.setup(W, W.devices);
    Date.now = () => W.T;
    try {
      const ps = A.roster.heads(undefined, C.id.kid);
      const rm = await R.signOp({ ch: PW.CH, parents: ps, at: A.roster.atFor(ps, H.encode(W.T + 5000, 0, "adm")), op: { type: "remove", kid: C.id.kid, cutoff: {} } }, PW.admin().signer);
      await A.roster.add([rm]); A.ps.rosterChanged();
      const gid = gidNew(); const k = await kOf(gid); const net = stubNet(); const na = net.node("A"), nc = net.node("C");
      const ta = L.transport(na.nat, { manual: true }), tc = L.transport(nc.nat, { manual: true });
      await ta.start(tagFor(k, A.id.kid)); await tc.start(tagFor(k, C.id.kid));
      let ra = null; ta.onIncoming = l => { l.onmessage = f => { l.hold(f); ra = A.ps.connect(l, { role: "R", mode: "known", bind: k.bind, hooks: A.hooks }); }; };
      const [p] = await tc.discover(); const l = await tc.dial(p.handle);
      const cc = C.ps.connect(l, { role: "I", mode: "known", bind: k.bind, hooks: C.hooks });
      await cc.started; await settle([ta, tc], () => !!ra && ra.closed, 3000);
      assert.strictEqual((await ra.done).code, "unknown_peer", "A refuses the removed key");
      W.T += 1000; edit(W, C); await C.ps.produce();
      assert.strictEqual(Object.keys(W.records(A).tasks).filter(id => W.records(C).tasks[id] && !W.records(B).tasks[id]).length, 0, "nothing of C's arrived");
      await ta.stop(); await tc.stop();
    } finally { Date.now = realNow; }
  });

  await okA("LAN-07 the local-network pairing code (kind 5) round-trips and carries no network details", async () => {
    const gid = gidNew(); const psk = wc.getRandomValues(new Uint8Array(16)); const genesis = "ab".repeat(32); const kid = "abcdefghijklmnopqrstuvwxyz";
    const text = RTC.encodeText({ kind: RTC.KINDS.lanPair, gid, psk, genesis, kid });
    assert.ok(text.startsWith("TRELLIS-P2P:") && text.length < 140, text.length);
    const d = RTC.decodeText(text);
    assert.strictEqual(d.kind, 5); assert.strictEqual(d.gid, gid); assert.deepStrictEqual(Array.from(d.psk), Array.from(psk)); assert.strictEqual(d.genesis, genesis); assert.strictEqual(d.kid, kid); assert.strictEqual(d.sdp, null);
    assert.throws(() => RTC.decodeText(text + "00"), e => e.code === "bad_code", "nothing may follow");
    assert.throws(() => RTC.decodeText(text.slice(0, -3)), e => e.code === "bad_code");
  });

  await okA("LAN-08 feature detection: the desktop app (Tauri) and a mobile app with the TrellisP2P plugin answer the same commands; a browser has none", async () => {
    assert.strictEqual(L.native({}), null, "a plain browser");
    const seen = [];
    const d = L.native({ __TAURI__: { core: { invoke: (c, a) => { seen.push([c, a]); return Promise.resolve({ ok: 1 }); } } } });
    assert.strictEqual(d.kind, "desktop"); await d.call("p2p_discover"); assert.deepStrictEqual(seen[0], ["p2p_discover", {}]);
    const pl = {}; Object.values(L.MOBILE).forEach(m => { pl[m] = a => { seen.push([m, a]); return Promise.resolve({ m }); }; });
    const m = L.native({ Capacitor: { isPluginAvailable: nme => nme === "TrellisP2P", Plugins: { TrellisP2P: pl } } });
    assert.strictEqual(m.kind, "mobile");
    for (const cmd of Object.keys(L.MOBILE)) assert.deepStrictEqual(await m.call(cmd, { conn: "x" }), { m: L.MOBILE[cmd] });
    assert.deepStrictEqual(Object.keys(L.MOBILE).sort(), ["p2p_accept", "p2p_close", "p2p_connect", "p2p_discover", "p2p_lan_start", "p2p_lan_stop", "p2p_recv", "p2p_send"]);
    assert.strictEqual(L.native({ Capacitor: { isPluginAvailable: () => false, Plugins: { TrellisP2P: pl } } }), null, "a plugin that is not available");
  });

  await okA("LAN-09 red team P2P-06: a page that starts afresh first drops the connections an earlier page left in the native side", async () => {
    const net = stubNet(); const na = net.node("A"), nb = net.node("B");
    // the earlier page: listening, one connection taken and one waiting, then the page went away without stopping
    await na.nat.call("p2p_lan_start", { inst: "aaaaaa", tag: "00112233445566778899" });
    await nb.nat.call("p2p_lan_start", { inst: "bbbbbb", tag: "99887766554433221100" });
    const [p] = nb.raw.discover(); const c1 = nb.raw.connect(p.handle), c2 = nb.raw.connect(p.handle);
    assert.strictEqual(na.incoming.length, 2);
    na.calls.length = 0;
    const t = L.transport(na.nat, { manual: true }); await t.start(async () => ({ tag: "aabbccddeeff00112233" }));
    assert.deepStrictEqual(na.calls.slice(0, 2), ["p2p_lan_stop", "p2p_lan_start"], "stop first, then start");
    assert.ok(nb.raw.read(c1).closed && nb.raw.read(c2).closed, "the orphaned connections were closed");
    assert.deepStrictEqual((await na.nat.call("p2p_accept")).conns, [], "nothing left waiting");
    await t.stop();
  });

  /** Two controllers on one stub network for World devices; cf: their configs, group raws per device. */
  function ctlPair(W, devs, net, opts = {}) {
    const gid = opts.gid || gidNew();
    return devs.map((D, i) => {
      const cf = { on: true, lan: false, gid, genesis: "ab".repeat(32) }; const conns = new Map(); let id = 0; const node = net.node("n" + i);
      const x = { nat: node.nat, manual: true, group: () => (opts.noGroup && opts.noGroup(i) ? null : { gid, roster: D.roster, raws: opts.raws ? opts.raws(i) : raws(1) }), identity: async () => D.id, conf: () => cf, save: p => Object.assign(cf, p), emit: () => {},
        peers: () => new Set([...conns.values()].map(c => c.session.peer && c.session.peer.kid).filter(Boolean)),
        startOn: (end, role, o) => { const c = D.ps.connect(end, { role, mode: "known", bind: o.bind, hooks: D.hooks }); const k = ++id; conns.set(k, c); c.done.then(() => conns.delete(k)); return c; },
        pairOn: opts.pairOn || (() => Promise.reject(new Error("no"))), joinOn: opts.joinOn || (() => Promise.reject(new Error("no"))), requireAdmin: async () => ({}) };
      return { ctl: L.attach({}, x), cf, conns, node, D };
    });
  }
  const spin = async (cs, until, ms = 8000) => { const t0 = realNow(); let q = 0; while (realNow() - t0 < ms) { for (const c of cs) await c.ctl.tick(); await new Promise(r => setTimeout(r, 2)); if (until()) { if (++q > 15) return true; } else q = 0; } return false; };

  await okA("LAN-10 red team P2P-09: the Labs switch off stops the native side (and a page that loads with it off starts nothing)", async () => {
    const W = World(60000, ["new", "new"]); const net = stubNet(); await PW.setup(W, W.devices);
    const [a] = ctlPair(W, W.devices, net);
    await a.ctl.set(true); assert.ok(a.ctl.test.transport().on);
    a.cf.on = false; a.node.calls.length = 0; await a.ctl.tick();
    assert.ok(!a.ctl.test.transport().on && a.node.calls.includes("p2p_lan_stop"), "stopped once p2p.on went off");
    assert.strictEqual(a.ctl.status().on, false);
    a.ctl.resume(); await new Promise(r => setTimeout(r, 10));
    assert.ok(!a.node.calls.includes("p2p_lan_start"), "resume with the Labs switch off starts nothing");
    a.cf.on = true; a.cf.lan = true; a.ctl.resume(); await new Promise(r => setTimeout(r, 20)); assert.ok(a.ctl.test.transport().on, "both on: it starts");
    a.cf.lan = false; a.ctl.resume(); await new Promise(r => setTimeout(r, 20)); assert.ok(!a.ctl.test.transport().on, "lan off on resume: it stops");
  });

  await okA("LAN-11 red team P2P-12: keys per epoch; a device that missed a rotation (or was removed) can't recognise the others; one that holds its epoch dials it at once whatever the kid order, and they converge", async () => {
    const W = World(61000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices); const net = stubNet();
    Date.now = () => W.T;
    try {
      // the device with the higher kid is the up-to-date one (holds epochs 1 and 2); the other lags at epoch 1
      const [hi, lo] = A.id.kid > B.id.kid ? [0, 1] : [1, 0];
      const cs = ctlPair(W, W.devices, net, { raws: i => (i === hi ? raws(1, 2) : raws(1)) });
      for (let i = 0; i < 4; i++) { W.T += 1000; edit(W, A); edit(W, B); }
      await cs[lo].ctl.set(true);
      await cs[lo].ctl.tick(); await cs[lo].ctl.tick();
      await cs[hi].ctl.set(true);
      const same = () => stable(W.records(A)) === stable(W.records(B));
      await spin([cs[lo], cs[hi]], () => same() && cs[hi].conns.size > 0);
      assert.ok(cs[hi].node.calls.includes("p2p_connect"), "the up-to-date device dialled although its kid sorts later");
      assert.strictEqual(cs[lo].ctl.status().found.length, 0, "the lagging device cannot tell the other is there (it advertises under epoch 2)");
      assert.ok(same(), "converged over the epoch-1 binding");
    } finally { Date.now = realNow; }
  });

  await okA("LAN-12 decision (a): when the device that should dial can't, the other one dials after 20 s", async () => {
    const W = World(62000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices); const net = stubNet();
    let T = realNow(); Date.now = () => T;
    try {
      const cs = ctlPair(W, W.devices, net); const [lo, hi] = A.id.kid < B.id.kid ? [cs[0], cs[1]] : [cs[1], cs[0]];
      lo.node.failConnect = true; // its outgoing connections are blocked
      await lo.ctl.set(true); await hi.ctl.set(true);
      for (let i = 0; i < 10; i++) { await lo.ctl.tick(); await hi.ctl.tick(); }
      assert.ok(!hi.node.calls.includes("p2p_connect"), "the higher kid waits first");
      T += 21000;
      await spin([lo, hi], () => hi.conns.size > 0 && lo.conns.size > 0, 5000);
      assert.ok(hi.node.calls.includes("p2p_connect") && hi.conns.size > 0, "then it dials, and the session opens");
    } finally { Date.now = realNow; }
  });

  await okA("LAN-13 pairing on the network: the code's holder finds the device by its pairing tag (no group key needed) and the psk exchange runs on the connection", async () => {
    const W = World(63000, ["new", "new"]); const [A, B] = await PW.setup(W, W.devices); const net = stubNet();
    let seen = null;
    const pairOn = async (end, psk) => { const s = P.session({ role: "R", mode: "psk", me: A.id, gid: "g", psk, crypto: wc }); seen = { psk }; end.onmessage = async f => { const r = await s.receive(f); r.send.forEach(x => end.send(x)); if (s.state === "open") seen.open = true; }; await new Promise(r => setTimeout(r, 200)); };
    const joinOn = async (end, d) => { const s = P.session({ role: "I", mode: "psk", me: B.id, gid: "g", psk: d.psk, crypto: wc }); end.onmessage = async f => { const r = await s.receive(f); r.send.forEach(x => end.send(x)); }; (await s.start()).forEach(x => end.send(x)); for (let i = 0; i < 200 && s.state !== "open"; i++) await new Promise(r => setTimeout(r, 5)); if (s.state !== "open") throw new Error("not open"); seen.joinerSawKid = s.peer.kid; };
    const cs = ctlPair(W, W.devices, net, { noGroup: i => i === 1, pairOn, joinOn });
    const text = await cs[0].ctl.pairOffer();
    const d = RTC.decodeText(text); assert.strictEqual(d.kind, 5);
    assert.ok(cs[0].node.ptag && /^[0-9a-f]{20}$/.test(cs[0].node.ptag), "the admin advertises a pairing tag while the code is shown");
    assert.strictEqual(cs[0].node.ptag, await L.pairTag(d.psk, cs[0].node.inst));
    assert.notStrictEqual(cs[0].node.ptag, await L.pairTag(new Uint8Array(16), cs[0].node.inst), "another secret gives another tag");
    const pump = setInterval(() => { cs[0].ctl.tick(); }, 3);
    try { await cs[1].ctl.join(d); } finally { clearInterval(pump); }
    assert.ok(seen && seen.open && seen.joinerSawKid === A.id.kid, "the psk exchange ran on the connection, with the device that showed the code");
    assert.deepStrictEqual(Array.from(seen.psk), Array.from(d.psk));
    await cs[0].ctl.stop(); await cs[1].ctl.stop();
  });

  console.log(`p2p-lan.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
