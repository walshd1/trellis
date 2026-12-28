/* A key or token typed into a settings field is remembered for redaction (js/security/redaction.js W11X.addSecret) by the
 * field's own handler: redaction.js wraps ACT handlers once when it loads, and the files below define theirs later.
 *   SF-U01 js/ai/ai-writer.js ACT["afa-key"] and js/platform/platform.js onSecret (ACT["pf-secret"]) call W11X.addSecret
 *          with the typed value before storing it
 * Run: node app/test/secret-fields.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { strip } = require("../../scripts/strip-comments.js");

const read = f => strip(fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8"));
const body = (src, head) => { const i = src.indexOf(head); assert.ok(i >= 0, head + " found"); const j = src.indexOf("{", i); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}" && !--d) break; } return src.slice(j, k + 1); };

const cases = [["ai/ai-writer.js", 'ACT["afa-key"] = async el =>', "KS.set("], ["platform/platform.js", "async function onSecret(el)", "secrets.set("]];
for (const [f, head, store] of cases) {
  const b = body(read(f), head);
  const a = b.indexOf("W11X.addSecret(v)"), s = b.indexOf(store);
  assert.ok(a >= 0, f + ": " + head + " remembers the typed value for redaction");
  assert.ok(a < s, f + ": before the value is stored");
}
console.log("  ok - SF-U01 the AI key and the app secret fields register the typed value for redaction\n\n1 check passed");
