/* Docs, round-2 additions (prefix dxr; FULL-AFFINE 40, 22, 170, 102, 96, 9, 167, 164, 135). Clean-room from the auditor's
 * specs (AFFiNE behaviour only). CONTRACT.md "Docs and sharing wave".
 *   - Peek view: Ctrl/Cmd-click a linked doc (mention chip or wiki link) opens it in a centred overlay editor (Open, Open in
 *     a new tab, Close); edits write to that page.
 *   - Synced doc, editable: a whole-page embed (![[Page]]) gets "Edit": the source page's editor mounts inside the block
 *     and writes to the source; "Done" goes back to the live read-only view.
 *   - Linked-doc view switch: hovering a page mention in a page shows Inline / Card / Embed, which rewrite its token
 *     ([[page:id|T]] inside text, alone on its line, or ![[page:id|T]]).
 *   - Info under the title (collapsed): created, updated, created by, words, backlinks and outgoing links.
 *   - The journal page lists the docs created and updated that day, with a link to the date page.
 *   - Code blocks: line-number and wrap toggles in the code bar; Settings → Editor: default code language, line numbers,
 *     wrap and the width of new pages.
 *   - More → Export as PNG: the page (title and blocks, pictures included) drawn on a canvas at 2× as one long PNG. */
"use strict";
const DocsR2 = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {} };
  const pageOfChip = el => { const r = el && (el.dataset.route || ""); const m = /^page-([A-Za-z0-9_-]+)$/.exec(r); return m ? m[1] : el && el.classList.contains("w11n-link") ? el.dataset.v || null : null; };

  /* ---------- peek view ---------- */
  let peekEd = null;
  function peek(pid) {
    const p = DX.page(pid); if (!p || p.deletedAt) return false;
    if (peekEd) { try { peekEd.destroy(); } catch (e) { /* gone */ } peekEd = null; }
    openModal(`<div class="dxr-peek" data-pid="${esc(p.id)}"><div class="dxr-peek-h"><b class="dxr-peek-t">${esc(DX.titleOf(p))}</b><span class="sp"></span><button type="button" class="btn sm" data-act="dxr-peek-open" data-v="${esc(p.id)}">${ic("next")}${esc(LX("interact.open", "Open"))}</button><a class="btn sm" href="#page-${esc(p.id)}" target="_blank" rel="noopener">${esc(IT("peek.tab", "Open in new tab"))}</a><button type="button" class="btn sm" data-act="close-modal">${esc(IT("close", "Close"))}</button></div><div class="dxr-peek-b"></div></div>`);
    const host = $1("#modalWrap .dxr-peek-b"); const mw = document.getElementById("modalWrap"); if (mw) mw.classList.add("dxr-peekwrap");
    if (host && window.AFE && AFE.mount) peekEd = AFE.mount(host, { value: String(p.body || ""), readOnly: !!p.locked, track: { coll: "pages", id: pid, field: "body" }, onChange: md => { if ((DX.page(pid) || {}).body !== md) AFP.update(pid, { body: md }); } });
    W.peeked = pid; return true;
  }
  W.peek = peek;
  ACT["dxr-peek-open"] = (el, e, c) => { closeModal(); go("page-" + c.v); };
  document.addEventListener("click", e => {
    if (!(e.ctrlKey || e.metaKey)) return; const chip = e.target.closest && e.target.closest(".afp-mention[data-route^='page-'], .w11n-link[data-v]"); if (!chip) return;
    const pid = pageOfChip(chip); if (!pid || !DX.page(pid)) return; e.preventDefault(); e.stopPropagation(); peek(pid);
  }, true);
  new MutationObserver(() => { const mw = document.getElementById("modalWrap"); if (mw && mw.hidden) mw.classList.remove("dxr-peekwrap"); }).observe(document.getElementById("modalWrap") || document.body, { attributes: true, attributeFilter: ["hidden"] });

  /* ---------- editable synced doc ---------- */
  function decorateEmbeds() {
    $all("#viewBody .w11n-embed[data-w11n-src] > .w11n-emb-h").forEach(h => {
      const box = h.parentElement; if (h.querySelector(".dxr-sync") || /[#^]/.test(box.dataset.w11nInner || "")) return; // whole pages only
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm dxr-sync"; b.dataset.act = "dxr-sync"; b.textContent = LX("i7.s.Edit", "Edit"); h.appendChild(b);
    });
  }
  ACT["dxr-sync"] = el => {
    const box = el.closest(".w11n-embed"); const pid = box && box.dataset.w11nSrc; const p = DX.page(pid); if (!p) return;
    const body = box.querySelector(".w11n-emb-b"); if (!body) return;
    if (box.classList.contains("dxr-editing")) { box.classList.remove("dxr-editing"); if (box._dxrEd) { try { box._dxrEd.destroy(); } catch (e) { /* gone */ } box._dxrEd = null; } el.textContent = LX("i7.s.Edit", "Edit"); body.innerHTML = AFE.renderHTML(String((DX.page(pid) || {}).body || "")); return; }
    box.classList.add("dxr-editing"); el.textContent = IT("sync.done", "Done"); body.innerHTML = ""; const host = document.createElement("div"); host.className = "dxr-synced"; body.appendChild(host);
    box._dxrEd = AFE.mount(host, { value: String(p.body || ""), readOnly: !!p.locked, track: { coll: "pages", id: pid, field: "body" }, onChange: md => { if ((DX.page(pid) || {}).body !== md) AFP.update(pid, { body: md }); } });
    W.syncEditing = pid;
  };

  /* ---------- linked-doc view switch ---------- */
  let hoverChip = null;
  const bar = () => { let b = document.getElementById("dxr-lvs"); if (!b) { b = document.createElement("div"); b.id = "dxr-lvs"; b.className = "dxr-lvs"; b.setAttribute("role", "toolbar"); b.addEventListener("mousedown", e => e.preventDefault()); document.body.appendChild(b); } return b; };
  document.addEventListener("mouseover", e => {
    const chip = e.target.closest && e.target.closest("#viewBody .afp-seg .afp-mention[data-route^='page-'][data-md], #viewBody .afp-seg .afp-mention[data-route^='page-'][data-afp-tok]");
    if (e.target.closest && e.target.closest("#dxr-lvs")) return;
    if (!chip) { if (hoverChip && !(e.target.closest && e.target.closest("#dxr-lvs"))) { const b = document.getElementById("dxr-lvs"); if (b) b.hidden = true; hoverChip = null; } return; }
    if (chip === hoverChip) return; hoverChip = chip; const b = bar(); b.hidden = false;
    b.innerHTML = [["inline", IT("lv.inline", "Inline")], ["card", LX("edg.tpl.card", "Card")], ["embed", LX("afe.embed", "Embed")]].map(([k, l]) => `<button type="button" class="btn sm" data-act="dxr-lv" data-v="${k}">${esc(l)}</button>`).join("") + `<button type="button" class="btn sm" data-act="dxr-lv-peek">${esc(IT("peek.peek", "Peek"))}</button>`;
    const r = chip.getBoundingClientRect(); b.style.left = Math.max(8, Math.min(innerWidth - 260, r.left)) + "px"; b.style.top = Math.max(8, r.top - 36) + "px";
  });
  ACT["dxr-lv-peek"] = () => { const pid = pageOfChip(hoverChip); if (pid) peek(pid); };
  /** Rewrite the n-th occurrence of a page token in a page body to another view: inline, card or embed. */
  function switchView(body, tok, n, kind) {
    const lines = String(body || "").split("\n"); let seen = 0, li = -1, col = -1;
    for (let i = 0; i < lines.length && li < 0; i++) { let from = 0, k; while ((k = lines[i].indexOf(tok, from)) >= 0) { if (seen === n) { li = i; col = k; break; } seen++; from = k + tok.length; } }
    if (li < 0) return null;
    const line = lines[li]; const bang = col > 0 && line[col - 1] === "!"; const before = line.slice(0, bang ? col - 1 : col), after = line.slice(col + tok.length);
    const alone = !before.trim() && !after.trim();
    if (kind === "inline") {
      if (!alone) { lines[li] = before + tok + after; return lines.join("\n"); }
      let j = li - 1; while (j >= 0 && !lines[j].trim()) j--;
      if (j >= 0 && !/^\s*(#{1,6}\s|```|>|\||!?\[\[(page|view):)/.test(lines[j])) { lines[j] = lines[j].replace(/\s*$/, "") + " " + tok; lines.splice(j + 1, li - j); return lines.join("\n"); }
      lines[li] = tok + " "; return lines.join("\n"); // nothing to join: a line of its own that reads as a mention
    }
    // an embed is the live transclusion ![[Title]] (js/wave11-notes.js); a card is the mention alone on its line
    const lab = (/\|([^\]]*)\]\]$/.exec(tok) || [])[1]; const pm = /^\[\[page:([A-Za-z0-9_-]+)/.exec(tok); const title = lab || (pm && DX.page(pm[1]) ? DX.titleOf(DX.page(pm[1])) : "");
    const block = kind === "embed" && title ? "![[" + title.replace(/[\]|#^]/g, " ").trim() + "]]" : tok;
    if (alone) { lines[li] = block; return lines.join("\n"); }
    lines[li] = (before + after).replace(/\s{2,}/g, " ").replace(/\s+$/, ""); lines.splice(li + 1, 0, "", block, ""); return lines.join("\n");
  }
  W.switchView = switchView;
  ACT["dxr-lv"] = (el, e, c) => {
    const chip = hoverChip; if (!chip) return; const tok = chip.dataset.md || chip.dataset.afpTok; const doc = chip.closest(".afp-doc[data-afp-page]"); const pid = doc && doc.dataset.afpPage; if (!tok || !pid) return;
    const ed = chip.closest("[contenteditable=true]"); const st = ed && AFE.state ? AFE.state(ed) : null; if (st) AFE.commit(st); try { W9P.flush(); } catch (x) { /* saved later */ }
    const same = [...doc.querySelectorAll(".afp-mention")].filter(x => (x.dataset.md || x.dataset.afpTok) === tok); const n = Math.max(0, same.indexOf(chip));
    const plain = tok.replace(/^!/, ""); const nb = switchView((DX.page(pid) || {}).body, plain, n, c.v); if (nb == null) return;
    AFP.update(pid, { body: nb }); const b = document.getElementById("dxr-lvs"); if (b) b.hidden = true; hoverChip = null; if (document.activeElement) document.activeElement.blur(); renderBody();
  };

  /* ---------- info and journal activity under the title ---------- */
  const words = p => (String(p.body || "").replace(/\[\[[^\]]*\]\]|```[\s\S]*?```/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  const outgoing = p => new Set((String(p.body || "").match(/\[\[page:([A-Za-z0-9_-]+)/g) || []).map(x => x.slice(7))).size;
  /* The header holds stable placeholders (its HTML must not change with every edit, or the page re-renders under the
     caret); the numbers are filled in after each render and when Info opens. */
  AFP.headExtras.push((rec, coll) => {
    if (coll !== "pages" || rec.deletedAt || rec.otype) return "";
    return rec.daily && /^\d{4}-\d{2}-\d{2}$/.test(rec.daily) ? `<div class="dxr-journal" data-dxr-j="${esc(rec.id)}"></div>` : "";
  });
  function infoHTML(rec) {
    let back = 0; try { back = AFP.backlinks(rec.id).length; } catch (e) { back = 0; }
    const row = (k, v) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`;
    return `${row(LX("i7.s.Created", "Created"), DX.fmtWhenTs(rec.createdAt))}${row(LX("i7.s.Updated", "Updated"), DX.fmtWhenTs(rec.updatedAt))}${rec.createdBy ? row(LX("om.k.createdBy", "Created by"), rec.createdBy) : ""}${row(LX("dx.ed.p.words", "Words"), String(words(rec)))}${row(LX("dx.ed.p.backlinks", "Linked from"), String(back))}${row(IT("info.out", "Links to"), String(outgoing(rec)))}`;
  }
  /** Info sits in the type / property row under the title (no extra line) and opens as a small panel over the page. */
  function placeInfo() {
    $all("#viewBody article.afp-doc[data-afp-page]").forEach(a => {
      const id = a.dataset.afpPage; const p = DX.page(id); const head = a.querySelector(`[data-om-head="pages:${CSS.escape(id)}"]`); if (!p || p.otype || !head || head.querySelector(".dxr-info")) return;
      const d = document.createElement("details"); d.className = "dxr-info"; d.dataset.dxrInfo = id;
      d.innerHTML = `<summary class="btn sm afp-ghost">${ic("note", "i mini")}${esc(IT("info.title", "Info"))}</summary><dl></dl>`;
      const sp = head.querySelector(".sp"); if (sp) sp.before(d); else head.appendChild(d);
    });
  }
  function fillInfo() {
    placeInfo();
    $all("#viewBody .dxr-info[data-dxr-info]").forEach(d => { const p = DX.page(d.dataset.dxrInfo); if (p && d.open) d.querySelector("dl").innerHTML = infoHTML(p); });
    $all("#viewBody .dxr-journal[data-dxr-j]").forEach(el => { const p = DX.page(el.dataset.dxrJ); const h = p ? journalHTML(p) : ""; if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } });
  }
  document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("dxr-info")) fillInfo(); }, true);
  AFTER.push(() => setTimeout(fillInfo, 0));
  function journalHTML(rec) {
    const d0 = new Date(rec.daily + "T00:00:00").getTime(), d1 = d0 + 864e5; const inDay = t => t >= d0 && t < d1;
    const ps = AFP.pages().filter(p => p.id !== rec.id && !p.daily && !p.dailyBox && !p.tplBox); // not the "Daily notes" / "Templates" containers (round-3 audit fix, FULL-AFFINE B8)
    const made = ps.filter(p => inDay(p.createdAt || 0)), edited = ps.filter(p => !inDay(p.createdAt || 0) && inDay(p.updatedAt || 0));
    const list = (l, a) => (a.length ? `<div class="dxr-jl"><b>${esc(l)}</b> ${a.slice(0, 20).map(p => `<button type="button" class="chip btnchip" data-act="nav" data-route="page-${esc(p.id)}">${esc(DX.titleOf(p))}</button>`).join("")}</div>` : "");
    return `<div class="dxr-jin">${list(IT("j.created", "Created this day"), made)}${list(IT("j.updated", "Updated this day"), edited)}<button type="button" class="btn sm afp-ghost" data-act="nav" data-route="date-${esc(rec.daily)}">${ic("cal", "i mini")}${esc(IT("j.datePage", "Everything on this date"))}</button></div>`;
  }

  /* ---------- code blocks: line numbers and wrap ---------- */
  const codeOpt = (k, def) => { const u = (S.ui.dxrCode = S.ui.dxrCode || {}); return u[k] != null ? u[k] : def; };
  function decorateCode() {
    const ln = codeOpt("ln", S.settings.codeLn === true), wrap = codeOpt("wrap", S.settings.codeWrap === true);
    $all("#viewBody .afp-seg .afe-code, #viewBody .md-notes .afe-code").forEach(box => {
      box.classList.toggle("dxr-ln", ln); box.classList.toggle("dxr-wrap", wrap);
      const barEl = box.querySelector(".afe-code-bar"); if (barEl && !barEl.querySelector(".dxr-cbtn")) barEl.insertAdjacentHTML("beforeend", `<button type="button" class="dxr-cbtn afe-ui" data-act="dxr-code" data-v="ln" contenteditable="false" aria-pressed="${ln}" title="${esc(IT("code.ln", "Line numbers"))}">#</button><button type="button" class="dxr-cbtn afe-ui" data-act="dxr-code" data-v="wrap" contenteditable="false" aria-pressed="${wrap}" title="${esc(IT("code.wrap", "Wrap long lines"))}">↵</button>`);
      barEl && barEl.querySelectorAll(".dxr-cbtn").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === "ln" ? ln : wrap)));
      let g = box.querySelector(":scope > .dxr-gut"); const pre = box.querySelector("pre");
      if (!ln || !pre) { if (g) g.remove(); return; }
      const n = Math.max(1, String(pre.textContent || "").replace(/\n$/, "").split("\n").length);
      if (!g) { g = document.createElement("div"); g.className = "dxr-gut afe-ui"; g.contentEditable = "false"; g.setAttribute("aria-hidden", "true"); pre.before(g); }
      if (g.dataset.n !== String(n)) { g.dataset.n = String(n); g.textContent = Array.from({ length: n }, (x, i) => i + 1).join("\n"); }
    });
  }
  ACT["dxr-code"] = (el, e, c) => { const k = c.v; S.ui.dxrCode = Object.assign({}, S.ui.dxrCode, { [k]: !codeOpt(k, k === "ln" ? S.settings.codeLn === true : S.settings.codeWrap === true) }); decorateCode(); };
  let codeT = 0; document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#viewBody .afp-seg") && document.querySelector("#viewBody .afe-code.dxr-ln")) { clearTimeout(codeT); codeT = setTimeout(decorateCode, 150); } });
  AFTER.push(() => setTimeout(() => { decorateCode(); decorateEmbeds(); }, 0));
  // embeds and code blocks also appear after the render (live embeds, pasted or typed blocks): decorate them as they come
  let decoQ = false; const vb = document.getElementById("viewBody");
  if (vb) new MutationObserver(ms => { if (decoQ || !ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains("dxr-gut") && !n.classList.contains("dxr-cbtn") && (n.matches(".w11n-embed, .afe-code") || n.querySelector(".w11n-embed, .afe-code"))))) return; decoQ = true; requestAnimationFrame(() => { decoQ = false; decorateEmbeds(); decorateCode(); }); }).observe(vb, { childList: true, subtree: true });
  const LANGS = ["", "bash", "c", "cpp", "csharp", "css", "go", "html", "java", "javascript", "json", "kotlin", "markdown", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "yaml"];
  SETTINGS_SECTIONS.push({ id: "dxr-editor", title: () => IT("ed.title", "Editor"), html: () => `<label class="lbl">${esc(IT("ed.lang", "Default code language"))}<select class="ctl" data-act-change="dxr-set" data-k="codeLang">${LANGS.map(l => `<option value="${l}" ${l ? 'lang="zxx"' : ""} ${(S.settings.codeLang || "") === l ? "selected" : ""}>${esc(l || LX("afe.plainText", "Plain text"))}</option>`).join("")}</select></label>`
    + `<label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeLn" ${S.settings.codeLn ? "checked" : ""}><span>${esc(IT("ed.ln", "Line numbers in code blocks"))}</span></label><label class="switch"><input type="checkbox" data-act-change="dxr-set" data-k="codeWrap" ${S.settings.codeWrap ? "checked" : ""}><span>${esc(IT("ed.wrap", "Wrap long lines in code blocks"))}</span></label>`
    + `<label class="lbl">${esc(IT("ed.width", "Width of new pages"))}<select class="ctl" data-act-change="dxr-set" data-k="pageFull"><option value="" ${S.settings.pageFull ? "" : "selected"}>${esc(IT("ed.wNormal", "Standard"))}</option><option value="1" ${S.settings.pageFull ? "selected" : ""}>${esc(LX("afp.fullWidth", "Full width"))}</option></select></label>` });
  try { SETTINGS_CATEGORY_OF["dxr-editor"] = "appearance"; } catch (e) { /* older settings layout */ }
  ACT["dxr-set"] = el => { const k = el.dataset.k; const v = el.type === "checkbox" ? el.checked : k === "pageFull" ? el.value === "1" : el.value; if (v === false || v === "") delete S.settings[k]; else S.settings[k] = v; saveSettings(); S.ui.dxrCode = {}; };

  /* ---------- export as PNG ---------- */
  AFP.moreItems.push((p, b) => b("dxr-png", "edgExport", IT("png.menu", "Export as PNG")));
  ACT["dxr-png"] = (el, e, c) => { closeModal(); exportPng(c.v); };
  const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  /** The page drawn on a canvas: the title, then each block (headings, paragraphs, lists, quotes, code, pictures, rules). */
  async function exportPng(pid) {
    const p = DX.page(pid); if (!p) return null;
    const holder = document.createElement("div"); holder.style.cssText = "position:fixed;left:-10000px;top:0;width:760px"; holder.className = "md-notes";
    holder.innerHTML = window.AFE && AFE.renderHTML ? AFE.renderHTML(String(p.body || "")) : esc(p.body || ""); document.body.appendChild(holder);
    const cs = getComputedStyle(document.body); const fg = cs.getPropertyValue("--fg").trim() || "#1f1f1f", bg = cs.getPropertyValue("--bg").trim() || "#ffffff", muted = cs.getPropertyValue("--muted").trim() || "#777";
    const W0 = 800, PAD = 40, k = 2; const font = (px, w, fam) => `${w || 400} ${px}px ${fam || "system-ui, -apple-system, 'Segoe UI', sans-serif"}`;
    const ops = []; let y = PAD; const mc = document.createElement("canvas").getContext("2d");
    const text = (str, px, o = {}) => {
      const fam = o.mono ? "ui-monospace, Menlo, Consolas, monospace" : null; mc.font = font(px, o.w, fam); const maxW = W0 - 2 * PAD - (o.indent || 0); const lh = Math.round(px * 1.45);
      String(str).split("\n").forEach(par => { let line = ""; const ws = o.mono ? [par] : par.split(/(\s+)/); ws.forEach(w => { const t = line + w; if (mc.measureText(t).width > maxW && line.trim()) { ops.push({ t: line.trim(), x: PAD + (o.indent || 0), y, px, w: o.w, fam, c: o.c }); y += lh; line = w.trimStart(); } else line = t; }); ops.push({ t: o.mono ? line : line.trim(), x: PAD + (o.indent || 0), y, px, w: o.w, fam, c: o.c }); y += lh; });
    };
    text(DX.titleOf(p), 30, { w: 700 }); y += 10;
    for (const el of [...holder.children]) {
      const tg = el.tagName; const t = (el.innerText || el.textContent || "").trim();
      if (/^H[1-6]$/.test(tg)) { y += 8; text(t, [0, 26, 22, 19, 17, 16, 15][+tg[1]], { w: 650 }); y += 4; }
      else if (tg === "UL" || tg === "OL") [...el.querySelectorAll(":scope > li")].forEach((li, i) => text((tg === "OL" ? (i + 1) + ". " : li.querySelector("input[type=checkbox]") ? (li.querySelector("input").checked ? "☑ " : "☐ ") : "• ") + (li.innerText || "").trim(), 16, { indent: 12 }));
      else if (tg === "BLOCKQUOTE" || el.classList.contains("afe-callout")) { const y0 = y; text(t, 16, { indent: 16, c: muted }); ops.push({ bar: true, x: PAD, y: y0 - 14, h: y - y0 }); }
      else if (tg === "PRE" || el.classList.contains("afe-code")) { const pre = el.tagName === "PRE" ? el : el.querySelector("pre"); const y0 = y; y += 6; text((pre || el).textContent.replace(/\n$/, ""), 14, { mono: true, indent: 12 }); ops.push({ box: true, x: PAD, y: y0 - 6, h: y - y0 + 4 }); y += 6; }
      else if (tg === "HR") { ops.push({ hr: true, y: y + 4 }); y += 18; }
      else {
        for (const img of el.querySelectorAll("img")) { const im = await loadImg(img.src); if (im && im.width) { const w = Math.min(W0 - 2 * PAD, im.width), h = Math.round(im.height * w / im.width); ops.push({ img: im, x: PAD, y: y + 4, w, h }); y += h + 12; } } // y is the top of the next line: the picture starts below the line above (was y - 12, over it: round-3 audit fix, FULL-AFFINE B5)
        if (t) { text(t, 16); y += 4; }
      }
    }
    holder.remove(); y += PAD;
    const cv = document.createElement("canvas"); cv.width = W0 * k; cv.height = Math.min(32000, Math.ceil(y * k)); const c = cv.getContext("2d"); c.scale(k, k);
    c.fillStyle = bg; c.fillRect(0, 0, W0, y); c.textBaseline = "alphabetic";
    ops.forEach(o => {
      if (o.img) c.drawImage(o.img, o.x, o.y, o.w, o.h);
      else if (o.bar) { c.fillStyle = muted; c.fillRect(o.x, o.y, 3, o.h); }
      else if (o.box) { c.save(); c.globalAlpha = 0.08; c.fillStyle = fg; c.fillRect(o.x, o.y, W0 - 2 * PAD, o.h); c.restore(); }
      else if (o.hr) { c.fillStyle = muted; c.fillRect(PAD, o.y, W0 - 2 * PAD, 1); }
      else { c.fillStyle = o.c || fg; c.font = font(o.px, o.w, o.fam); c.fillText(o.t, o.x, o.y + o.px); }
    });
    const blob = await new Promise(res => cv.toBlob(res, "image/png")); if (!blob) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer()); DX.deliver(DX.safeName(DX.titleOf(p)) + ".png", bytes, "image/png");
    W.lastPng = { w: cv.width, h: cv.height, size: bytes.length };
    W.lastPngOps = ops.map(o => (o.img ? { img: true, y: o.y, h: o.h } : o.t != null ? { t: o.t, y: o.y, lh: Math.round(o.px * 1.45) } : { y: o.y })); // tests: where each piece was drawn
    return W.lastPng;
  }
  W.exportPng = exportPng;

  addStyle(`
  #modalWrap.dxr-peekwrap .modal{width:min(860px,calc(100vw - 32px));max-width:none}.dxr-peek-h{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.dxr-peek-t{font-size:18px}.dxr-peek-b{max-height:70vh;overflow-y:auto}
  .dxr-sync{margin-inline-start:6px}.w11n-embed.dxr-editing{border-inline-start-color:var(--warn,#c80)}.dxr-synced .afe-ed{min-height:80px;padding-left:8px}
  .dxr-lvs{position:fixed;z-index:61;display:flex;gap:4px;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:4px}.dxr-lvs[hidden]{display:none}
  .dxr-info{position:relative;font-size:13px}.dxr-info summary{cursor:pointer;display:inline-flex;gap:4px;align-items:center;list-style:none}.dxr-info summary::-webkit-details-marker{display:none}.dxr-info dl{position:absolute;top:100%;left:0;z-index:30;display:grid;grid-template-columns:repeat(2,minmax(110px,1fr));gap:4px 12px;margin:4px 0 0;padding:8px 10px;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);min-width:260px;color:var(--muted)}.dxr-info dt{font-size:11.5px}.dxr-info dd{margin:0;color:var(--fg)}
  .dxr-journal{margin:4px 0 8px;font-size:13px}.dxr-jin{display:flex;flex-direction:column;gap:4px}.dxr-jl{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  .afe-code{position:relative}.afe-code.dxr-ln pre{padding-left:3.2em}.dxr-gut{position:absolute;left:0;width:2.6em;text-align:right;padding-right:.4em;color:var(--muted);font:12.5px/1.5 var(--f-mono);white-space:pre;user-select:none;pointer-events:none;margin-top:10px}
  .afe-code.dxr-wrap pre,.afe-code.dxr-wrap code{white-space:pre-wrap;overflow-wrap:anywhere}.dxr-cbtn{border:1px solid var(--line);background:none;border-radius:5px;padding:0 6px;margin-left:4px;color:var(--muted);cursor:pointer;font-size:12px}.dxr-cbtn[aria-pressed="true"]{color:var(--accent);border-color:var(--accent)}
  `);
  return W;
})();
const DXR = DocsR2;
