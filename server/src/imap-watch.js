"use strict";
/**
 * E-mail capture by watching an IMAP folder (round 10 clean-room build, row 244).
 *
 * Per namespace: DATA_DIR/<ns>/imap.json {host, port, security, user, folder, enabled, since, importExisting, secret,
 * receipts: {uidvalidity, lastUid, messageIds (sha256, last 5,000)}, status: {lastCheck, lastError, imported}}.
 * The app password is sealed with AES-256-GCM under DATA_DIR/_imap.key (32 random bytes, mode 0600; the namespace is the
 * additional data) and is never returned by GET or written to a log.
 *
 * REST (full tokens only; API tokens can't manage integrations): GET / PUT / DELETE /v1/integrations/imap, POST
 * /v1/integrations/imap/check. PUT verifies the account at once (log in, EXAMINE the folder, CREATE it when missing) and
 * stores nothing when that fails: 400 {error, code: auth | tls | unreachable | blocked | port | starttls | folder | protocol}.
 *
 * The watcher is read-only: it EXAMINEs the folder (never SELECT), fetches with BODY.PEEK so nothing is marked read, and
 * never sends STORE, EXPUNGE, MOVE, COPY or DELETE. Each new message becomes one Inbox task through the service's mutate
 * path (as POST /v1/tasks), deduplicated by (UIDVALIDITY, UID) and by Message-ID. A UIDVALIDITY change falls back to
 * Message-ID matching over the mail since the account was enabled. Every 5 minutes, or IDLE where the server offers it.
 *
 * Security: the host must resolve to public addresses (safe-fetch.js vet) unless TRELLIS_IMAP_ALLOW_PRIVATE=1, and the
 * connection is pinned to the checked address; ports 993 (implicit TLS) and 143 (STARTTLS required) only, unless listed in
 * TRELLIS_IMAP_ALLOW_PORTS; certificates are always verified; LOGIN is never sent before TLS. 5 MB per message (larger:
 * a subject-only task with a note), 50 messages per check, 30 s socket timeout, one watcher per namespace, every line and
 * literal length checked before it is buffered.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");
const dns = require("node:dns");
const { sealerFor } = require("./sealed-secrets");
const { atomicWrite, sha256 } = require("./store");
const { nsLibraries } = require("./ns-jobs");
const { isBlocked, isUnknownName, checkListed } = require("./safe-fetch");
const { imapFetch } = require("./fetch-profiles");
const { parseRaw, decodeWords, inertImages, cleanMailText } = require("./email-in");
const T = require("./trellis");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
const { HttpError } = T;

const MAX_MESSAGE = 5 * 1024 * 1024;
// Everything one command's answer may hold in memory (its untagged responses and their literals): a server that keeps streaming
// literals or untagged lines (IDLE runs 4 minutes) is cut off here instead of growing the process until it runs out of memory.
const MAX_HELD = 2 * MAX_MESSAGE + 512 * 1024;
const MAX_LITERALS = 1000; // literals in one response
const MAX_PER_CHECK = 50;
const SOCKET_TIMEOUT = 30000;
const POLL_MS = 5 * 60000;
const IDLE_MS = 4 * 60000; // re-issued well inside the 29 minutes RFC 2177 allows
const MAX_LINE = 512 * 1024;
const MAX_IDS = 5000;
const MAX_NOTES = 20000;

/* ---------------------------------------------------------------- mail → task fields */
const PREFIX = /^\s*(?:re|fwd?|fw|aw|wg|tr|sv|vs|antw|rif|enc|res)\s*(?:\[\d+\]\s*)?:\s*/i;
/** Subject without Re:/Fwd:/FW: … prefixes; an empty subject uses the first body line (120 characters). */
function mailToTask(raw) {
  const m = parseRaw(raw);
  let subject = cleanMailText(m.subject).replace(/\s+/g, " ").trim(); // control characters dropped, as for the mail webhook
  for (let i = 0; i < 6 && PREFIX.test(subject); i++) subject = subject.replace(PREFIX, "");
  const body = cleanMailText(m.text).replace(/\n{3,}/g, "\n\n").trim();
  const firstLine = (body.split("\n").find(l => l.trim()) || "").trim();
  const title = (subject || firstLine.slice(0, 120) || "(no subject)").slice(0, 500);
  const from = cleanMailText(m.from).replace(/\s+/g, " ").trim().slice(0, 300);
  let notes = inertImages((from ? `From: ${from}\n\n` : "") + body.slice(0, MAX_NOTES + 1)); // cut first: the regexes never see the whole message // NET-02: a sender's images stay text (email-in.js)
  if (notes.length > MAX_NOTES) notes = notes.slice(0, MAX_NOTES) + "…(truncated)";
  return { title, notes, messageId: String(m.messageId || "").trim() };
}
/** A message over the size limit: its headers only → a subject-only task with a note. */
function headerOnlyTask(rawHeaders, size) {
  const m = mailToTask(rawHeaders);
  const from = (/^from:/im.test(rawHeaders) ? cleanMailText(parseRaw(rawHeaders).from) : "").replace(/\s+/g, " ").trim().slice(0, 300);
  const note = `This message is ${(size / 1048576).toFixed(1)} MB, more than the ${MAX_MESSAGE / 1048576} MB Trellis imports; open it in your mail app.`;
  return { title: m.title, notes: inertImages(from ? `From: ${from}\n\n` : "") + note, messageId: m.messageId };
}
const idHash = mid => sha256(String(mid).trim().toLowerCase()).slice(0, 32);

