/* Settings → Data → Import by signing in (prefix w5b, part of W5BUI): Trello (API key, sign-in, boards, import) and Microsoft
 * To Do (import through the Microsoft account of Settings → Integrations). The section's HTML and its buttons' handlers
 * (ACT form:w5b-tr-key, w5b-tr-signin, w5b-tr-boards, w5b-tr-import, w5b-ms-signin, w5b-ms-import). Loads lazily: the Lazy
 * group "w5b-imp" (js/io/sign-in-import.js), when Settings first draws the section or one of its actions runs. Tests:
 * test/wave5-big.smoke.js, test/wave6-data.smoke.js, test/wave7-data.smoke.js, test/redteam-client.smoke.js. */
"use strict";
(function () {
  const W = globalThis.W5BUI;
  const { $1, IT, META, apps, directNet, msgHTML, net, say } = W._h;
  const C = Lazy.ctx("w5b-imp");
  const { trCfg, trSet } = C;
  /** Trello's authorise URL for an app key (token back in the URL fragment where the page has an http(s) address). */
  const trAuthUrl = key => { const ret = /^https?:/.test(location.protocol) ? `&callback_method=fragment&return_url=${encodeURIComponent(location.origin + location.pathname)}` : ""; return `https://trello.com/1/authorize?expiration=30days&name=Trellis&scope=read&response_type=token&key=${encodeURIComponent(key)}${ret}`; };
  /** Call Trello's REST API with the key and token. → Promise of the JSON */
  const trApi = async (path, q) => { const c = trCfg(); const sep = path.includes("?") ? "&" : "?"; const r = await Sources.http(net(), `https://api.trello.com/1${path}${sep}${q ? q + "&" : ""}key=${encodeURIComponent(c.key || "")}&token=${encodeURIComponent(c.token || "")}`, { headers: { Accept: "application/json" } }); return r.json; };
  ACT["form:w5b-tr-key"] = f => { trSet({ key: f.key.value.trim(), token: f.token.value.trim() || trCfg().token || "" }); W.imports.trBoards = null; say("imp", IT("trSaved", "Saved. Press Load boards."), "ok"); };
  ACT["w5b-tr-signin"] = () => { const c = trCfg(); if (!c.key) { say("imp", IT("trNeedKey", "Enter your Trello API key first (trello.com/power-ups/admin → your Power-Up → API key)."), "err"); return; } try { sessionStorage.setItem("w5bTrelloPending", "1"); localStorage.setItem("w5bTrelloPendingAt", String(Date.now())); } catch (e) { /* storage blocked: Trello still answers, the person pastes the token */ } const url = trAuthUrl(c.key); W.imports.lastAuth = url; if (W.test.noRedirect) return; if (/^https?:/.test(location.protocol) && !apps()) location.assign(url); else window.open(url, "_blank", "noopener"); };
  ACT["w5b-tr-boards"] = async () => {
    say("imp", IT("trLoading", "Reading your Trello boards…"));
    try { const l = await trApi("/members/me/boards", "filter=open&fields=name,id,closed"); W.imports.trBoards = (Array.isArray(l) ? l : []).map(b => ({ id: b.id, name: b.name })); say("imp", IT("trBoardsN", "{n} boards found.", { n: W.imports.trBoards.length }), "ok"); }
    catch (e) { say("imp", impErr(e, "Trello"), "err"); }
  };
  ACT["w5b-tr-import"] = async el => {
    const id = el.dataset.v || ($1('#viewBody select[name="w5b-tr-board"]') || {}).value; if (!id) return;
    say("imp", IT("trReading", "Reading the board…"));
    try {
      const b = await trApi(`/boards/${encodeURIComponent(id)}`, "lists=all&cards=all&card_fields=all&checklists=all&labels=all&members=all&actions=commentCard&actions_limit=1000&fields=name,desc,url");
      await Lazy.use("importers"); // ImportFormats and the preview (Lazy group "importers")
      openImport("trello", b.name || "Trello", ImportFormats.trello(W5B.trelloBoardToExport(b), { now: new Date() })); say("imp", "");
    } catch (e) { say("imp", impErr(e, "Trello"), "err"); }
  };
  const msAcct = () => META().get("gxMs", {}) || {};
  ACT["w5b-ms-signin"] = () => { if (!msAcct().clientId) { say("imp", IT("msNeedId", "Enter the Microsoft application (client) ID in Settings → Integrations → Microsoft account first, then sign in there."), "err"); return; } if (ACT["gx-signin"]) ACT["gx-signin"]({ dataset: { v: "gxMs:microsoft" } }); };
  ACT["w5b-ms-import"] = async () => {
    const a = msAcct(); if (!a.accessToken && !a.refreshToken) { say("imp", IT("msNeed", "Sign in to Microsoft first."), "err"); return; }
    say("imp", IT("msLoading", "Reading your Microsoft To Do lists…"));
    try {
      const f = net(); const base = (a.graphBase || "https://graph.microsoft.com/v1.0").replace(/(?<!\/)\/+$/, "");
      const auth = Sources.makeAuth(a, /** @type {any} */ ({ fetch: f, provider: "microsoft", onUpdate: c => META().set("gxMs", Object.assign(msAcct(), c)) }));
      const lists = await auth.with(async tok => {
        const H = { Authorization: "Bearer " + tok, Accept: "application/json" }; const get = async u => { const out = []; let url = u, n = 0; while (url && n++ < 20) { const r = await Sources.http(f, url, { headers: H }); out.push(...((r.json && r.json.value) || [])); url = r.json && r.json["@odata.nextLink"]; } return out; };
        const ls = await get(`${base}/me/todo/lists`);
        for (const l of ls) l.tasks = await get(`${base}/me/todo/lists/${encodeURIComponent(l.id)}/tasks?$top=100&$expand=checklistItems`);
        return ls;
      });
      await Lazy.use("importers");
      openImport("mstodo", "Microsoft To Do", ImportFormats.msTodo(W5B.graphToTodo(lists), { now: new Date() })); say("imp", "");
    } catch (e) { say("imp", impErr(e, "Microsoft To Do"), "err"); }
  };
  /** A readable message for a sign-in import error of svc (network, refused, expired). */
  function impErr(e, svc) {
    const c = e && e.code;
    if (c === "no_network") return directNet() ? IT("impNet", "Couldn't reach {svc}. Check the connection and try again.", { svc }) : IT("impPage", "This page can't reach {svc}. Use the Trellis apps or the installed web app, or import an export file.", { svc });
    if (c === "needs_reauth") return IT("impAuth", "{svc} refused the sign-in. Sign in again.", { svc });
    return IT("impOther", "{svc} reported a problem: {msg}", { svc, msg: String((e && e.message) || c || "unknown").slice(0, 160) });
  }
  /** Show an import plan in the import preview (ImportUI.preview). */
  function openImport(kind, name, plan) {
    const U = window.ImportUI; if (!U) return; U.pending = { kind, name, files: [], opts: {}, update: false, plan };
    if (typeof U.preview === "function") U.preview(); else toast(IT("impNoPreview", "Import preview isn't available."));
  }
  C["w5b-imp"] = () => {
    const c = trCfg(); const can = directNet(); const ms = msAcct(); const boards = W.imports.trBoards;
    return `<p class="muted w5b-small">${esc(IT("impHelp", "Instead of an export file, sign in and pick what to import. You see the same preview as for files, and can undo the import. Tokens stay on this device."))}${can ? "" : " " + esc(IT("impPageNote", "On this page other sites can't be reached: use the Trellis apps or the installed web app."))}</p>
      <div class="w5b-imp card"><b>Trello</b><form class="fl-grid" data-form="w5b-tr-key" autocomplete="off"><label>${esc(IT("trKey", "API key"))}<input class="ctl" name="key" value="${esc(c.key || "")}" spellcheck="false"></label><label>${esc(IT("trToken", "Token (filled in by signing in, or paste it)"))}<input class="ctl" type="password" name="token" placeholder="${c.token ? esc(IT("trTokenSaved", "Saved — paste to replace")) : ""}"></label><div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button></div></form>
        <div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-tr-signin" ${can ? "" : "disabled"}>${esc(IT("trSignin", "Sign in with Trello"))}</button><button type="button" class="btn sm" data-act="w5b-tr-boards" ${can && c.key && c.token ? "" : "disabled"}>${esc(IT("trBoards", "Load boards"))}</button>${c.token ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div>
        ${boards && boards.length ? `<div class="fl-inline"><select class="ctl" name="w5b-tr-board" aria-label="${esc(IT("trBoard", "Board"))}">${boards.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select><button type="button" class="btn primary sm" data-act="w5b-tr-import">${esc(IT("trImport", "Preview import"))}</button></div>` : ""}</div>
      <div class="w5b-imp card"><b>Microsoft To Do</b><p class="muted w5b-small">${esc(IT("msHelp", "Uses the Microsoft account from Settings → Integrations (the same sign-in as the Microsoft To Do task source)."))}</p><div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-ms-signin" ${can ? "" : "disabled"}>${esc(IT("msSignin", "Sign in with Microsoft"))}</button><button type="button" class="btn sm primary" data-act="w5b-ms-import" ${can && (ms.accessToken || ms.refreshToken) ? "" : "disabled"}>${esc(IT("msImport", "Preview import of my lists"))}</button>${ms.accessToken || ms.refreshToken ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div></div>${msgHTML("imp")}`;
  };

  addStyle(`
    .w5b-imp{padding:10px;margin:8px 0}
  `);
})();
