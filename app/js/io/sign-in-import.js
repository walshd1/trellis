/* Trello and Microsoft To Do import by signing in (pure: W5B, Node); then the w5b files' shared render hook (prefix w5b). Loads at
 * start-up (index.html). ACT: form:w5b-tr-key, w5b-tr-signin, w5b-tr-boards, w5b-tr-import, w5b-ms-signin, w5b-ms-import.
 * Registers: SETTINGS_SECTIONS, DRAWER_AFTER, Hooks: render:end. Tests: test/redteam-client.smoke.js, test/wave5-big.smoke.js. */
"use strict";
(() => {
  /** Trello REST board (lists, cards, checklists, labels, actions) → the board export JSON shape ImportFormats.trello reads. */
  function trelloBoardToExport(b) {
    return { id: b.id, name: b.name || "Trello board", desc: b.desc || "", lists: b.lists || [], cards: b.cards || [], checklists: b.checklists || [], labels: b.labels || [], actions: b.actions || [], members: b.members || [] };
  }
  /** Graph lists with their tasks → [{displayName, tasks: [...]}] (ImportFormats.msTodo input). */
  const graphToTodo = lists => (lists || []).map(l => ({ id: l.id, displayName: l.displayName || "List", wellknownListName: l.wellknownListName, tasks: l.tasks || [] }));
  const api = { trelloBoardToExport, graphToTodo };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { $1, IT, META, apps, banner, bgAdopt, decorateComments, directNet, fixTitle, msgHTML, net, renderPicker, say, ui, wsWatch } = W._h;
  /* 9. Trello and Microsoft To Do import by signing in (VK-S05). Apps and the installed web app reach the services
     directly; the claude.ai page can't (it keeps the export-file importers). */
  const TR_KEY = "w5bTrello";
  const trCfg = () => META().get(TR_KEY, {}) || {};
  const trSet = p => META().set(TR_KEY, Object.assign(trCfg(), p));
  /** Trello's authorise URL for an app key (token back in the URL fragment where the page has an http(s) address). */
  const trAuthUrl = key => { const ret = /^https?:/.test(location.protocol) ? `&callback_method=fragment&return_url=${encodeURIComponent(location.origin + location.pathname)}` : ""; return `https://trello.com/1/authorize?expiration=30days&name=Trellis&scope=read&response_type=token&key=${encodeURIComponent(key)}${ret}`; };
  (function trReturn() { const m = /(?:^#|&)token=([A-Za-z0-9]{32,256})(?=&|$)/.exec(location.hash || ""); /* w6d: current Trello tokens start with "ATTA" (not hex only) */ /* w7d (VK-S05): the installed web app opens Trello in a new tab (noopener: no sessionStorage copy), so the pending marker also lives in localStorage (15 min) and the token is handed back to the original tab (js/io/trello-handoff.js) */ let lsAt = 0; try { lsAt = +localStorage.getItem("w5bTrelloPendingAt") || 0; } catch (e) {} const same = !!sessionStorage.getItem("w5bTrelloPending"); if (m && (same || (lsAt && Math.abs(Date.now() - lsAt) < 15 * 60000))) { sessionStorage.removeItem("w5bTrelloPending"); try { localStorage.removeItem("w5bTrelloPendingAt"); localStorage.setItem("w5bTrelloHandoff", JSON.stringify({ at: Date.now() })); /* rtc (SUP-05): a signal only; the token itself goes to the encrypted vault (trSet below) and over BroadcastChannel */ } catch (e) {} try { const bc = new BroadcastChannel("trellis-trello"); bc.postMessage({ type: "token", token: m[1] }); bc.close(); } catch (e) {} window.__w7dTrelloReturned = !same; trSet({ token: m[1] }); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} } })();
  /** Call Trello's REST API with the key and token. → Promise of the JSON */
  const trApi = async (path, q) => { const c = trCfg(); const sep = path.includes("?") ? "&" : "?"; const r = await Sources.http(net(), `https://api.trello.com/1${path}${sep}${q ? q + "&" : ""}key=${encodeURIComponent(c.key || "")}&token=${encodeURIComponent(c.token || "")}`, { headers: { Accept: "application/json" } }); return r.json; };
  ACT["form:w5b-tr-key"] = f => { trSet({ key: f.key.value.trim(), token: f.token.value.trim() || trCfg().token || "" }); W.imports.trBoards = null; say("imp", IT("trSaved", "Saved. Press Load boards."), "ok"); };
  ACT["w5b-tr-signin"] = () => { const c = trCfg(); if (!c.key) { say("imp", IT("trNeedKey", "Enter your Trello API key first (trello.com/power-ups/admin → your Power-Up → API key)."), "err"); return; } try { sessionStorage.setItem("w5bTrelloPending", "1"); localStorage.setItem("w5bTrelloPendingAt", String(Date.now())); } catch (e) {} const url = trAuthUrl(c.key); W.imports.lastAuth = url; if (W.test.noRedirect) return; if (/^https?:/.test(location.protocol) && !apps()) location.assign(url); else window.open(url, "_blank", "noopener"); };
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
      const f = net(); const base = (a.graphBase || "https://graph.microsoft.com/v1.0").replace(/\/+$/, "");
      const auth = Sources.makeAuth(a, { fetch: f, provider: "microsoft", onUpdate: c => META().set("gxMs", Object.assign(msAcct(), c)) });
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
  SETTINGS_SECTIONS.push({ id: "w5b-imp", title: () => IT("impTitle", "Import by signing in: Trello and Microsoft To Do"), html: () => {
    const c = trCfg(); const can = directNet(); const ms = msAcct(); const boards = W.imports.trBoards;
    return `<p class="muted w5b-small">${esc(IT("impHelp", "Instead of an export file, sign in and pick what to import. You see the same preview as for files, and can undo the import. Tokens stay on this device."))}${can ? "" : " " + esc(IT("impPageNote", "On this page other sites can't be reached: use the Trellis apps or the installed web app."))}</p>
      <div class="w5b-imp card"><b>Trello</b><form class="fl-grid" data-form="w5b-tr-key" autocomplete="off"><label>${esc(IT("trKey", "API key"))}<input class="ctl" name="key" value="${esc(c.key || "")}" spellcheck="false"></label><label>${esc(IT("trToken", "Token (filled in by signing in, or paste it)"))}<input class="ctl" type="password" name="token" placeholder="${c.token ? esc(IT("trTokenSaved", "Saved — paste to replace")) : ""}"></label><div class="fl-inline"><button class="btn sm">${esc(IT("save", "Save"))}</button></div></form>
        <div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-tr-signin" ${can ? "" : "disabled"}>${esc(IT("trSignin", "Sign in with Trello"))}</button><button type="button" class="btn sm" data-act="w5b-tr-boards" ${can && c.key && c.token ? "" : "disabled"}>${esc(IT("trBoards", "Load boards"))}</button>${c.token ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div>
        ${boards && boards.length ? `<div class="fl-inline"><select class="ctl" name="w5b-tr-board" aria-label="${esc(IT("trBoard", "Board"))}">${boards.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select><button type="button" class="btn primary sm" data-act="w5b-tr-import">${esc(IT("trImport", "Preview import"))}</button></div>` : ""}</div>
      <div class="w5b-imp card"><b>Microsoft To Do</b><p class="muted w5b-small">${esc(IT("msHelp", "Uses the Microsoft account from Settings → Integrations (the same sign-in as the Microsoft To Do task source)."))}</p><div class="fl-inline"><button type="button" class="btn sm" data-act="w5b-ms-signin" ${can ? "" : "disabled"}>${esc(IT("msSignin", "Sign in with Microsoft"))}</button><button type="button" class="btn sm primary" data-act="w5b-ms-import" ${can && (ms.accessToken || ms.refreshToken) ? "" : "disabled"}>${esc(IT("msImport", "Preview import of my lists"))}</button>${ms.accessToken || ms.refreshToken ? `<span class="chip on">${esc(IT("connected", "Connected"))}</span>` : ""}</div></div>${msgHTML("imp")}`;
  } });

  /* The w5b files' shared render hook: last at their slot, as before. */
  const tick = () => { try { wsWatch(); } catch (e) { console.error(e); } try { if (W._h.plgWatch) W._h.plgWatch(); } catch (e) {} try { bgAdopt(); } catch (e) {} /* plgWatch: js/integrations/plugins-api.js, Lazy group "plugins" */ if (W.sandbox) banner(); fixTitle(); };
  Hooks.on("render:end", tick);
  DRAWER_AFTER.push(() => { decorateComments(); if (ui().imgPick) renderPicker(); });
  if (S.ready) tick();

  addStyle(`
    .w5b-imp{padding:10px;margin:8px 0}
  `);
})();
