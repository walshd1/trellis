"use strict";
/* Feature switches in src/config.js share one strict on/off grammar.

   CF-01  1, true, yes, on turn a switch on and 0, false, no, off turn it off, in any letter case, for switches that are
          off by default and switches that are on by default; unset or empty keeps the default
   CF-02  any other word stops start-up with a message naming the variable, never its value
   CF-03  TRELLIS_SYNC_TRUST_PROXY: an on/off word or a number of hops; TRELLIS_SYNC_SIG_V1: on, off or unset (decided later)
   Run: cd server && node --test test/config-flags.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/config");

const BASE = { TRELLIS_SYNC_TOKENS: "token-alpha-0123456789abcdef", TRELLIS_SYNC_DATA_DIR: "/nonexistent/trellis-cf" };
const cfg = extra => loadConfig(Object.assign({}, BASE, extra));
const ON = ["1", "true", "yes", "on", "TRUE", "Yes", "ON", " on "];
const OFF = ["0", "false", "no", "off", "FALSE", "No", "OFF", " off "];
// variable → config key; the first group is off by default, the second on by default
const OFF_BY_DEFAULT = { TRELLIS_SYNC_SPACES: "spaces", TRELLIS_SYNC_HSTS: "hsts", TRELLIS_SYNC_LOG_REQUESTS: "logRequests", TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED: "convertSandboxRequired" };
const ON_BY_DEFAULT = { TRELLIS_SYNC_PUBLISH: "publish", TRELLIS_SYNC_LINK_PREVIEW: "linkPreview", TRELLIS_SYNC_ICS_FETCH: "icsFetch", TRELLIS_SYNC_DELTA: "delta", TRELLIS_SYNC_DELTA_GC: "deltaGc", TRELLIS_SYNC_LIVE: "live", TRELLIS_SYNC_NEXTCLOUD: "nextcloud", TRELLIS_SYNC_WEBDAV_PROXY: "webdavProxy", TRELLIS_SYNC_SAAS_SIGNUP: "saasSignup" };

test("CF-01 every accepted word, any letter case, on switches that are off or on by default; unset and empty keep the default", () => {
  for (const [groups, def] of [[OFF_BY_DEFAULT, false], [ON_BY_DEFAULT, true]]) {
    for (const [name, key] of Object.entries(groups)) {
      assert.equal(cfg({})[key], def, `${name} unset`);
      assert.equal(cfg({ [name]: "" })[key], def, `${name} empty`);
      for (const w of ON) assert.equal(cfg({ [name]: w })[key], true, `${name}=${w}`);
      for (const w of OFF) assert.equal(cfg({ [name]: w })[key], false, `${name}=${w}`);
    }
  }
});

test("CF-02 any other word stops start-up, naming the variable and not echoing the value", () => {
  for (const name of Object.keys(Object.assign({}, OFF_BY_DEFAULT, ON_BY_DEFAULT)).concat(["TRELLIS_SYNC_SIG_V1", "TRELLIS_SYNC_ADMIN_ALLOW_HTTP"])) {
    for (const w of ["disabled", "enable", "y", "2", "onn", "secret-looking-value-123"]) {
      assert.throws(() => cfg({ [name]: w }), e => e.message.includes(name) && /on\/off value/.test(e.message) && !e.message.includes("secret-looking"), `${name}=${w}`);
    }
  }
});

test("CF-03 trust proxy takes a word or a number of hops; sigV1 is on, off or unset", () => {
  assert.deepEqual([cfg({}).trustProxy, cfg({}).trustProxyHops], [false, 0]);
  for (const w of ON) assert.deepEqual([cfg({ TRELLIS_SYNC_TRUST_PROXY: w }).trustProxy, cfg({ TRELLIS_SYNC_TRUST_PROXY: w }).trustProxyHops], [true, 1], w);
  for (const w of OFF) assert.deepEqual([cfg({ TRELLIS_SYNC_TRUST_PROXY: w }).trustProxy, cfg({ TRELLIS_SYNC_TRUST_PROXY: w }).trustProxyHops], [false, 0], w);
  assert.equal(cfg({ TRELLIS_SYNC_TRUST_PROXY: "2" }).trustProxyHops, 2);
  assert.equal(cfg({ TRELLIS_SYNC_TRUST_PROXY: "40" }).trustProxyHops, 10, "capped at 10");
  assert.throws(() => cfg({ TRELLIS_SYNC_TRUST_PROXY: "proxy" }), /TRELLIS_SYNC_TRUST_PROXY/);
  assert.equal(cfg({}).sigV1, "");
  assert.equal(cfg({ TRELLIS_SYNC_SIG_V1: "On" }).sigV1, "on");
  assert.equal(cfg({ TRELLIS_SYNC_SIG_V1: "no" }).sigV1, "off");
});
