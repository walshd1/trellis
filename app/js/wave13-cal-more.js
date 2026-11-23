/* Wave 13 C, loaded on first use by js/wave13-cal.js (W13C.load). Global W13CM; in Node, module.exports (the pure parts:
 * outlookTasksCSV, decodeCsv, splitSpoken, the Dropbox helpers). CONTRACT.md "Wave 13 C".
 *   N1  titleFor(id) / lookupLabel(url) / retryTitles(): page titles for web addresses. Fetch path, in order: the desktop or
 *       mobile shell (TrellisPlatform.http through W10A.appPreview), the sync server (GET /v1/link-preview, SSRF-safe
 *       fetch on the server), a direct browser fetch (CORS sites only, credentials omitted, 5 s, 512 KB); none in the
 *       claude.ai artifact. Loopback, private, link-local and .local hosts are refused first (W10A.hostOk).
 *   N6  outlookTasksCSV(text, {fileName, plan, now, legacy}) → an io-extra plan; decodeCsv(bytes) (UTF-8, BOM, UTF-16).
 *   225 dbxSync(local, ctx): the Dropbox provider's sync (folder retry on 409, Retry-After on 429, reconnect message on a
 *       revoked sign-in), then this device's large files to "Trellis Sync/attachments/<id>" (sealed TRB1 with sync
 *       encryption on, upload sessions over 150 MB) and unreferenced ones removed after a day; dbxDrawer(t) downloads
 *       another device's file the first time its task is opened; dbxTest(); dbxFirstRun().
 *   29  sttHTML(), sttTranscribe(blob), splitSpoken(text): offline transcription (js/ai/stt-local.js). */
