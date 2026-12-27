"use strict";
/**
 * Attempt tickets over failure limiters (security.createLimiter, or the cluster-shared limiters of src/accounts.js whose
 * methods return promises). A limiter that counts failed attempts and is checked before an asynchronous verify (a password
 * hash, a passkey check, a locked edit) would let every request in flight pass the same check: they are all judged before
 * the first failure is counted. takeAttempt counts the attempt as pending *before* it reads the limiter, so the attempts in
 * flight together get distinct positions and at most `max - failures so far` of them go ahead; the others are refused as if
 * the limit were reached. The ticket is then settled once: fail() records the failure in every limiter (and returns the
 * counts hit() gave), ok() only drops the pending mark (a success costs nothing, as before). Pending marks are per process;
 * a cluster's shared count still bounds the failures recorded across nodes.
 *
 * takeAttempt([[limiter, key], …]) → {over: [limiter, key]} when one is at its limit (nothing held), else
 * {over: null, fail(): Promise<number[]>, ok()}. Callers settle the ticket in a finally (ok() after fail() is a no-op).
 * Tests: test/auth-hardening.test.js.
 */
const pendingOf = new WeakMap(); // limiter → Map(key → attempts in flight)

function pend(lim) { let m = pendingOf.get(lim); if (!m) { m = new Map(); pendingOf.set(lim, m); } return m; }

async function takeAttempt(pairs) {
  pairs = pairs.filter(p => p && p[0]);
  // the pending marks are taken synchronously, before any await: concurrent callers see each other
  const pos = pairs.map(([lim, k]) => { const m = pend(lim); const n = (m.get(k) || 0) + 1; m.set(k, n); return n; });
  let settled = false;
  const drop = () => {
    if (settled) return; settled = true;
    for (const [lim, k] of pairs) { const m = pend(lim); const n = (m.get(k) || 1) - 1; if (n > 0) m.set(k, n); else m.delete(k); }
  };
  let i;
  try {
    const counts = await Promise.all(pairs.map(([lim, k]) => lim.count(k)));
    i = pairs.findIndex(([lim], j) => lim.max > 0 && Number(counts[j]) + pos[j] > lim.max);
  } catch (e) { drop(); throw e; }
  if (i >= 0) { drop(); return { over: pairs[i] }; }
  return {
    over: null,
    // the failure is recorded before the pending mark goes, so no check in between sees neither
    async fail() { if (settled) return []; try { return await Promise.all(pairs.map(([lim, k]) => lim.hit(k))); } finally { drop(); } },
    ok: drop,
  };
}

module.exports = { takeAttempt };
