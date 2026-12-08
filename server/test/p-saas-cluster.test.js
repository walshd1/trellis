"use strict";
/* The hosted service across a cluster (packages p-accounts, p-edge, p-billing with o-scale; src/cluster/peer.js): real
 * node, control and proxy processes; a local fake SMTP server and a local fake Stripe server in this process; never the
 * network. Test ids PSC-xx.
 *   PSC-01 an account on one node accepts an invitation to an organisation on the other, then sees and leaves it
 *   PSC-02 a passkey sign-in challenge works once in the whole cluster: replayed on the node its library moved to, refused
 *   PSC-03 the administrator console (on the control node) lists and changes accounts and subscriptions of every node
 *   PSC-04 the sign-up limit and the abuse controls count across nodes; with the control node gone, per node (fail safe) */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { api, waitUntil, NODE_TOKEN, tmpDir } = H;
const { client, tokenIn, PASS, fakeSmtp } = require("./p-accounts-helpers");
const { fakeStripe, plansFile, KEY, WHSEC } = require("./p-billing-helpers");
const { softKey } = require("./webauthn-soft");
const TOTP = require("../src/totp");
const CLI = require("../src/admin-cli");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const SECRET = "cluster-saas-secret-0123456789abcdefghijkl";
const ORIGIN = "https://app.example.test";
const smtpEnv = smtp => ({ TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(smtp.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_USER: "u", TRELLIS_SYNC_SMTP_PASS: "p", TRELLIS_SYNC_SMTP_FROM: "Trellis <noreply@example.org>" });

/** Sign up and verify email through the proxy → a signed-in client with .node (the node holding the account) and .id. */
async function signup(c, smtp, email) {
  const b = client(c.proxy.base);
  const s = await b.call("POST", "/account/api/signup", { email, passphrase: PASS });
  assert.equal(s.status, 202, s.text);
  const m = await waitUntil(async () => smtp.messages.find(x => x.to.includes(email) && x.text.includes("#trellis-verify=")), 15000, "no verification mail for " + email);
  const v = await b.call("POST", "/account/api/verify", { token: tokenIn(m.text, "verify"), passphrase: PASS });
  assert.equal(v.status, 201, v.text);
  const me = await b.call("GET", "/account/api/me");
  assert.equal(me.status, 200, me.text);
  b.node = me.headers.get("x-trellis-node"); b.id = me.json.id; b.email = email;
  return b;
}
/** Sign up accounts until one lands on a node other than `notOn` (the ring spreads addresses over the nodes). */
async function signupElsewhere(c, smtp, prefix, notOn) {
  for (let i = 0; i < 24; i++) { const b = await signup(c, smtp, `${prefix}${i}@example.org`); if (b.node !== notOn) return b; }
  throw new Error("no address landed on another node");
}
/** An administrator session on the control node, through the proxy (password and TOTP, as test O-CT-04). */
async function adminSession(P, PW) {
  const adm = (method, p, { body, session } = {}) => api(P, method, "/admin/api/" + p, { token: null, body, headers: session ? { Authorization: "Bearer " + session } : {} });
  const l = await adm("POST", "login", { body: { name: "root", password: PW, bearer: true } });
  assert.equal(l.status, 200, l.text);
  const n = await adm("POST", "totp/new", { session: l.json.token, body: {} });
  const cf = await adm("POST", "totp/confirm", { session: l.json.token, body: { code: TOTP.totp(TOTP.base32Decode(n.json.secret), Date.now()) } });
  assert.equal(cf.status, 200, cf.text);
  return (method, p, body) => adm(method, p, { body, session: cf.json.token });
}

test("PSC-01..03 organisations, passkeys and the admin console across two nodes", { timeout: 240000 }, async t => {
  const smtp = await fakeSmtp(); const stripe = await fakeStripe();
  const controlDir = tmpDir("control-saas");
  const PW = "correct horse battery staple";
  assert.equal(await CLI.main(["admin", "create", "root", "--data-dir", controlDir], { env: {}, out: () => {}, err: () => {}, readSecret: async () => PW }), 0);
  const c = await H.startCluster({ nodes: 2, controlDir, envNode: Object.assign({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: SECRET, TRELLIS_SYNC_SAAS_SIGNUP_MAX: "0", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0",
    TRELLIS_SYNC_SAAS_RP_ID: "app.example.test", TRELLIS_SYNC_SAAS_ORIGIN: ORIGIN,
    TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: plansFile(), TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC, TRELLIS_SYNC_BILLING_STRIPE_API: stripe.base }, smtpEnv(smtp)) });
  t.after(async () => { await c.stop(); await smtp.close(); await stripe.close(); });
  const owner = await signup(c, smtp, "owner@example.org");
  const member = await signupElsewhere(c, smtp, "member", owner.node);
  assert.notEqual(member.node, owner.node);

  await t.test("PSC-01 an invitation to an organisation on another node is accepted; the member sees and leaves it", async () => {
    const org = await owner.call("POST", "/account/api/orgs", { name: "Acme" });
    assert.equal(org.status, 201, org.text);
    const inv = await owner.call("POST", `/account/api/orgs/${org.json.id}/invites`, { email: member.email });
    assert.equal(inv.status, 201, inv.text);
    const m = await waitUntil(async () => smtp.messages.find(x => x.to.includes(member.email) && x.text.includes("#trellis-invite=")), 15000, "no invitation mail");
    const token = tokenIn(m.text, "invite");
    // the proxy routes by the invite token to the organisation's node, which does not hold the member's session
    const acc = await member.call("POST", "/account/api/orgs/accept", { token });
    assert.equal(acc.status, 200, acc.text);
    assert.equal(acc.headers.get("x-trellis-node"), owner.node, "accepted on the organisation's node");
    assert.deepEqual(acc.json.org, { id: org.json.id, name: "Acme", role: "member" });
    assert.equal((await member.call("POST", "/account/api/orgs/accept", { token })).status, 410, "an invitation works once");
    // the member's own node lists the organisation (asked of the organisation's node) and its account knows the role
    const mine = await member.call("GET", "/account/api/orgs");
    assert.equal(mine.status, 200, mine.text);
    assert.equal(mine.headers.get("x-trellis-node"), member.node);
    assert.deepEqual(mine.json.orgs.map(o => [o.id, o.name, o.role]), [[org.json.id, "Acme", "member"]]);
    assert.deepEqual((await member.call("GET", "/account/api/me")).json.orgs, [{ id: org.json.id, role: "member" }]);
    // the organisation's routes work for the member (its session is checked by its own node) and for the owner
    const view = await member.call("GET", `/account/api/orgs/${org.json.id}`);
    assert.equal(view.status, 200, view.text);
    assert.deepEqual(view.json.members.map(x => x.email).sort(), [member.email, "owner@example.org"]);
    assert.equal(view.json.myRole, "member");
    assert.equal((await owner.call("GET", `/account/api/orgs/${org.json.id}`)).json.members.length, 2);
    // the owner makes the member an admin: the role reaches the member's account on its node
    assert.equal((await owner.call("PATCH", `/account/api/orgs/${org.json.id}/members/${member.id}`, { role: "admin" })).status, 200);
    await waitUntil(async () => (await member.call("GET", "/account/api/me")).json.orgs[0].role === "admin", 5000, "the role did not reach the member's account");
    // a stranger's session (on either node) sees nothing
    const stranger = await signup(c, smtp, "stranger@example.org");
    assert.equal((await stranger.call("GET", `/account/api/orgs/${org.json.id}`)).status, 404);
    // leaving: the organisation's node drops the member, the member's node forgets the organisation
    const leave = await member.call("DELETE", `/account/api/orgs/${org.json.id}/members/${member.id}`, {});
    assert.equal(leave.status, 200, leave.text);
    assert.deepEqual((await member.call("GET", "/account/api/me")).json.orgs, []);
    assert.equal((await owner.call("GET", `/account/api/orgs/${org.json.id}`)).json.members.length, 1);
  });

  await t.test("PSC-02 a passkey challenge replayed on another node is refused", async () => {
    const k = softKey({ counter: false }); // a synced passkey: no signature counter to catch a replay
    const o = await member.call("POST", "/account/api/passkeys/options", { passphrase: PASS });
    assert.equal(o.status, 200, o.text);
    const add = await member.call("POST", "/account/api/passkeys", { name: "Phone", credential: k.create(o.json.publicKey, ORIGIN) });
    assert.equal(add.status, 201, add.text);
    // the sign-in options come from whichever node the proxy picks; the sign-in goes to the account's node
    const so = await client(c.proxy.base).call("POST", "/account/api/signin/passkey/options", {});
    assert.equal(so.status, 200, so.text);
    const assertion = k.get(so.json.publicKey, ORIGIN);
    const first = await client(c.proxy.base).call("POST", "/account/api/signin/passkey", { credential: assertion });
    assert.equal(first.status, 200, first.text);
    assert.equal(first.headers.get("x-trellis-node"), member.node);
    assert.equal((await client(c.proxy.base).call("POST", "/account/api/signin/passkey", { credential: assertion })).status, 401, "replayed on the same node");
    // the account's library moves to the other node; the same assertion replayed there is refused too
    const other = c.nodes.find(n => n.id !== member.node);
    const h32 = sha("tpu_" + k.userHandle).slice(0, 32);
    const res = await fetch(c.nodes.find(n => n.id === member.node).base + "/_cluster/index", { headers: { Authorization: "Bearer " + NODE_TOKEN } });
    const ns = new Map((await res.text()).trim().split("\n").map(l => JSON.parse(l)).filter(Array.isArray)).get(h32);
    assert.match(String(ns), /^[a-f0-9]{64}$/);
    const mv = await c.ctl("POST", "/cluster/moves", { prefix: ns, to: other.id });
    assert.equal(mv.status, 200, mv.text);
    const done = await H.waitMoves(c, 60000);
    assert.equal(done.done[0].phase, "done", JSON.stringify(done.done[0]));
    const replay = await waitUntil(async () => { const r = await client(c.proxy.base).call("POST", "/account/api/signin/passkey", { credential: assertion }); return r.headers.get("x-trellis-node") === other.id ? r : null; }, 15000, "the proxy never routed to the new node");
    assert.equal(replay.status, 401, "a challenge spent on its issuing node can't be used on another: " + replay.text);
    // a fresh challenge still signs in on the new node
    const so2 = await client(c.proxy.base).call("POST", "/account/api/signin/passkey/options", {});
    const ok = await client(c.proxy.base).call("POST", "/account/api/signin/passkey", { credential: k.get(so2.json.publicKey, ORIGIN) });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.headers.get("x-trellis-node"), other.id);
    member.node = other.id;
  });

  await t.test("PSC-03 the admin console lists and changes the accounts and subscriptions of every node", async () => {
    const adm = await adminSession(c.proxy.base, PW);
    const third = await signupElsewhere(c, smtp, "third", owner.node); // the member's library moved to the owner's node (PSC-02)
    const f = await adm("GET", "features");
    assert.equal(f.status, 200, f.text);
    assert.equal(f.json.accounts, true); assert.equal(f.json.billing, true);
    const list = await adm("GET", "accounts");
    assert.equal(list.status, 200, list.text);
    const byEmail = Object.fromEntries(list.json.accounts.map(a => [a.email, a]));
    assert.ok(byEmail["owner@example.org"] && byEmail[member.email], JSON.stringify(list.json));
    assert.equal(byEmail["owner@example.org"].node, owner.node);
    assert.equal(byEmail[member.email].node, member.node);
    assert.equal(byEmail[third.email].node, third.node);
    assert.deepEqual([...new Set(list.json.accounts.map(a => a.node))].sort(), ["n1", "n2"], "accounts from both nodes");
    // one account's routes reach the node holding it
    const one = await adm("GET", "accounts/" + member.id);
    assert.equal(one.status, 200, one.text); assert.equal(one.json.email, member.email); assert.equal(one.json.node, member.node);
    assert.equal((await adm("GET", "accounts/" + "A".repeat(22))).status, 404);
    // a comp given through the control node lands on the account's node and shows in the merged subscriptions
    const comp = await adm("POST", `billing/accounts/${member.id}/plan`, { plan: "pro" });
    assert.equal(comp.status, 200, comp.text);
    assert.equal((await member.call("GET", "/account/api/me")).json.plan, "pro");
    const subs = await adm("GET", "billing/subscriptions");
    assert.equal(subs.status, 200, subs.text);
    const s = subs.json.subscriptions.find(x => x.id === member.id);
    assert.ok(s, JSON.stringify(subs.json)); assert.equal(s.node, member.node); assert.equal(s.comp.plan, "pro");
    assert.equal((await adm("GET", "billing")).status, 200);
    // deletion scheduled and cancelled through the control node
    assert.equal((await adm("POST", `accounts/${owner.id}/delete`, { confirm: true })).status, 409, "an owner of an organisation is refused, as on one server");
    const del = await adm("POST", `accounts/${member.id}/delete`, { confirm: true });
    assert.equal(del.status, 202, del.text);
    assert.equal((await adm("POST", `accounts/${member.id}/delete/cancel`, {})).status, 200);
  });
});