/* ---------------------------------------------------------------- IMAP client */
class ImapError extends Error { constructor(code, message) { super(message); this.code = code; } }
const quote = s => `"${String(s).replace(/(["\\])/g, "\\$1")}"`;
const mailbox = s => (/^[A-Za-z0-9._\/-]+$/.test(s) && !/^(nil)$/i.test(s) ? s : quote(s));

/** One IMAP connection: responses are read line by line; a line ending in {n} is followed by an n-byte literal, whose size is
 *  checked against the current cap before any of it is kept. */
class Conn {
  constructor(socket, { logger = null, maxLiteral = 64 * 1024 } = {}) {
    this.logger = logger; this.maxLiteral = maxLiteral; this.n = 0; this.caps = new Set();
    this.reset(); this.cur = null; this.waiters = []; this.untagged = []; this.held = 0; this.failed = null; this.onUntagged = null;
    this.attach(socket);
  }
  attach(socket) {
    this.socket = socket; this.reset();
    socket.setTimeout(SOCKET_TIMEOUT, () => { this.fail(new ImapError("unreachable", "the mail server stopped answering")); socket.destroy(); });
    socket.on("data", d => this.feed(d));
    socket.on("error", e => this.fail(e));
    socket.on("close", () => this.fail(new ImapError("protocol", "the mail server closed the connection")));
  }
  detach() { this.socket.removeAllListeners("data"); this.socket.removeAllListeners("error"); this.socket.removeAllListeners("close"); this.socket.setTimeout(0); }
  fail(e) { if (this.failed) return; this.failed = e; const w = this.waiters.splice(0); w.forEach(x => x.reject(e)); }
  /* The bytes received and not yet parsed are store[start, end). The store grows by doubling and is compacted in place,
   * so a response that arrives in many small chunks costs linear time, not a copy of everything so far per chunk; scan is
   * where the search for the next CRLF goes on from, so a long line is not searched again from its start. */
  reset() { this.store = Buffer.alloc(0); this.start = this.end = this.scan = 0; }
  get pending() { return this.end - this.start; }
  /** Drop the first n pending bytes (the store shrinks back once it is empty and large). */
  consume(n) {
    this.start += n; this.scan = this.start;
    if (this.start === this.end) { if (this.store.length > 64 * 1024) this.store = Buffer.alloc(0); this.start = this.end = this.scan = 0; }
  }
  feed(d) {
    if (this.failed) return;
    if (this.end + d.length > this.store.length) {
      const live = this.pending, want = live + d.length;
      const next = want <= this.store.length / 2 ? this.store : Buffer.allocUnsafe(Math.max(want, this.store.length * 2, 4096));
      this.store.copy(next, 0, this.start, this.end);
      this.scan -= this.start; this.store = next; this.start = 0; this.end = live;
    }
    d.copy(this.store, this.end); this.end += d.length;
    try { this.parse(); } catch (e) { this.fail(e); this.socket.destroy(); }
  }
  parse() {
    for (;;) {
      if (this.cur && this.cur.need > 0) { // inside a literal
        if (this.pending < this.cur.need) return;
        // a copy: the store's bytes are reused once consumed
        this.cur.lits.push(Buffer.from(this.store.subarray(this.start, this.start + this.cur.need))); this.consume(this.cur.need); this.cur.need = 0;
        continue;
      }
      const at = this.store.subarray(0, this.end).indexOf("\r\n", Math.max(this.start, this.scan - 1));
      if (at < 0) { this.scan = this.end; if (this.pending > MAX_LINE) throw new ImapError("protocol", "the mail server sent a line that is too long"); return; }
      const i = at - this.start;
      if (i > MAX_LINE) throw new ImapError("protocol", "the mail server sent a line that is too long");
      const line = this.store.toString("latin1", this.start, at); this.consume(i + 2);
      if (!this.cur) this.cur = { text: "", lits: [], need: 0, bytes: 0 };
      this.hold(line.length + 2);
      const lm = /\{(\d{1,12})\}$/.exec(line);
      if (lm) {
        const n = Number(lm[1]);
        if (n > this.maxLiteral) throw new ImapError("protocol", `the mail server sent ${n} bytes where at most ${this.maxLiteral} were expected`);
        if (this.cur.lits.length >= MAX_LITERALS) throw new ImapError("protocol", "the mail server sent too many parts in one response");
        this.hold(n); // counted before any of it arrives
        this.cur.text += line.slice(0, lm.index) + `\u0000${this.cur.lits.length}\u0000`; this.cur.need = n;
        if (n === 0) this.cur.lits.push(Buffer.alloc(0)); // an empty literal still takes its index (the loop above reads n > 0 only)
        if (this.cur.text.length > MAX_LINE) throw new ImapError("protocol", "the mail server sent a response that is too long");
        continue;
      }
      this.cur.text += line; const r = this.cur; this.cur = null;
      this.dispatch(r);
    }
  }
  /** Count n more bytes held for the current command; past MAX_HELD the connection fails. */
  hold(n) {
    this.held += n; if (this.cur) this.cur.bytes += n;
    if (this.held > MAX_HELD) throw new ImapError("protocol", "the mail server sent more than Trellis keeps for one command");
  }
  dispatch(r) {
    const t = r.text;
    if (t.startsWith("+")) { const w = this.waiters.find(x => x.cont); if (w) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(r); } return; }
    if (t.startsWith("* ")) {
      const cm = /^\* (?:OK \[)?CAPABILITY ([^\]]*)/i.exec(t); if (cm) this.caps = new Set(cm[1].trim().toUpperCase().split(/\s+/));
      this.untagged.push(r); if (this.onUntagged) this.onUntagged(r);
      const g = this.waiters.find(x => x.greeting); if (g) { this.waiters.splice(this.waiters.indexOf(g), 1); g.resolve(r); }
      return;
    }
    const m = /^(\S+) (OK|NO|BAD)\b ?(.*)$/i.exec(t);
    const w = m && this.waiters.find(x => x.tag === m[1]);
    if (w) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve({ status: m[2].toUpperCase(), text: m[3], untagged: this.untagged.splice(0) }); }
  }
  wait(o) { if (this.failed) return Promise.reject(this.failed); return new Promise((resolve, reject) => this.waiters.push(Object.assign({ resolve, reject }, o))); }
  greeting() { return this.untagged.length ? Promise.resolve(this.untagged.shift()) : this.wait({ greeting: true }); }
  write(s, shown) { if (this.logger && this.logger.debug) this.logger.debug("imap >", { line: shown || s.replace(/\r\n$/, "") }); this.socket.write(s); }
  /** Send a command (parts: strings, or {literal: string} sent with a synchronising continuation) → {status, text, untagged}. */
  async cmd(parts, { redact = false, maxLiteral } = {}) {
    if (this.failed) throw this.failed;
    const tag = "T" + (++this.n).toString().padStart(3, "0");
    if (maxLiteral) this.maxLiteral = maxLiteral;
    this.untagged = []; this.held = this.cur ? this.cur.bytes : 0;
    const list = Array.isArray(parts) ? parts : [parts];
    let line = tag + " ";
    for (const p of list) {
      if (typeof p === "string") { line += p; continue; }
      const b = Buffer.from(p.literal, "utf8");
      this.write(line + `{${b.length}}\r\n`, redact ? `${tag} [redacted]` : undefined);
      await this.wait({ cont: true });
      this.socket.write(b); line = "";
    }
    const done = this.wait({ tag });
    this.write(line + "\r\n", redact ? `${tag} [redacted]` : undefined);
    const r = await done;
    if (maxLiteral) this.maxLiteral = 64 * 1024;
    return r;
  }
  async ok(parts, code, what, o) { const r = await this.cmd(parts, o); if (r.status !== "OK") throw new ImapError(code, `${what}: ${String(r.text || r.status).replace(/^\[[^\]]*\]\s*/, "").slice(0, 200) || r.status}`); return r; }
}

