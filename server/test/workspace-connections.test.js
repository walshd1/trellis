"use strict";
/* Wave Q (builder qb): Microsoft 365 and Google Workspace connections held by the sync server (src/int-ws.js, src/int-m365.js,
   src/int-gws.js). Everything runs against local fakes (test/fakes/qb-*.js); never a real provider or real credentials.

   QBW-01  Microsoft connect: begin page sets the browser binding, PKCE S256 + state, client secret at the token endpoint,
           tokens stored server-side only (never in GET), account and features shown, audit line; replayed / unbound /
           expired states refused
   QBW-02  token refresh on expiry (and on a 401), rotated refresh token kept; invalid_grant → needs reauth
   QBW-03  Outlook calendar two-way: events for dated tasks (all-day / timed, time zone), delta paging, edits both ways,
           done → event deleted, deleted in Outlook → unlinked, expired delta token → full read again
   QBW-04  OneDrive / SharePoint links: sharing URL and driveId + itemId attach to a task; other hosts refused
   QBW-05  Graph change notifications: validation handshake only while subscribing, clientState checked, renewal, lifecycle
           event, push → the To Do task source pulls with the workspace token
   QBW-06  Teams / Google Chat: host checks, digest card / text, reminders once, addresses never returned
   QBW-07  Google connect: hd restriction, granted-scope subset, disconnect revokes and stops channels
   QBW-08  Drive links (drive.file): metadata when shared with the app, the link kept as given when not
   QBW-09  Gmail: starred mail → one Inbox task per thread, not again
   QBW-10  Calendar / Drive push channels: token, resource id, message numbers, renewal replaces and stops the old one
   QBW-11  routes: API tokens refused, not configured → 501, unknown hook secret → 404
   QBW-12  the begin link asks for the 6-digit code the requesting app shows; five wrong codes end the link
   QBW-13  a fault with a server file never shows its path in a sync's reply or saved last error
   Run: node --test server/test/workspace-connections.test.js */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startApp, TOKEN_A } = require("./helpers");
const { createFakeGraph } = require("./fakes/qb-graph");
const { createFakeGoogle } = require("./fakes/qb-google");
const { createFakeWebhook } = require("./fakes/qb-webhook");
const { checkChatUrl } = require("../src/int-ws");
const { fileIdFrom } = require("../src/int-gws");
const { sha256 } = require("../src/store");

let graph, google, hook, h;
const NS = sha256(TOKEN_A);
before(async () => {
  graph = await createFakeGraph(); google = await createFakeGoogle(); hook = await createFakeWebhook();
  h = await startApp({
    TRELLIS_SYNC_MS_CLIENT_ID: "ms-client", TRELLIS_SYNC_MS_CLIENT_SECRET: "ms-secret", TRELLIS_SYNC_MS_AUTHORITY: graph.base, TRELLIS_SYNC_MS_GRAPH_URL: graph.base + "/v1.0",
    TRELLIS_SYNC_GOOGLE_CLIENT_ID: "g-client", TRELLIS_SYNC_GOOGLE_CLIENT_SECRET: "g-secret", TRELLIS_SYNC_GOOGLE_TOKEN_URL: google.base + "/token", TRELLIS_SYNC_GOOGLE_AUTH_URL: google.base + "/auth", TRELLIS_SYNC_GOOGLE_API_URL: google.base,
    TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN: "example.edu", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1",
    TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0",
  });
  h.config.publicUrl = h.base; // the port is known only now; push notifications need the public address
});
after(async () => { await h.close(); await graph.close(); await google.close(); await hook.close(); });

const SS = require("../src/sealed-secrets");
const wsRaw = () => fs.readFileSync(path.join(h.dataDir, NS, "workspace.json"), "utf8");
// the stored tokens are sealed at rest (src/sealed-secrets.js): opened here with the server's key
const wsFile = () => SS.openFields(JSON.parse(wsRaw()), NS, SS.SEALED_FILES["workspace.json"].paths, SS.sealerFor(h.dataDir));
const auditLines = () => fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").trim().split("\n").map(l => JSON.parse(l));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(50); } throw new Error("timed out"); }
/** Connect a provider through the real begin / callback pages; fake approves the consent. → {begin, cb, auth} */
async function connect(provider, features, fake, extra = {}) {
  const r = await h.api("POST", `/v1/workspace/${provider}/connect`, { body: { features } });
  assert.equal(r.status, 200, r.text);
  const begin = await fetch(r.json.url + "&c=" + r.json.code, { redirect: "manual" });
  assert.equal(begin.status, 302);
  const cookie = /trellis-ws=([^;]+)/.exec(begin.headers.get("set-cookie"))[0];
  const auth = new URL(begin.headers.get("location"));
  const { code, state } = fake.codes.approve(auth.toString(), extra);
  const cb = await fetch(`${h.base}/oauth/ws/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`, { headers: { Cookie: cookie } });
  return { begin, cb, cbText: await cb.text(), auth, cookie, state, code };
}

