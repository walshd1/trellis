"use strict";
const http = require("node:http");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { sha256 } = require("./store");
const HAF = require("./ha-feed"); // replication change feed (package n-ha)
const { isEncrypted } = require("./service");
const { securityTxt } = require("./security-txt"); // /.well-known/security.txt
const { grantOf: mcpGrantOf } = require("./mcp");
const { buildIcs } = require("./ics");
const { handleAreasSections } = require("./areas-sections");
const { readInbound, emailToTask } = require("./email-in");
const { redactPath } = require("./log");
const { readBody, readJson, send, sendError, parseMultipart, parseQuery, truthy, HttpError } = require("./http-util");
/** A path segment, percent-decoded; malformed encoding is a 400, not a URIError (500). */
// wave 11 security pass (docs/SECURITY-MODEL.md): headers, limiter, prototype-safe JSON, audit trail
const { applyBaseHeaders, requestContext, safeJsonParse, ipKey, safeEqual } = require("./security");
const Inbound = require("./inbound"); // the inbound gate: every request is checked against src/inbound-routes.js before any handler runs
const { createAuth } = require("./auth"); // sign-in, scopes and the audit actor (SRV-02 step 2)
const { createPipeline } = require("./request-pipeline"); // route: named stages in a fixed order (SRV-02 step 3)
const { buildContext } = require("./compose"); // every part of the server, built in a fixed order (SRV-02 step 1)
const { createAttachments } = require("./handlers/attachments"); // /v1/attachments (SRV-02 step 4)
const { createRecords, PASS: RECORDS_PASS } = require("./handlers/records"); // tasks, projects, pages, … (SRV-02 step 4)
const { createSecrets, PASS: SECRETS_PASS } = require("./handlers/secrets"); // API tokens, phrase sign-in, secret URLs (SRV-02 step 4)

const VERSION = require("../package.json").version;
/* Capture webhook audio (Mindwtr): accepted recording types, by extension. */
const AUDIO_TYPES = { ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".webm": "audio/webm" };
const AUDIO_BY_MIME = { "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "video/mp4": ".mp4", "audio/aac": ".aac", "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/ogg": ".ogg", "audio/webm": ".webm", "video/webm": ".webm" };
function captureAudioExt(filename, contentType) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (AUDIO_TYPES[ext]) return ext;
  return AUDIO_BY_MIME[String(contentType || "").toLowerCase().split(";")[0].trim()] || null;
}
const CLAUDE_ORIGINS = [/^https:\/\/claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.com$/];

/* createLimiter: src/security.js (fixed window per key). */
/** Routes the per-IP API limit applies to; everything else is the web app's static files (exempt: several devices installing
    the PWA behind one NAT must not hit 429), counted only when no file answered. */
const API_PATH = /^\/(v1|api|dav|mcp|broker|calendar|push|hooks|admin|\.well-known)(\/|$)/;
/** Routes outside API_PATH that act for a library (published pages and forms, Slack and OmniProject capture, workspace
    OAuth pages): a standby or fenced server answers them 503 like the API; so is any request that is not a GET/HEAD/OPTIONS. */
const CLIENT_PATH = /^\/(p|slack|omni|oauth)(\/|$)/;
const SAFE_METHOD = new Set(["GET", "HEAD", "OPTIONS"]);
/** Capability flags GET /v1/health lists for an authenticated caller (round 10, N7). */
const CAPABILITIES = { taskVersions: true, reopen: true, restore: true, people: true, sectionCreate: true, sectionRename: true, areaFindOrCreate: true, imapCapture: true, comments: true, recovery: true, devices: true }; // devices: /v1/devices (per-device credentials, j-devices) // recovery: PUT /v1/recovery (phrase sign-in, wave G)


