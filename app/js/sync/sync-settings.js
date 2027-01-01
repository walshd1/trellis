/* Sync settings and runner, sync encryption, connector helper (PX).
 * Loads at start-up (index.html; PX, pxRefresh and the sync runner are page globals). Tests: test/w13-wave-e.smoke.js, test/render-safety.smoke.js, test/extension-order.smoke.js, test/sync-writer-tab.test.js. */
"use strict";
const PX = { syncBusy: false, syncMsg: "", syncKind: "", syncConsent: false, emailBusy: false, emailMsg: "", emailKind: "", labels: null, gcal: { events: [], fetchedAt: null, busy: false, msg: "", range: null }, ai: { timer: null, ctl: null, sugg: null, used: {} } };
const pxT = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k);
const pxMeta = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : { get: (k, d) => d, set: () => {}, patch: () => {} });
const PX_MIC = '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>';
const pxIc = (svg, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;
const pxRefresh = refreshSettingsPage; // js/core/core.js

/* ---------- connector helper (same error-code UX as js/integrations/connectors.js) ---------- */
async function pxCall(server, tool, args) {
  const m = typeof syncGetMcp === "function" ? await syncGetMcp() : null;
  if (!m) throw { code: "no_mcp" };
  const r = await m.callTool(server, tool, args);
  return r && typeof r === "object" && "payload" in r ? r.payload : r;
}
/** A readable message for a sync or connector error e (by e.code: connector missing or not allowed, passphrase
 * problems, sign-in expired, policy, approval, tool errors, timeouts …) naming the server and what was attempted; an
 * unknown code gives "Couldn't reach <server> (<code>)". */
function pxErr(e, server, what) {
  const c = e && e.code;
  switch (c) {
    case "no_mcp": case "not_granted": case "capability_disabled": return `${what} works through your ${server} connector in claude.ai. Open this page in claude.ai to use it.`;
    case "needs_passphrase": return e.encryptedOff ? pxT("enc.errOff") : pxT("enc.errNeeds");
    case "bad_passphrase": return pxT("enc.errWrong");
    case "weak_passphrase": return pxT("enc.short");
    case "no_crypto": return pxT("enc.errCrypto");
    case "needs_reauth": return `Reconnect ${server} in claude.ai Settings → Connectors, then try again.`;
    case "server_not_connected": case "server_not_found": return `Add the ${server} connector in claude.ai Settings → Connectors to use ${what.toLowerCase()} here.`;
    case "not_in_manifest": case "consent_required": return `This page isn't allowed to use ${server} for you. Allow the connector for this page in claude.ai, then try again.`;
    case "approval_required": return `This ${server} action needs your approval. claude.ai asks while the page is open there; click the button again to ask once more.`;
    case "blocked_by_policy": return `Your organization's policy blocks ${server} here.`;
    case "selection_required": return e.message && !e.server ? String(e.message) : `You have more than one ${server} connector. Choose one when claude.ai asks, then try again.`;
    case "tool_error": return `${server} reported a problem: ${String((e && e.message) || "no details").slice(0, 200)}`;
    case "server_unavailable": return `${server} didn't answer in time. Wait a moment and try again.`;
    case "cancelled": return I7s("The request was cancelled.");
    case "e2e_choice": return String(e.message); // the setup gate (below): encryption on, or go without, first
    default: return `Couldn't reach ${server}${c ? ` (${c})` : ""}. Try again in a moment.`;
  }
}
const pxMsg = (msg, kind) => msg ? `<p class="px-msg ${kind || ""}" role="status">${esc(msg)}</p>` : "";
const pxWhen = ms => ms ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/* ======================================================================
   SYNC (Settings → Sync)
   ====================================================================== */
const pxSyncCfg = () => pxMeta().get("sync", {}) || {};
/** Settings → Sync: provider select, this device's name, the provider's own settings, the encryption part, Sync now
 * with its result, the last sync's stats, the devices seen and the history. */
function pxSyncHTML() {
  const cfg = pxSyncCfg(); const provs = typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : [];
  const cur = provs.find(p => p.id === cfg.provider);
  const opts = [`<option value="">Off</option>`].concat(provs.map(p => { const ok = p.available ? !!p.available() : true; return `<option value="${esc(p.id)}" ${cfg.provider === p.id ? "selected" : ""} ${ok ? "" : "disabled"}>${esc(p.label || p.id)}${ok || p.appsOnly || p.webOk ? "" : " (not available here)"}</option>`; })).join("");
  const devName = pxMeta().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : "");
  const st = cfg.lastStats || null; const devs = Object.values(cfg.devices || {}).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const dis = PX.syncBusy || !cur || (cur.available && !cur.available()) ? "disabled" : "";
  let h = `<p class="muted" style="margin:0;font-size:12px">Keep Trellis in step across this page and the Trellis apps. Each device keeps its own file in a “Trellis Sync” folder; the newest change to each task wins and deletions carry over.</p>
    <div class="fl-grid"><label>Sync with<select class="ctl" data-act-change="px-sync-provider" aria-label="Sync with">${opts}</select></label>
    <label>This device's name<input class="ctl" data-act-change="px-sync-devname" value="${esc(devName)}" maxlength="40"></label></div>`;
  if (cur && cur.settingsHTML) { try { h += cur.settingsHTML(); } catch (e) { /* one part fails: the others are shown */ } }
  // a new device (wave G, FULL-ANYTYPE 103): the 12 words and the server address set up the web sync server and open the library
  const web = provs.find(p => p.id === "selfhosted-web" && (!p.available || p.available()));
  if (web && (!cfg.provider || (cfg.provider === "selfhosted-web" && !(pxMeta().get("w5dServer", {}) || {}).token))) h += `<div class="fl-inline"><button type="button" class="btn sm" data-act="rp-open" data-v="signin">${ic("lock")}${esc(LX("rp.signin", "Sign in with a recovery phrase"))}</button><button type="button" class="btn sm" data-act="dv-pair-start">${esc(LX("dev.pairStart", "Add this device with another device…"))}</button></div>`;
  if (cur && cur.id === "gdrive") h += `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("Uses your Google Drive connector in claude.ai. Trellis only reads and writes files named"))} <span class="mono">trellis-sync-…json</span>.</p>`;
  h += pxEncHTML(cur);
  h += `<div class="fl-inline"><button type="button" class="btn primary" data-act="px-sync-now" ${dis}>${ic("review")}${PX.syncBusy ? "Syncing…" : "Sync now"}</button>
    <label class="switch"><input type="checkbox" data-act-change="px-sync-auto" ${cfg.auto ? "checked" : ""}><span>Sync automatically while open<div class="sub">Every 5 minutes while this page is visible, after you've synced once since opening it.</div></span></label></div>`;
  h += pxMsg(PX.syncMsg, PX.syncKind) + pxOlderHTML(cfg) + pxFreshHTML(cur);
  h += `<div class="px-kv"><span>Last synced</span><b>${cfg.lastSyncAt ? esc(pxWhen(cfg.lastSyncAt)) : esc(pxT("sync.never"))}</b>`;
  if (st) h += `<span>${esc(I7s("Last result"))}</span><b>${esc(pxT("sync.result", { added: st.added || 0, updated: st.updated || 0, removed: st.removed || 0 }))} · ${esc(pxT("sync.conflicts", { count: st.conflicts || 0 }))}${pxDeltaHTML(st)}</b>`;
  h += `</div>`;
  h += pxSyncHistoryHTML();
  if (devs.length) h += `<div class="px-devs"><div class="lbl">Other devices (${esc(pxT("sync.devices", { count: devs.length }))})</div>${devs.map(d => `<div class="px-dev">${ic("people", "i mini")}<span>${esc(d.deviceName || d.deviceId)}</span><span class="muted">last seen ${esc(pxWhen(d.savedAt || Date.parse(d.modifiedTime || "")) || "unknown")}</span></div>`).join("")}</div>`;
  return h;
}
/** Delta sync (js/sync/sync-delta.js): what the last sync sent and received, and what a snapshot exchange would have taken. */
function pxDeltaHTML(st) {
  const d = st && st.delta; if (!d || d.mode !== "delta" || !d.snapshot) return "";
  const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  const moved = (d.sent || 0) + (d.received || 0);
  return " · " + esc(pxT("sync.delta", { sent: kb(moved), saved: kb(Math.max(0, d.snapshot - moved)) }));
}
/* ---------- sync encryption (passphrase → PBKDF2 → AES-256-GCM, see js/sync/sync.js) ---------- */
/** The "Remember on this device" switch (name remember) of a passphrase form, ticked when on (also js/sync/e2e-setup.js). */
const pxRememberHTML = on => `<label class="switch"><input type="checkbox" name="remember" ${on ? "checked" : ""}><span>${esc(pxT("enc.remember"))}<div class="sub">${esc(pxT("enc.rememberWarn"))}</div></span></label>`;
/** Settings → Sync → Encryption for provider cur: its state chip and, by state, the form to open a sealed location, to
 * turn encryption on (with the "Not end-to-end encrypted" marker for a remote provider), to unlock, or the controls while on. */
