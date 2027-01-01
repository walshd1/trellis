"use strict";
/**
 * Who reads a library, and how much: the reading ledger and the notices made from it (docs/ASSUMED-BREACH.md stage 1;
 * docs/SECURITY-MODEL.md "Assumed breach"). A stolen secret looks like the program it was made for, so the owner is told when
 * one is made, turns up on a network it never used, takes the whole library, or reads far more than it usually does.
 *
 * Every stored secret a request presents passes store.lookupSecret: watch() registers a filter there that only notes, on the
 * request's context, which secret it was ({ns, kind, id, label}; library credentials through noteLibrary). When the answer has
 * gone out, done() counts it: per secret and day the requests, the bytes sent, the full copies and the busiest hour, and the
 * coarse networks (/24 or /48) it was used from. Counts only, never what was read. Kept DAYS days in
 * DATA_DIR/<ns>/access.json {v: 1, s: {"<kind>:<id>": {nets: {<network>: <day last used>}, days: {<day>: {n, b, f, p}},
 * told: {<notice>: <day>}}}}, written a little after a change (a crash loses at most that, and a count is not worth a write
 * for each request).
 *
 * Notices (through the device activity log, src/devices.js: the other devices' event streams, their push, the list in
 * Settings; also the audit log as "access.<notice>"):
 *   secret-made   a secret that opens the library from outside was made
 *   secret-net    a reading secret was used from a network it has not used before (not its first; at most one a day; a secret
 *                 known on ROAMING networks or more is taken as one that moves, such as a calendar service, and stays quiet)
 *   secret-copy   a full copy of the library was taken with a narrow secret or the library's own key, the first in DAYS days
 *   secret-heavy  in one hour a secret read more than config.readNoticeBytes and more than five times its busiest hour
 * At most TELL_MAX an hour for a library, so that a thief cannot flush the log with them; the audit log has them all.
 * Devices are counted but give no notice of their own: a phone changes networks all day, and a new device has one already.
 *
 * API: createAccessWatch({store, config, clock, audit, logger, tell}) → {watch(), noteLibrary(auth), done(context, bytes,
 * status), list(ns), stop(), stats()}; noteFullCopy() marks the request being handled. Loaded by: src/compose.js.
 * Tests: server/test/access-watch.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { requestContext, coarseIp, safeJsonParse } = require("./security");
const { atomicWrite } = require("./store");

const FILE = "access.json";
const READERS = new Set(["api", "mcp", "mcpkey", "calendar", "broker", "connect"]); // they can read the library
const WRITERS = new Set(["capture", "email", "hookin", "slackin", "wshook", "omniproject"]); // they can only add to it
const KINDS = [...READERS, ...WRITERS];
const LIBRARY = new Set(["setup", "recovery"]); // stored credentials with the library's own rights, counted as "library"
const DAYS = 30, DAY = 864e5, HOUR = 36e5;
const ROAMING = 5; // a secret known on this many networks moves by nature
const NETS_MAX = 32, SECRETS_MAX = 400; // kept per secret and per library (the longest unused go first)
const TELL_MAX = 10; // notices per library and hour
const SAVE_MS = 60 * 1000; // counts are written this long after the first change

/** Mark the request being handled as one that takes the whole library (src/handlers/sync.js). */
function noteFullCopy() { const c = requestContext.getStore(); if (c) c.fullCopy = true; }
const dayOf = t => new Date(t).toISOString().slice(0, 10);
const keyOf = a => a.kind + ":" + a.id;
/** An object without prototype keys from the parsed file, or an empty ledger. */
const ledgerOf = j => (j && j.v === 1 && j.s && typeof j.s === "object" && !Array.isArray(j.s) ? j : { v: 1, s: {} });
/** The busiest hour of a record before today, in bytes. */
const usualHour = (rec, today) => Math.max(0, ...Object.entries(rec.days).filter(([d]) => d !== today).map(([, d]) => d.p || 0));

