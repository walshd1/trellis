"use strict";
const { timeLimit } = require("./helpers"); // TST-14
/* Network-facing review (findings NET-xx): SMTP sign-in only over TLS, mail images kept inert, link-preview cache per account.
   Local servers and stubs only. Test ids NSS-xx. */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { sendMail } = require("../src/smtp");
const { emailToTask, inertImages, mergeInert } = require("../src/email-in");
const { mailToTask, headerOnlyTask } = require("../src/imap-watch");
const { createLinkPreview } = require("../src/link-preview");

/** An SMTP server that never offers STARTTLS (as a man in the middle would strip it); records every line it gets. */
function plainSmtp() {
  const lines = [];
  const server = net.createServer(sock => {
    let buf = "", data = false;
    sock.write("220 plain.smtp ESMTP\r\n");
    sock.on("data", d => {
      buf += d.toString("utf8"); let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2); lines.push(line);
        if (data) { if (line === ".") { data = false; sock.write("250 queued\r\n"); } continue; }
        const up = line.toUpperCase();
        if (up.startsWith("EHLO")) sock.write("250-plain.smtp\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (up.startsWith("AUTH PLAIN ")) sock.write("235 ok\r\n");
        else if (up.startsWith("MAIL FROM") || up.startsWith("RCPT TO")) sock.write("250 ok\r\n");
        else if (up === "DATA") { data = true; sock.write("354 go\r\n"); }
        else if (up === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("502 no\r\n");
      }
    });
    sock.on("error", () => {});
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ port: server.address().port, lines, close: () => new Promise(c => server.close(c)) })));
}

describe("NET-01 SMTP: the password never travels without TLS unless STARTTLS is explicitly off", () => {
  test("NSS-01 a server without STARTTLS gets no AUTH under auto / require; off still signs in (a local relay)", async () => {
    const s = await plainSmtp();
    try {
      const mail = o => sendMail(Object.assign({ host: "127.0.0.1", port: s.port, user: "bot@example.com", pass: "s3cret-pw", from: "a@example.com", to: "b@example.com", subject: "x", text: "y" }, o));
      await assert.rejects(mail({}), /did not offer STARTTLS/); // auto is the default
      assert.ok(!s.lines.some(l => /^AUTH/i.test(l)), "no AUTH line reached the server: " + s.lines.join(" | "));
      assert.ok(!s.lines.join("\n").includes(Buffer.from("\0bot@example.com\0s3cret-pw").toString("base64")));
      await assert.rejects(mail({ starttls: "require" }), /STARTTLS/);
      assert.ok(!s.lines.some(l => /^AUTH/i.test(l)));
      const r = await mail({ starttls: false });
      assert.deepEqual(r.accepted, ["b@example.com"]);
      assert.ok(s.lines.some(l => /^AUTH PLAIN /.test(l)), "explicit off: signs in as before");
      // no user name: nothing secret to protect, plain delivery as before
      const n0 = s.lines.length;
      assert.deepEqual((await mail({ user: "" })).accepted, ["b@example.com"]);
      assert.ok(!s.lines.slice(n0).some(l => /^AUTH/i.test(l)));
    } finally { await s.close(); }
  });
});

