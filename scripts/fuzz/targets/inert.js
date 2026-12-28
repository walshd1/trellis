/* Fuzz target "inert": the server's inert-image rewriting and the inbound-mail readers (server/src/email-in.js: inertImages,
 * mergeInert, parseRaw, readInbound, emailToTask; integrations.js, imap-watch.js and push-hooks.js use the same inertImages).
 * Text from another system (an email, an integration's notes) must not make the app load anything from a sender's server
 * when the task is opened (NET-02): no Markdown image, no media tag, no block-editor embed line.
 * Inputs {mode: "text" | "merge" | "mail", s, edit?, ct?}; generated: structured Markdown / HTML pieces (images, reference
 * images, media tags in odd spellings, embed lines whose address holds quotes, brackets or 2 000+ characters, quotes, lists,
 * fences, CR / CRLF / U+2028 line breaks) joined at random, then mutated by the text mutator; mail inputs wrap them in a
 * raw MIME message (multipart, HTML parts, quoted-printable, base64, encoded words) or a JSON / form webhook body.
 * Properties: inertImages(s), rendered with marked (the app's renderer), has no <img> / <image> / <video> / <audio> /
 * <source> / <picture> / <object> / <embed> / <iframe> / <link> tag; no line of it is a block-editor embed or image line
 * (the app's own EMBED_RE / IMGLINE_RE, read from js/notes/editor-core.js at load); so is a second pass; it stays linear (a time bound per kB);
 * mergeInert(s, inertImages(s)) gives s back; the mail path only refuses with an HttpError (400 / 415) and its notes hold
 * the same properties.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { marked } = require("marked");
const EI = require("../../../server/src/email-in.js");
const { HttpError } = require("../../../server/src/http-util.js");
const { assert } = require("../lib/check.js");

// the app's block-editor line shapes, read out of js/notes/editor-core.js (`const EMBED_RE = /…/;`) so this check follows the
// editor: a line matching either one draws a remote load. A name that is missing or no longer a regex literal stops the target.
const EDITOR_CORE = path.join(__dirname, "..", "..", "..", "app", "js", "notes", "editor-core.js");
/** The regular expression literal assigned to `const <name>` in a source text (exactly one such line) → RegExp; throws otherwise. */
function regexLiteral(src, name, file = EDITOR_CORE) {
  const re = new RegExp(String.raw`^\s*const ${name} = \/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+)\/([dgimsuvy]*);`, "gm");
  const found = [...src.matchAll(re)];
  if (found.length !== 1) throw new Error(`fuzz target inert: expected one regex literal \`const ${name} = /…/\` in ${path.relative(process.cwd(), file)}, found ${found.length}; update scripts/fuzz/targets/inert.js`);
  return new RegExp(found[0][1], found[0][2]);
}
const EDITOR_SRC = fs.readFileSync(EDITOR_CORE, "utf8");
const EMBED_RE = regexLiteral(EDITOR_SRC, "EMBED_RE");
const IMGLINE_RE = regexLiteral(EDITOR_SRC, "IMGLINE_RE");
const MEDIA = /<(img|image|video|audio|source|picture|object|embed|iframe|link)\b/i;

const URLS = ["https://t.example/p.gif", "http://t.example/a\"b", "https://t.example/a]b", "https://t.example/" + "a".repeat(2100), "//t.example/x", "https://t.example/(x)", "https://t.example/é", "<https://t.example/x>", "attachment:abc"];
const KINDS = ["pdf", "card", "video", "audio", "file", "PDF", "x"];
const SP = [" ", "\t", "  ", " ", "　", " \t"];
const NL = ["\n", "\r\n", "\r", "\n\n", " "];
const TAG = ["img", "IMG", "iMg", "image", "video", "audio", "source", "picture", "object", "embed", "iframe", "link"];

