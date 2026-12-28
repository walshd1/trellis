/* Fixture for app/test/html-tag.smoke.js (HT-49): js/notes/docs-history-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires
 * the same markup. Never loaded by the app. The original header follows. */
/* Version history for document pages, the history browser (prefix dxh, strings dx.hist.*): the dialog listing a page's
 * versions (local and synced) by day, the block diff against the version before or against now, and Restore with a confirm
 * step. Recording, retention, the synced history and restore itself stay at start-up in js/notes/docs-history.js
 * (DocsHistory / DXH), which loads this file as the Lazy group "history" (Features → Page history, featDocsHistory) on the
 * first DXH.open or ACT dxh-open. Sets DXH.open, DXH.diff and DXH.blocks.
 * Registers: ACT dxh-open, dxh-pick, dxh-mode, dxh-restore; a style sheet. Lazy (not at start-up).
 * Tests: test/docs-history.smoke.js (DXH-xx), test/zk-more.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const W = DocsHistory;
  const { IT, esc, $1, $all } = DX;
  const { list, full, record, restore } = W;
  /* ---------- diff ---------- */
  /** Markdown → top-level blocks (the editor's own block parser; blank-line split without it). */
  function blocks(md) {
    const src = String(md || "").replace(/\r\n?/g, "\n");
    if (window.AFE && AFE.parse) { const L = src.split("\n"); try { return AFE.parse(src).map(b => L.slice(b.a, b.b).join("\n").trim()).filter(Boolean); } catch (e) { /* fall through */ } }
    return src.split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  }
  /** Block-level diff (longest common subsequence): [{op: "same"|"add"|"del", md}], in reading order. */
  function diff(a, b) {
    const x = blocks(a), y = blocks(b); const n = x.length, m = y.length;
    if (n * m > 4e6) return x.map(md => ({ op: "del", md })).concat(y.map(md => ({ op: "add", md })));
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (x[i] === y[j]) { out.push({ op: "same", md: x[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: "del", md: x[i++] }); else out.push({ op: "add", md: y[j++] }); }
    while (i < n) out.push({ op: "del", md: x[i++] }); while (j < m) out.push({ op: "add", md: y[j++] });
    return out;
  }
  /** A version's Markdown rendered for the preview (the editor's renderer, which holds remote images in a space and loads
   *  the rest without a referrer, then DOMPurify keeping that). */
  const render = md => { try { const h = window.AFE && AFE.renderHTML ? AFE.renderHTML(md) : `<p>${esc(md)}</p>`; return window.DOMPurify ? DOMPurify.sanitize(h, { ADD_ATTR: ["referrerpolicy"] }) : h; } catch (e) { return `<p>${esc(md)}</p>`; } };
  /** The differences between two versions as a line diff (added and removed lines marked, counts, a title change on top). */
  function diffHTML(a, b, titleA, titleB) {
    const d = diff(a, b); const adds = d.filter(x => x.op === "add").length, dels = d.filter(x => x.op === "del").length;
    const head = titleA !== titleB ? `<div class="dxh-blk dxh-del"><span class="dxh-tag">${esc(IT("hist.title", "Title"))}</span> ${esc(titleA || "")}</div><div class="dxh-blk dxh-add"><span class="dxh-tag">${esc(IT("hist.title", "Title"))}</span> ${esc(titleB || "")}</div>` : "";
    const sum = `<p class="muted dxh-sum">${esc(IT("hist.sum", "{adds, plural, one {# block added} other {# blocks added}}, {dels, plural, one {# removed} other {# removed}}", { adds, dels }))}</p>`;
    return sum + head + (d.length ? d.map(x => `<div class="dxh-blk dxh-${x.op}"${x.op === "same" ? "" : ` data-op="${x.op}"`}>${x.op === "add" ? `<span class="dxh-sr">${esc(IT("hist.added", "Added"))}: </span>` : x.op === "del" ? `<span class="dxh-sr">${esc(IT("hist.removed", "Removed"))}: </span>` : ""}${render(x.md)}</div>`).join("") : `<p class="muted">${esc(IT("hist.empty", "Empty page"))}</p>`);
  }

  /* ---------- UI ---------- */
  const UI = { pid: null, rows: [], sel: null, mode: "prev", confirm: false };
  /** The note under a version in the list (restored from …, before the first edit, …). */
  const labelOf = v => (v.label === "restored" ? IT("hist.restoredFrom", "Restored from {when}", { when: DX.fmtWhenTs(v.from) }) : v.label === "before" ? IT("hist.before", "Before the first edit") : "");
  /** The version list of the history dialog, grouped by day, each with its time, device and label. */
  function listHTML() {
    const me = DX.device().id; let day = "";
    return UI.rows.map((v, i) => {
      const d = new Date(v.at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const dh = d !== day ? `<div class="dxh-day">${esc(d)}</div>` : ""; day = d;
      const t = new Date(v.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      return dh + `<button type="button" class="dxh-v ${UI.sel === v.id ? "on" : ""}" data-act="dxh-pick" data-v="${esc(v.id)}" aria-pressed="${UI.sel === v.id}"><b>${esc(t)}</b>${i === 0 ? ` <span class="chip">${esc(IT("hist.latest", "Latest"))}</span>` : ""}<span class="muted dxh-dev">${esc(v.dev === me ? IT("hist.thisDev", "{name} (this device)", { name: v.devName || "" }) : v.devName || IT("hist.otherDev", "Another device"))}${v.remote || v.synced ? " · ☁" : ""}</span>${labelOf(v) ? `<span class="muted dxh-dev">${esc(labelOf(v))}</span>` : ""}</button>`;
    }).join("") || `<p class="muted">${esc(IT("hist.none", "No versions yet. Versions are saved as you edit the page."))}</p>`;
  }
  /** The selected version's pane: Restore, and its changes against the version before it (or its text). */
  async function paneHTML() {
    const i = UI.rows.findIndex(r => r.id === UI.sel); if (i < 0) return "";
    let v, base; try { v = await full(UI.pid, UI.rows[i]); } catch (e) { return `<p class="afa-err" role="alert">${esc(e.message)}</p>`; }
    const p = DX.page(UI.pid) || {};
    if (UI.mode === "now") base = { title: v.title, body: v.body, to: { title: p.title || "", body: p.body || "" } };
    else { let pv = null; try { pv = UI.rows[i + 1] ? await full(UI.pid, UI.rows[i + 1]) : null; } catch (e) { pv = null; } base = { title: pv ? pv.title : "", body: pv ? pv.body : "", to: v }; }
    return diffHTML(base.body, base.to.body, base.title, base.to.title);
  }
  /** Redraw the history dialog's list and the selected version's pane. */
  async function draw() {
    const box = $1("#modalWrap .dxh"); if (!box) return;
    $1(".dxh-list", box).innerHTML = listHTML();
    const pane = $1(".dxh-diff", box); pane.innerHTML = `<p class="muted">${esc(IT("hist.loading", "Loading…"))}</p>`;
    pane.innerHTML = await paneHTML();
    const p = DX.page(UI.pid); const rb = $1('[data-act="dxh-restore"]', box);
    if (rb) { rb.disabled = !UI.sel || !p || p.locked || !!p.deletedAt || UI.rows[0] && UI.rows[0].id === UI.sel && UI.rows[0].body === p.body; rb.textContent = UI.confirm ? IT("hist.confirm", "Confirm restore") : IT("hist.restore", "Restore this version"); }
  }
  /** Open a page's version history: record the current text as a version first, then list the versions (local and synced) with the newest selected. @param {string} pid */
  async function open(pid) {
    const p = DX.page(pid); if (!p) return;
    await record(pid, null); // the current text is a version too
    UI.pid = pid; UI.rows = await list(pid); UI.sel = UI.rows[0] ? UI.rows[0].id : null; UI.mode = "prev"; UI.confirm = false;
    openModal(`<div class="dxh"><h2>${esc(IT("hist.titleOf", "Version history: {title}", { title: DX.titleOf(p) }))}</h2>
      <p class="sub">${esc(IT("hist.sub", "Saved automatically as you edit (at most one version every few minutes, and when you leave the page). Restoring keeps every version."))}</p>
      <div class="dxh-grid"><nav class="dxh-list" aria-label="${esc(IT("hist.versions", "Versions"))}"></nav><section class="dxh-main"><div class="seg dxh-mode" role="group"><button type="button" class="${UI.mode === "prev" ? "on" : ""}" data-act="dxh-mode" data-v="prev">${esc(IT("hist.modePrev", "Changes in this version"))}</button><button type="button" data-act="dxh-mode" data-v="now">${esc(IT("hist.modeNow", "Compared with now"))}</button></div><div class="dxh-diff" aria-live="polite"></div></section></div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button><button type="button" class="btn primary" data-act="dxh-restore">${esc(IT("hist.restore", "Restore this version"))}</button></div></div>`);
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("dxh-modal");
    await draw();
  }
  ACT["dxh-open"] = (el, e, c) => { const pid = (c && c.v) || DX.pageIdNow(); closeModal(); open(pid); };
  ACT["dxh-pick"] = (el, e, c) => { UI.sel = c.v; UI.confirm = false; draw(); };
  ACT["dxh-mode"] = (el, e, c) => { UI.mode = c.v; $all("#modalWrap .dxh-mode button").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); draw(); };
  ACT["dxh-restore"] = async () => {
    if (!UI.sel) return;
    if (!UI.confirm) { UI.confirm = true; draw(); return; }
    UI.confirm = false; const ok = await restore(UI.pid, UI.sel);
    if (ok) { toast(IT("hist.restored", "Restored the version. The text before it is kept in the history.")); UI.rows = await list(UI.pid); UI.sel = UI.rows[0] && UI.rows[0].id; draw(); }
  };

  addStyle(`
  .modal.dxh-modal{max-width:min(980px,96vw);width:96vw}
  .dxh-grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:12px;min-height:320px;max-height:62vh}
  .dxh-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px;border-right:1px solid var(--line);padding-right:8px}
  .dxh-day{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:8px 0 2px}
  .dxh-v{display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:6px 8px;border-radius:6px}
  .dxh-v:hover{background:var(--surface-2)} .dxh-v.on{background:var(--accent-soft)}
  .dxh-dev{font-size:12px}
  .dxh-main{display:flex;flex-direction:column;gap:8px;min-width:0}
  .dxh-diff{overflow:auto;min-width:0;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--surface)}
  .dxh-blk{padding:2px 8px;border-left:3px solid transparent;margin:2px 0;border-radius:3px;overflow-x:auto}
  .dxh-blk>*:first-child{margin-top:0}.dxh-blk>*:last-child{margin-bottom:0}
  .dxh-same{color:var(--muted)}
  .dxh-add{background:color-mix(in srgb,var(--ok) 14%,transparent);border-left-color:var(--ok)}
  .dxh-del{background:color-mix(in srgb,var(--p1) 12%,transparent);border-left-color:var(--p1);text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--p1) 60%,transparent)}
  .dxh-tag{font-size:11px;text-transform:uppercase;color:var(--muted)}
  .dxh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .dxh-sum{margin:0 0 6px;font-size:12px}
  @media (max-width:640px){.dxh-grid{grid-template-columns:minmax(0,1fr);max-height:none}.dxh-list{border-right:0;border-bottom:1px solid var(--line);max-height:180px;padding:0 0 6px}}
  `);
  Object.assign(W, { open, diff, blocks });
})();
