// Strings listed in locales/lazy.json are not in the English catalogue embedded at start-up, so the code that shows one
// must carry its English: LX("key", "English"), a prefix helper called the same way, or a file-local `const EN = {key:
// "English"}` table its helper falls back to. Without it the key itself is shown ("errHttp": ai-writer.js did that).
// Run: node app/test/lazy-strings.test.js
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const lazy = JSON.parse(fs.readFileSync(path.join(root, "locales", "lazy.json"), "utf8"));
const keys = [].concat(...Object.values(lazy).filter(Array.isArray));
const exact = new Set(keys.filter(k => !k.endsWith("*"))), prefixes = keys.filter(k => k.endsWith("*")).map(k => k.slice(0, -1));
const isLazy = k => exact.has(k) || prefixes.some(p => k.startsWith(p));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));

/** The calls in source text s that show a lazy key with no English: [full key]. */
function bare(s) {
  const helpers = { LX: "", L: "" }; // helper name → the key prefix it adds
  for (const m of s.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*LXP\("([^"]+)"\)/g)) helpers[m[1]] = m[2];
  for (const m of s.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:AFA\.it\b|\([^)]*\)\s*=>\s*AFA\.it\()/g)) helpers[m[1]] = "afa.";
  const table = (s.match(/const EN = \{(.*?)\};/s) || [])[1] || ""; const local = new Set([...table.matchAll(/(?:^|,)\s*"?([\w.]+)"?\s*:/g)].map(m => m[1]));
  const out = [];
  for (const [h, p] of Object.entries(helpers)) {
    const re = new RegExp("(?<![\\w.$])" + h + "\\(\"([\\w.\\-]+)\"\\s*([,)])\\s*([^,)]{0,3})", "g");
    for (const m of s.matchAll(re)) { const k = p + m[1]; if (isLazy(k) && !(m[2] === "," && /^["'`]/.test(m[3])) && !local.has(m[1])) out.push(k); }
  }
  return out;
}

let n = 0; const t = (name, fn) => { fn(); n++; };
t("LZS-01 the scan sees a lazy key shown without its English, through LX, a prefix helper and AFA.it", () => {
  const k = [...exact].find(x => x.startsWith("afa.")); assert.ok(k, "lazy.json lists an afa.* key");
  const short = k.slice(4);
  assert.deepEqual(bare(`toast(LX("${k}"));`), [k]);
  assert.deepEqual(bare(`const IT = LXP("afa."); toast(IT("${short}", 0, { n: 1 }));`), [k]);
  assert.deepEqual(bare(`const IT = AFA.it; toast(IT("${short}"));`), [k]);
  assert.deepEqual(bare(`toast(LX("${k}", "English"));`), []);
  assert.deepEqual(bare(`const EN = { ${short}: "English" }; const IT = (k, fb, v) => AFA.it(k, fb || EN[k], v); toast(IT("${short}"));`), []);
  assert.deepEqual(bare(`toast(LX("nav.inbox"));`), []); // an embedded key needs none
});
t("LZS-02 no script shows a lazy string without its English", () => {
  const bad = walk(path.join(root, "js")).flatMap(f => bare(fs.readFileSync(f, "utf8")).map(k => path.relative(root, f) + ": " + k));
  assert.deepEqual(bad, []);
});
console.log(`lazy-strings.test.js: ${n} checks passed`);
