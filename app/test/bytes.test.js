/* Unit test for lib/bytes.js (TrellisBytes: the byte helpers shared by lib/roster.js, lib/peer-proto.js, js/spaces/identity.js
 * and js/spaces/peer-rtc.js), ids BY-xx. Run: node app/test/bytes.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const B = require("../lib/bytes.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("BY-01 cat, hex", () => {
  assert.deepStrictEqual([...B.cat(new Uint8Array([1, 2]), new Uint8Array(0), new Uint8Array([255]))], [1, 2, 255]);
  assert.strictEqual(B.cat().length, 0);
  assert.strictEqual(B.hex(new Uint8Array([0, 15, 16, 255])), "000f10ff");
});
ok("BY-02 base64 both ways, large buffers in chunks", () => {
  const u = new Uint8Array(200000).map((_, i) => (i * 7) & 255);
  assert.strictEqual(B.toB64(u), Buffer.from(u).toString("base64"));
  assert.deepStrictEqual(B.fromB64(B.toB64(u)), u);
  assert.strictEqual(B.toB64(new TextEncoder().encode("hi")), "aGk=");
});
ok("BY-03 base32 (RFC 4648 test vectors, lower case, no padding)", () => {
  const t = s => B.base32(new TextEncoder().encode(s));
  assert.deepStrictEqual(["", "f", "fo", "foo", "foob", "fooba", "foobar"].map(t), ["", "my", "mzxq", "mzxw6", "mzxw6yq", "mzxw6ytb", "mzxw6ytboi"]);
});
ok("BY-04 depthOk: nesting outside strings, escapes", () => {
  assert.strictEqual(B.depthOk('{"a":[1,{"b":2}]}', 3), true);
  assert.strictEqual(B.depthOk('{"a":[1,{"b":2}]}', 2), false);
  assert.strictEqual(B.depthOk('{"a":"[[[[\\"[[["}', 1), true, "brackets inside strings and escaped quotes do not count");
  assert.strictEqual(B.depthOk("[".repeat(65), 64), false);
});
ok("BY-05 the consumers use it (one copy of each helper)", () => {
  const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  const own = { "lib/roster.js": ["base32", "depthOk", "hex", "toB64", "fromB64"], "lib/peer-proto.js": ["cat", "base32", "depthOk", "hex", "toB64"],
    "js/spaces/identity.js": ["cat", "base32", "toB64", "fromB64"], "js/spaces/peer-rtc.js": ["cat", "bytesToHex"] }; // peer-proto keeps its strict fromB64, peer-rtc its kid codec
  for (const [f, names] of Object.entries(own)) {
    const s = src(f);
    assert.ok(/TrellisBytes/.test(s) && /bytes\.js/.test(s), f + " reads lib/bytes.js");
    names.forEach(n => assert.ok(!new RegExp(`^\\s*(?:const ${n} = |function ${n}\\()`, "m").test(s), `${f} keeps no copy of ${n}`));
  }
});
console.log(`bytes.test.js: ${n} checks passed`);
