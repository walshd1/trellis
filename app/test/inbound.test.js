// Inbound boundary (lib/inbound.js, lib/inbound-schemas.js; docs/SECURITY-MODEL.md "Client inbound boundary"): the shared
// validator itself, then each entry family: hostile input is refused before anything acts on it, and valid input works as before.
// Run: node app/test/inbound.test.js
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "..");
const IN = require("../lib/inbound.js");

let n = 0; const tests = [];
const T = (name, fn) => tests.push([name, fn]);

/** A `const NAME = …;` shape from a page-only file (the files are IIFEs that need a DOM), evaluated with the names it uses. */
function shapeOf(file, name, scope = {}) {
  const src = fs.readFileSync(path.join(APP, file), "utf8");
  const at = src.indexOf(`const ${name} = `); assert.ok(at >= 0, `${file}: const ${name} not found`);
  let i = src.indexOf("=", at) + 1, d = 0, q = "";
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") q = c; else if (c === "/" && /[(,:[=]\s*$/.test(src.slice(Math.max(0, i - 3), i))) { for (i++; src[i] !== "/"; i++) if (src[i] === "\\") i++; } // a regex literal
    else if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; else if (c === ";" && d === 0) break;
  }
  const expr = src.slice(src.indexOf("=", at) + 1, i);
  return new Function(...Object.keys(scope), "return (" + expr + ");")(...Object.values(scope));
}
const big = n => "x".repeat(n);

/* ---------------- the validator ---------------- */
T("IN-01 text: control characters, unpaired surrogates, length and pattern are refused; tab / newline only when multiline", () => {
  assert.equal(IN.text("hello"), "hello");
  assert.equal(IN.text("a\u0000b"), null); assert.equal(IN.text("a\u001bb"), null); assert.equal(IN.text("a\u007fb"), null);
  assert.equal(IN.text("a\nb"), null); assert.equal(IN.text("a\nb\tc\r", { multiline: true }), "a\nb\tc\r");
  assert.equal(IN.text("a\u000bb", { multiline: true }), null);
  assert.equal(IN.text("\ud800x"), null); assert.equal(IN.text("x\udc00"), null); assert.equal(IN.text("😀"), "😀");
  assert.equal(IN.text(big(4097)), null); assert.equal(IN.text(big(10), { max: 9 }), null);
  assert.equal(IN.text("abc", { pattern: /^\d+$/ }), null); assert.equal(IN.text("b", { enum: ["a"] }), null);
  assert.equal(IN.text(5), null); assert.equal(IN.text({ toString: () => "x" }), null);
  assert.equal(IN.text("a\u001bb", { controls: "nul" }), "a\u001bb"); assert.equal(IN.text("a\u0000b", { controls: "nul" }), null);
});

T("IN-02 id: prototype names, bidi and control characters, odd characters refused; NFC applied", () => {
  assert.equal(IN.id("task_1.a:b@c+d-e"), "task_1.a:b@c+d-e");
  for (const bad of ["__proto__", "constructor", "prototype", "", "a b", "a/b", "a‮b", "a\u0000", "<x>", big(129), 7, null]) assert.equal(IN.id(bad), null, JSON.stringify(bad));
  assert.equal(IN.id("é", { pattern: /^.+$/ }), "é");
});

T("IN-03 url: schemes, credentials, controls, origins and hosts allow-listed; loopback http only when asked", () => {
  assert.equal(IN.url("https://ex.com/a?b=1"), "https://ex.com/a?b=1");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://ex.com", "file:///etc/passwd", "https://u:p@ex.com", "https://ex.com/\u0000", "https://ex .com", "https://ex.com\\@evil", "", 5, "https://" + big(5000)])
    assert.equal(IN.url(bad), "", String(bad).slice(0, 40));
  assert.equal(IN.url("http://localhost:8080/x", { loopbackHttp: true }), "http://localhost:8080/x");
  assert.equal(IN.url("http://evil.com/", { loopbackHttp: true }), "");
  assert.equal(IN.url("https://a.com/", { origins: ["https://b.com"] }), "");
  assert.equal(IN.url("https://B.com/", { hosts: ["b.com"] }), "https://b.com/");
  assert.equal(IN.url("/x", { base: "https://a.com/y/" }), "https://a.com/x");
  assert.equal(IN.origin("https://a.com:8443/p"), "https://a.com:8443"); assert.equal(IN.origin("javascript:1"), "");
});

