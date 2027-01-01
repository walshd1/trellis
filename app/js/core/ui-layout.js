/* Trellis layout shell: phone tab bar + capture sheet, navigation sheet, theme (System / Light / Dark),
   docked reminder alerts, popover dismissal, and small Focus-strip tweaks.
   Structure follows Mindwtr's documented mobile navigation (bottom tabs: Inbox, Focus, Capture, Review, Menu);
   behaviour only, Trellis's own look and wording.
   Loaded by a classic script tag in index.html after ui-base.js (an inline script in the head applies the saved theme
   before first paint). Fires capture:open / capture:opened. ACT: set-theme, capture, cap-close, form:cap, search-open,
   al-fold, habits-toggle. Registers AFTER (the Focus strip habit toggle, popover placement) and ALERT_AFTER
   (dockAlerts) and the Lazy group "a11y" (js/core/a11y.js). Tests: test/ui-layout.smoke.js. */
"use strict";

/* ---------- theme (per device) ---------- */
function applyTheme(v = lpGet("theme", "system")) {
  const r = document.documentElement;
  if (v === "light" || v === "dark") r.dataset.theme = v; else delete r.dataset.theme;
  r.style.setProperty("--isw", lpGet("isw", "")); // icon weight (Settings → Theme; "" removes it)
}
applyTheme();
ACT["set-theme"] = el => { const v = el.value || el.dataset.v || "system"; lpSet("theme", v === "system" ? null : v); applyTheme(v); if (typeof refreshSettings === "function") refreshSettings(); };

/* Mindwtr densities: Comfortable, Compact, Condensed (one line per task). Trellis keeps Spacious too. */
if (!DENSITIES.includes("condensed")) DENSITIES.splice(2, 0, "condensed");

/* ---------- phone tab bar ---------- */
let tabHTML = "";
/** Draw the phone tab bar: Inbox (with its count), Focus, Capture, the configurable slot tab and More (the navigation
 * sheet); redrawn only when its markup changes. */
function renderTabbar() {
  const el = $("#tabbar"); if (!el) return;
  const r = String(S.route || ""); const navOpen = document.body.classList.contains("nav-open");
  const inbox = all().filter(t => t.status === "inbox").length;
  const T = today(); const st = S.settings; const reviewDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
  const tab = (route, icon, label, on, badge) => `<button type="button" class="tab-b ${on ? "on" : ""}" data-act="nav" data-route="${route}" ${on ? 'aria-current="page"' : ""}>${ic(icon)}<span>${esc(label)}</span>${badge ? `<b class="tab-n">${esc(badge)}</b>` : ""}</button>`;
  const h = tab("inbox", "inbox", L("nav.inbox"), !navOpen && r === "inbox", inbox || "")
    + tab("focus", "focus", L("nav.focus"), !navOpen && r === "focus", "")
    + `<button type="button" class="tab-cap" data-act="capture" aria-label="${esc(L("tab.capture"))}"><span class="tab-cap-btn">${ic("plus")}</span><span>${esc(L("tab.capture"))}</span></button>`
    + slotTab(tab, r, navOpen, reviewDue)
    + `<button type="button" class="tab-b ${navOpen ? "on" : ""}" data-act="menu" aria-expanded="${navOpen}" aria-controls="side">${ic("grid")}<span>${esc(L("tab.more"))}</span></button>`;
  if (h !== tabHTML) { tabHTML = h; el.innerHTML = h; }
}

/* Fourth slot (Mindwtr Quick Access): Review by default; any sidebar view can take its place (Settings → Sidebar). */
function slotTab(tab, r, navOpen, reviewDue) {
  const key = lpGet("tabSlot", "review");
  // (wave 12: the catalogue counts every task; the default Review slot doesn't need it)
  const cat = key !== "review" ? navCatalog() : null; const it = cat && cat.items[key];
  if (!it || key === "review") return tab("review-home", "review", L("nav.review"), !navOpen && ["review-home", "review", "daily"].includes(r), reviewDue ? "•" : "");
  return tab(it.route, it.icon, it.label, !navOpen && (r === it.route || (key === "projects" && r.startsWith("project-"))), "");
}
/* ---------- capture sheet (full screen on phones, centred card on wide screens) ---------- */
function captureDest(p) {
  if (p.newProjectName) return L("capture.newProject", { name: p.newProjectName.replace(/_/g, " ") });
  if (p.projectId && S.projects[p.projectId]) return S.projects[p.projectId].name;
  if (p.status) return STATUS[p.status] || p.status;
  return L("nav.inbox");
}
/** Update the capture sheet's preview: the parsed chips and where the task goes for one line, a count for several lines
 * (they go to the Inbox). */