function pxEncHTML(cur) {
  if (typeof SyncEnc === "undefined" || !cur) return "";
  const st = SyncEnc.state(); const server = cur.kind === "server";
  let h = `<div class="px-enc" id="pxEnc"><div class="lbl">${ic("lock")}${esc(pxT("enc.title"))} <span class="chip ${st.on ? (st.unlocked ? "on" : "warnchip") : st.remoteSealed ? "warnchip" : ""}">${esc(pxT(st.on ? (st.unlocked ? "enc.stateOn" : "enc.stateLocked") : st.remoteSealed ? "enc.stateLocked" : "enc.stateOff"))}</span></div>`;
  const remember = pxRememberHTML;
  if (!st.on && st.remoteSealed) {
    // a fresh device whose sync location already holds sealed data (FULL-ANYTYPE bug 2): open it with the passphrase or the
    // recovery phrase; either turns encryption on here (SyncEnc.enable) and the sync that follows restores the data
    h += `<p class="muted px-note">${esc(LX("r10c.sealedText", "This sync location is end-to-end encrypted. Enter your passphrase or recovery phrase to open it on this device."))}</p><form class="px-enc-form" data-form="px-enc-join" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" autocomplete="current-password" required></label></div>${remember(false)}<div class="fl-inline"><button type="submit" class="btn primary" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("enc.unlock"))}</button><button type="button" class="btn sm" data-act="rp-open" data-v="restore" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("rp.restore"))}</button></div></form>`;
  } else if (!st.on) {
    const e2 = SyncE2E.status(cur.id); // a remote provider: the marker (end-to-end encryption by default, below)
    if (e2.marker === "plain") h += `<p class="px-msg e2e-note" role="note" data-e2e-mark="plain"><b>${esc(LX("e2e.mark", "Not end-to-end encrypted"))}.</b> ${esc(pxE2EWhy(e2))}</p>`;
    h += `<p class="muted px-note">${esc(pxT("enc.intro"))}${server ? " " + esc(pxT("enc.serverNote")) : ""}</p>
      <form class="px-enc-form" data-form="px-enc-on" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" minlength="12" autocomplete="new-password" data-pw required></label><label>${esc(pxT("enc.confirm"))}<input class="ctl" type="password" name="pass2" minlength="12" autocomplete="new-password" data-pw2 required></label></div>
      ${pxPwExtras()}${remember(false)}<p class="muted px-note">${esc(pxT("enc.lostWarn"))}</p><div class="fl-inline"><button type="submit" class="btn" ${PX.encBusy ? "disabled" : ""}>${ic("lock")}${esc(pxT("enc.turnOn"))}</button><button type="button" class="btn sm" data-act="rp-open" data-v="new" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("rp.gen"))}</button><button type="button" class="btn sm" data-act="rp-open" data-v="restore" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("rp.restore"))}</button></div></form>`;
  } else if (!st.unlocked) {
    h += `<p class="muted px-note">${esc(pxT("enc.lockedText"))}</p><form class="px-enc-form" data-form="px-enc-unlock" autocomplete="off"><div class="fl-grid"><label>${esc(pxT("enc.passphrase"))}<input class="ctl" type="password" name="pass" autocomplete="current-password" required></label></div>${remember(st.remember)}<div class="fl-inline"><button type="submit" class="btn primary" ${PX.encBusy ? "disabled" : ""}>${esc(pxT("enc.unlock"))}</button><button type="button" class="btn sm" data-act="rp-open" data-v="restore">${esc(pxT("rp.restore"))}</button><button type="button" class="btn sm" data-act="px-enc-off">${esc(PX.encOffArm ? pxT("enc.offConfirm") : pxT("enc.turnOff"))}</button></div></form>`;
  } else {
    h += `<p class="muted px-note">${esc(pxT("enc.onText"))}${server ? " " + esc(pxT("enc.serverNote")) : ""}</p>
      <label class="switch"><input type="checkbox" data-act-change="px-enc-remember" ${st.remember ? "checked" : ""}><span>${esc(pxT("enc.remember"))}<div class="sub">${esc(pxT("enc.rememberWarn"))}</div></span></label>
      <div class="fl-inline">${st.phrase ? `<button type="button" class="btn sm" data-act="rp-open" data-v="change" ${PX.encBusy ? "disabled" : ""}>${esc(LX("rp.change", "Change recovery phrase…"))}</button>` : ""}<button type="button" class="btn sm" data-act="px-enc-lock">${esc(pxT("enc.lock"))}</button><button type="button" class="btn sm ${PX.encOffArm ? "danger" : ""}" data-act="px-enc-off" ${PX.encBusy ? "disabled" : ""}>${esc(PX.encOffArm ? pxT("enc.offConfirm") : pxT("enc.turnOff"))}</button></div>${pxOldKeysHTML(st)}`;
  }
  return h + pxMsg(PX.encMsg, PX.encKind) + pxRpHTML(cur) + `</div>`;
}
/** Phrase sign-in on the web page's sync server (wave G): drawn by js/security/recovery-phrase.js (loaded here on first
 * need, then Settings redraws) once that server is set up with a token. */
