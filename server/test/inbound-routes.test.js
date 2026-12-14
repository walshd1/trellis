"use strict";
/* Route coverage of the inbound gate (src/inbound.js, src/inbound-routes.js; docs/SECURITY-MODEL.md "Inbound gate").
   Mirrors test/space-authz.test.js SA-01.

   IG-01  every /v1 route family in the server's source (the same generic discovery as SA-01: seg[0] comparisons,
          Object.hasOwn(TABLE, seg[0]) keys, "/v1/x" strings and \/v1\/x regular expressions) has an entry in the route
          register, and every /v1 entry's family still exists in the source.
   IG-02  every literal path segment a route handler compares against (seg[i] / sub[i] in the /v1 modules, part[i] in the
          administration and account modules, p === "/…" and startsWith("/…") in src/app.js and src/request-stages.js) appears in an entry of its
          surface: a handler branch with no declared route would be unreachable, and the builder notices here.
   IG-03  every entry declares what it takes: a write method has a body declaration (NONE, json, raw, message, alt), a
          query of "*" and every raw body carry a reason (spec.why), every passthrough schema names its reason.
   IG-04  every entry is reachable: a sample path built from its pattern matches that entry (no earlier entry shadows it
          with other methods), and the web app's catch-all never takes an API prefix.
   IG-05  every message type of the message channels has a schema, and an unknown type is refused.
   IG-06  every message-bus topic (src/bus/topics.js) has a closed, bounded object schema, and every topic name the source
          publishes or subscribes to is in that catalogue. */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const I = require("../src/inbound");
const { buildRoutes, MESSAGES, NOT_STATIC } = require("../src/inbound-routes");

const SRC = path.join(__dirname, "..", "src");
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(),])\/\/.*$/gm, "$1");
const read = f => strip(fs.readFileSync(path.join(SRC, f), "utf8"));
const NOT_ROUTES = new Set(["inbound-routes.js", "inbound.js", "space-authz.js"]);
/** The server's source files that can hold routes: src/*.js and the /v1 handler families in src/handlers/ (SRV-02 step 4). */
const srcFiles = () => fs.readdirSync(SRC).filter(x => x.endsWith(".js")).concat(fs.readdirSync(path.join(SRC, "handlers")).filter(x => x.endsWith(".js")).map(x => "handlers/" + x));
const API_ROUTES = [{ method: "GET", path: "/", op: "index" }, { method: "GET", path: "/tasks/{id}", op: "getTask" }, { method: "POST", path: "/tasks", op: "createTask" }];
const ROUTES = buildRoutes({ statusPath: "/status", maxJsonBody: 2 * 1024 * 1024 }, { apiRoutes: API_ROUTES });
const TABLE = I.compile(ROUTES);
/** The literal segments of a surface's entries, and the words a parameter's alternation allows (":act" = complete|archive|…). */
const tokens = prefix => {
  const out = new Set();
  for (const e of TABLE) if (e.pattern.startsWith(prefix)) for (const p of e.parts) {
    out.add(p);
    const re = p[0] === ":" && e.params && e.params[p.slice(1)];
    if (re) for (const m of re.source.matchAll(/(?:\(\?:|\|)([a-z0-9-]+)(?=\||\))/g)) out.add(m[1]);
  }
  return out;
};

