"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadConfig } = require("../src/config");
const { createApp } = require("../src/app");
const { createLogger } = require("../src/log");

const TOKEN_A = "token-alpha-0123456789abcdef";
const TOKEN_B = "token-bravo-0123456789abcdef";

async function startApp(env = {}, opts = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-sync-test-"));
  const config = loadConfig(Object.assign({ TRELLIS_SYNC_TOKENS: `${TOKEN_A},${TOKEN_B}`, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0" }, env));
  const app = createApp(config, Object.assign({ logger: createLogger("silent") }, opts));
  await new Promise(r => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const api = async (method, p, { token = TOKEN_A, body, headers = {}, raw } = {}) => {
    const h = Object.assign({}, token ? { Authorization: `Bearer ${token}` } : {}, headers);
    let payload = raw;
    if (body !== undefined) { h["Content-Type"] = h["Content-Type"] || "application/json"; payload = typeof body === "string" ? body : JSON.stringify(body); }
    const res = await fetch(base + p, { method, headers: h, body: payload });
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, json, text, headers: res.headers };
  };
  const close = async () => { // retries: a write still landing as the server closes made rmdir fail (ENOTEMPTY), on a loaded machine for longer than 2 s
    await new Promise(r => app.server.close(r));
    for (let end = Date.now() + 15000; ;) { try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); return; } catch (e) { if (e.code !== "ENOTEMPTY" || Date.now() > end) throw e; await new Promise(r => setTimeout(r, 100)); } }
  };
  // Hostile text that the inbound gate now refuses at the API (control characters) can still sit in a store written before
  // the gate or by a non-HTTP path; tests of output-side escaping plant it here, behind the gate.
  const plantTask = (title, props = {}, token = TOKEN_A) => app.service.mutate(require("node:crypto").createHash("sha256").update(token).digest("hex"),
    (s, n) => require("../src/trellis").createTask(s, Object.assign({ title }, require("../src/trellis").cleanTaskFields(props, { allowTitle: false })), n, { explicitStatus: "status" in props }));
  return { app, base, api, close, dataDir, config, plantTask };
}

/** A Trellis device snapshot helper. */
function snap(deviceId, tasks = {}, extra = {}) {
  return Object.assign({ format: "trellis-sync", version: 1, deviceId, deviceName: deviceId, savedAt: Date.now(), tasks, projects: {}, settings: {}, tombstones: {} }, extra);
}
function task(id, title, extra = {}) {
  return Object.assign({ v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: 1, updatedAt: 1000, deletedAt: null }, extra);
}

/** A device's public keys as js/spaces/identity.js makes them (P-256 SPKI, base64) and their kid (step S8); the private keys are
    kept in the result too (signKey, dhKey: node:crypto KeyObjects) for tests that sign. */
function deviceKeys() {
  const crypto = require("node:crypto");
  const s = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), d = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const signPub = s.publicKey.export({ type: "spki", format: "der" }).toString("base64"), dhPub = d.publicKey.export({ type: "spki", format: "der" }).toString("base64");
  return { signPub, dhPub, kid: require("../src/space-e2e").kidOf(signPub, dhPub), signKey: s.privateKey, dhKey: d.privateKey };
}

/** A server with shared spaces on (src/spaces.js), no per-token or failed-auth limits (tests send many requests).
    h.mkSpace(name, body?, token?) creates a space ({spaceId, memberId, token}); h.member(spaceId, role, opts?) adds a
    member of that role directly (no invite) → {memberId, token, node}. */
async function startSpaces(env = {}, opts = {}) {
  const h = await startApp(Object.assign({ TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }, env), opts);
  let n = 0;
  h.keys = deviceKeys;
  h.mkSpace = async (name = "Team", body = {}, token = TOKEN_A) => {
    // an end-to-end encrypted space (step S8) needs the owner's public keys: made here unless the test brings its own
    const keys = body.e2e === true && !body.signPub ? deviceKeys() : null;
    const r = await h.api("POST", "/v1/spaces", { token, body: Object.assign({ name, node: "own" + (++n), memberName: "Olive" }, keys ? { signPub: keys.signPub, dhPub: keys.dhPub } : {}, body) });
    if (r.status !== 201) throw new Error("space create failed: " + r.status + " " + r.text);
    return Object.assign({ node: body.node || "own" + n }, keys ? { keys, kid: keys.kid } : {}, r.json);
  };
  h.member = async (spaceId, role, o = {}) => {
    const node = o.node || role.slice(0, 3) + (++n);
    const keys = o.signPub ? null : deviceKeys(); // public keys (kept by an e2e space: step S8)
    const r = await h.app.spaces.addMember(spaceId, Object.assign({ name: role, role: role === "pending" ? "editor" : role, node, status: role === "pending" ? "pending" : "active" }, keys ? { signPub: keys.signPub, dhPub: keys.dhPub } : {}, o));
    return Object.assign({ node }, keys ? { keys, kid: keys.kid } : {}, r);
  };
  return h;
}

/** Mark the library's e-mail address (email.to) as confirmed, as the confirmation link would (src/integrations.js). */
const ownMail = (h, token = TOKEN_A) => h.app.integrations.update(require("node:crypto").createHash("sha256").update(token).digest("hex"), c => { c.email.verifiedTo = String(c.email.to).trim().toLowerCase(); });
/** A wall-clock limit for a check of how much work something does (clean code audit TST-14): ms, stretched on a slow
 *  machine: × TRELLIS_TEST_TIME_SCALE when it is a number of at least 1, else × 3 when CI is set, else × 1. Only for
 *  work-cost checks (ReDoS, linear parsing, merge cost), whose fault is far slower than any of these factors; never for
 *  a bound that tells a deadline from a longer one (those keep their plain number). */
function timeLimit(ms) {
  const s = Number(process.env.TRELLIS_TEST_TIME_SCALE);
  return ms * (s >= 1 ? s : process.env.CI ? 3 : 1);
}

module.exports = { startApp, startSpaces, snap, task, deviceKeys, ownMail, timeLimit, TOKEN_A, TOKEN_B };
