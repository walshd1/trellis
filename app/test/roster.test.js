"use strict";
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
/* node app/test/roster.test.js [seeds] [steps] — the signed roster (lib/roster.js; docs/P2P-MULTIUSER-PLAN.md F-C, CONTRACT.md
   "Signed roster"). RO-01…14: the operations and their role rules, signer precedence, deterministic linearisation (a seeded
   property test: random concurrent operations by several replicas with partial views; every permutation and every
   partition of the same set gives the same roster), invalid and forged operations ignored, bounds, prototype keys. */
const assert = require("node:assert");
const R = require("../lib/roster.js");
const I = require("../js/spaces/identity.js");
const H = require("../lib/hlc.js");

const SEEDS = +(process.argv[2] || 24), STEPS = +(process.argv[3] || 40);
let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const T0 = Date.UTC(2026, 10, 20, 9, 0);
const hlc = (ms, n = "a1") => H.encode(T0 + ms, 0, n);
/* real WebCrypto, memoised (the same op is verified once per process, so many builds stay fast) */
const memo = new Map();
const CRYPTO = {
  async sha256(b) { const k = "h" + Buffer.from(b).toString("base64"); if (!memo.has(k)) memo.set(k, await R.WEBCRYPTO.sha256(b)); return memo.get(k); },
  async verify(p, b, s) { const k = "v" + p + "|" + s + "|" + Buffer.from(b).toString("base64"); if (!memo.has(k)) memo.set(k, await R.WEBCRYPTO.verify(p, b, s)); return memo.get(k); },
};
/** A device or member key: {kid, signPub, dhPub, signer}. */
async function key(noDh) {
  const id = I.create({ store: I.memoryStore() }); const p = await id.get();
  if (!noDh) return { kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, signer: await id.signer() };
  const kp = await globalThis.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const signPub = Buffer.from(await globalThis.crypto.subtle.exportKey("spki", kp.publicKey)).toString("base64"); const kid = await R.fingerprint(signPub);
  return { kid, signPub, signer: { kid, sign: async b => new Uint8Array(await globalThis.crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, b)) } };
}
const sign = (k, f) => R.signOp(Object.assign({ by: k.kid }, f), k.signer, CRYPTO);
const addOp = (k, role, extra = {}) => Object.assign({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role }, extra);
/** A fixed device key (i = 0, 1, ...): P-256 signing and ECDH key pairs whose private scalars come from SHA-256 of a label,
    imported into WebCrypto. The property tests (RO-12, RO-16, RO-18) are seeded, but their outcome also depends on the
    keys: kids order members and op ids hash them. With fresh random keys per run a seed did not replay, and the
    generator's coverage check ("makes revoked ops", RO-16) passed or failed by chance; fixed keys make every run identical. */
async function fixedKey(i) {
  const nc = require("node:crypto"), subtle = globalThis.crypto.subtle; const b64u = b => Buffer.from(b).toString("base64url");
  const pair = async (use, alg, priv) => {
    const d = nc.createHash("sha256").update(`roster.test fixed key ${i} ${use}`).digest(); // a valid P-256 scalar (all but ~2^-32 of values are)
    const ecdh = nc.createECDH("prime256v1"); ecdh.setPrivateKey(d); const pub = ecdh.getPublicKey();
    const jwk = { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) };
    const spki = Buffer.from(await subtle.exportKey("spki", await subtle.importKey("jwk", jwk, alg, true, use === "sign" ? ["verify"] : []))).toString("base64");
    return { spki, key: await subtle.importKey("jwk", Object.assign({ d: b64u(d) }, jwk), alg, false, priv) };
  };
  const s = await pair("sign", { name: "ECDSA", namedCurve: "P-256" }, ["sign"]), dh = await pair("dh", { name: "ECDH", namedCurve: "P-256" }, ["deriveBits"]);
  const kid = await R.fingerprint(s.spki, dh.spki);
  return { kid, signPub: s.spki, dhPub: dh.spki, signer: { kid, sign: async b => new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, s.key, b)) } };
}
let POOL = [];

test("RO-01 a P2P roster: genesis, add, nodes, role, remove with cutoff, rotate; queries", async () => {
  const [adm, d1, d2] = POOL; const ch = "p2p:g1";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "Mine", kind: "p2p" } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "device", { nodes: ["n1"], name: "Laptop", wrap: "w1.abc.def.ghi" }) });
  const a2 = await sign(adm, { ch, parents: [a1.id], at: hlc(2), op: addOp(d2, "device", { nodes: ["n2"] }) });
  const nd = await sign(d1, { ch, parents: [a2.id], at: hlc(3), op: { type: "nodes", kid: d1.kid, add: ["n1b"] } });
  const rm = await sign(adm, { ch, parents: [nd.id], at: hlc(4), op: { type: "remove", kid: d2.kid, cutoff: { n2: 7, nx: 9 } } });
  const rot = await sign(adm, { ch, parents: [rm.id], at: hlc(5), op: { type: "rotate", epoch: 2, wraps: { [d1.kid]: "w1.x.y.z", [d2.kid]: "w1.q.q.q" } } });
  const st = await R.build(ch, [rot, a2, g, rm, nd, a1], { crypto: CRYPTO });
  assert.strictEqual(st.genesis, g.id); assert.strictEqual(st.kind, "p2p"); assert.strictEqual(st.name, "Mine");
  assert.deepStrictEqual(st.order, [g.id, a1.id, a2.id, nd.id, rm.id, rot.id]); assert.strictEqual(st.ignored.size, 0); assert.deepStrictEqual(st.orphans, []);
  assert.strictEqual(st.role(adm.kid), "admin"); assert.strictEqual(st.role(d1.kid), "device"); assert.strictEqual(st.role(d2.kid), null);
  assert.strictEqual(st.isActive(d2.kid), false); assert.strictEqual(st.member(d2.kid).status, "removed");
  assert.strictEqual(st.nodeOwner("n1"), d1.kid); assert.strictEqual(st.nodeOwner("n1b"), d1.kid); assert.strictEqual(st.nodeOwner("n2"), d2.kid); assert.strictEqual(st.nodeOwner("zz"), null);
  assert.strictEqual(st.cutoffFor("n1"), null, "an active key's nodes have no cutoff");
  assert.strictEqual(st.cutoffFor("n2"), 7); assert.strictEqual(st.cutoffFor("zz"), 0, "nobody's node: nothing accepted");
  assert.deepStrictEqual(st.member(d2.kid).cutoff, { n2: 7 }, "a cutoff names only the removed key's nodes");
  assert.strictEqual(st.epoch, 2); assert.strictEqual(st.wrapFor(d1.kid), "w1.x.y.z"); assert.strictEqual(st.wrapFor(d2.kid), null, "no wrap for a removed key");
  assert.strictEqual(st.wrapFor(d1.kid, 1), "w1.abc.def.ghi", "add carries the current epoch's wrap");
  assert.strictEqual(st.member(d1.kid).name, "Laptop");
});

