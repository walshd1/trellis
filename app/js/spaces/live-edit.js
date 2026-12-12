/* Trellis shared spaces, live co-editing of one block (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7; CONTRACT.md
 * "Open editors"). Prefix none (global TrellisLiveEdit). Loaded on demand by js/spaces/live.js, after lib/seq-text.js, so only
 * devices that are members of a space pay for it.
 *
 * Two or three people typing in the same paragraph of a shared-space page (or task notes) at once all keep their text:
 * each block being typed in gets a LIVE SESSION, a lib/seq-text.js document every member's device builds the same way.
 *   - Key: (record, field, segment, block "o<ordinal>", base = hash of the block's text before the first edit). Two people
 *     who start typing in the same paragraph at the same moment from the same text land in the same session.
 *   - Local typing (any change of a block's text: AFE change hook, js/notes/editor.js) is diffed against the session's
 *     text (common prefix and suffix) and becomes insert / delete ops, sent over the live channel (POST /v1/live
 *     {kind: "op", …}, one batch per 50 ms at most, retried until the server takes it; q counts the messages).
 *   - Remote ops are applied to the session's document and then to the block's DOM text (only its own text nodes, so
 *     marks and atoms stay), keeping the local caret through RelPos. The editor then saves as after any change, so every
 *     member's save carries the same converged text and the per-block merge loses nothing (js/sync/edit-merge.js; a synced
 *     save that is a moment older than the session does not replace the block while the session runs: AFE keep hook).
 *   - Joining late (an op for a session this device does not have, or a gap in q): the device first looks for the block
 *     whose text hashes to the base (it saw no change yet); else it asks the others ({kind: "sync", want: true}); one of
 *     them answers with the session's snapshot in pieces (to this member and tab only), and the device takes its own copy
 *     of the block in with TrellisSeqText.joinMerge, which never drops a character (text it has that the session lacks
 *     is typed into the session). No answer: the block stays on the normal save path (the committed text).
 *   - Two sessions for one block (someone typed from an older copy: their bases differ): every device orders the two by
 *     key; the device whose session comes second gives way: it asks for the first one's state, carries its own typing and
 *     the block's base text over with joinMerge, and continues in the first session. Nothing is silently dropped.
 *   - A session ends 6 s after its last op (or past the seq-text limits, or when its block is replaced by another kind of
 *     block); the block is then just saved normally, and a stored change held back for it is shown (EditMerge.refresh). When
 *     no editor shows the record for a moment (it is drawn anew, or the member stepped away), the session waits for it and
 *     takes its block back when it is shown again, so the block shows the session's text, not an older stored copy.
 * Where it applies: page bodies and task notes in a shared space whose live stream is up, for members with the editor
 * role (the server refuses ops from viewers and commenters), in paragraphs, headings and list items (code blocks, tables
 * and embeds keep the per-block merge). Personal workspaces never load this file. End-to-end encrypted spaces (step S8):
 * js/spaces/live.js seals every op and sync message with a key derived from the space key and signs it (js/spaces/spaces-e2e.js
 * sealLive); members take one only from a roster editor. Read-only editors (viewers) do not apply ops; they see the text
 * when it is saved and synced.
 * Known limits: structure edits (Enter splitting a paragraph, merging two, turning a paragraph into a list) travel through
 * the save path, a second or so later; undo inside a co-edited block does not take characters back while the session
 * runs (the session keeps everyone's text); concurrent inline-formatting changes keep the per-block merge.
 *
 *   TrellisLiveEdit = {sessions(), session(el), test} */
