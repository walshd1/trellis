"use strict";
/**
 * The server administration page (package l-auth; src/admin.js serves it at /admin, /admin/app.js, /admin/app.css).
 *
 * Why a page the server serves and not a group inside the app: an administrator is a server operator, not a library; the
 * page must work whatever client (or none) a library uses, the single sign-on redirect has to land on the server's own
 * origin, and the session can then live in an HttpOnly, SameSite=Strict cookie the page's scripts never see (the app talks
 * to sync servers across origins with bearer tokens and never sends credentials, docs/SECURITY-MODEL.md "CORS abuse").
 * The page is plain HTML with one script and one style sheet from the same origin, under a CSP without inline script or
 * style (CSP below), built with textContent only (no HTML from data). It is English, like the server's other pages; the
 * app's Settings → Sync links to it.
 *
 * Views: bootstrap (the first administrator, with a library's setup key), sign-in (name and password, or single sign-on),
 * the second step (a passkey or security key, a TOTP code, or a recovery code), enrolment (TOTP: QR code, the secret as
 * text, confirm, the 10 recovery codes; or a passkey / security key), passkey enrolment required by the phishing-resistant
 * policy, and the console: Audit log (filters, chain check), Libraries (devices, tokens: revoke, remove, rotate the setup
 * key), Devices, Spaces, Sessions (how each was signed in, revoke), Availability (role, epoch, replication lag, promote a
 * standby; package n-ha), Account (administrators and their policy, passkeys:
 * add / rename / remove, the server-wide "require phishing-resistant MFA" switch, new recovery codes, a new
 * authenticator, sign out). A session opened with a recovery code under that policy shows only the Account tab, under a
 * warning banner (package m-webauthn). Passkeys use navigator.credentials with byte fields sent as base64url.
 * Hosted-service consoles, shown when GET /admin/api/features says the feature is on: Accounts (list and search by e-mail,
 * open one, schedule or cancel its deletion, comp a plan; package p-accounts), Billing (test-mode banner, plans, webhook
 * counters, every payer's subscription, comps; package p-billing), Abuse (statistics, bans: add / lift, reports: dismiss /
 * unpublish) and Status (post an incident or maintenance, update, resolve, delete; package p-edge). They call the same
 * admin API as scripts do and build every node with textContent.
 * On a control node (features: cluster; package o-scale) the Cluster tab: leader and map version, the nodes with their
 * state, health, library count, load and weight, and the cluster API's actions (set a weight, drain, mark down, make
 * active, remove, a node's audit log, rebalance, move libraries by prefix, add a node, cancel a queued move), the
 * destructive ones after a confirmation; the control node audits each under the administrator.
 */

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'";

