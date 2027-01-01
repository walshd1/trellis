"use strict";
/* Proof of work (package p-edge; src/edge-abuse.js challenge / verifyPow, GET /v1/abuse/challenge,
   app/js/security/pow-solve.js).
   PW-01  round trip over HTTP: a challenge, solved, accepted once; replay, another address, another kind, a tampered or
          expired challenge and too little work are refused
   PW-02  "load" mode asks only from an address half-way to its limit or under load; difficulty rises with load; noPow
   PW-03  the app helper (SubtleCrypto, loaded in a VM) solves a real server challenge
   PW-04  the app helper's withPow retries once with the X-Trellis-Pow header after a pow_required answer
   PW-05  the challenge route: GET only, a known kind, its own rate limit; absent while proof of work is off
   PW-06  in a cluster every node accepts a challenge another node issued (key from the node token)
   Run: cd server && node --test test/abuse-pow.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { start, get } = require("./edge-helpers");
const { edgeConfig } = require("../src/edge-config");
const A = require("../src/edge-abuse");

const POW = { TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_POW: "always", TRELLIS_SYNC_ABUSE_POW_BITS: "10" };
function mk(env, t = { now: Date.UTC(2026, 11, 4, 12) }, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p-pow-"));
  const a = A.createAbuse({ config: Object.assign(edgeConfig(env), extra), dataDir: dir, clock: () => new Date(t.now) });
  return { a, t, dir, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
/** The app helper in a VM with the browser globals it uses (SubtleCrypto from Node's webcrypto). */
function appHelper(fetchImpl = null) {
  const src = fs.readFileSync(path.join(__dirname, "../../app/js/security/pow-solve.js"), "utf8");
  const ctx = vm.createContext({ TrellisInbound: require("../../app/lib/inbound.js"), crypto: crypto.webcrypto, TextEncoder, setTimeout, Response, fetch: fetchImpl, LX: (k, fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)), Math, Number, String, Uint8Array, Promise, Error, encodeURIComponent });
  vm.runInContext(src + "\nthis.TrellisPow = TrellisPow;", ctx);
  return ctx.TrellisPow;
}

test("PW-01 round trip over HTTP and every refusal", async () => {
  const h = await start(POW);
  try {
    const r = await get(h, "/v1/abuse/challenge?kind=signup");
    assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store");
    const ch = JSON.parse(r.text);
    assert.equal(ch.bits, 10); assert.equal(ch.alg, "sha256-leading-zero-bits"); assert.match(ch.challenge, /^v1\.signup\.10\.\d+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{32}$/);
    const ab = h.app.edge.abuse;
    const ip = "127.0.0.1";
    const without = ab.check("signup", { ip, email: "a@good.example" });
    assert.equal(without.action, "delay"); assert.equal(without.reason, "pow_required"); assert.ok(without.challenge.challenge);
    const sol = A.solvePow(ch.challenge, ch.bits);
    assert.equal(ab.check("signin", { ip, pow: sol }).action, "allow", "signin is not a proof-of-work kind by default");
    assert.equal(ab.verifyPow("signin", ip, sol), "pow_invalid", "another kind");
    assert.equal(ab.verifyPow("signup", "192.0.2.1", sol), "pow_invalid", "another address");
    const ok = ab.check("signup", { ip, email: "a@good.example", pow: sol });
    assert.equal(ok.action, "allow", JSON.stringify(ok));
    const again = ab.check("signup", { ip, email: "b@good.example", pow: sol });
    assert.equal(again.reason, "pow_invalid", "single use"); assert.ok(again.challenge, "a fresh challenge comes with the refusal");
    const parts = ch.challenge.split("."); parts[2] = "1";
    assert.equal(ab.verifyPow("signup", ip, A.solvePow(parts.join("."), 1)), "pow_invalid", "tampered difficulty");
    const c2 = ab.challenge("signup", ip);
    let weak = null; for (let i = 0; i < 1e6 && !weak; i++) if (A.zeroBits(crypto.createHash("sha256").update(c2.challenge + ":" + i).digest()) < c2.bits) weak = c2.challenge + ":" + i;
    assert.equal(ab.verifyPow("signup", ip, weak), "pow_invalid", "too little work");
    assert.equal(ab.verifyPow("signup", ip, "garbage"), "pow_invalid");
    assert.equal(ab.verifyPow("signup", ip, ""), "pow_required");
    assert.equal(ab.verifyPow("signup", ip, "x".repeat(400)), "pow_required");
    const c3 = ab.challenge("signup", ip); const s3 = A.solvePow(c3.challenge, c3.bits);
    h.tick(5 * 60000 + 1);
    assert.equal(ab.verifyPow("signup", ip, s3), "pow_invalid", "expired after 5 minutes");
    assert.ok(ab.stats().pow.solved >= 1 && ab.stats().pow.failed >= 5);
  } finally { await h.close(); }
});

