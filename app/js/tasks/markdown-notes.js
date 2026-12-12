/* Markdown notes; list density (Ctrl/Cmd+Shift+C).
 * Loads at start-up (an index.html script).
 * ACT handlers: px-density. Settings written: density. Strings: density.*, links.*.
 * Tests: redteam-client2.smoke.js, redteam-client3.smoke.js.
 */
"use strict";
/* ======================================================================
   2. MARKDOWN NOTES (marked + DOMPurify from cdnjs, built-in fallback)
   ====================================================================== */
function mdInline(s) {
  let h = esc(s).replace(/\uE001/g, ""); // the link placeholder mark below (private use: callers keep \u0001 / \u0002 for their own) never comes from the text
  const codes = []; h = h.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  // [text](url) links are held out as placeholders while bare addresses are linked: the autolink step would otherwise find
  // "(https://…" inside the href it just wrote and nest a second <a> in the attribute (an attribute break-out from a title)
  const links = []; const hold = html => { links.push(html); return `\uE001${links.length - 1}\uE001`; };
  h = h.replace(/\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, (m, t, u) => hold(`<a href="${u}">${t}</a>`));
  h = h.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)\uE001]+)/g, (m, p, u) => `${p}${hold(`<a href="${u}">${u}</a>`)}`);
  h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>");
  h = h.replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>");
  h = h.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  h = h.replace(/\uE001(\d+)\uE001/g, (m, i) => links[+i]);
  return h.replace(/\u0001(\d+)\u0001/g, (m, i) => `<code>${codes[+i]}</code>`);
}
/* MD_LAYERS: fns(src, inner) → html around the core renderer, first pushed innermost; Pipes "md:src" / "md:html" run in
   every core render; MD_FALLBACK.set(fn) replaces the fallback renderer (app/CONTRACT.md section 5). */
const MD_LAYERS = [];
let mdFallbackFn = null;
const MD_FALLBACK = { set: fn => { mdFallbackFn = fn; } };
/** Minimal renderer used when the CDN libraries are unavailable: paragraphs, headings, lists, read-only checkboxes, code, links. */
function mdFallback(src) {
  if (mdFallbackFn) return mdFallbackFn(src);
  const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n"); let out = "", list = null, para = [], code = null;
  const flushP = () => { if (para.length) { out += `<p>${para.map(mdInline).join("<br>")}</p>`; para = []; } };
  const flushL = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const ln of lines) {
    if (code !== null) { if (/^\s*```/.test(ln)) { out += `<pre><code>${esc(code.join("\n"))}</code></pre>`; code = null; } else code.push(ln); continue; }
    if (/^\s*```/.test(ln)) { flushP(); flushL(); code = []; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(\S.*|)$/.exec(ln))) { flushP(); flushL(); const n = Math.min(6, m[1].length + 2); out += `<h${n}>${mdInline(m[2])}</h${n}>`; continue; }
    if ((m = /^\s*[-*+]\s+\[([ xX])\]\s+(?!\s)(.*)$/.exec(ln))) { flushP(); if (list !== "ul") { flushL(); out += `<ul class="md-tasks">`; list = "ul"; } out += `<li><input type="checkbox" disabled ${m[1] !== " " ? "checked" : ""}> ${mdInline(m[2])}</li>`; continue; }
    if ((m = /^\s*[-*+]\s+(?!\s)(.*)$/.exec(ln))) { flushP(); if (list !== "ul") { flushL(); out += "<ul>"; list = "ul"; } out += `<li>${mdInline(m[1])}</li>`; continue; }
    if ((m = /^\s*\d+[.)]\s+(?!\s)(.*)$/.exec(ln))) { flushP(); if (list !== "ol") { flushL(); out += "<ol>"; list = "ol"; } out += `<li>${mdInline(m[1])}</li>`; continue; }
    if ((m = /^>\s?(.*)$/.exec(ln))) { flushP(); flushL(); out += `<blockquote>${mdInline(m[1])}</blockquote>`; continue; }
    if (!ln.trim()) { flushP(); flushL(); continue; }
    flushL(); para.push(ln);
  }
  if (code !== null) out += `<pre><code>${esc(code.join("\n"))}</code></pre>`;
  flushP(); flushL();
  return out;
}
/** Whether marked and DOMPurify are loaded (else notes render with the built-in fallback). */
const mdLibs = () => typeof window !== "undefined" && window.marked && typeof window.marked.parse === "function" && window.DOMPurify && typeof window.DOMPurify.sanitize === "function";
/* Raw HTML written into a note (or arriving by sync, import or an AI answer) gets no CSS and no zero-click remote loads
   besides images (WEB-R2-01 / SUP-R2-02): no <style>, no style / srcset / background / ping attributes, no popovers, and
   class names only from the editor's own vocabulary (text / highlight colours, task items, code languages), so the app's
   own position:fixed classes can't be borrowed for an overlay. Media get preload="none" in the final pass (js/security/sanitizer.js).
   id / name values get a "user-content-" prefix (WEB-R3-03), so a note can't take the id of one of the app's own elements. */