/** One structured piece of hostile Markdown / HTML. */
function piece(rng) {
  const u = rng.pick(URLS), sp = rng.pick(SP);
  switch (rng.int(12)) {
    case 0: return `![${rng.pick(["", "alt", "a]b", "![x](y)"])}](${u}${rng.chance(0.4) ? ` "${rng.pick(KINDS)}"` : ""})`;
    case 1: return `![a][r]${rng.pick(NL)}${rng.pick(NL)}[r]: ${u}`;
    case 2: return `<${rng.pick(TAG)}${rng.pick([" ", "/", "\t", "\n", ">"])}src=${u}>`;
    case 3: return `</${rng.pick(TAG)}><${rng.pick(TAG)} src="${u}">`;
    case 4: case 5: return `${rng.chance(0.3) ? sp : ""}[${rng.pick(["n", "", "<img", "![i](h)", "a b"])}](${u}${sp}"${rng.pick(KINDS)}")${rng.chance(0.3) ? sp : ""}`;
    case 6: return `> ${rng.chance(0.5) ? "!" : ""}[x](${u} "pdf")`;
    case 7: return `- ![x](${u})`;
    case 8: return "```" + rng.pick(NL) + `![x](${u})` + rng.pick(NL) + "```";
    case 9: return `:::gallery${rng.pick(NL)}![x](${u})${rng.pick(NL)}:::`;
    case 10: return rng.pick(["](".repeat(rng.pick([10, 3000])), "[a](".repeat(rng.pick([10, 3000])), "<".repeat(5000), "![".repeat(2000), "x ".repeat(100)]);
    default: return rng.pick(["plain text", "From: a <b@c.example>", "&lt;img", "!\\[", "\\![x](y)", "<b>bold</b>", "<p>"]);
  }
}
/** A text of several pieces, joined by line breaks or spaces, sometimes mutated. */
function text(rng, M, corpus) {
  const n = rng.range(1, 6), parts = [];
  for (let i = 0; i < n; i++) parts.push(piece(rng));
  let s = parts.map((p, i) => (i ? rng.pick(NL.concat([" ", ""])) : "") + p).join("");
  if (rng.chance(0.4)) s = M.mutateText(rng, s, corpus);
  return s;
}
const qp = s => Buffer.from(s, "utf8").toString("latin1").replace(/[=\x80-\xff]/g, c => "=" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
/** A webhook body around a text: raw MIME (plain / HTML / multipart, 8bit / quoted-printable / base64), JSON or a form. */
function mail(rng, s) {
  const subj = rng.pick(["Hi", "=?utf-8?B?" + Buffer.from(s.slice(0, 60)).toString("base64") + "?=", "Re: " + s.slice(0, 40).replace(/[\r\n]/g, " ")]);
  const enc = rng.pick(["8bit", "quoted-printable", "base64"]);
  const body = enc === "base64" ? Buffer.from(s).toString("base64").replace(/.{76}/g, "$&\r\n") : enc === "quoted-printable" ? qp(s) : s;
  const html = rng.chance(0.4);
  const part = `Content-Type: text/${html ? "html" : "plain"}; charset=${rng.pick(["utf-8", "\"utf-8\"", "iso-8859-1", "x-unknown", "utf-16"])}\r\nContent-Transfer-Encoding: ${enc}\r\n\r\n${html ? `<div>${body}</div>` : body}`;
  const raw = rng.chance(0.5) ? `Subject: ${subj}\r\nFrom: A <a@b.example>\r\nMessage-ID: <${rng.int(1e6)}@x>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary="b1"\r\n\r\n--b1\r\n${part}\r\n--b1--\r\n` : `Subject: ${subj}\r\nFrom: A <a@b.example>\r\n${part}`;
  switch (rng.int(4)) {
    case 0: return { ct: "message/rfc822", body: raw };
    case 1: return { ct: "application/json", body: JSON.stringify(rng.chance(0.5) ? { subject: subj, text: s, from: s.slice(0, 30) } : { raw }) };
    case 2: return { ct: "application/x-www-form-urlencoded", body: new URLSearchParams({ subject: subj, "body-plain": s, from: "a@b.example" }).toString() };
    default: return { ct: rng.pick(["", "text/plain", "image/png"]), body: raw };
  }
}

/** The inert properties of one output text (time limit in ms for producing it from len characters). */
function checkInert(out, where) {
  assert(typeof out === "string", `${where}: not a string`);
  const lines = out.split(/\r\n?|\n/);
  for (const l of lines) {
    assert(!EMBED_RE.test(l), `${where}: a block-editor embed line survived\n${JSON.stringify(l.slice(0, 120))}`);
    assert(!IMGLINE_RE.test(l), `${where}: a block-editor image line survived\n${JSON.stringify(l.slice(0, 120))}`);
  }
  if (out.length <= 60000) {
    const html = marked.parse(out, { gfm: true, breaks: true, async: false });
    const m = MEDIA.exec(html);
    assert(!m, `${where}: rendered, it has a <${m && m[1].toLowerCase()}> tag\n${JSON.stringify(html.slice(Math.max(0, (m && m.index) - 40), (m && m.index) + 80))}`);
  }
}
/** inertImages within a linear time bound. */
function timedInert(s, where) {
  const t0 = process.hrtime.bigint(), out = EI.inertImages(s), ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert(ms < 400 + s.length / 500, `${where}: inertImages took ${Math.round(ms)} ms for ${s.length} characters (not linear)`);
  return out;
}

module.exports = {
  lineShapes: { EMBED_RE, IMGLINE_RE, regexLiteral }, // app/test/fuzz.test.js
  ci: 400,
  corpus: () => ["![x](https://t.example/p.gif)", "<img src=https://t.example/p.gif>", "[f](https://t.example/f.pdf \"pdf\")", "[c](https://t.example/ \"card\")"],
  generate(rng, corpus, M, iter) {
    if (iter < corpus.length) return { mode: "text", s: corpus[iter] };
    const s = text(rng, M, corpus), r = rng.int(10);
    if (r < 5) return { mode: "text", s };
    if (r < 7) return { mode: "merge", s, edit: rng.int(4) };
    return Object.assign({ mode: "mail" }, mail(rng, s));
  },
  /** Only an HttpError of the mail endpoint is an expected refusal. */
  allowed: e => e instanceof HttpError && (e.status === 400 || e.status === 415),
  run(x) {
    if (x.mode === "mail") {
      const m = EI.readInbound(x.ct, Buffer.from(String(x.body), "utf8"));
      for (const k of ["subject", "text", "from", "messageId"]) assert(typeof m[k] === "string", `readInbound gives a string ${k}`);
      const t = EI.emailToTask(m);
      assert(typeof t.title === "string" && t.title.length <= 500, "the title is a string of at most 500 characters");
      return checkInert(t.notes, "emailToTask notes");
    }
    const s = String(x.s), out = timedInert(s, "inertImages");
    checkInert(out, "inertImages");
    checkInert(EI.inertImages(out), "inertImages twice"); // not idempotent in general (a removed title can uncover another embed shape), but every pass is inert
    if (x.mode === "merge") {
      assert(EI.mergeInert(s, out) === s, "mergeInert(raw, inertImages(raw)) gives raw back");
      // a plain-text edit (no markup of its own) round-trips: inertImages(mergeInert(raw, edited)) === edited
      const edited = [out + " done", "note: " + out, out.replace(/plain/g, "PLAIN"), out.slice(0, out.length >> 1)][x.edit | 0];
      checkInert(EI.inertImages(EI.mergeInert(s, edited)), "inertImages(mergeInert)");
    }
  },
};
