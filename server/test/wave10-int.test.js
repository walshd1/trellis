"use strict";
/* Wave 10 integrations on the sync server (builder D). Test ids W10I-xx.
   - Web Push: RFC 8291 test vector, VAPID JWT, end-to-end through a local fake push service that checks the VAPID
     signature and decrypts each message with the subscription's private key; Complete / Snooze action URLs.
   - Automation hooks: signed outgoing webhooks with retries, incoming webhook URLs, Slack digest.
   - Plug-in download through the server. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const WP = require("../src/webpush");

/** A local push service (stand-in for FCM / Mozilla autopush / APNs web push). */
function fakePushService() {
  const got = []; let mode = 201;
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => {
    const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => {
      const body = Buffer.concat(chunks);
      const m = /^vapid t=([^,]+),\s*k=(\S+)$/.exec(req.headers.authorization || "");
      const claims = m ? WP.verifyVapidJwt(m[1], m[2]) : null;
      const rec = { path: req.url, headers: req.headers, claims, vapidKey: m && m[2], payload: null, error: null };
      if (!claims) { rec.error = "bad vapid"; got.push(rec); res.writeHead(401); return res.end(); }
      if (req.headers["content-encoding"] !== "aes128gcm") { rec.error = "encoding"; got.push(rec); res.writeHead(400); return res.end(); }
      try { rec.payload = JSON.parse(WP.decrypt(body, { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString("utf8")); } catch (e) { rec.error = String(e.message); }
      got.push(rec); res.writeHead(mode); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => {
    const base = `http://127.0.0.1:${server.address().port}`;
    r({ base, got, setMode: m => { mode = m; }, subscription: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) });
  }));
}
/** Webhook receiver (Zapier / Make / IFTTT catch hook stand-in). */
function receiver() {
  const got = []; let fails = 0;
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      got.push({ path: req.url, headers: req.headers, body, json: (() => { try { return JSON.parse(body); } catch { return null; } })() });
      if (fails > 0) { fails--; res.writeHead(500); return res.end("down"); }
      res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}');
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, got, failNext: n => { fails = n; }, close: () => new Promise(c => server.close(c)) })));
}

