"use strict";
/* Where the server's own code publishes on the message bus (src/bus/wire.js, src/push-hooks.js, src/integrations.js,
   src/cluster/*), and that the handlers on the other end run.

   BW-01  memory mode (the default) through the HTTP API: a write emits trellis.event.library-changed (ids only, never a
          title); an outgoing webhook and a test push go through trellis.job.webhook / trellis.job.push and still arrive
   BW-02  e-mail: the app subscribes the trellis.job.email handler (account mail reaches opts.accountMail); integrations'
          mail() publishes a job instead of sending, a test mail goes direct
   BW-03  the audit wrapper: trellis.event.audit for chained lines, trellis.event.connect for the connect endpoint, and
          trellis.cluster.revoke for revocations; a bus that fails never fails the audited action
   BW-04  broker mode (TRELLIS_BUS=amqp, the in-process adapter as the broker): a webhook job crosses the "broker" sealed
          (no URL, secret or body in the bytes on the wire) and is delivered, signed
   BW-05  the cluster: the control node emits trellis.cluster.map-changed on a map change; a routing proxy asks for the map
          on a newer version only; a revocation makes it forget a namespace; map-client hint() */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const { createBus } = require("../src/bus");
const { createWiring } = require("../src/bus/wire");
const M = require("../src/bus/memory");
const WP = require("../src/webpush");

const KEY = "bus-wiring-key-0123456789abcdefghijklmnop";
const NS_A = crypto.createHash("sha256").update(TOKEN_A).digest("hex");
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(10); } return false; }
const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-bw-" + p + "-"));

function receiver() {
  const got = [];
  const server = http.createServer((req, res) => { let body = ""; req.on("data", c => (body += c)); req.on("end", () => { got.push({ headers: req.headers, body }); res.writeHead(200); res.end("{}"); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, close: () => new Promise(c => server.close(c)) })));
}
function pushService() {
  const got = [];
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => { const ch = []; req.on("data", c => ch.push(c)); req.on("end", () => { got.push({ path: req.url, payload: JSON.parse(WP.decrypt(Buffer.concat(ch), { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString()) }); res.writeHead(201); res.end(); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => { const base = `http://127.0.0.1:${server.address().port}`; r({ got, subscription: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) }); }));
}

test("BW-01 memory mode: library-changed on writes; webhooks and pushes go through their job topics and arrive", async () => {
  const rx = await receiver(); const push = await pushService();
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  try {
    assert.equal(h.app.bus.kind, "memory"); assert.equal(h.app.bus.brokered, false);
    const events = [];
    await h.app.bus.subscribe("trellis.event.library-changed", { group: "test", handler: m => { events.push(m.payload); } });
    const t = await h.api("POST", "/v1/tasks", { body: { title: "Secret plan for Tuesday" } });
    assert.equal(t.status, 201);
    assert.ok(await until(() => events.length >= 1));
    const e = events.at(-1);
    assert.equal(e.ns, NS_A); assert.ok(["mutate", "capture"].includes(e.kind)); assert.ok(Number.isSafeInteger(e.seq));
    assert.equal(JSON.stringify(events).includes("Secret plan"), false, "ids only, never a title");
    // webhook job
    const p = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: `${rx.base}/hook`, events: ["task.created"] }] } });
    assert.equal(p.status, 200);
    const secret = Object.values(p.json.secrets)[0];
    await h.api("POST", "/v1/tasks", { body: { title: "Hooked" } });
    await h.app.pushHooks.idle();
    assert.ok(await until(() => rx.got.length === 1));
    const c = rx.got[0];
    assert.equal(c.headers["x-trellis-signature"], "sha256=" + crypto.createHmac("sha256", secret).update(`${c.headers["x-trellis-timestamp"]}.${c.body}`).digest("hex"));
    const s = h.app.bus.stats();
    assert.ok(s.bus_published_total["trellis.job.webhook"] >= 1); assert.ok(s.bus_consumed_total["trellis.job.webhook"] >= 1);
    // push job
    assert.equal((await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("d1") } })).status, 201);
    const pt = await h.api("POST", "/v1/push/test");
    assert.equal(pt.json.sent, 1);
    assert.equal(push.got.length, 1); assert.equal(push.got[0].payload.title, "Trellis");
    assert.ok(h.app.bus.stats().bus_consumed_total["trellis.job.push"] >= 1);
  } finally { await h.close(); await rx.close(); await push.close(); }
});

