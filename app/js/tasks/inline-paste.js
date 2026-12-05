/* Pasting several lines into an inline new-task field offers "Add N tasks", like the quick-add box (prefix w10u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w10u-paste.
 * Tests: wave10-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w10u.");
  const IW = LXP("w9u.");
  const W = W10U;
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     8. PASTE SEVERAL LINES INTO AN INLINE NEW-TASK FIELD (TickTick gap 8, Things gap 9)
     ====================================================================== */
  // form name → field name. Each line is submitted through the form's own handler, so it lands in the same section,
  // column, project or under the same parent as a typed task; an indented line becomes a subtask of the line above.
  const INLINE = { "pj-sec-add": "t", "pj-add-card": "t", "pj-add-row": "t", "pj-add-gantt": "t", "afd-kb-add": "t", "ox-isec-add-task": "t", "kp-subtask": "title" };
  const PASTE_MARK = /^(\s*)(?:[-*+•▪◦]\s+)?(?:\[[ xX]?\]\s+)?(?:\d{1,3}[.)]\s+)?/;
  /** Pasted text as task lines (W9U.pasteLines when loaded: list markers and blank lines removed, indentation kept). */
  const pasteLines = text => (window.W9U && W9U.pasteLines ? W9U.pasteLines(text) : String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim()).map(l => { const m = PASTE_MARK.exec(l); return (m[1] || "") + l.slice(m[0].length).trim(); }).filter(l => l.trim()));
  let IP = null;
  /** A selector that finds the same inline form again after a redraw (its data-form, data-v and data-id). */
  const formSel = f => { let s = `form[data-form="${CSS.escape(f.dataset.form)}"]`; if (f.dataset.v != null) s += `[data-v="${CSS.escape(f.dataset.v)}"]`; if (f.dataset.id != null) s += `[data-id="${CSS.escape(f.dataset.id)}"]`; return s; };
  /** The "Add N tasks" dialog body: the first 12 lines (indented as pasted), the count of the rest, and Add / Add as one task / Cancel. */
  function dialogBody(lines) {
    const prev = lines.slice(0, 12).map(l => `<li style="margin-inline-start:${Math.min(4, Math.floor(/^\s*/.exec(l)[0].length / 2)) * 16}px">${esc(l.trim())}</li>`).join("") + (lines.length > 12 ? `<li class="muted">${esc(IW("pasteMore", "{count, plural, one {and # more} other {and # more}}", { count: lines.length - 12 }))}</li>` : "");
    return `<h2>${esc(IW("pasteT", "{count, plural, one {Add # task?} other {Add # tasks?}}", { count: lines.length }))}</h2><p class="sub">${esc(IT("pasteSub", "{count, plural, one {You pasted # line.} other {You pasted # lines.}} Each line can become its own task here; an indented line becomes a subtask.", { count: lines.length }))}</p><ul class="w9u-paste-list">${prev}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="w10u-paste" data-v="edit">${esc(IW("pasteEdit", "Edit in the box"))}</button><button type="button" class="btn" data-act="w10u-paste" data-v="one">${esc(IW("pasteOne", "Add as one task"))}</button><button type="button" class="btn primary" data-act="w10u-paste" data-v="many">${esc(IW("pasteMany", "{count, plural, one {Add # task} other {Add # tasks}}", { count: lines.length }))}</button></div>`;
  }
  document.addEventListener("paste", e => {
    const el = e.target; if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || !el.closest) return;
    const f = el.closest("form[data-form]"); if (!f || !(f.dataset.form in INLINE) || el.name !== INLINE[f.dataset.form]) return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain"); const lines = pasteLines(text); if (lines.length < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const inModal = !!el.closest("#modalWrap");
    IP = { form: f, sel: formSel(f), name: f.dataset.form, field: INLINE[f.dataset.form], raw: text, lines, before: el.value, start: el.selectionStart, end: el.selectionEnd, inModal };
    if (inModal) { // the Add-a-subtask dialog: ask inside it rather than replacing it
      const old = f.querySelector(".w10u-pinl"); if (old) old.remove();
      f.insertAdjacentHTML("beforeend", `<div class="w10u-pinl w9u-paste">${dialogBody(lines).replace(/<h2>/, "<b>").replace(/<\/h2>/, "</b>")}</div>`);
    } else openModal(`<div class="w9u-paste w10u-paste">${dialogBody(lines)}</div>`);
    setTimeout(() => { const b = $1('[data-act="w10u-paste"][data-v="many"]'); if (b) b.focus(); }, 0);
  }, true);
  ACT["w10u-paste"] = (el, e, c) => {
    const P = IP; IP = null; if (!P) return;
    if (P.inModal) { const box = el.closest(".w10u-pinl"); if (box) box.remove(); } else if (typeof closeModal === "function") closeModal();
    const live = () => { const f = document.querySelector(P.sel); return f && f.isConnected ? f : P.form; };
    const submit = text => { const f = live(); const inp = f[P.field] || f.querySelector(`[name="${P.field}"]`); if (!inp) return; inp.value = text; const h = ACT["form:" + P.name]; if (typeof h === "function") h(f, new Event("submit")); };
    if (c.v === "edit") {
      const f = live(); const inp = f[P.field] || f.querySelector(`[name="${P.field}"]`); if (!inp) return;
      const flat = P.raw.replace(/\r\n?/g, "\n").split("\n").map(x => x.trim()).filter(Boolean).join(" ");
      inp.value = P.before.slice(0, P.start ?? P.before.length) + flat + P.before.slice(P.end ?? P.before.length); try { inp.focus(); const at = (P.start ?? 0) + flat.length; inp.setSelectionRange(at, at); } catch (x) {}
      return;
    }
    if (c.v === "one") { submit(P.lines.map(l => l.trim()).join(" ")); return; }
    let parent = null; const made = [];
    P.lines.forEach(l => {
      const before = new Set(Object.keys(S.tasks)); submit(l.trim());
      const nid = Object.keys(S.tasks).find(id => !before.has(id)); if (!nid) return; made.push(nid);
      if (/^\s+/.test(l) && parent && P.name !== "kp-subtask" && typeof relateTasks === "function") relateTasks(parent, nid, "subtask"); else parent = nid;
    });
    if (P.before) { const f = live(); const inp = f[P.field]; if (inp && !inp.value) inp.value = P.before; }
    W.lastPaste = made;
  };

  addStyle(`
  .w10u-pinl{margin-top:8px;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)}
  .w10u-pinl .sub{margin:4px 0 6px}
  `);
})();