test("QBW-01 Microsoft connect: PKCE, state bound to the browser, tokens kept on the server", async () => {
  const c = await connect("microsoft", ["calendar", "files", "todo"], graph);
  assert.equal(c.cb.status, 200, c.cbText);
  assert.match(c.cbText, /Microsoft 365 is connected as pat@contoso\.example/);
  assert.equal(c.cb.headers.get("content-security-policy"), "default-src 'none'");
  const q = c.auth.searchParams;
  assert.equal(c.auth.pathname, "/organizations/oauth2/v2.0/authorize");
  assert.equal(q.get("code_challenge_method"), "S256"); assert.ok(q.get("code_challenge").length >= 43);
  assert.equal(q.get("redirect_uri"), h.base + "/oauth/ws/callback");
  for (const s of ["offline_access", "Calendars.ReadWrite", "Files.Read.All", "Tasks.ReadWrite"]) assert.ok(q.get("scope").split(" ").includes(s), s);
  const v = await h.api("GET", "/v1/workspace");
  assert.equal(v.json.microsoft.connected, true);
  assert.deepEqual(v.json.microsoft.features, ["calendar", "files", "todo"]);
  assert.equal(v.json.microsoft.account.email, "pat@contoso.example");
  assert.equal(v.json.microsoft.account.tenantId, graph.tid);
  assert.ok(!/msat-|msrt-|ms-secret/.test(v.text), "no token or secret in the API answer");
  assert.match(wsFile().microsoft.refreshToken, /^msrt-/);
  assert.ok(!/msat-|msrt-/.test(wsRaw()), "the tokens are sealed in workspace.json");
  assert.ok(auditLines().some(l => l.event === "integration.connect" && l.provider === "microsoft" && l.result === "ok"));
  // the same state again: refused (one use)
  const again = await fetch(`${h.base}/oauth/ws/callback?code=x&state=${encodeURIComponent(c.state)}`, { headers: { Cookie: c.cookie } });
  assert.equal(again.status, 400);
  // a sign-in begun in another browser (no binding cookie) is refused, and the begin link works once only
  const r = await h.api("POST", "/v1/workspace/microsoft/connect", { body: { features: ["calendar"] } });
  const b1 = await fetch(r.json.url + "&c=" + r.json.code, { redirect: "manual" }); assert.equal(b1.status, 302);
  const b2 = await fetch(r.json.url + "&c=" + r.json.code, { redirect: "manual" }); assert.equal(b2.status, 400);
  const { code, state } = graph.codes.approve(b1.headers.get("location"));
  const noCookie = await fetch(`${h.base}/oauth/ws/callback?code=${code}&state=${state}`);
  assert.equal(noCookie.status, 400);
  assert.match(await noCookie.text(), /another browser/);
  const bad = await h.api("POST", "/v1/workspace/microsoft/connect", { body: { features: ["nope"] } });
  assert.equal(bad.status, 400);
});

test("QBW-02 token refresh: on expiry and on a 401; the rotated refresh token is kept", async () => {
  const before0 = wsFile().microsoft.refreshToken;
  graph.expireTokens(); // the stored access token is now refused (401) → one refresh, then the call again
  const r = await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://contoso.sharepoint.com/sites/team/Shared%20Documents/Budget.xlsx" } });
  assert.equal(r.status, 200, r.text);
  const after1 = wsFile().microsoft;
  assert.notEqual(after1.refreshToken, before0);
  assert.ok(graph.calls.some(c => c.startsWith("POST /organizations/oauth2/v2.0/token")));
  // a refresh token the provider no longer knows: the connection asks to be connected again
  const snap = fs.readFileSync(path.join(h.dataDir, NS, "workspace.json"), "utf8");
  const j = JSON.parse(snap); j.microsoft.refreshToken = "msrt-unknown"; j.microsoft.expiresAt = 0;
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(j));
  const r2 = await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://contoso.sharepoint.com/x.docx" } });
  assert.equal(r2.status, 409);
  assert.equal((await h.api("GET", "/v1/workspace")).json.microsoft.needsReauth, true);
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), snap); // back to the working connection
});

