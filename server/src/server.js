#!/usr/bin/env node
"use strict";
const { loadConfig } = require("./config");
const { createApp, VERSION } = require("./app");
const { createLogger } = require("./log");

let config;
try { config = loadConfig(); } catch (e) { console.error(`trellis-sync: ${e.message}`); process.exit(1); }
const logger = createLogger(config.logLevel);
if (config.allowInsecureDev && !process.env.TRELLIS_SYNC_TOKENS && !process.env.TRELLIS_SYNC_TOKENS_FILE) {
  logger.warn("INSECURE DEV MODE: no tokens configured; accepting the fixed dev token 'dev-insecure-token-change-me-0000'. Never expose this server.");
}
const { server } = createApp(config, { logger });
server.listen(config.port, config.host, () => {
  logger.info("listening", { version: VERSION, host: config.host, port: config.port, dataDir: config.dataDir, namespaces: config.tokens.length, cors: config.corsOrigins, brokerPsk: !!config.brokerPsk });
});
const stop = sig => { logger.info("shutting down", { signal: sig }); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