test("PSC-04 sign-up limits and abuse controls count across nodes; per node when the control node is gone", { timeout: 120000 }, async t => {
  const smtp = await fakeSmtp();
  const abuseEnv = { TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_ABUSE_LIMITS: "reset:3/100/3600,signup:100/100/3600" };
  const c = await H.startCluster({ nodes: 2, envControl: abuseEnv, envNode: Object.assign({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: SECRET, TRELLIS_SYNC_SAAS_SIGNUP_MAX: "3", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0", TRELLIS_SYNC_SAAS_RESET_MAX: "0" }, abuseEnv, smtpEnv(smtp)) });
  t.after(async () => { await c.stop(); await smtp.close(); });
  const [n1, n2] = c.nodes;
  /** POST an account route on a node as the routing proxy would, for client address ip. */
  const post = (n, p, ip, body) => api(n.base, "POST", p, { token: null, body, headers: { "X-Trellis-Node-Token": NODE_TOKEN, "X-Trellis-Client-IP": ip } });
  let i = 0; const mail = () => `limit${i++}@example.org`;
  // sign-ups (TRELLIS_SYNC_SAAS_SIGNUP_MAX=3 per address and hour): two on each node, the fourth is refused
  const su = [];
  for (const n of [n1, n2, n1, n2]) su.push((await post(n, "/account/api/signup", "203.0.113.10", { email: mail(), passphrase: PASS })).status);
  assert.deepEqual(su, [202, 202, 202, 429], "the sign-up limit holds across nodes");
  // abuse controls (reset: 3 per address): two on each node, the fourth is refused by the control node's verdict
  const rs = [];
  for (const n of [n1, n2, n1, n2]) { const r = await post(n, "/account/api/reset-request", "203.0.113.20", { email: mail() }); rs.push(r.status + (r.json && r.json.code ? ":" + r.json.code : "")); }
  assert.deepEqual(rs, ["202", "202", "202", "429:rate_ip"], "the abuse limit holds across nodes");
  // another address is not affected
  assert.equal((await post(n2, "/account/api/reset-request", "203.0.113.21", { email: mail() })).status, 202);
  // the control node is gone: each node decides on its own again (fail safe: limits still apply, per node)
  await c.control.stop("SIGKILL");
  const alone = [];
  for (let k = 0; k < 4; k++) { const r = await post(n1, "/account/api/reset-request", "203.0.113.30", { email: mail() }); alone.push(r.status); }
  assert.deepEqual(alone, [202, 202, 202, 429], "per-node limits when the control node can't be asked");
});
