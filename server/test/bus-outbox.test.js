"use strict";
/* The bus's durable outbox (src/bus/outbox.js) and the bus around it (src/bus/index.js) through broker outages and
   restarts. The broker is the in-process adapter (src/bus/memory.js); "a crash" is a new outbox / bus on the same file
   without stop().

   BO-01  an append is on disk when it resolves: a new outbox on the same file (a crash) has it pending, in order
   BO-02  a torn last line (a crash in the middle of a write) is cut off; acknowledged entries never come back
   BO-03  a broker outage: sends fail and are retried with back-off; per topic and key the order holds; all go out once
          the broker is back; the file is truncated when nothing is pending; large files are compacted
   BO-04  full: past maxEntries / maxBytes append answers 503 bus_outbox_full; bus.job rejects with it, bus.emit drops
          and counts; room comes back once the broker takes messages
   BO-05  a bus restart: messages published while the broker was down, a process that stopped (or crashed) before
          sending, the next process on the same data directory sends them and the consumer gets each exactly once */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createOutbox } = require("../src/bus/outbox");
const { createBus } = require("../src/bus");
const M = require("../src/bus/memory");

const KEY = "bus-test-key-0123456789abcdefghijklmnop";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-outbox-"));
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(5); } return false; }
const entry = (i, k = null, t = "trellis.job.email") => ({ t, k, i: "id-" + i, a: "amqp", h: { "x-trellis-sig": "v1=" + "0".repeat(64) }, v: Buffer.from("message " + i) });

test("BO-01 an append is durable when it resolves; a crash keeps it pending, in order", async () => {
  const file = path.join(tmp(), "_bus-outbox.log");
  const sent = [];
  const o1 = createOutbox({ file, send: async () => { throw new Error("broker down"); } });
  o1.open();
  await Promise.all([1, 2, 3].map(i => o1.append(entry(i))));
  assert.equal(o1.pending(), 3);
  assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 3, "three entry lines, fsynced");
  // crash: no stop(); the next process opens the same file
  const o2 = createOutbox({ file, send: async e => { sent.push(e.i + ":" + e.v.toString()); } });
  o2.open(); assert.equal(o2.pending(), 3); assert.equal(o2.stats().recovered, 3);
  o2.start();
  assert.ok(await until(() => sent.length === 3));
  assert.deepEqual(sent, ["id-1:message 1", "id-2:message 2", "id-3:message 3"]);
  assert.ok(await until(() => fs.statSync(file).size === 0), "truncated when nothing is pending");
  await o2.stop();
});

test("BO-02 a torn last line is cut off; acknowledged entries never come back", async () => {
  const file = path.join(tmp(), "_bus-outbox.log");
  const sent = [];
  const o1 = createOutbox({ file, send: async e => { sent.push(e.i); if (e.i === "id-2") throw new Error("no"); } });
  o1.open();
  await o1.append(entry(1)); await o1.append(entry(2, "other"));
  o1.start();
  assert.ok(await until(() => o1.pending() === 1 && sent.includes("id-2")));
  await o1.stop();
  fs.appendFileSync(file, '{"s":99,"t":"trellis.job.email","k":null,"i":"torn","a":"amqp","h":{},"v":"bWVz'); // cut mid-write
  const got = [];
  const o2 = createOutbox({ file, send: async e => { got.push(e.i); } });
  o2.open();
  assert.equal(o2.stats().tornLines, 1); assert.equal(o2.pending(), 1, "id-1 was acknowledged; the torn line is gone");
  assert.ok(fs.readFileSync(file, "utf8").endsWith("\n"), "the file ends on a whole line again");
  o2.start();
  assert.ok(await until(() => got.length === 1)); assert.deepEqual(got, ["id-2"]);
  const s3 = await o2.append(entry(3)); assert.ok(s3 > 2, "sequence numbers go on after a restart");
  await o2.stop();
});

test("BO-03 outage: retried with back-off, order per topic and key, everything out once the broker is back; compaction", async () => {
  const file = path.join(tmp(), "_bus-outbox.log");
  let up = false; const sent = []; const attempts = [];
  const o = createOutbox({ file, retryBaseMs: 5, retryMaxMs: 20, window: 8, send: async e => { attempts.push(Date.now()); await wait(Math.random() * 3); if (!up) throw new Error("down"); sent.push(e.k + ":" + e.i); } });
  o.open(); o.start();
  for (let i = 0; i < 30; i++) await o.append(entry(i, "k" + (i % 3)));
  await wait(120);
  assert.equal(sent.length, 0); assert.ok(attempts.length >= 3, "retried"); assert.ok(o.stats().sendErrors >= 3);
  assert.ok(attempts.length < 200, "with back-off, not a hot loop");
  up = true;
  assert.ok(await until(() => sent.length === 30, 5000), "all sent after the outage: " + sent.length);
  for (const k of ["k0", "k1", "k2"]) {
    const ids = sent.filter(x => x.startsWith(k + ":")).map(x => Number(x.split("-")[1]));
    assert.deepEqual(ids, [...ids].sort((a, b) => a - b), "in order within key " + k);
  }
  assert.equal(new Set(sent).size, 30, "each once");
  await o.stop();
  // compaction: many acknowledged lines with something still pending → the file is rewritten with the pending ones only
  const f2 = path.join(tmp(), "_bus-outbox.log");
  let block = false;
  const o2 = createOutbox({ file: f2, window: 64, send: async e => { if (block && e.i === "id-last") throw new Error("hold"); } });
  o2.open(); o2.start();
  block = true;
  await o2.append(entry("last", "held"));
  await Promise.all(Array.from({ length: 1100 }, (_, i) => o2.append(entry(i, "k" + (i % 50))))); // concurrent appends share fsyncs (group commit)
  assert.ok(await until(() => o2.pending() === 1, 8000));
  await until(() => o2.stats().compactions > 0, 3000);
  assert.ok(o2.stats().compactions > 0, "compacted");
  assert.ok(fs.readFileSync(f2, "utf8").split("\n").filter(Boolean).length < 2300);
  await o2.stop();
});

