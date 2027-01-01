/* No handler drops an error without a word (clean code audit UB-05): an empty `catch {}` in app/js, app/src/lib or server/src
 * says why in a comment on its line, or it reports the error. What a failure hides from the person (an edit not stored, a
 * removal that did not happen) is not a reason: show it or log it. An IndexedDB transaction that waits for `oncomplete` also
 * listens for `onabort`: a full disk at commit time fires only that, so without it the caller waits for ever. Run: node app/test/silent-catch.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const ROOT = path.join(__dirname, "..", "..");
/** The line numbers (from 1) of the empty handlers in text with no comment inside and none after them on the line. */
const silent = text => text.split("\n").flatMap((l, i) => [...l.matchAll(/\bcatch\s*(?:\(\w+\)\s*)?\{\s*\}/g)].filter(m => !/\/\/|\/\*/.test(l.slice(m.index))).map(() => i + 1));
const files = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(dir + "/" + e.name) : /\.js$/.test(e.name) ? [dir + "/" + e.name] : []));

assert.deepStrictEqual(silent("try { a(); } catch (e) {}\ntry { a(); } catch {} b();\ntry { a(); } catch (e) { /* why */ }\ntry { a(); } catch (e) {} // why\ntry { a(); } catch (e) { log(e); }"), [1, 2]);
console.log("  ok - SIL-01 a silent handler is found; one with a reason or a report is not");
const all = ["app/js", "app/src/lib", "server/src"].flatMap(files); assert.ok(all.length > 300, "the sources were found");
assert.deepStrictEqual(all.flatMap(f => silent(fs.readFileSync(path.join(ROOT, f), "utf8")).map(n => `${f}:${n}`)), [], "say why in a comment, or report the error");
console.log("  ok - SIL-02 none of " + all.length + " files drops an error without a reason");
/** The lines where a transaction's oncomplete is set with no onabort from two lines before to two lines after. */
const deaf = text => { const L = text.split("\n"); return L.flatMap((l, i) => (/\b(?:tx|t)\.oncomplete\s*=/.test(l) && !L.slice(Math.max(0, i - 2), i + 3).some(x => /\.onabort\s*=/.test(x)) ? [i + 1] : [])); };
assert.deepStrictEqual(deaf("tx.oncomplete = a; tx.onerror = b;\n\n\ntx.oncomplete = a;\ntx.onerror = tx.onabort = b;"), [1]);
assert.deepStrictEqual(all.flatMap(f => deaf(fs.readFileSync(path.join(ROOT, f), "utf8")).map(n => `${f}:${n}`)), [], "listen for onabort too");
console.log("  ok - SIL-03 every IndexedDB transaction that is waited for also ends when it is aborted");
console.log("silent-catch.test.js: 3 checks passed");