test("QBW-03 Outlook calendar two-way with delta queries", async () => {
  const mk = async (title, due, extra = {}) => (await h.api("POST", "/v1/tasks", { body: { title, props: Object.assign({ due }, extra) } })).json;
  const a = await mk("Submit report", "2026-12-10"), b = await mk("Call supplier", "2026-12-11T14:00", { estimate: 45 }), c = await mk("Book room", "2026-12-12");
  await mk("No date", null);
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar: { on: true, tz: "Not/AZone" } } } })).status, 400);
  for (const calendar of ["on", 1, true]) assert.equal((await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar } } })).status, 400, "not an object: " + JSON.stringify(calendar));
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar: { on: true, tz: "Europe/London" } } } })).status, 200);
  let s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.created, 3); assert.equal(s.json.error, null);
  assert.match(graph.lastDeltaPrefer, /outlook\.timezone="Europe\/London"/);
  const evs = [...graph.events.values()].filter(e => !e["@removed"]);
  const ea = evs.find(e => e.subject === "Submit report"), eb = evs.find(e => e.subject === "Call supplier");
  assert.equal(ea.isAllDay, true); assert.equal(ea.start.dateTime, "2026-12-10T00:00:00"); assert.equal(ea.end.dateTime, "2026-12-11T00:00:00");
  assert.equal(eb.isAllDay, false); assert.equal(eb.start.dateTime, "2026-12-11T14:00:00"); assert.equal(eb.end.dateTime, "2026-12-11T14:45:00");
  assert.equal(eb.start.timeZone, "Europe/London"); assert.deepEqual(eb.categories, ["Trellis"]); assert.equal(eb.showAs, "free");
  // a second run with nothing changed writes nothing (no echo of its own events)
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.deepEqual([s.json.created, s.json.updated, s.json.deleted, s.json.updatedTasks], [0, 0, 0, 0]);
  // moved and renamed in Outlook → the task follows
  graph.editEvent(eb.id, { subject: "Call supplier (moved)", start: { dateTime: "2026-12-14T09:30:00", timeZone: "Europe/London" }, end: { dateTime: "2026-12-14T10:15:00", timeZone: "Europe/London" } });
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.updatedTasks, 1);
  let tb = (await h.api("GET", "/v1/tasks/" + b.id)).json;
  assert.equal(tb.due, "2026-12-14T09:30"); assert.equal(tb.title, "Call supplier (moved)");
  assert.equal(s.json.updated, 0, "the pulled change is not pushed back");
  // changed here → the event follows
  await h.api("PATCH", "/v1/tasks/" + a.id, { body: { due: "2026-12-20" } });
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.updated, 1);
  assert.equal(graph.events.get(ea.id).start.dateTime, "2026-12-20T00:00:00");
  // done here → the event is deleted
  await h.api("PATCH", "/v1/tasks/" + a.id, { body: { status: "done" } });
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.deleted, 1);
  assert.ok(graph.events.get(ea.id)["@removed"]);
  // deleted in Outlook → unlinked, not created again until its due date changes
  const ec = evs.find(e => e.subject === "Book room");
  graph.removeEvent(ec.id);
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.unlinked, 1); assert.equal(s.json.created, 0);
  await h.api("PATCH", "/v1/tasks/" + c.id, { body: { due: "2026-12-13" } });
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.created, 1);
  // an expired delta token: read everything again, no duplicates
  const j = JSON.parse(fs.readFileSync(path.join(h.dataDir, NS, "workspace.json"), "utf8"));
  j.microsoft.calendar.deltaLink = graph.base + "/v1.0/me/calendarView/delta?$deltatoken=expired";
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(j));
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.equal(s.json.error, null); assert.equal(s.json.created, 0);
  // a nextLink pointing somewhere else is refused
  j.microsoft.calendar.deltaLink = "http://127.0.0.2:9/v1.0/me/calendarView/delta";
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(Object.assign(wsFile(), { microsoft: Object.assign(wsFile().microsoft, { calendar: Object.assign(wsFile().microsoft.calendar, { deltaLink: j.microsoft.calendar.deltaLink }) }) })));
  s = await h.api("POST", "/v1/workspace/microsoft/calendar/sync");
  assert.match(s.json.error, /another address/);
  tb = (await h.api("GET", "/v1/workspace")).json.microsoft.calendar;
  assert.match(tb.lastError, /another address/);
  await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar: { on: false } } } });
});

test("QBW-13 a fault with a server file reads \"internal error\" in a sync's reply and its saved last error, never the file's path", async () => {
  const real = h.app.service.mutate, file = path.join(h.dataDir, NS, "data.json");
  const { StateFileError } = require("../src/durable-file"), { reasonFor } = require("../src/http-util");
  const faults = [new StateFileError(file, "unexpected content", null), Object.assign(new Error(`EIO: i/o error, open '${file}'`), { code: "EIO", path: file })];
  const get = h.app.service.getPlain;
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar: { on: true } } } })).status, 200);
  for (const e of faults) {
    h.app.service.mutate = h.app.service.getPlain = async () => { throw e; };
    let cal; try { cal = await h.api("POST", "/v1/workspace/microsoft/calendar/sync"); } finally { h.app.service.mutate = real; h.app.service.getPlain = get; }
    assert.ok(!cal.text.includes(h.dataDir), "the reply names no file: " + cal.text); assert.match(cal.text, /internal error/);
    assert.ok(!(await h.api("GET", "/v1/workspace")).text.includes(h.dataDir), "nor does the saved last error");
    assert.equal(reasonFor(e), "internal error");
  }
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { microsoft: { calendar: { on: false } } } })).status, 200);
  assert.equal(reasonFor(new Error("Google answered 503")), "Google answered 503"); assert.equal(reasonFor(new Error("x".repeat(500))).length, 200); assert.equal(reasonFor("text"), "internal error");
});

