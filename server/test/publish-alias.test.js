"use strict";
/* Custom addresses for published items (round 10, FULL-APPFLOWY 130; src/publish.js setAlias).
   PA-01 an alias serves the page next to the random link; validation (characters, length, hyphens); set at publish time or later
   PA-02 unique on the server: another namespace (another token) gets 409 alias_taken; the owner may keep its own
   PA-03 a changed alias redirects (301) from the old one; the old one stays reserved; unpublishing frees every address
   PA-04 rotate ("New link") drops the alias and its redirects: every old address answers 404 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");

const pub = (h, body, token) => h.api("POST", "/v1/publish", { body, token });
const get = async (h, path) => { const r = await fetch(h.base + path, { redirect: "manual" }); return { status: r.status, text: await r.text(), location: r.headers.get("location") }; };
const page = (title, extra = {}) => Object.assign({ kind: "page", ref: "p-" + title, title, doc: { md: "Body of " + title } }, extra);

describe("published items: custom addresses", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(async () => { await h.close(); });

  test("PA-01 an alias serves the page; the random link keeps working; bad aliases are refused", async () => {
    const r = await pub(h, page("Roadmap", { alias: "team-roadmap" }));
    assert.equal(r.status, 201, r.text); assert.equal(r.json.alias, "team-roadmap"); assert.match(r.json.aliasUrl, /\/p\/team-roadmap$/);
    const a = await get(h, "/p/team-roadmap"); assert.equal(a.status, 200); assert.match(a.text, /Body of Roadmap/);
    assert.equal((await get(h, r.json.path)).status, 200, "the random link still works");
    for (const bad of ["ab", "-team", "team-", "te--am", "Team", "team plan", "team_plan", "a".repeat(61), "../x"]) {
      const x = await h.api("PUT", "/v1/publish/" + r.json.id, { body: { alias: bad } });
      assert.equal(x.status, 400, bad + ": " + x.text);
    }
    const later = await pub(h, page("Notes"));
    const s = await h.api("PUT", "/v1/publish/" + later.json.id, { body: { alias: "meeting-notes-2026" } });
    assert.equal(s.status, 200, s.text); assert.equal((await get(h, "/p/meeting-notes-2026")).status, 200, "set after publishing");
    assert.equal((await get(h, "/p/no-such-alias")).status, 404);
  });

  test("PA-02 unique on the server", async () => {
    const mine = await pub(h, page("Mine", { alias: "shared-name" }));
    assert.equal(mine.status, 201, mine.text);
    const other = await pub(h, page("Other", { alias: "shared-name" }), TOKEN_B);
    assert.equal(other.status, 409, other.text); assert.equal(other.json.code, "alias_taken");
    const o2 = await pub(h, page("Other"), TOKEN_B);
    assert.equal((await h.api("PUT", "/v1/publish/" + o2.json.id, { body: { alias: "shared-name" }, token: TOKEN_B })).status, 409, "on update too");
    assert.equal((await h.api("PUT", "/v1/publish/" + mine.json.id, { body: { alias: "shared-name", title: "Mine 2" } })).status, 200, "the holder keeps it");
    assert.match((await get(h, "/p/shared-name")).text, /Body of Mine/);
  });

  test("PA-03 a changed alias redirects; unpublishing frees all addresses", async () => {
    const r = await pub(h, page("Moving", { alias: "old-place" }));
    assert.equal((await h.api("PUT", "/v1/publish/" + r.json.id, { body: { alias: "new-place" } })).status, 200);
    const g = await get(h, "/p/old-place"); assert.equal(g.status, 301); assert.equal(g.location, "/p/new-place");
    assert.equal((await get(h, "/p/new-place")).status, 200);
    const o = await pub(h, page("Squatter", { alias: "old-place" }), TOKEN_B);
    assert.equal(o.status, 409, "an old address stays reserved while the item lives");
    assert.equal((await h.api("DELETE", "/v1/publish/" + r.json.id)).status, 200);
    for (const a of ["old-place", "new-place"]) assert.equal((await get(h, "/p/" + a)).status, 404, a + " is gone");
    assert.equal((await pub(h, page("Reuse", { alias: "new-place" }), TOKEN_B)).status, 201, "freed for anyone");
  });

  test("PA-04 rotate drops the alias and its redirects", async () => {
    const r = await pub(h, page("Leaked", { alias: "leaked-plan" }));
    await h.api("PUT", "/v1/publish/" + r.json.id, { body: { alias: "leaked-plan-2" } });
    const rot = await h.api("POST", `/v1/publish/${r.json.id}/rotate`);
    assert.equal(rot.status, 200); assert.equal(rot.json.alias, null);
    for (const p of ["/p/leaked-plan", "/p/leaked-plan-2", r.json.path]) assert.equal((await get(h, p)).status, 404, p);
    assert.equal((await get(h, rot.json.path)).status, 200, "the new random link works");
    assert.ok(TOKEN_A);
  });
});
