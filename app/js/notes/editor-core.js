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
 * Loads at start-up. Tests: test/block-editor.smoke.js, test/page-tree.smoke.js, test/docs-editor.smoke.js,
 * test/docs-embeds.smoke.js, test/wave10-ui.smoke.js, test/wave11-notes.smoke.js, test/ui-extra.smoke.js. */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const IT = LXP("afe.");
  const E = esc; // core.js (a start-up script, like LXP and $ above)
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
    mermaid: "https://cdn.jsdelivr.net/npm/mermaid@10.9.8/dist/mermaid.min.js" // the npm file itself (scripts/build-web.js VENDOR)
  };
  /* rtc (SUP-03 / SUP-06): SHA-384 of the exact pinned files (SRI); a file that doesn't match is refused by the browser and
     the feature falls back (built-in MathML, "diagram preview unavailable"). */
  const SRI = {
    katex: "sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8",
    katexCss: "sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV",
    mermaid: "sha384-N3QqR/7q+xm3BGX+CBbNI8AUmRRqcsDzToy+0z1NLDI0QmTKW8zvwLvqulJgk3dP"
  };

  /* registries (see the header) */
  const EXT_BLOCKS = []; const INL_EXT = []; const PREVIEWS = {}; const KEY_HOOKS = []; const LINK_HOOKS = []; const MENU_HOOKS = [];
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
     URL SAFETY AND ATTACHMENTS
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
     INLINE MARKDOWN → HTML  (mode "edit" = editor DOM, "view" = read-only/preview)
     ====================================================================== */
  const MATH_INL = /(^|[^\\$\w])\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/g;
  const DATE_RE = /@(date|remind)\((\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\)/g;
  function atom(md, cls, html, extra) { return `<span class="afe-atom ${cls}" contenteditable="false" data-md="${E(md)}"${extra || ""}>${html}</span>`; }
  /** A date chip's label in the interface language (Today / Tomorrow / weekday / date, plus the time when given). @param {string} d YYYY-MM-DD @param {string} [tm] HH:MM */
  function dateLabel(d, tm) {
    const dt = new Date(d + "T" + (tm || "12:00")); if (isNaN(dt)) return d;
    let lang = "en"; try { lang = document.documentElement.lang || navigator.language || "en"; } catch (e) { /* no document here (tests): English */ }
    const o = { weekday: "short", month: "short", day: "numeric" }; if (d.slice(0, 4) !== String(todayStr()).slice(0, 4)) o.year = "numeric";
    let s; try { s = dt.toLocaleDateString(lang, o); } catch (e) { s = d; }
    return tm ? s + " " + tm : s;
  }
  /** Inline Markdown → HTML for one line (bold, italic, code, links, mentions, dates, math, colours, footnotes, wiki links, inline extensions), escaping everything else; mode "edit" adds the atoms the editor needs to round-trip. */
  function inl(src, mode) {
    let s = String(src == null ? "" : src).replace(ZW, "");
    const keep = []; const K = h => { keep.push(h); return "\u0002" + (keep.length - 1) + "\u0003"; };
    // A value bound for an attribute (href, src, title, alt) carries no placeholder: one restored inside a quoted attribute
    // closed it and gave the tag attributes of the writer's choosing (data-act, style). Its kept fragment goes back as text.
    const unK = v => (v == null ? v : String(v).replace(/\u0002(\d+)\u0003/g, (m, n) => String(keep[+n] || "").split(/<(?<!<[^>]*?<)[^>]*>/).join("").replace(/&(lt|gt|quot|#39|amp);/g, (e, k) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" })[k])).replace(/[\u0002\u0003]/g, ""));
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!$|=~<>])/g, (m, c) => K(E(c)));
    s = s.replace(/(`{1,9})([^`\n]|[^`\n][\s\S]{0,4000}?[^`\n])\1(?!`)/g, (m, f, c) => K(`<code>${E(c)}</code>`));
    s = s.replace(MATH_INL, (m, p, tex) => p + K(atom("$" + tex + "$", "afe-imath", mathHTML(tex, false))));
    s = s.replace(DATE_RE, (m, kind, d, tm) => K(atom(m, "afe-date" + (kind === "remind" ? " afe-remind" : ""), (kind === "remind" ? "⏰ " : "📅 ") + E(dateLabel(d, tm)), ` data-date="${d}"${tm ? ` data-time="${tm}"` : ""}`)));
    INL_EXT.forEach(x => { s = s.replace(x.re, (...a) => K(mode === "edit" ? atom(a[0], x.cls, x.html(a, E), x.extra) : `<span class="${x.cls}">${x.html(a, E)}</span>`)); }); // registerInline
    s = s.replace(/\[\[file:([A-Za-z0-9_-]+)(?:#page=(\d{1,5}))?(?:\|([^\]\n]+))?\]\]/gi, (m, id, pg, label) => { const l = "📎 " + E(label || id), r = E(id) + (pg ? "@" + pg : ""); return K(mode === "edit" ? atom(m, "afe-tlink", l, ` data-act="nav" data-route="file-${r}"`) : `<a href="#" class="md-link" data-act="nav" data-route="file-${r}">${l}</a>`); }); // a file object, or with #page=n a page of a PDF (js/objects/files.js)
    s = s.replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]\n]+))?\]\]/gi, (m, kind, id, label) => {
      const o = typeof S !== "undefined" ? (kind.toLowerCase() === "task" ? S.tasks[id] : S.projects[id]) : null; const lbl = label || (o && (o.title || o.name)) || id;
      if (mode === "edit") return K(atom(m, "afe-tlink", E(lbl)));
      return K(kind.toLowerCase() === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${E(id)}">${E(lbl)}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${E(id)}">${E(lbl)}</a>`);
    });
    s = s.replace(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"\n]*)")?\)/g, (m, alt, src, title) => { alt = unK(alt); src = unK(src); title = unK(title); const r = srcOf(src); if (!r) return m; const im = parseImgAlt(alt); return K(`<img src="${E(r)}" alt="${E(im.cap)}"${src.startsWith("attachment:") ? ` data-att="${E(src.slice(11))}"` : ""}${im.w ? ` data-w="${E(im.w)}" style="width:${E(cssW(im.w))}"` : ""}>`); });
    s = s.replace(/\[(?<!\[[^\]\n]*?\[)([^\]\n]+)\]\(([^)\s]+)(?:\s+"([^"\n]*)")?\)/g, (m, txt, href, title) => {
      // the link's text stays in the line (formatted with the rest, its placeholders restored at the end): a second inl() on it
      // read this call's placeholder numbers against its own empty list and drew code in a link as "undefined"
      href = unK(href); title = unK(title);
      if (!safeHref(href)) return K(E(txt));
      const real = href.startsWith("attachment:") ? srcOf(href) || "#" : href;
      if (title === "mention") return K(`<a href="${E(real)}" class="afe-mention" title="mention" data-href="${E(href)}"${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}><span class="afe-fav" aria-hidden="true">${E((hostOf(href) || "?").slice(0, 1).toUpperCase())}</span>`) + txt + K("</a>");
      return K(`<a href="${E(real)}"${href !== real ? ` data-href="${E(href)}"` : ""}${title ? ` title="${E(title)}"` : ""}${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}>`) + txt + K("</a>");
    });
    s = s.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)\u0002]+[^\s<).,;:!?\u0002])/g, (m, p, u) => p + K(`<a href="${E(u)}"${mode === "view" ? ' target="_blank" rel="noopener noreferrer"' : ""}>${E(u)}</a>`));
    let h = E(s);
    /* the few inline HTML tags Trellis writes */
    for (let i = 0; i < 3; i++) {
      h = h.replace(/&lt;u&gt;(?<!&lt;u&gt;(?:(?!&lt;\/u&gt;)[\s\S])*?&lt;u&gt;)([\s\S]*?)&lt;\/u&gt;/g, "<u>$1</u>");
      h = h.replace(/&lt;span class=&quot;afe-c-([a-z]+)&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g, (m, c, x) => (COLORS.includes(c) ? `<span class="afe-c-${c}">${x}</span>` : m));
      h = h.replace(/&lt;mark class=&quot;afe-bg-([a-z]+)&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/g, (m, c, x) => (COLORS.includes(c) ? `<mark class="afe-bg-${c}">${x}</mark>` : m));
      h = h.replace(/&lt;(sub|sup|kbd)&gt;([\s\S]*?)&lt;\/\1&gt;/g, "<$1>$2</$1>");
    }
    h = h.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w_])__(?=\S)([\s\S]*?\S)__(?![\w])/g, "$1<strong>$2</strong>");
    h = h.replace(/(^|[^\\*])\*(?=[^\s*])([^*\n]*?[^\s*\\])\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^\\*])\*([^\s*])\*(?!\*)/g, "$1<em>$2</em>");
    h = h.replace(/(^|[^\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w])/g, "$1<em>$2</em>");
    h = h.replace(/~~(?=\S)([\s\S]{0,4000}?\S)~~/g, "<del>$1</del>").replace(/==(?=[^\s=])([^=\n]*?[^\s=])==/g, "<mark>$1</mark>");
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
     MATH (KaTeX from cdnjs when it loads; otherwise a built-in TeX → MathML subset that Chrome/Firefox/Safari render)
     ====================================================================== */
  const loaders = {};
  /** Load a script from the CDN once per key (vendored first where the build has it); resolves true or false, never rejects.
   *  A CDN load needs its SRI pin. */
  function loadScript(key, url) {
    if (loaders[key]) return loaders[key];
    loaders[key] = new Promise(res => {
      try { const s = document.createElement("script"); if (SRI[key]) { s.integrity = SRI[key]; s.crossOrigin = "anonymous"; } else if (/^https?:/i.test(url)) { res(false); return; } s.src = url; s.async = true; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); setTimeout(() => res(false), 15000); } catch (e) { res(false); }
    });
    return loaders[key];
  }
  const texOf = el => el.dataset.tex || (el.dataset.md || "").replace(/^\$+|(?<!\$)\$+$/g, "");
  /** Load KaTeX on first use (not with AFE.noCdn) and re-render the math already on screen with it. */
  function wantKatex() {
    if (window.katex || AFE.noCdn) return;
    loadScript("katex", CDN.katex).then(ok => {
      if (!ok || !window.katex) return;
      try { if (!$1('link[data-afe="katex"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.integrity = SRI.katexCss; l.crossOrigin = "anonymous"; l.href = CDN.katexCss; l.dataset.afe = "katex"; document.head.appendChild(l); } } catch (e) { /* without the style sheet the formula is plain */ }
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
        try { return window.katex.renderToString(tex, Object.assign({ displayMode: !!block }, KATEX_OPTS)); } catch (e) { /* not valid TeX: shown as text below */ }
        finally { katexSpent += Date.now() - t0; if (!katexReset) { katexReset = true; setTimeout(() => { katexSpent = 0; katexReset = false; }, 0); } }
      }
    }
    else wantKatex();
    try { return texToMathML(tex, block); } catch (e) { return `<code>${E(tex)}</code>`; }
  }

  /* ======================================================================
     CODE HIGHLIGHTING (small built-in tokenizer) AND MERMAID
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
  /** Render a ```mermaid block into el: a blocked library is answered here; js/notes/mermaid-render.js (loaded on the first
   *  diagram; it also holds the size estimate, AFE.mermaidSize / mermaidTooBig) answers an over-limit diagram and draws the
   *  rest, when it scrolls into view, sanitising the SVG before inserting it. */
  function renderMermaid(el, code, force) {
    if (!el) return;
    code = String(code || "");
    const fail = () => { el.innerHTML = `<span class="muted">${E(IT("mermaidOff", "Diagram preview needs the Mermaid library, which could not be loaded here. The diagram source is kept."))}</span>`; el.dataset.state = "off"; };
    const have = window.mermaid && typeof window.mermaid.render === "function";
    if (!have && AFE.noCdn) { el._afeJob = null; fail(); return; }
    if (!have || el.dataset.state === "big") el.innerHTML = `<span class="muted">${E(IT("mermaidLoading", "Loading diagram preview…"))}</span>`;
    const tok = el._afeJob = {};
    lzJS("notes/mermaid-render").then(() => { if (el._afeJob === tok) AFE.mermaidRun(el, code, force); }, fail);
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
     BLOCK PARSER (Markdown → block list)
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
  /* One reader per kind of block: (lines, i, b) → [block, the line after it], or null when line i starts another kind. */
  /** The lines from j up to the first that matches end → {body, j: where that is (b: nowhere)}. */
  function until(L, j, b, end) { const body = []; while (j < b && !end.test(L[j])) body.push(L[j++]); return { body, j }; }
  /** A code fence, or the block of the extension that owns its language. */
  function readCode(L, i, b) {
    const m = /^\s*(`{3,}|~{3,})\s*(?!\s)([\w+#.-]*)\s*$/.exec(L[i]); if (!m) return null;
    const f = m[1], lang = (m[2] || "").toLowerCase(), { body, j } = until(L, i + 1, b, new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$"));
    const next = Math.min(j + 1, b), fx = extFence(lang);
    return [fx ? { t: "ext", id: fx.id, md: L.slice(i, next).join("\n") } : { t: "code", lang, text: body.join("\n") }, next];
  }
  /** $$ … $$ on one line or several; without its end it is text. */
  function readMath(L, i, b) {
    const ln = L[i], m = /^\s*\$\$(.*?)\$\$\s*$/.exec(ln);
    if (m && m[1].trim()) return [{ t: "math", tex: m[1].trim() }, i + 1];
    if (!/^\s*\$\$\s*$/.test(ln) && !/^\s*\$\$[^$]/.test(ln)) return null;
    const { body, j } = until(L, i + 1, b, /\$\$\s*$/); if (j >= b) return null;
    const first = ln.replace(/^\s*\$\$/, ""), last = L[j].replace(/\$\$\s*$/, ""); if (first.trim()) body.unshift(first); if (last.trim()) body.push(last);
    return [{ t: "math", tex: body.join("\n").trim() }, j + 1];
  }
  /** Where the ::: block opened at i with n colons ends (b: it does not). */
  function colonsEnd(L, i, b, n) {
    let j = i + 1, depth = 0;
    for (; j < b; j++) { const m = /^(:{3,})\s*(?!\s)([a-z]*)\s*$/i.exec(L[j]); if (!m || m[1].length !== n) continue; if (m[2]) depth++; else if (depth) depth--; else break; }
    return j;
  }
  /** :::: columns, ::: column and ::: gallery. */
  function readColons(L, i, b) {
    const m = /^(:{3,})\s*(columns?|gallery)\s*$/i.exec(L[i]); if (!m) return null;
    const kind = m[2].toLowerCase(), j = colonsEnd(L, i, b, m[1].length), next = Math.min(j + 1, b);
    if (kind === "gallery") { const imgs = []; for (let k = i + 1; k < j; k++) L[k].replace(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\(([^)\s]+)\)/g, (x, alt, src) => { imgs.push({ alt, src }); return x; }); return [{ t: "gallery", imgs }, next]; }
    const blocks = parseLines(L, i + 1, j); if (kind === "column") return [{ t: "column", blocks }, next];
    const cols = blocks.filter(x => x.t === "column").map(x => x.blocks); return [{ t: "cols", cols: cols.length ? cols : [blocks] }, next];
  }
  /** A toggle, <details>, on one line or several. */
  function readToggle(L, i, b) {
    const ln = L[i]; if (!/^\s*<details\b/i.test(ln)) return null;
    const one = /^\s*<details(\s+open)?\s*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>\s*$/i.exec(ln); if (one) return [toggleBlk(!!one[1], one[2], parse(one[3])), i + 1];
    let j = i + 1, depth = 0, m = /<summary>(?<!<summary>(?:(?!<\/summary>)[\s\S])*?<summary>)([\s\S]*?)<\/summary>/i.exec(ln);
    if (!m && j < b && (m = /^\s*<summary>([\s\S]*?)<\/summary>\s*$/i.exec(L[j]))) j++;
    const start = j;
    for (; j < b; j++) { if (/^\s*<details\b/i.test(L[j])) depth++; else if (/^\s*<\/details>\s*$/i.test(L[j])) { if (depth) depth--; else break; } }
    return [toggleBlk(/\bopen\b/i.test(ln), m ? m[1] : "", parseLines(L, start, j)), Math.min(j + 1, b)];
  }
  /** A rule: "* * *" (dots), or three or more -, * or _. */
  function readRule(L, i) {
    if (/^\s{0,3}\*\s\*\s\*\s*$/.test(L[i])) return [{ t: "hr", dots: true }, i + 1];
    return /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(L[i]) ? [{ t: "hr" }, i + 1] : null;
  }
  /** "# …" to "###### …", with the block's own settings after it and closing # signs dropped. */
  function readHeading(L, i) { const m = /^(#{1,6})\s+(\S.*|)$/.exec(L[i]); return m && [{ t: "h", level: m[1].length, ...stripMeta(m[2].replace(/(?<!\s)\s+#+\s*$/, "")) }, i + 1]; }
  /** A pipe table, with its extras line (TMETA_RE) above it or not. */
  function readTable(L, i, b) {
    const tmeta = TMETA_RE.exec(L[i]), h = tmeta && i + 2 < b && L[i + 1].includes("|") && SEP_RE.test(L[i + 2]) ? i + 1 : i;
    if (!(L[h].includes("|") && h + 1 < b && SEP_RE.test(L[h + 1]))) return null;
    const head = splitRow(L[h]), meta = h > i && TBL() ? TBL().meta(tmeta[1]) : null, align = splitRow(L[h + 1]).map(c => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : /^:-/.test(c) ? "left" : ""));
    let j = h + 2; const rows = []; while (j < b && L[j].includes("|") && L[j].trim()) rows.push(splitRow(L[j++]));
    const noHead = head.every(c => !c) && rows.length > 0;
    return [{ t: "table", head: noHead ? rows[0].map(() => "") : head, rows, align, noHead, meta }, j];
  }
  /** > lines: a quote, or a callout when they start with [!kind] (an emoji after it is the callout's own). */
  function readQuote(L, i, b) {
    let j = i; const body = []; while (j < b && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, ""));
    if (j === i) return null;
    const cm = /^\[!(note|tip|important|warning|caution|info|success|danger|question)\][+-]?\s*(\S.*|)$/i.exec(body[0] || ""); if (!cm) return [{ t: "quote", blocks: parse(body.join("\n")) }, j];
    const kind0 = cm[1].toLowerCase(), kind = { info: "note", success: "tip", danger: "caution", question: "important" }[kind0] || kind0;
    let rest = cm[2].trim(), emoji = CALLOUTS[kind]; const em = /^(\p{Extended_Pictographic}(?:️|\u200d\p{Extended_Pictographic})*)(?!️|\u200d\p{Extended_Pictographic})\s*(?!\s)(.*)$/u.exec(rest);
    if (em) { emoji = em[1]; rest = em[2]; }
    return [{ t: "callout", kind, emoji, blocks: parse((rest ? [rest] : []).concat(body.slice(1)).join("\n")) }, j];
  }
  const readList = (L, i, b) => (LIST_RE.test(L[i]) ? parseList(L, i, b) : null);
  /** A line an extension, a file embed or an image with options takes for itself. */
  function readLine(L, i) {
    const ln = L[i], xl = extLine(ln); if (xl) return [{ t: "ext", id: xl.x.id, md: ln.trim(), m: xl.m }, i + 1];
    let m = EMBED_RE.exec(ln); if (m) return [{ t: "embed", kind: m[3], name: m[1], src: m[2] }, i + 1];
    m = IMGLINE_RE.exec(ln); if (!m || !(m[1].includes("|") || m[3])) return null;
    const im = parseImgAlt(m[1]); return [{ t: "img", cap: im.cap || m[3] || "", w: im.w, align: im.align, src: m[2] }, i + 1];
  }
  /** Anything else: the lines up to a blank one or the start of another block. */
  function readText(L, i, b) { const para = [L[i]]; let j = i + 1; while (j < b && L[j].trim() && !isStart(L, j)) para.push(L[j++]); return [{ t: "p", ...stripMeta(para.join("\n")) }, j]; }
  const READERS = [readCode, readMath, readColons, readToggle, readRule, readHeading, readTable, readQuote, readList, readLine, readText]; // in the order they are tried
  /** Markdown lines [a, b) → top-level blocks [{t, a, b, …}] (paragraphs, headings, lists, code, math, quotes, callouts, toggles, columns, tables, media, extensions); the block editor's parser (AFE.parse). */
  function parseLines(L, a, b) {
    const out = []; let i = a;
    while (i < b) {
      if (!L[i].trim()) { i++; continue; }
      let r; for (const read of READERS) if ((r = read(L, i, b))) break;
      const [blk, next] = r; blk.a = i; blk.b = next; out.push(blk); i = next;
    }
    return out;
  }
  /** A toggle block record from a <details> summary (a summary written as <hN> becomes a toggle heading). */
  function toggleBlk(open, summary, blocks) {
    let level = 0; let text = String(summary || "").trim(); const hm = /^<h([1-3])>([\s\S]*?)<\/h\1>$/i.exec(text); if (hm) { level = +hm[1]; text = hm[2]; }
    return { t: "toggle", open, level, summary: text, blocks };
  }
  /** Parse a (nested) list starting at line i → [block, next line]: bullets, numbers and to-dos with their indentation and child lists. */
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
    return [{ t: "list", items: root.children }, j];
  }

  /* ======================================================================
     BLOCKS → HTML (edit DOM or read-only view)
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
  /** The blocks inside a container block; while editing an empty one holds an empty paragraph. */
  const bodyHTML = (blocks, mode) => blocksHTML(blocks, mode) || (mode === "edit" ? emptyP() : "");
  /** An inline text; while editing an empty one holds a <br>. */
  const inlOrBr = (text, mode) => inl(text, mode) || (mode === "edit" ? "<br>" : "");
  /** A callout: its icon (the button of the icon menu in the editor) and its blocks. */
  function calloutHTML(b, mode) {
    const menu = mode === "edit" ? ` contenteditable="false" data-afe-cmd="co-menu" role="button" tabindex="-1" aria-label="${E(IT("calloutIcon", "Callout icon and colour"))}"` : "";
    return `<div class="afe-callout" data-kind="${E(b.kind)}" data-emoji="${E(b.emoji)}"><span class="afe-co-ic"${menu}>${E(b.emoji)}</span><div class="afe-co-body">${bodyHTML(b.blocks, mode)}</div></div>`;
  }
  /** A toggle: its summary line and the blocks it folds away. */
  function toggleHTML(b, mode) {
    const flip = mode === "edit" ? `<span class="afe-tw" contenteditable="false" data-afe-cmd="tg-flip" role="button" tabindex="-1" aria-label="${E(IT("toggleOpen", "Show or hide"))}"></span>` : "";
    return `<details class="afe-toggle"${b.level ? ` data-h="${b.level}"` : ""}${b.open || mode === "edit" && !b.blocks.length ? " open" : ""}><summary>${flip}<span class="afe-sum">${inlOrBr(b.summary, mode)}</span></summary><div class="afe-tg-body">${bodyHTML(b.blocks, mode)}</div></details>`;
  }
  /** A code block: its toolbar, the highlighted code and, for Mermaid and the preview languages, a box for the picture. */
  function codeHTML(b, mode) {
    const lang = LANG_ALIAS[b.lang] || b.lang, edit = mode === "edit";
    const pre = `<pre spellcheck="false"><code${lang ? ` class="language-${E(lang)}"` : ""}>${highlight(b.text, lang)}${edit && !b.text ? "<br>" : ""}</code></pre>`;
    const toolbar = edit ? codeBar(lang) : `<div class="afe-code-bar"><span class="afe-code-l">${E(b.lang || IT("plainText", "Plain text"))}</span><button type="button" class="afe-code-copy">${E(IT("copy", "Copy"))}</button></div>`;
    const box = lang === "mermaid" ? 'class="afe-mermaid"' : PREVIEWS[lang] ? `class="afe-pv afe-ui-pv" data-pv="${E(lang)}"` : "";
    return `<div class="afe-code" data-lang="${E(b.lang)}">${toolbar}${pre}${box && `<div ${box}${edit ? ' contenteditable="false"' : ""} data-src="${E(b.text)}"></div>`}</div>`;
  }
  /** One table cell: its text after the comments for its colour and its span (columns x rows; 0x0: a cell another one covers, js/notes/editor-tables.js). */
  function cellHTML(tag, c, style, mode) {
    const g = /^<!-- bg:([a-z]+) -->\s*/.exec(c); if (g) c = c.slice(g[0].length);
    const s = /^<!-- span:(\d)x(\d) -->\s*/.exec(c); if (s) c = c.slice(s[0].length);
    const span = s ? +s[1] ? ` colspan="${s[1]}" rowspan="${s[2]}"` : " hidden" : "";
    return `<${tag}${g && COLORS.includes(g[1]) ? ` class="afe-bg-${g[1]}"` : ""}${span}${style ? ` style="${style}"` : ""}>${(TBL() ? TBL().cellHTML(c, mode, inl) : inl(c, mode)) || (mode === "edit" ? "<br>" : "")}</${tag}>`;
  }
  /** A table: each column's alignment on its cells, its width on the cells of the first row. */
  function tableHTML(b, mode) {
    const wd = (b.meta && b.meta.widths) || [], al = b.align || [];
    const style = (k, first) => (al[k] ? `text-align:${al[k]};` : "") + (first && wd[k] > 0 ? `width:${wd[k]}px;min-width:${wd[k]}px;` : "");
    const row = (tag, cells, first) => `<tr>${b.head.map((_, k) => cellHTML(tag, cells[k] || "", style(k, first), mode)).join("")}</tr>`;
    const attrs = (b.noHead ? " afe-nohead" : "") + '"' + (b.meta && b.meta.opts ? ` data-opts="${b.meta.opts}"` : "") + (al.some(Boolean) ? ` data-align="${E(al.join(","))}"` : "");
    return `<table class="ux-table${attrs}>${b.noHead ? "" : `<thead>${row("th", b.head, true)}</thead>`}<tbody>${b.rows.map((r, ri) => row("td", r, b.noHead && !ri)).join("")}</tbody></table>`;
  }
  /** The HTML of each kind of block. */
  const BLOCK_HTML = {
    p: (b, mode) => `<p${dirAttr(b.dir, mode === "edit")}${alAttr(b.align)}${bidAttr(b.bid)}>${inlOrBr(b.text, mode)}</p>`,
    h: (b, mode) => `<h${b.level}${dirAttr(b.dir)}${alAttr(b.align)}${bidAttr(b.bid)}>${inl(b.text, mode)}</h${b.level}>`,
    hr: b => (b.dots ? '<hr class="afe-dots">' : "<hr>"),
    list: (b, mode) => itemsHTML(b.items, mode),
    quote: (b, mode) => `<blockquote>${bodyHTML(b.blocks, mode)}</blockquote>`,
    callout: calloutHTML, toggle: toggleHTML, code: codeHTML, table: tableHTML, img: figHTML, gallery: galleryHTML, embed: embedHTML, ext: extHTML,
    math: (b, mode) => `<div class="afe-math" data-tex="${E(b.tex)}"${mode === "edit" ? ` contenteditable="false" data-afe-cmd="math-edit" tabindex="-1" title="${E(IT("mathEdit", "Click to edit the formula"))}"` : ""}>${mathHTML(b.tex, true)}</div>`,
    cols: (b, mode) => `<div class="afe-cols" data-n="${b.cols.length}">${b.cols.map(c => `<div class="afe-col">${bodyHTML(c, mode)}</div>`).join("")}</div>`,
    column: (b, mode) => blocksHTML(b.blocks, mode),
  };
  /** Parsed blocks → HTML for the editor (mode "edit") or for reading ("view"); every block kind, extension blocks and block metadata (id, direction, alignment). */
  function blocksHTML(blocks, mode) { return blocks.map(b => (BLOCK_HTML[b.t] ? BLOCK_HTML[b.t](b, mode) : "")).join(""); }
  // every render holds remote images where the user's content rules say so (a space workspace: js/security/client-hardening.js
  // RTC.holdHTML) and loads the rest without a referrer, so no caller (transclusion, whiteboard, history, export) can skip it
  const hold = h => window.RTC ? RTC.holdHTML(0, h) : h;
  const mdToHtml = md => hold(blocksHTML(parse(md), "edit")) || emptyP();
  const held = (st, h) => (window.RTC && st && st.opts.task ? RTC.holdHTML(S.tasks[st.opts.task], h) : window.RTC && st && st.opts.hold ? RTC.holdHTML(st.opts.hold(), h) : h); // opts.hold(): a page (js/notes/pages.js)
  const renderHTML = md => hold(blocksHTML(parse(md), "view"));

  /* ======================================================================
     EDITOR DOM → MARKDOWN
     ====================================================================== */
  const colorOf = (el, pre) => { const m = new RegExp("\\b" + pre + "(" + COLORS.join("|") + ")\\b").exec(el.className || ""); return m ? m[1] : ""; };
  /** Put marks around an inner text, outside the spaces at its ends; an empty one gets none. */
  function wrapMd(inner, open, close = open) { const t = inner.trim(); return t ? inner.match(/^\s*/)[0] + open + t + close + inner.match(/(?<!\s)\s*$/)[0] : inner; }
  const markMd = open => (n, inner) => wrapMd(inner, open);
  const tagMd = (n, inner) => { const t = n.tagName.toLowerCase(); return wrapMd(inner, `<${t}>`, `</${t}>`); };
  const highlightMd = (c, inner) => wrapMd(inner, `<mark class="afe-bg-${c}">`, "</mark>");
  /** A coloured or highlighted span; any other span is its text. */
  function spanMd(n, inner) {
    const c = colorOf(n, "afe-c-"), g = colorOf(n, "afe-bg-");
    return c ? wrapMd(inner, `<span class="afe-c-${c}">`, "</span>") : g ? highlightMd(g, inner) : inner;
  }
  /** An attachment or a web / data: image as Markdown; "" for any other address. */
  function imgMd(n) {
    const id = n.getAttribute("data-att"), src = n.getAttribute("src") || n.dataset.src || "", alt = imgAlt(n.getAttribute(n.dataset.src ? "data-alt" : "alt") || "", n.dataset.w || "");
    return id ? `![${alt}](attachment:${id})` : /^https?:\/\//i.test(src) || /^data:image\//i.test(src) ? `![${alt}](${src})` : "";
  }
  /** A link: mentions without their icon, file cards with their kind, a bare address when that is the text, the text alone when the address is not safe. */
  function linkMd(n, inner) {
    const href = n.getAttribute("data-href") || n.getAttribute("href") || "", title = n.getAttribute("title") || "";
    if (!safeHref(href)) return inner;
    if (title === "mention") { const tx = [...n.childNodes].filter(c => !(c.classList && c.classList.contains("afe-fav"))).map(c => (c.nodeType === 3 ? c.nodeValue : inlMd(c))).join("").trim(); return `[${tx || hostOf(href)}](${href} "mention")`; }
    const txt = (n.classList.contains("afe-mention") ? inner.replace(/^\S\s*/, "") : inner).trim();
    return !txt || txt === href ? href : `[${txt}](${href}${/^(card|file|video|audio|pdf)$/.test(title) ? ` "${title}"` : ""})`;
  }
  /** What a line-level element in the text leaves: its text on a line of its own, a cell's with a space after it. */
  const boxMd = (tag, inner) => (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|SECTION|ARTICLE|HEADER|FOOTER|TR)$/.test(tag) ? "\n" + inner + "\n" : tag === "TD" || tag === "TH" ? inner + " " : inner);
  /** Inline elements by tag: (element, the Markdown of what is in it) → Markdown. */
  const INLINE_MD = {
    __proto__: null, STRONG: markMd("**"), B: markMd("**"), EM: markMd("*"), I: markMd("*"), S: markMd("~~"), DEL: markMd("~~"), STRIKE: markMd("~~"),
    U: (n, inner) => wrapMd(inner, "<u>", "</u>"), INS: (n, inner) => wrapMd(inner, "<u>", "</u>"), SUB: tagMd, SUP: tagMd, KBD: tagMd,
    CODE: n => { const t = n.textContent.replace(ZW, ""); return t ? (t.includes("`") ? "`` " + t + " ``" : "`" + t + "`") : ""; },
    MARK: (n, inner) => { const c = colorOf(n, "afe-bg-"); return c ? highlightMd(c, inner) : wrapMd(inner, "=="); },
    SPAN: spanMd, A: linkMd,
  };
  /** The Markdown of one node in a text; controls and the editor's own parts leave nothing. */
  function nodeMd(n) {
    if (n.nodeType === 3) return n.nodeValue.replace(ZW, "").replace(/\u00a0/g, " ");
    if (n.nodeType !== 1) return "";
    const tag = n.tagName, cl = n.classList;
    if (n.dataset && n.dataset.md != null && cl.contains("afe-atom")) return n.dataset.md;
    if (tag === "BR") return "\n";
    if (/^(INPUT|BUTTON|SELECT|SCRIPT|STYLE)$/.test(tag) || (cl && (cl.contains("afe-tw") || cl.contains("afe-ui")))) return "";
    if (tag === "IMG") return imgMd(n);
    if (tag === "UL" || tag === "OL") return "\n" + listMd(n, 0) + "\n";
    const inner = inlMd(n); return INLINE_MD[tag] ? INLINE_MD[tag](n, inner) : boxMd(tag, inner);
  }
  /** Inline DOM → Markdown (the inverse of inl): marks, links, mentions, date chips, math, colours and atoms; text is escaped where Markdown would read it. */
  function inlMd(node) { let s = ""; node.childNodes.forEach(n => { s += nodeMd(n); }); return s; }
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
      const text = inlOf(own).replace(/^\s*\n|\n(?<!\n\s*?\n)\s*$/g, "").replace(/\n\s*/g, "\n" + " ".repeat(indent + marker.length + 1)).trim();
      lines.push(" ".repeat(indent) + marker + " " + (isTask ? (cb && cb.checked ? "[x] " : "[ ] ") : "") + lineMeta(li, text));
      subs.forEach(sub => lines.push(listMd(sub, indent + (ordered ? 3 : 2))));
    });
    return lines.join("\n");
  }
  const BLOCK_TAGS = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE|DETAILS|FIGURE|SECTION|ARTICLE)$/;
  /** A table cell's Markdown: its colour comment ("<!-- bg:yellow --> ") and its span comment ("<!-- span:2x1 --> ") when it has them, then its text with pipes escaped. */
  const cellMd = c => ((colorOf(c, "afe-bg-") && `<!-- bg:${colorOf(c, "afe-bg-")} --> `) + (c.hidden ? "<!-- span:0x0 --> " : c.colSpan * c.rowSpan > 1 ? `<!-- span:${c.colSpan}x${c.rowSpan} --> ` : "") + (TBL() ? TBL().cellMd(c, inlOf) : inlMd(c).replace(/(?<!\s)[^\S\n]*\n\s*/g, " ").trim()).split("|").join("\\|")).trim();
  /** The text of a <pre> with <br> and <div> line breaks turned into newlines. */
  function textOf(el) { // pre contents with <br>/<div> line breaks
    let s = ""; const walk = n => { n.childNodes.forEach(c => { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeName === "BR") s += "\n"; else if (c.nodeType === 1) { if (c.nodeName === "DIV" && s && !s.endsWith("\n")) s += "\n"; walk(c); } }); };
    walk(el); return s.replace(ZW, "").replace(/\u00a0/g, " ");
  }
  /* One function per kind of block element → its Markdown, a list of blocks, or null when it leaves nothing. */
  const quoted = md => md.split("\n").map(l => (l ? "> " + l : ">")).join("\n");
  const oneLine = el => inlMd(el).replace(/(?<!\s)[^\S\n]*\n\s*/g, " ").trim();
  /** Whether an element carries its own Markdown (a media or extension block; inline atoms are read with the text). */
  const hasMd = n => n.dataset && n.dataset.md != null && !n.classList.contains("afe-atom");
  /** A callout as a "> [!TYPE]" quote. */
  function calloutMd(n) {
    const body = blocksMd($1(":scope > .afe-co-body", n) || n).join("\n\n"), kind = (n.dataset.kind || "note").toUpperCase(), em = n.dataset.emoji || "";
    return `> [!${kind}]${em && em !== CALLOUTS[kind.toLowerCase()] ? " " + em : ""}` + (body.trim() ? "\n" + quoted(body) : "");
  }
  /** A code block between fences. */
  function codeMd(n) {
    const pre = $1(":scope > pre", n), txt = pre ? textOf(pre).replace(/\n$/, "") : "", fence = /```/.test(txt) ? "````" : "```";
    return fence + (n.dataset.lang || "") + "\n" + txt + "\n" + fence;
  }
  const colsMd = n => ":::: columns\n" + $all(":scope > .afe-col", n).map(c => "::: column\n" + blocksMd(c).join("\n\n") + "\n:::").join("\n") + "\n::::";
  /** A toggle; without the editor's body element, everything but the summary is the body. */
  function toggleMd(n) {
    const sum = $1(":scope > summary", n), st = sum ? oneLine($1(".afe-sum", sum) || sum) : "", lvl = n.dataset.h;
    let box = $1(":scope > .afe-tg-body", n); if (!box) { box = document.createElement("div"); n.childNodes.forEach(c => { if (c !== sum) box.appendChild(c.cloneNode(true)); }); }
    const body = blocksMd(box).join("\n\n");
    return `<details${n.open ? " open" : ""}>\n<summary>${lvl ? `<h${lvl}>${st}</h${lvl}>` : st}</summary>\n\n${body}${body ? "\n\n" : ""}</details>`;
  }
  /** A paragraph, or a plain box: the blocks in it when it has some. */
  function paraMd(n) {
    if ([...n.children].some(c => BLOCK_TAGS.test(c.tagName))) return blocksMd(n);
    const t = inlMd(n).replace(/^\n+|(?<!\n)\n+$/g, "").replace(/(?<![ \t])[ \t]+$/gm, ""); return t.trim() ? lineMeta(n, t) : null;
  }
  const headingMd = n => { const t = oneLine(n); return t ? "#".repeat(+n.tagName[1]) + " " + lineMeta(n, t) : null; };
  const listBlockMd = n => { const t = listMd(n, 0); return t.trim() ? t : null; };
  const quoteMd = n => { const inner = blocksMd(n).join("\n\n"); return inner.trim() ? quoted(inner) : null; };
  const SEP = { __proto__: null, center: ":---:", right: "---:", left: ":---" };
  /** A table as a pipe table, every row as wide as the widest, its extras line (js/notes/editor-tables.js) above it. */
  function tableMd(n) {
    const trs = $all("tr", n); if (!trs.length) return null;
    const rows = trs.map(r => [...r.children].map(cellMd)), w = Math.max(...rows.map(r => r.length)), al = (n.dataset.align || "").split(",");
    const line = at => "| " + Array.from({ length: w }, (_, k) => at(k)).join(" | ") + " |", rowMd = r => line(k => r[k] || "");
    const head = n.querySelector("thead th, tr:first-child th") && !n.classList.contains("afe-nohead") ? rows.shift() : [];
    const meta = TBL() ? TBL().metaLine(n) : ""; return (meta ? meta + "\n" : "") + [rowMd(head), line(k => SEP[al[k]] || "---")].concat(rows.map(rowMd)).join("\n");
  }
  /** The editor's own blocks by class, then the others by tag. */
  /** @type {[string, (n: any) => any][]} */ const CLASS_MD = [["afe-callout", calloutMd], ["afe-code", codeMd], ["afe-math", n => "$$\n" + (n.dataset.tex || "") + "\n$$"], ["afe-cols", colsMd]];
  const TAG_MD = {
    __proto__: null,
    DETAILS: toggleMd, P: paraMd, DIV: paraMd, SECTION: paraMd, ARTICLE: paraMd, H1: headingMd, H2: headingMd, H3: headingMd, H4: headingMd, H5: headingMd, H6: headingMd,
    UL: listBlockMd, OL: listBlockMd, BLOCKQUOTE: quoteMd, PRE: n => "```\n" + textOf(n).replace(/\n$/, "") + "\n```", HR: n => (n.classList.contains("afe-dots") ? "* * *" : "---"),
    TABLE: tableMd, FIGURE: n => ($1("img", n) ? inlMd(n).trim() : null),
  };
  /** The Markdown of one block element (see above). */
  function blockMdOf(n) {
    const cl = n.classList; if (cl.contains("afe-ui")) return null;
    if (hasMd(n)) return n.dataset.md.trim() ? n.dataset.md : null;
    const own = CLASS_MD.find(([c]) => cl.contains(c)); return own ? own[1](n) : TAG_MD[n.tagName] ? TAG_MD[n.tagName](n) : inlMd(n).trim() || null;
  }
  /** The editor's DOM → Markdown blocks (htmlToMd): each block element written back in its Markdown form, joined by blank lines. */
  function blocksMd(root) {
    const out = []; let run = []; // run: the text and inline elements between blocks
    const flush = () => { if (run.length) { const t = inlOf(run).replace(/^\n+|(?<!\n)\n+$/g, ""); if (t.trim()) out.push(t.replace(/(?<![ \t])[ \t]+$/gm, "")); run = []; } };
    root.childNodes.forEach(n => {
      const el = n.nodeType === 1;
      if (el && (BLOCK_TAGS.test(n.tagName) || hasMd(n))) { flush(); [].concat(blockMdOf(n)).forEach(md => { if (md !== null) out.push(md); }); }
      else if (!(el && n.classList.contains("afe-ui"))) run.push(n);
    });
    flush();
    return out;
  }
  const htmlToMd = root => blocksMd(root).join("\n\n").replace(/\n{3,}/g, "\n\n").replace(/(?<![ \t])[ \t]+$/gm, "").trim();

  /* ======================================================================
     MARKDOWN PREVIEW (an MD_LAYERS layer of notesMarkdownHTML) AND THE OFFLINE FALLBACK RENDERER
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
        if (/\[!|<details|\$\$|:::|<!--\s*trellis:table|\|(?<!\|[^\n]*?\|)[^\n]*<br|"(?:file|video|audio|pdf|card)"\)|```mermaid|!\[(?<!!\[[^\]]*?!\[)[^\]]*\|/i.test(text) || hasExt(text)) {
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
    while ((n = walker.nextNode())) { if (n.parentElement && n.parentElement.closest("code,pre,a,script,style,.afe-math,.afe-atom,math,.katex")) continue; if (/==|\$|@date\(|@remind\(|<u>/.test(n.nodeValue) || INL_EXT.some(x => n.nodeValue.includes(x.has))) nodes.push(n); }
    nodes.forEach(t => {
      const v = t.nodeValue; const h = inlLite(v); if (h === E(v)) return;
      const span = document.createElement("template"); span.innerHTML = h; t.replaceWith(span.content);
    });
    root.querySelectorAll('a[title="mention"]').forEach(a => a.classList.add("afe-mention"));
    root.querySelectorAll("pre > code[class*='language-']").forEach(c => {
      const lang = (/language-([\w+#-]+)/.exec(c.className) || [])[1] || ""; if (c.querySelector("span")) return;
      const kind = lang === "mermaid" ? "afe-mermaid" : PREVIEWS[lang] ? "afe-pv" : ""; // a picture of the block goes after it, once
      if (kind) {
        const pre = c.parentElement, next = pre.nextElementSibling; if (next && next.classList.contains(kind)) return;
        const d = document.createElement("div"); d.className = kind; d.setAttribute("data-src", c.textContent); pre.after(d);
        if (lang === "mermaid") return;
        d.dataset.pv = lang;
      }
      c.innerHTML = highlight(c.textContent, lang);
    });
    return tpl.innerHTML;
  }
  /** Inline Markdown for the reading view where the main renderer leaves text alone: inline math and the inline extensions only. */
  function inlLite(v) { // only the inline extensions marked/the fallback leave as text
    let h = E(v); const keep = []; const K = x => { keep.push(x); return "\u0002" + (keep.length - 1) + "\u0003"; };
    h = h.replace(MATH_INL, (m, p, tex) => p + K(`<span class="afe-imath" data-tex="${E(tex)}">${mathHTML(tex.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), false)}</span>`));
    h = h.replace(DATE_RE, (m, kind, d, tm) => K(`<span class="afe-date${kind === "remind" ? " afe-remind" : ""}">${kind === "remind" ? "⏰ " : "📅 "}${E(dateLabel(d, tm))}</span>`));
    INL_EXT.forEach(x => { h = h.replace(x.re, (...a) => K(`<span class="${x.cls}">${x.html(a, String)}</span>`)); }); // the text is escaped already
    h = h.replace(/==(?=[^\s=])([^=\n]*?[^\s=])==/g, "<mark>$1</mark>").replace(/&lt;u&gt;(?<!&lt;u&gt;(?:(?!&lt;\/u&gt;)[\s\S])*?&lt;u&gt;)([\s\S]*?)&lt;\/u&gt;/g, "<u>$1</u>");
    return h.replace(/\u0002(\d+)\u0003/g, (m, i) => keep[+i]);
  }
  /** Offline renderer (marked/DOMPurify blocked): the full block parser in read-only mode — dividers, images, nested lists, tables, quotes. */
  function fallbackRender(src) { return renderHTML(src); }

  /* ======================================================================
     EMOJI, SLASH ITEMS, DATES
     ====================================================================== */
  function todayStr() { return typeof today === "function" ? today() : new Date().toISOString().slice(0, 10); }
  /** A YYYY-MM-DD date plus n days. */
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  /** Small date phrase parser for "@…": today, tomorrow, yesterday, next week, weekday names, in N days, YYYY-MM-DD; optional time. */
  function parseWhen(q) {
    let s = String(q || "").trim().toLowerCase(); if (!s) return null; let tm = "";
    const tmm = /(?:(?<!\s)\s+)?(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(s);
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
    const tpl = document.createElement("template"); tpl.innerHTML = String(html || ""); // comments go in walk below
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
    try { if (typeof Intl !== "undefined" && Intl.Segmenter) { let n = 0; for (const s of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) if (s.isWordLike) n++; return n; } } catch (e) { /* no word segmenter: counted by spaces below */ }
    return text.split(/\s+/).filter(Boolean).length;
  }
  /** Word, character and reading-time counts of Markdown (markup stripped). */
  function stats(md) { const plain = String(md || "").replace(/```[\s\S]*?```/g, m => m.replace(/```\w*/g, "")).split(/<(?<!<[^>]*?<)[^>]+>/).join("").replace(/!\[(?<!!\[[^\]]*?!\[)[^\]]*\]\([^)\]]*(?:\](?!\()[^)\]]*)*\)/g, "").replace(/\[(?<!\[[^\]]*?\[)([^\]]*)\]\([^)\]]*(?:\](?!\()[^)\]]*)*\)/g, "$1").replace(/(?:^(?<!^\s*?\n)\s*|^[^\S\n]*)(#{1,6}|[-*+]|\d+[.)]|>|\[[ xX]\])\s+/gm, "").replace(/[*_~`=#>|]/g, "").replace(/@(date|remind)\(([^)]*)\)/g, "$2").replace(/\s\^[a-z0-9]{4,12}$/gm, ""); return { words: countWords(plain), chars: plain.replace(/\s+/g, " ").trim().length }; } // eslint-disable-line regexp/no-super-linear-move -- a later line start is refused at once (look-back)
  /* block links: <app>?afeblock=<blockId>#task-<id> — the app's own #task-<id> deep link opens the item; AFE scrolls to the block */
  let pendingBlock = null;
  (function takeBlockParam() {
    try {
      const u = new URL(location.href); const bid = u.searchParams.get("afeblock"); const m = /^#task-([A-Za-z0-9_-]+)$/.exec(u.hash);
      if (!bid || !/^[a-z0-9]{4,12}$/.test(bid)) return;
      u.searchParams.delete("afeblock"); history.replaceState(null, "", u.href);
      pendingBlock = { task: m ? m[1] : null, bid }; // js/tasks/interact.js may already have taken the #task-<id> part
      setTimeout(() => { pendingBlock = null; }, 30000);
    } catch (e) { /* not a readable address: no block to open */ }
  })();
  /* ======================================================================
     WIRING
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
    meta(str) { const m = /\bwidths=([\d,\s]+)/.exec(String(str || "")); const widths = m ? m[1].split(",").map(x => Math.max(0, Math.min(2000, parseInt(x, 10) || 0))) : []; const o = /\bopts=([a-z,]+)/.exec(str); return widths.some(w => w > 0) || o ? { widths, opts: o && o[1].replace(/,/g, " ") } : null; }, // opts: hcol, num (js/notes/editor-tables.js)
    metaLine(table) {
      const r = table && table.rows && table.rows[0]; if (!r) return "";
      const w = [...r.cells].map(c => Math.round(parseFloat(c.style.width) || 0)), o = (table.dataset.opts || "").match(/[a-z]+/g), s = (w.some(x => x > 0) ? " widths=" + w.join(",") : "") + (o ? " opts=" + o : ""); return s ? `<!-- trellis:table${s} -->` : "";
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
      const md = nodes => inlOf(nodes).replace(/(?<!\s)[^\S\n]*\n\s*/g, " ").trim();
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
    PREVIEWS, STATES, ZW, addDays, atom, attData, blocksHTML, copyOut, dateLabel, embedHTML, emptyP, figHTML,
    galleryHTML, held, highlight, hostOf, htmlToMd, inl, liveKeep, mathHTML, mdToHtml, parse, parseWhen, renderHTML,
    renderMermaid, runPreviews, sanitizeHTML, stats, textOf, todayStr, wantKatex, loadScript,
    get pendingBlock() { return pendingBlock; }, set pendingBlock(v) { pendingBlock = v; }
  };
  /** @type {any} open namespace: other code adds members (window.AFE is any in app/types/globals.d.ts) */ const AFE = window.AFE = {
    parse, renderHTML, mdToHtml, htmlToMd: root => htmlToMd(root), toMarkdown: html => { const d = document.createElement("div"); d.innerHTML = html; return htmlToMd(d); },
    roundTrip: md => { const d = document.createElement("div"); d.innerHTML = mdToHtml(md); return htmlToMd(d); },
    stats, parseWhen, highlight, texToMathML, sanitizeHTML, fallbackRender,
    /** Render-cost limits for untrusted diagrams and formulas (red-team WEB-R3-01/02). */
    limits: { mermaid: MMD_MAX, mermaidHard: MMD_HARD, math: MATH_MAX, mathBudgetMs: MATH_BUDGET, katex: KATEX_OPTS },
    /** Other modules may add slash-menu items: {id, label (string|fn), keywords, icon, run(st), when?()} — e.g. "Sub-page" from
        pages.js; an item whose when() returns false (or throws) is left out of the menu. */
    registerSlash: item => { if (item && item.id && typeof item.run === "function" && !EXTRA_SLASH.some(x => x.id === item.id)) EXTRA_SLASH.push(item); },
    state: el => STATES.get(el), CDN, noCdn: false, COLORS,
    /* registries (header "REGISTRIES"); a registered fence or line block re-renders editors mounted after it */
    /** An inline chip written as text: {re (global, on one line), has (a string every match holds), cls, html(match, esc) → inner HTML, extra? (attributes of the editor's atom)}; kept as its own text in the Markdown (js/notes/page-marks.js: @status(colour|text)). */
    registerInline: x => { if (x && x.re && x.has && x.html instanceof Function) INL_EXT.push(x); },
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
  Lazy.group("editor", { files: ["js/notes/editor-caret.js", "js/notes/editor.js", "js/notes/editor-tables.js", "js/notes/pages-view.js", "js/notes/wikilinks.js", "js/notes/zettel-note-tools.js", "js/notes/docs-blocksel.js", "js/notes/docs-views.js", "js/notes/docs-code-blocks.js", "js/notes/page-verify.js", "js/notes/page-hover.js", "js/notes/search-scope.js", "js/notes/page-marks.js", "js/notes/page-archive.js", "js/notes/page-present.js", "js/notes/page-buttons.js", "js/notes/page-readtime.js", "js/notes/page-folds.js", "js/notes/page-links.js", "js/notes/page-bookmarks.js", "js/notes/page-news.js", "js/notes/page-suggest.js", "js/notes/page-langs.js", "js/notes/page-mail.js", "js/notes/wiki-extras.js"], needs: ["richnotes"], eager: "idle", kb: 335, area: "notes" });
  /* Editor pop-ups survive a pending save (AppFlowy bug 5; from js/notes/editor-tables.js) */
  // Clicking a non-text control inside the block editor (the callout icon, a table grip, a pop-up button) moves focus off the
  // contenteditable, so a save landing right after the last keystroke re-rendered the drawer / page and closed the pop-up.
  // Focus anywhere inside an editable editor (or one of its open pop-ups) now counts as typing.
  TYPING_TARGETS.push(el => {
    try { const ae = document.activeElement; if (!ae || !el || !el.contains(ae) || ae === el) return false; const w = ae.closest(".afe-wrap, .ux-rt-wrap"); if (w && !w.classList.contains("afe-ro") && w.querySelector('[contenteditable="true"]')) return true; if (ae.closest(".afe-pop")) return true; } catch (e) { /* this field has no text selection */ }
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
    .afe-hb[hidden]{display:none}
  .md-notes p[data-align=center],.md-notes h1[data-align=center],.md-notes h2[data-align=center],.md-notes h3[data-align=center],.md-notes h4[data-align=center],.md-notes h5[data-align=center],.md-notes h6[data-align=center]{text-align:center}
  .md-notes p[data-align=right],.md-notes h1[data-align=right],.md-notes h2[data-align=right],.md-notes h3[data-align=right],.md-notes h4[data-align=right],.md-notes h5[data-align=right],.md-notes h6[data-align=right]{text-align:right}
  .md-notes p[data-align=left],.md-notes h1[data-align=left],.md-notes h2[data-align=left],.md-notes h3[data-align=left],.md-notes h4[data-align=left],.md-notes h5[data-align=left],.md-notes h6[data-align=left]{text-align:left}
  .afe-flash{animation:afeFlash 1.6s ease} @keyframes afeFlash{0%,60%{background:var(--accent-soft)}100%{background:transparent}}
  ::highlight(afe-find){background:color-mix(in srgb,#f5d90a 50%,transparent)} ::highlight(afe-find-cur){background:#f59f00;color:#000}
   .afe-small{font-size:12px} .afe-img-missing{display:inline-block;padding:6px 10px;border:1px dashed var(--line);border-radius:6px;color:var(--muted);font-size:12px}
  /* table cell lists (window.W9UTable) */
  .afe-cl[data-k="ul"]::before{content:"•";margin-inline-end:6px;color:var(--muted)}
  .afe-cl[data-k="ol"]::before{content:attr(data-n) ".";margin-inline-end:6px;color:var(--muted);font-variant-numeric:tabular-nums}
  .afe-cl[data-k="todo"] > input{margin:0 6px 0 0;vertical-align:-2px;accent-color:var(--accent)}
  `);
})();
