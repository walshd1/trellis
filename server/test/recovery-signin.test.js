"use strict";
/* Recovery-phrase sign-in (wave G, FULL-ANYTYPE 103; src/handlers/secrets.js /v1/recovery, store.createSecret {secret};
   docs/SECURITY-MODEL.md "Recovery phrase as the account").

   RS-01  PUT /v1/recovery registers a phrase-derived token (format checked); it then reads and writes the library like the
          server-config token; GET says so; registering it again is a no-op; a second token replaces the first
   RS-02  who may manage it: API tokens and space member tokens get 403; another library cannot take a registered token;
          a configured server token is refused as a sign-in token
   RS-03  DELETE revokes it (401 afterwards); removing the server-config token from the configuration stops it too
   RS-04  the store keeps only the token's SHA-256 (never the token)
   RS-05  revoke: the sign-in token gets 401 on every route at once (sync, REST, events, CalDAV, token management); API
          and capture tokens made through it are revoked with it (the owner's own stay); its open event stream ends
   RS-06  a device signed in with the words may DELETE (revoke itself) but may not PUT a sign-in token (403
          recovery_self), so after a revoke it can't register itself again
   RS-07  replacing the token (a changed phrase): the old token gets 401 everywhere, what it made goes, the new one works
   RS-08  GET reports off / on since createdAt / via which sign-in (no-store)
   Run: cd server && node --test test/recovery-signin.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, startSpaces, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");

const tok = () => "trp_" + crypto.randomBytes(32).toString("base64url");

describe("recovery-phrase sign-in (/v1/recovery)", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_AUTH_FAIL_MAX: "0" }); });
  after(async () => { await h.close(); });

  test("RS-01 register, sign in with it, replace", async () => {
    for (const bad of [undefined, "short", "trp_" + "a".repeat(42), "xyz_" + "a".repeat(43), 42]) assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: bad } })).status, 400, String(bad));
    assert.deepEqual((await h.api("GET", "/v1/recovery")).json.set, false);
    const t1 = tok();
    assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t1 } })).status, 201);
    assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t1 } })).status, 200, "the same token again: already registered");
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("dev-a", { t1: task("t1", "From the token") }) })).status, 200);
    const g = await h.api("GET", "/v1/data", { token: t1 });
    assert.equal(g.status, 200); assert.equal(g.json.tasks.t1.title, "From the token", "the phrase sign-in reads the same library");
    assert.equal((await h.api("PUT", "/v1/data", { token: t1, body: snap("dev-b", { t2: task("t2", "From the phrase", { updatedAt: 2000 }) }) })).status, 200, "and writes it");
    assert.ok((await h.api("GET", "/v1/data")).json.tasks.t2);
    const st = await h.api("GET", "/v1/recovery", { token: t1 }); assert.equal(st.json.set, true); assert.equal(st.json.via, "recovery");
    const t2 = tok();
    assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t2 } })).status, 201);
    assert.equal((await h.api("GET", "/v1/data", { token: t1 })).status, 401, "the replaced token no longer signs in");
    assert.equal((await h.api("GET", "/v1/data", { token: t2 })).status, 200);
  });

  test("RS-02 who may manage it", async () => {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write", "library"] } });
    assert.equal((await h.api("PUT", "/v1/recovery", { token: api.json.token, body: { token: tok() } })).status, 403, "API tokens can't");
    assert.equal((await h.api("GET", "/v1/recovery", { token: api.json.token })).status, 403);
    const t = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t } })).status, 201);
    assert.equal((await h.api("PUT", "/v1/recovery", { token: TOKEN_B, body: { token: t } })).status, 409, "another library cannot take it");
    assert.equal((await h.api("GET", "/v1/data", { token: t })).status, 200, "and it still signs in to the first library");
    const s = await startSpaces();
    try {
      const sp = await s.mkSpace("Team"); const m = await s.member(sp.spaceId, "admin");
      assert.equal((await s.api("PUT", "/v1/recovery", { token: m.token, body: { token: tok() } })).status, 403, "space member tokens can't");
      assert.equal((await s.api("PUT", "/v1/recovery", { body: { token: TOKEN_B } })).status, 400, "a server token is not a sign-in token (format)");
    } finally { await s.close(); }
  });

  test("RS-03 revoke; a removed server token takes its sign-in with it", async () => {
    const t = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { token: TOKEN_B, body: { token: t } })).status, 201);
    assert.equal((await h.api("GET", "/v1/data", { token: t })).status, 200);
    const d = await h.api("DELETE", "/v1/recovery", { token: TOKEN_B }); assert.equal(d.json.removed, 1);
    assert.equal((await h.api("GET", "/v1/data", { token: t })).status, 401);
    // the same data directory under a configuration without TOKEN_B: its registered sign-in no longer works
    const t3 = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { token: TOKEN_B, body: { token: t3 } })).status, 201);
    const h2 = await startApp({ TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: h.dataDir });
    try { assert.equal((await h2.api("GET", "/v1/data", { token: t3 })).status, 401); } finally { await new Promise(r => h2.app.server.close(r)); }
  });

  test("RS-04 only the hash is stored", async () => {
    const t = tok(); await h.api("PUT", "/v1/recovery", { body: { token: t } });
    const all = fs.readFileSync(path.join(h.dataDir, "_secrets.json"), "utf8");
    assert.ok(!all.includes(t) && all.includes(crypto.createHash("sha256").update(t).digest("hex")));
  });
  test("RS-05 revoke: the sign-in token gets 401 on every route at once, with what it made and its open streams", async () => {
    await h.api("DELETE", "/v1/recovery");
    const t = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t } })).status, 201);
    // what the phrase-signed device makes while signed in: an API token, a capture token
    const api = await h.api("POST", "/v1/api-tokens", { token: t, body: { label: "kept?", scopes: ["read", "library"] } }); assert.equal(api.status, 201);
    const cap = await h.api("POST", "/v1/capture-tokens", { token: t, body: { label: "kept?" } }); assert.equal(cap.status, 201);
    const mine = await h.api("POST", "/v1/api-tokens", { body: { label: "the owner's", scopes: ["read", "library"] } }); assert.equal(mine.status, 201);
    assert.equal((await h.api("GET", "/v1/data", { token: api.json.token })).status, 200);
    const ctl = new AbortController(); const ev = await fetch(h.base + "/v1/events", { headers: { Authorization: "Bearer " + t }, signal: ctl.signal });
    assert.equal(ev.status, 200, "an event stream opened with the sign-in token"); const rd = ev.body.getReader(); await rd.read();
    const d = await h.api("DELETE", "/v1/recovery"); assert.equal(d.status, 200); assert.equal(d.json.removed, 1); assert.equal(d.json.dropped, 2, "the API and capture tokens made through it go too");
    const routes = [["GET", "/v1/data"], ["PUT", "/v1/data", snap("dev-x", {})], ["GET", "/v1/tasks"], ["POST", "/v1/tasks", { title: "x" }], ["GET", "/v1/recovery"], ["PUT", "/v1/recovery", { token: tok() }], ["DELETE", "/v1/recovery"], ["GET", "/v1/events"], ["GET", "/v1/api-tokens"], ["POST", "/v1/api-tokens", { label: "x", scopes: ["read", "library"] }]];
    for (const [M, p, body] of routes) assert.equal((await h.api(M, p, { token: t, body })).status, 401, `${M} ${p} after revoke`);
    assert.equal((await fetch(h.base + "/dav/", { method: "PROPFIND", headers: { Authorization: "Bearer " + t, Depth: "0" } })).status, 401, "CalDAV too");
    assert.equal((await h.api("GET", "/v1/data", { token: api.json.token })).status, 401, "the API token it made");
    assert.equal((await h.api("POST", "/v1/capture", { token: cap.json.token, body: { title: "x" } })).status, 401, "the capture token it made");
    assert.equal((await h.api("GET", "/v1/data", { token: mine.json.token })).status, 200, "the owner's own API token stays");
    const end = await Promise.race([(async () => { for (;;) { const r = await rd.read().catch(() => ({ done: true })); if (r.done) return "ended"; } })(), new Promise(r => setTimeout(() => r("open"), 2000))]);
    assert.equal(end, "ended", "its open event stream is closed"); ctl.abort();
  });

  test("RS-06 a device signed in with the words may revoke itself but not register a sign-in token", async () => {
    const t = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t } })).status, 201);
    for (const nt of [tok(), t]) { const r = await h.api("PUT", "/v1/recovery", { token: t, body: { token: nt } }); assert.equal(r.status, 403, "PUT via the sign-in itself"); assert.equal(r.json.code, "recovery_self"); }
    assert.equal((await h.api("GET", "/v1/data", { token: t })).status, 200, "the refused PUT changed nothing");
    const d = await h.api("DELETE", "/v1/recovery", { token: t }); assert.equal(d.status, 200); assert.equal(d.json.removed, 1, "self-revoke");
    assert.equal((await h.api("PUT", "/v1/recovery", { token: t, body: { token: t } })).status, 401, "and it can't come back by itself");
    assert.equal((await h.api("GET", "/v1/recovery")).json.set, false);
  });

  test("RS-07 replacing the token (a changed phrase): the old one gets 401, the new one works, what the old made goes", async () => {
    const t1 = tok(); assert.equal((await h.api("PUT", "/v1/recovery", { body: { token: t1 } })).status, 201);
    const api = await h.api("POST", "/v1/api-tokens", { token: t1, body: { label: "old", scopes: ["read", "library"] } }); assert.equal(api.status, 201);
    const t2 = tok(); const r = await h.api("PUT", "/v1/recovery", { body: { token: t2 } });
    assert.equal(r.status, 201); assert.equal(r.json.replaced, true); assert.equal(r.json.dropped, 1);
    for (const p of ["/v1/data", "/v1/recovery", "/v1/tasks"]) assert.equal((await h.api("GET", p, { token: t1 })).status, 401, "old token " + p);
    assert.equal((await h.api("GET", "/v1/data", { token: api.json.token })).status, 401, "what the old sign-in made");
    assert.equal((await h.api("GET", "/v1/data", { token: t2 })).status, 200);
    await h.api("DELETE", "/v1/recovery");
  });

  test("RS-08 GET reports the state: off, on since <date>, and through which sign-in", async () => {
    let g = await h.api("GET", "/v1/recovery"); assert.equal(g.status, 200); assert.deepEqual([g.json.set, g.json.createdAt, g.json.via], [false, null, "token"]);
    assert.match(g.headers.get("cache-control") || "", /no-store/);
    const t = tok(); const p = await h.api("PUT", "/v1/recovery", { body: { token: t } });
    g = await h.api("GET", "/v1/recovery"); assert.equal(g.json.set, true); assert.equal(g.json.createdAt, p.json.createdAt); assert.ok(!Number.isNaN(Date.parse(g.json.createdAt)));
    assert.equal((await h.api("GET", "/v1/recovery", { token: t })).json.via, "recovery");
    await h.api("DELETE", "/v1/recovery"); assert.equal((await h.api("GET", "/v1/recovery")).json.set, false);
  });
});
