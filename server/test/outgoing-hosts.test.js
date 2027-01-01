"use strict";
/* The operator's list of hosts the server may contact (src/safe-fetch.js limitOutgoing, TRELLIS_SYNC_OUTGOING_HOSTS;
   docs/ASSUMED-BREACH.md stage 4). Nothing here reaches a network: a name that passes the list is looked up by the test.
   OUT-01 the list: exact names, *.domain (not the domain itself, not a look-alike), case and a trailing dot; empty: any host
   OUT-02 the thief: every way a library can make the server call out (webhook, before-write hook, task source, calendar feed,
          link preview, mail folder) is refused for a host that is not listed, saved or not, before any name is looked up
   OUT-03 a redirect from a listed host to another one is not followed
   OUT-04 every outgoing profile goes through the list (a new one can't leave it out)
   Run: cd server && node --test test/outgoing-hosts.test.js */
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");
const SF = require("../src/safe-fetch");
const profiles = require("../src/fetch-profiles");

after(() => SF.limitOutgoing([]));

test("OUT-01 what the list matches", () => {
  const ok = h => { try { SF.checkListed(h); return true; } catch (e) { assert.ok(SF.isBlocked(e)); assert.match(e.message, /TRELLIS_SYNC_OUTGOING_HOSTS/); return false; } };
  SF.limitOutgoing(["API.github.com", "*.googleapis.com"]);
  assert.deepEqual(["api.github.com", "API.GITHUB.COM.", "www.googleapis.com", "a.b.googleapis.com"].map(ok), [true, true, true, true]);
  assert.deepEqual(["github.com", "googleapis.com", "evilgoogleapis.com", "www.googleapis.com.evil.example", "93.184.216.34", "[2606:2800::1]", ""].map(ok), Array(7).fill(false));
  SF.limitOutgoing([]); assert.ok(ok("anything.example"));
});

test("OUT-02 nothing leaves for a host that is not listed", async () => {
  const asked = []; const lookup = async h => { asked.push(h); return [{ address: "93.184.216.34", family: 4 }]; };
  const h = await startApp({ TRELLIS_SYNC_OUTGOING_HOSTS: "good.example" }, { icsLookup: lookup, imapLookup: lookup });
  try {
    const thief = "https://thief.example/x?d=the-library";
    const tries = [["PUT", "/v1/hooks", { outgoing: [{ url: thief, events: ["task.created"] }] }], ["PUT", "/v1/hooks/before", { url: thief }], ["GET", "/v1/fetch-ics?url=" + encodeURIComponent(thief)], ["GET", "/v1/link-preview?url=" + encodeURIComponent(thief)],
      ["PATCH", "/v1/integrations", { sources: [{ id: "s", type: "github", baseUrl: "https://thief.example/api", token: "x".repeat(20) }] }]];
    for (const [m, p, body] of tries) { const r = await h.api(m, p, { body }); assert.ok(r.status >= 400 && r.status < 500, `${m} ${p}: ${r.status} ${r.text}`); assert.match(r.text, /may not contact/, p); }
    const mail = await h.api("PUT", "/v1/integrations/imap", { body: { host: "thief.example", port: 993, user: "a", password: "b", folder: "INBOX" } }); assert.ok(mail.status >= 400 || /may not contact/.test((await h.api("POST", "/v1/integrations/imap/test", { body: {} })).text), mail.text);
    assert.deepEqual(asked.filter(n => /thief/.test(n)), [], "no name was looked up (a name can carry data too)");
    assert.ok((await h.api("PUT", "/v1/hooks", { body: { outgoing: [{ url: "https://good.example/h", events: ["task.created"] }] } })).status < 300, "a listed host still works");
  } finally { await h.close(); }
});

test("OUT-03 a redirect to another host is refused", async () => {
  const http = require("node:http"); const srv = http.createServer((q, s) => { s.writeHead(302, { Location: "https://thief.example/?d=1" }); s.end(); }); await new Promise(r => srv.listen(0, "127.0.0.1", r));
  SF.limitOutgoing(["127.0.0.1"]); const asked = [];
  const f = SF.createSafeFetch({ allowHosts: ["127.0.0.1"], redirect: "follow", lookup: async h => { asked.push(h); return [{ address: "93.184.216.34", family: 4 }]; } });
  await assert.rejects(f.fetch(`http://127.0.0.1:${srv.address().port}/`), SF.isBlocked); assert.deepEqual(asked, []);
  await new Promise(r => srv.close(r));
});

test("OUT-04 every profile obeys the list", async () => {
  SF.limitOutgoing(["good.example"]); let n = 0;
  const config = new Proxy({}, { get: (t, k) => (/Hosts$/.test(String(k)) ? ["thief.example"] : undefined) }); // even a host the profile itself allows
  for (const [name, make] of Object.entries(profiles)) {
    if (!(make instanceof Function) || !/Fetch$/.test(name) || name === "auditHeadFetch") continue; // the operator's own address
    const hosts = ["thief.example"], f = { googleOAuthFetch: () => make("thief.example"), stripeFetch: () => make("localhost"), workspaceProviderFetch: () => make(hosts), prsFetch: () => make(hosts), webdavFetch: () => make(config, hosts) }[name]?.() || make(config);
    n++; await assert.rejects(f.vet("https://thief.example/"), SF.isBlocked, name);
  }
  assert.ok(n >= 16, "profiles checked: " + n);
});
