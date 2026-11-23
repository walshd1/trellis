/* Template gallery: bundled project templates (W7U.galleryTemplates; w7u). */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const W = W7U;

  /* ======================================================================
     6. TEMPLATE GALLERY (Todoist #147)
     ====================================================================== */
  const D0 = "2000-01-03"; // reference Monday for the relative dates of dated gallery templates
  const dAt = n => (typeof Template !== "undefined" ? Template.pure.addD(D0, n) : D0);
  const G = (k, fb) => IT("g." + k, fb);
  function galleryTemplates() {
    const mk = (id, name, notes, sections, tasks, dated) => {
      const secs = sections.map((s, i) => ({ key: "s" + i, name: s }));
      const ts = tasks.map((x, i) => ({ key: "k" + i, parent: x.parent != null ? "k" + x.parent : null, section: x.sec != null ? "s" + x.sec : null, f: Object.assign({ title: x.title, status: "next" }, x.steps ? { steps: x.steps } : {}, x.notes ? { notes: x.notes } : {}, x.due != null ? { due: dAt(x.due) } : {}, x.rec ? { recurrence: x.rec } : {}, x.est ? { estimate: x.est } : {}) }));
      const dues = ts.map(x => x.f.due).filter(Boolean).sort();
      return { id: "gallery-" + id, gallery: true, kind: "project", name, ref: dated ? { first: D0, lastDue: dues[dues.length - 1] || null } : { first: null, lastDue: null }, project: { name, notes, flow: "parallel", tags: [], start: null, due: null, sections: secs }, tasks: ts };
    };
    return [
      mk("weekly", G("weekly", "Weekly review"), G("weeklyN", "A recurring checklist to get clear, get current and get creative (GTD)."), [G("wClear", "Get clear"), G("wCurrent", "Get current"), G("wCreative", "Get creative")], [
        { title: G("w1", "Collect loose papers and notes"), sec: 0 }, { title: G("w2", "Empty the inbox"), sec: 0, steps: [G("w2a", "Email"), G("w2b", "Messages"), G("w2c", "Notes app")] },
        { title: G("w3", "Review the past week's calendar"), sec: 1 }, { title: G("w4", "Review the coming two weeks"), sec: 1 }, { title: G("w5", "Review the Waiting list"), sec: 1 }, { title: G("w6", "Review each project and its next action"), sec: 1 },
        { title: G("w7", "Review Someday / Maybe"), sec: 2 }, { title: G("w8", "Note new ideas and projects"), sec: 2 },
      ]),
      mk("trip", G("trip", "Trip planning"), G("tripN", "Dates count back from the day you leave, set when you create the project."), [G("tBook", "Book"), G("tPrep", "Prepare"), G("tPack", "Pack")], [
        { title: G("t1", "Book flights or trains"), sec: 0, due: 0 }, { title: G("t2", "Book accommodation"), sec: 0, due: 2 }, { title: G("t3", "Check passport and visas"), sec: 1, due: 3 },
        { title: G("t4", "Arrange travel insurance"), sec: 1, due: 7 }, { title: G("t5", "Plan the itinerary"), sec: 1, due: 10 }, { title: G("t6", "Pack"), sec: 2, due: 20, steps: [G("t6a", "Documents and cards"), G("t6b", "Chargers and adapters"), G("t6c", "Clothes"), G("t6d", "Toiletries and medicine")] },
        { title: G("t7", "Check in online"), sec: 2, due: 20 },
      ], true),
      mk("move", G("move", "Moving house"), G("moveN", "From giving notice to unpacking. Dates follow the start date you choose."), [G("mBefore", "Before the move"), G("mDay", "Moving day"), G("mAfter", "After the move")], [
        { title: G("m1", "Give notice or set the sale date"), sec: 0, due: 0 }, { title: G("m2", "Get quotes from movers"), sec: 0, due: 3 }, { title: G("m3", "Declutter and donate"), sec: 0, due: 10 },
        { title: G("m4", "Order boxes and packing tape"), sec: 0, due: 14 }, { title: G("m5", "Change address"), sec: 0, due: 21, steps: [G("m5a", "Bank"), G("m5b", "Employer"), G("m5c", "Doctor and dentist"), G("m5d", "Post forwarding")] },
        { title: G("m6", "Set up internet and utilities"), sec: 0, due: 24 }, { title: G("m7", "Take meter readings"), sec: 1, due: 30 }, { title: G("m8", "Hand over the keys"), sec: 1, due: 30 },
        { title: G("m9", "Unpack the essentials box"), sec: 2, due: 31 }, { title: G("m10", "Register with local services"), sec: 2, due: 37 },
      ], true),
      mk("launch", G("launch", "Product launch"), G("launchN", "Plan, build, launch and follow up. Dates lead up to launch day."), [G("lPlan", "Plan"), G("lBuild", "Build"), G("lLaunch", "Launch"), G("lFollow", "Follow up")], [
        { title: G("l1", "Define goals and success metrics"), sec: 0, due: 0 }, { title: G("l2", "Pick the launch date and channels"), sec: 0, due: 2 }, { title: G("l3", "Write the announcement"), sec: 1, due: 10 },
        { title: G("l4", "Prepare screenshots and demo"), sec: 1, due: 12 }, { title: G("l5", "Update the website and docs"), sec: 1, due: 14 }, { title: G("l6", "Final checks"), sec: 2, due: 20, steps: [G("l6a", "Pricing and sign-up"), G("l6b", "Support ready"), G("l6c", "Analytics")] },
        { title: G("l7", "Publish and share"), sec: 2, due: 21 }, { title: G("l8", "Collect feedback"), sec: 3, due: 24 }, { title: G("l9", "Review the metrics"), sec: 3, due: 35 },
      ], true),
      mk("reading", G("reading", "Reading list"), G("readingN", "Books to read, in progress and finished. Add one task per book."), [G("rToRead", "To read"), G("rReading", "Reading"), G("rDone", "Finished")], [
        { title: G("r1", "Add the next book you want to read"), sec: 0, notes: G("r1n", "Author, where to get it, who recommended it.") }, { title: G("r2", "Pick a book to start this week"), sec: 1 }, { title: G("r3", "Write a short note on the last book you finished"), sec: 2 },
      ]),
    ];
  }
  W.galleryTemplates = galleryTemplates;
  const galById = id => galleryTemplates().find(t => t.id === id);
  const gSum = t => { const s = typeof Template !== "undefined" ? Template.pure.summary(t) : { tasks: t.tasks.length, sections: 0 }; return IT("gSum", "{tasks} tasks · {sections} sections", { tasks: s.tasks, sections: s.sections }); };
  function galleryHTML() {
    return `<section class="w7u-gal" aria-labelledby="w7u-gal-h"><h2 id="w7u-gal-h" class="w7u-gal-h">${esc(IT("galTitle", "Template gallery"))}</h2><p class="muted w7u-small">${esc(IT("galSub", "Ready-made projects. Use one as it is, or save a copy to your templates and change it."))}</p>
      <div class="w7u-gal-grid">${galleryTemplates().map(t => `<div class="card w7u-gal-card" data-gal="${esc(t.id)}"><b>${esc(t.name)}</b><p class="muted w7u-small">${esc(t.project.notes)}</p><p class="muted w7u-small mono">${esc(gSum(t))}</p>
        <div class="w7u-gal-acts"><button type="button" class="btn sm primary" data-act="w7u-gal-use" data-v="${esc(t.id)}">${ic("plus")}${esc(IT("galUse", "Use template"))}</button><button type="button" class="btn sm" data-act="w7u-gal-copy" data-v="${esc(t.id)}">${ic("copy")}${esc(IT("galCopy", "Save a copy"))}</button></div></div>`).join("")}</div></section>`;
  }
  W.galleryHTML = galleryHTML;
  if (BODY.templates) { const b0 = BODY.templates; BODY.templates = function () { return b0.apply(this, arguments) + galleryHTML(); }; }
  function galleryModal() {
    openModal(`<h2>${esc(IT("galTitle", "Template gallery"))}</h2><p class="sub">${esc(IT("galPick", "Pick a ready-made project."))}</p><div class="stack w7u-gal-pick">${galleryTemplates().map(t => `<button type="button" class="choice" data-act="w7u-gal-use" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><span class="muted">${esc(gSum(t))}</span></button>`).join("")}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  }
  W.galleryModal = galleryModal;
  ACT["w7u-gallery"] = () => galleryModal();
  ACT["w7u-gal-use"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const dated = !!t.ref.first;
    openModal(`<h2>${esc(IT("galUseT", "Use “{name}”", { name: t.name }))}</h2><p class="sub">${esc(gSum(t))}</p><form class="stack" data-form="w7u-gal" data-id="${esc(t.id)}" autocomplete="off">
      <label class="lbl">${esc(IT("galName", "Project name"))}<input class="ctl" name="name" value="${esc(t.name)}" required maxlength="200"></label>
      ${dated ? `<label class="lbl">${esc(IT("galStart", "Start on"))}<input class="ctl" type="date" name="anchor" value="${esc(today())}" required></label><p class="muted w7u-small">${esc(IT("galDates", "Due dates keep their spacing from this day."))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("galCreate", "Create project"))}</button></div></form>`);
  };
  ACT["form:w7u-gal"] = f => {
    const t = galById(f.dataset.id); if (!t || typeof window.applyTemplate !== "function") return closeModal();
    const r = window.applyTemplate(t, { name: f.name.value.trim() || t.name, anchor: f.anchor ? f.anchor.value || null : null, kind: "start" }); closeModal();
    toast(IT("galMade", "Created “{name}” from the gallery", { name: r.project ? r.project.name : t.name }), () => { r.made.forEach(x => purgeTask(x.id)); if (r.project && typeof purgeProject === "function") purgeProject(r.project.id); });
    if (r.project) go("project-" + r.project.id);
  };
  ACT["w7u-gal-copy"] = (el, e, c) => {
    const t = galById(c.v); if (!t) return; const copy = JSON.parse(JSON.stringify(t)); delete copy.gallery; copy.id = newId(); copy.createdAt = copy.updatedAt = Date.now();
    S.settings.templates = (S.settings.templates || []).concat([copy]); saveSettings(); scheduleRender();
    toast(IT("galCopied", "Saved “{name}” to your templates", { name: t.name }));
  };
  // "Template gallery" next to "From template…" in the New project dialog and in the project template picker.
  const np0 = ACT["new-project"];
  if (np0) ACT["new-project"] = function () { const r = np0.apply(this, arguments); try { const b = $1("#modalWrap .tpl-npbtn"); if (b && !b.querySelector(".w7u-galbtn")) b.insertAdjacentHTML("beforeend", ` <button type="button" class="btn sm w7u-galbtn" data-act="w7u-gallery">${ic("copy")}${esc(IT("galTitle", "Template gallery"))}</button>`); } catch (e) {} return r; };
  const tp0 = ACT["tpl-pick"];
  if (tp0) ACT["tpl-pick"] = function (el) { const r = tp0.apply(this, arguments); try { const kind = el && el.dataset ? el.dataset.v || "" : ""; const rb = $1("#modalWrap .row-btns"); if (kind !== "task" && rb && !$1("#modalWrap .w7u-galbtn")) rb.insertAdjacentHTML("afterbegin", `<button type="button" class="btn w7u-galbtn" data-act="w7u-gallery">${esc(IT("galTitle", "Template gallery"))}</button>`); } catch (e) {} return r; };

  addStyle(`
  .w7u-gal{margin-top:18px} .w7u-gal-h{font-size:16px;margin:0 0 2px;font-family:var(--f-display)}
  .w7u-gal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:10px;margin-top:8px}
  .w7u-gal-card{display:flex;flex-direction:column;gap:2px;min-width:0} .w7u-gal-card b{overflow-wrap:anywhere}
  .w7u-gal-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .w7u-gal-pick .choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:start}
  .tpl-npbtn{display:flex;gap:6px;flex-wrap:wrap}
  `);
})();
