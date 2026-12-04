/* Fuzz target "device-auth": lib/device-auth.js — the pairing box (seal / open), unb64u, publicId and credential on
 * tampered input. Two real pairing key pairs and one sealed box are made once; each input tampers with the box, the
 * request context, the other side's public key or a base64url string.
 * Inputs {k, part} (k seeds the tampering); generated.
 * Properties: open() returns the sealed object only for the untampered box and context, and otherwise throws a plain Error
 * (never a TypeError, never another object); unb64u throws a plain Error or gives bytes that b64u writes back the same;
 * publicId / credential give the documented formats or throw a plain Error.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const DA = require("../../../app/lib/device-auth.js");
const M = require("../lib/mutate.js");
const { rngFor } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

let READY = null;
/** Two key pairs, a request context and a box sealed by the new device for the existing one. */
async function setup() {
  const n = await DA.keyPair(), a = await DA.keyPair();
  const ctx = { id: "req_" + DA.nonce().slice(0, 16), pubN: n.pub, pubA: a.pub, nonceN: DA.nonce(), nonceA: DA.nonce() };
  const obj = { deviceId: "d1", name: "Phone", key: DA.b64u(new Uint8Array(32).fill(7)) };
  const box = await DA.seal(n.priv, a.pub, ctx, obj);
  const got = await DA.open(a.priv, n.pub, ctx, box);
  if (JSON.stringify(got) !== JSON.stringify(obj)) throw new Error("fuzz harness: the genuine box does not open");
  return { n, a, ctx, obj, box };
}
const PARTS = ["box", "ctx", "pub", "b64", "guid"];

module.exports = {
  ci: 400,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), part: rng.pick(PARTS) }; },
  async run(x) {
    READY = READY || setup();
    const S = await READY, rng = rngFor(x.k, "device-auth", 0);
    if (x.part === "b64" || x.part === "guid") {
      const s = M.mutateText(rng, rng.chance(0.5) ? S.box.ct : DA.newGuid(), [S.ctx.pubN, S.box.iv]);
      let u;
      try { u = DA.unb64u(s); } catch (e) { assert(e instanceof Error && e.name === "Error", "unb64u throws a plain Error: " + e.name); return; }
      assert(u instanceof Uint8Array, "unb64u gives bytes");
      if (x.part === "guid") {
        const id = await DA.publicId(s); assert(/^[A-Za-z0-9_-]{22}$/.test(id), "publicId is 22 base64url characters");
        const c = await DA.credential(s, new Uint8Array(32).fill(1)); assert(/^tdv_[A-Za-z0-9_-]{43}$/.test(c), "credential format");
      }
      return;
    }
    let box = S.box, ctx = S.ctx, pub = S.n.pub;
    if (x.part === "box") box = M.mutateValue(rng, JSON.parse(JSON.stringify(box)), [S.box.ct, S.box.iv]);
    if (x.part === "ctx") ctx = M.mutateValue(rng, Object.assign({}, ctx), [S.ctx.pubN, S.ctx.pubA]);
    if (x.part === "pub") pub = rng.chance(0.5) ? M.mutateText(rng, pub, [S.a.pub]) : M.nastyValue(rng);
    const same = JSON.stringify(box) === JSON.stringify(S.box) && JSON.stringify(ctx) === JSON.stringify(S.ctx) && pub === S.n.pub;
    let got;
    try { got = await DA.open(S.a.priv, pub, ctx, box); }
    catch (e) {
      assert(!same, "the genuine box opens");
      assert(e instanceof Error && e.name === "Error", `open() of a tampered box throws a plain Error, not ${e && e.name}: ${e && e.message}`);
      return;
    }
    // a context change that does not reach the key or the associated data (an extra key) may still open: same object only
    assert(JSON.stringify(got) === JSON.stringify(S.obj), "open() never gives another object");
  },
};
