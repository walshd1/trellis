"use strict";
/* Rate limits on every pairing route (package k-pairrate; src/devices.js pairLimits, src/security.js createLimiter / ipKey;
   docs/SECURITY-MODEL.md "5d. Devices"; server/README.md "Devices").

   KPR-01 the legitimate flow (request, polls on both sides at the app's pace, claim, approve, complete) is never limited at
          the defaults, three times in a row from one address
   KPR-02 each limit trips with 429 + Retry-After and resets once its window passes: new requests per IP, "add me again"
          per IP per hour, open requests per IP, the server-wide ceiling (503), status reads and steps per request on both
          sides, claims per library, claimed requests in progress per library, claims per library per hour
   KPR-03 IPv6 addresses count by their /64; X-Forwarded-For only counts behind a trusted proxy (no bypass without one)
   KPR-04 wrong codes lock the library's pairing, escalating 1, 5, 15, 60 minutes (capped), back to 1 minute after a day
   KPR-05 wrong pairing secrets cancel the request outright
   KPR-06 the library's devices are told ("Several wrong pairing codes were entered"): activity log and live events, and
          the codes typed are never recorded
   KPR-07 memory: limiter maps stay within their key bound under a flood of fresh keys; the open requests stay within the
          server-wide ceiling
   KPR-08 no enumeration: the 429 for an unknown request or library is byte for byte the 429 for a known one; the 404 for an
          unknown request is the 404 for a known one with a wrong secret; no stack traces
   Run: cd server && node --test test/pairing-rate-limits.test.js */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const { commitOf } = require("../src/devices");
const { createLimiter, ipKey } = require("../src/security");

const newId = () => crypto.randomBytes(16).toString("base64url");
const newCred = () => "tdv_" + crypto.randomBytes(32).toString("base64url");
const pub = () => crypto.createECDH("prime256v1").generateKeys().toString("base64url");
const MIN = 60 * 1000;

/** An app whose clock can be moved (h.advance(ms)); env adds to the test defaults. frozen: the clock stands still between
    advances (a test that reads exact Retry-After seconds, which real time passing under load would shave by one). */
async function app(env = {}, { frozen = false } = {}) {
  let off = 0; const t0 = Date.now();
  const h = await startApp(Object.assign({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_WEB_DIR: "off" }, env), { clock: () => new Date((frozen ? t0 : Date.now()) + off) });
  h.advance = ms => { off += ms; };
  h.req = (body = {}, headers = {}) => h.api("POST", "/v1/devices/pair-request", { token: null, body: Object.assign({ pub: pub() }, body), headers });
  h.poll = (r, headers = {}) => h.api("GET", "/v1/devices/pair-request/" + r.id, { token: null, headers: Object.assign({ "X-Pair-Secret": r.secret }, headers) });
  h.step = (r, body) => h.api("POST", "/v1/devices/pair-request/" + r.id, { token: null, headers: { "X-Pair-Secret": r.secret }, body });
  h.claim = (code, token = TOKEN_A) => h.api("POST", "/v1/devices/pair/claim", { token, body: { code, pub: pub() } });
  return h;
}
/** A refusal for too many attempts: status 429, Retry-After a whole number of seconds, the common body. → seconds. */
function is429(r, msg) {
  assert.equal(r.status, 429, msg + ": " + r.text);
  const ra = Number(r.headers.get("retry-after")); assert.ok(Number.isInteger(ra) && ra >= 1, msg + ": Retry-After " + r.headers.get("retry-after"));
  assert.equal(r.json.code, "rate_limited", msg); assert.equal(r.json.retryAfter, ra, msg);
  return ra;
}
/** One whole pairing at the app's pace: n status reads per side between steps → {statuses} (every answer's status). */
async function fullPairing(h, { polls = 3, approver = TOKEN_A } = {}) {
  const st = []; const rec = r => { st.push(r.status); return r; };
  const n = crypto.createECDH("prime256v1"); n.generateKeys(); const pubN = n.getPublicKey().toString("base64url");
  const pubA = pub();
  const q = rec(await h.req({ pub: pubN, name: "Phone" })); const r = q.json;
  for (let i = 0; i < polls; i++) rec(await h.poll(r));
  rec(await h.api("POST", "/v1/devices/pair/claim", { token: approver, body: { code: r.code, pub: pubA } }));
  const A = async (method, body) => rec(await h.api(method, "/v1/devices/pair/" + r.id, { token: approver, body }));
  for (let i = 0; i < polls; i++) { rec(await h.poll(r)); await A("GET"); }
  const nN = crypto.randomBytes(32).toString("base64url");
  rec(await h.step(r, { step: "commit", commit: commitOf(pubN, pubA, nN) }));
  for (let i = 0; i < polls; i++) { rec(await h.poll(r)); await A("GET"); }
  await A("POST", { step: "nonce", nonce: crypto.randomBytes(32).toString("base64url") });
  for (let i = 0; i < polls; i++) { rec(await h.poll(r)); await A("GET"); }
  rec(await h.step(r, { step: "reveal", nonce: nN }));
  for (let i = 0; i < polls; i++) { rec(await h.poll(r)); await A("GET"); }
  await A("POST", { step: "approve", box: { iv: "aaaa", ct: "bbbb" } });
  for (let i = 0; i < polls; i++) rec(await h.poll(r));
  rec(await h.step(r, { step: "complete", id: newId(), credential: newCred() }));
  return { statuses: st };
}

