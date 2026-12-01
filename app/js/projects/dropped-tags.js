/* OmniFocus dropped tags (window.tagIsDropped / toggleTagDrop; prefix fd).
 * Loads at start-up (an index.html script).
 * ACT handlers: tag-drop. Registers: AFTER, Pipes: tags:all, contexts:all. Settings written: tagDropped.
 * Tests: fixes-data.smoke.js.
 */
"use strict";
(() => {
  const W = FDX;
  const FD = LXP("fd.");
  const { $1, $all } = W._h;

  /* ======================================================================
     7a. OmniFocus dropped tags
     ====================================================================== */
  const droppedMap = () => S.settings.tagDropped || {};
  /** key: a tag name or "@context"; a dropped context also drops its sub-contexts. */
  const isDroppedKey = key => { const d = droppedMap(); if (key[0] !== "@") return !!d[key]; const parts = key.slice(1).split("/"); for (let i = 1; i <= parts.length; i++) if (d["@" + parts.slice(0, i).join("/")]) return true; return false; };
  window.tagIsDropped = isDroppedKey;
  Pipes.add("tags:all", (r, opts) => (opts && opts.withDropped ? r : r.filter(x => !isDroppedKey(x))));
  Pipes.add("contexts:all", (r, opts) => (opts && opts.withDropped ? r : r.filter(x => !isDroppedKey("@" + x))));
  /** Drop or restore a tag or context (key "@ctx" or "tag"): saves the settings and toasts what changed. */
  function toggleTagDrop(key) {
    const d = Object.assign({}, droppedMap()); const was = !!d[key];
    if (was) delete d[key]; else d[key] = true;
    S.settings.tagDropped = d; saveSettings();
    const label = key[0] === "@" ? key : "#" + key;
    toast(was ? FD("tagActive", "{label} is active again", { label }) : FD("tagDroppedMsg", "{label} is dropped. It leaves the tag pickers, and tasks whose tags are all dropped leave Next, Focus and Today.", { label }), () => toggleTagDrop(key));
  }
  window.toggleTagDrop = toggleTagDrop;
  ACT["tag-drop"] = (el, e, c) => { if (e) e.stopPropagation(); toggleTagDrop(c.v); };
  AFTER.push(meta => {
    if (!meta || meta.kind !== "contexts") return;
    $all("#viewBody .fl-node").forEach(node => {
      const nm = node.querySelector("button.nm[data-v]"); if (!nm || node.querySelector(".fd-tagdrop")) return;
      const v = nm.dataset.v; if (!/^[@#]/.test(v)) return; const key = v[0] === "@" ? v : v.slice(1);
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm fd-tagdrop"; b.dataset.act = "tag-drop"; b.dataset.v = key;
      b.textContent = FD("drop", "Drop"); b.title = FD("dropHint", "Drop: hide it from tag pickers; tasks whose tags are all dropped become unavailable");
      const hold = node.querySelector(".ol-hold"); const sp = node.querySelector(".sp"); if (hold) hold.after(b); else if (sp) sp.after(b); else node.appendChild(b);
    });
    const keys = Object.keys(droppedMap()).sort(); const box = $1("#viewBody .fd-dropped");
    if (!keys.length) { if (box) box.remove(); return; }
    const count = k => all().filter(t => k[0] === "@" ? (t.contexts || []).some(c => c === k.slice(1) || c.startsWith(k.slice(1) + "/")) : (t.tags || []).includes(k)).length;
    const html = `<div class="group fd-dropped"><div class="group-h">${esc(FD("droppedH", "Dropped tags"))}<span class="n">${keys.length}</span></div><div class="list">${keys.map(k => `<div class="fl-node"><span class="nm muted" style="text-decoration:line-through">${esc(k[0] === "@" ? k : "#" + k)}</span><span class="n">${count(k)}</span><span class="sp"></span><button type="button" class="btn sm" data-act="tag-drop" data-v="${esc(k)}">${esc(FD("reactivate", "Make active"))}</button></div>`).join("")}</div></div>`;
    if (box) box.outerHTML = html; else { const vb = $1("#viewBody"); if (vb) vb.insertAdjacentHTML("beforeend", html); }
  });
})();
