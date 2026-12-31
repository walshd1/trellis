/* Fuzz target "sanitizer": js/security/sanitizer.js (Sanitizer.html, the one HTML sanitiser) and the Markdown renderer's
 * output (notesMarkdownHTML) in the real page (Chromium through Playwright, lib/browser.js). Inputs are HTML / Markdown
 * strings: classic XSS vectors, mutation-XSS shapes, entity and control-character spellings, mutated by the text mutator;
 * and (newer strategies) random trees of elements that switch the parser's mode or namespace (svg / math / mglyph /
 * annotation-xml, raw-text and RCDATA elements, tables, templates) with hostile leaves, those fragments inside Markdown
 * constructs (link labels and addresses, reference definitions, autolinks, code, tables, lists, inline math, the app's
 * [[task:id|label]] and ::: blocks), and the vectors with their schemes and event attributes re-spelled (entities with and
 * without ";", leading zeros, &colon; / &Tab; / &NewLine;, control characters inside the scheme).
 * Inputs: strings; corpus: the vectors below.
 * Properties: the output, parsed in an inert document (DOMParser: no scripts run, and the page's DOM safety net does not
 * see it), has no script-capable element (script, iframe, object, embed, svg, math, style, form, base, meta, link,
 * template), no on* attribute or srcdoc, and no javascript: / vbscript: / data: link (data:image only in img src); the same
 * holds after the output is parsed and serialised again (mutation XSS) and after a second pass; Sanitizer.html stays
 * roughly linear (1.5 s plus 5 ms per kB at most: deep unclosed markup once took 90 s in the browser's own parser).
 * Node + Playwright, mode "main", skipped by --ci unless --browser (docs/testing-fuzz.md). Tests: app/test/fuzz-sanitizer.smoke.js. */
"use strict";
const B = require("../lib/browser.js");
const { PropertyError } = require("../lib/check.js");

const VECTORS = [
  "<script>__pwn()</script>", "<img src=x onerror=__pwn()>", "<IMG SRC=\"javascript:__pwn();\">", "<a href=\"javascript:__pwn()\">x</a>", "<a href=\"jav&#x09;ascript:__pwn()\">x</a>",
  "<a href=\" &#14;  javascript:__pwn()\">x</a>", "<a href=\"JaVaScRiPt:__pwn()\">x</a>", "<a href=\"vbscript:msgbox(1)\">x</a>", "<a href=\"data:text/html,<script>__pwn()</script>\">x</a>",
  "<svg><script>__pwn()</script></svg>", "<svg onload=__pwn()>", "<math><mtext><table><mglyph><style><img src=x onerror=__pwn()>", "<iframe srcdoc=\"<script>__pwn()</script>\"></iframe>",
  "<object data=\"javascript:__pwn()\"></object>", "<embed src=\"javascript:__pwn()\">", "<form action=\"javascript:__pwn()\"><button>x</button></form>", "<button formaction=\"javascript:__pwn()\">x</button>",
  "<details open ontoggle=__pwn()>", "<body onload=__pwn()>", "<style>@import 'javascript:__pwn()';</style>", "<div style=\"background:url(javascript:__pwn())\">x</div>",
  "<noscript><p title=\"</noscript><img src=x onerror=__pwn()>\">", "<template><img src=x onerror=__pwn()></template>", "<!--<img src=x onerror=__pwn()>-->", "<![CDATA[<img src=x onerror=__pwn()>]]>",
  "<p id=\"</p><img src=x onerror=__pwn()>\">", "<textarea><img src=x onerror=__pwn()></textarea>", "<title><img src=x onerror=__pwn()></title>", "<select><style><img src=x onerror=__pwn()>",
  "<a href=\"&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;__pwn()\">x</a>", "<img src=\"data:image/svg+xml,<svg onload=__pwn()>\">", "<base href=\"javascript:/\">", "<meta http-equiv=refresh content=\"0;url=javascript:__pwn()\">",
  "<link rel=import href=x>", "<input autofocus onfocus=__pwn()>", "<video><source onerror=__pwn()></video>", "<a href=\"\u0000javascript:__pwn()\">x</a>", "<a href=\"java\nscript:__pwn()\">x</a>",
  "<img src=`x` onerror=__pwn()>", "<img/src=x/onerror=__pwn()>", "<a\u000chref=javascript:__pwn()>x</a>", "<scr<script>ipt>__pwn()</scr</script>ipt>", "<x onclick=__pwn()>x</x>",
  "[x](javascript:__pwn())", "![x](javascript:__pwn())", "[x](JAVASCRIPT:__pwn())", "<javascript:__pwn()>", "[x]( javascript:__pwn() )", "[a](data:text/html;base64,PHNjcmlwdD4=)",
  "```\n<script>__pwn()</script>\n```", "`<img src=x onerror=__pwn()>`", "> <img src=x onerror=__pwn()>", "- [ ] <svg onload=__pwn()>", "| a |\n|---|\n| <img src=x onerror=__pwn()> |",
  "<a href=\"https://ok.example\" onmouseover=\"__pwn()\">ok</a>", "<p>plain <b>bold</b> <a href=\"https://x.example\">link</a></p>", "<img src=\"data:image/png;base64,iVBORw0KGgo=\">", "<a href=\"//evil.example\">x</a>",
  "<a href=\"attachment:abc\">x</a>", "<span title=\"&quot;&gt;&lt;script&gt;__pwn()&lt;/script&gt;\">x</span>", "<div id=x class=\"y\" role=\"z\">x</div>", "<input type=checkbox checked disabled>",
];

