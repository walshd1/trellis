"use strict";
const { HttpError } = require("./trellis");
const { safeJsonParse } = require("./security"); // no __proto__ / constructor / prototype keys (wave 11)

/**
 * Read the whole request body, failing with 413 {error, limitBytes} past `limit`. The inbound gate (src/inbound.js)
 * keeps what it read on req.inbound: a body is read from the socket once, and a JSON route's body is checked against its
 * schema here, before the caller sees a byte of it.
 */
async function readBody(req, limit) {
  const ib = req.inbound;
  if (ib && ib.deferred) { req.resume(); throw ib.deferred; } // a /v1 request no inbound-gate entry describes (src/inbound.js head)
  if (ib && ib.buf) {
    if (ib.buf.length > limit) throw new HttpError(413, "request body too large", { limitBytes: limit, code: "input_too_large" });
    return ib.buf;
  }
  const buf = await readSocket(req, limit);
  if (ib) { ib.buf = buf; if (ib.validate) ib.validate(buf); }
  return buf;
}
function readSocket(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > limit) {
      req.resume();
      return reject(new HttpError(413, "request body too large", { limitBytes: limit, code: "input_too_large" }));
    }
    const chunks = [];
    let size = 0, failed = false;
    req.on("data", c => {
      if (failed) return;
      size += c.length;
      if (size > limit) { failed = true; req.resume(); reject(new HttpError(413, "request body too large", { limitBytes: limit, code: "input_too_large" })); return; }
      chunks.push(c);
    });
    req.on("end", () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on("error", e => { if (!failed) { failed = true; reject(e); } });
  });
}

async function readJson(req, limit) {
  const buf = await readBody(req, limit);
  const ib = req.inbound;
  if (ib && ib.done && ib.value !== undefined && ib.value !== null && typeof ib.value === "object") return ib.value; // checked and normalised by the gate
  if (!buf.length) return {};
  let v; try { v = safeJsonParse(buf.toString("utf8")); } catch { throw new HttpError(400, "invalid JSON body"); }
  // a body is an object or a list: "null", 5 or "x" reached handlers that read body.label (fuzzing: 500s on capture tokens, join)
  if (!v || typeof v !== "object") throw new HttpError(400, "send a JSON object");
  return v;
}

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const isBuf = Buffer.isBuffer(body) || typeof body === "string";
  const payload = body === undefined || body === null ? "" : isBuf ? body : JSON.stringify(body);
  const h = Object.assign({}, payload === "" ? {} : { "Content-Type": isBuf ? "text/plain; charset=utf-8" : "application/json; charset=utf-8" }, headers); // text is a web page only where the caller says so
  res.writeHead(status, h);
  res.end(res.req && res.req.method === "HEAD" ? undefined : payload);
}

/** What this engine says when String() or a template is given an object that cannot become text ({"toString": 1}):
 *  asked of the engine once, so the rule below does not depend on the wording of one version. */
const NOT_PRIMITIVE = (() => { try { return String({ toString: 1, valueOf: 1 }); } catch (e) { return e.message; } })();
/** Text for an HTML page the server writes itself (text and double- or single-quoted attributes). */
const htmlEsc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** What a connection may tell the library's owner about a failure ("last error" and the like), at most max characters: the
 *  error's own message, except for a fault with one of this server's files, whose message names the file: "internal error". */
function reasonFor(err, max = 200) {
  const own = err && (err.code === "state_damaged" || typeof err.path === "string");
  return own || !err || typeof err.message !== "string" ? "internal error" : err.message.slice(0, max);
}
function sendError(res, err) {
  // a JSON object where a string or number belongs ({"email": {"toString": 1}}) makes String() or a template throw this
  // TypeError: the request is wrong, not the server (400). Any other TypeError is a fault of the server (500).
  if (!err.status && err instanceof TypeError && err.message === NOT_PRIMITIVE) err = Object.assign(new Error("a field has the wrong type"), { status: 400 });
  const status = err.status || 500;
  const body = Object.assign({ error: status >= 500 && !err.expose ? "internal error" : err.message }, err.extra || {});
  send(res, status, body, err.headers || {}); // err.headers: e.g. Retry-After on a cluster node's 503 during a move
}

