"use strict";
/**
 * Content rules of plain (not end-to-end encrypted) shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.3, step S4; app/CONTRACT.md
 * "Shared spaces"). Node built-ins and the vendored app merge only. The role gate (src/space-authz.js) decides who may write
 * at all; this decides what an editor's write may contain. In a plain space the server is the hub and holds every genuine
 * clock, so it can check:
 *   - settings: a write may change only the synced settings keys in space.json `settingsAllow` (default contexts, tagMeta,
 *     tagOrder, tagColors, inboxSections; never syncedPlugins or workspaces) → 403 setting_not_allowed;
 *   - createdBy: a new record may carry only the writer's own member id, and a record's createdBy never changes once the
 *     server holds one → 403 created_by;
 *   - clock ownership (red team R8-01 / R8-02): nothing a clock of another member names may win the merge or land in the
 *     stored copy. Against the record's reference copy S (the stored copy, or, for a record the server purged, the copy it
 *     held then: src/space-grave.js), a pushed `_clk` entry (field, item, block, order, tombstone) that is neither S's nor
 *     one the server held and let go of with the same value (superseded, collected or purged: src/space-grave.js seen)
 *     must name one of the writer's own HLC nodes (members[me].nodes), except where the merge can settle it in S's favour:
 *     not newer than S's entry for that key; a removal for an item S holds no entry for, older than S's newest write; on a
 *     purged record, a write up to the purge. The caller merges against S (reference) and the result is checked again
 *     (verify): every entry of the merged copy that is neither S's nor one the server let go of names the writer, so an
 *     admitted entry may only lose (the item stays, or
 *     stays removed; the purged record stays purged unless the writer's own edit revives it with S's values and clocks);
 *     a value whose clock is S's equals S's (both current), and S without current clocks is taken over only by a copy
 *     whose newest clock is the writer's → 403 forged_clock. A record whose clocks are current cannot be replaced by a
 *     copy without current clocks (the whole-record rule would bypass the check) → 403 forged_clock, and such a copy may
 *     name only the writer in modifiedBy → 403 modified_by. A purge (no body, no clock) of an id the server never held, or
 *     whose last writer is another member, must come from a request naming one of the writer's nodes (delta `node`,
 *     `?delta=<node>:`) → 403 forged_clock;
 *   - no encrypted envelope or sealed batch into a plain space (its content could not be checked) → 403 encrypted_not_allowed;
 *   - scope (round 10, src/space-share.js): for a member with project roles or page shares, or below editor, every record
 *     the write changes (its merged copy differs from the server's in anything but clocks and bookkeeping: checked after the
 *     merge, so an unchanged or stale copy a device sends along passes) needs the editor rank on it, in the server's copy and
 *     in the result (a task moved out of a project it may not edit, or into one, is refused), and so does a purge of a
 *     record; synced settings need the space's editor role → 403 scope_forbidden. REST writes (src/service.js mutate) are checked on the records they changed;
 *     server-side writes a route has checked itself (comments, shared pages) set `trusted`. A record in a project hidden
     from the member (effective rank -1: role "none" or a restricted project, src/space-share.js) answers 404 not_found
     instead, so a write cannot tell a hidden record from a missing one;
 * So `_clk`-derived attribution (node → member) is authoritative in plain spaces. Server-side writes (REST, comments, public
 * form answers) are the server's own and need no clock; REST creates by a member get createdBy = that member.
 *
 * The rules travel with the request (src/spaces.js authorize puts check() on the request context; src/service.js and
 * src/delta.js read it), so every write path of a member's request applies them: delta pushes, PUT /v1/data, REST.
 */
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");
const { effRank } = require("./space-share");
let CF = null; try { CF = require("../vendor/sync-merge.js").CF || require("../vendor/crdt-fields.js"); } catch (e) { CF = null; }

const COLLS = ["tasks", "projects", "pages"];
const { isObj } = require("./obj");
const J = v => JSON.stringify(v === undefined ? null : v);
const HLC = /^[0-9a-z]{14,29}$/;
const forbidden = (msg, code, extra) => new HttpError(403, msg, Object.assign({ code }, extra || {}));

/** A lookup table of field names: a null-prototype object, so a field named like an Object.prototype member (toString,
    valueOf, constructor …) is never "in" it. */