/** Implicit TLS on 993, STARTTLS on 143; other ports only when the operator lists them (implicit TLS unless asked). */
function modeFor(port, security) { return security === "starttls" || (security !== "tls" && Number(port) === 143) ? "starttls" : "tls"; }

function rawConnect(addr, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: addr.address, port, family: addr.family });
    const t = setTimeout(() => { s.destroy(); reject(new ImapError("unreachable", "the mail server did not answer")); }, timeoutMs);
    s.once("connect", () => { clearTimeout(t); resolve(s); });
    s.once("error", e => { clearTimeout(t); reject(e); });
  });
}
function tlsWrap(opts) {
  return new Promise((resolve, reject) => {
    const s = tls.connect(Object.assign({ rejectUnauthorized: true, minVersion: "TLSv1.2" }, opts));
    const t = setTimeout(() => { s.destroy(); reject(new ImapError("unreachable", "the mail server did not answer")); }, SOCKET_TIMEOUT);
    s.once("secureConnect", () => { clearTimeout(t); if (!s.authorized) { s.destroy(); reject(new ImapError("tls", `the server's certificate is not trusted (${s.authorizationError})`)); } else resolve(s); });
    s.once("error", e => { clearTimeout(t); reject(e); });
  });
}
/** Map a socket / TLS error to {code, message} for the settings card. */
function classify(e) {
  if (e instanceof ImapError) return e;
  if (e && e.unlisted) return new ImapError("blocked", e.message);
  if (isBlocked(e)) return new ImapError("blocked", "the mail server is on a private network (an administrator can allow it with TRELLIS_IMAP_ALLOW_PRIVATE=1)");
  const c = String((e && e.code) || "");
  if (/^(ERR_TLS|ERR_SSL|CERT_|UNABLE_TO|DEPTH_ZERO|SELF_SIGNED|HOSTNAME_MISMATCH|ERR_OSSL)/.test(c) || /certificate|SSL|TLS/i.test(String(e && e.message))) return new ImapError("tls", "the secure connection failed: " + String(e.message || c).slice(0, 160));
  if (/^(ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|ENOTFOUND|EAI_AGAIN|EPIPE)$/.test(c) || (e instanceof TypeError)) return new ImapError("unreachable", "the mail server can't be reached: " + String(e.message || c).slice(0, 160));
  return new ImapError("protocol", String((e && e.message) || e).slice(0, 200));
}

