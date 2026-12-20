/* Fixture for app/test/html-tag.smoke.js (HT-27): js/tasks/template-gallery-categories.js exactly as it was before its
 * markup moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file
 * and requires the same markup. Never loaded by the app. The original header follows. */
/* Template gallery: 45 templates in 11 categories with search, filters and a preview (W10A; prefix w10a, w7u).
 * Loads lazily (lazy, loaded by js/tasks/templates.js Lazy.group("gallery")), not at start-up.
 * ACT handlers: w10a-gal-cat, w7u-gallery, w10a-gal-prev, w7u-gal-use, form:w7u-gal, w7u-gal-copy. Settings written:
 *   templates (not in SYNC_KEYS). Strings: w7u.*.
 * Tests: features.smoke.js, wave10-ai.smoke.js.
 */
"use strict";
(() => {
  if (!W10A.test) return;
  const IT = LXP("w10a.");
  const W = window;
  const cat = settingsCategory;

  /* ======================================================================
     TEMPLATE GALLERY: 45 TEMPLATES IN 11 CATEGORIES, SEARCH, PREVIEW
     ====================================================================== */
  const GAL_CATS = [["work", "Work"], ["personal", "Personal"], ["home", "Home"], ["travel", "Travel"], ["study", "Study"], ["health", "Health"], ["events", "Events"], ["money", "Money"], ["writing", "Writing and content"], ["gtd", "GTD reviews"], ["zettel", "Zettelkasten"]];
  const catLabel = k => { const c = GAL_CATS.find(x => x[0] === k); return c ? IT("cat." + k, c[1]) : k; };
  const BASE_CAT = { "gallery-weekly": "gtd", "gallery-trip": "travel", "gallery-move": "home", "gallery-launch": "work", "gallery-reading": "study" };
  /* The 40 templates themselves: js/tasks/template-gallery-data.js, loaded on first use (wave 13 C moved the data out of start-up). */
  let GAL = null, galP = null;
  /** Load js/tasks/template-gallery-data.js once (the 40 extra templates); a failed load can be retried. */
  const galLoad = () => galP || (galP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/tasks/template-gallery-data.js"; s.onload = () => (GAL ? res(GAL) : rej(new Error("gallery"))); s.onerror = () => { galP = null; rej(new Error("gallery")); }; document.head.appendChild(s); }).then(g => { scheduleRender(); return g; }));
  const D0 = "2000-01-03";
  const addD = (s, n) => (typeof Template !== "undefined" ? Template.pure.addD(s, n) : s);
  const dayOf = d => (typeof Template !== "undefined" && d ? Template.pure.diff(D0, d) : 0);
  const baseGallery = W.W7U && typeof W.W7U.galleryTemplates === "function" ? W.W7U.galleryTemplates : () => [];
  /** The 40 extra templates in the template format, translated (dated ones count from a reference Monday); [] until the data file has loaded, which this starts. */
  function extraTemplates() {
    if (!GAL) { galLoad().catch(() => {}); return []; }
    return GAL.map(([id, catk, name, desc, sections, tasks]) => {
      const dated = tasks.some(x => x[2] != null);
      const secs = sections.map((s, i) => ({ key: "s" + i, name: s }));
      const ts = tasks.map((x, i) => ({ key: "k" + i, parent: null, section: x[0] != null ? "s" + x[0] : null, f: Object.assign({ title: x[1], status: "next" }, x[3] ? { steps: x[3].slice() } : {}, x[2] != null ? { due: addD(D0, x[2]) } : {}) }));
      const dues = ts.map(x => x.f.due).filter(Boolean).sort(); const nm = IT("g." + id, name);
      return { id: "gallery-" + id, gallery: true, cat: catk, kind: "project", name: nm, ref: dated ? { first: dues[0] || D0, lastDue: dues[dues.length - 1] || null } : { first: null, lastDue: null }, project: { name: nm, notes: IT("g." + id + "D", desc), flow: "parallel", tags: [], start: null, due: null, sections: secs }, tasks: ts };
    });
  }
  function allTemplates() { return baseGallery().map(t => Object.assign(t, { cat: BASE_CAT[t.id] || "personal" })).concat(extraTemplates()); }
  W.galleryTemplates = allTemplates; if (W.W7U) W.W7U.galleryTemplates = allTemplates;
  const galById = id => allTemplates().find(t => t.id === id);
  /** A template's size: "{tasks} tasks · {sections} sections". */
  const gSum = t => { const s = typeof Template !== "undefined" ? Template.pure.summary(t) : { tasks: t.tasks.length, sections: 0 }; return LX("w7u.gSum", "{tasks} tasks · {sections} sections", { tasks: s.tasks, sections: s.sections }); };
  const GS = () => (S.ui.w10aGal = S.ui.w10aGal || { q: "", cat: "" });
  const galText = t => [t.name, t.project.notes, catLabel(t.cat), t.project.sections.map(s => s.name).join(" "), t.tasks.map(x => x.f.title).join(" ")].join(" ").toLowerCase();
  const galMatch = (t, st) => (!st.cat || t.cat === st.cat) && (!st.q || st.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => galText(t).includes(w)));
  /** The gallery's search box and category chips (where: page or modal). */
  function toolsHTML(where) {
    const st = GS(); const list = allTemplates();
    return `<div class="w10a-gal-tools"><input type="search" class="ctl w10a-gal-q" data-where="${where}" value="${esc(st.q)}" placeholder="${esc(IT("galSearch", "Search {count} templates", { count: list.length }))}" aria-label="${esc(IT("galSearchL", "Search templates"))}" autocomplete="off">
      <div class="filters w10a-gal-cats" role="group" aria-label="${esc(IT("galCats", "Categories"))}"><button type="button" class="chip btnchip ${st.cat ? "" : "on"}" data-act="w10a-gal-cat" data-v="" data-where="${where}">${esc(IT("galAll", "All"))}</button>${GAL_CATS.map(([k]) => `<button type="button" class="chip btnchip ${st.cat === k ? "on" : ""}" data-act="w10a-gal-cat" data-v="${k}" data-where="${where}">${esc(catLabel(k))} <span class="muted">${list.filter(t => t.cat === k).length}</span></button>`).join("")}</div></div>`;
  }
  const noneHTML = n => `<p class="muted w10a-gal-none" ${n ? "hidden" : ""}>${esc(IT("galNone", "No templates match. Try another word or category."))}</p>`;
  /** The Templates page's gallery section: search, categories and a card per template (Use template, Preview, Save a copy), filtered by the current search. */
  function galleryHTML() {
    const st = GS(); const list = allTemplates(); let shown = 0;
    const cards = list.map(t => { const on = galMatch(t, st); if (on) shown++; return `<div class="card w7u-gal-card" data-gal="${esc(t.id)}" data-cat="${esc(t.cat)}" data-q="${esc(galText(t))}" ${on ? "" : "hidden"}><span class="muted w10a-small w10a-gal-c">${esc(catLabel(t.cat))}</span><b>${esc(t.name)}</b><p class="muted w7u-small">${esc(t.project.notes)}</p><p class="muted w7u-small mono">${esc(gSum(t))}</p>
        <div class="w7u-gal-acts"><button type="button" class="btn sm primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${ic("plus")}${esc(LX("w7u.galUse", "Use template"))}</button><button type="button" class="btn sm" data-act="w10a-gal-prev" data-g="${esc(t.id)}">${ic("note")}${esc(IT("galPreview", "Preview"))}</button><button type="button" class="btn sm" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${ic("copy")}${esc(LX("w7u.galCopy", "Save a copy"))}</button></div></div>`; }).join("");
    return `<section class="w7u-gal w10a-gal" aria-labelledby="w7u-gal-h"><h2 id="w7u-gal-h" class="w7u-gal-h">${esc(LX("w7u.galTitle", "Template gallery"))}</h2><p class="muted w7u-small">${esc(LX("w7u.galSub", "Ready-made projects. Use one as it is, or save a copy to your templates and change it."))}</p>
      ${toolsHTML("page")}<div class="w7u-gal-grid">${cards}</div>${noneHTML(shown)}</section>`;
  }
  W.galleryHTML = galleryHTML;
  // js/tasks/templates.js's body:templates layer (the "gallery" group's stub) adds it to the Templates page.
  function galModalHTML() {
    const st = GS(); const list = allTemplates(); let shown = 0;
    const rows = list.map(t => { const on = galMatch(t, st); if (on) shown++; return `<div class="w10a-gal-row" data-gal="${esc(t.id)}" data-cat="${esc(t.cat)}" data-q="${esc(galText(t))}" ${on ? "" : "hidden"}><button type="button" class="choice" data-act="w7u-gal-use" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="muted">${esc(catLabel(t.cat))} · ${esc(gSum(t))}</span></button><button type="button" class="icon-btn" data-act="w10a-gal-prev" data-g="${esc(t.id)}" aria-label="${esc(IT("galPreviewOf", "Preview {name}", { name: t.name }))}" title="${esc(IT("galPreview", "Preview"))}">${ic("note")}</button></div>`; }).join("");
    return `<h2>${esc(LX("w7u.galTitle", "Template gallery"))}</h2><p class="sub">${esc(LX("w7u.galPick", "Pick a ready-made project."))}</p>${toolsHTML("modal")}<div class="stack w7u-gal-pick">${rows}</div>${noneHTML(shown)}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("w7u.cancel", "Cancel"))}</button></div>`;
  }
  /** Open the gallery dialog (loading the data file first when needed). */
  function galleryModal() { if (!GAL) { galLoad().then(galleryModal, () => { GAL = []; galleryModal(); }); return; } openModal(galModalHTML()); const m = $("#modalWrap .modal"); if (m) m.classList.add("w10a-gal-modal"); }
  W.galleryModal = galleryModal;
  /* filter in place while typing (bodies don't re-render while the user types in #viewBody) */
  function galFilter(root) {
    const st = GS(); let n = 0;
    $$("[data-gal][data-q]", root).forEach(el => { const on = (!st.cat || el.dataset.cat === st.cat) && (!st.q || st.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => el.dataset.q.includes(w))); el.hidden = !on; if (on) n++; });
    const none = $(".w10a-gal-none", root); if (none) none.hidden = n > 0; return n;
  }
  document.addEventListener("input", e => { const el = e.target; if (!el || !el.classList || !el.classList.contains("w10a-gal-q")) return; GS().q = el.value; galFilter(el.closest(".modal") || el.closest(".w10a-gal") || document); });
  ACT["w10a-gal-cat"] = el => {
    GS().cat = el.dataset.v || ""; const root = el.closest(".modal") || el.closest(".w10a-gal") || document;
    $$('[data-act="w10a-gal-cat"]', root).forEach(b => b.classList.toggle("on", (b.dataset.v || "") === GS().cat)); galFilter(root);
  };
  ACT["w7u-gallery"] = () => galleryModal();
  ACT["w10a-gal-prev"] = el => {
    const t = galById(el.dataset.g); if (!t) return; const dated = !!t.ref.first;
    const secs = t.project.sections.concat([{ key: null, name: "" }]);
    const body = secs.map(s => { const ts = t.tasks.filter(x => x.section === s.key); if (!ts.length) return ""; return `${s.name ? `<div class="lbl">${esc(s.name)}</div>` : ""}<ul class="w10a-prev-l">${ts.map(x => `<li>${esc(x.f.title)}${dated && x.f.due ? ` <span class="chip">${esc(IT("galDay", "Day {n}", { n: dayOf(x.f.due) - dayOf(t.ref.first) + 1 }))}</span>` : ""}${(x.f.steps || []).length ? ` <span class="muted w10a-small">${esc(IT("galSteps", "{count, plural, one {# checklist item} other {# checklist items}}", { count: x.f.steps.length }))}</span>` : ""}</li>`).join("")}</ul>`; }).join("");
    openModal(`<h2>${esc(t.name)}</h2><p class="sub">${esc(catLabel(t.cat))} · ${esc(gSum(t))}</p><p class="w10a-small">${esc(t.project.notes)}</p><div class="w10a-prev">${body}</div>${dated ? `<p class="muted w10a-small">${esc(IT("galDated", "Dates are set from the start day you choose."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="w7u-gallery">${esc(IT("galBack", "Back to the gallery"))}</button><button type="button" class="btn" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${esc(LX("w7u.galCopy", "Save a copy"))}</button><button type="button" class="btn primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${esc(LX("w7u.galUse", "Use template"))}</button></div>`);
    const m = $("#modalWrap .modal"); if (m) m.classList.add("w10a-prev-modal");
  };
  ACT["w7u-gal-use"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const dated = !!t.ref.first;
    openModal(`<h2>${esc(LX("w7u.galUseT", "Use “{name}”", { name: t.name }))}</h2><p class="sub">${esc(gSum(t))}</p><form class="stack" data-form="w7u-gal" data-id="${esc(t.id)}" autocomplete="off">
      <label class="lbl">${esc(LX("w7u.galName", "Project name"))}<input class="ctl" name="name" value="${esc(t.name)}" required maxlength="200"></label>
      ${dated ? `<label class="lbl">${esc(LX("w7u.galStart", "Start on"))}<input class="ctl" type="date" name="anchor" value="${esc(today())}" required></label><p class="muted w7u-small">${esc(LX("w7u.galDates", "Due dates keep their spacing from this day."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("w7u.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("w7u.galCreate", "Create project"))}</button></div></form>`);
  };
  ACT["form:w7u-gal"] = f => {
    const t = galById(f.dataset.id); if (!t || typeof W.applyTemplate !== "function") return closeModal();
    const r = W.applyTemplate(t, { name: f.name.value.trim() || t.name, anchor: f.anchor ? f.anchor.value || null : null, kind: "start" }); closeModal();
    toast(LX("w7u.galMade", "Created “{name}” from the gallery", { name: r.project ? r.project.name : t.name }), () => { r.made.forEach(x => purgeTask(x.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); });
    if (r.project) go("project-" + r.project.id);
  };
  ACT["w7u-gal-copy"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const copy = JSON.parse(JSON.stringify(t)); delete copy.gallery; delete copy.cat; copy.id = newId(); copy.createdAt = copy.updatedAt = Date.now();
    setSetting("templates", (S.settings.templates || []).concat([copy]));
    if ($("#modalWrap:not([hidden]) .w10a-prev-modal")) closeModal();
    scheduleRender(); toast(LX("w7u.galCopied", "Saved “{name}” to your templates", { name: t.name }));
  };
  Object.assign(W10A, { allTemplates, galleryHTML, galleryModal, galLoad, setGallery: g => { GAL = Array.isArray(g) ? g : []; }, GAL_CATS });

  addStyle(`
.w10a-gal-tools{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.w10a-gal-q{max-width:420px;width:100%}
.w10a-gal-cats{flex-wrap:wrap}
.w10a-gal-c{text-transform:uppercase;letter-spacing:.04em;font-size:10.5px}
.w10a-gal-row{display:flex;gap:4px;align-items:stretch}.w10a-gal-row .choice{flex:1;min-width:0}
.w10a-gal-modal .w7u-gal-pick{max-height:52vh;overflow:auto}
.w10a-prev{max-height:52vh;overflow:auto}.w10a-prev .lbl{margin-top:8px}
.w10a-prev-l{margin:4px 0 6px;padding-left:20px}.w10a-prev-l li{margin:2px 0;overflow-wrap:anywhere}
`);
})();