test("BO-04 full outbox: 503 for jobs, events dropped and counted, room again once the broker takes messages", async () => {
  const file = path.join(tmp(), "_bus-outbox.log");
  const o = createOutbox({ file, maxEntries: 2, send: async () => { throw new Error("down"); } });
  o.open();
  await o.append(entry(1)); await o.append(entry(2));
  await assert.rejects(o.append(entry(3)), e => e.status === 503 && e.extra.code === "bus_outbox_full" && e.headers["Retry-After"] === "30");
  assert.equal(o.full(), true); assert.equal(o.stats().fullRejects, 1);
  const ob = createOutbox({ file: path.join(tmp(), "x.log"), maxBytes: 100, send: async () => {} });
  ob.open(); await assert.rejects(ob.append(Object.assign(entry(1), { v: Buffer.alloc(200) })), e => e.status === 503);
  // through the bus
  const hub = M.createHub(); hub.setDown(true);
  const bus = createBus({ kind: "amqp", key: KEY, outboxMaxEntries: 10 }, { adapters: { amqp: { create: () => M.create({ hub }) } }, also: ["control"], dataDir: tmp() });
  await bus.start();
  for (let i = 0; i < 10; i++) await bus.publish("trellis.cluster.map-changed", { version: i });
  await assert.rejects(bus.job("trellis.job.email", { to: "a@b.c", subject: "s", text: "t" }), e => e.status === 503 && e.extra.code === "bus_outbox_full");
  assert.equal(await bus.emit("trellis.event.library-changed", { ns: "b".repeat(64), seq: 1, kind: "mutate", at: 1 }), false);
  assert.equal(bus.stats().bus_dropped_total["trellis.event.library-changed"], 1);
  assert.equal(bus.stats().bus_outbox_full, 1); assert.equal(bus.health().ok, false); assert.match(bus.health().detail, /full/);
  hub.setDown(false);
  assert.ok(await until(() => bus.stats().bus_outbox_depth === 0, 5000));
  assert.equal(await bus.emit("trellis.event.library-changed", { ns: "b".repeat(64), seq: 2, kind: "mutate", at: 1 }), true, "room again");
  await bus.stop();
});

test("BO-05 restart: messages queued while the broker was down are sent by the next process, each delivered once", async () => {
  const dir = tmp();
  const hub = M.createHub(); hub.setDown(true);
  const mods = { amqp: { create: () => M.create({ hub }) } };
  const b1 = createBus({ kind: "amqp", key: KEY }, { adapters: mods, dataDir: dir });
  await b1.start();
  for (let i = 1; i <= 5; i++) await b1.publish("trellis.job.email", { to: `p${i}@example.com`, subject: "s", text: "t" }, { id: "mail-" + i });
  await b1.stop({ drainMs: 50 }); // the broker is still down: nothing could go; the outbox keeps all five
  assert.ok(fs.existsSync(path.join(dir, "_bus-outbox.log")));
  // a crash of a second process: it took one more message, then died without stop()
  const b2 = createBus({ kind: "amqp", key: KEY }, { adapters: mods, dataDir: dir });
  await b2.start();
  await b2.publish("trellis.job.email", { to: "p6@example.com", subject: "s", text: "t" }, { id: "mail-6" });
  assert.equal(b2.outbox.pending(), 6);
  // the next process: the broker is back
  hub.setDown(false);
  const b3 = createBus({ kind: "amqp", key: KEY }, { adapters: mods, dataDir: dir });
  const got = [];
  await b3.subscribe("trellis.job.email", { group: "jobs", handler: m => { got.push(m.id); } });
  await b3.start();
  // b2 is a crashed process: its relay must not send; take its adapter away to make that so
  await b2.stop({ drainMs: 0 }).catch(() => {});
  assert.ok(await until(() => got.length >= 6, 5000), "got " + got.length);
  await wait(50);
  assert.deepEqual([...new Set(got)].sort(), ["mail-1", "mail-2", "mail-3", "mail-4", "mail-5", "mail-6"]);
  assert.equal(got.length, new Set(got).size, "each id once (duplicates from two relays are dropped by id)");
  await b3.stop();
});
