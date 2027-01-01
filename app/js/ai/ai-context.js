/* More context for the chat beside a page: text and PDF files, attachments, collections, the whole workspace; loaded after js/ai/ai-build.js
 * by js/ai/chat.js (prefix aib; CONTRACT.md "AI builder"; FULL-AFFINE 118). Clean room from the audit row's wording.
 *  - "Attach a file…": a text file from this device (text, Markdown, CSV, TSV, JSON, YAML, XML, log; HTML as its text), at most
 *    2 MB read, its first 8,000 characters sent; a PDF (up to 10 MB) through its text layer, read on the device (a scanned
 *    PDF has none and is refused with that reason). Office files are refused.
 *  - "A collection…": the docs (and tasks) of one collection of the open workspace, titles and text, at most 16,000 characters.
 *  - "An attachment…": the same for a text attachment of a task, project or page in the open workspace (only files stored in
 *    the app or served by the app's own origin are read; a link to another site is never fetched).
 *  - "Whole workspace…": a summary of the open workspace only (projects with their open tasks, tasks without a project,
 *    page titles with their first line, tags), at most 16,000 characters, shown with its size in a dialog first; an
 *    end-to-end encrypted space also needs a ticked "send it anyway". Other workspaces are never read.
 * Each becomes a context chip ({kind: "ext", label, text, max}); the text goes with every question in that page's chat.
 * Its dialogs are built with the html tag (js/core/html-tag.js): values are escaped by default.
 * Tests: test/ai-build.smoke.js (AIB-xx), test/html-tag.test.js (HT-13: the same markup as before the html tag). */
