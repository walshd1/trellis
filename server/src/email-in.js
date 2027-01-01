"use strict";
/**
 * Inbound email → Inbox task.
 *
 * POST /v1/email-in/<secret> accepts the webhook body of common inbound-mail services and a generic shape:
 *   - Generic / Cloudflare Email Workers: JSON {subject, text, from, messageId?} or {raw: "<RFC 822 message>"}
 *   - Mailgun Routes ("forward" action): form fields subject, stripped-text | body-plain, from | sender, Message-Id
 *   - Postmark inbound: JSON Subject, StrippedTextReply | TextBody, From | FromFull.Email, MessageID
 *   - SendGrid Inbound Parse: form fields subject, text, from (and headers)
 * Mapping: subject → title (Fwd:/Re: prefixes removed), text body → notes, sender → "From: …" line at the top of
 * the notes. An empty subject uses the first body line. The Message-ID makes retries idempotent.
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security"); // safe JSON (app/lib/sync-merge.js safeJSON)
const { parseMultipart, MULTIPART_MAX_PARTS, HttpError } = require("./http-util");

const first = (...vals) => { for (const v of vals) if (typeof v === "string" && v.trim()) return v; return ""; };

/** Bytes → text by their declared charset (TextDecoder: iso-2022-jp, shift_jis, euc-jp, gb18030, big5, euc-kr, windows-125x,
 * iso-8859-x, koi8-r …). None, US-ASCII or a charset Node does not know: UTF-8 when the bytes are valid UTF-8, else
 * windows-1252. */
function decodeText(buf, charset) {
  const cs = String(charset || "").trim().replace(/^["']|["']$/g, "").toLowerCase();
  if (cs && !/^(us-)?ascii$/.test(cs)) { try { return new TextDecoder(cs).decode(buf); } catch { /* unknown label: fall back */ } }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); }
}
/** A header or body held as a byte string (one char per byte, "latin1") → its bytes. */
const bytesOf = s => Buffer.from(String(s || ""), "latin1");
const qpBytes = (s, header) => bytesOf((header ? s.replace(/_/g, " ") : s.replace(/=\r?\n/g, "")).replace(/=([0-9A-Fa-f]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))));
const WORD = /=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g;
/** Decode a header (a byte string): RFC 2047 encoded words ("=?charset?B|Q?…?=") by their charset — adjacent words are joined
 * (the whitespace between them dropped, also across folded lines) and words of one charset decoded together, so a character
 * split over two words survives — and the bytes between them as UTF-8 or windows-1252. */
function decodeWords(s) {
  s = String(s || "");
  const out = []; let last = 0, run = null;
  const flush = () => { if (run) { out.push(decodeText(Buffer.concat(run.bufs), run.cs.replace(/\*(?<!\*.*?\*).*$/, ""))); run = null; } };
  for (const m of s.matchAll(WORD)) {
    const gap = s.slice(last, m.index);
    if (!(run && /^\s*$/.test(gap))) { flush(); if (gap) out.push(decodeText(bytesOf(gap), "")); }
    let buf; try { buf = /b/i.test(m[2]) ? Buffer.from(m[3], "base64") : qpBytes(m[3], true); } catch { buf = bytesOf(m[0]); }
    const cs = m[1].toLowerCase();
    if (run && run.cs !== cs) flush();
    if (!run) run = { cs, bufs: [] };
    run.bufs.push(buf); last = m.index + m[0].length;
  }
  flush(); if (last < s.length) out.push(decodeText(bytesOf(s.slice(last)), ""));
  return out.join("");
}
/** A MIME part body (a byte string) → text: quoted-printable / base64 undone, then decoded by the part's charset. */
function decodeBody(body, encoding, charset) {
  const enc = String(encoding || "").trim().toLowerCase();
  const buf = enc === "base64" ? Buffer.from(body.replace(/\s+/g, ""), "base64") : enc === "quoted-printable" ? qpBytes(body) : bytesOf(body);
  return decodeText(buf, charset);
}
function splitHeaders(raw) {
  const i = raw.search(/\r?\n\r?\n/);
  const head = i < 0 ? raw : raw.slice(0, i), body = i < 0 ? "" : raw.slice(i).replace(/^\r?\n\r?\n/, "");
  const headers = {};
  head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach(l => { const m = /^([^:\s]+):(.*)$/.exec(l); if (m) { const k = m[1].toLowerCase(); if (!(k in headers)) headers[k] = m[2].replace(/^\s+/, ""); } });
  return { headers, body };
}
/**
 * The parts of a multipart body (a byte string) between "--boundary" delimiters, found in one linear pass (indexOf from the
 * last position; nothing is split up front, and the scan stops once the caller has what it needs). budget.left counts the
 * parts of the whole message, nested ones included: past it a strict read fails with 413 and a lenient one stops reading
 * parts (IMAP capture: one odd message must not stop the folder). The body was once split into all its parts first, so a
 * message of a million empty parts built a million strings before the first was read.
 */
