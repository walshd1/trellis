/* The bundled libraries (scripts/lib-bundle.js → app/lib/hpke.js, app/lib/yjs.js): each is the installed packages and
 * nothing else, it is current, and it gives the same answers as the packages do: for HPKE the RFC 9180 test vector of
 * the suite the app uses, for Yjs updates made by one opened by the other.
 * Run: node --test scripts/lib-bundle.test.js (CI: the tooling tier). */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const LB = require("./lib-bundle.js");

const out = file => path.join(LB.LIB, file);
const HB = { OUT: out("hpke.js") };
const hex = s => new Uint8Array(Buffer.from(s, "hex"));
const suiteOf = H => new H.CipherSuite({ kem: new H.DhkemP256HkdfSha256(), kdf: new H.HkdfSha256(), aead: new H.Aes256Gcm() });

test("HPB-01 each bundled library is what the generator makes from the installed packages, at the lockfile's versions", () => {
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package-lock.json"), "utf8")).packages;
  assert.deepEqual(LB.BUNDLES.map(b => b.file), ["hpke.js", "yjs.js"]);
  for (const b of LB.BUNDLES) {
    const text = fs.readFileSync(out(b.file), "utf8");
    assert.equal(text, LB.build(b), "run node scripts/lib-bundle.js");
    for (const [name, p] of Object.entries(LB.packages(b))) { assert.equal(p.version, lock["node_modules/" + name].version); assert.match(lock["node_modules/" + name].integrity, /^sha512-/); assert.ok(text.includes(`${name} ${p.version}`), "the header names the version"); }
  }
});
test("HPB-02 every file of a bundle is a file of its packages, byte for byte, and nothing reaches outside them", () => {
  for (const b of LB.BUNDLES) {
    const pk = LB.packages(b), t = fs.readFileSync(out(b.file), "utf8");
    const ids = [...t.matchAll(/^"([^"\n]+)": \[\{/gm)].map(m => m[1]);
    assert.ok(ids.length > 15, b.file + ": the module table is there");
    for (const id of ids) {
      const name = b.pkgs.find(n => id.startsWith(n + "/")); assert.ok(name, id + " belongs to one of the packages");
      const code = fs.readFileSync(path.join(pk[name].dir, id.slice(name.length + 1)), "utf8").trimEnd();
      assert.ok(t.includes(`function (module, exports, require) {\n${code}\n}]`), id + " is in the bundle unchanged");
    }
    const { strip } = require("./strip-comments.js"), bare = strip(t);
    assert.ok(!/\bimport\s*\(/.test(bare), "no dynamic import");
    const outside = [...bare.matchAll(/\brequire\(\s*["']([^"'.][^"']*)["']\s*\)/g)].map(m => m[1]).filter(s => !b.pkgs.some(n => s === n || s.startsWith(n + "/")));
    assert.deepEqual([...new Set(outside)], b.refuse, b.file + ": the only outside names are the Node fallbacks the bundle answers with an error");
  }
});
test("HPB-03 the bundle and the packages open each other's messages; a changed context does not open", async () => {
  const B = suiteOf(require(HB.OUT)), P = suiteOf(require("@hpke/core"));
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const te = new TextEncoder(), info = te.encode("i"), aad = te.encode("a"), msg = te.encode("a key");
  for (const [from, to] of [[B, P], [P, B]]) {
    const { ct, enc } = await from.seal({ recipientPublicKey: kp.publicKey, info }, msg, aad);
    assert.deepEqual(new Uint8Array(await to.open({ recipientKey: kp, enc, info }, ct, aad)), msg);
    await assert.rejects(to.open({ recipientKey: kp, enc, info }, ct, te.encode("b")));
    await assert.rejects(to.open({ recipientKey: kp, enc, info: te.encode("j") }, ct, aad));
  }
});
test("HPB-04 RFC 9180 appendix A.3.1 (DHKEM(P-256, HKDF-SHA256), HKDF-SHA256, AES-128-GCM, base mode): the bundle opens the RFC's first ciphertext", async () => {
  const H = require(HB.OUT), s = new H.CipherSuite({ kem: new H.DhkemP256HkdfSha256(), kdf: new H.HkdfSha256(), aead: new H.Aes128Gcm() });
  const skR = await s.kem.importKey("raw", hex("f3ce7fdae57e1a310d87f1ebbde6f328be0a99cdbcadf4d6589cf29de4b8ffd2").buffer, false);
  const pt = await s.open({ recipientKey: skR, enc: hex("04a92719c6195d5085104f469a8b9814d5838ff72b60501e2c4466e5e67b325ac98536d7b61a1af4b78e5b7f951c0900be863c403ce65c9bfcb9382657222d18c4").buffer, info: hex("4f6465206f6e2061204772656369616e2055726e").buffer },
    hex("5ad590bb8baa577f8619db35a36311226a896e7342a6d836d8b7bcd2f20b6c7f9076ac232e3ab2523f39513434").buffer, hex("436f756e742d30").buffer);
  assert.equal(Buffer.from(pt).toString("utf8"), "Beauty is truth, truth beauty");
});
test("HPB-05 Yjs: the bundle and the package apply each other's updates and end with the same text and the same state", () => {
  const B = require(out("yjs.js")), P = require("yjs");
  const a = new B.Doc({ gc: false }), b = new P.Doc({ gc: false }); a.clientID = 11; b.clientID = 12;
  a.getText("t").insert(0, "hello world"); P.applyUpdate(b, B.encodeStateAsUpdate(a));
  b.getText("t").insert(5, ", dear"); a.getText("t").delete(0, 1); a.getText("t").insert(10, "!");
  B.applyUpdate(a, P.encodeStateAsUpdate(b)); P.applyUpdate(b, B.encodeStateAsUpdate(a));
  assert.equal(a.getText("t").toString(), b.getText("t").toString());
  assert.equal(a.getText("t").toString(), "ello, dear world!");
  assert.deepEqual(Buffer.from(B.encodeStateAsUpdate(a)), Buffer.from(P.encodeStateAsUpdate(b)));
});
