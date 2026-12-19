"use strict";
/**
 * Passkey challenges of the hosted accounts (moved unchanged out of src/accounts.js; clean code audit A7 step 5). A
 * challenge is rand(16) ‖ expiry (8 bytes, ms) ‖ HMAC-SHA256(key, rand ‖ expiry ‖ "|purpose|bind[|node]")[0..16] ‖ node:
 * any node with the SaaS key can check it, and in a cluster it names the node that issued it (bound by the HMAC), which
 * alone remembers it once used. purpose is "get" (sign-in) or "create" (adding a passkey); bind ties a "create"
 * challenge to the session that asked for it.
 *
 * createChallenges({key, nodeId, now, ttlMs}) → {issue(purpose, bind) → string, parse(ch, purpose, bind) → {ch, exp, node}
 * | null (ours, well formed, live; says nothing about use), spend(ch, exp) → false when used already on this node}.
 * Loaded by: src/accounts.js. Tests: server/test/account-challenge.test.js, and the passkey cases of p-accounts.test.js.
 */
const crypto = require("node:crypto");

const USED_MAX = 10000;

function createChallenges({ key, nodeId = "", now, ttlMs }) {
  const tagOf = (head, purpose, bind, node) => crypto.createHmac("sha256", key).update(Buffer.concat([head, Buffer.from("|" + purpose + "|" + bind + (node ? "|" + node : ""))])).digest().subarray(0, 16);
  function issue(purpose, bind) {
    const r = crypto.randomBytes(16), exp = Buffer.alloc(8); exp.writeBigUInt64BE(BigInt(now() + ttlMs));
    return Buffer.concat([r, exp, tagOf(Buffer.concat([r, exp]), purpose, bind, nodeId), Buffer.from(nodeId, "utf8")]).toString("base64url");
  }
  function parse(ch, purpose, bind) {
    if (typeof ch !== "string" || !/^[A-Za-z0-9_-]{54,96}$/.test(ch)) return null;
    const b = Buffer.from(ch, "base64url"); if (b.length < 40 || b.length > 72) return null;
    const node = b.subarray(40).toString("utf8");
    if (node && !/^[a-z0-9][a-z0-9-]{0,31}$/.test(node)) return null;
    if (!crypto.timingSafeEqual(tagOf(b.subarray(0, 24), purpose, bind, node), b.subarray(24, 40))) return null;
    const exp = Number(b.readBigUInt64BE(16));
    return exp > now() ? { ch, exp, node } : null;
  }
  const used = new Map(); // challenge → expiry; the expired ones are dropped on each spend, the oldest past USED_MAX
  function spend(ch, exp) {
    const t = now();
    if (used.has(ch)) return false;
    for (const [k, v] of used) if (v <= t) used.delete(k);
    if (used.size > USED_MAX) used.delete(used.keys().next().value);
    used.set(ch, exp);
    return true;
  }
  return { issue, parse, spend };
}

module.exports = { createChallenges, USED_MAX };
