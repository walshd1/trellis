"use strict";
/**
 * Settings of the hosted-service edge (package p-edge; src/edge.js): the public status page, abuse controls and abuse
 * reports on published pages. Everything is off unless its variable turns it on. Read by src/config.js (one spread line).
 * Node built-ins only. Docs: server/README.md "Environment variables", docs/OPERATIONS.md "Hosted service: status page and
 * abuse controls". Tests: server/test/status-page.test.js, abuse.test.js, abuse-reports.test.js.
 *
 *   TRELLIS_SYNC_STATUS_PAGE=1          GET <path> (HTML), <path>.json, <path>/feed.atom
 *   TRELLIS_SYNC_STATUS_PATH            the path (default /status): 1 to 3 segments of a-z 0-9 _ -, not a reserved prefix
 *   TRELLIS_SYNC_STATUS_TITLE           the page's heading (default "Service status"), at most 80 characters
 *   TRELLIS_SYNC_ABUSE=1                src/edge-abuse.js: limits per IP and network, bans, e-mail domain rules, proof of work
 *   TRELLIS_SYNC_ABUSE_LIMITS           "kind:ip/net/seconds,…" overrides, e.g. "signup:3/10/3600,signin:30/150/600"
 *   TRELLIS_SYNC_ABUSE_POW              off (default) | load (asked once an address is half-way to a limit, or under load) | always
 *   TRELLIS_SYNC_ABUSE_POW_BITS         base difficulty in leading zero bits (default 16, 8 to 24; rises under load, at most +6)
 *   TRELLIS_SYNC_ABUSE_POW_KINDS        which checks may ask for it (default signup,reset)
 *   TRELLIS_SYNC_ABUSE_BAN_MINUTES      an automatic ban's length (default 60, at most 43200 = 30 days)
 *   TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE  a file of disposable e-mail domains (one per line, # comments), with the built-in list
 *   TRELLIS_SYNC_ABUSE_EMAIL_ALLOW      domains sign-ups and invites must use (empty: any domain not denied)
 *   TRELLIS_SYNC_ABUSE_EMAIL_DENY       domains refused for sign-ups and invites (subdomains included)
 *   TRELLIS_SYNC_ABUSE_REPORTS=1        "Report abuse" on published pages (on with TRELLIS_SYNC_ABUSE=1 unless set to 0)
 */

const RESERVED = new Set(["v1", "billing", "account", "api", "dav", "mcp", "broker", "calendar", "push", "hooks", "admin", "p", "ready", "health", ".well-known", "slack", "omni", "oauth", "_cluster", "metrics", "js", "lib", "css", "assets", "locales", "vendor"]);
const SEG_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const KINDS = ["signup", "signin", "reset", "invite", "publish", "webhook", "report"];
const bool = v => v === "1" || v === "true" || v === "yes";
const list = v => String(v || "").split(/[,\n]/).map(s => s.trim().toLowerCase()).filter(Boolean);
/** A whole number from v within [lo, hi], else def. */
function num(v, def, lo, hi) { const n = Number(v); return v !== undefined && v !== "" && Number.isInteger(n) && n >= lo && n <= hi ? n : def; }

/** The status page's path ("/status" by default); throws on a path the server already uses or a malformed one. */
function statusPath(v) {
  const p = String(v || "/status").trim().replace(/(?<!\/)\/+$/, "");
  const segs = p.split("/");
  if (segs[0] !== "" || segs.length < 2 || segs.length > 4 || !segs.slice(1).every(s => SEG_RE.test(s))) throw new Error("TRELLIS_SYNC_STATUS_PATH must be like /status: 1 to 3 segments of lower-case letters, digits, _ and -");
  if (RESERVED.has(segs[1])) throw new Error(`TRELLIS_SYNC_STATUS_PATH must not start with /${segs[1]} (the server uses it)`);
  return p;
}

/** "kind:ip/net/seconds,…" → {kind: [ip, net, seconds]}; throws on an unknown kind or a malformed entry. */
function parseLimits(v) {
  const out = {};
  for (const part of list(v)) {
    const m = /^([a-z]{1,12}):(\d{1,6})\/(\d{1,7})\/(\d{1,7})$/.exec(part);
    if (!m || !KINDS.includes(m[1])) throw new Error(`TRELLIS_SYNC_ABUSE_LIMITS: "${part.slice(0, 40)}" is not kind:ip/net/seconds with kind one of ${KINDS.join(", ")}`);
    const sec = Number(m[4]); if (sec < 1 || sec > 30 * 86400) throw new Error("TRELLIS_SYNC_ABUSE_LIMITS: a window is 1 second to 30 days");
    out[m[1]] = [Number(m[2]), Number(m[3]), sec];
  }
  return out;
}

/** The edge settings from env (all off by default). */
function edgeConfig(env) {
  const abuse = bool(env.TRELLIS_SYNC_ABUSE);
  const pow = String(env.TRELLIS_SYNC_ABUSE_POW || "off").trim().toLowerCase();
  if (!["off", "load", "always"].includes(pow)) throw new Error("TRELLIS_SYNC_ABUSE_POW must be off, load or always");
  const powKinds = env.TRELLIS_SYNC_ABUSE_POW_KINDS === undefined ? ["signup", "reset"] : list(env.TRELLIS_SYNC_ABUSE_POW_KINDS);
  const badKind = powKinds.find(k => !KINDS.includes(k));
  if (badKind) throw new Error(`TRELLIS_SYNC_ABUSE_POW_KINDS: unknown kind ${badKind.slice(0, 20)}`);
  const domain = d => d.length <= 253 && d.split(".").length >= 2 && d.split(".").every(l => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l));
  const domains = (value, name) => { const l = list(value); const bad = l.find(d => !domain(d)); if (bad) throw new Error(`${name}: "${bad.slice(0, 60)}" is not a domain`); return l; };
  const reportsVar = env.TRELLIS_SYNC_ABUSE_REPORTS;
  return {
    statusPage: bool(env.TRELLIS_SYNC_STATUS_PAGE),
    statusPath: statusPath(env.TRELLIS_SYNC_STATUS_PATH),
    statusTitle: String(env.TRELLIS_SYNC_STATUS_TITLE || "Service status").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80) || "Service status",
    abuse,
    abuseLimits: parseLimits(env.TRELLIS_SYNC_ABUSE_LIMITS),
    abusePow: pow,
    abusePowBits: num(env.TRELLIS_SYNC_ABUSE_POW_BITS, 16, 8, 24),
    abusePowKinds: powKinds,
    abuseBanMinutes: num(env.TRELLIS_SYNC_ABUSE_BAN_MINUTES, 60, 1, 43200),
    abuseDisposableFile: String(env.TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE || "").trim(),
    abuseEmailAllow: domains(env.TRELLIS_SYNC_ABUSE_EMAIL_ALLOW, "TRELLIS_SYNC_ABUSE_EMAIL_ALLOW"),
    abuseEmailDeny: domains(env.TRELLIS_SYNC_ABUSE_EMAIL_DENY, "TRELLIS_SYNC_ABUSE_EMAIL_DENY"),
    abuseReports: reportsVar === undefined || reportsVar === "" ? abuse : bool(reportsVar),
  };
}

module.exports = { edgeConfig, statusPath, parseLimits, KINDS };
