"use strict";
/* Text from other systems arriving through the server keeps remote images and embeds inert (email-in.js inertImages), like
   e-mail in and one-way task sources: incoming webhooks (push-hooks.js hookIn) and capture (service.js capture). Review fix of
   the round 20 owner decision 5. Test ids INC-xx. */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

let h;
before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
after(async () => { await h.close(); });
const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
const BEACON = 'See ![pixel](https://track.example/p.gif) and <img src="https://track.example/q.gif"> <video src="https://track.example/v.mp4"></video>';
const inert = s => !/!\[|<img|<video/i.test(s) && /track\.example\/p\.gif/.test(s);

test("INC-01 an incoming webhook's notes keep their text but no live image or media tag", async () => {
  const hook = await h.api("POST", "/v1/hooks/incoming", { body: { label: "zap" } });
  const path = new URL(hook.json.url).pathname;
  const r = await fetch(h.base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "From Zapier", notes: BEACON }) });
  assert.ok(r.status < 300, "accepted: " + r.status);
  const t = (await tasks()).find(x => x.title === "From Zapier");
  assert.ok(t && inert(t.notes), "inert: " + (t && t.notes));
});

test("INC-02 captured text (capture token) keeps its text but no live image or media tag", async () => {
  const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "phone" } })).json.token;
  const r = await h.api("POST", "/v1/capture", { token: cap, headers: { "Content-Type": "text/plain" }, raw: "Captured thing\n" + BEACON });
  assert.ok(r.status < 300, "accepted: " + r.status);
  const t = (await tasks()).find(x => /Captured thing/.test(x.title));
  assert.ok(t && inert(t.notes), "inert: " + (t && t.notes));
});
