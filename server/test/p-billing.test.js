"use strict";
/* Hosted billing with Stripe (package p-billing; src/billing.js, billing-stripe.js, billing-plans.js, billing-config.js;
 * docs/saas.md "Billing"). Against a local fake Stripe server (test/p-billing-helpers.js); never the network.
 *   PB-01 the plans file and the settings are validated strictly (unknown keys, bad prices, duplicates, keys, API base)
 *   PB-02 billing off: no webhook, app or admin routes, no "billing" in /account/api/info
 *   PB-03 webhook signatures: good, wrong, stale, malformed, missing; a replayed event id acts once; the other mode is
 *         ignored; an unknown customer is ignored; constant-time helper agrees with Stripe's scheme
 *   PB-04 checkout: plans listed, a customer made once (Idempotency-Key, the key as Bearer), the session's line item and
 *         return links; checkout.session.completed sets the plan (audited) and the limits follow; the portal link
 *   PB-05 subscription events: created / updated (plan from the price, stale events skipped), past_due starts the grace
 *         period with a mail, invoice.paid ends it, deleted → free with a mail
 *   PB-06 invoice.payment_failed → grace, then the sweep downgrades to free after the grace period and mails
 *   PB-07 organisations: only the owner buys; org plans need an org; seats follow org.seats (quantity update), a failed
 *         update is retried by the sweep
 *   PB-08 administrators: plans and subscriptions listed; a comp sets and ends a plan (audited); bad plans refused
 *   PB-09 deletion: a deletion request cancels at period end; the purge cancels the subscription at once
 *   PB-10 Stripe failures answer 502 without details; the key appears in no log line, answer or audit entry
 *   PB-11 the Stripe client goes through the SSRF checks: an API base on a private or unspecified address (which the
 *         settings let through over https) is refused before any connection; a redirect is not followed */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { startSaas, tokenIn } = require("./p-accounts-helpers");
const { startBilling, plansFile, subObj, KEY, WHSEC, PLANS } = require("./p-billing-helpers");
const { parsePlans } = require("../src/billing-plans");
const { billingConfig } = require("../src/billing-config");
const { verifySignature, sign, formEncode, createStripe } = require("../src/billing-stripe");
const net = require("node:net");

const DAY = 86400000;
const okEnv = f => ({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: f, TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC });

/** Sign up, check out plan (optionally for org), complete it by webhook → {c, cus, sub}. */
async function subscribe(h, email, { plan = "pro", org, item = "si_" + crypto.randomBytes(5).toString("hex"), quantity = 1 } = {}) {
  const c = typeof email === "string" ? await h.signup(email) : email;
  const r = await c.call("POST", "/account/api/billing/checkout", Object.assign({ plan }, org ? { org } : {}));
  assert.equal(r.status, 200, r.text);
  const cus = h.stripe.last("/v1/checkout/sessions").form.customer;
  const sub = "sub_" + crypto.randomBytes(6).toString("hex");
  const ref = org ? "org:" + org : "account:" + c.account.id;
  const done = await h.deliver("checkout.session.completed", { id: "cs_test_" + crypto.randomBytes(6).toString("hex"), object: "checkout.session", mode: "subscription", customer: cus, subscription: sub, client_reference_id: ref, payment_status: "paid", metadata: { trellis_plan: plan } });
  assert.equal(done.status, 200, done.text);
  const price = plan === "team" ? "price_teamMonth01" : "price_proMonth01";
  const cr = await h.deliver("customer.subscription.created", subObj({ id: sub, customer: cus, price, item, quantity }));
  assert.equal(cr.status, 200, cr.text);
  return { c, cus, sub, item };
}

