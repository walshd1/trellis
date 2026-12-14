/* Trellis interactions: quick-add token suggestions, capture Focus star and destination, task context menu
   (right-click / long-press), Ctrl/Cmd and Shift multi-select, clipboard shortcuts and #task-<id> deep links.
   Clean-room implementation of behaviour described in the Mindwtr desktop and mobile docs.
   Loads at start-up (an index.html script), main global W13A.
   ACT handlers: qa-star, qa-dest, qa-sec, form:cm-newproj, cl-pick, row-menu, w13a.undo, w13a.f2, w13a.cal.
     Registers: AFTER ×2, SETTINGS_SECTIONS, Layer points: interact:openMenu. Settings written: calendarSystem.
     Stored: layout f2Mode, layout undoToasts. Strings: common.*, drawer.*, interact.*, qa.*, toast.*, tpl.*, w13a.*,
     w5d.*.
   Tests: ui-interact.smoke.js, w13-tasks.smoke.js. */
"use strict";
(() => {
  /** A string of this file's own catalogue keys (interact.*, qa.*, …) with {name} values filled, through t() or I18n.t; the fallback text (or the key) when the key is missing. */
  const IT = (k, fb, v) => { let r = null; try { if (typeof t === "function") r = t(k, v); else if (typeof I18n !== "undefined") r = I18n.t(k, v); } catch (e) {} return r && r !== k ? r : String(fb || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
  const isTyping = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  const modalOpen = () => { const mw = $("#modalWrap"); return mw && !mw.hidden; };
  /** Copy text to the clipboard and toast msg (copyText where it is loaded, else the Clipboard API; a refusal is ignored). */
  const copy = (text, msg) => (typeof copyText === "function" ? copyText(text, msg) : navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast(msg), () => {}));
  const linkFor = id => (typeof taskLink === "function" ? taskLink(id) : `#task-${id}`);

  /* ===
     1. Deep links: #task-<id> opens the task drawer over the current (or home) view.
     === */
  const TASK_RE = /^#?task-([A-Za-z0-9_-]+)$/;
  let pendingTask = null;
  /** Take a #task-<id> deep link off the address bar: remember the id for openPending and put back the route that was showing. → whether there was one. */
  function takeTaskHash() {
    const m = String(location.hash || "").match(TASK_RE); if (!m) return false;
    pendingTask = TrellisInbound.id(m[1]); // inbound boundary (lib/inbound.js): never __proto__ / constructor / prototype
    const back = S.route && !TASK_RE.test(S.route) ? S.route : "";
    try { history.replaceState(null, "", String(location.href).split("#")[0] + (back ? "#" + back : "")); }
    catch (e) { try { location.hash = back; } catch (e2) {} }
    return true;
  }
  /** Open the task a deep link named (once the app is ready), or toast that it no longer exists. */
  function openPending() {
    if (!pendingTask || !S.ready) return;
    const id = pendingTask; pendingTask = null;
    if (Object.prototype.hasOwnProperty.call(S.tasks, id)) openDrawer(id); else toast(IT("interact.linkMissing"));
  }
  takeTaskHash(); // at load, before main.js reads the hash for its first route
  window.addEventListener("hashchange", () => { if (takeTaskHash()) openPending(); }); // registered before main.js's listener
  AFTER.push(() => openPending());

  /* ===
     2. Quick-add token suggestions (per quick-add mode)
     === */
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
  /** Every person name for %Person suggestions: Settings → People, then the assignees of tasks, without duplicates (case-insensitive), sorted. */
  function people() { const set = new Map(); (S.settings.people || []).forEach(p => set.set(p.name.toLowerCase(), p.name)); all().forEach(t => { if (t.assignee && !set.has(t.assignee.toLowerCase())) set.set(t.assignee.toLowerCase(), t.assignee); }); return [...set.values()].sort((a, b) => a.localeCompare(b)); }
  /** Candidate list for a token kind: [{name, insert, hint}] where insert is the text after the sigil. */
  function candidates(spec, m) {
    const fmt = n => spec.fmt === "quote" ? (/\s/.test(n) ? `"${n}"` : n) : spec.fmt === "under" ? n.replace(/\s+/g, "_") : spec.fmt === "dash" ? n.replace(/\s+/g, "-") : spec.fmt === "first" ? n.split(/\s+/)[0] : n;
    const named = (list, hint) => list.map(n => ({ name: n, insert: fmt(n), hint }));
    switch (spec.kind) {
      case "context": return named(allContexts(), "");
      case "tag": return named(allTags(), "");
      case "project": return activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ name: p.name, insert: fmt(p.name), hint: (areaById(p.areaId) || {}).name || "" }));
      case "area": return named(visibleAreas().map(a => a.name), "");
      case "person": return named(people(), "");
      case "energy": return [["low", "Low energy"], ["med", "Medium energy"], ["high", "High energy"]].map(([v, h]) => ({ name: v, insert: v, hint: IT("interact.energy." + v, h) }));
      case "priority": return [1, 2, 3, 4, 5].map(v => ({ name: String(v), insert: String(v), hint: typeof prioLabel === "function" ? prioLabel(v) : "" }));
      case "status": return STATUS_WORDS[m === "mindwtr" ? "mindwtr" : "trellis"].map(([w, st]) => ({ name: w, insert: w, hint: st ? STATUS[st] : IT("interact.myDay") }));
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
  /** The suggestions matching what was typed: prefix matches first, then word starts, then any match, keeping each kind's order; an exact match of a keep-open entry is left out. */
  function filterCands(list, q) {
    q = q.toLowerCase();
    return list.map((c, idx) => { const n = c.name.toLowerCase(); const i = n.indexOf(q); const score = !q ? 1 : n.startsWith(q) ? 0 : i > 0 && /[\s/_-]/.test(n[i - 1]) ? 1 : i > 0 ? 2 : -1; return { c, score, idx }; })
      .filter(x => x.score >= 0 && !(x.c.keepOpen && x.c.name.toLowerCase() === q)).sort((a, b) => a.score - b.score || (q ? a.c.name.localeCompare(b.c.name) : a.idx - b.idx)).slice(0, 10).map(x => x.c);
  }
  const SG = { el: null, tok: null, items: [], i: 0, dismissed: null };
  let pop = null;
  /** The quick-add token suggestion list (#qaTokens), made on first use; a press on an entry accepts it without moving the focus. */
  function popEl() { if (!pop) { pop = document.createElement("div"); pop.id = "qaTokens"; pop.className = "qa-suggest"; pop.setAttribute("role", "listbox"); pop.hidden = true; document.body.appendChild(pop); pop.addEventListener("mousedown", e => { const b = e.target.closest("[data-sg]"); e.preventDefault(); if (b) accept(+b.dataset.sg); }); } return pop; }
  function hideSuggest() { if (pop) pop.hidden = true; if (SG.el) SG.el.removeAttribute("aria-activedescendant"); SG.el = null; SG.tok = null; SG.items = []; }
  /** Show, update or hide the token suggestions for the token at the caret of el (dismissed tokens stay hidden; a task title's apply mode leaves out commands that need typed values). */
  function updateSuggest(el) {
    const m = mode(); const tok = tokenAt(el, m);
    if (!tok || (SG.dismissed && SG.dismissed.el === el && SG.dismissed.start === tok.start)) { hideSuggest(); return; }
    const apply = el.dataset.qaSuggest === "apply"; // task title: the choice goes into its field, so commands that need typed values are left out
    const items = filterCands(candidates(tok.spec, m).filter(c => !(apply && c.keepOpen)), tok.q);
    if (!items.length) { hideSuggest(); return; }
    const same = SG.el === el && SG.tok && SG.tok.start === tok.start;
    SG.el = el; SG.tok = tok; SG.items = items; SG.i = same ? Math.min(SG.i, items.length - 1) : 0;
    drawSuggest();
  }
  /** Draw the suggestion list for the current token: its kind and syntax as a heading, one option per candidate, placed under the field, with aria-activedescendant on the field. */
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
  /** Put suggestion i in place of the token at the caret (a quoted token's rest included) and move the caret after it; a keep-open entry adds no space, so the next part can be typed. */
  function accept(i) {
    const el = SG.el, tok = SG.tok, c = SG.items[i]; if (!el || !tok || !c) return;
    const pos = el.selectionStart; const v = el.value; const after = v.slice(pos);
    const token = tok.spec.sig + c.insert; let rest = after;
    if (v[tok.start + tok.spec.sig.length] === '"') rest = rest.replace(/^[^"\n]*"/, ""); // replace the rest of a quoted token
    else rest = rest.replace(/^[^\s"]+/, ""); // and the rest of the word under the caret
    if (el.dataset.qaSuggest === "apply" && applyToken(el, token, v.slice(0, tok.start), rest)) return;
    const space = c.keepOpen || /^\s/.test(rest) ? "" : " ";
    el.value = v.slice(0, tok.start) + token + space + rest;
    const caret = tok.start + token.length + space.length; el.setSelectionRange(caret, caret);
    hideSuggest(); SG.dismissed = null;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  }
  /** Task title field (Mindwtr): an accepted token sets its field on the open task and leaves the title. */
  function applyToken(el, token, before, rest) {
    const t = S.tasks[S.openId]; if (!t || typeof parseQuick !== "function") return false;
    const p = parseQuick(token + " x"); const patch = {};
    if ((p.contexts || []).length) patch.contexts = [...new Set([...(t.contexts || []), ...p.contexts.map(ensureContext)])];
    if ((p.tags || []).length) patch.tags = [...new Set([...(t.tags || []), ...p.tags.map(ensureTag)])];
    ["projectId", "areaId", "priority", "energy", "status", "due", "start", "reviewAt", "planned"].forEach(k => { if (p[k] !== undefined && p[k] !== null) patch[k] = p[k]; }); // planned: SP @date / Todoist date
    if (p.assignee) patch.assignee = ensurePerson(p.assignee);
    if (p.myDay) patch.myDay = today();
    if (!Object.keys(patch).length) return false;
    const title = (before.replace(/\s+$/, "") + (before.trim() && rest.trim() ? " " : "") + rest.replace(/^\s+/, "")).trim();
    hideSuggest(); SG.dismissed = null;
    t.title = title || t.title; el.value = t.title;
    if (patch.status === "done") { delete patch.status; updateTask(t.id, patch); completeTask(t.id); } else updateTask(t.id, patch);
    if (typeof renderDrawer === "function") renderDrawer();
    scheduleRender();
    const ti = document.getElementById(el.id); if (ti) { ti.focus(); const n = before.replace(/\s+$/, "").length + (before.trim() ? 1 : 0); const at = Math.min(n, ti.value.length); try { ti.setSelectionRange(at, at); } catch (e) {} }
    return true;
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

  /* ===
     3. Capture Focus star and destination picker beside the quick-add input
     === */
  const qs = () => (S.ui.qaCap = S.ui.qaCap || { star: false, dest: "", sec: "" });
  const secsOf = pid => ((S.projects[pid] || {}).sections || []);
  /** The capture destination options: default, none, Inbox, then the open projects and the areas, cur selected. */
  function destOptions(cur) {
    const ps = activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)), as = visibleAreas();
    return `<option value="" ${!cur ? "selected" : ""}>${esc(IT("qa.dest.default"))}</option><option value="none" ${cur === "none" ? "selected" : ""}>${esc(IT("qa.dest.none"))}</option><option value="inbox" ${cur === "inbox" ? "selected" : ""}>${esc(IT("qa.dest.inbox"))}</option>`
      + (ps.length ? `<optgroup label="${esc(IT("qa.dest.projects"))}">${ps.map(p => `<option value="p:${esc(p.id)}" ${cur === "p:" + p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>` : "")
      + (as.length ? `<optgroup label="${esc(IT("qa.dest.areas"))}">${as.map(a => `<option value="a:${esc(a.id)}" ${cur === "a:" + a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>` : "");
  }
  /** Add or refresh the quick-add bar's capture controls (Focus star, destination and section pickers) from the capture state, dropping a destination or section that no longer exists. */
  function syncCaptureControls() {
    const f = $("#qaForm"); if (!f) return; const st = qs();
    if (st.dest && ((st.dest.startsWith("p:") && !S.projects[st.dest.slice(2)]) || (st.dest.startsWith("a:") && !areaById(st.dest.slice(2))))) st.dest = "";
    if (st.sec && !(st.dest.startsWith("p:") && secsOf(st.dest.slice(2)).some(x => x.id === st.sec))) st.sec = "";
    let box = $(".qa-cap", f);
    if (!box) {
      box = document.createElement("span"); box.className = "qa-cap";
      box.innerHTML = `<button type="button" class="icon-btn qa-star" data-act="qa-star">${ic("focus")}</button><select class="ctl sm qa-dest" data-act-change="qa-dest" aria-label="${esc(IT("qa.dest.label"))}"></select><select class="ctl sm qa-sec" data-act-change="qa-sec" aria-label="${esc(IT("qa.dest.section"))}" hidden></select>`;
      const help = $('[data-act="qa-help"]', f); if (help) f.insertBefore(box, help); else f.appendChild(box);
    }
    const star = $(".qa-star", box); star.classList.toggle("on", !!st.star); star.setAttribute("aria-pressed", String(!!st.star));
    const lbl = st.star ? IT("qa.star.on") : IT("qa.star.off");
    star.title = lbl; star.setAttribute("aria-label", lbl);
    const sel = $(".qa-dest", box);
    if (document.activeElement !== sel) { const html = destOptions(st.dest); if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; } sel.value = st.dest; }
    sel.classList.toggle("set", !!st.dest);
    // Section picker: shown once a project with sections is the destination.
    const ss = $(".qa-sec", box); const secs = st.dest.startsWith("p:") ? secsOf(st.dest.slice(2)) : [];
    ss.hidden = !secs.length;
    if (secs.length && document.activeElement !== ss) { const html = `<option value="">${esc(IT("qa.dest.noSection"))}</option>` + secs.map(x => `<option value="${esc(x.id)}">${esc(x.title || x.name || "")}</option>`).join(""); if (ss.dataset.h !== html) { ss.innerHTML = html; ss.dataset.h = html; } ss.value = st.sec || ""; }
    ss.classList.toggle("set", !!st.sec);
    f.classList.toggle("qa-has-cap", true);
  }
  AFTER.push(() => syncCaptureControls());
  ACT["qa-star"] = () => { const st = qs(); st.star = !st.star; syncCaptureControls(); const q = $("#qa"); if (q) q.focus(); };
  ACT["qa-dest"] = el => { const st = qs(); st.dest = el.value; st.sec = ""; syncCaptureControls(); const q = $("#qa"); if (q) q.focus(); };
  ACT["qa-sec"] = el => { qs().sec = el.value; syncCaptureControls(); const q = $("#qa"); if (q) q.focus(); };
  /** The fields a quick-add capture starts with: the route's defaults, then the picked destination (Inbox, none, a project and section, or an area); the Focus star makes an Inbox capture a next action. → {d, wasInbox} */
  function captureDefaults() {
    const st = qs(); const m = routeMeta(S.route); const d = m && m.defaults ? Object.assign({}, m.defaults) : { status: "inbox" };
    if (st.dest === "inbox") { d.status = "inbox"; delete d.projectId; delete d.sectionId; delete d.areaId; }
    else if (st.dest === "none") { if (d.projectId) d.status = "inbox"; d.projectId = null; d.sectionId = null; d.areaId = null; } // explicit None: never replaced by a default Area
    else if (st.dest.startsWith("p:")) { d.projectId = st.dest.slice(2); delete d.sectionId; delete d.areaId; if (st.sec) d.sectionId = st.sec; if (!d.status || d.status === "inbox") d.status = "next"; }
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
        if (st.dest === "none" && (x.projectId || x.areaId || x.sectionId)) Object.assign(patch, { projectId: null, areaId: null, sectionId: null });
        if (Object.keys(patch).length) updateTask(x.id, patch);
        if (st.sec && S.tasks[x.id].projectId === d.projectId && S.tasks[x.id].sectionId !== st.sec) updateTask(x.id, { sectionId: st.sec });
      });
      if (st.star) {
        const x = S.tasks[t.id];
        if (x && !VS(x, "focused")) { toggleFocus(x.id); if (!VS(S.tasks[x.id], "focused") && wasInbox && S.tasks[x.id].status === "next" && !/(^|\s)\/(next|n)\b/.test(text)) updateTask(x.id, { status: "inbox" }); }
      }
    }
    inp.value = ""; inp.style.height = ""; const pv = $("#qaPreview"); if (pv) pv.innerHTML = "";
    st.star = false; st.dest = ""; st.sec = ""; syncCaptureControls();
    return t;
  }
  const capActive = () => { const st = qs(); return !!(st.star || st.dest); };
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "qa") return;
    const k = typeof qaKeyIntent === "function" ? qaKeyIntent(e, e.target) : (e.key === "Enter" && !e.shiftKey && !e.isComposing ? "save" : null);
    if (!k || (k === "save" && !capActive())) return; // plain Enter without star/destination: main.js submits
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.target.value.trim()) return;
    const st = qs(); const keepCap = k === "keep" ? { star: st.star, dest: st.dest, sec: st.sec } : null;
    const t = captureSubmit();
    if (keepCap) { Object.assign(st, keepCap); syncCaptureControls(); } // Shift+Enter: same star and destination for the next task
    const q = $("#qa"); if (q) q.focus();
    if (k === "open" && t && S.tasks[t.id]) openDrawer(t.id);
  }, true);
  document.addEventListener("submit", e => { if (e.target && e.target.id === "qaForm" && capActive()) { e.preventDefault(); e.stopImmediatePropagation(); captureSubmit(); } }, true);

  /* ===
     4. Task context menu (right-click, long-press, Shift+F10 / Menu key)
     === */
  const ROW_SEL = '.row[data-id], .kcard[data-id], .kb-card[data-id], tr[data-act="open"][data-id]';
  const CM = { ids: [], panel: null, x: 0, y: 0, openedAt: 0 };
  let menu = null;
  /** The task context menu (#ctxMenu), made on first use: a click on an item runs it, a date input in it sets that date, and it has no browser menu of its own. */
  function menuEl() {
    if (menu) return menu;
    menu = document.createElement("div"); menu.id = "ctxMenu"; menu.className = "menu cm"; menu.setAttribute("role", "menu"); menu.hidden = true; document.body.appendChild(menu);
    menu.addEventListener("click", e => { const b = e.target.closest("[data-cm]"); if (!b || b.disabled) return; e.preventDefault(); e.stopPropagation(); runMenu(b.dataset.cm, b.dataset.v); });
    menu.addEventListener("contextmenu", e => e.preventDefault());
    menu.addEventListener("change", e => { const inp = e.target.closest("[data-cm-date]"); if (inp && inp.value) runMenu("date", inp.dataset.cmDate + ":" + inp.value); });
    return menu;
  }
  const targets = () => CM.ids.map(id => S.tasks[id]).filter(Boolean);
  function closeMenu() { if (menu && !menu.hidden) { menu.hidden = true; CM.ids = []; CM.panel = null; } }
  /** Open the context menu at (x, y) for a task, or for the whole selection when the task is part of a larger one; panel opens a submenu straight away. Focuses the first item. */
  function openMenu(id, x, y, panel) {
    if (!S.tasks[id]) return;
    CM.ids = S.sel.has(id) && S.sel.size > 1 ? [...S.sel].filter(x => S.tasks[x]) : [id];
    CM.panel = panel || null; CM.x = x; CM.y = y; CM.openedAt = Date.now();
    drawMenu(); const first = menu.querySelector("button:not([disabled])"); if (first) first.focus({ preventScroll: true });
  }
  /** One context menu item: a menuitem button with data-cm, an icon (or a spacer) and its label. */
  const mb = (cm, label, icon, extra = "") => `<button type="button" role="menuitem" data-cm="${cm}" ${extra}>${icon ? ic(icon) : `<span class="cm-sp"></span>`}<span class="cm-l">${label}</span></button>`;
  /** Draw the context menu for its targets (one task or the selection): the main list of actions, or the open submenu (status, project, dates …) with a Back item. */
  function drawMenu() {
    const m = menuEl(), ts = targets(); if (!ts.length) { closeMenu(); return; }
    const one = ts.length === 1 ? ts[0] : null; const allDone = ts.every(isDoneStatus); const allFocus = ts.every(t => VS(t, "focused"));
    const sub = (key, label, icon) => mb("panel", `${esc(label)}<span class="cm-more">${ic("arrowr")}</span>`, icon, `data-v="${key}" aria-haspopup="true"`);
    let h = "";
    if (CM.panel) {
      h += mb("back", esc(IT("interact.back")), "", `class="cm-back"`);
      if (CM.panel === "status") h += Object.entries(STATUS).map(([k, v]) => mb("status", esc(v), ts.every(t => t.status === k) ? "check" : "", `data-v="${k}"`)).join("");
      if (CM.panel === "project") h += mb("project", esc(IT("interact.noProject")), ts.every(t => !t.projectId) ? "check" : "", `data-v=""`) + activeProjects().slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => mb("project", esc(p.name), ts.every(t => t.projectId === p.id) ? "check" : "", `data-v="${esc(p.id)}"`)).join("")
        + `<hr><form class="mg-newproj cm-date cm-newproj" data-form="cm-newproj" autocomplete="off"><span>${esc(IT("interact.newProject"))}</span><input class="ctl sm" name="name" placeholder="${esc(IT("interact.newProjectPh"))}" aria-label="${esc(IT("interact.newProjectAria"))}"></form>`;
      if (CM.panel === "dates") {
        const T = today();
        h += [["start", T, "interact.startToday", "Start today"], ["start", addDays(T, 1), "interact.startTomorrow", "Start tomorrow"], ["start", "+7", "w5d.deferWeek", "Defer by a week"], ["due", T, "interact.dueToday", "Due today"], ["due", addDays(T, 1), "interact.dueTomorrow", "Due tomorrow"], ["due", addDays(T, 7), "interact.dueNextWeek", "Due next week"], ["reviewAt", addDays(T, 7), "interact.reviewNextWeek", "Review next week"]]
          .map(([f, d, k, fb]) => mb("date", esc(IT(k, fb)), ts.every(t => dateOf(t[f] || "") === d) ? "check" : "", `data-v="${f}:${d}"`)).join("");
        h += "<hr>" + mb("date", esc(IT("interact.clearStart")), "", `data-v="start:"`) + mb("date", esc(IT("interact.clearDue")), "", `data-v="due:"`);
        if (ts.some(t => t.end || (t.start && t.start.length > 10))) h += mb("unschedule", esc(IT("interact.unschedule")), "x");
        if (one) h += mb("open", esc(IT("interact.moreDates")), "cal");
      }
      if (CM.panel === "lpstart") {
        // Mindwtr mobile Focus: long-press sets a start date (Today / Tomorrow / Next week / custom), never after the due date.
        const T = today(); const due = one && one.due ? dateOf(one.due) : null;
        h = `<div class="cm-h">${esc(IT("interact.setStart"))}</div>`;
        h += [[T, "interact.startToday", "Today"], [addDays(T, 1), "interact.startTomorrow2", "Tomorrow"], [addDays(T, 7), "interact.startNextWeek", "Next week"]].filter(([d]) => !due || d <= due)
          .map(([d, k, fb]) => mb("date", esc(IT(k, fb)), ts.every(t => dateOf(t.start || "") === d) ? "check" : "", `data-v="start:${d}"`)).join("");
        h += `<label class="cm-date"><span>${esc(IT("interact.customDate"))}</span><input type="date" class="ctl sm" data-cm-date="start" ${due ? `max="${esc(due)}"` : ""} value="${esc(one && one.start ? dateOf(one.start) : "")}"></label>`;
        h += "<hr>" + mb("full-menu", esc(IT("interact.moreActions")), "dots");
      }
      if (CM.panel === "prio") h += prioChoices().map(([v, l]) => mb("prio", `<span class="prio ${prioClass(v)}">${esc(l)}</span>`, ts.every(t => (t.priority || 0) === v) ? "check" : "", `data-v="${v}"`)).join("");
      if (CM.panel === "labels") {
        const cs = allContexts(), tg = allTags();
        h += cs.map(c => mb("ctx", "@" + esc(c), ts.every(t => (t.contexts || []).includes(c)) ? "check" : "", `data-v="${esc(c)}"`)).join("");
        if (cs.length && tg.length) h += "<hr>";
        h += tg.map(l => mb("tag", `<span style="color:${esc(tagInk(l))}">#${esc(l)}</span>`, ts.every(t => (t.tags || []).includes(l)) ? "check" : "", `data-v="${esc(l)}"`)).join("");
        if (!cs.length && !tg.length) h += `<p class="cm-empty">${esc(IT("interact.noLabels"))}</p>`;
      }
    } else {
      if (!one) h += `<div class="cm-h">${esc(IT("interact.nSelected", 0, { count: ts.length }))}</div>`;
      if (one) h += mb("open", esc(IT("interact.open")), "edit") + mb("rename", esc(L("tpl.rename")), "");
      h += mb("done", esc(allDone ? IT("interact.reopen") : IT("interact.complete")), allDone ? "review" : "check");
      h += mb("focus", esc(allFocus ? IT("interact.unfocus") : IT("interact.focus")), "focus");
      h += "<hr>" + sub("status", IT("interact.setStatus"), "next") + sub("project", IT("interact.moveProject"), "folder") + sub("dates", IT("interact.dates"), "cal");
      if (S.settings.priorities !== false) h += sub("prio", IT("interact.setPriority"), "bolt");
      h += sub("labels", IT("interact.labels"), "tag");
      if (!one && ts.every(t => t.status === "someday")) h += mb("fx-sd-move", esc(LX("r10v.sdMenu", "Move to section…")), "someday"); // Someday sections for a selection (js/tasks/task-menu.js)
      if (one && typeof taskMenuExtrasHTML === "function") h += taskMenuExtrasHTML(one, mb); // js/tasks/outline.js: subtasks + repeat controls
      if (one && one.status === "inbox" && !one.deletedAt && !(one.notes || "").trim() && !(one.steps || []).length && !(one.links || []).length && !(one.attachments || []).length) h += mb("to-checklist", esc(IT("interact.toChecklist")), "steps");
      h += "<hr>" + (one ? mb("dup", esc(IT("interact.duplicate")), "copy") : "") + mb("copy-title", esc(one ? IT("interact.copyTitle") : IT("interact.copyTitles")), "copy") + (one ? ((one.notes || "").trim() ? mb("copy-desc", esc(L("w13a.copyNotes")), "") : "") + mb("copy-details", esc(L("drawer.copyDetails")), "") + mb("copy-link", esc(IT("interact.copyLink")), "link") + mb("copy-id", esc(LX("r10t.copyId", "Copy task ID")), "") : "");
      h += "<hr>" + mb("archive", esc(IT("interact.archive")), "archive") + mb("cancel", esc(IT("interact.cancel")), "x") + mb("trash", esc(IT("interact.trash")), "trash", `class="danger"`);
    }
    m.innerHTML = h; m.hidden = false;
    const w = m.offsetWidth, hh = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(CM.x, window.innerWidth - w - 8)) + "px";
    const tb = document.getElementById("tabbar"); const tbr = tb && getComputedStyle(tb).display !== "none" ? tb.getBoundingClientRect() : null;
    const bottom = tbr && tbr.height ? Math.min(window.innerHeight, tbr.top) : window.innerHeight; // keep clear of the phone tab bar
    m.style.maxHeight = Math.max(160, bottom - 16) + "px";
    m.style.top = Math.max(8, Math.min(CM.y, bottom - Math.min(hh, bottom - 16) - 8)) + "px";
    // Other modules (e.g. inline "New project") add rows after this runs: re-clamp once they have.
    requestAnimationFrame(() => { if (m.hidden) return; const h2 = m.offsetHeight; m.style.top = Math.max(8, Math.min(parseFloat(m.style.top) || 8, bottom - h2 - 8)) + "px"; });
  }
  /** Give a task a status from the menu: done completes it, a done task being moved elsewhere is reopened first. */
  function setStatus(t, v) { if (v === "done") completeTask(t.id); else if (isDoneStatus(t) && v !== "archived") { reopenTask(t.id); updateTask(t.id, { status: v }); } else updateTask(t.id, { status: v }); }
  const CM_SAFE = new Set(["panel", "back", "full-menu", "open", "to-checklist", "dup", "copy-title", "copy-link", "copy-id", "rename", "copy-desc", "copy-details"]); // change no task
  const bulkGate = (n, run) => (globalThis.TW2 && TW2.confirmBulk ? TW2.confirmBulk(n, run) : (run(), true)); // round 3 (bug 2): js/taskwarrior/virtual-tags-and-timers.js
  /** Run a context menu command on its targets (several tasks ask for confirmation first where Taskwarrior's bulk limit says so), then close the menu or redraw it for a submenu. */
  function runMenu(cm, v) {
    const ts = targets(); if (!ts.length) return closeMenu();
    if (ts.length > 1 && !CM_SAFE.has(cm) && globalThis.TW2 && TW2.needsConfirm && TW2.needsConfirm(ts.length)) {
      const saved = CM.ids.slice(); closeMenu(); bulkGate(saved.length, () => { CM.ids = saved; CM.gated = true; try { runMenu(cm, v); } finally { CM.gated = false; CM.ids = []; } }); return;
    }
    const ids = ts.map(t => t.id); let keep = false;
    switch (cm) {
      case "panel": CM.panel = v; keep = true; break;
      case "back": CM.panel = null; keep = true; break;
      case "full-menu": CM.panel = null; keep = true; break;
      case "open": closeMenu(); openDrawer(ids[0]); return;
      case "done": { const allDone = ts.every(isDoneStatus); ts.forEach(t => { if (allDone) reopenTask(t.id); else if (!isDoneStatus(t)) completeTask(t.id); }); break; }
      case "focus": { const all1 = ts.every(t => VS(t, "focused")); ts.forEach(t => { if (all1 ? VS(t, "focused") : !VS(t, "focused")) toggleFocus(t.id); }); break; }
      case "status": ts.forEach(t => setStatus(t, v)); if (ts.length > 1) toast(IT("interact.movedTo", 0, { count: ts.length, where: STATUS[v] })); break;
      case "project": ts.forEach(t => updateTask(t.id, { projectId: v || null })); toast(v ? IT("interact.movedTo", 0, { count: ts.length, where: S.projects[v].name }) : IT("interact.removedProject")); break;
      case "prio": ts.forEach(t => updateTask(t.id, { priority: +v })); break;
      case "unschedule": { // clear the scheduled block (timed start and end); a date-only start stays as a defer date
        const prev = ts.map(t => [t.id, t.start ?? null, t.end ?? null]);
        ts.forEach(t => updateTask(t.id, { start: t.start && t.start.length > 10 ? null : t.start || null, end: null }));
        toast(IT("interact.unscheduled"), () => prev.forEach(([id, a, b]) => { if (S.tasks[id]) updateTask(id, { start: a, end: b }); }));
        break;
      }
      case "date": {
        const [f, d0] = v.split(":"); const prev = ts.map(t => [t.id, t[f] ?? null, t.status]);
        // "+N" (OmniFocus "Defer by a week"): N days after the task's own date, or after today when it has none
        const rel = /^\+(\d+)$/.exec(d0 || ""); const dFor = t => rel ? addDays(t[f] && dateOf(t[f]) > today() ? dateOf(t[f]) : today(), +rel[1]) : d0; const d = d0;
        ts.forEach(t => updateTask(t.id, { [f]: d ? (f !== "reviewAt" && t[f] && t[f].length > 10 ? dFor(t) + t[f].slice(10) : dFor(t)) : null }));
        toast(d ? IT("interact.dateSet") : IT("interact.dateCleared"), () => prev.forEach(([id, x, st]) => { if (S.tasks[id]) updateTask(id, { [f]: x, status: st }); }));
        break;
      }
      case "ctx": case "tag": {
        const f = cm === "ctx" ? "contexts" : "tags"; const has = ts.every(t => (t[f] || []).includes(v));
        ts.forEach(t => updateTask(t.id, { [f]: has ? (t[f] || []).filter(x => x !== v) : [...new Set([...(t[f] || []), v])] })); keep = true; break;
      }
      case "to-checklist": closeMenu(); checklistPicker(ids[0]); return;
      case "dup": { const c = duplicateTaskAction(ids[0]); closeMenu(); if (c && S.openId) openDrawer(c.id); return; }
      case "copy-title": copy(ts.map(t => t.title).join("\n"), ts.length > 1 ? IT("interact.copiedTitles", 0, { count: ts.length }) : IT("drawer.copiedTitle")); break;
      case "copy-link": copy(linkFor(ids[0]), IT("drawer.copiedLink")); break;
      case "copy-id": copy(ids[0], LX("r10t.copiedId", "Task ID copied")); break; // Mindwtr: the id for [[task:id]] links, the CLI and the API
      case "copy-desc": copy(ts[0].notes, L("w13a.notesCopied")); break; // as stored
      case "copy-details": copy(taskDetailsText(ts[0]), L("drawer.copiedDetails")); break; // the drawer's text (js/tasks/drawer.js)
      case "rename": closeMenu(); W13A.rename(ids[0]); return;
      case "archive": { const prev = ts.map(t => clone(t)); ts.forEach(t => archiveTask(t.id)); toast(IT("interact.archived", 0, { count: ts.length }), () => prev.forEach(p => { Object.assign(S.tasks[p.id], p); saveTask(S.tasks[p.id]); remindersChanged(S.tasks[p.id]); })); break; }
      case "cancel": ts.forEach(t => { if (!t.cancelled) cancelTask(t.id); }); break;
      default: if (typeof runTaskMenuExtra === "function" && runTaskMenuExtra(cm, v, ids)) { closeMenu(); scheduleRender(); return; } break;
      case "trash": ids.forEach(id => trashTask(id, { silent: true })); ids.forEach(id => S.sel.delete(id)); toast(IT("interact.trashed", 0, { count: ids.length }), () => ids.forEach(restoreTask)); if (S.openId && ids.includes(S.openId)) closeDrawer(); break;
    }
    if (CM.gated) keep = false; // a confirmed bulk change closes the menu
    if (keep) { drawMenu(); const f = menu.querySelector(cm === "ctx" || cm === "tag" ? `[data-cm="${cm}"][data-v="${CSS.escape ? CSS.escape(v) : v}"]` : "button:not([disabled])"); if (f) f.focus({ preventScroll: true }); }
    else closeMenu();
    if (S.openId && typeof renderDrawer === "function" && S.tasks[S.openId]) renderDrawer();
    scheduleRender();
  }
  // "New project" inside Move to project (right-click menu, row ⋯ menu, Shift+F10): create it and move the menu's tasks there.
  ACT["form:cm-newproj"] = f => {
    const name = f.name.value.trim(); if (!name) return; const prev = targets().map(t => [t.id, t.projectId || null, t.sectionId || null]);
    if (prev.length > 1 && globalThis.TW2 && TW2.needsConfirm && TW2.needsConfirm(prev.length)) { const saved = CM.ids.slice(); closeMenu(); bulkGate(saved.length, () => { CM.ids = saved; try { ACT["form:cm-newproj"]({ name: { value: name, blur() {} } }); } finally { CM.ids = []; } }); return; }
    const p = createProject({ name }); prev.forEach(([id]) => updateTask(id, { projectId: p.id }));
    closeMenu(); toast(IT("interact.movedNewProject", "Created {name} and moved {count} there", { name, count: prev.length }), () => { prev.forEach(([id, pid, sid]) => { if (S.tasks[id]) updateTask(id, { projectId: pid, sectionId: sid }); }); if (typeof purgeProject === "function") purgeProject(p.id); });
    scheduleRender();
  };
  const rowOf = el => (el && el.closest ? el.closest(ROW_SEL) : null);
  document.addEventListener("contextmenu", e => {
    const row = rowOf(e.target); if (!row || isTyping(e.target) || e.shiftKey) return; // Shift+right-click keeps the browser menu
    e.preventDefault();
    if (LP.timer || LP.fired) return; // a touch long-press is in progress or just ran (it selects or sets a start date)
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
      else if ((e.key === "ArrowLeft" || e.key === "Backspace") && CM.panel && !isTyping(e.target)) runMenu("back");
      else if (e.key === "Tab") { closeMenu(); return; }
      else return;
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && !isTyping(e.target) && !modalOpen()) {
      const row = $("#viewBody .row.kb[data-id]") || (S.openId ? $(`#viewBody [data-id="${CSS.escape ? CSS.escape(S.openId) : S.openId}"]`) : null) || (S.sel.size ? $(`#viewBody [data-id="${CSS.escape(String([...S.sel][0]))}"]`) : null);
      if (!row) return; e.preventDefault(); const r = row.getBoundingClientRect(); openMenu(row.dataset.id, r.left + 24, r.top + Math.min(r.height, 28));
    }
  }, true);

  /* Long-press on touch (500 ms), as Mindwtr mobile documents it: in Focus it offers start dates (Today / Tomorrow /
     Next week / custom; no menu for a task due today or overdue); in every other task list it starts multi-select,
     then taps add or remove tasks and the bar at the top acts on them. The full menu stays on the row's Actions button. */
  const LP = { timer: null, x: 0, y: 0, id: null, fired: false };
  /** A long press on a row: on Focus (nothing selected) the start-date menu for tasks not yet due, elsewhere it starts a selection with the task. */
  function longPress(id, x, y) {
    const t = S.tasks[id]; if (!t) return;
    if (S.route === "focus" && !S.sel.size) {
      if (t.due && dateOf(t.due) <= today()) return; // due today or overdue: no start-date menu
      openMenu(id, x, y, "lpstart"); return;
    }
    S.sel.add(id); anchor = id; render();
  }
  document.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse") { LP.fired = false; return; } const row = rowOf(e.target); if (!row || isTyping(e.target) || e.target.closest("[data-act]:not([data-act='open'])")) return;
    clearTimeout(LP.timer); LP.x = e.clientX; LP.y = e.clientY; LP.id = row.dataset.id; LP.fired = false;
    LP.timer = setTimeout(() => { LP.fired = true; try { navigator.vibrate && navigator.vibrate(10); } catch (err) {} longPress(LP.id, LP.x, LP.y); }, 500);
  }, { passive: true });
  const lpCancel = () => { clearTimeout(LP.timer); LP.timer = null; };
  document.addEventListener("pointermove", e => { if (LP.timer && Math.hypot(e.clientX - LP.x, e.clientY - LP.y) > 10) lpCancel(); }, { passive: true });
  document.addEventListener("pointerup", lpCancel, { passive: true });
  document.addEventListener("pointercancel", lpCancel, { passive: true });

  /* ===
     5. Multi-select (Ctrl/Cmd-click, Shift-click range) and clipboard shortcuts
     === */
  let anchor = null, pointerInList = false;
  /** The ids of the task rows in the view, in order, each once. */
  const visibleIds = () => { const seen = new Set(); return $$("#viewBody " + ROW_SEL.split(", ").join(", #viewBody ")).map(r => r.dataset.id).filter(id => S.tasks[id] && !seen.has(id) && seen.add(id)); };
  /** Shift-click selection: every visible row from the anchor to the clicked one (just the clicked one when either is not visible). */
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
      e.preventDefault(); copy(ts.map(t => t.title).join("\n"), ts.length > 1 ? IT("interact.copiedTitles", 0, { count: ts.length }) : IT("drawer.copiedTitle"));
    } else {
      const inList = pointerInList || (document.activeElement && document.activeElement.closest && document.activeElement.closest("#viewBody")) || S.sel.size > 0;
      if (!inList) return; const ids = visibleIds(); if (!ids.length) return;
      e.preventDefault(); ids.forEach(id => S.sel.add(id)); render();
    }
  });

  /* Add an Inbox item to another task's checklist (Mindwtr): it becomes one unchecked entry; the Inbox item goes to Trash; Undo reverts both. */
  function checklistTargets(srcId, q) {
    q = String(q || "").toLowerCase().trim();
    return all().filter(t => t.id !== srcId && isOpen(t) && t.status !== "inbox" && t.status !== "reference" && (!q || (t.title || "").toLowerCase().includes(q)))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30);
  }
  /** The tasks a task can become a checklist item of, matching q, as choice buttons (title, project or status, item count), or a no-match line. */
  function checklistListHTML(srcId, q) {
    const ts = checklistTargets(srcId, q);
    return ts.length ? ts.map(t => `<button type="button" class="choice cl-pick" data-act="cl-pick" data-id="${esc(t.id)}" data-v="${esc(srcId)}"><b>${esc(t.title)}</b><span class="muted">${esc(t.projectId && S.projects[t.projectId] ? S.projects[t.projectId].name : STATUS[t.status])}${(t.steps || []).length ? " · " + IT("interact.nSteps", 0, { count: t.steps.length }) : ""}</span></button>`).join("") : `<p class="muted">${esc(IT("interact.noTargets"))}</p>`;
  }
  /** Open Convert to a checklist item: a search box and the matching tasks. */
  function checklistPicker(srcId) {
    const src = S.tasks[srcId]; if (!src) return;
    openModal(`<h2>${esc(IT("interact.toChecklistTitle"))}</h2><p class="sub">${esc(IT("interact.toChecklistSub", 0, { title: src.title }))}</p>
      <input class="ctl" id="clSearch" type="search" placeholder="${esc(IT("interact.findTask"))}" aria-label="${esc(IT("interact.findTask"))}" autocomplete="off" data-src="${esc(srcId)}">
      <div class="stack cl-list" id="clList" role="list">${checklistListHTML(srcId, "")}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("common.cancel"))}</button></div>`);
  }
  document.addEventListener("input", e => { if (e.target && e.target.id === "clSearch") { const l = $("#clList"); if (l) l.innerHTML = checklistListHTML(e.target.dataset.src, e.target.value); } });
  ACT["cl-pick"] = (el, e, c) => {
    const target = S.tasks[c.id], src = S.tasks[c.v]; if (!target || !src) return;
    const step = { id: newId(), text: src.title, done: false };
    const before = clone(target.steps || []);
    updateTask(target.id, { steps: (target.steps || []).concat([step]) });
    trashTask(src.id, { silent: true }); S.sel.delete(src.id); closeModal();
    if (S.openId === src.id) closeDrawer();
    toast(IT("interact.addedToChecklist", 0, { title: target.title }), () => { restoreTask(src.id); if (S.tasks[target.id]) updateTask(target.id, { steps: before }); });
    scheduleRender();
  };

  /* ===
     6. Swipe actions on touch rows (Mindwtr mobile): swipe right → Done / Focus; swipe left → Organize / Dates / Delete.
        Each tray button is a real button; keyboard and screen-reader users get the same actions from the row's
        "Actions" button (shown on focus) or Shift+F10, which open the context menu.
     === */
  const SW = { row: null, id: null, x: 0, y: 0, dx: 0, active: false, pid: null, suppress: 0 };
  const SWIPE_MIN = 56;
  /** Close the open swipe action tray and put its row back. */
  function closeTray() { const t = document.querySelector(".swipe-tray"); if (t) { const r = t.closest(".row"); t.remove(); if (r) r.classList.remove("swiped"); } }
  /** Open a row's swipe action tray: swiping right offers Done and Focus (Restore for a done task), left Organize, Dates and Delete. */
  function openTray(row, dir) {
    closeTray();
    const t = S.tasks[row.dataset.id]; if (!t) return;
    const done = isDoneStatus(t);
    const btn = (act, label, icon, cls = "") => `<button type="button" class="sw-b ${cls}" data-sw-act="${act}">${ic(icon)}<span>${esc(label)}</span></button>`;
    const html = dir > 0
      ? (done ? btn("restore", IT("interact.restoreInbox"), "inbox", "ok") : btn("done", IT("interact.complete"), "check", "ok") + btn("focus", VS(t, "focused") ? IT("interact.unfocusShort") : IT("interact.focusShort"), "focus", "acc"))
      : btn("organize", IT("interact.organize"), "folder") + btn("dates", IT("interact.dates"), "cal") + btn("delete", IT("interact.delete"), "trash", "danger");
    const tray = document.createElement("div"); tray.className = "swipe-tray " + (dir > 0 ? "sw-left" : "sw-right"); tray.setAttribute("role", "group");
    tray.setAttribute("aria-label", IT("interact.rowActions", 0, { title: t.title || "" })); tray.innerHTML = html;
    row.classList.add("swiped"); row.appendChild(tray);
    const f = tray.querySelector("button"); if (f) f.focus({ preventScroll: true });
  }
  /** Run a swipe tray action on a task: done, restore to Inbox, focus (an Inbox task becomes a next action), or organize / dates (the status or dates submenu at the same place) and delete. */
  function swipeAct(act, id, x, y) {
    const t = S.tasks[id]; if (!t) return; closeTray();
    if (act === "done") completeTask(id);
    else if (act === "restore") { reopenTask(id); updateTask(id, { status: "inbox" }); toast(IT("interact.restored")); }
    else if (act === "focus") { const was = VS(t, "focused"); toggleFocus(id); const n = S.tasks[id]; if (!was && VS(n, "focused") && n.status === "inbox") updateTask(id, { status: "next" }); }
    else if (act === "organize") openMenu(id, x, y, "status");
    else if (act === "dates") openMenu(id, x, y, "dates");
    else if (act === "delete") { trashTask(id, { silent: true }); toast(IT("interact.trashed", 0, { count: 1 }), () => restoreTask(id)); if (S.openId === id) closeDrawer(); }
    if (S.openId === id && S.tasks[id] && typeof renderDrawer === "function") renderDrawer();
    scheduleRender();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-sw-act]");
    if (!b && SW.suppress && Date.now() < SW.suppress && e.target.closest && e.target.closest("#viewBody .row[data-id]")) { SW.suppress = 0; e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); const row = b.closest(".row"); const r = b.getBoundingClientRect(); swipeAct(b.dataset.swAct, row && row.dataset.id, r.left, r.bottom); return; }
    if (document.querySelector(".swipe-tray")) { e.preventDefault(); e.stopImmediatePropagation(); closeTray(); } // first tap outside only closes the tray
  }, true);
  document.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch" || !isPhone()) return;
    const row = e.target.closest && e.target.closest("#viewBody .row[data-id]");
    if (!row || isTyping(e.target) || e.target.closest(".swipe-tray") || e.target.closest("[draggable='true'] .grip") || S.sel.size) return;
    Object.assign(SW, { row, id: row.dataset.id, x: e.clientX, y: e.clientY, dx: 0, active: false, pid: e.pointerId });
  }, { passive: true });
  document.addEventListener("pointermove", e => {
    if (!SW.row || e.pointerId !== SW.pid) return;
    const dx = e.clientX - SW.x, dy = e.clientY - SW.y;
    if (!SW.active) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { SW.row = null; return; } if (Math.abs(dx) < 12) return; SW.active = true; lpCancel(); }
    SW.dx = Math.max(-140, Math.min(140, dx)); SW.row.style.transform = `translateX(${SW.dx * 0.6}px)`; SW.row.classList.add("swiping");
  }, { passive: true });
  /** The end of a row swipe: puts the row back and opens the tray when it moved far enough; a click right after the gesture is ignored. */
  const swipeEnd = e => {
    if (!SW.row || (e && e.pointerId !== SW.pid)) return;
    const row = SW.row, dx = SW.dx, active = SW.active; SW.row = null;
    row.style.transform = ""; row.classList.remove("swiping");
    if (active) SW.suppress = Date.now() + 450; // a click that some browsers send after the gesture must not open the task
    if (active && Math.abs(dx) >= SWIPE_MIN && row.isConnected) openTray(row, dx > 0 ? 1 : -1);
  };
  document.addEventListener("pointerup", swipeEnd, { passive: true });
  document.addEventListener("pointercancel", e => { if (SW.row && e.pointerId === SW.pid) { SW.row.style.transform = ""; SW.row.classList.remove("swiping"); SW.row = null; } }, { passive: true });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && document.querySelector(".swipe-tray")) { closeTray(); e.stopImmediatePropagation(); } }, true);
  /* The accessible alternative: a per-row Actions button (visually hidden until focused) opening the same context menu. */
  ACT["row-menu"] = (el, e, c) => { e.stopPropagation(); const r = el.getBoundingClientRect(); openMenu(c.id, r.left, r.bottom); };

  /* ===
     7. Drag a task row onto a sidebar project (move it there) or a sidebar context (add the context).
        Mindwtr: "Moved to …" toast with Undo; archived projects don't accept drops. Keyboard alternative:
        the task menu's "Move to project" and "Add context or tag".
     === */
  const TD = { ids: null, mine: false };
  /** The sidebar drop target under el for dragged tasks: a status list, an open project or an area, as {el, kind, v}, or null. */
  const sideTarget = el => { const st = el.closest && el.closest("#side .nav[data-route]"); if (st && typeof STATUS_DROP !== "undefined" && STATUS_DROP[st.dataset.route]) return { el: st, kind: "status", v: st.dataset.route }; const pj = el.closest && el.closest("#side [data-proj-drag]"); if (pj) { const p = S.projects[pj.dataset.projDrag]; return p && p.status !== "archived" && !p.deletedAt ? { el: pj, kind: "project", v: p.id } : null; } const cx = el.closest && el.closest("#side [data-ctx-drop]"); return cx ? { el: cx, kind: "context", v: cx.dataset.ctxDrop } : null; };
  const tdClear = () => $$("#side .td-over").forEach(x => x.classList.remove("td-over"));
  /** Drop dragged tasks on a status list, a project (with an undo toast) or an area. → whether anything moved. */
  function dropTasks(ids, kind, v) {
    const ts = ids.map(id => S.tasks[id]).filter(Boolean); if (!ts.length) return false;
    if (kind === "status") return typeof dropOnStatus === "function" && dropOnStatus(ts, v); // js/projects/project-menu.js
    if (kind === "project") {
      const p = S.projects[v]; if (!p || p.status === "archived") return false;
      const prev = ts.map(t => [t.id, t.projectId || null, t.sectionId || null, t.status]);
      const moving = ts.filter(t => t.projectId !== v); if (!moving.length) return false;
      moving.forEach(t => updateTask(t.id, { projectId: v }));
      toast(IT("interact.movedTo", 0, { count: moving.length, where: p.name }), () => prev.forEach(([id, pid, sid, st]) => { if (!S.tasks[id]) return; updateTask(id, { projectId: pid, status: st }); if (sid) updateTask(id, { sectionId: sid }); }));
    } else {
      const add = ts.filter(t => !(t.contexts || []).includes(v)); if (!add.length) return false;
      add.forEach(t => updateTask(t.id, { contexts: (t.contexts || []).concat([v]) }));
      toast(IT("interact.addedContext", 0, { ctx: v, count: add.length }), () => add.forEach(t => { if (S.tasks[t.id]) updateTask(t.id, { contexts: (S.tasks[t.id].contexts || []).filter(x => x !== v) }); }));
    }
    if (S.openId && typeof renderDrawer === "function" && S.tasks[S.openId]) renderDrawer();
    scheduleRender(); return true;
  }
  /* The row the pointer went down on is the one being dragged: when the page scrolls between the press and the drag start
     (a drag towards a day further down Upcoming), the drag can start on the row that is now under the pointer instead. */
  const PRESS_ROW_SEL = '#viewBody .row[data-id][draggable="true"]';
  let downRow = null;
  document.addEventListener("pointerdown", e => { downRow = e.button === 0 && e.target.closest ? e.target.closest(PRESS_ROW_SEL) : null; }, true);
  document.addEventListener("pointerup", () => { downRow = null; }, true);
  document.addEventListener("dragstart", e => {
    let row = e.target.closest && e.target.closest(PRESS_ROW_SEL); if (row && downRow && downRow !== row && downRow.isConnected) row = downRow;
    if (!row || !S.tasks[row.dataset.id]) return;
    const id = row.dataset.id; TD.ids = S.sel.has(id) && S.sel.size > 1 ? [...S.sel].filter(x => S.tasks[x]) : [id];
    try { e.dataTransfer.effectAllowed = "move"; if (!e.dataTransfer.getData("text/plain")) e.dataTransfer.setData("text/plain", id); e.dataTransfer.setData("application/x-trellis-task", id); } catch (err) {}
    document.body.classList.add("task-dragging"); if (!S.dragging) { S.dragging = true; TD.mine = true; }
  });
  document.addEventListener("dragover", e => {
    if (!TD.ids) return; const tg = sideTarget(e.target); tdClear(); if (!tg) return;
    e.preventDefault(); try { e.dataTransfer.dropEffect = "move"; } catch (err) {} tg.el.classList.add("td-over");
  });
  document.addEventListener("drop", e => {
    if (!TD.ids) return; const tg = sideTarget(e.target); const ids = TD.ids; tdClear(); if (!tg) return;
    e.preventDefault(); tdEnd(); if (ids.length > 1) bulkGate(ids.length, () => dropTasks(ids, tg.kind, tg.v)); else dropTasks(ids, tg.kind, tg.v);
  });
  const tdEnd = () => { TD.ids = null; tdClear(); document.body.classList.remove("task-dragging"); if (TD.mine) { TD.mine = false; S.dragging = false; scheduleRender(); } };
  document.addEventListener("dragend", () => { if (TD.ids || TD.mine || document.body.classList.contains("task-dragging")) tdEnd(); });

  /* -- exports for tests and other modules -- */
  window.Interact = { longPress, openMenu: function () { return Layers.run("interact:openMenu", openMenu, arguments, this); }, closeMenu, openTray, closeTray, swipeAct, tokenAt: (el, m) => tokenAt(el, m || mode()), candidates: (sig, m) => { const sp = SPEC[m || mode()].find(x => x.sig === sig); return sp ? candidates(sp, m || mode()) : []; }, captureSubmit, visibleIds, dropTasks, SPEC, SUGGEST_SEL };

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
  .qa-cap .qa-dest.set,.qa-cap .qa-sec.set{color:var(--fg);border-color:var(--accent)}
  .qa-cap .qa-sec{max-width:130px;width:auto;padding:3px 6px;font-size:12.5px;color:var(--muted)} .qa-cap .qa-sec[hidden]{display:none}
  @media (max-width:600px){.qa-cap .qa-dest,.qa-cap .qa-sec{max-width:92px}}
  .cm{position:fixed;z-index:85;max-height:min(70vh,460px);overflow-y:auto;min-width:210px;max-width:calc(100vw - 16px)}
  .cm[hidden]{display:none}
  .cm button{width:100%;border:0;background:none;color:var(--fg);font:inherit;cursor:pointer}
  .cm button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
  .cm .cm-l{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
  .cm .cm-more{margin-left:auto;display:inline-flex;color:var(--muted)} .cm .cm-more .i{width:14px;height:14px}
  .cm .cm-sp{display:inline-block;width:16px;flex:0 0 16px}
  .cm .cm-back{color:var(--muted)}
  .cm-h{font-size:12px;color:var(--muted);padding:6px 10px 2px}
  .cm-date{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:6px 10px;font-size:13px} .cm-date .ctl{width:auto}
  .cm-empty{font-size:12.5px;color:var(--muted);padding:6px 10px;margin:0;max-width:240px}
  .row.picked,.kcard.picked{box-shadow:inset 3px 0 0 var(--accent)}
  .cl-list{max-height:min(50vh,360px);overflow-y:auto;margin-top:8px} .cl-pick{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left} .cl-pick .muted{font-size:12px}
  .row.swiping{transition:none;z-index:1} .row[data-id]{transition:transform .18s ease}
  .row.swiped{position:relative}
  .swipe-tray{position:absolute;top:0;bottom:0;display:flex;align-items:stretch;gap:2px;z-index:2;background:var(--surface);border-radius:8px;box-shadow:var(--shadow)}
  .swipe-tray.sw-left{left:0} .swipe-tray.sw-right{right:0}
  .sw-b{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:68px;padding:4px 8px;border:0;background:var(--surface-2);color:var(--fg);font:inherit;font-size:12px;cursor:pointer}
  .sw-b.ok{color:var(--ok)} .sw-b.acc{color:var(--accent)} .sw-b.danger{color:var(--p1)}
  .sw-b:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
  .nav-ctx-drops{display:none} body.task-dragging .nav-ctx-drops{display:block}
  .nav-ctx-drops .ctx-drop{cursor:copy}
  #side .td-over{outline:2px dashed var(--accent);outline-offset:-2px;border-radius:8px;background:var(--accent-soft)}
  body.task-dragging #side [data-nav-group="projects"] .nav-items[hidden]{display:block}
  .row-acts{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;margin:-1px}
  .row-acts:focus-visible{position:static;width:auto;height:auto;clip:auto;margin:0;padding:2px 6px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--fg);font-size:12px}
  @media (pointer:coarse){.row-acts{position:static;width:auto;height:auto;clip:auto;margin:0 2px;padding:2px 6px;border:1px solid var(--line);border-radius:6px;background:none;color:var(--muted);font-size:11.5px;align-self:center;flex:none}}
  @media (max-width:700px){#viewBody .row[data-id]{touch-action:pan-y}}
  @media (pointer:coarse){.row[data-id],.kcard[data-id],.kb-card[data-id]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}}
  `);
})();
/* Round 10 wave A (w13a.*): Undo notices on/off, F2 mode, Calendar system (core.js fmtDateCal); inline-rename.js on first use */
const W13A = (() => {
  let P = null;
  /** Load js/tasks/inline-rename.js once (W13AX); a failed load can be retried. */
  const load = () => P || (P = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/tasks/inline-rename.js"; s.onload = () => res(W13AX); s.onerror = () => { P = null; rej(); }; document.head.appendChild(s); }));
  const f2Row = () => { const m = lpGet("f2Mode"); return m ? m === "row" : document.body.classList.contains("lf-mindwtr"); };
  /** A labelled select for Settings with data-act-change a, its options [[value, label]] and cur selected. */
  const sel = (a, cur, o) => `<label class="lbl">${esc(L(a))}<select class="ctl" data-act-change="${a}">${o.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  /** [id, name] of a calendar system the browser supports (its name in the interface language), else false. */
  const cal = c => { try { return new Intl.DateTimeFormat("en", { calendar: c }).resolvedOptions().calendar === c && [c, new Intl.DisplayNames([I18n.lang, "en"], { type: "calendar" }).of(c)]; } catch (e) { return 0; } };
  SETTINGS_SECTIONS.push({ id: "w13a-undo", title: () => L("toast.undo"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w13a.undo" ${lpGet("undoToasts") === false ? "" : "checked"}><span>${esc(L("w13a.undo"))}<div class="sub">${esc(L("w13a.undoSub"))}</div></span></label>` },
    { id: "w13a-f2", title: () => L("tpl.rename"), html: () => sel("w13a.f2", f2Row() ? "row" : "ed", [["row", L("w13a.f2Row")], ["ed", L("w13a.f2Ed")]]) },
    { id: "w13a-cal", title: () => L("w13a.cal"), html: () => sel("w13a.cal", S.settings.calendarSystem || "gregory", ["gregory", "persian", "islamic-umalqura", "islamic-civil", "hebrew", "buddhist", "japanese", "indian", "chinese"].map(cal).filter(Boolean)) + `<p class="muted afa-small">${esc(L("w13a.calSub"))}</p>` });
  Object.assign(SETTINGS_CATEGORY_OF, { "w13a-undo": "keyboard", "w13a-f2": "keyboard", "w13a-cal": "general" });
  ACT["w13a.undo"] = el => lpSet("undoToasts", el.checked ? null : false);
  ACT["w13a.f2"] = el => lpSet("f2Mode", el.value);
  ACT["w13a.cal"] = el => { S.settings.calendarSystem = el.value === "gregory" ? null : el.value; saveSettings(); invalidateHeader(); scheduleRender(); };
  return { load, f2Row, rename: id => (load().then(x => x.rename(id)), true), font: () => load().then(x => x.font()) };
})();
