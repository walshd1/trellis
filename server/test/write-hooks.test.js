"use strict";
/* Every write path of the service (src/service.js) reaches both after-write hooks: the event-stream nudge
   (src/event-stream.js, open streams and their watchers) and the bus event trellis.event.library-changed (src/bus/wire.js).

   WH-01  each exported function of the service is classified as a write path or not, so a new one cannot be missed
   WH-02  putData, mutate, capture, emailIn, formIn (a public form answer) and delta each nudge a watcher of the library
          and emit library-changed (ids only)
   WH-03  a delta call that changed nothing runs no hook; a hook that throws never fails the write; hooks run in order
   Run: cd server && node --test test/write-hooks.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const DL = require("../vendor/sync-delta.js");
const T = require("../src/trellis");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { WRITE_PATHS } = require("../src/service");

const NS_A = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(10); } return false; }

/** The functions of the service that never write (reads, setters, statistics). */
const NOT_WRITES = ["stats", "getData", "getPlain", "withHookBudget", "search", "setNsWorkspace", "setBeforeWrite", "onWrite"];
/** One call per write path, each making a change. */
const WRITES = {
  putData: (h, n) => h.app.service.putData(NS_A, snap("wh-dev", { ["wh" + n]: task("wh" + n, "put " + n, { updatedAt: Date.now() }) })),
  mutate: (h, n) => h.app.service.mutate(NS_A, (s, now) => ({ task: T.createTask(s, { title: "mutate " + n }, now) })),
  capture: (h, n) => h.app.service.capture(NS_A, { text: "capture " + n }),
  emailIn: (h, n) => h.app.service.emailIn(NS_A, { title: "mail " + n }),
  formIn: (h, n) => h.app.service.formIn(NS_A, { form: { id: "form1", title: "Contact", ref: "" }, sub: { fields: [{ label: "Subject", value: "answer " + n, role: "title" }] } }),
  delta: async (h, n) => {
    const node = "whd" + n;
    const put = await h.api("PUT", "/v1/data?delta=" + node + ":0", { body: snap(node) });
    assert.equal(put.status, 200, put.text);
    const rec = task("wd" + n, "delta " + n, { updatedAt: Date.now() });
    const op = DL.opFor("tasks", rec.id, undefined, rec);
    const e = { id: Date.now().toString(36).padStart(9, "0") + "0000" + node, at: Date.now(), node, seq: 1, ops: [op] };
    const r = await h.app.service.delta(NS_A, { v: 1, node, epoch: put.json.delta.epoch, vector: put.json.delta.vector, ack: {}, entries: [e] }, { canWrite: true });
    assert.ok(r && r.changed, "the delta push changed the library");
    return r;
  },
};

test("WH-01 every exported function of the service is classified (write path or not)", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  try {
    const fns = Object.keys(h.app.service).filter(k => typeof h.app.service[k] === "function");
    const unknown = fns.filter(k => !NOT_WRITES.includes(k) && !Object.hasOwn(WRITES, k));
    assert.deepEqual(unknown, [], "a new service function: add it to WRITES (with a call) or NOT_WRITES");
    for (const k of Object.keys(WRITES)) assert.equal(typeof h.app.service[k], "function", k);
    assert.deepEqual([...WRITE_PATHS].sort(), Object.keys(WRITES).sort(), "the service runs its after-write hooks on exactly these");
  } finally { await h.close(); }
});

test("WH-02 each write path nudges the event streams and emits trellis.event.library-changed", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  try {
    const events = [], nudges = [];
    await h.app.bus.subscribe("trellis.event.library-changed", { group: "wh", handler: m => { events.push(m.payload); } });
    h.app.eventStream.watch({ has: ns => ns === NS_A, changed: (ns, info) => nudges.push({ ns, info }) });
    let n = 0;
    for (const [name, call] of Object.entries(WRITES)) {
      n++; const e0 = events.length, n0 = nudges.length;
      await call(h, n);
      assert.ok(await until(() => nudges.length > n0), `${name}: no event-stream nudge`);
      assert.ok(await until(() => events.slice(e0).some(e => e.kind === name && e.ns === NS_A)), `${name}: no library-changed event`);
    }
    assert.equal(JSON.stringify(events).includes("answer "), false, "ids only, never a title");
  } finally { await h.close(); }
});

test("WH-03 after-write hooks: in order, never failing the write, and none for a delta that changed nothing", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  try {
    const seen = [];
    h.app.service.onWrite(() => { throw new Error("a broken hook"); });
    h.app.service.onWrite((kind, ns, by) => { seen.push([kind, ns === NS_A, by]); });
    const r = await h.app.service.mutate(NS_A, (s, now) => ({ task: T.createTask(s, { title: "hooked" }, now) }));
    assert.ok(r, "the write answered although a hook threw");
    await h.app.service.putData(NS_A, snap("wh3-dev", { wh3: task("wh3", "put", { updatedAt: Date.now() }) }));
    const put = await h.api("PUT", "/v1/data?delta=whn:0", { body: snap("whn") });
    const nothing = await h.app.service.delta(NS_A, { v: 1, node: "whn", epoch: put.json.delta.epoch, vector: put.json.delta.vector, ack: {}, entries: [] }, { canWrite: true });
    assert.ok(nothing && !nothing.changed, "a pull with no entries changes nothing");
    assert.deepEqual(seen.slice(0, 2), [["mutate", true, null], ["putData", true, "wh3-dev"]]);
    assert.equal(seen.filter(x => x[0] === "delta").length, 0, "no hook for the delta that changed nothing");
  } finally { await h.close(); }
});