/**
 * Stream an open file (a fs.promises FileHandle) as the body of an answer whose head is already written, then close it.
 * The head's size and the body come from the same open file, and exactly `size` bytes are sent. A read error (the file
 * cut short or its disk failing) or the client going away ends the connection here: the error stops at this answer and
 * never reaches the process.
 */
function sendFile(res, fh, size) {
  if (!(size > 0)) { fh.close().catch(() => {}); res.end(); return; }
  let s; try { s = fh.createReadStream({ start: 0, end: size - 1, autoClose: true }); } catch (e) { fh.close().catch(() => {}); res.destroy(); return; }
  s.on("error", () => res.destroy());
  res.on("error", () => s.destroy());
  res.on("close", () => { if (!s.destroyed) s.destroy(); });
  s.pipe(res);
}
/** Open a file for reading → its handle and fstat, or null when it is missing or not a regular file (opened non-blocking,
 *  so a FIFO never holds the open). */
async function openFile(full) {
  const { promises: fsp, constants: C } = require("node:fs");
  let fh; try { fh = await fsp.open(full, C.O_RDONLY | (C.O_NONBLOCK || 0)); } catch (e) { return null; }
  try { const st = await fh.stat(); if (st.isFile()) return { fh, st }; } catch (e) { /* closed below */ }
  await fh.close().catch(() => {}); return null;
}

/** Parts one multipart body may hold by default (config.multipartMaxParts, TRELLIS_SYNC_MULTIPART_MAX_PARTS). */
const MULTIPART_MAX_PARTS = 1000;
/** Largest header block of one part; a real one is a Content-Disposition and a Content-Type line. */
const MULTIPART_MAX_HEAD = 16 * 1024;
const HEAD_END = Buffer.from("\r\n\r\n");
/**
 * Minimal multipart/form-data parser (fields + files, in memory; body is already size-limited).
 * One linear pass (Buffer.indexOf from the last position, nothing split up front). More than opts.maxParts parts
 * (default 1000) fail with 413 as soon as the next part is reached: a 50 MB body of a million empty parts once kept the
 * event loop busy for over a second building part objects (pentest 2026-12, POST /v1/capture with a capture-only token).
 * A part whose header block is over 16 kB fails with 400.
 */
function parseMultipart(buf, contentType, opts = {}) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!m) throw new HttpError(400, "multipart boundary missing");
  const maxParts = opts.maxParts > 0 ? opts.maxParts : MULTIPART_MAX_PARTS;
  const boundary = Buffer.from("--" + (m[1] || m[2]).trim());
  const parts = [];
  let pos = buf.indexOf(boundary);
  while (pos !== -1) {
    pos += boundary.length;
    if (buf[pos] === 0x2d && buf[pos + 1] === 0x2d) break; // "--": the closing delimiter
    if (parts.length >= maxParts) throw new HttpError(413, "too many multipart parts", { code: "multipart_parts", limit: maxParts });
    pos += 2; // CRLF
    const headEnd = buf.indexOf(HEAD_END, pos);
    if (headEnd === -1) break;
    if (headEnd - pos > MULTIPART_MAX_HEAD) throw new HttpError(400, "multipart part headers too large");
    const head = buf.toString("utf8", pos, headEnd);
    const next = buf.indexOf(boundary, headEnd + 4);
    if (next === -1) break;
    const data = buf.subarray(headEnd + 4, Math.max(headEnd + 4, next - 2));
    const disp = /content-disposition:[^\r\n]*/i.exec(head);
    const name = disp && /\bname="([^"]*)"/i.exec(disp[0]);
    const filename = disp && /\bfilename="([^"]*)"/i.exec(disp[0]);
    const ctype = /content-type:\s*([^\r\n]+)/i.exec(head);
    parts.push({ name: name ? name[1] : "", filename: filename ? filename[1] : null, contentType: ctype ? ctype[1].trim() : null, data });
    pos = next;
  }
  return parts;
}

