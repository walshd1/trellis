"use strict";
/* Wave Q (builder qb): administrator sign-in with Microsoft Entra ID (single- and multi-tenant) and Google Workspace (hd)
   through src/oidc.js, against the local fakes in test/fakes/qb-graph.js and qb-google.js (signed RS256 ID tokens, JWKS,
   discovery). Never a real provider.

   QBO-01  Entra multi-tenant: the {tenantid} issuer template is accepted; iss must be the template filled with the token's
           own tid; a token naming another tenant's issuer, or no tid, is refused; TRELLIS_SYNC_OIDC_TENANTS limits tenants;
           the allowed list may name the Entra object id (oid)
   QBO-02  Entra single-tenant: the tenant's own issuer only
   QBO-03  a discovery template that is not the configured issuer with its tenant segment swapped is refused
   QBO-04  Google Workspace: hd sent with the authorization request and required in the ID token
   Run: node --test server/test/admin-oidc-providers.test.js */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createOidc } = require("../src/oidc");
const { createFakeGraph } = require("./fakes/qb-graph");
const { createFakeGoogle } = require("./fakes/qb-google");
const { serve } = require("./fakes/qb-common");

let graph, google;
before(async () => { graph = await createFakeGraph(); google = await createFakeGoogle(); });
after(async () => { await graph.close(); await google.close(); });

const REDIRECT = "http://127.0.0.1:1/admin/oidc/callback";
/** start → the fake approves with spec → callback; → the result or the OidcError code. */
async function signIn(oidc, fake, spec = {}) {
  const s = await oidc.start({ redirectUri: REDIRECT });
  const { code } = fake.codes.approve(s.url, { spec, oidc: true });
  try { return { ok: await oidc.callback({ state: s.state, code, bind: s.bind }), url: s.url }; } catch (e) { return { err: e.code, msg: e.message, url: s.url }; }
}
const OID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

test("QBO-01 Entra multi-tenant: issuer template, tid, tenant list, oid", async () => {
  const cfg = { oidcAllowHosts: ["127.0.0.1"], oidcIssuer: graph.base + "/organizations/v2.0", oidcClientId: "ms-client", oidcClientSecret: "ms-secret", oidcAllowed: [OID] };
  let r = await signIn(createOidc({ config: cfg }), graph);
  assert.ok(r.ok, r.msg);
  assert.equal(r.ok.tid, graph.tid); assert.equal(r.ok.iss, `${graph.base}/${graph.tid}/v2.0`);
  const other = "99999999-8888-7777-6666-555555555555";
  // a token whose iss names another tenant than its tid
  r = await signIn(createOidc({ config: cfg }), graph, { claims: { iss: `${graph.base}/${other}/v2.0` } });
  assert.equal(r.err, "bad_iss");
  r = await signIn(createOidc({ config: cfg }), graph, { claims: { tid: undefined, iss: `${graph.base}/{tenantid}/v2.0` } });
  assert.equal(r.err, "bad_iss");
  // any tenant passes the issuer check, but the tenant list narrows it
  r = await signIn(createOidc({ config: cfg }), graph, { tid: other });
  assert.ok(r.ok, r.msg);
  r = await signIn(createOidc({ config: Object.assign({ oidcTenants: [graph.tid] }, cfg) }), graph, { tid: other });
  assert.equal(r.err, "bad_tenant");
  r = await signIn(createOidc({ config: Object.assign({ oidcTenants: [graph.tid] }, cfg) }), graph);
  assert.ok(r.ok);
  // not on the allowed list (neither sub, verified e-mail nor oid)
  r = await signIn(createOidc({ config: Object.assign({}, cfg, { oidcAllowed: ["someone-else"] }) }), graph);
  assert.equal(r.err, "not_allowed");
  // an unverified e-mail claim never matches (Entra's email is not verified)
  r = await signIn(createOidc({ config: Object.assign({}, cfg, { oidcAllowed: ["pat@contoso.example"] }) }), graph, { claims: { email: "pat@contoso.example" } });
  assert.equal(r.err, "not_allowed");
});

test("QBO-02 Entra single-tenant: only that tenant's issuer", async () => {
  const cfg = { oidcAllowHosts: ["127.0.0.1"], oidcIssuer: `${graph.base}/${graph.tid}/v2.0`, oidcClientId: "ms-client", oidcClientSecret: "ms-secret", oidcAllowed: ["pairwise-sub-1"] };
  let r = await signIn(createOidc({ config: cfg }), graph);
  assert.ok(r.ok, r.msg);
  r = await signIn(createOidc({ config: cfg }), graph, { tid: "99999999-8888-7777-6666-555555555555" });
  assert.equal(r.err, "bad_iss");
});

test("QBO-03 a discovery template that does not fit the configured issuer", async () => {
  const f = await serve((req, res, { json }) => json(200, { issuer: `${f.base}/{tenantid}/v2.0/extra`, authorization_endpoint: f.base + "/a", token_endpoint: f.base + "/t", jwks_uri: f.base + "/k" }));
  try {
    const o = createOidc({ config: { oidcAllowHosts: ["127.0.0.1"], oidcIssuer: f.base + "/organizations/v2.0", oidcClientId: "x" } });
    await assert.rejects(o.start({ redirectUri: REDIRECT }), e => e.code === "issuer_mismatch");
    const o2 = createOidc({ config: { oidcAllowHosts: ["127.0.0.1"], oidcIssuer: f.base + "/organizations/v2.0/extra2", oidcClientId: "x" } });
    await assert.rejects(o2.start({ redirectUri: REDIRECT }), e => e.code === "issuer_mismatch");
  } finally { await f.close(); }
});

test("QBO-04 Google Workspace: hd hint and hd claim", async () => {
  const cfg = { oidcAllowHosts: ["127.0.0.1"], oidcIssuer: google.base, oidcClientId: "g-client", oidcClientSecret: "g-secret", oidcAllowed: ["sam@example.edu"], oidcHostedDomain: "example.edu" };
  let r = await signIn(createOidc({ config: cfg }), google);
  assert.ok(r.ok, r.msg);
  assert.equal(new URL(r.url).searchParams.get("hd"), "example.edu");
  assert.equal(r.ok.hd, "example.edu");
  r = await signIn(createOidc({ config: cfg }), google, { claims: { hd: undefined } });
  assert.equal(r.err, "bad_hd");
  r = await signIn(createOidc({ config: cfg }), google, { claims: { hd: "gmail.example" } });
  assert.equal(r.err, "bad_hd");
  r = await signIn(createOidc({ config: Object.assign({}, cfg, { oidcHostedDomain: "" }) }), google, { claims: { hd: undefined } });
  assert.ok(r.ok, "no domain configured: any account on the allowed list");
});
