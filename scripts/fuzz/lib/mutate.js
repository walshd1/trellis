/* Mutations for the fuzzer (docs/testing-fuzz.md "Mutations"): text, bytes and JSON values, all driven by a seeded Rng
 * (lib/rng.js) so every mutated input can be rebuilt from (seed, target, iteration).
 *   mutateText(rng, s, corpus)   byte/char flips, truncation, deletion, duplication, splicing in other corpus entries,
 *                                nasty tokens (unicode edge cases, prototype keys, separators, huge numbers, bad dates), long runs
 *   mutateBytes(rng, u8, corpus) bit/byte flips, truncation, splices, little-endian integer fields set to extremes
 *   mutateValue(rng, v, corpus)  a JSON-like value with one or more nodes replaced (wrong types, deep nesting, huge arrays,
 *                                own __proto__ / constructor keys, extreme numbers, nasty strings), keys deleted or duplicated
 *   mutate(rng, input, corpus)   dispatch on the input's type; NASTY_STRINGS, nastyValue(rng)
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";

const NASTY_STRINGS = [
  "", " ", "\u0000", "\u0000\u0001\u0002", "\uFFFE", "\uFFFF", "\uD800", "\uDFFF", "\uDBFF\uDFFF", "\u202E", "\u200B", "\u00A0",
  "\uFEFF", "\u2028", "\u2029", "👨‍👩‍👧‍👦", "🏳️‍🌈", "e\u0301", "İ", "ß", "Ⅻ", "\r", "\n", "\r\n", "\t", "\\", "\"", "'", "`", ",", ";", "|",
  "__proto__", "constructor", "prototype", "toString", "hasOwnProperty", "valueOf", "__defineGetter__",
  "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "javascript:alert(1)", "]]>", "<![CDATA[", "<!--", "&amp;", "&#0;", "&#xD800;",
  "%00", "%2e%2e%2f", "../", "..\\", "/etc/passwd", "C:\\Windows", "${7*7}", "{{7*7}}", "%s%n", "\x1b[31m",
  "0", "-0", "1e309", "-1e309", "NaN", "Infinity", "9007199254740993", "99999999999999999999999", "0x10", "1.7976931348623157e308",
  "0000-00-00", "9999-12-31T25:61", "2026-02-30", "1969-12-31T23:59:59Z", "275760-09-13", "+275760-09-13T00:00:00Z", "2026-13-01",
  "T", "Z", "P", "PT", "P9999999Y", "R/", "FREQ=", "RRULE:FREQ=SECONDLY;INTERVAL=0", "BEGIN:VEVENT", "END:VCALENDAR",
  "*", "**", "#", "##", "- [ ]", "---", "@", "!", "^", "~", "+", "(", ")", "[", "]", "{", "}", "((((((((", "))))))))", "\\u0000",
];

const PROTO_JSON = ['{"__proto__":{"polluted":1}}', '{"constructor":{"prototype":{"polluted":1}}}', '{"__proto__":null}', '{"prototype":{"polluted":1}}'];

/** A deeply nested JSON value (arrays or objects) depth levels deep. */
function deep(rng, depth) {
  let v = rng.chance(0.5) ? 1 : "x";
  for (let i = 0; i < depth; i++) v = rng.chance(0.5) ? [v] : { a: v };
  return v;
}

/** A nasty string: a listed one, a long run, or a repeated token. */
function nastyString(rng) {
  const r = rng.int(10);
  if (r < 6) return rng.pick(NASTY_STRINGS);
  if (r < 8) return rng.pick(["a", "€", "\uD83D\uDE00", " ", "\n", "x,", "&", "<b>"]).repeat(rng.pick([300, 5000, 70000]));
  return rng.pick(NASTY_STRINGS).repeat(rng.range(2, 200));
}

/** A nasty JSON value of any type. */
function nastyValue(rng) {
  switch (rng.int(12)) {
    case 0: return null;
    case 1: return rng.pick([0, -0, -1, 1.5, 2 ** 31, -(2 ** 53), 2 ** 53 + 2, 1e308, -1e308, 4e-324, 8.64e15, 8.64e15 + 1]);
    case 2: return rng.chance(0.5);
    case 3: case 4: return nastyString(rng);
    case 5: return [];
    case 6: return {};
    case 7: return deep(rng, rng.pick([20, 200, 3000]));
    case 8: return JSON.parse(rng.pick(PROTO_JSON)); // own __proto__ / constructor keys, as JSON.parse makes them
    case 9: return Array.from({ length: rng.pick([1000, 20000]) }, (_, i) => (rng.chance(0.5) ? i : { id: String(i) }));
    case 10: return [null, 1, "a", {}, []];
    default: return { id: nastyString(rng), title: nastyString(rng) };
  }
}

