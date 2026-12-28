"use strict";
/* The input checks of a new API token (/v1/api-tokens) and MCP secret (/v1/mcp-keys) in src/handlers/secrets.js: one case
 * per message (clean code audit A7 step 8). Test ids TRQ-xx.
 *   TRQ-01 parseTokenLimits: projects (not a list of ids, too many), expiresAt (not a date), expiresInDays (out of
 *          range), an expiry in the past; the accepted forms and their values
 *   TRQ-02 both routes: a missing label or name, unknown or empty scopes, and the shared limit messages, each a 400 with
 *          its message; a good request answers 201 with the parsed limits */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");
const { parseTokenLimits } = require("../src/handlers/secrets");

const NOW = Date.UTC(2026, 11, 19, 12);
const bad = (body, re) => assert.throws(() => parseTokenLimits(body, NOW), e => e.status === 400 && re.test(e.message), JSON.stringify(body));

test("TRQ-01 parseTokenLimits: each refusal and the accepted forms", () => {
  bad({ projects: ["ok", "not ok"] }, /`projects` must be a list of project ids/);
  bad({ projects: [42] }, /`projects` must be a list/);
  bad({ projects: Array.from({ length: 101 }, (_, i) => "p" + i) }, /`projects` must be a list/);
  bad({ expiresAt: "tomorrow-ish" }, /`expiresAt` must be a date/);
  for (const d of [0, -1, 3651, "x"]) bad({ expiresInDays: d }, /`expiresInDays` must be 1-3650/);
  bad({ expiresAt: "2026-12-01T00:00:00Z" }, /the expiry date is in the past/);
  assert.deepEqual(parseTokenLimits({}, NOW), { projects: [], expiresAt: null });
  assert.deepEqual(parseTokenLimits({ projects: ["a", "a", "b-2"], expiresInDays: 1 }, NOW), { projects: ["a", "b-2"], expiresAt: "2026-12-20T12:00:00.000Z" });
  assert.equal(parseTokenLimits({ expiresAt: "2027-01-01", expiresInDays: 0 }, NOW).expiresAt, "2027-01-01T00:00:00.000Z", "expiresAt wins over expiresInDays");
  assert.equal(parseTokenLimits({ expiresAt: "", expiresInDays: 2 }, NOW).expiresAt, "2026-12-21T12:00:00.000Z", "an empty expiresAt falls back to expiresInDays");
});

test("TRQ-02 the API token and MCP secret routes refuse each bad field with its message", async () => {
  const h = await startApp();
  try {
    const post = async (p, body, re) => { const r = await h.api("POST", p, { body }); assert.equal(r.status, 400, p + " " + JSON.stringify(body) + " " + r.text); assert.match(r.json.error, re); };
    await post("/v1/api-tokens", { scopes: ["read"] }, /send a `label`/);
    await post("/v1/api-tokens", { label: "x", scopes: [] }, /`scopes` must list one or more of read, write, capture/);
    await post("/v1/api-tokens", { label: "x", scopes: ["root"] }, /`scopes` must list/);
    await post("/v1/mcp-keys", { scopes: ["read"] }, /send a `name` for the MCP secret/);
    await post("/v1/mcp-keys", { name: "x", scopes: ["root"] }, /`scopes` must list one or more of/);
    for (const [p, base] of [["/v1/api-tokens", { label: "x", scopes: ["read"] }], ["/v1/mcp-keys", { name: "x" }]]) {
      await post(p, Object.assign({ projects: ["no spaces"] }, base), /`projects` must be a list of project ids/);
      await post(p, Object.assign({ expiresAt: "soon" }, base), /`expiresAt` must be a date/);
      await post(p, Object.assign({ expiresInDays: 9999 }, base), /`expiresInDays` must be 1-3650/);
      await post(p, Object.assign({ expiresAt: "2001-01-01" }, base), /the expiry date is in the past/);
      const ok = await h.api("POST", p, { body: Object.assign({ projects: ["p1"], expiresInDays: 30 }, base) });
      assert.equal(ok.status, 201, ok.text);
      assert.deepEqual(ok.json.projects, ["p1"]); assert.ok(Date.parse(ok.json.expiresAt) > Date.now());
    }
  } finally { await h.close(); }
});