test("PB-01 the plans file and the billing settings are validated strictly", () => {
  const good = parsePlans(JSON.stringify(PLANS));
  assert.deepEqual(good.list.map(p => p.id), ["free", "pro", "team"]);
  assert.deepEqual(good.byPrice.price_proYear01, { plan: "pro", interval: "year" });
  assert.equal(parsePlans(JSON.stringify({ plans: { pro: PLANS.plans.pro } })).byId.free.name, "Free", "a built-in free plan");
  const bad = [
    [{ plans: { pro: Object.assign({}, PLANS.plans.pro, { colour: "red" }) } }, /unknown key "colour"/],
    [{ plans: { pro: { name: "Pro", prices: { month: "prod_x" } } } }, /price id/],
    [{ plans: { pro: { name: "Pro", prices: { week: "price_a1" } } } }, /interval/],
    [{ plans: { pro: { name: "Pro" } } }, /at least one price/],
    [{ plans: { free: { name: "Free", prices: { month: "price_a1" } } } }, /free plan has no prices/],
    [{ plans: { a: { name: "A", prices: { month: "price_a1" } }, b: { name: "B", prices: { month: "price_a1" } } } }, /used by plans/],
    [{ plans: { pro: { name: "Pro", prices: { month: "price_a1" }, limits: { maxDevices: -1 } } } }, /whole number/],
    [{ plans: { pro: { name: "Pro", prices: { month: "price_a1" }, limits: { gigabytes: 1 } } } }, /unknown limit/],
    [{ plans: { Pro: { name: "Pro", prices: { month: "price_a1" } } } }, /plan id/],
    [{ plans: { pro: { prices: { month: "price_a1" } } } }, /needs a name/],
    [{ plans: { pro: { name: "Pro", for: "team", prices: { month: "price_a1" } } } }, /"for"/],
    [{ plans: {}, extra: 1 }, /top-level key/],
  ];
  for (const [obj, re] of bad) assert.throws(() => parsePlans(JSON.stringify(obj)), re, JSON.stringify(obj));
  assert.throws(() => parsePlans("{nope"), /not valid JSON/);
  // settings
  const f = plansFile();
  assert.equal(billingConfig({}).billing, null, "off by default");
  assert.equal(billingConfig(okEnv(f)).billing.liveMode, false);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_SAAS: "" })), /TRELLIS_SYNC_SAAS=1/);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING: "paypal" })), /must be "stripe"/);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_STRIPE_KEY: "pk_test_publishable123" })), /secret key/);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: "" })), /signing secret/);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_STRIPE_API: "http://stripe.example.com" })), /https/);
  assert.throws(() => billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_PLANS: f + ".missing" })), /cannot read/);
  const msg = (() => { try { billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_STRIPE_KEY: "sk_live_Q" })); } catch (e) { return e.message; } })();
  assert.ok(!msg.includes("sk_live_Q"), "an error never echoes the key");
  // the _FILE variants
  const kf = path.join(path.dirname(f), "key"); fs.writeFileSync(kf, KEY + "\n");
  const wf = path.join(path.dirname(f), "wh"); fs.writeFileSync(wf, WHSEC + ",whsec_secondSecret12345\n");
  const viaFile = billingConfig(Object.assign(okEnv(f), { TRELLIS_SYNC_BILLING_STRIPE_KEY: "", TRELLIS_SYNC_BILLING_STRIPE_KEY_FILE: kf, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: "", TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET_FILE: wf })).billing;
  assert.equal(viaFile.stripeKey, KEY); assert.equal(viaFile.webhookSecrets.length, 2);
  assert.equal(formEncode({ a: { b: [1, { c: "x y" }] }, n: null, t: true }).join("&"), "a%5Bb%5D%5B0%5D=1&a%5Bb%5D%5B1%5D%5Bc%5D=x%20y&t=true");
  fs.rmSync(path.dirname(f), { recursive: true, force: true });
});

test("PB-02 billing off: no routes, no billing in the account info", async () => {
  const h = await startSaas({ TRELLIS_SYNC_WEB_DIR: "off" });
  try {
    assert.equal(h.app.billing, null);
    const w = await fetch(h.base + "/billing/stripe/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": "t=1,v1=" + "0".repeat(64) }, body: "{}" });
    assert.equal(w.status, 404);
    const c = await h.signup("off@example.org");
    assert.equal((await c.call("GET", "/account/api/billing")).status, 404);
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).status, 404);
    assert.equal((await c.call("GET", "/account/api/info")).json.billing, undefined);
    assert.equal((await h.api("GET", "/admin/api/billing", { token: null })).status !== 200, true);
  } finally { await h.close(); }
});

