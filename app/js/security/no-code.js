/* Text never becomes code: one rule at every place where the browser would turn a string into HTML, a script, a worker or a
 * frame. The page's policy asks for it (app/index.html: require-trusted-types-for 'script'), so a browser with Trusted Types
 * refuses each such string unless the "default" policy below lets it through; where the browser has none, the page's CSP and
 * js/security/sanitizer.js stand alone, as before.
 *   HTML     as it is when it holds nothing that runs; else without its scripts, on… handlers, srcdoc, script links and <base>
 *   script   never (eval, string timers, script text, on… attributes)
 *   address  the app's own script files and the pinned library files (script-src names them); a blob: only from codeUrl()
 *   frame    only through frame(), which insists on a sandbox that keeps the frame apart from this page
 * NoCode = {install(win), frame(el, html), codeUrl(code), bookmarklet(url), stats}. Loads first of the app's own start-up
 * scripts. Docs: docs/SECURITY-MODEL.md "Input never runs". Tests: test/no-code.smoke.js, test/no-code.test.js. */
const NoCode = (() => {
  "use strict"; // in here: the files that follow it in its start-up bundle are not strict
  const doc = globalThis.document; if (!doc) return /** @type {any} */ ({});
  const stats = { cleaned: 0, refused: 0 };
  /** @type {Set<string>} */ const own = new Set();
  let pass = ""; // the one string the code below is writing itself
  // what a string must hold to be worth parsing: most of the app's markup does not (&#39; and &#34; are its own escapes)
  const RISK = /<\/?(?:script|base|meta|set|animate)|srcdoc|[\s"'/]on[a-z]+\s*=|s\s*c\s*r\s*i\s*p\s*t\s*:|data:\s*(?:text|application)\/|&(?:#(?!39;|34;)|tab;|newline;|colon;)/i;
  const LINKS = /^(?:xlink:)?href$|^src$|^(?:form)?action$|^data$/, RUNS = /^(?:javascript|vbscript):|^data:(?:text\/html|text\/xml|application\/x(?:html|ml))/i;
  /** The one script link the app makes: its "add to Trellis" bookmarklet for this page's address. @param {string} v */
  const bookmarklet = v => v.startsWith("javascript:(function(){var u=" + JSON.stringify(location.href.split(/[?#]/)[0]).replace(/%/g, "%25") + ";");
  const plain = (/** @type {string} */ v) => v.replace(/[\0-\x20]/g, "");
  /** Whether an element goes as a whole. noscript and raw-text elements read differently in the live page (or inside an
   *  <svg>) than here, so markup could hide in them. @param {any} el */
  const runs = el => /^(?:script|base|noscript)$/.test(el.localName) || (/^(?:style|noembed|noframes|xmp|iframe)$/.test(el.localName) && /<[a-z!/]/i.test(el.textContent || ""))
    || (el.localName === "meta" && el.hasAttribute("http-equiv")) || /href/i.test(el.getAttribute("attributeName") || "")
    || (/^(?:object|embed)$/.test(el.localName) && RUNS.test(plain(el.getAttribute("data") || el.getAttribute("src") || "")));
  /** Take out of root what could run. @param {any} root @returns {number} how much was removed */
  function wash(root) {
    let n = 0;
    for (const el of root.querySelectorAll("*")) {
      if (runs(el)) { el.remove(); n++; continue; }
      for (const a of [...el.attributes]) if (/^on|^srcdoc$/i.test(a.name) || (LINKS.test(a.name) && RUNS.test(plain(a.value)) && !bookmarklet(a.value))) { el.removeAttribute(a.name); n++; }
      if (el.content && el.content.querySelectorAll) n += wash(el.content);
    }
    return n;
  }
  /** html with nothing in it that runs: the same string when there was nothing. @param {string} html */
  function clean(html) {
    for (let i = 0; i < 3; i++) { // again: what is left could read differently once written out
      if (!RISK.test(html)) return html;
      const t = doc.createElement("template"), was = pass; pass = html; try { t.innerHTML = html; } finally { pass = was; }
      if (!wash(t.content)) return html;
      stats.cleaned++; pass = ""; html = t.innerHTML;
    }
    return html.replace(/</g, "&lt;");
  }
  const no = () => { stats.refused++; return null; }; // null: the browser throws
  const FILE = /^(?:sw\.js|(?:js|lib|b|vendor|locales)\/[\w./-]+\.m?js)(?:\?[\w=.&-]*)?$/, CDN = /^https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|(?:[\w-]+\.)*claude\.ai)\//;
  /** Whether a script or worker may load from u: see the list above. @param {string} u */
  const fileOk = u => { const href = new URL(u, doc.baseURI).href, dir = new URL(".", doc.baseURI).href; return own.has(href) || CDN.test(href) || (href.startsWith(dir) && !/(?:^|\/)\.\.?\//.test(u) && FILE.test(href.slice(dir.length))); };
  /** Put the rule in force in a window (this one, and the small floating window of js/platform/pwa-plus.js). @param {any} win */
  function install(win) {
    const TT = win.trustedTypes; if (!TT || TT.defaultPolicy) return;
    TT.createPolicy("default", {
      createHTML: (/** @type {string} */ s, /** @type {string} */ type, /** @type {string} */ sink) => (pass && s === pass) || / parseFromString$/.test(sink) ? s : / srcdoc$/.test(sink) ? no() : clean(s), // a parsed document is inert: nothing in it loads or runs
      createScript: no,
      createScriptURL: (/** @type {string} */ u, /** @type {string} */ type, /** @type {string} */ sink) => ((/^HTML(?:Object|Embed)/.test(sink) ? !RUNS.test(plain(u)) : fileOk(u)) ? u : no()), // an <object> shows a PDF: object-src says from where
    });
  }
  /** Show a whole HTML document in a frame that cannot reach this page. @param {HTMLIFrameElement} el @param {string} html */
  function frame(el, html) {
    if (!el.hasAttribute("sandbox") || /allow-same-origin|allow-top-navigation/i.test(el.getAttribute("sandbox") || "")) throw new Error("NoCode.frame: the frame is not sandboxed");
    pass = html; try { el.srcdoc = html; } finally { pass = ""; }
  }
  /** A blob: address a worker may be started from, for the app's own code (test/no-code.test.js lists who asks). @param {BlobPart} code */
  function codeUrl(code) { const u = URL.createObjectURL(new Blob([code], { type: "text/javascript" })); own.add(u); return u; }
  install(globalThis);
  return Object.freeze({ install, frame, codeUrl, bookmarklet, stats });
})();
