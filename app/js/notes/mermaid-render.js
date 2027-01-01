/* Mermaid diagrams in notes and pages: the part of js/notes/editor-core.js renderMermaid that runs once there is a diagram to
 * draw (lzJS on the first one, never at start-up). The library comes from vendor/ (scripts/build-web.js vendors it, pinned)
 * or else its pinned CDN file with SRI; it is initialised strict, with HTML labels off and the security settings locked
 * against %%{init}%% directives. Diagrams render when they scroll into view and one at a time (red-team WEB-R3-01).
 * Diagrams come from synced, shared and imported notes, so the SVG Mermaid returns is sanitised before it is inserted
 * (SUPPLY-01): DOMPurify's SVG profile where it is loaded, then a pass over the inert copy that removes scripts, foreign
 * objects, frames, images and media, event handlers, links that leave the diagram (http(s) links on <a> stay) and CSS that
 * could load anything; only then does it reach the page.
 * API: AFE.mermaidRun(el, code, force) (editor-core.js renderMermaid), AFE.mermaidClean(svg) → DocumentFragment,
 * AFE.mermaidSize(code) / AFE.mermaidTooBig(code) (the automatic-render limit, AFE.limits.mermaid).
 * Tests: test/block-editor.smoke.js, test/redteam-client3.smoke.js, test/r10-notes.smoke.js, test/client-trust.smoke.js. */
