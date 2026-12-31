"use strict";
/* Direct tests of small pure checks that other suites reach only from outside (found by mutation testing: these could be broken
 * without a security suite noticing): the foreign-origin check and pinned passkey origin, cookie naming, the rate limiter's
 * window and size bound, address keys, and the borders of the blocked address ranges and of redirects.
 * Covers server/src/security.js and server/src/safe-fetch.js. ids SEC-U01 to SEC-U09. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const S = require("../src/security");
const { ipBlocked, createSafeFetch } = require("../src/safe-fetch");

const req = (headers = {}, o = {}) => Object.assign({ headers, socket: { encrypted: !!o.tls } }, o.proxied ? { trellisProxied: true } : {});

test("SEC-U01 foreignOrigin: another host, another port or an unreadable origin is foreign; this host and the public address are not", () => {
  const base = "https://sync.example", f = (origin, o = {}, conf = {}) => S.foreignOrigin(req(Object.assign({ host: "sync.example" }, origin === undefined ? {} : { origin }, o.headers), o), conf, base);
  assert.equal(f(undefined), false, "no Origin header");
  assert.equal(f("https://sync.example"), false); assert.equal(f("https://SYNC.example"), false);
  for (const o of ["https://evil.example", "https://sync.example:8443", "https://sync.example.evil.example", "null", "not a url"]) assert.equal(f(o), true, o);
  assert.equal(f("https://lan.example:8787", { headers: { host: "LAN.example:8787" } }), false, "the host the request names");
  assert.equal(f("https://evil.example", { headers: { "x-forwarded-host": "evil.example" } }), true, "a forwarded host counts only behind a trusted proxy");
  assert.equal(f("https://front.example", { headers: { "x-forwarded-host": "front.example, inner" } }, { trustProxy: true }), false);
});
test("SEC-U02 foreignOrigin: a plain-http page of this host is foreign once the request came over TLS", () => {
  const f = (o, conf = {}) => S.foreignOrigin(req(Object.assign({ host: "sync.example", origin: "http://sync.example" }, o.headers), o), conf, "http://sync.example");
  assert.equal(f({}), false, "plain http all the way"); assert.equal(f({ tls: true }), true);
  assert.equal(f({}, { publicUrl: "https://sync.example" }), true); assert.equal(f({ headers: { "x-forwarded-proto": "https" } }), false, "no proxy is trusted");
  assert.equal(f({ headers: { "x-forwarded-proto": "https" } }, { trustProxy: true }), true);
  assert.equal(S.foreignOrigin(req({ host: "sync.example", origin: "https://sync.example" }), {}, "http://sync.example"), false, "a TLS proxy in front");
});
test("SEC-U03 pinnedOrigin: the public address; without one only a loopback request's own", () => {
  const p = (host, conf = {}, o = {}) => S.pinnedOrigin(req({ host }, o), conf);
  assert.equal(p("evil.example", { publicUrl: "https://Sync.example/path" }), "https://sync.example"); assert.equal(p("x", { publicUrl: "::" }), null);
  assert.equal(p("localhost:8787"), "http://localhost:8787"); assert.equal(p("127.0.0.1:1", {}, { tls: true }), "https://127.0.0.1:1"); assert.equal(p("[::1]:9"), "http://[::1]:9");
  for (const h of ["evil.example", "localhost.evil.example", "127.0.0.1.evil.example", ""]) assert.equal(p(h), null, h);
});
test("SEC-U04 setCookie: HttpOnly always; __Host-, Path=/ and Secure over https; the bare name over http", () => {
  assert.equal(S.setCookie("sid", true, "v", { maxAge: 60.9, devPath: "/admin" }), "__Host-sid=v; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=60");
  assert.equal(S.setCookie("sid", false, "v", { maxAge: -5, sameSite: "Lax", devPath: "/admin" }), "sid=v; Path=/admin; HttpOnly; SameSite=Lax; Max-Age=0");
});
test("SEC-U05 createLimiter: the limit, the window's exact end, Retry-After, 0 = off, a clock that goes back", () => {
  let t = 1000; const L = S.createLimiter(100, 2, () => t);
  assert.deepEqual([L.exceeded("a"), L.exceeded("a"), L.exceeded("a")], [false, false, true]); assert.equal(L.over("a"), true); assert.equal(L.over("b"), false);
  assert.equal(L.retryAfterMs("a"), 100); t = 1099; assert.equal(L.retryAfterMs("a"), 1); assert.equal(L.count("a"), 3);
  t = 1100; assert.equal(L.count("a"), 0, "the window has ended"); assert.equal(L.retryAfterMs("a"), 0); assert.equal(L.over("a"), false);
  assert.equal(L.hit("a"), 1); t = 900; assert.equal(L.count("a"), 0, "a clock that went back"); L.reset("a"); assert.equal(L.size, 0);
  const off = S.createLimiter(100, 0, () => t); for (let i = 0; i < 9; i++) assert.equal(off.exceeded("x"), false); assert.equal(off.over("x"), false);
});
test("SEC-U06 createLimiter: the map stays within maxKeys; expired windows go first, then the oldest", () => {
  let t = 0; const L = S.createLimiter(100, 5, () => t, { maxKeys: 3 });
  L.hit("old"); t = 50; L.hit("b"); L.hit("c"); assert.equal(L.size, 3, "exactly full: nothing goes"); assert.equal(L.count("old"), 1);
  t = 120; L.hit("d"); assert.equal(L.size, 3); assert.deepEqual(["b", "c", "d"].map(k => L.count(k)), [1, 1, 1], "only the expired one went");
  L.hit("e"); assert.equal(L.size, 3); assert.deepEqual(["b", "c", "d", "e"].map(k => L.count(k)), [0, 1, 1, 1], "then the oldest");
});
test("SEC-U07 ipKey and forwardedIp: IPv6 by its /64, mapped and bracketed forms, and the address the outermost trusted proxy saw", () => {
  const same = [["192.0.2.7", "192.0.2.7"], [" 192.0.2.7:443 ", "192.0.2.7"], ["::FFFF:192.0.2.7", "192.0.2.7"], ["[2001:db8::1]:80", "2001:db8:0:0::/64"], ["fe80::1%eth0", "fe80:0:0:0::/64"], ["2001:0db8:0005:0006:a:b:c:d", "2001:db8:5:6::/64"], ["::1", "0:0:0:0::/64"], ["", "unknown"], [undefined, "unknown"], ["odd:name", "odd:name"]];
  for (const [ip, key] of same) assert.equal(S.ipKey(ip), key, String(ip));
  const f = (x, n) => S.forwardedIp(x, "peer", n);
  assert.equal(f("spoofed, real, inner", 0), "peer"); assert.equal(f("spoofed, real, inner", 2), "real"); assert.equal(f("spoofed, real", 1), "real"); assert.equal(f("only", 5), "only"); assert.equal(f(" , ", 1), "peer"); assert.equal(f(undefined, 1), "peer");
});
test("SEC-U08 ipBlocked: both sides of every range's border", () => {
  const blocked = ["0.0.0.0", "10.0.0.0", "10.255.255.255", "100.64.0.0", "100.127.255.255", "127.0.0.1", "169.254.169.254", "172.16.0.0", "172.31.255.255", "192.0.0.1", "192.0.2.1", "192.88.99.1", "192.168.0.1", "198.18.0.1", "198.19.0.1", "198.51.100.1", "203.0.113.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:10.0.0.1", "::ffff:0:8.8.8.8", "64:ff9b::a00:1", "64:ff9b:1::808:808", "2002:a00:1::", "fc00::1", "fdff::1", "fe80::1", "febf::1", "fec0::1", "ff02::1", "2001:db8::1", "2001::1", "2001:1ff::1", "100::1", "100:0:0:1::1", "3fff::1", "5f00::1", "x", "1.2.3", "1.2.3.256", ""];
  const open = ["1.1.1.1", "9.255.255.255", "11.0.0.0", "100.63.255.255", "100.128.0.0", "100.10.0.1", "169.253.0.1", "169.255.0.1", "10.0.0.1".replace("10", "17"), "17.64.0.1", "172.15.255.255", "172.32.0.0", "172.200.0.1", "192.0.1.1", "192.0.3.1", "192.88.98.1", "192.167.0.1", "192.169.0.1", "198.17.0.1", "198.20.0.1", "198.51.99.1", "198.50.100.1", "203.0.112.1", "203.1.113.1", "223.255.255.255",
    "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::", "2001:200::1", "2001:db9::1", "2606:4700::1111", "fbff::1", "100:0:0:2::1", "3ffe::1", "5eff::1"];
  for (const ip of blocked) assert.equal(ipBlocked(ip), true, ip + " is refused"); for (const ip of open) assert.equal(ipBlocked(ip), false, ip + " is allowed");
});
test("SEC-U09 redirects: the count limit, the method and headers of each hop, no body or credential to another origin", async () => {
  const seen = []; let port2; const NEXT = { "/302/3": "/302/2", "/302/2": "/302/1" }; // every other redirect goes to /end
  const serve = () => new Promise(r => { const s = http.createServer((q, a) => {
    let b = ""; q.on("data", c => { b += c; }).on("end", () => {
      seen.push({ m: q.method, u: q.url, h: q.headers, b }); const [, code] = /^\/(\d+)/.exec(q.url) || [];
      const to = q.url.includes("away") ? `http://127.0.0.1:${port2}/end` : NEXT[q.url] || "/end";
      if (code) a.writeHead(+code, { Location: to }).end(); else a.writeHead(200, { "X-A": ["1", "2"] }).end('{"ok":1}');
    });
  }).listen(0, "127.0.0.1", () => r(s)); });
  const s1 = await serve(), s2 = await serve(); port2 = s2.address().port; const at = p => `http://127.0.0.1:${s1.address().port}${p}`;
  const F = createSafeFetch({ allowHosts: ["127.0.0.1"], redirect: "follow", timeoutMs: 5000, maxRedirects: 2 }), go = async (p, init) => { seen.length = 0; return F.fetch(at(p), init); };
  try {
    let r = await go("/302/2"); assert.equal(r.status, 200); assert.equal(r.redirected, true); assert.equal(seen.length, 3); assert.equal(r.headers.get("x-a"), "1, 2");
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), '{"ok":1}'); await assert.rejects(r.text(), /used/);
    await assert.rejects(go("/302/3"), /redirected too often/); assert.equal(seen.length, 3, "the third redirect is not followed");
    await assert.rejects(go("/302", { redirect: "error" }), /answered with a redirect/); assert.equal((await go("/302", { redirect: "manual" })).status, 302);
    r = await go("/end"); assert.equal(r.redirected, false); assert.equal(r.ok, true);
    const post = { method: "POST", body: "x=1", headers: { "Content-Type": "text/plain", Authorization: "Bearer t" } }, last = () => { const x = seen[seen.length - 1]; return [x.m, x.b, x.h["content-type"], x.h.authorization]; };
    for (const c of [301, 302, 303]) { await go("/" + c, post); assert.deepEqual(last(), ["GET", "", undefined, "Bearer t"], c + " turns a POST into a GET"); }
    for (const c of [307, 308]) { await go("/" + c, post); assert.deepEqual(last(), ["POST", "x=1", "text/plain", "Bearer t"], c + " keeps the method and body"); }
    await go("/302", Object.assign({}, post, { method: "PUT" })); assert.equal(last()[0], "PUT"); await go("/303", { method: "HEAD" }); assert.equal(last()[0], "HEAD");
    await go("/302/1/away", { headers: { authorization: "Bearer t", Cookie: "c=1", "X-Api-Key": "k", "X-Keep": "y" } });
    const h = seen[1].h; assert.deepEqual([h.authorization, h.cookie, h["x-api-key"], h["x-keep"]], [undefined, undefined, undefined, "y"]);
    await assert.rejects(go("/307/1/away", post), /with a body to another site/); assert.equal(seen.length, 1);
  } finally { s1.close(); s2.close(); }
});