"use strict";
const W13CM = (() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const OT = (k, fb, v) => { try { return LX("w13c." + k, fb, v); } catch (e) { return String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); } };
  const refresh = () => { if (W.refreshSettings) W.refreshSettings(); };
  const IOXr = () => { try { return IOX; } catch (e) { return require("./io/importers-more.js"); } };
  const GXr = () => { try { return GX; } catch (e) { return require("./integrations/sources.js"); } };
  const errMsg = e => String((e && e.message) || e || "error").slice(0, 200);

  /* ================================================================ N1: page titles */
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

  /* ================================================================ N6: Outlook Tasks CSV */
  /* One table of the header names classic Outlook for Windows writes when it exports the Tasks folder (File → Open &
     Export → Import/Export → Export to a file → Comma Separated Values), per interface language: English, Simplified
     Chinese. Add a language by adding a name to each list (and its values to OL_VAL). */
  const OL_COLS = {
    subject: ["Subject", "主题"], notes: ["Notes", "备注"], start: ["Start Date", "开始日期"], due: ["Due Date", "截止日期"],
    completed: ["Date Completed", "完成日期"], complete: ["Complete", "% Complete", "完成", "完成率"], status: ["Status", "状态"],
    priority: ["Priority", "优先级"], categories: ["Categories", "类别"],
  };
  const OL_VAL = {
    done: ["completed", "已完成"], waiting: ["waiting on someone else", "正在等待其他人", "等待其他人"], someday: ["deferred", "已推迟", "推迟"],
    high: ["high", "高"], low: ["low", "低"], yes: ["true", "yes", "是", "100", "100%", "100.00%"],
  };
  /** CSV bytes → {text, legacy}: UTF-8 (with or without BOM) and UTF-16 LE / BE; legacy when characters didn't decode. */
  function decodeCsv(buf) {
    const b = new Uint8Array(buf); let enc = "utf-8", off = 0;
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) off = 3;
    else if (b[0] === 0xff && b[1] === 0xfe) { enc = "utf-16le"; off = 2; } else if (b[0] === 0xfe && b[1] === 0xff) { enc = "utf-16be"; off = 2; }
    else { let ev = 0, od = 0; const n = Math.min(b.length, 2000); for (let i = 0; i < n; i++) if (!b[i]) { if (i % 2) od++; else ev++; } if (od > n / 10 && od > ev * 4) enc = "utf-16le"; else if (ev > n / 10 && ev > od * 4) enc = "utf-16be"; } // no BOM: ASCII punctuation shows the byte order
    const text = new TextDecoder(enc).decode(b.subarray(off));
    return { text, legacy: text.includes("\uFFFD") };
  }
  function outlookTasksCSV(text, o = {}) {
    const K = IOXr().kit; const IMP = K.IMP; const err = msg => ({ error: msg });
    text = String(text || "").replace(/^﻿/, "");
    if (text.length > 20 * 1048576) return err(OT("olBig", "The file is larger than 20 MB."));
    const delim = IMP.detectDelimiter(text); const rows = IMP.parseCSV(text, delim).filter(r => r.some(c => String(c || "").trim()));
    if (rows.length > 50001) return err(OT("olRows", "The file has more than 50,000 rows."));
    const head = (rows[0] || []).map(h => String(h || "").trim().toLowerCase()); const idx = {};
    Object.keys(OL_COLS).forEach(k => { const i = head.findIndex(h => OL_COLS[k].some(n => n.toLowerCase() === h)); if (i >= 0) idx[k] = i; });
    if (!("subject" in idx)) return err(OT("olHeaders", "This file doesn't have the columns of an Outlook Tasks export in a language Trellis reads. Expected headers: {headers}.", { headers: Object.values(OL_COLS).map(l => l.join(" / ")).join(", ") }));
    const name = String(o.fileName || "Outlook").replace(/\.[^.]*$/, "").trim() || "Outlook";
    const p = o.plan || K.newPlan("outlook-csv"); p.src = "Outlook Tasks CSV";
    p.mapping = [["Subject", "Title"], ["Notes", "Notes"], ["Start Date / Due Date", "Start / Due"], ["Status / Complete", "Status"], ["Priority", "Priority"], ["Categories", "Tags"], ["Date Completed", "Completed"]];
    const body = rows.slice(1); const col = (r, k) => (k in idx ? String(r[idx[k]] == null ? "" : r[idx[k]]).trim() : "");
    const none = v => !v || /^(none|无|1\/1\/4501)$/i.test(v);
    const dv = []; body.forEach(r => ["start", "due", "completed"].forEach(k => { const v = col(r, k); if (!none(v)) dv.push(v); }));
    const order = IMP.detectDateFormat(dv, delim);
    const slashed = dv.filter(v => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(v));
    const d8 = v => (none(v) ? null : K.dateOf(v, { order, now: o.now, dateOnly: true }));
    if (slashed.length && !slashed.some(v => { const m = /^(\d{1,2})[/.-](\d{1,2})/.exec(v); return +m[1] > 12 || +m[2] > 12; })) p.warnings.push(OT("olAmbig", "Dates such as {sample} could be day/month or month/day. They were read as {sample} → {result}.", { sample: slashed[0], result: d8(slashed[0]) || "?" }));
    const is = (list, v) => OL_VAL[list].includes(String(v || "").toLowerCase());
    const pr = K.projectNamed(p, name); let skipped = 0, noDate = 0;
    body.forEach(r => {
      const title = col(r, "subject"); if (!title) { skipped++; return; }
      const t = K.task(p, title, { projectKey: pr.key, notes: col(r, "notes") });
      t.start = d8(col(r, "start")); t.due = d8(col(r, "due"));
      const st = col(r, "status"), pv = col(r, "priority");
      t.priority = is("high", pv) ? 3 : is("low", pv) ? 1 : 0;
      t.tags = col(r, "categories").split(/[;,；，]/).map(x => x.trim()).filter(Boolean);
      if (is("done", st) || is("yes", col(r, "complete"))) {
        t.status = "done"; const c = d8(col(r, "completed"));
        if (c) t.completedAt = new Date(+c.slice(0, 4), +c.slice(5, 7) - 1, +c.slice(8, 10), 12).getTime(); else { t.completedAt = (o.now || new Date()).getTime(); noDate++; }
      } else t.status = is("waiting", st) ? "waiting" : is("someday", st) ? "someday" : "next";
      const sig = K.fnv([t.title, t.start || "", t.due || "", t.status].join("|"));
      t.importId = "outlook-csv:" + name + ":" + sig; t.ext = { system: "outlook-csv", id: name + ":" + sig };
    });
    if (skipped) p.warnings.push(OT("olSkipped", "{count, plural, one {# row without a subject was skipped} other {# rows without a subject were skipped}}", { count: skipped }));
    if (noDate) p.warnings.push(OT("olNoDone", "{count, plural, one {# completed task has no readable completion date: today was used} other {# completed tasks have no readable completion date: today was used}}", { count: noDate }));
    if (o.legacy) p.warnings.push(OT("olLegacy", "Some characters couldn't be read. Save the file as “CSV UTF-8” (in Outlook or Excel) and import it again."));
    if (!p.tasks.length) return err(OT("olEmpty", "No tasks found in the file."));
    const out = K.finish(p); out.counts.skipped = skipped; return out;
  }
  async function readOutlook(el) {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return [];
    const d = decodeCsv(await f.arrayBuffer()); return [{ name: f.name, path: f.name, text: d.text, legacy: d.legacy }];
  }

  /* ================================================================ 225: Dropbox */
  const D = { err: {}, busy: {}, test: null, single: 150 * 1048576, chunk: 8 * 1048576, gcAgeMs: 864e5, runs: 0 };
  const DBX_ID = /^[A-Za-z0-9_-]{1,128}$/;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  async function getAtt(c, id) { return need(await dcall(c, c.content + "/2/files/download", { headers: { "Dropbox-API-Arg": GXr().dbxArg({ path: attPath(c, id) }) } })); }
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
  const recs = () => { const out = []; [["task", S.tasks], ["project", S.projects], ["page", (W.Store && Store.all("pages")) || {}]].forEach(([kind, coll]) => Object.values(coll || {}).forEach(o => { if (o) (o.attachments || []).forEach(a => { if (a) out.push({ kind, o, a }); }); })); return out; };
  function mark(kind, id, attId, up) {
    const o = (kind === "project" ? S.projects : S.tasks)[id]; if (!o) return;
    o.attachments = (o.attachments || []).map(x => { if (x.id !== attId) return x; const y = Object.assign({}, x, { blob: up.hash, dbx: 1 }); if (up.enc) y.blobEnc = up.enc; else delete y.blobEnc; return y; });
    if (kind === "project") saveProject(o); else saveTask(o);
  }
  /** This device's large files (IndexedDB, js/wave7-data.js) that Dropbox doesn't hold yet go up, sealed when sync encryption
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
  const reauth = e => (e && (e.code === "needs_reauth" || e.status === 401 || (e.status === 400 && /grant|token/i.test(String(e.message)))) ? { code: "tool_error", status: 401, message: OT("dbxReauth", "Dropbox sign-in expired or was revoked; reconnect Dropbox (Settings → Sync).") } : e);
  /** The Dropbox provider's sync: the device files (TrellisSync.runFileSync through GX.DropboxTransport), then attachments. */
  async function dbxSync(local, ctx, d = deps()) {
    const c = dbxCtx(d); D.runs++;
    const tr = GXr().DropboxTransport(Object.assign({ fetch: c.f, auth: c.auth }, d.acct && d.acct.apiBase ? { apiBase: c.api, contentBase: c.content } : {}));
    const w0 = tr.write; tr.write = async (n, t) => { try { return await w0(n, t); } catch (e) { if (!(e && e.status === 409)) throw e; await mkdir(c, c.folder); return w0(n, t); } }; // a path error: make the folder, once
    let r; try { r = await TrellisSync.runFileSync({ transport: tr, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }); } catch (e) { throw reauth(e); }
    try { D.up = await uploadPending(c); D.purged = await purgeUnused(c); } catch (e) { D.attErr = errMsg(reauth(e)); }
    return r;
  }
  const dbxActive = () => ((TrellisStorage.meta.get("sync", {}) || {}).provider === "dropbox");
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
  function dbxDrawer(t) {
    const fs = files(); const me = deviceId(); const list = ((t && t.attachments) || []).filter(a => a && a.dbx && a.local === "idb"); if (!list.length) return "";
    list.forEach(a => { if (dbxActive() && a.device !== me && fs && !fs.urls.get(a.id) && !D.busy[a.id] && !D.err[a.id]) { D.busy[a.id] = true; setTimeout(() => download(a), 0); } });
    return `<div class="w13c-dbx">${list.map(a => { const here = a.device === me || (fs && fs.urls.get(a.id)); const txt = here ? OT("dbxHere", "{name} is synced through Dropbox.", { name: a.name }) : D.busy[a.id] ? OT("dbxGetting", "Downloading {name} from Dropbox…", { name: a.name }) : D.err[a.id] ? "" : OT("dbxAway", "{name} is in Dropbox; it downloads here when this device syncs with Dropbox.", { name: a.name }); return (txt ? `<p class="muted gx-note" data-w13c-dbx="${esc(a.id)}">${esc(txt)}</p>` : "") + (D.err[a.id] ? `<p class="px-msg err gx-note" role="status">${esc(D.err[a.id])}</p>` : ""); }).join("")}</div>`;
  }
  async function dbxTest() {
    const d = deps(); if (!d) return; const c = dbxCtx(d); D.test = { busy: true }; refresh();
    const one = async fn => { try { const r = await fn(); return r.ok || r.status === 409 ? "" : "HTTP " + r.status; } catch (e) { return e && e.code === "needs_reauth" ? OT("dbxReauth", "Dropbox sign-in expired or was revoked; reconnect Dropbox (Settings → Sync).") : OT("dbxUnreach", "can't be reached from this page ({msg})", { msg: errMsg(e) }); } };
    const api = await one(() => dcall(c, c.api + "/2/users/get_current_account"));
    const content = await one(() => dcall(c, c.content + "/2/files/download", { headers: { "Dropbox-API-Arg": GXr().dbxArg({ path: c.folder + "/.trellis-ping" }) } })); // 409 not_found: reached and signed in
    D.test = { api, content }; refresh(); return D.test;
  }
  function dbxHTML() {
    const t = D.test; const line = (label, host, r) => `<li data-w13c-test="${host}">${esc(label)} (${esc(host)}): <b>${esc(r ? r : OT("works", "works"))}</b></li>`;
    return W13C_NOTE() + `<div class="fl-inline"><button type="button" class="btn sm" data-act="w13c" data-op="dbxTest" ${t && t.busy ? "disabled" : ""}>${esc(OT("dbxTest", "Test connection"))}</button></div>`
      + (t && !t.busy ? `<ul class="gx-note w13c-test">${line(OT("dbxApi", "Dropbox API"), "api", t.api)}${line(OT("dbxFiles", "Dropbox file transfers"), "content", t.content)}</ul>` : "")
      + (D.attErr ? `<p class="px-msg err gx-note">${esc(D.attErr)}</p>` : "");
  }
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
    try { await syncNow("dropbox"); m.patch("sync", { provider: "dropbox", auto: true }); toast(OT("dbxFirstOk", "Dropbox is connected and synced. Automatic sync is on.")); }
    catch (e) { m.patch("sync", { provider: prev }); toast(OT("dbxFirstFail", "Signed in to Dropbox, but the first sync failed: {msg} Your previous sync choice is kept.", { msg: errMsg(reauth(e)) })); }
    refresh();
  }

  /* ================================================================ 29: offline transcription */
  let SL = null, slP = null; const ST = { job: null, msg: "" };
  const sttLoad = () => SL ? Promise.resolve(SL) : slP || (slP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/ai/stt-local.js"; s.onload = () => ((SL = W.TrellisSttLocal || null) ? res(SL) : rej(new Error("stt"))); s.onerror = () => { slP = null; rej(new Error("stt")); }; document.head.appendChild(s); }));
  const sttSource = async () => { const own = String(lpGet("sttModelSource", "") || "").trim(); if (own) return own; const srv = W.W10D && W10D.server ? await W10D.server().catch(() => null) : null; return srv ? srv.base + "/v1/models" : ""; };
  function sttHTML() {
    if (!SL) { sttLoad().then(refresh, () => {}); return ""; }
    const sup = SL.support(); if (!sup.ok) return `<p class="px-msg err">${esc(OT("sttNo", "Not available on this device: {reason}", { reason: sup.reason }))}</p>`;
    const model = lpGet("sttLocalModel", "tiny"); const ready = lpGet("sttLocalReady", "") === model; const j = ST.job;
    return `<div class="fl-grid"><label>${esc(OT("sttModel", "Speech model"))}<select class="ctl" data-act-change="w13c" data-op="sttModel" ${j ? "disabled" : ""}>${Object.keys(SL.MODELS).map(id => `<option value="${id}" ${id === model ? "selected" : ""}>${esc(SL.MODELS[id].label)} (≈${esc(fmtSize(SL.MODELS[id].bytes))})</option>`).join("")}</select></label>
      <label>${esc(OT("sttSrc", "Model address"))}<input class="ctl" data-act-change="w13c" data-op="sttSrc" value="${esc(lpGet("sttModelSource", "") || "")}" placeholder="https://…/models" autocomplete="off" spellcheck="false"></label></div>
      <div class="fl-inline">${j ? `<progress class="io-prog" max="1000" value="${Math.round(1000 * (j.done / Math.max(1, j.total)))}"></progress><button type="button" class="btn sm" data-act="w13c" data-op="sttCancel">${esc(LX("common.cancel", "Cancel"))}</button>`
        : ready ? `<span class="chip on">${esc(OT("sttReady", "Ready offline"))}</span><button type="button" class="btn sm" data-act="w13c" data-op="sttRm">${esc(OT("sttRm", "Remove model"))}</button>`
        : `<button type="button" class="btn sm" data-act="w13c" data-op="sttDl">${esc(LX("vx.download", "Download"))}</button>`}</div>
      ${ST.msg ? `<p class="px-msg err gx-note" role="status">${esc(ST.msg)}</p>` : ""}
      <p class="muted w10a-small">${esc(OT("sttNote", "Nothing is downloaded until you press Download. Recordings are then transcribed on this device and the audio never leaves it. Without an AI provider on this computer, tasks are split with the quick-add rules."))}</p>`;
  }
  async function sttDownload() {
    const L = await sttLoad(); const model = lpGet("sttLocalModel", "tiny"); const source = await sttSource();
    if (!source) { ST.msg = OT("sttNoSrc", "Enter the address the model files are served from (or connect a Trellis Sync server)."); refresh(); return; }
    const ctl = new AbortController(); ST.job = { done: 0, total: 1, ctl }; ST.msg = ""; refresh();
    try { await L.download(model, { source, signal: ctl.signal, onProgress: (done, total) => { if (!ST.job) return; ST.job.done = done; ST.job.total = total; const pg = document.querySelector('[data-sec="w10a-voice"] progress'); if (pg) pg.value = Math.round(1000 * done / Math.max(1, total)); } }); lpSet("sttLocalReady", model); }
    catch (e) { ST.msg = ctl.signal.aborted ? "" : errMsg(e); }
    finally { ST.job = null; refresh(); scheduleRender(); }
  }
  async function sttTranscribe(blob) {
    const L = await sttLoad(); const c = W.AFA && AFA.cfg ? AFA.cfg() : {};
    return L.transcribe(blob, { model: lpGet("sttLocalModel", "tiny"), lang: c.sttLang || "" });
  }
  /** Spoken text → [{title, due}] with the quick-add rules: one task per sentence or line ("and then" splits too). */
  function splitSpoken(text) {
    return String(text || "").split(/[\n.!?;]+|,?\s+(?:and then|then)\s+/i).map(s => s.trim()).filter(Boolean).slice(0, 30).map(s => {
      let p = null; try { p = parseQuick(s); } catch (e) { p = null; }
      return { title: String((p && p.title) || s).trim().slice(0, 200), due: p && /^\d{4}-\d{2}-\d{2}/.test(p.due || "") ? p.due.slice(0, 10) : null };
    }).filter(x => x.title);
  }
  /** Ramble's "find tasks" step with offline transcription: the quick-add rules, unless the AI provider runs on this computer. */
  function rambleSplit(text) {
    let base = ""; try { base = String(AFA.cfg().baseUrl || ""); } catch (e) { base = ""; }
    let st = null; try { st = AFA.status(); } catch (e) { st = null; }
    if (st && st.ok && /^https?:\/\/(localhost|127\.|\[::1\])/i.test(base)) return null;
    return splitSpoken(text);
  }

  /* ================================================================ actions (ACT.w13c, js/wave13-cal.js) */
  const ACTS = {
    dbxTest: () => dbxTest(),
    ramble: () => { if (W.W9A && W9A.openRamble) W9A.openRamble(); },
    sttProv: el => { lpSet("sttProvider", el.value === "local" ? "local" : null); refresh(); scheduleRender(); },
    sttModel: el => { lpSet("sttLocalModel", el.value); refresh(); },
    sttSrc: el => { lpSet("sttModelSource", el.value.trim() || null); },
    sttDl: () => sttDownload(),
    sttCancel: () => { if (ST.job) ST.job.ctl.abort(); },
    sttRm: async () => { const L = await sttLoad(); await L.remove(lpGet("sttLocalModel", "tiny")); lpSet("sttLocalReady", null); refresh(); scheduleRender(); },
  };
  const act = (op, el, e) => (ACTS[op] ? ACTS[op](el, e) : undefined);

  const api = { titleFor, retryTitles, lookup, lookupLabel, outlookTasksCSV, decodeCsv, readOutlook, OL_COLS, dbx: D, dbxCtx, patient, putAtt, getAtt, listAtt, uploadPending, purgeUnused, dbxSync, download, dbxDrawer, dbxTest, dbxRevoke, dbxHTML, dbxMsg: dbxHTML, dbxFirstRun, sttHTML, sttTranscribe, sttLoad, splitSpoken, rambleSplit, act, ST };
  if (W.document) Object.assign(W, { W13CM: api });
  return api;
})();
try { module.exports = W13CM; } catch (e) { /* browser */ }
if (W13CM && typeof IOX === "object" && IOX) IOX.outlookTasksCSV = W13CM.outlookTasksCSV;
