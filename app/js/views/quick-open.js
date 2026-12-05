/* Quick Open: projects, tags, perspectives (openQuickOpen); Summary smart list (w6u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w6u-qo-go, w6u-qo. Strings: nav.*, plan.*, vx.*.
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const W = W6U;
  const PARKED = new Set(["someday", "waiting"]);

  /* ======================================================================
     6. SUMMARY AS A SMART LIST (TickTick)
     ====================================================================== */
  try { if (typeof SMART_NAV_ALL !== "undefined" && !SMART_NAV_ALL.includes("summary")) { SMART_NAV_ALL.push("summary"); SMART_NAV_DEFAULT.push("summary"); } } catch (e) {}

  /* ======================================================================
     9b. QUICK OPEN: PROJECTS, TAGS AND PERSPECTIVES ONLY (OmniFocus, Ctrl/Cmd+O)
     ====================================================================== */
  const QO = { sel: 0, items: [] };
  /** The perspectives Quick Open lists: [route, string key, fallback name]. */
  const PERSPECTIVES = () => [["inbox", "nav.inbox", "Inbox"], ["projects", "nav.projects", "Projects"], ["contexts", "nav.contexts", "Contexts"], ["forecast", "plan.forecastNav", "Forecast"], ["important", "nav.important", "Flagged"], ["review-home", "nav.review", "Review"], ["next", "nav.next", "Next actions"], ["waiting", "nav.waiting", "Waiting"], ["someday", "nav.someday", "Someday"], ["calendar", "nav.calendar", "Calendar"], ["history", "nav.history", "Completed"], ["summary", "vx.summary", "Summary"]];
  /** Everything Quick Open can jump to: open projects, pages, tags and contexts, and perspectives, as {kind, label, route}. */
  function qoAll() {
    const out = []; const label = (k, fb) => { const v = typeof LX === "function" ? LX(k, fb) : fb; return v === k ? fb : v; };
    activeProjects().filter(p => p.status !== "done" && p.status !== "completed").forEach(p => out.push({ kind: "project", label: p.name, route: "project-" + p.id, hint: PARKED.has(p.status) ? IT("qoParked", "Project · {status}", { status: p.status }) : IT("qoProject", "Project") }));
    (typeof allTags === "function" ? allTags() : []).forEach(tg => out.push({ kind: "tag", label: "#" + tg, route: "tag-" + encodeURIComponent(tg), hint: IT("qoTag", "Tag") }));
    (S.settings.filters || []).forEach(f => out.push({ kind: "perspective", label: f.name, route: "filter-" + f.id, hint: IT("qoPersp", "Perspective") }));
    PERSPECTIVES().forEach(([r, k, fb]) => { if (typeof routeMeta === "function" && !routeMeta(r)) return; out.push({ kind: "perspective", label: label(k, fb), route: r, hint: IT("qoBuiltin", "Built-in perspective") }); });
    if (typeof window.qoExtraItems === "function") try { out.push(...window.qoExtraItems()); } catch (e) {} // pages and more (js/views/palette-pages.js)
    return out;
  }
  /** How well q matches name s: exact 500, then prefix, word start and partial matches, whatever the kind; 0 for no match, 1 for an empty query. */
  function qoScore(q, s) {
    q = String(q || "").toLowerCase().trim(); s = String(s || "").toLowerCase().replace(/^[#@]/, ""); if (!q) return 1;
    if (s === q) return 500; // exact name (wave 7: exact > prefix > word > partial, whatever the type)
    if (s.startsWith(q)) return 400 - s.length / 100; if (s.split(/[\s/-]+/).some(w => w.startsWith(q))) return 300; if (s.includes(q)) return 200;
    let i = 0; for (const ch of s) { if (ch === q[i]) i++; if (i === q.length) return 100; } return 0;
  }
  /** Draw Quick Open's results for what is typed: best match first, kinds in a fixed order, the selection kept in view. */
  function qoRender() {
    const inp = $1("#w6u-qo-q"), box = $1("#w6u-qo-list"); if (!inp || !box) return; const q = inp.value;
    const ord = { project: 0, page: 1, tag: 2, perspective: 3 };
    QO.items = qoAll().map(x => Object.assign(x, { s: qoScore(q, x.label) })).filter(x => x.s > 0).sort((a, b) => (q.trim() ? b.s - a.s : (typeof window.qoRecentRank === "function" ? window.qoRecentRank(a.route) - window.qoRecentRank(b.route) : 0)) || ord[a.kind] - ord[b.kind]).slice(0, q.trim() ? 12 : 30);
    QO.sel = Math.max(0, Math.min(QO.items.length - 1, QO.sel));
    box.innerHTML = QO.items.map((x, i) => `<button type="button" class="w6u-qo-it ${i === QO.sel ? "on" : ""}" role="option" id="w6u-qo-${i}" aria-selected="${i === QO.sel}" data-act="w6u-qo-go" data-v="${i}"><span class="w6u-qo-k">${x.icon || ic(x.kind === "project" ? "folder" : x.kind === "tag" ? "at" : "filter")}</span><span class="w6u-qo-l">${esc(x.label)}</span><span class="muted w6u-qo-h">${esc(x.hint)}</span></button>`).join("") || `<p class="muted">${esc(IT("qoNone", "Nothing matches. Quick Open finds projects, tags and perspectives; use Ctrl+K for commands and tasks."))}</p>`;
    inp.setAttribute("aria-activedescendant", QO.items.length ? "w6u-qo-" + QO.sel : "");
    const on = box.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function qoGo(i) {
    const x = QO.items[i]; if (!x) return; closeModal();
    S.search = ""; go(x.route);
  }
  /** Open Quick Open: a combobox and its result list. */
  function openQuickOpen() {
    QO.sel = 0;
    openModal(`<div class="w6u-qo"><h2 class="w6u-qo-t">${esc(IT("qoTitle", "Quick Open"))}</h2><input id="w6u-qo-q" class="ctl" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="w6u-qo-list" aria-label="${esc(IT("qoAria", "Jump to a project, tag or perspective"))}" placeholder="${esc(IT("qoPh", "Jump to a project, tag or perspective…"))}"><div id="w6u-qo-list" class="w6u-qo-list" role="listbox"></div><p class="muted w6u-small">${esc(IT("qoFoot", "↑ ↓ to choose, Enter to open. Ctrl/Cmd+K opens the command palette."))}</p></div>`);
    qoRender(); setTimeout(() => { const i = $1("#w6u-qo-q"); if (i) i.focus(); }, 0);
  }
  W.openQuickOpen = openQuickOpen; window.openQuickOpen = openQuickOpen;
  ACT["w6u-qo-go"] = (el, e, c) => qoGo(+c.v);
  ACT["w6u-qo"] = () => openQuickOpen();
  document.addEventListener("input", e => { if (e.target && e.target.id === "w6u-qo-q") { QO.sel = 0; qoRender(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "w6u-qo-q") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); QO.sel = Math.max(0, Math.min(QO.items.length - 1, QO.sel + (e.key === "ArrowDown" ? 1 : -1))); qoRender(); }
    else if (e.key === "Enter") { e.preventDefault(); qoGo(QO.sel); }
  });
  window.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== "KeyO") return;
    if (e.target && e.target.isContentEditable) return;
    e.preventDefault(); e.stopImmediatePropagation(); if ($1("#w6u-qo-q")) closeModal(); else openQuickOpen();
  }, true);

  addStyle(`
  .w6u-qo-t{margin:0 0 8px;font-size:16px}
  .w6u-qo-list{display:flex;flex-direction:column;gap:2px;max-height:min(50vh,360px);overflow-y:auto;margin-top:8px}
  .w6u-qo-it{display:flex;align-items:center;gap:8px;padding:7px 9px;border:0;border-radius:8px;background:none;color:var(--fg);text-align:start;font:inherit;cursor:pointer;min-width:0}
  .w6u-qo-it.on,.w6u-qo-it:hover{background:var(--accent-soft)}
  .w6u-qo-l{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .w6u-qo-h{font-size:12px;flex:none}
  `);
})();