function pxRpHTML(cur) {
  if (cur.id !== "selfhosted-web" || !(pxMeta().get("w5dServer", {}) || {}).token) return "";
  if (globalThis.RecoveryPhrase) return RecoveryPhrase.settingsHTML();
  lzJS("security/recovery-phrase").then(() => pxRefresh()); return `<div class="px-rp-signin" data-rp-state="checking"></div>`;
}
/** Run an encryption change (prep: enable, unlock, rotate …) for passphrase pass; with a provider set, the keys are
 * derived inside SyncEnc.withPassphrase around a sync, so a wrong passphrase leaves nothing behind. Shows the result or
 * the error in the encryption part, and resolves to {ok, error} (js/sync/e2e-setup.js reads it). */
async function pxEncRun(pass, prep) {
  const cfg = pxSyncCfg(); PX.encBusy = true; PX.encMsg = LX("pwq.deriving", "Deriving the encryption key from the passphrase (this takes a moment)…"); PX.encKind = ""; pxRefresh();
  try {
    const syncing = !!(cfg.provider && typeof syncNow === "function");
    await prep(!syncing); // with a provider, keys are derived inside withPassphrase so a wrong passphrase leaves nothing behind
    if (syncing) {
      PX.syncBusy = true; pxRefresh();
      const r = await SyncEnc.withPassphrase(pass, () => syncNow(cfg.provider));
      PX.syncConsent = true; PX.syncMsg = pxT("sync.result", pxCounts(r)) + "."; PX.syncKind = "ok";
    }
    PX.encMsg = pxT("enc.ready"); PX.encKind = "ok"; toast(PX.encMsg);
    return { ok: true, error: null };
  } catch (e) {
    PX.encMsg = pxErr(e, "the sync service", "Sync"); PX.encKind = "err";
    return { ok: false, error: e };
  } finally { PX.encBusy = false; PX.syncBusy = false; pxRefresh(); scheduleRender(); }
}
ACT["form:px-enc-on"] = async f => {
  const pass = f.pass.value, pass2 = f.pass2.value, rem = f.remember.checked;
  if (pass !== pass2) { PX.encMsg = pxT("enc.mismatch"); PX.encKind = "err"; pxRefresh(); return; }
  const weak = await pxPwBlock(pass); // a new passphrase: 12+ characters, not common, no known names (lib/pass-strength.js)
  if (weak) { PX.encMsg = weak; PX.encKind = "err"; pxRefresh(); return; }
  f.reset(); pxEncRun(pass, derive => SyncEnc.enable(pass, { remember: rem, derive }));
};
/* ---------- new passphrases (package l-crypto): strength meter, checks, generator; key generations ---------- */
// Lazy group "passcheck": the common-password list, the rules and the meter UI load on the first keystroke in a new-passphrase
// field (data-pw), on "Generate a passphrase" or on a submit check; never at start-up. Used here, by js/sync/sync-safety.js
// (Change sync passphrase) and js/security/applock.js (the lock's passphrase).
Lazy.group("passcheck", { files: ["lib/common-passwords.js", "lib/pass-strength.js", "js/security/pass-ui.js"], area: "sync", kb: 100 });
Lazy.act("passcheck", "pw-gen");
document.addEventListener("input", e => { const el = e.target; if (el && el.matches && el.matches("input[data-pw]")) Lazy.load("passcheck").then(() => PassUI.meter(el), () => {}); });
/** The strength meter (filled by js/security/pass-ui.js) and the Generate button of a new-passphrase form. */
function pxPwExtras() { return `<div class="pw-meter" data-pw-meter aria-live="polite"></div><div class="fl-inline"><button type="button" class="btn sm" data-act="pw-gen">${esc(LX("pwq.gen", "Generate a passphrase"))}</button></div>`; }
/** Why pass may not be a new passphrase ("" when it may), with the rules loaded; offline without them, the length rule alone. */
function pxPwBlock(pass) { return Lazy.load("passcheck").then(() => PassUI.block(pass), () => (String(pass).length < 12 ? LX("pwq.short", "Use at least {n} characters.", { n: 12 }) : "")); }
/** Settings → Sync, encryption on: the older keys this device keeps read-only after a passphrase change, and "Forget old keys". */
function pxOldKeysHTML(st) {
  const o = st.old || { count: 0 }; if (!o.count) return "";
  return `<p class="muted px-note" data-px-oldkeys="${o.count}">${esc(LX("pwq.oldKeys", "This device keeps {n} older key(s), read-only, for data sealed before a passphrase change.", { n: o.count }))}${o.at ? " " + esc(LX("pwq.oldUsed", "Last used {date}.", { date: pxWhen(o.at) })) : ""} ${esc(LX("pwq.oldHelp", "Once every device has synced since the change, you can forget them."))}</p><div class="fl-inline"><button type="button" class="btn sm ${PX.forgetArm ? "danger" : ""}" data-act="px-enc-forget">${esc(PX.forgetArm ? LX("pwq.forgetConfirm", "Forget them: data sealed with them won't open here") : LX("pwq.forget", "Forget old keys"))}</button></div>`;
}
ACT["px-enc-forget"] = () => {
  if (!PX.forgetArm) { PX.forgetArm = true; pxRefresh(); setTimeout(() => { PX.forgetArm = false; pxRefresh(); }, 5000); return; }
  PX.forgetArm = false; const n = SyncEnc.forgetOld(); PX.encMsg = LX("pwq.forgot", "Forgot {n} older key(s) on this device.", { n }); PX.encKind = "ok"; pxRefresh();
};

