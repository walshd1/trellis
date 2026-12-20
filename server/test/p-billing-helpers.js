"use strict";
/* Helpers for the billing tests (package p-billing, src/billing.js): a local fake of the Stripe API (an http server on
 * 127.0.0.1 that records every request and answers like the parts of the public API reference billing uses; never the
 * network), a plans file, and a hosted server with billing on, a clock the test moves and signed webhook deliveries.
 *   fakeStripe() → {base, calls, fail(n, status), close(), last(pathPrefix)}
 *   startBilling(env, opts) → startSaas's handle plus {stripe, t, tick(ms), deliver(type, object, {id, created, livemode,
 *     secret, header, raw}), event(type, object), enrol() → admin bearer session, adm(method, path, {body, session})} */
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { startSaas } = require("./p-accounts-helpers");
const { sign } = require("../src/billing-stripe");
const TOTP = require("../src/totp");
const { createLogger } = require("../src/log");

const KEY = "sk_test_fakeKey0123456789abcdef";
const WHSEC = "whsec_testSigningSecret0123456789";
const PLANS = {
  plans: {
    free: { name: "Free", limits: { storageQuotaBytes: 4000, maxDataBytes: 3000, maxDevices: 2, spacesMax: 1, orgsMax: 1, seats: 3 } },
    pro: { name: "Pro", prices: { month: "price_proMonth01", year: "price_proYear01" }, limits: { storageQuotaBytes: 40000, maxDataBytes: 30000, maxDevices: 10, spacesMax: 5 }, description: "More room" },
    team: { name: "Team", for: "org", prices: { month: "price_teamMonth01" }, limits: { seats: 50 } },
  },
};
const rid = (p, n = 14) => p + crypto.randomBytes(n).toString("hex").slice(0, n);

