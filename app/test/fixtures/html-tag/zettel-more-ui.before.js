/* Fixture for app/test/html-tag.smoke.js (HT-26): js/notes/zettel-more-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires
 * the same markup. Never loaded by the app. The original header follows. */
/* Slip-box extras, loaded on first use by js/notes/zettel-tools.js (ZKX.M; prefix zkx). Clean room from the documented behaviour
 * of Zettlr, Obsidian and The Archive (no code of theirs): note properties and the table / card view (Obsidian Properties and
 * Bases, rows 128, 133), the keyword register (Luhmann, row 45), writing statistics (Zettlr, row 82), focus / typewriter mode
 * (row 95), version history from the note head (row 101, js/notes/docs-history.js), compile into a manuscript (Zettlr projects,
 * row 111), Markdown / Word / HTML / PDF export (row 129), extract a heading (Obsidian Note composer, row 81), slip-box notes
 * on a whiteboard (Obsidian Canvas, row 126), the custom ID pattern settings (Zettlr, row 3) and the CSS snippet editor (row 124).
 * CONTRACT.md "Slip-box extras". Tests: test/zk-more.smoke.js. */
"use strict";
(() => {
  const X = ZKX, IT = LXP("zkx."), IZ = LXP("zk.");
  const $q = $, $qa = $$; // core.js
  const { isNote, typeOf } = ZK; // js/notes/zettel.js
  const titleOf = p => AFP.titleOf(p), cfg = () => ZK.cfg(), ix = () => ZK.index();
  const typeLabel = t => IZ("t" + t[0].toUpperCase() + t.slice(1), t);
  const flush = () => { try { W9P.flush(); } catch (e) { /* next flush */ } };
  /** Markdown → plain text for word counts and excerpts (code, link syntax and markup removed). */
  const plain = md => String(md || "").replace(/```[\s\S]*?```/g, " ").replace(/!?\[\[([^\]\n|]*\|)?([^\]\n]*)\]\]/g, "$2").replace(/[#>*_`~=]|\[([^\]]*)\]\([^)]*\)/g, (m, t) => t || "").replace(/\s+/g, " ").trim();
  const chars = md => plain(md).length;
  const cleanT = s => String(s || "").replace(/[[\]|\n]/g, " ").replace(/\s+/g, " ").trim();
  /** A small icon button with its label as aria-label and title (the label shown too for a non-icon class). */
  const btn = (act, icon, label, attrs = "", cls = "icon-btn sm") => `<button type="button" class="${cls}" data-act="${act}" ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}${cls.includes("icon-btn") ? "" : `<span>${esc(label)}</span>`}</button>`;
  X.files = [];
  /** Save a slip-box extras export (X.files keeps it for the tests) under a safe file name through core.js saveDownload; toasts "Saved" unless the app's own save dialog said so. @param {string} name @param {string|Uint8Array} data @param {string} type */
  function deliver(name, data, type) {
    X.files.push({ name, type, data }); if (X.test.noDownload) return;
    const file = String(name).replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim().slice(0, 120) || "note", host = !!(CAP.downloads && CAP.downloads.save);
    saveDownload(file, new Blob([data], { type }), type).then(ok => ok && !host && toast(IZ("saved", "Saved {name}", { name: file }))); // the app's own save dialog says it
  }
  const refresh = () => { if (/^settings/.test(S.route)) renderBody(); };

  /* ======================================================================
     WORDS WRITTEN PER DAY (row 82, Zettlr's writing statistics; this device: meta zkxWords = {"YYYY-MM-DD": words})
     ====================================================================== */
  const wc = s => (String(s || "").match(/[\p{L}\p{N}]\S*/gu) || []).length;
  const dayKey = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const nowD = () => wallNow();
  let pend = 0, ft = null;
  /** Add the words typed since the last flush to today's writing count (device meta zkxWords). */
  const wflush = () => { clearTimeout(ft); ft = null; if (!pend) return; const m = Object.assign({}, TrellisStorage.meta.get("zkxWords", {})); const k = dayKey(nowD()); m[k] = (m[k] || 0) + pend; pend = 0; Object.keys(m).sort().slice(0, -400).forEach(x => delete m[x]); TrellisStorage.meta.set("zkxWords", m); };
  X.words = () => { wflush(); return TrellisStorage.meta.get("zkxWords", {}); }; X.wc = wc;
  Store.on("change", cs => {
    if (X.quiet || Store.from(cs, "remote", "sync", "load", "restore", "sandbox", "migrate", "import")) return;
    cs.ops.forEach(op => {
      if (op.coll !== "pages" || op.kind !== "put" || !op.prev || !op.rec || !op.rec.zk || !op.rec.zk.id) return;
      let b0; try { b0 = JSON.parse(op.prev).body; } catch (e) { return; }
      const d = wc(op.rec.body) - wc(b0); if (d > 0 && d < 5000) { pend += d; if (!ft) ft = setTimeout(wflush, 4000); }
    });
  }, Store.PRIO.OBSERVE);
  window.addEventListener("pagehide", wflush);

  /* ======================================================================
     CSS SNIPPETS (row 124; settings.customCss = {on, items: [{id, name, css, on, scope: "notes" | "app"}]}, this device)
     ====================================================================== */
  /** User CSS without remote loads: comments, @import / @namespace, url() / src() other than data: raster images, image-set(),
   * image(), cross-fade(), element(), expression(), -moz-binding and behavior go; every escape is decoded first (u\72l( is url(,
   * image\-set( is image-set(; security review v80), except escaped quotes, braces, backslashes and line breaks, which can't
   * spell a function name; unbalanced braces or quotes refuse the snippet (it could leave its scope). null = refused. */
  /** Decode CSS escapes before matching (hex and every other character), keeping the ones that only matter inside strings. */
  const cssUnesc = s => String(s).replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?/g, (m, h) => { const c = String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff) || 0xfffd); return /["'\\{}\n\r\f]/.test(c) ? m : c; }).replace(/\\([^0-9a-fA-F\n\r\f"'\\])/g, "$1");
  /** Clean user CSS: comments, style tags, escapes, url(), @import and fonts removed, and capped in size, so it cannot load anything. */
  function clean(src) {
    let s = String(src || "").slice(0, 60000).replace(/\/\*[\s\S]*?(\*\/|$)/g, " ").replace(/<\/?style/gi, " ");
    s = cssUnesc(s);
    let dep = 0, q = "";
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\") i++; else if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === "{") dep++; else if (c === "}" && --dep < 0) return null; }
    if (dep || q) return null;
    return s.replace(/@(import|namespace)\b[^;{}]*;?/gi, "").replace(/\b(url|src)\(\s*(?!\s)(["']?)\s*(?!\s)([^"')]*)(?![^"')])\2\s*\)/gi, (m, f, qq, a) => (/^data:image\/(png|jpe?g|gif|webp)[;,]/i.test(a) ? m : "none"))
      .replace(/\b(url|src)\((?!\s*["']?data:image\/(png|jpe?g|gif|webp)[;,])/gi, "x-blocked(").replace(/(-webkit-)?image-set\(|\bimage\(|cross-fade\(|element\(|expression\(|-moz-binding|behavior\s*:/gi, "x-blocked(");
  }
  /** Put the enabled snippets in one <style id="zkx-css">: "notes" ones inside @scope (notes, the slip-box list and panel). */
  function applyCss() {
    let el = document.getElementById("zkx-css"); const c = S.settings.customCss || {};
    const css = c.on === false || /[?&#]nocss\b/.test(location.href) ? "" : (Array.isArray(c.items) ? c.items : []).filter(x => x && x.on !== false).map(x => { const k = clean(x.css); return k == null ? "" : x.scope === "app" ? k : `@scope (.afp-doc, .zk-list, .zk-panel, .zkx-cards) {\n${k}\n}`; }).join("\n");
    if (!css && !el) return "";
    if (!el) { el = document.createElement("style"); el.id = "zkx-css"; }
    if (el !== document.head.lastElementChild) document.head.appendChild(el); // after the theme and every other style
    el.textContent = css; return css;
  }
  new MutationObserver(() => { const el = document.getElementById("zkx-css"); if (el && el !== document.head.lastElementChild) document.head.appendChild(el); }).observe(document.head, { childList: true });
  X.cleanCss = clean; X.applyCss = applyCss;
  applyCss();

  /* ======================================================================
     NOTE PROPERTIES (row 128): page.zk.props = {key: value}; types in settings.zk.props = [{k, t, o?}]
     ====================================================================== */
  const PT = ["text", "number", "date", "checkbox", "select", "list", "url"];
  const PTK = { text: "afd.t.text", number: "afd.t.number", date: "io.cDate", checkbox: "afd.t.checkbox", select: "zkx.pt.select", list: "om.v.list", url: "edg.webUrl" };
  const ptLabel = t => LX(PTK[t], { text: "Text", number: "Number", date: "Date", checkbox: "Checkbox", select: "Choice", list: "List", url: "Web address" }[t]);
  const KEY_RE = /^[A-Za-z_][\w-]{0,39}$/;
  const defs = () => (Array.isArray(cfg().props) ? cfg().props : []).filter(d => d && KEY_RE.test(d.k) && PT.includes(d.t));
  /** The type of a property: its definition, else guessed from the values notes hold (imported front matter). */
  function typeOfProp(k) {
    const d = defs().find(x => x.k === k); if (d) return d.t;
    const vs = ix().ns.map(p => (p.zk.props || {})[k]).filter(v => v != null && v !== "");
    if (!vs.length) return "text"; if (vs.every(Array.isArray)) return "list";
    const s = vs.map(String); if (s.every(v => /^(true|false)$/i.test(v))) return "checkbox"; if (s.every(v => v.trim() !== "" && isFinite(+v))) return "number";
    if (s.every(v => /^\d{4}-\d\d-\d\d/.test(v))) return "date"; if (s.every(v => /^https?:\/\//i.test(v))) return "url"; return "text";
  }
  /** Every note property key: the defined ones, then the keys used on notes. */
  const propKeys = () => { const ks = defs().map(d => d.k); ix().ns.forEach(p => Object.keys(p.zk.props || {}).forEach(k => { if (!ks.includes(k) && KEY_RE.test(k)) ks.push(k); })); return ks; };
  /** A raw value → the stored value for a property type (checkbox, number, date, list, text); undefined when empty. */
  function coerce(t, raw) {
    if (raw == null) return undefined; if (t === "checkbox") return raw === true || /^(true|on|1)$/i.test(String(raw));
    if (t === "number") { const n = +raw; return String(raw).trim() !== "" && isFinite(n) ? n : undefined; }
    if (t === "list") return (Array.isArray(raw) ? raw : String(raw).split(",")).map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 50);
    const s = String(raw).trim().slice(0, 1000); if (t === "date") return /^\d{4}-\d\d-\d\d/.test(s) ? s.slice(0, 10) : s ? undefined : ""; return s;
  }
  /** Set (or with "" / [] / undefined remove) one property of a note. */
  function setProp(pid, k, v) {
    const p = AFP.get(pid); if (!isNote(p) || !KEY_RE.test(k)) return null; const pr = Object.assign({}, p.zk.props || {});
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete pr[k]; else pr[k] = v;
    ZK.setZk(pid, { props: Object.keys(pr).length ? pr : undefined }); flush(); return pr;
  }
  X.setProp = setProp; X.typeOfProp = typeOfProp; X.coerce = coerce;
  const show = (t, v) => (v == null ? "" : t === "checkbox" ? (coerce(t, v) ? "✓" : "") : Array.isArray(v) ? v.join(", ") : String(v));
  /** The input for one property value of a note, by type (checkbox, number, date, select, list, text). */
  function editor(pid, k, v, t, label) {
    const a = `data-act-change="zkx-prop" data-v="${esc(pid)}" data-k="${esc(k)}" aria-label="${esc(label || k)}"`;
    if (t === "checkbox") return `<input type="checkbox" ${a} ${coerce(t, v) ? "checked" : ""}>`;
    if (t === "select") { const o = ((defs().find(d => d.k === k) || {}).o || []); return `<select class="ctl sm" ${a}><option value=""></option>${o.concat(v && !o.includes(String(v)) ? [String(v)] : []).map(x => `<option ${String(v) === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`; }
    const ty = { number: "number", date: "date", url: "url" }[t] || "text";
    return `<input class="ctl sm" type="${ty}" ${a} value="${esc(show(t, v))}">`;
  }
  /** The Properties block under a note's title: each property with its editor and remove button, and Add property. */
  function propsHTML(p) {
    const pr = p.zk.props || {}; const ks = Object.keys(pr).filter(k => KEY_RE.test(k));
    return `<div class="zkx-props" role="group" aria-label="${esc(LX("afd.props", "Properties"))}">${ks.map(k => { const t = typeOfProp(k); return `<div class="zkx-prow"><span class="zkx-pk" title="${esc(ptLabel(t))}">${esc(k)}</span>${editor(p.id, k, pr[k], t, k)}${t === "url" && /^https?:\/\//i.test(pr[k]) ? `<a class="icon-btn sm" href="${esc(pr[k])}" target="_blank" rel="noopener noreferrer" aria-label="${esc(LX("edg.open", "Open"))}">${ic("link")}</a>` : ""}${btn("zkx-pdel", "x", IT("pdel", "Remove property"), `data-v="${esc(p.id)}" data-k="${esc(k)}"`)}</div>`; }).join("")}<button type="button" class="btn sm zkx-padd" data-act="zkx-padd" data-v="${esc(p.id)}">${ic("plus")}<span>${esc(LX("om.addProp", "Add property"))}</span></button></div>`;
  }
  ACT["zkx-prop"] = el => { const k = el.dataset.k, t = typeOfProp(k); setProp(el.dataset.v, k, coerce(t, el.type === "checkbox" ? el.checked : el.value)); };
  ACT["zkx-pdel"] = el => setProp(el.dataset.v, el.dataset.k, undefined);
  /** The Add property dialog: pick a defined property or define a new one (name and type). */
  function defForm(pid) {
    const ks = propKeys();
    openModal(`<h2>${esc(LX("om.addProp", "Add property"))}</h2><form data-form="zkx-padd" data-v="${esc(pid || "")}" class="stack" autocomplete="off"><label class="lbl">${esc(LX("mg.name", "Name"))}<input class="ctl" name="k" list="zkx-pks" required maxlength="40" pattern="[A-Za-z_][A-Za-z0-9_\\-]*" aria-describedby="zkx-perr"></label><datalist id="zkx-pks">${ks.map(k => `<option value="${esc(k)}">`).join("")}</datalist><label class="lbl">${esc(LX("zk.type", "Type"))}<select class="ctl" name="t">${PT.map(t => `<option value="${t}">${esc(ptLabel(t))}</option>`).join("")}</select></label><label class="lbl">${esc(IT("popts", "Choices (a, b, c)"))}<input class="ctl" name="o"></label><p id="zkx-perr" class="w12n-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("capture.add", "Add"))}</button></div></form>`);
    setTimeout(() => { const i = $q('#modalWrap input[name="k"]'); if (i) i.focus(); }, 30);
  }
  /** Define (or retype) a property for the whole box: {k, t, o}. */
  function define(k, t, o) {
    if (!KEY_RE.test(k) || !PT.includes(t)) return false; const ds = defs().filter(d => d.k !== k);
    ds.push(Object.assign({ k, t }, t === "select" && o && o.length ? { o: o.slice(0, 50).map(x => String(x).slice(0, 80)) } : {})); ZK.setCfg({ props: ds.slice(0, 60) }); return true;
  }
  X.define = define;
  ACT["zkx-padd"] = (el, e, c) => defForm(c.v);
  ACT["form:zkx-padd"] = f => {
    const k = f.k.value.trim(); if (!KEY_RE.test(k)) { $q("#zkx-perr").textContent = LX("w12n.idFormat", "Use letters, digits, dots, dashes or underscores (no spaces), up to 40 characters."); return; }
    if (!defs().some(d => d.k === k)) define(k, f.t.value, f.o.value.split(",").map(x => x.trim()).filter(Boolean));
    closeModal(); const pid = f.dataset.v; if (pid && AFP.get(pid)) { const t = typeOfProp(k); setProp(pid, k, t === "checkbox" ? false : t === "list" ? ["…"] : t === "number" ? 0 : "…"); }
    renderBody();
  };
  ACT["zkx-pdef"] = el => { const k = el.dataset.k; if (el.value === "") ZK.setCfg({ props: defs().filter(d => d.k !== k) }); else define(k, el.value, (defs().find(d => d.k === k) || {}).o); renderBody(); };

  /* ======================================================================
     TABLE AND CARD VIEWS (row 133, Obsidian Bases): settings.zk.base = {view, cols, sort: {k, d}, f: [{k, op, v}]}
     ====================================================================== */
  const BUILT = {
    id: [() => "ID", p => String(p.zk.id)], title: [() => LX("sort.title", "Title"), p => titleOf(p)], type: [() => IZ("type", "Type"), p => typeLabel(typeOf(p))],
    tags: [() => IZ("tabTags", "Tags"), p => ix().tags.get(p.id) || []], created: [() => LX("dx.ed.p.created", "Created"), p => p.createdAt || 0], modified: [() => LX("plx.updated", "Updated"), p => p.updatedAt || p.createdAt || 0],
    words: [() => LX("dx.ed.p.words", "Words"), p => X.wc(p.body)], chars: [() => IT("cChars", "Characters"), p => chars(p.body)], links: [() => LX("dx.ed.links", "Links"), p => ix().out.get(p.id).size + ix().inn.get(p.id).size],
  };
  const OPS = ["has", "is", "not", "empty", "set", "gt", "lt"];
  const OPK = { has: "vx.fbContains", is: "vx.fbIs", not: "vx.fbIsNot", empty: "om.op.empty", set: "om.op.notempty", gt: "zkx.op.gt", lt: "zkx.op.lt" };
  const opLabel = o => LX(OPK[o], { has: "contains", is: "is", not: "is not", empty: "is empty", set: "is not empty", gt: "more than", lt: "less than" }[o]);
  const base = () => Object.assign({ view: "table", cols: ["id", "title", "type", "tags", "modified", "words"], sort: { k: "modified", d: -1 }, f: [] }, cfg().base || {});
  const setBase = patch => ZK.setCfg({ base: Object.assign(base(), patch) });
  const colLabel = k => (BUILT[k] ? BUILT[k][0]() : k);
  const val = (p, k) => (BUILT[k] ? BUILT[k][1](p) : (p.zk.props || {})[k]);
  const isDate = k => k === "created" || k === "modified";
  /** A note's value in a table column as text (dates localised, tags with #). */
  const cellText = (p, k) => { const v = val(p, k); if (isDate(k)) return v ? new Date(v).toLocaleDateString() : ""; if (k === "tags") return v.map(t => "#" + t).join(" "); return show(BUILT[k] ? "text" : typeOfProp(k), v); };
  /** Whether a note passes one table filter (is, is not, contains, empty, before / after, more / less). */
  function test(p, f) {
    const v = val(p, f.k); const list = Array.isArray(v) ? v.map(String) : v == null || v === "" ? [] : [String(v)]; const q = String(f.v || "").toLowerCase().replace(/^#/, "");
    if (f.op === "empty") return !list.length || (typeof v === "boolean" && !v); if (f.op === "set") return !!list.length && v !== false;
    if (f.op === "gt" || f.op === "lt") { const a = typeof v === "number" ? v : isDate(f.k) ? v : +v; const b = isDate(f.k) ? Date.parse(f.v) : +f.v; if (!isFinite(a) || !isFinite(b)) return false; return f.op === "gt" ? a > b : a < b; }
    const hit = f.op === "has" ? list.some(x => x.toLowerCase().includes(q)) : list.some(x => x.toLowerCase() === q);
    return f.op === "not" ? !hit : hit;
  }
  /** The notes the base view shows, filtered and sorted. */
  function rows() {
    const b = base(); let ns = ix().ns.filter(p => b.f.every(f => !f.k || test(p, f)));
    const k = b.sort && b.sort.k, d = b.sort && b.sort.d < 0 ? -1 : 1;
    if (k) { const key = p => { const v = val(p, k); return Array.isArray(v) ? v.join(",") : v; }; ns = ns.slice().sort((a, c) => { const x = key(a), y = key(c); return (typeof x === "number" && typeof y === "number" ? x - y : ZK.core.natCmp(String(x == null ? "" : x).toLowerCase(), String(y == null ? "" : y).toLowerCase())) * d; }); }
    return ns;
  }
  X.rows = () => rows().map(p => p.id);
  const sel = () => (S.ui.zkxSel = (S.ui.zkxSel || []).filter(id => isNote(AFP.get(id))));
  /** The slip-box table: columns (built-in fields and properties), filters, sort, grouping, saved bases and the rows. */
  function table() {
    const b = base(); const all = ["id", "title", "type", "tags", "created", "modified", "words", "chars", "links"].concat(propKeys()); const cols = b.cols.filter(k => all.includes(k));
    const ns = rows(); const lim = Math.max(300, +S.ui.zkxLim || 0); const chosen = sel();
    const seg = `<div class="seg" role="group" aria-label="${esc(LX("vx.view", "View"))}">${[["table", LX("afe.slash.table", "Table"), "table"], ["cards", IT("cards", "Cards"), "board"]].map(([v, l, i]) => `<button type="button" class="${b.view === v ? "on" : ""}" aria-pressed="${b.view === v}" data-act="zkx-base" data-op="view" data-v="${v}">${ic(i)}${esc(l)}</button>`).join("")}</div>`;
    const op = k => (S.ui.zkxDd || {})[k] ? " open" : "";
    const colsBox = `<details class="zkx-dd" data-dd="cols"${op("cols")}><summary>${esc(LX("afd.columns", "Columns"))}</summary><div class="zkx-ddb">${all.map(k => `<label class="zk-gt"><input type="checkbox" data-act-change="zkx-basec" data-op="col" data-k="${esc(k)}" ${cols.includes(k) ? "checked" : ""}>${esc(colLabel(k))}</label>`).join("")}</div></details>`;
    const fRow = (f, i) => `<div class="zkx-frow"><select class="ctl sm" data-act-change="zkx-basec" data-op="fk" data-i="${i}" aria-label="${esc(LX("vx.fbField", "Field"))}">${all.map(k => `<option value="${esc(k)}" ${f.k === k ? "selected" : ""}>${esc(colLabel(k))}</option>`).join("")}</select><select class="ctl sm" data-act-change="zkx-basec" data-op="fop" data-i="${i}" aria-label="${esc(LX("vx.fbOp", "Condition"))}">${OPS.map(o => `<option value="${o}" ${f.op === o ? "selected" : ""}>${esc(opLabel(o))}</option>`).join("")}</select>${f.op === "empty" || f.op === "set" ? "" : `<input class="ctl sm" data-act-change="zkx-basec" data-op="fv" data-i="${i}" value="${esc(f.v || "")}" aria-label="${esc(LX("vx.fbValue", "Value"))}">`}${btn("zkx-base", "x", LX("om.removeFilter", "Remove filter"), `data-op="fdel" data-i="${i}"`)}</div>`;
    const filt = `<details class="zkx-dd" data-dd="f"${op("f")}><summary>${esc(LX("filters.button", "Filters"))} <span class="muted">${b.f.length}</span></summary><div class="zkx-ddb">${b.f.map(fRow).join("")}<button type="button" class="btn sm" data-act="zkx-base" data-op="fadd">${ic("plus")}<span>${esc(IT("fAdd", "Add filter"))}</span></button></div></details>`;
    const pdefs = `<details class="zkx-dd" data-dd="p"${op("p")}><summary>${esc(LX("afd.props", "Properties"))}</summary><div class="zkx-ddb">${propKeys().map(k => `<label class="zkx-prow"><span class="zkx-pk">${esc(k)}</span><select class="ctl sm" data-act-change="zkx-pdef" data-k="${esc(k)}">${PT.map(t => `<option value="${t}" ${typeOfProp(k) === t ? "selected" : ""}>${esc(ptLabel(t))}</option>`).join("")}</select></label>`).join("") || `<p class="muted zk-small">${esc(LX("afd.noProps", "No properties yet."))}</p>`}<button type="button" class="btn sm" data-act="zkx-padd">${ic("plus")}<span>${esc(LX("om.addProp", "Add property"))}</span></button></div></details>`;
    const acts = `<span class="zkx-selacts"${chosen.length ? "" : " hidden"}><span class="muted">${esc(LX("bulk.selected", "{count} selected", { count: chosen.length }))}</span><button type="button" class="btn sm" data-act="zkx-compile" data-from="sel">${esc(IT("compile", "Compile"))}</button></span>`;
    const bar = `<div class="zkx-bbar">${seg}${colsBox}${filt}${pdefs}${acts}<span class="muted zk-small" data-zkx-count>${esc(LX("i7.nOfM", "{n} of {total}", { n: ns.length, total: ix().ns.length }))}</span></div>`;
    const shown = ns.slice(0, lim); const more = ns.length > lim ? `<div class="zk-more"><button type="button" class="btn sm" data-act="zkx-base" data-op="more">${esc(LX("w12n.showMore", "Show {n} more", { n: Math.min(300, ns.length - lim) }))}</button></div>` : "";
    if (b.view === "cards") return bar + `<div class="zkx-cards">${shown.map(p => `<article class="card zkx-card"><label class="zkx-ck"><input type="checkbox" data-act-change="zkx-basec" data-op="sel" data-v="${esc(p.id)}" ${chosen.includes(p.id) ? "checked" : ""} aria-label="${esc(LX("dx.org.select", "Select {title}", { title: titleOf(p) }))}"></label><button type="button" class="zkx-ct" data-act="zk-open" data-v="${esc(p.id)}" data-zk-prev="${esc(p.id)}"><span class="zk-id mono">${esc(p.zk.id)}</span> <b>${esc(titleOf(p))}</b></button><span class="zk-tchip zk-t-${typeOf(p)}">${esc(typeLabel(typeOf(p)))}</span><p class="zkx-cx">${esc(plain(p.body).slice(0, 180))}</p><div class="zkx-cp">${cols.filter(k => !["id", "title", "type"].includes(k)).map(k => { const t = cellText(p, k); return t ? `<span class="chip"><span class="muted">${esc(colLabel(k))}</span> ${esc(t)}</span>` : ""; }).join("")}</div></article>`).join("") || `<p class="muted">${esc(IZ("none", "No notes here."))}</p>`}</div>` + more;
    const th = k => { const on = b.sort && b.sort.k === k; return `<th scope="col" aria-sort="${on ? (b.sort.d < 0 ? "descending" : "ascending") : "none"}"><button type="button" class="zkx-th" data-act="zkx-base" data-op="sort" data-k="${esc(k)}">${esc(colLabel(k))}${on ? (b.sort.d < 0 ? " ↓" : " ↑") : ""}</button></th>`; };
    const td = (p, k) => (k === "title" ? `<td><button type="button" class="zkx-tl" data-act="zk-open" data-v="${esc(p.id)}" data-zk-prev="${esc(p.id)}">${esc(titleOf(p)) || `<span class="muted">${esc(LX("afp.untitled", "Untitled"))}</span>`}</button></td>` : BUILT[k] ? `<td class="${k === "id" ? "mono" : ""}">${esc(cellText(p, k))}</td>` : `<td>${editor(p.id, k, (p.zk.props || {})[k], typeOfProp(k), k + " · " + titleOf(p))}</td>`);
    return bar + `<div class="zkx-scroll"><table class="zkx-tab"><thead><tr><th scope="col"><input type="checkbox" data-act-change="zkx-basec" data-op="selall" aria-label="${esc(LX("dx.org.selAll", "Select all"))}" ${shown.length && shown.every(p => chosen.includes(p.id)) ? "checked" : ""}></th>${cols.map(th).join("")}</tr></thead><tbody>${shown.map(p => `<tr><td><input type="checkbox" data-act-change="zkx-basec" data-op="sel" data-v="${esc(p.id)}" ${chosen.includes(p.id) ? "checked" : ""} aria-label="${esc(LX("dx.org.select", "Select {title}", { title: titleOf(p) }))}"></td>${cols.map(k => td(p, k)).join("")}</tr>`).join("")}</tbody></table></div>${shown.length ? "" : `<p class="muted">${esc(IZ("none", "No notes here."))}</p>`}` + more;
  }
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.matches && d.matches("details[data-dd]")) S.ui.zkxDd = Object.assign({}, S.ui.zkxDd, { [d.dataset.dd]: d.open }); }, true);
  ACT["zkx-base"] = (el, e, c) => {
    const b = base(), op = el.dataset.op, i = +el.dataset.i;
    if (op === "view") setBase({ view: c.v === "cards" ? "cards" : "table" });
    else if (op === "sort") { const k = el.dataset.k; setBase({ sort: { k, d: b.sort && b.sort.k === k ? -b.sort.d : 1 } }); }
    else if (op === "fadd") { setBase({ f: b.f.concat([{ k: "tags", op: "has", v: "" }]) }); S.ui.zkxDd = Object.assign({}, S.ui.zkxDd, { f: true }); }
    else if (op === "fdel") setBase({ f: b.f.filter((x, j) => j !== i) });
    else if (op === "more") S.ui.zkxLim = Math.max(300, +S.ui.zkxLim || 0) + 300;
    renderBody();
  };
  ACT["zkx-basec"] = el => {
    const b = base(), op = el.dataset.op, i = +el.dataset.i;
    if (op === "col") setBase({ cols: el.checked ? b.cols.filter(k => k !== el.dataset.k).concat([el.dataset.k]) : b.cols.filter(k => k !== el.dataset.k) });
    else if (op === "fk" || op === "fop" || op === "fv") setBase({ f: b.f.map((x, j) => (j === i ? Object.assign({}, x, { [op.slice(1) === "k" ? "k" : op === "fop" ? "op" : "v"]: el.value }) : x)) });
    else if (op === "sel") { const s = sel(); S.ui.zkxSel = el.checked ? s.concat([el.dataset.v]) : s.filter(x => x !== el.dataset.v); }
    else if (op === "selall") { const ids = rows().slice(0, Math.max(300, +S.ui.zkxLim || 0)).map(p => p.id); S.ui.zkxSel = el.checked ? ids : []; }
    renderBody();
  };

  /* ======================================================================
     KEYWORD REGISTER (row 45, Luhmann): every keyword, its count, entry notes (settings.zk.reg = {keyword: [noteId]}) and notes
     ====================================================================== */
  function reg() {
    const counts = ZK.tagTree(); const q = String(S.ui.zkxRq || "").toLowerCase().replace(/^#/, ""); const I = ix(); const R = cfg().reg || {};
    const keys = Object.keys(counts).filter(k => !q || k.includes(q)).sort((a, b) => a.localeCompare(b));
    const under = k => I.ns.filter(p => (I.tags.get(p.id) || []).some(t => t === k || t.startsWith(k + "/")));
    const item = (p, k, pinned) => `<li><button type="button" class="zk-bl" data-act="zk-open" data-v="${esc(p.id)}" data-zk-prev="${esc(p.id)}"><b><span class="zk-id mono">${esc(p.zk.id)}</span> ${esc(titleOf(p))}</b></button>${btn("zkx-reg", pinned ? "x" : "star", pinned ? IT("unpin", "Not an entry note") : IT("pin", "Make it an entry note"), `data-k="${esc(k)}" data-v="${esc(String(p.zk.id))}"`)}</li>`;
    const letters = [...new Set(keys.map(k => k[0].toUpperCase()))];
    return `<div class="zk-bar"><input class="ctl" type="search" data-zkx-rq value="${esc(S.ui.zkxRq || "")}" placeholder="${esc(IT("rFind", "Find a keyword"))}" aria-label="${esc(IT("rFind", "Find a keyword"))}"></div><p class="muted zk-small">${esc(IT("rHelp", "Each keyword points to a few entry notes where reading starts (Luhmann's register). Pin them with the star."))}</p>`
      + (letters.length > 1 ? `<nav class="zkx-az" aria-label="A–Z">${letters.map(l => `<a href="#zkx-r-${esc(l)}" data-act="zkx-reg" data-op="jump" data-v="${esc(l)}">${esc(l)}</a>`).join("")}</nav>` : "")
      + (keys.length ? keys.map((k, i) => {
        const ns = under(k); const pins = (Array.isArray(R[k]) ? R[k] : []).map(id => I.byZk.get(String(id))).filter(Boolean);
        const entries = pins.length ? pins : ns.filter(p => typeOf(p) === "structure").slice(0, 3); const rest = ns.filter(p => !entries.includes(p));
        const first = i === 0 || keys[i - 1][0].toUpperCase() !== k[0].toUpperCase();
        return `<section class="zkx-rk"${first ? ` id="zkx-r-${esc(k[0].toUpperCase())}"` : ""}><h3><button type="button" class="zk-tagb" data-act="zk-ftag" data-v="${esc(k)}">#${esc(k)}</button> <span class="muted">${counts[k]}</span></h3>${entries.length ? `<div class="zk-small muted">${esc(IT("entries", "Entry notes"))}</div><ul class="zkx-rl zkx-entry">${entries.map(p => item(p, k, pins.includes(p))).join("")}</ul>` : ""}${rest.length ? `<details><summary>${esc(LX("w12n.moreLeft", "{count, plural, one {# more note} other {# more notes}}", { count: rest.length }))}</summary><ul class="zkx-rl">${rest.slice(0, 200).map(p => item(p, k, false)).join("")}</ul></details>` : ""}</section>`;
      }).join("") : `<p class="muted">${esc(IZ("noTags", "No tags yet. Write #tag or #topic/subtopic in a note."))}</p>`);
  }
  let rqT = null;
  document.addEventListener("input", e => { const i = e.target; if (!i || !i.matches || !i.matches("[data-zkx-rq]")) return; S.ui.zkxRq = i.value; clearTimeout(rqT); rqT = setTimeout(() => { renderBody(); const j = $q("[data-zkx-rq]"); if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); } }, 150); });
  ACT["zkx-reg"] = (el, e) => {
    if (el.dataset.op === "jump") { if (e) e.preventDefault(); const t = document.getElementById("zkx-r-" + el.dataset.v); if (t) t.scrollIntoView({ block: "start" }); return; }
    const k = el.dataset.k, id = el.dataset.v; const R = Object.assign({}, cfg().reg || {}); const cur = Array.isArray(R[k]) ? R[k].slice() : [];
    R[k] = cur.includes(id) ? cur.filter(x => x !== id) : cur.concat([id]).slice(-5); if (!R[k].length) delete R[k];
    ZK.setCfg({ reg: R }); renderBody();
  };

  /* ======================================================================
     WRITING STATISTICS (row 82, Zettlr): words / characters per note, words written per day (this device), goal and streak
     ====================================================================== */
  /** {today, goal, streak, days: [{d, n}] (last 30, oldest first)} from the words-written log. */
  function writing() {
    const log = X.words(); const goal = +cfg().dailyGoal || 0; const now = nowD(); const met = n => (goal ? n >= goal : n > 0);
    const days = []; for (let i = 29; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); days.push({ d: dayKey(d), n: log[dayKey(d)] || 0 }); }
    let streak = 0; const d = new Date(now); if (!met(log[dayKey(d)] || 0)) d.setDate(d.getDate() - 1);
    while (met(log[dayKey(d)] || 0) && streak < 3660) { streak++; d.setDate(d.getDate() - 1); }
    return { today: log[dayKey(now)] || 0, goal, streak, days, total: Object.values(log).reduce((a, b) => a + b, 0) };
  }
  X.writing = writing;
  /** The writing statistics page: totals, words per day (chart and streak), note types, tags and link counts. */
  function stats() {
    const ns = ix().ns; const per = ns.map(p => ({ p, w: X.wc(p.body), c: chars(p.body) })); const W = per.reduce((a, x) => a + x.w, 0), Cc = per.reduce((a, x) => a + x.c, 0);
    const w = writing(); const max = Math.max(1, ...w.days.map(x => x.n), w.goal);
    const by = S.ui.zkxSs === "c" ? "c" : S.ui.zkxSs === "t" ? "t" : "w"; per.sort((a, b) => (by === "t" ? ZK.core.natCmp(titleOf(a.p).toLowerCase(), titleOf(b.p).toLowerCase()) : b[by] - a[by]));
    const card = (n, l) => `<div class="zk-count card"><b>${esc(String(n))}</b><span>${esc(l)}</span></div>`;
    const nf = n => n.toLocaleString();
    return `<div class="zk-counts">${card(nf(ns.length), LX("vx.notes", "Notes"))}${card(nf(W), LX("dx.ed.p.words", "Words"))}${card(nf(Cc), IT("cChars", "Characters"))}${card(nf(ns.length ? Math.round(W / ns.length) : 0), IT("sAvg", "Words per note"))}</div>`
      + `<section class="zk-sec"><h3>${esc(IT("sToday", "Written today"))}</h3><div class="zkx-today"><b data-zkx-today>${nf(w.today)}</b> ${w.goal ? `<progress max="${w.goal}" value="${Math.min(w.today, w.goal)}" aria-label="${esc(LX("settings.goal", "Daily goal"))}"></progress> <span>${esc(IT("sOfGoal", "of {goal} words", { goal: nf(w.goal) }))}</span>` : ""}<span class="chip" data-zkx-streak>${esc(IT("sStreak", "{count, plural, =0 {No streak yet} one {# day in a row} other {# days in a row}}", { count: w.streak }))}</span><label class="zkx-goal">${esc(LX("settings.goal", "Daily goal"))}<input class="ctl sm" type="number" min="0" max="100000" step="50" value="${w.goal || ""}" data-act-change="zkx-goal"></label></div>`
      + `<ol class="zkx-bars" aria-label="${esc(IT("sDays", "Words written, last 30 days"))}">${w.days.map(x => `<li title="${esc(x.d)}: ${x.n}" aria-label="${esc(x.d)}: ${x.n}"><span style="height:${Math.round((x.n / max) * 100)}%" class="${w.goal && x.n >= w.goal ? "met" : ""}"></span></li>`).join("")}</ol><p class="muted zk-small">${esc(IT("sDevice", "Counted on this device."))}</p></section>`
      + `<section class="zk-sec"><h3>${esc(IT("sPer", "Words and characters per note"))}</h3><label class="zk-gl">${esc(LX("w12n.sortBy", "Sort notes by"))} <select class="ctl sm" data-act-change="zkx-ssort"><option value="w" ${by === "w" ? "selected" : ""}>${esc(LX("dx.ed.p.words", "Words"))}</option><option value="c" ${by === "c" ? "selected" : ""}>${esc(IT("cChars", "Characters"))}</option><option value="t" ${by === "t" ? "selected" : ""}>${esc(LX("sort.title", "Title"))}</option></select></label><div class="zkx-scroll"><table class="zkx-tab zkx-stab"><thead><tr><th scope="col">${esc(LX("sort.title", "Title"))}</th><th scope="col">${esc(LX("dx.ed.p.words", "Words"))}</th><th scope="col">${esc(IT("cChars", "Characters"))}</th></tr></thead><tbody>${per.slice(0, 300).map(x => `<tr><td><button type="button" class="zkx-tl" data-act="zk-open" data-v="${esc(x.p.id)}"><span class="zk-id mono">${esc(x.p.zk.id)}</span> ${esc(titleOf(x.p))}</button></td><td>${nf(x.w)}</td><td>${nf(x.c)}</td></tr>`).join("")}</tbody></table></div></section>`;
  }
  ACT["zkx-goal"] = el => { ZK.setCfg({ dailyGoal: Math.max(0, Math.min(100000, Math.round(+el.value) || 0)) || undefined }); renderBody(); };
  ACT["zkx-ssort"] = el => { S.ui.zkxSs = el.value; renderBody(); };

  /* ======================================================================
     THE NOTE PAGE: tools in the head, properties, heading extraction (rows 81, 95, 101, 111, 128, 129)
     ====================================================================== */
  function after(m) {
    if (m.kind === "edg-page") { const R = Edgeless._; if (R && R.st) R.drawSoon(); return; }
    const p = AFP.get(m.pageId); if (!isNote(p)) { if (FOCUS.on) focus(false); return; }
    const head = $q(`#viewBody .zk-head[data-zk-note="${CSS.escape(p.id)}"]`); if (!head) return;
    if (!$q(".zkx-tools", head)) head.insertAdjacentHTML("beforeend", `<span class="zkx-tools" role="group" aria-label="${esc(IZ("noteTools", "Note tools"))}">${btn("zkx-hist", "history", LX("dx.hist.menu", "Version history"), `data-v="${esc(p.id)}"`)}${btn("zkx-focus", "focus", IT("focus", "Focus mode"), `data-v="${esc(p.id)}" aria-pressed="${FOCUS.on}"`)}${btn("zkx-xh", "zktree", IT("xh", "Extract heading into a new note"), `data-v="${esc(p.id)}"`)}${btn("zkx-compile", "list", IT("compile", "Compile"), `data-v="${esc(p.id)}"`)}${btn("zkx-exp", "edgExport", LX("edg.export", "Export"), `data-v="${esc(p.id)}"`)}</span>`);
    let pb = head.parentNode.querySelector(":scope > .zkx-props"); if (pb) pb.remove();
    const anchor = head.nextElementSibling && head.nextElementSibling.classList.contains("zk-srcbox") ? head.nextElementSibling : head;
    anchor.insertAdjacentHTML("afterend", propsHTML(p));
    if (FOCUS.on && FOCUS.pid !== p.id) focus(false);
  }
  ACT["zkx-hist"] = (el, e, c) => DXH.open(c.v);

  /* ---------- extract a heading (row 81): the section becomes a note, a [[link]] stays in its place ---------- */
  function sections(md) {
    const L = String(md || "").split("\n"); const hs = []; let code = false;
    L.forEach((ln, i) => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return; } if (code) return; const m = /^(#{1,6})(?:\s+(?!\s)|\s+(?=\s$))(.*?(?:[^\s#]|#(?=\s+#))|.)\s*(?:#+\s*)?$/.exec(ln); if (m) hs.push({ level: m[1].length, text: m[2].replace(/\s\^[a-z0-9]{4,12}$/, "").replace(/[*_`]/g, "").trim(), a: i }); });
    hs.forEach((h, k) => { const nx = hs.slice(k + 1).find(x => x.level <= h.level); h.b = nx ? nx.a : L.length; });
    return hs;
  }
  X.sections = sections;
  /** Extract heading k (0-based, in reading order) of note pid into a new note; returns {note, undo} or null. */
  function extract(pid, k) {
    const p = AFP.get(pid); if (!isNote(p) || p.locked) return null; const L = String(p.body || "").split("\n"); const h = sections(p.body)[k]; if (!h) return null;
    const shift = h.level - 1; const inner = L.slice(h.a + 1, h.b).map(ln => (shift && /^#{2,6}\s/.test(ln) ? ln.slice(Math.min(shift, ln.indexOf(" ") - 1)) : ln)).join("\n").replace(/^\n+|\s+$/g, "");
    const before = p.body; const n = ZK.createNote({ title: h.text.slice(0, 300), body: inner, type: typeOf(p) === "fleeting" ? "fleeting" : "permanent", up: String(p.zk.id), rel: "branch", tags: p.zk.tags });
    const link = `[[${n.zk.id} ${cleanT(h.text)}]]`; const nb = L.slice(0, h.a).concat([link]).concat(h.b < L.length ? [""] : []).concat(L.slice(h.b)).join("\n");
    AFP.update(pid, { body: nb }); flush();
    return { note: n, link, undo: () => { const q = AFP.get(pid); if (q && q.body === nb) AFP.update(pid, { body: before }); AFP.trash(n.id); flush(); scheduleRender(); } };
  }
  X.extract = extract;
  /** Extract a heading section into a new note (with Undo) and re-render. */
  function doExtract(pid, k) { const r = extract(pid, k); if (!r) return; toast(IT("xhDone", "Moved “{title}” into a new note.", { title: titleOf(r.note) }), r.undo); renderBody(); }
  /** The heading the caret is in (index among the note's headings), or -1. */
  function caretHeading(pid) {
    const s = getSelection(); const n = s && s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement); const h = el && el.closest && el.closest(`.afp-doc[data-afp-page="${CSS.escape(pid)}"] :is(h1,h2,h3,h4,h5,h6)`);
    return h ? headIndex(pid, h) : -1;
  }
  /** Which heading with the same text heading h is on its page (0 for the first), so a heading link survives duplicate titles. @param {string} pid @param {HTMLElement} h @returns {number} */
  function headIndex(pid, h) {
    const doc = h.closest(".afp-doc"); const all = $qa(".afp-seg :is(h1,h2,h3,h4,h5,h6)", doc || document).filter(x => !x.closest(".afe-ui,.w11n-embed")); const t = h.textContent.replace(/​/g, "").trim();
    const nth = all.slice(0, all.indexOf(h)).filter(x => x.textContent.replace(/​/g, "").trim() === t).length; let seen = 0;
    return sections(AFP.get(pid).body).findIndex(x => x.text === t && seen++ === nth);
  }
  ACT["zkx-xh"] = (el, e, c) => {
    const pid = (c && c.v) || (/^page-(.+)$/.exec(S.route) || [])[1]; const p = AFP.get(pid); if (!isNote(p)) return;
    if (el && el.dataset.k != null) { closeModal(); doExtract(pid, +el.dataset.k); return; }
    const k = caretHeading(pid); if (k >= 0) { doExtract(pid, k); return; }
    const hs = sections(p.body);
    openModal(`<h2>${esc(IT("xh", "Extract heading into a new note"))}</h2><p class="sub">${esc(IT("xhSub", "The section becomes a note; a link stays in its place."))}</p><div class="stack">${hs.map((h, i) => `<button type="button" class="choice" data-act="zkx-xh" data-v="${esc(pid)}" data-k="${i}" style="padding-inline-start:${8 + (h.level - 1) * 12}px">${esc(h.text)}</button>`).join("") || `<p class="muted">${esc(LX("w12n.noHeadings", "No headings in this note."))}</p>`}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button></div>`);
  };
  /* a floating button beside the heading under the pointer: one click extracts it */
  let hb = null, hbH = null;
  document.addEventListener("mouseover", e => {
    const h = e.target && e.target.closest && e.target.closest(".afp-doc[data-afp-page] .afp-seg :is(h1,h2,h3,h4,h5,h6)");
    if (!h) { if (hb && !(e.target.closest && e.target.closest(".zkx-xhb"))) hb.hidden = true; return; }
    const pid = h.closest(".afp-doc").dataset.afpPage; if (!ZK.on() || !isNote(AFP.get(pid)) || h.closest(".afe-ui,.w11n-embed")) return;
    if (!hb) { hb = document.createElement("button"); hb.type = "button"; hb.className = "zkx-xhb icon-btn sm"; hb.innerHTML = ic("zktree"); hb.setAttribute("aria-label", IT("xh", "Extract heading into a new note")); hb.title = hb.getAttribute("aria-label"); hb.addEventListener("click", ev => { ev.preventDefault(); if (hbH && hbH.isConnected) { const d = hbH.closest(".afp-doc").dataset.afpPage; const k = headIndex(d, hbH); hb.hidden = true; if (k >= 0) doExtract(d, k); } }); document.body.appendChild(hb); }
    hbH = h; const r = h.getBoundingClientRect(); hb.style.top = Math.max(0, r.top + r.height / 2 - 14) + "px"; hb.style.left = Math.min(window.innerWidth - 34, r.right + 4) + "px"; hb.hidden = false;
  });
  document.addEventListener("scroll", () => { if (hb) hb.hidden = true; }, true);

  /* ---------- focus / typewriter mode (row 95) ---------- */
  const FOCUS = { on: false, pid: null, tw: true, bar: null };
  /** Focus mode on a note (or off): a distraction-free view with a word goal bar. */
  function focus(on, pid) {
    FOCUS.on = !!on; FOCUS.pid = on ? pid : null; document.documentElement.classList.toggle("zkx-focus", FOCUS.on);
    if (FOCUS.bar) { FOCUS.bar.remove(); FOCUS.bar = null; }
    if (on) {
      FOCUS.bar = document.createElement("div"); FOCUS.bar.className = "zkx-fbar"; FOCUS.bar.setAttribute("role", "toolbar"); FOCUS.bar.setAttribute("aria-label", IT("focus", "Focus mode"));
      FOCUS.bar.innerHTML = `<label class="zk-gt"><input type="checkbox" ${FOCUS.tw ? "checked" : ""} data-act-change="zkx-tw">${esc(IT("tw", "Typewriter scrolling"))}</label><button type="button" class="btn sm" data-act="zkx-focus">${esc(IT("focusOff", "Leave focus mode (Esc)"))}</button>`;
      document.body.appendChild(FOCUS.bar);
      try { if (!X.test.noFullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* not allowed here */ }
      setTimeout(() => { const ed = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg [contenteditable="true"]`); if (ed && !ed.contains(document.activeElement)) ed.focus(); }, 30);
    } else { try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* none */ } }
    $qa('[data-act="zkx-focus"][aria-pressed]').forEach(b => b.setAttribute("aria-pressed", String(FOCUS.on)));
    X.focusOn = FOCUS.on;
  }
  ACT["zkx-focus"] = (el, e, c) => { const pid = (c && c.v) || (/^page-(.+)$/.exec(S.route) || [])[1]; if (FOCUS.on) focus(false); else if (isNote(AFP.get(pid))) focus(true, pid); };
  ACT["zkx-tw"] = el => { FOCUS.tw = el.checked; };
  AFTER.push(m => { if (FOCUS.on && !(m && m.kind === "afp-page" && m.pageId === FOCUS.pid)) focus(false); });
  window.addEventListener("keydown", e => { if (FOCUS.on && e.key === "Escape" && !e.isComposing && $q("#modalWrap").hidden && !$q(".afe-pop")) focus(false); }, true);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && FOCUS.on && !X.test.noFullscreen) focus(false); });
  /** Typewriter scrolling: the line being written stays in the middle of the screen. */
  function typewriter() {
    if (!FOCUS.on || !FOCUS.tw) return; const s = getSelection(); if (!s || !s.rangeCount) return; const node = s.anchorNode; const ed = node && (node.nodeType === 1 ? node : node.parentElement); if (!ed || !ed.closest || !ed.closest(".afp-seg")) return;
    const r = s.getRangeAt(0).cloneRange(); let rc = r.getClientRects()[0]; if (!rc) rc = (ed.nodeType === 1 ? ed : ed.parentElement).getBoundingClientRect();
    const sc = $q("#scroll"); if (!sc) return; const box = sc.getBoundingClientRect(); const want = box.top + box.height * 0.45; const dy = rc.top - want;
    if (Math.abs(dy) > 4) { sc.scrollTop += dy; X.lastTw = dy; }
  }
  document.addEventListener("selectionchange", () => { if (FOCUS.on) requestAnimationFrame(typewriter); });
  X.typewriter = typewriter;

  /* ---------- export (row 129): Markdown, Word, HTML, PDF ---------- */
  /** {title, md} of a note for export: links as text, citations in the chosen style and references (js/notes/citation-styles.js). */
  function noteDoc(pid) {
    const d = W12N.citedDoc(pid); if (!d) return null;
    return { title: d.title, md: d.body + (d.refs.length ? `\n\n## ${d.heading}\n\n` + d.refs.map(r => r.md).join("\n\n") : "") + "\n" };
  }
  /** A note as a standalone HTML page (lib/doc-render.js, loaded by the caller). */
  function htmlOf(title, md) { const R = TrellisDocRender; return R.page({ title, bodyHTML: R.render(`# ${title}\n\n` + md, { headingIds: true }), lang: document.documentElement.lang || "en", footer: LX("dx.pub.footer", "Exported from Trellis on {date}", { date: new Date().toLocaleDateString() }) }); }
  X.htmlOf = htmlOf;
  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  /** Export a note as Markdown (front matter), Word, a web page or PDF; citations in the chosen style. @returns {*} the file data (a Promise for Word and HTML) */
  function exportNote(pid, fmt) {
    const p = AFP.get(pid); if (!isNote(p)) return null; const name = `${p.zk.id} ${cleanT(titleOf(p))}`;
    if (fmt === "md") { const md = ZK.noteMd(p); deliver(name + ".md", md, "text/markdown"); return md; }
    if (fmt === "pdf") return W12N.exportPdf(pid);
    const d = noteDoc(pid); if (!d) return null;
    if (fmt === "docx") return Lazy.use("office", () => { const b = W12N.docxBytes(d.title, d.md, [], ""); deliver(name + ".docx", b, DOCX); return b; }); // the office writers (js/notes/docs-io.js)
    return lzSrc("lib/doc-render.js").then(() => { const h = htmlOf(d.title, d.md); deliver(name + ".html", h, "text/html"); return h; }); // the renderer loads on first use
  }
  X.exportNote = exportNote;
  /** The note export formats (value, label). */
  const FMTS = () => [["md", IT("fMd", "Markdown with front matter (.md)")], ["docx", LX("xo.docx", "Word (.docx)")], ["html", IT("fHtml", "Web page (.html)")], ["pdf", LX("afe.slash.pdf", "PDF")]];
  ACT["zkx-exp"] = (el, e, c) => {
    if (el && el.dataset.f) { closeModal(); exportNote(c.v, el.dataset.f); return; }
    const p = AFP.get(c.v); if (!isNote(p)) return;
    openModal(`<h2>${esc(LX("xo.title", "Export “{name}”", { name: titleOf(p) }))}</h2><div class="stack xo-menu">${FMTS().map(([f, l]) => `<button type="button" class="choice" data-act="zkx-exp" data-v="${esc(p.id)}" data-f="${f}"><b>${esc(l)}</b></button>`).join("")}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button></div>`);
  };

  /* ---------- compile into a manuscript (row 111, Zettlr projects; Ahrens) ---------- */
  const CMP = { ids: [], title: "", heads: true, showIds: false, links: true };
  /** Note text with [[links]] resolved to the linked notes' titles (for compiling), code left alone. */
  function linkText(md) {
    const I = ix(); let code = false;
    return String(md || "").split("\n").map(ln => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return ln; } if (code) return ln;
      return ln.replace(/!?\[\[([^\]\n]+)\]\]/g, (m, inner) => { const pg = /^page:([^|\]]+)(?![^|\]])\|?(.*)$/.exec(inner); if (pg) { const g = AFP.get(pg[1]); return pg[2] || (g ? titleOf(g) : ""); } const bar = inner.indexOf("|"); if (bar >= 0) return inner.slice(bar + 1); const l = ZK.core.parseLinks(m)[0]; const q = l && I.resolve(l); return q ? (l.rest || titleOf(q)).replace(/#.*$/, "") : inner; }); }).join("\n");
  }
  /** The manuscript Markdown for notes ids (in order). o: {title, heads (note titles as ## headings), showIds, links (as text)}. */
  function compileMd(ids, o = {}) {
    const ns = ids.map(id => AFP.get(id)).filter(isNote); let md = o.title ? `# ${o.title}\n\n` : "";
    ns.forEach(p => {
      let b = String(p.body || "").replace(/\n## (References|Bibliography)\n[\s\S]*$/i, ""); if (o.links !== false) b = linkText(b);
      if (o.heads !== false) { let code = false; b = b.split("\n").map(ln => { if (/^\s*(```|~~~)/.test(ln)) code = !code; return !code && /^#{1,5}\s/.test(ln) ? "#" + ln : ln; }).join("\n"); md += `## ${o.showIds ? p.zk.id + " " : ""}${titleOf(p)}\n\n`; }
      md += b.trim() + "\n\n";
    });
    return md.replace(/\n{3,}/g, "\n\n");
  }
  X.compileMd = compileMd;
  /** The Compile dialog: the notes in order (move up / down, remove), the title and the options, and the output buttons. */
  function cmpHTML() {
    const row = (id, i) => { const p = AFP.get(id); if (!isNote(p)) return ""; const n = CMP.ids.length; return `<li class="zkx-ci"><span class="zk-id mono">${esc(p.zk.id)}</span><span class="zkx-cn">${esc(titleOf(p))}</span>${btn("zkx-cmp", "edgUp", LX("afe.moveUp", "Move up"), `data-op="up" data-i="${i}"${i ? "" : " disabled"}`)}${btn("zkx-cmp", "edgDown", LX("afe.moveDown", "Move down"), `data-op="down" data-i="${i}"${i < n - 1 ? "" : " disabled"}`)}${btn("zkx-cmp", "x", IT("drop", "Leave out"), `data-op="del" data-i="${i}"`)}</li>`; };
    const ck = (k, l) => `<label class="zk-gt"><input type="checkbox" data-act-change="zkx-cmpo" data-k="${k}" ${CMP[k] ? "checked" : ""}>${esc(l)}</label>`;
    return `<h2>${esc(IT("cmpTitle", "Compile a manuscript"))}</h2><p class="sub">${esc(IT("cmpSub", "These notes, in this order, become one document."))}</p><label class="lbl">${esc(LX("sort.title", "Title"))}<input class="ctl" data-zkx-ctitle value="${esc(CMP.title)}"></label><ol class="zkx-cl">${CMP.ids.map(row).join("")}</ol><div class="hstack zk-wrap">${ck("heads", IT("oHeads", "Note titles as headings"))}${ck("showIds", IT("oIds", "Note IDs in the headings"))}${ck("links", IT("oLinks", "Links as plain text"))}</div><div class="row-btns zkx-cbtns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button>${FMTS().slice(0, 3).map(([f, l]) => `<button type="button" class="btn" data-act="zkx-cmp" data-op="${f}">${esc(l)}</button>`).join("")}<button type="button" class="btn primary" data-act="zkx-cmp" data-op="page"${CMP.ids.length ? "" : " disabled"}>${esc(IT("cmpPage", "Create manuscript page"))}</button></div>`;
  }
  const cmpDraw = () => { const m = $q("#modalWrap .zkx-cmpm"); if (m) m.innerHTML = cmpHTML(); };
  ACT["zkx-compile"] = (el, e, c) => {
    if (el && el.dataset.from === "sel") { const s = sel(); const order = rows().map(p => p.id); CMP.ids = order.filter(id => s.includes(id)); CMP.title = IT("cmpDefault", "Manuscript"); }
    else { const pid = (c && c.v) || (/^page-(.+)$/.exec(S.route) || [])[1]; const p = AFP.get(pid); if (!isNote(p)) return; const out = ZK.outgoing(pid).to.map(q => q.id); CMP.ids = (typeOf(p) === "structure" && out.length ? [] : [pid]).concat(out.filter(id => id !== pid)); CMP.title = titleOf(p); }
    openModal(`<div class="zkx-cmpm">${cmpHTML()}</div>`);
  };
  ACT["zkx-cmpo"] = el => { CMP[el.dataset.k] = el.checked; };
  ACT["zkx-cmp"] = el => {
    const op = el.dataset.op, i = +el.dataset.i; const t = $q("#modalWrap [data-zkx-ctitle]"); if (t) CMP.title = t.value.trim().slice(0, 300);
    if (op === "up" || op === "down") { const j = op === "up" ? i - 1 : i + 1; if (j < 0 || j >= CMP.ids.length) return; [CMP.ids[i], CMP.ids[j]] = [CMP.ids[j], CMP.ids[i]]; cmpDraw(); const b = $q(`#modalWrap [data-act="zkx-cmp"][data-op="${op}"][data-i="${j}"]`); if (b && !b.disabled) b.focus(); return; }
    if (op === "del") { CMP.ids.splice(i, 1); cmpDraw(); return; }
    const title = CMP.title || IT("cmpDefault", "Manuscript"); const md = compileMd(CMP.ids, { title, heads: CMP.heads, showIds: CMP.showIds, links: CMP.links }); 
    if (op === "page") { const body = md.replace(/^# [^\n]*\n+/, ""); const pg = AFP.create({ title, body, soon: true }); flush(); closeModal(); go("page-" + pg.id); toast(IT("cmpMade", "Created the manuscript “{title}”.", { title })); return; }
    if (op === "md") deliver(title + ".md", md, "text/markdown");
    else if (op === "docx") Lazy.use("office", () => deliver(title + ".docx", W12N.docxBytes(title, md.replace(/^# [^\n]*\n+/, ""), [], ""), DOCX));
    else if (op === "html") lzSrc("lib/doc-render.js").then(() => deliver(title + ".html", htmlOf(title, md.replace(/^# [^\n]*\n+/, "")), "text/html"));
  };

  /* ======================================================================
     SLIP-BOX NOTES ON A WHITEBOARD (row 126, Obsidian Canvas): embed cards with ID, type and excerpt; links as connectors
     ====================================================================== */
  const TYPE_COL = { fleeting: "#DA7B12", literature: "#3570C6", permanent: "#2C8A66", structure: "#8E5BB5" };
  /** A whiteboard card of a note, with its type colour on top. */
  function card(e, h) {
    const p = e && e.doc && !e.url ? AFP.get(e.doc) : null; if (!isNote(p)) return h;
    return h.replace('<div class="edg-card', `<div style="border-top:4px solid ${TYPE_COL[typeOf(p)]}" data-zkx-card="${esc(p.id)}" class="zkx-bcard edg-card`).replace(/<b>/, `<b><span class="zk-id mono">${esc(p.zk.id)}</span> `);
  }
  /** Put notes on the open board as cards (grid around the view centre); o.links draws an arrow for each link between notes on it. */
  function toBoard(ids, o = {}) {
    const R = Edgeless._, s = R && R.st; if (!s || R.ro()) return []; const I = ix();
    const onBoard = new Map(); s.els.forEach(e => { if (e.type === "embed" && e.doc && !e.url) onBoard.set(e.doc, e.id); });
    let want = ids.filter(id => isNote(AFP.get(id))); if (o.linked) want.slice().forEach(id => (I.out.get(id) || []).forEach(q => { if (!want.includes(q)) want.push(q); }));
    want = want.filter(id => !onBoard.has(id)).slice(0, 200);
    const c = R.viewCentre(); const cols = Math.ceil(Math.sqrt(want.length || 1)); const W = 320, H = 150, G = 50;
    const x0 = c.x - (cols * (W + G)) / 2, y0 = c.y - (Math.ceil(want.length / cols) * (H + G)) / 2;
    const els = want.map((id, i) => { const e = { id: R.newId(), type: "embed", doc: id, x: Math.round(x0 + (i % cols) * (W + G)), y: Math.round(y0 + Math.floor(i / cols) * (H + G)), w: W, h: H }; onBoard.set(id, e.id); return e; });
    if (o.links !== false) {
      const have = new Set(); s.els.forEach(e => { if (e.type === "connector" && e.from && e.to && e.from.id && e.to.id) have.add(e.from.id + ">" + e.to.id); });
      onBoard.forEach((eid, pid) => (I.out.get(pid) || []).forEach(q => { const t = onBoard.get(q); if (!t || t === eid || have.has(eid + ">" + t)) return; have.add(eid + ">" + t); if (!els.some(x => x.id === eid) && !els.some(x => x.id === t)) return; els.push({ id: R.newId(), type: "connector", from: { id: eid, a: "auto" }, to: { id: t, a: "auto" }, mode: "curve", ea: "arrow", x: 0, y: 0, w: 0, h: 0 }); }));
    }
    if (!els.length) return []; const out = R.add(els, { label: "slip-box notes" }); s.host.focus({ preventScroll: true }); return out;
  }
  X.toBoard = toBoard;
  const BOARD = { q: "", sel: new Set() };
  /** The note picker rows of the "Notes on a whiteboard" dialog (search, up to 200). */
  function boardRows() { const q = BOARD.q.trim(); const ns = (q ? ZK.search(q) : ix().ns).slice(0, 200); return ns.map(p => `<label class="edg-pp zkx-bp"><input type="checkbox" data-act-change="zkx-boardc" data-v="${esc(p.id)}" ${BOARD.sel.has(p.id) ? "checked" : ""}><span class="zk-id mono">${esc(p.zk.id)}</span><span>${esc(titleOf(p))}</span></label>`).join("") || `<p class="muted">${esc(IZ("none", "No notes here."))}</p>`; }
  ACT["zkx-board"] = (el, e) => {
    if (el && el.dataset.op === "add") { const links = $q("#zkx-bl"), linked = $q("#zkx-bk"); const ids = [...BOARD.sel]; closeModal(); toBoard(ids, { links: !links || links.checked, linked: !!(linked && linked.checked) }); return; }
    BOARD.sel = new Set(); BOARD.q = "";
    openModal(`<h2>${esc(IT("board", "Add slip-box notes"))}</h2><input class="ctl" type="search" id="zkx-bq" placeholder="${esc(LX("w12n.omniPh", "Search or create a note"))}" aria-label="${esc(IT("board", "Add slip-box notes"))}"><div class="stack zkx-blist" id="zkx-bres">${boardRows()}</div><label class="zk-gt"><input type="checkbox" id="zkx-bl" checked>${esc(IT("bLinks", "Draw links between the cards"))}</label><label class="zk-gt"><input type="checkbox" id="zkx-bk">${esc(IT("bLinked", "Also add the notes they link to"))}</label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="zkx-board" data-op="add">${esc(LX("capture.add", "Add"))}</button></div>`);
    const q = $q("#zkx-bq"); q.focus(); q.addEventListener("input", () => { BOARD.q = q.value; $q("#zkx-bres").innerHTML = boardRows(); });
  };
  ACT["zkx-boardc"] = el => { if (el.checked) BOARD.sel.add(el.dataset.v); else BOARD.sel.delete(el.dataset.v); };

  /* ======================================================================
     SETTINGS: custom ID pattern and regex (row 3), live folder (row 102); CSS snippets (row 124)
     ====================================================================== */
  const ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,39}$/u;
  /** Settings → Slip box: id style (with the custom pattern), link style, word limit, folder sync and the other options. */
  function setHTML(c) {
    let h = "";
    if (c.idStyle === "custom") {
      const pat = c.idPattern || "%Y%M%D%h%m%s"; const ex = ZK.core.patId(pat, nowD(), new Set());
      h += `<div class="zkx-set"><label>${esc(IT("idPat", "ID pattern"))}<input class="ctl mono" value="${esc(pat)}" data-act-change="zkx-idpat" maxlength="40" spellcheck="false" aria-describedby="zkx-iderr"></label><p class="muted zk-small">${esc(IT("idPatHelp", "%Y year, %y two-digit year, %M month, %D day, %h hour, %m minute, %s second, %X Unix time. Next ID: {id}", { id: ex }))}</p>`
        + `<label>${esc(IT("idRx", "ID pattern in files (regular expression)"))}<input class="ctl mono" value="${esc(c.idRegex || "")}" placeholder="(\\d{14})" data-act-change="zkx-idrx" maxlength="200" spellcheck="false" aria-describedby="zkx-iderr"></label><p class="muted zk-small">${esc(IT("idRxHelp", "Finds the ID in an imported file's name or text (first group)."))}</p><p id="zkx-iderr" class="w12n-err" role="alert">${esc(X.idErr || "")}</p></div>`;
    }
    const st = X.folder ? X.folder.status() : TrellisStorage.meta.get("zkxFolder", null) ? "reconnect" : "";
    const ok = !!window.showDirectoryPicker || !!X.test.fsHandle;
    // security review: the folder belongs to one workspace; in a shared space only after a warned opt-in, never in an e2e space
    const ws = OrgWs.active(), fws = (TrellisStorage.meta.get("zkxFolder", null) || {}).ws || "default"; let sp = null; try { sp = TrellisSpaces.isSpaceWs(ws) ? TrellisSpaces.get(ws) || {} : null; } catch (e) { sp = null; }
    const away = st && fws !== ws, e2e = !st && sp && sp.e2e;
    h += `<div class="zkx-set"><div class="lbl">${esc(IT("fold", "Live folder of Markdown files"))}</div><p class="muted zk-small" data-zkx-fstat>${esc(!ok ? IT("foldNo", "This browser can't open a folder. Use Chrome or Edge on a computer, or the desktop app.") : away ? IT("foldOther", "The folder “{name}” keeps the notes of {ws}. Open that workspace to keep it in step.", { name: (TrellisStorage.meta.get("zkxFolder", {}) || {}).name || "", ws: OrgWs.name(fws) }) : e2e ? IT("foldE2e", "This is an end-to-end encrypted space: its notes can't be kept as plain files in a folder.") : st === "on" ? IT("foldOn", "Notes are kept in “{name}” as .md files, both ways.", { name: (TrellisStorage.meta.get("zkxFolder", {}) || {}).name || "" }) : st === "reconnect" ? IT("foldRe", "Allow access to “{name}” again.", { name: (TrellisStorage.meta.get("zkxFolder", {}) || {}).name || "" }) : IT("foldSub", "Keep every note as an “ID Title.md” file in a folder; edits made there come back."))}</p>${ok ? `<div class="hstack zk-wrap">${st === "on" ? `<button type="button" class="btn" data-act="zkx-fold" data-op="off">${esc(IT("foldOff", "Stop using the folder"))}</button>` : st === "reconnect" ? `<button type="button" class="btn primary" data-act="zkx-fold" data-op="re">${esc(LX("io.fdAllow", "Allow access"))}</button><button type="button" class="btn" data-act="zkx-fold" data-op="off">${esc(IT("foldOff", "Stop using the folder"))}</button>` : e2e ? "" : `${sp ? `<label class="switch"><input type="checkbox" id="zkxFoldShared"><span>${esc(IT("foldShared", "This is a shared space: every member's notes would be written to the folder, and files you add there become notes for every member."))}</span></label>` : ""}<button type="button" class="btn" data-act="zkx-fold" data-op="pick">${esc(IT("foldPick", "Choose folder…"))}</button>`}</div>` : ""}</div>`;
    return h;
  }
  ACT["zkx-idpat"] = el => { const v = el.value.trim() || "%Y%M%D%h%m%s"; const ex = ZK.core.patId(v, nowD(), new Set()); if (!ID_RE.test(ex)) { X.idErr = IT("idPatBad", "Not a valid ID: “{id}”.", { id: ex }); refresh(); return; } X.idErr = ""; ZK.setCfg({ idPattern: v }); refresh(); };
  ACT["zkx-idrx"] = el => { const v = el.value.trim(); if (v) { const r = W11Query.safeRegex(v); if (r.error) { X.idErr = r.error.msg; refresh(); return; } } X.idErr = ""; ZK.setCfg({ idRegex: v || undefined }); refresh(); };
  ACT["zkx-fold"] = el => lzJS("notes/zettel-folder").then(() => (el.dataset.op === "off" ? ZKF.stop() : el.dataset.op === "re" ? ZKF.reconnect() : ZKF.pick({ shared: !!(document.getElementById("zkxFoldShared") || {}).checked }))).then(refresh, err => { if (err && err.name !== "AbortError") toast(IT("foldErr", "The folder couldn't be used: {msg}", { msg: String((err && err.message) || err).slice(0, 160) })); refresh(); });

  const cssCfg = () => Object.assign({ on: true, items: [] }, S.settings.customCss || {});
  const saveCss = c => { setSetting("customCss", c); X.applyCss(); };
  /** Settings → CSS snippets: your own CSS for notes or the whole app on this device, with its switches. */
  function cssHTML() {
    const c = cssCfg();
    return `<p class="sub">${esc(IT("cssSub", "Your own CSS for notes or the whole app, on this device. Web addresses (url(), @import, fonts) are removed. Add ?nocss to the address to start without it."))}</p><label class="switch"><input type="checkbox" data-act-change="zkx-css" data-op="on" ${c.on !== false ? "checked" : ""}><span>${esc(IT("cssOn", "Use CSS snippets"))}</span></label>`
      + c.items.map((x, i) => { const k = X.cleanCss(x.css); return `<fieldset class="zkx-snip"><legend class="sr-only">${esc(x.name || IT("cssName", "Snippet"))}</legend><div class="hstack zk-wrap"><input class="ctl sm" value="${esc(x.name || "")}" placeholder="${esc(IT("cssName", "Snippet"))}" aria-label="${esc(IT("cssName", "Snippet"))}" data-act-change="zkx-css" data-op="name" data-i="${i}"><label class="zk-gt"><input type="checkbox" data-act-change="zkx-css" data-op="ion" data-i="${i}" ${x.on !== false ? "checked" : ""}>${esc(LX("zk.wsOn", "On"))}</label><select class="ctl sm" data-act-change="zkx-css" data-op="scope" data-i="${i}" aria-label="${esc(LX("twb.u.kind", "Applies to"))}"><option value="notes" ${x.scope !== "app" ? "selected" : ""}>${esc(IT("cssNotes", "Notes only"))}</option><option value="app" ${x.scope === "app" ? "selected" : ""}>${esc(IT("cssApp", "The whole app"))}</option></select>${btn("zkx-css", "x", IT("cssDel", "Delete snippet"), `data-op="del" data-i="${i}"`)}</div><textarea class="ctl mono zkx-cssta" rows="6" spellcheck="false" aria-label="${esc(x.name || IT("cssName", "Snippet"))}" data-act-change="zkx-css" data-op="css" data-i="${i}">${esc(x.css || "")}</textarea>${k == null ? `<p class="w12n-err" role="alert">${esc(IT("cssBad", "Unbalanced braces or quotes: not used until fixed."))}</p>` : ""}</fieldset>`; }).join("")
      + `<button type="button" class="btn sm" data-act="zkx-css" data-op="add">${ic("plus")}<span>${esc(IT("cssAdd", "Add snippet"))}</span></button>`;
  }
  ACT["zkx-css"] = el => {
    const c = cssCfg(); const items = c.items.map(x => Object.assign({}, x)); const i = +el.dataset.i; const op = el.dataset.op;
    if (op === "on") c.on = el.checked; else if (op === "add") items.push({ id: "c" + Date.now().toString(36), name: "", css: "", on: true, scope: "notes" });
    else if (op === "del") items.splice(i, 1); else if (items[i]) { if (op === "ion") items[i].on = el.checked; else if (op === "scope") items[i].scope = el.value === "app" ? "app" : "notes"; else if (op === "name") items[i].name = el.value.slice(0, 80); else if (op === "css") items[i].css = el.value.slice(0, 60000); }
    c.items = items.slice(0, 30); saveCss(c); if (op !== "css" && op !== "name") refresh(); else if (op === "css") refresh();
  };

  addStyle(`
  .zkx-tools{display:inline-flex;gap:2px;flex-wrap:wrap}
  .zkx-props{display:flex;flex-direction:column;gap:4px;margin:6px 0 8px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
  .zkx-prow{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
  .zkx-pk{min-width:90px;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .zkx-prow .ctl{flex:1;min-width:120px;max-width:420px}
  .zkx-padd{align-self:flex-start}
  .zkx-bbar{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin:6px 0 10px}
  .zkx-dd{position:relative}.zkx-dd>summary{cursor:pointer;padding:4px 8px;border:1px solid var(--line);border-radius:6px;font-size:13px;list-style:none}
  .zkx-ddb{display:flex;flex-direction:column;gap:4px;padding:8px;margin-top:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface);max-width:min(560px,92vw)}
  .zkx-frow{display:flex;gap:4px;flex-wrap:wrap;align-items:center}
  .zkx-scroll{overflow-x:auto;max-width:100%}
  .zkx-tab{border-collapse:collapse;width:100%;font-size:13px}
  .zkx-tab th,.zkx-tab td{border-bottom:1px solid var(--line);padding:4px 6px;text-align:start;vertical-align:middle;white-space:nowrap}
  .zkx-tab td .ctl{min-width:90px}
  .zkx-th,.zkx-tl{font-weight:600;text-align:start;color:inherit;padding:2px 0;white-space:normal}
  .zkx-tl{font-weight:500;color:var(--accent)}
  .zkx-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .zkx-card{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px 12px;min-width:0}
  .zkx-ck{position:absolute;inset-inline-end:8px;top:8px}
  .zkx-ct{text-align:start;color:inherit;padding-inline-end:24px;overflow-wrap:anywhere}
  .zkx-cx{margin:0;color:var(--muted);font-size:13px;line-height:1.4;overflow-wrap:anywhere}
  .zkx-cp{display:flex;flex-wrap:wrap;gap:4px}
  .zkx-az{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
  .zkx-rk{border-top:1px solid var(--line);padding:6px 0}.zkx-rk h3{margin:4px 0;font-size:15px}
  .zkx-rl{list-style:none;margin:2px 0;padding:0;display:flex;flex-direction:column;gap:2px}.zkx-rl li{display:flex;align-items:center;gap:4px}.zkx-rl .zk-bl{flex:1;min-width:0}
  .zkx-entry .zk-bl{border-inline-start:3px solid var(--accent)}
  .zkx-today{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.zkx-today b{font-size:22px}.zkx-today progress{width:140px;accent-color:var(--accent)}
  .zkx-today .chip{white-space:normal}
  .zkx-goal{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px}.zkx-goal .ctl{width:100px}
  .zkx-bars{list-style:none;display:flex;align-items:flex-end;gap:2px;height:90px;margin:10px 0 4px;padding:0;border-bottom:1px solid var(--line)}
  .zkx-bars li{flex:1;height:100%;display:flex;align-items:flex-end}.zkx-bars span{display:block;width:100%;background:var(--muted);opacity:.55;border-radius:2px 2px 0 0;min-height:1px}.zkx-bars span.met{background:var(--accent);opacity:1}
  .zkx-xhb{position:fixed;z-index:60;background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow)}
  html.zkx-focus #side,html.zkx-focus .top,html.zkx-focus #tabbar,html.zkx-focus .zk-panel,html.zkx-focus .zk-tools,html.zkx-focus .afp-tools,html.zkx-focus #viewHead,html.zkx-focus .side-scrim{display:none!important}
  html.zkx-focus #view{max-width:760px;margin-inline:auto}
  html.zkx-focus #scroll{padding-block:40vh}
  .zkx-fbar{position:fixed;z-index:70;inset-inline-end:12px;bottom:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:6px 10px;box-shadow:var(--shadow);opacity:.75}
  .zkx-fbar:hover,.zkx-fbar:focus-within{opacity:1}
  .zkx-cl{list-style:none;padding:0;margin:8px 0;display:flex;flex-direction:column;gap:2px;max-height:45vh;overflow:auto}
  .zkx-ci{display:flex;align-items:center;gap:6px;padding:2px 4px;border-radius:6px}.zkx-ci:hover{background:var(--surface-2)}.zkx-cn{flex:1;min-width:0;overflow-wrap:anywhere}
  .zkx-cbtns{flex-wrap:wrap}
  .zkx-blist{max-height:45vh;overflow:auto;margin:8px 0}
  .zkx-bp{cursor:pointer}
  .zkx-bcard .zk-id{font-size:11px}
  .zkx-set{display:flex;flex-direction:column;gap:4px;margin:8px 0}
  .zkx-snip{border:1px solid var(--line);border-radius:8px;padding:8px;margin:8px 0;display:flex;flex-direction:column;gap:6px;min-width:0}
  .zkx-cssta{width:100%;font-size:13px;resize:vertical}
  `);
  X.M = { after, setHTML, cssHTML, card, table, reg, stats, propsHTML };
})();