test("RO-02 role rules: a device can't add, re-role, rotate or remove others; removed keys can't act; re-adding a removed kid is ignored", async () => {
  const [adm, d1, d2, d3] = POOL; const ch = "p2p:g2";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p", nodes: [] } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "device", { nodes: ["n1"] }) });
  const a2 = await sign(adm, { ch, parents: [a1.id], at: hlc(2), op: addOp(d2, "device", { nodes: ["n2"] }) });
  const bad = [
    await sign(d1, { ch, parents: [a2.id], at: hlc(3), op: addOp(d3, "device") }),
    await sign(d1, { ch, parents: [a2.id], at: hlc(4), op: { type: "role", kid: d1.kid, role: "admin" } }),
    await sign(d1, { ch, parents: [a2.id], at: hlc(5), op: { type: "remove", kid: d2.kid, cutoff: {} } }),
    await sign(d1, { ch, parents: [a2.id], at: hlc(6), op: { type: "rotate", epoch: 2, wraps: {} } }),
    await sign(d1, { ch, parents: [a2.id], at: hlc(7), op: { type: "nodes", kid: d2.kid, add: ["n9"] } }),
    await sign(adm, { ch, parents: [a2.id], at: hlc(8), op: addOp(d3, "owner") }),
    await sign(adm, { ch, parents: [a2.id], at: hlc(9), op: { type: "rotate", epoch: 3, wraps: {} } }),
    await sign(adm, { ch, parents: [a2.id], at: hlc(10), op: { type: "transfer", to: d1.kid } }),
    await sign(adm, { ch, parents: [a2.id], at: hlc(11), op: addOp(d3, "editor") }),
    await sign(adm, { ch, parents: [a2.id], at: hlc(12), op: { type: "nodes", kid: d1.kid, add: ["n2"] } }),
  ];
  const leave = await sign(d2, { ch, parents: [a2.id], at: hlc(20), op: { type: "remove", kid: d2.kid, cutoff: { n2: 3 } } });
  const after = await sign(d2, { ch, parents: [leave.id], at: hlc(21), op: { type: "nodes", kid: d2.kid, add: ["n7"] } });
  const readd = await sign(adm, { ch, parents: [after.id], at: hlc(22), op: addOp(d2, "device") });
  const st = await R.build(ch, [g, a1, a2, ...bad, leave, after, readd], { crypto: CRYPTO });
  assert.deepStrictEqual(bad.map(o => st.ignored.get(o.id)), ["permission", "permission", "permission", "permission", "permission", "role", "epoch", "permission", "role", "node_taken"]);
  assert.strictEqual(st.applied.has(leave.id), true, "a device may leave (remove itself)");
  assert.strictEqual(st.ignored.get(after.id), "signer"); assert.strictEqual(st.ignored.get(readd.id), "target");
  assert.strictEqual(st.role(d1.kid), "device"); assert.strictEqual(st.epoch, 1); assert.strictEqual(st.member(d3.kid), null);
});

test("RO-03 space roles: owner > admin > editor/commenter/viewer; admins can't touch admins or grant admin; transfer", async () => {
  const [own, adm, ed, vw, x] = POOL; const ch = "space:s1";
  const g = await sign(own, { ch, at: hlc(0), op: { type: "genesis", admin: own.kid, signPub: own.signPub, dhPub: own.dhPub, name: "Team", kind: "space", nodes: ["o1"] } });
  const a = await sign(own, { ch, parents: [g.id], at: hlc(1), op: addOp(adm, "admin", { nodes: ["a1"] }) });
  const b = await sign(adm, { ch, parents: [a.id], at: hlc(2), op: addOp(ed, "editor", { nodes: ["e1"] }) });
  const c = await sign(adm, { ch, parents: [b.id], at: hlc(3), op: addOp(vw, "viewer") });
  const n1 = await sign(adm, { ch, parents: [c.id], at: hlc(4), op: addOp(x, "admin") });
  const n2 = await sign(adm, { ch, parents: [c.id], at: hlc(5), op: { type: "role", kid: ed.kid, role: "admin" } });
  const n3 = await sign(adm, { ch, parents: [c.id], at: hlc(6), op: { type: "remove", kid: own.kid, cutoff: {} } });
  const n4 = await sign(ed, { ch, parents: [c.id], at: hlc(7), op: { type: "role", kid: vw.kid, role: "editor" } });
  const ok1 = await sign(adm, { ch, parents: [c.id], at: hlc(8), op: { type: "role", kid: vw.kid, role: "commenter" } });
  const n5 = await sign(own, { ch, parents: [ok1.id], at: hlc(9), op: { type: "remove", kid: own.kid, cutoff: {} } });
  const tr = await sign(own, { ch, parents: [ok1.id, n1.id, n2.id, n3.id, n4.id, n5.id].sort(), at: hlc(10), op: { type: "transfer", to: adm.kid } });
  const old = await sign(own, { ch, parents: [tr.id], at: hlc(11), op: { type: "role", kid: adm.kid, role: "viewer" } });
  const st = await R.build(ch, [g, a, b, c, n1, n2, n3, n4, ok1, n5, tr, old], { crypto: CRYPTO });
  assert.deepStrictEqual([n1, n2, n3, n4, n5].map(o => st.ignored.get(o.id)), ["permission", "permission", "permission", "permission", "permission"]);
  assert.ok(st.applied.has(ok1.id) && st.applied.has(tr.id));
  assert.strictEqual(st.role(adm.kid), "owner"); assert.strictEqual(st.role(own.kid), "admin"); assert.strictEqual(st.role(vw.kid), "commenter");
  assert.strictEqual(st.ignored.get(old.id), "permission", "after transfer the old owner is an admin and can't demote the owner");
  assert.strictEqual(st.nodeOwner("o1"), own.kid);
  assert.strictEqual([...st.members.values()].filter(m => m.role === "owner").length, 1);
});

