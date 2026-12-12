"use strict";
/* Publish to the web (src/publish.js, app/lib/doc-render.js), docs and sharing wave:
   PUB-S01 a published page shows the uploaded copy only (no other record, setting or attachment), with the strict headers
   PUB-S02 the renderer escapes every untrusted string: no scripts, handlers, javascript: links, SVG or frames get through
   PUB-S03 token scope: no token, capture tokens, read-only and project-limited API tokens, other sync spaces
   PUB-S04 unpublish, a new link (rotate) and expiry
   PUB-S05 intake forms: honeypot, signed time token, required / select / e-mail checks, size and type limits, rate limits,
           answers become Inbox tasks with nothing of the account in the reply
   PUB-S06 an end-to-end encrypted sync space: the library stays encrypted; the page shows; form answers wait for the device
   PUB-S07 limits: oversized copies, bad kinds, unknown links count as failed attempts */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");
const R = require("../vendor/doc-render.js");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const pub = (h, body, token) => h.api("POST", "/v1/publish", { body, token });
const get = async (h, path, opts = {}) => { const r = await fetch(h.base + path, opts); return { status: r.status, text: await r.text(), headers: r.headers }; };
const tokenOf = html => (/name="t" value="([^"]+)"/.exec(html) || [])[1];
const post = (h, path, form, headers = {}) => get(h, path, { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, headers), body: new URLSearchParams(form).toString() });

describe("PUB-S01 a published page shows its own copy only", () => {
  let h, item;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    await h.api("PUT", "/v1/data", { body: snap("A", { t1: task("t1", "SECRET-TASK-TITLE") }, { pages: { p1: { id: "p1", title: "Plan", body: "Published body text", updatedAt: 5, createdAt: 1 }, p2: { id: "p2", title: "PRIVATE-PAGE", body: "PRIVATE-BODY", updatedAt: 5 } }, settings: { myName: "SECRET-NAME" } }) });
  });
  after(async () => { await h.close(); });
  test("publish returns an unguessable link; the page renders the uploaded Markdown", async () => {
    const r = await pub(h, { kind: "page", ref: "p1", title: "Plan", doc: { md: "# Goals\n\nPublished body text with **bold** and a [[page:p2|link label]].\n\n![chart](img:a1)\n\n- [x] done item", images: { "img:a1": PNG } } });
    assert.equal(r.status, 201, r.text); item = r.json;
    assert.match(item.url, /\/p\/[A-Za-z0-9_-]{32}$/); assert.equal(item.kind, "page");
    const g = await get(h, item.path);
    assert.equal(g.status, 200);
    assert.match(g.text, /<h1 class="title">Plan<\/h1>/); assert.match(g.text, /<strong>bold<\/strong>/); assert.match(g.text, /<img src="data:image\/png;base64,/); assert.match(g.text, /checked/);
    assert.match(g.text, /link label/, "a mention keeps the label written in the page");
    for (const s of ["SECRET-TASK-TITLE", "PRIVATE-PAGE", "PRIVATE-BODY", "SECRET-NAME", TOKEN_A]) assert.ok(!g.text.includes(s), "nothing else of the library: " + s);
  });
  test("strict headers: no scripts, inline style by nonce, data: images only, noindex, no-referrer, no-store, no framing", async () => {
    const g = await get(h, item.path); const csp = g.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/); assert.doesNotMatch(csp, /script-src/); assert.match(csp, /style-src 'nonce-[A-Za-z0-9+/=]+'/); assert.match(csp, /img-src data:/); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /sandbox/);
    const nonce = /'nonce-([^']+)'/.exec(csp)[1]; assert.ok(g.text.includes(`<style nonce="${nonce}">`));
    assert.doesNotMatch(g.text, /<script/i);
    assert.equal(g.headers.get("x-robots-tag"), "noindex, nofollow"); assert.equal(g.headers.get("referrer-policy"), "no-referrer"); assert.equal(g.headers.get("cache-control"), "no-store"); assert.equal(g.headers.get("x-frame-options"), "DENY");
  });
  test("the list shows the item with its views; PUT updates the copy under the same link", async () => {
    let l = await h.api("GET", "/v1/publish"); assert.equal(l.json.items.length, 1); assert.ok(l.json.items[0].views >= 1);
    const r = await h.api("PUT", "/v1/publish/" + item.id, { body: { doc: { md: "Second version" } } }); assert.equal(r.status, 200);
    const g = await get(h, item.path); assert.match(g.text, /Second version/); assert.doesNotMatch(g.text, /Published body text/);
  });
  test("PUB-RACE a page view counted while the copy is updated never puts the old copy back", async () => {
    // A visitor's view count reads the item and writes it back with views + 1. Hold that write just before it lands, send
    // an update meanwhile, then let the count go on: the update must survive (it used to be overwritten, the published
    // copy staying old until the next update: app/test/docs-publish.smoke.js DXP-06).
    const fsp = require("node:fs/promises"), path = require("node:path"), realRename = fsp.rename;
    let counting, letGo; const atCount = new Promise(r => { counting = r; }), go = new Promise(r => { letGo = r; });
    fsp.rename = async (a, b) => {
      if (path.basename(b) === item.id + ".json") { try { if (/Second version/.test(await fsp.readFile(a, "utf8"))) { counting(); await go; } } catch (e) { /* not ours */ } }
      return realRename(a, b);
    };
    let upd;
    try {
      const view = get(h, item.path); await atCount; // the count read "Second version" and is about to write it back
      upd = h.api("PUT", "/v1/publish/" + item.id, { body: { doc: { md: "Third version" } } });
      await Promise.race([upd, new Promise(r => setTimeout(r, 300))]); // (the fixed server waits for the count's lock here)
      fsp.rename = realRename; letGo(); await view;
    } finally { fsp.rename = realRename; letGo(); }
    assert.equal((await upd).status, 200);
    const g = await get(h, item.path); assert.match(g.text, /Third version/, "the update survived the view count"); assert.doesNotMatch(g.text, /Second version/);
  });
  test("views and their rows", async () => {
    const r = await pub(h, { kind: "view", ref: "project:x:v1", title: "Roadmap", doc: { columns: ["Task", "Status"], rows: [["Ship <b>it</b>", "Next"], ["Write docs", "Done"]] } });
    assert.equal(r.status, 201); const g = await get(h, r.json.path);
    assert.match(g.text, /<th>Task<\/th>/); assert.match(g.text, /Ship &lt;b&gt;it&lt;\/b&gt;/); assert.match(g.text, /2 rows/);
  });
});

