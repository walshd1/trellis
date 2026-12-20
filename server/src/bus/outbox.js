"use strict";
/**
 * The bus's transactional outbox (src/bus/index.js; docs/OPERATIONS.md "Message bus"). Node built-ins only.
 *
 * With a broker adapter, publishing never talks to the broker on the request's path: the signed message is appended to
 * DATA_DIR/_bus-outbox.log and fsynced (writes that arrive together share one fsync), and publish() resolves then. A relay
 * sends the entries to the broker in order, each after the previous one with the same topic and key was confirmed (other
 * keys go on in parallel, at most `window` at a time), retries with exponential back-off while the broker is away, and
 * appends an acknowledgement line for each confirmed entry. So a broker outage never blocks or fails a request: messages
 * wait on disk and go out when it is back, also after a restart.
 *
 * File format: one JSON object per line. An entry {s: seq, t: topic, k: key | null, i: id, a: adapter kind, h: headers,
 * v: base64 message}; an acknowledgement {ack: seq}. On open the file is replayed: entries without an acknowledgement are
 * pending (in order), a torn last line (a crash in the middle of a write) is cut off. When nothing is pending the file is
 * truncated; when acknowledged lines make up most of a large file it is rewritten with the pending entries only (atomic and
 * durable, src/durable-file.js). Acknowledgement lines are not fsynced: one lost in a crash only sends that message again,
 * and consumers drop it by its id (at-least-once).
 *
 * Bounds: maxEntries pending entries and maxBytes of pending messages. Past either, append() rejects with an HttpError 503
 * {code: "bus_outbox_full"} (Retry-After 30) and the outbox reports full() until the relay has made room; src/bus/index.js
 * turns that into a 503 for jobs and a counted, logged drop for events and broadcasts.
 *
 * API: createOutbox({file, send(entry) → Promise, maxEntries, maxBytes, window, retryBaseMs, retryMaxMs, logger, clock})
 * → {open(), append({t, k, i, a, h, v: Buffer}) → Promise, start(), stop({drainMs}) → Promise, flush(timeoutMs) → Promise<bool>,
 * stats(), full(), pending()}. Tests: test/bus-outbox.test.js (BO-*).
 */
const fs = require("node:fs");
const { writeDurable } = require("../durable-file");
const { safeJsonParse } = require("../security");
const { HttpError } = require("../http-util");
const { optionalLog } = require("../log");

