/* Server administration refusals that no other test names by code (src/admin.js), for the clean code audit's item on the
   server's long handlers: before the administrator sign-in callback is split up, each refusal is pinned by its status, its
   code and its message, and each case checks that the administrator accounts and the server-wide settings in _admin.json
   are as they were (the sessions in it are left out of the comparison: a signed-in request may note when it was last used).
   ARF-01 bootstrap and sign-in: a wrong setup key, a bad name, a short password, a second bootstrap, a wrong or unknown
          name and password, the lock-out per name after 10 wrong passwords, no session, a code step out of turn
   ARF-02 the console: a taken name, removing yourself, an unknown administrator, a policy body that is not a boolean, a
          passkey sign-in with no passkey registered
   The accepted paths and the other codes are in test/admin-second-factor.test.js (LA-01..13) and test/admin-webauthn.test.js.
   Run: cd server && node --test test/admin-refusals.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");
const TOTP = require("../src/totp");

const PW = "correct horse battery";

/** The parts of _admin.json a refusal must leave alone: the accounts and the server-wide settings. */
function accountsOf(dataDir) {
  let j = {}; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, "_admin.json"), "utf8")); } catch { j = {}; }
  return JSON.stringify({ admins: j.admins || {}, settings: j.settings || {} });
}

/** Sends each case and checks its status, code and message, and that the accounts did not change. */
async function refuses(h, cases) {
  for (const c of cases) {
    const before = accountsOf(h.dataDir);
    const r = await c.send();
    const name = c.name + " → " + r.status + " " + r.text.slice(0, 160);
    assert.equal(r.status, c.status, name);
    assert.equal(r.json && r.json.code, c.code, name);
    if (c.msg) assert.match(r.json.error, c.msg, name);
    assert.equal(accountsOf(h.dataDir), before, c.name + ": the accounts did not change");
  }
}