describe("PUB-S02 the renderer escapes untrusted Markdown", () => {
  const evil = [
    "<script>alert(1)</script>", "<img src=x onerror=alert(2)>", "[click](javascript:alert(3))", "[x](JaVaScRiPt:alert(4))", "![s](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoNSk+)",
    "<iframe src=https://evil.example></iframe>", '[a"onmouseover="alert(6)](https://ok.example/"onmouseover=alert(7))', "<a href=\"javascript:alert(8)\">x</a>", "```\n</code></pre><script>alert(9)</script>\n```",
    "<details><summary><img src=x onerror=alert(10)></summary>\n\n<svg onload=alert(11)>\n\n</details>", "| a | b |\n|---|---|\n| <script>x</script> | ok |", "> [!NOTE] <style>body{display:none}</style>",
    "<span class=\"afe-c-red\" onclick=alert(12)>c</span>", "<mark class=\"afe-bg-blue\"><img src=x onerror=alert(13)></mark>", "@date(2026-01-01)<object data=x>", "[[page:p1|<b onclick=alert(14)>t</b>]]", "$<script>$",
  ].join("\n\n");
  test("no executable or framing markup survives", () => {
    const h = R.render(evil);
    assert.doesNotMatch(h, /<script/i); assert.doesNotMatch(h, /<iframe/i); assert.doesNotMatch(h, /<svg/i); assert.doesNotMatch(h, /<object/i); assert.doesNotMatch(h, /<style/i);
    assert.doesNotMatch(h, /<[^>]*\son\w+\s*=/i, "no event handler attributes inside a tag");
    assert.doesNotMatch(h, /href="javascript:/i); assert.doesNotMatch(h, /src="data:image\/svg/i);
    assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/, "raw HTML shows as text");
    const tags = new Set([...h.matchAll(/<([a-z0-9]+)\b/g)].map(m => m[1]));
    const allowed = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "aside", "pre", "code", "table", "thead", "tbody", "tr", "th", "td", "hr", "a", "strong", "em", "del", "mark", "u", "sub", "sup", "kbd", "br", "figure", "figcaption", "img", "details", "summary", "input", "span", "nav", "div"]);
    for (const t of tags) assert.ok(allowed.has(t), "unexpected tag " + t);
    for (const m of h.matchAll(/\s(href|src)="([^"]*)"/g)) assert.ok(m[1] === "href" ? /^(https?:|mailto:|#)/.test(m[2]) : /^data:image\/(png|jpe?g|gif|webp);base64,/.test(m[2]), "safe " + m[0]);
  });
  test("the published page as a whole carries no script either", async () => {
    const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const r = await pub(h, { kind: "page", ref: "x", title: "<script>alert('t')</script>", doc: { md: evil, images: { "img:x": "data:image/svg+xml;base64,PHN2Zz4=" } } });
      assert.equal(r.status, 201); const g = await get(h, r.json.path);
      assert.doesNotMatch(g.text, /<script/i); assert.match(g.text, /<title>&lt;script&gt;/);
    } finally { await h.close(); }
  });
});

