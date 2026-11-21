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
 *   - clock ownership: every `_clk` entry (field, item, block, order, tombstone) the server does not already hold at that
 *     clock or a newer one must name one of the writer's own HLC nodes (members[me].nodes) → 403 forged_clock (a removal
 *     the server no longer holds may name anyone when it is older than the newest write the server holds: tombstones are
 *     collected, and a device that has not applied the collection still carries them); a record
 *     whose clocks are current on the server cannot be replaced by a copy without current clocks (that would turn the
 *     per-field merge into the whole-record rule and bypass the check) → 403 forged_clock;
 *   - no encrypted envelope or sealed batch into a plain space (its content could not be checked) → 403 encrypted_not_allowed.
 * So `_clk`-derived attribution (node → member) is authoritative in plain spaces. Server-side writes (REST, comments, public
 * form answers) are the server's own and need no clock; REST creates by a member get createdBy = that member.
 *
 * The rules travel with the request (src/spaces.js authorize puts check() on the request context; src/service.js and
 * src/delta.js read it), so every write path of a member's request applies them: delta pushes, PUT /v1/data, REST.
 */
const { HttpError } = require("./http-util");
let CF = null; try { CF = require("../vendor/crdt-fields.js"); } catch (e) { CF = null; }

const COLLS = ["tasks", "projects", "pages"];
const isObj = o => !!o && typeof o === "object" && !Array.isArray(o);
const J = v => JSON.stringify(v === undefined ? null : v);
const HLC = /^[0-9a-z]{14,29}$/;
const forbidden = (msg, code, extra) => new HttpError(403, msg, Object.assign({ code }, extra || {}));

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
 * The rules for one member: {memberId, nodes: [node], settingsAllow: [key]} → {check(A, B, settingsKeys), settings(keys),
 * createdBy(), memberId}. A / B: {tasks, projects, pages} of the server's copies and of the pushed records (null / absent:
 * a purge or no copy). Throws HttpError 403 with a code; returns the number of records it checked.
 */
function createContentCheck({ memberId, nodes, settingsAllow }) {
  const mine = new Set(Array.isArray(nodes) ? nodes : []);
  const allow = new Set(Array.isArray(settingsAllow) ? settingsAllow : []);
  function settings(keys) {
    for (const k of keys || []) if (!allow.has(k)) throw forbidden(`this space does not let members change the setting ${String(k).slice(0, 40)}`, "setting_not_allowed", { key: String(k).slice(0, 40) });
  }
  /** tomb: the server's tombstone time for the id (a purged record), 0 when none. */
  function record(coll, id, a, b, tomb) {
    if (!isObj(b)) return;
    if (isObj(a) && J(a) === J(b)) return; // the server's own copy
    // createdBy: the creator's member id, for ever
    if (isObj(a) && a.createdBy !== undefined) { if (b.createdBy !== a.createdBy) throw forbidden(`${coll}/${id}: createdBy cannot change`, "created_by"); }
    else if (b.createdBy !== undefined && b.createdBy !== memberId) throw forbidden(`${coll}/${id}: createdBy must be your own member id`, "created_by");
    // clock ownership
    if (current(a) && !current(b)) throw forbidden(`${coll}/${id}: a copy without current clocks cannot replace one with them`, "forged_clock");
    const bc = isObj(b._clk) ? b._clk : null; if (!bc) return;
    const ac = isObj(a) && isObj(a._clk) ? a._clk : {};
    let newest = null; // the newest clock the server's copy holds (computed when a tombstone needs it)
    for (const k of Object.keys(bc)) {
      const v = bc[k]; if (v === ac[k]) continue;
      const h = writeClock(k, v); if (!h) continue;
      const had = writeClock(k, ac[k]); if (had && h <= had) continue; // not newer than what the server holds: the merge keeps the server's
      // an old removal the server has since collected (a device that has not applied the collection yet, or one back
      // after a long time) may name anyone; a removal newer than every write the server holds must be the pusher's
      if (v[0] === "~" && !had) { if (newest === null) { newest = ""; for (const x of Object.keys(ac)) { const c = writeClock(x, ac[x]); if (c > newest) newest = c; } } if (h <= newest) continue; }
      // a record the server purged, still live on a device that had not seen the purge: its writes up to the purge may be
      // anyone's (the merge settles purge against edit); a write after the purge must be the pusher's
      if (!isObj(a) && tomb > 0 && parseInt(h.slice(0, 9), 36) <= tomb) continue;
      if (!mine.has(nodeOf(h))) throw forbidden(`${coll}/${id}: a clock names a device that is not yours in this space`, "forged_clock", { node: nodeOf(h).slice(0, 16), key: k.slice(0, 80) });
    }
  }
  function check(A, B, settingsKeys) {
    settings(settingsKeys);
    let n = 0;
    const tombs = isObj(A && A.tombstones) ? A.tombstones : {};
    for (const c of COLLS) { const bs = isObj(B && B[c]) ? B[c] : {}; const as = isObj(A && A[c]) ? A[c] : {}; for (const id of Object.keys(bs)) { record(c, id, Object.prototype.hasOwnProperty.call(as, id) ? as[id] : null, bs[id], Object.prototype.hasOwnProperty.call(tombs, id) ? Number(tombs[id]) || 0 : 0); n++; } }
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
  return { check, settings, changedSettings, pushedSettings, memberId, refuseEncrypted: () => { throw forbidden("a plain shared space takes no encrypted data: its content is checked by the server", "encrypted_not_allowed"); } };
}

module.exports = { createContentCheck, writeClock, current };
