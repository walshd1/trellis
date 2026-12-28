"use strict";
/* SSRF in outgoing server requests (independent audit, round 8). Test ids SSRF-xx.
   Every check runs against a REAL sync-server child process (node src/server.js) with test/fixtures/dns-shim.js preloaded:
   the shim gives public-looking names (*.public-example.com) A/AAAA records of loopback, link-local, private, CGNAT,
   multicast, unspecified, IPv6 and IPv4-mapped IPv6 addresses, as an attacker's own DNS zone could. A local "internal"
   listener on 127.0.0.1 stands in for internal services (cloud metadata, admin panels) and counts every TCP connection and
   request that reaches it. Covered paths: outgoing webhooks (save, delivery, Send test), the Slack digest (save, Post now),
   Web Push endpoints (subscribe, push), task-source base URLs (save, sync), link previews and plug-in download; DNS
   changes after a URL was saved, DNS rebinding between the check and the connection, redirects, and the operator
   allow-lists (TRELLIS_SYNC_HOOK_ALLOW_HOSTS, TRELLIS_SYNC_SOURCE_ALLOW_HOSTS). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");
const { freePort } = require("./ha-helpers");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { ipBlocked } = require("../src/safe-fetch");

const TOKEN = "token-ssrf-0123456789abcdef";
const SHIM = path.join(__dirname, "fixtures", "dns-shim.js");
const PUBLIC_IP = "93.184.216.34";
const PRIVATE_NAMES = {
  "internal.public-example.com": "127.0.0.1",
  "metadata.public-example.com": "169.254.169.254",
  "lan.public-example.com": "192.168.1.1",
  "ten.public-example.com": "10.0.0.5",
  "cgnat.public-example.com": "100.64.0.1",
  "zero.public-example.com": "0.0.0.0",
  "mcast.public-example.com": "224.0.0.1",
  "v6loop.public-example.com": "::1",
  "v6unspec.public-example.com": "::",
  "v6mapped.public-example.com": "::ffff:127.0.0.1",
  "v6mappedhex.public-example.com": "::ffff:7f00:1",
  "v6mappedmeta.public-example.com": "::ffff:a9fe:a9fe",
  "v6ll.public-example.com": "fe80::1",
  "v6ula.public-example.com": "fd00::1",
  "v6mcast.public-example.com": "ff02::1",
  "nat64.public-example.com": "64:ff9b::7f00:1",
  "mixed.public-example.com": [PUBLIC_IP, "127.0.0.1"],
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

describe("SSRF-01..09 outgoing requests to user-supplied URLs (real server process, DNS shim)", () => {
  let child, base, dnsFile, dataDir, P, internal, closedPort, closedHold, logs = "";
  const hits = []; let conns = 0;
  const setDns = extra => fs.writeFileSync(dnsFile, JSON.stringify(Object.assign({}, PRIVATE_NAMES, { "redir.public-example.com": "127.0.0.1", "flip.public-example.com": PUBLIC_IP }, extra)));
  const api = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: Object.assign({ Authorization: `Bearer ${TOKEN}` }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json, text };
  };
  const reached = (from, re) => hits.slice(from).filter(x => re.test(x.url));
  const keys = (() => { const e = crypto.createECDH("prime256v1"); e.generateKeys(); return { p256dh: e.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") }; })();

  before(async () => {
    internal = http.createServer((req, res) => {
      let b = ""; req.on("data", d => (b += d)); req.on("end", () => {
        hits.push({ method: req.method, url: req.url, host: req.headers.host, event: req.headers["x-trellis-event"] || null });
        if (req.url.startsWith("/redir-allowed")) { res.writeHead(302, { Location: `http://redir.public-example.com:${P}/internal-admin?via=allowed` }); return res.end(); }
        if (req.url.startsWith("/redir-private")) { res.writeHead(302, { Location: `http://internal.public-example.com:${P}/internal-admin?via=private` }); return res.end(); }
        if (req.url.startsWith("/redir-literal")) { res.writeHead(307, { Location: `http://127.0.0.1:${P}/internal-admin?via=literal` }); return res.end(); }
        if (req.url.startsWith("/ghok/issues")) { res.writeHead(302, { Location: "/gh2/issues?state=all" }); return res.end(); }
        if (req.url.startsWith("/ghbad/issues")) { res.writeHead(302, { Location: `http://internal.public-example.com:${P}/internal-admin?via=source` }); return res.end(); }
        if (req.url.startsWith("/gh2/issues")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end("[]"); }
        if (req.url.startsWith("/page")) { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<title>Page</title>"); }
        res.writeHead(201, { "Content-Type": "application/json" }); res.end("{}");
      });
    });
    internal.on("connection", () => { conns++; });
    await new Promise(r => internal.listen(0, "127.0.0.1", r)); P = internal.address().port;
    // an address that answers nothing: the port stays held by a listener that drops every connection, so a test file
    // running in parallel can't bind it (a port freed by closing its listener can be reused before SSRF-03 runs)
    closedHold = net.createServer(sock => sock.destroy());
    await new Promise(r => closedHold.listen(0, "127.0.0.1", r)); closedPort = closedHold.address().port;
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ssrf-"));
    dnsFile = path.join(dataDir, "dns.json"); setDns();
    const port = await freePort(); base = `http://127.0.0.1:${port}`;
    const env = Object.assign({}, process.env, {
      TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_DATA_DIR: path.join(dataDir, "data"), PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: "off",
      TRELLIS_SYNC_INTEGRATIONS_TICK_MS: "0", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_LOG_LEVEL: "warn", TRELLIS_TEST_DNS_FILE: dnsFile,
      TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "redir.public-example.com", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "redir.public-example.com", TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "redir.public-example.com",
      HTTPS_PROXY: "", HTTP_PROXY: "", https_proxy: "", http_proxy: "", NO_PROXY: "*", NODE_OPTIONS: "",
    });
    fs.mkdirSync(env.TRELLIS_SYNC_DATA_DIR);
    child = spawn(process.execPath, ["--require", SHIM, path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", d => { logs += d; }); child.stderr.on("data", d => { logs += d; });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/health")).ok) return; } catch { /* starting */ } await sleep(100); }
    throw new Error("server did not start: " + logs);
  });
  after(async () => {
    if (child) { child.kill("SIGTERM"); await new Promise(r => child.once("exit", r)); }
    await new Promise(r => internal.close(r));
    await new Promise(r => closedHold.close(r));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test("SSRF-01 address checks: IPv4 and IPv6 private, loopback, link-local, CGNAT, multicast, unspecified and IPv4-mapped forms", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
      "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::ffff:10.0.0.1", "fe80::1", "fec0::1", "fd00::1", "fc00::1", "ff02::1", "64:ff9b::7f00:1", "2002:7f00:1::1", "::127.0.0.1"])
      assert.equal(ipBlocked(ip), true, ip);
    for (const ip of ["8.8.8.8", PUBLIC_IP, "2606:4700::1111", "::ffff:8.8.8.8", "2a00:1450:4001::200e"]) assert.equal(ipBlocked(ip), false, ip);
  });

  test("SSRF-01b the rest of the IANA special-purpose registries (in step with the app's W10A.hostOk and the desktop shell)", () => {
    for (const ip of ["192.0.2.1", "192.0.0.9", "192.88.99.1", "198.51.100.7", "203.0.113.5", "198.18.0.1", "240.0.0.1", "64:ff9b:1::a00:1", "64:ff9b:1::5db8:d822",
      "100::1", "100:0:0:1::1", "2001::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "2001:2::1", "2001:10::1", "2001:20::1", "2001:db8::1", "3fff::1", "5f00::1", "::ffff:0:a00:1"])
      assert.equal(ipBlocked(ip), true, ip);
    for (const ip of ["64:ff9b::5db8:d822", "2001:4860:4860::8888", "2620:fe::fe", "1.1.1.1"]) assert.equal(ipBlocked(ip), false, ip);
  });

  test("SSRF-02 / SRV-OUTBOUND-04 outgoing webhooks: a private address literal is refused when saved; a name is not looked up then, and a delivery to a name with a private A/AAAA record (every range, IPv6, IPv4-mapped) contacts nothing and fails like an unknown name", async () => {
    const c0 = conns;
    for (const lit of [`http://[::ffff:7f00:1]:${P}/hook`, `http://[::ffff:127.0.0.1]:${P}/hook`, `http://[::1]:${P}/hook`, `http://0x7f.1:${P}/hook`, `http://2130706433:${P}/hook`, "http://[fe80::1]/hook", "http://[fd00::1]/hook", `http://localhost:${P}/hook`, `http://intranet:${P}/hook`]) {
      const r = await api("PATCH", "/v1/hooks", { outgoing: [{ url: lit }] });
      assert.equal(r.status, 400, `${lit} → ${r.status} ${r.text}`);
      assert.match(r.json.error, /private network/);
    }
    const unknown = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://no-such-name.public-example.com:${P}/hook` }] });
    assert.equal(unknown.status, 200, unknown.text);
    const t0 = await api("POST", "/v1/hooks/test", { id: unknown.json.outgoing[0].id });
    assert.equal(t0.json.ok, false);
    for (const name of Object.keys(PRIVATE_NAMES)) {
      const r = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://${name}:${P}/hook` }] });
      assert.equal(r.status, 200, `${name} → ${r.status} ${r.text}: saving looks nothing up`);
      const t = await api("POST", "/v1/hooks/test", { id: r.json.outgoing[0].id });
      assert.equal(t.json.ok, false, name); assert.equal(t.json.status, 0, name);
      assert.equal(t.json.error, t0.json.error, `${name}: the same error as a name that does not resolve`);
    }
    assert.equal(conns, c0, "nothing was contacted");
    await api("PATCH", "/v1/hooks", { outgoing: [] });
  });

  test("SSRF-03 webhooks: DNS that changes after saving is re-checked on every delivery; Send test gives a generic error", async () => {
    const r = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://flip.public-example.com:${P}/flip-hook` }] });
    assert.equal(r.status, 200, r.text); const id = r.json.outgoing[0].id;
    setDns({ "flip.public-example.com": "127.0.0.1" }); // the attacker repoints the name at the internal network
    try {
      const h0 = hits.length, c0 = conns;
      assert.equal((await api("POST", "/v1/tasks", { title: "SSRF probe" })).status, 201);
      await sleep(600);
      assert.deepEqual(reached(h0, /flip-hook/), [], "the task event was not delivered to 127.0.0.1");
      const t = await api("POST", "/v1/hooks/test", { id });
      assert.equal(t.status, 200);
      assert.equal(t.json.ok, false); assert.equal(t.json.status, 0, "no HTTP status of an internal service leaks back");
      assert.equal(conns, c0, "no TCP connection reached the internal listener");
      // the same generic error as for an address nothing listens on: the caller can't tell "blocked" from "unreachable"
      const r2 = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://redir.public-example.com:${closedPort}/x` }] });
      const t2 = await api("POST", "/v1/hooks/test", { id: r2.json.outgoing[0].id });
      assert.equal(t2.json.ok, false); assert.equal(t2.json.status, 0);
      assert.equal(t.json.error, t2.json.error);
      assert.doesNotMatch(String(t.json.error), /HTTP|\d{3}|127\.0|ECONN/);
      const log = (await api("GET", "/v1/hooks")).json;
      assert.equal(log.outgoing[0].lastStatus, null);
    } finally { setDns(); await api("PATCH", "/v1/hooks", { outgoing: [] }); }
  });

  test("SSRF-04 webhooks: the connection is pinned to the checked address (DNS rebinding between check and connect)", async () => {
    // public at save time; then every check sees the public address, a second lookup would see 127.0.0.1
    const ok = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://flip.public-example.com:${P}/rebind-hook` }] });
    assert.equal(ok.status, 200);
    setDns({ "flip.public-example.com": { rebind: [PUBLIC_IP, "127.0.0.1"] } });
    try {
      const h0 = hits.length;
      await api("POST", "/v1/hooks/test", { id: ok.json.outgoing[0].id });
      assert.deepEqual(reached(h0, /rebind-hook/), [], "the request went to the checked public address, not the rebound one");
    } finally { setDns(); await api("PATCH", "/v1/hooks", { outgoing: [] }); }
  });

  test("SSRF-05 webhooks, Slack and Web Push never follow redirects, even from an allow-listed host", async () => {
    const r = await api("PATCH", "/v1/hooks", { outgoing: [{ url: `http://redir.public-example.com:${P}/redir-allowed` }], slack: { url: `http://redir.public-example.com:${P}/redir-literal/slack` } });
    assert.equal(r.status, 200, r.text);
    let h0 = hits.length;
    const t = await api("POST", "/v1/hooks/test", { id: r.json.outgoing[0].id });
    assert.equal(t.json.ok, false); assert.equal(t.json.status, 302, "the allow-listed receiver's own answer is reported");
    const s = await api("POST", "/v1/hooks/slack/test");
    assert.equal(s.json.ok, false);
    await sleep(300);
    assert.deepEqual(reached(h0, /internal-admin/), [], "redirect targets were not requested");
    assert.equal(reached(h0, /redir-/).length, 2);
    await api("PATCH", "/v1/hooks", { outgoing: [], slack: { url: "", digest: false } });
    const sub = await api("POST", "/v1/push/subscriptions", { subscription: { endpoint: `http://redir.public-example.com:${P}/redir-private/push`, keys } });
    assert.equal(sub.status, 201, sub.text);
    h0 = hits.length;
    const pt = await api("POST", "/v1/push/test");
    assert.equal(pt.json.sent, 0);
    await sleep(300);
    assert.deepEqual(reached(h0, /internal-admin/), []);
    assert.equal(reached(h0, /redir-private\/push/).length, 1);
    await api("DELETE", "/v1/push/subscriptions", { endpoint: `http://redir.public-example.com:${P}/redir-private/push` });
  });

  test("SSRF-06 Slack digest: a name is not looked up on save; a private name or DNS changed after saving → Post now reaches nothing, generic error", async () => {
    for (const name of ["internal.public-example.com", "metadata.public-example.com", "v6mapped.public-example.com", "v6loop.public-example.com", "mixed.public-example.com", "flip.public-example.com"]) {
      const r = await api("PATCH", "/v1/hooks", { slack: { url: `https://${name}:${P}/services/T0/B0/x` } });
      assert.equal(r.status, 200, `${name} → ${r.status} ${r.text}`);
      if (name === "flip.public-example.com") setDns({ "flip.public-example.com": "127.0.0.1" });
      try {
        const c0 = conns;
        const s = await api("POST", "/v1/hooks/slack/test");
        assert.equal(s.status, 200); assert.equal(s.json.ok, false); assert.equal(s.json.status, 0);
        assert.ok(s.json.error && !/HTTP|\d{3}|127\.0|private/.test(s.json.error), s.text);
        assert.equal(conns, c0, "no TCP connection reached the internal listener");
      } finally { setDns(); }
    }
    const lit = await api("PATCH", "/v1/hooks", { slack: { url: `https://127.0.0.1:${P}/services/T0/B0/x` } });
    assert.equal(lit.status, 400, "an address literal on a private network is refused when saved");
    await api("PATCH", "/v1/hooks", { slack: { url: "", digest: false } });
  });

  test("SSRF-07 Web Push: a private endpoint literal is refused on subscribe; a private name or DNS changed after subscribing → nothing is pushed there", async () => {
    const lit = await api("POST", "/v1/push/subscriptions", { subscription: { endpoint: `https://[fd00::1]:${P}/push/abc`, keys } });
    assert.equal(lit.status, 400, lit.text);
    for (const name of ["internal.public-example.com", "flip.public-example.com"]) {
      const r = await api("POST", "/v1/push/subscriptions", { subscription: { endpoint: `https://${name}:${P}/push/abc`, keys } });
      assert.equal(r.status, 201, r.text);
      setDns({ "flip.public-example.com": "127.0.0.1" });
      try {
        const c0 = conns;
        const pt = await api("POST", "/v1/push/test");
        assert.equal(pt.status, 200); assert.equal(pt.json.sent, 0); assert.equal(pt.json.failed, 1);
        assert.equal(conns, c0, "no TCP connection reached the internal listener");
      } finally { setDns(); await api("DELETE", "/v1/push/subscriptions", { endpoint: `https://${name}:${P}/push/abc` }); }
    }
  });

  test("SSRF-08 task sources: private addresses refused on save (every runner); names checked on every sync; redirects re-checked hop by hop", async () => {
    for (const type of ["github", "gitlab", "jira", "openproject", "azdo", "linear", "gitea", "redmine", "mstodo"]) {
      const lit = await api("PATCH", "/v1/integrations", { sources: [{ type, baseUrl: `http://127.0.0.1:${P}/api`, token: "t" }] });
      assert.equal(lit.status, 400, `${type} literal`);
      assert.match(lit.json.error, /private network/);
    }
    // a name is not resolved on save (SRV-OUTBOUND-04: the answer would tell what it resolves to); the sync contacts
    // nothing and fails as for a name that does not resolve
    for (const name of ["internal.public-example.com", "metadata.public-example.com", "v6mapped.public-example.com"]) {
      const r = await api("PATCH", "/v1/integrations", { sources: [{ id: "n", type: "github", baseUrl: `http://${name}:${P}/api`, token: "t" }] });
      assert.equal(r.status, 200, `${name} → ${r.status} ${r.text}`);
      const c0 = conns;
      const s = await api("POST", "/v1/integrations/sources/sync", {});
      assert.match(String(s.json.results[0].error), /could not be reached/, name);
      assert.equal(conns, c0, `${name}: no TCP connection reached the internal listener`);
    }
    // saved while public, then repointed at 127.0.0.1: the sync contacts nothing
    let r = await api("PATCH", "/v1/integrations", { sources: [{ id: "flip", type: "github", baseUrl: `http://flip.public-example.com:${P}/gh2`, token: "t" }] });
    assert.equal(r.status, 200, r.text);
    setDns({ "flip.public-example.com": "127.0.0.1" });
    try {
      const c0 = conns;
      const s = await api("POST", "/v1/integrations/sources/sync", {});
      assert.equal(s.status, 200, s.text);
      assert.match(String(s.json.results[0].error), /could not be reached/);
      assert.equal(conns, c0, "no TCP connection reached the internal listener");
    } finally { setDns(); }
    // an allow-listed host (TRELLIS_SYNC_SOURCE_ALLOW_HOSTS) may redirect to itself; a redirect to a private name is refused
    r = await api("PATCH", "/v1/integrations", { sources: [{ id: "ok", type: "github", baseUrl: `http://redir.public-example.com:${P}/ghok`, token: "t" }, { id: "bad", type: "github", baseUrl: `http://redir.public-example.com:${P}/ghbad`, token: "t" }] });
    assert.equal(r.status, 200, r.text);
    const h0 = hits.length;
    const s = await api("POST", "/v1/integrations/sources/sync", {});
    const byId = Object.fromEntries(s.json.results.map(x => [x.id, x]));
    assert.equal(byId.ok.error, null, JSON.stringify(byId.ok));
    assert.equal(reached(h0, /^\/gh2\/issues/).length, 1, "same-host redirect followed");
    assert.match(String(byId.bad.error), /could not be reached/);
    assert.deepEqual(reached(h0, /internal-admin/), [], "redirect to a private name not followed");
    await api("PATCH", "/v1/integrations", { sources: [] });
  });

  test("SSRF-09 link previews and plug-in download: private names refused, redirects from an allowed host to a private one refused", async () => {
    const h0 = hits.length;
    for (const name of ["internal.public-example.com", "v6mapped.public-example.com", "mixed.public-example.com"]) {
      // refused with the answer of a name that does not exist (502), so internal names cannot be told from missing ones
      assert.equal((await api("GET", "/v1/link-preview?url=" + encodeURIComponent(`http://${name}:${P}/page`))).status, 502, name);
      assert.equal((await api("POST", "/v1/plugins/fetch", { url: `http://${name}:${P}/p.zip` })).status, 502, name);
    }
    const lp = await api("GET", "/v1/link-preview?url=" + encodeURIComponent(`http://redir.public-example.com:${P}/redir-private`));
    // the pull-request source: a private name and a missing one get the same answer
    const prs = name => api("POST", "/v1/integrations/prs", { provider: "github", repo: "o/r", base: `https://${name}`, token: "x".repeat(20) });
    const pPriv = await prs("internal.public-example.com"), pGone = await prs("no-such-host.public-example.com");
    assert.equal(pPriv.status, 502, pPriv.text); assert.equal(pGone.status, 502, pGone.text); assert.equal(pPriv.text, pGone.text);
    assert.equal(lp.status, 502, lp.text); // the redirect names a host that resolves to a private address: the "not found" answer
    assert.deepEqual(reached(h0, /internal-admin|\/page|p\.zip/), []);
  });
});