describe("PUB-S03 token scope", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(async () => { await h.close(); });
  const mk = async body => (await h.api("POST", "/v1/api-tokens", { body })).json.token;
  test("no token, capture-only, read-only and project-limited tokens can't publish; other sync spaces can't touch the item", async () => {
    const doc = { kind: "page", ref: "p", title: "T", doc: { md: "x" } };
    assert.equal((await pub(h, doc, null)).status, 401);
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "c" } })).json.token;
    assert.equal((await pub(h, doc, cap)).status, 403);
    const ro = await mk({ label: "ro", scopes: ["read"] });
    assert.equal((await pub(h, doc, ro)).status, 403);
    assert.equal((await h.api("GET", "/v1/publish", { token: ro })).status, 200, "read can list");
    const lim = await mk({ label: "lim", scopes: ["read", "write"], projects: ["prj1"] });
    assert.equal((await pub(h, doc, lim)).status, 403);
    const rw = await mk({ label: "rw", scopes: ["read", "write"] });
    const r = await pub(h, doc, rw); assert.equal(r.status, 201);
    assert.equal((await h.api("GET", "/v1/publish", { token: TOKEN_B })).json.items.length, 0, "another sync space lists nothing");
    assert.equal((await h.api("DELETE", "/v1/publish/" + r.json.id, { token: TOKEN_B })).status, 404, "nor deletes it");
    assert.equal((await h.api("DELETE", "/v1/publish/" + r.json.id, { token: ro })).status, 403);
    assert.equal((await get(h, r.json.path)).status, 200);
  });
});

describe("PUB-S04 unpublish, rotate, expiry", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" }); });
  after(async () => { await h.close(); });
  test("unpublish: the link answers 404 at once", async () => {
    const r = await pub(h, { kind: "page", ref: "a", title: "A", doc: { md: "a" } });
    assert.equal((await get(h, r.json.path)).status, 200);
    assert.equal((await h.api("DELETE", "/v1/publish/" + r.json.id)).status, 200);
    const g = await get(h, r.json.path); assert.equal(g.status, 404); assert.doesNotMatch(g.text, /A<\/h1>/);
  });
  test("rotate: a new link, the old one stops working", async () => {
    const r = await pub(h, { kind: "page", ref: "b", title: "B", doc: { md: "b" } });
    const n = await h.api("POST", `/v1/publish/${r.json.id}/rotate`); assert.equal(n.status, 200); assert.notEqual(n.json.path, r.json.path);
    assert.equal((await get(h, r.json.path)).status, 404); assert.equal((await get(h, n.json.path)).status, 200);
  });
  test("expiry: past dates are refused; an expired link answers 410 and leaves the list", async () => {
    assert.equal((await pub(h, { kind: "page", ref: "c", title: "C", doc: { md: "c" }, expiresAt: Date.now() - 1000 })).status, 400);
    const r = await pub(h, { kind: "page", ref: "c", title: "C", doc: { md: "c" }, expiresAt: Date.now() + 3000 }); assert.equal(r.status, 201); // wide enough for a loaded machine (0.7 s flaked in wave K)
    assert.equal((await get(h, r.json.path)).status, 200);
    await new Promise(res => setTimeout(res, 3100));
    assert.equal((await get(h, r.json.path)).status, 410);
    assert.ok(!(await h.api("GET", "/v1/publish")).json.items.some(x => x.id === r.json.id));
  });
});

