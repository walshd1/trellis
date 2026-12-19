"use strict";
/* The MCP tool table both transports share (src/mcp-tools.js; clean code audit SRV-21).

   MTL-01  a tool both transports offer has one definition: the server's endpoint (src/mcp.js TOOLS, less its output
           schema) and the stdio helper (src/mcp-stdio.js tools/list) describe it identically, annotations included;
           the only names that differ are the three documented variants
   MTL-02  every tool's input schema refuses unknown properties (additionalProperties: false), every tool says whether
           it only reads (readOnlyHint), and a tool that changes data says whether it destroys any (destructiveHint)
   MTL-03  the table is frozen: neither transport can change what the other describes

   Run: cd server && node --test test/mcp-tools.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const MT = require("../src/mcp-tools");
const { TOOLS } = require("../src/mcp");

const VARIANTS = ["trellis_get_task", "trellis_list_projects", "trellis_list_tasks"];
const helperTools = () => MT.HELPER_READ_TOOLS.concat(MT.HELPER_WRITE_TOOLS);

test("MTL-01 a tool on both transports is defined once; only the three documented variants differ", () => {
  const server = Object.fromEntries(TOOLS.map(t => { const c = Object.assign({}, t); delete c.outputSchema; return [t.name, c]; }));
  const both = helperTools().filter(t => server[t.name]).map(t => t.name).sort();
  assert.deepEqual(both, MT.SHARED_NAMES.concat(VARIANTS).sort(), "the names both transports offer");
  for (const n of MT.SHARED_NAMES) {
    const h = helperTools().find(t => t.name === n);
    assert.deepEqual(h, server[n], n + " is the same on both transports");
    assert.equal(h, MT.SERVER_TOOLS.find(t => t.name === n), n + " is one object, not a copy");
  }
  for (const n of VARIANTS) assert.notDeepEqual(helperTools().find(t => t.name === n), server[n], n + " is a documented variant");
});

test("MTL-02 every input schema is closed; every tool states whether it reads only or destroys", () => {
  for (const t of MT.SERVER_TOOLS.concat(helperTools())) {
    assert.equal(t.inputSchema.type, "object", t.name);
    assert.equal(t.inputSchema.additionalProperties, false, t.name + " refuses unknown properties");
    assert.equal(typeof t.annotations.readOnlyHint, "boolean", t.name + " readOnlyHint");
    if (!t.annotations.readOnlyHint) assert.equal(typeof t.annotations.destructiveHint, "boolean", t.name + " destructiveHint");
  }
});

test("MTL-03 the table is frozen", () => {
  assert.ok(Object.isFrozen(MT.SERVER_TOOLS) && Object.isFrozen(MT.HELPER_READ_TOOLS[0].inputSchema.properties));
  assert.throws(() => { "use strict"; MT.SERVER_TOOLS[0].description = "x"; }, TypeError);
});