/* ---------------------------------------------------------------- the watcher */
function createImapWatch({ store, service, config, clock = () => new Date(), logger = null, env = process.env, lookup = null, ca = null, nsList = null }) {
  const allowPrivate = /^(1|true|yes)$/i.test(String(env.TRELLIS_IMAP_ALLOW_PRIVATE || ""));
  const extraPorts = String(env.TRELLIS_IMAP_ALLOW_PORTS || "").split(",").map(s => Number(s.trim())).filter(n => Number.isInteger(n) && n > 0 && n < 65536);
  const caFile = String(env.TRELLIS_IMAP_CA_FILE || "").trim(); // an operator's own CA for a private mail server (added to the system roots)
  const trust = ca || (caFile ? fs.readFileSync(caFile) : null);
  const safe = imapFetch(lookup);
  const resolve = lookup || (h => dns.promises.lookup(h, { all: true, verbatim: true }));
  const file = ns => path.join(store.nsDir(ns), "imap.json");

  /* ---- the sealed password (src/sealed-secrets.js: the same key and format seal every stored integration credential) ---- */
  const sealer = sealerFor(config.dataDir);
  const seal = (ns, plain) => sealer.seal(ns, plain);
  const unseal = (ns, s) => sealer.unseal(ns, s);

  async function load(ns) { try { return JSON.parse(await fsp.readFile(file(ns), "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } }
  const save = (ns, c) => atomicWrite(file(ns), JSON.stringify(c));
  const update = (ns, fn) => store.withLock(lockKey("imap", ns), async () => { const c = await load(ns); const r = await fn(c); if (r && r.__write) await save(ns, r.__write); return r && r.__write ? r.__write : r; });

  /** Public view: never the password. */
  function view(c) {
    if (!c) return { configured: false, defaults: { port: 993, folder: "Trellis" } };
    return { configured: true, host: c.host, port: c.port, security: c.security, user: c.user, folder: c.folder, enabled: !!c.enabled, importExisting: !!c.importExisting, since: c.since || null, hasPassword: !!c.secret,
      status: { lastCheck: (c.status && c.status.lastCheck) || null, lastError: (c.status && c.status.lastError) || null, imported: (c.status && c.status.imported) || 0 } };
  }

  /* ---- input checks ---- */
  function clean(body, prev) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "send a JSON object");
    const host = String(body.host ?? (prev && prev.host) ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host.length > 253 || !(net.isIP(host) || /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host))) throw new HttpError(400, "host must be a mail server name such as imap.example.com", { code: "host" });
    const port = body.port == null || body.port === "" ? (prev && prev.port) || 993 : Number(body.port);
    if (!Number.isInteger(port) || !(port === 993 || port === 143 || extraPorts.includes(port))) throw new HttpError(400, "use port 993 (TLS) or 143 (STARTTLS)", { code: "port" });
    const security = body.security === "starttls" || body.security === "tls" ? body.security : (prev && prev.port === port && prev.security) || modeFor(port);
    if (port === 993 && security !== "tls") throw new HttpError(400, "port 993 uses TLS", { code: "port" });
    if (port === 143 && security !== "starttls") throw new HttpError(400, "port 143 needs STARTTLS", { code: "port" });
    const user = String(body.user ?? (prev && prev.user) ?? "").trim();
    if (!user || user.length > 254 || /[\r\n\0]/.test(user)) throw new HttpError(400, "user is the mail account's user name", { code: "user" });
    const folder = String(body.folder ?? (prev && prev.folder) ?? "Trellis").trim() || "Trellis";
    if (folder.length > 200 || /[\r\n\0*%]/.test(folder) || !/^[\x20-\x7e]+$/.test(folder)) throw new HttpError(400, "folder must be a plain folder name (letters, digits, spaces, / . _ -)", { code: "folder" });
    const password = typeof body.password === "string" ? body.password : null;
    if (password !== null && (password.length > 1024 || /[\r\n\0]/.test(password))) throw new HttpError(400, "that password can't be used", { code: "password" });
    return { host, port, security, user, folder, password, enabled: body.enabled === undefined ? (prev ? !!prev.enabled : true) : !!body.enabled, importExisting: body.importExisting === undefined ? !!(prev && prev.importExisting) : !!body.importExisting };
  }

  /* ---- connecting ---- */
  async function pick(host) {
    if (allowPrivate) {
      if (net.isIP(host)) return { address: host, family: net.isIP(host) };
      checkListed(host);
      let a; try { a = await resolve(host); } catch (e) { throw new ImapError("unreachable", "the mail server's name could not be found"); }
      a = Array.isArray(a) ? a : [a]; if (!a.length) throw new ImapError("unreachable", "the mail server's name could not be found");
      return { address: a[0].address, family: a[0].family || net.isIP(a[0].address) };
    }
    // the same checks as every outgoing request. A host name gets one answer whether it was not found or resolves to a
    // private address (else the set-up form tells which names exist inside the server's network)
    return safe.vet(new URL(`https://${net.isIP(host) === 6 ? `[${host}]` : host}/`), { what: "mail server" }).catch(e => {
      if (isUnknownName(e)) throw new ImapError("unreachable", "the mail server's name could not be found, or it is on a private network (an administrator can allow that with TRELLIS_IMAP_ALLOW_PRIVATE=1)");
      throw e;
    });
  }
  /** Connected, TLS, logged in → Conn. */
  async function open(c, password) {
    const addr = await pick(c.host);
    const servername = net.isIP(c.host) ? undefined : c.host;
    const tlsOpts = Object.assign({ servername }, trust ? { ca: [].concat(tls.rootCertificates, trust) } : {});
    let conn;
    if (modeFor(c.port, c.security) === "tls") {
      const s = await tlsWrap(Object.assign({ host: addr.address, port: c.port }, tlsOpts));
      conn = new Conn(s, { logger });
      const g = await conn.greeting(); if (!/^\* (OK|PREAUTH)/i.test(g.text)) throw new ImapError("protocol", "the mail server refused the connection");
    } else {
      const plain = await rawConnect(addr, c.port, SOCKET_TIMEOUT);
      conn = new Conn(plain, { logger });
      try {
        const g = await conn.greeting(); if (!/^\* OK/i.test(g.text)) throw new ImapError("protocol", "the mail server refused the connection");
        await conn.ok("CAPABILITY", "protocol", "CAPABILITY failed");
        if (!conn.caps.has("STARTTLS")) throw new ImapError("starttls", "the mail server does not offer STARTTLS on port " + c.port + ", so the password would travel unencrypted");
        await conn.ok("STARTTLS", "starttls", "STARTTLS failed");
      } catch (e) { plain.destroy(); throw e; }
      conn.detach();
      const s = await tlsWrap(Object.assign({ socket: plain, host: c.host }, tlsOpts)); // host: the name the certificate must match
      conn.attach(s); conn.caps = new Set();
    }
    try {
      if (!conn.caps.size) await conn.ok("CAPABILITY", "protocol", "CAPABILITY failed");
      if (conn.caps.has("LOGINDISABLED")) throw new ImapError("auth", "the mail server does not allow password sign-in");
      const arg = s => (/^[\x20-\x7e]*$/.test(s) ? quote(s) : { literal: s });
      const r = await conn.cmd(["LOGIN ", arg(c.user), " ", arg(password)], { redact: true });
      if (r.status !== "OK") throw new ImapError("auth", "sign-in failed: check the user name and the app password (" + String(r.text || "").replace(/^\[[^\]]*\]\s*/, "").slice(0, 120) + ")");
      const after = r.text.match(/\[CAPABILITY (?<!\[CAPABILITY [^\]]*?\[CAPABILITY )([^\]]*)\]/i); if (after) conn.caps = new Set(after[1].toUpperCase().split(/\s+/)); else await conn.ok("CAPABILITY", "protocol", "CAPABILITY failed");
      return conn;
    } catch (e) { conn.socket.destroy(); throw e; }
  }
  /** EXAMINE (read-only) → {exists, uidvalidity, uidnext}; with create, a missing folder is created first. */
  async function examine(conn, folder, create) {
    let r = await conn.cmd(`EXAMINE ${mailbox(folder)}`);
    if (r.status !== "OK" && create) {
      const cr = await conn.cmd(`CREATE ${mailbox(folder)}`);
      if (cr.status !== "OK") throw new ImapError("folder", `the folder “${folder}” doesn't exist and can't be created (${String(cr.text).replace(/^\[[^\]]*\]\s*/, "").slice(0, 120)})`);
      r = await conn.cmd(`EXAMINE ${mailbox(folder)}`);
    }
    if (r.status !== "OK") throw new ImapError("folder", `the folder “${folder}” can't be opened`);
    const out = { exists: 0, uidvalidity: null, uidnext: null };
    for (const u of r.untagged) {
      let m;
      if ((m = /^\* (\d+) EXISTS/i.exec(u.text))) out.exists = Number(m[1]);
      if ((m = /\[UIDVALIDITY (\d+)\]/i.exec(u.text))) out.uidvalidity = Number(m[1]);
      if ((m = /\[UIDNEXT (\d+)\]/i.exec(u.text))) out.uidnext = Number(m[1]);
    }
    return out;
  }
  async function logout(conn) { try { await Promise.race([conn.cmd("LOGOUT"), new Promise(r => setTimeout(r, 2000))]); } catch (e) { /* closing anyway */ } try { conn.socket.destroy(); } catch (e) { /* already closed */ } }

  const uidsOf = r => { const out = []; for (const u of r.untagged) { const m = /^\* SEARCH\b(.*)$/i.exec(u.text); if (m) m[1].trim().split(/\s+/).filter(Boolean).forEach(x => { const n = Number(x); if (Number.isInteger(n) && n > 0) out.push(n); }); } return [...new Set(out)].sort((a, b) => a - b); };
  const imapDate = ms => { const d = new Date(ms); return `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`; };

  /** Fetch the new messages of the folder and create their tasks. → {imported, skipped}. */
  async function importNew(ns, conn, c, box) {
    const rc = c.receipts || {};
    const seen = new Set(rc.messageIds || []);
    let lastUid = Number(rc.lastUid) || 0;
    let uids;
    if (rc.uidvalidity != null && box.uidvalidity != null && rc.uidvalidity !== box.uidvalidity) {
      // the folder was rebuilt: UIDs mean nothing now; look at the mail since enabling and match by Message-ID
      uids = uidsOf(await conn.ok(c.importExisting ? "UID SEARCH ALL" : `UID SEARCH SINCE ${imapDate(c.since || clock().getTime())}`, "protocol", "SEARCH failed"));
      lastUid = 0;
    } else uids = uidsOf(await conn.ok(`UID SEARCH UID ${lastUid + 1}:*`, "protocol", "SEARCH failed")).filter(u => u > lastUid);
    uids = uids.slice(0, MAX_PER_CHECK);
    let imported = 0, skipped = 0; const made = [];
    if (uids.length) {
      const sizes = {};
      const sr = await conn.ok(`UID FETCH ${uids.join(",")} (UID RFC822.SIZE)`, "protocol", "FETCH failed");
      for (const u of sr.untagged) { const m = /\bUID (\d+)/i.exec(u.text), z = /RFC822\.SIZE (\d+)/i.exec(u.text); if (m && z) sizes[m[1]] = Number(z[1]); }
      for (const uid of uids) {
        const size = sizes[uid] || 0; const big = size > MAX_MESSAGE;
        const r = await conn.ok(big ? `UID FETCH ${uid} (UID BODY.PEEK[HEADER.FIELDS (SUBJECT FROM MESSAGE-ID DATE)])` : `UID FETCH ${uid} (UID BODY.PEEK[])`, "protocol", "FETCH failed", { maxLiteral: big ? 64 * 1024 : MAX_MESSAGE + 1024 });
        const hit = r.untagged.find(u => new RegExp(`\\bUID ${uid}\\b`).test(u.text) && u.lits.some(l => l.length));
        lastUid = Math.max(lastUid, uid);
        if (!hit) { skipped++; continue; }
        const raw = hit.lits.filter(l => l.length).pop(); // the bytes (the last non-empty literal): parts are decoded by their own charset (email-in.js)
        const f = big ? headerOnlyTask(raw, size) : mailToTask(raw);
        const key = f.messageId ? idHash(f.messageId) : sha256(`${box.uidvalidity}:${uid}:${raw.toString("utf8").length}`).slice(0, 32);
        if (seen.has(key)) { skipped++; continue; }
        seen.add(key); made.push({ f, key });
      }
    }
    if (made.length) {
      await service.mutate(ns, (s, now) => {
        for (const { f, key } of made) {
          if (s.tasks && Object.hasOwn(s.tasks, key)) continue; // already here (another device, e-mail-in with the same message)
          T.createTask(s, { title: f.title, notes: f.notes, status: "inbox", projectId: null }, now, { explicitStatus: true, id: key, by: "imap" });
          imported++;
        }
        return imported ? { made: imported } : { __noWrite: true, value: { made: 0 } };
      });
    }
    const ids = [...seen].slice(-MAX_IDS);
    await update(ns, cur => {
      if (!cur || cur.host !== c.host || cur.user !== c.user || cur.folder !== c.folder) return null; // changed or disconnected meanwhile
      cur.receipts = { uidvalidity: box.uidvalidity, lastUid: Math.max(lastUid, box.uidvalidity === rc.uidvalidity ? Number(rc.lastUid) || 0 : 0), messageIds: ids };
      cur.status = { lastCheck: clock().getTime(), lastError: null, imported: ((cur.status && cur.status.imported) || 0) + imported };
      return { __write: cur };
    });
    return { imported, skipped, more: uids.length === MAX_PER_CHECK };
  }

  async function recordError(ns, c, e) {
    await update(ns, cur => {
      if (!cur || cur.host !== c.host || cur.user !== c.user) return null;
      cur.status = Object.assign({}, cur.status, { lastCheck: clock().getTime(), lastError: { code: e.code || "protocol", message: String(e.message || e).slice(0, 300) } });
      return { __write: cur };
    }).catch(() => {});
  }

  /** One check of a namespace's folder (the scheduler and POST /check). */
  const busy = new Set();
  async function check(ns) {
    if (busy.has(ns)) return { skipped: true }; // one watcher per namespace
    busy.add(ns);
    let conn = null; let c = null;
    try {
      c = await load(ns); if (!c || !c.enabled || !c.secret) return { skipped: true };
      conn = await open(c, unseal(ns, c.secret));
      const box = await examine(conn, c.folder, false);
      const r = await importNew(ns, conn, c, box);
      return r;
    } catch (e) {
      const err = e && e.status === 409 ? new ImapError("encrypted", "this sync space is end-to-end encrypted, so the server can't add tasks") : classify(e);
      if (c) await recordError(ns, c, err);
      if (logger) logger.warn("imap check failed", { code: err.code, err: String(err.message).slice(0, 200) }); // never the password
      return { error: err.code, message: err.message };
    } finally { if (conn) await logout(conn); busy.delete(ns); }
  }

  /** PUT: verify first (log in, EXAMINE / CREATE the folder); store only when that works. */
  async function configure(ns, body) {
    const prev = await load(ns);
    const c = clean(body, prev);
    const sameAccount = prev && prev.host === c.host && prev.user === c.user && prev.port === c.port;
    const password = c.password !== null && c.password !== "" ? c.password : sameAccount && prev.secret ? unseal(ns, prev.secret) : null;
    if (!password) throw new HttpError(400, "enter the account's app password", { code: "password" });
    try { await service.getPlain(ns); } catch (e) { if (e.status === 409) throw new HttpError(409, "this sync space is end-to-end encrypted, so the server can't add tasks from e-mail", { code: "encrypted" }); throw e; }
    let conn = null, box;
    try { conn = await open(c, password); box = await examine(conn, c.folder, true); }
    catch (e) { const err = classify(e); throw new HttpError(400, err.message, { code: err.code }); }
    finally { if (conn) await logout(conn); }
    const now = clock().getTime();
    const keepReceipts = prev && prev.host === c.host && prev.port === c.port && prev.user === c.user && prev.folder === c.folder && prev.receipts && prev.receipts.uidvalidity === box.uidvalidity;
    const enabling = c.enabled && !(prev && prev.enabled && keepReceipts);
    const next = {
      host: c.host, port: c.port, security: c.security, user: c.user, folder: c.folder, enabled: c.enabled, importExisting: c.importExisting,
      since: enabling ? now : (prev && prev.since) || now,
      secret: seal(ns, password),
      // the first enable starts after the newest message unless "also import what is already there" is ticked
      receipts: keepReceipts ? prev.receipts : { uidvalidity: box.uidvalidity, lastUid: c.importExisting ? 0 : Math.max(0, (box.uidnext || 1) - 1), messageIds: (prev && prev.receipts && prev.receipts.messageIds) || [] },
      status: { lastCheck: now, lastError: null, imported: (prev && prev.status && prev.status.imported) || 0 },
    };
    await store.withLock(lockKey("imap", ns), () => save(ns, next));
    return next;
  }

  async function route(req, res, { seg, M, ns, readJson, send }) {
    if (seg.length === 2) {
      if (M === "GET") return send(res, 200, view(await load(ns)), { "Cache-Control": "no-store" });
      if (M === "PUT") { const body = await readJson(req, config.maxJsonBody); const c = await configure(ns, body); stopWatcher(ns); return send(res, 200, Object.assign({ verified: true }, view(c))); }
      if (M === "DELETE") { stopWatcher(ns); await store.withLock(lockKey("imap", ns), async () => { await fsp.rm(file(ns), { force: true }); require("./ha-feed").noteDelete(file(ns)); }); return send(res, 200, { ok: true }); } // password and receipts go; the tasks stay
      throw new HttpError(405, "method not allowed");
    }
    if (seg.length === 3 && seg[2] === "check" && M === "POST") { const r = await check(ns); const c = await load(ns); return send(res, r.error ? 502 : 200, Object.assign({}, r, { status: view(c).status || null })); }
    throw new HttpError(404, "not found");
  }

  /* ---- scheduler: a loop per enabled namespace; IDLE where offered, else a check every 5 minutes ---- */
  const loops = new Map(); let timer = null; let stopped = false;
  const sleep = (ms, l) => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); if (l) l.wake = () => { clearTimeout(t); r(); }; });
  function stopWatcher(ns) { const l = loops.get(ns); if (!l) return; l.stop = true; if (l.wake) l.wake(); if (l.conn) { try { l.conn.socket.destroy(); } catch (e) { /* already closed */ } } loops.delete(ns); }
  async function loop(ns, l, o) {
    while (!l.stop && !stopped) {
      const c = await load(ns).catch(() => null);
      if (!c || !c.enabled || !c.secret) break;
      const r = await check(ns);
      if (l.stop) break;
      if (!r.error && !r.skipped && o.idle !== false) {
        // wait in IDLE (a fresh read-only session) until the folder grows, then check again
        let conn = null;
        try {
          conn = l.conn = await open(c, unseal(ns, c.secret));
          await examine(conn, c.folder, false);
          if (conn.caps.has("IDLE") && !l.stop) {
            conn.socket.setTimeout((o.idleMs || IDLE_MS) + SOCKET_TIMEOUT);
            const grew = new Promise(res => { conn.onUntagged = u => { if (/^\* \d+ (EXISTS|RECENT)/i.test(u.text)) res(true); }; });
            const idleTag = "T" + (++conn.n).toString().padStart(3, "0");
            const cont = conn.wait({ cont: true }); const end = conn.wait({ tag: idleTag });
            end.catch(() => {}); // the connection may close before "await end" below is reached: handled by the catch there, not an unhandled rejection
            conn.write(`${idleTag} IDLE\r\n`); await cont;
            await Promise.race([grew, sleep(o.idleMs || IDLE_MS, l)]);
            conn.onUntagged = null; conn.write("DONE\r\n"); await end;
            await logout(conn); l.conn = null;
            continue;
          }
        } catch (e) { /* no IDLE this time: poll */ }
        if (conn) { await logout(conn); l.conn = null; }
      }
      await sleep(r.more ? 1000 : o.pollMs || POLL_MS, l);
    }
    if (loops.get(ns) === l) loops.delete(ns);
  }
  async function tick(o = {}) {
    const list = nsList ? nsList.filter(ns => !config.nsActive || config.nsActive(ns)) : nsLibraries(config); // a cluster node: only the libraries it serves now
    for (const ns of list) {
      if (loops.has(ns)) continue;
      const c = await load(ns).catch(() => null);
      if (!c || !c.enabled || !c.secret) continue;
      const l = { stop: false, conn: null, wake: null }; loops.set(ns, l);
      loop(ns, l, o).catch(e => { if (logger) logger.warn("imap watcher stopped", { err: String(e && e.message).slice(0, 200) }); loops.delete(ns); });
    }
  }
  function start(intervalMs = 60000, o = {}) { stopped = false; if (!timer) { tick(o).catch(() => {}); timer = setInterval(() => { tick(o).catch(() => {}); }, intervalMs); if (timer.unref) timer.unref(); } }
  function stop() { stopped = true; if (timer) clearInterval(timer); timer = null; for (const ns of [...loops.keys()]) stopWatcher(ns); }

  return { route, check, configure, view, load, start, stop, tick, unseal, watching: () => [...loops.keys()] };
}

module.exports = { createImapWatch, mailToTask, headerOnlyTask, modeFor, Conn, ImapError, decodeWords, MAX_MESSAGE, MAX_PER_CHECK };
