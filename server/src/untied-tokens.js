"use strict";
/**
 * Tokens not tied to any device. Secrets a device creates carry viaDevice ("<ns>:<device id>", src/app.js
 * tagRecoverySecrets) and go when that device is removed (src/devices.js remove). Secrets made with the setup key or the
 * server's configured token, and every secret made before device tagging existed, carry no device: removing a device
 * leaves them working. This module lists them (Settings → Devices, GET /v1/devices "untied"), revokes them one by one or
 * all at once (also offered when a device is removed: DELETE /v1/devices/:id?untied=1), and marks those older than the
 * first start of this version as legacy.
 *
 * Legacy tokens can be given a bounded lifetime: TRELLIS_SYNC_LEGACY_TOKEN_DAYS (default 0: no limit) days after that
 * first start they stop working, unless someone chose "Keep" for that token in Settings (legacyKeep). The default keeps
 * every integration working; Settings shows each untied token with its age and a Revoke action, and the expiry date
 * when a limit is set.
 *
 * Kinds covered: a library's integration credentials (API tokens, capture, calendar feed, MCP and broker URLs, e-mail in,
 * incoming hooks, Slack, connections, Workspace hooks, OmniProject) in the library's namespace, and member tokens of
 * shared spaces that are linked to the library (lib) but to no device. The marker DATA_DIR/_untied-tokens.json {since}
 * is written once (not by a standby or a cluster node).
 */
const fs = require("node:fs");
const path = require("node:path");
const { safeJsonParse } = require("./security");
const { readState, writeState } = require("./durable-file");

const KINDS = ["api", "capture", "calendar", "mcp", "broker", "email", "hookin", "slackin", "connect", "wshook", "omniproject"];
const untied = e => !!e && !e.viaDevice && !e.viaRecovery;

function createUntiedTokens({ store, config, clock = () => new Date(), audit = () => {}, canWrite = () => true }) {
  const file = path.join(config.dataDir, "_untied-tokens.json");
  const days = Math.max(0, Number(config.legacyTokenDays) || 0);
  let since = null;
  // not written yet when missing; a damaged marker throws (src/durable-file.js) rather than starting a new "since" date
  const marker = readState(file, { missing: null, parse: safeJsonParse, valid: j => !!j && typeof j === "object" && typeof j.since === "string" && !!Date.parse(j.since) });
  if (marker) since = marker.since;
  /** Write the marker once: every untied secret made before it is legacy. */
  function mark() {
    if (since || !canWrite()) return;
    since = new Date(clock().getTime()).toISOString();
    try { writeState(file, JSON.stringify({ since })); } catch (e) { /* read-only: nothing is legacy */ since = null; }
  }
  const legacy = e => untied(e) && !!since && String(e.createdAt || "") < since;
  /** When a legacy token stops working (ms), or 0 for no limit. */
  const endOf = e => (days > 0 && legacy(e) && !e.legacyKeep ? Date.parse(since) + days * 864e5 : 0);
  /** Whether the entry is a covered token of ns (its own kinds, or a member token linked to it). */
  const covers = (e, ns) => !!e && ((e.ns === ns && KINDS.includes(e.kind)) || (e.kind === "member" && e.lib === ns));
  /** Whether a looked-up entry has passed its legacy lifetime (it then authenticates no more). */
  const expired = e => !!e && (KINDS.includes(e.kind) || e.kind === "member") && endOf(e) > 0 && clock().getTime() >= endOf(e);

  /** ns's untied tokens → [{id, kind, label, createdAt, lastUsedAt, legacy, endsAt, spaceId?}], newest first. */
  async function list(ns) {
    const all = await store.loadSecrets();
    const out = [];
    for (const e of Object.values(all)) {
      if (!covers(e, ns) || !untied(e)) continue;
      const end = endOf(e);
      out.push(Object.assign({ id: e.id, kind: e.kind, label: e.label || null, createdAt: e.createdAt || null, lastUsedAt: e.lastUsedAt || null, legacy: legacy(e), endsAt: end ? new Date(end).toISOString() : null }, e.kind === "member" ? { spaceId: e.spaceId || null } : {}));
    }
    return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  /** Revoke ns's untied token id (null: all of them) → the number revoked. */
  async function revoke(ns, id = null, by = null) {
    const n = await store.revokeWhere(e => covers(e, ns) && untied(e) && (id === null || e.id === id));
    if (n) audit("token.revoke-untied", { ns, id: id || "*", revoked: n, by });
    return n;
  }
  /** Keep ns's legacy token id past the lifetime → whether there was one. */
  async function keep(ns, id) {
    const all = await store.loadSecrets();
    const e = Object.values(all).find(x => covers(x, ns) && untied(x) && x.id === id);
    if (!e) return false;
    await store.updateSecret(e.ns, e.kind, e.id, { legacyKeep: true });
    audit("token.keep-legacy", { ns, id });
    return true;
  }
  /** Wrap store.lookupSecret so a legacy token past its lifetime is unknown (as if revoked). */
  function guard() {
    const look = store.lookupSecret.bind(store);
    store.lookupSecret = async plain => { const e = await look(plain); return e && expired(e) ? null : e; };
  }
  return { mark, list, revoke, keep, guard, expired, legacy, endOf, since: () => since, days };
}

module.exports = { createUntiedTokens, KINDS, untied };
