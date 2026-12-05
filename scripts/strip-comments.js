/* Token-safe JavaScript comment stripper (no dependencies). Used by scripts/build-web.js (every build target ships its
 * js/ and lib/ files without comments), by the start-up code weight measure (app/test/perf-app.js startupWeight(),
 * scripts/codemap.js, app/test/startup.test.js) and by scripts/comment-metrics.js.
 *
 * What it guarantees: strings, template literals (with nested ${…}) and regular-expression literals pass through
 * byte for byte; no identifier is renamed or removed (js/core/render-perf.js builds a Worker from fn.toString(), so the
 * stripped code must still run as written). Removed: line comments and block comments, except a leading "#!" line and
 * licence comments ("/*!" or "@license"), which are kept. A block comment that spans lines becomes a line break (so
 * automatic semicolon insertion sees the same code); one on a single line becomes a space where two tokens would
 * otherwise touch. Lines left empty by a removed comment are dropped. scripts/build-web.test.js checks every shipped
 * file: it still parses and its token stream (TypeScript scanner) equals the source's minus the comments.
 *
 * API: strip(src) → string; codeBytes(src) → UTF-8 byte length of strip(src). CLI: node scripts/strip-comments.js FILE. */
"use strict";

/* Keywords after which "/" starts a regular expression (an expression is expected next). */
const RE_AFTER_WORD = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
const isIdent = c => /[\w$\u0080-\uffff]/.test(c);
const isSpace = c => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\v" || c === "\f" || c === "\u00a0" || c === "\ufeff";

/** src → the same source without comments (see the header for what is kept). */
function strip(src) {
  const s = String(src); const n = s.length; let out = ""; let i = 0;
  // last significant token: "word" (with its text), "num", "str", "close" (")" or "]"), "brace" ("}"), "op" (anything else)
  let last = "op", lastWord = "";
  const braces = []; // per open "{" in code: true when it opens a template substitution ${
  if (s.startsWith("#!")) { const e = s.indexOf("\n"); out = e < 0 ? s : s.slice(0, e); i = e < 0 ? n : e; }
  const trimTail = () => { let k = out.length; while (k > 0 && (out[k - 1] === " " || out[k - 1] === "\t")) k--; out = out.slice(0, k); };
  const atLineStart = () => out.length === 0 || out[out.length - 1] === "\n";
  function template() { // s[i] is "`" or we resume after "}" closing a substitution; copies up to the closing "`" or a "${"
    while (i < n) {
      const c = s[i];
      if (c === "\\") { out += s.slice(i, i + 2); i += 2; continue; }
      if (c === "`") { out += c; i++; last = "str"; return; }
      if (c === "$" && s[i + 1] === "{") { out += "${"; i += 2; braces.push(true); last = "op"; return; }
      out += c; i++;
    }
  }
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === "/" && (d === "/" || d === "*")) {
      const block = d === "*"; const end = block ? s.indexOf("*/", i + 2) : s.indexOf("\n", i + 2);
      const stop = end < 0 ? n : block ? end + 2 : end; const body = s.slice(i, stop);
      if (block && (body[2] === "!" || /@license|@preserve/.test(body))) { out += body; i = stop; continue; }
      trimTail(); i = stop;
      if (atLineStart()) { // nothing before it on its line: drop the line when nothing follows either
        let k = i; while (k < n && (s[k] === " " || s[k] === "\t")) k++;
        if (k >= n || s[k] === "\n" || s[k] === "\r") { i = k; if (s[i] === "\r") i++; if (s[i] === "\n") i++; }
      } else if (block && /[\n\r\u2028\u2029]/.test(body)) out += "\n";
      else if (block && i < n && !isSpace(s[i])) out += " ";
      continue;
    }
    if (c === "'" || c === '"') {
      let k = i + 1; while (k < n && s[k] !== c && s[k] !== "\n") k += s[k] === "\\" ? 2 : 1;
      out += s.slice(i, k + 1); i = k + 1; last = "str"; continue;
    }
    if (c === "`") { out += c; i++; template(); continue; }
    if (c === "/") {
      const regex = last === "op" || last === "brace" || (last === "word" && RE_AFTER_WORD.has(lastWord));
      if (regex) {
        let k = i + 1, cls = false;
        while (k < n) { const x = s[k]; if (x === "\\") { k += 2; continue; } if (x === "\n") break; if (cls) { if (x === "]") cls = false; } else if (x === "[") cls = true; else if (x === "/") break; k++; }
        k++; while (k < n && isIdent(s[k])) k++; // flags
        out += s.slice(i, k); i = k; last = "str"; continue;
      }
      out += c; i++; last = "op"; continue;
    }
    if (c === "{") { braces.push(false); out += c; i++; last = "op"; continue; }
    if (c === "}") {
      const t = braces.pop(); out += c; i++;
      if (t) template(); else last = "brace";
      continue;
    }
    if (c === ")" || c === "]") { out += c; i++; last = "close"; continue; }
    if (isSpace(c)) { out += c; i++; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(d || ""))) { let k = i + 1; while (k < n && /[\w.]/.test(s[k])) k++; out += s.slice(i, k); i = k; last = "num"; continue; }
    if (isIdent(c) || c === "#") { let k = i + 1; while (k < n && isIdent(s[k])) k++; lastWord = s.slice(i, k); out += lastWord; i = k; last = "word"; continue; }
    if ((c === "+" || c === "-") && d === c) { out += c + d; i += 2; last = "close"; continue; } // a ++ / -- is mostly postfix: "/" after it divides
    out += c; i++; last = "op";
  }
  return out;
}
/** UTF-8 bytes of src without comments. */
const codeBytes = src => Buffer.byteLength(strip(src));

module.exports = { strip, codeBytes };

if (require.main === module) {
  const f = process.argv[2]; if (!f) { console.error("usage: node scripts/strip-comments.js FILE"); process.exit(2); }
  process.stdout.write(strip(require("node:fs").readFileSync(f, "utf8")));
}