test("RO-04 signer precedence: concurrent ops order owner > admin > others before HLC (a backdated admin op still loses to the owner)", async () => {
  const [own, adm, ed] = POOL; const ch = "space:s2";
  const g = await sign(own, { ch, at: hlc(0), op: { type: "genesis", admin: own.kid, signPub: own.signPub, dhPub: own.dhPub, name: "", kind: "space" } });
  const a = await sign(own, { ch, parents: [g.id], at: hlc(1), op: addOp(adm, "admin") });
  const b = await sign(own, { ch, parents: [a.id], at: hlc(2), op: addOp(ed, "editor", { nodes: ["e1"] }) });
  // concurrent, both on b: the admin removes the editor (backdated far into the past), the owner demotes the admin
  const rmEd = await sign(adm, { ch, parents: [b.id], at: hlc(3, "zz"), op: { type: "remove", kid: ed.kid, cutoff: { e1: 1 } } });
  const demote = await sign(own, { ch, parents: [b.id], at: hlc(50), op: { type: "role", kid: adm.kid, role: "viewer" } });
  const st = await R.build(ch, [rmEd, demote, b, a, g], { crypto: CRYPTO });
  assert.ok(st.order.indexOf(demote.id) < st.order.indexOf(rmEd.id));
  // (red team R14-01: the admin held the role in the removal's causal past, so the demotion revokes it rather than the
  // order refusing it; either way the editor stays)
  assert.strictEqual(st.ignored.get(rmEd.id), "revoked"); assert.strictEqual(st.isActive(ed.kid), true);
  // back-dated behind its own parent: ordered as if stamped just past it (red team R14-11; R13-01 ignored it, which locked
  // out rosters written at 089888a with a skewed clock); with the demotion it still loses
  const back = await sign(adm, { ch, parents: [b.id], at: H.encode(1000, 0, "zz"), op: { type: "remove", kid: ed.kid, cutoff: { e1: 1 } } });
  const sb = await R.build(ch, [back, b, a, g], { crypto: CRYPTO }); assert.ok(sb.applied.has(back.id)); assert.strictEqual(sb.isActive(ed.kid), false);
  const sb2 = await R.build(ch, [back, demote, b, a, g], { crypto: CRYPTO }); assert.strictEqual(sb2.ignored.get(back.id), "revoked"); assert.strictEqual(sb2.isActive(ed.kid), true);
  // two admins remove each other concurrently (P2P): both removals apply (red team R14-01; the HLC no longer decides)
  const [p, q, r] = POOL.slice(3); const c2 = "p2p:mutual";
  const g2 = await sign(p, { ch: c2, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aq = await sign(p, { ch: c2, parents: [g2.id], at: hlc(1), op: addOp(q, "admin") });
  const ar = await sign(p, { ch: c2, parents: [aq.id], at: hlc(2), op: addOp(r, "admin") });
  const x1 = await sign(q, { ch: c2, parents: [ar.id], at: hlc(10), op: { type: "remove", kid: r.kid, cutoff: {} } });
  const x2 = await sign(r, { ch: c2, parents: [ar.id], at: hlc(11), op: { type: "remove", kid: q.kid, cutoff: {} } });
  const s2 = await R.build(c2, [x2, x1, ar, aq, g2], { crypto: CRYPTO });
  assert.strictEqual(s2.isActive(q.kid), false); assert.strictEqual(s2.isActive(r.kid), false); assert.ok(s2.applied.has(x1.id) && s2.applied.has(x2.id)); assert.strictEqual(s2.isActive(p.kid), true);
});

test("RO-05 forged and malformed ops: bad signature, wrong id, key not matching its kid, a second genesis are refused when added; an unknown signer's ops wait in the pool (R15-01)", async () => {
  const [adm, d1, d2, mal] = POOL; const ch = "p2p:g5";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "device", { nodes: ["n1"] }) });
  // an op "by" the admin signed with another key
  const forged = await R.signOp({ ch, parents: [a1.id], at: hlc(2), by: adm.kid, op: addOp(mal, "admin") }, mal.signer, CRYPTO);
  const child = await sign(mal, { ch, parents: [forged.id], at: hlc(3), op: { type: "rotate", epoch: 2, wraps: {} } });
  // the right signature over a changed body: the id no longer matches
  const changed = Object.assign({}, a1, { op: Object.assign({}, a1.op, { role: "admin" }) });
  // an add whose kid is not the fingerprint of its keys (claiming d2's kid with mal's keys)
  const badKey = await sign(adm, { ch, parents: [a1.id], at: hlc(4), op: Object.assign(addOp(mal, "device"), { kid: d2.kid }) });
  // an op by a key the roster never saw
  const stranger = await sign(mal, { ch, parents: [a1.id], at: hlc(5), op: { type: "remove", kid: d1.kid, cutoff: {} } });
  // the attacker's own genesis on the same channel (it pins itself as admin)
  const g2 = await sign(mal, { ch, at: hlc(0), op: { type: "genesis", admin: mal.kid, signPub: mal.signPub, dhPub: mal.dhPub, name: "evil", kind: "p2p" } });
  const r = R.create(ch, { genesis: g.id, crypto: CRYPTO });
  const res = await r.add([g, a1, forged, child, changed, badKey, stranger, g2]);
  // red team R15-01: verified when added, never stored when they do not verify
  assert.deepStrictEqual(res.rejected.map(x => x.code).sort(), ["bad_id", "bad_key", "bad_signature", "wrong_genesis"], "forged, changed, a kid that is not its keys' fingerprint, another genesis: refused at once");
  assert.deepStrictEqual(res.pooled.sort(), [child.id, stranger.id].sort(), "ops by a key nobody let in wait in the pool");
  assert.strictEqual(r.size, 2); assert.strictEqual(r.pooled, 2); assert.ok(!r.ops().some(o => o.id === stranger.id || o.id === child.id), "pooled ops are never gossiped");
  assert.deepStrictEqual(r.heads(), [a1.id], "nor counted in heads()");
  const st = await r.build();
  assert.ok(!st.ignored.has(forged.id) && !st.orphans.includes(child.id)); assert.strictEqual(st.genesis, g.id); assert.strictEqual(st.member(mal.kid), null);
  assert.strictEqual(st.isActive(d1.kid), true); assert.strictEqual(st.role(d1.kid), "device");
  const r2 = R.create(ch, { crypto: CRYPTO }); await r2.add([Object.assign({}, a1, { op: Object.assign({}, a1.op, { role: "admin" }) })]);
  assert.deepStrictEqual((await R.create(ch, { crypto: CRYPTO }).add([changed])).rejected.map(x => x.code), ["bad_id"]);
  // without a pinned genesis two candidates are ambiguous: no roster at all
  const amb = await R.build(ch, [g, g2, a1], { crypto: CRYPTO }); assert.strictEqual(amb.genesis, null); assert.strictEqual(amb.members.size, 0);
  // with only the attacker's genesis pinned to the real one, nothing is trusted
  const none = await R.build(ch, [g2], { genesis: g.id, crypto: CRYPTO }); assert.strictEqual(none.genesis, null); assert.strictEqual(none.ignored.get(g.id), "genesis_missing");
});

