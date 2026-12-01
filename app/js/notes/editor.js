/* Trellis block editor for notes and pages (AFE; behaviour modelled on AppFlowy's public documentation and release notes only:
 * AppFlowy is AGPL-3.0, no code copied). Markdown in, Markdown out: blocks (headings, lists, to-dos, quotes, callouts, code, math,
 * tables, toggles, columns, images and files, dividers), the slash menu, inline marks, @date / @remind, find and replace, and
 * registries other files extend (AFE.registerSlash / registerBlock / registerBlockMenu / registerKey / registerBlockLink,
 * MD_LAYERS). Module notes: CONTRACT.md, notes chapter, "Module notes kept out of start-up files".
 * Globals: AFE (window.AFE). Registers: AFTER, DRAWER_BEFORE, DRAWER_AFTER, MD_LAYERS. Loads at start-up.
 * Tests: test/appflowy-editor.smoke.js, test/appflowy-pages.smoke.js, test/docs-editor.smoke.js, test/docs-embeds.smoke.js,
 * test/wave10-ui.smoke.js, test/wave11-notes.smoke.js, test/ui-extra.smoke.js. */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const IT = LXP("afe.");
  /** HTML-escape text (core.js esc where loaded, else a local escape for the editor running alone). */
  const E = s => (typeof esc === "function" ? esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const $1 = $; // core.js
  const $all = $$;
  const ZW = /\u200b/g;
  const COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
  const CALLOUTS = { note: "💡", tip: "🌱", important: "📌", warning: "⚠️", caution: "🛑" };
  const LANGS = ["", "bash", "c", "cpp", "csharp", "css", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "mermaid", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "yaml"];
  const LANG_ALIAS = { js: "javascript", ts: "typescript", py: "python", sh: "bash", shell: "bash", yml: "yaml", md: "markdown", "c++": "cpp", cs: "csharp", rb: "ruby", rs: "rust", kt: "kotlin" };
  const CDN = {
    katex: "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js",
    katexCss: "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css",
    mermaid: "https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js"
  };
  /* rtc (SUP-03 / SUP-06): SHA-384 of the exact pinned files (SRI); a file that doesn't match is refused by the browser and
     the feature falls back (built-in MathML, "diagram preview unavailable"). */
  const SRI = {
    katex: "sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8",
    katexCss: "sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV",
    mermaid: "sha384-WmdflGW9aGfoBdHc4rRyWzYuAjEmDwMdGdiPNacbwfGKxBW/SO6guzuQ76qjnSlr"
  };

  /* registries (see the header) */
  const EXT_BLOCKS = []; const PREVIEWS = {}; const KEY_HOOKS = []; const LINK_HOOKS = []; const MENU_HOOKS = [];
  /* live co-editing (step S7, js/spaces/live-edit.js): {change(st) after every change of an editor's content, keep(node) → true for
     a top-level block that holds a live session (patchState leaves its node in place)} */
  const LIVE_HOOKS = [];
  const liveKeep = n => LIVE_HOOKS.some(h => { try { return !!(h.keep && h.keep(n)); } catch (e) { return false; } });
  const extLine = ln => { for (const x of EXT_BLOCKS) { if (!x.line) continue; const m = x.line.exec(ln); if (m) return { x, m }; } return null; };
  const extFence = lang => EXT_BLOCKS.find(x => x.fence && x.fence === lang) || null;
  /** An extension block (AFE.registerBlock) as HTML: its own render(md, mode), wrapped with its id and, in edit mode, its Markdown so htmlToMd can write it back; a render error shows the source. */
  function extHTML(b, mode) {
    const x = EXT_BLOCKS.find(y => y.id === b.id); let inner = "";
    try { inner = x ? x.render(b.md, mode, b.m || null) || "" : ""; } catch (e) { console.error(e); inner = `<span class="muted">${E(b.md)}</span>`; }
    return `<div class="afe-ext afe-ext-${E(b.id)}" data-ext="${E(b.id)}"${mode === "edit" ? ` contenteditable="false" data-md="${E(b.md)}"` : ` data-src="${E(b.md)}"`}>${inner}</div>`;
  }

  /* ======================================================================
     1. URL SAFETY AND ATTACHMENTS
     ====================================================================== */
  const attData = id => (window.W5BRich && W5BRich.attData ? W5BRich.attData(id) || "" : "");
  const safeImg = s => /^data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(s) || /^blob:/i.test(s) || /^https?:\/\/[^\s"'<>]+$/i.test(s);
  /** Whether a stored link or media address may be used: http(s), mailto, attachment:<id>, data: media or blob:. */
  const safeHref = s => /^(https?:|mailto:)/i.test(s) || /^attachment:[A-Za-z0-9_-]+$/.test(s) || /^data:(image|audio|video|application\/pdf)[^"'<>\s]*$/i.test(s) || /^blob:/i.test(s);
  /** Resolve a stored src (attachment:<id>, https, data, blob) to something the browser can load, or "". */
  function srcOf(src) {
    src = String(src || "");
    if (src.startsWith("attachment:")) { const id = src.slice(11); const t = S && S.tasks && S.openId && S.tasks[S.openId]; const a = t && (t.attachments || []).find(x => x.id === id); return attData(id) || (a && typeof attSrc === "function" ? attSrc(a) : "") || ""; }
    return safeHref(src) || safeImg(src) ? src : "";
  }
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

  /* ======================================================================
     2. INLINE MARKDOWN → HTML  (mode "edit" = editor DOM, "view" = read-only/preview)
     ====================================================================== */
  const MATH_INL = /(^|[^\\$\w])\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/g;
  const DATE_RE = /@(date|remind)\((\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\)/g;
  function atom(md, cls, html, extra) { return `<span class="afe-atom ${cls}" contenteditable="false" data-md="${E(md)}"${extra || ""}>${html}</span>`; }
  /** A date chip's label in the interface language (Today / Tomorrow / weekday / date, plus the time when given). @param {string} d YYYY-MM-DD @param {string} [tm] HH:MM */
  function dateLabel(d, tm) {
    const dt = new Date(d + "T" + (tm || "12:00")); if (isNaN(dt)) return d;
    let lang = "en"; try { lang = document.documentElement.lang || navigator.language || "en"; } catch (e) {}
    const o = { weekday: "short", month: "short", day: "numeric" }; if (d.slice(0, 4) !== String(todayStr()).slice(0, 4)) o.year = "numeric";
    let s; try { s = dt.toLocaleDateString(lang, o); } catch (e) { s = d; }
    return tm ? s + " " + tm : s;
  }
  /** Inline Markdown → HTML for one line (bold, italic, code, links, mentions, dates, math, colours, footnotes, wiki links, inline extensions), escaping everything else; mode "edit" adds the atoms the editor needs to round-trip. */
  function inl(src, mode) {
    let s = String(src == null ? "" : src).replace(ZW, "");
    const keep = []; const K = h => { keep.push(h); return "\u0002" + (keep.length - 1) + "\u0003"; };
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!$|=~<>])/g, (m, c) => K(E(c)));
    s = s.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (m, f, c) => K(`<code>${E(c)}</code>`));
    s = s.replace(MATH_INL, (m, p, tex) => p + K(atom("$" + tex + "$", "afe-imath", mathHTML(tex, false))));
    s = s.replace(DATE_RE, (m, kind, d, tm) => K(atom(m, "afe-date" + (kind === "remind" ? " afe-remind" : ""), (kind === "remind" ? "⏰ " : "📅 ") + E(dateLabel(d, tm)), ` data-date="${d}"${tm ? ` data-time="${tm}"` : ""}`)));
    s = s.replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]\n]+))?\]\]/gi, (m, kind, id, label) => {
      const o = typeof S !== "undefined" ? (kind.toLowerCase() === "task" ? S.tasks[id] : S.projects[id]) : null; const lbl = label || (o && (o.title || o.name)) || id;
      if (mode === "edit") return K(atom(m, "afe-tlink", E(lbl)));
      return K(kind.toLowerCase() === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${E(id)}">${E(lbl)}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${E(id)}">${E(lbl)}</a>`);
    });
    s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"\n]*)")?\)/g, (m, alt, src, title) => { const r = srcOf(src); if (!r) return m; const im = parseImgAlt(alt); return K(`<img src="${E(r)}" alt="${E(im.cap)}"${src.startsWith("attachment:") ? ` data-att="${E(src.slice(11))}"` : ""}${im.w ? ` data-w="${E(im.w)}" style="width:${E(cssW(im.w))}"` : ""}>`); });
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"([^"\n]*)")?\)/g, (m, txt, href, title) => {
      if (!safeHref(href)) return K(E(txt));
      const real = href.startsWith("attachment:") ? srcOf(href) || "#" : href;
      if (title === "mention") return K(`<a href="${E(real)}" class="afe-mention" title="mention" data-href="${E(href)}"${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}><span class="afe-fav" aria-hidden="true">${E((hostOf(href) || "?").slice(0, 1).toUpperCase())}</span>${inl(txt, mode)}</a>`);
      return K(`<a href="${E(real)}"${href !== real ? ` data-href="${E(href)}"` : ""}${title ? ` title="${E(title)}"` : ""}${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}>${inl(txt, mode)}</a>`);
    });
    s = s.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)\u0002]+[^\s<).,;:!?\u0002])/g, (m, p, u) => p + K(`<a href="${E(u)}"${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}>${E(u)}</a>`));
    let h = E(s);
    /* the few inline HTML tags Trellis writes */
    for (let i = 0; i < 3; i++) {
      h = h.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, "<u>$1</u>");
      h = h.replace(/&lt;span class=&quot;afe-c-([a-z]+)&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g, (m, c, x) => (COLORS.includes(c) ? `<span class="afe-c-${c}">${x}</span>` : m));
      h = h.replace(/&lt;mark class=&quot;afe-bg-([a-z]+)&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/g, (m, c, x) => (COLORS.includes(c) ? `<mark class="afe-bg-${c}">${x}</mark>` : m));
      h = h.replace(/&lt;(sub|sup|kbd)&gt;([\s\S]*?)&lt;\/\1&gt;/g, "<$1>$2</$1>");
    }
    h = h.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w_])__(?=\S)([\s\S]*?\S)__(?![\w])/g, "$1<strong>$2</strong>");
    h = h.replace(/(^|[^\\*])\*(?=[^\s*])([^*\n]*?[^\s*\\])\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^\\*])\*([^\s*])\*(?!\*)/g, "$1<em>$2</em>");
    h = h.replace(/(^|[^\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w])/g, "$1<em>$2</em>");
    h = h.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>").replace(/==(?=[^\s=])([^=\n]*?[^\s=])==/g, "<mark>$1</mark>");
    h = h.replace(/\n/g, "<br>");
    for (let i = 0; i < 4 && /\u0002\d+\u0003/.test(h); i++) h = h.replace(/\u0002(\d+)\u0003/g, (m, n) => keep[+n]);
    return h;
  }
  const cssW = w => (/^\d+$/.test(w) ? w + "px" : /^\d+%$/.test(w) ? w : "");
  /** Obsidian-style image alt: "caption|320|center" (width px or %, align left|center|right in any order). */
  function parseImgAlt(alt) {
    const parts = String(alt || "").split("|"); const o = { cap: parts[0] || "", w: "", align: "" };
    parts.slice(1).forEach(p => { p = p.trim(); if (/^\d+%?$/.test(p)) o.w = p; else if (/^(left|center|right)$/.test(p)) o.align = p; });
    return o;
  }
  const imgAlt = (cap, w, align) => [String(cap || "").replace(/[[\]|\n]/g, " ").trim()].concat(w ? [w] : [], align ? [align] : []).join("|");

  /* ======================================================================
     3. MATH (KaTeX from cdnjs when it loads; otherwise a built-in TeX → MathML subset that Chrome/Firefox/Safari render)
     ====================================================================== */
  const loaders = {};
  /** Load a script from the CDN once per key (vendored first where the build has it); resolves true or false, never rejects. */
  function loadScript(key, url) {
    if (loaders[key]) return loaders[key];
    loaders[key] = new Promise(res => {
      try { const s = document.createElement("script"); if (SRI[key]) { s.integrity = SRI[key]; s.crossOrigin = "anonymous"; } else if (/^https?:/i.test(url)) { res(false); return; } s.src = url; s.async = true; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); setTimeout(() => res(false), 15000); } catch (e) { res(false); }
    });
    return loaders[key];
  }
  const texOf = el => el.dataset.tex || (el.dataset.md || "").replace(/^\$+|\$+$/g, "");
  /** Load KaTeX on first use (not with AFE.noCdn) and re-render the math already on screen with it. */
  function wantKatex() {
    if (window.katex || AFE.noCdn) return;
    loadScript("katex", CDN.katex).then(ok => {
      if (!ok || !window.katex) return;
      try { if (!$1('link[data-afe="katex"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.integrity = SRI.katexCss; l.crossOrigin = "anonymous"; l.href = CDN.katexCss; l.dataset.afe = "katex"; document.head.appendChild(l); } } catch (e) {}
      $all(".afe-math, .afe-imath").forEach(el => { el.innerHTML = mathHTML(texOf(el), el.classList.contains("afe-math"), el.dataset.force === "1"); });
    });
  }
  const GREEK = "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega".split(" ");
  const GREEK_CH = "αβγδϵεζηθϑικλμνξπϖρστυϕφχψωΓΔΘΛΞΠΣΥΦΨΩ";
  const SYM = { cdot: "⋅", times: "×", div: "÷", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝", infty: "∞", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", iff: "⟺", implies: "⟹", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", cup: "∪", cap: "∩", emptyset: "∅", forall: "∀", exists: "∃", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", oint: "∮", ldots: "…", cdots: "⋯", dots: "…", circ: "∘", angle: "∠", perp: "⊥", parallel: "∥", neg: "¬", land: "∧", lor: "∨", deg: "°", prime: "′", ast: "∗", star: "⋆", langle: "⟨", rangle: "⟩", lbrace: "{", rbrace: "}", quad: " ", qquad: "  ", ",": " ", ";": " ", "!": "", " ": " " };
  const FUNCS = "sin cos tan cot sec csc log ln exp lim max min det gcd arcsin arccos arctan sinh cosh tanh".split(" ");
  /** A small TeX → MathML converter used until (or instead of) KaTeX: fractions, roots, scripts, Greek letters, operators and matrices. @param {string} tex @param {boolean} block display math */
  function texToMathML(tex, block) {
    let i = 0; const s = String(tex);
    const peek = () => s[i];
    function group() { // returns mathml for one atom
      while (s[i] === " ") i++;
      const c = s[i];
      if (c === undefined) return "";
      if (c === "{") { i++; const parts = []; while (i < s.length && s[i] !== "}") parts.push(script()); i++; return `<mrow>${parts.join("")}</mrow>`; }
      if (c === "\\") {
        i++; let name = ""; if (/[A-Za-z]/.test(s[i])) { while (/[A-Za-z]/.test(s[i] || "")) name += s[i++]; } else name = s[i++] || "";
        if (name === "frac" || name === "dfrac" || name === "tfrac") { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
        if (name === "sqrt") { if (s[i] === "[") { const j = s.indexOf("]", i); const idx = s.slice(i + 1, j); i = j + 1; const a = group(); return `<mroot>${a}<mn>${E(idx)}</mn></mroot>`; } return `<msqrt>${group()}</msqrt>`; }
        if (name === "text" || name === "mathrm" || name === "textrm" || name === "operatorname") { while (s[i] === " ") i++; if (s[i] === "{") { const j = s.indexOf("}", i); const t = s.slice(i + 1, j < 0 ? s.length : j); i = j < 0 ? s.length : j + 1; return name === "text" ? `<mtext>${E(t)}</mtext>` : `<mi mathvariant="normal">${E(t)}</mi>`; } return ""; }
        if (name === "mathbf" || name === "boldsymbol") return `<mstyle mathvariant="bold">${group()}</mstyle>`;
        if (name === "left" || name === "right" || name === "big" || name === "Big" || name === "displaystyle") { if (name === "left" || name === "right") { const d = s[i] === "\\" ? (i++, s[i++]) : s[i++]; return d === "." ? "" : `<mo>${E(d)}</mo>`; } return ""; }
        const g = GREEK.indexOf(name); if (g >= 0) return `<mi>${GREEK_CH[g]}</mi>`;
        if (FUNCS.includes(name)) return `<mi mathvariant="normal">${name}</mi>`;
        if (SYM[name] !== undefined) return /[∑∏∫∮]/.test(SYM[name]) ? `<mo largeop="true">${SYM[name]}</mo>` : /[ ]/.test(SYM[name]) ? `<mspace width="0.5em"/>` : `<mo>${SYM[name]}</mo>`;
        if ("{}_$%#&".includes(name)) return `<mo>${E(name)}</mo>`;
        return `<mi>${E(name)}</mi>`;
      }
      i++;
      if (/\d/.test(c)) { let n = c; while (/[\d.]/.test(s[i] || "")) n += s[i++]; return `<mn>${n}</mn>`; }
      if (/[A-Za-z]/.test(c)) return `<mi>${c}</mi>`;
      if (c === "}") return "";
      return `<mo>${E(c)}</mo>`;
    }
    function script() {
      let base = group();
      for (;;) {
        while (s[i] === " ") i++;
        if (s[i] === "^" || s[i] === "_") {
          const k = s[i++]; const a = group(); while (s[i] === " ") i++;
          if ((s[i] === "^" || s[i] === "_") && s[i] !== k) { i++; const b = group(); base = k === "_" ? `<msubsup>${base}${a}${b}</msubsup>` : `<msubsup>${base}${b}${a}</msubsup>`; }
          else base = k === "^" ? `<msup>${base}${a}</msup>` : `<msub>${base}${a}</msub>`;
        } else if (s[i] === "'") { i++; base = `<msup>${base}<mo>′</mo></msup>`; } else break;
      }
      return base;
    }
    const out = []; let guard = 0; while (i < s.length && guard++ < 5000) { if (s[i] === "}") { i++; continue; } out.push(script()); }
    void peek;
    return `<math${block ? ' display="block"' : ""}><mrow>${out.join("")}</mrow></math>`;
  }
  /* Formulas come from synced and imported notes, so their cost is bounded (red-team WEB-R3-02: KaTeX 0.16.9 renders a long
     \verb in quadratic time). A formula over MATH_MAX characters shows its start and a "Render anyway" button; KaTeX gets a
     small macro-expansion and size budget; and once KaTeX has spent MATH_BUDGET ms in one task, the remaining formulas of that
     render use the built-in (linear) MathML renderer instead of freezing the page. */
  const MATH_MAX = 4000, MATH_BUDGET = 1000, KATEX_OPTS = { throwOnError: false, output: "htmlAndMathml", maxExpand: 200, maxSize: 20 };
  let katexSpent = 0, katexReset = false;
  /** A formula as HTML: KaTeX when loaded, else the built-in MathML; empty and over-long formulas show a placeholder (force renders a long one). */
  function mathHTML(tex, block, force) {
    tex = String(tex || "").trim(); if (!tex) return `<span class="afe-math-empty">${E(IT("mathEmpty", "Empty formula"))}</span>`;
    if (!force && tex.length > MATH_MAX) return `<span class="afe-big"><code>${E(tex.slice(0, 80))}…</code> <span class="muted">${E(IT("mathBig", "This formula is too long to show automatically."))}</span> <button type="button" class="afe-big-go">${E(IT("renderAnyway", "Render anyway"))}</button></span>`;
    if (window.katex && typeof window.katex.renderToString === "function") {
      if (force || katexSpent < MATH_BUDGET) {
        const t0 = Date.now();
        try { return window.katex.renderToString(tex, Object.assign({ displayMode: !!block }, KATEX_OPTS)); } catch (e) {}
        finally { katexSpent += Date.now() - t0; if (!katexReset) { katexReset = true; setTimeout(() => { katexSpent = 0; katexReset = false; }, 0); } }
      }
    }
    else wantKatex();
    try { return texToMathML(tex, block); } catch (e) { return `<code>${E(tex)}</code>`; }
  }

  /* ======================================================================
     4. CODE HIGHLIGHTING (small built-in tokenizer) AND MERMAID
     ====================================================================== */
  const KW = {
    javascript: "await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield async",
    python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self",
    go: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false",
    rust: "as async await break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while",
    java: "abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws true false try void volatile while",
    sql: "select from where and or not insert into values update set delete create table drop alter join left right inner outer on group by order having limit as distinct null is in like between union case when then else end",
    bash: "if then else elif fi for while do done case esac function in return local export echo exit",
    css: "important media import from to"
  };
  KW.typescript = KW.javascript + " interface type enum implements private public readonly declare namespace abstract as";
  KW.c = KW.cpp = KW.csharp = KW.kotlin = KW.swift = KW.php = KW.ruby = KW.java + " fun val var let func def end elsif unless module require struct auto unsigned sizeof include define";
  /** Syntax-highlight code with the built-in keyword / string / comment / number tokenizer for the language (aliases resolved); returns escaped HTML with span classes. */
  function highlight(code, lang) {
    lang = LANG_ALIAS[lang] || lang;
    const kw = new Set((KW[lang] || "").split(" ").filter(Boolean)); const ci = lang === "sql";
    const hashCom = /^(python|bash|ruby|yaml)$/.test(lang), slashCom = !/^(python|bash|yaml|markdown|html|css|json|sql)$/.test(lang) || lang === "css";
    let out = "", i = 0; const s = String(code);
    const push = (cls, t) => { out += cls ? `<span class="afe-tk-${cls}">${E(t)}</span>` : E(t); };
    if (!lang || lang === "markdown" || lang === "mermaid") return E(s);
    while (i < s.length) {
      const rest = s.slice(i); let m;
      if (lang === "html" && (m = /^<!--[\s\S]*?(-->|$)/.exec(rest))) { push("com", m[0]); i += m[0].length; continue; }
      if (lang === "html" && (m = /^<\/?[A-Za-z][\w-]*/.exec(rest))) { push("kw", m[0]); i += m[0].length; continue; }
      if ((slashCom || lang === "css") && (m = /^\/\*[\s\S]*?(\*\/|$)/.exec(rest))) { push("com", m[0]); i += m[0].length; continue; }
      if (slashCom && lang !== "css" && (m = /^\/\/[^\n]*/.exec(rest))) { push("com", m[0]); i += m[0].length; continue; }
      if (hashCom && (m = /^#[^\n]*/.exec(rest))) { push("com", m[0]); i += m[0].length; continue; }
      if (lang === "sql" && (m = /^--[^\n]*/.exec(rest))) { push("com", m[0]); i += m[0].length; continue; }
      if ((m = /^("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?)/.exec(rest))) { push("str", m[0]); i += m[0].length; continue; }
      if ((m = /^\b\d[\d_.]*(?:e[+-]?\d+)?[a-z]*\b/i.exec(rest))) { push("num", m[0]); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_$][\w$]*/.exec(rest))) { const w = m[0]; push(kw.has(ci ? w.toLowerCase() : w) ? "kw" : /^[A-Z]/.test(w) && lang !== "sql" ? "type" : (s[i + w.length] === "(" ? "fn" : ""), w); i += w.length; continue; }
      push("", s[i]); i++;
    }
    return out;
  }
  /* Diagrams come from synced and imported notes, so their layout cost is bounded (red-team WEB-R3-01: a 4.7 KB flowchart
     under Mermaid's own 500-edge limit froze the page for 17 s). A diagram over MMD_MAX (source size, estimated edges or
     nodes; measured at well under a second of layout) shows a "Render anyway" button instead; Mermaid itself is initialised
     with a hard ceiling (MMD_HARD) that even "Render anyway" cannot pass. Diagrams render lazily, when they scroll into
     view, and one at a time with a pause between them, so a page full of them cannot lock the tab in one go. */
  const MMD_MAX = { chars: 4000, lines: 300, edges: 120, nodes: 150 }, MMD_HARD = { chars: 20000, edges: 250 };
  const MMD_ARROW = /<?(?:-{2,}|={2,}|-\.+-|~{3,}|\.-+|->>|->)[>xo]?(?:\|[^|\n]*\|)?/;
  /** Rough size of a Mermaid diagram (nodes, edges, lines), used to defer very large diagrams behind a button. */
  function mermaidSize(code) {
    const src = String(code || ""); let edges = 0, lines = 0; const nodes = new Set();
    src.split(/\n|;/).forEach(raw => {
      const ln = raw.replace(/%%.*$/, ""); if (!ln.trim()) return; lines++;
      const bare = ln.replace(/"[^"\n]*"|\[[^\]\n]*\]|\([^)\n]*\)|\{[^}\n]*\}|\|[^|\n]*\|/g, " ").replace(/:.*$/, ""); // labels and message text are not nodes
      const parts = bare.split(MMD_ARROW);
      for (let i = 0; i + 1 < parts.length; i++) edges += ((parts[i].match(/&/g) || []).length + 1) * ((parts[i + 1].match(/&/g) || []).length + 1);
      (bare.match(/[A-Za-z_][\w-]*/g) || []).forEach(w => nodes.add(w));
    });
    return { chars: src.length, lines, edges, nodes: nodes.size };
  }
  const mermaidTooBig = code => { const z = mermaidSize(code); return z.chars > MMD_MAX.chars || z.lines > MMD_MAX.lines || z.edges > MMD_MAX.edges || z.nodes > MMD_MAX.nodes; };
  let mermaidN = 0, mermaidInit = false, mmdBusy = false, mmdIO = null;
  const mmdQ = [];
  /** Render the next queued Mermaid diagram (skipping stale jobs), one at a time. */
  function mmdPump() {
    if (mmdBusy) return;
    let job; while ((job = mmdQ.shift()) && (job.el._afeJob !== job || !job.el.isConnected)) { /* stale: replaced or removed */ }
    if (!job) return;
    mmdBusy = true;
    const done = () => { mmdBusy = false; setTimeout(mmdPump, 50); }; // a pause between diagrams lets input and painting through
    try { Promise.resolve(job.run()).then(done, done); } catch (e) { done(); }
  }
  /** Queue a Mermaid render for when its element scrolls into view (IntersectionObserver; at once without it). */
  function mmdWhenVisible(el, job) {
    if (typeof IntersectionObserver !== "function") { job.queued = true; mmdQ.push(job); mmdPump(); return; }
    if (!mmdIO) mmdIO = new IntersectionObserver(es => es.forEach(en => { if (!en.isIntersecting) return; mmdIO.unobserve(en.target); const j = en.target._afeJob; if (j && !j.queued) { j.queued = true; mmdQ.push(j); mmdPump(); } }), { rootMargin: "300px" });
    mmdIO.unobserve(el); mmdIO.observe(el);
  }
  /** Render a ```mermaid block into el: the Mermaid library from the CDN (sandboxed SVG), a size guard with a Show button, and the source as a fallback on error. */
  function renderMermaid(el, code, force) {
    if (!el) return;
    code = String(code || "");
    const fail = () => { el.innerHTML = `<span class="muted">${E(IT("mermaidOff", "Diagram preview needs the Mermaid library, which could not be loaded here. The diagram source is kept."))}</span>`; el.dataset.state = "off"; };
    const have = () => !!(window.mermaid && typeof window.mermaid.render === "function");
    if (!have() && AFE.noCdn) { el._afeJob = null; fail(); return; }
    if (!force && mermaidTooBig(code)) {
      el._afeJob = null; el._afeSrc = code;
      el.innerHTML = `<span class="muted">${E(IT("mermaidBig", "This diagram is too large to show automatically."))}</span> <button type="button" class="afe-big-go">${E(IT("renderAnyway", "Render anyway"))}</button>`;
      el.dataset.state = "big"; return;
    }
    const job = { el, queued: false };
    job.run = () => (have() ? Promise.resolve(true) : loadScript("mermaid", CDN.mermaid).then(ok => ok && have())).then(ok => {
      if (!ok) { fail(); return; }
      if (!mermaidInit) { mermaidInit = true; try { if (typeof window.mermaid.initialize === "function") window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", maxTextSize: MMD_HARD.chars, maxEdges: MMD_HARD.edges, theme: document.body.classList.contains("dark") || matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default" }); } catch (e) {} }
      if (el._afeJob !== job) return; // re-rendered meanwhile
      const id = "afe-mmd-" + (++mermaidN);
      return Promise.resolve(window.mermaid.render(id, code)).then(r => { if (el._afeJob !== job) return; el.innerHTML = r && r.svg ? r.svg : String(r || ""); el.dataset.state = "ok"; }, () => { if (el._afeJob !== job) return; const z = mermaidSize(code); el.innerHTML = `<span class="muted">${z.edges > MMD_HARD.edges || z.chars > MMD_HARD.chars ? E(IT("mermaidHuge", "This diagram is too large to draw.")) : E(IT("mermaidErr", "This diagram has a syntax error."))}</span>`; el.dataset.state = "err"; });
    }).catch(fail);
    el._afeJob = job;
    if (!have() || el.dataset.state === "big") el.innerHTML = `<span class="muted">${E(IT("mermaidLoading", "Loading diagram preview…"))}</span>`;
    if (force) { job.queued = true; mmdQ.push(job); mmdPump(); } else mmdWhenVisible(el, job);
  }
  /* "Render anyway" on an over-limit diagram or formula (read view, previews and the editor alike) */
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(".afe-big-go"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const m = b.closest(".afe-mermaid"); if (m) { renderMermaid(m, m._afeSrc != null ? m._afeSrc : m.dataset.src || "", true); return; }
    const box = b.closest(".afe-math, .afe-imath"); if (!box) return;
    box.dataset.force = "1"; box.innerHTML = mathHTML(texOf(box), box.classList.contains("afe-math"), true);
  }, true);

  /* ======================================================================
     5. BLOCK PARSER (Markdown → block list)
     ====================================================================== */
  const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
  const SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
  const TMETA_RE = /^\s*<!--\s*trellis:table\b([^>]*?)-->\s*$/; // table extras line before a pipe table (column widths; js/notes/editor-tables.js)
  const TBL = () => window.W9UTable || null;
  const EMBED_RE = /^\s*\[([^\]\n]*)\]\((\S+)\s+"(file|video|audio|pdf|card)"\)\s*$/;
  const IMGLINE_RE = /^\s*!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"\n]*)")?\)\s*$/;
  const indentOf = s => s.replace(/\t/g, "    ").length;
  /** Whether line i starts a block other than a paragraph (fence, math, container, details, rule, heading, quote, list, table, image, extension). */
  function isStart(L, i) {
    const ln = L[i];
    return /^\s*(`{3,}|~{3,})/.test(ln) || /^\s*\$\$/.test(ln) || /^:{3,}\s*[a-z]+\s*$/i.test(ln) || /^\s*<details\b/i.test(ln) || /^\s{0,3}(?:-{3,}|\*{3,}|_{3,}|\*\s\*\s\*)\s*$/.test(ln) || /^#{1,6}\s/.test(ln) || /^\s{0,3}>/.test(ln) || LIST_RE.test(ln) || (ln.includes("|") && i + 1 < L.length && SEP_RE.test(L[i + 1])) || TMETA_RE.test(ln);
  }
  /** Split a Markdown table row into trimmed cells (outer pipes dropped, \| kept as a literal pipe). */
  const splitRow = r => { let x = r.trim(); if (x.startsWith("|")) x = x.slice(1); if (x.endsWith("|") && !x.endsWith("\\|")) x = x.slice(0, -1); return x.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|")); };
  /** Take the trailing block id (^abc123), alignment comment and leading direction mark off a line's text → {text, bid, dir, align}. */
  function stripMeta(text) { // trailing block id, trailing alignment comment and leading direction mark
    const o = { text: String(text || ""), bid: "", dir: "", align: "" };
    const m = /\s\^([a-z0-9]{4,12})\s*$/.exec(o.text); if (m) { o.bid = m[1]; o.text = o.text.slice(0, m.index); }
    const al = /\s*<!-- align:(left|center|right) -->\s*$/.exec(o.text); if (al) { o.align = al[1]; o.text = o.text.slice(0, al.index); }
    if (o.text[0] === "\u200f") { o.dir = "rtl"; o.text = o.text.slice(1); } else if (o.text[0] === "\u200e") { o.dir = "ltr"; o.text = o.text.slice(1); }
    return o;
  }
  function parse(src) { const L = String(src || "").replace(/\r\n?/g, "\n").split("\n"); return parseLines(L, 0, L.length); }
  /** Markdown lines [a, b) → top-level blocks [{t, a, b, …}] (paragraphs, headings, lists, code, math, quotes, callouts, toggles, columns, tables, media, extensions); the block editor's parser (AFE.parse). */
  function parseLines(L, a, b) {
    const out = []; let i = a;
    while (i < b) {
      const ln = L[i]; let m; const s0 = i;
      if (!ln.trim()) { i++; continue; }
      const push = (blk, next) => { blk.a = s0; blk.b = next; out.push(blk); i = next; };
      if ((m = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/.exec(ln))) {
        const f = m[1]; const close = new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$"); let j = i + 1; const body = [];
        while (j < b && !close.test(L[j])) body.push(L[j++]);
        const fx = extFence((m[2] || "").toLowerCase()); if (fx) { push({ t: "ext", id: fx.id, md: L.slice(i, Math.min(j + 1, b)).join("\n") }, Math.min(j + 1, b)); continue; }
        push({ t: "code", lang: (m[2] || "").toLowerCase(), text: body.join("\n") }, Math.min(j + 1, b)); continue;
      }
      if ((m = /^\s*\$\$(.*?)\$\$\s*$/.exec(ln)) && m[1].trim()) { push({ t: "math", tex: m[1].trim() }, i + 1); continue; }
      if (/^\s*\$\$\s*$/.test(ln) || /^\s*\$\$[^$]/.test(ln)) {
        const first = ln.replace(/^\s*\$\$/, ""); let j = i + 1; const body = first.trim() ? [first] : [];
        while (j < b && !/\$\$\s*$/.test(L[j])) body.push(L[j++]);
        if (j < b) { const last = L[j].replace(/\$\$\s*$/, ""); if (last.trim()) body.push(last); push({ t: "math", tex: body.join("\n").trim() }, j + 1); continue; }
      }
      if ((m = /^(:{3,})\s*([a-z]+)\s*$/i.exec(ln))) {
        const n = m[1].length, kind = m[2].toLowerCase(); let j = i + 1, depth = 0;
        for (; j < b; j++) { const mm = /^(:{3,})\s*([a-z]*)\s*$/i.exec(L[j]); if (!mm || mm[1].length !== n) continue; if (mm[2]) depth++; else if (depth) depth--; else break; }
        if (j < b || kind === "gallery" || kind === "columns" || kind === "column") {
          if (kind === "columns") { const inner = parseLines(L, i + 1, Math.min(j, b)); const cols = inner.filter(x => x.t === "column").map(x => x.blocks); push({ t: "cols", cols: cols.length ? cols : [inner] }, Math.min(j + 1, b)); continue; }
          if (kind === "column") { push({ t: "column", blocks: parseLines(L, i + 1, Math.min(j, b)) }, Math.min(j + 1, b)); continue; }
          if (kind === "gallery") { const imgs = []; for (let k = i + 1; k < Math.min(j, b); k++) L[k].replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (x, alt, src) => { imgs.push({ alt, src }); return x; }); push({ t: "gallery", imgs }, Math.min(j + 1, b)); continue; }
        }
      }
      if (/^\s*<details\b/i.test(ln)) {
        const one = /^\s*<details(\s+open)?\s*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>\s*$/i.exec(ln);
        if (one) { push(toggleBlk(!!one[1], one[2], parse(one[3])), i + 1); continue; }
        const open = /\bopen\b/i.test(ln); let j = i + 1, depth = 0, summary = "";
        const sm = /<summary>([\s\S]*?)<\/summary>/i.exec(ln); if (sm) summary = sm[1];
        else if (j < b && (m = /^\s*<summary>([\s\S]*?)<\/summary>\s*$/i.exec(L[j]))) { summary = m[1]; j++; }
        const start = j;
        for (; j < b; j++) { if (/^\s*<details\b/i.test(L[j])) depth++; else if (/^\s*<\/details>\s*$/i.test(L[j])) { if (depth) depth--; else break; } }
        push(toggleBlk(open, summary, parseLines(L, start, Math.min(j, b))), Math.min(j + 1, b)); continue;
      }
      if (/^\s{0,3}\*\s\*\s\*\s*$/.test(ln)) { push({ t: "hr", dots: true }, i + 1); continue; }
      if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { push({ t: "hr" }, i + 1); continue; }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { const x = stripMeta(m[2].replace(/\s+#+\s*$/, "")); push({ t: "h", level: m[1].length, text: x.text, bid: x.bid, dir: x.dir, align: x.align }, i + 1); continue; }
      const tmeta = TMETA_RE.exec(ln); const h0 = tmeta && i + 2 < b && L[i + 1].includes("|") && SEP_RE.test(L[i + 2]) ? i + 1 : i;
      if (L[h0].includes("|") && h0 + 1 < b && SEP_RE.test(L[h0 + 1])) {
        const head = splitRow(L[h0]); const meta = h0 > i && TBL() ? TBL().meta(tmeta[1]) : null; const align = splitRow(L[h0 + 1]).map(c => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : /^:-/.test(c) ? "left" : ""));
        let j = h0 + 2; const rows = []; while (j < b && L[j].includes("|") && L[j].trim()) rows.push(splitRow(L[j++]));
        const noHead = head.every(c => !c) && rows.length > 0;
        push({ t: "table", head: noHead ? rows[0].map(() => "") : head, rows, align, noHead, meta }, j); continue;
      }
      if (/^\s{0,3}>/.test(ln)) {
        let j = i; const body = []; while (j < b && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, ""));
        const cm = /^\[!(note|tip|important|warning|caution|info|success|danger|question)\][+-]?\s*(.*)$/i.exec(body[0] || "");
        if (cm) {
          const kind0 = cm[1].toLowerCase(); const kind = { info: "note", success: "tip", danger: "caution", question: "important" }[kind0] || kind0;
          let rest = cm[2].trim(), emoji = CALLOUTS[kind]; const em = /^(\p{Extended_Pictographic}(?:️|\u200d\p{Extended_Pictographic})*)\s*(.*)$/u.exec(rest);
          if (em) { emoji = em[1]; rest = em[2]; }
          const inner = (rest ? [rest] : []).concat(body.slice(1));
          push({ t: "callout", kind, emoji, blocks: parse(inner.join("\n")) }, j); continue;
        }
        push({ t: "quote", blocks: parse(body.join("\n")) }, j); continue;
      }
      if (LIST_RE.test(ln)) { const r = parseList(L, i, b); push(r.block, r.next); continue; }
      { const xl = extLine(ln); if (xl) { push({ t: "ext", id: xl.x.id, md: ln.trim(), m: xl.m }, i + 1); continue; } }
      if ((m = EMBED_RE.exec(ln))) { push({ t: "embed", kind: m[3], name: m[1], src: m[2] }, i + 1); continue; }
      if ((m = IMGLINE_RE.exec(ln)) && (m[1].includes("|") || m[3])) { const im = parseImgAlt(m[1]); push({ t: "img", cap: im.cap || m[3] || "", w: im.w, align: im.align, src: m[2] }, i + 1); continue; }
      const para = [ln]; let j = i + 1; while (j < b && L[j].trim() && !isStart(L, j)) para.push(L[j++]);
      const x = stripMeta(para.join("\n")); push({ t: "p", text: x.text, bid: x.bid, dir: x.dir, align: x.align }, j);
    }
    return out;
  }
  /** A toggle block record from a <details> summary (a summary written as <hN> becomes a toggle heading). */
  function toggleBlk(open, summary, blocks) {
    let level = 0; let text = String(summary || "").trim(); const hm = /^<h([1-3])>([\s\S]*?)<\/h\1>$/i.exec(text); if (hm) { level = +hm[1]; text = hm[2]; }
    return { t: "toggle", open, level, summary: text, blocks };
  }
  /** Parse a (nested) list starting at line i → {items, end}: bullets, numbers and to-dos with their indentation and child lists. */
  function parseList(L, i, b) {
    const items = []; let j = i;
    while (j < b) {
      const ln = L[j]; const m = LIST_RE.exec(ln);
      if (m) { const x = stripMeta(m[4]); items.push({ ind: indentOf(m[1]), ordered: /\d/.test(m[2]), task: m[3] === undefined ? null : m[3] !== " ", text: x.text, bid: x.bid, dir: x.dir, children: [] }); j++; continue; }
      if (!ln.trim()) { let k = j + 1; while (k < b && !L[k].trim()) k++; const n = k < b && LIST_RE.exec(L[k]); if (n && indentOf(n[1]) > 0) { j = k; continue; } break; }
      if (/^\s+\S/.test(ln) && items.length && !/^\s*(`{3,}|\$\$)/.test(ln)) { items[items.length - 1].text += "\n" + ln.trim(); j++; continue; }
      break;
    }
    const root = { children: [] }; const stack = [{ ind: -1, node: root }];
    for (const it of items) { while (stack.length > 1 && it.ind <= stack[stack.length - 1].ind) stack.pop(); stack[stack.length - 1].node.children.push(it); stack.push({ ind: it.ind, node: it }); }
    return { block: { t: "list", items: root.children }, next: j };
  }

  /* ======================================================================
     6. BLOCKS → HTML (edit DOM or read-only view)
     ====================================================================== */
  const dirAttr = (d, auto) => (d ? ` dir="${d}"` : auto ? ' dir="auto"' : "");
  const bidAttr = b => (b ? ` data-bid="${E(b)}"` : "");
  const alAttr = a => (/^(left|center|right)$/.test(a || "") ? ` data-align="${a}"` : "");
  /** List items → nested <ul>/<ol> HTML (to-dos with checkboxes), grouping runs of the same list kind. */
  function itemsHTML(items, mode) {
    let out = "", i = 0;
    while (i < items.length) {
      const ord = items[i].ordered; let run = "";
      while (i < items.length && items[i].ordered === ord) {
        const it = items[i++]; const kids = it.children.length ? itemsHTML(it.children, mode) : "";
        const attrs = (it.task !== null ? ' class="ux-task"' : "") + dirAttr(it.dir) + bidAttr(it.bid);
        run += `<li${attrs}>${it.task !== null ? `<input type="checkbox"${it.task ? " checked" : ""}${mode === "view" ? " disabled" : ""}>` : ""}${inl(it.text, mode) || (mode === "edit" && !kids ? "<br>" : "")}${kids}</li>`;
      }
      out += ord ? `<ol>${run}</ol>` : `<ul>${run}</ul>`;
    }
    return out;
  }
  const emptyP = () => '<p dir="auto"><br></p>';
  /** The code block's toolbar: language picker, copy and preview buttons (not editable). */
  function codeBar(lang) {
    const l = LANG_ALIAS[lang] || lang; const opts = LANGS.concat(l && !LANGS.includes(l) ? [l] : []);
    return `<div class="afe-code-bar" contenteditable="false"><select class="afe-code-lang" aria-label="${E(IT("codeLang", "Code language"))}">${opts.map(x => `<option value="${E(x)}"${x === l ? " selected" : ""}>${E(x || IT("plainText", "Plain text"))}</option>`).join("")}</select><button type="button" class="afe-code-copy">${E(IT("copy", "Copy"))}</button></div>`;
  }
  /** A file / video / audio / PDF / card embed block as HTML (the player, a card or a download link); the Markdown is kept on the element for round trips. */
  function embedHTML(b, mode) {
    const md = `[${b.name}](${b.src} "${b.kind}")`; const real = srcOf(b.src); const name = b.name || hostOf(b.src) || b.src;
    let inner = "";
    if (b.kind === "card") {
      const host = hostOf(b.src);
      inner = `<a class="afe-card-a" href="${E(real || "#")}" target="_blank" rel="noopener noreferrer"><span class="afe-card-ic" aria-hidden="true">${E((host || "?").slice(0, 1).toUpperCase())}</span><span class="afe-card-tx"><b>${E(name)}</b><span class="muted">${E(host || b.src)}</span></span></a>`;
    } else {
      const ok = !!real; const icon = { file: "📎", video: "🎬", audio: "🎵", pdf: "📄" }[b.kind];
      const link = `<a class="afe-file-a" href="${E(real || "#")}" target="_blank" rel="noopener noreferrer" download="${E(name)}">${icon} ${E(name)}</a>`;
      if (b.kind === "video" && ok) inner = `<video controls preload="${/^https?:/i.test(real) ? "none" : "metadata"}" src="${E(real)}"></video>${link}`;
      else if (b.kind === "audio" && ok) inner = `<audio controls preload="${/^https?:/i.test(real) ? "none" : "metadata"}" src="${E(real)}"></audio>${link}`;
      else if (b.kind === "pdf" && ok && !/^https?:/i.test(real)) { inner = `<object type="application/pdf" data-pdf="${E(real)}" aria-label="${E(name)}"></object>${link}`; setTimeout(pdfObjs, 0); } // R19-09
      else if (b.kind === "pdf" && ok && window.W10A && W10A.pdfUrlOk && W10A.pdfUrlOk(real)) inner = `<object class="w10a-pdf" type="application/pdf" data="${E(real)}" aria-label="${E(name)}"></object>${link}`; // w10a: PDF by web address where the CSP allows
      else inner = link + (ok ? "" : ` <span class="muted afe-small">${E(IT("fileMissing", "File not available on this device"))}</span>`);
    }
    return `<div class="afe-embed afe-e-${b.kind}"${mode === "edit" ? ` contenteditable="false" data-md="${E(md)}"` : ""}>${inner}</div>`;
  }
  /** An image block as HTML: the figure with its caption, width and alignment (attachments resolved; a missing image shows its name). */
  function figHTML(b, mode) {
    const real = srcOf(b.src); const md = `![${imgAlt(b.cap, b.w, b.align)}](${b.src})`;
    const img = real ? `<img src="${E(real)}" alt="${E(b.cap)}"${b.src.startsWith("attachment:") ? ` data-att="${E(b.src.slice(11))}"` : ""}>` : `<span class="afe-img-missing">${E(b.cap || IT("imgMissing", "Image not available"))}</span>`;
    return `<figure class="afe-fig" data-align="${E(b.align || "")}"${b.w ? ` style="width:${E(cssW(b.w))}"` : ""}${mode === "edit" ? ` contenteditable="false" data-md="${E(md)}" data-src="${E(b.src)}" data-w="${E(b.w || "")}" data-cap="${E(b.cap || "")}"` : ""}>${img}${b.cap ? `<figcaption>${E(b.cap)}</figcaption>` : ""}</figure>`;
  }
  /** An image gallery block (:::gallery) as HTML: a grid of its pictures, the Markdown kept for round trips. */
  function galleryHTML(b, mode) {
    const md = ":::gallery\n" + b.imgs.map(x => `![${x.alt}](${x.src})`).join("\n") + "\n:::";
    return `<div class="afe-gallery"${mode === "edit" ? ` contenteditable="false" data-md="${E(md)}"` : ""}>${b.imgs.map((x, k) => { const r = srcOf(x.src); return `<div class="afe-gal-i">${r ? `<img src="${E(r)}" alt="${E(x.alt)}">` : `<span class="afe-img-missing">${E(x.alt || IT("imgMissing", "Image not available"))}</span>`}${mode === "edit" ? `<button type="button" class="afe-gal-x" data-afe-cmd="gal-del" data-v="${k}" aria-label="${E(IT("remove", "Remove"))}">×</button>` : ""}</div>`; }).join("")}${mode === "edit" ? `<button type="button" class="afe-gal-add" data-afe-cmd="gal-add">${E(IT("galAdd", "+ Add image"))}</button>` : ""}</div>`;
  }
  /** Parsed blocks → HTML for the editor (mode "edit") or for reading ("view"); every block kind, extension blocks and block metadata (id, direction, alignment). */
  function blocksHTML(blocks, mode) {
    return blocks.map(b => {
      switch (b.t) {
        case "p": return `<p${dirAttr(b.dir, mode === "edit")}${alAttr(b.align)}${bidAttr(b.bid)}>${inl(b.text, mode) || (mode === "edit" ? "<br>" : "")}</p>`;
        case "h": return `<h${b.level}${dirAttr(b.dir)}${alAttr(b.align)}${bidAttr(b.bid)}>${inl(b.text, mode)}</h${b.level}>`;
        case "hr": return b.dots ? '<hr class="afe-dots">' : "<hr>";
        case "list": return itemsHTML(b.items, mode);
        case "quote": return `<blockquote>${blocksHTML(b.blocks, mode) || (mode === "edit" ? emptyP() : "")}</blockquote>`;
        case "callout": return `<div class="afe-callout" data-kind="${E(b.kind)}" data-emoji="${E(b.emoji)}"><span class="afe-co-ic"${mode === "edit" ? ` contenteditable="false" data-afe-cmd="co-menu" role="button" tabindex="-1" aria-label="${E(IT("calloutIcon", "Callout icon and colour"))}"` : ""}>${E(b.emoji)}</span><div class="afe-co-body">${blocksHTML(b.blocks, mode) || (mode === "edit" ? emptyP() : "")}</div></div>`;
        case "toggle": return `<details class="afe-toggle"${b.level ? ` data-h="${b.level}"` : ""}${b.open || mode === "edit" && !b.blocks.length ? " open" : ""}><summary>${mode === "edit" ? `<span class="afe-tw" contenteditable="false" data-afe-cmd="tg-flip" role="button" tabindex="-1" aria-label="${E(IT("toggleOpen", "Show or hide"))}"></span>` : ""}<span class="afe-sum">${inl(b.summary, mode) || (mode === "edit" ? "<br>" : "")}</span></summary><div class="afe-tg-body">${blocksHTML(b.blocks, mode) || (mode === "edit" ? emptyP() : "")}</div></details>`;
        case "code": {
          const lang = LANG_ALIAS[b.lang] || b.lang;
          const pre = `<pre spellcheck="false"><code${lang ? ` class="language-${E(lang)}"` : ""}>${highlight(b.text, lang)}${mode === "edit" && !b.text ? "<br>" : ""}</code></pre>`;
          return `<div class="afe-code" data-lang="${E(b.lang)}">${mode === "edit" ? codeBar(lang) : `<div class="afe-code-bar"><span class="afe-code-l">${E(b.lang || IT("plainText", "Plain text"))}</span><button type="button" class="afe-code-copy">${E(IT("copy", "Copy"))}</button></div>`}${pre}${lang === "mermaid" ? `<div class="afe-mermaid"${mode === "edit" ? ' contenteditable="false"' : ""} data-src="${E(b.text)}"></div>` : PREVIEWS[lang] ? `<div class="afe-pv afe-ui-pv" data-pv="${E(lang)}"${mode === "edit" ? ' contenteditable="false"' : ""} data-src="${E(b.text)}"></div>` : ""}</div>`;
        }
        case "math": return `<div class="afe-math" data-tex="${E(b.tex)}"${mode === "edit" ? ` contenteditable="false" data-afe-cmd="math-edit" tabindex="-1" title="${E(IT("mathEdit", "Click to edit the formula"))}"` : ""}>${mathHTML(b.tex, true)}</div>`;
        case "table": {
          const wd = (b.meta && b.meta.widths) || []; const al = (k, first) => { const st = (b.align && b.align[k] ? `text-align:${b.align[k]};` : "") + (first && wd[k] > 0 ? `width:${wd[k]}px;min-width:${wd[k]}px;` : ""); return st ? ` style="${st}"` : ""; };
          const cell = (tag, c, k, first) => `<${tag}${al(k, first)}>${(TBL() ? TBL().cellHTML(c, mode, inl) : inl(c, mode)) || (mode === "edit" ? "<br>" : "")}</${tag}>`;
          const body = b.rows.map((r, ri) => `<tr>${b.head.map((_, k) => cell("td", r[k] || "", k, b.noHead && !ri)).join("")}</tr>`).join("");
          return `<table class="ux-table${b.noHead ? " afe-nohead" : ""}"${b.align && b.align.some(Boolean) ? ` data-align="${E(b.align.join(","))}"` : ""}>${b.noHead ? "" : `<thead><tr>${b.head.map((c, k) => cell("th", c, k, true)).join("")}</tr></thead>`}<tbody>${body}</tbody></table>`;
        }
        case "img": return figHTML(b, mode);
        case "gallery": return galleryHTML(b, mode);
        case "embed": return embedHTML(b, mode);
        case "ext": return extHTML(b, mode);
        case "cols": return `<div class="afe-cols" data-n="${b.cols.length}">${b.cols.map(c => `<div class="afe-col">${blocksHTML(c, mode) || (mode === "edit" ? emptyP() : "")}</div>`).join("")}</div>`;
        case "column": return blocksHTML(b.blocks, mode);
        default: return "";
      }
    }).join("");
  }
  const mdToHtml = md => { const h = blocksHTML(parse(md), "edit"); return h || emptyP(); };
  const held = (st, h) => (window.RTC && st && st.opts.task ? RTC.holdHTML(S.tasks[st.opts.task], h) : window.RTC && st && st.opts.hold ? RTC.holdHTML(st.opts.hold(), h) : h); // opts.hold(): a page (js/notes/pages.js)
  const renderHTML = md => blocksHTML(parse(md), "view");

  /* ======================================================================
     7. EDITOR DOM → MARKDOWN
     ====================================================================== */
  const colorOf = (el, pre) => { const m = new RegExp("\\b" + pre + "(" + COLORS.join("|") + ")\\b").exec(el.className || ""); return m ? m[1] : ""; };
  /** Inline DOM → Markdown (the inverse of inl): marks, links, mentions, date chips, math, colours and atoms; text is escaped where Markdown would read it. */
  function inlMd(node) {
    let s = "";
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { s += n.nodeValue.replace(ZW, "").replace(/\u00a0/g, " "); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (n.dataset && n.dataset.md != null && n.classList.contains("afe-atom")) { s += n.dataset.md; return; }
      if (tag === "BR") { s += "\n"; return; }
      if (tag === "INPUT" || tag === "BUTTON" || tag === "SELECT" || tag === "SCRIPT" || tag === "STYLE") return;
      if (n.classList && (n.classList.contains("afe-tw") || n.classList.contains("afe-ui"))) return;
      if (tag === "IMG") { const id = n.getAttribute("data-att"), src = n.getAttribute("src") || n.dataset.src || "", alt = imgAlt(n.getAttribute(n.dataset.src ? "data-alt" : "alt") || "", n.dataset.w || ""); s += id ? `![${alt}](attachment:${id})` : /^https?:\/\//i.test(src) || /^data:image\//i.test(src) ? `![${alt}](${src})` : ""; return; }
      if (tag === "UL" || tag === "OL") { s += "\n" + listMd(n, 0) + "\n"; return; }
      const inner = inlMd(n);
      const wrap = (a, z) => { if (!inner.trim()) return inner; const lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0]; return lead + a + inner.trim() + (z == null ? a : z) + trail; };
      if (tag === "STRONG" || tag === "B") s += wrap("**");
      else if (tag === "EM" || tag === "I") s += wrap("*");
      else if (tag === "U" || tag === "INS") s += wrap("<u>", "</u>");
      else if (tag === "S" || tag === "DEL" || tag === "STRIKE") s += wrap("~~");
      else if (tag === "CODE") { const t = n.textContent.replace(ZW, ""); s += t ? (t.includes("`") ? "`` " + t + " ``" : "`" + t + "`") : ""; }
      else if (tag === "MARK") { const c = colorOf(n, "afe-bg-"); s += c ? wrap(`<mark class="afe-bg-${c}">`, "</mark>") : wrap("=="); }
      else if (tag === "SPAN" && colorOf(n, "afe-c-")) { const c = colorOf(n, "afe-c-"); s += wrap(`<span class="afe-c-${c}">`, "</span>"); }
      else if (tag === "SPAN" && colorOf(n, "afe-bg-")) { const c = colorOf(n, "afe-bg-"); s += wrap(`<mark class="afe-bg-${c}">`, "</mark>"); }
      else if (tag === "SUB" || tag === "SUP" || tag === "KBD") s += wrap(`<${tag.toLowerCase()}>`, `</${tag.toLowerCase()}>`);
      else if (tag === "A") {
        const href = n.getAttribute("data-href") || n.getAttribute("href") || ""; const title = n.getAttribute("title") || "";
        const txt = (n.classList.contains("afe-mention") ? inlMd(Object.assign(n.cloneNode(true), {})).replace(/^\S\s*/, "") : inner).trim();
        if (!safeHref(href)) s += inner;
        else if (title === "mention") { const tx = [...n.childNodes].filter(c => !(c.classList && c.classList.contains("afe-fav"))).map(c => (c.nodeType === 3 ? c.nodeValue : inlMd(c))).join("").trim(); s += `[${tx || hostOf(href)}](${href} "mention")`; }
        else s += !txt || txt === href ? href : `[${txt}](${href}${title && /^(card|file|video|audio|pdf)$/.test(title) ? ` "${title}"` : ""})`;
      }
      else if (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|SECTION|ARTICLE|HEADER|FOOTER|TR)$/.test(tag)) s += "\n" + inner + "\n";
      else if (tag === "TD" || tag === "TH") s += inner + " ";
      else s += inner;
    });
    return s;
  }
  /** A line's direction mark, text and alignment comment as stored in Markdown. */
  const lineMeta = (el, text) => (el.getAttribute && el.getAttribute("dir") === "rtl" ? "\u200f" : el.getAttribute && el.getAttribute("dir") === "ltr" ? "\u200e" : "") + text + (el.dataset && /^(P|H[1-6])$/.test(el.tagName) && /^(left|center|right)$/.test(el.dataset.align || "") ? " <!-- align:" + el.dataset.align + " -->" : "") + (el.dataset && el.dataset.bid ? " ^" + el.dataset.bid : "");
  const inlOf = nodes => { const d = document.createElement("span"); nodes.forEach(n => d.appendChild(n.cloneNode(true))); return inlMd(d); };
  /** A <ul>/<ol> element → Markdown list lines (nested lists indented, to-do state kept). */
  function listMd(list, indent) {
    const ordered = list.tagName === "OL"; let i = 1; const lines = [];
    [...list.children].forEach(li => {
      if (/^(UL|OL)$/.test(li.tagName)) { lines.push(listMd(li, indent + 2)); return; }
      if (li.tagName !== "LI") return;
      const cb = li.querySelector(":scope > input[type=checkbox], :scope > p > input[type=checkbox]");
      const isTask = !!cb || li.classList.contains("ux-task");
      const own = [], subs = [];
      li.childNodes.forEach(n => { if (n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName)) subs.push(n); else if (n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName)) own.push(...n.childNodes); else own.push(n); });
      const marker = ordered ? `${i++}.` : "-";
      const text = inlOf(own).replace(/^\s*\n|\n\s*$/g, "").replace(/\n\s*/g, "\n" + " ".repeat(indent + marker.length + 1)).trim();
      lines.push(" ".repeat(indent) + marker + " " + (isTask ? (cb && cb.checked ? "[x] " : "[ ] ") : "") + lineMeta(li, text));
      subs.forEach(sub => lines.push(listMd(sub, indent + (ordered ? 3 : 2))));
    });
    return lines.join("\n");
  }
  const BLOCK_TAGS = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE|DETAILS|FIGURE|SECTION|ARTICLE)$/;
  const cellMd = c => (TBL() ? TBL().cellMd(c, inlOf) : inlMd(c).replace(/\s*\n\s*/g, " ").trim()).replace(/\|/g, "\\|");
  /** The text of a <pre> with <br> and <div> line breaks turned into newlines. */
  function textOf(el) { // pre contents with <br>/<div> line breaks
    let s = ""; const walk = n => { n.childNodes.forEach(c => { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeName === "BR") s += "\n"; else if (c.nodeType === 1) { if (c.nodeName === "DIV" && s && !s.endsWith("\n")) s += "\n"; walk(c); } }); };
    walk(el); return s.replace(ZW, "").replace(/\u00a0/g, " ");
  }
  /** The editor's DOM → Markdown blocks (htmlToMd): each block element written back in its Markdown form, joined by blank lines. */
  function blocksMd(root) {
    const out = []; let run = [];
    const flush = () => { if (run.length) { const t = inlOf(run).replace(/^\n+|\n+$/g, ""); if (t.trim()) out.push(t.replace(/[ \t]+$/gm, "")); run = []; } };
    root.childNodes.forEach(n => {
      if (n.nodeType !== 1 || !(BLOCK_TAGS.test(n.tagName) || (n.dataset && n.dataset.md != null && !n.classList.contains("afe-atom")))) { if (!(n.nodeType === 1 && n.classList.contains("afe-ui"))) run.push(n); return; }
      flush(); const tag = n.tagName; const cl = n.classList;
      if (cl.contains("afe-ui")) return;
      if (n.dataset.md != null && !cl.contains("afe-atom")) { if (n.dataset.md.trim()) out.push(n.dataset.md); return; }
      if (cl.contains("afe-callout")) {
        const body = blocksMd($1(":scope > .afe-co-body", n) || n).join("\n\n"); const kind = (n.dataset.kind || "note").toUpperCase(); const em = n.dataset.emoji || "";
        out.push(`> [!${kind}]${em && em !== CALLOUTS[kind.toLowerCase()] ? " " + em : ""}` + (body.trim() ? "\n" + body.split("\n").map(l => (l ? "> " + l : ">")).join("\n") : ""));
        return;
      }
      if (cl.contains("afe-code")) {
        const pre = $1(":scope > pre", n); const txt = pre ? textOf(pre).replace(/\n$/, "") : ""; const fence = /```/.test(txt) ? "````" : "```";
        out.push(fence + (n.dataset.lang || "") + "\n" + txt + "\n" + fence); return;
      }
      if (cl.contains("afe-math")) { out.push("$$\n" + (n.dataset.tex || "") + "\n$$"); return; }
      if (cl.contains("afe-cols")) {
        const cols = $all(":scope > .afe-col", n).map(c => "::: column\n" + blocksMd(c).join("\n\n") + "\n:::");
        out.push(":::: columns\n" + cols.join("\n") + "\n::::"); return;
      }
      if (tag === "DETAILS") {
        const sum = $1(":scope > summary", n); const sumEl = sum ? ($1(".afe-sum", sum) || sum) : null; const st = sumEl ? inlMd(sumEl).replace(/\s*\n\s*/g, " ").trim() : "";
        const lvl = n.dataset.h; const body = blocksMd($1(":scope > .afe-tg-body", n) || (() => { const d = document.createElement("div"); [...n.childNodes].filter(c => c !== sum).forEach(c => d.appendChild(c.cloneNode(true))); return d; })()).join("\n\n");
        out.push(`<details${n.open ? " open" : ""}>\n<summary>${lvl ? `<h${lvl}>${st}</h${lvl}>` : st}</summary>\n\n${body}${body ? "\n\n" : ""}</details>`); return;
      }
      if (tag === "P" || tag === "DIV" || tag === "SECTION" || tag === "ARTICLE") {
        if ([...n.children].some(c => BLOCK_TAGS.test(c.tagName))) out.push(...blocksMd(n));
        else { const t = inlMd(n).replace(/^\n+|\n+$/g, "").replace(/[ \t]+$/gm, ""); if (t.trim()) out.push(lineMeta(n, t)); }
      }
      else if (/^H[1-6]$/.test(tag)) { const t = inlMd(n).replace(/\s*\n\s*/g, " ").trim(); if (t) out.push("#".repeat(+tag[1]) + " " + lineMeta(n, t)); }
      else if (tag === "UL" || tag === "OL") { const t = listMd(n, 0); if (t.trim()) out.push(t); }
      else if (tag === "BLOCKQUOTE") { const inner = blocksMd(n).join("\n\n"); if (inner.trim()) out.push(inner.split("\n").map(l => (l ? "> " + l : ">")).join("\n")); }
      else if (tag === "PRE") { const txt = textOf(n).replace(/\n$/, ""); out.push("```\n" + txt + "\n```"); }
      else if (tag === "HR") out.push(n.classList.contains("afe-dots") ? "* * *" : "---");
      else if (tag === "TABLE") {
        const trs = $all("tr", n); if (!trs.length) return; const hasHead = !!n.querySelector("thead th, tr:first-child th") && !n.classList.contains("afe-nohead");
        const rows = trs.map(r => [...r.children].map(cellMd)); const w = Math.max(...rows.map(r => r.length));
        const al = (n.dataset.align || "").split(","); const sep = Array.from({ length: w }, (_, k) => (al[k] === "center" ? ":---:" : al[k] === "right" ? "---:" : al[k] === "left" ? ":---" : "---"));
        const line = r => "| " + Array.from({ length: w }, (_, k) => r[k] || "").join(" | ") + " |";
        const head = hasHead ? rows.shift() : Array(w).fill("");
        const meta = TBL() ? TBL().metaLine(n) : ""; out.push((meta ? meta + "\n" : "") + [line(head), "| " + sep.join(" | ") + " |"].concat(rows.map(line)).join("\n"));
      }
      else if (tag === "FIGURE") { const img = $1("img", n); if (img) out.push(inlMd(n).trim()); }
      else { const t = inlMd(n).trim(); if (t) out.push(t); }
    });
    flush();
    return out;
  }
  const htmlToMd = root => blocksMd(root).join("\n\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]+$/gm, "").trim();

  /* ======================================================================
     8. MARKDOWN PREVIEW (an MD_LAYERS layer of notesMarkdownHTML) AND THE OFFLINE FALLBACK RENDERER
     ====================================================================== */
  const EXT_BLOCK = b => (b.t === "table" && (b.meta || [b.head].concat(b.rows).some(r => r.some(c => /<br\s*\/?>/i.test(c))))) || b.t === "callout" || b.t === "toggle" || b.t === "math" || b.t === "cols" || b.t === "gallery" || b.t === "embed" || b.t === "img" || b.t === "ext" || (b.t === "code" && (b.lang === "mermaid" || !!PREVIEWS[b.lang]));
  /** Whether text uses an extension block or a fenced preview language (so the reading renderer must take the editor's path). */
  const hasExt = text => EXT_BLOCKS.some(x => (x.line && new RegExp(x.line.source, x.line.flags.replace("g", "") + "m").test(text)) || (x.fence && text.includes("```" + x.fence))) || Object.keys(PREVIEWS).some(l => text.includes("```" + l));
  /** Wrap a Markdown renderer (MD_LAYERS) so text with the editor's own blocks (callouts, toggles, columns, math, media, extensions) renders them, handing the plain runs to the wrapped renderer. */
  function previewWrap(orig) {
    return function (src) {
      const text = String(src || "");
      let html;
      try {
        if (/\[!|<details|\$\$|:::|<!--\s*trellis:table|\|[^\n]*<br|"(?:file|video|audio|pdf|card)"\)|```mermaid|!\[[^\]]*\|/i.test(text) || hasExt(text)) {
          const L = text.replace(/\r\n?/g, "\n").split("\n"); const blocks = parseLines(L, 0, L.length); let parts = [], buf = [], last = 0;
          const flushBuf = () => { if (buf.length) { parts.push(orig.call(this, buf.join("\n"))); buf = []; } };
          blocks.forEach(b => {
            if (!EXT_BLOCK(b)) { buf.push(L.slice(last, b.b).join("\n")); last = b.b; return; }
            if (last < b.a) buf.push(L.slice(last, b.a).join("\n"));
            flushBuf(); last = b.b;
            if (b.t === "callout") parts.push(`<div class="afe-callout" data-kind="${E(b.kind)}"><span class="afe-co-ic">${E(b.emoji)}</span><div class="afe-co-body">${notesMarkdownHTML(L.slice(b.a, b.b).join("\n").replace(/^\s{0,3}> ?/gm, "").replace(/^\[![^\]]*\][+-]?\s*(\p{Extended_Pictographic}(?:️|\u200d\p{Extended_Pictographic})*)?\s*/u, ""))}</div></div>`);
            else if (b.t === "toggle") parts.push(`<details class="afe-toggle"${b.level ? ` data-h="${b.level}"` : ""}${b.open ? " open" : ""}><summary><span class="afe-sum">${inl(b.summary, "view")}</span></summary><div class="afe-tg-body">${notesMarkdownHTML(innerSrc(L, b))}</div></details>`);
            else if (b.t === "cols") parts.push(`<div class="afe-cols" data-n="${b.cols.length}">${colSrcs(L, b).map(s => `<div class="afe-col">${notesMarkdownHTML(s)}</div>`).join("")}</div>`);
            else parts.push(blocksHTML([b], "view"));
          });
          if (last < L.length) buf.push(L.slice(last).join("\n"));
          flushBuf(); html = parts.join("");
        } else html = orig.apply(this, arguments);
      } catch (e) { console.error(e); html = orig.apply(this, arguments); }
      return decorateView(String(html));
    };
  }
  /** The Markdown inside a toggle block (its <details> body). */
  function innerSrc(L, b) { // toggle body lines
    const seg = L.slice(b.a, b.b); const one = /^\s*<details[^>]*>\s*<summary>[\s\S]*?<\/summary>([\s\S]*?)<\/details>\s*$/i.exec(seg.join("\n"));
    if (seg.length === 1 && one) return one[1];
    let i = 1; if (!/<summary>/i.test(seg[0]) && /^\s*<summary>/i.test(seg[1] || "")) i = 2;
    return seg.slice(i, seg.length - (/^\s*<\/details>\s*$/i.test(seg[seg.length - 1]) ? 1 : 0)).join("\n");
  }
  /** The Markdown of each column of a :::columns block. */
  function colSrcs(L, b) {
    const seg = L.slice(b.a + 1, b.b - 1); const out = []; let cur = null, depth = 0;
    seg.forEach(l => { const m = /^(:{3})\s*([a-z]*)\s*$/i.exec(l); if (m && !depth && m[2].toLowerCase() === "column") { cur = []; out.push(cur); return; } if (m && !depth && !m[2]) { cur = null; return; } if (/^:{3,}\s*[a-z]+/i.test(l)) depth++; else if (/^:{3,}\s*$/.test(l) && depth) depth--; if (cur) cur.push(l); });
    return out.length ? out.map(c => c.join("\n")) : [seg.join("\n")];
  }
  /** Inline extensions and code decoration on rendered preview HTML (text nodes outside code/pre/links only). */
  function decorateView(html) {
    if (!/==|\$|@date\(|@remind\(|<pre|title="mention"|&lt;u&gt;|afe-c-|afe-bg-|afe-ext/.test(html)) return html;
    const tpl = document.createElement("template"); tpl.innerHTML = html; const root = tpl.content;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; let n;
    while ((n = walker.nextNode())) { if (n.parentElement && n.parentElement.closest("code,pre,a,script,style,.afe-math,.afe-atom,math,.katex")) continue; if (/==|\$|@date\(|@remind\(|<u>/.test(n.nodeValue)) nodes.push(n); }
    nodes.forEach(t => {
      const v = t.nodeValue; const h = inlLite(v); if (h === E(v)) return;
      const span = document.createElement("template"); span.innerHTML = h; t.replaceWith(span.content);
    });
    root.querySelectorAll('a[title="mention"]').forEach(a => a.classList.add("afe-mention"));
    root.querySelectorAll("pre > code[class*='language-']").forEach(c => {
      const lang = (/language-([\w+#-]+)/.exec(c.className) || [])[1] || ""; if (c.querySelector("span")) return;
      if (lang === "mermaid") { const pre = c.parentElement; if (pre.nextElementSibling && pre.nextElementSibling.classList.contains("afe-mermaid")) return; const d = document.createElement("div"); d.className = "afe-mermaid"; d.dataset.src = c.textContent; pre.after(d); return; }
      if (PREVIEWS[lang]) { const pre = c.parentElement; if (pre.nextElementSibling && pre.nextElementSibling.classList.contains("afe-pv")) return; const d = document.createElement("div"); d.className = "afe-pv"; d.dataset.pv = lang; d.dataset.src = c.textContent; pre.after(d); }
      c.innerHTML = highlight(c.textContent, lang);
    });
    return tpl.innerHTML;
  }
  /** Inline Markdown for the reading view where the main renderer leaves text alone: inline math and the inline extensions only. */
  function inlLite(v) { // only the inline extensions marked/the fallback leave as text
    let h = E(v); const keep = []; const K = x => { keep.push(x); return "\u0002" + (keep.length - 1) + "\u0003"; };
    h = h.replace(MATH_INL, (m, p, tex) => p + K(`<span class="afe-imath" data-tex="${E(tex)}">${mathHTML(tex.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), false)}</span>`));
    h = h.replace(DATE_RE, (m, kind, d, tm) => K(`<span class="afe-date${kind === "remind" ? " afe-remind" : ""}">${kind === "remind" ? "⏰ " : "📅 "}${E(dateLabel(d, tm))}</span>`));
    h = h.replace(/==(?=[^\s=])([^=\n]*?[^\s=])==/g, "<mark>$1</mark>").replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, "<u>$1</u>");
    return h.replace(/\u0002(\d+)\u0003/g, (m, i) => keep[+i]);
  }
  /** Offline renderer (marked/DOMPurify blocked): the full block parser in read-only mode — dividers, images, nested lists, tables, quotes. */
  function fallbackRender(src) { return renderHTML(src); }

  /* ======================================================================
     9. EMOJI, SLASH ITEMS, DATES
     ====================================================================== */
  const EMOJI = ("😀 grinning smile happy|😃 smiley smile happy|😄 smile happy joy|😁 grin|😆 laughing|😅 sweat smile|😂 joy tears laugh|🙂 slightly smiling|😉 wink|😊 blush smile|😇 innocent halo|😍 heart eyes love|🤩 star struck|😘 kiss|😋 yum|😎 sunglasses cool|🤔 thinking|🤨 raised eyebrow|😐 neutral|😴 sleeping|😌 relieved|😔 pensive|😢 cry sad|😭 sob|😤 triumph|😠 angry|😡 rage|🤯 exploding head mind blown|😱 scream|😳 flushed|🥳 partying party|🤗 hugging hug|🤫 shushing|🙄 eye roll|😬 grimacing|🤒 sick|🥱 yawning tired|👍 thumbs up yes ok like|👎 thumbs down no|👏 clap applause|🙌 raised hands hooray|🙏 pray thanks please|💪 muscle strong|👋 wave hello bye|✌️ victory peace|🤝 handshake deal|👀 eyes look|🧠 brain|❤️ heart love red|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|💔 broken heart|✨ sparkles|⭐ star|🌟 glowing star|🔥 fire hot|💯 hundred perfect|✅ check mark done yes|☑️ ballot check|✔️ heavy check|❌ cross no wrong|❗ exclamation important|❓ question|⚠️ warning|🚫 prohibited no|💡 bulb idea|📌 pushpin pin|📍 round pin location|📎 paperclip attachment|🔗 link|📝 memo note write|📄 page document|📅 calendar date|📆 tear-off calendar|⏰ alarm clock reminder|⏳ hourglass waiting|⌛ hourglass done|🕒 clock time|📊 bar chart|📈 chart up|📉 chart down|📋 clipboard|📁 folder|🗂️ dividers|🗒️ notepad|📚 books|📖 book open read|✏️ pencil|🖊️ pen|🔍 search magnifier|🔒 lock|🔓 unlock|🔑 key|🛠️ tools|⚙️ gear settings|🧩 puzzle|🎯 target goal|🏆 trophy win|🎉 tada party celebrate|🎁 gift present|🚀 rocket launch ship|✈️ airplane travel|🚗 car|🏠 house home|🏢 office building work|🌍 earth globe world|☀️ sun|🌙 moon night|⛅ cloud sun weather|🌧️ rain|❄️ snowflake cold|🌈 rainbow|🌱 seedling grow|🌸 blossom flower|🍀 clover luck|🍎 apple|🍕 pizza|☕ coffee|🍺 beer|🎂 birthday cake|🐶 dog|🐱 cat|🦄 unicorn|🐛 bug|📞 phone call|💬 speech chat comment|📧 email mail|📣 megaphone announce|🔔 bell notification|💰 money bag|💳 card payment|🛒 cart shopping|🎵 music note|🎬 clapper movie video|📷 camera photo|💻 laptop computer|📱 phone mobile|🧪 test tube experiment|🩺 stethoscope health|💊 pill medicine|🏃 running exercise|🧘 yoga meditate|😺 smiley cat|🙈 see no evil|➡️ right arrow|⬅️ left arrow|⬆️ up arrow|⬇️ down arrow|🔄 repeat cycle|➕ plus add|➖ minus|🟢 green circle|🟡 yellow circle|🔴 red circle|🔵 blue circle").split("|").map(x => { const i = x.indexOf(" "); return { e: x.slice(0, i), k: x.slice(i + 1) }; });
  /** Emoji whose keywords start with or contain the query (12 at most for a query, the whole list without). */
  function emojiMatches(q) { q = String(q || "").toLowerCase(); return EMOJI.filter(x => !q || x.k.split(" ").some(w => w.startsWith(q)) || x.k.includes(q)).slice(0, q ? 12 : 400); }
  function todayStr() { return typeof today === "function" ? today() : new Date().toISOString().slice(0, 10); }
  /** A YYYY-MM-DD date plus n days. */
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  /** Small date phrase parser for "@…": today, tomorrow, yesterday, next week, weekday names, in N days, YYYY-MM-DD; optional time. */
  function parseWhen(q) {
    let s = String(q || "").trim().toLowerCase(); if (!s) return null; let tm = "";
    const tmm = /\s*(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(s);
    if (tmm && (tmm[3] || tmm[2]) && tmm.index > 0) { let h = +tmm[1]; if (tmm[3] === "pm" && h < 12) h += 12; if (tmm[3] === "am" && h === 12) h = 0; if (h < 24) { tm = String(h).padStart(2, "0") + ":" + (tmm[2] || "00"); s = s.slice(0, tmm.index).trim(); } }
    const T = todayStr(); let d = null, m;
    if (/^(today|tod)$/.test(s)) d = T; else if (/^(tomorrow|tmr|tom)$/.test(s)) d = addDays(T, 1); else if (s === "yesterday") d = addDays(T, -1);
    else if (s === "next week") { const wd = new Date(T + "T12:00:00").getDay(); d = addDays(T, ((8 - wd) % 7) || 7); }
    else if ((m = /^in (\d{1,3}) ?(d|days?|w|weeks?)$/.exec(s))) d = addDays(T, +m[1] * (/^w/.test(m[2]) ? 7 : 1));
    else if ((m = /^(\d{4}-\d{2}-\d{2})$/.exec(s))) d = m[1];
    else if ((m = /^(?:next )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.exec(s))) { const wd = new Date(T + "T12:00:00").getDay(); d = addDays(T, ((DAYS.indexOf(m[1]) - wd + 7) % 7) || 7); }
    return d ? { d, tm } : null;
  }

  /* ======================================================================
     10. THE EDITOR
     ====================================================================== */
  const STATES = new Map(); // editor element → state
  const HIST = new Map();   // history key → {undo, redo}; survives the drawer re-rendering the editor
  const isEd = n => n && n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-afe");
  const edOf = n => { while (n && !isEd(n)) n = n.parentNode; return n || null; };
  /** Whether a node holds blocks: the editor itself, a callout or toggle body, a column or a quote. */
  const CONTAINER = n => isEd(n) || (n.classList && (n.classList.contains("afe-co-body") || n.classList.contains("afe-tg-body") || n.classList.contains("afe-col"))) || n.tagName === "BLOCKQUOTE";
  /** The selection range when it is inside the editor, else null. */
  function selRange(ed) { const s = getSelection(); if (!s || !s.rangeCount) return null; const r = s.getRangeAt(0); return ed.contains(r.startContainer) ? r : null; }
  /** The top-level block (child of a block container) that holds a node, or null. */
  function blockOf(ed, node) { let n = node; while (n && n !== ed && !(n.parentNode && CONTAINER(n.parentNode))) n = n.parentNode; return n && n !== ed ? n : null; }
  function curBlock(st) { const r = selRange(st.ed); return r ? blockOf(st.ed, r.startContainer) : null; }
  /** The innermost text-bearing line element (p, heading, li, summary, cell, pre, quote, caption) that holds a node; a summary maps to its toggle. */
  function lineEl(ed, node) { // innermost text-bearing block: p, h, li, summary, td, pre
    let n = node; while (n && n !== ed && !(n.nodeType === 1 && /^(P|H[1-6]|LI|SUMMARY|TD|TH|PRE|BLOCKQUOTE|FIGCAPTION)$/.test(n.tagName))) n = n.parentNode;
    if (n && n.nodeType === 1 && n.tagName === "SUMMARY") return n;
    return n && n !== ed ? n : null;
  }
  const skip = c => c && c.nodeType === 1 && (c.tagName === "INPUT" || c.contentEditable === "false" || c.classList.contains("afe-tw"));
  /** Put the caret at the start or end of a node (inside its deepest text). */
  function placeCaret(node, atEnd) {
    if (!node) return; const r = document.createRange();
    if (node.nodeType === 3) r.setStart(node, atEnd ? node.length : 0);
    else {
      const t = atEnd ? deepLast(node) : deepFirst(node);
      if (t.nodeType === 3) r.setStart(t, atEnd ? t.length : 0);
      else if (t.nodeName === "BR") r.setStartBefore(t);
      else { let idx = 0; const k = t.childNodes; if (atEnd) { idx = k.length; if (idx && k[idx - 1].nodeName === "BR") idx--; } else while (idx < k.length && skip(k[idx])) idx++; r.setStart(t, idx); }
    }
    r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  /** The first caret position inside a node: its deepest first text node, skipping UI parts. */
  function deepFirst(n) {
    for (;;) { let f = n.firstChild; while (f && skip(f)) f = f.nextSibling; if (!f) return n; if (f.nodeType === 3) return f; if (f.nodeName === "BR" || /^(INPUT|IMG|HR)$/.test(f.tagName)) return n; n = f; }
  }
  /** The last caret position inside a node: its deepest last text node (a trailing <br> skipped). */
  function deepLast(n) {
    for (;;) { let l = n.lastChild; if (l && l.nodeName === "BR") l = l.previousSibling; if (!l || skip(l) || /^(IMG|HR)$/.test(l.nodeName)) return n; if (l.nodeType === 3) return l; n = l; }
  }
  /* caret ↔ path (child indexes) so history and re-renders can put the cursor back */
  function pathOf(ed, node) { const p = []; while (node && node !== ed) { const par = node.parentNode; if (!par) return null; p.unshift([...par.childNodes].indexOf(node)); node = par; } return node === ed ? p : null; }
  function nodeAt(ed, p) { let n = ed; for (const i of p || []) { if (!n.childNodes[i]) break; n = n.childNodes[i]; } return n; }
  /** The selection as node paths from the editor root, to restore after a re-render. */
  function selSnap(ed) { const r = selRange(ed); if (!r) return null; const a = pathOf(ed, r.startContainer), b = pathOf(ed, r.endContainer); return a && b ? { a, ao: r.startOffset, b, bo: r.endOffset } : null; }
  /** Restore a selection saved by selSnap (the caret at the end when it cannot be). */
  function selRestore(ed, sn) {
    if (!sn) { placeCaret(ed, true); return; }
    try { const len = n => (n.nodeType === 3 ? n.length : n.childNodes.length); const s = nodeAt(ed, sn.a), e = nodeAt(ed, sn.b); const r = document.createRange(); r.setStart(s, Math.min(sn.ao, len(s))); r.setEnd(e, Math.min(sn.bo, len(e))); const g = getSelection(); g.removeAllRanges(); g.addRange(r); } catch (e) { placeCaret(ed, true); }
  }

  /** Mount the block editor on an element (AFE.mount): state, history, listeners, toolbar and live hooks; returns the editor state with its API (get / set / commit / destroy). */
  function create(ed, opts) {
    opts = opts || {};
    const key = opts.key || ed;
    const h = HIST.get(key) || { undo: [], redo: [] }; HIST.set(key, h);
    const st = { ed, opts, key, h, wrap: opts.wrap || ed.parentElement, last: null, lastT: 0, lastKind: "", menu: null, savedRange: null };
    ed.setAttribute("data-afe", "1"); ed.classList.add("afe-ed");
    st.wrap.classList.add("afe-wrap");
    if (!opts.readOnly) normalize(st);
    st.last = { html: ed.innerHTML, sel: null };
    STATES.set(ed, st);
    // events of an editor nested inside this one (a synced embed edited in place, js/notes/docs-views.js) are that editor's: the outer
    // editor's handlers leave them alone, so Ctrl+End, Enter or a paste there never move the caret into, or write, the host
    // page (round-3 audit fix, FULL-AFFINE B4)
    const mine = e => !e.target || edOf(e.target.nodeType === 1 ? e.target : e.target.parentNode) === ed;
    const on = (t, f, o) => { const g = e => { if (mine(e)) f(e); }; ed.addEventListener(t, g, o); (st.offs = st.offs || []).push(() => ed.removeEventListener(t, g, o)); };
    on("keydown", e => onKey(st, e));
    on("input", e => onInput(st, e));
    on("beforeinput", e => {
      const pc = st.pendCode; st.pendCode = null; if (!pc || e.inputType !== "insertText" || !e.data) return;
      const r = selRange(st.ed); if (!r || !r.collapsed || r.startContainer !== pc.n || r.startOffset !== pc.o) return;
      e.preventDefault(); const code = document.createElement("code"); code.textContent = e.data; r.insertNode(code);
      const nr = document.createRange(); nr.setStart(code.firstChild, e.data.length); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
      commit(st, true);
    });
    on("paste", e => onPaste(st, e));
    on("click", e => onClick(st, e));
    on("change", e => { if (e.target && e.target.type === "checkbox") { e.target.toggleAttribute("checked", e.target.checked); commit(st, true); } });
    on("focusout", () => setTimeout(() => { if (!st.ed.contains(document.activeElement) && !st.wrap.contains(document.activeElement)) { hideFloat(st); flush(st); } }, 0));
    on("focusin", () => { if (st.codeTimer) clearTimeout(st.codeTimer); });
    on("dragstart", e => { if (!e.target.closest || !e.target.closest(".afe-handle")) { /* native text drag stays */ } });
    const mm = e => onHover(st, e); st.wrap.addEventListener("mousemove", mm); st.offs.push(() => st.wrap.removeEventListener("mousemove", mm));
    const ml = () => { if (st.hb && !st.dragging) st.hb.hidden = true; }; st.wrap.addEventListener("mouseleave", ml); st.offs.push(() => st.wrap.removeEventListener("mouseleave", ml));
    const uiClick = e => onUiClick(st, e); st.wrap.addEventListener("click", uiClick); st.offs.push(() => st.wrap.removeEventListener("click", uiClick));
    const uiDown = e => { const t = e.target; if (t.closest && t.closest(".afe-float, .afe-pop, .afe-hb, .afe-tbar, .afe-ibar, .afe-find, .afe-count") && !/^(INPUT|SELECT|TEXTAREA|LABEL)$/.test(t.tagName) && !t.closest("label")) e.preventDefault(); if (t.closest && t.closest(".afe-grip")) startDrag(st, e); if (t.classList && t.classList.contains("afe-turn")) { const r = selRange(st.ed); st.turnRange = r ? r.cloneRange() : null; } };
    st.wrap.addEventListener("mousedown", uiDown); st.offs.push(() => st.wrap.removeEventListener("mousedown", uiDown));
    const uiKey = e => onUiKey(st, e); st.wrap.addEventListener("keydown", uiKey); st.offs.push(() => st.wrap.removeEventListener("keydown", uiKey));
    const uiInput = e => { if (e.target.classList && e.target.classList.contains("afe-find-q")) findRun(st); }; st.wrap.addEventListener("input", uiInput); st.offs.push(() => st.wrap.removeEventListener("input", uiInput));
    const uiChange = e => onUiChange(st, e); st.wrap.addEventListener("change", uiChange); st.offs.push(() => st.wrap.removeEventListener("change", uiChange));
    afterRender(st);
    updateCount(st);
    return st;
  }
  function destroy(st) { (st.offs || []).forEach(f => f()); STATES.delete(st.ed); $all(".afe-ui", st.wrap).forEach(x => x.remove()); }

  /** Light clean-up after edits: stray text at the top level goes into a paragraph; to-do items always have their checkbox. */
  function normalize(st) {
    const ed = st.ed;
    if (!ed.firstChild || (ed.childNodes.length === 1 && ed.firstChild.nodeName === "BR")) { ed.innerHTML = emptyP(); return; }
    [...ed.childNodes].forEach(n => { if (n.nodeType === 3 && n.nodeValue.trim()) { const p = document.createElement("p"); p.dir = "auto"; n.replaceWith(p); p.appendChild(n); } });
    ed.querySelectorAll("li.ux-task").forEach(li => { if (!li.querySelector(":scope > input[type=checkbox]")) { const cb = document.createElement("input"); cb.type = "checkbox"; li.insertBefore(cb, li.firstChild); } });
    ed.querySelectorAll(":scope > div:not([class]):not([data-md])").forEach(d => { if (![...d.children].some(c => BLOCK_TAGS.test(c.tagName))) { const p = document.createElement("p"); p.dir = "auto"; while (d.firstChild) p.appendChild(d.firstChild); d.replaceWith(p); } });
    ed.querySelectorAll("[style]").forEach(x => { if (!x.closest(".afe-fig, .afe-atom, .afe-mermaid, .afe-ext, .afe-pv, math, .katex, svg") && !(x.tagName === "TD" || x.tagName === "TH") && !x.dataset.w) x.removeAttribute("style"); });
    ed.querySelectorAll("span:not([class]):not([data-md])").forEach(sp => { if (!sp.attributes.length) sp.replaceWith(...sp.childNodes); });
    ed.querySelectorAll("font").forEach(f => f.replaceWith(...f.childNodes));
    const last = ed.lastElementChild; if (last && (last.contentEditable === "false" || /^(TABLE|HR|DETAILS)$/.test(last.tagName) || last.classList.contains("afe-code") || last.classList.contains("afe-callout") || last.classList.contains("afe-cols"))) ed.insertAdjacentHTML("beforeend", emptyP());
  }
  /** Draw the fenced-code previews (registered preview languages) inside root, once per source. */
  function runPreviews(root, mode) {
    $all(".afe-pv", root).forEach(el => { const fn = PREVIEWS[el.dataset.pv]; if (!fn) return; const code = el.parentElement && $1("pre", el.parentElement); const src = code && mode === "edit" ? textOf(code) : el.dataset.src || ""; if (el.dataset.done === src) return; el.dataset.done = src; try { fn(el, src, mode); } catch (e) { console.error(e); } });
  }
  /** After the editor's HTML changed: previews, Mermaid diagrams, math and the extension blocks' after-render hooks. */
  function afterRender(st) {
    runPreviews(st.ed, "edit");
    $all(".afe-mermaid", st.ed).forEach(m => { const code = m.parentElement && $1("pre", m.parentElement); const src = code ? textOf(code) : m.dataset.src; if (m.dataset.done === src) return; m.dataset.done = src; renderMermaid(m, src); });
    if (st.ed.querySelector(".afe-math, .afe-imath") && !window.katex) wantKatex();
  }

  /* ---------- history ---------- */
  function snapshot(st) { return { html: st.ed.innerHTML, sel: selSnap(st.ed) }; }
  /** Record a change: the state before it goes on the undo stack when a new typing group starts (pause > 500 ms, a
   *  different kind of edit, or a forced boundary for commands). Then save. */
  function commit(st, force, kind) {
    const now = Date.now(); const html = st.ed.innerHTML;
    if (st.last && st.last.html !== html) {
      if (force || now - st.lastT > 500 || now - (st.groupT || 0) > 4000 || (kind || "") !== st.lastKind || !st.h.undo.length) { st.h.undo.push(st.last); st.groupT = now; if (st.h.undo.length > 200) st.h.undo.shift(); }
      st.h.redo.length = 0;
    }
    st.lastT = force ? 0 : now; st.lastKind = force ? "" : kind || "";
    st.last = snapshot(st);
    change(st);
  }
  /** The editor changed: live hooks, Markdown recomputed, the word count and onChange. */
  function change(st) { if (st.hb && !st.dragging) st.hb.hidden = true; LIVE_HOOKS.forEach(h => { try { if (h.change) h.change(st); } catch (e) { console.error(e); } }); const md = htmlToMd(st.ed); st.h.md = md; updateCount(st); if (st.opts.onChange) { try { st.opts.onChange(md); } catch (e) { console.error(e); } } if (st.find) findRun(st, true); }
  const flush = st => { if (st.last && st.last.html !== st.ed.innerHTML) commit(st, true); };
  /** Undo (or redo) one step of the editor's history, keeping the caret. */
  function undo(st, redo) {
    const from = redo ? st.h.redo : st.h.undo, to = redo ? st.h.undo : st.h.redo;
    if (st.last && st.last.html !== st.ed.innerHTML) { st.h.undo.push(st.last); st.last = snapshot(st); if (!redo) st.h.redo.length = 0; }
    const s = from.pop(); if (!s) return false;
    to.push(snapshot(st)); st.ed.innerHTML = s.html; selRestore(st.ed, s.sel); st.last = { html: s.html, sel: s.sel }; st.lastT = 0; st.lastKind = "";
    afterRender(st); change(st); return true;
  }
  document.addEventListener("selectionchange", () => { const a = document.activeElement; const st = a && STATES.get(a); if (!st) return; if (st.last && st.last.html === st.ed.innerHTML) st.last.sel = selSnap(st.ed); floatSoon(st); });

  /* ---------- keyboard ---------- */
  const mod = e => (e.ctrlKey || e.metaKey) && !e.altKey;
  /** The editor's keydown handler: menus, find, block selection, formatting shortcuts, Enter / Backspace / Tab, turn-into and markdown shortcuts. */
  function onKey(st, e) {
    if (st.opts.readOnly) return;
    const k = (e.key || "").toLowerCase();
    // an editor nested in another (a synced embed edited in place): the browser's Ctrl+Home / Ctrl+End would go to the start
    // or end of the outer editor and the next typing into the host page (round-3 audit fix, FULL-AFFINE B4)
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (k === "end" || k === "home") && st.ed.parentNode && edOf(st.ed.parentNode)) { e.preventDefault(); placeCaret(st.ed, k === "end"); return; }
    if (st.menu && menuKey(st, e)) return;
    for (const f of KEY_HOOKS) { try { if (f(st, e)) return; } catch (x) { console.error(x); } }
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (mod(e) && k === "z") { stop(); undo(st, e.shiftKey); return; }
    if (mod(e) && k === "y") { stop(); undo(st, true); return; }
    if (mod(e) && !e.shiftKey && k === "u") { stop(); exec(st, "underline"); return; }
    if (mod(e) && !e.shiftKey && k === "e") { stop(); toggleCode(st); return; }
    if (mod(e) && e.shiftKey && k === "s") { stop(); exec(st, "strikeThrough"); return; }
    if (mod(e) && e.shiftKey && k === "h") { stop(); applyColor(st, "bg", "yellow"); return; }
    if (mod(e) && !e.shiftKey && k === "k") { stop(); openLink(st); return; }
    if (mod(e) && !e.shiftKey && (k === "f" || k === "h")) { stop(); openFind(st, k === "h"); return; }
    if (mod(e) && !e.shiftKey && (k === "b" || k === "i")) { stop(); exec(st, k === "b" ? "bold" : "italic"); return; }
    if (e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { stop(); moveBlock(st, curBlock(st), e.key === "ArrowUp" ? -1 : 1); return; }
    if (mod(e) && e.altKey) { /* fallthrough */ }
    if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && /^[0-9]$/.test(e.key)) { stop(); const k = DIGIT_TURN[+e.key]; if (k === "callout") { const b = curBlock(st); if (b && b.classList && b.classList.contains("afe-callout")) return; turnInto(st, "callout"); } else turnInto(st, k); return; }
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.defaultPrevented) { e.stopPropagation(); return; } // table cells: js/tasks/rich-notes.js moves between cells
      stop(); tab(st, e.shiftKey); return;
    }
    if (e.key === "Enter" && !e.isComposing) { if (enter(st, e)) stop(); return; }
    if (e.key === "Backspace" && !e.isComposing) { if (backspace(st)) stop(); return; }
    if (e.key === "Escape") { if (hideFloat(st)) stop(); }
  }
  function exec(st, cmd) { st.ed.focus(); document.execCommand(cmd); commit(st, true); }
  /** Toggle inline code on the selection (or unwrap the code it is in). */
  function toggleCode(st) {
    const r = selRange(st.ed); if (!r) return; const s = getSelection();
    const inCode = (() => { let n = r.startContainer; while (n && n !== st.ed) { if (n.nodeName === "CODE") return n; n = n.parentNode; } return null; })();
    if (inCode && r.collapsed) { let after = inCode.nextSibling; if (!after || after.nodeType !== 3) { after = document.createTextNode("\u200b"); inCode.after(after); } else if (after.nodeValue[0] !== "\u200b") after.nodeValue = "\u200b" + after.nodeValue; const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); return; }
    if (inCode) { inCode.replaceWith(...inCode.childNodes); commit(st, true); return; }
    const code = document.createElement("code");
    if (r.collapsed) { st.pendCode = { n: r.startContainer, o: r.startOffset }; return; } // the next typed text starts an inline code span (see beforeinput)
    else { code.textContent = r.toString(); r.deleteContents(); r.insertNode(code); const nr = document.createRange(); nr.setStartAfter(code); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); }
    commit(st, true);
  }
  /** The text of a line element before the range start. */
  const textBefore = (el, r) => { const x = document.createRange(); try { x.setStart(el, 0); x.setEnd(r.startContainer, r.startOffset); } catch (e) { return ""; } return x.toString().replace(/\u00a0/g, " ").replace(ZW, ""); };
  /** The text of a line element after the range end. */
  const textAfter = (el, r) => { const x = document.createRange(); try { x.setStart(r.endContainer, r.endOffset); x.setEnd(el, el.childNodes.length); } catch (e) { return ""; } return x.toString().replace(ZW, ""); };
  const isEmptyLine = el => !el.textContent.replace(ZW, "").replace(/\u00a0/g, " ").trim() && !el.querySelector("img, .afe-atom, hr");
  /** Enter: split the line (lists continue, empty items exit, headings end, code and quotes keep going); false when the browser should handle it. */
  function enter(st, e) {
    const r = selRange(st.ed); if (!r) return false;
    const line = lineEl(st.ed, r.startContainer);
    if (!line) return false;
    const pre = line.closest("pre");
    if (pre) { // code block: newline; Enter on a trailing empty line twice leaves the block
      if (e.shiftKey || e.ctrlKey) { exitAfter(st, pre.closest(".afe-code") || pre); return true; }
      const before = textBefore(pre, r), all = textOf(pre).replace(/\n$/, "");
      if (before.length >= all.length && /\n\n$/.test(before + "\n") && before.endsWith("\n") && all.endsWith("\n")) { const c = pre.querySelector("code") || pre; c.textContent = all.replace(/\n+$/, ""); exitAfter(st, pre.closest(".afe-code") || pre); return true; }
      if (!r.collapsed) r.deleteContents();
      const tn = document.createTextNode("\n" + (before.length >= all.length && !all.endsWith("\n") ? "\n" : "")); r.insertNode(tn);
      const nr = document.createRange(); nr.setStart(tn, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
      commit(st, false, "type"); codeSoon(st, pre); return true;
    }
    if (e.shiftKey) return false;
    if (line.tagName === "SUMMARY") { const d = line.parentElement; d.open = true; let body = $1(":scope > .afe-tg-body", d); if (!body) { body = document.createElement("div"); body.className = "afe-tg-body"; d.appendChild(body); } const f = body.firstElementChild; if (f && f.tagName === "P" && isEmptyLine(f)) { placeCaret(f); commit(st, true); return true; } const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; body.insertBefore(p, body.firstChild); placeCaret(p); commit(st, true); return true; }
    const txt = line.textContent.replace(ZW, "").replace(/\u00a0/g, " ");
    if (line.tagName === "P" && /^\s*-{3,}\s*$/.test(txt)) { const hr = document.createElement("hr"); const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.replaceWith(hr); hr.after(p); placeCaret(p); commit(st, true); return true; }
    let m;
    if (line.tagName === "P" && (m = /^\s*```\s*([\w+#.-]*)\s*$/.exec(txt))) { insertCode(st, m[1], line); return true; }
    if (line.tagName === "P" && (m = /^\s*\$\$\s*$/.exec(txt))) { line.innerHTML = "<br>"; placeCaret(line); insertMath(st); return true; }
    if (line.tagName === "LI") {
      const li = line;
      if (isEmptyLine(li)) { outdentOrExit(st, li); return true; }
      if (li.classList.contains("ux-task")) { splitTask(st, li, r); return true; }
      return false;
    }
    // leave a callout, toggle body, column or quote with Enter on an empty last paragraph
    if (line.tagName === "P" && isEmptyLine(line) && !line.nextElementSibling) {
      const box = line.parentElement; const outer = box && (box.classList.contains("afe-co-body") ? box.parentElement : box.classList.contains("afe-tg-body") ? box.parentElement : box.tagName === "BLOCKQUOTE" ? box : null);
      if (outer && line.previousElementSibling) { line.remove(); exitAfter(st, outer); return true; }
    }
    if (line.tagName === "BLOCKQUOTE" && isEmptyLine(line)) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.replaceWith(p); placeCaret(p); commit(st, true); return true; }
    if (/^H[1-6]$/.test(line.tagName) && !textAfter(line, r).trim()) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; line.after(p); placeCaret(p); commit(st, true); return true; }
    return false;
  }
  function exitAfter(st, block) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; block.after(p); placeCaret(p); commit(st, true); }
  /** Split a to-do or list item at the caret into two items (the tail and any sub-list move to the new one). */
  function splitTask(st, li, r) {
    const tail = document.createRange(); tail.setStart(r.endContainer, r.endOffset);
    const sub = li.querySelector(":scope > ul, :scope > ol"); if (sub) tail.setEndBefore(sub); else tail.setEnd(li, li.childNodes.length);
    if (!r.collapsed) r.deleteContents();
    const frag = tail.extractContents();
    const nli = document.createElement("li"); nli.className = "ux-task"; const cb = document.createElement("input"); cb.type = "checkbox";
    if (!frag.textContent.replace(/[\u200b\s]/g, "") && !frag.querySelector("img,.afe-atom")) while (frag.firstChild) frag.removeChild(frag.firstChild);
    nli.appendChild(cb); nli.appendChild(frag);
    const f0 = cb.nextSibling; if (f0 && f0.nodeType === 3) f0.nodeValue = f0.nodeValue.replace(/^[ \u00a0]+/, "");
    if (!nli.textContent.trim() && !nli.querySelector("img")) nli.appendChild(document.createElement("br"));
    if (sub) nli.appendChild(sub);
    if (!li.textContent.trim()) li.appendChild(document.createElement("br"));
    li.after(nli); placeCaret(nli);
    commit(st, true);
  }
  /** An empty list item: outdent it, or at top level turn it into a paragraph after the list. */
  function outdentOrExit(st, li) {
    const list = li.parentElement; const parentLi = list.parentElement && list.parentElement.tagName === "LI" ? list.parentElement : null;
    if (parentLi) { outdent(st, li); return; }
    const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>";
    const after = [...list.children].slice([...list.children].indexOf(li) + 1);
    li.remove();
    if (after.length) { const nl = document.createElement(list.tagName); after.forEach(x => nl.appendChild(x)); list.after(nl); }
    list.after(p); if (!list.children.length) list.remove();
    placeCaret(p); commit(st, true);
  }
  /** Tab / Shift+Tab: indent or outdent list items (in a table, move between cells; in code, insert or remove spaces). */
  function tab(st, shift) {
    const r = selRange(st.ed); if (!r) return;
    const line = lineEl(st.ed, r.startContainer);
    if (line && line.closest("pre")) { if (!shift) { const tn = document.createTextNode("  "); r.deleteContents(); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, false, "type"); } return; }
    let li = line && line.tagName === "LI" ? line : line && line.closest && line.closest("li");
    if (li && st.ed.contains(li)) { if (shift) outdent(st, li); else indent(st, li); return; }
    if (!shift && line && line.tagName === "P") { // nest a paragraph under the list above it
      const prev = line.previousElementSibling;
      if (prev && /^(UL|OL)$/.test(prev.tagName)) { const nli = document.createElement("li"); while (line.firstChild) nli.appendChild(line.firstChild); const host = prev.lastElementChild; let sub = host && host.querySelector(":scope > ul, :scope > ol"); if (!sub && host) { sub = document.createElement(prev.tagName); host.appendChild(sub); } (sub || prev).appendChild(nli); line.remove(); placeCaret(nli, true); commit(st, true); }
    }
  }
  /** Indent a list item under the item before it. */
  function indent(st, li) {
    const prev = li.previousElementSibling; if (!prev || prev.tagName !== "LI") return;
    const snap = selSnapRel(li);
    let sub = [...prev.children].reverse().find(c => /^(UL|OL)$/.test(c.tagName));
    if (!sub) { sub = document.createElement(li.parentElement.tagName); prev.appendChild(sub); }
    sub.appendChild(li); restoreRel(li, snap); commit(st, true);
  }
  /** Outdent a list item (at top level it becomes a paragraph). */
  function outdent(st, li) {
    const list = li.parentElement; const parentLi = list.parentElement && list.parentElement.tagName === "LI" ? list.parentElement : null;
    if (!parentLi) { // top level: becomes a paragraph
      if (li.classList.contains("ux-task")) { const cb = li.querySelector(":scope > input"); if (cb) cb.remove(); li.classList.remove("ux-task"); if (!li.className) li.removeAttribute("class"); commit(st, true); return; }
      outdentOrExit(st, li); const p = curBlock(st); if (p && p.tagName === "P") { /* keep the text */ } return;
    }
    const snap = selSnapRel(li);
    const after = [...list.children].slice([...list.children].indexOf(li) + 1);
    if (after.length) { let sub = [...li.children].find(c => /^(UL|OL)$/.test(c.tagName)); if (!sub) { sub = document.createElement(list.tagName); li.appendChild(sub); } after.forEach(x => sub.appendChild(x)); }
    parentLi.after(li); if (!list.children.length) list.remove();
    restoreRel(li, snap); commit(st, true);
  }
  /** The caret as (node, offset), to restore after moving an element. */
  function selSnapRel(el) { const r = getSelection().rangeCount ? getSelection().getRangeAt(0) : null; return r ? { n: r.startContainer, o: r.startOffset } : null; }
  /** Restore a caret saved by selSnapRel (end of el when the node is gone). */
  function restoreRel(el, sn) { if (!sn || !document.contains(sn.n)) { placeCaret(el, true); return; } const r = document.createRange(); r.setStart(sn.n, Math.min(sn.o, sn.n.nodeType === 3 ? sn.n.length : sn.n.childNodes.length)); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); }
  /** Backspace at the start of a line: join it with the line before, outdent list items, turn special blocks back into paragraphs; false to let the browser act. */
  function backspace(st) {
    const r = selRange(st.ed); if (!r || !r.collapsed) return false;
    const line = lineEl(st.ed, r.startContainer); if (!line || line.closest("pre")) return false;
    if (textBefore(line, r).length) return false;
    if (/^H[1-6]$/.test(line.tagName) || (line.tagName === "BLOCKQUOTE" && !line.querySelector("p"))) { turnEl(st, line, "p"); return true; }
    if (line.tagName === "LI" && line.classList.contains("ux-task")) { const cb = line.querySelector(":scope > input"); if (cb) cb.remove(); line.classList.remove("ux-task"); if (!line.className) line.removeAttribute("class"); const f = line.firstChild; if (f && f.nodeType === 3) f.nodeValue = f.nodeValue.replace(/^[ \u00a0]/, ""); placeCaret(line); commit(st, true); return true; }
    if (line.tagName === "P") {
      const box = line.parentElement; const first = !line.previousElementSibling;
      if (first && box && (box.classList.contains("afe-co-body") || box.classList.contains("afe-tg-body") || box.tagName === "BLOCKQUOTE")) { // unwrap the container
        const outer = box.tagName === "BLOCKQUOTE" ? box : box.parentElement; const kids = [...box.childNodes]; outer.after(...kids); outer.remove(); placeCaret(line); commit(st, true); return true;
      }
      const prev = line.previousElementSibling;
      if (prev && (prev.contentEditable === "false" || prev.tagName === "HR")) { if (isEmptyLine(line)) { line.remove(); } prev.remove(); const n = line.isConnected ? line : null; if (n) placeCaret(n); commit(st, true); return true; }
    }
    return false;
  }

  /* ---------- input: Markdown shortcuts, menus, clean-up ---------- */
  function onInput(st, e) {
    const kind = /^delete/.test(e.inputType || "") ? "del" : e.inputType === "insertText" || e.inputType === "insertCompositionText" ? "type" : e.inputType || "type";
    if (e.inputType === "insertText" && e.data === " ") mdShortcut(st);
    if (e.inputType === "insertParagraph" || e.inputType === "insertFromPaste" || e.inputType === "insertText" && !st.ed.firstElementChild) normalize(st);
    if (e.inputType === "insertParagraph") { const r = selRange(st.ed); const li = r && lineEl(st.ed, r.startContainer); if (li && li.tagName === "LI" && li.classList.contains("ux-task")) { const cb = li.querySelector(":scope > input"); if (cb) cb.checked = false; } }
    const r = selRange(st.ed); const pre = r && r.startContainer.parentElement && r.startContainer.parentElement.closest && r.startContainer.parentElement.closest("pre"); if (pre && st.ed.contains(pre)) codeSoon(st, pre);
    triggerMenus(st, e);
    commit(st, false, kind);
  }
  /** Markdown shortcuts typed at the start of a line (# , - , 1. , [] , > , ``` , --- , $$ …) and inline ones (**bold**, `code`), turning the line into its block. */
  function mdShortcut(st) {
    const r = selRange(st.ed); if (!r || !r.collapsed) return false;
    const node = r.startContainer; if (node.nodeType !== 3) return false;
    const line = lineEl(st.ed, node); if (!line || line.closest("pre")) return false;
    const before = textBefore(line, r);
    const blockRules = [[/^# $/, "h1"], [/^## $/, "h2"], [/^### $/, "h3"], [/^#### $/, "h4"], [/^##### $/, "h5"], [/^###### $/, "h6"], [/^\*\*\* $/, "dots"], [/^[-*+] $/, "ul"], [/^1[.)] $/, "ol"], [/^> $/, "quote"], [/^" $/, "quote"], [/^\[ ?\] $/, "todo"], [/^\[[xX]\] $/, "todox"], [/^>> $/, "toggle"], [/^-{3,} $/, "hr"], [/^```([\w+#.-]*) $/, "code"], [/^\$\$ $/, "math"]];
    for (const [re, kind] of blockRules) {
      const m = re.exec(before); if (!m) continue;
      if (line.tagName === "LI" && !/todo/.test(kind)) continue;
      if (line.tagName !== "P" && line.tagName !== "LI" && !/^H/.test(line.tagName)) continue;
      const del = document.createRange(); del.setStart(line, 0); del.setEnd(r.startContainer, r.startOffset); del.deleteContents();
      if (!line.textContent && !line.querySelector("br,img,.afe-atom")) line.appendChild(document.createElement("br"));
      placeCaret(line);
      if (kind === "hr" || kind === "dots") { const hr = document.createElement("hr"); if (kind === "dots") hr.className = "afe-dots"; line.before(hr); if (isEmptyLine(line)) { /* keep the paragraph for typing */ } commit(st, true); }
      else if (kind === "code") insertCode(st, m[1], line);
      else if (kind === "math") insertMath(st);
      else if (kind === "todox") { turnInto(st, "todo"); const li = lineEl(st.ed, getSelection().anchorNode); const cb = li && li.querySelector("input"); if (cb) cb.checked = true; }
      else turnInto(st, kind);
      return true;
    }
    const txt = node.nodeValue.slice(0, r.startOffset).replace(/\u00a0/g, " ");
    const m = /(\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|==([^=\n]+)==|`([^`\n]+)`|(^|[^*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*|(^|[^\w$\\])\$([^\s$](?:[^$\n]*[^\s$])?)\$) $/.exec(txt);
    if (!m) return false;
    const lead = m[6] != null ? m[6] : m[8] != null ? m[8] : "";
    const start = m.index + lead.length; const end = r.startOffset;
    let el;
    if (m[2]) { el = document.createElement("strong"); el.textContent = m[2]; }
    else if (m[3]) { el = document.createElement("del"); el.textContent = m[3]; }
    else if (m[4]) { el = document.createElement("mark"); el.textContent = m[4]; }
    else if (m[5]) { el = document.createElement("code"); el.textContent = m[5]; }
    else if (m[7]) { el = document.createElement("em"); el.textContent = m[7]; }
    else if (m[9]) { const t = document.createElement("template"); t.innerHTML = atom("$" + m[9] + "$", "afe-imath", mathHTML(m[9], false)); el = t.content.firstChild; }
    if (!el) return false;
    const rest = node.nodeValue.slice(end);
    const beforeTxt = node.nodeValue.slice(0, start);
    const after = document.createTextNode("\u00a0" + rest);
    node.nodeValue = beforeTxt; node.after(el); el.after(after);
    const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr);
    return true;
  }

  /* ---------- block conversion ("Turn into") ---------- */
  const DIGIT_TURN = ["p", "h1", "h2", "h3", "quote", "callout", "todo", "ul", "ol", "toggle"]; // Ctrl+Alt+0 … 9
  const TURN = [["p", "Text"], ["h1", "Heading 1"], ["h2", "Heading 2"], ["h3", "Heading 3"], ["h4", "Heading 4"], ["h5", "Heading 5"], ["h6", "Heading 6"], ["ul", "Bulleted list"], ["ol", "Numbered list"], ["todo", "To-do list"], ["toggle", "Toggle list"], ["quote", "Quote"], ["callout", "Callout"], ["code", "Code block"]];
  const turnLabel = k => IT("slash." + (k === "p" ? "text" : k), (TURN.find(x => x[0] === k) || [k, k])[1]);
  /** The inline content of a line element as a fragment (checkbox and nested lists left out). */
  function inlineOf(el) { // inline content nodes of a line element (no checkbox, no nested lists)
    const frag = document.createDocumentFragment();
    [...el.childNodes].forEach(c => { if (c.nodeType === 1 && (/^(UL|OL|INPUT)$/.test(c.tagName) || c.classList.contains("afe-tw"))) return; if (c.nodeType === 1 && c.classList.contains("afe-sum")) { [...c.childNodes].forEach(x => frag.appendChild(x.cloneNode(true))); return; } frag.appendChild(c.cloneNode(true)); });
    const f = frag.firstChild; if (f && f.nodeType === 3) f.nodeValue = f.nodeValue.replace(/^[ \u00a0]+/, "");
    while (frag.lastChild && (frag.lastChild.nodeName === "BR" || (frag.lastChild.nodeType === 3 && !frag.lastChild.nodeValue))) frag.removeChild(frag.lastChild);
    return frag;
  }
  /** Turn the line (or block) at the caret into another kind. */
  function turnInto(st, kind) {
    const r = selRange(st.ed); let line = r ? lineEl(st.ed, r.startContainer) : null;
    if (!line) { const b = curBlock(st); line = b; }
    if (!line || line.closest("pre") || /^(TD|TH|FIGCAPTION)$/.test(line.tagName)) return;
    turnEl(st, line, kind);
  }
  /** Turn a line element into another block kind (paragraph, heading, list, to-do, quote, callout, toggle, code), keeping its text, metadata and caret offset. */
  function turnEl(st, line, kind) {
    const off = (() => { const r = selRange(st.ed); return r && line.contains(r.startContainer) ? textBefore(line, r).length : null; })();
    const content = inlineOf(line); const sub = line.tagName === "LI" ? line.querySelector(":scope > ul, :scope > ol") : null;
    let unit = line;
    if (line.tagName === "SUMMARY") unit = line.parentElement;
    if (line.tagName === "LI") { // take the item out of its list
      const list = line.parentElement; const after = [...list.children].slice([...list.children].indexOf(line) + 1);
      if (["ul", "ol", "todo"].includes(kind)) { // stay a list item; just change the list type / checkbox
        const want = kind === "ol" ? "OL" : "UL";
        line.classList.toggle("ux-task", kind === "todo"); if (!line.className) line.removeAttribute("class");
        const cb = line.querySelector(":scope > input[type=checkbox]"); if (kind === "todo" && !cb) { const c = document.createElement("input"); c.type = "checkbox"; line.insertBefore(c, line.firstChild); } if (kind !== "todo" && cb) { if (cb.nextSibling && cb.nextSibling.nodeType === 3) cb.nextSibling.nodeValue = cb.nextSibling.nodeValue.replace(/^[ \u00a0]/, ""); cb.remove(); }
        if (list.tagName !== want) { const before = [...list.children].slice(0, [...list.children].indexOf(line)); const nl = document.createElement(want); nl.appendChild(line); if (before.length) list.after(nl); else list.before(nl); if (after.length) { const rest = document.createElement(list.tagName); after.forEach(x => rest.appendChild(x)); nl.after(rest); } if (!list.children.length) list.remove(); }
        placeAt(st, line, off); commit(st, true); return;
      }
      const marker = document.createComment("afe");
      if (after.length) { const rest = document.createElement(list.tagName); after.forEach(x => rest.appendChild(x)); list.after(rest); }
      list.after(marker); line.remove(); if (!list.children.length) list.remove();
      const el = buildBlock(kind, content); keepMeta(line, el); marker.replaceWith(el); if (sub) el.after(sub);
      placeAt(st, el, off); commit(st, true); return;
    }
    if (line.tagName === "BLOCKQUOTE" && line.querySelector("p")) unit = line;
    const par = line.parentElement; // the only paragraph of a quote or callout: the whole box changes (Ctrl+Alt+0 after Ctrl+Alt+4)
    if (line.tagName === "P" && par && par.parentElement === st.ed && par.tagName === "BLOCKQUOTE" && par.children.length === 1) unit = par;
    if (line.tagName === "P" && par && par.classList.contains("afe-co-body") && par.children.length === 1 && par.parentElement.parentElement === st.ed) unit = par.parentElement;
    const el = buildBlock(kind, content); keepMeta(line, el);
    unit.replaceWith(el); placeAt(st, el, off); commit(st, true);
  }
  /** Copy a block's id, direction and alignment from the old element to the element that replaces it. */
  function keepMeta(from, el) {
    const bid = from.dataset && from.dataset.bid; const dir = from.getAttribute && from.getAttribute("dir");
    const t = el.tagName === "DETAILS" ? $1(".afe-sum", el) && el : el.tagName === "BLOCKQUOTE" || el.classList.contains("afe-callout") ? $1("p", el) : /^(UL|OL)$/.test(el.tagName) ? $1("li", el) : el;
    if (!t) return; if (bid && t.tagName !== "DETAILS") t.dataset.bid = bid; if (dir && dir !== "auto") t.setAttribute("dir", dir);
    const al = from.dataset && from.dataset.align; if (al && /^(P|H[1-6])$/.test(t.tagName)) t.dataset.align = al;
  }
  /** A new block element of a kind with the given inline content. */
  function buildBlock(kind, content) {
    const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const fill = (e, c) => { e.appendChild(c); if (!e.textContent.trim() && !e.querySelector("img,.afe-atom")) e.appendChild(document.createElement("br")); return e; };
    let el;
    if (/^h[1-6]$/.test(kind)) el = fill(mk(kind), content);
    else if (kind === "p") { el = fill(mk("p"), content); el.dir = "auto"; }
    else if (kind === "quote") { el = mk("blockquote"); const p = fill(mk("p"), content); p.dir = "auto"; el.appendChild(p); }
    else if (kind === "ul" || kind === "ol" || kind === "todo") { el = mk(kind === "ol" ? "ol" : "ul"); const li = mk("li", kind === "todo" ? "ux-task" : ""); if (!li.className) li.removeAttribute("class"); if (kind === "todo") { const cb = document.createElement("input"); cb.type = "checkbox"; li.appendChild(cb); } fill(li, content); el.appendChild(li); }
    else if (kind === "toggle" || /^toggleh[1-3]$/.test(kind)) { el = mk("details", "afe-toggle"); el.open = true; if (kind !== "toggle") el.dataset.h = kind.slice(-1); el.innerHTML = `<summary><span class="afe-tw" contenteditable="false" data-afe-cmd="tg-flip" role="button" tabindex="-1" aria-label="${E(IT("toggleOpen", "Show or hide"))}"></span><span class="afe-sum"></span></summary><div class="afe-tg-body">${emptyP()}</div>`; fill($1(".afe-sum", el), content); }
    else if (kind === "callout") { el = mk("div", "afe-callout"); el.dataset.kind = "note"; el.dataset.emoji = CALLOUTS.note; el.innerHTML = `<span class="afe-co-ic" contenteditable="false" data-afe-cmd="co-menu" role="button" tabindex="-1" aria-label="${E(IT("calloutIcon", "Callout icon and colour"))}">${CALLOUTS.note}</span><div class="afe-co-body"></div>`; const p = fill(mk("p"), content); p.dir = "auto"; $1(".afe-co-body", el).appendChild(p); }
    else if (kind === "code") { const d = document.createElement("div"); d.textContent = ""; d.appendChild(content); const t = document.createElement("template"); t.innerHTML = blocksHTML([{ t: "code", lang: "", text: d.textContent }], "edit"); el = t.content.firstChild; }
    else el = fill(mk("p"), content);
    return el;
  }
  /** Put the caret at a text offset inside a block (the right inner element for toggles, quotes, lists and callouts). */
  function placeAt(st, el, off) {
    const target = el.tagName === "DETAILS" ? $1(".afe-sum", el) : el.tagName === "BLOCKQUOTE" || el.classList.contains("afe-callout") ? $1("p", el) : /^(UL|OL)$/.test(el.tagName) ? $1("li", el) : el.classList.contains("afe-code") ? $1("code", el) : el;
    if (!target) return; st.ed.focus();
    if (off == null) { placeCaret(target, true); return; }
    const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT); let n, left = off;
    while ((n = w.nextNode())) { const v = n.nodeValue.replace(ZW, ""); if (left <= v.length) { const r = document.createRange(); r.setStart(n, Math.min(left, n.length)); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); return; } left -= v.length; }
    placeCaret(target, true);
  }

  /* ---------- inserting blocks ---------- */
  function insertNodes(st, html, ref) {
    const t = document.createElement("template"); t.innerHTML = html; const nodes = [...t.content.childNodes];
    let blk = ref || curBlock(st);
    if (blk && blk.parentNode && blk.parentNode.tagName === "BLOCKQUOTE") blk = blk.parentNode;
    const lone = blk && blk.tagName === "P" && isEmptyLine(blk);
    if (lone) blk.replaceWith(...nodes); else if (blk) blk.after(...nodes); else st.ed.append(...nodes);
    const last = nodes[nodes.length - 1];
    if (last && last.nodeType === 1 && (!last.nextElementSibling || last.nextElementSibling.contentEditable === "false") && last.tagName !== "P") last.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" }));
    return nodes;
  }
  /** Insert block HTML at the caret (after the current block), render its extras and focus it. */
  function insertBlock(st, html, focusSel) {
    st.ed.focus(); const nodes = insertNodes(st, html);
    const first = nodes[0];
    const target = focusSel && first.querySelector ? first.querySelector(focusSel) : null;
    if (target) placeCaret(target, true);
    else if (first && (first.contentEditable === "false" || first.tagName === "HR")) { const n = first.nextElementSibling; if (n) placeCaret(n); }
    else if (first) placeCaret(first, true);
    afterRender(st); commit(st, true); return first;
  }
  /** Insert a code block (the default code language from Settings → Editor), moving the current line's text into it. */
  function insertCode(st, lang, line) {
    st.ed.focus(); const l = (lang || S.settings.codeLang || "").toLowerCase(); // Settings → Editor: the default code language
    const t = document.createElement("template"); t.innerHTML = blocksHTML([{ t: "code", lang: l, text: "" }], "edit");
    const el = t.content.firstChild; const ref = line || curBlock(st);
    if (ref && ref.tagName === "P" && isEmptyLine(ref)) ref.replaceWith(el); else if (ref && ref.tagName === "P" && line) ref.replaceWith(el); else if (ref) ref.after(el); else st.ed.appendChild(el);
    if (!el.nextElementSibling) el.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" }));
    const code = $1("code", el); placeCaret(code); afterRender(st); commit(st, true);
  }
  function insertMath(st) { const el = insertBlock(st, blocksHTML([{ t: "math", tex: "" }], "edit")); openMathEdit(st, el); }
  const BLOCK_SNIPPET = {
    divider: () => "<hr>",
    dots: () => '<hr class="afe-dots">',
    callout: () => blocksHTML([{ t: "callout", kind: "note", emoji: CALLOUTS.note, blocks: [] }], "edit"),
    toggle: () => blocksHTML([{ t: "toggle", open: true, level: 0, summary: "", blocks: [] }], "edit"),
    toggleh1: () => blocksHTML([{ t: "toggle", open: true, level: 1, summary: "", blocks: [] }], "edit"),
    toggleh2: () => blocksHTML([{ t: "toggle", open: true, level: 2, summary: "", blocks: [] }], "edit"),
    toggleh3: () => blocksHTML([{ t: "toggle", open: true, level: 3, summary: "", blocks: [] }], "edit"),
    table: () => blocksHTML([{ t: "table", head: [IT("col", "Column {n}", { n: 1 }), IT("col", "Column {n}", { n: 2 }), IT("col", "Column {n}", { n: 3 })], rows: [["", "", ""], ["", "", ""]], align: [] }], "edit"),
    cols2: () => blocksHTML([{ t: "cols", cols: [[], []] }], "edit"),
    cols3: () => blocksHTML([{ t: "cols", cols: [[], [], []] }], "edit"),
    cols4: () => blocksHTML([{ t: "cols", cols: [[], [], [], []] }], "edit")
  };
  const FOCUS_OF = { callout: ".afe-co-body p", toggle: ".afe-sum", toggleh1: ".afe-sum", toggleh2: ".afe-sum", toggleh3: ".afe-sum", table: "th", cols2: ".afe-col p", cols3: ".afe-col p", cols4: ".afe-col p" };

  /* ---------- slash menu ---------- */
  const SLASH = [
    ["text", "Text", "paragraph plain", "¶", st => turnInto(st, "p")],
    ["h1", "Heading 1", "title big h1 #", "H1", st => turnInto(st, "h1")],
    ["h2", "Heading 2", "subtitle h2 ##", "H2", st => turnInto(st, "h2")],
    ["h3", "Heading 3", "h3 ###", "H3", st => turnInto(st, "h3")],
    ["h4", "Heading 4", "h4 #### other headings small", "H4", st => turnInto(st, "h4")],
    ["h5", "Heading 5", "h5 ##### other headings small", "H5", st => turnInto(st, "h5")],
    ["h6", "Heading 6", "h6 ###### other headings small", "H6", st => turnInto(st, "h6")],
    ["ul", "Bulleted list", "bullet unordered list -", "•", st => turnInto(st, "ul")],
    ["ol", "Numbered list", "number ordered list 1.", "1.", st => turnInto(st, "ol")],
    ["todo", "To-do list", "checkbox task check todo []", "☐", st => turnInto(st, "todo")],
    ["toggle", "Toggle list", "collapse details expand", "▸", st => insertBlock(st, BLOCK_SNIPPET.toggle(), FOCUS_OF.toggle)],
    ["toggleh1", "Toggle heading 1", "collapse heading", "▸H1", st => insertBlock(st, BLOCK_SNIPPET.toggleh1(), ".afe-sum")],
    ["toggleh2", "Toggle heading 2", "collapse heading", "▸H2", st => insertBlock(st, BLOCK_SNIPPET.toggleh2(), ".afe-sum")],
    ["toggleh3", "Toggle heading 3", "collapse heading", "▸H3", st => insertBlock(st, BLOCK_SNIPPET.toggleh3(), ".afe-sum")],
    ["quote", "Quote", "blockquote citation \"", "❝", st => turnInto(st, "quote")],
    ["callout", "Callout", "note tip warning info box emoji", "💡", st => insertBlock(st, BLOCK_SNIPPET.callout(), FOCUS_OF.callout)],
    ["divider", "Divider", "line separator hr ---", "—", st => insertBlock(st, BLOCK_SNIPPET.divider())],
    ["dots", "Dots divider", "dots separator asterisks *** divider", "•••", st => insertBlock(st, BLOCK_SNIPPET.dots())],
    ["code", "Code block", "snippet program ``` pre", "{ }", st => insertCode(st, "")],
    ["mermaid", "Mermaid diagram", "chart flowchart graph diagram", "⎔", st => insertCode(st, "mermaid")],
    ["math", "Math equation", "formula latex katex tex $$", "∑", st => insertMath(st)],
    ["imath", "Inline formula", "math latex inline $", "x²", st => openMathInline(st)],
    ["table", "Table", "grid rows columns", "▦", st => insertBlock(st, BLOCK_SNIPPET.table(), FOCUS_OF.table)],
    ["image", "Image", "picture photo upload url", "🖼", st => openMedia(st, "image")],
    ["gallery", "Photo gallery", "images photos grid", "🖼🖼", st => openMedia(st, "gallery")],
    ["file", "File", "attachment upload document", "📎", st => openMedia(st, "file")],
    ["video", "Video", "movie clip embed", "🎬", st => openMedia(st, "video")],
    ["audio", "Audio", "sound music recording", "🎵", st => openMedia(st, "audio")],
    ["pdf", "PDF", "document embed", "📄", st => openMedia(st, "pdf")],
    ["card", "Link preview", "bookmark link card url embed", "🔗", st => openMedia(st, "card")],
    ["date", "Date or reminder", "today tomorrow reminder alarm @", "📅", st => openDateMenu(st, "")],
    ["emoji", "Emoji", "smiley icon :", "😀", st => openEmojiMenu(st, "")],
    ["cols2", "2 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols2(), FOCUS_OF.cols2)],
    ["cols3", "3 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols3(), FOCUS_OF.cols3)],
    ["cols4", "4 columns", "columns layout side", "▥", st => insertBlock(st, BLOCK_SNIPPET.cols4(), FOCUS_OF.cols4)]
  ];
  const EXTRA_SLASH = [];
  /** The slash menu's items for a query: built-in commands and registered ones (AFE.registerSlash), matched on label and keywords. */
  function slashItems(q) {
    q = String(q || "").toLowerCase().trim();
    const all = SLASH.map(([id, label, kw, icon, run]) => ({ id, label: IT("slash." + id, label), kw: label.toLowerCase() + " " + kw, icon, run })).concat(EXTRA_SLASH.map(x => ({ id: x.id, label: typeof x.label === "function" ? x.label() : x.label, kw: String(x.keywords || "") + " " + String(typeof x.label === "function" ? x.label() : x.label).toLowerCase(), icon: x.icon || "•", run: x.run })));
    if (!q) return all;
    const score = x => { const l = x.label.toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : l.includes(q) ? 2 : x.id.startsWith(q) ? 3 : x.kw.split(/\s+/).some(w => w.startsWith(q)) ? 4 : 9; };
    return all.map((x, i) => ({ x, i, s: score(x) })).filter(o => o.s < 9).sort((a, b) => a.s - b.s || a.i - b.i).map(o => o.x);
  }

  /* ---------- popup menus (slash, emoji, @date, mention-paste) ---------- */
  function caretRect(st) {
    const r = selRange(st.ed); let rect = null;
    if (r) { const rr = r.cloneRange(); rr.collapse(true); rect = rr.getClientRects()[0] || null; if (!rect) { const ln = lineEl(st.ed, r.startContainer) || r.startContainer.parentElement; rect = ln && ln.getBoundingClientRect ? ln.getBoundingClientRect() : null; } }
    return rect || st.ed.getBoundingClientRect();
  }
  /** Position a pop-up inside the editor wrapper next to a rectangle (above or below). */
  function posIn(st, el, rect, above) {
    const w = st.wrap.getBoundingClientRect(); el.style.left = Math.max(0, Math.min(rect.left - w.left, w.width - Math.min(el.offsetWidth || 240, w.width))) + "px";
    el.style.top = (above ? rect.top - w.top - (el.offsetHeight || 36) - 6 : rect.bottom - w.top + 4) + "px";
  }
  /** Open a pop-up menu (slash, mention, date, emoji, …) at the caret with its items and pick handler. */
  function openMenu(st, type, items, opts) {
    closeMenu(st);
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-menu afe-m-" + type; el.setAttribute("role", "listbox"); el.setAttribute("aria-label", opts.label || type);
    st.wrap.appendChild(el);
    st.menu = { type, el, items, i: 0, start: opts.start || null, q: opts.q || "", onPick: opts.onPick, extra: opts.extra || "" };
    renderMenu(st); posIn(st, el, caretRect(st)); return st.menu;
  }
  /** Draw the open menu's items (or "No matches") with the active one marked. */
  function renderMenu(st) {
    const m = st.menu; if (!m) return;
    if (!m.items.length && !m.extra) { m.el.innerHTML = `<div class="afe-mi-none muted">${E(IT("noMatch", "No matches"))}</div>`; return; }
    m.el.innerHTML = m.items.map((x, k) => `<button type="button" class="afe-mi${k === m.i ? " on" : ""}" role="option" aria-selected="${k === m.i}" data-k="${k}">${x.icon ? `<span class="afe-mi-ic">${E(x.icon)}</span>` : ""}<span class="afe-mi-l">${E(x.label)}</span>${x.hint ? `<span class="afe-mi-h muted">${E(x.hint)}</span>` : ""}</button>`).join("") + (m.extra || "");
    const on = m.el.querySelector(".afe-mi.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function closeMenu(st) { if (st.menu) { st.menu.el.remove(); st.menu = null; } }
  /** Keyboard in an open menu: ↑ / ↓ move, Enter / Tab pick, Esc closes. @returns {boolean} whether the key was handled */
  function menuKey(st, e) {
    const m = st.menu;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!m.items.length) { closeMenu(st); return false; } e.preventDefault(); e.stopPropagation(); m.i = (m.i + (e.key === "ArrowDown" ? 1 : -1) + m.items.length) % m.items.length; renderMenu(st); return true; }
    if (e.key === "Enter" || (e.key === "Tab" && m.items.length)) { if (!m.items.length) { closeMenu(st); return false; } e.preventDefault(); e.stopPropagation(); pickMenu(st, m.i); return true; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(st); return true; }
    return false;
  }
  /** Delete the trigger text ("/que", ":smi", "@tom") typed since the menu opened. */
  function eatTrigger(st) {
    const m = st.menu; if (!m || !m.start) return; const r = selRange(st.ed); if (!r) return;
    try { const del = document.createRange(); del.setStart(m.start.node, m.start.off); del.setEnd(r.startContainer, r.startOffset); del.deleteContents(); const line = lineEl(st.ed, m.start.node); if (line && !line.textContent && !line.querySelector("br,img,.afe-atom,input")) { line.appendChild(document.createElement("br")); placeCaret(line); } } catch (e) {}
  }
  function pickMenu(st, k) { const m = st.menu; if (!m) return; const it = m.items[k]; if (!it) return; eatTrigger(st); closeMenu(st); m.onPick(it); }
  /** Open or update the menu a typed trigger asks for: / commands, @ mentions and dates, :emoji:, [[ links; closes it when the trigger is gone. */
  function triggerMenus(st, e) {
    const r = selRange(st.ed); if (!r || !r.collapsed) { closeMenu(st); return; }
    const node = r.startContainer; const line = lineEl(st.ed, node);
    if (st.menu && st.menu.start) { // update the query
      if (!st.menu.start.node.isConnected || !line || !line.contains(st.menu.start.node)) { closeMenu(st); return; }
      let q = ""; try { const x = document.createRange(); x.setStart(st.menu.start.node, st.menu.start.off); x.setEnd(r.startContainer, r.startOffset); q = x.toString().replace(/\u00a0/g, " "); } catch (er) { closeMenu(st); return; }
      if (!q || q.length > 40) { closeMenu(st); return; }
      q = q.slice(1); const m = st.menu;
      if (m.type === "slash") { if (/\s{2}|^\s/.test(q)) { closeMenu(st); return; } m.items = slashItems(q); m.i = 0; if (!m.items.length && q.length > 3 && /\s$/.test(q)) { closeMenu(st); return; } renderMenu(st); return; }
      if (m.type === "emoji") { if (/\s/.test(q)) { closeMenu(st); return; } m.items = emojiMatches(q).map(x => ({ icon: x.e, label: ":" + x.k.split(" ")[0] + ":", e: x.e })); m.i = 0; if (!m.items.length) { closeMenu(st); return; } renderMenu(st); return; }
      if (m.type === "date") {
        if (!q.trim()) { closeMenu(st); return; }
        if (/\s$/.test(q) && e.data === " ") { const w = parseWhen(q.trim()); if (w && !w.tm) { eatTrigger(st); closeMenu(st); insertDate(st, w.d, "", false); return; } }
        m.items = dateItems(q, st); m.i = 0; if (!m.items.length && (q.split(/\s+/).length > 3 || /\s$/.test(q) && q.trim().split(/\s+/).length > 1)) { closeMenu(st); return; } renderMenu(st); return;
      }
      return;
    }
    if (e.inputType !== "insertText" || !e.data || node.nodeType !== 3 || (line && line.closest("pre, code"))) return;
    const off = r.startOffset; const prevCh = node.nodeValue.slice(0, off - 1).slice(-1);
    const atStart = !prevCh || /[\s\u00a0(]/.test(prevCh);
    const start = { node, off: off - 1 };
    if (e.data === "/" && atStart) { openMenu(st, "slash", slashItems(""), { start, label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) }); return; }
    if (e.data === "@" && atStart) { StCur = st; openMenu(st, "date", dateItems("", st), { start, label: IT("dateMenu", "Insert a date or reminder"), onPick: it => it.run() }); return; }
    if (e.data === ":" && atStart) { openMenu(st, "emoji", [], { start, label: IT("slash.emoji", "Emoji"), onPick: it => insertText(st, it.e) }); st.menu.items = []; renderMenu(st); st.menu.el.innerHTML = ""; return; }
  }
  /** Insert plain text at the caret. */
  function insertText(st, s) { st.ed.focus(); const r = selRange(st.ed); if (!r) return; r.deleteContents(); const tn = document.createTextNode(s); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); }
  /** Insert an atom (non-editable inline element) at the caret, followed by a space. @returns {Element|null} */
  function insertAtomHTML(st, html) { st.ed.focus(); const r = selRange(st.ed); if (!r) return null; r.deleteContents(); const t = document.createElement("template"); t.innerHTML = html; const el = t.content.firstChild; r.insertNode(el); const sp = document.createTextNode("\u00a0"); el.after(sp); const nr = document.createRange(); nr.setStart(sp, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); return el; }
  /** The date menu's items for what was typed after @ (today, tomorrow, weekdays, a parsed date or time, reminders). */
  function dateItems(q, st) {
    const T = todayStr(); const items = []; const add = (d, tm, label, remind) => items.push({ icon: remind ? "⏰" : "📅", label, hint: dateLabel(d, tm), run: () => null, d, tm, remind });
    const w = parseWhen(q);
    if (w) { add(w.d, w.tm, w.tm ? IT("dateAt", "Date and time") : IT("date", "Date"), false); add(w.d, w.tm || "09:00", IT("remindMe", "Remind me"), true); }
    else if (!String(q || "").trim()) {
      add(T, "", IT("today", "Today"), false); add(addDays(T, 1), "", IT("tomorrow", "Tomorrow"), false);
      const wd = new Date(T + "T12:00:00").getDay(); add(addDays(T, ((8 - wd) % 7) || 7), "", IT("nextWeek", "Next week"), false);
      add(addDays(T, 1), "09:00", IT("remindTomorrow", "Remind me tomorrow"), true);
    } else { [["today", T], ["tomorrow", addDays(T, 1)]].forEach(([w2, d]) => { if (w2.startsWith(String(q).toLowerCase().trim())) { add(d, "", IT(w2, w2[0].toUpperCase() + w2.slice(1)), false); add(d, "09:00", IT("remindMe", "Remind me"), true); } }); }
    items.forEach(it => { it.run = () => insertDate(st || StCur, it.d, it.tm, it.remind); });
    return AT_HOOKS.reduce((l, fn) => fn(q).concat(l), items); // registerAt: people first
  }
  let StCur = null;
  const AT_HOOKS = [];
  /** Open the date / reminder menu with a date and time picker under the items. */
  function openDateMenu(st, q) {
    StCur = st; const m = openMenu(st, "date", dateItems(q, st), { label: IT("dateMenu", "Insert a date or reminder"), onPick: it => it.run(), extra: `<div class="afe-date-pick"><label class="afe-small">${E(IT("pickDate", "Pick a date"))} <input type="date" class="afe-date-in" value="${todayStr()}"></label> <input type="time" class="afe-time-in" aria-label="${E(IT("time", "Time"))}"> <label class="afe-small"><input type="checkbox" class="afe-date-rem"> ${E(IT("remind", "Reminder"))}</label> <button type="button" class="btn sm afe-date-ok">${E(IT("insert", "Insert"))}</button></div>` });
    st.savedRange = selRange(st.ed) && selRange(st.ed).cloneRange(); return m;
  }
  /** Insert a date or reminder chip (@date(…) / @remind(…)) at the caret. */
  function insertDate(st, d, tm, remind) {
    st = st || StCur; if (!st) return;
    const md = `@${remind ? "remind" : "date"}(${d}${tm ? " " + tm : ""})`;
    insertAtomHTML(st, atom(md, "afe-date" + (remind ? " afe-remind" : ""), (remind ? "⏰ " : "📅 ") + E(dateLabel(d, tm)), ` data-date="${d}"${tm ? ` data-time="${tm}"` : ""}`));
    if (remind) makeReminder(st, d, tm || "09:00");
  }
  /** "@remind" writes a real Trellis reminder: on the open task (task notes), else through opts.onReminder, else a new Inbox task. */
  function makeReminder(st, d, tm) {
    const at = d + "T" + tm; const line = (() => { const r = selRange(st.ed); const l = r && lineEl(st.ed, r.startContainer); return l ? l.textContent.replace(/[⏰📅]/gu, "").replace(/\s+/g, " ").trim() : ""; })();
    try {
      if (st.opts.onReminder) { st.opts.onReminder(at, line); return; }
      const t = st.opts.task ? S.tasks[st.opts.task] : null;
      if (t) {
        const rem = (t.reminders || []).slice(); if (!rem.some(x => x.type === "abs" && x.at === at)) rem.push({ id: typeof newId === "function" ? newId() : "r" + Date.now(), type: "abs", at });
        if (typeof updateTask === "function") updateTask(t.id, { reminders: rem }); else { t.reminders = rem; saveTask(t); }
        if (typeof remindersChanged === "function") remindersChanged(S.tasks[t.id]);
        if (typeof toast === "function") toast(IT("remSet", "Reminder set for {when}", { when: dateLabel(d, tm) }));
      } else if (typeof createTask === "function") {
        const nt = createTask({ title: line || IT("remind", "Reminder"), status: "inbox", reminders: [{ id: typeof newId === "function" ? newId() : "r" + Date.now(), type: "abs", at }] });
        if (typeof remindersChanged === "function") remindersChanged(nt);
        if (typeof toast === "function") toast(IT("remTask", "Reminder added to the Inbox for {when}", { when: dateLabel(d, tm) }));
      }
    } catch (e) { console.error(e); }
  }
  /** Open the emoji picker at the caret. */
  function openEmojiMenu(st) {
    const items = emojiMatches("").map(x => ({ icon: x.e, label: "", e: x.e }));
    const m = openMenu(st, "emoji", items, { label: IT("slash.emoji", "Emoji"), onPick: it => insertText(st, it.e) }); m.el.classList.add("afe-emoji-grid"); renderMenu(st);
  }

  /* ---------- paste ---------- */
  function sanitizeHTML(html) {
    const tpl = document.createElement("template"); tpl.innerHTML = String(html || "").replace(/<!--[\s\S]*?-->/g, "");
    const ALLOW = /^(P|BR|H[1-6]|STRONG|B|EM|I|U|S|DEL|STRIKE|CODE|PRE|A|UL|OL|LI|BLOCKQUOTE|HR|TABLE|THEAD|TBODY|TR|TH|TD|IMG|MARK|SUB|SUP|SPAN|DIV|INPUT|DETAILS|SUMMARY)$/;
    const walk = el => {
      [...el.childNodes].forEach(n => {
        if (n.nodeType === 8) { n.remove(); return; }
        if (n.nodeType !== 1) return;
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|META|LINK|TITLE|HEAD|NOSCRIPT|TEMPLATE|SVG|MATH|FORM|BUTTON|SELECT|TEXTAREA)$/.test(n.tagName)) { n.remove(); return; }
        walk(n);
        if (!ALLOW.test(n.tagName)) { n.replaceWith(...n.childNodes); return; }
        if (n.tagName === "INPUT" && n.type !== "checkbox") { n.remove(); return; }
        const style = n.getAttribute("style") || "";
        [...n.attributes].forEach(a => { const nm = a.name.toLowerCase(); const keep = (nm === "href" && n.tagName === "A") || (nm === "src" && n.tagName === "IMG") || (nm === "alt" && n.tagName === "IMG") || (nm === "type" && n.tagName === "INPUT") || nm === "checked" || (nm === "class" && /^(afe-c-|afe-bg-|ux-task)/.test(a.value)); if (!keep) n.removeAttribute(a.name); });
        if (n.tagName === "A" && !safeHref(n.getAttribute("href") || "")) n.removeAttribute("href");
        if (n.tagName === "IMG" && !safeImg(n.getAttribute("src") || "")) { n.remove(); return; }
        if (n.tagName === "SPAN") { // Google Docs / Word mark bold and italic with inline styles: keep the meaning, drop the style
          let out = n; if (/font-weight:\s*(bold|[6-9]00)/i.test(style)) { const b = document.createElement("strong"); b.append(...out.childNodes); out.replaceWith(b); out = b; }
          if (/font-style:\s*italic/i.test(style)) { const i = document.createElement("em"); out.replaceWith(i); i.append(...out.childNodes); out = i; }
          if (out === n && !n.attributes.length) n.replaceWith(...n.childNodes);
        }
      });
    };
    walk(tpl.content);
    return tpl.innerHTML;
  }
  const looksMd = t => /^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|\$\$|:::|<details)|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:|^\s*\|?[^\n]*\|[^\n]*\n\s*\|?\s*:?-{3,}/m.test(t);
  /** Paste: files and images become attachments, a bare link offers link / mention / card / embed, HTML and Markdown become blocks; plain text otherwise. */
  function onPaste(st, e) {
    if (st.opts.readOnly || !e.clipboardData) return;
    const files = [...(e.clipboardData.files || [])];
    if (files.length) { if (st.opts.attach || st.opts.task) { e.preventDefault(); e.stopPropagation(); files.forEach(f => attachAndInsert(st, f, /^image\//.test(f.type) ? "image" : /^video\//.test(f.type) ? "video" : /^audio\//.test(f.type) ? "audio" : f.type === "application/pdf" ? "pdf" : "file")); } return; }
    e.preventDefault(); e.stopPropagation();
    const html = e.clipboardData.getData("text/html"), text = e.clipboardData.getData("text/plain");
    const r = selRange(st.ed); const inPre = r && r.startContainer.parentElement && r.startContainer.parentElement.closest("pre");
    if (inPre) { document.execCommand("insertText", false, text); commit(st, true); return; }
    const url = text.trim();
    if (/^https?:\/\/\S+$/.test(url) && !/\s/.test(url)) {
      if (r && !r.collapsed) { const a = document.createElement("a"); a.href = url; a.appendChild(r.extractContents()); r.insertNode(a); commit(st, true); return; }
      const el = insertAtomless(st, `<a href="${E(url)}">${E(url)}</a>`);
      if (el) openPasteChoice(st, el, url);
      return;
    }
    if (html && /<[a-z]/i.test(html) && !(text && looksMd(text) && !/<(table|ul|ol|h\d|strong|b|em)\b/i.test(html))) {
      const clean = sanitizeHTML(html); const tmp = document.createElement("div"); tmp.innerHTML = clean;
      const md = htmlToMd(tmp); // round trip through Markdown so pasted content is exactly what the notes can store
      insertFragment(st, held(st, mdToHtml(md)), /\n/.test(md) || /^(#|>|-|\d+\.|```|\|)/.test(md));
    } else if (looksMd(text)) insertFragment(st, held(st, mdToHtml(text)), true);
    else { document.execCommand("insertText", false, text); }
    normalize(st); afterRender(st); commit(st, true);
  }
  /** Insert inline HTML at the caret followed by a space, leaving the caret after it. @returns {Element|null} */
  function insertAtomless(st, html) { const r = selRange(st.ed); if (!r) return null; r.deleteContents(); const t = document.createElement("template"); t.innerHTML = html; const el = t.content.firstChild; r.insertNode(el); const sp = document.createTextNode("\u00a0"); el.after(sp); const nr = document.createRange(); nr.setStart(sp, 1); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); commit(st, true); return el; }
  /** Insert pasted HTML: inline content into the line, block content as blocks after it. */
  function insertFragment(st, html, blocks) {
    const r = selRange(st.ed); if (!r) { st.ed.insertAdjacentHTML("beforeend", html); return; }
    const t = document.createElement("template"); t.innerHTML = html;
    const kids = [...t.content.childNodes];
    if (!blocks && kids.length === 1 && kids[0].tagName === "P") { const frag = document.createDocumentFragment(); [...kids[0].childNodes].forEach(n => frag.appendChild(n)); const last = frag.lastChild; r.deleteContents(); r.insertNode(frag); if (last) { const nr = document.createRange(); nr.setStartAfter(last); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); } return; }
    r.deleteContents();
    const blk = curBlock(st); const line = blk && lineEl(st.ed, r.startContainer);
    if (blk && blk.tagName === "P" && isEmptyLine(blk)) { blk.replaceWith(...kids); }
    else if (blk && line && blk.tagName === "P" && textAfter(blk, r).trim()) { // split the paragraph around the pasted blocks
      const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(blk, blk.childNodes.length); const rest = tail.extractContents(); const p2 = document.createElement("p"); p2.dir = "auto"; p2.appendChild(rest); blk.after(...kids, p2);
    } else if (blk) blk.after(...kids); else st.ed.append(...kids);
    const last = kids[kids.length - 1]; if (last) placeCaret(last.nodeType === 1 && /^(UL|OL)$/.test(last.tagName) ? last.lastElementChild : last, true);
  }
  /** After pasting a link, offer to keep it as a link or turn it into a mention, card or embed. */
  function openPasteChoice(st, a, url) {
    closeMenu(st); StCur = st;
    const items = [{ icon: "🔗", label: IT("link", "Link"), v: "link" }, { icon: "@", label: IT("pasteMention", "Mention"), v: "mention" }, { icon: "▭", label: IT("pasteCard", "Link preview card"), v: "card" }];
    const m = openMenu(st, "paste", items, { label: IT("pasteAs", "Paste as"), onPick: it => {
      if (!a.isConnected) return;
      if (it.v === "mention") { const t = document.createElement("template"); t.innerHTML = inl(`[${hostOf(url) || url}](${url} "mention")`, "edit"); a.replaceWith(t.content.firstChild); commit(st, true); }
      else if (it.v === "card") { const blk = blockOf(st.ed, a); a.remove(); if (blk && isEmptyLine(blk) && blk.tagName === "P") blk.remove(); const t = document.createElement("template"); t.innerHTML = embedHTML({ kind: "card", name: hostOf(url), src: url }, "edit"); const card = t.content.firstChild; if (blk && blk.isConnected) blk.after(card); else st.ed.appendChild(card); if (!card.nextElementSibling) card.after(Object.assign(document.createElement("p"), { dir: "auto", innerHTML: "<br>" })); placeCaret(card.nextElementSibling); commit(st, true); }
    } });
    m.el.classList.add("afe-paste-menu");
  }

  /* ---------- clicks inside the editor ---------- */
  function onClick(st, e) {
    const t = e.target;
    if (t.tagName === "INPUT" && t.type === "checkbox") { if (st.opts.readOnly) { e.preventDefault(); return; } st.ed.focus({ preventScroll: true }); setTimeout(() => { t.toggleAttribute("checked", t.checked); commit(st, true); }, 0); return; }
    const cmd = t.closest && t.closest("[data-afe-cmd]");
    if (cmd && st.ed.contains(cmd)) { e.preventDefault(); runCmd(st, cmd.dataset.afeCmd, cmd, e); return; }
    if (t.tagName === "SUMMARY" || (t.closest && t.closest("summary") && !st.opts.readOnly)) { if (!st.opts.readOnly) e.preventDefault(); return; }
    const fig = t.closest && t.closest(".afe-fig"); if (fig && !st.opts.readOnly) { openImageBar(st, fig); return; }
    const embed = t.closest && t.closest(".afe-embed a, .afe-mention"); if (embed && !st.opts.readOnly && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); }
    const dt = t.closest && t.closest(".afe-date"); if (dt && !st.opts.readOnly) { openDateEdit(st, dt); return; }
    const copy = t.closest && t.closest(".afe-code-copy"); if (copy && !st.opts.readOnly) { e.preventDefault(); const pre = copy.closest(".afe-code").querySelector("pre"); copyOut(textOf(pre).replace(/\n$/, "")); return; }
  }
  /** Copy text to the clipboard (core copyText where loaded) and toast. */
  function copyOut(text, msg) { const done = () => { if (typeof toast === "function") toast(msg || IT("copied", "Copied")); }; AFE.lastCopied = text; try { if (typeof copyText === "function") { copyText(text, msg || IT("copied", "Copied")); return; } navigator.clipboard.writeText(text).then(done, done); } catch (e) { done(); } }
  /** Run a block command from its button (toggle open, callout menu, math and date edits, media and code actions). */
  function runCmd(st, cmd, el) {
    if (st.opts.readOnly && cmd !== "tg-flip") return;
    if (cmd === "tg-flip") { const d = el.closest("details"); d.open = !d.open; commit(st, true); return; }
    if (cmd === "co-menu") { openCalloutMenu(st, el.closest(".afe-callout")); return; }
    if (cmd === "math-edit") { openMathEdit(st, el.closest(".afe-math")); return; }
    if (cmd === "gal-del") { const g = el.closest(".afe-gallery"); const b = parse(g.dataset.md)[0]; if (!b) return; b.imgs.splice(+el.dataset.v, 1); replaceAtom(st, g, b.imgs.length ? galleryHTML(b, "edit") : emptyP()); return; }
    if (cmd === "gal-add") { st.galTarget = el.closest(".afe-gallery"); openMedia(st, "gallery-add"); return; }
  }
  /** Replace an atom element with new HTML, re-render the extras and save. */
  function replaceAtom(st, el, html) { const t = document.createElement("template"); t.innerHTML = held(st, html); const n = t.content.firstChild; el.replaceWith(n); afterRender(st); commit(st, true); return n; }

  /* ---------- callout menu (emoji + colour) ---------- */
  function openCalloutMenu(st, co) {
    closeMenu(st); const emojis = ["💡", "🌱", "📌", "⚠️", "🛑", "ℹ️", "✅", "❗", "🔥", "📝", "🎯", "🚀", "❤️", "⭐", "🤔", "📣"];
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-co-pop";
    el.innerHTML = `<div class="afe-pop-h">${E(IT("calloutIcon", "Callout icon and colour"))}</div><div class="afe-emoji-row">${emojis.map(x => `<button type="button" class="afe-co-e" data-e="${x}">${x}</button>`).join("")}</div><div class="afe-co-kinds">${Object.keys(CALLOUTS).map(k => `<button type="button" class="afe-co-k afe-co-${k}${co.dataset.kind === k ? " on" : ""}" data-k="${k}">${E(IT("co." + k, k[0].toUpperCase() + k.slice(1)))}</button>`).join("")}</div>`;
    st.wrap.appendChild(el); posIn(st, el, co.getBoundingClientRect());
    st.menu = { type: "callout", el, items: [], i: 0, onPick: () => {} };
    el.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.e) { co.dataset.emoji = b.dataset.e; $1(".afe-co-ic", co).textContent = b.dataset.e; }
      if (b.dataset.k) { const old = CALLOUTS[co.dataset.kind]; co.dataset.kind = b.dataset.k; if (co.dataset.emoji === old) { co.dataset.emoji = CALLOUTS[b.dataset.k]; $1(".afe-co-ic", co).textContent = CALLOUTS[b.dataset.k]; } }
      closeMenu(st); commit(st, true);
    });
  }

  /* ---------- math editing ---------- */
  function openMathEdit(st, box) {
    if (!box) return; closePanel(st);
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-math-pop";
    el.innerHTML = `<label class="afe-small">${E(IT("mathLabel", "LaTeX formula"))}<textarea class="ctl afe-math-in" rows="3" spellcheck="false">${E(box.dataset.tex || "")}</textarea></label><div class="afe-math-prev"></div><div class="hstack"><button type="button" class="btn sm primary afe-math-ok">${E(IT("done", "Done"))}</button><button type="button" class="btn sm afe-math-del">${E(IT("delete", "Delete"))}</button></div>`;
    st.wrap.appendChild(el); posIn(st, el, box.getBoundingClientRect()); st.panel = { el, box };
    const ta = $1("textarea", el); const prev = $1(".afe-math-prev", el); const upd = () => { prev.innerHTML = mathHTML(ta.value, true); };
    upd(); ta.addEventListener("input", upd); setTimeout(() => ta.focus(), 0);
    const apply = () => { const tex = ta.value.trim(); closePanel(st); if (!box.isConnected) return; if (box.classList.contains("afe-math")) { if (!tex) { box.remove(); commit(st, true); return; } box.dataset.tex = tex; box.innerHTML = mathHTML(tex, true); } else { box.dataset.md = "$" + tex + "$"; box.innerHTML = mathHTML(tex, false); } st.ed.focus(); const n = box.nextElementSibling || box.nextSibling; if (n) placeCaret(n); commit(st, true); };
    $1(".afe-math-ok", el).addEventListener("click", apply);
    $1(".afe-math-del", el).addEventListener("click", () => { closePanel(st); box.remove(); commit(st, true); st.ed.focus(); });
    ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey || box.classList.contains("afe-imath"))) { ev.preventDefault(); apply(); } if (ev.key === "Escape") { ev.preventDefault(); closePanel(st); st.ed.focus(); } ev.stopPropagation(); });
  }
  /** Insert an inline formula and open its editor. */
  function openMathInline(st) { const el = insertAtomHTML(st, atom("$x$", "afe-imath", mathHTML("x", false))); if (el) { el.dataset.afeCmd = "math-edit"; openMathEdit(st, el); } }
  function closePanel(st) { if (st.panel) { st.panel.el.remove(); st.panel = null; } }

  /* ---------- media: image, gallery, file, video, audio, PDF, link card ---------- */
  function attachAndInsert(st, file, kind) {
    const put = a => { if (!a) return; insertMediaFrom(st, kind, a.src, a.name); };
    if (st.opts.attach) { Promise.resolve(st.opts.attach(file)).then(put, () => {}); return; }
    const t = st.opts.task && S.tasks[st.opts.task];
    if (t && typeof uploadFiles === "function") {
      const before = new Set((t.attachments || []).map(a => a.id)); const html0 = st.ed.innerHTML; const sn = selSnap(st.ed);
      Promise.resolve(uploadFiles(t, [file])).then(() => {
        const a = (S.tasks[t.id].attachments || []).find(x => !before.has(x.id)); if (!a) return;
        const cur = STATES.get($1("#ux-rich")) || st; if (cur !== st && cur.ed.innerHTML !== html0) { cur.ed.innerHTML = html0; } if (cur.ed !== document.activeElement) { cur.ed.focus(); selRestore(cur.ed, sn); }
        insertMediaFrom(cur, kind, "attachment:" + a.id, a.name);
      });
      return;
    }
    if (file.size > 2 * 1024 * 1024) { if (typeof toast === "function") toast(IT("tooBig", "Files over 2 MB can only be added to a task's attachments.")); return; }
    const fr = new FileReader(); fr.onload = () => put({ src: fr.result, name: file.name }); fr.readAsDataURL(file);
  }
  /** Insert an image, file, video or audio block from a source (or an image into the table cell being edited). */
  function insertMediaFrom(st, kind, src, name) {
    const cell = st.cellImg; st.cellImg = null;
    if (kind === "image" && cell && cell.isConnected) { // wave 12: an image inside a table cell (stored as ![name](src) in the cell)
      if (cell.innerHTML === "<br>") cell.innerHTML = ""; if (cell.lastChild && cell.lastChild.nodeName !== "BR" && cell.textContent.trim()) cell.appendChild(document.createElement("br"));
      cell.insertAdjacentHTML("beforeend", inl(`![${String(name || "").replace(/[\[\]\n]/g, "")}](${src})`, "edit")); commit(st, true); return;
    }
    if (kind === "image") { insertBlock(st, figHTML({ src, cap: "", w: "", align: "" }, "edit")); return; }
    if (kind === "gallery" || kind === "gallery-add") {
      const g = st.galTarget && st.galTarget.isConnected ? st.galTarget : null;
      if (g) { const b = parse(g.dataset.md)[0] || { imgs: [] }; b.imgs.push({ alt: name || "", src }); st.galTarget = replaceAtom(st, g, galleryHTML({ t: "gallery", imgs: b.imgs }, "edit")); return; }
      st.galTarget = insertBlock(st, galleryHTML({ t: "gallery", imgs: [{ alt: name || "", src }] }, "edit")); return;
    }
    insertBlock(st, embedHTML({ kind, name: name || hostOf(src) || src, src }, "edit"));
  }
  /** The media panel: upload from the device, a link, or recent attachments, for an image, file, video, audio or PDF block. */
  function openMedia(st, kind) {
    closePanel(st); closeMenu(st);
    const r = selRange(st.ed); st.savedRange = r ? r.cloneRange() : null;
    const t = st.opts.task && S.tasks[st.opts.task];
    const atts = t ? (t.attachments || []).filter(a => kind === "image" || /^gallery/.test(kind) ? /^image\//.test(a.type || "") : kind === "video" ? /^video\//.test(a.type || "") : kind === "audio" ? /^audio\//.test(a.type || "") : kind === "pdf" ? a.type === "application/pdf" : kind !== "card") : [];
    const title = { image: IT("slash.image", "Image"), gallery: IT("slash.gallery", "Photo gallery"), "gallery-add": IT("galAdd", "+ Add image"), file: IT("slash.file", "File"), video: IT("slash.video", "Video"), audio: IT("slash.audio", "Audio"), pdf: IT("slash.pdf", "PDF"), card: IT("slash.card", "Link preview") }[kind];
    const accept = { image: "image/*", gallery: "image/*", "gallery-add": "image/*", video: "video/*", audio: "audio/*", pdf: "application/pdf", file: "" }[kind];
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-media-pop"; el.dataset.kind = kind;
    el.innerHTML = `<div class="afe-pop-h">${E(title)}</div>
      <form class="afe-media-url hstack"><input class="ctl" name="url" type="url" placeholder="https://…" aria-label="${E(IT("mediaUrl", "Web address"))}"><button class="btn sm primary">${E(kind === "card" ? IT("insert", "Insert") : IT("embed", "Embed"))}</button></form>
      ${kind === "card" ? `<p class="muted afe-small">${E((window.W9P && W9P.cardNote && W9P.cardNote()) || IT("cardNote", "The card shows the page's address; previews are not fetched, so nothing leaves your device."))}</p>` : `<label class="btn sm afe-media-up">${E(IT("upload", "Upload from this device…"))}<input type="file" hidden ${accept ? `accept="${accept}"` : ""} class="afe-media-file"></label>
      ${atts.length ? `<div class="afe-small muted">${E(IT("fromAtt", "From this item's attachments"))}</div><div class="afe-media-atts">${atts.map(a => `<button type="button" class="afe-att" data-id="${E(a.id)}" title="${E(a.name)}">${/^image\//.test(a.type || "") ? `<img src="${E(attData(a.id) || (typeof attSrc === "function" ? attSrc(a) : ""))}" alt="">` : "📎"}<span>${E(a.name)}</span></button>`).join("")}</div>` : ""}`}`;
    st.wrap.appendChild(el); posIn(st, el, caretRect(st)); st.panel = { el, kind };
    const restore = () => { st.ed.focus(); if (st.savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.savedRange); } };
    $1("form", el).addEventListener("submit", ev => { ev.preventDefault(); let url = ev.target.url.value.trim(); if (!url) return; if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url; if (!/^https?:/i.test(url)) { if (typeof toast === "function") toast(IT("badUrl", "Use a web address that starts with http or https.")); return; } closePanel(st); restore(); insertMediaFrom(st, kind, url, kind === "card" ? hostOf(url) : decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || hostOf(url))); });
    const f = $1(".afe-media-file", el); if (f) f.addEventListener("change", () => { const file = f.files && f.files[0]; if (!file) return; closePanel(st); restore(); attachAndInsert(st, file, kind); });
    $all(".afe-att", el).forEach(b => b.addEventListener("click", () => { const a = atts.find(x => x.id === b.dataset.id); closePanel(st); restore(); if (a) insertMediaFrom(st, kind, "attachment:" + a.id, a.name); }));
    setTimeout(() => { const i = $1("input[name=url]", el); if (i) i.focus(); }, 0);
  }
  /* image toolbar: align, width, caption, replace, delete */
  function openImageBar(st, fig) {
    closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-ibar"; st.panel = { el, fig };
    const cur = { w: fig.dataset.w || "", align: fig.dataset.align || "" };
    el.innerHTML = `<div class="hstack afe-ibar-row" role="toolbar" aria-label="${E(IT("slash.image", "Image"))}">${["left", "center", "right"].map(a => `<button type="button" class="afe-ib${cur.align === a ? " on" : ""}" data-align="${a}" title="${E(IT("align." + a, { left: "Align left", center: "Centre", right: "Align right" }[a]))}" aria-label="${E(IT("align." + a, { left: "Align left", center: "Centre", right: "Align right" }[a]))}">${{ left: "⇤", center: "↔", right: "⇥" }[a]}</button>`).join("")}<span class="afe-sep"></span>${["25%", "50%", "75%", "100%"].map(w => `<button type="button" class="afe-ib${cur.w === w ? " on" : ""}" data-w="${w}">${w}</button>`).join("")}<span class="afe-sep"></span><button type="button" class="afe-ib" data-del="1" aria-label="${E(IT("delete", "Delete"))}" title="${E(IT("delete", "Delete"))}">🗑</button></div>
      <form class="hstack afe-cap-f"><input class="ctl" name="cap" value="${E(fig.dataset.cap || "")}" placeholder="${E(IT("caption", "Add a caption"))}" aria-label="${E(IT("caption", "Add a caption"))}"><button class="btn sm">${E(IT("save", "Save"))}</button></form>`;
    st.wrap.appendChild(el); posIn(st, el, fig.getBoundingClientRect(), false);
    const upd = patch => { const b = { src: fig.dataset.src, cap: fig.dataset.cap || "", w: fig.dataset.w || "", align: fig.dataset.align || "" }; Object.assign(b, patch); const n = replaceAtom(st, fig, figHTML(b, "edit")); closePanel(st); openImageBar(st, n); };
    el.addEventListener("click", ev => { const b = ev.target.closest("button"); if (!b) return; if (b.dataset.align) upd({ align: cur.align === b.dataset.align ? "" : b.dataset.align }); else if (b.dataset.w) upd({ w: cur.w === b.dataset.w ? "" : b.dataset.w }); else if (b.dataset.del) { closePanel(st); fig.remove(); normalize(st); commit(st, true); } });
    $1("form", el).addEventListener("submit", ev => { ev.preventDefault(); upd({ cap: ev.target.cap.value.trim() }); closePanel(st); st.ed.focus(); });
  }
  /** Edit a date or reminder chip: date, time, reminder offset; Save or Remove. */
  function openDateEdit(st, chip) {
    closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-date-pop"; st.panel = { el };
    const remind = chip.classList.contains("afe-remind");
    el.innerHTML = `<div class="hstack"><input type="date" class="ctl afe-de-d" value="${E(chip.dataset.date || todayStr())}" aria-label="${E(IT("date", "Date"))}"><input type="time" class="ctl afe-de-t" value="${E(chip.dataset.time || "")}" aria-label="${E(IT("time", "Time"))}"></div><label class="afe-small"><input type="checkbox" class="afe-de-r" ${remind ? "checked" : ""}> ${E(IT("remind", "Reminder"))}</label><div class="hstack"><button type="button" class="btn sm primary afe-de-ok">${E(IT("save", "Save"))}</button><button type="button" class="btn sm afe-de-x">${E(IT("delete", "Delete"))}</button><button type="button" class="btn sm afe-de-open">${E(LX("om.openDate", "Open this date"))}</button></div>`; // the date's own page (js/objects/objects.js route date-<day>)
    st.wrap.appendChild(el); posIn(st, el, chip.getBoundingClientRect());
    $1(".afe-de-ok", el).addEventListener("click", () => { const d = $1(".afe-de-d", el).value, tm = $1(".afe-de-t", el).value, rem = $1(".afe-de-r", el).checked; closePanel(st); if (!d) return; const md = `@${rem ? "remind" : "date"}(${d}${tm || rem ? " " + (tm || "09:00") : ""})`; const n = replaceAtom(st, chip, atom(md, "afe-date" + (rem ? " afe-remind" : ""), (rem ? "⏰ " : "📅 ") + E(dateLabel(d, tm || (rem ? "09:00" : ""))), ` data-date="${d}"${tm || rem ? ` data-time="${tm || "09:00"}"` : ""}`)); if (rem && (!remind || chip.dataset.date !== d || (chip.dataset.time || "") !== (tm || "09:00"))) { st.ed.focus(); placeCaret(n.nextSibling || n.parentNode); makeReminder(st, d, tm || "09:00"); } });
    $1(".afe-de-x", el).addEventListener("click", () => { closePanel(st); chip.remove(); commit(st, true); });
    $1(".afe-de-open", el).addEventListener("click", () => { const d = chip.dataset.date; closePanel(st); if (/^\d{4}-\d{2}-\d{2}$/.test(d || "")) go("date-" + d); });
  }

  /* ---------- colours ---------- */
  function applyColor(st, kind, color) {
    const r = selRange(st.ed); if (!r || r.collapsed) return;
    const frag = r.extractContents();
    frag.querySelectorAll(kind === "text" ? "span[class*='afe-c-']" : "mark").forEach(x => x.replaceWith(...x.childNodes));
    if (!color) { r.insertNode(frag); commit(st, true); return; }
    const el = document.createElement(kind === "text" ? "span" : "mark"); if (kind === "text" || color !== "yellow") el.className = (kind === "text" ? "afe-c-" : "afe-bg-") + color;
    if (kind === "bg" && color === "yellow") el.removeAttribute("class");
    el.appendChild(frag); r.insertNode(el);
    const s = getSelection(); const nr = document.createRange(); nr.selectNodeContents(el); s.removeAllRanges(); s.addRange(nr);
    commit(st, true);
  }
  /** The text and background colour swatches of the colour panel. */
  function colorPanelHTML() {
    const sw = (k, c) => `<button type="button" class="afe-sw afe-sw-${k} ${c ? (k === "text" ? "afe-c-" : "afe-bg-") + c : ""}" data-ck="${k}" data-c="${c}" title="${E(c ? IT("color." + c, c === "gray" ? "Grey" : c[0].toUpperCase() + c.slice(1)) : IT("color.default", "Default"))}" aria-label="${E((k === "text" ? IT("textColor", "Text colour") : IT("bgColor", "Background colour")) + ": " + (c ? IT("color." + c, c === "gray" ? "Grey" : c[0].toUpperCase() + c.slice(1)) : IT("color.default", "Default")))}">A</button>`;
    return `<div class="afe-pop-h">${E(IT("textColor", "Text colour"))}</div><div class="afe-sws">${[""].concat(COLORS).map(c => sw("text", c)).join("")}</div><div class="afe-pop-h">${E(IT("bgColor", "Background colour"))}</div><div class="afe-sws">${[""].concat(COLORS).map(c => sw("bg", c)).join("")}</div>`;
  }

  /* ---------- floating selection toolbar ---------- */
  const alSvg = d => `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="${d}"/></svg>`;
  const ALIGN_SVG = { left: alSvg("M2 3h12M2 6.5h8M2 10h12M2 13.5h8"), center: alSvg("M2 3h12M4 6.5h8M2 10h12M4 13.5h8"), right: alSvg("M2 3h12M6 6.5h8M2 10h12M6 13.5h8") };
  function floatSoon(st) { clearTimeout(st.floatT); st.floatT = setTimeout(() => showFloat(st), 60); }
  /** Show the floating format bar over a text selection (bold, italic, code, link, colour, comment, turn into). */
  function showFloat(st) {
    if (st.opts.readOnly) return;
    const r = selRange(st.ed); if (!r || r.collapsed || !r.toString().trim() || (r.startContainer.parentElement && r.startContainer.parentElement.closest("pre"))) { if (st.float && !st.float.contains(document.activeElement)) { st.float.remove(); st.float = null; } return; }
    if (!st.float) {
      const el = document.createElement("div"); el.className = "afe-float afe-ui"; el.setAttribute("role", "toolbar"); el.setAttribute("aria-label", IT("floatBar", "Format selection"));
      const b = (v, l, n) => `<button type="button" class="afe-fb" data-fv="${v}" title="${E(n)}" aria-label="${E(n)}">${l}</button>`;
      el.innerHTML = `<select class="afe-turn" aria-label="${E(IT("turnInto", "Turn into"))}"><option value="">${E(IT("turnInto", "Turn into"))}</option>${TURN.map(([k]) => `<option value="${k}">${E(turnLabel(k))}</option>`).join("")}</select>${b("bold", "<b>B</b>", IT("bold", "Bold") + " (Ctrl+B)")}${b("italic", "<i>I</i>", IT("italic", "Italic") + " (Ctrl+I)")}${b("underline", "<u>U</u>", IT("underline", "Underline") + " (Ctrl+U)")}${b("strike", "<s>S</s>", IT("strike", "Strikethrough") + " (Ctrl+Shift+S)")}${b("code", "&lt;/&gt;", IT("code", "Inline code") + " (Ctrl+E)")}${b("link", "🔗", IT("link", "Link") + " (Ctrl+K)")}${b("imath", "∑", IT("slash.imath", "Inline formula"))}${b("hl", "<mark>H</mark>", IT("highlight", "Highlight") + " (Ctrl+Shift+H)")}${b("color", '<span class="afe-c-red">A</span>', IT("colors", "Colours"))}${b("al-left", ALIGN_SVG.left, IT("balign.left", "Align left"))}${b("al-center", ALIGN_SVG.center, IT("balign.center", "Align centre"))}${b("al-right", ALIGN_SVG.right, IT("balign.right", "Align right"))}`;
      st.wrap.appendChild(el); st.float = el;
    }
    const rect = r.getBoundingClientRect(); posIn(st, st.float, rect, true);
    if (parseFloat(st.float.style.top) < -8) posIn(st, st.float, rect, false);
  }
  /** Hide the floating bar, menu and panel. @returns {boolean} whether anything was open */
  function hideFloat(st) { let any = false; if (st.float) { st.float.remove(); st.float = null; any = true; } if (st.menu) { closeMenu(st); any = true; } if (st.panel) { closePanel(st); any = true; } return any; }
  /** Run a floating bar command on the selection. */
  function floatCmd(st, v, btn) {
    if (v === "bold" || v === "italic" || v === "underline") exec(st, v);
    else if (v === "strike") exec(st, "strikeThrough");
    else if (v === "code") toggleCode(st);
    else if (v === "link") openLink(st);
    else if (v === "hl") applyColor(st, "bg", "yellow");
    else if (v === "imath") { const r = selRange(st.ed); const tex = r ? r.toString() : ""; if (r) { r.deleteContents(); } const el = insertAtomHTML(st, atom("$" + tex + "$", "afe-imath", mathHTML(tex, false))); if (el) el.dataset.afeCmd = "math-edit"; }
    else if (v.startsWith("al-")) { const bs = selBlocks(st); bs.forEach(el => setAlign(el, v.slice(3))); if (bs.length) commit(st, true); }
    else if (v === "color") { closePanel(st); const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-color-pop"; el.innerHTML = colorPanelHTML(); st.wrap.appendChild(el); posIn(st, el, btn.getBoundingClientRect()); st.panel = { el }; }
    showFloat(st);
  }
  /** The link panel: edit or remove the link on the selection (address checked by safeHref). */
  function openLink(st) {
    const r = selRange(st.ed); st.savedRange = r ? r.cloneRange() : null; closePanel(st);
    const cur = r && (r.startContainer.parentElement || {}).closest ? r.startContainer.parentElement.closest("a") : null;
    const el = document.createElement("div"); el.className = "afe-pop afe-ui afe-panel afe-link-pop";
    el.innerHTML = `<form class="hstack"><input class="ctl" name="url" placeholder="https://…" value="${E(cur ? cur.getAttribute("href") : "")}" aria-label="${E(IT("linkUrl", "Link address"))}"><button class="btn sm primary">${E(IT("save", "Save"))}</button>${cur ? `<button type="button" class="btn sm afe-unlink">${E(IT("unlink", "Remove link"))}</button>` : ""}</form>`;
    st.wrap.appendChild(el); posIn(st, el, caretRect(st)); st.panel = { el };
    const restore = () => { st.ed.focus(); if (st.savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.savedRange); } };
    $1("form", el).addEventListener("submit", ev => {
      ev.preventDefault(); let url = ev.target.url.value.trim(); closePanel(st); restore(); if (!url) return;
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url; if (!/^(https?:|mailto:)/i.test(url)) { if (typeof toast === "function") toast(IT("badUrl", "Use a web address that starts with http or https.")); return; }
      if (cur) cur.setAttribute("href", url);
      else { const rr = selRange(st.ed); if (rr && !rr.collapsed) { const a = document.createElement("a"); a.href = url; a.appendChild(rr.extractContents()); rr.insertNode(a); } else insertAtomless(st, `<a href="${E(url)}">${E(url)}</a>`); }
      commit(st, true);
    });
    const un = $1(".afe-unlink", el); if (un) un.addEventListener("click", () => { closePanel(st); restore(); cur.replaceWith(...cur.childNodes); commit(st, true); });
    setTimeout(() => $1("input", el).focus(), 0);
  }

  /* ---------- block handles: + and drag, block menu ---------- */
  function topBlockAt(st, y) {
    const kids = [...st.ed.children].filter(c => !c.classList.contains("afe-ui"));
    for (const c of kids) { const r = c.getBoundingClientRect(); if (y >= r.top - 2 && y <= r.bottom + 2) return c; }
    return null;
  }
  /** Show the block handle (drag, + and menu) next to the block under the pointer. */
  function onHover(st, e) {
    if (st.opts.readOnly || st.dragging) return;
    if (e.target.closest && e.target.closest(".afe-hb, .afe-pop, .afe-float")) return;
    const er = st.ed.getBoundingClientRect();
    if (e.clientY < er.top || e.clientY > er.bottom || e.clientX < er.left || e.clientX > er.right) { if (st.hb) st.hb.hidden = true; return; }
    const blk = topBlockAt(st, e.clientY); if (!blk) { if (st.hb) st.hb.hidden = true; return; }
    showHandle(st, blk);
  }
  /** Place (creating once) the block handle beside a block. */
  function showHandle(st, blk) {
    let hb = st.hb;
    if (!hb) {
      hb = document.createElement("div"); hb.className = "afe-hb afe-ui";
      hb.innerHTML = `<button type="button" class="afe-plus" title="${E(IT("addBelow", "Click to add a block below"))}" aria-label="${E(IT("addBelow", "Click to add a block below"))}">+</button><button type="button" class="afe-grip afe-handle block-handle" title="${E(IT("dragHint", "Drag to move · click for the block menu"))}" aria-label="${E(IT("blockMenu", "Block menu"))}">⋮⋮</button>`;
      st.wrap.appendChild(hb); st.hb = hb;
    }
    st.hbBlock = blk; const w = st.wrap.getBoundingClientRect(), r = blk.getBoundingClientRect(), er = st.ed.getBoundingClientRect();
    hb.style.top = (r.top - w.top + Math.min(4, r.height / 2 - 10)) + "px"; hb.style.left = Math.max(0, er.left - w.left + 3) + "px"; hb.hidden = false;
  }
  /** Drag a block by its handle to a new place (a drop line shows where), then save. */
  function startDrag(st, e) {
    const blk = st.hbBlock; if (!blk || e.button !== 0) return;
    const y0 = e.clientY; let moved = false, target = null, after = false;
    const line = document.createElement("div"); line.className = "afe-drop afe-ui";
    const mm = ev => {
      if (!moved && Math.abs(ev.clientY - y0) < 5) return;
      if (!moved) { moved = true; st.dragging = true; blk.classList.add("afe-dragging"); st.wrap.appendChild(line); }
      const t = topBlockAt(st, ev.clientY) || (ev.clientY < st.ed.getBoundingClientRect().top ? st.ed.firstElementChild : st.ed.lastElementChild); if (!t) return;
      const r = t.getBoundingClientRect(); target = t; after = ev.clientY > r.top + r.height / 2;
      const w = st.wrap.getBoundingClientRect(); line.style.top = ((after ? r.bottom : r.top) - w.top - 1) + "px"; line.style.left = (r.left - w.left) + "px"; line.style.width = r.width + "px";
    };
    const up = () => {
      document.removeEventListener("mousemove", mm, true); document.removeEventListener("mouseup", up, true);
      line.remove(); blk.classList.remove("afe-dragging"); st.dragging = false;
      if (!moved) { openBlockMenu(st, blk); return; }
      if (target && target !== blk) { if (after) target.after(blk); else target.before(blk); normalize(st); commit(st, true); showHandle(st, blk); }
    };
    document.addEventListener("mousemove", mm, true); document.addEventListener("mouseup", up, true);
    e.preventDefault();
  }
  /** Move a top-level block up or down by one. */
  function moveBlock(st, blk, d) {
    if (!blk) return; while (blk.parentNode !== st.ed && blk.parentNode) blk = blk.parentNode;
    const sib = d < 0 ? blk.previousElementSibling : blk.nextElementSibling; if (!sib) return;
    const sn = selSnapRel(blk); if (d < 0) sib.before(blk); else sib.after(blk); restoreRel(blk, sn); commit(st, true);
  }
  function newBid() { return Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, "x").padEnd(6, "0"); }
  /** The block menu of a block: turn into, colour, duplicate, copy link, move, delete, plus registered items (AFE.registerBlockMenu). */
  function openBlockMenu(st, blk) {
    closeMenu(st); closePanel(st);
    const textual = /^(P|H[1-6]|BLOCKQUOTE|UL|OL)$/.test(blk.tagName) || blk.classList.contains("afe-callout") || blk.tagName === "DETAILS";
    const items = [];
    if (textual) TURN.forEach(([k]) => items.push({ icon: "↻", label: IT("turnIntoX", "Turn into: {name}", { name: turnLabel(k) }), v: "turn:" + k }));
    items.push({ icon: "⧉", label: IT("duplicate", "Duplicate"), v: "dup" }, { icon: "🗑", label: IT("delete", "Delete"), v: "del" }, { icon: "🔗", label: IT("copyLink", "Copy link to block"), v: "link" }, { icon: "↑", label: IT("moveUp", "Move up"), v: "up" }, { icon: "↓", label: IT("moveDown", "Move down"), v: "down" });
    if (textual) { items.push({ icon: "A", label: IT("colors", "Colours") + "…", v: "color" }); [["auto", "Text direction: automatic"], ["ltr", "Text direction: left to right"], ["rtl", "Text direction: right to left"]].forEach(([d, l]) => items.push({ icon: d === "rtl" ? "⇠" : d === "ltr" ? "⇢" : "⇄", label: IT("dir." + d, l), v: "dir:" + d })); }
    if (/^(P|H[1-6])$/.test(blk.tagName)) [["left", "Align left", "⇤"], ["center", "Align centre", "↔"], ["right", "Align right", "⇥"]].forEach(([a, l, icon]) => items.push({ icon, label: IT("balign." + a, l), v: "align:" + a }));
    const extra = []; MENU_HOOKS.forEach(f => { try { (f(st, blk) || []).forEach(x => { if (x && x.label && x.run instanceof Function) extra.push(x); }); } catch (e) { console.error(e); } });
    extra.forEach((x, k) => items.push({ icon: x.icon || "•", label: x.label, v: "ext:" + k }));
    st.menuExtra = extra;
    const m = openMenu(st, "block", items, { label: IT("blockMenu", "Block menu"), onPick: it => blockAction(st, blk, it.v) });
    posIn(st, m.el, (st.hb || blk).getBoundingClientRect()); m.el.classList.add("afe-block-menu");
  }
  /** Run a block menu action on a block. */
  function blockAction(st, blk, v) {
    if (!blk.isConnected) return;
    if (v.startsWith("ext:")) { const x = (st.menuExtra || [])[+v.slice(4)]; if (x) x.run(st, blk); return; }
    if (v.startsWith("turn:")) { const k = v.slice(5); const line = /^(UL|OL)$/.test(blk.tagName) ? blk.querySelector("li") : blk.tagName === "DETAILS" ? $1("summary", blk) : blk.classList.contains("afe-callout") ? $1(".afe-co-body > p", blk) || blk : blk.tagName === "BLOCKQUOTE" ? blk : blk; if (blk.classList.contains("afe-callout") && line !== blk) { const p = line; blk.replaceWith(p); turnEl(st, p, k); return; } turnEl(st, line, k); return; }
    if (v === "dup") { const c = blk.cloneNode(true); c.querySelectorAll("[data-bid]").forEach(x => x.removeAttribute("data-bid")); c.removeAttribute("data-bid"); blk.after(c); afterRender(st); commit(st, true); return; }
    if (v === "del") { const n = blk.nextElementSibling || blk.previousElementSibling; blk.remove(); normalize(st); if (n && n.isConnected) placeCaret(n, true); commit(st, true); if (st.hb) st.hb.hidden = true; return; }
    if (v === "up" || v === "down") { moveBlock(st, blk, v === "up" ? -1 : 1); return; }
    if (v === "link") {
      const target = /^(UL|OL)$/.test(blk.tagName) ? blk.querySelector("li") : blk;
      if (!target.dataset.bid) { target.dataset.bid = newBid(); commit(st, true); }
      const hooked = LINK_HOOKS.map(f => { try { return f(st, target.dataset.bid); } catch (e) { return ""; } }).find(Boolean);
      const link = st.opts.blockLink ? st.opts.blockLink(target.dataset.bid) : st.opts.task ? blockLink(st.opts.task, target.dataset.bid) : hooked || "#^" + target.dataset.bid;
      copyOut(link, IT("linkCopied", "Link to block copied")); return;
    }
    if (v === "color") { const r = document.createRange(); r.selectNodeContents(blk.tagName === "DETAILS" ? $1(".afe-sum", blk) : blk); const s = getSelection(); s.removeAllRanges(); s.addRange(r); floatCmd(st, "color", st.hb || blk); return; }
    if (v.startsWith("align:")) { setAlign(blk, v.slice(6)); commit(st, true); return; }
    if (v.startsWith("dir:")) { const d = v.slice(4); const els = /^(UL|OL)$/.test(blk.tagName) ? $all("li", blk) : [blk]; els.forEach(x => { if (d === "auto") { if (x.tagName === "P") x.dir = "auto"; else x.removeAttribute("dir"); } else x.dir = d; }); commit(st, true); }
  }

  /** Paragraph / heading alignment (FULL-APPFLOWY 170): data-align, saved as a trailing <!-- align:x --> comment. Left is the
   * default for left-to-right text, so it is only written for right-to-left paragraphs. */
  function setAlign(el, a) {
    if (!el || !/^(P|H[1-6])$/.test(el.tagName)) return;
    if (a === "left" && el.getAttribute("dir") !== "rtl") delete el.dataset.align; else if (/^(left|center|right)$/.test(a)) el.dataset.align = a; else delete el.dataset.align;
  }
  /** Top-level paragraphs / headings the selection touches (for the floating toolbar's align buttons). */
  function selBlocks(st) {
    const r = selRange(st.ed); if (!r) return []; const out = [];
    const edge = (el, atEnd) => { const x = document.createRange(); x.selectNodeContents(el); if (atEnd) x.setEnd(r.endContainer, r.endOffset); else x.setStart(r.startContainer, r.startOffset); return !x.toString(); };
    $all("p, h1, h2, h3, h4, h5, h6", st.ed).forEach(el => {
      if (el.closest(".afe-ui") || !r.intersectsNode(el)) return;
      if (!r.collapsed && el.contains(r.endContainer) && !el.contains(r.startContainer) && edge(el, true)) return; // a triple-click selection ends at the start of the next block
      if (!r.collapsed && el.contains(r.startContainer) && !el.contains(r.endContainer) && edge(el, false)) return;
      out.push(el);
    });
    return out;
  }

  /* ---------- table tools ---------- */
  function tableBar(st) {
    const r = selRange(st.ed); const cell = r && r.startContainer && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest("td, th");
    if (!cell || !st.ed.contains(cell) || st.opts.readOnly) { if (st.tbar) { st.tbar.remove(); st.tbar = null; } return; }
    const table = cell.closest("table"); st.tcell = cell;
    if (!st.tbar) {
      const el = document.createElement("div"); el.className = "afe-tbar afe-ui"; el.setAttribute("role", "toolbar"); el.setAttribute("aria-label", IT("slash.table", "Table"));
      const b = (v, l, n) => `<button type="button" class="afe-tb" data-tv="${v}" title="${E(n)}" aria-label="${E(n)}">${l}</button>`;
      el.innerHTML = b("rowAbove", "↑+", IT("t.rowAbove", "Add row above")) + b("rowBelow", "↓+", IT("t.rowBelow", "Add row below")) + b("colLeft", "←+", IT("t.colLeft", "Add column left")) + b("colRight", "→+", IT("t.colRight", "Add column right")) + b("delRow", "−row", IT("t.delRow", "Delete row")) + b("delCol", "−col", IT("t.delCol", "Delete column")) + b("head", "H", IT("t.head", "Header row on/off")) + b("cellCode", "{ }", LX("w12u.cellCode", "Code block in this cell")) + b("cellImg", "🖼", LX("w12u.cellImg", "Image in this cell")) + b("alignL", "⇤", IT("t.alignL", "Align column left")) + b("alignC", "↔", IT("t.alignC", "Centre column")) + b("alignR", "⇥", IT("t.alignR", "Align column right")) + b("delTable", "🗑", IT("t.delTable", "Delete table"));
      st.wrap.appendChild(el); st.tbar = el;
    }
    placeTableBar(st, table);
  }
  /** Put the table toolbar under the table, inside the editor and the visible window (the narrow task drawer included), and
   *  follow the table when it changes size (a column resize, a cell that wraps) — w10u, AppFlowy bug 3. */
  function placeTableBar(st, table) {
    const bar = st.tbar; if (!bar || !table || !table.isConnected) return;
    const w = st.wrap.getBoundingClientRect(), tr = table.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const room = Math.max(0, Math.min(w.right, vw - 4) - w.left); bar.style.maxWidth = room + "px";
    bar.style.top = (tr.bottom - w.top + 2) + "px";
    bar.style.left = Math.max(0, Math.min(tr.left - w.left, room - bar.offsetWidth)) + "px";
    if (typeof ResizeObserver === "undefined") return;
    if (!st.tbarRO) st.tbarRO = new ResizeObserver(() => { if (st.tbar && st.tbarT && st.tbarT.isConnected) placeTableBar(st, st.tbarT); });
    if (st.tbarT !== table) { st.tbarRO.disconnect(); st.tbarRO.observe(table); st.tbarRO.observe(st.wrap); st.tbarT = table; }
  }
  /** Table commands on the current cell: add / delete rows and columns, header row, alignment, sort, cell colour. */
  function tableCmd(st, v) {
    const cell = st.tcell; if (!cell || !cell.isConnected) return; const table = cell.closest("table"); const row = cell.parentElement; const ci = [...row.children].indexOf(cell);
    const rows = $all("tr", table); const mkCell = tag => { const c = document.createElement(tag); c.innerHTML = "<br>"; return c; };
    const al = (table.dataset.align || "").split(","); const setAl = (k, a) => { while (al.length <= k) al.push(""); al[k] = a; table.dataset.align = al.join(","); rows.forEach(r => { const c = r.children[k]; if (c) c.style.textAlign = a; }); };
    if (v === "rowAbove" || v === "rowBelow") { const nr = document.createElement("tr"); [...row.children].forEach(() => nr.appendChild(mkCell("td"))); if (row.parentElement.tagName === "THEAD") { const tb = table.tBodies[0] || table.appendChild(document.createElement("tbody")); tb.insertBefore(nr, tb.firstChild); } else if (v === "rowAbove") row.before(nr); else row.after(nr); placeCaret(nr.children[Math.min(ci, nr.children.length - 1)]); }
    else if (v === "colLeft" || v === "colRight") { rows.forEach(r => { const ref = r.children[ci]; const c = mkCell(ref ? ref.tagName.toLowerCase() : "td"); if (r.parentElement.tagName === "THEAD") c.textContent = IT("col", "Column {n}", { n: r.children.length + 1 }); if (!ref) r.appendChild(c); else if (v === "colLeft") ref.before(c); else ref.after(c); }); al.splice(v === "colLeft" ? ci : ci + 1, 0, ""); table.dataset.align = al.join(","); }
    else if (v === "delRow") { if (row.parentElement.tagName === "THEAD" || rows.length <= 1) return; const n = row.nextElementSibling || row.previousElementSibling; row.remove(); if (n) placeCaret(n.children[Math.min(ci, n.children.length - 1)]); }
    else if (v === "delCol") { if (row.children.length <= 1) return; rows.forEach(r => { if (r.children[ci]) r.children[ci].remove(); }); al.splice(ci, 1); table.dataset.align = al.join(","); placeCaret(row.children[Math.max(0, ci - 1)]); }
    else if (v === "head") {
      const thead = table.tHead;
      if (thead && !table.classList.contains("afe-nohead")) { const hr = thead.rows[0]; const nr = document.createElement("tr"); [...hr.children].forEach(c => { const d = document.createElement("td"); d.innerHTML = c.innerHTML; d.style.textAlign = c.style.textAlign; d.style.width = c.style.width; d.style.minWidth = c.style.minWidth; nr.appendChild(d); }); const tb = table.tBodies[0] || table.appendChild(document.createElement("tbody")); tb.insertBefore(nr, tb.firstChild); thead.remove(); table.classList.add("afe-nohead"); }
      else { const tb = table.tBodies[0]; const fr = tb && tb.rows[0]; if (!fr) return; const th = document.createElement("thead"); const nr = document.createElement("tr"); [...fr.children].forEach(c => { const h = document.createElement("th"); h.innerHTML = c.innerHTML; h.style.textAlign = c.style.textAlign; h.style.width = c.style.width; h.style.minWidth = c.style.minWidth; nr.appendChild(h); }); th.appendChild(nr); table.insertBefore(th, tb); fr.remove(); table.classList.remove("afe-nohead"); }
    }
    else if (v === "alignL" || v === "alignC" || v === "alignR") setAl(ci, { alignL: "left", alignC: "center", alignR: "right" }[v]);
    else if (v === "cellCode") { // wave 12 (AppFlowy row 16): a code block inside the cell
      if (cell.innerHTML === "<br>") cell.innerHTML = "";
      const pre = document.createElement("pre"); pre.className = "afe-cl-code"; pre.dataset.k = "code"; pre.spellcheck = false; pre.innerHTML = "<code><br></code>"; cell.appendChild(pre); placeCaret(pre.firstChild);
    }
    else if (v === "cellImg") { st.cellImg = cell; openMedia(st, "image"); return; } // an image inside the cell (insertMediaFrom)
    else if (v === "delTable") { const n = table.nextElementSibling; table.remove(); if (st.tbar) { st.tbar.remove(); st.tbar = null; } normalize(st); if (n) placeCaret(n); }
    commit(st, true); tableBar(st);
  }
  document.addEventListener("selectionchange", () => { const a = document.activeElement; const st = a && STATES.get(a); if (st) tableBar(st); });

  /* ---------- find and replace ---------- */
  function openFind(st, replace) {
    if (!st.find) {
      const el = document.createElement("div"); el.className = "afe-find afe-ui"; el.setAttribute("role", "search");
      el.innerHTML = `<input class="ctl afe-find-q" placeholder="${E(IT("find", "Find in note"))}" aria-label="${E(IT("find", "Find in note"))}"><span class="afe-find-n muted" aria-live="polite"></span><button type="button" class="afe-fbtn" data-fd="prev" aria-label="${E(IT("findPrev", "Previous match"))}" title="${E(IT("findPrev", "Previous match"))}">↑</button><button type="button" class="afe-fbtn" data-fd="next" aria-label="${E(IT("findNext", "Next match"))}" title="${E(IT("findNext", "Next match"))}">↓</button><input class="ctl afe-find-r" placeholder="${E(IT("replaceWith", "Replace with"))}" aria-label="${E(IT("replaceWith", "Replace with"))}"><button type="button" class="btn sm" data-fd="rep">${E(IT("replace", "Replace"))}</button><button type="button" class="btn sm" data-fd="all">${E(IT("replaceAll", "Replace all"))}</button><button type="button" class="afe-fbtn" data-fd="close" aria-label="${E(IT("close", "Close"))}" title="${E(IT("close", "Close"))}">×</button>`;
      st.wrap.insertBefore(el, st.wrap.firstChild); st.find = { el, i: 0, hits: [] };
    }
    const r = selRange(st.ed); const sel = r && !r.collapsed ? r.toString() : ""; const q = $1(".afe-find-q", st.find.el); if (sel && sel.length < 80) q.value = sel;
    setTimeout(() => { (replace ? $1(".afe-find-r", st.find.el) : q).focus(); q.select(); }, 0); findRun(st);
  }
  /** Text ranges matching the find query in the editor (case-insensitive, UI parts skipped). */
  function findHits(st, q) {
    const hits = []; if (!q) return hits; const ql = q.toLowerCase();
    const w = document.createTreeWalker(st.ed, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && n.parentElement.closest("[contenteditable=false]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) }); let n;
    while ((n = w.nextNode())) { const v = n.nodeValue.toLowerCase(); let i = v.indexOf(ql); while (i >= 0) { hits.push({ n, i, len: q.length }); i = v.indexOf(ql, i + ql.length); } }
    return hits;
  }
  /** Run the find bar: highlight every hit (CSS highlights), mark the current one and update the count. */
  function findRun(st, keep) {
    const f = st.find; if (!f) return; const q = $1(".afe-find-q", f.el).value; f.hits = findHits(st, q); if (!keep) f.i = 0; f.i = Math.min(f.i, Math.max(0, f.hits.length - 1));
    $1(".afe-find-n", f.el).textContent = q ? (f.hits.length ? IT("findN", "{n} of {total}", { n: f.i + 1, total: f.hits.length }) : IT("noMatch", "No matches")) : "";
    try {
      if (window.CSS && CSS.highlights && typeof Highlight === "function") {
        const ranges = f.hits.map(h => { const r = document.createRange(); r.setStart(h.n, h.i); r.setEnd(h.n, h.i + h.len); return r; });
        CSS.highlights.set("afe-find", new Highlight(...ranges)); if (ranges[f.i]) CSS.highlights.set("afe-find-cur", new Highlight(ranges[f.i])); else CSS.highlights.delete("afe-find-cur");
        const cur = ranges[f.i]; if (cur && !keep) { const rect = cur.getBoundingClientRect(); const el = cur.startContainer.parentElement; if (el && (rect.top < 0 || rect.bottom > innerHeight)) el.scrollIntoView({ block: "center" }); }
      }
    } catch (e) {}
  }
  /** Find bar commands: next, previous, replace, replace all, close. */
  function findCmd(st, v) {
    const f = st.find; if (!f) return;
    if (v === "close") { f.el.remove(); st.find = null; try { CSS.highlights.delete("afe-find"); CSS.highlights.delete("afe-find-cur"); } catch (e) {} st.ed.focus(); return; }
    if (!f.hits.length) return;
    if (v === "next" || v === "prev") { f.i = (f.i + (v === "next" ? 1 : -1) + f.hits.length) % f.hits.length; findRun(st, true); return; }
    const rep = $1(".afe-find-r", f.el).value;
    if (v === "rep") { const h = f.hits[f.i]; h.n.nodeValue = h.n.nodeValue.slice(0, h.i) + rep + h.n.nodeValue.slice(h.i + h.len); commit(st, true); findRun(st, true); return; }
    if (v === "all") { const n = f.hits.length; for (let k = f.hits.length - 1; k >= 0; k--) { const h = f.hits[k]; h.n.nodeValue = h.n.nodeValue.slice(0, h.i) + rep + h.n.nodeValue.slice(h.i + h.len); } commit(st, true); findRun(st); if (typeof toast === "function") toast(IT("replacedN", "Replaced {count} matches", { count: n })); }
  }

  /* ---------- word count ---------- */
  function countWords(text) {
    text = String(text || "").trim(); if (!text) return 0;
    try { if (typeof Intl !== "undefined" && Intl.Segmenter) { let n = 0; for (const s of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) if (s.isWordLike) n++; return n; } } catch (e) {}
    return text.split(/\s+/).filter(Boolean).length;
  }
  /** Word, character and reading-time counts of Markdown (markup stripped). */
  function stats(md) { const plain = String(md || "").replace(/```[\s\S]*?```/g, m => m.replace(/```\w*/g, "")).replace(/<[^>]+>/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#{1,6}|[-*+]|\d+[.)]|>|\[[ xX]\])\s+/gm, "").replace(/[*_~`=#>|]/g, "").replace(/@(date|remind)\(([^)]*)\)/g, "$2").replace(/\s\^[a-z0-9]{4,12}$/gm, ""); return { words: countWords(plain), chars: plain.replace(/\s+/g, " ").trim().length }; }
  /** Update the editor's word count line (unless the editor is mounted with count: false). */
  function updateCount(st) {
    if (st.opts.count === false) return;
    let el = st.countEl; if (!el || !el.isConnected) { el = document.createElement("div"); el.className = "afe-count afe-ui muted"; el.setAttribute("aria-live", "polite"); st.wrap.appendChild(el); st.countEl = el; }
    const s = stats(st.opts.readOnly && st.opts.value != null ? st.opts.value : htmlToMd(st.ed)); el.textContent = IT("count", "{words, plural, one {# word} other {# words}} · {chars, plural, one {# character} other {# characters}}", { words: s.words, chars: s.chars });
    if (!/\d/.test(el.textContent)) el.textContent = s.words + " words · " + s.chars + " characters";
  }

  /* ---------- live code highlighting (keeps the caret) ---------- */
  function codeSoon(st, pre) { clearTimeout(st.codeTimer); st.codeTimer = setTimeout(() => rehighlight(st, pre), 350); }
  /** Re-highlight a code block after typing, keeping the caret's text offset. */
  function rehighlight(st, pre) {
    if (!pre || !pre.isConnected) return; const box = pre.closest(".afe-code"); const lang = box ? box.dataset.lang : ""; const code = $1("code", pre) || pre;
    const r = selRange(st.ed); let off = null; if (r && pre.contains(r.startContainer)) off = textBefore(pre, r).length;
    const txt = textOf(pre); code.innerHTML = highlight(txt, lang) || "<br>"; if (/\n$/.test(txt) && !/\n\n$/.test(txt)) { /* keep a trailing line visible */ code.appendChild(document.createTextNode("")); }
    if (off != null) { const w = document.createTreeWalker(code, NodeFilter.SHOW_TEXT); let n, left = off; while ((n = w.nextNode())) { if (left <= n.length) { const nr = document.createRange(); nr.setStart(n, left); nr.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(nr); break; } left -= n.length; } }
    if (box && lang === "mermaid") { const m = $1(".afe-mermaid", box); if (m) { m.dataset.done = txt; renderMermaid(m, txt); } }
    if (box && PREVIEWS[lang]) { syncPv(box, lang); runPreviews(box, "edit"); } // registered previews (```dot, …) draw live too
    if (st.last) st.last.html = st.ed.innerHTML;
  }

  /* ---------- toolbar / UI clicks and keys outside the editable area ---------- */
  function onUiClick(st, e) {
    const t = e.target; if (st.ed.contains(t)) return;
    const fb = t.closest(".afe-fb"); if (fb) { floatCmd(st, fb.dataset.fv, fb); return; }
    const sw = t.closest(".afe-sw"); if (sw) { const pnl = st.panel; applyColor(st, sw.dataset.ck, sw.dataset.c); if (pnl) closePanel(st); return; }
    const mi = t.closest(".afe-mi"); if (mi && st.menu) { pickMenu(st, +mi.dataset.k); return; }
    const plus = t.closest(".afe-plus"); if (plus && st.hbBlock) { const blk = st.hbBlock; const p = Object.assign(document.createElement("p"), { dir: "auto" }); p.textContent = "/"; blk.after(p); st.ed.focus(); placeCaret(p, true); commit(st, true); openMenu(st, "slash", slashItems(""), { start: { node: p.firstChild, off: 0 }, label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) }); return; }
    const tb = t.closest(".afe-tb"); if (tb) { tableCmd(st, tb.dataset.tv); return; }
    const fd = t.closest("[data-fd]"); if (fd) { findCmd(st, fd.dataset.fd); return; }
    const rt = t.closest("[data-afe-rt]"); if (rt) { toolbarCmd(st, rt.dataset.afeRt, rt); return; }
    const ok = t.closest(".afe-date-ok"); if (ok && st.menu) { const pop = st.menu.el; const d = $1(".afe-date-in", pop).value, tm = $1(".afe-time-in", pop).value, rem = $1(".afe-date-rem", pop).checked; closeMenu(st); st.ed.focus(); if (st.savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.savedRange); } if (d) insertDate(st, d, tm || (rem ? "09:00" : ""), rem); return; }
  }
  /** Keep a code block's registered preview box (AFE.registerPreview: Graphviz and others) in step with its language. */
  function syncPv(box, lang) {
    let pv = $1(".afe-pv", box);
    if (pv && pv.dataset.pv !== lang) { pv.remove(); pv = null; }
    if (!pv && PREVIEWS[lang]) { pv = document.createElement("div"); pv.className = "afe-pv"; pv.dataset.pv = lang; pv.contentEditable = "false"; box.appendChild(pv); }
  }
  /** Changes in the editor's own UI (turn-into picker, code language, colour inputs). */
  function onUiChange(st, e) {
    const t = e.target;
    if (t.classList.contains("afe-turn")) { const v = t.value; t.value = ""; if (v) { st.ed.focus(); if (st.turnRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(st.turnRange); } turnInto(st, v); } return; }
    if (t.classList.contains("afe-code-lang")) { const box = t.closest(".afe-code"); box.dataset.lang = t.value; const code = $1("pre code", box); if (code) code.className = t.value ? "language-" + t.value : ""; let mm = $1(".afe-mermaid", box); if (t.value === "mermaid" && !mm) { mm = document.createElement("div"); mm.className = "afe-mermaid"; mm.contentEditable = "false"; box.appendChild(mm); } else if (t.value !== "mermaid" && mm) mm.remove(); syncPv(box, t.value); rehighlight(st, $1("pre", box)); afterRender(st); commit(st, true); }
  }
  /** Keys in the editor's own UI fields (find bar, link and media panels). */
  function onUiKey(st, e) {
    const t = e.target; if (st.ed.contains(t)) return;
    if (t.classList && t.classList.contains("afe-find-q")) { if (e.key === "Enter") { e.preventDefault(); findCmd(st, e.shiftKey ? "prev" : "next"); } if (e.key === "Escape") { e.preventDefault(); findCmd(st, "close"); } e.stopPropagation(); return; }
    if (t.classList && t.classList.contains("afe-find-r")) { if (e.key === "Enter") { e.preventDefault(); findCmd(st, "rep"); } if (e.key === "Escape") { e.preventDefault(); findCmd(st, "close"); } e.stopPropagation(); return; }
    if (e.key === "Escape" && (st.panel || st.menu)) { e.preventDefault(); e.stopPropagation(); closePanel(st); closeMenu(st); st.ed.focus(); }
    if (/^(INPUT|TEXTAREA)$/.test(t.tagName)) e.stopPropagation();
  }
  /* extra buttons added to the drawer's fixed toolbar (js/tasks/rich-text-editor.js .ux-rt-bar) */
  const RT_EXTRA = [["underline", "U", "Underline (Ctrl+U)"], ["color", "A", "Text and background colour"], ["divider", "—", "Divider", "slash.divider"], ["codeblock", "{ }", "Code block", "slash.code"], ["callout", "💡", "Callout", "slash.callout"], ["toggle", "▸", "Toggle list", "slash.toggle"], ["math", "∑", "Math equation", "slash.math"], ["insert", "+", "Insert a block (or type /)"], ["find", "🔍", "Find and replace (Ctrl+F)"]];
  /** Run a toolbar button's command (marks, headings, lists, blocks, undo / redo, find). */
  function toolbarCmd(st, v, btn) {
    st.ed.focus(); if (!selRange(st.ed)) placeCaret(st.ed, true);
    if (v === "underline") exec(st, "underline");
    else if (v === "color") { const r = selRange(st.ed); if (!r || r.collapsed) { if (typeof toast === "function") toast(IT("selectFirst", "Select some text first.")); return; } floatCmd(st, "color", btn); }
    else if (v === "divider") insertBlock(st, "<hr>");
    else if (v === "codeblock") insertCode(st, "");
    else if (v === "callout") insertBlock(st, BLOCK_SNIPPET.callout(), FOCUS_OF.callout);
    else if (v === "toggle") insertBlock(st, BLOCK_SNIPPET.toggle(), FOCUS_OF.toggle);
    else if (v === "math") insertMath(st);
    else if (v === "insert") openMenu(st, "slash", slashItems(""), { label: IT("slashMenu", "Insert a block"), onPick: it => it.run(st) });
    else if (v === "find") openFind(st);
  }

  /* ---------- taking in a synced text while open (round-3 audit fix; js/sync/edit-merge.js) ---------- */
  /** Show md in an open editor block by block: top-level blocks whose Markdown is unchanged keep their nodes (and the caret
   *  and selection in them); changed, new and removed blocks are replaced, inserted, dropped. When the caret's block itself
   *  is replaced the caret goes to the same text offset in the block that takes its place. The undo baseline moves on (an
   *  undo does not bring back another person's removed text). */
  function patchState(st, md) {
    const ed = st.ed; const isBlock = n => n.nodeType === 1 ? !n.classList.contains("afe-ui") : n.nodeType === 3 && !!n.nodeValue.trim();
    const t = document.createElement("template"); t.innerHTML = held(st, mdToHtml(md));
    const nw = [...t.content.childNodes].filter(isBlock), old = [...ed.childNodes].filter(isBlock);
    const mdOf = n => { const d = document.createElement("div"); d.appendChild(n.cloneNode(true)); return htmlToMd(d); };
    const om = old.map(mdOf), nm = nw.map(mdOf);
    if (om.length === nm.length && om.every((x, i) => x === nm[i])) return false;
    // the caret: its top-level block and text offset in it
    const s = getSelection(); let cb = -1, off = 0;
    if (s && s.rangeCount && ed.contains(s.anchorNode)) {
      cb = old.findIndex(n => n === s.anchorNode || n.contains(s.anchorNode));
      if (cb >= 0) { try { const r = document.createRange(); r.setStart(old[cb], 0); r.setEnd(s.anchorNode, s.anchorOffset); off = r.toString().length; } catch (e) { off = 0; } }
    }
    // unchanged blocks: a longest common subsequence of the two Markdown lists
    const n = om.length, m = nm.length, match = new Array(m).fill(-1);
    if (n * m <= 250000) {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = om[i] === nm[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      for (let i = 0, j = 0; i < n && j < m;) { if (om[i] === nm[j]) { match[j] = i; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    }
    const kept = new Set(match.filter(x => x >= 0));
    /** The new block that takes old block i's place: the one in the same changed stretch at the same position. */
    const placeOf = i => {
      let before = -1; for (let j = 0; j < m; j++) if (match[j] >= 0 && match[j] < i) before = j;
      let prevOld = -1; for (let k = i - 1; k >= 0; k--) if (kept.has(k)) { prevOld = k; break; }
      const j = before + 1 + (i - prevOld - 1); return j < m && match[j] < 0 ? j : before + 1 < m && match[before + 1] < 0 ? before + 1 : null;
    };
    // a block holding a live co-editing session (step S7, js/spaces/live-edit.js) keeps its node, whose text the session owns, in
    // place of the changed block of the same kind at its position (a synced save can be a moment older than the session)
    if (LIVE_HOOKS.length) old.forEach((o, i) => { if (kept.has(i) || !liveKeep(o)) return; const j = placeOf(i); if (j != null && nw[j].nodeName === o.nodeName) { match[j] = i; kept.add(i); } });
    // where the caret's block goes when it is replaced
    let caretTo = null;
    if (cb >= 0 && !kept.has(cb)) caretTo = placeOf(cb);
    old.forEach((o, i) => { if (!kept.has(i)) o.remove(); });
    let ref = null; const placed = [];
    for (let j = m - 1; j >= 0; j--) {
      const node = match[j] >= 0 ? old[match[j]] : nw[j];
      if (match[j] < 0 || node.nextSibling !== ref) ed.insertBefore(node, ref);
      placed[j] = node; ref = node;
    }
    if (caretTo != null && placed[caretTo]) {
      const host = placed[caretTo]; const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let left = off, tn = null, at = 0;
      for (let x = tw.nextNode(); x; x = tw.nextNode()) { tn = x; if (left <= x.length) { at = left; break; } left -= x.length; at = x.length; }
      try { const r = document.createRange(); if (tn) r.setStart(tn, Math.min(at, tn.length)); else r.setStart(host, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); } catch (e) { /* caret stays where the browser put it */ }
    }
    if (!st.opts.readOnly) normalize(st);
    afterRender(st); st.last = snapshot(st); st.h.md = htmlToMd(ed); updateCount(st);
    return true;
  }
  /** Register an editor with js/sync/edit-merge.js: o.track = {coll, id, field}; the editor shows synced changes block by block and
   *  its saves are rebased on the stored text (write = the host's onChange). */
  function trackEditor(st, tr, value, write) {
    if (!tr || !tr.coll || tr.id == null || !tr.field || typeof EditMerge !== "object" || !EditMerge.track) return null;
    // what the editor would save: the Markdown it was last given while its DOM is untouched since (a Markdown → HTML →
    // Markdown round trip may write a block slightly differently, which must not read as the user's edit)
    st.shownMd = { md: value, html: st.ed.innerHTML };
    const get = () => (st.shownMd && st.shownMd.html === st.ed.innerHTML ? st.shownMd.md : htmlToMd(st.ed));
    return EditMerge.track(tr.coll, tr.id, tr.field, { value, get, set: md => { patchState(st, md); if (tr.after) tr.after(st.ed); st.shownMd = { md, html: st.ed.innerHTML }; }, write, alive: () => st.ed.isConnected && STATES.get(st.ed) === st });
  }

  /* ======================================================================
     11. HOSTS: AFE.mount AND THE TASK DRAWER
     ====================================================================== */
  function mount(host, opts) {
    opts = Object.assign({ value: "" }, opts || {});
    const wrap = document.createElement("div"); wrap.className = "afe-wrap afe-mounted" + (opts.readOnly ? " afe-ro" : "");
    const ed = document.createElement("div"); ed.className = "afe-ed md-notes"; ed.setAttribute("role", "textbox"); ed.setAttribute("aria-multiline", "true");
    ed.setAttribute("aria-label", opts.label || IT("aria", "Document"));
    if (opts.placeholder !== false) ed.dataset.ph = opts.placeholder || IT("ph", "Type / for blocks, @ for dates, : for emoji");
    wrap.appendChild(ed); host.innerHTML = ""; host.appendChild(wrap);
    let st = null;
    const setRO = ro => {
      if (ro) { ed.removeAttribute("contenteditable"); ed.setAttribute("aria-readonly", "true"); ed.innerHTML = held({ opts }, window.RTC && opts.hold ? RTC.hold(opts.hold(), () => renderHTML(opts.value)) : renderHTML(opts.value)); ed.setAttribute("data-afe", "1"); $all(".afe-mermaid", ed).forEach(m => renderMermaid(m, m.dataset.src || "")); if (ed.querySelector(".afe-math,.afe-imath") && !window.katex) wantKatex(); }
      else { ed.contentEditable = "true"; ed.removeAttribute("aria-readonly"); ed.innerHTML = held({ opts }, mdToHtml(opts.value)); }
    };
    setRO(!!opts.readOnly);
    st = create(ed, Object.assign({}, opts, { wrap, key: opts.key || ed, onChange: md => { opts.value = md; if (opts.onChange) opts.onChange(md); } }));
    if (opts.readOnly) { ed.addEventListener("click", e => { const tw = e.target.closest("summary"); void tw; }); }
    const tracked = opts.readOnly ? null : trackEditor(st, opts.track, String(opts.value || ""), md => { opts.value = md; if (opts.onChange) opts.onChange(md); });
    const api = {
      el: ed,
      getValue: () => (opts.readOnly ? String(opts.value || "") : htmlToMd(ed)),
      setValue: v => { opts.value = String(v || ""); setRO(!!opts.readOnly); st.last = snapshot(st); afterRender(st); updateCount(st); },
      /** Show v block by block, keeping the caret (js/sync/edit-merge.js; no onChange). */
      patch: v => { opts.value = String(v || ""); if (opts.readOnly) { setRO(true); return true; } return patchState(st, opts.value); },
      setReadOnly: ro => { if (!opts.readOnly) opts.value = htmlToMd(ed); opts.readOnly = !!ro; st.opts.readOnly = !!ro; wrap.classList.toggle("afe-ro", !!ro); setRO(!!ro); afterRender(st); },
      focus: () => { ed.focus(); placeCaret(ed, true); },
      undo: () => undo(st, false), redo: () => undo(st, true),
      destroy: () => { if (tracked) tracked.close(); destroy(st); wrap.remove(); }
    };
    return api;
  }
  /** Take over the drawer's rich editor (#ux-rich, js/tasks/rich-text-editor.js): AFE renders and saves the notes; the fixed toolbar stays. */
  function attachDrawer() {
    const ed = $1("#drawer #ux-rich"); const t = S.tasks[S.openId]; if (!ed || !t || ed.hasAttribute("data-afe")) return;
    ed.innerHTML = window.RTC ? RTC.holdHTML(t, mdToHtml(t.notes || "")) : mdToHtml(t.notes || "");
    ed.dataset.ph = IT("phDrawer", "Add notes… Type / for blocks, # for a heading, - for a list, [] for a to-do");
    const wrap = ed.parentElement;
    const bar = $1(".ux-rt-bar", wrap);
    if (bar && !bar.querySelector("[data-afe-rt]")) bar.insertAdjacentHTML("beforeend", RT_EXTRA.map(([v, l, n, key]) => `<button type="button" class="ux-rt-b afe-rtb" data-afe-rt="${v}" data-v="afe-${v}" title="${E(IT(key || "rt." + v, n))}" aria-label="${E(IT(key || "rt." + v, n))}">${E(l)}</button>`).join(""));
    const ro = !!(t.deletedAt);
    if (ro) ed.contentEditable = "false";
    const save = md => { const cur = S.tasks[t.id]; if (!cur || md === (cur.notes || "")) return; cur.notes = md; if (typeof saveTaskSoon === "function") saveTaskSoon(cur); else saveTask(cur); if (typeof scheduleRender === "function") scheduleRender(); };
    const st = create(ed, { wrap, key: "task:" + t.id, task: t.id, readOnly: ro, onChange: save });
    // synced changes to the notes while the drawer is open (js/sync/edit-merge.js): taken in block by block; saves rebased
    if (drawerTrack) drawerTrack.close();
    drawerTrack = ro ? null : trackEditor(st, { coll: "tasks", id: t.id, field: "notes" }, t.notes || "", save);

    const h = HIST.get("task:" + t.id); if (h && h.md != null && h.md !== (t.notes || "")) { h.undo.length = 0; h.redo.length = 0; }
    st.last = snapshot(st);
    if (pendingBlock && pendingBlock.task === t.id) { const b = ed.querySelector(`[data-bid="${CSS.escape(pendingBlock.bid)}"]`); pendingBlock = null; if (b) setTimeout(() => { b.scrollIntoView({ block: "center" }); b.classList.add("afe-flash"); setTimeout(() => b.classList.remove("afe-flash"), 1600); }, 50); }
  }
  let drawerTrack = null;
  /* block links: <app>?afeblock=<blockId>#task-<id> — the app's own #task-<id> deep link opens the item; AFE scrolls to the block */
  let pendingBlock = null;
  /** A link to a block of a task's notes: this app's address with ?afeblock=<id>#task-<id>. */
  function blockLink(taskId, bid) { try { const u = new URL(location.href); u.hash = ""; u.searchParams.set("afeblock", bid); return u.href.replace(/#$/, "") + "#task-" + taskId; } catch (e) { return "#task-" + taskId; } }
  (function takeBlockParam() {
    try {
      const u = new URL(location.href); const bid = u.searchParams.get("afeblock"); const m = /^#task-([A-Za-z0-9_-]+)$/.exec(u.hash);
      if (!bid || !/^[a-z0-9]{4,12}$/.test(bid)) return;
      u.searchParams.delete("afeblock"); history.replaceState(null, "", u.href);
      pendingBlock = { task: m ? m[1] : null, bid }; // js/tasks/interact.js may already have taken the #task-<id> part
      setTimeout(() => { pendingBlock = null; }, 30000);
    } catch (e) {}
  })();

  /* ======================================================================
     12. WIRING
     ====================================================================== */
  const AFE = window.AFE = {
    mount, parse, renderHTML, mdToHtml, htmlToMd: root => htmlToMd(root), toMarkdown: html => { const d = document.createElement("div"); d.innerHTML = html; return htmlToMd(d); },
    roundTrip: md => { const d = document.createElement("div"); d.innerHTML = mdToHtml(md); return htmlToMd(d); },
    stats, parseWhen, highlight, texToMathML, sanitizeHTML, fallbackRender,
    /** Render-cost limits for untrusted diagrams and formulas (red-team WEB-R3-01/02). */
    mermaidSize, mermaidTooBig, limits: { mermaid: MMD_MAX, mermaidHard: MMD_HARD, math: MATH_MAX, mathBudgetMs: MATH_BUDGET, katex: KATEX_OPTS },
    /** Other modules may add slash-menu items: {id, label (string|fn), keywords, icon, run(st)} — e.g. "Sub-page" from pages.js. */
    registerSlash: item => { if (item && item.id && typeof item.run === "function" && !EXTRA_SLASH.some(x => x.id === item.id)) EXTRA_SLASH.push(item); },
    insertHTML: (st, html) => insertBlock(st, html), state: el => STATES.get(el), CDN, noCdn: false, COLORS,
    /** Record an outside DOM change (undo step + save), e.g. table column resize / row drag in js/notes/editor-tables.js. */
    commit: st => { if (st && st.ed) { normalize(st); commit(st, true); } },
    /* registries (header "REGISTRIES"); a registered fence or line block re-renders editors mounted after it */
    registerBlock: x => { if (x && x.id && x.render instanceof Function && (x.line || x.fence) && !EXT_BLOCKS.some(y => y.id === x.id)) EXT_BLOCKS.push(x); },
    registerPreview: (lang, fn) => { if (lang && fn instanceof Function) { PREVIEWS[lang] = fn; if (!LANGS.includes(lang)) LANGS.push(lang); } },
    registerKey: fn => { if (fn instanceof Function) KEY_HOOKS.push(fn); },
    /** "@" menu items before the dates: fn(query) → [{icon, label, hint?, run()}] (js/spaces/collab.js) */
    registerAt: fn => AT_HOOKS.push(fn),
    registerBlockLink: fn => { if (fn instanceof Function) LINK_HOOKS.push(fn); },
    registerBlockMenu: fn => { if (fn instanceof Function) MENU_HOOKS.push(fn); },
    runPreviews: root => runPreviews(root || document, "view"),
    /** Undo-able replacement of a top-level block element by Markdown (blocks of the same editor). */
    replaceBlock: (st, el, md) => { const t = document.createElement("template"); t.innerHTML = held(st, mdToHtml(md)); const nodes = [...t.content.childNodes]; el.replaceWith(...nodes); afterRender(st); normalize(st); commit(st, true); return nodes; },
    blockMd: el => { const d = document.createElement("div"); d.appendChild(el.cloneNode(true)); return htmlToMd(d); },
    /** Show Markdown in an open editor block by block, keeping the caret (js/sync/edit-merge.js). */
    patch: (st, md) => patchState(st, md),
    /** Live co-editing (step S7, js/spaces/live-edit.js): hooks {change(st), keep(topLevelNode)}; liveApplied(st) after a remote
        edit of a block's text: the undo baseline moves on (an undo does not take back another person's typing) and the
        editor saves as after any change. */
    registerLive: h => { if (h && (h.change instanceof Function || h.keep instanceof Function) && !LIVE_HOOKS.includes(h)) LIVE_HOOKS.push(h); },
    liveApplied: st => { if (!st || !st.ed) return; st.last = snapshot(st); change(st); }
  };
  // before js/tasks/checklist.js's DRAWER_BEFORE entry (pushed later, run first: this wrapper was the outer one)
  DRAWER_BEFORE.push(() => {
    if (pendingBlock && S.openId && (pendingBlock.task === S.openId || (!pendingBlock.task && S.tasks[S.openId] && new RegExp("\\^" + pendingBlock.bid + "\\b").test(S.tasks[S.openId].notes || "")))) { pendingBlock.task = S.openId; (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "rich"; }
  });
  DRAWER_AFTER.push(() => attachDrawer());
  /* Preview: Trellis extensions render in the Markdown preview too; the offline fallback (CDN blocked) uses the full parser. */
  MD_LAYERS.push((src, inner) => previewWrap(inner)(src));
  MD_FALLBACK.set(fallbackRender);
  /* After any preview render: diagrams, math and copy buttons */
  const decoratePreviews = () => { $all(".md-notes .afe-mermaid:not([data-state])").forEach(m => { if (m.closest("[data-afe][contenteditable=true]")) return; m.dataset.state = "loading"; renderMermaid(m, m.dataset.src || ""); }); $all(".afe-pv:not([data-done]), .afe-pv[data-done]").forEach(el => { if (el.closest("[data-afe][contenteditable=true]")) return; const fn = PREVIEWS[el.dataset.pv]; const src = el.dataset.src || ""; if (!fn || el.dataset.done === src) return; el.dataset.done = src; try { fn(el, src, "view"); } catch (e) { console.error(e); } }); };
  if (typeof AFTER !== "undefined") AFTER.push(() => setTimeout(decoratePreviews, 0));
  let moQueued = false;
  new MutationObserver(() => { if (moQueued) return; moQueued = true; requestAnimationFrame(() => { moQueued = false; if (document.querySelector(".md-notes .afe-mermaid:not([data-state]), .afe-pv:not([data-done])")) decoratePreviews(); }); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("click", e => { const c = e.target.closest && e.target.closest(".md-notes .afe-code-copy, #d-notes-preview .afe-code-copy"); if (!c || c.closest("[data-afe][contenteditable=true]")) return; const pre = c.closest(".afe-code") && c.closest(".afe-code").querySelector("pre"); if (pre) copyOut(pre.textContent); });
  document.addEventListener("click", e => { const s = e.target.closest && e.target.closest(".afe-tw"); if (s && !s.closest("[data-afe][contenteditable=true]")) { const d = s.closest("details"); if (d) { e.preventDefault(); d.open = !d.open; } } });

  if (typeof addStyle === "function") addStyle(`
  .afe-wrap{position:relative}
  .afe-ed{outline:0;overflow-wrap:anywhere}
  .afe-mounted .afe-ed{min-height:160px;padding:6px 2px 6px 46px}
  .afe-ed:empty::before,.afe-ed > p:only-child:empty::before{content:attr(data-ph);color:var(--muted)}
  .afe-ed.ux-rich{padding-left:44px}
  .afe-ed :is(p,h1,h2,h3,h4,h5,h6,li,summary,blockquote,td,th),.md-notes :is(p,h1,h2,h3,li,blockquote){unicode-bidi:plaintext}
  .afe-ed p{margin:0 0 6px} .afe-ed hr{border:0;border-top:1px solid var(--line);margin:12px 0}
  .afe-ed h4,.md-notes h4{font-size:1em;margin:8px 0 4px} .afe-ed h5,.md-notes h5{font-size:.92em;margin:8px 0 4px} .afe-ed h6,.md-notes h6{font-size:.85em;margin:8px 0 4px;color:var(--muted)}
  hr.afe-dots{border:0!important;text-align:center;height:auto;margin:14px 0;overflow:visible} hr.afe-dots::after{content:"•  •  •";color:var(--muted);letter-spacing:.3em;font-size:14px}
  .afe-ed ul,.afe-ed ul:has(> li > input[type=checkbox]){padding-left:22px} .afe-ed ol,.afe-ed ol:has(> li > input[type=checkbox]){padding-left:26px} .afe-ed li.ux-task{list-style:none;margin-left:-18px} .afe-ed li.ux-task > input{margin-right:6px;accent-color:var(--accent)}
  .afe-ed li.ux-task > input:checked ~ *, .afe-ed li.ux-task:has(> input:checked){color:var(--muted)}
  .afe-ed li.ux-task:has(> input:checked){text-decoration:line-through}
  .afe-ed u{text-decoration:underline} .afe-ed mark,.md-notes mark{background:color-mix(in srgb,#f5d90a 45%,transparent);color:inherit;border-radius:3px;padding:0 1px}
  ${COLORS.map((c, i) => { const hue = ["#8a8f98", "#9a6b4b", "#d9730d", "#c29a00", "#2f9e44", "#1c7ed6", "#7048e8", "#d6336c", "#e03131"][i]; return `.afe-c-${c}{color:${hue}} mark.afe-bg-${c},.afe-bg-${c}{background:color-mix(in srgb,${hue} 22%,transparent);color:inherit}`; }).join("\n  ")}
  .afe-callout,.md-notes .afe-callout{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;margin:6px 0;border-radius:8px;background:color-mix(in srgb,var(--afe-co,#1c7ed6) 12%,var(--surface));border:1px solid color-mix(in srgb,var(--afe-co,#1c7ed6) 30%,transparent)}
  .afe-callout[data-kind=tip]{--afe-co:#2f9e44} .afe-callout[data-kind=important]{--afe-co:#7048e8} .afe-callout[data-kind=warning]{--afe-co:#d9a400} .afe-callout[data-kind=caution]{--afe-co:#e03131}
  .afe-co-ic{font-size:18px;line-height:1.3;cursor:pointer;user-select:none} .afe-co-body{flex:1;min-width:0} .afe-co-body > :last-child{margin-bottom:0}
  .afe-toggle{margin:4px 0} .afe-toggle > summary{list-style:none;display:flex;gap:4px;align-items:baseline;cursor:text} .afe-toggle > summary::-webkit-details-marker{display:none}
  .md-notes .afe-toggle > summary{cursor:pointer} .md-notes .afe-toggle > summary::before{content:"▸";display:inline-block;width:16px;color:var(--muted);transition:transform .15s} .md-notes .afe-toggle[open] > summary::before{transform:rotate(90deg)}
  .afe-ed[contenteditable=true] .afe-toggle > summary::before{content:none}
  .afe-tw{display:inline-block;width:18px;cursor:pointer;color:var(--muted);user-select:none;text-align:center} .afe-tw::before{content:"▸";display:inline-block;transition:transform .15s} details[open] > summary > .afe-tw::before{transform:rotate(90deg)}
  .afe-sum{flex:1;min-width:0} .afe-toggle[data-h="1"] > summary{font-size:20px;font-weight:700} .afe-toggle[data-h="2"] > summary{font-size:17px;font-weight:700} .afe-toggle[data-h="3"] > summary{font-size:15px;font-weight:700}
  .afe-tg-body{padding-left:22px}
  .afe-code{margin:6px 0;border:1px solid var(--line);border-radius:8px;background:var(--surface-2);overflow:hidden}
  .afe-code-bar{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 6px;border-bottom:1px solid var(--line);font:12px var(--f-body);user-select:none}
  .afe-code-lang{font:12px var(--f-body);background:transparent;color:var(--fg);border:0} .afe-code-copy{font:12px var(--f-body);color:var(--muted);padding:2px 6px;border-radius:5px} .afe-code-copy:hover{background:var(--surface)}
  .afe-code pre{margin:0;padding:8px 10px;overflow-x:auto;white-space:pre;font:12.5px/1.5 var(--f-mono);background:transparent} .afe-code pre code{background:transparent;padding:0;font:inherit}
  .afe-tk-kw{color:#c2255c} .afe-tk-str{color:#2b8a3e} .afe-tk-com{color:var(--muted);font-style:italic} .afe-tk-num{color:#e8590c} .afe-tk-fn{color:#1971c2} .afe-tk-type{color:#7048e8}
  .afe-mermaid{padding:8px;border-top:1px solid var(--line);background:var(--surface);overflow-x:auto;text-align:center;font-size:12.5px} .afe-mermaid svg{max-width:100%;height:auto} .afe-big-go{margin-inline-start:6px;font:inherit;font-size:12px;padding:2px 8px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:inherit;cursor:pointer}
  .afe-math{margin:8px 0;padding:8px;text-align:center;overflow-x:auto;border-radius:6px;cursor:pointer} .afe-ed .afe-math:hover{background:var(--surface-2)} .afe-math math{font-size:1.15em}
  .afe-imath{padding:0 2px;border-radius:4px} .afe-ed .afe-imath{cursor:pointer} .afe-math-empty{color:var(--muted);font-style:italic}
  .afe-atom{white-space:nowrap} .afe-date{padding:1px 6px;border-radius:10px;background:var(--accent-soft);color:var(--fg);font-size:.92em;cursor:pointer} .afe-tlink{color:var(--accent);text-decoration:underline}
  .afe-mention{display:inline-flex;align-items:center;gap:3px;padding:0 6px 0 2px;border-radius:10px;background:var(--surface-2);text-decoration:none;color:var(--fg)} .afe-fav{display:inline-grid;place-items:center;width:15px;height:15px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font-size:9px;font-weight:700}
  .afe-fig{margin:8px 0;max-width:100%} .afe-fig[data-align=center]{margin-left:auto;margin-right:auto} .afe-fig[data-align=right]{margin-left:auto} .afe-fig img{width:100%;height:auto;border-radius:6px;display:block} .afe-fig figcaption{font-size:12.5px;color:var(--muted);text-align:center;margin-top:4px}
  .afe-ed .afe-fig{cursor:pointer} .afe-ed .afe-fig:hover{outline:2px solid var(--accent-soft)}
  .afe-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin:8px 0} .afe-gal-i{position:relative} .afe-gal-i img{width:100%;height:110px;object-fit:cover;border-radius:6px;display:block}
  .afe-gal-x{position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:var(--surface);color:var(--fg);box-shadow:var(--shadow)} .afe-gal-add{min-height:110px;border:1px dashed var(--line);border-radius:6px;color:var(--muted)}
  .afe-embed{margin:8px 0} .afe-embed video,.afe-embed audio{display:block;max-width:100%;width:100%;border-radius:6px} .afe-embed object{display:block;width:100%;height:320px;border:1px solid var(--line);border-radius:6px}
  .afe-file-a{display:inline-flex;gap:6px;align-items:center;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2);text-decoration:none;color:var(--fg);margin-top:4px;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .afe-card-a{display:flex;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);text-decoration:none;color:var(--fg);max-width:100%} .afe-card-a:hover{background:var(--surface-2)}
  .afe-card-ic{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:8px;background:var(--accent-soft);font-weight:700} .afe-card-tx{display:flex;flex-direction:column;min-width:0} .afe-card-tx > *{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afe-cols,.md-notes .afe-cols{display:grid;grid-template-columns:repeat(var(--n,2),minmax(0,1fr));gap:12px;margin:6px 0} .afe-cols[data-n="3"]{--n:3} .afe-cols[data-n="4"]{--n:4} .afe-ed .afe-col{border:1px dashed var(--line);border-radius:6px;padding:6px;min-width:0}
  @media (max-width:520px){.afe-cols[data-n="3"],.afe-cols[data-n="4"]{--n:2}}
  .afe-nohead tr:first-child td{border-top:1px solid var(--line)}
  .afe-ui{z-index:30}
  .afe-pop,.afe-float,.afe-tbar{position:absolute;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);font:13px var(--f-body)}
  .afe-menu{max-height:300px;overflow-y:auto;min-width:220px;max-width:min(320px,100%);padding:4px}
  .afe-mi{display:flex;gap:8px;align-items:center;width:100%;padding:6px 8px;border-radius:6px;text-align:start;color:var(--fg)} .afe-mi.on,.afe-mi:hover{background:var(--accent-soft)}
  .afe-mi-ic{width:26px;text-align:center;font-weight:600;color:var(--muted)} .afe-mi-l{flex:1;min-width:0} .afe-mi-h{font-size:12px} .afe-mi-none{padding:8px}
  .afe-emoji-grid,.afe-m-emoji{display:grid;grid-template-columns:repeat(8,1fr);min-width:0;width:min(300px,100%)} .afe-m-emoji .afe-mi{justify-content:center;padding:4px} .afe-m-emoji .afe-mi-ic{width:auto;font-size:18px;color:inherit} .afe-m-emoji .afe-mi-l{display:none}
  .afe-m-emoji:empty{display:none}
  .afe-date-pick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;border-top:1px solid var(--line)}
  .afe-float{display:flex;flex-wrap:wrap;gap:1px;padding:3px;max-width:100%}
  .afe-fb,.afe-tb,.afe-ib,.afe-fbtn{min-width:28px;height:28px;padding:0 6px;border-radius:6px;color:var(--fg);font:600 13px var(--f-body)} .afe-fb:hover,.afe-tb:hover,.afe-ib:hover,.afe-fbtn:hover,.afe-ib.on{background:var(--surface-2)}
  .afe-turn{height:28px;border:0;background:transparent;color:var(--fg);font:13px var(--f-body);max-width:120px}
  .afe-panel{padding:8px;display:flex;flex-direction:column;gap:6px;min-width:240px;max-width:min(360px,100%)} .afe-pop-h{font-weight:600;font-size:12px;color:var(--muted)}
  .afe-sws{display:grid;grid-template-columns:repeat(10,1fr);gap:3px} .afe-sw{width:26px;height:26px;border-radius:6px;border:1px solid var(--line);font-weight:700}
  .afe-emoji-row{display:grid;grid-template-columns:repeat(8,1fr);gap:2px} .afe-co-e{font-size:18px;padding:3px;border-radius:6px} .afe-co-e:hover{background:var(--surface-2)}
  .afe-co-kinds{display:flex;flex-wrap:wrap;gap:4px} .afe-co-k{padding:3px 8px;border-radius:12px;border:1px solid var(--line);font-size:12px} .afe-co-k.on{outline:2px solid var(--accent)}
  .afe-co-note{background:color-mix(in srgb,#1c7ed6 15%,var(--surface))} .afe-co-tip{background:color-mix(in srgb,#2f9e44 15%,var(--surface))} .afe-co-important{background:color-mix(in srgb,#7048e8 15%,var(--surface))} .afe-co-warning{background:color-mix(in srgb,#d9a400 18%,var(--surface))} .afe-co-caution{background:color-mix(in srgb,#e03131 15%,var(--surface))}
  .afe-math-prev{min-height:28px;text-align:center;overflow-x:auto} .afe-math-in{font:12.5px var(--f-mono);width:100%}
  .afe-media-atts{display:flex;flex-wrap:wrap;gap:4px} .afe-att{display:flex;flex-direction:column;align-items:center;gap:2px;width:72px;font-size:11px;padding:3px;border:1px solid var(--line);border-radius:6px;overflow:hidden} .afe-att img{width:64px;height:44px;object-fit:cover} .afe-att span{max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afe-hb{position:absolute;display:flex;gap:0;opacity:.0;transition:opacity .12s;pointer-events:none} .afe-wrap:hover .afe-hb:not([hidden]){opacity:1;pointer-events:auto} .afe-hb[hidden]{display:none}
  .afe-plus,.afe-grip{width:17px;height:22px;border-radius:5px;color:var(--muted);font:600 14px var(--f-body);cursor:pointer;line-height:1} .afe-grip{cursor:grab;letter-spacing:-3px;font-size:12px} .afe-plus:hover,.afe-grip:hover{background:var(--surface-2);color:var(--fg)}
  .afe-dragging{opacity:.4} .afe-drop{position:absolute;height:2px;background:var(--accent);border-radius:2px;pointer-events:none}
  .md-notes p[data-align=center],.md-notes h1[data-align=center],.md-notes h2[data-align=center],.md-notes h3[data-align=center],.md-notes h4[data-align=center],.md-notes h5[data-align=center],.md-notes h6[data-align=center]{text-align:center}
  .md-notes p[data-align=right],.md-notes h1[data-align=right],.md-notes h2[data-align=right],.md-notes h3[data-align=right],.md-notes h4[data-align=right],.md-notes h5[data-align=right],.md-notes h6[data-align=right]{text-align:right}
  .md-notes p[data-align=left],.md-notes h1[data-align=left],.md-notes h2[data-align=left],.md-notes h3[data-align=left],.md-notes h4[data-align=left],.md-notes h5[data-align=left],.md-notes h6[data-align=left]{text-align:left}
  .afe-flash{animation:afeFlash 1.6s ease} @keyframes afeFlash{0%,60%{background:var(--accent-soft)}100%{background:transparent}}
  .afe-tbar{display:flex;flex-wrap:nowrap;gap:1px;padding:2px;max-width:100%;overflow-x:auto}
  .afe-find{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px;margin-bottom:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)} .afe-find .ctl{flex:1 1 110px;min-width:0;height:28px} .afe-find-n{font-size:12px;min-width:56px}
  ::highlight(afe-find){background:color-mix(in srgb,#f5d90a 50%,transparent)} ::highlight(afe-find-cur){background:#f59f00;color:#000}
  .afe-count{font-size:11.5px;text-align:end;margin-top:2px}
  .afe-sep{width:1px;align-self:stretch;background:var(--line);margin:0 2px} .afe-small{font-size:12px} .afe-img-missing{display:inline-block;padding:6px 10px;border:1px dashed var(--line);border-radius:6px;color:var(--muted);font-size:12px}
  .afe-ibar{min-width:0} .afe-ibar-row{flex-wrap:wrap;gap:1px} .afe-cap-f .ctl{flex:1;min-width:0}
  .afe-ro .afe-hb,.afe-ro .afe-float{display:none}
  .afe-rtb{opacity:.92}
  `);
})();
