/* PDF embeds by web address and link preview cards in the desktop and mobile apps (W10A; prefix w10a). A pasted PDF address
 * becomes an embed block; in the native apps (which can fetch other sites through the platform's safe fetch) a bare link in a
 * page gets a preview card with its title, description and picture, cached per device (localStorage). It keeps its own small helpers (dup-ok): test/link-preview-net.test.js runs it in a vm sandbox.
 * Off in the browser and the claude.ai artifact; Settings → Look up link titles (layout lookupTitles) switches it.
 * Globals: W10A (test hook). Loads at start-up.
 * Tests: test/wave10-ai.smoke.js, test/net-sec.smoke.js, test/link-preview-net.test.js. */
"use strict";
(() => {
  if (!W10A.test) return;
  const IT = LXP("w10a.");
  const W = window;
  // dup-ok: test/link-preview-net.test.js runs this file in a bare vm sandbox (no core.js), so it keeps its own helpers
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  // dup-ok: vm-loaded by test/link-preview-net.test.js (no core.js lsGetJSON there)
  const lsGet = (k, d) => { try { const v = SafeJSON.or(localStorage.getItem(k), null); return v == null ? d : v; } catch (e) { return d; } };
  // dup-ok: vm-loaded by test/link-preview-net.test.js (no core.js lsSetJSON there)
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };
  const isHost = () => !!(W.claude && typeof W.claude.use === "function");

  /* ======================================================================
     PDF EMBEDS BY WEB ADDRESS, LINK PREVIEWS IN THE APPS
     ====================================================================== */
  let cspBlocked = false;
  /** Can a PDF from another site be shown in an <object> here? Not in claude.ai or the desktop app (their CSP), not after a
   *  CSP violation, and only when a page-level CSP (if any) allows other https origins for objects. */
  function pdfUrlOk(u) {
    u = String(u || ""); if (!/^https:\/\//i.test(u) && !(/^http:\/\//i.test(u) && location.protocol !== "https:")) return false;
    if (cspBlocked || isHost() || (W.__TAURI__ && W.__TAURI__.core)) return false;
    if (typeof TrellisSpaces === "object" && TrellisSpaces.holdImages()) return false; // a space member's PDF is a link, not a zero-click load
    for (const meta of document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]')) { // every policy must allow it (rtc: the page ships its own)
      const dir = {}; String(meta.content || "").split(";").forEach(p => { const a = p.trim().split(/\s+/); if (a[0]) dir[a[0].toLowerCase()] = a.slice(1); });
      const list = dir["object-src"] || dir["default-src"]; if (list && !list.some(s => s === "*" || s === "https:" || u.startsWith(s.replace(/\/?\*?$/, "")))) return false;
    }
    return true;
  }
  document.addEventListener("securitypolicyviolation", e => {
    if (!/^(object|frame|child|default)-src/.test(e.violatedDirective || e.effectiveDirective || "")) return;
    cspBlocked = true; $all(".afe-e-pdf object.w10a-pdf").forEach(o => o.remove());
  });

  const LP_KEY = "w10a-lp-v1", LP_TTL = 7 * 864e5; const lpMem = new Map();
  const appEnv = () => { try { return typeof TrellisPlatform !== "undefined" && TrellisPlatform.env().app; } catch (e) { return false; } };
  /** Refuse loopback, private, link-local, reserved and .local hosts (the request runs on the user's own device and network).
   *  NET-05: also a trailing dot ("localhost.") and IPv6 forms that carry an IPv4 address (::a.b.c.d, ::ffff:, NAT64, 6to4). */
  // IANA special-purpose ranges, in step with desktop/src-tauri/src/lib.rs ip_never / ip_local and server/src/safe-fetch.js
  const v4Bad = (a, b, c) => a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113);
  /** Whether a link preview may be fetched for an address: http(s) only, no local, private or link-local hosts (IPv4 and IPv6 forms). */
  function hostOk(u) {
    let h; try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return false; h = x.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/(?<!\.)\.+$/, ""); } catch (e) { return false; }
    if (!h || h === "localhost" || /\.(localhost|local|internal|lan|home|home\.arpa)$/.test(h) || !h.includes(".") && !h.includes(":")) return false;
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (m) return !v4Bad(+m[1], +m[2], +m[3]);
    if (h.includes(":")) { // the URL parser gives IPv6 as hex groups ("::7f00:1"): expand to 8 words
      const [p, q] = h.split("::"), A = p ? p.split(":") : [], B = q ? q.split(":") : [];
      const w = A.concat(Array(q === undefined ? 0 : Math.max(0, 8 - A.length - B.length)).fill("0"), B).map(x => parseInt(x, 16) || 0);
      const in4 = (x, y) => v4Bad(x >> 8, x & 255, y >> 8);
      if (w.slice(0, 6).every(x => !x) || (w.slice(0, 5).every(x => !x) && w[5] === 0xffff) || (w.slice(0, 4).every(x => !x) && w[4] === 0xffff && !w[5]) || (w[0] === 0x64 && w[1] === 0xff9b && (w[2] === 1 || in4(w[6], w[7]))) || (w[0] === 0x2002 && in4(w[1], w[2]))) return false;
      if ((w[0] === 0x100 && !w[1] && !w[2] && w[3] < 2) || (w[0] === 0x2001 && (w[1] < 0x200 || w[1] === 0xdb8)) || w[0] === 0x3fff || w[0] === 0x5f00) return false; // discard, 2001::/23 (Teredo), documentation, SRv6
      if ((w[0] & 0xfe00) === 0xfc00 || (w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0 || (w[0] & 0xff00) === 0xff00) return false;
    }
    return true;
  }
  /** Open Graph / Twitter / <title> fields from an HTML document. */
  function ogFrom(html, url) {
    const doc = new DOMParser().parseFromString(String(html).slice(0, 600000), "text/html");
    const meta = (...ks) => { for (const k of ks) { const el = doc.querySelector(`meta[property="${k}"],meta[name="${k}"]`); const v = el && (el.getAttribute("content") || "").trim(); if (v) return v; } return ""; };
    let image = meta("og:image", "og:image:url", "twitter:image"); try { image = image ? new URL(image, url).href : ""; } catch (e) { image = ""; }
    return { title: (meta("og:title", "twitter:title") || ((doc.querySelector("title") || {}).textContent || "")).trim().slice(0, 300), description: meta("og:description", "twitter:description", "description").slice(0, 500), image: /^https:\/\/[^\s"'<>()]+$/i.test(image) ? image : "", siteName: meta("og:site_name").slice(0, 100) };
  }
  /** o.ask: the person started this lookup (an app build without the TrellisNet plugin may then ask about the host;
   *  otherwise the answer is {ask: true}, never cached, and the card offers "Show preview"). */
  async function appPreview(url, o) {
    url = String(url || ""); if (!appEnv() || !hostOk(url)) return null; const ask = !!(o && o.ask);
    if (lpMem.has(url) && !(ask && lpMem.get(url) instanceof Promise)) return lpMem.get(url);
    const cache = lsGet(LP_KEY, {}) || {}; const c = cache[url]; if (c && Date.now() - c.at < LP_TTL) { lpMem.set(url, c.v); return c.v; }
    const p = (async () => {
      try {
        const P = TrellisPlatform, o = { headers: { Accept: "text/html,application/xhtml+xml" }, ask };
        const r = await (P.httpPublic ? P.httpPublic(url, o, hostOk) : P.http(url, o)); if (!r || r.ask) return r && { ask: true }; // mobile: every hop's addresses checked (platform.js httpPublic)
        const ct = (r.headers && r.headers["content-type"]) || "";
        if (r.url && !hostOk(r.url)) return null; // NET-05: redirected into the local network (the mobile app's native HTTP follows redirects)
        if (r.status < 200 || r.status >= 300 || (ct && !/html/i.test(ct))) return null;
        const v = ogFrom(r.text || "", url); if (!v.title && !v.description) return null;
        const cc = lsGet(LP_KEY, {}) || {}; cc[url] = { v, at: Date.now() }; Object.keys(cc).sort((a, b) => cc[b].at - cc[a].at).slice(150).forEach(k => delete cc[k]); lsSet(LP_KEY, cc);
        return v;
      } catch (e) { return null; }
    })();
    lpMem.set(url, p); const v = await p; if (v && v.ask) lpMem.delete(url); else lpMem.set(url, v); return v;
  }
  /** Fill a link card with its preview (title, description, image), or show the Look up button while a lookup waits for consent. */
  function fillCard(a, v) {
    if (v && v.ask && a.isConnected && !(a.nextElementSibling && a.nextElementSibling.dataset.w10aAsk)) { // waits for a click (no prompt for what is merely on screen)
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm"; b.dataset.w10aAsk = "1"; b.textContent = IT("netShow", "Show preview");
      b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); appPreview(a.getAttribute("href") || "", { ask: true }).then(w => { b.remove(); fillCard(a, w); }); };
      a.insertAdjacentElement("afterend", b); return;
    }
    if (!v || v.ask || !a.isConnected) return; const tx = a.querySelector(".afe-card-tx"); if (!tx) return;
    const b = tx.querySelector("b"); if (b && v.title) b.textContent = v.title;
    if (v.description && !tx.querySelector(".w9p-lp-d")) { const d = document.createElement("span"); d.className = "w9p-lp-d"; d.textContent = v.description; tx.insertBefore(d, tx.lastElementChild); }
    const host = tx.lastElementChild; if (host && v.siteName && host.classList.contains("muted") && !host.dataset.w10a) { host.dataset.w10a = "1"; host.textContent = v.siteName + " · " + host.textContent; }
    if (v.image && !a.querySelector(".w9p-lp-img")) { const im = document.createElement("img"); im.className = "w9p-lp-img"; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = v.image; im.onerror = () => im.remove(); a.appendChild(im); }
    a.classList.add("w9p-lp");
  }
  /** Turn the link cards inside root into previews where lookups are allowed. @returns {number} cards filled */
  function enhanceCards(root) {
    if (!appEnv() || (W.PagesStore && W.PagesStore.previewOn && W.PagesStore.previewOn())) return 0; let n = 0;
    if (lpGet("lookupTitles", null) !== true) { if (document.querySelector(".afe-card-a")) LinkTitles.whenLook(() => enhanceCards(), "w10a-cards"); return 0; }
    $all(".afe-e-card a.afe-card-a:not([data-w9p-lp]):not([data-w10a-lp])", root || document).forEach(a => {
      const url = a.getAttribute("href") || ""; if (!/^https?:\/\//i.test(url)) return;
      a.dataset.w10aLp = "1"; n++; appPreview(url).then(v => fillCard(a, v));
    });
    return n;
  }
  let lpTimer = null;
  try { new MutationObserver(() => { if (lpTimer || !appEnv()) return; lpTimer = setTimeout(() => { lpTimer = null; enhanceCards(); }, 150); }).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* no page to watch */ }
  Object.assign(W10A, { pdfUrlOk, hostOk, ogFrom, appPreview, enhanceCards });

  addStyle(`
.afe-e-pdf object.w10a-pdf{width:100%;height:520px;border:1px solid var(--line);border-radius:8px}
`);
})();
