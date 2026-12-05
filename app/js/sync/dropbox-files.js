/* Dropbox: the provider's sync, large attachments in "Trellis Sync/attachments", Test connection, first run, revoke (lazy: W13C.call;
 * merged into W13CM; Node: the helpers; prefix w13c). */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const OT = (k, fb, v) => { try { return LX("w13c." + k, fb, v); } catch (e) { return String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); } };
  const refresh = () => { if (W.refreshSettings) W.refreshSettings(); };
  const GXr = () => { try { return GX; } catch (e) { return require("../integrations/sources.js"); } };
  const errMsg = e => String((e && e.message) || e || "error").slice(0, 200);
  const D = { err: {}, busy: {}, test: null, single: 150 * 1048576, chunk: 8 * 1048576, gcAgeMs: 864e5, runs: 0 };
  const DBX_ID = /^[A-Za-z0-9_-]{1,128}$/;
  /** fetch that waits out HTTP 429 (Retry-After seconds, at most 60) and tries again, twice at most. */
  const patient = f => async (url, o) => {
    for (let i = 0; ; i++) {
      const r = await f(url, o); if (r.status !== 429 || i >= 2) return r;
      const s = +((r.headers && r.headers.get && r.headers.get("retry-after")) || 0); await sleep(Math.min(60, s > 0 ? s : 2 ** i) * 1000);
    }
  };
  /** d: {fetch, auth, acct} (GXUI.dbxDeps in the browser) → the call context. */
  function dbxCtx(d) {
    const a = d.acct || {};
    return { api: String(a.apiBase || "https://api.dropboxapi.com").replace(/\/+$/, ""), content: String(a.contentBase || "https://content.dropboxapi.com").replace(/\/+$/, ""), f: patient(d.fetch), auth: d.auth, folder: "/Trellis Sync" };
  }
  /** One authenticated call, raw (bodies may be binary). A 401 is needs_reauth: makeAuth refreshes once and retries. */
  function dcall(c, url, o = {}) {
    return c.auth.with(async tok => {
      let r; try { r = await c.f(url, Object.assign({ method: "POST" }, o, { headers: Object.assign({ Authorization: "Bearer " + tok }, o.headers || {}) })); }
      catch (e) { throw { code: "no_network", message: errMsg(e) }; }
      if (r.status === 401) throw { code: "needs_reauth", status: 401, message: "HTTP 401" };
      return r;
    });
  }
  /** Pass an ok fetch Response through; otherwise throw {code, status, message}: not_found for a 409 naming not_found,
   * else tool_error with the start of the body. */
  const need = async r => { if (r.ok) return r; const t = await r.text().catch(() => ""); throw { code: r.status === 409 && /not_found/.test(t) ? "not_found" : "tool_error", status: r.status, message: t.slice(0, 200) || "HTTP " + r.status }; };
  const json = o => ({ "Content-Type": "application/json", body: JSON.stringify(o) });
  const rpc = (c, path, o) => { const j = json(o); return dcall(c, c.api + path, { headers: { "Content-Type": j["Content-Type"] }, body: j.body }); };
  const attPath = (c, id) => { if (!DBX_ID.test(String(id))) throw { code: "bad_id", message: "Attachment id refused" }; return c.folder + "/attachments/" + id; };
  const arg = o => ({ "Content-Type": "application/octet-stream", "Dropbox-API-Arg": GXr().dbxArg(o) });
  const mkdir = (c, path) => rpc(c, "/2/files/create_folder_v2", { path, autorename: false }).then(r => r.ok || r.status === 409);
  /** Upload a file body (Blob) as attachments/<id>: one request up to 150 MB, an upload session above. */
  async function putAtt(c, id, body) {
    const path = attPath(c, id); const commit = { path, mode: "overwrite", mute: true };
    if (body.size <= D.single) return need(await dcall(c, c.content + "/2/files/upload", { headers: arg(commit), body }));
    const start = await need(await dcall(c, c.content + "/2/files/upload_session/start", { headers: arg({ close: false }), body: body.slice(0, D.chunk) }));
    const sid = (await start.json()).session_id; let off = D.chunk;
    for (; off + D.chunk < body.size; off += D.chunk) await need(await dcall(c, c.content + "/2/files/upload_session/append_v2", { headers: arg({ cursor: { session_id: sid, offset: off }, close: false }), body: body.slice(off, off + D.chunk) }));
    return need(await dcall(c, c.content + "/2/files/upload_session/finish", { headers: arg({ cursor: { session_id: sid, offset: off }, commit }), body: body.slice(off) }));
  }
  /** Download one attachment file (id) from the Dropbox attachments folder; resolves to the ok Response. */
  async function getAtt(c, id) { return need(await dcall(c, c.content + "/2/files/download", { headers: { "Dropbox-API-Arg": GXr().dbxArg({ path: attPath(c, id) }) } })); }
  /** List the files in the Dropbox attachments folder ({name, at: server time}), following up to 20 pages; a missing
   * folder (409) gives what was found so far. */
  async function listAtt(c) {
    const out = []; let r = await rpc(c, "/2/files/list_folder", { path: c.folder + "/attachments", limit: 2000 });
    for (let page = 0; page < 20; page++) {
      if (r.status === 409) return out; const j = await (await need(r)).json();
      (j.entries || []).forEach(x => { if (x[".tag"] === "file") out.push({ name: x.name, at: Date.parse(x.server_modified || "") || 0 }); });
      if (!j.has_more) break; r = await rpc(c, "/2/files/list_folder/continue", { cursor: j.cursor });
    }
    return out;
  }
  const files = () => (W.W7D && W7D.files) || null; const deviceId = () => TrellisStorage.deviceId();
  /** Every attachment on tasks, projects and pages as {kind, o: owner record, a: attachment}. */
  const recs = () => { const out = []; [["task", S.tasks], ["project", S.projects], ["page", (typeof Store === "object" && Store && Store.all("pages")) || {}]].forEach(([kind, coll]) => Object.values(coll || {}).forEach(o => { if (o) (o.attachments || []).forEach(a => { if (a) out.push({ kind, o, a }); }); })); return out; };
  /** After an upload: record on the owner's attachment that its file is in Dropbox (blob hash, dbx flag, blobEnc when
   * encrypted) and save the task or project. */
  function mark(kind, id, attId, up) {
    const o = (kind === "project" ? S.projects : S.tasks)[id]; if (!o) return;
    o.attachments = (o.attachments || []).map(x => { if (x.id !== attId) return x; const y = Object.assign({}, x, { blob: up.hash, dbx: 1 }); if (up.enc) y.blobEnc = up.enc; else delete y.blobEnc; return y; });
    if (kind === "project") saveProject(o); else saveTask(o);
  }
  /** This device's large files (IndexedDB, js/tasks/attachments-large.js) that Dropbox doesn't hold yet go up, sealed when sync encryption
      is on (W10D.blobBody: the TRB1 format of the server's blob store). A failure is reported per file, never thrown. */
  async function uploadPending(c) {
    const fs = files(); if (!fs || !W.W10D) return 0; const me = deviceId(); let n = 0;
    for (const { kind, o, a } of recs()) {
      if (kind === "page" || a.local !== "idb" || a.dbx || a.device !== me || o.deletedAt) continue;
      try {
        const b = await fs.getFile(a.id); if (!b) continue;
        const up = await W10D.blobBody(b); if (!up) break; // encryption on but locked: nothing goes up in the clear
        await putAtt(c, a.id, up.body); mark(kind, o.id, a.id, up); delete D.err[a.id]; n++;
      } catch (e) { if (e && e.code === "needs_reauth") throw e; D.err[a.id] = errMsg(e); }
    }
    return n;
  }
  /** Files in attachments/ that no record names any more (purged), older than a day (another device's new file may not
      have synced here yet), are deleted. */
  async function purgeUnused(c) {
    const used = new Set(recs().map(x => x.a.id)); let n = 0;
    for (const f of await listAtt(c)) if (!used.has(f.name) && f.at && Date.now() - f.at > D.gcAgeMs && DBX_ID.test(f.name)) { await rpc(c, "/2/files/delete_v2", { path: c.folder + "/attachments/" + f.name }); n++; }
    return n;
  }
  const deps = () => (W.GXUI && GXUI.dbxDeps ? GXUI.dbxDeps() : null);
  /** Turn an expired or revoked Dropbox sign-in error (needs_reauth, 401, or a 400 about the grant / token) into a
   * tool_error 401 that asks to reconnect; other errors pass through. */
  const reauth = e => (e && (e.code === "needs_reauth" || e.status === 401 || (e.status === 400 && /grant|token/i.test(String(e.message)))) ? { code: "tool_error", status: 401, message: OT("dbxReauth", "Dropbox sign-in expired or was revoked; reconnect Dropbox (Settings → Sync).") } : e);
  /** The Dropbox provider's sync: the device files (TrellisSync.runFileSync through GX.DropboxTransport), then attachments. */
  async function dbxSync(local, ctx, d = deps()) {
    const c = dbxCtx(d); D.runs++;
    const tr = GXr().DropboxTransport(Object.assign({ fetch: c.f, auth: c.auth }, d.acct && d.acct.apiBase ? { apiBase: c.api, contentBase: c.content } : {}));
    const w0 = tr.write; tr.write = async (n, t) => { try { return await w0(n, t); } catch (e) { if (!(e && e.status === 409)) throw e; await mkdir(c, c.folder); return w0(n, t); } }; // a path error: make the folder, once
    let r; try { r = await TrellisSync.runFileSync({ transport: tr, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }); } catch (e) { throw reauth(e); }
    try { D.up = await uploadPending(c); D.purged = await purgeUnused(c); } catch (e) { D.attErr = errMsg(reauth(e)); }
    setTimeout(dbxEncTip, 0);
    return r;
  }
  const dbxActive = () => ((TrellisStorage.meta.get("sync", {}) || {}).provider === "dropbox");
  /** Fetch an attachment uploaded by another device: from local file storage when it is there, else from Dropbox
   * (size-capped), keeping a local copy; sets its object URL or a readable error, then redraws the drawer. Resolves to
   * whether it worked. */
  async function download(a) {
    const fs = files(); const d = deps(); if (!fs || !d || !W.W10D) return false;
    D.busy[a.id] = true;
    try {
      let b = await fs.getFile(a.id).catch(() => null);
      if (!b) { const r = await getAtt(dbxCtx(d), a.id); b = await W10D.blobFile(a, await W10D.readBlobCapped(r, (Number(a.size) || 0) + 64, a.name)); try { await fs.putFile(a.id, b); } catch (e) { /* storage full: shown this session */ } }
      fs.urls.set(a.id, URL.createObjectURL(b)); delete D.err[a.id]; return true;
    } catch (e) { D.err[a.id] = e && e.code === "not_found" ? OT("dbxMissing", "{name} isn't in Dropbox yet. The device that added it uploads it at its next sync.", { name: a.name }) : errMsg(reauth(e)); return false; }
    finally { delete D.busy[a.id]; if (S.openId && W.renderDrawer) W.renderDrawer(); }
  }
  /** The Dropbox note under a task's attachments in the drawer: which files are here, being fetched or failed; starts
   * the download of files from other devices that are not here yet. */
  function dbxDrawer(t) {
    const fs = files(); const me = deviceId(); const list = ((t && t.attachments) || []).filter(a => a && a.dbx && a.local === "idb"); if (!list.length) return "";
    list.forEach(a => { if (dbxActive() && a.device !== me && fs && !fs.urls.get(a.id) && !D.busy[a.id] && !D.err[a.id]) { D.busy[a.id] = true; setTimeout(() => download(a), 0); } });
    return `<div class="w13c-dbx">${list.map(a => { const here = a.device === me || (fs && fs.urls.get(a.id)); const txt = here ? OT("dbxHere", "{name} is synced through Dropbox.", { name: a.name }) : D.busy[a.id] ? OT("dbxGetting", "Downloading {name} from Dropbox…", { name: a.name }) : D.err[a.id] ? "" : OT("dbxAway", "{name} is in Dropbox; it downloads here when this device syncs with Dropbox.", { name: a.name }); return (txt ? `<p class="muted gx-note" data-w13c-dbx="${esc(a.id)}">${esc(txt)}</p>` : "") + (D.err[a.id] ? `<p class="px-msg err gx-note" role="status">${esc(D.err[a.id])}</p>` : ""); }).join("")}</div>`;
  }
  /** Settings → Sync → Test connection: try the Dropbox API host and the content host (a 409 not-found download counts
   * as reached) and show each result. */
  async function dbxTest() {
    const d = deps(); if (!d) return; const c = dbxCtx(d); D.test = { busy: true }; refresh();
    const one = async fn => { try { const r = await fn(); return r.ok || r.status === 409 ? "" : "HTTP " + r.status; } catch (e) { return e && e.code === "needs_reauth" ? OT("dbxReauth", "Dropbox sign-in expired or was revoked; reconnect Dropbox (Settings → Sync).") : OT("dbxUnreach", "can't be reached from this page ({msg})", { msg: errMsg(e) }); } };
    const api = await one(() => dcall(c, c.api + "/2/users/get_current_account"));
    const content = await one(() => dcall(c, c.content + "/2/files/download", { headers: { "Dropbox-API-Arg": GXr().dbxArg({ path: c.folder + "/.trellis-ping" }) } })); // 409 not_found: reached and signed in
    D.test = { api, content }; refresh(); return D.test;
  }
  /* Owner decision 7: what Trellis keeps in Dropbox is readable there unless sync encryption is on. While Dropbox sync is on
     and encryption off: a hint in this section, and once (device meta dbxEncTip) a suggestion; both open the encryption
     setting (Settings → Sync, #pxEnc). Nothing is forced. */
  const encOff = () => { try { return dbxActive() && !SyncEnc.state().on; } catch (e) { return false; } };
  const hint = () => OT("dbxEncHint", "Sync encryption is off, so Dropbox can read the tasks Trellis keeps there.");
  const encGo = () => `<button type="button" class="btn sm primary" data-act="w13c" data-op="dbxEncOpen">${esc(OT("dbxEncGo", "Turn on sync encryption"))}</button>`;
  /** Close any modal, open Settings → Sync and scroll to and focus the encryption passphrase field. */
  function dbxEncOpen() {
    if (!document.getElementById("modalWrap").hidden) closeModal();
    go("settings/sync");
    setTimeout(() => { const el = document.getElementById("pxEnc"); if (!el) return; el.scrollIntoView({ block: "center" }); const i = el.querySelector("input"); if (i) i.focus(); }, 300);
  }
  /** Once per device, while sync encryption is off for Dropbox, offer to turn it on in a modal (not over another modal
   * or the app lock). Returns whether it showed. */
  function dbxEncTip() {
    if (!encOff()) return false;
    const m = TrellisStorage.meta; const mw = document.getElementById("modalWrap");
    if (m.get("dbxEncTip", null) || !mw || !mw.hidden || document.documentElement.hasAttribute("data-lk")) return false;
    m.set("dbxEncTip", Date.now());
    openModal(`<h2>${esc(OT("dbxEncGo", "Turn on sync encryption"))}</h2><p class="sub">${esc(hint())}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(OT("dbxEncLater", "Not now"))}</button>${encGo()}</div>`);
    return true;
  }
  /** The Dropbox part of Settings → Sync: the folder note, the encryption hint, Test connection with its results and
   * any attachment upload error. */
  function dbxHTML() {
    const t = D.test; const line = (label, host, r) => `<li data-w13c-test="${host}">${esc(label)} (${esc(host)}): <b>${esc(r ? r : OT("works", "works"))}</b></li>`;
    return W13C_NOTE() + (encOff() ? `<div class="callout gx-note w13c-enc" data-w13c-enc><p>${esc(hint())}</p>${encGo()}</div>` : "") + `<div class="fl-inline"><button type="button" class="btn sm" data-act="w13c" data-op="dbxTest" ${t && t.busy ? "disabled" : ""}>${esc(OT("dbxTest", "Test connection"))}</button></div>`
      + (t && !t.busy ? `<ul class="gx-note w13c-test">${line(OT("dbxApi", "Dropbox API"), "api", t.api)}${line(OT("dbxFiles", "Dropbox file transfers"), "content", t.content)}</ul>` : "")
      + (D.attErr ? `<p class="px-msg err gx-note">${esc(D.attErr)}</p>` : "");
  }
  /** The note explaining the one-file-per-device layout in the Dropbox folder "Trellis Sync". */
  const W13C_NOTE = () => `<p class="muted gx-note">${esc(OT("dbxNote", "Trellis keeps one file per device in the Dropbox folder “Trellis Sync” (Apps → your app → Trellis Sync with an app-folder key, which is all it needs) and files over 5 MB in its “attachments” folder."))}</p>`;
  /** Sign out (Wave 13 E3): the tokens are already cleared here; tell Dropbox to revoke them too (POST /2/auth/token/revoke on
      the API host). An expired access token, or a 401, is refreshed once first. Never touches files. A failed revoke shows a
      notice. a: the account as it was before sign-out; f: fetch. → true when Dropbox revoked it. */
  async function dbxRevoke(a, f) {
    const c = dbxCtx({ fetch: f, acct: a }); let tok = a.accessToken, fresh = false;
    const renew = async () => { fresh = true; tok = (await GXr().refreshToken(c.f, "dropbox", { clientId: a.clientId, refreshToken: a.refreshToken, tokenUrl: a.tokenUrl })).accessToken; };
    const can = () => !fresh && a.refreshToken && a.clientId;
    const post = () => c.f(c.api + "/2/auth/token/revoke", { method: "POST", headers: { Authorization: "Bearer " + tok } });
    try {
      if ((!tok || (a.expiresAt && a.expiresAt - Date.now() < 60000)) && can()) await renew();
      let r = await post(); if (r.status === 401 && can()) { await renew(); r = await post(); }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return true;
    } catch (e) { toast(LX("w13e.dbxRevokeFail", "Signed out here. Dropbox could not be reached to revoke access; you can revoke Trellis in your Dropbox account settings.")); return false; }
  }
  /** After the first sign-in: sync at once; on success Dropbox becomes the provider with automatic sync on. */
  async function dbxFirstRun() {
    const m = TrellisStorage.meta; const prev = (m.get("sync", {}) || {}).provider || null;
    try { await syncNow("dropbox"); m.patch("sync", { provider: "dropbox", auto: true }); toast(OT("dbxFirstOk", "Dropbox is connected and synced. Automatic sync is on.")); dbxEncTip(); }
    catch (e) { m.patch("sync", { provider: prev }); toast(OT("dbxFirstFail", "Signed in to Dropbox, but the first sync failed: {msg} Your previous sync choice is kept.", { msg: errMsg(reauth(e)) })); }
    refresh();
  }

  const api = { dbx: D, dbxCtx, patient, putAtt, getAtt, listAtt, uploadPending, purgeUnused, dbxSync, download, dbxDrawer, dbxTest, dbxRevoke, dbxHTML, dbxMsg: dbxHTML, dbxFirstRun, dbxEncOpen, dbxEncTip };
  if (W.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api); // the lazy w13c modules merge into W13CM
  try { module.exports = api; } catch (e) { /* browser */ }
})();
