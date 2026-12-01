/* Confirm before deleting, a Microsoft To Do switch (Hooks "task:beforeTrash"; prefix fd).
 * Loads at start-up (an index.html script).
 * Registers: SETTINGS_SECTIONS, Hooks: task:beforeTrash.
 * Tests: fixes-data.smoke.js.
 */
"use strict";
(() => {
  const W = FDX;
  const FD = LXP("fd.");
  const { sw } = W._h;

  /* ======================================================================
     6. Confirm before deleting (Microsoft To Do toggle; off by default because deletes already offer Undo)
     ====================================================================== */
  SETTINGS_SECTIONS.push({ id: "fd-del", title: () => FD("delTitle", "Deleting"), html: () => sw("confirmDelete", S.settings.confirmDelete === true, FD("confirmDel", "Confirm before deleting"), FD("confirmDelSub", "Delete buttons ask for a second click, and delete keys for a second press, before a task moves to Trash.")) });
  const confirmOn = () => S.settings.confirmDelete === true;
  const DEL_SEL = '[data-act="d-trash"], [data-act="bulk-trash"], #ctxMenu [data-cm="trash"], [data-sw-act="delete"]';
  const ARM_MS = 4000;
  /** Arm a delete button for confirmation: it turns red and says "Confirm delete" for a few seconds, then goes back. */
  function arm(el) {
    const old = el.innerHTML, hadDanger = el.classList.contains("danger"), oldLabel = el.getAttribute("aria-label");
    el.dataset.fdArmed = String(Date.now()); el.classList.add("danger", "fd-armed");
    el.innerHTML = `${ic("trash")}<span>${esc(FD("confirmBtn", "Confirm delete"))}</span>`; el.setAttribute("aria-label", FD("confirmBtn", "Confirm delete"));
    setTimeout(() => { if (el.isConnected && el.dataset.fdArmed) { delete el.dataset.fdArmed; el.innerHTML = old; el.classList.remove("fd-armed"); if (!hadDanger) el.classList.remove("danger"); if (oldLabel == null) el.removeAttribute("aria-label"); else el.setAttribute("aria-label", oldLabel); } }, ARM_MS);
  }
  window.addEventListener("click", e => {
    if (!confirmOn()) return;
    const el = e.target && e.target.closest ? e.target.closest(DEL_SEL) : null; if (!el || el.disabled) return;
    if (el.dataset.fdArmed && Date.now() - +el.dataset.fdArmed < ARM_MS) { delete el.dataset.fdArmed; return; } // second click goes through
    e.preventDefault(); e.stopImmediatePropagation(); arm(el);
  }, true);
  let keyArm = null;
  Hooks.on("task:beforeTrash", ({ id, opts }) => {
    const ev = typeof window !== "undefined" ? window.event : null; const t = S.tasks[id];
    if (confirmOn() && ev && ev.type === "keydown" && !(opts && opts.confirmed) && t && !t.deletedAt) {
      if (!(keyArm && keyArm.id === id && Date.now() - keyArm.at < ARM_MS)) { keyArm = { id, at: Date.now() }; try { toast(FD("keyConfirm", "Press the key again to move “{title}” to Trash", { title: (t.title || "").slice(0, 40) })); } catch (e) { console.error(e); } return false; }
      keyArm = null;
    }
  });

  addStyle(`
  .fd-armed{font-weight:600}
  `);
})();
