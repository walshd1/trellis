/* Devices: per-device sync credentials, remote removal and pairing, the start-up part (prefix dv, strings dev.*;
 * package j-devices; docs/SECURITY-MODEL.md "5d. Devices"; server/src/devices.js; CONTRACT.md "Devices").
 * Loads at start-up (index.html, after js/sync/server-on-web.js). Kept small: it decides when the "devices" Lazy group
 * (lib/device-auth.js, js/sync/devices-ui.js) must load and hands over to it:
 *  - before a sync with the web page's Trellis Sync server (provider selfhosted-web) it migrates a device that still holds
 *    the library token or the phrase sign-in token to a credential of its own (once, automatically; again after a failure
 *    only six hours later), and re-registers the credential after a key rotation (js/sync/sync.js Layers "sync:prepare" and "syncEnc.rotate");
 *  - after a sync it reads the device-activity log (devices added, re-added, removed, renamed, key changed) and after a
 *    failed one it looks for the server's removal answer; the live event stream's "devices" events (js/sync/live-push.js
 *    Hooks "devices:event") show at once;
 *  - removal is taken ONLY from a 401 whose body says code "device_removed" for this device's own id (removal()): offline,
 *    5xx, a wrong address, an expired or unknown token, or a removal naming another id never stop or erase anything;
 *  - after an erase the page reloads with "#trellis-removed=…" in its address, and the notice shows from that.
 * Registers: SETTINGS_SECTIONS dv-devices (Sync); Lazy groups "devices" and "acct" (js/sync/account.js, hosted accounts); Lazy.act dv-*; Hooks sync:after, devices:event.
 * API: TrellisDevices = {active(), due(), ensure(), removal(e), cfg(), load(), meta(), T(key, fallback, vars), test}. Tests: test/j-devices.test.js,
 * test/j-devices.smoke.js. */
