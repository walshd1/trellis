/* Page titles for captured web addresses: shell, sync server or direct fetch (lazy: W13C.call; merged into W13CM; prefix w13c). */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const clean = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const lookOn = () => lpGet("lookupTitles", true) !== false;
  const artifact = () => !!(W.claude && W.claude.use) || !!W.W5B_SANDBOX;
  const appEnv = () => { try { return !!TrellisPlatform.env().app; } catch (e) { return false; } };
  async function tfetch(url, o, ms = 5000) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, Object.assign({ signal: ctl.signal }, o)); } finally { clearTimeout(tm); }
  }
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
  function lookup(url) {
    url = String(url || "").trim();
    if (!lookOn() || artifact() || !/^https?:\/\//i.test(url) || !W10A.hostOk(url)) return Promise.resolve({ refused: true });
    if (pending.has(url)) return pending.get(url);
    const p = (async () => {
      try {
        if (appEnv()) { const v = await W10A.appPreview(url); return v && v.title ? { title: clean(v.title) } : { fail: true }; }
        const srv = W.W10D && W10D.server ? await W10D.server().catch(() => null) : null;
        if (srv) {
          const r = await tfetch(srv.base + "/v1/link-preview?url=" + encodeURIComponent(url), { headers: { Authorization: "Bearer " + srv.token } });
          if (r.ok) { const j = await r.json().catch(() => ({})); return j && j.title ? { title: clean(j.title) } : { fail: true }; }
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
    const r = await lookup(url); const t = S.tasks[id];
    if (!t || t.deletedAt || t.title !== url) return null; // edited meanwhile: leave it
    if (r.title) { updateTask(id, { title: r.title, links: (t.links || []).map(l => (l && l.url === url && l.title === url ? Object.assign({}, l, { title: r.title }) : l)) }); return r.title; }
    if (r.fail && !retry) lpSet("w13cRetry", [...new Set((lpGet("w13cRetry", []) || []).concat(id))].slice(-50)); // once more at the next start
    return null;
  }
  async function retryTitles() { const ids = lpGet("w13cRetry", []) || []; lpSet("w13cRetry", null); for (const id of ids) await titleFor(id, true); }
  const lookupLabel = url => lookup(url).then(r => r.title || null);

  const api = { titleFor, retryTitles, lookup, lookupLabel };
  if (W.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api); // the lazy w13c modules merge into W13CM
  try { module.exports = api; } catch (e) { /* browser */ }
})();
