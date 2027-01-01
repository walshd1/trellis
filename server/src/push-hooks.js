"use strict";
/**
 * Push, automation hooks and plug-in downloads on the sync server (from the wave 10 integrations, builder D; the state
 * files keep their w10i names):
 *   - Web Push reminders (Todoist #35, Mindwtr 170): VAPID keys, per-device push subscriptions, reminders pushed by the
 *     scheduler (src/webpush.js), and secret per-reminder action URLs for the service worker's Complete / Snooze buttons.
 *   - Automation hooks (Todoist #101): outgoing webhooks on task events (created / completed / updated / deleted),
 *     HMAC-SHA-256 signed, retried with back-off; incoming webhook URLs that create tasks (Zapier, IFTTT, Make generic
 *     webhook steps); a Slack incoming-webhook daily digest, reminders posted to Slack at their time, one task sent to Slack
 *     (POST /v1/hooks/slack/send), and capture from Slack: a slash command or a message action posts to a secret address
 *     (POST /slack/in/<secret>) whose requests must carry a valid Slack signature (v0 HMAC-SHA256 with the app's signing
 *     secret, kept here and never returned; 5-minute replay window).
 *   - Plug-in download for the app (SP-D15): POST /v1/plugins/fetch fetches a plug-in ZIP / manifest / catalogue index
 *     with the SSRF-safe fetcher (src/fetch-ics.js), for pages that can't reach other hosts.
 * State: DATA_DIR/<ns>/w10i.json; DATA_DIR/_vapid.json (VAPID key pair); DATA_DIR/_w10i.key (action-URL signing key).
 *   - Before-write hook (Taskwarrior on-add / on-modify, wave B item 7): one optional URL per account, off by default.
 *     Every server-side write (REST, MCP, CalDAV, capture, e-mail in) and API-token sync writes (PUT /v1/data, POST
 *     /v1/delta; not the app's own full-token sync: README) POST, 50 changes per call (over 500 in one request: 413; the
 *     server's own task-source syncs split themselves into writes of at most 400), {event: "beforeWrite", changes: [{event:
 *     "beforeAdd" | "beforeModify" | "beforeDelete", task, old}]} (HMAC-signed like the webhooks) before the write is stored. The
 *     answer {reject: "why"} refuses the write (HTTP 409 to the caller; a present but falsy reject and a body that is not a
 *     JSON object refuse too: R12); {tasks: [{id, …fields}]} changes those tasks (the same fields REST may set); {} or an
 *     empty 2xx answer lets the write go on unchanged. One HTTP request (an MCP JSON-RPC batch included) changes at most
 *     500 tasks. Round 3 (bugs 5, 6): the batches of one
 *     write go out together under one deadline (3 s for the whole write); a batch with no 2xx answer by then (a timeout,
 *     an error status, a refused address) refuses the whole write (HTTP 503, nothing stored): nothing passes unchecked,
 *     and the account's write lock is never held longer than the deadline. The address passes the same SSRF guard as
 *     webhooks (checkTarget, SSRF-safe fetch on every call).
 * Routes (full tokens only): /v1/push…, /v1/hooks…, /v1/hooks/before, /v1/plugins/fetch. Creating a webhook (outgoing or
 * incoming) first passes the hosted-service abuse check when src/app.js set one (setAbuseGate; TRELLIS_SYNC_ABUSE=1).
 * Public: POST /push/action/<token>, POST /hooks/in/<secret>, POST /slack/in/<secret>.
 * Loaded by: src/compose.js (createPushHooks). Tests: server/test/d-integrations.test.js, push-reminders-e2e.test.js,
 * redteam-r11.test.js, redteam-r12.test.js, inert-capture.test.js, abuse-publish.test.js, bus-wiring.test.js, router-rows.test.js
 * (the rows of pushHookRoutes).
 */
const fs = require("node:fs");
const { safeJsonParse, requestContext } = require("./security"); // safe JSON (app/lib/sync-merge.js safeJSON); the request context (the subscribing device)
const path = require("node:path");
const LC = require("./lib-cache"); // the store's working copies (SRV-DATA-01)
const crypto = require("node:crypto");
const { writeState } = require("./durable-file"); // temporary file 0600, fsynced, renamed over it (SRV-05)
const { sha256 } = require("./store");
const { sealerFor, SEALED_FILES } = require("./sealed-secrets"); // credentials sealed at rest
const { createNsState } = require("./ns-state"); // the library's state file (src/ns-state.js; EXT-04)
const { readBody, send, HttpError, dropTrailingSlash } = require("./http-util");
const { isBlocked } = require("./safe-fetch");
const { hookBeforeFetch, hookFetch } = require("./fetch-profiles");
const { createNsJob } = require("./ns-jobs");
const WP = require("./webpush");
const T = require("./trellis");
const { digestOf, reminderTimes, openTask } = require("./integrations");
const { cleanPrefs, pushReminderTimes } = require("./push-reminders");
const { inertImages } = require("./email-in");
const { CTRL_TEXT } = require("./inbound");
const { createRouteTable } = require("./route-table");

const { pad, ymd: localDay, stamp: localIso } = T.Engine; // local wall-clock "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM", as the app writes them
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PUSH_KEY_MAX = 200; // characters of a subscription key: p256dh is 65 bytes and auth 16, so 88 at most in base64
const EVENTS = ["task.created", "task.completed", "task.updated", "task.deleted"];
const RETRY_MIN = [1, 5, 30, 120, 720]; // minutes after attempt 1, 2, … (6 attempts in all)
const { isDone } = T;
const DEFAULT = () => ({ push: { subs: [], sent: {} }, hooks: { out: [], queue: [], index: null, log: [], before: null }, slack: { url: "", digest: false, time: "08:00", lastDigest: null, lastError: null, reminders: false, sent: {}, signingSecret: "" } });
const BEFORE_DEADLINE_MS = 3000; // round 3: every batch of one write must be answered within this, or the write is refused (503)
const BEFORE_BATCH = 50, BEFORE_MAX = 500; // changes per hook call; changes per client request (more: refused, 413; server producers split, src/integrations.js)

/** The rows of /v1/push, /v1/hooks and /v1/plugins/fetch. Members and API tokens never get here (src/space-authz.js POLICY,
 *  src/auth.js checkScope). h: the handlers of createPushHooks. */
const pushHookRoutes = h => [
  { on: "GET push", run: h.showPush },
  { on: "POST push/subscriptions", run: h.subscribe },
  { on: "DELETE push/subscriptions", run: h.unsubscribeEndpoint },
  { on: "DELETE push/subscriptions/:id", run: h.unsubscribeId },
  { on: "POST push/test", run: h.testPush },
  { on: "GET hooks", run: h.showHooks },
  { on: "PATCH|PUT hooks", run: h.changeHooks },
  { on: "POST hooks/test", run: h.testOutgoing },
  { on: "GET hooks/before", run: h.showBefore },
  { on: "PUT|PATCH hooks/before", run: h.setBefore },
  { on: "DELETE hooks/before", run: h.removeBefore },
  { on: "POST hooks/incoming", run: h.newIncoming },
  { on: "DELETE hooks/incoming/:id", run: h.revokeIncoming },
  { on: "POST hooks/slack/test", run: h.sendDigest },
  { on: "POST hooks/slack/send", run: h.sendToSlack },
  { on: "GET hooks/slack/capture", run: h.showSlackCapture },
  { on: "POST hooks/slack/capture", run: h.newSlackCapture },
  { on: "DELETE hooks/slack/capture", run: h.revokeSlackCapture },
  { on: "POST hooks/flush", run: h.flushNow },
  { on: "POST plugins/fetch", run: h.downloadPlugin },
];

