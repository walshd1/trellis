"use strict";
/**
 * A test preload for cluster node processes (node --require test/o-cluster-slow-final.js src/server.js): every move's
 * final copy on this node waits TRELLIS_TEST_SLOW_FINAL_MS (default 2500) first, through the createApp test seam
 * opts.clusterHooks.beforeFinalCopy (src/cluster/node.js). Production code reads no test variable.
 * Used by: test/o-cluster-ops.test.js (O-OP-01, the write pause during a slow final copy).
 */
const appModule = require("../src/app");
const ms = Number(process.env.TRELLIS_TEST_SLOW_FINAL_MS) || 2500;
const createApp = appModule.createApp;
appModule.createApp = (config, opts = {}) => createApp(config, Object.assign({}, opts, { clusterHooks: { beforeFinalCopy: () => new Promise(r => setTimeout(r, ms)) } }));
