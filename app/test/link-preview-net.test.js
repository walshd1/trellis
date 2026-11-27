/* node test/link-preview-net.test.js — link titles and previews in the mobile app check where a name points before
   CapacitorHttp fetches it (js/platform/platform.js httpPublic, js/notes/app-link-previews.js hostOk, the TrellisNet plugin
   in mobile/native). Stubs: Capacitor (CapacitorHttp, TrellisNet), localStorage, confirm. No network.
     LPN-01  a public name that resolves to a private address is refused (no request)
     LPN-02  a public name that resolves to public addresses is fetched, once per hop, with redirects off
     LPN-03  a redirect into the local network is refused (by address and by name), a public redirect is followed
     LPN-04  an app build without the plugin asks once per host: yes is remembered, no is not asked again this session
     LPN-05  every address must pass (one private address among public ones refuses), mapped / scoped forms, no address
     LPN-06  the desktop shell (it checks natively) and app-link-previews.js appPreview use it */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const APP = path.join(__dirname, "..");

/** The real hostOk from js/notes/app-link-previews.js, run in a small sandbox. */
function loadPreviews(win) {
  const sb = { window: win, W10A: { test: true }, LXP: () => k => k, addStyle: () => {}, URL, DOMParser: undefined, Date, JSON, Object, Map, Set, Promise, String, Array, Math, Number, RegExp, setTimeout, clearTimeout,
    document: { addEventListener() {}, querySelectorAll: () => [], body: {} }, localStorage: win.localStorage, MutationObserver: function () { this.observe = () => {}; } };
  sb.globalThis = sb; vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(APP, "js", "notes", "app-link-previews.js"), "utf8"), sb);
  return sb;
}
function loadPlatform(win) {
  const id = require.resolve(path.join(APP, "js", "platform", "platform.js"));
  delete require.cache[id];
  global.window = win; global.document = { readyState: "loading", addEventListener() {} }; // boot waits for DOMContentLoaded, which never comes
  try { return require(id); } finally { delete global.window; delete global.document; }
}
function fakeWin({ dns, pages, plugin = true, answer = true, tauri = false }) {
  const mem = {}, log = { http: [], resolve: [], asked: [] };
  const Plugins = {
    CapacitorHttp: { request: async o => {
      log.http.push(o);
      const pg = pages[o.url] || { status: 404, headers: {}, data: "" };
      return Object.assign({ url: o.url }, pg);
    } },
  };
  if (plugin) Plugins.TrellisNet = { resolve: async ({ host }) => { log.resolve.push(host); if (!dns[host]) throw new Error("not found"); return { addresses: dns[host] }; } };
  const win = {
    Capacitor: tauri ? undefined : { isNativePlatform: () => true, getPlatform: () => "android", Plugins, isPluginAvailable: n => !!Plugins[n] },
    localStorage: { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } },
    confirm: msg => { log.asked.push(msg); return typeof answer === "function" ? answer(msg) : answer; },
    location: { protocol: "https:", href: "https://localhost/" }, navigator: {}, addEventListener() {}, document: undefined,
  };
  if (tauri) win.__TAURI__ = { core: { invoke: async (cmd, a) => { log.http.push(Object.assign({ cmd }, a)); return { status: 200, headers: { "content-type": "text/html" }, body: "<title>T</title>" }; } } };
  return { win, log, mem };
}
const HTML = t => ({ status: 200, headers: { "Content-Type": "text/html" }, data: `<title>${t}</title>` });
const REDIR = to => ({ status: 302, headers: { Location: to }, data: "" });

let passed = 0, failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("LPN-01: a public name that resolves to a private address is refused before any request", async () => {
  const { win, log } = fakeWin({ dns: { "intranet.example.com": ["192.168.1.10"], "meta.example.com": ["169.254.169.254"], "cgnat.example.com": ["100.64.1.1"], "lo.example.com": ["127.0.0.1"], "v6.example.com": ["fd00::5"] }, pages: {} });
  const P = loadPlatform(win), ok = loadPreviews(win).W10A.hostOk;
  for (const h of ["intranet", "meta", "cgnat", "lo", "v6"]) assert.strictEqual(await P.httpPublic(`https://${h}.example.com/x`, {}, ok), null, h);
  assert.strictEqual(log.http.length, 0, "no request was made");
  assert.deepStrictEqual(log.resolve, ["intranet.example.com", "meta.example.com", "cgnat.example.com", "lo.example.com", "v6.example.com"]);
});

test("LPN-02: a public name with public addresses is fetched, redirects off", async () => {
  const { win, log } = fakeWin({ dns: { "news.example.org": ["93.184.216.34", "2606:2800:220:1::248"] }, pages: { "https://news.example.org/a": HTML("News") } });
  const P = loadPlatform(win), ok = loadPreviews(win).W10A.hostOk;
  const r = await P.httpPublic("https://news.example.org/a", { headers: { Accept: "text/html" } }, ok);
  assert.ok(r && r.status === 200 && /News/.test(r.text) && r.url === "https://news.example.org/a");
  assert.strictEqual(log.http.length, 1);
  assert.strictEqual(log.http[0].disableRedirects, true, "CapacitorHttp does not follow redirects by itself");
  assert.deepStrictEqual(log.http[0].headers, { Accept: "text/html" });
  assert.strictEqual(log.asked.length, 0, "no prompt with the plugin");
});

