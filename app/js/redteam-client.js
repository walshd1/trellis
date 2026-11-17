/* Trellis red-team client fixes, part 2 (prefix rtc). Part 1 (allow-lists, SHA-256, AI rendering, secret vault): js/rtc-safe.js.
 * Tests: test/redteam-client.smoke.js (RTC-xx).
 *
 *  1. AI answers (chat, AI search overview): remote images wait for a click ("rtc-img-load" swaps the placeholder for the
 *     image, loaded without a referrer). js/appflowy-ai.js citeHTML calls TrellisSafe.aiHTML.
 *  2. Ordinary notes keep their images, loaded with referrerpolicy="no-referrer" (notesMarkdownHTML final pass).
 *  3. Records saved, imported or arriving by sync go through TrellisSafe.cleanData (invalid colour values and script URLs
 *     dropped) at the persistence seam (persistTask / persistProject / persistPage / persistSettings).
 *  4. Styles for the notices (shared plug-in "code changed" diff in js/wave5-big.js, held-back AI images).
 */
"use strict";
(function () {
  if (typeof window === "undefined" || !window.TrellisSafe) return;
  const W = window, TS = W.TrellisSafe;
  const RTC = W.RTC = W.RTC || { stats: { cleaned: 0, imgLoads: 0 } };

  /* ---------- 1. click-to-load images in AI answers ---------- */
  if (typeof ACT !== "undefined") ACT["rtc-img-load"] = el => {
    const src = el && el.dataset ? el.dataset.src || "" : "";
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(src)) { el.remove(); return; }
    const img = document.createElement("img");
    img.referrerPolicy = "no-referrer"; img.setAttribute("referrerpolicy", "no-referrer"); img.loading = "lazy"; img.decoding = "async";
    img.alt = el.dataset.alt || ""; img.className = "rtc-img"; img.src = src;
    el.replaceWith(img); RTC.stats.imgLoads++;
  };

  /* ---------- 2. note images without a referrer ---------- */
  if (typeof W.notesMarkdownHTML === "function" && !W.notesMarkdownHTML._rtc) {
    const n0 = W.notesMarkdownHTML;
    const n1 = function () {
      const html = n0.apply(this, arguments);
      if (typeof html !== "string" || !/<(img|a)\b/i.test(html) || typeof document === "undefined") return html;
      const tpl = document.createElement("template"); tpl.innerHTML = html;
      tpl.content.querySelectorAll("img").forEach(i => { i.setAttribute("referrerpolicy", "no-referrer"); if (!i.getAttribute("loading")) i.setAttribute("loading", "lazy"); i.removeAttribute("srcset"); });
      tpl.content.querySelectorAll("a[href]").forEach(a => { if (a.dataset.act) return; if (!TS.url(a.getAttribute("href")) && !/^(attachment:|blob:|data:(image|audio|video|application\/pdf))/i.test(a.getAttribute("href"))) { a.removeAttribute("href"); return; } a.rel = "noopener noreferrer"; });
      return tpl.innerHTML;
    };
    n1._rtc = true; n1._w11x = n0._w11x; W.notesMarkdownHTML = n1;
  }

  /* ---------- 3. clean records at the persistence seam ---------- */
  const wrap = (name, pick) => {
    const f = W[name]; if (typeof f !== "function" || f._rtc) return;
    const g = function () { try { const o = pick.apply(this, arguments); if (o) RTC.stats.cleaned += TS.cleanData(o); } catch (e) { /* never block a save */ } return f.apply(this, arguments); };
    g._rtc = true; W[name] = g;
  };
  wrap("persistTask", (t, del) => (del ? null : t));
  wrap("persistProject", (p, del) => (del ? null : p));
  wrap("persistPage", (g, del) => (del ? null : g));
  wrap("persistSettings", () => (typeof S !== "undefined" ? S.settings : null));
  // what is already in memory (loaded before this module, e.g. by a test's init script)
  try { if (typeof S !== "undefined" && S.ready) { TS.cleanData(S.tasks); TS.cleanData(S.projects); TS.cleanData(S.pages); TS.cleanData(S.settings); } } catch (e) { /* */ }

  /* Boot now waits for every module (js/rtc-safe.js, DOMContentLoaded), so S.pages is replaced after the page store
     (js/wave9-pages.js) first looked at it. Re-baseline that store right when the app becomes ready (core calls
     migrateIfNeeded() straight after S.ready = true), or its next flush would take unsaved new pages for stored ones. */
  if (typeof W.migrateIfNeeded === "function" && !W.migrateIfNeeded._rtc) {
    const m0 = W.migrateIfNeeded; let based = false;
    const m1 = function () { if (!based && typeof S !== "undefined" && S.ready) { based = true; try { if (W.W9P && typeof W9P.syncCache === "function") W9P.syncCache(); } catch (e) { /* */ } } return m0.apply(this, arguments); };
    m1._rtc = true; W.migrateIfNeeded = m1;
  }

  /* ---------- 4. styles ---------- */
  try {
    const st = document.createElement("style"); st.id = "rtc-style";
    st.textContent = `.rtc-img-ph{display:inline-flex;max-width:100%;white-space:normal;text-align:left;margin:2px 0}.rtc-img{max-width:100%}
.rtc-dom{font-size:.85em}.rtc-diff{max-height:320px;overflow:auto;white-space:pre-wrap}.rtc-da{color:var(--ok,#1b7f4a);background:color-mix(in srgb,var(--ok,#1b7f4a) 12%,transparent);display:inline}.rtc-dr{color:var(--danger,#b3261e);background:color-mix(in srgb,var(--danger,#b3261e) 12%,transparent);display:inline;text-decoration:line-through}
.rtc-dc{opacity:.7}.rtc-plg-why{margin:6px 0}.rtc-sha code{word-break:break-all}.rtc-warn{margin:6px 0}`;
    (document.head || document.documentElement).appendChild(st);
  } catch (e) { /* no DOM */ }
})();
