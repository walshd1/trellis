"use strict";
/* Recovery-phrase sign-in (wave G, FULL-ANYTYPE 103; src/app.js /v1/recovery, store.createSecret {secret};
   docs/SECURITY-MODEL.md "Recovery phrase as the account").

   RS-01  PUT /v1/recovery registers a phrase-derived token (format checked); it then reads and writes the library like the
          server-config token; GET says so; registering it again is a no-op; a second token replaces the first
   RS-02  who may manage it: API tokens and space member tokens get 403; another library cannot take a registered token;
          a configured server token is refused as a sign-in token
   RS-03  DELETE revokes it (401 afterwards); removing the server-config token from the configuration stops it too
   RS-04  the store keeps only the token's SHA-256 (never the token)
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
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write"] } });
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
});
