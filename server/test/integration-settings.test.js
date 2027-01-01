"use strict";
/* What a change of the integration settings keeps, cuts and refuses (src/integrations.js applyPatch: e-mail and task
   sources), on settings held in memory.

   INS-01  e-mail: each refusal with its message; a new address is confirmed anew, the same one in other letters is not;
           following starts from now; nothing outside the known fields is stored
   INS-02  task sources: each refusal; a source keeps what the change leaves out; lengths and the number of label rows are cut
   INS-03  a saved token stays only while its source keeps its type and destination
   Run: cd server && node --test test/integration-settings.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const { createIntegrations } = require("../src/integrations");

const NOW = Date.UTC(2026, 10, 16);
const { applyPatch } = createIntegrations({ store: { dataDir: os.tmpdir() }, service: {}, config: {}, clock: () => new Date(NOW), fetchImpl: async () => { throw new Error("no requests here"); } });
const settings = (email = {}, sources = []) => ({ email: Object.assign({ to: "", reminders: false, digest: false, digestTime: "08:00", follow: false, followEvents: ["state"], followMine: false, lastFollow: 0 }, email), sources, sourcesAuto: 0 });
const refusal = (c, body) => { try { applyPatch(c, body); return null; } catch (e) { return [e.status, e.message]; } };

test("INS-01 the e-mail settings", () => {
  for (const [body, message] of [
    [null, "send a JSON object"], ["x", "send a JSON object"],
    [{ email: { to: "nobody", digestTime: "x" } }, "email.to must be an e-mail address"], [{ email: { to: null } }, "email.to must be an e-mail address"], [{ email: { to: "a@" + "b".repeat(250) + ".example" } }, "email.to must be an e-mail address"],
    [{ email: { digestTime: "8:00", followEvents: 1 } }, "email.digestTime must be HH:MM"], [{ email: { followEvents: ["state", "odd"], digest: true } }, "followEvents must list state, prop, comment, mention, assign"],
    ...["reminders", "digest", "follow"].map(k => [{ email: { [k]: true } }, "set email.to before turning on e-mail"]),
    ...[-1, 1441, 1.5, "x"].map(n => [{ sourcesAuto: n }, "sourcesAuto is minutes between 0 and 1440"]),
  ]) assert.deepEqual(refusal(settings(), body), [400, message], JSON.stringify(body));
  const c = settings({ to: "a@b.example", verifiedTo: "a@b.example", verify: { hash: "h" } });
  applyPatch(c, { email: { to: " A@B.example " } });
  assert.equal(c.email.to, "A@B.example"); assert.equal(c.email.verifiedTo, "a@b.example", "the same address: still confirmed");
  applyPatch(c, { email: { follow: 1, followMine: 1, followEvents: ["prop", "state", "prop"], reminders: "y", digest: 1, digestTime: "23:59", extra: 1, verifiedTo: "x@y.example" }, sourcesAuto: 2, other: 1 });
  assert.deepEqual(c, { email: { to: "A@B.example", reminders: true, digest: true, digestTime: "23:59", follow: true, followEvents: ["prop", "state"], followMine: true, lastFollow: NOW, verifiedTo: "a@b.example", verify: { hash: "h" } }, sources: [], sourcesAuto: 5 });
  c.email.lastFollow = 7; applyPatch(c, { email: { follow: true } }); assert.equal(c.email.lastFollow, 7, "already on: the history is not skipped");
  applyPatch(c, { email: { to: "c@b.example" } });
  assert.ok(!("verifiedTo" in c.email) && !("verify" in c.email), "another address is confirmed anew");
  assert.deepEqual(refusal(c, { email: { to: "" } }), [400, "set email.to before turning on e-mail"]);
});

test("INS-02 the task sources", () => {
  assert.deepEqual(refusal(settings(), { sources: Array(21).fill({ type: "github" }) }), [400, "at most 20 sources"]);
  for (const s of [null, { type: "odd" }, {}]) assert.match(refusal(settings(), { sources: [s] })[1], /^source type must be one of github, gitlab, mstodo/);
  for (const baseUrl of ["ftp://a.example", "a.example", "https://a b"]) assert.deepEqual(refusal(settings(), { sources: [{ type: "gitlab", baseUrl }] }), [400, "baseUrl must be an http(s) URL"]);
  const long = "x".repeat(9000), c = settings();
  applyPatch(c, { sources: [{ type: "gitlab", id: "mine", label: long, baseUrl: " https://git.example ", projectName: long, user: " " + long, writeBack: 1, planId: long, bucketId: long, includeUnassigned: 1, titleTpl: " " + long, projectTpl: " " + long,
    labelMap: Array(60).fill({ label: " bug ", to: "tag:bug" }).concat([{ label: "", to: "tag:x" }]), token: " " + long, refreshToken: long, clientId: long, tenant: long, lastSync: "no", lastError: "no", expiresAt: 5 }] });
  const s = c.sources[0];
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "string" && v.length > 40 ? v.length : Array.isArray(v) ? [v.length, v[0]] : v])),
    { id: "mine", type: "gitlab", label: 80, baseUrl: "https://git.example", projectName: 120, user: 254, writeBack: true, planId: 200, bucketId: 200, includeUnassigned: true, titleTpl: 300, projectTpl: 200, labelMap: [50, { label: "bug", to: "tag:bug" }], token: 4096, refreshToken: 8192, auth: "", clientId: 200, tenant: 200, expiresAt: null, lastSync: null, lastError: null });
  Object.assign(s, { expiresAt: 5, lastSync: "then", lastError: "broken" });
  const before = structuredClone(s);
  applyPatch(c, { sources: [{ id: "mine", type: "gitlab" }] });
  assert.deepEqual(c.sources, [Object.assign(before, { lastError: null })], "left out: kept");
  applyPatch(c, { sources: [{ type: "github", id: "bad id" }] });
  assert.match(c.sources[0].id, /^[0-9a-f-]{36}$/); assert.equal(c.sources[0].label, null); assert.deepEqual(c.sources[0].labelMap, []);
});

test("INS-03 a saved token does not follow its source to another destination or type", () => {
  const saved = { id: "s1", type: "gitlab", baseUrl: "https://git.example/a", token: "T", refreshToken: "R" };
  const after = change => { const c = settings({}, [Object.assign({}, saved)]); applyPatch(c, { sources: [Object.assign({ id: "s1", type: "gitlab" }, change)] }); return [c.sources[0].baseUrl, c.sources[0].token, c.sources[0].refreshToken]; };
  assert.deepEqual(after({}), ["https://git.example/a", "T", "R"]);
  assert.deepEqual(after({ baseUrl: "HTTPS://GIT.example:443/b" }), ["HTTPS://GIT.example:443/b", "T", "R"], "the same host and port");
  for (const baseUrl of ["http://git.example/a", "https://git.example:8443/a", "https://other.example/a"]) assert.deepEqual(after({ baseUrl }), [baseUrl, "", ""]);
  assert.deepEqual(after({ type: "github" }), ["https://git.example/a", "", ""]);
  assert.deepEqual(after({ auth: "workspace", baseUrl: "https://git.example/a" }), ["", "", ""], "a workspace source has no address of its own");
  assert.deepEqual(after({ baseUrl: "https://other.example", token: "N" }), ["https://other.example", "N", ""]);
  assert.deepEqual(after({ id: "s2" }), ["", "", ""], "another source");
});
