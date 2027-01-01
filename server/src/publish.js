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
 *   PUT    /v1/publish/<id>                {title?, doc?, expiresAt?, alias?} → the item (same link)
 *   DELETE /v1/publish/<id>                unpublish (the link answers 404 at once; queued form answers go too)
 *   POST   /v1/publish/<id>/rotate         a new link; the old one stops working (and the custom address goes too)
 *   GET    /v1/publish/<id>/submissions    queued form answers (encrypted libraries) → {items: [{id, at, fields: [{label, value}]}]};
 *                                          of a form published with doc.seal: {id, at, sealed} (src/form-seal.js)
 *   DELETE /v1/publish/<id>/submissions?ids=a,b   drop answers the device has turned into tasks
 *   Public (no token; the link is the credential):
 *   GET|HEAD /p/<slug>                     the read-only page: strict CSP (no scripts at all, inline style by nonce, images
 *                                          only as data: URLs, form posts to itself), noindex, no-referrer, no-store, no framing
 *   POST     /p/<slug>                     (an interactive view: a visitor's vote or comment, see "Visitor votes and comments")
 *                                          a form answer (application/x-www-form-urlencoded, at most 32 KB): honeypot field and a
 *                                          signed time token (at least publishMinFillMs after the form was served, at most a
 *                                          day), per-IP and per-form limits. Plain library: an Inbox task (status inbox, no
 *                                          project, by "form"); encrypted library: queued for the device (≤ 500 per form).
 * Visitor votes and comments on a published view (FULL-PLANE 48): the owner switches each on per view (doc.interact {comments,
 *   votes, approve}); off, the page shows neither and the server refuses posts. No account and no script: plain HTML forms
 *   that post to the page itself (CSP form-action 'self'; the page is then served without `sandbox`, like a form). Abuse:
 *   honeypot field, the signed time token (comments also the minimum fill time), per-IP and per-view rate limits (comments and votes), a 32 KB
 *   body, a name of at most 60 and a comment of at most 1000 characters (control characters dropped; shown as escaped text,
 *   never as links or Markdown), at most 1000 comments per view and 100 per item (not counting comments waiting for
 *   approval, which have their own cap of 200 per view: then a polite refusal, and the owner sees heldFull); one vote per item
 *   per visitor address (IPv6: its /64; kept only as an HMAC under the server's key; a second vote takes it back), at most
 *   5000 votes per view. The vote / comment token is bound to the visitor's address and lasts two hours. Talk files count
 *   against the namespace's storage budget (src/quota.js). Row keys are kept only while votes or comments are on (security
 *   review v80). With "approve" new comments wait hidden
 *   until the owner shows them; the visitor lands on /p/<slug>?sent=held, which thanks them and says so. The owner moderates with GET /v1/publish/<id>/talk and POST /v1/publish/<id>/talk
 *   {op: "hide"|"show"|"delete", ids} (write scope; space admins). Stored in DATA_DIR/<ns>/published/<id>.talk.json,
 *   removed on unpublish. Rows are addressed by doc.keys (the device's item ids), so votes and comments follow an item
 *   across updates and leave with it.
 * Storage: DATA_DIR/<ns>/published/<id>.json (the item and its slug), DATA_DIR/<ns>/published/<id>.subs.json (queued answers),
 *   DATA_DIR/_published.json = {sha256(slug): {ns, id}} (lookup without keeping slugs in the index), DATA_DIR/_publish.key (the
 *   form-token key, made once). Slugs: 24 random bytes, base64url (192 bits). Limits: 100 items per namespace, each doc at most
 *   publishMaxBytes (default 6 MB, images included). Expired items answer 410 and are removed.
 * Custom addresses (round 10, FULL-APPFLOWY 130): POST / PUT {alias: "team-plan" | null} gives an item a readable address
 *   /p/<alias> next to its random link (which keeps working): 3-60 characters, lower-case letters, digits and single inner
 *   hyphens (ALIAS_RE), unique on the server (the same index: 409 alias_taken when another item holds it, or held it within its
 *   last five addresses). A changed alias keeps the item's last five as redirects (301 to the current one) for as long as the
 *   item lives; unpublishing frees all of them; "New link" (rotate) drops the alias and its redirects too, so every old
 *   address stops working. An alias is public by choice: anyone can guess a readable name, unlike the random link.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");
const { atomicWrite, sha256 } = require("./store");
const HAF = require("./ha-feed"); // replication change feed (package n-ha)
const { writeState } = require("./durable-file"); // temporary file 0600, fsynced, renamed over it (SRV-05)
const { createLimiter } = require("./security");
const FORM_SEAL = require("./form-seal"); // answers that wait on the server are kept sealed
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)
let R; try { R = require("../vendor/doc-render.js"); } catch (e) { R = require("../../app/lib/doc-render.js"); }

const KINDS = ["page", "view", "form"];
const ID_RE = /^[a-f0-9]{32}$/;
const SLUG_RE = /^[A-Za-z0-9_-]{24,64}$/;
const ALIAS_RE = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,58}[a-z0-9]$/, ALIAS_OLD_MAX = 5; // a custom address (round 10)
const MAX_ITEMS = 100, MAX_SUBS = 500, FORM_MAX_BODY = 32 * 1024, TOKEN_TTL = 24 * 3600e3;
const MAX_TALK = 1000, MAX_TALK_ROW = 100, MAX_HELD = 200, MAX_VOTES = 5000, TALK_TTL = 2 * 3600e3, KEY_RE = /^[A-Za-z0-9_-]{1,64}$/, LAYOUTS = ["table", "list", "kanban"];
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, n);