test("PW-02 load mode and rising difficulty", () => {
  const x = mk({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_POW: "load", TRELLIS_SYNC_ABUSE_POW_BITS: "8", TRELLIS_SYNC_ABUSE_LIMITS: "signup:10/100/3600" });
  try {
    const ip = "198.51.100.1";
    for (let i = 0; i < 5; i++) assert.equal(x.a.check("signup", { ip }).action, "allow", "under half of the limit: no challenge");
    const v = x.a.check("signup", { ip });
    assert.equal(v.reason, "pow_required"); assert.equal(v.challenge.bits, 10, "base 8 + 2 for an address half-way to its limit");
    assert.equal(x.a.check("signup", { ip, noPow: true }).action, "allow", "noPow: a plain form gets limits only");
    const fresh = x.a.challenge("signup", "203.0.113.5"); assert.equal(fresh.bits, 8);
    for (let i = 0; i < 120; i++) x.a.challenge("signup", "203.0.113." + (i % 200));
    assert.equal(x.a.challenge("signup", "203.0.113.9").bits, 8 + 3, "~120 challenges a minute: +3 bits (log2 of 120/30, rounded up)");
    assert.equal(x.a.check("signup", { ip: "192.0.2.77" }).reason, "pow_required", "under load everyone is asked");
    x.t.now += 61000;
    assert.equal(x.a.challenge("signup", "203.0.113.9").bits, 8, "the load slid out of the minute");
    assert.throws(() => x.a.challenge("nope", ip), /unknown kind/);
  } finally { x.done(); }
});

test("PW-03 the app helper solves a real server challenge", async () => {
  const x = mk({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_POW: "always", TRELLIS_SYNC_ABUSE_POW_BITS: "12" });
  try {
    const P = appHelper();
    const ip = "192.0.2.10";
    const ch = x.a.challenge("reset", ip);
    let progress = 0;
    const sol = await P.solve(ch.challenge, ch.bits, { onProgress: n => { progress = n; } });
    assert.ok(sol.startsWith(ch.challenge + ":"));
    assert.equal(x.a.check("reset", { ip, email: "a@example.org", pow: sol }).action, "allow");
    assert.equal(P.zeroBits(new Uint8Array([0, 0x0f])), 12);
    assert.ok(progress >= 0);
    await assert.rejects(P.solve("", 4), /invalid challenge/);
    const ac = new AbortController(); ac.abort();
    await assert.rejects(P.solve(ch.challenge, 30, { signal: ac.signal }), /Cancelled/);
    assert.match(P.label(), /automated client/);
  } finally { x.done(); }
});

test("PW-04 withPow retries once with the solution", async () => {
  const x = mk(POW);
  try {
    const ip = "192.0.2.20";
    const P = appHelper();
    const seen = [];
    const send = async headers => {
      seen.push(headers);
      const v = x.a.check("signup", { ip, email: "c@example.org", pow: headers["X-Trellis-Pow"] });
      if (v.action === "allow") return new Response(JSON.stringify({ ok: true }), { status: 201 });
      let out; x.a.respond({}, (res, status, body) => { out = new Response(JSON.stringify(body), { status }); }, v); return out;
    };
    const r = await P.withPow(send);
    assert.equal(r.status, 201); assert.equal(seen.length, 2); assert.ok(seen[1]["X-Trellis-Pow"]);
    const plain = await P.withPow(async () => new Response("{}", { status: 403 }));
    assert.equal(plain.status, 403, "other answers pass through");
    const fake = async url => { assert.match(String(url), /\/v1\/abuse\/challenge\?kind=signup$/); return new Response(JSON.stringify(x.a.challenge("signup", ip)), { status: 200 }); };
    const ch = await appHelper(fake).fetchChallenge("https://sync.example/", "signup");
    assert.equal(ch.bits, 10);
  } finally { x.done(); }
});

test("PW-05 the challenge route", async () => {
  const h = await start(POW);
  try {
    assert.equal((await get(h, "/v1/abuse/challenge?kind=signup", { method: "POST" })).status, 405);
    assert.equal((await get(h, "/v1/abuse/challenge?kind=bogus")).status, 400);
    let last;
    for (let i = 0; i < 31; i++) last = await get(h, "/v1/abuse/challenge?kind=reset");
    assert.equal(last.status, 429); assert.equal(last.headers.get("retry-after"), "60");
  } finally { await h.close(); }
  const h2 = await start({ TRELLIS_SYNC_ABUSE: "1" });
  try { assert.equal((await get(h2, "/v1/abuse/challenge?kind=signup")).status, 401, "proof of work off: an ordinary unauthenticated /v1 request"); }
  finally { await h2.close(); }
});

test("PW-06 cluster nodes share the challenge key", () => {
  const cluster = { nodeId: "a", nodeToken: "n".repeat(40) };
  const a = mk(POW, undefined, { cluster }), b = mk(POW, undefined, { cluster: Object.assign({}, cluster, { nodeId: "b" }) });
  try {
    const ch = a.a.challenge("signup", "192.0.2.30");
    assert.equal(b.a.verifyPow("signup", "192.0.2.30", A.solvePow(ch.challenge, ch.bits)), null, "node b accepts node a's challenge");
    assert.ok(!fs.existsSync(path.join(a.dir, "_abuse.key")), "no key file in a cluster");
  } finally { a.done(); b.done(); }
});
