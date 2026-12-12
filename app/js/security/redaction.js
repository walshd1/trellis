/* Secrets never shown or logged: the app's own credentials and well-known key shapes are redacted from toasts, status
 * messages, console output and the debug log (Redaction; W11X is the merged test hook). Before js/security/sanitizer.js. */
"use strict";
const Redaction = (function () {
  const SEC = Pipes.claimSecurity("redaction"); // first: before any other global is read (js/core/ui-base.js Pipes)
  /** @type {any} open namespace: other code adds members (window.W11X is any in app/types/globals.d.ts) */ const W = window.W11X = window.W11X || {};

  /* ======================================================================
     3. SECRET REDACTION
     ====================================================================== */
  const SECRETS = new Map(); // value → true (insertion order, capped); in memory only
  /** Remember a secret value to redact (trimmed; shorter than 8 characters or a bare Bearer / Basic is ignored); keeps
   * the 64 most recent. */
  function addSecret(v) {
    v = String(v == null ? "" : v).trim();
    if (v.length < 8 || /^(Bearer|Basic)$/i.test(v)) return;
    SECRETS.delete(v); SECRETS.set(v, true);
    while (SECRETS.size > 64) SECRETS.delete(SECRETS.keys().next().value);
  }
  W.addSecret = addSecret;
  const PATTERNS = [
    /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, // Anthropic / OpenAI style keys
    /\bAIza[0-9A-Za-z_-]{30,}/g, // Google API keys
    /\b(?:tapi|tcap|tcal|tmcp|tbrk|tmail|thin|whsec|ghp|gho|ghu|github_pat|glpat|xox[abprs])_[A-Za-z0-9_-]{12,}/g, // Trellis Sync, webhook, GitHub, GitLab, Slack tokens
    /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  ];
  const MARK = "[redacted]";
  /** Replace every remembered secret and every well-known key shape (PATTERNS) in s with the redaction mark, keeping a
   * leading Bearer / Basic / Token word. Non-strings pass through. */
  function redact(s) {
    if (typeof s !== "string" || !s) return s;
    let out = s;
    for (const v of SECRETS.keys()) if (out.includes(v)) out = out.split(v).join(MARK);
    for (const re of PATTERNS) { re.lastIndex = 0; out = out.replace(re, (m, w) => (w && /^(Bearer|Basic|Token)$/i.test(w) ? w + " " + MARK : MARK)); }
    return out;
  }
  W.redact = redact;
  /* the app's own credentials, learned from its requests (Authorization / API-key headers, ?key=) */
  const learn = (url, init) => {
    try {
      const h = init && init.headers; const get = k => (!h ? null : typeof h.get === "function" ? h.get(k) : h[k] || h[k.toLowerCase()] || null);
      ["Authorization", "x-api-key", "x-goog-api-key", "api-key", "X-Api-Key"].forEach(k => { const v = get(k); if (v) { addSecret(String(v).replace(/^(Bearer|Basic|Token)\s+/i, "")); } });
      const u = String(url && url.url ? url.url : url || ""); const m = /[?&](?:key|api_key|token|access_token)=([^&#]+)/.exec(u); if (m) addSecret(decodeURIComponent(m[1]));
      const b = init && init.body; const mb = /(?:^|&)(?:refresh_token|token)=([^&]+)/.exec(typeof b === "string" ? b : b instanceof URLSearchParams ? b.toString() : ""); if (mb) addSecret(decodeURIComponent(mb[1].replace(/\+/g, " "))); // OAuth refresh tokens in a form body
    } catch (e) { /* never break a request */ }
  };
  W.learn = learn; // native HTTP: platform.js
  if (typeof window.fetch === "function" && !window.fetch._w11x) {
    const f0 = window.fetch;
    // a request to a known Trellis Sync server's API goes through its identity checks (js/sync/trellis-sync-http.js viaTrust,
    // docs/SECURITY-MODEL.md 5h); the page keeps this one fetch wrapper
    const f1 = function (url, init) { learn(url, init); return typeof TrellisSyncHttp !== "undefined" && TrellisSyncHttp.viaTrust ? TrellisSyncHttp.viaTrust(f0.bind(window), url, init) : f0.apply(this, arguments); };
    f1._w11x = true; window.fetch = f1;
  }
  /* the sync passphrase and the AI key pass through these on their way to being used */
  if (typeof SyncEnc !== "undefined" && SyncEnc && !SyncEnc._w11x) {
    ["enable", "unlock", "withPassphrase", "rotate"].forEach(k => { const f = SyncEnc[k]; if (typeof f !== "function") return; SyncEnc[k] = function (pass) { if (typeof pass === "string") addSecret(pass); return f.apply(this, arguments); }; });
    SyncEnc._w11x = true;
  }
  if (typeof ACT !== "undefined") {
    /** Wrap ACT[name] once so the value pick(el) returns (a key or token typed into that field) is remembered as a
     * secret before the original handler runs. */
    const wrapAct = (name, pick) => { const f = ACT[name]; if (typeof f !== "function" || f._w11x) return; const g = function (el) { try { const v = pick(el); if (v) addSecret(v); } catch (e) { /* */ } return f.apply(this, arguments); }; g._w11x = true; ACT[name] = g; };
    // afa-key and pf-secret are defined after this file loads, so their handlers also call W11X.addSecret themselves
    // (test/secret-fields.test.js); the wraps here cover a build that defines them earlier
    wrapAct("afa-key", el => el && el.value); // js/ai/ai-writer.js API key field
    wrapAct("pf-secret", el => el && el.value); // js/platform/platform.js secrets (tokens, passwords, AI key in the apps)
    wrapAct("w5d-srv", el => el && el.dataset && el.dataset.k === "token" && el.value);
  }
  /* toasts: the first thing toast() does (js/core/core.js Pipes "toast:msg"), before every "toast:show" listener; a throw leaves
     toast (SECURITY), so nothing unredacted is shown */
  SEC.add("toast:msg", m => (typeof m === "string" ? redact(m) : m));
  if (window.toast) window.toast._w11x = true; // (tests: toasts go through the redaction)
  ["log", "info", "warn", "error", "debug"].forEach(k => {
    const c0 = console[k]; if (typeof c0 !== "function" || c0._w11x) return;
    const c1 = function () { const a = [...arguments].map(x => (typeof x === "string" ? redact(x) : x instanceof Error && redact(String(x.message)) !== String(x.message) ? redact(String(x.stack || x.message)) : x)); return c0.apply(console, a); };
    c1._w11x = true; console[k] = c1;
  });
  /* every debug-log entry (js/io/recovery-snapshots.js Pipes "dlog:msg"): window.dlog / dlog, that file's own entries (window
     errors, unhandled rejections, console output) and js/views/view-options.js's (recoverySnapshots.log) */
  SEC.add("dlog:msg", m => redact(String(m == null ? "" : m)));
  /* status messages, alerts and toasts on screen */
  const MSG_SEL = '[role="status"],[role="alert"],.toast,#toast,.px-msg,.fl-err,.afa-msg,.err';
  /** Redact the text nodes of message elements (MSG_SEL: toasts, status lines …) inside root, in place. */
  function redactIn(root) {
    if (!SECRETS.size && !root.textContent) return;
    try {
      const els = root.matches && root.matches(MSG_SEL) ? [root] : [];
      root.querySelectorAll(MSG_SEL).forEach(e => els.push(e));
      els.forEach(e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { const r = redact(t.nodeValue); if (r !== t.nodeValue) t.nodeValue = r; } });
    } catch (e) { /* detached */ }
  }
  // text changed in place (a status line updated without a new element)
  try { new MutationObserver(recs => { for (const r of recs) { const p = r.target && r.target.parentElement; if (p && p.closest && p.closest(MSG_SEL)) { const v = redact(r.target.nodeValue); if (v !== r.target.nodeValue) r.target.nodeValue = v; } } }).observe(document.documentElement, { characterData: true, subtree: true }); } catch (e) { /* no DOM */ }
  return { addSecret, redact, redactIn };
})();
