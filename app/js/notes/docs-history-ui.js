/* Version history for document pages, the history browser (prefix dxh, strings dx.hist.*): the dialog listing a page's
 * versions (local and synced) by day, the block diff against the version before, another chosen version or now (rendered
 * or as Markdown, with previous / next change), and Restore with a confirm step. Recording, retention, the synced history and restore itself stay at start-up in js/notes/docs-history.js
 * (DocsHistory / DXH), which loads this file as the Lazy group "history" (Features → Page history, featDocsHistory) on the
 * first DXH.open or ACT dxh-open. Sets DXH.open, DXH.diff and DXH.blocks.
 * Keep and Delete per version: test/wiki-tools.smoke.js (WKT-06). "Line by line" (docs/benchmarks/GAPS-XWIKI.md row 1):
 * each line of the selected version with the version that first had it (DXH.blame; test/wiki-tools.smoke.js WKT-16).
 * Registers: ACT dxh-open, dxh-pick, dxh-mode, dxh-base, dxh-raw, dxh-jump, dxh-restore, dxh-keep, dxh-del, form:dxh-name
 * (a name and a note for a version: DXH.nameVersion; version fields name, note); a style sheet. Lazy (not at start-up).
 * Tests: test/docs-history.smoke.js (DXH-xx), test/slip-box-extras.smoke.js, test/features.smoke.js, test/html-tag.smoke.js (HT-49),
 * test/wiki-tools.smoke.js (WKT-03). */