T("IN-04 check: objects are rebuilt from known keys; unknown, missing and wrong-typed keys are refused", () => {
  const S = { type: "object", keys: { a: "text", n: { type: "integer", min: 0, max: 9 }, o: { type: "boolean", optional: true } } };
  assert.deepEqual(IN.check({ a: "x", n: 3 }, S), { ok: true, value: { a: "x", n: 3 } });
  assert.deepEqual(IN.check({ a: "x", n: 3, z: 1 }, S), { ok: false, code: "unknown", path: "z" });
  assert.deepEqual(IN.check({ a: "x" }, S), { ok: false, code: "required", path: "n" });
  assert.equal(IN.check({ a: 1, n: 3 }, S).code, "text");
  assert.equal(IN.check({ a: "x", n: 10 }, S).code, "range");
  assert.equal(IN.check({ a: "x", n: 1.5 }, S).code, "type");
  assert.equal(IN.check({ a: "x", n: NaN }, S).code, "type");
  assert.equal(IN.check([], S).code, "type"); assert.equal(IN.check(null, S).code, "type"); assert.equal(IN.check(new Date(), S).code, "type");
  assert.deepEqual(IN.check({ a: "x", n: 1, z: 2 }, Object.assign({}, S, { extra: "drop" })).value, { a: "x", n: 1 });
  // a getter on the input is read once into the copy; a throwing getter rejects the whole value
  const g = { a: "x", get n() { throw new Error("boom"); } };
  assert.deepEqual(IN.check(g, S), { ok: false, code: "error", path: "" });
  // a class instance (not a plain object) is refused
  class K { constructor() { this.a = "x"; this.n = 1; } }
  assert.equal(IN.check(new K(), S).code, "type");
});

T("IN-05 prototype pollution: __proto__ / constructor / prototype keys are refused (or dropped when asked), never merged", () => {
  const evil = JSON.parse('{"a":"x","__proto__":{"polluted":1}}');
  assert.equal(IN.check(evil, { type: "object", keys: { a: "text" }, extra: "allow" }).code, "proto");
  assert.equal(IN.check(evil, { type: "any" }).code, "proto");
  assert.equal(IN.check({ m: JSON.parse('{"constructor":{"prototype":{"x":1}}}') }, { type: "object", keys: { m: { type: "map" } } }).code, "proto");
  const dropped = IN.check(JSON.parse('{"a":"x","__proto__":{"p":1}}'), { type: "object", keys: { a: "text" } }, { unsafeKeys: "drop" });
  assert.deepEqual(dropped, { ok: true, value: { a: "x" } });
  assert.equal(IN.json("t", '{"__proto__":{"polluted":true}}', { type: "any" }), undefined);
  assert.equal(IN.json("t", '{"a":{"constructor":{"prototype":{"x":1}}}}', { type: "any" }), undefined);
  assert.equal(({}).polluted, undefined); assert.equal(Object.prototype.polluted, undefined);
});

T("IN-06 limits: depth, node count, total characters, array length and map size are capped", () => {
  let deep = "x"; for (let i = 0; i < 40; i++) deep = [deep];
  assert.equal(IN.check(deep, { type: "any" }).code, "depth");
  assert.equal(IN.check(new Array(200).fill(1), { type: "any" }, { maxNodes: 100 }).code, "nodes");
  assert.equal(IN.check([big(600), big(600)], { type: "any" }, { maxChars: 1000 }).code, "size");
  assert.equal(IN.check([1, 2, 3], { type: "array", max: 2 }).code, "length");
  const m = {}; for (let i = 0; i < 20; i++) m["k" + i] = 1;
  assert.equal(IN.check(m, { type: "map", maxKeys: 10 }).code, "keys");
  const cyc = { a: 1 }; cyc.self = cyc;
  assert.equal(IN.check(cyc, { type: "any" }).ok, false);
  assert.equal(IN.json("t", big(100), { type: "any" }, { maxBytes: 50 }), undefined);
  assert.equal(IN.json("t", '"a\u0000"', { type: "any" }), undefined);
  assert.equal(IN.json("t", "{nope", { type: "any" }), undefined);
  assert.deepEqual(IN.json("t", '{"a":[1,"b"]}', { type: "any" }), { a: [1, "b"] });
});

