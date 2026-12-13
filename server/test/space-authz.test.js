"use strict";
/* Route-coverage test of the shared-space role gate (src/space-authz.js, docs/P2P-MULTIUSER-PLAN.md 2.3).

   SA-01  every /v1 route family in the server's source has a POLICY entry (a role, or {deny: reason}), and every entry's
          family still exists. Families are found generically in every src/*.js file (comments stripped, src/space-authz.js
          itself excluded): seg[0] === "x" / seg[0] !== "x" comparisons, Object.hasOwn(TABLE, seg[0]) lookups (the keys of
          that object literal), "/v1/x" in strings or templates and \/v1\/x in regular expressions. A builder who adds a route
          family gets a failure here naming it, and adds a POLICY line: a role, or {deny: "why"} (an exemption, with its
          reason).
   SA-02  every family × sample path × method × role (pending, viewer, commenter, editor, admin, owner): the gate's decision
          equals this test's own expectation table (EXPECT, written from the plan's matrix: what each role may do; everything
          else is denied), and the server answers accordingly over HTTP (denied: 403 {code: "space_forbidden"}; allowed: not
          refused by the gate). So granting a member anything new needs this table changed too; denying needs nothing.
   SA-03  every lower-case word in the server's source as /v1/<word>[/x]: a viewer token is refused by the gate unless the
          gate allows it, or the route is public (the same answer as with no token at all, not 401). Catches a route placed
          before the gate (in route(), ahead of the bearer check) that would honour a member token.
   SA-04  outside /v1 (CalDAV, MCP, calendar, broker, push actions, incoming webhooks, the web app and any later public page):
          a member token as a bearer changes no answer (the same status as without a token).
   SA-05  the gate runs before the API-token scope check and does not change server, API or capture tokens.
   SA-06  the same coverage from the inbound gate's own table (no reading of the source): every family of an
          authenticated /v1 entry has a POLICY entry, and every POLICY family is a family of a /v1 entry. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const A = require("../src/space-authz");
const I = require("../src/inbound");
const { buildRoutes, MESSAGES } = require("../src/inbound-routes");
const { startSpaces, TOKEN_A } = require("./helpers");

const SRC = path.join(__dirname, "..", "src");
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(),])\/\/.*$/gm, "$1");
/** src/*.js and the /v1 handler families in src/handlers/ (SRV-02 step 4). */
function sources() { return fs.readdirSync(SRC).filter(f => f.endsWith(".js") && f !== "space-authz.js").concat(fs.readdirSync(path.join(SRC, "handlers")).filter(f => f.endsWith(".js")).map(f => "handlers/" + f)).map(f => ({ f, src: strip(fs.readFileSync(path.join(SRC, f), "utf8")) })); }
/** The /v1 route families in the source, as {family: [file, …]}. */
function discoverFamilies() {
  const out = {};
  const add = (fam, f) => { (out[fam] = out[fam] || new Set()).add(f); };
  for (const { f, src } of sources()) {
    for (const m of src.matchAll(/\bseg\[0\]\s*[!=]==?\s*["'`]([a-z0-9][a-z0-9_-]*)["'`]/g)) add(m[1], f);
    for (const m of src.matchAll(/["'`]([a-z0-9][a-z0-9_-]*)["'`]\s*[!=]==?\s*seg\[0\]/g)) add(m[1], f);
    for (const m of src.matchAll(/(?<![\w\\])\/v1\/([a-z0-9][a-z0-9_-]*)/g)) add(m[1], f);
    for (const m of src.matchAll(/\\\/v1\\\/([a-z0-9][a-z0-9_-]*)/g)) add(m[1], f);
    for (const m of src.matchAll(/Object\.hasOwn\((\w+),\s*seg\[0\]\)/g)) {
      const i = src.search(new RegExp(`\\b(?:const|let|var)\\s+${m[1]}\\s*=\\s*\\{`)); if (i < 0) continue;
      let depth = 0, j = src.indexOf("{", i), start = j;
      for (; j < src.length; j++) { if (src[j] === "{") depth++; else if (src[j] === "}" && --depth === 0) break; }
      const body = src.slice(start + 1, j); let d = 0, top = "";
      for (const ch of body) { if (ch === "{" || ch === "[") d++; else if (ch === "}" || ch === "]") d--; else if (d === 0) top += ch; }
      for (const k of top.matchAll(/["']?([a-z0-9][a-z0-9_-]*)["']?\s*:/g)) add(k[1], f);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

/* The expectation table (plan 2.3): what a role may do. Anything not listed here is denied. rank: pending 0 … owner 5. */
const R = A.RANK;
const READ = M => M === "GET" || M === "HEAD";
function EXPECT(role, M, s) {
  const r = R[role], top = s[0];
  // round 10 (src/space-share.js): a guest reaches the space's name, its shared pages, comments and leaving; nothing else
  if (role === "guest") {
    if (top !== "spaces" || s.length < 2) return false;
    const sub = s.slice(2);
    if (!sub.length) return READ(M);
    if (sub[0] === "shared") return READ(M) || (M === "PUT" && sub.length === 2);
    if (sub[0] === "comments" && sub.length === 1) return M === "POST";
    if (sub[0] === "members" && sub.length === 2) return M === "DELETE";
    if (sub[0] === "guest-projects") return READ(M) || (M === "POST" && sub.length === 3 && sub[2] === "intake"); // G11
    return false;
  }
  const crud = ["tasks", "projects", "areas", "sections"];
  if (crud.includes(top)) return READ(M) ? r >= R.viewer : ["POST", "PATCH", "DELETE"].includes(M) && r >= R.editor;
  if (top === "data") return s.length === 1 && (READ(M) ? r >= R.viewer : M === "PUT" && r >= R.editor);
  if (top === "delta") return s.length === 1 && M === "POST" && r >= R.viewer; // pushes need editor: SP tests
  if (top === "search") return s.length === 1 && READ(M) && r >= R.viewer;
  if (top === "pages") return READ(M) && r >= R.viewer;
  if (top === "live") return s.length === 1 && (M === "GET" || M === "POST") && r >= R.viewer; // S6: op / changed need editor (live.test.js)
  if (top === "publish") return r >= R.admin; // S4: the space's admins and owner publish its content to the web
  if (top === "attachments") {
    if (s.length === 2 && s[1] === "orphans" && (M === "POST" || M === "DELETE")) return r >= R.admin;
    return (READ(M) ? r >= R.viewer : (M === "PUT" || M === "DELETE") && r >= R.editor);
  }
  if (top === "spaces" && s.length >= 2) {
    const sub = s.slice(2);
    if (!sub.length) return READ(M) ? r >= R.pending : M === "DELETE" ? r >= R.owner : M === "PATCH" ? SPACE_S2 && r >= R.admin : false;
    if (!SPACE_S2) return false;
    if (sub[0] === "invites" && sub.length === 1) return (READ(M) || M === "POST") && r >= R.admin;
    if (sub[0] === "invites" && sub.length === 2) return M === "DELETE" && r >= R.admin;
    if (sub[0] === "members" && sub.length === 2) return M === "POST" ? r >= R.admin : M === "DELETE" && r >= R.viewer; // leave self; others: route checks
    if (sub[0] === "transfer" && sub.length === 1) return M === "POST" && r >= R.owner;
    if (sub[0] === "audit" && sub.length === 1) return READ(M) && r >= R.admin;
    if (sub[0] === "comments" && sub.length === 1) return M === "POST" ? r >= R.commenter : READ(M) && r >= R.viewer; // S4; S8: the sealed comment log
    if (sub[0] === "roster" && sub.length === 1) return (READ(M) || M === "POST") && r >= R.viewer; // S8: the roster's signed rules decide a POST
    if (sub[0] === "keys" && sub.length === 2 && sub[1] === "mine") return READ(M) && r >= R.viewer; // S8
    if (sub[0] === "convert" && sub.length === 1) return M === "POST" && r >= R.owner; // WS4 G9
    if ((sub[0] === "keys" || sub[0] === "rejoin") && sub.length === 1) return M === "POST" && r >= R.viewer; // WS4 G9/G10
    // round "collab" (src/space-collab.js): viewers read the chat, commenters and up post to it and send notices; every
    // member reads its own inbox and registers its own push subscription
    if (sub[0] === "chat" && sub.length === 1) return M === "POST" ? r >= R.commenter : READ(M) && r >= R.viewer;
    if (sub[0] === "notify" && sub.length === 1) return M === "POST" && r >= R.commenter;
    if (sub[0] === "inbox" && sub.length === 1) return READ(M) && r >= R.viewer;
    if (sub[0] === "push" && sub.length === 1) return (READ(M) || M === "POST" || M === "DELETE") && r >= R.viewer;
    // round 10: pages shared with me (any member reads; editing needs editor on the page: the route), share and project-role
    // management (admins)
    if (sub[0] === "shared") return (READ(M) || (M === "PUT" && sub.length === 2)) && r >= R.viewer;
    if ((sub[0] === "shares" || sub[0] === "project-roles" || sub[0] === "project-shares") && sub.length === 1) return (READ(M) || M === "POST") && r >= R.admin; // G11: project-shares
    return false;
  }
  return false;
}
const SPACE_S2 = A.POLICY.some(e => e.path === "spaces/:id/invites");
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const ROLES = ["pending", "guest", "viewer", "commenter", "editor", "admin", "owner"];

/** A raw request that resolves on the response headers (and reads the body only when asked): SSE streams never hang it. */
function probe(base, method, p, token, { body = false } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: token ? { Authorization: "Bearer " + token } : {} }, res => {
      const done = text => { let json = null; try { json = JSON.parse(text); } catch { json = null; } resolve({ status: res.statusCode, json, sse: /event-stream/.test(res.headers["content-type"] || "") }); };
      if (/event-stream/.test(res.headers["content-type"] || "") || !body) { res.destroy(); return done(""); }
      let t = ""; res.setEncoding("utf8"); res.on("data", c => { t += c; }); res.on("end", () => done(t)); res.on("error", () => done(t));
    });
    req.on("error", reject); req.end();
  });
}

describe("shared-space role gate: route coverage", () => {
  let h, sp, tok = {};
  before(async () => {
    h = await startSpaces();
    sp = await h.mkSpace("Coverage");
    tok.owner = sp.token;
    for (const role of ROLES.filter(r => r !== "owner")) tok[role] = (await h.member(sp.spaceId, role)).token;
  });
  after(() => h.close());

  test("SA-01 every /v1 route family in the source is declared in POLICY, and every declared family exists", () => {
    const found = discoverFamilies(), declared = new Set(A.families());
    const missing = Object.keys(found).filter(f => !declared.has(f)).map(f => `${f} (in ${found[f].join(", ")})`);
    assert.deepEqual(missing, [], "route families with no entry in src/space-authz.js POLICY: add a role or {deny: reason} for each");
    const stale = [...declared].filter(f => !Object.hasOwn(found, f));
    assert.deepEqual(stale, [], "POLICY entries whose route family no longer exists in src/");
    for (const f of ["tasks", "data", "delta", "events", "attachments", "calendar-feed", "email-in", "spaces"]) assert.ok(Object.hasOwn(found, f), "discovery finds " + f);
  });

  test("SA-06 every authenticated /v1 family of the inbound gate is in POLICY, and every POLICY family is a /v1 family of the gate", () => {
    const all = I.createGate({ routes: buildRoutes({ maxJsonBody: 1024 }), messages: MESSAGES, config: { maxJsonBody: 1024 } }).table.filter(e => e.parts[0] === "v1" && e.parts[1]);
    const table = all.filter(e => e.authed);
    const declared = new Set(A.families());
    // a family is the entry's first segment after /v1, or each POLICY family a parameter there accepts (/v1/:secretUrl);
    // POLICY also names the public /v1 families (join, health, connect, …) that a member token must not change
    const inGate = fam => all.some(e => e.parts[1] === fam || (e.parts[1][0] === ":" && e.params && e.params[e.parts[1].slice(1)] && e.params[e.parts[1].slice(1)].test(fam)));
    const literal = new Set(table.filter(e => e.parts[1][0] !== ":").map(e => e.parts[1]));
    assert.deepEqual([...literal].filter(f => !declared.has(f)), [], "gate families with no POLICY entry (src/space-authz.js)");
    assert.deepEqual([...declared].filter(f => !inGate(f)), [], "POLICY families no /v1 gate entry serves");
    for (const e of table.filter(e => e.parts[1][0] === ":")) assert.ok([...declared].some(f => e.params[e.parts[1].slice(1)].test(f)), "a POLICY family for " + e.id);
    assert.ok(literal.size > 30, String(literal.size));
  });

  test("SA-02 every family × path × method × role: the gate matches the expectation table, over HTTP too", async () => {
    const samples = new Set();
    const fill = s => s.replace(/:id/g, sp.spaceId).replace(/:\w+/g, "x1");
    for (const fam of Object.keys(discoverFamilies())) for (const s of [fam, fam + "/x1", fam + "/x1/x2"]) samples.add(s);
    for (const e of A.POLICY) { const p = fill(e.path); if (p.includes("**")) { const b = p.replace(/\/?\*\*$/, ""); [b, b + "/x1", b + "/x1/x2"].forEach(x => samples.add(x.replace(/^\//, ""))); } else samples.add(p); }
    for (const x of ["spaces/" + sp.spaceId + "/x1", "spaces/otherspace0000000000/invites", "attachments/blobs/" + "a".repeat(64)]) samples.add(x);
    const wrong = [];
    let n = 0;
    for (const s of samples) {
      const seg = s.split("/").filter(Boolean);
      for (const M of METHODS) for (const role of ROLES) {
        const d = A.decide(role, M, seg), want = EXPECT(role, M, seg);
        if (d.allow !== want) { wrong.push(`decide ${role} ${M} /v1/${s}: ${d.allow} (expected ${want})`); continue; }
        if (d.allow && M === "DELETE" && seg[0] === "spaces" && seg.length === 2) continue; // deleting the space: spaces.test.js
        if (d.allow && seg[0] === "spaces" && seg[2] === "transfer") continue; // spaces-members.test.js
        const r = await probe(h.base, M, "/v1/" + s, tok[role], { body: M !== "HEAD" }); n++;
        // (a HEAD answer has no body: its 403 is taken as the gate's; GET of the same path checks the code)
        const gated = r.status === 403 && (M === "HEAD" || (r.json && (r.json.code === "space_forbidden" || r.json.code === "member_removed")));
        const otherSpace = r.status === 404 && seg[0] === "spaces" && seg[1] !== sp.spaceId; // another space's id: not found
        const isPublic = !d.allow && !gated && await probe(h.base, M, "/v1/" + s, null).then(a => a.status !== 401 && a.status === r.status); // the bearer is not read
        if (!d.allow && !gated && !otherSpace && !isPublic) wrong.push(`${role} ${M} /v1/${s}: ${r.status} ${JSON.stringify(r.json)} (expected the gate's 403)`);
        if (d.allow && gated) wrong.push(`${role} ${M} /v1/${s}: refused by the gate, but POLICY allows it`);
        if (r.sse && !(d.allow && seg[0] === "live" && M === "GET")) wrong.push(`${role} ${M} /v1/${s}: an event stream opened`);
      }
    }
    assert.deepEqual(wrong.slice(0, 30), [], `${wrong.length} mismatches`);
    assert.ok(n > 1000, "the matrix covered " + n + " requests");
  });

  test("SA-03 any /v1 path a viewer is not allowed is refused by the gate (or public: same as no token)", async () => {
    const words = new Set();
    for (const { src } of sources()) for (const m of src.matchAll(/["'`]([a-z][a-z0-9-]{1,30})["'`]/g)) words.add(m[1]);
    assert.ok(words.size > 200, "words: " + words.size);
    const wrong = [];
    for (const w of words) for (const p of [w, w + "/x1"]) for (const M of ["GET", "POST", "PUT", "DELETE"]) {
      const seg = p.split("/");
      if (A.decide("viewer", M, seg).allow) continue;
      const r = await probe(h.base, M, "/v1/" + p, tok.viewer, { body: true });
      if (r.status === 403 && r.json && r.json.code === "space_forbidden") continue;
      const anon = await probe(h.base, M, "/v1/" + p, null);
      if (anon.status !== 401 && anon.status === r.status) continue; // a public route: the bearer token is not read
      wrong.push(`${M} /v1/${p}: viewer ${r.status} ${JSON.stringify(r.json)}, no token ${anon.status}`);
    }
    assert.deepEqual(wrong.slice(0, 20), [], `${wrong.length} paths not refused`);
  });

  test("SA-04 outside /v1 a member token changes no answer", async () => {
    const words = new Set(["dav", "calendar", "mcp", "broker", "push", "hooks", "health", "p", ".well-known", "index.html", "sw.js"]);
    for (const { src } of sources()) for (const m of src.matchAll(/\\\/([a-z][a-z0-9._-]{0,30})\\\//g)) words.add(m[1]);
    words.delete("v1"); // /v1 is SA-02 and SA-03
    const secretish = "abcdefghijklmnop0123456789";
    const wrong = [];
    for (const w of words) for (const p of ["/" + w, "/" + w + "/", "/" + w + "/" + secretish, "/" + w + "/" + secretish + ".ics", "/" + w + "/action/" + secretish, "/" + w + "/in/" + secretish]) for (const M of ["GET", "POST", "PROPFIND"]) {
      const a = await probe(h.base, M, p, tok.owner), b = await probe(h.base, M, p, null);
      if (a.status !== b.status) wrong.push(`${M} ${p}: owner token ${a.status}, none ${b.status}`);
    }
    assert.deepEqual(wrong, []);
    // CalDAV with the member token as a Basic password: refused like any unknown password
    const r = await fetch(h.base + "/dav/", { method: "PROPFIND", headers: { Authorization: "Basic " + Buffer.from("x:" + tok.owner).toString("base64") } });
    assert.equal(r.status, 401);
  });

  test("SA-05 server, API and capture tokens keep their scopes; the gate only reads member tokens", async () => {
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "r", scopes: ["read"] } })).json.token;
    const lim = (await h.api("POST", "/v1/api-tokens", { body: { label: "p", scopes: ["read", "write"], projects: ["p1"] } })).json.token;
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json.token;
    assert.equal((await h.api("GET", "/v1/spaces", { token: api })).status, 403);
    assert.equal((await h.api("POST", "/v1/spaces", { token: api, body: { name: "x", node: "n1" } })).status, 403);
    assert.equal((await h.api("GET", "/v1/spaces", { token: lim })).status, 403);
    assert.equal((await h.api("POST", "/v1/spaces", { token: cap, body: { name: "x", node: "n1" } })).status, 403);
    assert.equal((await h.api("GET", "/v1/tasks", { token: api })).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { token: api, body: { title: "x" } })).status, 403);
    assert.equal((await h.api("GET", "/v1/data", { token: lim })).status, 403, "a project-limited token still can't read the snapshot");
    assert.equal((await h.api("POST", "/v1/delta", { token: lim, body: { v: 1, node: "abc" } })).status, 403, "nor delta-sync");
    assert.equal((await h.api("POST", "/v1/capture", { token: cap, body: { text: "hi" } })).status, 201);
    assert.equal((await h.api("GET", "/v1/tasks", { token: cap })).status, 403);
    assert.equal((await h.api("GET", "/v1/spaces", { token: TOKEN_A })).status, 200);
  });
});

module.exports = { discoverFamilies };
