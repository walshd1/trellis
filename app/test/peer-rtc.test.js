"use strict";
/* node app/test/peer-rtc.test.js — the codecs of the WebRTC transport (js/spaces/peer-rtc.js; docs/P2P-MULTIUSER-PLAN.md 1.2,
   step P4): base45 (RFC 9285, vectors worked out by hand below), the SDP minimiser (only what a data channel needs, rebuilt
   into a minimal SDP), and the pairing text "TRELLIS-P2P:" + base45 of the offer / answer. The transport itself runs in
   app/test/p2p.smoke.js. PR-01…07. */
const assert = require("node:assert");
const RTC = require("../js/spaces/peer-rtc.js");

let passed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const te = s => new TextEncoder().encode(s);
const rng = seed => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
// an offer as Chromium writes it for a data channel (host candidate as an mDNS name), plus extra lines the minimiser drops
const CHROME_OFFER = ["v=0", "o=- 7183966840895121914 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0", "a=extmap-allow-mixed", "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
  "a=candidate:1923749723 1 udp 2113937151 b3eb5380-0583-4703-a3c7-a241aa397768.local 54503 typ host generation 0 network-cost 999",
  "a=ice-ufrag:oU3f", "a=ice-pwd:3HqHE76Ku4OVqrGUV26avQED", "a=ice-options:trickle",
  "a=fingerprint:sha-256 BD:FE:78:9E:80:19:8B:BD:FF:E6:6C:68:CD:E7:15:47:55:3A:59:35:E3:41:18:ED:FF:7B:38:92:8F:AB:9A:3E",
  "a=setup:actpass", "a=mid:0", "a=sctp-port:5000", "a=max-message-size:262144", ""].join("\r\n");

test("PR-01 base45 (RFC 9285): two bytes → three characters, low digit first; vectors worked out by hand", () => {
  // "AB" = 65·256 + 66 = 16706 = 11 + 11·45 + 8·45² → B B 8
  assert.strictEqual(RTC.base45.encode(te("AB")), "BB8");
  // "Hello!!": He = 18533 = 38 + 6·45 + 9·2025 → "%69"; ll = 27756 = 36 + 31·45 + 13·2025 → " VD"; o! = 28449 → "92E";
  // the last byte alone: ! = 33 = 33 + 0·45 → "X0"
  const AL = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  const enc3 = n => AL[n % 45] + AL[Math.floor(n / 45) % 45] + AL[Math.floor(n / 2025)];
  const want = enc3(72 * 256 + 101) + enc3(108 * 256 + 108) + enc3(111 * 256 + 33) + AL[33] + AL[0];
  assert.strictEqual(want, "%69 VD92EX0"); assert.strictEqual(RTC.base45.encode(te("Hello!!")), want);
  assert.strictEqual(RTC.base45.encode(te("base-45")), "UJCLQE7W581");
  assert.strictEqual(new TextDecoder().decode(RTC.base45.decode("QED8WEX0")), "ietf!");
  assert.strictEqual(RTC.base45.encode(new Uint8Array(0)), "");
  // round trips, every length 0..300
  const R = rng(5);
  for (let n = 0; n <= 300; n++) { const u = Uint8Array.from({ length: n }, () => Math.floor(R() * 256)); const t = RTC.base45.encode(u); assert.ok(/^[0-9A-Z $%*+\-./:]*$/.test(t)); assert.deepStrictEqual(RTC.base45.decode(t), u); }
  // refusals: a character outside the alphabet, a dangling single character, groups past 65535 / 255
  for (const bad of ["BB8a", "B", "BB8B", "GGW", "GG"]) assert.throws(() => RTC.base45.decode(bad), e => e.code === "bad_base45", bad);
});

test("PR-02 SDP minimiser: a Chromium data-channel offer packs into ≤ 100 bytes and expands to a minimal SDP with the same ICE and DTLS values", () => {
  const b = RTC.minimise(CHROME_OFFER); assert.ok(b.length <= 100, b.length + " bytes");
  const sdp = RTC.expand(b);
  for (const l of ["a=ice-ufrag:oU3f", "a=ice-pwd:3HqHE76Ku4OVqrGUV26avQED", "a=setup:actpass", "a=mid:0", "a=sctp-port:5000", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "a=end-of-candidates",
    "a=fingerprint:sha-256 BD:FE:78:9E:80:19:8B:BD:FF:E6:6C:68:CD:E7:15:47:55:3A:59:35:E3:41:18:ED:FF:7B:38:92:8F:AB:9A:3E"]) assert.ok(sdp.includes(l + "\r\n"), l);
  assert.match(sdp, /a=candidate:1 1 udp \d+ b3eb5380-0583-4703-a3c7-a241aa397768\.local 54503 typ host\r\n/);
  assert.ok(!/extmap|network-cost|generation/.test(sdp), "everything else is dropped");
  assert.deepStrictEqual(RTC.minimise(sdp), b, "minimise(expand(x)) = x");
  const ans = RTC.expand(RTC.minimise(CHROME_OFFER.replace("a=setup:actpass", "a=setup:active"))); assert.ok(ans.includes("a=setup:active\r\n"));
});

