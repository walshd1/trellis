/* W6D.serverJSON (js/calendar/ics-fetch.js): the one JSON call to the user's sync server that js/platform/web-push-settings.js
 * (W10IUI._h.api) and js/integrations/issue-providers.js (W12U.worklogViaServer) each had a copy of.
 *   SJ-01 web-push-settings.js api: the same requests (URL, method, headers, body) and the same results and refusals as its
 *         own copy had: no server, an unreachable server, a 404 without an error, an error answer, an answer that is not
 *         JSON, an explicit server (s0)
 *   SJ-02 issue-providers.js worklog through the server: the same requests, results and refusals as before
 *   SJ-03 the token goes to the server's own origin only: a path that would leave it is refused before any request, as an
 *         unreachable server ("x", "@evil.test", ".evil.test", undefined; "//x" stays on the server)
 *   SJ-04 an answer read through lib/inbound.js (issue-providers.js): over 16 MiB or deeper than 64 levels reads as null
 * SJ-01 and SJ-02 are characterisation tests: reference() holds the two copies exactly as written before the change
 * (commit 9a676cc2); both sides get the same fake fetch and answers. The files load in a vm whose unknown globals are
 * inert stubs. Run: node app/test/server-json.test.js */
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const APP = path.join(__dirname, "..");
const TrellisInbound = require("../lib/inbound.js");
const LX = (k, fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, x) => (v && v[x] != null ? String(v[x]) : m));
const LXP = p => (k, fb, v) => LX(p + k, fb, v);

/** A vm global where every name the test does not give is an inert stub (a function returning itself). */
function sandbox(given) {
  const stub = () => { const f = function () { return p; }; const p = new Proxy(f, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : p), apply: () => p, construct: () => p }); return p; };
  const base = Object.assign({ console, Object, Array, JSON, Promise, String, Number, Boolean, Math, Date, Error, TypeError, Map, Set, WeakMap, URL, RegExp, Symbol, Proxy, Reflect, encodeURIComponent, structuredClone }, given);
  const sb = new Proxy(base, { has: () => true, get: (t, k) => (k in t ? t[k] : (t[k] = stub())) });
  base.window = sb; base.globalThis = sb; base.self = sb;
  return { ctx: vm.createContext(sb), g: base };
}
/** Load the files into one sandbox. */
function load(files, given) {
  const { ctx, g } = sandbox(Object.assign({ LX, LXP, TrellisInbound, document: {}, W6D: { _h: { META: () => ({ get: () => ({}) }) }, icsVia: {} }, W12U: {} }, given));
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(APP, f), "utf8"), ctx, { filename: f });
  return g;
}