describe("pairing rate limits (k-pairrate)", () => {
  test("KPR-01 the legitimate flow is never limited at the defaults", async () => {
    const h = await app();
    try {
      for (let k = 0; k < 3; k++) {
        const { statuses } = await fullPairing(h, { polls: 4 });
        assert.ok(statuses.every(s => s === 200 || s === 201), `pairing ${k + 1}: ${statuses.join(",")}`);
      }
      // the app reads the status every 2 s on each side: a whole minute of it, plus the steps, passes
      const r = (await h.req()).json;
      for (let i = 0; i < 30; i++) assert.equal((await h.poll(r)).status, 200, "read " + (i + 1) + " in the first minute");
      const d = h.app.devices.limits;
      assert.deepEqual([d.rate, d.readd, d.pendingIp, d.pending, d.poll, d.step, d.secretFail, d.claim, d.claimFail, d.libPending, d.libHourly], [10, 5, 5, 500, 30, 10, 5, 20, 10, 3, 20], "the documented defaults");
      assert.deepEqual(d.lockSteps, [60e3, 300e3, 900e3, 3600e3]);
    } finally { await h.close(); }
  });

  test("KPR-02 each limit trips and resets", async () => {
    // new requests per IP (per rate window)
    let h = await app({ TRELLIS_SYNC_PAIR_RATE_MAX: "3", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      for (let i = 0; i < 3; i++) assert.equal((await h.req()).status, 201);
      const ra = is429(await h.req(), "4th request in a minute"); assert.ok(ra <= 60);
      h.advance(MIN + 1000); assert.equal((await h.req()).status, 201, "a new window");
    } finally { await h.close(); }
    // "add me again" per IP per hour (its own limiter: ordinary requests still pass)
    h = await app({ TRELLIS_SYNC_PAIR_READD_MAX: "2", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      assert.equal((await h.req({ prev: "Tablet" })).status, 201); assert.equal((await h.req({ prev: "Tablet" })).status, 201);
      const ra = is429(await h.req({ prev: "Tablet" }), "3rd re-add in an hour"); assert.ok(ra > 60 && ra <= 3600, "an hour's window: " + ra);
      assert.equal((await h.req()).status, 201, "a request without prev is not a re-add");
      h.advance(61 * MIN); assert.equal((await h.req({ prev: "Tablet" })).status, 201, "after the hour");
    } finally { await h.close(); }
    // open requests per IP: until one ends (expiry, finish or deny)
    h = await app({ TRELLIS_SYNC_PAIR_PENDING_PER_IP: "2" });
    try {
      assert.equal((await h.req()).status, 201); assert.equal((await h.req()).status, 201);
      const ra = is429(await h.req(), "3rd open request"); assert.ok(ra > 500 && ra <= 600, "until the oldest expires: " + ra);
      h.advance(10 * MIN + 1000); assert.equal((await h.req()).status, 201, "expired requests free their place");
    } finally { await h.close(); }
    // server-wide ceiling: 503 with Retry-After (not the client's fault)
    h = await app({ TRELLIS_SYNC_PAIR_MAX_PENDING: "2", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      await h.req(); await h.req();
      const r = await h.req(); assert.equal(r.status, 503); assert.equal(r.json.code, "busy"); assert.ok(Number(r.headers.get("retry-after")) >= 1);
      h.advance(10 * MIN + 1000); assert.equal((await h.req()).status, 201);
    } finally { await h.close(); }
    // status reads and steps per request, each side; claims per library; in progress per library; per hour
    h = await app({ TRELLIS_SYNC_PAIR_POLL_MAX: "3", TRELLIS_SYNC_PAIR_STEP_MAX: "2", TRELLIS_SYNC_PAIR_CLAIM_MAX: "100", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      const r = (await h.req()).json;
      for (let i = 0; i < 3; i++) assert.equal((await h.poll(r)).status, 200);
      is429(await h.poll(r), "4th read of one request in a minute");
      const other = (await h.req()).json; assert.equal((await h.poll(other)).status, 200, "another request has its own budget");
      assert.equal((await h.api("POST", "/v1/devices/pair/claim", { body: { code: r.code, pub: pub() } })).status, 200);
      const A = (m, b) => h.api(m, "/v1/devices/pair/" + r.id, { body: b });
      for (let i = 0; i < 3; i++) assert.equal((await A("GET")).status, 200);
      is429(await A("GET"), "approver: 4th read in a minute");
      assert.equal((await h.step(r, { step: "reveal", nonce: "x" })).status, 409); assert.equal((await h.step(r, { step: "reveal", nonce: "x" })).status, 409);
      is429(await h.step(r, { step: "commit", commit: "y".repeat(43) }), "3rd step of the new device in a minute");
      assert.equal((await A("POST", { step: "nonce", nonce: "z".repeat(43) })).status, 409); assert.equal((await A("POST", { step: "nonce", nonce: "z".repeat(43) })).status, 409);
      is429(await A("POST", { step: "deny" }), "approver: 3rd step in a minute");
      h.advance(MIN + 1000);
      assert.equal((await h.poll(r)).status, 200, "reads reset"); assert.equal((await A("GET")).status, 200);
      assert.equal((await A("POST", { step: "deny" })).status, 200, "steps reset");
    } finally { await h.close(); }
    h = await app({ TRELLIS_SYNC_PAIR_CLAIM_MAX: "3", TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX: "0" });
    try {
      for (let i = 0; i < 3; i++) assert.equal((await h.claim("1234567" + i)).status, 404);
      is429(await h.claim("12345679"), "4th claim of a library in a minute");
      assert.equal((await h.claim("12345679", TOKEN_B)).status, 404, "another library has its own budget");
      h.advance(MIN + 1000); assert.equal((await h.claim("12345679")).status, 404, "claims reset");
    } finally { await h.close(); }
    h = await app({ TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY: "2", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      const rs = []; for (let i = 0; i < 4; i++) rs.push((await h.req()).json);
      assert.equal((await h.claim(rs[0].code)).status, 200); assert.equal((await h.claim(rs[1].code)).status, 200);
      is429(await h.claim(rs[2].code), "3rd claimed request in progress");
      assert.equal((await h.claim(rs[2].code, TOKEN_B)).status, 200, "another library is not affected");
      await h.api("POST", "/v1/devices/pair/" + rs[0].id, { body: { step: "deny" } });
      assert.equal((await h.claim(rs[3].code)).status, 200, "a denied request frees its place");
    } finally { await h.close(); }
    h = await app({ TRELLIS_SYNC_PAIR_LIBRARY_HOURLY: "2", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0", TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY: "0" });
    try {
      const rs = []; for (let i = 0; i < 3; i++) rs.push((await h.req()).json);
      assert.equal((await h.claim(rs[0].code)).status, 200); assert.equal((await h.claim(rs[1].code)).status, 200);
      const ra = is429(await h.claim(rs[2].code), "3rd claim in an hour"); assert.ok(ra > 60, "an hour's window: " + ra);
      h.advance(61 * MIN); const fresh = (await h.req()).json;
      assert.equal((await h.claim(fresh.code)).status, 200, "after the hour");
    } finally { await h.close(); }
  });

  test("KPR-03 IPv6 by /64; X-Forwarded-For only behind a trusted proxy", async () => {
    assert.equal(ipKey("2001:db8:1:2:aaaa::1"), ipKey("2001:DB8:1:2:ffff:ffff:ffff:fffe"), "one /64");
    assert.equal(ipKey("[2001:db8:1:2::9]:443"), "2001:db8:1:2::/64");
    assert.notEqual(ipKey("2001:db8:1:3::1"), ipKey("2001:db8:1:2::1"), "the next /64 is another key");
    assert.equal(ipKey("::ffff:192.0.2.7"), "192.0.2.7");
    let h = await app({ TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_PAIR_RATE_MAX: "3", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      const from = ip => ({ "X-Forwarded-For": ip });
      for (let i = 1; i <= 3; i++) assert.equal((await h.req({}, from(`2001:db8:7:7::${i.toString(16)}`))).status, 201);
      is429(await h.req({}, from("2001:db8:7:7:dead:beef:0:1")), "rotating inside the /64 does not escape the limit");
      assert.equal((await h.req({}, from("2001:db8:7:8::1"))).status, 201, "another /64 has its own budget");
    } finally { await h.close(); }
    h = await app({ TRELLIS_SYNC_PAIR_RATE_MAX: "3", TRELLIS_SYNC_PAIR_PENDING_PER_IP: "0" });
    try {
      for (let i = 1; i <= 3; i++) assert.equal((await h.req({}, { "X-Forwarded-For": `198.51.100.${i}` })).status, 201);
      is429(await h.req({}, { "X-Forwarded-For": "203.0.113.9" }), "without a trusted proxy a forged X-Forwarded-For changes nothing");
    } finally { await h.close(); }
  });

  test("KPR-04 wrong codes lock the library's pairing, escalating", async () => {
    const h = await app({ TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX: "2" }, { frozen: true }); // exact lock lengths: no real time between the trip and the 429
    try {
      const lockOnce = async () => { assert.equal((await h.claim("00000001")).status, 404); assert.equal((await h.claim("00000002")).status, 404, "the tripping answer is still a 404"); return is429(await h.claim("00000003"), "locked"); };
      assert.equal(await lockOnce(), 60, "first lock: 1 minute");
      const r = (await h.req()).json; is429(await h.claim(r.code), "even the right code waits for the lock");
      assert.equal((await h.claim(r.code, TOKEN_B)).status, 200, "another library is not locked");
      h.advance(61 * 1000); assert.equal(await lockOnce(), 300, "second: 5 minutes");
      h.advance(301 * 1000); assert.equal(await lockOnce(), 900, "third: 15 minutes");
      h.advance(901 * 1000); assert.equal(await lockOnce(), 3600, "fourth: 1 hour");
      h.advance(3601 * 1000); assert.equal(await lockOnce(), 3600, "capped at 1 hour");
      h.advance(3601 * 1000 + 24 * 3600 * 1000); assert.equal(await lockOnce(), 60, "a day without a lock starts again at 1 minute");
      h.advance(61 * 1000); const ok = (await h.req()).json; assert.equal((await h.claim(ok.code)).status, 200, "unlocked: the right code works");
    } finally { await h.close(); }
  });

  test("KPR-05 wrong pairing secrets cancel the request", async () => {
    const h = await app({ TRELLIS_SYNC_PAIR_SECRET_FAIL_MAX: "3" });
    try {
      const r = (await h.req()).json;
      for (let i = 0; i < 2; i++) assert.equal((await h.poll(r, { "X-Pair-Secret": "wrong" + i })).status, 404);
      assert.equal((await h.poll(r)).status, 200, "still there after 2");
      assert.equal((await h.poll(r, { "X-Pair-Secret": "wrong" })).status, 404);
      assert.equal((await h.poll(r)).status, 404, "cancelled after 3: the right secret finds nothing");
      assert.equal((await h.claim(r.code)).status, 404, "its code is gone too");
    } finally { await h.close(); }
  });

  test("KPR-06 the library's devices are told, without the codes", async () => {
    const h = await app({ TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX: "2" });
    try {
      const events = [];
      const u = new URL(h.base + "/v1/events");
      const sreq = await new Promise((resolve, reject) => {
        const rq = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, headers: { Authorization: "Bearer " + TOKEN_A } }, res => {
          let buf = ""; res.on("data", c => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\S+)/.exec(blk), da = /data: (.*)/.exec(blk); if (ev) events.push({ event: ev[1], data: da ? JSON.parse(da[1]) : null }); if (ev && ev[1] === "hello") resolve(rq); } });
        });
        rq.on("error", reject);
      });
      await h.claim("31415926"); await h.claim("27182818");
      const t0 = Date.now(); while (Date.now() - t0 < 2000 && !events.some(e => e.event === "devices")) await new Promise(r => setTimeout(r, 20));
      sreq.destroy();
      const live = events.find(e => e.event === "devices"); assert.ok(live, "a live devices event");
      assert.equal(live.data.kind, "pair-locked");
      const act = (await h.api("GET", "/v1/devices/activity")).json.activity;
      const e = act.find(x => x.kind === "pair-locked"); assert.ok(e, "recorded in the activity log");
      assert.match(e.text, /^Several wrong pairing codes were entered\. Adding devices is paused for 1 minute\.$/);
      assert.equal(e.minutes, 1);
      const all = JSON.stringify(act) + JSON.stringify(live);
      assert.ok(!/31415926|27182818|3141|2718/.test(all), "the codes typed are never recorded");
      assert.equal((await h.api("GET", "/v1/devices/activity", { token: TOKEN_B })).json.activity.length, 0, "only that library is told");
    } finally { await h.close(); }
  });

  test("KPR-07 memory stays bounded", async () => {
    let t = 0; const l = createLimiter(60000, 5, () => t, { maxKeys: 100 });
    for (let i = 0; i < 10000; i++) { l.hit("k" + i); if (i % 1000 === 0) t += 10; }
    assert.ok(l.size <= 100, "a flood of fresh keys: " + l.size);
    assert.equal(l.count("k9999"), 1, "the newest keys are kept");
    t += 60000; l.hit("x"); assert.equal(l.count("k9999"), 0, "expired windows count nothing");
    const d = createLimiter(1000, 1, () => t); assert.equal(d.maxKeys, 50000, "every limiter has a bound by default");
    const h = await app({ TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_PAIR_LIMITER_KEYS: "50", TRELLIS_SYNC_PAIR_MAX_PENDING: "20", TRELLIS_SYNC_PAIR_RATE_MAX: "1000" });
    try {
      const st = {};
      for (let i = 0; i < 200; i++) { const s = (await h.req({}, { "X-Forwarded-For": `2001:db8:${i.toString(16)}::1` })).status; st[s] = (st[s] || 0) + 1; }
      assert.equal(st[201], 20, "the server-wide ceiling: " + JSON.stringify(st)); assert.equal(st[503], 180);
      assert.ok(h.app.devices._pairs.size <= 20);
      for (const [k, lim] of Object.entries(h.app.devices._limiters)) assert.ok(lim.size <= 50, `${k}: ${lim.size} keys`);
    } finally { await h.close(); }
  });

  test("KPR-08 the same answer whether or not it exists; no stack traces", async () => {
    const h = await app({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "3" });
    try {
      const r = (await h.req()).json;
      const unknown = await h.api("GET", "/v1/devices/pair-request/" + newId(), { token: null, headers: { "X-Pair-Secret": "x".repeat(43) } });
      const wrong = await h.poll(r, { "X-Pair-Secret": "x".repeat(43) });
      assert.equal(unknown.status, 404); assert.equal(unknown.text, wrong.text, "unknown request = known request, wrong secret");
      await h.api("GET", "/v1/devices/pair-request/" + newId(), { token: null, headers: { "X-Pair-Secret": "y" } }); // 3rd failure: the address is now throttled
      const a = await h.api("GET", "/v1/devices/pair-request/" + newId(), { token: null, headers: { "X-Pair-Secret": "z" } });
      const b = await h.poll(r);
      const c = await h.claim("12345678", "not-a-library-token-0123456789");
      const d = await h.claim(r.code, TOKEN_A);
      for (const [x, n] of [[a, "unknown request"], [b, "known request, right secret"], [c, "unknown library"], [d, "known library"]]) is429(x, n);
      assert.equal(a.text, b.text); assert.equal(c.text, d.text); assert.equal(a.text, c.text, "one body for every pairing 429");
      assert.equal(a.headers.get("retry-after"), d.headers.get("retry-after"));
    } finally { await h.close(); }
    const s = await app();
    try {
      for (const body of ["{not json", JSON.stringify({ pub: 42 }), "[" .repeat(5000)]) {
        const r = await s.api("POST", "/v1/devices/pair-request", { token: null, body });
        assert.ok(r.status >= 400 && r.status < 500, r.status + " " + r.text);
        assert.ok(!/\bat\s+\S+\s*\(|\.js:\d+|node:internal/.test(r.text), "no stack trace: " + r.text);
      }
    } finally { await s.close(); }
  });
});
