/* Token-safe JavaScript comment stripper (no dependencies). Used by scripts/build-web.js (every build target ships its
 * js/ and lib/ files without comments), by scripts/startup-metrics.js (the comment-stripped size it reports beside the
 * token-byte start-up weight) and by scripts/comment-metrics.js.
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

const isDigit = c => c >= "0" && c <= "9";
const isBlank = c => c === " " || c === "\t";

/* The stripper's state st: s the source, n its length, i the next character, out what is kept so far, last the kind of
 * the last significant token: "word" (its text in lastWord), "num", "str", "close" (")" or "]"), "brace" ("}"), "op"
 * (anything else); braces: per open "{" in code, true when it opens a template substitution ${. */
/** Keep the source up to end as one token of kind last (without a kind: the last token stays what it was). */
function keep(st, end, last) { st.out += st.s.slice(st.i, end); st.i = end; if (last) st.last = last; }
const atLineStart = st => st.out.length === 0 || st.out[st.out.length - 1] === "\n";
/** Whether a "/" here starts a regular expression: where an expression is expected, not after a value. */
const expectsExpression = st => st.last === "op" || st.last === "brace" || (st.last === "word" && RE_AFTER_WORD.has(st.lastWord));
/** The first index from k on whose character test() refuses (at most n). */
function skip(st, k, test) { while (k < st.n && test(st.s[k])) k++; return k; }

/** A removed comment (body, st.i already after it): what has to stay of the line or the gap it was in. */
function closeGap(st, body, block) {
  const { s, n } = st;
  if (atLineStart(st)) { // nothing before it on its line: drop the line when nothing follows either
    const k = skip(st, st.i, isBlank);
    if (k < n && s[k] !== "\n" && s[k] !== "\r") return;
    st.i = k; if (s[st.i] === "\r") st.i++; if (s[st.i] === "\n") st.i++;
  } else if (block && /[\n\r\u2028\u2029]/.test(body)) st.out += "\n";
  else if (block && st.i < n && !isSpace(s[st.i])) st.out += " ";
}
function comment(st) {
  const { s, n, i } = st, block = s[i + 1] === "*";
  const end = block ? s.indexOf("*/", i + 2) : s.indexOf("\n", i + 2);
  const stop = end < 0 ? n : block ? end + 2 : end, body = s.slice(i, stop);
  if (block && (body[2] === "!" || /@license|@preserve/.test(body))) { keep(st, stop); return; }
  let k = st.out.length; while (k > 0 && isBlank(st.out[k - 1])) k--;
  st.out = st.out.slice(0, k); st.i = stop;
  closeGap(st, body, block);
}
function quoted(st) {
  const { s, n } = st, quote = s[st.i];
  let k = st.i + 1; while (k < n && s[k] !== quote && s[k] !== "\n") k += s[k] === "\\" ? 2 : 1;
  keep(st, k + 1, "str");
}
/** Template text from st.i on, up to the closing "`" or a "${": after the opening "`", and after the "}" that closes a
 *  substitution. */
function templateText(st) {
  const { s, n } = st;
  for (let k = st.i; k < n; k++) {
    if (s[k] === "\\") k++;
    else if (s[k] === "`") { keep(st, k + 1, "str"); return; }
    else if (s[k] === "$" && s[k + 1] === "{") { keep(st, k + 2, "op"); st.braces.push(true); return; }
  }
  keep(st, n);
}
function template(st) { keep(st, st.i + 1); templateText(st); }
function regExp(st) {
  const { s, n } = st;
  let k = st.i + 1, inClass = false;
  for (; k < n && s[k] !== "\n"; k++) {
    if (s[k] === "\\") k++;
    else if (s[k] === "/" && !inClass) break;
    else if (s[k] === "[") inClass = true;
    else if (s[k] === "]") inClass = false;
  }
  keep(st, skip(st, k + 1, isIdent), "str"); // with its flags
}
function slash(st) {
  const next = st.s[st.i + 1];
  if (next === "/" || next === "*") comment(st);
  else if (expectsExpression(st)) regExp(st);
  else keep(st, st.i + 1, "op");
}
function openBrace(st) { st.braces.push(false); keep(st, st.i + 1, "op"); }
function closeBrace(st) {
  const ofTemplate = st.braces.pop();
  keep(st, st.i + 1, ofTemplate ? undefined : "brace");
  if (ofTemplate) templateText(st);
}
function close(st) { keep(st, st.i + 1, "close"); }
/** What starts with a character that has no row in BY_CHARACTER: white space, a number, a word or an operator. */
function other(st) {
  const { s, i } = st, c = s[i], d = s[i + 1];
  if (isSpace(c)) keep(st, i + 1);
  else if (isDigit(c) || (c === "." && isDigit(d || ""))) keep(st, skip(st, i + 1, x => /[\w.]/.test(x)), "num");
  else if (isIdent(c) || c === "#") { const end = skip(st, i + 1, isIdent); st.lastWord = s.slice(i, end); keep(st, end, "word"); }
  else if ((c === "+" || c === "-") && d === c) keep(st, i + 2, "close"); // a ++ / -- is mostly postfix: "/" after it divides
  else keep(st, i + 1, "op");
}
const BY_CHARACTER = new Map([["/", slash], ["'", quoted], ['"', quoted], ["`", template], ["{", openBrace], ["}", closeBrace], [")", close], ["]", close]]);

/** src → the same source without comments (see the header for what is kept). */
function strip(src) {
  const s = String(src), st = { s, n: s.length, i: 0, out: "", last: "op", lastWord: "", braces: [] };
  if (s.startsWith("#!")) { const e = s.indexOf("\n"); keep(st, e < 0 ? st.n : e); }
  while (st.i < st.n) (BY_CHARACTER.get(s[st.i]) || other)(st);
  return st.out;
}
/** UTF-8 bytes of src without comments. */
const codeBytes = src => Buffer.byteLength(strip(src));

module.exports = { strip, codeBytes };

if (require.main === module) {
  const f = process.argv[2]; if (!f) { console.error("usage: node scripts/strip-comments.js FILE"); process.exit(2); }
  process.stdout.write(strip(require("node:fs").readFileSync(f, "utf8")));
}