test("PB-03 webhook signatures, replays, modes and unknown customers", async () => {
  const h = await startBilling();
  try {
    const obj = { id: "cs_test_unknown01", object: "checkout.session", mode: "subscription", customer: "cus_unknown0001", subscription: "sub_unknown0001" };
    const good = await h.deliver("checkout.session.completed", obj);
    assert.equal(good.status, 200, good.text); assert.equal(good.json.ignored, "customer", "a customer this server did not make is ignored");
    assert.equal((await h.deliver("checkout.session.completed", obj, { secret: "whsec_someoneElse0123" })).status, 400, "wrong secret");
    const stale = await h.deliver("checkout.session.completed", obj, { ts: Math.floor(h.t.now / 1000) - 301 });
    assert.equal(stale.status, 400); assert.equal(stale.json.reason, "stale");
    assert.equal((await h.deliver("checkout.session.completed", obj, { ts: Math.floor(h.t.now / 1000) + 301 })).json.reason, "stale", "from the future too");
    assert.equal((await h.deliver("x", obj, { header: "" })).json.reason, "missing");
    assert.equal((await h.deliver("x", obj, { header: "t=abc,v1=zz" })).json.reason, "malformed");
    // a body changed after signing
    const ev = h.event("checkout.session.completed", obj); const raw = JSON.stringify(ev);
    const hdr = sign(raw, WHSEC, Math.floor(h.t.now / 1000));
    assert.equal((await h.deliver("x", null, { raw: raw.replace("cus_unknown0001", "cus_unknown0002"), header: hdr })).json.reason, "mismatch");
    // replay: the same event id acts once
    const c = await h.signup("replay@example.org");
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).status, 200);
    const cus = h.stripe.last("/v1/checkout/sessions").form.customer;
    const e1 = h.event("customer.subscription.created", subObj({ id: "sub_replay0001", customer: cus }));
    const first = await h.deliver(null, null, { event: e1 });
    assert.equal(first.status, 200); assert.equal(first.json.handled, true);
    const again = await h.deliver(null, null, { event: e1 });
    assert.equal(again.status, 200); assert.equal(again.json.duplicate, true);
    assert.equal(h.app.billing.counters.duplicate, 1);
    // a live-mode event on a test-mode server is ignored
    const live = await h.deliver("customer.subscription.deleted", subObj({ id: "sub_replay0001", customer: cus }), { livemode: true });
    assert.equal(live.json.ignored, "mode");
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro", "the live event changed nothing");
    // an unknown type is acknowledged and ignored
    assert.equal((await h.deliver("charge.refunded", { id: "ch_x01234567", object: "charge", customer: cus })).json.ignored, "type");
    // not JSON / not an event
    assert.equal((await h.deliver(null, null, { raw: "[1,2]" })).status, 400);
    // the scheme: secrets rotate (either matches), constant-time compare of every v1
    const body = Buffer.from("{}"); const t0 = 1700000000;
    const two = sign(body, "whsec_old0123456789", t0) + ",v1=" + "0".repeat(64);
    assert.equal(verifySignature(body, two, ["whsec_new0123456789", "whsec_old0123456789"], 300, t0).ok, true);
    assert.equal(verifySignature(body, two, ["whsec_new0123456789"], 300, t0).reason, "mismatch");
  } finally { await h.close(); }
});

