/* E-mail reminders and digest through the sync server (W5D; prefix w5d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5d-mail-load, w5d-mail-test, w5d-mail-digest, form:w5d-mail. Registers: SETTINGS_SECTIONS.
 * Tests: wave5-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { cat, refresh, msgHTML, say } = W._h;

  const { srvCfg, webClient } = W._h; // from js/sync/server-on-web.js
  /* ======================================================================
     4. E-MAIL REMINDERS AND DIGEST ON THE SYNC SERVER (Vikunja VK-D04)
     ====================================================================== */
  const unwrap = r => { const p = r && typeof r === "object" && "payload" in r ? r.payload : r; if (!p) return null; if (p.structuredContent) return p.structuredContent; const tx = Array.isArray(p.content) ? p.content.filter(c => c && c.type === "text").map(c => c.text).join("") : null; if (tx) { const r = SafeJSON.parse(tx, { maxBytes: 1048576, maxDepth: 32 }); return r.ok ? r.value : { error: tx }; } return p; };
  /** The sync server this device talks to: {kind:"http", client} | {kind:"mcp", mcp} | null. */
  async function serverRoute() {
    const c = srvCfg();
    if (c.url && c.token) return { kind: "http", client: webClient() };
    if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.selfHostedClient) {
      try { const cl = await TrellisPlatform.selfHostedClient(); if (cl && typeof cl.request === "function") return { kind: "http", client: cl }; } catch (e) { /* not set up in the apps */ }
    }
    const m = typeof syncGetMcp === "function" ? await syncGetMcp() : (window.claude && window.claude.use ? await Promise.resolve(window.claude.use("mcp")).catch(() => null) : null);
    if (m && typeof m.callTool === "function") return { kind: "mcp", mcp: m };
    return null;
  }
  /** op: "get" | "save" | "test" | "digest". Returns {smtpConfigured, email, ...}. */
  async function mailCall(op, email) {
    const r = await serverRoute(); W.calls.push({ op, via: r && r.kind });
    if (!r) throw { code: "no_server" };
    if (r.kind === "http") {
      const req = (m, p, body) => r.client.request(m, p, body === undefined ? {} : { body }).then(x => x.json);
      if (op === "save") return req("PATCH", "/v1/integrations", { email });
      if (op === "test") { const t = await req("POST", "/v1/integrations/email/test", {}); return Object.assign(await req("GET", "/v1/integrations"), { test: t }); }
      if (op === "digest") { const d = await req("POST", "/v1/integrations/email/digest", {}); return Object.assign(await req("GET", "/v1/integrations"), { digest: d }); }
      return req("GET", "/v1/integrations");
    }
    const args = op === "save" ? { email } : op === "test" ? { test: true } : op === "digest" ? { digest: true } : {};
    let res; try { res = await r.mcp.callTool("Trellis Sync", "trellis_notifications", args); } catch (e) { throw { code: (e && e.code) || "tool_error", message: String((e && e.message) || e) }; }
    const d = unwrap(res) || {};
    if ((res && res.isError) || d.error) throw { code: "tool_error", status: d.status, message: d.error || "the server refused" };
    return d;
  }
  W.mailCall = mailCall;
  /** Why an e-mail settings call failed, as a sentence (no server, mail not set up on the server, unauthorised, offline…). */
  function mailErr(e) {
    const c = e && e.code; const st = e && e.status;
    if (c === "no_server") return W5("mailNoServer", "Connect a Trellis Sync server first (Settings → Sync), or add the “Trellis Sync” connector in claude.ai.");
    if (st === 501 || /isn't configured|SMTP/i.test(String(e && e.message))) return W5("mailNoSmtp", "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST on the server (see its README).");
    if (st === 401 || st === 403 || c === "needs_reauth") return W5("mailAuth", "The sync server refused the access token.");
    if (c === "selection_required") return String(e.message);
    return W5("mailErr", "The sync server reported a problem: {msg}", { msg: String((e && e.message) || c || "unknown").slice(0, 200) });
  }
  const mailView = () => W.mail || null;
  /** Run an e-mail settings call (load, save, test) on the sync server, keeping its result or error for the section and redrawing it. */
  async function mailRun(op, email) {
    if (W.busy.mail) return; W.busy.mail = true; refresh();
    try {
      const v = await mailCall(op, email); W.mail = { smtpConfigured: !!v.smtpConfigured, email: Object.assign({ to: "", reminders: false, digest: false, digestTime: "08:00" }, v.email || {}) };
      const msg = op === "save" ? W5("mailSaved", "Saved on your sync server.") : op === "test" ? W5("mailTestSent", "Test e-mail sent to {to}.", { to: W.mail.email.to }) : op === "digest" ? W5("mailDigestSent", "Digest sent ({n} tasks).", { n: v.digest ? (v.digest.overdue || 0) + (v.digest.today || 0) : 0 }) : (W.mail.smtpConfigured ? "" : W5("mailNoSmtp", "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST on the server (see its README)."));
      W.msg.mail = msg ? { msg, kind: op === "get" && !W.mail.smtpConfigured ? "err" : "ok" } : null;
    } catch (e) { W.msg.mail = { msg: mailErr(e), kind: "err" }; }
    finally { W.busy.mail = false; refresh(); }
  }
  W.mailRun = mailRun;
  /** Settings → E-mail reminders: address, reminders and digest switches, digest time, Save / Send test, and the server's status. */
  function mailHTML() {
    const v = mailView(); const e = (v && v.email) || {}; const dis = W.busy.mail ? "disabled" : "";
    const body = v ? `<div class="fl-grid"><label>${esc(W5("mailTo", "Send to"))}<input class="ctl" type="email" name="to" value="${esc(e.to || "")}" placeholder="you@example.com" autocomplete="email"></label>
        <label>${esc(W5("mailTime", "Digest time"))}<input class="ctl" type="time" name="digestTime" value="${esc(e.digestTime || "08:00")}"></label></div>
        <label class="switch"><input type="checkbox" name="reminders" ${e.reminders ? "checked" : ""}><span>${esc(W5("mailRem", "E-mail me reminders when they come due"))}</span></label>
        <label class="switch"><input type="checkbox" name="digest" ${e.digest ? "checked" : ""}><span>${esc(W5("mailDigest", "Daily digest of overdue and due-today tasks"))}<div class="sub">${esc(W5("mailDigestSub", "Includes planned dates (Todoist-style dates) that are due today."))}</div></span></label>
        <div class="fl-inline"><button class="btn primary" type="submit" ${dis}>${esc(W5("mailSave", "Save"))}</button><button type="button" class="btn sm" data-act="w5d-mail-test" ${dis || !e.to ? "disabled" : ""}>${esc(W5("mailTest", "Send a test e-mail"))}</button><button type="button" class="btn sm" data-act="w5d-mail-digest" ${dis || !e.to ? "disabled" : ""}>${esc(W5("mailDigestNow", "Send the digest now"))}</button></div>`
      : `<div class="fl-inline"><button type="button" class="btn primary" data-act="w5d-mail-load" ${dis}>${esc(W.busy.mail ? W5("mailLoading", "Asking your sync server…") : W5("mailLoad", "Show my e-mail settings"))}</button></div>`;
    return `<p class="muted w5d-note">${esc(W5("mailNote", "Your Trellis Sync server can e-mail you reminders and a daily digest, even while Trellis is closed. These settings live on the server."))}</p>
      <form class="stack w5d-mail" data-form="w5d-mail">${body}</form>${msgHTML("mail")}`;
  }
  cat("w5d-mail", "reminders");
  SETTINGS_SECTIONS.push({ id: "w5d-mail", title: () => W5("mailTitle", "E-mail notifications"), html: mailHTML });
  ACT["w5d-mail-load"] = () => mailRun("get");
  ACT["w5d-mail-test"] = () => mailRun("test");
  ACT["w5d-mail-digest"] = () => mailRun("digest");
  ACT["form:w5d-mail"] = f => {
    const to = f.to ? f.to.value.trim() : ""; const email = { to, reminders: !!(f.reminders && f.reminders.checked), digest: !!(f.digest && f.digest.checked), digestTime: (f.digestTime && f.digestTime.value) || "08:00" };
    if ((email.reminders || email.digest) && !to) {
      // w6d (VK-D04 bug): keep what the user just ticked/typed when the form re-renders with the error.
      if (W.mail) W.mail = Object.assign({}, W.mail, { email: Object.assign({}, W.mail.email, email) });
      say("mail", W5("mailNeedTo", "Enter the address to send to first."), "err"); return;
    }
    mailRun("save", email);
  };
})();
