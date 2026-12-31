/* Fuzz target "replica": the standby's parsers of what a primary sends (server/src/replica-pull.js, package n-ha):
 * parseChanges (GET /v1/replica/changes), parseManifestHeader and parseManifestEntry (the NDJSON lines of GET
 * /v1/replica/manifest) and readNdjson (the line splitter over the streamed bytes).
 * Inputs {kind: "changes" | "head" | "entry" | "ndjson", value, chunk}; corpus: well-formed answers, traversal and excluded
 * paths (.., absolute, backslash, NUL, _server.lock, *.tmp, _before-*, models/), unsorted or out-of-range seqs, bad
 * hashes, and manifests split at odd byte offsets.
 * Properties: a parser either returns or throws an Error with code "bad_answer" (never a TypeError or another value); an
 * accepted change or manifest line has a path that passes the strict path check (relative, no "." / ".." segment, no
 * backslash or NUL, not excluded), a 64-hex sha256 and a safe-integer size; change seqs rise strictly and never pass the
 * header seq; readNdjson gives exactly the non-blank lines (no newline inside) or throws bad_answer (a line too long) or
 * the decoder's TypeError for bytes that are not UTF-8.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const RP = require("../../../server/src/replica-pull.js");
const HAF = require("../../../server/src/ha-feed.js");
const { assert } = require("../lib/check.js");

const SHA = "a".repeat(64), INST = "Ab3_x-9";
const PATHS = ["data.json", "0f/data.json", "blobs/ab/cd", "../etc/passwd", "/etc/passwd", "a/../b", "a//b", "./a", "a\\b", "a\u0000b", "_server.lock",
  "_replica.json", "_epoch.json", "_admin-local.json", "x/y.tmp", "_before-standby-1/data.json", "models/m.bin", ".hidden", "a/" + "b/".repeat(20) + "c", "é/ü", ""];
/** Well-formed and hostile answers. */
function corpus() {
  const out = [];
  const ch = (seq, path, extra) => Object.assign({ seq, path, sha256: SHA, size: 3 }, extra || {});
  out.push({ kind: "changes", value: { epoch: 0, instance: INST, seq: 3, changes: [ch(1, "data.json"), ch(2, "a/b.json", { deleted: true }), ch(3, "blobs", { dir: true })], more: false } });
  out.push({ kind: "changes", value: { epoch: 2, instance: INST, seq: 9, resync: true } });
  out.push({ kind: "changes", value: { epoch: 1, instance: INST, seq: 2, changes: [ch(2, "x"), ch(1, "y")] } });
  out.push({ kind: "changes", value: { epoch: 1, instance: INST, seq: 1, changes: [ch(5, "x")] } });
  out.push({ kind: "changes", value: { epoch: -1, instance: "bad instance!", seq: 1.5, changes: [] } });
  for (const p of PATHS) out.push({ kind: "changes", value: { epoch: 0, instance: INST, seq: 1, changes: [ch(1, p)] } });
  out.push({ kind: "head", value: { epoch: 4, instance: INST, seq: 100 } }, { kind: "head", value: { epoch: "4", instance: INST, seq: 1 } });
  for (const p of PATHS) out.push({ kind: "entry", value: { path: p, sha256: SHA, size: 10 } });
  out.push({ kind: "entry", value: { end: true, count: 12 } }, { kind: "entry", value: { path: "a", sha256: SHA.toUpperCase(), size: 1 } }, { kind: "entry", value: { path: "a", sha256: SHA, size: 2 ** 53 } });
  const man = [JSON.stringify({ epoch: 0, instance: INST, seq: 2 }), JSON.stringify({ path: "data.json", sha256: SHA, size: 2 }), "", "  ", JSON.stringify({ end: true, count: 1 })].join("\n");
  for (const chunk of [1, 3, 7, 64, 100000]) out.push({ kind: "ndjson", value: man, chunk });
  out.push({ kind: "ndjson", value: "x".repeat(9000) + "\n", chunk: 512 }, { kind: "ndjson", value: "€\n€€\r\n\n", chunk: 1 });
  return out;
}
/** An accepted path passes the strict check (and is the same string). */
const okPath = p => { assert(typeof p === "string" && HAF.safeRel(p) === p, "an accepted path passes safeRel: " + JSON.stringify(p)); const s = p.split("/"); assert(!s.includes("..") && !s.includes(".") && !p.startsWith("/"), "no traversal: " + p); };
const okFile = e => { okPath(e.path); assert(/^[a-f0-9]{64}$/.test(e.sha256), "sha256 is 64 hex"); assert(Number.isSafeInteger(e.size) && e.size >= 0, "size is a count"); };
const okHead = h => { assert(Number.isSafeInteger(h.epoch) && h.epoch >= 0 && Number.isSafeInteger(h.seq) && h.seq >= 0 && /^[A-Za-z0-9_-]{1,64}$/.test(h.instance), "the header is checked"); };
/** Only a bad_answer Error may come out of a parser. */
function refused(e) { assert(e instanceof Error && e.name === "Error" && e.code === "bad_answer", `refusals are bad_answer Errors, not ${e && e.name}: ${e && e.message}`); }

module.exports = {
  ci: 1500,
  corpus,
  async run(x) {
    const kind = x && typeof x === "object" ? x.kind : null; const v = x && typeof x === "object" ? x.value : x;
    if (kind === "ndjson") {
      const text = typeof v === "string" ? v : JSON.stringify(v === undefined ? null : v);
      const bytes = Buffer.from(text, "utf8"); const size = Number.isSafeInteger(x.chunk) && x.chunk > 0 ? x.chunk : 16;
      async function* chunks() { for (let i = 0; i < bytes.length; i += size) yield new Uint8Array(bytes.subarray(i, i + size)); }
      const lines = []; // compared as UTF-8 carries the text: a lone surrogate arrives as U+FFFD
      try { await RP.readNdjson(chunks(), l => { lines.push(l); }); }
      catch (e) { if (e && e.code === "ERR_ENCODING_INVALID_ENCODED_DATA") return; refused(e); return; }
      assert(lines.every(l => typeof l === "string" && l.trim() && !l.includes("\n")), "only non-blank lines without a newline");
      assert(JSON.stringify(lines) === JSON.stringify(text.toWellFormed().split("\n").filter(l => l.trim())), "exactly the non-blank lines, in order");
      return;
    }
    let r;
    try { r = kind === "head" ? RP.parseManifestHeader(v) : kind === "entry" ? RP.parseManifestEntry(v) : RP.parseChanges(v); }
    catch (e) { refused(e); return; }
    if (kind === "head") return okHead(r);
    if (kind === "entry") { if (r.end) assert(Number.isSafeInteger(r.count) && r.count >= 0, "end count"); else okFile(r); return; }
    okHead(r);
    if (r.resync) { assert(!r.changes, "a resync carries no changes"); return; }
    let last = -1;
    for (const c of r.changes) {
      assert(Number.isSafeInteger(c.seq) && c.seq > last && c.seq <= r.seq, "seqs rise strictly within the header seq"); last = c.seq;
      if (c.deleted || c.dir) okPath(c.path); else okFile(c);
    }
  },
};