/* ---------- the newer strategies (structured markup, Markdown wrappers, URL spellings) ---------- */
// elements that switch the HTML parser into another mode or namespace (raw text, RCDATA, foreign content, tables, templates)
const CONTEXT = ["svg", "math", "mtext", "mglyph", "malignmark", "annotation-xml encoding=\"text/html\"", "foreignObject", "desc", "title", "style", "noscript", "template", "table", "select", "textarea", "xmp", "noembed", "noframes", "iframe", "plaintext", "p", "a href=\"#\"", "form", "option", "details open", "image", "font color=red", "isindex", "listing", "keygen"];
const EVIL = ["<img src=x onerror=__pwn()>", "<script>__pwn()</script>", "<a href=\"javascript:__pwn()\">j</a>", "<iframe srcdoc=\"<script>__pwn()</script>\">", "<svg onload=__pwn()>", "<style>*{x:expression(__pwn())}</style>", "</style><img src=x onerror=__pwn()>", "--><img src=x onerror=__pwn()>", "]]><img src=x onerror=__pwn()>", "</textarea><img src=x onerror=__pwn()>", "<!--", "<![CDATA[", "<?xml x?>", "</p>", "</svg>", "</math>"];
const ATTRS = ["onerror", "onload", "onfocus", "onanimationstart", "href", "src", "xlink:href", "action", "formaction", "srcdoc", "style", "srcset", "data", "is", "id", "name", "attributename", "values", "from", "to", "begin"];
/** Ways to spell "javascript:" that a browser still reads as the scheme. */
function jsScheme(rng) {
  const base = rng.pick(["javascript:", "JaVaScRiPt:", "vbscript:", "data:text/html,", "data:image/svg+xml,"]);
  return base.split("").map(ch => {
    const r = rng.int(12);
    if (r === 0) return "&#" + ch.charCodeAt(0) + ";";
    if (r === 1) return "&#x" + ch.charCodeAt(0).toString(16) + ";";
    if (r === 2) return "&#0000" + ch.charCodeAt(0) + rng.pick([";", ""]);
    if (r === 3 && ch === ":") return rng.pick(["&colon;", "&#58", "%3A"]);
    if (r === 4) return ch + rng.pick(["&Tab;", "&NewLine;", "\t", "\n", "\r", "&#x09;"]);
    return ch;
  }).join("");
}
/** A random tree of context-switching elements with hostile leaves and attributes. */
function tree(rng, depth) {
  if (depth > 6 || rng.chance(0.25)) return rng.chance(0.5) ? rng.pick(EVIL) : `<${rng.pick(["a", "img", "svg", "animate", "set", "use", "x"])} ${rng.pick(ATTRS)}="${rng.chance(0.6) ? jsScheme(rng) + "__pwn()" : "__pwn()"}">`;
  const open = rng.pick(CONTEXT), tag = open.split(" ")[0];
  const kids = Array.from({ length: rng.range(1, 3) }, () => tree(rng, depth + 1)).join(rng.pick(["", " ", "\n"]));
  return `<${open}>${kids}${rng.chance(0.7) ? `</${tag}>` : ""}`;
}
/** A fragment placed inside a Markdown construct (link label or address, reference definition, autolink, code, table,
 * list, quote, heading, inline math, the app's own [[task:id|label]] and ::: blocks). */
function mdWrap(rng, h) {
  const u = jsScheme(rng) + "__pwn()";
  switch (rng.int(14)) {
    case 0: return `[${h}](https://ok.example)`;
    case 1: return `[x](<${u}>)`;
    case 2: return `[x][r]\n\n[r]: ${u}`;
    case 3: return `<${u}>`;
    case 4: return "`" + h + rng.pick(["`", ""]) + " " + h;
    case 5: return "```\n" + h + rng.pick(["\n```", ""]) + "\n" + h;
    case 6: return `| a | b |\n|---|---|\n| ${h} | ${h.split("|").join("\\|")} |`;
    case 7: return `- [ ] ${h}\n  - ${h}`;
    case 8: return `> ${h}\n>\n> ${h}`;
    case 9: return `# ${h}\n${h}\n===`;
    case 10: return `${h}$ and $\n${h}\n$`;
    case 11: return `[[task:t1|${h}]] [[project:p1|${h}]]`;
    case 12: return `:::${rng.pick(["callout", "toggle", "columns", "gallery"])}\n${h}\n:::`;
    default: return `![${h}](${u}) [x](${u} "${h.replace(/"/g, "")}")`;
  }
}
/** A vector with its URL schemes and event attributes spelled differently. */
function reencode(rng, v) {
  return String(v).replace(/(javascript|vbscript|data):/gi, () => jsScheme(rng)).replace(/\son([a-z]+)=/gi, (m, e) => rng.pick([" on" + e + "=", "/on" + e + "=", "\n ON" + e.toUpperCase() + " = ", "\u000con" + e + "="]));
}

