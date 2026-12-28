"use strict";
/**
 * The host's command line for server administration (package l-auth; server/README.md "Server administration"). It works
 * on DATA_DIR/_admin.json directly, so it needs the host (file access to the data directory), not the network: the
 * bootstrap and the emergency path once the setup key no longer administers the server.
 *
 *   trellis-sync-server admin create <name> [--data-dir DIR]     a new administrator; the password is read from a no-echo
 *                                                               prompt or one line of standard input (never argv). They
 *                                                               enrol TOTP at their first sign-in at /admin.
 *   trellis-sync-server admin list [--data-dir DIR]              administrators and whether they have a second factor
 *   trellis-sync-server admin reset-mfa <name> [--data-dir DIR]  emergency: drop the authenticator, the passkeys and the
 *                                                               recovery codes and sign the administrator out; they
 *                                                               enrol again at sign-in
 *   trellis-sync-server admin passkeys <name> [--data-dir DIR]   list an administrator's passkeys / security keys (package
 *                                                               m-webauthn): id, name, kind, added, last used
 *   trellis-sync-server admin remove-passkey <name> <id|name|all> [--data-dir DIR]
 *                                                               lost-key recovery on the host: remove one passkey (by id
 *                                                               or a unique id prefix of 6+ characters, or its name) or
 *                                                               all of them, and sign the administrator out
 *   trellis-sync-server admin password <name> [--data-dir DIR]   a new password (prompted), every session signed out
 *   trellis-sync-server admin delete <name> [--data-dir DIR]     remove an administrator and their sessions
 *   trellis-sync-server admin sign-out-all [--data-dir DIR]      end every admin session
 *   trellis-sync-server audit verify [--data-dir DIR]            check the audit log's hash chain (src/audit-log.js)
 *
 * Each change is written to the audit log with actor "cli". API: main(argv, io) → exit code (io: {env, out, err, readSecret}
 * for tests). Tests: test/admin-second-factor.test.js, test/admin-webauthn.test.js (passkeys, remove-passkey).
 */
const path = require("node:path");
const A = require("./admin");
const AuditLog = require("./audit-log");

/** A password from a no-echo prompt on a terminal, else one line of standard input. */
function readSecret(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY) { let buf = ""; input.setEncoding("utf8"); input.on("data", c => { buf += c; }); input.on("end", () => resolve(buf.split(/\r?\n/)[0])); input.on("error", reject); return; }
    process.stderr.write(prompt); input.setRawMode(true); input.resume(); input.setEncoding("utf8"); let buf = "";
    const done = v => { input.setRawMode(false); input.pause(); input.removeListener("data", onData); process.stderr.write("\n"); v === null ? reject(new Error("cancelled")) : resolve(v); };
    const onData = ch => { for (const c of ch) { if (c === "\r" || c === "\n") return done(buf); if (c === "\u0003") return done(null); if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1); else buf += c; } };
    input.on("data", onData);
  });
}

