/* Editor fixes and gaps (prefix dxk; FULL-AFFINE 2/24/131, FULL-ANYTYPE 45/65/66/72/73). Clean-room from the auditors' specs.
 * The block editor itself (js/appflowy-editor.js) gained H4–H6 (#### … ######, slash, Turn into), the dots divider (* * *,
 * "*** " shortcut, slash "Dots divider") and Ctrl+Alt+0–9 turn-into (0 text, 1–3 headings, 4 quote, 5 callout, 6 to-do,
 * 7 bullets, 8 numbers, 9 toggle; only when the key is the digit itself, so AltGr layouts keep typing their characters;
 * the keyboard presets never see keys typed in an editor). This module adds, through the editor's registries:
 *  - Copy link to block / page: <app address>?docblock=<blockId>#page-<id> (and #page-<id> for the page). Opening such an
 *    address, here or on another device, opens the page and scrolls to the block (flash); clicking such a link inside the app
 *    does the same without reloading.
 *  - Block selection: Esc in a page's editor selects the block around the caret; ↑ / ↓ move, Shift+↑ / ↓ extend; Ctrl+C /
 *    Ctrl+X copy / cut the blocks as Markdown; Delete / Backspace delete them; Ctrl+D duplicates; Alt+Shift+↑ / ↓ move them;
 *    Enter or Esc goes back to typing; a click anywhere ends it.
 *  - Property block: a line `[[prop:<key>]]` shows a property of the page or task it is in, `[[prop:task:<id>:<key>]]` one of
 *    another task; task properties edit in place (status, dates, priority). Slash item "Property".
 *  - "Links to / links from" panel on every page: pages, tasks, projects and web addresses this page links to, and pages and
 *    tasks linking here.
 * API: DXK = {blockLink(pid, bid), pageLink(pid), sel(), props(kind), test}. Tests: test/docs-editor.smoke.js (DXK-xx). */