test("PB-04 checkout and portal; checkout.session.completed sets the plan and the limits follow", async () => {
  const h = await startBilling();
  try {
    const c = await h.signup("buyer@example.org");
    const info = await c.call("GET", "/account/api/info");
    assert.equal(info.json.billing, true);
    const g = await c.call("GET", "/account/api/billing");
    assert.equal(g.status, 200, g.text);
    assert.deepEqual(g.json.plans.map(p => p.id), ["free", "pro", "team"]);
    assert.equal(g.json.account.plan, "free"); assert.equal(g.json.testMode, true);
    assert.deepEqual(g.json.plans.find(p => p.id === "pro").intervals, ["month", "year"]);
    assert.equal(g.json.plans.find(p => p.id === "pro").limits.maxDevices, 10);
    assert.ok(!JSON.stringify(g.json).includes("price_"), "price ids stay on the server");
    assert.equal((await c.call("POST", "/account/api/billing/portal", {})).status, 409, "nothing to manage yet");
    // refused checkouts
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "gold" })).status, 400);
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "free" })).status, 400);
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro", interval: "week" })).status, 400);
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "team" })).json.code, "plan_kind");
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" }, { noCsrf: true })).status, 403, "CSRF checked");
    const r = await c.call("POST", "/account/api/billing/checkout", { plan: "pro", interval: "year" });
    assert.equal(r.status, 200, r.text);
    assert.match(r.json.url, /^https:\/\/checkout\.stripe\.test\//);
    const cust = h.stripe.calls.filter(x => x.path === "/v1/customers");
    assert.equal(cust.length, 1); assert.equal(cust[0].form.email, "buyer@example.org"); assert.equal(cust[0].form["metadata[trellis_kind]"], "account");
    assert.ok(cust[0].headers["idempotency-key"].startsWith("trellis-customer-account-"));
    const cs = h.stripe.last("/v1/checkout/sessions");
    assert.equal(cs.headers.authorization, "Bearer " + KEY);
    assert.ok(cs.headers["idempotency-key"], "every POST has an idempotency key");
    assert.equal(cs.form.mode, "subscription"); assert.equal(cs.form["line_items[0][price]"], "price_proYear01"); assert.equal(cs.form["line_items[0][quantity]"], "1");
    assert.equal(cs.form.client_reference_id, "account:" + c.account.id); assert.match(cs.form.success_url, /#trellis-billing=done$/);
    // a second checkout reuses the customer
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).status, 200);
    assert.equal(h.stripe.calls.filter(x => x.path === "/v1/customers").length, 1);
    const cus = cs.form.customer;
    // completed: plan pro (audited), limits follow
    const done = await h.deliver("checkout.session.completed", { id: "cs_test_done0001", object: "checkout.session", mode: "subscription", customer: cus, subscription: "sub_buyer00001", client_reference_id: "account:" + c.account.id, payment_status: "paid", metadata: { trellis_plan: "pro" } });
    assert.equal(done.status, 200, done.text);
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro");
    const me = await c.call("GET", "/account/api/me");
    assert.equal(me.json.plan, "pro"); assert.equal(me.json.limits.maxDevices, 10); assert.equal(me.json.limits.storageQuotaBytes, 40000);
    assert.ok(h.audit().some(e => e.event === "account.plan" && e.plan === "pro" && e.by === "billing"));
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).json.code, "subscribed", "one subscription at a time");
    const p = await c.call("POST", "/account/api/billing/portal", {});
    assert.equal(p.status, 200, p.text); assert.match(p.json.url, /^https:\/\/billing\.stripe\.test\//);
    assert.equal(h.stripe.last("/v1/billing_portal/sessions").form.customer, cus);
    // a checkout for another payer's reference is ignored
    assert.equal((await h.deliver("checkout.session.completed", { id: "cs_test_x2", object: "checkout.session", mode: "subscription", customer: cus, subscription: "sub_other00001", client_reference_id: "account:AAAAAAAAAAAAAAAAAAAAAA" })).json.ignored, "reference");
  } finally { await h.close(); }
});

test("PB-05 subscription events: plan from the price, stale events, past_due grace, invoice.paid, deleted", async () => {
  const h = await startBilling();
  try {
    const { c, cus, sub } = await subscribe(h, "subs@example.org");
    const st = await h.app.billing.stateOf("account", c.account.id);
    assert.equal(st.status, "active"); assert.equal(st.plan, "pro"); assert.equal(st.itemId.startsWith("si_"), true);
    // an older event than the last applied is skipped
    const old = await h.deliver("customer.subscription.updated", subObj({ id: sub, customer: cus, status: "canceled" }), { created: Math.floor(h.t.now / 1000) - 60 });
    assert.equal(old.json.ignored, "stale");
    h.tick(1000);
    // past_due: grace starts, mail, plan kept
    const pd = await h.deliver("customer.subscription.updated", subObj({ id: sub, customer: cus, status: "past_due" }));
    assert.equal(pd.status, 200, pd.text);
    const m = await h.waitMail({ to: "subs@example.org", kind: "account-billing-payment-failed" });
    assert.match(m.text, /billing portal by 2026-12-11/);
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro");
    const g = await c.call("GET", "/account/api/billing");
    assert.ok(g.json.account.graceUntil, "the app sees the grace period");
    // paid again
    h.tick(1000);
    assert.equal((await h.deliver("invoice.paid", { id: "in_paid00001", object: "invoice", customer: cus, subscription: sub })).status, 200);
    assert.equal((await h.app.billing.stateOf("account", c.account.id)).graceUntil, null);
    // a year plan (price → plan + interval)
    h.tick(1000);
    await h.deliver("customer.subscription.updated", subObj({ id: sub, customer: cus, price: "price_proYear01" }));
    assert.equal((await h.app.billing.stateOf("account", c.account.id)).interval, "year");
    // deleted → free, mail
    h.tick(1000);
    const del = await h.deliver("customer.subscription.deleted", subObj({ id: sub, customer: cus, status: "canceled" }));
    assert.equal(del.status, 200);
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "free");
    await h.waitMail({ to: "subs@example.org", kind: "account-billing-ended" });
    assert.equal((await c.call("GET", "/account/api/me")).json.limits.maxDevices, 2, "back to the free plan's limits");
    // an unknown price falls to free and is logged for the operator
    const s2 = await subscribe(h, c, {});
    h.tick(1000);
    await h.deliver("customer.subscription.updated", subObj({ id: s2.sub, customer: cus, price: "price_notInFile99" }));
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "free");
    assert.ok(h.lines.some(l => l.includes("price that is in no plan")));
  } finally { await h.close(); }
});

