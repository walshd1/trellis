/* The html tagged template (global HtmlTag: html, raw, rawOf, isSafe): markup built from a template whose interpolated values are
 * escaped by default. html`<b>${name}</b>` escapes name with js/core/core.js esc (& < > " '), so text and quoted attribute
 * values are safe whatever the value holds. A value is left as it is only when it is already safe markup: the result of
 * html`` itself (so templates nest), an array of values (each escaped or kept by the same rule, then joined), or raw(s).
 *
 * raw(s) is the explicit way out, for markup that is safe by construction: what this tag returned, what the sanitizer
 * (js/security/sanitizer.js) returned, or what an app helper builds only from constants and escaped values (ic() icons, a
 * status badge); rawOf(f) wraps such a helper so its result comes back through raw(). Never raw() text that came from a user, a file, a server or the network. The tag does not make a URL safe
 * (check the scheme first, as js/plane/home-widgets.js safeHttp does) and is not for unquoted attributes, <script> or
 * <style>. html`` returns a SafeHTML object; String(x) (or a template literal) gives the markup, so a render function
 * that hands its result to code expecting a string returns String(html`…`).
 *
 * Loaded lazily: by js/core/ui-lazy.js before the files of any Lazy group (so every group's files can use it; the Plane
 * groups "planehome" and "planepages" do), by js/objects/objects.js before js/objects/files.js, and by js/ai/chat.js and ai-writer.js
 * before js/ai/ai-build.js (all through lzSrc, so it runs once); start-up code does not use it. Node: module.exports (esc must be a global, as on the page).
 * Tests: app/test/html-tag.test.js (the tag, and identical output of the converted render functions for the same inputs,
 * hostile ones included), app/test/html-tag.smoke.js (the same for the Plane files, in the page). */
"use strict";
const HtmlTag = (() => {
  /** Markup that is safe to insert as it is. Frozen: its text cannot be swapped after the check. */
  class SafeHTML {
    /** @param {string} s */
    constructor(s) { this.s = s; Object.freeze(this); }
    toString() { return this.s; }
  }
  /** Whether v is safe markup (made by html`` or raw()). */
  const isSafe = v => v instanceof SafeHTML;
  /** Mark already-safe markup as safe (see the header: only markup safe by construction). null / undefined → "". */
  const raw = s => (isSafe(s) ? s : new SafeHTML(String(s ?? "")));
  /** A markup helper f (built only from constants and escaped values, as ic()) whose results come back through raw(). */
  const rawOf = f => (...a) => raw(f(...a));
  /** One interpolated value as markup: safe markup as it is, an array joined part by part, anything else escaped. */
  const part = v => (isSafe(v) ? v.s : Array.isArray(v) ? v.map(part).join("") : esc(v));
  /** The tag: the template's text as written, every value through part(). → SafeHTML */
  function html(strings, ...values) {
    if (!Array.isArray(strings)) throw new TypeError("html is a tag: html`…`");
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
    return new SafeHTML(out);
  }
  return Object.freeze({ html, raw, rawOf, isSafe });
})();
if (typeof module === "object" && module) module.exports = HtmlTag;
