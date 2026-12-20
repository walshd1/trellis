"use strict";
/* Hosted billing: seats, organisation plans for members, deletion withdrawal and Stripe Tax (src/billing.js,
 * billing-plans.js, billing-config.js; src/accounts.js orgPlansOf; src/account-orgs.js seat events). Against the local fake
 * Stripe server (test/p-billing-helpers.js); never the network.
 *   PBG-01 open invitations are billed as seats: an invite raises the subscription quantity, a revoke or an expired invite
 *          lowers it, and a checkout counts open invitations
 *   PBG-02 an organisation plan's memberLimits raise its members' own library limits while they belong to it (the more
 *          generous value per limit); leaving ends it; memberLimits is validated (org plans only, known keys)
 *   PBG-03 withdrawing an account deletion resumes the subscription the request had set to end (audited billing.resume),
 *          but not one the person had cancelled in the portal
 *   PBG-04 TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1: Checkout asks Stripe Tax (address and tax ids collected) and a live
 *          subscription without it is switched on once; off by default
 * Run: cd server && node --test test/p-billing-gaps.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { tokenIn } = require("./p-accounts-helpers");
const { startBilling, plansFile, subObj, KEY, WHSEC, PLANS } = require("./p-billing-helpers");
const { parsePlans } = require("../src/billing-plans");
const { billingConfig } = require("../src/billing-config");

const DAY = 86400000;
const PASS = "correct horse battery staple";
/** Wait until pred() is true (Stripe calls are made after the answer) → its value. */
async function until(pred, ms = 10000) { for (const end = Date.now() + ms; Date.now() < end;) { const v = pred(); if (v) return v; await new Promise(r => setTimeout(r, 10)); } return pred(); }
/** Check out plan for c (or its organisation org) and complete it by webhook → {cus, sub, item}. */
async function subscribe(h, c, { plan = "pro", org, quantity = 1 } = {}) {
  const r = await c.call("POST", "/account/api/billing/checkout", Object.assign({ plan }, org ? { org } : {}));
  assert.equal(r.status, 200, r.text);
  const cus = h.stripe.last("/v1/checkout/sessions").form.customer;
  const sub = "sub_" + crypto.randomBytes(6).toString("hex"), item = "si_" + crypto.randomBytes(5).toString("hex");
  const done = await h.deliver("checkout.session.completed", { id: "cs_test_" + crypto.randomBytes(6).toString("hex"), object: "checkout.session", mode: "subscription", customer: cus, subscription: sub, client_reference_id: org ? "org:" + org : "account:" + c.account.id, payment_status: "paid", metadata: { trellis_plan: plan } });
  assert.equal(done.status, 200, done.text);
  const cr = await h.deliver("customer.subscription.created", subObj({ id: sub, customer: cus, price: plan === "team" ? "price_teamMonth01" : "price_proMonth01", item, quantity }));
  assert.equal(cr.status, 200, cr.text);
  return { cus, sub, item };
}
const lastQty = h => { const c = h.stripe.last("/v1/subscription_items/"); return c ? c.form.quantity : null; };

test("PBG-01 open invitations are billed as seats", async () => {
  const h = await startBilling();
  try {
    const owner = await h.signup("owner@example.org");
    const orgId = (await owner.call("POST", "/account/api/orgs", { name: "Acme" })).json.id;
    // an invitation open before the checkout is counted in its quantity
    assert.equal((await owner.call("POST", `/account/api/orgs/${orgId}/invites`, { email: "early@example.org" })).status, 201);
    const { item } = await subscribe(h, owner, { plan: "team", org: orgId, quantity: 2 });
    assert.equal(h.stripe.last("/v1/checkout/sessions").form["line_items[0][quantity]"], "2", "owner + one open invitation");
    // a new invitation raises the quantity at once (before anyone accepts)
    const inv = await owner.call("POST", `/account/api/orgs/${orgId}/invites`, { email: "member@example.org" });
    assert.equal(inv.status, 201, inv.text);
    assert.equal(await until(() => lastQty(h) === "3" && lastQty(h)), "3");
    assert.equal(h.stripe.last("/v1/subscription_items/").path, "/v1/subscription_items/" + item);
    // revoking it lowers the quantity again
    assert.equal((await owner.call("DELETE", `/account/api/orgs/${orgId}/invites/${inv.json.invite.id}`, {})).status, 200);
    assert.equal(await until(() => lastQty(h) === "2" && lastQty(h)), "2");
    const g = await owner.call("GET", "/account/api/billing");
    assert.equal(g.json.orgs[0].seats, 2, "the app sees the seats in use");
    // an invitation that expires unanswered drops out at the sweep
    h.tick(8 * DAY);
    await h.app.billing.sweep();
    assert.equal(lastQty(h), "1");
    assert.equal((await h.app.billing.stateOf("org", orgId)).quantity, 1);
  } finally { await h.close(); }
});

