/* Page titles for captured web addresses: shell, sync server or direct fetch (lazy: LinkTitles.call; merged into W13CM; prefix w13c).
 * Loads lazily (lazy, loaded by js/tasks/link-titles.js), not at start-up.
 * Stored: layout lookupTitles, layout w13cRetry.
 * Tests: link-preview-net.test.js.
 */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const clean = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const lookOn = () => lpGet("lookupTitles", null) === true; // asked once: askLook below
  const artifact = () => !!(W.claude && W.claude.use) || (() => { try { return Sandbox.active; } catch (e) { return false; } })();
  const appEnv = () => { try { return !!TrellisPlatform.env().app; } catch (e) { return false; } };
  /** fetch with a timeout (ms, default 5 s), aborted after it. */
  async function tfetch(url, o, ms = 5000) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, Object.assign({ signal: ctl.signal }, o)); } finally { clearTimeout(tm); }
  }
  /** A response's text read up to max characters (the stream cancelled after that). */
  async function readCapped(r, max) {
    if (!r.body || !r.body.getReader) return (await r.text()).slice(0, max);
    const rd = r.body.getReader(); const parts = []; let n = 0;
    for (;;) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n >= max) { try { rd.cancel(); } catch (e) { /* closed */ } break; } }
    const all = new Uint8Array(Math.min(n, max)); let o = 0; for (const p of parts) { const take = Math.min(p.length, all.length - o); all.set(p.subarray(0, take), o); o += take; if (o >= all.length) break; }
    const cs = /charset=([\w-]+)/i.exec(r.headers.get("content-type") || ""); let dec; try { dec = new TextDecoder(cs ? cs[1] : "utf-8"); } catch (e) { dec = new TextDecoder(); }
    return dec.decode(all);
  }
  const pending = new Map();
  /** → {title} | {refused: true} (not asked: off, artifact, refused host) | {fail: true} (no answer, not a web page) */
  function lookup(url, ask = true) { // ask: the person started it (an app without the TrellisNet plugin may ask about the host)
    url = String(url || "").trim();
    if (!lookOn() || artifact() || !/^https?:\/\//i.test(url) || !W10A.hostOk(url)) return Promise.resolve({ refused: true });
    if (pending.has(url)) return pending.get(url);
    const p = (async () => {
      try {
        if (appEnv()) { const v = await W10A.appPreview(url, { ask }); return v && v.title ? { title: clean(v.title) } : { fail: true }; }
        const srv = W.ServerFeatures && ServerFeatures.server ? await ServerFeatures.server().catch(() => null) : null;
        if (srv) {
          const r = await tfetch(srv.base + "/v1/link-preview?url=" + encodeURIComponent(url), { headers: { Authorization: "Bearer " + srv.token } });
          if (r.ok) { const j = await TrellisInbound.answer("server.api", r); return j && j.title ? { title: clean(j.title) } : { fail: true }; }
          if (r.status === 403 || r.status === 400) return { refused: true };
          if (r.status !== 404) return { fail: true }; // 404: previews are off on the server; ask the site directly
        }
        const r = await tfetch(url, { credentials: "omit", referrerPolicy: "no-referrer", headers: { Accept: "text/html,application/xhtml+xml" } });
        if (!r.ok || (r.url && !W10A.hostOk(r.url)) || !/html/i.test(r.headers.get("content-type") || "")) return { fail: true };
        const t = clean(W10A.ogFrom(await readCapped(r, 512 * 1024), url).title);
        return t ? { title: t } : { fail: true };
      } catch (e) { return { fail: true }; }
      finally { pending.delete(url); }
    })();
    pending.set(url, p); return p;
  }
  /** The captured task still titled with its address gets the page title (and so does its link, if still the address). */
  async function titleFor(id, retry) {
    const t0 = S.tasks[id]; if (!t0) return null; const url = t0.title;
    const r = await lookup(url, !retry); const t = S.tasks[id];
    if (!t || t.deletedAt || t.title !== url) return null; // edited meanwhile: leave it
    if (r.title) { updateTask(id, { title: r.title, links: (t.links || []).map(l => (l && l.url === url && l.title === url ? Object.assign({}, l, { title: r.title }) : l)) }); return r.title; }
    if (r.fail && !retry) lpSet("w13cRetry", [...new Set((lpGet("w13cRetry", []) || []).concat(id))].slice(-50)); // once more at the next start
    return null;
  }
  async function retryTitles() { const ids = lpGet("w13cRetry", []) || []; lpSet("w13cRetry", null); for (const id of ids) await titleFor(id, true); }
  const lookupLabel = url => lookup(url).then(r => r.title || null);

  /* Ask once (owner decision): the first time a link would be looked up (a captured address, a link added in the drawer, a
     preview card), an inline prompt asks; nothing is fetched until it is answered. Yes / No is stored in lookupTitles (the
     Settings switch); a yes runs what waited (one per key). Not in the claude.ai page or the sandbox (no lookups there). */
  const waiting = new Map(); let seq = 0;
  /** Ask once whether to look up page titles (a banner with Yes / No; lookupTitles remembers the answer); fn runs if the answer is yes. */
  function askLook(fn, key) {
    if (artifact() || !W.document || lpGet("lookupTitles", null) != null) return;
    if (fn) waiting.set(key || "k" + seq++, fn);
    if (document.getElementById("w13cAsk")) return;
    const T = LXP("w13c.");
    const el = document.createElement("div"); el.id = "w13cAsk"; el.className = "w13c-ask"; el.setAttribute("role", "group"); el.setAttribute("aria-labelledby", "w13cAskQ");
    el.innerHTML = `<span id="w13cAskQ">${esc(T("ask", "Look up page titles for links you add? Trellis fetches each page to read its title."))}</span><button type="button" class="btn sm primary" data-v="1">${esc(T("askYes", "Yes"))}</button><button type="button" class="btn sm" data-v="0">${esc(T("askNo", "No"))}</button>`;
    el.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const yes = b.dataset.v === "1"; lpSet("lookupTitles", yes); el.remove();
      const q = [...waiting.values()]; waiting.clear();
      if (yes) q.forEach(f => { try { f(); } catch (err) { console.error(err); } });
      if (W.refreshSettings) W.refreshSettings();
    });
    addStyle(`.w13c-ask{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:900;display:flex;flex-wrap:wrap;align-items:center;gap:8px;max-width:min(560px,calc(100vw - 32px));padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);box-shadow:0 6px 24px rgba(0,0,0,.18)}.w13c-ask span{flex:1 1 240px}`);
    document.body.appendChild(el);
  }

  const api = { titleFor, retryTitles, lookup, lookupLabel, askLook };
  if (W.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api); // the lazy w13c modules merge into W13CM
  try { module.exports = api; } catch (e) { /* browser */ }
})();
