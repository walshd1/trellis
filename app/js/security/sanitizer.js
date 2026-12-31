/* One HTML sanitiser for everything rendered from Markdown or HTML (window.TrellisSanitize, notesMarkdownHTML's final scrub)
 * and the DOM safety net (Sanitizer; W11X is the merged test hook; strings w11x.*). Threat model: docs/SECURITY-MODEL.md. */
"use strict";
// @ts-expect-error -- lib.dom declares the HTML Sanitizer API as a global Sanitizer; this classic script's top-level const shadows it, which is legal at run time
const Sanitizer = (function () {
  const SEC = Pipes.claimSecurity("sanitizer"); // first: before any other global is read (js/core/ui-base.js Pipes)
  /** The merged test hook (redaction.js, this file, client-hardening.js add to it). @type {{frameOk: ((el: Element) => unknown)[], [k: string]: any}} */
  const W = window.W11X || (globalThis.W11X = {}); // (js/security/redaction.js made it, unless it failed)

  /* ======================================================================
     SANITISER
     ====================================================================== */
  const KEEP = new Set("P BR H1 H2 H3 H4 H5 H6 STRONG B EM I U S DEL INS STRIKE CODE PRE KBD SAMP A UL OL LI BLOCKQUOTE HR TABLE THEAD TBODY TFOOT TR TH TD CAPTION COLGROUP COL IMG MARK SUB SUP SPAN DIV INPUT DETAILS SUMMARY LABEL BUTTON FIGURE FIGCAPTION SMALL ABBR TIME DL DT DD".split(" "));
  const DROP = new Set("SCRIPT STYLE IFRAME FRAME FRAMESET OBJECT EMBED APPLET META LINK BASE TITLE HEAD NOSCRIPT NOEMBED NOFRAMES TEMPLATE SVG MATH FORM SELECT TEXTAREA OPTION XMP PLAINTEXT LISTING PORTAL PARAM SOURCE TRACK AUDIO VIDEO CANVAS DIALOG".split(" "));
  const GLOBAL_ATTR = new Set(["class", "title", "dir", "lang", "role", "id"]);
  /** @type {Record<string, string[]>} */
  const TAG_ATTR = { A: ["href", "target", "rel"], IMG: ["src", "alt", "width", "height", "loading"], INPUT: ["type", "checked", "disabled"], TD: ["colspan", "rowspan", "align"], TH: ["colspan", "rowspan", "align", "scope"], OL: ["start", "type"], LI: ["value"], DETAILS: ["open"], BUTTON: ["type", "disabled"], COL: ["span"], TIME: ["datetime"], ABBR: [] };
  const CTRL = /[\u0000-\u0020\u007f-\u00a0\u1680\u180e\u2000-\u2029\u205f\u3000\ufeff]/g;
  /** A link target that is safe to keep: http(s), mailto, tel, in-page and relative links, attachment:<id>. @param {unknown} u */
  function safeLink(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "");
    if (!s) return false;
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return !/^\/\//.test(s) || /^\/\/[^/]/.test(s); // relative or protocol-relative
    return /^(https?|mailto|tel|attachment)$/i.test(m[1]);
  }
  /** An image source that is safe to keep: http(s), blob:, raster data: images (and SVG as an <img>, where scripts never run). @param {unknown} u */
  function safeImg(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "");
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return !!s;
    if (/^(https?|blob|attachment)$/i.test(m[1])) return true;
    return /^data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)[;,]/i.test(s);
  }
  /** A URL that must never reach an attribute the browser navigates to or loads (javascript:, vbscript:, data:text/html …). @param {unknown} u */
  function dangerousUrl(u) {
    const s = String(u == null ? "" : u).replace(CTRL, "").toLowerCase();
    return /^(javascript|vbscript|livescript|mocha):/.test(s) || /^data:(?!image\/(png|jpe?g|gif|webp|bmp|avif)[;,]|application\/pdf[;,]|audio\/|video\/)/.test(s);
  }
  W.safeLink = safeLink; W.safeImg = safeImg; W.dangerousUrl = dangerousUrl;
  /* Unclosed tags past the parser's depth limit (512) make the browser's own HTML parser quadratic: 200,000 "<b>" in a
     synced note took 90 s in innerHTML and froze the tab (scripts/fuzz/corpus/sanitizer). A linear scan counts the tags
     left open; markup with more than MAX_OPEN of them is shown as text instead (8,000 parse in about 0.1 s). */
  const MAX_OPEN = 8000;
  const VOID = new Set("AREA BASE BR COL EMBED HR IMG INPUT LINK META PARAM SOURCE TRACK WBR".split(" "));
  /** True when html leaves more than MAX_OPEN non-void tags open (too costly for the browser to parse). @param {string} html */
  function tooDeep(html) {
    if (html.length < MAX_OPEN * 3) return false;
    let open = 0;
    for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/g)) { if (m[1]) open--; else if (!VOID.has(m[2].toUpperCase())) open++; }
    return open > MAX_OPEN;
  }
  /** html as inert text. @param {string} html */
  const asText = html => html.replace(/[&<>]/g, c => "&#" + c.charCodeAt(0) + ";");

  /**
   * html(str, {data: {name: RegExp}}) → sanitised HTML. data lists the data-* attributes a caller's own markup uses, with
   * the values allowed for each; every other data-* attribute is dropped.
   * @param {unknown} html @param {{data?: Record<string, RegExp>}} [opts]
   */
  function sanitizeHTML(html, opts = {}) {
    let src = String(html == null ? "" : html);
    if (tooDeep(src)) return asText(src); // before DOMPurify too: it parses the same deep tree
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === "function") {
      try { src = String(window.DOMPurify.sanitize(src, { USE_PROFILES: { html: true }, ALLOW_DATA_ATTR: true, FORBID_TAGS: ["style", "form", "svg", "math"], FORBID_ATTR: ["style", "srcset", "formaction"] })); } catch (e) { /* the walker below still runs */ }
    }
    if (typeof document === "undefined") return src.replace(/[<>]/g, c => (c === "<" ? "&lt;" : "&gt;"));
    if (tooDeep(src)) return asText(src);
    const tpl = document.createElement("template"); tpl.innerHTML = src;
    const allowData = opts.data || {};
    /** @param {{childNodes: Iterable<any>}} el */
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

  /* notesMarkdownHTML (js/tasks/markdown-notes.js) renders notes, comments, AI answers and chat: a final pass over its output keeps the
     in-app links it adds itself ([[task:…]] / [[project:…]] / restore buttons) and nothing else that could act. */
  /* Its renderers (marked + DOMPurify, the page editor's preview, the slip-box) build rich markup on purpose (players, MathML,
     cards, mentions, in-app buttons), so this pass removes only what can act on its own: scripts, frames, unsafe objects,
     event handlers, script URLs, srcdoc, <base> / <meta> / <link>. */
  /** @param {unknown} html */
  function scrubHTML(html) {
    if (typeof document === "undefined") return String(html == null ? "" : html);
    if (tooDeep(String(html == null ? "" : html))) return asText(String(html));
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
  // the first Pipes "md:out" stage (js/tasks/markdown-notes.js), after every MD_LAYERS layer; SECURITY: a throw leaves the call
  const scrubNotes = () => SEC.add("md:out", /** @param {string} html */ html => scrubHTML(html));

  /* ======================================================================
     DOM SAFETY NET
     ====================================================================== */
  const EVENTS = ("abort afterprint animationend animationiteration animationstart auxclick beforecopy beforecut beforeinput beforepaste beforeprint beforeunload begin blur cancel canplay canplaythrough change click close contextmenu copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange emptied end ended error focus focusin focusout formdata fullscreenchange gotpointercapture hashchange input invalid keydown keypress keyup load loadeddata loadedmetadata loadend loadstart lostpointercapture message mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup mousewheel offline online pagehide pageshow paste pause play playing pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover pointerrawupdate pointerup popstate progress ratechange repeat reset resize scroll scrollend search securitypolicyviolation seeked seeking select selectionchange selectstart show slotchange stalled storage submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend transitionrun transitionstart unload volumechange waiting webkitanimationend webkitanimationiteration webkitanimationstart webkittransitionend wheel").split(" ").map(e => "on" + e);
  const URL_ATTRS = ["href", "xlink:href", "src", "action", "formaction", "data", "poster", "background", "srcdoc"];
  // zero-click remote loads the app's own markup never uses: removed wherever they appear (quietMedia does the same in rendered Markdown)
  const QUIET = ["srcset", "background", "ping", "lowsrc", "dynsrc"];
  const SEL = EVENTS.map(e => `[${e}]`).concat(["[*|href]", "[src]", "[action]", "[formaction]", "[data]", "[poster]", "[srcdoc]", "iframe", "frame", "object", "embed", "base", "meta[http-equiv]", "link[rel~=import]", "input[type=image i]"], QUIET.map(a => `[${a}]`)).join(",");
  /* The plug-in panel host (js/integrations/plugin-runner.js) is recognised by the element it made and registered here
     (W.pluginHost), never by its id: markup elsewhere that copies the id gets no exemption (CU-02). */
  const hosts = new WeakSet();
  /** @param {Element} el */
  W.pluginHost = el => hosts.add(el);
  /** @param {Element | null} el */
  const inPlugin = el => { for (; el; el = el.parentElement) if (hosts.has(el)) return 1; };
  /* Embeds (js/notes/docs-embeds.js): an iframe the app made after a click, which a checker registered here vouches for (an https
     address of an allow-listed player, sandboxed without allow-same-origin). Every other iframe is still removed. */
  W.frameOk = W.frameOk || [];
  /** @param {Element} el */
  const vouched = el => W.frameOk.some(f => { try { return f(el) === true; } catch (e) { return false; } });
  const stats = W.stats = { scrubbed: 0, removed: 0 };
  // The one script URL the app makes on purpose: the "add to Trellis" bookmarklet in Settings (js/tasks/bookmarklet.js), recognised by
  // its class and its exact prefix for this page's address.
  /** @param {Element} el */
  const ownBookmarklet = el => { try { return el.tagName === "A" && el.classList.contains("spv-bm-link") && String(el.getAttribute("href") || "").startsWith("javascript:(function(){var u=" + JSON.stringify(String(location.href).split(/[?#]/)[0]).replace(/%/g, "%25") + ";"); } catch (e) { return false; } };
  /** DOM safety net for one element outside the plug-in host: removes frames (unless a registered checker vouches for
   * the iframe), base, meta refresh, link imports, <input type=image> and object / embed with a dangerous URL; strips on*
   * handlers, srcdoc, QUIET attributes and dangerous URLs (the app's own bookmarklet link keeps its href). @param {Element} el */
  function fix(el) {
    if (inPlugin(el)) return;
    const bm = ownBookmarklet(el);
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    if (tag === "IFRAME" && vouched(el)) return;
    if (tag === "IFRAME" || tag === "FRAME" || tag === "BASE" || (tag === "META" && el.hasAttribute("http-equiv")) || (tag === "LINK" && /\bimport\b/i.test(el.getAttribute("rel") || "")) || (tag === "INPUT" && /^image$/i.test(el.getAttribute("type") || ""))) { el.remove(); stats.removed++; return; }
    if ((tag === "OBJECT" || tag === "EMBED") && dangerousUrl(el.getAttribute("data") || el.getAttribute("src") || "")) { el.remove(); stats.removed++; return; }
    for (const a of [...el.attributes]) {
      const nm = a.name.toLowerCase();
      if (nm.startsWith("on") || nm === "srcdoc" || QUIET.includes(nm) || (URL_ATTRS.includes(nm) && dangerousUrl(a.value) && !(bm && nm === "href"))) { el.removeAttribute(a.name); stats.scrubbed++; }
    }
  }
  /* WEB-R2-01 backstop: inside read-only rendered notes and AI answers, CSS and media get the same treatment as in
     scrubHTML even when a renderer skipped it. Diagrams (Mermaid draws its own SVG with <style> after rendering) are left
     alone; the rest of the app keeps its inline styles. */
  const RENDERED = "#d-notes-preview, .afa-msg, .afa-ov-t";
  /** @param {Element} el */
  const keepCss = el => !!(el.closest && el.closest(".afe-mermaid"));
  /** CSS safety net inside rendered areas (RENDERED) under root: drops <style> elements that are not the app's own,
   * cleans style attributes through TrellisSafe.css (removing them when nothing is left) and quiets media rules. @param {Element} root */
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
  /** Scrub one subtree (also called directly by tests and by renderers that want it synchronously). @param {any} root a Node; anything else is skipped */
  function scrub(root) {
    if (!root || root.nodeType !== 1) return 0;
    const before = stats.scrubbed + stats.removed;
    try { if (root.matches(SEL)) fix(root); root.querySelectorAll(SEL).forEach(fix); } catch (e) { /* detached */ }
    try { cssNet(root); } catch (e) { /* detached */ }
    try { Redaction.redactIn(root); } catch (e) { /* js/security/redaction.js missing: the net still runs */ }
    return stats.scrubbed + stats.removed - before;
  }
  W.scrub = scrub;
  const mo = new MutationObserver(recs => { for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1) scrub(n); });
  const start = () => { try { scrub(document.body); mo.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { /* no DOM */ } };


  scrubNotes(); // after section 2 (scrubHTML uses its selector)
  // notesMarkdownHTML can't be swapped for a renderer that skips Pipes "md:out" (the global becomes read-only and fixed)
  // @ts-ignore: strict tier only (an error there, none in the check tier) -- always defined to tsc (every script is one program); at run time js/tasks/markdown-notes.js may not have loaded
  if (window.notesMarkdownHTML) Object.defineProperty(window, "notesMarkdownHTML", { writable: false, configurable: false });
  // start the safety net last: it uses the redaction state defined above
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  return { html: sanitizeHTML, scrubHTML, scrub, safeLink, safeImg, dangerousUrl, stats };
})();