/** opts: {store, config, clock, audit, logger, tell(ns, ev): records a notice and shows it on the library's devices}. */
function createAccessWatch({ store, config, clock = () => new Date(), audit = () => {}, logger = null, tell = async () => {} }) {
  const now = () => clock().getTime();
  const libs = new Map(); // ns → {doc, timer}; loaded on first use
  const hours = new Map(); // ns + secret → {h, b}: this hour's bytes
  const told = new Map(); // ns → {h, n}: this hour's notices
  const counts = { "secret-made": 0, "secret-net": 0, "secret-copy": 0, "secret-heavy": 0 };
  const fileOf = ns => path.join(store.nsDir(ns), FILE);
  const warn = (what, err) => { if (logger) logger.warn(what, { err: String((err && err.code) || err) }); };

  /** ns's ledger, read once. A missing or damaged file starts an empty one: it holds counts, nothing that lets anyone in. */
  function load(ns) {
    if (!libs.has(ns)) libs.set(ns, { timer: null, doc: fsp.readFile(fileOf(ns), "utf8").then(t => ledgerOf(safeJsonParse(t)), () => ledgerOf(null)).catch(() => ledgerOf(null)) });
    return libs.get(ns).doc;
  }
  /** Drop days past DAYS and secrets that were not used in them. */
  function prune(doc) {
    const oldest = dayOf(now() - DAYS * DAY);
    for (const [k, rec] of Object.entries(doc.s)) {
      for (const d of Object.keys(rec.days)) if (d < oldest) delete rec.days[d];
      if (!Object.keys(rec.days).length) delete doc.s[k];
    }
    const last = k => Object.keys(doc.s[k].days).sort().pop();
    const keys = Object.keys(doc.s); if (keys.length > SECRETS_MAX) keys.sort((x, y) => (last(x) < last(y) ? -1 : 1)).slice(0, keys.length - SECRETS_MAX).forEach(k => { delete doc.s[k]; });
  }
  async function save(ns) {
    const l = libs.get(ns); if (!l) return;
    clearTimeout(l.timer); l.timer = null;
    const doc = await l.doc; prune(doc);
    await atomicWrite(fileOf(ns), JSON.stringify(doc)).catch(err => warn("access ledger not saved", err));
  }
  function saveSoon(ns) { const l = libs.get(ns); if (!l.timer) { l.timer = setTimeout(() => { save(ns); }, SAVE_MS); l.timer.unref(); } }

  /** One notice: counted, audited, and told to the library's devices unless this hour's are used up. */
  async function notice(a, kind, more = {}) {
    counts[kind]++;
    audit("access." + kind, Object.assign({ ns: a.ns, target: keyOf(a), label: a.label || null }, more));
    const h = Math.floor(now() / HOUR), t = told.get(a.ns); const n = t && t.h === h ? t.n : 0;
    if (n >= TELL_MAX) return;
    told.set(a.ns, { h, n: n + 1 });
    await tell(a.ns, Object.assign({ kind, secret: a.kind, secretId: a.id, name: a.label || null }, more)).catch(err => warn("access notice not sent", err));
  }

  /** What one answered request adds to the record → the notices it gives: [[kind, fields], …]. */
  function count(rec, a, { bytes, net, full }) {
    const t = now(), today = dayOf(t), out = [];
    const once = (kind, more) => { if (rec.told[kind] !== today) { rec.told[kind] = today; out.push([kind, more]); } };
    const hk = a.ns + " " + keyOf(a), h = Math.floor(t / HOUR), was = hours.get(hk);
    const hour = was && was.h === h ? was : { h, b: 0 }; hour.b += bytes; hours.set(hk, hour);
    const usual = usualHour(rec, today);
    const copied = Object.values(rec.days).some(d => d.f > 0), known = Object.keys(rec.nets);
    const d = rec.days[today] || (rec.days[today] = { n: 0, b: 0, f: 0, p: 0 });
    d.n++; d.b += bytes; d.p = Math.max(d.p, hour.b); if (full) d.f++;
    const isNew = !!net && !known.includes(net);
    if (net) rec.nets[net] = today;
    if (isNew && known.length >= NETS_MAX) delete rec.nets[known.sort((x, y) => (rec.nets[x] < rec.nets[y] ? -1 : 1))[0]];
    if (a.kind === "device" || WRITERS.has(a.kind)) return out;
    if (isNew && known.length && known.length < ROAMING && a.kind !== "library") once("secret-net", { net });
    if (full && !copied) once("secret-copy", { net });
    if (config.readNoticeBytes > 0 && hour.b > Math.max(config.readNoticeBytes, 5 * usual)) once("secret-heavy", { net, mb: Math.round(hour.b / 1048576) });
    return out;
  }
  /** Count an answered request (src/app.js, when its response closed). c: its context; bytes: what was sent. Never throws. */
  async function done(c, bytes, status) {
    const a = c && c.access; if (!a || status >= 400) return;
    try {
      const doc = await load(a.ns), k = keyOf(a);
      const rec = Object.hasOwn(doc.s, k) ? doc.s[k] : (doc.s[k] = { nets: {}, days: {}, told: {} });
      const out = count(rec, a, { bytes, net: coarseIp(c.ip), full: !!c.fullCopy });
      saveSoon(a.ns);
      for (const [kind, more] of out) await notice(a, kind, more);
    } catch (err) { warn("access not counted", err); }
  }

  /** Note on the request which stored secret it presented; told of each new secret that opens the library from outside. */
  function watch() {
    store.secretFilter(e => {
      const c = requestContext.getStore(); if (!c) return e;
      if (KINDS.includes(e.kind) || e.kind === "device") c.access = { ns: e.ns, kind: e.kind, id: e.id, label: e.label || null };
      else if (LIBRARY.has(e.kind)) c.access = { ns: e.ns, kind: "library", id: e.kind, label: null };
      return e;
    });
    store.onSecretCreated(async (ns, kind, opts, r) => {
      if (!KINDS.includes(kind)) return;
      const c = requestContext.getStore(), by = (c && c.deviceId) || null;
      const dev = by && store.secretsOf(ns, "device").map(([, e]) => e).find(e => e.id === by);
      await notice({ ns, kind, id: r.entry.id, label: r.entry.label }, "secret-made", { by: by ? "device:" + by : null, byName: (dev && dev.label) || null });
    });
  }
  /** The library's configured token, which is no stored secret (src/auth.js noteCredential). */
  function noteLibrary(c, auth) { if (!c.access && auth.kind === "full" && auth.via !== "device") c.access = { ns: auth.ns, kind: "library", id: auth.via || "token", label: null }; }

  /** ns's secrets with what the ledger knows of each, newest first: [{kind, id, name, createdAt, expiresAt, reads, last, n, b,
   * f, nets}]: n requests, b bytes and f full copies in the last DAYS days; last: the day it was last used. */
  async function list(ns) {
    await store.loadSecrets();
    const doc = await load(ns); prune(doc);
    return KINDS.flatMap(kind => store.secretsOf(ns, kind).map(([, e]) => {
      const rec = Object.hasOwn(doc.s, kind + ":" + e.id) ? doc.s[kind + ":" + e.id] : { nets: {}, days: {} };
      const days = Object.entries(rec.days), sum = k => days.reduce((t, [, d]) => t + (d[k] || 0), 0);
      return { kind, id: e.id, name: e.label || null, createdAt: e.createdAt, expiresAt: e.expiresAt || null, reads: READERS.has(kind), last: days.map(([d]) => d).sort().pop() || null, n: sum("n"), b: sum("b"), f: sum("f"), nets: Object.keys(rec.nets).length };
    })).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  }
  /** Write what is not written yet (the server is closing). */
  function stop() { return Promise.all([...libs].filter(([, l]) => l.timer).map(([ns]) => save(ns))); }
  return { watch, noteLibrary, done, list, stop, stats: () => Object.assign({}, counts) };
}

module.exports = { createAccessWatch, noteFullCopy, READERS, WRITERS, KINDS };
