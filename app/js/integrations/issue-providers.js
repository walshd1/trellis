/* Issue providers: Jira / OpenProject worklogs through the sync server, ClickUp / Trello / Deck and Bugwarrior trackers loaded on
 * first use (prefix w12u). Loads at start-up (index.html). Registers: AFTER. Tests: test/wave12-ui.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const IT = LXP("w12u.");
  const T = { lastWorklog: null };

  /* ======================================================================
     3. JIRA WORKLOGS FROM A WEB PAGE THROUGH THE SYNC SERVER
     ====================================================================== */
  const UI10 = () => window.W10IUI || { test: {} };
  /** Whether this is the desktop or mobile app (Tauri / Capacitor), where trackers can be reached without the sync server. */
  const nativeApp = () => { const w = window; return !!((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && w.Capacitor.isNativePlatform && w.Capacitor.isNativePlatform()) || ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM)); };
  const artifactPage = () => !nativeApp() && !!(window.claude && window.claude.use);
  /** The user's sync server {base, token} (a test server first), or null. */
  async function syncServer() {
    if (UI10().test.server) return UI10().test.server;
    try { return window.W6D && W6D.syncServer ? await W6D.syncServer() : null; } catch (e) { return null; }
  }
  /** Call the sync server's REST API (method, path, JSON body); no server throws needs_server, an error answer throws its message. → Promise of the JSON */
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
  // sources whose hosts answer no browser CORS requests: a web page uploads their worklogs through the sync server
  const SERVER_ONLY = { jira: "Jira", openproject: "OpenProject" };
  /** Route the time-entry upload of server-only sources (Jira, OpenProject) through the sync server (once per source). */
  function routeWorklogs() {
    if (!GX.SOURCES) return;
    Object.keys(SERVER_ONLY).forEach(k => {
      const def = GX.SOURCES[k]; if (!def || !def.timeEntry || def.w12uRouted) return;
      const direct = def.timeEntry;
      def.timeEntry = function (p, ref, day, seconds, comment, o) {
        if (nativeApp() || artifactPage()) return direct.apply(this, arguments);
        return worklogViaServer(p, ref, day, seconds, comment);
      };
      def.w12uRouted = true;
    });
  }
  routeWorklogs();

  /* ======================================================================
     5b. ISSUE PROVIDERS: CLICKUP, TRELLO, NEXTCLOUD DECK (js/integrations/issue-sources-more.js)
     ====================================================================== */
  /* These providers and Bugwarrior's trackers (lib/bw-sources.js, Taskwarrior row 203) load on first use: until then each
     type is a stand-in in GX.SOURCES (GX: js/integrations/sources.js, a top-level const) with its label and fields, whose
     fetch / close / reopen load both modules and hand over. "label|t(oken) b(ase) u(ser)|name for messages" */
  const LAZY = { clickup: "ClickUp tasks|t|ClickUp", trello: "Trello cards|t|Trello", deck: "Nextcloud Deck cards|tbu|Nextcloud Deck", youtrack: "YouTrack issues|tb|YouTrack", bugzilla: "Bugzilla bugs|tb|Bugzilla", pagure: "Pagure issues|t|Pagure", taiga: "Taiga items|t|Taiga", phabricator: "Phabricator tasks|tb|Phabricator", todoist: "Todoist tasks|t|Todoist", kanboard: "Kanboard tasks|tbu|Kanboard", shortcut: "Shortcut stories|t|Shortcut", trac: "Trac tickets|tbu|Trac" };
  const providers = GX.SOURCES ? Object.keys(LAZY).filter(k => !GX.SOURCES[k]) : [];
  let srcP = null;
  /** Load js/integrations/issue-sources-more.js and lib/bw-sources.js once, in order (ClickUp, Trello, Deck, Bugwarrior). → Promise */
  const loadSources = () => srcP || (srcP = ["js/integrations/issue-sources-more.js", "lib/bw-sources.js"].reduce((pr, src) => pr.then(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { srcP = null; rej({ code: "no_network", message: src }); }; document.head.appendChild(s); })), Promise.resolve()).then(() => {
    providers.forEach(k => { if (GX.SOURCES[k] && GX.SOURCES[k].stub) delete GX.SOURCES[k]; });
    W12S.installSources(GX).concat(TrellisBwSources.installSources(GX)).forEach(k => { const d = GX.SOURCES[k]; d.bw = true; d.webName = LAZY[k].split("|")[2];
      // like js/core/sandbox.js / js/integrations/tracker-sources.js: integrations that reach outside stay off in the sample-data sandbox
      ["fetch", "close", "reopen"].forEach(m => { const fn = d[m]; d[m] = function () { if (window.W5BUI && W5BUI.sandbox) return Promise.reject({ code: "sandbox", message: IT("sandbox", "Sync is off in the sandbox.") }); return fn.apply(this, arguments); }; }); });
    return GX.SOURCES;
  }));
  providers.forEach(k => { const [label, f, webName] = LAZY[k].split("|"); const via = m => function () { const a = arguments; return loadSources().then(S2 => S2[k][m].apply(S2[k], a)); };
    GX.SOURCES[k] = { stub: true, bw: true, label, system: k, webName, needsToken: f.includes("t"), needsBase: f.includes("b"), needsUser: f.includes("u"), fetch: via("fetch"), close: via("close"), reopen: via("reopen") }; });
  AFTER.push(() => {
    const f = $('form[data-form="gx-src-add"]'); if (!f || f.querySelector(".w12u-src-hint") || !providers.length) return;
    const hint = document.createElement("p"); hint.className = "muted w12u-src-hint";
    hint.textContent = IT("srcHint", "ClickUp: a personal API token. Trello: your API key in the account field and a token. Nextcloud Deck: your Nextcloud address, login name in the account field and an app password. On a web page these run on your Trellis Sync server.") + " " + IT("srcHintBw", "YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut and Trac: a token or API key, and the address of a self-hosted server; Kanboard and Trac also need your login in the account field (Trac: your password as the token).");
    f.appendChild(hint);
  });

  Object.assign(W12U, { worklogViaServer, routeWorklogs, SERVER_ONLY, providers, loadSources, test: T });
})();
