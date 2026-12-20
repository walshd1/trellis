"use strict";
/* Abuse controls (package p-edge; src/edge-abuse.js, src/edge.js) with a fake clock.
   AB-01  off by default: check() allows, report() does nothing, the challenge and admin routes answer 404
   AB-02  sliding windows: per address, then per network (IPv4 /24, IPv6 /56), refill as old hits slide out; Retry-After
   AB-03  per-subject limits (an e-mail address, a library) and the growing sign-in pause after reported failures
   AB-04  e-mail domains: disposable (built-in and the operator's file, subdomains too), deny list, allow list wins
   AB-05  bans: automatic after repeated refusals, expiry with the clock, kept across a restart, bounded keys
   AB-06  the admin ban API: unauthenticated or a library token → 401; list, add, lift (audited); bad keys refused
   AB-07  metrics: trellis_abuse_* exported through the node metrics registry; respond() answers
   AB-08  configuration: TRELLIS_SYNC_ABUSE_LIMITS and friends validated
   Run: cd server && node --test test/p-abuse.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { start, get } = require("./p-edge-helpers");
const { TOKEN_A } = require("./helpers");
const { loadConfig } = require("../src/config");
const { edgeConfig } = require("../src/edge-config");
const A = require("../src/edge-abuse");

const MIN = 60000, HOUR = 60 * MIN;
/** A standalone abuse instance with a fake clock and its own data directory. */
function mk(env = {}, t = { now: Date.UTC(2026, 11, 4, 12) }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p-abuse-"));
  const events = [];
  const cfg = edgeConfig(Object.assign({ TRELLIS_SYNC_ABUSE: "1" }, env));
  const a = A.createAbuse({ config: cfg, dataDir: dir, clock: () => new Date(t.now), audit: (e, f) => events.push(Object.assign({ event: e }, f)) });
  return { a, t, dir, events, cfg, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("AB-01 off: allow everything, no routes", async () => {
  const off = A.createAbuse({ config: edgeConfig({}), dataDir: os.tmpdir() });
  assert.equal(off.enabled, false);
  for (let i = 0; i < 50; i++) assert.deepEqual(off.check("signup", { ip: "1.2.3.4", email: "a@mailinator.com" }), { action: "allow", reason: "off" });
  off.report("signin", { ip: "1.2.3.4", outcome: "fail" });
  assert.throws(() => off.check("bogus", {}), /unknown kind/);
  const h = await start();
  try {
    assert.equal(h.app.edge.abuse.enabled, false);
    assert.equal((await get(h, "/v1/abuse/challenge?kind=signup")).status, 401, "an ordinary unauthenticated /v1 request");
    const s = await h.enrol();
    for (const p of ["abuse/bans", "abuse/stats", "abuse/reports"]) assert.equal((await h.adm("GET", p, { session: s })).status, 404, p);
  } finally { await h.close(); }
});

test("AB-02 sliding windows per address and per network", () => {
  const x = mk({ TRELLIS_SYNC_ABUSE_LIMITS: "signup:3/5/3600" });
  try {
    const c = (ip) => x.a.check("signup", { ip });
    for (let i = 0; i < 3; i++) assert.equal(c("10.0.0.1").action, "allow");
    const d = c("10.0.0.1");
    assert.equal(d.action, "deny"); assert.equal(d.reason, "rate_ip"); assert.ok(d.retryAfterMs > 0 && d.retryAfterMs <= HOUR);
    assert.equal(c("10.0.0.2").action, "allow", "another address of the network still has its own budget");
    // the network: 5 in the window (an attempt refused by the address limit is not counted again for the network)
    assert.equal(c("10.0.0.3").action, "allow");
    assert.equal(c("10.0.0.4").reason, "rate_net");
    assert.equal(c("10.0.1.1").action, "allow", "another /24");
    // sliding: after 30 minutes the old hits are still in the window; after 61 they are gone
    x.t.now += 30 * MIN; assert.equal(c("10.0.0.4").action, "deny");
    x.t.now += 31 * MIN; assert.equal(c("10.0.0.1").action, "allow", "the hour slid past the first hits");
    // IPv6: one /64 is one address, one /56 one network
    const y = mk({ TRELLIS_SYNC_ABUSE_LIMITS: "signin:2/2/600" });
    const s = ip => y.a.check("signin", { ip }).reason;
    assert.equal(s("2001:db8:0:1::1"), "ok"); assert.equal(s("2001:db8:0:1::2"), "ok");
    assert.equal(s("2001:db8:0:1:ffff::9"), "rate_ip", "same /64");
    assert.equal(s("2001:db8:0:2::1"), "rate_net", "same /56 (2001:db8:0:0/56)");
    assert.equal(s("2001:db8:0:100::1"), "ok", "another /56");
    y.done();
    assert.equal(A.subnetKey("2001:db8:0:1::1"), "2001:db8:0:0::/56");
    assert.equal(A.subnetKey("::ffff:192.0.2.7"), "192.0.2.0/24");
    assert.equal(A.subnetKey("garbage"), "unknown");
    // the window itself
    const t = { now: 0 }; const w = A.createSlidingWindow(2, 1000, () => t.now, 3);
    assert.equal(w.hit("a"), 1); t.now = 500; assert.equal(w.hit("a"), 2); assert.equal(w.retryAfterMs("a"), 500);
    t.now = 1000; assert.equal(w.count("a"), 1); assert.equal(w.retryAfterMs("a"), 0);
    w.hit("b"); w.hit("c"); w.hit("d"); assert.equal(w.size, 3, "bounded keys");
    for (let i = 0; i < 100; i++) w.hit("z"); assert.ok(w.count("z") <= 3, "a key keeps at most max + 1 hits");
  } finally { x.done(); }
});

test("AB-03 per-subject limits and the sign-in pause", () => {
  const x = mk();
  try {
    // a library: 50 invites a day from any address
    let r; for (let i = 0; i < 51; i++) r = x.a.check("invite", { ip: "203.0." + (i % 250) + ".1", ns: "lib1" });
    assert.equal(r.reason, "rate_subject");
    assert.equal(x.a.check("invite", { ip: "198.51.100.1", ns: "lib2" }).action, "allow");
    // sign-in: three reported failures, then a growing pause
    const em = "Bob@Example.org";
    for (let i = 0; i < 3; i++) { assert.equal(x.a.check("signin", { ip: "192.0.2.1", email: em }).action, "allow"); x.a.report("signin", { ip: "192.0.2.1", email: em, outcome: "fail" }); }
    let v = x.a.check("signin", { ip: "192.0.2.1", email: "bob@example.org" });
    assert.equal(v.action, "delay"); assert.equal(v.reason, "backoff"); assert.equal(v.retryAfterMs, 2000);
    x.t.now += 2001; assert.equal(x.a.check("signin", { ip: "192.0.2.1", email: em }).action, "allow");
    x.a.report("signin", { ip: "192.0.2.1", email: em, outcome: "fail" });
    v = x.a.check("signin", { ip: "192.0.2.1", email: em }); assert.equal(v.retryAfterMs, 4000, "doubles");
    x.a.report("signin", { ip: "192.0.2.1", email: em, outcome: "ok" });
    assert.equal(x.a.check("signin", { ip: "192.0.2.1", email: em }).action, "allow", "a success clears it");
  } finally { x.done(); }
});

test("AB-04 e-mail domain rules", () => {
  const file = path.join(os.tmpdir(), "p-abuse-disp-" + process.pid + ".txt");
  fs.writeFileSync(file, "# operator list\nthrowaway.example\n  burner.test  # trailing comment\nnot a domain\n");
  const x = mk({ TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE: file, TRELLIS_SYNC_ABUSE_EMAIL_DENY: "spam.example" });
  try {
    const r = e => x.a.check("signup", { ip: "192.0.2." + Math.floor(Math.random() * 250), email: e }).reason;
    assert.equal(r("a@mailinator.com"), "disposable_email", "built in");
    assert.equal(r("a@mx.mailinator.com"), "disposable_email", "a subdomain");
    assert.equal(r("a@throwaway.example"), "disposable_email", "the operator's file");
    assert.equal(r("a@burner.test"), "disposable_email");
    assert.equal(r("a@x.spam.example"), "email_domain_denied");
    assert.equal(r("not-an-address"), "email_invalid");
    assert.equal(r("a@b@c.example"), "email_invalid");
    assert.equal(r("a@good.example"), "ok");
    assert.equal(x.a.check("reset", { ip: "192.0.2.9", email: "a@mailinator.com" }).action, "allow", "reset is not a sign-up: domain rules do not apply");
    const y = mk({ TRELLIS_SYNC_ABUSE_EMAIL_ALLOW: "corp.example,mailinator.com" });
    assert.equal(y.a.emailVerdict("a@corp.example"), null);
    assert.equal(y.a.emailVerdict("a@team.corp.example"), null);
    assert.equal(y.a.emailVerdict("a@other.example"), "email_domain_not_allowed");
    assert.equal(y.a.emailVerdict("a@mailinator.com"), null, "the allow list wins over the disposable list");
    y.done();
  } finally { x.done(); fs.rmSync(file, { force: true }); }
});

test("AB-05 bans: automatic, expiring, persistent", () => {
  const t = { now: Date.UTC(2026, 11, 4, 12) };
  const x = mk({ TRELLIS_SYNC_ABUSE_LIMITS: "signup:1/1000/3600", TRELLIS_SYNC_ABUSE_BAN_MINUTES: "30" }, t);
  try {
    const ip = "198.51.100.7";
    x.a.check("signup", { ip });
    for (let i = 0; i < 20; i++) assert.equal(x.a.check("signup", { ip }).reason, "rate_ip");
    const b = x.a.check("signin", { ip });
    assert.equal(b.action, "deny"); assert.equal(b.reason, "banned", "20 refusals → banned for every kind");
    assert.ok(b.retryAfterMs > 29 * MIN && b.retryAfterMs <= 30 * MIN);
    assert.equal(x.events.filter(e => e.event === "abuse.ban").length, 1);
    assert.deepEqual(x.a.bans().map(z => z.key), ["ip:" + ip]);
    x.a.flush();
    // a restart keeps it
    const a2 = A.createAbuse({ config: x.cfg, dataDir: x.dir, clock: () => new Date(t.now) });
    assert.equal(a2.check("signin", { ip }).reason, "banned");
    t.now += 30 * MIN + 1;
    assert.equal(a2.check("signin", { ip }).action, "allow", "expired");
    assert.equal(a2.bans().length, 0);
    // reported failures and abuse ban too
    for (let i = 0; i < 30; i++) x.a.report("signin", { ip: "192.0.2.50", outcome: "fail" });
    assert.ok(x.a.banned("ip:192.0.2.50"));
    for (let i = 0; i < 4; i++) x.a.report("publish", { ip: "192.0.2.60", outcome: "abuse" });
    assert.ok(x.a.banned("ip:192.0.2.60"));
    // bans by e-mail, domain, network, library
    x.a.ban("domain:evil.example", 10, "spam wave", "admin:x");
    assert.equal(x.a.check("signup", { ip: "203.0.113.1", email: "z@evil.example" }).reason, "banned");
    x.a.ban("net:203.0.113.0/24", 10);
    assert.equal(x.a.check("publish", { ip: "203.0.113.200", ns: "n" }).reason, "banned");
    x.a.ban("ns:lib9", 10);
    assert.equal(x.a.check("webhook", { ip: "192.0.2.200", ns: "lib9" }).reason, "banned");
    assert.throws(() => x.a.ban("user:bob", 10), /ban key/);
    assert.equal(x.a.unban("ns:lib9"), true); assert.equal(x.a.unban("ns:lib9"), false);
    // a corrupt file is ignored
    fs.writeFileSync(path.join(x.dir, "_abuse-bans.json"), "{not json");
    assert.equal(A.createAbuse({ config: x.cfg, dataDir: x.dir, clock: () => new Date(t.now) }).bans().length, 0);
  } finally { x.done(); }
});

test("AB-06 admin ban API: authentication, CRUD, audit", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE: "1" });
  try {
    assert.equal((await h.adm("GET", "abuse/bans")).status, 401);
    assert.equal((await h.adm("POST", "abuse/bans", { body: { key: "ip:1.2.3.4" } })).status, 401);
    assert.equal((await h.api("GET", "/admin/api/abuse/bans")).status, 401, "a library token is not an admin session");
    assert.equal((await h.adm("DELETE", "abuse/bans/ip%3A1.2.3.4")).status, 401);
    assert.equal((await h.adm("GET", "abuse/stats")).status, 401);
    const s = await h.enrol();
    const c = await h.adm("POST", "abuse/bans", { body: { key: "ip:192.0.2.1", minutes: 15, reason: "manual" }, session: s });
    assert.equal(c.status, 201, c.text); assert.equal(c.json.by.startsWith("admin:"), true);
    assert.equal((await h.adm("POST", "abuse/bans", { body: { key: "user:x" }, session: s })).status, 400);
    assert.equal((await h.adm("POST", "abuse/bans", { body: { key: "ip:1.1.1.1", minutes: 0 }, session: s })).status, 400);
    const l = await h.adm("GET", "abuse/bans", { session: s });
    assert.deepEqual(l.json.bans.map(b => b.key), ["ip:192.0.2.1"]);
    assert.equal(h.app.edge.abuse.check("signup", { ip: "192.0.2.1" }).reason, "banned");
    assert.equal((await h.adm("DELETE", "abuse/bans/" + encodeURIComponent("ip:192.0.2.1"), { session: s })).status, 200);
    assert.equal((await h.adm("DELETE", "abuse/bans/" + encodeURIComponent("ip:192.0.2.1"), { session: s })).status, 404);
    const st = await h.adm("GET", "abuse/stats", { session: s });
    assert.equal(st.status, 200); assert.equal(st.json.enabled, true); assert.equal(st.json.bans, 0);
    const ev = h.audit().map(e => e.event);
    assert.ok(ev.includes("abuse.ban") && ev.includes("abuse.unban"));
    // other admin routes still reach src/admin.js
    assert.equal((await h.adm("GET", "admins", { session: s })).status, 200);
  } finally { await h.close(); }
});

