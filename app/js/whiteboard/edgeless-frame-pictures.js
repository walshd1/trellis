/* Whiteboard frame pictures in pages (prefix edg; FULL-AFFINE): a page block that shows a board frame as a picture, kept up to
 * date as the board changes; the board's Share button; the "Slides on a whiteboard (AI)" slash item. Part of the Lazy group
 * "whiteboard" (js/whiteboard/whiteboard.js). Registers: ACT edg-fpic; AFTER, Store.on, AFE.registerBlock, AFE.registerSlash.
 * Tests: test/r2-affine.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);

  /* ---------- frame pictures in pages ---------- */
  const FRAME_RE = /^\s*\[\[frame:([A-Za-z0-9_-]{1,80})~([A-Za-z0-9_-]{1,40})\]\]\s*$/;
  AFE.registerBlock({ id: "edg-frame", line: FRAME_RE, render: (md, mode, m) => { m = m || FRAME_RE.exec(md) || []; return `<figure class="edg-fref" data-pid="${E(m[1] || "")}" data-fid="${E(m[2] || "")}"></figure>`; } });
  /** The page and frame a frame picture points at, or null when either is gone or trashed. */
  function frameOf(pid, fid) { const p = AFP.get(pid); const f = p && Array.isArray(p.edgeless) ? p.edgeless.find(e => e && e.id === fid && e.type === "frame") : null; return p && !p.deletedAt && f ? { p, f } : null; }
  /** Draw every frame picture block under root as an SVG picture of its frame (redrawn only when the board changed; a gone frame says so). */
  function fillFrames(root) {
    (root || document).querySelectorAll(".edg-fref").forEach(el => {
      const x = frameOf(el.dataset.pid, el.dataset.fid); const ver = x ? String(x.p.updatedAt || 0) + ":" + (x.p.edgeless || []).length : "gone";
      if (el.dataset.ver === ver) return; el.dataset.ver = ver; el.contentEditable = "false";
      if (!x) { el.innerHTML = `<figcaption class="muted">${E(IT("frameGone", "This frame is no longer on its board."))}</figcaption>`; return; }
      const o = R.svgOf(x.p.id, { box: { x: x.f.x, y: x.f.y, w: x.f.w, h: x.f.h }, pad: 0 });
      if (el._edgUrl) URL.revokeObjectURL(el._edgUrl); // an <img> of a blob: SVG never runs anything inside it
      const src = o ? (el._edgUrl = URL.createObjectURL(new Blob([o.svg], { type: "image/svg+xml" }))) : "";
      const title = x.f.title || IT("t.frame", "Frame");
      el.innerHTML = `<button type="button" class="edg-fref-b" data-act="nav" data-route="page-${E(x.p.id)}~${E(x.f.id)}" title="${E(IT("openFrame", "Open the board at this frame"))}">${src ? `<img alt="${E(title)}" src="${E(src)}">` : ""}</button><figcaption>${ic("edgBoard", "i mini")} ${E(AFP.titleOf(x.p))} › ${E(title)}</figcaption>`;
    });
  }
  R.fillFrames = fillFrames;
  AFTER.push(() => setTimeout(() => fillFrames(), 0));
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "pages" && o.rec && Array.isArray(o.rec.edgeless))) setTimeout(() => fillFrames(), 40); });
  if (AFE.registerSlash) AFE.registerSlash({ id: "edg-frame-pic", label: () => IT("slashFramePic", "Frame picture"), keywords: "edgeless frame picture surface live image", icon: "▣", run: est => {
    const ts = []; AFP.pages().forEach(p => { if (!Array.isArray(p.edgeless)) return; M.frames(M.usable(p.edgeless)).forEach((f, i) => ts.push({ p, f, label: AFP.titleOf(p) + " › " + (f.title || IT("frameN", "Frame {n}", { n: i + 1 })) })); });
    R.framePickSt = est; R.framePicks = ts.slice(0, 200);
    openModal(`<h2>${E(IT("slashFramePic", "Frame picture"))}</h2><p class="sub">${E(IT("framePicSub", "A live picture of a board's frame, updated when the board changes."))}</p><div class="stack">${R.framePicks.length ? R.framePicks.map((t, i) => `<button type="button" class="choice" data-act="edg-fpic" data-v="${i}"><b>${E(t.label)}</b></button>`).join("") : `<p class="muted">${E(IT("noBoardFrames", "No whiteboard has frames yet."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button></div>`);
  } });
  ACT["edg-fpic"] = el => { const t = (R.framePicks || [])[+el.dataset.v]; const est = R.framePickSt; closeModal(); if (!t || !est) return; AFE.insertHTML(est, AFE.mdToHtml(`[[frame:${t.p.id}~${t.f.id}]]`)); setTimeout(() => fillFrames(), 30); };

  // Share and publish a whiteboard (js/notes/docs-publish.js, mode Edgeless: the board as a sanitised picture); hidden while
  // the Publishing feature (featPublish, Lazy group "publish") is off (test/plugins-switch.smoke.js DPL-04)
  R.hooks.topbar.push(() => (st() && Lazy.on("publish") ? R.btn("dxp-open", "link", LX("dx.pub.menu", "Share and publish…"), { v: "board:" + st().pid, text: LX("dx.pub.share", "Share") }) : ""));

  // "Slides on a whiteboard (AI)" (js/notes/docs-ai.js): registered here, after "Link to whiteboard frame", so /whiteboard still picks the link first
  if (AFE.registerSlash) AFE.registerSlash({ id: "dxa-slides-board", label: () => LX("dx.ai.slidesBoardL", "Slides on a whiteboard (AI)"), keywords: "ai slides presentation deck whiteboard edgeless frames", icon: "✦", when: () => Lazy.on("docsai"), run: est => { const d = est.wrap && est.wrap.closest("[data-afp-doc]"); const k = d && d.dataset.afpDoc; if (k && !k.startsWith("t:")) DocsAI.slides(k, "board"); } });

  addStyle(`
.edg-fref{margin:10px 0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface);user-select:none}
.edg-fref-b{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in}.edg-fref img{display:block;width:100%;height:auto;max-height:520px;object-fit:contain}
.edg-fref figcaption{display:flex;gap:6px;align-items:center;padding:6px 10px;font-size:12.5px;color:var(--muted);border-top:1px solid var(--line)}
`);
})();
