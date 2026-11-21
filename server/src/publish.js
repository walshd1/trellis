"use strict";
/**
 * Publish to the web (docs and sharing wave; FULL-AFFINE 129/130, FULL-PLANE 47/73/80, FULL-ANYTYPE 118). Node built-ins only.
 *
 * The device uploads a separate, plain rendering of ONE item it chose to publish (a page's Markdown with its own images
 * inlined, a view's columns and rows, or a form's fields). The server stores that copy on its own and never reads the
 * synced library to answer a public request, so a public page can only show what was uploaded for it — and an end-to-end
 * encrypted library stays encrypted (the app warns before it uploads the plain copy).
 *
 *   Authenticated (bearer token; API tokens: GET needs `read`, the rest `write`; project-limited and capture tokens refused):
 *   GET    /v1/publish                     → {items: [{id, kind, ref, title, url, createdAt, updatedAt, expiresAt, views, pending}]}
 *   POST   /v1/publish                     {kind: "page"|"view"|"form", ref, title, doc, expiresAt?} → 201 {id, url, path, …}
 *   PUT    /v1/publish/<id>                {title?, doc?, expiresAt?} → the item (same link)
 *   DELETE /v1/publish/<id>                unpublish (the link answers 404 at once; queued form answers go too)
 *   POST   /v1/publish/<id>/rotate         a new link; the old one stops working
 *   GET    /v1/publish/<id>/submissions    queued form answers (encrypted libraries) → {items: [{id, at, fields: [{label, value}]}]}
 *   DELETE /v1/publish/<id>/submissions?ids=a,b   drop answers the device has turned into tasks
 *   Public (no token; the link is the credential):
 *   GET|HEAD /p/<slug>                     the read-only page: strict CSP (no scripts at all, inline style by nonce, images
 *                                          only as data: URLs, form posts to itself), noindex, no-referrer, no-store, no framing
 *   POST     /p/<slug>                     a form answer (application/x-www-form-urlencoded, at most 32 KB): honeypot field and a
 *                                          signed time token (at least publishMinFillMs after the form was served, at most a
 *                                          day), per-IP and per-form limits. Plain library: an Inbox task (status inbox, no
 *                                          project, by "form"); encrypted library: queued for the device (≤ 500 per form).
 * Storage: DATA_DIR/<ns>/published/<id>.json (the item and its slug), DATA_DIR/<ns>/published/<id>.subs.json (queued answers),
 *   DATA_DIR/_published.json = {sha256(slug): {ns, id}} (lookup without keeping slugs in the index), DATA_DIR/_publish.key (the
 *   form-token key, made once). Slugs: 24 random bytes, base64url (192 bits). Limits: 100 items per namespace, each doc at most
 *   publishMaxBytes (default 6 MB, images included). Expired items answer 410 and are removed.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");
const { atomicWrite, sha256 } = require("./store");
const { createLimiter } = require("./security");
let R; try { R = require("../vendor/doc-render.js"); } catch (e) { R = require("../../app/lib/doc-render.js"); }

const KINDS = ["page", "view", "form"];
const ID_RE = /^[a-f0-9]{32}$/;
const SLUG_RE = /^[A-Za-z0-9_-]{24,64}$/;
const MAX_ITEMS = 100, MAX_SUBS = 500, FORM_MAX_BODY = 32 * 1024, TOKEN_TTL = 24 * 3600e3;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, n);

function createPublish({ store, service, config, clock = () => new Date() }) {
  const num = (v, d) => (v == null || v === "" || !Number.isFinite(Number(v)) ? d : Number(v));
  const maxBytes = num(config.publishMaxBytes, 6 * 1024 * 1024);
  const minFill = num(config.publishMinFillMs, 2500);
  const off = config.publish === false;
  const viewsPerIp = createLimiter(60000, num(config.publishViewMax, 300));
  const postsPerIp = createLimiter(10 * 60000, num(config.formPostMax, 5));
  const postsPerForm = createLimiter(3600e3, num(config.formPostFormMax, 100));
  const now = () => clock().getTime();
  const dir = ns => path.join(store.nsDir(ns), "published");
  const file = (ns, id) => path.join(dir(ns), id + ".json");
  const subsFile = (ns, id) => path.join(dir(ns), id + ".subs.json");
  const indexFile = () => path.join(store.dataDir, "_published.json");
  let key = null;
  function formKey() {
    if (key) return key;
    const f = path.join(store.dataDir, "_publish.key");
    try { key = Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex"); if (key.length < 32) throw new Error("short"); }
    catch (e) { key = crypto.randomBytes(32); try { fs.writeFileSync(f, key.toString("hex"), { mode: 0o600 }); } catch (x) { /* in memory for this process */ } }
    return key;
  }
  const mac = s => crypto.createHmac("sha256", formKey()).update(s).digest("base64url").slice(0, 32);
  const formToken = slugv => { const t = String(now()); return t + "." + mac(t + "|" + slugv); };
  function tokenOk(tok, slugv) {
    const m = /^(\d{10,16})\.([A-Za-z0-9_-]{32})$/.exec(String(tok || "")); if (!m) return "bad";
    const want = Buffer.from(mac(m[1] + "|" + slugv)); const got = Buffer.from(m[2]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return "bad";
    const age = now() - Number(m[1]); if (age < minFill) return "fast"; if (age > TOKEN_TTL) return "old";
    return null;
  }

  async function readJsonFile(f, d) { try { return JSON.parse(await fsp.readFile(f, "utf8")); } catch (e) { if (e.code === "ENOENT") return d; throw e; } }
  const loadIndex = () => readJsonFile(indexFile(), {});
  async function editIndex(fn) { return store.withLock("published-index", async () => { const ix = await loadIndex(); const r = fn(ix); await atomicWrite(indexFile(), JSON.stringify(ix)); return r; }); }
  async function list(ns) {
    let names = []; try { names = await fsp.readdir(dir(ns)); } catch (e) { if (e.code !== "ENOENT") throw e; }
    const out = [];
    for (const n of names) { const m = /^([a-f0-9]{32})\.json$/.exec(n); if (!m) continue; const it = await readJsonFile(path.join(dir(ns), n), null); if (it) out.push(it); }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
  async function getItem(ns, id) { if (!ID_RE.test(String(id || ""))) throw new HttpError(404, "not published"); const it = await readJsonFile(file(ns, id), null); if (!it) throw new HttpError(404, "not published"); return it; }

  /* ---------- validation of what a device uploads ---------- */
  function cleanDoc(kind, doc) {
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new HttpError(400, "doc must be an object");
    if (Buffer.byteLength(JSON.stringify(doc)) > maxBytes) throw new HttpError(413, `the published copy is larger than this server accepts (${maxBytes} bytes)`, { limitBytes: maxBytes });
    if (kind === "page") {
      const images = {};
      if (doc.images && typeof doc.images === "object") for (const [k, v] of Object.entries(doc.images).slice(0, 200)) { if (/^img:[A-Za-z0-9_-]{1,64}$/.test(k) && R.safeImg(v, maxBytes)) images[k] = v; }
      const out = { md: str(doc.md, 2 * 1024 * 1024), images };
      if (doc.board != null) { const b = R.safeSvg(doc.board, maxBytes); if (!b) throw new HttpError(400, "the board picture must be a plain SVG data URL"); out.board = b; } // a whiteboard published in Edgeless mode
      return out;
    }
    if (kind === "view") {
      const columns = (Array.isArray(doc.columns) ? doc.columns : []).slice(0, 40).map(c => str(c, 200));
      const rows = (Array.isArray(doc.rows) ? doc.rows : []).slice(0, 5000).map(r => (Array.isArray(r) ? r.slice(0, 40).map(c => str(c, 2000)) : []));
      return { columns, rows, note: str(doc.note, 500) };
    }
    const fields = (Array.isArray(doc.fields) ? doc.fields : []).slice(0, 30).filter(f => f && R.FIELD_TYPES.includes(f.type)).map(f => ({ label: str(f.label, 200) || "Field", type: f.type, required: f.required === true, options: f.type === "select" ? (Array.isArray(f.options) ? f.options : []).slice(0, 50).map(o => str(o, 200)) : undefined, role: f.role === "title" || f.role === "notes" ? f.role : undefined }));
    if (!fields.length) throw new HttpError(400, "a form needs at least one field");
    return { fields, desc: str(doc.desc, 4000), submit: str(doc.submit, 60), done: str(doc.done, 500) };
  }
  const cleanExpiry = v => { if (v == null || v === "") return null; const t = typeof v === "number" ? v : Date.parse(v); if (!Number.isFinite(t)) throw new HttpError(400, "expiresAt must be a date"); if (t <= now()) throw new HttpError(400, "expiresAt must be in the future"); return t; };
  const newSlug = () => crypto.randomBytes(24).toString("base64url");
  const urlOf = (base, slugv) => `${base}/p/${slugv}`;
  const view = (it, base) => ({ id: it.id, kind: it.kind, ref: it.ref, title: it.title, url: urlOf(base, it.slug), path: "/p/" + it.slug, createdAt: it.createdAt, updatedAt: it.updatedAt, expiresAt: it.expiresAt || null, views: it.views || 0 });

  async function remove(ns, it) {
    await editIndex(ix => { delete ix[sha256(it.slug)]; });
    await fsp.rm(file(ns, it.id), { force: true }); await fsp.rm(subsFile(ns, it.id), { force: true });
  }

  /* ---------- authenticated routes ---------- */
  /** A publish or update with a server token (not a space's member token) of a shared space's content is refused (R3 fix,
      FULL-PLANE round 3 bug 1): the copy names the space's workspace ("sp" + spaceId), or spaceRecord(ref) finds the item
      in a shared space on this server while the caller's own library does not hold it. Space content is published by the
      space's admins with their member token, into the space's namespace (src/space-authz.js). */
  async function checkPersonal(b, ref, spaceRecord) {
    const deny = () => { throw new HttpError(403, "this item belongs to a shared space: publish it from the space (admins and the owner), not with your own server token", { code: "space_content" }); };
    if (typeof b.workspaceId === "string" && /^sp[A-Za-z0-9_-]{22}$/.test(b.workspaceId)) deny();
    if (spaceRecord && ref && await spaceRecord(String(ref))) deny();
  }
  async function route(req, res, { seg, M, ns, readJson, send, base, encrypted, personal = false, spaceRecord = null }) {
    if (off) throw new HttpError(404, "publishing is turned off on this server");
    if (seg.length === 1 && M === "GET") {
      const items = await list(ns); const out = [];
      for (const it of items) { if (it.expiresAt && it.expiresAt <= now()) { await remove(ns, it); continue; } const v = view(it, base); if (it.kind === "form") v.pending = ((await readJsonFile(subsFile(ns, it.id), [])) || []).length; out.push(v); }
      return send(res, 200, { items: out }, { "Cache-Control": "no-store" });
    }
    if (seg.length === 1 && M === "POST") {
      const b = await readJson(req, maxBytes + 64 * 1024);
      if (!KINDS.includes(b.kind)) throw new HttpError(400, "kind must be page, view or form");
      const doc = cleanDoc(b.kind, b.doc); const expiresAt = cleanExpiry(b.expiresAt);
      if (personal) await checkPersonal(b, b.ref, spaceRecord);
      return store.withLock("publish:" + ns, async () => {
        if ((await list(ns)).length >= MAX_ITEMS) throw new HttpError(409, `this server keeps at most ${MAX_ITEMS} published items per sync space; unpublish one first`);
        const it = { id: crypto.randomBytes(16).toString("hex"), slug: newSlug(), kind: b.kind, ref: str(b.ref, 200), title: str(b.title, 300) || "Untitled", doc, createdAt: now(), updatedAt: now(), expiresAt, views: 0, enc: !!encrypted };
        await atomicWrite(file(ns, it.id), JSON.stringify(it));
        await editIndex(ix => { ix[sha256(it.slug)] = { ns, id: it.id }; });
        return send(res, 201, view(it, base));
      });
    }
    const id = seg[1];
    if (seg.length === 2 && (M === "GET" || M === "PUT" || M === "DELETE")) {
      const it = await getItem(ns, id);
      if (M === "GET") return send(res, 200, view(it, base));
      if (M === "DELETE") { await remove(ns, it); return send(res, 200, { ok: true }); }
      const b = await readJson(req, maxBytes + 64 * 1024);
      if (personal) await checkPersonal(b, it.ref, spaceRecord);
      if (b.doc !== undefined) it.doc = cleanDoc(it.kind, b.doc);
      if (b.title !== undefined) it.title = str(b.title, 300) || "Untitled";
      if (b.expiresAt !== undefined) it.expiresAt = cleanExpiry(b.expiresAt);
      it.updatedAt = now(); it.enc = !!encrypted;
      await atomicWrite(file(ns, it.id), JSON.stringify(it));
      return send(res, 200, view(it, base));
    }
    if (seg.length === 3 && seg[2] === "rotate" && M === "POST") {
      const it = await getItem(ns, id); const old = it.slug; it.slug = newSlug(); it.updatedAt = now();
      await atomicWrite(file(ns, it.id), JSON.stringify(it));
      await editIndex(ix => { delete ix[sha256(old)]; ix[sha256(it.slug)] = { ns, id: it.id }; });
      return send(res, 200, view(it, base));
    }
    if (seg.length === 3 && seg[2] === "submissions") {
      const it = await getItem(ns, id); if (it.kind !== "form") throw new HttpError(404, "not a form");
      if (M === "GET") return send(res, 200, { items: await readJsonFile(subsFile(ns, it.id), []) }, { "Cache-Control": "no-store" });
      if (M === "DELETE") {
        const ids = new Set(String((req.url.split("?")[1] || "").split("&").map(kv => kv.split("=")).find(([k]) => k === "ids")?.[1] || "").split(",").map(decodeURIComponent).filter(Boolean));
        const n = await store.withLock("subs:" + it.id, async () => { const cur = await readJsonFile(subsFile(ns, it.id), []); const keep = cur.filter(s => !ids.has(s.id)); await atomicWrite(subsFile(ns, it.id), JSON.stringify(keep)); return cur.length - keep.length; });
        return send(res, 200, { ok: true, removed: n });
      }
    }
    throw new HttpError(404, "not found");
  }

  /* ---------- public pages ---------- */
  function headers(nonce, form) {
    return {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; img-src data:; form-action ${form ? "'self'" : "'none'"}; base-uri 'none'; frame-ancestors 'none'${form ? "" : "; sandbox"}`,
      "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
    };
  }
  const shell = (title, inner, nonce) => R.page({ title, bodyHTML: inner, nonce, footer: "Published with Trellis" });
  function htmlOf(it, nonce, slugv, notice) {
    const upd = "Updated " + new Date(it.updatedAt).toISOString().slice(0, 10);
    let body;
    if (it.kind === "page") body = (it.doc.board ? R.board(it.doc.board, it.title) : "") + R.render(it.doc.md, { images: it.doc.images });
    else if (it.kind === "view") body = (it.doc.note ? `<p class="muted">${R.esc(it.doc.note)}</p>` : "") + R.table(it.doc);
    else body = (notice ? `<p class="notice" role="status">${R.esc(notice)}</p>` : "") + (it.doc.desc ? R.render(it.doc.desc) : "") + R.form({ fields: it.doc.fields, submit: it.doc.submit || "Send", action: "/p/" + slugv, token: formToken(slugv) });
    return R.page({ title: it.title, bodyHTML: body, nonce, updated: it.kind === "form" ? "" : upd });
  }
  /** GET|HEAD|POST /p/<slug>. Returns false when the path is not a publication path. */
  async function publicRoute(req, res, p, { ip, throttled, authFailed }) {
    const m = /^\/p\/([^/]+)\/?$/.exec(p); if (!m) return false;
    const nonce = crypto.randomBytes(16).toString("base64");
    const answer = (status, title, text, extra = {}) => { const body = Buffer.from(shell(title, `<p class="notice">${R.esc(text)}</p>`, nonce)); res.writeHead(status, Object.assign(headers(nonce, false), { "Content-Length": String(body.length) }, extra)); res.end(req.method === "HEAD" ? undefined : body); return true; };
    if (off) return answer(404, "Not found", "There is nothing here.");
    if (throttled()) return answer(429, "Too many requests", "Too many requests. Try again later.", { "Retry-After": "600" });
    if (viewsPerIp.exceeded(ip)) return answer(429, "Too many requests", "Too many requests. Try again later.", { "Retry-After": "60" });
    const slugv = m[1];
    if (!SLUG_RE.test(slugv)) { authFailed(); return answer(404, "Not found", "There is nothing here."); }
    const ent = (await loadIndex())[sha256(slugv)];
    if (!ent || !/^[a-f0-9]{64}$/.test(ent.ns) || !ID_RE.test(ent.id)) { authFailed(); return answer(404, "Not found", "There is nothing here."); }
    const it = await readJsonFile(file(ent.ns, ent.id), null);
    if (!it || it.slug !== slugv) { authFailed(); return answer(404, "Not found", "There is nothing here."); }
    if (it.expiresAt && it.expiresAt <= now()) { await remove(ent.ns, it); return answer(410, "Link expired", "This link has expired."); }
    if (req.method === "GET" || req.method === "HEAD") {
      const body = Buffer.from(htmlOf(it, nonce, slugv));
      // count the view before answering, so the owner's list never trails a view that has already been served
      await store.withLock("publish:" + ent.ns, async () => { const cur = await readJsonFile(file(ent.ns, it.id), null); if (cur && cur.slug === slugv) { cur.views = (cur.views || 0) + 1; await atomicWrite(file(ent.ns, it.id), JSON.stringify(cur)); } }).catch(() => {});
      res.writeHead(200, Object.assign(headers(nonce, it.kind === "form"), { "Content-Length": String(body.length) })); res.end(req.method === "HEAD" ? undefined : body);
      return true;
    }
    if (req.method !== "POST") { res.writeHead(405, { Allow: "GET, HEAD, POST" }); res.end(); return true; }
    if (it.kind !== "form") return answer(405, "Not a form", "This page does not take answers.");
    if (postsPerIp.exceeded(ip + "|" + it.id) || postsPerForm.exceeded(it.id)) return answer(429, "Too many answers", "Too many answers were sent from here. Try again later.", { "Retry-After": "600" });
    if (!/^application\/x-www-form-urlencoded\b/i.test(String(req.headers["content-type"] || ""))) return answer(415, "Not accepted", "Send the form from its page.");
    let raw = ""; let size = 0; let big = false;
    await new Promise((resolve, reject) => { req.on("data", c => { size += c.length; if (size > FORM_MAX_BODY) { big = true; req.resume(); } else raw += c.toString("utf8"); }); req.on("end", resolve); req.on("error", reject); });
    if (big) return answer(413, "Too long", "The answer is too long.");
    const q = new URLSearchParams(raw);
    const done = () => { const msg = it.doc.done || "Thank you. Your answer was sent."; const body = Buffer.from(shell(it.title, `<p class="notice" role="status">${R.esc(msg)}</p>`, nonce)); res.writeHead(200, Object.assign(headers(nonce, false), { "Content-Length": String(body.length) })); res.end(body); return true; };
    if (q.get("website")) return done(); // honeypot: pretend it worked, keep nothing
    const why = tokenOk(q.get("t"), slugv);
    if (why) { const body = Buffer.from(htmlOf(it, nonce, slugv, why === "fast" ? "That was quick. Check your answer and send it again." : "This form was open too long. Send it again.")); res.writeHead(400, Object.assign(headers(nonce, true), { "Content-Length": String(body.length) })); res.end(body); return true; }
    const fields = it.doc.fields.map((f, k) => ({ label: f.label, type: f.type, role: f.role, value: str(q.get("f" + k), f.type === "textarea" ? 4000 : 1000).trim() }));
    const missing = it.doc.fields.find((f, k) => f.required && !fields[k].value);
    const badSel = it.doc.fields.find((f, k) => f.type === "select" && fields[k].value && !(f.options || []).includes(fields[k].value));
    const badMail = it.doc.fields.find((f, k) => f.type === "email" && fields[k].value && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(fields[k].value));
    if (missing || badSel || badMail) { const body = Buffer.from(htmlOf(it, nonce, slugv, missing ? `Fill in “${missing.label}”.` : badSel ? `Pick one of the choices for “${badSel.label}”.` : `“${badMail.label}” is not an e-mail address.`)); res.writeHead(400, Object.assign(headers(nonce, true), { "Content-Length": String(body.length) })); res.end(body); return true; }
    const sub = { id: crypto.randomBytes(9).toString("base64url"), at: now(), fields: fields.filter(f => f.value).map(({ label, value, role }) => (role ? { label, value, role } : { label, value })) };
    const { snapshot } = await store.read(ent.ns);
    if (snapshot && snapshot.format === "trellis-sync-enc") {
      const full = await store.withLock("subs:" + it.id, async () => { const cur = await readJsonFile(subsFile(ent.ns, it.id), []); if (cur.length >= MAX_SUBS) return true; cur.push(sub); await atomicWrite(subsFile(ent.ns, it.id), JSON.stringify(cur)); return false; });
      if (full) return answer(507, "Form is full", "This form can't take more answers right now.");
    } else {
      await service.formIn(ent.ns, { form: it, sub });
    }
    return done();
  }

  return { route, publicRoute, list, formToken, tokenOk, cleanDoc, render: htmlOf };
}

/** A form answer → the fields of an Inbox task (title from the field marked as title, or the first text field). */
function answerToTask(form, sub) {
  const f = sub.fields || [];
  const t = f.find(x => x.role === "title") || f.find(x => x.value && x.value.length <= 300) || null;
  const title = str((t && t.value) || form.title || "Form answer", 500).split("\n")[0];
  const lines = f.filter(x => x !== t).map(x => (x.value.includes("\n") ? `**${x.label}:**\n${x.value}` : `**${x.label}:** ${x.value}`));
  const notes = [`From the form “${str(form.title, 300)}”.`].concat(lines).join("\n\n");
  return { title, notes };
}

module.exports = { createPublish, answerToTask };
