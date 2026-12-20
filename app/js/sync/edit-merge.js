/* Open editors and synced changes (round-3 audit fix, docs/benchmarks/FULL-PLANE.md bug 2; CONTRACT.md "Open editors").
 * Prefix none (global EditMerge). Loaded right after crdt.js.
 *
 * The bug: an editor that is open while a sync (personal multi-device sync, or a shared space's: with the live channel a
 * "changed" event syncs at once) merges another device's edit into the record kept showing its old text (the body is not
 * re-rendered while the user types in it), and its next save wrote that whole old text back: the other edit was gone on
 * every device. Here every editor that saves a whole text field (page bodies, task and project notes) registers what it
 * shows:
 *
 *   const h = EditMerge.track(coll, id, field, {value, get, set, write})
 *     value       the text the editor shows now (its base when the record is not stored yet; else the stored text)
 *     get()       the text the editor would save now
 *     set(text)   show text in the editor, block by block, keeping the caret (only blocks that differ are replaced)
 *     write(text) save text the way the editor saves (optional; default: field = text, put through the Store)
 *     alive()     false once the editor is gone (optional: the handle then closes itself)
 *   h.close()     the editor is gone; h.base: the stored text the editor's content derives from
 *
 * Two seams, both in the Store:
 *   - a local put of the record whose field equals the editor's text (the editor's save, whenever it is committed: typing
 *     saves are often placed first and written 400 ms later) while the stored text changed since the editor took it in
 *     (base): the field becomes lib/crdt-fields.js rebaseText(base, mine, stored): only the blocks the user changed are
 *     written over the stored text, the blocks others changed stay theirs. The editor is then shown the result.
 *   - a committed change of the field that is not the editor's own save (a sync's apply, another module's write): the
 *     editor takes it in (set), rebased the same way when it holds changes not stored yet, which are then saved (write).
 * Concurrent edits of the same block: the later save wins the block (per-block last writer, as the sync merge's clocks
 * decide). In a shared space with the live channel up, people typing in the same block at the same time merge character
 * by character first (step S7, js/spaces/live-edit.js: every one of them then saves the same text, so the block merge loses
 * nothing); offline concurrent edits of one block still resolve last writer wins. A whole remote edit of another block is
 * never dropped.
 * Texts the block merge cannot take (rebaseText null: over MAX_ITEMS blocks; red-team R10-04) fall back to a line merge
 * without a size cap: the one run of lines the editor changed goes into the stored text when the stored text changed only
 * other lines; when both changed the same run, both are kept (the stored text, then the editor's changed lines) and the
 * person is told (toast). The editor's text is never written over a committed change it has not taken in.
 *
 *   EditMerge = {track, rebase(base, mine, cur), open(coll, id), refresh(coll, id), test} */
"use strict";
/** @typedef {{value?: unknown, get?: () => unknown, set?: (text: string) => void, write?: (text: string) => void, alive?: (() => unknown) | null}} EditOpts */
/** @typedef {{coll: RecColl, id: string, field: string, base: string, get: () => unknown, set: (text: string) => void, write: (text: string) => void, alive: () => unknown, closed: boolean, close: () => void, shown?: string | null}} EditHandle
    alive is null when the editor gave none (gone() checks before it calls). */
