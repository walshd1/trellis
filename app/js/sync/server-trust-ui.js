/* Server identity: the screen part of the Lazy group "trust" (prefix tt, strings trust.*; docs/SECURITY-MODEL.md "5h").
 * js/sync/devices.js loads it after js/sync/server-trust.js, whose checks it shows: the warning dialog #ttAlert after a
 * hard stop (both fingerprints and the deliberate "Trust the new key" behind a confirmation box), the fingerprint line and
 * Settings → Sync → Server identity. It holds no trust decisions: TrellisTrust calls show and hide, and the dialog's button
 * calls TrellisTrust.trustNew. In Node (tests) TrellisTrust runs without it.
 * API: TrellisTrustUI = {show(base), hide(), fpHTML(base), settingsHTML()} (a global; Node: require it for its effect). ACT: tt-show. Tests: test/server-trust.test.js
 *   (fpHTML), test/server-trust.smoke.js (the dialog, Details and Trust the new key). */
"use strict";
/** @type {any} */ (globalThis).TrellisTrustUI = (() => { // a window global, not a script-scope const (TrellisTrust reads it through globalThis)
  const G = /** @type {any} */ (globalThis);
  const TT = G.TrellisTrust; // js/sync/server-trust.js runs first (the group's order; Node: required before this file)
  // esc: js/core/core.js (the page's one escaper)
  const { T, norm, pin, readRec, BOUND, alerts, trustNew, msg } = TT._h;
  /** The warning's markup for base (both fingerprints and the confirmation for a changed key). */
  function alertHTML(base) {
    const a = alerts.get(base); if (!a) return "";
    const kc = a.code === "key_changed";
    return `<div class="tt-box"><h2 id="ttTitle">${esc(T("title", "Trellis stopped talking to your sync server"))}</h2>
      <p>${esc(kc ? T("keyBody", "The server at {base} now identifies itself with a different key than the one this device trusts, and the old key didn't vouch for it. That happens when the server's key was replaced, or when someone is intercepting the connection.", { base }) : T("sigBody", "An answer from {base} wasn't signed by the key this device trusts, or was changed on the way. Trellis didn't use it. Someone on this network may be intercepting the connection: try another network, and tell the server's operator.", { base }))}</p>
      ${kc ? `<dl class="tt-fps"><dt>${esc(T("pinned", "Trusted key"))}</dt><dd class="mono" data-tt-fp="pinned">${esc(a.pinned.fp)}</dd><dt>${esc(T("seen", "Key the server shows now"))}</dt><dd class="mono" data-tt-fp="seen">${esc(a.seen.fp)}</dd></dl>
      <p class="muted">${esc(T("compare", "Trust the new key only if it matches the fingerprint on the server's admin page (/admin) or what its operator told you."))}</p>
      <label class="switch"><input type="checkbox" data-tt="confirm"><span>${esc(T("confirm", "I compared the new fingerprint and it matches"))}</span></label>` : ""}
      <div class="row-btns">${kc ? `<button type="button" class="btn danger" data-tt="trust" disabled>${esc(T("trust", "Trust the new key"))}</button>` : ""}<button type="button" class="btn" data-tt="later">${esc(kc ? T("notNow", "Keep blocking") : T("dismiss", "Close"))}</button></div></div>`;
  }
  /** Show (or redraw) the warning dialog #ttAlert for base and wire its buttons. */
  function showAlert(base) {
    if (!G.document || !document.body) return;
    let el = document.getElementById("ttAlert");
    if (!el) { el = document.createElement("div"); el.id = "ttAlert"; el.className = "tt-alert"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "ttTitle"); document.body.appendChild(el); }
    el.dataset.base = base; el.dataset.code = alerts.get(base).code; el.innerHTML = alertHTML(base);
    const cb = el.querySelector('[data-tt="confirm"]'), tr = /** @type {HTMLButtonElement | null} */ (el.querySelector('[data-tt="trust"]'));
    if (cb && tr) cb.addEventListener("change", () => { tr.disabled = !cb.checked; });
    if (tr) tr.addEventListener("click", async () => { if (!cb.checked) return; const ok = await trustNew(base).catch(() => false); if (ok) { if (typeof toast === "function") toast(T("trusted", "The new key is trusted. Syncing…")); if (typeof syncNow === "function") try { const pv = ((TrellisStorage.meta.get("sync", {}) || {}).provider); if (pv) syncNow(pv); } catch (e) { /* next sync */ } } else showAlert(base); });
    const later = el.querySelector('[data-tt="later"]'); if (later) later.addEventListener("click", () => { if (alerts.get(base) && alerts.get(base).code !== "key_changed") alerts.delete(base); hide(); });
    const f = el.querySelector("button:not([disabled]), input"); if (f) f.focus();
  }
  function hide() { const el = G.document && document.getElementById("ttAlert"); if (el) el.remove(); }
  /* ---------- Settings → Sync → Server identity ---------- */
  /** The fingerprint line shown next to a server address (also under "Allow insecure connections"). */
  function fpHTML(base) {
    const p = pin(base); if (!norm(base)) return "";
    return p ? `<p class="muted tt-fp" data-tt-pinned="${esc(p.fp)}">${esc(T("fpLine", "Server fingerprint: {fp}", { fp: p.fp }))}</p>`
      : `<p class="muted tt-fp" data-tt-pinned="">${esc(T("fpNone", "This server doesn't sign its answers yet (an older version), so this device can't check its identity."))}</p>`;
  }
  /** Settings → Sync → Server identity for the configured server: alert, fingerprint, how it was trusted, binding state. */
  function settingsHTML() {
    const c = (G.TrellisStorage && TrellisStorage.meta.get("w5dServer", {})) || {}; const base = norm(c.url);
    if (!base) return `<p class="muted tt-small">${esc(T("none", "Connect a Trellis Sync server to see its identity here."))}</p>`;
    const p = pin(base); const a = alerts.get(base);
    const th = c.token ? (readRec(BOUND)[base] || {}) : {}; const isDev = /^tdv_/.test(String(c.token || ""));
    const boundVal = isDev ? Object.values(th)[0] : null; // the credential's hash is the key; one credential per server
    const bind = !c.token ? "" : !isDev ? `<p class="px-msg tt-legacy" data-tt-legacy="token">${esc(T("legacyToken", "This device still signs in with the library's token. Anyone who copies it off the network can use it from anywhere. Trellis replaces it with a credential of this device's own, bound to this device's key, at the next sync."))}</p>`
      : boundVal === "conflict" ? `<p class="px-msg err" data-tt-legacy="conflict">${esc(T("conflict", "This device's credential is bound to a key this device no longer has. Remove this device from another one and pair it again."))}</p>`
      : boundVal ? `<p class="muted tt-small" data-tt-bound="1">${esc(T("bound", "This device's credential only works together with this device's key, so a copy of it is useless elsewhere."))}</p>`
      : `<p class="px-msg tt-legacy" data-tt-legacy="unbound">${esc(T("unbound", "This device's credential isn't bound to its key yet; that happens at the next sync."))}</p>`;
    return `${a ? `<p class="px-msg err" role="alert" data-tt-alert="${esc(a.code)}">${esc(msg(a.code))} <button type="button" class="btn sm" data-act="tt-show">${esc(T("details", "Details"))}</button></p>` : ""}
      ${fpHTML(base)}${p ? `<p class="muted tt-small">${esc(T("pinnedHow", "Trusted since {when} ({how}). Compare it with the fingerprint on the server's admin page; a different key stops syncing until you check it.", { when: new Date(p.pinnedAt).toLocaleDateString(), how: { "first-use": T("howFirst", "first connection"), pairing: T("howPair", "from the device that added this one"), rotation: T("howRot", "rotated by the server, signed by the old key"), trusted: T("howTrusted", "trusted by you after a key change") }[p.how] || p.how }))}</p>` : ""}${bind}`;
  }
  if (typeof ACT !== "undefined") ACT["tt-show"] = () => { const c = TrellisStorage.meta.get("w5dServer", {}) || {}; if (alerts.has(norm(c.url))) showAlert(norm(c.url)); };
  if (typeof addStyle === "function") addStyle(`.tt-alert{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px}.tt-box{max-width:min(560px,100%);max-height:100%;overflow:auto;background:var(--bg,#fff);color:var(--fg,#111);border:2px solid var(--danger,#b00020);border-radius:12px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.35)}.tt-fps{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:10px 0}.tt-fps dd{margin:0;font-size:15px;letter-spacing:.04em}.tt-small{font-size:12px}.tt-fp{margin:4px 0;font-size:12px}`);
  return { show: showAlert, hide, fpHTML, settingsHTML };
})();
