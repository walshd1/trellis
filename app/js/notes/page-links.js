"use strict";
/* Trellis: unlinked mentions, merge and random page for ordinary pages (docs/benchmarks/GAPS-INDUSTRY.md row D18).
 * The slip box has all three for its notes (js/notes/zettel.js); this file gives them to every other page.
 *
 * Unlinked mentions: under a page, the other pages whose text names it (its title or an alias, three characters or
 *   more, whole words, any letter case) without linking to it, each with the words around the mention and a "Link"
 *   button, which turns the first mention into [[page:<id>|<the words as written>]]. Code, existing links, HTML tags and
 *   heading lines are never searched or changed; locked pages are listed but have no Link button.
 * Merge: Page More → "Merge into…" picks another page; after a confirmation this page's text is added at the end of
 *   that page under a heading with this page's title, its sub-pages move there, every link to it (by id, title or
 *   alias, in pages and in task notes) points at the other page, and this page goes to the Trash (so it can be restored;
 *   the links stay with the other page).
 * Random: "Open a random page" in Page More and in the command palette opens any other ordinary page.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * API: AFP.links = {unlinked(pid), linkMention(srcId, targetId), merge(srcId, targetId), random(exceptId), mapPlain(body, fn)}.
 * Actions: pgl-link, pgl-merge, pgl-merge-do, pgl-random. Strings: pgl.* (lazy), zk.unlinked, zk.link.
 * Tests: test/industry-gaps.smoke.js (IG-61), test/industry-gaps.test.js (IGU-52).
 */
