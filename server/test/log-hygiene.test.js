"use strict";
/* Log hygiene (docs/OPERATIONS.md "Logs"): with every request logged, no token, path secret, credential query parameter or
 * secret address reaches the structured log; the logger's scrubber (src/log.js) also masks credentials that an error
 * message or stack happens to quote. Run: node --test test/log-hygiene.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const { createLogger, redactPath, scrub } = require("../src/log");

test("LOG-01 every request logged: no bearer token, path secret, query credential or unlisted page address in the log", async () => {
  const lines = [];
  const h = await startApp({ TRELLIS_SYNC_LOG_REQUESTS: "1", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" },
    { logger: createLogger("debug", l => lines.push(l), { secrets: [TOKEN_A, TOKEN_B] }) });
  try {
    const api = await h.api("POST", "/v1/api-tokens", { body: { label: "bot", scopes: ["read"] } });
    assert.equal(api.status, 201);
    const cal = await h.api("POST", "/v1/calendar-feed");
    const calSecret = String((cal.json && (cal.json.url || cal.json.feedUrl)) || "").split("/").pop().replace(/\.ics$/, "");
    const secrets = [TOKEN_A, TOKEN_B, api.json.token, "querysecret0123456789", "accesstok0123456789", "mcpsecret0123456789abcd", "brokersecret0123456789ab",
      "emailsecret0123456789ab", "thin_hooksecret0123456789", "UnlistedSlug0123456789abcdef", "tapi_madeup0123456789abcdef"].concat(calSecret.length >= 16 ? [calSecret] : []);
    await h.api("GET", "/v1/tasks?token=querysecret0123456789&access_token=accesstok0123456789");
    await h.api("GET", "/v1/tasks", { token: api.json.token });
    await h.api("GET", "/v1/tasks", { token: "tapi_madeup0123456789abcdef" }); // a wrong token: 401, still logged
    await h.api("POST", "/mcp/mcpsecret0123456789abcd", { token: null, body: {} });
    await h.api("POST", "/broker/brokersecret0123456789ab", { token: null, body: {} });
    await h.api("POST", "/v1/email-in/emailsecret0123456789ab", { token: null, body: {} });
    await h.api("POST", "/hooks/in/thin_hooksecret0123456789", { token: null, body: {} });
    await h.api("GET", "/p/UnlistedSlug0123456789abcdef", { token: null });
    if (calSecret) await h.api("GET", `/calendar/${calSecret}.ics`, { token: null });
    const log = lines.join("\n");
    assert.ok(lines.filter(l => JSON.parse(l).msg === "request").length >= 9, "the requests were logged");
    for (const s of secrets) assert.ok(!log.includes(s), "the log holds no " + s.slice(0, 12) + "…");
    assert.match(log, /"\/mcp\/<secret>"/); assert.match(log, /"\/p\/<secret>"/); assert.match(log, /"\/v1\/tasks"/);
  } finally { await h.close(); }
});

test("LOG-02 the scrubber masks credentials quoted by messages and stacks, keeps ordinary text", () => {
  const lines = []; const log = createLogger("info", l => lines.push(l), { secrets: ["configured-token-0123456789"] });
  const err = new Error("GET https://user:hunter2pass@dav.example.com/x?api_key=AKIA0123456789&ok=1 failed with Authorization: Bearer abcdefghijklmnop0123 for configured-token-0123456789");
  log.error("handler error", { err: String(err.stack), nested: { list: ["Basic dXNlcjpwYXNzd29yZA==", "tcap_abcdefgh12345678"], url: "/calendar/abcdefghijklmnop1234.ics" } });
  const out = lines.join("\n");
  for (const s of ["hunter2pass", "AKIA0123456789", "abcdefghijklmnop0123", "configured-token-0123456789", "dXNlcjpwYXNzd29yZA==", "tcap_abcdefgh12345678", "abcdefghijklmnop1234"]) assert.ok(!out.includes(s), "masked: " + s);
  assert.match(out, /ok=1/); assert.match(out, /dav\.example\.com/); assert.match(out, /Bearer <redacted>/);
  assert.equal(scrub("Token rotation done for 3 devices; see /v1/tasks?limit=5"), "Token rotation done for 3 devices; see /v1/tasks?limit=5", "ordinary text unchanged");
  assert.equal(redactPath("/p/my-public-alias"), "/p/my-public-alias", "custom page aliases are public names and stay");
  assert.equal(redactPath("/p/UnlistedSlug0123456789abcdef/form?x=1"), "/p/<secret>/form");
});
