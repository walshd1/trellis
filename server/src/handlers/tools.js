"use strict";
/**
 * /v1 tool routes as a handler family (clean code audit SRV-01, moved unchanged out of v1 in src/v1.js): link previews
 * for the app's link cards (/v1/link-preview, SSRF-safe, rate-limited per token), the Unsplash proxy with the operator's
 * key (/v1/unsplash), document conversion with LibreOffice (/v1/convert, src/convert.js; off unless
 * TRELLIS_SYNC_LIBREOFFICE is set, rate-limited per token), publishing to the web (/v1/publish, src/publish.js; a new
 * item passes the abuse gate) and calendar feeds whose hosts block browser CORS (/v1/fetch-ics, src/fetch-ics.js).
 * They run after every check of v1 that comes before the handler registry.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/route-handlers.test.js
 * (RH-09), link-preview*.test.js, unsplash*.test.js, convert*.test.js, publish*.test.js, fetch-ics*.test.js.
 */
const { isEncrypted } = require("../service");
const { readBody, readJson, send, HttpError } = require("../http-util");

/** deps: {config, store, spaces, previewRate, tokenKey, linkPreview, unsplash, converter, convertRate, abuseGate,
 *  refRecord, publish, icsFetcher, publicBase} → {handlers, trees}. */
function createTools({ config, store, spaces, previewRate, tokenKey, linkPreview, unsplash, converter, convertRate, abuseGate, refRecord, publish, icsFetcher, publicBase }) {
  /** A link card's preview (wave 9; SSRF-safe like fetch-ics). */
  async function linkPreviewRoute(req, res, { M, ns, q, auth }) {
    if (M !== "GET") throw new HttpError(405, "method not allowed");
    if (previewRate.exceeded(tokenKey(auth))) return send(res, 429, { error: "too many link previews for this token; try again in a minute" }, { "Retry-After": "60" });
    try { return send(res, 200, await linkPreview.preview(q.url, "ns:" + ns), { "Cache-Control": "private, max-age=3600" }); }
    catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
  }
  /** The Unsplash proxy (wave 9). */
  async function unsplashRoute(req, res, { seg, M, q }) {
    if (seg.length === 1 && M === "GET") return send(res, 200, { available: unsplash.available() });
    if (seg.length === 2 && seg[1] === "search" && M === "GET") return send(res, 200, await unsplash.search(q.query || q.q, q.page), { "Cache-Control": "private, max-age=600" });
    if (seg.length === 2 && seg[1] === "download" && M === "POST") { const body = await readJson(req, config.maxJsonBody); return send(res, 200, await unsplash.download(body.url)); }
    throw new HttpError(404, "not found");
  }
  /** Document conversion: GET/HEAD tells what the converter can do; POST converts one document. */
  async function convert(req, res, { M, q, auth }) {
    if (M === "GET" || M === "HEAD") return send(res, 200, converter.info(), { "Cache-Control": "no-store" });
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    if (!converter.enabled) { req.resume(); throw new HttpError(404, "document conversion is not enabled on this server"); }
    if (convertRate.exceeded(tokenKey(auth))) { req.resume(); return send(res, 429, { error: "too many conversions for this token; try again later" }, { "Retry-After": String(Math.ceil((config.convertRateWindowMs || 60000) / 1000)) }); }
    const buf = await readBody(req, config.convertMaxBytes || 20 * 1024 * 1024);
    try {
      const out = await converter.convert(buf, q.to);
      return send(res, 200, out.bytes, { "Content-Type": out.type, "Content-Length": String(out.bytes.length), "Content-Disposition": `attachment; filename="document.${out.ext}"`, "Cache-Control": "no-store" });
    } catch (e) { // busy / too slow / too large: the converter's own wording (sendError hides 5xx messages)
      if (e instanceof HttpError && [502, 503, 504].includes(e.status)) return send(res, e.status, { error: e.message }, e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
      throw e;
    }
  }
  /** Publish to the web: the device uploads a plain copy of one item. */
  async function publishRoute(req, res, { seg, M, ns, auth }) {
    if (seg.length === 1 && M === "POST") await abuseGate("publish", ns); // a new published item (TRELLIS_SYNC_ABUSE)
    const own = M !== "GET" ? (await store.read(ns)).snapshot : null;
    const personal = auth.kind !== "member";
    // a server token publishing a shared space's item (R3 fix): the item is not in the caller's library but in a space here
    const spaceRecord = personal && spaces && own ? async ref => {
      const r = refRecord(ref); if (!r) return false;
      if (!isEncrypted(own)) { const mine = own[r.coll] && Object.prototype.hasOwnProperty.call(own[r.coll], r.id) ? own[r.coll][r.id] : null; if (mine) return typeof mine.workspaceId === "string" && /^sp[A-Za-z0-9_-]{22}$/.test(mine.workspaceId); }
      return spaces.holdsRecord(r.coll, r.id, ns); // best-effort: the caller's own spaces only (R10-02 / R10-03)
    } : null;
    return publish.route(req, res, { seg, M, ns, readJson, send, base: publicBase(req), encrypted: !!own && isEncrypted(own), personal, spaceRecord });
  }
  /** A calendar feed fetched for the app (js/calendar/ics-fetch.js). */
  async function fetchIcs(req, res, { M, q }) {
    if (M !== "GET") throw new HttpError(405, "method not allowed");
    try { return send(res, 200, await icsFetcher.fetchIcs(q.url), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" }); }
    catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
  }
  return { handlers: { "GET /v1/link-preview": linkPreviewRoute, "GET POST /v1/convert": convert, "GET /v1/fetch-ics": fetchIcs }, trees: { "/v1/unsplash": unsplashRoute, "/v1/publish": publishRoute } };
}

module.exports = { createTools };
