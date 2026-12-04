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
 * the code step (TOTP or a recovery code), TOTP enrolment (QR code, the secret as text, confirm, the 10 recovery codes),
 * and the console: Audit log (filters, chain check), Libraries (devices, tokens: revoke, remove, rotate the setup key),
 * Devices, Spaces, Sessions (revoke), Account (administrators, new recovery codes, a new authenticator, sign out).
 */

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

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

  async function start() {
    let s; try { s = await api("GET", "state"); } catch (e) { return show(el("p", { class: "err" }, e.message)); }
    if (s.session && s.session.csrf) csrf = s.session.csrf;
    who.textContent = s.session ? s.session.name : "";
    if (s.session && s.session.stage === "full") return consoleView(s);
    if (s.session && s.session.stage === "mfa") return mfaView();
    if (s.session && s.session.stage === "enrol") return enrolView();
    if (s.bootstrap) return bootstrapView();
    return loginView(s);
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
  function mfaView() {
    let useRec = false;
    const toggle = el("button", { type: "button", class: "ghost", onclick: () => { useRec = !useRec; draw(); } });
    function draw() {
      toggle.textContent = useRec ? "Use the authenticator app instead" : "Use a recovery code instead";
      show(el("h2", {}, "Two-step verification"), el("p", {}, useRec ? "Type one of your recovery codes. It works only once." : "Type the 6-digit code from your authenticator app."),
        form([useRec ? { name: "recovery", label: "Recovery code" } : { name: "code", label: "Code", mode: "numeric", ac: "one-time-code" }], "Verify", async v => { const r = await api("POST", "login/mfa", v); if (r.recoveryLeft != null) alert(r.recoveryLeft + " recovery codes left. Make new ones under Account soon."); start(); }, toggle),
        el("p", {}, el("button", { type: "button", class: "ghost", onclick: signOut }, "Cancel")));
    }
    draw();
  }
  async function enrolView(replacing) {
    let code = null;
    if (replacing) { code = prompt("Type a current code from your authenticator app to replace it"); if (!code) return; }
    let t; try { t = await api("POST", "totp/new", code ? { code } : {}); } catch (e) { return show(el("p", { class: "err" }, e.message)); }
    const qr = t.qr ? el("img", { class: "qr", alt: "QR code for the authenticator app", src: "data:image/svg+xml;base64," + btoa(t.qr) }) : null;
    show(el("h2", {}, "Set up your authenticator app"),
      el("p", {}, "Scan the QR code with an authenticator app (any app for time-based codes), or type the key by hand. Then type the code it shows."),
      qr, el("p", {}, "Key: ", el("code", { "data-test": "totp-secret" }, t.secret)),
      form([{ name: "code", label: "Code from the app", mode: "numeric", ac: "one-time-code" }], "Confirm", async v => {
        const r = await api("POST", "totp/confirm", v);
        show(el("p", { class: "ok" }, "Your authenticator app is set up."), recoveryList(r.recoveryCodes), el("p", {}, el("button", { type: "button", onclick: start }, "I have saved them, continue")));
      }), el("p", {}, el("button", { type: "button", class: "ghost", onclick: replacing ? start : signOut }, "Cancel")));
  }
  async function signOut() { try { await api("POST", "logout", {}); } catch (e) { /* signed out anyway */ } csrf = ""; tab = "audit"; start(); }

  /* ---------- the console ---------- */
  const TABS = [["audit", "Audit log"], ["libraries", "Libraries"], ["devices", "Devices"], ["spaces", "Spaces"], ["sessions", "Sessions"], ["account", "Account"]];
  function consoleView(s) {
    const body = el("div", { id: "tab" });
    const nav = el("nav", { role: "tablist" }, TABS.map(([k, label]) => el("button", { type: "button", class: "ghost", role: "tab", "aria-selected": String(k === tab), "data-tab": k, onclick: () => { tab = k; consoleView(s); } }, label)));
    show(nav, body);
    const run = { audit: auditTab, libraries: librariesTab, devices: devicesTab, spaces: spacesTab, sessions: sessionsTab, account: accountTab }[tab];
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
      el("h2", {}, "Tokens and secret addresses"), table(["Kind", "Label", "Created", "Expires", ""], l.tokens.map(t => el("tr", {}, el("td", {}, t.kind), el("td", {}, t.label || ""), el("td", {}, when(t.createdAt)), el("td", {}, t.expiresAt ? when(t.expiresAt) : ""),
        el("td", {}, el("button", { type: "button", class: "danger", onclick: async () => { if (!confirm("Revoke this " + t.kind + " token?")) return; await api("DELETE", "libraries/" + ns + "/tokens/" + t.kind + "/" + t.id); libDetail(ns, box); } }, "Revoke"))))),
      el("h2", {}, "Setup key"), el("p", { class: "mute" }, "The setup key is for adding a library's first device. Rotating it retires the configured token."), rotate, keyOut);
  }
  async function devicesTab(body) {
    const r = await api("GET", "devices");
    body.replaceChildren(table(["Library", "Name", "Platform", "How added", "Last seen", "Network"], r.devices.map(d => el("tr", {}, el("td", {}, el("code", {}, d.library)), el("td", {}, d.name), el("td", {}, d.platform), el("td", {}, d.how), el("td", {}, when(d.lastSeenAt)), el("td", {}, d.lastIp || "")))));
  }
  async function spacesTab(body) {
    const r = await api("GET", "spaces");
    if (!r.enabled) return body.replaceChildren(el("p", { class: "mute" }, "Shared spaces are off on this server (TRELLIS_SYNC_SPACES)."));
    body.replaceChildren(el("p", { class: "mute" }, "Members are managed by each space's owner and admins in the app."), table(["Space", "Name", "Encrypted", "Members", "Pending", "Created by"], r.spaces.map(x => el("tr", {}, el("td", {}, el("code", {}, x.id.slice(0, 10))), el("td", {}, x.name), el("td", {}, x.e2e ? "yes" : "no"), el("td", {}, x.members), el("td", {}, x.pending), el("td", {}, el("code", {}, x.creator))))));
  }
  async function sessionsTab(body) {
    const r = await api("GET", "sessions");
    body.replaceChildren(table(["Administrator", "Signed in", "Last used", "Ends", "Network", "Browser", ""], r.sessions.map(x => el("tr", {}, el("td", {}, x.admin || ""), el("td", {}, when(x.createdAt)), el("td", {}, when(x.lastSeenAt)), el("td", {}, when(x.expiresAt)), el("td", {}, x.ip || ""), el("td", {}, x.ua || ""),
      el("td", {}, x.current ? "this session" : el("button", { type: "button", class: "danger", onclick: async () => { await api("DELETE", "sessions/" + x.id); sessionsTab(body); } }, "Revoke"))))));
  }
  async function accountTab(body, s) {
    const a = await api("GET", "admins");
    const codesOut = el("div");
    body.replaceChildren(el("h2", {}, "Administrators"), table(["Name", "Second factor", "Recovery codes left", "Added"], a.admins.map(x => el("tr", {}, el("td", {}, x.name + (x.you ? " (you)" : "")), el("td", {}, x.totp ? "authenticator app" : x.oidc ? "single sign-on" : "none yet"), el("td", {}, x.recoveryLeft), el("td", {}, when(x.createdAt))))),
      el("h2", {}, "Add an administrator"), form([{ name: "name", label: "Name" }, { name: "password", label: "Password (10 characters or more)", type: "password", ac: "new-password" }], "Add", async v => { await api("POST", "admins", v); accountTab(body, s); }),
      el("h2", {}, "Recovery codes"), el("p", {}, "You have " + s.session.recoveryLeft + " unused recovery codes."),
      form([{ name: "code", label: "Current code from your authenticator", mode: "numeric", ac: "one-time-code" }], "Make new recovery codes", async v => { const r = await api("POST", "recovery-codes", v); codesOut.replaceChildren(recoveryList(r.recoveryCodes)); }), codesOut,
      el("h2", {}, "Authenticator"), el("button", { type: "button", class: "ghost", onclick: () => enrolView(true) }, "Set up a new authenticator app"),
      el("h2", {}, "Session"), el("button", { type: "button", onclick: signOut }, "Sign out"));
  }
  start();
})();
`;

module.exports = { HTML, JS, CSS, CSP };
