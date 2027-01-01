/* Quick add: highlighted tokens, click to keep literal, per-token switches (prefix ux).
 * Loads at start-up (an index.html script).
 * ACT handlers: ux-qa-hl, ux-qa-tok. Registers: SETTINGS_SECTIONS, QA_LAYERS, Hooks: quickadd:submitted,
 *   capture:open. Settings written: qaHighlight (not in SYNC_KEYS), qaTokens.
 * Tests: ui-extra.smoke.js.
 */
"use strict";
(function () {
  if (!window.UX) return;
  const W = UX;
  const { $1, UT } = W._h;
  /* ======================================================================
     QUICK ADD: INLINE TOKEN HIGHLIGHTING, CLICK TO KEEP LITERAL, PER-TOKEN SWITCHES
     ====================================================================== */
  const QA_IDS = ["qa", "capText"];
  const LIT = new Map(); // input id → {val, lits: [{s, e, text}]}
  const litRec = el => { let r = LIT.get(el.id); if (!r) { r = { val: el.value, lits: [] }; LIT.set(el.id, r); } return r; };
  /** Keep el's kept-literal ranges in step with an edit: find the changed span between the old and new value and shift, cut or drop the ranges it touches. */
  function trackEdit(el) {
    const r = litRec(el); const o = r.val, n = el.value; if (o === n) return;
    if (!n || !r.lits.length) { if (!n) r.lits = []; r.val = n; return; }
    let p = 0; while (p < o.length && p < n.length && o[p] === n[p]) p++;
    let s = 0; while (s < o.length - p && s < n.length - p && o[o.length - 1 - s] === n[n.length - 1 - s]) s++;
    const oe = o.length - s, d = n.length - o.length;
    r.lits = r.lits.filter(l => l.e <= p || l.s >= oe).map(l => (l.s >= oe ? { s: l.s + d, e: l.e + d, text: l.text } : l));
    r.val = n;
  }
  const validLits = el => { const r = LIT.get(el.id); if (!r) return []; trackEdit(el); return r.lits.filter(l => el.value.slice(l.s, l.e) === l.text); };
  /** The kept-literal ranges of the quick-add field whose value is text (or its trimmed form, offset by the leading spaces); [] when none matches. */
  function litsForText(text) {
    for (const id of QA_IDS) {
      const el = document.getElementById(id); if (!el || !LIT.has(id)) continue;
      const v = el.value; let off = -1;
      if (v === text) off = 0; else if (v.trim() === text) off = v.length - v.trimStart().length;
      if (off < 0) continue;
      return validLits(el).map(l => [l.s - off, l.e - off]).filter(x => x[0] >= 0 && x[1] <= text.length);
    }
    return [];
  }
  const KIND_OF_CHIP = { tag: "tag", context: "context", project: "project", section: "project", due: "date", start: "date", planned: "date", review: "date", priority: "priority", estimate: "estimate", spent: "estimate", repeat: "repeat", person: "person", area: "area", status: "status", myday: "status", focused: "status", starred: "status", remind: "reminder", r: "reminder", energy: "energy" };
  const TOKEN_KINDS = [["tag", "Tag syntax"], ["context", "Context syntax"], ["project", "Project and section syntax"], ["date", "Date syntax (dates, times, start, planned)"], ["deadline", "Deadline syntax"], ["priority", "Priority syntax"], ["estimate", "Time estimate syntax"], ["repeat", "Repeat syntax"], ["reminder", "Reminder syntax"], ["person", "Person syntax"], ["area", "Area syntax"], ["status", "Status and list syntax"], ["energy", "Energy syntax"]];
  const offKinds = () => { const q = S.settings.qaTokens || {}; return new Set(Object.keys(q).filter(k => q[k] === false)); };
  const PUA = 0xF300;
  // parse0: the parser below this file's QA_LAYERS layer (also for the highlight overlay and parseFull)
  const tokenLayer = text => parseFull(text).p;
  const parse0 = text => parseQuickBelow(tokenLayer, text);
  /** Parse text with the ranges kept literal: they are masked out for the parser and put back into the title (and every field that holds them). → the parse */
  function maskedParse(text, ranges) {
    if (!ranges.length) return parse0(text);
    const rs = ranges.slice().sort((a, b) => a[0] - b[0]).filter((r, i, arr) => i === 0 || r[0] >= arr[i - 1][1]);
    let masked = "", last = 0; const orig = [];
    rs.forEach((r, i) => { masked += text.slice(last, r[0]) + String.fromCharCode(PUA + i); orig.push(text.slice(r[0], r[1])); last = r[1]; });
    masked += text.slice(last);
    const p = parse0(masked);
    const un = s => (typeof s === "string" ? s.replace(/[-]/g, c => orig[c.charCodeAt(0) - PUA] ?? "") : s);
    p.title = un(p.title); if (p.notes) p.notes = un(p.notes); if (p.newProjectName) p.newProjectName = un(p.newProjectName);
    if (p.assignee) p.assignee = un(p.assignee);
    p.tags = (p.tags || []).map(un); p.contexts = (p.contexts || []).map(un);
    p.chips = (p.chips || []).map(c => Object.assign({}, c, { label: un(c.label) }));
    return p;
  }
  const kindCache = new Map();
  /** The token kind of a highlighted piece (deadline, date, tag, context, project, priority, estimate, repeat, other) under the current quick-add style, cached. */
  function kindOf(gt) {
    const mode = S.settings.quickAddMode || "mindwtr"; const key = mode + "\u0001" + gt;
    if (kindCache.has(key)) return kindCache.get(key);
    let k = "other";
    if (/^\{[^{}]+\}$/.test(gt.trim())) k = "deadline";
    else {
      let p = null; try { p = parse0(gt); } catch (e) { /* not parsed: no tokens to show */ }
      const kinds = p ? (p.chips || []).map(c => KIND_OF_CHIP[c.kind]).filter(Boolean) : [];
      if (mode === "superprod" && /^!/.test(gt) && kinds.includes("date")) k = "deadline"; else k = kinds[0] || "other";
    }
    if (kindCache.size > 400) kindCache.clear();
    kindCache.set(key, k); return k;
  }
  const SIGIL = /^(?:[@#+!%/*~^{$]|p[1-4]$)/i;
  const normW = w => w.replace(/^\\(?=[@#+!%/*~^{])/, "").replace(/^["'(]+/, "").replace(/(?<![,.;:!?"')])[,.;:!?"')]+$/, "").toLowerCase();
  /** Recognised token groups in `text`: input words that are not in the parsed title (LCS alignment), split at sigils. */
  function tokenGroups(text, p, masked) {
    const words = []; const re = /\S+/g; let m;
    while ((m = re.exec(text))) words.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
    const tw = String(p.title || "").split(/\s+/).filter(Boolean).map(normW);
    const n = words.length, k = tw.length; const nw = words.map(x => normW(x.w));
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(k + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) dp[i][j] = nw[i] === tw[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const keep = new Array(n).fill(false); let i = 0, j = 0;
    while (i < n && j < k) { if (nw[i] === tw[j]) { keep[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    words.forEach((w, x) => { if (!nw[x] || masked.some(r => w.s < r[1] && w.e > r[0])) keep[x] = true; });
    // Split each unmatched run into tokens: a word joins the current token unless it starts with a sigil or reads as a
    // different kind of token on its own ("!3 tomorrow" = priority + date; "/due:next friday" and "fri 3pm" stay whole).
    const groups = []; let g = null;
    words.forEach((w, x) => {
      if (keep[x]) { g = null; return; }
      if (g && !SIGIL.test(w.w)) { const own = kindOf(w.w); if (own === "other" || own === g.kind || g.kind === "other") { g.e = w.e; g.kind = kindOf(text.slice(g.s, g.e)); return; } }
      g = { s: w.s, e: w.e, kind: kindOf(w.w) }; groups.push(g);
    });
    groups.forEach(gr => { gr.text = text.slice(gr.s, gr.e); gr.kind = kindOf(gr.text); });
    return groups;
  }
  /** Parse with the user's literal (un-highlighted) ranges and switched-off token kinds kept as plain text. */
  function parseFull(text) {
    text = String(text == null ? "" : text);
    const lits = litsForText(text); const off = offKinds();
    let ranges = lits.slice(); let p = maskedParse(text, ranges); const auto = [];
    if (off.size) for (let n = 0; n < 6; n++) {
      const bad = tokenGroups(text, p, ranges).filter(g => off.has(g.kind)); if (!bad.length) break;
      bad.forEach(g => { auto.push([g.s, g.e]); ranges.push([g.s, g.e]); }); p = maskedParse(text, ranges);
    }
    return { p, lits, auto, ranges };
  }
  QA_LAYERS.push(tokenLayer); // switched-off kinds and kept-literal ranges stay text in the title
  W.parseFull = parseFull; W.tokenGroups = tokenGroups;
  /** Draw the quick-add highlight overlay for el: recognised tokens coloured by kind (switched-off kinds and kept literals plain), scrolled with the field; removed when off or empty. */
  function renderHL(el) {
    if (!el || !el.isConnected) return;
    const form = el.parentElement; if (!form) return;
    let ov = form.querySelector(":scope > .ux-hl");
    const v = el.value; const on = S.settings.qaHighlight !== false;
    if (!on || !v.trim() || v.trim().split(/\r?\n/).filter(x => x.trim()).length > 1) { if (ov) ov.innerHTML = ""; return; }
    if (!ov) { ov = document.createElement("div"); ov.className = "ux-hl"; ov.setAttribute("aria-hidden", "true"); form.insertBefore(ov, el); form.classList.add("ux-hl-host"); el.classList.add("ux-hl-ta"); }
    let r; try { r = parseFull(v); } catch (e) { return; }
    const groups = tokenGroups(v, r.p, r.ranges);
    const segs = groups.map(g => ({ s: g.s, e: g.e, lit: false, kind: g.kind })).concat(r.lits.map(([s, e]) => ({ s, e, lit: true }))).sort((a, b) => a.s - b.s);
    let h = "", last = 0;
    segs.forEach(sg => {
      if (sg.s < last) return;
      h += esc(v.slice(last, sg.s)) + (sg.lit ? `<span class="ux-lit" data-s="${sg.s}" data-e="${sg.e}">` : `<mark class="qa-hl ux-k-${esc(sg.kind)}" data-s="${sg.s}" data-e="${sg.e}" data-kind="${esc(sg.kind)}">`) + esc(v.slice(sg.s, sg.e)) + (sg.lit ? "</span>" : "</mark>");
      last = sg.e;
    });
    ov.innerHTML = h + esc(v.slice(last)) + "​";
    const cs = getComputedStyle(el);
    ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "textIndent", "wordSpacing", "textTransform"].forEach(k => { ov.style[k] = cs[k]; });
    ov.style.left = el.offsetLeft + "px"; ov.style.top = el.offsetTop + "px"; ov.style.width = el.offsetWidth + "px"; ov.style.height = el.offsetHeight + "px";
    ov.scrollTop = el.scrollTop;
  }
  W.renderHL = renderHL;
  const hlAll = () => QA_IDS.forEach(id => { const el = document.getElementById(id); if (el) renderHL(el); });
  /** Redraw the chips preview of the quick-add box (single-line text only) or of the capture dialog. */
  function refreshPreview(el) {
    if (el.id === "qa") { const pv = $1("#qaPreview"); const v = el.value; if (pv && v.trim() && !/\n(?<!\n\s*?\n)\s*\S/.test(v.trim())) pv.innerHTML = previewChips(parseQuick(v)); }
    else if (el.id === "capText") capturePreview();
  }
  document.addEventListener("input", e => { const el = e.target; if (el && QA_IDS.includes(el.id)) { trackEdit(el); requestAnimationFrame(() => renderHL(el)); } }, true);
  document.addEventListener("scroll", e => { const el = e.target; if (el && QA_IDS.includes(el.id)) { const ov = el.parentElement && el.parentElement.querySelector(":scope > .ux-hl"); if (ov) ov.scrollTop = el.scrollTop; } }, true);
  window.addEventListener("resize", () => requestAnimationFrame(hlAll));
  document.addEventListener("click", e => {
    const el = e.target; if (!el || !QA_IDS.includes(el.id) || el.selectionStart !== el.selectionEnd) return;
    const ov = el.parentElement && el.parentElement.querySelector(":scope > .ux-hl"); if (!ov) return;
    const hit = [...ov.querySelectorAll("mark.qa-hl, .ux-lit")].find(m => [...m.getClientRects()].some(r => e.clientX >= r.left - 1 && e.clientX <= r.right + 1 && e.clientY >= r.top - 1 && e.clientY <= r.bottom + 1));
    if (!hit) return;
    const s = +hit.dataset.s, en = +hit.dataset.e; const r = litRec(el); trackEdit(el);
    if (hit.classList.contains("ux-lit")) r.lits = r.lits.filter(l => !(l.s === s && l.e === en));
    else r.lits.push({ s, e: en, text: el.value.slice(s, en) });
    renderHL(el); refreshPreview(el);
  });
  // A submitted (or re-opened) composer starts over: values cleared in code send no input event.
  const resetLit = id => { LIT.delete(id); const el = document.getElementById(id); if (el) requestAnimationFrame(() => renderHL(el)); };
  Hooks.on("quickadd:submitted", () => { const q = $1("#qa"); if (q && !q.value) resetLit("qa"); });
  Hooks.on("capture:open", () => { LIT.delete("capText"); });
  document.addEventListener("keydown", e => { const el = e.target; if (el && QA_IDS.includes(el.id) && e.key === "Enter") setTimeout(() => { if (!el.value) resetLit(el.id); }, 0); }, true);
  W.toggleLiteral = (id, s, e) => { const el = document.getElementById(id); if (!el) return; const r = litRec(el); trackEdit(el); const i = r.lits.findIndex(l => l.s === s && l.e === e); if (i >= 0) r.lits.splice(i, 1); else r.lits.push({ s, e, text: el.value.slice(s, e) }); renderHL(el); refreshPreview(el); };
  const QA_EX = { tag: { mindwtr: "#tag", trellis: "+tag", todoist: "@label", vikunja: "*label", ticktick: "#tag", superprod: "#tag" }, context: { mindwtr: "@context", trellis: "@context", todoist: "", vikunja: "", ticktick: "", superprod: "" }, project: { mindwtr: "+Project", trellis: "#Project", todoist: "#Project", vikunja: "+Project", ticktick: "~List", superprod: "+Project" }, priority: { mindwtr: "/priority:high", trellis: "p1", todoist: "p1", vikunja: "!3", ticktick: "!high", superprod: "!" }, estimate: { mindwtr: "/estimate:30m", trellis: "~30m", todoist: "for 30 min", vikunja: "", ticktick: "", superprod: "30m" }, deadline: { mindwtr: "{fri}", trellis: "{fri}", todoist: "{fri}", vikunja: "{fri}", ticktick: "{fri}", superprod: "!fri" } };
  /** Settings → Quick add tokens: highlight switch, and per token kind whether quick add reads it, for the current style. */
  function qaSettingsHTML() {
    const q = S.settings.qaTokens || {}; const mode = S.settings.quickAddMode || "mindwtr";
    return `<label class="switch"><input type="checkbox" data-act-change="ux-qa-hl" ${S.settings.qaHighlight !== false ? "checked" : ""}><span>${esc(UT("hl", "Highlight recognised words as you type"))}<div class="sub">${esc(UT("hlSub", "Click a highlighted word to keep it as plain text in the title; click it again to undo."))}</div></span></label>
      <div class="lbl">${esc(UT("tokTitle", "Short syntax switches"))}</div><p class="muted ux-small">${esc(UT("tokSub", "Turn off a kind of token and quick add leaves that text in the title as you typed it."))}</p>
      <div class="ux-toks">${TOKEN_KINDS.map(([k, l]) => { const ex = QA_EX[k] && QA_EX[k][mode]; return `<label class="switch"><input type="checkbox" data-act-change="ux-qa-tok" data-v="${k}" ${q[k] === false ? "" : "checked"}><span>${esc(UT("tok." + k, l))}${ex ? ` <code>${esc(ex)}</code>` : ""}</span></label>`; }).join("")}</div>`;
  }
  ACT["ux-qa-hl"] = el => { S.settings.qaHighlight = el.checked ? undefined : false; if (el.checked) delete S.settings.qaHighlight; saveSettings(); hlAll(); };
  ACT["ux-qa-tok"] = el => { const q = Object.assign({}, S.settings.qaTokens || {}); if (el.checked) delete q[el.dataset.v]; else q[el.dataset.v] = false; setSetting("qaTokens", q); kindCache.clear(); hlAll(); };
  SETTINGS_SECTIONS.push({ id: "ux-qa", title: () => UT("qaTitle", "Highlighting and short syntax"), html: qaSettingsHTML });
  Object.assign(W._h, { TOKEN_KINDS, hlAll, renderHL });

  addStyle(`
  .ux-hl-host{position:relative}
  .ux-hl{position:absolute;z-index:0;pointer-events:none;color:transparent;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;overflow:hidden;border-style:solid;border-color:transparent;box-sizing:border-box;margin:0}
  textarea.ux-hl-ta,input.ux-hl-ta{position:relative;z-index:1;background:transparent}
  .ux-hl mark{color:transparent;border-radius:4px;background:color-mix(in srgb,var(--accent) 22%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 35%,transparent)}
  .ux-hl mark.ux-k-tag,.ux-hl mark.ux-k-context{background:color-mix(in srgb,var(--p3) 20%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p3) 35%,transparent)}
  .ux-hl mark.ux-k-project,.ux-hl mark.ux-k-area{background:color-mix(in srgb,var(--p2) 22%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p2) 35%,transparent)}
  .ux-hl mark.ux-k-priority,.ux-hl mark.ux-k-deadline{background:color-mix(in srgb,var(--p1) 18%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p1) 32%,transparent)}
  .ux-hl .ux-lit{text-decoration:underline dotted;text-decoration-color:var(--muted);text-underline-offset:3px}
  .ux-toks{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:4px 12px}
  `);
})();