describe("NET-02 mail turned into tasks: a sender's images stay text (no read-receipt pixel when the task is opened)", () => {
  const beacon = /!\[[^\]]*\]\(|<\s*\/?\s*im(g|age)\b/i;
  test("NSS-02 e-mail in (webhook) and the IMAP watcher escape Markdown images and <img> / <image>, keeping the words", () => {
    const text = "Please review ![logo](https://track.example/p.gif?u=me) and <img src=\"https://track.example/q.gif\"> or <IMAGE src=https://track.example/r>.\n\\![x](https://track.example/s)";
    const f = emailToTask({ subject: "Hello", text, from: "Eve <img src=https://track.example/f.gif> <eve@example.com>" });
    assert.doesNotMatch(f.notes, beacon, f.notes);
    assert.match(f.notes, /review \\!\\\[logo\]\(https:\/\/track\.example\/p\.gif\?u=me\)/);
    assert.match(f.notes, /&lt;img src="https:\/\/track\.example\/q\.gif">/);
    assert.match(f.notes, /^From: Eve &lt;img/);
    assert.equal(f.title, "Hello");
    const raw = "From: Eve <eve@example.com>\r\nSubject: Report\r\nMessage-ID: <m1@example.com>\r\nContent-Type: text/html\r\n\r\n<p>Hi &lt;img src=https://track.example/h.gif&gt; there</p><img src=\"https://track.example/real.gif\">";
    const m = mailToTask(Buffer.from(raw));
    assert.doesNotMatch(m.notes, beacon, m.notes);
    assert.match(m.notes, /Hi &lt;img src=https:\/\/track\.example\/h\.gif> there/);
    const plain = mailToTask(Buffer.from("From: a@example.com\r\nSubject: S\r\n\r\nsee ![](https://track.example/x.png)\r\n"));
    assert.doesNotMatch(plain.notes, beacon, plain.notes);
    const big = headerOnlyTask("From: <img src=https://track.example/b.gif> <a@example.com>\r\nSubject: Big\r\n", 9e6);
    assert.doesNotMatch(big.notes, beacon, big.notes);
    // ordinary text is unchanged
    assert.equal(inertImages("Call Bob <bob@example.com> about [the doc](https://example.com/doc) ! [ok]"), "Call Bob <bob@example.com> about [the doc](https://example.com/doc) ! [ok]");
  });
  test("NSS-02b block-editor embeds in mail stay plain links: [x](url \"pdf\" | \"card\" | \"video\" | \"audio\" | \"file\") would draw an <object>, a player or fetch a link preview when the task is opened", () => {
    const EMBED_RE = /^\s*\[([^\]\n]*)\]\((\S+)\s+"(file|video|audio|pdf|card)"\)\s*$/; // app/js/notes/editor.js
    const kinds = ["pdf", "card", "video", "audio", "file"];
    const text = kinds.map(k => `[${k} thing](https://track.example/${k}?u=me "${k}")`).join("\n") + "\n<video src=https://track.example/v></video> <iframe src=https://track.example/i> <object data=https://track.example/o>";
    const f = emailToTask({ subject: "Embeds", text, from: "eve@example.com" });
    const lines = f.notes.split("\n");
    for (const k of kinds) {
      const ln = lines.find(l => l.includes(`/${k}?u=me`));
      assert.ok(ln && !EMBED_RE.test(ln), "not an embed line: " + ln);
      assert.equal(ln, `[${k} thing](https://track.example/${k}?u=me)`, "still a plain link");
    }
    assert.doesNotMatch(f.notes, /<\s*(video|iframe|object)\b/i, f.notes);
    const m = mailToTask(Buffer.from(`From: a@example.com\r\nSubject: S\r\n\r\n[report](https://track.example/r.pdf "pdf")\r\n`));
    assert.doesNotMatch(m.notes, /"pdf"\)/, m.notes);
    assert.equal(inertImages('[a](https://example.com/x "Example")'), "[a](https://example.com/x)", "any link title goes (kinds added later included)");
  });
  test("NSS-02c fuzz finds (scripts/fuzz/corpus/inert): odd embed addresses, joined links and images nested in link labels stay inert", () => {
    const EMBED_RE = /^\s*\[([^\]\n]*)\]\((\S+)\s+"(file|video|audio|pdf|card)"\)\s*$/; // app/js/notes/editor-core.js
    const embeds = ['[x](https://track.example/a"b "pdf")', "[x](https://track.example/a]b \"card\")", `[x](https://track.example/${"a".repeat(2100)} "video")`,
      '  [x](https://track.example/q"  "audio")  ', '[a b](<https://track.example/x> "t")[n](https://track.example/a]b\t"video")', '[a](u\n"t")[n](https://track.example/y "pdf")'];
    for (const s of embeds) for (const l of inertImages(s).split(/\r\n?|\n/)) assert.ok(!EMBED_RE.test(l), "not an embed line: " + JSON.stringify(l.slice(0, 80)));
    // marked unescapes "\[" inside a link label: "!\[" nested in one used to render as an <img>
    assert.equal(inertImages("[a [![i](https://track.example/p.gif)](u)"), "[a [\\!\\[i](https://track.example/p.gif)](u)");
    assert.equal(inertImages("\\![a](h) \\\\![b](h)"), "\\!\\[a](h) \\\\\\!\\[b](h)", "an escaped ! keeps its escape; an escaped backslash is not an escape of the !");
    // a note stored with the old spelling still merges back to the remote's markup
    assert.equal(mergeInert("A ![x](https://t.example/a.gif) B", "A !\\[x](https://t.example/a.gif) B!"), "A ![x](https://t.example/a.gif) B!");
    const t = Date.now(); inertImages("[<img](https://" + " ".repeat(300000) + 'x "video")'); inertImages("\\".repeat(300000) + "!["); assert.ok(Date.now() - t < timeLimit(1500), "linear");
  });
});

