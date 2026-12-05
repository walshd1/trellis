"use strict";
/**
 * Unsplash proxy (wave 9; Vikunja keeps one Unsplash key on its server for everyone).
 * The operator sets TRELLIS_SYNC_UNSPLASH_KEY (an Unsplash "Access Key"); the app then searches backgrounds and page covers
 * through its own sync server, without a key of its own:
 *   GET  /v1/unsplash                    → {available: bool}
 *   GET  /v1/unsplash/search?query=&page= → Unsplash's search result, trimmed to what the app uses
 *                                          ({total, results: [{id, urls: {regular, small, thumb}, alt_description, description,
 *                                          user: {name, links: {html}}, links: {download_location}}]})
 *   POST /v1/unsplash/download {url}     → pings a photo's download_location (Unsplash API guideline: "trigger a download")
 * Only api.unsplash.com is contacted, only with the operator's key; photos stay hotlinked from images.unsplash.com.
 * Searches are cached for 10 minutes (100 entries) to stay inside Unsplash's hourly rate limit.
 */
const { HttpError } = require("./http-util");

const IMG = /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/;
const DL = /^https:\/\/api\.unsplash\.com\/photos\/[A-Za-z0-9_-]+\/download(\?[A-Za-z0-9\-._~=&%]*)?$/;

function createUnsplash(config, { fetchImpl } = {}) {
  const key = String(config.unsplashKey || "").trim();
  const cache = new Map();
  const available = () => !!key && !!fetchImpl;
  const headers = () => ({ Authorization: "Client-ID " + key, "Accept-Version": "v1" });
  async function call(url) {
    let r;
    try { r = await fetchImpl(url, { headers: headers(), signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined }); }
    catch (e) { throw new HttpError(502, "Unsplash could not be reached"); }
    if (r.status === 401 || r.status === 403) throw new HttpError(502, "Unsplash refused the server's access key");
    if (r.status === 429) throw new HttpError(429, "Unsplash's rate limit was reached; try again later");
    if (!r.ok) throw new HttpError(502, `Unsplash answered HTTP ${r.status}`);
    return r.json();
  }
  async function search(query, page = 1) {
    if (!available()) throw new HttpError(404, "Unsplash is not set up on this server (TRELLIS_SYNC_UNSPLASH_KEY)");
    const q = String(query || "").trim().slice(0, 100); if (!q) throw new HttpError(400, "send a search word as ?query=");
    const pg = Math.min(20, Math.max(1, parseInt(page, 10) || 1));
    const ck = q.toLowerCase() + "|" + pg; const hit = cache.get(ck);
    if (hit && Date.now() - hit.at < 600000) return hit.v;
    const j = await call(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&page=${pg}&per_page=12&orientation=landscape&content_filter=high`);
    const results = ((j && j.results) || []).filter(p => p && typeof p.id === "string" && p.urls && IMG.test(p.urls.regular || "")).map(p => ({
      id: p.id,
      urls: { regular: p.urls.regular, small: IMG.test(p.urls.small || "") ? p.urls.small : p.urls.regular, thumb: IMG.test(p.urls.thumb || "") ? p.urls.thumb : p.urls.regular },
      alt_description: String(p.alt_description || "").slice(0, 300), description: String(p.description || "").slice(0, 300),
      user: { name: String((p.user && p.user.name) || "Unsplash").slice(0, 100), links: { html: /^https:\/\/unsplash\.com\//.test((p.user && p.user.links && p.user.links.html) || "") ? p.user.links.html : "https://unsplash.com" } },
      links: { download_location: DL.test((p.links && p.links.download_location) || "") ? p.links.download_location : null },
    }));
    const v = { total: Number(j && j.total) || results.length, results };
    cache.set(ck, { v, at: Date.now() }); if (cache.size > 100) cache.delete(cache.keys().next().value);
    return v;
  }
  async function download(url) {
    if (!available()) throw new HttpError(404, "Unsplash is not set up on this server (TRELLIS_SYNC_UNSPLASH_KEY)");
    if (!DL.test(String(url || ""))) throw new HttpError(400, "send the photo's download_location from api.unsplash.com");
    await call(url);
    return { ok: true };
  }
  return { available, search, download };
}

module.exports = { createUnsplash };