const EditMerge = (() => {
  if (typeof Store !== "object" || !Store || typeof TrellisCrdtFields !== "object") return { track: () => ({ close() {}, base: "" }), rebase: /** @param {unknown} b @param {unknown} m */ (b, m) => m, open: () => 0, refresh: () => {}, test: {} };
  const CF = TrellisCrdtFields;
  const W = { test: { rebases: 0, takes: 0, conflicts: 0 } };
  /** "coll|id" → Set of handles @type {Map<string, Set<EditHandle>>} */
  const reg = new Map();
  /** @param {unknown} v */
  const str = v => (typeof v === "string" ? v : v == null ? "" : String(v));
  /** mine's changes since base on top of cur (cur when mine made none; mine when cur changed nothing). @param {unknown} base @param {unknown} mine @param {unknown} cur @returns {string} */
  function rebase(base, mine, cur) {
    const b = str(base), m = str(mine), c = str(cur);
    if (m === b || m === c) return c;
    if (c === b) return m;
    let r = null; try { r = CF.rebaseText(b, m, c); } catch (e) { r = null; }
    if (r == null) r = lineMerge(b, m, c);
    if (r == null) { r = keepBoth(b, m, c); W.test.conflicts++; conflict(); }
    return r;
  }
  /* R10-04: the fallback merge. run(B, X): the one run of B's lines X replaced (a..z in B) and the lines put there. */
  /** @param {string[]} B @param {string[]} X */
  const run = (B, X) => { const n = Math.min(B.length, X.length); let a = 0; while (a < n && B[a] === X[a]) a++; let k = 0; while (k < n - a && B[B.length - 1 - k] === X[X.length - 1 - k]) k++; return { a, z: B.length - k, ins: X.slice(a, X.length - k) }; };
  /** mine's run of changed lines put into cur when cur changed other lines only; null when both changed the same run. @param {string} b @param {string} m @param {string} c */
  function lineMerge(b, m, c) {
    const B = b.split("\n"), C = c.split("\n"), rm = run(B, m.split("\n")), rc = run(B, C);
    if (rm.a === rm.z && rc.a === rc.z && rm.a === rc.a) return null; // both added lines at the same place: which goes first is unknown
    if (rm.z <= rc.a) return C.slice(0, rm.a).concat(rm.ins, C.slice(rm.z)).join("\n");
    if (rc.z <= rm.a) return C.slice(0, C.length - (B.length - rm.a)).concat(rm.ins, B.slice(rm.z)).join("\n");
    return null;
  }
  /** Both changed the same lines: the stored text stays whole and the editor's changed lines follow it. @param {string} b @param {string} m @param {string} c */
  function keepBoth(b, m, c) { const x = run(b.split("\n"), m.split("\n")).ins.join("\n").trim(); return x ? c.replace(/\s+$/, "") + "\n\n" + x : c; }
  const CONFLICT = "This text was changed elsewhere at the same place you edited. Both versions were kept: yours follows the other.";
  function conflict() { try { toast(LX("em.conflict", CONFLICT)); } catch (e) { /* no view (unit tests) */ } }
  /** @template T, D @param {() => T} f @param {D} [d] @returns {T | D | undefined} */
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  /** The stored (committed) text of one field of a record, from Store.committed, or undefined when nothing is
   * committed. @param {RecColl} coll @param {string} id @param {string} field */
  function committedField(coll, id, field) { const j = Store.committed(coll, id); if (j === undefined) return undefined; const r = safe(() => JSON.parse(j), null); return r && typeof r === "object" ? str(r[field]) : undefined; }
  /** @param {EditHandle} h @param {string} text */
  function defaultWrite(h, text) {
    const rec = Store.get(h.coll, h.id); if (!rec) return;
    rec[h.field] = text;
    Store.put(h.coll, rec);
  }
  /** Register an open editor on coll/id/field (options: value, get, set, write, alive) and return its handle with
   * close(); its base is the committed text when there is one, so an unwritten local change is not taken for a remote
   * one. @param {RecColl} coll @param {string | number} id @param {string} field @param {EditOpts} [o] @returns {EditHandle} */
  function track(coll, id, field, o = {}) {
    const k = coll + "|" + id;
    const h = /** @type {EditHandle} */ ({ coll, id: String(id), field, base: str(o.value), get: o.get || (() => h.base), set: o.set || (() => {}), write: o.write || (t => defaultWrite(h, t)), alive: o.alive || null, closed: false });
    h.close = () => { if (h.closed) return; h.closed = true; const s = reg.get(k); if (s) { s.delete(h); if (!s.size) reg.delete(k); } };
    // the base is the stored (committed) text: a value placed but not written yet (a typing save 400 ms from its write) is
    // the editor's own change, not something it took in
    const c = committedField(coll, h.id, field); if (c !== undefined) h.base = c;
    let s = reg.get(k); if (!s) reg.set(k, (s = new Set())); s.add(h);
    return h;
  }
  /** @param {EditHandle} h */
  const gone = h => { if (!h.alive || safe(() => h.alive(), false)) return false; h.close(); return true; };
  /** @param {StoreOrigin} o */
  const LOCAL_ONLY = o => !(o === "remote" || o === "load" || o === "migrate" || o === "restore" || o === "sandbox" || o === "sync");
  /* the editor's save: rebased on the stored text when that changed since the editor took it in */
  Store.intercept((op, origins) => {
    if (!reg.size || op.kind !== "put" || !op.rec || typeof op.rec !== "object" || op.rec.id == null) return;
    const s = reg.get(op.coll + "|" + op.rec.id); if (!s || !origins.every(LOCAL_ONLY)) return;
    for (const h of [...s]) {
      if (h.closed || gone(h)) continue;
      const v = op.rec[h.field]; if (typeof v !== "string") continue;
      const cur = committedField(h.coll, h.id, h.field); if (cur === undefined || cur === h.base || cur === v) continue;
      const mine = safe(() => str(h.get()), null); if (mine !== v) continue; // not this editor's text: another module's write
      const out = rebase(h.base, v, cur); W.test.rebases++;
      op.rec[h.field] = out;
      // the editor is shown the result; its base moves on only once it shows it (else its next save is rebased again)
      if (out !== v) { h.shown = out; queueMicrotask(() => { if (h.closed) return; safe(() => h.set(out)); if (safe(() => str(h.get()), null) === out) { h.base = out; h.shown = null; } }); }
    }
  }, Store.PRIO.INTERCEPT + 3);
  /* a committed change of the field: the editor's own save moves its base; anything else is taken in */
  Store.on("change", cs => {
    if (!reg.size) return;
    cs.ops.forEach(op => {
      if (op.kind !== "put" || !op.rec || op.id == null && op.rec.id == null) return;
      const s = reg.get(op.coll + "|" + (op.id != null ? op.id : op.rec.id)); if (!s) return;
      [...s].forEach(h => {
        if (h.closed || gone(h)) return;
        const v = str(op.rec[h.field]);
        if (v === h.base) return;
        const mine = safe(() => str(h.get()), null);
        if (v === mine) { h.base = v; h.shown = null; return; }
        if (v === h.shown) return; // this editor's rebased save, not shown yet
        take(h, v);
      });
    });
  }, Store.PRIO.OBSERVE);
  /** A stored text the editor did not write: shown block by block; the editor's unsaved changes are kept and saved. An
      editor that cannot show it keeps its base, so its next save is rebased (nothing of the stored text is lost).
      @param {EditHandle} h @param {string} v */
  function take(h, v) {
    const mine = safe(() => str(h.get()), null); if (mine === null) return;
    const out = rebase(h.base, mine, v); W.test.takes++;
    if (out !== mine) safe(() => h.set(out));
    if (safe(() => str(h.get()), null) !== out) return;
    h.base = v;
    if (out !== v) { h.shown = out; queueMicrotask(() => { if (!h.closed) safe(() => h.write(out)); }); }
  }
  /** @param {RecColl} coll @param {string} id */
  const open = (coll, id) => { const s = reg.get(coll + "|" + id); return s ? s.size : 0; };
  /** Take the stored text in again (step S7, js/spaces/live-edit.js: a block's live session ended, so a stored change the editor
      held back for that block can be shown now). @param {RecColl} coll @param {string} id */
  function refresh(coll, id) {
    const s = reg.get(coll + "|" + id); if (!s) return;
    [...s].forEach(h => { if (h.closed || gone(h)) return; const c = committedField(h.coll, h.id, h.field); if (c === undefined || c === h.base) return; const mine = safe(() => str(h.get()), null); if (c === mine) { h.base = c; return; } take(h, c); });
  }
  return Object.assign(W, { track, rebase, open, refresh, lineMerge });
})();