/** Run one `admin …` or `audit …` command → exit code (0 done, 1 failed, 2 usage). */
async function main(argv, io = {}) {
  const env = io.env || process.env, out = io.out || (s => console.log(s)), err = io.err || (s => console.error(s)), ask = io.readSecret || readSecret;
  const args = argv.slice(); const top = args.shift();
  const di = args.indexOf("--data-dir"); let dataDir = env.TRELLIS_SYNC_DATA_DIR || "./data";
  if (di >= 0) { dataDir = args[di + 1] || ""; args.splice(di, 2); }
  dataDir = path.resolve(dataDir);
  if (top === "audit") return AuditLog.main(["audit"].concat(args, ["--data-dir", dataDir]), env, out, err);
  const [cmd, name] = args;
  const audit = AuditLog.createAudit({ dataDir, auditMaxBytes: env.TRELLIS_SYNC_AUDIT_MAX_BYTES ? Number(env.TRELLIS_SYNC_AUDIT_MAX_BYTES) : undefined, auditKeep: env.TRELLIS_SYNC_AUDIT_KEEP ? Number(env.TRELLIS_SYNC_AUDIT_KEEP) : undefined }, null);
  const log = (event, f) => audit(event, Object.assign({ actor: "cli" }, f));
  const usage = () => { err("usage: trellis-sync-server admin create|list|reset-mfa|password|delete|passkeys <name> | remove-passkey <name> <id|name|all> | sign-out-all [--data-dir DIR]"); return 2; };
  const j = A.loadDb(dataDir);
  if (cmd === "list") {
    const list = Object.values(j.admins);
    if (!list.length) out("no administrators yet (create one with: trellis-sync-server admin create <name>)");
    const factors = a => [A.totpOn(a) ? "TOTP" : "", A.passkeysOf(a).length ? `${A.passkeysOf(a).length} passkey(s)` : "", a.oidcMfaAt ? "single sign-on" : ""].filter(Boolean).join(" + ") || "no second factor yet";
    for (const a of list) out(`${a.name}\t${factors(a)}\t${(a.recovery || []).filter(x => !x.usedAt).length} recovery codes\tsince ${String(a.createdAt).slice(0, 10)}`);
    out(A.enrolledIn(j) ? "The setup key is bootstrap-only (an administrator has a second factor)." : "No administrator has a second factor yet: the setup key still administers this server.");
    return 0;
  }
  if (cmd === "sign-out-all") { const n = Object.keys(j.sessions).length; j.sessions = {}; A.saveDb(dataDir, j); log("admin.session-revoke", { target: "all", count: n }); out(`${n} session(s) ended`); return 0; }
  if (!["create", "reset-mfa", "password", "delete", "passkeys", "remove-passkey"].includes(cmd) || !name) return usage();
  const a = A.byName(j, name);
  if (cmd === "create") {
    if (!A.NAME_RE.test(name)) { err("the name may use letters, digits and . _ @ + - (1 to 64)"); return 1; }
    if (a) { err(`an administrator called ${name} exists already`); return 1; }
    const pw = await ask(`Password for ${name}: `);
    try { A.checkNewPassword(pw); } catch (e) { err(e.message); return 1; }
    const x = A.newAdmin(name, A.hashPassword(pw)); const k = A.loadDb(dataDir); k.admins[x.id] = x; A.saveDb(dataDir, k);
    log("admin.create", { target: "admin:" + x.id, name, via: "cli" });
    out(`Administrator ${name} created. Sign in at <server>/admin and set up an authenticator app; until then admin routes stay closed to this account.`);
    return 0;
  }
  if (!a) { err(`no administrator called ${name}`); return 1; }
  const k = A.loadDb(dataDir); const x = k.admins[a.id];
  const dropSessions = () => { for (const [h, s] of Object.entries(k.sessions)) if (s.adminId === a.id) delete k.sessions[h]; };
  if (cmd === "passkeys") {
    const list = A.passkeysOf(x);
    if (!list.length) out(`${a.name} has no passkeys or security keys.`);
    for (const pk of list) out(`${pk.id}\t${pk.name}\t${pk.be ? "synced passkey" : "device-bound key"}\tadded ${String(pk.createdAt).slice(0, 10)}\tlast used ${pk.lastUsedAt ? String(pk.lastUsedAt).slice(0, 10) : "never"}`);
    return 0;
  }
  if (cmd === "remove-passkey") return removePasskey(k, x, args[2], { dataDir, out, err, log, dropSessions });
  if (cmd === "reset-mfa") {
    x.totp = null; x.totpPending = null; x.recovery = []; x.passkeys = []; delete x.oidcMfaAt; dropSessions(); A.saveDb(dataDir, k);
    log("admin.mfa-reset", { target: "admin:" + a.id, via: "cli" });
    out(`The second factor of ${a.name} was removed and their sessions ended. They set up a new authenticator at their next sign-in.${A.enrolledIn(k) ? "" : " No administrator has a second factor now: the setup key administers this server again until one enrols."}`);
    return 0;
  }
  if (cmd === "password") {
    const pw = await ask(`New password for ${a.name}: `);
    try { A.checkNewPassword(pw); } catch (e) { err(e.message); return 1; }
    x.pw = A.hashPassword(pw); dropSessions(); A.saveDb(dataDir, k);
    log("admin.password", { target: "admin:" + a.id, via: "cli" }); out(`Password of ${a.name} changed; their sessions ended.`); return 0;
  }
  delete k.admins[a.id]; dropSessions(); A.saveDb(dataDir, k);
  log("admin.delete", { target: "admin:" + a.id, name: a.name, via: "cli" }); out(`Administrator ${a.name} removed.`); return 0;
}

/**
 * `admin remove-passkey <name> <which>`: drop the passkey whose id (or unique id prefix of 6+ characters) or name is which,
 * or every passkey for "all", from x in the account file k; sign the administrator out; audit it → exit code.
 */
function removePasskey(k, x, which, { dataDir, out, err, log, dropSessions }) {
  const list = A.passkeysOf(x); const w = String(which || "");
  if (!w) { err("say which passkey: its id (see `admin passkeys <name>`), its name, or all"); return 2; }
  const hit = w === "all" ? list.slice() : (list.filter(pk => pk.id === w).length ? list.filter(pk => pk.id === w) : list.filter(pk => (w.length >= 6 && pk.id.startsWith(w)) || pk.name === w));
  if (!hit.length) { err(`${x.name} has no passkey ${w}`); return 1; }
  if (hit.length > 1 && w !== "all") { err(`${w} matches ${hit.length} passkeys; use the id`); return 1; }
  x.passkeys = list.filter(pk => !hit.includes(pk)); dropSessions(); A.saveDb(dataDir, k);
  for (const pk of hit) log("admin.passkey-remove", { target: "admin:" + x.id, credential: pk.id.slice(0, 16), name: pk.name, via: "cli" });
  out(`${hit.length} passkey(s) of ${x.name} removed and their sessions ended.${A.hasMfa(x) ? "" : " They have no second factor now and enrol one at their next sign-in."}${A.enrolledIn(k) ? "" : " No administrator has a second factor now: the setup key administers this server again until one enrols."}`);
  return 0;
}

module.exports = { main, readSecret };