test("RO-06 shape: wrong channel, version, extra fields, unsorted parents, genesis with parents, empty parents for non-genesis", async () => {
  const [adm, d1] = POOL; const ch = "p2p:g6";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const r = R.create(ch, { crypto: CRYPTO });
  const other = await sign(adm, { ch: "p2p:other", at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const cases = [
    other, Object.assign({}, g, { v: 2 }), Object.assign({}, g, { extra: 1 }), Object.assign({}, g, { op: Object.assign({}, g.op, { extra: 1 }) }),
    Object.assign({}, g, { parents: ["b".repeat(64), "a".repeat(64)] }), Object.assign({}, g, { parents: ["a".repeat(64)] }),
    Object.assign({}, g, { op: addOp(d1, "device") }), Object.assign({}, g, { at: "not-an-hlc" }), Object.assign({}, g, { by: d1.kid }),
    Object.assign({}, g, { op: Object.assign({}, g.op, { kind: "team" }) }), Object.assign({}, g, { op: Object.assign({}, g.op, { type: "nope" }) }),
    "not json", "[1,2]", null, 42,
  ];
  const res = await r.add(cases);
  assert.strictEqual(res.added.length, 0); assert.strictEqual(res.rejected.length, cases.length);
  assert.strictEqual(res.rejected[0].code, "wrong_channel"); assert.strictEqual(res.rejected[1].code, "bad_version");
  assert.throws(() => R.create("bad channel"), e => e.code === "bad_channel");
});

test("RO-07 bounds: 32 parents, 64 KB per op, depth before parsing (a 300,000-deep text neither parses nor overflows), MAX_OPS, MAX_MEMBERS, 32 nodes", async () => {
  const [adm, d1, d2, d3] = POOL; const ch = "p2p:g7";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const parents33 = Array.from({ length: 33 }, (_, i) => i.toString(16).padStart(64, "0"));
  await assert.rejects(R.signOp({ ch, parents: parents33, at: hlc(1), by: adm.kid, op: { type: "rotate", epoch: 2, wraps: {} } }, adm.signer, CRYPTO), e => e.code === "bad_op");
  const p32 = await R.signOp({ ch, parents: parents33.slice(0, 32), at: hlc(1), by: adm.kid, op: { type: "rotate", epoch: 2, wraps: {} } }, adm.signer, CRYPTO);
  assert.strictEqual(p32.parents.length, 32);
  const big = JSON.stringify(Object.assign({}, g, { pad: "x".repeat(70000) }));
  assert.throws(() => R.parseOp(big), e => e.code === "too_large");
  const deep = "[".repeat(300000) + "]".repeat(300000); // (past LIMITS.MAX_CP_BYTES, the largest text read: R15-03)
  assert.throws(() => R.parseOp(deep), e => e.code === "too_large");
  assert.throws(() => R.parseOp("[".repeat(30000) + "]".repeat(30000)), e => e.code === "too_deep", "30,000 deep (under 64 KB): refused before JSON.parse");
  assert.throws(() => R.parseOp('{"v":1,"op":' + "[".repeat(10) + "]".repeat(10) + "}"), e => e.code === "too_deep");
  assert.strictEqual(R.depthOk('{"a":"[[[[[[[[[[[[[["}', 2), true, "brackets inside strings don't count");
  assert.throws(() => R.parseOp(Object.assign({}, g, { op: Object.assign({}, g.op, { name: [[[[[[["x"]]]]]]] }) })), e => e.code === "too_deep" || e.code === "bad_op");
  const nodes33 = Array.from({ length: 33 }, (_, i) => "n" + i);
  await assert.rejects(sign(adm, { ch, parents: [g.id], at: hlc(2), op: addOp(d1, "device", { nodes: nodes33 }) }), e => e.code === "bad_op");
  // MAX_NODES across ops: 30 + 3 > 32 → the second claim is ignored
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(2), op: addOp(d1, "device", { nodes: nodes33.slice(0, 30) }) });
  const more = await sign(d1, { ch, parents: [a1.id], at: hlc(3), op: { type: "nodes", kid: d1.kid, add: ["m1", "m2", "m3"] } });
  const st = await R.build(ch, [g, a1, more], { crypto: CRYPTO }); assert.strictEqual(st.ignored.get(more.id), "nodes");
  // the op and member caps (lowered for the test)
  const L = R.LIMITS, keep = { ops: L.MAX_OPS, mem: L.MAX_MEMBERS };
  try {
    L.MAX_MEMBERS = 3;
    const a2 = await sign(adm, { ch, parents: [a1.id], at: hlc(4), op: addOp(d2, "device") });
    const a3 = await sign(adm, { ch, parents: [a2.id], at: hlc(5), op: addOp(d3, "device") });
    const s2 = await R.build(ch, [g, a1, a2, a3], { crypto: CRYPTO }); assert.strictEqual(s2.ignored.get(a3.id), "members"); assert.strictEqual(s2.members.size, 3);
    L.MAX_OPS = 3;
    const r = R.create(ch, { crypto: CRYPTO }); const res = await r.add([g, a1, a2, a3]);
    assert.deepStrictEqual(res.rejected.map(x => x.code), ["roster_full"]); assert.strictEqual(r.size, 3);
  } finally { L.MAX_OPS = keep.ops; L.MAX_MEMBERS = keep.mem; }
});

test("RO-08 prototype keys: nodes named constructor / valueof are ordinary; __proto__ in a cutoff, wraps or op body is refused; Map state", async () => {
  const [adm, d1] = POOL; const ch = "p2p:g8";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "device", { nodes: ["constructor", "valueof", "tostring"] }) });
  const rm = await sign(adm, { ch, parents: [a1.id], at: hlc(2), op: { type: "remove", kid: d1.kid, cutoff: { constructor: 4 } } });
  const st = await R.build(ch, [g, a1, rm], { crypto: CRYPTO });
  assert.strictEqual(st.nodeOwner("constructor"), d1.kid); assert.strictEqual(st.nodeOwner("hasownproperty"), null);
  assert.strictEqual(st.cutoffFor("constructor"), 4); assert.strictEqual(st.cutoffFor("valueof"), 0); assert.strictEqual(st.cutoffFor("isprototypeof"), 0);
  assert.strictEqual(st.member("__proto__"), null); assert.strictEqual(st.member("constructor"), null); assert.strictEqual(st.role("toString"), null);
  assert.ok(st.members instanceof Map && st.nodes instanceof Map);
  const evilCut = JSON.parse(JSON.stringify(rm).replace('"cutoff":{"constructor":4}', '"cutoff":{"__proto__":{"x":1}}'));
  assert.throws(() => R.parseOp(evilCut), e => e.code === "bad_op");
  assert.throws(() => R.parseOp(JSON.stringify(rm).replace('"cutoff":{"constructor":4}', '"cutoff":{"__proto__":4}')), e => e.code === "bad_op");
  await assert.rejects(sign(adm, { ch, parents: [g.id], at: hlc(3), op: { type: "rotate", epoch: 2, wraps: JSON.parse('{"__proto__":"w1.a.b.c"}') } }), e => e.code === "bad_op");
  assert.throws(() => R.parseOp(JSON.stringify(g).replace('"v":1', '"__proto__":{"v":1},"v":1')), e => e.code === "bad_op");
  assert.strictEqual(({}).x, undefined, "Object.prototype untouched");
});

test("RO-09 cutoff and rotation semantics: unnamed nodes freeze at 0, foreign nodes in a cutoff are ignored, wraps only for active keys, epochs strictly +1", async () => {
  const [adm, d1, d2] = POOL; const ch = "p2p:g9";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "device", { nodes: ["n1", "n1b"] }) });
  const a2 = await sign(adm, { ch, parents: [a1.id], at: hlc(2), op: addOp(d2, "device", { nodes: ["n2"] }) });
  const rm = await sign(adm, { ch, parents: [a2.id], at: hlc(3), op: { type: "remove", kid: d1.kid, cutoff: { n1: 12, n2: 99 } } });
  const r2 = await sign(adm, { ch, parents: [rm.id], at: hlc(4), op: { type: "rotate", epoch: 2, wraps: { [d1.kid]: "w1.a.a.a", [d2.kid]: "w1.b.b.b" } } });
  const r2b = await sign(adm, { ch, parents: [rm.id], at: hlc(5), op: { type: "rotate", epoch: 2, wraps: { [d2.kid]: "w1.c.c.c" } } });
  const r4 = await sign(adm, { ch, parents: [r2.id, r2b.id].sort(), at: hlc(6), op: { type: "rotate", epoch: 4, wraps: {} } });
  const st = await R.build(ch, [g, a1, a2, rm, r2, r2b, r4], { crypto: CRYPTO });
  assert.strictEqual(st.cutoffFor("n1"), 12); assert.strictEqual(st.cutoffFor("n1b"), 0); assert.strictEqual(st.cutoffFor("n2"), null);
  assert.strictEqual(st.epoch, 2); assert.strictEqual(st.wrapFor(d1.kid, 2), null); assert.strictEqual(st.wrapFor(d2.kid, 2), "w1.b.b.b");
  assert.strictEqual(st.ignored.get(r2b.id), "epoch", "the concurrent rotation to the same epoch comes second and is ignored");
  assert.strictEqual(st.ignored.get(r4.id), "epoch");
});

