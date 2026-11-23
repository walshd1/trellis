/* Checklist: an item added with Alt+Enter and left empty is dropped when the drawer closes or switches task (prefix w9u). */
"use strict";
(() => {
  const W = window.W9U = { test: {} }; // the merged test hook: wave9-ui.js's other files add to it
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     9. CHECKLIST: Alt+Enter THEN Esc LEAVES NO EMPTY ITEM (Mindwtr A23)
     ====================================================================== */
  // An item added with Alt+Enter and left empty is removed when focus leaves it (js/wave7-ui.js); Esc closes the whole drawer
  // first, so that check found no open task. Closing the drawer now drops such items too.
  function dropNewEmptySteps() {
    const ns = window.W7U && W7U.newSteps; const t = S.openId && S.tasks[S.openId]; if (!ns || !ns.size || !t || !Array.isArray(t.steps)) return;
    const val = sid => { const el = $1(`#drawer input[data-f="stepText"][data-sid="${CSS.escape(sid)}"]`); return el ? el.value : null; };
    const gone = t.steps.filter(s => ns.has(s.id) && !String(val(s.id) ?? s.text ?? "").trim()).map(s => s.id);
    if (!gone.length) return; gone.forEach(id => ns.delete(id)); updateTask(t.id, { steps: t.steps.filter(s => !gone.includes(s.id)) });
  }
  W.dropNewEmptySteps = dropNewEmptySteps;
  if (typeof closeDrawer === "function" && !closeDrawer.w9u) {
    closeDrawer = (orig => { const f = function () { try { dropNewEmptySteps(); } catch (e) { console.error(e); } return orig.apply(this, arguments); }; f.w9u = true; return f; })(closeDrawer); // eslint-disable-line no-global-assign
  }
  if (typeof openDrawer === "function" && !openDrawer.w9u) { // switching to another task counts as leaving it
    openDrawer = (orig => { const f = function (id) { try { if (S.openId && id !== S.openId) dropNewEmptySteps(); } catch (e) { console.error(e); } return orig.apply(this, arguments); }; f.w9u = true; return f; })(openDrawer); // eslint-disable-line no-global-assign
  }
})();
