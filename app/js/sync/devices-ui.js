/* Devices: the "devices" Lazy group's main file (prefix dv, strings dev.*; package j-devices; loaded by js/sync/devices.js
 * after lib/device-auth.js). docs/SECURITY-MODEL.md "5d. Devices"; server routes in server/README.md "Devices".
 *  - Migration (ensure): a device that holds the library token or the phrase sign-in token registers itself
 *    (POST /v1/devices with that token: a new secret device id, its public id, and a credential: derived from the sync key
 *    with encryption on, else random; both kept in the vault before the request, so a lost answer is retried with the same
 *    values), then keeps only its id and credential: the old token is overwritten in device meta / the vault. A one-time
 *    notice says so. With encryption on but locked it waits until it is unlocked.
 *  - Key rotation: the new key gives a new credential; PUT /v1/devices/:id/credential with the old one, removing every
 *    other device (they lack the new key and are added again).
 *  - Settings → Sync → Devices: the list (this device marked), Rename, Remove (confirm; it says the device will erase its
 *    Trellis data the next time it connects while "Erase removed devices" is on, which it is by default), Sign out for
 *    this device, the erase switch, "Add a device", the recent activity.
 *  - Pairing, new device: Settings → Sync "Add this device with another device" (or "Ask to be added again" after a
 *    removal): a code to type on a device already set up, then the 6-digit comparison code; once approved the library key
 *    arrives sealed to this device's pairing key and the device registers its own credential.
 *  - Pairing, approving device: type the code, compare the 6-digit codes, then approve with the app lock's PIN or passkey,
 *    asked at that moment every time (an earlier unlock counts for nothing; the same attempt limits and back-off). Without a
 *    PIN or passkey: set one up first, or type the recovery words. The key is sealed and sent only after that check.
 *  - Removal of this device: only on the server's device_removed answer for its own id (js/sync/devices.js removal()):
 *    with wipe it erases everything Trellis keeps on this device (AppLock.wipe: stores, vault, keychain via
 *    TrellisVault.wipeNative, caches) and reloads to a notice; without, it forgets its credential, stops syncing and says so.
 *    Both notices offer "Ask to be added again" (a fresh pairing with a new id; "previously removed: <name>" is a hint only).
 *  - Notices of device activity (live events, the activity log, push): added / re-added ("Not you? Remove it"), removed,
 *    renamed, key changed, pairing paused after wrong codes; what opens the library from outside (js/sync/access-ui.js).
 *  - Pairing limits (server/src/devices.js pairLimits): status reads every 2 s per side, longer when a 429 says so; a
 *    refusal says how long to wait ("Try again in N minutes", from Retry-After).
 * Markup is built with the html tag (js/core/html-tag.js), which escapes every value; html-tag.smoke.js HT-19 checks it
 * gives the same markup as the hand-escaped version before it.
 * API: DevicesUI = {ensure(), removed(r), afterWipe(state), notices(list, live), request(path, options), settingsHTML(), test}. */