function* mimeParts(b, boundary, budget) {
  const delim = "--" + boundary;
  let pos = b.indexOf(delim);
  while (pos !== -1) {
    const start = pos + delim.length;
    if (b.startsWith("--", start)) return; // the closing delimiter
    if (budget.left <= 0) {
      if (budget.strict) throw new HttpError(413, "too many MIME parts", { code: "multipart_parts", limit: budget.max });
      return;
    }
    budget.left--;
    const next = b.indexOf(delim, start);
    yield b.slice(start, next === -1 ? b.length : next);
    pos = next;
  }
}
const ENTITY = { nbsp: " ", lt: "<", gt: ">", amp: "&" };
/** The text of an HTML mail part. A tag runs from "<" and a name to the next ">", as in a browser, together with any "<"
 *  right before it, so what is left of the source never joins up into another tag; one that is never closed keeps its
 *  text without the "<". Any other "<" ("a < b") is text. Entities are decoded after that, once ("&amp;lt;" is the text
 *  "&lt;"). Every "<" run is consumed where it is met, so the time is linear. */
const htmlText = html => html
  .replace(/<+(?:[a-z/!?][^>]*(>|$))?/gi, (m, end) => (end === undefined ? m : !end ? m.replace(/</g, "") : /^<+(?:br|\/p|\/div)\b/i.test(m) ? "\n" : ""))
  .replace(/&(nbsp|lt|gt|amp);/g, (m, name) => ENTITY[name]);

/** Minimal RFC 822 reader: headers plus the first text/plain part (falls back to stripped text/html). opts.maxParts: parts
 * read over the whole message (default MULTIPART_MAX_PARTS); opts.strict: 413 past it (the webhook), else the rest is skipped. */
function parseRaw(raw, opts = {}) {
  // a Buffer keeps the message's own bytes (8-bit bodies in any charset); a string is taken as already decoded UTF-8 text
  const { headers, body } = splitHeaders(Buffer.isBuffer(raw) ? raw.toString("latin1") : Buffer.from(String(raw || ""), "utf8").toString("latin1"));
  const max = opts.maxParts > 0 ? opts.maxParts : MULTIPART_MAX_PARTS;
  const budget = { left: max, max, strict: !!opts.strict };
  const textOf = (hdrs, b, depth) => {
    const ct = hdrs["content-type"] || "text/plain";
    const bm = /boundary="?([^";]+)"?/i.exec(ct);
    if (/^multipart\//i.test(ct) && bm && depth < 4) {
      let html = "";
      for (const p of mimeParts(b, bm[1], budget)) {
        const sub = splitHeaders(p.replace(/^\r?\n/, ""));
        const t = textOf(sub.headers, sub.body, depth + 1);
        if (t && t.kind === "text") return t;
        if (t && t.kind === "html" && !html) html = t.value;
      }
      return html ? { kind: "html", value: html } : null;
    }
    const cs = (/charset="?([^";]+)"?/i.exec(ct) || [])[1];
    const v = decodeBody(b, hdrs["content-transfer-encoding"], cs);
    if (/^text\/html/i.test(ct)) return { kind: "html", value: v };
    if (/^text\//i.test(ct)) return { kind: "text", value: v };
    return null;
  };
  const t = textOf(headers, body, 0);
  const text = !t ? "" : t.kind === "text" ? t.value : htmlText(t.value);
  return { subject: decodeWords(headers.subject || ""), from: decodeWords(headers.from || ""), text, messageId: decodeText(bytesOf(headers["message-id"] || ""), "") };
}

