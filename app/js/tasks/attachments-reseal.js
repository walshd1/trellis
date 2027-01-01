"use strict";
/* Trellis: large files on the sync server are sealed again after the sync key changed (docs/SECURITY-MODEL.md section 5
 * "Signed key changes": "Files after a key change").
 *
 * A large attachment's server copy is sealed under a key made from the sync key of the time (js/tasks/attachments-server.js
 * blobBody; the record says which: blobEnc {v: 1, salt}). After a passphrase change the library is sealed again by the
 * next sync, but these copies stayed under the old key, readable for good by whoever knew the old passphrase and could
 * read the server's files. This pass closes that:
 *   - an attachment whose blobEnc.salt is not the salt this device writes with is sealed again under the current key
 *     (from this device's own copy of the file; else the server copy, opened with the old key while this device still
 *     holds it) and uploaded; the record then names the new copy (blob, blobEnc), which the next sync carries;
 *   - the device that attached the file does it at once; any other device only when the file is still under an old key
 *     a day after it first saw that (the attaching device may be gone), so two devices rarely do the same work;
 *   - the old copy is deleted from the server three days later, once no record of this library names it any more (page versions count as records).
 *     Three days: a device that was offline can still fetch the old copy meanwhile; if such a device brings back a
 *     record that names the old copy (its edit of the task won the merge), the file is simply sealed again.
 *   - a file the server holds in the clear, from before sync encryption was turned on (no blobEnc), is treated the same way: a
 *     large attachment, a page version in the synced history, and a voice note sent to the server by another app
 *     (/v1/attachments/capture/…), which becomes an ordinary large attachment.
 * Not covered: files in the person's Dropbox (js/sync/dropbox-files.js), which keep the form they were put there in.
 *
 * What loads it: js/sync/sync-rot.js after a sync (Hooks "sync:after"), only while a sealed copy under another salt or an
 * old copy whose time to go has come exists (its stale() reads `old` below; GRACE is repeated there, the one number this
 * file does not own alone). State: device meta `blobReseal` = {since, old: [{h, at}]}; never synced; written only when it
 * changed.
 * API: ServerFeatures.reseal = {pass(now?) → Promise<number sealed again>, state(), GRACE, WAIT}.
 * Tests: test/sync-rot.smoke.js RTS-04, test/reseal-plain.smoke.js RSP-xx.
 */
