"use strict";
const { HttpError } = require("./trellis");
const { safeJsonParse } = require("./security"); // no __proto__ / constructor / prototype keys (wave 11)

/** Read the whole request body, failing with 413 {error, limitBytes} past `limit`. */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > limit) {
      req.resume();
      return reject(new HttpError(413, "request body too large", { limitBytes: limit }));
    }
    const chunks = [];
    let size = 0, failed = false;
    req.on("data", c => {
      if (failed) return;
      size += c.length;
      if (size > limit) { failed = true; req.resume(); reject(new HttpError(413, "request body too large", { limitBytes: limit })); return; }
      chunks.push(c);
    });
    req.on("end", () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on("error", e => { if (!failed) { failed = true; reject(e); } });
  });
}

async function readJson(req, limit) {
  const buf = await readBody(req, limit);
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
  const h = Object.assign({}, isBuf || payload === "" ? {} : { "Content-Type": "application/json; charset=utf-8" }, headers);
  res.writeHead(status, h);
  res.end(res.req && res.req.method === "HEAD" ? undefined : payload);
}

function sendError(res, err) {
  const status = err.status || 500;
  const body = Object.assign({ error: status >= 500 && !err.expose ? "internal error" : err.message }, err.extra || {});
  send(res, status, body, err.headers || {}); // err.headers: e.g. Retry-After on a cluster node's 503 during a move
}

/** Minimal multipart/form-data parser (fields + files, in memory; body is already size-limited). */
function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!m) throw new HttpError(400, "multipart boundary missing");
  const boundary = Buffer.from("--" + (m[1] || m[2]).trim());
  const parts = [];
  let pos = buf.indexOf(boundary);
  while (pos !== -1) {
    pos += boundary.length;
    if (buf.slice(pos, pos + 2).toString() === "--") break;
    pos += 2; // CRLF
    const headEnd = buf.indexOf("\r\n\r\n", pos);
    if (headEnd === -1) break;
    const head = buf.slice(pos, headEnd).toString("utf8");
    const next = buf.indexOf(boundary, headEnd + 4);
    if (next === -1) break;
    const data = buf.slice(headEnd + 4, next - 2);
    const disp = /content-disposition:[^\r\n]*/i.exec(head);
    const name = disp && /\bname="([^"]*)"/i.exec(disp[0]);
    const filename = disp && /\bfilename="([^"]*)"/i.exec(disp[0]);
    const ctype = /content-type:\s*([^\r\n]+)/i.exec(head);
    parts.push({ name: name ? name[1] : "", filename: filename ? filename[1] : null, contentType: ctype ? ctype[1].trim() : null, data });
    pos = next;
  }
  return parts;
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

module.exports = { readBody, readJson, send, sendError, parseMultipart, parseQuery, pageWindow, truthy, HttpError };
