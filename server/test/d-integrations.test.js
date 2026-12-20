"use strict";
/* Deferred integrations on the sync server. Test ids DIS-xx.
   - Google token exchange for the web page's two-way calendar sync (src/oauth-google.js) against the app's local fake Google
     OAuth server (app/test/fixtures/fake-google.js), which, like Google for Web clients, demands the client secret.
   - Slack (src/push-hooks.js): one task sent to the incoming webhook, reminders at their time, and capture from a slash command or
     a message action with Slack request signing. A local receiver stands in for hooks.slack.com. No real accounts. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, TOKEN_A } = require("./helpers");
const createFakeGoogle = require("../../app/test/fixtures/fake-google.js");

const b64url = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("DIS-01 Google token exchange through the sync server", () => {
  let g, h, off;
  before(async () => {
    g = await createFakeGoogle({ requireSecret: true, clientSecret: "fake-server-secret" });
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_GOOGLE_CLIENT_ID: g.clientId, TRELLIS_SYNC_GOOGLE_CLIENT_SECRET: "fake-server-secret", TRELLIS_SYNC_GOOGLE_TOKEN_URL: g.base + "/token" });
    off = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  });
  after(async () => { await h.close(); await off.close(); await g.close(); });
  /** The page's half: a PKCE pair and a code from the fake authorize endpoint. */
  async function code(redirect = "https://tasks.example/app/") {
    const verifier = b64url(crypto.randomBytes(48)); const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
    const q = new URLSearchParams({ client_id: g.clientId, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "st", scope: "https://www.googleapis.com/auth/calendar.events", access_type: "offline" });
    const r = await fetch(`${g.base}/o/oauth2/v2/auth?${q}`, { redirect: "manual" });
    return { verifier, redirect, code: new URL(r.headers.get("location")).searchParams.get("code") };
  }
  const form = o => new URLSearchParams(o).toString();
  const post = (srv, body, o = {}) => srv.api("POST", "/v1/oauth/google/token", Object.assign({ raw: body, headers: { "Content-Type": "application/x-www-form-urlencoded" } }, o));

  test("not configured → 501; GET says whether it is", async () => {
    assert.equal((await post(off, form({ grant_type: "refresh_token", refresh_token: "x" }))).status, 501);
    assert.deepEqual((await off.api("GET", "/v1/oauth/google")).json, { configured: false, clientId: null });
    assert.deepEqual((await h.api("GET", "/v1/oauth/google")).json, { configured: true, clientId: g.clientId });
  });
  test("authorization code + PKCE verifier → tokens; the secret is added server-side and never returned; refresh works", async () => {
    const c = await code();
    const r = await post(h, form({ grant_type: "authorization_code", code: c.code, code_verifier: c.verifier, redirect_uri: c.redirect, client_id: g.clientId }));
    assert.equal(r.status, 200, r.text);
    assert.ok(/^at-/.test(r.json.access_token) && /^rt-/.test(r.json.refresh_token) && r.json.expires_in > 0);
    assert.ok(!/fake-server-secret/.test(r.text), "the secret stays on the server");
    assert.equal(r.headers.get("cache-control"), "no-store");
    const sent = new URLSearchParams(g.state.calls.filter(x => x.path === "/token").pop().body);
    assert.equal(sent.get("client_secret"), "fake-server-secret"); assert.equal(sent.get("code_verifier"), c.verifier);
    const rr = await post(h, form({ grant_type: "refresh_token", refresh_token: r.json.refresh_token }));
    assert.equal(rr.status, 200); assert.ok(/^at-/.test(rr.json.access_token) && rr.json.access_token !== r.json.access_token);
    // JSON bodies work too
    const rj = await h.api("POST", "/v1/oauth/google/token", { body: { grant_type: "refresh_token", refresh_token: r.json.refresh_token } });
    assert.equal(rj.status, 200);
  });
  test("Google's errors pass through (a wrong verifier, a revoked refresh token); bad requests are refused before Google is asked", async () => {
    const c = await code();
    const bad = await post(h, form({ grant_type: "authorization_code", code: c.code, code_verifier: "nope", redirect_uri: c.redirect }));
    assert.equal(bad.status, 400); assert.equal(bad.json.error, "invalid_grant");
    const rev = await post(h, form({ grant_type: "refresh_token", refresh_token: "rt-unknown" }));
    assert.equal(rev.status, 400); assert.equal(rev.json.error, "invalid_grant");
    const n = g.state.calls.length;
    assert.equal((await post(h, form({ grant_type: "client_credentials" }))).status, 400);
    assert.equal((await post(h, form({ grant_type: "authorization_code", code: "x" }))).status, 400, "verifier and redirect_uri required");
    assert.equal((await post(h, form({ grant_type: "refresh_token", refresh_token: "x", client_id: "someone-else" }))).status, 400, "only this server's client");
    assert.equal(g.state.calls.length, n, "none of these reached Google");
  });
  test("only full sync tokens: no token → 401, a scoped API token → 403", async () => {
    assert.equal((await post(h, form({ grant_type: "refresh_token", refresh_token: "x" }), { token: null })).status, 401);
    const tok = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "write"] } })).json;
    const sec = tok && (tok.token || tok.secret);
    if (sec) assert.equal((await post(h, form({ grant_type: "refresh_token", refresh_token: "x" }), { token: sec })).status, 403);
  });
});

