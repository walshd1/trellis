"use strict";
/* OmniProject hub (server/src/int-omniproject.js + app lib/omniproject-source.js, vendored). Local fakes only: a stand-in
   OmniProject gateway (test/fakes/omniproject-fake.js, shapes from OmniProject's own code) and a Slack incoming-webhook
   receiver on 127.0.0.1. No real service is contacted.
   QC-01 connect: the address and token are checked against the hub first; the token is write-only; connect / disconnect
         land in the audit log; the catalogue lists the hub's connectors (Jira, ServiceNow, SAP) and projects.
   QC-02 sync: only items assigned to one of the user's identities come in, as linked tasks with the tool's name ("Jira via
         OmniProject"), a link back and the due date, and nothing else of the item (no description: no second copy);
         closed upstream → completed here; unassigned items only when asked.
   QC-03 write-back: OmniProject's read-only API token is refused (403) and the error says so; with a write-capable
         credential the status goes back with origin "trellis" and the item's version (409 on a stale version).
   QC-04 notifications: due reminders go to the hub's ingest; a kind the hub routes to Slack is not posted again; a kind
         routed to e-mail only falls back to the account's own Slack webhook (unless Slack reminders are on there).
   QC-05 webhook: unsigned, wrongly signed, stale and replayed deliveries are refused; a genuine notification refreshes the
         source; webhook.test is accepted without a refresh; the address is a secret revoked on disconnect.
   QC-06 SSRF: a hub on a private address is refused unless the operator allows it.
   QC-07 the ingest secret stays with the address it was saved for: after the source's address is changed through the
         general PATCH /v1/integrations (which the connect route's own check does not see), nothing is sent to the new
         host; the secret has to be pasted again. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, snap, task } = require("./helpers");
const { startFake, startSlack } = require("./fakes/omniproject-fake");

const ME = "alex@example.org, Alex Doe";
describe("OmniProject hub", () => {
  let h, omni, slack, now = new Date(2026, 10, 18, 9, 0);
  before(async () => {
    omni = await startFake({ writeTokens: ["omni-write-token"] }); slack = await startSlack();
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_PUBLIC_URL: "https://tasks.example" }, { clock: () => new Date(now) });
  });
  after(async () => { await h.close(); await omni.close(); await slack.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  const linked = async () => (await tasks()).filter(t => t.ext && t.ext.system === "omniproject");
  const auditText = () => { try { return fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8"); } catch { return ""; } };

  test("QC-01 connect checks the hub, keeps the token write-only, audits, and lists connectors and projects", async () => {
    const types = (await h.api("GET", "/v1/integrations")).json.sourceTypes;
    assert.ok(types.includes("omniproject"), "omniproject is a source type");
    let r = await h.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: omni.base, token: "wrong-token", user: ME } });
    assert.equal(r.status, 400, r.text); assert.match(r.json.error, /OmniProject refused/);
    assert.equal((await h.api("GET", "/v1/integrations/omniproject")).json.source, null, "nothing saved after a refused check");
    assert.equal((await h.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: "ftp://x", token: "t", user: ME } })).status, 400);
    assert.equal((await h.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: omni.base, token: "omni-read-token" } })).status, 400, "who am I is needed");
    r = await h.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: omni.base + "/", token: "omni-read-token", user: ME } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.source.baseUrl, omni.base); assert.equal(r.json.source.hasToken, true);
    assert.deepEqual(r.json.catalogue.connectors.map(c => [c.id, c.name, c.projects]), [["jira", "Jira", 1], ["sap", "SAP", 1], ["servicenow", "ServiceNow", 1]]);
    assert.deepEqual(r.json.catalogue.projects.map(p => [p.id, p.via]), [["ENG", "Jira via OmniProject"], ["SUP", "ServiceNow via OmniProject"], ["FIN", "SAP via OmniProject"]]);
    for (const p of ["/v1/integrations", "/v1/integrations/omniproject"]) assert.equal((await h.api("GET", p)).text.includes("omni-read-token"), false, "token never returned: " + p);
    const cat = await h.api("GET", "/v1/integrations/omniproject/catalogue");
    assert.equal(cat.status, 200); assert.equal(cat.json.projects.length, 3);
    assert.ok(omni.calls.filter(c => c.path.startsWith("/api/")).every(c => c.method === "GET" || c.path === "/api/notifications/ingest"), "connect only reads");
    assert.match(auditText(), /"event":"integration\.connect".*"provider":"omniproject"/);
    assert.equal(auditText().includes("omni-read-token"), false, "the token never reaches the audit log");
  });

  test("QC-02 sync brings in my items as linked tasks with the tool's name and a link, nothing more", async () => {
    const r = await h.api("POST", "/v1/integrations/omniproject/sync", { body: {} });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.results[0].error, null, JSON.stringify(r.json.results));
    assert.equal(r.json.results[0].created, 3, "ENG-1, INC0012 and the GTD task tk1; not Sam's, not the closed one, not the unassigned one");
    const list = await linked();
    const by = Object.fromEntries(list.map(t => [t.ext.id, t]));
    assert.deepEqual(Object.keys(by).sort(), ["i:ENG:ENG-1", "i:SUP:INC0012", "t:tk1"]);
    const eng = by["i:ENG:ENG-1"];
    assert.equal(eng.title, "Fix login redirect"); assert.equal(eng.due, "2026-11-20");
    assert.equal(eng.notes, "Jira via OmniProject · Engineering");
    assert.equal(eng.links[0].url, "https://acme.atlassian.net/browse/ENG-1", "the tool's own link when the hub carries one");
    assert.equal(JSON.stringify(eng).includes("Secret internal detail"), false, "the description is not copied");
    assert.deepEqual(eng.tags, []);
    const sup = by["i:SUP:INC0012"];
    assert.equal(sup.notes, "ServiceNow via OmniProject · Support queue"); assert.equal(sup.links[0].url, `${omni.base}/projects/SUP`);
    assert.equal(by["t:tk1"].due, "2026-11-21");
    assert.ok((await h.api("GET", "/v1/projects")).json.projects.some(p => p.name === "OmniProject"), "tasks land in the OmniProject project");

    // closed upstream → completed here
    omni.st.issues.ENG[0].status = "done"; omni.st.issues.ENG[0].updatedAt = "2026-11-18T08:00:00.000Z";
    now = new Date(2026, 10, 18, 9, 5);
    const r2 = await h.api("POST", "/v1/integrations/omniproject/sync", { body: {} });
    assert.equal(r2.json.results[0].completed, 1);
    assert.equal((await linked()).find(t => t.ext.id === "i:ENG:ENG-1").status, "done");

    // unassigned items only when asked
    await h.api("POST", "/v1/integrations/omniproject/connect", { body: { includeUnassigned: true } });
    const r3 = await h.api("POST", "/v1/integrations/omniproject/sync", { body: {} });
    assert.equal(r3.json.results[0].created, 1); assert.ok((await linked()).some(t => t.ext.id === "i:FIN:WBS-7"));
    await h.api("POST", "/v1/integrations/omniproject/connect", { body: { includeUnassigned: false, projects: "ENG,SUP" } });
    assert.equal((await h.api("GET", "/v1/integrations/omniproject")).json.source.projects, "ENG,SUP");
  });

  test("QC-03 write-back: a read-only token is refused plainly; a write credential sends status, origin and version", async () => {
    await h.api("POST", "/v1/integrations/omniproject/connect", { body: { writeBack: true } });
    const sup = (await linked()).find(t => t.ext.id === "i:SUP:INC0012");
    now = new Date(2026, 10, 18, 9, 10);
    assert.equal((await h.api("POST", `/v1/tasks/${sup.id}/complete`)).status, 200);
    now = new Date(2026, 10, 18, 9, 15);
    const r = await h.api("POST", "/v1/integrations/omniproject/sync", { body: {} });
    assert.match(String(r.json.results[0].error), /read_only: .*read-only/, JSON.stringify(r.json.results));
    assert.equal(omni.st.issues.SUP[0].status, "todo", "nothing changed there");
    assert.ok(omni.calls.some(c => c.method === "PATCH" && c.path === "/api/projects/SUP/issues/INC0012"));

    await h.api("POST", "/v1/integrations/omniproject/connect", { body: { token: "omni-write-token" } });
    now = new Date(2026, 10, 18, 9, 20);
    const r2 = await h.api("POST", "/v1/integrations/omniproject/sync", { body: {} });
    assert.equal(r2.json.results[0].error, null, JSON.stringify(r2.json.results)); assert.equal(r2.json.results[0].closedRemote, 1);
    assert.equal(omni.st.issues.SUP[0].status, "done"); assert.equal(omni.st.issues.SUP[0].lastUpdatedBy, "trellis");
    const patch = omni.calls.filter(c => c.method === "PATCH").pop();
    assert.deepEqual(JSON.parse(patch.body), { status: "done", origin: "trellis" }, "no version for an item without one");
    // a stale version → 409 → a plain error
    const gx = { fetch: (u, i) => fetch(u, i) };
    const def = require("../vendor/sources.js").SOURCES.omniproject;
    await assert.rejects(def.close({ baseUrl: omni.base, token: "omni-write-token" }, { ref: { kind: "issue", projectId: "ENG", id: "ENG-2", version: 99 } }, gx), e => e.code === "conflict" && /changed in OmniProject/.test(e.message));
    await def.close({ baseUrl: omni.base, token: "omni-write-token" }, { ref: { kind: "task", id: "tk1" } }, gx);
    assert.equal(omni.st.tasks[0].status, "done", "GTD task: PATCH /api/tasks/tk1");
    await h.api("POST", "/v1/integrations/omniproject/connect", { body: { token: "omni-read-token", writeBack: false } });
  });

  test("QC-04 reminders go through the hub; Slack stands in only when the hub routes them to no chat", async () => {
    let r = await h.api("PATCH", "/v1/integrations/omniproject", { body: { notify: { on: true } } });
    assert.equal(r.status, 400, "the ingest secret comes first");
    assert.equal((await h.api("PATCH", "/v1/integrations/omniproject", { body: { notify: { kind: "Not A Kind!" } } })).status, 400);
    r = await h.api("PATCH", "/v1/integrations/omniproject", { body: { notify: { secret: "ingest-secret-123", on: true, target: "alex@example.org" } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.notify.hasSecret, true); assert.equal(r.text.includes("ingest-secret-123"), false, "secret write-only");
    assert.match(auditText(), /"provider":"omniproject-notify"/);
    // a task with a reminder that came due ten minutes ago, linked to an OmniProject item
    const cur = (await h.api("GET", "/v1/data")).json;
    const t1 = task("rem1", "Send the report", { reminders: [{ id: "r1", type: "abs", at: "2026-11-18T08:50" }], due: "2026-11-18", updatedAt: Date.now(), ext: { system: "omniproject", id: "i:ENG:ENG-1", ref: { kind: "issue", projectId: "ENG", id: "ENG-1" } } });
    const put = await h.api("PUT", "/v1/data", { body: Object.assign(snap("d1", Object.assign({}, cur.tasks, { rem1: t1 })), { projects: cur.projects }), headers: { "If-Match": (await h.api("GET", "/v1/data")).headers.get("etag") } });
    assert.ok(put.status < 300, put.text);
    now = new Date(2026, 10, 18, 9, 0);
    let out = await h.app.omni.tick(new Date(now));
    assert.equal(out.notified, 1);
    const n = omni.ingested.pop();
    assert.equal(n.notification.kind, "mention"); assert.equal(n.notification.title, "Reminder: Send the report");
    assert.equal(n.notification.issueId, "ENG-1"); assert.equal(n.notification.projectId, "ENG"); assert.deepEqual(n.target, { email: "alex@example.org" });
    assert.match(n.notification.id, /^trellis-[0-9a-f]{32}$/);
    assert.equal(slack.got.length, 0, "the hub routes mentions to Slack itself: no second post");
    assert.equal((await h.app.omni.tick(new Date(now))).notified, 0, "each reminder once");

    // a kind the hub sends by e-mail only → the account's own Slack webhook posts it
    await h.api("PATCH", "/v1/hooks", { body: { slack: { url: `${slack.base}/services/T0/B0/X` } } });
    await h.api("PATCH", "/v1/integrations/omniproject", { body: { notify: { kind: "due_soon" } } });
    const t = await h.api("POST", "/v1/integrations/omniproject/notify/test");
    assert.equal(t.status, 200, t.text); assert.equal(t.json.via, "omniproject+slack"); assert.deepEqual(t.json.dispatch.map(d => d.channel), ["email"]);
    assert.match(slack.got.pop().json.text, /Test notification from Trellis/);
    // Slack reminders already on in Automation → no fallback for reminders (they would be posted twice)
    await h.api("PATCH", "/v1/hooks", { body: { slack: { reminders: true } } });
    const cur2 = (await h.api("GET", "/v1/data"));
    const t2 = task("rem2", "Book the room", { reminders: [{ id: "r2", type: "abs", at: "2026-11-18T09:20" }], updatedAt: Date.now() });
    await h.api("PUT", "/v1/data", { body: Object.assign(snap("d1", Object.assign({}, cur2.json.tasks, { rem2: t2 })), { projects: cur2.json.projects }), headers: { "If-Match": cur2.headers.get("etag") } });
    now = new Date(2026, 10, 18, 9, 21);
    const before = slack.got.length;
    out = await h.app.omni.tick(new Date(now));
    assert.equal(out.notified, 1); assert.equal(omni.ingested.pop().notification.kind, "due_soon");
    assert.equal(slack.got.length, before, "Automation's Slack reminders already post it");
    await h.api("PATCH", "/v1/hooks", { body: { slack: { reminders: false } } });
  });

  test("QC-05 webhook: only genuine, fresh, first deliveries count; a notification refreshes the source", async () => {
    const mk = await h.api("POST", "/v1/integrations/omniproject/webhook");
    assert.equal(mk.status, 201); assert.match(mk.json.url, /^https:\/\/tasks\.example\/omni\/in\/tomni_/);
    const url = h.base + new URL(mk.json.url).pathname;
    const SECRET = "whsec-from-omniproject-abc123";
    await h.api("PATCH", "/v1/integrations/omniproject", { body: { webhookSecret: SECRET } });
    assert.equal((await h.api("GET", "/v1/integrations/omniproject")).text.includes(SECRET), false, "webhook secret write-only");
    const iso = d => d.toISOString();
    const data = { notification: { id: "n1", kind: "assignment", title: "You were assigned ENG-4", body: null, projectId: "ENG", issueId: "ENG-4", read: false, timestamp: iso(now) }, target: null, dispatch: [], severity: "info" };
    assert.equal((await omni.deliver(url, SECRET, "notification", data, { signWith: null, deliveredAt: iso(now) })).status, 401, "unsigned");
    assert.equal((await omni.deliver(url, SECRET, "notification", data, { signWith: "wrong", deliveredAt: iso(now) })).status, 401, "wrong secret");
    assert.equal((await omni.deliver(url, SECRET, "notification", data, { deliveredAt: iso(new Date(now.getTime() - 10 * 60000)) })).status, 400, "stale");
    assert.equal((await omni.deliver(h.base + "/omni/in/tomni_notarealsecret00000", SECRET, "notification", data, { deliveredAt: iso(now) })).status, 404);
    const t = await omni.deliver(url, SECRET, "webhook.test", { message: "Test event from OmniProject" }, { deliveredAt: iso(now) });
    assert.equal(t.status, 200); assert.equal(t.json.refresh, "no");
    // a new item assigned in Jira, announced by the hub → refreshed now
    omni.st.issues.ENG.push({ id: "ENG-4", projectId: "ENG", title: "Rotate the keys", status: "todo", priority: "high", assignee: "alex@example.org", labels: [], dueDate: null, source: "jira", version: 1, createdAt: iso(now), updatedAt: iso(now) });
    now = new Date(2026, 10, 18, 10, 0);
    const g = await omni.deliver(url, SECRET, "notification", data, { deliveredAt: iso(now) });
    assert.equal(g.status, 200, JSON.stringify(g.json)); assert.equal(g.json.refresh, "now");
    await h.app.omni.idle();
    assert.ok((await linked()).some(t => t.ext.id === "i:ENG:ENG-4"), "the refresh brought ENG-4 in");
    const again = await omni.deliver(url, SECRET, "notification", data, { deliveredAt: iso(now), deliveryId: g.deliveryId });
    assert.equal(again.json.replayed, true, "the same delivery id twice: ignored");
    // a second notification within a minute waits for the scheduler
    const soon = await omni.deliver(url, SECRET, "notification", data, { deliveredAt: iso(now) });
    assert.equal(soon.json.refresh, "soon");
    now = new Date(2026, 10, 18, 10, 2);
    assert.equal((await h.app.omni.tick(new Date(now))).refreshed, 1);
  });

  test("QC-07 the ingest secret is not sent to an address it was not saved for", async () => {
    const src = (await h.api("GET", "/v1/integrations")).json.sources.find(x => x.type === "omniproject");
    // another host (the Slack stand-in plays it) through the general sources route, with a token of the caller's own
    const moved = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: src.id, type: "omniproject", baseUrl: slack.base, token: "x" }] } });
    assert.equal(moved.status, 200, moved.text);
    const seen = slack.got.length, hub = omni.ingested.length;
    const t = await h.api("POST", "/v1/integrations/omniproject/notify/test");
    assert.equal(t.status, 200, t.text); assert.match(String(t.json.error), /saved for another OmniProject address/);
    assert.equal(slack.got.slice(seen).some(g => /ingest/.test(String(g.path || g.url || "")) || /ingest-secret-123/.test(JSON.stringify(g))), false, "nothing reached the new host");
    assert.equal(omni.ingested.length, hub);
    // back at its own address the old secret is still not used until it is pasted again there
    const back = await h.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: omni.base, token: "omni-read-token", user: ME } });
    assert.equal(back.status, 200, back.text);
    await h.api("PATCH", "/v1/integrations/omniproject", { body: { notify: { secret: "ingest-secret-123", on: true } } });
    const again = await h.api("POST", "/v1/integrations/omniproject/notify/test");
    assert.equal(again.json.error, null, again.text); assert.equal(omni.ingested.length, hub + 1, "pasted again for its address: delivered");
  });

  test("QC-06 a private hub address is refused without the allow-list; disconnect removes everything", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const r = await h2.api("POST", "/v1/integrations/omniproject/connect", { body: { baseUrl: omni.base, token: "omni-read-token", user: ME } });
      assert.equal(r.status, 400); assert.match(r.json.error, /private network/);
    } finally { await h2.close(); }
    const hookPath = new URL((await h.api("POST", "/v1/integrations/omniproject/webhook")).json.url).pathname;
    const d = await h.api("DELETE", "/v1/integrations/omniproject/connect");
    assert.equal(d.status, 200); assert.equal(d.json.source, null); assert.equal(d.json.notify.hasSecret, false); assert.equal(d.json.webhook.address, null);
    assert.equal((await h.api("POST", hookPath, { token: null, body: {} })).status, 404, "the webhook address is revoked");
    assert.equal((await h.api("GET", "/v1/integrations")).json.sources.some(s => s.type === "omniproject"), false);
    assert.match(auditText(), /"event":"integration\.disconnect"/);
    assert.equal(h.app.omni.verifySignature("", "sha256=" + "0".repeat(64), Buffer.from("x")), false, "no secret: nothing verifies");
  });
});
