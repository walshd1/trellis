/* Item keys as links (docs/benchmarks/GAPS-INDUSTRY.md row T6). An item key (the project identifier and the item number,
 * like WEB-12, in any case) typed in a task's notes or in a comment is drawn as a link that opens that item, and the item
 * it names gets a "Mentioned in" section in its panel listing the tasks that name it. Nothing is stored: links are made when
 * the text is drawn, and mentions are found by reading notes and comments.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages"), which loads when the browser is idle), not at
 * start-up; text drawn before that shows the key as plain text until the next draw.
 * Registers: Pipes "md:html" (js/tasks/markdown-notes.js; the "md:out" sanitizer stages still run after it), a
 * DRAWER_SECTIONS entry (Mentioned in) and a DRAWER_AFTER entry that links the keys in the drawn comments (after
 * js/tasks/comments.js has redrawn them). Sets Plane.linkKeys(html) and Plane.mentionsOf(task). SECURITY: a link is built with DOM calls (textContent, dataset) and only for a key that names an
 * existing task; text inside links, code and form controls is left alone. Strings: plx.kl.* (locales/lazy.json).
 * Tests: test/industry-gaps.smoke.js (IG-06).
 */
"use strict";
(() => {
  const P = Plane;
  const T = LXP("plx.kl.");
  const KEY = /\b([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,7})\b/g; // the shape js/plane/importers.js reads from pull requests
  const keyOf = t => { const p = S.projects[t.projectId]; return p && p.identifier && t.num ? String(p.identifier).toUpperCase() + "-" + t.num : ""; };
  /** Every key named in a text, upper case, numbers without leading zeros. */
  const keysIn = s => { const out = []; let m; KEY.lastIndex = 0; while ((m = KEY.exec(String(s || "")))) out.push(m[1].toUpperCase() + "-" + +m[2]); return out; };
  let idx = null, idxAt = 0;
  /** Key → task id for every numbered task of a project with an identifier; rebuilt at most every two seconds. */
  function index() {
    if (idx && Date.now() - idxAt < 2000) return idx;
    idx = new Map(); idxAt = Date.now(); all().forEach(t => { const k = keyOf(t); if (k) idx.set(k, t.id); });
    return idx;
  }
  /** Make each key that names a task a link to it (data-act="open") in the text under root (an element or a fragment),
   *  leaving links, code and form controls alone. @returns {boolean} whether anything changed */
  function linkIn(root) {
    const ix = index(); if (!ix.size) return false;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    let changed = false;
    nodes.forEach(n => {
      if (n.parentElement && n.parentElement.closest("a,code,pre,button,textarea,select")) return;
      const s = n.nodeValue, frag = document.createDocumentFragment(); let m, last = 0; KEY.lastIndex = 0;
      while ((m = KEY.exec(s))) {
        const id = ix.get(m[1].toUpperCase() + "-" + +m[2]), t = id && S.tasks[id]; if (!t || t.deletedAt) continue;
        const a = document.createElement("a"); a.href = "#"; a.className = "md-link md-key"; a.dataset.act = "open"; a.dataset.id = id; a.title = t.title || ""; a.textContent = m[0];
        frag.append(s.slice(last, m.index), a); last = m.index + m[0].length;
      }
      if (last) { frag.append(s.slice(last)); n.parentNode.replaceChild(frag, n); changed = true; }
    });
    return changed;
  }
  /** Rendered HTML with its item keys made links (linkIn); the same string when there is none. */
  function linkKeys(html) {
    html = String(html == null ? "" : html); KEY.lastIndex = 0; if (!KEY.test(html)) return html;
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    return linkIn(tpl.content) ? tpl.innerHTML : html;
  }
  /** The tasks (not in Trash) whose notes or comments name this task's key; none for a task without a key. */
  function mentionsOf(t) {
    const k = keyOf(t); if (!k) return [];
    const names = s => !!s && String(s).toUpperCase().includes(k.split("-")[0]) && keysIn(s).includes(k);
    return all().filter(o => o.id !== t.id && !o.deletedAt && (names(o.notes) || (o.comments || []).some(c => names(c.text))));
  }
  Object.assign(P, { linkKeys, mentionsOf });
  Pipes.add("md:html", linkKeys);
  DRAWER_AFTER.push((t, dr) => { if (t && dr) dr.querySelectorAll(".cmt-body").forEach(el => { KEY.lastIndex = 0; if (KEY.test(el.textContent)) linkIn(el); }); });
  DRAWER_SECTIONS.push(t => {
    const ms = t.deletedAt ? [] : mentionsOf(t); if (!ms.length) return "";
    return String(HtmlTag.html`<div class="pl-dr plk-dr"><div class="section-t">${T("in", "Mentioned in")}</div><div class="hstack pl-wrap">${ms.slice(0, 30).map(o => HtmlTag.html`<button type="button" class="chip btnchip plk-m" data-act="open" data-id="${o.id}">${keyOf(o) ? HtmlTag.html`<span class="mono">${keyOf(o)}</span> ` : ""}${o.title || T("untitled", "Untitled")}</button>`)}${ms.length > 30 ? HtmlTag.html`<span class="muted pl-small">${T("more", "and {n} more", { n: ms.length - 30 })}</span>` : ""}</div></div>`);
  });
})();