T("IN-07 accept / must / guard / message: rejection is counted (family, code, path; never the value) and the handler never runs", () => {
  IN.reset(); const seen = [];
  IN.onReject((f, c, p) => seen.push([f, c, p]));
  assert.equal(IN.accept("fam", { x: 1 }, { type: "object", keys: {} }), undefined);
  assert.throws(() => IN.must("fam2", 5, "text"), e => e.code === "bad_input" && /fam2/.test(e.message));
  let ran = 0; const L = IN.guard("native.capture", { type: "literal", value: "go" }, () => ran++); // a channel of SENDERS: known-senders.test.js
  L({ data: "stop" }); L({ data: { secret: "s3cr3t" } }); assert.equal(ran, 0); L({ data: "go" }); assert.equal(ran, 1);
  assert.deepEqual(IN.stats(), { fam: 1, fam2: 1, "native.capture": 2 });
  assert.ok(!JSON.stringify(IN.recent()).includes("s3cr3t"), "values are not kept");
  assert.equal(seen.length, 4);
  IN.onReject(null);
  assert.equal(IN.message({ origin: "https://evil.com", data: 1 }, { origins: ["https://ok.com"] }), undefined);
  assert.equal(IN.message({ origin: "https://ok.com", data: 1 }, { origins: ["https://ok.com"] }), 1);
  const win = {}; assert.equal(IN.message({ source: {}, data: 1 }, { source: win }), undefined);
  for (let i = 0; i < 40; i++) IN.accept("ring", 1, "text"); assert.equal(IN.recent().length, 32);
  IN.reset(); assert.deepEqual(IN.stats(), {});
});

T("IN-08 route and deepLink: shapes of #hash routes and trellis:// links", () => {
  assert.equal(IN.route("#today"), "today"); assert.equal(IN.route("project/p_1?x=1&y=2"), null); // '?' is not a route character
  assert.equal(IN.route("list/a%20b"), "list/a%20b");
  for (const bad of ["<img>", "a\"b", "a b", "a\\b", "a'b", big(513), 5]) assert.equal(IN.route(bad), null, String(bad).slice(0, 20));
  assert.deepEqual(IN.deepLink("trellis://add?text=Buy%20milk&notes=a%0Ab"), { action: "add", params: { text: "Buy milk", notes: "a\nb" } });
  assert.deepEqual(IN.deepLink("web+trellis:open?id=t_1"), { action: "open", params: { id: "t_1" } });
  assert.deepEqual(IN.deepLink("trellis://"), { action: "add", params: {} });
  for (const bad of ["https://evil.com/?text=x", "javascript:alert(1)", "trellis://add?__proto__=x", "trellis://add?constructor=x", "trellis://add?text=a&text=b",
    "trellis://open?id=__proto__", "trellis://open?id=a%20b", "trellis://go?route=%3Cx%3E", "trellis://add?text=%00", "trellis://add?1bad=x",
    "trellis://add?text=" + big(70000), "trellis://ad%20d?x=1", "trellis://add#frag", 42, null])
    assert.equal(IN.deepLink(bad), null, String(bad).slice(0, 50));
  const l = IN.deepLink("trellis://add?text=x"); assert.equal(Object.getPrototypeOf(l.params), Object.prototype);
});