test("RO-10 heads() and incremental adds: a new op names the heads; adding ops one by one (any order) ends where one build does", async () => {
  const [adm, d1, d2] = POOL; const ch = "p2p:g10";
  const r = R.create(ch, { crypto: CRYPTO });
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  await r.add([g]); assert.deepStrictEqual(r.heads(), [g.id]);
  const a1 = await sign(adm, { ch, parents: r.heads(), at: hlc(1), op: addOp(d1, "device", { nodes: ["n1"] }) });
  const a2 = await sign(adm, { ch, parents: r.heads(), at: hlc(2), op: addOp(d2, "device", { nodes: ["n2"] }) });
  await r.add([a1, a2]); assert.deepStrictEqual(r.heads(), [a1.id, a2.id].sort());
  const m = await sign(adm, { ch, parents: r.heads(), at: hlc(3), op: { type: "role", kid: d1.kid, role: "admin" } });
  await r.add([m, m]); assert.deepStrictEqual(r.heads(), [m.id]); assert.strictEqual(r.size, 4);
  const want = (await r.build()).digest();
  const one = R.create(ch, { crypto: CRYPTO });
  for (const op of [m, a2, a1, g]) { await one.add([op]); await one.build(); }
  assert.strictEqual((await one.build()).digest(), want);
  // ops travel as JSON text too
  assert.strictEqual((await R.build(ch, r.ops().map(o => JSON.stringify(o)), { crypto: CRYPTO })).digest(), want);
});

test("RO-11 every permutation of a set of concurrent ops (5! orders) linearises identically", async () => {
  const [own, adm, ed, vw, x, y] = POOL; const ch = "space:perm";
  const g = await sign(own, { ch, at: hlc(0), op: { type: "genesis", admin: own.kid, signPub: own.signPub, dhPub: own.dhPub, name: "", kind: "space", nodes: ["o"] } });
  const a = await sign(own, { ch, parents: [g.id], at: hlc(1), op: addOp(adm, "admin", { nodes: ["a"] }) });
  const conc = [
    await sign(adm, { ch, parents: [a.id], at: hlc(5, "q"), op: addOp(ed, "editor", { nodes: ["e", "x"] }) }),
    await sign(own, { ch, parents: [a.id], at: hlc(5, "r"), op: addOp(x, "viewer", { nodes: ["x"] }) }),
    await sign(own, { ch, parents: [a.id], at: hlc(3), op: { type: "role", kid: adm.kid, role: "editor" } }),
    await sign(adm, { ch, parents: [a.id], at: hlc(2), op: addOp(vw, "viewer") }),
    await sign(y, { ch, parents: [a.id], at: hlc(1), op: addOp(y, "admin") }),
  ];
  const perms = a5 => a5.length <= 1 ? [a5] : a5.flatMap((v, i) => perms([...a5.slice(0, i), ...a5.slice(i + 1)]).map(p => [v, ...p]));
  let want = null, n = 0;
  for (const p of perms(conc)) {
    const d = (await R.build(ch, [...p, a, g], { crypto: CRYPTO })).digest();
    if (want === null) want = d; else assert.strictEqual(d, want); n++;
  }
  assert.strictEqual(n, 120);
  const st = await R.build(ch, [g, a, ...conc], { crypto: CRYPTO });
  assert.strictEqual(st.role(adm.kid), "editor", "the owner's op goes first");
  assert.strictEqual(st.member(ed.kid), null, "after the demotion the admin's add is ignored");
  assert.strictEqual(st.nodeOwner("x"), x.kid);
});

