/* Fixture for app/test/html-tag.smoke.js (HT-68): js/views/reports.js exactly as it was before its markup moved to the html
 * tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Metrics charts, Summary report, celebration, worklog export (prefix vx).
 * Loads lazily (lazy, loaded by js/views/planner.js Lazy.group("reports")), not at start-up.
 * ACT handlers: vx-sum, vx-sum-copy, vx-sum-share, vx-sum-dl, vx-share-summary, vx-wl-export, vx-celebrate-set.
 *   Registers: BODY. Settings written: vxCelebrate (not in SYNC_KEYS).
 * Tests: features.smoke.js, views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, $all, VT, copyText, dayShort, fmtM } = W._h;
  /* ======================================================================
     Metrics charts, summary report, celebration, worklog row export (SP-FD09/10/11, SP-W06, TickTick 24)
     ====================================================================== */
  /** Small single-series line chart (SVG): values may contain null (gap). Accessible: role=img + title/desc, data table. */
  function lineChart(o) {
    const Wd = 640, Ht = 150, L0 = 76, R0 = 10, T0 = 12, B0 = 24, n = o.values.length;
    const x = i => L0 + (n <= 1 ? 0 : i * (Wd - L0 - R0) / (n - 1)); const y = v => T0 + (Ht - T0 - B0) * (1 - (v - o.min) / (o.max - o.min));
    let path = "", pen = false; o.values.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    const ticks = []; for (let v = o.min; v <= o.max; v++) ticks.push(v);
    const lbl = o.labels; const every = Math.max(1, Math.ceil(n / 6));
    const vals = o.values.filter(v => v != null); const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : null;
    const desc = avg == null ? VT("chartEmpty", "No ratings in this period.") : VT("chartDesc", "{count, plural, one {# day} other {# days}} rated, average {avg} of {max}.", { count: vals.length, avg, max: o.max });
    return `<figure class="vx-chart"><figcaption><b>${esc(o.title)}</b> <span class="muted">${esc(desc)}</span></figcaption>
      <svg viewBox="0 0 ${Wd} ${Ht}" role="img" aria-labelledby="${o.id}-t ${o.id}-d" class="vx-svg"><title id="${o.id}-t">${esc(o.title)}</title><desc id="${o.id}-d">${esc(desc)}</desc>
      ${ticks.map(v => `<line x1="${L0}" x2="${Wd - R0}" y1="${y(v)}" y2="${y(v)}" class="vx-grid"/><text x="${L0 - 6}" y="${y(v) + 4}" text-anchor="end" class="vx-ax">${esc(o.tick ? o.tick(v) : v)}</text>`).join("")}
      ${lbl.map((d, i) => i % every === 0 || i === n - 1 ? `<text x="${x(i)}" y="${Ht - 6}" text-anchor="middle" class="vx-ax">${esc(d)}</text>` : "").join("")}
      <path d="${path}" class="vx-line"/>
      ${o.values.map((v, i) => v == null ? "" : `<g class="vx-pt"><circle cx="${x(i)}" cy="${y(v)}" r="4" class="vx-dot"/><circle cx="${x(i)}" cy="${y(v)}" r="11" class="vx-hit"><title>${esc(`${o.full[i]}: ${o.tick ? o.tick(v) : v}`)}</title></circle></g>`).join("")}
      </svg></figure>`;
  }
  /** The Progress page's Impact and energy charts for the last days (Finish day → Evaluate ratings), with a table of the same data. */
  function metricsHTML(days = 30) {
    const T = today(); const met = S.settings.metrics || {}; const ds = Array.from({ length: days }, (_, i) => addDays(T, i - days + 1));
    const imp = ds.map(d => (met[d] && met[d].impact) || null), en = ds.map(d => (met[d] && met[d].energy) || null);
    const short = ds.map(d => dayShort(d)), full = ds.map(d => fmtDate(d));
    const IMP = ["Little", "Some", "Good", "Great"], EN = ["Drained", "OK", "Energized"];
    const table = `<details class="vx-tbl"><summary>${esc(VT("chartTable", "Show as a table"))}</summary><div class="sp-tw"><table class="sp-table"><thead><tr><th>${esc(VT("day", "Day"))}</th><th>${esc(VT("impact", "Impact"))}</th><th>${esc(VT("energy", "Energy"))}</th></tr></thead><tbody>${ds.map((d, i) => imp[i] || en[i] ? `<tr><td>${esc(full[i])}</td><td>${imp[i] ? esc(IMP[imp[i] - 1]) : "–"}</td><td>${en[i] ? esc(EN[en[i] - 1]) : "–"}</td></tr>` : "").join("") || `<tr><td colspan="3" class="muted">${esc(VT("chartEmpty", "No ratings in this period."))}</td></tr>`}</tbody></table></div></details>`;
    return `<div class="card vx-metrics" style="margin-top:12px"><div class="section-t">${esc(VT("metricsTitle", "Impact and energy, last {count} days", { count: days }))}</div>
      <p class="muted vx-note">${esc(VT("metricsSub", "From Finish day → Evaluate. Each dot is one day's rating."))}</p>
      ${lineChart({ id: "vxImp", title: VT("impactTrend", "Impact trend"), values: imp, labels: short, full, min: 1, max: 4, tick: v => IMP[v - 1] })}
      ${lineChart({ id: "vxEn", title: VT("energyTrend", "Energy trend"), values: en, labels: short, full, min: 1, max: 3, tick: v => EN[v - 1] })}${table}</div>`;
  }
  W.metricsHTML = metricsHTML;

  /* ---------- Summary report (TickTick Summary; SP share summary) ---------- */
  const SUM_DEF = { period: "week", group: "list", from: null, to: null, time: true, notes: false, open: false, counts: true };
  const sumOpts = () => (S.ui.vxSum = Object.assign({}, SUM_DEF, S.ui.vxSum || {}));
  /** The [from, to] dates of a Summary period: today, yesterday, this or last week, this or last month, or custom. */
  function periodRange(o) {
    const T = today(); const ws = calWeekStart(); const wkStart = d => addDays(d, -((parseYmd(d).getDay() - ws + 7) % 7));
    const dt = parseYmd(T); const mStart = ymd(new Date(dt.getFullYear(), dt.getMonth(), 1)); const lmStart = ymd(new Date(dt.getFullYear(), dt.getMonth() - 1, 1));
    switch (o.period) {
      case "today": return [T, T]; case "yesterday": return [addDays(T, -1), addDays(T, -1)];
      case "week": return [wkStart(T), T]; case "lastweek": return [addDays(wkStart(T), -7), addDays(wkStart(T), -1)];
      case "month": return [mStart, T]; case "lastmonth": return [lmStart, addDays(mStart, -1)];
      default: return [o.from || addDays(T, -6), o.to || T];
    }
  }
  /** The list a task belongs to in the Summary: its project, else its area, else No list. */
  const listName = t => { const p = S.projects[t.projectId]; return p ? p.name : t.areaId && typeof areaById === "function" && areaById(t.areaId) ? areaById(t.areaId).name : VT("noList", "No list"); };
  /** The Summary report as text: tasks completed in the period, grouped by list or by date, with time, notes, open tasks and counts as chosen. → {text, count, tracked} */
  function summaryText(o = sumOpts()) {
    const [from, to] = periodRange(o); const inR = d => d && d >= from && d <= to;
    const done = Object.values(S.tasks).filter(t => !t.deletedAt && isDoneStatus(t) && !t.cancelled && t.completedAt && inR(ymd(new Date(t.completedAt)))).sort((a, b) => a.completedAt - b.completedAt);
    const secIn = t => { if (typeof SP === "undefined" || !SP.tsdOf) return (t.timeSpent || 0) * 60 * (t.completedAt && inR(ymd(new Date(t.completedAt))) ? 1 : 0); const tsd = SP.tsdOf(t); return Object.keys(tsd).filter(inR).reduce((a, d) => a + tsd[d], 0); };
    const tracked = Object.values(S.tasks).filter(t => !t.deletedAt).reduce((a, t) => a + secIn(t), 0);
    const range = from === to ? fmtDate(from) : `${parseYmd(from).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${parseYmd(to).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    const lines = [VT("sumHead", "Summary: {range}", { range })];
    if (o.counts) lines.push(VT("sumCounts", "{count, plural, one {# task} other {# tasks}} completed", { count: done.length }) + (o.time && tracked ? " · " + VT("sumTracked", "{time} tracked", { time: fmtM(tracked / 60) }) : ""));
    const item = t => { const s = secIn(t); let l = "- " + (t.title || "Untitled") + (o.time && s >= 60 ? ` (${fmtM(s / 60)})` : ""); if (o.notes && t.notes) l += "\n  " + String(t.notes).replace(/\s+/g, " ").slice(0, 140); return l; };
    const groups = new Map(); done.forEach(t => { const k = o.group === "date" ? ymd(new Date(t.completedAt)) : listName(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort((a, b) => o.group === "date" ? a.localeCompare(b) : groups.get(b).length - groups.get(a).length || a.localeCompare(b));
    keys.forEach(k => { lines.push("", `${o.group === "date" ? fmtDate(k) + " · " + parseYmd(k).toLocaleDateString(undefined, { weekday: "long" }) : k} (${groups.get(k).length})`); groups.get(k).forEach(t => lines.push(item(t))); });
    if (!done.length) lines.push("", VT("sumNone", "Nothing completed in this period."));
    if (o.open) { const open = all().filter(t => isOpen(t) && t.status !== "reference" && t.due && inR(dateOf(t.due))); if (open.length) { lines.push("", VT("sumOpen", "Still open ({count})", { count: open.length })); open.forEach(t => lines.push("- " + t.title)); } }
    return { text: lines.join("\n"), count: done.length, tracked };
  }
  W.summaryText = summaryText;
  BODY["vx-summary"] = () => {
    const o = sumOpts(); const out = summaryText(o);
    const chk = (k, l) => `<label class="switch"><input type="checkbox" data-act-change="vx-sum" data-k="${k}" ${o[k] ? "checked" : ""}><span>${esc(l)}</span></label>`;
    return `<div class="card vx-sum"><div class="vx-sum-g">
      <label class="lbl">${esc(VT("period", "Period"))}<select class="ctl sm" data-act-change="vx-sum" data-k="period">${[["today", VT("today", "Today")], ["yesterday", VT("yesterday", "Yesterday")], ["week", VT("thisWeek", "This week")], ["lastweek", VT("lastWeek", "Last week")], ["month", VT("thisMonth", "This month")], ["lastmonth", VT("lastMonth", "Last month")], ["custom", VT("custom", "Custom dates")]].map(([v, l]) => `<option value="${v}" ${o.period === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      ${o.period === "custom" ? `<label class="lbl">${esc(VT("from", "From"))}<input type="date" class="ctl sm" value="${esc(periodRange(o)[0])}" data-act-change="vx-sum" data-k="from"></label><label class="lbl">${esc(VT("to", "To"))}<input type="date" class="ctl sm" value="${esc(periodRange(o)[1])}" data-act-change="vx-sum" data-k="to"></label>` : ""}
      <label class="lbl">${esc(VT("groupBy", "Group by"))}<select class="ctl sm" data-act-change="vx-sum" data-k="group"><option value="list" ${o.group === "list" ? "selected" : ""}>${esc(VT("byList", "List or project"))}</option><option value="date" ${o.group === "date" ? "selected" : ""}>${esc(VT("byDate", "Date completed"))}</option></select></label></div>
      <div class="hstack vx-sum-c">${chk("counts", VT("sumIncCounts", "Totals"))}${chk("time", VT("sumIncTime", "Time tracked"))}${chk("notes", VT("sumIncNotes", "Notes"))}${chk("open", VT("sumIncOpen", "Still-open tasks due in the period"))}</div>
      <textarea class="notes mono vx-sum-out" id="vxSumOut" readonly aria-label="${esc(VT("summary", "Summary"))}">${esc(out.text)}</textarea>
      <div class="row-btns" style="justify-content:flex-start"><button class="btn primary" data-act="vx-sum-copy">${ic("copy")}${esc(VT("copy", "Copy"))}</button>${navigator.share ? `<button class="btn" data-act="vx-sum-share">${esc(VT("share", "Share"))}</button>` : ""}${typeof CAP !== "undefined" && CAP.downloads ? `<button class="btn" data-act="vx-sum-dl">${esc(VT("download", "Download"))}</button>` : ""}</div></div>`;
  };
  ACT["vx-sum"] = el => { const o = sumOpts(); const k = el.dataset.k; o[k] = el.type === "checkbox" ? el.checked : el.value || null; if (k === "from" || k === "to") o.period = "custom"; S.ui.vxSum = o; renderBody(); };
  ACT["vx-sum-copy"] = () => copyText(summaryText().text, VT("sumCopied", "Summary copied"));
  ACT["vx-sum-share"] = () => { try { Promise.resolve(navigator.share({ title: VT("summary", "Summary"), text: summaryText().text })).catch(() => {}); } catch (e) {} };
  ACT["vx-sum-dl"] = () => Promise.resolve(CAP.downloads.save({ filename: `summary-${today()}.txt`, data: summaryText().text })).then(() => toast(VT("sumSaved", "Summary saved")), () => {});
  ACT["vx-share-summary"] = (el, e, c) => { S.ui.vxSum = Object.assign(sumOpts(), { period: c.v || "week" }); go("summary"); };
  // Worklog: "Share summary" in the header; export buttons on each month and week row.
  let wlRanges = {};
  /** The worklog body layer (js/views/boards.js registers it): notes each month's and week's date range for the row exports. */
  W.wlLayer = (args, inner) => {
      wlRanges = {};
      try {
        SP.worklogTree(Object.values(S.tasks).filter(t => !t.deletedAt)).forEach(Y => Y.months.forEach(M => {
          const [y, m] = M.key.split("-").map(Number); wlRanges[M.key] = [M.key + "-01", ymd(new Date(y, m, 0))];
          M.weeks.forEach(Wk => { const ds = Wk.days.map(d => d.key).sort(); if (!ds.length) return; const mon = addDays(ds[0], -((parseYmd(ds[0]).getDay() + 6) % 7)); wlRanges[M.key + "-w" + Wk.key] = [mon, addDays(mon, 6)]; });
        }));
      } catch (e) {}
      return inner(args);
  };
  /** After a worklog render (js/views/boards.js's AFTER entry): Share summary in the header, an export button on each row. */
  W.wlAfter = m => {
    if (!m || m.kind !== "worklog") return;
    const a = $1("#viewHead .vh-actions"); if (a && !a.querySelector('[data-act="vx-share-summary"]')) a.insertAdjacentHTML("afterbegin", `<button class="btn sm" data-act="vx-share-summary" data-v="week">${ic("copy")}${esc(VT("shareSummary", "Share summary"))}</button>`);
    $all('#viewBody summary[data-act="sp-wl-tog"]').forEach(s => { const r = wlRanges[s.dataset.v]; if (!r || s.querySelector(".vx-wl-x")) return; s.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm vx-wl-x" data-act="vx-wl-export" data-from="${r[0]}" data-to="${r[1]}" aria-label="${esc(VT("exportRange", "Export {from} to {to}", { from: fmtDate(r[0]), to: fmtDate(r[1]) }))}">${esc(VT("export", "Export"))}</button>`); });
  };
  ACT["vx-wl-export"] = (el, e) => { e.preventDefault(); e.stopPropagation(); if (!ACT["sp-export"]) return; S.ui.spEx = Object.assign({}, typeof SP !== "undefined" && SP.DEFAULT_EXPORT || {}, { fmt: "csv" }, S.ui.spEx || {}, { from: el.dataset.from, to: el.dataset.to }); ACT["sp-export"](); };
  // Finish day: celebration (confetti) setting + run on "Save and go home"; Share summary.
  const celebrateOn = () => S.settings.vxCelebrate !== false;
  /** After a Finish day render (js/views/boards.js's AFTER entry): the celebration switch and Share summary. */
  W.fdAfter = m => {
    if (!m || m.kind !== "finish-day") return;
    const btns = $all("#viewBody .row-btns").pop(); if (!btns || $1("#viewBody .vx-celebrate")) return;
    btns.insertAdjacentHTML("afterend", `<div class="hstack vx-celebrate"><label class="switch"><input type="checkbox" data-act-change="vx-celebrate-set" ${celebrateOn() ? "checked" : ""}><span>${esc(VT("celebrate", "Celebrate with confetti when I finish the day"))}</span></label><button class="btn sm" data-act="vx-share-summary" data-v="today">${ic("copy")}${esc(VT("shareToday", "Share today's summary"))}</button></div>`);
  };
  ACT["vx-celebrate-set"] = el => { setSetting("vxCelebrate", !!el.checked); };
  /** Celebrate the end of the day: confetti on a canvas for a few seconds (a toast instead with reduced motion); counts VX.celebrations. */
  function confetti() {
    W.celebrations++;
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { toast(VT("dayDone", "Day finished. Well done.")); return; }
    const cv = document.createElement("canvas"); cv.className = "vx-confetti"; cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv);
    const dpr = window.devicePixelRatio || 1; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; const g = cv.getContext("2d"); if (!g) { cv.remove(); return; } g.scale(dpr, dpr);
    const cs = getComputedStyle(document.documentElement); const cols = ["--accent", "--ok", "--warn", "--p2", "--p3"].map(v => cs.getPropertyValue(v).trim() || "#888");
    const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 3, r: Math.random() * 6 + 3, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6 }));
    const t0 = performance.now();
    const step = now => { const t = now - t0; g.clearRect(0, 0, innerWidth, innerHeight); ps.forEach(p => { p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.a += 0.1; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - t / 2600); g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }); if (t < 2600) requestAnimationFrame(step); else cv.remove(); };
    requestAnimationFrame(step); setTimeout(() => cv.isConnected && cv.remove(), 4000);
  }
  W.confetti = confetti;
  // Save and go home celebrates through js/views/boards.js's act:sp-fd-save layer.

  addStyle(`
  .vx-chart{margin:10px 0 0}.vx-chart figcaption{font-size:13px;margin-bottom:4px}
  .vx-svg{width:100%;height:auto;max-height:200px;display:block;overflow:visible}
  .vx-grid{stroke:var(--line);stroke-width:1}.vx-ax{fill:var(--muted);font-size:11px;font-family:var(--f-body)}
  .vx-line{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
  .vx-dot{fill:var(--accent);stroke:var(--surface);stroke-width:2}.vx-hit{fill:transparent;cursor:default}.vx-pt:hover .vx-dot{r:6}
  .vx-tbl{margin-top:8px;font-size:13px}.vx-tbl summary{cursor:pointer;color:var(--muted)}
  .vx-sum-g{display:flex;flex-wrap:wrap;gap:10px}.vx-sum-c{flex-wrap:wrap;margin:10px 0}
  .vx-sum-out{width:100%;min-height:260px;font-size:12px}
  .vx-wl-x{margin-left:8px;padding:2px 8px}
  .vx-celebrate{margin-top:10px;flex-wrap:wrap}
  .vx-confetti{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999}
  `);
})();