/** Normalise any supported webhook body to {subject, text, from, messageId}. opts.maxParts: multipart / MIME parts accepted (413 past it). */
function readInbound(contentType, buf, opts = {}) {
  const maxParts = opts.maxParts > 0 ? opts.maxParts : MULTIPART_MAX_PARTS; // 413 past it (config.multipartMaxParts)
  const ct = String(contentType || "").toLowerCase();
  let f = {};
  if (ct.startsWith("application/json") || (!ct && /^\s*\{/.test(buf.toString("utf8", 0, 64)))) {
    try { f = buf.length ? safeJsonParse(buf.toString("utf8"), { maxDepth: 32 }) : {}; } catch { throw new HttpError(400, "invalid JSON body"); }
    if (!f || typeof f !== "object" || Array.isArray(f)) f = {};
  } else if (ct.startsWith("application/x-www-form-urlencoded")) {
    for (const [k, v] of new URLSearchParams(buf.toString("utf8"))) f[k] = v;
  } else if (ct.startsWith("multipart/form-data")) {
    for (const p of parseMultipart(buf, contentType, { maxParts })) if (p.filename === null) f[p.name] = p.data.toString("utf8");
  } else if (ct.startsWith("message/rfc822") || ct.startsWith("text/plain") || !ct) {
    f = { raw: buf };
  } else throw new HttpError(415, "send application/json, application/x-www-form-urlencoded, multipart/form-data or message/rfc822");

  const raw = (Buffer.isBuffer(f.raw) && f.raw.length) || (typeof f.raw === "string" && f.raw.trim()) ? parseRaw(f.raw, { maxParts, strict: true }) : null;
  const fromFull = f.FromFull && typeof f.FromFull === "object" ? (f.FromFull.Name ? `${f.FromFull.Name} <${f.FromFull.Email}>` : f.FromFull.Email) : "";
  let headerMsgId = "";
  if (typeof f["message-headers"] === "string") { try { const h = safeJsonParse(f["message-headers"], { maxDepth: 4 }); const e = (h || []).find(x => Array.isArray(x) && /^message-id$/i.test(x[0])); if (e) headerMsgId = e[1]; } catch { /* ignore */ } }
  return {
    subject: first(f.subject, f.Subject, raw && raw.subject),
    text: first(f["stripped-text"], f.StrippedTextReply, f.text, f.TextBody, f["body-plain"], f.body, f.plain, raw && raw.text),
    from: first(f.from, f.From, fromFull, f.sender, f.envelope && typeof f.envelope === "object" ? f.envelope.from : "", raw && raw.from),
    messageId: first(f.messageId, f.MessageID, f["Message-Id"], f["message-id"], headerMsgId, raw && raw.messageId),
  };
}

/* NET-02: what makes text inert. The app renders notes as Markdown with HTML, and loads note images as soon as a task is opened,
 * so a sender's ![…](https://…) or <img src=…> would be a read receipt (tracking pixel) with the reader's IP address:
 *   "![" becomes "\!\[" (both escaped: marked unescapes "\[" inside a link label, so "[a [!\[i](h)](u)" drew an image; a
 *   run of backslashes before it keeps its meaning: an even run gets both escapes, an odd one already escapes the "!" and gets the "[" escaped; the lookbehind starts a
 *   match only at the first backslash of a run, so a long run stays linear),
 *   "<img" / "<image" / "<iframe" … become "&lt;img" … (rendered, they read as written), and
 *   block-editor embeds, [name](url "pdf" | "card" | "video" | "audio" | "file"), which draw an <object>, a player or fetch a
 *   link preview when the task is opened, lose their link title so each stays a plain link (any title: kinds added later are
 *   covered too). The address part stops at "]" and is bounded: a body of "](" repeated, or one long word, stays linear.
 *   An embed is a whole line (the app's EMBED_RE, js/notes/editor-core.js: `^\s*[name](\S+ "kind")\s*$`) whose address is
 *   any run of non-space characters, so any line that starts like a link and ends in a quoted title loses that title too,
 *   whatever comes between: an address holding '"' or "]" or more than 2 048 characters, or a title removed earlier on the
 *   line that joined two links into one embed shape, once kept the embed (found by scripts/fuzz/targets/inert.js). Titles
 *   never span a line break (removing one would join two lines). The line rule starts only at a line start, and each try of
 *   its title stops at the next quote, so it stays linear as well. */
const TAGS_RE = /(?<!\\)\\*!\[|<(?=\/?(?:img|image|video|audio|source|picture|object|embed|iframe|link)\b)/gi; // "![" and the media-tag openers
const LINE_EMBED = /^([^\S\n\r]*\[[^\]\n\r]*\]\((?:[^\n\r]*?\S)?)[^\S\n\r]+"[^"\n\r]*"\)(?=[^\S\n\r]*$)/;
const INERT_RE = new RegExp(TAGS_RE.source + "|" + LINE_EMBED.source + /|(\]\([^\s\]"]{1,2048}?)[^\S\n\r]+"[^"\n\r]{0,512}"\)/.source, "gim"); // eslint-disable-line regexp/no-super-linear-move -- every part has a length limit or stays on its line
/** The inert spelling of one TAGS_RE match: "&lt;" for a tag opener; for "![" its run of backslashes, then "\\!\\[" when the run is even
 * (the "!" is not escaped yet) or "!\\[" when it is odd (its last backslash already escapes the "!"). */
const inertTag = m => (m[0] === "<" ? "&lt;" : m.slice(0, -2) + ((m.length - 2) % 2 ? "!\\[" : "\\!\\["));
/** A link's kept part (inside an embed whose title goes) with its own "![" and tag openers made inert as well. */
const inertBits = s => s.replace(TAGS_RE, inertTag);
/** Text split at every place inertImages changes: plain strings, and [original, inert] pairs for each changed place, in
 * order. inertImages joins the inert sides; mergeInert uses the pairs to put the originals back after an edit. */
function inertPieces(text) {
  const s = String(text || ""), out = []; let last = 0;
  s.replace(INERT_RE, (m, line, inline, off) => { out.push(s.slice(last, off), [m, line === undefined && inline === undefined ? inertTag(m) : inertBits(line === undefined ? inline : line) + ")"]); last = off + m.length; return m; });
  out.push(s.slice(last));
  return out;
}
/** Text from another system → notes whose remote images and embeds stay text (NET-02, above); the same result as replacing
 * "![", the tag openers and then the embed titles one after the other, in one linear pass. */
const inertImages = s => inertPieces(s).map(p => (typeof p === "string" ? p : p[1])).join("");
/** A two-way source's note edited in Trellis → the text to write back: the edited text (as stored, inert) with each inert
 * place of the remote's raw text that the edit kept turned back into its original markup, in order, so writing it back
 * does not rewrite the remote's images or embed titles where the person did not touch them. Unless the edit adds image
 * markup of its own, inertImages(result) is the edited text again, so the next sync sees no change. Places the edit
 * removed stay removed. */
function mergeInert(raw, edited) {
  let out = "", rest = String(edited || "");
  for (const p of inertPieces(raw)) {
    // unedited stretches are consumed where they stand, so a place is matched at its own position when the edit was elsewhere
    if (typeof p === "string") { if (rest.startsWith(p)) { out += p; rest = rest.slice(p.length); } continue; }
    // notes stored before the spelling changed hold "![" as "!\\[": that place is found too (the nearest of the two wins)
    let i = rest.startsWith(p[1]) ? 0 : rest.indexOf(p[1]), len = p[1].length;
    const old = p[0] === "![" ? rest.indexOf("!\\[") : -1;
    if (old >= 0 && (i < 0 || old < i)) { i = old; len = 3; }
    if (i < 0) continue;
    out += rest.slice(0, i) + p[0]; rest = rest.slice(i + len);
  }
  return out + rest;
}

/** Mail text with line breaks made "\n" and control characters other than tab and line breaks dropped (the input
 *  gate's rule, src/inbound.js CTRL_TEXT): mail text is taken as it comes, but nothing a JSON write would refuse reaches
 *  the library (CalDAV XML, exports). Used by emailToTask and by src/imap-watch.js mailToTask. */
const cleanMailText = s => String(s || "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

/** Task fields for an inbound email. */
function emailToTask(mail) {
  const clean = cleanMailText;
  let subject = clean(mail.subject).replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) subject = subject.replace(/^(?:fwd?|fw|re|aw|wg|tr)\s*:\s*/i, "");
  const body = clean(mail.text).replace(/\n{3,}/g, "\n\n").trim();
  const title = (subject || body.split("\n").find(l => l.trim()) || "").trim().slice(0, 500);
  if (!title) throw new HttpError(400, "the email has no subject or text");
  const from = clean(mail.from).replace(/\s+/g, " ").trim().slice(0, 300);
  const notes = inertImages([from ? `From: ${from}` : "", body.slice(0, 20000)].filter(Boolean).join("\n\n")).slice(0, 20000); // cut before the regexes: a 10 MB body is never scanned
  const captureId = mail.messageId ? crypto.createHash("sha256").update(String(mail.messageId).trim()).digest("hex").slice(0, 32) : null;
  return { title, notes, captureId };
}

module.exports = { readInbound, emailToTask, cleanMailText, parseRaw, decodeWords, decodeText, decodeBody, inertImages, mergeInert };