function createPublish({ store, service, config, clock = () => new Date(), quota = null }) {
  const num = (v, d) => (v == null || v === "" || !Number.isFinite(Number(v)) ? d : Number(v));
  const maxBytes = num(config.publishMaxBytes, 6 * 1024 * 1024);
  const minFill = num(config.publishMinFillMs, 2500);
  const off = config.publish === false;
  const now = () => clock().getTime();
  const viewsPerIp = createLimiter(60000, num(config.publishViewMax, 300), now);
  const postsPerIp = createLimiter(10 * 60000, num(config.formPostMax, 5), now);
  const postsPerForm = createLimiter(3600e3, num(config.formPostFormMax, 100), now);
  const talkPerIp = createLimiter(10 * 60000, num(config.talkPostMax, 5), now);
  const talkPerView = createLimiter(3600e3, num(config.talkViewMax, 60), now);
  const votesPerIp = createLimiter(10 * 60000, num(config.voteMax, 30), now);
  const votesPerView = createLimiter(3600e3, num(config.voteViewMax, 300), now); // security review v80: address rotation can't stuff a view
  const dir = ns => path.join(store.nsDir(ns), "published");
  const file = (ns, id) => path.join(dir(ns), id + ".json");
  const subsFile = (ns, id) => path.join(dir(ns), id + ".subs.json");
  const talkFile = (ns, id) => path.join(dir(ns), id + ".talk.json");
  const indexFile = () => path.join(store.dataDir, "_published.json");
  let key = null;
  function formKey() {
    if (key) return key;
    const f = path.join(store.dataDir, "_publish.key");
    try { key = Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex"); if (key.length < 32) throw new Error("short"); }
    catch (e) { key = crypto.randomBytes(32); try { writeState(f, key.toString("hex")); HAF.noteWrite(f); } catch (x) { /* in memory for this process */ } }
    return key;
  }
  const mac = s => crypto.createHmac("sha256", formKey()).update(s).digest("base64url").slice(0, 32);
  const formToken = slugv => { const t = String(now()); return t + "." + mac(t + "|" + slugv); };
  /* votes and comments: a token bound to the visitor's address (rate-limit key) and good for two hours, so one fetched page
     can't be replayed from many addresses for a day (security review v80) */
  const talkToken = (slugv, ip) => { const t = String(now()); return t + "." + mac("talk|" + t + "|" + slugv + "|" + ip); };
  function tokenOk(tok, slugv, ip) {
    const m = /^(\d{10,16})\.([A-Za-z0-9_-]{32})$/.exec(String(tok || "")); if (!m) return "bad";
    const want = Buffer.from(mac(ip === undefined ? m[1] + "|" + slugv : "talk|" + m[1] + "|" + slugv + "|" + ip)); const got = Buffer.from(m[2]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return "bad";
    const age = now() - Number(m[1]); if (age < minFill) return "fast"; if (age > (ip === undefined ? TOKEN_TTL : TALK_TTL)) return "old";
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
      const out = { columns, rows, note: str(doc.note, 500) };
      if (LAYOUTS.includes(doc.layout)) out.layout = doc.layout;
      if (Number.isInteger(doc.group) && doc.group >= 0 && doc.group < columns.length) out.group = doc.group;
      const ia = doc.interact && typeof doc.interact === "object" ? doc.interact : {};
      // row keys only travel (and show) with votes or comments on (security review v80: no item ids on a read-only page)
      if (Array.isArray(doc.keys) && (ia.comments === true || ia.votes === true)) { out.keys = rows.map((r, i) => (KEY_RE.test(String(doc.keys[i] || "")) ? String(doc.keys[i]) : "")); out.interact = { comments: ia.comments === true, votes: ia.votes === true, approve: ia.approve === true }; }
      return out;
    }
    const fields = (Array.isArray(doc.fields) ? doc.fields : []).slice(0, 30).filter(f => f && R.FIELD_TYPES.includes(f.type)).map(f => ({ label: str(f.label, 200) || "Field", type: f.type, required: f.required === true, options: f.type === "select" ? (Array.isArray(f.options) ? f.options : []).slice(0, 50).map(o => str(o, 200)) : undefined, role: f.role === "title" || f.role === "notes" ? f.role : undefined }));
    if (!fields.length) throw new HttpError(400, "a form needs at least one field");
    const seal = FORM_SEAL.cleanSeal(doc.seal); // an encrypted library: what its waiting answers are sealed to
    return Object.assign({ fields, desc: str(doc.desc, 4000), submit: str(doc.submit, 60), done: str(doc.done, 500) }, seal ? { seal } : {});
  }
  const cleanExpiry = v => { if (v == null || v === "") return null; const t = typeof v === "number" ? v : Date.parse(v); if (!Number.isFinite(t)) throw new HttpError(400, "expiresAt must be a date"); if (t <= now()) throw new HttpError(400, "expiresAt must be in the future"); return t; };
  const newSlug = () => crypto.randomBytes(24).toString("base64url");
  const urlOf = (base, slugv) => `${base}/p/${slugv}`;
  const view = (it, base) => ({ sealSalt: it.doc && it.doc.seal ? it.doc.seal.salt : undefined, id: it.id, kind: it.kind, ref: it.ref, title: it.title, url: urlOf(base, it.slug), path: "/p/" + it.slug, alias: it.alias || null, aliasUrl: it.alias ? urlOf(base, it.alias) : null, createdAt: it.createdAt, updatedAt: it.updatedAt, expiresAt: it.expiresAt || null, views: it.views || 0 });
  /** Every address of an item but its random slug: the alias and the redirects kept for old aliases. */
  const aliasesOf = it => [it.alias].concat(Array.isArray(it.oldAliases) ? it.oldAliases : []).filter(a => typeof a === "string" && a);
  /**
   * Give item `it` (of namespace ns) the custom address `alias` (null: none) in the index, under its lock: unique on the
   * server (409 alias_taken), the previous alias kept as a redirect (at most ALIAS_OLD_MAX, the oldest freed). Changes `it`;
   * the caller writes it.
   */
  async function setAlias(ns, it, alias) {
    if (alias !== null && (typeof alias !== "string" || !ALIAS_RE.test(alias))) throw new HttpError(400, "a custom address is 3-60 lower-case letters, digits and single hyphens (not at the start or end)", { code: "alias_invalid" });
    if ((alias || null) === (it.alias || null)) return;
    await editIndex(ix => {
      if (alias) { const e = ix[sha256(alias)]; if (e && (e.ns !== ns || e.id !== it.id)) throw new HttpError(409, "that address is taken on this server; pick another", { code: "alias_taken" }); }
      const old = (Array.isArray(it.oldAliases) ? it.oldAliases : []).filter(a => a !== alias);
      if (it.alias) old.unshift(it.alias);
      for (const a of old.slice(ALIAS_OLD_MAX)) delete ix[sha256(a)];
      it.oldAliases = old.slice(0, ALIAS_OLD_MAX);
      for (const a of it.oldAliases) ix[sha256(a)] = { ns, id: it.id, moved: true };
      if (alias) ix[sha256(alias)] = { ns, id: it.id, alias: true };
      it.alias = alias || null;
    });
  }

  async function remove(ns, it) {
    await editIndex(ix => { delete ix[sha256(it.slug)]; for (const a of aliasesOf(it)) delete ix[sha256(a)]; });
    let talkBytes = 0; try { talkBytes = (await fsp.stat(talkFile(ns, it.id))).size; } catch (e) { /* none */ }
    await fsp.rm(file(ns, it.id), { force: true }); await fsp.rm(subsFile(ns, it.id), { force: true }); await fsp.rm(talkFile(ns, it.id), { force: true });
    for (const f of [file(ns, it.id), subsFile(ns, it.id), talkFile(ns, it.id)]) HAF.noteDelete(f); // replication (package n-ha)
    if (quota && talkBytes) await quota.freed(ns, talkBytes);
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
      for (const it of items) { if (it.expiresAt && it.expiresAt <= now()) { await remove(ns, it); continue; } const v = view(it, base); if (it.kind === "form") v.pending = ((await readJsonFile(subsFile(ns, it.id), [])) || []).length; if (talkOn(it)) { const tk = await loadTalk(ns, it.id); v.comments = tk.c.length; v.held = tk.c.filter(x => x.st === "held").length; if (v.held >= MAX_HELD) v.heldFull = true; } out.push(v); }
      return send(res, 200, { items: out }, { "Cache-Control": "no-store" });
    }
    if (seg.length === 1 && M === "POST") {
      const b = await readJson(req, maxBytes + 64 * 1024);
      if (!KINDS.includes(b.kind)) throw new HttpError(400, "kind must be page, view or form");
      const doc = cleanDoc(b.kind, b.doc); const expiresAt = cleanExpiry(b.expiresAt);
      if (personal) await checkPersonal(b, b.ref, spaceRecord);
      return store.withLock(lockKey("publish", ns), async () => {
        if ((await list(ns)).length >= MAX_ITEMS) throw new HttpError(409, `this server keeps at most ${MAX_ITEMS} published items per sync space; unpublish one first`);
        const it = { id: crypto.randomBytes(16).toString("hex"), slug: newSlug(), kind: b.kind, ref: str(b.ref, 200), title: str(b.title, 300) || "Untitled", doc, createdAt: now(), updatedAt: now(), expiresAt, views: 0, enc: !!encrypted };
        if (b.alias !== undefined && b.alias !== null && (typeof b.alias !== "string" || !ALIAS_RE.test(b.alias))) throw new HttpError(400, "a custom address is 3-60 lower-case letters, digits and single hyphens (not at the start or end)", { code: "alias_invalid" });
        await editIndex(ix => { ix[sha256(it.slug)] = { ns, id: it.id }; });
        if (b.alias) { try { await setAlias(ns, it, b.alias); } catch (e) { await editIndex(ix => { delete ix[sha256(it.slug)]; }); throw e; } }
        await atomicWrite(file(ns, it.id), JSON.stringify(it));
        return send(res, 201, view(it, base));
      });
    }
    const id = seg[1];
    if (seg.length === 2 && (M === "GET" || M === "PUT" || M === "DELETE")) {
      const it = await getItem(ns, id);
      if (M === "GET") return send(res, 200, view(it, base));
      if (M === "DELETE") return store.withLock(lockKey("publish", ns), async () => { await remove(ns, it); return send(res, 200, { ok: true }); }); // (no view count writes the item back after it)
      const b = await readJson(req, maxBytes + 64 * 1024);
      if (personal) await checkPersonal(b, it.ref, spaceRecord);
      const doc = b.doc !== undefined ? cleanDoc(it.kind, b.doc) : undefined;
      // read, change and write the item under the namespace's publish lock, which a visitor's view count also takes: before,
      // a page view that read the item before this write and wrote its count after put the old copy back, and the update
      // was lost until the next one (test/publish.test.js PUB-RACE; app/test/docs-publish.smoke.js DXP-06)
      return store.withLock(lockKey("publish", ns), async () => {
        const cur = await getItem(ns, id);
        if (doc !== undefined) { if (encrypted && !doc.seal && cur.doc.seal) doc.seal = cur.doc.seal; cur.doc = doc; } // (a locked device sends none)
        if (b.title !== undefined) cur.title = str(b.title, 300) || "Untitled";
        if (b.expiresAt !== undefined) cur.expiresAt = cleanExpiry(b.expiresAt);
        cur.updatedAt = now(); cur.enc = !!encrypted;
        if (b.alias !== undefined) await setAlias(ns, cur, b.alias === "" ? null : b.alias);
        await atomicWrite(file(ns, cur.id), JSON.stringify(cur));
        return send(res, 200, view(cur, base));
      });
    }
    if (seg.length === 3 && seg[2] === "rotate" && M === "POST") {
      return store.withLock(lockKey("publish", ns), async () => { // (the same lock as above)
        const it = await getItem(ns, id); const old = it.slug; const gone = aliasesOf(it); it.slug = newSlug(); it.updatedAt = now(); it.alias = null; it.oldAliases = [];
        await atomicWrite(file(ns, it.id), JSON.stringify(it));
        await editIndex(ix => { delete ix[sha256(old)]; for (const a of gone) delete ix[sha256(a)]; ix[sha256(it.slug)] = { ns, id: it.id }; });
        return send(res, 200, view(it, base));
      });
    }
    if (seg.length === 3 && seg[2] === "submissions") {
      const it = await getItem(ns, id); if (it.kind !== "form") throw new HttpError(404, "not a form");
      if (M === "GET") return send(res, 200, { items: await readJsonFile(subsFile(ns, it.id), []) }, { "Cache-Control": "no-store" });
      if (M === "DELETE") {
        const ids = new Set(String((req.url.split("?")[1] || "").split("&").map(kv => kv.split("=")).find(([k]) => k === "ids")?.[1] || "").split(",").map(x => { try { return decodeURIComponent(x); } catch { throw new HttpError(400, "invalid ids"); } }).filter(Boolean));
        const n = await store.withLock(lockKey("subs", it.id), async () => { const cur = await readJsonFile(subsFile(ns, it.id), []); const keep = cur.filter(s => !ids.has(s.id)); await atomicWrite(subsFile(ns, it.id), JSON.stringify(keep)); return cur.length - keep.length; });
        return send(res, 200, { ok: true, removed: n });
      }
    }
    if (seg.length === 3 && seg[2] === "talk") {
      const it = await getItem(ns, id); if (it.kind !== "view") throw new HttpError(404, "not a view");
      if (M === "GET") { const tk = await loadTalk(ns, it.id); const votes = {}; for (const [k, v] of Object.entries(tk.v)) votes[k] = v.length; const held = tk.c.filter(x => x.st === "held").length; return send(res, 200, { comments: tk.c, votes, held, heldMax: MAX_HELD, heldFull: held >= MAX_HELD }, { "Cache-Control": "no-store" }); }
      if (M === "POST") {
        const b = await readJson(req, 64 * 1024); const op = b.op; const ids = new Set((Array.isArray(b.ids) ? b.ids : []).slice(0, 1000).map(String));
        if (!["hide", "show", "delete"].includes(op)) throw new HttpError(400, "op must be hide, show or delete");
        const n = await editTalk(ns, it.id, tk => { let c = 0; tk.c = tk.c.filter(x => { if (!ids.has(x.id)) return true; c++; if (op === "delete") return false; x.st = op === "hide" ? "hidden" : "shown"; return true; }); return c; });
        return send(res, 200, { ok: true, changed: n });
      }
    }
    throw new HttpError(404, "not found");
  }
  async function loadTalk(ns, id) { const t = await readJsonFile(talkFile(ns, id), null); return { c: t && Array.isArray(t.c) ? t.c : [], v: t && t.v && typeof t.v === "object" && !Array.isArray(t.v) ? t.v : {} }; }
  /** Change a view's talk file under its lock; the file counts against the namespace's storage budget (src/quota.js: 507 past it). */
  async function editTalk(ns, id, fn) {
    return store.withLock(lockKey("talk", id), async () => {
      let old = 0; try { old = (await fsp.stat(talkFile(ns, id))).size; } catch (e) { /* new */ }
      const tk = await loadTalk(ns, id); const r = fn(tk); const json = JSON.stringify(tk); const size = Buffer.byteLength(json);
      const grow = quota && size > old ? await quota.reserve(ns, size - old) : null;
      try { await atomicWrite(talkFile(ns, id), json); } catch (e) { if (grow) await grow.release(); throw e; }
      if (grow) await grow.commit(size - old); else if (quota && size < old) await quota.freed(ns, old - size);
      return r;
    });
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
  function htmlOf(it, nonce, slugv, notice, talk, ip = "") {
    const upd = "Updated " + new Date(it.updatedAt).toISOString().slice(0, 10);
    let body;
    if (it.kind === "page") body = (it.doc.board ? R.board(it.doc.board, it.title) : "") + R.render(it.doc.md, { images: it.doc.images });
    else if (it.kind === "view") body = (it.doc.note ? `<p class="muted">${R.esc(it.doc.note)}</p>` : "") + (notice ? `<p class="notice" role="status">${R.esc(notice)}</p>` : "") + viewHTML(it, slugv, talk || { c: [], v: {} }, ip);
    else body = (notice ? `<p class="notice" role="status">${R.esc(notice)}</p>` : "") + (it.doc.desc ? R.render(it.doc.desc) : "") + R.form({ fields: it.doc.fields, submit: it.doc.submit || "Send", action: "/p/" + slugv, token: formToken(slugv) });
    const out = R.page({ title: it.title, bodyHTML: body, nonce, updated: it.kind === "form" ? "" : upd });
    return it.kind === "view" && nonce ? out.replace("</head>", `<style nonce="${R.esc(nonce)}">${VIEW_CSS}</style></head>`) : out;
  }
  /* ---------- views: list, table and kanban layouts; visitor votes and comments ---------- */
  function talkOn(it) { return !!(it && it.kind === "view" && it.doc && it.doc.interact && (it.doc.interact.comments || it.doc.interact.votes)); }
  function viewHTML(it, slugv, talk, ip) {
    const d = it.doc; const cols = d.columns || []; const rows = d.rows || []; const keys = d.keys || []; const ia = talkOn(it) ? d.interact : null;
    const lay = d.layout || "table"; const e = R.esc; const cell = (r, k) => (Array.isArray(r) && r[k] != null ? String(r[k]) : "");
    if (!cols.length) return '<p class="muted">Nothing to show.</p>';
    const tok = ia ? talkToken(slugv, ip) : "";
    const extra = (r, i) => {
      if (!ia || !keys[i]) return ""; const k = keys[i]; const title = cell(r, 0) || "item";
      const n = (Array.isArray(talk.v[k]) ? talk.v[k] : []).length; const cs = talk.c.filter(c => c.k === k && c.st === "shown");
      const vote = ia.votes ? `<form method="post" action="/p/${e(slugv)}" class="vote"><input type="hidden" name="a" value="vote"><input type="hidden" name="k" value="${e(k)}"><input type="hidden" name="t" value="${e(tok)}"><button type="submit" aria-label="${e(`Vote for “${title}” (${n} ${n === 1 ? "vote" : "votes"})`)}"><span aria-hidden="true">▲</span> ${n}</button></form>` : "";
      const com = ia.comments ? `<details class="talk"><summary>${cs.length} ${cs.length === 1 ? "comment" : "comments"}</summary>${cs.map(c => `<div class="cm"><b>${e(c.name || "Visitor")}</b> <span class="muted">${e(new Date(c.at).toISOString().slice(0, 10))}</span><p>${e(c.text).replace(/\n/g, "<br>")}</p></div>`).join("")}<form method="post" action="/p/${e(slugv)}" class="pubform cmf"><input type="hidden" name="a" value="comment"><input type="hidden" name="k" value="${e(k)}"><input type="hidden" name="t" value="${e(tok)}"><div class="fld"><label for="n-${e(k)}">Your name (optional)</label><input id="n-${e(k)}" name="n" maxlength="60" autocomplete="nickname"></div><div class="fld"><label for="c-${e(k)}">Comment</label><textarea id="c-${e(k)}" name="c" rows="3" maxlength="1000" required></textarea></div><div class="hp" aria-hidden="true"><label for="w-${e(k)}">Leave this empty</label><input id="w-${e(k)}" name="website" type="text" tabindex="-1" autocomplete="off"></div><button type="submit">Post comment</button>${ia.approve ? '<p class="muted">Comments appear once the owner approves them.</p>' : ""}</form></details>` : "";
      return `<div class="ia">${vote}${com}</div>`;
    };
    const meta = (r, skip) => cols.map((c, k) => (k === 0 || k === skip || !cell(r, k) ? "" : `<span><span class="muted">${e(c)}:</span> ${e(cell(r, k))}</span>`)).join("");
    const rid = i => (ia && keys[i] ? ` id="r-${e(keys[i])}"` : "");
    const card = (r, i, skip) => `<li class="it"${rid(i)}><b class="it-t">${e(cell(r, 0))}</b><div class="it-m">${meta(r, skip)}</div>${extra(r, i)}</li>`;
    const count = `<p class="muted">${rows.length} ${rows.length === 1 ? "row" : "rows"}</p>`;
    if (lay === "list") return `<ul class="vl">${rows.map((r, i) => card(r, i, -1)).join("")}</ul>${count}`;
    if (lay === "kanban") {
      const g = Number.isInteger(d.group) ? d.group : Math.min(1, cols.length - 1); const groups = new Map();
      rows.forEach((r, i) => { const v = cell(r, g) || "—"; if (!groups.has(v)) groups.set(v, []); groups.get(v).push(i); });
      return `<div class="kb">${[...groups].map(([v, is]) => `<section class="kc" aria-label="${e(cols[g] + ": " + v)}"><h2>${e(v)} <span class="muted">${is.length}</span></h2><ul class="vl">${is.map(i => card(rows[i], i, g)).join("")}</ul></section>`).join("")}</div>${count}`;
    }
    if (!ia) return R.table(d);
    return `<div class="tw"><table class="view"><thead><tr>${cols.map(c => `<th>${e(c)}</th>`).join("")}<th>${ia.votes && ia.comments ? "Votes and comments" : ia.votes ? "Votes" : "Comments"}</th></tr></thead><tbody>${rows.map((r, i) => `<tr${rid(i)}>${cols.map((_, k) => `<td>${e(cell(r, k))}</td>`).join("")}<td>${extra(r, i)}</td></tr>`).join("")}</tbody></table></div>${count}`;
  }
  const VIEW_CSS = `main{max-width:1100px}.vl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.it{border:1px solid var(--line);border-radius:8px;padding:8px 10px}.it-t{display:block}.it-m{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px}
.kb{display:flex;gap:12px;overflow-x:auto;align-items:flex-start;padding-bottom:8px}.kc{flex:0 0 260px;background:var(--soft);border-radius:8px;padding:8px}.kc h2{font-size:15px;margin:0 0 8px}.kc .it{background:var(--bg)}
.ia{display:flex;flex-direction:column;gap:6px;margin-top:6px}.vote button{padding:4px 10px;font-size:13px}.talk summary{font-weight:400;font-size:13px;color:var(--accent)}.cm{border-top:1px solid var(--line);padding-top:6px;margin-top:6px;font-size:14px}.cm p{margin:2px 0 0}.cmf{gap:8px;margin-top:8px}.cmf button{padding:6px 12px}
@media (max-width:480px){.kc{flex-basis:80vw}}`;
  const isForm = req => /^application\/x-www-form-urlencoded\b/i.test(String(req.headers["content-type"] || ""));
  /** The fields of a posted form, or null when it is larger than FORM_MAX_BODY. */
  async function readForm(req) {
    let raw = ""; let size = 0; let big = false;
    await new Promise((resolve, reject) => { req.on("data", c => { size += c.length; if (size > FORM_MAX_BODY) { big = true; req.resume(); } else raw += c.toString("utf8"); }); req.on("end", resolve); req.on("error", reject); });
    return big ? null : new URLSearchParams(raw);
  }
  /** A visitor's vote or comment on an interactive view (POST /p/<slug>). */
  async function visitorPost(req, res, it, ent, slugv, nonce, ip, answer) {
    if (!talkOn(it)) return answer(403, "Not open", "This page does not take votes or comments.");
    if (!isForm(req)) return answer(415, "Not accepted", "Send it from the page.");
    const q = await readForm(req); if (!q) return answer(413, "Too long", "That is too long.");
    const a = q.get("a"); const k = String(q.get("k") || ""); const ia = it.doc.interact;
    const back = sent => { res.writeHead(303, { Location: `/p/${slugv}${sent ? "?sent=" + sent : ""}#r-${k}`, "Cache-Control": "no-store", "Content-Length": "0" }); res.end(); return true; };
    const again = async (status, msg) => { const body = Buffer.from(htmlOf(it, nonce, slugv, msg, await loadTalk(ent.ns, it.id), ip)); res.writeHead(status, Object.assign(headers(nonce, true), { "Content-Length": String(body.length) })); res.end(body); return true; };
    if (!KEY_RE.test(k) || !(it.doc.keys || []).includes(k)) return answer(400, "Not found", "That item is not on this page.");
    if (q.get("website")) return back(ia.approve && a === "comment" ? "held" : ""); // honeypot: pretend it worked, keep nothing
    const why = tokenOk(q.get("t"), slugv, ip);
    const full507 = (e, what) => { if (e && e.status === 507) return answer(507, "Full", `This page can't take more ${what} right now.`); throw e; };
    if (a === "vote") {
      if (!ia.votes) return answer(403, "Not open", "Votes are turned off on this page.");
      if (why && why !== "fast") return again(400, "This page was open too long. Vote again.");
      if (votesPerIp.exceeded(ip + "|" + it.id) || votesPerView.exceeded(it.id)) return answer(429, "Too many votes", "Too many votes from here. Try again later.", { "Retry-After": "600" });
      const voter = mac("vote|" + it.id + "|" + ip);
      // at most MAX_VOTES voter marks per view in all (taking a vote back always works)
      let full; try { full = await editTalk(ent.ns, it.id, tk => { const l = Array.isArray(tk.v[k]) ? tk.v[k] : []; const i = l.indexOf(voter); if (i >= 0) l.splice(i, 1); else { if (Object.values(tk.v).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0) >= MAX_VOTES) return true; l.push(voter); } if (l.length) tk.v[k] = l; else delete tk.v[k]; return false; }); } catch (e) { return full507(e, "votes"); }
      if (full) return answer(507, "Full", "This page can't take more votes.");
      return back();
    }
    if (a !== "comment") return answer(400, "Not accepted", "Send it from the page.");
    if (!ia.comments) return answer(403, "Not open", "Comments are turned off on this page.");
    if (why) return again(400, why === "fast" ? "That was quick. Check your comment and send it again." : "This page was open too long. Send your comment again.");
    const text = str(q.get("c"), 1000).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(); const name = str(q.get("n"), 60).replace(/\s+/g, " ").trim();
    if (!text) return again(400, "Write a comment first.");
    if (talkPerIp.exceeded(ip + "|" + it.id) || talkPerView.exceeded(it.id)) return answer(429, "Too many comments", "Too many comments were sent from here. Try again later.", { "Retry-After": "600" });
    // comments waiting for approval have their own cap (MAX_HELD per view) and don't count toward the shown / hidden ones, so
    // spam held for approval can't block the approved discussion; the owner's list shows heldFull (security review v80)
    let full; try { full = await editTalk(ent.ns, it.id, tk => {
      if (ia.approve) { if (tk.c.filter(x => x.st === "held").length >= MAX_HELD) return "held"; }
      else { const kept = tk.c.filter(x => x.st !== "held"); if (kept.length >= MAX_TALK || kept.filter(x => x.k === k).length >= MAX_TALK_ROW) return "full"; }
      tk.c.push({ id: crypto.randomBytes(9).toString("base64url"), k, at: now(), name, text, st: ia.approve ? "held" : "shown" }); return "";
    }); } catch (e) { return full507(e, "comments"); }
    if (full === "held") return answer(507, "Waiting for the owner", "Many comments are already waiting for the owner's approval. Please try again later.");
    if (full) return answer(507, "Full", "This page can't take more comments right now.");
    return back(ia.approve ? "held" : ""); // the page then thanks the visitor and says the comment waits for approval (FULL-PLANE bug 3)
  }
  /** The stored item at a slug or custom address → {ent: its index entry, it: the item or null}, or null. */
  async function storedAt(slugv) {
    if (!SLUG_RE.test(slugv) && !ALIAS_RE.test(slugv)) return null;
    const ent = (await loadIndex())[sha256(slugv)];
    if (!ent || !/^[a-f0-9]{64}$/.test(ent.ns) || !ID_RE.test(ent.id)) return null;
    return { ent, it: await readJsonFile(file(ent.ns, ent.id), null) };
  }
  const isCurrent = (it, slugv) => !!it && (it.slug === slugv || !!(it.alias && it.alias === slugv));
  /** Whether slugv is an old custom address of a live item that has a new one (round 10). */
  const isOldAlias = (it, slugv) => !!it && !!it.alias && !isCurrent(it, slugv) && Array.isArray(it.oldAliases) && it.oldAliases.includes(slugv);
  /** A whole page; posts: whether it may post a form back to this server. */
  function sendPage(req, res, status, html, nonce, posts) {
    const body = Buffer.from(html);
    res.writeHead(status, Object.assign(headers(nonce, posts), { "Content-Length": String(body.length) })); res.end(req.method === "HEAD" ? undefined : body);
    return true;
  }
  /** GET|HEAD of a live item: count the view and serve the page. */
  async function servePage({ req, res, it, ent, slugv, nonce, ip }) {
    const talks = talkOn(it);
    const held = talks && it.doc.interact.approve && /[?&]sent=held(&|$)/.test(String(req.url || "")); // back from a comment that waits for approval
    let html = htmlOf(it, nonce, slugv, held ? "Thanks, your comment was sent. It appears once the owner approves it." : "", talks ? await loadTalk(ent.ns, it.id) : null, ip);
    if (config.abuseReports) html = html.replace("</footer>", ` · <a href="/p/${R.esc(slugv)}/report" rel="nofollow">Report abuse</a></footer>`); // package p-edge: src/edge-reports.js
    // count the view before answering, so the owner's list never trails a view that has already been served
    await store.withLock(lockKey("publish", ent.ns), async () => { const cur = await readJsonFile(file(ent.ns, it.id), null); if (cur && (cur.slug === slugv || cur.alias === slugv)) { cur.views = (cur.views || 0) + 1; await atomicWrite(file(ent.ns, it.id), JSON.stringify(cur)); } }).catch(() => {});
    return sendPage(req, res, 200, html, nonce, it.kind === "form" || talks);
  }
  /** What is wrong with a form's answers (the first problem, as the visitor is told), or null. fields: one per doc field. */
  function formProblem(doc, fields) {
    const missing = doc.fields.find((f, k) => f.required && !fields[k].value);
    if (missing) return `Fill in “${missing.label}”.`;
    const badSel = doc.fields.find((f, k) => f.type === "select" && fields[k].value && !(f.options || []).includes(fields[k].value));
    if (badSel) return `Pick one of the choices for “${badSel.label}”.`;
    const badMail = doc.fields.find((f, k) => f.type === "email" && fields[k].value && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(fields[k].value));
    return badMail ? `“${badMail.label}” is not an e-mail address.` : null;
  }
  /** Keep an answer: an Inbox task, or (the server cannot read an encrypted library) a waiting answer → false when full. */
  async function keepAnswer(ent, it, sub) {
    const { snapshot } = await store.read(ent.ns);
    if (!(snapshot && snapshot.format === "trellis-sync-enc")) { await service.formIn(ent.ns, { form: it, sub }); return true; }
    return store.withLock(lockKey("subs", it.id), async () => { const cur = await readJsonFile(subsFile(ent.ns, it.id), []); if (cur.length >= MAX_SUBS) return false; cur.push(it.doc.seal ? FORM_SEAL.sealAnswer(it.doc.seal, it.id, sub) : sub); await atomicWrite(subsFile(ent.ns, it.id), JSON.stringify(cur)); return true; });
  }
  /** POST to a form: a visitor's answer. */
  async function formPost({ req, res, it, ent, slugv, nonce, ip, answer }) {
    if (postsPerIp.exceeded(ip + "|" + it.id) || postsPerForm.exceeded(it.id)) return answer(429, "Too many answers", "Too many answers were sent from here. Try again later.", { "Retry-After": "600" });
    if (!isForm(req)) return answer(415, "Not accepted", "Send the form from its page.");
    const q = await readForm(req); if (!q) return answer(413, "Too long", "The answer is too long.");
    const again = msg => sendPage(req, res, 400, htmlOf(it, nonce, slugv, msg), nonce, true);
    const done = () => sendPage(req, res, 200, shell(it.title, `<p class="notice" role="status">${R.esc(it.doc.done || "Thank you. Your answer was sent.")}</p>`, nonce), nonce, false);
    if (q.get("website")) return done(); // honeypot: pretend it worked, keep nothing
    const why = tokenOk(q.get("t"), slugv);
    if (why) return again(why === "fast" ? "That was quick. Check your answer and send it again." : "This form was open too long. Send it again.");
    const fields = it.doc.fields.map((f, k) => ({ label: f.label, type: f.type, role: f.role, value: str(q.get("f" + k), f.type === "textarea" ? 4000 : 1000).trim() }));
    const problem = formProblem(it.doc, fields);
    if (problem) return again(problem);
    const sub = { id: crypto.randomBytes(9).toString("base64url"), at: now(), fields: fields.filter(f => f.value).map(({ label, value, role }) => (role ? { label, value, role } : { label, value })) };
    if (!(await keepAnswer(ent, it, sub))) return answer(507, "Form is full", "This form can't take more answers right now.");
    return done();
  }
  /** GET|HEAD|POST /p/<slug>. Returns false when the path is not a publication path. */
  async function publicRoute(req, res, p, { ip, throttled, authFailed }) {
    const m = /^\/p\/([^/]+)\/?$/.exec(p); if (!m) return false;
    const nonce = crypto.randomBytes(16).toString("base64"), slugv = m[1];
    const answer = (status, title, text, extra = {}) => { const body = Buffer.from(shell(title, `<p class="notice">${R.esc(text)}</p>`, nonce)); res.writeHead(status, Object.assign(headers(nonce, false), { "Content-Length": String(body.length) }, extra)); res.end(req.method === "HEAD" ? undefined : body); return true; };
    if (off) return answer(404, "Not found", "There is nothing here.");
    if (throttled()) return answer(429, "Too many requests", "Too many requests. Try again later.", { "Retry-After": "600" });
    if (viewsPerIp.exceeded(ip)) return answer(429, "Too many requests", "Too many requests. Try again later.", { "Retry-After": "60" });
    const { ent, it } = (await storedAt(slugv)) || {}, reads = req.method === "GET" || req.method === "HEAD";
    if (reads && isOldAlias(it, slugv)) { res.writeHead(301, { Location: "/p/" + it.alias, "Cache-Control": "no-store", "Content-Length": "0", "Referrer-Policy": "no-referrer" }); res.end(); return true; }
    if (!isCurrent(it, slugv)) { authFailed(); return answer(404, "Not found", "There is nothing here."); }
    if (it.expiresAt && it.expiresAt <= now()) { await remove(ent.ns, it); return answer(410, "Link expired", "This link has expired."); }
    if (reads) return servePage({ req, res, it, ent, slugv, nonce, ip });
    if (req.method !== "POST") { res.writeHead(405, { Allow: "GET, HEAD, POST" }); res.end(); return true; }
    if (it.kind === "view") return visitorPost(req, res, it, ent, slugv, nonce, ip, answer);
    if (it.kind !== "form") return answer(405, "Not a form", "This page does not take answers.");
    return formPost({ req, res, it, ent, slugv, nonce, ip, answer });
  }

  /* ---------- package p-edge (src/edge-reports.js): abuse reports name an item by its link; an administrator unpublishes ---------- */
  /** A live item's {ns, id, kind, title, slug} by its link or custom address, or null (unknown, moved or expired). */
  async function lookup(slugv) {
    if (!SLUG_RE.test(String(slugv || "")) && !ALIAS_RE.test(String(slugv || ""))) return null;
    const ent = (await loadIndex())[sha256(slugv)];
    if (!ent || ent.moved || !/^[a-f0-9]{64}$/.test(ent.ns) || !ID_RE.test(ent.id)) return null;
    const it = await readJsonFile(file(ent.ns, ent.id), null);
    if (!it || (it.slug !== slugv && it.alias !== slugv) || (it.expiresAt && it.expiresAt <= now())) return null;
    return { ns: ent.ns, id: it.id, kind: it.kind, title: String(it.title || "").slice(0, 200), slug: it.slug };
  }
  /** Unpublish ns's item id (an administrator acting on a report) → whether it was published. */
  async function adminUnpublish(ns, id) {
    if (!/^[a-f0-9]{64}$/.test(String(ns)) || !ID_RE.test(String(id))) return false;
    const it = await readJsonFile(file(ns, id), null); if (!it) return false;
    await remove(ns, it); return true;
  }

  return { route, publicRoute, list, formToken, tokenOk, cleanDoc, render: htmlOf, lookup, adminUnpublish };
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
