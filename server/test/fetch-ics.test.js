"use strict";
/* Wave-6 server: W6S-01 GET /v1/fetch-ics (calendar feeds whose hosts block browser CORS), SSRF-safe. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, TOKEN_A } = require("./helpers");
const { ipBlocked, checkUrl } = require("../src/fetch-ics");

const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:e1\r\nDTSTART:20261118T090000Z\r\nDTEND:20261118T100000Z\r\nSUMMARY:Board meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

describe("W6S-01 calendar feed fetch through the sync server", () => {
  let h, feed, feedBase, hits = 0;
  before(async () => {
    feed = http.createServer((req, res) => {
      hits++;
      if (req.url === "/cal.ics") { res.writeHead(200, { "Content-Type": "text/calendar" }); return res.end(ICS); }
      if (req.url === "/redir") { res.writeHead(302, { Location: "/cal.ics" }); return res.end(); }
      if (req.url === "/to-private") { res.writeHead(302, { Location: "http://10.0.0.5/cal.ics" }); return res.end(); }
      if (req.url === "/loop") { res.writeHead(302, { Location: "/loop" }); return res.end(); }
      if (req.url === "/html") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<html>nope</html>"); }
      if (req.url === "/big") { res.writeHead(200, { "Content-Type": "text/calendar" }); res.write("BEGIN:VCALENDAR\r\n"); return res.end("X".repeat(3000)); }
      if (req.url === "/slow") { setTimeout(() => { try { res.writeHead(200); res.end(ICS); } catch (e) {} }, 1500); return; }
      res.writeHead(404); res.end();
    });
    await new Promise(r => feed.listen(0, "127.0.0.1", r));
    feedBase = `http://127.0.0.1:${feed.address().port}`;
    // The feed is on loopback, so the test server explicitly allows that one address (operator opt-in list).
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_ICS_FETCH_MAX_BYTES: "2000", TRELLIS_SYNC_ICS_FETCH_TIMEOUT_MS: "800" });
  });
  after(async () => { await h.close(); feed.close(); });
  const get = (u, o) => h.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent(u), o);

  test("fetches an allowed feed and returns text/calendar; follows a redirect", async () => {
    let r = await get(feedBase + "/cal.ics");
    assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/calendar/); assert.match(r.text, /Board meeting/);
    r = await get(feedBase + "/redir"); assert.equal(r.status, 200); assert.match(r.text, /BEGIN:VCALENDAR/);
  });
  test("needs the full bearer token", async () => {
    const r = await get(feedBase + "/cal.ics", { token: null }); assert.equal(r.status, 401);
  });
  test("blocks private, loopback and metadata addresses (also via redirect) and odd schemes", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      for (const u of [feedBase + "/cal.ics", "http://localhost:9000/x.ics", "http://169.254.169.254/latest/meta-data", "http://[::1]:8080/a.ics", "http://10.1.2.3/a.ics", "http://[::ffff:127.0.0.1]/a.ics", "http://0.0.0.0:8000/a.ics"]) {
        const r = await h2.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent(u)); assert.equal(r.status, 403, u + " → " + r.status + " " + r.text);
      }
      for (const u of ["file:///etc/passwd", "ftp://example.com/a.ics", "gopher://x", "http://user:pw@example.com/a.ics", "http://example.com:22/a.ics", "not a url"]) {
        const r = await h2.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent(u)); assert.equal(r.status, 400, u + " → " + r.status);
      }
    } finally { await h2.close(); }
    const r = await get(feedBase + "/to-private"); assert.equal(r.status, 403, "redirect to a private address is refused");
  });
  test("a public-looking name that resolves to a private address is refused (DNS check, pinned connection)", async () => {
    const h3 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { icsLookup: async () => [{ address: "192.168.1.10", family: 4 }] });
    // refused with the answer of a name that does not exist: a token holder cannot tell which names exist inside the
    // server's network (regression: 403 "private network" against 502 "not found")
    const h4 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { icsLookup: async () => { throw Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }); } });
    try {
      const priv = await h3.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent("https://calendar.example.com/feed.ics"));
      const none = await h4.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent("https://calendar.example.com/feed.ics"));
      assert.equal(priv.status, 502); assert.equal(none.status, 502); assert.equal(priv.text, none.text);
      assert.match(priv.json.error, /could not be found, or it is on a private network/);
    } finally { await h3.close(); await h4.close(); }
  });
  test("size, time, redirect-loop and content limits", async () => {
    assert.equal((await get(feedBase + "/big")).status, 413);
    assert.equal((await get(feedBase + "/slow")).status, 504);
    assert.equal((await get(feedBase + "/loop")).status, 502);
    assert.equal((await get(feedBase + "/html")).status, 422);
    assert.equal((await get(feedBase + "/missing")).status, 502);
    assert.equal((await h.api("POST", "/v1/fetch-ics?url=x")).status, 405);
  });
  test("can be turned off", async () => {
    const h4 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ICS_FETCH: "off" });
    try { assert.equal((await h4.api("GET", "/v1/fetch-ics?url=" + encodeURIComponent("https://example.com/a.ics"))).status, 404); } finally { await h4.close(); }
  });
  test("address classification", () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "172.16.5.4", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fc00::1", "fe80::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::"]) assert.ok(ipBlocked(ip), ip);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.ok(!ipBlocked(ip), ip);
    assert.equal(checkUrl("webcal://example.com/a.ics").protocol, "https:");
  });
});

describe("W6S-02 Planner default plan on the server: new Trellis tasks are created in Planner", () => {
  let h, api, now;
  before(async () => {
    const planner = [{ id: "P1", title: "Q4 plan", percentComplete: 0, createdDateTime: "2026-11-10T07:00:00Z", "@odata.etag": 'W/"abc"' }]; let n = 1; const calls = [];
    const server = http.createServer((req, res) => {
      let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
        const u = new URL(req.url, "http://x"); calls.push({ m: req.method, path: u.pathname, body, ifMatch: req.headers["if-match"] || "" });
        const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
        if (req.headers.authorization !== "Bearer ms") return json(401, {});
        if (u.pathname === "/graph/me/planner/tasks") return json(200, { value: planner });
        if (u.pathname === "/graph/planner/tasks" && req.method === "POST") { const b = JSON.parse(body); const t = Object.assign({ id: "P" + (++n), percentComplete: 0, createdDateTime: "2026-11-16T09:00:00Z", "@odata.etag": 'W/"n' + n + '"' }, b); planner.push(t); return json(201, t); }
        const m = /^\/graph\/planner\/tasks\/(\w+)$/.exec(u.pathname);
        if (m && req.method === "DELETE") { const i = planner.findIndex(x => x.id === m[1]); if (i < 0) return json(404, {}); if (req.headers["if-match"] !== planner[i]["@odata.etag"]) return json(412, {}); planner.splice(i, 1); return json(204); }
        if (m && req.method === "PATCH") return json(204);
        json(404, {});
      });
    });
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    api = { base: `http://127.0.0.1:${server.address().port}`, planner, calls, close: () => new Promise(c => server.close(c)) };
    now = new Date(2026, 10, 16, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fake APIs (SSRF allow-list) */ }, { clock: () => new Date(now) });
  });
  after(async () => { await h.close(); await api.close(); });
  test("planId/bucketId are kept on the source; create and delete reach Planner", async () => {
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "pl", type: "planner", baseUrl: `${api.base}/graph`, token: "ms", writeBack: true, planId: "PLAN1", bucketId: "B1" }] } });
    const cfg = (await h.api("GET", "/v1/integrations")).json;
    assert.deepEqual([cfg.sources[0].planId, cfg.sources[0].bucketId], ["PLAN1", "B1"]);
    let r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} }); assert.equal(r.json.results[0].created, 1);
    const q4 = (await h.api("GET", "/v1/tasks?all=1")).json.tasks.find(t => t.title === "Q4 plan");
    now = new Date(2026, 10, 16, 9, 30);
    const made = (await h.api("POST", "/v1/tasks", { body: { title: "Book venue", props: { projectId: q4.projectId, status: "next", due: "2026-12-02" } } })).json;
    now = new Date(2026, 10, 16, 9, 40);
    r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.json.results[0].error, null); assert.equal(r.json.results[0].createdRemote, 1);
    const p = api.planner.find(x => x.title === "Book venue");
    assert.ok(p && p.planId === "PLAN1" && p.bucketId === "B1" && /^2026-12-02/.test(p.dueDateTime), JSON.stringify(p));
    now = new Date(2026, 10, 16, 9, 50);
    await h.api("DELETE", `/v1/tasks/${made.id}`);
    now = new Date(2026, 10, 16, 10, 0);
    r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.json.results[0].deletedRemote, 1);
    assert.ok(!api.planner.some(x => x.title === "Book venue"));
    assert.ok(api.calls.some(c => c.m === "DELETE" && /^W\//.test(c.ifMatch)));
  });
});
