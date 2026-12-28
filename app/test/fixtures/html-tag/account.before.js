/* Fixture for app/test/html-tag.smoke.js (HT-42): js/sync/account.js as it was before its markup moved to the html tag
 * (hand-escaped template literals), with one change: its result is window.TrellisAccountBefore instead of the top-level
 * const TrellisAccount, so it can load in the same page after the current file. The test requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Hosted accounts: sign-up, sign-in, the account settings and organisations (prefix acct, strings acct.*; package p-accounts;
 * docs/saas.md; server routes in server/README.md "Hosted accounts", server/src/accounts.js and account-orgs.js).
 * Loads lazily (lazy, loaded by js/sync/devices.js Lazy.group("acct")), not at start-up: when the browser is idle. It does
 * nothing unless the page is served over http(s) by a Trellis Sync server in hosted mode (TRELLIS_SYNC_SAAS=1): it asks the
 * page's own origin GET /account/api/info once and, only when that says {saas: true}, adds Settings → Sync → Account and
 * acts on the links of the account e-mails (#trellis-verify=, #trellis-reset=, #trellis-invite=; the address is cleaned
 * at once). Everything goes to the same origin with the HttpOnly session cookie and the CSRF header the server hands out.
 * When the page's own origin is no such server (the app served elsewhere, or a native shell), it asks the sync server set
 * in Settings (META w5dServer.url) instead; that server answers only if it lists this app's origin in
 * TRELLIS_SYNC_SAAS_APP_ORIGINS ({bearer: true}). Then the session is a bearer token the server hands back on sign-in,
 * kept in sessionStorage for that server ("trellis-acct:" + address; gone when the tab closes or on sign-out) and sent as
 * "Authorization: Bearer" with the same CSRF header, never with cookies; passkeys only where info says {passkeys: true}.
 *  - Signed out: sign in (e-mail and passphrase, or a passkey), create an account (a verification link by e-mail; opening it
 *    asks for the passphrase again), forgot passphrase (a reset link).
 *  - Signed in: "Sync this device with my account" registers a device credential of its own (lib/device-auth.js through the
 *    "devices" Lazy group: random, or derived from the sync key with encryption on) at POST /account/api/devices and turns
 *    on the web page's Trellis Sync provider (META w5dServer, sync.provider "selfhosted-web"); the devices, passkeys,
 *    passphrase change, organisations (create, invite, roles, remove, transfer, delete), the export (ZIP) and the account
 *    deletion with its grace period (cancel while it waits).
 *  - Billing (server package p-billing, when /account/api/info says {billing: true}): a Plan part with the current plan,
 *    its renewal or grace date, upgrade buttons per plan and interval (POST /account/api/billing/checkout → the provider's
 *    checkout page) and "Manage billing" (POST …/portal); the same for the organisations the account owns. Coming back
 *    with #trellis-billing=done or =cancel shows a note and reloads (strings acct.bill*).
 * Registers: SETTINGS_SECTIONS acct (Sync, only in hosted mode); ACT acct-*, form:acct-*.
 * API: TrellisAccount = {info(), me(), probe(), hash(h), test}; test.go(url) leaves for the provider's page (a test replaces it).
 * Tests: test/p-accounts.smoke.js. */