test("AB-07 metrics and the standard answer", async () => {
  const h = await start({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_LIMITS: "signup:1/10/60" });
  try {
    const { createNodeMetrics } = require("../src/node-metrics");
    const nm = createNodeMetrics({ config: h.config, version: "test" });
    nm.bindApp(h.app);
    h.app.edge.abuse.check("signup", { ip: "192.0.2.1" });
    const v = h.app.edge.abuse.check("signup", { ip: "192.0.2.1" });
    const text = await nm.registry.metricsText();
    nm.stop();
    assert.match(text, /trellis_abuse_checks_total\{kind="signup",action="allow"\} 1/);
    assert.match(text, /trellis_abuse_checks_total\{kind="signup",action="deny"\} 1/);
    assert.match(text, /trellis_abuse_denied_total\{reason="rate_ip"\} 1/);
    assert.match(text, /trellis_abuse_bans 0/);
    assert.ok(!text.includes("192.0.2"), "no address in a label");
    let out = null;
    h.app.edge.abuse.respond({}, (res, status, body, headers) => { out = { status, body, headers }; }, v);
    assert.equal(out.status, 429); assert.equal(out.body.code, "rate_ip"); assert.ok(Number(out.headers["Retry-After"]) >= 1);
    h.app.edge.abuse.respond({}, (res, status, body) => { out = { status, body }; }, { action: "deny", reason: "disposable_email" });
    assert.equal(out.status, 403);
  } finally { await h.close(); }
});

