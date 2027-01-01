"use strict";
/**
 * The audit log's newest hash, sent somewhere else (docs/ASSUMED-BREACH.md stage 6). The log is a hash chain (src/audit-log.js),
 * but whoever owns the server can write a whole new chain. A hash another machine noted before cannot be changed with it:
 * `trellis-sync-server audit verify --head <seq>:<hash>` then shows that the log was rewritten or cut.
 *
 * With TRELLIS_SYNC_AUDIT_HEAD_URL set, a primary POSTs {v: 1, seq, h, at} there at start and every hour the log grew, with
 * `Authorization: Bearer <TRELLIS_SYNC_AUDIT_HEAD_TOKEN>` when that is set. Numbers and a hash only, no event. The address is the
 * operator's own setting, so it may be on a private network and TRELLIS_SYNC_OUTGOING_HOSTS does not limit it. A failed send is
 * logged and tried again the next time.
 *
 * API: createAuditAnchor({config, logger, clock, fetchImpl}) → {tick()} (null without an address). Loaded by: src/server.js.
 * Tests: server/test/audit-anchor.test.js.
 */
const { auditHeadFetch } = require("./fetch-profiles");
const { headOf } = require("./audit-log");

function createAuditAnchor({ config, logger = null, clock = () => new Date(), fetchImpl = null }) {
  const url = config.auditHeadUrl; if (!url) return null;
  const send = fetchImpl || auditHeadFetch(new URL(url).hostname).fetch;
  let sent = null;
  /** Send the newest hash if it changed → {skipped: true} when there is nothing new. Throws when the send failed. */
  async function tick() {
    const at = headOf(config.dataDir); if (!at || at.h === sent) return { skipped: true };
    let status = 0;
    try { status = (await send(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, config.auditHeadToken ? { Authorization: "Bearer " + config.auditHeadToken } : {}), body: JSON.stringify({ v: 1, seq: at.seq, h: at.h, at: clock().toISOString() }) })).status; } catch (e) { /* below */ }
    if (status >= 200 && status < 300) { sent = at.h; return { seq: at.seq }; }
    if (logger) logger.warn("the audit log's newest hash was not sent", { status });
    throw new Error("audit head not sent");
  }
  return { tick };
}

module.exports = { createAuditAnchor };
