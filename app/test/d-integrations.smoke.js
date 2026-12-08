/* Deferred integrations in the real page, served by the real Trellis Sync server (a child process: node server/src/server.js),
   with the local fake Google OAuth + Calendar server (test/fixtures/fake-google.js) and a local Slack receiver. No real
   accounts, no real credentials, no other network (every other request is aborted). Test ids DI-Sxx.
   DI-S01 Google two-way calendar sync on the self-hosted web app: the provider and account rows in Settings, PKCE sign-in whose
          code the sync server exchanges with the client secret it keeps (the page never sees it), then Sync now creates the
          event and an edit in Google comes back to the task.
   DI-S02 Slack: the lazily loaded Settings section turns reminders on and sets up capture (the request URL is shown once);
          Send to Slack in the task menu posts the task.
   DI-S03 A registered on-device speech engine is offered in Settings and transcribes instead of the downloaded model.
   Run: NODE_PATH=<repo>/node_modules node app/test/d-integrations.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const http = require("http");
const { spawn } = require("child_process");
const createFakeGoogle = require("./fixtures/fake-google.js");
const APP_DIR = path.resolve(__dirname, "..");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN = "d-integrations-token-0123456789abcdef";
const SECRET = "fake-server-held-secret";
let n = 0; const fails = []; let browser;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(env) {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "d-int-"));
  const e = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_PUBLIC_URL: `http://127.0.0.1:${port}` }, env);
  const ch = spawn(process.execPath, [SERVER], { env: e, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  const api = (method, p, body) => fetch(base + p, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) }).then(r => r.json());
  return { base, api, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
function slackReceiver() {
  const got = [];
  const s = http.createServer((req, res) => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => { got.push(JSON.parse(b || "null")); res.writeHead(200); res.end("ok"); }); });
  return new Promise(r => s.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${s.address().port}`, got, close: () => new Promise(c => s.close(c)) })));
}

const T = async (id, h, allow, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => (allow.some(b => r.request().url().startsWith(b)) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#inbox");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof GXUI !== "undefined", null, { timeout: 20000 });
  await p.evaluate(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); }, [h.base, TOKEN]);
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 200) => p.waitForTimeout(ms);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ev, wait, ok }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

(async () => {
  browser = await chromium.launch();
  const g = await createFakeGoogle({ requireSecret: true, clientSecret: SECRET });
  const rx = await slackReceiver();
  const h = await startServer({ TRELLIS_SYNC_GOOGLE_CLIENT_ID: g.clientId, TRELLIS_SYNC_GOOGLE_CLIENT_SECRET: SECRET, TRELLIS_SYNC_GOOGLE_TOKEN_URL: g.base + "/token", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" });
  try {
    await T("DI-S01", h, [h.base, g.base], async ({ p, ev, wait, ok }) => {
      await ev(([cid, gb]) => {
        TrellisStorage.meta.set("gxGoogle", { clientId: cid, authUrl: gb + "/o/oauth2/v2/auth", calBase: gb + "/calendar/v3" });
        S.settings.gxCal = { on: true, provider: "google", inbox: true }; saveSettings(); GXUI.noRedirect = true;
      }, [g.clientId, g.base]);
      await ev(() => go("settings/calendar")); await wait(400);
      await p.waitForSelector('[data-act="gx-gcal-signin"]', { timeout: 8000 });
      ok(await ev(() => document.querySelector('select[data-act-change="gx-cal-provider"]').value === "google"), "Settings → Two-way calendar sync offers Google Calendar (sign in with Google)");
      ok(await p.locator('[data-gx-acct-f="gxGoogle:clientId"]').inputValue() === g.clientId && await p.locator('input[data-act-change="gx-gcal-via"]').count() === 1, "client ID field and the server token-exchange switch");
      await p.locator('input[data-act-change="gx-gcal-via"]').check(); await wait(200);
      ok(await ev(() => TrellisStorage.meta.get("gxGoogle").viaServer === true), "token exchange through the sync server switched on");
      await p.click('[data-act="gx-gcal-signin"]'); await wait(300);
      const url = new URL(await ev(() => GXUI.lastAuthUrl));
      ok(url.origin === g.base && url.searchParams.get("code_challenge_method") === "S256" && url.searchParams.get("redirect_uri") === h.base + "/index.html" && !url.searchParams.has("client_secret"), "PKCE authorize URL back to this page, no secret");
      const back = new URL((await fetch(url.href, { redirect: "manual" })).headers.get("location"));
      // The real hand-off: Google sends the browser back to a freshly loaded page, which finishes the sign-in while it starts
      // (round-11 TickTick K1: it ran before the sync-server client existed, said "Google can't be reached" and threw the
      // one-time code away). Load the redirect address itself, as the browser does.
      await p.goto(back.href); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
      await p.waitForFunction(() => { const a = TrellisStorage.meta.get("gxGoogle"); return !!(a && a.accessToken) || !location.search; }, null, { timeout: 10000 }).catch(() => {}); await wait(400);
      ok(await ev(() => { const a = TrellisStorage.meta.get("gxGoogle"); return /^at-/.test(a.accessToken) && /^rt-/.test(a.refreshToken) && !location.search; }), "signed in: tokens kept on this device, URL cleaned");
      const tokenCall = g.state.calls.filter(c => c.path === "/token").pop();
      ok(tokenCall && new URLSearchParams(tokenCall.body).get("client_secret") === SECRET, "the sync server added the client secret it keeps");
      ok(!(await ev(() => JSON.stringify(localStorage) + JSON.stringify(TrellisStorage.meta.get("gxGoogle")))).includes(SECRET), "the page never saw the secret");
      ok(!(await ev(() => JSON.stringify(localStorage))).includes("rt-"), "the refresh token is not in plain localStorage (vault)");
      await ev(() => createTask({ title: "Dentist", status: "next", start: "2026-12-03T09:00", estimate: 45 }));
      await ev(() => GXUI.calSyncNow(true)); await p.waitForFunction(() => GXUI.last.cal || GXUI.last.calErr, null, { timeout: 8000 });
      const evs = [...g.state.events.values()];
      ok(evs.length === 1 && evs[0].summary === "Dentist" && evs[0].start.dateTime === "2026-12-03T09:00:00" && evs[0].end.dateTime === "2026-12-03T09:45:00", "Sync now created the event: " + JSON.stringify(evs.map(e => [e.summary, e.start])));
      g.edit(evs[0].id, { summary: "Dentist (moved)", start: { dateTime: "2026-12-04T11:00:00", timeZone: "Europe/London" }, end: { dateTime: "2026-12-04T11:30:00", timeZone: "Europe/London" } });
      g.expireTokens();
      await ev(() => { GXUI.last.cal = null; return GXUI.calSyncNow(true); }); await wait(300);
      ok(await ev(() => { const t = Object.values(S.tasks).find(x => /^Dentist/.test(x.title)); return t.title === "Dentist (moved)" && t.start === "2026-12-04T11:00" && t.estimate === 30; }), "the edit in Google Calendar came back (after a refresh through the server)");
      ok(g.state.calls.filter(c => c.path === "/token").length >= 2, "the expired token was refreshed");
    });

    await h.api("PATCH", "/v1/hooks", { slack: { url: rx.base + "/services/T0/B0/X" } });
    await T("DI-S02", h, [h.base], async ({ p, ev, wait, ok }) => {
      await ev(() => go("settings/integrations")); await wait(400);
      await p.waitForSelector('[data-sec="w10i-slack"]', { timeout: 8000 });
      ok(await ev(() => Lazy.loaded("slack")), "the Slack section loads its group on first use");
      await p.click('[data-sec="w10i-slack"] [data-act="w10i-slk-load"]'); await p.waitForSelector('input[data-act-change="w10i-slk-rem"]', { timeout: 8000 });
      await p.locator('input[data-act-change="w10i-slk-rem"]').check(); await wait(400);
      ok((await h.api("GET", "/v1/hooks")).slack.reminders === true, "reminders switched on at the server");
      await p.fill('form[data-form="w10i-slk-cap"] input[name="secret"]', "abcdef0123456789abcdef0123456789");
      await p.click('form[data-form="w10i-slk-cap"] button.btn'); await p.waitForSelector("[data-w10i-slkurl]", { timeout: 8000 });
      const capUrl = await p.locator("[data-w10i-slkurl]").innerText();
      ok(capUrl.startsWith(h.base + "/slack/in/tslk_") && (await h.api("GET", "/v1/hooks")).slack.capture === true, "capture set up: request URL shown once");
      ok(!(await ev(() => JSON.stringify(W10IUI.hooks))).includes("abcdef0123456789"), "the signing secret is not read back");
      const id = await ev(() => createTask({ title: "Send the slides", status: "next", due: "2026-12-05" }).id);
      const shown = await ev(i => TASK_MENU.map(m => m.html(S.tasks[i], (cm, label) => `[${cm}:${label}]`)).join(""), id);
      ok(/\[w10i-slack-send:Send to Slack\]/.test(shown), "the task menu offers Send to Slack once the server has a webhook");
      const n0 = rx.got.length;
      await ev(i => { TASK_MENU.slice().reverse().some(m => m.run("w10i-slack-send", null, [i])); }, id);
      for (let k = 0; k < 40 && rx.got.length === n0; k++) await wait(100);
      ok(rx.got.length === n0 + 1 && /\*Send the slides\* \(due 2026-12-05\)/.test(rx.got[n0].text) && /Open in Trellis/.test(rx.got[n0].text), "Send to Slack posted the task: " + JSON.stringify(rx.got[n0]));
    });

    await T("DI-S03", h, [h.base], async ({ ev, ok }) => {
      const out = await ev(async () => {
        window.TrellisSttEngines = [{ id: "fake-device", label: "This phone (on-device)", available: () => true, transcribe: async (blob, o) => "heard " + blob.size + " bytes " + (o.lang || "auto") }];
        lpSet("sttProvider", "local"); lpSet("sttEngine", "fake-device");
        const text = await W13C.call("sttTranscribe", new Blob([new Uint8Array(12)]));
        const html = W13CM.sttHTML();
        await Lazy.load("ai"); // AFA.status lives in the "ai" group (Features → AI), loaded when idle
        return { text, html, status: AFA.status().stt };
      });
      ok(out.text === "heard 12 bytes auto", "sttTranscribe used the registered engine: " + out.text);
      ok(/Speech engine/.test(out.html) && /This phone \(on-device\)/.test(out.html) && !/data-op="sttDl"/.test(out.html), "Settings offers the engine and needs no download");
      ok(out.status === true, "voice capture counts as available with the engine chosen");
    });
  } finally { h.close(); await g.close(); await rx.close(); await browser.close(); }
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
