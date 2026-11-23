/* Trellis wave 11 security pass, app side (prefix w11x). Tests: test/wave11-sec.smoke.js (W11X-xx), test/wave11-sec.test.js.
 * Threat model and the list of mitigations: docs/SECURITY-MODEL.md.
 *
 *  1. One HTML sanitiser for everything rendered from Markdown or HTML (window.TrellisSanitize.html): DOMPurify when it
 *     loaded, then an allow-list walker that also works offline (tags, attributes, URL schemes; data-* only where a caller
 *     allows them, so pasted HTML can't carry the app's own data-act="…" buttons); js/notes/pages.js uses it when
 *     DOMPurify is missing. notesMarkdownHTML (notes, comments, AI answers and chat, Markdown previews) gets a final scrub
 *     (scrubHTML) that removes whatever can act on its own and keeps its renderers' rich markup; since red-team round 2 it
 *     also removes <style>, keeps only allow-listed inline CSS (TrellisSafe.css) and quiets remote media (TrellisSafe.quietMedia).
 *  2. A DOM safety net: a MutationObserver strips inline event handlers, javascript:/vbscript:/data:text/html URLs, stray
 *     iframes, <object>/<embed> with unsafe sources, and late <base>/<meta http-equiv> from anything the app renders
 *     (transclusions, link-preview cards, imported Notion / Obsidian pages and plug-in dialogs included). Plug-in frames
 *     in #oxPluginHost (sandbox="allow-scripts", no same origin) are left alone. Inside rendered notes and AI answers it
 *     also removes <style>, unsafe inline CSS and remote media preloads.
 *  3. Secrets never shown or logged: the AI key, the sync passphrase, server and API tokens the app sends (learned from its
 *     own requests, kept in memory only) and well-known key shapes are redacted from toasts, status messages, console
 *     output and the debug log.
 *  4. Sync warnings: files left out because encryption is on and they were plain or rolled back (js/sync/sync.js) show a toast.
 *  5. Settings → Sync: "Change sync passphrase" (key rotation, SyncEnc.rotate in js/sync/sync.js).
 */
