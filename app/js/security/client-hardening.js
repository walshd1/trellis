/* Trellis red-team client fixes, part 2 (prefix rtc). Part 1 (allow-lists, SHA-256, AI rendering, secret vault): secrets-and-allowlists.js.
 * Tests: test/redteam-client.smoke.js (RTC-xx).
 *
 *  1. AI answers (chat, AI search overview): remote images wait for a click ("rtc-img-load" swaps the placeholder for the
 *     image, loaded without a referrer). js/ai/ai-writer.js citeHTML calls TrellisSafe.aiHTML.
 *  2. Ordinary notes keep their images, loaded with referrerpolicy="no-referrer" (notesMarkdownHTML final pass).
 *  3. Records saved, imported or arriving by sync go through TrellisSafe.cleanData (invalid colour values and script URLs
 *     dropped) at the persistence seam (a js/core/store.js interceptor: every Store.put, i.e. saves and persist*).
 *  4. Styles for the notices (shared plug-in "code changed" diff in js/integrations/plugins-api.js, held-back AI images).
 */
"use strict";
(function () {
  const SEC = Pipes.claimSecurity("client-hardening"); // first: before any other global is read (js/core/ui-base.js Pipes)
  // the last security file: no SECURITY stage can be added after it (also sealed at DOMContentLoaded)
  try { harden(); } finally { SEC.seal(); }
  /** Install part 2 of the client fixes once TrellisSafe exists (see the header): click-to-load AI images (ACT
   * rtc-img-load), no-referrer note images, cleanData at the Store.put seam and the notice styles. Sets window.RTC
   * (stats). */
  function harden() {
  if (typeof window === "undefined") return;
  // without TrellisSafe the Store seam cannot check a record: every record write is refused, not let through unchecked
  // (the missing security stage also raises the fail-closed banner of js/core/ui-base.js)
  if (!window.TrellisSafe) { Store.intercept(op => { if (op.kind === "put") op.reject = "unchecked"; }, Store.PRIO.INTERCEPT - 5); return; }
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

  // imported text holds remote images too
  RTC.held = 0;
  RTC.ext = t => !!(t && (t.ext || t.importId || t.importBatch || t.formSource || /^(webhook|capture|email|imap|form|link|connector)$/.test(((t.activity || [])[0] || {}).by)));
  RTC.hold = (t, fn) => { if (!RTC.ext(t)) return fn(); RTC.held++; try { return fn(); } finally { RTC.held--; } };
  /* The one rule for both holds: src resolved as the browser would ("//host", "HTTP:", whitespace) → null when it loads
     nothing from another machine (data:, blob:, attachment:, host-less file:, this origin, localhost), else the absolute
     address the Load button fetches (unparsable: held). */
  const remote = RTC.remote = src => {
    let u; try { u = new URL(String(src == null ? "" : src), document.baseURI); } catch (e) { return String(src); }
    const p = u.protocol;
    if (p === "data:" || p === "blob:" || p === "attachment:" || (p === "file:" && !u.host)) return null;
    return /^https?:$/.test(p) && (u.origin === location.origin || /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(u.hostname)) ? null : u.href;
  };
  const heldLabel = u => { let host = "?"; try { host = new URL(u).host || "?"; } catch (e) { /* ? */ } return LX("rtc.imgHeld", "Image from {host} (not loaded). Load it", { host }); };
  const spaceHold = () => typeof TrellisSpaces === "object" && TrellisSpaces.holdImages(); // js/spaces/spaces.js
  // editor HTML (js/notes/editor-core.js renders all of it through here) of imported text or of a space workspace: remote
  // images keep no src until clicked; elsewhere images load without a referrer
  RTC.holdHTML = (t, h) => {
    if (typeof h !== "string" || !/<img\b/i.test(h)) return h;
    let on = RTC.ext(t); try { on = on || spaceHold(); } catch (e) { on = true; }
    if (!on) return h.replace(/<img\b/g, '<img referrerpolicy="no-referrer"'); // a repeat pass adds a duplicate the parser drops
    const tpl = document.createElement("template"); tpl.innerHTML = h; let n = 0;
    tpl.content.querySelectorAll("img").forEach(i => {
      i.removeAttribute("srcset"); const far = remote(i.getAttribute("src")); if (!far) return;
      n++; i.removeAttribute("src"); i.className = "rtc-img-ph"; i.dataset.act = "rtc-img-load"; i.dataset.src = far; i.dataset.alt = i.getAttribute("alt") || ""; i.alt = heldLabel(far);
    });
    return n ? tpl.innerHTML : h;
  };

  /* ---------- 2. note images without a referrer ---------- */
  // a Pipes "md:out" SECURITY stage (js/tasks/markdown-notes.js), after js/security/sanitizer.js's scrub (it loads earlier): a throw
  // leaves the call; it can't be removed
  SEC.add("md:out", html => {
    if (typeof html !== "string" || !/<(img|a|video|audio|source)\b/i.test(html) || typeof document === "undefined") return html;
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    // shared spaces (js/spaces/spaces.js): in a space workspace a member's remote image waits for a click (no zero-click beacon)
    const hold = RTC.held > 0 || spaceHold();
    if (RTC.held) tpl.content.querySelectorAll("video,audio,source").forEach(m => m.remove());
    tpl.content.querySelectorAll("img").forEach(i => {
      const far = hold && remote(i.getAttribute("src"));
      if (far) {
        const b = document.createElement("button"); b.type = "button"; b.className = "btn sm rtc-img-ph"; b.dataset.act = "rtc-img-load"; b.dataset.src = far; b.title = far.slice(0, 300);
        if (i.getAttribute("alt")) b.dataset.alt = i.getAttribute("alt").slice(0, 200);
        b.textContent = heldLabel(far);
        i.replaceWith(b); return;
      }
      i.setAttribute("referrerpolicy", "no-referrer"); if (!i.getAttribute("loading")) i.setAttribute("loading", "lazy"); i.removeAttribute("srcset");
    });
    tpl.content.querySelectorAll("a[href]").forEach(a => { if (a.dataset.act) return; const h = a.getAttribute("href"); if (/^data:(image|audio|video|application\/pdf)/i.test(h)) { a.dataset.act = "att-open"; a.dataset.src = h; a.setAttribute("href", "#"); return; } if (!TS.url(h) && !/^(attachment:|blob:)/i.test(h)) { a.removeAttribute("href"); return; } a.rel = "noopener noreferrer"; }); // N8: data: opens as a blob: copy (js/tasks/drawer.js attOpen)
    return tpl.innerHTML;
  });

  /* ---------- 3. clean records at the persistence seam ---------- */
  // a js/core/store.js interceptor: every put (saves, persist*, sync, restore) is cleaned before it is placed and stored; it
  // runs before the other interceptors, as the outermost persist* wrapper did
  if (typeof Store !== "undefined" && !RTC.seam) {
    /* R4-01: a record (put) or a whole collection (replace: restore, import, load) nested deeper than the merge limit is pruned
       before it is stored, so saving and syncing it can't overflow the stack. */
    const SMx = TrellisSyncMerge; // lib/sync-merge.js loads before every js/ module (a top-level const, not a window property)
    if (SMx && SMx.pruneDeep) Store.intercept(op => { if (!op.rec || typeof op.rec !== "object") return; try { RTC.stats.pruned = (RTC.stats.pruned || 0) + SMx.pruneDeep(op.rec, SMx.MAX_DEPTH - (op.kind === "replace" ? 2 : 3)); } catch (e) { /* never block a save */ } }, Store.PRIO.INTERCEPT - 6);
    // CU-01 / CU-03: a record without a usable id is refused, the rest get their field types (TrellisSafe.shape); a replaced
    // collection (load, restore, import, a sync snapshot) loses the records that can't be one
    RTC.seam = Store.intercept(op => { const r = op.rec; if (!r) return; try { if (!/^(tasks|projects|pages)$/.test(op.coll)) RTC.stats.cleaned += TS.cleanData(r); else if (op.kind === "replace") RTC.stats.cleaned += TS.shapeAll(op.coll, r); else if (op.kind === "put" && !TS.shape(op.coll, r)) op.reject = "id"; } catch (e) { /* never block a save */ } }, Store.PRIO.INTERCEPT - 5);
  }
  // what is already in memory (loaded before this module, e.g. by a test's init script)
  try { if (typeof S !== "undefined" && S.ready) { ["tasks", "projects", "pages"].forEach(c => TS.shapeAll(c, S[c])); TS.cleanData(S.settings); } } catch (e) { /* */ }

  /* ---------- 4. styles ---------- */
  try {
    const st = document.createElement("style"); st.id = "rtc-style";
    st.textContent = `.rtc-img-ph{display:inline-flex;max-width:100%;white-space:normal;text-align:left;margin:2px 0}.rtc-img{max-width:100%}
.rtc-dom{font-size:.85em}.rtc-diff{max-height:320px;overflow:auto;white-space:pre-wrap}.rtc-da{color:var(--ok,#1b7f4a);background:color-mix(in srgb,var(--ok,#1b7f4a) 12%,transparent);display:inline}.rtc-dr{color:var(--danger,#b3261e);background:color-mix(in srgb,var(--danger,#b3261e) 12%,transparent);display:inline;text-decoration:line-through}
.rtc-dc{opacity:.7}.rtc-plg-why{margin:6px 0}.rtc-sha code{word-break:break-all}.rtc-warn{margin:6px 0}`;
    (document.head || document.documentElement).appendChild(st);
  } catch (e) { /* no DOM */ }
  }
})();