test("PB-06 a failed payment starts the grace period; the sweep downgrades after it and mails", async () => {
  const h = await startBilling({ TRELLIS_SYNC_BILLING_GRACE_DAYS: "3" });
  try {
    const { c, cus, sub } = await subscribe(h, "late@example.org");
    const f = await h.deliver("invoice.payment_failed", { id: "in_fail00001", object: "invoice", customer: cus, subscription: sub, attempt_count: 1 });
    assert.equal(f.status, 200, f.text);
    await h.waitMail({ to: "late@example.org", kind: "account-billing-payment-failed" });
    assert.equal((await h.app.billing.stateOf("account", c.account.id)).status, "past_due");
    assert.equal((await h.deliver("invoice.payment_failed", { id: "in_fail00002", object: "invoice", customer: cus, subscription: sub, attempt_count: 2 })).status, 200);
    assert.equal(h.mails.filter(x => x.kind === "account-billing-payment-failed").length, 0, "one mail per grace period");
    h.tick(2 * DAY);
    assert.deepEqual(await h.app.billing.sweep(), { downgraded: 0, seats: 0 });
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro", "still within the grace period");
    h.tick(1.5 * DAY);
    assert.equal((await h.app.billing.sweep()).downgraded, 1);
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "free");
    const m = await h.waitMail({ to: "late@example.org", kind: "account-billing-downgraded" });
    assert.match(m.text, /free plan/);
    assert.ok(h.audit().some(e => e.event === "billing.downgrade"));
    assert.equal((await h.app.billing.sweep()).downgraded, 0, "once");
    // paying the open invoice restores the plan
    h.tick(1000);
    await h.deliver("invoice.paid", { id: "in_paid00002", object: "invoice", customer: cus, subscription: sub });
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro");
  } finally { await h.close(); }
});

