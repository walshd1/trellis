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
  const close = async () => { await new Promise(r => app.server.close(r)); fs.rmSync(dataDir, { recursive: true, force: true }); };
  return { app, base, api, close, dataDir, config };
}

/** A Trellis device snapshot helper. */
function snap(deviceId, tasks = {}, extra = {}) {
  return Object.assign({ format: "trellis-sync", version: 1, deviceId, deviceName: deviceId, savedAt: Date.now(), tasks, projects: {}, settings: {}, tombstones: {} }, extra);
}
function task(id, title, extra = {}) {
  return Object.assign({ v: 2, id, title, notes: "", status: "next", contexts: [], tags: [], priority: 0, createdAt: 1, updatedAt: 1000, deletedAt: null }, extra);
}

module.exports = { startApp, snap, task, TOKEN_A, TOKEN_B };
