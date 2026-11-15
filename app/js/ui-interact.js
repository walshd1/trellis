/* Trellis interactions: quick-add token suggestions, capture Focus star and destination, task context menu
   (right-click / long-press), Ctrl/Cmd and Shift multi-select, clipboard shortcuts and #task-<id> deep links.
   Clean-room implementation of behaviour described in the Mindwtr desktop and mobile docs. */
"use strict";
(() => {
  const IT = (k, fb, v) => { let r = null; try { if (typeof t === "function") r = t(k, v); else if (typeof I18n !== "undefined") r = I18n.t(k, v); } catch (e) {} return r && r !== k ? r : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
  const isTyping = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  const modalOpen = () => { const mw = $("#modalWrap"); return mw && !mw.hidden; };
  const copy = (text, msg) => (typeof copyText === "function" ? copyText(text, msg) : navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast(msg), () => {}));
  const linkFor = id => (typeof taskLink === "function" ? taskLink(id) : `#task-${id}`);

  /* =====================================================================================
     1. Deep links: #task-<id> opens the task drawer over the current (or home) view.
     ===================================================================================== */
  const TASK_RE = /^#?task-([A-Za-z0-9_-]+)$/;
  let pendingTask = null;
  function takeTaskHash() {
    const m = String(location.hash || "").match(TASK_RE); if (!m) return false;
    pendingTask = m[1];
    const back = S.route && !TASK_RE.test(S.route) ? S.route : "";
    try { history.replaceState(null, "", String(location.href).split("#")[0] + (back ? "#" + back : "")); }
    catch (e) { try { location.hash = back; } catch (e2) {} }
    return true;
  }
  function openPending() {
    if (!pendingTask || !S.ready) return;
    const id = pendingTask; pendingTask = null;
    if (S.tasks[id]) openDrawer(id); else toast(IT("interact.linkMissing", "That task isn't in your lists any more."));
  }
  takeTaskHash(); // at load, before main.js reads the hash for its first route
  window.addEventListener("hashchange", () => { if (takeTaskHash()) openPending(); }); // registered before main.js's listener
  AFTER.push(() => openPending());

  /* =====================================================================================
     2. Quick-add token suggestions (per quick-add mode)
     ===================================================================================== */
  const SUGGEST_SEL = '#qa, #flNap, [data-sw], [data-qa-suggest], [data-form="pj-add-row"] input, [data-form="pj-sec-add"] input, .kb-add input, #qaSheet textarea, #captureInput';
  const STATUS_WORDS = { trellis: [["next", "next"], ["waiting", "waiting"], ["someday", "someday"], ["ref", "reference"], ["inbox", "inbox"], ["myday", null]], mindwtr: [["inbox", "inbox"], ["next", "next"], ["waiting", "waiting"], ["someday", "someday"], ["reference", "reference"], ["done", "done"], ["archived", "archived"]] };
  const MW_COMMANDS = [["due:", "Due date"], ["start:", "Start date"], ["review:", "Review date"], ["priority:", "Priority"], ["energy:", "Energy"], ["estimate:", "Time estimate"], ["note:", "Description"], ["link:", "Link"], ["area:", "Area"], ["remind-due:", "Reminder before due"], ["remind-start:", "Reminder before start"]];
  const SPEC = {
    trellis: [{ sig: "w:", kind: "person", fmt: "under" }, { sig: "@", kind: "context", fmt: "dash" }, { sig: "#", kind: "project", fmt: "under" }, { sig: "+", kind: "tag", fmt: "dash" }, { sig: "!", kind: "energy" }, { sig: "/", kind: "status" }],
    mindwtr: [{ sig: "@", kind: "context", fmt: "quote" }, { sig: "#", kind: "tag", fmt: "quote" }, { sig: "+", kind: "project", fmt: "quote" }, { sig: "!", kind: "area", fmt: "quote" }, { sig: "%", kind: "person", fmt: "quote" }, { sig: "/", kind: "command" }],
    vikunja: [{ sig: "*", kind: "tag", fmt: "quote" }, { sig: "+", kind: "project", fmt: "quote" }, { sig: "@", kind: "person", fmt: "under" }, { sig: "!", kind: "priority" }],
    todoist: [{ sig: "#", kind: "project", fmt: "under" }, { sig: "@", kind: "tag", fmt: "dash" }, { sig: "+", kind: "person", fmt: "under" }],
    superprod: [{ sig: "#", kind: "tag", fmt: "dash" }, { sig: "+", kind: "project", fmt: "first" }, { sig: "@", kind: "date" }],
  };
  const KIND_LABEL = { context: ["interact.kind.context", "Context"], tag: ["interact.kind.tag", "Tag"], project: ["interact.kind.project", "Project"], area: ["interact.kind.area", "Area"], person: ["interact.kind.person", "Person"], energy: ["interact.kind.energy", "Energy"], status: ["interact.kind.status", "Status"], command: ["interact.kind.command", "Command"], priority: ["interact.kind.priority", "Priority"], date: ["interact.kind.date", "Date"] };
  const mode = () => (SPEC[S.settings.quickAddMode] ? S.settings.quickAddMode : "trellis");
  function people() { const set = new Map(); (S.settings.people || []).forEach(p => set.set(p.name.toLowerCase(), p.name)); all().forEach(t => { if (t.assignee && !set.has(t.assignee.toLowerCase())) set.set(t.assignee.toLowerCase(), t.assignee); }); return [...set.values()].sort((a, b) => a.localeCompare(b)); }
  /** Candidate list for a token kind: [{name, insert, hint}] where insert is the text after the sigil. */
  function candidates(spec, m) {
    const fmt = n => spec.fmt === "quote" ? (/\s/.test(n) ? `"${n}"` : n) : spec.fmt === "under" ? n.replace(/\s+/g, "_") : spec.fmt === "dash" ? n.replace(/\s+/g, "-") : spec.fmt === "first" ? n.split(/\s+/)[0] : n;
    const named = (list, hint) => list.map(n => ({ name: n, insert: fmt(n), hint }));
    switch (spec.kind) {
      case "context": return named(allContexts(), "");
      case "tag": return named(allTags(), "");
      case "project": return activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ name: p.name, insert: fmt(p.name), hint: (areaById(p.areaId) || {}).name || "" }));
      case "area": return named((S.settings.areas || []).map(a => a.name), "");
      case "person": return named(people(), "");
      case "energy": return [["low", "Low energy"], ["med", "Medium energy"], ["high", "High energy"]].map(([v, h]) => ({ name: v, insert: v, hint: IT("interact.energy." + v, h) }));
      case "priority": return [1, 2, 3, 4, 5].map(v => ({ name: String(v), insert: String(v), hint: typeof prioLabel === "function" ? prioLabel(v) : "" }));
      case "status": return STATUS_WORDS[m === "mindwtr" ? "mindwtr" : "trellis"].map(([w, st]) => ({ name: w, insert: w, hint: st ? STATUS[st] : IT("interact.myDay", "Add to My Day") }));
      case "command": return STATUS_WORDS.mindwtr.map(([w, st]) => ({ name: w, insert: w, hint: STATUS[st] })).concat(MW_COMMANDS.map(([c, h]) => ({ name: c, insert: c, hint: IT("interact.cmd." + c.replace(":", ""), h), keepOpen: true })));
      case "date": return ["today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(w => ({ name: w, insert: w, hint: "" }));
    }
    return [];
  }
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** Find the token being typed at the caret: {spec, start, q} or null. */
  function tokenAt(el, m) {
    const pos = el.selectionStart; if (pos == null || pos !== el.selectionEnd) return null;
    const before = el.value.slice(0, pos);
    const specs = SPEC[m].slice().sort((a, b) => b.sig.length - a.sig.length);
    for (const spec of specs) {
      const s = reEsc(spec.sig);
      let r = spec.fmt === "quote" && before.match(new RegExp(`(^|\\s)${s}"([^"]*)$`));
      if (r) return { spec, start: pos - r[2].length - 1 - spec.sig.length, q: r[2] };
      r = before.match(new RegExp(`(^|\\s)${s}([^\\s"]*)$`));
      if (r) return { spec, start: pos - r[2].length - spec.sig.length, q: r[2] };
    }
    return null;
  }
  function filterCands(list, q) {
    q = q.toLowerCase();
    return list.map((c, idx) => { const n = c.name.toLowerCase(); const i = n.indexOf(q); const score = !q ? 1 : n.startsWith(q) ? 0 : i > 0 && /[\s/_-]/.test(n[i - 1]) ? 1 : i > 0 ? 2 : -1; return { c, score, idx }; })
      .filter(x => x.score >= 0 && !(x.c.keepOpen && x.c.name.toLowerCase() === q)).sort((a, b) => a.score - b.score || (q ? a.c.name.localeCompare(b.c.name) : a.idx - b.idx)).slice(0, 10).map(x => x.c);
  }
  const SG = { el: null, tok: null, items: [], i: 0, dismissed: null };
  let pop = null;
  function popEl() { if (!pop) { pop = document.createElement("div"); pop.id = "qaTokens"; pop.className = "qa-suggest"; pop.setAttribute("role", "listbox"); pop.hidden = true; document.body.appendChild(pop); pop.addEventListener("mousedown", e => { const b = e.target.closest("[data-sg]"); e.preventDefault(); if (b) accept(+b.dataset.sg); }); } return pop; }
  function hideSuggest() { if (pop) pop.hidden = true; if (SG.el) SG.el.removeAttribute("aria-activedescendant"); SG.el = null; SG.tok = null; SG.items = []; }
  function updateSuggest(el) {
    const m = mode(); const tok = tokenAt(el, m);
    if (!tok || (SG.dismissed && SG.dismissed.el === el && SG.dismissed.start === tok.start)) { hideSuggest(); return; }
    const items = filterCands(candidates(tok.spec, m), tok.q);
    if (!items.length) { hideSuggest(); return; }
    const same = SG.el === el && SG.tok && SG.tok.start === tok.start;
    SG.el = el; SG.tok = tok; SG.items = items; SG.i = same ? Math.min(SG.i, items.length - 1) : 0;
    drawSuggest();
  }
  function drawSuggest() {
    const p = popEl(), el = SG.el; const kl = KIND_LABEL[SG.tok.spec.kind] || ["", ""];
    p.innerHTML = `<div class="qs-h">${esc(IT(kl[0], kl[1]))} <span class="mono">${esc(SG.tok.spec.sig)}</span></div>` + SG.items.map((c, i) => `<button type="button" id="qs-${i}" class="qs-i ${i === SG.i ? "on" : ""}" role="option" aria-selected="${i === SG.i}" data-sg="${i}" tabindex="-1"><span class="qs-n">${esc(SG.tok.spec.sig + c.insert)}</span>${c.hint ? `<span class="qs-hint">${esc(c.hint)}</span>` : ""}</button>`).join("");
    p.hidden = false;
    el.setAttribute("aria-activedescendant", "qs-" + SG.i);
    const r = el.getBoundingClientRect(); const w = Math.min(320, Math.max(220, r.width * 0.6), window.innerWidth - 16);
    p.style.width = w + "px";
    p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
    const h = p.offsetHeight; const below = r.bottom + 4;
    p.style.top = (below + h > window.innerHeight - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : below) + "px";
  }
  function accept(i) {
    const el = SG.el, tok = SG.tok, c = SG.items[i]; if (!el || !tok || !c) return;
    const pos = el.selectionStart; const v = el.value; const after = v.slice(pos);
    const token = tok.spec.sig + c.insert; let rest = after;
    if (v[tok.start + tok.spec.sig.length] === '"') rest = rest.replace(/^[^"\n]*"/, ""); // replace the rest of a quoted token
    else rest = rest.replace(/^[^\s"]+/, ""); // and the rest of the word under the caret
    const space = c.keepOpen || /^\s/.test(rest) ? "" : " ";
    el.value = v.slice(0, tok.start) + token + space + rest;
    const caret = tok.start + token.length + space.length; el.setSelectionRange(caret, caret);
    hideSuggest(); SG.dismissed = null;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  }
  document.addEventListener("input", e => { const el = e.target; if (el && el.matches && el.matches(SUGGEST_SEL)) updateSuggest(el); });
  document.addEventListener("click", e => { const el = e.target; if (el && el.matches && el.matches(SUGGEST_SEL)) updateSuggest(el); else if (pop && !pop.hidden && !(pop.contains(el))) hideSuggest(); });
  document.addEventListener("keyup", e => { const el = e.target; if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) && el && el.matches && el.matches(SUGGEST_SEL)) updateSuggest(el); });
  document.addEventListener("focusout", e => { if (SG.el && e.target === SG.el) setTimeout(() => { if (document.activeElement !== SG.el) hideSuggest(); }, 0); });
  window.addEventListener("resize", () => hideSuggest());
  document.addEventListener("keydown", e => {
    if (!SG.el || e.target !== SG.el || !pop || pop.hidden || e.isComposing) return;
    const n = SG.items.length; let handled = true;
    if (e.key === "ArrowDown") { SG.i = (SG.i + 1) % n; drawSuggest(); }
    else if (e.key === "ArrowUp") { SG.i = (SG.i - 1 + n) % n; drawSuggest(); }
    else if ((e.key === "Enter" && !e.shiftKey) || (e.key === "Tab" && !e.shiftKey)) accept(SG.i);
    else if (e.key === "Escape") { SG.dismissed = { el: SG.el, start: SG.tok.start }; hideSuggest(); }
    else handled = false;
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* =====================================================================================
     3. Capture Focus star and destination picker beside the quick-add input
     ===================================================================================== */
  const qs = () => (S.ui.qaCap = S.ui.qaCap || { star: false, dest: "" });
  function destOptions(cur) {
    const ps = activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)), as = S.settings.areas || [];
    return `<option value="" ${!cur ? "selected" : ""}>${esc(IT("qa.dest.default", "Default destination"))}</option><option value="inbox" ${cur === "inbox" ? "selected" : ""}>${esc(IT("qa.dest.inbox", "Inbox"))}</option>`
      + (ps.length ? `<optgroup label="${esc(IT("qa.dest.projects", "Projects"))}">${ps.map(p => `<option value="p:${esc(p.id)}" ${cur === "p:" + p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>` : "")
      + (as.length ? `<optgroup label="${esc(IT("qa.dest.areas", "Areas"))}">${as.map(a => `<option value="a:${esc(a.id)}" ${cur === "a:" + a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>` : "");
  }
  function syncCaptureControls() {
    const f = $("#qaForm"); if (!f) return; const st = qs();
    if (st.dest && ((st.dest.startsWith("p:") && !S.projects[st.dest.slice(2)]) || (st.dest.startsWith("a:") && !areaById(st.dest.slice(2))))) st.dest = "";
    let box = $(".qa-cap", f);
    if (!box) {
      box = document.createElement("span"); box.className = "qa-cap";
      box.innerHTML = `<button type="button" class="icon-btn qa-star" data-act="qa-star">${ic("focus")}</button><select class="ctl sm qa-dest" data-act-change="qa-dest" aria-label="${esc(IT("qa.dest.label", "Destination for the next task"))}"></select>`;
      const help = $('[data-act="qa-help"]', f); if (help) f.insertBefore(box, help); else f.appendChild(box);
    }
    const star = $(".qa-star", box); star.classList.toggle("on", !!st.star); star.setAttribute("aria-pressed", String(!!st.star));
    const lbl = st.star ? IT("qa.star.on", "The next task goes to Today's Focus") : IT("qa.star.off", "Add the next task to Today's Focus");
    star.title = lbl; star.setAttribute("aria-label", lbl);
    const sel = $(".qa-dest", box);
    if (document.activeElement !== sel) { const html = destOptions(st.dest); if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; } sel.value = st.dest; }
    sel.classList.toggle("set", !!st.dest);
    f.classList.toggle("qa-has-cap", true);
  }
  AFTER.push(() => syncCaptureControls());
  ACT["qa-star"] = () => { const st = qs(); st.star = !st.star; syncCaptureControls(); const q = $("#qa"); if (q) q.focus(); };
  ACT["qa-dest"] = el => { qs().dest = el.value; syncCaptureControls(); const q = $("#qa"); if (q) q.focus(); };
  function captureDefaults() {
    const st = qs(); const m = routeMeta(S.route); const d = m && m.defaults ? Object.assign({}, m.defaults) : { status: "inbox" };
    if (st.dest === "inbox") { d.status = "inbox"; delete d.projectId; delete d.sectionId; delete d.areaId; }
    else if (st.dest.startsWith("p:")) { d.projectId = st.dest.slice(2); delete d.sectionId; delete d.areaId; if (!d.status || d.status === "inbox") d.status = "next"; }
    else if (st.dest.startsWith("a:")) { d.areaId = st.dest.slice(2); delete d.projectId; delete d.sectionId; }
    const wasInbox = !d.status || d.status === "inbox";
    if (st.star && wasInbox) d.status = "next"; // Mindwtr: starring at capture counts as clarifying
    return { d, wasInbox };
  }
  /** Submit #qa with the star/destination applied. Returns the first created task. */
  function captureSubmit() {
    const inp = $("#qa"); if (!inp || !inp.value.trim()) return null;
    const st = qs(); const { d, wasInbox } = captureDefaults();
    const text = inp.value; const t = quickAdd(text, d);
    if (t) {
      const made = [t];
      if (st.dest) made.forEach(x => { // an explicit picker choice wins over destination syntax in the title
        const patch = {};
        if (st.dest.startsWith("p:") && x.projectId !== d.projectId) patch.projectId = d.projectId;
        if (st.dest.startsWith("a:") && (x.projectId || x.areaId !== d.areaId)) Object.assign(patch, { projectId: null, areaId: d.areaId });
        if (st.dest === "inbox" && x.projectId) patch.projectId = null;
        if (Object.keys(patch).length) updateTask(x.id, patch);
      });
      if (st.star) {
        const x = S.tasks[t.id];
        if (x && !x.focused) { toggleFocus(x.id); if (!S.tasks[x.id].focused && wasInbox && S.tasks[x.id].status === "next" && !/(^|\s)\/(next|n)\b/.test(text)) updateTask(x.id, { status: "inbox" }); }
      }
    }
    inp.value = ""; inp.style.height = ""; const pv = $("#qaPreview"); if (pv) pv.innerHTML = "";
    st.star = false; st.dest = ""; syncCaptureControls();
    return t;
  }
  const capActive = () => { const st = qs(); return !!(st.star || st.dest); };
  document.addEventListener("keydown", e => {
    if (e.target && e.target.id === "qa" && e.key === "Enter" && !e.shiftKey && !e.isComposing && capActive()) { e.preventDefault(); e.stopImmediatePropagation(); captureSubmit(); }
  }, true);
  document.addEventListener("submit", e => { if (e.target && e.target.id === "qaForm" && capActive()) { e.preventDefault(); e.stopImmediatePropagation(); captureSubmit(); } }, true);

  /* =====================================================================================
     4. Task context menu (right-click, long-press, Shift+F10 / Menu key)
     ===================================================================================== */
  const ROW_SEL = '.row[data-id], .kcard[data-id], .kb-card[data-id], tr[data-act="open"][data-id]';
  const CM = { ids: [], panel: null, x: 0, y: 0, openedAt: 0 };
  let menu = null;
  function menuEl() {
    if (menu) return menu;
    menu = document.createElement("div"); menu.id = "ctxMenu"; menu.className = "menu cm"; menu.setAttribute("role", "menu"); menu.hidden = true; document.body.appendChild(menu);
    menu.addEventListener("click", e => { const b = e.target.closest("[data-cm]"); if (!b || b.disabled) return; e.preventDefault(); e.stopPropagation(); runMenu(b.dataset.cm, b.dataset.v); });
    menu.addEventListener("contextmenu", e => e.preventDefault());
    return menu;
  }
  const targets = () => CM.ids.map(id => S.tasks[id]).filter(Boolean);
  function closeMenu() { if (menu && !menu.hidden) { menu.hidden = true; CM.ids = []; CM.panel = null; } }
  function openMenu(id, x, y) {
    if (!S.tasks[id]) return;
    CM.ids = S.sel.has(id) && S.sel.size > 1 ? [...S.sel].filter(x => S.tasks[x]) : [id];
    CM.panel = null; CM.x = x; CM.y = y; CM.openedAt = Date.now();
    drawMenu(); const first = menu.querySelector("button:not([disabled])"); if (first) first.focus({ preventScroll: true });
  }
  const mb = (cm, label, icon, extra = "") => `<button type="button" role="menuitem" data-cm="${cm}" ${extra}>${icon ? ic(icon) : `<span class="cm-sp"></span>`}<span class="cm-l">${label}</span></button>`;
  function drawMenu() {
    const m = menuEl(), ts = targets(); if (!ts.length) { closeMenu(); return; }
    const one = ts.length === 1 ? ts[0] : null; const allDone = ts.every(isDoneStatus); const allFocus = ts.every(t => t.focused);
    const sub = (key, label, icon) => mb("panel", `${esc(label)}<span class="cm-more">${ic("arrowr")}</span>`, icon, `data-v="${key}" aria-haspopup="true"`);
    let h = "";
    if (CM.panel) {
      h += mb("back", esc(IT("interact.back", "Back")), "", `class="cm-back"`);
      if (CM.panel === "status") h += Object.entries(STATUS).map(([k, v]) => mb("status", esc(v), ts.every(t => t.status === k) ? "check" : "", `data-v="${k}"`)).join("");
      if (CM.panel === "project") h += mb("project", esc(IT("interact.noProject", "No project")), ts.every(t => !t.projectId) ? "check" : "", `data-v=""`) + activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => mb("project", esc(p.name), ts.every(t => t.projectId === p.id) ? "check" : "", `data-v="${esc(p.id)}"`)).join("");
      if (CM.panel === "prio") h += prioChoices().map(([v, l]) => mb("prio", `<span class="prio ${prioClass(v)}">${esc(l)}</span>`, ts.every(t => (t.priority || 0) === v) ? "check" : "", `data-v="${v}"`)).join("");
      if (CM.panel === "labels") {
        const cs = allContexts(), tg = allTags();
        h += cs.map(c => mb("ctx", "@" + esc(c), ts.every(t => (t.contexts || []).includes(c)) ? "check" : "", `data-v="${esc(c)}"`)).join("");
        if (cs.length && tg.length) h += "<hr>";
        h += tg.map(l => mb("tag", `<span style="color:${esc(tagColor(l))}">#${esc(l)}</span>`, ts.every(t => (t.tags || []).includes(l)) ? "check" : "", `data-v="${esc(l)}"`)).join("");
        if (!cs.length && !tg.length) h += `<p class="cm-empty">${esc(IT("interact.noLabels", "No contexts or tags yet. Add them in the task editor."))}</p>`;
      }
    } else {
      if (!one) h += `<div class="cm-h">${esc(IT("interact.nSelected", "{count} selected", { count: ts.length }))}</div>`;
      if (one) h += mb("open", esc(IT("interact.open", "Open")), "edit");
      h += mb("done", esc(allDone ? IT("interact.reopen", "Reopen") : IT("interact.complete", "Complete")), allDone ? "review" : "check");
      h += mb("focus", esc(allFocus ? IT("interact.unfocus", "Remove from Today's Focus") : IT("interact.focus", "Add to Today's Focus")), "focus");
      h += "<hr>" + sub("status", IT("interact.setStatus", "Set status"), "next") + sub("project", IT("interact.moveProject", "Move to project"), "folder");
      if (S.settings.priorities !== false) h += sub("prio", IT("interact.setPriority", "Set priority"), "bolt");
      h += sub("labels", IT("interact.labels", "Add context or tag"), "tag");
      h += "<hr>" + (one ? mb("dup", esc(IT("interact.duplicate", "Duplicate")), "copy") : "") + mb("copy-title", esc(one ? IT("interact.copyTitle", "Copy title") : IT("interact.copyTitles", "Copy titles")), "copy") + (one ? mb("copy-link", esc(IT("interact.copyLink", "Copy link")), "link") : "");
      h += "<hr>" + mb("archive", esc(IT("interact.archive", "Archive")), "archive") + mb("cancel", esc(IT("interact.cancel", "Cancel task")), "x") + mb("trash", esc(IT("interact.trash", "Move to Trash")), "trash", `class="danger"`);
    }
    m.innerHTML = h; m.hidden = false;
    const w = m.offsetWidth, hh = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(CM.x, window.innerWidth - w - 8)) + "px";
    const tb = document.getElementById("tabbar"); const tbr = tb && getComputedStyle(tb).display !== "none" ? tb.getBoundingClientRect() : null;
    const bottom = tbr && tbr.height ? Math.min(window.innerHeight, tbr.top) : window.innerHeight; // keep clear of the phone tab bar
    m.style.maxHeight = Math.max(160, bottom - 16) + "px";
    m.style.top = Math.max(8, Math.min(CM.y, bottom - Math.min(hh, bottom - 16) - 8)) + "px";
  }
  function setStatus(t, v) { if (v === "done") completeTask(t.id); else if (isDoneStatus(t) && v !== "archived") { reopenTask(t.id); updateTask(t.id, { status: v }); } else updateTask(t.id, { status: v }); }
  function runMenu(cm, v) {
    const ts = targets(); if (!ts.length) return closeMenu();
    const ids = ts.map(t => t.id); let keep = false;
    switch (cm) {
      case "panel": CM.panel = v; keep = true; break;
      case "back": CM.panel = null; keep = true; break;
      case "open": closeMenu(); openDrawer(ids[0]); return;
      case "done": { const allDone = ts.every(isDoneStatus); ts.forEach(t => { if (allDone) reopenTask(t.id); else if (!isDoneStatus(t)) completeTask(t.id); }); break; }
      case "focus": { const all1 = ts.every(t => t.focused); ts.forEach(t => { if (all1 ? t.focused : !t.focused) toggleFocus(t.id); }); break; }
      case "status": ts.forEach(t => setStatus(t, v)); if (ts.length > 1) toast(IT("interact.movedTo", "Moved {count} to {where}", { count: ts.length, where: STATUS[v] })); break;
      case "project": ts.forEach(t => updateTask(t.id, { projectId: v || null })); toast(v ? IT("interact.movedTo", "Moved {count} to {where}", { count: ts.length, where: S.projects[v].name }) : IT("interact.removedProject", "Removed from project")); break;
      case "prio": ts.forEach(t => updateTask(t.id, { priority: +v })); break;
      case "ctx": case "tag": {
        const f = cm === "ctx" ? "contexts" : "tags"; const has = ts.every(t => (t[f] || []).includes(v));
        ts.forEach(t => updateTask(t.id, { [f]: has ? (t[f] || []).filter(x => x !== v) : [...new Set([...(t[f] || []), v])] })); keep = true; break;
      }
      case "dup": { const c = duplicateTaskAction(ids[0]); closeMenu(); if (c && S.openId) openDrawer(c.id); return; }
      case "copy-title": copy(ts.map(t => t.title).join("\n"), ts.length > 1 ? IT("interact.copiedTitles", "Copied {count} titles", { count: ts.length }) : IT("drawer.copiedTitle", "Title copied")); break;
      case "copy-link": copy(linkFor(ids[0]), IT("drawer.copiedLink", "Link copied")); break;
      case "archive": { const prev = ts.map(t => clone(t)); ts.forEach(t => archiveTask(t.id)); toast(IT("interact.archived", "Archived {count}", { count: ts.length }), () => prev.forEach(p => { Object.assign(S.tasks[p.id], p); saveTask(S.tasks[p.id]); remindersChanged(S.tasks[p.id]); })); break; }
      case "cancel": ts.forEach(t => { if (!t.cancelled) cancelTask(t.id); }); break;
      case "trash": ids.forEach(id => trashTask(id, { silent: true })); ids.forEach(id => S.sel.delete(id)); toast(IT("interact.trashed", "Moved {count} to Trash", { count: ids.length }), () => ids.forEach(restoreTask)); if (S.openId && ids.includes(S.openId)) closeDrawer(); break;
    }
    if (keep) { drawMenu(); const f = menu.querySelector(cm === "ctx" || cm === "tag" ? `[data-cm="${cm}"][data-v="${CSS.escape ? CSS.escape(v) : v}"]` : "button:not([disabled])"); if (f) f.focus({ preventScroll: true }); }
    else closeMenu();
    if (S.openId && typeof renderDrawer === "function" && S.tasks[S.openId]) renderDrawer();
    scheduleRender();
  }
  const rowOf = el => (el && el.closest ? el.closest(ROW_SEL) : null);
  document.addEventListener("contextmenu", e => {
    const row = rowOf(e.target); if (!row || isTyping(e.target) || e.shiftKey) return; // Shift+right-click keeps the browser menu
    e.preventDefault();
    if (Date.now() - CM.openedAt < 700 && CM.ids[0] === row.dataset.id && menu && !menu.hidden) return; // long-press already opened it
    openMenu(row.dataset.id, e.clientX, e.clientY);
  });
  document.addEventListener("pointerdown", e => { if (menu && !menu.hidden && !menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener("wheel", e => { if (menu && !menu.hidden && !menu.contains(e.target)) closeMenu(); }, { passive: true, capture: true });
  window.addEventListener("resize", () => closeMenu());
  document.addEventListener("keydown", e => {
    if (menu && !menu.hidden) {
      const items = [...menu.querySelectorAll("button:not([disabled])")]; const i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { closeMenu(); }
      else if (e.key === "ArrowDown") { (items[(i + 1) % items.length] || items[0]).focus(); }
      else if (e.key === "ArrowUp") { (items[(i - 1 + items.length) % items.length] || items[0]).focus(); }
      else if (e.key === "ArrowRight" && document.activeElement && document.activeElement.dataset.cm === "panel") document.activeElement.click();
      else if ((e.key === "ArrowLeft" || e.key === "Backspace") && CM.panel) runMenu("back");
      else if (e.key === "Tab") { closeMenu(); return; }
      else return;
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && !isTyping(e.target) && !modalOpen()) {
      const row = $("#viewBody .row.kb[data-id]") || (S.openId ? $(`#viewBody [data-id="${CSS.escape ? CSS.escape(S.openId) : S.openId}"]`) : null) || (S.sel.size ? $(`#viewBody [data-id="${[...S.sel][0]}"]`) : null);
      if (!row) return; e.preventDefault(); const r = row.getBoundingClientRect(); openMenu(row.dataset.id, r.left + 24, r.top + Math.min(r.height, 28));
    }
  }, true);

  /* long-press on touch (500 ms) opens the same menu */
  const LP = { timer: null, x: 0, y: 0, id: null, fired: false };
  document.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse") return; const row = rowOf(e.target); if (!row || isTyping(e.target)) return;
    clearTimeout(LP.timer); LP.x = e.clientX; LP.y = e.clientY; LP.id = row.dataset.id; LP.fired = false;
    LP.timer = setTimeout(() => { LP.fired = true; try { navigator.vibrate && navigator.vibrate(10); } catch (err) {} openMenu(LP.id, LP.x, LP.y); }, 500);
  }, { passive: true });
  const lpCancel = () => { clearTimeout(LP.timer); LP.timer = null; };
  document.addEventListener("pointermove", e => { if (LP.timer && Math.hypot(e.clientX - LP.x, e.clientY - LP.y) > 10) lpCancel(); }, { passive: true });
  document.addEventListener("pointerup", lpCancel, { passive: true });
  document.addEventListener("pointercancel", lpCancel, { passive: true });

  /* =====================================================================================
     5. Multi-select (Ctrl/Cmd-click, Shift-click range) and clipboard shortcuts
     ===================================================================================== */
  let anchor = null, pointerInList = false;
  const visibleIds = () => { const seen = new Set(); return $$("#viewBody " + ROW_SEL.split(", ").join(", #viewBody ")).map(r => r.dataset.id).filter(id => S.tasks[id] && !seen.has(id) && seen.add(id)); };
  function rangeSelect(from, to) {
    const ids = visibleIds(); const a = ids.indexOf(from), b = ids.indexOf(to);
    if (a < 0 || b < 0) { S.sel.add(to); } else { const [lo, hi] = a < b ? [a, b] : [b, a]; ids.slice(lo, hi + 1).forEach(id => S.sel.add(id)); }
    render();
  }
  document.addEventListener("pointerdown", e => { pointerInList = !!(e.target.closest && e.target.closest("#viewBody")) && !isTyping(e.target); }, true);
  document.addEventListener("mousedown", e => { if (e.shiftKey && rowOf(e.target) && !isTyping(e.target)) e.preventDefault(); }); // no text selection on Shift-click
  document.addEventListener("click", e => {
    if (LP.fired) { LP.fired = false; e.preventDefault(); e.stopImmediatePropagation(); return; } // click after a long-press
    const row = rowOf(e.target); if (!row || !row.closest("#viewBody") || isTyping(e.target)) return;
    const id = row.dataset.id; if (!S.tasks[id]) return;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); anchor = id; render(); return; }
    if (e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); rangeSelect(anchor && S.tasks[anchor] ? anchor : (S.openId || id), id); anchor = anchor || id; return; }
    if (!e.target.closest("[data-act]:not([data-act='open'])")) anchor = id;
  }, true);
  document.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const k = (e.key || "").toLowerCase(); if (k !== "c" && k !== "a") return;
    if (isTyping(document.activeElement) || isTyping(e.target) || modalOpen()) return;
    if (k === "c") {
      try { if (String(window.getSelection ? window.getSelection() : "").length) return; } catch (err) {}
      const vis = visibleIds();
      const ids = S.sel.size ? [...S.sel].sort((a, b) => (vis.indexOf(a) + 1 || 1e9) - (vis.indexOf(b) + 1 || 1e9)) : ($("#viewBody .row.kb[data-id]") ? [$("#viewBody .row.kb[data-id]").dataset.id] : S.openId ? [S.openId] : []);
      const ts = ids.map(id => S.tasks[id]).filter(Boolean); if (!ts.length) return;
      e.preventDefault(); copy(ts.map(t => t.title).join("\n"), ts.length > 1 ? IT("interact.copiedTitles", "Copied {count} titles", { count: ts.length }) : IT("drawer.copiedTitle", "Title copied"));
    } else {
      const inList = pointerInList || (document.activeElement && document.activeElement.closest && document.activeElement.closest("#viewBody")) || S.sel.size > 0;
      if (!inList) return; const ids = visibleIds(); if (!ids.length) return;
      e.preventDefault(); ids.forEach(id => S.sel.add(id)); render();
    }
  });

  /* ---------- exports for tests and other modules ---------- */
  window.Interact = { openMenu, closeMenu, tokenAt: (el, m) => tokenAt(el, m || mode()), candidates: (sig, m) => { const sp = SPEC[m || mode()].find(x => x.sig === sig); return sp ? candidates(sp, m || mode()) : []; }, captureSubmit, visibleIds, SPEC, SUGGEST_SEL };

  addStyle(`
  .qa-suggest{position:fixed;z-index:80;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;display:flex;flex-direction:column;max-height:280px;overflow-y:auto}
  .qa-suggest[hidden]{display:none}
  .qs-h{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);padding:4px 8px 2px}
  .qs-i{display:flex;align-items:baseline;gap:8px;justify-content:space-between;text-align:left;padding:6px 8px;border-radius:6px;background:none;border:0;color:var(--fg);font:inherit;cursor:pointer;min-width:0}
  .qs-i.on,.qs-i:hover{background:var(--accent-soft)}
  .qs-n{font-family:var(--f-mono);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .qs-hint{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;min-width:0}
  .qa-cap{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;align-self:center}
  .qa-cap .qa-star.on{color:var(--accent)}
  .qa-cap .qa-dest{max-width:150px;width:auto;padding:3px 6px;font-size:12.5px;color:var(--muted)}
  .qa-cap .qa-dest.set{color:var(--fg);border-color:var(--accent)}
  @media (max-width:600px){.qa-cap .qa-dest{max-width:92px}}
  .cm{position:fixed;z-index:85;max-height:min(70vh,460px);overflow-y:auto;min-width:210px;max-width:calc(100vw - 16px)}
  .cm[hidden]{display:none}
  .cm button{width:100%;border:0;background:none;color:var(--fg);font:inherit;cursor:pointer}
  .cm button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
  .cm .cm-l{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
  .cm .cm-more{margin-left:auto;display:inline-flex;color:var(--muted)} .cm .cm-more .i{width:14px;height:14px}
  .cm .cm-sp{display:inline-block;width:16px;flex:0 0 16px}
  .cm .cm-back{color:var(--muted)}
  .cm-h{font-size:12px;color:var(--muted);padding:6px 10px 2px}
  .cm-empty{font-size:12.5px;color:var(--muted);padding:6px 10px;margin:0;max-width:240px}
  .row.picked,.kcard.picked{box-shadow:inset 3px 0 0 var(--accent)}
  @media (pointer:coarse){.row[data-id],.kcard[data-id],.kb-card[data-id]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}}
  `);
})();