function capturePreview() {
  const ta = $("#capText"); if (!ta) return;
  const v = ta.value; const lines = v.split(/\r?\n/).filter(x => x.trim());
  const pv = $("#capPreview"), dst = $("#capDest");
  if (!v.trim()) { pv.innerHTML = ""; dst.textContent = L("capture.goesTo", { where: L("nav.inbox") }); return; }
  if (lines.length > 1) { pv.innerHTML = `<span class="chip">${esc(L("capture.many", { count: lines.length }))}</span>`; dst.textContent = L("capture.goesTo", { where: L("nav.inbox") }); return; }
  const p = parseQuick(v); pv.innerHTML = previewChips(p); dst.textContent = L("capture.goesTo", { where: captureDest(p) });
}
/** Hooks "capture:open" (first thing) / "capture:opened" (once the sheet is drawn and filled): app/CONTRACT.md section 5. */
function openCapture(text = "") {
  Hooks.emit("capture:open", text);
  let w = $("#capSheet");
  if (!w) { w = document.createElement("div"); w.id = "capSheet"; w.className = "cap-wrap"; w.hidden = true; document.body.appendChild(w); w.addEventListener("click", e => { if (e.target === w) closeCapture(); }); }
  const mode = S.settings.quickAddMode || "mindwtr";
  w.innerHTML = `<form class="cap" role="dialog" aria-modal="true" aria-labelledby="capT" data-form="cap" autocomplete="off">
    <div class="cap-top"><button type="button" class="btn sm" data-act="cap-close">${esc(L("common.cancel"))}</button><h2 id="capT">${esc(L("capture.title"))}</h2><button type="submit" class="btn sm primary">${esc(L("capture.add"))}</button></div>
    <textarea id="capText" data-qa-suggest class="cap-text" rows="3" placeholder="${esc(L("capture.placeholder"))}" aria-label="${esc(L("capture.title"))}"></textarea>
    <div class="cap-dest" id="capDest" aria-live="polite"></div>
    <div class="qa-preview" id="capPreview"></div>
    <details class="cap-help"><summary>${esc(L("capture.syntax"))}</summary><div class="qa-help">${(typeof QuickAdd !== "undefined" ? QuickAdd.help(mode) : []).map(([a, b]) => `<div><code>${esc(a)}</code> ${esc(b)}</div>`).join("")}</div></details>
  </form>`;
  w.hidden = false; document.body.classList.add("cap-open"); setNavOpen(false);
  const ta = $("#capText"); ta.value = text; capturePreview(); setTimeout(() => ta.focus(), 20);
  Hooks.emit("capture:opened", text);
}
/** Close the capture sheet (focus returns to the Capture tab on a phone). Returns false when it was not open. */
function closeCapture() { const w = $("#capSheet"); if (!w || w.hidden) return false; w.hidden = true; w.innerHTML = ""; document.body.classList.remove("cap-open"); const b = $("#tabbar .tab-cap"); if (b && isPhone()) b.focus(); return true; }
/** opts.keep: stay open for the next capture (Mindwtr Shift+Enter); opts.open: open the new task in the editor (Ctrl/Cmd+Enter). */
function saveCapture(opts = {}) {
  const ta = $("#capText"); if (!ta) return;
  const v = ta.value; if (!v.trim()) { ta.focus(); return; }
  const t = quickAdd(v, { status: "inbox" });
  if (opts.keep) { ta.value = ""; ta.style.height = ""; capturePreview(); ta.focus(); return; }
  closeCapture();
  if (opts.open && t) openDrawer(t.id);
}
/** Quick-add Enter keys (Mindwtr add dialog): Enter saves; Shift+Enter saves and keeps the field open; Ctrl/Cmd+Enter saves and
    opens the editor. Shift+Enter still adds a line once the text already has several lines (pasted lists stay editable).
    Returns "save" | "keep" | "open" | null (null: let the textarea insert a newline). */
function qaKeyIntent(e, el) {
  if (e.key !== "Enter" || e.isComposing || e.altKey) return null;
  if (e.ctrlKey || e.metaKey) return "open";
  if (e.shiftKey) return /\n/.test(el.value) ? null : "keep";
  return "save";
}
ACT.capture = () => openCapture();
ACT["cap-close"] = () => closeCapture();
ACT["form:cap"] = () => saveCapture();
document.addEventListener("input", e => { if (e.target.id === "capText") { const t = e.target; t.style.height = "auto"; t.style.height = Math.min(window.innerHeight * 0.45, t.scrollHeight) + "px"; capturePreview(); } });
document.addEventListener("keydown", e => { if (e.target.id !== "capText") return; const k = qaKeyIntent(e, e.target); if (!k) return; e.preventDefault(); saveCapture({ keep: k === "keep", open: k === "open" }); });