/** The check that runs inside the page for one input (its source is sent with every batch). */
const CHECK = `async (s) => {
  const BAD_TAGS = new Set(["SCRIPT", "IFRAME", "FRAME", "OBJECT", "EMBED", "SVG", "MATH", "STYLE", "FORM", "BASE", "META", "LINK", "TEMPLATE", "NOSCRIPT", "APPLET", "PORTAL"]);
  const URLS = ["href", "src", "action", "formaction", "xlink:href", "background", "poster", "data", "srcset", "ping", "cite", "longdesc", "lowsrc", "dynsrc"];
  const CTRL = /[\\u0000-\\u0020\\u007f-\\u00a0\\u1680\\u180e\\u2000-\\u2029\\u205f\\u3000\\ufeff]/g;
  const check = (html, where) => {
    if (typeof html !== "string") throw new Error(where + ": not a string");
    const doc = new DOMParser().parseFromString("<!doctype html><body>" + html, "text/html");
    for (const el of doc.body.querySelectorAll("*")) {
      const tag = el.tagName.toUpperCase();
      // the app's own MathML ($…$ in Markdown: .afe-imath) is the renderer's output, not the input's markup: its attributes are still checked
      if (BAD_TAGS.has(tag) && !(tag === "MATH" && el.closest(".afe-imath, .afe-math, .katex-mathml"))) throw new Error(where + ": a <" + tag.toLowerCase() + "> survived");
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase(), v = String(a.value).replace(CTRL, "").toLowerCase();
        if (n.startsWith("on") || n === "srcdoc") throw new Error(where + ": an " + n + " attribute survived on <" + tag.toLowerCase() + ">");
        if (URLS.includes(n) && /^(javascript|vbscript|livescript|mocha):/.test(v)) throw new Error(where + ": a " + v.split(":")[0] + ": URL survived in " + n);
        if (URLS.includes(n) && /^data:/.test(v) && !(tag === "IMG" && n === "src" && /^data:image\\//.test(v))) throw new Error(where + ": a data: URL survived in " + tag.toLowerCase() + " " + n);
        if (n === "style" && /expression\\(|javascript:|url\\(|@import|behavior:/.test(v)) throw new Error(where + ": a dangerous style survived");
      }
    }
    return doc.body.innerHTML;
  };
  const t0 = performance.now(), out = Sanitizer.html(s), ms = performance.now() - t0;
  if (ms > 1500 + s.length / 200) throw new Error("Slow: Sanitizer.html took " + Math.round(ms) + " ms for " + s.length + " characters");
  const again = check(out, "html");
  check(again, "html re-serialised");
  check(Sanitizer.html(out), "html twice");
  if (typeof notesMarkdownHTML === "function" && s.length < 50000) { const md = notesMarkdownHTML(s); check(md, "markdown"); }
}`;

let P = null;
/** One page for every input. */
async function page() { if (!P) P = await B.open(); return P.page; }
const toFail = (i, f) => ({ iter: i, fail: { sig: `${f.name}: ${f.message.replace(/<[^>]*>/g, "<_>").replace(/\d+/g, "N").slice(0, 120)}`, name: f.name, message: f.message, stack: f.stack } });

module.exports = {
  mode: "main",
  ci: 300,
  timeoutMs: 60000,
  corpus: () => VECTORS.slice(),
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const k = rng.int(10);
    let s;
    if (k < 4) { // the first strategy: text mutations of the vectors
      s = M.mutateText(rng, rng.pick(c), c);
      if (rng.chance(0.3)) s = rng.pick(c) + s;
      if (rng.chance(0.1)) s = s.repeat(1 + rng.int(50));
      return s;
    }
    if (k < 6) s = tree(rng, 0); // structured markup: parser-context and namespace confusion
    else if (k < 8) s = mdWrap(rng, rng.chance(0.5) ? tree(rng, 0) : rng.pick(c)); // HTML inside Markdown constructs
    else s = reencode(rng, rng.pick(c)); // URL and attribute spellings
    if (rng.chance(0.2)) s = M.mutateText(rng, s, c);
    return s;
  },
  async setup() { await page(); },
  async teardown() { if (P) await P.close(); P = null; },
  /** One input (fixtures, --only): a batch of one. */
  async run(s) {
    const [[, f]] = await B.batch(await page(), CHECK, [[0, s]]);
    if (f) throw new PropertyError(f.message);
  },
  /** Many inputs in batches of 100 inside the page → the failures, with their inputs. */
  async runBatch(list) {
    const pg = await page(), out = [];
    for (let k = 0; k < list.length; k += 100) {
      const part = list.slice(k, k + 100);
      for (const [i, f] of await B.batch(pg, CHECK, part)) if (f) out.push(Object.assign(toFail(i, f), { input: list.find(x => x[0] === i)[1] }));
    }
    return out;
  },
};
