/* Project bookmarks for files and commands, run by the desktop app after a per-device confirmation (W5B.splitCommand: pure, Node; prefix w5b).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5b-bm-run, w5b-bm-confirm, form:w5b-bm-add. Registers: AFTER.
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
     bookmark {id, title, kind: "file"|"command", target}: the desktop app opens / runs it only after this device
     confirmed that exact bookmark (localStorage w5b-bm-ok-v1 {id: hash of kind+target}) and the native dialog the
     desktop shell shows each time. Other builds show these bookmarks disabled, with the reason. */
  const BM_OK = "w5b-bm-ok-v1";
  const bmOk = () => { try { return SafeJSON.or(localStorage.getItem(BM_OK), {}) || {}; } catch (e) { return {}; } };
  const bmHash = async b => { const H = window.TrellisSafe && TrellisSafe.sha256Hex; const h = H ? await H(b.kind + "\n" + b.target) : ""; return h ? "sha256:" + h : null; }; // rtc (WEB-01): SHA-256, not the forgeable 32-bit FNV; older FNV confirmations ask once more
  window.w5bBookmarkHTML = (p, b) => {
    const icon = b.kind === "command" ? "⌘" : "📄"; const can = tauri();
    const tip = can ? (b.kind === "command" ? IT("bmRunTip", "Run: {cmd}", { cmd: b.target }) : IT("bmOpenTip", "Open: {path}", { path: b.target })) : IT("bmWebTip", "Files and commands open only in the Trellis desktop app.");
    return `<button type="button" class="w5b-bm ${can ? "" : "w5b-bm-off"}" data-act="w5b-bm-run" data-id="${esc(p.id)}" data-v="${esc(b.id)}" title="${esc(tip)}" aria-label="${esc(b.title + " — " + tip)}" ${can ? "" : 'aria-disabled="true"'}>${icon} ${esc(b.title)}</button>`;
  };
  ACT["w5b-bm-run"] = async el => {
    const p = S.projects[el.dataset.id]; const b = p && (p.bookmarks || []).find(x => x.id === el.dataset.v); if (!b) return;
    if (!tauri()) { toast(IT("bmWeb", "“{name}” is a {kind} bookmark. Files and commands open only in the Trellis desktop app; a web page can't reach them.", { name: b.title, kind: b.kind === "command" ? IT("bmKCmd", "command") : IT("bmKFile", "file") })); return; }
    const bh = await bmHash(b); if (bh && bmOk()[b.id] === bh) return runBookmark(b);
    openModal(`<h2>${esc(b.kind === "command" ? IT("bmAskRun", "Run this command?") : IT("bmAskOpen", "Open this file?"))}</h2><p class="sub">${esc(IT("bmAskSub", "This bookmark may have been added on another device. Trellis runs it only if you confirm the exact target below, and asks again if it changes."))}</p><pre class="code w5b-code">${esc(b.target)}</pre><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w5b-bm-confirm" data-id="${esc(p.id)}" data-v="${esc(b.id)}">${esc(b.kind === "command" ? IT("bmRun", "Run") : IT("bmOpen", "Open"))}</button></div>`);
  };
  ACT["w5b-bm-confirm"] = async el => { const p = S.projects[el.dataset.id]; const b = p && (p.bookmarks || []).find(x => x.id === el.dataset.v); if (!b) return; const m = bmOk(); const bh = await bmHash(b); if (bh) m[b.id] = bh; try { localStorage.setItem(BM_OK, JSON.stringify(m)); } catch (e) {} closeModal(); runBookmark(b); };
  /** Run a project bookmark in the desktop app: a command (program and arguments split safely) or a file path to open; records the result and toasts a failure. */
  async function runBookmark(b) {
    try {
      const inv = (c, a) => window.__TAURI__.core.invoke(c, a);
      const ok = b.kind === "command" ? (() => { const parts = W5B.splitCommand(b.target); return inv("bookmark_run", { program: parts[0], args: parts.slice(1) }); })() : inv("bookmark_open_path", { path: b.target });
      const r = await ok; if (r === false) return; W.bmRuns = (W.bmRuns || 0) + 1;
    } catch (e) { toast(IT("bmFail", "Couldn't open the bookmark: {msg}", { msg: String((e && e.message) || e).slice(0, 160) })); }
  }
  ACT["form:w5b-bm-add"] = f => {
    const p = S.projects[f.dataset.id]; const target = f.target.value.trim(); const kind = f.kind.value === "command" ? "command" : "file"; if (!p || !target) return;
    if (kind === "file" && !/^(\/|[A-Za-z]:[\\/]|\\\\|~\/)/.test(target)) { toast(IT("bmPath", "Use a full path, like /Users/me/Plan.pdf or C:\\Docs\\Plan.pdf")); return; }
    const title = f.title.value.trim() || (kind === "file" ? target.split(/[\\/]/).pop() : W5B.splitCommand(target)[0]) || target;
    p.bookmarks = (p.bookmarks || []).concat([{ id: newId(), title: title.slice(0, 120), kind, target: target.slice(0, 2000) }]); saveProject(p); f.reset();
    { const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur(); } renderBody(); // wave 6: show the new bookmark right away
  };
  AFTER.push(() => {
    const form = $1("#viewBody form.ox-bmform"); if (!form || $1("#viewBody .w5b-bmform")) return;
    const pid = form.dataset.id; const can = tauri();
    form.insertAdjacentHTML("afterend", `<form class="fl-inline w5b-bmform" data-form="w5b-bm-add" data-id="${esc(pid)}" autocomplete="off"><select class="ctl sm" name="kind" aria-label="${esc(IT("bmKind", "Bookmark type"))}" ${can ? "" : "disabled"}><option value="file">${esc(IT("bmFile", "File or folder"))}</option><option value="command">${esc(IT("bmCmd", "Command"))}</option></select><input class="ctl sm" name="target" placeholder="${esc(IT("bmTargetPh", "/path/to/file · or a command"))}" aria-label="${esc(IT("bmTarget", "Path or command"))}" ${can ? "" : "disabled"}><input class="ctl sm" name="title" placeholder="${esc(IT("bmTitlePh", "Title (optional)"))}" aria-label="${esc(IT("bmTitleL", "Bookmark title"))}" ${can ? "" : "disabled"}><button class="btn sm" ${can ? "" : "disabled"}>${esc(IT("bmAddFile", "Add file or command"))}</button>${can ? "" : `<span class="muted w5b-small">${esc(IT("bmWebOnly", "Files and commands work in the desktop app only."))}</span>`}</form>`);
  });

  addStyle(`
    .w5b-bm{border:0;background:none;color:var(--accent);cursor:pointer;padding:0 2px;font:inherit}.w5b-bm-off{color:var(--muted);cursor:not-allowed}
    .w5b-bmform{margin-top:6px}.w5b-bmform .ctl{min-width:0;flex:1 1 140px}
  `);
})();