test("QBW-04 OneDrive / SharePoint file links", async () => {
  const t = (await h.api("POST", "/v1/tasks", { body: { title: "Budget review" } })).json;
  const r = await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://contoso.sharepoint.com/sites/team/Shared%20Documents/Budget.xlsx?web=1", taskId: t.id } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.file.name, "Budget.xlsx"); assert.equal(r.json.file.driveId, "b!drive1");
  const task = (await h.api("GET", "/v1/tasks/" + t.id)).json;
  assert.deepEqual(task.links.map(l => [l.title, l.source]), [["Budget.xlsx", "onedrive"]]);
  assert.ok(graph.calls.some(c => c.includes("/v1.0/shares/u!")));
  const r2 = await h.api("POST", "/v1/workspace/microsoft/link", { body: { driveId: "b!drive1", itemId: "01ABC", taskId: t.id } });
  assert.equal(r2.json.file.name, "Plan.docx"); assert.equal(r2.json.task.links.length, 2);
  assert.equal((await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://example.com/file.docx" } })).status, 400);
  assert.equal((await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://contoso.sharepoint.com.evil.example/x" } })).status, 400);
  assert.equal((await h.api("POST", "/v1/workspace/microsoft/link", { body: { driveId: "../x", itemId: "1" } })).status, 400);
  assert.equal((await h.api("POST", "/v1/workspace/microsoft/link", { body: { url: "https://fabrikam.sharepoint.com/missing.docx" } })).status, 404);
});

test("QBW-05 Graph change notifications for To Do: handshake, clientState, renewal, push pulls the source", async () => {
  const src = await h.api("PATCH", "/v1/integrations", { body: { sources: [{ type: "mstodo", label: "To Do", baseUrl: graph.base + "/v1.0", auth: "workspace" }] } });
  assert.equal(src.status, 200, src.text);
  assert.equal(src.json.sources[0].auth, "workspace"); assert.equal(src.json.sources[0].hasToken, true);
  const r = await h.api("POST", "/v1/workspace/microsoft/subscriptions");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.created, 2);
  assert.ok(graph.validations.length >= 2 && graph.validations.every(v => v.status === 200 && v.ok && /^text\/plain/.test(v.type)));
  const subs = [...graph.subs.values()];
  assert.deepEqual(subs.map(s => s.resource).sort(), ["/me/todo/lists/L1/tasks", "/me/todo/lists/L2/tasks"]);
  assert.ok(subs.every(s => s.clientState.length >= 43 && s.notificationUrl.startsWith(h.base + "/hooks/ws/graph/tws_") && s.lifecycleNotificationUrl === s.notificationUrl));
  assert.ok(subs.every(s => Date.parse(s.expirationDateTime) - Date.now() > 47 * 3600e3));
  // a validation request outside a subscription being made is not answered
  const stray = await fetch(subs[0].notificationUrl + "?validationToken=abc", { method: "POST" });
  assert.equal(stray.status, 404);
  // a notification with the right clientState: 202, and the To Do source pulls with the workspace token
  const spy = []; const orig = h.app.eventStream.notify; h.app.eventStream.notify = (n, ev, d) => { spy.push([ev, d]); return orig(n, ev, d); };
  assert.equal(await graph.notify(subs[0].id), 202);
  await until(async () => (await h.api("GET", "/v1/tasks?query=venue")).json.tasks.length === 1, 8000);
  assert.ok(spy.some(([ev, d]) => ev === "integration" && d.provider === "microsoft-todo"));
  h.app.eventStream.notify = orig;
  // a wrong clientState, an unknown subscription: refused
  assert.equal(await graph.notify(subs[0].id, { clientState: "forged" }), 403);
  assert.equal(await graph.notify(subs[0].id, { subscriptionId: "sub-unknown" }), 403);
  const unknown = await fetch(h.base + "/hooks/ws/graph/tws_" + "x".repeat(32), { method: "POST", body: "{}" });
  assert.equal(unknown.status, 404);
  // renewal: less than a day left → PATCH, not a new subscription
  const j = wsFile(); j.microsoft.subs[0].expiresAt = new Date(Date.now() + 3600e3).toISOString();
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(j));
  const r2 = await h.api("POST", "/v1/workspace/microsoft/subscriptions");
  assert.deepEqual([r2.json.renewed, r2.json.kept, r2.json.created], [1, 1, 0]);
  assert.ok(Date.parse(graph.subs.get(j.microsoft.subs[0].id).expirationDateTime) - Date.now() > 47 * 3600e3);
  // the scheduler renews too
  const j2 = wsFile(); j2.microsoft.subs[1].expiresAt = new Date(Date.now() + 60e3).toISOString();
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(j2));
  const tk = await h.app.ws.tick();
  assert.equal(tk.subs, 1);
  // lifecycle: reauthorizationRequired → renewed
  const n0 = graph.calls.filter(c => c.startsWith("PATCH /v1.0/subscriptions/")).length;
  assert.equal(await graph.notify(subs[1].id, { lifecycleEvent: "reauthorizationRequired" }), 202);
  await until(() => graph.calls.filter(c => c.startsWith("PATCH /v1.0/subscriptions/")).length > n0);
});

test("QBW-06 Teams and Google Chat notifications", () => checkUrls());
function checkUrls() {
  assert.equal(checkChatUrl("teams", "https://contoso.webhook.office.com/webhookb2/abc"), "https://contoso.webhook.office.com/webhookb2/abc");
  assert.ok(checkChatUrl("teams", "https://prod-12.westeurope.logic.azure.com:443/workflows/x/triggers/manual/paths/invoke?sig=y"));
  assert.ok(checkChatUrl("teams", "https://default1.ab.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/x"));
  assert.ok(checkChatUrl("gchat", "https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t"));
  for (const [k, u] of [["teams", "http://contoso.webhook.office.com/x"], ["teams", "https://webhook.office.com.evil.example/x"], ["teams", "https://evil.example/x"], ["teams", "https://u:p@contoso.webhook.office.com/x"], ["gchat", "https://chat.googleapis.com/v1/users/x"], ["gchat", "https://chat.googleapis.com.evil.example/v1/spaces/x"], ["teams", "https://contoso.webhook.office.com:8443/x"], ["teams", "not a url"]])
    assert.throws(() => checkChatUrl(k, u), /webhook|https|password/, u);
}
test("QBW-06b digest and reminders posted to Teams / Chat, never returned", async () => {
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { notify: { teams: { url: "https://evil.example/hook" } } } })).status, 400);
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { notify: { teams: { digest: true } } } })).status, 400);
  let r = await h.api("PATCH", "/v1/workspace", { body: { notify: { teams: { url: hook.base + "/teams/abc?sig=secret1", reminders: true }, gchat: { url: hook.base + "/v1/spaces/S/messages?token=secret2" } } } });
  assert.equal(r.status, 200, r.text);
  assert.ok(!/secret1|secret2/.test(r.text)); assert.equal(r.json.notify.teams.configured, true); assert.equal(r.json.notify.teams.host, "127.0.0.1");
  await h.api("POST", "/v1/tasks", { body: { title: "Overdue thing", props: { due: "2020-01-01" } } });
  r = await h.api("POST", "/v1/workspace/notify/test", { body: { channel: "teams" } });
  assert.equal(r.json.ok, true, r.text);
  const card = hook.posts.at(-1);
  assert.equal(card.path, "/teams/abc?sig=secret1");
  assert.equal(card.body.attachments[0].contentType, "application/vnd.microsoft.card.adaptive");
  assert.equal(card.body.attachments[0].content.type, "AdaptiveCard");
  assert.ok(JSON.stringify(card.body).includes("Overdue thing"));
  r = await h.api("POST", "/v1/workspace/notify/test", { body: { channel: "gchat" } });
  assert.equal(r.json.ok, true);
  assert.match(hook.posts.at(-1).body.text, /^\*Trellis: \d+ overdue/);
  // a reminder due a minute ago: posted once by the scheduler
  const now = new Date(); const at = new Date(now.getTime() - 60000); const p2 = n => String(n).padStart(2, "0");
  const iso = `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}T${p2(at.getHours())}:${p2(at.getMinutes())}`;
  await h.api("POST", "/v1/tasks", { body: { title: "Ring the dentist", props: { reminders: [{ id: "r1", type: "abs", at: iso }] } } });
  const n0 = hook.posts.length;
  await h.app.ws.tick(now);
  const rem = hook.posts.slice(n0).filter(p => JSON.stringify(p.body).includes("Ring the dentist"));
  assert.equal(rem.length, 1);
  await h.app.ws.tick(now);
  assert.equal(hook.posts.slice(n0).filter(p => JSON.stringify(p.body).includes("Ring the dentist")).length, 1);
  // a receiver that fails: the error is shown
  hook.status = 500; r = await h.api("POST", "/v1/workspace/notify/test", { body: { channel: "teams" } }); hook.status = 200;
  assert.equal(r.json.ok, false); assert.equal((await h.api("GET", "/v1/workspace")).json.notify.teams.lastError, "HTTP 500");
  r = await h.api("PATCH", "/v1/workspace", { body: { notify: { teams: { url: "" } } } });
  assert.equal(r.json.notify.teams.configured, false); assert.equal(r.json.notify.teams.reminders, false);
  assert.ok(auditLines().some(l => l.event === "integration.notify" && l.change === "removed"));
});

