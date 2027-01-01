/* The Trellis Sync server on the plain web page, with "Allow insecure connections" (W5D; prefix w5d) and an optional backup
 * server address (package n-ha; strings ha.*): syncs fail over to it through TrellisSyncHttp.createFailoverProvider (state in
 * META syncHa: the active address and the highest server epoch seen), Settings → Sync and the shell's sync label say
 * "Synced through the backup server", and "Use the main server again" goes back once the main address is the primary.
 * Loads at start-up (index.html). Emits Hooks w5dServer:url (a new server address saved). ACT w5d-srv, w5d-srv-insecure, w5d-ha-main …. Tests: test/w13-wave-e.smoke.js,
 * test/render-safety.smoke.js, test/wave5-data.smoke.js, test/sync-failover.smoke.js. */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { META, refresh, sw, msgHTML } = W._h;

  /* ======================================================================
     TRELLIS SYNC SERVER ON THE PLAIN WEB PAGE + "ALLOW INSECURE CONNECTIONS (HTTP)" (Mindwtr A19)
     ====================================================================== */
  // The native Trellis apps only: desktop (Tauri) and mobile (Capacitor). The installed web app (TRELLIS_PLATFORM "pwa") is a
  // browser page, so it is not one of them (same fix as js/platform/web-push-settings.js after audit round 8; wave 11).
  const apps = () => {
    const w = window;
    if ((w.__TAURI__ && w.__TAURI__.core) || (w.Capacitor && typeof w.Capacitor.isNativePlatform === "function" && w.Capacitor.isNativePlatform())) return true;
    return ["desktop", "android", "ios", "mobile"].includes(w.TRELLIS_PLATFORM);
  };
  const webDirect = () => !apps() && !(window.claude && window.claude.use) && typeof fetch === "function";
  /** Whether a host name or IP is local or private (localhost, .local / .lan / home.arpa, loopback, RFC 1918,
   * link-local, CGNAT, IPv6 loopback / ULA / link-local), where plain HTTP may be allowed. */
  function isPrivateHost(host) {
    const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || /\.(localhost|local|lan|home\.arpa)$/.test(h)) return true;
    const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (v4) { const a = +v4[1], b = +v4[2]; return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
    if (h.includes(":")) return h === "::1" || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h);
    return false;
  }
  /** "" when the sync address may be used; otherwise the reason. */
  function checkSyncUrl(raw, allowInsecure) {
    let u; try { u = new URL(raw); } catch (e) { return W5("urlFull", "Enter a full address that starts with https://"); }
    if (u.protocol === "https:") return "";
    if (u.protocol === "http:") return isPrivateHost(u.hostname) || allowInsecure ? "" : W5("urlHttp", "Use an https:// address. Plain http only works for addresses on your local network, or turn on “Allow insecure connections (HTTP)”.");
    return W5("urlFull", "Enter a full address that starts with https://");
  }
  W.checkSyncUrl = checkSyncUrl;
  const srvCfg = () => META().get("w5dServer", {}) || {};
  const srvSet = patch => META().set("w5dServer", Object.assign({}, srvCfg(), patch));
  /** The self-hosted sync provider for the web page from the saved server address and token; throws selection_required
   * when the address, token or HTTPS check fails. */
  function webClient() {
    const c = srvCfg(); const base = String(c.url || "").trim().replace(/(?<!\/)\/+$/, "");
    if (!base) throw { code: "selection_required", message: W5("needUrl", "Enter your sync server address first.") };
    const bad = checkSyncUrl(base, !!c.allowInsecure); if (bad) throw { code: "selection_required", message: bad };
    if (!c.token) throw { code: "selection_required", message: W5("needToken", "Enter the access token first.") };
    if (typeof TrellisSyncHttp === "undefined") throw { code: "tool_error", message: "sync client missing" };
    const backup = String(c.backupUrl || "").trim().replace(/(?<!\/)\/+$/, "");
    const badB = backup ? checkSyncUrl(backup, !!c.allowInsecure) : "";
    if (badB) throw { code: "selection_required", message: badB };
    return TrellisSyncHttp.createFailoverProvider({ mainUrl: base, backupUrl: backup, token: c.token, fetch: W.fetch || undefined, state: haState(base), onSwitch: () => { refresh(); scheduleRender(); } });
  }
  /* ---------- the backup server (package n-ha) ---------- */
  /** The failover state of the main address base ({get, set}, META syncHa; a new main address starts over). */
  function haState(base) {
    const get = () => { const h = META().get("syncHa", null); return h && h.lib === base ? h : { lib: base, active: "main", epoch: 0 }; };
    return { get, set: p => META().set("syncHa", Object.assign({}, get(), p, { lib: base })) };
  }
  /** Whether syncs currently go through the backup address. */
  const viaBackup = () => { const c = srvCfg(); const h = META().get("syncHa", null); return !!(c.backupUrl && h && h.active === "backup" && h.lib === String(c.url || "").trim().replace(/(?<!\/)\/+$/, "")); };
  /** The server address requests should use now: the backup while syncs fail over to it, else the main address. */
  W.activeBase = base => (viaBackup() ? String(srvCfg().backupUrl).trim().replace(/(?<!\/)\/+$/, "") : base);
  W.viaBackup = viaBackup;
  /** Settings → Sync: the backup address field and, while it is in use, the notice with "Use the main server again". */
  function backupHTML() {
    const c = srvCfg(); const HA = LXP("ha.");
    const note = viaBackup() ? `<div class="px-msg w5d-ha" role="status" data-w5d-ha="backup"><b>${esc(HA("via", "Synced through the backup server"))}</b> ${esc(HA("viaSub", "The main server address isn't answering as the main server, so Trellis uses the backup. It goes back on its own once the main server answers again."))} <button type="button" class="btn sm" data-act="w5d-ha-main">${esc(HA("goMain", "Use the main server again"))}</button></div>` : "";
    return `<label class="w5d-ha-f">${esc(HA("backupUrl", "Backup server address (optional)"))}<input class="ctl" type="url" data-act-change="w5d-srv" data-k="backupUrl" value="${esc(c.backupUrl || "")}" placeholder="https://sync2.example.com" spellcheck="false"><span class="muted w5d-note">${esc(HA("backupSub", "A warm standby of your sync server. If the server address stops answering or says it is a standby, Trellis switches to the backup once it answers as the main server. The same token works on both."))}</span></label>${note}${msgHTML("ha")}`;
  }
  ACT["w5d-ha-main"] = async () => {
    const HA = LXP("ha.");
    try { const r = await webClient().failover.goMain(); W.msg.ha = { msg: r.ok ? HA("goMainOk", "Back on the main server.") : HA("goMainNo", "The main server address isn't answering as the main server yet, so Trellis stays on the backup."), kind: r.ok ? "ok" : "err" }; }
    catch (e) { W.msg.ha = { msg: String((e && e.message) || e), kind: "err" }; }
    refresh(); scheduleRender();
  };
  /* the shell's sync label (watched by the sync live region, js/core/a11y.js) says when syncs go through the backup */
  Hooks.on("render:after", () => {
    const el = document.getElementById("sync"); if (!el) return;
    let tag = el.querySelector(".w5d-ha-via"); const on = viaBackup();
    if (!on) { if (tag) tag.remove(); return; }
    if (!tag) { tag = document.createElement("span"); tag.className = "w5d-ha-via"; el.appendChild(tag); }
    const t = " · " + LXP("ha.")("via", "Synced through the backup server"); if (tag.textContent !== t) tag.textContent = t;
  });
  /** The "Allow insecure connections (HTTP)" switch, with a warning while it is on. */
  function insecureHTML(on) {
    return sw("w5d-srv-insecure", on, W5("insecure", "Allow insecure connections (HTTP)"), W5("insecureSub", "Lets this device use a plain http:// sync address on any host, such as a VPN or Tailscale name. Your tasks and access token then travel unencrypted, so use it only on a network you trust. Addresses on your local network work without it."))
      + (on ? `<p class="px-msg err w5d-warn" role="alert">${esc(W5("insecureWarn", "Insecure connections are allowed on this device: anyone on the network path can read your tasks and token."))}</p>` : "")
      + (window.TrellisDevices && TrellisDevices.fpLine ? TrellisDevices.fpLine(srvCfg().url) : ""); // the pinned server fingerprint: tampering on plain http shows (docs/SECURITY-MODEL.md 5h)
  }
  /** The self-hosted server form for the web page: address, access token (never shown back), the insecure switch and
   * its message. */
  function serverFormHTML() {
    const c = srvCfg();
    return `<p class="muted w5d-note">${esc(W5("srvNote", "Talks to your self-hosted Trellis Sync server directly. The server must allow this page's address (CORS); the web app served by the server itself always can."))}</p>
      <div class="fl-grid"><label>${esc(W5("srvUrl", "Server address"))}<input class="ctl" type="url" data-act-change="w5d-srv" data-k="url" value="${esc(c.url || "")}" placeholder="https://sync.example.com" spellcheck="false"></label>
      <label>${esc(W5("srvToken", "Access token"))}<input class="ctl" type="password" data-act-change="w5d-srv" data-k="token" value="" placeholder="${c.token ? esc(W5("tokenSaved", "Saved. Type to replace")) : ""}" autocomplete="off"></label></div>
      ${backupHTML()}${insecureHTML(!!c.allowInsecure)}${msgHTML("srv")}`;
  }
  ACT["w5d-srv"] = el => { const k = el.dataset.k; const v = el.value.trim(); if (k === "token") { if (!v) return; el.value = ""; } const go = () => { srvSet({ [k]: v }); if (k === "url") Hooks.emit("w5dServer:url", v); if (k === "url" || k === "backupUrl") { const bad = v ? checkSyncUrl(v, !!srvCfg().allowInsecure) : ""; W.msg[k === "url" ? "srv" : "ha"] = bad ? { msg: bad, kind: "err" } : null; } refresh(); }; if (k === "url") syncMove({ server: v }, go, refresh); else go(); };
  ACT["w5d-srv-insecure"] = el => { srvSet({ allowInsecure: !!el.checked }); const u = srvCfg().url; W.msg.srv = u && checkSyncUrl(u, !!el.checked) ? { msg: checkSyncUrl(u, !!el.checked), kind: "err" } : null; refresh(); };
  if (typeof registerSyncProvider === "function") {
    registerSyncProvider({
      id: "selfhosted-web", label: "Trellis Sync Server (direct)", kind: "server",
      available: () => webDirect(),
      settingsHTML: serverFormHTML,
      deltaClient: () => webClient(), // delta sync (js/sync/sync-delta.js): POST /v1/delta on the same server
      async sync(local, ctx = {}) {
        const c = webClient();
        try {
          if (typeof TrellisSync !== "undefined" && TrellisSync.getCodec && TrellisSync.getCodec().on) return await TrellisSync.runServerSync({ client: c, local, since: ctx.since, now: ctx.now });
          const res = await c.push(local, ctx.deltaQuery ? { query: ctx.deltaQuery } : {}); // ?delta=<node>:<seq>: the snapshot exchange of a delta device
          const delta = res && res.delta ? res.delta : undefined;
          // the server says its merged copy is exactly what we sent: nothing to download (wave 11, js/core/render-perf.js)
          if (res && res.upToDate === true) return { merged: local, stats: res.stats ? res.stats : undefined, delta };
          const { snapshot } = await c.pull();
          return { merged: snapshot, stats: res && res.stats ? res.stats : undefined, delta };
        } catch (e) {
          if (e && (e.code === "needs_passphrase" || e.code === "bad_passphrase" || e.code === "no_crypto")) throw e;
          if (e && e.status === 409 && e.body && e.body.encrypted) throw e;
          throw { code: e && (e.status === 401 || e.status === 403) ? "needs_reauth" : e && e.status === 0 ? "server_unavailable" : "tool_error", message: String((e && e.message) || "The Trellis Sync server didn't respond."), status: e && e.status, body: e && e.body }; // status, body: js/sync/devices.js reads a removal from them
        }
      },
    });
  }
  Object.assign(W._h, { srvCfg, webClient }); // for js/tasks/email-reminders.js

  const st = document.createElement("style");
  st.textContent = `.w5d-ha-f{display:flex;flex-direction:column;gap:2px;margin:6px 0}.w5d-ha{margin:6px 0}.w5d-note{margin:0;font-size:12px}.w5d-warn{margin:4px 0 0}.w5d-mail .fl-grid{margin:0}`;
  document.head.appendChild(st);
})();