describe("PUB-S05 intake forms", () => {
  let h, f;
  const form = { kind: "form", ref: "project:prj", title: "Report a bug", doc: { desc: "Tell us what broke.", fields: [{ label: "Summary", type: "text", required: true, role: "title" }, { label: "Details", type: "textarea" }, { label: "Email", type: "email" }, { label: "Area", type: "select", options: ["App", "Server"] }], done: "Thanks, we got it." } };
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0", TRELLIS_SYNC_FORM_POST_MAX: "12" });
    await h.api("PUT", "/v1/data", { body: snap("A", { t1: task("t1", "SECRET-TASK") }) });
    f = (await pub(h, form)).json;
  });
  after(async () => { await h.close(); });
  test("the form page has the fields, a honeypot and a signed time token; posting only to itself", async () => {
    const g = await get(h, f.path);
    assert.match(g.text, /<form method="post" action="\/p\//); assert.match(g.text, /name="website"/); assert.ok(tokenOf(g.text));
    assert.match(g.headers.get("content-security-policy"), /form-action 'self'/); assert.doesNotMatch(g.headers.get("content-security-policy"), /sandbox/);
  });
  test("checks: token, required, select, e-mail, type, size", async () => {
    const t = tokenOf((await get(h, f.path)).text);
    assert.equal((await post(h, f.path, { f0: "x" })).status, 400, "no token");
    assert.equal((await post(h, f.path, { f0: "x", t: t.replace(/.$/, c => (c === "A" ? "B" : "A")) })).status, 400, "forged token");
    assert.equal((await post(h, f.path, { f1: "x", t })).status, 400, "required field");
    assert.equal((await post(h, f.path, { f0: "x", f3: "Other", t })).status, 400, "unknown choice");
    assert.equal((await post(h, f.path, { f0: "x", f2: "not-mail", t })).status, 400, "bad e-mail");
    assert.equal((await get(h, f.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 415);
    assert.equal((await post(h, f.path, { f0: "x", f1: "y".repeat(40000), t })).status, 413);
  });
  test("a valid answer becomes an Inbox task; the reply holds nothing of the account; the honeypot keeps nothing", async () => {
    const t = tokenOf((await get(h, f.path)).text);
    const r = await post(h, f.path, { f0: "Login button broken", f1: "It does nothing\non Safari", f2: "a@b.example", f3: "App", t });
    assert.equal(r.status, 200); assert.match(r.text, /Thanks, we got it\./); assert.doesNotMatch(r.text, /SECRET-TASK|\bt1\b/);
    let d = (await h.api("GET", "/v1/data")).json; let tk = Object.values(d.tasks).find(x => x.title === "Login button broken");
    assert.ok(tk && tk.status === "inbox" && !tk.projectId && /\*\*Details:\*\*\nIt does nothing/.test(tk.notes) && /Report a bug/.test(tk.notes) && tk.formSource.pub === f.id);
    const n0 = Object.keys(d.tasks).length;
    const hp = await post(h, f.path, { f0: "spam", website: "http://spam.example", t }); assert.equal(hp.status, 200);
    d = (await h.api("GET", "/v1/data")).json; assert.equal(Object.keys(d.tasks).length, n0, "honeypot answer dropped");
  });
  test("rate limit per IP and form", async () => {
    const t = tokenOf((await get(h, f.path)).text); let last = 0;
    for (let i = 0; i < 14; i++) last = (await post(h, f.path, { f0: "n" + i, t })).status;
    assert.equal(last, 429);
  });
  test("an answer sent faster than the minimum fill time is refused", async () => {
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "5000" });
    try { const f2 = (await pub(h2, form)).json; const t = tokenOf((await get(h2, f2.path)).text); const r = await post(h2, f2.path, { f0: "quick", t }); assert.equal(r.status, 400); assert.match(r.text, /quick/); }
    finally { await h2.close(); }
  });
});

