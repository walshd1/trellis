"use strict";
/* node test/d-integrations.test.js — deferred integrations (test ids DI-Uxx): Google two-way calendar sync outside claude.ai
   (js/calendar/google-calendar.js GCalDirect over GX.cal.run, PKCE sign-in) against the local fake Google OAuth + Calendar
   server (test/fixtures/fake-google.js), and the native capture intents' page side (js/platform/platform.js). No real network,
   no real accounts. */
const assert = require("node:assert");
const GX = require("../js/integrations/sources.js");
const GCalDirect = require("../js/calendar/google-calendar.js");
const createFakeGoogle = require("./fixtures/fake-google.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);

/** A tiny in-memory "app" for the calendar runner (as test/integrations-extra.test.js). */
function makeApp(tasks, projects) {
  const S = { tasks: Object.fromEntries(tasks.map(t => [t.id, Object.assign({ notes: "", status: "next", updatedAt: 1000 }, t)])), projects };
  let clock = 2000; let nid = 0;
  const apply = {
    get: id => S.tasks[id],
    patch: (id, p) => { Object.assign(S.tasks[id], p, { updatedAt: ++clock }); },
    setMap: (id, m) => { if (m) S.tasks[id].gxCal = m; else delete S.tasks[id].gxCal; },
    create: f => { const t = Object.assign({ id: "new" + (++nid), notes: "", status: "next", updatedAt: ++clock }, f); S.tasks[t.id] = t; return t; },
  };
  return { S, apply, list: () => Object.values(S.tasks) };
}
const NOW = new Date(2026, 10, 16, 10, 0);

/** Sign in against the fake: PKCE pair, authorize URL, follow the 302 by hand, exchange the code. → account fields */
async function signIn(g, extra = {}) {
  const p = await GX.pkcePair(); const redirectUri = "http://127.0.0.1/app/index.html";
  const url = GX.authUrl("google", { clientId: g.clientId, redirectUri, challenge: p.challenge, state: p.state, endpoint: g.base + "/o/oauth2/v2/auth" });
  const r = await fetch(url, { redirect: "manual" }); assert.strictEqual(r.status, 302, "authorize answers with a redirect");
  const back = new URL(r.headers.get("location")); assert.strictEqual(back.searchParams.get("state"), p.state, "state comes back");
  const tok = await GX.exchangeCode(fetch, "google", Object.assign({ clientId: g.clientId, code: back.searchParams.get("code"), verifier: p.verifier, redirectUri, tokenUrl: g.base + "/token" }, extra));
  return { url: new URL(url), tok, p, redirectUri };
}

test("DI-U01 PKCE sign-in with a client ID only: S256 challenge, offline access, the Calendar scope; a wrong verifier is refused", async () => {
  const g = await createFakeGoogle();
  try {
    const { url, tok } = await signIn(g);
    assert.strictEqual(url.searchParams.get("code_challenge_method"), "S256");
    assert.strictEqual(url.searchParams.get("access_type"), "offline");
    assert.strictEqual(url.searchParams.get("scope"), "https://www.googleapis.com/auth/calendar.events");
    assert.ok(!url.searchParams.has("client_secret"), "no secret in the browser's URL");
    assert.ok(/^at-/.test(tok.accessToken) && /^rt-/.test(tok.refreshToken) && tok.expiresAt > Date.now(), JSON.stringify(tok));
    assert.ok(!g.state.calls.some(c => /client_secret/.test(c.body)), "no client secret sent");
    // a stolen code is useless without the verifier
    const p2 = await GX.pkcePair();
    const r = await fetch(GX.authUrl("google", { clientId: g.clientId, redirectUri: "http://x/", challenge: p2.challenge, state: "s", endpoint: g.base + "/o/oauth2/v2/auth" }), { redirect: "manual" });
    const code = new URL(r.headers.get("location")).searchParams.get("code");
    await assert.rejects(GX.exchangeCode(fetch, "google", { clientId: g.clientId, code, verifier: "wrong-verifier", redirectUri: "http://x/", tokenUrl: g.base + "/token" }), e => /verifier/i.test(e.message));
  } finally { await g.close(); }
});

test("DI-U02 A Web client that needs a secret: the browser's direct exchange fails with Google's message (the sync server path is server/test)", async () => {
  const g = await createFakeGoogle({ requireSecret: true, clientSecret: "fake-secret" });
  try { await assert.rejects(signIn(g), e => /client_secret is missing/.test(e.message)); }
  finally { await g.close(); }
});

test("DI-U03 GX.cal.run over the Calendar API: tasks become events, an event edit comes back, a 401 refreshes once, completing removes the event", async () => {
  const g = await createFakeGoogle({ pageSize: 2 });
  try {
    const { tok } = await signIn(g);
    const cred = Object.assign({ clientId: g.clientId, tokenUrl: g.base + "/token" }, tok); const saved = [];
    const auth = GX.makeAuth(cred, { fetch, provider: "google", onUpdate: c => saved.push(c) });
    const adapter = GCalDirect.restAdapter({ fetch, auth, base: g.base + "/calendar/v3", calendarId: "", timeZone: "Europe/London" });
    const projects = { work: { id: "work", name: "Work", gxCalSync: true } };
    const app = makeApp([
      { id: "t1", title: "Write report", projectId: "work", start: "2026-11-17T10:00", estimate: 90 },
      { id: "t2", title: "Pay invoice", projectId: "work", due: "2026-11-18" },
      { id: "t3", title: "Plan week", projectId: "work", due: "2026-11-19" },
      { id: "t4", title: "Undated", projectId: "work" },
    ], projects);
    const run = () => GX.cal.run({ adapter, tasks: app.list(), projects, cfg: { on: true }, now: NOW, apply: app.apply });
    let r = await run();
    assert.strictEqual(r.created, 3, JSON.stringify(r)); assert.strictEqual(r.errors.length, 0, JSON.stringify(r.errors));
    const e1 = g.state.events.get(app.S.tasks.t1.gxCal.id), e2 = g.state.events.get(app.S.tasks.t2.gxCal.id);
    assert.strictEqual(e1.cal, "primary"); assert.strictEqual(e1.summary, "Write report");
    assert.deepStrictEqual(e1.start, { dateTime: "2026-11-17T10:00:00", timeZone: "Europe/London" }); assert.deepStrictEqual(e1.end, { dateTime: "2026-11-17T11:30:00", timeZone: "Europe/London" });
    assert.deepStrictEqual(e2.start, { date: "2026-11-18" }); assert.deepStrictEqual(e2.end, { date: "2026-11-19" }); assert.strictEqual(e2.transparency, "transparent");
    assert.match(e1.description, /trellis:task\/t1/);
    assert.ok(g.state.calls.filter(c => c.method === "POST" && /\/events/.test(c.path)).every(c => /sendUpdates=none/.test(c.search)), "no e-mails to guests");
    r = await run(); // nothing changed: three events listed over two pages, no writes
    assert.deepStrictEqual([r.created, r.updatedRemote, r.updatedLocal], [0, 0, 0], JSON.stringify(r));
    assert.ok(g.state.calls.some(c => /pageToken=2/.test(c.search)), "followed nextPageToken");
    // moved and renamed in Google Calendar → the task follows; the access token expired meanwhile → one refresh
    g.edit(e1.id, { summary: "Write the report", start: { dateTime: "2026-11-18T14:00:00", timeZone: "Europe/London" }, end: { dateTime: "2026-11-18T15:00:00", timeZone: "Europe/London" } });
    g.expireTokens();
    r = await run();
    assert.strictEqual(r.updatedLocal, 1, JSON.stringify(r));
    assert.strictEqual(app.S.tasks.t1.title, "Write the report"); assert.strictEqual(app.S.tasks.t1.start, "2026-11-18T14:00"); assert.strictEqual(app.S.tasks.t1.estimate, 60);
    assert.ok(saved.length >= 1 && saved[saved.length - 1].accessToken !== tok.accessToken, "refreshed token handed to onUpdate (stored like other account secrets)");
    // changed here → the event follows (PATCH)
    app.apply.patch("t2", { title: "Pay the invoice", updatedAt: Date.now() + 9e6 });
    r = await run(); assert.strictEqual(r.updatedRemote, 1, JSON.stringify(r)); assert.strictEqual(g.state.events.get(e2.id).summary, "Pay the invoice");
    // completed → its event is removed (DELETE); a second run finds nothing to remove
    app.apply.patch("t3", { status: "done" });
    r = await run(); assert.strictEqual(r.deletedRemote, 1, JSON.stringify(r));
    r = await run(); assert.strictEqual(r.deletedRemote, 0); assert.strictEqual(r.errors.length, 0, JSON.stringify(r.errors));
  } finally { await g.close(); }
});

test("DI-U04 A revoked refresh token surfaces as needs_reauth (the run stops instead of failing every task)", async () => {
  const g = await createFakeGoogle();
  try {
    const auth = GX.makeAuth({ clientId: g.clientId, tokenUrl: g.base + "/token", accessToken: "stale", refreshToken: "rt-revoked" }, { fetch, provider: "google" });
    const adapter = GCalDirect.restAdapter({ fetch, auth, base: g.base + "/calendar/v3" });
    await assert.rejects(GX.cal.run({ adapter, tasks: [], projects: {}, cfg: { on: true }, now: NOW, apply: makeApp([], {}).apply }), e => e && e.code === "needs_reauth");
  } finally { await g.close(); }
});

test("DI-U05 The account's token exchange can go through a proxy with extra headers (the sync server's /v1/oauth/google/token)", async () => {
  const g = await createFakeGoogle();
  try {
    const seen = []; const f = (url, o) => { seen.push({ url, headers: o.headers }); return fetch(url, o); };
    const auth = GX.makeAuth({ clientId: g.clientId, refreshToken: [...g.state.refresh.keys()][0] || "none" }, { fetch: f, provider: "google", via: async () => ({ tokenUrl: g.base + "/token", headers: { Authorization: "Bearer server-token" } }) });
    await assert.rejects(auth.token()); // no refresh token issued yet in this fake: refused, but through the proxy URL with the header
    assert.ok(seen.length === 1 && seen[0].url === g.base + "/token" && seen[0].headers.Authorization === "Bearer server-token", JSON.stringify(seen));
  } finally { await g.close(); }
});

test("DI-U06 Native capture intents, page side: trellis://capture?sheet=1 opens the capture sheet, ?voice=1 voice capture, text still adds", () => {
  const P = require("../js/platform/platform.js");
  const mode = s => P.captureMode(P.parseDeepLink(s));
  assert.strictEqual(mode("trellis://capture?sheet=1"), "sheet");
  assert.strictEqual(mode("trellis://capture?voice=1"), "voice");
  assert.strictEqual(mode("trellis://capture?voice=1&sheet=1"), "voice");
  assert.strictEqual(mode("trellis://capture?voice=0"), null);
  assert.strictEqual(mode("trellis://add?text=Buy%20milk&sheet=1"), null, "text present: it is added, no sheet");
  assert.strictEqual(mode("trellis://open?id=x"), null);
  assert.strictEqual(mode("trellis://go?route=inbox"), null);
});

test("DI-U07 Android Quick Settings tile and launcher shortcuts declared by setup-native.js point at those deep links", () => {
  const fs = require("node:fs"); const path = require("node:path");
  const { androidCaptureXml } = require("../../mobile/scripts/setup-native.js");
  const x = androidCaptureXml("app.trellis.tasks");
  assert.match(x.service, /android:name="\.TrellisCaptureTile"/); assert.match(x.service, /BIND_QUICK_SETTINGS_TILE/); assert.match(x.service, /action\.QS_TILE/);
  assert.match(x.meta, /android\.app\.shortcuts/);
  for (const d of ["trellis://capture?sheet=1", "trellis://capture?voice=1", "trellis://go?route=inbox"]) assert.ok(x.shortcuts.includes(`android:data="${d}"`), d);
  assert.ok(/android:targetClass="app\.trellis\.tasks\.MainActivity"/.test(x.shortcuts));
  for (const k of ["trellis_tile", "trellis_sc_new", "trellis_sc_voice", "trellis_sc_inbox"]) assert.ok(x.strings.includes(`name="${k}"`) && (x.service + x.shortcuts).includes("@string/" + k), k);
  const tile = fs.readFileSync(path.join(__dirname, "../../mobile/native/android/TrellisCaptureTile.java"), "utf8");
  assert.match(tile, /package __APP_ID__;/); assert.match(tile, /trellis:\/\/capture\?sheet=1/); assert.match(tile, /extends TileService/);
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("ok - " + name); }
    catch (e) { failed++; console.log("FAIL " + name + "\n  " + (e && e.stack || e)); }
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
