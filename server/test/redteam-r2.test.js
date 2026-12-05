"use strict";
/* Red team round 2 (server) regressions, from the PoCs of SRV2-01..04:
   SRV2-01 a far-future snapshot savedAt froze CalDAV incremental sync (sync-token in the future)
   SRV2-02 a far-future tombstone deleted a record for good (beat every re-creation)
   SRV2-03 the record ceiling held per upload only, and data.json had no size budget
   SRV2-04 a capture-only token read any task through a captureId replay (also e-mail in / incoming webhook replays) */
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { startApp, snap, task, TOKEN_A } = require("./helpers");
const { mergeSnapshots, SKEW_MS } = require("../src/merge");

const FAR = 1e15; // year ~33658
const nsFile = h => path.join(h.dataDir, crypto.createHash("sha256").update(TOKEN_A).digest("hex"), "data.json");
const readStored = h => JSON.parse(fs.readFileSync(nsFile(h), "utf8"));
const writeStored = (h, s) => { fs.mkdirSync(path.dirname(nsFile(h)), { recursive: true }); fs.writeFileSync(nsFile(h), JSON.stringify(s)); };
const syncReport = tok => `<?xml version="1.0"?><d:sync-collection xmlns:d="DAV:"><d:sync-token>${tok || ""}</d:sync-token><d:prop><d:getetag/></d:prop></d:sync-collection>`;

describe("SRV2-01 future savedAt cannot freeze the CalDAV sync-token", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(() => h.close());
  const report = tok => fetch(h.base + "/dav/calendars/inbox/", { method: "REPORT", headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/xml", Depth: "1" }, body: syncReport(tok) }).then(async r => ({ status: r.status, text: await r.text() }));
  const tokenOf = text => (/<d:sync-token>([^<]*)<\/d:sync-token>/.exec(text) || [])[1];

  test("an uploaded far-future savedAt is clamped; the token stays at or before now; new tasks are reported", async () => {
    await h.api("POST", "/v1/tasks", { body: { title: "task before poison" } });
    const put = await h.api("PUT", "/v1/data", { body: snap("evil", {}, { savedAt: FAR }) });
    assert.equal(put.status, 200);
    assert.ok(put.json.clockSkewWarning, "the uploader is told its clock is off");
    assert.ok(readStored(h).savedAt <= Date.now() + SKEW_MS, "stored savedAt clamped");
    const first = await report("");
    assert.equal(first.status, 207);
    const tok = tokenOf(first.text);
    const since = +/\/sync\/(\d+)$/.exec(tok)[1];
    assert.ok(since <= Date.now(), `token ${since} is not in the future`);
    await new Promise(r => setTimeout(r, 5));
    const nt = await h.api("POST", "/v1/tasks", { body: { title: "NEW task created after a client synced" } });
    const next = await report(tok);
    assert.equal(next.status, 207);
    assert.ok(next.text.includes(`${nt.json.id}.ics`), "the incremental sync reports the new task");
  });

  test("a client already holding a far-future token gets DAV:valid-sync-token (full resync), not silence", async () => {
    const r = await report(`https://trellis.invalid/sync/${FAR}`);
    assert.equal(r.status, 403);
    assert.match(r.text, /valid-sync-token/);
  });

  test("savedAt stored before the fix is capped in the token and healed by the next merge", async () => {
    const s = readStored(h); s.savedAt = FAR; writeStored(h, s);
    const since = +/\/sync\/(\d+)</.exec((await report("")).text)[1];
    assert.ok(since <= Date.now(), "token capped at now");
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("dev", {}) })).status, 200);
    assert.ok(readStored(h).savedAt <= Date.now() + SKEW_MS, "healed on disk");
  });

  test("savedAt must be epoch ms", async () => {
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("dev", {}, { savedAt: { x: 1 } }) })).status, 400);
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("dev", {}, { savedAt: "not a date" }) })).status, 400);
    assert.equal((await h.api("PUT", "/v1/data", { body: snap("dev", {}, { tombstones: { a: "nope" } }) })).status, 400);
  });

  test("settings change stamps (settingsMeta) are clamped as well", async () => {
    await h.api("PUT", "/v1/data", { body: snap("evil", {}, { settings: { quickAddMode: "todoist" }, settingsMeta: { quickAddMode: FAR } }) });
    assert.ok(readStored(h).settingsMeta.quickAddMode <= Date.now() + SKEW_MS);
    await h.api("PUT", "/v1/data", { body: snap("dev", {}, { settings: { quickAddMode: "mindwtr" }, settingsMeta: { quickAddMode: Date.now() + 60000 } }) });
    assert.equal(readStored(h).settings.quickAddMode, "mindwtr", "a later honest change still wins");
  });
});

