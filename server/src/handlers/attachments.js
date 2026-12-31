"use strict";
/**
 * /v1/attachments: a library's files (clean code audit SRV-02 step 4, moved unchanged out of createApp in src/app.js).
 * GET, HEAD, PUT and DELETE of one file under the library's attachments folder, and POST or DELETE of orphans (files no
 * record or chat message names, older than ORPHAN_GRACE_MS). The checks keep their order: the path rule (400), the view
 * rule of restricted projects (404), the editor rule for replace and delete (403), then the size limit and the storage
 * budget (413). Writes run under the namespace lock and, on a cluster node, the move guard.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/rest.test.js, route-handlers.test.js,
 * space-restricted.test.js, space-share.test.js, security-limits.test.js and the HTTP suite.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const HAF = require("../ha-feed");
const { markWrote } = require("../store");
const { isEncrypted } = require("../service");
const { dropTrailingSlash, send, sendFile, openFile, HttpError } = require("../http-util");
const { requestContext, requestGuard, safeJsonParse } = require("../security");
const { lockKey } = require("../lock-keys"); // the lock names (SRV-18)

const ORPHAN_GRACE_MS = 5 * 60 * 1000;
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".json": "application/json", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm", ".aac": "audio/aac", ".ogg": "audio/ogg" };
/** The attachment store path rel (under /v1/attachments/) as an attachment entry of the app names it: path, blob
    (blobs/<sha256>), id (capture/<file>) or url (…/v1/attachments/<rel>). */