T("IN-09 files, drops and pastes: size and name checked, binary / NUL refused, other control characters kept for the format", async () => {
  const file = (text, o = {}) => ({ name: o.name ?? "a.csv", size: o.size ?? text.length, type: o.type ?? "text/csv", text: async () => text });
  assert.equal(await IN.fileText("f", file("a,b\n1,2\u001b")), "a,b\n1,2\u001b");
  await assert.rejects(IN.fileText("f", file("PK\u0003\u0004\u0000\u0000")), e => e.code === "bad_input");
  await assert.rejects(IN.fileText("f", file("x", { size: 65 * 1048576 })), e => e.code === "bad_input");
  await assert.rejects(IN.fileText("f", file("x", { size: 2 }), { max: 1 }), e => e.code === "bad_input");
  await assert.rejects(IN.fileText("f", file("x", { name: "a\u0000.csv" })), e => e.code === "bad_input");
  await assert.rejects(IN.fileText("f", null), e => e.code === "bad_input");
  assert.equal(IN.fileMeta("f", { name: "a.ics", size: 5, type: "text/calendar" }, { ext: /\.ics$/ }).name, "a.ics");
  assert.equal(IN.fileMeta("f", { name: "a.exe", size: 5 }, { ext: /\.ics$/ }), undefined);
  assert.equal(IN.fileMeta("f", { name: "a", size: -1 }), undefined);
  const drop = d => ({ dataTransfer: { getData: t => d[t] || "" } });
  assert.equal(IN.dragId(drop({ "application/x-trellis-task": "t_1" })), "t_1");
  assert.equal(IN.dragId(drop({ "text/plain": "__proto__" })), null);
  assert.equal(IN.dragId(drop({ "text/plain": "<script>" })), null);
  assert.equal(IN.dragId(drop({})), null); assert.equal(IN.dragId({ dataTransfer: { getData: () => { throw new Error("x"); } } }), null);
  const paste = (t, type = "text/plain") => ({ clipboardData: { getData: k => (k === type ? t : "") } });
  assert.equal(IN.pasteText(paste("a\tb\nc")), "a\tb\nc"); assert.equal(IN.pasteText(paste("")), "");
  assert.equal(IN.pasteText(paste("a\u0000b")), null); assert.equal(IN.pasteText(paste(big(20)), { max: 10 }), null);
  assert.equal(IN.pasteText(paste("<b>x</b>", "text/html"), { type: "text/html" }), "<b>x</b>");
});

T("IN-10 named shapes load lazily; AI answers keep only the fields the app reads; hostile answers are refused", async () => {
  await IN.load(); await IN.load();
  assert.throws(() => IN.spec("nope"), /No inbound shape/);
  const oa = IN.json("ai.openai", JSON.stringify({ id: "x", choices: [{ message: { content: "hi", role: "assistant", extra: { deep: 1 } } }], usage: {} }), IN.spec("ai.openai"));
  assert.deepEqual(oa, { choices: [{ message: { content: "hi" } }] });
  assert.equal(IN.json("ai.openai", JSON.stringify({ choices: [{ message: { content: { evil: true } } }] }), IN.spec("ai.openai")), undefined);
  assert.equal(IN.json("ai.openai", JSON.stringify({ choices: [{ message: { content: "a\u0000" } }] }), IN.spec("ai.openai")), undefined);
  assert.equal(IN.json("ai.openai", '{"choices":[],"__proto__":{"x":1}}', IN.spec("ai.openai")), undefined);
  assert.equal(IN.json("ai.openai", JSON.stringify({ choices: new Array(65).fill({}) }), IN.spec("ai.openai")), undefined);
  const an = IN.json("ai.anthropic", JSON.stringify({ content: [{ type: "text", text: "a\nb" }, { type: "tool_use", input: {} }], stop_reason: "end_turn", model: "m" }), IN.spec("ai.anthropic"));
  assert.deepEqual(an, { content: [{ type: "text", text: "a\nb" }, { type: "tool_use" }], stop_reason: "end_turn" });
  assert.equal(IN.json("ai.anthropic", JSON.stringify({ content: [{ text: "no type" }] }), IN.spec("ai.anthropic")), undefined);
  const ge = IN.json("ai.gemini", JSON.stringify({ candidates: [{ content: { parts: [{ text: "x", thought: false }, { inlineData: {} }] }, finishReason: "STOP" }] }), IN.spec("ai.gemini"));
  assert.deepEqual(ge, { candidates: [{ content: { parts: [{ text: "x", thought: false }, {}] } }] });
  assert.deepEqual(IN.json("ai.openai", JSON.stringify({ error: { message: "bad key", type: "auth", code: 401 } }), IN.spec("ai.openai")), { error: { message: "bad key", type: "auth", code: 401 } });
  assert.deepEqual(IN.json("ai.openai", JSON.stringify({ error: "plain" }), IN.spec("ai.openai")), { error: "plain" });
  // image answers: https or base64 only
  assert.ok(IN.json("ai.image", JSON.stringify({ data: [{ url: "https://cdn.example/i.png" }] }), IN.spec("ai.image")));
  assert.equal(IN.json("ai.image", JSON.stringify({ data: [{ url: "javascript:alert(1)" }] }), IN.spec("ai.image")), undefined);
  assert.equal(IN.json("ai.image", JSON.stringify({ data: [{ url: "http://cdn.example/i.png" }] }), IN.spec("ai.image")), undefined);
  assert.equal(IN.json("ai.image", JSON.stringify({ data: [{ b64_json: "<script>" }] }), IN.spec("ai.image")), undefined);
  assert.deepEqual(IN.json("ai.transcript", JSON.stringify({ text: "said", x: 1 }), IN.spec("ai.transcript")), { text: "said" });
  assert.deepEqual(IN.json("ai.models", JSON.stringify({ data: ["m1", { id: "m2", owned_by: "o" }] }), IN.spec("ai.models")), { data: ["m1", { id: "m2" }] });
  assert.equal(IN.json("ai.models", JSON.stringify({ data: [{ id: { x: 1 } }] }), IN.spec("ai.models")), undefined);
});