/* ---------- RO-12: seeded property test ---------- */
async function world(seed, o = {}) {
  const r = rng(seed + (o.salt || 0)); const int = (a, b) => a + Math.floor(r() * (b - a + 1)); const pick = a => a[Math.floor(r() * a.length)];
  const kind = seed % 2 ? "space" : "p2p"; const ch = (kind === "space" ? "space:" : "p2p:") + "w" + seed;
  const keys = shuffle(POOL, r).slice(0, 7); const founder = keys[0];
  const genesis = await sign(founder, { ch, at: hlc(0, "g"), op: { type: "genesis", admin: founder.kid, signPub: founder.signPub, dhPub: founder.dhPub, name: "w" + seed, kind, nodes: ["g0"] } });
  const replicas = Array.from({ length: int(2, 4) }, () => ({ r: R.create(ch, { genesis: genesis.id, crypto: CRYPTO }), skew: int(-120000, 120000) }));
  for (const rep of replicas) await rep.r.add([genesis]);
  const all = new Map([[genesis.id, genesis]]); let T = 1000, nodeN = 0;
  const roles = R.ROLES[kind];
  for (let step = 0; step < STEPS; step++) {
    T += int(1, 5000); const rep = pick(replicas);
    if (r() < 0.3) { // gossip: a random part of another replica's ops (maybe without their parents)
      const from = pick(replicas); const ops = from.r.ops().filter(() => r() < 0.6); await rep.r.add(shuffle(ops, r)); continue;
    }
    const st = await rep.r.build(); const signer = r() < (o.removals ? 0.6 : 0.85) ? pick(keys.filter(k => st.isActive(k.kid)).concat(keys.slice(0, 1))) : pick(keys);
    const target = pick(keys); const known = st.members.has(target.kid);
    const at = H.encode(T0 + T + rep.skew, int(0, 3), "r" + replicas.indexOf(rep));
    let op;
    const ch0 = r();
    if (!known || ch0 < 0.25) op = addOp(target, pick(roles), r() < 0.7 ? { nodes: [`n${nodeN++}`, ...(r() < 0.3 ? ["g0"] : [])] } : {});
    else if (ch0 < 0.45) op = { type: "role", kid: target.kid, role: pick(roles) };
    else if (ch0 < 0.6) op = { type: "nodes", kid: target.kid, add: [`n${nodeN++}`, ...(r() < 0.2 ? [`n${int(0, nodeN)}`] : [])].filter((v, i, a) => a.indexOf(v) === i) };
    else if (ch0 < (o.removals ? 0.85 : 0.75)) op = { type: "remove", kid: target.kid, cutoff: Object.fromEntries((st.member(target.kid) || { nodes: [] }).nodes.map(n => [n, int(0, 20)])) };
    else if (ch0 < 0.9) op = { type: "rotate", epoch: st.epoch + (r() < 0.85 ? 1 : 2), wraps: Object.fromEntries(keys.filter(() => r() < 0.5).map(k => [k.kid, "w1.e" + st.epoch + ".x.y"])) };
    else op = { type: "transfer", to: target.kid };
    let parents = rep.r.heads(), at2 = at;
    // R13-01 histories: devices stamp ops past their parents (an HLC) most of the time; a removed or demoted key signs on
    // old parents (its own add or one of its ops), back-dated or not, and its op is gossiped around
    // R14 histories (o.r14): on those old parents the key removes or demotes someone this replica sees active (its remover,
    // often: R14-01), or lets in a fresh key as admin, which may then sign on its own add (R14-02); and clocks stamp the
    // signer's skewed wall clock more often (a roster written at 089888a, R14-11)
    if (o.removals && !st.isActive(signer.kid) && (st.members.has(signer.kid) || o.r14) && r() < 0.8) {
      const mine = [...all.values()].filter(x => x.by === signer.kid || (x.op.type === "add" && x.op.kid === signer.kid));
      if (mine.length) {
        parents = [pick(mine).id];
        const act = keys.filter(k => st.isActive(k.kid) && k.kid !== signer.kid), fresh = keys.filter(k => !st.members.has(k.kid));
        if (o.r14 && r() < 0.6 && act.length) { const t = pick(act); op = r() < 0.75 ? { type: "remove", kid: t.kid, cutoff: {} } : { type: "role", kid: t.kid, role: kind === "space" ? "viewer" : "device" }; }
        else if (o.r14 && r() < 0.5 && fresh.length) op = addOp(pick(fresh), "admin");
      }
    }
    if (o.hlc && r() < (o.r14 ? 0.6 : 0.9)) at2 = R.atAfter(at, parents.map(id => (all.get(id) || { at: "" }).at));
    let op1; try { op1 = await sign(signer, { ch, parents, at: at2, op }); } catch (e) { continue; }
    all.set(op1.id, op1); await rep.r.add([op1]);
  }
  return { ch, kind, genesis, replicas, all: [...all.values()], r };
}
function invariants(st, kind) {
  for (const [n, kid] of st.nodes) { const m = st.members.get(kid); assert.ok(m && m.nodes.has(n), "every node is listed by its owner"); }
  for (const m of st.members.values()) { assert.ok(m.nodes.size <= R.LIMITS.MAX_NODES); for (const n of m.nodes) assert.strictEqual(st.nodes.get(n), m.kid); assert.ok(R.ROLES[kind].includes(m.role)); }
  if (kind === "space" && st.genesis) assert.strictEqual([...st.members.values()].filter(m => m.role === "owner" && m.status === "active").length, 1, "one owner");
  assert.ok(st.epoch >= 1); assert.ok([...st.wraps.keys()].every(e => e <= st.epoch));
  assert.strictEqual(st.order.length + st.orphans.length + [...st.ignored.values()].filter(v => v === "bad_signature" || v === "unknown_signer").length >= st.applied.size, true);
}
test(`RO-12 property: ${SEEDS} seeds × ${STEPS} steps of random concurrent ops on 2-4 replicas; permutations, partitions and gossip all give one roster`, async () => {
  let ops = 0, ignored = 0, applied = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const W = await world(seed);
    const want = (await R.build(W.ch, W.all, { genesis: W.genesis.id, crypto: CRYPTO }));
    invariants(want, W.kind); const d = want.digest();
    ops += W.all.length; ignored += [...want.ignored.values()].length; applied += want.applied.size;
    // with every op present, only descendants of ops signed by keys the roster never names wait (they can never be placed)
    const byId = new Map(W.all.map(o => [o.id, o])); const orph = new Set(want.orphans);
    // (R15-01: an op whose signer nobody let in is never stored: its children wait for it)
    const held = R.create(W.ch, { genesis: W.genesis.id, crypto: CRYPTO }); await held.add(W.all); const heldIds = new Set(held.ops().map(o => o.id));
    for (const id of want.orphans) assert.ok(byId.get(id).parents.some(p => orph.has(p) || !heldIds.has(p)), `seed ${seed}: orphan ${id} descends from an unplaceable op`);
    for (let i = 0; i < 6; i++) assert.strictEqual((await R.build(W.ch, shuffle(W.all, W.r), { genesis: W.genesis.id, crypto: CRYPTO })).digest(), d, `seed ${seed}: permutation ${i}`);
    assert.strictEqual((await R.build(W.ch, W.all.slice().reverse(), { crypto: CRYPTO })).digest(), d, `seed ${seed}: reversed, genesis found unpinned`);
    // partition: random chunks into one instance, building in between (the cache must not keep a stale order)
    const inc = R.create(W.ch, { genesis: W.genesis.id, crypto: CRYPTO }); const sh = shuffle(W.all, W.r);
    for (let i = 0; i < sh.length;) { const n = 1 + Math.floor(W.r() * 7); await inc.add(sh.slice(i, i + n)); i += n; invariants(await inc.build(), W.kind); }
    assert.strictEqual((await inc.build()).digest(), d, `seed ${seed}: partitioned adds`);
    // gossip to a fixed point among the replicas: everyone ends with the same roster
    // (two passes: an op a replica pooled is passed on once a later add let its signer in there, R15-01)
    for (let pass = 0; pass < 2; pass++) for (const a of W.replicas) for (const b of W.replicas) await b.r.add(shuffle(a.r.ops(), W.r));
    for (const rep of W.replicas) { assert.strictEqual(rep.r.size, held.size); assert.strictEqual((await rep.r.build()).digest(), d, `seed ${seed}: replica after gossip`); }
  }
  assert.ok(ignored > SEEDS && applied > SEEDS * 3, `the generator makes both valid and invalid ops (applied ${applied}, ignored ${ignored} of ${ops})`);
});