test("PR-03 candidates: IPv4, IPv6 (compressed), names, srflx / relay types, passive TCP; active TCP dropped; at most 8; priorities by type then order", () => {
  const base = CHROME_OFFER.replace(/a=candidate:[^\r]*\r\n/, "");
  const cands = ["a=candidate:1 1 udp 1 192.168.1.20 4000 typ host", "a=candidate:2 1 udp 1 fe80::1:2 4001 typ host", "a=candidate:3 1 udp 1 203.0.113.9 5000 typ srflx raddr 192.168.1.20 rport 4000",
    "a=candidate:4 1 tcp 1 192.168.1.20 9 typ host tcptype active", "a=candidate:5 1 tcp 1 192.168.1.20 4443 typ host tcptype passive", "a=candidate:6 1 udp 1 relay.example.org 3478 typ relay raddr 0.0.0.0 rport 0",
    "a=candidate:7 2 udp 1 192.168.1.20 4002 typ host"];
  const sdp = RTC.expand(RTC.minimise(base + cands.join("\r\n") + "\r\n"));
  const got = sdp.split("\r\n").filter(l => l.startsWith("a=candidate:"));
  assert.strictEqual(got.length, 5, got.join("\n")); // tcp active and component 2 left out
  assert.match(got[0], / udp \d+ 192\.168\.1\.20 4000 typ host$/); assert.match(got[1], / udp \d+ fe80:0:0:0:0:0:1:2 4001 typ host$/);
  assert.match(got[2], / 203\.0\.113\.9 5000 typ srflx raddr 0\.0\.0\.0 rport 0$/); assert.match(got[3], / tcp \d+ 192\.168\.1\.20 4443 typ host tcptype passive$/); assert.match(got[4], / relay\.example\.org 3478 typ relay/);
  const prio = got.map(l => Number(l.split(" ")[3])); assert.ok(prio[0] > prio[1] && prio[1] > prio[2] && prio[2] > prio[4], "host > srflx > relay, then listing order");
  const many = base + [...Array(12).keys()].map(i => `a=candidate:${i} 1 udp 1 10.0.0.${i + 1} ${4000 + i} typ host`).join("\r\n") + "\r\n";
  assert.strictEqual(RTC.expand(RTC.minimise(many)).split("a=candidate:").length - 1, 8);
});

test("PR-04 minimiser refusals: no fingerprint, a SHA-1 fingerprint, a malformed ice-pwd; bytes cut short or with trailing junk", () => {
  assert.throws(() => RTC.minimise(CHROME_OFFER.replace(/a=fingerprint:[^\r]*\r\n/, "")), e => e.code === "bad_sdp");
  assert.throws(() => RTC.minimise(CHROME_OFFER.replace(/sha-256 [^\r]*/, "sha-1 BD:FE:78:9E:80:19:8B:BD:FF:E6:6C:68:CD:E7:15:47:55:3A:59:35")), e => e.code === "bad_sdp");
  assert.throws(() => RTC.minimise(CHROME_OFFER.replace("a=ice-pwd:3HqHE76Ku4OVqrGUV26avQED", "a=ice-pwd:short")), e => e.code === "bad_sdp");
  const b = RTC.minimise(CHROME_OFFER);
  for (let cut = 0; cut < b.length; cut++) assert.throws(() => RTC.expand(b.slice(0, cut)), e => typeof e.code === "string", "cut at " + cut);
  assert.throws(() => RTC.expand(Uint8Array.from([...b, 1])), e => e.code === "bad_code");
  const v2 = b.slice(); v2[0] = 2; assert.throws(() => RTC.expand(v2), e => e.code === "bad_code");
});