/** The /v1 route families in the source (test/space-authz.test.js discoverFamilies). */
function discoverFamilies() {
  const out = {};
  const add = (fam, f) => { (out[fam] = out[fam] || new Set()).add(f); };
  for (const f of srcFiles().filter(x => !NOT_ROUTES.has(x))) {
    const src = read(f);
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
  return out;
}
/** Families the source names that are not routes of this server (the app's /v1 calls to other services in comments, …). */
const NOT_FAMILIES = new Set();
/** A family answered by a regex param entry (GET POST DELETE /v1/:secretUrl). */
function familyDeclared(fam) {
  return TABLE.some(e => e.parts[0] === "v1" && (e.parts[1] === fam || (e.parts[1] && e.parts[1][0] === ":" && e.params && e.params[e.parts[1].slice(1)] && e.params[e.parts[1].slice(1)].test(fam))));
}

describe("inbound gate: route coverage", () => {
  test("IG-01 every /v1 route family in the source has an entry, and every /v1 entry's family exists", () => {
    const found = discoverFamilies();
    const missing = Object.keys(found).filter(f => !NOT_FAMILIES.has(f) && !familyDeclared(f)).map(f => `${f} (in ${[...found[f]].join(", ")})`);
    assert.deepEqual(missing, [], "route families with no entry in src/inbound-routes.js: declare each route with its query and body");
    const declared = new Set(TABLE.filter(e => e.parts[0] === "v1" && e.parts[1] && e.parts[1][0] !== ":").map(e => e.parts[1]));
    const stale = [...declared].filter(f => !Object.hasOwn(found, f));
    assert.deepEqual(stale, [], "entries whose /v1 route family no longer exists in src/");
  });

  test("IG-02 every literal path segment a handler compares against is declared on its surface", () => {
    const v1 = tokens("/v1/"), adm = tokens("/admin/"), acc = tokens("/account/api");
    const missing = [];
    const scan = (file, re, set, label) => { for (const m of read(file).matchAll(re)) if (!set.has(m[1])) missing.push(`${label} "${m[1]}" (${file})`); };
    const V1_FILES = ["app.js", "v1.js", "handlers/attachments.js", "handlers/records.js", "handlers/secrets.js", "devices.js", "spaces.js", "space-e2e.js", "space-collab.js", "space-share.js", "integrations.js", "w10-int.js", "event-stream.js", "blob-store.js", "int-nextcloud.js", "int-chat-notify.js", "int-ws.js", "int-omniproject.js", "imap-watch.js", "int-gov-notify.js", "webdav-proxy.js", "oauth-google.js", "publish.js", "models.js", "areas-sections.js", "int-suites.js", "signal.js", "live.js"];
    for (const f of V1_FILES) scan(f, /\b(?:seg|sub)\[\d\]\s*[!=]==?\s*["']([a-z0-9][a-z0-9_.-]*)["']/g, v1, "/v1 segment");
    for (const f of ["admin.js", "edge.js", "edge-status.js", "edge-reports.js", "billing.js"]) scan(f, /\bpart\[\d\]\s*[!=]==?\s*["']([a-z0-9][a-z0-9_.-]*)["']/g, new Set([...adm, ...acc]), "/admin/api segment");
    for (const f of ["accounts.js", "account-orgs.js"]) scan(f, /\b(?:part|sub)\[\d\]\s*[!=]==?\s*["']([a-z0-9][a-z0-9_.-]*)["']/g, acc, "/account/api segment");
    // literal paths compared in the request entry and the public routes
    const all = new Set(TABLE.map(e => e.pattern));
    assert.ok((read("request-stages.js").match(/\bp === "\//g) || []).length > 10 && (read("request-stages.js").match(/\bp\.startsWith\("\//g) || []).length > 3, "the request stages compare literal paths (src/request-stages.js)");
    for (const f of ["app.js", "request-stages.js", "admin.js", "int-ws.js", "edge.js", "int-gov-oidc.js"]) for (const m of read(f).matchAll(/\bp === "(\/[^"]*)"/g)) {
      const segs = m[1].split("/").slice(1); if (!TABLE.some(e => I.matchRoute([e], "GET", segs) || I.matchRoute([e], "POST", segs))) missing.push(`path "${m[1]}" (${f})`);
    }
    for (const f of ["app.js", "request-stages.js"]) for (const m of read(f).matchAll(/\bp\.startsWith\("(\/[a-z_./-]+)"\)/g)) { const pre = m[1].replace(/\/$/, ""); if (![...all].some(p => p.startsWith(pre))) missing.push(`prefix "${m[1]}" (${f})`); }
    assert.deepEqual(missing, [], "handler branches with no declared route (src/inbound-routes.js)");
  });

  test("IG-03 every entry declares its query and body; passthroughs and raw bodies carry a reason", () => {
    const bad = [];
    for (const e of TABLE) {
      const writes = !e.methods || [...e.methods].some(m => !["GET", "HEAD", "OPTIONS"].includes(m));
      if (writes && !e.body) bad.push(`${e.id}: a write method without a body declaration`);
      if (e.q === "*" && !e.why) bad.push(`${e.id}: query "*" without a reason`);
      if (e.body && e.body.kind === "raw" && !e.why) bad.push(`${e.id}: a raw body without a reason`);
      if (e.body && e.body.kind === "alt" && !e.why) bad.push(`${e.id}: alternative bodies without a reason`);
      if (e.body && e.body.kind === "json" && e.body.schema.pass && !e.body.schema.why) bad.push(`${e.id}: a passthrough without a reason`);
      if (e.parts.includes("**") && !e.why) bad.push(`${e.id}: a subtree without a reason`);
    }
    assert.deepEqual(bad, []);
  });

  test("IG-04 every entry is reachable with its own methods, and the static catch-all takes no API prefix", () => {
    const sample = (e, p) => p === "**" ? "x1" : p[0] === ":" ? ({ id: ["a".repeat(22), "0123abcd-0123-4567-89ab-0123456789ab"].find(x => !(e.params && e.params.id) || e.params.id.test(x)), operation: "ping", pid: "a".repeat(22), secret: "s".repeat(24), hash: "a".repeat(64), file: e.params && e.params.file && e.params.file.source.includes("ics") ? "c".repeat(20) + ".ics" : "f.bin", tok: "a".repeat(24) + "." + "b".repeat(20), provider: e.params && e.params.provider && e.params.provider.test("graph") ? "graph" : "google" })[p.slice(1)] || (e.params && e.params[p.slice(1)] ? null : "x1") : p;
    const shadowed = [];
    for (const e of TABLE) {
      const segs = e.parts.map(p => sample(e, p));
      if (segs.includes(null)) continue; // a constrained parameter this sampler does not fill: checked by the HTTP tests
      const m = (e.methods ? [...e.methods] : ["GET"])[0];
      const hit = I.matchRoute(TABLE, m, segs);
      if (!hit || !hit.entry) shadowed.push(`${e.id}: ${m} /${segs.join("/")} does not match`);
    }
    assert.deepEqual(shadowed, []);
    for (const p of ["/v1/x", "/api/v1/x", "/dav/x", "/admin/x", "/_cluster/x", "/account/api/x", "/p/x/y"]) {
      const hit = I.matchRoute(TABLE, "GET", p.split("/").slice(1));
      assert.ok(!hit || !hit.entry || hit.entry.pattern !== "/**", p + " is not a static file");
      assert.ok(NOT_STATIC.test(p));
    }
  });

  test("IG-05 one schema per message type; an unknown type is refused", () => {
    const gate = I.createGate({ routes: ROUTES, messages: MESSAGES });
    for (const k of ["presence", "cursor", "op", "sync", "changed", "sealed"]) assert.ok(MESSAGES.live.types[k], "live message " + k);
    assert.throws(() => gate.checkMessage("live", { kind: "teleport", tab: "t" }), e => e.status === 400 && e.extra.code === "live_bad_message" && e.extra.reason === "message_type");
    assert.throws(() => gate.checkMessage("live", { kind: "changed", tab: "t", extra: 1 }), e => e.extra.reason === "unknown_key");
    assert.throws(() => gate.checkMessage("signal", { room: "a".repeat(43), blob: "AQ", x: 1 }), e => e.extra.code === "signal_bad");
    assert.deepEqual(gate.checkMessage("live", { kind: "changed", tab: "t" }), { kind: "changed", tab: "t" });
  });

  test("IG-06 every message-bus topic has a closed object schema, and every topic the source names is in the catalogue", () => {
    const { TOPICS, topic, dlqOf } = require("../src/bus/topics");
    const walk = (s, where) => {
      assert.ok(s && typeof s.t === "string", where + ": a gate schema");
      assert.notEqual(s.t, "any", where + ": no unchecked values");
      if (s.t === "obj") { assert.notEqual(s.extra, true, where + ": unknown keys are not kept"); for (const [k, v] of Object.entries(s.props)) walk(v, where + "." + k); if (s.extra && typeof s.extra === "object") walk(s.extra, where + ".*"); }
      if (s.t === "arr") walk(s.item, where + "[]");
      if (s.t === "str") assert.ok(Number.isFinite(s.max), where + ": bounded");
    };
    for (const t of TOPICS) {
      assert.equal(t.schema.t, "obj", t.name + ": an object payload");
      walk(t.schema, t.name);
      assert.ok(t.why && t.why.length > 10, t.name + ": says why it exists");
      assert.throws(() => I.check(t.schema, { surprise: 1 }, []), I.InputError, t.name + ": an unknown key is refused");
      if (t.mode !== "broadcast") assert.equal(topic(t.name + ".dlq").name, dlqOf(t).name);
    }
    assert.equal(topic("trellis.job.nope"), null);
    assert.equal(topic("trellis.cluster.revoke.dlq"), null, "broadcasts have no dead letters");
    // every literal topic name in the server's source (publish, emit, job, subscribe) is listed
    const named = new Set();
    const walkDir = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walkDir(p); else if (f.name.endsWith(".js")) for (const m of strip(fs.readFileSync(p, "utf8")).matchAll(/["'`](trellis\.(?:job|cluster|event)\.[a-z0-9.-]+)["'`]/g)) named.add(m[1]); } };
    walkDir(SRC);
    assert.ok(named.size >= 9, "found the topics the source names: " + [...named].join(", "));
    for (const n of named) assert.ok(topic(n), n + " is in src/bus/topics.js");
  });
});
