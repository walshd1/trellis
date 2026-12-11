/* Rich-text task notes that round-trip to Markdown (prefix ux).
 * Loads at start-up (an index.html script).
 * ACT handlers: ux-notes-mode, ux-rt, form:ux-rt-link. Registers: Hooks: drawer:open.
 * Tests: ui-extra.smoke.js.
 */
"use strict";
(function () {
  if (!window.UX) return;
  const W = UX;
  const { $1, UT } = W._h;
  /* ======================================================================
     2. RICH-TEXT NOTES EDITOR (round-trips to Markdown)
     ====================================================================== */
  const inl1 = s => (typeof mdInline === "function" ? mdInline(s) : esc(s));
  /* Images (js/tasks/rich-notes.js): ![alt](attachment:<id>) shows the task's attached image; ![alt](https://…) a web image. */
  const IMG_RE = /!\[([^\]\n]*)\]\((attachment:[A-Za-z0-9_-]+|https:\/\/[^\s)]+)\)/g;
  /** An escaped <img> for Markdown image alt / src: an attachment: source becomes the attachment's data (with data-att to write it back). */
  const imgHTML = (alt, src) => { if (src.startsWith("attachment:")) { const id = src.slice(11); const d = window.W5BRich ? W5BRich.attData(id) : ""; return `<img src="${esc(d)}" alt="${esc(alt)}" data-att="${esc(id)}">`; } return `<img src="${esc(src)}" alt="${esc(alt)}">`; };
  /** Inline Markdown to escaped editor HTML, with images handled by imgHTML and the rest by the inline renderer. */
  const inl = s => { s = String(s); if (!s.includes("![")) return inl1(s); let out = "", last = 0; s.replace(IMG_RE, (m, alt, src, i) => { out += inl1(s.slice(last, i)) + imgHTML(alt, src); last = i + m.length; return m; }); return out + inl1(s.slice(last)); };
  /* Tables (js/tasks/rich-notes.js W5B.splitTables): pipe tables become <table>; the rest goes through the block renderer. */
  const tableHTML = tb => `<table class="ux-table"><thead><tr>${tb.head.map(c => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${tb.rows.map(r => `<tr>${tb.head.map((_, i) => `<td>${inl(r[i] || "") || "<br>"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  /** Markdown notes → editor HTML: pipe tables (W5B.splitTables) as tables, every other block through the escaping block renderer. */
  function mdToHtml(src) { const segs = typeof W5B !== "undefined" && W5B.splitTables ? W5B.splitTables(src) : [{ text: String(src || "") }]; return segs.map(g => (g.table ? tableHTML(g.table) : mdBlocksHtml(g.text))).join(""); }
  /** Markdown → editor HTML. Every piece of text goes through esc()/mdInline, so the output is safe by construction. */
  function mdBlocksHtml(src) {
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let out = "", para = [], code = null; const stack = [];
    const flushP = () => { if (para.length) { out += `<p>${para.map(inl).join("<br>")}</p>`; para = []; } };
    const closeTo = ind => { while (stack.length && stack[stack.length - 1].indent > ind) out += `</li></${stack.pop().type}>`; };
    for (const ln of lines) {
      if (code !== null) { if (/^\s*```/.test(ln)) { out += `<pre><code>${esc(code.join("\n"))}</code></pre>`; code = null; } else code.push(ln); continue; }
      if (/^\s*```/.test(ln)) { flushP(); closeTo(-1); code = []; continue; }
      let m;
      if ((m = /^(#{1,6})\s+(\S.*|)$/.exec(ln))) { flushP(); closeTo(-1); const n = m[1].length; out += `<h${n}>${inl(m[2])}</h${n}>`; continue; }
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { flushP(); closeTo(-1); out += "<hr>"; continue; }
      if ((m = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(\S.*|)$/.exec(ln))) {
        flushP(); const ind = m[1].replace(/\t/g, "  ").length; const type = /\d/.test(m[2]) ? "ol" : "ul";
        const top = stack[stack.length - 1];
        if (top && ind > top.indent) { out += `<${type}>`; stack.push({ type, indent: ind }); }
        else {
          closeTo(ind); const cur = stack[stack.length - 1];
          if (cur && cur.indent === ind && cur.type === type) out += "</li>";
          else { if (cur && cur.indent === ind) out += `</li></${stack.pop().type}>`; out += `<${type}>`; stack.push({ type, indent: ind }); }
        }
        out += m[3] !== undefined ? `<li class="ux-task"><input type="checkbox" ${m[3] !== " " ? "checked" : ""}> ${inl(m[4])}` : `<li>${inl(m[4])}`;
        continue;
      }
      if ((m = /^>\s?(.*)$/.exec(ln))) { flushP(); closeTo(-1); out += `<blockquote>${inl(m[1])}</blockquote>`; continue; }
      if (!ln.trim()) { flushP(); closeTo(-1); continue; }
      if (stack.length && /^\s+\S/.test(ln)) { out += "<br>" + inl(ln.trim()); continue; }
      closeTo(-1); para.push(ln);
    }
    if (code !== null) out += `<pre><code>${esc(code.join("\n"))}</code></pre>`;
    flushP(); closeTo(-1);
    return out;
  }
  const RT_TAGS = ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "s", "del", "strike", "code", "pre", "a", "ul", "ol", "li", "blockquote", "hr", "input", "span", "div", "table", "thead", "tbody", "tr", "th", "td", "img"];
  /** Sanitise editor HTML with DOMPurify to the rich editor's tags and attributes; null when DOMPurify isn't loaded. */
  const purify = html => (window.DOMPurify && typeof window.DOMPurify.sanitize === "function" ? window.DOMPurify.sanitize(html, { ALLOWED_TAGS: RT_TAGS, ALLOWED_ATTR: ["href", "type", "checked", "class", "src", "alt", "data-att"] }) : null);
  /** Editor HTML (safe) for Markdown notes: our escape-based renderer, then DOMPurify as a second pass when it loaded. */
  const editorHTML = md => { const h = mdToHtml(md); const p = purify(h); return p == null ? h : p; };
  /* Editor DOM → Markdown. Only the constructs below survive; everything else becomes plain text. */
  function inlMd(node) {
    let s = "";
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { s += n.nodeValue.replace(/​/g, "").replace(/ /g, " "); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === "BR") { s += "\n"; return; }
      if (tag === "INPUT") return;
      if (tag === "IMG") { const id = n.getAttribute("data-att"), src = n.getAttribute("src") || n.getAttribute("data-src") || "", alt = (n.getAttribute(n.hasAttribute("data-src") ? "data-alt" : "alt") || "").replace(/[[\]\n]/g, ""); s += id ? `![${alt}](attachment:${id})` : /^https:\/\//i.test(src) ? `![${alt}](${src})` : ""; return; }
      const inner = inlMd(n);
      const wrap = mk => { if (!inner.trim()) return inner; const lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0]; return lead + mk + inner.trim() + mk + trail; };
      if (tag === "STRONG" || tag === "B") s += wrap("**");
      else if (tag === "EM" || tag === "I") s += wrap("*");
      else if (tag === "S" || tag === "DEL" || tag === "STRIKE") s += wrap("~~");
      else if (tag === "CODE") s += n.textContent ? "`" + n.textContent.replace(/`/g, "") + "`" : "";
      else if (tag === "A") { const href = n.getAttribute("href") || ""; const txt = inner.trim(); s += !/^(https?:|mailto:)/i.test(href) ? inner : !txt || txt === href ? href : `[${txt}](${href})`; }
      else if (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE)$/.test(tag)) s += "\n" + inner + "\n";
      else s += inner;
    });
    return s;
  }
  const inlOf = nodes => { const d = document.createElement("span"); nodes.forEach(n => d.appendChild(n.cloneNode(true))); return inlMd(d); };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE)$/;
  /** A UL / OL element (nested lists indented by indent) back to Markdown list lines, checkboxes as "- [ ]" / "- [x]". */
  function listMd(list, indent) {
    const ordered = list.tagName === "OL"; let i = 1; const lines = [];
    [...list.children].forEach(li => {
      if (/^(UL|OL)$/.test(li.tagName)) { lines.push(listMd(li, indent + 2)); return; }
      if (li.tagName !== "LI") return;
      const cb = li.querySelector(":scope > input[type=checkbox], :scope > p > input[type=checkbox]");
      const own = [], subs = [];
      li.childNodes.forEach(n => { if (n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName)) subs.push(n); else if (n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName)) own.push(...n.childNodes); else own.push(n); });
      const marker = ordered ? `${i++}.` : "-";
      const text = inlOf(own).replace(/\s*\n\s*/g, " ").trim();
      lines.push(" ".repeat(indent) + marker + " " + (cb ? (cb.checked ? "[x] " : "[ ] ") : "") + text);
      subs.forEach(sub => lines.push(listMd(sub, indent + (ordered ? 3 : 2))));
    });
    return lines.join("\n");
  }
  /** The rich editor's DOM back to Markdown blocks: headings, lists, quotes, code, rules and paragraphs, inline runs joined, trailing spaces trimmed. */
  function blocksMd(root) {
    const out = []; let run = [];
    const flush = () => { if (run.length) { const t = inlOf(run).replace(/^\n+|\n+$/g, ""); if (t.trim()) out.push(t.replace(/[ \t]+$/gm, "")); run = []; } };
    root.childNodes.forEach(n => {
      if (n.nodeType === 1 && BLOCK.test(n.tagName)) {
        flush(); const tag = n.tagName;
        if (tag === "P" || tag === "DIV") { if ([...n.children].some(c => BLOCK.test(c.tagName))) out.push(...blocksMd(n)); else { const t = inlMd(n).replace(/^\n+|\n+$/g, ""); if (t.trim()) out.push(t); } }
        else if (/^H[1-6]$/.test(tag)) { const t = inlMd(n).replace(/\s*\n\s*/g, " ").trim(); if (t) out.push("#".repeat(+tag[1]) + " " + t); }
        else if (tag === "UL" || tag === "OL") { const t = listMd(n, 0); if (t.trim()) out.push(t); }
        else if (tag === "BLOCKQUOTE") { const inner = blocksMd(n).join("\n\n"); if (inner.trim()) out.push(inner.split("\n").map(l => "> " + l).join("\n")); }
        else if (tag === "PRE") out.push("```\n" + n.textContent.replace(/\n$/, "") + "\n```");
        else if (tag === "HR") out.push("---");
        else if (tag === "TABLE") { const rows = [...n.querySelectorAll("tr")].map(r => [...r.children].map(c => inlMd(c).replace(/\s*\n\s*/g, " ").trim())); const t = typeof W5B !== "undefined" && W5B.tableToMd ? W5B.tableToMd(rows) : rows.map(r => r.join(" | ")).join("\n"); if (t.trim()) out.push(t); }
        else { const t = inlMd(n).trim(); if (t) out.push(t); }
      } else run.push(n);
    });
    flush();
    return out;
  }
  const htmlToMd = root => (window.AFE && AFE.htmlToMd ? AFE.htmlToMd(root) : blocksMd(root).join("\n\n").replace(/\n{3,}/g, "\n\n").trim()); // wave 8: js/notes/editor.js owns the format when loaded
  W.mdToHtml = mdToHtml; W.htmlToMd = htmlToMd; W.saveRich = ed => saveRich(ed);
  W.roundTrip = md => { const d = document.implementation.createHTMLDocument("").createElement("div"); d.innerHTML = editorHTML(md); return htmlToMd(d); }; // an inert document: no image in md is fetched

  const EL_DEF = { mode: "panel", notes: "preview", hidden: {}, order: ["scheduling", "organization", "details"], fields: [] };
  const EL = () => Object.assign({}, EL_DEF, S.settings.editorLayout || {});
  const notesMode = id => { const nm = S.ui.notesMode || (S.ui.notesMode = {}); return nm[id]; };
  // before opening; outermost-first like the wrappers these replaced: checklist.js 10, workspaces.js 20, this 30
  Hooks.on("drawer:open", id => {
    const nm = S.ui.notesMode || (S.ui.notesMode = {}); const pref = EL().notes;
    if (id && nm[id] === undefined && (pref === "edit" || pref === "rich")) nm[id] = pref;
  }, 30);
  const RT_BTNS = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["strike", "S", "Strikethrough"], ["h1", "H1", "Heading"], ["h2", "H2", "Subheading"], ["ul", "•", "Bulleted list"], ["ol", "1.", "Numbered list"], ["task", "☐", "Checklist"], ["quote", "❝", "Quote"], ["code", "</>", "Code"], ["link", "🔗", "Link"], ["table", "▦", "Table (inside a table: add a row)"], ["image", "🖼", "Image from attachments"]];
  /** Drawer notes (DRAWER_AFTER): the Markdown / rich switch and, in rich mode, the editor with its toolbar in place of the textarea, kept in step with the task. */
  function decorateNotes() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t) return;
    const host = $1("#d-notes", dr) || $1("#d-notes-preview", dr); if (!host) return;
    const box = host.parentElement; const head = box && box.querySelector(".section-t .hstack"); const mode = notesMode(t.id);
    if (head && !head.querySelector(".ux-rich-btn")) {
      const btn = `<button type="button" class="ux-rich-btn ${mode === "rich" ? "on" : ""}" data-act="ux-notes-mode" data-v="rich" aria-pressed="${mode === "rich"}">${esc(UT("rich", "Rich text"))}</button>`;
      const seg = head.querySelector(".seg");
      if (seg) { seg.insertAdjacentHTML("beforeend", btn); if (mode === "rich") seg.querySelectorAll("button:not(.ux-rich-btn)").forEach(b => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); }); }
      else head.insertAdjacentHTML("afterbegin", `<span class="seg sm ux-seg" role="group" aria-label="${esc(UT("notesView", "Notes editor"))}"><button type="button" class="${mode === "rich" ? "" : "on"}" data-act="ux-notes-mode" data-v="edit" aria-pressed="${mode !== "rich"}">${esc(UT("markdown", "Markdown"))}</button>${btn}</span>`);
    }
    if (mode !== "rich") return;
    const wrap = document.createElement("div"); wrap.className = "ux-rt";
    wrap.innerHTML = `<div class="ux-rt-bar" role="toolbar" aria-label="${esc(UT("rtBar", "Formatting"))}">${RT_BTNS.map(([v, l, n]) => `<button type="button" class="ux-rt-b" data-act="ux-rt" data-v="${v}" title="${esc(UT("rt." + v, n))}" aria-label="${esc(UT("rt." + v, n))}">${esc(l)}</button>`).join("")}</div>
      <form class="ux-rt-link hstack" data-form="ux-rt-link" ${S.ui.uxLink ? "" : "hidden"}><input class="ctl" name="url" placeholder="https://…" aria-label="${esc(UT("linkUrl", "Link address"))}"><button class="btn sm primary">${esc(UT("linkAdd", "Add link"))}</button></form>
      <div class="ux-rich md-notes" id="ux-rich" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(UT("richAria", "Notes (rich text)"))}" data-ph="${esc(UT("richPh", "Add notes… Type # for a heading, - for a list, [ ] for a checklist."))}" spellcheck="true">${window.RTC ? RTC.holdHTML(t, editorHTML(t.notes || "")) : editorHTML(t.notes || "")}</div>`;
    host.replaceWith(wrap);
  }
  /** Save the rich editor's content as Markdown notes when it changed (debounced task save) and schedule a render. */
  function saveRich(ed) {
    const t = S.tasks[S.openId]; if (!t || !ed) return;
    const md = htmlToMd(ed); if (md === (t.notes || "")) return;
    t.notes = md; saveTaskSoon(t); scheduleRender();
  }
  ACT["ux-notes-mode"] = (el, e, c) => {
    (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = c.v; S.ui.uxLink = false; renderDrawer();
    setTimeout(() => { const ed = c.v === "rich" ? $1("#ux-rich") : $1("#d-notes"); if (ed) ed.focus(); }, 0);
  };
  const edNow = () => $1("#ux-rich");
  /** The block element (P, DIV, LI, heading, quote, PRE) holding the caret inside editor ed, else ed itself. */
  const blockOfSel = ed => { const s = getSelection(); let n = s && s.anchorNode; while (n && n !== ed && !(n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.tagName))) n = n.parentNode; return n || ed; };
  /** Turn the caret's line into a checklist item (a bullet list item with an unticked checkbox). */
  function makeTask(ed) {
    document.execCommand("insertUnorderedList");
    const li = (() => { let n = getSelection().anchorNode; while (n && n !== ed && n.nodeName !== "LI") n = n.parentNode; return n && n.nodeName === "LI" ? n : null; })();
    if (li && !li.querySelector(":scope > input[type=checkbox]")) {
      const cb = document.createElement("input"); cb.type = "checkbox"; const sp = document.createTextNode("\u00a0");
      li.insertBefore(sp, li.firstChild); li.insertBefore(cb, sp); li.classList.add("ux-task");
      const r = document.createRange(); r.setStart(sp, 1); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
  }
  /** Run a rich editor toolbar command v (bold, italic, strike, code, headings toggle, lists, checklist, quote, link, clear) on editor ed. */
  function rtCommand(v, ed) {
    ed.focus();
    const block = tag => { const cur = blockOfSel(ed); document.execCommand("formatBlock", false, cur && cur.nodeName === tag.toUpperCase() ? "<p>" : `<${tag}>`); };
    if (v === "bold") document.execCommand("bold");
    else if (v === "italic") document.execCommand("italic");
    else if (v === "strike") document.execCommand("strikeThrough");
    else if (v === "h1") block("h1");
    else if (v === "h2") block("h2");
    else if (v === "h3") block("h3");
    else if (v === "ul") document.execCommand("insertUnorderedList");
    else if (v === "ol") document.execCommand("insertOrderedList");
    else if (v === "quote") block("blockquote");
    else if (v === "task") makeTask(ed);
    else if (v === "code") { const txt = String(getSelection()); document.execCommand("insertHTML", false, `<code>${esc(txt || "code")}</code>&#8203;`); }
    else if ((v === "table" || v === "image") && window.W5BRich) { W5BRich.cmd(v, ed); return; } // js/tasks/rich-notes.js
    else if (v === "link") { const s = getSelection(); W.range = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; S.ui.uxLink = true; const f = $1("#drawer .ux-rt-link"); if (f) { f.hidden = false; f.url.focus(); } return; }
    saveRich(ed);
  }
  ACT["ux-rt"] = (el, e, c) => { const ed = edNow(); if (ed) rtCommand(c.v, ed); };
  ACT["form:ux-rt-link"] = f => {
    let url = f.url.value.trim(); const ed = edNow(); S.ui.uxLink = false; f.hidden = true; if (!url || !ed) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    if (!/^(https?:|mailto:)/i.test(url)) { toast(UT("linkBad", "Links must start with http, https or mailto.")); return; }
    ed.focus(); const s = getSelection(); if (W.range) { s.removeAllRanges(); s.addRange(W.range); }
    if (s.isCollapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(url)}</a>&#8203;`); else document.execCommand("createLink", false, url);
    saveRich(ed);
  };
  document.addEventListener("mousedown", e => { if (e.target.closest && e.target.closest(".ux-rt-bar")) e.preventDefault(); }, true);
  /* Markdown shortcuts while typing (after a space): block prefixes and closed inline markers. */
  function mdShortcut(ed) {
    const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return false;
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node)) return false;
    const block = blockOfSel(ed); const r = document.createRange();
    try { r.setStart(block, 0); r.setEnd(node, sel.anchorOffset); } catch (e) { return false; }
    const before = r.toString().replace(/ /g, " ");
    const rules = [[/^# $/, "h1"], [/^## $/, "h2"], [/^### $/, "h3"], [/^[-*+] $/, "ul"], [/^1[.)] $/, "ol"], [/^> $/, "quote"], [/^\[ ?\] $/, "task"], [/^\[[xX]\] $/, "taskx"]];
    for (const [re, kind] of rules) {
      if (!re.test(before) || block.nodeName === "LI" && !/task/.test(kind)) continue;
      sel.removeAllRanges(); sel.addRange(r); document.execCommand("delete");
      if (kind === "taskx") { makeTask(ed); const li = blockOfSel(ed); const cb = li && li.querySelector && li.querySelector("input[type=checkbox]"); if (cb) cb.checked = true; }
      else rtCommand(kind, ed);
      return true;
    }
    const txt = node.nodeValue.slice(0, sel.anchorOffset).replace(/ /g, " ");
    const m = /(\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|`([^`\n]+)`|(?:^|[^*])\*([^*\s][^*\n]*)\*) $/.exec(txt);
    if (m) {
      const whole = m[5] !== undefined ? "*" + m[5] + "*" : m[1]; const start = txt.length - 1 - whole.length; // wave 8: keep the character before *italic*
      const html = m[2] ? `<strong>${esc(m[2])}</strong>` : m[3] ? `<del>${esc(m[3])}</del>` : m[4] ? `<code>${esc(m[4])}</code>` : `<em>${esc(m[5])}</em>`;
      const rr = document.createRange(); rr.setStart(node, start); rr.setEnd(node, sel.anchorOffset);
      sel.removeAllRanges(); sel.addRange(rr); document.execCommand("insertHTML", false, html + "&nbsp;");
      return true;
    }
    return false;
  }
  document.addEventListener("input", e => {
    const ed = e.target; if (!ed || ed.id !== "ux-rich" || ed.hasAttribute("data-afe")) return; // data-afe: js/notes/editor.js handles it
    if (e.inputType === "insertText" && e.data === " ") mdShortcut(ed);
    saveRich(ed);
  });
  document.addEventListener("change", e => { const ed = e.target && e.target.closest && e.target.closest("#ux-rich:not([data-afe])"); if (ed) saveRich(ed); });
  document.addEventListener("click", e => { const cb = e.target; if (cb && cb.tagName === "INPUT" && cb.type === "checkbox" && cb.closest("#ux-rich:not([data-afe])")) { const ed = cb.closest("#ux-rich"); ed.focus({ preventScroll: true }); setTimeout(() => saveRich(ed), 0); } });
  document.addEventListener("paste", e => {
    const ed = e.target && e.target.closest && e.target.closest("#ux-rich:not([data-afe])"); if (!ed || !e.clipboardData) return;
    if ([...(e.clipboardData.files || [])].length) return; // images: the attachment paste handler (js/views/view-options.js)
    const html = TrellisInbound.pasteText(e, { type: "text/html", max: 8388608 }) || "", text = TrellisInbound.pasteText(e) || ""; // inbound boundary (lib/inbound.js); HTML then only through DOMPurify
    e.preventDefault();
    const clean = html ? purify(html) : null; // pasted HTML only with DOMPurify; otherwise its plain text
    if (clean != null && clean.trim()) document.execCommand("insertHTML", false, clean);
    else if (/^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```)|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:|^[^\n|]*\|[^\n]*\n\s*(?:\|\s*)?:?-{3,}/m.test(text)) document.execCommand("insertHTML", false, editorHTML(text)); // wave 6: pipe tables too
    else document.execCommand("insertText", false, text);
    saveRich(ed);
  }, true);
  Object.assign(W._h, { EL, decorateNotes, RT_BTNS });

  addStyle(`
  .ux-rt{display:flex;flex-direction:column;gap:6px}
  .ux-rt-bar{display:flex;flex-wrap:wrap;gap:2px;padding:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)}
  .ux-rt-b{min-width:30px;height:28px;padding:0 6px;border-radius:6px;font:600 13px var(--f-body);color:var(--fg)} .ux-rt-b:hover{background:var(--surface)}
  .ux-rich{min-height:110px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);outline:0;overflow-wrap:anywhere;cursor:text}
  .ux-rich:focus{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
  .ux-rich:empty::before{content:attr(data-ph);color:var(--muted)}
  .ux-rich li.ux-task{list-style:none;margin-left:-18px} .ux-rich li.ux-task input{margin-right:6px;accent-color:var(--accent)}
  .ux-rich h1{font-size:20px;margin:8px 0 4px} .ux-rich h2{font-size:17px;margin:8px 0 4px} .ux-rich h3{font-size:15px;margin:6px 0 4px}
  .ux-rich p{margin:0 0 6px} .ux-rich blockquote{margin:4px 0;padding-left:10px;border-left:3px solid var(--line);color:var(--muted)}
  .ux-rich code{font-family:var(--f-mono);font-size:12.5px;background:var(--surface-2);padding:1px 4px;border-radius:4px}
  .ux-rich pre{background:var(--surface-2);padding:8px;border-radius:6px;overflow-x:auto}
  .ux-rt-link{gap:6px} .ux-rt-link .ctl{flex:1;min-width:0}
  `);
})();
