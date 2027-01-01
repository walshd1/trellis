/* Docs views (DocsViews; prefix dxr, strings dx.*): the peek view (a linked page in a side panel), the editable synced doc (an
 * embedded page edited in place), the linked-doc view switch (card / inline / embed) and the page info with its journal activity.
 * Globals: adds peek, decorateEmbeds, switchView to DocsViews (defined at start-up by js/notes/docs-png-export.js, which also
 * keeps the journal header placeholder and the Ctrl+click peek). Registers: ACT dxr-peek-open, dxr-sync, dxr-lv-peek, dxr-lv;
 * AFTER. Lazy: in the Lazy group "editor" of js/notes/editor-core.js (a page waits for that group before it is drawn).
 * Tests: test/r2-affine.smoke.js, test/pages-parity.smoke.js, test/r10.smoke.js, test/notes-lazy.smoke.js, test/html-tag.smoke.js (HT-56),
 * test/wiki-tools.smoke.js (WKT-08: Info). */
"use strict";
(() => {
  if (!globalThis.document) return;
  const { IT, $1, $all } = DX;
  const W = DocsViews;
  const pageOfChip = W.pageOfChip; // js/notes/docs-png-export.js
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);

  /* ---------- peek view ---------- */
  let peekEd = null;
  /** Open a page in the peek panel (an editor of the page in a side dialog; Open and Open in new tab). @returns {boolean} */
  function peek(pid) {
    const p = DX.page(pid); if (!p || p.deletedAt) return false;
    if (peekEd) { try { peekEd.destroy(); } catch (e) { /* gone */ } peekEd = null; }
    openModal(String(html`<div class="dxr-peek" data-pid="${p.id}"><div class="dxr-peek-h"><b class="dxr-peek-t">${DX.titleOf(p)}</b><span class="sp"></span><button type="button" class="btn sm" data-act="dxr-peek-open" data-v="${p.id}">${icH("next")}${LX("interact.open", "Open")}</button><a class="btn sm" href="#page-${p.id}" target="_blank" rel="noopener">${IT("peek.tab", "Open in new tab")}</a><button type="button" class="btn sm" data-act="close-modal">${IT("close", "Close")}</button></div><div class="dxr-peek-b"></div></div>`));
    const host = $1("#modalWrap .dxr-peek-b"); const mw = document.getElementById("modalWrap"); if (mw) mw.classList.add("dxr-peekwrap");
    const mountPeek = () => { if (host && host.isConnected && window.AFE && AFE.mount) peekEd = AFE.mount(host, { value: String(p.body || ""), readOnly: !!p.locked, track: { coll: "pages", id: pid, field: "body" }, onChange: md => { if ((DX.page(pid) || {}).body !== md) AFP.update(pid, { body: md }); } }); };
    if (window.AFE && AFE.mount) mountPeek(); else Lazy.use("editor", mountPeek); // the editing part loads on first use
    const pk = $1("#modalWrap .dxr-peek"); if (pk) { pk.tabIndex = -1; pk.focus({ preventScroll: true }); } // focus leaves the page editor, so Esc closes the peek at once (FULL-AFFINE N1, test/g-notes.smoke.js GN-05)
    W.peeked = pid; return true;
  }
  W.peek = peek;
  ACT["dxr-peek-open"] = (el, e, c) => { closeModal(); go("page-" + c.v); };
  new MutationObserver(() => { const mw = document.getElementById("modalWrap"); if (mw && mw.hidden) mw.classList.remove("dxr-peekwrap"); }).observe(document.getElementById("modalWrap") || document.body, { attributes: true, attributeFilter: ["hidden"] });

  /* ---------- editable synced doc ---------- */
  function decorateEmbeds() {
    $all("#viewBody .w11n-embed[data-w11n-src] > .w11n-emb-h").forEach(h => {
      const box = h.parentElement; if (h.querySelector(".dxr-sync") || /[#^]/.test(box.dataset.w11nInner || "")) return; // whole pages only
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm dxr-sync"; b.dataset.act = "dxr-sync"; b.textContent = LX("i7.s.Edit", "Edit"); h.appendChild(b);
      [["inline", IT("lv.inline", "Inline")], ["card", LX("edg.tpl.card", "Card")]].forEach(([k, l]) => { const x = document.createElement("button"); x.type = "button"; x.className = "btn sm dxr-lvb"; x.dataset.act = "dxr-lv"; x.dataset.v = k; x.textContent = l; h.appendChild(x); }); // switch an embed to the other forms (FULL-AFFINE 170)
    });
  }
  ACT["dxr-sync"] = el => {
    const box = el.closest(".w11n-embed"); const pid = box && box.dataset.w11nSrc; const p = DX.page(pid); if (!p) return;
    const body = box.querySelector(".w11n-emb-b"); if (!body) return;
    if (box.classList.contains("dxr-editing")) { box.classList.remove("dxr-editing"); if (box._dxrEd) { try { box._dxrEd.destroy(); } catch (e) { /* gone */ } box._dxrEd = null; } el.textContent = LX("i7.s.Edit", "Edit"); body.innerHTML = AFE.renderHTML(String((DX.page(pid) || {}).body || "")); return; }
    box.classList.add("dxr-editing"); el.textContent = IT("sync.done", "Done"); body.innerHTML = ""; const host = document.createElement("div"); host.className = "dxr-synced"; body.appendChild(host);
    const mk = () => { if (host.isConnected) box._dxrEd = AFE.mount(host, { value: String(p.body || ""), readOnly: !!p.locked, track: { coll: "pages", id: pid, field: "body" }, onChange: md => { if ((DX.page(pid) || {}).body !== md) AFP.update(pid, { body: md }); } }); };
    if (AFE.mount) mk(); else Lazy.use("editor", mk);
    W.syncEditing = pid;
  };
  W.decorateEmbeds = decorateEmbeds; // js/notes/docs-code-blocks.js decorates embeds and code blocks after each render

  /* ---------- linked-doc view switch ---------- */
  let hoverChip = null;
  /** The linked-view switch bar (card / inline / embed), created once. */
  const bar = () => { let b = document.getElementById("dxr-lvs"); if (!b) { b = document.createElement("div"); b.id = "dxr-lvs"; b.className = "dxr-lvs"; b.setAttribute("role", "toolbar"); b.addEventListener("mousedown", e => e.preventDefault()); document.body.appendChild(b); } return b; };
  document.addEventListener("mouseover", e => {
    const chip = e.target.closest && e.target.closest("#viewBody .afp-seg .afp-mention[data-route^='page-'][data-md], #viewBody .afp-seg .afp-mention[data-route^='page-'][data-afp-tok], #viewBody .afp-doc .afp-card:not(.gone)"); // cards too (FULL-AFFINE 170; embeds have the switch in their header)
    if (e.target.closest && e.target.closest("#dxr-lvs")) return;
    if (!chip) { if (hoverChip && !(e.target.closest && e.target.closest("#dxr-lvs"))) { const b = document.getElementById("dxr-lvs"); if (b) b.hidden = true; hoverChip = null; } return; }
    if (chip === hoverChip) return; hoverChip = chip; const b = bar(); b.hidden = false;
    const cur = formOf(chip); b.innerHTML = String(html`${[["inline", IT("lv.inline", "Inline")], ["card", LX("edg.tpl.card", "Card")], ["embed", LX("afe.embed", "Embed")]].map(([k, l]) => html`<button type="button" class="btn sm ${k === cur ? "on" : ""}" aria-pressed="${k === cur}" data-act="dxr-lv" data-v="${k}">${l}</button>`)}<button type="button" class="btn sm" data-act="dxr-lv-peek">${IT("peek.peek", "Peek")}</button>`);
    const r = chip.getBoundingClientRect(); const blk = cur === "card"; b.style.left = Math.max(8, Math.min(innerWidth - 260, blk ? r.right - b.offsetWidth - 40 : r.left)) + "px"; b.style.top = Math.max(8, blk ? r.top + 4 : r.top - 36) + "px"; // a card: inside it, left of its delete button
  });
  const formOf = el => (el.classList.contains("afp-card") ? "card" : el.classList.contains("w11n-embed") ? "embed" : "inline");
  const pidOf = el => (formOf(el) === "card" ? pageOfChip(el.querySelector(".afp-card-main")) : formOf(el) === "embed" ? el.dataset.w11nSrc : pageOfChip(el));
  ACT["dxr-lv-peek"] = () => { const pid = pidOf(hoverChip); if (pid) peek(pid); };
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
      if (j >= 0 && !/^\s*(#{1,6}\s|```|>|\||!?\[\[(page|view):)/.test(lines[j])) { lines[j] = lines[j].replace(/(?<!\s)\s*$/, "") + " " + tok; lines.splice(j + 1, li - j); return lines.join("\n"); }
      lines[li] = tok + " "; return lines.join("\n"); // nothing to join: a line of its own that reads as a mention
    }
    // an embed is the live transclusion ![[Title]] (js/notes/wikilinks.js); a card is the mention alone on its line
    const lab = (/\|(?<!\|[^\]]*?\|)([^\]]*)\]\]$/.exec(tok) || [])[1]; const pm = /^\[\[page:([A-Za-z0-9_-]+)/.exec(tok); const title = lab || (pm && DX.page(pm[1]) ? DX.titleOf(DX.page(pm[1])) : "");
    const block = kind === "embed" && title ? "![[" + title.replace(/[\]|#^]/g, " ").trim() + "]]" : tok;
    if (alone) { lines[li] = block; return lines.join("\n"); }
    lines[li] = (before + after).replace(/\s{2,}/g, " ").trimEnd(); lines.splice(li + 1, 0, "", block, ""); return lines.join("\n");
  }
  W.switchView = switchView;
  ACT["dxr-lv"] = (el, e, c) => {
    const chip = el.classList.contains("dxr-lvb") ? el.closest(".w11n-embed") : hoverChip; if (!chip) return;
    if (formOf(chip) !== "inline") { if (formOf(chip) !== c.v) lzJS("notes/pages-extras").then(() => { if (PagesX.switchForm(chip, c.v, { pidOf, switchView })) { const b = document.getElementById("dxr-lvs"); if (b) b.hidden = true; hoverChip = null; renderBody(); } }); return; }
    const tok = chip.dataset.md || chip.dataset.afpTok; const doc = chip.closest(".afp-doc[data-afp-page]"); const pid = doc && doc.dataset.afpPage; if (!tok || !pid) return;
    const ed = chip.closest("[contenteditable=true]"); const st = ed && AFE.state ? AFE.state(ed) : null; if (st) AFE.commit(st); try { PagesStore.flush(); } catch (x) { /* saved later */ }
    const same = [...doc.querySelectorAll(".afp-mention")].filter(x => (x.dataset.md || x.dataset.afpTok) === tok); const n = Math.max(0, same.indexOf(chip));
    const plain = tok.replace(/^!/, ""); const nb = switchView((DX.page(pid) || {}).body, plain, n, c.v); if (nb == null) return;
    AFP.update(pid, { body: nb }); const b = document.getElementById("dxr-lvs"); if (b) b.hidden = true; hoverChip = null; if (document.activeElement) document.activeElement.blur(); renderBody();
  };

  /* ---------- info and journal activity under the title ---------- */
  const words = p => (String(p.body || "").replace(/\[\[(?<!\[\[[^\]]*?\[\[)[^\]]*\]\]|```[\s\S]*?```/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  const outgoing = p => new Set((String(p.body || "").match(/\[\[page:([A-Za-z0-9_-]+)/g) || []).map(x => x.slice(7))).size;
  /* The header holds stable placeholders (its HTML must not change with every edit, or the page re-renders under the
     caret); the numbers are filled in after each render and when Info opens. */
  /** The pages a page embeds (![[Title]] blocks whose title names a page), for Info. */
  const embedsOf = p => { const t = new Map(AFP.pages().map(x => [DX.titleOf(x).toLowerCase(), x])); return [...new Set((String(p.body || "").match(/!\[\[([^\]|#]+)/g) || []).map(m => m.slice(3).trim().toLowerCase()))].map(k => t.get(k)).filter(x => x && x.id !== p.id); };
  /** The page info list: created, edited and by whom, words, the pages and tasks linking here (each one a link), the
   *  links out and the pages it embeds (the XWiki comparison row 40; test/wiki-tools.smoke.js WKT-08). */
  function infoHTML(rec) {
    let back = []; try { back = AFP.backlinks(rec.id); } catch (e) { back = []; }
    const by = (typeof TrellisSpaces === "object" && TrellisSpaces.lastEditor && TrellisSpaces.lastEditor(rec)) || rec.modifiedBy || "";
    const row = (k, v) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const links = l => html`<div class="dxr-info-l">${l.slice(0, 8).map(x => html`<button type="button" class="linkish" data-act="nav" data-route="${x.route}">${x.label || LX("afp.untitled", "Untitled")}</button>`)}${l.length > 8 ? html`<span class="muted">${IT("info.more", "and {count} more", { count: l.length - 8 })}</span>` : ""}</div>`;
    const emb = embedsOf(rec).map(x => ({ route: "page-" + x.id, label: DX.titleOf(x) }));
    return String(html`${row(LX("i7.s.Created", "Created"), DX.fmtWhenTs(rec.createdAt))}${row(LX("i7.s.Updated", "Updated"), DX.fmtWhenTs(rec.updatedAt))}${rec.createdBy ? row(LX("om.k.createdBy", "Created by"), rec.createdBy) : ""}${by ? row(LX("om.k.modifiedBy", "Last edited by"), OM.who(by)) : ""}${row(LX("dx.ed.p.words", "Words"), String(words(rec)))}${row(LX("dx.ed.p.backlinks", "Linked from"), String(back.length))}${back.length ? links(back) : ""}${row(IT("info.out", "Links to"), String(outgoing(rec)))}${emb.length ? html`${row(IT("info.embeds", "Embeds"), String(emb.length))}${links(emb)}` : ""}`);
  }
  /** Info sits in the type / property row under the title (no extra line) and opens as a small panel over the page. */
  function placeInfo() {
    $all("#viewBody article.afp-doc[data-afp-page]").forEach(a => {
      const id = a.dataset.afpPage; const p = DX.page(id); const head = a.querySelector(`[data-om-head="pages:${CSS.escape(id)}"]`); if (!p || p.otype || !head || head.querySelector(".dxr-info")) return;
      const d = document.createElement("details"); d.className = "dxr-info"; d.dataset.dxrInfo = id;
      d.innerHTML = String(html`<summary class="btn sm afp-ghost">${icH("note", "i mini")}${IT("info.title", "Info")}</summary><dl></dl>`);
      const sp = head.querySelector(".sp"); if (sp) sp.before(d); else head.appendChild(d);
    });
  }
  /** Fill the open page info boxes on screen. */
  function fillInfo() {
    placeInfo();
    $all("#viewBody .dxr-info[data-dxr-info]").forEach(d => { const p = DX.page(d.dataset.dxrInfo); if (p && d.open) d.querySelector("dl").innerHTML = infoHTML(p); });
    $all("#viewBody .dxr-journal[data-dxr-j]").forEach(el => { const p = DX.page(el.dataset.dxrJ); const h = p ? journalHTML(p) : ""; if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } });
  }
  document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("dxr-info")) fillInfo(); }, true);
  AFTER.push(() => setTimeout(fillInfo, 0));
  /** A journal page's activity of its day: pages edited and tasks completed or added. */
  function journalHTML(rec) {
    const d0 = new Date(rec.daily + "T00:00:00").getTime(), d1 = d0 + 864e5; const inDay = t => t >= d0 && t < d1;
    const ps = AFP.pages().filter(p => p.id !== rec.id && !p.daily && !p.dailyBox && !p.tplBox); // not the "Daily notes" / "Templates" containers (round-3 audit fix, FULL-AFFINE B8)
    const made = ps.filter(p => inDay(p.createdAt || 0)), edited = ps.filter(p => !inDay(p.createdAt || 0) && inDay(p.updatedAt || 0));
    const list = (l, a) => (a.length ? html`<div class="dxr-jl"><b>${l}</b> ${a.slice(0, 20).map(p => html`<button type="button" class="chip btnchip" data-act="nav" data-route="page-${p.id}">${DX.titleOf(p)}</button>`)}</div>` : "");
    return String(html`<div class="dxr-jin">${list(IT("j.created", "Created this day"), made)}${list(IT("j.updated", "Updated this day"), edited)}<button type="button" class="btn sm afp-ghost" data-act="nav" data-route="date-${rec.daily}">${icH("cal", "i mini")}${IT("j.datePage", "Everything on this date")}</button></div>`);
  }

  addStyle(`
  #modalWrap.dxr-peekwrap .modal{width:min(860px,calc(100vw - 32px));max-width:none}.dxr-peek-h{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.dxr-peek-t{font-size:18px}.dxr-peek-b{max-height:70vh;overflow-y:auto}.dxr-peek:focus{outline:none}
  .dxr-sync,.dxr-lvb{margin-inline-start:6px}.w11n-embed.dxr-editing{border-inline-start-color:var(--warn,#c80)}.dxr-synced .afe-ed{min-height:80px;padding-left:8px}
  .dxr-lvs{position:fixed;z-index:61;display:flex;gap:4px;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:4px}.dxr-lvs[hidden]{display:none}
  .dxr-info-l{display:flex;flex-wrap:wrap;gap:2px 10px;margin:0 0 6px}.dxr-info-l .linkish{font-size:12px}
  .dxr-info{position:relative;font-size:13px}.dxr-info summary{cursor:pointer;display:inline-flex;gap:4px;align-items:center;list-style:none}.dxr-info summary::-webkit-details-marker{display:none}.dxr-info dl{position:absolute;top:100%;left:0;z-index:30;display:grid;grid-template-columns:repeat(2,minmax(110px,1fr));gap:4px 12px;margin:4px 0 0;padding:8px 10px;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);min-width:260px;color:var(--muted)}.dxr-info dt{font-size:11.5px}.dxr-info dd{margin:0;color:var(--fg)}
  .dxr-journal{margin:4px 0 8px;font-size:13px}.dxr-jin{display:flex;flex-direction:column;gap:4px}.dxr-jl{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  `);
})();
