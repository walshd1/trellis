"use strict";
/**
 * Hosted billing with Stripe (package p-billing; docs/saas.md "Billing"; server/README.md "Billing"; threat model
 * docs/SECURITY-MODEL.md §5g). Off unless TRELLIS_SYNC_BILLING=stripe with hosted accounts on (src/billing-config.js);
 * then src/app.js builds it and it plugs into the accounts module's hook points (src/accounts.js): the limits provider
 * (a plan's limits: storage, data size, devices, spaces, members, organisations, seats; the per-library ones enforced by
 * quota.js, store.js and spaces.js), extend("billing") for the app's routes, onEvent (seats, deletion requests) and
 * onBeforeDelete (a purged account or a deleted organisation cancels its subscription). Node built-ins only.
 *
 * Who pays: an account (plans "for": "account") or an organisation (plans "for": "org", bought by its owner; the quantity
 * of the subscription item follows the seats in use, members plus open invitations: org.seats events update it, the
 * hourly sweep retries a failed update and drops invitations that expired). An organisation plan may also give its
 * members' own libraries more room (the plan's memberLimits; the more generous value per limit wins).
 *
 * Account deletion: a request sets the subscription to end with the paid period (cancel_at_period_end, remembered as
 * cancelReason "delete-requested"); withdrawing the request resumes it (cancel_at_period_end false) when the server set
 * it, never when the person had cancelled in the portal. Tax: with TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1 Checkout turns on
 * Stripe Tax (automatic_tax, the address and tax id collected and saved on the customer), and a live subscription that
 * still runs without it is switched on once; otherwise Stripe computes no tax unless the dashboard does.
 *
 * State lives with the payer's namespace (the account's library or the organisation's folder), so a cluster move carries
 * it: DATA_DIR/<ns>/billing.json {v: 1, kind, id, customer, subscription, status, plan, interval, priceId, itemId,
 * quantity, currentPeriodEnd, cancelAtPeriodEnd, cancelReason, taxEnabledAt, pastDueSince, graceUntil, downgradedAt,
 * comp: {plan, by, at, note} | null,
 * lastSubEventAt, updatedAt, log: [last 20 changes]}, mode 0600, under the lock "billing:<ns>". The secret index holds
 * "billing" (an anchor: the admin list) and "billing-customer" (secret "tbc_" + the Stripe customer id: webhooks find
 * the payer, and the cluster's routing proxy finds its node the same way). A purge removes all of it with the namespace.
 *
 * The plan in force (account.json / org.json "plan", set through accounts.setPlan, audited account.plan / org.plan): an
 * administrator's comp when there is one; else the subscription's plan while it is active or trialing, or past due /
 * unpaid within the grace period (TRELLIS_SYNC_BILLING_GRACE_DAYS after the first failed payment); else "free". The
 * grace period ends in the sweep, which downgrades and mails the payer (the accounts module's mailer).
 *
 * Webhooks (POST /billing/stripe/webhook, no session): the raw body's Stripe-Signature is checked (src/billing-stripe.js;
 * HMAC-SHA256, timestamp tolerance, constant-time), the event id is remembered for 7 days (DATA_DIR/_billing-events.json;
 * a repeat answers 200 {duplicate: true} without acting), an event of the other mode (test / live) is ignored, and an
 * event is acted on only for a customer this server made. Handled: checkout.session.completed,
 * customer.subscription.created / .updated / .deleted (older events of a subscription than the last one applied are
 * skipped), invoice.payment_failed (starts the grace period, mails), invoice.paid / invoice.payment_succeeded (ends it).
 * A failure to act answers 500, so Stripe delivers the event again.
 *
 * Routes: GET /account/api/billing (plans and the caller's subscriptions), POST /account/api/billing/checkout {plan,
 * interval, org?} → {url}, POST /account/api/billing/portal {org?} → {url} (the accounts module checks the session and
 * CSRF); GET /admin/api/billing, GET /admin/api/billing/subscriptions, POST /admin/api/billing/{accounts|orgs}/:id/plan
 * {plan | null, note} (comp; audited billing.comp). Keys never reach a log, an answer or the audit log.
 *
 * API: createBilling({config, accounts, store, audit, logger, clock, admin, publicBase, fetchBase}) → {enabled,
 * webhook(req, res, send), adminRoute(req, res, url, {readJson, send}), sweep(now), start(), stop(), stateOf(kind, id),
 * effectivePlan(b, now), plans}. Tests: test/billing*.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("./store");
const { readStateAsync } = require("./durable-file");
const { dropTrailingSlash, HttpError, readBody } = require("./http-util");
/* Stripe API paths start with V1 (kept out of literal "/v1/…" strings so the sync API's route scanners in test/ do not take
 * them for routes of this server). */
const V1 = "/v1";
const { safeJsonParse } = require("./security");
const { createStripe, verifySignature } = require("./billing-stripe");
const { FREE, LIMIT_KEYS } = require("./billing-plans");
const { optionalLog } = require("./log");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SEEN_TTL = 7 * DAY, SEEN_MAX = 20000, LOG_MAX = 20;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const STRIPE_ID = /^[a-z]{2,8}_[A-Za-z0-9]{6,120}$/;
const ACTIVE = new Set(["active", "trialing"]);
const GRACE = new Set(["past_due", "unpaid"]);
/** A subscription status that still bills (active, trialing, or in its grace period). */
const live = st => ACTIVE.has(st) || GRACE.has(st);
/** An organisation's subscription quantity: its seats in use, at least 1. */
const seatQty = s => Math.max(1, s.seats || 1);
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const NO_LIMIT_AT_ZERO = new Set(["maxDataBytes", "maxDevices"]); // 0 means "no limit" for these (store.js, accounts.js)
/**
 * The more generous of two values of limit k (an organisation plan's memberLimits against the member's own): undefined
 * takes the other; null (no budget at all) and, for maxDataBytes / maxDevices, 0 (no limit) win; else the larger number.
 */