/** A fake Stripe API server; every request is recorded as {method, path, query, form, headers}. */
function fakeStripe() {
  const calls = []; let failing = 0, failStatus = 500;
  const server = http.createServer((req, res) => {
    let raw = ""; req.on("data", c => (raw += c));
    req.on("end", () => {
      const u = new URL("http://x" + req.url);
      const form = Object.fromEntries(new URLSearchParams(raw));
      const call = { method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), form, headers: req.headers };
      calls.push(call);
      const out = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      if (req.headers.authorization !== "Bearer " + KEY) return out(401, { error: { type: "invalid_request_error", message: "Invalid API Key provided" } });
      if (failing > 0) { failing--; return out(failStatus, { error: { type: "api_error", message: "fake outage" } }); }
      const p = u.pathname;
      if (req.method === "POST" && p === "/v1/customers") return out(200, { id: rid("cus_"), object: "customer", email: form.email || null });
      if (req.method === "POST" && p === "/v1/checkout/sessions") { const id = rid("cs_test_", 20); return out(200, { id, object: "checkout.session", url: "https://checkout.stripe.test/c/pay/" + id }); }
      if (req.method === "POST" && p === "/v1/billing_portal/sessions") return out(200, { id: rid("bps_"), object: "billing_portal.session", url: "https://billing.stripe.test/p/session/" + rid("x") });
      let m;
      if (req.method === "POST" && (m = /^\/v1\/subscription_items\/(si_[A-Za-z0-9]+)$/.exec(p))) return out(200, { id: m[1], object: "subscription_item", quantity: Number(form.quantity) });
      if (req.method === "POST" && (m = /^\/v1\/subscriptions\/(sub_[A-Za-z0-9]+)$/.exec(p))) return out(200, { id: m[1], object: "subscription", cancel_at_period_end: form.cancel_at_period_end === "true" });
      if (req.method === "DELETE" && (m = /^\/v1\/subscriptions\/(sub_[A-Za-z0-9]+)$/.exec(p))) return out(200, { id: m[1], object: "subscription", status: "canceled" });
      return out(404, { error: { type: "invalid_request_error", message: "Unrecognized request URL" } });
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({
    base: "http://127.0.0.1:" + server.address().port, calls,
    /** The next n requests answer status (default 500). */
    fail: (n, status = 500) => { failing = n; failStatus = status; },
    /** The last recorded call whose path starts with prefix. */
    last: prefix => calls.filter(c => c.path.startsWith(prefix)).pop(),
    close: () => new Promise(res => server.close(res)),
  })));
}

/** Write a plans file (obj, default PLANS) into a fresh folder → its path. */
function plansFile(obj = PLANS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-plans-"));
  const f = path.join(dir, "plans.json"); fs.writeFileSync(f, JSON.stringify(obj)); return f;
}

/** A hosted server with billing on against a fresh fake Stripe (see the header). */
async function startBilling(env = {}, opts = {}) {
  const stripe = await fakeStripe();
  const t = { now: Date.UTC(2026, 11, 4, 12, 0, 0) };
  const lines = [];
  const logger = createLogger("debug", line => lines.push(line)); // everything the server logs, to check no key is in it
  const h = await startSaas(Object.assign({ TRELLIS_SYNC_BILLING: "stripe", TRELLIS_SYNC_BILLING_PLANS: plansFile(), TRELLIS_SYNC_BILLING_STRIPE_KEY: KEY, TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET: WHSEC, TRELLIS_SYNC_BILLING_STRIPE_API: stripe.base, TRELLIS_SYNC_WEB_DIR: "off" }, env),
    Object.assign({ clock: () => new Date(t.now), billingRetryMs: 5, logger }, opts));
  h.stripe = stripe; h.t = t; h.lines = lines;
  h.tick = ms => { t.now += ms; };
  /** A Stripe event object of type around object. */
  h.event = (type, object, o = {}) => ({ id: o.id || rid("evt_", 20), object: "event", type, created: o.created || Math.floor(t.now / 1000), livemode: o.livemode === undefined ? false : o.livemode, data: { object } });
  /** Sign and POST an event (or o.raw) to the webhook → {status, json}. */
  h.deliver = async (type, object, o = {}) => {
    const raw = o.raw !== undefined ? o.raw : JSON.stringify(o.event || h.event(type, object, o));
    const ts = o.ts !== undefined ? o.ts : Math.floor(t.now / 1000);
    const header = o.header !== undefined ? o.header : sign(raw, o.secret || WHSEC, ts);
    const r = await fetch(h.base + "/billing/stripe/webhook", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, header ? { "Stripe-Signature": header } : {}), body: raw });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json, text };
  };
  h.adm = (method, p, { body, session } = {}) => h.api(method, "/admin/api/" + p, { token: null, body, headers: Object.assign(session ? { Authorization: "Bearer " + session } : {}, method === "DELETE" ? { "Content-Type": "application/json" } : {}) });
  /** Bootstrap the first administrator (setup key = a configured library token) and enrol TOTP → a full bearer session. */
  h.enrol = async () => {
    const { TOKEN_A } = require("./helpers");
    const b = await h.adm("POST", "bootstrap", { body: { setupKey: TOKEN_A, name: "alice", password: "correct horse battery", bearer: true } });
    assert.equal(b.status, 201, b.text);
    const n = await h.adm("POST", "totp/new", { session: b.json.token, body: {} });
    const c = await h.adm("POST", "totp/confirm", { session: b.json.token, body: { code: TOTP.totp(TOTP.base32Decode(n.json.secret), t.now) } });
    assert.equal(c.status, 200, c.text);
    return c.json.token;
  };
  /** The audit log's events. */
  h.audit = () => { try { return fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch (e) { return []; } };
  const close0 = h.close;
  h.close = async () => { await close0(); await stripe.close(); };
  return h;
}

/** A subscription object as Stripe sends it in customer.subscription.* events. */
function subObj({ id, customer, status = "active", price = "price_proMonth01", item = "si_item0001", quantity = 1, periodEnd, cancelAtEnd = false }) {
  return { id, object: "subscription", customer, status, cancel_at_period_end: cancelAtEnd, current_period_end: periodEnd || Math.floor(Date.UTC(2027, 0, 4) / 1000),
    items: { object: "list", data: [{ id: item, object: "subscription_item", quantity, price: { id: price, object: "price" } }] } };
}

module.exports = { fakeStripe, startBilling, plansFile, subObj, KEY, WHSEC, PLANS };
