"use strict";
/* Wave Q (builder qd): GOV.UK Notify for reminders and digests (src/int-gov-notify.js) against a local fake of the Notify
   API that checks the per-request HS256 JWT. No real Notify, no real key (the key below is made up in Notify's format). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, ownMail, TOKEN_A } = require("./helpers");
const { parseKey, notifyJwt, cleanPhone } = require("../src/int-gov-notify");
const { createLogger } = require("../src/log");

const SERVICE = "11111111-2222-4333-8444-555555555555", SECRET = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const KEY = `trellis_test-${SERVICE}-${SECRET}`;
const T_EMAIL = "0f0f0f0f-1111-4222-8333-444444444444", T_DIGEST = "1e1e1e1e-1111-4222-8333-444444444444", T_SMS = "2d2d2d2d-1111-4222-8333-444444444444";
const pad = n => String(n).padStart(2, "0");
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The fake Notify: checks the bearer JWT (HS256, iss = service id, iat within 30 s) like the real API documents. */
async function fakeNotify() {
  const F = { sent: [], fail: null };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => { body += c; }); req.on("end", () => {
      const json = (s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      const m = /^Bearer ([^.]+)\.([^.]+)\.([^.]+)$/.exec(req.headers.authorization || "");
      if (!m) return json(403, { status_code: 403, errors: [{ error: "AuthError", message: "Unauthorized: authentication token must be provided" }] });
      const want = crypto.createHmac("sha256", SECRET).update(m[1] + "." + m[2]).digest("base64url");
      const claims = JSON.parse(Buffer.from(m[2], "base64url"));
      if (want !== m[3] || claims.iss !== SERVICE || Math.abs(Date.now() / 1000 - claims.iat) > 30) return json(403, { status_code: 403, errors: [{ error: "AuthError", message: "Invalid token" }] });
      if (F.fail) return json(F.fail, { status_code: F.fail, errors: [{ error: "BadRequestError", message: "Can't send to this recipient using a team-only API key" }] });
      const kind = req.url === "/v2/notifications/email" ? "email" : req.url === "/v2/notifications/sms" ? "sms" : null;
      if (!kind || req.method !== "POST") return json(404, { status_code: 404, errors: [{ error: "NotFound", message: "not found" }] });
      const b = JSON.parse(body); F.sent.push(Object.assign({ kind }, b));
      json(201, { id: crypto.randomUUID(), reference: b.reference, content: {}, template: { id: b.template_id } });
    });
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  F.base = `http://127.0.0.1:${server.address().port}`;
  F.close = () => new Promise(r => server.close(r));
  return F;
}

