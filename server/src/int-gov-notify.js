"use strict";
/**
 * GOV.UK Notify for reminders and the daily digest (docs/integrations/government-uk.md). Off unless
 * TRELLIS_SYNC_NOTIFY_API_KEY (or _API_KEY_FILE) is set.
 *
 *   - E-mail: with Notify configured, the e-mail reminders, digest and follow-up mails of src/integrations.js go through
 *     Notify (POST /v2/notifications/email) instead of SMTP, with the operator's template (personalisation `subject` and
 *     `body`; a separate digest template when TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID is set).
 *   - Text messages (SMS): each library can add a mobile number and turn on SMS reminders and an SMS digest
 *     (/v1/integrations/govuk-notify; POST /v2/notifications/sms with personalisation `body`).
 * Auth (Notify's public API documentation): the API key is "<key name>-<service id>-<secret key>" (both UUIDs); every
 * request carries a fresh HS256 JWT {iss: service id, iat} signed with the secret key, as "Authorization: Bearer <jwt>".
 * The key is read from the environment or a file and never returned or logged. Requests go through the SSRF-safe fetcher
 * (TRELLIS_SYNC_NOTIFY_BASE_URL overrides the API address for a local fake; its host must be public or in
 * TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS), 15 s timeout, 64 KB answers. Phone numbers are kept in DATA_DIR/<ns>/govnotify.json.
 *
 * createGovNotify({store, service, config, clock, logger, fetchImpl, lookup}) → {enabled, emailOn(), sendEmail(to, subject,
 * text, kind), sendSms(to, text), route(req, res, {seg, M, ns, readJson, send}), tick(now), attach(integrations)}.
 * Tests: test/qd-notify.test.js (a local fake of the Notify API).
 */
const crypto = require("node:crypto");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { atomicWrite, sha256 } = require("./store");
const { createSafeFetch, isBlocked } = require("./safe-fetch");
const { safeJsonParse } = require("./security");
const { HttpError } = require("./trellis");

