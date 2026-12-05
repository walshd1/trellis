/* Rebindable task keys, break message and sound, completion pitch, project completion (w5u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-brk-sound, w5u-pc-open, w5u-sum-undo. Registers: AFTER, ALERT_AFTER, Pipes: sp:settings, Layers:
 *   act:pj-complete, SOUNDS: chime. Settings written: sp (not in SYNC_KEYS).
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const W = W5U;

  /* ======================================================================
     6. SUPER PRODUCTIVITY
     ====================================================================== */
  /* 6a. SP task keys become rebindable (js/settings/key-rebinding.js Customise shortcuts). */
  const spKey = k => () => { const f = typeof KP !== "undefined" && KP.P && KP.P.superprod && KP.P.superprod.keys[k]; return f ? f() : false; };
  /** The Super Productivity tags key: Vikunja's labels picker when its preset is loaded, else the drawer of the current task. → false with no task */
  const spTags = () => { const t = curTask(); if (!t) return false; const f = typeof KP !== "undefined" && KP.P && KP.P.vikunja && KP.P.vikunja.keys.l; if (f) f(); else openDrawer(t.id); };
  const spMove = where => () => { const t = curTask(); if (!t || typeof spvMoveTask !== "function") return false; spvMoveTask(t, where); };
  const SP_ACTIONS = [
    ["spTrack", "Start or stop time tracking", () => { const t = curTask(); if (t && typeof spToggle === "function") spToggle(t.id); else if (S.settings.tracking && typeof spStop === "function") spStop(); else return false; scheduleRender(); }],
    ["spEstimate", "Estimate and time spent", () => { const t = curTask(); if (!t || typeof spDurDialog !== "function") return false; spDurDialog(t.id); }],
    ["spSchedule", "Schedule (planned date)", spKey("s")], ["spTags", "Edit tags", spTags], ["spMoveProject", "Move to project", spKey("e")],
    ["spSubtask", "Add a subtask", spKey("a")], ["spNotes", "Notes", spKey("n")], ["spBacklog", "Move to or from the backlog", spKey("B")],
    ["spMoveUp", "Move task up", spMove("up")], ["spMoveDown", "Move task down", spMove("down")], ["spMoveTop", "Move task to the top", spMove("top")], ["spMoveBottom", "Move task to the bottom", spMove("bottom")],
  ].map(a => [a[0], a[1], a[2], () => IT("k." + a[0], a[1])]);
  const MOVES = { spMoveUp: "Ctrl+Shift+ArrowUp", spMoveDown: "Ctrl+Shift+ArrowDown", spMoveTop: "Ctrl+Alt+ArrowUp", spMoveBottom: "Ctrl+Alt+ArrowDown" };
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(SP_ACTIONS, {
    standard: Object.assign({ spTrack: "y", spEstimate: "t" }, MOVES), vim: { spTrack: "Y", spEstimate: "T" },
    superprod: { spTrack: "y", spEstimate: "t", spSchedule: "s", spTags: "g", spMoveProject: "e", spSubtask: "a", spNotes: "n", spBacklog: "B" },
  });
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) {
    if (!KP.P.superprod.keys.g) KP.P.superprod.keys.g = spTags;
    KP.P.superprod.help.push(["G", IT("spTagsHelp", "Edit tags")], ["", IT("spRebindHelp", "Every task key can be changed in Settings → Keyboard → Customise shortcuts")]);
  }

  /* 6b. Break reminder: custom message and its own sound (SP-I09, SP-I10). */
  const spS = () => S.settings.sp || {};
  /** Play notes ([[freq, delay, length]]) as oscillator tones of type at volume vol on the shared audio context. → false without one */
  function tone(notes, type = "sine", vol = 0.2) {
    try {
      const ac = typeof AC !== "undefined" && AC; if (!ac) return false; const t0 = ac.currentTime;
      notes.forEach(([f, dt, len]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(vol, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + (len || 0.7)); o.connect(g); g.connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + (len || 0.7) + 0.05); });
      return true;
    } catch (e) { return false; }
  }
  /** The break reminder sound choices (app chime, bell, gong, soft tones, none) with their labels. */
  const BREAK_SOUNDS = () => [["chime", IT("bsChime", "App chime")], ["bell", IT("bsBell", "Bell")], ["gong", IT("bsGong", "Gong")], ["soft", IT("bsSoft", "Soft tones")], ["none", IT("bsNone", "No sound")]];
  /** Play the break reminder sound kind (recorded in W.sounds for tests); none plays nothing. */
  function breakSound(kind) {
    W.sounds.push("break:" + kind);
    if (kind === "none") return;
    if (kind === "bell") return tone([[880, 0, 1.6], [1760, 0, 1.2], [2640, 0.01, 0.8]], "sine", 0.16);
    if (kind === "gong") return tone([[196, 0, 2.4], [294, 0.02, 2], [392, 0.04, 1.6]], "sine", 0.2);
    if (kind === "soft") return tone([[523, 0, 0.9], [659, 0.35, 1.1]], "sine", 0.12);
    return typeof chime === "function" ? chime() : null;
  }
  window.spBreakAlertFx = hm => {
    const st = spS(); breakSound(st.breakSound || "chime");
    const msg = Pipes.run("break:msg", st.breakMsg || "", hm).trim();
    if (typeof sysNotify === "function") sysNotify(IT("breakTitle", "Time for a break"), msg || IT("breakBody", "You've been working for {time} without a break.", { time: hm }));
  };
  ALERT_AFTER.push(() => { // the break card (js/tasks/time-tracking.js) gets the custom message
    const msg = (spS().breakMsg || "").trim();
    $all(".alert.sp-break").forEach(c => { if (!msg || c.querySelector(".w5u-brkmsg")) return; const k = c.querySelector(".a-k"); if (k) k.insertAdjacentHTML("afterend", `<div class="w5u-brkmsg">${esc(msg)}</div>`); });
  });
  Pipes.add("sp:settings", h => {
    const i = h.indexOf("<h3>Break reminder</h3>"); if (i < 0) return h; const j = h.indexOf("</section>", i); if (j < 0) return h;
    const st = spS();
    const extra = `<label class="lbl sp-fl w5u-brk">${esc(IT("breakMsgL", "Break message"))}<input class="ctl sm" maxlength="200" data-act-change="sp-set" data-k="sp.breakMsg" data-type="str" value="${esc(st.breakMsg || "")}" placeholder="${esc(IT("breakMsgPh", "Stand up, stretch, drink some water"))}"></label>
        <label class="lbl sp-fl w5u-brk">${esc(IT("breakSoundL", "Break sound"))}<select class="ctl sm" data-act-change="w5u-brk-sound">${BREAK_SOUNDS().map(([v, l]) => `<option value="${v}" ${(st.breakSound || "chime") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    return h.slice(0, j) + extra + h.slice(j);
  });
  ACT["w5u-brk-sound"] = el => { S.settings.sp = Object.assign({}, S.settings.sp || {}, { breakSound: el.value }); saveSettings(); breakSound(el.value); };

  /* 6c. Rising pitch for completions in a row (SP-D13): each completion within two minutes of the last goes up a semitone. */
  const STREAK = { n: 0, at: 0 };
  window.w5uDonePitch = () => {
    const now = Date.now(); STREAK.n = now - STREAK.at <= 120000 ? Math.min(12, STREAK.n + 1) : 0; STREAK.at = now;
    const p = S.settings.doneSoundRise === false ? 1 : Math.pow(2, STREAK.n / 12); W.pitches.push(p); return p;
  };
  /* chime(opts): opts.pitch raises every note (consecutive completions); unchanged when called without options. */
  SOUNDS.chime = function (o) {
    o = o || {}; if (!S.settings.sound) return; const pitch = o.pitch || 1;
    tone([[784 * pitch, 0], [1175 * pitch, 0.16], [1568 * pitch, 0.32]], "sine", 0.22);
  };

  /* 6d. Complete project: choose what happens to the open tasks, then a summary (SP-A16). */
  const projOf = () => { const m = /^project-(.+)$/.exec(S.route || ""); return m && S.projects[m[1]]; };
  const openOf = p => all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference");
  /** The project-complete dialog's line saying where the n open tasks go (Inbox or another project); null for other choices. */
  const choiceText = (n, v) => v === "inbox" ? IT("pcInbox", "Its {count} open tasks move to the Inbox.", { count: n }) : /^p:/.test(v || "") && S.projects[v.slice(2)] ? IT("pcProj", "Its {count} open tasks move to {name}.", { count: n, name: S.projects[v.slice(2)].name }) : null;
  AFTER.push(() => {
    const conf = $1(".pj-pop .pj-confirm"); const p = projOf(); if (!conf || !p) return;
    if (!$1('.pj-pop [data-act="pj-complete"]')) return;
    const open = openOf(p); if (!open.length || $1(".pj-pop .w5u-pcopen")) return;
    const v = S.ui.w5uPcOpen || "done";
    const others = activeProjects().filter(x => x.id !== p.id && !x.deletedAt).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    conf.insertAdjacentHTML("afterend", `<label class="lbl w5u-pcopen">${esc(IT("pcQ", "What should happen to the open tasks?"))}<select class="ctl sm" data-act-change="w5u-pc-open"><option value="done" ${v === "done" ? "selected" : ""}>${esc(IT("pcDone", "Mark them done"))}</option><option value="inbox" ${v === "inbox" ? "selected" : ""}>${esc(IT("pcToInbox", "Move them to the Inbox"))}</option>${others.length ? `<optgroup label="${esc(IT("pcToProj", "Move them to a project"))}">${others.map(x => `<option value="p:${esc(x.id)}" ${v === "p:" + x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`);
    const txt = choiceText(open.length, v); if (txt) conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + txt;
  });
  ACT["w5u-pc-open"] = el => { S.ui.w5uPcOpen = el.value; const p = projOf(); const conf = $1(".pj-pop .pj-confirm"); if (!p || !conf) return; const n = openOf(p).length; conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + (choiceText(n, el.value) || IT("pcMarked", "Its {count} open tasks will be marked done.", { count: n })); };
  /** A finished project's numbers: total tasks, done, cancelled, tracked seconds and the span from first to last activity. */
  function projStats(p) {
    const ts = all().filter(t => t.projectId === p.id && t.status !== "reference");
    const sec = t => (typeof spTotalSec === "function" ? spTotalSec(t) : (t.timeSpent || 0) * 60) || 0;
    return { total: ts.length, done: ts.filter(t => isDoneStatus(t) && !t.cancelled).length, secs: ts.reduce((a, t) => a + sec(t), 0), days: p.createdAt ? Math.max(1, Math.round((Date.now() - p.createdAt) / 864e5)) : null };
  }
  /** The "project is done" summary dialog: tiles for done, cancelled, time tracked and days, where the open tasks moved, and Close. */
  function summaryHTML(p, st, moved, dest) {
    const h = Math.floor(st.secs / 3600), m = Math.round((st.secs % 3600) / 60);
    const tile = (v, l) => `<div class="w5u-tile"><b class="mono">${esc(v)}</b><span class="muted">${esc(l)}</span></div>`;
    return `<h2>${esc(IT("sumTitle", "“{name}” is complete", { name: p.name }))}</h2><p class="sub">${esc(IT("sumSub", "Nice work. Here is what went into it."))}</p>
      <div class="w5u-tiles">${tile(String(st.done), IT("sumDone", "tasks done"))}${tile(st.secs ? (h ? `${h}h ${m}m` : `${m}m`) : "0m", IT("sumTime", "time tracked"))}${st.days != null ? tile(String(st.days), IT("sumDays", "days since it started")) : ""}</div>
      ${moved ? `<p>${esc(dest === "inbox" ? IT("sumMovedInbox", "{count} open tasks moved to the Inbox.", { count: moved }) : IT("sumMovedProj", "{count} open tasks moved to {name}.", { count: moved, name: dest }))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="w5u-sum-undo" data-id="${esc(p.id)}">${esc(IT("sumReopen", "Reactivate project"))}</button><button type="button" class="btn" data-act="nav" data-route="projects">${esc(IT("sumProjects", "Go to Projects"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("sumClose", "Done"))}</button></div>`;
  }
  if (ACT["pj-complete"]) Layers.add("act:pj-complete", (args, inner) => {
      const el = args[0], e = args[1], c = args[2]; const p = projOf(); if (!p) return inner(args);
      const v = S.ui.w5uPcOpen || "done"; S.ui.w5uPcOpen = null; const open = openOf(p); let moved = 0, dest = null;
      if (v !== "done" && open.length) {
        const tgt = /^p:/.test(v) ? S.projects[v.slice(2)] : null;
        open.forEach(t => updateTask(t.id, tgt ? { projectId: tgt.id, sectionId: null } : { projectId: null, sectionId: null, status: "inbox" }));
        moved = open.length; dest = tgt ? tgt.name : "inbox";
      }
      const r = inner(args);
      if (S.projects[p.id] && S.projects[p.id].status === "archived") openModal(summaryHTML(p, projStats(p), moved, dest));
      return r;
  });
  ACT["w5u-sum-undo"] = (el, e, c) => { closeModal(); if (typeof reactivateProject === "function") reactivateProject(c.id); };

  addStyle(`
  .w5u-brkmsg{font-weight:600;margin:2px 0}
  .w5u-pcopen{margin:6px 0}
  .w5u-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:10px 0}
  .w5u-tile{display:flex;flex-direction:column;gap:2px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)}.w5u-tile b{font-size:20px}
  `);
})();