/** Mutate a string: one to four edits. */
function mutateText(rng, s, corpus) {
  s = String(s);
  const n = rng.range(1, 4);
  for (let k = 0; k < n; k++) {
    const len = s.length, at = rng.int(len + 1);
    switch (rng.int(12)) {
      case 0: if (len) { const i = rng.int(len); s = s.slice(0, i) + String.fromCharCode(s.charCodeAt(i) ^ (1 << rng.int(16))) + s.slice(i + 1); } break;
      case 1: s = s.slice(0, rng.int(len + 1)); break; // truncate
      case 2: { const b = rng.int(len + 1); s = s.slice(0, b) + s.slice(b + rng.int(Math.max(1, len - b) + 1)); break; } // delete a range
      case 3: { const b = rng.int(len + 1), e = Math.min(len, b + rng.int(200)); s = s.slice(0, at) + s.slice(b, e).repeat(rng.range(1, 30)) + s.slice(at); break; } // duplicate
      case 4: case 5: s = s.slice(0, at) + nastyString(rng) + s.slice(at); break;
      case 6: { const o = corpus && corpus.length ? corpus[rng.int(corpus.length)] : ""; const t = typeof o === "string" ? o : ""; const b = rng.int(t.length + 1); s = s.slice(0, at) + t.slice(b, b + rng.int(500)) + s.slice(at); break; } // splice
      case 7: { const lines = s.split("\n"); const i = rng.int(lines.length); lines.splice(rng.int(lines.length + 1), 0, lines[i]); if (rng.chance(0.3)) lines.splice(rng.int(lines.length), 1); s = lines.join("\n"); break; }
      case 8: s = s.replace(/\d+/g, m => (rng.chance(0.3) ? rng.pick(["0", "-1", "99999999999", "1e309", m + m, "NaN", ""]) : m)); break;
      case 9: s = s.replace(/[,;:="\n|\t]/g, m => (rng.chance(0.1) ? rng.pick([",", ";", "\"", "\n", "", "\r", "\t", "\\"]) : m)); break;
      case 10: if (len && len < 200000) s = s.repeat(rng.range(2, 6)); break;
      default: s = s.slice(0, at) + rng.pick(["\uD800", "\u0000", "\uFFFF", "\u202E", "🙂", "\r"]) + s.slice(at);
    }
  }
  return s.length > 2_000_000 ? s.slice(0, 2_000_000) : s;
}

/** Mutate bytes: one to four edits (bit flips, truncation, splices, extreme integer fields). */
function mutateBytes(rng, u8, corpus) {
  let b = Uint8Array.from(u8);
  const n = rng.range(1, 4);
  for (let k = 0; k < n; k++) {
    const len = b.length;
    switch (rng.int(8)) {
      case 0: if (len) b[rng.int(len)] ^= 1 << rng.int(8); break;
      case 1: if (len) b[rng.int(len)] = rng.pick([0, 0xff, 0x7f, 0x80, 0x50, 0x4b]); break;
      case 2: b = b.slice(0, rng.int(len + 1)); break;
      case 3: if (len >= 4) { const i = rng.int(len - 3); const v = rng.pick([0, 0xffffffff, 0x7fffffff, 0x80000000, 1, len, len * 2]); b[i] = v & 255; b[i + 1] = (v >>> 8) & 255; b[i + 2] = (v >>> 16) & 255; b[i + 3] = (v >>> 24) & 255; } break;
      case 4: if (len >= 2) { const i = rng.int(len - 1); const v = rng.pick([0, 0xffff, 0x7fff, 1, 8, 99]); b[i] = v & 255; b[i + 1] = v >>> 8; } break;
      case 5: { const o = corpus && corpus.length ? corpus[rng.int(corpus.length)] : null; if (o instanceof Uint8Array && o.length) { const s = rng.int(o.length), e = Math.min(o.length, s + rng.int(400)), at = rng.int(len + 1); const nb = new Uint8Array(len + e - s); nb.set(b.subarray(0, at)); nb.set(o.subarray(s, e), at); nb.set(b.subarray(at), at + e - s); b = nb; } break; }
      case 6: { const at = rng.int(len + 1), cnt = rng.range(1, 64); const nb = new Uint8Array(len + cnt); nb.set(b.subarray(0, at)); for (let i = 0; i < cnt; i++) nb[at + i] = rng.int(256); nb.set(b.subarray(at), at + cnt); b = nb; break; }
      default: if (len) { const s = rng.int(len), e = Math.min(len, s + rng.int(64)); b.fill(rng.int(256), s, e); }
    }
  }
  return b;
}

