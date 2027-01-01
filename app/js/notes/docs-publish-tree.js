"use strict";
/* Trellis: publish a page with its sub-pages as one public page (docs/benchmarks/GAPS-INDUSTRY.md row D2).
 *
 * What it is: a new publish reference, "tree:<page id>". Its copy is one document: a contents list, then the page and
 * every page under it in the tree's order, each under a heading with its title (one level deeper per level of the
 * tree, the pages' own headings moved down with it). It is published, updated, auto-updated and unpublished like any
 * page, through the same code and the same rules (js/notes/docs-publish.js: DXP.kinds).
 * What is left out, always: a sub-page marked hidden (More → Hide from lists) and everything under it; trashed pages;
 * a page of another workspace or space than the first page's (the copy never crosses a namespace); and whatever a
 * single page's copy leaves out (other records, images from elsewhere). Images are inlined up to 4 MB and 200 in all;
 * pages past 1.8 MB of text are left out, and the copy says how many pages it holds.
 * What loads it: the Lazy group "publish" (js/notes/docs-publish.js; the dialog's "With sub-pages" choice is in
 * js/notes/docs-publish-ui.js), and docs-publish.js by itself before it auto-updates a "tree:" copy. No start-up code.
 * API: DXP.treeParts(pageId) → [{id, title, depth}] the pages a copy would hold; DXP.treeMarkdown(parts) with
 * [{title, depth, md}] → the one document's Markdown; DXP.kinds.tree(pageId) → {kind: "page", title, doc, count}.
 * Tests: test/industry-gaps.smoke.js (IG-46), test/industry-gaps.test.js (IGU-40).
 */
(function () {
  const W = DocsPublish, MAX_MD = 1.8 * 1024 * 1024, MAX_IMG = 4 * 1024 * 1024 * 1.37, MAX_IMGS = 200;
  /** Move every Markdown heading of a text down by n levels (never past level 6), leaving code blocks alone. */
  function shiftHeadings(md, n) {
    let fence = "";
    return String(md || "").split("\n").map(ln => { const f = /^\s*(```+|~~~+)/.exec(ln);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; return ln; }
      return fence ? ln : ln.replace(/^(#{1,6})(?=\s)/, h => "#".repeat(Math.min(6, h.length + n))); }).join("\n");
  }
  /** One document from the pages of a tree: a contents list, then each page under a heading with its title. */
  function treeMarkdown(parts) {
    return "[[toc]]\n\n" + parts.map(p => { const lv = Math.min(6, p.depth + 1); return "#".repeat(lv) + " " + String(p.title || "").replace(/\s+/g, " ").trim() + "\n\n" + shiftHeadings(p.md, lv).trim(); }).join("\n\n") + "\n";
  }
  /** The pages a copy of the tree under a page would hold, in the tree's order; see the file header for what is left out. */
  function treeParts(id) {
    const root = DX.page(id); if (!root || root.deletedAt) return []; const ws = root.workspaceId || null, out = [], seen = new Set();
    const walk = (p, depth) => { if (seen.has(p.id) || out.length >= 500) return; seen.add(p.id); out.push({ id: p.id, title: DX.titleOf(p), depth });
      AFP._h.children(p.id, { all: true }).filter(k => !k.hidden && (k.workspaceId || null) === ws).forEach(k => walk(k, depth + 1)); };
    walk(root, 0); return out;
  }
  W.kinds.tree = id => {
    const parts = treeParts(id); if (!parts.length) return null; const images = {}; let size = 0, imgBytes = 0, n = 0; const kept = [];
    for (const part of parts) { const d = W.pageDoc(part.id); if (!d) continue; if (size + d.md.length > MAX_MD) break;
      const md = d.md.replace(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\((img:\d+)\)/g, (m, alt, k) => { const v = d.images[k];
        if (!v || n >= MAX_IMGS || imgBytes + v.length > MAX_IMG) return alt ? `*${alt.split("|")[0]}*` : "";
        const key = "img:t" + (++n); images[key] = v; imgBytes += v.length; return `![${alt}](${key})`; });
      size += md.length; kept.push({ title: part.title, depth: part.depth, md }); }
    return { kind: "page", title: parts[0].title, doc: { md: treeMarkdown(kept), images }, count: kept.length };
  };
  Object.assign(W, { treeParts, treeMarkdown });
})();
