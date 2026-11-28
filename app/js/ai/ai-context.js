/* More context for the chat beside a page: text files, attachments, the whole workspace; loaded after js/ai/ai-build.js
 * by js/ai/chat.js (prefix aib; CONTRACT.md "AI builder"; FULL-AFFINE 118). Clean room from the audit row's wording.
 *  - "Attach a file…": a text file from this device (text, Markdown, CSV, TSV, JSON, YAML, XML, log; HTML as its text), at most
 *    2 MB read, its first 8,000 characters sent. PDF and office files are refused: the app has no text extraction for them.
 *  - "An attachment…": the same for a text attachment of a task, project or page in the open workspace (only files stored in
 *    the app or served by the app's own origin are read; a link to another site is never fetched).
 *  - "Whole workspace…": a summary of the open workspace only (projects with their open tasks, tasks without a project,
 *    page titles with their first line, tags), at most 16,000 characters, shown with its size in a dialog first; an
 *    end-to-end encrypted space also needs a ticked "send it anyway". Other workspaces are never read.
 * Each becomes a context chip ({kind: "ext", label, text, max}); the text goes with every question in that page's chat.
 * Tests: test/ai-build.smoke.js (AIB-xx). */
"use strict";
(() => {
  const W = window, B = W.AIB, L = (k, f, v) => LX("aib." + k, f, v);
  const FILE_MAX = 8000, WS_MAX = 16000, READ_MAX = 2 * 1024 * 1024;
  const TEXT = /^(text\/|application\/(json|xml|x-yaml|yaml|x-ndjson))/i, EXT = /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|log|html?|ini|toml|rst|tex|bib)$/i;
  const isText = (type, name) => TEXT.test(type || "") || EXT.test(name || "");
  /** Plain text of a file's contents (HTML files reduced to their text), with line ends and blank runs normalised. */
  const asText = (s, name, type) => (/html/i.test(type || "") || /\.html?$/i.test(name || "") ? (new DOMParser().parseFromString(String(s), "text/html").body || {}).textContent || "" : String(s)).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  /** Add a file's text to the chat as a context chip (capped at FILE_MAX characters, with a toast when cut). */
  function chip(name, text, add) {
    const cut = text.length > FILE_MAX; add({ kind: "ext", id: "file:" + name, label: "📎 " + name, text: text.slice(0, FILE_MAX), max: FILE_MAX + 200 });
    if (cut) toast(L("cut", "Added the first {n} characters of {name}.", { n: FILE_MAX.toLocaleString(), name }));
  }
  const bad = () => toast(L("fileBad", "Only text files up to 2 MB (text, Markdown, CSV, JSON, HTML)."));
  /** Pick a local text file (a hidden file input made once) and add its text as context. */
  function pickFile(add) {
    let inp = document.getElementById("aibFile");
    if (!inp) { inp = document.createElement("input"); inp.type = "file"; inp.id = "aibFile"; inp.hidden = true; inp.accept = ".txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml,.log,.html,.htm,text/*,application/json"; document.body.appendChild(inp); }
    inp.value = ""; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; if (!isText(f.type, f.name) || f.size > READ_MAX) return bad(); try { chip(f.name, asText(await f.text(), f.name, f.type), add); } catch (e) { bad(); } };
    inp.click();
  }
  /* attachments of the open workspace's tasks, projects and pages */
  const inWs = r => { try { return !OrgWs.multi() || OrgWs.of(r) === OrgWs.active(); } catch (e) { return true; } };
  /** The text attachments of tasks, projects and pages in the open workspace. → [{a, owner}] */
  function attachments() {
    const out = []; const own = (rec, a) => { if (a && a.id && isText(a.type, a.name)) out.push({ a, owner: rec.title || rec.name || "" }); };
    Object.values(S.tasks).concat(Object.values(S.projects), W.AFP ? AFP.pages() : []).forEach(r => { if (r && !r.deletedAt && inWs(r)) (r.attachments || []).forEach(a => own(r, a)); });
    return out.slice(0, 200);
  }
  let ATT = null, ADD = null;
  /** Open the attachment picker; the chosen attachment's text becomes a context chip. */
  function pickAtt(add) {
    ATT = attachments(); ADD = add;
    openModal(`<h2>${esc(LX("plx.f.attachments", "Attachments"))}</h2>${ATT.length ? `<div class="stack aib-atts">${ATT.map((x, i) => `<button type="button" class="choice" data-act="aib-att" data-v="${i}"><b>📎 ${esc(x.a.name || "file")}</b><span class="muted"> ${esc(x.owner)}</span></button>`).join("")}</div>` : `<p class="muted">${esc(L("attNone", "No text attachments in this workspace."))}</p>`}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button></div>`);
  }
  ACT["aib-att"] = async el => {
    const x = ATT && ATT[+el.dataset.v]; if (!x || !ADD) return; closeModal();
    let src = ""; try { src = attSrc(x.a); } catch (e) { src = x.a.data || ""; }
    let ok = /^(data:|blob:)/.test(src); if (!ok) { try { ok = location.origin !== "null" && new URL(src, location.href).origin === location.origin; } catch (e) { ok = false; } }
    if (!ok) return bad();
    try { const r = await fetch(src); const b = await r.blob(); if (b.size > READ_MAX) return bad(); chip(x.a.name || "file", asText(await b.text(), x.a.name, x.a.type || b.type), ADD); } catch (e) { bad(); }
  };
  /* the open workspace, summarised */
  function digest() {
    let name = ""; try { name = OrgWs.name(OrgWs.active()); } catch (e) { name = ""; }
    const open = t => !t.deletedAt && !isDoneStatus(t) && inWs(t); const tl = t => `- ${t.title}${t.due ? " (due " + t.due + ")" : ""}${t.status && t.status !== "next" ? " [" + t.status + "]" : ""}`;
    const ts = Object.values(S.tasks).filter(open), out = [`# Workspace "${name || "Trellis"}" (summary)`];
    Object.values(S.projects).filter(p => !p.deletedAt && inWs(p) && p.status !== "archived").sort((a, b) => String(a.name).localeCompare(b.name)).forEach(p => { const mine = ts.filter(t => t.projectId === p.id); out.push(`\n## Project: ${p.name} (${p.status || "active"}, ${mine.length} open)${p.notes ? "\n" + String(p.notes).replace(/\s+/g, " ").slice(0, 160) : ""}`); mine.slice(0, 8).forEach(t => out.push(tl(t))); });
    const loose = ts.filter(t => !t.projectId); if (loose.length) { out.push(`\n## Tasks without a project (${loose.length})`); loose.slice(0, 30).forEach(t => out.push(tl(t))); }
    const pages = W.AFP ? AFP.pages().filter(p => !p.deletedAt && inWs(p)) : []; if (pages.length) { out.push(`\n## Pages (${pages.length})`); pages.slice(0, 120).forEach(p => out.push(`- ${p.title || "Untitled"}: ${String(p.body || "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[\[[^\]]*\]\]/g, "").replace(/[#>*_`]/g, "").replace(/\s+/g, " ").trim().slice(0, 140)}`)); }
    const tg = allTags(); if (tg.length) out.push(`\n## Tags: ${tg.slice(0, 60).map(t => "#" + t).join(" ")}`);
    return { name, text: out.join("\n").slice(0, WS_MAX) };
  }
  let WSX = null;
  /** Open the Whole workspace dialog: a digest of the open workspace (refused for an end-to-end encrypted space unless confirmed) added as context. */
  function pickWs(add) {
    const d = digest(); let e2e = false; try { const sp = TrellisSpaces.get(OrgWs.active()); e2e = !!(sp && sp.e2e); } catch (x) { e2e = false; }
    WSX = { d, add, e2e }; B.test.ws = WSX;
    openModal(`<h2>${esc(L("cws", "Whole workspace…"))}</h2><p>${esc(L("wsSub", "A summary of “{name}” (about {kb} KB: projects, open tasks, pages, tags) goes with each question. No other workspace is read.", { name: d.name || "Trellis", kb: Math.max(1, Math.round(d.text.length / 1024)) }))}</p>
      ${e2e ? `<p class="afa-err" role="alert">${esc(L("e2e", "End-to-end encrypted space: the summary leaves the encryption when sent to your AI provider."))}</p><label class="switch"><input type="checkbox" id="aibE2e"><span>${esc(L("e2eOk", "Send it anyway"))}</span></label>` : ""}
      <details><summary>${esc(LX("ux.notesPreview", "Preview"))}</summary><pre class="aib-wsprev">${esc(d.text)}</pre></details>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="aib-ws-ok">${esc(LX("capture.add", "Add"))}</button></div>`);
  }
  ACT["aib-ws-ok"] = () => {
    if (!WSX) return; if (WSX.e2e && !(document.getElementById("aibE2e") || {}).checked) { const c = document.getElementById("aibE2e"); if (c) c.focus(); return; }
    const { d, add } = WSX; WSX = null; closeModal(); add({ kind: "ext", id: "ws", label: "🗂 " + (d.name || "Trellis"), text: d.text, max: WS_MAX + 200 });
  };
  function pick(v, add) { if (v === "file") pickFile(add); else if (v === "att") pickAtt(add); else if (v === "ws") pickWs(add); }
  addStyle(`.aib-wsprev{max-height:30vh;overflow:auto;white-space:pre-wrap;font-size:12px;background:var(--surface-2);padding:8px;border-radius:6px}.aib-atts{max-height:50vh;overflow:auto}`);
  Object.assign(B, { pick, digest, attachments });
})();
