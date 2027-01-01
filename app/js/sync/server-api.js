/* The user's sync server for the app (PagesStore; prefix w9p, strings w9p.*): API calls, API tokens in Settings → Sync (create with
 * scopes, copy once, revoke), and Unsplash through the server. PagesStore._h gets server, api and known for js/notes/link-previews.js.
 * Loads at start-up (index.html). Registers: SETTINGS_SECTIONS w9p-tokens; ACT form:w9p-tok-new, w9p-tok-del, w9p-tok-copy,
 * w9p-tok-done. Tests: test/wave9-pages.smoke.js, test/render-safety.smoke.js, test/live-upload-switch.smoke.js. */
"use strict";
(() => {
  if (!window.PagesStore) return;
  const W = PagesStore;
  const IT = LXP("w9p.");
  const { $1, refreshSet } = W._h;

  /* ======================================================================
     THE USER'S SYNC SERVER (shared by tokens, link previews, Unsplash)
     ====================================================================== */
  const server = async () => { try { if (W.test.server) return W.test.server; return window.W6D && typeof W6D.syncServer === "function" ? await W6D.syncServer() : null; } catch (e) { return null; } };
  const F = () => W.test.fetch || window.fetch.bind(window);
  /** Call the sync server's API (path, fetch options with a JSON body); no server throws code no_server. → Promise of the JSON */
  async function api(path, o = {}) {
    const srv = await server(); if (!srv) throw Object.assign(new Error(IT("noServer", "Connect a Trellis Sync server first (Settings → Sync).")), { code: "no_server" });
    const r = await F()(srv.base + path, { method: o.method || "GET", headers: Object.assign({ Authorization: "Bearer " + srv.token }, o.body ? { "Content-Type": "application/json" } : {}), body: o.body ? JSON.stringify(o.body) : undefined });
    const j = await TrellisInbound.answer("server.api", r);
    if (!r.ok) throw Object.assign(new Error((j && j.error) || "HTTP " + r.status), { status: r.status });
    return j || {};
  }
  W.api = api;
  let srvKnown = null; // {base} once a server answered
  const probeServer = () => server().then(s => { srvKnown = s ? { base: s.base } : null; return s; });
  probeServer();
  W.probe = probeServer;

  /* ======================================================================
     API TOKENS (Settings → Sync): create, list, revoke
     ====================================================================== */
  const TK = { list: null, err: "", busy: false, made: null, loadedFor: null };
  /** The token scopes offered (read, write, capture, library) with their labels and explanations. */
  const SCOPES = () => [["read", IT("scRead", "Read"), IT("scReadSub", "List and read tasks, projects, pages and attachments")], ["write", IT("scWrite", "Write"), IT("scWriteSub", "Create, change, complete and delete")], ["capture", IT("scCapture", "Capture"), IT("scCaptureSub", "Only add to the Inbox (POST /v1/capture)")], ["library", IT("scLibrary", "Whole library"), IT("scLibrarySub", "With Read: copy everything at once, as the trellis command does for an encrypted library")]];
  /** Load the account's API tokens from the server (once per server unless force). */
  async function loadTokens(force) {
    const srv = await server(); if (!srv) { TK.list = null; TK.loadedFor = null; refreshSet(); return; }
    if (!force && TK.loadedFor === srv.base && TK.list) return;
    TK.busy = true;
    try { const j = await api("/v1/api-tokens"); TK.list = j.tokens || []; TK.err = ""; TK.loadedFor = srv.base; }
    catch (e) { TK.list = []; TK.err = e.status === 404 ? IT("tokOld", "Your Trellis Sync server doesn't offer API tokens yet. Update it to the latest version.") : IT("tokErr", "Couldn't load the tokens: {msg}", { msg: e.message }); TK.loadedFor = srv.base; }
    finally { TK.busy = false; refreshSet(); }
  }
  W.loadTokens = loadTokens; W.TK = TK;
  const fmtDay = ms => { try { return new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); } catch (e) { return String(ms); } };
  /** Settings → Sync → API tokens: the list with revoke, the new-token form and the new token shown once. */
  function tokensHTML() {
    if (!srvKnown) { probeServer().then(s => { if (s) { TK.loadedFor = null; loadTokens(); } }); return `<p class="muted w9p-small">${esc(IT("tokNoSrv", "API tokens let scripts, shortcuts and other apps use your tasks through your Trellis Sync server. Connect a Trellis Sync server above to create them."))}</p>`; }
    if (TK.loadedFor !== srvKnown.base && !TK.busy) loadTokens();
    const projs = activeProjects().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pName = id => (S.projects[id] && S.projects[id].name) || id;
    const rows = (TK.list || []).map(t => {
      const exp = t.expiresAt ? Date.parse(t.expiresAt) : null; const expired = exp && exp < Date.now();
      const sc = (t.scopes || []).map(s => `<span class="chip w9p-sc">${esc((SCOPES().find(x => x[0] === s) || [s, s])[1])}</span>`).join("");
      return `<div class="w9p-tok ${expired ? "w9p-expired" : ""}" data-w9p-tok="${esc(t.id)}"><div class="w9p-tok-t"><b>${esc(t.label || IT("tokUnnamed", "Unnamed token"))}</b> ${sc}
        <span class="muted w9p-small">${esc(IT("tokCreated", "Created {when}", { when: fmtDay(t.createdAt) }))} · ${esc(exp ? (expired ? IT("tokExpired", "Expired {when}", { when: fmtDay(exp) }) : IT("tokExpires", "Expires {when}", { when: fmtDay(exp) })) : IT("tokNever", "Never expires"))}${t.projects && t.projects.length ? " · " + esc(IT("tokProjects", "Projects: {names}", { names: t.projects.map(pName).join(", ") })) : ""}${t.lastUsedAt ? " · " + esc(IT("tokUsed", "Last used {when}", { when: fmtDay(t.lastUsedAt) })) : ""}</span></div>
        <button type="button" class="btn sm" data-act="w9p-tok-del" data-v="${esc(t.id)}">${esc(IT("tokRevoke", "Revoke"))}</button></div>`;
    }).join("");
    const made = TK.made ? `<div class="banner w9p-made" role="status"><div><b>${esc(IT("tokMade", "Copy the new token now. It won't be shown again."))}</b><input class="ctl w9p-secret" id="w9pSecret" readonly spellcheck="false" autocomplete="off" value="${esc(TK.made)}" aria-label="${esc(IT("tokTitle", "API tokens"))}"></div><button type="button" class="btn sm" data-act="w9p-tok-copy">${esc(IT("copy", "Copy"))}</button><button type="button" class="btn sm" data-act="w9p-tok-done">${esc(IT("done", "Done"))}</button></div>` : "";
    return `<p class="muted w9p-small">${esc(IT("tokHelp", "API tokens let scripts, shortcuts and other apps use your tasks through your Trellis Sync server's REST API (Authorization: Bearer <token>). Give each token only the access it needs; revoke it when you stop using it."))}</p>
      ${made}
      <div class="w9p-toks">${TK.busy && !TK.list ? `<p class="muted">${esc(IT("loading", "Loading…"))}</p>` : rows || `<p class="muted w9p-small" style="margin:0">${esc(IT("tokNone", "No API tokens yet."))}</p>`}</div>
      ${TK.err ? `<p class="fl-err w9p-small">${esc(TK.err)}</p>` : ""}
      <form class="w9p-tok-form" data-form="w9p-tok-new" autocomplete="off">
        <label class="lbl">${esc(IT("tokName", "Name"))}<input class="ctl" name="label" maxlength="100" placeholder="${esc(IT("tokNamePh", "e.g. Home Assistant"))}" required></label>
        <fieldset class="w9p-scopes"><legend class="lbl">${esc(IT("tokScopes", "Permissions"))}</legend>${SCOPES().map(([v, l, sub], i) => `<label class="switch"><input type="checkbox" name="scope" value="${v}" ${i === 0 ? "checked" : ""}><span>${esc(l)}<div class="sub">${esc(sub)}</div></span></label>`).join("")}</fieldset>
        <label class="lbl">${esc(IT("tokLimit", "Limit to projects (optional)"))}<select class="ctl" name="projects" multiple size="${Math.min(5, Math.max(2, projs.length))}">${projs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select><span class="muted w9p-small">${esc(IT("tokLimitSub", "Nothing selected = every project. A limited token sees and changes only tasks in these projects and can't read the whole library."))}</span></label>
        <label class="lbl">${esc(IT("tokExpiry", "Expires"))}<select class="ctl" name="expiry"><option value="30">${esc(IT("tokDays", "In {n} days", { n: 30 }))}</option><option value="7">${esc(IT("tokDays", "In {n} days", { n: 7 }))}</option><option value="90">${esc(IT("tokDays", "In {n} days", { n: 90 }))}</option><option value="365">${esc(IT("tokYear", "In a year"))}</option><option value="0">${esc(IT("tokNoExp", "Never"))}</option></select></label>
        <button class="btn sm primary" ${TK.busy ? "disabled" : ""}>${esc(IT("tokCreate", "Create token"))}</button>
      </form>`;
  }
  SETTINGS_SECTIONS.push({ id: "w9p-tokens", title: () => IT("tokTitle", "API tokens"), html: tokensHTML });
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF["w9p-tokens"] = "sync";
  ACT["form:w9p-tok-new"] = async f => {
    const scopes = [...f.querySelectorAll('input[name="scope"]:checked')].map(i => i.value);
    const projects = [...f.querySelectorAll('select[name="projects"] option:checked')].map(o => o.value);
    const days = +f.expiry.value; const label = f.label.value.trim();
    if (!label) { TK.err = IT("tokNeedName", "Give the token a name."); refreshSet(); return; }
    if (!scopes.length) { TK.err = IT("tokNeedScope", "Choose at least one permission."); refreshSet(); return; }
    TK.busy = true; TK.err = ""; refreshSet();
    try {
      const j = await api("/v1/api-tokens", { method: "POST", body: { label, scopes, projects, expiresInDays: days || null } });
      TK.made = j.token; await loadTokens(true);
    } catch (e) { TK.err = IT("tokMakeErr", "The token wasn't created: {msg}", { msg: e.message }); }
    finally { TK.busy = false; refreshSet(); }
  };
  ACT["w9p-tok-del"] = async el => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = IT("tokConfirm", "Confirm revoke"); el.classList.add("danger"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.textContent = IT("tokRevoke", "Revoke"); el.classList.remove("danger"); } }, 3500); return; }
    try { await api("/v1/api-tokens/" + encodeURIComponent(el.dataset.v), { method: "DELETE" }); toast(IT("tokRevoked", "Token revoked. Apps using it can no longer connect.")); }
    catch (e) { TK.err = IT("tokDelErr", "Couldn't revoke the token: {msg}", { msg: e.message }); }
    await loadTokens(true);
  };
  /* wave 12 (VK-S15): the token sits in a read-only field, not a text node, so the wave-11 redactor (which scrubs text in
     role=status elements) leaves the one-time token readable; without the Clipboard API (plain http) Copy selects the
     field and uses execCommand("copy"), so the real token is copied, never "[redacted]". */
  const tokCopyFallback = () => { const el = $1("#w9pSecret"); if (!el) return; el.value = TK.made || el.value; el.focus(); el.select(); try { el.setSelectionRange(0, el.value.length); } catch (e) { /* */ } let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* the selection stays for Ctrl+C */ } if (ok) toast(IT("copied", "Copied")); };
  ACT["w9p-tok-copy"] = () => { const v = TK.made || ""; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(() => toast(IT("copied", "Copied")), tokCopyFallback); else tokCopyFallback(); };
  ACT["w9p-tok-done"] = () => { TK.made = null; refreshSet(); };

  /* ======================================================================
     UNSPLASH through the sync server (operator key)
     ====================================================================== */
  const UN = { base: null, ok: null, pending: null };
  /** The sync server when it can search Unsplash (asked once per server), else null. → Promise */
  async function unsplashServer() {
    const srv = await server(); if (!srv) return null;
    if (UN.base === srv.base && UN.ok !== null) return UN.ok ? srv : null;
    if (!UN.pending) UN.pending = (async () => { try { const j = await api("/v1/unsplash"); UN.ok = !!(j && j.available); } catch (e) { UN.ok = false; } UN.base = srv.base; UN.pending = null; try { if (window.W7D && W7D.reUns) W7D.reUns(); } catch (e) { /* an extra on the page: it works without */ } })();
    await UN.pending; return UN.ok ? srv : null;
  }
  W.unsplashServer = unsplashServer;
  W.unsplashReady = () => { if (UN.ok === null && !UN.pending) unsplashServer(); return !!UN.ok; };
  W.unsplashPing = async dl => { try { if (!/^https:\/\/api\.unsplash\.com\//.test(String(dl || ""))) return false; const srv = await unsplashServer(); if (!srv) return false; await api("/v1/unsplash/download", { method: "POST", body: { url: dl } }); W.pinged = (W.pinged || 0) + 1; return true; } catch (e) { return false; } };
  Object.assign(W._h, { server, api, known: () => srvKnown }); // for js/notes/link-previews.js

  const css = document.createElement("style");
  css.textContent = `.w9p-small{font-size:12px}.w9p-toks{display:flex;flex-direction:column;gap:6px;margin:8px 0}.w9p-tok{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px}.w9p-tok-t{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center}.w9p-tok-t .muted{flex-basis:100%}.w9p-expired{opacity:.6}.w9p-sc{font-size:12px;padding:1px 6px}
  .w9p-tok-form{display:flex;flex-direction:column;gap:8px;margin-top:8px}.w9p-scopes{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:4px}.w9p-made{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.w9p-secret{display:block;width:100%;min-width:16em;box-sizing:border-box;user-select:all;margin-top:4px;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}`;
  document.head.appendChild(css);
})();