ACT["form:px-enc-join"] = f => { const pass = f.pass.value, rem = f.remember.checked; f.reset(); if (!pass) return; pxEncRun(pass, derive => SyncEnc.enable(pass, { remember: rem, derive })); };
ACT["form:px-enc-unlock"] = f => { const pass = f.pass.value, rem = f.remember.checked; f.reset(); if (!pass) return; pxEncRun(pass, derive => SyncEnc.unlock(pass, { remember: rem, derive })); };
ACT["px-enc-remember"] = el => { SyncEnc.setRemember(el.checked); };
ACT["px-rp-off"] = () => { lzJS("security/recovery-phrase").then(() => RecoveryPhrase.open("off")); }; // phrase sign-in off on the server, after a confirmation (wave G)
ACT["rp-open"] = el => { lzJS("security/recovery-phrase").then(() => RecoveryPhrase.open(el.dataset.v)); }; // a generated 12-word phrase (FULL-ANYTYPE 103)
ACT["px-enc-lock"] = () => { SyncEnc.lock(); PX.encMsg = pxT("enc.locked"); PX.encKind = ""; pxRefresh(); };
ACT["px-enc-off"] = async () => {
  if (!PX.encOffArm) { PX.encOffArm = true; pxRefresh(); setTimeout(() => { PX.encOffArm = false; pxRefresh(); }, 5000); return; }
  PX.encOffArm = false; const cfg = pxSyncCfg(); const st = SyncEnc.state();
  PX.encBusy = true; pxRefresh();
  try {
    await SyncEnc.disable(st.unlocked && cfg.provider && typeof syncNow === "function" ? () => syncNow(cfg.provider) : null);
    PX.encMsg = pxT("enc.off"); PX.encKind = "ok";
  } catch (e) { PX.encMsg = pxErr(e, "the sync service", "Sync"); PX.encKind = "err"; }
  finally { PX.encBusy = false; pxRefresh(); }
};
ACT["px-sync-provider"] = el => { const v = el.value || null; syncMove({ provider: v }, () => { pxMeta().patch("sync", { provider: v }); PX.syncMsg = ""; pxRefresh(); }, pxRefresh); };
ACT["px-sync-devname"] = el => { pxMeta().set("deviceName", el.value.trim().slice(0, 40)); };
ACT["px-sync-auto"] = el => { pxMeta().patch("sync", { auto: !!el.checked }); };
document.addEventListener("change", e => { const k = e.target && e.target.dataset && e.target.dataset.pxWebdav; if (!k) return; const c = Object.assign({}, pxMeta().get("webdav", {})); c[k] = e.target.value.trim(); pxMeta().set("webdav", c); });
/** Run a sync with the chosen provider (manual: from the Sync now button, which also toasts), show its result or error,
 * and add it to the sync history. Does nothing while a sync runs. */
