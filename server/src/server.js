#!/usr/bin/env node
"use strict";
// trellis-sync-server backup | restore | verify …: the data directory's backup tool (src/backup.js), no server started
if (["backup", "restore", "verify"].includes(process.argv[2])) process.exit(require("./backup").main(process.argv.slice(2)));
// trellis-sync-server admin … | audit verify: the host's admin accounts and the audit chain check (src/admin-cli.js), no server started
if (["admin", "audit"].includes(process.argv[2])) {
  require("./admin-cli").main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(`trellis-sync: ${e.message}`); process.exit(1); });
  return;
}
const fs = require("node:fs");
const path = require("node:path");
const { loadConfig } = require("./config");
const { createApp, VERSION } = require("./app");
const { createLogger } = require("./log");

let config;
try { config = loadConfig(); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
// the configured tokens are masked wherever they would appear in a log line (src/log.js scrub); the dev token is public
const logger = createLogger(config.logLevel, undefined, { secrets: config.allowInsecureDev ? [] : config.tokens });
if (config.allowInsecureDev && !process.env.TRELLIS_SYNC_TOKENS && !process.env.TRELLIS_SYNC_TOKENS_FILE) {
  logger.warn("INSECURE DEV MODE: no tokens configured; accepting the fixed dev token 'dev-insecure-token-change-me-0000'. Never expose this server.");
}
const { server, integrations, w10i, imap } = createApp(config, { logger });
if (config.integrationsTickMs > 0) integrations.start(config.integrationsTickMs); // e-mail reminders, daily digest, scheduled task-source sync
if (config.integrationsTickMs > 0) w10i.start(config.integrationsTickMs); // wave 10: Web Push reminders, webhook retries, Slack digest
if (config.integrationsTickMs > 0) imap.start(config.integrationsTickMs); // round 10 (244): IMAP folder watchers (IDLE, else every 5 minutes)
// DATA_DIR/_server.lock names this process while it serves, so `restore` refuses to write under a running server (src/backup.js)
const { safeJsonParse } = require("./security");
const lockFile = path.join(config.dataDir, require("./backup").LOCK_FILE);
const unlock = () => { try { if (safeJsonParse(fs.readFileSync(lockFile, "utf8")).pid === process.pid) fs.rmSync(lockFile, { force: true }); } catch (e) { /* gone */ } };
process.on("exit", unlock);
server.listen(config.port, config.host, () => {
  try { fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 }); fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, port: config.port, startedAt: new Date().toISOString() }), { mode: 0o600 }); } catch (e) { logger.warn("could not write the server lock file", { err: String(e) }); }
  logger.info("listening", { version: VERSION, host: config.host, port: config.port, dataDir: config.dataDir, namespaces: (config.tokenHashes || config.tokens).length, cors: config.corsOrigins, brokerPsk: !!config.brokerPsk, smtp: !!config.smtp, webApp: config.webDir || null });
});
const stop = sig => { logger.info("shutting down", { signal: sig }); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