test("PBG-02 an organisation plan's memberLimits raise its members' own limits while they belong to it", async () => {
  const plans = JSON.parse(JSON.stringify(PLANS));
  plans.plans.team.memberLimits = { maxDevices: 7, storageQuotaBytes: 100000, maxDataBytes: 0 };
  const h = await startBilling({ TRELLIS_SYNC_BILLING_PLANS: plansFile(plans) });
  try {
    const owner = await h.signup("owner@example.org"), m = await h.signup("member@example.org");
    const orgId = (await owner.call("POST", "/account/api/orgs", { name: "Acme" })).json.id;
    await owner.call("POST", `/account/api/orgs/${orgId}/invites`, { email: "member@example.org" });
    const mail = await h.waitMail({ to: "member@example.org", kind: "account-invite" });
    assert.equal((await m.call("POST", "/account/api/orgs/accept", { token: tokenIn(mail.text, "invite") })).status, 200);
    let me = (await m.call("GET", "/account/api/me")).json;
    assert.equal(me.limits.maxDevices, 2, "a free organisation changes nothing");
    await h.app.accounts.setPlan({ kind: "org", id: orgId }, "team", { by: "test" });
    me = (await m.call("GET", "/account/api/me")).json;
    assert.equal(me.limits.maxDevices, 7); assert.equal(me.limits.storageQuotaBytes, 100000);
    assert.equal(me.limits.maxDataBytes, 0, "0 is no limit: the more generous value");
    assert.equal(me.limits.spacesMax, 1, "a key the organisation plan leaves out keeps the member's own");
    const lim = await h.app.accounts.nsLimits(m.ns);
    assert.equal(lim.storageQuotaBytes, 100000, "what quota.js and store.js enforce follows");
    // the member's own plan wins where it is more generous
    await h.app.accounts.setPlan({ kind: "account", ns: m.ns }, "pro", { by: "test" });
    me = (await m.call("GET", "/account/api/me")).json;
    assert.equal(me.limits.maxDevices, 10); assert.equal(me.limits.storageQuotaBytes, 100000, "max(40000, 100000)");
    await h.app.accounts.setPlan({ kind: "account", ns: m.ns }, "free", { by: "test" });
    // leaving ends it
    assert.equal((await m.call("DELETE", `/account/api/orgs/${orgId}/members/${m.account.id}`, {})).status, 200);
    me = (await m.call("GET", "/account/api/me")).json;
    assert.equal(me.limits.maxDevices, 2);
    assert.equal((await h.app.accounts.nsLimits(m.ns)).storageQuotaBytes, 4000);
    // validation
    assert.throws(() => parsePlans(JSON.stringify({ plans: { pro: { name: "Pro", prices: { month: "price_a1" }, memberLimits: { maxDevices: 3 } } } })), /organisation plans/);
    assert.throws(() => parsePlans(JSON.stringify({ plans: { team: { name: "Team", for: "org", prices: { month: "price_a1" }, memberLimits: { seats: 3 } } } })), /unknown member limit/);
    assert.throws(() => parsePlans(JSON.stringify({ plans: { team: { name: "Team", for: "org", prices: { month: "price_a1" }, memberLimits: { maxDevices: -1 } } } })), /whole number/);
  } finally { await h.close(); }
});

