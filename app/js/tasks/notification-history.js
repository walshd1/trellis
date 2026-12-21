/* Notification history (spv): every reminder is noted, and the bell in the header lists them.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T } = spvChecklist._h;
  const NOTE_KEY = "spvNotes";
  const notes = () => { const n = lpGet(NOTE_KEY, []); return Array.isArray(n) ? n : []; };
  { // Layers "renderAlerts" (js/tasks/reminders.js): each new alert is noted before the alerts render
    Layers.add("renderAlerts", (args, inner) => {
      try {
        const seen = new Set(notes().map(x => x.k)); const add = [];
        (S.alerts || []).forEach(a => { const k = (a.type || "task") + ":" + (a.id || a.kind || a.title) + ":" + (a.at || ""); if (seen.has(k)) return; seen.add(k); const t = a.type === "task" ? S.tasks[a.id] : null; add.push({ k, id: t ? t.id : null, title: t ? t.title : a.title || "", label: a.label || a.body || "", at: Date.now() }); });
        if (add.length) lpSet(NOTE_KEY, add.reverse().concat(notes()).slice(0, 50));
        const b = $("#spvBell"); if (b) b.classList.toggle("on", notes().some(x => !x.read));
      } catch (e) { console.error(e); }
      return inner(args);
    });
  }
  /** Add the notifications bell before the header's help button (once). */
  function bell() {
    if ($("#spvBell")) return; const help = $('.top [data-act="help"]'); if (!help) return;
    help.insertAdjacentHTML("beforebegin", `<button class="icon-btn spv-bell" id="spvBell" data-act="spv-notes" aria-label="${esc(T("notesTitle"))}" title="${esc(T("notesTitle"))}">${ic("bell")}</button>`);
  }
  if (document.body) bell(); else document.addEventListener("DOMContentLoaded", bell);
  ACT["spv-note-open"] = (el, e, c) => { closeModal(); if (c.task) openDrawer(c.id); };
  ACT["spv-notes-clear"] = () => { lpSet(NOTE_KEY, []); closeModal(); };
  Object.assign(spvChecklist._h, { NOTE_KEY, notes });

  addStyle(`
  .spv-bell.on{color:var(--accent)}
  .spv-bell.on::after{content:"";position:absolute;width:7px;height:7px;border-radius:50%;background:var(--p1);margin:-10px 0 0 10px}
  .spv-notes{list-style:none;padding:0;margin:0 0 12px;display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow:auto}
  .spv-notes li.unread b,.spv-notes li.unread a{font-weight:700}
  `);
})();