test("BW-02 e-mail: the app handles trellis.job.email; integrations publish a job, a test mail goes direct", async () => {
  const mails = [];
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }, { accountMail: async (to, subject, text, kind) => { mails.push({ to, subject, kind }); return { ok: true }; } });
  try {
    await h.app.bus.job("trellis.job.email", { to: "new@example.com", subject: "Confirm", text: "code 123", kind: "account-verify" });
    assert.deepEqual(mails, [{ to: "new@example.com", subject: "Confirm", kind: "account-verify" }]);
    await assert.rejects(h.app.bus.job("trellis.job.email", { to: "x" }), /schema|invalid|payload/i, "the producer side checks the schema too");
  } finally { await h.close(); }
  // integrations' mail(): a fake bus records the job
  const { createIntegrations } = require("../src/integrations");
  const jobs = [];
  const fakeBus = { job: async (topic, payload) => { jobs.push({ topic, payload }); return { ok: true }; }, subscribe: async () => ({ close: async () => {} }) };
  const store = { withLock: (k, f) => f(), loadIntegrations: async () => ({}), readJson: async () => null };
  const I = createIntegrations({ store, service: {}, config: { tokens: [] }, smtp: { host: "127.0.0.1", port: 9 }, bus: fakeBus });
  await I.mail("a@example.com", "Digest", "body", "digest");
  assert.deepEqual(jobs, [{ topic: "trellis.job.email", payload: { to: "a@example.com", subject: "Digest", text: "body", kind: "digest" } }]);
  // direct (the test mail: the user waits for the answer) skips the bus and goes to the mailer (nothing listens on port 9)
  await assert.rejects(I.mail("a@example.com", "Test", "body", "", { direct: true }));
  assert.equal(jobs.length, 1, "not published");
});

test("BW-03 audit wrapper: audit, connect and revoke events; a failing bus never fails the action", async () => {
  const bus = createBus({ kind: "memory" }, {});
  await bus.start();
  const got = { audit: [], connect: [], revoke: [] };
  await bus.subscribe("trellis.event.audit", { group: "t", handler: m => { got.audit.push(m.payload); } });
  await bus.subscribe("trellis.event.connect", { group: "t", handler: m => { got.connect.push(m.payload); } });
  await bus.subscribe("trellis.cluster.revoke", { group: "t", handler: m => { got.revoke.push(m.payload); } });
  let seq = 0;
  const base = (event, f) => ({ seq: ++seq, t: new Date(0).toISOString(), event, actor: "admin:alice", result: "ok", h: "c".repeat(64), ns: f.ns ? f.ns.slice(0, 12) : undefined });
  const audit = createWiring({ bus, config: {} }).audit(base);
  audit("secret.revoke", { ns: NS_A, kind: "api", id: "sec_1" });
  audit("device.remove", { ns: NS_A, device: "phone-1" });
  audit("admin.session-revoke", { target: "session:abc123" });
  audit("connect.call", { ns: NS_A, provider: "github", operation: "issues.list", status: 200, result: "ok", token: "never-copied" });
  await until(() => got.audit.length === 4 && got.connect.length === 1 && got.revoke.length === 3);
  assert.deepEqual(got.audit.map(a => a.event), ["secret.revoke", "device.remove", "admin.session-revoke", "connect.call"]);
  assert.equal(got.audit[0].ns, NS_A.slice(0, 12), "only the 12-character prefix");
  assert.deepEqual(got.revoke, [{ scope: "secret", ns: NS_A, kind: "api", id: "sec_1" }, { scope: "device", ns: NS_A, id: "phone-1" }, { scope: "admin-session", id: "abc123" }]);
  assert.equal(got.connect[0].provider, "github"); assert.equal(JSON.stringify(got.connect).includes("never-copied"), false);
  // a bus whose emit throws: the audited action still returns its record
  const broken = { emit: () => { throw new Error("broken"); }, brokered: false };
  const a2 = createWiring({ bus: broken, config: {} }).audit(base);
  assert.equal(a2("secret.revoke", { ns: NS_A }).event, "secret.revoke");
  // library-changed: the service's after-write hook emits ids only (the delta skip and the never-fail rule: write-hooks WH-03)
  const emitted = [], hooks = [];
  const svc = { onWrite: fn => { hooks.push(fn); } };
  assert.equal(createWiring({ bus: { emit: (t, p) => { emitted.push([t, p]); } }, config: {} }).libraryChanged(svc), svc);
  assert.equal(hooks.length, 1);
  hooks[0]("mutate", NS_A, null, "r"); hooks[0]("putData", NS_A, "phone-1", {}); hooks[0]("mutate", "not-a-namespace", null, "r");
  assert.deepEqual(emitted.map(([t, p]) => [t, p.kind, p.ns, p.by]), [["trellis.event.library-changed", "mutate", NS_A, undefined], ["trellis.event.library-changed", "putData", NS_A, "phone-1"]]);
  await bus.stop();
});