function entryIsFile(a, rel) {
  if (!a || typeof a !== "object") return false;
  const p = x => typeof x === "string" && x.split(/[?#]/)[0].replace(/^(?:[a-z][a-z0-9+.-]*:\/\/[^/]*)?\/?(?:v1\/)?(?:attachments\/)?/i, "") === rel;
  return p(a.path) || (typeof a.blob === "string" && "blobs/" + a.blob === rel) || a.id === rel || (typeof a.url === "string" && /\/v1\/attachments\//.test(a.url) && p(a.url.slice(a.url.indexOf("/v1/attachments/"))));
}
/** The attachment ids under which record r holds the file at rel (its attachments list, a page's synced history), or null. */
function attachmentHeld(r, rel) {
  const ids = [];
  if (Array.isArray(r.attachments)) for (const a of r.attachments) if (entryIsFile(a, rel)) ids.push(typeof a.id === "string" ? a.id : "");
  if (Array.isArray(r.hist)) for (const h of r.hist) if (h && typeof h === "object" && typeof h.blob === "string" && "blobs/" + h.blob === rel) ids.push("");
  return ids.length ? ids.filter(Boolean) : null;
}
/** Does record r show one of the attachments ids inline (app/src/lib/fileobj.js uses: attachment:<id>, att:<id>,
    data-att="<id>" in its text or properties, a whiteboard element's att)? */
function showsAttachment(r, ids) {
  if (Array.isArray(r.edgeless) && r.edgeless.some(el => el && typeof el === "object" && ids.has(el.att))) return true;
  const text = JSON.stringify(r); const re = /(?:attachment:|att:|data-att=\\?")([A-Za-z0-9_-]{1,80})/g; let m;
  while ((m = re.exec(text))) if (ids.has(m[1])) return true;
  return false;
}

/** deps: {config, store, service, quota, corsHeaders(req)} → {attachments(req, res, ns, segs, p)}. */
function createAttachments({ config, store, service, quota, corsHeaders, eventStream }) {
  const SEG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
  function attachmentPath(ns, segs) {
    if (!segs.length || segs.length > 8) throw new HttpError(400, "invalid attachment path");
    const clean = segs.map(s => { let d; try { d = decodeURIComponent(s); } catch { throw new HttpError(400, "invalid attachment path"); } return d; });
    if (clean.some(s => !SEG_RE.test(s) || s === "." || s === ".." || s.includes(".."))) throw new HttpError(400, "invalid attachment path");
    const root = path.resolve(store.attachmentsDir(ns));
    const full = path.resolve(root, ...clean);
    if (!full.startsWith(root + path.sep)) throw new HttpError(400, "invalid attachment path");
    return { root, full, rel: clean.join("/") };
  }
  /** The request's path names the file as the disk does: on a file system that folds case (macOS, Windows, a bind mount
      from either) "ATT/SECRET.TXT" opens att/secret.txt, a name no record holds, so the checks below (which compare the
      requested name with the names in records) passed it; a "Blobs/<hash>" upload wrote into blobs/ without its hash check.
      The nearest existing part of the path must resolve to itself (a symbolic link inside the folder fails the same way):
      404 otherwise, as for a missing file (security review of 2026-12-25). */
  async function exactName(root, full) {
    // the folder and the file are resolved together: an existing file costs one round, not two in a row
    const [real, whole] = await Promise.all([fsp.realpath(root).catch(() => null), fsp.realpath(full).catch(() => null)]);
    if (!real) return; // no attachments yet
    const parts = path.relative(root, full).split(path.sep);
    for (let i = parts.length; i > 0; i--) {
      const got = i === parts.length ? whole : await fsp.realpath(path.join(root, ...parts.slice(0, i))).catch(() => null);
      if (got === null) continue;
      if (got !== path.join(real, ...parts.slice(0, i))) throw new HttpError(404, "attachment not found");
      return;
    }
  }
  async function walk(dir, base = dir) {
    let out = [];
    let entries = [];
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return out; throw e; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(await walk(full, base));
      else if (e.isFile() && !e.name.endsWith(".tmp")) out.push({ full, rel: path.relative(base, full).split(path.sep).join("/") });
    }
    return out;
  }
  /** Restricted projects (src/space-share.js viewOf): a member with a view reads, replaces or deletes a file that a record
      hidden from it holds or names only through a record it may see that holds the file (the attachment entry: path, blob,
      id or url, or a page's synced history), or one that shows it inline by its attachment id (att:<id>, attachment:<id>,
      data-att, a whiteboard element); a chat file (chat/<name>) also through the space's chat messages that carry it. A
      visible record that only mentions the file's name or path is not enough (404 as for a missing file). A file no hidden
      record holds or names (one only visible records use, an upload not yet referenced) stays readable. */
  async function attachmentSeen(ns, rel) {
    const c = requestContext.getStore(); const v = c && c.view; if (!v) return;
    const { snapshot } = await store.read(ns); if (isEncrypted(snapshot)) return;
    const hid = v.hidden(snapshot); if (!hid.size) return;
    const names = [rel, path.basename(rel)];
    const recs = []; // ["coll/id", record, attachment ids of this file it holds | null]
    for (const coll of ["tasks", "projects", "pages"]) {
      const m = snapshot[coll]; if (!m || typeof m !== "object") continue;
      for (const id of Object.keys(m)) { const r = m[id]; if (r && typeof r === "object") recs.push([coll + "/" + id, r, attachmentHeld(r, rel)]); }
    }
    if (!recs.some(([k, r, held]) => hid.has(k) && (held || names.some(n => JSON.stringify(r).includes(n))))) return;
    if (recs.some(([k, , held]) => held && !hid.has(k))) return; // a record it may see holds the file
    const ids = new Set(); for (const [, , held] of recs) if (held) held.forEach(x => ids.add(x));
    if (ids.size && recs.some(([k, r]) => !hid.has(k) && showsAttachment(r, ids))) return; // shown inline by its attachment id
    if (rel.startsWith("chat/")) { // the chat's own uploads: a message that carries the file (not one that mentions its name)
      let chat = null; try { chat = safeJsonParse(await fsp.readFile(path.join(store.nsDir(ns), "chat.json"), "utf8")); } catch (e) { chat = null; }
      const ops = chat && Array.isArray(chat.ops) ? chat.ops : [];
      if (ops.some(o => o && Array.isArray(o.files) && o.files.some(f => f === rel || (f && typeof f === "object" && f.p === rel)))) return;
    }
    throw new HttpError(404, "attachment not found");
  }
  /** Project roles and page shares (src/space-share.js): replacing or deleting a file needs the editor role on every record
      that names it (as changing the record itself does, src/space-content.js scope rules); a file no record names needs
      the space's editor role or an editor grant. Nothing to check for a member without grants at editor and up. */
  async function attachmentWritable(ns, rel) {
    const c = requestContext.getStore(); const cc = c && c.content; if (!cc || !cc.scoped || cc.trusted) return;
    const { snapshot } = await store.read(ns); if (!snapshot || isEncrypted(snapshot)) return;
    const names = [rel, path.basename(rel)]; let named = false;
    for (const coll of ["tasks", "projects", "pages"]) {
      const m = snapshot[coll]; if (!m || typeof m !== "object") continue;
      for (const id of Object.keys(m)) {
        const r = m[id]; if (!r || typeof r !== "object") continue;
        const t = JSON.stringify(r); if (!names.some(n => t.includes(n))) continue;
        named = true;
        if (!cc.canEdit(coll, id, r)) throw new HttpError(403, "changing this attachment needs the editor role on the item it belongs to", { code: "scope_forbidden" });
      }
    }
    if (!named && !cc.canEditSome()) throw new HttpError(403, "adding attachments needs the editor role", { code: "scope_forbidden" });
  }
  async function attachments(req, res, ns, segs, p) {
    const M = req.method;
    if (segs.length === 1 && segs[0] === "orphans" && (M === "POST" || M === "DELETE")) {
      const { snapshot } = await service.getPlain(ns);
      let chat = ""; try { chat = await fsp.readFile(path.join(store.nsDir(ns), "chat.json"), "utf8"); } catch (e) { chat = ""; } // round 10: a shared space's chat attachments are referenced from its chat
      const ref = JSON.stringify(snapshot) + chat;
      const files = await walk(path.resolve(store.attachmentsDir(ns)));
      const orphans = [], deleted = []; let skippedRecent = 0;
      const t0 = Date.now();
      for (const f of files) {
        if (ref.includes(f.rel) || ref.includes(path.basename(f.rel)) || ref.includes(path.basename(f.rel, path.extname(f.rel)))) continue;
        const st = await fsp.stat(f.full);
        if (t0 - st.mtimeMs < ORPHAN_GRACE_MS) { skippedRecent++; continue; }
        orphans.push(f.rel);
        if (M === "DELETE") {
          // each unlink passes the move guard under the namespace lock (cluster mode), as the single DELETE below: a long
          // clean-up must not change a library a move has paused (its final copy taken) or that moved away meanwhile
          let gone = 0; // measured under the lock (see DELETE below)
          const unlink = async () => { try { gone = (await fsp.stat(f.full)).size; await fsp.unlink(f.full); } catch (e) { if (e.code !== "ENOENT") throw e; gone = 0; return; } HAF.noteDelete(f.full); };
          if (store.clusterGuard) await store._guarded(ns, "write", () => store.withLock(lockKey("ns", ns), unlink)); else await store.withLock(lockKey("ns", ns), unlink);
          markWrote(); deleted.push(f.rel); await quota.freed(ns, gone);
        }
      }
      return send(res, 200, M === "DELETE" ? { deleted, skippedRecent } : { orphans, skippedRecent, dryRun: true });
    }
    const { root, full, rel } = attachmentPath(ns, segs);
    try { await exactName(root, full); await attachmentSeen(ns, rel); if (M === "PUT" || M === "DELETE") await attachmentWritable(ns, rel); } catch (e) { if (M === "PUT") req.resume(); throw e; } // read, replace or delete: not a file only hidden records name; replace or delete: editor on its records
    if (M === "GET" || M === "HEAD") {
      // one open file gives the size, the ETag, the signed hash and the body: a DELETE or replace meanwhile changes none of them
      const f = await openFile(full);
      if (!f) throw new HttpError(404, "attachment not found");
      const { fh, st } = f;
      try {
        const headers = { "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream", "Content-Length": String(st.size), ETag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`, "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment", "Cache-Control": "private, no-store" };
        if (M === "GET" && res.trellisFileHash) res.trellisBodyHash = await res.trellisFileHash(full, st, fh); // the signed answer's body hash (5h)
        res.writeHead(200, Object.assign(corsHeaders(req), headers));
      } catch (e) { await fh.close().catch(() => {}); throw e; }
      if (M === "HEAD") { await fh.close().catch(() => {}); return res.end(); }
      return sendFile(res, fh, st.size);
    }
    if (M === "PUT") {
      const declared = Number(req.headers["content-length"]);
      if (Number.isFinite(declared) && declared > config.maxAttachment) { req.resume(); throw new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment }); }
      // storage budget (SRV-01): reserve the declared size (or the per-file limit when none is declared) before streaming
      let held; try { held = await quota.reserve(ns, Number.isFinite(declared) && declared >= 0 ? declared : config.maxAttachment); } catch (e) { req.resume(); throw e; }
      let oldSize = 0; // the size of the file this upload replaces: read under the namespace lock just before the rename below
      try {
        await fsp.mkdir(path.dirname(full), { recursive: true });
        const tmp = `${full}.${crypto.randomBytes(4).toString("hex")}.tmp`;
        await new Promise((resolve, reject) => {
          const out = fs.createWriteStream(tmp, { mode: 0o600 });
          let size = 0, failed = false;
          const fail = e => { if (failed) return; failed = true; req.unpipe(out); out.destroy(); req.resume(); fsp.unlink(tmp).catch(() => {}); reject(e); };
          req.on("data", c => { size += c.length; if (size > config.maxAttachment) fail(new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment })); else if (size > held.bytes) fail(new HttpError(413, "the upload is larger than its Content-Length")); });
          req.on("error", fail); out.on("error", fail);
          out.on("finish", () => { if (!failed) resolve(size); });
          req.pipe(out);
        });
        // the request's guard (a member removed meanwhile; WS4 G9: a space turned end-to-end encrypted meanwhile) and the rename
        // run under the namespace lock, so a conversion's wipe (which holds it) comes wholly before or after them
        // the replaced size is read here, under the lock, so concurrent replacements of one file each subtract only the file
        // they really replaced (a size read before the body streamed was subtracted once per upload: the budget drifted down)
        const put = async () => { await requestGuard(ns); if (store.writeGuard) store.writeGuard(ns); oldSize = 0; try { const o = await fsp.stat(full); if (o.isFile()) oldSize = o.size; } catch (e) { /* new file */ } await fsp.rename(tmp, full); HAF.noteWrite(full); markWrote(); }; // the lease, at commit time
        // a cluster node: the rename passes the move guard and is ordered with a freeze of this namespace (src/store.js _guarded)
        if (store.clusterGuard) { try { await store._guarded(ns, "write", () => store.withLock(lockKey("ns", ns), put)); } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; } }
        else { try { await store.withLock(lockKey("ns", ns), put); } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; } }
      } catch (e) {
        await held.release(); req.resume();
        await requestGuard(ns); // the folder went with a conversion's wipe mid-upload: answer that (409), not a path error
        throw pathClash(e);
      }
      const st = await fsp.stat(full);
      await held.commit(st.size, oldSize);
      return send(res, 201, { ok: true, path: rel, size: st.size });
    }
    if (M === "DELETE") {
      let gone = 0;
      const unlink = async () => {
        try { gone = (await fsp.stat(full)).size; } catch (e) { /* missing: 404 below */ }
        try { await fsp.unlink(full); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") throw new HttpError(404, "attachment not found"); throw pathClash(e); }
        HAF.noteDelete(full);
      };
      // a cluster node: the unlink passes the move guard under the namespace lock, so a freeze waits for it (src/store.js
      // _guarded; a guard passed before the pause with the unlink after the final copy would lose the delete)
      // under the namespace lock as an upload's rename is, so the size freed is the size of the file this unlink removed
      if (store.clusterGuard) await store._guarded(ns, "write", () => store.withLock(lockKey("ns", ns), unlink)); else await store.withLock(lockKey("ns", ns), unlink);
      await quota.freed(ns, gone);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(405, "method not allowed");
  }

  /** An attachment path that runs through a file or names a folder (fuzzing: "a1.txt/x" after "a1.txt" was a 500,
   *  ENOTDIR) → 409; any other error as it is. @param {any} e */
  function pathClash(e) { return e && ["ENOTDIR", "EISDIR", "EEXIST", "EPERM"].includes(e.code) ? new HttpError(409, "that attachment path clashes with another attachment") : e; }

  /** The /v1 handler registry's entries (src/route-handlers.js; SRV-01). A PUT to attachments/blobs/<anything> goes to
   *  the blob store (src/blob-store.js, through src/event-stream.js) first, as it always has: a name that is not a SHA-256 falls under the general
   *  attachment entry and is refused there. */
  function serve(req, res, { url, seg, M, ns, q, auth }) {
    if (eventStream.handles(seg, M)) return eventStream.handlers["PUT /v1/attachments/blobs/:hash"](req, res, { seg, M, ns, q, auth });
    return attachments(req, res, ns, seg.slice(1), dropTrailingSlash(url.pathname) || "/");
  }
  const handlers = { "POST DELETE /v1/attachments/orphans": serve, "GET PUT DELETE /v1/attachments/**": serve };

  return { attachments, handlers };
}

module.exports = { createAttachments, ORPHAN_GRACE_MS, MIME, entryIsFile, attachmentHeld, showsAttachment };