/* ---------------- entry families ---------------- */
T("IN-11 deep links (js/platform/platform.js parseDeepLink): native links go through TrellisInbound.deepLink", () => {
  const P = require("../js/platform/platform.js");
  const parse = P.pure ? P.pure.parseDeepLink : P.parseDeepLink;
  assert.deepEqual(parse("trellis://add?text=Milk&url=https%3A%2F%2Fex.com"), { action: "add", text: "Milk https://ex.com", notes: "", params: { text: "Milk", url: "https://ex.com" } });
  assert.deepEqual(parse("trellis://open?id=t_1"), { action: "open", params: { id: "t_1" } });
  for (const bad of ["trellis://open?id=__proto__", "trellis://add?text=a&text=b", "trellis://add?text=%1B[31m", "evil://add?text=x", "trellis://add?__proto__[x]=1"])
    assert.equal(parse(bad), null, bad);
});

T("IN-12 push and notification data (js/platform/web-push.js PUSH): unknown keys dropped, wrong types refused, a refused payload shows only the generic reminder", async () => {
  const W10I = require("../js/platform/web-push.js");
  assert.deepEqual(IN.check({ title: "Due", body: "x\ny", taskId: "t_1", evil: "drop me" }, W10I.PUSH).value, { title: "Due", body: "x\ny", taskId: "t_1" });
  assert.equal(IN.check({ taskId: "__proto__" }, W10I.PUSH).ok, false);
  assert.equal(IN.check({ title: { toString: 1 } }, W10I.PUSH).ok, false);
  assert.equal(IN.check({ snoozeMin: 1e9 }, W10I.PUSH).ok, false);
  assert.equal(IN.check({ title: "a\u0007" }, W10I.PUSH).ok, false);
  // through the worker's push handler
  const L = {}; const shown = [];
  const sw = { location: { href: "https://app.example/sw.js", origin: "https://app.example" }, addEventListener: (t, f) => { L[t] = f; },
    registration: { showNotification: (title, opts) => { shown.push({ title, opts }); return Promise.resolve(); } }, clients: { matchAll: async () => [], openWindow: async () => ({}) }, fetch: async () => ({}) };
  assert.equal(W10I.swInstall(sw, () => ({ locked: false, origins: [] })), true);
  const fire = async ev => { const w = []; L.push(Object.assign({ waitUntil: p => w.push(p) }, ev)); await Promise.all(w); };
  await fire({ data: { json: () => ({ title: "Pay rent", body: "today", taskId: "t_9" }) } });
  assert.equal(shown.at(-1).title, "Pay rent");
  await fire({ data: { json: () => ({ title: "x\u0000", body: "<hostile>", taskId: "__proto__" }) } });
  assert.ok(!/hostile|x\u0000/.test(JSON.stringify(shown.at(-1))), "a refused payload's text is not shown");
  // notificationclick: data from the notification is checked before it opens anything
  const opened = []; sw.clients.openWindow = async u => { opened.push(u); return {}; };
  const w = []; L.notificationclick({ action: "", notification: { data: { openUrl: "javascript:alert(1)", taskId: "__proto__" }, close() {} }, waitUntil: p => w.push(p) });
  await Promise.all(w);
  assert.ok(opened.every(u => /^(?:https:\/\/app\.example\/|\.\/)/.test(String(u)) && !/javascript|__proto__/.test(String(u))), "only this app opens: " + opened.join(","));
});

