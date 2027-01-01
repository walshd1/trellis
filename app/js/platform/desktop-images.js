/* Pictures from other sites in the desktop app (lazy: js/platform/platform.js nativeBoot; strings dim.*).
 * An image's address can carry data out as well as any request, so the desktop page may load none itself
 * (desktop/src-tauri/tauri.conf.json img-src). The browser refuses each one; this file then asks the shell for it
 * (image_fetch in desktop/src-tauri/src/net_fetch.rs: approved hosts only) and shows it through a style rule keyed on the
 * address. The element's own src never changes, so saving, copying and exporting a note keep the real address.
 *   An image nobody approved stays as a box that names its site; a click or Enter asks for the site, once, in a native dialog.
 *   A background picture (covers and list backgrounds; images.unsplash.com only) asks when it is first shown.
 * docs/SECURITY-MODEL.md "Pictures from other sites". Tests: app/test/desktop-images.smoke.js; the shell's side: cargo test
 * ssrf_guard. */
"use strict";
const DesktopImages = (() => {
  /** address → "asking" | "shown" | "held" @type {Map<string, string>} */
  const state = new Map();
  const sheet = document.createElement("style"); sheet.id = "dim-style"; document.head.appendChild(sheet);
  const rule = css => sheet.sheet.insertRule(css, sheet.sheet.cssRules.length);
  rule("img.dim-held{display:inline-block;min-width:140px;min-height:44px;padding:8px;border:1px dashed var(--line,#888);border-radius:6px;cursor:pointer}");
  const hostOf = url => { try { return new URL(url).host; } catch (e) { return ""; } };
  const sameSrc = url => `img[src=${CSS.escape(url)}]`;
  /** The images with this address become boxes that load it when asked. */
  const hold = url => document.querySelectorAll(sameSrc(url)).forEach(img => {
    img.classList.add("dim-held"); img.tabIndex = 0; img.setAttribute("role", "button");
    img.title = LX("dim.held", "Picture from {host} (not loaded). Load pictures from this site", { host: hostOf(url) }); img.setAttribute("aria-label", img.title);
  });
  /** The boxes with this address become plain images again. */
  const release = url => document.querySelectorAll(sameSrc(url)).forEach(img => { if (!img.classList.contains("dim-held")) return; img.classList.remove("dim-held"); ["tabindex", "role", "title", "aria-label"].forEach(a => img.removeAttribute(a)); });
  /** Show url everywhere it is used, from now on: as an image, a background, or a list background (--ux-bg). */
  function show(url, bytes) {
    const svg = new Uint8Array(bytes, 0, 1)[0] === 60; // "<": the browser only reads SVG with its type named
    const at = `url("${URL.createObjectURL(new Blob([bytes], svg ? { type: "image/svg+xml" } : {}))}")`, part = `[style*=${CSS.escape(url)}]`;
    rule(`${sameSrc(url)}{content:${at}}`);
    rule(`[style*="background-image"]${part}{background-image:${at}!important}`);
    rule(`[style*="--ux-bg"]${part}{--ux-bg:${at}!important}`);
    release(url);
  }
  /** Get url from the shell. ask: the person clicked it (or chose it as a cover): the shell may ask for its site. */
  async function load(url, ask) {
    const was = state.get(url); if (was === "asking" || was === "shown" || (was === "held" && !ask)) { if (was === "held") hold(url); return; }
    state.set(url, "asking");
    try { const bytes = await TrellisPlatform.image(url, ask); show(url, bytes); state.set(url, "shown"); } catch (e) { state.set(url, "held"); hold(url); return; }
    if (ask) [...state].filter(([u, s]) => s === "held" && hostOf(u) === hostOf(url)).forEach(([u]) => { state.delete(u); load(u, false); }); // the site is approved now
  }
  const far = img => { const url = img.getAttribute("src") || ""; return /^https?:\/\//i.test(url) ? url : ""; };
  // .rtc-img: the person just clicked "Load it" on a held image (js/security/client-hardening.js)
  const refused = img => { const url = far(img); if (url) load(url, img.classList.contains("rtc-img")); };
  /** A click or key on a box: load its picture, asking for the site. */
  const press = e => { const img = e.target instanceof Element && e.target.closest("img.dim-held"); if (!img) return; e.preventDefault(); e.stopPropagation(); load(far(img), true); };

  document.addEventListener("error", e => { if (e.target instanceof HTMLImageElement) refused(e.target); }, true);
  document.addEventListener("click", press, true);
  document.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") press(e); }, true);
  document.addEventListener("securitypolicyviolation", e => { // backgrounds have no error event; images are handled above
    const url = e.blockedURI; if (e.effectiveDirective !== "img-src" || !/^https:\/\//.test(url) || !document.querySelector(`[style*=${CSS.escape(url)}]`)) return;
    load(url, !(typeof TrellisSpaces === "object" && TrellisSpaces.holdImages())); // a shared space's cover was chosen by someone else
  });
  document.querySelectorAll("img").forEach(img => { if (img.complete && !img.naturalWidth) refused(img); }); // refused before this file loaded
  return { load, state };
})();