(function () {
  "use strict";
  const AFE = window.AFE; if (!AFE || AFE.mermaidRun) return;
  const K = AFE._k, E = K.E, IT = K.IT;
  const HARD = AFE.limits.mermaidHard, MAX = AFE.limits.mermaid;
  const MMD_ARROW = /<?(?:-{2,}|={2,}|-\.+-|~{3,}|\.-+|->>|->)[>xo]?(?:\|[^|\n]*\|)?/;
  /** Rough size of a Mermaid diagram (nodes, edges, lines), used to defer very large diagrams behind a button. */
  function mermaidSize(code) {
    const src = String(code || ""); let edges = 0, lines = 0; const nodes = new Set();
    src.split(/\n|;/).forEach(raw => {
      const ln = raw.replace(/%%(?<!%%.*?%%).*$/, ""); if (!ln.trim()) return; lines++;
      const bare = ln.replace(/"[^"\n]{0,500}"|\[[^\]\n]{0,500}\]|\([^)\n]{0,500}\)|\{[^}\n]{0,500}\}|\|[^|\n]{0,500}\|/g, " ").replace(/:(?<!:.*?:).*$/, ""); // labels and message text are not nodes
      const parts = bare.split(MMD_ARROW);
      for (let i = 0; i + 1 < parts.length; i++) edges += ((parts[i].match(/&/g) || []).length + 1) * ((parts[i + 1].match(/&/g) || []).length + 1);
      (bare.match(/[A-Za-z_][\w-]*/g) || []).forEach(w => nodes.add(w));
    });
    return { chars: src.length, lines, edges, nodes: nodes.size };
  }
  const mermaidTooBig = code => { const z = mermaidSize(code); return z.chars > MAX.chars || z.lines > MAX.lines || z.edges > MAX.edges || z.nodes > MAX.nodes; };
  let mermaidN = 0, mermaidInit = false, mmdBusy = false, mmdIO = null;
  const mmdQ = [];
  /** Render the next queued diagram (skipping stale jobs), one at a time. */
  function mmdPump() {
    if (mmdBusy) return;
    let job; while ((job = mmdQ.shift()) && (job.el._afeJob !== job || !job.el.isConnected)) { /* stale: replaced or removed */ }
    if (!job) return;
    mmdBusy = true;
    const done = () => { mmdBusy = false; setTimeout(mmdPump, 50); }; // a pause between diagrams lets input and painting through
    try { Promise.resolve(job.run()).then(done, done); } catch (e) { done(); }
  }
  /** Queue a render for when its element scrolls into view (IntersectionObserver; at once without it). */
  function mmdWhenVisible(el, job) {
    if (typeof IntersectionObserver !== "function") { job.queued = true; mmdQ.push(job); mmdPump(); return; }
    if (!mmdIO) mmdIO = new IntersectionObserver(es => es.forEach(en => { if (!en.isIntersecting) return; mmdIO.unobserve(en.target); const j = /** @type {any} */ (en.target)._afeJob; if (j && !j.queued) { j.queued = true; mmdQ.push(j); mmdPump(); } }), { rootMargin: "300px" });
    mmdIO.unobserve(el); mmdIO.observe(el);
  }

  /* ---------- the SVG Mermaid returns, sanitised (SUPPLY-01) ---------- */
  const DROP = "script,foreignObject,iframe,frame,object,embed,image,img,picture,audio,video,source,track,link,meta,base,form,input,button,textarea,select";
  // CSS or an attribute that could fetch something or hide such a fetch (escapes, @import, url() other than a #fragment)
  const LOADS = /\\|@import|image-set|expression\s*\(|url\s*\((?!\s*['"]?#)/i;
  /* Mermaid lays labels out in the live page before it returns the SVG, so markup in a label (an image, a frame, a styled
     span) could load something before mermaidClean sees it. Every tag in the source except a few bare formatting ones is
     written as Mermaid's entity #lt; (it shows as "<"); arrows such as <--> and <|-- and annotations such as <<interface>>
     are left alone. */
  const LABEL_TAG = /(?<!<)<(?=[A-Za-z!/?])(?!\/?(?:br|b|i|u|em|strong|sub|sup|s|small|mark)\s*\/?>)/gi;
  /** @param {string} code */
  const inertLabels = code => code.replace(LABEL_TAG, "#lt;");
  /** SVG markup → an inert, sanitised DocumentFragment (never parsed into the live page before it is clean). */
  function mermaidClean(svg) {
    let s = String(svg == null ? "" : svg);
    const P = window.DOMPurify;
    if (P && P.sanitize instanceof Function) s = String(P.sanitize(s, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ["foreignObject", "image"] }));
    const t = document.createElement("template"); t.innerHTML = s; // a template's content is inert: nothing loads or runs
    const root = t.content;
    root.querySelectorAll(DROP).forEach(x => x.remove());
    root.querySelectorAll("style").forEach(x => { if (LOADS.test(x.textContent || "")) x.remove(); });
    for (const x of root.querySelectorAll("*")) for (const a of [...x.attributes]) {
      const nm = a.name.toLowerCase(), v = a.value;
      const link = nm === "href" || nm === "xlink:href" || nm === "src" || nm === "action" || nm === "formaction";
      if (nm.startsWith("on") || (link && !/^#/.test(v.trim()) && !(x.localName === "a" && /^https?:\/\//i.test(v.trim()))) || (!link && LOADS.test(v))) x.removeAttribute(a.name);
    }
    root.querySelectorAll("a").forEach(x => { if (x.hasAttribute("href") || x.hasAttribute("xlink:href")) { x.setAttribute("target", "_blank"); x.setAttribute("rel", "noopener noreferrer"); } });
    return root;
  }

  /** Draw code into el (editor-core.js has already handled the blocked-library case); an over-limit diagram gets a
   *  "Render anyway" button instead unless force. */
  function mermaidRun(el, code, force) {
    if (!force && mermaidTooBig(code)) {
      el._afeJob = null; el._afeSrc = code;
      el.innerHTML = `<span class="muted">${E(IT("mermaidBig", "This diagram is too large to show automatically."))}</span> <button type="button" class="afe-big-go">${E(IT("renderAnyway", "Render anyway"))}</button>`;
      el.dataset.state = "big"; return;
    }
    const fail = () => { el.innerHTML = `<span class="muted">${E(IT("mermaidOff", "Diagram preview needs the Mermaid library, which could not be loaded here. The diagram source is kept."))}</span>`; el.dataset.state = "off"; };
    const have = () => !!(window.mermaid && window.mermaid.render instanceof Function);
    const job = { el, queued: false };
    job.run = () => (have() ? Promise.resolve(true) : K.loadScript("mermaidLocal", "vendor/mermaid.min.js").then(ok => (ok && have()) || K.loadScript("mermaid", AFE.CDN.mermaid).then(ok2 => ok2 && have()))).then(ok => {
      if (!ok) { fail(); return; }
      if (!mermaidInit) {
        mermaidInit = true;
        try {
          if (typeof window.mermaid.initialize === "function") window.mermaid.initialize({
            startOnLoad: false, securityLevel: "strict", maxTextSize: HARD.chars, maxEdges: HARD.edges, htmlLabels: false, flowchart: { htmlLabels: false },
            // a diagram's %%{init}%% directive can change none of these
            secure: ["secure", "securityLevel", "startOnLoad", "maxTextSize", "maxEdges", "htmlLabels", "themeCSS", "dompurifyConfig", "fontFamily", "altFontFamily"],
            theme: document.body.classList.contains("dark") || matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default"
          });
        } catch (e) { /* defaults */ }
      }
      if (el._afeJob !== job) return; // re-rendered meanwhile
      const id = "afe-mmd-" + (++mermaidN);
      return Promise.resolve(window.mermaid.render(id, inertLabels(code))).then(r => { if (el._afeJob !== job) return; el.replaceChildren(mermaidClean(r && r.svg ? r.svg : String(r || ""))); el.dataset.state = "ok"; }, () => { if (el._afeJob !== job) return; const z = mermaidSize(code); el.innerHTML = `<span class="muted">${z.edges > HARD.edges || z.chars > HARD.chars ? E(IT("mermaidHuge", "This diagram is too large to draw.")) : E(IT("mermaidErr", "This diagram has a syntax error."))}</span>`; el.dataset.state = "err"; });
    }).catch(fail);
    el._afeJob = job;
    if (force) { job.queued = true; mmdQ.push(job); mmdPump(); } else mmdWhenVisible(el, job);
  }
  Object.assign(AFE, { mermaidRun, mermaidClean, mermaidSize, mermaidTooBig });
})();
