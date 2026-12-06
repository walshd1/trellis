"use strict";
/**
 * The plans of hosted billing (package p-billing; src/billing.js; docs/saas.md "Billing"). The operator lists them in a
 * JSON file (TRELLIS_SYNC_BILLING_PLANS); this module reads it and validates it strictly, so a typo stops the server at
 * start instead of selling the wrong limits. Node built-ins only. Tests: test/p-billing.test.js (PB-01).
 *
 * File format (every key optional unless marked; unknown keys are refused):
 *   {"plans": {
 *     "<plan id>": {                            a-z first, then a-z 0-9 _ -, at most 32; "free" is built in
 *       "name": "Pro",                          required, 1 to 60 characters
 *       "for": "account" | "org",               who buys it (default "account"); an org plan is billed per seat
 *       "prices": {"month": "price_…", "year": "price_…"}   Stripe price ids (at least one; none for "free")
 *       "limits": {"storageQuotaBytes": n, "maxDataBytes": n, "maxDevices": n, "spacesMax": n, "spaceMaxMembers": n,
 *                  "orgsMax": n, "seats": n}    whole numbers ≥ 0 (storageQuotaBytes ≥ 1); a missing one keeps the server's
 *       "description": "…"                      shown in the app, at most 200 characters
 *       "memberLimits": {"storageQuotaBytes": n, "maxDataBytes": n, "maxDevices": n, "spacesMax": n, "spaceMaxMembers": n}
 *                                               org plans only: what each member's own library gets at least while the
 *                                               organisation is on this plan (per key the more generous value wins)
 *     }, …}}
 * The built-in "free" plan has the server's limits (no prices); the file may list "free" to set its limits and name.
 * A price id may appear in one plan only (a webhook maps a price back to its plan).
 *
 * API: parsePlans(text, source) → {list: [plan], byId: {id: plan}, byPrice: {priceId: {plan, interval}}}; loadPlans(file);
 * LIMIT_KEYS; MEMBER_KEYS; FREE. A plan: {id, name, for, prices: {interval: priceId}, limits: {…}, description,
 * memberLimits: {…} | null}.
 */
const fs = require("node:fs");
const { safeJsonParse } = require("./security");

const LIMIT_KEYS = ["storageQuotaBytes", "maxDataBytes", "maxDevices", "spacesMax", "spaceMaxMembers", "orgsMax", "seats"];
const PLAN_KEYS = ["name", "for", "prices", "limits", "description", "memberLimits"];
const MEMBER_KEYS = ["storageQuotaBytes", "maxDataBytes", "maxDevices", "spacesMax", "spaceMaxMembers"]; // an org plan's memberLimits
const INTERVALS = ["month", "year"];
const ID_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const PRICE_RE = /^price_[A-Za-z0-9]{1,100}$/;
const FREE = "free";
const MAX_PLANS = 50;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v, max) => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);