"use strict";
const DevicesUI = (() => {
  const DA = TrellisDeviceAuth;
  const { meta: M, cfg, T } = TrellisDevices;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const save = patch => M().set("w5dServer", Object.assign({}, cfg(), patch));
  const test = { migrated: 0, approved: 0, sent: [], factor: null };
  const base = () => String(cfg().url || "").trim().replace(/(?<!\/)\/+$/, "");
  const redraw = () => { try { if (window.refreshSettings) refreshSettings(); } catch (e) { /* no settings page */ } };
  /** One request to the sync server at url (default: this device's) with token (default: its credential) → {status, json,
   * wait}; status 0 when it could not be reached; wait: the seconds a 429 / 503 asks to wait (Retry-After), else 0. */
  async function api(path, o = {}) {
    const url = (o.url || base()).replace(/(?<!\/)\/+$/, ""); const tok = o.token === undefined ? cfg().token : o.token;
    const h = Object.assign({}, tok ? { Authorization: "Bearer " + tok } : {}, o.body ? { "Content-Type": "application/json" } : {}, o.headers || {});
    try {
      const r = await fetch(url + path, { method: o.method || "GET", headers: h, body: o.body ? JSON.stringify(o.body) : undefined, cache: "no-store" });
      return { status: r.status, json: SafeJSON.or(await r.text(), null, { maxBytes: 1048576, maxDepth: 16 }), wait: Math.min(86400, Math.max(0, parseInt(r.headers.get("Retry-After") || "0", 10) || 0)) };
    } catch (e) { return { status: 0, json: null }; }
  }
  /** The message for a refused pairing step: how long to wait when the server said (429 / 503 with Retry-After). */
  function tooMany(r) {
    const s = r.wait || 0;
    if (s >= 90) return T("tooManyMin", "Too many attempts. Try again in {n} minutes.", { n: Math.ceil(s / 60) });
    if (s > 0) return T("tooManySec", "Too many attempts. Try again in {n} seconds.", { n: s });
    return T("tooMany", "Too many tries. Wait a minute and try again.");
  }
  /** The delay before the next status read: the poll interval, or longer when the server asked to wait. */
  const nextPoll = (r, ms) => Math.max(ms, r && (r.status === 429 || r.status === 503) ? (r.wait || 2) * 1000 : 0);
  /** This device's name (Settings → Sync "This device's name", else a default from the browser). */
  const devName = () => String(M().get("deviceName", "") || defaultDeviceName() || "Device").slice(0, 80);
  /** A short platform label from the browser ("Android", "Windows" …). */
  function platform() {
    const ua = navigator.userAgent || ""; const p = (navigator.userAgentData && navigator.userAgentData.platform) || "";
    const os = p || (/Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "");
    const app = window.TRELLIS_PLATFORM && window.TRELLIS_PLATFORM !== "pwa" ? "app" : /Firefox\//.test(ua) ? "Firefox" : /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "web";
    return (os ? os + " · " : "") + app;
  }
  /** A credential for secret device id guid: derived from the current sync key with encryption on (null while locked),
   * random without encryption. */
  async function credFor(guid) {
    const st = SyncEnc.state();
    if (!st.on) return DA.randomCredential();
    if (!st.unlocked) return null;
    return DA.credential(guid, SyncEnc.ring.getKey(SyncEnc.ring.salt));
  }

  /* ---------- migration and re-registration (before a sync; js/sync/devices.js ensure) ---------- */
  /** Migrate or re-register, whichever is due. */
  async function ensure() { const c = cfg(); if (c.deviceId && c.rekey) return rekey(); if (!c.deviceId && c.token) return migrate(); }
  /** Register this device with the token it holds (the library token or the phrase sign-in token) and keep only its own
   * credential afterwards. Idempotent: the id and credential are saved before the request and reused on a retry. */
  async function migrate() {
    const c0 = cfg(); const old = c0.token;
    const guid = c0.devGuid || DA.newGuid(); const cred = c0.devCred || await credFor(guid);
    if (!cred) return; // encryption locked: later
    save({ devGuid: guid, devCred: cred });
    const id = await DA.publicId(guid);
    const url = base(); const pk = globalThis.TrellisTrust && TrellisTrust.pin(url) ? await TrellisTrust.proofKey(url).catch(() => null) : null; // bound to this device's key at once (5h)
    const r = await api("/v1/devices", { method: "POST", token: old, body: Object.assign({ id, credential: cred, name: devName(), platform: platform() }, pk ? { proofKey: pk.spki } : {}) });
    if (pk && (r.status === 200 || r.status === 201) && r.json && r.json.device && r.json.device.bound) await TrellisTrust.markBound(url, cred).catch(() => {});
    if (r.status === 200 || r.status === 201) {
      save({ token: cred, deviceId: id, devCred: null, devTryAt: null, removed: null, actSince: new Date().toISOString() }); // the library token is gone from this device
      test.migrated++;
      if (!M().get("devNotice", false)) { M().set("devNotice", true); toast(T("migrated", "This device now signs in with its own key, so you can remove it from another device if you lose it (Settings → Sync → Devices).")); }
      return;
    }
    if (r.status === 409 && r.json && r.json.code === "removed") save({ devGuid: null, devCred: null, devTryAt: Date.now() }); // never reuse a removed id
    else if (r.status) save({ devTryAt: Date.now() }); // an older server (404), or a token that may not register (403): try again later
  }
  /** After a key rotation: the credential the new key derives replaces the old one, and the other devices are removed.
   * Survives a lost answer (k-data, test/sync-interrupted.smoke.js KIN-07): the secret id is kept before the request, so a retry
   * derives the same credential, and when the server already took it (the old one then gets a plain 401) the request is
   * repeated with the new credential, which the server accepts again, instead of signing in with the old one forever. */
  async function rekey() {
    const c = cfg(); const guid = c.devGuid || DA.newGuid(); const cred = await credFor(guid);
    if (!cred) return;
    if (guid !== c.devGuid) save({ devGuid: guid });
    // rekeyKeep (js/sync/devices.js, package l-crypto): this device followed a newer key generation or moved to Argon2id;
    // only its own credential changes and the other devices stay signed in. A passphrase change removes them.
    const keep = !!c.rekeyKeep; const body = keep ? { credential: cred } : { credential: cred, others: "remove" };
    const put = token => api("/v1/devices/" + encodeURIComponent(c.deviceId) + "/credential", { method: "PUT", token, body });
    let r = await put(c.token); const again = r.status === 401 && !TrellisDevices.removal({ status: r.status, body: r.json });
    if (again) r = await put(cred);
    if (r.status === 200) { save({ token: cred, devGuid: guid, rekey: null, rekeyKeep: null }); if (!keep && r.json && (r.json.removed || again)) toast(
T("rekeyed", "The encryption key changed: your other devices were signed out. Add them again in Settings → Sync → Devices.")); return; }
    const rm = TrellisDevices.removal({ status: r.status, body: r.json }); if (rm) removed(rm);
  }

  /* ---------- this device was removed ---------- */
  /** Handle the server's removal answer for this device ({wipe, reason}): erase everything and reload to the notice, or
   * forget the credential and show the notice. */
  async function removed(r) {
    const c = cfg(); const prev = devName(); const url = base();
    if (r.wipe) {
      test.wiping = true;
      const A = await appLock();
      // what the notice needs travels in this tab's history entry (history.state survives the reload; a link can't set it),
      // the address only marks that a notice is due
      try { history.replaceState({ dvWiped: { reason: r.reason, prev, url } }, "", location.pathname + location.search + "#trellis-removed=wiped"); } catch (e) { /* no notice after the reload */ }
      return A.wipe({});
    }
    save({ token: null, deviceId: null, devGuid: null, devCred: null, rekey: null, removed: { at: Date.now(), reason: r.reason, prev } });
    if (c.token) notice({ reason: r.reason, wiped: false, prev, url });
    redraw();
  }
  /** The notice after the erase: the page reloaded with "#trellis-removed=…" (js/sync/devices.js), st: history.state as the
   * page started. Only when this tab's history entry carries what removed() put there and this device holds no credential any more: an address typed or
   * opened from a link never shows the notice or changes the sync settings. Nothing is read from the address. */
  function afterWipe(st) {
    const w = (st && st.dvWiped) || null, c = cfg();
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* keep */ }
    if (!w || typeof w !== "object" || c.token || c.deviceId) return false;
    const url = String(w.url || ""), prev = String(w.prev || "").slice(0, 80), reason = String(w.reason || "removed").slice(0, 20);
    save(Object.assign(/^https?:\/\/[^\s]+$/.test(url) ? { url } : {}, { removed: { at: Date.now(), reason, prev, wiped: true } }));
    notice({ reason, wiped: true, prev, url });
    return true;
  }
  /** The "this device was removed" dialog with "Ask to be added again". */
  function notice(o) {
    const why = o.reason === "rotated" ? T("whyRotated", "The encryption key was changed on another device, so this device was signed out.") : o.reason === "signed-out" ? T("whySelf", "This device signed out of the library.") : o.reason === "phrase-off" ? T("whyPhraseOff", "This device was added with the recovery words, and phrase sign-in was turned off on another device, so it was removed.") : T("whyRemoved", "It was removed from your library on another device and no longer syncs.");
    openModal(String(html`<div class="dv-dlg" data-dv-notice="${o.wiped ? "wiped" : "removed"}"><h2>${T("removedTitle", "This device was removed")}</h2><p>${why}</p>${o.wiped ? html`<p>${T("wiped", "Its Trellis data, keys and caches were erased from this device.")}</p>` : html`<p class="muted">${T("kept", "Its data stays on this device until you remove it.")}</p>`}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.close", "Close")}</button><button type="button" class="btn primary" data-act="dv-again">${T("again", "Ask to be added again")}</button></div></div>`));
  }
  ACT["dv-again"] = () => { const rm = cfg().removed || {}; startPair({ prev: rm.prev || devName() }); };

  /* ---------- notices of device activity ---------- */
  /** The sentence for an activity entry, in the page's language, from its fields. */
  function sentence(e) {
    const v = { name: e.name || T("aDevice", "A device"), by: e.byName || T("someone", "another device"), prev: e.prev || "" };
    switch (e.kind) {
      case "removed": return T("evRemoved", "{name} was removed from your library by {by}.", v) + (e.wipe ? " " + T("evWipe", "It will erase its Trellis data the next time it connects.") : "");
      case "signed-out": return T("evSignedOut", "{name} signed out of your library.", v);
      case "added": return T("evAdded", "{name} was added to your library by {by}.", v);
      case "readded": return T("evReadded", "{name} was added to your library again by {by} (previously removed: {prev}).", v);
      case "renamed": return T("evRenamed", "A device was renamed to {name} by {by}.", v);
      case "rekeyed": return T("evRekeyed", "{name} changed the encryption key; the other devices were signed out.", v);
      case "pair-locked": return (e.minutes || 1) === 1 ? T("evPairLocked1", "Several wrong pairing codes were entered. Adding devices is paused for 1 minute.") : T("evPairLocked", "Several wrong pairing codes were entered. Adding devices is paused for {n} minutes.", { n: e.minutes });
      default: return AccessUI.sentence(e) || v.name; // js/sync/access-ui.js
    }
  }
  const D = { list: null, removedList: [], untied: [], settings: { wipe: true }, you: null, act: [], err: "", at: 0, busy: false };
  /** Show activity entries (list), skipping what this device did itself and the quiet migration of other devices; live:
   * they came from the event stream. Every entry is kept for the Recent activity list. */
  function notices(list, live) {
    const me = cfg().deviceId;
    for (const e of list) {
      if (!e || typeof e !== "object" || D.act.some(x => x.id === e.id)) continue;
      D.act.unshift(e); if (D.act.length > 50) D.act.length = 50;
      if (e.by === "device:" + me || (e.device === me && e.kind !== "readded") || (e.kind === "added" && e.how === "token") || e.kind === "renamed") continue;
      if (!["removed", "signed-out", "added", "readded", "rekeyed", "pair-locked", ...AccessUI.kinds].includes(e.kind)) continue;
      showNotice(e);
    }
    test.notices = (test.notices || 0) + list.length; test.live = live;
    D.at = 0; redraw();
  }
  /** One notice in the corner (role=status): its sentence, and for an addition "Not you? Remove it". */
  function showNotice(e) {
    let box = document.getElementById("dvNotices");
    if (!box) { box = document.createElement("div"); box.id = "dvNotices"; box.className = "dv-notices"; document.body.appendChild(box); }
    const el = document.createElement("div"); el.className = "dv-notice"; el.setAttribute("role", "status"); el.dataset.kind = e.kind; el.dataset.dev = String(e.device || "");
    el.innerHTML = String(html`<span>${sentence(e)}</span>${e.kind === "added" || e.kind === "readded" ? html` <button type="button" class="btn sm" data-act="dv-remove" data-v="${e.device || ""}" data-n="${e.name || ""}">${T("notYou", "Not you? Remove it")}</button>` : AccessUI.button(e)}<button type="button" class="btn sm ghost" data-act="dv-notice-x" aria-label="${LX("common.close", "Close")}">×</button>`);
    box.appendChild(el); while (box.children.length > 4) box.firstElementChild.remove(); // the rest are in Recent activity; the box lies under an open dialog
  }
  ACT["dv-notice-x"] = el => { const n = el.closest(".dv-notice"); if (n) n.remove(); };

  /* ---------- Settings → Sync → Devices ---------- */
  /** Load the device list and the activity (at most every 30 s unless forced), then redraw. */
  async function loadList(force) {
    if (D.busy || (!force && Date.now() - D.at < 30000)) return;
    D.busy = true;
    const [l, a] = await Promise.all([api("/v1/devices"), api("/v1/devices/activity")]);
    D.busy = false; D.at = Date.now();
    if (l.status === 200 && l.json) { D.list = l.json.devices || []; D.removedList = l.json.removed || []; D.untied = Array.isArray(l.json.untied) ? l.json.untied : []; D.settings = l.json.settings || { wipe: true }; D.you = l.json.you; D.err = ""; }
    else { const rm = TrellisDevices.removal({ status: l.status, body: l.json }); if (rm) { removed(rm); return; } D.err = l.status ? T("loadErr", "Couldn't load the devices ({status}).", { status: l.status }) : T("offline", "The sync server can't be reached."); }
    if (a.status === 200 && a.json && Array.isArray(a.json.activity)) { const seen = new Set(D.act.map(x => x.id)); a.json.activity.forEach(e => { if (!seen.has(e.id)) D.act.push(e); }); D.act.sort((x, y) => String(y.at).localeCompare(String(x.at))); D.act = D.act.slice(0, 50); }
    redraw();
  }
  /** A date and time for the list ("3 Dec 2026, 14:05"), or "" for none. */
  const day = iso => { const t = Date.parse(iso || ""); return isNaN(t) ? "" : new Date(t).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  /** How each device was added, as the list says it. */
  const HOW = () => ({ token: T("howToken", "set up with the server's token"), paired: T("howPaired", "approved by another device"), recovery: T("howWords", "added with the recovery words") });
  /** The Devices section: the list with Rename / Remove, the erase switch, Add a device, recent activity; or, without a
   * credential of its own, why (removed, still on the library token) and how to add this device. */
  function settingsHTML() {
    const c = cfg();
    if (!c.deviceId) {
      if (c.removed) return String(html`<div class="dv-removed" data-dv-state="removed"><p>${T("removedHere", "This device was removed from the library and no longer syncs.")}</p><button type="button" class="btn sm primary" data-act="dv-again">${T("again", "Ask to be added again")}</button></div>`);
      if (c.token) return String(html`<p class="muted dv-small" data-dv-state="legacy">${T("legacy", "This device still signs in with the server's shared token. At the next sync it registers a key of its own and forgets the shared token.")}</p>`);
      return String(html`<p class="muted dv-small" data-dv-state="none">${T("noneHere", "Add this device to a library that syncs with a Trellis Sync server: approve it on a device that is already set up, or use your recovery phrase.")}</p><button type="button" class="btn sm" data-act="dv-pair-start">${T("pairStart", "Add this device with another device…")}</button>`);
    }
    loadList(false);
    const how = HOW();
    const rows = (D.list || []).map(d => D.renaming === d.id
      ? html`<form class="dv-row" data-form="dv-rename" autocomplete="off"><input type="hidden" name="id" value="${d.id}"><input class="ctl" name="name" maxlength="80" value="${d.name}" aria-label="${T("name", "Device name")}" required><button class="btn sm primary">${T("save", "Save")}</button></form>`
      : html`<div class="dv-row" data-dv-id="${d.id}"><div class="dv-main"><b>${d.name || T("aDevice", "A device")}</b>${d.current ? html` <span class="chip on">${T("thisOne", "This device")}</span>` : ""}<span class="muted dv-small">${[d.platform, how[d.how] || d.how, T("added", "added {when}", { when: day(d.createdAt) }), d.lastSeenAt ? T("seen", "last seen {when}", { when: day(d.lastSeenAt) }) : "", d.lastIp ? T("from", "from {net}", { net: d.lastIp }) : ""].filter(Boolean).join(" · ")}</span></div>
        <button type="button" class="btn sm" data-act="dv-rename" data-v="${d.id}">${T("rename", "Rename")}</button><button type="button" class="btn sm" data-act="dv-remove" data-v="${d.id}" data-n="${d.name}">${d.current ? T("signOut", "Sign out") : T("remove", "Remove")}</button></div>`);
    const acts = D.act.slice(0, 10).map(e => html`<li data-kind="${e.kind}"><span class="muted dv-small">${day(e.at)}</span> ${sentence(e)}</li>`);
    return String(html`<p class="muted dv-small">${T("intro", "Each device signs in with its own key. Remove a lost device here: it stops syncing at once.")}</p>
      <div class="dv-list">${D.list ? rows.length ? rows : html`<p class="muted">${T("none", "No devices.")}</p>` : html`<p class="muted">${T("loading", "Loading…")}</p>`}</div>${D.err ? html`<p class="fl-err dv-small" role="alert">${D.err}</p>` : ""}
      ${untiedHTML()}${AccessUI.section(api, redraw)}
      <label class="switch"><input type="checkbox" data-act-change="dv-wipe" ${D.settings.wipe !== false ? "checked" : ""}><span>${T("wipeSw", "Erase removed devices")}<div class="sub">${T("wipeSub", "A removed device erases its Trellis data, keys and caches the next time it connects. Turn off to let it keep its data and only stop syncing.")}</div></span></label>
      <div class="fl-inline"><button type="button" class="btn sm primary" data-act="dv-add">${T("add", "Add a device…")}</button><button type="button" class="btn sm" data-act="dv-refresh">${T("refresh", "Refresh")}</button></div>
      ${acts.length ? html`<div class="lbl">${T("recent", "Recent activity")}</div><ul class="dv-act">${acts}</ul>` : ""}
      <p class="muted dv-small">${T("setupNote", "The server's own token is now only a setup key. Once your devices are added, make a new one with “trellis setup-key rotate” so an old copy of it stops working.")}</p>${adminHTML()}`);
  }
  /** Tokens tied to no device (server/src/untied-tokens.js): API and capture tokens, secret addresses and space
   * memberships made with the setup key or before devices had keys. Removing a device leaves them working, so each has
   * Revoke; a legacy one past the server's lifetime (TRELLIS_SYNC_LEGACY_TOKEN_DAYS) stops on its date unless kept. */
  function untiedHTML() {
    const u = D.untied || []; if (!u.length) return "";
    const rows = u.map(t => html`<div class="dv-row" data-dv-untied-id="${t.id}"><div class="dv-main"><b>${t.label || t.kind}</b><span class="muted dv-small">${[T("tokKind", "kind: {kind}", { kind: t.kind }), t.createdAt ? T("added", "added {when}", { when: day(t.createdAt) }) : "", t.legacy ? T("tokLegacy", "made before devices had keys") : "", t.endsAt ? T("tokEnds", "stops working {when}", { when: day(t.endsAt) }) : ""].filter(Boolean).join(" · ")}</span></div>
        ${t.endsAt ? html`<button type="button" class="btn sm" data-act="dv-untied-keep" data-v="${t.id}">${T("tokKeep", "Keep")}</button>` : ""}<button type="button" class="btn sm" data-act="dv-untied-x" data-v="${t.id}">${T("tokRevoke", "Revoke")}</button></div>`);
    return html`<div class="lbl">${T("tokTitle", "Not tied to a device")}</div><p class="muted dv-small">${T("tokNote", "These tokens and addresses were made with the setup key or before devices had keys of their own. Removing a device does not revoke them: revoke the ones you no longer use.")}</p>
      <div class="dv-list">${rows}</div><div class="fl-inline"><button type="button" class="btn sm" data-act="dv-untied-all">${T("tokRevokeAll", "Revoke all of them")}</button></div>`;
  }
  /** Revoke or keep tokens not tied to a device (DELETE / POST under /v1/devices/untied), then redraw; a failure shows a toast. */
  const untiedCall = async (path, method) => { const r = await api("/v1/devices/untied" + path, { method }); if (r.status !== 200) toast(T("saveErr", "Not saved ({status}).", { status: r.status || "offline" })); loadList(true); return r; };
  ACT["dv-untied-x"] = el => untiedCall("/" + encodeURIComponent(el.dataset.v), "DELETE");
  ACT["dv-untied-keep"] = el => untiedCall("/" + encodeURIComponent(el.dataset.v) + "/keep", "POST");
  ACT["dv-untied-all"] = () => { if (confirm(T("tokRevokeAllQ", "Revoke every token not tied to a device? Integrations that use them stop working."))) untiedCall("", "DELETE"); };
  /** The link to the server's own administration page (server/src/admin.js, /admin; package l-auth): sign-in with two-step
   * verification for the server's operator, apart from this library's devices. Only for an http(s) server address. */
  function adminHTML() {
    const b = base(); if (!/^https?:\/\//i.test(b)) return "";
    return html`<div class="lbl">${T("adminTitle", "Server administration")}</div><p class="muted dv-small">${T("adminNote", "The person who runs the sync server signs in there with two-step verification to see every device, revoke tokens, rotate the setup key and read the audit log. Once an administrator is set up, the setup key is rotated there.")}</p>
      <div class="fl-inline"><a class="btn sm" data-dv-admin href="${b + "/admin"}" target="_blank" rel="noopener noreferrer">${T("adminOpen", "Open server administration")}</a></div>`;
  }
  ACT["dv-refresh"] = () => loadList(true);
  ACT["dv-wipe"] = async el => { const r = await api("/v1/devices/settings", { method: "PATCH", body: { wipe: !!el.checked } }); if (r.status === 200) { D.settings.wipe = !!el.checked; toast(el.checked ? T("wipeOn", "Removed devices will erase their Trellis data.") : T("wipeOff", "Removed devices will keep their data and only stop syncing.")); } else { el.checked = !el.checked; toast(T("saveErr", "Not saved ({status}).", { status: r.status || "offline" })); } };
  ACT["dv-rename"] = el => { D.renaming = el.dataset.v; redraw(); };
  ACT["form:dv-rename"] = async f => { const r = await api("/v1/devices/" + encodeURIComponent(f.id.value), { method: "PATCH", body: { name: f.name.value } }); D.renaming = null; if (r.status !== 200) toast(T("saveErr", "Not saved ({status}).", { status: r.status || "offline" })); loadList(true); };
  /** Remove: the confirmation (it names the device and, with erase on, says it will erase its data when it next connects). */
  ACT["dv-remove"] = el => {
    const id = el.dataset.v, name = el.dataset.n || T("aDevice", "A device"); const self = id === cfg().deviceId;
    const body = self ? T("signOutConfirm", "This device stops syncing with the library. Its data stays here.") : T("removeConfirm", "{name} stops syncing at once and can't sign in again unless a device approves it or you use your recovery words.", { name }) + " " + (D.settings.wipe !== false ? T("removeWipe", "It will erase its Trellis data (tasks, notes, keys) the next time it connects.") : T("removeKeep", "It keeps the data it already has."));
    openModal(String(html`<div class="dv-dlg" data-dv-confirm="${id}"><h2>${self ? T("signOutTitle", "Sign out this device?") : T("removeTitle", "Remove {name}?", { name })}</h2><p>${body}</p>${!self && (D.untied || []).length ? html`<label class="switch"><input type="checkbox" data-dv-untied-also><span>${T("tokAlso", "Also revoke the {n} tokens not tied to any device", { n: D.untied.length })}<div class="sub">${T("tokAlsoSub", "A lost device may have copies of them. Integrations that use them stop working.")}</div></span></label>` : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button type="button" class="btn danger" data-act="dv-remove-go" data-v="${id}">${self ? T("signOut", "Sign out") : T("remove", "Remove")}</button></div></div>`));
  };
  ACT["dv-remove-go"] = async el => {
    const id = el.dataset.v; const self = id === cfg().deviceId;
    const also = !self && !!document.querySelector("[data-dv-untied-also]:checked");
    const r = await api("/v1/devices/" + encodeURIComponent(id) + (also ? "?untied=1" : ""), { method: "DELETE" });
    closeModal();
    if (r.status !== 200) { toast(T("removeErr", "Not removed ({status}).", { status: r.status || "offline" })); return; }
    if (self) { save({ token: null, deviceId: null, devGuid: null, devCred: null, removed: { at: Date.now(), reason: "signed-out", prev: devName() } }); toast(T("signedOut", "This device signed out and no longer syncs.")); redraw(); return; }
    toast(T("removed", "Removed. It can no longer sync.")); document.querySelectorAll(`.dv-notice[data-dev="${CSS.escape(id)}"]`).forEach(n => n.remove()); loadList(true);
  };

  /* ---------- pairing: the new device ---------- */
  const P = { step: "", err: "" };
  const stopP = () => { clearTimeout(P.timer); P.timer = null; };
  /** The new device's dialog, for its current step. */
  function drawP() {
    let h;
    if (P.step === "form") h = html`<form class="stack" data-form="dv-pair-start" autocomplete="off"><h2>${T("pairTitle", "Add this device")}</h2><p class="muted">${T("pairHelp", "A device that is already set up approves this one. You will compare a code on both screens.")}</p>
      <label>${LX("w5d.srvUrl", "Server address")}<input class="ctl" type="url" name="url" value="${P.url || ""}" placeholder="https://sync.example.com" spellcheck="false" required></label>
      <label>${T("name", "Device name")}<input class="ctl" name="name" maxlength="80" value="${P.name || devName()}" required></label>${P.err ? html`<p class="afa-err" role="alert">${P.err}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${T("pairGo", "Get a code")}</button></div></form>`;
    else if (P.step === "code") h = html`<h2>${T("pairTitle", "Add this device")}</h2><p>${T("codeHelp", "On a device that is already set up, open Settings → Sync → Devices → Add a device and type this code:")}</p><p class="dv-code mono" data-dv-code="${P.code}">${P.code.slice(0, 4) + " " + P.code.slice(4)}</p>${srvFp(P.url)}<p class="muted" role="status">${T("waiting", "Waiting for the other device…")}</p>${btnCancel()}`;
    else if (P.step === "sas") h = html`<h2>${T("pairTitle", "Add this device")}</h2><p>${T("sasNew", "Check that the other device shows this code, then approve there:")}</p><p class="dv-code mono" data-dv-sas="${P.sas}">${P.sas}</p>${srvFp(P.url)}<p class="muted">${T("sasWarn", "If the codes differ, decline on the other device: someone may be interfering.")}</p>${P.confirmed ? html`<p class="muted" role="status">${T("waitApprove", "Waiting for approval…")}</p>${btnCancel()}` : html`<p>${T("sasAsk", "Confirm here too: this device takes the sync key only after you say the codes match.")}</p><div class="row-btns"><button type="button" class="btn" data-act="dv-pair-differ">${T("sasDiffer", "The codes differ")}</button><button type="button" class="btn primary" data-act="dv-pair-same">${T("sasSame", "The codes match")}</button></div>`}`;
    else if (P.step === "working") h = html`<h2>${T("pairTitle", "Add this device")}</h2><p role="status">${T("finishing", "Approved. Setting up this device…")}</p>`;
    else h = html`<h2>${T("pairTitle", "Add this device")}</h2><p class="afa-err" role="alert" data-dv-err="1">${P.err}</p>${btnClose()}`;
    const box = document.querySelector("#modalWrap .dv-dlg.dv-p"); if (box) box.innerHTML = String(h); else openModal(String(html`<div class="dv-dlg dv-p">${h}</div>`));
  }
  /** The server's pinned fingerprint on a pairing screen (both devices show it: they should match; docs/SECURITY-MODEL.md 5h). */
  const srvFp = url => { const f = globalThis.TrellisTrust && TrellisTrust.fp(url); return f ? html`<p class="muted dv-small" data-dv-srvfp="${f}">${LX("trust.pairFp", "Server fingerprint (the same on both devices): {fp}", { fp: f })}</p>` : ""; };
  const btnCancel = () => html`<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button></div>`;
  const btnClose = () => html`<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div>`;
  /** Open the new device's dialog (o.prev: the name this device had before it was removed, sent as a hint). */
  function startPair(o = {}) { stopP(); Object.assign(P, { step: "form", err: "", prev: o.prev || null, url: base() || (/^https?:$/.test(location.protocol) ? location.origin : ""), name: o.prev || devName() }); drawP(); }
  ACT["dv-pair-start"] = () => startPair({});
  ACT["form:dv-pair-start"] = async f => {
    const url = String(f.url.value || "").trim().replace(/(?<!\/)\/+$/, ""); P.url = url; P.name = f.name.value.trim();
    const bad = typeof W5D === "object" && W5D.checkSyncUrl ? W5D.checkSyncUrl(url, !!cfg().allowInsecure) : (/^https?:\/\//.test(url) ? "" : "bad address");
    if (bad) { P.err = bad; drawP(); return; }
    // pin the server on first use before anything is sent (5h): a key-document failure (tampering) stops here
    try { await Lazy.load("trust"); await TrellisTrust.ensurePin(url); } catch (e) { P.err = (e && e.message) || String(e); drawP(); return; }
    P.kp = await DA.keyPair();
    const r = await api("/v1/devices/pair-request", { url, token: null, method: "POST", body: Object.assign({ pub: P.kp.pub, name: P.name, platform: platform() }, P.prev ? { prev: P.prev } : {}) });
    if (r.status !== 201 || !r.json) { P.err = r.status === 0 ? T("offline", "The sync server can't be reached.") : r.status === 429 || r.status === 503 ? tooMany(r) : r.status === 404 ? T("oldServer", "This sync server doesn't support adding devices yet. Update it.") : T("srvErr", "The server answered {status}.", { status: r.status }); drawP(); return; }
    Object.assign(P, { step: "code", id: r.json.id, secret: r.json.secret, code: r.json.code, nonceN: DA.nonce(), committed: false, revealed: false, confirmed: false, box: null });
    drawP(); pollP();
  };
  /** Follow the request: commit once claimed, reveal after the approver's nonce (then show the comparison code), finish
   * once approved; stop on deny, expiry or a closed dialog. */
  async function pollP() {
    stopP();
    if (!document.querySelector("#modalWrap .dv-p")) return; // dialog closed: give up
    const H = { "X-Pair-Secret": P.secret };
    const r = await api("/v1/devices/pair-request/" + P.id, { url: P.url, token: null, headers: H });
    const j = r.json || {};
    if (r.status === 404) { P.step = "err"; P.err = T("expired", "The request expired. Start again."); drawP(); return; }
    if (r.status === 200) {
      if (j.state === "claimed" && !P.committed) { P.pubA = j.pubA; P.committed = true; await api("/v1/devices/pair-request/" + P.id, { url: P.url, token: null, headers: H, method: "POST", body: { step: "commit", commit: await DA.commit(P.kp.pub, P.pubA, P.nonceN) } }); }
      else if (j.state === "nonce" && !P.revealed && j.pubA === P.pubA) { P.revealed = true; P.nonceA = j.nonceA; await api("/v1/devices/pair-request/" + P.id, { url: P.url, token: null, headers: H, method: "POST", body: { step: "reveal", nonce: P.nonceN } }); P.sas = await DA.sas(P.kp.pub, P.pubA, P.nonceN, P.nonceA); P.step = "sas"; drawP(); }
      // The box is opened only after the person confirmed the code HERE as well. The approver's check alone protects the
      // approver; without this one a server could answer "claimed" and "approved" itself, with its own key and a box
      // holding a sync key it knows, and this device would adopt that key and upload its library under it (security
      // review of 2026-12-25; docs/SECURITY-MODEL.md 5d).
      else if (j.state === "approved" && j.box && P.revealed) { P.box = j.box; if (P.confirmed) { await finishP(j.box); return; } }
      else if (j.state === "denied") { P.step = "err"; P.err = T("denied", "The other device declined."); drawP(); return; }
    }
    P.timer = setTimeout(pollP, nextPoll(r, P.pollMs || 2000)); // the server allows one status read every 2 s per request
  }
  ACT["dv-pair-same"] = async () => { if (P.step !== "sas") return; P.confirmed = true; if (P.box) { stopP(); await finishP(P.box); } else drawP(); };
  ACT["dv-pair-differ"] = () => { stopP(); P.box = null; P.step = "err"; P.err = T("sasDiffErr", "Nothing was added: the codes differed. Someone may be interfering with this device's connection. Decline on the other device too."); drawP(); };
  /** Does the server key in the approver's box match this device's pin for url (js/sync/server-trust.js matchPin)? Without
   * the trust module the comparison cannot run, so the answer is no (refused, as js/sync/trellis-sync-http.js trustFor
   * refuses a pinned server then), never a skipped check. */
  const pinOk = (url, key) => !!globalThis.TrellisTrust && TrellisTrust.matchPin(url, key) === true;
  test.pinOk = pinOk;
  /** Approved: open the sealed box (the library key with encryption on), register this device's own credential, save the
   * server address, id and credential, and sync. */
  async function finishP(box) {
    P.step = "working"; drawP();
    try {
      const ctx = { id: P.id, pubN: P.kp.pub, pubA: P.pubA, nonceN: P.nonceN, nonceA: P.nonceA };
      const pay = await DA.open(P.kp.priv, P.pubA, ctx, box);
      // the approving device's pinned server key came in the box (authenticated by the compared code): a different key here
      // means this device reached another server than the one the approver trusts (5h)
      if (!pinOk(P.url, pay && pay.serverKey)) throw new Error(LX("trust.pairMismatch", "This device reached a server with a different identity than the device approving it trusts. Someone may be intercepting this device's connection: nothing was added."));
      if (pay && pay.enc) await SyncEnc.adopt(pay.enc);
      // the devices the approver trusts to change the sync key, and its signed key changes (js/sync/sync-rot.js): this device
      // then follows a key change one of them signs without asking
      if (pay && pay.enc && pay.rot) { try { await pxFresh(); SyncRot.pinsIn(pay.rot); } catch (e) { console.error(e); } }
      const guid = DA.newGuid(); const cred = await credFor(guid); const id = await DA.publicId(guid);
      const pk = globalThis.TrellisTrust ? await TrellisTrust.proofKey(P.url).catch(() => null) : null; // bound to this device's key at once (5h)
      const r = await api("/v1/devices/pair-request/" + P.id, { url: P.url, token: null, headers: { "X-Pair-Secret": P.secret }, method: "POST", body: Object.assign({ step: "complete", id, credential: cred }, pk ? { proofKey: pk.spki } : {}) });
      if (r.status !== 201) throw new Error(T("srvErr", "The server answered {status}.", { status: r.status }));
      if (pk && r.json && r.json.device && r.json.device.bound) await TrellisTrust.markBound(P.url, cred);
      M().set("w5dServer", Object.assign({}, cfg(), { url: P.url, token: cred, deviceId: id, devGuid: guid, devCred: null, removed: null, rekey: null, actSince: new Date().toISOString() }));
      M().patch("sync", { provider: "selfhosted-web" });
      if (P.name) M().set("deviceName", P.name);
      closeModal(); toast(T("pairDone", "This device was added. Syncing…")); test.paired = (test.paired || 0) + 1;
      PX.syncConsent = true; pxRunSync(false);
    } catch (e) { P.step = "err"; P.err = T("pairFail", "This device couldn't be added: {msg}", { msg: (e && e.message) || String(e) }); drawP(); }
  }

  /* ---------- pairing: the approving device ---------- */
  const A = { step: "", err: "" };
  const stopA = () => { clearTimeout(A.timer); A.timer = null; };
  /** The approving device's dialog for its current step. */
  function drawA() {
    let h; const prev = A.prev ? html`<p class="dv-prev">${T("prev", "Previously removed: {name}", { name: A.prev })}</p>` : "";
    if (A.step === "code") h = html`<form class="stack" data-form="dv-claim" autocomplete="off"><h2>${T("addTitle", "Add a device")}</h2><p class="muted">${T("addHelp", "On the new device, choose “Add this device with another device”. Type the code it shows.")}</p><input class="ctl mono dv-in" name="code" inputmode="numeric" maxlength="12" required aria-label="${T("codeLbl", "Code from the new device")}">${A.err ? html`<p class="afa-err" role="alert">${A.err}</p>` : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${T("next", "Next")}</button></div></form>`;
    else if (A.step === "wait") h = html`<h2>${T("addTitle", "Add a device")}</h2><p role="status">${T("waitNew", "Waiting for the new device…")}</p>${btnDeny()}`;
    else if (A.step === "confirm") h = html`<h2>${T("approveTitle", "Approve new device: {name}?", { name: A.name })}</h2>${A.platform ? html`<p class="muted">${A.platform}</p>` : ""}${prev}<p>${T("sasApprover", "Check that the new device shows this code:")}</p><p class="dv-code mono" data-dv-sas="${A.sas}">${A.sas}</p>${srvFp(base())}<p class="muted">${T("approveWarn", "Approving gives it full access to this library, and the encryption key if you use one.")}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="dv-deny">${T("noMatch", "Codes differ: decline")}</button><button type="button" class="btn primary" data-act="dv-approve">${T("match", "Codes match: approve…")}</button></div>`;
    else if (A.step === "factor") {
      const f = A.factors || {};
      if (f.pin || f.passkey) h = html`<form class="stack" data-form="dv-approve" autocomplete="off"><h2>${T("approveTitle", "Approve new device: {name}?", { name: A.name })}</h2>${prev}<p>${T("factorHelp", "Confirm it's you: enter this device's app lock PIN or use its passkey. You are asked every time.")}</p>${f.pin ? html`<input class="ctl" type="password" name="pin" autocomplete="off" ${f.pin === "pin" ? html`inputmode="numeric"` : ""} aria-label="${f.pin === "pin" ? T("pin", "App lock PIN") : T("pass", "App lock passphrase")}" placeholder="${f.pin === "pin" ? T("pin", "App lock PIN") : T("pass", "App lock passphrase")}">` : ""}${A.err ? html`<p class="afa-err" role="alert" data-dv-ferr="1">${A.err}</p>` : ""}
        <div class="row-btns"><button type="button" class="btn" data-act="dv-deny">${T("decline", "Decline")}</button>${f.passkey ? html`<button type="button" class="btn" data-act="dv-pk">${T("usePk", "Use passkey")}</button>` : ""}${f.pin ? html`<button class="btn primary">${T("enterPin", "Approve with PIN")}</button>` : ""}</div></form>`;
      else h = html`<h2>${T("approveTitle", "Approve new device: {name}?", { name: A.name })}</h2>${prev}<p data-dv-nofactor="1">${T("noFactor", "Approving a device needs a second check. Set an app lock PIN on this device first, or type your recovery words.")}</p>
        <form class="stack" data-form="dv-words" autocomplete="off"><textarea class="ctl mono" name="words" rows="3" autocapitalize="none" spellcheck="false" aria-label="${T("words", "Recovery words")}" placeholder="${T("words", "Recovery words")}"></textarea>${A.err ? html`<p class="afa-err" role="alert" data-dv-ferr="1">${A.err}</p>` : ""}
        <div class="row-btns"><button type="button" class="btn" data-act="dv-deny">${T("decline", "Decline")}</button><button type="button" class="btn" data-act="dv-lockset">${T("setPin", "Set a PIN")}</button><button class="btn primary">${T("useWords", "Approve with the words")}</button></div></form>`;
    } else if (A.step === "sending") h = html`<h2>${T("addTitle", "Add a device")}</h2><p role="status">${T("sending", "Approving…")}</p>`;
    else if (A.step === "done") h = html`<h2>${T("addTitle", "Add a device")}</h2><p role="status" data-dv-done="1">${T("approved", "Approved. {name} is setting itself up.", { name: A.name })}</p>${btnClose()}`;
    else h = html`<h2>${T("addTitle", "Add a device")}</h2><p class="afa-err" role="alert" data-dv-err="1">${A.err}</p>${btnClose()}`;
    const box = document.querySelector("#modalWrap .dv-dlg.dv-a"); if (box) box.innerHTML = String(h); else openModal(String(html`<div class="dv-dlg dv-a">${h}</div>`));
    const i = document.querySelector("#modalWrap .dv-a input:not([type=hidden]), #modalWrap .dv-a textarea"); if (i) i.focus();
  }
  const btnDeny = () => html`<div class="row-btns"><button type="button" class="btn" data-act="dv-deny">${T("decline", "Decline")}</button></div>`;
  ACT["dv-add"] = () => { stopA(); Object.assign(A, { step: "code", err: "", id: null, factorOk: false }); drawA(); };
  ACT["form:dv-claim"] = async f => {
    const code = String(f.code.value || "").replace(/\D/g, "");
    if (code.length !== 8) { A.err = T("code8", "The code has 8 digits."); drawA(); return; }
    A.kp = await DA.keyPair();
    const r = await api("/v1/devices/pair/claim", { method: "POST", body: { code, pub: A.kp.pub } });
    if (r.status !== 200 || !r.json) { A.err = r.status === 404 ? T("noCode", "No new device is waiting with that code. Check it, or start again on the new device.") : r.status === 429 ? tooMany(r) : T("srvErr", "The server answered {status}.", { status: r.status || "offline" }); drawA(); return; }
    Object.assign(A, { step: "wait", err: "", id: r.json.id, pubN: r.json.pub, name: r.json.name, platform: r.json.platform, prev: r.json.prev, nonceA: null, factorOk: false });
    drawA(); pollA();
  };
  /** Follow a claimed request: send this side's nonce after the commitment, check the commitment once revealed and show
   * the comparison code. */
  async function pollA() {
    stopA();
    if (!document.querySelector("#modalWrap .dv-a") || A.step !== "wait") return;
    const r = await api("/v1/devices/pair/" + A.id); const j = r.json || {};
    if (r.status === 404) { A.step = "err"; A.err = T("expired", "The request expired. Start again."); drawA(); return; }
    if (r.status === 200) {
      if (j.state === "committed" && !A.nonceA) { A.nonceA = DA.nonce(); A.commit = j.commit; await api("/v1/devices/pair/" + A.id, { method: "POST", body: { step: "nonce", nonce: A.nonceA } }); }
      else if (j.state === "revealed") {
        if (j.pub !== A.pubN || j.commit !== A.commit || (await DA.commit(A.pubN, A.kp.pub, j.nonceN)) !== A.commit) { await deny(); A.step = "err"; A.err = T("mismatch", "The new device's answer doesn't match: someone may be interfering. It was declined."); drawA(); return; }
        A.nonceN = j.nonceN; A.sas = await DA.sas(A.pubN, A.kp.pub, A.nonceN, A.nonceA); A.step = "confirm"; drawA(); return;
      } else if (j.state === "denied") { A.step = "err"; A.err = T("cancelled", "The request was cancelled."); drawA(); return; }
    }
    A.timer = setTimeout(pollA, nextPoll(r, A.pollMs || 2000));
  }
  /** Decline the request on the server. */
  const deny = () => (A.id ? api("/v1/devices/pair/" + A.id, { method: "POST", body: { step: "deny" } }) : null);
  ACT["dv-deny"] = async () => { stopA(); await deny(); closeModal(); toast(T("declined", "Declined.")); };
  /** Codes match: ask for the second factor, now, every time (an earlier unlock does not count). */
  ACT["dv-approve"] = async () => { A.factorOk = false; A.err = ""; try { const L = await appLock(); A.factors = L.factors(); } catch (e) { A.factors = {}; } A.step = "factor"; drawA(); };
  /** The PIN (or passphrase), checked by the app lock with its own counter and back-off. A wrong one sends nothing. */
  ACT["form:dv-approve"] = async f => {
    const L = await appLock(); const v = f.pin ? f.pin.value : ""; if (f.pin) f.pin.value = "";
    const r = v ? await L.confirm(v) : "wrong"; test.factor = r;
    if (r === "ok") { A.factorOk = true; return approve(); }
    A.err = r === "wait" ? T("wait", "Too many wrong attempts. Wait a moment and try again.") : r === "none" ? T("noLock", "This device has no app lock any more.") : T("wrongPin", "That isn't the PIN.");
    drawA();
  };
  /** The passkey: a fresh WebAuthn assertion with user verification, checked against this device's stored passkey. */
  ACT["dv-pk"] = async () => { const L = await appLock(); const ok = await L.confirmPasskey(); test.factor = ok ? "pk" : "pk-fail"; if (ok) { A.factorOk = true; return approve(); } A.err = T("pkFail", "The passkey wasn't confirmed. Nothing was approved."); drawA(); };
  ACT["dv-lockset"] = () => { closeModal(); stopA(); try { go("settings/general"); } catch (e) { /* */ } toast(T("lockFirst", "Set an app lock PIN, then add the device again.")); };
  /** The recovery words instead of a PIN: they must open this library's encryption key, or sign in to the server (phrase
   * sign-in), checked on this device. */
  ACT["form:dv-words"] = async f => {
    const ok = await wordsOk(f.words.value); f.words.value = ""; test.factor = ok ? "words" : "words-fail";
    if (ok) { A.factorOk = true; return approve(); }
    A.err = T("wordsNo", "Those words don't open this library."); drawA();
  };
  /** Whether typed recovery words belong to this library: they open the current sync key (encryption from a phrase), or
   * the server accepts their phrase sign-in token. */
  async function wordsOk(text) {
    try {
      await lzJS("security/recovery-phrase"); const RP = globalThis.RecoveryPhrase; const p = RP.normalise(text); await RP.wordsToBytes(p);
      const st = SyncEnc.state(); const ring = SyncEnc.ring;
      if (st.on && st.unlocked && (await TrellisSync.exportKey(await TrellisSync.deriveKey(p, ring.salt, ring.kdf))) === (await TrellisSync.exportKey(ring.getKey(ring.salt)))) return true;
      return (await api("/v1/recovery", { token: await RP.signInToken(p) })).status === 200;
    } catch (e) { return false; }
  }
  /** Seal the library key (with encryption on) to the new device and approve. Runs only right after a successful local
   * check (factorOk, cleared here), so a wrong PIN or a failed passkey never sends anything. */
  async function approve() {
    if (!A.factorOk) return; A.factorOk = false;
    try { await Lazy.load("trust"); } catch (e) { /* no pin to hand over */ }
    A.step = "sending"; drawA();
    let enc = null;
    if (SyncEnc.state().on) { enc = await SyncEnc.exportFor(); if (!enc) { A.step = "err"; A.err = T("unlockFirst", "Unlock sync encryption on this device first, then add the device again."); await deny(); drawA(); return; } }
    const ctx = { id: A.id, pubN: A.pubN, pubA: A.kp.pub, nonceN: A.nonceN, nonceA: A.nonceA };
    const sp = globalThis.TrellisTrust && TrellisTrust.pin(base()); // this device's pinned server key, handed to the new device (5h)
    let rot = null; if (enc) { try { await pxFresh(); rot = await SyncRot.pinsOut(); } catch (e) { console.error(e); } } // see finishP
    const box = await DA.seal(A.kp.priv, A.pubN, ctx, Object.assign({ v: 1, enc, url: base() }, rot ? { rot } : {}, sp ? { serverKey: { kid: sp.kid, publicKey: sp.publicKey } } : {}));
    const r = await api("/v1/devices/pair/" + A.id, { method: "POST", body: { step: "approve", box } });
    test.sent.push(r.status);
    if (r.status !== 200) { A.step = "err"; A.err = T("srvErr", "The server answered {status}.", { status: r.status || "offline" }); drawA(); return; }
    test.approved++; A.step = "done"; drawA(); D.at = 0; setTimeout(() => loadList(true), 3000);
  }

  addStyle(`.dv-small{font-size:12px}.dv-list{display:flex;flex-direction:column;gap:6px;margin:8px 0}.dv-row{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px}.dv-main{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center}.dv-main .muted{flex-basis:100%}
  .dv-code{font-size:28px;letter-spacing:.12em;text-align:center;margin:10px 0}.dv-in{font-size:20px;letter-spacing:.1em}.dv-prev{font-weight:600}.dv-act{margin:4px 0 8px;padding-left:18px;font-size:13px}
  .dv-notices{position:fixed;inset-inline-end:16px;bottom:16px;z-index:37;display:flex;flex-direction:column;gap:8px;max-width:min(420px,calc(100vw - 32px))}.dv-notice{display:flex;gap:8px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg,#fff);box-shadow:0 4px 16px rgba(0,0,0,.15)}.dv-notice span{flex:1}`);
  return { request: api, ensure, removed, afterWipe, notices, settingsHTML, startPair, test, _P: P, _A: A, _D: D };
})();
globalThis.DevicesUI = DevicesUI;