/** The paths of a JSON-like value's nodes (at most limit), each as a list of keys. */
function paths(v, limit = 400) {
  const out = [[]], stack = [[v, []]];
  while (stack.length && out.length < limit) {
    const [x, p] = stack.pop();
    if (x && typeof x === "object") for (const k of Object.keys(x)) { const q = p.concat(Array.isArray(x) ? +k : k); out.push(q); if (out.length >= limit) break; stack.push([x[k], q]); }
  }
  return out;
}

/** A deep copy of a JSON-like value that keeps own __proto__ keys (as JSON.parse would). */
const clone = v => JSON.parse(JSON.stringify(v === undefined ? null : v));

/** Set (or delete with del) the node at path p of root; returns the new root. Own "__proto__" keys are defined, not assigned. */
function setAt(root, p, val, del) {
  if (!p.length) return val;
  let x = root;
  for (let i = 0; i < p.length - 1; i++) x = x[p[i]];
  const k = p[p.length - 1];
  if (del) { if (Array.isArray(x)) x.splice(+k, 1); else delete x[k]; }
  else Object.defineProperty(x, k, { value: val, writable: true, enumerable: true, configurable: true });
  return root;
}

/** Number(v), or NaN when v cannot be converted (an object whose "toString" key the mutations replaced). */
const toNum = v => { try { return Number(v); } catch (e) { return NaN; } };

/** Mutate a JSON-like value: one to three node edits. */
function mutateValue(rng, v, corpus) {
  let root = clone(v);
  const n = rng.range(1, 3);
  for (let k = 0; k < n; k++) {
    const ps = paths(root), p = rng.pick(ps);
    let cur = root; for (const key of p) cur = cur == null ? cur : cur[key];
    const r = rng.int(10);
    if (r < 4) root = setAt(root, p, nastyValue(rng));
    else if (r === 4 && p.length) root = setAt(root, p, null, true);
    else if (r === 5 && cur && typeof cur === "object" && !Array.isArray(cur)) setAt(root, p.concat(rng.pick(["__proto__", "constructor", "prototype", "toString", "hasOwnProperty", nastyString(rng)])), nastyValue(rng));
    else if (r === 6 && Array.isArray(cur) && cur.length) { const i = rng.int(cur.length); cur.splice(rng.int(cur.length + 1), 0, ...Array.from({ length: rng.pick([1, 2, 50]) }, () => clone(cur[i]))); }
    else if (r === 7 && typeof cur === "string") root = setAt(root, p, mutateText(rng, cur, corpus));
    else if (r === 8) root = setAt(root, p, rng.pick([String(JSON.stringify(cur === undefined ? null : cur)).slice(0, 2000), [cur], cur && typeof cur === "object" ? Object.values(cur) : { v: cur }, typeof cur === "number" ? String(cur) : toNum(cur)]));
    else if (typeof cur === "number") root = setAt(root, p, rng.pick([cur + 1, -cur, cur * 1e6, Math.floor(cur / 1000), NaN, -1, 0]));
    else root = setAt(root, p, nastyValue(rng));
  }
  return root;
}

/** Mutate any input: strings as text, Uint8Array as bytes, other values as JSON. */
function mutate(rng, input, corpus) {
  if (typeof input === "string") return mutateText(rng, input, corpus);
  if (input instanceof Uint8Array) return mutateBytes(rng, input, corpus);
  return mutateValue(rng, input, corpus);
}

module.exports = { NASTY_STRINGS, nastyString, nastyValue, mutateText, mutateBytes, mutateValue, mutate, clone, paths, setAt, deep };