"use strict";
const DocsEditor = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {} };

  /* ---------- links to blocks and pages ---------- */
  const appBase = () => { try { const u = new URL(location.href); u.hash = ""; u.search = ""; return u.href.replace(/#$/, ""); } catch (e) { return ""; } };
  const blockLink = (pid, bid) => `${appBase()}?docblock=${encodeURIComponent(bid)}#page-${pid}`;
  const pageLink = pid => `${appBase()}#page-${pid}`;
  AFE.registerBlockLink((st, bid) => { const d = st.wrap && st.wrap.closest && st.wrap.closest("[data-afp-doc]"); const key = d && d.dataset.afpDoc; const u = key && !key.startsWith("t:") ? blockLink(key, bid) : ""; if (u) W.lastLink = u; return u; });
  let pending = null;
  (function take() { try { const u = new URL(location.href); const b = u.searchParams.get("docblock"); const m = /^#page-([A-Za-z0-9_-]+)$/.exec(u.hash); if (!b || !/^[a-z0-9]{4,12}$/.test(b) || !m) return; u.searchParams.delete("docblock"); history.replaceState(null, "", u.href); pending = { pid: m[1], bid: b, until: Date.now() + 30000 }; } catch (e) { /* no URL API */ } })();
  function flashBlock(bid) {
    const el = $1(`#viewBody .afp-seg [data-bid="${CSS.escape(bid)}"]`); if (!el) return false;
    el.scrollIntoView({ block: "center" }); el.classList.add("afe-flash", "dxk-flash"); setTimeout(() => el.classList.remove("afe-flash", "dxk-flash"), 1800); W.flashed = bid; return true;
  }
  AFTER.push(m => { if (!pending || !m || m.kind !== "afp-page" || m.pageId !== pending.pid) return; const b = pending.bid; if (Date.now() > pending.until) { pending = null; return; } setTimeout(() => { if (flashBlock(b)) pending = null; }, 80); });
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (x) { return; }
    const m = /^#page-([A-Za-z0-9_-]+)$/.exec(u.hash); if (!m || u.origin !== location.origin || u.pathname !== location.pathname) return;
    e.preventDefault(); const b = u.searchParams.get("docblock");
    if (b && /^[a-z0-9]{4,12}$/.test(b)) pending = { pid: m[1], bid: b, until: Date.now() + 30000 };
    if (S.route === "page-" + m[1] && b) { pending = null; flashBlock(b); } else go("page-" + m[1]);
  }, true);
  AFP.moreItems.push((p, b) => b("dxk-pagelink", "link", IT("ed.copyPage", "Copy link to page")));
  ACT["dxk-pagelink"] = (el, e, c) => { closeModal(); DX.copy(pageLink(c.v), IT("ed.pageCopied", "Link to page copied")); };

  /* ---------- block selection ---------- */
  const B = { st: null, sel: [], anchor: null };
  const topOf = (st, n) => { let el = n && (n.nodeType === 1 ? n : n.parentElement); while (el && el.parentElement !== st.ed) el = el.parentElement; return el && el.parentElement === st.ed && !el.classList.contains("afe-ui") ? el : null; };
  const blocks = st => [...st.ed.children].filter(x => !x.classList.contains("afe-ui"));
  function paint() { $all(".dxk-bsel").forEach(x => x.classList.remove("dxk-bsel")); B.sel.forEach(x => x.classList.add("dxk-bsel")); }
  function clear(place) {
    const st = B.st, last = B.sel[B.sel.length - 1]; B.st = null; B.sel = []; B.anchor = null; paint();
    if (place && st && last && last.isConnected) { const r = document.createRange(); r.selectNodeContents(last); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); st.ed.focus(); }
  }
  function select(st, list, anchor) { B.st = st; B.sel = list; B.anchor = anchor || list[0]; paint(); try { getSelection().removeAllRanges(); } catch (e) { /* none */ } st.ed.focus({ preventScroll: true }); if (list[list.length - 1]) list[list.length - 1].scrollIntoView({ block: "nearest" }); }
  const mdOf = list => list.map(el => AFE.blockMd(el)).filter(x => x.trim()).join("\n\n");
  function onKey(st, e) {
    if (!st.ed.closest("#viewBody .afp-seg")) return false;
    const k = e.key;
    if (B.st !== st) {
      if (k !== "Escape" || st.menu || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
      const s = getSelection(); const el = s && s.rangeCount ? topOf(st, s.getRangeAt(0).startContainer) : null; if (!el) return false;
      e.preventDefault(); e.stopPropagation(); select(st, [el]); return true;
    }
    const all = blocks(st); const first = B.sel[0], last = B.sel[B.sel.length - 1];
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === "Escape" || k === "Enter") { stop(); clear(true); return true; }
    if ((k === "ArrowUp" || k === "ArrowDown") && e.altKey && e.shiftKey) {
      stop(); if (k === "ArrowUp") { const prev = first.previousElementSibling; if (prev && !prev.classList.contains("afe-ui")) { prev.before(...B.sel); AFE.commit(st); } } else { const next = last.nextElementSibling; if (next && !next.classList.contains("afe-ui")) { next.after(...B.sel); AFE.commit(st); } }
      paint(); return true;
    }
    if (k === "ArrowUp" || k === "ArrowDown") {
      stop(); const d = k === "ArrowUp" ? -1 : 1;
      if (e.shiftKey) { const ai = all.indexOf(B.anchor); const edge = all.indexOf(B.anchor === first ? last : first); let ni = Math.max(0, Math.min(all.length - 1, edge + d)); const [a, b] = ai < ni ? [ai, ni] : [ni, ai]; select(st, all.slice(a, b + 1), B.anchor); }
      else { const i = all.indexOf(d < 0 ? first : last) + d; if (i >= 0 && i < all.length) select(st, [all[i]]); }
      return true;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (k === "c" || k === "C" || k === "x" || k === "X")) {
      stop(); DX.copy(mdOf(B.sel), (k === "x" || k === "X") ? IT("ed.cut", "Blocks cut") : IT("ed.copied", "Blocks copied")); W.lastCopy = mdOf(B.sel);
      if (k === "x" || k === "X") { const next = last.nextElementSibling || first.previousElementSibling; B.sel.forEach(x => x.remove()); AFE.commit(st); if (next && next.isConnected) select(st, [next]); else clear(false); }
      return true;
    }
    if (mod && (k === "d" || k === "D")) { stop(); const copies = B.sel.map(x => { const c = x.cloneNode(true); c.removeAttribute("data-bid"); c.querySelectorAll("[data-bid]").forEach(y => y.removeAttribute("data-bid")); return c; }); last.after(...copies); AFE.commit(st); select(st, copies); return true; }
    if (k === "Delete" || k === "Backspace") { stop(); const next = last.nextElementSibling || first.previousElementSibling; B.sel.forEach(x => x.remove()); AFE.commit(st); if (next && next.isConnected && !next.classList.contains("afe-ui")) select(st, [next]); else clear(false); return true; }
    if (k === "Shift" || k === "Control" || k === "Alt" || k === "Meta" || mod) return true;
    stop(); clear(true); return true; // a typed character ends block selection without replacing anything
  }
  AFE.registerKey(onKey);
  document.addEventListener("mousedown", () => { if (B.st) clear(false); }, true);
  W.sel = () => B.sel.slice();

  /* ---------- property blocks ---------- */
  const PAGE_PROPS = { created: "Created", updated: "Last edited", words: "Words", backlinks: "Linked from", favorite: "Favourite", parent: "Parent page" };
  const TASK_PROPS = { status: "Status", due: "Due", start: "Start", planned: "Planned", priority: "Priority", project: "Project", tags: "Tags", assignee: "Assignee", estimate: "Estimate" };
  const PROP_RE = /^\s*\[\[prop:(?:task:([A-Za-z0-9_-]{1,80}):)?([a-z]+|cf:[A-Za-z0-9_-]{1,60})\]\]\s*$/;
  AFE.registerBlock({ id: "prop", line: PROP_RE, render: (md, mode, m) => { m = m || PROP_RE.exec(md) || []; return `<span class="dxk-prop" data-task="${esc(m[1] || "")}" data-key="${esc(m[2] || "")}" data-mode="${mode}">${esc(m[2] || "")}</span>`; } });
  const label = (k, task) => (k.startsWith("cf:") ? ((task && S.projects[task.projectId] && (S.projects[task.projectId].fields || []).find(f => "cf:" + f.id === k)) || {}).name || k : IT("ed.p." + k, (task ? TASK_PROPS : PAGE_PROPS)[k] || k));
  function valueOf(key, ctx) {
    if (ctx.page) {
      const p = ctx.page; const plain = String(p.body || "").replace(/\[\[[^\]]*\]\]/g, " ");
      if (key === "created") return DX.fmtWhenTs(p.createdAt); if (key === "updated") return DX.fmtWhenTs(p.updatedAt);
      if (key === "words") return String((plain.match(/\S+/g) || []).length); if (key === "favorite") return p.favorite ? "★" : "—";
      if (key === "backlinks") { try { return String(AFP.backlinks(p.id).length); } catch (e) { return "0"; } }
      if (key === "parent") { const q = p.parentId && DX.page(p.parentId); return q ? DX.titleOf(q) : "—"; }
      return "—";
    }
    const t = ctx.task; if (!t) return IT("ed.noTask", "Task not found");
    if (key === "status") { try { return STATUS[t.status] || t.status; } catch (e) { return t.status; } }
    if (key === "project") return (S.projects[t.projectId] || {}).name || "—";
    if (key === "tags") return (t.tags || []).join(", ") || "—";
    if (key === "priority") return t.priority ? "P" + t.priority : "—";
    if (key.startsWith("cf:")) { const f = ((S.projects[t.projectId] || {}).fields || []).find(x => "cf:" + x.id === key); if (!f) return "—"; try { const d = PROP_TYPES[f.type]; const v = AFDB.get(t, f); return d && d.text ? String(d.text(v, f) ?? "") || "—" : String(v ?? "—"); } catch (e) { return "—"; } }
    const v = t[key]; return v == null || v === "" ? "—" : /^(due|start|planned)$/.test(key) ? fmtDate(String(v).slice(0, 10)) : String(v);
  }
  function editHTML(key, t) {
    if (key === "status") return `<select class="ctl sm dxk-pe" data-k="status">${Object.keys(STATUS).map(s => `<option value="${esc(s)}" ${t.status === s ? "selected" : ""}>${esc(STATUS[s])}</option>`).join("")}</select>`;
    if (/^(due|start|planned)$/.test(key)) return `<input type="date" class="ctl sm dxk-pe" data-k="${key}" value="${esc(String(t[key] || "").slice(0, 10))}">`;
    if (key === "priority") return `<select class="ctl sm dxk-pe" data-k="priority">${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${(+t.priority || 0) === n ? "selected" : ""}>${n ? "P" + n : "—"}</option>`).join("")}</select>`;
    return "";
  }
  function fillProps(root) {
    $all(".dxk-prop", root || document).forEach(el => {
      const doc = el.closest("[data-afp-doc]"); const key = el.dataset.key; const docKey = doc ? doc.dataset.afpDoc : "";
      const tid = el.dataset.task || (docKey.startsWith("t:") ? docKey.slice(2) : ""); const task = tid ? S.tasks[tid] : null;
      const ctx = tid ? { task } : { page: DX.page(docKey) };
      const sig = JSON.stringify([key, tid, docKey, task ? [task.status, task.due, task.start, task.planned, task.priority, task.projectId, task.tags, task.cf, task.title] : ctx.page ? [ctx.page.updatedAt, ctx.page.favorite] : 0]);
      if (el.dataset.sig === sig) return; el.dataset.sig = sig;
      const ed = task && !task.deletedAt ? editHTML(key, task) : "";
      el.innerHTML = `<span class="dxk-pl">${esc(label(key, task))}${tid && el.dataset.task ? ` · <a href="#" class="dxk-pt" data-act="open" data-id="${esc(tid)}">${esc(task ? task.title : "?")}</a>` : ""}</span>${ed || `<span class="dxk-pv">${esc(valueOf(key, ctx))}</span>`}`;
    });
  }
  W.fillProps = fillProps;
  AFTER.push(() => setTimeout(() => fillProps(), 0));
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "tasks" || o.coll === "pages")) setTimeout(() => fillProps(), 30); });
  document.addEventListener("change", e => {
    const el = e.target.closest && e.target.closest(".dxk-pe"); if (!el) return;
    const box = el.closest(".dxk-prop"); const doc = box.closest("[data-afp-doc]"); const docKey = doc ? doc.dataset.afpDoc : "";
    const tid = box.dataset.task || (docKey.startsWith("t:") ? docKey.slice(2) : ""); if (!tid || !S.tasks[tid]) return;
    const k = el.dataset.k; const v = k === "priority" ? +el.value : el.value || null;
    updateTask(tid, { [k]: v }); W.edited = (W.edited || 0) + 1;
  }, true);
  function props(kind, pid) {
    if (kind === "page") return Object.keys(PAGE_PROPS).map(k => [k, label(k, null)]);
    const t = S.tasks[pid]; const cf = t && S.projects[t.projectId] ? (S.projects[t.projectId].fields || []).map(f => ["cf:" + f.id, f.name]) : [];
    return Object.keys(TASK_PROPS).map(k => [k, label(k, t)]).concat(cf);
  }
  AFE.registerSlash({ id: "dxk-prop", label: () => IT("ed.prop", "Property"), keywords: "property relation field created edited status due inline", icon: "≡", run: st => {
    const d = st.wrap.closest("[data-afp-doc]"); const key = d ? d.dataset.afpDoc : ""; const isTask = key.startsWith("t:");
    W.propSt = st;
    openModal(`<h2>${esc(IT("ed.propTitle", "Show a property"))}</h2><p class="sub">${esc(isTask ? IT("ed.propTask", "A property of this task, shown and edited in the text.") : IT("ed.propPage", "A property of this page, kept up to date in the text."))}</p><div class="stack afp-menu">${props(isTask ? "task" : "page", key.slice(2)).map(([k, l]) => `<button type="button" class="choice afp-mi" data-act="dxk-prop-ins" data-v="${esc(k)}"><b>${esc(l)}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  } });
  ACT["dxk-prop-ins"] = (el, e, c) => { const st = W.propSt; closeModal(); if (st) AFE.insertHTML(st, AFE.mdToHtml(`[[prop:${c.v}]]`)); setTimeout(() => fillProps(), 0); };

  /* ---------- links to / links from ---------- */
  function outgoing(p) {
    const body = String(p.body || ""); const out = []; const seen = new Set();
    const add = (route, label, icon) => { if (seen.has(route)) return; seen.add(route); out.push({ route, label, icon }); };
    body.replace(/\[\[page:([A-Za-z0-9_-]+)[^\]]*\]\]/g, (m, id) => { const q = DX.page(id); if (q && q.id !== p.id && !q.deletedAt) add("page-" + q.id, DX.titleOf(q), ic("afpage")); return m; });
    body.replace(/\[\[view:(project|filter):([A-Za-z0-9_-]+):[^\]]*\]\]/g, (m, k, id) => { const o = k === "project" ? S.projects[id] : (S.settings.filters || []).find(f => f.id === id); if (o) add((k === "project" ? "project-" : "filter-") + id, o.name || "", ic(k === "project" ? "folder" : "filter")); return m; });
    body.replace(/(^|[^!])\[\[([^\]|:#\n][^\]|#\n]*)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g, (m, a, t) => { try { const q = window.W11N && W11N.resolve ? W11N.resolve(t.trim(), p.id) : null; if (q && q.id && q.id !== p.id) add("page-" + q.id, DX.titleOf(q), ic("afpage")); } catch (e) { /* no resolver */ } return m; });
    body.replace(/#task-([A-Za-z0-9_-]+)/g, (m, id) => { const t = S.tasks[id]; if (t) add("taskpage-" + t.id, t.title, ic("done")); return m; });
    const web = [...new Set((body.match(/https?:\/\/[^\s)<>"']+/g) || []).map(u => u.replace(/[.,;:!?]+$/, "")))].slice(0, 50);
    return { objs: out, web };
  }
  W.outgoing = outgoing;
  AFP.pageExtras.push(p => {
    if (p.otype) return "";
    const o = outgoing(p); let inc = []; try { inc = AFP.backlinks(p.id); } catch (e) { inc = []; }
    const row = x => `<button type="button" class="afp-kid" data-act="nav" data-route="${esc(x.route)}">${x.icon}<span>${esc(x.label)}</span></button>`;
    const open = !!(S.ui.dxkLinks || {})[p.id];
    return `<details class="dxk-links" ${open ? "open" : ""} data-dxk-links="${esc(p.id)}"><summary>${esc(IT("ed.links", "Links"))} <span class="muted">${esc(IT("ed.linksN", "{out} to · {inc} from", { out: o.objs.length + o.web.length, inc: inc.length }))}</span></summary><div class="dxk-lcols"><section><h4>${esc(IT("ed.linksTo", "Links to"))}</h4>${o.objs.map(row).join("") + o.web.map(u => `<a class="afp-kid dxk-web" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${ic("link")}<span>${esc(u.replace(/^https?:\/\//, ""))}</span></a>`).join("") || `<p class="muted afp-small">${esc(IT("ed.noOut", "This page links to nothing yet."))}</p>`}</section><section><h4>${esc(IT("ed.linksFrom", "Links from"))}</h4>${inc.map(row).join("") || `<p class="muted afp-small">${esc(IT("ed.noIn", "Nothing links here yet."))}</p>`}</section></div></details>`;
  });
  document.addEventListener("toggle", e => { const d = e.target; if (!d || !d.dataset || !d.dataset.dxkLinks) return; (S.ui.dxkLinks = S.ui.dxkLinks || {})[d.dataset.dxkLinks] = d.open; }, true);

  addStyle(`
  .dxk-bsel{background:color-mix(in srgb,var(--accent) 16%,transparent)!important;border-radius:4px;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 35%,transparent)}
  .dxk-flash{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
  .dxk-prop{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:4px 10px;background:var(--surface);flex-wrap:wrap;max-width:100%}
  .dxk-pl{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}.dxk-pv{font-weight:600}.dxk-pe{width:auto;min-width:0}
  .dxk-links{margin-top:18px;border-top:1px solid var(--line);padding-top:8px}.dxk-links summary{cursor:pointer;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
  .dxk-lcols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:6px}.dxk-lcols h4{font-size:12px;margin:4px 0;color:var(--muted)}
  @media (min-width:521px){.afp-afe-doc .dxk-links{padding-left:46px}}
  @media (max-width:520px){.dxk-lcols{grid-template-columns:minmax(0,1fr)}}
  `);
  return Object.assign(W, { blockLink, pageLink, props, flashBlock });
})();
const DXK = DocsEditor;