/** The two copies as they were (verbatim), around the same stubs. */
function reference(env) {
  const { W, IT, UI10, syncServer, SERVER_ONLY, T } = env;
  const window = { fetch: env.fetch };
  const server = async () => W.test.server || null;
  const web = (() => {
  async function api(method, path, body, s0) {
    const s = s0 || await server(); if (!s) throw { code: "no_server" };
    const f = W.fetch || (typeof fetch === "function" ? fetch.bind(window) : null);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server doesn't support this yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }
    return api;
  })();
  const issue = (() => {
  async function api(method, path, body) {
    const s = await syncServer(); if (!s) throw { code: "needs_server" };
    const f = UI10().fetch || fetch.bind(window);
    let r; try { r = await f(s.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + s.token, Accept: "application/json" }, body !== undefined ? { "Content-Type": "application/json" } : {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw { code: "server_unavailable", message: IT("srvDown", "Your Trellis Sync server couldn't be reached.") }; }
    let j = null; try { j = TrellisInbound.json("server.api", await r.text(), { type: "any" }, { maxBytes: 16777216, maxDepth: 64 }) ?? null; } catch (e) { j = null; } // inbound boundary (lib/inbound.js)
    if (!r.ok) throw { status: r.status, message: r.status === 404 && !(j && j.error) ? IT("srvOld", "Your Trellis Sync server can't upload worklogs yet; update it.") : (j && j.error) || "HTTP " + r.status };
    return j;
  }
  /** The source on the server (sent once with its token, like js/integrations/tracker-sources.js serverRunner), then the worklog through it. */
  async function worklogViaServer(src, ref, day, seconds, comment) {
    const s = await syncServer();
    if (!s) throw { code: "needs_server", message: IT("wlNeedsServer", "{name} doesn't accept requests from a web page. Connect a Trellis Sync server (Settings → Sync) to upload worklogs through it, or use the Trellis desktop app.", { name: SERVER_ONLY[src.type] || src.type }) };
    const cur = await api("GET", "/v1/integrations");
    if (!((cur && cur.sources) || []).some(x => x.id === src.id && x.hasToken)) {
      const mine = { id: src.id, type: src.type, baseUrl: src.baseUrl || undefined, user: src.user || undefined, projectName: src.projectName || undefined, writeBack: !!src.writeBack };
      if (src.token) mine.token = src.token;
      const others = ((cur && cur.sources) || []).filter(x => x.id !== src.id).map(x => ({ id: x.id, type: x.type }));
      await api("PATCH", "/v1/integrations", { sources: others.concat([mine]) });
    }
    const r = await api("POST", "/v1/integrations/sources/worklog", { id: src.id, ref, day, seconds, comment: String(comment || "").slice(0, 255) });
    T.lastWorklog = { id: src.id, day, seconds, viaServer: true };
    return r;
  }
    return worklogViaServer;
  })();
  return { web, issue };
}

/* ---------- a fake server: answers by path, records every request ---------- */
const ANSWERS = {
  ok: () => ({ status: 200, text: JSON.stringify({ id: "s1", subscriptions: [], sources: [{ id: "j1", type: "jira", hasToken: true }] }) }),
  created: () => ({ status: 201, text: "{\"ok\":true}" }),
  empty: () => ({ status: 200, text: "" }),
  notjson: () => ({ status: 200, text: "<html>proxy</html>" }),
  old404: () => ({ status: 404, text: "Not Found" }),
  err404: () => ({ status: 404, text: JSON.stringify({ error: "no such source" }) }),
  err500: () => ({ status: 500, text: JSON.stringify({ error: "boom", code: "x" }) }),
  bare500: () => ({ status: 502, text: "" }),
  down: () => { throw new TypeError("Failed to fetch"); },
};
function fakeFetch(kind, log) {
  return async (url, init) => {
    log.push([url, init.method, JSON.parse(JSON.stringify(init.headers)), init.body === undefined ? "(none)" : init.body]);
    const a = ANSWERS[kind]();
    return { ok: a.status >= 200 && a.status < 300, status: a.status, text: async () => a.text, json: async () => JSON.parse(a.text) };
  };
}
/** The outcome of a promise as data: ["ok", value] or ["throw", error as plain data]. */
const outcome = p => p.then(v => ["ok", JSON.parse(JSON.stringify(v === undefined ? "(undefined)" : v))], e => ["throw", JSON.parse(JSON.stringify(e instanceof Error ? { error: e.message } : e))]);

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };
const SRV = { base: "https://sync.test", token: "tok-1" };
const SRV2 = { base: "https://other.test/prefix", token: "tok-2" };
const BODIES = [undefined, { subscription: { endpoint: "https://push.test/1" }, prefs: { a: true } }, [], null, "text", 0];

(async () => {
  await ok("SJ-01 web-push-settings.js api: same requests, results and refusals", async () => {
    let cases = 0;
    for (const kind of Object.keys(ANSWERS)) for (const srv of [SRV, null]) for (const s0 of [undefined, SRV2]) for (const body of BODIES) {
      const logA = [], logB = [];
      const g = load(["js/calendar/ics-fetch.js", "js/platform/web-push-settings.js"], {});
      const H = g.W10IUI; assert.ok(H && H._h && typeof H._h.api === "function", "W10IUI._h.api");
      H.test.server = srv; H.fetch = fakeFetch(kind, logB);
      const W = { test: { server: srv }, fetch: fakeFetch(kind, logA) };
      const ref = reference({ W, IT: LXP("w10i."), UI10: () => ({}), syncServer: async () => null, SERVER_ONLY: {}, T: {} });
      const want = await outcome(ref.web("POST", "/v1/push/subscriptions", body, s0));
      const got = await outcome(H._h.api("POST", "/v1/push/subscriptions", body, s0));
      assert.deepEqual(got, want, `${kind} ${!!srv} ${!!s0} ${JSON.stringify(body)}`);
      assert.deepEqual(logB, logA, "the same requests");
      cases++;
    }
    assert.ok(cases > 100);
  });

  await ok("SJ-02 issue-providers.js worklog through the server: same requests, results and refusals", async () => {
    const srcs = [{ id: "j1", type: "jira", token: "jt" }, { id: "j2", type: "openproject", baseUrl: "https://op.test", user: "u", projectName: "P", writeBack: true }];
    for (const kind of Object.keys(ANSWERS)) for (const srv of [SRV, null]) for (const src of srcs) {
      const logA = [], logB = [];
      const g = load(["js/calendar/ics-fetch.js", "js/integrations/issue-providers.js"], { W10IUI: { test: { server: srv }, fetch: fakeFetch(kind, logB) } });
      assert.equal(typeof g.W12U.worklogViaServer, "function");
      const ref = reference({ W: { test: {} }, IT: LXP("w12u."), UI10: () => ({ test: { server: srv }, fetch: fakeFetch(kind, logA) }), syncServer: async () => srv, SERVER_ONLY: { openproject: "OpenProject", jira: "Jira" }, T: {} });
      const want = await outcome(ref.issue(src, "ISS-1", "2026-12-01", 3600, "x".repeat(300)));
      const got = await outcome(g.W12U.worklogViaServer(src, "ISS-1", "2026-12-01", 3600, "x".repeat(300)));
      assert.deepEqual(got, want, `${kind} ${!!srv} ${src.id}`);
      assert.deepEqual(logB, logA, "the same requests");
    }
  });

  await ok("SJ-03 a path that would take the token elsewhere is refused before any request", async () => {
    const g = load(["js/calendar/ics-fetch.js"], {});
    for (const p of ["x", "@evil.test/v1", ".evil.test/v1", "\\\\evil.test", undefined, ":443@evil.test"]) {
      const log = [];
      const o = { server: async () => SRV, fetch: () => fakeFetch("ok", log), none: "no_server", down: "down", old: "old" };
      assert.deepEqual(await outcome(g.W6D.serverJSON(o, "GET", p)), ["throw", { code: "server_unavailable", message: "down" }], String(p));
      assert.deepEqual(log, [], "no request for " + p);
    }
    const log = [];
    const o = { server: async () => SRV, fetch: () => fakeFetch("ok", log), none: "no_server", down: "down", old: "old" };
    assert.equal((await outcome(g.W6D.serverJSON(o, "GET", "/v1/x")))[0], "ok");
    assert.deepEqual(log.map(x => x[0]), ["https://sync.test/v1/x"]);
    assert.deepEqual(await outcome(g.W6D.serverJSON(Object.assign({}, o, { server: async () => ({ base: "not a url", token: "t" }) }), "GET", "/v1/x")), ["throw", { code: "server_unavailable", message: "down" }]);
  });

  await ok("SJ-04 through lib/inbound.js an answer over 16 MiB or 64 levels deep reads as null", async () => {
    const g = load(["js/calendar/ics-fetch.js"], {});
    const answer = text => async () => ({ ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) });
    const o = text => ({ server: async () => SRV, fetch: () => answer(text), none: "n", down: "d", old: "o" });
    assert.deepEqual(await g.W6D.serverJSON(o("{\"a\":[1]}"), "GET", "/v1/x"), { a: [1] });
    assert.equal(await g.W6D.serverJSON(o("[".repeat(70) + "]".repeat(70)), "GET", "/v1/x"), null);
    assert.equal(await g.W6D.serverJSON(o(JSON.stringify("x".repeat(16777216))), "GET", "/v1/x"), null);
    assert.deepEqual(await g.W6D.serverJSON(Object.assign(o("[".repeat(70) + "]".repeat(70)), { json: true }), "GET", "/v1/x"), JSON.parse("[".repeat(70) + "]".repeat(70)), "json: true reads as before (web-push-settings.js)");
  });

  console.log(`server-json.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
