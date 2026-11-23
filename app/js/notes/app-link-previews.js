/* PDF embeds by web address and link preview cards in the desktop and mobile apps (W10A; prefix w10a). */
"use strict";
(() => {
  if (!W10A.test) return;
  const IT = LXP("w10a.");
  const W = window;
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const isHost = () => !!(W.claude && typeof W.claude.use === "function");

  /* ======================================================================
     5. PDF EMBEDS BY WEB ADDRESS, LINK PREVIEWS IN THE APPS
     ====================================================================== */
  let cspBlocked = false;
  /** Can a PDF from another site be shown in an <object> here? Not in claude.ai or the desktop app (their CSP), not after a
   *  CSP violation, and only when a page-level CSP (if any) allows other https origins for objects. */
  function pdfUrlOk(u) {
    u = String(u || ""); if (!/^https:\/\//i.test(u) && !(/^http:\/\//i.test(u) && location.protocol !== "https:")) return false;
    if (cspBlocked || isHost() || (W.__TAURI__ && W.__TAURI__.core)) return false;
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
  /** Refuse loopback, private, link-local and .local hosts (the request runs on the user's own device and network). */
  function hostOk(u) {
    let h; try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return false; h = x.hostname.toLowerCase().replace(/^\[|\]$/g, ""); } catch (e) { return false; }
    if (!h || h === "localhost" || /\.(localhost|local|internal|lan|home)$/.test(h) || !h.includes(".") && !h.includes(":")) return false;
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (m) { const [a, b] = [+m[1], +m[2]]; if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return false; }
    if (h.includes(":") && (h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^::ffff:/.test(h))) return false;
    return true;
  }
  /** Open Graph / Twitter / <title> fields from an HTML document. */
  function ogFrom(html, url) {
    const doc = new DOMParser().parseFromString(String(html).slice(0, 600000), "text/html");
    const meta = (...ks) => { for (const k of ks) { const el = doc.querySelector(`meta[property="${k}"],meta[name="${k}"]`); const v = el && (el.getAttribute("content") || "").trim(); if (v) return v; } return ""; };
    let image = meta("og:image", "og:image:url", "twitter:image"); try { image = image ? new URL(image, url).href : ""; } catch (e) { image = ""; }
    return { title: (meta("og:title", "twitter:title") || ((doc.querySelector("title") || {}).textContent || "")).trim().slice(0, 300), description: meta("og:description", "twitter:description", "description").slice(0, 500), image: /^https:\/\/[^\s"'<>()]+$/i.test(image) ? image : "", siteName: meta("og:site_name").slice(0, 100) };
  }
  async function appPreview(url) {
    url = String(url || ""); if (!appEnv() || !hostOk(url)) return null;
    if (lpMem.has(url)) return lpMem.get(url);
    const cache = lsGet(LP_KEY, {}) || {}; const c = cache[url]; if (c && Date.now() - c.at < LP_TTL) { lpMem.set(url, c.v); return c.v; }
    const p = (async () => {
      try {
        const r = await TrellisPlatform.http(url, { headers: { Accept: "text/html,application/xhtml+xml" } });
        const ct = (r.headers && r.headers["content-type"]) || "";
        if (r.status < 200 || r.status >= 300 || (ct && !/html/i.test(ct))) return null;
        const v = ogFrom(r.text || "", url); if (!v.title && !v.description) return null;
        const cc = lsGet(LP_KEY, {}) || {}; cc[url] = { v, at: Date.now() }; Object.keys(cc).sort((a, b) => cc[b].at - cc[a].at).slice(150).forEach(k => delete cc[k]); lsSet(LP_KEY, cc);
        return v;
      } catch (e) { return null; }
    })();
    lpMem.set(url, p); const v = await p; lpMem.set(url, v); return v;
  }
  function fillCard(a, v) {
    if (!v || !a.isConnected) return; const tx = a.querySelector(".afe-card-tx"); if (!tx) return;
    const b = tx.querySelector("b"); if (b && v.title) b.textContent = v.title;
    if (v.description && !tx.querySelector(".w9p-lp-d")) { const d = document.createElement("span"); d.className = "w9p-lp-d"; d.textContent = v.description; tx.insertBefore(d, tx.lastElementChild); }
    const host = tx.lastElementChild; if (host && v.siteName && host.classList.contains("muted") && !host.dataset.w10a) { host.dataset.w10a = "1"; host.textContent = v.siteName + " · " + host.textContent; }
    if (v.image && !a.querySelector(".w9p-lp-img")) { const im = document.createElement("img"); im.className = "w9p-lp-img"; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = v.image; im.onerror = () => im.remove(); a.appendChild(im); }
    a.classList.add("w9p-lp");
  }
  function enhanceCards(root) {
    if (!appEnv() || (W.W9P && W.W9P.previewOn && W.W9P.previewOn())) return 0; let n = 0;
    $all(".afe-e-card a.afe-card-a:not([data-w9p-lp]):not([data-w10a-lp])", root || document).forEach(a => {
      const url = a.getAttribute("href") || ""; if (!/^https?:\/\//i.test(url)) return;
      a.dataset.w10aLp = "1"; n++; appPreview(url).then(v => fillCard(a, v));
    });
    return n;
  }
  let lpTimer = null;
  try { new MutationObserver(() => { if (lpTimer || !appEnv()) return; lpTimer = setTimeout(() => { lpTimer = null; enhanceCards(); }, 150); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  Object.assign(W10A, { pdfUrlOk, hostOk, ogFrom, appPreview, enhanceCards });

  addStyle(`
.afe-e-pdf object.w10a-pdf{width:100%;height:520px;border:1px solid var(--line);border-radius:8px}
`);
})();
