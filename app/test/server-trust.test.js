/* js/sync/server-trust.js (TrellisTrust) against the real sync server (server/src/app.js, in process): pinning on first
   use, signed-answer checks, hard stops on tampering, rotation, "trust the new key", device proofs, binding a credential,
   the proof_stale retry, event streams frame by frame and older servers (docs/SECURITY-MODEL.md "5h"). WebCrypto in Node;
   the device-local records go to TrellisTrust.test.stores instead of localStorage. Run: node app/test/server-trust.test.js */
"use strict";
const assert = require("node:assert");
const crypto = require("node:crypto");
const TS = require("../lib/transport-sig.js");
const TT = require("../js/sync/server-trust.js");
// esc exactly as js/core/core.js defines it (the page's one escaper), for the screen part
const escLine = require("node:fs").readFileSync(require("node:path").join(__dirname, "../js/core/core.js"), "utf8").split("\n").find(l => l.startsWith("const esc = "));
globalThis.esc = require("node:vm").runInNewContext("(" + escLine.replace(/^const esc = /, "").replace(/;\s*$/, "") + ")");
require("../js/sync/server-trust-ui.js");
const { startApp, TOKEN_A, TOKEN_B } = require("../../server/test/helpers.js");
const SK = require("../../server/src/server-key.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const raw = (u, i) => fetch(u, i);
const auth = tok => ({ headers: { Authorization: "Bearer " + tok } });
const untrusted = async (p, reason) => { await assert.rejects(p, e => e.code === "server_untrusted" && e.status === 0 && (!reason || e.reason === reason), "a hard stop" + (reason ? " (" + reason + ")" : "")); };
/** A raw fetch that rewrites answer bodies (a tampering proxy). */
const tamper = fn => async (u, i) => { const r = await fetch(u, i); const hd = new Headers(r.headers); hd.delete("content-length"); return new Response(fn(await r.text(), u), { status: r.status, headers: hd }); };

(async () => {
  TT.test.stores = {};
  const h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  const base = h.base;
  try {
    await ok("STR-01 pins the server's key on first use (its fingerprint) and checks every answer", async () => {
      assert.strictEqual(TT.pin(base), null);
      const r = await TT.fetch(base, base + "/v1/tasks?limit=5", auth(TOKEN_A), raw);
      assert.strictEqual(r.status, 200); assert.ok(Array.isArray((await r.json()).tasks));
      const p = TT.pin(base);
      assert.strictEqual(p.kid, h.app.serverKey.kid()); assert.strictEqual(p.fp, h.app.serverKey.fingerprint()); assert.strictEqual(p.how, "first-use");
      assert.strictEqual(TT.fp(base + "/"), p.fp, "the address is normalised");
      assert.ok(TT.test.stores["trellis-server-pins"][base], "kept in the device-local record");
      assert.ok(TT.test.verified >= 1);
      const r2 = await TT.fetch(base, base + "/v1/nope", auth(TOKEN_A), raw);
      assert.strictEqual(r2.status, 404, "a signed refusal is passed on");
      assert.match(TT.fpHTML(base), new RegExp(p.fp));
    });
    await ok("STR-02 a changed body, a stripped signature or another request's answer is a hard stop that blocks the server; a cached copy of this one is refused softly", async () => {
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), tamper(t => t.replace('"tasks":[', '"tasks":[{"id":"evil"},'))), "bad_sig");
      assert.strictEqual(TT.alert(base).code, "bad_sig");
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw), "bad_sig"); // blocked until the user looks
      TT.alerts.delete(base);
      const strip = async (u, i) => { const r = await fetch(u, i); const hd = new Headers(r.headers); hd.delete("x-trellis-sig"); return new Response(await r.arrayBuffer(), { status: r.status, headers: hd }); };
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), strip), "unsigned"); TT.alerts.delete(base);
      // replay: an earlier signed answer (another nonce) served again
      let saved = null;
      await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), async (u, i) => { const r = await fetch(u, i); saved = { body: await r.arrayBuffer(), status: r.status, headers: new Headers(r.headers) }; return new Response(saved.body, saved); });
      // a genuine earlier answer (a cache replaying it) is refused like a lost connection: never used, no warning, no block
      await assert.rejects(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), async () => new Response(saved.body, saved)), e => e.code === "stale_answer" && e.status === 0);
      assert.strictEqual(TT.alert(base), null, "no warning for a replayed genuine answer");
      // the same replay with its body changed is a forgery: a hard stop
      const forged = new TextEncoder().encode(new TextDecoder().decode(saved.body).replace('"tasks":[', '"tasks":[{"id":"evil"},'));
      const fh = new Headers(saved.headers); fh.delete("content-length");
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), async () => new Response(forged, { status: saved.status, headers: fh })), "bad_sig"); TT.alerts.delete(base);
      // a genuine answer to another path, replayed: a hard stop (not a cached copy of this request)
      let other = null;
      await TT.fetch(base, base + "/v1/projects", auth(TOKEN_A), async (u, i) => { const r = await fetch(u, i); other = { body: await r.arrayBuffer(), status: r.status, headers: new Headers(r.headers) }; return new Response(other.body, other); });
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), async () => new Response(other.body, other)), "bad_sig"); TT.alerts.delete(base);
      // another path's signed answer
      const swap = async (u, i) => fetch(u.replace("/v1/tasks", "/v1/projects"), i);
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), swap), "bad_sig"); TT.alerts.delete(base);
      assert.strictEqual((await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw)).status, 200, "the real server still works");
    });
    await ok("STR-03 a key the pinned one vouched for (rotation statement) is followed; an unvouched one stops with both fingerprints; trustNew pins it", async () => {
      const before = TT.pin(base);
      SK.rotate(h.app.serverKey.file, { overlapDays: 7 }); h.app.serverKey.load();
      assert.strictEqual((await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw)).status, 200);
      const p = TT.pin(base);
      assert.strictEqual(p.kid, h.app.serverKey.kid()); assert.strictEqual(p.how, "rotation"); assert.strictEqual(p.rotatedFrom, before.kid);
      SK.rotate(h.app.serverKey.file, { compromised: true }); h.app.serverKey.load();
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw), "key_changed");
      const a = TT.alert(base);
      assert.strictEqual(a.pinned.fp, p.fp); assert.strictEqual(a.seen.fp, h.app.serverKey.fingerprint());
      assert.strictEqual(TT.pin(base).kid, p.kid, "the pin is unchanged");
      // an interceptor's own key document is never pinned by trustNew when it is not the key the warning showed
      const other = SK.createServerKey({ config: { dataDir: require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "tt-")) } });
      const fakeDoc = async (u, i) => { if (!u.endsWith("/.well-known/trellis-server-key")) return fetch(u, i); const d = other.document(); const body = Buffer.from(JSON.stringify(d)); const k = other.get(); const nonce = i.headers["X-Trellis-Challenge"]; const t = Math.floor(Date.now() / 1000); const text = TS.respText({ kid: k.kid, status: 200, method: "GET", target: "/.well-known/trellis-server-key", nonce, t, mode: "b", bodyHash: crypto.createHash("sha256").update(body).digest("base64url") }); return new Response(body, { status: 200, headers: { "x-trellis-sig": TS.fmtSig({ kid: k.kid, t, nonce, mode: "b", sig: SK.signWith(k.key, text) }) } }); };
      assert.strictEqual(await TT.trustNew(base, fakeDoc), false, "a different key than the one shown");
      assert.ok(TT.alert(base), "still blocked");
      assert.strictEqual(await TT.trustNew(base, raw), true);
      assert.strictEqual(TT.pin(base).kid, h.app.serverKey.kid()); assert.strictEqual(TT.pin(base).how, "trusted");
      assert.strictEqual((await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw)).status, 200);
    });
    await ok("STR-04 device proofs: a tdv_ credential gets X-Trellis-Proof; enroll binds it; then only proven requests work", async () => {
      const dev = { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Node", platform: "test" };
      assert.strictEqual((await h.api("POST", "/v1/devices", { body: dev })).status, 201);
      let seen = null;
      const spy = async (u, i) => { seen = new Headers(i.headers); return fetch(u, i); };
      const proofs = TT.test.proofs;
      assert.strictEqual((await TT.fetch(base, base + "/v1/devices", auth(dev.credential), spy)).status, 200);
      const pr = TS.parseProof(seen.get("x-trellis-proof"));
      assert.ok(pr, "a proof header"); assert.strictEqual(pr.nonce, seen.get("x-trellis-challenge")); assert.strictEqual(pr.bodyHash, TS.EMPTY);
      assert.strictEqual(pr.keyId, (await TT.proofKey(base)).keyId); assert.strictEqual(TT.test.proofs, proofs + 1);
      assert.strictEqual((await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), spy)).status, 200);
      assert.strictEqual(seen.get("x-trellis-proof"), null, "no proof for a library token");
      assert.strictEqual(await TT.enroll(base, dev.credential, dev.id, raw), 200);
      assert.ok(Object.values(TT.test.stores["trellis-server-bound"][base]).includes((await TT.proofKey(base)).keyId), "marked bound");
      assert.strictEqual((await h.api("GET", "/v1/devices", { token: dev.credential })).json.code, "proof_required", "bearer use is refused now");
      const r = await TT.fetch(base, base + "/v1/tasks", { method: "POST", headers: { Authorization: "Bearer " + dev.credential, "Content-Type": "application/json" }, body: JSON.stringify({ title: "proven from Node" }) }, raw);
      assert.strictEqual(r.status, 201, "a body is covered by the proof");
      assert.strictEqual((await TT.fetch(base, base + "/v1/devices", auth(dev.credential), raw)).status, 200);
      assert.strictEqual(await TT.enroll(base, dev.credential, dev.id, raw), 200, "again: a no-op");
      TT.test.dev = dev;
    });
    await ok("STR-05 a stale clock: the server's time from a signed proof_stale answer, one retry", async () => {
      const h2 = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
      try {
        const dev = { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Skewed", platform: "test" };
        assert.strictEqual((await h2.api("POST", "/v1/devices", { body: dev })).status, 201);
        TT.test.now = () => Date.now() - 15 * 60000; // this device's clock is 15 minutes slow
        let calls = 0; const count = async (u, i) => { calls++; return fetch(u, i); };
        assert.strictEqual(await TT.enroll(h2.base, dev.credential, dev.id, count), 200);
        assert.ok(calls >= 2, "the stale proof was retried");
        assert.strictEqual((await TT.fetch(h2.base, h2.base + "/v1/devices", auth(dev.credential), raw)).status, 200, "the learnt offset holds");
      } finally { TT.test.now = null; await h2.close(); }
    });
    await ok("STR-06 an event stream is checked frame by frame; a changed frame ends it with a hard stop", async () => {
      const ac = new AbortController();
      const r = await TT.fetch(base, base + "/v1/events", { headers: { Authorization: "Bearer " + TOKEN_A }, signal: ac.signal }, raw);
      assert.strictEqual(r.status, 200);
      const rd = r.body.getReader(); const { value } = await rd.read();
      const text = new TextDecoder().decode(value);
      assert.match(text, /event: hello/); assert.ok(!/\nsig: /.test(text), "the sig lines are removed after checking");
      ac.abort(); try { await rd.cancel(); } catch (e) { /* aborted */ }
      const ac2 = new AbortController();
      const bad = async (u, i) => { const r0 = await fetch(u, i); const src = r0.body.getReader(); const s = new ReadableStream({ async pull(c) { const { value: v, done } = await src.read(); if (done) return c.close(); c.enqueue(new TextEncoder().encode(new TextDecoder().decode(v).replace("hello", "hellp"))); }, cancel() { return src.cancel(); } }); return new Response(s, { status: r0.status, headers: r0.headers }); };
      const r2 = await TT.fetch(base, base + "/v1/events", { headers: { Authorization: "Bearer " + TOKEN_A }, signal: ac2.signal }, bad);
      await assert.rejects(r2.body.getReader().read(), e => e.code === "server_untrusted");
      ac2.abort(); TT.alerts.delete(base);
    });
    await ok("STR-07 pairing: the approver's pin must match this device's; an older app's box (none) passes", async () => {
      const p = TT.pin(base);
      assert.strictEqual(TT.matchPin(base, { kid: p.kid, publicKey: p.publicKey }), true);
      assert.strictEqual(TT.matchPin(base, { kid: p.kid, publicKey: "x" + p.publicKey.slice(1) }), false);
      assert.strictEqual(TT.matchPin("http://127.0.0.1:9", { kid: p.kid, publicKey: p.publicKey }), false, "a box with a pin, none here");
      assert.strictEqual(TT.matchPin(base, null), true);
    });
    await ok("STR-08 an older server (no key document) is used unpinned; a pinned server is never used unsigned", async () => {
      const old = "http://127.0.0.1:9";
      const legacy = async u => (u.endsWith("/.well-known/trellis-server-key") ? new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } }) : new Response('{"ok":true}', { status: 200 }));
      const r = await TT.fetch(old, old + "/v1/tasks", auth(TOKEN_A), legacy);
      assert.strictEqual(r.status, 200); assert.strictEqual(TT.pin(old), null);
      assert.match(TT.fpHTML(old), /data-tt-pinned="">This server doesn/);
      const gone = async (u, i) => (u.endsWith("/.well-known/trellis-server-key") ? new Response("nf", { status: 404 }) : fetch(u, i).then(async x => { const hd = new Headers(x.headers); hd.delete("x-trellis-sig"); return new Response(await x.arrayBuffer(), { status: x.status, headers: hd }); }));
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), gone), "unsigned"); TT.alerts.delete(base);
    });
    await ok("STR-09 an unsigned 429 / 502 / 503 / 504 (a cluster proxy's own answer) is an outage: status and a numeric Retry-After only, no alert", async () => {
      const busy = async () => new Response('{"error":"this library is moving","evil":"<script>"}', { status: 503, headers: { "retry-after": "1", "x-evil": "1", "content-type": "application/json" } });
      const r = await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), busy);
      assert.strictEqual(r.status, 503); assert.strictEqual(r.headers.get("retry-after"), "1"); assert.strictEqual(r.headers.get("x-evil"), null);
      const j = await r.json(); assert.strictEqual(j.code, "unavailable"); assert.ok(!JSON.stringify(j).includes("evil"), "the unverified body is dropped");
      assert.strictEqual(TT.alert(base), null, "no hard stop");
      const odd = async () => new Response("{}", { status: 500 });
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), odd), "unsigned"); TT.alerts.delete(base);
    });
    await ok("STR-10 the fetch underneath gets plain headers: a wrapper that copies them with Object.assign keeps the token and the challenge", async () => {
      let seen = null;
      const wrapper = (u, init) => { const i = Object.assign({}, init); i.headers = Object.assign({}, i.headers || {}, { "X-Trellis-Device": "test" }); seen = i.headers; return fetch(u, i); }; // as js/sync/live-push.js
      const r = await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), wrapper);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(seen.authorization, "Bearer " + TOKEN_A); assert.match(seen["x-trellis-challenge"], TS.RE.nonce);
    });
    await ok("STR-11 another address of the same server identity (a backup, a cluster node) shares the proof key; a 503 key document is an outage, not an older server", async () => {
      const h3 = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
      try {
        TT.test.now = null; TT.alerts.clear();
        const dev = { id: crypto.randomBytes(16).toString("base64url"), credential: "tdv_" + crypto.randomBytes(32).toString("base64url"), name: "Failover", platform: "test" };
        assert.strictEqual((await h3.api("POST", "/v1/devices", { body: dev })).status, 201);
        assert.strictEqual(await TT.enroll(h3.base, dev.credential, dev.id, raw), 200);
        const alt = "http://backup.invalid:8443"; const via = (u, i) => fetch(h3.base + String(u).slice(alt.length), i); // the same server under a second address
        const r = await TT.fetch(alt, alt + "/v1/devices", auth(dev.credential), via);
        assert.strictEqual(r.status, 200, "the credential bound at the first address works at the second");
        assert.strictEqual(TT.pin(alt).group, TT.pin(h3.base).group, "one identity group");
        assert.strictEqual((await TT.proofKey(alt)).keyId, (await TT.proofKey(h3.base)).keyId, "one proof key");
        // a warm standby's 503 for the key document: the request fails as unavailable and nothing is pinned or marked old
        const sb = "http://standby.invalid:8443";
        const busy = async () => new Response('{"error":"standby"}', { status: 503, headers: { "content-type": "application/json" } });
        await assert.rejects(TT.fetch(sb, sb + "/v1/tasks", auth(dev.credential), busy), e => e.code === "unavailable" && e.status === 503);
        assert.strictEqual(TT.pin(sb), null); assert.strictEqual(TT.alert(sb), null);
        const r2 = await TT.fetch(sb, sb + "/v1/devices", auth(dev.credential), (u, i) => fetch(h3.base + String(u).slice(sb.length), i));
        assert.strictEqual(r2.status, 200, "once it answers, it is pinned (no 10-minute unpinned spell) and the proof works");
      } finally { await h3.close(); }
    });
    await ok("STR-12 the refusals the cases above leave out: a key document that is not its own key or not signed for this request, no network once blocked, a stream signature on another answer, another key with no key document, an older server asked again after ten minutes", async () => {
      const WK = "/.well-known/trellis-server-key";
      const docRes = await fetch(base + WK, { headers: { "X-Trellis-Challenge": TS.nonce(), "X-Trellis-Sig-Version": "2" } });
      const doc = { body: await docRes.arrayBuffer(), status: docRes.status, headers: new Headers(docRes.headers) };
      const docJ = JSON.parse(new TextDecoder().decode(doc.body));
      // a key document whose key id is not its key's: refused before its signature is looked at, nothing pinned
      const a1 = "http://127.0.0.1:11";
      const mism = async () => new Response(JSON.stringify(Object.assign({}, docJ, { kid: "A".repeat(22) })), { status: 200, headers: { "content-type": "application/json" } });
      await untrusted(TT.fetch(a1, a1 + "/v1/tasks", auth(TOKEN_A), mism), "bad_doc");
      assert.strictEqual(TT.pin(a1), null, "nothing pinned");
      // blocked: every later request stops before the network, with the first refusal's reason
      let calls = 0; const counted = async (u, i) => { calls++; return fetch(u, i); };
      await untrusted(TT.fetch(a1, a1 + "/v1/tasks", auth(TOKEN_A), counted), "bad_doc");
      assert.strictEqual(calls, 0, "no request reached the network"); TT.alerts.delete(a1);
      // the real server's key document, signed for another request's challenge (a replayed copy): refused, nothing pinned
      const a2 = "http://127.0.0.1:12";
      await untrusted(TT.fetch(a2, a2 + "/v1/tasks", auth(TOKEN_A), async () => new Response(doc.body.slice(0), { status: doc.status, headers: doc.headers })), "bad_doc");
      assert.strictEqual(TT.pin(a2), null); TT.alerts.delete(a2);
      // a stream signature (mode s) on an answer that is not an event stream: a hard stop
      const ac = new AbortController();
      const notStream = async (u, i) => { const r0 = await fetch(u, i); const hd = new Headers(r0.headers); hd.set("content-type", "application/json"); return new Response(r0.body, { status: r0.status, headers: hd }); };
      await untrusted(TT.fetch(base, base + "/v1/events", { headers: { Authorization: "Bearer " + TOKEN_A }, signal: ac.signal }, notStream), "bad_sig");
      ac.abort(); TT.alerts.delete(base);
      // an answer signed under another key id: with no key document to vouch for it, unsigned; with the pinned key's own
      // document (which names no such key), key_changed; the pin never moves
      const before = TT.pin(base);
      const otherKid = (await TS.kidOf(crypto.randomBytes(32))).replace(/^./, c => (c === "B" ? "C" : "B"));
      const reKid = docAnswer => async (u, i) => {
        if (u.endsWith(WK)) return docAnswer(u, i);
        const r0 = await fetch(u, i); const s = TS.parseSig(r0.headers.get("x-trellis-sig")); const hd = new Headers(r0.headers);
        hd.set("x-trellis-sig", TS.fmtSig(Object.assign({}, s, { kid: otherKid }))); return new Response(await r0.arrayBuffer(), { status: r0.status, headers: hd });
      };
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), reKid(async () => new Response("nf", { status: 404 }))), "unsigned"); TT.alerts.delete(base);
      await untrusted(TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), reKid((u, i) => fetch(u, i))), "key_changed");
      assert.strictEqual(TT.alert(base).seen.kid, before.kid, "the warning shows the key the document named"); TT.alerts.delete(base);
      assert.deepStrictEqual(TT.pin(base), before, "the pin is unchanged");
      // an older server (no key document) is used unpinned and not asked again for ten minutes; then it is asked again
      const a3 = "http://127.0.0.1:13"; let asks = 0;
      const older = async u => { if (u.endsWith(WK)) { asks++; return new Response("nf", { status: 404 }); } return new Response('{"tasks":[]}', { status: 200 }); };
      try {
        assert.strictEqual((await TT.fetch(a3, a3 + "/v1/tasks", auth(TOKEN_A), older)).status, 200);
        assert.strictEqual((await TT.fetch(a3, a3 + "/v1/tasks", auth(TOKEN_A), older)).status, 200);
        assert.strictEqual(asks, 1, "remembered as an older server");
        TT.test.now = () => Date.now() + 11 * 60000;
        await TT.fetch(a3, a3 + "/v1/tasks", auth(TOKEN_A), older);
        assert.strictEqual(asks, 2, "asked again after ten minutes (it may have been upgraded)");
      } finally { TT.test.now = null; }
      assert.strictEqual((await TT.fetch(base, base + "/v1/tasks", auth(TOKEN_A), raw)).status, 200, "the real server still works");
    });
    await ok("STR-13 a v1 signature on a server pinned as signing v2 is a hard stop (a downgrade); every body type and a Request input are covered by the device proof", async () => {
      const h5 = await startApp({ TRELLIS_SYNC_SIG_V1: "on", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
      try {
        assert.strictEqual((await TT.fetch(h5.base, h5.base + "/v1/tasks", auth(TOKEN_A), raw)).status, 200);
        assert.strictEqual(TT.pin(h5.base).b, 1, "pinned as a server that signs v2");
        // an interceptor drops the request's v2 offer: the server (v1 still on) signs v1 over the same challenge
        const down = async (u, i) => { const hd = Object.assign({}, i.headers); for (const k of Object.keys(hd)) if (/^x-trellis-sig-version$/i.test(k)) delete hd[k]; return fetch(u, Object.assign({}, i, { headers: hd })); };
        let v = null; await fetch(h5.base + "/v1/tasks", { headers: { Authorization: "Bearer " + TOKEN_A, "X-Trellis-Challenge": TS.nonce() } }).then(r => { v = TS.parseSig(r.headers.get("x-trellis-sig")); });
        assert.strictEqual(v && v.v, 1, "the server does sign v1 when not asked for v2");
        await untrusted(TT.fetch(h5.base, h5.base + "/v1/tasks", auth(TOKEN_A), down), "bad_sig"); TT.alerts.delete(h5.base);
      } finally { await h5.close(); }
      // the proof covers the exact bytes sent, whatever form the body takes (base: the device bound in STR-04)
      const dev = TT.test.dev; const H = { Authorization: "Bearer " + dev.credential, "Content-Type": "application/json" };
      const json = t => JSON.stringify({ title: t }), te = new TextEncoder();
      for (const [kind, body] of [["string", json("s")], ["Uint8Array", te.encode(json("u8"))], ["ArrayBuffer", te.encode(json("ab")).buffer], ["DataView", new DataView(te.encode(json("dv")).buffer)], ["Blob", new Blob([json("blob")], { type: "application/json" })]]) {
        const r = await TT.fetch(base, base + "/v1/tasks", { method: "POST", headers: H, body }, raw);
        assert.strictEqual(r.status, 201, kind + " body");
      }
      const rq = new Request(base + "/v1/tasks", { method: "POST", headers: H, body: json("request") });
      assert.strictEqual((await TT.fetch(base, rq, undefined, raw)).status, 201, "a Request input: its method, headers and body");
      assert.strictEqual((await TT.fetch(base, new Request(base + "/v1/devices", { headers: { Authorization: "Bearer " + dev.credential } }), undefined, raw)).status, 200, "a GET Request input");
    });
    await ok("SRV-AUTH-01 / CC-01: an answer is bound to the credential that asked (another library's signed answer is a hard stop, never downgraded); the epoch is used only when signed, and a forged one remembered earlier recovers", async () => {
      const d4 = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "tt-epoch-"));
      require("../../server/src/ha.js").writeEpochFile(d4, { epoch: 4 }); // a server promoted four times
      const h4 = await startApp({ TRELLIS_SYNC_DATA_DIR: d4, TRELLIS_SYNC_SIG_V1: "on" }); const b4 = h4.base; // v1 on: the downgrade to v1 below is refused
      try {
        await h4.api("PUT", "/v1/data", { body: { format: "trellis-sync", version: 1, tasks: { v1: { id: "v1", title: "mine", updatedAt: 2 } } } });
        await h4.api("PUT", "/v1/data", { token: TOKEN_B, body: { format: "trellis-sync", version: 1, tasks: { evil: { id: "evil", title: "other library", updatedAt: 9 } } } });
        let sent = null;
        const r = await TT.fetch(b4, b4 + "/v1/data", auth(TOKEN_A), (u, i) => { sent = i.headers; return fetch(u, i); });
        assert.strictEqual(r.status, 200); assert.ok((await r.json()).tasks.v1);
        assert.strictEqual(TT.pin(b4).b, 1, "the key document offers bound answers: pinned as such");
        assert.strictEqual(TS.parseSig((await fetch(b4 + "/v1/data", { headers: Object.assign({ "X-Trellis-Challenge": TS.nonce(), "X-Trellis-Sig-Version": "2" }, auth(TOKEN_A).headers) })).headers.get("x-trellis-sig")).v, 2);
        assert.strictEqual(sent["x-trellis-sig-version"], "2", "the device asks for bound answers");
        const swap = (u, i) => fetch(u, Object.assign({}, i, { headers: Object.assign({}, i.headers, { authorization: "Bearer " + TOKEN_B }) }));
        await untrusted(TT.fetch(b4, b4 + "/v1/data", auth(TOKEN_A), swap), "bad_sig"); TT.alerts.delete(b4);
        // the same swap with the request for bound answers stripped (the server then signs v1): refused, never downgraded
        const strip = (u, i) => { const hd = Object.assign({}, i.headers, { authorization: "Bearer " + TOKEN_B }); delete hd["x-trellis-sig-version"]; return fetch(u, Object.assign({}, i, { headers: hd })); };
        await untrusted(TT.fetch(b4, b4 + "/v1/data", auth(TOKEN_A), strip), "bad_sig"); TT.alerts.delete(b4);
        // a pin made before the server offered bound answers learns it from the (signed) key document once
        const pins = TT.test.stores["trellis-server-pins"]; delete pins[b4].b;
        assert.strictEqual((await TT.fetch(b4, b4 + "/v1/data", auth(TOKEN_A), raw)).status, 200);
        assert.strictEqual(TT.pin(b4).b, 1);
        await untrusted(TT.fetch(b4, b4 + "/v1/data", auth(TOKEN_A), strip), "bad_sig"); TT.alerts.delete(b4);

        // CC-01: the epoch is used only when the signature covers it; one changed on the way stops the answer
        const Http = require("../js/sync/trellis-sync-http.js");
        const prevTrust = Http.trustFor; Http.trustFor = (b, f) => (u, i) => TT.fetch(b, u, i, f);
        try {
          const poison = async (u, i) => { const x = await fetch(u, i); const hd = new Headers(x.headers); hd.set("x-trellis-epoch", "999999999999999"); hd.delete("content-length"); return new Response(await x.arrayBuffer(), { status: x.status, headers: hd }); };
          const st = Http.memoryState();
          await assert.rejects(Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: poison, state: st }).pull(), e => e.code === "server_untrusted");
          assert.strictEqual(st.get().epoch, 0, "a changed epoch is never remembered"); TT.alerts.delete(b4);
          await Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: raw, state: st }).pull();
          assert.deepStrictEqual([st.get().epoch, st.get().ev], [4, 1], "a signed epoch is remembered");
          // an epoch remembered before signed epochs (no ev: possibly a forged one) gives way to the server's signed one once,
          // even though the server itself refused it (409 stale_epoch): the request is asked again
          const old = Http.memoryState({ epoch: 999999999999999 });
          await Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: raw, state: old }).pull();
          assert.deepStrictEqual([old.get().epoch, old.get().ev], [4, 1], "recovered");
          // SRV-AUTH-06: the window closes on the first signed epoch, also when it equals the one remembered: a lower epoch
          // after that is refused (a state from before signed epochs gives way at most once, and only before its first one)
          const same = Http.memoryState({ epoch: 4 });
          await Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: raw, state: same }).pull();
          assert.deepStrictEqual([same.get().epoch, same.get().ev], [4, 1], "the equal signed epoch closes the window");
          same.set({ epoch: 9 });
          await assert.rejects(Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: raw, state: same }).pull(), e => e.status === 409 && e.body.code === "stale_epoch", "no second give-way");
          // once remembered from a signed answer, a lower epoch is refused as before
          const hi = Http.memoryState({ epoch: 9, ev: 1 });
          await assert.rejects(Http.createFailoverProvider({ mainUrl: b4, token: TOKEN_A, fetch: raw, state: hi }).pull(), e => e.status === 409 && e.body.code === "stale_epoch");
          // an unsigned answer (an older server, unpinned) never sets the epoch
          const legacy = "http://legacy.invalid:8080"; const st2 = Http.memoryState();
          const oldSrv = async () => new Response('{"tasks":{}}', { status: 200, headers: { "content-type": "application/json", "x-trellis-epoch": "77" } });
          await Http.createFailoverProvider({ mainUrl: legacy, token: TOKEN_A, fetch: async (u, i) => (String(u).includes("/.well-known/") ? new Response("no", { status: 404 }) : oldSrv()), state: st2 }).pull();
          assert.strictEqual(st2.get().epoch, 0);
        } finally { Http.trustFor = prevTrust; }
      } finally { await h4.close(); require("node:fs").rmSync(d4, { recursive: true, force: true }); }
    });
  } finally { await h.close(); }
  await ok("the file has no regular expression right after \"of\": valid, but the code scanner's parser then skips the whole file", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "js", "sync", "server-trust.js"), "utf8");
    assert.ok(!/\bof\s+\/[^/*]/.test(src));
  });
  console.log(`server-trust: ${n} passed`);
})().catch(e => { console.error(e); process.exit(1); });