"use strict";
(function () {
  const W = window.W11X = window.W11X || {};
  const L = (k, fb, v) => (typeof LX === "function" ? LX("w11x." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const escH = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ======================================================================
     1. SANITISER
     ====================================================================== */
  const KEEP = new Set("P BR H1 H2 H3 H4 H5 H6 STRONG B EM I U S DEL INS STRIKE CODE PRE KBD SAMP A UL OL LI BLOCKQUOTE HR TABLE THEAD TBODY TFOOT TR TH TD CAPTION COLGROUP COL IMG MARK SUB SUP SPAN DIV INPUT DETAILS SUMMARY LABEL BUTTON FIGURE FIGCAPTION SMALL ABBR TIME DL DT DD".split(" "));
  const DROP = new Set("SCRIPT STYLE IFRAME FRAME FRAMESET OBJECT EMBED APPLET META LINK BASE TITLE HEAD NOSCRIPT NOEMBED NOFRAMES TEMPLATE SVG MATH FORM SELECT TEXTAREA OPTION XMP PLAINTEXT LISTING PORTAL PARAM SOURCE TRACK AUDIO VIDEO CANVAS DIALOG".split(" "));
  const GLOBAL_ATTR = new Set(["class", "title", "dir", "lang", "role", "id"]);
  const TAG_ATTR = { A: ["href", "target", "rel"], IMG: ["src", "alt", "width", "height", "loading"], INPUT: ["type", "checked", "disabled"], TD: ["colspan", "rowspan", "align"], TH: ["colspan", "rowspan", "align", "scope"], OL: ["start", "type"], LI: ["value"], DETAILS: ["open"], BUTTON: ["type", "disabled"], COL: ["span"], TIME: ["datetime"], ABBR: [] };
  const CTRL = /[\u0000-\u0020\u007f-\u00a0\u1680\u180e\u2000-\u2029\u205f\u3000\ufeff]/g;
  /** A link target that is safe to keep: http(s), mailto, tel, in-page and relative links, attachment:<id>. */
  function safeLink(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "");
    if (!s) return false;
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return !/^\/\//.test(s) || /^\/\/[^/]/.test(s); // relative or protocol-relative
    return /^(https?|mailto|tel|attachment)$/i.test(m[1]);
  }
  /** An image source that is safe to keep: http(s), blob:, raster data: images (and SVG as an <img>, where scripts never run). */
  function safeImg(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "");
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return !!s;
    if (/^(https?|blob|attachment)$/i.test(m[1])) return true;
    return /^data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)[;,]/i.test(s);
  }
  /** A URL that must never reach an attribute the browser navigates to or loads (javascript:, vbscript:, data:text/html …). */
  function dangerousUrl(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "").toLowerCase();
    return /^(javascript|vbscript|livescript|mocha):/.test(s) || /^data:(?!image\/(png|jpe?g|gif|webp|bmp|avif)[;,]|application\/pdf[;,]|audio\/|video\/)/.test(s);
  }
  W.safeLink = safeLink; W.safeImg = safeImg; W.dangerousUrl = dangerousUrl;

  /**
   * html(str, {data: {name: RegExp}}) → sanitised HTML. data lists the data-* attributes a caller's own markup uses, with
   * the values allowed for each; every other data-* attribute is dropped.
   */
  function sanitizeHTML(html, opts = {}) {
    let src = String(html == null ? "" : html);
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === "function") {
      try { src = String(window.DOMPurify.sanitize(src, { USE_PROFILES: { html: true }, ALLOW_DATA_ATTR: true, FORBID_TAGS: ["style", "form", "svg", "math"], FORBID_ATTR: ["style", "srcset", "formaction"] })); } catch (e) { /* the walker below still runs */ }
    }
    if (typeof document === "undefined") return src.replace(/[<>]/g, c => (c === "<" ? "&lt;" : "&gt;"));
    const tpl = document.createElement("template"); tpl.innerHTML = src;
    const allowData = opts.data || {};
    const walk = el => {
      [...el.childNodes].forEach(n => {
        if (n.nodeType === 8 || n.nodeType === 7) { n.remove(); return; }
        if (n.nodeType !== 1) return;
        const tag = n.tagName.toUpperCase();
        if (DROP.has(tag) || n.namespaceURI !== "http://www.w3.org/1999/xhtml") { n.remove(); return; }
        walk(n);
        if (!KEEP.has(tag)) { n.replaceWith(...n.childNodes); return; }
        if (tag === "INPUT" && String(n.getAttribute("type") || "").toLowerCase() !== "checkbox") { n.remove(); return; }
        const own = TAG_ATTR[tag] || [];
        [...n.attributes].forEach(a => {
          const nm = a.name.toLowerCase();
          let keep = GLOBAL_ATTR.has(nm) || own.includes(nm) || /^aria-[a-z-]+$/.test(nm);
          if (/^data-[a-z0-9-]+$/.test(nm)) keep = !!(allowData[nm] && allowData[nm].test(a.value));
          if (nm === "id" && !/^[A-Za-z][\w:-]{0,80}$/.test(a.value)) keep = false;
          else if (nm === "id" && !a.value.startsWith("user-content-")) { n.setAttribute("id", "user-content-" + a.value); return; } // WEB-R3-03: never one of the app's own ids
          if (nm === "href" && !safeLink(a.value)) keep = false;
          if (nm === "src" && !safeImg(a.value)) keep = false;
          if (!keep) n.removeAttribute(a.name);
        });
        if (tag === "IMG" && !n.getAttribute("src")) { n.remove(); return; }
        if (tag === "A" && n.getAttribute("target")) n.setAttribute("rel", "noopener noreferrer");
        if (tag === "INPUT") n.setAttribute("disabled", "");
      });
    };
    walk(tpl.content);
    return tpl.innerHTML;
  }
  W.sanitize = sanitizeHTML;
  window.TrellisSanitize = { html: sanitizeHTML, safeLink, safeImg, dangerousUrl };

  /* notesMarkdownHTML (js/parity.js) renders notes, comments, AI answers and chat: a final pass over its output keeps the
     in-app links it adds itself ([[task:…]] / [[project:…]] / restore buttons) and nothing else that could act. */
  /* Its renderers (marked + DOMPurify, the page editor's preview, the slip-box) build rich markup on purpose (players, MathML,
     cards, mentions, in-app buttons), so this pass removes only what can act on its own: scripts, frames, unsafe objects,
     event handlers, script URLs, srcdoc, <base> / <meta> / <link>. */
  function scrubHTML(html) {
    if (typeof document === "undefined") return String(html == null ? "" : html);
    const tpl = document.createElement("template"); tpl.innerHTML = String(html == null ? "" : html);
    tpl.content.querySelectorAll("script, noscript, link, style, meta, base, iframe, frame, frameset").forEach(el => el.remove());
    tpl.content.querySelectorAll(SEL).forEach(fix);
    // WEB-R2-01 / SUP-R2-02: no <style>, style attributes only with safe declarations (the renderers' own widths, table
    // alignment and KaTeX layout: author CSS is already gone in notesMarkdownHTML), and no zero-click remote loads besides
    // images (audio / video wait for play; srcset, background, ping, <input type=image>, <picture> sources removed).
    if (window.TrellisSafe && TrellisSafe.cleanStyles) { TrellisSafe.cleanStyles(tpl.content); TrellisSafe.quietMedia(tpl.content); }
    else tpl.content.querySelectorAll("[style], audio, video, picture, input[type=image i]").forEach(el => { el.removeAttribute("style"); if (el.matches("audio, video, picture, input")) el.remove(); }); // js/security/secrets-and-allowlists.js missing: fail closed
    return tpl.innerHTML;
  }
  W.scrubHTML = scrubHTML;
  const wrapNotes = () => { if (typeof window.notesMarkdownHTML === "function" && !window.notesMarkdownHTML._w11x) {
    const n0 = window.notesMarkdownHTML;
    const n1 = function (src) { return scrubHTML(n0.apply(this, arguments)); };
    n1._w11x = true; window.notesMarkdownHTML = n1;
  } };

  /* ======================================================================
     2. DOM SAFETY NET
     ====================================================================== */
  const EVENTS = ("abort afterprint animationend animationiteration animationstart auxclick beforecopy beforecut beforeinput beforepaste beforeprint beforeunload begin blur cancel canplay canplaythrough change click close contextmenu copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange emptied end ended error focus focusin focusout formdata fullscreenchange gotpointercapture hashchange input invalid keydown keypress keyup load loadeddata loadedmetadata loadend loadstart lostpointercapture message mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup mousewheel offline online pagehide pageshow paste pause play playing pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover pointerrawupdate pointerup popstate progress ratechange repeat reset resize scroll scrollend search securitypolicyviolation seeked seeking select selectionchange selectstart show slotchange stalled storage submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend transitionrun transitionstart unload volumechange waiting webkitanimationend webkitanimationiteration webkitanimationstart webkittransitionend wheel").split(" ").map(e => "on" + e);
  const URL_ATTRS = ["href", "xlink:href", "src", "action", "formaction", "data", "poster", "background", "srcdoc"];
  const SEL = EVENTS.map(e => `[${e}]`).concat(["[*|href]", "[src]", "[action]", "[formaction]", "[data]", "[poster]", "[background]", "[srcdoc]", "iframe", "frame", "object", "embed", "base", "meta[http-equiv]", "link[rel~=import]"]).join(",");
  const inPlugin = el => !!(el.closest && el.closest("#oxPluginHost"));
  /* Embeds (js/notes/docs-embeds.js): an iframe the app made after a click, which a checker registered here vouches for (an https
     address of an allow-listed player, sandboxed without allow-same-origin). Every other iframe is still removed. */
  W.frameOk = W.frameOk || [];
  const vouched = el => W.frameOk.some(f => { try { return f(el) === true; } catch (e) { return false; } });
  const stats = W.stats = { scrubbed: 0, removed: 0 };
  // The one script URL the app makes on purpose: the "add to Trellis" bookmarklet in Settings (js/tasks/sp-vikunja-extras.js), recognised by
  // its class and its exact prefix for this page's address.
  const ownBookmarklet = el => { try { return el.tagName === "A" && el.classList.contains("spv-bm-link") && String(el.getAttribute("href") || "").startsWith("javascript:(function(){var u=" + JSON.stringify(String(location.href).split(/[?#]/)[0]) + ";"); } catch (e) { return false; } };
  function fix(el) {
    if (inPlugin(el)) return;
    const bm = ownBookmarklet(el);
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    if (tag === "IFRAME" && vouched(el)) return;
    if (tag === "IFRAME" || tag === "FRAME" || tag === "BASE" || (tag === "META" && el.hasAttribute("http-equiv")) || (tag === "LINK" && /\bimport\b/i.test(el.getAttribute("rel") || ""))) { el.remove(); stats.removed++; return; }
    if ((tag === "OBJECT" || tag === "EMBED") && dangerousUrl(el.getAttribute("data") || el.getAttribute("src") || "")) { el.remove(); stats.removed++; return; }
    for (const a of [...el.attributes]) {
      const nm = a.name.toLowerCase();
      if (nm.startsWith("on") || nm === "srcdoc" || (URL_ATTRS.includes(nm) && dangerousUrl(a.value) && !(bm && nm === "href"))) { el.removeAttribute(a.name); stats.scrubbed++; }
    }
  }
  /* WEB-R2-01 backstop: inside read-only rendered notes and AI answers, CSS and media get the same treatment as in
     scrubHTML even when a renderer skipped it. Diagrams (Mermaid draws its own SVG with <style> after rendering) are left
     alone; the rest of the app keeps its inline styles. */
  const RENDERED = "#d-notes-preview, .afa-msg, .afa-ov-t";
  const keepCss = el => !!(el.closest && el.closest(".afe-mermaid"));
  function cssNet(root) {
    const TS = window.TrellisSafe; if (!TS || !TS.css) return;
    const inside = root.closest && root.closest(RENDERED);
    const areas = inside ? [root] : [...root.querySelectorAll(RENDERED)];
    areas.forEach(a => {
      [...(a.matches("style") ? [a] : []), ...a.querySelectorAll("style")].forEach(el => { if (!keepCss(el)) { el.remove(); stats.removed++; } });
      [...(a.matches("[style]") ? [a] : []), ...a.querySelectorAll("[style]")].forEach(el => {
        if (keepCss(el) || el.matches(RENDERED)) return;
        const v = el.getAttribute("style"); const c = TS.css(v); if (c === v) return;
        if (c) el.setAttribute("style", c); else el.removeAttribute("style"); stats.scrubbed++;
      });
      stats.scrubbed += TS.quietMedia(a);
    });
  }
  /** Scrub one subtree (also called directly by tests and by renderers that want it synchronously). */
  function scrub(root) {
    if (!root || root.nodeType !== 1) return 0;
    const before = stats.scrubbed + stats.removed;
    try { if (root.matches(SEL)) fix(root); root.querySelectorAll(SEL).forEach(fix); } catch (e) { /* detached */ }
    try { cssNet(root); } catch (e) { /* detached */ }
    redactIn(root);
    return stats.scrubbed + stats.removed - before;
  }
  W.scrub = scrub;
  const mo = new MutationObserver(recs => { for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1) scrub(n); });
  const start = () => { try { scrub(document.body); mo.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { /* no DOM */ } };

  /* ======================================================================
     3. SECRET REDACTION
     ====================================================================== */
  const SECRETS = new Map(); // value → true (insertion order, capped); in memory only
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
    } catch (e) { /* never break a request */ }
  };
  if (typeof window.fetch === "function" && !window.fetch._w11x) {
    const f0 = window.fetch;
    const f1 = function (url, init) { learn(url, init); return f0.apply(this, arguments); };
    f1._w11x = true; window.fetch = f1;
  }
  /* the sync passphrase and the AI key pass through these on their way to being used */
  if (typeof SyncEnc !== "undefined" && SyncEnc && !SyncEnc._w11x) {
    ["enable", "unlock", "withPassphrase", "rotate"].forEach(k => { const f = SyncEnc[k]; if (typeof f !== "function") return; SyncEnc[k] = function (pass) { if (typeof pass === "string") addSecret(pass); return f.apply(this, arguments); }; });
    SyncEnc._w11x = true;
  }
  if (typeof ACT !== "undefined") {
    const wrapAct = (name, pick) => { const f = ACT[name]; if (typeof f !== "function" || f._w11x) return; const g = function (el) { try { const v = pick(el); if (v) addSecret(v); } catch (e) { /* */ } return f.apply(this, arguments); }; g._w11x = true; ACT[name] = g; };
    wrapAct("afa-key", el => el && el.value); // js/ai/ai-writer.js API key field
    wrapAct("pf-secret", el => el && el.value); // js/platform/platform.js secrets (tokens, passwords, AI key in the apps)
    wrapAct("w5d-srv", el => el && el.dataset && el.dataset.k === "token" && el.value);
  }
  if (typeof window.toast === "function" && !window.toast._w11x) {
    const t0 = window.toast;
    const t1 = function (msg) { const a = [...arguments]; if (typeof a[0] === "string") a[0] = redact(a[0]); return t0.apply(this, a); };
    t1._w11x = true; window.toast = t1;
  }
  ["log", "info", "warn", "error", "debug"].forEach(k => {
    const c0 = console[k]; if (typeof c0 !== "function" || c0._w11x) return;
    const c1 = function () { const a = [...arguments].map(x => (typeof x === "string" ? redact(x) : x instanceof Error && redact(String(x.message)) !== String(x.message) ? redact(String(x.stack || x.message)) : x)); return c0.apply(console, a); };
    c1._w11x = true; console[k] = c1;
  });
  if (typeof window.dlog === "function" && !window.dlog._w11x) { const d0 = window.dlog; const d1 = function (lvl, msg) { return d0.call(this, lvl, redact(String(msg == null ? "" : msg))); }; d1._w11x = true; window.dlog = d1; }
  /* status messages, alerts and toasts on screen */
  const MSG_SEL = '[role="status"],[role="alert"],.toast,#toast,.px-msg,.fl-err,.afa-msg,.err';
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

  /* ======================================================================
     4. SYNC WARNINGS (files left out: plain while encryption is on, or rolled back)
     ====================================================================== */
  if (typeof TrellisSync !== "undefined" && TrellisSync.setWarningHook) {
    TrellisSync.setWarningHook(info => {
      W.lastSyncWarning = info;
      // a plain copy on the sync server while encryption is on (red team CRY-R2-01): never merged, replaced by the sealed copy
      if (info && info.kind === "rejected" && info.server && typeof window.toast === "function") { window.toast(L("syncServerPlain", "The sync server's copy was not encrypted, so it was not used. This device replaced it with its encrypted copy. Turn encryption on with the same passphrase on every device.")); return; }
      if (info && info.kind === "rejected" && typeof window.toast === "function") window.toast(L("syncRejected", "Sync left out {count} sync file(s) that were not encrypted or were older than data already seen. Turn encryption on on every device.", { count: info.files.length }));
    });
  }

  /* ======================================================================
     5. CHANGE SYNC PASSPHRASE (key rotation)
     ====================================================================== */
  const R = W.rot = { msg: "", kind: "" };
  if (typeof SETTINGS_SECTIONS !== "undefined" && typeof SyncEnc !== "undefined") {
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF["w11x-rot"] = "sync";
    SETTINGS_SECTIONS.push({ id: "w11x-rot", title: () => L("rotTitle", "Change sync passphrase"), html: () => {
      const st = SyncEnc.state(); if (!st.on || !st.unlocked) return "";
      return `<p class="muted">${escH(L("rotHelp", "Encrypts your sync data with a new passphrase from the next sync on. Other devices then ask for the new passphrase."))}</p>
        <form class="fl-inline" data-form="w11x-rot" autocomplete="off"><label class="lbl">${escH(L("rotNew", "New passphrase"))}<input class="ctl" type="password" name="pass" minlength="8" autocomplete="new-password"></label><button class="btn">${escH(L("rotBtn", "Change passphrase"))}</button></form>
        ${R.msg ? `<p class="px-msg ${R.kind}" role="status" data-w11x-msg>${escH(R.msg)}</p>` : ""}`;
    } });
    if (typeof ACT !== "undefined") ACT["form:w11x-rot"] = async f => {
      const pass = f.pass.value; f.reset();
      if (!pass || pass.length < 8) { R.msg = L("rotWeak", "Use a passphrase of at least 8 characters."); R.kind = "err"; }
      else { try { await SyncEnc.rotate(pass); R.msg = L("rotDone", "Passphrase changed. Sync now, then enter the new passphrase on your other devices."); R.kind = "ok"; } catch (e) { R.msg = redact(String((e && e.message) || e)); R.kind = "err"; } }
      if (typeof window.refreshSettings === "function") window.refreshSettings();
    };
  }

  wrapNotes(); // after section 2 (scrubHTML uses its selector)
  // start the safety net last: it uses the redaction state defined above
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
