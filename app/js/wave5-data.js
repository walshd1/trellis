/* Trellis wave-5 data, sync and integration fixes from the round-3 audits (docs/benchmarks/FULL-*.md). Clean-room:
 * behaviour from the products' public docs (Mindwtr and Vikunja docs only, AGPL: no code), Super Productivity (MIT,
 * behaviour only here), Todoist, OmniFocus and Microsoft To Do public documentation. Test ids W5D-xx
 * (test/wave5-data.smoke.js) and server tests (server/test/wave5-data.test.js).
 *   1. Super Productivity: with Time tracking off nothing starts tracking (Y key, details panel, focus timer: SP-TT14,
 *      via the spStartGuard hook in js/tasks/time-tracking.js); "Start a focus session whenever tracking starts" (SP-F06).
 *   2. Calendar URL (Mindwtr 195): a freshly opened #calendar-<mode>-<date> bookmark keeps its own view and date.
 *   3. Trellis Sync Server on the plain web page (direct HTTPS, CORS) with Mindwtr's "Allow insecure connections (HTTP)"
 *      override (A19) and a clear warning; the apps' provider gets the same switch (js/platform/platform.js).
 *   4. Settings → Reminders → E-mail notifications (Vikunja VK-D04): reminders and the daily digest on the sync server,
 *      configured over the server's REST API (web page / apps) or the "Trellis Sync" connector (trellis_notifications).
 *   5. OmniFocus: single-action lists (no stalled-project warning, no next-action prompt); URL scheme `paste` command
 *      with TaskPaper text (trellis://paste?content=…&target=Project).
 *   6. Todoist: karma drops for tasks overdue 4+ days (2 points per task per day, recorded per day on this device);
 *      saved filters get colours (Filters page, sidebar, filter header).
 * Elsewhere (targeted fixes in the modules where the bugs lived): js/fixes-data.js quick-add recording, js/sync/sync.js
 * syncs quickAddMode, js/integrations-extra.js planned dates in calendar sync + Microsoft To Do / Planner two-way +
 * Dropbox / OneDrive / Graph on the plain web page, js/io/importers.js + js/io-extra.js Todoist recurring CSV round trip,
 * js/io-extra.js Vikunja attachments and saved filters, js/views-extra.js first .ics import + badge options,
 * js/org-extra.js Forecast tag availability, js/tasks/interact.js "Defer by a week". */