/* ---------- RO-16/17: red team R13-01, removal and demotion win; an op must follow its parents' HLC ---------- */
/** Ancestors of an op (itself included) over a map of ops. */
function ancestors(byId, id) { const a = new Set(); const stack = [id]; while (stack.length) { const x = stack.pop(); if (a.has(x)) continue; a.add(x); const op = byId.get(x); if (op) op.parents.forEach(p => stack.push(p)); } return a; }
function revokeInvariants(st, byId, seed) {
  const manage = op => ["add", "role", "rotate", "transfer"].includes(op.op.type) || (["remove", "nodes"].includes(op.op.type) && op.op.kid !== op.by);
  // y removes or demotes someone too: removals and demotions that revoke one another in a cycle (two keys removing each other
  // concurrently, or a ring) all apply (red team R14-01; app/test/r14.test.js R14-01, R14-03b pin the exact cases)
  const srcs = new Set(st.revoke.map(rv => rv.op)); const against = y => srcs.has(y.id);
  // a roster that does not settle within LIMITS.MAX_ROUNDS is refused (callers never take it, R14-03): nothing more to check here
  if (st.diverged) return;
  for (const id of st.applied) {
    const op = byId.get(id); if (!op || op.op.type === "genesis") continue;
    // an applied removal: every applied op of the removed key is an ancestor of it, or removes its remover
    if (op.op.type === "remove") { const A = ancestors(byId, id); for (const x of st.applied) { const y = byId.get(x); if (y && y.by === op.op.kid && !A.has(x) && !against(y, op.by) && !(y.op.type === "remove" && y.op.kid === op.op.kid) && op.by !== op.op.kid) assert.fail(`seed ${seed}: a removed key's op concurrent with its removal was applied (${y.op.type})`); } }
    // R14-01: a removal or role change by a key whose add it descends from, and whose removal it does not descend from
    if (op.op.type === "remove" || op.op.type === "role") {
      const A = ancestors(byId, id); const m = st.members.get(op.by);
      assert.ok(m && (A.has(m.addOp) || [...st.applied].some(x => A.has(x) && byId.get(x).op.type === "add" && byId.get(x).op.kid === op.by)), `seed ${seed}: a ${op.op.type} by a key not in its causal past was applied`);
      for (const x of st.applied) { const y = byId.get(x); if (y && y.op.type === "remove" && y.op.kid === op.by && x !== id && A.has(x)) assert.fail(`seed ${seed}: a ${op.op.type} after its signer's removal was applied`); }
    }
  }
  for (const rv of st.revoke) if (!rv.all) { const A = ancestors(byId, rv.op); for (const x of st.applied) { const y = byId.get(x); if (y && y.by === rv.kid && manage(y) && !A.has(x) && !against(y, byId.get(rv.op).by)) assert.fail(`seed ${seed}: a demoted key's concurrent management op was applied (${y.op.type})`); } }
  // R14-02: an op is revoked only by a removal or demotion that applies in the end (never by one that was revoked itself)
  for (const [x, why] of st.ignored) {
    if (why !== "revoked") continue; const y = byId.get(x);
    assert.ok(st.revoke.some(rv => rv.kid === y.by && !ancestors(byId, rv.op).has(x) && (rv.all || manage(y))), `seed ${seed}: an op revoked by no removal or demotion that applies (${y.op.type})`);
  }
  // every wrap of a rotation goes to a member whose add the rotation descends from
  for (const [e, w] of st.wraps) { if (e === 1) continue; const A = ancestors(byId, st.epochOps.get(e)); for (const k of w.keys()) assert.ok(A.has(st.members.get(k).addOp), `seed ${seed}: epoch ${e} wrapped to a key added concurrently`); }
}
for (const [tid, o14] of [["RO-16", null], ["RO-18", { r14: true, salt: 104729 }]]) test(`${tid} property (R13-01${o14 ? ", R14-01/02/11" : ""}): ${SEEDS} seeds of concurrent histories with removals, demotions and stale signers on old parents${o14 ? " (removed keys remove their removers and let in keys that remove them; skewed clocks)" : ""}; a removed key's concurrent ops never apply unless they remove the remover; every permutation gives one roster`, async () => {
  let revoked = 0, at = 0, removals = 0, mutual = 0, diverged = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const W = await world(seed, Object.assign({ hlc: true, removals: true, salt: 7919 }, o14 || {}));
    const byId = new Map(W.all.map(o => [o.id, o]));
    const want = await R.build(W.ch, W.all, { genesis: W.genesis.id, crypto: CRYPTO }); const d = want.digest();
    invariants(want, W.kind); revokeInvariants(want, byId, seed);
    revoked += [...want.ignored.values()].filter(v => v === "revoked").length;
    // stamped no later than a parent (R14-11: ordered just past it, no longer ignored)
    at += W.all.filter(o => o.parents.some(p => byId.has(p) && !(o.at > byId.get(p).at))).length;
    removals += [...want.applied].filter(id => byId.get(id).op.type === "remove").length;
    mutual += [...want.applied].filter(id => { const y = byId.get(id); return y.op.type === "remove" && want.members.get(y.by) && want.members.get(y.by).status === "removed"; }).length; if (want.diverged) diverged++;
    for (let i = 0; i < 8; i++) assert.strictEqual((await R.build(W.ch, shuffle(W.all, W.r), { genesis: W.genesis.id, crypto: CRYPTO })).digest(), d, `seed ${seed}: permutation ${i}`);
    const inc = R.create(W.ch, { genesis: W.genesis.id, crypto: CRYPTO }); const sh = shuffle(W.all, W.r);
    for (let i = 0; i < sh.length;) { const n = 1 + Math.floor(W.r() * 5); await inc.add(sh.slice(i, i + n)); i += n; const s1 = await inc.build(); invariants(s1, W.kind); revokeInvariants(s1, byId, seed); }
    assert.strictEqual((await inc.build()).digest(), d, `seed ${seed}: partitioned adds`);
    for (const a of W.replicas) for (const b of W.replicas) await b.r.add(shuffle(a.r.ops(), W.r));
    for (const a of W.replicas) for (const b of W.replicas) await b.r.add(shuffle(a.r.ops(), W.r)); // (a second pass: ops pooled until their signer's add came, R15-01)
    for (const rep of W.replicas) assert.strictEqual((await rep.r.build()).digest(), d, `seed ${seed}: replica after gossip`);
  }
  assert.ok(revoked > 0 && removals > SEEDS / 2 && at > 0, `the generator makes revoked (${revoked}), back-dated (${at}) ops and removals (${removals})`);
  if (o14) assert.ok(mutual > 0, `the generator makes removals by keys removed in the end (${mutual})`);
  assert.ok(diverged <= Math.max(1, SEEDS / 10), `rosters that do not settle stay rare even in these hostile histories (${diverged} of ${SEEDS})`);
});

