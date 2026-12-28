"use strict";
/* Trellis: Gantt handling (docs/benchmarks/GAPS-INDUSTRY.md row T25).
 *
 * What it is: three additions to a project's Gantt.
 *  - Link by dragging: each bar has a small round handle after its end. Dragging it onto another bar makes the first
 *    task precede the second (the same link the task panel's Dependencies section makes), with undo in the message.
 *  - Save as image: the Gantt as drawn (names, bars, month and week marks, today) as an SVG file.
 *  - Print: prints the Gantt alone, full width, without the app's chrome (the browser's print dialog offers PDF).
 * The handle is for a pointer; with the keyboard a link is made in the task panel, as before.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds an AFTER
 * entry (the handles and the two buttons, drawn over the Gantt that js/projects/project-gantt.js made) and the actions
 * plg-svg and plg-print.
 * API: Plane.ganttSVG(model) → SVG text, model = {title, from: "YYYY-MM-DD", days, dw, today?, rows: [{name, bars:
 * [{x, w, color, done}]}]}; Plane.ganttModel(root) reads that model from a drawn Gantt.
 * Tests: test/industry-gaps.smoke.js (IG-25), test/industry-gaps.test.js (IGU-20).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.gt."), P = Plane;
  const NAME_W = 200, ROW = 28, HEAD = 34;
  /** Text made safe for SVG: the four XML characters escaped and control characters dropped. */
  const x = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  /** A colour that is safe inside an SVG attribute, else a grey. */
  const colour = c => (/^(#[0-9a-f]{3,8}|rgba?\([0-9., %]+\))$/i.test(String(c || "").trim()) ? String(c).trim() : "#6b7280");
  /** The Gantt of the model as SVG text: a name column, one row per task, month labels, week lines, today's line. */
  function ganttSVG(m) {
    const days = Math.max(1, Math.min(3660, m.days | 0)), dw = m.dw || 30, W = NAME_W + days * dw, H = HEAD + m.rows.length * ROW + 8;
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui,sans-serif" font-size="12"><title>${x(m.title)}</title><rect width="${W}" height="${H}" fill="#fff"/>`];
    for (let i = 0, month = ""; i < days; i++) {
      const d = addDays(m.from, i), X = NAME_W + i * dw;
      if (d.slice(0, 7) !== month) { month = d.slice(0, 7); out.push(`<text x="${X + 4}" y="14" fill="#111" font-weight="600">${x(month)}</text><line x1="${X}" y1="0" x2="${X}" y2="${H}" stroke="#d1d5db"/>`); }
      else if (i % 7 === 0) out.push(`<line x1="${X}" y1="${HEAD}" x2="${X}" y2="${H}" stroke="#eef0f2"/>`);
      if (i % 7 === 0) out.push(`<text x="${X + 4}" y="28" fill="#6b7280" font-size="10">${x(d.slice(8))}</text>`);
    }
    m.rows.forEach((r, i) => {
      const y = HEAD + i * ROW;
      out.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#eef0f2"/><text x="8" y="${y + 18}" fill="#111">${x(String(r.name).slice(0, 30))}</text>`);
      r.bars.forEach(b => out.push(`<rect x="${NAME_W + b.x}" y="${y + 6}" width="${Math.max(2, b.w)}" height="16" rx="4" fill="${colour(b.color)}" fill-opacity="${b.done ? 0.35 : 0.8}"/>`));
    });
    const t = m.today ? diffDays(m.from, m.today) : -1;
    if (t >= 0 && t < days) out.push(`<line x1="${NAME_W + t * dw + dw / 2}" y1="${HEAD}" x2="${NAME_W + t * dw + dw / 2}" y2="${H}" stroke="#dc2626" stroke-dasharray="4 3"/>`);
    out.push(`<line x1="${NAME_W}" y1="0" x2="${NAME_W}" y2="${H}" stroke="#9ca3af"/></svg>`);
    return out.join("");
  }
  /** The model of a drawn Gantt (root holds its .g-ctl and .g-wrap). */
  function ganttModel(root, title) {
    const dw = ProjectUI._gantt.dayW(root), from = root.querySelector('[data-act-change="pj-grange"][data-v="from"]').value, tracks = [...root.querySelectorAll(".g-wrap .g-row")];
    const rows = tracks.map(row => ({ name: (row.querySelector(".g-name") || {}).textContent || "", bars: [...row.querySelectorAll(".g-track > [data-gbar], .g-track > [data-gsum]")].map(b => ({ x: parseFloat(b.style.left) || 0, w: parseFloat(b.style.width) || 0, color: getComputedStyle(b).borderTopColor, done: b.classList.contains("done") })) }));
    const track = root.querySelector(".g-wrap .g-track");
    return { title, from, days: Math.round((track ? parseFloat(track.style.width) : 0) / dw), dw, today: today(), rows: rows.map(r => Object.assign(r, { name: r.name.trim() })) };
  }
  Object.assign(P, { ganttSVG, ganttModel });
  const projectOpen = P._projectOpen; // js/plane/baselines.js, loaded before this file
  /** Start a link drag from a bar's handle: on release over another bar, the first task precedes the second. */
  function linkFrom(e, bar) {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault(); // not the bar's own move / resize drag
    const wrap = bar.closest(".g-wrap"), from = bar.dataset.gbar; wrap.classList.add("g-linking"); bar.classList.add("g-link-from");
    const over = ev => { const el = document.elementFromPoint(ev.clientX, ev.clientY), b = el && el.closest("[data-gbar]"); return b && b.dataset.gbar !== from ? b : null; };
    const mv = ev => { wrap.querySelectorAll(".g-link-to").forEach(b => b.classList.remove("g-link-to")); const b = over(ev); if (b) b.classList.add("g-link-to"); };
    const up = ev => {
      document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up);
      const b = ev.type === "pointerup" ? over(ev) : null; wrap.classList.remove("g-linking"); bar.classList.remove("g-link-from"); wrap.querySelectorAll(".g-link-to").forEach(el => el.classList.remove("g-link-to"));
      if (b) link(from, b.dataset.gbar);
    };
    document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
  }
  /** Make task a precede task b (unless they are linked that way already), redraw, and offer undo. */
  function link(a, b) {
    const A = S.tasks[a], B = S.tasks[b]; if (!A || !B || a === b) return false;
    if ((A.relations || []).some(r => r.taskId === b && (r.kind === "precedes" || r.kind === "blocking"))) { toast(T("linked", "These tasks are linked already.")); return false; }
    relateTasks(a, b, "precedes"); renderBody();
    toast(T("made", "“{a}” now precedes “{b}”", { a: A.title, b: B.title }), () => { unrelateTasks(a, b, "precedes"); renderBody(); });
    return true;
  }
  P.ganttLink = link;
  AFTER.push(() => {
    const p = projectOpen(), body = document.getElementById("viewBody"), ctl = p && body && body.querySelector(".g-ctl"); if (!ctl || ctl.querySelector(".plg-ctl")) return;
    ctl.insertAdjacentHTML("beforeend", String(html`<span class="plg-ctl hstack"><button class="btn sm" data-act="plg-svg" data-v="${p.id}">${T("svg", "Save as image")}</button><button class="btn sm" data-act="plg-print">${T("print", "Print")}</button></span>`));
    body.querySelectorAll(".g-track > [data-gbar]").forEach(bar => {
      if (!bar.querySelector("[data-grs]")) return; // a read-only Gantt has no resize handle and gets no link handle
      bar.insertAdjacentHTML("beforeend", String(html`<b class="g-link" data-glink aria-hidden="true" title="${T("handle", "Drag onto another task to link them")}"></b>`));
      bar.lastElementChild.addEventListener("pointerdown", e => linkFrom(e, bar));
    });
  });
  Object.assign(ACT, {
    "plg-svg": el => { const p = S.projects[el.dataset.v], body = document.getElementById("viewBody"); if (!p || !body.querySelector(".g-wrap")) return;
      saveDownload((p.name || "gantt").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) + "-gantt.svg", ganttSVG(ganttModel(body, p.name)), "image/svg+xml"); },
    "plg-print": () => { document.body.classList.add("plg-printing"); try { window.print(); } finally { setTimeout(() => document.body.classList.remove("plg-printing"), 500); } },
  });
  addStyle(`.plg-ctl{gap:6px}.g-link{position:absolute;right:-13px;top:6px;width:9px;height:9px;border-radius:50%;border:1.5px solid var(--bc);background:var(--surface);cursor:crosshair;opacity:0;touch-action:none}
  .g-bar:hover .g-link,.g-bar:focus-within .g-link,.g-linking .g-link,.g-link-from .g-link{opacity:1}.g-link-to{outline:2px solid var(--accent);outline-offset:2px}
  @media (pointer:coarse){.g-link{opacity:1;width:13px;height:13px;right:-17px;top:4px}}
  @media print{body.plg-printing #side,body.plg-printing .top,body.plg-printing #tabbar,body.plg-printing #drawer,body.plg-printing #viewHead,body.plg-printing #projHead,body.plg-printing .g-ctl,body.plg-printing #alerts,body.plg-printing #toasts,body.plg-printing .local-banner,body.plg-printing .g-link{display:none!important}
    body.plg-printing .app{display:block}body.plg-printing #view{margin:0!important;max-width:none!important}body.plg-printing .g-wrap{overflow:visible!important;border:0}body.plg-printing .g-name,body.plg-printing .g-head{position:static!important}}`);
})();
