"use strict";
/* Trellis: tag groups where a task takes one tag of the group (docs/benchmarks/GAPS-INDUSTRY.md row T34).
 *
 * What it is: a tag's details dialog gains the switch "A task takes only one tag of this group". It is stored on the
 * tag as the new field `one` of settings.tagMeta[tag]. The group's tags are the tags nested under it, either by the
 * "Nest under" choice (tagMeta[child].parent) or by a path name ("size/small" under "size"); the group tag itself is
 * not one of them. When a task gains a tag of such a group, the other tags of that group are taken off it, so the
 * newest choice wins. Only changes made on this device count (not sync, load, restore, import or migration), and
 * tags a task merely inherits from its project or area are not touched.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * Store "change" listener, a MODAL_AFTER entry (the switch) and the action pltg-one.
 * API: Plane.tagGroupOf(tag, meta) → the group tag that tag belongs to and that is marked `one`, or "";
 * Plane.oneOfGroup(before, after, meta) → the tag list after the rule (before: the tags the task had, or null for a
 * new task); Plane.tagGroupChange(changeSet), the listener, for tests.
 * Tests: test/industry-gaps.smoke.js (IG-35), test/industry-gaps.test.js (IGU-30).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.tg."), P = Plane;
  const metaNow = () => OrgWs._h.tagMeta(); // js/projects/tags.js (start-up): settings.tagMeta, {} when unset
  /** The exclusive group a tag belongs to: its "Nest under" parent, else the nearest path prefix, when that tag is marked `one`. */
  function tagGroupOf(tag, meta) {
    const m = meta || {}, name = String(tag || ""), parent = m[name] && m[name].parent; if (parent && parent !== name && m[parent] && m[parent].one) return parent;
    for (let i = name.lastIndexOf("/"); i > 0; i = name.lastIndexOf("/", i - 1)) { const g = name.slice(0, i); if (m[g] && m[g].one) return g; }
    return "";
  }
  /** A task's tags after the rule: for each exclusive group, when a tag of the group was added, only the one added last stays (the last listed, for a new task); a group nothing was added to is left as it is. */
  function oneOfGroup(before, after, meta) {
    const had = new Set(before || []), list = Array.isArray(after) ? after : [], newest = {};
    list.forEach(t => { const g = tagGroupOf(t, meta); if (g && !had.has(t)) newest[g] = t; });
    return list.filter(t => { const g = tagGroupOf(t, meta); return !g || !(g in newest) || newest[g] === t; });
  }
  /** The Store listener: apply the rule after a change this device made. */
  function tagGroupChange(cs) {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox", "import", "remote", "sync")) return;
    const meta = metaNow(); if (!Object.keys(meta).some(k => meta[k] && meta[k].one)) return;
    cs.ops.forEach(op => { const t = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !t || t.deletedAt || !(t.tags || []).length) return;
      const prev = op.prev ? SafeJSON.or(op.prev, null) : null, want = oneOfGroup(prev && prev.tags, t.tags, meta); if (want.length === t.tags.length) return;
      Promise.resolve().then(() => { const now = S.tasks[t.id]; if (now && !now.deletedAt) updateTask(t.id, { tags: oneOfGroup(prev && prev.tags, now.tags || [], metaNow()) }); }); });
  }
  Object.assign(P, { tagGroupOf, oneOfGroup, tagGroupChange });
  Store.on("change", tagGroupChange);
  MODAL_AFTER.push(() => {
    const f = /** @type {HTMLElement} */ (document.querySelector('#modalWrap form[data-form="ox-tag-details"]')); if (!f || f.querySelector(".pltg-one")) return;
    const tag = f.dataset.v || "", btns = f.querySelector(".row-btns"); if (!tag || !btns) return;
    btns.insertAdjacentHTML("beforebegin", String(html`<label class="switch pltg-one"><input type="checkbox" data-act-change="pltg-one" data-v="${tag}" ${(metaNow()[tag] || {}).one ? "checked" : ""}><span>${T("one", "A task takes only one tag of this group (the tags nested under this one)")}</span></label>`));
  });
  ACT["pltg-one"] = el => { OrgWs._h.setTagMeta(el.dataset.v, { one: !!el.checked }); };
})();
