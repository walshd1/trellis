"use strict";
/**
 * Settings of hosted billing (package p-billing; src/billing.js; docs/saas.md "Billing"). Off unless
 * TRELLIS_SYNC_BILLING=stripe, which needs hosted accounts (TRELLIS_SYNC_SAAS=1). Read by src/config.js (one spread line);
 * a misconfiguration throws at start with a readable message and never echoes a key. Node built-ins only.
 * Tests: test/billing.test.js (PB-01).
 *
 *   TRELLIS_SYNC_BILLING=stripe                       turn billing on (anything else but empty / off refuses to start)
 *   TRELLIS_SYNC_BILLING_PLANS                        the plans file (src/billing-plans.js); required
 *   TRELLIS_SYNC_BILLING_STRIPE_KEY / _FILE           the Stripe secret key (sk_… or a restricted rk_…); required
 *   TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET / _FILE  the webhook signing secret(s) (whsec_…, comma-separated while
 *                                                     rotating); required
 *   TRELLIS_SYNC_BILLING_STRIPE_API                   API base (default https://api.stripe.com; plain http only to a
 *                                                     loopback address: the tests' fake)
 *   TRELLIS_SYNC_BILLING_GRACE_DAYS                   days after a failed payment before the plan falls to free (default 7)
 *   TRELLIS_SYNC_BILLING_WEBHOOK_TOLERANCE            seconds a webhook's signed timestamp may be off (default 300)
 *   TRELLIS_SYNC_BILLING_RETURN_URL                   where Checkout and the portal send people back (default
 *                                                     TRELLIS_SYNC_PUBLIC_URL + "/")
 *   TRELLIS_SYNC_BILLING_AUTOMATIC_TAX                1: Stripe Tax on Checkout and subscriptions (automatic_tax; the
 *                                                     billing address and tax ids are collected); default off
 */
const fs = require("node:fs");
const { loadPlans } = require("./billing-plans");

/** A secret from env[name] or the file env[name + "_FILE"] (trimmed); "" when neither is set. Throws on an unreadable file. */
function secretOf(env, name) {
  const f = env[name + "_FILE"];
  if (f) { try { return fs.readFileSync(f, "utf8").trim(); } catch (e) { throw new Error(`${name}_FILE: cannot read ${f} (${e.code || "error"})`); } }
  return String(env[name] || "").trim();
}
/** A whole number from v within [lo, hi], else def. */
function num(v, def, lo, hi) { const n = Number(v); return v !== undefined && v !== "" && Number.isInteger(n) && n >= lo && n <= hi ? n : def; }

/** The billing settings from env: {billing: null} when off, else {billing: {provider, plans, stripeKey, …}}. */
function billingConfig(env) {
  const mode = String(env.TRELLIS_SYNC_BILLING || "").trim().toLowerCase();
  if (!mode || mode === "off" || mode === "0") return { billing: null };
  if (mode !== "stripe") throw new Error('TRELLIS_SYNC_BILLING must be "stripe" (or unset)');
  if (!(env.TRELLIS_SYNC_SAAS === "1" || env.TRELLIS_SYNC_SAAS === "true" || env.TRELLIS_SYNC_SAAS === "yes")) throw new Error("TRELLIS_SYNC_BILLING needs hosted accounts (TRELLIS_SYNC_SAAS=1)");
  if (!env.TRELLIS_SYNC_BILLING_PLANS) throw new Error("TRELLIS_SYNC_BILLING_PLANS (the plans file) is required with TRELLIS_SYNC_BILLING=stripe");
  const plans = loadPlans(env.TRELLIS_SYNC_BILLING_PLANS);
  const stripeKey = secretOf(env, "TRELLIS_SYNC_BILLING_STRIPE_KEY");
  if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(stripeKey)) throw new Error("TRELLIS_SYNC_BILLING_STRIPE_KEY (or _FILE) must be a Stripe secret key (sk_test_…, sk_live_… or a restricted rk_…)");
  const webhookSecrets = secretOf(env, "TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET").split(",").map(s => s.trim()).filter(Boolean);
  if (!webhookSecrets.length || webhookSecrets.some(s => !/^whsec_[A-Za-z0-9+/=_-]{8,}$/.test(s))) throw new Error("TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET (or _FILE) must be the endpoint's signing secret (whsec_…; comma-separated while rotating)");
  const api = String(env.TRELLIS_SYNC_BILLING_STRIPE_API || "https://api.stripe.com").trim().replace(/(?<!\/)\/+$/, "");
  let u; try { u = new URL(api); } catch (e) { throw new Error("TRELLIS_SYNC_BILLING_STRIPE_API is not a valid address"); }
  const loop = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(u.hostname);
  if (u.username || u.password || u.search || u.hash || u.pathname !== "/" || !(u.protocol === "https:" || (u.protocol === "http:" && loop))) throw new Error("TRELLIS_SYNC_BILLING_STRIPE_API must be a plain https:// address (http only to a loopback test server)");
  const ret = String(env.TRELLIS_SYNC_BILLING_RETURN_URL || "").trim();
  if (ret) { let r; try { r = new URL(ret); } catch (e) { throw new Error("TRELLIS_SYNC_BILLING_RETURN_URL is not a valid address"); } if (!/^https?:$/.test(r.protocol)) throw new Error("TRELLIS_SYNC_BILLING_RETURN_URL must be http(s)"); }
  // the live/test mode of the key is reported (never the key): the admin page warns when a test key runs
  return { billing: { provider: "stripe", plans, stripeKey, webhookSecrets, stripeApi: api, liveMode: /_live_/.test(stripeKey),
    graceDays: num(env.TRELLIS_SYNC_BILLING_GRACE_DAYS, 7, 0, 90), toleranceSec: num(env.TRELLIS_SYNC_BILLING_WEBHOOK_TOLERANCE, 300, 30, 3600), returnUrl: ret,
    automaticTax: /^(1|true|yes|on)$/i.test(String(env.TRELLIS_SYNC_BILLING_AUTOMATIC_TAX || "").trim()) } };
}

module.exports = { billingConfig, secretOf };
