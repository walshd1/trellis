/* Fuzz target "roster": lib/roster.js — the signed, hash-linked roster of a P2P group or E2E space. A real roster (four
 * keys from js/spaces/identity.js: genesis, adds, a role change, nodes, a removal with cutoffs, a rotation) is signed once
 * with WebCrypto; each input then forges one of its ops (a mutated field, id, signature or parent; or mutated JSON text
 * through parseOp) and rebuilds the roster from every op in a shuffled order.
 * Inputs {iter, k} (k seeds the forgery); generated (the ops are made asynchronously at start-up, so mutations happen in run()).
 * Properties: never throws anything but the roster's own {code, message}; a forged op is never applied — the roster with
 * it equals the roster without it (state digest), and adding it next to the genuine op changes nothing; the order of the
 * ops does not change the roster.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const R = require("../../../app/lib/roster.js");
const I = require("../../../app/js/spaces/identity.js");
const H = require("../../../app/lib/hlc.js");
const M = require("../lib/mutate.js");
const { rngFor } = require("../lib/rng.js");
const { assert, PropertyError } = require("../lib/check.js");

const CH = "p2p:fuzz1", T0 = Date.UTC(2026, 10, 20, 9, 0);
const memo = new Map();
/** WebCrypto, memoised: the genuine ops verify once per process. */
const CRYPTO = {
  async sha256(b) { const k = "h" + Buffer.from(b).toString("base64"); if (!memo.has(k)) memo.set(k, await R.WEBCRYPTO.sha256(b)); return memo.get(k); },
  async verify(p, b, s) { const k = "v" + p + "|" + s + "|" + Buffer.from(b).toString("base64"); if (!memo.has(k)) { if (memo.size > 50000) memo.clear(); memo.set(k, await R.WEBCRYPTO.verify(p, b, s)); } return memo.get(k); },
};
/** Four keys and a signed roster history over them. */
async function history() {
  const keys = [];
  for (let i = 0; i < 4; i++) { const id = I.create({ store: I.memoryStore() }); const p = await id.get(); keys.push({ kid: p.kid, signPub: p.signPub, dhPub: p.dhPub, signer: await id.signer() }); }
  const [adm, d1, d2, d3] = keys, at = n => H.encode(T0 + n * 1000, 0, "a1");
  const sign = (k, f) => R.signOp(Object.assign({ by: k.kid, ch: CH }, f), k.signer, CRYPTO);
  const add = (k, role, extra) => Object.assign({ type: "add", kid: k.kid, signPub: k.signPub, dhPub: k.dhPub, role }, extra || {});
  const g = await sign(adm, { at: at(0), op: { type: "genesis", admin: adm.kid, signPub: adm.signPub, dhPub: adm.dhPub, name: "Fuzz", kind: "p2p" } });
  const a1 = await sign(adm, { parents: [g.id], at: at(1), op: add(d1, "admin", { nodes: ["n1"], name: "Laptop", wrap: "w1.abc.def.ghi" }) });
  const a2 = await sign(d1, { parents: [a1.id], at: at(2), op: add(d2, "device", { nodes: ["n2"] }) });
  const a3 = await sign(adm, { parents: [a1.id], at: at(3), op: add(d3, "device", { nodes: ["n3"] }) });
  const nd = await sign(d2, { parents: [a2.id], at: at(4), op: { type: "nodes", kid: d2.kid, add: ["n2b"] } });
  const ro = await sign(adm, { parents: [nd.id, a3.id], at: at(5), op: { type: "role", kid: d2.kid, role: "admin" } });
  const rm = await sign(d1, { parents: [ro.id], at: at(6), op: { type: "remove", kid: d3.kid, cutoff: { n3: 7, nx: 9 } } });
  const rot = await sign(adm, { parents: [rm.id], at: at(7), op: { type: "rotate", epoch: 2, wraps: { [d1.kid]: "w1.x.y.z", [d2.kid]: "w1.q.q.q" } } });
  const ops = [g, a1, a2, a3, nd, ro, rm, rot];
  const st = await R.build(CH, ops, { crypto: CRYPTO });
  if (st.applied.size !== ops.length) throw new PropertyError("the genuine roster history does not apply: " + JSON.stringify([...st.ignored]));
  return ops;
}
let READY = null;
const shuffle = (rng, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** The roster's digest from ops (in the given order); a roster error thrown as {code} counts as "refused". */
async function digest(ops) { const st = await R.build(CH, ops, { crypto: CRYPTO }); return st.digest(); }

module.exports = {
  ci: 150,
  timeoutMs: 20000,
  corpus: () => [],
  generate(rng, c, Mu, iter) { return { iter, k: rng.int(2 ** 31) }; },
  allowed: e => !!e && typeof e === "object" && typeof e.code === "string" && typeof e.message === "string" && !(e instanceof Error && /TypeError|RangeError/.test(e.name)),
  async run(x) {
    // a roster error while signing the genuine history is a broken harness, not an allowed refusal
    READY = READY || history().catch(e => { throw e instanceof PropertyError ? e : new PropertyError("roster history: " + JSON.stringify(e)); });
    const ops = await READY;
    const rng = rngFor(x.k, "roster-forge", x.iter);
    const i = rng.int(ops.length), orig = ops[i];
    let forged;
    if (rng.chance(0.25)) {
      const text = M.mutateText(rng, JSON.stringify(orig), ops.map(o => JSON.stringify(o)));
      try { forged = R.parseOp(text); } catch (e) { if (e && typeof e.code === "string") return; throw e; }
    } else {
      const o = JSON.parse(JSON.stringify(orig));
      const what = rng.int(4);
      if (what === 0) forged = M.mutateValue(rng, o, ops.map(p => p.id));
      else if (what === 1) { o.op = M.mutateValue(rng, o.op, ops.map(p => p.op.kid || "")); forged = o; }
      else if (what === 2) { o.sig = rng.chance(0.5) ? rng.pick(ops).sig : M.mutateText(rng, o.sig, []); forged = o; }
      else { o.parents = rng.chance(0.5) ? [rng.pick(ops).id] : []; o.at = rng.chance(0.5) ? o.at : H.encode(T0 + rng.int(1e7), 0, "a1"); forged = o; }
    }
    // a mutation can turn the op into its JSON text, which add() reads as the op itself: compare what add() would see
    if (typeof forged === "string") { try { forged = R.parseOp(forged); } catch (e) { if (e && typeof e.code === "string") return; throw e; } }
    // the same signature bytes in another base64 spelling (no padding) are the genuine op, not a forgery
    const norm = o => (o && typeof o === "object" && typeof o.sig === "string" ? Object.assign({}, o, { sig: Buffer.from(o.sig, "base64").toString("base64") }) : o);
    if (!forged || R.canon(norm(forged)) === R.canon(norm(orig))) return;
    const others = ops.filter((_, k) => k !== i);
    const without = await digest(shuffle(rng, others));
    const withForged = await digest(shuffle(rng, others.concat([forged])));
    assert(withForged === without, `a forged op changed the roster (op ${i}, ${orig.op.type})`);
    const all = await digest(shuffle(rng, ops.concat([forged])));
    assert(all === (module.exports._full = module.exports._full || await digest(ops)), "a forged op next to the genuine one changed the roster");
  },
};