test("BW-04 broker mode: a webhook job crosses the broker sealed and is delivered", async () => {
  const rx = await receiver();
  const hub = M.createHub();
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_BUS: "amqp", TRELLIS_BUS_KEY: KEY, TRELLIS_AMQP_URL: "amqp://guest:guest@127.0.0.1:5672" },
    { busAdapters: { amqp: { create: () => M.create({ hub }) } } });
  try {
    await h.app.busReady;
    assert.equal(h.app.bus.kind, "amqp"); assert.equal(h.app.bus.brokered, true);
    const p = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: `${rx.base}/broker-hook`, events: ["task.created"] }] } });
    const secret = Object.values(p.json.secrets)[0];
    await h.api("POST", "/v1/tasks", { body: { title: "Via the broker" } });
    await h.app.pushHooks.idle();
    assert.ok(await until(() => rx.got.length === 1, 5000), "delivered through the broker");
    assert.equal(rx.got[0].headers["x-trellis-signature"], "sha256=" + crypto.createHmac("sha256", secret).update(`${rx.got[0].headers["x-trellis-timestamp"]}.${rx.got[0].body}`).digest("hex"));
    const wire = hub.records("trellis.job.webhook");
    assert.ok(wire.length >= 1);
    const bytes = wire.map(r => Buffer.from(r.value).toString("latin1")).join("\n");
    for (const plain of ["broker-hook", secret, "Via the broker", "127.0.0.1"]) assert.equal(bytes.includes(plain), false, "sealed on the wire: " + plain);
    assert.ok(wire.every(r => /^v1=[0-9a-f]{64}$/.test(r.headers["x-trellis-sig"])), "every message signed");
    assert.ok(h.app.bus.stats().bus_consumed_total["trellis.job.webhook"] >= 1);
    assert.equal(h.app.bus.health().ok, true);
  } finally { await h.close(); await rx.close(); }
});

test("BW-05 cluster: control emits map-changed; the proxy hints its map client and forgets revoked namespaces", async () => {
  const TOKEN = "n".repeat(40);
  const bus = createBus({ kind: "memory" }, { also: ["control"] }); await bus.start();
  const changes = [];
  await bus.subscribe("trellis.cluster.map-changed", { group: "test", handler: m => { changes.push(m.payload); } });
  const { createControl, controlConfig } = require("../src/cluster/control");
  const c = createControl({ cfg: controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: tmp("ctl"), TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1" }), bus });
  await c.start();
  try {
    const r = await fetch(`http://127.0.0.1:${c.server.address().port}/cluster/nodes`, { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ id: "n1", url: "http://127.0.0.1:9" }) });
    assert.equal(r.status, 200);
    const v = (await r.json()).version;
    assert.ok(await until(() => changes.length >= 1));
    assert.deepEqual(changes.at(-1), { version: v, op: "node.add" });
  } finally { await c.stop(0); }
  // the proxy
  const dir = tmp("proxy"); const mapFile = path.join(dir, "map.json");
  fs.writeFileSync(mapFile, JSON.stringify({ v: 1, version: 3, nodes: { n1: { url: "http://127.0.0.1:9" } }, ns: {} }));
  const { createProxy, proxyConfig } = require("../src/cluster/proxy");
  const p = createProxy({ cfg: proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_PROXY_MAP: mapFile, PORT: "0", TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_PROXY_INDEX: "lookup" }), bus });
  await p.start();
  try {
    await bus.publish("trellis.cluster.map-changed", { version: 2 });
    assert.equal(p.bus.busHints, 0, "an older version: no request");
    await bus.publish("trellis.cluster.map-changed", { version: 9 });
    assert.equal(p.bus.busHints, 1, "a newer version: the proxy asks now");
    await bus.publish("trellis.cluster.revoke", { scope: "secret", ns: NS_A });
    await bus.publish("trellis.cluster.cache-invalidate", { scope: "lookup", h: "d".repeat(64) });
    const s = bus.stats();
    assert.ok(s.bus_consumed_total["trellis.cluster.revoke"] >= 1 && s.bus_consumed_total["trellis.cluster.cache-invalidate"] >= 1);
    assert.equal(s.bus_handler_errors_total["trellis.cluster.revoke"] || 0, 0);
  } finally { await p.stop(0); }
  // map-client hint() on its own
  const { createMapClient } = require("../src/cluster/map-client");
  const mc = createMapClient({ source: mapFile });
  await mc.start();
  assert.equal(mc.hint(3), false, "the same version: nothing to ask"); assert.equal(mc.hint(4), true); assert.equal(mc.hint("4"), false, "not a number");
  mc.stop();
  await bus.stop();
});
