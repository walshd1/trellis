/* Project bookmarks for files and commands, opened by the desktop app if this computer or a linked one signed them (W5B.splitCommand: pure, Node; prefix w5b).
 * Loads at start-up (an index.html script).
 * Registers: AFTER; the "w5b-bm" Lazy group (js/projects/bookmark-run.js, js/projects/bookmark-link.js: open, add and link computers, loaded on the first click).
 * Tests: wave5-big.smoke.js.
 */
"use strict";
(() => {
  /** Shell-like split for command bookmarks: quotes group words; no shell features. */
  function splitCommand(s) { const out = []; String(s || "").replace(/"([^"]*)"|'([^']*)'|(\S+)/g, (m, a, b, c) => { out.push(a !== undefined ? a : b !== undefined ? b : c); return m; }); return out; }
  const api = { splitCommand };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { $1, IT, tauri } = W._h;
  /* 8. Project bookmarks: files and commands (desktop app), Gitea / Redmine sources, worklog upload (SP-A08, SP-D07)
     bookmark {id, title, kind: "file"|"command", target, sig}: the desktop app opens / runs it only if this computer or a
     linked one signed it, after a native dialog each time (js/projects/bookmark-run.js). Other builds show these disabled, with the reason. */
  window.w5bBookmarkHTML = (p, b) => {
    const icon = b.kind === "command" ? "⌘" : "📄"; const can = tauri();
    const tip = can ? (b.kind === "command" ? IT("bmRunTip", "Run: {cmd}", { cmd: b.target }) : IT("bmOpenTip", "Open: {path}", { path: b.target })) : IT("bmWebTip", "Files and commands open only in the Trellis desktop app.");
    return `<button type="button" class="w5b-bm ${can ? "" : "w5b-bm-off"}" data-act="w5b-bm-run" data-id="${esc(p.id)}" data-v="${esc(b.id)}" title="${esc(tip)}" aria-label="${esc(b.title + " — " + tip)}" ${can ? "" : 'aria-disabled="true"'}>${icon} ${esc(b.title)}</button>`;
  };
  Lazy.group("w5b-bm", { files: ["js/projects/bookmark-run.js", "js/projects/bookmark-link.js"], area: "projects", kb: 9 }); Lazy.act("w5b-bm", "w5b-bm-run", "form:w5b-bm-add", "bml-open");
  AFTER.push(() => {
    const form = $1("#viewBody form.ox-bmform"); if (!form || $1("#viewBody .w5b-bmform")) return;
    const pid = form.dataset.id; const can = tauri();
    form.insertAdjacentHTML("afterend", `<form class="fl-inline w5b-bmform" data-form="w5b-bm-add" data-id="${esc(pid)}" autocomplete="off"><select class="ctl sm" name="kind" aria-label="${esc(IT("bmKind", "Bookmark type"))}" ${can ? "" : "disabled"}><option value="file">${esc(IT("bmFile", "File or folder"))}</option><option value="command">${esc(IT("bmCmd", "Command"))}</option></select><input class="ctl sm" name="target" placeholder="${esc(IT("bmTargetPh", "/path/to/file · or a command"))}" aria-label="${esc(IT("bmTarget", "Path or command"))}" ${can ? "" : "disabled"}><input class="ctl sm" name="title" placeholder="${esc(IT("bmTitlePh", "Title (optional)"))}" aria-label="${esc(IT("bmTitleL", "Bookmark title"))}" ${can ? "" : "disabled"}><button class="btn sm" ${can ? "" : "disabled"}>${esc(IT("bmAddFile", "Add file or command"))}</button>${can ? `<button type="button" class="btn sm" data-act="bml-open">${esc(LX("bml.title", "Linked computers"))}</button>` : `<span class="muted w5b-small">${esc(IT("bmWebOnly", "Files and commands work in the desktop app only."))}</span>`}</form>`);
  });

  addStyle(`
    .w5b-bm{border:0;background:none;color:var(--accent);cursor:pointer;padding:0 2px;font:inherit}.w5b-bm-off{color:var(--muted);cursor:not-allowed}
    .w5b-bmform{margin-top:6px}.w5b-bmform .ctl{min-width:0;flex:1 1 140px}
  `);
})();