function createPushHooks({ store, service, config, clock = () => new Date(), logger = null, fetchImpl = null, icsFetcher = null, lookup = null, bus = null }) {
  const nsSet = () => new Set(config.tokenHashes || config.tokens.map(sha256));
  // outgoing webhook queue counters for the metrics (src/node-metrics.js: trellis_webhook_deliveries_total{outcome},
  // trellis_webhook_queue_depth): ok, retry (failed, will try again), gave_up (dropped after the last retry or because its
  // webhook is gone: the dead letters), overflow (dropped unsent because a library's queue passed 1000). queued is the
  // depth summed over every library as the last scheduler run (tick) found it, before that run's deliveries; null before
  // the first run.
  const hookStats = { ok: 0, retry: 0, gave_up: 0, overflow: 0, queued: null };
  // Every webhook, Slack and Web Push request goes through the SSRF-safe fetcher (src/safe-fetch.js): the address is
  // resolved and checked on every delivery, the connection is pinned to the checked address, and redirects are never
  // followed. TRELLIS_SYNC_HOOK_ALLOW_HOSTS lists receivers an operator allows on a private network (or over plain http).
  // fetchImpl is a test seam only (the app passes none).
  const safe = hookFetch(config, lookup);
  const safeBefore = hookBeforeFetch(config, lookup, BEFORE_DEADLINE_MS);
  const beforeFetch = fetchImpl || safeBefore.fetch;
  fetchImpl = fetchImpl || safe.fetch;
  /** The one error a caller sees for a delivery that didn't get an HTTP answer: a refused (private) address, a host name
   *  that doesn't resolve, a refused connection and a timeout all look the same, so nothing about internal services leaks. */
  const UNREACHABLE = "the address could not be reached";
  const failure = e => { if (logger && isBlocked(e)) logger.warn("outgoing request refused", { reason: "private address" }); return { ok: false, status: 0, error: UNREACHABLE }; };
  const sealer = sealerFor(config.dataDir || store.dataDir), SEALED = SEALED_FILES["w10i.json"]; // signing secrets sealed at rest (src/sealed-secrets.js)
  const shape = c => { c.push = Object.assign(DEFAULT().push, c.push); c.hooks = Object.assign(DEFAULT().hooks, c.hooks); c.slack = Object.assign(DEFAULT().slack, c.slack); return c; };
  const { load, update } = createNsState({ store, name: "w10i.json", lock: SEALED.lock, defaults: DEFAULT, shape, sealed: SEALED.paths, sealer });

  /* ---------- keys ---------- */
  let vapid = null, actKey = null;
  function keys() {
    if (vapid) return vapid;
    const subject = config.vapidSubject || (config.publicUrl ? `mailto:trellis@${new URL(config.publicUrl).hostname}` : "mailto:admin@localhost");
    if (config.vapidPublicKey && config.vapidPrivateKey) return (vapid = { publicKey: config.vapidPublicKey, privateKey: config.vapidPrivateKey, subject });
    const f = path.join(config.dataDir, "_vapid.json");
    let k = null; try { k = JSON.parse(fs.readFileSync(f, "utf8")); } catch { k = null; }
    if (!k || !k.publicKey || !k.privateKey) { k = Object.assign(WP.generateVapidKeys(), { createdAt: clock().toISOString() }); writeState(f, JSON.stringify(k)); require("./ha-feed").noteWrite(f); }
    return (vapid = { publicKey: k.publicKey, privateKey: k.privateKey, subject });
  }
  function signKey() {
    if (actKey) return actKey;
    const f = path.join(config.dataDir, "_w10i.key");
    try { actKey = Buffer.from(fs.readFileSync(f, "utf8").trim(), "base64url"); } catch { actKey = null; }
    if (!actKey || actKey.length < 32) { actKey = crypto.randomBytes(32); writeState(f, actKey.toString("base64url")); require("./ha-feed").noteWrite(f); }
    return actKey;
  }
  const mac = s => crypto.createHmac("sha256", signKey()).update(s).digest().subarray(0, 18).toString("base64url");
  /** Secret action URL token for one task (7 days). */
  function actionToken(ns, taskId, now) {
    const body = Buffer.from(JSON.stringify([ns, taskId, now + 7 * 864e5])).toString("base64url");
    return `${body}.${mac(body)}`;
  }
  function readActionToken(tok) {
    const [body, sig] = String(tok || "").split(".");
    if (!body || !sig) return null;
    const want = Buffer.from(mac(body)); const got = Buffer.from(sig);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    let v; try { v = safeJsonParse(Buffer.from(body, "base64url").toString("utf8"), { maxDepth: 2 }); } catch { return null; }
    if (!Array.isArray(v) || v.length !== 3 || v[2] < clock().getTime() || !nsSet().has(v[0])) return null;
    return { ns: v[0], taskId: String(v[1]) };
  }

  /* ---------- outbound address checks ---------- */
  /** Validate a webhook / Slack / push / before-write hook address when it is saved → normalized URL (src/safe-fetch.js
   *  checkSaved: the syntax, and a private address literal or local name refused, nothing looked up). A host name is
   *  resolved, checked and pinned on every delivery, and one that resolves into a private range fails like one that does
   *  not resolve (UNREACHABLE). */
  async function checkTarget(raw, { httpsOnly = false, what = "webhook" } = {}) {
    let u; try { u = safe.checkSaved(raw, { httpsOnly, what: `${what} address` }); }
    catch (e) { throw new HttpError(400, e.message); } // the guard's own words (a private address names TRELLIS_SYNC_HOOK_ALLOW_HOSTS)
    return u.href;
  }

  /* ---------- Web Push ---------- */
  function pushView(c) {
    return { available: !!fetchImpl, publicKey: keys().publicKey, subscriptions: c.push.subs.map(s => ({ id: s.id, label: s.label || null, endpointHost: (() => { try { return new URL(s.endpoint).host; } catch { return ""; } })(), createdAt: s.createdAt, lastOk: s.lastOk || null, lastError: s.lastError || null })) };
  }
  async function cleanSub(body, base) {
    const s = body && (body.subscription || body);
    if (!s || typeof s.endpoint !== "string" || !s.keys || typeof s.keys.p256dh !== "string" || typeof s.keys.auth !== "string") throw new HttpError(400, "send the browser's PushSubscription as {subscription: {endpoint, keys: {p256dh, auth}}}");
    const endpoint = await checkTarget(s.endpoint, { httpsOnly: true, what: "push service" });
    if (s.keys.p256dh.length > PUSH_KEY_MAX || s.keys.auth.length > PUSH_KEY_MAX || WP.unb64u(s.keys.p256dh).length !== 65 || WP.unb64u(s.keys.auth).length < 16) throw new HttpError(400, "the subscription keys aren't valid");
    const L = body.labels && typeof body.labels === "object" ? body.labels : {};
    const labels = {}; ["complete", "snooze", "due", "starts", "planned", "reminder", "dueToday", "startsToday", "private"].forEach(k => { if (typeof L[k] === "string" && L[k].trim()) labels[k] = L[k].trim().slice(0, k === "private" ? 80 : 40); });
    return { endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, label: body.label ? String(body.label).slice(0, 80) : null, labels, prefs: cleanPrefs(body.prefs), base: dropTrailingSlash(String(base || config.publicUrl || "")) };
  }
  async function pushTo(ns, subs, payload, now) {
    const res = { sent: 0, failed: 0, removed: 0 };
    const out = [];
    for (const s of subs) {
      let r; try { r = await pushVia(s, payload, now.getTime(), ns); }
      catch (e) { r = Object.assign(failure(e), { gone: false }); }
      out.push({ id: s.id, r });
      if (r.ok) res.sent++; else if (r.gone) res.removed++; else res.failed++;
    }
    await update(ns, c => {
      c.push.subs = c.push.subs.filter(s => { const o = out.find(x => x.id === s.id); return !(o && o.r.gone); });
      for (const { id, r } of out) { const s = c.push.subs.find(x => x.id === id); if (s) { if (r.ok) { s.lastOk = now.getTime(); s.lastError = null; } else s.lastError = r.error || `HTTP ${r.status}`; } }
    });
    return res;
  }
  /** A device-activity notice (src/devices.js: a device added, re-added or removed) to every push subscription of ns
   * except those a removed device made (dev = except, which are dropped). A subscription that asked for private previews
   * (an app lock) gets generic words, without device names. → {sent, failed, removed} or null without push. */
  async function pushNotice(ns, notice, { except = null } = {}) {
    if (!fetchImpl) return null;
    if (except) await update(ns, cc => { cc.push.subs = cc.push.subs.filter(s => s.dev !== except); });
    const c = await load(ns); if (!c.push.subs.length) return null;
    const groups = new Map();
    for (const s of c.push.subs) { const priv = !!(s.prefs && s.prefs.private); const k = priv ? "p" : "o"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    const out = { sent: 0, failed: 0, removed: 0 };
    for (const [k, subs] of groups) {
      const payload = k === "p" ? { title: "Trellis", body: "Access to your library changed. Open Trellis to see it.", private: true, tag: "trellis-devices" } : { title: "Trellis", body: String(notice.text || "").slice(0, 200), tag: "trellis-devices" };
      const r = await pushTo(ns, subs, payload, clock()); out.sent += r.sent; out.failed += r.failed; out.removed += r.removed;
    }
    return out;
  }
  /** One push to one subscription with the server's VAPID keys, nothing stored (src/space-collab.js: pushes to space
      members, whose subscriptions live with the space): {ok, status, gone?, error?}. */
  async function sendRaw(s, payload) {
    if (!fetchImpl) return { ok: false, status: 0, error: "push unavailable" };
    try { await checkTarget(s.endpoint, { httpsOnly: true, what: "push service" }); return await pushVia(s, payload, clock().getTime(), null); }
    catch (e) { return Object.assign(failure(e), { gone: false }); }
  }
  /* The message bus (src/bus/index.js): each Web Push request is a trellis.job.push job, encrypted and VAPID-signed here
     (so whichever node sends it uses this server's keys), sent by the job's handler. With TRELLIS_BUS=memory (the default)
     the handler runs right here and its answer {status, ok, gone} comes back as before; with a broker the job is queued
     ({queued: true}, counted as sent) and the consuming node retries it. Without a bus (tests building this module alone):
     sent directly. */
  const pushFetch = (url, init) => fetchImpl(url, Object.assign({}, init, { redirect: "manual", httpsOnly: true }));
  async function pushVia(s, payload, nowMs, ns) {
    const o = { vapid: keys(), now: nowMs, ttl: 6 * 3600, topic: payload.tag ? sha256(String(payload.tag)).slice(0, 32) : null };
    if (!bus) return WP.sendPush(s, payload, Object.assign({ fetchImpl: pushFetch }, o));
    const req = await WP.preparePush(s, payload, o);
    const r = await bus.job("trellis.job.push", Object.assign({ endpoint: req.endpoint, headers: req.headers, body: WP.b64u(req.body) }, ns ? { ns } : {}));
    return r && r.queued ? { ok: true, status: 202, gone: false, queued: true } : r;
  }
  /** The trellis.job.push handler: one prepared push request → {status, ok, gone}. */
  async function sendPrepared(p) {
    const r = await pushFetch(p.endpoint, { method: "POST", headers: p.headers, body: WP.unb64u(p.body) });
    try { await r.arrayBuffer(); } catch { /* ignore */ }
    return { status: r.status, ok: r.status >= 200 && r.status < 300, gone: r.status === 404 || r.status === 410 };
  }
  /** Reminders that came due in the last two hours and weren't pushed yet, computed per device from its reminder
      preferences (explicit reminders, "Due now"/"Starts now", date-only reminders; server/src/push-reminders.js).
      One notification per task per tick, carrying the latest due moment; all due keys are marked sent. */
  async function pushReminders(ns, c, now) {
    if (!c.push.subs.length || !fetchImpl) return 0;
    let snapshot; try { ({ snapshot } = await service.getPlain(ns)); } catch (e) { if (e && e.status === 409) return 0; throw e; }
    const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000)), today = localDay(now);
    const byTask = new Map(); // task id -> {t, at, keys, per: sub id -> latest reminder due on that device}
    for (const t of Object.values(snapshot.tasks || {})) {
      if (!openTask(t)) continue;
      for (const s of c.push.subs) for (const r of pushReminderTimes(t, s.prefs, today)) {
        if (!(r.at <= nowS && r.at > floor) || c.push.sent[r.key]) continue;
        let e = byTask.get(t.id); if (!e) byTask.set(t.id, e = { t, at: r.at, keys: new Set(), per: new Map() });
        e.keys.add(r.key); if (r.at > e.at) e.at = r.at;
        const cur = e.per.get(s.id); if (!cur || r.at >= cur.at) e.per.set(s.id, r);
      }
    }
    const due = [...byTask.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 20);
    let n = 0;
    for (const { t, per } of due) {
      const groups = new Map(); // one payload per (base, labels, reminder) so each device gets its own words and callback address
      for (const s of c.push.subs) { const r = per.get(s.id); if (!r) continue; const k = s.base + "|" + JSON.stringify(s.labels || {}) + "|" + !!(s.prefs && s.prefs.private) + "|" + r.key; if (!groups.has(k)) groups.set(k, { r, subs: [] }); groups.get(k).subs.push(s); }
      for (const { r, subs } of groups.values()) {
        const s0 = subs[0]; const L = s0.labels || {};
        const word = r.label === "Due" ? L.due || "Due" : r.label === "Starts" ? L.starts || "Starts" : r.label === "Planned" ? L.planned || "Planned" : r.label === "Due today" ? L.dueToday || "Due today" : r.label === "Starts today" ? L.startsToday || "Starts today" : L.reminder || "Reminder";
        /* a device with an app lock asked for private previews: generic words, no task text; the actions stay (owner decision) */
        const priv = !!(s0.prefs && s0.prefs.private);
        const payload = { title: priv ? "Trellis" : String(t.title || "Task").slice(0, 200), body: priv ? L.private || "You have a reminder." : `${word}${r.dateOnly ? "" : " " + r.at.slice(11, 16)}${t.notes ? " · " + String(t.notes).split("\n")[0].slice(0, 120) : ""}`, tag: `trellis-${t.id}`, taskId: t.id, at: r.at,
          actionUrl: s0.base ? `${s0.base}/push/action/${actionToken(ns, t.id, now.getTime())}` : null, labels: { complete: L.complete || "Complete", snooze: L.snooze || "Snooze 10 min" }, snoozeMin: 10 };
        if (priv) payload.private = true;
        await pushTo(ns, subs, payload, now);
      }
      n++;
    }
    if (due.length) await update(ns, cc => { const cut = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.push.sent)) if (v < cut) delete cc.push.sent[k]; for (const { keys } of due) for (const k of keys) cc.push.sent[k] = now.getTime(); });
    return n;
  }
  /** Service-worker callback: complete the task, or snooze it (an extra absolute reminder m minutes from now). */
  async function pushAction(tok, action, minutes) {
    const a = readActionToken(tok);
    if (!a) throw new HttpError(404, "this reminder link has expired");
    if (action === "complete") { const r = await service.mutate(a.ns, (s, n) => T.completeTask(s, a.taskId, n)); return { ok: true, action, id: a.taskId, status: r.task.status }; }
    if (action === "snooze") {
      const m = Math.min(Math.max(parseInt(minutes, 10) || 10, 1), 7 * 1440);
      const at = await service.mutate(a.ns, (s, n) => {
        const t = T.getTask(s, a.taskId); const iso = localIso(new Date(n.getTime() + m * 60000)); const nowS = localIso(n);
        t.reminders = (t.reminders || []).filter(r => !(r && r.snooze && r.at < nowS)).concat([{ id: T.newId(), type: "abs", at: iso, snooze: true }]);
        t.updatedAt = n.getTime(); return iso;
      });
      return { ok: true, action, id: a.taskId, at };
    }
    throw new HttpError(400, "action must be complete or snooze");
  }

  /* ---------- outgoing webhooks ---------- */
  const brief = (t, s) => ({ id: t.id, title: t.title, notes: t.notes || "", status: t.status, priority: t.priority || 0, due: t.due || null, planned: t.planned || null, start: t.start || null,
    projectId: t.projectId || null, project: t.projectId && s.projects && s.projects[t.projectId] ? s.projects[t.projectId].name : null, tags: t.tags || [], contexts: t.contexts || [], completedAt: t.completedAt || null, updatedAt: t.updatedAt || null, createdAt: t.createdAt || null });
  /* A task of the store's working copy that the write did not touch (src/lib-cache.js) is the stored copy the previous index
     was made from: its entry carries over without parsing it. */
  const kept = (s, prev, id) => !!prev && Object.hasOwn(prev, id) && LC.untouched(s.tasks, id, true);
  const indexOf = (s, prev = null) => { const ix = {}; const T = s.tasks || {}; for (const id of Object.keys(T)) { if (kept(s, prev, id)) { ix[id] = prev[id]; continue; } const t = T[id]; if (t && t.id) ix[t.id] = [t.updatedAt || 0, isDone(t) ? 1 : 0, t.deletedAt ? 1 : 0]; } return ix; };
  /** Task events between the stored index and a snapshot. */
  function diffEvents(ix, s) {
    const ev = []; const T = s.tasks || {};
    for (const id of Object.keys(T)) {
      if (kept(s, ix, id)) continue;
      const t = T[id];
      if (!t || !t.id) continue; const p = ix[t.id];
      if (!p) { if (!t.deletedAt) ev.push({ event: "task.created", t }); continue; }
      if (t.deletedAt && !p[2]) { ev.push({ event: "task.deleted", t }); continue; }
      if (t.deletedAt) continue;
      if (isDone(t) && !p[1]) ev.push({ event: "task.completed", t });
      else if ((t.updatedAt || 0) !== p[0]) ev.push({ event: "task.updated", t });
    }
    return ev;
  }
  const sign = (secret, ts, body) => "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  /** One webhook delivery, signed now (the trellis.job.webhook handler; each attempt gets a fresh timestamp). */
  async function deliverNow(p, now) {
    const ts = Math.floor(now.getTime() / 1000);
    const headers = { "Content-Type": "application/json", "User-Agent": "TrellisSync-Webhooks/1", "X-Trellis-Event": p.event, "X-Trellis-Delivery": p.deliveryId, "X-Trellis-Timestamp": String(ts), "X-Trellis-Signature": sign(p.secret, ts, p.body) };
    try {
      const r = await fetchImpl(p.url, { method: "POST", headers, body: p.body, redirect: "manual", signal: AbortSignal.timeout(10000) });
      try { await r.arrayBuffer(); } catch { /* only drained */ }
      return { ok: r.status >= 200 && r.status < 300, status: r.status };
    } catch (e) { return failure(e); }
  }
  /* Through the message bus (see pushVia): memory runs deliverNow here and returns its answer, so the queue below keeps
     retrying on its schedule exactly as before; a broker queues it ({queued: true}: delivered as far as this queue is
     concerned) and the bus's retries and dead-letter topic take over. A test delivery (direct) always goes out from here:
     its answer is shown to the person who pressed the button. */
  async function deliver(hook, item, now, { direct = false } = {}) {
    const p = { url: hook.url, secret: hook.secret, event: item.event, deliveryId: item.id, body: item.body };
    if (!bus || direct) return deliverNow(p, now);
    try {
      const r = await bus.job("trellis.job.webhook", Object.assign(p, hook.id ? { hookId: String(hook.id) } : {}), { id: item.id, key: hook.id ? String(hook.id) : null });
      return r && r.queued ? { ok: true, status: 202, queued: true } : r;
    } catch (e) { if (logger) logger.warn("webhook job not queued", { err: String(e && (e.code || e.name)).slice(0, 60) }); return { ok: false, status: 0, error: "the delivery could not be queued" }; }
  }
  if (bus) {
    // a broker retries a job whose handler throws: failures worth retrying throw there; with memory the answer is returned
    const retryable = r => !r.ok && (!r.status || r.status === 408 || r.status === 429 || r.status >= 500);
    bus.subscribe("trellis.job.webhook", { group: "trellis-jobs", handler: async m => { const r = await deliverNow(m.payload, clock()); if (bus.brokered && retryable(r)) throw Object.assign(new Error("webhook delivery failed"), { status: r.status || 0 }); return r; } });
    bus.subscribe("trellis.job.push", { group: "trellis-jobs", handler: async m => {
      let r; try { r = await sendPrepared(m.payload); } catch (e) { r = Object.assign(failure(e), { gone: false }); }
      if (bus.brokered && retryable(r) && !r.gone) throw Object.assign(new Error("push delivery failed"), { status: r.status || 0 });
      if (bus.brokered && r.gone && logger) logger.info("push subscription gone (reported by the push service)", { status: r.status });
      return r;
    } });
  }
  /** Try every queued delivery that is due (first attempts right away, retries on schedule). */
  async function flush(ns, now = clock()) {
    if (!fetchImpl || (config.outPaused && await config.outPaused(ns))) return 0; // cut off by the owner (src/access-watch.js)
    const c = await load(ns);
    const due = c.hooks.queue.filter(q => q.nextAt <= now.getTime());
    if (!due.length) return 0;
    const results = [];
    for (const q of due) { const h = c.hooks.out.find(x => x.id === q.hookId && x.active !== false); results.push({ q, r: h ? await deliver(h, q, now) : { ok: false, status: 0, dropped: true } }); }
    await update(ns, cc => {
      for (const { q, r } of results) {
        const cur = cc.hooks.queue.find(x => x.id === q.id && x.hookId === q.hookId); if (!cur) continue;
        cur.attempt = (cur.attempt || 0) + 1;
        const h = cc.hooks.out.find(x => x.id === q.hookId);
        if (h) Object.assign(h, { lastAt: now.getTime(), lastStatus: r.status, lastError: r.ok ? null : r.error || `HTTP ${r.status}` });
        const gaveUp = !r.ok && (r.dropped || cur.attempt > RETRY_MIN.length);
        hookStats[r.ok ? "ok" : gaveUp ? "gave_up" : "retry"]++;
        // wave Q: a receiver whose deliveries keep giving up is turned off (TRELLIS_SYNC_HOOK_DISABLE_AFTER in a row; 0 = never)
        if (h && r.ok) h.failStreak = 0;
        else if (h && gaveUp && !r.dropped && (h.failStreak = (h.failStreak || 0) + 1) >= (config.hookDisableAfter == null ? 3 : config.hookDisableAfter) && config.hookDisableAfter !== 0) Object.assign(h, { active: false, disabledAt: now.getTime(), disabledReason: "repeated_failures" });
        if (r.ok || gaveUp) cc.hooks.queue = cc.hooks.queue.filter(x => x !== cur);
        else cur.nextAt = now.getTime() + RETRY_MIN[cur.attempt - 1] * 60000;
        cc.hooks.log = [{ id: q.id, hookId: q.hookId, event: q.event, at: now.getTime(), attempt: cur.attempt, status: r.status, ok: r.ok, gaveUp }].concat(cc.hooks.log).slice(0, 50);
      }
    });
    return results.length;
  }
  const enqueue = (c, ev, s, now) => {
    for (const h of c.hooks.out) {
      if (h.active === false) continue;
      for (const e of ev) {
        if (!(h.events || EVENTS).includes(e.event)) continue;
        const id = crypto.randomUUID();
        c.hooks.queue.push({ id, hookId: h.id, event: e.event, attempt: 0, nextAt: now.getTime(), body: JSON.stringify({ id, event: e.event, createdAt: now.toISOString(), task: brief(e.t, s) }) });
      }
    }
    if (c.hooks.queue.length > 1000) { hookStats.overflow += c.hooks.queue.length - 1000; c.hooks.queue = c.hooks.queue.slice(-1000); }
  };
  /** After every snapshot write: diff against the stored index and queue events for the namespace's webhooks. */
  async function onWrite(ns, snapshot) {
    if (!snapshot) return;
    const c0 = await load(ns);
    if (snapshot.format === "trellis-sync-enc") { // encrypted now: the events still waiting, which hold titles and notes, must not stay behind
      if (c0.hooks.index || c0.hooks.queue.length) await update(ns, c => { c.hooks.index = null; c.hooks.queue = []; });
      return;
    }
    if (!c0.hooks.index && !c0.hooks.out.some(h => h.active !== false)) return; // no webhooks: nothing to track
    let any = false;
    await update(ns, c => {
      if (!c.hooks.out.some(h => h.active !== false)) { c.hooks.index = null; return; }
      const now = clock();
      const ev = c.hooks.index ? diffEvents(c.hooks.index, snapshot).slice(0, 200) : [];
      c.hooks.index = indexOf(snapshot, c.hooks.index);
      if (ev.length) { enqueue(c, ev, snapshot, now); any = true; }
    });
    if (any) await flush(ns);
  }
  // Every write path (REST, MCP, CalDAV, snapshot sync, capture, e-mail-in, broker) goes through store.update.
  // (store extension point onUpdated: queued per namespace, never awaited by the write)
  const pending = new Map();
  store.onUpdated((ns, r) => {
    if (r && r.write !== false && r.snapshot && typeof ns === "string") {
      const prev = pending.get(ns) || Promise.resolve();
      const p = prev.then(() => onWrite(ns, r.snapshot)).catch(e => { if (logger) logger.warn("webhook queue failed", { err: String(e && e.message || e).slice(0, 200) }); });
      pending.set(ns, p); p.then(() => { if (pending.get(ns) === p) pending.delete(ns); });
    }
  });
  const idle = async () => { while (pending.size) await Promise.all([...pending.values()]); };

  function hooksView(c, incoming, extra = {}) {
    return Object.assign({ events: EVENTS, outgoing: c.hooks.out.map(h => ({ id: h.id, url: h.url, events: h.events || EVENTS, active: h.active !== false, label: h.label || null, lastAt: h.lastAt || null, lastStatus: h.lastStatus || null, lastError: h.lastError || null })),
      queued: c.hooks.queue.length, incoming, slack: { configured: !!c.slack.url, digest: !!c.slack.digest, time: c.slack.time, lastDigest: c.slack.lastDigest || null, lastError: c.slack.lastError || null, reminders: !!c.slack.reminders, capture: !!c.slack.signingSecret }, deliveries: c.hooks.log.slice(0, 20) }, extra);
  }
  let abuseGate = null; // async fn(ns), rejects with the refusal: set by src/app.js (setAbuseGate) when the abuse controls exist
  /** A webhook's signing secret: the one sent (16 characters or more), else the one it has, else (or when rotated) a new one. */
  function secretFor(h, prev) {
    const secret = typeof h.secret === "string" && h.secret.length >= 16 ? h.secret.slice(0, 200) : prev ? prev.secret : null;
    return !secret || h.rotateSecret ? "whsec_" + crypto.randomBytes(24).toString("base64url") : secret;
  }
  /** What a webhook keeps of its record (prev: null when it is new). One that is turned on again starts with no failures. */
  function historyOf(prev, active) {
    if (!prev) return { kept: {}, failStreak: 0, last: { lastAt: null, lastStatus: null, lastError: null } };
    return { kept: !active && prev.disabledAt ? { disabledAt: prev.disabledAt, disabledReason: prev.disabledReason } : {},
      failStreak: active && prev.active === false ? 0 : prev.failStreak || 0, last: { lastAt: prev.lastAt, lastStatus: prev.lastStatus, lastError: prev.lastError } };
  }
  /** One entry of `outgoing` as it is stored: prev (the webhook with its id, or null) changed by what h says. A new secret
   *  goes into secrets ({id: secret}), to be shown once. */
  async function outgoingHook(ns, h, prev, secrets) {
    if (!prev && abuseGate) await abuseGate(ns); // a new webhook: the hosted-service abuse check (src/app.js, TRELLIS_SYNC_ABUSE)
    const url = h && h.url ? await checkTarget(h.url) : prev && prev.url;
    if (!url) throw new HttpError(400, "each webhook needs a url");
    const events = Array.isArray(h.events) ? h.events.filter(e => EVENTS.includes(e)) : prev ? prev.events : EVENTS;
    if (!events.length) throw new HttpError(400, `events must list some of ${EVENTS.join(", ")}`);
    const secret = secretFor(h, prev);
    const id = prev ? prev.id : crypto.randomUUID();
    if (!prev || secret !== prev.secret) secrets[id] = secret;
    const active = h.active === undefined && prev ? prev.active !== false : h.active !== false; // wave Q: an id-only entry keeps its state
    const { kept, failStreak, last } = historyOf(prev, active);
    return { id, url, events, active, ...kept, failStreak, label: h.label ? String(h.label).slice(0, 80) : prev ? prev.label || null : null, secret, ...last };
  }
  /** Replace the webhooks of cc by the list sent → whether any of them is on. */
  async function setOutgoing(ns, cc, list, secrets) {
    if (list.length > 10) throw new HttpError(400, "at most 10 outgoing webhooks");
    const next = [];
    for (const h of list) next.push(await outgoingHook(ns, h, cc.hooks.out.find(x => h && x.id === h.id) || null, secrets));
    cc.hooks.out = next;
    cc.hooks.queue = cc.hooks.queue.filter(q => next.some(h => h.id === q.hookId));
    const any = next.some(h => h.active !== false);
    if (!any) cc.hooks.index = null;
    return any;
  }
  /** Slack's signing secret as typed ("": none), or 400. */
  function signingSecretOf(v0) {
    const v = String(v0 || "").trim();
    if (v && !/^[A-Za-z0-9]{16,128}$/.test(v)) throw new HttpError(400, "slack.signingSecret must be the app's signing secret (Slack app → Basic Information → App Credentials)");
    return v;
  }
  /** Change the Slack settings that s names. */
  async function setSlack(cc, s) {
    if ("url" in s) cc.slack.url = s.url ? await checkTarget(s.url, { httpsOnly: true, what: "Slack webhook" }) : "";
    if ("url" in s && !s.url) cc.slack.reminders = false;
    if ("digest" in s) cc.slack.digest = !!s.digest;
    if ("reminders" in s) cc.slack.reminders = !!s.reminders;
    if ("signingSecret" in s) cc.slack.signingSecret = signingSecretOf(s.signingSecret);
    if (cc.slack.reminders && !cc.slack.url) throw new HttpError(400, "set slack.url before turning on Slack reminders");
    if ("time" in s) { if (!TIME_RE.test(String(s.time))) throw new HttpError(400, "slack.time must be HH:MM"); cc.slack.time = s.time; }
    if (cc.slack.digest && !cc.slack.url) throw new HttpError(400, "set slack.url before turning on the Slack digest");
  }
  /** PATCH /v1/hooks {outgoing?, slack?} → {c: the stored state, secrets: the new signing secrets by webhook id}. */
  async function patchHooks(ns, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    const secrets = {};
    let seed = false;
    await update(ns, async cc => {
      if (Array.isArray(body.outgoing)) seed = await setOutgoing(ns, cc, body.outgoing, secrets);
      if (body.slack && typeof body.slack === "object") await setSlack(cc, body.slack);
    });
    if (seed) { // start the event index from the current tasks, so turning hooks on doesn't replay the whole library
      let snap = null; try { snap = (await service.getPlain(ns)).snapshot; } catch { snap = null; }
      await update(ns, cc => { if (!cc.hooks.index && snap) cc.hooks.index = indexOf(snap); });
    }
    return { c: await load(ns), secrets };
  }
  /* ---------- before-write hook ---------- */
  const beforeCache = new Map(); // ns → the before-hook config (or null), read once per namespace and kept in step on save
  async function beforeOf(ns) { if (!beforeCache.has(ns)) beforeCache.set(ns, (await load(ns)).hooks.before || null); return beforeCache.get(ns); }
  const beforeView = b => (b ? { url: b.url, active: b.active !== false, lastAt: b.lastAt || null, lastResult: b.lastResult || null } : null);
  async function patchBefore(ns, body) {
    if (!body || typeof body !== "object") throw new HttpError(400, "send a JSON object");
    const secrets = {};
    const c = await update(ns, async cc => {
      if (body.url === null || body.url === "") { cc.hooks.before = null; return; }
      const prev = cc.hooks.before;
      const url = body.url ? await checkTarget(body.url, { what: "before-write hook" }) : prev && prev.url;
      if (!url) throw new HttpError(400, "send the hook's url");
      let secret = prev ? prev.secret : null;
      if (!secret || body.rotateSecret) { secret = "whsec_" + crypto.randomBytes(24).toString("base64url"); secrets.before = secret; }
      cc.hooks.before = { url, secret, active: body.active !== false, lastAt: prev ? prev.lastAt : null, lastResult: prev ? prev.lastResult : null };
    });
    beforeCache.set(ns, c.hooks.before || null);
    return { before: beforeView(c.hooks.before), secrets };
  }
  const noteBefore = (ns, result, now) => { const b = beforeCache.get(ns); if (b) { b.lastAt = now.getTime(); b.lastResult = result; } update(ns, cc => { if (cc.hooks.before) { cc.hooks.before.lastAt = now.getTime(); cc.hooks.before.lastResult = result; } }).catch(() => {}); };
  /** Called by service.mutate inside the write lock. Throws HttpError 409 to reject; may change tasks in s. */
  const beforeWrite = {
    wants: async ns => { const b = await beforeOf(ns); return !!(b && b.active !== false && b.url) && !(config.outPaused && await config.outPaused(ns)); }, // cut off by the owner: not asked
    /* Every change is checked (red team R11-04): the changes go out in batches of BEFORE_BATCH (one signed POST each). Round
       3 (bugs 5, 6): the batches go out together under one deadline for the whole write (BEFORE_DEADLINE_MS), so the
       write lock is held at most that long; a batch without a 2xx answer by then refuses the whole write (503), a
       rejection of any batch refuses it (409), and the answers' task changes apply only when every batch passed. One
       client request may change at most BEFORE_MAX tasks while a hook is set (413, saying so); the server's own
       producers (task-source syncs) split their writes below it. */
    async run(ns, s, changes, now, { prior = 0 } = {}) {
      const b = await beforeOf(ns); if (!(await beforeWrite.wants(ns))) return;
      // prior: changes already checked earlier in the same HTTP request (an MCP JSON-RPC batch: src/service.js withHookBudget)
      if (prior + changes.length > BEFORE_MAX) { noteBefore(ns, "too many changes", now); throw new HttpError(413, `this request changes ${prior + changes.length} tasks; while a before-write hook is set, one request may change at most ${BEFORE_MAX} (the hook checks them in batches of ${BEFORE_BATCH} within ${BEFORE_DEADLINE_MS / 1000} s). Send it in parts of ${BEFORE_MAX} or fewer.`, { error: "too many changes in one request for the before-write hook", changes: prior + changes.length, max: BEFORE_MAX }); }
      const deadline = Date.now() + BEFORE_DEADLINE_MS; const parts = [];
      for (let i = 0; i < changes.length; i += BEFORE_BATCH) parts.push(changes.slice(i, i + BEFORE_BATCH));
      const of = parts.length;
      const res = await Promise.all(parts.map((p, k) => askBatch(b, s, p, now, of > 1 ? { batch: k + 1, of } : null, deadline)));
      const rej = res.find(r => r.kind === "reject");
      if (rej) { noteBefore(ns, "rejected", now); throw new HttpError(409, "rejected by the before-write hook: " + rej.reason, { error: "rejected by the before-write hook", reason: rej.reason }); }
      const bad = res.find(r => r.kind === "fail" && r.reason === "timeout") || res.find(r => r.kind === "fail"); // a missed deadline is the reason to report
      if (bad) {
        if (logger) logger.warn("before-write hook did not answer: write refused", { reason: bad.reason });
        noteBefore(ns, bad.reason, now);
        throw new HttpError(503, `the before-write hook did not answer in time (${bad.reason}), so nothing was written. Writes are refused until the hook answers within ${BEFORE_DEADLINE_MS / 1000} s, or turn the hook off.`, { error: "the before-write hook did not answer", reason: bad.reason });
      }
      let changed = false;
      res.forEach((r, k) => { if (r.kind === "answer" && Array.isArray(r.answer.tasks)) { applyAnswer(s, parts[k], r.answer.tasks, now); changed = true; } });
      noteBefore(ns, changed ? "changed" : "ok", now);
    },
  };
  /** The tasks an answer changes: only those in its batch, only the fields REST may set. */
  function applyAnswer(s, changes, tasks, now) {
    const ids = new Set(changes.map(x => x.task && x.task.id));
    for (const x of tasks.slice(0, 50)) {
      if (!x || typeof x !== "object" || !ids.has(x.id) || !s.tasks[x.id]) continue;
      let fields; try { fields = T.cleanTaskFields(x, { allowTitle: true }); } catch (e) { continue; } // only what REST may set
      Object.assign(s.tasks[x.id], fields, { updatedAt: now.getTime() });
    }
  }
  /** One hook call for up to BEFORE_BATCH changes (part: {batch, of} when the write needs several), answered by the
   *  write's deadline. → {kind: "ok"} (2xx, nothing to do) | {kind: "answer", answer} | {kind: "reject", reason} |
   *  {kind: "fail", reason: "timeout" | "unreachable" | "HTTP n"}. */
  async function askBatch(b, s, changes, now, part, deadline) {
    const list = changes.map(x => ({ event: x.event, task: brief(x.task, s), old: x.old ? brief(x.old, s) : null }));
    const id = crypto.randomUUID(); const ts = Math.floor(now.getTime() / 1000);
    const body = JSON.stringify(Object.assign({ id, event: "beforeWrite", createdAt: now.toISOString(), changes: list }, part ? { batch: part.batch, batches: part.of } : {}));
    const headers = { "Content-Type": "application/json", "User-Agent": "TrellisSync-Webhooks/1", "X-Trellis-Event": "beforeWrite", "X-Trellis-Delivery": id, "X-Trellis-Timestamp": String(ts), "X-Trellis-Signature": sign(b.secret, ts, body) };
    let status = 0, txt = "";
    try {
      let timer = null; const left = Math.max(0, deadline - Date.now());
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), left); });
      const r = await Promise.race([beforeFetch(b.url, { method: "POST", headers, body, redirect: "manual" }), timeout]).finally(() => clearTimeout(timer));
      status = r.status;
      if (r.ok && status !== 204) txt = await Promise.race([r.text(), new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), Math.max(0, deadline - Date.now())); })]).finally(() => clearTimeout(timer));
      if (Date.now() > deadline) return { kind: "fail", reason: "timeout" };
    } catch (e) {
      return { kind: "fail", reason: (e && e.code === "TIMEOUT") || Date.now() >= deadline ? "timeout" : "unreachable" }; // an error after the deadline is the deadline's
    }
    if (status < 200 || status >= 300) return { kind: "fail", reason: `HTTP ${status}` };
    // R12 (info): fail closed. 204 or an empty body passes; a body that is not a JSON object (a captive portal's login
    // page, a proxy's error page, an array) and a present but falsy `reject` ({"reject": ""}, false, null, 0) refuse
    if (!txt.trim()) return { kind: "ok" };
    let answer = null; try { answer = safeJsonParse(txt, { maxDepth: 32 }); } catch (e) { answer = null; }
    if (!answer || typeof answer !== "object" || Array.isArray(answer)) return { kind: "reject", reason: "the hook's answer is not a JSON object" };
    if (Object.hasOwn(answer, "reject")) return { kind: "reject", reason: String(answer.reject || "the hook rejected the write without a reason").slice(0, 200) };
    return { kind: "answer", answer };
  }
  service.setBeforeWrite(beforeWrite);
  async function testHook(ns, id, now = clock()) {
    const c = await load(ns); const h = c.hooks.out.find(x => x.id === id);
    if (!h) throw new HttpError(404, "webhook not found");
    const did = crypto.randomUUID();
    const r = await deliver(h, { id: did, event: "ping", body: JSON.stringify({ id: did, event: "ping", createdAt: now.toISOString(), task: null }) }, now, { direct: true });
    await update(ns, cc => { const x = cc.hooks.out.find(y => y.id === id); if (x) Object.assign(x, { lastAt: now.getTime(), lastStatus: r.status, lastError: r.ok ? null : r.error || `HTTP ${r.status}` }); });
    return { ok: r.ok, status: r.status, error: r.error || null };
  }

  /* ---------- Slack daily digest ---------- */
  function slackText(d, s, base, now) {
    const pn = t => (t.projectId && s.projects && s.projects[t.projectId] ? ` _${s.projects[t.projectId].name}_` : "");
    const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const line = t => `• ${esc(t.title)}${pn(t)}${t.due ? ` (due ${String(t.due).replace("T", " ")})` : ""}`;
    const parts = [`*Trellis — ${d.overdue.length} overdue, ${d.today.length} due today*`];
    if (d.overdue.length) parts.push("*Overdue*", ...d.overdue.slice(0, 25).map(line));
    if (d.today.length) parts.push("*Today*", ...d.today.slice(0, 25).map(line));
    if (!d.overdue.length && !d.today.length) parts.push("Nothing is overdue or due today.");
    // Plane-style planning (app js/plane-*.js): current cycles' progress and the subscribed items that changed in the last day
    const tasks = Object.values(s.tasks || {}).filter(t => t && !t.deletedAt);
    const day = now ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}` : null;
    const cycles = ((s.settings && s.settings.cycles) || []).filter(c => c && !c.archivedAt && c.start && c.end && day && c.start <= day && day <= c.end);
    if (cycles.length) parts.push("*Cycles*", ...cycles.slice(0, 5).map(c => { const ts = tasks.filter(t => t.cycleId === c.id && !t.cancelled); const done = ts.filter(t => t.status === "done" || t.status === "archived").length; return `• ${esc(c.name)}: ${done} of ${ts.length} done`; }));
    const since = now ? now.getTime() - 864e5 : 0;
    const subs = since ? tasks.filter(t => t.subscribed && (t.updatedAt || 0) >= since) : [];
    if (subs.length) parts.push("*Updated (subscribed)*", ...subs.slice(0, 15).map(t => `• ${esc(t.title)}${pn(t)}`));
    if (base) parts.push(`<${base}/|Open Trellis>`);
    return parts.join("\n");
  }
  async function slackDigest(ns, now = clock()) {
    const c = await load(ns); if (!c.slack.url) throw new HttpError(400, "set the Slack webhook address first");
    const { snapshot } = await service.getPlain(ns);
    const d = digestOf(snapshot, now);
    let r; try { r = await fetchImpl(c.slack.url, { method: "POST", redirect: "manual", httpsOnly: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: slackText(d, snapshot, config.publicUrl, now) }), signal: AbortSignal.timeout(10000) }); await r.text(); } catch (e) { r = failure(e); }
    const ok = r.status >= 200 && r.status < 300;
    await update(ns, cc => { cc.slack.lastDigest = localDay(now); cc.slack.lastError = ok ? null : r.error || `HTTP ${r.status}`; });
    return { ok, status: r.status, error: ok ? null : r.error || `HTTP ${r.status}`, overdue: d.overdue.length, today: d.today.length };
  }

  /* ---------- Slack: one task, reminders, capture ---------- */
  const slackEsc = x => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  /** POST {text} to the account's Slack incoming webhook (SSRF-safe, no redirects). → {ok, status, error} */
  async function slackPost(url, text) {
    let r; try { r = await fetchImpl(url, { method: "POST", redirect: "manual", httpsOnly: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(10000) }); await r.text(); } catch (e) { r = failure(e); }
    const ok = r.status >= 200 && r.status < 300;
    return { ok, status: r.status, error: ok ? null : r.error || `HTTP ${r.status}` };
  }
  /** The Slack message for one task the app sends ({title, project?, due?, notes?, id?}; the device renders it, so an encrypted
   *  account works too). The link opens the task in the web app (trellis://open through ?link=) when the server knows its address. */
  function slackTaskText(t, base) {
    const title = String(t.title || "").trim().slice(0, 500); if (!title) throw new HttpError(400, "send the task's title");
    const parts = [`*${slackEsc(title)}*` + (t.project ? ` _${slackEsc(String(t.project).slice(0, 120))}_` : "") + (t.due ? ` (due ${slackEsc(String(t.due).slice(0, 16).replace("T", " "))})` : "")];
    if (t.notes) parts.push(slackEsc(String(t.notes).slice(0, 600)));
    if (base && typeof t.id === "string" && /^[\w-]{1,80}$/.test(t.id)) parts.push(`<${base}/?link=${encodeURIComponent("trellis://open?id=" + t.id)}|Open in Trellis>`);
    return parts.join("\n");
  }
  async function slackSend(ns, body) {
    const c = await load(ns); if (!c.slack.url) throw new HttpError(400, "set the Slack webhook address first");
    const list = Array.isArray(body && body.tasks) ? body.tasks.slice(0, 20) : body && body.task ? [body.task] : [];
    if (!list.length) throw new HttpError(400, "send {task: {title, project?, due?, notes?, id?}} or {tasks: […]}");
    const text = list.map(t => slackTaskText(t || {}, config.publicUrl)).join("\n\n");
    return slackPost(c.slack.url, text);
  }
  /** Post the reminders that came due in the last two hours (each once; the same times as the e-mail reminders). → count */
  async function slackReminders(ns, c, now) {
    const { snapshot } = await service.getPlain(ns);
    const nowS = localIso(now), floor = localIso(new Date(now.getTime() - 2 * 3600000)); const due = [];
    for (const t of Object.values(snapshot.tasks || {})) if (openTask(t)) for (const r of reminderTimes(t)) if (r.at <= nowS && r.at > floor && !c.slack.sent[r.key]) due.push({ t, r });
    if (!due.length) return 0;
    due.sort((a, b) => a.r.at.localeCompare(b.r.at));
    const pn = t => (t.projectId && snapshot.projects && snapshot.projects[t.projectId] ? ` _${slackEsc(snapshot.projects[t.projectId].name)}_` : "");
    const text = due.slice(0, 25).map(({ t, r }) => `*${r.label} ${r.at.replace("T", " ")}*: ${slackEsc(t.title)}${pn(t)}${t.due ? ` (due ${slackEsc(String(t.due).replace("T", " "))})` : ""}`).join("\n");
    const res = await slackPost(c.slack.url, text);
    await update(ns, cc => { const cutoff = now.getTime() - 3 * 864e5; for (const [k, v] of Object.entries(cc.slack.sent || {})) if (v < cutoff) delete cc.slack.sent[k]; if (res.ok) for (const { r } of due) cc.slack.sent[r.key] = now.getTime(); cc.slack.lastError = res.ok ? null : res.error; });
    return res.ok ? due.length : 0;
  }
  /** Whether a Slack request is genuine: X-Slack-Signature = "v0=" + hex HMAC-SHA256(secret, "v0:<timestamp>:<body>"), the
   *  timestamp within five minutes of now (no replays), compared in constant time. */
  function slackVerify(secret, headers, raw, now = clock()) {
    const ts = String(headers["x-slack-request-timestamp"] || ""), sig = String(headers["x-slack-signature"] || "");
    if (!secret || !/^\d{1,12}$/.test(ts) || Math.abs(now.getTime() / 1000 - Number(ts)) > 300 || !/^v0=[0-9a-f]{64}$/.test(sig)) return false;
    const want = Buffer.from("v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:`).update(raw).digest("hex"));
    return crypto.timingSafeEqual(want, Buffer.from(sig));
  }
  /** Slack's link markup (<https://x|label>, <mailto:…>, <#C1|general>, <@U1>) as plain text. */
  // [^<>…]: a markup run never holds "<", so each attempt stops at the next one (linear on a run of "<https:")
  const slackPlain = s => String(s || "").replace(/<((?:https?|mailto):[^<>|]+)\|([^<>]+)>/g, "$2 ($1)").replace(/<((?:https?|mailto):[^<>|]+)>/g, "$1").replace(/<#[A-Z0-9]+\|([^<>]+)>/g, "#$1").replace(/<[@!]([^<>|]+)(?:\|([^<>]+))?>/g, (m, a, b) => "@" + (b || a)).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  /** One verified Slack request: a slash command ("/trellis Buy milk tomorrow", quick-add rules) or a message action (the
   *  message becomes an Inbox task, its first line the title; a retry of the same message adds nothing). → Slack's JSON answer */
  async function slackIn(ns, form) {
    const eph = text => ({ response_type: "ephemeral", text });
    if (form.get("payload")) {
      let p; try { p = safeJsonParse(form.get("payload"), { maxDepth: 16 }); } catch { throw new HttpError(400, "invalid payload"); }
      if (!p || p.type !== "message_action" || !p.message) return eph("Use the Trellis message action on a message, or the slash command.");
      const text = slackPlain(p.message.text).trim(); if (!text) return eph("That message has no text to add.");
      const who = p.user && (p.user.name || p.user.username || p.user.id), where = p.channel && (p.channel.name || p.channel.id);
      const notes = [text.includes("\n") ? text : "", `From Slack${who ? ` (${who}` : ""}${where ? `${who ? ", " : " ("}#${where}` : ""}${who || where ? ")" : ""}`].filter(Boolean).join("\n\n");
      const r = await hookIn(ns, { title: text.split("\n")[0].slice(0, 500), notes, raw: true, id: `slack:${(p.channel && p.channel.id) || ""}:${p.message.ts || ""}` });
      return eph(r.replayed ? "Already in your Trellis Inbox." : `Added to your Trellis Inbox: ${slackEsc(r.task.title)}`);
    }
    if (form.get("command")) {
      const text = slackPlain(form.get("text")).trim(); const cmd = slackEsc(String(form.get("command")).slice(0, 40));
      if (!text || /^help$/i.test(text)) return eph(`Type ${cmd} followed by a task, for example: ${cmd} Call Sam tomorrow 3pm #work`);
      // a replay of the same signed request inside the 5-minute window (same trigger_id) adds nothing (e-sec ESEC-06)
      const trig = String(form.get("trigger_id") || ""); const r = await hookIn(ns, Object.assign({ title: text.slice(0, 2000) }, /^[\w.-]{8,100}$/.test(trig) ? { id: "slack-cmd:" + trig } : {}));
      if (r.replayed) return eph("Already in your Trellis Inbox.");
      return eph(`Added to your Trellis Inbox: ${slackEsc(r.task.title)}${r.task.due ? ` (due ${slackEsc(String(r.task.due).replace("T", " "))})` : ""}`);
    }
    return eph("Nothing to add.");
  }

  /* ---------- incoming webhooks ---------- */
  const pick = (o, ks) => { for (const k of ks) if (o[k] != null && String(o[k]).trim() !== "") return o[k]; return null; };
  function parseInbound(buf, ctype) {
    const text = buf.toString("utf8"); ctype = String(ctype || "").toLowerCase();
    if (/json/.test(ctype) || /^\s*[{[]/.test(text)) { try { const j = safeJsonParse(text || "{}", { maxDepth: 32 }); return Array.isArray(j) ? j[0] || {} : j || {}; } catch { throw new HttpError(400, "invalid JSON body"); } }
    if (/x-www-form-urlencoded/.test(ctype)) return Object.fromEntries(new URLSearchParams(text));
    return { title: text };
  }
  async function hookIn(ns, body) {
    // the input gate's control-character rule (src/inbound.js CTRL_TEXT), which a raw body skips: tab and line breaks only
    for (const v of Object.values(body && typeof body === "object" ? body : {})) for (const x of Array.isArray(v) ? v : [v]) if (typeof x === "string" && CTRL_TEXT.test(x)) throw new HttpError(400, "the request holds control characters", { code: "input_invalid", reason: "control_char" });
    const title = pick(body, ["title", "text", "name", "summary", "content", "value1"]);
    if (!title) throw new HttpError(400, "send the task in `title` (or text / name / summary / content / value1)");
    const notes = pick(body, ["notes", "description", "body", "value2"]);
    const due = pick(body, ["due", "due_date", "dueDate", "value3"]);
    const ext = pick(body, ["id", "external_id", "externalId"]);
    const id = ext ? "hk" + sha256(ns + "|" + String(ext)).slice(0, 24) : null;
    return service.mutate(ns, (s, n) => {
      if (id && s.tasks && Object.hasOwn(s.tasks, id)) return { __noWrite: true, value: { task: { id }, replayed: true } }; // id only: the hook URL can't read tasks (SRV2-04)
      const raw = body.raw === true || body.raw === "true" || body.raw === "1";
      const fields = raw ? { title: String(title).trim().slice(0, 500), status: "inbox" } : T.captureFields(s, String(title).split("\n")[0].slice(0, 500), n).fields;
      if (notes) fields.notes = [fields.notes, inertImages(String(notes).slice(0, 20000))].filter(Boolean).join("\n\n"); // text from another system: images and embeds stay text (email-in.js)
      if (due) { const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(String(due).trim()); if (m) fields.due = m[2] ? `${m[1]}T${m[2]}` : m[1]; }
      const pr = parseInt(body.priority, 10); if (pr >= 0 && pr <= 5) fields.priority = pr;
      const tags = Array.isArray(body.tags) ? body.tags : typeof body.tags === "string" ? body.tags.split(",") : [];
      if (tags.length) fields.tags = [...new Set((fields.tags || []).concat(tags.map(x => String(x).trim().toLowerCase().replace(/^#/, "")).filter(Boolean)))].slice(0, 20);
      const pname = pick(body, ["project", "list"]);
      if (pname) { const nm = String(pname).trim().slice(0, 120); const ex = Object.values(s.projects || {}).find(p => !p.deletedAt && p.status !== "archived" && String(p.name).toLowerCase() === nm.toLowerCase()); fields.projectId = (ex || T.createProject(s, { name: nm }, n)).id; if (fields.status === "inbox") fields.status = "next"; }
      const task = T.createTask(s, fields, n, { explicitStatus: true, id, by: "webhook" });
      return { task, replayed: false };
    });
  }

  /* ---------- plug-in download ---------- */
  async function fetchPlugin(url) {
    if (!icsFetcher) throw new HttpError(501, "plug-in download isn't available on this server");
    const r = await icsFetcher.fetchText(url, { what: "plug-in", maxBytes: 2 * 1024 * 1024, accept: "application/zip, application/json, text/javascript, */*;q=0.5", agent: "TrellisSync-plugin-fetch", encoding: "base64" });
    return { url: r.url, contentType: r.contentType, base64: r.body, size: Buffer.from(r.body, "base64").length };
  }

  /* ---------- REST ---------- */
  const bodyOf = ({ req, readJson }) => readJson(req, config.maxJsonBody);
  const incoming = async ns => store.listSecrets(ns, "hookin");
  /** POST push/subscriptions: this device's push subscription, added or renewed. */
  async function subscribe(x) {
    const { res, ns, base } = x;
    const sub = await cleanSub(await bodyOf(x), base);
    const c = await update(ns, cc => {
      const ex = cc.push.subs.find(s => s.endpoint === sub.endpoint);
      const rc = requestContext.getStore(); const dev = rc && rc.deviceId ? rc.deviceId : null; // the device credential that subscribed (src/devices.js): its pushes end with it
      if (ex) Object.assign(ex, sub, dev ? { dev } : {}); else { if (cc.push.subs.length >= 20) throw new HttpError(409, "at most 20 devices"); cc.push.subs.push(Object.assign({ id: crypto.randomUUID(), createdAt: clock().toISOString() }, sub, dev ? { dev } : {})); }
    });
    return send(res, 201, Object.assign(pushView(c), { id: c.push.subs.find(s => s.endpoint === sub.endpoint).id }));
  }
  /** Remove the subscriptions that gone(sub) picks → the push view with how many went. */
  async function unsubscribe({ res, ns }, gone) {
    let n = 0;
    const c = await update(ns, cc => { const before = cc.push.subs.length; cc.push.subs = cc.push.subs.filter(s => !gone(s)); n = before - cc.push.subs.length; });
    return send(res, 200, Object.assign(pushView(c), { removed: n }));
  }
  /** POST push/test. */
  async function testPush({ res, ns }) {
    const c = await load(ns); if (!c.push.subs.length) throw new HttpError(400, "no device is subscribed");
    const L = c.push.subs[0].labels || {};
    return send(res, 200, await pushTo(ns, c.push.subs, { title: "Trellis", body: L.reminder ? `${L.reminder}: test` : "Test notification from your Trellis Sync server", tag: "trellis-test" }, clock()));
  }
  /** PATCH / PUT hooks. */
  async function changeHooks(x) {
    const { res, ns } = x, { c, secrets } = await patchHooks(ns, await bodyOf(x));
    return send(res, 200, hooksView(c, await incoming(ns), { secrets }));
  }
  /** POST hooks/incoming: a new incoming webhook; its address is shown once. */
  async function newIncoming(x) {
    const { res, ns, base } = x, b = await bodyOf(x);
    if (abuseGate) await abuseGate(ns); // a new incoming webhook: the same abuse check as a new outgoing one
    const { secret, entry } = await store.createSecret(ns, "hookin", { label: b.label || null, prefix: "thin_", max: 10 }).catch(e => { if (e.status === 409) throw new HttpError(409, "at most 10 incoming webhooks"); throw e; });
    return send(res, 201, { id: entry.id, label: entry.label, url: `${base}/hooks/in/${secret}`, createdAt: entry.createdAt });
  }
  /* hooks/slack/capture: the secret address Slack posts commands and message actions to. */
  async function showSlackCapture({ res, ns }) { const l = await store.listSecrets(ns, "slackin"); return send(res, 200, { capture: l.length ? { createdAt: l[0].createdAt } : null }); }
  async function newSlackCapture({ res, ns, base }) { const { secret, entry } = await store.createSecret(ns, "slackin", { replace: true, prefix: "tslk_" }); return send(res, 201, { url: `${base}/slack/in/${secret}`, createdAt: entry.createdAt }); }

  const table = createRouteTable(pushHookRoutes({
    subscribe, testPush, changeHooks, newIncoming, showSlackCapture, newSlackCapture,
    showPush: async ({ res, ns }) => send(res, 200, pushView(await load(ns))),
    unsubscribeEndpoint: async x => { const { endpoint } = await bodyOf(x); return unsubscribe(x, s => !!endpoint && s.endpoint === endpoint); },
    unsubscribeId: x => unsubscribe(x, s => s.id === x.params.id),
    showHooks: async ({ res, ns }) => send(res, 200, hooksView(await load(ns), await incoming(ns))),
    testOutgoing: async x => send(x.res, 200, await testHook(x.ns, (await bodyOf(x)).id)),
    showBefore: async ({ res, ns }) => send(res, 200, { before: beforeView(await beforeOf(ns)) }),
    setBefore: async x => send(x.res, 200, await patchBefore(x.ns, await bodyOf(x))),
    removeBefore: async ({ res, ns }) => send(res, 200, await patchBefore(ns, { url: null })),
    revokeIncoming: async ({ res, ns, params }) => send(res, 200, { ok: true, revoked: await store.revokeSecret(ns, "hookin", params.id) }),
    sendDigest: async ({ res, ns }) => send(res, 200, await slackDigest(ns)),
    sendToSlack: async x => send(x.res, 200, await slackSend(x.ns, await bodyOf(x))),
    revokeSlackCapture: async ({ res, ns }) => send(res, 200, { ok: true, revoked: await store.revokeSecret(ns, "slackin") }),
    flushNow: async ({ res, ns }) => send(res, 200, { attempted: await flush(ns) }),
    downloadPlugin: async x => send(x.res, 200, await fetchPlugin((await bodyOf(x)).url)),
  }));
  /** /v1/push…, /v1/hooks… and /v1/plugins/fetch for the library (src/handlers/integrations.js). */
  async function route(req, res, { seg, M, ns, readJson, base }) {
    const hit = table.find(M, seg);
    if (!hit) throw new HttpError(404, "not found");
    return hit.route.run({ req, res, ns, readJson, base, params: hit.params });
  }

  /** Public endpoints (no bearer token): push actions and incoming webhooks. → true when handled. */
  async function publicRoute(req, res, p, { throttled, authFailed }) {
    let m;
    if ((m = /^\/push\/action\/([A-Za-z0-9_-]{20,400}\.[A-Za-z0-9_-]{16,40})\/?$/.exec(p))) {
      const cors = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
      if (req.method === "OPTIONS") { send(res, 204, null, Object.assign({ "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" }, cors)); return true; }
      if (throttled()) { send(res, 429, { error: "too many requests" }, cors); return true; }
      if (req.method !== "POST") { send(res, 405, { error: "POST only" }, Object.assign({ Allow: "POST" }, cors)); return true; }
      const u = new URL(req.url, "http://x");
      let a = u.searchParams.get("a"), mins = u.searchParams.get("m");
      const buf = await readBody(req, 4096);
      if (!a && buf.length) { try { const j = safeJsonParse(buf.toString("utf8"), { maxDepth: 4 }); a = j.action; mins = j.minutes; } catch { /* not JSON: no action */ } }
      try { send(res, 200, await pushAction(m[1], a, mins), cors); }
      catch (e) { if (e.status === 404) authFailed(); send(res, e.status || 500, { error: e.status ? e.message : "internal error" }, cors); }
      return true;
    }
    if ((m = /^\/hooks\/in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
      const cors = { "Access-Control-Allow-Origin": "*" };
      if (req.method === "OPTIONS") { send(res, 204, null, Object.assign({ "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" }, cors)); return true; }
      if (throttled()) { send(res, 429, { error: "too many requests" }); return true; }
      const e = await store.lookupSecret(m[1]);
      const ns = e && e.kind === "hookin" && nsSet().has(e.ns) ? e.ns : null;
      if (!ns) { authFailed(); send(res, 404, { error: "not found" }); return true; }
      if (req.method !== "POST") { send(res, 405, { error: "POST only" }, { Allow: "POST" }); return true; }
      const body = parseInbound(await readBody(req, config.maxJsonBody), req.headers["content-type"]);
      const r = await hookIn(ns, body);
      send(res, r.replayed ? 200 : 201, r.replayed ? { ok: true, id: r.task.id, replayed: true } : { ok: true, id: r.task.id, title: r.task.title, replayed: false }, cors);
      return true;
    }
    if ((m = /^\/slack\/in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
      if (throttled()) { send(res, 429, { error: "too many requests" }); return true; }
      const e = await store.lookupSecret(m[1]);
      const ns = e && e.kind === "slackin" && nsSet().has(e.ns) ? e.ns : null;
      if (!ns) { authFailed(); send(res, 404, { error: "not found" }); return true; }
      if (req.method !== "POST") { send(res, 405, { error: "POST only" }, { Allow: "POST" }); return true; }
      const raw = await readBody(req, 64 * 1024);
      const c = await load(ns);
      if (!slackVerify(c.slack.signingSecret, req.headers, raw)) { authFailed(); send(res, 401, { error: "invalid Slack signature" }); return true; }
      const form = new URLSearchParams(raw.toString("utf8"));
      if (form.get("ssl_check")) { send(res, 200, ""); return true; }
      send(res, 200, await slackIn(ns, form));
      return true;
    }
    return false;
  }

  /* ---------- scheduler ---------- */
  const job = createNsJob({ name: "w10i", config, logger, clock, pass: async (each, now) => {
    const out = { pushed: 0, delivered: 0, slack: 0 };
    let queued = 0;
    await each(async ns => { // each library on its own (src/ns-runner.js): a slow receiver holds back no other library
      let c; try { c = await load(ns); } catch { return; }
      try { queued += c.hooks.queue.length; } catch { /* a runner without a queue counts 0 */ }
      try {
        out.pushed += await pushReminders(ns, c, now);
        if (c.hooks.queue.length) out.delivered += await flush(ns, now);
        if (c.slack.url && c.slack.digest && c.slack.lastDigest !== localDay(now) && `${pad(now.getHours())}:${pad(now.getMinutes())}` >= c.slack.time) { await slackDigest(ns, now); out.slack++; }
        if (c.slack.url && c.slack.reminders) out.slackReminders = (out.slackReminders || 0) + await slackReminders(ns, c, now);
      } catch (e) {
        if (e && e.status === 409) return;
        if (logger) logger.warn("w10i tick failed", { err: String(e && e.message || e).slice(0, 300) });
      }
    });
    hookStats.queued = queued;
    return out;
  } });
  const { tick, start, stop } = job;

  /** Delivery counters and queue depth for /metrics (trellis_webhook_*). */
  const stats = () => Object.assign({}, hookStats);
  /** Clear a webhook's failure streak (turned on again through /api/v1/webhooks). */
  const resetFailures = (ns, id) => update(ns, cc => { const h = cc.hooks.out.find(x => x.id === id); if (h) { h.failStreak = 0; delete h.disabledAt; delete h.disabledReason; } });
  return { stats, setAbuseGate: fn => { abuseGate = typeof fn === "function" ? fn : null; }, patchHooks, testHook, resetFailures, route, publicRoute, tick, start, stop, load, flush, idle, keys, cleanSub, sendRaw, pushNotice, actionToken, pushAction, diffEvents, sign, slackText, slackVerify, slackPlain, EVENTS };
}

module.exports = { createPushHooks, pushHookRoutes, EVENTS, dropTrailingSlash };