T("IN-13 share target (js/platform/pwa-sw.js parseShare): bad fields become empty, bad files are skipped", () => {
  const PWASW = require("../js/platform/pwa-sw.js");
  const fd = (fields, files = []) => ({ get: k => fields[k] ?? null, getAll: k => (k === "files" ? files : []) });
  const ok = PWASW.parseShare(fd({ title: "T", text: "line1\nline2", url: "https://ex.com" }, [{ name: "a.txt", size: 3, type: "text/plain" }]));
  assert.deepEqual([ok.title, ok.text, ok.url, ok.files.length, ok.skipped], ["T", "line1\nline2", "https://ex.com", 1, 0]);
  const bad = PWASW.parseShare(fd({ title: "a\u0000", text: big(20001), url: { evil: 1 } }, [{ name: "x\u0000.txt", size: 3, type: "text/plain" }, { name: "b.txt", size: -5, type: "text/plain" }, "str"]));
  assert.deepEqual([bad.title, bad.text, bad.url, bad.files.length, bad.skipped], ["", "", "", 0, 2]);
});

T("IN-14 sync snapshots (js/sync/sync.js parseSnapshot): wrong record types refused, prototype keys dropped, valid files unchanged", () => {
  const S = require("../js/sync/sync.js");
  const good = { format: S.FORMAT, version: S.VERSION, tasks: { t1: { id: "t1", title: "A" } }, projects: {}, pages: {}, tombstones: { t0: 1700000000000 } };
  const s = S.parseSnapshot(JSON.stringify(good)); assert.equal(s.tasks.t1.title, "A"); assert.equal(s.tombstones.t0, 1700000000000);
  assert.throws(() => S.parseSnapshot(JSON.stringify(Object.assign({}, good, { tasks: { t1: "not a record" } }))), e => e.code === "bad_file");
  assert.throws(() => S.parseSnapshot(JSON.stringify(Object.assign({}, good, { tasks: [1, 2] }))), e => e.code === "bad_file");
  assert.throws(() => S.parseSnapshot(JSON.stringify(Object.assign({}, good, { tombstones: { t0: "soon" } }))), e => e.code === "bad_file");
  assert.throws(() => S.parseSnapshot(JSON.stringify(Object.assign({}, good, { format: 5 }))), e => e.code === "bad_file");
  const p = S.parseSnapshot('{"format":' + JSON.stringify(S.FORMAT) + ',"version":' + S.VERSION + ',"tasks":{"__proto__":{"polluted":1},"t1":{"id":"t1"}}}');
  assert.ok(!Object.prototype.hasOwnProperty.call(p.tasks, "__proto__") && ({}).polluted === undefined && p.tasks.t1);
  assert.throws(() => S.parseSnapshot("{nope"), e => e.code === "bad_file");
});

T("IN-15 backups (js/io/importers.js backup): record lists must hold records; a valid backup still imports", () => {
  const I = require("../js/io/importers.js");
  assert.equal(I.backup(JSON.stringify({ tasks: [{ id: "t1", title: "A" }], projects: [] })).ok, true);
  const r = I.backup(JSON.stringify({ tasks: ["not a record", 5] }));
  assert.equal(r.ok, false); assert.match(r.error, /refused/);
  assert.equal(I.backup(JSON.stringify({ tasks: [], projects: "x" })).ok, false);
  assert.equal(I.backup('{"tasks":[{"id":"t1","title":"A","__proto__":{"polluted":1}}]}').ok, true, "the parser drops the prototype key; the rest imports");
  assert.equal(({}).polluted, undefined);
});

T("IN-16 plug-in frames (js/integrations/plugin-runner.js CALL): only {oxCall, id, args ≤ 8 JSON-like values}", () => {
  const CALL = shapeOf("js/integrations/plugin-runner.js", "CALL");
  const opts = { maxDepth: 16, maxNodes: 20000, maxChars: 1048576 };
  assert.deepEqual(IN.check({ oxCall: "tasks.list", id: 3, args: [{ a: 1 }], junk: 1 }, CALL, opts).value, { oxCall: "tasks.list", id: 3, args: [{ a: 1 }] });
  for (const bad of [{ oxCall: "1x", id: 1 }, { oxCall: "a b", id: 1 }, { oxCall: "x", id: -1 }, { oxCall: "x", id: {} }, { oxCall: "x", id: 1, args: new Array(9).fill(0) },
    { oxCall: "x", id: 1, args: [JSON.parse('{"__proto__":{"p":1}}')] }, { oxCall: "x", id: 1, args: [big(1048577)] }, { oxCall: "x" }])
    assert.equal(IN.check(bad, CALL, opts).ok, false, JSON.stringify(bad).slice(0, 60));
});