const KEY_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const TEMPLATE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{6,22}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = n => String(n).padStart(2, "0");
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localIso = d => `${localDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const openTask = t => t && !t.deletedAt && !t.cancelled && !["done", "archived", "reference"].includes(t.status);
const DEFAULT = () => ({ phone: "", reminders: false, digest: false, digestTime: "08:00", lastDigest: null, sent: {}, lastError: null });

/** "<name>-<service id>-<secret>" → {serviceId, secret} (null when it does not look like a Notify key). */
function parseKey(key) {
  const m = KEY_RE.exec(String(key || "").trim());
  return m ? { serviceId: m[1], secret: m[2] } : null;
}
/** The per-request JWT Notify expects (HS256, {iss, iat}). */
function notifyJwt(k, nowS) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = enc({ typ: "JWT", alg: "HS256" }), body = enc({ iss: k.serviceId, iat: nowS });
  return `${head}.${body}.${crypto.createHmac("sha256", k.secret).update(head + "." + body).digest("base64url")}`;
}
/** A phone number as Notify takes it (digits and a leading +), or null. */
function cleanPhone(v) {
  const s = String(v || "").trim();
  if (!PHONE_RE.test(s)) return null;
  const digits = s.replace(/[^0-9+]/g, "");
  return digits.length >= 7 && digits.length <= 16 ? digits : null;
}

function createGovNotify({ store, service, config, clock = () => new Date(), logger = null, fetchImpl = null, lookup = null }) {
  const key = parseKey(config.notifyApiKey);
  if (config.notifyApiKey && !key) throw new Error("TRELLIS_SYNC_NOTIFY_API_KEY does not look like a GOV.UK Notify API key (<name>-<service id>-<secret key>)");
  for (const [n, v] of Object.entries({ EMAIL: config.notifyEmailTemplate, SMS: config.notifySmsTemplate, DIGEST_EMAIL: config.notifyDigestEmailTemplate, DIGEST_SMS: config.notifyDigestSmsTemplate }))
    if (v && !TEMPLATE_RE.test(v)) throw new Error(`TRELLIS_SYNC_NOTIFY_${n}_TEMPLATE_ID must be a template id (a UUID from Notify's Templates page)`);
  const enabled = !!key;
  const baseUrl = String(config.notifyBaseUrl || "https://api.notifications.service.gov.uk").replace(/\/+$/, "");
  const safe = createSafeFetch({ allowHosts: config.notifyAllowHosts || [], allowEnv: "TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS", redirect: "error", timeoutMs: 15000, maxBytes: 64 * 1024, agent: "TrellisSync-Notify", lookup: lookup || undefined });
  const doFetch = fetchImpl || safe.fetch;
  const emailOn = () => enabled && !!config.notifyEmailTemplate;
  const smsOn = () => enabled && !!config.notifySmsTemplate;

  /** POST one notification → {id}. Errors: HttpError 424 (failed dependency) with Notify's error text (never the key). */
  async function post(kind, payload) {
    if (!enabled) throw new HttpError(501, "GOV.UK Notify isn't configured on this server (TRELLIS_SYNC_NOTIFY_API_KEY)");
    let r;
    try {
      r = await doFetch(`${baseUrl}/v2/notifications/${kind}`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + notifyJwt(key, Math.floor(Date.now() / 1000)) }, body: JSON.stringify(payload) });
    } catch (e) {
      if (logger) logger.warn("GOV.UK Notify could not be reached", { reason: isBlocked(e) ? "private address" : "network" });
      throw new HttpError(424, "GOV.UK Notify could not be reached");
    }
    let j = null; try { j = safeJsonParse(await r.text()); } catch (e) { j = null; }
    if (r.status !== 201) {
      const errs = j && Array.isArray(j.errors) ? j.errors.map(x => x && `${x.error}: ${x.message}`).filter(Boolean).join("; ").slice(0, 300) : "";
      throw new HttpError(424, `GOV.UK Notify refused the ${kind === "sms" ? "text message" : "e-mail"} (HTTP ${r.status}${errs ? ": " + errs : ""})`);
    }
    return { id: j && typeof j.id === "string" ? j.id : null };
  }
  const ref = () => "trellis-" + crypto.randomBytes(8).toString("hex");
  /** An e-mail through Notify. kind "digest" uses the digest template when one is configured. */
  function sendEmail(to, subject, text, kind = "") {
    const template = kind === "digest" && config.notifyDigestEmailTemplate ? config.notifyDigestEmailTemplate : config.notifyEmailTemplate;
    if (!template) throw new HttpError(501, "set TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID to send e-mail through GOV.UK Notify");
    return post("email", { email_address: to, template_id: template, personalisation: { subject: String(subject).slice(0, 200), body: String(text).slice(0, 20000) }, reference: ref() });
  }
  function sendSms(to, text, kind = "") {
    const template = kind === "digest" && config.notifyDigestSmsTemplate ? config.notifyDigestSmsTemplate : config.notifySmsTemplate;
    if (!template) throw new HttpError(501, "set TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID to send text messages through GOV.UK Notify");
    return post("sms", { phone_number: to, template_id: template, personalisation: { body: String(text).slice(0, 900) }, reference: ref() });
  }

  /* ---------- per-library SMS settings ---------- */
  const file = ns => path.join(store.nsDir(ns), "govnotify.json");
  async function load(ns) {
    try { return Object.assign(DEFAULT(), safeJsonParse(await fsp.readFile(file(ns), "utf8"))); }
    catch (e) { if (e.code !== "ENOENT") throw e; return DEFAULT(); }
  }
  const update = (ns, fn) => store.withLock("govnotify:" + ns, async () => { const c = await load(ns); const r = await fn(c); await atomicWrite(file(ns), JSON.stringify(c)); return r === undefined ? c : r; });
  const view = c => ({ configured: enabled, email: emailOn(), sms: smsOn(), phone: c.phone || "", reminders: !!c.reminders, digest: !!c.digest, digestTime: c.digestTime, lastDigest: c.lastDigest || null, lastError: c.lastError || null });
  function applyPatch(c, b) {
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "send a JSON object");
    if ("phone" in b) { if (b.phone === "" || b.phone === null) c.phone = ""; else { const p = cleanPhone(b.phone); if (!p) throw new HttpError(400, "phone must be a mobile number, e.g. +447700900123"); c.phone = p; } }
    if ("reminders" in b) c.reminders = !!b.reminders;
    if ("digest" in b) c.digest = !!b.digest;
    if ("digestTime" in b) { if (!TIME_RE.test(String(b.digestTime))) throw new HttpError(400, "digestTime must be HH:MM"); c.digestTime = b.digestTime; }
    if ((c.reminders || c.digest) && !c.phone) throw new HttpError(400, "add a phone number before turning on text messages");
    if (!c.phone) { c.reminders = false; c.digest = false; }
    return c;
  }
  /** /v1/integrations/govuk-notify (the library's own token): GET, PATCH, POST test. */
  async function route(req, res, { seg, M, ns, readJson, send }) {
    if (seg.length === 2 && M === "GET") return send(res, 200, view(await load(ns)));
    if (seg.length === 2 && (M === "PATCH" || M === "PUT")) { const b = await readJson(req, config.maxJsonBody); if (!smsOn() && (b.reminders || b.digest)) throw new HttpError(501, "text messages need TRELLIS_SYNC_NOTIFY_API_KEY and TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID on the server"); return send(res, 200, view(await update(ns, c => applyPatch(c, b)))); }
    if (seg.length === 3 && seg[2] === "test" && M === "POST") {
      const c = await load(ns); if (!c.phone) throw new HttpError(400, "add a phone number first");
      await sendSms(c.phone, "Text messages from your Trellis server work.");
      return send(res, 200, { ok: true });
    }
    throw new HttpError(404, "not found");
  }

  /* ---------- scheduler: SMS reminders and digest (e-mail goes through src/integrations.js) ---------- */
  async function smsFor(ns, c, now, I) {
    let n = 0;
    const { snapshot } = await service.getPlain(ns);
    if (c.reminders) {
      const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000));
      const due = [];
      for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of I.reminderTimes(t)) if (r.at <= nowS && r.at > floor && !c.sent[r.key]) due.push({ t, r });
      if (due.length) {
        due.sort((a, b) => a.r.at.localeCompare(b.r.at));
        const text = due.length === 1 ? `Reminder: ${due[0].t.title}` : `Trellis: ${due.length} reminders: ` + due.slice(0, 5).map(x => x.t.title).join("; ");
        await sendSms(c.phone, text);
        await update(ns, cc => { const cutoff = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.sent)) if (v < cutoff) delete cc.sent[k]; for (const { r } of due) cc.sent[r.key] = now.getTime(); cc.lastError = null; });
        n += due.length;
      }
    }
    if (c.digest && c.lastDigest !== localDay(now) && `${pad(now.getHours())}:${pad(now.getMinutes())}` >= c.digestTime) {
      const d = I.digestOf(snapshot, now);
      if (d.overdue.length + d.today.length) { await sendSms(c.phone, `Trellis: ${d.overdue.length} overdue, ${d.today.length} due today. ` + d.overdue.concat(d.today).slice(0, 5).map(t => t.title).join("; "), "digest"); n++; }
      await update(ns, cc => { cc.lastDigest = localDay(now); cc.lastError = null; });
    }
    return n;
  }
  async function tick(now = clock()) {
    if (!smsOn()) return 0;
    const I = require("./integrations");
    let n = 0;
    for (const ns of (config.tokenHashes || config.tokens.map(sha256))) {
      let c; try { c = await load(ns); } catch (e) { continue; }
      if (!c.phone || (!c.reminders && !c.digest)) continue;
      try { n += await smsFor(ns, c, now, I); }
      catch (e) {
        if (e && e.status === 409) continue; // an end-to-end encrypted library: nothing to read
        await update(ns, cc => { cc.lastError = String(e && e.message || e).slice(0, 300); }).catch(() => {});
        if (logger) logger.warn("GOV.UK Notify text messages failed", { err: String(e && e.message || e).slice(0, 300) });
      }
    }
    return n;
  }
  /** Run the SMS pass with the integrations scheduler (one job; the e-mail pass uses this module as its mailer). */
  function attach(integrations) {
    const t0 = integrations.tick;
    integrations.tick = async now => { const out = await t0(now); if (out && !out.skipped) out.sms = await tick(now || clock()).catch(() => 0); return out; };
    return integrations;
  }
  return { enabled, emailOn, smsOn, sendEmail, sendSms, route, tick, attach, load, update };
}

module.exports = { createGovNotify, parseKey, notifyJwt, cleanPhone };