describe("qd GOV.UK Notify", () => {
  let F, h, logs = [];
  const NOW = new Date(2026, 11, 7, 9, 0, 0);
  before(async () => {
    F = await fakeNotify();
    h = await startApp({ TRELLIS_SYNC_NOTIFY_API_KEY: KEY, TRELLIS_SYNC_NOTIFY_BASE_URL: F.base, TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID: T_EMAIL, TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID: T_DIGEST, TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID: T_SMS, TRELLIS_SYNC_TOKEN_RATE_MAX: "0" },
      { logger: createLogger("debug", line => logs.push(line)), clock: () => new Date(NOW) });
  });
  after(async () => { await h.close(); await F.close(); });

  test("key format, JWT and phone helpers", async () => {
    assert.deepEqual(parseKey(KEY), { serviceId: SERVICE, secret: SECRET });
    assert.equal(parseKey("not-a-key"), null);
    const [hd, body, sig] = (await notifyJwt(parseKey(KEY), 1700000000)).split(".");
    assert.deepEqual(JSON.parse(Buffer.from(hd, "base64url")), { typ: "JWT", alg: "HS256" });
    assert.deepEqual(JSON.parse(Buffer.from(body, "base64url")), { iss: SERVICE, iat: 1700000000 });
    assert.equal(sig, crypto.createHmac("sha256", SECRET).update(hd + "." + body).digest("base64url"));
    assert.equal(cleanPhone("+44 7700 900123"), "+447700900123"); assert.equal(cleanPhone("call me"), null);
    assert.throws(() => require("../src/int-gov-notify").createGovNotify({ store: {}, service: {}, config: { notifyApiKey: "nonsense" } }), /Notify API key/);
    assert.throws(() => require("../src/int-gov-notify").createGovNotify({ store: {}, service: {}, config: { notifyApiKey: KEY, notifySmsTemplate: "x" } }), /TEMPLATE_ID/);
  });

  test("e-mail reminders and the digest go through Notify (no SMTP configured), digest template used", async () => {
    await h.api("POST", "/v1/tasks", { body: { title: "Renew passport", props: { status: "next", due: day(NOW) } } });
    const patch = await h.api("PATCH", "/v1/integrations", { body: { email: { to: "officer@example.gov.uk", digest: true, reminders: true, digestTime: "08:00" } } });
    assert.equal(patch.status, 200, patch.text); assert.equal(patch.json.smtpConfigured, true, "Notify counts as a mailer");
    await ownMail(h);
    F.sent = [];
    const r = await h.api("POST", "/v1/integrations/email/digest");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.sent, true);
    assert.equal(F.sent.length, 1);
    assert.equal(F.sent[0].kind, "email"); assert.equal(F.sent[0].template_id, T_DIGEST); assert.equal(F.sent[0].email_address, "officer@example.gov.uk");
    assert.match(F.sent[0].personalisation.subject, /due today/); assert.match(F.sent[0].personalisation.body, /Renew passport/);
    F.sent = [];
    assert.equal((await h.api("POST", "/v1/integrations/email/test")).status, 200);
    assert.equal(F.sent[0].template_id, T_EMAIL);
  });

  test("text messages: settings, reminders and digest by the scheduler, test message", async () => {
    const v0 = await h.api("GET", "/v1/integrations/govuk-notify");
    assert.deepEqual([v0.json.configured, v0.json.sms, v0.json.email], [true, true, true]);
    assert.ok(!v0.text.includes(SECRET) && !v0.text.includes(SERVICE), "the key is never returned");
    assert.equal((await h.api("PATCH", "/v1/integrations/govuk-notify", { body: { reminders: true } })).status, 400, "a phone number first");
    assert.equal((await h.api("PATCH", "/v1/integrations/govuk-notify", { body: { phone: "not a phone" } })).status, 400);
    const p = await h.api("PATCH", "/v1/integrations/govuk-notify", { body: { phone: "+44 7700 900123", reminders: true, digest: true, digestTime: "08:30" } });
    assert.equal(p.status, 200); assert.equal(p.json.phone, "+447700900123");
    const at = `${day(NOW)}T08:55`;
    await h.api("POST", "/v1/tasks", { body: { title: "Call the council", props: { status: "next", reminders: [{ id: "r1", type: "abs", at }] } } });
    F.sent = [];
    const out = await h.app.integrations.tick(new Date(NOW));
    const sms = F.sent.filter(x => x.kind === "sms");
    assert.equal(out.sms >= 2, true, JSON.stringify(out));
    assert.ok(sms.some(x => x.personalisation.body === "Reminder: Call the council" && x.phone_number === "+447700900123" && x.template_id === T_SMS));
    assert.ok(sms.some(x => /due today/.test(x.personalisation.body)), "the SMS digest");
    F.sent = [];
    await h.app.integrations.tick(new Date(NOW));
    assert.equal(F.sent.filter(x => x.kind === "sms").length, 0, "nothing twice");
    assert.equal((await h.api("POST", "/v1/integrations/govuk-notify/test")).status, 200);
    assert.equal(F.sent[0].personalisation.body, "Text messages from your Trellis server work.");
  });

  test("Notify errors are reported without the key; the key never reaches the logs", async () => {
    F.fail = 400;
    try {
      const r = await h.api("POST", "/v1/integrations/govuk-notify/test");
      assert.equal(r.status, 424); assert.match(r.json.error, /team-only API key/);
      assert.ok(!r.text.includes(SECRET));
    } finally { F.fail = null; }
    assert.ok(!logs.join("\n").includes(SECRET));
  });

  test("the Notify address must be public unless allow-listed (SSRF-safe)", async () => {
    const lib = await startApp({ TRELLIS_SYNC_NOTIFY_API_KEY: KEY, TRELLIS_SYNC_NOTIFY_BASE_URL: F.base, TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID: T_SMS, TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      await lib.api("PATCH", "/v1/integrations/govuk-notify", { body: { phone: "+447700900123" } });
      F.sent = [];
      const r = await lib.api("POST", "/v1/integrations/govuk-notify/test", { token: TOKEN_A });
      assert.equal(r.status, 424); assert.equal(F.sent.length, 0, "nothing reached the private address");
    } finally { await lib.close(); }
  });

  test("off without a key: SMS settings answer 501, e-mail stays on SMTP", async () => {
    const lib = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
    try {
      const v = await lib.api("GET", "/v1/integrations/govuk-notify");
      assert.equal(v.json.configured, false);
      assert.equal((await lib.api("PATCH", "/v1/integrations/govuk-notify", { body: { phone: "+447700900123", reminders: true } })).status, 501);
      assert.equal((await lib.api("GET", "/v1/integrations")).json.smtpConfigured, false);
    } finally { await lib.close(); }
  });
});