test("LPN-03: a redirect into the local network is refused; a public one is followed", async () => {
  const { win, log } = fakeWin({
    dns: { "evil.example": ["203.0.113.5"], "rebind.example": ["10.0.0.1"], "good.example": ["198.51.100.7"], "next.example": ["198.51.100.8"] },
    pages: { "https://evil.example/r1": REDIR("http://192.168.0.1/admin"), "https://evil.example/r2": REDIR("https://rebind.example/"), "https://good.example/r": REDIR("/b"), "https://good.example/b": REDIR("https://next.example/c"), "https://next.example/c": HTML("Landed"),
      "https://evil.example/loop": REDIR("https://evil.example/loop") } });
  const P = loadPlatform(win), ok = loadPreviews(win).W10A.hostOk;
  assert.strictEqual(await P.httpPublic("https://evil.example/r1", {}, ok), null, "redirect to a private literal address");
  assert.strictEqual(await P.httpPublic("https://evil.example/r2", {}, ok), null, "redirect to a name that resolves privately");
  assert.ok(!log.http.some(o => /192\.168|rebind/.test(o.url)), "the LAN target was never requested");
  const r = await P.httpPublic("https://good.example/r", {}, ok);
  assert.ok(r && /Landed/.test(r.text) && r.url === "https://next.example/c", "public redirects followed, the final address reported");
  assert.strictEqual(await P.httpPublic("https://evil.example/loop", {}, ok), null, "at most 5 redirects");
});

test("LPN-04: without the plugin each host is asked once; yes remembered, no not asked again", async () => {
  const pages = { "https://a.example/": HTML("A"), "https://a.example/2": HTML("A2"), "https://b.example/": HTML("B") };
  const { win, log, mem } = fakeWin({ dns: {}, pages, plugin: false, answer: m => /a\.example/.test(m) });
  const P = loadPlatform(win), ok = loadPreviews(win).W10A.hostOk;
  assert.ok(await P.httpPublic("https://a.example/", {}, ok), "allowed after the prompt");
  assert.ok(await P.httpPublic("https://a.example/2", {}, ok), "remembered");
  assert.strictEqual(await P.httpPublic("https://b.example/", {}, ok), null, "refused");
  assert.strictEqual(await P.httpPublic("https://b.example/", {}, ok), null, "still refused");
  assert.strictEqual(log.asked.length, 2, "one prompt per host: " + log.asked.join(" | "));
  assert.ok(log.asked.every(m => /local network/.test(m)), "the prompt says why");
  assert.ok(!log.http.some(o => /b\.example/.test(o.url)), "no request to the refused host");
  assert.deepStrictEqual(JSON.parse(mem["trellis-net-hosts-v1"]), ["a.example"], "kept on this device");
  // the remembered host survives a reload; a literal private address is refused before any prompt
  const P2 = loadPlatform(win);
  assert.ok(await P2.httpPublic("https://a.example/", {}, ok));
  assert.strictEqual(await P2.httpPublic("http://10.1.2.3/", {}, ok), null);
  assert.strictEqual(log.asked.length, 2);
  // concurrent requests for one host share one prompt
  const c = fakeWin({ dns: {}, pages: { "https://c.example/1": HTML("1"), "https://c.example/2": HTML("2") }, plugin: false, answer: true });
  const P3 = loadPlatform(c.win);
  const [x, y] = await Promise.all([P3.httpPublic("https://c.example/1", {}, ok), P3.httpPublic("https://c.example/2", {}, ok)]);
  assert.ok(x && y && c.log.asked.length === 1, "asked " + c.log.asked.length + " times");
});

test("LPN-05: every address must pass; mapped and scoped forms; a name with no address", async () => {
  const { win, log } = fakeWin({ dns: { "mixed.example": ["93.184.216.34", "10.0.0.7"], "mapped.example": ["::ffff:192.168.1.1"], "scoped.example": ["fe80::1%wlan0"], "empty.example": [] }, pages: {} });
  const P = loadPlatform(win), ok = loadPreviews(win).W10A.hostOk;
  for (const h of ["mixed", "mapped", "scoped", "empty", "nxdomain"]) assert.strictEqual(await P.httpPublic(`https://${h}.example/`, {}, ok), null, h);
  assert.strictEqual(log.http.length, 0);
  assert.strictEqual(log.asked.length, 0, "a resolve failure is a refusal, not a prompt");
});

test("LPN-06: the desktop shell is left to its own checks; appPreview goes through httpPublic", async () => {
  const d = fakeWin({ dns: {}, pages: {}, tauri: true });
  const P = loadPlatform(d.win), ok = loadPreviews(d.win).W10A.hostOk;
  const r = await P.httpPublic("https://example.com/", {}, ok);
  const calls = d.log.http.filter(c => c.cmd === "http_request");
  assert.ok(r && r.status === 200 && calls.length === 1 && calls[0].url === "https://example.com/", "desktop: one http_request (the shell resolves, checks and pins)");
  const src = fs.readFileSync(path.join(APP, "js", "notes", "app-link-previews.js"), "utf8");
  assert.ok(/P\.httpPublic\(url, o, hostOk\)/.test(src), "appPreview passes its host check to httpPublic");
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok - " + name); } catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.stack || e)); }
  }
  console.log(`link-preview-net.test.js: ${passed} checks passed${failed ? ", " + failed + " failed" : ""}`);
  if (failed) process.exit(1);
})();
