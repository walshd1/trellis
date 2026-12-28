"use strict";
/**
 * Tiny SMTP client on node:net / node:tls (no dependencies). Supports implicit TLS (port 465), STARTTLS (upgraded when
 * the server offers it, or required with `starttls: "require"`), AUTH PLAIN and AUTH LOGIN, and dot-stuffing.
 * sendMail({host, port, secure, starttls, user, pass, from, to, subject, text, heloName, timeoutMs, tls}) → {accepted, response}
 * Replies are read with line and size limits (MAX_REPLY_LINE, MAX_REPLY_LINES); from and to must be single-line strings.
 */
const net = require("node:net");
const tls = require("node:tls");
const os = require("node:os");
const crypto = require("node:crypto");

/** Encode a header value as RFC 2047 UTF-8 when it isn't plain ASCII. */
function encodeHeader(v) {
  const s = String(v || "").replace(/[\r\n]+/g, " ");
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}
// [^<>]: linear on a run of "<"
const addrOnly = a => { const m = /<([^<>]+)>/.exec(String(a)); return (m ? m[1] : String(a)).trim(); };

/** Build an RFC 5322 message (plain text, UTF-8, quoted-printable-free base64 body). */
function buildMessage({ from, to, subject, text, date = new Date(), messageId, headers = {} }) {
  const toList = Array.isArray(to) ? to : [to];
  const id = messageId || `<${crypto.randomUUID()}@${(addrOnly(from).split("@")[1] || "trellis.local")}>`;
  const body = Buffer.from(String(text || "").replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n");
  const h = [`From: ${from}`, `To: ${toList.join(", ")}`, `Subject: ${encodeHeader(subject)}`, `Date: ${date.toUTCString().replace("GMT", "+0000")}`, `Message-ID: ${id}`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "Auto-Submitted: auto-generated"];
  for (const [k, v] of Object.entries(headers)) if (/^[A-Za-z][A-Za-z0-9-]*$/.test(k)) h.push(`${k}: ${encodeHeader(v)}`);
  return h.join("\r\n") + "\r\n\r\n" + body;
}

// Limits on what the mail server may send (as the IMAP reader has, src/imap-watch.js): RFC 5321 allows 512 octets per
// reply line; a multi-line reply (EHLO) has a few dozen lines. Beyond these the connection is ended with an error.
const MAX_REPLY_LINE = 4096; // characters in one reply line
const MAX_REPLY_LINES = 200; // lines in one reply, and replies held unread
/** A protocol error from the reader (code "smtp_protocol"; the text never repeats what the server sent). */
const protocolError = msg => Object.assign(new Error(msg), { code: "smtp_protocol" });

/** Line reader for SMTP replies: resolves with {code, lines} once a final reply line ("250 ...") arrives. A line, a
 * reply or a backlog over the limits above fails the reader for good (sock is destroyed). */
function replyReader(sock) {
  let buf = "", waiting = null, queue = [], cur = [], broken = null;
  const fail = e => { if (!broken) broken = e; if (waiting) { const w = waiting; waiting = null; w.reject(broken); } };
  const onData = d => {
    if (broken) return;
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      if (i > MAX_REPLY_LINE + 1) break;
      const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
      cur.push(line);
      if (cur.length > MAX_REPLY_LINES) { fail(protocolError("the SMTP server sent a reply with too many lines")); sock.destroy(); return; }
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const r = { code: +line.slice(0, 3), lines: cur.map(l => l.slice(4)) }; cur = [];
        if (waiting) { const w = waiting; waiting = null; w.resolve(r); } else queue.push(r);
        if (queue.length > MAX_REPLY_LINES) { fail(protocolError("the SMTP server sent too many replies")); sock.destroy(); return; }
      }
    }
    if (buf.length > MAX_REPLY_LINE + 2) { buf = ""; fail(protocolError("the SMTP server sent a reply line that is too long")); sock.destroy(); }
  };
  return {
    attach(s) { s.on("data", onData); },
    detach(s) { s.removeListener("data", onData); },
    next() { if (queue.length) return Promise.resolve(queue.shift()); if (broken) return Promise.reject(broken); return new Promise((resolve, reject) => { waiting = { resolve, reject }; }); },
    fail,
  };
}
/** Refuse an address with a line break (or NUL) in it: it would end the SMTP command or the header it is written into.
 * A second layer: the callers validate addresses first. */
function checkAddress(a, what) {
  if (typeof a !== "string" || /[\r\n\0]/.test(a)) throw Object.assign(new Error(`SMTP ${what} address is not a single line`), { code: "bad_address" });
}

