/* Web Push: record the servers this device's subscription is on (pushAdd) and re-send it with its current reminder preferences and app-lock privacy to every
 * sync server it is on (lazy: LinkTitles.call("pushSync", W10IUI) from js/platform/web-push-settings.js; merged into W13CM; prefix w10i).
 * Each server keeps its own copy of the preferences (w10iPush.servers: [{base, ws, prefs}], ws = the workspace prefix the
 * server belongs to), so a lock set in one workspace reaches the server of another one too. A server other than the
 * current one is reached with that workspace's address and token (device meta "<ws>w5dServer", its token in the vault).
 * When the preferences change while a request is out (the lock set or removed meanwhile) the loop sends them again.
 * Loaded lazily through LinkTitles.call (js/tasks/link-titles.js maps pushSync / pushAdd to this file); no ACT or hooks.
 * Tests: test/applock.smoke.js (the lock reaching every server). */
"use strict";
(() => {
  const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
  /** {base, token} of the server a workspace prefix uses, or null. */
  function serverOf(ws) {
    try {
      const raw = SafeJSON.or(localStorage.getItem("trellis-device-v1"), {})[ws + "w5dServer"] || {};
      const base = String(raw.url || "").trim().replace(/(?<!\/)\/+$/, ""), token = TrellisVault.peek("meta:" + ws + "w5dServer#token");
      return base && token ? { base, token } : null;
    } catch (e) { return null; }
  }
  /** → how many servers got the new preferences. */
  async function pushSync(U) {
    const H = U._h; const M = H.META();
    const reg = await H.env().registration(); const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null; if (!sub) return 0;
    const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
    const cur = await H.server();
    let mine = M.get("w10iPush", null); if (!mine) return 0;
    // a subscription from before servers were recorded: the one server it was turned on with, taken to be the current one
    const list = (mine.servers || (cur ? [{ base: cur.base, ws: TrellisStorage.meta.wsPrefix(), prefs: mine.prefs }] : [])).map(x => Object.assign({}, x));
    let n = 0;
    for (let round = 0; round < 3; round++) {
      const prefs = U.pushPrefs();
      for (const e of list) {
        if (same(prefs, e.prefs)) continue;
        const s = cur && cur.base === e.base ? cur : serverOf(e.ws);
        if (!s || s.base !== e.base) continue; // that workspace now uses another server: left for when it is open
        try { await H.api("POST", "/v1/push/subscriptions", { subscription: json, labels: U.labels(), prefs }, s); e.prefs = prefs; n++; } catch (err) { /* the next change or start */ }
      }
      mine = Object.assign({}, M.get("w10iPush", null) || mine, { servers: list, prefs: list.length ? list[0].prefs : prefs }); M.set("w10iPush", mine);
      if (same(U.pushPrefs(), prefs)) break;
      await U.lockFlag(); // changed while sending: the flag, then again
    }
    return n;
  }
  /** Turned on here (js/platform/web-push-settings.js pushSubscribe): this server joins the list. */
  async function pushAdd(U, json, id) {
    const H = U._h, M = H.META(), base = (await H.server()).base, prefs = U.pushPrefs(), old = M.get("w10iPush", null) || {};
    M.set("w10iPush", { endpoint: json.endpoint, id, at: Date.now(), prefs, servers: (old.servers || []).filter(x => x.base !== base).concat({ base, ws: TrellisStorage.meta.wsPrefix(), prefs }) });
  }
  const api = { pushSync, pushAdd, serverOf };
  if (globalThis.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api);
  try { module.exports = api; } catch (e) { /* browser */ }
})();
