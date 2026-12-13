"use strict";
/**
 * /v1, the sync and REST API (clean code audit SRV-02 step 5, moved unchanged out of createApp in src/app.js). v1(req, res,
 * url, auth) runs after the request stage "v1" (src/request-stages.js) has signed the caller in. Its checks come first and
 * keep their order: the signalling relay (full tokens only), capture-only tokens (POST /v1/capture only), the role gate of
 * shared spaces, the API token scope, then the inbound gate's second stage (src/inbound.js prepare: the route, its query
 * and body). Then the routes: snapshot and delta sync, live channels, spaces, the record routes (src/handlers/records.js),
 * capture, the library's secrets (src/handlers/secrets.js), attachments (src/handlers/attachments.js), publishing and the
 * integrations. ctx carries the server's parts (src/compose.js), sign-in (src/auth.js) and the handler families.
 *
 * Loaded by: src/app.js. Tests: server/test/refusal-order.test.js (the order of the checks), rest.test.js,
 * inbound-routes.test.js, space-authz.test.js and the HTTP suite.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const HAF = require("./ha-feed"); // replication change feed (package n-ha)
const { isEncrypted } = require("./service");
const { handleAreasSections } = require("./areas-sections");
const { readBody, readJson, send, parseMultipart, parseQuery, truthy, HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");
const Inbound = require("./inbound"); // the inbound gate: every request is checked against src/inbound-routes.js before any handler runs

/* Capture webhook audio (Mindwtr): accepted recording types, by extension. */
const AUDIO_TYPES = { ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".webm": "audio/webm" };
const AUDIO_BY_MIME = { "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "video/mp4": ".mp4", "audio/aac": ".aac", "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/ogg": ".ogg", "audio/webm": ".webm", "video/webm": ".webm" };
function captureAudioExt(filename, contentType) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (AUDIO_TYPES[ext]) return ext;
  return AUDIO_BY_MIME[String(contentType || "").toLowerCase().split(";")[0].trim()] || null;
}

