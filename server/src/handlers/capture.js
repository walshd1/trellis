"use strict";
/**
 * POST /v1/capture as a handler family (clean code audit SRV-01, moved unchanged out of v1 in src/v1.js): quick capture
 * from a capture-only token, an API token or a library token. The body is plain text, JSON or a multipart form with an
 * optional recording (m4a, mp4, aac, mp3, wav, ogg, webm), which is stored under the library's attachments/capture
 * within the storage budget and attached to the new task. Capture-only tokens and API tokens without write add the text
 * as typed (no quick-add). A replayed captureId returns the stored task only to a caller that may read it.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/route-handlers.test.js
 * (RH-09), capture*.test.js, refusal-order.test.js and the HTTP suite.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const HAF = require("../ha-feed"); // replication change feed (package n-ha)
const { readBody, send, parseMultipart, HttpError } = require("../http-util");
const { safeJsonParse } = require("../security");
const Inbound = require("../inbound");

/* Capture webhook audio (Mindwtr): accepted recording types, by extension. */
const AUDIO_TYPES = { ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".webm": "audio/webm" };
const AUDIO_BY_MIME = { "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "video/mp4": ".mp4", "audio/aac": ".aac", "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/ogg": ".ogg", "audio/webm": ".webm", "video/webm": ".webm" };
function captureAudioExt(filename, contentType) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (AUDIO_TYPES[ext]) return ext;
  return AUDIO_BY_MIME[String(contentType || "").toLowerCase().split(";")[0].trim()] || null;
}

/** deps: {config, store, quota, service} → {handlers}. */
function createCapture({ config, store, quota, service }) {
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

  /** POST /v1/capture (lim: the projects of a project-limited API token, or null). */
  async function capture(req, res, { ns, auth, lim }) {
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

  return { handlers: { "POST /v1/capture": capture } };
}

module.exports = { createCapture };