async function pxRunSync(manual) {
  if (PX.syncBusy || typeof syncNow !== "function") return;
  const cfg = pxSyncCfg(); const prov = (typeof SYNC_PROVIDERS !== "undefined" ? SYNC_PROVIDERS : []).find(p => p.id === cfg.provider);
  PX.syncBusy = true; PX.syncMsg = manual ? "Syncing…" : PX.syncMsg; PX.syncKind = ""; pxRefresh();
  try {
    const r = await syncNow(cfg.provider);
    PX.syncConsent = true;
    PX.syncMsg = pxT("sync.result", pxCounts(r)) + (r.skipped && r.skipped.length ? `. Skipped ${r.skipped.length} unreadable file${r.skipped.length > 1 ? "s" : ""}.` : ".");
    PX.syncKind = "ok";
    pxSyncLog({ ok: true, at: Date.now(), manual: !!manual, ...pxCounts(r), conflicts: r.stats.conflicts || 0 });
    if (manual) toast(PX.syncMsg);
  } catch (e) {
    const server = prov && prov.id === "gdrive" ? "Google Drive" : (prov && prov.label) || "the sync service";
    PX.syncMsg = pxErr(e, server, "Sync"); PX.syncKind = "err";
    pxMeta().patch("sync", { lastError: { code: (e && e.code) || "error", at: Date.now() } });
    if (e && (e.code === "needs_passphrase" || e.code === "bad_passphrase")) { PX.encMsg = PX.syncMsg; PX.encKind = "err"; }
    if (e && e.code === "e2e_choice" && manual) pxE2EOpen("setup"); // the setup gate held it: ask again (the dialog, lazy)
    pxSyncLog({ ok: false, at: Date.now(), manual: !!manual, code: (e && e.code) || "error" });
    if (manual) toast(PX.syncMsg);
  } finally { PX.syncBusy = false; pxRefresh(); scheduleRender(); }
}
ACT["px-sync-now"] = () => pxRunSync(true);
/** After a sync refused the sealed server copy as older than one this device saw (code rollback, js/sync/sync.js): what to
 * do when the server was restored from a backup (k-data; server/README.md "Backup and restore"). Empty otherwise. */