test("QBW-14 PATCH /v1/workspace: each setting, a feature not asked for at connect, a part not connected, and what a refusal leaves", async () => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "qbw14-"));
  const a = await startApp({ TRELLIS_SYNC_DATA_DIR: dir, TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  try {
    const ns = require("node:crypto").createHash("sha256").update(TOKEN_A).digest("hex"), file = path.join(dir, ns, "workspace.json");
    const patch = async body => { const r = await a.api("PATCH", "/v1/workspace", { body }); return [r.status, r.status === 200 ? r.json : r.json.error]; };
    assert.match((await patch({ microsoft: { calendar: { on: true } } }))[1], /^connect Microsoft 365 first$/);
    assert.match((await patch({ google: { calendarWatch: { on: true } } }))[1], /^connect Google first$/);
    const account = features => ({ account: "a@example.com", features, accessToken: "", refreshToken: "", expiresAt: 0 });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ microsoft: Object.assign(account([]), { calendar: { on: false, map: {} } }), google: Object.assign(account([]), { gmail: { on: false, label: "STARRED", seen: [] }, calendarWatch: { on: false, calendarId: "primary" } }) }));
    for (const [body, error] of [
      [{ microsoft: { calendar: { on: true } } }, "connect Microsoft 365 again with the calendar permission"],
      [{ google: { gmail: { on: true } } }, "connect Google again with the Gmail permission"],
      [{ google: { calendarWatch: { on: true } } }, "connect Google again with the calendar permission"],
    ]) assert.deepEqual(await patch(body), [409, error]);
    assert.deepEqual(await patch({ google: { calendarWatch: { calendarId: "has space" } } }), [400, "calendarId must be a calendar id"]);
    let [st, v] = await patch({ microsoft: { calendar: { on: false, tz: "" } }, google: { gmail: { on: false, label: "" }, calendarWatch: { on: false, calendarId: "" } } });
    assert.equal(st, 200); assert.deepEqual([v.microsoft.calendar.tz, v.google.gmail.label], [null, "STARRED"]);
    [st, v] = await patch({ notify: { gchat: { url: "https://127.0.0.1/hook", digest: true, time: "07:05" } } });
    assert.equal(st, 200); assert.deepEqual([v.notify.gchat.digest, v.notify.gchat.reminders, v.notify.gchat.time, v.notify.teams.configured], [true, false, "07:05", false]);
    // a refusal late in the body saves nothing of it, and audits nothing
    const before = fs.readFileSync(file, "utf8");
    const [s2] = await patch({ microsoft: { calendar: { tz: "Europe/London" } }, notify: { gchat: { url: "" }, teams: { reminders: true } } });
    assert.equal(s2, 400); assert.equal(fs.readFileSync(file, "utf8"), before);
    [st, v] = await patch({ notify: { gchat: { url: "" } } });
    assert.deepEqual([st, v.notify.gchat.configured, v.notify.gchat.digest], [200, false, false], "removing the address turns the digest off");
  } finally { await a.close(); }
});

