/* Seed corpora for the fuzz targets from the existing unit tests and fixtures (docs/testing-fuzz.md "Corpus"), so the fuzzer
 * starts from realistic files without copying them:
 *   constsOf(testFile, names)  → {name: value} of top-level `const NAME = <literal expression>;` in an app test file, evaluated
 *                                with the names harvested before it in scope (literals, arrays joined into text, objects); others are skipped
 *   stringsOf(testFile, min)   → the plain string literals of at least min characters in a test file
 *   fixture(rel, bin?)         → the text (or bytes) of app/test/fixtures/<rel>
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const TEST = path.join(__dirname, "..", "..", "..", "app", "test");

/** The source of a top-level const initializer: from after "=" to the ";" that closes it at bracket depth 0. */
function initializer(src, name) {
  const m = new RegExp(`^const ${name} = `, "m").exec(src);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 0, q = null;
  const start = i;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") q = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === ";" && depth === 0) return src.slice(start, i);
    else if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; }
  }
  return null;
}

/** Top-level consts of a test file, evaluated alone (no access to the test's other names). */
function constsOf(file, names) {
  const src = fs.readFileSync(path.join(TEST, file), "utf8"), out = {};
  for (const n of names) {
    const init = initializer(src, n);
    if (init == null) continue;
    try { out[n] = new Function(...Object.keys(out), `"use strict"; return (${init});`)(...Object.values(out)); } catch (e) { /* refers to other names: skipped */ }
  }
  return out;
}

/** Plain string literals of at least min characters ('…', "…", `…` without ${}). */
function stringsOf(file, min = 30) {
  const src = fs.readFileSync(path.join(TEST, file), "utf8"), out = [];
  const re = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.|\$(?!\{))*`/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].length < min + 2) continue;
    try { out.push(new Function(`"use strict"; return ${m[0]};`)()); } catch (e) { /* not a literal */ }
  }
  return out;
}

const fixture = (rel, bin) => { const b = fs.readFileSync(path.join(TEST, "fixtures", rel)); return bin ? new Uint8Array(b) : b.toString("utf8"); };

module.exports = { constsOf, stringsOf, fixture, TEST };