async function sendMail(opts) {
  const { host, port = opts.secure ? 465 : 587, secure = false, starttls = "auto", user, pass, from, to, timeoutMs = 20000 } = opts;
  if (!host) throw new Error("SMTP host is not configured");
  if (!from || !to || (Array.isArray(to) && !to.length)) throw new Error("from and to are required");
  checkAddress(from, "from"); for (const a of Array.isArray(to) ? to : [to]) checkAddress(a, "to");
  const recipients = (Array.isArray(to) ? to : [to]).map(addrOnly);
  const heloName = opts.heloName || os.hostname() || "localhost";
  // TLS 1.2 at least on both paths (implicit TLS and STARTTLS), as the IMAP reader and the bus clients ask, whatever
  // the process default (--tls-min-v1.0 lowers it); the certificate opt-out in opts.tls stays the caller's
  const tlsOpts = Object.assign({ servername: net.isIP(host) ? undefined : host }, opts.tls || {}, { minVersion: "TLSv1.2" });
  let sock = await new Promise((resolve, reject) => {
    const s = secure ? tls.connect(Object.assign({ host, port }, tlsOpts), () => resolve(s)) : net.connect({ host, port }, () => resolve(s));
    s.once("error", reject);
    s.setTimeout(timeoutMs, () => s.destroy(new Error("SMTP connection timed out")));
  });
  let reader = replyReader(sock); reader.attach(sock);
  sock.on("error", e => reader.fail(e));
  sock.on("close", () => reader.fail(new Error("SMTP connection closed")));
  const cmd = async (line, expect) => {
    if (line !== null) sock.write(line + "\r\n");
    const r = await reader.next();
    const ok = Array.isArray(expect) ? expect.includes(r.code) : r.code === expect;
    if (!ok) { const e = new Error(`SMTP ${line ? line.split(" ")[0] : "greeting"} failed: ${r.code} ${r.lines.join(" ")}`.slice(0, 300)); e.code = r.code; throw e; }
    return r;
  };
  try {
    await cmd(null, 220);
    let ehlo = await cmd(`EHLO ${heloName}`, 250);
    const has = ext => ehlo.lines.some(l => l.toUpperCase().startsWith(ext));
    if (!secure && starttls !== false && starttls !== "off" && (has("STARTTLS") || starttls === "require")) {
      await cmd("STARTTLS", 220);
      reader.detach(sock);
      sock = await new Promise((resolve, reject) => { const s = tls.connect(Object.assign({ socket: sock }, tlsOpts), () => resolve(s)); s.once("error", reject); });
      reader = replyReader(sock); reader.attach(sock);
      sock.on("error", e => reader.fail(e));
      ehlo = await cmd(`EHLO ${heloName}`, 250);
    }
    if (user) {
      // NET-01: with "auto", a server (or anyone on the path) that leaves STARTTLS out of its EHLO answer would get the
      // password in clear text. Only an explicit TRELLIS_SYNC_SMTP_STARTTLS=off (a local relay) signs in without TLS.
      if (!(sock instanceof tls.TLSSocket) && starttls !== false && starttls !== "off") throw new Error("SMTP server did not offer STARTTLS, so the password would travel unencrypted (set TRELLIS_SYNC_SMTP_STARTTLS=off only for a relay on this machine or a trusted network)");
      const auth = (ehlo.lines.find(l => l.toUpperCase().startsWith("AUTH")) || "").toUpperCase();
      if (auth.includes("PLAIN") || !auth.includes("LOGIN")) await cmd(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass || ""}`).toString("base64")}`, 235);
      else { await cmd("AUTH LOGIN", 334); await cmd(Buffer.from(user).toString("base64"), 334); await cmd(Buffer.from(pass || "").toString("base64"), 235); }
    }
    await cmd(`MAIL FROM:<${addrOnly(from)}>`, 250);
    for (const r of recipients) await cmd(`RCPT TO:<${r}>`, [250, 251]);
    await cmd("DATA", 354);
    const msg = buildMessage(Object.assign({}, opts, { to: Array.isArray(to) ? to : [to] }));
    const stuffed = msg.split("\r\n").map(l => (l.startsWith(".") ? "." + l : l)).join("\r\n");
    const done = await cmd(stuffed + "\r\n.", 250);
    try { sock.write("QUIT\r\n"); } catch { /* ignore */ }
    return { accepted: recipients, response: done.lines.join(" ") };
  } finally {
    setTimeout(() => sock.destroy(), 200).unref();
  }
}

/** SMTP settings from the environment (TRELLIS_SYNC_SMTP_*). Returns null when no host is set. */
function smtpFromEnv(env = process.env) {
  if (!env.TRELLIS_SYNC_SMTP_HOST) return null;
  const secure = /^(1|true|yes)$/i.test(env.TRELLIS_SYNC_SMTP_SECURE || "");
  const st = (env.TRELLIS_SYNC_SMTP_STARTTLS || "auto").toLowerCase();
  return {
    host: env.TRELLIS_SYNC_SMTP_HOST, port: Number(env.TRELLIS_SYNC_SMTP_PORT) || (secure ? 465 : 587), secure,
    starttls: st === "0" || st === "false" || st === "off" ? false : st === "require" || st === "1" || st === "true" ? "require" : "auto",
    user: env.TRELLIS_SYNC_SMTP_USER || "", pass: env.TRELLIS_SYNC_SMTP_PASS || "",
    from: env.TRELLIS_SYNC_SMTP_FROM || (env.TRELLIS_SYNC_SMTP_USER && env.TRELLIS_SYNC_SMTP_USER.includes("@") ? env.TRELLIS_SYNC_SMTP_USER : "Trellis <trellis@localhost>"),
    tls: /^(0|false|no)$/i.test(env.TRELLIS_SYNC_SMTP_TLS_REJECT_UNAUTHORIZED || "") ? { rejectUnauthorized: false } : {},
  };
}

module.exports = { sendMail, buildMessage, encodeHeader, smtpFromEnv, MAX_REPLY_LINE, MAX_REPLY_LINES };