test("QBW-07 Google connect: hosted domain, granted scopes", async () => {
  google.userinfo.hd = "other.example";
  let c = await connect("google", ["drive", "gmail", "calendar"], google);
  assert.equal(c.cb.status, 403); assert.match(c.cbText, /Workspace domain/);
  assert.equal((await h.api("GET", "/v1/workspace")).json.google.connected, false);
  google.userinfo.hd = "example.edu";
  const q = c.auth.searchParams;
  assert.equal(q.get("hd"), "example.edu"); assert.equal(q.get("access_type"), "offline"); assert.equal(q.get("include_granted_scopes"), "true");
  assert.ok(q.get("scope").includes("https://www.googleapis.com/auth/gmail.metadata"));
  assert.ok(q.get("scope").includes("https://www.googleapis.com/auth/drive.file"));
  // the person unticked Gmail on the consent screen: that feature stays off
  google.scopeOverride = "openid email profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events.readonly";
  c = await connect("google", ["drive", "gmail", "calendar"], google);
  assert.equal(c.cb.status, 200, c.cbText);
  let v = (await h.api("GET", "/v1/workspace")).json.google;
  assert.deepEqual(v.features, ["drive", "calendar"]);
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { google: { gmail: { on: true } } } })).status, 409);
  google.scopeOverride = null;
  c = await connect("google", ["drive", "gmail", "calendar"], google);
  v = (await h.api("GET", "/v1/workspace")).json.google;
  assert.deepEqual(v.features, ["drive", "gmail", "calendar"]); assert.equal(v.account.domain, "example.edu");
  assert.ok(!/gat-|grt-|g-secret/.test(JSON.stringify(v)));
});

