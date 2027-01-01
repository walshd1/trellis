/* Project bookmarks for files and commands: running one in the desktop app after this device confirmed it, and adding one
 * (prefix w5b, strings w5b.*; ACT w5b-bm-run, w5b-bm-confirm, form:w5b-bm-add). The bookmark buttons and the form are drawn by
 * js/projects/bookmarks.js, whose "w5b-bm" Lazy group loads this file on the first click. Stored: localStorage w5b-bm-ok-v1.
 * Tests: test/wave5-big.smoke.js W5B-S08. */
"use strict";
(() => {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT, tauri } = W._h;
  const BM_OK = "w5b-bm-ok-v1";
  const bmOk = () => { try { return SafeJSON.or(localStorage.getItem(BM_OK), {}) || {}; } catch (e) { return {}; } };
  const bmHash = async b => { const H = window.TrellisSafe && TrellisSafe.sha256Hex; const h = H ? await H(b.kind + "\n" + b.target) : ""; return h ? "sha256:" + h : null; }; // rtc (WEB-01): SHA-256, not the forgeable 32-bit FNV; older FNV confirmations ask once more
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
})();