"use strict";
const TrellisLiveEdit = (() => {
  const W = window;
  const LV = typeof TrellisLive === "object" ? TrellisLive : null;
  const SQ = typeof TrellisSeqText === "object" ? TrellisSeqText : null;
  const SPX = typeof TrellisSpaces === "object" ? TrellisSpaces : null;
  const A = W.AFE;
  if (!LV || !SQ || !SPX || !A || !(A.registerLive instanceof Function) || !(A.state instanceof Function)) return null;
  const CF = typeof TrellisCrdtFields === "object" ? TrellisCrdtFields : null;
  const IDLE_MS = 6000, FLUSH_MS = 50, ASK_MS = 3000, STALE_MS = 4000, SEND_MS = 15000, OFFLINE_MS = 60000, MAX_SESSIONS = 64, MAX_LOG = 5000, MAX_MSG = 3300, PIECE_BYTES = 3000, MAX_PIECES = 64;
  const EL_RE = /^(P|H[1-6]|LI)$/, BASE_RE = /^[0-9a-z]{1,64}$/, BLOCK_RE = /^o\d{1,5}$/, NONCE_RE = /^[a-z0-9]{1,16}$/, ZW = /​/g;
  const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const hash = s => (CF && CF.hash instanceof Function ? CF.hash(s) : fnv(s));
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const now = () => Date.now();
  const rnd = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "") || "x";
  const T = { sessions: new Map(), byEl: new Map(), pre: new WeakMap(), asm: new Map(), applying: false, composing: null, siteSeq: 0, sent: 0, recv: 0, adopted: 0, yielded: 0, snapshots: 0, drops: {}, test: {} };

  /* ======================================================================
     1. BLOCK TEXT (the block's own text nodes: no nested list items, no atoms, no zero-width spaces)
     ====================================================================== */
  function eligible(ed, el) {
    if (!el || el.nodeType !== 1 || !EL_RE.test(el.tagName) || !ed.contains(el) || el === ed) return false;
    for (let x = el; x && x !== ed; x = x.parentElement) { if (x.getAttribute("contenteditable") === "false" || /^(PRE|TABLE|CODE)$/.test(x.tagName)) return false; }
    return true;
  }
  /** The block's own text nodes, leaving out text inside non-editable atoms (contenteditable=false). */
  function tnodes(ed, el) {
    return LV.textNodes(ed, el).filter(n => { for (let x = n.parentElement; x && x !== el; x = x.parentElement) if (x.getAttribute && x.getAttribute("contenteditable") === "false") return false; return true; });
  }
  const vis = v => v.replace(ZW, "");
  const textOf = (ed, el) => tnodes(ed, el).map(n => vis(n.nodeValue)).join("");
  /** The raw index in v after k visible characters. */
  const rawAt = (v, k) => { let c = 0, i = 0; while (i < v.length && c < k) { if (v.charCodeAt(i) !== 0x200b) c++; i++; } return i; };
  /** A DOM point → its text offset in the block (or -1 outside it). */
  function offsetOf(ed, el, node, off) {
    if (!node || !el.contains(node)) return -1;
    const r = W.document.createRange(); try { r.setStart(node, off); } catch (e) { return -1; } r.collapse(true);
    let o = 0;
    for (const t of tnodes(ed, el)) {
      if (t === node) { o += vis(t.nodeValue.slice(0, off)).length; return o; }
      if (r.comparePoint(t, t.nodeValue.length) <= 0) o += vis(t.nodeValue).length; else break;
    }
    return o;
  }
  /** The list nested directly in a block (a list item's sub-list), if any: the block's own text ends before it. */
  const nestedList = el => [...el.childNodes].find(n => n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName));
  /** A text offset in the block → a DOM point {node, offset}. */
  function pointAt(ed, el, off) {
    let left = off; const ns = tnodes(ed, el);
    for (const t of ns) { const len = vis(t.nodeValue).length; if (left <= len) return { node: t, offset: rawAt(t.nodeValue, left) }; left -= len; }
    if (ns.length) { const t = ns[ns.length - 1]; return { node: t, offset: t.nodeValue.length }; }
    const list = nestedList(el);
    return { node: el, offset: list ? [...el.childNodes].indexOf(list) : el.childNodes.length };
  }
  /** Replace del characters at text offset pos of the block by ins, in its own text nodes (marks around them stay). */
  function domEdit(ed, el, pos, del, ins) {
    if (del > 0) {
      let acc = 0;
      for (const t of tnodes(ed, el)) {
        const v = t.nodeValue, len = vis(v).length, a = acc; acc += len;
        const s0 = Math.max(a, pos) - a, e0 = Math.min(a + len, pos + del) - a;
        if (e0 > s0) t.nodeValue = v.slice(0, rawAt(v, s0)) + v.slice(rawAt(v, e0));
      }
      tnodes(ed, el).forEach(t => { if (!t.nodeValue.length) t.remove(); });
    }
    if (ins) {
      const ns = tnodes(ed, el); let acc = 0, done = false;
      for (const t of ns) { const len = vis(t.nodeValue).length; if (pos <= acc + len) { const k = rawAt(t.nodeValue, pos - acc); t.nodeValue = t.nodeValue.slice(0, k) + ins + t.nodeValue.slice(k); done = true; break; } acc += len; }
      if (!done && ns.length) { const t = ns[ns.length - 1]; t.nodeValue += ins; done = true; }
      if (!done) { // an empty block: its placeholder <br> gives way to the text
        const tn = W.document.createTextNode(ins); const list = nestedList(el);
        [...el.childNodes].forEach(n => { if (n.nodeName === "BR" && (!list || n.compareDocumentPosition(list) & 4)) n.remove(); });
        el.insertBefore(tn, list || null);
      }
    }
    if (!textOf(ed, el).length && !el.querySelector("br")) el.insertBefore(W.document.createElement("br"), nestedList(el) || null);
  }

  /* ======================================================================
     2. SESSIONS
     ====================================================================== */
  const keyOf = (ws, rec, field, seg, block, base) => [ws, rec.coll, rec.id, field, seg, block, base].join("|");
  const sameBlock = (a, b) => a.ws === b.ws && a.rec.coll === b.rec.coll && a.rec.id === b.rec.id && a.field === b.field && a.seg === b.seg;
  /** Of two sessions for one block, the one every device keeps (the other gives way). */
  const first = (a, b) => (a.base + "|" + a.block < b.base + "|" + b.block ? a : b);
  function newSite() { T.siteSeq++; return ("s" + LV.TAB.slice(0, 8) + T.siteSeq.toString(36)).slice(0, 16); }
  /** Create a live session for block of record c (ws, rec, field, seg) from base, dropping the oldest unbound session
   * when MAX_SESSIONS are open (null when all are bound). */
  function newSession(c, block, base) {
    if (T.sessions.size >= MAX_SESSIONS) { const old = [...T.sessions.values()].filter(x => !x.el).sort((a, b) => a.at - b.at)[0]; if (!old) return null; drop(old, "full"); }
    const S = { key: keyOf(c.ws, c.rec, c.field, c.seg, block, base), ws: c.ws, rec: c.rec, field: c.field, seg: c.seg, block, base, ord: +block.slice(1), site: newSite(), doc: null, el: null, ed: null, tag: null, out: [], outAt: 0, log: [], q: 0, seen: new Map(), at: now(), askAt: 0, sending: false, sentAt: 0, retryAt: 0 };
    T.sessions.set(S.key, S); return S;
  }
  /** Attach session S to block element el of editor ed (and index it by element). */
  function bind(S, ed, el) {
    if (S.el && T.byEl.get(S.el) === S) T.byEl.delete(S.el);
    S.ed = ed; S.el = el; S.tag = el.tagName; S.ord = LV.blocks(ed).indexOf(el); T.byEl.set(el, S);
  }
  /** End session S (why: full, stale, yield …); when it had a block, ask EditMerge to show a stored change held back
   * for it. */
  function drop(S, why) {
    if (T.sessions.get(S.key) === S) T.sessions.delete(S.key);
    const had = !!S.el; if (S.el && T.byEl.get(S.el) === S) T.byEl.delete(S.el);
    S.el = null; S.dropped = why; T.drops[why] = (T.drops[why] || 0) + 1;
    // the block is on the normal save path again: a stored change held back for it can be shown now
    if (had && why !== "yield" && typeof EditMerge === "object" && EditMerge.refresh instanceof Function) setTimeout(() => { try { EditMerge.refresh(S.rec.coll, S.rec.id); } catch (e) { console.error(e); } }, 0);
  }
  function log(S, ops) { S.log.push(...ops); if (S.log.length > MAX_LOG) { drop(S, "full"); return false; } return true; }
  /** The record, field and segment an editor shows, when live co-editing applies to it. */
  function ctxFor(ed) {
    if (!ed || !ed.isContentEditable) return null;
    const c = LV.ctxOf(ed); if (!c) return null;
    const r = Store.get(c.rec.coll, c.rec.id); const ws = r && r.workspaceId;
    const sp = ws && SPX.get(ws);
    if (!sp || sp.status !== "active" || !LV.isLive(ws) || !SPX.canEdit(ws)) return null; // (e2e spaces: js/spaces/live.js seals and signs ops, step S8)
    return { ws, rec: c.rec, field: c.field, seg: c.seg };
  }
  /** The editable editors that show a session's record, field and segment. */
  const editorsOf = S => LV.editorsFor({ rec: S.rec, seg: S.seg }).filter(ed => ed.isContentEditable && A.state(ed) && (() => { const c = LV.ctxOf(ed); return c && c.field === S.field; })());

  /* ---------- the DOM side: write the session's text into its block, keeping the caret ---------- */
  function caretOffsets(S) {
    const s = W.getSelection ? W.getSelection() : null; if (!s || !s.rangeCount || !S.el.contains(s.anchorNode)) return null;
    const a = offsetOf(S.ed, S.el, s.anchorNode, s.anchorOffset); const f = S.el.contains(s.focusNode) ? offsetOf(S.ed, S.el, s.focusNode, s.focusOffset) : -1;
    return a < 0 ? null : { a, f };
  }
  /** Put the selection at text offsets a (anchor) and f (focus; same as a when negative) inside the session's block. */
  function setCaret(S, a, f) {
    const s = W.getSelection(); const pa = pointAt(S.ed, S.el, a); const pf = f >= 0 ? pointAt(S.ed, S.el, f) : pa;
    try { s.setBaseAndExtent(pa.node, pa.offset, pf.node, pf.offset); } catch (e) { /* the browser keeps its caret */ }
  }
  /** Run fn (DOM changes of the block), then let the editor record and save the change as its own (AFE.liveApplied). */
  function applying(S, fn) {
    T.applying = true;
    try { fn(); } finally { T.applying = false; }
    const st = A.state(S.ed); if (st) { T.applying = true; try { A.liveApplied(st); } finally { T.applying = false; } }
  }
  /** Show text in the session's block (a diff against what it shows; the caret moves with the text around it). */
  function render(S, text) {
    const cur = textOf(S.ed, S.el); if (cur === text) return;
    const d = SQ.diff(cur, text); const c = caretOffsets(S);
    const mv = o => (o < 0 ? o : o <= d.pos ? o : o >= d.pos + d.del ? o + d.ins.length - d.del : d.pos + d.ins.length);
    applying(S, () => { domEdit(S.ed, S.el, d.pos, d.del, d.ins); if (c) setCaret(S, mv(c.a), mv(c.f)); });
  }

  /* ---------- local typing → ops ---------- */
  function queue(S, ops) { if (!ops || !ops.length) return; if (!S.out.length) S.outAt = now(); S.out.push(...ops); S.at = now(); flushSoon(); }
  /** Ops small enough for one 4 KB message whatever the script: inserts of at most 256 characters (UTF-8 up to 4 bytes
      each), deletes of at most 64 ranges. */
  const WIRE_INSERT = 256, WIRE_RANGES = 64;
  /** Apply a local edit (delete del characters at pos, insert ins) to the session document and return the wire ops,
   * split into wire-sized pieces; null when the text would pass the size limit. */
  function localEdit(doc, pos, del, ins) {
    if (ins && doc.length() - Math.max(0, del) + ins.length > SQ.LIMITS.MAX_CHARS) return null;
    const out = [];
    if (del > 0) for (const op of doc.remove(pos, del)) for (let k = 0; k < op.d.length; k += WIRE_RANGES) out.push({ d: op.d.slice(k, k + WIRE_RANGES) });
    for (let k = 0; ins && k < ins.length; k += WIRE_INSERT) { const op = doc.insert(pos + k, ins.slice(k, k + WIRE_INSERT)); if (!op) return null; out.push(op); }
    return out;
  }
  /** Type text right after character id (null: at the start), in wire-sized inserts. */
  function typeAfter(doc, id, text) {
    const out = []; let anchor = id;
    for (let k = 0; text && k < text.length; k += WIRE_INSERT) { const op = doc.insertAfter(anchor, text.slice(k, k + WIRE_INSERT)); if (!op) break; out.push(op); anchor = [op.i[0], op.i[1] + op.x.length - 1]; }
    return out;
  }
  /** The block's text changed here: the difference becomes ops (or, when its node was replaced, it is taken in again). */
  function reconcile(S) {
    if (!S.doc || !S.el) return;
    if (!S.el.isConnected && !rebind(S)) return;
    const cur = textOf(S.ed, S.el), old = S.doc.text(); if (cur === old) return;
    const d = SQ.diff(old, cur); const ops = localEdit(S.doc, d.pos, d.del, d.ins);
    if (!ops) { drop(S, "full"); return; }
    if (log(S, ops)) queue(S, ops);
    S.ord = LV.blocks(S.ed).indexOf(S.el);
  }
  /** The block's node was replaced (an undo, a re-render): the node now at its place takes the session's text again; text
      only it shows is typed into the session (joinMerge: nothing is dropped). Another kind of block ends the session. */
  function rebind(S) {
    const eds = S.ed && S.ed.isConnected ? [S.ed] : editorsOf(S);
    for (const ed of eds) {
      const el = LV.blocks(ed)[S.ord];
      if (!el || el.tagName !== S.tag || !eligible(ed, el) || T.byEl.has(el)) continue;
      const r = SQ.joinMerge(S.doc, textOf(ed, el), { minShare: 0.5, chunk: WIRE_INSERT }); if (!r.ok) continue;
      bind(S, ed, el); if (log(S, r.ops)) queue(S, r.ops); render(S, S.doc.text());
      return true;
    }
    // no editor shows the record right now (the whole editor is being drawn anew): the session waits for it unbound, and is
    // bound again when it is back (onChange, the 1 s tick). Dropped here, the redrawn editor showed the stored copy, which can
    // be older than the session, and the next typing began a second session from that stale text (LE-03 under load lost
    // another member's last words). Another kind of block where it was ends the session.
    if (!eds.length) { if (S.el && T.byEl.get(S.el) === S) T.byEl.delete(S.el); S.el = null; S.ed = null; S.waitEd = S.waitEd || now(); return false; }
    drop(S, "gone"); return false;
  }
  /** Sessions of this device waiting for their editor (rebind): bound again into the editors on screen. */
  function rebindWaiting(c) { for (const S of [...T.sessions.values()]) if (!S.el && S.doc && S.waitEd && (!c || sameBlock(S, c)) && editorsOf(S).length && rebind(S)) S.waitEd = 0; }
  /** AFE change hook: an editor's content changed. */
  function onChange(st) {
    if (T.applying) return;
    const ed = st.ed; const c = ctxFor(ed); if (!c) return;
    rebindWaiting(c); // a session whose editor was drawn anew takes its block back before this change is looked at
    for (const S of [...T.sessions.values()]) if (S.ed === ed && S.el && S.doc && !(T.composing && S.el.contains(T.composing))) reconcile(S);
    const s = W.getSelection ? W.getSelection() : null;
    const el = s && s.rangeCount ? LV.blockOf(ed, s.anchorNode) : null;
    if (!el || !eligible(ed, el) || T.byEl.has(el) || (T.composing && el.contains(T.composing))) return;
    start(c, ed, el);
  }
  /** A local edit of a block no session holds yet: its session starts (or the device joins the one others started from the
      same text). */
  function start(c, ed, el) {
    const pre = T.pre.get(el), cur = textOf(ed, el); T.pre.set(el, cur);
    if (pre === undefined || pre === cur) return;
    const ord = LV.blocks(ed).indexOf(el); if (ord < 0) return;
    const base = hash(pre), block = "o" + ord;
    let S = T.sessions.get(keyOf(c.ws, c.rec, c.field, c.seg, block, base)) || [...T.sessions.values()].find(x => !x.el && x.base === base && sameBlock(x, c));
    if (S && !S.el) {
      if (!S.doc) { S.doc = SQ.create(S.site, pre); if (!S.doc) return; S.doc.applyAll(S.log); }
      bind(S, ed, el);
      // this device's edit was made on the base text: carry it over by the base's character ids, then show the session
      const d = SQ.diff(pre, cur); const ops = [];
      if (d.del > 0) { const op = { d: [["0", d.pos, d.del]] }; if (S.doc.apply(op) !== "bad") ops.push(op); }
      ops.push(...typeAfter(S.doc, d.pos > 0 ? ["0", d.pos - 1] : null, d.ins));
      if (log(S, ops)) queue(S, ops);
      render(S, S.doc.text());
    } else if (!S) {
      S = newSession(c, block, base); if (!S) return;
      S.doc = SQ.create(S.site, pre); if (!S.doc) { drop(S, "full"); return; }
      bind(S, ed, el); reconcile(S);
    }
    if (S && S.el) settle(S);
  }

  /* ---------- sending ---------- */
  const utf8 = s => { let b = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? 4 : c >= 0xdc00 && c <= 0xdfff ? 0 : 3; } return b; };
  let flushTimer = null;
  const flushSoon = () => { if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS); };
  /** Send each session's pending ops as one batch (size-limited), retrying 300 ms after a failure; stale ops drop the
   * session instead. Called at most every FLUSH_MS. */
  function flush() {
    flushTimer = null; let more = false;
    for (const S of T.sessions.values()) {
      if (!S.out.length) continue;
      // stale ops are not sent; the block is on the save path. A batch still on its way is not stale (a slow server or a busy
      // device took more than STALE_MS for one POST, and the ops queued behind it were dropped while it was still being
      // taken: the others never got them, LE-03), unless the POST itself hangs past SEND_MS
      // While the space's live stream is down the ops wait for it (up to OFFLINE_MS) instead: dropped after 4 s, the block went
      // to the save path, which keeps one device's copy of a block typed in on two devices (LE-03 under load lost "!" or
      // "(late) "); sent once the stream is back, the others take them (a gap: they ask and merge the state, joinMerge)
      // (the 4 s count again from the stream's return, or the ops would be dropped at once when it came back)
      const up = LV.isLive(S.ws); if (!up) S.downAt = now();
      if (S.sending ? now() - S.sentAt > SEND_MS : !up ? now() - S.outAt > OFFLINE_MS : now() - Math.max(S.outAt, S.downAt || 0) > STALE_MS) { drop(S, "stale"); continue; }
      if (S.sending || S.retryAt > now()) { more = true; continue; }
      const batch = []; let size = 300;
      for (const op of S.out) { const n = utf8(JSON.stringify(op)) + 1; if (batch.length && (size + n > MAX_MSG || batch.length >= 200)) break; batch.push(op); size += n; }
      S.sending = true; S.sentAt = now();
      LV.send(S.ws, { kind: "op", rec: S.rec, field: S.field, seg: S.seg, block: S.block, base: S.base, q: S.q + 1, ops: batch }).then(ok => {
        S.sending = false;
        if (ok) { S.q++; S.out.splice(0, batch.length); S.outAt = now(); T.sent++; } else S.retryAt = now() + 300;
        if (S.out.length) flushSoon();
      });
      more = more || S.out.length > batch.length;
    }
    if (more) flushSoon();
  }

  /* ======================================================================
     3. REMOTE OPS AND SYNC
     ====================================================================== */
  const validHead = d => isObj(d) && LV.MID_RE.test(d.member || "") && isObj(d.rec) && /^(tasks|pages|projects)$/.test(d.rec.coll) && LV.RID_RE.test(d.rec.id || "") && (d.field === "body" || d.field === "notes") && Number.isInteger(d.seg) && d.seg >= 0 && d.seg < 1000 && typeof d.block === "string" && BLOCK_RE.test(d.block) && typeof d.base === "string" && BASE_RE.test(d.base);
  /** An op from another member. */
  function onOp(ws, d) {
    if (!validHead(d)) return;
    const ops = SQ.validOps(d.ops); if (!ops || !ops.length) return;
    T.recv++;
    const c = { ws, rec: { coll: d.rec.coll, id: d.rec.id }, field: d.field, seg: d.seg };
    let S = T.sessions.get(keyOf(ws, c.rec, c.field, c.seg, d.block, d.base));
    if (!S) { if (!editorsOf(Object.assign({}, c)).length) return; S = newSession(c, d.block, d.base); if (!S) return; } // nothing on screen: ignored
    const who = d.member + "|" + (typeof d.tab === "string" && LV.TAB_RE.test(d.tab) ? d.tab : "t");
    const q = Number.isInteger(d.q) ? d.q : 0, prev = S.seen.get(who);
    if (q) S.seen.set(who, Math.max(prev || 0, q));
    // a message went missing (a slow stream, a reconnect), or this device came in after the sender's first message
    const gap = prev === undefined ? q > 1 : q > prev + 1;
    S.at = now();
    if (!log(S, ops)) return;
    if (S.doc) applyRemote(S, ops);
    if (!S.el) tryBind(S);
    if (gap || (S.doc && S.doc.stats().waiting)) ask(S, true); // the session's state, merged in (onSnapshot)
  }
  /** Apply remote ops to the session's document, then to its block (local typing first, so the two stay one text). */
  function applyRemote(S, ops) {
    if (S.el && T.composing && S.el.contains(T.composing)) { (S.held = S.held || []).push(...ops); return; } // after the IME
    if (S.el) reconcile(S);
    if (!S.el) { for (const op of ops) if (S.doc.apply(op) === "full") { drop(S, "full"); return; } return; }
    const c = caretOffsets(S);
    const ra = c ? S.doc.relPos(c.a, -1) : null, rf = c && c.f >= 0 ? S.doc.relPos(c.f, -1) : null;
    let changed = false;
    applying(S, () => {
      for (const op of ops) {
        const before = S.doc.text(); const res = S.doc.apply(op);
        if (res === "full") { drop(S, "full"); return; }
        const after = S.doc.text(); if (after === before) continue;
        const dd = SQ.diff(before, after); domEdit(S.ed, S.el, dd.pos, dd.del, dd.ins); changed = true;
      }
      if (changed && c) { const a = S.doc.posOf(ra), f = rf ? S.doc.posOf(rf) : -1; if (a !== null) setCaret(S, a, f === null ? -1 : f); }
    });
  }
  /** A session this device has ops for but no block yet: the block whose text is its base (or already its text). */
  function tryBind(S) {
    if (S.el) return true;
    if (now() - (S.scanAt || 0) < 400) return false; // a block that did not match a moment ago: not on every op
    S.scanAt = now();
    for (const ed of editorsOf(S)) {
      const all = LV.blocks(ed); const order = all.map((el, i) => i).sort((a, b) => Math.abs(a - S.ord) - Math.abs(b - S.ord));
      for (const i of order) {
        const el = all[i];
        if (!eligible(ed, el)) continue;
        const other = T.byEl.get(el);
        // the block is in another session of this device: two sessions for one block; the one that comes second gives way
        if (other) { if (sameBlock(other, S) && (i === S.ord || other.base === S.base) && first(S, other) === S) { giveWay(other, S); return false; } continue; }
        const txt = textOf(ed, el);
        if (!S.doc && hash(txt) === S.base) { S.doc = SQ.create(S.site, txt); if (!S.doc) return false; S.doc.applyAll(S.log); bind(S, ed, el); render(S, S.doc.text()); return true; }
        if (S.doc && (txt === S.doc.text() || hash(txt) === S.base)) { bind(S, ed, el); render(S, S.doc.text()); return true; }
      }
    }
    ask(S, false);
    return false;
  }
  /** The part [a, b) of str that the text hay does not already hold at either end: the longest start of str found in hay and
   * the longest end of what is left found in hay are taken off (a run of typing that another copy holds all but the last
   * letters of, or a saved copy that holds its first part). Long strings are left whole. */
  function uncovered(str, hay) {
    if (!str || str.length > 2000) return [0, str ? str.length : 0];
    let a = str.length; while (a > 0 && !hay.includes(str.slice(0, a))) a--;
    let b = a; while (b < str.length && !hay.includes(str.slice(b))) b++;
    return [a, b];
  }
  /**
   * The stretch of text (the block's copy, not in the session yet) that this device typed itself: {from, to} indices of text.
   * Taken only when the copy is the session's base text (its "0" characters, removed ones included) with one stretch typed
   * in at one spot (nothing of the base removed) that the session does not already hold anywhere; anything else (a copy with
   * other people's saved edits, several changes) gives an empty span and the plain line-up of joinMerge.
   */
  function ownSpan(doc, text) {
    const none = { from: 0, to: 0 };
    let base = ""; for (const r of doc.runs()) if (r.s === SQ.BASE) base += r.t;
    const d = SQ.diff(base, text); if (d.del > 0 || !d.ins) return none;
    // what the session holds of it already: a save of someone's typing that reached this device before its page opened.
    // Looked for anywhere in the session's text, not at the base position: typing before that spot (another member's, at the
    // start of the paragraph) moves it along, and the saved copy then passed for this device's own typing and was added a
    // second time (LE-03: "… far away! and keeps on running f")
    const [a, b] = uncovered(d.ins, doc.text()); if (a >= b) return none; // (only the part the session lacks is its own)
    return { from: d.pos + a, to: d.pos + b };
  }
  /** The text of session doc `mineDoc` (this device's site `site`) carried into `themDoc`, another session of the same block
   * (joinMerge ops, applied to themDoc). Only this device's typing and the block's base text are carried: the others' typing in
   * `mineDoc` is carried by its authors. */
  function carryOver(mineDoc, themDoc, site) {
    // characters this device typed and the block's base text: the others' typing in `mine` is carried by its authors
    const sites = []; mineDoc.runs().forEach(r => { if (!r.d) for (let k = 0; k < r.n; k++) sites.push(r.s); });
    // what `them` already holds of a stretch of this device's typing (a save of it became part of their base text: all of it,
    // or all but its last letters) is lined up like any other text, not carried whole: carried whole it was added a second
    // time (LE-03 under load: "Now Now (late) …", "… ok! and keeps on running far away")
    const txt = mineDoc.text(), theirs = themDoc.text(), held = new Uint8Array(sites.length);
    for (let i = 0; i < sites.length;) {
      if (sites[i] !== site) { i++; continue; }
      let j = i; while (j < sites.length && sites[j] === site) j++;
      const [a, b] = uncovered(txt.slice(i, j), theirs); held.fill(1, i, i + a); held.fill(1, i + b, j); // all but the middle part `them` lacks
      i = j;
    }
    // own: this device's typing is not in `them` (another session): never lined up letter by letter with what the others typed
    // there (round 10, FULL-PLANE bug 3), so each word arrives whole
    const res = SQ.joinMerge(themDoc, mineDoc.text(), { allow: i => sites[i] === site || sites[i] === "0", own: i => sites[i] === site && !held[i], chunk: WIRE_INSERT });
    return res;
  }
  /** This device's session `mine` comes second to `them` for the same block: carry its text over and continue in `them`. */
  function giveWay(mine, them) {
    if (!them.doc) { ask(them, true); return; }
    reconcile(mine); if (!mine.el) return;
    const res = carryOver(mine.doc, them.doc, mine.site);
    if (!res.ok) return; // too large to line up: both stay; the block's saves decide (the per-block merge)
    const ed = mine.ed, el = mine.el;
    drop(mine, "yield"); T.yielded++;
    bind(them, ed, el); if (log(them, res.ops)) queue(them, res.ops);
    render(them, them.doc.text());
  }
  /** A bound session meets the others: a session for the same block that comes first makes this one give way. */
  function settle(S) {
    for (const o of [...T.sessions.values()]) if (o !== S && !o.el && sameBlock(o, S) && o.ord === S.ord && first(o, S) === o) { giveWay(S, o); return; }
  }
  /** Ask the others for a session's state (at most every 3 s; force: a gap or a session to give way to). */
  function ask(S, force) {
    if (now() - S.askAt < ASK_MS || (!force && !editorsOf(S).length)) return;
    S.askAt = now();
    LV.send(S.ws, { kind: "sync", rec: S.rec, field: S.field, seg: S.seg, block: S.block, base: S.base, want: true });
  }
  /** Pieces of at most PIECE_BYTES (UTF-8, JSON-escaped), never splitting a surrogate pair. */
  function pieces(str) {
    const out = []; let cur = "", bytes = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i); let b = c < 0x20 ? 6 : c === 34 || c === 92 ? 2 : c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? 4 : c >= 0xdc00 && c <= 0xdfff ? 0 : 3;
      if (bytes + b > PIECE_BYTES && !(c >= 0xdc00 && c <= 0xdfff)) { out.push(cur); cur = ""; bytes = 0; }
      cur += str[i]; bytes += b;
    }
    if (cur || !out.length) out.push(cur);
    return out;
  }
  /** A sync message: a request (answered when this device holds the session) or a piece of an answer to this device. */
  function onSync(ws, d) {
    if (!validHead(d)) return;
    const key = keyOf(ws, d.rec, d.field, d.seg, d.block, d.base);
    if (d.want === true) {
      const S = T.sessions.get(key); if (!S || !S.doc || !(S.el || now() - S.at < IDLE_MS)) return;
      const tab = typeof d.tab === "string" && LV.TAB_RE.test(d.tab) ? d.tab : null;
      setTimeout(() => answer(S, d.member, tab), 20 + Math.floor(Math.random() * 150)); return;
    }
    const sp = SPX.get(ws); if (!sp || d.to !== sp.memberId || (d.toTab && d.toTab !== LV.TAB)) return;
    if (typeof d.nonce !== "string" || !NONCE_RE.test(d.nonce) || typeof d.state !== "string" || !Number.isInteger(d.parts) || !Number.isInteger(d.part) || d.parts < 1 || d.parts > MAX_PIECES || d.part < 0 || d.part >= d.parts) return;
    const ak = d.member + "|" + d.nonce + "|" + key;
    let a = T.asm.get(ak);
    if (!a) { if (T.asm.size >= 8) return; a = { parts: new Array(d.parts), got: 0, at: now(), n: d.parts }; T.asm.set(ak, a); }
    if (a.n !== d.parts || a.parts[d.part] !== undefined) return;
    a.parts[d.part] = d.state; a.got++;
    if (a.got < a.n) return;
    T.asm.delete(ak);
    const snap = SafeJSON.or(a.parts.join(""), undefined, { maxBytes: 8388608, maxDepth: 64 }); if (snap === undefined) return;
    const S = T.sessions.get(key); if (S && S.askAt) onSnapshot(S, snap);
  }
  /** Answer a late joiner (member to, tab) with the session's snapshot in pieces (up to MAX_PIECES), reconciling with
   * the block first; each piece is retried up to three times. */
  async function answer(S, to, tab) {
    if (S.answering || !S.doc) return; S.answering = true;
    try {
      if (S.el) reconcile(S);
      const ps = pieces(JSON.stringify(S.doc.snapshot())); if (ps.length > MAX_PIECES) return;
      const nonce = rnd();
      for (let i = 0; i < ps.length; i++) {
        const msg = { kind: "sync", rec: S.rec, field: S.field, seg: S.seg, block: S.block, base: S.base, to, nonce, part: i, parts: ps.length, state: ps[i] };
        if (tab) msg.toTab = tab;
        let ok = false; for (let t = 0; t < 3 && !ok; t++) { ok = await LV.send(S.ws, msg); if (!ok) await new Promise(r => setTimeout(r, 400)); }
        if (!ok) return;
      }
    } finally { S.answering = false; }
  }
  /** The session's state from another member: merged with every op this device has (a union: nothing is lost), then shown
      (its own block), given way to, or taken into the block this device shows (joinMerge). */
  function onSnapshot(S, snap) {
    if (S.el) reconcile(S);
    const D = SQ.load(S.site, snap); if (!D) return;
    D.applyAll(S.log); T.snapshots++;
    if (S.el) { S.doc = D; render(S, D.text()); return; }
    S.doc = D;
    for (const ed of editorsOf(S)) {
      const el = LV.blocks(ed)[S.ord]; if (!el || !eligible(ed, el)) continue;
      const other = T.byEl.get(el);
      if (other) { if (sameBlock(other, S) && first(S, other) === S) giveWay(other, S); return; }
      if (tryBind(S)) return;
      // the block was not in the session yet: text this device typed at one spot of the base (ownSpan) is its own and is never
      // lined up letter by letter with the others' typing there (round 10, FULL-PLANE bug 3)
      const txt = textOf(ed, el); const own = ownSpan(S.doc, txt);
      const res = SQ.joinMerge(S.doc, txt, { minShare: 0.5, chunk: WIRE_INSERT, own: i => i >= own.from && i < own.to }); if (!res.ok) return; // a different block: leave it
      bind(S, ed, el); T.adopted++;
      if (log(S, res.ops)) queue(S, res.ops);
      render(S, S.doc.text());
      return;
    }
  }

  /* ======================================================================
     4. WIRING
     ====================================================================== */
  A.registerLive({
    change: onChange,
    /** patchState leaves a block alone while a session holds it (its text is the session's). */
    keep: node => { for (const [el, S] of T.byEl) if ((el === node || node.contains(el)) && S.doc && now() - S.at < IDLE_MS) return true; return false; },
  });
  LV.onOp(onOp);
  LV.onSync(onSync);
  // the stream came back: ops may have been missed meanwhile; every session this device shows asks for the state
  // and typing made while it was down is sent (reconcile)
  LV.onHello(ws => { for (const S of [...T.sessions.values()]) if (S.ws === ws && S.el) { if (S.doc) reconcile(S); S.askAt = 0; ask(S, true); } });
  // the text of a block right before an edit, so the edit's session starts from it
  W.document.addEventListener("beforeinput", e => {
    const ed = LV.edOf(e.target); if (!ed || !ctxFor(ed)) return;
    const s = W.getSelection(); const el = s && s.rangeCount ? LV.blockOf(ed, s.anchorNode) : null;
    if (el && eligible(ed, el) && !T.byEl.has(el)) T.pre.set(el, textOf(ed, el));
  }, true);
  W.document.addEventListener("compositionstart", e => { T.composing = e.target && e.target.nodeType ? (W.getSelection().anchorNode || e.target) : null; }, true);
  W.document.addEventListener("compositionend", () => {
    T.composing = null;
    setTimeout(() => { for (const S of [...T.sessions.values()]) { if (!S.el) continue; reconcile(S); const h = S.held; S.held = null; if (h && h.length && S.doc) applyRemote(S, h); } }, 0);
  }, true);
  setInterval(() => {
    const t = now();
    rebindWaiting(null);
    for (const S of [...T.sessions.values()]) {
      // a session holding others' ops for a block this device shows but has not bound yet (its request for the session's
      // state got no answer: a lost message) asks again, at most every ASK_MS, until it binds or ends (LE-03 under load: a
      // device never joined a session and kept its own copy)
      if (!S.el && !S.waitEd && S.log.length && t - S.at < IDLE_MS) tryBind(S);
      // typing the change hook did not turn into ops (the live stream was reconnecting, so the editor was not live for a
      // moment: LE-03 lost a late joiner's last letters) is taken now, before the session can end as idle; a block whose node
      // was replaced is bound again (rebind)
      if (S.el && S.doc && !(T.composing && S.el.contains(T.composing))) reconcile(S);
      if (t - S.at > IDLE_MS && !S.out.length && !S.sending && !S.answering) drop(S, "idle");
    }
    for (const [k, a] of T.asm) if (t - a.at > 10000) T.asm.delete(k);
  }, 1000);

  const API = {
    sessions: () => [...T.sessions.values()].map(S => ({ key: S.key, block: S.block, base: S.base, bound: !!S.el, text: S.doc ? S.doc.text() : null, out: S.out.length, site: S.site })),
    session: el => { const S = T.byEl.get(el); return S ? { key: S.key, text: S.doc ? S.doc.text() : null } : null; },
    T, test: Object.assign(T.test, { ownSpan, carryOver }),
  };
  return API;
})();