/** Validate one plan's JSON (id, raw, where for messages) → the plan; throws Error naming the problem. */
function checkPlan(id, raw, where) {
  const bad = msg => new Error(`${where}: plan "${id}": ${msg}`);
  if (!isObj(raw)) throw bad("must be an object");
  for (const k of Object.keys(raw)) if (!PLAN_KEYS.includes(k)) throw bad(`unknown key "${String(k).slice(0, 40)}" (allowed: ${PLAN_KEYS.join(", ")})`);
  if (!text(raw.name, 60)) throw bad("needs a name of 1 to 60 characters");
  const kind = raw.for === undefined ? "account" : raw.for;
  if (kind !== "account" && kind !== "org") throw bad('"for" is "account" or "org"');
  if (raw.description !== undefined && !text(raw.description, 200)) throw bad("description is 1 to 200 characters");
  const prices = {};
  if (raw.prices !== undefined) {
    if (!isObj(raw.prices)) throw bad('"prices" must be an object like {"month": "price_…"}');
    for (const [k, v] of Object.entries(raw.prices)) {
      if (!INTERVALS.includes(k)) throw bad(`price interval "${String(k).slice(0, 20)}" is not one of ${INTERVALS.join(", ")}`);
      if (typeof v !== "string" || !PRICE_RE.test(v)) throw bad(`prices.${k} must be a Stripe price id (price_…)`);
      prices[k] = v;
    }
  }
  if (id === FREE && Object.keys(prices).length) throw bad("the free plan has no prices");
  if (id !== FREE && !Object.keys(prices).length) throw bad("needs at least one price (prices.month or prices.year)");
  const limits = {};
  if (raw.limits !== undefined) {
    if (!isObj(raw.limits)) throw bad('"limits" must be an object');
    for (const [k, v] of Object.entries(raw.limits)) {
      if (!LIMIT_KEYS.includes(k)) throw bad(`unknown limit "${String(k).slice(0, 40)}" (allowed: ${LIMIT_KEYS.join(", ")})`);
      if (!Number.isSafeInteger(v) || v < 0 || (k === "storageQuotaBytes" && v < 1)) throw bad(`limits.${k} must be a whole number ≥ ${k === "storageQuotaBytes" ? 1 : 0}`);
      limits[k] = v;
    }
  }
  let memberLimits = null;
  if (raw.memberLimits !== undefined) {
    if (kind !== "org") throw bad('"memberLimits" is for organisation plans ("for": "org") only');
    if (!isObj(raw.memberLimits)) throw bad('"memberLimits" must be an object');
    memberLimits = {};
    for (const [k, v] of Object.entries(raw.memberLimits)) {
      if (!MEMBER_KEYS.includes(k)) throw bad(`unknown member limit "${String(k).slice(0, 40)}" (allowed: ${MEMBER_KEYS.join(", ")})`);
      if (!Number.isSafeInteger(v) || v < 0 || (k === "storageQuotaBytes" && v < 1)) throw bad(`memberLimits.${k} must be a whole number ≥ ${k === "storageQuotaBytes" ? 1 : 0}`);
      memberLimits[k] = v;
    }
  }
  return { id, name: raw.name.trim(), for: kind, prices, limits, description: raw.description ? raw.description.trim() : "", memberLimits };
}

/** Parse and validate a plans file's text → {list, byId, byPrice}; throws Error(message naming the file and the problem). */
function parsePlans(src, where = "TRELLIS_SYNC_BILLING_PLANS") {
  let j; try { j = safeJsonParse(String(src), { maxBytes: 256 * 1024, maxDepth: 6 }); } catch (e) { throw new Error(`${where}: not valid JSON (${String(e.message).slice(0, 80)})`); }
  if (!isObj(j)) throw new Error(`${where}: must be a JSON object {"plans": {…}}`);
  for (const k of Object.keys(j)) if (k !== "plans") throw new Error(`${where}: unknown top-level key "${String(k).slice(0, 40)}" (only "plans")`);
  if (!isObj(j.plans)) throw new Error(`${where}: "plans" must be an object of plan id → plan`);
  const ids = Object.keys(j.plans);
  if (ids.length > MAX_PLANS) throw new Error(`${where}: at most ${MAX_PLANS} plans`);
  const byId = Object.create(null), byPrice = Object.create(null), list = [];
  if (!own(j.plans, FREE)) { const free = { id: FREE, name: "Free", for: "account", prices: {}, limits: {}, description: "", memberLimits: null }; byId[FREE] = free; list.push(free); }
  for (const id of ids) {
    if (!ID_RE.test(id)) throw new Error(`${where}: plan id "${id.slice(0, 40)}" must be a-z first, then a-z 0-9 _ - (at most 32)`);
    const p = checkPlan(id, j.plans[id], where);
    for (const [interval, price] of Object.entries(p.prices)) {
      if (byPrice[price]) throw new Error(`${where}: price ${price} is used by plans "${byPrice[price].plan}" and "${id}"`);
      byPrice[price] = { plan: id, interval };
    }
    if (id === FREE) list.unshift(p); else list.push(p);
    byId[id] = p;
  }
  if (byId[FREE].for !== "account") throw new Error(`${where}: plan "free" is for everyone; leave out "for"`);
  return { list, byId, byPrice };
}

/** Read and validate the plans file (path) → parsePlans' result; throws on a missing or invalid file. */
function loadPlans(file) {
  let src; try { src = fs.readFileSync(file, "utf8"); } catch (e) { throw new Error(`TRELLIS_SYNC_BILLING_PLANS: cannot read ${file} (${e.code || e.message})`); }
  return parsePlans(src, "TRELLIS_SYNC_BILLING_PLANS (" + file + ")");
}

module.exports = { parsePlans, loadPlans, LIMIT_KEYS, MEMBER_KEYS, FREE, INTERVALS };
