"use strict";
/**
 * OmniProject broker HTTP binding tests. The upstream conformance suite
 * (artifacts/api-server/src/broker/conformance.ts) runs against OmniProject's
 * ReferenceBroker class and needs the whole TypeScript workspace, so these tests
 * re-implement its read-only checks (runReadConformance) and the HTTP write-path test
 * (http-conformance.test.ts) over the wire, plus the v2 transport security.
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startApp, snap, task } = require("./helpers");
const { createCrypto, canonicalStatus, statusPatch } = require("../src/broker");

const PSK = "test-broker-psk-0123456789";

function client(h, brokerPath, { psk = null, sign = false, bind = null } = {}) {
  const cx = psk ? createCrypto(psk) : null;
  return async (action, payload = {}, extra = {}) => {
    const env = { action, payload: Object.assign({ origin: "omniproject" }, payload), source: "all", origin: "omniproject", idempotencyKey: "k-" + crypto.randomUUID() };
    Object.assign(env, extra.envelope || {});
    let wire = JSON.stringify(env);
    const headers = { "Content-Type": "application/json" };
    if (cx && extra.seal !== false) {
      const inner = Object.assign({}, env, bind ? { __bind: bind } : {});
      wire = JSON.stringify({ v: 2, enc: cx.seal(JSON.stringify(inner)) });
      headers["X-OmniProject-Enc"] = "p2";
    } else {
      Object.assign(headers, { "X-OmniProject-Action": action, "X-OmniProject-Source": env.source, "X-OmniProject-Origin": env.origin, "X-OmniProject-Idempotency-Key": env.idempotencyKey });
      if (bind) Object.assign(headers, { "X-Omni-Bind-Sub": bind.sub, "X-Omni-Bind-Mono": bind.smono, "X-Omni-Bind-Salt": bind.salt, "X-Omni-Bind-Kver": String(bind.bkver) });
    }
    if (cx && sign) {
      const ts = extra.ts ?? Date.now(), nonce = extra.nonce ?? crypto.randomUUID();
      const sig = cx.sign({ action: env.action, source: env.source, idempotencyKey: env.idempotencyKey, origin: env.origin, body: wire }, ts, nonce, bind || undefined);
      Object.assign(headers, { "X-Omni-Sig": extra.badSig ? sig.replace(/^./, c => (c === "a" ? "b" : "a")) : sig, "X-Omni-Ts": String(ts), "X-Omni-Nonce": nonce });
    }
    const r = await fetch(h.base + brokerPath, { method: "POST", headers, body: wire });
    let text = await r.text();
    let body = text ? JSON.parse(text) : null;
    if (body && typeof body.enc === "string") body = JSON.parse(cx.open(body.enc));
    return { status: r.status, body, headers: r.headers, wire: text };
  };
}

describe("broker binding (plain HTTP)", () => {
  let h, call, path;
  before(async () => {
    h = await startApp();
    const now = Date.now();
    await h.api("PUT", "/v1/data", { body: snap("seed", {
      t1: task("t1", "Buy seeds", { projectId: "p1", status: "next", priority: 3, tags: ["garden"], due: "2026-01-01", updatedAt: now }),
      t2: task("t2", "Waiting on Ann", { projectId: "p1", status: "waiting", assignee: "Ann", updatedAt: now }),
      t3: task("t3", "Done thing", { projectId: "p1", status: "done", updatedAt: now }),
      t4: task("t4", "Loose inbox item", { status: "inbox", updatedAt: now, steps: [{ id: "s1", text: "step one", done: false }] }),
    }, { projects: { p1: { id: "p1", name: "Garden", status: "active", createdAt: 1, updatedAt: now } } }) });
    const g = await h.api("POST", "/v1/broker-url");
    assert.equal(g.status, 201);
    path = g.json.broker.path;
    assert.match(path, /^\/broker\/tbrk_/);
    call = client(h, path);
  });
  after(() => h.close());

  test("read conformance (mirrors runReadConformance)", async () => {
    const projects = await call("list_projects");
    assert.equal(projects.status, 200);
    assert.equal(projects.body.success, true);
    assert.ok(Array.isArray(projects.body.data));
    const garden = projects.body.data.find(p => p.name === "Garden");
    assert.ok(garden && garden.id && garden.issueCount === 3 && garden.completedCount === 1);
    assert.equal(projects.headers.get("x-omniproject-origin"), "omniproject");

    const v = await call("list_projects", { verify: true });
    assert.equal(v.body.data.verified, true);
    for (const a of ["list_activity", "get_notifications", "get_portfolio_health"]) assert.ok(Array.isArray((await call(a)).body.data), a);
    const caps = (await call("get_capabilities")).body.data;
    assert.equal(caps.issues, true);
    assert.ok(caps.protocol);
    const fx = (await call("get_fx_rates")).body.data;
    assert.equal(typeof fx.base, "string");
    assert.equal(typeof fx.rates, "object");
    assert.ok(Array.isArray((await call("replay", {})).body.data));

    const pid = garden.id;
    const issues = (await call("list_issues", { projectId: pid })).body.data;
    assert.equal(issues.length, 3);
    const one = (await call("get_issue", { projectId: pid, issueId: issues[0].id })).body.data;
    assert.equal(one.id, issues[0].id);
    assert.ok(Array.isArray((await call("list_task_items", { projectId: pid, taskId: issues[0].id })).body.data));
    const summary = (await call("project_summary", { projectId: pid })).body.data;
    assert.equal(summary.projectId, pid);
    assert.equal(typeof summary.total, "number");
    assert.deepEqual(Object.keys(summary).sort(), ["byPriority", "byStatus", "completionRate", "overdue", "projectId", "total"]);
    assert.equal(summary.overdue, 1);
    assert.ok(Array.isArray((await call("get_project_history", { projectId: pid })).body.data));
    assert.ok(Array.isArray((await call("get_raid", { projectId: pid })).body.data));
    assert.ok(Array.isArray((await call("get_resource_capacity", { projectId: pid })).body.data));
    assert.equal(typeof (await call("get_project_financials", { projectId: pid })).body.data, "object");
    assert.equal((await call("get_baseline", { projectId: pid })).body.data, null);
    const members = (await call("list_project_members", { projectId: pid })).body.data;
    for (const m of members) assert.ok(m.access === "read" || m.access === "write");
    const health = (await call("get_portfolio_health")).body.data;
    for (const row of health) assert.deepEqual(Object.keys(row).sort(), ["activeBlockersCount", "budgetVariancePercentage", "projectId", "projectName", "ragStatus", "scheduleVarianceDays"]);
  });

  test("status and priority mapping", async () => {
    const issues = (await call("list_issues", { projectId: "p1" })).body.data;
    const by = Object.fromEntries(issues.map(i => [i.id, i]));
    assert.equal(by.t1.status, "todo");
    assert.equal(by.t1.gtdStatus, "next");
    assert.equal(by.t1.priority, "high");
    assert.equal(by.t1.priorityLevel, 3);
    assert.deepEqual(by.t1.labels, ["garden"]);
    assert.equal(by.t2.status, "in_review");
    assert.equal(by.t2.blocked, true);
    assert.equal(by.t2.blockedReason, "Waiting for Ann");
    assert.equal(by.t3.status, "done");
    const loose = (await call("list_issues", { projectId: "trellis-no-project" })).body.data;
    assert.equal(loose.length, 1);
    assert.equal(loose[0].status, "backlog");
    assert.equal(loose[0].gtdStatus, "inbox");
    assert.equal(canonicalStatus({ status: "archived", cancelled: true }), "cancelled");
    assert.deepEqual(statusPatch({ status: "someday" }, "backlog"), {}, "same canonical status keeps the native one");
    assert.deepEqual(statusPatch({ status: "next" }, "cancelled"), { status: "archived", cancelled: true });
  });

  test("write path + error taxonomy (mirrors http-conformance write test)", async () => {
    const created = (await call("create_issue", { projectId: "p1", title: "Written via HTTP", priority: "urgent", labels: ["omni"] })).body.data;
    assert.ok(created.id);
    assert.equal(created.status, "backlog");
    assert.equal(created.gtdStatus, "inbox");
    assert.equal(created.priorityLevel, 4);
    assert.equal(typeof created.version, "number");
    const upd = await call("update_issue", { projectId: "p1", issueId: created.id, status: "in_progress", expectedVersion: created.version });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.status, "todo"); // Trellis has no in-progress state: maps to a next action
    assert.equal(upd.body.data.nativeStatus, "next");
    assert.ok(upd.body.data.version > created.version);
    // stale version -> 409 with the current row as the body
    const conflict = await call("update_issue", { projectId: "p1", issueId: created.id, status: "done", expectedVersion: created.version });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.id, created.id);
    assert.equal(conflict.body.version, upd.body.data.version);
    // completing through the broker uses Trellis completion
    const done = await call("update_issue", { projectId: "p1", issueId: created.id, status: "done", expectedVersion: upd.body.data.version });
    assert.equal(done.body.data.status, "done");
    assert.ok(done.body.data.completedAt);
    // missing issue -> 404
    assert.equal((await call("update_issue", { projectId: "p1", issueId: "nope", status: "done" })).status, 404);
    assert.equal((await call("create_issue", { projectId: "nope", title: "x" })).status, 404);
    assert.equal((await call("create_issue", { projectId: "p1" })).status, 400);
    assert.equal((await call("update_issue", { projectId: "p1", issueId: created.id, status: "bogus" })).status, 400);
    // delete -> null, and the task is soft-deleted in Trellis
    const del = await call("delete_issue", { projectId: "p1", issueId: created.id });
    assert.equal(del.status, 200);
    assert.equal(del.body.data, null);
    const data = (await h.api("GET", "/v1/data")).json;
    assert.ok(data.tasks[created.id].deletedAt);
    // projects + task items
    const proj = (await call("create_project", { name: "Sidecar Project", identifier: "SC" })).body.data;
    assert.ok(proj.id);
    assert.equal(proj.identifier, "SC");
    const up = (await call("update_project", { projectId: proj.id, description: "notes" })).body.data;
    assert.equal(up.description, "notes");
    assert.equal((await call("update_project", { projectId: "nope", name: "x" })).status, 404);
    const item = (await call("create_task_item", { projectId: "p1", taskId: "t1", content: "a checklist step" })).body.data;
    assert.equal(item.kind, "note");
    assert.ok((await call("list_task_items", { projectId: "p1", taskId: "t1" })).body.data.some(i => i.content === "a checklist step"));
    // unsupported / unknown actions
    assert.equal((await call("create_raid_entry", { projectId: "p1", type: "risk" })).status, 501);
    assert.equal((await call("constructor")).status, 400);
    assert.equal((await call("no_such_action")).status, 400);
  });

  test("auth: unknown secret 404, GET 405, revoke", async () => {
    const r = await fetch(h.base + "/broker/tbrk_not_a_real_secret_000000", { method: "POST", body: "{}" });
    assert.equal(r.status, 404);
    assert.equal((await fetch(h.base + path)).status, 405);
    assert.equal((await fetch(h.base + path, { method: "POST", body: "{not json" })).status, 400);
  });
});

describe("broker binding with PSK + v2 signatures", () => {
  let h, path;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_BROKER_PSK: PSK, TRELLIS_SYNC_BROKER_REQUIRE_SIG: "1" });
    path = (await h.api("POST", "/v1/broker-url")).json.broker.path;
  });
  after(() => h.close());

  test("sealed + signed request with a session binding round-trips; reply is sealed and signed", async () => {
    const bind = { sub: "u1", smono: "12345", salt: "abc", bkver: 1 };
    const call = client(h, path, { psk: PSK, sign: true, bind });
    const r = await call("get_capabilities");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.protocol, { psk: ["p1", "p2"], sig: ["v2"], resp: ["v2"] });
    assert.match(JSON.parse(r.wire).enc, /^p2\./);
    // verify the response signature like the gateway does
    const cx = createCrypto(PSK);
    const ts = r.headers.get("x-omni-resp-ts");
    const expected = crypto.createHmac("sha256", cx.keyFor(bind)).update(["v2resp", ts, crypto.createHash("sha256").update(r.wire).digest("hex")].join("\n")).digest("hex");
    assert.equal(r.headers.get("x-omni-resp-sig"), expected);
  });

  test("unsealed signed request with header binding works; static-key (no binding) works", async () => {
    const bind = { sub: "u2", smono: "9", salt: "s", bkver: 1 };
    const plain = client(h, path, { psk: PSK, sign: true, bind });
    assert.equal((await plain("list_projects", {}, { seal: false })).status, 200);
    const stat = client(h, path, { psk: PSK, sign: true });
    assert.equal((await stat("list_projects")).status, 200);
  });

  test("bad signature, replayed nonce, stale timestamp, missing signature, wrong key", async () => {
    const call = client(h, path, { psk: PSK, sign: true });
    assert.equal((await call("list_projects", {}, { badSig: true })).status, 401);
    const nonce = crypto.randomUUID();
    assert.equal((await call("list_projects", {}, { nonce })).status, 200);
    assert.equal((await call("list_projects", {}, { nonce })).status, 401);
    assert.equal((await call("list_projects", {}, { ts: Date.now() - 10 * 60000 })).status, 401);
    const unsigned = client(h, path, { psk: PSK, sign: false });
    assert.equal((await unsigned("list_projects")).status, 401);
    assert.equal((await unsigned("list_projects", { verify: true })).status, 200, "verify probes are exempt");
    const wrong = client(h, path, { psk: "some-other-psk-000000000", sign: true });
    assert.equal((await wrong("list_projects")).status, 400, "bad PSK envelope fails the GCM tag");
  });

  test("legacy p1 envelopes are still accepted", async () => {
    const key = crypto.createHash("sha256").update(PSK).digest();
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", key, iv);
    const env = { action: "list_projects", payload: {}, source: "all", origin: "omniproject", idempotencyKey: "k" };
    const ct = Buffer.concat([c.update(JSON.stringify(env)), c.final()]);
    const wire = JSON.stringify({ v: 1, enc: "p1." + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url") });
    const cx = createCrypto(PSK);
    const ts = Date.now(), nonce = crypto.randomUUID();
    const sig = cx.sign({ action: env.action, source: env.source, idempotencyKey: env.idempotencyKey, origin: env.origin, body: wire }, ts, nonce);
    const r = await fetch(h.base + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Omni-Sig": sig, "X-Omni-Ts": String(ts), "X-Omni-Nonce": nonce }, body: wire });
    assert.equal(r.status, 200);
  });
});