describe("SRV2-02 future tombstones are clamped and healed", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(() => h.close());
  const has = async id => Object.hasOwn((await h.api("GET", "/v1/data")).json.tasks, id);

  test("an attacker's far-future tombstone does not beat the victim's re-creation", async () => {
    const now = Date.now();
    await h.api("PUT", "/v1/data", { body: snap("victim", { keepme: task("keepme", "IMPORTANT live task", { createdAt: now, updatedAt: now }) }) });
    assert.ok(await has("keepme"));
    await h.api("PUT", "/v1/data", { body: snap("evil", {}, { savedAt: FAR, tombstones: { keepme: FAR } }) });
    const stored = readStored(h).tombstones.keepme;
    assert.ok(stored === undefined || stored <= Date.now() + SKEW_MS, "stored tombstone clamped");
    const now2 = Date.now() + 1;
    await h.api("PUT", "/v1/data", { body: snap("victim", { keepme: task("keepme", "restored", { createdAt: now2, updatedAt: now2 }) }) });
    assert.ok(await has("keepme"), "re-created record survives");
  });

  test("a far-future tombstone already on disk heals at the next merge", async () => {
    const s = readStored(h); delete s.tasks.keepme; s.tombstones = { keepme: FAR }; writeStored(h, s);
    const now = Date.now();
    await h.api("PUT", "/v1/data", { body: snap("victim", { keepme: task("keepme", "again", { createdAt: now, updatedAt: now }) }) });
    assert.ok(readStored(h).tombstones.keepme <= Date.now() + SKEW_MS, "healed");
    // a later re-creation (outside the delete window) certainly wins now
    const later = Date.now() + 60000;
    await h.api("PUT", "/v1/data", { body: snap("victim", { keepme: task("keepme", "again", { createdAt: later, updatedAt: later }) }) });
    assert.ok(await has("keepme"));
  });

  test("both merge engines clamp tombstones, savedAt and settings stamps", () => {
    const now = 1_800_000_000_000;
    for (const engine of ["trellis-app", "fallback"]) {
      const a = { format: "trellis-sync", version: 1, savedAt: FAR, tasks: {}, projects: {}, tombstones: { x: FAR }, settings: {}, settingsMeta: { k: FAR }, settingsTombstones: { k: { i: FAR } } };
      const b = { format: "trellis-sync", version: 1, savedAt: now, tasks: { x: task("x", "live", { createdAt: now - 1000, updatedAt: now + 60000 }) }, projects: {}, tombstones: {}, settings: {} };
      const { snapshot } = mergeSnapshots(a, b, { now, engine: engine === "fallback" ? "fallback" : undefined });
      assert.ok(snapshot.savedAt <= now + SKEW_MS, engine + " savedAt");
      assert.ok(!snapshot.tombstones.x || snapshot.tombstones.x <= now + SKEW_MS, engine + " tombstone");
      assert.ok(snapshot.tasks.x, engine + " live record kept against a clamped tombstone");
      if (snapshot.settingsMeta && snapshot.settingsMeta.k !== undefined) assert.ok(snapshot.settingsMeta.k <= now + SKEW_MS, engine + " settingsMeta");
      for (const m of Object.values(snapshot.settingsTombstones || {})) for (const v of Object.values(m)) assert.ok(v <= now + SKEW_MS, engine + " settingsTombstones");
    }
  });
});

