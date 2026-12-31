"use strict";
/* node test/link-providers.test.js — URL-scheme link providers and the input gate (test ids LPV-xx): js/core/url-scheme.js
   and js/core/link-providers.js run in a vm context with a small in-memory app (tasks, device meta, modal, toasts) and
   Node's WebCrypto. Covers: creating is refused by default; pairing (allow / deny, one dialog at a time, x-success scheme
   filtering); hash-only, device-local storage; constant-time compare; expiry; revoke and revoke all; create-only scope;
   Ask each time vs Add silently; the rate and batch limits; provenance (activity by "link") and RTC.ext; the store left out
   of sync snapshots, exports and backups; update / json update with the URL token unchanged; the gate refusing unknown
   actions and parameters, oversized, control-character, prototype and malformed JSON input before any effect. */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const nodeCrypto = require("node:crypto");
const APP = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(APP, f), "utf8");
const SM = require("../lib/sync-merge.js");

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const sha = s => nodeCrypto.createHash("sha256").update(s).digest("hex");
const tick = () => new Promise(r => setImmediate(r));
// waits by time, not by a count of turns: a loaded CI runner (coverage runs four files at once) needs more turns
async function until(fn, what) { const end = Date.now() + 5000; while (Date.now() < end) { if (fn()) return; await tick(); } if (fn()) return; throw new Error("timed out waiting for " + what); }

