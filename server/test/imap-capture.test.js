"use strict";
/* Round 10 clean-room build, wave D, row 244: e-mail capture by watching an IMAP folder (W13I-xx).
   Everything runs against a local fake IMAP server: implicit TLS with a certificate from a throw-away CA made here with
   openssl (passed to the app as its trust root), and a plain-text one that offers no STARTTLS. No external network. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");
const { execFileSync } = require("node:child_process");
const { startApp, TOKEN_A } = require("./helpers");
const { sha256 } = require("../src/store");
const { mailToTask, headerOnlyTask, modeFor, MAX_MESSAGE, Conn } = require("../src/imap-watch");
const { EventEmitter } = require("node:events");

let haveOpenssl = true; try { execFileSync("openssl", ["version"], { stdio: "ignore" }); } catch { haveOpenssl = false; }

/** A throw-away CA and a server certificate for imap.test / 127.0.0.1. */
function makeCerts() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-imap-ca-"));
  const run = a => execFileSync("openssl", a, { cwd: d, stdio: "ignore" });
  run(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-days", "2", "-subj", "/CN=Trellis Test CA"]);
  run(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "srv.key", "-out", "srv.csr", "-subj", "/CN=imap.test"]);
  fs.writeFileSync(path.join(d, "ext.cnf"), "subjectAltName=DNS:imap.test,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n");
  run(["x509", "-req", "-in", "srv.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-out", "srv.crt", "-days", "2", "-extfile", "ext.cnf"]);
  const r = f => fs.readFileSync(path.join(d, f));
  const out = { ca: r("ca.crt"), key: r("srv.key"), cert: r("srv.crt") };
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}

/** A small IMAP server: users, mailboxes with UIDs, LOGIN, CAPABILITY, EXAMINE/SELECT, CREATE, UID SEARCH, UID FETCH,
    IDLE, LOGOUT, optional STARTTLS. Every command is recorded; anything else answers BAD. */