describe("server administration refusals", () => {
  let h, now = Date.UTC(2026, 11, 4, 12, 0, 0), full, secret;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" }, { clock: () => new Date(now) });
  });
  after(() => h.close());
  const adm = (method, p, { body, session } = {}) => h.api(method, "/admin/api/" + p, { token: null, body, headers: session ? { Authorization: "Bearer " + session } : {} });
  const code = () => TOTP.totp(TOTP.base32Decode(secret), now);

  test("ARF-01 bootstrap and sign-in refusals", async () => {
    const boot = body => () => adm("POST", "bootstrap", { body: Object.assign({ setupKey: TOKEN_A, name: "alice", password: PW, bearer: true }, body) });
    await refuses(h, [
      { name: "bootstrap with a key that is no setup key", send: boot({ setupKey: "not-a-setup-key-0000000000" }), status: 401, code: "bad_setup_key", msg: /not a setup key of this server/ },
      { name: "bootstrap with a name holding a space", send: boot({ name: "a b" }), status: 400, code: "bad_name", msg: /letters, digits/ },
      { name: "bootstrap with an empty name", send: boot({ name: "" }), status: 400, code: "bad_name" },
      { name: "bootstrap with a short password", send: boot({ password: "short" }), status: 400, code: "weak_password", msg: /the password must be \d+ to \d+ characters/ },
      { name: "bootstrap with a password that is no string (the request gate answers)", send: boot({ password: 12345678901234 }), status: 400, code: "input_invalid" },
    ]);
    const b = await boot({})(); assert.equal(b.status, 201, b.text);
    const n = await adm("POST", "totp/new", { session: b.json.token, body: {} }); secret = n.json.secret;
    const c = await adm("POST", "totp/confirm", { session: b.json.token, body: { code: code() } }); assert.equal(c.status, 200, c.text);
    full = c.json.token;
    await refuses(h, [
      { name: "a second bootstrap", send: boot({ setupKey: TOKEN_B, name: "mallory" }), status: 409, code: "admin_exists", msg: /an administrator exists already/ },
      { name: "a wrong password", send: () => adm("POST", "login", { body: { name: "alice", password: "wrong password here" } }), status: 401, code: "bad_login", msg: /^wrong name or password$/ },
      { name: "an unknown name (the same answer)", send: () => adm("POST", "login", { body: { name: "nobody", password: PW } }), status: 401, code: "bad_login", msg: /^wrong name or password$/ },
      { name: "no password", send: () => adm("POST", "login", { body: { name: "alice" } }), status: 401, code: "bad_login" },
      { name: "a console call with no session", send: () => adm("GET", "admins"), status: 401, code: "signed_out", msg: /sign in first/ },
      { name: "a console call with a made-up session", send: () => adm("GET", "admins", { session: "made-up-session-token" }), status: 401, code: "signed_out" },
      { name: "a code step on a session that is not waiting for one", send: () => adm("POST", "login/mfa", { session: full, body: { code: "000000" } }), status: 409, code: "wrong_stage", msg: /not waiting for a code/ },
    ]);
    // the lock-out per name: 10 wrong passwords (2 above), then even the right one is refused with Retry-After
    for (let i = 0; i < 8; i++) assert.equal((await adm("POST", "login", { body: { name: "alice", password: "wrong " + i + " password" } })).status, 401);
    await refuses(h, [
      { name: "the right password once the name is locked", send: () => adm("POST", "login", { body: { name: "alice", password: PW } }), status: 429, code: "locked", msg: /too many wrong passwords for this name/ },
    ]);
    const locked = await adm("POST", "login", { body: { name: "alice", password: PW } });
    assert.ok(Number(locked.headers.get("retry-after")) >= 1, "Retry-After names the wait");
    now += 16 * 60000; // the 15-minute window ends
    const ok = await adm("POST", "login", { body: { name: "alice", password: PW, bearer: true } });
    assert.equal(ok.status, 200, "the name signs in again once the window ends: " + ok.text);
  });

  test("ARF-02 console refusals", async () => {
    const added = await adm("POST", "admins", { session: full, body: { name: "bob", password: PW } });
    assert.equal(added.status, 201, added.text);
    await refuses(h, [
      { name: "a name that is taken", send: () => adm("POST", "admins", { session: full, body: { name: "bob", password: PW } }), status: 409, code: "name_taken", msg: /that name is taken/ },
      { name: "a new administrator with a bad name", send: () => adm("POST", "admins", { session: full, body: { name: "b/ob", password: PW } }), status: 400, code: "bad_name" },
      { name: "a new administrator with a short password", send: () => adm("POST", "admins", { session: full, body: { name: "carol", password: "x" } }), status: 400, code: "weak_password" },
      { name: "removing yourself", send: async () => { const me = (await adm("GET", "admins", { session: full })).json.admins.find(a => a.name === "alice"); return adm("DELETE", "admins/" + me.id, { session: full, body: {} }); }, status: 409, code: "self", msg: /you cannot remove yourself/ },
      { name: "removing an unknown administrator", send: () => adm("DELETE", "admins/nosuchadmin", { session: full, body: {} }), status: 404, code: undefined, msg: /no such administrator/ },
      { name: "a policy for an unknown administrator", send: () => adm("POST", "admins/nosuchadmin/policy", { session: full, body: { requirePhishingResistant: true } }), status: 404, code: undefined, msg: /no such administrator/ },
      { name: "an administrator policy that is no boolean (the request gate answers)", send: () => adm("POST", "admins/" + added.json.id + "/policy", { session: full, body: { requirePhishingResistant: "yes" } }), status: 400, code: "input_invalid" },
      { name: "an administrator policy with no setting", send: () => adm("POST", "admins/" + added.json.id + "/policy", { session: full, body: {} }), status: 400, code: "bad_request", msg: /requirePhishingResistant: true \| false/ },
      { name: "a server policy with no setting", send: () => adm("PUT", "settings", { session: full, body: {} }), status: 400, code: "bad_request" },
      { name: "a passkey sign-in with no passkey registered", send: () => adm("POST", "webauthn/auth/options", { session: full, body: {} }), status: 409, code: "no_passkey", msg: /no passkey is registered/ },
    ]);
  });
});
