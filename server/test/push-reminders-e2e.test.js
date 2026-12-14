"use strict";
/* Server Web Push uses each device's reminder preferences end to end (Mindwtr row 170, round-8 audit):
   "Due now" at a timed due date and "Due today" for a date-only task at the device's chosen time
   (server/src/push-reminders.js wired into server/src/w10-int.js pushReminders). */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { startApp } = require("./helpers");
const WP = require("../src/webpush");

function fakePushService() {
  const got = [];
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => {
    const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => {
      let payload = null;
      try { payload = JSON.parse(WP.decrypt(Buffer.concat(chunks), { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString("utf8")); } catch (e) { payload = { error: e.message }; }
      got.push({ path: req.url, payload }); res.writeHead(201); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => {
    const base = `http://127.0.0.1:${server.address().port}`;
    r({ got, subscription: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) });
  }));
}

let h, push, now;
before(async () => {
  push = await fakePushService();
  now = new Date(2026, 10, 17, 8, 0);
  h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" }, { clock: () => new Date(now) });
});
after(async () => { await h.close(); await push.close(); });

test("PRE-01 per-device prefs: date-only 'Due today' at the chosen time, 'Due now' at a timed due date, a device with due reminders off gets neither", async () => {
  const a = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("devA"), label: "A", prefs: { dateRem: { time: "09:00" } }, labels: { dueToday: "Heute fällig" } } });
  assert.equal(a.status, 201);
  const b = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("devB"), label: "B", prefs: { remindAtDue: false } } });
  assert.equal(b.status, 201);
  const timedTask = (await h.api("POST", "/v1/tasks", { body: { title: "Timed", props: { due: "2026-11-17T10:00" } } })).json;
  const dayTask = (await h.api("POST", "/v1/tasks", { body: { title: "Date only", props: { due: "2026-11-17" } } })).json;
  assert.ok(timedTask.id && dayTask.id);

  now = new Date(2026, 10, 17, 8, 59);
  assert.equal((await h.app.pushHooks.tick(now)).pushed, 0, "nothing before 09:00");

  now = new Date(2026, 10, 17, 9, 1);
  assert.equal((await h.app.pushHooks.tick(now)).pushed, 1, "the date-only task at device A's 09:00");
  const m1 = push.got.filter(g => g.payload && g.payload.taskId === dayTask.id);
  assert.equal(m1.length, 1); assert.equal(m1[0].path, "/push/devA", "only device A asked for date-only reminders");
  assert.equal(m1[0].payload.body, "Heute fällig", "the device's own label, no time for a date-only reminder");
  assert.equal((await h.app.pushHooks.tick(now)).pushed, 0, "each reminder once");

  now = new Date(2026, 10, 17, 10, 1);
  assert.equal((await h.app.pushHooks.tick(now)).pushed, 1, "'Due now' at the timed due date");
  const m2 = push.got.filter(g => g.payload && g.payload.taskId === timedTask.id);
  assert.equal(m2.length, 1); assert.equal(m2[0].path, "/push/devA", "device B turned due reminders off");
  assert.match(m2[0].payload.body, /^Due 10:00/);
  assert.equal(push.got.filter(g => g.path === "/push/devB").length, 0, "device B got nothing");
});

test("PRE-02 a subscription without prefs keeps the defaults: 'Due now' at a timed due date, no date-only reminders", async () => {
  const c = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("devC"), label: "C" } });
  assert.equal(c.status, 201);
  const t = (await h.api("POST", "/v1/tasks", { body: { title: "Later", props: { due: "2026-11-17T11:00" } } })).json;
  const d = (await h.api("POST", "/v1/tasks", { body: { title: "Tomorrow", props: { due: "2026-11-18" } } })).json;
  now = new Date(2026, 10, 17, 11, 1);
  await h.app.pushHooks.tick(now);
  assert.ok(push.got.some(g => g.path === "/push/devC" && g.payload.taskId === t.id), "device C gets 'Due now'");
  now = new Date(2026, 10, 18, 9, 1);
  await h.app.pushHooks.tick(now);
  assert.equal(push.got.filter(g => g.path === "/push/devC" && g.payload.taskId === d.id).length, 0, "no date-only reminder without the preference");
  assert.ok(push.got.some(g => g.path === "/push/devA" && g.payload.taskId === d.id), "device A still gets it at 09:00");
});

test("PRE-03 a device with an app lock (prefs.private) gets generic text in its own words and keeps Complete / Snooze; other devices still see the task", async () => {
  const p = await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("devP"), label: "P", prefs: { private: true }, labels: { private: "Du hast eine Erinnerung.", complete: "Erledigt" } } });
  assert.equal(p.status, 201);
  const t = (await h.api("POST", "/v1/tasks", { body: { title: "Secret appointment", props: { notes: "Room 12", due: "2026-11-19T12:00" } } })).json;
  now = new Date(2026, 10, 19, 12, 1);
  await h.app.pushHooks.tick(now);
  const mine = push.got.filter(g => g.path === "/push/devP" && g.payload.taskId === t.id);
  assert.equal(mine.length, 1);
  const m = mine[0].payload;
  assert.equal(m.title, "Trellis"); assert.equal(m.body, "Du hast eine Erinnerung."); assert.equal(m.private, true);
  assert.doesNotMatch(JSON.stringify(m), /Secret|Room 12/, "no task text anywhere in the payload");
  assert.match(m.actionUrl || "", /\/push\/action\//, "the action URL is still there"); assert.equal(m.labels.complete, "Erledigt");
  const other = push.got.find(g => g.path === "/push/devC" && g.payload.taskId === t.id);
  assert.ok(other && other.payload.title === "Secret appointment", "an unlocked device still gets the task title");
  // the lock removed: the device re-sends its subscription without private and gets the task text again
  await h.api("POST", "/v1/push/subscriptions", { body: { subscription: push.subscription("devP"), label: "P", prefs: {} } });
  const t2 = (await h.api("POST", "/v1/tasks", { body: { title: "Open again", props: { due: "2026-11-19T13:00" } } })).json;
  now = new Date(2026, 10, 19, 13, 1);
  await h.app.pushHooks.tick(now);
  const back = push.got.find(g => g.path === "/push/devP" && g.payload.taskId === t2.id);
  assert.ok(back && back.payload.title === "Open again" && !back.payload.private);
  // the action URL of the private push still completes the task
  const tok = m.actionUrl.split("/push/action/")[1];
  const r = await h.app.pushHooks.pushAction(tok, "complete");
  assert.equal(r.ok, true); assert.equal(r.id, t.id); assert.equal(r.status, "done");
});