"use strict";
const TrellisDevices = (() => {
  const M = () => TrellisStorage.meta;
  const cfg = () => M().get("w5dServer", {}) || {};
  const provider = () => (M().get("sync", {}) || {}).provider || "";
  const T = (k, fb, v) => LX("dev." + k, fb, v);
  const test = { removals: 0 };
  /** Whether this device signs in with a credential of its own (device id + credential). */
  const active = () => { const c = cfg(); return !!(c.url && c.token && c.deviceId); };
  /** Whether a migration (no device id yet) or a re-registration after a key rotation is due before the next sync. */
  function due() {
    const c = cfg(); if (provider() !== "selfhosted-web" || !c.url || !c.token) return false;
    if (c.deviceId) return !!c.rekey;
    return !(c.devTryAt && Date.now() - c.devTryAt < 6 * 3600 * 1000);
  }
  /** Load the devices group → DevicesUI. */
  const load = () => Lazy.load("devices").then(() => globalThis.DevicesUI);
  /** Migrate or re-register when due; never fails the sync it runs before (the old credential keeps working meanwhile). */
  async function ensure() { if (!due()) return; try { await (await load()).ensure(); } catch (e) { console.warn("devices:", e && e.message); } }
  /** The server's removal answer for THIS device, or null: only a 401 with code "device_removed" naming this device's own
   * id counts → {wipe, reason}. Everything else (offline, 5xx, a wrong address, an expired token, another id) is null. */
  function removal(e) {
    const c = cfg(); const b = e && e.body;
    if (!e || e.status !== 401 || !b || typeof b !== "object" || b.code !== "device_removed" || !c.deviceId || b.device !== c.deviceId) return null;
    return { wipe: b.wipe === true, reason: String(b.reason || "removed").slice(0, 20) };
  }
  // the web page's server provider: migrate / re-register before it runs (js/sync/sync.js Layers "sync:prepare")
  Layers.add("sync:prepare", async (args, inner) => { if (args[1] === "selfhosted-web") await ensure(); return inner(args); });
  /** After a sync: a removal answer hands over to the group (notice, erase); success reads the activity log. */
  Hooks.on("sync:after", c => {
    if (!c || !c.result) return;
    Promise.resolve(c.result).then(() => { if (active()) activity(); }, e => { const r = removal(e); if (r) { test.removals++; load().then(U => U.removed(r)); } });
  });
  Hooks.on("devices:event", ev => { if (active() && ev && typeof ev === "object") load().then(U => U.notices([ev], true)); });
  /** Read the device-activity entries newer than the last one seen (GET /v1/devices/activity) and show them. */
  async function activity() {
    const c = cfg(); const since = c.actSince || new Date(Date.now() - 864e5).toISOString();
    try {
      const r = await fetch(String(c.url).replace(/\/+$/, "") + "/v1/devices/activity?since=" + encodeURIComponent(since), { headers: { Authorization: "Bearer " + c.token }, cache: "no-store" });
      if (!r.ok) return; const j = SafeJSON.or(await r.text(), {}, { maxBytes: 262144, maxDepth: 8 }) || {};
      const list = Array.isArray(j.activity) ? j.activity : []; if (!list.length) return;
      M().set("w5dServer", Object.assign({}, cfg(), { actSince: list[list.length - 1].at }));
      (await load()).notices(list, false);
    } catch (e) { /* offline: next time */ }
  }
  // a key rotation changes the derived credential: re-register it (and remove the other devices) before the next sync
  // (js/sync/sync.js Layers "syncEnc.rotate")
  Layers.add("syncEnc.rotate", async (args, inner) => { const salt = await inner(args); if (active()) { M().set("w5dServer", Object.assign({}, cfg(), { rekey: String(salt || 1), rekeyKeep: null })); await ensure(); } return salt; });
  // the write key changed WITHOUT a passphrase change on this device (package l-crypto: it followed a newer key generation,
  // or moved to an Argon2id key): re-register this device's credential at the next sync but keep the other devices signed
  // in (rekeyKeep; js/sync/sync.js Hooks "syncEnc:switched"). A pending full rekey (rotation) is never downgraded.
  Hooks.on("syncEnc:switched", sw => { const c = cfg(); if (active() && !(c.rekey && !c.rekeyKeep)) M().set("w5dServer", Object.assign({}, c, { rekey: String((sw && sw.salt) || 1), rekeyKeep: true })); });

  Lazy.group("devices", { files: ["lib/device-auth.js", "js/sync/devices-ui.js"], area: "sync", kb: 38 });
  // hosted accounts (package p-accounts): an account e-mail's link (#trellis-verify= / -reset= / -invite=, and the billing return #trellis-billing=) is kept here, before
  // the router reads the address, and loads the group at once
  { const h = /^#trellis-[vrib]/.test(location.hash) && location.hash; Lazy.group("acct", { files: ["js/sync/account.js"], eager: h ? "boot" : "idle", h, area: "sync", kb: 28 }); }
  Lazy.act("devices", "dv-pair-start", "form:dv-pair-start", "dv-add", "form:dv-claim", "dv-approve", "form:dv-approve", "dv-deny", "dv-words", "form:dv-words", "dv-lockset", "dv-rename", "form:dv-rename", "dv-remove", "dv-remove-go", "dv-wipe", "dv-notice-x", "dv-again", "dv-refresh", "dv-pk");
  /** Settings → Sync → Devices: the group's list once it is loaded (loaded on first view). */
  function sectionHTML() {
    if (provider() !== "selfhosted-web") return `<p class="muted dv-small">${esc(T("onlyServer", "Devices appear here when this device syncs with a Trellis Sync server."))}</p>`;
    if (globalThis.DevicesUI) return DevicesUI.settingsHTML();
    load().then(() => { if (window.refreshSettings) refreshSettings(); }, () => {});
    return `<p class="muted">${esc(T("loading", "Loading…"))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "dv-devices", title: () => T("title", "Devices"), html: sectionHTML });
  try { SETTINGS_CATEGORY_OF["dv-devices"] = "sync"; } catch (e) { /* older settings layout */ }
  // after an erase (the page reloaded empty): the notice, from the address
  if (/^#trellis-removed=/.test(location.hash || "")) { const h = location.hash; const go = () => { if (S.ready) load().then(U => U.afterWipe(h)); else setTimeout(go, 200); }; setTimeout(go, 0); }
  return { active, due, ensure, removal, cfg, load, meta: M, T, test };
})();
globalThis.TrellisDevices = TrellisDevices;