test("PB-07 organisations: the owner buys, seats follow the members, a failed update is retried", async () => {
  const h = await startBilling();
  try {
    const owner = await h.signup("owner@example.org");
    const o = await owner.call("POST", "/account/api/orgs", { name: "Acme" });
    assert.equal(o.status, 201, o.text);
    const orgId = o.json.id;
    assert.equal((await owner.call("POST", "/account/api/billing/checkout", { plan: "pro", org: orgId })).json.code, "plan_kind");
    const other = await h.signup("member@example.org");
    assert.equal((await other.call("POST", "/account/api/billing/checkout", { plan: "team", org: orgId })).status, 404, "only the owner, and others learn nothing");
    const { cus, item } = await subscribe(h, owner, { plan: "team", org: orgId });
    const cust = h.stripe.calls.filter(x => x.path === "/v1/customers").pop();
    assert.equal(cust.form["metadata[trellis_kind]"], "org"); assert.equal(cust.form.name, "Acme");
    assert.equal(h.stripe.last("/v1/checkout/sessions").form["line_items[0][quantity]"], "1");
    const hit = await h.app.accounts.orgs.load(orgId);
    assert.equal(hit.org.plan, "team");
    assert.equal((await h.app.accounts.seats(orgId)).limit, 50, "the team plan's seats");
    const g = await owner.call("GET", "/account/api/billing");
    assert.equal(g.json.orgs[0].id, orgId); assert.equal(g.json.orgs[0].plan, "team");
    // a member joins → quantity 2
    const inv = await owner.call("POST", "/account/api/orgs/" + orgId + "/invites", { email: "member@example.org" });
    assert.equal(inv.status, 201, inv.text);
    const mail = await h.waitMail({ to: "member@example.org", kind: "account-invite" });
    assert.equal((await other.call("POST", "/account/api/orgs/accept", { token: tokenIn(mail.text, "invite") })).status, 200);
    for (const end = Date.now() + 10000; !h.stripe.last("/v1/subscription_items/") && Date.now() < end;) await new Promise(r => setTimeout(r, 10)); // the seat update is sent after the answer
    const up = h.stripe.last("/v1/subscription_items/");
    assert.equal(up.path, "/v1/subscription_items/" + item); assert.equal(up.form.quantity, "2"); assert.equal(up.form.proration_behavior, "create_prorations");
    assert.ok(up.headers["idempotency-key"]);
    await h.app.billing.syncSeats(orgId);
    assert.equal((await h.app.billing.stateOf("org", orgId)).quantity, 2);
    // the member leaves while Stripe is down: the update fails, the sweep retries it
    h.stripe.fail(4); // the event's update and the one below: two attempts each
    const n0 = h.stripe.calls.length;
    assert.equal((await other.call("DELETE", "/account/api/orgs/" + orgId + "/members/" + other.account.id, {})).status, 200);
    await h.app.billing.syncSeats(orgId);
    assert.ok(h.stripe.calls.length >= n0 + 4, "tried twice each (one retry)");
    assert.ok((await h.app.billing.stateOf("org", orgId)).seatError);
    assert.equal((await h.app.billing.sweep()).seats, 1);
    assert.equal(h.stripe.last("/v1/subscription_items/").form.quantity, "1");
    assert.equal((await h.app.billing.stateOf("org", orgId)).quantity, 1);
    assert.ok(cus.startsWith("cus_"));
  } finally { await h.close(); }
});

test("PB-08 administrators: plans, subscriptions, comps (audited)", async () => {
  const h = await startBilling();
  try {
    const c = await h.signup("vip@example.org");
    assert.equal((await h.adm("GET", "billing")).status, 401);
    const s = await h.enrol();
    const g = await h.adm("GET", "billing", { session: s });
    assert.equal(g.status, 200, g.text); assert.equal(g.json.liveMode, false); assert.equal(g.json.plans.find(p => p.id === "pro").prices.month, "price_proMonth01");
    assert.ok(!g.text.includes(KEY) && !g.text.includes(WHSEC));
    assert.equal((await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: "gold" } })).status, 400);
    assert.equal((await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: "team" } })).json.code, "plan_kind");
    assert.equal((await h.adm("POST", "billing/accounts/AAAAAAAAAAAAAAAAAAAAAA/plan", { session: s, body: { plan: "pro" } })).status, 404);
    const comp = await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: "pro", note: "press" } });
    assert.equal(comp.status, 200, comp.text); assert.equal(comp.json.plan, "pro");
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro");
    const ev = h.audit().find(e => e.event === "billing.comp");
    assert.ok(ev && ev.plan === "pro" && ev.actor.startsWith("admin:"));
    const l = await h.adm("GET", "billing/subscriptions", { session: s });
    assert.equal(l.json.subscriptions.length, 1); assert.equal(l.json.subscriptions[0].comp.plan, "pro"); assert.equal(l.json.subscriptions[0].name, "vip@example.org");
    // a subscription event while comped keeps the comp
    assert.equal((await c.call("POST", "/account/api/billing/checkout", { plan: "pro" })).status, 200);
    const cus = h.stripe.last("/v1/checkout/sessions").form.customer;
    await h.deliver("customer.subscription.deleted", subObj({ id: "sub_vip0000001", customer: cus, status: "canceled" }));
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "pro");
    const end = await h.adm("POST", "billing/accounts/" + c.account.id + "/plan", { session: s, body: { plan: null } });
    assert.equal(end.json.plan, "free");
    assert.equal((await h.app.accounts.loadAccount(c.ns)).plan, "free");
  } finally { await h.close(); }
});