function moreGenerous(k, a, b) {
  if (a === undefined) return b;
  if (a === null || b === null) return null;
  if (NO_LIMIT_AT_ZERO.has(k) && (a === 0 || b === 0)) return 0;
  return Math.max(a, b);
}
const sid = v => (typeof v === "string" && STRIPE_ID.test(v) ? v : v && typeof v === "object" && typeof v.id === "string" && STRIPE_ID.test(v.id) ? v.id : null);

function createBilling({ config, accounts, store, audit = () => {}, logger = null, clock = () => new Date(), admin = null, publicBase = () => config.publicUrl || "", retryDelayMs = 300 }) {
  const B = config.billing;
  const plans = B.plans;
  const now = () => clock().getTime();
  const iso = t => (t ? new Date(t).toISOString() : null);
  const log = optionalLog(logger);
  const stripe = createStripe({ key: B.stripeKey, base: B.stripeApi, retryDelayMs });
  const graceMs = B.graceDays * DAY;

  /* ---------- plans → limits (the accounts module's limits provider) ---------- */
  const planOf = id => (own(plans.byId, id) ? plans.byId[id] : plans.byId[FREE]);
  /**
   * The plan's limits for subject {kind, plan, orgPlans?} (base: the server's): a plan for the other kind of payer counts
   * as free. An account's library also gets, per key, the more generous of its own plan's limit and the memberLimits of
   * each organisation plan in force of the organisations the person belongs to (subject.orgPlans, from src/accounts.js).
   */
  function limitsProvider(subject, base) {
    let p = planOf(subject.plan);
    if (p.id !== FREE && p.for !== subject.kind) p = plans.byId[FREE];
    const out = Object.assign({}, p.limits);
    if (subject.kind !== "account" || !Array.isArray(subject.orgPlans)) return out;
    for (const id of subject.orgPlans) {
      const op = own(plans.byId, id) ? plans.byId[id] : null;
      if (!op || op.for !== "org" || !op.memberLimits) continue;
      for (const [k, v] of Object.entries(op.memberLimits)) out[k] = moreGenerous(k, own(out, k) ? out[k] : base ? base[k] : undefined, v);
    }
    return out;
  }
  accounts.setLimitsProvider(limitsProvider);

  /* ---------- billing.json ---------- */
  const file = ns => path.join(store.nsDir(ns), "billing.json");
  /** ns's billing state, or null when it has none. A damaged file throws (src/durable-file.js) instead of reading as
   * "no billing state", so edit() never writes a fresh record over it. */
  const read = ns => readStateAsync(file(ns), { missing: null, parse: t => safeJsonParse(t, { maxDepth: 8 }), valid: b => !!b && typeof b === "object" && b.v === 1 });
  /** Change ns's billing.json under its lock (fn edits it in place; created for subject on first use) → fn's answer or it. */
  const edit = (ns, subject, fn) => store.withLock(lockKey("billing", ns), async () => {
    let b = await read(ns); const fresh = !b;
    if (!b) b = { v: 1, kind: subject.kind, id: subject.id, customer: null, subscription: null, status: null, plan: null, interval: null, priceId: null, itemId: null, quantity: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, pastDueSince: null, graceUntil: null, downgradedAt: null, comp: null, lastSubEventAt: 0, updatedAt: null, log: [] };
    const r = await fn(b);
    b.updatedAt = iso(now());
    await atomicWrite(file(ns), JSON.stringify(b));
    if (fresh && !store.secretsOf(ns, "billing").length) await store.createSecret(ns, "billing", { extra: { subjectKind: subject.kind, subjectId: subject.id } });
    return r === undefined ? b : r;
  });
  const note = (b, event, extra) => { b.log.push(Object.assign({ at: iso(now()), event, status: b.status, plan: b.plan }, extra || {})); if (b.log.length > LOG_MAX) b.log.splice(0, b.log.length - LOG_MAX); };

  /** The plan in force for billing state b at time t (see the header). */
  function effectivePlan(b, t = now()) {
    if (!b) return FREE;
    if (b.comp && own(plans.byId, b.comp.plan)) return b.comp.plan;
    if (!b.subscription || !b.plan || !own(plans.byId, b.plan)) return FREE;
    if (ACTIVE.has(b.status)) return b.plan;
    if (GRACE.has(b.status) && b.graceUntil && b.graceUntil > t) return b.plan;
    return FREE;
  }

  /* ---------- payers ---------- */
  /** The payer {kind, id, ns, email, name, plan, ownerId?} of an account id / organisation id, or null. */
  async function subjectOf(kind, id, ns0 = null) {
    if (kind === "org") {
      const hit = await accounts.orgs.load(id).catch(() => null); if (!hit) return null;
      const o = hit.org, ownerM = own(o.members, o.ownerId) ? o.members[o.ownerId] : null;
      return { kind, id, ns: hit.ns, email: ownerM ? ownerM.email : null, name: o.name, plan: o.plan || FREE, ownerId: o.ownerId, members: Object.keys(o.members).length, seats: ((await accounts.orgs.seats(o)) || {}).used || Object.keys(o.members).length };
    }
    const ns = ns0 || await accounts.nsOfAccount(id); if (!ns) return null;
    const a = await accounts.loadAccount(ns); if (!a || a.id !== id) return null;
    return { kind: "account", id, ns, email: a.email, name: a.email, plan: a.plan || FREE, deletion: a.deletion || null };
  }
  /** Set the payer's plan to what b says now (accounts.setPlan: audited, emits) → whether it changed. */
  async function apply(subject, b, reason) {
    const want = effectivePlan(b);
    const cur = (await subjectOf(subject.kind, subject.id, subject.ns)) || subject;
    if (cur.plan === want) return false;
    await accounts.setPlan(subject.kind === "org" ? { kind: "org", id: subject.id } : { kind: "account", ns: subject.ns }, want, { by: "billing", reason });
    return true;
  }
  const brand = () => (accounts.brand ? accounts.brand() : "Trellis");
  /** Mail the payer (the account, or the organisation's owner) through the accounts module's mailer. */
  function mailTo(subject, subj, text, kind) {
    if (!subject.email || !accounts.sendMail) return;
    // the link opens the listed app origin the payer last signed in from, else the public URL (accounts.mailBaseFor)
    Promise.resolve(accounts.mailBaseFor ? accounts.mailBaseFor(subject) : "").catch(() => "").then(base => {
      accounts.sendMail(subject.email, `${brand()}: ${subj}`, text + `\n\nManage your plan in ${brand()}${base ? ` (${base}/)` : ""}: Settings → Sync → Account → Plan.\n`, "billing-" + kind);
    });
  }
  const what = s => (s.kind === "org" ? `the organisation "${s.name}"` : "your account");

  /** The Stripe customer of subject (made on first use, with an idempotency key per payer) → its id. */
  async function ensureCustomer(subject) {
    const b0 = await read(subject.ns);
    if (b0 && b0.customer) return b0.customer;
    const c = await stripe.post(V1 + "/customers", { email: subject.email || undefined, name: subject.kind === "org" ? subject.name : undefined, metadata: { trellis_kind: subject.kind, trellis_id: subject.id } }, "trellis-customer-" + subject.kind + "-" + subject.id);
    const cus = sid(c.id); if (!cus || !cus.startsWith("cus_")) throw new HttpError(502, "the payment provider answered without a customer");
    return edit(subject.ns, subject, async b => {
      if (b.customer) return b.customer;
      b.customer = cus; note(b, "customer");
      await store.createSecret(subject.ns, "billing-customer", { secret: "tbc_" + cus, extra: { subjectKind: subject.kind, subjectId: subject.id } }).catch(e => { if (e.status !== 409) throw e; });
      return cus;
    });
  }
  /** The payer of a Stripe customer id (this server's index) → subject | null. */
  async function subjectOfCustomer(cus) {
    if (!cus) return null;
    const e = await store.lookupSecret("tbc_" + cus);
    if (!e || e.kind !== "billing-customer") return null;
    const s = await subjectOf(e.subjectKind === "org" ? "org" : "account", e.subjectId, e.subjectKind === "org" ? null : e.ns);
    return s && s.ns === e.ns ? s : null;
  }

  /* ---------- the app's routes (/account/api/billing/…, signed in; src/accounts.js checks the session and CSRF) ---------- */
  const publicPlan = p => ({ id: p.id, name: p.name, for: p.for, description: p.description, intervals: Object.keys(p.prices), limits: accounts.limitsFor({ kind: p.for, id: "", plan: p.id }) });
  const view = (b, plan) => ({ plan, status: b ? b.status : null, interval: b ? b.interval : null, currentPeriodEnd: b ? iso(b.currentPeriodEnd) : null, cancelAtPeriodEnd: !!(b && b.cancelAtPeriodEnd), graceUntil: b && b.graceUntil && GRACE.has(b.status) ? iso(b.graceUntil) : null, comp: !!(b && b.comp), portal: !!(b && b.customer) });
  /** Where Checkout and the portal send people back: the app's own https origin when it is a listed app origin
   * (TRELLIS_SYNC_SAAS_APP_ORIGINS), else TRELLIS_SYNC_BILLING_RETURN_URL, else the public URL. */
  const returnBase = req => { const o = accounts.appOrigin(req); return (o && /^https:\/\//.test(o) ? o : dropTrailingSlash(String(B.returnUrl || publicBase(req) || ""))) + "/"; };
  /** The payer a request names: body.org (an organisation the caller owns) or the caller's account. */
  async function payerOf(sess, orgId) {
    if (orgId === undefined || orgId === null || orgId === "") return subjectOf("account", sess.account.id, sess.ns);
    if (!ID_RE.test(String(orgId))) throw new HttpError(404, "organisation not found");
    const s = await subjectOf("org", String(orgId));
    if (!s || s.ownerId !== sess.account.id) throw new HttpError(404, "organisation not found"); // only its owner buys for it; others learn nothing
    return s;
  }
  /** A URL from Stripe that is safe to hand to the browser (https; http only from the loopback test server) → it. */
  function safeUrl(u) {
    let x; try { x = new URL(String(u)); } catch (e) { x = null; }
    if (!x || !(x.protocol === "https:" || (x.protocol === "http:" && /^http:/.test(B.stripeApi)))) throw new HttpError(502, "the payment provider answered without a usable link");
    return x.toString();
  }
  async function appRoute(req, res, { part, M, sess, body, send }) {
    if (part.length === 1 && M === "GET") {
      const mine = await read(sess.ns);
      const orgs = [];
      for (const [id, role] of Object.entries(sess.account.orgs || {})) {
        if (role !== "owner") continue;
        const s = await subjectOf("org", id).catch(() => null); if (!s || s.ownerId !== sess.account.id) continue;
        const b = await read(s.ns); orgs.push(Object.assign({ id, name: s.name, members: s.members, seats: s.seats }, view(b, s.plan)));
      }
      return send(res, 200, { enabled: true, testMode: !B.liveMode, plans: plans.list.map(publicPlan), account: view(mine, sess.account.plan || FREE), orgs }, { "Cache-Control": "no-store" });
    }
    if (part.length === 2 && part[1] === "checkout" && M === "POST") {
      const b = await body(2048);
      const subject = await payerOf(sess, b.org);
      if (!subject) throw new HttpError(404, "no such account");
      if (subject.kind === "account" && sess.account.deletion) throw new HttpError(409, "this account is being deleted", { code: "deleting" });
      const p = typeof b.plan === "string" && own(plans.byId, b.plan) ? plans.byId[b.plan] : null;
      const interval = b.interval === undefined ? Object.keys(p ? p.prices : {})[0] : b.interval;
      if (!p || p.id === FREE || !own(p.prices, interval)) throw new HttpError(400, "unknown plan or billing interval", { code: "bad_plan" });
      if (p.for !== subject.kind) throw new HttpError(400, p.for === "org" ? "this plan is for organisations" : "this plan is for personal accounts", { code: "plan_kind" });
      const cur = await read(subject.ns);
      if (cur && cur.subscription && live(cur.status)) throw new HttpError(409, "there is a subscription already: change it in the billing portal", { code: "subscribed" });
      const customer = await ensureCustomer(subject);
      const base = returnBase(req);
      const meta = { trellis_kind: subject.kind, trellis_id: subject.id, trellis_plan: p.id };
      const cs = await stripe.post(V1 + "/checkout/sessions", { mode: "subscription", customer, client_reference_id: subject.kind + ":" + subject.id,
        line_items: [{ price: p.prices[interval], quantity: subject.kind === "org" ? seatQty(subject) : 1 }],
        success_url: base + "#trellis-billing=done", cancel_url: base + "#trellis-billing=cancel", metadata: meta, subscription_data: { metadata: meta },
        ...(B.automaticTax ? { automatic_tax: { enabled: true }, customer_update: { address: "auto", name: "auto" }, billing_address_collection: "required", tax_id_collection: { enabled: true } } : {}) });
      audit("billing.checkout", { target: subject.kind + ":" + subject.id, plan: p.id, interval });
      return send(res, 200, { url: safeUrl(cs.url) }, { "Cache-Control": "no-store" });
    }
    if (part.length === 2 && part[1] === "portal" && M === "POST") {
      const b = await body(1024);
      const subject = await payerOf(sess, b.org);
      const cur = subject && await read(subject.ns);
      if (!cur || !cur.customer) throw new HttpError(409, "there is nothing to manage yet: choose a plan first", { code: "no_customer" });
      const ps = await stripe.post(V1 + "/billing_portal/sessions", { customer: cur.customer, return_url: returnBase(req) });
      audit("billing.portal", { target: subject.kind + ":" + subject.id });
      return send(res, 200, { url: safeUrl(ps.url) }, { "Cache-Control": "no-store" });
    }
    throw new HttpError(404, "not found");
  }
  accounts.extend("billing", { route: async (req, res, ctx) => { try { return await appRoute(req, res, ctx); } catch (e) { throw e && e.name === "StripeError" ? stripeFailed(e) : e; } }, info: () => ({ billing: true }) });
  /** A Stripe failure as the app sees it: 502, with Stripe's message only for a card or request problem it explains. */
  function stripeFailed(e) {
    log("warn", "billing: Stripe request failed", { status: e.status, type: e.type, code: e.code });
    return new HttpError(502, "the payment provider could not be reached; try again in a moment", { code: "provider_error" });
  }

  /* ---------- webhooks ---------- */
  const seenFile = path.join(config.dataDir, "_billing-events.json");
  let seen = null; // Map event id → time first acted on
  const inflight = new Set();
  async function loadSeen() {
    if (seen) return seen;
    seen = new Map();
    try { const j = safeJsonParse(await fsp.readFile(seenFile, "utf8"), { maxBytes: 8 * 1024 * 1024, maxDepth: 4 }); if (j && j.ids && typeof j.ids === "object") for (const [k, v] of Object.entries(j.ids)) if (Number.isFinite(v)) seen.set(k, v); } catch (e) { /* none yet */ }
    return seen;
  }
  /** Remember event id (drop ids older than 7 days, keep at most 20000) and write the file. */
  async function remember(id) {
    const m = await loadSeen(); const t = now();
    m.set(id, t);
    for (const [k, v] of m) { if (t - v > SEEN_TTL || m.size > SEEN_MAX) m.delete(k); else break; }
    await store.withLock("billing-events", () => atomicWrite(seenFile, JSON.stringify({ v: 1, ids: Object.fromEntries(m) })));
  }
  const counters = { received: 0, rejected: 0, duplicate: 0, ignored: 0, failed: 0 };

  /** POST /billing/stripe/webhook (see the header). */
  async function webhook(req, res, send) {
    if (req.method !== "POST") return send(res, 405, { error: "POST only" }, { Allow: "POST" });
    const raw = await readBody(req, 1024 * 1024);
    const v = verifySignature(raw, req.headers["stripe-signature"], B.webhookSecrets, B.toleranceSec, Math.floor(now() / 1000));
    if (!v.ok) { counters.rejected++; log("warn", "billing webhook refused", { reason: v.reason }); return send(res, 400, { error: "signature check failed", code: "bad_signature", reason: v.reason }); }
    let ev = null; try { ev = safeJsonParse(raw.toString("utf8"), { maxBytes: 1024 * 1024, maxDepth: 40 }); } catch (e) { ev = null; }
    if (!ev || typeof ev.id !== "string" || !/^evt_[A-Za-z0-9]{6,120}$/.test(ev.id) || typeof ev.type !== "string" || !ev.data || !ev.data.object || typeof ev.data.object !== "object") return send(res, 400, { error: "not a Stripe event", code: "bad_event" });
    counters.received++;
    const m = await loadSeen();
    if (m.has(ev.id)) { counters.duplicate++; return send(res, 200, { received: true, duplicate: true }); }
    if (inflight.has(ev.id)) return send(res, 409, { error: "this event is being handled" });
    if (typeof ev.livemode === "boolean" && ev.livemode !== B.liveMode) { counters.ignored++; log("warn", "billing webhook of the other mode ignored", { type: ev.type.slice(0, 60), livemode: ev.livemode }); return send(res, 200, { received: true, ignored: "mode" }); }
    inflight.add(ev.id);
    try {
      const r = await handle(ev);
      await remember(ev.id);
      if (r && r.ignored) counters.ignored++;
      return send(res, 200, Object.assign({ received: true }, r || {}));
    } catch (e) {
      counters.failed++;
      log("error", "billing webhook not handled", { type: ev.type.slice(0, 60), err: String(e && e.message).slice(0, 200) });
      return send(res, 500, { error: "not handled; send it again later" });
    } finally { inflight.delete(ev.id); }
  }

  /**
   * An event for a customer this node does not know: ignored (200), except in a cluster when the object carries this
   * server's metadata (trellis_id): the proxy's index may lag behind a customer made moments ago on another node, so the
   * webhook answers 500 and Stripe delivers it again (through the proxy, to the right node).
   */
  function unknownCustomer(o) {
    if (config.cluster && o && o.metadata && typeof o.metadata === "object" && typeof o.metadata.trellis_id === "string") throw new Error("customer not on this node yet");
    return { ignored: "customer" };
  }
  /** Act on one verified event → {handled} | {ignored: reason}. */
  async function handle(ev) {
    const o = ev.data.object; const at = Number(ev.created) * 1000 || now();
    const cus = sid(o.object === "customer" ? o.id : o.customer);
    switch (ev.type) {
      case "checkout.session.completed": return checkoutDone(o, cus);
      case "customer.subscription.created": case "customer.subscription.updated": case "customer.subscription.deleted": return subscriptionEvent(ev.type, o, cus, at);
      case "invoice.payment_failed": return paymentFailed(o, cus);
      case "invoice.paid": case "invoice.payment_succeeded": return paymentOk(o, cus);
      default: return { ignored: "type" };
    }
  }
  async function checkoutDone(o, cus) {
    if (o.mode !== "subscription") return { ignored: "mode" };
    const s = await subjectOfCustomer(cus); if (!s) return unknownCustomer(o);
    if (o.client_reference_id && o.client_reference_id !== s.kind + ":" + s.id) { log("warn", "billing: checkout for another payer ignored", {}); return { ignored: "reference" }; }
    const sub = sid(o.subscription);
    const planId = o.metadata && typeof o.metadata.trellis_plan === "string" && own(plans.byId, o.metadata.trellis_plan) && plans.byId[o.metadata.trellis_plan].for === s.kind ? o.metadata.trellis_plan : null;
    const paid = o.payment_status === "paid" || o.payment_status === "no_payment_required";
    const b = await edit(s.ns, s, x => {
      if (sub && x.subscription !== sub) { x.subscription = sub; x.lastSubEventAt = 0; x.status = paid ? "active" : "incomplete"; if (planId) x.plan = planId; }
      else if (sub && !x.status) x.status = paid ? "active" : "incomplete";
      if (!x.plan && planId) x.plan = planId;
      x.pastDueSince = x.graceUntil = x.downgradedAt = null;
      note(x, "checkout.completed");
    });
    await apply(s, b, "checkout");
    audit("billing.subscribed", { target: s.kind + ":" + s.id, plan: b.plan, actor: "stripe" });
    return { handled: true };
  }
  async function subscriptionEvent(type, o, cus, at) {
    const s = await subjectOfCustomer(cus); if (!s) return unknownCustomer(o);
    const sub = sid(o.id); if (!sub || !sub.startsWith("sub_")) return { ignored: "subscription" };
    const item = o.items && Array.isArray(o.items.data) && o.items.data[0] ? o.items.data[0] : null;
    const price = item && item.price ? sid(item.price) : null;
    const mapped = price && own(plans.byPrice, price) ? plans.byPrice[price] : null;
    if (price && !mapped) log("error", "billing: a subscription uses a price that is in no plan (TRELLIS_SYNC_BILLING_PLANS)", { price: price.slice(0, 40) });
    const status = type === "customer.subscription.deleted" ? "canceled" : String(o.status || "");
    const before = (await read(s.ns)) || {};
    let stale = false, startedGrace = false, ended = false, taxOff = false;
    const b = await edit(s.ns, s, x => {
      if (x.subscription && x.subscription !== sub) {
        // another subscription of the same customer: adopt a live one; an old one ending changes nothing
        if (!live(status) || (ACTIVE.has(x.status) && x.lastSubEventAt > at)) { stale = true; return; }
        x.lastSubEventAt = 0;
      }
      if (x.subscription === sub && at < (x.lastSubEventAt || 0)) { stale = true; return; }
      x.subscription = sub; x.lastSubEventAt = at; x.status = status;
      x.plan = mapped && plans.byId[mapped.plan].for === s.kind ? mapped.plan : null; x.interval = mapped ? mapped.interval : null; x.priceId = price;
      x.itemId = item ? sid(item.id) : null; x.quantity = item && Number.isInteger(item.quantity) ? item.quantity : null;
      const cpe = Number(o.current_period_end || (item && item.current_period_end)) || 0; x.currentPeriodEnd = cpe ? cpe * 1000 : null;
      x.cancelAtPeriodEnd = o.cancel_at_period_end === true;
      if (!x.cancelAtPeriodEnd) x.cancelReason = null;
      taxOff = !!(B.automaticTax && live(status) && o.automatic_tax && o.automatic_tax.enabled === false && !x.taxEnabledAt);
      if (ACTIVE.has(status)) { x.pastDueSince = x.graceUntil = x.downgradedAt = null; }
      else if (GRACE.has(status)) { if (!x.graceUntil) { x.pastDueSince = now(); x.graceUntil = now() + graceMs; startedGrace = true; } }
      else if (status === "canceled" || status === "incomplete_expired") { ended = true; x.pastDueSince = x.graceUntil = null; }
      note(x, type.slice("customer.".length), { sub: sub.slice(0, 32) });
    });
    if (stale) return { ignored: "stale" };
    await apply(s, b, type);
    if (taxOff) await enableTax(s, sub);
    if (startedGrace) graceMail(s, b);
    if (ended && before.status !== "canceled") mailTo(s, "your subscription ended", `The subscription of ${what(s)} has ended, so it is on the free plan now. Your data stays; what is over the free plan's limits can be read and deleted but not grown.`, "ended");
    return { handled: true };
  }
  /**
   * TRELLIS_SYNC_BILLING_AUTOMATIC_TAX: turn Stripe Tax on for a live subscription that runs without it (made before the
   * setting, or in the dashboard). Tried once per subscription (taxEnabledAt); a refusal (no customer address yet) is
   * logged and never fails the webhook. Audited billing.tax.
   */
  async function enableTax(s, sub) {
    try {
      await stripe.post(V1 + "/subscriptions/" + sub, { automatic_tax: { enabled: true } });
      await edit(s.ns, s, x => { x.taxEnabledAt = iso(now()); note(x, "automatic-tax"); });
      audit("billing.tax", { target: s.kind + ":" + s.id, automaticTax: true, actor: "server" });
    } catch (e) {
      log("warn", "billing: turning on automatic tax failed", { status: e && e.status, code: e && e.code });
      await edit(s.ns, s, x => { x.taxEnabledAt = "failed:" + iso(now()); }).catch(() => {});
    }
  }
  /** The mail when a payment failed and the grace period started. */
  function graceMail(s, b) {
    mailTo(s, "a payment failed", `A payment for ${what(s)} failed. Please update your payment method in the billing portal by ${iso(b.graceUntil).slice(0, 10)}; after that ${s.kind === "org" ? "the organisation moves" : "you move"} to the free plan.`, "payment-failed");
  }
  async function paymentFailed(o, cus) {
    const s = await subjectOfCustomer(cus); if (!s) return unknownCustomer(o);
    const sub = sid(o.subscription);
    let started = false;
    const b = await edit(s.ns, s, x => {
      if (sub && x.subscription && sub !== x.subscription) return;
      if (!x.graceUntil) { x.pastDueSince = now(); x.graceUntil = now() + graceMs; started = true; }
      if (ACTIVE.has(x.status)) x.status = "past_due";
      note(x, "invoice.payment_failed", { attempt: Number(o.attempt_count) || null });
    });
    await apply(s, b, "payment_failed");
    if (started) graceMail(s, b);
    audit("billing.payment-failed", { target: s.kind + ":" + s.id, graceUntil: iso(b.graceUntil), actor: "stripe" });
    return { handled: true };
  }
  async function paymentOk(o, cus) {
    const s = await subjectOfCustomer(cus); if (!s) return unknownCustomer(o);
    const sub = sid(o.subscription);
    const b = await edit(s.ns, s, x => {
      if (sub && x.subscription && sub !== x.subscription) return;
      if (x.graceUntil || GRACE.has(x.status)) { x.pastDueSince = x.graceUntil = x.downgradedAt = null; if (GRACE.has(x.status)) x.status = "active"; note(x, "invoice.paid"); }
    });
    await apply(s, b, "payment_ok");
    return { handled: true };
  }

  /* ---------- seats: an organisation's subscription quantity follows its seats (members and open invitations) ---------- */
  /** Make org id's subscription item quantity equal its seats in use: members plus open invitations (at least 1) → the
   * quantity, or null when nothing to do. An invitation that expires unanswered drops out at the next hourly sweep. */
  function syncSeats(id) {
    return store.withLock(lockKey("billing-seats", id), async () => { // one sync at a time per organisation
      try {
        const s = await subjectOf("org", id); if (!s) return null;
        const b = await read(s.ns);
        if (!b || !b.subscription || !b.itemId || !live(b.status)) return null;
        const want = seatQty(s);
        if (b.quantity === want) return want;
        await stripe.post(V1 + "/subscription_items/" + b.itemId, { quantity: want, proration_behavior: "create_prorations" });
        await edit(s.ns, s, x => { x.quantity = want; x.seatError = null; note(x, "seats", { quantity: want }); });
        audit("billing.seats", { target: "org:" + id, quantity: want, actor: "server" });
        return want;
      } catch (e) {
        log("warn", "billing: seat update failed (retried by the sweep)", { err: String(e && e.message).slice(0, 200) });
        const s = await subjectOf("org", id).catch(() => null);
        if (s) await edit(s.ns, s, x => { x.seatError = iso(now()); }).catch(() => {});
        return null;
      }
    });
  }
  const offEvents = accounts.onEvent((type, data) => {
    if (type === "org.seats" && data && ID_RE.test(String(data.id))) syncSeats(data.id);
    if (type === "account.delete-requested" && data && ID_RE.test(String(data.id))) inOrder(data.id, () => cancelAtEnd(data.id)).catch(e => log("warn", "billing: cancelling at period end failed", { err: String(e && e.message).slice(0, 200) }));
    if (type === "account.delete-cancelled" && data && ID_RE.test(String(data.id))) inOrder(data.id, () => resumeAfterCancel(data.id)).catch(e => log("warn", "billing: resuming the subscription failed", { err: String(e && e.message).slice(0, 200) }));
  });
  /** Run fn after the previous deletion-related call of account id (one at a time per account, so a request and its
   * withdrawal stay in order) → fn's promise. */
  const inOrder = (id, fn) => store.withLock(lockKey("billing-del", id), fn);
  /** An account asked to be deleted: its subscription ends with the paid period (no renewal). */
  async function cancelAtEnd(id) {
    const s = await subjectOf("account", id); if (!s) return;
    const b = await read(s.ns); if (!b || !b.subscription || b.status === "canceled" || b.cancelAtPeriodEnd) return;
    await stripe.post(V1 + "/subscriptions/" + b.subscription, { cancel_at_period_end: true });
    await edit(s.ns, s, x => { x.cancelAtPeriodEnd = true; x.cancelReason = "delete-requested"; note(x, "cancel-at-period-end", { reason: "delete-requested" }); });
    audit("billing.cancel", { target: "account:" + id, when: "period_end", reason: "delete-requested", actor: "server" });
  }
  /**
   * An account withdrew its deletion request: when the server had set its subscription to end at the period's end for
   * that request (cancelReason "delete-requested"), it renews again (Stripe cancel_at_period_end=false; audited
   * billing.resume). A cancellation the person made in the portal, or a subscription that already ended, is left alone.
   */
  async function resumeAfterCancel(id) {
    const s = await subjectOf("account", id); if (!s) return;
    const b = await read(s.ns);
    if (!b || !b.subscription || !b.cancelAtPeriodEnd || b.cancelReason !== "delete-requested" || !live(b.status)) return;
    await stripe.post(V1 + "/subscriptions/" + b.subscription, { cancel_at_period_end: false });
    await edit(s.ns, s, x => { x.cancelAtPeriodEnd = false; x.cancelReason = null; note(x, "resumed", { reason: "delete-cancelled" }); });
    audit("billing.resume", { target: "account:" + id, reason: "delete-cancelled", actor: "server" });
  }
  const offDelete = accounts.onBeforeDelete(async (kind, { id, ns }) => {
    const b = await read(ns); if (!b || !b.subscription || b.status === "canceled" || b.status === "incomplete_expired") return;
    await stripe.del(V1 + "/subscriptions/" + b.subscription);
    audit("billing.cancel", { target: kind + ":" + id, when: "now", reason: kind === "org" ? "org-deleted" : "account-purged", actor: "server" });
  });

  /* ---------- the sweep: grace periods that ended, seat updates that failed ---------- */
  /** Downgrade payers whose grace period ended (mail them) and retry seat updates → {downgraded, seats}. */
  async function sweep(t = now()) {
    const all = await store.loadSecrets(); let downgraded = 0, seats = 0;
    const subjects = Object.values(all).filter(e => e && e.kind === "billing");
    for (const e of subjects) {
      try {
        const b = await read(e.ns); if (!b) continue;
        const s = await subjectOf(b.kind, b.id, b.kind === "account" ? e.ns : null); if (!s || s.ns !== e.ns) continue;
        if (b.graceUntil && b.graceUntil <= t && !b.downgradedAt && GRACE.has(b.status)) {
          const nb = await edit(s.ns, s, x => { x.downgradedAt = t; note(x, "grace-ended"); });
          if (await apply(s, nb, "grace-ended")) { downgraded++; mailTo(s, "moved to the free plan", `The payment for ${what(s)} is still missing, so ${s.kind === "org" ? "the organisation is" : "you are"} on the free plan now. Your data stays. Pay the open invoice in the billing portal to get your plan back.`, "downgraded"); audit("billing.downgrade", { target: s.kind + ":" + s.id, reason: "grace-ended", actor: "server" }); }
        } else if (b.kind === "org" && b.subscription && b.itemId && b.quantity !== seatQty(s)) { if (await syncSeats(b.id)) seats++; }
      } catch (err) { log("warn", "billing sweep: one payer failed", { err: String(err && err.message).slice(0, 200) }); }
    }
    return { downgraded, seats };
  }
  let timer = null;
  const start = () => { if (!timer) { timer = setInterval(() => { sweep().catch(e => log("error", "billing sweep failed", { err: String(e && e.message) })); }, config.billingSweepMs || HOUR); if (timer.unref) timer.unref(); } };
  const stop = () => { if (timer) clearInterval(timer); timer = null; offEvents(); offDelete(); };

  /* ---------- administrators (/admin/api/billing/…) ---------- */
  async function adminRoute(req, res, url, { readJson, send }) {
    const p = dropTrailingSlash(url.pathname);
    if (p !== "/admin/api/billing" && !p.startsWith("/admin/api/billing/")) return false;
    if (!admin) throw new HttpError(404, "not found");
    res.setHeader("Cache-Control", "no-store");
    const part = p.split("/").slice(4); const M = req.method;
    if (!part.length && M === "GET") { await admin.authorize(req, false, { cluster: true }); return send(res, 200, { enabled: true, provider: "stripe", liveMode: B.liveMode, graceDays: B.graceDays, automaticTax: !!B.automaticTax, plans: plans.list.map(x => Object.assign(publicPlan(x), { prices: x.prices })), webhook: { path: "/billing/stripe/webhook", counters } }), true; }
    if (part[0] === "subscriptions" && part.length === 1 && M === "GET") {
      await admin.authorize(req, false, { cluster: true });
      const all = await store.loadSecrets(); const out = [];
      for (const e of Object.values(all)) {
        if (!e || e.kind !== "billing") continue;
        if (config.nsActive && !config.nsActive(e.ns)) continue; // a cluster: a copy that moved to another node (listed there)
        const b = await read(e.ns).catch(() => null); if (!b) continue;
        const s = await subjectOf(b.kind, b.id, b.kind === "account" ? e.ns : null).catch(() => null);
        out.push({ kind: b.kind, id: b.id, name: s ? s.name : null, plan: s ? s.plan : null, planBilled: b.plan, status: b.status, interval: b.interval, quantity: b.quantity, currentPeriodEnd: iso(b.currentPeriodEnd), cancelAtPeriodEnd: !!b.cancelAtPeriodEnd, graceUntil: iso(b.graceUntil), comp: b.comp, customer: b.customer, seatError: b.seatError || null, updatedAt: b.updatedAt });
        if (out.length >= 1000) break;
      }
      return send(res, 200, { subscriptions: out }), true;
    }
    if ((part[0] === "accounts" || part[0] === "orgs") && part.length === 3 && part[2] === "plan" && M === "POST") {
      const me = await admin.authorize(req, true, { cluster: true });
      const b = await readJson(req, 4096);
      const kind = part[0] === "orgs" ? "org" : "account";
      if (!ID_RE.test(part[1])) throw new HttpError(404, "no such " + kind);
      const s = await subjectOf(kind, part[1]); if (!s) throw new HttpError(404, "no such " + kind);
      const plan = b.plan === null ? null : typeof b.plan === "string" && own(plans.byId, b.plan) ? b.plan : undefined;
      if (plan === undefined) throw new HttpError(400, "plan is one of " + plans.list.map(x => x.id).join(", ") + ", or null to end a comp", { code: "bad_plan" });
      if (plan && plan !== FREE && plans.byId[plan].for !== kind) throw new HttpError(400, "that plan is for " + (kind === "org" ? "accounts" : "organisations"), { code: "plan_kind" });
      const noteText = typeof b.note === "string" ? b.note.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200) : "";
      const nb = await edit(s.ns, s, x => { x.comp = plan ? { plan, by: "admin:" + me.id, at: iso(now()), note: noteText } : null; note(x, plan ? "comp" : "comp-ended", { by: "admin:" + me.id }); });
      await apply(s, nb, plan ? "comp" : "comp-ended");
      audit("billing.comp", { target: kind + ":" + s.id, plan, note: noteText || undefined, actor: "admin:" + me.id });
      return send(res, 200, { ok: true, plan: effectivePlan(nb), comp: nb.comp }), true;
    }
    throw new HttpError(404, "not found");
  }

  /** The billing state of an account / organisation id (tests, the CLI) → billing.json | null. */
  async function stateOf(kind, id) { const s = await subjectOf(kind, id); return s ? read(s.ns) : null; }

  return { enabled: true, webhook, adminRoute, sweep, start, stop, stateOf, effectivePlan, syncSeats, plans, counters, LIMIT_KEYS };
}

module.exports = { createBilling };
