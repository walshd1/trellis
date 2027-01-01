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
 *  - after an erase the page reloads with "#trellis-removed=…" in its address, and the notice shows from what removed()
 *    kept in this tab's history entry (history.state, read here before the router moves on; never from the address).
 * Server identity (docs/SECURITY-MODEL.md 5h): the Lazy group "trust" (lib/transport-sig.js, js/sync/server-trust.js, js/sync/server-trust-ui.js) that
 * js/sync/trellis-sync-http.js sends every request to a known server through, and Settings → Sync → Server identity
 * (fingerprint, how it was trusted, whether this device's credential is bound to its key). fpLine(url) is the fingerprint
 * line other sync settings show (read straight from the pins, no load).
 * Registers: SETTINGS_SECTIONS dv-devices, tt-identity (Sync); Lazy groups "devices", "trust" and "acct" (js/sync/account.js, hosted accounts); Lazy.act dv-*; Hooks sync:after, devices:event.
 * API: TrellisDevices = {active(), due(), ensure(), removal(e), cfg(), load(), meta(), T(key, fallback, vars), fpLine(url), test}. Tests: test/device-pairing.test.js,
 * test/device-pairing.smoke.js. */
"use strict";
const TrellisDevices = (() => {
  const M = () => TrellisStorage.meta;
  const cfg = () => M().get("w5dServer", {}) || {};
  const provider = () => (M().get("sync", {}) || {}).provider || "";
  const T = LXP("dev.");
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
      const r = await fetch(String(c.url).replace(/(?<!\/)\/+$/, "") + "/v1/devices/activity?since=" + encodeURIComponent(since), { headers: { Authorization: "Bearer " + c.token }, cache: "no-store" });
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

  Lazy.group("devices", { files: ["lib/device-auth.js", "js/sync/access-ui.js", "js/sync/devices-ui.js"], area: "sync", kb: 55 });
  Lazy.group("trust", { files: ["lib/transport-sig.js", "js/sync/server-trust.js", "js/sync/server-trust-ui.js"], area: "sync", kb: 30 });
  /** The pinned fingerprint line for a server address ("" when none is set): from the pins, without loading anything. */
  function fpLine(url) {
    const b = String(url || "").trim().replace(/(?<!\/)\/+$/, ""); if (!b) return "";
    let p = null; try { p = (SafeJSON.or(localStorage.getItem("trellis-server-pins") || "{}", {}, { maxDepth: 4 }) || {})[b] || null; } catch (e) { p = null; }
    return p && p.fp ? `<p class="muted dv-small" data-tt-pinned="${esc(p.fp)}">${esc(LX("trust.fpLine", "Server fingerprint: {fp}", { fp: p.fp }))}</p>` : "";
  }
  /** Settings → Sync → Server identity (js/sync/server-trust-ui.js once loaded). */
  function trustHTML() {
    if (!cfg().url) return `<p class="muted dv-small">${esc(LX("trust.none", "Connect a Trellis Sync server to see its identity here."))}</p>`;
    const tui = /** @type {any} */ (globalThis).TrellisTrustUI; if (tui) return tui.settingsHTML();
    Lazy.load("trust").then(() => { if (window.refreshSettings) refreshSettings(); }, () => {});
    return fpLine(cfg().url) || `<p class="muted">${esc(T("loading", "Loading…"))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "tt-identity", title: () => LX("trust.secTitle", "Server identity"), html: trustHTML });
  try { SETTINGS_CATEGORY_OF["tt-identity"] = "sync"; } catch (e) { /* older settings layout */ }
  // hosted accounts (package p-accounts): an account e-mail's link (#trellis-verify= / -reset= / -invite=, and the billing return #trellis-billing=) is kept here, before
  // the router reads the address, and loads the group at once
  { const h = /^#trellis-[vrib]/.test(location.hash) && location.hash; Lazy.group("acct", { files: ["js/sync/account.js"], eager: h ? "boot" : "idle", h, area: "sync", kb: 28 }); }
  Lazy.act("devices", "dv-pair-start", "form:dv-pair-start", "dv-add", "form:dv-claim", "dv-approve", "form:dv-approve", "dv-deny", "dv-words", "form:dv-words", "dv-lockset", "dv-rename", "form:dv-rename", "dv-remove", "dv-remove-go", "dv-wipe", "dv-notice-x", "dv-again", "dv-refresh", "dv-pk", "acs-act", "acs-show", "acs-out", "acs-cut", "form:acs-cut");
  /** Settings → Sync → Devices: the group's list once it is loaded (loaded on first view). */
  function sectionHTML() {
    if (provider() !== "selfhosted-web") return `<p class="muted dv-small">${esc(T("onlyServer", "Devices appear here when this device syncs with a Trellis Sync server."))}</p>`;
    if (globalThis.DevicesUI) return DevicesUI.settingsHTML();
    load().then(() => { if (window.refreshSettings) refreshSettings(); }, () => {});
    return `<p class="muted">${esc(T("loading", "Loading…"))}</p>`;
  }
  SETTINGS_SECTIONS.push({ id: "dv-devices", title: () => T("title", "Devices"), html: sectionHTML });
  try { SETTINGS_CATEGORY_OF["dv-devices"] = "sync"; } catch (e) { /* older settings layout */ }
  // after an erase (the page reloaded empty): the notice, from this tab's history entry (DevicesUI.afterWipe checks it)
  if (/^#trellis-removed=/.test(location.hash || "")) { const h = history.state; const go = () => { if (S.ready) load().then(U => U.afterWipe(h)); else setTimeout(go, 200); }; setTimeout(go, 0); }
  return { active, due, ensure, removal, cfg, load, meta: M, T, fpLine, test };
})();
globalThis.TrellisDevices = TrellisDevices;
