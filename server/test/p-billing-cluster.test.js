"use strict";
/* Billing in cluster mode (package p-billing; src/cluster/proxy.js routes POST /billing/stripe/webhook by the Stripe
 * customer → "tbc_" + id in the secret index). Real node, control and proxy processes; a local fake Stripe server and a
 * local fake SMTP server in this process; never the network. Test ids PBC-xx.
 *   PBC-01 an account signs up and checks out through the proxy; the customer made on its node reaches the cluster's
 *          index; a signed webhook sent to the proxy lands on that node and sets the plan; an unknown customer is
 *          acknowledged and ignored */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { client, tokenIn, PASS, fakeSmtp } = require("./p-accounts-helpers");
const { fakeStripe, plansFile, subObj, KEY, WHSEC } = require("./p-billing-helpers");
const { sign } = require("../src/billing-stripe");

/** POST a signed event to base's webhook → {status, json}. */
async function deliver(base, type, object) {
  const raw = JSON.stringify({ id: "evt_" + crypto.randomBytes(10).toString("hex"), object: "event", type, created: Math.floor(Date.now() / 1000), livemode: false, data: { object } });
  const r = await fetch(base + "/billing/stripe/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": sign(raw, WHSEC, Math.floor(Date.now() / 1000)) }, body: raw });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test("PBC-01 checkout and a webhook through the routing proxy reach the account's node", { timeout: 120000 }, async () => {
  const smtp = await fakeSmtp(); const stripe = await fakeStripe();
  const c = await H.startCluster({ nodes: 2, envNode: { TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: "cluster-saas-secret-0123456789abcdefghijkl", TRELLIS_SYNC_SAAS_SIGNUP_MAX: "0", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0",
    TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(smtp.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_USER: "u", TRELLIS_SYNC_SMTP_PASS: "p", TRELLIS_SYNC_SMTP_FROM: "Trellis <noreply@example.org>",
    TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: plansFile(), TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC, TRELLIS_SYNC_BILLING_STRIPE_API: stripe.base } });
  try {
    const email = "payer@example.org";
    const b = client(c.proxy.base);
    assert.equal((await b.call("POST", "/account/api/signup", { email, passphrase: PASS })).status, 202);
    const m = await H.waitUntil(async () => smtp.messages.find(x => x.to.includes(email) && x.text.includes("#trellis-verify=")), 15000, "no verification mail");
    assert.equal((await b.call("POST", "/account/api/verify", { token: tokenIn(m.text, "verify"), passphrase: PASS })).status, 201);
    const co = await b.call("POST", "/account/api/billing/checkout", { plan: "pro" });
    assert.equal(co.status, 200, co.text);
    const cus = stripe.last("/v1/checkout/sessions").form.customer;
    // the proxy learns tbc_<customer> from the node's index, then routes the webhook there
    const hash = crypto.createHash("sha256").update("tbc_" + cus).digest("hex").slice(0, 32);
    await H.waitUntil(async () => {
      for (const n of c.nodes) { const res = await fetch(n.base + "/_cluster/index", { headers: { Authorization: "Bearer " + H.NODE_TOKEN } }); if ((await res.text()).includes(hash)) return true; }
      return null;
    }, 15000, "the customer never reached a node's index");
    const r = await H.waitUntil(async () => { const x = await deliver(c.proxy.base, "customer.subscription.created", subObj({ id: "sub_cluster0001", customer: cus })); return x.status === 200 && x.json && x.json.handled ? x : null; }, 15000, "the webhook never reached the account's node");
    assert.equal(r.json.handled, true);
    assert.equal((await b.call("GET", "/account/api/me")).json.plan, "pro");
    const unknown = await deliver(c.proxy.base, "customer.subscription.created", subObj({ id: "sub_cluster0002", customer: "cus_nobody000001" }));
    assert.equal(unknown.status, 200); assert.equal(unknown.json.ignored, "customer");
  } finally { await c.stop(); await smtp.close(); await stripe.close(); }
});
