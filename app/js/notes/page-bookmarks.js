"use strict";
/* Trellis: bookmark a heading or any other block of a page, and keep bookmarks in groups
 * (docs/benchmarks/GAPS-INDUSTRY.md row D19). Favourite pages bookmark a whole page; this bookmarks a place in one.
 *
 * A bookmark is kept on its page, in the new page field `bmarks`: [{id, key, label, group?, at}] (at most MAX a page), so
 * it syncs with the page and goes to the Trash and back with it. The page's text is not changed: `key` names the block
 * by what it is and says ("<tag>|<first 80 characters>|<n>", n counting equal blocks from 0), so a bookmark follows its
 * block when other text is added or removed; when the block itself is rewritten the bookmark stays in the list and
 * says so when opened.
 * Places: the block menu of a block in a page ("Bookmark" / "Remove bookmark", AFE.registerBlockMenu); the list
 * (Page More → "Bookmarks", the command palette's "Bookmarks"): every bookmark of every page by group, then page; a
 * click opens the page at the block and flashes it; each row has its group (a text field with the groups in use) and
 * Remove.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * API: AFP.bookmarks = {MAX, keyOf(blk), find(pid, key), list(), add(pid, key, label), remove(pid, id), setGroup(pid, id, group), jump(pid, id)}.
 * Actions: pgk-open, pgk-go, pgk-del, pgk-group (change). Strings: pgk.* (lazy), ox.bmBtn, ltb.group, afp.remove.
 * Tests: test/industry-gaps.smoke.js (IG-62).
 */