function pxOlderHTML(cfg) {
  if (PX.syncBusy || !cfg.lastError || cfg.lastError.code !== "rollback" || typeof SyncEnc !== "object" || !SyncEnc.state().on) return "";
  return `<div class="px-older" data-px-older="1"><p class="muted px-note">${esc(LX("px.olderHelp", "If the sync server was restored from a backup, its copy is older than the one this device last saw. You can use it anyway: this device merges it with its own data and uploads the result."))}</p><div class="fl-inline"><button type="button" class="btn sm" data-act="px-enc-older">${esc(LX("px.olderUse", "The server was restored: use its copy…"))}</button></div></div>`;
}
ACT["px-enc-older"] = () => openModal(`<div class="px-older-dlg"><h2>${esc(LX("px.olderTitle", "Use the older server copy?"))}</h2><p>${esc(LX("px.olderConfirm", "Only do this if you restored the sync server from a backup. Otherwise someone may be replaying an old copy of your library: keep syncing from a device that has your latest data instead. Your changes on this device are kept and uploaded."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="px-enc-older-go">${esc(LX("px.olderGo", "Use it and sync"))}</button></div></div>`);
ACT["px-enc-older-go"] = () => { closeModal(); SyncEnc.acceptOlder(); pxRunSync(true); };
/* ---------- end-to-end encryption by default for remote providers (SyncE2E, js/sync/sync.js; docs/SECURITY-MODEL.md 5) ----------
   The setup gate (Hooks "sync:before"): a first sync to a remote destination is held (code e2e_choice) until encryption is
   on or the person confirmed going without (recorded per destination, on this device only). The dialog (js/sync/e2e-setup.js,
   lazy) opens by itself once per session and destination, and again from Sync now. A plain sync from before gets the same
   dialog once as an offer (gate "prompt"), never held. The marker "Not end-to-end encrypted" sits in the shell's sync label and
   in Settings → Sync until encryption is on: it cannot be hidden, and it opens nothing by itself. */