test("AB-08 configuration is validated", () => {
  const env = e => Object.assign({ TRELLIS_SYNC_TOKENS: TOKEN_A }, e);
  assert.deepEqual(loadConfig(env({ TRELLIS_SYNC_ABUSE_LIMITS: "signup:3/10/3600, signin:30/150/600" })).abuseLimits, { signup: [3, 10, 3600], signin: [30, 150, 600] });
  for (const bad of ["signup:3/10", "nope:1/1/1", "signup:1/1/0", "signup:a/b/c"]) assert.throws(() => loadConfig(env({ TRELLIS_SYNC_ABUSE_LIMITS: bad })), /TRELLIS_SYNC_ABUSE_LIMITS/, bad);
  assert.throws(() => loadConfig(env({ TRELLIS_SYNC_ABUSE_POW: "sometimes" })), /TRELLIS_SYNC_ABUSE_POW/);
  assert.throws(() => loadConfig(env({ TRELLIS_SYNC_ABUSE_POW_KINDS: "signup,bogus" })), /POW_KINDS/);
  assert.throws(() => loadConfig(env({ TRELLIS_SYNC_ABUSE_EMAIL_DENY: "not a domain" })), /EMAIL_DENY/);
  const c = loadConfig(env({}));
  assert.equal(c.abuse, false); assert.equal(c.statusPage, false); assert.equal(c.abuseReports, false); assert.equal(c.abusePow, "off");
  assert.equal(loadConfig(env({ TRELLIS_SYNC_ABUSE: "1" })).abuseReports, true, "reports follow the abuse switch");
  assert.equal(loadConfig(env({ TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_REPORTS: "0" })).abuseReports, false);
  assert.equal(loadConfig(env({ TRELLIS_SYNC_ABUSE_POW_BITS: "99" })).abusePowBits, 16, "out of range → default");
});
