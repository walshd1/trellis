"use strict";
/* The pending single sign-on state of src/oidc-core.js createPending (used by src/oidc.js and src/int-gov-oidc.js), on
 * a fake clock (clean code audit A7 step 9). Test ids OPD-xx.
 *   OPD-01 a sign-in is taken once, within STATE_TTL_MS, in the browser that began it; after that it is unknown
 *   OPD-02 past STATE_TTL_MS it is refused with "took too long", and it is gone afterwards
 *   OPD-03 a binding from another browser is refused, and the state cannot be tried again
 *   OPD-04 begin() sweeps expired sign-ins and keeps at most MAX_PENDING */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPending, STATE_TTL_MS, MAX_PENDING, OidcError } = require("../src/oidc-core");

const fakeClock = () => { let t = Date.UTC(2026, 11, 19, 12); const c = () => new Date(t); c.add = ms => { t += ms; }; return c; };
const refusedWith = re => e => e instanceof OidcError && e.code === "bad_state" && re.test(e.message);

test("OPD-01 taken once, in time, by the browser that began it", () => {
  const clock = fakeClock(), p = createPending(clock);
  const a = p.begin("https://sync.example.org/cb");
  clock.add(STATE_TTL_MS);
  const got = p.take(a.state, a.bind);
  assert.equal(got.nonce, a.nonce); assert.equal(got.redirectUri, "https://sync.example.org/cb");
  assert.throws(() => p.take(a.state, a.bind), refusedWith(/unknown or was already used/));
  assert.throws(() => p.take(undefined, a.bind), refusedWith(/unknown/));
});

test("OPD-02 past the time limit: took too long, then unknown", () => {
  const clock = fakeClock(), p = createPending(clock);
  const a = p.begin("https://sync.example.org/cb");
  clock.add(STATE_TTL_MS + 1);
  assert.throws(() => p.take(a.state, a.bind), refusedWith(/took too long/));
  assert.throws(() => p.take(a.state, a.bind), refusedWith(/unknown or was already used/));
});

test("OPD-03 another browser's binding is refused and spends the state", () => {
  const clock = fakeClock(), p = createPending(clock);
  const a = p.begin("https://sync.example.org/cb");
  assert.throws(() => p.take(a.state, "x".repeat(43)), refusedWith(/another browser/));
  assert.throws(() => p.take(a.state, a.bind), refusedWith(/unknown or was already used/));
});

test("OPD-04 begin() sweeps expired sign-ins and caps how many wait", () => {
  const clock = fakeClock(), p = createPending(clock);
  const old = p.begin("https://sync.example.org/cb");
  clock.add(STATE_TTL_MS + 1);
  p.begin("https://sync.example.org/cb");
  assert.ok(!p.map.has(old.state), "the expired sign-in is dropped");
  for (let i = 0; i < MAX_PENDING + 5; i++) p.begin("https://sync.example.org/cb");
  assert.ok(p.map.size <= MAX_PENDING, "at most MAX_PENDING wait: " + p.map.size);
});