test("PB-09 deletion: a request cancels at period end; the purge cancels at once", async () => {
  const h = await startBilling();
  try {
    const { c, sub } = await subscribe(h, "leaving@example.org");
    const d = await c.call("POST", "/account/api/delete", { passphrase: "correct horse battery staple" });
    assert.equal(d.status, 202, d.text);
    for (const end = Date.now() + 10000; !h.stripe.last("/v1/subscriptions/") && Date.now() < end;) await new Promise(r => setTimeout(r, 10)); // the cancel is sent after the answer
    const cancel = h.stripe.last("/v1/subscriptions/");
    assert.equal(cancel.method, "POST"); assert.equal(cancel.path, "/v1/subscriptions/" + sub); assert.equal(cancel.form.cancel_at_period_end, "true");
    await h.app.accounts.purge(c.ns, "test");
    const del = h.stripe.calls.filter(x => x.method === "DELETE").pop();
    assert.equal(del.path, "/v1/subscriptions/" + sub);
    assert.ok(h.audit().filter(e => e.event === "billing.cancel").length >= 2);
    assert.equal(fs.existsSync(path.join(h.dataDir, c.ns, "billing.json")), false, "the billing state went with the library");
  } finally { await h.close(); }
});

test("PB-10 Stripe failures answer 502 without details; the key appears nowhere", async () => {
  const h = await startBilling();
  try {
    const c = await h.signup("quiet@example.org");
    h.stripe.fail(2, 500);
    const r = await c.call("POST", "/account/api/billing/checkout", { plan: "pro" });
    assert.equal(r.status, 502); assert.equal(r.json.code, "provider_error"); assert.ok(!r.text.includes("fake outage"));
    await subscribe(h, c);
    const audit = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    for (const s of [KEY, WHSEC]) {
      assert.ok(!h.lines.some(l => l.includes(s)), "not in the log");
      assert.ok(!audit.includes(s), "not in the audit log");
    }
    assert.ok(h.lines.some(l => l.includes("Stripe request failed")), "the failure is logged (without the key)");
    const files = fs.readdirSync(path.join(h.dataDir, c.ns));
    for (const f of files) if (fs.statSync(path.join(h.dataDir, c.ns, f)).isFile()) assert.ok(!fs.readFileSync(path.join(h.dataDir, c.ns, f), "utf8").includes(KEY), f);
    assert.equal((fs.statSync(path.join(h.dataDir, c.ns, "billing.json")).mode & 0o777).toString(8), "600");
    void os;
  } finally { await h.close(); }
});

test("PB-11 the Stripe client refuses a private API base before connecting and follows no redirect", async () => {
  // 0.0.0.0 reaches this machine on Linux; billingConfig accepts it over https (it is not a loopback name)
  let connections = 0;
  const srv = net.createServer(sock => { connections++; sock.destroy(); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  try {
    const base = `https://0.0.0.0:${srv.address().port}`;
    const cfg = billingConfig({ TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: plansFile(PLANS), TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY,
      TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC, TRELLIS_SYNC_BILLING_STRIPE_API: base });
    assert.equal(cfg.billing.stripeApi, base);
    const err = await createStripe({ key: KEY, base, retryDelayMs: 1 }).get("/v1/customers").then(() => null, e => e);
    assert.ok(err && err.name === "StripeError" && err.status === 0, String(err && err.message));
    assert.match(err.message, /ERR_SSRF_BLOCKED/);
    assert.ok(!err.message.includes(KEY));
    assert.equal(connections, 0, "no connection is opened to a refused address");
  } finally { await new Promise(r => srv.close(r)); }
  // a 3xx from the API is an error answer, never a second request
  let hits = 0;
  const http = require("node:http");
  const red = http.createServer((q, s) => { hits++; s.writeHead(302, { Location: "http://127.0.0.1:1/v1/elsewhere" }); s.end(); });
  await new Promise(r => red.listen(0, "127.0.0.1", r));
  try {
    const err = await createStripe({ key: KEY, base: `http://127.0.0.1:${red.address().port}`, retryDelayMs: 1 }).get("/v1/customers").then(() => null, e => e);
    assert.ok(err && err.status === 302, String(err && err.message));
    assert.equal(hits, 1);
  } finally { await new Promise(r => red.close(r)); }
});