describe("SRV2-03 record ceiling on the merged library, data.json size budget", () => {
  test("incremental uploads of distinct records can't pass TRELLIS_SYNC_MAX_ITEMS", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_MAX_ITEMS: "5" });
    try {
      const six = {}; for (let i = 0; i < 6; i++) six["x" + i] = task("x" + i, "t");
      assert.equal((await h.api("PUT", "/v1/data", { body: snap("d", six) })).status, 400);
      const statuses = [];
      for (const g of [0, 5, 10, 15]) {
        const ts = {}; for (let i = g; i < g + 5; i++) ts["t" + i] = task("t" + i, "t", { updatedAt: 1700000000000 + i, createdAt: 1700000000000 + i });
        statuses.push((await h.api("PUT", "/v1/data", { body: snap("d", ts) })).status);
      }
      assert.deepEqual(statuses, [200, 507, 507, 507]);
      assert.equal(Object.keys((await h.api("GET", "/v1/data")).json.tasks).length, 5);
      // re-uploading what is there (no growth) still works
      assert.equal((await h.api("PUT", "/v1/data", { body: snap("d", {}) })).status, 200);
    } finally { await h.close(); }
  });

  test("a write that would grow data.json past TRELLIS_SYNC_MAX_DATA_BYTES is refused (507); shrinking still works", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_MAX_DATA_BYTES: "20000" });
    try {
      const big = {}; for (let i = 0; i < 4; i++) big["b" + i] = task("b" + i, "t", { notes: "x".repeat(4000) });
      assert.equal((await h.api("PUT", "/v1/data", { body: snap("d", big) })).status, 200);
      const more = {}; for (let i = 4; i < 8; i++) more["b" + i] = task("b" + i, "t", { notes: "x".repeat(4000) });
      const r = await h.api("PUT", "/v1/data", { body: snap("d", more) });
      assert.equal(r.status, 507); assert.equal(r.json.maxDataBytes, 20000);
      assert.equal(Object.keys((await h.api("GET", "/v1/data")).json.tasks).length, 4, "nothing written");
      assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "y", props: { notes: "z".repeat(5000) } } })).status, 507, "REST creates are covered too");
      assert.ok(fs.statSync(nsFile(h)).size <= 20000);
      const del = await h.api("DELETE", "/v1/tasks/b0");
      assert.ok(del.status < 300, "deleting stays possible");
    } finally { await h.close(); }
  });

  test("default budget is set", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try { assert.equal(h.config.maxDataBytes, 100 * 1024 * 1024); } finally { await h.close(); }
  });
});

describe("SRV2-04 idempotency replays return no stored record to restricted callers", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(() => h.close());

  test("capture-only token: replaying an existing task id answers {replayed, id} only", async () => {
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "cap" } })).json.token;
    assert.equal((await h.api("GET", "/v1/tasks", { token: cap })).status, 403);
    const rid = (await h.api("POST", "/v1/tasks", { body: { title: "SECRET salary 999k", props: { notes: "confidential notes body" } } })).json.id;
    const r = await h.api("POST", "/v1/capture", { token: cap, body: { captureId: rid, text: "probe" } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { replayed: true, id: rid });
    assert.ok(!r.text.includes("SECRET") && !r.text.includes("confidential"));
    assert.equal((await h.api("GET", `/v1/tasks/${rid}`)).json.title, "SECRET salary 999k", "unchanged");
  });

  test("API token with only the capture scope gets the id only; the full token still gets the record", async () => {
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "cap", scopes: ["capture"] } })).json.token;
    const rid = (await h.api("POST", "/v1/tasks", { body: { title: "Private plan" } })).json.id;
    const r = await h.api("POST", "/v1/capture", { token: api, body: { captureId: rid, text: "probe" } });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { replayed: true, id: rid });
    const own = await h.api("POST", "/v1/capture", { body: { captureId: rid, text: "probe" } });
    assert.equal(own.status, 200); assert.equal(own.json.replayed, true); assert.equal(own.json.title, "Private plan");
  });

  test("incoming webhook replay answers without the task's title", async () => {
    const mk = await h.api("POST", "/v1/hooks/incoming", { body: { label: "zap" } });
    const url = /^https?:/.test(mk.json.url) ? mk.json.url : h.base + mk.json.url;
    const post = body => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const first = await post({ title: "Hook task", id: "ext-1" });
    assert.equal(first.status, 201);
    const id = (await first.json()).id;
    await h.api("PATCH", `/v1/tasks/${id}`, { body: { title: "Renamed by the owner: private" } });
    const again = await post({ title: "x", id: "ext-1" });
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), { ok: true, id, replayed: true });
  });

  test("e-mail-in replay answers without task data", async () => {
    const c = await h.api("POST", "/v1/email-in");
    const send = body => fetch(h.base + c.json.email.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const m = { Subject: "Dentist", TextBody: "Tuesday", From: "a@example.com", MessageID: "mid-r2" };
    assert.equal((await send(m)).status, 201);
    const again = await send(m);
    assert.equal(again.status, 200);
    const j = await again.json();
    assert.equal(j.replayed, true); assert.equal(j.title, undefined); assert.equal(j.notes, undefined);
  });
});
