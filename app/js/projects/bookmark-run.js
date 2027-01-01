/* Project bookmarks for files and commands: opening one in the desktop app, and adding one (prefix w5b, strings w5b.* and
 * bml.*; ACT w5b-bm-run, form:w5b-bm-add). The bookmark buttons and the form are drawn by js/projects/bookmarks.js, whose
 * "w5b-bm" Lazy group loads this file on the first click.
 * bookmark {id, title, kind, target, sig: {k, s}}: the desktop shell signs it when it is added and opens it only if this
 * computer or a linked one signed it (desktop/src-tauri/src/signed_marks.rs; js/projects/bookmark-link.js), each time after
 * its own question. The page only passes the bookmark on. Tests: test/wave5-big.smoke.js W5B-S08, test/bookmark-link.smoke.js. */
"use strict";
(() => {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT, tauri } = W._h, T = LXP("bml.");
  const inv = (c, a) => window.__TAURI__.core.invoke(c, a), errText = e => String((e && e.message) || e).slice(0, 200);
  W.bmShell = { inv, errText }; // for js/projects/bookmark-link.js
  const WHY = {
    "bookmark:unsigned": () => T("unsigned", "It wasn't added in the desktop app, so Trellis can't tell who wrote it. To use it, delete it and add it again on one of your computers."),
    "bookmark:changed": () => T("changed", "It was changed after you added it, so Trellis won't open it. If you didn't change it, someone else may be able to write to this library. To use it, delete it and add it again."),
    "bookmark:unlinked": () => T("unlinked", "It was added on a computer that isn't linked to this one. If that computer is yours, link the two. If it isn't, leave the bookmark alone."),
  };
  /** Tell the person why the shell refused bookmark b; nothing here lets it run anyway. */
  function refused(b, why) {
    openModal(`<h2>${esc(T("refused", "“{name}” can't be opened here", { name: b.title }))}</h2><p>${esc(WHY[why]())}</p><pre class="code w5b-code">${esc(b.target)}</pre><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(T("close", "Close"))}</button>${why === "bookmark:unlinked" ? `<button type="button" class="btn primary" data-act="bml-open">${esc(T("title", "Linked computers"))}</button>` : ""}</div>`);
  }
  const fail = e => toast(IT("bmFail", "Couldn't open the bookmark: {msg}", { msg: errText(e) }));
  /** What the shell takes as a signature: two strings, or nothing. */
  const sigOf = b => (b.sig && typeof b.sig.k === "string" && typeof b.sig.s === "string" ? { k: b.sig.k, s: b.sig.s } : null);
  ACT["w5b-bm-run"] = async el => {
    const p = S.projects[el.dataset.id]; const b = p && (p.bookmarks || []).find(x => x.id === el.dataset.v); if (!b) return;
    if (!tauri()) { toast(IT("bmWeb", "“{name}” is a {kind} bookmark. Files and commands open only in the Trellis desktop app; a web page can't reach them.", { name: b.title, kind: b.kind === "command" ? IT("bmKCmd", "command") : IT("bmKFile", "file") })); return; }
    try { await inv("bookmark_open", { id: String(b.id), kind: b.kind === "command" ? "command" : "file", target: String(b.target), sig: sigOf(b) }); } catch (e) { const why = errText(e); if (Object.hasOwn(WHY, why)) refused(b, why); else fail(e); }
  };
  ACT["form:w5b-bm-add"] = async f => {
    const pid = f.dataset.id, target = f.target.value.trim(), kind = f.kind.value === "command" ? "command" : "file"; if (!S.projects[pid] || !target || !tauri()) return;
    if (kind === "file" && !/^(\/|[A-Za-z]:[\\/]|\\\\|~\/)/.test(target)) { toast(IT("bmPath", "Use a full path, like /Users/me/Plan.pdf or C:\\Docs\\Plan.pdf")); return; }
    const title = f.title.value.trim() || (kind === "file" ? target.split(/[\\/]/).pop() : W5B.splitCommand(target)[0]) || target;
    const b = { id: newId(), title: title.slice(0, 120), kind, target };
    let sig; try { sig = await inv("bookmark_sign", { id: b.id, kind, target }); } catch (e) { toast(T("addFail", "Couldn't add the bookmark: {msg}", { msg: errText(e) })); return; }
    const p = S.projects[pid]; if (!sig || !p) return; // the person said no in the shell's question
    p.bookmarks = (p.bookmarks || []).concat([Object.assign(b, { sig })]); saveProject(p); f.reset();
    { const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur(); } renderBody(); // wave 6: show the new bookmark right away
  };
})();