/** A Host / X-Forwarded-Host value: a DNS name or bracketed IPv6 address with an optional port, nothing else. */
const HOST_RE = /^(?:\[[0-9a-f:.]{2,45}\]|[a-z0-9_](?:[a-z0-9_-]{0,62})(?:\.[a-z0-9_](?:[a-z0-9_-]{0,62}))*\.?)(?::\d{1,5})?$/i;
const LOOPBACK_NAMES = new Set(["localhost", "::1"]);
/**
 * A Host header's host name → whether this server may name itself by it in links it builds without a public URL
 * (src/app.js publicBase). Accepted: loopback names and addresses, the configured listen host, this machine's own host
 * name (and its .local mDNS name), an address of one of its network interfaces (when listening on every address), and
 * config.allowedHosts (TRELLIS_SYNC_ALLOWED_HOSTS; "*.example.com" covers its subdomains). Anything else is a name the
 * client made up: links built from it (the public status feed, calendar, webhook and published-page addresses) would point
 * somewhere else. Interface addresses are read again at most once a minute.
 */
function createSelfHostCheck(config, { osImpl = require("node:os"), now = Date.now } = {}) {
  const strip = h => String(h || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const allowed = (config.allowedHosts || []).map(strip).filter(Boolean);
  const listen = strip(config.host);
  const wildcard = !listen || listen === "0.0.0.0" || listen === "::";
  let local = null, readAt = 0;
  const localNames = () => {
    if (!local || now() - readAt > 60000) {
      local = new Set(); readAt = now();
      try {
        const name = strip(osImpl.hostname());
        if (name) { local.add(name); local.add(name.split(".")[0] + ".local"); }
        if (wildcard) for (const list of Object.values(osImpl.networkInterfaces() || {})) for (const a of list || []) if (a && a.address) local.add(strip(a.address).replace(/%(?<!%.*?%).*$/, ""));
      } catch (e) { /* nothing readable: loopback, the listen host and the allow-list still count */ }
    }
    return local;
  };
  return hostname => {
    const h = strip(hostname);
    if (!h) return false;
    if (LOOPBACK_NAMES.has(h) || /^127(?:\.\d{1,3}){3}$/.test(h)) return true;
    if (!wildcard && h === listen) return true;
    if (allowed.some(a => a === h || (a.startsWith("*.") && h.length > a.length - 1 && h.endsWith(a.slice(1))))) return true;
    return localNames().has(h);
  };
}
/** "host[:port]" → its host name ("[v6]" kept bracketed), or null when it is not a well-formed Host value. */
function hostnameOf(hostHeader) {
  const v = String(hostHeader || "").trim();
  if (!HOST_RE.test(v)) return null;
  return v.startsWith("[") ? v.slice(0, v.indexOf("]") + 1) : v.replace(/:\d+$/, "");
}

function parseQuery(url) {
  const q = {};
  for (const [k, v] of url.searchParams) q[k] = v;
  return q;
}
/** A list route's window from ?limit= (1 to 1000, 200 when absent or unreadable) and ?offset= (0 and up). */
function pageWindow(q) {
  return { limit: Math.min(1000, Math.max(1, parseInt(q.limit, 10) || 200)), offset: Math.max(0, parseInt(q.offset, 10) || 0) };
}
const truthy = v => v === "1" || v === "true" || v === "yes";

/** The value of the request's cookie `name` (exact name; the first one), or "". The header is read up to 8192 bytes.
 *  Callers check the value's shape. */
function cookieValue(req, name) {
  for (const part of String(req.headers.cookie || "").slice(0, 8192).split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return "";
}
/**
 * s without the run of ch (one character) at its end, in linear time. A regex such as /\/+$/ or /=+$/ takes quadratic time on
 * a long run that something else follows, so text a client or a remote server sends is trimmed with this.
 */
function dropTrailing(s, ch) { let i = s.length; while (i > 0 && s[i - 1] === ch) i--; return i === s.length ? s : s.slice(0, i); }
/** s without its trailing "/" (an address or a path), in linear time. */
const dropTrailingSlash = s => dropTrailing(s, "/");

module.exports = { dropTrailing, dropTrailingSlash, cookieValue, htmlEsc, readBody, readJson, send, sendError, reasonFor, sendFile, openFile, parseMultipart, MULTIPART_MAX_PARTS, createSelfHostCheck, hostnameOf, parseQuery, pageWindow, truthy, HttpError };