"use strict";
window.TrellisAccountBefore = (() => {
  const T = LXP("acct.");
  const st = { base: "", info: null, me: null, loaded: false, busy: false, msg: null, devices: null, orgs: null, csrf: "", view: "signin", org: null };
  const test = { calls: 0, go: url => location.assign(url) };
  const web = /^https?:$/.test(location.protocol) && !(window.__TAURI__ || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()));
  const M = () => TrellisStorage.meta;
  const refresh = () => { try { if (window.refreshSettings && /^settings/.test(String(S.route || ""))) window.refreshSettings(); } catch (e) { /* not on Settings */ } };
  const say = (msg, kind) => { st.msg = msg ? { msg: String(msg), kind: kind || "ok" } : null; refresh(); };

  /**
   * The bearer session for the account server on another origin (st.base), kept in sessionStorage under "trellis-acct:" +
   * address: tok() reads it, tok(v) stores it, tok(null) forgets it. Storage that throws (private mode) just keeps nothing.
   */
  function tok(v) {
    const k = "trellis-acct:" + st.base;
    try { if (v === undefined) return sessionStorage.getItem(k) || ""; if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) { /* no storage */ }
    return v || "";
  }
  /** The public id of this page's cookie session (js/sync/server-trust.js names it on requests without a token, so a
   *  signed answer is for this session): sid(v) keeps it, sid(null) forgets it. */
  function sid(v) { try { const k = "trellis-sid:" + location.origin; if (v && /^[A-Za-z0-9_-]{22}$/.test(v)) localStorage.setItem(k, v); else if (v === null) localStorage.removeItem(k); } catch (e) { /* no storage */ } }
  /** One account API call (same origin with the cookie, or st.base with the bearer token; CSRF) → {status, json, blob}. */
  async function api(method, p, body, o = {}) {
    test.calls++;
    const h = { Accept: o.blob ? "application/zip" : "application/json" };
    if (body !== undefined) h["Content-Type"] = "application/json";
    if (st.csrf) h["X-Trellis-CSRF"] = st.csrf;
    if (o.pow) h["X-Trellis-Pow"] = o.pow;
    const b = st.base, t = b && tok(); if (t) h.Authorization = "Bearer " + t;
    let r; try { r = await fetch(b + "/account/api" + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), credentials: b ? "omit" : "same-origin", cache: "no-store" }); }
    catch (e) { return { status: 0, json: { error: T("offline", "The server can't be reached. Check your connection.") } }; }
    if (o.blob && r.ok) return { status: r.status, blob: await r.blob() };
    const json = SafeJSON.or(await r.text(), null, { maxBytes: 1048576, maxDepth: 8 }) || {};
    if (typeof json.csrf === "string") st.csrf = json.csrf;
    if (b && typeof json.session === "string" && /^tas_/.test(json.session)) tok(json.session);
    if (!b && typeof json.sessionId === "string") sid(json.sessionId); else if (!b && p === "/me" && r.status === 401) sid(null);
    // the server's abuse controls (TRELLIS_SYNC_ABUSE_POW) asked for a proof of work: solve it here (no third party) and send once more
    if (r.status === 401 && !o.pow && json.challenge && /^pow_(required|invalid)$/.test(json.code || "")) {
      try { await lzJS("security/pow-solve"); say(TrellisPow.label(), "ok"); return await api(method, p, body, Object.assign({}, o, { pow: await TrellisPow.solve(json.challenge.challenge, json.challenge.bits) })); }
      catch (e) { return { status: 401, json: { error: String((e && e.message) || e) } }; }
    }
    return { status: r.status, json };
  }
  const errOf = r => (r.json && r.json.error) || T("srvErr", "The server answered {status}.", { status: r.status });
  /** Ask the page's own server whether it runs hosted accounts (once) → info | null. */
  let probing = null;
  const probe = () => (probing = probing || probe1().catch(e => { probing = null; throw e; }));
  /** The sync server set in Settings (META w5dServer.url) when it can be another origin's account server: https, or http
   * on a loopback host; not this page's own origin → its address without a trailing slash, else "". */
  const remote = () => {
    const u = String((M().get("w5dServer", {}) || {}).url || "").trim().replace(/\/+$/, "");
    let x; try { x = new URL(u); } catch (e) { return ""; }
    const ok = x.protocol === "https:" || (x.protocol === "http:" && /^(localhost|[a-z0-9-]+\.localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(x.hostname));
    return ok && !x.pathname.replace(/\/+$/, "") && x.origin !== location.origin ? x.origin : "";
  };
  let shown = false;
  /** probe() once: GET /account/api/info on this page's origin, else on the configured sync server (bearer sessions); in
   * hosted mode add the Settings section (once), read the account, act on a link → info | null. */
  async function probe1() {
    let info = false;
    if (web) { st.base = ""; const r = await api("GET", "/info"); if (r.status === 200 && r.json && r.json.saas === true) info = r.json; }
    const far = !info && remote();
    if (far) { st.base = far; const r = await api("GET", "/info"); if (r.status === 200 && r.json && r.json.saas === true && r.json.bearer === true) info = r.json; else st.base = ""; }
    st.info = info;
    if (st.info) {
      if (!shown) {
        shown = true; SETTINGS_SECTIONS.push({ id: "acct", title: () => T("title", "Account"), html: sectionHTML });
        try { SETTINGS_CATEGORY_OF.acct = "sync"; } catch (e) { /* older settings layout */ }
        // inbound boundary (lib/inbound.js): the #hash as a route (hash() then allows only its exact trellis-… shapes)
        window.addEventListener("hashchange", e => { try { const h = TrellisInbound.route(new URL(e.newURL).hash); if (h) hash("#" + h); } catch (x) { /* not a URL */ } });
      }
      await loadMe(); hash((Lazy.list().find(g => g.id === "acct") || {}).h || location.hash);
    }
    return st.info || null;
  }
  // a new sync server address may be an account server on another origin: ask again (only while none was found)
  Hooks.on("w5dServer:url", () => { if (!st.info) setTimeout(() => { probing = null; probe().then(() => refresh()).catch(() => {}); }, 0); });
  /** Read the signed-in account (and its devices and organisations) → me | null. */
  async function loadMe() {
    const r = await api("GET", "/me");
    st.me = r.status === 200 ? r.json : null; st.loaded = true;
    if (st.me) {
      const [d, o, b] = await Promise.all([api("GET", "/devices"), api("GET", "/orgs"), st.info && st.info.billing ? api("GET", "/billing") : null]);
      st.devices = d.status === 200 ? d.json.devices : []; st.orgs = o.status === 200 ? o.json.orgs : [];
      st.bill = b && b.status === 200 ? b.json : null;
    }
    refresh(); return st.me;
  }

  /* ---------- the links of the account e-mails ---------- */
  /** Act on #trellis-verify= / #trellis-reset= / #trellis-invite= (the address is cleaned first) → the kind or "". */
  function hash(h) {
    const bm = /^#trellis-billing=(done|cancel)$/.exec(String(h || ""));
    if (bm) {
      try { const g = Lazy.list().find(x => x.id === "acct"); if (g) g.h = null; if (/trellis-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* keep going */ }
      say(bm[1] === "done" ? T("billDone", "Thank you. Your plan changes as soon as the payment is confirmed.") : T("billCancel", "Nothing was bought."), "ok"); openSettings();
      setTimeout(() => { loadMe(); }, bm[1] === "done" ? 2500 : 0); return "billing";
    }
    const m = /^#trellis-(verify|reset|invite)=([A-Za-z0-9_.-]{20,200})$/.exec(String(h || ""));
    if (!m) return "";
    try { const g = Lazy.list().find(x => x.id === "acct"); if (g) g.h = null; if (/trellis-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* keep going */ }
    const [, kind, token] = m;
    if (kind === "invite") { st.invite = token; if (st.me) acceptDialog(); else { st.view = "signin"; say(T("inviteSignIn", "Sign in or create an account to join the organisation."), "ok"); openSettings(); } return kind; }
    const title = kind === "verify" ? T("verifyTitle", "Finish creating your account") : T("resetTitle", "Choose a new passphrase");
    const help = kind === "verify" ? T("verifyHelp", "Type the passphrase you chose when you signed up.") : T("resetHelp", "At least 10 characters. Every browser signed in to your account is signed out.");
    openModal(`<form class="stack" data-form="acct-${kind}" autocomplete="on"><h2>${esc(title)}</h2><p class="muted">${esc(help)}</p><input type="hidden" name="token" value="${esc(token)}">${pwField("passphrase", kind === "verify" ? "current-password" : "new-password")}${kind === "reset" ? `<label class="switch"><input type="checkbox" name="all"><span>${esc(T("resetAll", "Also remove passkeys and sign out every device"))}<div class="sub">${esc(T("resetAllSub", "Choose this if someone else may have used your account. Your devices keep their data and must be added again."))}</div></span></label>` : ""}<p class="afa-err" role="alert" data-acct-err></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(T("go", "Continue"))}</button></div></form>`);
    return kind;
  }
  const openSettings = () => { try { if (window.openSettingsAt) window.openSettingsAt("acct"); else go("settings/sync"); } catch (e) { /* stay */ } };
  /** A passphrase input (name, autocomplete value, label). */
  const pwField = (name, ac, label) => `<label>${esc(label || T("pass", "Passphrase"))}<input class="ctl" type="password" name="${name}" autocomplete="${ac}" minlength="10" maxlength="1024" required></label>`;
  /** The e-mail input, prefilled with the address typed last on this page. */
  const emailField = () => `<label>${esc(T("email", "E-mail address"))}<input class="ctl" type="email" name="email" autocomplete="email" maxlength="254" required spellcheck="false" value="${esc(st.email || "")}"></label>`;
  const modalErr = (f, msg) => { const el = f.querySelector("[data-acct-err]"); if (el) el.textContent = msg; };
  /** A form field's value; the sign-in, sign-up and reset forms remember the address (re-renders keep it). */
  const val = (f, n) => { const v = String((f.elements[n] && f.elements[n].value) || ""); if (n === "email" && /^acct-(signin|signup|forgot)$/.test(f.dataset.form)) st.email = v.slice(0, 254); return v; };
  ACT["form:acct-verify"] = async f => {
    const r = await api("POST", "/verify", { token: val(f, "token"), passphrase: val(f, "passphrase") });
    if (r.status !== 201) return modalErr(f, errOf(r));
    closeModal(); toast(T("verified", "Your account is ready.")); await loadMe(); openSettings();
  };
  ACT["form:acct-reset"] = async f => {
    const r = await api("POST", "/reset", { token: val(f, "token"), passphrase: val(f, "passphrase") });
    if (r.status !== 200) return modalErr(f, errOf(r));
    closeModal(); st.view = "signin"; say(T("resetDone", "Your passphrase was changed. Sign in with it."));
  };
  /** The "Join an organisation" dialog of an invitation link (signed in). */
  function acceptDialog() {
    openModal(`<div class="stack"><h2>${esc(T("inviteTitle", "Join an organisation"))}</h2><p>${esc(T("inviteHelp", "You were invited to an organisation. Join it as {email}?", { email: st.me.email }))}</p><p class="afa-err" role="alert" data-acct-err></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="acct-accept">${esc(T("join", "Join"))}</button></div></div>`);
  }
  ACT["acct-accept"] = async el => {
    const r = await api("POST", "/orgs/accept", { token: st.invite || "" });
    if (r.status !== 200) { const box = el.closest(".stack").querySelector("[data-acct-err]"); if (box) box.textContent = errOf(r); return; }
    st.invite = null; closeModal(); toast(T("joined", "You joined {name}.", { name: r.json.org.name })); loadMe();
  };

  /* ---------- signed out ---------- */
  ACT["acct-view"] = el => { st.view = el.dataset.v; st.msg = null; refresh(); };
  ACT["form:acct-signin"] = async f => {
    const r = await api("POST", "/signin", { email: val(f, "email"), passphrase: val(f, "passphrase") });
    if (r.status !== 200) return say(r.status === 401 ? T("badSignin", "That e-mail address and passphrase don't match an account.") : errOf(r), "err");
    st.msg = null; await loadMe(); if (st.invite) acceptDialog();
  };
  ACT["form:acct-signup"] = async f => {
    if (val(f, "passphrase") !== val(f, "again")) return say(T("mismatch", "The two passphrases differ."), "err");
    const r = await api("POST", "/signup", { email: val(f, "email"), passphrase: val(f, "passphrase") });
    if (r.status !== 202) return say(errOf(r), "err");
    st.view = "signin"; say(T("checkMail", "Check your e-mail: open the link we sent to finish. It works for 24 hours."));
  };
  ACT["form:acct-forgot"] = async f => {
    const r = await api("POST", "/reset-request", { email: val(f, "email") });
    if (r.status !== 202) return say(errOf(r), "err");
    st.view = "signin"; say(T("resetSent", "If the address has an account, we sent a link to it."));
  };

  /* ---------- passkeys (WebAuthn) ---------- */
  const b64u = buf => { const a = new Uint8Array(buf); let s = ""; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
  const pkOk = () => !!(window.PublicKeyCredential && navigator.credentials) && !(st.info && st.info.passkeys === false);
  ACT["acct-pk-signin"] = async () => {
    if (!pkOk()) return say(T("noPk", "This browser can't use passkeys."), "err");
    const o = await api("POST", "/signin/passkey/options", {});
    if (o.status !== 200) return say(errOf(o), "err");
    const pk = Object.assign({}, o.json.publicKey, { challenge: unb64u(o.json.publicKey.challenge) });
    let c; try { c = await navigator.credentials.get({ publicKey: pk }); } catch (e) { return say(T("pkCancel", "No passkey was used."), "err"); }
    const resp = c.response;
    const r = await api("POST", "/signin/passkey", { credential: { id: c.id, rawId: b64u(c.rawId), type: c.type, response: { authenticatorData: b64u(resp.authenticatorData), clientDataJSON: b64u(resp.clientDataJSON), signature: b64u(resp.signature), userHandle: resp.userHandle ? b64u(resp.userHandle) : "" } } });
    if (r.status !== 200) return say(errOf(r), "err");
    st.msg = null; await loadMe(); if (st.invite) acceptDialog();
  };
  ACT["form:acct-pk-add"] = async f => {
    if (!pkOk()) return say(T("noPk", "This browser can't use passkeys."), "err");
    const o = await api("POST", "/passkeys/options", { passphrase: val(f, "passphrase") });
    if (o.status !== 200) return modalErr(f, errOf(o));
    const p = o.json.publicKey;
    const pk = Object.assign({}, p, { challenge: unb64u(p.challenge), user: Object.assign({}, p.user, { id: unb64u(p.user.id) }), excludeCredentials: (p.excludeCredentials || []).map(x => ({ type: x.type, id: unb64u(x.id) })) });
    let c; try { c = await navigator.credentials.create({ publicKey: pk }); } catch (e) { return modalErr(f, T("pkCancel", "No passkey was used.")); }
    const r = await api("POST", "/passkeys", { name: val(f, "name") || T("pkName", "Passkey"), credential: { id: c.id, rawId: b64u(c.rawId), type: c.type, response: { attestationObject: b64u(c.response.attestationObject), clientDataJSON: b64u(c.response.clientDataJSON) } } });
    if (r.status !== 201) return modalErr(f, errOf(r));
    closeModal(); toast(T("pkAdded", "Passkey added.")); loadMe();
  };
  ACT["acct-pk-add"] = () => openModal(`<form class="stack" data-form="acct-pk-add"><h2>${esc(T("pkAdd", "Add a passkey"))}</h2><label>${esc(T("pkLabel", "Name"))}<input class="ctl" name="name" maxlength="64" value="${esc(T("pkName", "Passkey"))}"></label>${pwField("passphrase", "current-password", T("passNow", "Your passphrase"))}<p class="afa-err" role="alert" data-acct-err></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(T("go", "Continue"))}</button></div></form>`);
  ACT["acct-pk-rm"] = async el => { if (!confirm(T("pkRmQ", "Remove this passkey?"))) return; const r = await api("DELETE", "/passkeys/" + encodeURIComponent(el.dataset.v), {}); if (r.status !== 200) return say(errOf(r), "err"); loadMe(); };

  /* ---------- this device, the account's devices ---------- */
  /** Whether this device already syncs with this server through a credential of its own. */
  const syncing = () => { const c = M().get("w5dServer", {}) || {}; return !!(c.deviceId && c.token && String(c.url || "").replace(/\/+$/, "") === (st.base || location.origin) && (M().get("sync", {}) || {}).provider === "selfhosted-web"); };
  ACT["acct-use"] = async () => {
    if (st.busy) return; st.busy = true; say(T("adding", "Adding this device…"));
    try {
      await Lazy.load("devices");
      const DA = TrellisDeviceAuth; const enc = SyncEnc.state();
      if (enc.on && !enc.unlocked) throw new Error(T("unlockFirst", "Unlock end-to-end encryption first."));
      const guid = DA.newGuid(); const id = await DA.publicId(guid);
      const cred = enc.on ? await DA.credential(guid, SyncEnc.ring.getKey(SyncEnc.ring.salt)) : DA.randomCredential();
      const name = String(M().get("deviceName", "") || defaultDeviceName() || "Browser").slice(0, 80);
      const r = await api("POST", "/devices", { id, credential: cred, name, platform: "web", account: (st.me || {}).id }); // the account shown (server: 409 account_changed)
      if (r.status !== 201) throw new Error(errOf(r));
      M().set("w5dServer", Object.assign({}, M().get("w5dServer", {}) || {}, { url: st.base || location.origin, token: cred, deviceId: id, devGuid: guid, devCred: null, removed: null, rekey: null, actSince: new Date().toISOString() }));
      M().patch("sync", { provider: "selfhosted-web" });
      st.busy = false; say(T("added", "This device syncs with your account now.")); loadMe();
      PX.syncConsent = true; pxRunSync(false);
    } catch (e) { st.busy = false; say((e && e.message) || String(e), "err"); }
  };
  ACT["acct-dev-rm"] = async el => { if (!confirm(T("devRmQ", "Remove this device from your account? It stops syncing."))) return; const r = await api("DELETE", "/devices/" + encodeURIComponent(el.dataset.v), {}); if (r.status !== 200) return say(errOf(r), "err"); loadMe(); };
  ACT["acct-signout"] = async () => { await api("POST", "/signout", {}); if (st.base) tok(null); else sid(null); st.me = null; st.csrf = ""; st.devices = st.orgs = null; st.view = "signin"; say(T("signedOut", "Signed out. This device keeps syncing until you remove it.")); };

  /* ---------- passphrase, export, deletion (each asks for the passphrase) ---------- */
  const STEP = {
    pass: { title: () => T("passChange", "Change passphrase"), extra: () => pwField("next", "new-password", T("passNew", "New passphrase")) },
    export: { title: () => T("export", "Download my data"), help: () => T("exportHelp", "A ZIP file with your account, devices, library, the spaces you created, your organisations and the audit entries about you.") },
    del: { title: () => T("del", "Delete my account"), help: () => T("delHelp", "Your library, devices and everything you stored are deleted for good after {days} days. Until then you can cancel. Transfer or delete the organisations you own first.", { days: (st.info && st.info.deleteGraceDays) || 7 }) },
  };
  ACT["acct-step"] = el => { const s = STEP[el.dataset.v]; openModal(`<form class="stack" data-form="acct-step" data-v="${esc(el.dataset.v)}"><h2>${esc(s.title())}</h2>${s.help ? `<p class="muted">${esc(s.help())}</p>` : ""}${pwField("passphrase", "current-password", T("passNow", "Your passphrase"))}${s.extra ? s.extra() : ""}<p class="afa-err" role="alert" data-acct-err></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn ${el.dataset.v === "del" ? "danger" : "primary"}">${esc(s.title())}</button></div></form>`); };
  ACT["form:acct-step"] = async f => {
    const k = f.dataset.v, pw = val(f, "passphrase");
    if (k === "pass") { const r = await api("POST", "/passphrase", { current: pw, passphrase: val(f, "next") }); if (r.status !== 200) return modalErr(f, errOf(r)); closeModal(); toast(T("passChanged", "Passphrase changed. Other browsers were signed out.")); return loadMe(); }
    if (k === "export") { const r = await api("POST", "/export", { passphrase: pw }, { blob: true }); if (!r.blob) return modalErr(f, errOf(r)); closeModal(); const ok = await saveDownload(`trellis-account-${new Date().toISOString().slice(0, 10)}.zip`, r.blob, "application/zip"); if (!ok) toast(T("saveFail", "The file couldn't be saved.")); return; }
    const r = await api("POST", "/delete", { passphrase: pw }); if (r.status !== 202) return modalErr(f, errOf(r));
    closeModal(); toast(T("delSet", "Your account will be deleted on {date}.", { date: String(r.json.deletion.purgeAt).slice(0, 10) })); loadMe();
  };
  ACT["acct-del-cancel"] = async () => { const r = await api("POST", "/delete/cancel", {}); if (r.status !== 200) return say(errOf(r), "err"); say(T("delCancelled", "The deletion was cancelled.")); loadMe(); };

  /* ---------- organisations ---------- */
  ACT["form:acct-org-new"] = async f => { const r = await api("POST", "/orgs", { name: val(f, "name") }); if (r.status !== 201) return say(errOf(r), "err"); f.reset(); loadMe(); };
  ACT["acct-org"] = async el => { const r = await api("GET", "/orgs/" + encodeURIComponent(el.dataset.v)); if (r.status !== 200) return say(errOf(r), "err"); st.org = r.json; orgDialog(); };
  const reOrg = async () => { const r = await api("GET", "/orgs/" + st.org.id); if (r.status === 200) { st.org = r.json; orgDialog(); } else { closeModal(); } loadMe(); };
  const ROLES = () => ({ owner: T("rOwner", "Owner"), admin: T("rAdmin", "Admin"), member: T("rMember", "Member") });
  /** The organisation dialog of st.org: seats, members (roles, remove, transfer), invitations, spaces; err shown under it. */
  function orgDialog(err) {
    const o = st.org, R = ROLES(), admin = o.myRole === "owner" || o.myRole === "admin", owner = o.myRole === "owner";
    const mem = o.members.map(m => `<li class="acct-row"><span>${esc(m.email)}${m.you ? ` <span class="muted">${esc(T("you", "(you)"))}</span>` : ""}</span><span class="muted">${esc(R[m.role] || m.role)}</span>${owner && m.role !== "owner" ? `<button type="button" class="btn sm" data-act="acct-role" data-v="${esc(m.id)}" data-r="${m.role === "admin" ? "member" : "admin"}">${esc(m.role === "admin" ? T("mkMember", "Make member") : T("mkAdmin", "Make admin"))}</button><button type="button" class="btn sm" data-act="acct-transfer" data-v="${esc(m.id)}">${esc(T("transfer", "Make owner"))}</button>` : ""}${(admin && m.role !== "owner" && !m.you) || (m.you && m.role !== "owner") ? `<button type="button" class="btn sm danger" data-act="acct-mrm" data-v="${esc(m.id)}">${esc(m.you ? T("leave", "Leave") : T("remove", "Remove"))}</button>` : ""}</li>`).join("");
    const inv = admin ? `<h3>${esc(T("invites", "Invitations"))}</h3><ul class="acct-list">${(o.invites || []).map(i => `<li class="acct-row"><span>${esc(i.email)}</span><span class="muted">${esc(R[i.role] || i.role)}</span><button type="button" class="btn sm" data-act="acct-irm" data-v="${esc(i.id)}">${esc(T("revoke", "Revoke"))}</button></li>`).join("") || `<li class="muted">${esc(T("noInvites", "No open invitations."))}</li>`}</ul>
      <form class="row-btns" data-form="acct-invite"><input class="ctl" type="email" name="email" maxlength="254" required placeholder="${esc(T("email", "E-mail address"))}" aria-label="${esc(T("email", "E-mail address"))}"><select class="ctl" name="role" aria-label="${esc(T("role", "Role"))}"><option value="member">${esc(R.member)}</option>${owner ? `<option value="admin">${esc(R.admin)}</option>` : ""}</select><button class="btn">${esc(T("invite", "Invite"))}</button></form>` : "";
    const sp = o.spaces.length ? `<h3>${esc(T("spaces", "Shared spaces"))}</h3><ul class="acct-list">${o.spaces.map(s => `<li>${esc(s.name || s.id)}</li>`).join("")}</ul>` : "";
    openModal(`<div class="stack acct-org"><h2>${esc(o.name)}</h2><p class="muted">${esc(T("seats", "{used} of {limit} seats used · plan {plan}", { used: o.seats.used, limit: o.seats.limit || "∞", plan: o.plan }))}</p><h3>${esc(T("members", "Members"))}</h3><ul class="acct-list">${mem}</ul>${inv}${sp}<p class="afa-err" role="alert" data-acct-err>${esc(err || "")}</p><div class="row-btns">${owner ? `<button type="button" class="btn danger" data-act="acct-org-del">${esc(T("orgDel", "Delete organisation"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button></div></div>`);
  }
  /** An organisation call (method, sub-path, body); an error shows in the dialog, success reloads it → answer | null. */
  const orgCall = async (method, sub, body) => { const r = await api(method, "/orgs/" + st.org.id + sub, body); if (r.status >= 300) { orgDialog(errOf(r)); return null; } await reOrg(); return r; };
  ACT["form:acct-invite"] = async f => { if (await orgCall("POST", "/invites", { email: val(f, "email"), role: val(f, "role") })) toast(T("invited", "Invitation sent.")); };
  ACT["acct-irm"] = el => orgCall("DELETE", "/invites/" + encodeURIComponent(el.dataset.v), {});
  ACT["acct-role"] = el => orgCall("PATCH", "/members/" + encodeURIComponent(el.dataset.v), { role: el.dataset.r });
  ACT["acct-mrm"] = el => { if (confirm(T("mrmQ", "Remove this member from the organisation?"))) orgCall("DELETE", "/members/" + encodeURIComponent(el.dataset.v), {}); };
  ACT["acct-transfer"] = el => { const pw = prompt(T("transferQ", "Make this member the owner? You become an admin. Type your passphrase to confirm.")); if (pw) orgCall("POST", "/transfer", { to: el.dataset.v, passphrase: pw }); };
  ACT["acct-org-del"] = async () => { const pw = prompt(T("orgDelQ", "Delete the organisation for everyone? Type your passphrase to confirm.")); if (!pw) return; const r = await api("DELETE", "/orgs/" + st.org.id, { passphrase: pw }); if (r.status !== 200) return orgDialog(errOf(r)); closeModal(); st.org = null; loadMe(); };

  /* ---------- the plan (server package p-billing) ---------- */
  /** Leave for the provider's checkout or portal page (an https link the server got from the provider). */
  async function billGo(p, body) {
    if (st.busy) return; st.busy = true;
    const r = await api("POST", "/billing/" + p, body); st.busy = false;
    if (r.status !== 200 || !/^https:\/\//.test(String(r.json.url || ""))) return say(errOf(r), "err");
    say(T("billLeaving", "Opening the payment page…")); test.go(r.json.url);
  }
  ACT["acct-buy"] = el => billGo("checkout", Object.assign({ plan: el.dataset.v, interval: el.dataset.i }, el.dataset.org ? { org: el.dataset.org } : {}));
  ACT["acct-portal"] = el => billGo("portal", el.dataset.org ? { org: el.dataset.org } : {});
  /** One payer's plan line and buttons: cur = {plan, status, currentPeriodEnd, cancelAtPeriodEnd, graceUntil, portal}. */
  function payerHTML(cur, kind, org) {
    const b = st.bill, names = {}; b.plans.forEach(p => { names[p.id] = p.name; });
    const date = d => String(d || "").slice(0, 10);
    const when = cur.graceUntil ? T("billGrace", "A payment failed: update your payment method by {date}, or the plan becomes Free.", { date: date(cur.graceUntil) })
      : cur.currentPeriodEnd ? (cur.cancelAtPeriodEnd ? T("billEnds", "Ends on {date}.", { date: date(cur.currentPeriodEnd) }) : T("billRenews", "Renews on {date}.", { date: date(cur.currentPeriodEnd) })) : "";
    const live = cur.status === "active" || cur.status === "trialing" || cur.status === "past_due" || cur.status === "unpaid";
    const IV = { month: T("billMonth", "monthly"), year: T("billYear", "yearly") };
    const buy = live ? "" : b.plans.filter(p => p.for === kind && p.id !== "free" && p.id !== cur.plan).map(p => p.intervals.map(i => `<button type="button" class="btn sm primary" data-act="acct-buy" data-v="${esc(p.id)}" data-i="${esc(i)}"${org ? ` data-org="${esc(org)}"` : ""}>${esc(T("billBuy", "{plan}, {interval}", { plan: p.name, interval: IV[i] || i }))}</button>`).join("")).join("");
    return `<p>${esc(T("billCurrent", "Plan: {plan}", { plan: names[cur.plan] || cur.plan }))}${cur.comp ? ` <span class="muted">${esc(T("billComp", "(given by the operator)"))}</span>` : ""}</p>${when ? `<p class="${cur.graceUntil ? "px-msg err" : "muted"}">${esc(when)}</p>` : ""}<div class="row-btns">${buy}${cur.portal ? `<button type="button" class="btn sm" data-act="acct-portal"${org ? ` data-org="${esc(org)}"` : ""}>${esc(T("billManage", "Manage billing"))}</button>` : ""}</div>`;
  }
  /** Settings → Account → Plan: the account's plan, then each organisation it owns (only when the server bills). */
  function billHTML() {
    const b = st.bill; if (!b) return "";
    const orgs = (b.orgs || []).map(o => `<h5>${esc(o.name)}</h5>${payerHTML(o, "org", o.id)}`).join("");
    return `<h4>${esc(T("billTitle", "Plan"))}</h4>${b.testMode ? `<p class="muted">${esc(T("billTest", "Test mode: no real payments."))}</p>` : ""}${payerHTML(b.account, "account", null)}${orgs}`;
  }

  /* ---------- Settings → Sync → Account ---------- */
  const msgHTML = () => (st.msg ? `<p class="px-msg ${st.msg.kind}" role="status" data-acct-msg>${esc(st.msg.msg)}</p>` : "");
  /** Settings → Account signed out: sign in (passphrase or passkey), create account, forgot passphrase. */
  function signedOutHTML() {
    const i = st.info || {}, v = st.view;
    const tabs = `<div class="row-btns">${["signin", "signup", "forgot"].filter(k => k !== "signup" || i.signup).map(k => `<button type="button" class="btn sm ${v === k ? "primary" : ""}" data-act="acct-view" data-v="${k}">${esc({ signin: T("signIn", "Sign in"), signup: T("signUp", "Create account"), forgot: T("forgot", "Forgot passphrase") }[k])}</button>`).join("")}</div>`;
    let form;
    if (v === "signup" && i.signup) form = `<form class="stack" data-form="acct-signup">${emailField()}${pwField("passphrase", "new-password")}${pwField("again", "new-password", T("passAgain", "Passphrase again"))}<p class="muted">${esc(T("signupHelp", "At least 10 characters; a few unusual words work well. We send a link to confirm the address."))}</p><button class="btn primary">${esc(T("signUp", "Create account"))}</button></form>`;
    else if (v === "forgot") form = `<form class="stack" data-form="acct-forgot">${emailField()}<button class="btn primary">${esc(T("sendLink", "Send a reset link"))}</button></form>`;
    else form = `<form class="stack" data-form="acct-signin">${emailField()}${pwField("passphrase", "current-password")}<div class="row-btns"><button class="btn primary">${esc(T("signIn", "Sign in"))}</button>${pkOk() ? `<button type="button" class="btn" data-act="acct-pk-signin">${esc(T("pkSignIn", "Sign in with a passkey"))}</button>` : ""}</div></form>`;
    return `<p class="muted">${esc(T("intro", "{name} keeps your library on its server. Sign in to sync this device.", { name: i.name || "Trellis" }))}</p>${tabs}${msgHTML()}${form}`;
  }
  /** Settings → Account signed in: deletion notice, this device, devices, passkeys, organisations, account actions. */
  function signedInHTML() {
    const a = st.me, lim = a.limits || {};
    const del = a.deletion ? `<div class="px-msg err" role="status"><b>${esc(T("delPending", "This account will be deleted on {date}.", { date: String(a.deletion.purgeAt).slice(0, 10) }))}</b> <button type="button" class="btn sm" data-act="acct-del-cancel">${esc(T("delCancel", "Cancel the deletion"))}</button></div>` : "";
    const use = syncing() ? `<p class="muted">${esc(T("thisSyncs", "This device syncs with your account."))}</p>` : `<button type="button" class="btn primary" data-act="acct-use" ${a.deletion ? "disabled" : ""}>${esc(T("use", "Sync this device with my account"))}</button>`;
    const devs = (st.devices || []).map(d => `<li class="acct-row"><span>${esc(d.name || d.id)}</span><span class="muted">${esc(d.lastSeenAt ? String(d.lastSeenAt).slice(0, 10) : "")}</span><button type="button" class="btn sm" data-act="acct-dev-rm" data-v="${esc(d.id)}">${esc(T("remove", "Remove"))}</button></li>`).join("") || `<li class="muted">${esc(T("noDevices", "No devices yet."))}</li>`;
    const pks = a.passkeys.map(p => `<li class="acct-row"><span>${esc(p.name)}</span><button type="button" class="btn sm" data-act="acct-pk-rm" data-v="${esc(p.id)}">${esc(T("remove", "Remove"))}</button></li>`).join("");
    const orgs = (st.orgs || []).map(o => `<li class="acct-row"><button type="button" class="linklike" data-act="acct-org" data-v="${esc(o.id)}">${esc(o.name)}</button><span class="muted">${esc(ROLES()[o.role] || o.role)}</span></li>`).join("");
    return `${del}${msgHTML()}<p>${esc(T("signedIn", "Signed in as {email}", { email: a.email }))} · <span class="muted">${esc(T("plan", "plan {plan}", { plan: a.plan }))}</span></p>${use}
      ${billHTML()}
      <h4>${esc(T("devices", "Devices ({n} of {max})", { n: (st.devices || []).length, max: lim.maxDevices || "∞" }))}</h4><ul class="acct-list">${devs}</ul>
      <h4>${esc(T("passkeys", "Passkeys"))}</h4><ul class="acct-list">${pks}</ul>${pkOk() ? `<button type="button" class="btn sm" data-act="acct-pk-add">${esc(T("pkAdd", "Add a passkey"))}</button>` : ""}
      <h4>${esc(T("orgs", "Organisations"))}</h4><ul class="acct-list">${orgs}</ul><form class="row-btns" data-form="acct-org-new"><input class="ctl" name="name" maxlength="80" required placeholder="${esc(T("orgName", "New organisation name"))}" aria-label="${esc(T("orgName", "New organisation name"))}"><button class="btn sm">${esc(T("orgNew", "Create"))}</button></form>
      <div class="row-btns"><button type="button" class="btn sm" data-act="acct-step" data-v="pass">${esc(T("passChange", "Change passphrase"))}</button><button type="button" class="btn sm" data-act="acct-step" data-v="export">${esc(T("export", "Download my data"))}</button><button type="button" class="btn sm" data-act="acct-signout">${esc(T("signOut", "Sign out"))}</button>${a.deletion ? "" : `<button type="button" class="btn sm danger" data-act="acct-step" data-v="del">${esc(T("del", "Delete my account"))}</button>`}</div>`;
  }
  /** The Settings section (Sync → Account). */
  function sectionHTML() {
    if (!st.loaded) return `<p class="muted">${esc(T("loading", "Loading…"))}</p>`;
    return `<div class="acct">${st.me ? signedInHTML() : signedOutHTML()}</div>`;
  }

  addStyle(`.acct-list{list-style:none;padding:0;margin:6px 0;display:flex;flex-direction:column;gap:4px}.acct-row{display:flex;gap:8px;align-items:center;padding:6px 10px;border:1px solid var(--line);border-radius:8px}.acct-row>span:first-child,.acct-row>.linklike{flex:1;min-width:0;overflow-wrap:anywhere}.acct .linklike{background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer;text-align:start}.acct h4{margin:14px 0 4px}`);
  // the confirmation link of the e-mail notifications address (any sync server, hosted accounts or not): the w5d-mail group
  // confirms it on the sync server this device uses (js/tasks/email-reminders-ui.js)
  { const g = Lazy.list().find(x => x.id === "acct"), vm = /^#trellis-vmail=(tmv_[A-Za-z0-9_-]{43})$/.exec(String((g && g.h) || location.hash));
    if (vm) { if (g) g.h = null; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* keep going */ } Lazy.use("w5d-mail", () => W5D.mailConfirm(vm[1])); } }
  probe().catch(e => console.warn("account:", e && e.message));
  return { info: () => st.info || null, me: () => st.me, probe, hash, test, _st: st };
})();
