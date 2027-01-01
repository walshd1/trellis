"use strict";
/**
 * Decoys: secrets that open nothing and that no honest program uses (docs/ASSUMED-BREACH.md stage 5). Whoever tries one has
 * read something they should not have, so the owner is told at once and the address it came from can use no token for a day.
 *
 * Two sorts:
 *   the owner's   a stored secret of kind "decoy" with a label saying where it was put (an old script, a password note). It
 *                 looks like an API token. Made and listed in Settings → Sync → Devices, always marked as a decoy there.
 *   the server's  DATA_DIR/_admin-token.txt, written at start when it is missing (TRELLIS_SYNC_DECOY=0: not). Every backup
 *                 holds it, so it also catches a stolen backup. Its hash is kept in memory only.
 *
 * A presented decoy passes store.lookupSecret like any other secret; the filter here answers "unknown", so the thief sees
 * what any wrong token gets. For BLOCK_MS after that, every secret that opens a library from outside (access-watch.js KINDS) is
 * unknown from that address (an IPv6 /64). The library's devices and its own key still work from there: a decoy tried on
 * the owner's own network must not lock the owner out. The owner can let an address back in. Blocks are in memory, at most
 * BLOCKED_MAX; a restart forgets them, the notice stays.
 *
 * API: createDecoys({store, clock, accessWatch, libraries}) → {watch(), plant(dir), make(ns, label), list(ns), remove(ns, id),
 * release(ns), blocked(ip)}. Loaded by: src/compose.js; planted by src/server.js. Tests: server/test/decoy.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { requestContext, coarseIp, ipKey } = require("./security");
const { sha256, randomSecret } = require("./store");
const { KINDS } = require("./access-watch");

const DECOY_FILE = "_admin-token.txt";
const PREFIX = "tapi_"; // an API token's
const BLOCK_MS = 864e5, BLOCKED_MAX = 10000, PER_LIBRARY = 10;
const SERVER = "_server"; // the owner of the server's own decoy
const TELL_LIBRARIES = 10; // on a server with more libraries than this, only the operator is told of the server's decoy

/** libraries(): the configured libraries, told when the server's own decoy is used (the audit log and the metrics always are). */
function createDecoys({ store, clock = () => new Date(), accessWatch, libraries = () => [] }) {
  const now = () => clock().getTime();
  const blocks = new Map(); // address key → {until, ns}
  const outside = new Set(KINDS);

  /** Whether an address used a decoy in the last day. */
  function blocked(ip) {
    const k = ipKey(ip), b = blocks.get(k); if (!b) return false;
    if (b.until > now()) return true;
    blocks.delete(k); return false;
  }
  /** A decoy was presented: refuse the address, and tell, once for each address and day. */
  async function caught(e, ip) {
    if (blocked(ip)) return;
    if (blocks.size >= BLOCKED_MAX) blocks.delete(blocks.keys().next().value); // the oldest
    blocks.set(ipKey(ip), { until: now() + BLOCK_MS, ns: e.ns });
    const a = { ns: e.ns, kind: "decoy", id: e.id, label: e.label || null }, more = { net: coarseIp(ip) };
    if (e.ns !== SERVER) return accessWatch.notice(a, "secret-decoy", more);
    const all = libraries(), told = all.length <= TELL_LIBRARIES ? all : [];
    await accessWatch.notice(a, "secret-decoy", more, told);
  }
  /** Register the filter; before access-watch.js's, which would otherwise count a refused caller. */
  function watch() {
    store.secretFilter(async e => {
      const c = requestContext.getStore(), ip = c && c.ip;
      if (e.kind === "decoy") { if (ip) await caught(e, ip); return null; }
      return ip && outside.has(e.kind) && blocked(ip) ? null : e;
    });
  }
  /** Leave the server's own decoy in its data directory, or read the one that is there. */
  async function plant(dir) {
    const file = path.join(dir, DECOY_FILE); let t = "";
    try { t = (await fsp.readFile(file, "utf8")).trim(); } catch (e) { if (e.code !== "ENOENT") throw e; }
    if (!t.startsWith(PREFIX)) { t = randomSecret(PREFIX); await fsp.writeFile(file, t + "\n", { mode: 0o600 }); }
    store.planted.set(sha256(t), { id: "file", ns: SERVER, kind: "decoy", label: DECOY_FILE });
  }
  /** A new decoy of ns → {secret, entry}; label: where the owner will put it. */
  const make = (ns, label) => store.createSecret(ns, "decoy", { label, prefix: PREFIX, max: PER_LIBRARY });
  /** ns's decoys for the list of GET /v1/access, each marked as one. */
  async function list(ns) {
    await store.loadSecrets();
    return store.secretsOf(ns, "decoy").map(([, e]) => ({ kind: "decoy", decoy: true, id: e.id, name: e.label || null, createdAt: e.createdAt }));
  }
  const remove = async (ns, id) => (await store.revokeSecret(ns, "decoy", id)) > 0;
  /** Let the addresses back in that used a decoy of ns ("that was me") → how many. */
  function release(ns) { let n = 0; for (const [k, b] of blocks) if (b.ns === ns) { blocks.delete(k); n++; } return n; }
  return { watch, plant, make, list, remove, release, blocked };
}

module.exports = { createDecoys, DECOY_FILE };
