/* Trellis Zettelkasten mode (prefix zk). Tests: test/zettel.smoke.js (ZK-xx).
 * The established slip-box method (Luhmann; Ahrens, "How to Take Smart Notes"), with Obsidian, Zettlr and The Archive as
 * reference behaviour from their public documentation only. Nothing is copied from any of them.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, notes chapter, "Module notes kept out of start-up files". */
"use strict";
const ZettelCore = (() => {
  const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
  /** Timestamp ID YYYYMMDDHHmm for `now`; when taken, the next free minute (The Archive / Zettlr behaviour). */
  function tsId(now, taken) {
    const d = new Date(now.getTime()); d.setSeconds(0, 0); let id = stamp(d); let guard = 0;
    while (taken && taken.has(id) && guard++ < 100000) { d.setMinutes(d.getMinutes() + 1); id = stamp(d); }
    return id;
  }
  /** Custom ID pattern (Zettlr, row 3): %Y %y %M %D %h %m %s %X (Unix s); when taken, the next free second / minute, else "-2". */
  function patId(pat, now, taken) {
    const P = String(pat || "%Y%M%D%h%m%s"), d = new Date(now.getTime()); d.setMilliseconds(0); let id, g = 0;
    const f = x => P.replace(/%([YyMDhmsX])/g, (m, k) => ({ Y: x.getFullYear(), y: pad(x.getFullYear() % 100), M: pad(x.getMonth() + 1), D: pad(x.getDate()), h: pad(x.getHours()), m: pad(x.getMinutes()), s: pad(x.getSeconds()), X: Math.floor(x / 1e3) })[k]);
    const step = /%[sX]/.test(P) ? 1e3 : /%m/.test(P) ? 6e4 : 0; id = f(d);
    while (taken && taken.has(id) && g++ < 1e5) { if (step) { d.setTime(d.getTime() + step); id = f(d); } else id = f(d) + "-" + (g + 1); }
    return id;
  }
  /* ---------- Luhmann Folgezettel IDs: 1, 1a, 1a1, 1b, 2 ... ---------- */
  const LH_RE = /^\d+(?:[a-z]+\d+)*[a-z]*$/;
  const isLuhmann = id => LH_RE.test(String(id || "")) && String(id).length < 40;
  const tokens = id => String(id).match(/\d+|[a-z]+/g) || [];
  /** Parent in the Folgezettel tree: 1a2 → 1a, 1a → 1, 1 → null. Timestamp IDs (one number) have no parent. */
  function lhParent(id) { if (!isLuhmann(id)) return null; const t = tokens(id); return t.length > 1 ? t.slice(0, -1).join("") : null; }
  /** The next letter suffix in a Luhmann id (a → b, z → aa, az → ba). */
  function nextLetters(s) { const a = s.split(""); let i = a.length - 1; while (i >= 0) { if (a[i] !== "z") { a[i] = String.fromCharCode(a[i].charCodeAt(0) + 1); return a.join(""); } a[i] = "a"; i--; } return "a" + a.join(""); }
  /** The next note in the same sequence: 1 → 2, 1a → 1b, 1a1 → 1a2, 1z → 1aa. */
  function lhNext(id) { const t = tokens(id); const l = t.pop(); t.push(/^\d+$/.test(l) ? String(+l + 1) : nextLetters(l)); return t.join(""); }
  /** The first note of a branch: 1 → 1a, 1a → 1a1. */
  const lhBranch = id => id + (/\d$/.test(id) ? "a" : "1");
  /** "New note after this": the next ID in the sequence, or, when that one is taken (Luhmann's insertion rule), a branch. */
  function seqId(id, taken) { const n = lhNext(id); return taken.has(n) ? branchId(id, taken) : n; }
  /** "New branch from this": the first free ID of the branch (1a1, then 1a2 ...). */
  function branchId(id, taken) { let c = lhBranch(id); let g = 0; while (taken.has(c) && g++ < 10000) c = lhNext(c); return c; }
  /** Natural order of IDs: numbers by value, letters by length then alphabet (1, 1a, 1a1, 1a2, 1b, 2, 10). */
  function natCmp(a, b) {
    const x = tokens(a), y = tokens(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue; const nx = /^\d/.test(x[i]), ny = /^\d/.test(y[i]);
      if (nx && ny) return (+x[i] - +y[i]) || x[i].length - y[i].length; if (nx !== ny) return nx ? -1 : 1;
      return x[i].length - y[i].length || (x[i] < y[i] ? -1 : 1);
    }
    return x.length - y.length || (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  }
  /* ---------- links, tags, front matter ---------- */
  const SKIP = /^(page:|view:|task:|project:|toc$)/i;
  /** Links in a body, code skipped: {kind: "page", ref: pageId} or {kind: "wiki", inner, first, rest}. */
  function parseLinks(body) {
    const out = []; let code = false;
    String(body || "").split("\n").forEach(ln => {
      if (/^\s*```/.test(ln)) { code = !code; return; } if (code) return;
      const s = ln.replace(/`[^`\n]*`/g, m => " ".repeat(m.length)); const re = /\[\[([^\]\n]+)\]\]/g; let m;
      while ((m = re.exec(s))) {
        const inner = m[1].trim(); const pm = /^page:([A-Za-z0-9_-]+)/.exec(inner);
        if (pm) { out.push({ kind: "page", ref: pm[1] }); continue; }
        if (SKIP.test(inner)) continue;
        const bar = inner.indexOf("|"); const tgt = (bar < 0 ? inner : inner.slice(0, bar)).trim(); const hash = tgt.indexOf("#"); // [[Note#Heading]] / [[Note#^block]] (js/notes/note-text.js)
        const base = (hash < 0 ? tgt : tgt.slice(0, hash)).trim(); if (!base) continue; const sp = base.indexOf(" ");
        out.push({ kind: "wiki", inner: base, first: sp < 0 ? base : base.slice(0, sp), rest: sp < 0 ? "" : base.slice(sp + 1).trim(), alias: bar < 0 ? "" : inner.slice(bar + 1).trim(), frag: hash < 0 ? "" : tgt.slice(hash + 1).trim() });
      }
    });
    return out;
  }
  const TAG_RE = /(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;
  /** #tags and #nested/tags in a body (lower case, no "#"; code, links and headings skipped). */
  function hashtags(body) {
    const set = new Set(); let code = false;
    String(body || "").split("\n").forEach(ln => {
      if (/^\s*```/.test(ln)) { code = !code; return; } if (code) return;
      const s = ln.replace(/`[^`\n]*`|\[\[[^\]\n]*\]\]|\]\([^)\n]*\)/g, " "); let m; TAG_RE.lastIndex = 0;
      while ((m = TAG_RE.exec(s))) { const t = m[2].replace(/\/+$/, "").toLowerCase(); if (t && !/^\d+$/.test(t) && !/^[0-9a-f]{3,8}$/.test(t)) set.add(t); }
    });
    return [...set];
  }
  const unq = s => String(s).trim().replace(/^(["'])(.*)\1$/, "$2");
  /** YAML-style front matter (the subset Obsidian / Zettlr / The Archive write): scalars, [a, b] lists and "- item" lists. */
  function frontMatter(text) {
    const s = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const m = /^---\n([\s\S]*?)\n(?:---|\.\.\.)\s*(?:\n|$)/.exec(s); if (!m) return { meta: {}, body: s };
    const meta = {}; let cur = null;
    m[1].split("\n").forEach(ln => {
      const li = /^\s+-\s+(?!\s)(.*)$/.exec(ln) || /^-\s+(?!\s)(.*)$/.exec(ln);
      if (li && cur) { if (!Array.isArray(meta[cur])) meta[cur] = []; meta[cur].push(unq(li[1])); return; }
      const kv = /^([A-Za-z_][\w-]*)\s*:\s*(?!\s)(.*)$/.exec(ln); if (!kv) return; cur = kv[1].toLowerCase(); const v = kv[2].trim();
      if (!v) { meta[cur] = []; return; }
      const arr = /^\[(.*)\]$/.exec(v); meta[cur] = arr ? arr[1].split(",").map(unq).filter(Boolean) : unq(v);
    });
    return { meta, body: s.slice(m[0].length) };
  }
  /** "202011171000 Title", "Title 20201117100000", "1a2 Title" → {id, title}; otherwise {id: "", title: name}. */
  function parseFileName(name) {
    const n = String(name || "").trim(); let m;
    if ((m = /^(\d{8,14})(?:\s+(?!\s)(?:[-–—]\s*(?!\s))?(.*))?$/.exec(n))) return { id: m[1], title: (m[2] || "").trim() };
    if ((m = /^(.*?)(?<!\s)\s+(\d{12,14})$/.exec(n))) return { id: m[2], title: m[1].trim() };
    if ((m = /^(\d{1,6}[a-z][a-z\d]*|\d{1,6})\s+(?!\s)(.+)$/.exec(n)) && isLuhmann(m[1])) return { id: m[1], title: m[2].trim() };
    return { id: "", title: n };
  }
  /** A 14-digit timestamp id written in a note's text (outside code, wiki links and link targets), or "". */
  function bodyId(text) {
    const s = String(text || "").replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`|\[\[[^\]\n]*\]\]|\]\([^)\n]*\)/g, " ");
    const m = /(?<![\p{L}\p{N}_])(\d{14})(?!\p{N})/u.exec(s); return m ? m[1] : "";
  }
  /** Apply fn(inner) to every [[inner]] / ![[inner]] outside code; fn returns the new inner text, or null to keep the link. */
  function mapLinks(body, fn) {
    let code = false;
    return String(body || "").split("\n").map(ln => {
      if (/^\s*```/.test(ln)) { code = !code; return ln; } if (code) return ln;
      return ln.split(/(`[^`\n]*`)/).map((seg, i) => (i % 2 ? seg : seg.replace(/(!?)\[\[([^\]\n]+)\]\]/g, (all0, bang, inner) => { const r = fn(inner, bang); return r == null ? all0 : bang + "[[" + r + "]]"; }))).join("");
    }).join("\n");
  }
  /** Tag counts per path for nested tags: "a/b" counts for "a" and "a/b". tagsOfNote: string[][] → {path: count}. */
  function tagCounts(tagsOfNote) {
    const c = {}; tagsOfNote.forEach(ts => { const seen = new Set(); ts.forEach(t => { const parts = t.split("/"); for (let i = 1; i <= parts.length; i++) seen.add(parts.slice(0, i).join("/")); }); seen.forEach(p => { c[p] = (c[p] || 0) + 1; }); });
    return c;
  }
  /* ---------- force-directed layout (Fruchterman–Reingold forces, Barnes–Hut quadtree for repulsion: O(n log n)) ---------- */
  function layout(n, edges, o = {}) {
    const its = o.iterations || (n > 600 ? 140 : n > 200 ? 220 : 300); let seed = o.seed || 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const x = new Float64Array(n), y = new Float64Array(n), dx = new Float64Array(n), dy = new Float64Array(n);
    const K = 34 * (o.dist > 0 ? o.dist : 1), K2 = K * K * (o.rep > 0 ? o.rep : 1), R = Math.sqrt(n + 1) * K * 0.9, TH2 = 0.81; // o.dist / o.rep: graph display settings (w12n)
    for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R; x[i] = Math.cos(a) * r; y[i] = Math.sin(a) * r; if (o.init && o.init[i]) { x[i] = o.init[i][0]; y[i] = o.init[i][1]; } }
    let body, mass, cx, cy, x0, y0, sz, kids, cnt;
    const alloc = (ax, ay, s) => { const c = cnt++; body[c] = -1; mass[c] = 0; cx[c] = 0; cy[c] = 0; x0[c] = ax; y0[c] = ay; sz[c] = s; kids[c * 4] = kids[c * 4 + 1] = kids[c * 4 + 2] = kids[c * 4 + 3] = -1; return c; };
    const child = (nd, i) => { const h = sz[nd] / 2; const qx = x[i] >= x0[nd] + h ? 1 : 0, qy = y[i] >= y0[nd] + h ? 1 : 0; const k = nd * 4 + qy * 2 + qx; let c = kids[k]; if (c < 0) { c = alloc(x0[nd] + qx * h, y0[nd] + qy * h, h); kids[k] = c; } return c; };
    const cap = n * 6 + 64; body = new Int32Array(cap); mass = new Float64Array(cap); cx = new Float64Array(cap); cy = new Float64Array(cap); x0 = new Float64Array(cap); y0 = new Float64Array(cap); sz = new Float64Array(cap); kids = new Int32Array(cap * 4);
    const stack = new Int32Array(cap);
    for (let t = 0; t < its; t++) {
      const temp = R * 0.12 * (1 - t / its) + 0.4;
      let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
      for (let i = 0; i < n; i++) { if (x[i] < mnx) mnx = x[i]; if (y[i] < mny) mny = y[i]; if (x[i] > mxx) mxx = x[i]; if (y[i] > mxy) mxy = y[i]; dx[i] = 0; dy[i] = 0; }
      cnt = 0; const root = alloc(mnx - 1, mny - 1, Math.max(mxx - mnx, mxy - mny) + 2);
      for (let i = 0; i < n && cnt < cap - 8; i++) {
        let nd = root, depth = 0;
        for (;;) {
          if (body[nd] === -1 && mass[nd] === 0) { body[nd] = i; mass[nd] = 1; cx[nd] = x[i]; cy[nd] = y[i]; break; }
          const m = mass[nd]; cx[nd] = (cx[nd] * m + x[i]) / (m + 1); cy[nd] = (cy[nd] * m + y[i]) / (m + 1); mass[nd] = m + 1;
          if (depth > 30 || cnt >= cap - 8) break;
          if (body[nd] >= 0) { const j = body[nd]; body[nd] = -2; const cj = child(nd, j); body[cj] = j; mass[cj] = 1; cx[cj] = x[j]; cy[cj] = y[j]; }
          nd = child(nd, i); depth++;
        }
      }
      for (let i = 0; i < n; i++) {
        let sp = 0; stack[sp++] = root;
        while (sp) {
          const nd = stack[--sp]; if (!mass[nd]) continue;
          const ddx = cx[nd] - x[i], ddy = cy[nd] - y[i], d2 = ddx * ddx + ddy * ddy + 0.01;
          if (body[nd] >= 0) { if (body[nd] !== i) { const f = K2 / d2; dx[i] -= ddx * f; dy[i] -= ddy * f; } continue; }
          if (sz[nd] * sz[nd] < TH2 * d2) { const f = (K2 * mass[nd]) / d2; dx[i] -= ddx * f; dy[i] -= ddy * f; continue; }
          for (let q = 0; q < 4; q++) { const c = kids[nd * 4 + q]; if (c >= 0) stack[sp++] = c; }
        }
      }
      for (let e = 0; e < edges.length; e++) {
        const a = edges[e][0], b = edges[e][1]; const ddx = x[b] - x[a], ddy = y[b] - y[a]; const d = Math.sqrt(ddx * ddx + ddy * ddy) + 0.01; const f = d / K;
        dx[a] += ddx * f; dy[a] += ddy * f; dx[b] -= ddx * f; dy[b] -= ddy * f;
      }
      for (let i = 0; i < n; i++) {
        dx[i] -= x[i] * 0.03; dy[i] -= y[i] * 0.03;
        const l = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]); if (l > 0) { const s = Math.min(l, temp) / l; x[i] += dx[i] * s; y[i] += dy[i] * s; }
      }
    }
    return { x, y };
  }
  return { tsId, patId, isLuhmann, lhParent, lhNext, lhBranch, nextLetters, seqId, branchId, natCmp, parseLinks, hashtags, frontMatter, parseFileName, bodyId, mapLinks, tagCounts, layout };
})();

const Zettel = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined" || typeof AFP === "undefined" || !AFP.create) return { core: ZettelCore };
  const C = ZettelCore;
  const IT = LXP("zk.");
  const IW = LXP("w12n."); // wave 12 strings (w12n block in js/i18n/i18n.js)
  const W = window.ZK = { core: C, test: {}, saved: [], perf: {} };
  const $q = $; // core.js
  const $qa = $$;
  const DEF = "default";
  Object.assign(ICONS, {
    zkbox: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M10 15h4M6 7V4h12v3"/>',
    zkgraph: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="9" cy="18" r="2.5"/><path d="M8.3 7 15.6 7.6M7 8.3l1.4 7.3M16.6 10.1l-5.8 6.3"/>',
    zktree: '<path d="M5 4v16M5 8h6M5 14h6M11 14v4h6M11 8h8"/>',
    zkdice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/>',
  });

  /* ======================================================================
     1. SETTINGS AND MODE
     ====================================================================== */
  const OW = () => (typeof OrgWs !== "undefined" && OrgWs && typeof OrgWs.active === "function" ? OrgWs : null);
  const activeWs = () => { const o = OW(); return o ? o.active() : DEF; };
  const cfg = () => Object.assign({ on: false, ws: {}, idStyle: "time", wordLimit: 500, sort: "", sortRev: false }, S.settings.zk || {});
  function setCfg(patch) { S.settings.zk = Object.assign({}, S.settings.zk || {}, patch); saveSettings(); if (typeof renderSide === "function") renderSide(); }
  /** Is Zettelkasten mode on in the open workspace? A workspace's own choice wins over the global switch. */
  function on() { const c = cfg(); const w = c.ws && c.ws[activeWs()]; return typeof w === "boolean" ? w : !!c.on; }
  W.on = on; W.cfg = cfg; W.setCfg = setCfg;

  /* ======================================================================
     2. NOTES AND THE LINK INDEX
     ====================================================================== */
  const TYPES = ["fleeting", "literature", "permanent", "structure"];
  const TYPE_COL = { fleeting: "#DA7B12", literature: "#3570C6", permanent: "#2C8A66", structure: "#8E5BB5" };
  /** A note type's label in the interface language. */
  const typeLabel = t => ({ fleeting: IT("tFleeting", "Fleeting"), literature: IT("tLiterature", "Literature"), permanent: IT("tPermanent", "Permanent"), structure: IT("tStructure", "Structure") }[t] || t);
  const isNote = p => !!(p && p.zk && !p.zk.box && p.zk.id && !p.deletedAt);
  const typeOf = p => (TYPES.includes(p.zk.type) ? p.zk.type : "permanent");
  W.isNote = isNote; W.typeOf = typeOf; // one copy, for the other slip-box files
  const notes = (o = {}) => AFP.pages(o).filter(isNote);
  const allRecords = () => { const m = S.pages || {}; return typeof ownRecords === "function" ? ownRecords(m) : Object.values(m); };
  const takenIds = () => new Set(allRecords().filter(p => p && p.zk && p.zk.id).map(p => String(p.zk.id)));
  const titleOf = p => AFP.titleOf(p);
  /** Markdown → plain text for excerpts and search (comments, link syntax, code and markup removed). */
  const plain = md => String(md || "").replace(/<!--[\s\S]*?-->/g, "").replace(/\[\[page:[^|\]]*(?:\|([^\]]*))?\]\]/g, "$1").replace(/\[\[([^\]\n]+)\]\]/g, "$1").replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`~=]|\[([^\]]*)\]\([^)]*\)/g, (m, t) => t || "").replace(/\s\^[a-z0-9]{4,12}$/gm, "");
  /** Plain text for previews, with [[ID]] links shown as the linked note's title. */
  const plainR = md => plain(String(md || "").replace(/\[\[([^\]\n]+)\]\]/g, m => { const l = C.parseLinks(m)[0]; const q = l && l.kind === "wiki" && IX ? IX.resolve(l) : null; return q ? (l.alias || (String(q.zk.id) === l.first ? l.rest : "") || titleOf(q)) : m; })); // [[Title with spaces]]: the title, not its last words (w11s)
  const words = md => (window.AFE && AFE.stats ? AFE.stats(md).words : (plain(md).match(/\S+/g) || []).length);
  let IX = null, IXK = "", IXhot = false;
  /** Index of the open workspace's notes: by note ID / page id / title, links out and in, tags. Rebuilt when a note changes. */
  function index() {
    // wave 11: within one task the index is reused; checking freshness scans every note, and a list of
    // 200 rows asked once per row (0.5 s with 5,000 notes). Note writes here clear IXK, which ends the reuse at once.
    if (IX && IXK && IXhot) return IX;
    IXhot = true; Promise.resolve().then(() => { IXhot = false; });
    const ns = notes(); let sum = 0; ns.forEach(p => { sum = (sum + (p.updatedAt || 0)) % 1e15; });
    const key = ns.length + ":" + sum + ":" + activeWs();
    if (IX && key === IXK) return IX;
    const byZk = new Map(), byPid = new Map(), byTitle = new Map(), byAlias = new Map(), out = new Map(), inn = new Map(), tags = new Map();
    ns.forEach(p => { byZk.set(String(p.zk.id), p); byPid.set(p.id, p); const t = titleOf(p).toLowerCase(); if (!byTitle.has(t)) byTitle.set(t, p); out.set(p.id, new Set()); inn.set(p.id, new Set()); });
    ns.forEach(p => { (Array.isArray(p.zk.aliases) ? p.zk.aliases : []).forEach(a => { const k = String(a || "").trim().toLowerCase(); if (k && !byAlias.has(k)) byAlias.set(k, p); }); }); // front-matter aliases (Obsidian)
    const resolve = l => (l.kind === "page" ? byPid.get(l.ref) : byZk.get(l.first) || byZk.get(l.inner) || byTitle.get(l.inner.toLowerCase()) || byAlias.get(l.inner.toLowerCase()) || null);
    ns.forEach(p => {
      C.parseLinks(p.body).forEach(l => { const q = resolve(l); if (q && q !== p) { out.get(p.id).add(q.id); inn.get(q.id).add(p.id); } });
      tags.set(p.id, [...new Set((Array.isArray(p.zk.tags) ? p.zk.tags.map(t => String(t).toLowerCase().replace(/^#/, "")) : []).concat(C.hashtags(p.body)))].filter(Boolean));
    });
    IX = { ns, byZk, byPid, byTitle, byAlias, out, inn, tags, resolve }; IXK = key; W.indexBuilds = (W.indexBuilds || 0) + 1;
    return IX;
  }
  W.index = function () { return Layers.run("zk:index", index, arguments, this); }; W.ixCool = () => { IXhot = false; }; // page writes end the reuse
  const byZkId = id => index().byZk.get(String(id)) || null;
  const nextTopLuhmann = taken => { let max = 0; taken.forEach(id => { if (/^\d+$/.test(id) && id.length < 7) max = Math.max(max, +id); }); return String(max + 1); };
  /** A new note id in the configured style (timestamp, Luhmann branch / continuation of o.from, or counter), unused in the slip box. @param {{from?: string, rel?: string}} [o] @param {Set<string>} [taken] */
  function newId(o = {}, taken = takenIds()) {
    const st = cfg().idStyle, now = typeof wallNow === "function" ? wallNow() : new Date();
    if (st === "luhmann") { if (o.from && C.isLuhmann(o.from)) return o.rel === "branch" ? C.branchId(o.from, taken) : C.seqId(o.from, taken); return nextTopLuhmann(taken); }
    return st === "custom" ? C.patId(cfg().idPattern, now, taken) : C.tsId(now, taken);
  }
  W.newId = newId;
  /** The open workspace's "Slip box" container page (created on first use; collapsed in the page tree). */
  function boxPage() {
    let b = AFP.pages().find(p => p.zk && p.zk.box);
    if (!b) { b = AFP.create({ title: IT("box", "Slip box"), icon: "🗃️", soon: true }); b.zk = { box: true }; AFP.update(b.id, { zk: b.zk }); }
    if (S.ui.expanded && S.ui.expanded["pg-" + b.id] === undefined) S.ui.expanded["pg-" + b.id] = false;
    return b;
  }
  /** Create a note: {title, body, type, id, up, rel, src, tags, parentId}. */
  function createNote(f = {}) {
    const box = f.parentId ? null : boxPage();
    const zk = { id: f.id || newId({ from: f.up, rel: f.rel }), type: TYPES.includes(f.type) ? f.type : "fleeting" };
    // a new empty note starts from its type's default template (js/notes/templates-and-daily.js); f.body === "" asks for no template
    const tb = f.body == null && window.W11N && typeof W11N.typeBody === "function" ? W11N.typeBody(zk.type, { title: f.title || "", id: zk.id }) : "";
    const p = AFP.create({ title: f.title || "", body: f.body || tb || "", parentId: f.parentId || box.id, soon: true });
    if (f.up) { zk.up = String(f.up); zk.rel = f.rel === "branch" ? "branch" : "seq"; }
    if (f.src) zk.src = f.src; if (f.tags && f.tags.length) zk.tags = f.tags;
    p.zk = zk; AFP.update(p.id, { zk }); IXK = ""; return p;
  }
  /** Merge fields into a note's zk record (undefined removes one), save and refresh the index. @returns {object|null} the new zk record */
  function setZk(pid, patch) { const p = AFP.get(pid); if (!p || !p.zk) return null; const zk = Object.assign({}, p.zk, patch); Object.keys(zk).forEach(k => zk[k] === undefined && delete zk[k]); AFP.update(pid, { zk }); IXK = ""; return p; }
  /** Turn an existing page into a note (keeps its place in the page tree). */
  function addToBox(pid) { const p = AFP.get(pid); if (!p || (p.zk && p.zk.id)) return p; AFP.update(pid, { zk: { id: newId(), type: "permanent" } }); IXK = ""; return AFP.get(pid); }
  /** Change a note's type (fleeting, literature, permanent, structure); leaving fleeting stamps processed. */
  function setType(pid, type) {
    const p = AFP.get(pid); if (!isNote(p) || !TYPES.includes(type)) return;
    const patch = { type }; if (typeOf(p) === "fleeting" && type !== "fleeting") patch.processed = Date.now();
    if (type !== "literature" && p.zk.src && !Object.values(p.zk.src).some(Boolean)) patch.src = undefined;
    setZk(pid, patch);
  }
  /** Folgezettel parent: from a Luhmann ID (1a2 → 1a) or from up/rel (a branch hangs under its origin; a sequence note beside it). */
  function treeParent(p, ix, depth = 0) {
    if (depth > 50) return null; const id = String(p.zk.id);
    const lp = C.lhParent(id); if (lp && ix.byZk.get(lp)) return ix.byZk.get(lp);
    const u = p.zk.up && p.zk.up !== id ? ix.byZk.get(String(p.zk.up)) : null; if (!u) return null;
    return p.zk.rel === "branch" ? u : treeParent(u, ix, depth + 1);
  }
  /** The Folgezettel tree of the slip box → {roots, kids: Map(parent id → notes)}, from each note's parent in the sequence. */
  function tree() {
    const ix = index(); const kids = new Map(); const roots = [];
    ix.ns.forEach(p => { const par = treeParent(p, ix); if (par && par !== p) { if (!kids.has(par.id)) kids.set(par.id, []); kids.get(par.id).push(p); } else roots.push(p); });
    const cmp = (a, b) => C.natCmp(String(a.zk.id), String(b.zk.id)) || (a.createdAt || 0) - (b.createdAt || 0);
    roots.sort(cmp); kids.forEach(l => l.sort(cmp));
    return { roots, kids };
  }
  /** Create a note next to another (rel "branch" or "next" in the sequence), of the same type (a structure note's gets permanent), and open it. */
  function newRelated(pid, rel) {
    const p = AFP.get(pid); if (!isNote(p)) return null;
    const n = createNote({ type: typeOf(p) === "structure" ? "permanent" : typeOf(p), up: p.zk.id, rel, parentId: p.parentId || null });
    return n;
  }
  // Layers "zk:write" (js/core/render-perf.js); calls in this file use the plain functions
  const zkWrite = f => function () { return Layers.run("zk:write", f, arguments, this); };
  W.createNote = zkWrite(createNote); W.setZk = zkWrite(setZk); W.setType = zkWrite(setType); W.newRelated = zkWrite(newRelated); W.tree = tree; W.addToBox = zkWrite(addToBox); W.boxPage = boxPage;

  /* ---------- links: backlinks with context, unlinked mentions, orphans ---------- */
  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** The wiki link text for a note in the configured link style ([[title]], [[page:id|title]] or [[id title]]). */
  const linkText = p => { const t = String(titleOf(p)).replace(/[[\]|\n]/g, "").trim(), k = S.settings.linkStyle; return k === "title" ? `[[${t}]]` : k === "id" ? `[[page:${p.id}|${t}]]` : `[[${p.zk.id} ${t}]]`; };
  /** Context text for previews: list / quote / heading markers dropped, "#tags" kept (wave 11 audit fix; w11s). */
  const ctxText = md => plainR(String(md || "").split("\n").map(l => l.replace(/^\s*(?:>\s?)+/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "").replace(/^#{1,6}\s+/, "")).join("\n").replace(/(^|[\s(,;])#(?=[\p{L}\p{N}_])/gu, "$1\u0001")).replace(/\u0001/g, "#");
  /** The line of `src` around its link to `target` (link-context preview). */
  function contextOf(src, target) {
    const lines = String(src.body || "").split("\n"); const ix = index();
    for (const ln of lines) { if (C.parseLinks(ln).some(l => ix.resolve(l) === target)) return ctxText(ln).replace(/\s+/g, " ").trim().slice(0, 220); }
    return "";
  }
  /** The notes that link to a note, each with the sentence around the link. */
  function backlinks(pid) { const ix = index(); const t = ix.byPid.get(pid); if (!t) return []; return [...(ix.inn.get(pid) || [])].map(id => ix.byPid.get(id)).filter(Boolean).map(p => ({ p, ctx: contextOf(p, t) })); }
  const PROT = /```[\s\S]*?```|`[^`\n]*`|\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|<[^>\n]+>|^#{1,6} .*$/gm;
  /** Split a body into [text, protected] runs so replacements never touch code, links or tags. */
  function runs(body) { const out = []; let last = 0; const s = String(body || ""); PROT.lastIndex = 0; let m; while ((m = PROT.exec(s))) { if (m.index > last) out.push([s.slice(last, m.index), false]); out.push([m[0], true]); last = m.index + m[0].length; } if (last < s.length) out.push([s.slice(last), false]); return out; }
  const mentionRe = title => new RegExp(`(?<![\\p{L}\\p{N}_])${reEsc(title)}(?![\\p{L}\\p{N}_])`, "iu");
  /** Notes that mention this note's title in plain text without linking it. */
  function unlinked(pid) {
    const ix = index(); const t = ix.byPid.get(pid); if (!t) return []; const title = titleOf(t).trim(); if (title.length < 3) return [];
    const re = mentionRe(title); const linked = ix.inn.get(pid) || new Set();
    return ix.ns.filter(p => p !== t && !linked.has(p.id)).map(p => { const r = runs(p.body).find(([s, prot]) => !prot && re.test(s)); if (!r) return null; const m = re.exec(r[0]); const i = m.index; const a = Math.max(0, i - 60); const ls = r[0].lastIndexOf("\n", i); return { p, ctx: ctxText(r[0].slice(ls >= a ? ls + 1 : a, i + title.length + 60)).replace(/\s+/g, " ").trim() }; }).filter(Boolean);
  }
  /** One-click link: the first plain mention of the target's title in `srcId` becomes [[ID mention]]. */
  function linkMention(srcId, targetId) {
    const p = AFP.get(srcId), t = AFP.get(targetId); if (!isNote(p) || !isNote(t)) return false; const re = mentionRe(titleOf(t).trim()); let done = false;
    const body = runs(p.body).map(([s, prot]) => { if (prot || done) return s; return s.replace(re, m => { done = true; return `[[${t.zk.id} ${m}]]`; }); }).join("");
    if (!done) return false; AFP.update(srcId, { body }); IXK = ""; return true;
  }
  const orphans = () => { const ix = index(); return ix.ns.filter(p => !ix.out.get(p.id).size && !ix.inn.get(p.id).size); };
  const noOutgoing = () => { const ix = index(); return ix.ns.filter(p => !ix.out.get(p.id).size); };
  const unrevisited = () => index().ns.slice().sort((a, b) => (a.zk.seen || a.createdAt || 0) - (b.zk.seen || b.createdAt || 0));
  W.backlinks = backlinks; W.unlinked = unlinked; W.linkMention = zkWrite(linkMention); W.orphans = orphans; W.noOutgoing = noOutgoing; W.unrevisited = unrevisited; W.contextOf = contextOf;

  /* ---------- discovery ---------- */
  function search(q, o = {}) {
    const ws = String(q || "").toLowerCase().split(/\s+/).filter(Boolean); const ix = index();
    let list = ix.ns;
    if (o.type) list = list.filter(p => typeOf(p) === o.type);
    if (o.tag) list = list.filter(p => (ix.tags.get(p.id) || []).some(t => t === o.tag || t.startsWith(o.tag + "/")));
    if (!ws.length) return sortNotes(list, cfg().sort || "modified", cfg().sortRev);
    return sortList(list.map(p => { const src = p.zk.src ? Object.values(p.zk.src).join(" ") : ""; const t = (p.zk.id + " " + titleOf(p)).toLowerCase(); const hay = t + " " + plainR(p.body).toLowerCase() + " " + (ix.tags.get(p.id) || []).join(" ") + " " + src.toLowerCase(); return { p, ok: ws.every(w => hay.includes(w)), s: ws.filter(w => t.includes(w)).length }; })
      .filter(x => x.ok).sort((a, b) => b.s - a.s || (b.p.updatedAt || 0) - (a.p.updatedAt || 0)).map(x => x.p));
  }
  const SORTS = ["modified", "created", "id", "title", "links"];
  /** Sort notes by modified, created, title, id or link count (rev reverses). */
  function sortNotes(list, by, rev) {
    const ix = index(); const lc = p => String(titleOf(p)).toLowerCase(); const deg = p => (ix.out.get(p.id) || new Set()).size + (ix.inn.get(p.id) || new Set()).size;
    const cmp = { modified: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0) || C.natCmp(String(b.zk.id), String(a.zk.id)),
      id: (a, b) => C.natCmp(String(a.zk.id), String(b.zk.id)), title: (a, b) => lc(a).localeCompare(lc(b)) || C.natCmp(String(a.zk.id), String(b.zk.id)), links: (a, b) => deg(b) - deg(a) || (b.updatedAt || 0) - (a.updatedAt || 0) }[SORTS.includes(by) ? by : "modified"];
    const out = list.slice().sort(cmp); return rev ? out.reverse() : out;
  }
  /** Search hits in the chosen sort (unchanged when none was chosen). get(hit) → page. */
  function sortList(hits, get) { const by = cfg().sort; if (!by) return hits; const f = get || (x => x); const ps = sortNotes(hits.map(f), by, cfg().sortRev); const at = new Map(ps.map((p, i) => [p.id, i])); return hits.slice().sort((a, b) => at.get(f(a).id) - at.get(f(b).id)); }
  W.sortNotes = sortNotes; W.sortList = sortList; W.SORTS = SORTS;
  /** A random note other than exceptId (W.test.rand makes it predictable), or null. */
  function randomNote(exceptId) { const ns = index().ns.filter(p => p.id !== exceptId); if (!ns.length) return null; const r = W.test.rand ? W.test.rand() : Math.random(); return ns[Math.floor(r * ns.length) % ns.length]; }
  function tagTree() { const ix = index(); return C.tagCounts(ix.ns.map(p => ix.tags.get(p.id) || [])); }
  W.search = function () { return Layers.run("zk:search", search, arguments, this); }; W.randomNote = randomNote; W.tagTree = tagTree;

  /* ---------- atomicity: split, merge ---------- */
  /** Make `md` (part of note pid) a new note and replace it in the body with a link (used when no live selection exists). */
  function splitText(pid, md, title) {
    const p = AFP.get(pid); if (!isNote(p) || !md || !String(p.body).includes(md)) return null;
    const ttl = title || firstLine(md); const n = createNote({ title: ttl, body: md, type: typeOf(p), up: p.zk.id, rel: "branch", parentId: p.parentId || null });
    AFP.update(pid, { body: String(p.body).replace(md, linkText(n)) }); IXK = ""; return n;
  }
  /** A note title from the first non-empty line of its text (list and to-do markers dropped, 80 characters). */
  const firstLine = md => plain(String(md).split("\n").find(l => l.trim()) || "").replace(/^\s*(\d+[.)]|[-*+]|\[[ xX]\])\s+/, "").trim().slice(0, 80) || IT("untitledNote", "New note");
  /** Merge note `srcId` into `targetId`: bodies joined, tags kept, every link to the source now points at the target; the source goes to the Trash. */
  function merge(targetId, srcId) {
    const t = AFP.get(targetId), s = AFP.get(srcId); if (!isNote(t) || !isNote(s) || t === s) return false;
    const sid = String(s.zk.id), tid = String(t.zk.id);
    const body = String(t.body || "").replace(/\s+$/, "") + `\n\n## ${titleOf(s)}\n\n` + String(s.body || "").trim();
    const tags = [...new Set((t.zk.tags || []).concat(s.zk.tags || []))];
    AFP.update(targetId, { body, zk: Object.assign({}, t.zk, tags.length ? { tags } : {}) });
    const re = new RegExp(`\\[\\[(?:${reEsc(sid)}(?=[\\s|\\]])|page:${reEsc(s.id)}(?=[|\\]]))`, "g");
    allRecords().forEach(p => { if (!p || p.id === srcId || !p.body || !re.test(p.body)) return; re.lastIndex = 0; AFP.update(p.id, { body: p.body.replace(re, m => (m.startsWith("[[page:") ? "[[page:" + t.id : "[[" + tid)) }); re.lastIndex = 0; });
    Object.values(S.tasks).forEach(k => { if (k.zkNote === srcId) { k.zkNote = targetId; k.notes = String(k.notes || "").replace(`[[page:${srcId}|`, `[[page:${targetId}|`); saveTask(k); } });
    setZk(srcId, { mergedInto: tid }); AFP.trash(srcId); IXK = ""; return true;
  }
  W.splitText = splitText; W.merge = merge;

  /* ---------- rename: [[Old title]] links follow the note (Obsidian behaviour) ---------- */
  const LSKIP = /^(page:|view:|task:|project:|toc$)/i;
  /** After a note's title changed: rewrite the [[old title]] links to it across the slip box (and its aliases), optionally toasting the count. @returns {object|null} {notes, links} changed */
  function renameLinks(pid, oldTitle, o = {}) {
    const p = AFP.get(pid); if (!isNote(p)) return null;
    const from = String(oldTitle || "").trim(), raw = String(p.title || "").trim(); if (!from || !raw || from === raw) return null;
    IXK = ""; const ix = index(); const lf = from.toLowerCase();
    if (ix.ns.some(q => q !== p && titleOf(q).trim().toLowerCase() === lf) || (ix.byAlias.get(lf) && ix.byAlias.get(lf) !== p)) return null; // those links now mean another note
    const to = /[[\]|#^\n]/.test(raw) ? `${p.zk.id} ${raw.replace(/[[\]|#^\n]/g, " ").replace(/\s+/g, " ").trim()}` : raw;
    let count = 0; const changes = [];
    allRecords().forEach(g => {
      if (!g || !g.id || typeof g.body !== "string" || !g.body.includes("[[")) return;
      const nb = C.mapLinks(g.body, inner => {
        const bar = inner.indexOf("|"); const tgt = bar < 0 ? inner : inner.slice(0, bar); const hash = tgt.indexOf("#");
        const base = (hash < 0 ? tgt : tgt.slice(0, hash)).trim(); if (base.toLowerCase() !== lf || LSKIP.test(base)) return null;
        if (ix.byZk.get(base) || ix.byZk.get(base.split(" ")[0])) return null; // resolves by ID, not by title
        count++; return to + (hash < 0 ? "" : tgt.slice(hash).trimEnd()) + (bar < 0 ? "" : inner.slice(bar));
      });
      if (nb !== g.body) changes.push({ id: g.id, before: g.body, after: nb });
    });
    if (!changes.length) return { count: 0, changes, undo: () => {} };
    changes.forEach(c => AFP.update(c.id, { body: c.after }, true)); IXK = "";
    const undo = () => {
      changes.forEach(c => { const g = AFP.get(c.id); if (g && g.body === c.after) AFP.update(c.id, { body: c.before }, true); });
      const q = AFP.get(pid); if (q && String(q.title || "").trim() === raw) AFP.update(pid, { title: String(oldTitle) }); else if (window.W9P && W9P.flush) W9P.flush();
      IXK = ""; if (typeof scheduleRender === "function") scheduleRender();
    };
    if (o.toast) toast(IT("renamedLinks", "{count, plural, one {Updated # link} other {Updated # links}} to “{title}”.", { count, title: raw }), undo);
    return { count, changes, undo };
  }
  /** Rename a note and rewrite [[Title]] links to it. */
  function renameNote(pid, title, o = {}) { const p = AFP.get(pid); if (!isNote(p)) return null; const old = p.title || ""; AFP.update(pid, { title: String(title || "").slice(0, 300) }); return renameLinks(pid, old, o); }
  W.renameLinks = renameLinks; W.renameNote = renameNote;
  // the title field: remember the title when it gets focus, rewrite links once the edit is done (blur, Enter, leaving the page)
  let renPend = null;
  /** Apply the pending title rename (renameLinks) once the title field loses focus or the page changes. */
  const commitRename = () => { const r = renPend; renPend = null; if (!r) return; const p = AFP.get(r.pid); if (p && String(p.title || "").trim() !== String(r.title).trim()) renameLinks(r.pid, r.title, { toast: true }); };
  document.addEventListener("focusin", e => { const el = e.target; const id = el && el.dataset && el.dataset.afpTitle; if (!id) return; if (renPend && renPend.pid !== id) commitRename(); const p = AFP.get(id); if (isNote(p) && !renPend) renPend = { pid: id, title: p.title || "" }; }, true);
  document.addEventListener("focusout", e => { const el = e.target; const id = el && el.dataset && el.dataset.afpTitle; if (id && renPend && renPend.pid === id) setTimeout(() => { const a = document.activeElement; if (!(a && a.dataset && a.dataset.afpTitle === id)) commitRename(); }, 0); }, true);
  AFTER.push(() => { if (!renPend) return; const a = document.activeElement; if (!(a && a.dataset && a.dataset.afpTitle === renPend.pid)) commitRename(); });

  /* ---------- tasks bridge ---------- */
  /** Lines of a note that can become tasks (text outside code, without block tokens). */
  function taskLines(body) {
    const out = []; let code = false;
    String(body || "").split("\n").forEach((ln, i) => { if (/^\s*```/.test(ln)) { code = !code; return; } if (code || !ln.trim() || /^\s*\[\[(page|view|toc)[^\]]*\]\]\s*$/.test(ln) || /^\s*(---|<\/?\w)/.test(ln)) return; const text = plain(ln).replace(/^\s*(\d+[.)]|[-*+]|\[[ xX]\])\s+/, "").replace(/^\s*\[[ xX]\]\s+/, "").replace(/\s+/g, " ").trim(); if (text) out.push({ i, text }); });
    return out;
  }
  /** Turn a to-do line of a note into a task linked back to the note, ticking the line. @returns {object|null} the task */
  function lineToTask(pid, lineIdx) {
    const p = AFP.get(pid); if (!isNote(p)) return null; const l = taskLines(p.body).find(x => x.i === +lineIdx); if (!l) return null;
    const t = createTask({ title: l.text.slice(0, 500), notes: `[[page:${p.id}|${String(titleOf(p)).replace(/[\]|\n]/g, "")}]]`, status: "inbox", zkNote: p.id });
    return t;
  }
  const noteTasks = (pid, o = {}) => all().filter(t => t.zkNote === pid && (o.done || isOpen(t)));
  W.taskLines = taskLines; W.lineToTask = lineToTask; W.noteTasks = noteTasks;

  /* ---------- import / export ---------- */
  const FM_KNOWN = "id zettel title tags keywords tag aliases alias type zktype author year url page source branch-of follows created modified updated date".split(" ");
  const TYPE_ALIASES = { fleeting: "fleeting", inbox: "fleeting", literature: "literature", lit: "literature", source: "literature", reference: "literature", permanent: "permanent", main: "permanent", evergreen: "permanent", structure: "structure", index: "structure", hub: "structure", moc: "structure" };
  const ATT_MAX = 2 * 1024 * 1024;
  const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif", ico: "image/x-icon", pdf: "application/pdf", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", ogv: "video/ogg" };
  const extOf = n => ((/\.([A-Za-z0-9]{1,8})$/.exec(String(n)) || [])[1] || "").toLowerCase();
  const isNoteFile = n => /\.(md|markdown|txt)$/i.test(n);
  const hiddenPath = n => /(^|\/)(\.|__MACOSX)/.test(n);
  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  /** Normalise a relative path (., .. and empty parts resolved). */
  const normPath = p => { const out = []; String(p).split("/").forEach(x => { if (!x || x === ".") return; if (x === "..") out.pop(); else out.push(x); }); return out.join("/"); };
  /** Import Markdown files (an Obsidian / Zettlr / plain folder or ZIP) as slip-box notes: front matter (id, title, type, tags, aliases, source), ids kept or assigned, attachments, and links rewritten to the new notes; returns the notes made. */
  function importFiles(files) {
    const taken = takenIds(); const batch = new Set(); const made = []; const byOld = new Map(), byName = new Map(), byTitle = new Map(), byAlias = new Map();
    files = (files || []).filter(f => f && f.name && !hiddenPath(f.name));
    files.filter(f => isNoteFile(f.name) && f.text != null).forEach(f => {
      const base = f.name.split("/").pop().replace(/\.(md|markdown|txt)$/i, "");
      const fm = C.frontMatter(f.text); const meta = fm.meta; const fn = C.parseFileName(base);
      let body = fm.body.replace(/^\n+/, ""); let title = String(meta.title || "").trim();
      const h = /^#\s+(.+)\n?/.exec(body); if (h) { if (!title) title = h[1].trim(); if (h[1].trim() === title) body = body.slice(h[0].length).replace(/^\n+/, ""); }
      if (!title) title = fn.title || base;
      const rx = cfg().idRegex ? W11Query.safeRegex(cfg().idRegex).re : null; const rf = t => { const x = rx && rx.exec(t); return x ? x[1] || x[0] : ""; };
      let old = String(meta.id || meta.zettel || fn.id || rf(base) || rf(body.replace(/```[\s\S]*?```|`[^`\n]*`|\[\[[^\]\n]*\]\]/g, " ")) || C.bodyId(body) || "").trim(); let id = old;
      if (!id || taken.has(id) || batch.has(id)) id = newId({}, new Set([...taken, ...batch]));
      batch.add(id);
      const tagv = [].concat(meta.tags || [], meta.keywords || [], meta.tag || []).flatMap(t => String(t).split(/[,\s]+/)).map(t => t.replace(/^#/, "").toLowerCase()).filter(Boolean);
      const aliases = [...new Set([].concat(meta.aliases || [], meta.alias || []).map(a => String(a).replace(/[[\]|\n]/g, "").trim().slice(0, 300)).filter(Boolean))];
      const tv = String(meta.type || meta.zktype || "").toLowerCase(); let type = TYPE_ALIASES[tv] || "";
      const src = {}; ["author", "year", "url", "page"].forEach(k => { if (meta[k] && !Array.isArray(meta[k])) src[k] = String(meta[k]).slice(0, 300); }); if (meta.source && !Array.isArray(meta.source)) src.title = String(meta.source).slice(0, 300);
      if (!type) type = Object.keys(src).length ? "literature" : "permanent";
      const upv = meta["branch-of"] || meta.follows; const up = upv && !Array.isArray(upv) ? String(upv).trim() : "";
      const props = {}; Object.keys(meta).forEach(k => { if (!FM_KNOWN.includes(k) && Object.keys(props).length < 50) props[k.slice(0, 40)] = Array.isArray(meta[k]) ? meta[k].map(v => String(v).slice(0, 300)) : String(meta[k]).slice(0, 1000); }); // row 128: other keys become note properties
      made.push({ props, old, id, title, body, tags: [...new Set(tagv)], aliases, type, src: Object.keys(src).length ? src : null, base, path: f.name, up, rel: meta["branch-of"] ? "branch" : "seq" });
    });
    made.forEach(m => { if (m.old) byOld.set(m.old, m); byName.set(m.base.toLowerCase(), m); byTitle.set(m.title.toLowerCase(), m); m.aliases.forEach(a => { if (!byAlias.has(a.toLowerCase())) byAlias.set(a.toLowerCase(), m); }); });
    // attachments: by path and by file name (Obsidian finds ![[name.png]] anywhere in the vault)
    const u8 = d => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : Array.isArray(d) ? Uint8Array.from(d) : null); // {length} alone: a file too big to read
    const atts = files.filter(f => !isNoteFile(f.name) && f.data && (f.data.length != null || f.data.byteLength != null)).map(f => ({ path: normPath(f.name), name: f.name.split("/").pop(), data: u8(f.data), size: f.data.length != null ? f.data.length : f.data.byteLength, type: f.type || MIME[extOf(f.name)] || "application/octet-stream", url: null }));
    const attByName = new Map(); atts.forEach(a => { const k = a.name.toLowerCase(); if (!attByName.has(k)) attByName.set(k, a); });
    const stats = { notes: 0, attachments: 0, skipped: 0 }; const used = new Set(), big = new Set();
    const findAtt = (notePath, ref) => {
      let r = String(ref || "").trim().replace(/^<|>$/g, ""); try { r = decodeURIComponent(r); } catch (e) { /* keep */ }
      if (!r || /^[a-z][a-z0-9+.-]*:/i.test(r) || isNoteFile(r) || !extOf(r)) return null;
      const dir = String(notePath).split("/").slice(0, -1).join("/"); const lr = normPath(r).toLowerCase();
      return atts.find(a => a.path.toLowerCase() === normPath(dir + "/" + r).toLowerCase()) || atts.find(a => a.path.toLowerCase() === lr || a.path.toLowerCase().endsWith("/" + lr)) || attByName.get(r.split("/").pop().toLowerCase()) || null;
    };
    // Files over 2 MB (wave 12, w12n): kept as separate files in the device's large-file store (js/tasks/attachments-large.js, IndexedDB,
    // up to its per-device cap) and linked as attachment:<id>; the note records them in page.attachments. Without that store,
    // or past the cap, they stay as text as before.
    const store = window.W7D && W7D.files && W7D.files.putFile ? W7D.files : null; const cap = store ? store.capMB() * 1024 * 1024 : 0;
    const urlOf = a => {
      if (a.data && a.size > ATT_MAX && store && a.size <= cap) { used.add(a); if (!a.att) a.att = "zka" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); return "attachment:" + a.att; }
      if (!a.data || a.size > ATT_MAX) { big.add(a); return null; } used.add(a); if (!a.url) a.url = `data:${a.type};base64,${b64(a.data)}`; return a.url; };
    const kindOf = a => (/^image\//.test(a.type) ? "image" : /^video\//.test(a.type) ? "video" : /^audio\//.test(a.type) ? "audio" : a.type === "application/pdf" ? "pdf" : "file");
    const clean = t => String(t).replace(/[[\]\n]/g, "").trim();
    made.forEach(m => {
      if (!atts.length) return;
      m.body = m.body.split("\n").map(ln => {
        const alone = /^\s*!?\[\[[^\]\n]+\]\]\s*$/.test(ln) || /^\s*!?\[[^\]\n]*\]\([^)\n]+\)\s*$/.test(ln);
        const embed = (a, label, bang) => { const u = urlOf(a); if (!u) return null; if (a.att) (m.big || (m.big = new Set())).add(a); const k = kindOf(a); const nm = clean(label || a.name); // label null: ![[file]] without alt text
          if (bang && k === "image") return `![${clean(label != null ? label : a.name.replace(/\.[^.]+$/, ""))}](${u})`;
          return alone && bang ? `[${nm}](${u} "${k}")` : `[${nm}](${u})`; };
        return ln.replace(/(!?)\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g, (all0, bang, inner, alias) => { const a = findAtt(m.path, inner); if (!a) return all0; const lab = alias && !/^\d+(x\d+)?$/.test(alias.trim()) ? alias : null; return embed(a, lab, !!bang) || all0; })
          .replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+|<[^>\n]+>)(?:\s+"[^"\n]*")?\)/g, (all0, bang, t, u) => { if (/^data:/i.test(u)) return all0; const a = findAtt(m.path, u); if (!a) return all0; return embed(a, t, !!bang) || all0; });
      }).join("\n");
    });
    stats.attachments = used.size; stats.skipped = big.size;
    made.forEach(m => {
      m.body = m.body.replace(/\[\[([^\]\n|#]+)(#[^\]\n|]*)?(?:\|([^\]\n]+))?\]\]/g, (all0, inner, frag, alias) => { frag = frag && frag.length > 1 ? frag.replace(/[[\]|\n]/g, "") : ""; // the #heading / #^block part is kept (wave 11)
        const s = inner.trim(); if (/^(page|view|task|project):/i.test(s)) return all0; const first = s.split(/\s+/)[0];
        const viaAlias = !byOld.get(s) && !byOld.get(first) && !byName.get(s.toLowerCase()) && !byTitle.get(s.toLowerCase()) ? byAlias.get(s.toLowerCase()) : null;
        const q = byOld.get(s) || byOld.get(first) || byName.get(s.toLowerCase()) || byTitle.get(s.toLowerCase()) || viaAlias || null;
        if (!q) return all0; const byId = q.old && (s === q.old || s.startsWith(q.old + " ")); const label = String(alias || (byId ? s.slice(q.old.length).trim() : viaAlias ? s : q.title)).replace(/[[\]|\n]/g, "").trim(); return label ? `[[${q.id} ${label}${frag}]]` : `[[${q.id}${frag}]]`;
      }).replace(/(?<!!)\[([^\]\n]+)\]\(([^)\s]+\.md)\)/gi, (all0, t, u) => { if (/^[a-z]+:/i.test(u)) return all0; let k = u; try { k = decodeURIComponent(u); } catch (e) {} const q = byName.get(k.split("/").pop().replace(/\.md$/i, "").toLowerCase()); return q ? `[[${q.id} ${t.replace(/[[\]|\n]/g, "")}]]` : all0; });
    });
    // Folgezettel origin: branch-of / follows name an ID of this batch (possibly renumbered) or a note already in the box
    made.forEach(m => { if (!m.up) return; const q = byOld.get(m.up); m.upId = q ? q.id : taken.has(m.up) ? m.up : ""; if (m.upId === m.id) m.upId = ""; });
    const box = boxPage();
    const pages = made.map(m => { const p = AFP.create({ title: m.title, body: m.body, parentId: box.id, soon: true }); p.zk = Object.assign({ id: m.id, type: m.type }, m.tags.length ? { tags: m.tags } : {}, m.aliases.length ? { aliases: m.aliases } : {}, m.src ? { src: m.src } : {}, m.upId ? { up: m.upId, rel: m.rel } : {}, Object.keys(m.props).length ? { props: m.props } : {}); return p; });
    pages.forEach(p => AFP.update(p.id, { zk: p.zk }, true)); if (window.W9P && W9P.flush) W9P.flush(); IXK = "";
    // large attachments: the record on the note (syncs; the file itself stays on this device), then the bytes into the store
    const did = window.TrellisStorage && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser"; let dname = ""; try { dname = (TrellisStorage.meta && TrellisStorage.meta.get("deviceName", "")) || ""; } catch (e) { /* none */ }
    const toStore = [];
    made.forEach((m, i) => { if (!m.big || !m.big.size) return; const recs = [...m.big].map(a => ({ id: a.att, name: a.name, size: a.size, type: a.type, local: "idb", device: did, deviceName: dname, addedAt: Date.now() })); AFP.update(pages[i].id, { attachments: recs }, true); m.big.forEach(a => { if (!toStore.some(x => x.att === a.att)) toStore.push(a); }); });
    stats.large = toStore.length; stats.notes = pages.length; W.lastImport = stats;
    stats.stored = toStore.length ? storeLarge(toStore) : Promise.resolve(0);
    return pages;
  }
  /** Put imported files into the large-file store (IndexedDB, js/tasks/attachments-large.js) and make blob: URLs for this session. */
  async function storeLarge(list) {
    const F = window.W7D && W7D.files; if (!F) return 0; let n = 0;
    for (const a of list) { try { const blob = new Blob([a.data], { type: attMime(a.type) }); await F.putFile(a.att, blob); if (F.urls && !F.urls.has(a.att)) F.urls.set(a.att, URL.createObjectURL(blob)); n++; } catch (e) { console.error(e); } }
    if (n && /^page-/.test(String(S.route || ""))) scheduleRender();
    return n;
  }
  const safeName = s => String(s || "").replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  /** A note as Markdown with YAML front matter (id, title, type, tags, aliases, source, dates, sequence links) for export. */
  function noteMd(p) {
    const ix = index(); const z = p.zk; const tags = ix.tags.get(p.id) || [];
    let fm = `---\nid: "${z.id}"\ntitle: "${String(titleOf(p)).replace(/"/g, '\\"')}"\ntype: ${typeOf(p)}\n`;
    if (tags.length) fm += `tags: [${tags.join(", ")}]\n`;
    if (z.src) ["author", "title", "year", "url", "page"].forEach(k => { if (z.src[k]) fm += `${k === "title" ? "source" : k}: "${String(z.src[k]).replace(/"/g, '\\"')}"\n`; });
    if (Array.isArray(z.aliases) && z.aliases.length) fm += `aliases: [${z.aliases.map(a => `"${String(a).replace(/"/g, '\\"')}"`).join(", ")}]\n`;
    if (z.up) fm += `${z.rel === "branch" ? "branch-of" : "follows"}: "${z.up}"\n`;
    const qv = v => (typeof v === "string" ? `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"` : String(v));
    Object.entries(z.props || {}).forEach(([k, v]) => { if (/^[A-Za-z_][\w-]*$/.test(k) && !FM_KNOWN.includes(k.toLowerCase()) && v !== "" && v != null) fm += `${k}: ${Array.isArray(v) ? `[${v.map(qv).join(", ")}]` : qv(v)}\n`; });
    fm += `created: ${new Date(p.createdAt || Date.now()).toISOString()}\n---\n\n`;
    const body = String(p.body || "").replace(/\[\[page:([A-Za-z0-9_-]+)(?:\|([^\]\n]*))?\]\]/g, (m, id, l) => { const q = ix.byPid.get(id); if (q) return `[[${q.zk.id} ${l || titleOf(q)}]]`; const g = AFP.get(id); return g ? (l || titleOf(g)) : l || ""; }).replace(/\[\[(view:[^\]]+|toc)\]\]\n?/g, "");
    const md = `${fm}# ${titleOf(p)}\n\n${body.trim()}\n`;
    return typeof W.noteMdExt === "function" ? W.noteMdExt(p, md) : md; // js/notes/citations.js: References section
  }
  /** Export the whole slip box as a ZIP of Markdown notes. */
  function exportZip() {
    const files = index().ns.map(p => ({ name: safeName(`${p.zk.id} ${titleOf(p)}`) + ".md", data: noteMd(p) }));
    const name = `slip-box-${typeof today === "function" ? today() : "export"}.zip`;
    deliver(name, Zip.write(files), "application/zip"); return files;
  }
  /** Save a slip-box export (W.saved keeps it for the tests; W.test.noDownload skips the download) as a file through core.js saveDownload, toasting saved or not saved. @param {string} filename @param {string|Uint8Array} data @param {string} type */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, bytes: data });
    if (W.test.noDownload) return;
    saveDownload(filename, new Blob([data], { type }), type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  W.importFiles = function () { return Layers.run("zk:importFiles", importFiles, arguments, this); }; W.exportZip = exportZip; W.noteMd = noteMd;

  /* ======================================================================
     3. GRAPH (canvas, own force-directed layout)
     ====================================================================== */
  const G = { cache: null, key: "", view: null, viewKey: "", mode: "notes" };
  // q: text filter, orphans: show notes without links, size / link: node and line scale, arrows, rep / dist: layout forces (w12n)
  const gui = () => { const k = G.mode === "all" ? "omG" : "zkG"; S.ui[k] = Object.assign({ color: "type", types: {}, tag: "", depth: 1, center: null, q: "", orphans: true, size: 1, link: 1, arrows: false, rep: 1, dist: 1, titles: true, icons: false, rels: true, files: false, cluster: false }, S.ui[k] || {}); return S.ui[k]; };
  /** A stable colour for a string (tag or cluster) from the palette. */
  const hashCol = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; const P = typeof PALETTE !== "undefined" ? PALETTE : ["#2C6A55", "#3570C6", "#8E5BB5", "#C2477A", "#CF3E33", "#DA7B12"]; return P[h % P.length]; };
  /* Colour groups by search (FULL-ZETTELKASTEN 50, as Obsidian's graph groups): each group is a slip-box search
     ("tag:ai", "type:literature", words …) with a colour, kept in settings.zk.gGroups (synced); a note takes the colour of the
     first group it matches, else grey. */
  const GREY = "#8A8F98";
  const gGroups = () => (Array.isArray(cfg().gGroups) ? cfg().gGroups : []).filter(g => g && typeof g.q === "string");
  /** A note → its colour under the query groups (each group's search runs once per graph build). */
  function queryColours() {
    const sets = gGroups().filter(g => g.q.trim()).map(g => { let ids = new Set(); try { ids = new Set(W.search(g.q).map(p => p.id)); } catch (e) { /* a bad query matches nothing */ } return { ids, color: /^#[0-9a-f]{6}$/i.test(g.color || "") ? g.color : hashCol(g.q) }; });
    return p => { const g = sets.find(x => x.ids.has(p.id)); return g ? g.color : GREY; };
  }
  /** The group editor shown under the graph bar when colouring by search. */
  const groupsHTML = () => `<div class="zk-ggroups" role="group" aria-label="${esc(IW("gGroups", "Colour groups"))}">${gGroups().map((g, i) => `<div class="zk-ggrp"><input type="color" class="zk-gcol" data-act-change="zk-gg-col" data-v="${i}" value="${esc(/^#[0-9a-f]{6}$/i.test(g.color || "") ? g.color : hashCol(g.q))}" aria-label="${esc(IW("gGroupCol", "Group colour"))}"><input type="search" class="ctl sm" data-act-change="zk-gg-q" data-v="${i}" value="${esc(g.q)}" placeholder="${esc(IW("gGroupPh", "Search, e.g. tag:ai or type:literature"))}" aria-label="${esc(IW("gGroupQ", "Group search"))}"><button type="button" class="icon-btn sm" data-act="zk-gg-del" data-v="${i}" aria-label="${esc(IW("gGroupDel", "Remove group"))}">×</button></div>`).join("")}<button type="button" class="btn sm" data-act="zk-gg-add">${esc(IW("gGroupAdd", "Add colour group"))}</button><span class="muted zk-small">${esc(IW("gGroupHelp", "A note takes the colour of the first group it matches."))}</span></div>`;
  const setGroups = list => { setCfg({ gGroups: list.slice(0, 20) }); renderBody(); };
  ACT["zk-gg-add"] = () => setGroups(gGroups().concat([{ q: "", color: hashCol(String(gGroups().length + 1)) }]));
  ACT["zk-gg-del"] = el => setGroups(gGroups().filter((g, i) => i !== +el.dataset.v));
  ACT["zk-gg-q"] = el => setGroups(gGroups().map((g, i) => (i === +el.dataset.v ? Object.assign({}, g, { q: String(el.value || "").slice(0, 200) }) : g)));
  ACT["zk-gg-col"] = el => setGroups(gGroups().map((g, i) => (i === +el.dataset.v ? Object.assign({}, g, { color: el.value }) : g)));
  /** Graph data for the current filters: {nodes:[{p, color}], edges:[[a,b]]}; a local graph keeps the centre note and depth 1–2. */
  function graphData() {
    if (G.mode === "all") return W.objGraph ? W.objGraph(gui()) : { nodes: [], edges: [], bi: [], center: null };
    const ix = index(); const u = gui(); const offT = TYPES.filter(t => u.types[t] === false);
    let list = ix.ns.filter(p => !offT.includes(typeOf(p)));
    if (u.tag) list = list.filter(p => (ix.tags.get(p.id) || []).some(t => t === u.tag || t.startsWith(u.tag + "/")));
    if (u.orphans === false) list = list.filter(p => ix.out.get(p.id).size || ix.inn.get(p.id).size);
    const gq = String(u.q || "").trim().toLowerCase(); const c0 = u.center && ix.byPid.get(u.center);
    if (gq) list = list.filter(p => (c0 && p === c0) || (p.zk.id + " " + titleOf(p) + " " + (ix.tags.get(p.id) || []).map(t => "#" + t).join(" ")).toLowerCase().includes(gq));
    let keep = new Set(list.map(p => p.id));
    const c = u.center && ix.byPid.get(u.center);
    if (c) {
      const near = new Set([c.id]); let front = [c.id];
      for (let d = 0; d < Math.max(1, Math.min(5, Math.round(+u.depth) || 1)); d++) { const nx = []; front.forEach(id => { [...ix.out.get(id), ...ix.inn.get(id)].forEach(q => { if (!near.has(q) && keep.has(q)) { near.add(q); nx.push(q); } }); }); front = nx; }
      keep = near;
    }
    const nodes = ix.ns.filter(p => keep.has(p.id)); const at = new Map(nodes.map((p, i) => [p.id, i])); const edges = []; const seen = new Map();
    // edges[k] = [from, to] in link direction; bi[k]: the notes link both ways (arrows at both ends)
    const bi = []; nodes.forEach((p, i) => ix.out.get(p.id).forEach(q => { const j = at.get(q); if (j == null) return; const k = i < j ? i + ":" + j : j + ":" + i; if (!seen.has(k)) { seen.set(k, edges.length); edges.push([i, j]); bi.push(false); } else if (edges[seen.get(k)][0] !== i) bi[seen.get(k)] = true; }));
    const deg = new Array(nodes.length).fill(0); edges.forEach(([a, b]) => { deg[a]++; deg[b]++; });
    const qc = u.color === "query" ? queryColours() : null;
    return { nodes: nodes.map((p, i) => ({ p, deg: deg[i], color: qc ? qc(p) : u.color === "tag" ? ((ix.tags.get(p.id) || [])[0] ? hashCol((ix.tags.get(p.id) || [])[0].split("/")[0]) : "#8A8F98") : TYPE_COL[typeOf(p)] })), edges, bi, center: c ? c.id : null };
  }
  /** Lay out the graph (force-directed, cached per node set and settings) → {nodes, edges, x, y}. */
  function computeGraph() {
    const d = graphData(); const u = gui(); const lo = { rep: +u.rep || 1, dist: +u.dist || 1 };
    const key = d.nodes.map(n => n.p.id).join(",") + "|" + d.edges.length + "|" + d.center + "|" + lo.rep + "|" + lo.dist;
    if (G.cache && key === G.key) { G.cache.nodes = d.nodes; G.cache.bi = d.bi; return G.cache; }
    const prev = G.cache ? new Map(G.cache.nodes.map((n, i) => [n.p.id, [G.cache.x[i], G.cache.y[i]]])) : null;
    const relayout = G.cache && G.lo && (G.lo.rep !== lo.rep || G.lo.dist !== lo.dist); G.lo = lo; if (relayout) G.pins = new Map();
    const init = prev && !relayout ? d.nodes.map(n => (G.pins && G.pins.get(n.p.id)) || prev.get(n.p.id)) : null;
    const pin = L => { if (G.pins && G.pins.size) d.nodes.forEach((n, i) => { const q = G.pins.get(n.p.id); if (q) { L.x[i] = q[0]; L.y[i] = q[1]; } }); return L; }; // dragged notes stay where they were put
    // wave 11: a large graph is laid out in a worker (1.6 s for 5,000 notes would freeze the page); a quick
    // provisional layout shows at once and the canvas redraws when the worker answers
    if (d.nodes.length > 600 && typeof W11P !== "undefined" && typeof W11P.layoutAsync === "function") {
      const t0 = performance.now(); const L0 = pin(C.layout(d.nodes.length, d.edges, Object.assign({ init, iterations: 8 }, lo))); W.perf.layout = performance.now() - t0;
      G.cache = Object.assign(d, { x: L0.x, y: L0.y, pending: true }); G.key = key;
      W11P.layoutAsync(C.layout, d.nodes.length, d.edges, Object.assign({ init }, lo)).then(L => {
        if (!L || G.key !== key || !G.cache) return; pin(L); G.cache.x = L.x; G.cache.y = L.y; G.cache.pending = false; G.viewKey = ""; W.perf.layoutAsync = L.ms;
        const cv = $q("#zk-canvas"); if (cv) drawGraph(cv);
      });
      return G.cache;
    }
    const t0 = performance.now(); const L = pin(C.layout(d.nodes.length, d.edges, Object.assign({ init }, lo))); W.perf.layout = performance.now() - t0;
    G.cache = Object.assign(d, { x: L.x, y: L.y }); G.key = key; return G.cache;
  }
  const cssVar = (n, fb) => { try { return getComputedStyle(document.body).getPropertyValue(n).trim() || fb; } catch (e) { return fb; } };
  /** The scale and offset that fit the laid-out graph into a w × h canvas. */
  function fitView(g, w, h) {
    if (!g.nodes.length) return { s: 1, tx: w / 2, ty: h / 2 };
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < g.nodes.length; i++) { a = Math.min(a, g.x[i]); b = Math.min(b, g.y[i]); c = Math.max(c, g.x[i]); d = Math.max(d, g.y[i]); }
    const s = Math.min(4, Math.min((w - 40) / Math.max(1, c - a), (h - 40) / Math.max(1, d - b))); return { s, tx: w / 2 - ((a + c) / 2) * s, ty: h / 2 - ((b + d) / 2) * s };
  }
  /** Draw the graph on its canvas: edges, nodes sized by links, colours by type / tag / cluster, labels at enough zoom, the hovered node and its neighbours highlighted. */
  function drawGraph(cv) {
    const g = G.cache; if (!cv || !g) return; const t0 = performance.now();
    const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth || 300, h = cv.clientHeight || 300;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const vk = G.key + "|" + w + "x" + h; if (!G.view || G.viewKey !== G.key) { G.view = fitView(g, w, h); G.viewKey = G.key; }
    const v = G.view; const x = cv.getContext("2d"); if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    const u = gui(); const ns = Math.max(0.3, Math.min(3, +u.size || 1)), lw = Math.max(0.3, Math.min(4, +u.link || 1)); const rad = n => Math.min(10, 3 + Math.sqrt(n.deg) * 1.4) * ns;
    x.strokeStyle = cssVar("--muted", "#888"); x.globalAlpha = g.nodes.length > 400 ? 0.25 : 0.45; x.lineWidth = lw;
    const hid = k => g.nodes[g.edges[k][0]].hub || g.nodes[g.edges[k][1]].hub; // cluster hubs (mode "all") are not drawn
    [false, true].forEach(dash => { x.beginPath(); x.setLineDash(dash ? [4, 3] : []); g.edges.forEach(([a, b], k) => { if (hid(k) || !!(g.rel && g.rel[k]) !== dash) return; x.moveTo(g.x[a] * v.s + v.tx, g.y[a] * v.s + v.ty); x.lineTo(g.x[b] * v.s + v.tx, g.y[b] * v.s + v.ty); }); x.stroke(); });
    x.setLineDash([]);
    if (u.arrows && g.edges.length <= 4000) { // arrowheads at the linked note (both ends when the notes link each other)
      x.fillStyle = cssVar("--muted", "#888"); x.beginPath();
      const head = (a, b) => { const ax = g.x[a] * v.s + v.tx, ay = g.y[a] * v.s + v.ty, bx = g.x[b] * v.s + v.tx, by = g.y[b] * v.s + v.ty; const L = Math.hypot(bx - ax, by - ay); if (L < 1) return; const ux = (bx - ax) / L, uy = (by - ay) / L; const r = rad(g.nodes[b]) + 1.5, hs = 4 + lw * 1.5; const tx = bx - ux * r, ty = by - uy * r; x.moveTo(tx, ty); x.lineTo(tx - ux * hs - uy * hs * 0.55, ty - uy * hs + ux * hs * 0.55); x.lineTo(tx - ux * hs + uy * hs * 0.55, ty - uy * hs - ux * hs * 0.55); x.closePath(); };
      g.edges.forEach(([a, b], k) => { if (hid(k)) return; head(a, b); if (g.bi && g.bi[k]) head(b, a); }); x.fill();
    }
    x.globalAlpha = 1;
    const fg = cssVar("--fg", "#222"), acc = cssVar("--accent", "#2C6A55"); const labels = u.titles !== false && (g.nodes.length <= 60 || v.s > 1.6);
    x.font = "11px " + (cssVar("--f-body", "sans-serif") || "sans-serif"); x.textAlign = "left"; x.textBaseline = "alphabetic";
    const cand = [];
    g.nodes.forEach((n, i) => {
      const sx = g.x[i] * v.s + v.tx, sy = g.y[i] * v.s + v.ty; if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) return;
      if (n.hub) return;
      const r = rad(n); x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fillStyle = n.color; x.fill();
      if (u.icons && n.icon) { x.save(); x.font = Math.round(Math.max(10, r * 1.7)) + "px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(n.icon, sx, sy + 0.5); x.restore(); }
      const hot = n.p.id === g.center || n.p.id === G.hover; if (hot) { x.lineWidth = 2; x.strokeStyle = acc; x.stroke(); }
      if (labels || hot) cand.push({ n, sx, sy, r, pri: n.p.id === G.hover ? 2 : n.p.id === g.center ? 1 : 0 });
    });
    // Labels (wave 11 audit fix, w11s): most important first (hover, centre, then most linked); a label that would overlap one
    // already placed is skipped; long titles end in "…" (the hovered note shows its full title, also in the tooltip); every
    // label is shifted to stay inside the canvas instead of being cut at the edge.
    const fit = (t, max) => { if (x.measureText(t).width <= max) return t; let lo = 0, hi = t.length; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (x.measureText(t.slice(0, mid).trimEnd() + "…").width <= max) lo = mid; else hi = mid - 1; } return t.slice(0, lo).trimEnd() + "…"; };
    cand.sort((a, b) => b.pri - a.pri || b.n.deg - a.n.deg);
    const placed = []; const maxW = Math.max(40, Math.min(150, w - 8));
    cand.forEach(c => {
      const full = String(titleOf(c.n.p) || ""); if (!full) return;
      const t = fit(full, c.pri === 2 ? w - 8 : maxW); const tw = x.measureText(t).width;
      const x0 = Math.max(4, Math.min(c.sx - tw / 2, w - 4 - tw)), y1 = Math.min(h - 3, c.sy + c.r + 13), box = { x0: x0 - 2, x1: x0 + tw + 2, y0: y1 - 11, y1: y1 + 2 };
      if (c.pri < 2 && placed.some(o => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0)) return;
      if (c.pri === 2) { x.fillStyle = cssVar("--surface", "#fff"); x.globalAlpha = 0.9; x.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); x.globalAlpha = 1; }
      x.fillStyle = fg; x.fillText(t, x0, y1); placed.push(Object.assign(box, { id: c.n.p.id, text: t, full }));
    });
    W.perf.labels = placed; W.perf.draw = performance.now() - t0; void vk;
  }
  /** The graph node under a canvas point, or -1. */
  function nodeAt(cv, px, py) {
    const g = G.cache, v = G.view; if (!g || !v) return -1; let best = -1, bd = 144;
    for (let i = 0; i < g.nodes.length; i++) { if (g.nodes[i].hub) continue; const dx = g.x[i] * v.s + v.tx - px, dy = g.y[i] * v.s + v.ty - py; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  W.graph = () => G; W.computeGraph = computeGraph; W.graphData = graphData;
  /** Screen position of a node's dot (for tests and keyboard focus). */
  W.nodePos = pid => { const g = G.cache, v = G.view; if (!g || !v) return null; const i = g.nodes.findIndex(n => n.p.id === pid); if (i < 0) return null; const cv = $q("#zk-canvas"); const r = cv.getBoundingClientRect(); return { x: r.left + g.x[i] * v.s + v.tx, y: r.top + g.y[i] * v.s + v.ty }; };
  /** Pointer, wheel and keyboard handling on the graph canvas (pan, zoom, drag a node, hover, click to open), bound once. */
  function bindCanvas(cv) {
    if (!cv || cv.dataset.zkBound) return; cv.dataset.zkBound = "1"; let drag = null;
    cv.addEventListener("pointerdown", e => { const r = cv.getBoundingClientRect(); const ni = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); drag = { x: e.clientX, y: e.clientY, tx: G.view.tx, ty: G.view.ty, moved: false, node: ni }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
    cv.addEventListener("pointermove", e => {
      const r = cv.getBoundingClientRect();
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; if (!drag.moved) return;
        if (drag.node >= 0 && G.cache && G.cache.nodes[drag.node]) { // drag a note (it stays there, also when the graph is laid out again)
          const v = G.view, i = drag.node; const nx = (e.clientX - r.left - v.tx) / v.s, ny = (e.clientY - r.top - v.ty) / v.s; G.cache.x[i] = nx; G.cache.y[i] = ny;
          if (!G.pins) G.pins = new Map(); G.pins.set(G.cache.nodes[i].p.id, [nx, ny]); cv.style.cursor = "grabbing"; drawGraph(cv); return;
        }
        G.view.tx = drag.tx + dx; G.view.ty = drag.ty + dy; drawGraph(cv); return;
      }
      const i = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); const id = i >= 0 ? G.cache.nodes[i].p.id : null; if (id !== G.hover) { G.hover = id; cv.style.cursor = id ? "pointer" : "grab"; cv.title = id ? titleOf(G.cache.nodes[i].p) : ""; drawGraph(cv); }
    });
    cv.addEventListener("pointerup", e => { const d = drag; drag = null; if (!d || d.moved) return; const r = cv.getBoundingClientRect(); const i = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); if (i >= 0) { const n = G.cache.nodes[i]; if (n.route) { S.search = ""; go(n.route); } else openNote(n.p.id); } });
    cv.addEventListener("wheel", e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(cv, e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    cv.addEventListener("keydown", e => { const k = e.key; const st = 40; if (k === "+" || k === "=") zoomAt(cv, 1.2); else if (k === "-") zoomAt(cv, 1 / 1.2); else if (k === "ArrowLeft") G.view.tx += st; else if (k === "ArrowRight") G.view.tx -= st; else if (k === "ArrowUp") G.view.ty += st; else if (k === "ArrowDown") G.view.ty -= st; else return; e.preventDefault(); drawGraph(cv); });
  }
  /** Zoom the graph view by a factor around a point (the centre by default). */
  function zoomAt(cv, f, px, py) { const v = G.view; if (!v) return; if (px == null) { px = (cv.clientWidth || 300) / 2; py = (cv.clientHeight || 300) / 2; } const ns = Math.max(0.02, Math.min(20, v.s * f)); const k = ns / v.s; v.tx = px - (px - v.tx) * k; v.ty = py - (py - v.ty) * k; v.s = ns; drawGraph(cv); }
  W.zoomAt = f => zoomAt($q("#zk-canvas"), f);
  window.addEventListener("resize", () => { const cv = $q("#zk-canvas"); if (cv) drawGraph(cv); });

  /* ======================================================================
     4. RENDERING
     ====================================================================== */
  const openNote = pid => { if (typeof closeModal === "function") closeModal(); S.search = ""; go("page-" + pid); };
  const dot = t => `<span class="zk-dot" style="background:${TYPE_COL[t]}" aria-hidden="true"></span>`;
  const typeChip = p => `<span class="zk-tchip zk-t-${typeOf(p)}">${dot(typeOf(p))}${esc(typeLabel(typeOf(p)))}</span>`;
  const prevAttr = (p, ctx) => ` data-zk-prev="${esc(p.id)}"${ctx ? ` data-zk-ctx="${esc(ctx)}"` : ""}`;
  /** One note row in a slip-box list: id, title, type, tags, excerpt and link counts (preview on hover). */
  function noteRow(p, extra = "") {
    const ix = index(); const tags = (ix.tags.get(p.id) || []).slice(0, 4);
    return `<div class="row zk-row" data-act="zk-open" data-v="${esc(p.id)}" role="button" tabindex="0"${prevAttr(p)}><div class="row-main"><div class="row-title"><span class="zk-id mono">${esc(p.zk.id)}</span> ${esc(titleOf(p))}</div><div class="row-meta">${typeChip(p)}${tags.map(t => `<span class="zk-tag">#${esc(t)}</span>`).join("")}<span>${esc(IT("linksN", "{out} out · {in} in", { out: ix.out.get(p.id).size, in: ix.inn.get(p.id).size }))}</span>${extra}</div></div></div>`;
  }
  /** A list of notes (at most lim rows, then a count of the rest). */
  const listOf = (ps, lim = 200) => (ps.length ? `<div class="list zk-list">${ps.slice(0, lim).map(p => noteRow(p)).join("")}</div>${ps.length > lim ? `<p class="muted zk-small">${esc(IT("moreN", "{count, plural, one {# more note} other {# more notes}}. Search to narrow the list.", { count: ps.length - lim }))}</p>` : ""}` : `<p class="muted zk-small">${esc(IT("none", "No notes here."))}</p>`);
  /** The slip box header's actions: Random note and New note. */
  const ACTIONS_HTML = () => `<button type="button" class="btn sm" data-act="zk-random">${ic("zkdice")}<span>${esc(IT("random", "Random note"))}</span></button><button type="button" class="btn sm primary" data-act="zk-new">${ic("plus")}<span>${esc(IT("newNote", "New note"))}</span></button>`;
  /** The slip box tabs (route, label). */
  const TABS = () => [["zk", IT("tabNotes", "Notes")], ["zk-inbox", IT("tabInbox", "Inbox")], ["zk-graph", IT("tabGraph", "Graph")], ["zk-tree", IT("tabTree", "Sequences")], ["zk-review", IT("tabReview", "Review")], ["zk-tags", IT("tabTags", "Tags")]].concat(W.tabs.map(t => [t.r, t.label()]));
  /** More slip-box tabs (js/notes/zettel-tools.js): {r: route, label(), title(), body()}. */
  W.tabs = [];
  /** The slip box tab bar, with the current tab marked. */
  const tabsHTML = r => `<nav class="zk-tabs" aria-label="${esc(IT("box", "Slip box"))}">${TABS().map(([k, l]) => `<button type="button" class="zk-tab ${k === r ? "on" : ""}" data-act="nav" data-route="${k}" ${k === r ? 'aria-current="page"' : ""}>${esc(l)}</button>`).join("")}</nav>`;

  ROUTES.push(route => {
    const r = String(route || ""); const xt = W.tabs.find(t => t.r === r); if ((!/^zk(-inbox|-graph|-tree|-review|-tags)?$/.test(r) && !xt) || !on()) return null;
    const titles = { zk: IT("box", "Slip box"), "zk-inbox": IT("inboxTitle", "Process slip-box inbox"), "zk-graph": IT("graphTitle", "Graph"), "zk-tree": IT("treeTitle", "Sequences (Folgezettel)"), "zk-review": IT("reviewTitle", "Review"), "zk-tags": IT("tagsTitle", "Tags") }; if (xt) titles[r] = xt.title();
    return { kind: "zk", zk: r, title: titles[r], noQuickAdd: true, wide: r === "zk-graph", get actions() { return ACTIONS_HTML(); } };
  });
  ROUTES.push(route => (route === "graph" ? { kind: "zk", zk: "graph", title: LX("dx.em.graph", "Graph"), noQuickAdd: true, wide: true } : null));
  BODY.zk = m => { G.mode = m.zk === "graph" ? "all" : "notes"; if (G.mode === "all") { try { return graphBody(); } catch (e) { console.error(e); return ""; } } try { return tabsHTML(m.zk) + ({ zk: listBody, "zk-inbox": inboxBody, "zk-graph": graphBody, "zk-tree": treeBody, "zk-review": reviewBody, "zk-tags": tagsBody }[m.zk] || (W.tabs.find(t => t.r === m.zk) || {}).body || listBody)(); } catch (e) { console.error(e); return ""; } };
  bodyLayers("zk");

  /** The Notes tab: search, type and tag filters with counts, sort, and the paged result list. */
  function listBody() {
    const u = S.ui; const type = u.zkType || ""; const tag = u.zkTag || ""; const ix = index();
    const counts = {}; TYPES.forEach(t => { counts[t] = ix.ns.filter(p => typeOf(p) === t).length; });
    const seg = `<div class="seg zk-seg" role="radiogroup" aria-label="${esc(IT("type", "Type"))}"><button type="button" role="radio" aria-checked="${!type}" class="${type ? "" : "on"}" data-act="zk-ftype" data-v="">${esc(IT("allTypes", "All"))} <span class="muted">${ix.ns.length}</span></button>${TYPES.map(t => `<button type="button" role="radio" aria-checked="${type === t}" class="${type === t ? "on" : ""}" data-act="zk-ftype" data-v="${t}">${dot(t)}${esc(typeLabel(t))} <span class="muted">${counts[t]}</span></button>`).join("")}</div>`;
    const c = cfg(); const sortSel = `<span class="zk-sort"><select class="ctl sm" data-act-change="zk-sort" aria-label="${esc(IW("sortBy", "Sort notes by"))}">${[["", IW("sortDefault", "Modified (newest first)")], ["created", IW("sortCreated", "Created (newest first)")], ["id", IW("sortId", "ID")], ["title", IW("sortTitle", "Title (A–Z)")], ["links", IW("sortLinks", "Most links")]].map(([k, l]) => `<option value="${k}" ${(c.sort || "") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><button type="button" class="icon-btn sm${c.sortRev ? " on" : ""}" data-act="zk-sort-rev" aria-pressed="${!!c.sortRev}" aria-label="${esc(IW("sortRev", "Reverse the order"))}" title="${esc(IW("sortRev", "Reverse the order"))}">⇅</button></span>`;
    return `<div class="zk-bar"><input id="zk-q" class="ctl" type="search" value="${esc(u.zkQ || "")}" placeholder="${esc(IW("omniPh", "Search or create a note"))}" aria-label="${esc(IW("omniAria", "Search the slip box; Enter opens the note with this title or creates it"))}" enterkeyhint="go">${sortSel}${tag ? `<button type="button" class="chip on" data-act="zk-ftag" data-v="">#${esc(tag)} ×</button>` : ""}</div>${seg}<div id="zk-results">${resultsHTML()}</div>`;
  }
  W.noteRow = noteRow;
  /* The main list pages through the whole box (wave 12, w12n): 200 rows, then "Show more" (also when it scrolls into view). */
  const PAGE = 200;
  const pageLim = () => Math.max(PAGE, +S.ui.zkLim || PAGE);
  /** The Show more button under a paged list, with how many remain. */
  const moreBox = rest => (rest > 0 ? `<div class="zk-more"><button type="button" class="btn sm" data-act="zk-more">${esc(IW("showMore", "Show {n} more", { n: Math.min(PAGE, rest) }))}</button><span class="muted zk-small">${esc(IW("moreLeft", "{count, plural, one {# more note} other {# more notes}}", { count: rest }))}</span></div>` : "");
  /** A paged list of notes (the page size grows with Show more). */
  const pagedList = ps => { W.lastList = ps; const lim = pageLim(); return ps.length ? `<div class="list zk-list">${ps.slice(0, lim).map(p => noteRow(p)).join("")}</div>${moreBox(ps.length - lim)}` : `<p class="muted zk-small">${esc(IT("none", "No notes here."))}</p>`; };
  /** "Create note “query”" (The Archive Omnibar): offered while no note has exactly this title. */
  const exactNote = q => { const t = String(q || "").trim().toLowerCase(); return t ? index().ns.find(p => String(titleOf(p)).trim().toLowerCase() === t) || null : null; };
  /** The "Create note …" button for a search that matches no note title exactly. */
  const omniHTML = q => { const t = String(q || "").trim(); if (!t || exactNote(t)) return ""; return `<button type="button" class="zk-omni" data-act="zk-omni">${ic("plus")}<span>${esc(IW("omniCreate", "Create note “{title}”", { title: t.slice(0, 200) }))}</span><kbd>Enter</kbd></button>`; };
  /** The Notes tab's results for the current search and filters (a registered results renderer may take over). */
  const resultsHTML = () => { const q = S.ui.zkQ || "", o = { type: S.ui.zkType || "", tag: S.ui.zkTag || "" }; W.lastList = null; let h = null; if (typeof window.zkResultsHTML === "function") { try { h = window.zkResultsHTML(q, o, { noteRow, lim: pageLim(), moreHTML: moreBox, sort: hits => sortList(hits, x => x.p) }); } catch (e) { console.error(e); } } return omniHTML(q) + (h != null ? h : pagedList(search(q, o))); };
  /** Enter in the search: open the note titled with the query, or create it (and open it ready to write). */
  function omni(q) {
    const t = String(q || "").trim().slice(0, 300); if (!t) return null; const ex = exactNote(t);
    if (ex) { S.ui.zkQ = ""; openNote(ex.id); return ex; }
    const p = createNote({ title: t }); S.ui.zkQ = ""; S.ui.zkLim = 0; openNote(p.id); toast(IW("omniMade", "Created “{title}”.", { title: t.slice(0, 60) }));
    setTimeout(() => { const ed = $q(`.afp-doc[data-afp-page="${CSS.escape(p.id)}"] .afp-seg [contenteditable="true"]`); if (ed) ed.focus(); }, 120); return p;
  }
  W.omni = omni; W.pageLim = pageLim; // advanced search + snippets: js/notes/search.js
  /** The Inbox tab: fleeting notes oldest first with Process / Delete, the type counts and the processing hints. */
  function inboxBody() {
    const ix = index(); const fl = ix.ns.filter(p => typeOf(p) === "fleeting").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const counts = `<div class="zk-counts">${TYPES.map(t => `<div class="zk-count card"><b>${ix.ns.filter(p => typeOf(p) === t).length}</b><span>${dot(t)}${esc(typeLabel(t))}</span></div>`).join("")}</div>`;
    const skip = S.ui.zkSkip || []; const cur = fl.find(p => !skip.includes(p.id)) || fl[0];
    if (!cur) return counts + (typeof emptyHTML === "function" ? emptyHTML("done", IT("inboxEmpty", "Slip-box inbox is empty"), IT("inboxEmptySub", "Every fleeting note has been turned into a literature or permanent note, or let go.")) : "");
    const ageD = Math.floor((Date.now() - (cur.createdAt || Date.now())) / 864e5); const src = cur.zk.src || {};
    const srcForm = S.ui.zkLit === cur.id ? `<div class="zk-src card"><div class="zk-src-g">${SRC_FIELDS().map(([k, l]) => `<label>${esc(l)}<input class="ctl" data-zk-inbox-src="${k}" value="${esc(src[k] || "")}" ${k === "year" ? 'inputmode="numeric"' : ""}></label>`).join("")}</div><div class="row-btns"><button type="button" class="btn primary" data-act="zk-proc-lit" data-v="${esc(cur.id)}">${esc(IT("saveLit", "Save as literature note"))}</button></div></div>` : "";
    return counts + `<p class="muted zk-small">${esc(IT("inboxHelp", "Process each fleeting note within a day or two: rewrite it in your own words as a literature note (with its source) or a permanent note, file it as a structure note, or let it go."))}</p>
      <article class="card zk-proc"${prevAttr(cur)}><div class="zk-proc-h"><span class="zk-id mono">${esc(cur.zk.id)}</span><b>${esc(titleOf(cur))}</b><span class="${ageD > 2 ? "warnchip" : "chip"}">${esc(IT("ageD", "{count, plural, =0 {today} one {# day old} other {# days old}}", { count: ageD }))}</span><span class="muted zk-small">${esc(IT("leftN", "{count, plural, one {# left} other {# left}}", { count: fl.length }))}</span></div>
      <div class="zk-proc-b">${esc(plainR(cur.body).trim().slice(0, 700)) || `<span class="muted">${esc(IT("empty", "No text yet."))}</span>`}</div>
      <div class="zk-proc-acts"><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="literature">${dot("literature")}${esc(IT("toLit", "Literature note"))}</button><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="permanent">${dot("permanent")}${esc(IT("toPerm", "Permanent note"))}</button><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="structure">${dot("structure")}${esc(IT("toStruct", "Structure note"))}</button><button type="button" class="btn" data-act="zk-open" data-v="${esc(cur.id)}">${esc(IT("rewrite", "Open and rewrite"))}</button><button type="button" class="btn" data-act="zk-skip" data-v="${esc(cur.id)}">${esc(IT("skip", "Skip"))}</button><button type="button" class="btn danger" data-act="zk-proc-del" data-v="${esc(cur.id)}">${esc(IT("letGo", "Let go"))}</button></div>${srcForm}</article>`;
  }
  /** The source fields of a literature note (author, title, year, URL, page). */
  const SRC_FIELDS = () => [["author", IT("sAuthor", "Author")], ["title", IT("sTitle", "Source title")], ["year", IT("sYear", "Year")], ["url", IT("sUrl", "URL")], ["page", IT("sPage", "Page")]];
  /** The Graph tab: local or whole-box graph with its controls (depth, colours, filters, layout), or the object graph in "all" mode. */
  function graphBody() {
    if (G.mode === "all") {
      const u = gui(); if (!W.objGraph) { try { OM.ui().then(() => renderBody()); } catch (e) { /* objects module missing */ } return `<p class="muted">${esc(IT("loading", "Loading…"))}</p>`; }
      const g = graphData();
      return W.objGraphBar(u) + `<div class="zk-gwrap"><canvas id="zk-canvas" class="zk-canvas" tabindex="0" role="img" aria-label="${esc(LX("om.graphAria", "Graph of {count, plural, one {# object} other {# objects}}", { count: g.nodes.filter(n => !n.hub).length }))}"></canvas></div>`;
    }
    const u = gui(); const ix = index(); const c = u.center && ix.byPid.get(u.center);
    const tagOpts = Object.keys(tagTree()).sort();
    const filt = `<div class="zk-gbar"><div class="zk-gtypes" role="group" aria-label="${esc(IT("type", "Type"))}">${TYPES.map(t => `<label class="zk-gt"><input type="checkbox" data-act-change="zk-g-type" data-v="${t}" ${u.types[t] === false ? "" : "checked"}>${dot(t)}${esc(typeLabel(t))}</label>`).join("")}</div>
      <label class="zk-gl">${esc(IT("tag", "Tag"))}<select class="ctl sm" data-act-change="zk-g-tag"><option value="">${esc(IT("anyTag", "Any tag"))}</option>${tagOpts.map(t => `<option value="${esc(t)}" ${u.tag === t ? "selected" : ""}>#${esc(t)}</option>`).join("")}</select></label>
      <label class="zk-gl">${esc(IT("colourBy", "Colour by"))}<select class="ctl sm" data-act-change="zk-g-color"><option value="type" ${u.color !== "tag" && u.color !== "query" ? "selected" : ""}>${esc(IT("type", "Type"))}</option><option value="tag" ${u.color === "tag" ? "selected" : ""}>${esc(IT("tag", "Tag"))}</option><option value="query" ${u.color === "query" ? "selected" : ""}>${esc(IW("gBySearch", "Search groups"))}</option></select></label>
      <input type="search" class="ctl sm zk-gq" data-zk-gq value="${esc(u.q || "")}" placeholder="${esc(IW("gFilter", "Filter notes"))}" aria-label="${esc(IW("gFilterAria", "Show only notes whose title, ID or tags contain this text"))}">
      <label class="zk-gt"><input type="checkbox" data-act-change="zk-g-orphans" ${u.orphans === false ? "" : "checked"}>${esc(IW("gOrphans", "Orphans"))}</label>
      ${c ? `<label class="zk-gl">${esc(IT("depth", "Depth"))}<select class="ctl sm" data-act-change="zk-g-depth">${[1, 2, 3, 4, 5].map(d => `<option value="${d}" ${(Math.round(+u.depth) || 1) === d ? "selected" : ""}>${d}</option>`).join("")}</select></label><span class="chip">${esc(IT("localOf", "Local graph of {title}", { title: titleOf(c) }))}</span><button type="button" class="btn sm" data-act="zk-g-global">${esc(IT("global", "Global graph"))}</button>` : ""}
      <span class="zk-gzoom"><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="1.25" aria-label="${esc(IT("zoomIn", "Zoom in"))}">+</button><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="0.8" aria-label="${esc(IT("zoomOut", "Zoom out"))}">−</button><button type="button" class="btn sm" data-act="zk-g-fit">${esc(IT("fit", "Fit"))}</button></span></div>
      ${u.color === "query" ? groupsHTML() : ""}<details class="zk-gset"${S.ui.zkGset ? " open" : ""}><summary data-act="zk-g-setopen">${esc(IW("gDisplay", "Display and forces"))}</summary><div class="zk-gset-g">${[["size", IW("gSize", "Node size"), 0.4, 3, 0.1], ["link", IW("gLink", "Link thickness"), 0.4, 4, 0.1], ["rep", IW("gRep", "Repel force"), 0.2, 4, 0.1], ["dist", IW("gDist", "Link distance"), 0.4, 3, 0.1]].map(([k, l, a, b, st]) => `<label class="zk-gl">${esc(l)}<input type="range" min="${a}" max="${b}" step="${st}" value="${esc(String(+u[k] || 1))}" data-act-change="zk-g-set" data-k="${k}"></label>`).join("")}<label class="zk-gt"><input type="checkbox" data-act-change="zk-g-arrows" ${u.arrows ? "checked" : ""}>${esc(IW("gArrows", "Arrows"))}</label><button type="button" class="btn sm" data-act="zk-g-reset">${esc(IW("gReset", "Reset"))}</button></div></details>`;
    const g = graphData();
    const legend = u.color === "tag" ? "" : `<div class="zk-legend">${TYPES.map(t => `<span>${dot(t)}${esc(typeLabel(t))}</span>`).join("")}</div>`;
    return filt + `<div class="zk-gwrap"><canvas id="zk-canvas" class="zk-canvas" tabindex="0" role="img" aria-label="${esc(IT("graphAria", "Graph of {nodes, plural, one {# note} other {# notes}} and {edges, plural, one {# link} other {# links}}. Click a note to open it; drag to pan, scroll or +/− to zoom.", { nodes: g.nodes.length, edges: g.edges.length }))}"></canvas></div>${legend}`;
  }
  /** The Sequences tab: the Folgezettel tree as nested lists. */
  function treeBody() {
    const t = tree(); const seen = new Set();
    const li = (p, d) => { if (seen.has(p.id) || d > 40) return ""; seen.add(p.id); const ks = t.kids.get(p.id) || []; return `<li><button type="button" class="zk-tnode" data-act="zk-open" data-v="${esc(p.id)}"${prevAttr(p)}><span class="zk-id mono">${esc(p.zk.id)}</span>${dot(typeOf(p))}<span>${esc(titleOf(p))}</span></button>${ks.length ? `<ul>${ks.map(k => li(k, d + 1)).join("")}</ul>` : ""}</li>`; };
    return t.roots.length ? `<p class="muted zk-small">${esc(IT("treeHelp", "Notes in Folgezettel order. “New note after this” continues a sequence; “New branch from this” starts a branch under a note."))}</p><ul class="zk-tree">${t.roots.map(r => li(r, 0)).join("")}</ul>` : `<p class="muted">${esc(IT("none", "No notes here."))}</p>`;
  }
  /** The Review tab: orphans, fleeting notes to process, notes without links and stale notes. */
  function reviewBody() {
    const sec = (title, sub, ps) => `<section class="zk-sec"><h3>${esc(title)} <span class="muted">${ps.length}</span></h3><p class="muted zk-small">${esc(sub)}</p>${listOf(ps, 20)}</section>`;
    return `<div class="hstack zk-wrap"><button type="button" class="btn" data-act="zk-random">${ic("zkdice")}${esc(IT("random", "Random note"))}</button></div>`
      + sec(IT("noOut", "Notes without outgoing links"), IT("noOutSub", "Connect each note to at least one other note."), noOutgoing())
      + sec(IT("oldest", "Oldest unrevisited"), IT("oldestSub", "Notes you haven't opened for the longest time."), unrevisited().slice(0, 20))
      + sec(IT("orphans", "Orphan notes"), IT("orphansSub", "No links in or out."), orphans());
  }
  /** The Tags tab: the #tag/subtag tree with counts. */
  function tagsBody() {
    const c = tagTree(); const keys = Object.keys(c).sort((a, b) => a.localeCompare(b));
    if (!keys.length) return `<p class="muted">${esc(IT("noTags", "No tags yet. Write #tag or #topic/subtopic in a note."))}</p>`;
    return `<ul class="zk-tagtree">${keys.map(k => { const d = k.split("/").length - 1; return `<li style="--d:${d}"><button type="button" class="zk-tagb" data-act="zk-ftag" data-v="${esc(k)}">#${esc(k.split("/").pop())}<span class="muted">${c[k]}</span></button></li>`; }).join("")}</ul>`;
  }

  /* ---------- the note page: ID in the title area, toolbar, panels ---------- */
  function headHTML(p) {
    const wc = words(p.body); const lim = +cfg().wordLimit || 0; const z = p.zk; const src = z.src || {};
    let h = `<div class="zk-head" data-zk-note="${esc(p.id)}"><span class="zk-id zk-id-big mono" title="${esc(IT("idTip", "Note ID. Link to this note with [[{id}]] or [[{id} Title]]", { id: z.id }))}">${esc(z.id)}</span>`
      + `<select class="ctl sm zk-type" data-act-change="zk-type" data-v="${esc(p.id)}" aria-label="${esc(IT("type", "Type"))}">${TYPES.map(t => `<option value="${t}" ${typeOf(p) === t ? "selected" : ""}>${esc(typeLabel(t))}</option>`).join("")}</select>`
      + `<span class="zk-wc ${lim && wc > lim ? "warn" : ""}" data-zk-wc="${esc(p.id)}" title="${esc(IT("wcTip", "Keep notes atomic: one idea per note. Soft limit {limit} words.", { limit: lim }))}">${esc(wcText(wc, lim))}</span>${extra(W.headExtra, p)}</div>`;
    if (typeOf(p) === "literature") h += `<div class="zk-src-g zk-srcbox">${SRC_FIELDS().map(([k, l]) => `<label>${esc(l)}<input class="ctl sm" data-zk-src="${k}" data-v="${esc(p.id)}" value="${esc(src[k] || "")}"></label>`).join("")}</div>`;
    const b = (act, icon, label, keep) => `<button type="button" class="btn sm ${keep ? "zk-keepsel" : ""}" data-act="${act}" data-v="${esc(p.id)}">${ic(icon)}<span>${esc(label)}</span></button>`;
    h += `<div class="zk-tools" role="toolbar" aria-label="${esc(IT("noteTools", "Note tools"))}">${b("zk-after", "plus", IT("after", "New note after this"))}${b("zk-branch", "zktree", IT("branch", "New branch from this"))}${b("zk-link-note", "link", IT("linkNote", "Link a note"), true)}${b("zk-split", "copy", IT("split", "Split selection into new note"), true)}${b("zk-merge", "zkbox", IT("merge", "Merge notes"))}${b("zk-task", "done", IT("makeTask", "Make a task from a line"))}${b("zk-local", "zkgraph", IT("local", "Local graph"))}</div>`;
    return h;
  }
  /** Plug-in points for the note page (wave 12, js/notes/zettel-tools.js): W.headExtra / W.panelTop / W.panelEnd are lists of p => html. */
  W.headExtra = []; W.panelTop = []; W.panelEnd = [];
  const extra = (list, p) => list.map(f => { try { return f(p) || ""; } catch (e) { console.error(e); return ""; } }).join("");
  /** Outgoing links of a note: resolved targets (in order, once each) and names that match no note yet (row 31). */
  function outgoing(pid) {
    const p = AFP.get(pid); if (!isNote(p)) return { to: [], missing: [] }; const ix = index(); const to = [], missing = [], seen = new Set();
    C.parseLinks(p.body).forEach(l => { const q = ix.resolve(l); if (q) { if (q !== p && !seen.has(q.id)) { seen.add(q.id); to.push(q); } return; } if (l.kind !== "wiki") return; const n = l.inner; if (/\.[A-Za-z0-9]{2,5}$/.test(n) || seen.has("?" + n.toLowerCase())) return; seen.add("?" + n.toLowerCase()); missing.push(n); });
    return { to, missing };
  }
  W.outgoing = outgoing;
  /** A word count text (with the limit when it is exceeded). */
  const wcText = (n, lim) => (lim && n > lim ? IT("wcOver", "{count, plural, one {# word} other {# words}}, over the {limit}-word limit", { count: n, limit: lim }) : IT("wc", "{count, plural, one {# word} other {# words}}", { count: n }));
  /** The note panel beside a note: id, type, source, sequence (parent, siblings, children), backlinks with context, outgoing links, unlinked mentions and the word count. */
  function panelHTML(p) {
    const ix = index(); const t = tree(); const par = treeParent(p, ix); const kids = t.kids.get(p.id) || [];
    const sibs = par ? t.kids.get(par.id) || [] : /^\d{1,6}$/.test(String(p.zk.id)) ? t.roots.filter(x => /^\d{1,6}$/.test(String(x.zk.id))) : []; const i = sibs.indexOf(p); const prev = i > 0 ? sibs[i - 1] : null, next = i >= 0 && i < sibs.length - 1 ? sibs[i + 1] : null;
    const nb = (x, l) => (x ? `<button type="button" class="zk-nb" data-act="zk-open" data-v="${esc(x.id)}"${prevAttr(x)}><span class="muted zk-small">${esc(l)}</span><span class="zk-id mono">${esc(x.zk.id)}</span> ${esc(titleOf(x))}</button>` : "");
    let h = `<section class="zk-panel">` + extra(W.panelTop, p);
    if (par || prev || next || kids.length) h += `<div class="zk-sub"><h3>${esc(IT("sequence", "Sequence"))}</h3><div class="zk-nbs">${nb(par, IT("up", "Up"))}${nb(prev, IT("prev", "Previous"))}${nb(next, IT("next", "Next"))}</div>${kids.length ? `<div class="zk-small muted">${esc(IT("branches", "Branches"))}</div><div class="zk-nbs">${kids.map(k => nb(k, "↳")).join("")}</div>` : ""}</div>`;
    const bl = backlinks(p.id);
    h += `<div class="zk-sub"><h3>${esc(IT("backlinks", "Backlinks"))} <span class="muted">${bl.length}</span></h3>${bl.length ? bl.map(b => `<button type="button" class="zk-bl" data-act="zk-open" data-v="${esc(b.p.id)}"${prevAttr(b.p, b.ctx)}><b><span class="zk-id mono">${esc(b.p.zk.id)}</span> ${esc(titleOf(b.p))}</b>${b.ctx ? `<span class="zk-ctx">${esc(b.ctx)}</span>` : ""}</button>`).join("") : `<p class="muted zk-small">${esc(IT("noBacklinks", "No other note links here yet."))}</p>`}</div>`;
    const og = outgoing(p.id); // outgoing links, unresolved ones dashed (click: create the note; js/notes/wikilinks.js w11n-create)
    h += `<div class="zk-sub zk-out"><h3>${esc(IW("outgoing", "Outgoing links"))} <span class="muted">${og.to.length + og.missing.length}</span></h3>${og.to.length || og.missing.length ? og.to.map(q => `<button type="button" class="zk-bl zk-ol" data-act="zk-open" data-v="${esc(q.id)}"${prevAttr(q)}><b><span class="zk-id mono">${esc(q.zk.id)}</span> ${esc(titleOf(q))}</b></button>`).join("") + og.missing.map(n => `<button type="button" class="zk-bl zk-ol zk-unres" data-act="w11n-create" data-t="${esc(n)}" title="${esc(IW("unresTip", "No note has this name yet. Click to create it."))}"><b>${esc(n)}</b><span class="zk-ctx">${esc(IW("unres", "Not created yet"))}</span></button>`).join("") : `<p class="muted zk-small">${esc(IW("noOutgoing", "This note links to no other note yet."))}</p>`}</div>`;
    const um = unlinked(p.id);
    if (um.length) h += `<div class="zk-sub"><h3>${esc(IT("unlinked", "Unlinked mentions"))} <span class="muted">${um.length}</span></h3>${um.map(u => `<div class="zk-um"><button type="button" class="zk-bl" data-act="zk-open" data-v="${esc(u.p.id)}"${prevAttr(u.p, u.ctx)}><b>${esc(titleOf(u.p))}</b><span class="zk-ctx">${esc(u.ctx)}</span></button><button type="button" class="btn sm" data-act="zk-link-mention" data-v="${esc(u.p.id)}" data-to="${esc(p.id)}">${esc(IT("link", "Link"))}</button></div>`).join("")}</div>`;
    const outN = ix.out.get(p.id).size, inN = ix.inn.get(p.id).size;
    if (!outN && !inN) h += `<p class="zk-orphan">${esc(IT("orphanNote", "This note is an orphan: link it to a related note."))}</p>`;
    const ts = noteTasks(p.id);
    h += `<div class="zk-sub"><h3>${esc(IT("openTasks", "Open tasks"))} <span class="muted">${ts.length}</span></h3>${ts.length ? `<div class="list">${ts.map(x => (typeof rowHTML === "function" ? rowHTML(x) : `<div class="row" data-act="open" data-id="${esc(x.id)}">${esc(x.title)}</div>`)).join("")}</div>` : `<p class="muted zk-small">${esc(IT("noTasks", "No open tasks from this note."))}</p>`}</div>`;
    return h + extra(W.panelEnd, p) + `</section>`;
  }
  if (BODY["afp-page"]) Layers.add("body:afp-page", (args, inner) => {
    const m = args[0]; let h = inner(args);
    try {
      if (!on()) return h; const p = AFP.get(m.pageId); if (!p) return h;
      if (p.zk && p.zk.box) { const x = `<div class="zk-boxlink"><button type="button" class="btn sm primary" data-act="nav" data-route="zk">${ic("zkbox")}${esc(IT("openBox", "Open the slip box"))}</button></div>`; return h.replace(/<div class="afp-tools"/, m0 => x + m0); }
      if (!isNote(p)) { if (p.deletedAt) return h; const x = `<div class="zk-boxlink"><button type="button" class="btn sm" data-act="zk-add" data-v="${esc(p.id)}">${ic("zkbox")}${esc(IT("addToBox", "Add to slip box"))}</button></div>`; return h.replace(/<div class="afp-tools"/, m0 => x + m0); }
      h = h.replace(/<section class="afp-back">[\s\S]*?<\/section>/, "");
      const hh = headHTML(p); h = h.replace(/<div class="afp-tools"/, m0 => hh + m0);
      const k = h.lastIndexOf("</article>"); if (k >= 0) h = h.slice(0, k) + panelHTML(p) + h.slice(k);
    } catch (e) { console.error(e); }
    return h;
  });

  /* Links inside the editor: [[ID]] / [[ID Title]] / [[Title]] text becomes a non-editable link chip that keeps its Markdown. */
  function atomize(root) {
    if (!root) return 0; const ix = index(); const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,textarea,a")) continue; if (/\[\[[^\]\n]+\]\]/.test(nd.nodeValue)) nodes.push(nd); }
    let n = 0;
    nodes.forEach(t => {
      const v = t.nodeValue; let h = "", last = 0, hit = false; const re = /\[\[([^\]\n]+)\]\]/g; let m;
      while ((m = re.exec(v))) { if (v[m.index - 1] === "!" || /#/.test(m[1].split("|")[0])) continue; /* embeds and heading / block links: js/notes/wikilinks.js */ const l = C.parseLinks(m[0])[0]; const q = l && l.kind === "wiki" ? ix.resolve(l) : null; if (!q) continue; hit = true; n++; h += esc(v.slice(last, m.index)) + `<span class="afe-atom zk-atom" contenteditable="false" data-md="${esc(m[0])}" data-act="nav" data-route="page-${esc(q.id)}" data-zk-prev="${esc(q.id)}" title="${esc(q.zk.id + (l.alias ? " " + titleOf(q) : ""))}">${esc(l.alias || titleOf(q))}</span>`; last = m.index + m[0].length; }
      if (!hit) return; h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    return n;
  }
  W.atomize = atomize;
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page" || !on()) return; const p = AFP.get(m.pageId); if (!isNote(p)) return;
    $qa("#viewBody .afp-seg").forEach(atomize);
    if (!p.zk.seen || Date.now() - p.zk.seen > 36e5) setTimeout(() => { const q = AFP.get(p.id); if (isNote(q) && String(S.route) === "page-" + q.id) setZk(q.id, { seen: Date.now() }); }, 50);
  });
  AFTER.push(m => { if (m && m.kind === "zk" && m.zk === "zk") watchMore(); });
  AFTER.push(m => {
    if (!m || m.kind !== "zk" || (m.zk !== "zk-graph" && m.zk !== "graph")) return; const cv = $q("#zk-canvas"); if (!cv) return;
    computeGraph(); bindCanvas(cv); fitRoom(cv); drawGraph(cv);
  });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (seg && on() && $q("#viewBody .zk-head")) setTimeout(() => atomize(seg), 0); });
  // live word count
  let wcT = null;
  document.addEventListener("input", e => {
    const el = e.target; if (!el || !el.closest) return;
    if (el.id === "zk-q") { S.ui.zkQ = el.value; S.ui.zkLim = 0; const box = $q("#zk-results"); if (box) { box.innerHTML = resultsHTML(); watchMore(); } return; }
    const doc = el.closest(".afp-doc[data-afp-page]"); if (!doc || !on()) return; clearTimeout(wcT);
    wcT = setTimeout(() => { const p = AFP.get(doc.dataset.afpPage); const wc = $q(`[data-zk-wc="${CSS.escape(doc.dataset.afpPage)}"]`); if (!p || !wc) return; const n = words(p.body), lim = +cfg().wordLimit || 0; wc.textContent = wcText(n, lim); wc.classList.toggle("warn", !!lim && n > lim); }, 250);
  });
  // literature source fields
  document.addEventListener("change", e => {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.dataset.zkSrc) { const p = AFP.get(el.dataset.v); if (!isNote(p)) return; const src = Object.assign({}, p.zk.src || {}); const v = el.value.trim().slice(0, 300); if (v) src[el.dataset.zkSrc] = v; else delete src[el.dataset.zkSrc]; setZk(p.id, { src: Object.keys(src).length ? src : undefined }); }
  });

  /* ---------- hover preview (target note, or the link's context in a backlink) ---------- */
  let popT = null;
  /** Show the hover preview of a note next to a link or row. */
  function showPop(el) {
    const id = el.dataset.zkPrev || (/^page-(.+)$/.exec(el.dataset.route || "") || [])[1]; const p = id && AFP.get(id); if (!p || p.deletedAt) return;
    let pop = $q("#zk-pop"); if (!pop) { pop = document.createElement("div"); pop.id = "zk-pop"; pop.className = "zk-pop"; pop.setAttribute("role", "tooltip"); document.body.appendChild(pop); }
    const ctx = el.dataset.zkCtx; const prev = plainR(p.body).replace(/\s+/g, " ").trim().slice(0, 320);
    pop.innerHTML = `<div class="zk-pop-h">${p.zk && p.zk.id ? `<span class="zk-id mono">${esc(p.zk.id)}</span>` : ""}<b>${esc(titleOf(p))}</b>${isNote(p) ? typeChip(p) : ""}</div>${ctx ? `<div class="zk-pop-ctx">${esc(ctx)}</div>` : ""}${ctx && prev.startsWith(ctx.slice(0, 200)) ? "" : `<div class="zk-pop-b">${esc(prev) || `<span class="muted">${esc(IT("empty", "No text yet."))}</span>`}</div>`}`;
    const r = el.getBoundingClientRect(); const pw = Math.min(320, window.innerWidth - 16); pop.style.width = pw + "px";
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.left)) + "px"; pop.hidden = false;
    const ph = pop.offsetHeight; pop.style.top = (r.bottom + ph + 8 > window.innerHeight ? Math.max(8, r.top - ph - 6) : r.bottom + 6) + "px";
    W.lastPop = { id: p.id, ctx: ctx || "" };
  }
  const hidePop = () => { const pop = $q("#zk-pop"); if (pop) pop.hidden = true; };
  const popTarget = t => t && t.closest && t.closest("[data-zk-prev], .afp-mention[data-route^='page-']");
  document.addEventListener("mouseover", e => { const el = popTarget(e.target); if (!el || !on()) return; clearTimeout(popT); popT = setTimeout(() => showPop(el), W.test.popDelay != null ? W.test.popDelay : 350); });
  document.addEventListener("mouseout", e => { const el = popTarget(e.target); if (!el) return; clearTimeout(popT); popT = setTimeout(hidePop, 120); });
  document.addEventListener("focusin", e => { const el = popTarget(e.target); if (el && on() && el.matches("button,[tabindex]")) showPop(el); else hidePop(); });
  document.addEventListener("click", () => hidePop(), true);
  W.showPop = showPop;

  /* ---------- keep the editor selection while toolbar buttons are pressed ---------- */
  let lastSel = null;
  document.addEventListener("selectionchange", () => { const s = getSelection(); if (!s || !s.rangeCount) return; const r = s.getRangeAt(0); const seg = r.startContainer && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement); if (seg && seg.closest && seg.closest(".afp-doc[data-afp-page] .afp-seg")) lastSel = r.cloneRange(); });
  document.addEventListener("mousedown", e => { if (e.target && e.target.closest && e.target.closest(".zk-keepsel")) e.preventDefault(); }, true);
  /** The selection range when it is inside the note's editor (else the last one saved there). */
  const liveRange = pid => { const s = getSelection(); let r = s && s.rangeCount ? s.getRangeAt(0) : null; const ok = x => x && !x.collapsed && document.contains(x.startContainer) && (x.startContainer.nodeType === 1 ? x.startContainer : x.startContainer.parentElement).closest(`.afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg [contenteditable="true"], .afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg textarea`); if (!ok(r)) r = ok(lastSel) ? lastSel : null; return r; };
  /** Insert text at the last caret position in a note's editor (else at the end of its body). */
  function insertAtCaret(pid, text) {
    const r = lastSel && document.contains(lastSel.startContainer) ? lastSel : null; const ed = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest(`.afp-doc[data-afp-page="${CSS.escape(pid)}"] [contenteditable="true"]`);
    if (ed) { ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); if (document.execCommand("insertText", false, text)) return true; }
    const p = AFP.get(pid); AFP.update(pid, { body: String(p.body || "").replace(/\s+$/, "") + (p.body ? "\n\n" : "") + text }); return true;
  }

  /* ======================================================================
     5. ACTIONS
     ====================================================================== */
  const toastT = (k, fb, v) => toast(IT(k, fb, v));
  /** Create a note and open it with its title focused. */
  function newNoteAndOpen(f) { const p = createNote(f || {}); openNote(p.id); setTimeout(() => { const t = $q(`[data-afp-title="${CSS.escape(p.id)}"]`); if (t) t.focus(); }, 80); return p; }
  ACT["zk-new"] = () => newNoteAndOpen({});
  ACT["zk-open"] = (el, e, c) => openNote(c.v);
  ACT["zk-random"] = (el, e) => { if (e) e.stopPropagation(); const cur = (/^page-(.+)$/.exec(String(S.route)) || [])[1]; const p = randomNote(cur); if (!p) { toastT("noNotes", "The slip box has no notes yet."); return; } openNote(p.id); };
  ACT["zk-add"] = (el, e, c) => { addToBox(c.v); IXK = ""; scheduleRender(); };
  ACT["zk-type"] = el => { setType(el.dataset.v, el.value); renderBody(); };
  ACT["zk-after"] = (el, e, c) => { const n = newRelated(c.v, "seq"); if (n) openNote(n.id); };
  ACT["zk-branch"] = (el, e, c) => { const n = newRelated(c.v, "branch"); if (n) openNote(n.id); };
  ACT["zk-local"] = (el, e, c) => { const u = gui(); u.center = c.v; go("zk-graph"); };
  ACT["zk-ftype"] = (el, e, c) => { S.ui.zkType = c.v || ""; S.ui.zkLim = 0; renderBody(); };
  ACT["zk-sort"] = el => { S.ui.zkLim = 0; setCfg({ sort: SORTS.includes(el.value) && el.value !== "modified" ? el.value : "" }); renderBody(); };
  ACT["zk-sort-rev"] = () => { S.ui.zkLim = 0; setCfg({ sortRev: !cfg().sortRev }); renderBody(); };
  ACT["zk-omni"] = () => omni(S.ui.zkQ || ($q("#zk-q") || {}).value || "");
  ACT["zk-more"] = () => {
    const lim = pageLim(); S.ui.zkLim = lim + PAGE; const list = $q("#zk-results .zk-list"); const ps = W.lastList;
    if (!ps || !list) { const box = $q("#zk-results"); if (box) { box.innerHTML = resultsHTML(); watchMore(); } return; } // search results: render again with the larger limit
    list.insertAdjacentHTML("beforeend", ps.slice(lim, lim + PAGE).map(p => noteRow(p)).join("")); const mb = $q("#zk-results .zk-more"); if (mb) mb.outerHTML = moreBox(ps.length - lim - PAGE); watchMore();
  };
  // the "Show more" row loads the next page when it scrolls into view
  let moreIO = null;
  /** Load the next page of results when the Show more button scrolls into view. */
  function watchMore() { const mb = $q("#zk-results .zk-more"); if (moreIO) moreIO.disconnect(); if (!mb || !window.IntersectionObserver || W.test.noAutoMore) return; moreIO = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { moreIO.disconnect(); ACT["zk-more"](); } }, { rootMargin: "300px 0px" }); moreIO.observe(mb); }
  document.addEventListener("keydown", e => { const el = e.target; if (!el || el.id !== "zk-q" || e.key !== "Enter" || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return; if (!String(el.value || "").trim()) return; e.preventDefault(); omni(el.value); });
  ACT["zk-ftag"] = (el, e, c) => { S.ui.zkTag = c.v || ""; S.ui.zkLim = 0; if (S.route !== "zk") go("zk"); else renderBody(); };
  ACT["zk-skip"] = (el, e, c) => { S.ui.zkSkip = (S.ui.zkSkip || []).concat(c.v); S.ui.zkLit = null; renderBody(); };
  ACT["zk-proc"] = (el, e, c) => { const to = el.dataset.to; if (to === "literature") { S.ui.zkLit = c.v; renderBody(); setTimeout(() => { const f = $q("[data-zk-inbox-src]"); if (f) f.focus(); }, 30); return; } setType(c.v, to); toastT("processed", "Note type: {type}.", { type: typeLabel(to) }); renderBody(); };
  ACT["zk-proc-lit"] = (el, e, c) => { const src = {}; $qa("[data-zk-inbox-src]").forEach(i => { const v = i.value.trim().slice(0, 300); if (v) src[i.dataset.zkInboxSrc] = v; }); setZk(c.v, Object.keys(src).length ? { src } : {}); setType(c.v, "literature"); S.ui.zkLit = null; toastT("processed", "Note type: {type}.", { type: typeLabel("literature") }); renderBody(); };
  ACT["zk-proc-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = IT("confirmLetGo", "Move to Trash"); setTimeout(() => { if (el.isConnected) delete el.dataset.confirm; }, 3500); return; } AFP.trash(c.v); IXK = ""; toast(IT("trashed", "Moved the note to the Trash."), () => { AFP.restore(c.v); IXK = ""; }); renderBody(); };
  ACT["zk-link-mention"] = (el, e, c) => { if (linkMention(c.v, el.dataset.to)) toastT("linked", "Linked."); renderBody(); };
  ACT["zk-g-type"] = el => { const u = gui(); u.types = Object.assign({}, u.types, { [el.dataset.v]: el.checked ? undefined : false }); renderBody(); };
  ACT["zk-g-tag"] = el => { gui().tag = el.value; renderBody(); };
  ACT["zk-g-color"] = el => { gui().color = el.value; renderBody(); };
  ACT["zk-g-depth"] = el => { gui().depth = Math.max(1, Math.min(5, +el.value || 1)); renderBody(); };
  ACT["zk-g-orphans"] = el => { gui().orphans = !!el.checked; renderBody(); };
  ACT["zk-g-arrows"] = el => { gui().arrows = !!el.checked; drawGraph($q("#zk-canvas")); };
  ACT["zk-g-set"] = el => { const k = el.dataset.k; if (!["size", "link", "rep", "dist"].includes(k)) return; gui()[k] = Math.round((+el.value || 1) * 10) / 10; if (k === "rep" || k === "dist") { G.viewKey = ""; renderBody(); } else drawGraph($q("#zk-canvas")); };
  ACT["zk-g-reset"] = () => { Object.assign(gui(), { size: 1, link: 1, rep: 1, dist: 1, arrows: false }); G.pins = new Map(); G.key = ""; G.viewKey = ""; renderBody(); };
  ACT["zk-g-setopen"] = () => { setTimeout(() => { const d = $q(".zk-gset"); S.ui.zkGset = !!(d && d.open); }, 0); };
  // graph text filter: redraw as you type, keeping the focus in the field
  let gqT = null;
  document.addEventListener("input", e => { const el = e.target; if (!el || !el.matches || !el.matches("[data-zk-gq]")) return; gui().q = el.value; clearTimeout(gqT); gqT = setTimeout(() => { const cv = $q("#zk-canvas"); if (!cv) return; computeGraph(); G.viewKey = ""; drawGraph(cv); const g = G.cache; cv.setAttribute("aria-label", IT("graphAria", "Graph of {nodes, plural, one {# note} other {# notes}} and {edges, plural, one {# link} other {# links}}. Click a note to open it; drag to pan, scroll or +/− to zoom.", { nodes: g.nodes.length, edges: g.edges.length })); }, W.test.gqDelay != null ? W.test.gqDelay : 120); });
  ACT["zk-g-global"] = () => { gui().center = null; renderBody(); };
  ACT["zk-g-zoom"] = (el, e, c) => zoomAt($q("#zk-canvas"), +c.v);
  /** Fit the canvas to the window (FULL-ZETTELKASTEN round-11 bug 2): its height becomes the room left below its top
   *  (320–640 px) and it is scrolled into view, so a fitted graph is wholly on screen (test/g-notes.smoke.js GN-05). */
  function fitRoom(cv) {
    if (!cv) return; const top = cv.getBoundingClientRect().top, vh = window.innerHeight;
    cv.style.height = Math.max(320, Math.min(640, Math.floor(vh - Math.max(0, top) - 12))) + "px";
    const r = cv.getBoundingClientRect(); if (r.top < 0 || r.bottom > vh) cv.scrollIntoView({ block: "nearest" });
  }
  ACT["zk-g-fit"] = () => { const cv = $q("#zk-canvas"); fitRoom(cv); G.viewKey = ""; drawGraph(cv); };
  ACT["zk-split"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return; const r = liveRange(p.id);
    if (!r) { toastT("selectFirst", "Select some text in the note first."); return; }
    const div = document.createElement("div"); div.appendChild(r.cloneContents());
    let md = ""; try { md = window.AFE && AFE.htmlToMd ? AFE.htmlToMd(div) : div.textContent; } catch (x) { md = div.textContent; } md = String(md || r.toString()).trim(); if (!md) return;
    const n = createNote({ title: firstLine(md), body: md, type: typeOf(p), up: p.zk.id, rel: "branch", parentId: p.parentId || null });
    const before = AFP.get(p.id).body; const ed = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('[contenteditable="true"]');
    let ok = false; if (ed) { ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ok = document.execCommand("insertText", false, linkText(n)); }
    setTimeout(() => {
      const q = AFP.get(p.id); if (!ok || q.body === before || !q.body.includes(String(n.zk.id))) { const plainSel = r.toString().trim(); const b = q.body.includes(md) ? q.body.replace(md, linkText(n)) : plainSel && q.body.includes(plainSel) ? q.body.replace(plainSel, linkText(n)) : q.body.replace(/\s+$/, "") + "\n\n" + linkText(n); AFP.update(p.id, { body: b }); }
      IXK = ""; lastSel = null; toast(IT("splitDone", "Moved the selection to note {id}.", { id: n.zk.id })); scheduleRender();
    }, 500);
  };
  /** A note picker dialog (search the slip box, pick one) for linking, merging and moving. */
  function pickNote(opts) {
    openModal(`<h2>${esc(opts.title)}</h2>${opts.sub ? `<p class="sub">${esc(opts.sub)}</p>` : ""}<input id="zk-pick-q" class="ctl" type="search" placeholder="${esc(IT("searchPh", "Search the slip box"))}" aria-label="${esc(IT("searchPh", "Search the slip box"))}" data-act-ex="${esc(opts.except || "")}" data-pick-act="${esc(opts.act)}" data-pick-v="${esc(opts.v)}"><div class="stack zk-picks" id="zk-pick-res">${pickRes("", opts.except, opts.act, opts.v)}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  }
  /** The picker's results for a query (the note itself left out). */
  const pickRes = (q, except, act, v) => search(q).filter(p => p.id !== except).slice(0, 30).map(p => `<button type="button" class="choice zk-pick" data-act="${esc(act)}" data-v="${esc(v)}" data-to="${esc(p.id)}"><span class="zk-id mono">${esc(p.zk.id)}</span><b>${esc(titleOf(p))}</b></button>`).join("") || `<p class="muted">${esc(IT("none", "No notes here."))}</p>`;
  document.addEventListener("input", e => { const el = e.target; if (!el || el.id !== "zk-pick-q") return; const box = $q("#zk-pick-res"); if (box) box.innerHTML = pickRes(el.value, el.dataset.actEx, el.dataset.pickAct, el.dataset.pickV); });
  ACT["zk-merge"] = (el, e, c) => pickNote({ title: IT("mergeTitle", "Merge a note into this one"), sub: IT("mergeSub", "Its text is added at the end, links to it point here, and it moves to the Trash."), act: "zk-merge-do", v: c.v, except: c.v });
  ACT["zk-merge-do"] = (el, e, c) => { closeModal(); if (merge(c.v, el.dataset.to)) toastT("merged", "Merged the notes."); scheduleRender(); };
  ACT["zk-link-note"] = (el, e, c) => pickNote({ title: IT("linkNote", "Link a note"), act: "zk-link-do", v: c.v, except: c.v });
  ACT["zk-link-do"] = (el, e, c) => { closeModal(); const q = AFP.get(el.dataset.to); if (!isNote(q)) return; insertAtCaret(c.v, linkText(q)); IXK = ""; setTimeout(scheduleRender, 500); };
  ACT["zk-task"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return; const ls = taskLines(p.body); const made = new Set(noteTasks(p.id, { done: true }).map(t => t.title));
    openModal(`<h2>${esc(IT("makeTask", "Make a task from a line"))}</h2><p class="sub">${esc(IT("makeTaskSub", "The task goes to your Inbox and links back to this note."))}</p><div class="stack zk-picks">${ls.length ? ls.map(l => `<button type="button" class="choice" data-act="zk-task-do" data-v="${esc(p.id)}" data-i="${l.i}" ${made.has(l.text.slice(0, 500)) ? "disabled" : ""}><b>${esc(l.text)}</b>${made.has(l.text.slice(0, 500)) ? `<span>${esc(IT("already", "Already a task"))}</span>` : ""}</button>`).join("") : `<p class="muted">${esc(IT("noLines", "Write something in the note first."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  ACT["zk-task-do"] = (el, e, c) => { closeModal(); const t = lineToTask(c.v, el.dataset.i); if (t) toastT("taskMade", "Added “{title}” to the Inbox.", { title: t.title.slice(0, 40) }); };
  ACT["zk-import"] = () => openModal(`<h2>${esc(IT("importTitle", "Import a slip box"))}</h2><p class="sub">${esc(IT("importSub", "Markdown files from Obsidian, Zettlr or The Archive. IDs come from file names (“202011171000 Title.md”) or front matter, tags from front matter and #tags; [[links]] keep working."))}</p><div class="hstack zk-wrap"><label class="btn primary">${esc(IT("pickFiles", "Choose files"))}<input type="file" multiple accept=".md,.markdown,.txt,.zip,image/*,.pdf" hidden data-act-change="zk-import-files"></label><label class="btn">${esc(IT("pickFolder", "Choose a folder"))}<input type="file" webkitdirectory multiple hidden data-act-change="zk-import-files"></label></div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  ACT["zk-import-files"] = async el => {
    const fs = [...(el.files || [])]; el.value = ""; if (!fs.length) return; closeModal();
    try {
      const list = [];
      // Markdown as text; other files (images, PDFs … that notes embed) as bytes for importFiles' attachments
      for (const f of fs) {
        if (/\.zip$/i.test(f.name) && typeof Zip !== "undefined") { (await Zip.read(f)).forEach(x => { if (hiddenPath(x.name) || /\/$/.test(x.name)) return; if (isNoteFile(x.name)) list.push({ name: x.name, text: new TextDecoder().decode(x.data) }); else if (extOf(x.name)) list.push({ name: x.name, data: x.data }); }); }
        else if (isNoteFile(f.name)) list.push({ name: f.webkitRelativePath || f.name, text: await f.text() });
        else if (extOf(f.name) && !hiddenPath(f.webkitRelativePath || f.name)) list.push({ name: f.webkitRelativePath || f.name, data: f.size > ATT_MAX && !(window.W7D && W7D.files && f.size <= W7D.files.capMB() * 1048576) ? { length: f.size } : new Uint8Array(await f.arrayBuffer()), type: f.type || "" });
      }
      const made = importFiles(list); const li = W.lastImport || {};
      toast([IT("imported", "{count, plural, one {Imported # note} other {Imported # notes}}.", { count: made.length }), li.attachments ? IT("attImported", "{count, plural, one {# attachment} other {# attachments}} added to the notes.", { count: li.attachments }) : "", li.skipped ? IW("attSkipped", "{count, plural, one {# file is} other {# files are}} too large for this device's file storage and stayed out.", { count: li.skipped }) : ""].filter(Boolean).join(" ")); go("zk");
      if (li.stored) await li.stored;
    } catch (x) { console.error(x); toast(x && x.code === "zip_limit" && x.message ? x.message : IT("importErr", "Those files couldn't be imported.")); }
  };
  actLayers("zk-import", "zk-import-files");
  ACT["zk-export"] = () => { const f = exportZip(); void f; };

  /* ======================================================================
     6. SIDEBAR, TASKS, SETTINGS, PALETTE, KEYS
     ====================================================================== */
  function sideHTML() {
    const ix = index(); const fl = ix.ns.filter(p => typeOf(p) === "fleeting").length;
    const items = (typeof navBtn === "function" ? [navBtn("zk", IT("tabNotes", "Notes"), "zkbox", ix.ns.length || ""), navBtn("zk-inbox", IT("tabInboxLong", "Process inbox"), "inbox", fl || "", fl > 0), navBtn("zk-graph", IT("tabGraph", "Graph"), "zkgraph"), navBtn("zk-tree", IT("tabTree", "Sequences"), "zktree"), navBtn("zk-review", IT("tabReview", "Review"), "repeat"), navBtn("zk-tags", IT("tabTags", "Tags"), "tag")] : []).join("");
    const tools = `<button data-act="zk-random" aria-label="${esc(IT("random", "Random note"))}" title="${esc(IT("random", "Random note"))}">${ic("zkdice")}</button><button data-act="zk-new" aria-label="${esc(IT("newNote", "New note"))}" title="${esc(IT("newNote", "New note"))}">${ic("plus")}</button>`;
    return typeof navGroupHTML === "function" ? navGroupHTML("zk", IT("box", "Slip box"), items, tools) : "";
  }
  SIDE_AFTER.push(side => {
    $qa('[data-nav-group="zk"]', side).forEach(x => x.remove()); if (!on()) return;
    const anchor = side.querySelector('[data-nav-group="afp-pages"]') || side.querySelector('[data-nav-group="projects"]'); const h = sideHTML();
    if (anchor) anchor.insertAdjacentHTML("afterend", h); else side.insertAdjacentHTML("beforeend", h);
  });
  if (typeof ROW_META !== "undefined") ROW_META.push(t => { if (!t || !t.zkNote) return ""; const p = AFP.get(t.zkNote); if (!p || p.deletedAt) return ""; return `<button type="button" class="zk-srcchip" data-act="nav" data-route="page-${esc(p.id)}" title="${esc(IT("srcNote", "Source note"))}"${prevAttr(p)}>🗃 ${esc(String(titleOf(p)).slice(0, 40))}</button>`; });
  if (typeof DRAWER_SECTIONS !== "undefined") DRAWER_SECTIONS.push(t => { if (!t || !t.zkNote) return ""; const p = AFP.get(t.zkNote); if (!p) return ""; return `<div class="zk-dsec"><span class="lbl">${esc(IT("srcNote", "Source note"))}</span><button type="button" class="btn sm" data-act="zk-open" data-v="${esc(p.id)}"${prevAttr(p)}>🗃 ${p.zk && p.zk.id ? `<span class="zk-id mono">${esc(p.zk.id)}</span>` : ""} ${esc(titleOf(p))}</button></div>`; });
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "zk", title: () => IT("setTitle", "Zettelkasten"), html: () => {
      const c = cfg(); const o = OW(); const wsl = o && o.multi() ? [{ id: DEF, name: o.name(DEF) }].concat(o.list().filter(w => w.id !== DEF)) : [];
      return `<label class="switch"><input type="checkbox" data-act-change="zk-set-on" ${c.on ? "checked" : ""}><span>${esc(IT("setOn", "Zettelkasten mode"))}<div class="sub">${esc(IT("setOnSub", "Adds a Slip box with note IDs, note types, backlinks, a graph and an inbox to process. Notes are pages, so they sync like pages."))}</div></span></label>`
        + (wsl.length ? `<div class="lbl">${esc(IT("setWs", "Per workspace"))}</div>${wsl.map(w => { const v = c.ws && typeof c.ws[w.id] === "boolean" ? (c.ws[w.id] ? "on" : "off") : ""; return `<label class="zk-wsrow">${esc(w.name)}<select class="ctl sm" data-act-change="zk-set-ws" data-v="${esc(w.id)}"><option value="" ${!v ? "selected" : ""}>${esc(IT("wsDefault", "Like the switch above"))}</option><option value="on" ${v === "on" ? "selected" : ""}>${esc(IT("wsOn", "On"))}</option><option value="off" ${v === "off" ? "selected" : ""}>${esc(IT("wsOff", "Off"))}</option></select></label>`; }).join("")}` : "")
        + `<label>${esc(IT("setIds", "Note IDs"))}<select class="ctl" data-act-change="zk-set-ids"><option value="time" ${c.idStyle !== "luhmann" ? "selected" : ""}>${esc(IT("idTime", "Timestamp (YYYYMMDDHHmm)"))}</option><option value="luhmann" ${c.idStyle === "luhmann" ? "selected" : ""}>${esc(IT("idLuhmann", "Folgezettel (1, 1a, 1a1, 1b)"))}</option><option value="custom" ${c.idStyle === "custom" ? "selected" : ""}>${esc(LX("zkx.idCustom", "Custom pattern"))}</option></select></label>` + extra(W.setExtra, c)
        + `<label>${esc(IT("setWords", "Soft word limit per note"))}<input class="ctl" type="number" min="0" max="10000" step="50" value="${esc(c.wordLimit)}" data-act-change="zk-set-words" style="max-width:140px"></label>`
        + `<div class="hstack zk-wrap"><button type="button" class="btn" data-act="zk-import">${esc(IT("import", "Import Markdown folder"))}</button><button type="button" class="btn" data-act="zk-export">${esc(IT("export", "Export slip box (.zip)"))}</button></div>`;
    } });
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF.zk = "general";
  }
  const refreshSettings = () => { if (/^settings/.test(String(S.route || ""))) renderBody(); };
  ACT["zk-set-on"] = el => { setCfg({ on: !!el.checked }); refreshSettings(); };
  ACT["zk-set-ws"] = el => { const ws = Object.assign({}, cfg().ws || {}); if (el.value === "on") ws[el.dataset.v] = true; else if (el.value === "off") ws[el.dataset.v] = false; else delete ws[el.dataset.v]; setCfg({ ws }); };
  ACT["zk-set-ids"] = el => { setCfg({ idStyle: ["luhmann", "custom"].includes(el.value) ? el.value : "time" }); refreshSettings(); };
  W.setExtra = [];
  ACT["zk-set-words"] = el => setCfg({ wordLimit: Math.max(0, Math.min(10000, Math.round(+el.value) || 0)) });
  // command palette (entries hide themselves while the mode is off) and keys
  const RUN = { zkNew: () => ACT["zk-new"](), zkRandom: () => ACT["zk-random"](), zkGraph: () => { gui().center = null; go("zk-graph"); }, zkInbox: () => go("zk-inbox") };
  const LBL = { zkNew: () => IT("kNew", "Slip box: New note"), zkRandom: () => IT("kRandom", "Slip box: Random note"), zkGraph: () => IT("kGraph", "Slip box: Graph"), zkInbox: () => IT("kInbox", "Slip box: Process inbox") };
  const KEYS = { zkNew: "Alt+Shift+z", zkRandom: "Alt+Shift+r", zkGraph: "Alt+Shift+g", zkInbox: "Alt+Shift+i" };
  PALETTE_PROVIDERS.push(() => Object.keys(RUN).map(k => ({ zk: true, group: "Commands", label: () => { if (!on()) throw new Error("off"); return LBL[k](); }, hint: () => (window.UX && UX.effKey ? UX.effKey(k) : KEYS[k]), run: () => setTimeout(RUN[k], 0) })));
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(Object.keys(RUN).map(k => [k, LBL[k](), () => (on() ? RUN[k]() : false), LBL[k]]), { standard: Object.assign({}, KEYS) });
  window.addEventListener("keydown", e => {
    if (!on() || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.isComposing) return; if ($q("#modalWrap") && !$q("#modalWrap").hidden) return;
    const name = typeof KP !== "undefined" && KP.keyName ? KP.keyName(e) : ""; const k = Object.keys(RUN).find(id => (window.UX && UX.effKey ? UX.effKey(id) : KEYS[id]) === name);
    if (!k) return; e.preventDefault(); e.stopPropagation(); RUN[k]();
  }, true);

  /* ======================================================================
     7. STYLES (logical properties for right-to-left layouts)
     ====================================================================== */
  addStyle(`
  .zk-id{font-family:var(--f-mono);font-size:12px;color:var(--muted);background:var(--surface-2);border-radius:4px;padding:0 4px;white-space:nowrap}
  .zk-id-big{font-size:13px;padding:2px 6px}
  .zk-dot{display:inline-block;width:9px;height:9px;border-radius:50%;flex:none;margin-inline-end:5px;vertical-align:middle}
  .zk-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
  .zk-type{width:auto;max-width:100%}
  .zk-wc{font-size:12px;color:var(--muted)}
  .zk-wc.warn{color:var(--warn);font-weight:600}
  .zk-wc.warn::before{content:"⚠ "}
  .zk-tools{display:flex;flex-wrap:wrap;gap:6px}
  .zk-srcbox,.zk-src-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px 10px}
  .zk-src-g label{display:flex;flex-direction:column;font-size:12px;color:var(--muted);gap:2px;min-width:0}
  .zk-src-g .ctl{min-width:0;width:100%}
  @media (min-width:521px){.afp-afe-doc .zk-panel{padding-inline-start:46px}}
  .zk-panel{margin-top:22px;border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:14px;min-width:0}
  .zk-sub h3,.zk-sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 0 4px}
  .zk-bl,.zk-nb{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:start;padding:6px;border-radius:6px;min-width:0}
  .zk-nb{flex-direction:row;align-items:center;gap:6px;flex-wrap:wrap}
  .zk-bl:hover,.zk-nb:hover{background:var(--surface-2)}
  .zk-bl b{font-weight:600;overflow:hidden;text-overflow:ellipsis;max-width:100%}
  .zk-ctx{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .zk-nbs{display:flex;flex-direction:column}
  .zk-um{display:flex;align-items:center;gap:6px}
  .zk-um .zk-bl{flex:1}
  .zk-orphan{font-size:13px;color:var(--warn);margin:0}
  .zk-atom{color:var(--accent);border-bottom:1px dashed var(--accent);cursor:pointer;border-radius:3px;padding:0 2px}
  .zk-atom::before{content:"⧉ ";font-size:.85em;opacity:.7}
  .zk-pop{position:fixed;z-index:80;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:10px 12px;font-size:13px;pointer-events:none;max-height:260px;overflow:hidden;text-align:start}
  .zk-pop-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px}
  .zk-pop-ctx{background:var(--accent-soft);border-radius:6px;padding:4px 6px;margin-bottom:6px;font-size:12px}
  .zk-pop-b{color:var(--muted);overflow-wrap:anywhere}
  .zk-tchip{display:inline-flex;align-items:center;font-size:12px}
  .zk-tag{color:var(--accent);font-size:12px}
  .zk-tabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 10px;border-bottom:1px solid var(--line)}
  .zk-tab{padding:6px 10px;border-bottom:2px solid transparent;color:var(--muted)}
  .zk-tab.on{color:var(--fg);border-bottom-color:var(--accent);font-weight:600}
  .zk-bar{display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap}
  .zk-bar .ctl{flex:1 1 200px;min-width:0}
  .zk-seg{flex-wrap:wrap;margin-bottom:8px;max-width:100%}
  .zk-row .row-title{overflow-wrap:anywhere}
  .zk-small{font-size:12px}
  .zk-counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:10px}
  .zk-count{display:flex;flex-direction:column;gap:2px;padding:8px 10px}
  .zk-count b{font-size:22px;font-family:var(--f-display)}
  .zk-count span{font-size:12px;color:var(--muted);display:flex;align-items:center}
  .zk-proc{display:flex;flex-direction:column;gap:8px;min-width:0}
  .zk-proc-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .zk-proc-b{white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}
  .zk-proc-acts{display:flex;flex-wrap:wrap;gap:6px}
  .zk-src{display:flex;flex-direction:column;gap:8px}
  .zk-gbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:8px}
  .zk-ggroups{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-bottom:8px}.zk-ggrp{display:inline-flex;align-items:center;gap:4px;min-width:0}.zk-ggrp .ctl{width:min(240px,60vw)}.zk-gcol{width:28px;height:28px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}
  .zk-gtypes{display:flex;flex-wrap:wrap;gap:8px}
  .zk-gt,.zk-gl{display:inline-flex;align-items:center;gap:4px;font-size:13px}
  .zk-gl .ctl{width:auto;max-width:160px}
  .zk-gzoom{display:inline-flex;gap:4px;margin-inline-start:auto}
  .zk-gwrap{border:1px solid var(--line);border-radius:10px;background:var(--surface);overflow:hidden}
  .zk-canvas{display:block;width:100%;height:min(70vh,640px);min-height:320px;cursor:grab;touch-action:none}
  .zk-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:6px}
  .zk-legend span{display:inline-flex;align-items:center}
  .zk-tree,.zk-tree ul{list-style:none;margin:0;padding-inline-start:16px}
  .zk-tree{padding-inline-start:0}
  .zk-tree ul{border-inline-start:1px dashed var(--line)}
  .zk-tnode{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;text-align:start;max-width:100%;min-width:0}
  .zk-tnode span:last-child{overflow:hidden;text-overflow:ellipsis}
  .zk-tnode:hover{background:var(--surface-2)}
  .zk-tagtree{list-style:none;margin:0;padding:0}
  .zk-tagtree li{padding-inline-start:calc(var(--d) * 18px)}
  .zk-tagb{display:inline-flex;gap:8px;align-items:center;padding:4px 6px;border-radius:6px;color:var(--accent)}
  .zk-tagb:hover{background:var(--surface-2)}
  .zk-sec{margin-top:14px}
  .zk-wrap{flex-wrap:wrap;gap:6px}
  .zk-picks{max-height:50vh;overflow-y:auto;gap:4px;margin-top:8px}
  .zk-pick{display:flex;align-items:center;gap:8px;text-align:start}
  .zk-srcchip{font-size:12px;color:var(--accent);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zk-dsec{display:flex;flex-direction:column;gap:4px;margin-top:6px}
  .zk-wsrow{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .zk-wsrow .ctl{width:auto}
  .zk-boxlink{display:flex;gap:6px}
  .zk-sort{display:inline-flex;gap:4px;align-items:center;flex:none}
  .zk-sort .ctl{width:auto;max-width:200px}
  .zk-sort .icon-btn.on{color:var(--accent)}
  .zk-omni{display:flex;align-items:center;gap:8px;width:100%;text-align:start;padding:8px 10px;margin-bottom:6px;border:1px dashed var(--accent);border-radius:8px;color:var(--accent);min-width:0}
  .zk-omni span{flex:1;min-width:0;overflow-wrap:anywhere}
  .zk-omni kbd{font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 4px}
  .zk-omni:hover,.zk-omni:focus-visible{background:var(--accent-soft)}
  .zk-more{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}
  .zk-gq{width:auto;min-width:0;flex:0 1 180px}
  .zk-gset{margin-bottom:8px;font-size:13px}
  .zk-gset summary{cursor:pointer;color:var(--muted)}
  .zk-gset-g{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding-top:6px}
  .zk-gset input[type=range]{width:110px}
  .zk-unres b{font-weight:500;border-bottom:1px dashed var(--muted);color:var(--muted)}
  @media (max-width:520px){.zk-tools .btn span{display:none}.zk-canvas{height:60vh}.zk-gzoom{margin-inline-start:0}}
  `);

  return W;
})();
if (typeof module !== "undefined") module.exports = ZettelCore;