test("QBW-08 Drive links with drive.file", async () => {
  assert.equal(fileIdFrom("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit#gid=0"), "1AbCdEfGhIjKlMnOp");
  assert.equal(fileIdFrom("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp"), "1AbCdEfGhIjKlMnOp");
  assert.equal(fileIdFrom("https://drive.google.com/drive/folders/1ZyXwVuTsRqPoNm"), "1ZyXwVuTsRqPoNm");
  assert.equal(fileIdFrom("https://evil.example/file/d/1AbCdEfGhIjKlMnOp"), null);
  const t = (await h.api("POST", "/v1/tasks", { body: { title: "Roadmap review" } })).json;
  let r = await h.api("POST", "/v1/workspace/google/link", { body: { url: "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", taskId: t.id } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.file.name, "Roadmap"); assert.equal(r.json.file.meta, true);
  r = await h.api("POST", "/v1/workspace/google/link", { body: { url: "https://drive.google.com/file/d/1NotSharedWithApp0/view", taskId: t.id } });
  assert.equal(r.json.file.meta, false); assert.equal(r.json.file.url, "https://drive.google.com/file/d/1NotSharedWithApp0/view");
  const task = (await h.api("GET", "/v1/tasks/" + t.id)).json;
  assert.deepEqual(task.links.map(l => l.title), ["Roadmap", "Google Drive file"]);
  assert.equal((await h.api("POST", "/v1/workspace/google/link", { body: { url: "https://example.com/d/1AbCdEfGhIjKlMnOp" } })).status, 400);
  assert.equal(wsFile().google.driveLinks.length, 2);
});

test("QBW-09 Gmail: starred mail becomes Inbox tasks once per thread", async () => {
  assert.equal((await h.api("PATCH", "/v1/workspace", { body: { google: { gmail: { label: "bad label!" } } } })).status, 400);
  const l = await h.api("GET", "/v1/workspace/google/gmail/labels");
  assert.deepEqual(l.json.labels.map(x => x.id), ["STARRED", "Label_7"]);
  await h.api("PATCH", "/v1/workspace", { body: { google: { gmail: { on: true, label: "STARRED" } } } });
  let r = await h.api("POST", "/v1/workspace/google/gmail/import");
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.found, r.json.imported], [2, 1]);
  const t = (await h.api("GET", "/v1/tasks?query=contract")).json.tasks;
  assert.equal(t.length, 1);
  assert.equal(t[0].status, "inbox"); assert.match(t[0].notes, /From: Lee <lee@example\.edu>/);
  assert.equal(t[0].links[0].url, "https://mail.google.com/mail/u/0/#all/t1");
  r = await h.api("POST", "/v1/workspace/google/gmail/import");
  assert.equal(r.json.imported, 0);
  assert.ok(google.calls.some(c => c.includes("format=metadata")));
});

test("QBW-10 Calendar and Drive push channels", async () => {
  await h.api("PATCH", "/v1/workspace", { body: { google: { calendarWatch: { on: true, calendarId: "primary" } } } });
  let r = await h.api("POST", "/v1/workspace/google/watch");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.created, 3); // the calendar and the two linked Drive files
  const chans = [...google.channels.entries()];
  const [calId] = chans.find(([, c]) => c.kind === "calendar");
  const [drvId, drv] = chans.find(([, c]) => c.kind === "drive" && c.target === "1AbCdEfGhIjKlMnOp");
  assert.ok(chans.every(([, c]) => c.address.startsWith(h.base + "/hooks/ws/google/tws_") && c.token.length >= 43));
  assert.equal(await google.push(calId, "sync"), 200);
  const spy = []; const orig = h.app.eventStream.notify; h.app.eventStream.notify = (n, ev, d) => { spy.push([ev, d]); return orig(n, ev, d); };
  assert.equal(await google.push(calId, "exists"), 200);
  assert.ok(spy.some(([ev, d]) => ev === "integration" && d.provider === "google-calendar"));
  // a replayed message number: acknowledged, nothing done
  const n = spy.length;
  assert.equal(await google.push(calId, "exists", { "X-Goog-Message-Number": "1" }), 200);
  assert.equal(spy.length, n);
  h.app.eventStream.notify = orig;
  // wrong token, wrong resource id, unknown channel: refused
  assert.equal(await google.push(calId, "exists", { "X-Goog-Channel-Token": "forged" }), 404);
  assert.equal(await google.push(calId, "exists", { "X-Goog-Resource-ID": "res-other" }), 404);
  assert.equal(await google.push(calId, "exists", { "X-Goog-Channel-ID": "nope" }), 404);
  // the Drive file was renamed: its task links follow
  google.files.get("1AbCdEfGhIjKlMnOp").name = "Roadmap 2027";
  assert.equal(await google.push(drvId, "update"), 200);
  await until(async () => (await h.api("GET", "/v1/tasks?query=Roadmap%20review")).json.tasks[0].links[0].title === "Roadmap 2027");
  // renewal: a channel near its end is replaced, and the old one stopped
  const j = wsFile(); const old = j.google.channels.find(c => c.kind === "calendar"); old.expiresAt = new Date(Date.now() + 3600e3).toISOString();
  fs.writeFileSync(path.join(h.dataDir, NS, "workspace.json"), JSON.stringify(j));
  r = await h.api("POST", "/v1/workspace/google/watch");
  assert.deepEqual([r.json.created, r.json.stopped], [1, 1]);
  assert.ok(google.stopped.includes(old.id));
  assert.ok(drv);
});