/** Slack incoming-webhook stand-in. */
function slackReceiver() {
  const got = [];
  const server = http.createServer((req, res) => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => { got.push({ path: req.url, json: JSON.parse(b || "null") }); res.writeHead(200); res.end("ok"); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, close: () => new Promise(c => server.close(c)) })));
}

describe("DIS-02 Slack: send a task, reminders, capture with request signing", () => {
  let h, rx, now = new Date(2026, 10, 18, 9, 0).getTime();
  const SECRET = "8f742231b10e8888abcd99yyyzzz85a5";
  before(async () => {
    rx = await slackReceiver();
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_PUBLIC_URL: "https://tasks.example" }, { clock: () => new Date(now) });
  });
  after(async () => { await h.close(); await rx.close(); });
  const sign = (body, ts = Math.floor(now / 1000), secret = SECRET) => ({ "X-Slack-Request-Timestamp": String(ts), "X-Slack-Signature": "v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex"), "Content-Type": "application/x-www-form-urlencoded" });

  test("settings: reminders need the webhook; the signing secret is validated, stored and never returned", async () => {
    assert.equal((await h.api("PATCH", "/v1/hooks", { body: { slack: { reminders: true } } })).status, 400);
    assert.equal((await h.api("PATCH", "/v1/hooks", { body: { slack: { signingSecret: "short" } } })).status, 400);
    const r = await h.api("PATCH", "/v1/hooks", { body: { slack: { url: `${rx.base}/services/T0/B0/X`, reminders: true, signingSecret: SECRET } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.slack.reminders, true); assert.equal(r.json.slack.capture, true);
    assert.ok(!r.text.includes(SECRET) && !(await h.api("GET", "/v1/hooks")).text.includes(SECRET));
  });
  test("POST /v1/hooks/slack/send posts the task the device rendered, with a link that opens it", async () => {
    const n = rx.got.length;
    const r = await h.api("POST", "/v1/hooks/slack/send", { body: { task: { id: "t1", title: "Review <budget> & plan", project: "Work", due: "2026-11-19T15:00", notes: "Numbers in the sheet" } } });
    assert.equal(r.status, 200); assert.equal(r.json.ok, true);
    const text = rx.got[n].json.text;
    assert.match(text, /\*Review &lt;budget&gt; &amp; plan\* _Work_ \(due 2026-11-19 15:00\)/);
    assert.match(text, /Numbers in the sheet/);
    assert.match(text, /<https:\/\/tasks\.example\/\?link=trellis%3A%2F%2Fopen%3Fid%3Dt1\|Open in Trellis>/);
    assert.equal((await h.api("POST", "/v1/hooks/slack/send", { body: { task: { title: "  " } } })).status, 400);
  });
  test("reminders are posted once, when they come due", async () => {
    await h.api("POST", "/v1/tasks", { body: { title: "Call the plumber", props: { due: "2026-11-18T10:00", reminders: [{ id: "r1", type: "abs", at: "2026-11-18T09:30" }] } } });
    const n = rx.got.length;
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 9, 0));
    assert.equal(rx.got.length, n, "not yet");
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 9, 31));
    assert.equal(rx.got.length, n + 1); assert.match(rx.got[n].json.text, /Reminder 2026-11-18 09:30\*: Call the plumber/);
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 9, 45));
    assert.equal(rx.got.length, n + 1, "once");
  });
  test("capture: a signed slash command adds an Inbox task (quick-add rules); bad, old or unsigned requests are refused", async () => {
    const c = await h.api("POST", "/v1/hooks/slack/capture");
    assert.equal(c.status, 201); const url = c.json.url; assert.match(url, /^https:\/\/tasks\.example\/slack\/in\/tslk_/);
    const path = new URL(url).pathname;
    const body = new URLSearchParams({ command: "/trellis", text: "Buy stamps <https://post.example|post office>", user_name: "sam", response_url: "https://hooks.slack.com/commands/x" }).toString();
    const r = await h.api("POST", path, { token: null, raw: body, headers: sign(body) });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.response_type, "ephemeral"); assert.match(r.json.text, /Added to your Trellis Inbox: Buy stamps post office \(https:\/\/post\.example\)/);
    const tasks = (await h.api("GET", "/v1/tasks")).json; const list = Array.isArray(tasks) ? tasks : tasks.tasks;
    assert.ok(list.some(t => /^Buy stamps/.test(t.title) && t.status === "inbox"), "task created");
    const before = list.length;
    assert.equal((await h.api("POST", path, { token: null, raw: body, headers: sign(body, Math.floor(now / 1000), "wrongsecret0000000000000000000000") })).status, 401, "wrong secret");
    assert.equal((await h.api("POST", path, { token: null, raw: body, headers: sign(body, Math.floor(now / 1000) - 600) })).status, 401, "replayed (10 minutes old)");
    assert.equal((await h.api("POST", path, { token: null, raw: body, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).status, 401, "unsigned");
    assert.equal((await h.api("POST", path, { token: null, raw: body + "x", headers: sign(body) })).status, 401, "body changed after signing");
    assert.equal((await h.api("POST", "/slack/in/tslk_notarealsecret0000", { token: null, raw: body, headers: sign(body) })).status, 404);
    const after2 = (await h.api("GET", "/v1/tasks")).json; assert.equal((Array.isArray(after2) ? after2 : after2.tasks).length, before, "nothing added by refused requests");
    const help = new URLSearchParams({ command: "/trellis", text: "" }).toString();
    assert.match((await h.api("POST", path, { token: null, raw: help, headers: sign(help) })).json.text, /for example/);
  });
  test("capture: a message action adds the message once (title = first line, the rest and the sender in the notes)", async () => {
    const path = new URL((await h.api("POST", "/v1/hooks/slack/capture")).json.url).pathname; // a new address replaces the old one
    const payload = JSON.stringify({ type: "message_action", callback_id: "trellis_add", user: { id: "U1", name: "sam" }, channel: { id: "C1", name: "ops" }, message: { ts: "1700000000.0001", text: "Deploy checklist\nrun migrations\n<@U2> to confirm" } });
    const body = new URLSearchParams({ payload }).toString();
    const r1 = await h.api("POST", path, { token: null, raw: body, headers: sign(body) });
    assert.equal(r1.status, 200, r1.text); assert.match(r1.json.text, /Added to your Trellis Inbox: Deploy checklist/);
    const r2 = await h.api("POST", path, { token: null, raw: body, headers: sign(body) });
    assert.match(r2.json.text, /Already/);
    const tasks = (await h.api("GET", "/v1/tasks")).json; const t = (Array.isArray(tasks) ? tasks : tasks.tasks).filter(x => x.title === "Deploy checklist");
    assert.equal(t.length, 1); assert.match(t[0].notes, /run migrations/); assert.match(t[0].notes, /@U2 to confirm/); assert.match(t[0].notes, /From Slack \(sam, #ops\)/);
    assert.equal((await h.api("DELETE", "/v1/hooks/slack/capture")).json.revoked, 1);
    assert.equal((await h.api("POST", path, { token: null, raw: body, headers: sign(body) })).status, 404, "revoked address");
  });
  test("slackPlain turns Slack markup into text", () => {
    assert.equal(h.app.pushHooks.slackPlain("see <https://a.example/x|the doc>, <#C9|general> &amp; <@U7|ann> <mailto:a@b.example>"), "see the doc (https://a.example/x), #general & @ann mailto:a@b.example");
  });
});

void TOKEN_A;
