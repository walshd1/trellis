/* Mind Sweep and Paste list (brain dump), prefix fl, data-do sweep-*, bd-*: the trigger-list sweep by area, each line
   captured to the inbox and then Clarify; and pasting or loading a list (one task per line, bullets and checkboxes cleaned,
   QuickAdd syntax per line, a preview to pick from, AI splitting of free text). Clean-room implementation from Mindwtr's
   user documentation (behaviour only).
   Loads lazily (lazy, loaded by js/review/flows.js Lazy.group("sweep")), not at start-up: on first use (ACT.mindsweep,
   ACT.braindump, a sweep-* or bd-* button) or when the browser is idle.
   Uses Flows (DO, b, mShow, plural, aiErr, startClarify). Registers: ACT mindsweep, braindump; DO sweep-open,
   sweep-nav, sweep-finish, sweep-process, bd-lines, bd-add, bd-file, bd-ai. Strings: I7 source strings.
   Tests: ui-flows.smoke.js, inbox-mode.smoke.js, wave7-data.smoke.js, features.smoke.js, html-tag.smoke.js (HT-54). */
"use strict";
(() => {
  const F = Flows; // the eager core, js/review/flows.js
  const { DO, aiErr, b, mShow, plural, startClarify } = F;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  DO["sweep-open"] = () => openSweep();

  /* ---------- MIND SWEEP ---------- */
  const SWEEP = [
    { area: "Work", prompts: [I7s("Commitments to your boss or team"), I7s("Projects started but not finished"), I7s("Emails, calls or messages to return"), I7s("Meetings to prepare for or follow up"), I7s("Reports, budgets or admin coming due")] },
    { area: "Home", prompts: [I7s("Repairs and maintenance"), I7s("Bills, banking and paperwork"), I7s("Shopping and supplies to restock"), I7s("Chores and cleaning"), I7s("Car, garden or appliances")] },
    { area: "People", prompts: [I7s("Calls to return"), I7s("Promises to family or friends"), I7s("Birthdays, gifts and cards"), I7s("Things to ask or tell someone"), I7s("People to thank or reconnect with")] },
    { area: "Errands", prompts: [I7s("Pickups and drop-offs"), I7s("Appointments to book"), I7s("Returns and exchanges"), I7s("Things to buy in town")] },
    { area: "Someday", prompts: [I7s("Places to visit"), I7s("Skills to learn"), I7s("Books, films or courses"), I7s("Things to build or make"), I7s("Ideas you keep coming back to")] },
  ];
  let SW = null;
  function openSweep() { SW = { i: 0, vals: {}, made: null }; renderSweep(); }
  ACT.mindsweep = () => openSweep();
  const sweepLines = v => String(v || "").split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  function sweepHarvest() { $$("#modalWrap [data-sw]").forEach(el => { SW.vals[el.dataset.sw] = el.value; }); }
  function sweepCount() { return Object.values(SW.vals).reduce((n, v) => n + sweepLines(v).length, 0); }
  /** Draw Mind Sweep: the trigger prompts page by page with a box for what they bring to mind (Back / Next / Add to inbox), or once done what was captured, with Process inbox now. */
  function renderSweep() {
    if (SW.made) {
      const by = SW.made;
      const total = Object.values(by).reduce((n, x) => n + x, 0);
      mShow("sweep", String(html`<div class="fl-zero">${icH("sweep", "i")}<h2>${I7s("Mind sweep done")}</h2><p class="sub">${total ? I7("captured", "Captured {items} to your inbox.", { items: plural(total, "item") }) : I7s("Nothing captured this time. That's a clear head.")}</p>
        ${total ? html`<div class="fl-chips" style="justify-content:center;margin-bottom:8px">${Object.entries(by).filter(([, n]) => n).map(([a, n]) => html`<span class="chip">${I7s(a)}: ${n}</span>`)}</div>` : ""}
        <div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-act="close-modal">Done</button>${raw(total ? b("sweep-process", "Process inbox now", { cls: "primary", icon: "arrowr" }) : "")}</div></div>`));
      return;
    }
    const a = SWEEP[SW.i];
    mShow("sweep", String(html`<div class="fl-top"><span>${I7("sweepOf", "Mind sweep · {n} of {total}", { n: SW.i + 1, total: SWEEP.length })}</span><button type="button" class="icon-btn fl-x" data-act="close-modal" aria-label="Close">${icH("x")}</button></div>
      <ol class="fl-prog">${SWEEP.map((x, i) => html`<li class="${i < SW.i ? "done" : ""} ${i === SW.i ? "on" : ""}"><span>${i < SW.i ? "✓" : i + 1}</span><b>${I7s(x.area)}</b></li>`)}</ol>
      <h2>${I7s(a.area)}</h2><p class="sub">${I7s("Write anything these bring to mind, one item per line. Don't organize yet; it all goes to your inbox.")}</p>
      <div class="fl-sw">${a.prompts.map((p, j) => html`<label class="fl-field"><b>${I7s(p)}</b><textarea class="ctl" data-sw="${SW.i}-${j}" rows="2" aria-label="${I7s(p)}">${SW.vals[`${SW.i}-${j}`] || ""}</textarea></label>`)}</div>
      <div class="fl-foot">${raw(SW.i ? b("sweep-nav", "Back", { v: -1 }) : "")}<span class="sp"></span><span class="muted" style="font-size:12px" id="flSwCount">${I7("soFar", "{items} so far", { items: plural(sweepCount(), "item") })}</span>${raw(SW.i < SWEEP.length - 1 ? b("sweep-nav", "Next", { cls: "primary", v: 1 }) : b("sweep-finish", "Add to inbox", { cls: "primary", icon: "inbox" }))}</div>`));
    const f = $("#modalWrap [data-sw]"); if (f) f.focus();
  }
  DO["sweep-nav"] = (el) => { sweepHarvest(); SW.i = Math.max(0, Math.min(SWEEP.length - 1, SW.i + +el.dataset.v)); renderSweep(); };
  /** Finish the Mind Sweep: every line typed under a prompt becomes an inbox task (QuickAdd syntax), counted by area for the
   * summary screen. */
  DO["sweep-finish"] = () => {
    sweepHarvest(); const by = {};
    SWEEP.forEach((a, i) => a.prompts.forEach((p, j) => sweepLines(SW.vals[`${i}-${j}`]).forEach(line => {
      const t = quickAdd(line, { status: "inbox" }, { silent: true });
      if (t) by[a.area] = (by[a.area] || 0) + 1;
    })));
    SW.made = by; renderSweep();
  };
  DO["sweep-process"] = () => { closeModal(); startClarify(); };

  /* ---------- PASTE LIST / BRAIN DUMP ---------- */
  let BD = null;
  /** Mindwtr paste rule: any blank line → one task (lines joined); otherwise one task per non-blank line. */
  function pasteSplit(text) {
    const t = String(text || "").replace(/\r\n?/g, "\n").replace(/^\s*\n|\n(?<!\n\s*?\n)\s*$/g, "");
    const lines = t.split("\n").map(l => l.trim());
    if (!lines.some(Boolean)) return { single: false, items: [] };
    if (lines.some(l => !l)) return { single: true, items: [lines.filter(Boolean).join(" ")] };
    return { single: false, items: lines.filter(Boolean) };
  }
  /** Open Paste a list: a text box (or a .txt file) whose lines become tasks, or one task when the text has a blank line, with a live hint, Add each line and Sort it out with AI. */
  function openDump() {
    BD = { preview: null, source: null };
    mShow("dump", String(html`<h2>${I7s("Paste a list")}</h2><p class="sub">${I7s("Paste a list or type everything on your mind. With no blank lines, each line becomes its own task; if the text has a blank line, it's kept as one task. Quick-add syntax works on each line.")}</p>
      <div class="stack"><textarea class="ctl" id="flBdText" style="min-height:170px;font:inherit" aria-label="${I7s("List to add")}" placeholder="${I7("bdPh", "Call plumber about the leak tomorrow\nBuy a birthday gift for Ana\nMaybe learn Spanish")}"></textarea>
      <div class="fl-hint" id="flBdHint">${I7s("Nothing to add yet.")}</div>
      <div id="flBdOut"></div>
      <div class="row-btns" id="flBdBtns" style="margin-top:0"><label class="btn" style="margin-right:auto;cursor:pointer">${icH("note")}${I7s("Import .txt file")}<input type="file" accept=".txt,text/plain" hidden data-act-change="fl-change" data-do="bd-file"></label><button type="button" class="btn" data-act="close-modal">Cancel</button>${raw(b("bd-lines", "Add each line", { id: "x", attrs: ' id="flBdAdd"' }))}${raw(CAP.sample && aiOn() ? b("bd-ai", "Sort it out with AI", { cls: "primary", icon: "spark" }) : "")}</div></div>`));
    const ta = $("#flBdText");
    if (ta) { ta.focus(); ta.addEventListener("input", bdHint); }
  }
  /** Update Paste a list's hint: how many tasks the text adds, or that it becomes one task. */
  function bdHint() {
    const h = $("#flBdHint"); const add = $("#flBdAdd"); if (!h) return;
    const r = pasteSplit(($("#flBdText") || {}).value);
    h.textContent = !r.items.length ? "Nothing to add yet." : r.single ? I7s("This text has a blank line, so it will be added as one task.") : `This adds ${plural(r.items.length, "task")}, one per line.`;
    if (add) add.innerHTML = r.single ? I7s("Add as one task") : r.items.length > 1 ? `Add ${r.items.length} tasks` : "Add each line";
  }
  ACT.braindump = () => openDump();
  /** Add each line as a task through quick add (defaults: Inbox), with one undo toast. → the tasks made. */
  function addLines(items, defaults = { status: "inbox" }) {
    const made = [];
    items.forEach(line => { const t = quickAdd(line, defaults, { silent: true }); if (t) made.push(t); });
    if (made.length) toast(`Added ${plural(made.length, "task")}`, () => made.forEach(t => purgeTask(t.id)));
    return made;
  }
  /** Paste list's Add: split the text into tasks by the paste rule and add them to the inbox; toasts when it is empty. */
  DO["bd-lines"] = () => {
    const r = pasteSplit(($("#flBdText") || {}).value);
    if (!r.items.length) { toast("Type or paste something first."); return; }
    closeModal(); addLines(r.items);
  };
  /** Show the parsed preview of lines (title and chips, each with a box to leave it out) before adding them. */
  function bdPreview(lines, label) {
    BD.preview = lines;
    $("#flBdOut").innerHTML = String(html`<div class="fl-box"><h4>${label}</h4><div class="fl-pv">${lines.map((l, i) => { const p = parseQuick(l); return html`<label><input type="checkbox" checked data-bd="${i}"><span><span>${p.title || l}</span><span class="qa-preview">${raw(previewChips(p))}</span></span></label>`; })}</div></div>`);
    $("#flBdBtns").innerHTML = `<button type="button" class="btn" data-act="close-modal">Cancel</button>${b("bd-add", `Add selected`, { cls: "primary", icon: "plus" })}`;
  }
  /** Add the ticked lines of the preview as inbox tasks; toasts when none is ticked. */
  DO["bd-add"] = () => {
    const pick = $$("#modalWrap [data-bd]").filter(x => x.checked).map(x => BD.preview[+x.dataset.bd]);
    if (!pick.length) { toast("Select at least one task."); return; }
    closeModal(); addLines(pick);
  };
  /** Load a text file (one task per line, at most 500) into the preview to pick from. */
  DO["bd-file"] = async (el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const text = await f.text(); el.value = "";
    const lines = text.replace(/\r\n?/g, "\n").split("\n").map(l => l.trim()).filter(Boolean).slice(0, 500);
    if (!lines.length) { toast("That file has no lines to add."); return; }
    bdPreview(lines, `${plural(lines.length, "task")} from ${f.name}`);
  };
  /** Ask the AI (CAP.sample) to split free text into tasks in the user's QuickAdd syntax (knowing their projects, contexts and
   * people); shows them in the preview, or toasts why it failed. */
  DO["bd-ai"] = async (el) => {
    const text = (($("#flBdText") || {}).value || "").trim(); if (!text) { toast("Type or paste something first."); return; }
    el.disabled = true; el.innerHTML = `${ic("spark")}Thinking…`;
    const mode = S.settings.quickAddMode || "mindwtr";
    const help = (typeof QuickAdd !== "undefined" && QuickAdd.help ? QuickAdd.help(mode) : []).map(([a, c]) => `- ${a}: ${c}`).join("\n");
    const prompt = `Turn this brain dump into separate tasks for a GTD task manager. Write each task as one line of quick-add text in the "${mode}" syntax below, adding tokens only when the text clearly implies them. Phrase each action so it starts with a verb. Merge duplicates. Reply with only a JSON array of strings.
Syntax:
${help || "- plain text titles"}
Existing projects: ${activeProjects().map(p => p.name).join(", ") || "none"}
Existing contexts: ${(S.settings.contexts || []).join(", ")}
People: ${(S.settings.people || []).map(p => p.name).join(", ") || "none"}

Brain dump:
${text.slice(0, 6000)}`;
    try {
      const arr = await CAP.sample.json(prompt, { modelTier: "default" });
      const lines = (Array.isArray(arr) ? arr : []).filter(x => typeof x === "string" && x.trim()).map(x => x.trim()).slice(0, 60);
      if (!lines.length) throw { code: "empty" };
      bdPreview(lines, I7s("Check the tasks to add"));
    } catch (e) { aiErr(e); if (el.isConnected) { el.disabled = false; el.innerHTML = `${ic("spark")}Sort it out with AI`; } }
  };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/review/flows.js until 2026-12).
addStyle(`
  .fl-pv{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto}
  .fl-pv label{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:var(--fg);cursor:pointer}
  .fl-pv input{width:17px;height:17px;accent-color:var(--accent);margin-top:2px;flex:none}
  .fl-pv .qa-preview{margin-top:3px;display:flex;flex-wrap:wrap;gap:4px}
  .fl-sw textarea{width:100%;min-height:58px;resize:vertical}
  .fl-sw .fl-field{margin-bottom:10px}
  .fl-sw .fl-field b{color:var(--fg);font-size:14px;font-weight:500}
`);