/* ---------- phone top bar search ---------- */
ACT["search-open"] = () => { const top = $(".top"); top.classList.add("searching"); const i = $("#search"); if (i) i.focus(); };
document.addEventListener("focusout", e => { if (e.target.id === "search" && !e.target.value) setTimeout(() => { const top = $(".top"); if (top && document.activeElement !== $("#search")) top.classList.remove("searching"); }, 0); });

/* ---------- popovers / sheets: click outside and Escape close them ---------- */
document.addEventListener("click", e => {
  if ((S.ui.fpop || S.ui.ltbOpen) && !e.target.closest(".pop-wrap")) { S.ui.fpop = null; S.ui.ltbOpen = null; renderBody(); }
}, true);
/** Close the top-most transient layer; true when something closed (used by Escape in main.js). */
function closeSheets() {
  if (closeCapture()) return true;
  if (S.ui.fpop || S.ui.ltbOpen) { const v = S.ui.fpop || S.ui.ltbOpen; S.ui.fpop = null; S.ui.ltbOpen = null; renderBody(); const b = $(`[data-act="fpop"][data-v="${v}"],[data-act="ltb-more"][data-v="${v}"]`); if (b) b.focus(); return true; }
  if (document.body.classList.contains("nav-open")) { setNavOpen(false); return true; }
  const top = $(".top"); if (top && top.classList.contains("searching") && !$("#search").value) { top.classList.remove("searching"); $("#search").blur(); return true; }
  return false;
}

/* ---------- reminder alerts: a docked, collapsible stack with a count (never covers content on phones) ---------- */
ALERT_AFTER.push(() => dockAlerts());
/** Stack the reminder alerts under a header with their count that folds them (folded by default on a phone); on wider
 * screens only with two or more alerts. */
function dockAlerts() {
  const el = $("#alerts"); if (!el) return;
  const old = el.querySelector(".al-head"); if (old) old.remove();
  const n = [...el.children].filter(c => c.classList.contains("alert")).length;
  const phone = isPhone();
  if (!n || (!phone && n < 2)) { el.classList.remove("folded", "stacked"); return; }
  const folded = S.ui.alertsFolded != null ? S.ui.alertsFolded : phone;
  el.classList.add("stacked"); el.classList.toggle("folded", folded);
  el.insertAdjacentHTML("afterbegin", `<button type="button" class="al-head" data-act="al-fold" aria-expanded="${!folded}">${ic("bell")}<span>${esc(L("alerts.count", { count: n }))}</span><span class="sp"></span><span class="al-tog">${esc(folded ? L("alerts.show") : L("alerts.hide"))}</span></button>`);
}
ACT["al-fold"] = () => { const el = $("#alerts"); S.ui.alertsFolded = !(el && el.classList.contains("folded")); dockAlerts(); };
if (typeof matchMedia === "function") { try { matchMedia("(max-width: 700px)").addEventListener("change", () => { dockAlerts(); scheduleRender(); }); } catch (e) { /* the browser does not have this */ } }

/* ---------- Focus header strip (ui-sp): one line; habit counters folded by default ---------- */
ACT["habits-toggle"] = () => { lpSet("habits", !lpGet("habits", false)); scheduleRender(); };
AFTER.push(m => {
  const strip = $("#spStrip"); if (!strip) return;
  const counters = strip.querySelector(".sp-counters");
  if (!counters) return;
  const on = !!lpGet("habits", false); counters.hidden = !on; strip.classList.toggle("habits-on", on);
  if (!strip.querySelector(".sp-htog")) strip.insertAdjacentHTML("beforeend", `<button type="button" class="chip btnchip sp-htog ${on ? "on" : ""}" data-act="habits-toggle" aria-expanded="${on}">${ic("chart")}${esc(L("focus.habits", { count: counters.children.length }))}</button>`);
});

/* Keep popovers inside the main pane on wide screens (open to the right when the button sits near the left edge). */
AFTER.push(() => {
  if (isPhone()) return;
  $$(".pop").forEach(pop => { const r = pop.getBoundingClientRect(); const sc = $("#scroll"); const m = sc ? sc.getBoundingClientRect() : { left: 0 }; if (r.left < m.left + 8) pop.classList.add("pop-left"); });
});

/* Accessibility glue (package k-a11y; docs/ACCESSIBILITY.md): js/core/a11y.js, the Lazy group "a11y" (core behaviour, no
   switch), loaded when the browser is first idle after start-up. */
Lazy.group("a11y", { files: ["js/core/a11y.js", "js/core/a11y-rows.js"], eager: "idle", area: "core" });