test("PBG-03 withdrawing an account deletion resumes the subscription the request had set to end", async () => {
  const h = await startBilling();
  try {
    const c = await h.signup("leaving@example.org");
    const { sub, cus } = await subscribe(h, c);
    assert.equal((await c.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
    const cancel = await until(() => h.stripe.calls.find(x => x.path === "/v1/subscriptions/" + sub && x.form.cancel_at_period_end === "true"));
    assert.ok(cancel, "set to end with the period");
    for (const end = Date.now() + 5000; !(await h.app.billing.stateOf("account", c.account.id)).cancelAtPeriodEnd && Date.now() < end;) await new Promise(r => setTimeout(r, 10));
    assert.equal((await c.call("POST", "/account/api/delete/cancel", {})).status, 200);
    const resume = await until(() => h.stripe.calls.find(x => x.path === "/v1/subscriptions/" + sub && x.form.cancel_at_period_end === "false"));
    assert.ok(resume, "renews again");
    for (const end = Date.now() + 5000; (await h.app.billing.stateOf("account", c.account.id)).cancelAtPeriodEnd && Date.now() < end;) await new Promise(r => setTimeout(r, 10));
    const st = await h.app.billing.stateOf("account", c.account.id);
    assert.equal(st.cancelAtPeriodEnd, false); assert.equal(st.cancelReason, null);
    // the audit entry follows the state write: wait for it rather than read it in the same tick
    assert.ok(await until(() => h.audit().some(e => e.event === "billing.resume" && e.target === "account:" + c.account.id)));
    // the person cancelled in the portal themselves: a deletion request and its withdrawal leave that alone
    await h.deliver("customer.subscription.updated", subObj({ id: sub, customer: cus, cancelAtEnd: true }));
    const n = h.stripe.calls.length;
    assert.equal((await c.call("POST", "/account/api/delete", { passphrase: PASS })).status, 202);
    assert.equal((await c.call("POST", "/account/api/delete/cancel", {})).status, 200);
    await new Promise(r => setTimeout(r, 200));
    assert.ok(!h.stripe.calls.slice(n).some(x => x.path === "/v1/subscriptions/" + sub), "no Stripe call: their own cancellation stands");
    assert.equal((await h.app.billing.stateOf("account", c.account.id)).cancelAtPeriodEnd, true);
  } finally { await h.close(); }
});

test("PBG-04 Stripe Tax on Checkout and subscriptions when TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1 (off by default)", async () => {
  const env = { TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: plansFile(), TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC };
  assert.equal(billingConfig(env).billing.automaticTax, false);
  assert.equal(billingConfig(Object.assign({ TRELLIS_SYNC_BILLING_AUTOMATIC_TAX: "1" }, env)).billing.automaticTax, true);
  const off = await startBilling();
  try {
    const c = await off.signup("plain@example.org");
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).status, 200);
    const f = off.stripe.last("/v1/checkout/sessions").form;
    assert.equal(f["automatic_tax[enabled]"], undefined); assert.equal(f["customer_update[address]"], undefined);
  } finally { await off.close(); }
  const h = await startBilling({ TRELLIS_SYNC_BILLING_AUTOMATIC_TAX: "1" });
  try {
    const c = await h.signup("taxed@example.org");
    const { sub, cus } = await subscribe(h, c);
    const f = h.stripe.last("/v1/checkout/sessions").form;
    assert.equal(f["automatic_tax[enabled]"], "true"); assert.equal(f["customer_update[address]"], "auto"); assert.equal(f["customer_update[name]"], "auto");
    assert.equal(f.billing_address_collection, "required"); assert.equal(f["tax_id_collection[enabled]"], "true");
    // subObj sends no automatic_tax (as Stripe does for Checkout-made subscriptions with tax on): no call
    assert.ok(!h.stripe.calls.some(x => x.path === "/v1/subscriptions/" + sub));
    // a live subscription running without it is switched on, once
    const noTax = Object.assign(subObj({ id: sub, customer: cus }), { automatic_tax: { enabled: false } });
    assert.equal((await h.deliver("customer.subscription.updated", noTax)).status, 200);
    const on = h.stripe.calls.filter(x => x.path === "/v1/subscriptions/" + sub && x.form["automatic_tax[enabled]"] === "true");
    assert.equal(on.length, 1);
    assert.equal((await h.deliver("customer.subscription.updated", noTax)).status, 200);
    assert.equal(h.stripe.calls.filter(x => x.path === "/v1/subscriptions/" + sub && x.form["automatic_tax[enabled]"] === "true").length, 1, "tried once");
    assert.ok(h.audit().some(e => e.event === "billing.tax"));
    const s = await h.enrol();
    assert.equal((await h.adm("GET", "billing", { session: s })).json.automaticTax, true);
  } finally { await h.close(); }
});