function createOutbox({ file, send, maxEntries = 50000, maxBytes = 64 * 1024 * 1024, window = 32, retryBaseMs = 500, retryMaxMs = 30000, logger = null, clock = () => Date.now() }) {
  const log = optionalLog(logger);
  /** Pending entries in order: {s, t, k, i, a, h, v (base64), bytes, at, sending}. */
  let pending = [];
  let seq = 0, bytes = 0, lines = 0, fd = null;
  let writeQueue = [], writing = false;
  let running = false, timer = null, timerAt = 0, failures = 0, wasFull = false;
  const st = { appended: 0, sent: 0, sendErrors: 0, fullRejects: 0, lastError: null, lastOkAt: null, compactions: 0, recovered: 0, tornLines: 0 };
  const waiters = new Set(); // flush() promises

  function openFd() { if (fd === null) fd = fs.openSync(file, "a", 0o600); return fd; }
  function closeFd() { if (fd !== null) { try { fs.closeSync(fd); } catch (e) { /* closed */ } fd = null; } }

  /** Replay the file (see the header). */
  function open() {
    let buf = Buffer.alloc(0);
    try { buf = fs.readFileSync(file); } catch (e) { if (e.code !== "ENOENT") throw e; }
    const end = buf.lastIndexOf(0x0a) + 1; // a last line without its newline was cut short by a crash
    if (end < buf.length) { st.tornLines++; try { fs.truncateSync(file, end); } catch (e) { /* read-only: skipped again next time */ } }
    const byS = new Map(); const acked = new Set();
    lines = 0;
    for (const line of buf.subarray(0, end).toString("utf8").split("\n")) {
      if (!line) continue;
      lines++;
      let o = null; try { o = safeJsonParse(line, { maxDepth: 4 }); } catch (e) { o = null; }
      if (!o || typeof o !== "object") { st.tornLines++; continue; }
      if (Number.isSafeInteger(o.ack)) { acked.add(o.ack); continue; }
      if (Number.isSafeInteger(o.s) && typeof o.t === "string" && typeof o.v === "string" && typeof o.i === "string" && typeof o.a === "string") byS.set(o.s, o);
    }
    pending = [...byS.values()].filter(o => !acked.has(o.s)).sort((a, b) => a.s - b.s).map(o => ({ s: o.s, t: o.t, k: o.k == null ? null : String(o.k), i: o.i, a: o.a, h: o.h && typeof o.h === "object" && !Array.isArray(o.h) ? o.h : {}, v: o.v, bytes: Buffer.byteLength(o.v, "base64"), at: Number(o.at) || clock() }));
    seq = 0; for (const s of byS.keys()) if (s > seq) seq = s;
    bytes = pending.reduce((n, e) => n + e.bytes, 0);
    st.recovered = pending.length;
    if (!pending.length && lines) truncate();
    if (pending.length) log("info", "message outbox: pending messages from before the restart", { pending: pending.length });
  }

  /** Write queued lines (one fsync for all of them when any is an entry), then settle their promises. */
  function pumpWrites() {
    if (writing || !writeQueue.length) return;
    writing = true;
    const batch = writeQueue; writeQueue = [];
    setImmediate(() => {
      let err = null;
      try {
        const f = openFd();
        fs.writeSync(f, batch.map(b => b.line).join(""));
        if (batch.some(b => b.sync)) fs.fsyncSync(f);
        lines += batch.length;
      } catch (e) { err = e; }
      writing = false;
      for (const b of batch) { if (err) b.reject(err); else b.resolve(); }
      pumpWrites();
    });
  }
  const writeLine = (line, sync) => new Promise((resolve, reject) => { writeQueue.push({ line, sync, resolve, reject }); pumpWrites(); });

  function full(extra = 0) { return pending.length + 1 > maxEntries || bytes + extra > maxBytes; }
  function noteFull(now) {
    if (now && !wasFull) { wasFull = true; log("error", "message outbox is full: jobs are refused (503) and events dropped until the broker takes messages again", { pending: pending.length, bytes }); }
    if (!now && wasFull) { wasFull = false; log("info", "message outbox has room again", { pending: pending.length }); }
  }

  /** Append one message (durable once the promise resolves). */
  async function append({ t, k = null, i, a, h = {}, v }) {
    const size = v.length;
    if (full(size)) {
      st.fullRejects++; noteFull(true);
      throw Object.assign(new HttpError(503, "the message outbox is full; try again later", { code: "bus_outbox_full" }), { expose: true, code: "bus_outbox_full", headers: { "Retry-After": "30" } });
    }
    const e = { s: ++seq, t, k: k == null ? null : String(k), i, a, h, v: v.toString("base64"), bytes: size, at: clock() };
    pending.push(e); bytes += size;
    try { await writeLine(JSON.stringify({ s: e.s, t, k: e.k, i, a, h, v: e.v, at: e.at }) + "\n", true); }
    catch (err) { pending = pending.filter(x => x !== e); bytes -= size; throw err; }
    st.appended++;
    kick();
    return e.s;
  }

  function truncate() {
    try { closeFd(); fs.truncateSync(file, 0); lines = 0; } catch (e) { if (e.code !== "ENOENT") log("warn", "message outbox: truncate failed", { err: e.code || "error" }); }
  }
  function compactMaybe() {
    if (!pending.length) { if (lines) truncate(); return; }
    if (lines < 2000 || lines < pending.length * 4) return;
    try {
      closeFd();
      writeDurable(file, pending.map(e => JSON.stringify({ s: e.s, t: e.t, k: e.k, i: e.i, a: e.a, h: e.h, v: e.v, at: e.at }) + "\n").join(""));
      lines = pending.length; st.compactions++;
    } catch (e) { log("warn", "message outbox: compaction failed", { err: e.code || "error" }); }
  }

  /** Start sending what may go now (see the header: per topic and key in order, at most `window` at once). An entry the
   *  broker refused waits out its own back-off and holds up only its own lane (topic and key), not the others. */
  function kick() {
    if (!running) return;
    const now = Date.now();
    let inflight = 0, nextAt = Infinity;
    const busy = new Set();
    for (const e of pending) if (e.sending) { inflight++; busy.add(e.t + "\n" + e.k); }
    for (const e of pending) {
      if (inflight >= window) break;
      const lane = e.t + "\n" + e.k;
      if (busy.has(lane)) continue;
      busy.add(lane); // the first entry of a lane decides for the lane
      if (e.retryAt > now) { nextAt = Math.min(nextAt, e.retryAt); continue; }
      e.sending = true; inflight++;
      sendOne(e);
    }
    if (nextAt < Infinity && (!timer || nextAt < timerAt)) {
      if (timer) clearTimeout(timer);
      timerAt = nextAt;
      timer = setTimeout(() => { timer = null; kick(); }, Math.max(1, nextAt - now));
      if (timer.unref) timer.unref();
    }
  }
  async function sendOne(e) {
    let ok = false;
    try { await send({ t: e.t, k: e.k, i: e.i, a: e.a, h: e.h, v: Buffer.from(e.v, "base64") }); ok = true; }
    catch (err) { st.sendErrors++; st.lastError = String((err && (err.code || err.name)) || "error").slice(0, 60); }
    e.sending = false;
    if (ok) {
      failures = 0; st.sent++; st.lastOkAt = clock();
      pending = pending.filter(x => x !== e); bytes -= e.bytes;
      if (!full()) noteFull(false);
      writeLine(JSON.stringify({ ack: e.s }) + "\n", false).then(() => { if (!pending.length || lines > 2000) compactMaybe(); }, () => {});
      if (!pending.length) for (const w of [...waiters]) w(true);
    } else {
      failures++;
      if (failures === 1 || failures % 20 === 0) log("warn", "message broker did not take a message; the outbox keeps it and retries", { failures, pending: pending.length, err: st.lastError });
      e.tries = (e.tries || 0) + 1;
      e.retryAt = Date.now() + Math.min(retryMaxMs, retryBaseMs * 2 ** Math.min(e.tries - 1, 16)) * (0.8 + Math.random() * 0.4);
    }
    kick();
  }

  return {
    open, append, full: () => full(),
    pending: () => pending.length,
    start() { running = true; kick(); },
    /** Wait until nothing is pending (true) or timeoutMs passed (false). */
    flush(timeoutMs = 5000) {
      if (!pending.length) return Promise.resolve(true);
      for (const e of pending) e.retryAt = 0; if (timer) { clearTimeout(timer); timer = null; } kick();
      return new Promise(r => { const done = v => { clearTimeout(t); waiters.delete(done); r(v); }; const t = setTimeout(() => done(false), timeoutMs); waiters.add(done); }); // the timer is ref'd: whoever waits (stop with drainMs) keeps the process up, for at most timeoutMs
    },
    /** Stop the relay after up to drainMs of sending what is pending; the rest stays on disk for the next start. */
    async stop({ drainMs = 0 } = {}) {
      if (drainMs > 0 && pending.length && running) await this.flush(drainMs);
      running = false; if (timer) clearTimeout(timer); timer = null;
      const t0 = Date.now(); while ((pending.some(e => e.sending) || writing || writeQueue.length) && Date.now() - t0 < 2000) await new Promise(r => setTimeout(r, 10));
      closeFd();
    },
    stats: () => Object.assign({ depth: pending.length, bytes, full: full() ? 1 : 0, failures, oldestAgeMs: pending.length ? Math.max(0, clock() - pending[0].at) : 0, maxEntries, maxBytes }, st),
  };
}

module.exports = { createOutbox };