(function () {
  const T = LXP("pgk."), E = esc, MAX = 200;
  const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  /** The top-level blocks of the page body an element sits in, in order. */
  const blocksOf = body => [...body.querySelectorAll(".afp-seg .afe-ed")].flatMap(ed => [...ed.children]);
  const bodyOf = pid => document.querySelector(`.afp-body[data-afp-doc="${CSS.escape(pid)}"]`);
  const raw = blk => blk.tagName.toLowerCase() + "|" + clean(blk.textContent, 80);
  /** The key of a top-level block of a page editor: what it is, how it starts, and which of the equal ones it is. */
  function keyOf(blk) { const body = blk.closest(".afp-body[data-afp-doc]"); if (!body) return ""; const k = raw(blk), same = blocksOf(body).filter(b => raw(b) === k); return k + "|" + Math.max(0, same.indexOf(blk)); }
  /** The block on screen a key names in a page (null: not open, or the block has changed). */
  function find(pid, key) { const body = bodyOf(pid); return (body && blocksOf(body).find(b => keyOf(b) === key)) || null; }
  const marksOf = p => (p && Array.isArray(p.bmarks) ? p.bmarks.filter(b => b && typeof b.id === "string" && typeof b.key === "string") : []);
  /** Every bookmark with its page, by group (none last), then page title, then the order they were made. @returns {{p: object, b: object}[]} */
  function list() {
    const out = AFP.pages({ all: true }).flatMap(p => marksOf(p).map(b => ({ p, b })));
    const g = x => clean(x.b.group, 60);
    return out.sort((x, y) => (Number(!g(x)) - Number(!g(y))) || g(x).localeCompare(g(y)) || AFP.titleOf(x.p).localeCompare(AFP.titleOf(y.p)) || (x.b.at || 0) - (y.b.at || 0));
  }
  /** Bookmark a block of a page (once: a second bookmark of the same block returns the first). @returns {object | null} the bookmark */
  function add(pid, key, label) {
    const p = AFP.get(pid); if (!p || p.deletedAt || !key) return null; const cur = marksOf(p), had = cur.find(b => b.key === key); if (had) return had; if (cur.length >= MAX) return null;
    const b = { id: Math.random().toString(36).slice(2, 10), key: String(key).slice(0, 120), label: clean(label, 80) || AFP.titleOf(p), at: Date.now() };
    AFP.update(pid, { bmarks: cur.concat(b) }); return b;
  }
  /** Remove a bookmark from its page. */
  function remove(pid, id) { const p = AFP.get(pid); if (p) AFP.update(pid, { bmarks: marksOf(p).filter(b => b.id !== id) }); }
  /** Put a bookmark in a group ("" takes it out of its group). */
  function setGroup(pid, id, group) { const p = AFP.get(pid); if (!p) return; const g = clean(group, 60); AFP.update(pid, { bmarks: marksOf(p).map(b => { if (b.id !== id) return b; const n = Object.assign({}, b); if (g) n.group = g; else delete n.group; return n; }) }); }
  /** Open a bookmark's page at its block and flash the block; a notice when the block has changed or is gone. */
  function jump(pid, id) {
    const p = AFP.get(pid), b = marksOf(p).find(x => x.id === id); if (!p || p.deletedAt || !b) return;
    if (String(S.route) !== "page-" + pid) go("page-" + pid);
    const until = Date.now() + 4000;
    (function look() {
      const el = find(pid, b.key);
      if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("afe-flash"); setTimeout(() => el.classList.remove("afe-flash"), 1800); W.at = b.id; return; }
      if (String(S.route) !== "page-" + pid) return; // the reader went elsewhere
      if (Date.now() < until) requestAnimationFrame(look); else toast(T("gone", "That block has changed or is gone."));
    })();
  }
  /** The list dialog. */
  function open() {
    const all = list(), groups = [...new Set(all.map(x => clean(x.b.group, 60)).filter(Boolean))]; let last = null;
    const rows = all.map(x => { const g = clean(x.b.group, 60), head = g !== last ? `<h3 class="pgk-g">${E(g || T("noGroup", "No group"))}</h3>` : ""; last = g;
      return `${head}<div class="hstack pgk-row" data-pgk="${E(x.b.id)}"><button type="button" class="afp-kid" data-act="pgk-go" data-v="${E(x.p.id)}" data-id="${E(x.b.id)}"><span><b>${E(x.b.label)}</b> <span class="muted">${E(AFP.titleOf(x.p))}</span></span></button><input class="ctl pgk-in" list="pgk-groups" value="${E(g)}" placeholder="${E(LX("ltb.group", "Group"))}" aria-label="${E(LX("ltb.group", "Group"))}" data-act-change="pgk-group" data-v="${E(x.p.id)}" data-id="${E(x.b.id)}"><button type="button" class="btn sm" data-act="pgk-del" data-v="${E(x.p.id)}" data-id="${E(x.b.id)}">${E(LX("afp.remove", "Remove"))}</button></div>`; });
    openModal(`<h2>${E(LX("ox.bmBtn", "Bookmarks"))}</h2>${rows.length ? `<div class="stack pgk-list">${rows.join("")}</div><datalist id="pgk-groups">${groups.map(g => `<option value="${E(g)}">`).join("")}</datalist>` : `<p class="muted">${E(T("none", "No bookmarks yet. Open the menu of a block in a page and choose Bookmark."))}</p>`}<div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.close", "Close"))}</button></div>`);
  }
  const W = { MAX, keyOf, find, list, add, remove, setGroup, jump, at: "" };
  ACT["pgk-open"] = () => { closeModal(); open(); };
  ACT["pgk-go"] = (el, e, c) => { closeModal(); jump(c.v, el.dataset.id); };
  ACT["pgk-del"] = (el, e, c) => { remove(c.v, el.dataset.id); open(); };
  // redrawn after the event: replacing the focused field inside its own change event makes the browser fire a second one
  ACT["pgk-group"] = (el, e, c) => { setGroup(c.v, el.dataset.id, el.value); setTimeout(open, 0); };
  AFE.registerBlockMenu((st, blk) => {
    const body = blk.closest(".afp-body[data-afp-doc]"), pid = body ? body.getAttribute("data-afp-doc") || "" : ""; if (!pid || pid.startsWith("t:") || !AFP.get(pid)) return [];
    const key = keyOf(blk), had = marksOf(AFP.get(pid)).find(b => b.key === key);
    return [had ? { icon: "☆", label: T("remove", "Remove bookmark"), run: () => remove(pid, had.id) }
      : { icon: "★", label: T("add", "Bookmark"), run: () => { const b = add(pid, key, blk.textContent); toast(b ? T("added", "Bookmarked “{label}”.", { label: b.label }) : T("full", "This page has no room for another bookmark.")); } }];
  });
  AFP.moreItems.push((p, b) => (p.deletedAt ? "" : b("pgk-open", "star", LX("ox.bmBtn", "Bookmarks"))));
  PALETTE_PROVIDERS.push(() => [{ group: "Navigate", label: () => LX("ox.bmBtn", "Bookmarks"), run: () => setTimeout(open, 0) }]);
  addStyle(`.pgk-row{gap:6px;align-items:center}.pgk-row .afp-kid{flex:1;min-width:0;text-align:start}.pgk-in{width:9em}.pgk-g{margin:10px 0 2px;font-size:.85em;color:var(--muted)}`);
  AFP.bookmarks = W;
})();