(function () {
  const T = LXP("pgl."), E = esc;
  const SKIP = /```[\s\S]*?```|`[^`\n]*`|\[\[[^\]\n]{0,1000}\]\]|!?\[[^\]\n]{0,1000}\]\([^)\n]*\)|<[^<>\n]+>|^#{1,6} .*$/gm;
  /** A body with fn applied to each run of plain text: fenced and inline code, wiki and Markdown links, HTML tags and heading lines pass through unchanged. */
  function mapPlain(body, fn) {
    const s = String(body || ""); let out = "", last = 0;
    for (const m of s.matchAll(SKIP)) { out += fn(s.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
    return out + fn(s.slice(last));
  }
  /** A slip-box note (it has the slip box's own tools) or a whiteboard page: not an "ordinary page" here. */
  const special = p => !!(p.zk && p.zk.id && !p.zk.box) || p.mode === "edgeless";
  const usable = p => !!p && !p.deletedAt && !special(p);
  /** The names a page answers to (title and aliases) that are long enough to search for, longest first. */
  const namesOf = p => [AFP.titleOf(p)].concat(p.zk && Array.isArray(p.zk.aliases) ? p.zk.aliases : []).map(n => String(n || "").trim()).filter(n => n.length >= 3).sort((a, b) => b.length - a.length);
  /** Matches one of the names as whole words, any case (null: no name to search for). */
  const mentionRe = names => (names.length ? new RegExp("(?<![\\p{L}\\p{N}_])(?:" + names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\p{L}\\p{N}_])", "iu") : null);
  /** Whether page q's text holds a wiki link that leads to page p (by id, title or alias). */
  const linksTo = (q, p) => [...String(q.body || "").matchAll(/\[\[(?<!\[\[[^\]\n]*?\[\[)([^\]\n]+)\]\]/g)].some(m => NoteTemplates.resolve(m[1], q.id).p === p);
  /** The ordinary pages that name a page in plain text without linking to it. @returns {{p: object, ctx: string}[]} at most 50 */
  function unlinked(pid) {
    const t = AFP.get(pid); if (!usable(t)) return []; const names = namesOf(t), re = mentionRe(names); if (!re) return [];
    const low = names.map(n => n.toLowerCase()), out = [];
    for (const q of AFP.pages()) {
      if (out.length >= 50) break; const body = String(q.body || ""), lb = body.toLowerCase();
      if (q === t || q.deletedAt || q.mode === "edgeless" || !low.some(n => lb.includes(n)) || linksTo(q, t)) continue;
      let ctx = ""; mapPlain(body, s => { const m = ctx ? null : re.exec(s); if (m) { const a = Math.max(s.lastIndexOf("\n", m.index) + 1, m.index - 60), nl = s.indexOf("\n", m.index); ctx = s.slice(a, Math.min(nl < 0 ? s.length : nl, m.index + m[0].length + 60)).replace(/\s+/g, " ").trim(); } return s; });
      if (ctx) out.push({ p: q, ctx });
    }
    return out;
  }
  /** Turn the first plain mention of the target in a page into a link that keeps the words as written. @returns {boolean} whether a link was made */
  function linkMention(srcId, targetId) {
    const q = AFP.get(srcId), t = AFP.get(targetId); if (!q || q.deletedAt || q.locked || !usable(t)) return false; const re = mentionRe(namesOf(t)); if (!re) return false;
    let done = false; const body = mapPlain(q.body, s => (done ? s : s.replace(re, m => { done = true; return `[[page:${t.id}|${m}]]`; })));
    if (done) AFP.update(srcId, { body }); return done;
  }
  /** A text with every wiki link that leads to page s (seen from page id `from`) pointed at page t; the label or the name written stays as the label. */
  const repoint = (text, from, s, t) => String(text || "").replace(/\[\[(?<!\[\[[^\]\n]*?\[\[)([^\]\n]+)\]\]/g, (all, inner) => {
    if (NoteTemplates.resolve(inner, from).p !== s) return all;
    const bar = inner.indexOf("|"), tgt = bar < 0 ? inner : inner.slice(0, bar), hash = tgt.indexOf("#"), base = hash < 0 ? tgt : tgt.slice(0, hash), label = bar < 0 ? (/^page:/.test(base.trim()) ? "" : base.trim()) : inner.slice(bar + 1);
    return `[[page:${t.id}${hash < 0 ? "" : tgt.slice(hash)}${label ? "|" + label : ""}]]`;
  });
  /** Merge page srcId into page targetId (see the file header). @returns {boolean} false when either page is missing, locked, special or they are the same */
  function merge(srcId, targetId) {
    const s = AFP.get(srcId), t = AFP.get(targetId); if (!usable(s) || !usable(t) || s === t || s.locked || t.locked) return false;
    const sBody = String(s.body || "").trim(), title = AFP.titleOf(s);
    // links first, while the old page still resolves; the pages are read before any is written
    const edits = AFP.pages({ all: true }).filter(q => q !== s && !q.deletedAt && q.body).map(q => [q.id, repoint(q.body, q.id, s, t), q.body]).filter(x => x[1] !== x[2]);
    const tasks = Object.values(S.tasks).filter(k => !k.deletedAt && k.notes).map(k => ({ k, notes: repoint(k.notes, "", s, t) })).filter(x => x.notes !== x.k.notes);
    const moved = sBody ? repoint(sBody, s.id, s, t) : "";
    edits.forEach(x => { if (x[0] !== t.id) AFP.update(x[0], { body: x[1] }); });
    tasks.forEach(x => { x.k.notes = x.notes; saveTask(x.k); });
    const tBody = String((edits.find(x => x[0] === t.id) || [0, t.body || ""])[1]).trimEnd();
    if (AFP._h.descendants(s.id).some(k => k.id === t.id)) AFP.move(t.id, s.parentId || null); // the target sat inside the page that goes away
    AFP._h.children(s.id).filter(k => !k.deletedAt && k.id !== t.id).forEach(k => AFP.move(k.id, t.id));
    AFP.update(t.id, { body: moved ? (tBody ? tBody + "\n\n" : "") + `## ${title}\n\n` + moved : tBody });
    AFP.trash(s.id); return true;
  }
  /** Any other ordinary page, each as likely as the next (null: there is none). */
  function random(exceptId) { const ps = AFP.pages().filter(p => usable(p) && p.id !== exceptId); return ps.length ? ps[Math.floor(Math.random() * ps.length)] : null; }

  AFP.pageExtras.push(p => {
    if (!usable(p)) return ""; const um = unlinked(p.id); if (!um.length) return "";
    return `<section class="afp-back pgl-um"><h3>${E(LX("zk.unlinked", "Unlinked mentions"))} <span class="muted">${um.length}</span></h3>${um.map(u => `<div class="hstack pgl-row"><button type="button" class="afp-kid" data-act="nav" data-route="page-${E(u.p.id)}"><span><b>${E(AFP.titleOf(u.p))}</b> <span class="muted">${E(u.ctx)}</span></span></button>${u.p.locked ? "" : `<button type="button" class="btn sm" data-act="pgl-link" data-v="${E(u.p.id)}" data-to="${E(p.id)}">${E(LX("zk.link", "Link"))}</button>`}</div>`).join("")}</section>`;
  });
  ACT["pgl-link"] = (el, e, c) => { const q = AFP.get(c.v), before = q && q.body; if (!linkMention(c.v, el.dataset.to)) return; toast(T("linked", "Linked the mention in {title}.", { title: AFP.titleOf(q) }), () => { AFP.update(q.id, { body: before }); render(); }); render(); };
  ACT["pgl-merge"] = (el, e, c) => { closeModal(); const s = AFP.get(c.v); if (!s) return;
    AFP._v.pagePicker({ exclude: s.id, title: T("mergeInto", "Merge into…"), done: t => { if (!t) return;
      if (!usable(t) || t.locked || t.id === s.id) { toast(T("cant", "That page cannot take a merge (it is locked, a slip-box note or a whiteboard).")); return; }
      openModal(`<h2>${E(T("mergeAsk", "Merge “{from}” into “{to}”?", { from: AFP.titleOf(s), to: AFP.titleOf(t) }))}</h2><p class="muted">${E(T("mergeSub", "Its text is added at the end of the other page, its sub-pages move there, links to it point there, and it goes to the Trash."))}</p><div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button><button class="btn primary" data-act="pgl-merge-do" data-v="${E(s.id)}" data-to="${E(t.id)}">${E(T("merge", "Merge"))}</button></div>`); } }); };
  ACT["pgl-merge-do"] = (el, e, c) => { closeModal(); const t = AFP.get(el.dataset.to); if (!t || !merge(c.v, t.id)) return; go("page-" + t.id); toast(T("merged", "Merged into {title}. The old page is in the Trash.", { title: AFP.titleOf(t) })); };
  const openRandom = cur => { const p = random(cur); if (p) go("page-" + p.id); else toast(T("none", "There is no other page to open.")); };
  ACT["pgl-random"] = (el, e, c) => { closeModal(); openRandom(c.v); };
  AFP.moreItems.push((p, b) => (usable(p) ? b("pgl-random", "spark", T("random", "Open a random page")) + (p.locked ? "" : b("pgl-merge", "afpage", T("mergeInto", "Merge into…"))) : ""));
  PALETTE_PROVIDERS.push(() => [{ group: "Navigate", label: () => T("random", "Open a random page"), run: () => setTimeout(() => openRandom((/^page-(.+)$/.exec(String(S.route)) || [])[1]), 0) }]);
  addStyle(`.pgl-row{gap:6px;align-items:center}.pgl-row .afp-kid{flex:1;min-width:0;text-align:start}`);
  AFP.links = { unlinked, linkMention, merge, random, mapPlain };
})();