/** A fresh page-like context with url-scheme.js loaded (link-providers.js loads through lzJS, as in the page). */
function makePage(opts = {}) {
  const metaStore = {}; const toasts = []; const opened = []; const saves = []; let modal = ""; let nid = 0; let rnd = 0;
  const S = { tasks: {}, projects: {}, settings: { urlToken: opts.urlToken || null }, ui: {}, ready: true };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fill = (fb, v) => String(fb || "").replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
  const crypto = { subtle: nodeCrypto.webcrypto.subtle, getRandomValues: a => { rnd++; return nodeCrypto.webcrypto.getRandomValues(a); } };
  const ctx = {
    console, URL, URLSearchParams, TextEncoder, btoa, crypto, setImmediate, queueMicrotask,
    setTimeout: () => 0,
    S, esc, toast: m => toasts.push(String(m)),
    LXP: () => (k, fb, v) => fill(fb, v), LX: (k, fb, v) => fill(fb, v),
    today: () => "2026-11-16", addDays: (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
    newId: () => "t" + (++nid), activeProjects: () => Object.values(S.projects).filter(p => !p.deletedAt), visibleAreas: () => [],
    isPlainObj: o => !!o && typeof o === "object" && !Array.isArray(o),
    createTask: (f, o = {}) => { const t = Object.assign({ id: "t" + (++nid), status: "inbox", tags: [], steps: [], reminders: [], notes: "" }, f); t.activity = [{ at: 1, field: "created", from: null, to: null, by: o.by || "you" }]; S.tasks[t.id] = t; return t; },
    quickAdd: (text, d) => ctx.createTask(Object.assign({ title: text }, d)),
    updateTask: (id, f) => Object.assign(S.tasks[id], f), saveTask: t => saves.push(t.id), saveProject: () => {}, saveSettings: () => {},
    createProject: f => { const p = Object.assign({ id: "p" + (++nid), sections: [] }, f); S.projects[p.id] = p; return p; },
    completeTask: id => { S.tasks[id].status = "done"; }, reopenTask: id => { S.tasks[id].status = "next"; }, isDoneStatus: t => t.status === "done",
    go: r => { S.route = r; }, scheduleRender: () => {}, refreshSettingsPage: () => {},
    URL_ACTIONS: [], SETTINGS_SECTIONS: [], SETTINGS_CATEGORY_OF: {}, ACT: {}, FixesUI: {},
    Lazy: { loaded: () => true, load: () => Promise.resolve(), group: () => ({}), settings: () => ({}) }, // group / settings: js/core/url-scheme.js registers its Settings section (Lazy group "fx-url")
    navigator: {}, location: { search: "", pathname: "/", hash: "" }, history: { replaceState() {} },
    openModal: h => { modal = h; }, closeModal: () => { modal = ""; },
    document: { querySelector: sel => { const m = /\[(data-[\w-]+)/.exec(sel); return m && modal.includes(m[1]) ? { disabled: true } : null; }, createElement: () => ({ style: {}, click() {}, remove() {} }), body: { appendChild() {} } },
    TrellisStorage: { meta: { get: (k, d) => (k in metaStore ? JSON.parse(JSON.stringify(metaStore[k])) : d), set: (k, v) => { metaStore[k] = JSON.parse(JSON.stringify(v)); return v; }, all: () => JSON.parse(JSON.stringify(metaStore)) } },
  };
  ctx.window = ctx; ctx.TRELLIS_PLATFORM = "test";
  vm.createContext(ctx);
  ctx.TrellisSyncMerge = SM; ctx.SafeJSON = SM.safeJSON; // lib/sync-merge.js (the page loads it before core.js)
  ctx.lzJS = f => { assert.strictEqual(f, "core/link-providers"); if (!ctx.lpLoaded) { vm.runInContext(read("js/core/link-providers.js") + "\nglobalThis.LinkProvidersRef = LinkProviders;", ctx, { filename: "js/core/link-providers.js" }); ctx.lpLoaded = true; } return Promise.resolve(); };
  vm.runInContext(read("js/core/url-scheme.js"), ctx, { filename: "js/core/url-scheme.js" });
  const P = {
    ctx, S, metaStore, toasts, opened, saves, modal: () => modal, rnd: () => rnd,
    url: (a, p, raw) => ctx.trellisUrlAction(a, p, raw),
    link: raw => ctx.trellisOpenLink(raw),
    settle: async () => { await tick(); const l = ctx.FixesUI.lastLink; ctx.FixesUI.lastLink = null; return l ? l : undefined; },
    LP: async () => { await ctx.lzJS("core/link-providers"); const L = ctx.LinkProvidersRef; L.openUrl = u => opened.push(u); return L; },
    count: () => Object.keys(S.tasks).length,
    /** Pair client in the dialog and answer it; → the token (from x-success or the shown field). */
    pair: async (client, o = {}, cb = "") => { P.url("pair", Object.assign({ client }, cb ? { "x-success": cb } : {})); const L = await P.LP(); await P.settle(); await until(() => modal.includes("data-lp-pair"), "pair dialog"); const r = await L.answerPair(true, o); return r.token; },
    run: async (a, p, raw) => { const r = P.url(a, p, raw); await tick(); const l = ctx.FixesUI.lastLink; ctx.FixesUI.lastLink = null; if (l) await l; return r; },
    stored: () => (metaStore.linkProviders || { list: [] }).list,
  };
  return P;
}

test("LPV-01 default: add / json / add-project / paste without a token are refused, with a toast pointing to Settings", async () => {
  const P = makePage();
  for (const [a, p] of [["add", { title: "Buy milk" }], ["add", { text: "Buy milk", when: "today" }], ["json", { data: JSON.stringify([{ type: "to-do", attributes: { title: "J" } }]) }], ["add-project", { title: "Trip", "to-dos": "a\nb" }], ["paste", { content: "- X" }]]) {
    P.toasts.length = 0; assert.strictEqual(await P.run(a, p), true, a + " is handled (refused)");
    assert.strictEqual(P.count(), 0, a + " made nothing"); assert.ok(/Settings/.test(P.toasts.join()), a + ": toast names Settings: " + P.toasts.join());
  }
  P.toasts.length = 0; await P.run("add", { title: "Bad", token: "tlp_" + "a".repeat(64) });
  assert.strictEqual(P.count(), 0, "an unknown token adds nothing"); assert.ok(/unknown, expired or revoked/.test(P.toasts.join()));
  assert.strictEqual(await P.run(null, null, "trellis://add?text=Hi"), true); assert.strictEqual(P.count(), 0, "raw link without a token");
  assert.strictEqual(P.url("add", { sheet: "1" }), false, "capture?sheet=1 (no text) still goes to the capture sheet");
});

test("LPV-02 pair: the dialog escapes the name; Allow stores a hash-only, create-scoped entry and shows the token once", async () => {
  const P = makePage();
  P.url("pair", { client: "<b>Raycast</b>" }); await P.LP(); await P.settle();
  assert.ok(P.modal().includes("&lt;b&gt;Raycast&lt;/b&gt;") && !P.modal().includes("<b>Raycast"), "client name escaped");
  assert.ok(/name="days"[\s\S]*value="90" selected/.test(P.modal()) && /value="ask" checked/.test(P.modal()), "defaults: 90 days, Ask each time");
  const L = await P.LP(); const r0 = P.rnd(); const r = await L.answerPair(true, { days: "30", mode: "silent" });
  assert.ok(/^tlp_[0-9a-f]{64}$/.test(r.token), "32-byte token"); assert.ok(P.rnd() > r0, "made with crypto.getRandomValues");
  assert.ok(P.modal().includes("data-lp-tok") && P.modal().includes(r.token), "no x-success: the token is shown once");
  const e = P.stored()[0]; assert.deepStrictEqual(Object.keys(e).sort(), ["client", "createdAt", "created", "expiresAt", "hash", "id", "lastUsedAt", "mode", "scope"].sort());
  assert.strictEqual(e.hash, sha(r.token)); assert.strictEqual(e.scope, "create"); assert.strictEqual(e.mode, "silent"); assert.strictEqual(e.expiresAt - e.createdAt, 30 * 864e5);
  assert.ok(!JSON.stringify(P.metaStore).includes(r.token.slice(4)), "the token itself is stored nowhere");
  assert.ok(!JSON.stringify(P.S.settings).includes(e.hash) && !("linkProviders" in P.S.settings), "not in settings");
  P.url("pair", { client: "Long" + "x".repeat(60) }); assert.ok(/too long/.test(P.toasts.pop()), "client name capped");
});

test("LPV-03 deny: no entry, x-error opened (only an app scheme); one pending pair dialog at a time, repeats ignored", async () => {
  const P = makePage(); const L = await P.LP();
  P.url("pair", { client: "Alfred", "x-error": "alfred://cb/err" }); await P.settle();
  assert.strictEqual(L.pairRequest("Other", {}), false, "a second request while the dialog is open is ignored");
  assert.ok(P.modal().includes("Alfred") && !P.modal().includes("Other"));
  assert.strictEqual(await L.answerPair(false), null); assert.strictEqual(P.stored().length, 0, "nothing stored");
  assert.deepStrictEqual(P.opened, ["alfred://cb/err?error=denied"]);
  P.url("pair", { client: "Web", "x-error": "https://evil.test/x" }); await P.settle(); await L.answerPair(false);
  assert.strictEqual(P.opened.length, 1, "an https x-error is never opened");
});

test("LPV-04 x-success: only an app callback scheme gets the token (token= and client= appended); others show it instead", async () => {
  const P = makePage();
  const tok = await P.pair("Shortcuts", {}, "shortcuts://x-callback-url/done?a=1");
  const u = new URL(P.opened[0]); assert.strictEqual(u.protocol, "shortcuts:"); assert.strictEqual(u.searchParams.get("token"), tok); assert.strictEqual(u.searchParams.get("client"), "Shortcuts"); assert.strictEqual(u.searchParams.get("a"), "1");
  assert.ok(!P.modal().includes(tok), "not shown when sent back");
  for (const bad of ["https://evil.test/cb", "http://x.test", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "blob:https://x/1", "vbscript:x", "trellis://add", "JavaScript:alert(1)", " shortcuts://x"]) {
    P.opened.length = 0; const t = await P.pair("C", {}, bad);
    assert.strictEqual(P.opened.length, 0, bad + " is not opened"); assert.ok(P.modal().includes(t), bad + ": the token is shown instead");
  }
  for (const s of ["https://x.test", "javascript:x", "data:x"]) assert.strictEqual(P.ctx.FixesUI.cbScheme(s), "", s);
  assert.strictEqual(P.ctx.FixesUI.cbScheme("raycast://extensions/x"), "raycast");
  P.toasts.length = 0; assert.strictEqual(P.url("show", { id: "today", "x-success": "https://evil.test" }), true); assert.ok(/callback/.test(P.toasts.join()), "other actions refuse an unsafe callback outright");
});

test("LPV-05 Add silently: the task is made, marked by: link / via: client, and RTC.ext treats it as external; lastUsedAt and count", async () => {
  const P = makePage(); const tok = await P.pair("Tasker", { mode: "silent" });
  await P.run("add", { title: "From Tasker", tags: "phone", token: tok });
  const t = Object.values(P.S.tasks)[0]; assert.ok(t && t.title === "From Tasker" && t.tags.includes("phone"), "created");
  assert.strictEqual(t.activity[0].by, "link"); assert.strictEqual(t.activity[0].via, "Tasker"); assert.ok(P.saves.includes(t.id), "saved");
  const e = P.stored()[0]; assert.strictEqual(e.created, 1); assert.ok(e.lastUsedAt > 0);
  await P.run(null, null, "trellis://add?text=Two%0ALines&token=" + tok); assert.strictEqual(P.count(), 2, "a raw add link with text (quick add)"); assert.strictEqual(Object.values(P.S.tasks)[1].activity[0].via, "Tasker");
  // RTC.ext from js/security/client-hardening.js
  const src = read("js/security/client-hardening.js"); const line = /RTC\.ext = (t => [^\n]+);\n/.exec(src)[1];
  const ext = vm.runInNewContext("(" + line + ")"); assert.strictEqual(ext(t), true, "RTC.ext sees a link task as external"); assert.strictEqual(ext({ activity: [{ by: "you" }] }), false); assert.strictEqual(ext({ activity: [{ by: "connector" }] }), true, "RTC.ext sees a task from the server's connect endpoint as external, by provenance alone");
});

test("LPV-06 Ask each time: the confirmation shows the (escaped) task; Don't add makes nothing, Add makes it", async () => {
  const P = makePage(); const tok = await P.pair("Raycast", {}); const L = await P.LP();
  P.url("add", { title: "<img src=x>", token: tok }); const pr = P.ctx.FixesUI.lastLink;
  await until(() => P.modal().includes("data-lp-ask"), "ask dialog");
  assert.ok(P.modal().includes("&lt;img src=x&gt;") && !P.modal().includes("<img"), "escaped"); assert.ok(P.modal().includes("Raycast"));
  L.answerAsk(false); assert.strictEqual(await pr, false); assert.strictEqual(P.count(), 0, "Don't add");
  P.url("add", { title: "Yes please", token: tok }); const pr2 = P.ctx.FixesUI.lastLink; await until(() => P.modal().includes("data-lp-ask"), "ask dialog");
  P.toasts.length = 0; P.url("add", { title: "Meanwhile", token: tok }); await P.ctx.FixesUI.lastLink; assert.ok(/waiting for your answer/.test(P.toasts.join()), "one confirmation at a time");
  L.answerAsk(true); assert.strictEqual(await pr2, true); assert.deepStrictEqual(Object.values(P.S.tasks).map(t => t.title), ["Yes please"]);
});

test("LPV-07 expiry prunes the entry and refuses its token; revoke and revoke all", async () => {
  const P = makePage(); const a = await P.pair("A", { mode: "silent", days: 7 }); const b = await P.pair("B", { mode: "silent" }); const c = await P.pair("C", { mode: "silent" }); const L = await P.LP();
  vm.runInContext("globalThis.__realNow = Date.now; Date.now = () => __realNow() + 8 * 864e5;", P.ctx);
  P.toasts.length = 0; await P.run("add", { title: "late", token: a }); assert.strictEqual(P.count(), 0, "expired token refused"); assert.ok(/expired/.test(P.toasts.join()));
  assert.deepStrictEqual(P.stored().map(e => e.client), ["B", "C"], "the expired entry is pruned");
  vm.runInContext("Date.now = __realNow;", P.ctx);
  const idB = P.stored()[0].id; P.ctx.ACT["lp-revoke"]({ dataset: { id: idB } }); assert.deepStrictEqual(P.stored().map(e => e.client), ["C"]);
  await P.run("add", { title: "revoked", token: b }); assert.strictEqual(P.count(), 0, "revoked token refused");
  await P.run("add", { title: "ok", token: c }); assert.strictEqual(P.count(), 1);
  P.ctx.ACT["lp-revoke-all"](); assert.strictEqual(P.stored().length, 0); await P.run("add", { title: "none", token: c }); assert.strictEqual(P.count(), 1, "revoke all");
  assert.strictEqual(L.list().length, 0);
});

test("LPV-08 constant-time compare: ctEq is exact, has no early exit, and find() compares every entry", async () => {
  const P = makePage(); const eq = P.ctx.FixesUI.ctEq;
  assert.ok(eq("abc", "abc") && !eq("abc", "abd") && !eq("abc", "ab") && !eq("", "a") && eq("", ""));
  const src = read("js/core/url-scheme.js"); const fn = /function ctEq[^\n]+/.exec(src)[0]; assert.ok(!/return false|break/.test(fn), "no early exit");
  const lp = read("js/core/link-providers.js"); const find = /async function find[\s\S]*?\n  \}/.exec(lp)[0];
  assert.ok(/for \(const e of list\(\)\) \{ const same = FXU\.ctEq\(e\.hash, h\)/.test(find) && !/return e|break/.test(find), "every entry, hashes compared with ctEq");
});

test("LPV-09 create-only: a provider token never updates, completes or deletes", async () => {
  const P = makePage(); const tok = await P.pair("Alfred", { mode: "silent" });
  const t = P.ctx.createTask({ title: "Existing", status: "next" }); const n = P.count();
  P.toasts.length = 0; await P.run("json", { data: JSON.stringify([{ type: "to-do", operation: "update", id: t.id, attributes: { title: "Hacked", completed: true } }]), token: tok });
  assert.strictEqual(P.S.tasks[t.id].title, "Existing"); assert.strictEqual(P.S.tasks[t.id].status, "next"); assert.ok(/only add/.test(P.toasts.join()));
  await P.run("json", { data: JSON.stringify([{ type: "to-do", attributes: { title: "New one" } }, { type: "to-do", operation: "update", id: t.id, attributes: { title: "Hacked" } }]), token: tok });
  assert.strictEqual(P.count(), n, "a mixed link is refused whole");
  P.toasts.length = 0; assert.strictEqual(P.url("update", { id: t.id, title: "Hacked", token: tok }), true); assert.strictEqual(P.S.tasks[t.id].title, "Existing"); assert.ok(/unknown parameter/.test(P.toasts.join()), "update takes no provider token");
  await P.run("update", { id: t.id, completed: "true", "auth-token": "0".repeat(24) }); assert.strictEqual(P.S.tasks[t.id].status, "next", "a wrong URL token is refused");
});

test("LPV-10 limits: 30 create links per provider per minute, 50 items per link (constants in FixesUI.LINK_LIMITS)", async () => {
  const P = makePage(); const tok = await P.pair("Bookmarklet", { mode: "silent" }); const LIM = P.ctx.FixesUI.LINK_LIMITS;
  assert.strictEqual(LIM.perMinute, 30); assert.strictEqual(LIM.batch, 50);
  for (let i = 0; i < 30; i++) await P.run("add", { title: "n" + i, token: tok });
  assert.strictEqual(P.count(), 30); P.toasts.length = 0; await P.run("add", { title: "too many", token: tok });
  assert.strictEqual(P.count(), 30, "the 31st in a minute is refused"); assert.ok(/Too many links/.test(P.toasts.join()));
  const tok2 = await P.pair("Other", { mode: "silent" }); await P.run("add", { title: "other provider", token: tok2 }); assert.strictEqual(P.count(), 31, "per provider");
  const todos = n => JSON.stringify(Array.from({ length: n }, (x, i) => ({ type: "to-do", attributes: { title: "j" + i } })));
  const P2 = makePage(); const t2 = await P2.pair("J", { mode: "silent" });
  P2.toasts.length = 0; await P2.run("json", { data: todos(51), token: t2 }); assert.strictEqual(P2.count(), 0, "51 items refused"); assert.ok(/too long or has too many/.test(P2.toasts.join()));
  await P2.run("json", { data: todos(50), token: t2 }); assert.strictEqual(P2.count(), 50, "50 items allowed");
  await P2.run("add", { title: "x", titles: Array.from({ length: 51 }, (x, i) => "l" + i).join("\n"), token: t2 }); assert.strictEqual(P2.count(), 50, "titles: 51 lines refused");
  await P2.run("add-project", { title: "Big", "to-dos": Array.from({ length: 51 }, (x, i) => "l" + i).join("\n"), token: t2 }); assert.strictEqual(Object.keys(P2.S.projects).length, 0, "add-project: 51 to-dos refused");
});

test("LPV-11 the URL token: update / json update unchanged, add accepted, every new task marked", async () => {
  const P = makePage({ urlToken: "0123456789abcdef01234567" }); const tok = P.S.settings.urlToken;
  const t = P.ctx.createTask({ title: "Target", status: "next" });
  P.toasts.length = 0; P.url("update", { id: t.id, title: "Renamed" }); assert.strictEqual(P.S.tasks[t.id].title, "Target"); assert.ok(/URL token/.test(P.toasts.join()), "update without the token refused");
  assert.strictEqual(P.url("update", { id: t.id, "auth-token": tok, title: "Renamed", "append-notes": "more" }), true); assert.strictEqual(P.S.tasks[t.id].title, "Renamed"); assert.ok(/more/.test(P.S.tasks[t.id].notes));
  await P.run(null, null, "trellis://update?id=" + t.id + "&auth-token=" + tok + "&completed=true"); assert.strictEqual(P.S.tasks[t.id].status, "done", "raw update link");
  await P.run("json", { data: JSON.stringify([{ type: "to-do", operation: "update", id: t.id, attributes: { title: "Via json" } }]), "auth-token": tok }); assert.strictEqual(P.S.tasks[t.id].title, "Via json");
  const n = P.count(); assert.strictEqual(P.url("add", { title: "Master add", "auth-token": tok }), true); assert.strictEqual(P.count(), n + 1, "add with the URL token runs at once");
  const m = Object.values(P.S.tasks).find(x => x.title === "Master add"); assert.strictEqual(m.activity[0].by, "link");
  await P.run("add", { title: "wrong", "auth-token": "f".repeat(24) }); assert.strictEqual(P.count(), n + 1, "a wrong URL token adds nothing");
});

test("LPV-12 the gate refuses unknown actions and parameters, duplicates and prototype keys before any effect", async () => {
  const P = makePage({ urlToken: "0123456789abcdef01234567" }); const tok = await P.pair("G", { mode: "silent" });
  const meta0 = JSON.stringify(P.metaStore);
  const refused = async (label, a, p, raw) => { P.toasts.length = 0; const n = P.count(); assert.strictEqual(await P.run(a, p, raw), true, label); assert.strictEqual(P.count(), n, label + ": nothing made"); assert.ok(/refused that link/.test(P.toasts.join()), label + ": " + P.toasts.join()); };
  await refused("unknown action", "delete", { id: "x" });
  await refused("unknown action (raw)", null, null, "trellis://nuke?all=1");
  await refused("unknown parameter", "add", { title: "x", token: tok, evil: "1" });
  await refused("prototype key (raw)", null, null, "trellis://add?text=x&__proto__=y&token=" + tok);
  await refused("constructor key", "add", JSON.parse('{"title":"x","constructor":"y"}'));
  await refused("duplicate parameter (raw)", null, null, "trellis://add?text=a&text=b&token=" + tok);
  await refused("token in the wrong format", "add", { title: "x", token: "tlp_short" });
  await refused("non-string value", "add", { title: { a: 1 }, token: tok });
  await refused("not a trellis link", null, null, "https://evil.test/?a=1");
  assert.strictEqual(JSON.stringify(P.metaStore), meta0, "no provider was touched");
  assert.ok(P.Object === undefined && ({}).polluted === undefined, "no prototype pollution");
});

test("LPV-13 the gate caps lengths and refuses control characters; NFC; tab and newline only in multi-line fields", async () => {
  const P = makePage(); const tok = await P.pair("G", { mode: "silent" });
  const refused = async (label, p) => { P.toasts.length = 0; const n = P.count(); await P.run("add", Object.assign({ token: tok }, p)); assert.strictEqual(P.count(), n, label); assert.ok(/refused/.test(P.toasts.join()), label + ": " + P.toasts.join()); };
  await refused("title over 1000", { title: "x".repeat(1001) });
  await refused("notes over 20000", { title: "x", notes: "y".repeat(20001) });
  await refused("NUL in the title", { title: "a\u0000b" });
  await refused("bell in the title", { title: "a\u0007b" });
  await refused("tab in the title", { title: "a\tb" });
  await refused("newline in the title", { title: "a\nb" });
  await refused("C1 control in notes", { title: "x", notes: "a\u0085b" });
  await refused("line separator", { title: "a\u2028b" });
  await refused("lone surrogate", { title: "a\ud800b" });
  await refused("bad date", { title: "x", deadline: "tomorrow" });
  await refused("bad when", { title: "x", when: "<script>" });
  await refused("51 tags", { title: "x", tags: Array.from({ length: 51 }, (x, i) => "t" + i).join(",") });
  await refused("tag too long", { title: "x", tags: "t".repeat(65) });
  await refused("bad list id", { title: "x", "list-id": "a b" });
  await refused("bad bool", { title: "x", completed: "maybe" });
  P.toasts.length = 0; await P.run("add", { title: "e\u0301te", notes: "line 1\n\tline 2\r\nline 3", token: tok });
  const t = Object.values(P.S.tasks).pop(); assert.strictEqual(t.title, "\u00e9te", "NFC"); assert.strictEqual(t.notes, "line 1\n\tline 2\nline 3", "tab / newline kept in notes (CR LF read as a newline)");
});

test("LPV-14 json: malformed, too deep, prototype keys, unknown keys or wrong types are refused before any effect", async () => {
  const P = makePage(); const tok = await P.pair("J", { mode: "silent" }); const L = await P.LP();
  const bad = [
    ["malformed", "[{"], ["not JSON", "hello"], ["prototype key", '[{"type":"to-do","attributes":{"title":"x","__proto__":{"polluted":1}}}]'],
    ["too deep", "[".repeat(12) + "]".repeat(12)], ["unknown top key", JSON.stringify([{ type: "to-do", attributes: { title: "x" }, evil: 1 }])],
    ["unknown attribute", JSON.stringify([{ type: "to-do", attributes: { title: "x", script: "y" } }])], ["unknown type", JSON.stringify([{ type: "area", attributes: { title: "x" } }])],
    ["no title", JSON.stringify([{ type: "to-do", attributes: {} }])], ["title not a string", JSON.stringify([{ type: "to-do", attributes: { title: ["x"] } }])],
    ["control char in a title", JSON.stringify([{ type: "to-do", attributes: { title: "a\u0000b" } }])], ["update without an id", JSON.stringify([{ type: "to-do", operation: "update", attributes: { title: "x" } }])],
    ["bad operation", JSON.stringify([{ type: "to-do", operation: "delete", id: "x" }])], ["heading outside a project", JSON.stringify([{ type: "heading", attributes: { title: "h" } }])],
    ["over 256 KB", JSON.stringify([{ type: "to-do", attributes: { title: "x", notes: "y".repeat(270000) } }])],
    ["a later bad item spoils the link", JSON.stringify([{ type: "to-do", attributes: { title: "fine" } }, { type: "to-do", attributes: { title: "x", when: "nope" } }])],
  ];
  for (const [label, data] of bad) { assert.strictEqual(L.checkJson(data).ok, false, label); P.toasts.length = 0; await P.run("json", { data, token: tok }); assert.strictEqual(P.count(), 0, label + ": nothing made"); assert.ok(/refused/.test(P.toasts.join()), label + ": " + P.toasts.join()); }
  assert.strictEqual(({}).polluted, undefined);
  const ok = L.checkJson(JSON.stringify([{ type: "project", attributes: { title: "Trip", tags: ["a"], items: [{ type: "heading", attributes: { title: "Pack" } }, { type: "to-do", attributes: { title: "Socks", "checklist-items": [{ type: "checklist-item", attributes: { title: "Wool" } }] } }] } }, { attributes: { title: "Loose", tags: "home, x" } }]));
  assert.ok(ok.ok, JSON.stringify(ok)); assert.strictEqual(ok.made, 3);
  await P.run("json", { data: JSON.stringify([{ type: "project", attributes: { title: "Trip", items: [{ type: "heading", attributes: { title: "Pack" } }, { type: "to-do", attributes: { title: "Socks", "checklist-items": ["Wool"] } }] } }]), token: tok });
  const socks = Object.values(P.S.tasks).find(t => t.title === "Socks"); assert.ok(socks && socks.steps[0].text === "Wool" && socks.activity[0].via === "J", "a valid project with a heading and checklist");
});

test("LPV-15 device-local only: never in a sync snapshot, the settings, an export or a backup", async () => {
  const P = makePage(); const tok = await P.pair("Shortcuts", { mode: "silent" }); const h = P.stored()[0].hash;
  await P.run("add", { title: "Linked", token: tok });
  const state = { tasks: P.S.tasks, projects: P.S.projects, pages: {}, settings: P.S.settings };
  const snap = JSON.stringify(SM.buildSnapshotFrom(state, P.ctx.TrellisStorage.meta.all(), Date.now()).snapshot);
  for (const s of [snap, JSON.stringify(state)]) { assert.ok(!s.includes(h) && !s.includes(tok) && !s.includes("linkProviders"), "nothing of the providers"); }
  // exports, backups, the settings file and presets are built from S (tasks, projects, settings), never from device meta
  const files = ["js/io/backups.js", "js/review/flows-data.js", "js/io/export-zip-core.js", "js/io/settings-file.js", "js/settings/presets.js", "js/sync/sync.js", "js/sync/sync-delta-state.js", "js/sync/sync-delta.js", "lib/sync-merge.js"];
  for (const f of files) assert.ok(!read(f).includes("linkProviders"), f + " never names the store");
  const users = []; (function walk(d) { for (const e of fs.readdirSync(path.join(APP, d), { withFileTypes: true })) { const r = d + "/" + e.name; if (e.isDirectory()) walk(r); else if (r.endsWith(".js") && read(r).includes('"linkProviders"')) users.push(r); } })("js");
  assert.deepStrictEqual(users, ["js/core/link-providers.js"], "only the store's owner reads it");
});

test("LPV-16 crypto.getRandomValues makes the token, with no fallback", async () => {
  const P = makePage(); const L = await P.LP();
  const g = P.ctx.crypto.getRandomValues; P.ctx.crypto.getRandomValues = undefined;
  await assert.rejects(() => L.pair("NoCrypto", {}), /getRandomValues/); P.ctx.crypto.getRandomValues = g;
  assert.strictEqual(P.stored().length, 0);
  assert.ok(!/Math\.random/.test(read("js/core/link-providers.js")), "no Math.random anywhere");
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("  ok - " + name); }
    catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.stack || e)); }
  }
  console.log(`link-providers.test.js: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