test("QBW-12 the begin link alone connects nothing: the code the app shows has to be typed", async () => {
  // regression: whoever opened a link another library made, and approved the provider's consent, connected their own
  // account to that library; the page now asks for the code shown in the requesting app
  const r = await h.api("POST", "/v1/workspace/microsoft/connect", { body: { features: ["calendar"] } });
  assert.match(r.json.code, /^[0-9]{6}$/);
  const first = await fetch(r.json.url, { redirect: "manual" });
  assert.equal(first.status, 200); assert.equal(first.headers.get("location"), null); assert.ok(!/trellis-ws=[A-Za-z0-9_-]{8}/.test(first.headers.get("set-cookie") || ""), "no binding before the code");
  const html = await first.text();
  assert.match(html, /name="c"/); assert.match(html, /If someone sent you this link/); assert.ok(!html.includes(r.json.code), "the page never shows the code");
  assert.match(first.headers.get("content-security-policy"), /form-action 'self'/);
  const wrong = String((Number(r.json.code) + 1) % 1000000).padStart(6, "0");
  for (let i = 0; i < 4; i++) { const w = await fetch(r.json.url + "&c=" + wrong, { redirect: "manual" }); assert.equal(w.status, 400); assert.match(await w.text(), /not the one Trellis shows/); }
  const fifth = await fetch(r.json.url + "&c=" + wrong, { redirect: "manual" }); assert.equal(fifth.status, 400); assert.match(await fifth.text(), /Too many wrong codes/);
  const late = await fetch(r.json.url + "&c=" + r.json.code, { redirect: "manual" }); assert.equal(late.status, 400, "after five wrong codes the link is dead, the right code too");
});

test("QBW-13 over https the binding cookie is __Host-trellis-ws, and no other name is read", async () => {
  const was = h.config.publicUrl; h.config.publicUrl = "https://ws.example";
  try {
    const r = await h.api("POST", "/v1/workspace/microsoft/connect", { body: { features: ["calendar"] } });
    const local = u => h.base + new URL(u).pathname + new URL(u).search;
    const b = await fetch(local(r.json.url) + "&c=" + r.json.code, { redirect: "manual" }); assert.equal(b.status, 302);
    assert.match(b.headers.get("set-cookie"), /^__Host-trellis-ws=[A-Za-z0-9_-]{20,}; Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=600$/);
    const value = /=([^;]+)/.exec(b.headers.get("set-cookie"))[1];
    const { code, state } = graph.codes.approve(b.headers.get("location"));
    // the same value under the unprefixed name (which a sibling host could have set): refused
    const tossed = await fetch(`${h.base}/oauth/ws/callback?code=${code}&state=${state}`, { headers: { Cookie: "trellis-ws=" + value } });
    assert.equal(tossed.status, 400); assert.match(await tossed.text(), /another browser/);
  } finally { h.config.publicUrl = was; }
});

test("QBW-11 routes: API tokens refused, unconfigured provider, disconnect", async () => {
  const tok = await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "write"] } });
  assert.equal(tok.status, 201, tok.text);
  assert.equal((await h.api("GET", "/v1/workspace", { token: tok.json.token })).status, 403);
  // disconnect Google: token revoked, channels stopped, audit line
  const chans = [...google.channels.keys()];
  let r = await h.api("DELETE", "/v1/workspace/google");
  assert.equal(r.status, 200); assert.equal(r.json.google.connected, false);
  assert.ok(google.revoked.some(t => /^grt-/.test(t)));
  assert.ok(chans.every(id => google.stopped.includes(id)));
  assert.ok(auditLines().some(l => l.event === "integration.disconnect" && l.provider === "google"));
  r = await h.api("DELETE", "/v1/workspace/microsoft");
  assert.equal(r.json.microsoft.connected, false);
  assert.equal(graph.subs.size, 0);
  assert.equal(wsFile().hookSecret, "");
  const h2 = await startApp({});
  try { assert.equal((await h2.api("POST", "/v1/workspace/microsoft/connect", { body: {} })).status, 501); assert.equal((await h2.api("GET", "/v1/workspace")).json.available.microsoft, false); }
  finally { await h2.close(); }
});
