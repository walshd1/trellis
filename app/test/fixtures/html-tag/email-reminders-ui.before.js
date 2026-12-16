/* Fixture for app/test/html-tag.smoke.js (HT-59): js/tasks/email-reminders-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* E-mail reminders and digest through the sync server (W5D; prefix w5d): the settings section and its actions.
 * Loads lazily (Lazy.group "w5d-mail" in js/tasks/email-reminders.js): on the first view of its Settings section or one of
 * its ACT names, and for a confirmation link (#trellis-vmail=, js/sync/account.js).
 * ACT handlers: w5d-mail-load, w5d-mail-test, w5d-mail-digest, w5d-mail-verify, w5d-mail-confirm, form:w5d-mail.
 * API: W5D.mailCall, W5D.mailRun, W5D.mailHTML, W5D.mailConfirm(code). Tests: wave5-data.smoke.js, wave6-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W5D) return;
  const W = W5D;
  const W5 = LXP("w5d.");
  const { refresh, msgHTML, say } = W._h;

  const { srvCfg, webClient } = W._h; // from js/sync/server-on-web.js
  /* ======================================================================
     E-MAIL REMINDERS AND DIGEST ON THE SYNC SERVER (Vikunja VK-D04)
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
  /** op: "get" | "save" | "test" | "digest" | "verify" (send the confirmation e-mail) | "confirm" (its code, in arg). Returns {smtpConfigured, email, ...}. */
  async function mailCall(op, email) {
    const r = await serverRoute();
    if (!r) throw { code: "no_server" };
    if (r.kind === "http") {
      const req = (m, p, body) => r.client.request(m, p, body === undefined ? {} : { body }).then(x => x.json);
      if (op === "save") return req("PATCH", "/v1/integrations", { email });
      if (op === "test") { const t = await req("POST", "/v1/integrations/email/test", {}); return Object.assign(await req("GET", "/v1/integrations"), { test: t }); }
      if (op === "digest") { const d = await req("POST", "/v1/integrations/email/digest", {}); return Object.assign(await req("GET", "/v1/integrations"), { digest: d }); }
      if (op === "verify" || op === "confirm") { const x = await req("POST", "/v1/integrations/email/" + op, op === "confirm" ? { token: email } : {}); return Object.assign(await req("GET", "/v1/integrations"), { [op]: x }); }
      return req("GET", "/v1/integrations");
    }
    const args = op === "save" ? { email } : op === "test" ? { test: true } : op === "digest" ? { digest: true } : op === "verify" ? { verify: true } : op === "confirm" ? { confirm: email } : {};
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
    const why = String((e && e.body && e.body.code) || (e && e.message) || "");
    if (why === "mail_unverified" || (st === 403 && /confirm/i.test(why))) return W5("mailUnverifiedErr", "Confirm the address first: open the link in the confirmation e-mail, or send it again.");
    if (why === "verify_invalid" || (st === 400 && /confirmation/i.test(why))) return W5("mailCodeBad", "That confirmation code is not valid any more. Send a new one.");
    if (st === 429) return W5("mailRate", "Too many e-mails were sent. Try again later.");
    if (st === 401 || st === 403 || c === "needs_reauth") return W5("mailAuth", "The sync server refused the access token.");
    if (c === "selection_required") return String(e.message);
    return W5("mailErr", "The sync server reported a problem: {msg}", { msg: String((e && e.message) || c || "unknown").slice(0, 200) });
  }
  const mailView = () => W.mail || null;
  /** Run an e-mail settings call (load, save, test) on the sync server, keeping its result or error for the section and redrawing it. */
  async function mailRun(op, email) {
    if (W.busy.mail) return; W.busy.mail = true; refresh();
    try {
      let v = await mailCall(op, email);
      // a new address: send its confirmation at once (the server sends nothing else to it until it is confirmed)
      if (op === "save" && v.smtpConfigured && v.email && v.email.to && v.email.verified === false && !v.email.verifyPending) { try { v = await mailCall("verify"); op = "verify"; } catch (e) { /* the button below sends it again */ } }
      W.mail = { smtpConfigured: !!v.smtpConfigured, email: Object.assign({ to: "", reminders: false, digest: false, digestTime: "08:00" }, v.email || {}) };
      const msg = op === "verify" ? W5("mailVerifySent", "We sent a confirmation link to {to}. Open it to start getting e-mail.", { to: W.mail.email.to }) : op === "confirm" ? W5("mailConfirmed", "Address confirmed.") : op === "save" ? W5("mailSaved", "Saved on your sync server.") : op === "test" ? W5("mailTestSent", "Test e-mail sent to {to}.", { to: W.mail.email.to }) : op === "digest" ? W5("mailDigestSent", "Digest sent ({n} tasks).", { n: v.digest ? (v.digest.overdue || 0) + (v.digest.today || 0) : 0 }) : (W.mail.smtpConfigured ? "" : W5("mailNoSmtp", "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST on the server (see its README)."));
      W.msg.mail = msg ? { msg, kind: op === "get" && !W.mail.smtpConfigured ? "err" : "ok" } : null;
    } catch (e) { W.msg.mail = { msg: mailErr(e), kind: "err" }; }
    finally { W.busy.mail = false; refresh(); }
  }
  W.mailRun = mailRun;
  /** The address is not confirmed yet (the server says verified: false): a note, "send it again", and a field for the code
   *  from the e-mail (for a link opened on another device). */
  function unconfirmedHTML(e, dis) {
    if (!e.to || e.verified !== false) return "";
    return `<div class="w5d-unconf" role="status"><p class="muted w5d-warn">${esc(e.verifyPending ? W5("mailPending", "Not confirmed yet: open the link we sent to {to}. Until then nothing else is sent there.", { to: e.to }) : W5("mailUnconfirmed", "{to} is not confirmed yet, so nothing is sent there.", { to: e.to }))}</p>
      <div class="fl-inline"><button type="button" class="btn sm" data-act="w5d-mail-verify" ${dis}>${esc(e.verifyPending ? W5("mailResend", "Send the confirmation again") : W5("mailVerify", "Send a confirmation link"))}</button>
      <input class="ctl" name="code" maxlength="60" spellcheck="false" autocomplete="off" placeholder="tmv_…" aria-label="${esc(W5("mailCode", "Code from the e-mail"))}"><button type="button" class="btn sm" data-act="w5d-mail-confirm" ${dis}>${esc(W5("mailConfirm", "Confirm"))}</button></div></div>`;
  }
  /** Settings → E-mail reminders: address, reminders and digest switches, digest time, Save / Send test, and the server's status. */
  function mailHTML() {
    const v = mailView(); const e = (v && v.email) || {}; const dis = W.busy.mail ? "disabled" : ""; const ok = e.to && e.verified !== false;
    const body = v ? `<div class="fl-grid"><label>${esc(W5("mailTo", "Send to"))}<input class="ctl" type="email" name="to" value="${esc(e.to || "")}" placeholder="you@example.com" autocomplete="email"></label>
        <label>${esc(W5("mailTime", "Digest time"))}<input class="ctl" type="time" name="digestTime" value="${esc(e.digestTime || "08:00")}"></label></div>
        <label class="switch"><input type="checkbox" name="reminders" ${e.reminders ? "checked" : ""}><span>${esc(W5("mailRem", "E-mail me reminders when they come due"))}</span></label>
        <label class="switch"><input type="checkbox" name="digest" ${e.digest ? "checked" : ""}><span>${esc(W5("mailDigest", "Daily digest of overdue and due-today tasks"))}<div class="sub">${esc(W5("mailDigestSub", "Includes planned dates (Todoist-style dates) that are due today."))}</div></span></label>
        ${unconfirmedHTML(e, dis)}
        <div class="fl-inline"><button class="btn primary" type="submit" ${dis}>${esc(W5("mailSave", "Save"))}</button><button type="button" class="btn sm" data-act="w5d-mail-test" ${dis || !ok ? "disabled" : ""}>${esc(W5("mailTest", "Send a test e-mail"))}</button><button type="button" class="btn sm" data-act="w5d-mail-digest" ${dis || !ok ? "disabled" : ""}>${esc(W5("mailDigestNow", "Send the digest now"))}</button></div>`
      : `<div class="fl-inline"><button type="button" class="btn primary" data-act="w5d-mail-load" ${dis}>${esc(W.busy.mail ? W5("mailLoading", "Asking your sync server…") : W5("mailLoad", "Show my e-mail settings"))}</button></div>`;
    return `<p class="muted w5d-note">${esc(W5("mailNote", "Your Trellis Sync server can e-mail you reminders and a daily digest, even while Trellis is closed. These settings live on the server."))}</p>
      <form class="stack w5d-mail" data-form="w5d-mail">${body}</form>${msgHTML("mail")}`;
  }
  W.mailHTML = mailHTML;
  /** A confirmation code from the e-mail's link: open Settings → E-mail notifications and confirm it on the sync server. */
  W.mailConfirm = code => { try { go("settings/reminders"); } catch (e) { /* no router yet */ } return mailRun("confirm", code); };
  ACT["w5d-mail-load"] = () => mailRun("get");
  ACT["w5d-mail-test"] = () => mailRun("test");
  ACT["w5d-mail-digest"] = () => mailRun("digest");
  ACT["w5d-mail-verify"] = () => mailRun("verify");
  ACT["w5d-mail-confirm"] = el => { const f = el.closest("form"); const c = f && f.code ? f.code.value.trim() : ""; if (!/^tmv_[A-Za-z0-9_-]{43}$/.test(c)) { say("mail", W5("mailCodeBad", "That confirmation code is not valid any more. Send a new one."), "err"); return; } mailRun("confirm", c); };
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