const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
<title>Trellis server administration</title><link rel="stylesheet" href="/admin/app.css"></head>
<body><header><h1>Trellis server administration</h1><span id="who"></span></header>
<main id="main" aria-live="polite"><p>Loading…</p></main>
<script src="/admin/app.js"></script></body></html>
`;

const CSS = `:root{color-scheme:light dark;--bg:#fff;--fg:#1d1d1f;--mute:#6b6b70;--line:#d9d9de;--acc:#2f6f4e;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--fg:#ececf0;--mute:#a0a0a8;--line:#3a3a40;--acc:#7cc59c;--bad:#ff8a80}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}
h1{font-size:18px;margin:0}h2{font-size:16px;margin:18px 0 8px}main{max-width:1000px;margin:0 auto;padding:16px}
form{display:grid;gap:10px;max-width:420px}label{display:grid;gap:4px;font-weight:600}input,select{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit}
button{font:inherit;padding:7px 12px;border-radius:6px;border:1px solid var(--acc);background:var(--acc);color:var(--bg);cursor:pointer}
button.ghost{background:transparent;color:var(--acc)}button.danger{border-color:var(--bad);background:transparent;color:var(--bad)}
.err{color:var(--bad)}.mute{color:var(--mute)}.ok{color:var(--acc)}nav{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
nav button[aria-selected=true]{outline:2px solid var(--fg)}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:5px 6px;border-bottom:1px solid var(--line);vertical-align:top;word-break:break-word}
code,.codes{font-family:ui-monospace,monospace}.codes{display:grid;grid-template-columns:repeat(2,max-content);gap:4px 24px;padding:10px;border:1px dashed var(--line);border-radius:6px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.qr{background:#fff;padding:8px;display:inline-block;border-radius:6px}
.banner{border:2px solid var(--bad);color:var(--bad);border-radius:6px;padding:10px 12px;margin-bottom:12px;font-weight:600}
`;

const JS = `"use strict";
(() => {
  const main = document.getElementById("main"), who = document.getElementById("who");
  let csrf = "", tab = "audit";
  /** Make an element: el("p", {class: "x"}, "text", child …); strings become text nodes (never HTML). */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v); }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }
  const show = (...nodes) => { main.replaceChildren(...nodes); const f = main.querySelector("input"); if (f) f.focus(); };
  /** Call the admin API (JSON; the CSRF header on writes) → the answer's JSON; throws Error(message) with .status, .code. */
  async function api(method, path, body) {
    const h = {}; if (body !== undefined) h["Content-Type"] = "application/json"; if (method !== "GET" && csrf) h["X-Trellis-CSRF"] = csrf;
    const r = await fetch("/admin/api/" + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
    const j = await r.json().catch(() => ({}));
    if (j && j.csrf) csrf = j.csrf;
    if (!r.ok) { const e = new Error(j.error || ("error " + r.status)); e.status = r.status; e.code = j.code; throw e; }
    return j;
  }
  const errBox = () => el("p", { class: "err", role: "alert" });
  /** A form whose submit runs fn(values); errors show in the form. */
  function form(fields, submit, fn, extra) {
    const err = errBox();
    const inputs = fields.map(f => el("input", { name: f.name, type: f.type || "text", autocomplete: f.ac || "off", inputmode: f.mode || null, required: f.optional ? null : true, "aria-label": f.label }));
    const f = el("form", { onsubmit: async ev => { ev.preventDefault(); err.textContent = ""; const v = {}; inputs.forEach(i => v[i.name] = i.value); try { await fn(v); } catch (e) { err.textContent = e.message; } } },
      fields.map((x, i) => el("label", {}, x.label, inputs[i])), el("button", { type: "submit" }, submit), err, extra || null);
    return f;
  }
  function recoveryList(codes) {
    return el("div", {}, el("h2", {}, "Recovery codes"), el("p", {}, "Each code signs you in once if you lose your authenticator. Keep them somewhere safe: they are shown only now."),
      el("div", { class: "codes", "data-test": "recovery-codes" }, codes.map(c => el("code", {}, c))));
  }

  /* ---------- passkeys (WebAuthn): the server sends options with base64url bytes; answers go back the same way ---------- */
  const fromB64u = s => { const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  const toB64u = buf => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, ""); };
  const pkSupported = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  const credList = l => (l || []).map(c => Object.assign({}, c, { id: fromB64u(c.id) }));
  /** Make a passkey with the server's creation options → the credential as JSON. */
  async function pkCreate(o) {
    const c = await navigator.credentials.create({ publicKey: Object.assign({}, o, { challenge: fromB64u(o.challenge), user: Object.assign({}, o.user, { id: fromB64u(o.user.id) }), excludeCredentials: credList(o.excludeCredentials) }) });
    const r = c.response;
    return { id: c.id, rawId: toB64u(c.rawId), type: c.type, response: { clientDataJSON: toB64u(r.clientDataJSON), attestationObject: toB64u(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] } };
  }
  /** Sign the server's challenge with one of this administrator's passkeys → the assertion as JSON. */
  async function pkGet(o) {
    const c = await navigator.credentials.get({ publicKey: Object.assign({}, o, { challenge: fromB64u(o.challenge), allowCredentials: credList(o.allowCredentials) }) });
    const r = c.response;
    return { id: c.id, rawId: toB64u(c.rawId), type: c.type, response: { clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.authenticatorData), signature: toB64u(r.signature), userHandle: r.userHandle ? toB64u(r.userHandle) : null } };
  }
  /** Register a new passkey named name (body: a step-up {code} / {assertion} for a full session) → the server's answer. */
  async function pkRegister(name, body) {
    const o = await api("POST", "webauthn/register/options", body || {});
    return api("POST", "webauthn/register/verify", { name, credential: await pkCreate(o.publicKey) });
  }
  /** Step two with a passkey (also leaves a recovery session) → the server's answer. */
  async function pkSignIn() { const o = await api("POST", "webauthn/auth/options", {}); return api("POST", "login/passkey", { credential: await pkGet(o.publicKey) }); }
  /** A full session confirms a change with a current second factor: a passkey when there is one, else a TOTP code. */
  async function stepUp(s) {
    if (s.session.passkeys) { const o = await api("POST", "webauthn/auth/options", {}); return { assertion: await pkGet(o.publicKey) }; }
    if (!s.session.totp) return {};
    const code = prompt("Type a current code from your authenticator app"); if (!code) throw new Error("Cancelled.");
    return { code };
  }
  const AMR = { pwd: "password", oidc: "single sign-on", otp: "authenticator code", hwk: "security key", swk: "passkey", rec: "recovery code", mfa: "provider MFA" };
  const amrText = a => (a || []).map(x => AMR[x] || x).join(" + ");

  async function start() {
    let s; try { s = await api("GET", "state"); } catch (e) { return show(el("p", { class: "err" }, e.message)); }
    if (s.session && s.session.csrf) csrf = s.session.csrf;
    who.textContent = s.session ? s.session.name + (s.session.amr && s.session.amr.length ? " (" + amrText(s.session.amr) + ")" : "") : "";
    if (s.session && (s.session.stage === "full" || s.session.stage === "recovery")) return consoleView(s);
    if (s.session && s.session.stage === "mfa") return mfaView(s);
    if (s.session && s.session.stage === "enrol") return enrolView();
    if (s.session && s.session.stage === "pkenrol") return pkEnrolView(s, true);
    if (s.bootstrap) return bootstrapView();
    return loginView(s);
  }
  /** Add a passkey: required by the policy (required: after password + code), or chosen at first enrolment. */
  function pkEnrolView(s, required) {
    const err = errBox();
    const name = el("input", { name: "pkname", "aria-label": "Name for this key", value: "Security key", autocomplete: "off" });
    show(el("h2", {}, required ? "Add a passkey or security key" : "Use a passkey or security key"),
      el("p", {}, required ? "This server requires a phishing-resistant second factor for administrators. Add a passkey (this device's screen lock, a phone) or a security key now; you will use it to sign in from now on." : "Sign in with a passkey or security key instead of codes: it cannot be phished. Add a second key later under Account, so losing one does not lock you out."),
      pkSupported() ? null : el("p", { class: "err" }, "This browser cannot use passkeys here (it needs a secure page: https, or localhost)."),
      el("label", {}, "Name for this key", name),
      el("p", {}, el("button", { type: "button", "data-test": "pk-enrol", onclick: async () => {
        err.textContent = "";
        try { const r = await pkRegister(name.value); if (r.recoveryCodes) return show(el("p", { class: "ok" }, "Your passkey is set up."), recoveryList(r.recoveryCodes), el("p", {}, el("button", { type: "button", onclick: start }, "I have saved them, continue"))); start(); }
        catch (e) { err.textContent = e.message; }
      } }, "Add passkey")), err,
      el("p", {}, el("button", { type: "button", class: "ghost", onclick: required ? signOut : () => enrolView() }, required ? "Cancel" : "Use an authenticator app instead")));
  }
  function bootstrapView() {
    show(el("h2", {}, "Create the first administrator"),
      el("p", {}, "No administrator exists yet. Prove you run this server with a library's setup key (the configured token, or a rotated tsk_ key), then choose a name and password. You will set up an authenticator app next; after that the setup key no longer administers the server."),
      form([{ name: "setupKey", label: "Setup key", type: "password" }, { name: "name", label: "Administrator name", ac: "username" }, { name: "password", label: "Password (10 characters or more)", type: "password", ac: "new-password" }], "Create administrator",
        async v => { await api("POST", "bootstrap", v); start(); }));
  }
  function loginView(s) {
    show(el("h2", {}, "Sign in"),
      form([{ name: "name", label: "Name", ac: "username" }, { name: "password", label: "Password", type: "password", ac: "current-password" }], "Next", async v => { await api("POST", "login", v); start(); },
        s.oidc ? el("p", {}, el("a", { href: "/admin/oidc/start" }, "Sign in with single sign-on")) : null));
  }
  function mfaView(s) {
    const S = (s && s.session) || {};
    let mode = S.passkeys ? "passkey" : S.totp ? "code" : "recovery"; // "passkey" | "code" | "recovery"
    const modes = [S.passkeys ? ["passkey", "Use a passkey or security key"] : null, S.totp && S.totpAllowed !== false ? ["code", "Use the authenticator app instead"] : null, ["recovery", "Use a recovery code instead"]].filter(Boolean);
    const verified = r => { if (r.recoveryLeft != null) alert(r.recoveryLeft + " recovery codes left. Make new ones under Account soon."); start(); };
    function draw() {
      const others = modes.filter(m => m[0] !== mode).map(m => el("button", { type: "button", class: "ghost", onclick: () => { mode = m[0]; draw(); } }, m[1]));
      const err = errBox();
      const what = mode === "passkey"
        ? el("div", {}, el("p", {}, "Use your passkey or security key."), el("p", {}, el("button", { type: "button", "data-test": "pk-signin", onclick: async () => { err.textContent = ""; try { verified(await pkSignIn()); } catch (e) { err.textContent = e.message; } } }, "Use passkey")), err, el("div", { class: "row" }, others))
        : form([mode === "recovery" ? { name: "recovery", label: "Recovery code" } : { name: "code", label: "Code", mode: "numeric", ac: "one-time-code" }], "Verify", async v => verified(await api("POST", "login/mfa", v)), el("div", { class: "row" }, others));
      const note = mode === "recovery" ? (S.phishingResistant ? "Type one of your recovery codes. It works only once. Because this server requires a passkey, a recovery code opens only your Account settings: add a new passkey or remove the lost one there." : "Type one of your recovery codes. It works only once.") : mode === "code" ? "Type the 6-digit code from your authenticator app." : "";
      show(el("h2", {}, "Two-step verification"), note ? el("p", {}, note) : null,
        S.totp && S.totpAllowed === false && mode !== "recovery" ? el("p", { class: "mute" }, "Authenticator app codes are turned off for you: this server requires a passkey or security key.") : null,
        what, el("p", {}, el("button", { type: "button", class: "ghost", onclick: signOut }, "Cancel")));
    }
    draw();
  }
  /** TOTP enrolment: the first one (replacing unset), or a new authenticator from the Account tab (replacing: the state). */
  async function enrolView(replacing) {
    let t; try { t = await api("POST", "totp/new", replacing ? await stepUp(replacing) : {}); } catch (e) { return show(el("p", { class: "err" }, e.message)); }
    const qr = t.qr ? el("img", { class: "qr", alt: "QR code for the authenticator app", src: "data:image/svg+xml;base64," + btoa(t.qr) }) : null;
    show(el("h2", {}, "Set up your authenticator app"),
      el("p", {}, "Scan the QR code with an authenticator app (any app for time-based codes), or type the key by hand. Then type the code it shows."),
      qr, el("p", {}, "Key: ", el("code", { "data-test": "totp-secret" }, t.secret)),
      form([{ name: "code", label: "Code from the app", mode: "numeric", ac: "one-time-code" }], "Confirm", async v => {
        const r = await api("POST", "totp/confirm", v);
        show(el("p", { class: "ok" }, "Your authenticator app is set up."), recoveryList(r.recoveryCodes), el("p", {}, el("button", { type: "button", onclick: start }, "I have saved them, continue")));
      }), replacing ? null : el("p", {}, el("button", { type: "button", class: "ghost", "data-test": "use-passkey", onclick: () => pkEnrolView(null, false) }, "Use a passkey or security key instead")),
      el("p", {}, el("button", { type: "button", class: "ghost", onclick: replacing ? start : signOut }, "Cancel")));
  }
  async function signOut() { try { await api("POST", "logout", {}); } catch (e) { /* signed out anyway */ } csrf = ""; tab = "audit"; feats = null; start(); }

  /* ---------- the console ---------- */
  const TABS = [["audit", "Audit log"], ["libraries", "Libraries"], ["devices", "Devices"], ["spaces", "Spaces"], ["sessions", "Sessions"], ["ha", "Availability"], ["account", "Account"]];
  let feats = null; // GET features: which optional consoles this server has (hosted accounts, billing, abuse, status page, cluster)
  /** The tabs this server offers: the fixed ones plus Accounts, Billing, Abuse, Status and (on a control node) Cluster when
   * their feature is on. */
  function tabsOf() {
    const f = feats || {}; const out = TABS.slice(0, -1);
    if (f.accounts) out.push(["accounts", "Accounts"]);
    if (f.billing) out.push(["billing", "Billing"]);
    if (f.abuse || f.reports) out.push(["abuse", "Abuse"]);
    if (f.status) out.push(["status", "Status"]);
    if (f.cluster) out.push(["cluster", "Cluster"]);
    return out.concat([TABS[TABS.length - 1]]);
  }
  function consoleView(s) {
    const limited = s.session.stage === "recovery"; // break-glass: a recovery code under the phishing-resistant policy
    if (!feats && !limited) { api("GET", "features").then(f => { feats = f; }, () => { feats = {}; }).then(() => consoleView(s)); return; }
    const body = el("div", { id: "tab" });
    if (limited) tab = "account";
    const nav = el("nav", { role: "tablist" }, tabsOf().filter(([k]) => !limited || k === "account").map(([k, label]) => el("button", { type: "button", class: "ghost", role: "tab", "aria-selected": String(k === tab), "data-tab": k, onclick: () => { tab = k; consoleView(s); } }, label)));
    const banner = limited ? el("div", { class: "banner", role: "alert", "data-test": "recovery-banner" }, "You signed in with a recovery code, bypassing the passkey this server requires. This was recorded in the audit log. Only your Account settings work now: add a new passkey or security key (or remove the lost one), then sign in with it to open the console.") : null;
    // the server's identity fingerprint (docs/SECURITY-MODEL.md 5h): what a device shows when it pins this server, for
    // comparing out of band; devices still signing in with a bare token are listed as "not bound" on the Devices tab
    const fp = feats && feats.serverKey ? el("p", { class: "mute", "data-test": "server-fingerprint" }, "Server identity fingerprint: ", el("code", {}, feats.serverKey.fingerprint), " (key " + feats.serverKey.kid + "; device proofs: " + feats.serverKey.proofPolicy + "). Devices show the same fingerprint in Settings → Sync and when pairing; compare it there.") : null;
    show(...[banner, fp, nav, body].filter(Boolean));
    const run = { audit: auditTab, libraries: librariesTab, devices: devicesTab, spaces: spacesTab, sessions: sessionsTab, ha: haTab, account: accountTab, accounts: accountsTab, billing: billingTab, abuse: abuseTab, status: statusTab, cluster: clusterTab }[tab] || auditTab;
    run(body, s).catch(e => { if (e.status === 401 || e.code === "mfa_required" || e.code === "enrol_required") return start(); body.replaceChildren(el("p", { class: "err" }, e.message)); });
  }
  const when = t => t ? new Date(t).toLocaleString() : "";
  const table = (head, rows) => el("table", {}, el("thead", {}, el("tr", {}, head.map(h => el("th", {}, h)))), el("tbody", {}, rows));
  async function auditTab(body) {
    const action = el("input", { "aria-label": "Action starts with", placeholder: "action, e.g. admin." }), actor = el("input", { "aria-label": "Actor contains", placeholder: "actor" });
    const result = el("select", { "aria-label": "Result" }, el("option", { value: "" }, "any result"), el("option", { value: "ok" }, "ok"), el("option", { value: "fail" }, "fail"));
    const out = el("div"), chk = el("p", { "data-test": "audit-verify" });
    async function load() {
      const qs = new URLSearchParams(); if (action.value) qs.set("action", action.value); if (actor.value) qs.set("actor", actor.value); if (result.value) qs.set("result", result.value);
      const r = await api("GET", "audit?" + qs);
      out.replaceChildren(table(["#", "Time", "Action", "Actor", "Network", "Target", "Result"], r.entries.map(e => el("tr", { "data-test": "audit-row" }, el("td", {}, e.seq || ""), el("td", {}, when(e.t)), el("td", {}, e.event), el("td", {}, e.actor || ""), el("td", {}, e.ip || ""), el("td", {}, e.target || e.kind || ""), el("td", { class: e.result === "fail" ? "err" : "" }, e.result || "")))));
    }
    async function verify() { const r = await api("GET", "audit/verify"); chk.className = r.ok ? "ok" : "err"; chk.textContent = r.ok ? "Chain intact: " + r.entries + " entries checked." : "Chain broken: " + r.errors.map(x => x.file + ":" + x.line + " " + x.problem).join("; "); }
    body.replaceChildren(el("div", { class: "row" }, action, actor, result, el("button", { type: "button", onclick: load }, "Filter"), el("button", { type: "button", class: "ghost", onclick: verify }, "Check the chain")), chk, out);
    await load();
  }
  async function librariesTab(body) {
    const r = await api("GET", "libraries");
    const detail = el("div");
    body.replaceChildren(table(["Library", "Devices", "Tokens", "Setup key", "Last seen", ""], r.libraries.map(l => el("tr", {}, el("td", {}, el("code", {}, l.id)), el("td", {}, l.devices), el("td", {}, l.tokens), el("td", {}, l.retired ? "rotated" : "configured token"), el("td", {}, when(l.lastSeenAt)), el("td", {}, el("button", { type: "button", class: "ghost", onclick: () => libDetail(l.ns, detail) }, "Open"))))), detail);
  }
  async function libDetail(ns, box) {
    const l = await api("GET", "libraries/" + ns);
    const keyOut = el("p");
    const rotate = el("button", { type: "button", class: "danger", onclick: async () => {
      if (!confirm("Make a new setup key? Every device still signing in with the configured token is signed out; devices with their own credential keep working.")) return;
      const k = await api("POST", "libraries/" + ns + "/setup-key", { confirm: true }); keyOut.replaceChildren("New setup key (shown once): ", el("code", {}, k.key));
    } }, "Rotate the setup key");
    box.replaceChildren(el("h2", {}, "Library ", el("code", {}, l.id)),
      el("h2", {}, "Devices"), table(["Name", "Platform", "Added", "Last seen", "Network", ""], l.devices.map(d => el("tr", {}, el("td", {}, d.name), el("td", {}, d.platform), el("td", {}, when(d.createdAt)), el("td", {}, when(d.lastSeenAt)), el("td", {}, d.lastIp || ""),
        el("td", {}, el("button", { type: "button", class: "danger", onclick: async () => { if (!confirm("Remove " + d.name + "? It is signed out at once.")) return; await api("DELETE", "libraries/" + ns + "/devices/" + d.id); libDetail(ns, box); } }, "Remove"))))),
      el("h2", {}, "Tokens and secret addresses"), table(["Kind", "Label", "Created", "Expires", "Last used", ""], l.tokens.map(t => el("tr", {}, el("td", {}, t.kind), el("td", {}, t.label || ""), el("td", {}, when(t.createdAt)), el("td", {}, t.expiresAt ? when(t.expiresAt) : ""), el("td", {}, t.lastUsedAt ? when(t.lastUsedAt) : ""),
        el("td", {}, el("button", { type: "button", class: "danger", onclick: async () => { if (!confirm("Revoke this " + t.kind + " token?")) return; await api("DELETE", "libraries/" + ns + "/tokens/" + t.kind + "/" + t.id); libDetail(ns, box); } }, "Revoke"))))),
      el("h2", {}, "Setup key"), el("p", { class: "mute" }, "The setup key is for adding a library's first device. Rotating it retires the configured token."), rotate, keyOut);
  }
  async function devicesTab(body) {
    const r = await api("GET", "devices");
    const legacy = r.devices.filter(d => !d.bound).length;
    body.replaceChildren(legacy ? el("p", { class: "mute", "data-test": "legacy-devices" }, legacy + " device(s) still sign in with a bare token (not bound to a device key): a token copied off the network would work for them. They bind themselves at their next sync once they run the current app; remove and pair again any that don't.") : "",
      table(["Library", "Name", "Platform", "How added", "Last seen", "Network", "Device key"], r.devices.map(d => el("tr", {}, el("td", {}, el("code", {}, d.library)), el("td", {}, d.name), el("td", {}, d.platform), el("td", {}, d.how), el("td", {}, when(d.lastSeenAt)), el("td", {}, d.lastIp || ""), el("td", { class: d.bound ? "" : "err" }, d.bound ? "bound" : "not bound")))));
  }
  async function spacesTab(body) {
    const r = await api("GET", "spaces");
    if (!r.enabled) return body.replaceChildren(el("p", { class: "mute" }, "Shared spaces are off on this server (TRELLIS_SYNC_SPACES)."));
    body.replaceChildren(el("p", { class: "mute" }, "Members are managed by each space's owner and admins in the app."), table(["Space", "Name", "Encrypted", "Members", "Pending", "Created by"], r.spaces.map(x => el("tr", {}, el("td", {}, el("code", {}, x.id.slice(0, 10))), el("td", {}, x.name), el("td", {}, x.e2e ? "yes" : "no"), el("td", {}, x.members), el("td", {}, x.pending), el("td", {}, el("code", {}, x.creator))))));
  }
  /** The Availability tab (package n-ha): this server's role and epoch, replication lag on a standby, the change feed on a
   * primary, the peer check, alerts, and on a standby or a fenced server the Promote button (confirmed twice). */
  async function haTab(body) {
    const h = await api("GET", "ha");
    const rows = [["Role", h.role], ["Epoch", h.epoch], ["Promoted", h.promotedAt ? when(h.promotedAt) : "never"]];
    if (h.fenced) rows.push(["Fenced", when(h.fenced.at) + " (" + (h.fenced.reason || "") + ")"]);
    if (h.replica) rows.push(["Replicating from", h.replica.from || ""], ["Lag (changes)", h.replica.lagChanges == null ? "unknown" : h.replica.lagChanges], ["Lag (seconds)", h.replica.lagSeconds == null ? "unknown" : h.replica.lagSeconds], ["Last good contact", h.replica.lastOk ? when(h.replica.lastOk) : "never"], ["Last error", h.replica.lastError ? h.replica.lastError.message : "none"]);
    if (h.feed) rows.push(["Change feed position", h.feed.seq]);
    if (h.peer) rows.push(["Peer", (h.peer.role || "unknown") + (h.peer.epoch != null ? ", epoch " + h.peer.epoch : "") + (h.peer.error ? " (" + h.peer.error + ")" : "")]);
    const out = el("p", { "data-test": "ha-out" });
    const promote = h.role === "primary" ? null : el("button", { type: "button", class: "danger", "data-test": "ha-promote", onclick: async () => {
      if (!confirm("Make this server the primary? Do this only when the primary is down for good, and keep it down: point your DNS or floating address here afterwards.")) return;
      try { const r = await api("POST", "ha/promote", { confirm: true }); out.className = "ok"; out.textContent = "This server is now the primary (epoch " + r.epoch + "). The page reloads in a moment."; setTimeout(() => start(), 1500); }
      catch (e) { out.className = "err"; out.textContent = e.message; }
    } }, "Promote this server to primary");
    body.replaceChildren(el("p", { class: "mute" }, "Warm standby: a standby copies the primary's files and serves no clients until it is promoted. See docs/OPERATIONS.md, High availability."),
      table(["", ""], rows.map(([k, v]) => el("tr", {}, el("th", {}, k), el("td", { "data-test": "ha-" + k.toLowerCase().replace(/[^a-z]+/g, "-") }, String(v))))),
      h.alerts && h.alerts.length ? el("div", { class: "banner", role: "alert" }, "Alerts: " + h.alerts.map(a => a.code + " (" + when(a.at) + ")").join("; ")) : null, promote, out);
  }
  async function sessionsTab(body) {
    const r = await api("GET", "sessions");
    body.replaceChildren(table(["Administrator", "Signed in", "How", "Last used", "Ends", "Network", "Browser", ""], r.sessions.map(x => el("tr", {}, el("td", {}, x.admin || ""), el("td", {}, when(x.createdAt)), el("td", { "data-test": "session-amr" }, amrText(x.amr) + (x.stage !== "full" ? " (" + x.stage + ")" : "")), el("td", {}, when(x.lastSeenAt)), el("td", {}, when(x.expiresAt)), el("td", {}, x.ip || ""), el("td", {}, x.ua || ""),
      el("td", {}, x.current ? "this session" : el("button", { type: "button", class: "danger", onclick: async () => { await api("DELETE", "sessions/" + x.id); sessionsTab(body); } }, "Revoke"))))));
  }
  /** The Account tab: administrators (and their policy), passkeys, the server-wide policy, recovery codes, sign out. A
   * break-glass recovery session sees the administrators and passkeys only. */
  async function accountTab(body, s) {
    const limited = s.session.stage === "recovery";
    const a = await api("GET", "admins"), pk = await api("GET", "passkeys");
    const codesOut = el("div"), pkErr = errBox();
    const factor = x => [x.passkeys ? x.passkeys + " passkey" + (x.passkeys > 1 ? "s" : "") : "", x.totp ? "authenticator app" : "", x.oidc && !x.totp && !x.passkeys ? "single sign-on" : ""].filter(Boolean).join(", ") || "none yet";
    const policyBox = x => limited ? (x.requirePhishingResistant ? "required" : "") : el("input", { type: "checkbox", "aria-label": "Require a passkey for " + x.name, checked: x.requirePhishingResistant || null, onchange: async ev => { try { await api("POST", "admins/" + x.id + "/policy", { requirePhishingResistant: ev.target.checked }); } catch (e) { pkErr.textContent = e.message; } } });
    const admins = table(["Name", "Second factor", "Passkey required", "Recovery codes left", "Added"], a.admins.map(x => el("tr", {}, el("td", {}, x.name + (x.you ? " (you)" : "")), el("td", {}, factor(x)), el("td", {}, policyBox(x)), el("td", {}, x.recoveryLeft), el("td", {}, when(x.createdAt)))));
    const reload = async () => { const st = await api("GET", "state"); if (st.session && st.session.stage !== s.session.stage) return start(); s.session = st.session; accountTab(body, s); };
    const name = el("input", { name: "pkname", "aria-label": "Name for the new key", value: "Security key", autocomplete: "off" });
    const keys = el("div", {}, table(["Name", "Kind", "Added", "Last used", ""], pk.passkeys.map(k => el("tr", { "data-test": "passkey-row" }, el("td", {}, k.name), el("td", {}, (k.kind === "swk" ? "synced passkey" : "device-bound key") + (k.uv ? "" : " (no user verification)")), el("td", {}, when(k.createdAt)), el("td", {}, k.lastUsedAt ? when(k.lastUsedAt) : "never"),
      el("td", {}, el("button", { type: "button", class: "ghost", onclick: async () => { const n = prompt("New name for " + k.name, k.name); if (!n) return; try { await api("PATCH", "passkeys/" + k.id, { name: n }); reload(); } catch (e) { pkErr.textContent = e.message; } } }, "Rename"), " ",
        el("button", { type: "button", class: "danger", onclick: async () => { if (!confirm("Remove " + k.name + "? It can no longer sign you in.")) return; try { await api("DELETE", "passkeys/" + k.id, limited ? {} : await stepUp(s)); reload(); } catch (e) { pkErr.textContent = e.message; } } }, "Remove"))))),
      el("div", { class: "row" }, el("label", {}, "Name for the new key", name), el("button", { type: "button", "data-test": "pk-add", onclick: async () => { pkErr.textContent = ""; try { await pkRegister(name.value, limited ? {} : await stepUp(s)); reload(); } catch (e) { pkErr.textContent = e.message; } } }, "Add a passkey or security key")),
      limited ? el("p", {}, el("button", { type: "button", "data-test": "pk-leave-recovery", onclick: async () => { pkErr.textContent = ""; try { await pkSignIn(); start(); } catch (e) { pkErr.textContent = e.message; } } }, "Sign in with a passkey to open the console")) : null, pkErr);
    const pol = a.policy || {};
    const serverPolicy = el("label", {}, el("input", { type: "checkbox", "data-test": "policy-switch", disabled: pol.env || null, checked: pol.effective || null, onchange: async ev => { try { await api("PUT", "settings", { requirePhishingResistant: ev.target.checked }); reload(); } catch (e) { pkErr.textContent = e.message; } } }), " Require a passkey or security key for every administrator (authenticator app codes are then refused once someone has one)");
    if (limited) return body.replaceChildren(el("h2", {}, "Administrators"), admins, el("h2", {}, "Passkeys and security keys"), keys, el("h2", {}, "Session"), el("button", { type: "button", onclick: signOut }, "Sign out"));
    body.replaceChildren(el("h2", {}, "Administrators"), admins,
      el("h2", {}, "Add an administrator"), form([{ name: "name", label: "Name" }, { name: "password", label: "Password (10 characters or more)", type: "password", ac: "new-password" }], "Add", async v => { await api("POST", "admins", v); accountTab(body, s); }),
      el("h2", {}, "Passkeys and security keys"), el("p", { class: "mute" }, "Passkeys and security keys cannot be phished. Register two (for example a security key kept somewhere safe), so losing one does not lock you out."), keys,
      el("h2", {}, "Policy"), serverPolicy, pol.env ? el("p", { class: "mute" }, "Set on the host (TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT); change it there.") : null,
      el("h2", {}, "Recovery codes"), el("p", {}, "You have " + s.session.recoveryLeft + " unused recovery codes."),
      el("button", { type: "button", class: "ghost", onclick: async () => { try { const r = await api("POST", "recovery-codes", await stepUp(s)); codesOut.replaceChildren(recoveryList(r.recoveryCodes)); } catch (e) { codesOut.replaceChildren(el("p", { class: "err" }, e.message)); } } }, "Make new recovery codes"), codesOut,
      el("h2", {}, "Authenticator"), el("button", { type: "button", class: "ghost", onclick: () => enrolView(s) }, s.session.totp ? "Set up a new authenticator app" : "Set up an authenticator app"),
      el("h2", {}, "Session"), el("button", { type: "button", onclick: signOut }, "Sign out"));
  }

  /* ---------- hosted service consoles (packages p-accounts, p-billing, p-edge): each uses the existing admin API ---------- */
  /** A row of label / value pairs as a two-column table. */
  const kv = pairs => table(["", ""], pairs.map(([k, v]) => el("tr", {}, el("th", {}, k), el("td", {}, v == null || v === "" ? "–" : v))));
  /** A button that runs fn and shows its error in out (or the console's error line). */
  const act = (label, cls, fn, out, test) => el("button", { type: "button", class: cls || null, "data-test": test || null, onclick: async () => { if (out) { out.className = ""; out.textContent = ""; } try { await fn(); } catch (e) { if (out) { out.className = "err"; out.textContent = e.message; } else alert(e.message); } } }, label);
  const limitsText = l => Object.entries(l || {}).filter(([, v]) => v != null).map(([k, v]) => k + " " + v).join(", ");
  /** Hosted accounts (TRELLIS_SYNC_SAAS=1): list and search by e-mail, open one, schedule or cancel its deletion, comp a plan. */
  async function accountsTab(body, s, openId) {
    const r = await api("GET", "accounts?limit=1000");
    const q = el("input", { "aria-label": "Search by e-mail address", placeholder: "search by e-mail", "data-test": "acct-search", autocomplete: "off" });
    const list = el("div"), detail = el("div");
    const draw = () => {
      const t = q.value.trim().toLowerCase(); const rows = r.accounts.filter(a => !t || String(a.email).toLowerCase().includes(t));
      list.replaceChildren(el("p", { class: "mute" }, rows.length + " of " + r.accounts.length + " accounts"),
        table(["E-mail", "Plan", "Organisations", "Created", "Deleted on", ""], rows.map(a => el("tr", { "data-test": "acct-row" }, el("td", {}, a.email), el("td", {}, a.plan), el("td", {}, a.orgs), el("td", {}, when(a.createdAt)), el("td", { class: a.deletion ? "err" : "" }, a.deletion ? when(a.deletion) : ""),
          el("td", {}, el("button", { type: "button", class: "ghost", "data-test": "acct-open", onclick: () => acctDetail(a.id, detail, () => accountsTab(body, s, a.id)) }, "Open"))))));
    };
    q.addEventListener("input", draw);
    body.replaceChildren(el("div", { class: "row" }, q), list, detail);
    draw();
    if (typeof openId === "string") await acctDetail(openId, detail, () => accountsTab(body, s, openId)); // after a change: the list and the account again
  }
  /** One account: its record, limits, deletion state, and (with billing) its plan comp. */
  async function acctDetail(id, box, reload) {
    const a = await api("GET", "accounts/" + encodeURIComponent(id));
    const out = el("p", { "data-test": "acct-out" });
    const del = a.deletion
      ? act("Cancel the deletion", "ghost", async () => { await api("POST", "accounts/" + a.id + "/delete/cancel", {}); reload(); }, out, "acct-undelete")
      : act("Schedule deletion", "danger", async () => { if (!confirm("Schedule the deletion of " + a.email + "? Its devices stop syncing at once; everything is deleted after the grace period unless someone cancels.")) return; await api("POST", "accounts/" + a.id + "/delete", { confirm: true }); reload(); }, out, "acct-delete");
    let comp = null;
    if (feats && feats.billing) {
      const b = await api("GET", "billing");
      const sel = el("select", { "aria-label": "Plan", "data-test": "acct-plan" }, b.plans.filter(p => p.for === "account").map(p => el("option", { value: p.id, selected: p.id === a.plan || null }, p.name + " (" + p.id + ")")));
      const why = el("input", { "aria-label": "Note for the audit log", placeholder: "note (audit log)", maxlength: "200" });
      comp = el("div", {}, el("h2", {}, "Plan"), el("p", { class: "mute" }, "A comp sets the plan whatever the subscription says, until you end it. Both are written to the audit log."),
        el("div", { class: "row" }, sel, why, act("Set plan (comp)", null, async () => { await api("POST", "billing/accounts/" + a.id + "/plan", { plan: sel.value, note: why.value }); acctDetail(id, box, reload); }, out, "acct-comp"),
          act("End comp", "ghost", async () => { await api("POST", "billing/accounts/" + a.id + "/plan", { plan: null, note: why.value }); acctDetail(id, box, reload); }, out)));
    }
    box.replaceChildren(el("h2", {}, a.email),
      kv([["Account id", el("code", {}, a.id)], ["Created", when(a.createdAt)], ["Plan", a.plan], ["Devices", String(a.devices)], ["Organisations", Object.entries(a.orgs || {}).map(([k, v]) => k.slice(0, 8) + " (" + v + ")").join(", ")], ["Limits", limitsText(a.limits)], ["Deletion", a.deletion ? "on " + when(a.deletion.purgeAt) + " (asked by " + (a.deletion.by || "account") + ")" : "none"]]),
      el("div", { class: "row" }, del), comp, out);
  }
  /** Billing (TRELLIS_SYNC_BILLING=stripe): the mode, plans, webhook counters and every payer's subscription; comp a plan. */
  async function billingTab(body) {
    const [b, l] = await Promise.all([api("GET", "billing"), api("GET", "billing/subscriptions")]);
    const out = el("p");
    const plans = table(["Plan", "Name", "For", "Prices", "Limits"], b.plans.map(p => el("tr", {}, el("td", {}, el("code", {}, p.id)), el("td", {}, p.name), el("td", {}, p.for), el("td", {}, Object.entries(p.prices || {}).map(([k, v]) => k + ": " + v).join(", ")), el("td", {}, limitsText(p.limits)))));
    const c = b.webhook.counters;
    const subs = table(["Payer", "Plan", "Billed", "Status", "Interval", "Seats", "Renews / ends", "Grace until", "Comp", "Customer", ""], l.subscriptions.map(x => el("tr", { "data-test": "sub-row" }, el("td", {}, (x.kind === "org" ? "org: " : "") + (x.name || x.id)), el("td", {}, x.plan || ""), el("td", {}, x.planBilled || ""), el("td", { class: x.graceUntil ? "err" : "" }, x.status || "none"), el("td", {}, x.interval || ""), el("td", { class: x.seatError ? "err" : "" }, x.quantity == null ? "" : String(x.quantity)),
      el("td", {}, x.currentPeriodEnd ? when(x.currentPeriodEnd) + (x.cancelAtPeriodEnd ? " (ends)" : "") : ""), el("td", {}, x.graceUntil ? when(x.graceUntil) : ""), el("td", {}, x.comp ? x.comp.plan + " by " + x.comp.by : ""), el("td", {}, x.customer ? el("code", {}, x.customer) : ""),
      el("td", {}, act("Comp…", "ghost", async () => { const pl = prompt("Plan id for " + (x.name || x.id) + " (empty: end the comp)", x.comp ? x.comp.plan : ""); if (pl === null) return; await api("POST", "billing/" + (x.kind === "org" ? "orgs" : "accounts") + "/" + x.id + "/plan", { plan: pl.trim() || null }); billingTab(body); }, out)))));
    body.replaceChildren(b.liveMode ? null : el("div", { class: "banner", role: "status", "data-test": "billing-test-mode" }, "Test mode: this server uses a Stripe test key, so no real payments are taken."),
      kv([["Provider", b.provider], ["Grace period", b.graceDays + " days"], ["Webhook", el("code", {}, b.webhook.path)], ["Webhooks", "received " + c.received + ", refused " + c.rejected + ", repeated " + c.duplicate + ", ignored " + c.ignored + ", failed " + c.failed]]),
      el("h2", {}, "Plans"), plans, el("h2", {}, "Subscriptions"), l.subscriptions.length ? subs : el("p", { class: "mute" }, "No payer yet."), out);
  }
  /** Abuse controls (TRELLIS_SYNC_ABUSE=1) and reports: stats, bans (add, lift), open reports (dismiss, unpublish). */
  async function abuseTab(body) {
    const parts = [];
    if (feats.abuse) {
      const [st, bl] = await Promise.all([api("GET", "abuse/stats"), api("GET", "abuse/bans")]);
      const flat = o => Object.entries(o || {}).map(([k, v]) => k + " " + v).join(", ");
      const out = el("p", { "data-test": "ban-out" });
      const key = el("input", { "aria-label": "Ban key", placeholder: "ip:192.0.2.1, net:…, domain:…", "data-test": "ban-key", autocomplete: "off" });
      const mins = el("input", { "aria-label": "Minutes", type: "number", min: "1", max: "43200", value: "60" });
      const why = el("input", { "aria-label": "Reason", placeholder: "reason", maxlength: "200" });
      parts.push(el("h2", {}, "Statistics"), kv([["Checks", flat(st.checks)], ["Refused", flat(st.denied)], ["Proof of work", st.powMode + (st.pow ? " (" + flat(st.pow) + ")" : "")], ["Bans now / ever", st.bans + " / " + st.bansTotal], ["Disposable domains", String(st.disposableDomains)]]),
        el("h2", {}, "Bans"), bl.bans.length ? table(["Key", "Until", "Since", "Reason", "By", ""], bl.bans.map(x => el("tr", { "data-test": "ban-row" }, el("td", {}, el("code", {}, x.key)), el("td", {}, when(x.until)), el("td", {}, when(x.at)), el("td", {}, x.reason || ""), el("td", {}, x.by || ""),
          el("td", {}, act("Lift", "danger", async () => { await api("DELETE", "abuse/bans/" + encodeURIComponent(x.key), {}); abuseTab(body); }, out, "ban-lift"))))) : el("p", { class: "mute" }, "No bans."),
        el("div", { class: "row" }, key, mins, why, act("Ban", null, async () => { await api("POST", "abuse/bans", { key: key.value.trim(), minutes: Number(mins.value) || 60, reason: why.value }); abuseTab(body); }, out, "ban-add")), out);
    }
    if (feats.reports) {
      const which = el("select", { "aria-label": "Reports to show" }, el("option", { value: "open" }, "open"), el("option", { value: "" }, "all"));
      const box = el("div"), out = el("p");
      const load = async () => {
        const r = await api("GET", "abuse/reports" + (which.value ? "?status=" + which.value : ""));
        box.replaceChildren(r.reports.length ? table(["When", "Page", "Reason", "Details", "Contact", "Status", ""], r.reports.map(x => el("tr", { "data-test": "report-row" }, el("td", {}, when(x.at)), el("td", {}, el("code", {}, x.path), " ", x.title || ""), el("td", {}, x.reason), el("td", {}, x.details || ""), el("td", {}, x.contact || ""), el("td", {}, x.status),
          el("td", {}, x.status !== "open" ? "" : el("span", {}, act("Dismiss", "ghost", async () => { await api("POST", "abuse/reports/" + x.id, { action: "dismiss" }); load(); }, out, "report-dismiss"), " ",
            act("Unpublish", "danger", async () => { if (!confirm("Unpublish " + x.path + "? The page stops being public at once.")) return; await api("POST", "abuse/reports/" + x.id, { action: "unpublish" }); load(); }, out, "report-unpublish")))))) : el("p", { class: "mute" }, "No reports."));
      };
      which.addEventListener("change", () => load().catch(e => { out.className = "err"; out.textContent = e.message; }));
      parts.push(el("h2", {}, "Reports"), el("div", { class: "row" }, which), box, out);
      await load();
    }
    body.replaceChildren(...parts);
  }
  const INC = ["investigating", "identified", "monitoring", "resolved"], MNT = ["scheduled", "in_progress", "completed"];
  const opts = (list, cur) => list.map(x => el("option", { value: x, selected: x === cur || null }, x.replace(/_/g, " ")));
  const isoOf = v => (v ? new Date(v).toISOString() : undefined);
  /** The status page (TRELLIS_SYNC_STATUS_PAGE=1): post an incident or maintenance, update, resolve or delete one. */
  async function statusTab(body) {
    const r = await api("GET", "status/incidents");
    const out = el("p", { "data-test": "status-out" });
    const kind = el("select", { "aria-label": "Kind", "data-test": "inc-kind" }, el("option", { value: "incident" }, "incident"), el("option", { value: "maintenance" }, "maintenance"));
    const title = el("input", { "aria-label": "Title", placeholder: "title", maxlength: "120", "data-test": "inc-title" });
    const impact = el("select", { "aria-label": "Impact" }, opts(["minor", "major", "critical"], "minor"));
    const status = el("select", { "aria-label": "Status", "data-test": "inc-status" }, opts(INC, "investigating"));
    const msg = el("input", { "aria-label": "Message", placeholder: "what people should know", maxlength: "2000", "data-test": "inc-message" });
    const startsAt = el("input", { "aria-label": "Starts", type: "datetime-local" }), endsAt = el("input", { "aria-label": "Ends", type: "datetime-local" });
    const comps = r.components.map(c => el("label", { class: "mute" }, el("input", { type: "checkbox", value: c.id }), " " + c.name));
    kind.addEventListener("change", () => { status.replaceChildren(...opts(kind.value === "incident" ? INC : MNT)); impact.disabled = kind.value !== "incident"; });
    const post = act("Post", null, async () => {
      const b = { kind: kind.value, title: title.value, status: status.value, message: msg.value, components: comps.map(l => l.firstChild).filter(i => i.checked).map(i => i.value), startsAt: isoOf(startsAt.value), endsAt: isoOf(endsAt.value) };
      if (kind.value === "incident") b.impact = impact.value;
      await api("POST", "status/incidents", b); statusTab(body);
    }, out, "inc-post");
    const rows = r.incidents.map(e => {
      const st = el("select", { "aria-label": "New status" }, opts(e.kind === "incident" ? INC : MNT, e.status)); const m = el("input", { "aria-label": "Update message", placeholder: "update", maxlength: "2000" });
      const done = e.kind === "incident" ? "resolved" : "completed";
      return el("tr", { "data-test": "inc-row" }, el("td", {}, e.kind), el("td", {}, e.title), el("td", {}, e.impact || ""), el("td", { class: e.open ? "err" : "ok" }, e.status.replace(/_/g, " ")), el("td", {}, (e.components || []).join(", ")), el("td", {}, when(e.createdAt)), el("td", {}, e.updates.length ? e.updates[e.updates.length - 1].message : ""),
        el("td", {}, e.open ? el("div", { class: "row" }, st, m, act("Update", "ghost", async () => { await api("POST", "status/incidents/" + e.id + "/updates", { status: st.value, message: m.value }); statusTab(body); }, out, "inc-update"),
          act(e.kind === "incident" ? "Resolve" : "Complete", null, async () => { await api("POST", "status/incidents/" + e.id + "/updates", { status: done, message: m.value || (e.kind === "incident" ? "Resolved." : "Completed.") }); statusTab(body); }, out, "inc-resolve")) : "",
          act("Delete", "danger", async () => { if (!confirm("Delete “" + e.title + "” from the status page and its history?")) return; await api("DELETE", "status/incidents/" + e.id, {}); statusTab(body); }, out)));
    });
    body.replaceChildren(feats.statusPath ? el("p", { class: "mute" }, "Public page: ", el("a", { href: feats.statusPath, target: "_blank", rel: "noopener" }, feats.statusPath)) : null,
      el("h2", {}, "Post an incident or maintenance"), el("div", { class: "row" }, kind, impact, status), el("div", { class: "row" }, title, msg), el("div", { class: "row" }, el("label", {}, "Starts (maintenance)", startsAt), el("label", {}, "Ends", endsAt)), el("div", { class: "row" }, comps), post, out,
      el("h2", {}, "Incidents and maintenance"), rows.length ? table(["Kind", "Title", "Impact", "Status", "Components", "Posted", "Latest update", ""], rows) : el("p", { class: "mute" }, "Nothing posted."));
  }

  /* ---------- the Cluster tab (control node; package o-scale): the API under /admin/api/cluster, as the CLI uses it ---------- */
  /** A node's health from the control node's checks: ready (primary or standby member), split (two primaries), or not ready. */
  const healthText = h => !h ? "not checked yet" : h.ready ? "ready" + (h.member === "standby" ? " (standby serving)" : "") + (h.split ? ", two primaries" : "") : "not ready";
  /** The Cluster tab, shown on a control node (GET features: cluster): the leader and map version, every node with its state,
   * health, library count and load, and the actions the cluster API offers: set a weight, drain, mark down, make active
   * again, remove (an unreachable node only with a second confirmation, ?force=1), a node's audit log; rebalance, move
   * libraries by prefix, add a node, the move queue (cancel a queued move) and recent moves. Destructive actions ask first;
   * every write sends the CSRF header (api()) and the control node audits it under this administrator. msg: a result line
   * kept across the redraw after an action. */
  async function clusterTab(body, s, msg) {
    const st = await api("GET", "cluster/status");
    const out = el("p", { "data-test": "cl-out", role: "status", class: msg ? msg[0] : null }, msg ? msg[1] : "");
    const detail = el("div", { "data-test": "cl-detail" });
    const redraw = (ok, text) => clusterTab(body, s, [ok ? "ok" : "err", text]);
    /** A button that confirms (when question is set), runs fn and redraws with its result line, or shows its error. */
    const btn = (label, cls, test, question, fn) => act(label, cls, async () => { if (question && !confirm(question)) return; redraw(true, await fn()); }, out, test);
    const others = st.nodes.map(n => n.id);
    const rows = st.nodes.map(n => {
      const acts = [btn("Weight…", "ghost", "cl-weight", null, async () => {
        const w = prompt("Weight of " + n.id + " (its share of libraries; 0 takes none)", String(n.weight)); if (w === null) return "Weight unchanged.";
        await api("POST", "cluster/nodes/" + n.id, { weight: Number(w) }); return "Weight of " + n.id + " set to " + Number(w) + ".";
      })];
      if (n.state === "active") acts.push(btn("Drain", "danger", "cl-drain", "Drain " + n.id + "? It takes no new libraries and every library on it (" + n.libraries + ") is moved to the other active nodes, one at a time.", async () => {
        const r = await api("POST", "cluster/drain", { node: n.id }); return "Draining " + n.id + ": " + (r.queued || 0) + " move(s) queued.";
      }));
      else acts.push(btn("Make active", "ghost", "cl-activate", null, async () => { await api("POST", "cluster/nodes/" + n.id, { state: "active" }); return n.id + " takes new libraries again."; }));
      if (n.state !== "down") acts.push(btn("Mark down", "danger", "cl-down", "Mark " + n.id + " down? Its libraries answer 503 until it is active again or they are restored elsewhere.", async () => { await api("POST", "cluster/nodes/" + n.id, { state: "down" }); return n.id + " is marked down."; }));
      acts.push(btn("Remove", "danger", "cl-remove", "Remove " + n.id + " from the cluster? Only an empty node can be removed: drain it first.", async () => {
        try { await api("DELETE", "cluster/nodes/" + n.id, {}); }
        catch (e) {
          if (e.code !== "node_unreachable") throw e;
          if (!confirm(e.message + " Remove it anyway? Do this only if it is gone for good: its libraries must come back from backups.")) return n.id + " was not removed.";
          await api("DELETE", "cluster/nodes/" + n.id + "?force=1", {});
        }
        return n.id + " was removed.";
      }));
      acts.push(act("Audit log", "ghost", async () => {
        const r = await api("GET", "cluster/nodes/" + n.id + "/audit");
        detail.replaceChildren(el("h2", {}, "Audit log of ", el("code", {}, n.id)), table(["#", "Time", "Action", "Actor", "Target", "Result"], (r.entries || []).map(e => el("tr", { "data-test": "cl-audit-row" }, el("td", {}, e.seq || ""), el("td", {}, when(e.t)), el("td", {}, e.event), el("td", {}, e.actor || ""), el("td", {}, e.target || e.kind || ""), el("td", { class: e.result === "fail" ? "err" : "" }, e.result || "")))));
      }, out, "cl-audit"));
      return el("tr", { "data-test": "cl-node", "data-node": n.id }, el("td", {}, el("code", {}, n.id)), el("td", {}, n.url, n.standby ? el("div", { class: "mute" }, "standby " + n.standby) : null),
        el("td", { "data-test": "cl-state", class: n.state === "active" ? "ok" : "err" }, n.state + (n.dedicated ? " (dedicated)" : "")), el("td", { "data-test": "cl-health", class: n.health && n.health.ready ? "" : "err" }, healthText(n.health)),
        el("td", { "data-test": "cl-libraries" }, n.libraries), el("td", {}, n.load < 0 ? "full" : n.load), el("td", { "data-test": "cl-weight-v" }, n.weight), el("td", {}, el("div", { class: "row" }, acts)));
    });
    const moveRow = (m, cancel) => el("tr", { "data-test": "cl-move" }, el("td", {}, el("code", {}, m.id)), el("td", {}, el("code", {}, m.ns)), el("td", {}, m.from + " → " + m.to), el("td", {}, m.phase), el("td", {}, m.reason || ""), el("td", { class: m.error ? "err" : "" }, m.error || ""), el("td", {}, when(m.endedAt || m.startedAt || m.createdAt)),
      el("td", {}, cancel && m.phase === "queued" ? btn("Cancel", "ghost", "cl-cancel", "Cancel the queued move " + m.id + "?", async () => { await api("POST", "cluster/moves/" + m.id + "/cancel", {}); return "Move " + m.id + " cancelled."; }) : ""));
    const maxMoves = el("input", { "aria-label": "Most moves", type: "number", min: "1", max: "1000", value: "10", "data-test": "cl-max-moves" });
    const prefix = el("input", { "aria-label": "Library id prefix", placeholder: "library id prefix (hex)", autocomplete: "off", "data-test": "cl-move-prefix" });
    const to = el("select", { "aria-label": "To node", "data-test": "cl-move-to" }, others.map(id => el("option", { value: id }, id)));
    const nid = el("input", { "aria-label": "Node id", placeholder: "node id", autocomplete: "off", "data-test": "cl-add-id" });
    const nurl = el("input", { "aria-label": "Node address", placeholder: "https://node.example", autocomplete: "off", "data-test": "cl-add-url" });
    const nweight = el("input", { "aria-label": "Weight", type: "number", min: "0", value: "1" });
    body.replaceChildren(
      el("p", { class: "mute" }, (st.leader ? "This control node (" + st.control + ") is the leader" : "This control node is not the leader") + ", map version " + st.version + (st.updatedAt ? ", changed " + when(st.updatedAt) : "") + ". Every change here is in the audit log. See docs/OPERATIONS.md, Cluster."),
      out,
      el("h2", {}, "Nodes"), table(["Node", "Address", "State", "Health", "Libraries", "Load", "Weight", ""], rows),
      el("h2", {}, "Rebalance"), el("div", { class: "row" }, el("label", {}, "Most moves", maxMoves), btn("Rebalance", null, "cl-rebalance", "Move libraries from the most to the least loaded nodes (at most the number given)?", async () => {
        const r = await api("POST", "cluster/rebalance", { maxMoves: Number(maxMoves.value) || 10 }); return "Rebalance: " + (r.planned || []).length + " move(s) planned.";
      })),
      el("h2", {}, "Move libraries"), el("div", { class: "row" }, prefix, to, btn("Move", null, "cl-move-go", null, async () => {
        if (!confirm("Move every library whose id starts with " + prefix.value + " to " + to.value + "?")) return "Nothing moved.";
        const r = await api("POST", "cluster/moves", { prefix: prefix.value, to: to.value }); return r.queued.length + " of " + r.matched + " matching libraries queued to move.";
      })),
      el("h2", {}, "Add a node"), el("div", { class: "row" }, nid, nurl, el("label", {}, "Weight", nweight), btn("Add node", null, "cl-add", null, async () => {
        await api("POST", "cluster/nodes", { id: nid.value.trim(), url: nurl.value.trim(), weight: Number(nweight.value) }); return "Node " + nid.value.trim() + " added.";
      })),
      el("h2", {}, "Moves"), st.queue.length || st.recent.length ? table(["Move", "Library", "From → to", "Phase", "Why", "Error", "When", ""], st.queue.map(m => moveRow(m, true)).concat(st.recent.map(m => moveRow(m, false)))) : el("p", { class: "mute" }, "No moves queued or finished yet."),
      detail);
  }
  start();
})();
`;

module.exports = { HTML, JS, CSS, CSP };