"use strict";
const Wave5Data = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const W5 = (k, fb, v) => (typeof LX === "function" ? LX("w5d." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.W5D = { msg: {}, busy: {}, mail: null, calls: [] };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w5d-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w5d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const sw = (act, on, label, sub, extra = "") => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""} ${extra}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w5d-msg" role="status" data-w5d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const say = (k, msg, kind = "") => { W.msg[k] = { msg, kind }; refresh(); };

  /* ======================================================================
     1. TIME TRACKING SWITCH AND FOCUS SESSIONS (Super Productivity SP-TT14, SP-F06)
     ====================================================================== */
  const trackingOn = () => S.settings.timeTracking !== false;
  const focusOnTrack = () => (S.settings.trackFocus == null ? S.settings.rowPlay === "pomodoro" : !!S.settings.trackFocus);
  W.focusStarts = 0;
  window.spStartGuard = () => {
    if (trackingOn()) return true;
    if (typeof toast === "function") toast(W5("trackingOff", "Time tracking is off. Turn it on in Settings → Time tracking."));
    return false;
  };
  window.spStarted = (id, opts = {}) => {
    if (opts.silent || !focusOnTrack() || typeof pomoStartFor !== "function" || typeof POMO === "undefined") return;
    if (S.settings.trackFocus == null && POMO.kind !== "pomodoro") return; // derived from "Row play: Pomodoro": only in Pomodoro mode (like the row button)
    if (typeof pomoCfg === "function" && pomoCfg().enabled === false) return;
    if (POMO.running && POMO.mode === "work") return; // a session is already running
    setTimeout(() => {
      try {
        Object.assign(POMO, { running: false, remaining: null, mode: "work", over: false, base: 0, brkLen: null });
        pomoStartFor(id, "pomodoro"); W.focusStarts++;
        if (typeof toast === "function") toast(W5("focusStarted", "Focus session started"));
        if (typeof scheduleRender === "function") scheduleRender();
      } catch (e) { /* the focus timer isn't available here */ }
    }, 0);
  };
  cat("w5d-track", "time");
  SETTINGS_SECTIONS.push({ id: "w5d-track", title: () => W5("trackTitle", "Focus sessions and tracking"), html: () =>
    sw("w5d-set", focusOnTrack(), W5("trackFocus", "Start a focus session whenever tracking starts"), W5("trackFocusSub", "Starting time tracking on a task (Y, the play button or the task panel) also starts a Pomodoro focus session for it, like Super Productivity."), `data-k="trackFocus"`) });
  ACT["w5d-set"] = el => { S.settings[el.dataset.k] = !!el.checked; saveSettings(); refresh(); };

  /* ======================================================================
     2. CALENDAR URL: A FRESHLY OPENED BOOKMARK KEEPS ITS OWN HASH (Mindwtr 195)
     ====================================================================== */
  const BOOT_HASH = String(location.hash || "").slice(1);
  const bootCal = /^calendar-(month|week|day|schedule|year)-(\d{4}-\d{2}-\d{2})$/.exec(BOOT_HASH);
  W.bootCal = bootCal ? BOOT_HASH : null;
  if (bootCal) {
    let touched = false; const t0 = Date.now();
    ["tc-nav", "tc-mode", "tc-day", "tc-today", "tt-yday", "nav"].forEach(n => { const o = ACT[n]; if (typeof o === "function") ACT[n] = function () { touched = true; return o.apply(this, arguments); }; });
    document.addEventListener("keydown", () => { touched = true; }, { capture: true });
    window.addEventListener("hashchange", () => { if (location.hash.slice(1) !== BOOT_HASH) touched = true; }); // a link or a typed address
    const enforce = () => {
      if (touched || Date.now() - t0 > 5000 || typeof S === "undefined") return;
      const r = String(S.route || "");
      if (r && !/^calendar(-|$)/.test(r)) return; // the person went somewhere else
      if (location.hash.slice(1) !== BOOT_HASH) { touched = true; return; } // the address changed (a link or a typed URL)
      if (S.ui.calMode !== bootCal[1] || S.ui.calDay !== bootCal[2] || (r && r !== BOOT_HASH)) {
        S.ui.calMode = bootCal[1]; S.ui.calDay = bootCal[2]; S.route = BOOT_HASH;
        try { if (location.hash.slice(1) !== BOOT_HASH) history.replaceState(null, "", "#" + BOOT_HASH); } catch (e) {}
        if (typeof headKey !== "undefined") { try { headKey = null; } catch (e) {} } // eslint-disable-line no-global-assign
        if (typeof render === "function" && S.ready) render();
      }
    };
    [0, 150, 400, 900, 1800].forEach(ms => setTimeout(enforce, ms));
    if (typeof AFTER !== "undefined") AFTER.push(m => { if (m && m.kind === "calendar") enforce(); });
  }

  /* ======================================================================
     3. TRELLIS SYNC SERVER ON THE PLAIN WEB PAGE + "ALLOW INSECURE CONNECTIONS (HTTP)" (Mindwtr A19)
     ====================================================================== */
  // The native Trellis apps only: desktop (Tauri) and mobile (Capacitor). The installed web app (TRELLIS_PLATFORM "pwa") is a
  // browser page, so it is not one of them (same fix as js/wave10-int.js after audit round 8; wave 11).
  const apps = () => {
    const w = window;
    if ((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && typeof w.Capacitor.isNativePlatform === "function" && w.Capacitor.isNativePlatform())) return true;
    return ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM);
  };
  const webDirect = () => !apps() && !(window.claude && window.claude.use) && typeof fetch === "function";
  function isPrivateHost(host) {
    const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || /\.(localhost|local|lan|home\.arpa)$/.test(h)) return true;
    const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (v4) { const a = +v4[1], b = +v4[2]; return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
    if (h.includes(":")) return h === "::1" || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h);
    return false;
  }
  /** "" when the sync address may be used; otherwise the reason. */
  function checkSyncUrl(raw, allowInsecure) {
    let u; try { u = new URL(raw); } catch (e) { return W5("urlFull", "Enter a full address that starts with https://"); }
    if (u.protocol === "https:") return "";
    if (u.protocol === "http:") return isPrivateHost(u.hostname) || allowInsecure ? "" : W5("urlHttp", "Use an https:// address. Plain http only works for addresses on your local network, or turn on “Allow insecure connections (HTTP)”.");
    return W5("urlFull", "Enter a full address that starts with https://");
  }
  W.checkSyncUrl = checkSyncUrl;
  const srvCfg = () => META().get("w5dServer", {}) || {};
  const srvSet = patch => META().set("w5dServer", Object.assign({}, srvCfg(), patch));
  function webClient() {
    const c = srvCfg(); const base = String(c.url || "").trim().replace(/\/+$/, "");
    if (!base) throw { code: "selection_required", message: W5("needUrl", "Enter your sync server address first.") };
    const bad = checkSyncUrl(base, !!c.allowInsecure); if (bad) throw { code: "selection_required", message: bad };
    if (!c.token) throw { code: "selection_required", message: W5("needToken", "Enter the access token first.") };
    if (typeof TrellisSyncHttp === "undefined") throw { code: "tool_error", message: "sync client missing" };
    return TrellisSyncHttp.createSelfHostedProvider({ baseUrl: base, token: c.token, fetch: W.fetch || undefined });
  }
  function insecureHTML(on) {
    return sw("w5d-srv-insecure", on, W5("insecure", "Allow insecure connections (HTTP)"), W5("insecureSub", "Lets this device use a plain http:// sync address on any host, such as a VPN or Tailscale name. Your tasks and access token then travel unencrypted, so use it only on a network you trust. Addresses on your local network work without it."))
      + (on ? `<p class="px-msg err w5d-warn" role="alert">${esc(W5("insecureWarn", "Insecure connections are allowed on this device: anyone on the network path can read your tasks and token."))}</p>` : "");
  }
  function serverFormHTML() {
    const c = srvCfg();
    return `<p class="muted w5d-note">${esc(W5("srvNote", "Talks to your self-hosted Trellis Sync server directly. The server must allow this page's address (CORS); the web app served by the server itself always can."))}</p>
      <div class="fl-grid"><label>${esc(W5("srvUrl", "Server address"))}<input class="ctl" type="url" data-act-change="w5d-srv" data-k="url" value="${esc(c.url || "")}" placeholder="https://sync.example.com" spellcheck="false"></label>
      <label>${esc(W5("srvToken", "Access token"))}<input class="ctl" type="password" data-act-change="w5d-srv" data-k="token" value="" placeholder="${c.token ? esc(W5("tokenSaved", "Saved. Type to replace")) : ""}" autocomplete="off"></label></div>
      ${insecureHTML(!!c.allowInsecure)}${msgHTML("srv")}`;
  }
  ACT["w5d-srv"] = el => { const k = el.dataset.k; const v = el.value.trim(); if (k === "token") { if (!v) return; el.value = ""; } const go = () => { srvSet({ [k]: v }); if (k === "url") { const bad = v ? checkSyncUrl(v, !!srvCfg().allowInsecure) : ""; W.msg.srv = bad ? { msg: bad, kind: "err" } : null; } refresh(); }; if (k === "url") syncMove({ server: v }, go, refresh); else go(); };
  ACT["w5d-srv-insecure"] = el => { srvSet({ allowInsecure: !!el.checked }); const u = srvCfg().url; W.msg.srv = u && checkSyncUrl(u, !!el.checked) ? { msg: checkSyncUrl(u, !!el.checked), kind: "err" } : null; refresh(); };
  if (typeof registerSyncProvider === "function") {
    registerSyncProvider({
      id: "selfhosted-web", label: "Trellis Sync Server (direct)", kind: "server",
      available: () => webDirect(),
      settingsHTML: serverFormHTML,
      deltaClient: () => webClient(), // delta sync (js/sync/sync-delta.js): POST /v1/delta on the same server
      async sync(local, ctx = {}) {
        const c = webClient();
        try {
          if (typeof TrellisSync !== "undefined" && TrellisSync.getCodec && TrellisSync.getCodec().on) return await TrellisSync.runServerSync({ client: c, local, since: ctx.since, now: ctx.now });
          const res = await c.push(local, ctx.deltaQuery ? { query: ctx.deltaQuery } : {}); // ?delta=<node>:<seq>: the snapshot exchange of a delta device
          const delta = res && res.delta ? res.delta : undefined;
          // the server says its merged copy is exactly what we sent: nothing to download (wave 11, js/wave11-perf.js)
          if (res && res.upToDate === true) return { merged: local, stats: res.stats ? res.stats : undefined, delta };
          const { snapshot } = await c.pull();
          return { merged: snapshot, stats: res && res.stats ? res.stats : undefined, delta };
        } catch (e) {
          if (e && (e.code === "needs_passphrase" || e.code === "bad_passphrase" || e.code === "no_crypto")) throw e;
          if (e && e.status === 409 && e.body && e.body.encrypted) throw e;
          throw { code: e && (e.status === 401 || e.status === 403) ? "needs_reauth" : e && e.status === 0 ? "server_unavailable" : "tool_error", message: String((e && e.message) || "The Trellis Sync server didn't respond.") };
        }
      },
    });
  }

  /* ======================================================================
     4. E-MAIL REMINDERS AND DIGEST ON THE SYNC SERVER (Vikunja VK-D04)
     ====================================================================== */
  const unwrap = r => { const p = r && typeof r === "object" && "payload" in r ? r.payload : r; if (!p) return null; if (p.structuredContent) return p.structuredContent; const tx = Array.isArray(p.content) ? p.content.filter(c => c && c.type === "text").map(c => c.text).join("") : null; if (tx) { try { return JSON.parse(tx); } catch (e) { return { error: tx }; } } return p; };
  /** The sync server this device talks to: {kind:"http", client} | {kind:"mcp", mcp} | null. */
  async function serverRoute() {
    const c = srvCfg();
    if (c.url && c.token) return { kind: "http", client: webClient() };
    if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.selfHostedClient) {
      try { const cl = await TrellisPlatform.selfHostedClient(); if (cl && typeof cl.request === "function") return { kind: "http", client: cl }; } catch (e) { /* not set up in the apps */ }
    }
    const m = typeof syncGetMcp === "function" ? await syncGetMcp() : (window.claude && window.claude.use ? await Promise.resolve(window.claude.use("mcp")).catch(() => null) : null);
    if (m && typeof m.callTool === "function") return { kind: "mcp", mcp: m };
    return null;
  }
  /** op: "get" | "save" | "test" | "digest". Returns {smtpConfigured, email, ...}. */
  async function mailCall(op, email) {
    const r = await serverRoute(); W.calls.push({ op, via: r && r.kind });
    if (!r) throw { code: "no_server" };
    if (r.kind === "http") {
      const req = (m, p, body) => r.client.request(m, p, body === undefined ? {} : { body }).then(x => x.json);
      if (op === "save") return req("PATCH", "/v1/integrations", { email });
      if (op === "test") { const t = await req("POST", "/v1/integrations/email/test", {}); return Object.assign(await req("GET", "/v1/integrations"), { test: t }); }
      if (op === "digest") { const d = await req("POST", "/v1/integrations/email/digest", {}); return Object.assign(await req("GET", "/v1/integrations"), { digest: d }); }
      return req("GET", "/v1/integrations");
    }
    const args = op === "save" ? { email } : op === "test" ? { test: true } : op === "digest" ? { digest: true } : {};
    let res; try { res = await r.mcp.callTool("Trellis Sync", "trellis_notifications", args); } catch (e) { throw { code: (e && e.code) || "tool_error", message: String((e && e.message) || e) }; }
    const d = unwrap(res) || {};
    if ((res && res.isError) || d.error) throw { code: "tool_error", status: d.status, message: d.error || "the server refused" };
    return d;
  }
  W.mailCall = mailCall;
  function mailErr(e) {
    const c = e && e.code; const st = e && e.status;
    if (c === "no_server") return W5("mailNoServer", "Connect a Trellis Sync server first (Settings → Sync), or add the “Trellis Sync” connector in claude.ai.");
    if (st === 501 || /isn't configured|SMTP/i.test(String(e && e.message))) return W5("mailNoSmtp", "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST on the server (see its README).");
    if (st === 401 || st === 403 || c === "needs_reauth") return W5("mailAuth", "The sync server refused the access token.");
    if (c === "selection_required") return String(e.message);
    return W5("mailErr", "The sync server reported a problem: {msg}", { msg: String((e && e.message) || c || "unknown").slice(0, 200) });
  }
  const mailView = () => W.mail || null;
  async function mailRun(op, email) {
    if (W.busy.mail) return; W.busy.mail = true; refresh();
    try {
      const v = await mailCall(op, email); W.mail = { smtpConfigured: !!v.smtpConfigured, email: Object.assign({ to: "", reminders: false, digest: false, digestTime: "08:00" }, v.email || {}) };
      const msg = op === "save" ? W5("mailSaved", "Saved on your sync server.") : op === "test" ? W5("mailTestSent", "Test e-mail sent to {to}.", { to: W.mail.email.to }) : op === "digest" ? W5("mailDigestSent", "Digest sent ({n} tasks).", { n: v.digest ? (v.digest.overdue || 0) + (v.digest.today || 0) : 0 }) : (W.mail.smtpConfigured ? "" : W5("mailNoSmtp", "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST on the server (see its README)."));
      W.msg.mail = msg ? { msg, kind: op === "get" && !W.mail.smtpConfigured ? "err" : "ok" } : null;
    } catch (e) { W.msg.mail = { msg: mailErr(e), kind: "err" }; }
    finally { W.busy.mail = false; refresh(); }
  }
  W.mailRun = mailRun;
  function mailHTML() {
    const v = mailView(); const e = (v && v.email) || {}; const dis = W.busy.mail ? "disabled" : "";
    const body = v ? `<div class="fl-grid"><label>${esc(W5("mailTo", "Send to"))}<input class="ctl" type="email" name="to" value="${esc(e.to || "")}" placeholder="you@example.com" autocomplete="email"></label>
        <label>${esc(W5("mailTime", "Digest time"))}<input class="ctl" type="time" name="digestTime" value="${esc(e.digestTime || "08:00")}"></label></div>
        <label class="switch"><input type="checkbox" name="reminders" ${e.reminders ? "checked" : ""}><span>${esc(W5("mailRem", "E-mail me reminders when they come due"))}</span></label>
        <label class="switch"><input type="checkbox" name="digest" ${e.digest ? "checked" : ""}><span>${esc(W5("mailDigest", "Daily digest of overdue and due-today tasks"))}<div class="sub">${esc(W5("mailDigestSub", "Includes planned dates (Todoist-style dates) that are due today."))}</div></span></label>
        <div class="fl-inline"><button class="btn primary" type="submit" ${dis}>${esc(W5("mailSave", "Save"))}</button><button type="button" class="btn sm" data-act="w5d-mail-test" ${dis || !e.to ? "disabled" : ""}>${esc(W5("mailTest", "Send a test e-mail"))}</button><button type="button" class="btn sm" data-act="w5d-mail-digest" ${dis || !e.to ? "disabled" : ""}>${esc(W5("mailDigestNow", "Send the digest now"))}</button></div>`
      : `<div class="fl-inline"><button type="button" class="btn primary" data-act="w5d-mail-load" ${dis}>${esc(W.busy.mail ? W5("mailLoading", "Asking your sync server…") : W5("mailLoad", "Show my e-mail settings"))}</button></div>`;
    return `<p class="muted w5d-note">${esc(W5("mailNote", "Your Trellis Sync server can e-mail you reminders and a daily digest, even while Trellis is closed. These settings live on the server."))}</p>
      <form class="stack w5d-mail" data-form="w5d-mail">${body}</form>${msgHTML("mail")}`;
  }
  cat("w5d-mail", "reminders");
  SETTINGS_SECTIONS.push({ id: "w5d-mail", title: () => W5("mailTitle", "E-mail notifications"), html: mailHTML });
  ACT["w5d-mail-load"] = () => mailRun("get");
  ACT["w5d-mail-test"] = () => mailRun("test");
  ACT["w5d-mail-digest"] = () => mailRun("digest");
  ACT["form:w5d-mail"] = f => {
    const to = f.to ? f.to.value.trim() : ""; const email = { to, reminders: !!(f.reminders && f.reminders.checked), digest: !!(f.digest && f.digest.checked), digestTime: (f.digestTime && f.digestTime.value) || "08:00" };
    if ((email.reminders || email.digest) && !to) {
      // w6d (VK-D04 bug): keep what the user just ticked/typed when the form re-renders with the error.
      if (W.mail) W.mail = Object.assign({}, W.mail, { email: Object.assign({}, W.mail.email, email) });
      say("mail", W5("mailNeedTo", "Enter the address to send to first."), "err"); return;
    }
    mailRun("save", email);
  };

  /* ======================================================================
     5. OMNIFOCUS: SINGLE-ACTION LISTS AND THE `paste` URL COMMAND
     ====================================================================== */
  if (typeof Engine !== "undefined" && typeof Engine.projectHasNextAction === "function") {
    const o = Engine.projectHasNextAction;
    Engine.projectHasNextAction = function (p, tasks) { return !!(p && p.singleActions) || o.apply(this, arguments); }; // never stalled
  }
  if (typeof window.nextActionPrompt === "function") {
    const o = window.nextActionPrompt;
    window.nextActionPrompt = function (p) { if (p && p.singleActions) return; return o.apply(this, arguments); };
  }
  if (typeof openModal === "function") {
    const o = openModal;
    openModal = function () { // eslint-disable-line no-global-assign
      const r = o.apply(this, arguments);
      try {
        const f = $1('#modalWrap form[data-form="pj-project"]');
        if (f && !f.querySelector('[name="w5dSingle"]')) {
          const p = S.projects[f.dataset.id];
          const html = `<label class="pj-check w5d-single"><input type="checkbox" name="w5dSingle" ${p && p.singleActions ? "checked" : ""}> ${esc(W5("single", "Single-action list (loose tasks: never stalled, no next-action prompt)"))}</label>`;
          const at = f.querySelector(".fd-auto") || f.querySelector(".pj-check") || f.querySelector(".row-btns"); if (at) at.insertAdjacentHTML("beforebegin", html);
        }
      } catch (e) { /* not the project editor */ }
      return r;
    };
  }
  if (ACT["form:pj-project"]) {
    const o = ACT["form:pj-project"];
    ACT["form:pj-project"] = function (form) {
      const id = form.dataset.id; const box = form.querySelector('[name="w5dSingle"]'); const val = box ? box.checked : undefined; const before = new Set(Object.keys(S.projects));
      const r = o.apply(this, arguments);
      const p = id ? S.projects[id] : Object.values(S.projects).find(x => !before.has(x.id));
      if (p && val !== undefined && !!p.singleActions !== val) { if (val) p.singleActions = true; else delete p.singleActions; saveProject(p); }
      return r;
    };
  }
  /** trellis://paste?content=<TaskPaper>&target=<inbox|project name> (OmniFocus omnifocus:///paste). */
  function urlPaste(a) {
    const text = String(a.content || a.text || a.taskpaper || "");
    if (!text.trim()) { toast(W5("pasteEmpty", "The paste link has no TaskPaper text.")); return true; }
    if (typeof IOX === "undefined" || typeof IOXUI === "undefined" || !IOXUI.applyPlan) return false;
    const plan = IOX.taskpaper(text, { now: typeof wallNow === "function" ? wallNow() : new Date() });
    if (!plan || plan.error) { toast((plan && plan.error) || W5("pasteBad", "The TaskPaper text couldn't be read.")); return true; }
    const rec = IOXUI.applyPlan(plan, { src: "TaskPaper", batch: newId() });
    const target = String(a.target || a.project || "").trim();
    if (target && !/^inbox$/i.test(target)) {
      let p = Object.values(S.projects).find(x => !x.deletedAt && String(x.name).toLowerCase() === target.toLowerCase());
      if (!p && !/^projects?$/i.test(target)) p = createProject({ name: target.slice(0, 200) });
      if (p) rec.tasks.forEach(id => { const t = S.tasks[id]; if (t && !t.projectId) updateTask(id, { projectId: p.id, status: t.status === "inbox" ? "next" : t.status }); });
    }
    toast(W5("pasted", "Pasted {n} tasks from TaskPaper", { n: rec.tasks.length }), () => IOXUI.undoImport(rec));
    if (typeof scheduleRender === "function") scheduleRender();
    return true;
  }
  W.urlPaste = urlPaste;
  if (typeof window.trellisUrlAction === "function") {
    const o = window.trellisUrlAction;
    window.trellisUrlAction = function (action, params) { if (action === "paste") { try { return urlPaste(params || {}); } catch (e) { toast(String(e.message || e)); return true; } } return o.apply(this, arguments); };
  }

  /* ======================================================================
     6. TODOIST: KARMA PENALTY FOR OVERDUE TASKS, FILTER COLOURS
     ====================================================================== */
  // Todoist takes karma away for tasks that stay overdue (4 days or more). Each day the app sees such tasks it records
  // 2 points per task for that day (the day's highest count wins); the total is subtracted from the karma score.
  const KARMA_DAYS = 4, KARMA_PTS = 2;
  // w6d (Todoist 89): a passed Todoist date (planned, no deadline) counts too whenever past planned dates count as overdue.
  const plannedCounts = () => S.settings.plannedOverdue == null ? S.settings.quickAddMode === "todoist" : !!S.settings.plannedOverdue;
  const overdueLong = () => { const T = today(); const lim = addDays(T, -KARMA_DAYS); const pc = plannedCounts(); return all().filter(t => isOpen(t) && !["someday", "reference"].includes(t.status) && (t.due ? dateOf(t.due) <= lim : pc && !!t.planned && dateOf(t.planned) <= lim)).length; };
  function karmaLedger() {
    const T = today(); const led = Object.assign({}, META().get("w5dKarma", {}) || {});
    const n = overdueLong() * KARMA_PTS;
    if (n > (led[T] || 0)) { led[T] = n; const keys = Object.keys(led).sort(); while (keys.length > 400) delete led[keys.shift()]; META().set("w5dKarma", led); }
    return led;
  }
  window.karmaPenalty = () => { try { return Object.values(karmaLedger()).reduce((a, b) => a + (+b || 0), 0); } catch (e) { return 0; } };
  window.karmaPenaltyNote = () => { const p = window.karmaPenalty(); return ", " + I7("karmaNote", "minus {pts} a day for each task overdue {days}+ days", { pts: KARMA_PTS, days: KARMA_DAYS }) + (p ? " " + I7("karmaSoFar", "(−{n} so far)", { n: p }) : "") + "."; };
  setInterval(() => { if (S.ready) { try { karmaLedger(); } catch (e) {} } }, 10 * 60000);

  const FILTER_COLORS = ["#D1453B", "#EB8909", "#E7B008", "#7ECC49", "#299438", "#14AAF5", "#4073FF", "#884DFF", "#AF38EB", "#E05194", "#808080"];
  const filters = () => S.settings.filters || [];
  ROUTES.push(route => route === "filters" ? { kind: "w5d-filters", title: W5("filtersTitle", "Filters"), sub: W5("filtersSub", "Saved filters: colour, favourite and open them."), noQuickAdd: true } : null);
  BODY["w5d-filters"] = () => {
    const fs = filters().slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
    if (!fs.length) return emptyHTML("filter", esc(W5("filtersEmpty", "No saved filters yet")), esc(W5("filtersEmptyText", "Search for something, then choose Save as filter.")));
    return `<div class="w5d-filters">${fs.map(f => `<div class="w5d-frow" data-w5d-filter="${esc(f.id)}"><span class="w5d-fdot" style="background:${esc(f.color || "var(--muted)")}"></span>
      <button type="button" class="w5d-fname" data-act="nav" data-route="filter-${esc(f.id)}">${esc(typeof filterLabel === "function" ? filterLabel(f) : f.name)}</button><span class="mono muted w5d-fq">${esc(f.query || "")}</span>
      <label class="w5d-fcol">${esc(W5("colour", "Colour"))}<select class="ctl sm" data-act-change="w5d-filter-color" data-id="${esc(f.id)}" aria-label="${esc(W5("colourOf", "Colour of {name}", { name: f.name }))}"><option value="">${esc(W5("noColour", "None"))}</option>${FILTER_COLORS.map(c => `<option value="${c}" ${f.color === c ? "selected" : ""} style="color:${c}">● ${c}</option>`).join("")}</select></label>
      <button type="button" class="icon-btn ${f.favorite ? "on" : ""}" data-act="w5d-filter-fav" data-id="${esc(f.id)}" aria-label="${esc(W5("fav", "Favourite"))}" title="${esc(W5("fav", "Favourite"))}">${ic("star")}</button></div>`).join("")}</div>`;
  };
  ACT["w5d-filter-color"] = el => { const f = filters().find(x => x.id === el.dataset.id); if (!f) return; if (el.value) f.color = el.value; else delete f.color; saveSettings(); if (typeof renderSide === "function") renderSide(); renderBody(); };
  ACT["w5d-filter-fav"] = el => { const f = filters().find(x => x.id === el.dataset.id); if (!f) return; f.favorite = !f.favorite; saveSettings(); if (typeof renderSide === "function") renderSide(); renderBody(); };
  if (typeof NAV_EXTRA !== "undefined") NAV_EXTRA.push({ group: "extras", route: "filters", label: W5("filtersNav", "Filters"), icon: "filter", count: () => "" });
  const paintFilters = () => {
    $all('#side .nav[data-route^="filter-"]').forEach(b => { const f = filters().find(x => x.id === b.dataset.route.slice(7)); const i = b.querySelector("svg, .ic-glyph, .ic"); if (i) i.style.color = f && f.color ? f.color : ""; });
  };
  if (typeof renderSide === "function") renderSide = (orig => function () { const r = orig.apply(this, arguments); try { paintFilters(); } catch (e) {} return r; })(renderSide); // eslint-disable-line no-global-assign
  AFTER.push(m => { if (!m || m.kind !== "savedfilter") return; const f = filters().find(x => x.id === m.fid); const i = $1("#viewHead .pj-ficon, #viewBody .pj-ficon"); if (i) i.style.color = f && f.color ? f.color : ""; });

  /* ======================================================================
     Styles (tokens only; 400 px and both themes)
     ====================================================================== */
  const st = document.createElement("style");
  st.textContent = `.w5d-note{margin:0;font-size:12px}.w5d-warn{margin:4px 0 0}.w5d-mail .fl-grid{margin:0}
.w5d-filters{display:flex;flex-direction:column;gap:6px}.w5d-frow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.w5d-fdot{width:12px;height:12px;border-radius:50%;flex:none}.w5d-fname{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--ink);cursor:pointer;text-align:left}
.w5d-fq{font-size:12px;flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.w5d-fcol{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}`;
  document.head.appendChild(st);

  return { checkSyncUrl, mailCall, urlPaste, focusOnTrack };
})();
if (typeof module !== "undefined") module.exports = Wave5Data;