test("PR-05 pairing texts: the four kinds round-trip (group id, pairing secret, genesis, fingerprint, SDP); pasting is forgiving about case and line breaks", () => {
  const R = rng(9); const sdp = RTC.minimise(CHROME_OFFER);
  const kid = () => [...Array(26)].map(() => "abcdefghijklmnopqrstuvwxyz234567"[Math.floor(R() * 32)]).join("");
  for (let i = 0; i < 50; i++) { const k = kid(); assert.strictEqual(RTC.kidText(RTC.kidBytes(k)), k); }
  const gid = RTC.b64u(Uint8Array.from({ length: 16 }, () => Math.floor(R() * 256))), psk = Uint8Array.from({ length: 16 }, () => Math.floor(R() * 256)), genesis = [...Array(64)].map(() => "0123456789abcdef"[Math.floor(R() * 16)]).join(""), k = kid();
  const t1 = RTC.encodeText({ kind: RTC.KINDS.pairOffer, gid, psk, genesis, kid: k, sdp });
  assert.ok(t1.startsWith("TRELLIS-P2P:") && /^[0-9A-Z $%*+\-./:]+$/.test(t1), "QR alphanumeric characters only"); assert.ok(t1.length < 300, t1.length + " characters");
  const d1 = RTC.decodeText(t1); assert.strictEqual(d1.kind, 1); assert.strictEqual(d1.gid, gid); assert.deepStrictEqual(d1.psk, psk); assert.strictEqual(d1.genesis, genesis); assert.strictEqual(d1.kid, k); assert.deepStrictEqual(d1.sdp, sdp);
  const t3 = RTC.encodeText({ kind: RTC.KINDS.syncOffer, gid, kid: k, sdp }); const d3 = RTC.decodeText(t3); assert.strictEqual(d3.kind, 3); assert.strictEqual(d3.kid, k); assert.strictEqual(d3.gid, gid);
  for (const kind of [2, 4]) { const d = RTC.decodeText(RTC.encodeText({ kind, sdp })); assert.strictEqual(d.kind, kind); assert.deepStrictEqual(d.sdp, sdp); }
  const wrapped = "  " + t1.slice(0, 40).toLowerCase() + "\r\n" + t1.slice(40, 120) + "\n" + t1.slice(120) + "\n"; assert.strictEqual(RTC.decodeText(wrapped).kid, k);
  assert.throws(() => RTC.encodeText({ kind: 1, gid, psk: psk.slice(0, 8), genesis, kid: k, sdp }), e => e.code === "bad_group");
  assert.throws(() => RTC.encodeText({ kind: 9, sdp }), e => e.code === "bad_kind");
});

test("PR-06 pairing text refusals: other prefixes, truncation, unknown kinds, newer versions, over 4,096 characters", () => {
  const sdp = RTC.minimise(CHROME_OFFER); const t = RTC.encodeText({ kind: 2, sdp });
  for (const bad of ["", "hello", "TRELLIS-P2X:" + t.slice(12), t.slice(0, 20), "TRELLIS-P2P:" + RTC.base45.encode(Uint8Array.from([1, 7, ...sdp])), "TRELLIS-P2P:" + RTC.base45.encode(Uint8Array.from([2, 2, ...sdp]))])
    assert.throws(() => RTC.decodeText(bad), e => e.code === "bad_code", bad.slice(0, 30));
  assert.throws(() => RTC.decodeText("TRELLIS-P2P:" + "0".repeat(4090)), e => e.code === "too_large");
});

test("PR-07 fuzz: any change to a pairing text either decodes to a well-formed result or throws a {code} (nothing else escapes)", () => {
  const R = rng(13); const sdp = RTC.minimise(CHROME_OFFER);
  const t = RTC.encodeText({ kind: 1, gid: RTC.b64u(new Uint8Array(16).fill(3)), psk: new Uint8Array(16).fill(4), genesis: "c".repeat(64), kid: "a".repeat(26), sdp });
  const AL = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"; let ok = 0, refused = 0;
  for (let i = 0; i < 3000; i++) {
    let s = t; const n = 1 + Math.floor(R() * 4);
    for (let j = 0; j < n; j++) { const at = 12 + Math.floor(R() * (s.length - 12)); const op = R(); s = op < 0.4 ? s.slice(0, at) + AL[Math.floor(R() * 45)] + s.slice(at + 1) : op < 0.7 ? s.slice(0, at) + s.slice(at + 1) : s.slice(0, at) + AL[Math.floor(R() * 45)] + s.slice(at); }
    try { const d = RTC.decodeText(s); assert.ok([1, 2, 3, 4].includes(d.kind)); try { RTC.expand(d.sdp); } catch (e) { assert.strictEqual(typeof e.code, "string"); } ok++; }
    catch (e) { assert.strictEqual(typeof e.code, "string", String(e && e.stack)); refused++; }
  }
  assert.ok(refused > 0 && ok + refused === 3000);
});

(async () => {
  for (const [name, fn] of queue) { await fn(); passed++; console.log("  ok - " + name); }
  console.log(`peer-rtc.test.js: ${passed} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