describe("PUB-S06 end-to-end encrypted sync space", () => {
  let h;
  const env = { format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2", iter: 1 }, salt: "c2FsdA==", iv: "aXY=", data: "ZW5jcnlwdGVk" };
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" }); assert.equal((await h.api("PUT", "/v1/data", { body: env })).status, 200); });
  after(async () => { await h.close(); });
  test("the page publishes from the device's plain copy; the library stays an encrypted envelope", async () => {
    const r = await pub(h, { kind: "page", ref: "p", title: "Open notes", doc: { md: "Readable by link" } }); assert.equal(r.status, 201);
    assert.match((await get(h, r.json.path)).text, /Readable by link/);
    const d = (await h.api("GET", "/v1/data")).json; assert.equal(d.format, "trellis-sync-enc"); assert.ok(!JSON.stringify(d).includes("Readable by link"));
  });
  test("form answers wait for the device, which lists and then drops them", async () => {
    const f = (await pub(h, { kind: "form", ref: "x", title: "Ask", doc: { fields: [{ label: "Question", type: "text", required: true }] } })).json;
    const t = tokenOf((await get(h, f.path)).text);
    assert.equal((await post(h, f.path, { f0: "Where is it?", t })).status, 200);
    const l = await h.api("GET", `/v1/publish/${f.id}/submissions`); assert.equal(l.json.items.length, 1); assert.equal(l.json.items[0].fields[0].value, "Where is it?");
    assert.equal((await h.api("GET", "/v1/data")).json.format, "trellis-sync-enc");
    assert.equal((await h.api("GET", `/v1/publish`)).json.items.find(x => x.id === f.id).pending, 1);
    await h.api("DELETE", `/v1/publish/${f.id}/submissions?ids=${l.json.items[0].id}`);
    assert.equal((await h.api("GET", `/v1/publish/${f.id}/submissions`)).json.items.length, 0);
  });
});

describe("PUB-S07 limits", () => {
  let h;
  before(async () => { h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MAX_BYTES: "20000", TRELLIS_SYNC_AUTH_FAILURE_MAX: "5" }); });
  after(async () => { await h.close(); });
  test("oversized copies, unknown kinds and empty forms are refused", async () => {
    assert.equal((await pub(h, { kind: "page", ref: "x", title: "x", doc: { md: "y".repeat(30000) } })).status, 413);
    assert.equal((await pub(h, { kind: "secret", ref: "x", title: "x", doc: {} })).status, 400);
    assert.equal((await pub(h, { kind: "form", ref: "x", title: "x", doc: { fields: [{ label: "a", type: "file" }] } })).status, 400);
  });
  test("unknown links count as failed attempts and get throttled", async () => {
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await get(h, "/p/" + "A".repeat(31) + i)).status);
    assert.deepEqual(codes.slice(0, 5), [404, 404, 404, 404, 404]); assert.equal(codes[6], 429);
  });
});

