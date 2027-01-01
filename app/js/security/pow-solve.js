/* Proof-of-work helper for a hosted sync server's abuse controls. Package p-edge, server/src/edge-abuse.js: a privacy-
 * friendly stand-in for a CAPTCHA: the server hands out a signed challenge and the device spends a moment of CPU on it,
 * with no third party involved. Exposes the global TrellisPow:
 *   TrellisPow.solve(challenge, bits, {signal, onProgress}) → Promise<"<challenge>:<counter>">  (SHA-256 via SubtleCrypto:
 *     the first counter whose SHA-256("<challenge>:<counter>") starts with `bits` zero bits)
 *   TrellisPow.fetchChallenge(server, kind) → Promise<{challenge, bits, expiresAt}>  (GET <server>/v1/abuse/challenge)
 *   TrellisPow.withPow(send) → Promise<Response>: send(headers) makes the request; when the server answers 401 with
 *     code "pow_required" (or "pow_invalid") and a challenge, it is solved and the request sent once more with the
 *     X-Trellis-Pow header.
 *   TrellisPow.label() → the localised "working" text a caller can show while it runs (LX "pow.working").
 * Loads lazily (lzJS with "security/pow-solve") from the code that signs up or resets a password; nothing at start-up.
 * Tests: server/test/abuse-pow.test.js (PW-03 solves a real server challenge with this file in a VM, PW-04 withPow). */
"use strict";
const TrellisPow = (() => {
  const MAX_TRIES = 1 << 27;
  /** Leading zero bits of a hash. */
  function zeroBits(b) { let n = 0; for (const x of b) { if (x === 0) { n += 8; continue; } return n + Math.clz32(x) - 24; } return n; }
  /** Find the counter (see the header); yields to the page every 1000 tries so the interface stays responsive. */
  async function solve(challenge, bits, o = {}) {
    const ch = String(challenge || ""), need = Math.max(0, Math.min(32, Number(bits) || 0));
    if (!ch || ch.length > 300) throw new Error(LX("pow.bad", "The server sent an invalid challenge."));
    const enc = new TextEncoder();
    for (let i = 0; i < MAX_TRIES; i++) {
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(ch + ":" + i)));
      if (zeroBits(h) >= need) return ch + ":" + i;
      if (i % 1000 === 999) {
        if (o.signal && o.signal.aborted) throw new Error(LX("pow.cancelled", "Cancelled."));
        if (o.onProgress) o.onProgress(i + 1);
        await new Promise(r => setTimeout(r, 0));
      }
    }
    throw new Error(LX("pow.failed", "Could not finish the check. Try again."));
  }
  /** Ask the server for a challenge of kind (signup, reset, …). */
  async function fetchChallenge(server, kind) {
    const r = await fetch(String(server).replace(/(?<!\/)\/+$/, "") + "/v1/abuse/challenge?kind=" + encodeURIComponent(kind), { cache: "no-store" });
    if (!r.ok) throw new Error(LX("pow.unavailable", "The server did not send a check ({status}).", { status: r.status }));
    return TrellisInbound.answer("server.api", r, null, { must: true });
  }
  /** Send once; on a proof-of-work answer solve it and send again with the solution (see the header). */
  async function withPow(send, o = {}) {
    const r = await send({});
    if (r.status !== 401) return r;
    const j = await TrellisInbound.answer("server.api", r.clone());
    if (!j || !j.challenge || (j.code !== "pow_required" && j.code !== "pow_invalid")) return r;
    const sol = await solve(j.challenge.challenge, j.challenge.bits, o);
    return send({ "X-Trellis-Pow": sol });
  }
  return { solve, fetchChallenge, withPow, zeroBits, label: () => LX("pow.working", "Checking this device is not an automated client…") };
})();