test("RO-17 (R13-01) a removed admin's (or P2P device's) add on old parents, back-dated or not, is ignored; a rotation never wraps to a key added concurrently; a demoted admin's concurrent add is ignored", async () => {
  const [own, adm, ed, z, p, q, d] = POOL; const ch = "space:r1301";
  const g = await sign(own, { ch, at: hlc(0), op: { type: "genesis", admin: own.kid, signPub: own.signPub, dhPub: own.dhPub, name: "", kind: "space" } });
  const addA = await sign(own, { ch, parents: [g.id], at: hlc(1), op: addOp(adm, "admin") });
  const addE = await sign(adm, { ch, parents: [addA.id], at: hlc(2), op: addOp(ed, "editor") });
  const rmA = await sign(own, { ch, parents: [addE.id], at: hlc(3), op: { type: "remove", kid: adm.kid, cutoff: {} } });
  const rot = await sign(own, { ch, parents: [rmA.id], at: hlc(4), op: { type: "rotate", epoch: 2, wraps: { [own.kid]: "w1.a.b.c", [ed.kid]: "w1.a.b.d" } } });
  const backZ = await sign(adm, { ch, parents: [addA.id], at: H.encode(1000, 0, "zz"), op: addOp(z, "editor", { nodes: ["zz9"] }) });
  const fwdZ = await sign(adm, { ch, parents: [addA.id], at: hlc(1, "zz9"), op: addOp(z, "editor", { nodes: ["zz9"] }) });
  for (const atk of [backZ, fwdZ]) {
    const st = await R.build(ch, [g, addA, addE, rmA, rot, atk], { crypto: CRYPTO });
    assert.strictEqual(st.member(z.kid), null, "the removed admin's add is not applied"); assert.ok(["at", "revoked"].includes(st.ignored.get(atk.id)), st.ignored.get(atk.id));
    assert.strictEqual(st.role(ed.kid), "editor", "its add before the removal stays");
    // the owner's next rotation (parents: every head, the injected op included) wraps to nobody added concurrently
    const rot3 = await sign(own, { ch, parents: [rot.id, atk.id], at: hlc(9), op: { type: "rotate", epoch: 3, wraps: { [own.kid]: "w1.x.y.z", [z.kid]: "w1.x.y.q" } } });
    const s3 = await R.build(ch, [g, addA, addE, rmA, rot, atk, rot3], { crypto: CRYPTO });
    assert.strictEqual(s3.epoch, 3); assert.strictEqual(s3.wrapFor(z.kid, 3), null);
  }
  // an add concurrent with a rotation (not its ancestor) gets no wrap of that epoch
  const addQ = await sign(own, { ch, parents: [rmA.id], at: hlc(5), op: addOp(q, "viewer") });
  const rotQ = await sign(own, { ch, parents: [rmA.id], at: hlc(6), op: { type: "rotate", epoch: 2, wraps: { [own.kid]: "w1.a.b.c", [q.kid]: "w1.q.q.q" } } });
  const sq = await R.build(ch, [g, addA, addE, rmA, addQ, rotQ], { crypto: CRYPTO });
  assert.strictEqual(sq.role(q.kid), "viewer"); assert.strictEqual(sq.wrapFor(q.kid, 2), null);
  // a demoted admin's concurrent add is ignored (revoked)
  const dem = await sign(own, { ch, parents: [addE.id], at: hlc(3), op: { type: "role", kid: adm.kid, role: "viewer" } });
  const late = await sign(adm, { ch, parents: [addE.id], at: hlc(2, "zzz"), op: addOp(d, "viewer") });
  const sd = await R.build(ch, [g, addA, addE, dem, late], { crypto: CRYPTO });
  assert.strictEqual(sd.member(d.kid), null); assert.strictEqual(sd.role(adm.kid), "viewer");
  // P2P (R13-01b): the removed device's add on its own add, back-dated and forward-dated
  const c2 = "p2p:r1301b";
  const g2 = await sign(p, { ch: c2, at: hlc(0), op: { type: "genesis", admin: p.kid, signPub: p.signPub, dhPub: p.dhPub, name: "", kind: "p2p" } });
  const aq = await sign(p, { ch: c2, parents: [g2.id], at: hlc(1), op: addOp(q, "admin") });
  const ad = await sign(p, { ch: c2, parents: [aq.id], at: hlc(2), op: addOp(d, "admin") });
  const nq = await sign(q, { ch: c2, parents: [ad.id], at: hlc(3), op: { type: "nodes", kid: q.kid, add: ["qn"] } });
  const rmD = await sign(p, { ch: c2, parents: [nq.id], at: hlc(4), op: { type: "remove", kid: d.kid, cutoff: {} } });
  for (const at of [H.encode(1000, 0, "zz"), hlc(2, "zzz")]) {
    const bz = await sign(d, { ch: c2, parents: [ad.id], at, op: addOp(z, "admin") });
    const s2 = await R.build(c2, [g2, aq, ad, nq, rmD, bz], { crypto: CRYPTO });
    assert.strictEqual(s2.member(z.kid), null, "P2P: the removed device's add is not applied");
  }
  // atAfter: an HLC past every parent's
  assert.strictEqual(R.atAfter(hlc(9, "a"), [hlc(3), hlc(5)]), hlc(9, "a"));
  assert.ok(R.atAfter(hlc(1, "a"), [hlc(5, "zz")]) > hlc(5, "zz"));
});

test("RO-13 signatures interoperate with node:crypto (what the server will use): ECDSA P-256, IEEE P1363", async () => {
  const nc = require("node:crypto"); const [adm] = POOL; const ch = "p2p:nc";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "", kind: "p2p" } });
  const pk = nc.createPublicKey({ key: Buffer.from(adm.signPub, "base64"), format: "der", type: "spki" });
  assert.strictEqual(nc.verify("sha256", Buffer.from(R.SIG_PREFIX + g.id), { key: pk, dsaEncoding: "ieee-p1363" }, Buffer.from(g.sig, "base64")), true);
  assert.strictEqual(nc.createHash("sha256").update(R.canon({ v: g.v, ch: g.ch, parents: g.parents, at: g.at, by: g.by, op: g.op })).digest("hex"), g.id);
  const NODE = { sha256: b => new Uint8Array(nc.createHash("sha256").update(b).digest()), verify: (p, b, s) => nc.verify("sha256", Buffer.from(b), { key: nc.createPublicKey({ key: Buffer.from(p, "base64"), format: "der", type: "spki" }), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64")) };
  const st = await R.build(ch, [g], { crypto: NODE }); assert.strictEqual(st.genesis, g.id);
});

test("RO-14 signing-only keys (a P2P admin key without ECDH): kid = fingerprint(signPub)", async () => {
  const k = await key(true); const ch = "p2p:solo";
  const g = await sign(k, { ch, at: hlc(0), op: { type: "genesis", admin: k.kid, signPub: k.signPub, name: "", kind: "p2p" } });
  const st = await R.build(ch, [g], { crypto: CRYPTO }); assert.strictEqual(st.role(k.kid), "admin"); assert.strictEqual(st.member(k.kid).dhPub, null);
});

test("RO-15 the server's vendored copy is the lib (run `cd server && node scripts/vendor.js ../app` after editing it); it loads in plain Node", async () => {
  const fs = require("node:fs"), path = require("node:path");
  const vend = path.join(__dirname, "..", "..", "server", "vendor", "roster.js");
  if (!fs.existsSync(vend)) { return skip("roster.test.js", "no server/ checkout"); }
  assert.strictEqual(fs.readFileSync(vend, "utf8").replace(/^\/\*[^\n]*\*\/\n/, ""), fs.readFileSync(path.join(__dirname, "..", "lib", "roster.js"), "utf8"));
  const V = require(vend); assert.deepStrictEqual(Object.keys(V).sort(), Object.keys(R).sort());
});

test("RO-19 (fuzzing) a copy of a genuine op with a bad signature never holds the genuine op back: after it in one add(), or pooled before it", async () => {
  const [adm, d1, d2] = POOL; const ch = "p2p:g19";
  const g = await sign(adm, { ch, at: hlc(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "G", kind: "p2p" } });
  const a1 = await sign(adm, { ch, parents: [g.id], at: hlc(1), op: addOp(d1, "admin", { nodes: ["n1"] }) });
  const a2 = await sign(d1, { ch, parents: [a1.id], at: hlc(2), op: addOp(d2, "device", { nodes: ["n2"] }) });
  const rm = await sign(d1, { ch, parents: [a2.id], at: hlc(3), op: { type: "remove", kid: d2.kid, cutoff: { n2: 1 } } });
  const fake = Object.assign({}, rm, { sig: a1.sig }); // the removal's body, someone else's signature
  const r1 = R.create(ch, { genesis: g.id, crypto: CRYPTO });
  const res = await r1.add([g, a1, a2, rm, fake]);
  assert.ok(res.added.includes(rm.id), "the genuine removal is stored: " + JSON.stringify(res));
  assert.strictEqual((await r1.build()).isActive(d2.kid), false, "and applies");
  const r2 = R.create(ch, { genesis: g.id, crypto: CRYPTO });
  await r2.add([fake]); // pooled: its signer is not known yet
  await r2.add([g, a1, a2, rm]);
  assert.ok(r2.has(rm.id), "the genuine removal arriving after a pooled forgery is stored");
  assert.strictEqual((await r2.build()).isActive(d2.kid), false, "and applies");
});

(async () => {
  POOL = await Promise.all(Array.from({ length: 10 }, (_, i) => fixedKey(i)));
  for (const [name, fn] of queue) {
    const t = Date.now();
    try { await fn(); passed++; console.log("  ok  ", name, `(${Date.now() - t} ms)`); }
    catch (e) { failed++; console.log("  FAIL", name, "\n", e && e.stack || e); }
  }
  console.log(`\nroster: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
