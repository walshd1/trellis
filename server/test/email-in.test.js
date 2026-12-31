"use strict";
/* Email in (src/email-in.js): the payload mapping of each inbound mail provider and raw RFC 822, log redaction, and the
 * endpoint's create, use, replay and revoke. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, TOKEN_B } = require("./helpers");
const { readInbound, emailToTask, parseRaw } = require("../src/email-in");
const { redactPath } = require("../src/log");

const FIXED = new Date(2026, 10, 16, 9, 0, 0);
const clock = () => new Date(FIXED);

describe("email-in: payload mapping (pure)", () => {
  test("generic JSON / Cloudflare Email Worker", () => {
    const m = readInbound("application/json", Buffer.from(JSON.stringify({ subject: "Fwd: Renew passport", text: "Form is attached.\nDeadline in March.", from: "Ana <ana@example.com>", messageId: "<abc@mail>" })));
    const t = emailToTask(m);
    assert.equal(t.title, "Renew passport");
    assert.equal(t.notes, "From: Ana <ana@example.com>\n\nForm is attached.\nDeadline in March.");
    assert.match(t.captureId, /^[0-9a-f]{32}$/);
  });
  test("Mailgun Routes (urlencoded) prefers stripped-text, reads Message-Id from message-headers", () => {
    const body = new URLSearchParams({ subject: "Re: Invoice 42", "body-plain": "full quoted body", "stripped-text": "Please pay by Friday", from: "billing@example.com", sender: "bounce@example.com", "message-headers": JSON.stringify([["Message-Id", "<mg-1@example.com>"]]) }).toString();
    const m = readInbound("application/x-www-form-urlencoded", Buffer.from(body));
    assert.deepEqual([m.subject, m.text, m.from, m.messageId], ["Re: Invoice 42", "Please pay by Friday", "billing@example.com", "<mg-1@example.com>"]);
    assert.equal(emailToTask(m).title, "Invoice 42");
  });
  test("Postmark inbound JSON", () => {
    const m = readInbound("application/json; charset=utf-8", Buffer.from(JSON.stringify({ Subject: "Call the plumber", TextBody: "Leak under the sink", FromFull: { Email: "me@example.com", Name: "Me" }, MessageID: "pm-77" })));
    assert.deepEqual([m.subject, m.text, m.from, m.messageId], ["Call the plumber", "Leak under the sink", "Me <me@example.com>", "pm-77"]);
  });
  test("SendGrid Inbound Parse (multipart)", async () => {
    const fd = new FormData(); fd.append("subject", "Book flights"); fd.append("text", "For the conference"); fd.append("from", "x@example.com");
    const req = new Request("http://x", { method: "POST", body: fd });
    const buf = Buffer.from(await req.arrayBuffer());
    const m = readInbound(req.headers.get("content-type"), buf);
    assert.deepEqual([m.subject, m.text, m.from], ["Book flights", "For the conference", "x@example.com"]);
  });
  test("raw RFC 822 with multipart, quoted-printable and an encoded subject", () => {
    const raw = "From: =?UTF-8?B?w4ZsZg==?= <aelf@example.com>\r\nSubject: =?utf-8?Q?Caf=C3=A9_order?=\r\nMessage-ID: <r1@x>\r\nContent-Type: multipart/alternative; boundary=\"BB\"\r\n\r\n--BB\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nTwo flat whites =E2=98=95\r\n--BB\r\nContent-Type: text/html\r\n\r\n<p>html</p>\r\n--BB--\r\n";
    const m = parseRaw(raw);
    assert.equal(m.subject, "Café order");
    assert.equal(m.from, "Ælf <aelf@example.com>");
    assert.equal(m.text.trim(), "Two flat whites ☕");
    assert.equal(readInbound("message/rfc822", Buffer.from(raw)).messageId, "<r1@x>");
  });
  test("empty subject uses the first body line; nothing at all is a 400", () => {
    assert.equal(emailToTask({ subject: "", text: "\n\nBuy milk\nand eggs", from: "" }).title, "Buy milk");
    assert.throws(() => emailToTask({ subject: " ", text: "", from: "a@b" }), e => e.status === 400);
  });
  test("log redaction hides the secret", () => {
    assert.equal(redactPath("/v1/email-in/tmail_abcdefghijklmnop1234"), "/v1/email-in/<secret>");
  });
});

describe("email-in: endpoint", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_PUBLIC_URL: "https://sync.example.com" }, { clock }); });
  after(() => h.close());

  test("create, use, replay, revoke", async () => {
    assert.equal((await h.api("GET", "/v1/email-in")).json.email, null);
    const c = await h.api("POST", "/v1/email-in");
    assert.equal(c.status, 201);
    assert.match(c.json.email.url, /^https:\/\/sync\.example\.com\/v1\/email-in\/tmail_[A-Za-z0-9_-]+$/);
    const path = c.json.email.path;
    assert.ok((await h.api("GET", "/v1/email-in")).json.email.createdAt);

    // No bearer token needed: the path secret is the credential.
    const send = (body, type = "application/json") => fetch(h.base + path, { method: "POST", headers: { "Content-Type": type }, body });
    const r = await send(JSON.stringify({ Subject: "Fwd: Dentist", TextBody: "Tuesday 3pm", From: "clinic@example.com", MessageID: "pm-1" }));
    assert.equal(r.status, 201);
    const j = await r.json();
    assert.equal(j.ok, true);
    const g = await h.api("GET", `/v1/tasks/${j.id}`);
    assert.equal(g.json.title, "Dentist");
    assert.equal(g.json.status, "inbox");
    assert.equal(g.json.notes, "From: clinic@example.com\n\nTuesday 3pm");

    const again = await send(JSON.stringify({ Subject: "Fwd: Dentist", TextBody: "Tuesday 3pm", From: "clinic@example.com", MessageID: "pm-1" }));
    assert.equal(again.status, 200, "a webhook retry with the same Message-ID creates no duplicate");
    assert.equal((await again.json()).replayed, true);

    const form = await send(new URLSearchParams({ subject: "Mailgun one", "stripped-text": "hi", from: "a@example.com" }).toString(), "application/x-www-form-urlencoded");
    assert.equal(form.status, 201);
    assert.equal((await h.api("GET", "/v1/tasks?query=Mailgun")).json.total, 1);

    assert.equal((await fetch(h.base + path)).status, 405);
    assert.equal((await send("not json")).status, 400);
    assert.equal((await send(JSON.stringify({}))).status, 400);
    // another account's token can't see this account's tasks
    assert.equal((await h.api("GET", "/v1/tasks?query=Dentist", { token: TOKEN_B })).json.total, 0);

    const regen = await h.api("POST", "/v1/email-in");
    assert.equal((await send(JSON.stringify({ subject: "old url" }))).status, 404, "regenerating invalidates the old URL");
    assert.equal((await h.api("DELETE", "/v1/email-in")).status, 200);
    assert.equal((await fetch(h.base + regen.json.email.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"subject\":\"x\"}" })).status, 404);
    assert.equal((await h.api("GET", "/v1/email-in")).json.email, null);
  });

  test("an HTML-only message: entities are decoded once, so text that shows an entity keeps it", () => {
    const text = html => readInbound("message/rfc822", Buffer.from("Subject: s\r\nContent-Type: text/html\r\n\r\n" + html)).text.trim();
    assert.equal(text("<p>type &amp;lt;b&amp;gt; for bold</p>"), "type &lt;b&gt; for bold");
    assert.equal(text("<p>a &lt; b &amp;&nbsp;c &gt; d</p>"), "a < b & c > d");
  });

  test("an HTML-only message: tags go whole and never join up into another tag, in linear time", () => {
    const text = html => readInbound("message/rfc822", Buffer.from("Subject: s\r\nContent-Type: text/html\r\n\r\n" + html)).text.trim();
    assert.equal(text('<div style="color:#333">Hi Ana,</div><P>See <a href="https://example.com/f">the form</a>.<br/>1 < 2, 3 > 2, <3</P>'), "Hi Ana,\nSee the form.\n1 < 2, 3 > 2, <3");
    for (const bad of ["<scr<b>ipt>x", "<<b>script>x", "<sc<br>ript>x", "<scr<!-- -->ipt>x", "<<<i></i>script>x", "x <script", "x <<script <b"]) assert.doesNotMatch(text(bad), /<[a-z/!?]/i, bad);
    assert.equal(text("Hi <b"), "Hi b", "a tag cut off at the end loses only its <");
    for (const bad of ["<".repeat(300000), "<a".repeat(150000), "<".repeat(300000) + "a", "<br".repeat(100000), "<a>".repeat(100000), "&".repeat(300000)]) {
      const t0 = performance.now(); text(bad); assert.ok(performance.now() - t0 < 2000, "slow: " + bad.slice(0, 6));
    }
  });

  test("bad secrets are 404 and managing needs the bearer token", async () => {
    assert.equal((await fetch(h.base + "/v1/email-in/tmail_doesnotexist000000", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"subject\":\"x\"}" })).status, 404);
    assert.equal((await h.api("POST", "/v1/email-in", { token: null })).status, 401);
  });
});
