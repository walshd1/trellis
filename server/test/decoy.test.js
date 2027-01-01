"use strict";
/* Decoys: secrets that open nothing and tell on whoever tries them (src/decoy.js; docs/ASSUMED-BREACH.md stage 5).
   DCY-01 the thief's case: a planted decoy is tried; the answer is that of any wrong token, the owner's devices and the audit log
          are told at once, and a real token the thief also has is refused from that address, on every route, and only there
   DCY-02 the owner is not locked out: a device and the library's own key work from that address; release lets tokens back in;
          the day ends by itself
   DCY-03 the server's own decoy: written once, private, in every backup, told to the library; gone with TRELLIS_SYNC_DECOY=0
   DCY-04 decoys are marked in the owner's list, limited, removed like the others, kept by "Cut everything off"; tokens can't
          make or list them; the secret and the full address are written nowhere
   DCY-05 a flood of addresses gives a bounded number of notices, and ordinary notices can't use them up
   Run: cd server && node --test test/decoy.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { spawn } = require("node:child_process");
const { startApp, TOKEN_A } = require("./helpers");
const { freePort } = require("./ha-helpers");
const BK = require("../src/backup");

const at = ip => ({ "X-Forwarded-For": ip }), HOME = at("198.51.100.7"), THIEF = at("203.0.113.9");
const start = (env = {}, opts) => startApp(Object.assign({ TRELLIS_SYNC_TRUST_PROXY: "1" }, env), opts);
const told = async (h, headers) => (await h.api("GET", "/v1/devices/activity", { headers })).json.activity.filter(e => e.kind === "secret-decoy");
const make = (h, label = "old script") => h.api("POST", "/v1/access/decoys", { body: { label }, headers: HOME });
const token = async h => (await h.api("POST", "/v1/api-tokens", { body: { label: "real", scopes: ["read", "library"] }, headers: HOME })).json.token;

test("DCY-01 a tried decoy tells the owner and shuts the thief out", async () => {
  const h = await start();
  try {
    const real = await token(h), d = (await make(h)).json; assert.match(d.secret, /^tapi_/, "looks like an API token"); assert.equal(d.secret.length, real.length);
    const cal = new URL((await h.api("POST", "/v1/calendar-feed", { body: {}, headers: HOME })).json.calendar.url).pathname;
    assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: THIEF })).status, 200, "the stolen real token works before");
    const wrong = await h.api("GET", "/v1/tasks", { token: "tapi_" + "x".repeat(real.length - 5), headers: at("203.0.113.200") }), r = await h.api("GET", "/v1/tasks", { token: d.secret, headers: THIEF });
    assert.deepEqual([r.status, r.json], [wrong.status, wrong.json], "nothing tells the thief what it was");
    const [n, ...more] = await told(h, HOME); assert.equal(more.length, 0); assert.deepEqual([n.name, n.secret, n.net], ["old script", "decoy", "203.0.113.0/24"]);
    for (const p of ["/v1/tasks", "/v1/data"]) assert.equal((await h.api("GET", p, { token: real, headers: THIEF })).status, 401, p);
    assert.ok((await h.api("GET", cal, { token: null, headers: THIEF })).status >= 400, "a secret address too");
    await h.api("GET", "/v1/tasks", { token: d.secret, headers: THIEF }); assert.equal((await told(h, HOME)).length, 1, "told once a day for an address");
    assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: HOME })).status, 200, "the owner's program goes on"); assert.equal((await h.api("GET", cal, { token: null, headers: HOME })).status, 200);
    assert.match(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"), /access\.secret-decoy/);
  } finally { await h.close(); }
});

test("DCY-02 a decoy tried at home does not lock the owner out", async () => {
  let t = Date.now(); const h = await start({}, { clock: () => new Date(t) });
  try {
    const real = await token(h), d = (await make(h)).json; await h.api("GET", "/v1/tasks", { token: d.secret, headers: HOME });
    assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: HOME })).status, 401);
    assert.equal((await h.api("GET", "/v1/tasks", { token: TOKEN_A, headers: HOME })).status, 200, "the library's own key");
    assert.deepEqual((await h.api("POST", "/v1/access/decoys/release", { body: {}, headers: HOME })).json, { ok: true, released: 1 });
    assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: HOME })).status, 200, "released");
    await h.api("GET", "/v1/tasks", { token: d.secret, headers: HOME }); assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: HOME })).status, 401);
    t += 864e5 + 1000; assert.equal((await h.api("GET", "/v1/tasks", { token: real, headers: HOME })).status, 200, "after a day");
  } finally { await h.close(); }
});

test("DCY-03 the server's own decoy is in its data directory and in every backup", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dcy-")), data = path.join(dir, "data"), port = await freePort(), file = path.join(data, "_admin-token.txt");
  const run = async (env = {}) => {
    const c = spawn(process.execPath, [path.join(__dirname, "../src/server.js")], { env: Object.assign({}, process.env, { NODE_OPTIONS: "", TRELLIS_SYNC_TOKENS: TOKEN_A, TRELLIS_SYNC_DATA_DIR: data, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_WEB_DIR: "off" }, env), stdio: "ignore" });
    for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/v1/health`)).ok) break; } catch (e) { await new Promise(r => setTimeout(r, 50)); } }
    return () => new Promise(r => { c.once("exit", r); c.kill("SIGTERM"); });
  };
  const get = (p, t) => fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: "Bearer " + t } });
  try {
    let stop = await run({ TRELLIS_SYNC_DECOY: "0" }); assert.equal(fs.existsSync(file), false); await stop();
    stop = await run(); const t = fs.readFileSync(file, "utf8").trim(); assert.match(t, /^tapi_\S{20,}$/); if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.ok(!fs.readdirSync(data).some(f => f !== "_admin-token.txt" && fs.statSync(path.join(data, f)).isFile() && fs.readFileSync(path.join(data, f), "utf8").includes(t)), "written nowhere else");
    await stop(); const b = BK.backup(data, path.join(dir, "b")); stop = await run();
    const stolen = fs.readFileSync(path.join((await b).dir, "data", "_admin-token.txt"), "utf8").trim(); assert.equal(stolen, t, "the same after a restart");
    assert.equal((await get("/v1/tasks", stolen)).status, 401); const act = (await (await get("/v1/devices/activity", TOKEN_A)).json()).activity.filter(e => e.kind === "secret-decoy"); assert.equal(act.length, 1); assert.equal(act[0].name, "_admin-token.txt");
    await stop();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("DCY-04 decoys in the owner's list", async () => {
  const h = await start();
  try {
    const real = await token(h); assert.equal((await make(h, " ")).status, 400); const d = (await make(h, "note <b>")).json; const list = async () => (await h.api("GET", "/v1/access", { headers: HOME })).json.secrets.filter(s => s.decoy);
    assert.deepEqual((await list()).map(s => [s.kind, s.name, s.id]), [["decoy", "note <b>", d.id]]);
    for (const [m, p, b] of [["POST", "/v1/access/decoys", { label: "x" }], ["GET", "/v1/access"], ["POST", "/v1/access/decoys/release", {}]]) assert.equal((await h.api(m, p, { body: b, token: real, headers: HOME })).status, 403, p);
    assert.equal((await h.api("POST", `/v1/access/decoy/${d.id}`, { body: { action: "pause" }, headers: HOME })).status, 404, "nothing to pause");
    await h.api("POST", "/v1/access/cut-off", { body: {}, headers: HOME }); assert.equal((await list()).length, 1, "still watching after the cut-off");
    await h.api("GET", "/v1/tasks", { token: d.secret, headers: THIEF }); await told(h, HOME);
    const files = []; (function walk(x) { for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? walk(path.join(x, e.name)) : files.push(path.join(x, e.name)); })(h.dataDir);
    for (const f of files) { const t = fs.readFileSync(f, "utf8"); assert.ok(!t.includes(d.secret), f); if (!/_audit/.test(f)) assert.ok(!t.includes("203.0.113.9"), f); }
    assert.equal((await h.api("POST", `/v1/access/decoy/${d.id}`, { body: { action: "revoke" }, headers: HOME })).status, 200); assert.equal((await list()).length, 0);
    for (let i = 0; i < 10; i++) assert.equal((await make(h, "d" + i)).status, 200); assert.equal((await make(h, "one more")).status, 409);
  } finally { await h.close(); }
});

test("DCY-05 bounded notices", async () => {
  const h = await start({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "0", TRELLIS_SYNC_RATE_MAX: "0" });
  try {
    for (let i = 0; i < 14; i++) await token(h); // the hour's ordinary notices are used up
    const d = (await make(h)).json; for (let i = 0; i < 60; i++) await h.api("GET", "/v1/tasks", { token: d.secret, headers: at(`203.0.${i}.9`) });
    const n = (await told(h, HOME)).length; assert.ok(n >= 30 && n <= 50, "told " + n);
  } finally { await h.close(); }
});
