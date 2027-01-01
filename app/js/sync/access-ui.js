/* What opens the library from outside (tokens, MCP secrets, secret addresses), what each one read, and how to stop it: the
 * "devices" Lazy group, drawn by js/sync/devices-ui.js in Settings → Sync → Devices (prefix acs, strings acs.*).
 * docs/ASSUMED-BREACH.md stages 1 to 3 and 5; server side: server/src/access-watch.js, server/README.md "Access secrets".
 *  - AccessUI.sentence(e): a notice of the activity log about a secret (made, a new network, a full copy, far more read than
 *    usual, paused, everything cut off), or "" for another kind; the sentence is built here from the entry's fields.
 *  - AccessUI.button(e): the notice's "Was this you?" way out: pause it, or for a paused one, open the list.
 *  - AccessUI.section(api, done): the list with Pause / Resume / Revoke and "Cut everything off", "" until loaded or on a
 *    server without it. api: devices-ui.js's request function; done(): redraw.
 * ACT: acs-act, acs-decoy, form:acs-decoy, acs-copy, acs-release, acs-cut, form:acs-cut, acs-out, acs-show. Tests: app/test/access-ui.smoke.js. */
"use strict";
const AccessUI = (() => {
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const T = LXP("acs.");
  const A = { list: null, paused: false, at: 0, api: null, done: () => {} };
  /** What each kind of secret is called. */
  const KIND = () => ({ api: T("kApi", "API token"), capture: T("kCapture", "capture token"), mcp: T("kMcp", "MCP address"), mcpkey: T("kMcp2", "MCP secret"), calendar: T("kCal", "calendar address"), contacts: T("kCon", "contacts address"), hook: T("kHook", "webhook address"), hookin: T("kHook", "webhook address"), slackin: T("kHook", "webhook address"), wshook: T("kHook", "webhook address"), decoy: T("kDecoy", "decoy"), email: T("kMail", "e-mail address") });
  const nameOf = (kind, name) => (name ? `“${String(name).slice(0, 80)}” (${KIND()[kind] || kind})` : KIND()[kind] || String(kind || ""));
  const size = b => (b >= 1048576 ? Math.round(b / 1048576) + " MB" : Math.max(1, Math.round((b || 0) / 1024)) + " KB");

  const SENTENCE = {
    "secret-made": v => T("made", "New access to your library: {what}, made by {by}.", v),
    "secret-net": v => T("net", "{what} was used from a network it was not used from before.", v),
    "secret-copy": v => T("copy", "{what} copied your whole library.", v),
    "secret-heavy": v => T("heavy", "{what} read far more than usual today ({mb} MB).", v),
    "secret-paused": v => T("paused", "{what} was paused after reading {mb} MB in an hour. Was this you?", v),
    "secret-cut": v => T("cut", "All outside access to your library was cut off by {by}.", v),
    "secret-decoy": v => T("decoy", "Someone tried your decoy {what}. They have read something they should not have: check where you keep secrets, and cut off access if in doubt.", v)
  };
  /** The sentence of a notice about a secret, "" for another kind. */
  const sentence = e => (e && Object.hasOwn(SENTENCE, e.kind) ? SENTENCE[e.kind]({ what: nameOf(e.secret, e.name), by: e.byName || T("someone", "another device"), mb: +e.mb || 0 }) : "");
  /** The notice's button: pause the secret, or open the list for a paused one. */
  const button = e => {
    if (!sentence(e) || e.kind === "secret-cut" || !e.secretId) return "";
    return e.kind === "secret-paused" || e.kind === "secret-decoy" ? html` <button type="button" class="btn sm" data-act="acs-show">${T("show", "Show access")}</button>`
      : html` <button type="button" class="btn sm" data-act="acs-act" data-k="${e.secret}" data-v="${e.secretId}" data-do="pause">${T("notYou", "Not you? Pause it")}</button>`;
  };

  /** Ask the server for the list, at most every 30 s unless forced. */
  async function load(force) {
    if (!A.api || (!force && Date.now() - A.at < 30000)) return;
    A.at = Date.now(); const r = await A.api("/v1/access");
    if (r.status === 200 && r.json && Array.isArray(r.json.secrets)) { A.list = r.json.secrets.filter(s => s && typeof s === "object"); A.paused = r.json.outgoingPaused === true; } else A.list = null;
    A.done();
  }
  /** A decoy in the list: marked as one, so that nobody uses it by mistake. */
  const decoyRow = s => html`<div class="dv-row" data-acs-id="${s.id}"><div class="dv-main"><b>${s.name || KIND().decoy}</b> <span class="chip">${T("isDecoy", "Decoy: opens nothing")}</span></div><button type="button" class="btn sm" data-act="acs-act" data-k="decoy" data-v="${s.id}" data-do="revoke" aria-label="${T("removeDecoy", "Remove the decoy") + ": " + (s.name || "")}">${T("remove", "Remove")}</button></div>`;
  /** The decoys, with "Make a decoy" and, after one was tried, a way to let an address of the owner's back in. */
  const decoys = () => { const own = A.list.filter(s => s.decoy); return html`<div class="lbl">${T("decoys", "Decoys")}</div><p class="muted dv-small">${T("decoysP", "A decoy looks like a token but opens nothing. Leave one where only a thief would look, such as an old script or a password note. If anyone tries it you are told at once, and tokens from that address are refused for a day.")}</p>
      ${own.length ? html`<div class="dv-list">${own.map(decoyRow)}</div>` : ""}<div class="fl-inline"><button type="button" class="btn sm" data-act="acs-decoy">${T("makeDecoy", "Make a decoy…")}</button>${own.length ? html`<button type="button" class="btn sm" data-act="acs-release">${T("release", "It was me: accept tokens again")}</button>` : ""}</div>`; };
  /** One secret of the list: its name, what it read and its buttons. */
  const row = s => html`<div class="dv-row" data-acs-id="${s.id}"><div class="dv-main"><b>${s.name || KIND()[s.kind] || s.kind}</b>${s.pausedAt ? html` <span class="chip on">${T("isPaused", "Paused")}</span>` : ""}<span class="muted dv-small">${[KIND()[s.kind] || s.kind,
    s.n ? T("used", "{n} requests, {size} read in 30 days", { n: s.n, size: size(s.b) }) : T("unused", "not used in 30 days"), s.f ? T("copies", "whole library copied {n} times", { n: s.f }) : "", (s.nets || []).length ? T("nets", "from {nets}", { nets: s.nets.map(x => x.net || x).slice(0, 3).join(", ") }) : "", s.expiresAt ? T("ends", "ends {when}", { when: new Date(s.expiresAt).toLocaleDateString() }) : T("endless", "never ends")].filter(Boolean).join(" · ")}</span></div>
    <button type="button" class="btn sm" data-act="acs-act" data-k="${s.kind}" data-v="${s.id}" data-do="${s.pausedAt ? "resume" : "pause"}">${s.pausedAt ? T("resume", "Resume") : T("pause", "Pause")}</button><button type="button" class="btn sm" data-act="acs-act" data-k="${s.kind}" data-v="${s.id}" data-do="revoke">${T("revoke", "Revoke")}</button></div>`;
  /** The list for Settings → Sync → Devices, with "Cut everything off"; "" until it is loaded. */
  function section(api, done) {
    A.api = api; A.done = done; load(false); if (!A.list) return "";
    return html`<div class="lbl" id="acsList">${T("title", "Access from outside")}</div><p class="muted dv-small">${T("intro", "Tokens and secret addresses that open this library without one of your devices, and what each one read.")}</p>
      <div class="dv-list">${A.list.some(s => !s.decoy) ? A.list.filter(s => !s.decoy).map(row) : html`<p class="muted">${T("none", "Nothing else can open this library.")}</p>`}</div>
      ${A.paused ? html`<p class="dv-small" role="status">${T("outPaused", "The server sends nothing out: webhooks and integrations are stopped.")} <button type="button" class="btn sm" data-act="acs-out">${T("outResume", "Let them run again")}</button></p>` : ""}
      <div class="fl-inline"><button type="button" class="btn sm danger" data-act="acs-cut">${T("cutOff", "Cut everything off…")}</button></div>${decoys()}`;
  }
  const failed = r => toast(T("err", "That didn't work ({status}).", { status: r.status || "offline" }));
  /** One POST, then the list again. */
  const post = async (path, body) => { const r = await A.api(path, { method: "POST", body }); if (r.status !== 200) failed(r); await load(true); return r; };

  ACT["acs-act"] = async el => {
    const { k, v, do: action } = el.dataset; if (action === "revoke" && k !== "decoy" && !confirm(T("revokeQ", "Revoke it? What uses it stops working for good."))) return;
    if (!A.api) { A.api = DevicesUI.request; }
    const r = await post(`/v1/access/${encodeURIComponent(k)}/${encodeURIComponent(v)}`, { action }); const note = el.closest(".dv-notice"); if (note && r.status === 200) { note.remove(); toast(T("pausedNow", "Paused. Resume or revoke it in Settings → Sync → Devices.")); }
  };
  ACT["acs-show"] = el => { const n = el.closest(".dv-notice"); if (n) n.remove(); go("settings/sync"); };
  ACT["acs-out"] = () => post("/v1/access/outgoing", {});
  ACT["acs-cut"] = () => openModal(String(html`<form class="dv-dlg" data-form="acs-cut"><h2>${T("cutTitle", "Cut everything off?")}</h2>
    <p>${T("cutBody", "Use this when someone may have got into your library. Every token and secret address stops working at once, and the server sends nothing to webhooks or integrations until you allow it again. Your tasks stay as they are.")}</p>
    <label class="switch"><input type="checkbox" name="devices" checked><span>${T("cutDevices", "Sign out my other devices too")}<div class="sub">${T("cutDevicesSub", "They keep their data and have to be added again.")}</div></span></label>
    <p class="muted dv-small">${T("cutKey", "What was already copied can't be taken back. If a device may be in other hands, also change the encryption key afterwards (Settings → Sync), so that it can't read anything new.")}</p>
    <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn danger">${T("cutGo", "Cut everything off")}</button></div></form>`));
  ACT["form:acs-cut"] = async f => {
    const r = await post("/v1/access/cut-off", { devices: f.devices.checked }); if (r.status !== 200) return; closeModal();
    const n = Object.values((r.json && r.json.revoked) || {}).reduce((a, b) => a + (+b || 0), 0); toast(T("cutDone", "Done: {n} tokens and addresses revoked, {d} devices signed out.", { n, d: (r.json && r.json.devices) || 0 }));
  };
  ACT["acs-release"] = async () => { const r = await post("/v1/access/decoys/release", {}); if (r.status === 200) toast(T("released", "Tokens are accepted from every address again.")); };
  ACT["acs-decoy"] = () => openModal(String(html`<form class="dv-dlg" data-form="acs-decoy"><h2>${T("decoyTitle", "Make a decoy")}</h2>
    <label class="lbl">${T("decoyWhere", "Where will you leave it?")}<input class="ctl" name="label" maxlength="100" required placeholder="${T("decoyEg", "Old backup script")}"></label>
    <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${T("decoyGo", "Make it")}</button></div></form>`));
  ACT["form:acs-decoy"] = async f => {
    const label = f.label.value.trim(); if (!label) { f.label.focus(); return; }
    const r = await post("/v1/access/decoys", { label }); if (r.status !== 200 || !r.json || typeof r.json.secret !== "string") return;
    openModal(String(html`<div class="dv-dlg"><h2>${T("decoyReady", "Your decoy")}</h2><p>${T("decoyCopy", "Copy it now: it is shown only this once. Put it where you said, and never use it yourself.")}</p>
      <input class="ctl" id="acsDecoy" readonly value="${r.json.secret}" aria-label="${T("decoyReady", "Your decoy")}"><div class="row-btns"><button type="button" class="btn" data-act="acs-copy">${T("copyIt", "Copy")}</button><button type="button" class="btn primary" data-act="close-modal">${T("doneBtn", "Done")}</button></div></div>`));
  };
  ACT["acs-copy"] = () => { const i = /** @type {HTMLInputElement} */ ($("#acsDecoy")); i.select(); navigator.clipboard.writeText(i.value).then(() => toast(T("copied", "Copied")), () => {}); };
  return { _A: A, sentence, button, section, kinds: Object.keys(SENTENCE) };
})();