const pxE2EShown = new Set();
/** Who can read and change the synced data while it is not end-to-end encrypted (status st). */
function pxE2EWhy(st) { return LX("e2e.why", "{where} and anyone who can intercept the connection can read and change your synced tasks.", { where: st.where || LX("e2e.server", "The sync server") }); }
/** Open the encryption dialog (js/sync/e2e-setup.js, loaded now) in mode setup, prompt or enable, for the chosen provider. */
function pxE2EOpen(mode) { return lzJS("sync/e2e-setup").then(() => E2ESetup.open(mode), () => toast(LX("e2e.loadFail", "Trellis couldn't load the encryption setup. Check the connection and try again."))); }
/** The dialog by itself, once per session and destination, when no other dialog or the app lock is in the way. */
function pxE2EAuto(st, mode) {
  if (pxE2EShown.has(st.key)) return; pxE2EShown.add(st.key);
  setTimeout(() => { const mw = document.getElementById("modalWrap"); if (!mw || !mw.hidden || document.documentElement.hasAttribute("data-lk")) { pxE2EShown.delete(st.key); return; } pxE2EOpen(mode); }, mode === "prompt" ? 1500 : 0);
}
Hooks.on("sync:before", c => {
  const st = SyncE2E.status(c.providerId);
  if (st.gate === "prompt") pxE2EAuto(st, "prompt");
  if (st.gate !== "setup") return;
  c.result = Promise.reject({ code: "e2e_choice", message: LX("e2e.held", "Before the first sync, choose how to protect it: set a sync passphrase, or continue without end-to-end encryption.") });
  pxE2EAuto(st, "setup"); return false;
});
Hooks.on("sync:after", c => { Promise.resolve(c.result).then(() => { const st = SyncE2E.status(c.providerId); if (st.marker === "plain") SyncE2E.record(st.key, "seen"); }, () => {}); });
Hooks.on("render:after", () => {
  const el = document.getElementById("sync"); if (!el) return;
  const st = SyncE2E.status(); let b = el.querySelector(".e2e-mark");
  if (S.ready && st.gate === "prompt") pxE2EAuto(st, "prompt");
  if (!st.marker) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "e2e-mark"; b.dataset.act = "e2e-open"; el.appendChild(b); }
  const t = st.marker === "plain" ? LX("e2e.mark", "Not end-to-end encrypted") : LX("e2e.markLocked", "Sync paused: enter the passphrase");
  if (b.textContent !== t) { b.innerHTML = `${ic("lock", "i mini")}<span>${esc(t)}</span>`; b.setAttribute("aria-label", t); b.dataset.e2eMark = st.marker; b.title = st.marker === "plain" ? pxE2EWhy(st) + " " + LX("e2e.markTip", "Select to turn on end-to-end encryption.") : t; }
});
ACT["e2e-open"] = () => {
  if (SyncE2E.status().marker === "plain") return pxE2EOpen("enable");
  go("settings/sync"); setTimeout(() => { const el = document.getElementById("pxEnc"); const i = el && el.querySelector("input"); if (i) { el.scrollIntoView({ block: "center" }); i.focus(); } }, 300);
};
/* Restore a linked task/project straight from the struck-through link (Mindwtr: tombstone-aware links with Restore). */
ACT["md-restore"] = (el, e, c) => { e.stopPropagation(); const [kind, id] = String(c.v || "").split(":"); if (kind === "task" && S.tasks[id] && S.tasks[id].deletedAt) restoreTask(id); else if (kind === "project" && S.projects[id] && S.projects[id].deletedAt) restoreProject(id); if (S.openId && typeof renderDrawer === "function") renderDrawer(); scheduleRender(); };
/* Sync history (Mindwtr Settings → Sync): the last 10 runs on this device. */
/** A sync result's record counts (absent ones as 0), as the result line and the sync history show them. */
const pxCounts = r => ({ added: r.stats.added || 0, updated: r.stats.updated || 0, removed: r.stats.removed || 0 });
function pxSyncLog(entry) { const h = (pxMeta().get("syncHistory", []) || []).slice(-9); h.push(entry); pxMeta().set("syncHistory", h); }
/** The sync history list (newest first, from device meta syncHistory) as a <details> block; empty when there is none. */
function pxSyncHistoryHTML() {
  const h = (pxMeta().get("syncHistory", []) || []).slice().reverse(); if (!h.length) return "";
  return `<details class="px-hist"><summary>${esc(pxT("sync.history", { count: h.length }))}</summary><ul>${h.map(x => `<li><span class="mono">${esc(pxWhen(x.at))}</span> ${x.ok ? esc(pxT("sync.result", { added: x.added, updated: x.updated, removed: x.removed })) + (x.conflicts ? " · " + esc(pxT("sync.conflicts", { count: x.conflicts })) : "") : `<span class="m-over">${esc(pxT("sync.failed", { code: x.code }))}</span>`}${x.manual ? "" : ` <span class="muted">(${esc(pxT("sync.auto"))})</span>`}</li>`).join("")}</ul></details>`;
}
/* Auto-sync triggers (Mindwtr): besides the 5-minute check, sync when the page regains focus (30 s throttle) and 30 s after edits. */
// (and only in the writer tab, js/core/tab-writer.js)
const pxAutoOk = () => { const cfg = pxSyncCfg(); return cfg.auto && cfg.provider && PX.syncConsent && !PX.syncBusy && S.ready && !(typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) && (typeof TrellisTabs != "object" || TrellisTabs.writer()); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && pxAutoOk() && Date.now() - (pxSyncCfg().lastSyncAt || 0) >= 30000) pxRunSync(false); });
let pxEditTimer = null;
/** After a local edit in the web page (not the apps): when automatic sync may run, sync 3 seconds after the last edit
 * if the page is visible. */