"use strict";
(() => {
  if (!globalThis.document) return;
  const W = DocsHistory;
  const { IT, $1, $all } = DX;
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const { list, full, record, restore, newest } = W;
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
  const render = md => { try { const h = window.AFE && AFE.renderHTML ? AFE.renderHTML(md) : String(html`<p>${md}</p>`); return window.DOMPurify ? DOMPurify.sanitize(h, { ADD_ATTR: ["referrerpolicy"] }) : h; } catch (e) { return String(html`<p>${md}</p>`); } };
  /** The differences between two versions as a line diff (added and removed lines marked, counts, a title change on top). */
  function diffHTML(a, b, titleA, titleB) {
    const d = diff(a, b); const adds = d.filter(x => x.op === "add").length, dels = d.filter(x => x.op === "del").length;
    const head = titleA !== titleB ? html`<div class="dxh-blk dxh-del"><span class="dxh-tag">${IT("hist.title", "Title")}</span> ${titleA || ""}</div><div class="dxh-blk dxh-add"><span class="dxh-tag">${IT("hist.title", "Title")}</span> ${titleB || ""}</div>` : "";
    const sum = html`<p class="muted dxh-sum">${IT("hist.sum", "{adds, plural, one {# block added} other {# blocks added}}, {dels, plural, one {# removed} other {# removed}}", { adds, dels })}</p>`;
    return String(html`${sum}${head}${d.length ? d.map(x => html`<div class="dxh-blk dxh-${x.op}"${x.op === "same" ? "" : html` data-op="${x.op}"`}>${x.op === "add" ? html`<span class="dxh-sr">${IT("hist.added", "Added")}: </span>` : x.op === "del" ? html`<span class="dxh-sr">${IT("hist.removed", "Removed")}: </span>` : ""}${UI.raw ? html`<pre class="dxh-src">${x.md}</pre>` : raw(render(x.md))}</div>`) : html`<p class="muted">${IT("hist.empty", "Empty page")}</p>`}`);
  }

  /* ---------- UI ---------- */
  const UI = { pid: null, rows: [], sel: null, mode: "prev", base: null, raw: false, at: -1, confirm: false, del: false };
  /** The note under a version in the list (restored from …, before the first edit, …). */
  const labelOf = v => (v.label === "restored" ? IT("hist.restoredFrom", "Restored from {when}", { when: DX.fmtWhenTs(v.from) }) : v.label === "before" ? IT("hist.before", "Before the first edit") : "");
  /** The version list of the history dialog, grouped by day, each with its time, device and label. */
  function listHTML() {
    const me = DX.device().id; let day = "";
    if (!UI.rows.length) return String(html`<p class="muted">${IT("hist.none", "No versions yet. Versions are saved as you edit the page.")}</p>`);
    return String(html`${UI.rows.map((v, i) => {
      const d = new Date(v.at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const dh = d !== day ? html`<div class="dxh-day">${d}</div>` : ""; day = d;
      const t = new Date(v.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      return html`${dh}<button type="button" class="dxh-v ${UI.sel === v.id ? "on" : ""}" data-act="dxh-pick" data-v="${v.id}" aria-pressed="${UI.sel === v.id}"><b>${t}</b>${i === 0 ? html` <span class="chip">${IT("hist.latest", "Latest")}</span>` : ""}${v.keep ? html` <span class="chip dxh-kept">${IT("hist.kept", "Kept")}</span>` : ""}<span class="muted dxh-dev">${v.dev === me ? IT("hist.thisDev", "{name} (this device)", { name: v.devName || "" }) : v.devName || IT("hist.otherDev", "Another device")}${v.remote || v.synced ? " · ☁" : ""}</span>${labelOf(v) ? html`<span class="muted dxh-dev">${labelOf(v)}</span>` : ""}${v.name ? html`<span class="dxh-name">${v.name}</span>` : ""}${v.note ? html`<span class="muted dxh-dev dxh-note">${v.note}</span>` : ""}</button>`;
    })}`);
  }
  /** Which version first had each line of the newest of the given versions (oldest first, each {body, …}): the lines of
   *  one version are matched with the next one's (longest common subsequence); a line that stays keeps its version, a new
   *  or changed line gets the version it appears in. Two very long texts (over four million line pairs) are not matched:
   *  every line then counts as new in the later one. @returns {{t: string, v: object}[]} one entry per line */
  function blame(vs) {
    let cur = [];
    vs.forEach(v => {
      const y = String(v.body || "").replace(/\r\n?/g, "\n").split("\n"), n = cur.length, m = y.length;
      if (!n || n * m > 4e6) { cur = y.map(t => ({ t, v })); return; }
      const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = cur[i].t === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      const out = []; let i = 0, j = 0;
      while (j < m) { if (i < n && cur[i].t === y[j]) { out.push(cur[i]); i++; j++; } else if (i < n && L[i + 1][j] >= L[i][j + 1]) i++; else out.push({ t: y[j++], v }); }
      cur = out;
    });
    return cur;
  }
  /** The "Line by line" pane: the selected version's lines (row i of the list, v with its text), each run of lines
   *  labelled with the day and device of the version that first had them. Only versions whose text is on this device
   *  are counted (a version kept on the sync server alone is skipped, apart from the selected one). */
  async function blameHTML(i, v) {
    const older = []; for (const r of UI.rows.slice(i + 1).reverse()) { if (r.remote) continue; try { const f = await full(UI.pid, r); if (f) older.push(f); } catch (e) { /* a version that cannot be read is skipped */ } }
    const lines = blame(older.concat([v])), day = x => new Date(x.at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    return String(html`<p class="muted dxh-blsub">${IT("hist.blameSub", "Each line with the version that first had it. Versions kept only on the sync server are not counted.")}</p><div class="dxh-blame">${lines.map((l, k) => { const first = !k || lines[k - 1].v !== l.v;
      return html`<div class="dxh-bl ${first ? "dxh-bl1" : ""}"><span class="dxh-bw" title="${new Date(l.v.at).toLocaleString()}">${first ? day(l.v) + " · " + (l.v.name || l.v.devName || IT("hist.thisDev", "This device")) : ""}</span><span class="dxh-bt">${l.t}</span></div>`; })}</div>`);
  }
  W.blame = blame;
  /** When the versions are compared ("pick"), a list of the other versions to compare the selected one with. */
  function baseHTML() {
    const others = UI.rows.filter(r => r.id !== UI.sel);
    if (UI.mode !== "pick" || !others.length) return "";
    const fmt = v => new Date(v.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    return String(html`<label class="dxh-base">${IT("hist.base", "Compare with")} <select class="ctl" data-act-change="dxh-base">${others.map(v => html`<option value="${v.id}" ${v.id === UI.base ? "selected" : ""}>${fmt(v)}</option>`)}</select></label>`);
  }
  /** The selected version's pane: Restore, and its changes against the version before it, another version (older one
   *  first) or the text now. */
  async function paneHTML() {
    const i = UI.rows.findIndex(r => r.id === UI.sel); if (i < 0) return "";
    let v, base; try { v = await full(UI.pid, UI.rows[i]); } catch (e) { return String(html`<p class="afa-err" role="alert">${e.message}</p>`); }
    const p = DX.page(UI.pid) || {};
    if (UI.mode === "blame") return blameHTML(i, v);
    if (UI.mode === "pick") {
      if (!UI.rows.some(r => r.id === UI.base && r.id !== UI.sel)) UI.base = (UI.rows[i + 1] || UI.rows[i - 1] || {}).id || null;
      const j = UI.rows.findIndex(r => r.id === UI.base); let o = null; try { o = j >= 0 ? await full(UI.pid, UI.rows[j]) : null; } catch (e) { o = null; }
      const [older, newer] = j > i ? [o, v] : [v, o]; // the list is newest first
      return baseHTML() + diffHTML(older ? older.body : "", newer ? newer.body : "", older ? older.title : "", newer ? newer.title : "");
    }
    if (UI.mode === "now") base = { title: v.title, body: v.body, to: { title: p.title || "", body: p.body || "" } };
    else { let pv = null; try { pv = UI.rows[i + 1] ? await full(UI.pid, UI.rows[i + 1]) : null; } catch (e) { pv = null; } base = { title: pv ? pv.title : "", body: pv ? pv.body : "", to: v }; }
    return diffHTML(base.body, base.to.body, base.title, base.to.title);
  }
  /** Redraw the history dialog's list and the selected version's pane. */
  async function draw() {
    const box = $1("#modalWrap .dxh"); if (!box) return;
    $1(".dxh-list", box).innerHTML = listHTML();
    const pane = $1(".dxh-diff", box); pane.innerHTML = String(html`<p class="muted">${IT("hist.loading", "Loading…")}</p>`);
    pane.innerHTML = await paneHTML(); UI.at = -1;
    const p = DX.page(UI.pid); const rb = $1('[data-act="dxh-restore"]', box);
    const v = UI.rows.find(r => r.id === UI.sel), kb = $1('[data-act="dxh-keep"]', box), db = $1('[data-act="dxh-del"]', box);
    const last = v && !v.remote && (await newest(UI.pid) || {}).id === v.id; // the newest version on this device is the one edits go into
    const nf = $1('form[data-form="dxh-name"]', box); // the name and note of the selected version (row D5 of docs/benchmarks/GAPS-INDUSTRY.md)
    if (nf) { nf.name.value = (v && v.name) || ""; nf.note.value = (v && v.note) || ""; [...nf.elements].forEach(x => { x.disabled = !v || !!v.remote; }); }
    if (kb) { kb.disabled = !v || !!v.remote; kb.textContent = v && v.keep ? IT("hist.unkeep", "Don't keep") : IT("hist.keep", "Keep this version"); }
    if (db) { db.disabled = !v || !!v.remote || last; db.textContent = UI.del ? IT("hist.delConfirm", "Confirm delete") : IT("hist.del", "Delete this version"); }
    if (rb) { rb.disabled = !UI.sel || !p || p.locked || !!p.deletedAt || UI.rows[0] && UI.rows[0].id === UI.sel && UI.rows[0].body === p.body; rb.textContent = UI.confirm ? IT("hist.confirm", "Confirm restore") : IT("hist.restore", "Restore this version"); }
  }
  /** Open a page's version history: record the current text as a version first, then list the versions (local and synced) with the newest selected. @param {string} pid */
  async function open(pid) {
    const p = DX.page(pid); if (!p) return;
    await record(pid, null); // the current text is a version too
    UI.pid = pid; UI.rows = await list(pid); UI.sel = UI.rows[0] ? UI.rows[0].id : null; UI.mode = "prev"; UI.confirm = UI.del = false;
    openModal(String(html`<div class="dxh"><h2>${IT("hist.titleOf", "Version history: {title}", { title: DX.titleOf(p) })}</h2>
      <p class="sub">${IT("hist.sub", "Saved automatically as you edit (at most one version every few minutes, and when you leave the page). Restoring keeps every version.")}</p>
      <div class="dxh-grid"><nav class="dxh-list" aria-label="${IT("hist.versions", "Versions")}"></nav><section class="dxh-main"><div class="seg dxh-mode" role="group"><button type="button" class="${UI.mode === "prev" ? "on" : ""}" data-act="dxh-mode" data-v="prev">${IT("hist.modePrev", "Changes in this version")}</button><button type="button" data-act="dxh-mode" data-v="now">${IT("hist.modeNow", "Compared with now")}</button><button type="button" data-act="dxh-mode" data-v="pick">${IT("hist.modePick", "Compared with another version")}</button><button type="button" data-act="dxh-mode" data-v="blame">${IT("hist.modeBlame", "Line by line")}</button></div><div class="dxh-tools"><label class="switch"><input type="checkbox" data-act-change="dxh-raw"><span>${IT("hist.raw", "Show the Markdown")}</span></label><button type="button" class="btn sm" data-act="dxh-jump" data-v="-1">${IT("hist.prevChange", "Previous change")}</button><button type="button" class="btn sm" data-act="dxh-jump" data-v="1">${IT("hist.nextChange", "Next change")}</button></div><div class="dxh-diff" aria-live="polite"></div></section></div>
      <form data-form="dxh-name" class="hstack dxh-nameform"><input class="ctl" name="name" maxlength="80" placeholder="${IT("hist.namePh", "Name this version")}" aria-label="${IT("hist.namePh", "Name this version")}"><input class="ctl dxh-noteinp" name="note" maxlength="300" placeholder="${IT("hist.notePh", "What changed (optional)")}" aria-label="${IT("hist.notePh", "What changed (optional)")}"><button class="btn">${IT("hist.nameSave", "Save name")}</button></form>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("close", "Close")}</button><button type="button" class="btn" data-act="dxh-keep"></button><button type="button" class="btn danger" data-act="dxh-del">${IT("hist.del", "Delete this version")}</button><button type="button" class="btn primary" data-act="dxh-restore">${IT("hist.restore", "Restore this version")}</button></div></div>`));
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("dxh-modal");
    await draw();
  }
  ACT["dxh-open"] = (el, e, c) => { const pid = (c && c.v) || DX.pageIdNow(); closeModal(); open(pid); };
  ACT["dxh-pick"] = (el, e, c) => { UI.sel = c.v; UI.confirm = UI.del = false; draw(); };
  ACT["dxh-mode"] = (el, e, c) => { UI.mode = c.v; $all("#modalWrap .dxh-mode button").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); draw(); };
  ACT["dxh-base"] = el => { UI.base = el.value; draw(); };
  ACT["dxh-raw"] = el => { UI.raw = !!el.checked; draw(); };
  /** Previous / next change: the changed blocks (added or removed, runs of them counted once) in turn, scrolled into view and marked. */
  ACT["dxh-jump"] = (el, e, c) => {
    const all = $all("#modalWrap .dxh-diff [data-op]").filter(b => !(b.previousElementSibling && b.previousElementSibling.dataset.op)); if (!all.length) return;
    UI.at = UI.at < 0 ? (+c.v > 0 ? 0 : all.length - 1) : (UI.at + +c.v + all.length) % all.length;
    all.forEach((b, k) => b.classList.toggle("dxh-at", k === UI.at)); all[UI.at].scrollIntoView({ block: "center" });
  };
  /* Keep: a kept version is never thinned out by the retention rules (js/notes/docs-history.js prune). Delete (pressed twice):
     the version goes from this device and, when it was synced, from the page's synced history. Versions only on the server
     and the newest one on this device (which edits go into) are left alone. */
  ACT["dxh-keep"] = async () => {
    const v = UI.rows.find(r => r.id === UI.sel); if (!v || v.remote) return;
    const full = await W.get(v.id); if (!full) return;
    if (v.keep) delete full.keep; else full.keep = true;
    const n = await newest(UI.pid); if (n && n.id === v.id) { if (full.keep) n.keep = true; else delete n.keep; } // the cached newest version is written back as edits arrive
    await W.put(full); UI.rows = await list(UI.pid); draw();
  };
  /** Set or clear a version's name and note. A named version is closed (later edits start a new version) and kept. @param {any} v a version record @param {string} name @param {string} note */
  function nameVersion(v, name, note) {
    const n = String(name || "").replace(/\s+/g, " ").trim().slice(0, 80), t = String(note || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (n) { v.name = n; v.keep = true; v.closed = true; } else delete v.name;
    if (t) { v.note = t; v.closed = true; } else delete v.note;
    return v;
  }
  W.nameVersion = nameVersion;
  /* A name and a note for the selected version, kept with it on this device (not in the synced history). */
  ACT["form:dxh-name"] = async f => {
    const v = UI.rows.find(r => r.id === UI.sel); if (!v || v.remote) return;
    const full = await W.get(v.id); if (!full) return;
    nameVersion(full, f.name.value, f.note.value);
    const n = await newest(UI.pid); if (n && n.id === v.id) nameVersion(n, f.name.value, f.note.value); // the cached newest version is written back as edits arrive
    await W.put(full); UI.rows = await list(UI.pid); draw();
  };
  ACT["dxh-del"] = async () => {
    const v = UI.rows.find(r => r.id === UI.sel); if (!v || v.remote) return;
    if (!UI.del) { UI.del = true; draw(); return; }
    UI.del = false; await W.del([v.id]);
    const p = DX.page(UI.pid); if (p && Array.isArray(p.hist) && p.hist.some(h => h && h.id === v.id)) DX.AFP().update(UI.pid, { hist: p.hist.filter(h => !h || h.id !== v.id) });
    toast(IT("hist.deleted", "Deleted the version."));
    const i = UI.rows.findIndex(r => r.id === v.id); UI.rows = await list(UI.pid); UI.sel = (UI.rows[i] || UI.rows[i - 1] || {}).id || null; draw();
  };
  ACT["dxh-restore"] = async () => {
    if (!UI.sel) return;
    if (!UI.confirm) { UI.confirm = true; draw(); return; }
    UI.confirm = false; const ok = await restore(UI.pid, UI.sel);
    if (ok) { toast(IT("hist.restored", "Restored the version. The text before it is kept in the history.")); UI.rows = await list(UI.pid); UI.sel = UI.rows[0] && UI.rows[0].id; draw(); }
  };

  addStyle(`.dxh-blame{font:12px/1.5 var(--mono,ui-monospace,monospace);overflow:auto}.dxh-bl{display:grid;grid-template-columns:minmax(120px,26%) 1fr;gap:10px}.dxh-bl1{border-top:1px solid var(--line)}
  .dxh-bw{color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--font,inherit)}.dxh-bt{white-space:pre-wrap;overflow-wrap:anywhere;min-height:1.5em}
  
  .modal.dxh-modal{max-width:min(980px,96vw);width:96vw}
  .dxh-grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:12px;min-height:320px;max-height:62vh}
  .dxh-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px;border-right:1px solid var(--line);padding-right:8px}
  .dxh-day{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:8px 0 2px}
  .dxh-v{display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:6px 8px;border-radius:6px}
  .dxh-v:hover{background:var(--surface-2)} .dxh-v.on{background:var(--accent-soft)}
  .dxh-dev{font-size:12px}.dxh-name{display:block;font-weight:600}.dxh-nameform{margin-block:8px;flex-wrap:wrap}.dxh-nameform .ctl{flex:1;min-inline-size:140px}.dxh-nameform .dxh-noteinp{flex:2}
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
  .dxh-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .dxh-base{display:flex;align-items:center;gap:6px;margin:0 0 6px;font-size:13px}.dxh-base .ctl{width:auto}
  .dxh-src{margin:0;white-space:pre-wrap;font-size:12.5px;background:none;padding:0}
  .dxh-at{outline:2px solid var(--accent);outline-offset:1px}
  @media (max-width:640px){.dxh-grid{grid-template-columns:minmax(0,1fr);max-height:none}.dxh-list{border-right:0;border-bottom:1px solid var(--line);max-height:180px;padding:0 0 6px}}
  `);
  Object.assign(W, { open, diff, blocks });
})();
