"use strict";
/* Round-2 Plane server pieces:
   PRS-01 POST /v1/integrations/prs pages past 100 through the SSRF-safe fetcher (a local fake GitHub, allow-listed), the token is
          passed on and never returned; private hosts that are not allow-listed are refused; bad input is refused.
          With commits: true the newest commits come too (one request more, same token); a refused commits request
          leaves the pull requests in place with an empty list; without the flag no commits request is made.
   PRS-02 follow e-mails (src/integrations.js): changes to subscribed items since the last mail, by event, and the
          settings switches.
   PRS-03 the follow e-mail leaves out your own edits unless email.followMine (round-3 audit fix). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");
const { followChanges } = (() => { const I = require("../src/integrations"); return { followChanges: I.createIntegrations({ store: { withLock: (k, f) => f() }, service: {}, config: { tokens: [] } }).followChanges }; })();

describe("PRS-01 pull requests through the sync server", () => {
  let h, gh, seenAuth = [], seenPaths = [];
  before(async () => {
    gh = http.createServer((req, res) => {
      seenAuth.push(req.headers.authorization || "");
      const u = new URL(req.url, "http://x"); const page = +u.searchParams.get("page") || 1; seenPaths.push(u.pathname);
      if (u.pathname === "/repos/o/r/commits") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify([{ sha: "a".repeat(40), commit: { message: "Fix APP-3 sign-in\n\nLonger text\u0007", author: { date: "2026-12-01T10:00:00Z" } }, html_url: "https://example.test/o/r/commit/aaa" }, { sha: "b".repeat(40), commit: { message: "chore" }, html_url: "" }])); }
      if (u.pathname === "/repos/o/none/commits") { res.writeHead(409, { "Content-Type": "application/json" }); return res.end("{}"); }
      const n = page === 1 ? 100 : page === 2 ? 30 : 0;
      const list = Array.from({ length: n }, (x, i) => ({ id: page * 1000 + i, number: page * 1000 + i, title: `Fix APP-${i + 1}`, body: "", head: { ref: "b" }, state: i % 3 ? "open" : "closed", merged_at: i % 3 === 0 ? "2026-11-01T00:00:00Z" : null, html_url: `https://github.com/o/r/pull/${i}`, updated_at: "2026-11-10T00:00:00Z" }));
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(list));
    });
    await new Promise(r => gh.listen(0, "127.0.0.1", r));
    h = await startApp({ TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" });
  });
  after(async () => { await h.close(); gh.close(); });
  test("pages past the first 100 and keeps the token out of the answer", async () => {
    const base = `http://127.0.0.1:${gh.address().port}`;
    const r = await h.api("POST", "/v1/integrations/prs", { body: { provider: "github", repo: "o/r", base, token: "ghp_SECRET123" } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.items.length, 130); assert.equal(r.json.pages, 2);
    assert.ok(r.json.items.some(x => x.state === "merged") && r.json.items.every(x => /^gh\d+$/.test(x.id)));
    assert.ok(seenAuth.every(a => a === "Bearer ghp_SECRET123")); assert.doesNotMatch(r.text, /SECRET/);
  });
  test("commits come only when asked for, and a refused commits request keeps the pull requests", async () => {
    const base = `http://127.0.0.1:${gh.address().port}`, body = { provider: "github", repo: "o/r", base, token: "not-a-real-token" };
    seenPaths.length = 0; seenAuth.length = 0; const plain = await h.api("POST", "/v1/integrations/prs", { body });
    assert.equal("commits" in plain.json, false); assert.ok(!seenPaths.includes("/repos/o/r/commits"));
    const r = await h.api("POST", "/v1/integrations/prs", { body: { ...body, commits: true } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.items.length, 130);
    assert.deepEqual(r.json.commits, [{ provider: "github", id: "a".repeat(40), title: "Fix APP-3 sign-in", text: "Fix APP-3 sign-in  Longer text ", url: "https://example.test/o/r/commit/aaa", at: "2026-12-01T10:00:00Z" }, { provider: "github", id: "b".repeat(40), title: "chore", text: "chore", url: "", at: "" }]);
    assert.ok(seenAuth.length === 5 && seenAuth.every(a => a === "Bearer not-a-real-token")); assert.doesNotMatch(r.text, /not-a-real/);
    const none = await h.api("POST", "/v1/integrations/prs", { body: { ...body, repo: "o/none", commits: true } });
    assert.equal(none.status, 200, none.text); assert.deepEqual([none.json.items.length, none.json.commits], [130, []]);
    assert.equal((await h.api("POST", "/v1/integrations/prs", { body: { ...body, commits: "yes" } })).json.commits, undefined);
    const { commitsGitlab, commitsGithub } = require("../src/prsync");
    assert.deepEqual(commitsGitlab([{ id: "c".repeat(40), title: "APP-9 fix", message: "APP-9 fix\n\nbody", web_url: "https://gitlab.example/x/-/commit/ccc", committed_date: "2026-12-02T08:00:00Z" }, null]), [{ provider: "gitlab", id: "c".repeat(40), title: "APP-9 fix", text: "APP-9 fix  body", url: "https://gitlab.example/x/-/commit/ccc", at: "2026-12-02T08:00:00Z" }, { provider: "gitlab", id: "", title: "", text: "", url: "", at: "" }]);
    assert.deepEqual([commitsGithub(null), commitsGithub({}), commitsGitlab("x")], [[], [], []]);
  });
  test("refuses bad input and private hosts that are not allow-listed", async () => {
    assert.equal((await h.api("POST", "/v1/integrations/prs", { body: { provider: "github", repo: "../etc", token: "x" } })).status, 400);
    assert.equal((await h.api("POST", "/v1/integrations/prs", { body: { provider: "github", repo: "o/r", token: "" } })).status, 400);
    assert.equal((await h.api("POST", "/v1/integrations/prs", { body: { provider: "github", repo: "o/r", token: "x", base: "file:///etc" } })).status, 400);
    const h2 = await startApp({});
    try { const r = await h2.api("POST", "/v1/integrations/prs", { body: { provider: "github", repo: "o/r", token: "x", base: `http://127.0.0.1:${gh.address().port}` } }); assert.equal(r.status, 403, r.text); }
    finally { await h2.close(); }
    assert.equal((await h.api("POST", "/v1/integrations/prs", { token: null, body: { provider: "github", repo: "o/r", token: "x" } })).status, 401);
  });
});

describe("PRS-02 follow e-mails", () => {
  test("changes to followed items since the last mail, by event", () => {
    const snap = { tasks: {
      a: { id: "a", title: "A", subscribed: true, activity: [{ at: 100, field: "state", to: "Done" }, { at: 300, field: "priority", to: 4 }] },
      b: { id: "b", title: "B", subscribed: false, activity: [{ at: 300, field: "state", to: "Done" }] },
      c: { id: "c", title: "C", subscribed: true, activity: [{ at: 400, field: "assignees", to: ["Sam"] }] },
    } };
    assert.deepEqual(followChanges(snap, 200, ["state", "prop", "assign"]).map(x => x.t.id), ["c", "a"]);
    assert.deepEqual(followChanges(snap, 200, ["state"]).map(x => x.t.id), []);
    assert.deepEqual(followChanges(snap, 0, ["state"]).map(x => [x.t.id, x.changes.length]), [["a", 1]]);
  });
  /* PRS-03 (round-3 audit fix, FULL-PLANE bug 7) the follow e-mail leaves out your own edits (activity by "you", made on
     your devices) unless email.followMine is on. Failed before the fix. */
  test("PRS-03 your own edits are not mailed unless followMine", async () => {
    const snap = { tasks: {
      a: { id: "a", title: "Cache layer", subscribed: true, activity: [{ at: 300, field: "status", to: "done", by: "you" }] },
      b: { id: "b", title: "Login", subscribed: true, activity: [{ at: 300, field: "status", to: "done", by: "you" }, { at: 310, field: "status", to: "next", by: "api" }] },
    } };
    assert.deepEqual(followChanges(snap, 200, ["state"]).map(x => [x.t.id, x.changes.length]), [["b", 1]], "only the change made by someone else");
    assert.deepEqual(followChanges(snap, 200, ["state"], true).map(x => x.t.id).sort(), ["a", "b"], "followMine: your own edits too");
    const h = await startApp({});
    try {
      const r = await h.api("PATCH", "/v1/integrations", { body: { email: { to: "me@example.org", followMine: true } } });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.email.followMine, true);
      assert.equal((await h.api("GET", "/v1/integrations")).json.email.followMine, true);
    } finally { await h.close(); }
  });
  test("the settings switches: e-mail needs an address; followEvents is checked", async () => {
    const h = await startApp({});
    try {
      assert.equal((await h.api("PATCH", "/v1/integrations", { body: { email: { follow: true } } })).status, 400);
      const ok = await h.api("PATCH", "/v1/integrations", { body: { email: { to: "me@example.org", follow: true, followEvents: ["state", "comment"] } } });
      assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.email.follow, true); assert.deepEqual(ok.json.email.followEvents, ["state", "comment"]); assert.ok(ok.json.email.lastFollow > 0);
      assert.equal((await h.api("PATCH", "/v1/integrations", { body: { email: { followEvents: ["nope"] } } })).status, 400);
    } finally { await h.close(); }
  });
});