const MD_PURIFY = { USE_PROFILES: { html: true }, ALLOW_DATA_ATTR: false, SANITIZE_NAMED_PROPS: true, FORBID_TAGS: ["style", "link", "meta", "base", "picture", "track", "form", "button", "select", "textarea", "iframe", "frame", "object", "embed", "template", "noscript", "applet", "portal", "dialog"], FORBID_ATTR: ["style", "srcset", "background", "ping", "lowsrc", "dynsrc", "poster", "autoplay", "popover", "popovertarget", "popovertargetaction"] };
const MD_CLASS = /^(afe-c-[a-z]+|afe-bg-[a-z]+|ux-task|task-list-item(-checkbox)?|contains-task-list|language-[\w+#.-]{1,40})$/;
/** Strip author-written classes (except the renderer's own) and inputs / media from raw HTML in a note, so it gets no app styling or controls. */
function mdAuthorClean(html) {
  if (typeof document === "undefined" || !/\sclass=|<(input|audio|video)\b/i.test(html)) return html;
  const tpl = document.createElement("template"); tpl.innerHTML = html;
  tpl.content.querySelectorAll("[class]").forEach(el => { const keep = [...el.classList].filter(c => MD_CLASS.test(c)); if (keep.length) el.className = keep.join(" "); else el.removeAttribute("class"); });
  tpl.content.querySelectorAll("input[type=image i]").forEach(el => el.remove());
  if (window.TrellisSafe && TrellisSafe.quietMedia) TrellisSafe.quietMedia(tpl.content);
  return tpl.innerHTML;
}
/** Notes → safe HTML. [[task:id|label]] / [[project:id|label]] become in-app links (struck through when missing). Checkboxes are display-only.
 *  Pipes "md:out" runs last, on what the layers made: js/security/sanitizer.js's scrub, then js/security/client-hardening.js
 *  (both Pipes.SECURITY stages, in load order; a throw leaves the call). */
function notesMarkdownHTML(src) { return Pipes.run("md:out", MD_LAYERS.reduce((inner, f) => s => f(s, inner), mdCore)(src)); }
/** The core notes renderer: Pipes "md:src", [[task / project]] links held out, marked + DOMPurify (or the fallback), links restored and Pipes "md:html". */
function mdCore(src) {
  src = Pipes.run("md:src", src);
  const links = [];
  const text = String(src || "").replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]]+))?\]\]/gi, (m, kind, id, label) => { links.push({ kind: kind.toLowerCase(), id, label }); return `TRELLISLINK${links.length - 1}X`; });
  let html;
  if (mdLibs()) { try { html = mdAuthorClean(window.DOMPurify.sanitize(window.marked.parse(text, { gfm: true, breaks: true, async: false }), MD_PURIFY)); /* rtc: raw HTML in notes can't carry data-act / data-* (the app adds its own links after this) */ } catch (e) { html = mdFallback(text); } }
  else html = mdFallback(text);
  html = html.replace(/TRELLISLINK(\d+)X/g, (m, i) => {
    const l = links[+i]; if (!l) return "";
    const o = l.kind === "task" ? S.tasks[l.id] : S.projects[l.id]; const gone = !o || o.deletedAt;
    const label = esc(l.label || (o && (o.title || o.name)) || "Missing");
    if (gone) return `<span class="md-link gone" title="${o ? `This ${l.kind} is in the Trash` : `This ${l.kind} no longer exists`}">${label}</span>${o ? ` <button type="button" class="btn sm md-restore" data-act="md-restore" data-v="${esc(l.kind)}:${esc(l.id)}">${esc(pxT("links.restore"))}</button>` : ""}`;
    return l.kind === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${esc(l.id)}">${label}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${esc(l.id)}">${label}</a>`;
  });
  if (typeof document !== "undefined") {
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    tpl.content.querySelectorAll("input").forEach(i => { i.disabled = true; i.setAttribute("aria-readonly", "true"); i.removeAttribute("name"); });
    tpl.content.querySelectorAll("a[href]").forEach(a => { if (!a.dataset.act) { a.target = "_blank"; a.rel = "noopener noreferrer"; } });
    html = tpl.innerHTML;
  }
  return Pipes.run("md:html", html);
}
document.addEventListener("input", e => { if (e.target && e.target.id === "d-notes" && S.openId) (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = "edit"; });

/* ======================================================================
   3. LIST DENSITY (Ctrl/Cmd+Shift+C cycles)
   ====================================================================== */
const DENSITIES = ["comfortable", "compact", "spacious"];
/** Switch the list density to the next one (compact, comfortable, roomy), save, redraw and toast (Ctrl/Cmd+Shift+C). */
function cycleDensity() {
  const cur = S.settings.density || "comfortable"; const next = DENSITIES[(DENSITIES.indexOf(cur) + 1) % DENSITIES.length];
  S.settings.density = next; saveSettings(); render();
  toast(pxT("density.toast", { name: pxT("density." + next) }));
  pxRefresh();
}
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key || "").toLowerCase() === "c") { e.preventDefault(); cycleDensity(); }
});
ACT["px-density"] = el => { S.settings.density = el.value; saveSettings(); render(); pxRefresh(); };

addStyle(`
body.dens-compact .row{padding-top:5px;padding-bottom:5px;gap:8px}
body.dens-compact .row-meta{margin-top:1px;gap:2px 10px;font-size:11px}
body.dens-compact .row-meta > span:nth-child(n+5){display:none}
body.dens-compact .check{width:18px;height:18px}
body.dens-spacious .row{padding-top:15px;padding-bottom:15px}
body.dens-spacious .row-meta{margin-top:6px;gap:6px 14px}
.md-notes{border:1px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--surface);overflow-wrap:anywhere;max-width:100%;overflow-x:auto}
.md-notes p,.md-notes ul,.md-notes ol,.md-notes blockquote,.md-notes pre{margin:6px 0}
.md-notes h1,.md-notes h2,.md-notes h3,.md-notes h4,.md-notes h5,.md-notes h6{font-family:var(--f-display);margin:.7em 0 .3em;line-height:1.25}.md-notes h1{font-size:1.6em}.md-notes h2{font-size:1.35em}.md-notes h3{font-size:1.15em}.md-notes h4{font-size:1em}.md-notes h5,.md-notes h6{font-size:.92em;text-transform:none}.md-notes h6{opacity:.8}
.md-notes ul,.md-notes ol{padding-left:22px}
.md-notes ul.md-tasks,.md-notes ul:has(> li > input[type=checkbox]){list-style:none;padding-left:4px}
.md-notes input[type=checkbox]{accent-color:var(--accent);margin:0 6px 0 0;vertical-align:-2px}
.md-notes code{font-family:var(--f-mono);font-size:12px;background:var(--surface-2);padding:1px 4px;border-radius:4px}
.md-notes pre{background:var(--surface-2);padding:8px;border-radius:8px;overflow-x:auto}
.md-notes pre code{background:none;padding:0}
.md-notes blockquote{border-left:3px solid var(--line);padding-left:10px;color:var(--muted)}
.md-notes a{color:var(--accent)}
.md-notes table{border-collapse:collapse;display:block;overflow-x:auto}
.md-notes td,.md-notes th{border:1px solid var(--line);padding:3px 6px}
.md-link{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
.md-link.gone{color:var(--muted);text-decoration:line-through} .md-restore{padding:0 6px;font-size:11.5px;vertical-align:baseline}
`);
