"use strict";
/* Red-team round 10: the server-side ref check of a server-token publish (src/spaces.js holdsRecord, src/app.js). Each
   failed before the fix.
   R10-01 the server cannot verify a client-built view copy (a saved filter: ref view:filter:…): it accepts it; the app
          enforces (app/test/r10.smoke.js R10S-01). Kept here as the documented premise.
   R10-02 a publish reads no space data per request: only the caller's own spaces are consulted, each space's record ids
          are kept in memory and read again only after the space's data changed; other people's spaces are never read.
   R10-03 the 403 space_content answer no longer depends on spaces the caller did not create (no cross-tenant oracle);
          a deleted record of the caller's own space no longer counts; the caller's own live space record still does
          (SE-14 semantics). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startSpaces, TOKEN_A, TOKEN_B } = require("./helpers");

const snapOf = (extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: {}, projects: {}, pages: {}, settings: {}, tombstones: {} }, extra);

describe("red team R10: the publish ref check", () => {
  let h, s, ws, T0;
  const probe = async (token, ref, kind = "view") => {
    const x = await h.api("POST", "/v1/publish", { token, body: { kind, ref, title: "probe", doc: kind === "page" ? { md: "x" } : { columns: ["a"], rows: [] } } });
    if (x.json && x.json.id) await h.api("DELETE", "/v1/publish/" + x.json.id, { token });
    return x.status + (x.json && x.json.code ? " " + x.json.code : "");
  };
  before(async () => {
    h = await startSpaces();
    s = await h.mkSpace("Alice's private team", {}, TOKEN_A); ws = "sp" + s.spaceId; T0 = Date.now();
    const r = await h.api("PUT", "/v1/data", { token: s.token, headers: { "If-Match": "*" }, body: snapOf({
      projects: { projAcquire: { id: "projAcquire", name: "Acquisition", workspaceId: ws, updatedAt: T0 } },
      pages: { pgHiring: { id: "pgHiring", title: "Hiring plan", body: "secret", workspaceId: ws, updatedAt: T0 }, pgGone: { id: "pgGone", title: "old", body: "", workspaceId: ws, updatedAt: T0, deletedAt: T0 } } }) });
    assert.equal(r.status, 200, r.text);
  });
  after(async () => { await h.close(); });

  test("R10-03 another account learns nothing about spaces it did not create", async () => {
    const res = {}; for (const ref of ["page:pgHiring", "page:pgNope", "view:project:projAcquire", "form:projAcquire", "form:projNope", "board:pgGone"]) res[ref] = await probe(TOKEN_B, ref);
    assert.deepEqual([...new Set(Object.values(res))], ["201"], "every probe answers the same: " + JSON.stringify(res));
  });
  test("R10-03 the creator's own space: a live record is refused (SE-14), a deleted one is not", async () => {
    assert.equal(await probe(TOKEN_A, "page:pgHiring"), "403 space_content");
    assert.equal(await probe(TOKEN_A, "form:projAcquire"), "403 space_content");
    assert.equal(await probe(TOKEN_A, "tree:pgHiring"), "403 space_content", "a page with its sub-pages (tree:) is caught by its first page like page:");
    assert.equal(await probe(TOKEN_A, "board:pgGone"), "201", "a deleted record does not count");
    assert.equal(await probe(TOKEN_A, "page:pgNope"), "201");
  });
  test("R10-02 no space data is read per request; a change is read once; other people's spaces are never read", async () => {
    const st = h.app.spaces.refStats; assert.ok(st && typeof st.parses === "number", "the check keeps its ids in memory");
    // Bob's own spaces with data
    const big = "x".repeat(16 * 1024); const mine = [];
    for (let i = 0; i < 3; i++) {
      const b = await h.mkSpace("Big " + i, {}, TOKEN_B); mine.push(b);
      const pages = {}; for (let k = 0; k < 20; k++) pages["b" + i + "_" + k] = { id: "b" + i + "_" + k, title: "t", body: big, workspaceId: "sp" + b.spaceId, updatedAt: T0 };
      const r = await h.api("PUT", "/v1/data", { token: b.token, headers: { "If-Match": "*" }, body: snapOf({ pages }) }); assert.equal(r.status, 200, r.text);
    }
    const p0 = st.parses;
    assert.equal(await probe(TOKEN_B, "page:nothere", "page"), "201");
    assert.ok(st.parses - p0 <= 3, "the first request reads Bob's 3 spaces at most once each: " + (st.parses - p0));
    const p1 = st.parses;
    for (let i = 0; i < 5; i++) assert.equal(await probe(TOKEN_B, "page:nothere" + i, "page"), "201");
    assert.equal(st.parses, p1, "later requests read nothing");
    assert.equal(await probe(TOKEN_B, "page:b1_3", "page"), "403 space_content", "Bob's own space record is still caught");
    // a write to one of Bob's spaces: read once again
    const r = await h.api("PUT", "/v1/data", { token: mine[0].token, headers: { "If-Match": "*" }, body: snapOf({ pages: { fresh1: { id: "fresh1", title: "f", body: "", workspaceId: "sp" + mine[0].spaceId, updatedAt: T0 + 5 } } }) });
    assert.equal(r.status, 200, r.text);
    assert.equal(await probe(TOKEN_B, "page:fresh1", "page"), "403 space_content", "the new record is seen after the write");
    assert.equal(st.parses, p1 + 1, "exactly the changed space was read again");
    // Alice's space is never read for Bob: a write there costs Bob's requests nothing
    await h.api("PUT", "/v1/data", { token: s.token, headers: { "If-Match": "*" }, body: snapOf({ pages: { pgHiring: { id: "pgHiring", title: "Hiring plan 2", body: "secret", workspaceId: ws, updatedAt: T0 + 9 } } }) });
    const p2 = st.parses; assert.equal(await probe(TOKEN_B, "page:pgHiring", "page"), "201"); assert.equal(st.parses, p2, "Bob's request read no space of Alice's");
  });
  test("R10-01 premise: a client-built view copy of an unmappable ref is accepted (the app enforces; documented)", async () => {
    assert.equal(await probe(TOKEN_B, "view:filter:x"), "201");
  });
});
