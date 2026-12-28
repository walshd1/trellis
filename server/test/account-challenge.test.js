"use strict";
/* The passkey challenges of the hosted accounts (src/account-challenge.js, clean code audit A7 step 5), on a fake clock.
 * Test ids ACH-xx.
 *   ACH-01 an issued challenge parses for its purpose and binding, and names its node ("" outside a cluster)
 *   ACH-02 another purpose, another binding, another key, a changed byte or a malformed string → null
 *   ACH-03 expired after ttlMs → null
 *   ACH-04 another node's challenge is checked by the HMAC and names that node; the node name cannot be swapped
 *   ACH-05 spend() accepts a challenge once; expired entries are dropped and at most USED_MAX are kept */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createChallenges, USED_MAX } = require("../src/account-challenge");

const KEY = Buffer.from("test-saas-key-0123456789abcdefghijklmnopqrstuv");
const clockAt = () => { let t = Date.UTC(2026, 11, 19, 12); const c = () => t; c.add = ms => { t += ms; }; return c; };
const make = (o = {}) => { const now = o.now || clockAt(); return Object.assign(createChallenges(Object.assign({ key: KEY, nodeId: "", now, ttlMs: 180000 }, o)), { now }); };
const flip = (ch, at) => { const b = Buffer.from(ch, "base64url"); b[at] ^= 1; return b.toString("base64url"); };

test("ACH-01 issue → parse for the same purpose and binding", () => {
  const c = make(); const ch = c.issue("create", "sess1");
  const p = c.parse(ch, "create", "sess1");
  assert.equal(p.ch, ch); assert.equal(p.node, ""); assert.equal(p.exp, c.now() + 180000);
  assert.ok(c.parse(c.issue("get", ""), "get", ""));
  assert.notEqual(c.issue("get", ""), c.issue("get", ""), "random part");
});

test("ACH-02 purpose, binding, key, tampering and shape are checked", () => {
  const c = make(); const ch = c.issue("create", "sess1");
  assert.equal(c.parse(ch, "get", "sess1"), null, "purpose");
  assert.equal(c.parse(ch, "create", "sess2"), null, "binding");
  assert.equal(make({ key: Buffer.from("another key 0123456789abcdefghijklmnopqrstuvw") }).parse(ch, "create", "sess1"), null, "key");
  for (const at of [0, 16, 23, 24, 39]) assert.equal(c.parse(flip(ch, at), "create", "sess1"), null, "byte " + at);
  for (const bad of [null, 42, "", "short", "x".repeat(97), ch + "!", "A".repeat(54)]) assert.equal(c.parse(bad, "create", "sess1"), null, String(bad).slice(0, 20));
});

test("ACH-03 a challenge expires after ttlMs", () => {
  const c = make(); const ch = c.issue("get", "");
  c.now.add(179999); assert.ok(c.parse(ch, "get", ""));
  c.now.add(1); assert.equal(c.parse(ch, "get", ""), null);
});

test("ACH-04 a challenge names the node that issued it, bound by the HMAC", () => {
  const now = clockAt();
  const a = make({ nodeId: "node-a", now }), b = make({ nodeId: "node-b", now });
  const ch = a.issue("get", "");
  assert.equal(b.parse(ch, "get", "").node, "node-a", "any node with the key checks it and sees its issuer");
  const raw = Buffer.from(ch, "base64url");
  const swapped = Buffer.concat([raw.subarray(0, 40), Buffer.from("node-b")]).toString("base64url");
  assert.equal(b.parse(swapped, "get", ""), null, "the issuer's name cannot be changed");
  const odd = Buffer.concat([raw.subarray(0, 40), Buffer.from("Node_B")]).toString("base64url");
  assert.equal(b.parse(odd, "get", ""), null, "a malformed node name");
});

test("ACH-05 spend once; expired entries are dropped; the store is capped", () => {
  const c = make(); const ch = c.issue("get", ""); const { exp } = c.parse(ch, "get", "");
  assert.equal(c.spend(ch, exp), true); assert.equal(c.spend(ch, exp), false);
  c.now.add(180001);
  assert.equal(c.spend("other", c.now() + 1000), true);
  assert.equal(c.spend(ch, exp + 999999), true, "an expired entry was dropped (parse refuses the challenge itself by then)");
  const d = make();
  for (let i = 0; i <= USED_MAX + 1; i++) d.spend("k" + i, d.now() + 60000);
  assert.equal(d.spend("k0", d.now() + 60000), true, "the oldest entry gave way past USED_MAX");
  assert.equal(d.spend("k" + (USED_MAX + 1), d.now() + 60000), false, "a recent entry is still known");
});
