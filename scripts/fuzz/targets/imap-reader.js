/* Fuzz target "imap-reader": the response reader of the mail-to-task watcher (server/src/imap-watch.js Conn feed / parse),
 * what every byte from an IMAP server goes through.
 * Inputs {k, n, mutate, chunks, maxLiteral}; generated. A stream of server responses: greetings and capability lists,
 * untagged FETCH answers carrying one to three literals ({n} then exactly n bytes, with CRLF and braces inside), tagged
 * OK / NO / BAD, continuations, and now and then an over-long line, a literal larger than the limit or a huge declared
 * size. Now and then the bytes are mutated; the stream is fed to one Conn (on a fake socket) in random chunk sizes.
 * Properties: the reader never fails with anything but ImapError (feed() turns any exception into a failed connection,
 * so a TypeError would be a bug hidden as a protocol error); it never buffers more than one line limit plus one chunk;
 * unmutated streams within the limits give back exactly the responses written, literals byte for byte.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const { EventEmitter } = require("node:events");
const I = require("../../../server/src/imap-watch.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const MAX_LINE = 512 * 1024; // imap-watch.js MAX_LINE
/** A socket the Conn can attach to: it records nothing and never times out. */
function fakeSocket() { const s = new EventEmitter(); s.setTimeout = () => {}; s.destroy = () => { s.destroyed = true; }; s.write = () => true; return s; }
/** One generated response: {bytes, text, lits, ok} (ok: within the limits, so it must be read back). */
function response(r, maxLiteral) {
  const tag = "T" + String(r.int(1000)).padStart(3, "0");
  switch (r.int(8)) {
    case 0: return { line: "* OK [CAPABILITY IMAP4rev1 IDLE MOVE UIDPLUS] ready" };
    case 1: return { line: `${tag} ${r.pick(["OK", "NO", "BAD"])} ${r.pick(["done", "[ALERT] " + r.pick(M.NASTY_STRINGS).replace(/[\r\n\u0080-￿]/g, ""), ""])}` };
    case 2: return { line: "+ " + r.pick(["go ahead", "", "idling"]) };
    case 3: return { line: "* " + r.int(5000) + " EXISTS" };
    case 4: return { over: true, bytes: Buffer.concat([Buffer.from("* OK "), Buffer.alloc(MAX_LINE + 10, 0x61), Buffer.from("\r\n")]) };
    case 5: return { over: true, bytes: Buffer.from(`* 1 FETCH (BODY[] {${r.pick([maxLiteral + 1, 999999999999, 10 ** 11])}}\r\n`) };
    default: {
      const n = 1 + r.int(3), lits = [];
      let text = `* ${1 + r.int(99)} FETCH (UID ${r.int(1e6)}`;
      const parts = [];
      for (let i = 0; i < n; i++) {
        const lit = Buffer.from(Array.from({ length: r.pick([0, 1, 10, 200, Math.min(maxLiteral, 3000)]) }, () => r.pick([0x0d, 0x0a, 0x7b, 0x7d, 0x41, r.int(256)])));
        lits.push(lit);
        parts.push(Buffer.from(`${text} BODY[${i}] {${lit.length}}\r\n`, "latin1"), lit); text = "";
      }
      parts.push(Buffer.from(")\r\n"));
      return { lits, bytes: Buffer.concat(parts) };
    }
  }
}

module.exports = {
  ci: 500,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), n: 1 + rng.int(6), mutate: rng.chance(0.5), chunks: rng.pick([1, 5, 64, 4096, 1e9]), maxLiteral: rng.pick([64 * 1024, 1024]) }; },
  run(x) {
    const r = Rng(x.k >>> 0);
    const rs = Array.from({ length: x.n }, () => response(r, x.maxLiteral));
    for (const p of rs) if (p.line !== undefined) p.bytes = Buffer.from(p.line + "\r\n", "latin1");
    const clean = Buffer.concat(rs.map(p => p.bytes));
    const buf = x.mutate ? Buffer.from(M.mutateBytes(r, new Uint8Array(clean), [])) : clean;
    const sock = fakeSocket(), conn = new I.Conn(sock, { maxLiteral: x.maxLiteral }), got = [];
    conn.dispatch = resp => got.push(resp);
    // Over-limit streams go in chunks of 4 kB or more: feed() concatenates its buffer on every chunk, so a 512 kB line
    // in 1-byte chunks costs minutes here (a server that drips bytes pays the same in network round trips).
    const least = rs.some(p => p.over) ? 4096 : 1;
    for (let at = 0; at < buf.length && !conn.failed;) {
      const step = Math.max(least, Math.min(buf.length - at, x.chunks === 1e9 ? buf.length : 1 + r.int(x.chunks)));
      sock.emit("data", buf.subarray(at, Math.min(buf.length, at + step))); at += step;
      assert(conn.buf.length <= MAX_LINE + 2 + step + x.maxLiteral, `the reader holds ${conn.buf.length} bytes`);
    }
    if (conn.failed) assert(conn.failed instanceof I.ImapError && conn.failed.code === "protocol", `the reader fails only with ImapError("protocol"), not ${conn.failed.name}: ${conn.failed.message}`);
    if (x.mutate) return;
    const firstOver = rs.findIndex(p => p.over);
    assert(firstOver < 0 ? !conn.failed : !!conn.failed, firstOver < 0 ? `a stream within the limits failed: ${conn.failed && conn.failed.message}` : "an over-long line or literal did not fail the connection");
    const whole = firstOver < 0 ? rs : rs.slice(0, firstOver);
    assert(got.length >= whole.length, `${got.length} responses read, ${whole.length} written before any over-limit one`);
    whole.forEach((p, i) => {
      const g = got[i];
      if (p.line !== undefined) assert(g.text === p.line && g.lits.length === 0, `response ${i}: ${JSON.stringify(g.text.slice(0, 60))}, written ${JSON.stringify(p.line.slice(0, 60))}`);
      else assert(g.lits.length === p.lits.length && g.lits.every((l, j) => Buffer.compare(l, p.lits[j]) === 0), `response ${i}: the literals differ`);
    });
  },
};