describe("PUB-S08 published views: list / kanban layouts, visitor votes and comments, moderation, switch off", () => {
  let h, v;
  const fs = require("node:fs"); const path = require("node:path");
  const find = (d, name) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) { const r = find(p, name); if (r) return r; } else if (n.name === name) return p; } return null; };
  const doc = (ia, layout = "kanban") => ({ columns: ["Task", "State", "Priority"], rows: [["Ship it", "Next", "High"], ["Write docs", "Done", ""], ["Plan", "Next", ""]], keys: ["t1", "t2", "t3"], layout, group: 1, interact: ia });
  const pg = async () => (await get(h, v.path)).text;
  const send = form => get(h, v.path, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
  const talk = async () => (await h.api("GET", `/v1/publish/${v.id}/talk`)).json;
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" });
    await h.api("PUT", "/v1/data", { body: snap("A", { t1: task("t1", "SECRET-TASK") }) });
    v = (await pub(h, { kind: "view", ref: "view:project:p1", title: "Roadmap", doc: doc({ comments: true, votes: true }) })).json;
  });
  after(async () => { await h.close(); });
  test("kanban layout groups by the State column; strict CSP with form-action 'self', still no script", async () => {
    const g = await get(h, v.path); const csp = g.headers.get("content-security-policy");
    assert.match(g.text, /class="kb"/); assert.match(g.text, /<h2>Next <span class="muted">2<\/span><\/h2>/); assert.match(g.text, /<h2>Done <span class="muted">1<\/span><\/h2>/);
    assert.match(csp, /default-src 'none'/); assert.match(csp, /form-action 'self'/); assert.doesNotMatch(csp, /script-src/); assert.doesNotMatch(g.text, /<script/i);
    const nonce = /'nonce-([^']+)'/.exec(csp)[1]; assert.equal(g.text.split(`<style nonce="${nonce}">`).length - 1, 2, "both style blocks carry the nonce");
    const l = await pub(h, { kind: "view", ref: "view:filter:f", title: "List", doc: doc(undefined, "list") }); const gl = await get(h, l.json.path);
    assert.match(gl.text, /<ul class="vl">/); assert.doesNotMatch(gl.text, /<form/); assert.match(gl.headers.get("content-security-policy"), /sandbox/);
  });
  test("a vote counts once per visitor address and a second vote takes it back; addresses are not stored", async () => {
    const t = tokenOf(await pg());
    const r = await send({ a: "vote", k: "t1", t }); assert.equal(r.status, 303); assert.match(r.headers.get("location"), /#r-t1$/);
    assert.match(await pg(), /Vote for “Ship it” \(1 vote\)/);
    await send({ a: "vote", k: "t1", t }); assert.match(await pg(), /Vote for “Ship it” \(0 votes\)/);
    await send({ a: "vote", k: "t2", t });
    assert.equal((await send({ a: "vote", k: "nope", t })).status, 400, "unknown item");
    assert.equal((await send({ a: "vote", k: "t1" })).status, 400, "no token");
    assert.doesNotMatch(fs.readFileSync(find(h.dataDir, v.id + ".talk.json"), "utf8"), /127\.0\.0\.1|::1/);
  });
  test("comments are escaped plain text and size-capped; the honeypot keeps nothing", async () => {
    const t = tokenOf(await pg());
    assert.equal((await send({ a: "comment", k: "t2", n: "Ann <b>", c: "<script>alert(1)</script> nice [x](javascript:alert(2))", t })).status, 303);
    const p1 = await pg(); assert.match(p1, /&lt;script&gt;alert\(1\)&lt;\/script&gt; nice/); assert.match(p1, /Ann &lt;b&gt;/); assert.doesNotMatch(p1, /<script|href="javascript/i); assert.match(p1, /1 comment</);
    assert.equal((await send({ a: "comment", k: "t2", c: "spam", website: "http://x", t })).status, 303);
    assert.doesNotMatch(await pg(), />spam</);
    assert.equal((await send({ a: "comment", k: "t2", c: "   ", t })).status, 400);
    assert.equal((await send({ a: "comment", k: "t2", c: "y".repeat(40000), t })).status, 413);
    assert.equal((await talk()).comments.length, 1);
  });
  test("the owner hides, shows and deletes comments; visitors and other sync spaces can't moderate", async () => {
    const id = (await talk()).comments[0].id;
    assert.equal((await h.api("GET", `/v1/publish/${v.id}/talk`, { token: "" })).status, 401);
    assert.equal((await h.api("POST", `/v1/publish/${v.id}/talk`, { body: { op: "hide", ids: [id] }, token: TOKEN_B })).status, 404, "another sync space");
    assert.equal((await h.api("POST", `/v1/publish/${v.id}/talk`, { body: { op: "hide", ids: [id] } })).json.changed, 1);
    assert.doesNotMatch(await pg(), /alert\(1\)/);
    await h.api("POST", `/v1/publish/${v.id}/talk`, { body: { op: "show", ids: [id] } }); assert.match(await pg(), /alert\(1\)/);
    await h.api("POST", `/v1/publish/${v.id}/talk`, { body: { op: "delete", ids: [id] } }); assert.equal((await talk()).comments.length, 0);
    assert.equal((await talk()).votes.t2, 1);
    assert.equal((await h.api("GET", "/v1/publish")).json.items.find(x => x.id === v.id).comments, 0);
  });
  test("approve first: a new comment waits hidden until the owner shows it", async () => {
    await h.api("PUT", "/v1/publish/" + v.id, { body: { doc: doc({ comments: true, votes: true, approve: true }) } });
    const t = tokenOf(await pg()); const r = await send({ a: "comment", k: "t3", c: "Held comment", t });
    assert.equal(r.status, 303); assert.match(r.headers.get("location"), /\?sent=held#r-t3$/, "R10P-PL3: the visitor comes back to a thank-you");
    assert.match((await get(h, v.path + "?sent=held")).text, /your comment was sent\. It appears once the owner approves it/, "R10P-PL3: the page says the comment waits for approval");
    assert.doesNotMatch(await pg(), /Held comment|your comment was sent/); const tk = await talk(); assert.equal(tk.comments[0].st, "held");
    assert.equal((await h.api("GET", "/v1/publish")).json.items.find(x => x.id === v.id).held, 1);
    await h.api("POST", `/v1/publish/${v.id}/talk`, { body: { op: "show", ids: [tk.comments[0].id] } }); assert.match(await pg(), /Held comment/);
  });
  test("comments are rate-limited per address", async () => {
    const t = tokenOf(await pg()); const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await send({ a: "comment", k: "t1", c: "n" + i, t })).status);
    assert.equal(codes[codes.length - 1], 429);
  });
  test("switched off per view: no forms on the page, posts refused; unpublish removes the talk", async () => {
    await h.api("PUT", "/v1/publish/" + v.id, { body: { doc: doc({ comments: false, votes: false }) } });
    const g = await get(h, v.path); assert.doesNotMatch(g.text, /<form|Held comment/); assert.match(g.headers.get("content-security-policy"), /sandbox/);
    assert.equal((await send({ a: "vote", k: "t1", t: "x" })).status, 403);
    const f = find(h.dataDir, v.id + ".talk.json"); assert.ok(f);
    await h.api("DELETE", "/v1/publish/" + v.id); assert.ok(!fs.existsSync(f));
  });
});

