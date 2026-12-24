"use strict";
/* Trellis: a coloured status chip inside text, and a "decision" block that can be listed (docs/benchmarks/
 * GAPS-INDUSTRY.md row D7).
 *
 * Status chip: written in the page's Markdown as @status(<colour>|<text>), drawn as a small coloured label in the
 * line. "/status" inserts one; a click on it in the editor opens a dialog for its text and colour. Colours: gray,
 * green, blue, yellow, red, purple (anything else is drawn gray). Registered with AFE.registerInline.
 * Decision block: one line [[decision:<state>|<date>|<text>]] with state open, decided or dropped and the day
 * ("YYYY-MM-DD") it was decided or dropped (empty while open). "/decision" inserts one; Edit on the block opens a
 * dialog for its text and state. Registered with AFE.registerBlock. Page More → "Decisions…" lists the decisions of
 * the page and the pages below it, or of every page, each with a link to its page.
 * Both are plain text in the Markdown: they sync, export and import as written. A published page shows the status
 * as highlighted text and the decision line as written (lib/doc-render.js knows only the status).
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code beyond AFE.registerInline.
 * Actions: pgm-st-edit, pgm-st-color, form:pgm-st, pgm-dec-edit, form:pgm-dec, pgm-list, pgm-list-all.
 * API: AFP.marks = {statusMd(colour, text), decisionMd(state, date, text), decisionOf(line), decisionsIn(markdown),
 * COLORS, STATES}; AFP.decisions(rootId?) → [{page, state, date, text}] (every page without a root).
 * Strings: pgm.* (lazy). Tests: test/industry-gaps.smoke.js (IG-51), test/industry-gaps.test.js (IGU-44).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgm."), COLORS = ["gray", "green", "blue", "yellow", "red", "purple"], STATES = ["open", "decided", "dropped"];
  const STATUS_RE = /@status\(([a-z]+)\|([^()|\n]{1,60})\)/g, DEC_RE = /^\s*\[\[decision:(open|decided|dropped)\|(\d{4}-\d{2}-\d{2})?\|([^[\]\n]{1,300})\]\]\s*$/;
  /** Text that can sit inside either form: no brackets, bars or line breaks, cut to n characters. */
  const clean = (s, n) => String(s ?? "").replace(/[[\]()|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const colorOf = c => (COLORS.includes(c) ? c : "gray");
  /** The Markdown of a status chip, or "" without text. */
  const statusMd = (color, text) => { const t = clean(text, 60); return t ? `@status(${colorOf(color)}|${t})` : ""; };
  /** The Markdown line of a decision, or "" without text; the date is kept only for a decided or dropped one. */
  const decisionMd = (state, date, text) => { const s = STATES.includes(state) ? state : "open", t = clean(text, 300); return t ? `[[decision:${s}|${s !== "open" && /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : ""}|${t}]]` : ""; };
  /** A decision line → {state, date, text}, or null. */
  const decisionOf = line => { const m = DEC_RE.exec(String(line || "")); return m ? { state: m[1], date: m[2] || "", text: m[3].trim() } : null; };
  /** The decisions written in a Markdown text, in order; lines inside code blocks are left out. */
  function decisionsIn(md) {
    const out = []; let fence = "";
    String(md || "").split("\n").forEach(ln => { const f = /^\s*(```+|~~~+)/.exec(ln); if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; return; }
      const d = fence ? null : decisionOf(ln); if (d) out.push(d); });
    return out;
  }
  const marks = { COLORS, STATES, statusMd, decisionMd, decisionOf, decisionsIn };
  /** The decisions of a page and the pages below it (or of every page), each with its page. */
  const decisions = rootId => { const root = rootId && AFP.get(rootId), H = AFP._h;
    return (root ? [root].concat(H.descendants(root.id)) : AFP.pages({ all: true })).filter(p => p && !p.deletedAt).flatMap(p => decisionsIn(p.body).map(d => Object.assign({ page: p }, d))); };
  Object.assign(AFP, { marks, decisions });

  /** A decision state's name in the user's language. */
  const stateL = s => (s === "decided" ? T("decided", "Decided") : s === "dropped" ? T("dropped", "Dropped") : T("open", "Open"));
  /** The editor state of the editor an element sits in, or null. */
  const stOf = el => { for (let x = el; x; x = x.parentElement) { const st = AFE.state(x); if (st) return st; } return null; };
  marks.stOf = stOf; // js/notes/page-buttons.js uses it
  AFE.registerInline({ re: STATUS_RE, has: "@status(", cls: "pgm-st", extra: ' data-act="pgm-st-edit" role="button" tabindex="0"', html: (a, esc) => `<span class="pgm-chip pgm-${colorOf(a[1])}">${esc(a[2].trim())}</span>` });
  AFE.registerBlock({ id: "decision", line: DEC_RE, render: (md, mode) => { const d = decisionOf(md) || { state: "open", date: "", text: "" };
    return String(html`<div class="pgm-dec pgm-dec-${d.state}"><span class="chip pgm-dec-s">${T("decision", "Decision")} · ${stateL(d.state)}${d.date ? " · " + fmtDate(d.date) : ""}</span><span class="pgm-dec-t">${d.text}</span>${mode === "edit" ? html`<button type="button" class="btn sm pgm-dec-edit" data-act="pgm-dec-edit">${T("edit", "Edit")}</button>` : ""}</div>`); } });
  AFE.registerSlash({ id: "pgm-status", label: () => T("slashStatus", "Status"), keywords: "status chip label lozenge state badge", icon: "●", run: st => { AFE.insertInline(st, AFE.mdToHtml(statusMd("gray", T("slashStatus", "Status"))).replace(/^<p>|<\/p>$/g, "")); } });
  AFE.registerSlash({ id: "pgm-decision", label: () => T("decision", "Decision"), keywords: "decision decide outcome resolution agreed", icon: "⚖", run: st => { AFE.insertHTML(st, AFE.mdToHtml(decisionMd("open", "", T("decisionNew", "What was decided")))); } });

  let cur = null; // the chip or block being edited: {el, st}
  /** The colour buttons of the status dialog, the chosen one ticked. */
  const colorBtns = sel => html`<div class="hstack pgm-colors" role="group" aria-label="${T("color", "Colour")}">${COLORS.map(c => html`<button type="button" class="pgm-chip pgm-${c} ${c === sel ? "on" : ""}" data-act="pgm-st-color" data-v="${c}" aria-pressed="${c === sel}">${c === sel ? "✓" : " "}</button>`)}</div>`;
  Object.assign(ACT, {
    "pgm-st-edit": el => { const st = stOf(el); if (!st) return; STATUS_RE.lastIndex = 0; const m = STATUS_RE.exec(el.dataset.md || "") || [0, "gray", ""]; cur = { el, st };
      openModal(String(html`<h2>${T("slashStatus", "Status")}</h2><form data-form="pgm-st" class="stack"><input type="hidden" name="color" value="${colorOf(m[1])}"><label class="stack">${T("text", "Text")}<input class="ctl" name="text" maxlength="60" required value="${m[2]}"></label>${colorBtns(colorOf(m[1]))}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${T("save", "Save")}</button></div></form>`)); },
    "pgm-st-color": (el, e, c) => { const f = el.closest("form"); if (!f) return; f.color.value = c.v; f.querySelectorAll(".pgm-colors button").forEach(b => { const on = b.dataset.v === c.v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "✓" : " "; }); },
    "form:pgm-st": f => { const md = statusMd(f.color.value, f.text.value), c = cur; cur = null; closeModal(); if (!md || !c || !c.el.isConnected) return;
      const t = document.createElement("template"); t.innerHTML = AFE.mdToHtml(md); const n = t.content.querySelector(".afe-atom"); if (!n) return; c.el.replaceWith(n); AFE.commit(c.st); },
    "pgm-dec-edit": el => { const blk = el.closest(".afe-ext"), st = blk && stOf(blk), d = blk && decisionOf(blk.dataset.md); if (!st || !d) return; cur = { el: blk, st };
      openModal(String(html`<h2>${T("decision", "Decision")}</h2><form data-form="pgm-dec" class="stack"><label class="stack">${T("text", "Text")}<input class="ctl" name="text" maxlength="300" required value="${d.text}"></label><label class="stack">${T("state", "State")}<select class="ctl" name="state">${STATES.map(s => html`<option value="${s}" ${s === d.state ? "selected" : ""}>${stateL(s)}</option>`)}</select></label><input type="hidden" name="date" value="${d.date}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${T("save", "Save")}</button></div></form>`)); },
    "form:pgm-dec": f => { const c = cur; cur = null; const was = c && decisionOf(c.el.dataset.md), state = f.state.value;
      const md = decisionMd(state, was && was.state === state && f.date.value ? f.date.value : today(), f.text.value); closeModal(); if (md && c && c.el.isConnected) AFE.replaceBlock(c.st, c.el, md); },
    "pgm-list": (el, e, c) => { closeModal(); listOpen(c.v, false); },
    "pgm-list-all": (el, e, c) => listOpen(c.v, !!el.checked),
  });
  /** The Decisions dialog of a page: its own and its sub-pages' decisions, or every page's. */
  function listOpen(pid, all) {
    const rows = decisions(all ? null : pid), p = AFP.get(pid);
    openModal(String(html`<div class="pgm-list"><h2>${T("listTitle", "Decisions")}</h2><p class="sub">${all ? T("listAll", "In every page.") : T("listSub", "In “{title}” and the pages below it.", { title: p ? AFP.titleOf(p) : "" })}</p>
      <label class="switch"><input type="checkbox" data-act-change="pgm-list-all" data-v="${pid}" ${all ? "checked" : ""}><span>${T("allPages", "Every page")}</span></label>
      ${rows.length ? html`<ul class="pgm-rows">${rows.map(r => html`<li class="pgm-row pgm-dec-${r.state}"><span class="chip pgm-dec-s">${stateL(r.state)}${r.date ? " · " + fmtDate(r.date) : ""}</span><span class="pgm-dec-t">${r.text}</span><button type="button" class="chip btnchip" data-act="nav" data-route="page-${r.page.id}">${AFP.titleOf(r.page)}</button></li>`)}</ul>` : html`<p class="muted pgm-none">${T("none", "No decisions here yet. Type /decision in a page to add one.")}</p>`}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.close", "Close")}</button></div></div>`));
  }
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("pgm-list", "check", T("menu", "Decisions…"))));
  addStyle(`.pgm-chip{display:inline-block;padding:0 7px;border-radius:9px;font-size:.78em;font-weight:600;text-transform:uppercase;letter-spacing:.03em;line-height:1.6;border:1px solid transparent;background:var(--surface-2);color:var(--fg)}
  .pgm-green{background:color-mix(in srgb,#2e9e5b 22%,transparent)}.pgm-blue{background:color-mix(in srgb,#2f7de1 22%,transparent)}.pgm-yellow{background:color-mix(in srgb,#d9a514 26%,transparent)}.pgm-red{background:color-mix(in srgb,#d64545 22%,transparent)}.pgm-purple{background:color-mix(in srgb,#8b5cf6 22%,transparent)}
  .pgm-st[data-act]{cursor:pointer}.pgm-colors button{min-inline-size:32px;min-block-size:28px;cursor:pointer}.pgm-colors button.on{border-color:var(--fg)}
  .pgm-dec{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-inline-start:4px solid var(--accent);border-radius:8px;margin-block:6px}
  .pgm-dec-decided{border-inline-start-color:#2e9e5b}.pgm-dec-dropped{border-inline-start-color:var(--muted)}.pgm-dec-dropped .pgm-dec-t{text-decoration:line-through}.pgm-dec-t{flex:1;min-inline-size:120px}
  .pgm-rows{list-style:none;padding:0;margin-block:8px}.pgm-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-block:6px;border-block-end:1px solid var(--line)}`);
})();
