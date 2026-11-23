"use strict";
/* G1: e-mail capture decodes every MIME part and RFC 2047 header word by its declared charset (src/email-in.js, reused by the
   IMAP watcher src/imap-watch.js). Fixtures are built from bytes; nothing leaves the machine. Run: node --test test/w13-mail-charset.test.js */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { readInbound, parseRaw, decodeWords, decodeText } = require("../src/email-in");
const { mailToTask } = require("../src/imap-watch");

const JA = "日本語";
const SJIS = Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]); // 日本語 in Shift_JIS
const JIS = Buffer.from([0x1b, 0x24, 0x42, 0x46, 0x7c, 0x4b, 0x5c, 0x38, 0x6c, 0x1b, 0x28, 0x42]); // 日本語 in ISO-2022-JP
const b64 = b => Buffer.from(b).toString("base64");
/** A message from header lines and body bytes. */
const msg = (headers, body) => Buffer.concat([Buffer.from(headers.join("\r\n") + "\r\n\r\n", "latin1"), Buffer.isBuffer(body) ? body : Buffer.from(body, "latin1")]);

describe("G1 mail charsets", () => {
  test("W13G-00 the fixtures are what they claim (Node's decoder)", () => {
    assert.equal(new TextDecoder("shift_jis").decode(SJIS), JA);
    assert.equal(new TextDecoder("iso-2022-jp").decode(JIS), JA);
  });

  test("W13G-01 ISO-2022-JP subject (encoded word) and 7-bit ISO-2022-JP body", () => {
    const raw = msg([`Subject: =?ISO-2022-JP?B?${b64(JIS)}?=`, "From: =?iso-2022-jp?B?" + b64(JIS) + "?= <taro@example.jp>", "Message-ID: <j1@example.jp>", "MIME-Version: 1.0", "Content-Type: text/plain; charset=ISO-2022-JP", "Content-Transfer-Encoding: 7bit"], Buffer.concat([JIS, Buffer.from("\r\n")]));
    const m = parseRaw(raw);
    assert.equal(m.subject, JA); assert.equal(m.from, JA + " <taro@example.jp>"); assert.equal(m.text.trim(), JA);
    const t = mailToTask(raw); // the IMAP watcher's path, from the fetched bytes
    assert.equal(t.title, JA); assert.match(t.notes, new RegExp("^From: " + JA + " <taro@example.jp>\\n\\n" + JA));
    // the same body base64-encoded
    assert.equal(parseRaw(msg(["Subject: x", "Content-Type: text/plain; charset=\"iso-2022-jp\"", "Content-Transfer-Encoding: base64"], b64(JIS))).text, JA);
  });

  test("W13G-02 Shift_JIS body: 8-bit, quoted-printable and base64, also inside multipart and through the webhook", () => {
    const hd = enc => ["Subject: sjis", "Content-Type: text/plain; charset=Shift_JIS", "Content-Transfer-Encoding: " + enc];
    assert.equal(parseRaw(msg(hd("8bit"), SJIS)).text, JA);
    assert.equal(parseRaw(msg(hd("quoted-printable"), [...SJIS].map(x => "=" + x.toString(16).toUpperCase()).join(""))).text, JA);
    assert.equal(parseRaw(msg(hd("base64"), b64(SJIS))).text, JA);
    const multi = msg(["Subject: multi", "Content-Type: multipart/alternative; boundary=\"b1\""], Buffer.concat([Buffer.from("--b1\r\nContent-Type: text/plain; charset=shift_jis\r\nContent-Transfer-Encoding: 8bit\r\n\r\n"), SJIS, Buffer.from("\r\n--b1--\r\n")]));
    assert.equal(parseRaw(multi).text.trim(), JA);
    const m = readInbound("message/rfc822", msg(hd("8bit"), SJIS)); // POST /v1/email-in with the raw message
    assert.equal(m.text, JA);
  });

  test("W13G-03 windows-1252 body with the euro sign (8-bit and quoted-printable)", () => {
    const hd = enc => ["Subject: =?windows-1252?Q?Rechnung_=80_10?=", "Content-Type: text/plain; charset=windows-1252", "Content-Transfer-Encoding: " + enc];
    const m = parseRaw(msg(hd("8bit"), Buffer.from([0x50, 0x72, 0x69, 0x63, 0x65, 0x3a, 0x20, 0x35, 0x20, 0x80])));
    assert.equal(m.text, "Price: 5 €"); assert.equal(m.subject, "Rechnung € 10");
    assert.equal(parseRaw(msg(hd("quoted-printable"), "Price: 5 =80=\r\n and caf=E9")).text, "Price: 5 € and café");
  });

  test("W13G-04 an unknown charset: UTF-8 when the bytes are valid UTF-8, else windows-1252", () => {
    const hd = ["Subject: =?x-made-up?Q?Gr=C3=BC=C3=9Fe?=", "Content-Type: text/plain; charset=x-made-up", "Content-Transfer-Encoding: 8bit"];
    const a = parseRaw(msg(hd, Buffer.from("Grüße", "utf8")));
    assert.equal(a.text, "Grüße"); assert.equal(a.subject, "Grüße");
    assert.equal(parseRaw(msg(hd, Buffer.from([0x47, 0x72, 0xfc, 0xdf, 0x65, 0x20, 0x80]))).text, "Grüße €");
    assert.equal(decodeText(Buffer.from([0x80]), "us-ascii"), "€", "US-ASCII with 8-bit bytes falls back the same way");
    assert.equal(decodeText(Buffer.from("ok €", "utf8"), ""), "ok €");
  });

  test("W13G-05 an encoded word split across folded header lines (a character cut between two words)", () => {
    const bytes = Buffer.from("Café ☕ time", "utf8"); const cut = bytes.indexOf(0xe2) + 1; // inside the 3-byte ☕
    const raw = msg([`Subject: =?UTF-8?B?${b64(bytes.subarray(0, cut))}?=`, `\t=?UTF-8?B?${b64(bytes.subarray(cut))}?=`, "Content-Type: text/plain; charset=utf-8"], "body");
    assert.equal(parseRaw(raw).subject, "Café ☕ time");
    // Q words folded over three lines, mixed with plain text: the space between encoded words goes, the rest stays
    const raw2 = msg(["Subject: Re: =?utf-8?Q?Gr=C3?=", " =?utf-8?Q?=BC=C3=9Fe?= aus", "  =?ISO-8859-1?Q?K=F6ln?="], "x");
    assert.equal(parseRaw(raw2).subject, "Re: Grüße aus Köln");
    assert.equal(decodeWords("=?utf-8?q?a?= =?iso-8859-1?q?=E9?="), "aé", "different charsets side by side");
  });

  test("W13G-06 strings already decoded as UTF-8 (JSON {raw}) still read as before", () => {
    const m = readInbound("application/json", Buffer.from(JSON.stringify({ raw: "Subject: Grüße =?UTF-8?B?" + b64(Buffer.from("☕")) + "?=\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nNotiz: café" })));
    assert.equal(m.subject, "Grüße ☕"); assert.equal(m.text, "Notiz: café");
  });
});