const table = keys => Object.assign(Object.create(null), Object.fromEntries(keys.map(k => [k, 1])));
const VALUE_SKIP = table(["id", "_clk", "updatedAt", "deletedAt", "tsd", "timeSpent", "tsdAt", "workspaceId"]); // never merged by their own clock (lib/sync-merge.js CLOCK_SKIP); workspaceId: the server's (src/service.js claim)
/** The clock of the write a `_clk` entry records ("" for "@", a digest, a block nobody stamped yet, or anything else). */
function writeClock(k, v) {
  if (k === "@" || typeof v !== "string") return "";
  if (CF && CF.parseKey) { const p = CF.parseKey(k); if (p === false) return ""; if (p && p.t === "$") return ""; }
  else if (k.endsWith("$")) return "";
  if (v[0] === "~") { const m = /^~([0-9a-z]{14,29})(?:~|$)/.exec(v); return m ? m[1] : ""; } // a tombstone: the removal's clock
  const m = /^([0-9a-z]{14,29})(?:[+:]|$)/.exec(v); return m && HLC.test(m[1]) ? m[1] : ""; // field "c", item "c+evidence", block "c:hash"
}
const nodeOf = h => h.slice(13);
/** The record's clocks are current ("@" equals its updatedAt; lib/sync-merge.js clkOf). */
const current = r => isObj(r) && isObj(r._clk) && typeof r._clk["@"] === "number" && r._clk["@"] === Number(r.updatedAt);

/**
 * The fingerprint of a record's `_clk` entry k: the record, the key, the entry and the value it describes (a plain field's
 * value; an item of an id or map field, whose entry does not carry its content: the item; a tombstone, a text block
 * ("clock:hash"), a set item (keyed by its hash) or an order clock: the entry alone). A family field whose entries do not
 * describe its value merges as one value: the whole value. memo caches per-field states for one record.
 */
function fingerprint(coll, id, rec, k, memo) {
  const c = isObj(rec) && isObj(rec._clk) ? rec._clk : {}; const v = typeof c[k] === "string" ? c[k] : "";
  let val = "";
  const p = CF && CF.parseKey ? CF.parseKey(k) : null;
  if (p === null) val = J(rec[k]);
  else if (p && p.t === "." && v[0] !== "~") {
    const kind = CF.kindOf(coll, p.f);
    if (kind === "id" || kind === "map") {
      let st = memo && memo.has(p.f) ? memo.get(p.f) : undefined;
      if (st === undefined) { st = CF.state(coll, p.f, rec); if (memo) memo.set(p.f, st); }
      val = st ? (st.has(p.id) ? String(st.get(p.id).v) : "") : J(rec[p.f]);
    }
  }
  return crypto.createHash("sha256").update(coll + "/" + id + "\u0000" + k + "\u0000" + v + "\u0000" + val).digest("base64").slice(0, 22);
}
/** A record without the keys that never merge by their own clock (to compare two copies' values). */
const stripped = r => { const o = {}; for (const k of Object.keys(r).sort()) if (!VALUE_SKIP[k]) o[k] = r[k]; return o; };
/** The newest write clock of a copy's `_clk` ("" when none). */
function newestClock(r) {
  let best = ""; const c = isObj(r) && isObj(r._clk) ? r._clk : null; if (!c) return best;
  for (const k of Object.keys(c)) { const h = writeClock(k, c[k]); if (h > best) best = h; }
  return best;
}

/**
 * The rules for one member: {memberId, nodes: [node], settingsAllow: [key]} → {check(A, B, settingsKeys, ctx), verify(M),
 * reference(A), settings(keys), createdBy(), memberId}. A / B: {tasks, projects, pages, tombstones} of the server's copies
 * and of the pushed records (null / absent: a purge or no copy). ctx: {grave, node}: grave = the server's memory of a plain
 * space (src/space-grave.js: {p: {"coll/id": {r}}: its copy of a record when a tombstone took it; seen: Set of the
 * fingerprints of the entries it let go of}), node = the request's writing node (the delta request's `node`, the
 * snapshot upload's `?delta=<node>:`; null when it names none). check throws HttpError 403 with a code and returns the
 * number of records it checked; the caller then merges against reference(A) and calls verify on the merged records.
 *
 * The reference copy S of a record is the server's stored copy, or, for a record the server purged (its tombstone stands),
 * the copy it held when it purged it (grave.p). A `_clk` entry of a pushed copy that names another member's node and is
 * neither S's entry for that key nor one the server let go of with the same value (seen) is admitted only where the merge
 * can settle it in S's favour: its clock is not newer than S's entry for that key; a removal for an item S holds no entry
 * for, older than S's newest write; or, on a purged record, a write up to the purge. Anything else is refused before the
 * merge. Every record with an admitted entry or a reference copy is checked again on the merged copy (verify): each entry
 * that is neither S's nor seen must name one of the pusher's nodes, values are bound to S's clocks (bound), and a stale S
 * is taken over only with the pusher's own newest clock. So nothing a foreign clock names wins, lands in the stored copy,
 * revives a purged record or removes an item.
 */