T("IN-17 live channel (js/sync/live-push.js EV_NAME / LIVE): event names and the known fields of the event data are typed", () => {
  const EV_NAME = shapeOf("js/sync/live-push.js", "EV_NAME"); const DEV = shapeOf("js/sync/live-push.js", "DEV");
  const LIVE = shapeOf("js/sync/live-push.js", "LIVE", { DEV });
  assert.equal(IN.check("changed", EV_NAME).ok, true);
  for (const bad of ["Changed", "a b", "x".repeat(33), "__proto__!", ""]) assert.equal(IN.check(bad, EV_NAME).ok, false, bad);
  assert.ok(IN.json("live", JSON.stringify({ device: "d1", presence: [{ device: "d2", since: 1 }] }), LIVE));
  assert.equal(IN.json("live", JSON.stringify({ device: { x: 1 } }), LIVE), undefined);
  assert.equal(IN.json("live", JSON.stringify({ presence: "all" }), LIVE), undefined);
  assert.equal(IN.json("live", '{"device":"d","__proto__":{}}', LIVE), undefined);
  assert.equal(IN.json("live", JSON.stringify([1]), LIVE), undefined);
});

T("IN-18 peer data channel (js/spaces/peer-rtc.js FRAME_IN): binary frames only, one frame's size at most", () => {
  const FRAME_IN = shapeOf("js/spaces/peer-rtc.js", "FRAME_IN");
  assert.equal(IN.check(new ArrayBuffer(10), FRAME_IN).ok, true);
  assert.ok(IN.check(new ArrayBuffer(10), FRAME_IN).value instanceof Uint8Array);
  for (const bad of [new ArrayBuffer(0), new ArrayBuffer(65541), "text frame", { byteLength: 5 }, [1, 2]]) assert.equal(IN.check(bad, FRAME_IN).ok, false);
  const src = fs.readFileSync(path.join(APP, "js/spaces/peer-rtc.js"), "utf8");
  assert.match(src, /dc\.onmessage = [^\n]*IN\.accept\("p2p\.rtc", ev\.data, FRAME_IN\)[^\n]*if \(!u\) \{ end\.close\(\); return; \}/, "a refused frame closes the link before the handler runs");
});

T("IN-19 every entry file loads the validator the same way (page global, else require) and the service worker imports it first", () => {
  const sw = fs.readFileSync(path.join(APP, "..", "scripts", "build-web.js"), "utf8");
  assert.match(sw, /SW_IMPORTS = \["lib\/inbound\.js",/);
  const html = fs.readFileSync(path.join(APP, "index.html"), "utf8");
  assert.ok(html.indexOf('src="lib/sync-merge.js"') < html.indexOf('src="lib/inbound.js"'), "lib/inbound.js loads after its JSON parser");
  assert.ok(!/src="lib\/inbound-schemas\.js"/.test(html), "the heavy shapes are not start-up code");
});

T("IN-20 answer: a fetched answer's JSON within the limits, null or a throw (opts.must) for anything else", async () => {
  const r = text => ({ text: async () => { if (text instanceof Error) throw text; return text; } });
  assert.deepStrictEqual(await IN.answer("t", r('{"a":[1,"x"]}')), { a: [1, "x"] });
  for (const bad of ["", "<html>", '{"a":', '{"__proto__":{"x":1}}', "[".repeat(80) + "]".repeat(80), new Error("connection reset")]) {
    assert.strictEqual(await IN.answer("t", r(bad)), null);
    await assert.rejects(IN.answer("t", r(bad), null, { must: true }), { code: "bad_reply" });
  }
  assert.strictEqual(await IN.answer("t", r('"' + "x".repeat(50) + '"'), null, { maxBytes: 20 }), null, "too large");
  assert.strictEqual(await IN.answer("t", r('{"a":1}'), { type: "object", keys: { a: { type: "text", max: 5 } } }), null, "a shape is checked too");
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`inbound.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
