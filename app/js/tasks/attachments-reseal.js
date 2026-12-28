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
 *   - the old copy is deleted from the server three days later, once no record of this library names it any more.
 *     Three days: a device that was offline can still fetch the old copy meanwhile; if such a device brings back a
 *     record that names the old copy (its edit of the task won the merge), the file is simply sealed again.
 * Not covered: a file attached before sync encryption was turned on (a plain server copy; no blobEnc) stays as it is.
 *
 * What loads it: js/sync/sync-rot.js after a sync (Hooks "sync:after"), only while a sealed copy under another salt or an
 * old copy whose time to go has come exists (its stale() reads `old` below; GRACE is repeated there, the one number this
 * file does not own alone). State: device meta `blobReseal` = {since, old: [{h, at}]}; never synced; written only when it
 * changed.
 * API: ServerFeatures.reseal = {pass(now?) → Promise<number sealed again>, state(), GRACE, WAIT}.
 * Tests: test/sync-rot.smoke.js RTS-04.
 */
(() => {
  const W = ServerFeatures, M = () => TrellisStorage.meta, DAY = 864e5, GRACE = 3 * DAY, WAIT = DAY;
  /** The saved state, checked: when a copy under an old key was first seen, and the old copies still to delete. */
  const state = () => { const o = M().get("blobReseal", null) || {}; return { since: Number(o.since) || 0, old: (Array.isArray(o.old) ? o.old : []).filter(x => x && /^[0-9a-f]{64}$/.test(x.h) && Number(x.at) > 0).slice(-500) }; };
  /** Every live task's and project's attachment that has a sealed server copy, with how to save its owner. */
  function sealed() {
    const out = [];
    for (const [coll, save] of /** @type {any[][]} */ ([[S.tasks, saveTask], [S.projects, saveProject]])) for (const o of Object.values(coll || {})) {
      if (o && !o.deletedAt) for (const a of o.attachments || []) if (a && a.blob && a.blobEnc && typeof a.blobEnc.salt === "string") out.push({ coll, id: o.id, a, save });
    }
    return out;
  }
  const url = (srv, h) => srv.base + "/v1/attachments/blobs/" + h, auth = srv => ({ Authorization: "Bearer " + srv.token });
  /** The file of attachment a: this device's copy, else the server copy opened with the key it was sealed under. */
  async function fileOf(a, srv) {
    const files = window.W7D && W7D.files, mine = files ? await files.getFile(a.id).catch(() => null) : null; if (mine) return mine;
    const c = TrellisSync.getCodec(); if (!c || !c.getKey(a.blobEnc.salt)) throw new Error("no key"); // asked before the download: without the old key the copy cannot be opened
    const r = await fetch(url(srv, a.blob), { headers: auth(srv) }); if (!r.ok) throw new Error("HTTP " + r.status);
    return W.blobFile(a, await W.readBlobCapped(r, (Number(a.size) || 0) + 64, a.name));
  }
  const failed = new Set(); // what failed in this session and is tried again after a restart: attachment id + copy (sealing again), "del" + hash (deleting an old copy)
  let run = null;
  /** One pass (calls made while it runs get the same promise). now: the time to reckon with (tests). */
  function pass(now = Date.now()) { return run || (run = work(now).finally(() => { run = null; })); }
  /** pass() without the coalescing. */
  async function work(now) {
    const sk = W.sealKey(); if (!sk) return 0; // encryption off, or locked: nothing is sealed or deleted
    const st = state(), was = JSON.stringify(st), me = TrellisStorage.deviceId(); let n = 0;
    const stale = sealed().filter(x => x.a.blobEnc.salt !== sk.salt);
    if (!stale.length) st.since = 0; else if (!st.since) st.since = now;
    // what this pass can do: copies this device should seal again now (its own at once, others' after the wait; not one
    // that failed in this session), and old copies past the grace time. With neither, the server is not asked at all.
    const todo = stale.filter(x => (x.a.device === me || now - st.since >= WAIT) && !failed.has(x.a.id + x.a.blob));
    const put = () => { if (JSON.stringify(st) !== was) M().set("blobReseal", st); };
    const goes = x => now - x.at >= GRACE && !failed.has("del" + x.h), expired = st.old.some(goes); // (a delete that failed waits for the next session)
    let srv = null;
    if (todo.length || expired) { W._h.srvReset(); srv = await W._h.server(); } // asked afresh: a key change gave this device a new credential
    if (!srv) { put(); return 0; }
    for (const x of todo) {
      try {
        const up = await W.blobBody(await fileOf(x.a, srv)); if (!up || !up.enc) break; // locked meanwhile
        const r = await fetch(url(srv, up.hash), { method: "PUT", headers: Object.assign({ "Content-Type": "application/octet-stream" }, auth(srv)), body: up.body });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const o = x.coll[x.id]; if (!o || !(o.attachments || []).some(y => y.id === x.a.id && y.blob === x.a.blob)) continue; // changed meanwhile
        o.attachments = o.attachments.map(y => (y.id === x.a.id ? Object.assign({}, y, { blob: up.hash, blobEnc: up.enc }) : y)); x.save(o);
        st.old.push({ h: x.a.blob, at: now }); n++;
      } catch (e) { failed.add(x.a.id + x.a.blob); W.blob.lastErr = String((e && e.message) || e); }
    }
    // old copies: deleted after the grace time, unless a record names one again (then it is in `stale` next time)
    const keep = [], all = expired ? JSON.stringify([S.tasks, S.projects, S.pages]) : "";
    for (const x of st.old) {
      if (!goes(x)) { keep.push(x); continue; }
      if (all.includes(x.h)) continue;
      let ok = false; try { const r = await fetch(url(srv, x.h), { method: "DELETE", headers: auth(srv) }); ok = r.ok || r.status === 404; } catch (e) { /* kept */ }
      if (!ok) { keep.push(x); failed.add("del" + x.h); }
    }
    st.old = keep; put();
    if (n && S.openId) renderDrawer();
    return n;
  }
  W.reseal = { pass, state, GRACE, WAIT };
})();
