"use strict";
/* Shared set-up for the package p-edge tests (status-page*.test.js, abuse*.test.js): a server with a clock the test moves,
   an enrolled administrator (bootstrap with the setup key, TOTP) and a bearer admin session, and the server lock file
   written so /ready (and so the status page's "Sync API") answers ready. Local fakes only. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { startApp, TOKEN_A } = require("./helpers");
const TOTP = require("../src/totp");

const PW = "correct horse battery";

/** start(env, opts) → the startApp handle plus t (the clock), tick(ms), adm(method, path, {body, session}), enrol(). */
async function start(env = {}, opts = {}) {
  const t = { now: Date.UTC(2026, 11, 4, 12, 0, 0) };
  const h = await startApp(Object.assign({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_WEB_DIR: "off" }, env), Object.assign({ clock: () => new Date(t.now) }, opts));
  h.t = t;
  h.tick = ms => { t.now += ms; };
  h.lock = () => fs.writeFileSync(path.join(h.dataDir, "_server.lock"), JSON.stringify({ pid: process.pid }));
  h.adm = (method, p, { body, session, headers = {} } = {}) => h.api(method, "/admin/api/" + p, { token: null, body, headers: Object.assign(session ? { Authorization: "Bearer " + session } : {}, method === "DELETE" ? { "Content-Type": "application/json" } : {}, headers) }); // admin writes are JSON only (src/admin.js checkWrite)
  h.code = (secret, steps = 0) => TOTP.totp(TOTP.base32Decode(secret), t.now + steps * 30000);
  /** Bootstrap the first administrator and enrol TOTP → a full bearer session token. */
  h.enrol = async (name = "alice") => {
    const b = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name, password: PW, bearer: true } });
    assert.equal(b.status, 201, b.text);
    const n = await h.adm("POST", "totp/new", { session: b.json.token, body: {} });
    const c = await h.adm("POST", "totp/confirm", { session: b.json.token, body: { code: h.code(n.json.secret) } });
    assert.equal(c.status, 200, c.text);
    return c.json.token;
  };
  /** The audit log's events (DATA_DIR/_audit.log). */
  h.audit = () => { try { return fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch (e) { return []; } };
  return h;
}

/** GET / POST without a token → {status, text, headers}. */
async function get(h, p, o = {}) { const r = await fetch(h.base + p, o); return { status: r.status, text: await r.text(), headers: r.headers }; }

module.exports = { start, get, PW };
