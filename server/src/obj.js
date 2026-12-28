"use strict";
/** Shape checks for values parsed from untrusted JSON, shared by the modules that validate snapshots, deltas and space records. */

/** A JSON object: not null, not a list. */
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

module.exports = { isObj };