describe("W10I-01 Web Push crypto (RFC 8291 / RFC 8292)", () => {
  test("RFC 8291 section 5 test vector: aes128gcm body matches byte for byte, and decrypts", () => {
    const out = WP.encrypt("When I grow up, I want to be a watermelon", { keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } },
      { salt: WP.unb64u("DGv6ra1nlYgDCS1FRnbzlw"), asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" });
    assert.equal(WP.b64u(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
    assert.equal(WP.decrypt(out, { uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94", auth: "BTBZMqHH6r4Tts7J_aSIgg" }).toString(), "When I grow up, I want to be a watermelon");
  });
  test("RFC 8291 intermediate values: IKM, PRK-derived CEK and NONCE", () => {
    const ecdhSecret = WP.unb64u("kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs");
    const keyInfo = WP.unb64u("V2ViUHVzaDogaW5mbwAEJXGyvs3942BVGq8e0PTNNmwRzr5VX4m8t7GGpTM5FzFo7OLr4BhZe9MEebhuPI-OztV3ylkYfpJGmQ22ggCLDgT-M_SrDepxkU21WCP3O1SUj0EwbZIHMtu5pZpTKGSCIA5Zent7wmC6HCJ5mFgJkuk5cwAvMBKiiujwa7t45ewP");
    const ikm = WP.hkdf(WP.unb64u("BTBZMqHH6r4Tts7J_aSIgg"), ecdhSecret, keyInfo, 32);
    assert.equal(WP.b64u(ikm), "S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg");
    const salt = WP.unb64u("DGv6ra1nlYgDCS1FRnbzlw");
    assert.equal(WP.b64u(WP.hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16)), "oIhVW04MRdy2XN9CiKLxTg");
    assert.equal(WP.b64u(WP.hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12)), "4h_95klXJ5E_qnoN");
  });
  test("VAPID ES256 JWT: aud is the push service origin, verifies with the public key, rejects a tampered token", () => {
    const k = WP.generateVapidKeys();
    const jwt = WP.vapidJwt("https://fcm.googleapis.com/fcm/send/abc", Object.assign({ subject: "mailto:ops@example.org", now: 1_800_000_000_000 }, k));
    const c = WP.verifyVapidJwt(jwt, k.publicKey);
    assert.deepEqual(c, { aud: "https://fcm.googleapis.com", exp: 1_800_000_000 + 12 * 3600, sub: "mailto:ops@example.org" });
    assert.equal(WP.verifyVapidJwt(jwt.slice(0, -3) + "AAA", k.publicKey), null);
    assert.equal(WP.verifyVapidJwt(jwt, WP.generateVapidKeys().publicKey), null);
    assert.equal(WP.unb64u(k.publicKey).length, 65);
  });

  test("sendPush needs a fetcher: no fall-back to the built-in fetch (the server passes its safe fetcher)", async () => {
    const k = WP.generateVapidKeys(); const ua = require("node:crypto").createECDH("prime256v1"); ua.generateKeys();
    const sub = { endpoint: "https://push.example.invalid/x", keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(Buffer.alloc(16, 1)) } };
    const vapid = Object.assign({ subject: "mailto:ops@example.org" }, k);
    const realFetch = globalThis.fetch; let builtIn = 0;
    globalThis.fetch = async () => { builtIn++; return new Response(null, { status: 201 }); };
    try {
      await assert.rejects(WP.sendPush(sub, { title: "t" }, { vapid }), TypeError);
      assert.equal(builtIn, 0, "the built-in fetch is never used");
      const seen = [];
      const r = await WP.sendPush(sub, { title: "t" }, { vapid, fetchImpl: async (url, init) => { seen.push(url); return new Response(null, { status: 410 }); } });
      assert.deepEqual(seen, [sub.endpoint]); assert.equal(r.gone, true);
    } finally { globalThis.fetch = realFetch; }
  });
});

describe("W10I-02..05 sync server: push, hooks, plug-in download", () => {
  let h, push, rx, now;
  before(async () => {
    push = await fakePushService(); rx = await receiver();
    now = new Date(2026, 10, 17, 8, 0);
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS: "127.0.0.1" }, { clock: () => new Date(now) });
  });
  after(async () => { await h.close(); await push.close(); await rx.close(); });

  test("W10I-02 Web Push end to end: subscribe → reminder pushed (VAPID signed, encrypted) → Snooze → pushed again → Complete", async () => {
    const v = await h.api("GET", "/v1/push");
    assert.equal(v.status, 200); assert.equal(WP.unb64u(v.json.publicKey).length, 65); assert.deepEqual(v.json.subscriptions, []);
    // a plain-http endpoint on a host that isn't allow-listed is refused
    const bad = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: { endpoint: "http://push.example.com/x", keys: push.subscription("x").keys } } });
    assert.equal(bad.status, 400);
    const sub = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("dev1"), label: "Phone", labels: { complete: "Erledigt", snooze: "Später", due: "Fällig" } } });
    assert.equal(sub.status, 201); assert.equal(sub.json.subscriptions.length, 1); assert.equal(sub.json.subscriptions[0].label, "Phone");
    assert.equal(JSON.stringify(sub.json).includes(push.subscription("dev1").keys.auth), false, "keys are never returned");
    const t = (await h.api("POST", "/v1/tasks", { body: { title: "Call the dentist", props: { due: "2026-11-17T08:30", reminders: [{ id: "r1", type: "rel", anchor: "due", offsetMin: -10 }] } } })).json;
    now = new Date(2026, 10, 17, 8, 19);
    assert.equal((await h.app.pushHooks.tick(now)).pushed, 0, "not yet due");
    now = new Date(2026, 10, 17, 8, 21);
    assert.equal((await h.app.pushHooks.tick(now)).pushed, 1);
    assert.equal((await h.app.pushHooks.tick(now)).pushed, 0, "each reminder once");
    const m = push.got.at(-1);
    assert.equal(m.error, null); assert.equal(m.path, "/push/dev1");
    assert.equal(m.claims.aud, push.base); assert.equal(m.vapidKey, v.json.publicKey);
    assert.ok(m.claims.exp > now.getTime() / 1000);
    assert.equal(m.headers.ttl, String(6 * 3600)); assert.equal(m.headers.urgency, "high");
    assert.equal(m.payload.title, "Call the dentist"); assert.equal(m.payload.taskId, t.id);
    assert.match(m.payload.body, /^Fällig 08:20/);
    assert.deepEqual(m.payload.labels, { complete: "Erledigt", snooze: "Später" });
    assert.match(m.payload.actionUrl, new RegExp("^" + h.base.replace(/[.]/g, "\\.") + "/push/action/"));
    // Snooze from the notification (what the service worker sends: POST, no credentials)
    const sn = await fetch(m.payload.actionUrl + "?a=snooze&m=10", { method: "POST" });
    assert.equal(sn.status, 200); assert.equal(sn.headers.get("access-control-allow-origin"), "*");
    assert.equal((await sn.json()).at, "2026-11-17T08:31");
    const snoozed = (await h.api("GET", `/v1/tasks/${t.id}`)).json;
    assert.ok(snoozed.reminders.some(r => r.snooze && r.at === "2026-11-17T08:31"));
    now = new Date(2026, 10, 17, 8, 31);
    assert.equal((await h.app.pushHooks.tick(now)).pushed, 1, "the snoozed reminder comes back");
    const m2 = push.got.at(-1);
    const done = await fetch(m2.payload.actionUrl + "?a=complete", { method: "POST" });
    assert.equal(done.status, 200);
    assert.equal((await h.api("GET", `/v1/tasks/${t.id}`)).json.status, "done");
    // a forged / altered action URL does nothing
    const forged = await fetch(m2.payload.actionUrl.replace(/.$/, c => (c === "A" ? "B" : "A")) + "?a=complete", { method: "POST" });
    assert.equal(forged.status, 404);
  });

  test("W10I-02b push service answers 410 Gone → the device is removed; unsubscribe; test push", async () => {
    await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("dev2"), label: "Laptop" } });
    assert.equal((await h.api("GET", "/v1/push")).json.subscriptions.length, 2);
    const ok = await h.api("POST", "/v1/push/test");
    assert.equal(ok.json.sent, 2);
    assert.equal(push.got.at(-1).payload.title, "Trellis");
    push.setMode(410);
    const gone = await h.api("POST", "/v1/push/test");
    assert.equal(gone.json.removed, 2);
    assert.equal((await h.api("GET", "/v1/push")).json.subscriptions.length, 0);
    push.setMode(201);
    await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("dev3") } });
    const del = await h.api("DELETE", "/v1/push/subscriptions", { body: { endpoint: push.subscription("dev3").endpoint } });
    assert.equal(del.json.removed, 1); assert.equal(del.json.subscriptions.length, 0);
  });

  test("W10I-03 outgoing webhooks: created / updated / completed events, HMAC signature, retries with back-off", async () => {
    const p = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: `${rx.base}/zap`, events: ["task.created", "task.completed", "task.updated"], label: "Zapier" }] } });
    assert.equal(p.status, 200);
    const hook = p.json.outgoing[0]; const secret = p.json.secrets[hook.id];
    assert.match(secret, /^whsec_/); assert.equal(JSON.stringify((await h.api("GET", "/v1/hooks")).json).includes(secret), false, "secret shown once");
    assert.equal(rx.got.length, 0, "turning hooks on doesn't replay existing tasks");
    now = new Date(2026, 10, 17, 9, 0);
    const t = (await h.api("POST", "/v1/tasks", { body: { input: "Draft the Q4 report #work" } })).json;
    await h.app.pushHooks.idle();
    const c = rx.got.at(-1);
    assert.equal(c.headers["x-trellis-event"], "task.created"); assert.equal(c.json.event, "task.created");
    assert.equal(c.json.task.id, t.id); assert.equal(c.json.task.title, "Draft the Q4 report"); assert.deepEqual(c.json.task.tags, ["work"]);
    const ts = c.headers["x-trellis-timestamp"];
    assert.equal(c.headers["x-trellis-signature"], "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${c.body}`).digest("hex"));
    now = new Date(2026, 10, 17, 9, 1);
    await h.api("PATCH", `/v1/tasks/${t.id}`, { body: { title: "Draft the Q4 report v2" } });
    await h.app.pushHooks.idle();
    assert.equal(rx.got.at(-1).json.event, "task.updated"); assert.equal(rx.got.at(-1).json.task.title, "Draft the Q4 report v2");
    // the receiver is down twice: the event waits and is retried (1 min, then 5 min)
    rx.failNext(2);
    now = new Date(2026, 10, 17, 9, 2);
    await h.api("POST", `/v1/tasks/${t.id}/complete`);
    await h.app.pushHooks.idle();
    const n0 = rx.got.length;
    assert.equal(rx.got.at(-1).json.event, "task.completed");
    assert.equal((await h.api("GET", "/v1/hooks")).json.queued, 1);
    await h.app.pushHooks.tick(new Date(2026, 10, 17, 9, 2, 30));
    assert.equal(rx.got.length, n0, "not retried before its time");
    await h.app.pushHooks.tick(new Date(2026, 10, 17, 9, 3, 1));
    assert.equal(rx.got.length, n0 + 1); // second attempt fails too → next in 5 min
    await h.app.pushHooks.tick(new Date(2026, 10, 17, 9, 8, 2));
    assert.equal(rx.got.length, n0 + 2);
    const v = (await h.api("GET", "/v1/hooks")).json;
    assert.equal(v.queued, 0); assert.equal(v.outgoing[0].lastStatus, 200);
    assert.equal(rx.got.at(-1).json.id, rx.got.at(-2).json.id, "retries carry the same delivery id");
    assert.deepEqual(v.deliveries.slice(0, 3).map(d => [d.attempt, d.ok]), [[3, true], [2, false], [1, false]]);
    // snapshot sync from a device also fires events (every write path goes through the store)
    now = new Date(2026, 10, 17, 9, 10);
    const put = await h.api("PUT", "/v1/data", { body: snap("phone", { dev1: task("dev1", "Captured on the phone", { updatedAt: now.getTime() - 1000, createdAt: now.getTime() - 1000 }) }) });
    assert.equal(put.status, 200);
    await h.app.pushHooks.idle();
    assert.equal(rx.got.at(-1).json.event, "task.created"); assert.equal(rx.got.at(-1).json.task.title, "Captured on the phone");
    const ping = await h.api("POST", "/v1/hooks/test", { body: { id: hook.id } });
    assert.equal(ping.json.ok, true); assert.equal(rx.got.at(-1).json.event, "ping");
    // private addresses need the operator allow-list
    const priv = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: "http://10.0.0.5/hook" }] } });
    assert.equal(priv.status, 400);
  });

  test("W10I-04 incoming webhooks (Zapier / Make JSON, IFTTT value1, form posts) create tasks; idempotent; revocable", async () => {
    const mk = await h.api("POST", "/v1/hooks/incoming", { body: { label: "Zapier" } });
    assert.equal(mk.status, 201); assert.match(mk.json.url, /\/hooks\/in\/thin_/);
    const url = mk.json.url;
    const j = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Pay the invoice tomorrow #finance", notes: "From Gmail", project: "Admin", priority: 3, id: "gmail-123" }) });
    assert.equal(j.status, 201); const jr = await j.json();
    const t = (await h.api("GET", `/v1/tasks/${jr.id}`)).json;
    assert.equal(t.title, "Pay the invoice"); assert.equal(t.notes, "From Gmail"); assert.equal(t.priority, 3); assert.ok(t.tags.includes("finance"));
    assert.ok(t.planned || t.due || t.start, "quick-add date read from the title");
    assert.equal((await h.api("GET", "/v1/projects")).json.projects.find(p => p.id === t.projectId).name, "Admin");
    const again = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Pay the invoice tomorrow", id: "gmail-123" }) });
    assert.equal(again.status, 200); assert.equal((await again.json()).replayed, true);
    const ifttt = await (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value1: "Water the plants", value2: "Kitchen and balcony", value3: "2026-11-20" }) })).json();
    const t2 = (await h.api("GET", `/v1/tasks/${ifttt.id}`)).json;
    assert.equal(t2.title, "Water the plants"); assert.equal(t2.notes, "Kitchen and balcony"); assert.equal(t2.due, "2026-11-20"); assert.equal(t2.status, "inbox");
    const form = await (await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "text=Buy+milk&tags=errands,home" })).json();
    assert.deepEqual((await h.api("GET", `/v1/tasks/${form.id}`)).json.tags.sort(), ["errands", "home"]);
    assert.equal((await fetch(url, { method: "POST", body: "" })).status, 400);
    const list = (await h.api("GET", "/v1/hooks")).json.incoming;
    assert.equal(list.length, 1); assert.equal(list[0].label, "Zapier");
    await h.api("DELETE", `/v1/hooks/incoming/${list[0].id}`);
    assert.equal((await fetch(url, { method: "POST", body: "x" })).status, 404);
    // API tokens (scoped) can't manage hooks
    const tok = (await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read"] } })).json;
    const sec = tok.token || tok.secret;
    if (sec) assert.equal((await h.api("GET", "/v1/hooks", { token: sec })).status, 403);
  });

  test("W10I-05 Slack daily digest through an incoming-webhook URL, at the chosen time, once a day", async () => {
    await h.api("POST", "/v1/tasks", { body: { title: "Renew the domain", props: { due: "2026-11-16" } } });
    const bad = await h.api("PATCH", "/v1/hooks", { body: { slack: { url: "http://hooks.slack.com/services/x", digest: true } } });
    assert.equal(bad.status, 400, "Slack URLs must be https (or allow-listed)");
    const ok = await h.api("PATCH", "/v1/hooks", { body: { slack: { url: `${rx.base}/services/T000/B000/XXX`, digest: true, time: "07:30" } } });
    assert.equal(ok.status, 200); assert.equal(ok.json.slack.configured, true);
    const n0 = rx.got.length;
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 7, 0));
    assert.equal(rx.got.filter(g => g.path.startsWith("/services/")).length, 0, "not before 07:30");
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 7, 31));
    const s = rx.got.slice(n0).filter(g => g.path.startsWith("/services/"));
    assert.equal(s.length, 1);
    assert.match(s[0].json.text, /overdue/); assert.match(s[0].json.text, /Renew the domain/);
    await h.app.pushHooks.tick(new Date(2026, 10, 18, 9, 0));
    assert.equal(rx.got.slice(n0).filter(g => g.path.startsWith("/services/")).length, 1, "once a day");
  });

  test("PLB-95 the Slack digest carries current cycles' progress and subscribed items updated in the last day (Plane gap 9)", async () => {
    const now = new Date(2026, 10, 18, 8, 0);
    const snap = { settings: { cycles: [{ id: "c1", name: "Sprint 9", start: "2026-11-16", end: "2026-11-29" }, { id: "c2", name: "Old", start: "2026-10-01", end: "2026-10-14" }] },
      tasks: { a: { id: "a", title: "Signup API", cycleId: "c1", status: "done" }, b: { id: "b", title: "Login page", cycleId: "c1", status: "next", subscribed: true, updatedAt: now.getTime() - 3600e3 }, c: { id: "c", title: "Stale", subscribed: true, updatedAt: now.getTime() - 3 * 864e5 } } };
    const text = h.app.pushHooks.slackText({ overdue: [], today: [] }, snap, "", now);
    assert.match(text, /Sprint 9: 1 of 2 done/); assert.doesNotMatch(text, /Old/);
    assert.match(text, /Updated \(subscribed\)\*\n• Login page/); assert.doesNotMatch(text, /Stale/);
  });

  test("W10I-06 plug-in download through the server (base64, SSRF-checked)", async () => {
    const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 0, 255, 254]);
    const srv = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/zip" }); res.end(zipBytes); });
    await new Promise(r => srv.listen(0, "127.0.0.1", r));
    try {
      const r = await h.api("POST", "/v1/plugins/fetch", { body: { url: `http://127.0.0.1:${srv.address().port}/p.zip` } });
      assert.equal(r.status, 200); assert.equal(r.json.contentType, "application/zip");
      assert.deepEqual(Buffer.from(r.json.base64, "base64"), zipBytes); assert.equal(r.json.size, zipBytes.length);
      assert.equal((await h.api("POST", "/v1/plugins/fetch", { body: { url: "http://10.1.2.3/p.zip" } })).status, 403);
      assert.equal((await h.api("POST", "/v1/plugins/fetch", { body: { url: "file:///etc/passwd" } })).status, 400);
    } finally { await new Promise(r => srv.close(r)); }
  });
});

module.exports = { fakePushService, TOKEN_A };
