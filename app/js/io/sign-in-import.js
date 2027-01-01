/* Trello and Microsoft To Do import by signing in (pure: W5B, Node), the Trello sign-in's return to the page, then the w5b
 * files' shared render hook (prefix w5b). Loads at start-up (index.html). Registers: the Lazy group "w5b-imp"
 * (js/io/sign-in-import-settings.js: the Settings section and its buttons, through Lazy.act stubs), DRAWER_AFTER, Hooks:
 * render:end. Tests: test/redteam-client.smoke.js, test/wave5-big.smoke.js. */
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
  const { IT, META, banner, bgAdopt, decorateComments, fixTitle, renderPicker, ui, wsWatch } = W._h;
  /* 9. Trello and Microsoft To Do import by signing in (VK-S05). Apps and the installed web app reach the services
     directly; the claude.ai page can't (it keeps the export-file importers). */
  const TR_KEY = "w5bTrello";
  const trCfg = () => META().get(TR_KEY, {}) || {};
  const trSet = p => META().set(TR_KEY, Object.assign(trCfg(), p));
  // Settings → Data → Import by signing in (the section and its buttons): js/io/sign-in-import-settings.js, loaded when
  // the section is first drawn or one of its actions runs
  Lazy.group("w5b-imp", { files: ["js/io/sign-in-import-settings.js"], area: "io", kb: 8, ctx: { trCfg, trSet } });
  Lazy.act("w5b-imp", "form:w5b-tr-key", "w5b-tr-signin", "w5b-tr-boards", "w5b-tr-import", "w5b-ms-signin", "w5b-ms-import");
  Lazy.settings("w5b-imp", { id: "w5b-imp", title: () => IT("impTitle", "Import by signing in: Trello and Microsoft To Do") });
  (function trReturn() { const m = /(?:^#|&)token=([A-Za-z0-9]{32,256})(?=&|$)/.exec(location.hash || ""); /* w6d: current Trello tokens start with "ATTA" (not hex only) */ /* w7d (VK-S05): the installed web app opens Trello in a new tab (noopener: no sessionStorage copy), so the pending marker also lives in localStorage (15 min) and the token is handed back to the original tab (js/io/trello-handoff.js) */ let lsAt = 0; try { lsAt = +localStorage.getItem("w5bTrelloPendingAt") || 0; } catch (e) {} const same = !!sessionStorage.getItem("w5bTrelloPending"); if (m && (same || (lsAt && Math.abs(Date.now() - lsAt) < 15 * 60000))) { sessionStorage.removeItem("w5bTrelloPending"); try { localStorage.removeItem("w5bTrelloPendingAt"); localStorage.setItem("w5bTrelloHandoff", JSON.stringify({ at: Date.now() })); /* rtc (SUP-05): a signal only; the token itself goes to the encrypted vault (trSet below) and over BroadcastChannel */ } catch (e) { /* storage blocked: the channel below carries it */ } try { const bc = new BroadcastChannel("trellis-trello"); bc.postMessage({ type: "token", token: m[1] }); bc.close(); } catch (e) { /* no BroadcastChannel: the storage event carries it */ } window.__w7dTrelloReturned = !same; trSet({ token: m[1] }); try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* the address bar stays as it is */ } } })();

  /* The w5b files' shared render hook: last at their slot, as before. */
  const tick = () => { try { wsWatch(); } catch (e) { console.error(e); } try { if (W._h.plgWatch) W._h.plgWatch(); } catch (e) {} try { bgAdopt(); } catch (e) {} /* plgWatch: js/integrations/plugins-api.js, Lazy group "plugins" */ if (W.sandbox) banner(); fixTitle(); };
  Hooks.on("render:end", tick);
  DRAWER_AFTER.push(() => { decorateComments(); if (ui().imgPick) renderPicker(); });
  if (S.ready) tick();
})();