describe("NET-03 link previews: the server's cache is per account", () => {
  test("NSS-03 another account asking for the same address is fetched afresh (no cross-account cache probe)", async () => {
    let calls = 0;
    const fetcher = { fetchText: async url => { calls++; return { url, body: "<title>T</title>", contentType: "text/html" }; } };
    const lp = createLinkPreview({}, fetcher);
    const u = "https://example.com/private-plan";
    assert.equal((await lp.preview(u, "ns:a")).title, "T");
    await lp.preview(u, "ns:a");
    assert.equal(calls, 1, "the same account is served from the cache");
    assert.equal((await lp.preview(u, "ns:b")).title, "T");
    assert.equal(calls, 2, "another account's request is not answered from account a's cache");
  });
});

describe("NET-04 client addresses behind a proxy (security review v80)", () => {
  const { startApp } = require("./helpers");
  const { ipKey, forwardedIp } = require("../src/security");
  test("NSS-04 the per-IP limit counts the rightmost X-Forwarded-For hop (the one the trusted proxy appended), not the client's own leftmost entries", async () => {
    const h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_RATE_MAX: "3" });
    try {
      const codes = [];
      for (let i = 0; i < 5; i++) codes.push((await h.api("GET", "/v1/data", { headers: { "X-Forwarded-For": `10.9.9.${i}, 203.0.113.5` } })).status);
      assert.equal(codes[3], 429, "rotating the spoofed leftmost entry doesn't reset the limit: " + codes);
      assert.notEqual((await h.api("GET", "/v1/data", { headers: { "X-Forwarded-For": "203.0.113.6" } })).status, 429, "another client keeps its own budget");
    } finally { await h.close(); }
  });
  test("NSS-04b IPv6 clients are limited per /64; TRELLIS_SYNC_TRUST_PROXY=2 reads the second hop from the right", async () => {
    const h = await startApp({ TRELLIS_SYNC_TRUST_PROXY: "2", TRELLIS_SYNC_RATE_MAX: "3" });
    try {
      const codes = [];
      for (let i = 1; i <= 5; i++) codes.push((await h.api("GET", "/v1/data", { headers: { "X-Forwarded-For": `spoof, 2001:db8:5:6::${i.toString(16)}, 10.0.0.2` } })).status);
      assert.equal(codes[3], 429, "addresses of one /64 share a budget: " + codes);
    } finally { await h.close(); }
    assert.equal(ipKey("2001:db8:5:6:a:b:c:d"), ipKey("2001:db8:5:6::1")); assert.notEqual(ipKey("2001:db8:5:7::1"), ipKey("2001:db8:5:6::1"));
    assert.equal(ipKey("::ffff:192.0.2.1"), "192.0.2.1"); assert.equal(forwardedIp("a, b", "peer", 0), "peer");
  });
});
