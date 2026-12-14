/* Page and editor extras loaded on first use (prefix pgx; FULL-ANYTYPE 73 / 98, FULL-AFFINE 59 / 170). The start-up files keep
 * only the buttons and stubs that call in here:
 *  - Block selection (js/notes/docs-editor.js bar): align the selected text blocks left / centre / right (one undo step), and
 *    move them to another object: a page or a task picked by name; the blocks leave this page and are added at the end of
 *    the other one's text as Markdown.
 *  - Linked-page forms (js/notes/docs-views.js): switching from a card (a mention alone on its line, drawn as .afp-card) or an
 *    embed (![[Title]] of a whole page) to the other forms; the inline form keeps its own path there.
 *  - Workspace settings (js/projects/workspaces.js): icon, description and homepage of a workspace, kept on its
 *    settings.workspaces entry {icon, desc, home}; the homepage opens when you switch to the workspace.
 *  - Page mode reading flow (js/whiteboard/edgeless-note-order.js): in Page mode the board's own notes (not hidden from
 *    Page mode with note.ph, not notes showing a page) follow the page's text in page order, each edited in place; an edit
 *    writes the note's text back into page.edgeless, so Edgeless shows the same text.
 * API: PagesX = {blocks(op, st, nodes, done), switchForm(chip, kind, api), wsMeta(id), flowHTML(p), mountFlow(meta), test}.
 * Tests: test/r3-affine.smoke.js (PGS-59, PGS-170), test/docs-editor.smoke.js (PGS-73), test/workspaces-scope.smoke.js (PGS-98). */
