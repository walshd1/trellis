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
  /** @type {any} open namespace: other code adds members (window.ZK is any in app/types/globals.d.ts) */ const W = window.ZK = { core: C, test: {}, saved: [], perf: {} };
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
     SETTINGS AND MODE
     ====================================================================== */
  const OW = () => (typeof OrgWs !== "undefined" && OrgWs && typeof OrgWs.active === "function" ? OrgWs : null);
  const activeWs = () => { const o = OW(); return o ? o.active() : DEF; };
  const cfg = () => Object.assign({ on: false, ws: {}, idStyle: "time", wordLimit: 500, sort: "", sortRev: false }, S.settings.zk || {});
  function setCfg(patch) { setSetting("zk", Object.assign({}, S.settings.zk || {}, patch)); if (typeof renderSide === "function") renderSide(); }
  /** Is Zettelkasten mode on in the open workspace? A workspace's own choice wins over the global switch. */
  function on() { const c = cfg(); const w = c.ws && c.ws[activeWs()]; return typeof w === "boolean" ? w : !!c.on; }
  W.on = on; W.cfg = cfg; W.setCfg = setCfg;

  /* ======================================================================
     NOTES AND THE LINK INDEX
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
  const ixDirty = () => { IXK = ""; }; // for js/notes/zettel-views.js, which cannot assign this file's IXK
  const nextTopLuhmann = taken => { let max = 0; taken.forEach(id => { if (/^\d+$/.test(id) && id.length < 7) max = Math.max(max, +id); }); return String(max + 1); };
  /** A new note id in the configured style (timestamp, Luhmann branch / continuation of o.from, or counter), unused in the slip box. @param {{from?: string, rel?: string}} [o] @param {Set<string>} [taken] */
  function newId(o = {}, taken = takenIds()) {
    const st = cfg().idStyle, now = wallNow();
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
    const tb = f.body == null && window.NoteTemplates && typeof NoteTemplates.typeBody === "function" ? NoteTemplates.typeBody(zk.type, { title: f.title || "", id: zk.id }) : "";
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
      const q = AFP.get(pid); if (q && String(q.title || "").trim() === raw) AFP.update(pid, { title: String(oldTitle) }); else if (window.PagesStore && PagesStore.flush) PagesStore.flush();
      IXK = ""; scheduleRender();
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
  const b64 = b64FromBytes; // core.js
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
      const rx = cfg().idRegex ? SearchQuery.safeRegex(cfg().idRegex).re : null; const rf = t => { const x = rx && rx.exec(t); return x ? x[1] || x[0] : ""; };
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
    pages.forEach(p => AFP.update(p.id, { zk: p.zk }, true)); if (window.PagesStore && PagesStore.flush) PagesStore.flush(); IXK = "";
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
    const name = `slip-box-${today()}.zip`;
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
     GRAPH (canvas, own force-directed layout)
     ====================================================================== */
  const G = { cache: null, key: "", view: null, viewKey: "", mode: "notes" };
  // q: text filter, orphans: show notes without links, size / link: node and line scale, arrows, rep / dist: layout forces (w12n)
  const gui = () => { const k = G.mode === "all" ? "omG" : "zkG"; S.ui[k] = Object.assign({ color: "type", types: {}, tag: "", depth: 1, center: null, q: "", orphans: true, size: 1, link: 1, arrows: false, rep: 1, dist: 1, titles: true, icons: false, rels: true, files: false, cluster: false }, S.ui[k] || {}); return S.ui[k]; };
  const openNote = pid => { closeModal(); S.search = ""; go("page-" + pid); };
  const dot = t => `<span class="zk-dot" style="background:${TYPE_COL[t]}" aria-hidden="true"></span>`;
  const typeChip = p => `<span class="zk-tchip zk-t-${typeOf(p)}">${dot(typeOf(p))}${esc(typeLabel(typeOf(p)))}</span>`;
  const prevAttr = (p, ctx) => ` data-zk-prev="${esc(p.id)}"${ctx ? ` data-zk-ctx="${esc(ctx)}"` : ""}`;
  /** One note row in a slip-box list: id, title, type, tags, excerpt and link counts (preview on hover). */
  function noteRow(p, extra = "") {
    const ix = index(); const tags = (ix.tags.get(p.id) || []).slice(0, 4);
    return `<div class="row zk-row" data-act="zk-open" data-v="${esc(p.id)}" role="button" tabindex="0"${prevAttr(p)}><div class="row-main"><div class="row-title"><span class="zk-id mono">${esc(p.zk.id)}</span> ${esc(titleOf(p))}</div><div class="row-meta">${typeChip(p)}${tags.map(t => `<span class="zk-tag">#${esc(t)}</span>`).join("")}<span>${esc(IT("linksN", "{out} out · {in} in", { out: ix.out.get(p.id).size, in: ix.inn.get(p.id).size }))}</span>${extra}</div></div></div>`;
  }
  /** The slip box header's actions: Random note and New note. */
  const ACTIONS_HTML = () => `<button type="button" class="btn sm" data-act="zk-random">${ic("zkdice")}<span>${esc(IT("random", "Random note"))}</span></button><button type="button" class="btn sm primary" data-act="zk-new">${ic("plus")}<span>${esc(IT("newNote", "New note"))}</span></button>`;
  /** More slip-box tabs (js/notes/zettel-tools.js): {r: route, label(), title(), body()}. */
  W.tabs = [];
  ROUTES.push(route => {
    const r = String(route || ""); const xt = W.tabs.find(t => t.r === r); if ((!/^zk(-inbox|-graph|-tree|-review|-tags)?$/.test(r) && !xt) || !on()) return null;
    const titles = { zk: IT("box", "Slip box"), "zk-inbox": IT("inboxTitle", "Process slip-box inbox"), "zk-graph": IT("graphTitle", "Graph"), "zk-tree": IT("treeTitle", "Sequences (Folgezettel)"), "zk-review": IT("reviewTitle", "Review"), "zk-tags": IT("tagsTitle", "Tags") }; if (xt) titles[r] = xt.title();
    return { kind: "zk", zk: r, title: titles[r], noQuickAdd: true, wide: r === "zk-graph", get actions() { return ACTIONS_HTML(); } };
  });
  ROUTES.push(route => (route === "graph" ? { kind: "zk", zk: "graph", title: LX("dx.em.graph", "Graph"), noQuickAdd: true, wide: true } : null));
  /** Plug-in points for the note page (wave 12, js/notes/zettel-tools.js): W.headExtra / W.panelTop / W.panelEnd are lists of p => html. */
  W.headExtra = []; W.panelTop = []; W.panelEnd = [];
  const extra = (list, p) => list.map(f => { try { return f(p) || ""; } catch (e) { console.error(e); return ""; } }).join("");
  /* The views, the note page's head and panel, hover previews and the note actions are js/notes/zettel-views.js, the Lazy
     group "zkview" (CONTRACT.md section 5 "Lazy groups"): loaded at boot while Zettelkasten mode is on in any workspace (and
     at once when a settings change turns it on), else on first use: a slip-box route (BODY.zk), an ACT below, or a note page
     drawn by the layer below, which keeps the slip box's old place in the body:afp-page chain. */
  const anyOn = s => { const z = (s && s.zk) || {}; return !!z.on || Object.values(z.ws || {}).includes(true); };
  Lazy.group("zkview", { files: ["js/notes/zettel-views.js"], eagerWhen: anyOn, kb: 64, area: "notes" });
  Lazy.body("zkview", "zk");
  Lazy.act("zkview", "zk-gg-add", "zk-gg-del", "zk-gg-q", "zk-gg-col", "zk-new", "zk-open", "zk-random", "zk-add", "zk-type", "zk-after", "zk-branch", "zk-local", "zk-ftype", "zk-sort", "zk-sort-rev", "zk-omni", "zk-more", "zk-ftag", "zk-skip", "zk-proc", "zk-proc-lit", "zk-proc-del", "zk-link-mention", "zk-g-type", "zk-g-tag", "zk-g-color", "zk-g-depth", "zk-g-orphans", "zk-g-arrows", "zk-g-set", "zk-g-reset", "zk-g-setopen", "zk-g-global", "zk-g-zoom", "zk-g-fit", "zk-split", "zk-merge", "zk-merge-do", "zk-link-note", "zk-link-do", "zk-task", "zk-task-do", "zk-import", "zk-import-files", "zk-export");
  if (BODY["afp-page"]) Layers.add("body:afp-page", (args, inner) => {
    if (W._page) return W._page(args, inner);
    if (on()) Lazy.load("zkview").then(() => { if (/^page-/.test(String(S.route || ""))) renderBody(); }, () => {});
    return inner(args);
  });

  /* ======================================================================
     SIDEBAR, TASKS, SETTINGS, PALETTE, KEYS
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
     STYLES (logical properties for right-to-left layouts)
     ====================================================================== */
  addStyle(`
  .zk-id{font-family:var(--f-mono);font-size:12px;color:var(--muted);background:var(--surface-2);border-radius:4px;padding:0 4px;white-space:nowrap}
  .zk-dot{display:inline-block;width:9px;height:9px;border-radius:50%;flex:none;margin-inline-end:5px;vertical-align:middle}
  .zk-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
  .zk-type{width:auto;max-width:100%}
  .zk-tools{display:flex;flex-wrap:wrap;gap:6px}
  .zk-srcbox,.zk-src-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px 10px}
  @media (min-width:521px){.afp-afe-doc .zk-panel{padding-inline-start:46px}}
  .zk-panel{margin-top:22px;border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:14px;min-width:0}
  .zk-sub h3,.zk-sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 0 4px}
  .zk-bl,.zk-nb{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:start;padding:6px;border-radius:6px;min-width:0}
  .zk-bl:hover,.zk-nb:hover{background:var(--surface-2)}
  .zk-bl b{font-weight:600;overflow:hidden;text-overflow:ellipsis;max-width:100%}
  .zk-um .zk-bl{flex:1}
  .zk-atom{color:var(--accent);border-bottom:1px dashed var(--accent);cursor:pointer;border-radius:3px;padding:0 2px}
  .zk-atom::before{content:"⧉ ";font-size:.85em;opacity:.7}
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
  .zk-gbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:8px}
  .zk-gt,.zk-gl{display:inline-flex;align-items:center;gap:4px;font-size:13px}
  .zk-gl .ctl{width:auto;max-width:160px}
  .zk-gzoom{display:inline-flex;gap:4px;margin-inline-start:auto}
  .zk-gwrap{border:1px solid var(--line);border-radius:10px;background:var(--surface);overflow:hidden}
  .zk-tree,.zk-tree ul{list-style:none;margin:0;padding-inline-start:16px}
  .zk-tree{padding-inline-start:0}
  .zk-tree ul{border-inline-start:1px dashed var(--line)}
  .zk-tagb{display:inline-flex;gap:8px;align-items:center;padding:4px 6px;border-radius:6px;color:var(--accent)}
  .zk-tagb:hover{background:var(--surface-2)}
  .zk-sec{margin-top:14px}
  .zk-wrap{flex-wrap:wrap;gap:6px}
  .zk-srcchip{font-size:12px;color:var(--accent);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zk-dsec{display:flex;flex-direction:column;gap:4px;margin-top:6px}
  .zk-wsrow{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .zk-wsrow .ctl{width:auto}
  .zk-sort{display:inline-flex;gap:4px;align-items:center;flex:none}
  .zk-sort .ctl{width:auto;max-width:200px}
  .zk-sort .icon-btn.on{color:var(--accent)}
  .zk-omni{display:flex;align-items:center;gap:8px;width:100%;text-align:start;padding:8px 10px;margin-bottom:6px;border:1px dashed var(--accent);border-radius:8px;color:var(--accent);min-width:0}
  .zk-omni span{flex:1;min-width:0;overflow-wrap:anywhere}
  .zk-omni kbd{font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 4px}
  .zk-omni:hover,.zk-omni:focus-visible{background:var(--accent-soft)}
  .zk-more{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}
  .zk-gq{width:auto;min-width:0;flex:0 1 180px}
  @media (max-width:520px){.zk-tools .btn span{display:none}.zk-canvas{height:60vh}.zk-gzoom{margin-inline-start:0}}
  `);

  W._h = { $q, $qa, ATT_MAX, C, G, IT, IW, SORTS, TYPES, TYPE_COL, W, addToBox, backlinks, cfg, createNote, dot, exportZip, extOf, extra, firstLine, gui, hiddenPath, importFiles, index, isNote, isNoteFile, ixDirty, lineToTask, linkMention, linkText, merge, newRelated, noOutgoing, noteRow, noteTasks, on, openNote, orphans, plainR, prevAttr, randomNote, search, setCfg, setType, setZk, sortList, tagTree, taskLines, titleOf, tree, treeParent, typeChip, typeLabel, typeOf, unlinked, unrevisited, words }; // for js/notes/zettel-views.js
  return W;
})();
if (typeof module !== "undefined") module.exports = ZettelCore;
