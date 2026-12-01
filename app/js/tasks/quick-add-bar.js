/* Add-task bar: due date, reminder, repeat for the next task (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-qa-pop, w5u-qa-set-due, w5u-qa-due-in, w5u-qa-set-rem, w5u-qa-rem-in, w5u-qa-set-rep,
 *   w5u-qa-clear. Registers: AFTER, Hooks: quickadd:submitted.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const shortDay = d => parseYmd(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

  /* ======================================================================
     4. ADD-TASK BAR: DUE DATE, REMINDER, REPEAT (Microsoft To Do)
     ====================================================================== */
  const QA = () => (S.ui.w5uQa = S.ui.w5uQa || {});
  const nextMon = T => { let d = addDays(T, 1); while (parseYmd(d).getDay() !== 1) d = addDays(d, 1); return d; };
  /** The add bar's repeat choices (daily, weekdays, weekly, monthly, yearly) with labels and their recurrence fields. */
  const REPS = () => [["day", IT("repDaily", "Daily"), { freq: "day" }], ["wd", IT("repWeekdays", "Weekdays"), { freq: "week", byDay: [1, 2, 3, 4, 5] }], ["week", IT("repWeekly", "Weekly"), { freq: "week" }], ["month", IT("repMonthly", "Monthly"), { freq: "month" }], ["year", IT("repYearly", "Yearly"), { freq: "year" }]];
  /** The add bar's buttons for due date, reminder and repeat, each marked and labelled with its picked value. */
  function qaBtnsHTML() {
    const q = QA(); const rep = q.rep && REPS().find(r => r[0] === q.rep);
    const b = (k, icon, label, val) => `<button type="button" class="icon-btn w5u-qab-b ${val ? "on" : ""}" data-act="w5u-qa-pop" data-v="${k}" aria-label="${esc(val ? label + ": " + val : label)}" title="${esc(val ? label + ": " + val : label)}">${ic(icon)}</button>`;
    return b("due", "today", IT("qaDue", "Add due date"), q.due ? fmtDate(q.due) : "") + b("rem", "bell", IT("qaRem", "Remind me"), q.rem ? fmtWhen(q.rem) : "") + b("rep", "repeat", IT("qaRep", "Repeat"), rep ? rep[1] : "");
  }
  /** Chips for the due date, reminder and repeat picked in the add bar, each with a remove button. */
  function qaChipsHTML() {
    const q = QA(); const rep = q.rep && REPS().find(r => r[0] === q.rep); const out = [];
    if (q.due) out.push(`<span class="chip">${ic("today")}${esc(IT("chipDue", "Due {when}", { when: fmtDate(q.due) }))}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="due" aria-label="${esc(IT("clearDue", "Remove due date"))}">×</button></span>`);
    if (q.rem) out.push(`<span class="chip">${ic("bell")}${esc(IT("chipRem", "Remind {when}", { when: fmtWhen(q.rem) }))}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="rem" aria-label="${esc(IT("clearRem", "Remove reminder"))}">×</button></span>`);
    if (rep) out.push(`<span class="chip">${ic("repeat")}${esc(rep[1])}<button type="button" class="w5u-x" data-act="w5u-qa-clear" data-v="rep" aria-label="${esc(IT("clearRep", "Remove repeat"))}">×</button></span>`);
    return out.join("");
  }
  /** Put the add bar's buttons and chips into the quick-add form (before its help button), made once and redrawn. */
  function qaInject() {
    const f = $1("#qaForm"); if (!f) return;
    let box = f.querySelector(".w5u-qab");
    if (!box) { box = document.createElement("span"); box.className = "w5u-qab"; const help = f.querySelector('[data-act="qa-help"]'); f.insertBefore(box, help || null); const br = document.createElement("span"); br.className = "w5u-qabr"; f.insertBefore(br, box); }
    const h = qaBtnsHTML(); if (box.innerHTML !== h) box.innerHTML = h;
    let chips = $1("#w5uQaChips"); const ch = qaChipsHTML();
    if (!chips && ch) { chips = document.createElement("div"); chips.id = "w5uQaChips"; chips.className = "w5u-qachips"; f.insertAdjacentElement("afterend", chips); }
    if (chips) { if (chips.innerHTML !== ch) chips.innerHTML = ch; chips.hidden = !ch; }
    f.classList.toggle("w5u-has-extra", !!ch);
  }
  AFTER.push(() => { try { qaInject(); } catch (e) { console.error(e); } });
  document.addEventListener("focusin", e => { if (e.target && e.target.id === "qa") qaInject(); });
  function closeQaPop() { const p = $1(".w5u-qapop"); if (p) p.remove(); }
  ACT["w5u-qa-pop"] = (el, e, c) => {
    if (e && e.preventDefault) e.preventDefault(); const k = c.v; const open = $1(".w5u-qapop");
    if (open && open.dataset.k === k) { closeQaPop(); return; } closeQaPop();
    const T = today(); const now = wallNow(); const hNow = now.getHours(); let h = "";
    const o = (act, v, label, sub) => `<button type="button" data-act="${act}" data-v="${esc(v)}"><span>${esc(label)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ""}</button>`;
    if (k === "due") h = o("w5u-qa-set-due", T, IT("today", "Today"), shortDay(T)) + o("w5u-qa-set-due", addDays(T, 1), IT("tomorrow", "Tomorrow"), shortDay(addDays(T, 1))) + o("w5u-qa-set-due", nextMon(T), IT("nextWeek", "Next week"), shortDay(nextMon(T)))
      + `<label class="w5u-pick">${esc(IT("pickDate", "Pick a date"))}<input type="date" class="ctl sm" data-act-change="w5u-qa-due-in" value="${esc(QA().due || "")}"></label>`;
    else if (k === "rem") {
      const later = hNow < 21 ? `${T}T${String(Math.min(23, hNow + 3)).padStart(2, "0")}:00` : null;
      h = (later ? o("w5u-qa-set-rem", later, IT("laterToday", "Later today"), fmtTime(later.slice(11))) : "") + o("w5u-qa-set-rem", addDays(T, 1) + "T09:00", IT("tomorrow", "Tomorrow"), shortDay(addDays(T, 1)) + " " + fmtTime("09:00")) + o("w5u-qa-set-rem", nextMon(T) + "T09:00", IT("nextWeek", "Next week"), shortDay(nextMon(T)) + " " + fmtTime("09:00"))
        + `<label class="w5u-pick">${esc(IT("pickDateTime", "Pick a date and time"))}<input type="datetime-local" class="ctl sm" data-act-change="w5u-qa-rem-in" value="${esc(QA().rem || "")}"></label>`;
    } else h = REPS().map(r => o("w5u-qa-set-rep", r[0], r[1])).join("");
    const pop = document.createElement("div"); pop.className = "w5u-qapop card"; pop.dataset.k = k; pop.setAttribute("role", "menu"); pop.innerHTML = h; document.body.appendChild(pop);
    const r = el.getBoundingClientRect(); const w = Math.min(240, innerWidth - 16); pop.style.width = w + "px";
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px"; pop.style.top = (r.bottom + 6) + "px";
  };
  const qaSet = (k, v) => { QA()[k] = v; closeQaPop(); qaInject(); const q = $1("#qa"); if (q) q.focus(); };
  ACT["w5u-qa-set-due"] = (el, e, c) => qaSet("due", c.v);
  ACT["w5u-qa-due-in"] = el => { if (el.value) qaSet("due", el.value); };
  ACT["w5u-qa-set-rem"] = (el, e, c) => qaSet("rem", c.v);
  ACT["w5u-qa-rem-in"] = el => { if (el.value) qaSet("rem", el.value.slice(0, 16)); };
  ACT["w5u-qa-set-rep"] = (el, e, c) => qaSet("rep", c.v);
  ACT["w5u-qa-clear"] = (el, e, c) => { delete QA()[c.v]; qaInject(); };
  document.addEventListener("click", e => { const p = $1(".w5u-qapop"); if (p && !p.contains(e.target) && !(e.target.closest && e.target.closest('[data-act="w5u-qa-pop"]'))) p.remove(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && $1(".w5u-qapop")) { closeQaPop(); } }, true);
  /** After a quick add, give the new tasks ids the bar's due date, reminder and repeat (Hooks "quickadd:submitted"). */
  function applyQaExtras(ids) {
    const q = QA(); if (!q.due && !q.rem && !q.rep) return;
    ids.forEach(id => {
      const t = S.tasks[id]; if (!t) return; const patch = {};
      if (q.due) patch.due = q.due;
      if (q.rem) patch.reminders = (t.reminders || []).concat([{ id: newId(), type: "abs", at: q.rem }]);
      if (q.rep) { const r = REPS().find(x => x[0] === q.rep); if (r) { patch.recurrence = QuickAdd.repeatDefaults(Object.assign({ interval: 1, strategy: "strict", ends: { type: "never" } }, r[2]), S.settings); if (!patch.due && !t.due) patch.due = today(); } }
      updateTask(id, patch); if (patch.reminders && typeof remindersChanged === "function") remindersChanged(S.tasks[id]);
    });
    S.ui.w5uQa = {}; qaInject();
  }
  Hooks.on("quickadd:submitted", made => { if (made.length) applyQaExtras(made); });

  addStyle(`
  .w5u-qab{display:inline-flex;gap:0;align-items:center;flex:0 0 auto}
  .w5u-qabr{display:none}
  @media (max-width:520px){#qaForm{flex-wrap:wrap}.w5u-qabr{display:block;order:9;flex:1 0 100%;height:0}#qaForm .dict-btn{order:10;margin-left:auto}#qaForm .w5u-qab{order:10;margin-left:auto}#qaForm .dict-btn~.w5u-qab{margin-left:0}}
  .w5u-qab-b.on{color:var(--accent)}
  .w5u-qachips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 0}.w5u-qachips .chip{gap:4px}
  .w5u-x{border:0;background:none;color:var(--muted);cursor:pointer;font-size:14px;line-height:1;padding:0 2px}
  .w5u-qapop{position:fixed;z-index:80;display:flex;flex-direction:column;gap:2px;padding:6px;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow)}
  .w5u-qapop>button{display:flex;justify-content:space-between;gap:8px;border:0;background:none;color:var(--fg);font:inherit;text-align:left;padding:7px 8px;border-radius:6px;cursor:pointer}
  .w5u-qapop>button:hover,.w5u-qapop>button:focus-visible{background:var(--surface-2)}
  .w5u-pick{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);padding:6px 8px}
  `);
})();