"use strict";
const PagesX = (() => {
  const W = { test: {} };
  const $1 = $; // core.js

  /* ---------- block selection: align, move to another object ---------- */
  let moving = null;
  /** Apply a block-menu action op to the chosen editor blocks (al-<side>: align paragraphs and headings; the other block ops), then save the editor. */
  function blocks(op, st, nodes, done) {
    if (!st || !nodes.length) return;
    if (op.startsWith("al-")) { const a = op.slice(3); nodes.forEach(el => { if (!/^(P|H[1-6])$/.test(el.tagName)) return; if (a === "left" && el.getAttribute("dir") !== "rtl") delete el.dataset.align; else el.dataset.align = a; }); done(true); AFE.commit(st); done(false); W.test.aligned = a; return; }
    const doc = st.ed.closest("[data-afp-doc]"); const here = doc ? doc.dataset.afpDoc : ""; moving = { st, nodes, here, done };
    openModal(`<h2>${esc(LX("afp.moveTo", "Move to…"))}</h2><input class="ctl" id="pgx-mq" autocomplete="off" placeholder="${esc(LX("afp.pickPh", "Search pages"))}" aria-label="${esc(LX("afp.pickPh", "Search pages"))}"><div id="pgx-mres" class="stack afp-menu" style="margin-top:10px"></div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button></div>`);
    const q = $1("#pgx-mq"); const draw = () => {
      const s = (q.value || "").toLowerCase().trim();
      const ps = AFP.pages().filter(p => !p.deletedAt && !p.locked && p.id !== here && AFP.titleOf(p).toLowerCase().includes(s)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 10).map(p => ["page", p.id, AFP.titleOf(p)]);
      const ts = s ? all().filter(t => !t.deletedAt && "t:" + t.id !== here && String(t.title || "").toLowerCase().includes(s)).slice(0, 5).map(t => ["task", t.id, t.title]) : [];
      $1("#pgx-mres").innerHTML = ps.concat(ts).map(([k, id, l]) => `<button type="button" class="choice" data-act="pgx-move-to" data-k="${k}" data-v="${esc(id)}">${ic(k === "task" ? "check" : "afpage")}<b>${esc(l || LX("afd.untitled", "Untitled"))}</b></button>`).join("") || `<p class="muted">${esc(LX("plx.none", "None"))}</p>`;
    };
    q.addEventListener("input", draw); draw(); q.focus();
  }
  /** Move the blocks picked with "Move to…" to the end of another page or of a task's notes (kind "task"), removing them here. @returns {boolean} whether they moved */
  function moveTo(kind, id) {
    const m = moving; moving = null; if (!m) return false; const nodes = m.nodes.filter(n => n.isConnected); if (!nodes.length) return false;
    const md = nodes.map(n => AFE.blockMd(n)).join("\n\n").trim(); if (!md) return false;
    const join = b => String(b || "").replace(/\s+$/, "") + (String(b || "").trim() ? "\n\n" : "") + md;
    const name = kind === "task" ? (S.tasks[id] || {}).title : AFP.get(id) ? AFP.titleOf(AFP.get(id)) : "";
    if (kind === "task") { const t = S.tasks[id]; if (!t) return false; updateTask(id, { notes: join(t.notes) }); }
    else { const p = AFP.get(id); if (!p || p.locked) return false; AFP.update(id, { body: join(p.body) }); }
    nodes.forEach(n => n.remove()); if (!m.st.ed.querySelector(":scope > :not(.afe-ui)")) m.st.ed.appendChild(document.createElement("p"));
    m.done(true); AFE.commit(m.st); W.test.moved = { kind, id, md };
    toast(LX("dx.ed.moved", "Moved {n, plural, one {# block} other {# blocks}} to {name}.", { n: nodes.length, name }));
    return true;
  }
  ACT["pgx-move-to"] = el => { closeModal(); moveTo(el.dataset.k, el.dataset.v); };

  /* ---------- linked-page forms: from a card or an embed ---------- */
  /** The body with the n-th card / embed of page `pid` switched to `kind` (null: nothing to do). api.switchView: docs-views.js. */
  function switchBlock(body, el, pid, n, kind, switchView) {
    const lines = String(body || "").split("\n"); const p = AFP.get(pid); if (!p) return null;
    const isCard = el.classList.contains("afp-card"); const re = new RegExp("^\\s*\\[\\[page:" + pid.replace(/[^A-Za-z0-9_-]/g, "") + "(\\|[^\\]\\n]*)?\\]\\]\\s*$");
    const want = isCard ? l => re.test(l) : l => l.trim() === el.dataset.md;
    let seen = 0, li = -1; for (let i = 0; i < lines.length; i++) if (want(lines[i])) { if (seen === n) { li = i; break; } seen++; }
    if (li < 0) return null;
    const tok = isCard ? lines[li].trim() : `[[page:${pid}|${AFP.titleOf(p).replace(/[\]|\n]/g, " ").trim()}]]`;
    if (!isCard) { if (kind === "embed") return null; lines[li] = tok; if (kind === "card") return lines.join("\n"); } else if (kind === "card") return null;
    const before = lines.slice(0, li).join("\n"); const idx = (before ? before + "\n" : "").split(tok).length - 1; // occurrences of the token above its line
    return switchView(lines.join("\n"), tok, idx, kind);
  }
  /** Switch a linked-page card or embed to another form (kind) in the host page's Markdown, after committing every editor of the page. @returns {boolean} */
  function switchForm(chip, kind, api) {
    const doc = chip.closest(".afp-doc[data-afp-page]"); const host = doc && doc.dataset.afpPage; const pid = api.pidOf(chip); if (!host || !pid) return false;
    doc.querySelectorAll(".afp-seg [contenteditable=true]").forEach(ed => { const st = AFE.state && AFE.state(ed); if (st) AFE.commit(st); }); // every editor of the page first: a pending save must not overwrite the switch
    try { W9P.flush(); } catch (x) { /* saved later */ }
    const card = chip.classList.contains("afp-card");
    const same = [...doc.querySelectorAll(card ? ".afp-card:not(.gone)" : ".w11n-embed[data-md]")].filter(x => api.pidOf(x) === pid && (card || (x.dataset.md === chip.dataset.md && !(x.parentElement && x.parentElement.closest(".w11n-embed")))));
    const nb = switchBlock((AFP.get(host) || {}).body, chip, pid, Math.max(0, same.indexOf(chip)), kind, api.switchView); if (nb == null) return false;
    AFP.update(host, { body: nb }); W.test.switched = kind; return true;
  }

  /* ---------- workspace icon, description, homepage ---------- */
  const wsList = () => (Array.isArray(S.settings.workspaces) ? S.settings.workspaces : []);
  /** The workspace dialog: its icon, description and homepage (Focus, Inbox, Home, Your work, or one of its pages or projects). */
  function wsMeta(id) {
    const w = wsList().find(x => x && x.id === id) || { id, name: OrgWs.name(id) }; const inW = r => OrgWs.of(r) === id && !r.deletedAt;
    const opts = [["", LX("plx.none", "None")], ["focus", L("nav.focus")], ["inbox", L("nav.inbox")], ["home", LX("plx.home", "Home")], ["your-work", LX("plx.w.work", "Your work")]]
      .concat(Store.records("pages").filter(p => inW(p) && !p.otype).slice(0, 200).map(p => ["page-" + p.id, "📄 " + AFP.titleOf(p)]), Store.records("projects").filter(p => inW(p) && p.status !== "done").map(p => ["project-" + p.id, "📁 " + p.name]), (S.settings.dashboards || []).map(d => ["dash-" + d.id, "📊 " + d.name]));
    openModal(`<form class="stack" data-form="pgx-ws" data-v="${esc(id)}" autocomplete="off"><h2>${esc(w.name)}</h2><label class="lbl">${esc(LX("afd.icon", "Icon"))}<input class="ctl" name="icon" maxlength="8" value="${esc(w.icon || "")}"></label><label class="lbl">${esc(LX("plx.description", "Description"))}<textarea class="ctl" name="desc" rows="2" maxlength="300">${esc(w.desc || "")}</textarea></label><label class="lbl">${esc(LX("ox.wsHome", "Homepage (opens on switching here)"))}<select class="ctl" name="home">${opts.map(([v, l]) => `<option value="${esc(v)}" ${(w.home || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("ox.save", "Save"))}</button></div></form>`);
  }
  ACT["form:pgx-ws"] = f => {
    const id = f.dataset.v; const list = wsList().slice(); let w = list.find(x => x && x.id === id); closeModal();
    if (!w) { if (id !== "default") return; w = { id, name: OrgWs.name(id), updatedAt: Date.now() }; list.unshift(w); } // the default workspace's entry, made on its first change
    const v = { icon: [...String(f.icon.value || "").trim()].slice(0, 2).join(""), desc: String(f.desc.value || "").trim().slice(0, 300), home: String(f.home.value || "") };
    Object.keys(v).forEach(k => { if (v[k]) w[k] = v[k]; else delete w[k]; }); w.updatedAt = Date.now();
    S.settings.workspaces = list; saveSettings(); invalidateHeader(); render();
  };

  /* ---------- Page mode reading flow ---------- */
  const flow = p => (Array.isArray(p.edgeless) ? p.edgeless : []).filter(n => n && n.type === "note" && !n.doc && !n.ph && typeof n.md === "string" && n.md.trim()).sort((a, b) => (a.po || 1e5) - (b.po || 1e5) || (a.y - b.y) || (a.x - b.x));
  /** The page-mode reading flow of a doc page: its board's own notes (not hidden, in page order), each an editable slot; "" when the page is a board, trashed or has none. @param {object} p page */
  const flowHTML = p => (p.mode === "edgeless" || p.deletedAt || !flow(p).length ? "" : `<section class="edg-pflow" data-edg-pflow="${esc(p.id)}" aria-label="${esc(LX("edg.pflow", "Notes from the whiteboard"))}">${flow(p).map(n => `<div class="edg-pn-slot" data-edg-pn="${esc(n.id)}"></div>`).join("")}</section>`);
  const eds = new Map(); // "pid|noteId|rw" → {host, api, md}
  /** Write edited Markdown back into one note of a page's board (a locked page refuses). @param {string} pid @param {string} nid @param {string} md */
  function writeNote(pid, nid, md) { const p = AFP.get(pid); if (!p || p.locked || !Array.isArray(p.edgeless)) return; const i = p.edgeless.findIndex(x => x && x.id === nid); if (i < 0 || p.edgeless[i].md === md) return; const arr = p.edgeless.slice(); arr[i] = Object.assign({}, arr[i], { md }); AFP.update(pid, { edgeless: arr }); }
  /** Mount an editor in each slot of the reading flow on the open page, reusing the ones already there and dropping the rest. */
  function mountFlow(m) {
    const sec = m && m.kind === "afp-page" ? $1(`#viewBody .edg-pflow[data-edg-pflow="${CSS.escape(m.pageId)}"]`) : null; const used = new Set();
    if (sec) {
      const p = AFP.get(m.pageId); const body = sec.parentElement && sec.parentElement.querySelector(":scope > .afp-body"); if (body && body.nextElementSibling !== sec) body.after(sec); // right after the page's own text
      sec.querySelectorAll("[data-edg-pn]").forEach(slot => {
        const n = (p.edgeless || []).find(x => x && x.id === slot.dataset.edgPn); if (!n) return; const k = p.id + "|" + n.id + "|" + (p.locked ? "ro" : "rw"); used.add(k);
        let e = eds.get(k); if (e && e.md !== n.md && !e.host.contains(document.activeElement)) { try { e.api.destroy(); } catch (x) { /* gone */ } eds.delete(k); e = null; }
        if (!e) { const host = document.createElement("div"); host.className = "edg-pn"; host.dataset.edgNote = n.id; const ent = { host, md: n.md, api: null }; e = ent; eds.set(k, ent); ent.api = AFE.mount(host, { value: n.md, readOnly: !!p.locked, onChange: md => { ent.md = md; writeNote(p.id, n.id, md); } }); }
        slot.replaceWith(e.host);
      });
    }
    [...eds.keys()].forEach(k => { if (!used.has(k)) { try { eds.get(k).api.destroy(); } catch (x) { /* gone */ } eds.delete(k); } });
  }
  AFTER.push(mountFlow);
  addStyle(`.edg-pflow{display:flex;flex-direction:column;gap:10px;margin:10px 0 0}.edg-pn{border-inline-start:3px solid var(--line);padding-inline-start:10px}`);
  return Object.assign(W, { blocks, moveTo, switchBlock, switchForm, wsMeta, flow, flowHTML, mountFlow });
})();
globalThis.PagesX = PagesX; // read as globalThis.PagesX by the start-up stub that loads this file
