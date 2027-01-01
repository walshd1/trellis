"use strict";
/**
 * Per-namespace storage budget over everything under DATA_DIR/<ns>/attachments/ (attachment files, capture audio and the
 * large-attachment blobs) — wave 11, red team SRV-01 — and the visitors' votes and comments of published views
 * (published/<id>.talk.json, security review v80). Node built-ins only.
 *
 * The budget is TRELLIS_SYNC_STORAGE_QUOTA_BYTES (default 2 GB; TRELLIS_SYNC_BLOB_QUOTA_BYTES, the older blob-only setting,
 * is used when only it is set). Every upload reserves its bytes first, under the namespace's quota lock, against a running
 * total (computed once per namespace from the disk, then kept up to date); the reservation is committed with the real size
 * when the file is in place, or released when the upload fails. Concurrent uploads therefore can't pass the budget between
 * a check and a write (the earlier blob quota read the directory size, then streamed without a lock). Past the budget: 507.
 *
 * Hosted mode (src/accounts.js setNsLimits, package p-billing): setBudgetFor(async fn(ns) → bytes | null) gives a library its
 * own budget (its account's plan); null keeps the server-wide one. A budget lowered below what a library already holds
 * refuses new uploads only (nothing is deleted). API: createQuota({store, config, env}) → {reserve, freed, reset, usage,
 * budget, budgetOf, setBudgetFor, stats}. Tests: test/security-limits.test.js, test/billing-limits.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const { HttpError } = require("./http-util");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const GB = 1024 * 1024 * 1024;

function createQuota({ store, config, env = process.env }) {
  // ns -> {used, reserved}. used goes below 0 for a moment when a replacement is counted before the upload whose file it
  // replaced (that one's bytes are still reserved), so it is never cut off at 0 here: that would lose the difference for good
  const totals = new Map();
  const budget = () => {
    for (const v of [config.storageQuotaBytes, env.TRELLIS_SYNC_STORAGE_QUOTA_BYTES, config.blobQuotaBytes, env.TRELLIS_SYNC_BLOB_QUOTA_BYTES]) {
      const n = Number(v); if (v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n > 0) return n;
    }
    return 2 * GB;
  };
  async function diskUsage(dir) {
    let sum = 0, list = [];
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return 0; throw e; }
    for (const d of list) {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) sum += await diskUsage(full);
      else if (d.isFile()) { try { sum += (await fsp.stat(full)).size; } catch (e) { /* gone */ } }
    }
    return sum;
  }
  /** Visitors' votes and comments on published views (DATA_DIR/<ns>/published/<id>.talk.json, src/publish.js) count too. */
  async function talkUsage(ns) {
    const dir = path.join(path.resolve(store.nsDir(ns)), "published"); let sum = 0, list = [];
    try { list = await fsp.readdir(dir); } catch (e) { if (e.code === "ENOENT") return 0; throw e; }
    for (const n of list) if (/\.talk\.json$/.test(n)) { try { sum += (await fsp.stat(path.join(dir, n))).size; } catch (e) { /* gone */ } }
    return sum;
  }
  let budgetFor = null; // hosted mode: async ns → bytes | null (src/accounts.js)
  /** ns's budget: its own (a plan's, through setBudgetFor) when one is given, else the server-wide one. */
  async function budgetOf(ns) {
    if (budgetFor) { let b = null; try { b = await budgetFor(ns); } catch (e) { b = null; } if (Number.isFinite(b) && b > 0) return b; }
    return budget();
  }
  const setBudgetFor = fn => { budgetFor = typeof fn === "function" ? fn : null; };
  const lock = (ns, fn) => store.withLock(lockKey("quota", ns), fn);
  async function entry(ns) {
    let e = totals.get(ns);
    if (!e) { e = { used: await diskUsage(path.resolve(store.attachmentsDir(ns))) + await talkUsage(ns), reserved: 0 }; totals.set(ns, e); }
    return e;
  }
  const full = (e, extra, b) => new HttpError(507, "this library's storage space on the server is full", { quotaBytes: b, usedBytes: Math.max(0, e.used), requestedBytes: extra });
  /**
   * Reserve `bytes` for an upload → {bytes, commit(actualBytes, replacedBytes = 0), release()}. Throws 507 past the budget.
   * Commit and release are idempotent; commit with the size actually written and the size of a file it replaced.
   */
  async function reserve(ns, bytes) {
    bytes = Math.max(0, Math.floor(Number(bytes) || 0));
    const b = await budgetOf(ns);
    await lock(ns, async () => {
      const e = await entry(ns);
      if (e.used + e.reserved + bytes > b) throw full(e, bytes, b);
      e.reserved += bytes;
    });
    let done = false;
    return {
      bytes,
      async commit(actual, replaced = 0) {
        if (done) return; done = true;
        await lock(ns, async () => { const e = await entry(ns); e.reserved = Math.max(0, e.reserved - bytes); e.used += Math.max(0, actual) - Math.max(0, replaced); });
      },
      async release() {
        if (done) return; done = true;
        await lock(ns, async () => { const e = await entry(ns); e.reserved = Math.max(0, e.reserved - bytes); });
      },
    };
  }
  /** A file of `bytes` was removed (DELETE, orphan cleanup). */
  async function freed(ns, bytes) { await lock(ns, async () => { const e = totals.get(ns); if (e) e.used -= Math.max(0, bytes || 0); }); }
  /** Forget the running total (the next reservation measures the disk again). */
  const reset = ns => { if (ns) totals.delete(ns); else totals.clear(); };
  async function usage(ns) { const b = await budgetOf(ns); return lock(ns, async () => { const e = await entry(ns); return { used: Math.max(0, e.used), reserved: e.reserved, quota: b }; }); }
  /** For metrics (src/node-metrics.js): over the libraries measured since start, how many there are, the largest share of
   *  the budget one uses (0–1+) and how many use 90 % or more. No namespace leaves this function. */
  function stats() {
    const b = budget(); let max = 0, near = 0;
    for (const e of totals.values()) { const r = (e.used + e.reserved) / b; if (r > max) max = r; if (r >= 0.9) near++; }
    return { libraries: totals.size, maxUsedRatio: max, nearLimit: near };
  }
  return { reserve, freed, reset, usage, budget, budgetOf, setBudgetFor, stats };
}

module.exports = { createQuota };
