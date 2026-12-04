#!/usr/bin/env node
"use strict";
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
server.listen(config.port, config.host, () => {
  logger.info("listening", { version: VERSION, host: config.host, port: config.port, dataDir: config.dataDir, namespaces: (config.tokenHashes || config.tokens).length, cors: config.corsOrigins, brokerPsk: !!config.brokerPsk, smtp: !!config.smtp, webApp: config.webDir || null });
});
const stop = sig => { logger.info("shutting down", { signal: sig }); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