function pxEdited() { if (!pxAutoOk() || (typeof window !== "undefined" && window.TRELLIS_PLATFORM)) return; clearTimeout(pxEditTimer); pxEditTimer = setTimeout(() => { if (pxAutoOk() && !document.hidden) pxRunSync(false); }, 30000); }
Hooks.on("task:saved", () => { try { pxEdited(); } catch (e) { console.error(e); } });
/* Diagnostics (Mindwtr Settings → About → logs): a plain-text summary to paste into a bug report. No task content. */
function pxDiagnostics() {
  const b = window.TRELLIS_BUILD || {}; const cfg = pxSyncCfg(); const enc = typeof SyncEnc !== "undefined" ? SyncEnc.state() : {};
  const ts = Object.values(S.tasks);
  return ["Trellis diagnostics", `When: ${new Date().toISOString()}`, `Build: ${b.version || "page"} ${b.commit || ""}`.trim(), `Platform: ${window.TRELLIS_PLATFORM || "web page"} · ${navigator.userAgent}`,
    `Storage: ${S.mode}`, `Language: ${typeof I18n !== "undefined" ? I18n.lang : "en"}`, `Tasks: ${ts.filter(t => !t.deletedAt).length} live, ${ts.filter(t => t.deletedAt).length} in Trash · Projects: ${Object.keys(S.projects).length}`,
    `Quick add: ${S.settings.quickAddMode || "mindwtr"} · Keys: ${S.settings.keyPreset || "standard"} · Density: ${S.settings.density || "comfortable"}`,
    `Sync: ${cfg.provider || "off"}${cfg.auto ? " (auto)" : ""} · last ${cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toISOString() : "never"}${cfg.lastError ? ` · last error ${cfg.lastError.code}` : ""} · encryption ${enc.on ? (enc.unlocked ? "on" : "locked") : "off"}`,
    ...(pxMeta().get("syncHistory", []) || []).slice(-5).map(x => `  ${new Date(x.at).toISOString()} ${x.ok ? `ok +${x.added} ~${x.updated} -${x.removed}` : "failed " + x.code}`)].join("\n");
}
// Settings → About → Copy diagnostic report / Save as file: the full report (js/io/diagnostics.js, loaded now) is shown for
// review first; only its own Copy or Save buttons let it leave the device (k-a11y; nothing is sent)
const pxDiagOpen = focus => lzJS("io/diagnostics").then(() => Diagnostics.open(focus)).catch(() => toast(pxT("diag.failed")));
ACT["px-diag"] = () => pxDiagOpen("copy");
ACT["px-diag-save"] = () => pxDiagOpen("save");
/* ---------- freshness signals (js/sync/freshness.js, lazy; docs/SECURITY-MODEL.md section 5 "Withholding and freezing"):
   loaded before a sync runs (Layers "sync:prepare": its hook seals this device's mark and takes the evidence a sync opens),
   told how each sync ended, and drawn in Settings → Sync (the status area's warnings, the "Last confirmed writes" section) ---------- */
const pxFresh = () => lzJS("sync/freshness").then(() => lzJS("sync/sync-rot")); // and the signed key changes
/** Settings → Sync's status area: the open withholding warnings (none until the file is loaded, which this starts). */
const pxFreshHTML = cur => (!cur ? "" : globalThis.SyncFresh ? SyncFresh.statusHTML() : (pxFresh().then(() => pxRefresh(), Boolean), ""));
Layers.add("sync:prepare", async (args, inner) => { await pxFresh().catch(e => { if (SyncEnc.state().on) throw e; }); return inner(args); }); // encrypted: no sync without its checks
Hooks.on("sync:after", c => { if (c && c.result) Promise.resolve(c.result).then(() => globalThis.SyncFresh && SyncFresh.synced(true), () => globalThis.SyncFresh && SyncFresh.synced(false)); });
SETTINGS_SECTIONS.push({ id: "sfr-fresh", title: () => (globalThis.SyncFresh ? SyncFresh.title() : LX("sfr.title", "Last confirmed writes")), html: () => (globalThis.SyncFresh ? SyncFresh.sectionHTML() : (pxFresh().then(() => pxRefresh(), Boolean), "")) });
try { SETTINGS_CATEGORY_OF["sfr-fresh"] = "sync"; } catch (e) { /* older settings layout */ }
setInterval(() => { if (!document.hidden && pxAutoOk() && Date.now() - (pxSyncCfg().lastSyncAt || 0) >= 5 * 60000) pxRunSync(false); }, 30000); // pxAutoOk: paused while encryption is locked

addStyle(`
.px-msg{margin:0;font-size:13px;padding:6px 10px;border-radius:8px;background:var(--surface-2);overflow-wrap:anywhere}
.px-msg.err{color:var(--warn);background:color-mix(in srgb,var(--warn) 10%,var(--surface))}
.px-msg.ok{color:var(--ok)}
.e2e-mark{display:inline-flex;align-items:center;gap:3px;margin-left:4px;padding:0 4px;border:0;background:none;color:var(--muted);font:inherit;font-size:11.5px;cursor:pointer;border-radius:4px}
.e2e-mark span{text-decoration:underline dotted}.e2e-mark:hover,.e2e-mark:focus-visible{color:var(--fg)}
@media (max-width:860px){.e2e-mark span{display:none}}
.px-hist{font-size:12.5px} .px-hist ul{margin:6px 0 0;padding-left:18px} .px-hist li{margin:2px 0}
.px-enc{border:1px solid var(--line);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;margin:6px 0}
.px-enc .lbl{display:flex;align-items:center;gap:6px;font-weight:600} .px-enc .px-note{margin:0;font-size:12px} .px-enc-form{display:flex;flex-direction:column;gap:8px;margin:0}
.px-kv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;font-size:13px}
.px-kv span{color:var(--muted)} .px-kv b{font-weight:500;overflow-wrap:anywhere}
.px-devs{display:flex;flex-direction:column;gap:4px}
.px-dev{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}
`);