function createApp(config, opts = {}) {
  // the log scrubs library tokens and, with billing on, the Stripe keys (never logged on purpose; this is the safety net)
  let draining = false; // src/drain.js: SIGTERM received; /ready answers 503 and every answer closes its connection
  const open = new Set(); // responses not finished yet (setDraining marks those whose headers are not out yet)
  // every part of the server, built in a fixed order (src/compose.js); late: what they reach that is built below
  const late = { isDraining: () => draining, cluster: () => cluster, authenticateProven: req => authenticateProven(req), noteCredential: a => noteCredential(a) };
  const { logger, clock, store, bus, busReady, ha, httpObs, trustRid, serverKey, tsec, audit, service, quota, publish, refRecord, w10d, models, icsFetcher, govNotify, integrations, mcp, imap, linkPreview, unsplash, converter, caldav, webapp, broker, webdav, nextcloud, prsync, w10i, omni, oauthGoogle, ws, nsSet, spaces, live, signal, authFails, admin, devices, requests, perToken, convertRate, previewRate, tokenKey, tooMany, clientIp, publicBase, oidc, publicApi, connect, gate, edge, abuseGate, accounts, billing } = buildContext(config, opts, late);
  const originAllowed = o => !!o && (config.corsOrigins.includes("*") || config.corsOrigins.includes(o));

  function corsHeaders(req) {
    const o = req.headers.origin;
    if (!originAllowed(o)) return {};
    return {
      "Access-Control-Allow-Origin": o, Vary: "Origin",
      "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match, If-None-Match, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID, X-Trellis-Device, X-Trellis-Min-Epoch, X-Trellis-Proof, X-Trellis-Challenge, X-Trellis-Sig-Version, X-Trellis-Session",
      "Access-Control-Expose-Headers": "ETag, Mcp-Session-Id, Retry-After, X-Trellis-Epoch, X-Trellis-Sig",
      "Access-Control-Max-Age": "600",
    };
  }

  // sign-in: credentials, the device proof rule, API token scopes, the audit actor, path secrets (src/auth.js)
  const { basicToken, basicSecret, bearerOf, noteCredential, authenticateProven, authenticate, API_SCOPES, checkScope, actorOf, secretNs, pathSecretNs } = createAuth({ store, nsSet, devices, tsec, clock, publicApi, spaces, authFails });
  /** An MCP request after its secret was accepted (either form): the Origin, the method, the body, then src/mcp.js with
   *  the secret's grant (its scopes and project limit). The order of these checks is the one the path form always had. */
  const { attachments } = createAttachments({ config, store, service, quota, corsHeaders });
  const records = createRecords({ config, service });
  const secrets = createSecrets({ config, store, devices, w10d, nsSet, clock, publicBase, API_SCOPES });
  async function mcpRoute(req, res, ns, grant) {
    const origin = req.headers.origin;
    if (origin && !originAllowed(origin) && !CLAUDE_ORIGINS.some(re => re.test(origin))) throw new HttpError(403, "origin not allowed");
    if (req.method === "GET") return send(res, 405, { error: "this MCP server does not offer an SSE stream; use POST" }, { Allow: "POST, DELETE" });
    if (req.method === "DELETE") return send(res, 204, null);
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    let body;
    const buf = await readBody(req, config.maxMcpBody || config.maxJsonBody);
    try { body = safeJsonParse(buf.toString("utf8")); } catch { return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    const r = await mcp.handle(ns, body, req.headers, grant);
    return send(res, r.status, r.body === undefined ? null : r.body, r.headers || {});
  }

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
    const now = () => clock();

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


  /* ---------------- request entry ---------------- */
  /* The request pipeline (src/request-pipeline.js; clean code audit SRV-02 step 3): route runs these stages in this order
     until one answers (returns true) or throws. The order is the order of the checks: signing and the plain-http refusal,
     the same-origin surfaces, the public API, CORS and base headers, health and readiness, the standby gate, the per-IP
     limit, public endpoints with their own credentials, /v1 (throttle, sign-in, proof, epoch, per-token limit; then v1:
     capture-only, role gate, scope, inbound gate), CalDAV, calendar feeds, MCP, the broker, the web app, 404. The code of
     each stage moved unchanged from the old route; test/refusal-order.test.js and test/request-pipeline.test.js check it. */
  const done = async x => { await x; return true; };
  const stage = (name, run) => ({ name, run });
  const pipeline = createPipeline([
    stage("signing", async rc => {
      const { req, res, p } = rc;
      // docs/SECURITY-MODEL.md 5h (src/transport-sec.js): answers to the API are signed with the server's identity key; an
      // authenticated request over plain http from a public address is refused (426) unless TRELLIS_SYNC_ALLOW_HTTP=1
      if (tsec.wantsSig(p)) { tsec.signAnswers(req, res); res.trellisFileHash = tsec.fileHash; }
      if ((req.headers.authorization || req.headers["x-pair-secret"] || p.startsWith("/v1/devices/pair-request") || (req.headers.cookie && /^\/(?:admin|account\/api)(?:\/|$)/.test(p))) && tsec.plainPublic(req, clientIp(req))) {
        applyBaseHeaders(req, res, config);
        return done(send(res, 426, { error: "this server accepts sign-ins only over https: use its https:// address (plain http works only from local and private networks)", code: "https_required" }, { Upgrade: "TLS/1.3, HTTP/1.1", "Cache-Control": "no-store" }));
      }
    }),
    stage("admin", async rc => {
      const { req, res, url, p, ip } = rc;
      // server administration (src/admin.js): same-origin only, never CORS headers; counted in the per-IP API limit
      if (p === "/admin" || p.startsWith("/admin/")) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (edge.enabled && await edge.adminRoute(req, res, url, { readJson, send })) return true; // package p-edge: /admin/api/status, /admin/api/abuse
        if (billing && await billing.adminRoute(req, res, url, { readJson, send })) return true; // package p-billing: /admin/api/billing
        if (await admin.route(req, res, url, { readJson, send })) return true;
      }
    }),
    stage("accountApi", async rc => {
      const { req, res, url, p, ip } = rc;
      // hosted accounts (src/accounts.js): same-origin only like /admin, never CORS headers; counted in the per-IP API limit
      if (accounts && (p === "/account/api" || p.startsWith("/account/api/"))) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (ha.gate(req, res, p, send, true)) return true;
        if (await accounts.route(req, res, url, { readJson, send })) return true;
      }
    }),
    stage("stripeWebhook", async rc => {
      const { req, res, p, ip } = rc;
      // package p-billing (src/billing.js): Stripe's webhook (no session: the Stripe-Signature HMAC authenticates it)
      if (billing && (p === "/billing/stripe/webhook" || p === "/billing/stripe/webhook/")) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (ha.gate(req, res, p, send, true)) return true;
        if (accounts) await accounts.ready;
        return done(billing.webhook(req, res, send));
      }
    }),
    stage("accountsReady", async rc => {
      if (accounts) await accounts.ready; // account libraries join nsSet once the secret index is loaded
    }),
    stage("publicApi", async rc => {
      const { req, res, url, p, ip } = rc;
      // wave Q: the public API (src/int-api.js) keeps its own CORS allowlist and answers problem+json
      if (p === "/api" || p.startsWith("/api/")) { applyBaseHeaders(req, res, config); if (requests.exceeded(ip)) return done(tooMany(res)); if (ha.gate(req, res, p, send, true)) return true; return done(publicApi.route(req, res, url, { authFailed: () => authFails.hit(ip), throttled: () => authFails.over(ip) })); }
    }),
    stage("headers", async rc => {
      const { req, res, p } = rc;
      const cors = corsHeaders(req);
      for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
      applyBaseHeaders(req, res, config); // nosniff, no-referrer, no framing, API CSP, HSTS over TLS (src/security.js)
      rc.api = API_PATH.test(p);
    }),
    stage("options", async rc => {
      const { req, res, p } = rc;
      if (req.method === "OPTIONS" && (p === "/dav" || p.startsWith("/dav/"))) return done(send(res, 200, "", { DAV: "1, 2, 3, calendar-access, extended-mkcol", Allow: "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT, MKCALENDAR, MKCOL" }));
      if (req.method === "OPTIONS") return done(send(res, 204, null));
    }),
    stage("ready", async rc => {
      const { res, p } = rc;
      if (p === "/ready" && draining) return done(send(res, 503, { ready: false, role: ha.role(), reason: "draining" }, { "Cache-Control": "no-store", "Retry-After": "5" }));
      if (p === "/ready") return done(ha.readyRoute(res, send)); // readiness (package n-ha): 200 only on a ready primary
    }),
    stage("health", async rc => {
      const { req, res, p, ip } = rc;
      if (p === "/health" || p === "/v1/health") {
        // role, epoch and readiness for devices, load balancers and the peer's fencing check (package n-ha)
        const out = Object.assign({ ok: true, service: "trellis-sync", version: VERSION, time: clock().toISOString() }, await ha.healthFields());
        if (accounts) out.saas = accounts.health(); // hosted mode: the app offers sign-up and sign-in (js/sync/account.js)
        // an authenticated caller also learns what this server supports (round 10, N7); a bad token just gets the public answer
        if (p === "/v1/health" && req.headers.authorization && !authFails.over(ip)) {
          const rt = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
          if (rt && config.replicaToken && safeEqual(rt[1], config.replicaToken)) out.ha = ha.view(); // monitoring with the replica token: lag
          else if (ha.role() === "primary") {
            const a = await authenticate(req).catch(() => null);
            if (a && a.ns) out.capabilities = CAPABILITIES;
            else authFails.hit(ip); // a wrong token counts like on every other route (it would otherwise be a free guessing oracle)
          } else if (!(rt && nsSet.has(sha256(rt[1])))) authFails.hit(ip); // a standby checks the replica and configured tokens only
        }
        if (p === "/v1/health" && !out.ha && admin && await admin.fullSession(req)) out.ha = ha.view(); // a signed-in administrator: lag
        return done(send(res, 200, out));
      }
    }),
    stage("replica", async rc => {
      const { req, res, url } = rc;
      if (await ha.replicaRoute(req, res, url, send)) return true; // /v1/replica/* (the primary's replica API; own limits and token)
    }),
    stage("haGate", async rc => {
      const { req, res, p, api } = rc;
      if (ha.gate(req, res, p, send, api || CLIENT_PATH.test(p) || !SAFE_METHOD.has(req.method))) return true; // a standby or fenced server: 503 for client routes (API, published pages, capture hooks, OAuth pages) and for every write
    }),
    stage("signalOnly", async rc => {
      const { res, p, ip, api } = rc;
      // TRELLIS_SYNC_SIGNAL_ONLY: nothing but the signalling relay (and the web app's files, if any)
      if (config.signalOnly && p.replace(/\/+$/, "") !== "/v1/signal" && (api || p.startsWith("/p/"))) { if (requests.exceeded(ip)) return done(tooMany(res)); throw new HttpError(404, "not found"); }
    }),
    stage("perIpLimit", async rc => {
      const { req, res, p, ip, api } = rc;
      // a shared-space member's live messages (POST /v1/live) have their own per-member rate (src/live.js), counted after the
      // token is known: cursors at typing speed would otherwise use up the per-IP and per-token budgets of ordinary requests
      const liveMsg = rc.liveMsg = !!live && p === "/v1/live" && req.method === "POST"; // R9-01: GET (opening a stream) keeps the ordinary limits
      if (api && !liveMsg && requests.exceeded(ip)) return done(tooMany(res));
    }),
    stage("edge", async rc => {
      const { req, res, url, ip, api } = rc;
      // package p-edge (src/edge.js): the status page, proof-of-work challenges, abuse reports on published pages
      if (edge.enabled && await edge.publicRoute(req, res, url, { ip, send, tooMany: () => (!api && requests.exceeded(ip) ? (tooMany(res), true) : false) })) return true;
    }),
    stage("pushHooks", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      if ((p.startsWith("/push/action/") || p.startsWith("/hooks/in/") || p.startsWith("/slack/in/")) && await w10i.publicRoute(req, res, p, { throttled, authFailed })) return true; // wave 10: push actions, incoming webhooks, Slack capture
    }),
    stage("omni", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      if (p.startsWith("/omni/in/") && await omni.publicRoute(req, res, p, { send, readBody, secretNs, throttled, authFailed })) return true; // OmniProject webhook (src/int-omniproject.js)
    }),
    stage("workspace", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if ((p.startsWith("/oauth/ws/") || p.startsWith("/hooks/ws/")) && await ws.publicRoute(req, res, p, url, { throttled, authFailed })) return true; // wave Q: OAuth pages, Graph / Google push (src/int-ws.js)
    }),
    stage("published", async rc => {
      const { req, res, p, ip, throttled, authFailed } = rc;
      if (p.startsWith("/p/") && await publish.publicRoute(req, res, p, { ip, throttled, authFailed })) return true; // docs wave: published pages and forms
    }),
    stage("connect", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if (p.startsWith("/v1/connect/")) return done(connect.route(req, res, url, { throttled, authFailed })); // the connect endpoint: a connection token, not a library token
    }),
    stage("emailIn", async rc => {
      const { req, res, p, ip } = rc;
      // Inbound email webhook: the path secret is the credential (no bearer token; mail services can't send one).
      let em;
      if ((em = /^\/v1\/email-in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        const ns = await pathSecretNs(em[1], "email", ip);
        if (req.method !== "POST") return done(send(res, 405, { error: "POST only" }, { Allow: "POST" }));
        const ctype = String(req.headers["content-type"] || "");
        const buf = await readBody(req, /^multipart\//i.test(ctype) ? config.maxAttachment : Math.max(config.maxJsonBody, 10 * 1024 * 1024));
        const r = await service.emailIn(ns, emailToTask(readInbound(ctype, buf, { maxParts: config.multipartMaxParts })));
        return done(send(res, r.replayed ? 200 : 201, { ok: true, id: r.task.id, replayed: !!r.replayed }));
      }
    }),
    stage("join", async rc => {
      const { req, res, p, ip, throttled, authFailed } = rc;
      // shared spaces: joining with an invite secret (public, rate-limited; off: an ordinary unauthenticated /v1 request)
      if (spaces && (p === "/v1/join" || p === "/v1/join/")) {
        // an optional Authorization with the joiner's own library token on this server ties the new member token to that
        // library (tag lib / viaDevice): a hosted organisation removes it with the person. Not needed, never a failed attempt.
        if (req.headers.authorization && !throttled()) {
          const a = await authenticateProven(req).catch(() => null); const c = requestContext.getStore();
          if (a && a.kind === "full" && a.ns && c) noteCredential(a);
        }
        // hosted accounts: a live account session (the cookie on this origin, or a listed app origin's bearer) ties it to the
        // account's library the same way, for someone joining with only the invite link (src/accounts.js sessionOfRequest)
        { const c = requestContext.getStore(); if (accounts && c && !c.lib && !throttled()) { const s = await accounts.sessionOfRequest(req); if (s) c.lib = s.ns; } }
        return done(spaces.join(req, res, { ip, throttled, authFailed, readJson, send }));
      }
    }),
    stage("pairRequest", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      // a new device's pairing request (src/devices.js): it holds no credential yet; the pairing secret and the approval guard it
      if (p.startsWith("/v1/devices/pair-request") && await devices.publicRoute(req, res, p, { ip: clientIp(req), throttled, authFailed, readJson, send })) return true;
    }),
    stage("v1", async rc => {
      const { req, res, url, p, ip, liveMsg, throttled, authFailed } = rc;
      if (p === "/v1" || p.startsWith("/v1/")) {
        if (throttled() && p.startsWith("/v1/devices/pair")) return done(devices.throttledAnswer(res, send)); // one pairing 429 for everyone
        if (throttled()) return done(send(res, 429, { error: "too many failed authentication attempts; try again later" }, { "Retry-After": String(Math.ceil(config.rateWindowMs / 1000)) }));
        const auth = await authenticate(req);
        if (!auth) { authFailed(); return done(send(res, 401, { error: "missing or invalid bearer token" }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"' })); }
        // a removed device (src/devices.js): 401 naming its own id, and whether it should erase its local data (the library's
        // setting when it was removed); the app erases only on exactly this answer for its own id
        if (auth.removed) return done(send(res, 401, { error: "this device was removed from the library", code: "device_removed", device: auth.removed.device, wipe: auth.removed.wipe, reason: auth.removed.reason }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"', "Cache-Control": "no-store" }));
        // the device proof (src/transport-sec.js; TRELLIS_SYNC_REQUIRE_PROOF): a credential bound to a device key works only with
        // that key's proof; under "all" a library credential without a key may only register a device or enrol its key
        { const sg = p.replace(/\/+$/, "").split("/"); const boot = (sg[2] === "devices" && sg.length === 3 && req.method === "POST") || (sg[2] === "devices" && sg[4] === "proof-key" && sg.length === 5);
          try { tsec.checkProof(req, auth, bearerOf(req), { bootstrap: boot }); } catch (e) { authFailed(); throw e; } }
        { const c = requestContext.getStore(); if (c) c.actor = actorOf(auth); } // who the audit log names (src/audit-log.js)
        noteCredential(auth);
        if (liveMsg && auth.kind !== "member" && requests.exceeded(ip)) return done(tooMany(res));
        { const st = ha.minEpoch(req); if (st) return done(send(res, 409, st, { "Cache-Control": "no-store" })); } // a device saw a newer server (n-ha)
        if (!(liveMsg && auth.kind === "member") && perToken.exceeded(tokenKey(auth))) return done(tooMany(res, "too many requests for this token; try again later"));
        if (cluster && auth.ns) await cluster.gate(auth.ns); // a move's write pause, or a library this node no longer serves
        return done(v1(req, res, url, auth));
      }
    }),
    stage("wellKnown", async rc => {
      const { req, res, p } = rc;
      // CalDAV (VTODO collections per project) for Apple Reminders, Thunderbird, DAVx5 / Tasks.org …
      if (p === "/.well-known/caldav" || p === "/.well-known/caldav/") return done(send(res, 301, "", { Location: "/dav/" }));
      // where to report a vulnerability (RFC 9116, src/security-txt.js); TRELLIS_SYNC_SECURITY_CONTACT=off turns it off
      if (p === "/.well-known/security.txt" && (req.method === "GET" || req.method === "HEAD")) {
        if (config.securityContact === "off") throw new HttpError(404, "not found");
        return done(send(res, 200, securityTxt({ contact: config.securityContact || null, publicUrl: config.publicUrl, now: clock() }), { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" }));
      }
      // the server's public identity key (src/server-key.js): clients pin it on first use and compare its fingerprint
      if (p === "/.well-known/trellis-server-key" || p === "/.well-known/trellis-server-key/") { const d = serverKey.document(); return done(d ? send(res, 200, d, { "Cache-Control": "no-store" }) : send(res, 503, { error: "this server has no identity key yet", code: "no_server_key" }, { "Retry-After": "5" })); } // a promoted standby waiting for the primary's key: try again
    }),
    stage("dav", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if (p === "/dav" || p.startsWith("/dav/")) {
        if (throttled()) return done(send(res, 429, { error: "too many failed authentication attempts; try again later" }));
        const bm = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
        let ns = basicToken(req) || await basicSecret(req);
        // HTTP Basic carries no device proof: under TRELLIS_SYNC_REQUIRE_PROOF=all every full-library credential needs one, so
        // the policy refuses Basic as it refuses the same credential as a bearer token (src/transport-sec.js checkProof)
        if (ns && tsec.policy === "all") {
          authFailed();
          return done(send(res, 401, { error: "this server requires every library credential to be bound to a device key (TRELLIS_SYNC_REQUIRE_PROOF=all), so CalDAV with a password is turned off", code: "proof_required" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' }));
        }
        if (!ns && bm) { const a = await authenticateProven(req); if (a && a.kind === "full") ns = a.ns; }
        if (!ns) {
          if (req.method === "OPTIONS") return done(send(res, 200, "", { DAV: "1, 2, 3, calendar-access" }));
          authFailed(); return done(send(res, 401, { error: "sign in with your sync token as the password" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' }));
        }
        if (perToken.exceeded("ns:" + ns)) return done(tooMany(res, "too many requests for this token; try again later"));
        if (cluster) await cluster.gate(ns);
        return done(caldav.handle(req, res, ns, url));
      }
    }),
    stage("calendar", async rc => {
      const { req, res, p, ip } = rc;
      let m;
      if ((m = /^\/calendar\/([A-Za-z0-9_-]{16,200})\.ics$/.exec(p)) && (req.method === "GET" || req.method === "HEAD")) {
        const ns = await pathSecretNs(m[1], "calendar", ip);
        const { snapshot } = await service.getPlain(ns);
        return done(send(res, 200, buildIcs(snapshot, { now: clock().getTime() }), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" }));
      }
    }),
    stage("mcp", async rc => {
      const { req, res, p, ip, authFailed } = rc;
      let m;
      // MCP (src/mcp.js): a named secret in the Authorization header on the fixed /mcp, or the older secret in the path.
      // Both run the same checks in the same order: the failed-sign-in throttle and the secret, the Origin, the method, the
      // body; the tools then refuse an encrypted library (src/service.js getPlain).
      if (p === "/mcp" || p === "/mcp/") {
        if (authFails.over(ip)) throw new HttpError(429, "too many requests");
        const presented = bearerOf(req);
        const e = presented ? await store.lookupSecret(presented) : null;
        const known = !!e && (e.kind === "mcpkey" || e.kind === "mcp") && nsSet.has(e.ns);
        const expired = known && e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime();
        if (!known || expired) {
          authFailed(); req.resume();
          return done(send(res, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: expired ? "this MCP secret has expired" : "send an MCP secret: Authorization: Bearer <secret>" } }, { "WWW-Authenticate": `Bearer realm="trellis-mcp"${expired ? ', error="invalid_token"' : ""}` }));
        }
        if (perToken.exceeded("mcp:" + (e.id || e.ns))) { req.resume(); return done(tooMany(res, "too many requests for this MCP secret; try again later")); } // per secret
        return done(mcpRoute(req, res, e.ns, mcpGrantOf(e, "bearer")));
      }
      if ((m = /^\/mcp\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        if (authFails.over(ip)) throw new HttpError(429, "too many requests");
        const e = await store.lookupSecret(m[1]);
        // the path form: the connector URL's secret (every scope, as before), or a named secret made with pathForm: true
        const ok = !!e && nsSet.has(e.ns) && (e.kind === "mcp" || (e.kind === "mcpkey" && e.pathForm === true && !(e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime())));
        if (!ok) { authFails.hit(ip); throw new HttpError(404, "not found"); }
        return done(mcpRoute(req, res, e.ns, mcpGrantOf(e, "path")));
      }
    }),
    stage("broker", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      let m;
      if ((m = /^\/broker\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        if (throttled()) return done(send(res, 429, { success: false, message: "too many requests" }));
        const ns = await secretNs(m[1], "broker");
        if (!ns) { authFailed(); return done(send(res, 404, { success: false, message: "not found" })); }
        if (req.method !== "POST") return done(send(res, 405, { success: false, message: "POST only" }, { Allow: "POST" }));
        const buf = await readBody(req, Math.max(config.maxMcpBody || 0, config.maxJsonBody));
        const r = await broker.handle(ns, buf.toString("utf8"), req.headers);
        return done(send(res, r.status, r.wire, r.headers));
      }
    }),
    stage("webapp", async rc => {
      const { req, res, p } = rc;
      if (webapp && await webapp.serve(req, res, p)) return true;
    }),
    stage("notFound", async rc => {
      const { res, ip, api } = rc;
      if (!api && requests.exceeded(ip)) return done(tooMany(res)); // unknown paths still count toward the per-IP limit
      throw new HttpError(404, "not found");
    }),
  ]);
  async function route(req, res) {
    // the base prepended, not passed as the base: a path starting "//" (or "/\\") would be read as a protocol-relative URL,
    // "Invalid URL", a 500 on every such request (fuzzing)
    const url = new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url));
    const p = url.pathname;
    const ip = ipKey(clientIp(req)); // the rate-limit key (IPv6: its /64); the audit trail keeps the address itself
    res.setHeader("X-Trellis-Epoch", String(ha.epoch())); // devices remember the highest epoch they saw (package n-ha)
    const rc = { req, res, url, p, ip, api: false, liveMsg: false, authFailed: () => { authFails.hit(ip); }, throttled: () => authFails.over(ip) };
    await pipeline.run(rc);
  }

  // a node in a cluster (package o-scale, src/cluster/node.js): the node token on proxied requests, the internal
  // /_cluster/ API, the move guard, the index feed the proxies follow; null outside a cluster
  const cluster = config.cluster ? require("./cluster/node").createClusterNode({ config, store, logger, clock, nsSet, devices, w10d, live, ha, audit, spaces, admin, bus, hooks: opts.clusterHooks || {} }) : null;
  // hosted accounts and abuse controls across the cluster (src/cluster/peer.js): sessions, organisations, challenges, limits
  if (cluster) { if (accounts) accounts.attachPeer(cluster.peer); if (edge.abuse.enabled) edge.abuse.attachPeer(cluster.peer); }
  const server = http.createServer((req, res) => {
    const t0 = Date.now();
    res.req = req;
    req.trustRid = !!trustRid(req);
    req.trustUpstream = !!config.upstreamIds;
    const rid = httpObs.observe(req, res); const urid = req.upstreamRid || undefined;
    if (draining) res.setHeader("Connection", "close");
    open.add(res); res.on("close", () => open.delete(res));
    // the inbound gate's first stage (src/inbound.js head): request line, headers, the route, its query and body declaration;
    // nothing below (the cluster's internal API included) runs for a request it refuses
    try { gate.head(req, new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url))); }
    catch (err) { if (!err.status) { err = new HttpError(400, "invalid request URL", { code: "input_invalid", reason: "pattern" }); } res.on("finish", () => { if (config.logRequests) logger.info("request", { method: req.method, path: redactPath(req.url), status: res.statusCode, rid, upstream_rid: urid }); }); for (const [k, v] of Object.entries(corsHeaders(req))) res.setHeader(k, v); applyBaseHeaders(req, res, config);
      if (err.headers && err.headers.Allow) res.setHeader("Allow", err.headers.Allow);
      if (/^\/api(?:\/|$)/.test(String(req.url))) return publicApi.fail(res, req, err); // the public API answers in problem+json
      return sendError(res, err); }
    if (cluster && cluster.preRoute(req, res)) return; // a bad node token (answered), or the internal API (src/cluster/node.js)
    res.on("finish", () => {
      const ms = Date.now() - t0;
      if (config.logRequests || res.statusCode >= 500 || ms > 2000) logger[res.statusCode >= 500 ? "error" : "info"]("request", { method: req.method, path: redactPath(req.url), status: res.statusCode, ms, rid, upstream_rid: urid });
    });
    requestContext.run({ ip: clientIp(req), ua: req.headers["user-agent"] || "", rid, urid }, () => route(req, res)).catch(err => {
      if (!err.status || err.status >= 500) logger.error("handler error", { path: redactPath(req.url), err: String(err && err.stack || err).slice(0, 2000) });
      if (res.headersSent) { res.destroy(); return; }
      sendError(res, err);
    });
  });
  server.requestTimeout = 120000;
  // Shutdown work: one list, run by server.close before the server stops listening, last registered first (the order
  // the nested close wrappers ran in before). Open streams would keep server.close() waiting forever, so they end here.
  const closers = [];
  const onClose = fn => { closers.push(fn); };
  onClose(() => w10d.closeAll()); // open event streams
  if (live) onClose(() => live.closeAll()); // and live streams
  if (signal) onClose(() => signal.close()); // and waiting signalling reads
  onClose(() => imap.stop()); // IMAP watchers end with the server
  if (cluster) onClose(() => cluster.stop());
  if (edge.enabled) onClose(() => edge.stop()); // package p-edge: samples and bans saved
  if (accounts) onClose(() => accounts.stop());
  if (billing) onClose(() => billing.stop());
  if (!opts.bus) onClose(() => { bus.stop().catch(() => {}); }); // the bus drains (its outbox keeps the rest)
  const closeServer = server.close.bind(server);
  server.close = function (cb) { for (const fn of closers.slice().reverse()) fn(); return closeServer(cb); };
  return { stages: pipeline.names, server, serverKey, tsec, store, service, broker, bus, busReady, mcp, caldav, integrations, omni, ws, nextcloud, webapp, w10i, w10d, quota, converter, spaces, live, publish, signal, imap, devices, admin, oidc, ha, cluster, audit, edge, accounts, billing,
    // package o-ops: the limiters the metrics count (src/node-metrics.js), the request observer, draining (src/drain.js)
    limiters: { authFails, requests, perToken }, httpObs, setDraining: v => { draining = !!v; if (draining) for (const r of open) if (!r.headersSent) r.setHeader("Connection", "close"); }, draining: () => draining };
}

module.exports = { createApp, VERSION };