describe("PUB-S09 security review v80: vote stuffing, address keys, storage, held comments, item ids", () => {
  let h, v;
  const fs = require("node:fs"); const path = require("node:path");
  const find = (d, name) => { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) { const r = find(p, name); if (r) return r; } else if (n.name === name) return p; } return null; };
  const doc = ia => ({ columns: ["Task", "State"], rows: [["Ship it", "Next"], ["Write docs", "Done"]], keys: ["k1", "k2"], layout: "list", interact: ia });
  const from = ip => ({ "X-Forwarded-For": ip });
  const page = async ip => (await get(h, v.path, { headers: from(ip) })).text;
  const send = (form, ip) => get(h, v.path, { method: "POST", redirect: "manual", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, from(ip)), body: new URLSearchParams(form).toString() });
  const votes = async () => (await h.api("GET", `/v1/publish/${v.id}/talk`)).json.votes;
  const talkFile = () => find(h.dataDir, v.id + ".talk.json");
  before(async () => {
    h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0", TRELLIS_SYNC_TRUST_PROXY: "1", TRELLIS_SYNC_VOTE_VIEW_MAX: "8" });
    v = (await pub(h, { kind: "view", ref: "view:project:p9", title: "Ideas", doc: doc({ votes: true, comments: true }) })).json;
  });
  after(async () => { await h.close(); });
  test("the address is the rightmost X-Forwarded-For hop: a spoofed leftmost entry is the same voter", async () => {
    const t = tokenOf(await page("1.1.1.1, 198.51.100.7"));
    assert.equal((await send({ a: "vote", k: "k1", t }, "1.1.1.1, 198.51.100.7")).status, 303);
    assert.equal((await send({ a: "vote", k: "k1", t }, "2.2.2.2, 198.51.100.7")).status, 303);
    assert.equal((await votes()).k1, undefined, "the second vote took the first back (one voter)");
  });
  test("IPv6 addresses of one /64 are one voter", async () => {
    const t = tokenOf(await page("2001:db8:1:2::1"));
    await send({ a: "vote", k: "k2", t }, "2001:db8:1:2::1"); await send({ a: "vote", k: "k2", t }, "2001:db8:1:2:ffff::9");
    assert.equal((await votes()).k2, undefined);
  });
  test("a vote or comment token is bound to the address that fetched the page", async () => {
    const t = tokenOf(await page("203.0.113.1"));
    assert.equal((await send({ a: "vote", k: "k1", t }, "203.0.113.2")).status, 400, "replayed from another address");
    assert.equal((await send({ a: "comment", k: "k1", c: "hi", t }, "203.0.113.2")).status, 400);
    assert.equal((await send({ a: "vote", k: "k1", t }, "203.0.113.1")).status, 303);
  });
  test("votes per view are limited from every address together", async () => {
    const codes = [];
    for (let i = 10; i < 20; i++) { const ip = "192.0.2." + i; const t = tokenOf(await page(ip)); codes.push((await send({ a: "vote", k: "k2", t }, ip)).status); }
    assert.ok(codes.includes(429), "the per-view limit answers 429: " + codes);
  });
  test("a view holds at most 5000 votes in all; taking a vote back still works", async () => {
    const f = talkFile(); const tk = JSON.parse(fs.readFileSync(f, "utf8")); tk.v = { k1: Array.from({ length: 5000 }, (_, i) => "x" + i) }; fs.writeFileSync(f, JSON.stringify(tk));
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0", TRELLIS_SYNC_TRUST_PROXY: "1" });
    try {
      const v2 = (await pub(h2, { kind: "view", ref: "view:project:p8", title: "Full", doc: doc({ votes: true }) })).json;
      const t0 = tokenOf((await get(h2, v2.path, { headers: from("10.0.0.1") })).text);
      await get(h2, v2.path, { method: "POST", redirect: "manual", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, from("10.0.0.1")), body: new URLSearchParams({ a: "vote", k: "k1", t: t0 }).toString() });
      const f2 = find(h2.dataDir, v2.id + ".talk.json"); const tk2 = JSON.parse(fs.readFileSync(f2, "utf8")); tk2.v.k2 = Array.from({ length: 4999 }, (_, i) => "y" + i); fs.writeFileSync(f2, JSON.stringify(tk2));
      const post2 = (ip, k) => get(h2, v2.path, { method: "GET", headers: from(ip) }).then(r => get(h2, v2.path, { method: "POST", redirect: "manual", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, from(ip)), body: new URLSearchParams({ a: "vote", k, t: tokenOf(r.text) }).toString() }));
      assert.equal((await post2("10.0.0.2", "k1")).status, 507, "full: a new vote is refused");
      assert.equal((await post2("10.0.0.1", "k1")).status, 303, "taking one's vote back works");
      assert.equal((await post2("10.0.0.2", "k1")).status, 303, "then there is room again");
    } finally { await h2.close(); }
  });
  test("held comments have their own cap and don't block approved discussion; the owner sees heldFull", async () => {
    const f = talkFile(); const tk = JSON.parse(fs.readFileSync(f, "utf8"));
    tk.v = {}; tk.c = Array.from({ length: 200 }, (_, i) => ({ id: "h" + i, k: "k1", at: 1, name: "", text: "spam " + i, st: "held" })); fs.writeFileSync(f, JSON.stringify(tk));
    const ip = "198.51.100.50"; let t = tokenOf(await page(ip));
    assert.equal((await send({ a: "comment", k: "k1", c: "A real comment", t }, ip)).status, 303, "with approve off, 200 held comments (over 100 on the item) don't block a new one");
    await h.api("PUT", "/v1/publish/" + v.id, { body: { doc: doc({ votes: true, comments: true, approve: true }) } });
    t = tokenOf(await page(ip)); const r = await send({ a: "comment", k: "k2", c: "One more", t }, ip);
    assert.equal(r.status, 507); assert.match(r.text, /waiting for the owner/);
    const tg = (await h.api("GET", `/v1/publish/${v.id}/talk`)).json; assert.equal(tg.heldFull, true); assert.equal(tg.held, 200);
    assert.equal((await h.api("GET", "/v1/publish")).json.items.find(x => x.id === v.id).heldFull, true);
  });
  test("a read-only view carries no item keys: no keys stored, no r-<id> anchors", async () => {
    const ro = (await pub(h, { kind: "view", ref: "view:project:p7", title: "Read only", doc: doc(undefined) })).json;
    const g = await get(h, ro.path); assert.doesNotMatch(g.text, /id="r-|\bk1\b/); // \b: a random CSP nonce may hold "k1"
    assert.doesNotMatch(fs.readFileSync(find(h.dataDir, ro.id + ".json"), "utf8"), /"keys"/);
  });
  test("talk files count against the namespace's storage budget", async () => {
    const h3 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0", TRELLIS_SYNC_STORAGE_QUOTA_BYTES: "600", TRELLIS_SYNC_TALK_POST_MAX: "100", TRELLIS_SYNC_TALK_VIEW_MAX: "100" });
    try {
      const v3 = (await pub(h3, { kind: "view", ref: "view:project:p6", title: "Quota", doc: doc({ comments: true }) })).json;
      const codes = [];
      for (let i = 0; i < 8; i++) { const t = tokenOf((await get(h3, v3.path)).text); codes.push((await get(h3, v3.path, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ a: "comment", k: "k1", c: "x".repeat(150), t }).toString() })).status); }
      assert.ok(codes.includes(303) && codes[codes.length - 1] === 507, "comments stop at the budget with 507: " + codes);
    } finally { await h3.close(); }
  });
});