function fakeImap({ certs, mode = "tls", starttls = false, user = "ann@example.org", pass = "app-pass-1234" }) {
  const boxes = { INBOX: { uidvalidity: 1, uidnext: 1, msgs: [] } };
  const commands = []; const idlers = new Set();
  const ctx = certs ? tls.createSecureContext({ key: certs.key, cert: certs.cert }) : null;
  function serve(sock) {
    let buf = ""; let authed = false; let box = null; let idle = null;
    const w = s => { try { sock.write(s + "\r\n"); } catch { /* closed */ } };
    w(`* OK [CAPABILITY IMAP4rev1 IDLE${starttls ? " STARTTLS" : ""}] fake ready`);
    const onData = d => {
      buf += d.toString("latin1");
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (idle) { if (line === "DONE") { idlers.delete(idle); w(`${idle.tag} OK IDLE done`); idle = null; } continue; }
        const m = /^(\S+) (\S+)(?: (.*))?$/.exec(line); if (!m) continue;
        const [, tag, c0, args = ""] = m; const cmd = c0.toUpperCase();
        commands.push(cmd === "LOGIN" ? "LOGIN" : (cmd + " " + args).trim());
        if (cmd === "CAPABILITY") { w(`* CAPABILITY IMAP4rev1 IDLE${starttls ? " STARTTLS" : ""}`); w(`${tag} OK done`); }
        else if (cmd === "STARTTLS" && starttls) { w(`${tag} OK begin TLS`); sock.removeListener("data", onData); const t = new tls.TLSSocket(sock, { isServer: true, secureContext: ctx }); sock = t; buf = ""; t.on("data", onData); }
        else if (cmd === "LOGIN") { const a = /^"((?:[^"\\]|\\.)*)" "((?:[^"\\]|\\.)*)"$/.exec(args); const u = a && a[1].replace(/\\(.)/g, "$1"), p = a && a[2].replace(/\\(.)/g, "$1"); if (u === user && p === pass) { authed = true; w(`${tag} OK [CAPABILITY IMAP4rev1 IDLE] signed in`); } else w(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials`); }
        else if (!authed && cmd !== "LOGOUT") w(`${tag} BAD sign in first`);
        else if (cmd === "EXAMINE" || cmd === "SELECT") { const n = args.replace(/^"|"$/g, ""); box = boxes[n] ? n : null; if (!box) { w(`${tag} NO [NONEXISTENT] no such folder`); continue; } const b = boxes[box]; w(`* ${b.msgs.length} EXISTS`); w(`* OK [UIDVALIDITY ${b.uidvalidity}] ok`); w(`* OK [UIDNEXT ${b.uidnext}] ok`); w(`${tag} OK [${cmd === "EXAMINE" ? "READ-ONLY" : "READ-WRITE"}] done`); }
        else if (cmd === "CREATE") { const n = args.replace(/^"|"$/g, ""); if (boxes[n]) w(`${tag} NO [ALREADYEXISTS] exists`); else { boxes[n] = { uidvalidity: 7, uidnext: 1, msgs: [] }; w(`${tag} OK created`); } }
        else if (cmd === "UID" && box) {
          const b = boxes[box]; const sub = args.split(" ")[0].toUpperCase(); const rest = args.slice(sub.length + 1);
          if (sub === "SEARCH") {
            let uids = b.msgs.map(x => x.uid);
            const r = /^UID (\d+):\*$/i.exec(rest); if (r) { const lo = Number(r[1]); const hi = uids.length ? Math.max(...uids) : 0; uids = uids.filter(u => u >= lo); if (!uids.length && hi) uids = [hi]; } // n:* always includes the highest UID
            w(`* SEARCH${uids.length ? " " + uids.join(" ") : ""}`); w(`${tag} OK search done`);
          } else if (sub === "FETCH") {
            const fm = /^([\d,:*]+) \((.*)\)$/.exec(rest); const want = new Set();
            fm[1].split(",").forEach(p => { const [a, z] = p.split(":"); const hi = z === "*" ? 1e9 : Number(z || a); for (const x of b.msgs) if (x.uid >= Number(a) && x.uid <= hi) want.add(x.uid); });
            b.msgs.forEach((x, i) => {
              if (!want.has(x.uid)) return;
              if (/RFC822\.SIZE/i.test(fm[2])) w(`* ${i + 1} FETCH (UID ${x.uid} RFC822.SIZE ${Buffer.byteLength(x.raw)})`);
              else if (/BODY\.PEEK\[HEADER\.FIELDS/i.test(fm[2])) { const hdr = x.raw.split("\r\n\r\n")[0].split("\r\n").filter(l => /^(subject|from|message-id|date):/i.test(l)).join("\r\n") + "\r\n\r\n"; sock.write(`* ${i + 1} FETCH (UID ${x.uid} BODY[HEADER.FIELDS (SUBJECT FROM MESSAGE-ID DATE)] {${Buffer.byteLength(hdr)}}\r\n`); sock.write(hdr); w(")"); }
              else if (/BODY\.PEEK\[\]/i.test(fm[2])) { sock.write(`* ${i + 1} FETCH (UID ${x.uid} BODY[] {${Buffer.byteLength(x.raw)}}\r\n`); sock.write(x.raw); w(")"); }
            });
            w(`${tag} OK fetch done`);
          } else w(`${tag} BAD not supported here`);
        }
        else if (cmd === "IDLE" && commands.dropIdle) sock.destroy();
        else if (cmd === "IDLE") { idle = { tag, sock: () => sock, box }; idlers.add(idle); w("+ idling"); }
        else if (cmd === "LOGOUT") { w("* BYE"); w(`${tag} OK bye`); sock.end(); }
        else w(`${tag} BAD unsupported`);
      }
    };
    sock.on("data", onData); sock.on("error", () => {});
  }
  const srv = mode === "tls" ? tls.createServer({ key: certs.key, cert: certs.cert }, serve) : net.createServer(serve);
  return {
    boxes, commands, srv,
    listen: () => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port))),
    close: () => new Promise(r => srv.close(() => r())),
    add(boxName, raw) { const b = boxes[boxName]; const uid = b.uidnext++; b.msgs.push({ uid, raw }); for (const i of idlers) if (i.box === boxName) { try { i.sock().write(`* ${b.msgs.length} EXISTS\r\n`); } catch { /* */ } } return uid; },
  };
}
const msg = (subject, body, { from = "Bo Smith <bo@example.org>", id = null, html = false } = {}) =>
  [`From: ${from}`, `To: ann@example.org`, `Subject: ${subject}`, `Message-ID: <${id || Math.random().toString(36).slice(2)}@example.org>`, "MIME-Version: 1.0",
    `Content-Type: ${html ? "text/html" : "text/plain"}; charset=utf-8`, "", body, ""].join("\r\n");

describe("W13I IMAP folder capture (fake server over TLS)", { skip: !haveOpenssl && "openssl is not installed" }, () => {
  let certs, fake, plain, stls, port, plainPort, stlsPort, h, h2;
  const lookup = async host => (host === "imap.test" || host === "plain.test" ? [{ address: "127.0.0.1", family: 4 }] : []);
  const ns = sha256(TOKEN_A);
  const cfg = (o = {}) => Object.assign({ host: "imap.test", port, user: "ann@example.org", password: "app-pass-1234", folder: "Trellis", enabled: true }, o);
  before(async () => {
    certs = makeCerts();
    fake = fakeImap({ certs }); port = await fake.listen();
    plain = fakeImap({ certs: null, mode: "plain", starttls: false }); plainPort = await plain.listen();
    stls = fakeImap({ certs, mode: "plain", starttls: true }); stlsPort = await stls.listen();
    const env = { TRELLIS_IMAP_ALLOW_PRIVATE: "1", TRELLIS_IMAP_ALLOW_PORTS: `${port},${plainPort},${stlsPort}` };
    h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, { icsLookup: lookup, imapCa: certs.ca, imapEnv: env });
    h2 = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0" }, { icsLookup: lookup, imapCa: certs.ca, imapEnv: { TRELLIS_IMAP_ALLOW_PORTS: `${port}` } });
  });
  after(async () => { if (h) await h.close(); if (h2) await h2.close(); if (fake) await fake.close(); if (plain) await plain.close(); if (stls) await stls.close(); });

  test("W13I-02 a wrong password gives 400 with an auth error, and nothing is stored", async () => {
    const r = await h.api("PUT", "/v1/integrations/imap", { body: cfg({ password: "wrong" }) });
    assert.equal(r.status, 400); assert.equal(r.json.code, "auth");
    assert.equal((await h.api("GET", "/v1/integrations/imap")).json.configured, false);
    assert.equal(fs.existsSync(path.join(h.dataDir, ns, "imap.json")), false);
  });

  test("W13I-01 PUT with the right password returns verified, and the folder is created on the fake", async () => {
    assert.equal(fake.boxes.Trellis, undefined);
    const r = await h.api("PUT", "/v1/integrations/imap", { body: cfg() });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.verified, true); assert.equal(r.json.folder, "Trellis");
    assert.ok(fake.boxes.Trellis, "folder created");
    assert.ok(fake.commands.includes("CREATE Trellis"));
  });

  test("W13I-03 two new messages create two Inbox tasks; Fwd: Quote → Quote; the description starts with From:", async () => {
    fake.add("Trellis", msg("Fwd: Quote", "Please send the quote by Friday.\r\nThanks"));
    fake.add("Trellis", msg("Re: RE: Lunch", "<p>Noon <b>works</b></p>", { html: true }));
    const r = await h.api("POST", "/v1/integrations/imap/check");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.imported, 2);
    const tasks = (await h.api("GET", "/v1/tasks?status=inbox")).json.tasks;
    const byTitle = Object.fromEntries(tasks.map(t => [t.title, t]));
    assert.ok(byTitle.Quote && byTitle.Lunch, JSON.stringify(tasks.map(t => t.title)));
    assert.ok(byTitle.Quote.notes.startsWith("From: Bo Smith <bo@example.org>\n\nPlease send the quote"));
    assert.ok(!/<p>|<b>/.test(byTitle.Lunch.notes), "HTML tags stripped"); assert.match(byTitle.Lunch.notes, /Noon works/);
    assert.equal((await h.api("GET", "/v1/integrations/imap")).json.status.imported, 2);
  });

  test("W13I-04 the fake never received STORE, EXPUNGE, MOVE or COPY; folders are opened read-only and fetched with PEEK", () => {
    assert.ok(!fake.commands.some(c => /^(STORE|EXPUNGE|MOVE|COPY|DELETE|SELECT)\b|^UID (STORE|EXPUNGE|MOVE|COPY)\b/i.test(c)), fake.commands.join("\n"));
    assert.ok(fake.commands.some(c => /^EXAMINE /.test(c)));
    assert.ok(fake.commands.filter(c => /^UID FETCH .*BODY/.test(c)).every(c => /BODY\.PEEK\[/.test(c)));
  });

  test("W13I-05 a second check creates nothing new", async () => {
    const before = (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.total;
    const r = await h.api("POST", "/v1/integrations/imap/check");
    assert.equal(r.json.imported, 0);
    assert.equal((await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.total, before);
  });

  test("W13I-06 a host resolving to 127.0.0.1 is refused without the allow flag", async () => {
    const r = await h2.api("PUT", "/v1/integrations/imap", { body: cfg() });
    // a host NAME gets the answer of one that was not found (the form must not tell which names exist inside the network)
    assert.equal(r.status, 400); assert.equal(r.json.code, "unreachable"); assert.match(r.json.error, /could not be found, or it is on a private network/);
    const ip = await h2.api("PUT", "/v1/integrations/imap", { body: cfg({ host: "127.0.0.1" }) });
    assert.equal(ip.status, 400); assert.equal(ip.json.code, "blocked");
    assert.equal((await h2.api("PUT", "/v1/integrations/imap", { body: cfg({ port: 2525 }) })).json.code, "port", "ports other than 993 / 143 are refused");
  });

  test("W13I-07 port 143 without STARTTLS is refused (no LOGIN is ever sent in the clear)", async () => {
    assert.equal(modeFor(143), "starttls"); assert.equal(modeFor(993), "tls");
    const r = await h.api("PUT", "/v1/integrations/imap", { body: cfg({ host: "plain.test", port: plainPort, security: "starttls" }) });
    assert.equal(r.status, 400); assert.equal(r.json.code, "starttls");
    assert.ok(!plain.commands.includes("LOGIN"));
    const t = await h.api("PUT", "/v1/integrations/imap", { body: cfg({ host: "plain.test", port: plainPort, security: "tls" }) });
    assert.equal(t.status, 400); assert.ok(["tls", "unreachable", "protocol"].includes(t.json.code), t.json.code);
    assert.ok(!plain.commands.includes("LOGIN"));
  });

  test("W13I-13 STARTTLS: the password is sent only after the upgrade", async () => {
    const r = await h2.api("PUT", "/v1/integrations/imap", { body: cfg({ host: "imap.test", port: stlsPort, security: "starttls" }) });
    assert.equal(r.json.code, "port", "the second app does not allow that port");
    const ok = await h.api("PUT", "/v1/integrations/imap", { body: cfg({ host: "imap.test", port: stlsPort, security: "starttls" }) });
    assert.equal(ok.status, 200, ok.text);
    const i = stls.commands.indexOf("STARTTLS"), j = stls.commands.indexOf("LOGIN");
    assert.ok(i >= 0 && j > i, stls.commands.join(","));
    assert.equal((await h.api("PUT", "/v1/integrations/imap", { body: cfg() })).status, 200, "back to the TLS fake");
  });

  test("W13I-08 a 6 MB message gives a subject-only task with a note", async () => {
    const big = msg("Scans attached", "x".repeat(6 * 1024 * 1024));
    assert.ok(Buffer.byteLength(big) > MAX_MESSAGE);
    fake.add("Trellis", big);
    const r = await h.api("POST", "/v1/integrations/imap/check");
    assert.equal(r.json.imported, 1, r.text);
    const t = (await h.api("GET", "/v1/tasks?query=Scans")).json.tasks[0];
    assert.equal(t.title, "Scans attached");
    assert.ok(t.notes.length < 1000 && /MB/.test(t.notes), t.notes.slice(0, 200));
    assert.ok(!t.notes.includes("xxxx"));
  });

  test("W13I-09 GET never contains the password; the stored file holds it sealed", async () => {
    const r = await h.api("GET", "/v1/integrations/imap");
    assert.equal(r.json.hasPassword, true);
    assert.ok(!r.text.includes("app-pass-1234"));
    const disk = fs.readFileSync(path.join(h.dataDir, ns, "imap.json"), "utf8");
    assert.ok(!disk.includes("app-pass-1234"));
    const key = fs.statSync(path.join(h.dataDir, "_imap.key"));
    assert.equal(key.mode & 0o077, 0, "key file is private");
    // PUT without a password keeps the stored one for the same account
    const keep = await h.api("PUT", "/v1/integrations/imap", { body: cfg({ password: undefined }) });
    assert.equal(keep.status, 200, keep.text); assert.ok(!keep.text.includes("app-pass-1234"));
  });

  test("W13I-10 a UIDVALIDITY change falls back to Message-ID matching; first enable skips old mail unless asked", async () => {
    const b = fake.boxes.Trellis;
    const before = (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.total;
    b.uidvalidity = 99; b.msgs.forEach((m, i) => { m.uid = i + 1; }); b.uidnext = b.msgs.length + 1;
    const r = await h.api("POST", "/v1/integrations/imap/check");
    assert.equal(r.json.imported, 0, "same messages under new UIDs are not imported again");
    fake.add("Trellis", msg("", "\r\n\r\nFirst body line here\r\nmore", { id: "fresh-1" }));
    const r2 = await h.api("POST", "/v1/integrations/imap/check");
    assert.equal(r2.json.imported, 1);
    assert.ok((await h.api("GET", "/v1/tasks?query=First")).json.tasks.some(t => t.title === "First body line here"), "empty subject → first body line");
    assert.equal((await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.total, before + 1);
    // disconnect: password and receipts go, tasks stay
    assert.equal((await h.api("DELETE", "/v1/integrations/imap")).status, 200);
    assert.equal((await h.api("GET", "/v1/integrations/imap")).json.configured, false);
    assert.equal((await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.total, before + 1);
    // re-enable: existing mail is skipped …
    assert.equal((await h.api("PUT", "/v1/integrations/imap", { body: cfg({ folder: "Other" }) })).status, 200);
    fake.add("Other", msg("Old one", "already here"));
    const pre = fake.boxes.Other.msgs.length;
    await h.api("DELETE", "/v1/integrations/imap");
    assert.equal((await h.api("PUT", "/v1/integrations/imap", { body: cfg({ folder: "Other" }) })).status, 200);
    assert.equal((await h.api("POST", "/v1/integrations/imap/check")).json.imported, 0, "first enable starts after the newest message");
    // … unless "also import what is already in the folder" is ticked
    await h.api("DELETE", "/v1/integrations/imap");
    assert.equal((await h.api("PUT", "/v1/integrations/imap", { body: cfg({ folder: "Other", importExisting: true }) })).status, 200);
    assert.equal((await h.api("POST", "/v1/integrations/imap/check")).json.imported, pre);
  });

  test("W13I-11 the watcher waits in IDLE and picks up a new message without a poll", async () => {
    h.app.imap.start(60000, { idleMs: 5000, pollMs: 60000 });
    try {
      const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
      assert.ok(await until(() => fake.commands.includes("IDLE")), "IDLE sent");
      fake.add("Other", msg("Idle news", "arrived while idling"));
      assert.ok(await until(async () => (await h.api("GET", "/v1/tasks?query=Idle")).json.total === 1), "imported after EXISTS");
    } finally { h.app.imap.stop(); }
  });

  test("W13I-15 a mail server that closes the connection when IDLE starts leaves no unhandled rejection", async () => {
    const seen = []; const on = e => seen.push(e); process.on("unhandledRejection", on);
    const before = fake.commands.filter(c => c === "IDLE").length; fake.commands.dropIdle = true;
    h.app.imap.start(60000, { idleMs: 5000, pollMs: 200 }); // short: a check still running from the last test skips the first turn
    try {
      const t0 = Date.now(); while (fake.commands.filter(c => c === "IDLE").length === before && Date.now() - t0 < 8000) await new Promise(r => setTimeout(r, 50));
      assert.ok(fake.commands.filter(c => c === "IDLE").length > before, "IDLE sent"); await new Promise(r => setTimeout(r, 300));
      assert.deepEqual(seen.map(e => e.message), []);
    } finally { h.app.imap.stop(); fake.commands.dropIdle = false; process.removeListener("unhandledRejection", on); }
  });

  test("W13I-12 mail → task fields: prefixes, 20,000-character cap with a marker", () => {
    const f = mailToTask(msg("FW: Fwd: Re: Budget", "y".repeat(25000)));
    assert.equal(f.title, "Budget");
    assert.ok(f.notes.endsWith("…(truncated)")); assert.ok(f.notes.length <= 20000 + 12);
  });
});

test("W13I-14 an empty literal {0} keeps its place: the text's placeholder i is lits[i] (found by the imap-reader fuzz target)", () => {
  const sock = new EventEmitter(); sock.setTimeout = () => {}; sock.destroy = () => {}; sock.write = () => true;
  const conn = new Conn(sock), got = [];
  conn.dispatch = r => got.push(r);
  sock.emit("data", Buffer.from("* 1 FETCH (UID 7 BODY[1] {0}\r\n BODY[2] {3}\r\nabc)\r\n"));
  assert.equal(conn.failed, null);
  assert.equal(got.length, 1);
  assert.equal(got[0].text, "* 1 FETCH (UID 7 BODY[1] \u00000\u0000 BODY[2] \u00001\u0000)");
  assert.deepEqual(got[0].lits.map(b => b.toString()), ["", "abc"], "the empty literal is lits[0], the next one lits[1]");
});

test("W13I-15 the reader is linear in the bytes it is sent: a too-long line dripped 1 byte at a time fails fast, and 1-byte chunks parse the same", () => {
  const mk = () => { const sock = new EventEmitter(); sock.setTimeout = () => {}; sock.destroy = () => {}; sock.write = () => true; const conn = new Conn(sock), got = []; conn.dispatch = r => got.push(r); return { sock, conn, got }; };
  // 512 kB + 1 of one line, one byte per chunk: with a copy of the whole buffer per chunk this took minutes
  const a = mk(), one = Buffer.from("x"), t0 = Date.now();
  for (let i = 0; i <= 512 * 1024 + 1 && !a.conn.failed; i++) a.sock.emit("data", one);
  assert.ok(a.conn.failed && a.conn.failed.code === "protocol", "the over-long line fails the connection");
  assert.ok(Date.now() - t0 < 5000, `dripped over-long line took ${Date.now() - t0} ms`);
  // a literal and a line split at every byte (CRLF split across chunks too) read the same as in one piece
  const wire = Buffer.from("* 1 FETCH (UID 7 BODY[] {5}\r\nhe\r\no)\r\n* 2 EXISTS\r\n");
  const b = mk(); for (const byte of wire) b.sock.emit("data", Buffer.from([byte]));
  const c = mk(); c.sock.emit("data", wire);
  assert.equal(b.conn.failed, null);
  assert.deepEqual(b.got.map(r => [r.text, r.lits.map(String)]), c.got.map(r => [r.text, r.lits.map(String)]));
  assert.deepEqual(b.got.map(r => r.lits.map(String)), [["he\r\no"], []]);
  assert.equal(b.conn.pending, 0, "nothing is left over");
});

test("W13I-16 control characters in mail read over IMAP are dropped, as the mail webhook drops them (clean code audit D3)", () => {
  const raw = "From: Ann\u0001 <ann@example.org>\r\nSubject: Pay\u0007 the\u007f bill\r\nMessage-ID: <c1@example.org>\r\n\r\nDue\u0000 Friday\u001b.\r\nTab\tkept\r\n";
  const t = mailToTask(raw);
  const bad = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
  assert.equal(t.title, "Pay the bill");
  assert.ok(!bad.test(t.title) && !bad.test(t.notes), JSON.stringify(t));
  assert.match(t.notes, /^From: Ann <ann@example\.org>\n\nDue Friday\.\nTab\tkept$/);
  const h = headerOnlyTask("From: Bob\u0002 <bob@example.org>\r\nSubject: Big\u0003 file\r\n\r\n", 9 * 1048576);
  assert.equal(h.title, "Big file");
  assert.ok(!bad.test(h.notes), JSON.stringify(h));
});
