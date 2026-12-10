/* Trellis block editor for notes and pages (AFE; behaviour modelled on AppFlowy's public documentation and release notes only:
 * AppFlowy is AGPL-3.0, no code copied), the start-up part. Markdown in, Markdown out: the block parser and renderer (headings,
 * lists, to-dos, quotes, callouts, code, math, tables and their cell format window.W9UTable, toggles, columns, images and
 * files, dividers), the editor DOM → Markdown writer, the Markdown preview layer and offline fallback renderer, the registries
 * other files extend at start-up (AFE.registerSlash / registerBlock / registerPreview / registerBlockMenu / registerKey /
 * registerAt / registerBlockLink / registerLive, MD_LAYERS) and the hooks that run from the start (block links, the drawer).
 * The editing part (AFE.mount: typing, menus, find and replace, undo, the drawer's rich notes) is js/notes/editor.js with
 * js/notes/editor-tables.js, the Lazy group "editor" registered here: always on, loaded on first use (a page or task page, the
 * drawer's rich notes, a page peek) or when the browser is idle; it adds AFE.mount, insertHTML, commit, replaceBlock, patch and
 * liveApplied. Module notes: CONTRACT.md, notes chapter, "Module notes kept out of start-up files".
 * Globals: AFE (window.AFE), W9UTable. Registers: AFTER, DRAWER_BEFORE, DRAWER_AFTER, MD_LAYERS, TYPING_TARGETS, Lazy.group "editor".
 * Loads at start-up. Tests: test/appflowy-editor.smoke.js, test/appflowy-pages.smoke.js, test/docs-editor.smoke.js,
 * test/docs-embeds.smoke.js, test/wave10-ui.smoke.js, test/wave11-notes.smoke.js, test/ui-extra.smoke.js. */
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
    s = s.replace(/\[\[file:([A-Za-z0-9_-]+)(?:\|([^\]\n]+))?\]\]/gi, (m, id, label) => { const l = "📎 " + E(label || id); return K(mode === "edit" ? atom(m, "afe-tlink", l, ` data-act="nav" data-route="file-${E(id)}"`) : `<a href="#" class="md-link" data-act="nav" data-route="file-${E(id)}">${l}</a>`); }); // a file object (js/objects/files.js)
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
  /** Render a ```mermaid block into el: the Mermaid library from vendor/ (scripts/build-web.js vendors it, pinned) or else the CDN (SRI), drawn as sandboxed SVG, a size guard with a Show button, and the source as a fallback on error. */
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
    job.run = () => (have() ? Promise.resolve(true) : loadScript("mermaidLocal", "vendor/mermaid.min.js").then(ok => (ok && have()) || loadScript("mermaid", CDN.mermaid).then(ok2 => ok2 && have()))).then(ok => {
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
  const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(\S.*|)$/;
  const SEP_RE = /^\s*(?:\|\s*)?:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*(?:\|\s*)?$/;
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
    const al = /(?<!\s)\s*<!-- align:(left|center|right) -->\s*$/.exec(o.text); if (al) { o.align = al[1]; o.text = o.text.slice(0, al.index); }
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
      if ((m = /^\s*(`{3,}|~{3,})\s*(?!\s)([\w+#.-]*)\s*$/.exec(ln))) {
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
        for (; j < b; j++) { const mm = /^(:{3,})\s*(?!\s)([a-z]*)\s*$/i.exec(L[j]); if (!mm || mm[1].length !== n) continue; if (mm[2]) depth++; else if (depth) depth--; else break; }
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
      if ((m = /^(#{1,6})\s+(\S.*|)$/.exec(ln))) { const x = stripMeta(m[2].replace(/\s+#+\s*$/, "")); push({ t: "h", level: m[1].length, text: x.text, bid: x.bid, dir: x.dir, align: x.align }, i + 1); continue; }
      const tmeta = TMETA_RE.exec(ln); const h0 = tmeta && i + 2 < b && L[i + 1].includes("|") && SEP_RE.test(L[i + 2]) ? i + 1 : i;
      if (L[h0].includes("|") && h0 + 1 < b && SEP_RE.test(L[h0 + 1])) {
        const head = splitRow(L[h0]); const meta = h0 > i && TBL() ? TBL().meta(tmeta[1]) : null; const align = splitRow(L[h0 + 1]).map(c => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : /^:-/.test(c) ? "left" : ""));
        let j = h0 + 2; const rows = []; while (j < b && L[j].includes("|") && L[j].trim()) rows.push(splitRow(L[j++]));
        const noHead = head.every(c => !c) && rows.length > 0;
        push({ t: "table", head: noHead ? rows[0].map(() => "") : head, rows, align, noHead, meta }, j); continue;
      }
      if (/^\s{0,3}>/.test(ln)) {
        let j = i; const body = []; while (j < b && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, ""));
        const cm = /^\[!(note|tip|important|warning|caution|info|success|danger|question)\][+-]?\s*(\S.*|)$/i.exec(body[0] || "");
        if (cm) {
          const kind0 = cm[1].toLowerCase(); const kind = { info: "note", success: "tip", danger: "caution", question: "important" }[kind0] || kind0;
          let rest = cm[2].trim(), emoji = CALLOUTS[kind]; const em = /^(\p{Extended_Pictographic}(?:️|\u200d\p{Extended_Pictographic})*)(?!️|\u200d\p{Extended_Pictographic})\s*(?!\s)(.*)$/u.exec(rest);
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
    seg.forEach(l => { const m = /^(:{3})\s*(?!\s)([a-z]*)\s*$/i.exec(l); if (m && !depth && m[2].toLowerCase() === "column") { cur = []; out.push(cur); return; } if (m && !depth && !m[2]) { cur = null; return; } if (/^:{3,}\s*[a-z]+/i.test(l)) depth++; else if (/^:{3,}\s*$/.test(l) && depth) depth--; if (cur) cur.push(l); });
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

  /* ---- moved from the editor ---- */
  const STATES = new Map(); // editor element → state
  /** Draw the fenced-code previews (registered preview languages) inside root, once per source. */
  function runPreviews(root, mode) {
    $all(".afe-pv", root).forEach(el => { const fn = PREVIEWS[el.dataset.pv]; if (!fn) return; const code = el.parentElement && $1("pre", el.parentElement); const src = code && mode === "edit" ? textOf(code) : el.dataset.src || ""; if (el.dataset.done === src) return; el.dataset.done = src; try { fn(el, src, mode); } catch (e) { console.error(e); } });
  }
  const EXTRA_SLASH = [];
  const AT_HOOKS = [];
  /** Pasted HTML → the editor's allow-list: comments, scripts, frames, forms and unknown tags go (their text stays), only safe links and images and a few attributes stay, and Google Docs / Word bold and italic spans become strong / em. */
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
  /** Copy text to the clipboard (core copyText where loaded) and toast. */
  function copyOut(text, msg) { const done = () => { if (typeof toast === "function") toast(msg || IT("copied", "Copied")); }; AFE.lastCopied = text; try { if (typeof copyText === "function") { copyText(text, msg || IT("copied", "Copied")); return; } navigator.clipboard.writeText(text).then(done, done); } catch (e) { done(); } }
  /** Count the words of plain text (Intl.Segmenter word segments where the browser has it, so CJK text counts too; else runs of non-space). */
  function countWords(text) {
    text = String(text || "").trim(); if (!text) return 0;
    try { if (typeof Intl !== "undefined" && Intl.Segmenter) { let n = 0; for (const s of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) if (s.isWordLike) n++; return n; } } catch (e) {}
    return text.split(/\s+/).filter(Boolean).length;
  }
  /** Word, character and reading-time counts of Markdown (markup stripped). */
  function stats(md) { const plain = String(md || "").replace(/```[\s\S]*?```/g, m => m.replace(/```\w*/g, "")).replace(/<[^>]+>/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#{1,6}|[-*+]|\d+[.)]|>|\[[ xX]\])\s+/gm, "").replace(/[*_~`=#>|]/g, "").replace(/@(date|remind)\(([^)]*)\)/g, "$2").replace(/\s\^[a-z0-9]{4,12}$/gm, ""); return { words: countWords(plain), chars: plain.replace(/\s+/g, " ").trim().length }; }
  /* block links: <app>?afeblock=<blockId>#task-<id> — the app's own #task-<id> deep link opens the item; AFE scrolls to the block */
  let pendingBlock = null;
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
  /* Table cells (from js/notes/editor-tables.js; AppFlowy row 16): column widths and simple blocks in cells. */
  // Storage (plain Markdown; also listed in js/notes/editor.js STORAGE FORMAT):
  //   <!-- trellis:table widths=160,0,90 -->     line right before a pipe table: column widths in px (0 = automatic).
  //                                              Other Markdown tools hide the comment and show an ordinary table.
  //   | - [ ] buy paint<br>- [x] tape |          cell lines are separated by <br>; a line starting "- " is a bullet,
  //                                              "- [ ] " / "- [x] " a to-do, "1. " a numbered item (GFM keeps <br> in cells).
  // The renderer above calls window.W9UTable (meta / cellHTML / cellMd / metaLine) while parsing and saving.
  const CL_RE = [["todo", /^[-*+] \[( |x|X)\] (.*)$/], ["ul", /^[-*+] (.*)$/], ["ol", /^(\d{1,4})[.)] (.*)$/]];
  const T9 = window.W9UTable = {
    meta(str) { const m = /\bwidths=([\d,\s]+)/.exec(String(str || "")); const widths = m ? m[1].split(",").map(x => Math.max(0, Math.min(2000, parseInt(x, 10) || 0))) : []; return widths.some(w => w > 0) ? { widths } : null; },
    metaLine(table) {
      const r = table && table.rows && table.rows[0]; if (!r) return "";
      const w = [...r.cells].map(c => Math.round(parseFloat(c.style.width) || 0)); return w.some(x => x > 0) ? `<!-- trellis:table widths=${w.join(",")} -->` : "";
    },
    cellHTML(c, mode, inl) {
      const lines = String(c || "").split(/<br\s*\/?>/i); const kindOf = ln => { for (const [k, re] of CL_RE) { const m = re.exec(ln); if (m) return [k, m]; } return null; };
      if (lines.length === 1 && !kindOf(lines[0])) return inl(c, mode);
      // wave 12 (AppFlowy row 16): a code block inside a cell — cell lines from "```lang" to "```"
      const out = [];
      for (let i = 0; i < lines.length; i++) {
        const f = /^```([\w+#.-]{0,30})\s*$/.exec(lines[i]);
        if (f) { let j = i + 1; while (j < lines.length && !/^```\s*$/.test(lines[j])) j++; out.push(`<pre class="afe-cl-code" data-k="code"${f[1] ? ` data-lang="${esc(f[1])}"` : ""} spellcheck="false"><code>${esc(lines.slice(i + 1, j).join("\n")) || (mode === "edit" ? "<br>" : "")}</code></pre>`); i = j; continue; }
        out.push(null, lines[i]);
      }
      if (out.some(x => x && x.startsWith && x.startsWith("<pre"))) {
        let h = ""; let prevBlock = true; const plain = [];
        for (let i = 0; i < out.length; i++) { if (out[i] === null) { plain.push(out[++i]); continue; } if (plain.length) { h += (prevBlock ? "" : "<br>") + T9.cellHTML(plain.join("<br>"), mode, inl); plain.length = 0; } h += out[i]; prevBlock = true; }
        if (plain.length) h += T9.cellHTML(plain.join("<br>"), mode, inl);
        return h;
      }
      return lines.map(ln => {
        const k = kindOf(ln); if (!k) return inl(ln, mode);
        const [kind, m] = k; const body = inl(kind === "todo" || kind === "ol" ? m[2] : m[1], mode);
        if (kind === "todo") return `<span class="afe-cl" data-k="todo"><input type="checkbox"${/x/i.test(m[1]) ? " checked" : ""}${mode === "edit" ? "" : " disabled"}>${body}</span>`;
        return `<span class="afe-cl" data-k="${kind}"${kind === "ol" ? ` data-n="${+m[1]}"` : ""}>${body}</span>`;
      }).join("<br>");
    },
    cellMd(cell, inlOf) {
      const lines = []; let run = [], afterBlock = false;
      const md = nodes => inlOf(nodes).replace(/\s*\n\s*/g, " ").trim();
      const flush = () => { lines.push({ t: md(run) }); run = []; };
      cell.childNodes.forEach(n => {
        if (n.nodeType === 1 && n.classList.contains("afe-ui")) return;
        if (n.nodeType === 1 && n.tagName === "BR") { if (afterBlock && !run.length) afterBlock = false; else flush(); return; }
        if (n.nodeType === 1 && n.tagName === "PRE") { // a code block in the cell (wave 12)
          if (run.length && md(run)) flush(); run = []; afterBlock = true;
          const code = n.innerText.replace(/\u200b/g, "").replace(/\n$/, "");
          lines.push({ k: "code", t: "```" + (n.dataset.lang || ""), code: code.split("\n").map(x => x.replace(/<br\s*\/?>/gi, "")) });
          return;
        }
        const isCl = n.nodeType === 1 && n.classList.contains("afe-cl"), isDiv = n.nodeType === 1 && /^(DIV|P)$/.test(n.tagName);
        if (isCl || isDiv) {
          if (run.length && md(run)) flush(); run = []; afterBlock = true;
          if (isCl) lines.push({ k: n.dataset.k, t: md([...n.childNodes].filter(x => x.nodeName !== "INPUT")), x: !!(n.querySelector("input") || {}).checked }); else lines.push({ t: md([...n.childNodes]) });
          return;
        }
        if (n.nodeType === 3 && !n.nodeValue.replace(/\u200b/g, "") && !run.length) return;
        run.push(n); afterBlock = false;
      });
      if (run.length) flush();
      // drop trailing empty lines
      while (lines.length && !lines[lines.length - 1].t && !lines[lines.length - 1].k) lines.pop();
      if (lines.length <= 1 && !(lines[0] && lines[0].k)) return lines.length ? lines[0].t : "";
      let n = 0; return lines.map(l => { if (l.k !== "ol") n = 0; return l.k === "code" ? [l.t].concat(l.code, ["```"]).join("<br>") : l.k === "todo" ? `- [${l.x ? "x" : " "}] ${l.t}` : l.k === "ul" ? `- ${l.t}` : l.k === "ol" ? `${++n}. ${l.t}` : l.t; }).join("<br>");
    },
  };
  /* The editing part (js/notes/editor.js, with js/notes/editor-tables.js the Lazy group "editor": always on, loaded on first
     use or when the browser is idle) reads these through AFE._k and adds mount, insertHTML, commit, replaceBlock, patch and
     liveApplied to AFE once it has loaded (callers check AFE.mount, or await Lazy.use("editor", …)). */
  const K = {
    $1, $all, AT_HOOKS, BLOCK_TAGS, CALLOUTS, COLORS, E, EXTRA_SLASH, IT, KEY_HOOKS, LINK_HOOKS, LIVE_HOOKS, MENU_HOOKS,
    PREVIEWS, STATES, ZW, addDays, atom, attData, blocksHTML, copyOut, dateLabel, embedHTML, emojiMatches, emptyP, figHTML,
    galleryHTML, held, highlight, hostOf, htmlToMd, inl, liveKeep, mathHTML, mdToHtml, parse, parseWhen, renderHTML,
    renderMermaid, runPreviews, sanitizeHTML, stats, textOf, todayStr, wantKatex,
    get pendingBlock() { return pendingBlock; }, set pendingBlock(v) { pendingBlock = v; }
  };
  const AFE = window.AFE = {
    parse, renderHTML, mdToHtml, htmlToMd: root => htmlToMd(root), toMarkdown: html => { const d = document.createElement("div"); d.innerHTML = html; return htmlToMd(d); },
    roundTrip: md => { const d = document.createElement("div"); d.innerHTML = mdToHtml(md); return htmlToMd(d); },
    stats, parseWhen, highlight, texToMathML, sanitizeHTML, fallbackRender,
    /** Render-cost limits for untrusted diagrams and formulas (red-team WEB-R3-01/02). */
    mermaidSize, mermaidTooBig, limits: { mermaid: MMD_MAX, mermaidHard: MMD_HARD, math: MATH_MAX, mathBudgetMs: MATH_BUDGET, katex: KATEX_OPTS },
    /** Other modules may add slash-menu items: {id, label (string|fn), keywords, icon, run(st), when?()} — e.g. "Sub-page" from
        pages.js; an item whose when() returns false (or throws) is left out of the menu. */
    registerSlash: item => { if (item && item.id && typeof item.run === "function" && !EXTRA_SLASH.some(x => x.id === item.id)) EXTRA_SLASH.push(item); },
    state: el => STATES.get(el), CDN, noCdn: false, COLORS,
    /* registries (header "REGISTRIES"); a registered fence or line block re-renders editors mounted after it */
    registerBlock: x => { if (x && x.id && x.render instanceof Function && (x.line || x.fence) && !EXT_BLOCKS.some(y => y.id === x.id)) EXT_BLOCKS.push(x); },
    registerPreview: (lang, fn) => { if (lang && fn instanceof Function) { PREVIEWS[lang] = fn; if (!LANGS.includes(lang)) LANGS.push(lang); } },
    registerKey: fn => { if (fn instanceof Function) KEY_HOOKS.push(fn); },
    /** "@" menu items before the dates: fn(query) → [{icon, label, hint?, run()}] (js/spaces/collab.js) */
    registerAt: fn => AT_HOOKS.push(fn),
    registerBlockLink: fn => { if (fn instanceof Function) LINK_HOOKS.push(fn); },
    registerBlockMenu: fn => { if (fn instanceof Function) MENU_HOOKS.push(fn); },
    runPreviews: root => runPreviews(root || document, "view"),
    blockMd: el => { const d = document.createElement("div"); d.appendChild(el.cloneNode(true)); return htmlToMd(d); },
    /** Live co-editing (step S7, js/spaces/live-edit.js): hooks {change(st), keep(topLevelNode)}; liveApplied(st) (added by
        js/notes/editor.js) after a remote edit of a block's text: the undo baseline moves on (an undo does not take back another
        person's typing) and the editor saves as after any change. */
    registerLive: h => { if (h && (h.change instanceof Function || h.keep instanceof Function) && !LIVE_HOOKS.includes(h)) LIVE_HOOKS.push(h); }
    /* added by js/notes/editor.js: mount(host, opts) → API; insertHTML(st, html); commit(st) records an outside DOM change (undo
       step + save, e.g. table column resize in js/notes/editor-tables.js); replaceBlock(st, el, md) undo-able replacement of a
       top-level block by Markdown; patch(st, md) shows Markdown in an open editor block by block, keeping the caret
       (js/sync/edit-merge.js); liveApplied(st) */
  };
  Object.defineProperty(AFE, "_k", { value: K });
  Lazy.group("editor", { files: ["js/notes/editor.js", "js/notes/editor-tables.js", "js/notes/pages-view.js", "js/notes/wikilinks.js", "js/notes/zettel-note-tools.js", "js/notes/docs-blocksel.js", "js/notes/docs-views.js", "js/notes/docs-code-blocks.js"], eager: "idle", kb: 221, area: "notes" });
  /* Editor pop-ups survive a pending save (AppFlowy bug 5; from js/notes/editor-tables.js) */
  // Clicking a non-text control inside the block editor (the callout icon, a table grip, a pop-up button) moves focus off the
  // contenteditable, so a save landing right after the last keystroke re-rendered the drawer / page and closed the pop-up.
  // Focus anywhere inside an editable editor (or one of its open pop-ups) now counts as typing.
  TYPING_TARGETS.push(el => {
    try { const ae = document.activeElement; if (!ae || !el || !el.contains(ae) || ae === el) return false; const w = ae.closest(".afe-wrap, .ux-rt-wrap"); if (w && !w.classList.contains("afe-ro") && w.querySelector('[contenteditable="true"]')) return true; if (ae.closest(".afe-pop")) return true; } catch (e) {}
    return false;
  });
  // before js/tasks/checklist.js's DRAWER_BEFORE entry (pushed later, run first: this wrapper was the outer one)
  DRAWER_BEFORE.push(() => {
    if (pendingBlock && S.openId && (pendingBlock.task === S.openId || (!pendingBlock.task && S.tasks[S.openId] && new RegExp("\\^" + String(pendingBlock.bid).replace(/[^A-Za-z0-9-]/g, "") + "\\b").test(S.tasks[S.openId].notes || "")))) { pendingBlock.task = S.openId; (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "rich"; }
  });
  /** DRAWER_AFTER: the task drawer's rich notes (#ux-rich) become a block editor (attachDrawer of js/notes/editor.js). Before the
   *  editing part has loaded, the notes are drawn at once with this renderer (in the same task as the drawer, so remote images
   *  of imported text stay held as before: RTC.holdHTML) and the editor takes over once the group has loaded. */
  function drawerNotes() {
    if (K.attachDrawer) { K.attachDrawer(); return; }
    const ed = $1("#drawer #ux-rich"), t = ed && S.tasks[S.openId]; if (!t || ed.hasAttribute("data-afe")) return;
    ed.innerHTML = window.RTC ? RTC.holdHTML(t, mdToHtml(t.notes || "")) : mdToHtml(t.notes || "");
    Lazy.use("editor", () => K.attachDrawer && K.attachDrawer());
  }
  DRAWER_AFTER.push(() => drawerNotes());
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
  /* table cell lists (window.W9UTable) */
  .afe-cl[data-k="ul"]::before{content:"•";margin-inline-end:6px;color:var(--muted)}
  .afe-cl[data-k="ol"]::before{content:attr(data-n) ".";margin-inline-end:6px;color:var(--muted);font-variant-numeric:tabular-nums}
  .afe-cl[data-k="todo"] > input{margin:0 6px 0 0;vertical-align:-2px;accent-color:var(--accent)}
  `);
})();
