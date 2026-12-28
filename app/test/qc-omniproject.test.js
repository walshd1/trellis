/* OmniProject source (lib/omniproject-source.js) and its Settings section (js/integrations/omniproject.js), ids QCA-xx.
 * Node only: the source runs against the local OmniProject stand-in (server/test/fakes/omniproject-fake.js, shapes from
 * OmniProject's code); the Settings section is loaded with small stand-ins for the page globals. No real service.
 *   QCA-01 connector names and "via" labels; assignee matching (case-insensitive, unassigned only on request); closed
 *          status synonyms
 *   QCA-02 normalize keeps only id, title, status, due date and the link (no description, labels or custom fields)
 *   QCA-03 fetch on the app's GX: my items from every project and the GTD tasks; a hub without tasks (501) still works;
 *          a missing identity is a plain error; catalogue lists connectors and projects
 *   QCA-04 the Settings section: the token is never put in the page, is sent only when typed, and connect / disconnect
 *          call the server's routes
 * Run: node app/test/qc-omniproject.test.js */
"use strict";
const assert = require("node:assert");
const path = require("node:path");
const OMS = require("../lib/omniproject-source.js");
const { startFake } = require("../../server/test/fakes/omniproject-fake.js");

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("  ok - " + name); };

(async () => {
  await ok("QCA-01 names, matching and status", () => {
    assert.strictEqual(OMS.connectorName("jira"), "Jira"); assert.strictEqual(OMS.connectorName("SAP"), "SAP"); assert.strictEqual(OMS.connectorName("my-erp"), "my-erp"); assert.strictEqual(OMS.connectorName(""), "");
    assert.strictEqual(OMS.via("servicenow"), "ServiceNow via OmniProject"); assert.strictEqual(OMS.via(null), "OmniProject");
    assert.strictEqual(OMS.mine("Alex@Example.org", ["alex@example.org"], false), true);
    assert.strictEqual(OMS.mine("sam", ["alex@example.org"], true), false);
    assert.strictEqual(OMS.mine(null, ["alex"], false), false); assert.strictEqual(OMS.mine("", ["alex"], true), true);
    for (const s of ["done", "Closed", "cancelled", "dropped", "Won't do"]) assert.ok(OMS.closed(s), s);
    for (const s of ["todo", "in_progress", "next", "waiting"]) assert.ok(!OMS.closed(s), s);
  });
  await ok("QCA-02 only what Trellis needs is kept", () => {
    const it = OMS.normalizeIssue({ id: "ENG-9", projectId: "ENG", title: "T", description: "secret", status: "in_review", labels: ["x"], dueDate: "2026-12-01T00:00:00Z", source: "jira", version: 4, customFields: { url: "javascript:alert(1)", budget: 5 } }, "https://hub.example", { id: "ENG", name: "Eng" });
    assert.deepStrictEqual(Object.keys(it).sort(), ["due", "key", "labels", "list", "notes", "priority", "ref", "state", "title", "updatedAt", "url"]);
    assert.strictEqual(it.notes, "Jira via OmniProject · Eng"); assert.deepStrictEqual(it.labels, []); assert.strictEqual(it.due, "2026-12-01");
    assert.strictEqual(it.url, "https://hub.example/projects/ENG", "a non-http link from the hub is not used");
    assert.deepStrictEqual(it.ref, { kind: "issue", projectId: "ENG", id: "ENG-9", version: 4, tool: "jira" });
    assert.strictEqual(JSON.stringify(it).includes("secret"), false);
    const t = OMS.normalizeTask({ id: "a/b", title: "Call", status: "dropped", url: "https://x.example/t" }, "https://hub.example", "sap");
    assert.strictEqual(t.key, "t:a/b"); assert.strictEqual(t.state, "closed"); assert.strictEqual(t.url, "https://x.example/t"); assert.strictEqual(t.notes, "SAP via OmniProject");
    assert.strictEqual(OMS.normalizeIssue({ title: "no id" }, "", null), null);
  });
  const fake = await startFake(); const fake2 = await startFake({ noTasks: true });
  try {
    const GX = require("../js/integrations/sources.js");
    assert.deepStrictEqual(OMS.installSources(GX), ["omniproject"]); assert.deepStrictEqual(OMS.installSources(GX), [], "once");
    const def = GX.SOURCES.omniproject; const o = { fetch: (u, i) => fetch(u, i) };
    await ok("QCA-03 fetch and catalogue on the app's GX", async () => {
      const items = await def.fetch({ baseUrl: fake.base + "/api", token: "omni-read-token", user: "alex@example.org; Alex Doe" }, o);
      assert.deepStrictEqual(items.map(i => [i.key, i.state]).sort(), [["i:ENG:ENG-1", "open"], ["i:ENG:ENG-3", "closed"], ["i:SUP:INC0012", "open"], ["t:tk1", "open"]]);
      assert.ok(fake.calls.every(c => c.headers.authorization === "Bearer omni-read-token" && c.method === "GET"));
      const only = await def.fetch({ baseUrl: fake2.base, token: "omni-read-token", user: "alex@example.org", planId: "ENG" }, o);
      assert.deepStrictEqual(only.map(i => i.key).sort(), ["i:ENG:ENG-1", "i:ENG:ENG-3"], "project filter; tasks 501 is fine");
      await assert.rejects(def.fetch({ baseUrl: fake.base, token: "omni-read-token" }, o), e => /who you are/.test(e.message));
      await assert.rejects(def.fetch({ baseUrl: fake.base, token: "nope", user: "x" }, o), e => e.code === "needs_reauth");
      const cat = await OMS.catalogue({ baseUrl: fake.base, token: "omni-read-token", planId: "ENG" }, o);
      assert.strictEqual(cat.projects.length, 3, "the catalogue ignores the filter: it shows what there is to choose from");
      assert.deepStrictEqual(cat.connectors.map(c => c.name).sort(), ["Jira", "SAP", "ServiceNow"]);
    });
  } finally { await fake.close(); await fake2.close(); }

  await ok("QCA-04 the Settings section", async () => {
    const calls = [];
    const W = { _h: { api: async (m, p, b) => { calls.push([m, p, b]); if (p.endsWith("/connect") && m === "POST") return { source: { baseUrl: b.baseUrl, hasToken: true, user: b.user }, notify: {}, webhook: {}, catalogue: { connectors: [{ id: "jira", name: "Jira", projects: 1 }], projects: [{ id: "ENG", name: "Eng", via: "Jira via OmniProject" }] } }; if (m === "DELETE") return { source: null, notify: {}, webhook: {} }; return { source: null, notify: {}, webhook: {} }; },
      artifact: () => false, errMsg: e => String(e && e.message), msgHTML: () => "", refresh: () => {}, say: (k, m, kind) => calls.push(["say", m, kind]) } };
    Object.assign(globalThis, { W10IUI: W, ACT: {}, LXP: () => (k, fb, v) => String(fb).replace(/\{(\w+)\}/g, (m, x) => (v && x in v ? v[x] : m)), esc: s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])) });
    globalThis.HtmlTag = require(path.join(__dirname, "../js/core/html-tag.js")); // omniproject.js builds its markup with it
    require(path.join(__dirname, "../js/integrations/omniproject.js"));
    assert.match(W.omniHTML(), /data-act="omni-load"/);
    await ACT["omni-load"]();
    assert.match(W.omniHTML(), /data-form="omni-connect"/);
    const f = { baseUrl: { value: " https://hub.example " }, token: { value: "tok-123" }, user: { value: "alex@example.org" }, projects: { value: "" }, includeUnassigned: { checked: false }, writeBack: { checked: true } };
    await ACT["form:omni-connect"](f);
    const c = calls.find(x => x[1] === "/v1/integrations/omniproject/connect");
    assert.deepStrictEqual(c[2], { baseUrl: "https://hub.example", user: "alex@example.org", projects: "", includeUnassigned: false, writeBack: true, token: "tok-123" });
    assert.strictEqual(f.token.value, "", "the token field is cleared");
    const html = W.omniHTML();
    assert.ok(!html.includes("tok-123"), "the token is never in the page"); assert.match(html, /saved; paste to replace/); assert.match(html, /Jira via OmniProject/);
    f.token.value = ""; calls.length = 0; await ACT["form:omni-connect"](f);
    assert.ok(!("token" in calls[0][2]), "no token sent when none is typed");
    await ACT["omni-off"]();
    assert.ok(calls.some(x => x[0] === "DELETE" && x[1] === "/v1/integrations/omniproject/connect"));
  });
  console.log(`qc-omniproject.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