function createV1(ctx) {
  const { routes, config, store, quota, signal, gate, spaces, checkScope, connect, models, devices, clientIp, tsec, bearerOf, ws, publicBase, oauthGoogle, w10d, service, live, records, RECORDS_PASS, webdav, nextcloud, secrets, SECRETS_PASS, previewRate, tokenKey, linkPreview, unsplash, converter, convertRate, abuseGate, refRecord, publish, attachments, prsync, govNotify, imap, audit, omni, integrations, w10i, icsFetcher } = ctx;
  /** A capture request's body → {fields, audio}: the form or JSON fields (plain text is {text}) and, from a multipart
   *  form, the recording to attach ({data, ext, name, type}) or null. */
  async function readCapture(req) {
    const ctype = String(req.headers["content-type"] || "").toLowerCase();
    const buf = await readBody(req, ctype.startsWith("multipart/") ? config.maxAttachment : config.maxJsonBody);
    let fields = {}, audio = null;
    if (ctype.startsWith("multipart/form-data")) {
      const parts = parseMultipart(buf, req.headers["content-type"], { maxParts: config.multipartMaxParts }); // 413 past the part cap
      // the text fields of a form are held to the JSON limit: only the recording may use the attachment limit
      let fieldBytes = 0;
      for (const x of parts) if (x.filename === null) fieldBytes += x.data.length;
      if (fieldBytes > config.maxJsonBody) throw new HttpError(413, "capture fields too large", { limitBytes: config.maxJsonBody });
      // Mindwtr: an `audio` part (m4a, mp4, aac, mp3, wav, ogg, webm) is attached to the created task; no transcription.
      const a = parts.find(x => x.name === "audio" || (x.filename !== null && /^(audio|video)\//.test(x.contentType || "")));
      if (a && a.data.length) {
        const ext = captureAudioExt(a.filename, a.contentType);
        if (!ext) throw new HttpError(415, "unsupported audio type: send m4a, mp4, aac, mp3, wav, ogg or webm");
        if (a.data.length > config.maxAttachment) throw new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment });
        audio = { data: a.data, ext, name: String(a.filename || "voice-note" + ext).replace(/[^\w. -]/g, "_").slice(0, 120), type: AUDIO_TYPES[ext] };
      }
      for (const x of parts) if (x.filename === null) fields[x.name] = x.data.toString("utf8");
      const ib = req.inbound; if (ib && ib.entry && ib.entry.schema) fields = Inbound.validate(ib.entry.schema, Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "audio"))); // the route's field schema (src/inbound-routes.js)
    } else if (ctype.startsWith("application/json")) {
      try { fields = buf.length ? safeJsonParse(buf.toString("utf8")) : {}; } catch { throw new HttpError(400, "invalid JSON body"); }
      if (!fields || typeof fields !== "object") fields = {};
    } else if (ctype.startsWith("text/plain") || !ctype) {
      fields = { text: buf.toString("utf8") };
      if (Inbound.CTRL_TEXT.test(fields.text)) throw new HttpError(400, "invalid request (control_char at text)", { code: "input_invalid", reason: "control_char", field: "text" });
    } else throw new HttpError(415, "send text/plain, application/json or multipart/form-data");
    return { fields, audio };
  }
  /** Store a capture's recording under the namespace's attachments/capture → the attachment its task references. */
  async function storeCaptureAudio(ns, audio) {
    // Store the recording first (orphan cleanup skips files younger than ORPHAN_GRACE_MS, src/handlers/attachments.js), then reference it.
    const file = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}${audio.ext}`;
    const dir = path.join(path.resolve(store.attachmentsDir(ns)), "capture");
    const held = await quota.reserve(ns, audio.data.length); // 507 past the namespace's storage budget
    try { await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(path.join(dir, file), audio.data); HAF.noteWrite(path.join(dir, file)); } catch (e) { await held.release(); throw e; }
    await held.commit(audio.data.length);
    return { id: "capture/" + file, name: audio.name, type: audio.type, size: audio.data.length, url: "/v1/attachments/capture/" + file, kind: "audio", source: "capture" };
  }

  /* ---------------- REST: /v1 ---------------- */
  async function v1(req, res, url, auth) {
    const p = url.pathname.replace(/\/+$/, "") || "/";
    const seg = p.split("/").slice(2); // after "v1"
    const q = parseQuery(url);
    const M = req.method;
    const ns = auth.ns;

    // direct sync's signalling relay (src/signal.js; off: 404): full tokens only (members meet the role gate's 403)
    if (seg[0] === "signal" && seg.length === 1 && auth.kind !== "member") { if (!signal) throw new HttpError(404, "not found"); await gate.prepare(req); return signal.route(req, res, { M, auth, q, readJson, send }); }
    if (auth.kind === "capture" && !(seg[0] === "capture" && seg.length === 1 && M === "POST")) throw new HttpError(403, "capture-only token: accepted on POST /v1/capture only");
    if (auth.kind === "member") await spaces.authorize(auth, M, seg); // default-deny role gate of shared spaces (src/space-authz.js)
    checkScope(auth, M, seg);
    // the inbound gate's second stage for /v1 (src/inbound.js prepare): after authentication, the role gate and the scope
    // check, before any handler: a route no entry describes is refused (404 / 405), a JSON body is read and checked here
    await gate.prepare(req);
    if (seg[0] === "connectors") return connect.manage(req, res, { seg, M, ns, auth, readJson }); // connections of the connect endpoint (library token only)
    if (seg[0] === "models") return models.route(req, res, { seg, M }); // speech models (src/models.js): members are refused by the gate, capture tokens above
    if (seg[0] === "devices" || seg[0] === "setup-key") return devices.route(req, res, { seg, M, ns, auth, q, readJson, send, ip: clientIp(req), proveKey: (spki, keyId) => tsec.verifyProof(req, spki, keyId, bearerOf(req)) }); // src/devices.js (API tokens: refused by checkScope)
    if (seg[0] === "workspace") { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return ws.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); } // src/int-ws.js
    if (seg[0] === "oauth") { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return oauthGoogle.route(req, res, { seg, M }); } // src/oauth-google.js
    const lim = auth.kind === "api" && auth.projects.length ? new Set(auth.projects) : null; // project-limited API token
    // the handler registry (src/route-handlers.js; SRV-01): the gate's entry for this request, after every check above
    { const h = routes.get(req.inbound && req.inbound.entry); if (h) return h(req, res, { url, seg, M, ns, q, auth, lim, params: req.inbound.params }); }

    // ---- snapshot sync ----
    if (w10d.handles(seg, M)) return w10d.route(req, res, { seg, M, ns, q, readJson, send, via: auth.via === "device" ? "device:" + auth.deviceId : auth.via || null }); // wave 10: /v1/events, /v1/presence, blob PUT (src/w10-data.js)
    if (seg[0] === "data" && seg.length === 1) {
      if (M === "PUT" && auth.kind === "api" && !auth.scopes.includes("read")) throw new HttpError(403, "syncing the whole library needs the read and write permissions");
      if (M === "GET" || M === "HEAD") {
        const { snapshot, etag } = await service.getData(ns);
        const inm = req.headers["if-none-match"];
        if (inm && inm.split(",").map(s => s.trim().replace(/^W\//, "")).includes(etag)) return send(res, 304, null, { ETag: etag });
        return send(res, 200, snapshot, { ETag: etag, "Cache-Control": "no-store" });
      }
      if (M === "PUT") {
        if (auth.kind === "member" && typeof q.delta === "string") spaces.checkNode(auth, q.delta.split(":")[0]); // claims for own nodes only
        const body = await readJson(req, config.maxBody);
        if (auth.kind === "member") await spaces.checkSync(auth, "data", body); // step S8: an e2e space takes its members' own signed v4 snapshots only
        const r = await service.putData(ns, body, { hook: auth.kind === "api", ifMatch: req.headers["if-match"] || null, device: req.headers["x-trellis-device"] || null, deltaAck: typeof q.delta === "string" ? q.delta : null, deltaVector: typeof q.vector === "string" ? q.vector : null, deltaKey: typeof q.dk === "string" ? q.dk : null });
        const { etag, ...out } = r;
        return send(res, 200, out, { ETag: etag });
      }
      throw new HttpError(405, "method not allowed");
    }

    // ---- delta sync (src/delta.js; README "Delta sync"): the entries since a version vector, both ways ----
    if (seg[0] === "delta" && seg.length === 1) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      const body = await readJson(req, config.deltaMaxBody || 8 * 1024 * 1024);
      const canWrite = auth.kind === "full" || (auth.kind === "api" && auth.scopes.includes("write")) || (auth.kind === "member" && spaces.canWrite(auth));
      if (auth.kind === "member") spaces.checkNode(auth, body && body.node); // a member speaks for its own nodes only
      if (auth.kind === "member") await spaces.checkSync(auth, "delta", body); // step S8: sealed v4 batches signed by the member's own kid in an e2e space
      return send(res, 200, await service.delta(ns, body, { canWrite, haves: auth.kind === "member", hook: auth.kind === "api", device: req.headers["x-trellis-device"] || null }), { "Cache-Control": "no-store" }); // R11-04: an API token's push runs the before-write hook
    }

    // ---- shared spaces' live channel (src/live.js; viewers and up by the gate; off: 404) ----
    if (seg[0] === "live" && seg.length === 1) {
      if (!live) throw new HttpError(404, "not found");
      return live.route(req, res, { M, auth, q, send });
    }
    // ---- shared spaces (src/spaces.js; off: 404 below) ----
    if (seg[0] === "spaces" && spaces) return spaces.route(req, res, { seg, M, auth, readJson, send, q });

    // ---- tasks, Taskwarrior contexts and import, projects, people, search, document pages (src/handlers/records.js) ----
    { const r = await records.route(req, res, { url, seg, M, ns, q, auth, lim }); if (r !== RECORDS_PASS) return r; }
    // ---- WebDAV for the plain web page (src/webdav-proxy.js): the user's own WebDAV folder, through this server ----
    if (seg[0] === "webdav") {
      if (auth.kind !== "full") throw new HttpError(403, "the WebDAV relay is for the server's own tokens");
      return webdav.route(req, res, { seg, M, ns, readJson, send });
    }

    if (seg[0] === "nextcloud" || seg[0] === "chat-notify" || seg[0] === "suites") return nextcloud.route(req, res, { seg, M, ns, q, auth, readJson, send }); // wave Q (src/int-nextcloud.js)

    // ---- projects ----
    if ((seg[0] === "areas" || seg[0] === "sections") && await handleAreasSections({ M, seg, q, ns, req, res, service, readJson, send, config, truthy })) return;
    // ---- capture ----
    if (seg[0] === "capture" && seg.length === 1 && M === "POST") {
      const { fields, audio } = await readCapture(req);
      const text = [fields.text, fields.transcription, fields.title].find(v => typeof v === "string" && v.trim());
      const attachment = audio ? await storeCaptureAudio(ns, audio) : null;
      const restricted = auth.kind === "capture" || (auth.kind === "api" && !auth.scopes.includes("write")); // SRV-02: no quick-add for capture-only tokens
      const r = await service.capture(ns, { text, attachment, captureId: fields.captureId ?? null, recordedAt: fields.recordedAt ?? null, restricted });
      // replay: the stored task only goes back to a caller that may read it (full token, or an API token with read on its
      // project); everyone else gets {replayed, id} (wave 11, red team SRV2-04: captureId is caller-chosen)
      if (r.replayed) {
        const t = r.task || {};
        const mayRead = auth.kind === "full" || (auth.kind === "api" && auth.scopes.includes("read") && (!lim || lim.has(t.projectId)));
        return send(res, 200, mayRead && !restricted ? Object.assign({ replayed: true }, t) : { replayed: true, id: t.id });
      }
      return send(res, 201, r.task);
    }

    // ---- the library's secrets: API tokens, phrase sign-in, capture tokens, secret URLs, MCP secrets (src/handlers/secrets.js) ----
    { const r = await secrets.route(req, res, { seg, M, ns, auth }); if (r !== SECRETS_PASS) return r; }

    // ---- link previews for the app's link cards (wave 9; SSRF-safe like fetch-ics) ----
    if (seg[0] === "link-preview" && seg.length === 1) {
      if (M !== "GET") throw new HttpError(405, "method not allowed");
      if (previewRate.exceeded(tokenKey(auth))) return send(res, 429, { error: "too many link previews for this token; try again in a minute" }, { "Retry-After": "60" });
      try { return send(res, 200, await linkPreview.preview(q.url, "ns:" + ns), { "Cache-Control": "private, max-age=3600" }); }
      catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
    }

    // ---- Unsplash proxy with the operator's key (wave 9) ----
    if (seg[0] === "unsplash") {
      if (seg.length === 1 && M === "GET") return send(res, 200, { available: unsplash.available() });
      if (seg.length === 2 && seg[1] === "search" && M === "GET") return send(res, 200, await unsplash.search(q.query || q.q, q.page), { "Cache-Control": "private, max-age=600" });
      if (seg.length === 2 && seg[1] === "download" && M === "POST") { const body = await readJson(req, config.maxJsonBody); return send(res, 200, await unsplash.download(body.url)); }
      throw new HttpError(404, "not found");
    }

    // ---- document conversion with LibreOffice (src/convert.js; off unless TRELLIS_SYNC_LIBREOFFICE is set) ----
    if (seg[0] === "convert" && seg.length === 1) {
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

    // ---- publish to the web (src/publish.js): the device uploads a plain copy of one item ----
    if (seg[0] === "publish") {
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

    // ---- attachments ----
    if (seg[0] === "attachments") return attachments(req, res, ns, seg.slice(1), p);

    // ---- integrations: e-mail reminders / digest, server-side task sources ----
    if (seg[0] === "integrations" && seg[1] === "prs" && seg.length === 2) return prsync.route(req, res, { M, readJson, send, maxBody: config.maxJsonBody }); // work items: pull requests (src/prsync.js)
    if (seg[0] === "integrations" && seg[1] === "govuk-notify") return govNotify.route(req, res, { seg, M, ns, readJson, send }); // wave Q: src/int-gov-notify.js
    if (seg[0] === "integrations" && seg[1] === "imap") return imap.route(req, res, { seg, M, ns, readJson, send }); // round 10 (244): src/imap-watch.js
    if (seg[0] === "integrations") {
      // l-auth: configuration changes made through the API go to the audit log (the area and result, never the values)
      if (M !== "GET" && M !== "HEAD") res.on("finish", () => audit("config.change", { ns, area: "integrations" + (seg[1] ? "/" + String(seg[1]).slice(0, 40) : ""), method: M, result: res.statusCode < 400 ? "ok" : "fail", status: res.statusCode }));
      if (seg[1] === "omniproject") return omni.route(req, res, { seg, M, ns, readJson, send, base: publicBase(req) }); // src/int-omniproject.js
      return integrations.route(req, res, { seg, M, ns, readJson, send });
    }
    if (seg[0] === "push" || seg[0] === "hooks" || (seg[0] === "plugins" && seg[1] === "fetch")) return w10i.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); // wave 10 (src/w10-int.js)
    // Calendar feeds whose hosts block browser CORS (app js/calendar/ics-fetch.js): SSRF-safe fetch, src/fetch-ics.js.
    if (seg[0] === "fetch-ics" && seg.length === 1) {
      if (M !== "GET") throw new HttpError(405, "method not allowed");
      try { return send(res, 200, await icsFetcher.fetchIcs(q.url), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" }); }
      catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
    }

    throw new HttpError(404, "not found");
  }


  return { v1 };
}

module.exports = { createV1 };