function createContentCheck({ memberId, nodes, settingsAllow, scope = null }) {
  const mine = new Set(Array.isArray(nodes) ? nodes : []);
  const EDITOR = 3; // src/space-authz.js RANK.editor
  /** scope: {rank (the space role's), get() → the member's current grants (src/space-share.js grantsOf)}: refuse a change to
      a record this member may not edit (its rank on the record, before and after the change, below editor). */
  function scopeRecord(coll, id, a, b) {
    if (!scope || self.trusted) return;
    const g = scope.get();
    for (const r of [a, b]) if (r !== undefined && effRank(scope.rank, g, coll, id, isObj(r) ? r : null) < 0) throw new HttpError(404, `${coll}/${String(id).slice(0, 80)}: not found`, { code: "not_found" }); // hidden from this member (a restricted project): it does not exist for it
    for (const r of [a, b]) if (r !== undefined && effRank(scope.rank, g, coll, id, isObj(r) ? r : null) < EDITOR) throw forbidden(`${coll}/${String(id).slice(0, 80)}: you may not change ${coll === "projects" ? "this project" : coll === "pages" ? "this page" : "items of this project"} (your role on it is below editor)`, "scope_forbidden", { coll, id: String(id).slice(0, 80) });
  }
  const allow = new Set(Array.isArray(settingsAllow) ? settingsAllow : []);
  let pending = []; // records checked again on the merged copy (verify): {coll, id, S, admitted}
  let seen = null; // fingerprints of entries the server held and let go of (src/space-grave.js), for this check
  let refs = []; // purged records whose reference copy is the server's copy from before the purge: {coll, id, r}
  let scopeQ = []; // round 10: records a scoped member pushed, checked on the merged copy (verify): {coll, id, S}
  const SCOPE_SKIP = table(["_clk", "updatedAt", "workspaceId", "modifiedBy", "tsdAt"]);
  const scopeView = r => { const o = {}; if (isObj(r)) for (const k of Object.keys(r).sort()) if (!SCOPE_SKIP[k]) o[k] = r[k]; return J(o); };
  function settings(keys) {
    if (scope && !self.trusted && scope.rank < EDITOR && (keys || []).length) throw forbidden("changing the space's settings needs the editor role in the space", "scope_forbidden");
    for (const k of keys || []) if (!allow.has(k)) throw forbidden(`this space does not let members change the setting ${String(k).slice(0, 40)}`, "setting_not_allowed", { key: String(k).slice(0, 40) });
  }
  const forged = (coll, id, k, h, why) => forbidden(`${coll}/${id}: ${why}`, "forged_clock", { node: nodeOf(h).slice(0, 16), key: String(k).slice(0, 80) });
  /** Copy r's entry k is one the server held and let go of (superseded, collected or purged), with the same value. */
  const held = (coll, id, r, k, memo) => !!seen && seen.size > 0 && seen.has(fingerprint(coll, id, r, k, memo));
  /** tomb: the server's tombstone time for the id (a purged record), 0 when none; G: its grave.p entry. */
  function record(coll, id, a, b, tomb, G) {
    if (!isObj(b)) return;
    if (isObj(a) && J(a) === J(b)) return; // the server's own copy
    const S = isObj(a) ? a : tomb > 0 && G && isObj(G.r) ? G.r : null; // the reference copy (see above)
    if (scope && !self.trusted) scopeQ.push({ coll, id, S });
    if (S && S !== a) refs.push({ coll, id, r: S });
    // createdBy: the creator's member id, for ever
    if (isObj(S) && S.createdBy !== undefined) { if (b.createdBy !== S.createdBy) throw forbidden(`${coll}/${id}: createdBy cannot change`, "created_by"); }
    else if (b.createdBy !== undefined && b.createdBy !== memberId) throw forbidden(`${coll}/${id}: createdBy must be your own member id`, "created_by");
    // clock ownership
    if (current(S) && !current(b)) throw forbidden(`${coll}/${id}: a copy without current clocks cannot replace one with them`, "forged_clock");
    // modifiedBy ("Last edited by" where a record has no current clocks): a copy without current clocks may set only the pusher
    if (!current(b) && b.modifiedBy !== undefined && b.modifiedBy !== memberId && !(isObj(S) && b.modifiedBy === S.modifiedBy)) throw forbidden(`${coll}/${id}: modifiedBy must be your own member id`, "modified_by");
    const bc = isObj(b._clk) ? b._clk : null; if (!bc) return;
    const ac = isObj(S) && isObj(S._clk) ? S._clk : {};
    let newest = null, admitted = false; // newest: the newest clock S holds (computed when a removal needs it)
    const memo = new Map();
    for (const k of Object.keys(bc)) {
      const v = bc[k]; if (v === ac[k]) continue; // S's entry
      const h = writeClock(k, v); if (!h || mine.has(nodeOf(h))) continue;
      if (held(coll, id, b, k, memo)) continue; // the server's own earlier entry, with its value
      // another member's clock: admitted only where the merge can settle it in S's favour, then checked on the result
      const had = writeClock(k, ac[k]);
      if (had && h <= had) { admitted = true; continue; } // not newer than S's: the merge keeps S's
      // a removal S holds no entry for, older than every write S holds (a tombstone the server collected; a device that has
      // not applied the collection still carries it): it must not remove anything or stay (verify)
      if (v[0] === "~" && !had) { if (newest === null) newest = newestClock(S); if (h <= newest) { admitted = true; continue; } }
      // a record the server purged, still live on a device that had not seen the purge: its writes up to the purge may be
      // anyone's as long as the purge wins or they are the server's own (verify: the record does not come back with them)
      if (!isObj(a) && tomb > 0 && parseInt(h.slice(0, 9), 36) <= tomb) { admitted = true; continue; }
      throw forged(coll, id, k, h, "a clock names a device that is not yours in this space");
    }
    if (admitted || S) pending.push({ coll, id, S, admitted });
  }
  /**
   * A purge (a pushed tombstone newer than the server's, with no record body) carries no body and no clock: it is the
   * request's. For an id the server never held (no stored copy, no tombstone, no copy from before a purge) or whose last
   * writer is not the pusher (the node of the newest clock of the server's copy; a copy without clocks counts as another
   * member's), the request must name its writing node and that node must be one of the pusher's (ctx.node: src/app.js
   * checkNode binds it to the member, src/delta.js owner() to the device's node key) → else 403 forged_clock.
   */
  function purges(A, B, ctx) {
    const tb = isObj(B && B.tombstones) ? B.tombstones : {}; const ids = Object.keys(tb); if (!ids.length) return;
    const ta = isObj(A && A.tombstones) ? A.tombstones : {}; const gp = ctx && isObj(ctx.grave) && isObj(ctx.grave.p) ? ctx.grave.p : {};
    const node = ctx && typeof ctx.node === "string" && mine.has(ctx.node) ? ctx.node : null;
    for (const id of ids) {
      if (!(Number(tb[id]) > (Number(Object.prototype.hasOwnProperty.call(ta, id) && ta[id]) || 0))) continue; // the server's own (or an older) tombstone
      if (COLLS.some(c => isObj(B[c]) && Object.prototype.hasOwnProperty.call(B[c], id))) continue; // a record body travels: checked as a write
      if (scope) { const hc = COLLS.find(c => isObj(A && A[c]) && Object.prototype.hasOwnProperty.call(A[c], id) && isObj(A[c][id])); scopeRecord(hc || "tasks", id, hc ? A[hc][id] : null); }
      if (node) continue;
      const held = COLLS.find(c => isObj(A && A[c]) && Object.prototype.hasOwnProperty.call(A[c], id) && isObj(A[c][id]));
      const last = held ? newestClock(A[held][id]) : "";
      if (last && mine.has(nodeOf(last))) continue; // the pusher wrote the server's copy last
      const known = held || Object.prototype.hasOwnProperty.call(ta, id) || COLLS.some(c => Object.prototype.hasOwnProperty.call(gp, c + "/" + id));
      throw forbidden(`${String(id).slice(0, 80)}: a purge of ${known ? "a record another member wrote last" : "a record this space never held"} must name one of your devices (?delta=<node>:<seq>)`, "forged_clock", { id: String(id).slice(0, 80) });
    }
  }
  /** After the merge (M: {tasks, projects, pages} of the merged copies): every entry of a checked record's merged copy that
      is neither the reference copy's nor one the server let go of (seen) names one of the pusher's nodes. */
  function verify(M) {
    const q = scopeQ; scopeQ = [];
    for (const { coll, id, S } of q) { const m = isObj(M && M[coll]) ? M[coll][id] : undefined; if (m === undefined || (isObj(S) && scopeView(S) === scopeView(m))) continue; scopeRecord(coll, id, isObj(S) ? S : undefined, m); }
    const p = pending; pending = [];
    for (const { coll, id, S, admitted } of p) {
      const m = isObj(M && M[coll]) ? M[coll][id] : null; if (!isObj(m) || !isObj(m._clk)) continue; // purged or absent: nothing landed
      const sc = isObj(S) && isObj(S._clk) ? S._clk : {};
      if (current(S) && current(m)) bound(coll, id, S, m);
      // a server copy without current clocks (changed by REST since) taken over whole by the push: the merged copy's newest
      // clock (its "last edited by") must be the pusher's; an honest device only wins that way with an edit of its own
      else if (isObj(S) && !current(S) && J(stripped(S)) !== J(stripped(m))) { const h = newestClock(m); if (h && !mine.has(nodeOf(h))) throw forged(coll, id, "@", h, "a record whose server copy has no current clocks may be taken over only with an edit of your own"); }
      const memo = new Map();
      if (admitted) for (const k of Object.keys(m._clk)) {
        const v = m._clk[k]; if (v === sc[k]) continue;
        const h = writeClock(k, v); if (!h || mine.has(nodeOf(h)) || held(coll, id, m, k, memo)) continue;
        throw forged(coll, id, k, h, "a clock naming a device that is not yours would win the merge or land in the stored copy");
      }
    }
    return p.length;
  }
  /** A value is bound to its clock. In a merged copy whose clocks and the reference copy's are current (they then describe
      their values), a field, or an item of a per-item field, whose value differs from the reference copy's must carry a
      clock the reference copy does not hold (checked by the entry rules: the pusher's own). Equal clocks with different
      values merge by operation time, so without this a copy could put its own value under another member's clock, or
      change a field without stamping it and leave the record's newest clock (its "last edited by") to someone else. Text
      blocks carry their hash and set items are keyed by theirs, so a changed block or tag is a new entry anyway. */
  function bound(coll, id, S, m) {
    const sc = isObj(S._clk) ? S._clk : {};
    const refuse = (k, c) => { const h = String(c || "").split(/[+:]/)[0]; if (HLC.test(h) && mine.has(nodeOf(h))) return; throw HLC.test(h) ? forged(coll, id, k, h, "a value changed under a clock another member wrote") : forbidden(`${coll}/${id}: ${String(k).slice(0, 80)} changed without a clock of its own`, "forged_clock", { key: String(k).slice(0, 80) }); };
    for (const f of new Set(Object.keys(S).concat(Object.keys(m)))) {
      if (VALUE_SKIP[f] || (coll === "pages" && f === "blk") || J(S[f]) === J(m[f])) continue;
      const kind = CF && CF.kindOf ? CF.kindOf(coll, f) : null;
      if (kind === "log") continue; // an append-only union (no entries)
      const ss = kind ? CF.state(coll, f, S) : null, ms = ss ? CF.state(coll, f, m) : null;
      if (ss && ms) { for (const [ik, x] of ms) { const y = ss.get(ik); if (!x.tomb && y && !y.tomb && y.c === x.c && J(x.v) !== J(y.v)) refuse(f + "." + ik, x.c); } continue; }
      if (coll === "pages" && f === "body" && (S.blk || m.blk)) continue; // a page body without block entries keeps the blk block merge (lib/sync-merge.js pickPage)
      if (m._clk[f] === sc[f]) refuse(f, m._clk[f]); // else a new clock: the entry rules
    }
  }
  /** The server's side of the merge: A itself, or, when the push wrote records the server purged and still remembers, a
      copy of A whose collections also hold those records as the server held them before the purge (their tombstones stay,
      so the merge still settles purge against write; the stored copy then keeps the server's values and clocks). */
  function reference(A) {
    if (!refs.length || !isObj(A)) return A;
    const out = Object.assign({}, A);
    for (const { coll, id, r } of refs) { if (out[coll] === A[coll]) out[coll] = Object.assign({}, isObj(A[coll]) ? A[coll] : {}); if (!isObj(out[coll][id])) out[coll][id] = JSON.parse(J(r)); }
    return out;
  }
  function check(A, B, settingsKeys, ctx) {
    settings(settingsKeys);
    pending = []; refs = []; scopeQ = [];
    seen = ctx && ctx.grave && ctx.grave.seen instanceof Set ? ctx.grave.seen : null;
    let n = 0;
    const own = (o, k) => (isObj(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
    const tombs = isObj(A && A.tombstones) ? A.tombstones : {};
    const grave = ctx && isObj(ctx.grave) ? ctx.grave : {};
    for (const c of COLLS) {
      const bs = isObj(B && B[c]) ? B[c] : {}; const as = isObj(A && A[c]) ? A[c] : {};
      for (const id of Object.keys(bs)) {
        record(c, id, own(as, id), bs[id], Number(own(tombs, id)) || 0, own(grave.p, c + "/" + id)); n++;
      }
    }
    purges(A, B, ctx);
    return n;
  }
  /** The settings keys whose values differ between two settings objects (what a server-side write changed). */
  function changedSettings(before, after) {
    const a = isObj(before) ? before : {}, b = isObj(after) ? after : {};
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => J(a[k]) !== J(b[k]));
  }
  /** The settings keys an uploaded snapshot sets otherwise than the server holds them (a key it leaves out changes nothing). */
  function pushedSettings(server, incoming) {
    const a = isObj(server && server.settings) ? server.settings : {}, b = isObj(incoming && incoming.settings) ? incoming.settings : {};
    const t = isObj(incoming && incoming.settingsTombstones) ? incoming.settingsTombstones : {}, ta = isObj(server && server.settingsTombstones) ? server.settingsTombstones : {};
    return [...new Set(Object.keys(b).filter(k => J(a[k]) !== J(b[k])).concat(Object.keys(t).filter(k => J(ta[k]) !== J(t[k]))))];
  }
  /** REST writes (src/service.js mutate): before = {coll: Map(id → [JSON of the copy before, a clone of it])}, s = the
      changed snapshot. */
  function scopeWrites(before, s) {
    if (!scope || self.trusted || !before) return 0; let n = 0;
    for (const c of COLLS) {
      const was = before[c] || new Map(); const now = isObj(s && s[c]) ? s[c] : {};
      for (const id of Object.keys(now)) { const w = was.get(id); if (w && w[0] === J(now[id])) continue; scopeRecord(c, id, w ? w[1] : undefined, now[id]); n++; }
      for (const [id, w] of was) if (!Object.prototype.hasOwnProperty.call(now, id)) { scopeRecord(c, id, w[1]); n++; }
    }
    return n;
  }
  /** May this member change record coll/id (rec: its stored copy)? Attachments of a record follow it (src/app.js). */
  const canEdit = (coll, id, rec) => !scope || effRank(scope.rank, scope.get(), coll, id, isObj(rec) ? rec : null) >= EDITOR;
  /** May it change anything at all (the space's editor role, or an editor grant somewhere)? */
  const canEditSome = () => !scope || scope.rank >= EDITOR || !!(scope.get() || {}).edit;
  const self = { check, verify, reference, settings, changedSettings, pushedSettings, memberId, scoped: !!scope, scopeWrites, canEdit, canEditSome, trusted: false, refuseEncrypted: () => { throw forbidden("a plain shared space takes no encrypted data: its content is checked by the server", "encrypted_not_allowed"); } };
  return self;
}

module.exports = { createContentCheck, writeClock, current, newestClock, fingerprint };