(() => {
  const HASH = /^[0-9a-f]{64}$/, CAPTURE = /^capture\/\w[\w.-]{0,99}$/; // what an old copy is called on the server
  const W = ServerFeatures, M = () => TrellisStorage.meta, DAY = 864e5, GRACE = 3 * DAY, WAIT = DAY;
  /** The saved state, checked: when a copy under an old key was first seen, and the old copies still to delete. */
  const state = () => { const o = M().get("blobReseal", null) || {}; return { since: Number(o.since) || 0, old: (Array.isArray(o.old) ? o.old : []).filter(x => x && (HASH.test(x.h) || CAPTURE.test(x.h)) && Number(x.at) > 0).slice(-500) }; };
  /** The name of a voice note's file on the server, when a is one that came through it. */
  const captureOf = a => { const m = /^\/v1\/attachments\/(.+)$/.exec(String(a.url || "")); return m && CAPTURE.test(m[1]) ? m[1] : ""; };
  /** The live records of a collection. @param {any} c @returns {any[]} */
  const live = c => Object.values(c || {}).filter(r => r && !r.deletedAt);
  /** Name the new server copy up of attachment id, called h so far, in record rid of coll → false when it changed meanwhile.
   *  @param {any} coll @param {string} rid @param {string} id @param {string} h @param {any} up */
  function putAttachment(coll, rid, id, h, up) {
    const o = coll[rid]; if (!o || !(o.attachments || []).some(y => y.id === id && (y.blob || captureOf(y)) === h)) return false;
    o.attachments = o.attachments.map(y => {
      if (y.id !== id) return y;
      const n = Object.assign({}, y, { blob: up.hash, blobEnc: up.enc }); if (!y.blob) { delete n.url; Object.assign(n, { local: "idb", device: TrellisStorage.deviceId() }); } return n;
    });
    (coll === S.tasks ? saveTask : saveProject)(o); return true;
  }
  /** The same for page version id of page pid. @param {string} pid @param {string} id @param {string} h @param {any} up */
  function putVersion(pid, id, h, up) {
    const o = S.pages[pid]; if (!o || !(o.hist || []).some(y => y.id === id && y.blob === h)) return false;
    DX.AFP().update(pid, { hist: o.hist.map(y => (y.id === id ? Object.assign({}, y, { blob: up.hash, enc: up.enc, size: up.body.size }) : y)) }); return true;
  }
  const saltOf = e => (e && e.salt) || "";
  /** Every file of a live record that the server holds, as {id, h: its name there, salt: of its key ("": in the clear), dev, name,
   *  size, type, put(up): name the new copy in the record → false when it changed meanwhile}. */
  function held() {
    const out = [];
    for (const coll of [S.tasks, S.projects]) for (const r of live(coll)) for (const a of r.attachments || []) {
      const h = a && !a.dbx ? a.blob || captureOf(a) : "";
      if (h) out.push({ id: a.id, h, salt: saltOf(a.blobEnc), dev: a.device, name: a.name, size: a.size, type: a.type, put: up => putAttachment(coll, r.id, a.id, h, up) });
    }
    for (const p of live(S.pages)) for (const v of Array.isArray(p.hist) ? p.hist : []) {
      if (v && v.blob) out.push({ id: v.id, h: v.blob, salt: saltOf(v.enc), dev: v.dev, name: "version", size: v.size, type: "application/json", put: up => putVersion(p.id, v.id, v.blob, up) });
    }
    return out;
  }
  const url = (srv, h) => srv.base + "/v1/attachments/" + (HASH.test(h) ? "blobs/" : "") + h, auth = srv => ({ Authorization: "Bearer " + srv.token });
  /** The file x (of held()): this device's copy, else the server copy opened with the key it was sealed under. */
  async function fileOf(x, srv) {
    const files = window.W7D && W7D.files, mine = files ? await files.getFile(x.id).catch(() => null) : null; if (mine) return mine;
    const c = TrellisSync.getCodec(); if (x.salt && (!c || !c.getKey(x.salt))) throw new Error("no key"); // asked before the download: without the old key the copy cannot be opened
    const r = await fetch(url(srv, x.h), { headers: auth(srv) }); if (!r.ok) throw new Error("HTTP " + r.status);
    const raw = await W.readBlobCapped(r, (Number(x.size) || 0) + 64, x.name);
    if (HASH.test(x.h)) return W.blobFile({ blob: x.h, blobEnc: x.salt ? { v: 1, salt: x.salt } : undefined, name: x.name, type: x.type }, raw);
    const b = new Blob([raw], { type: x.type }); if (files) await files.putFile(x.id, b); return b; // a voice note: kept here like any large file
  }
  const failed = new Set(); // what failed in this session and is tried again after a restart: attachment id + copy (sealing again), "del" + hash (deleting an old copy)
  let run = null;
  /** One pass (calls made while it runs get the same promise). now: the time to reckon with (tests). */
  function pass(now = Date.now()) { return run || (run = work(now).finally(() => { run = null; })); }
  /** pass() without the coalescing. */
  async function work(now) {
    const sk = W.sealKey(); if (!sk) return 0; // encryption off, or locked: nothing is sealed or deleted
    const st = state(), was = JSON.stringify(st), me = TrellisStorage.deviceId(); let n = 0;
    const stale = held().filter(x => x.salt !== sk.salt);
    if (!stale.length) st.since = 0; else if (!st.since) st.since = now;
    // what this pass can do: copies this device should seal again now (its own at once, others' after the wait; not one
    // that failed in this session), and old copies past the grace time. With neither, the server is not asked at all.
    const todo = stale.filter(x => (x.dev === me || CAPTURE.test(x.h) || now - st.since >= WAIT) && !failed.has(x.id + x.h)); // (a voice note has no device of its own)
    const put = () => { if (JSON.stringify(st) !== was) M().set("blobReseal", st); };
    const goes = x => now - x.at >= GRACE && !failed.has("del" + x.h), expired = st.old.some(goes); // (a delete that failed waits for the next session)
    let srv = null;
    if (todo.length || expired) { W._h.srvReset(); srv = await W._h.server(); } // asked afresh: a key change gave this device a new credential
    if (!srv) { put(); return 0; }
    for (const x of todo) {
      try {
        const up = await W.blobBody(await fileOf(x, srv)); if (!up || !up.enc) break; // locked meanwhile
        const r = await fetch(url(srv, up.hash), { method: "PUT", headers: Object.assign({ "Content-Type": "application/octet-stream" }, auth(srv)), body: up.body });
        if (!r.ok) throw new Error("HTTP " + r.status);
        if (!x.put(up)) continue; // changed meanwhile
        st.old.push({ h: x.h, at: now }); n++;
      } catch (e) { failed.add(x.id + x.h); W.blob.lastErr = String((e && e.message) || e); }
    }
    // old copies: deleted after the grace time, unless a record names one again (then it is in `stale` next time)
    const keep = [], all = expired ? JSON.stringify([S.tasks, S.projects, S.pages]) : "";
    for (const x of st.old) {
      if (!goes(x)) { keep.push(x); continue; }
      if (all.includes(HASH.test(x.h) ? x.h : "/v1/attachments/" + x.h)) continue; // (a voice note's record keeps the old name as its id)
      let ok = false; try { const r = await fetch(url(srv, x.h), { method: "DELETE", headers: auth(srv) }); ok = r.ok || r.status === 404; } catch (e) { /* kept */ }
      if (!ok) { keep.push(x); failed.add("del" + x.h); }
    }
    st.old = keep; put();
    if (n && S.openId) renderDrawer();
    return n;
  }
  W.reseal = { pass, state, GRACE, WAIT };
})();