"use strict";
(() => {
  const W = window, B = W.AIB, L = LXP("aib.");
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before js/ai/ai-build.js by js/ai/chat.js
  const FILE_MAX = 8000, WS_MAX = 16000, READ_MAX = 2 * 1024 * 1024;
  const TEXT = /^(text\/|application\/(json|xml|x-yaml|yaml|x-ndjson))/i, EXT = /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|log|html?|ini|toml|rst|tex|bib)$/i;
  const isText = (type, name) => TEXT.test(type || "") || EXT.test(name || "");
  /** The text a reader of an HTML file sees: read in a document of its own, where nothing runs or loads, without the source of its scripts and styles. */
  const htmlText = s => { const d = new DOMParser().parseFromString(s, "text/html"); d.querySelectorAll("script, style, template, noscript").forEach(x => x.remove()); return (d.body || {}).textContent || ""; };
  /** A text file as context: an HTML file's visible text, any other as it is, with plain line breaks. */
  const asText = (s, name, type) => (/html/i.test(type || "") || /\.html?$/i.test(name || "") ? htmlText(String(s)) : String(s)).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  /** Add a file's text to the chat as a context chip (capped at FILE_MAX characters, with a toast when cut). */
  function chip(name, text, add) {
    const cut = text.length > FILE_MAX; add({ kind: "ext", id: "file:" + name, label: "📎 " + name, text: text.slice(0, FILE_MAX), max: FILE_MAX + 200 });
    if (cut) toast(L("cut", "Added the first {n} characters of {name}.", { n: FILE_MAX.toLocaleString(), name }));
  }
  const bad = () => toast(L("fileBad2", "Only text files up to 2 MB (text, Markdown, CSV, JSON, HTML) and PDFs up to 10 MB."));
  const PDF_MAX = 10 * 1024 * 1024;
  const isPdf = (type, name) => /^application\/pdf$/i.test(type || "") || /\.pdf$/i.test(name || "");

  /* ---------- PDF text (AppFlowy 175, AFFiNE 118): read on the device, nothing is uploaded ----------
     A small reader for the text layer: each stream (FlateDecode inflated with the browser's DecompressionStream, other
     filters skipped), ToUnicode maps (bfchar / bfrange) for fonts with 2-byte codes, and the text operators Tj TJ ' " of
     the content streams, with a line break on T*, Td / TD / Tm and ET. Scanned PDFs (pictures only) give no text. */
  const latin1 = u8 => atob(b64FromBytes(u8)); // bytes as a binary string (core.js helper)
  /** Inflate a zlib (FlateDecode) stream; null when it cannot. @param {Uint8Array} u8 */
  async function inflate(u8) { try { const ds = new DecompressionStream("deflate"); const out = new Response(new Blob([u8]).stream().pipeThrough(ds)); return new Uint8Array(await out.arrayBuffer()); } catch (e) { return null; } }
  /** The decoded streams of a PDF (strings of byte values), at most 400 and 20 MB in all. @param {Uint8Array} u8 */
  async function pdfStreams(u8) {
    const s = latin1(u8); const out = []; let total = 0; const re = /stream\r?\n/g; let m;
    while ((m = re.exec(s)) && out.length < 400) {
      const start = m.index + m[0].length; const end = s.indexOf("endstream", start); if (end < 0) break;
      const dict = s.slice(Math.max(0, s.lastIndexOf("obj", m.index)), m.index); re.lastIndex = end + 9;
      if (/\/Subtype\s*\/Image/.test(dict) || /\/(DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode|LZWDecode|ASCII85Decode)/.test(dict)) continue;
      const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict); const exact = !!len && start + +len[1] <= end; let stop = exact ? start + +len[1] : end; if (!exact) while (stop > start && (s[stop - 1] === "\n" || s[stop - 1] === "\r")) stop--; // the EOL before endstream is not data
      let raw = u8.subarray(start, stop); if (/\/FlateDecode/.test(dict)) { raw = await inflate(raw); if (!raw) continue; }
      total += raw.length; if (total > 20 * 1024 * 1024) break; out.push(latin1(raw));
    }
    return out;
  }
  /** A PDF literal string's bytes (escapes resolved). @param {string} s the text between the outer brackets */
  const litBytes = s => s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (x, c) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" })[c] ?? (/^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8) & 255) : ""));
  /** Read ToUnicode maps into map (code as hex → text), at most 262,144 codes given as ranges; returns the code length in hex digits seen. */
  function readCmap(src, map) {
    let w = 0, left = 262144; const hexTxt = h => { let t = ""; for (let i = 0; i + 3 < h.length + 1; i += 4) t += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return t; };
    src.replace(/beginbfchar(?<!beginbfchar(?:(?!endbfchar)[\s\S])*?beginbfchar)([\s\S]*?)endbfchar/g, (x, b) => { b.replace(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g, (y, c, u) => { map.set(c.toLowerCase(), hexTxt(u)); w = Math.max(w, c.length); return y; }); return x; });
    src.replace(/beginbfrange(?<!beginbfrange(?:(?!endbfrange)[\s\S])*?beginbfrange)([\s\S]*?)endbfrange/g, (x, b) => { b.replace(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g, (y, a, z, all, u, arr) => {
      const lo = parseInt(a, 16), hi = Math.min(parseInt(z, 16), lo + 4096, lo + left); left -= Math.max(0, hi - lo) + 1; const list = arr ? (arr.match(/<([0-9a-fA-F]+)>/g) || []).map(h => h.slice(1, -1)) : null;
      for (let c = lo; c <= hi; c++) { const key = c.toString(16).padStart(a.length, "0"); map.set(key, list ? (list[c - lo] ? hexTxt(list[c - lo]) : "") : hexTxt(u.slice(0, -4)) + String.fromCharCode(parseInt(u.slice(-4), 16) + c - lo)); }
      w = Math.max(w, a.length); return y; }); return x; });
    return w;
  }
  /** Decode a string's bytes through the ToUnicode map (2- or 1-byte codes) or as Latin-1. */
  function decodeStr(bytes, map, w) {
    if (!map.size) return bytes; const step = w >= 4 ? 2 : 1; let t = "";
    for (let i = 0; i < bytes.length; i += step) { const key = [...bytes.slice(i, i + step)].map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join(""); t += map.has(key) ? map.get(key) : step === 1 ? bytes[i] : ""; }
    return t || bytes;
  }
  /** What a text operator puts on the page: the text it shows, a line break or a gap. @param {string} x @param {any[]} nums its operands */
  function operatorText(x, nums) {
    if (x === "T*" || x === "ET" || x === "Tm") return "\n";
    if (x === "Td" || x === "TD") { const ty = nums[nums.length - 1]; return typeof ty === "number" && Math.abs(ty) > 0.5 ? "\n" : " "; }
    if (!/^(?:T[jJ]|['"])$/.test(x)) return "";
    const v = nums.pop(); return (x[0] === "T" ? "" : "\n") + (typeof v === "string" ? v : "");
  }
  /** The text of one content stream. */
  function contentText(src, map, w) {
    let out = ""; const tok = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*(?:\)|$)|<[0-9a-fA-F\s]*>|\[|\]|-?\d*\.?\d+|\/[^\s/<>[\]()]+|[A-Za-z'"*]+/g; let m; let arr = null; const nums = []; // eslint-disable-line regexp/no-super-linear-move -- a string or name is read once: to its end, or to the end of the stream
    const str = x => (x[0] === "(" ? litBytes(x.slice(1, -1)) : x.slice(1, -1).replace(/\s+/g, "").replace(/(..)/g, (y, h) => String.fromCharCode(parseInt(h, 16))));
    while ((m = tok.exec(src))) {
      const x = m[0];
      if (x[0] === "(" && !x.endsWith(")")) break; // a string that is never closed: the rest of the stream belongs to it
      if (x === "[") { arr = ""; continue; }
      if (x === "]") { nums.push(arr); continue; }
      if (x[0] === "(" || x[0] === "<") { const t = decodeStr(str(x), map, w); if (arr !== null) arr += t; else nums.push(t); continue; }
      if (/^-?(?:\d*\.)?\d+$/.test(x)) { if (arr !== null && +x < -180) arr += " "; else if (arr === null) nums.push(+x); continue; }
      out += operatorText(x, nums); if (x === "Tj" || x === "TJ") arr = null;
      if (/^[A-Za-z'"*]+$/.test(x)) nums.length = 0;
    }
    return out;
  }
  /** The text layer of a PDF file, lines tidied. @param {ArrayBuffer} buf @returns {Promise<string>} */
  async function pdfText(buf) {
    const streams = await pdfStreams(new Uint8Array(buf)); const map = new Map(); let w = 0;
    streams.forEach(s => { if (/begincmap/.test(s)) w = Math.max(w, readCmap(s, map)); });
    return streams.filter(s => /\bBT\b/.test(s) && /T[jJ]|'|"/.test(s)).map(s => contentText(s, map, w)).join("\n")
      .replace(/[^\S\n]+/g, " ").replace(/(?:(?<! ) +)?\n */g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[\u0000-\u0008\u000e-\u001f]/g, "").trim();
  }
  /** Read a local or stored file as context text: text as text, a PDF through its text layer. Toasts and returns null when it cannot. */
  async function fileText(blob, name, type) {
    if (isPdf(type, name)) { if (blob.size > PDF_MAX) { bad(); return null; } const t = await pdfText(await blob.arrayBuffer()); if (!t) { toast(L("pdfNone", "No text found in {name} (a scanned PDF needs text recognition first).", { name })); return null; } return t; }
    if (!isText(type, name) || blob.size > READ_MAX) { bad(); return null; }
    return asText(await TrellisInbound.fileText("ai.file", blob, { max: READ_MAX }), name, type); // the inbound boundary refuses binary content
  }
  /** Pick a local text or PDF file (a hidden file input made once) and add its text as context. */
  function pickFile(add) {
    let inp = document.getElementById("aibFile");
    if (!inp) { inp = document.createElement("input"); inp.type = "file"; inp.id = "aibFile"; inp.hidden = true; inp.accept = ".txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml,.log,.html,.htm,.pdf,text/*,application/json,application/pdf"; document.body.appendChild(inp); }
    inp.value = ""; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; try { const t = await fileText(f, f.name, f.type); if (t != null) chip(f.name, t, add); } catch (e) { bad(); } };
    inp.click();
  }
  /* attachments of the open workspace's tasks, projects and pages */
  const inWs = r => { try { return !OrgWs.multi() || OrgWs.of(r) === OrgWs.active(); } catch (e) { return true; } };
  /** The text attachments of tasks, projects and pages in the open workspace. → [{a, owner}] */
  function attachments() {
    const out = []; const own = (rec, a) => { if (a && a.id && (isText(a.type, a.name) || isPdf(a.type, a.name))) out.push({ a, owner: rec.title || rec.name || "" }); };
    Object.values(S.tasks).concat(Object.values(S.projects), W.AFP ? AFP.pages() : []).forEach(r => { if (r && !r.deletedAt && inWs(r)) (r.attachments || []).forEach(a => own(r, a)); });
    return out.slice(0, 200);
  }
  let ATT = null, ADD = null;
  /** Open the attachment picker; the chosen attachment's text becomes a context chip. */
  function pickAtt(add) {
    ATT = attachments(); ADD = add;
    openModal(String(html`<h2>${LX("plx.f.attachments", "Attachments")}</h2>${ATT.length ? html`<div class="stack aib-atts">${ATT.map((x, i) => html`<button type="button" class="choice" data-act="aib-att" data-v="${i}"><b>📎 ${x.a.name || "file"}</b><span class="muted"> ${x.owner}</span></button>`)}</div>` : html`<p class="muted">${L("attNone", "No text attachments in this workspace.")}</p>`}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button></div>`));
  }
  ACT["aib-att"] = async el => {
    const x = ATT && ATT[+el.dataset.v]; if (!x || !ADD) return; closeModal();
    let src = ""; try { src = attSrc(x.a); } catch (e) { src = x.a.data || ""; }
    let ok = /^(data:|blob:)/.test(src); if (!ok) { try { ok = location.origin !== "null" && new URL(src, location.href).origin === location.origin; } catch (e) { ok = false; } }
    if (!ok) return bad();
    try { const r = await fetch(src); const b = await r.blob(); const t = await fileText(b, x.a.name || "file", x.a.type || b.type); if (t != null) chip(x.a.name || "file", t, ADD); } catch (e) { bad(); }
  };
  /* the open workspace, summarised */
  function digest() {
    let name = ""; try { name = OrgWs.name(OrgWs.active()); } catch (e) { name = ""; }
    const open = t => !t.deletedAt && !isDoneStatus(t) && inWs(t); const tl = t => `- ${t.title}${t.due ? " (due " + t.due + ")" : ""}${t.status && t.status !== "next" ? " [" + t.status + "]" : ""}`;
    const ts = Object.values(S.tasks).filter(open), out = [`# Workspace "${name || "Trellis"}" (summary)`];
    Object.values(S.projects).filter(p => !p.deletedAt && inWs(p) && p.status !== "archived").sort((a, b) => String(a.name).localeCompare(b.name)).forEach(p => { const mine = ts.filter(t => t.projectId === p.id); out.push(`\n## Project: ${p.name} (${p.status || "active"}, ${mine.length} open)${p.notes ? "\n" + String(p.notes).replace(/\s+/g, " ").slice(0, 160) : ""}`); mine.slice(0, 8).forEach(t => out.push(tl(t))); });
    const loose = ts.filter(t => !t.projectId); if (loose.length) { out.push(`\n## Tasks without a project (${loose.length})`); loose.slice(0, 30).forEach(t => out.push(tl(t))); }
    const pages = W.AFP ? AFP.pages().filter(p => !p.deletedAt && inWs(p)) : []; if (pages.length) { out.push(`\n## Pages (${pages.length})`); pages.slice(0, 120).forEach(p => out.push(`- ${p.title || "Untitled"}: ${String(p.body || "").replace(/!\[(?<!!\[[^\]]*?!\[)[^\]]*\]\([^)\]]*(?:\](?!\()[^)\]]*)*\)/g, "").replace(/\[\[(?<!\[\[[^\]]*?\[\[)[^\]]*\]\]/g, "").replace(/[#>*_`]/g, "").replace(/\s+/g, " ").trim().slice(0, 140)}`)); }
    const tg = allTags(); if (tg.length) out.push(`\n## Tags: ${tg.slice(0, 60).map(t => "#" + t).join(" ")}`);
    return { name, text: out.join("\n").slice(0, WS_MAX) };
  }
  let WSX = null;
  /** Open the Whole workspace dialog: a digest of the open workspace (refused for an end-to-end encrypted space unless confirmed) added as context. */
  function pickWs(add) {
    const d = digest(); let e2e = false; try { const sp = TrellisSpaces.get(OrgWs.active()); e2e = !!(sp && sp.e2e); } catch (x) { e2e = false; }
    WSX = { d, add, e2e }; B.test.ws = WSX;
    openModal(String(html`<h2>${L("cws", "Whole workspace…")}</h2><p>${L("wsSub", "A summary of “{name}” (about {kb} KB: projects, open tasks, pages, tags) goes with each question. No other workspace is read.", { name: d.name || "Trellis", kb: Math.max(1, Math.round(d.text.length / 1024)) })}</p>
      ${e2e ? html`<p class="afa-err" role="alert">${L("e2e", "End-to-end encrypted space: the summary leaves the encryption when sent to your AI provider.")}</p><label class="switch"><input type="checkbox" id="aibE2e"><span>${L("e2eOk", "Send it anyway")}</span></label>` : ""}
      <details><summary>${LX("ux.notesPreview", "Preview")}</summary><pre class="aib-wsprev">${d.text}</pre></details>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button type="button" class="btn primary" data-act="aib-ws-ok">${LX("capture.add", "Add")}</button></div>`));
  }
  ACT["aib-ws-ok"] = () => {
    if (!WSX) return; if (WSX.e2e && !(document.getElementById("aibE2e") || {}).checked) { const c = document.getElementById("aibE2e"); if (c) c.focus(); return; }
    const { d, add } = WSX; WSX = null; closeModal(); add({ kind: "ext", id: "ws", label: "🗂 " + (d.name || "Trellis"), text: d.text, max: WS_MAX + 200 });
  };
  /* ---------- a collection (AFFiNE 118): its docs (and tasks) as context ---------- */
  const COLL_MAX = 16000;
  /** The text of a collection: each member's title and its body or notes, in member order, at most COLL_MAX characters. */
  function collText(c) {
    const O = DocsOrg; const out = [`# Collection "${c.title || ""}"`];
    O.members(c.id).forEach(m => { if (m.kind === "page") out.push(`\n## ${m.label}\n${String(m.rec.body || "").trim()}`); else if (m.kind === "task") out.push(`\n## Task: ${m.label}${m.rec.due ? " (due " + m.rec.due + ")" : ""}\n${String(m.rec.notes || "").trim()}`); });
    return out.join("\n").slice(0, COLL_MAX);
  }
  let CL = null;
  /** Open the collection picker (the open workspace's collections); the chosen one's docs become a context chip. */
  function pickColl(add) {
    const cs = DocsOrg.collections(); CL = { cs, add };
    openModal(String(html`<h2>${L("ccoll", "A collection…")}</h2>${cs.length ? html`<div class="stack aib-atts">${cs.map((c, i) => html`<button type="button" class="choice" data-act="aib-coll" data-v="${i}"><b>${c.title || ""}</b><span class="muted"> ${L("collN", "{n} items", { n: DocsOrg.memberIds(c).length })}</span></button>`)}</div>` : html`<p class="muted">${LX("dx.org.noColls", "No collections yet.")}</p>`}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button></div>`));
  }
  /** The picked collection becomes a context chip (its docs and tasks as text). */
  ACT["aib-coll"] = el => { const c = CL && CL.cs[+el.dataset.v]; if (!c) return; const add = CL.add; CL = null; closeModal(); add({ kind: "ext", id: "coll:" + c.id, label: "🗃 " + (c.title || ""), text: collText(c), max: COLL_MAX + 200 }); };
  /** Run the picker of a "More context" choice (file, att, coll, ws) with the chat's add(chip). */
  function pick(v, add) { if (v === "file") pickFile(add); else if (v === "att") pickAtt(add); else if (v === "ws") pickWs(add); else if (v === "coll") pickColl(add); }
  addStyle(`.aib-wsprev{max-height:30vh;overflow:auto;white-space:pre-wrap;font-size:12px;background:var(--surface-2);padding:8px;border-radius:6px}.aib-atts{max-height:50vh;overflow:auto}`);
  Object.assign(B, { pick, digest, attachments, pdfText, collText });
})();
