// @ts-check
/* Trellis files as objects, pure part (CONTRACT.md "Files as objects"). Clean room from the documented behaviour of Anytype's
 * file objects (every attachment and image is an object with a type, relations and backlinks): no Anytype code read.
 *
 * Attachments stay where they always were: {id, name, type, size, data | url | local, addedAt} items in the attachments
 * list of a task, project or page (CONTRACT.md "attachment.*"). Nothing is copied: the Files library is a lazy index over
 * those lists, computed when it is shown. A file becomes a record only when it gets something of its own (tags,
 * properties, a new name) or is added in the library itself: a page record of the built-in File type,
 *   {id: "fo-<attachment id>", otype: "file", att: <attachment id>, title, tags?, cf?, lprops?, attachments? (only for a
 *    file added in the library: the attachment itself), workspaceId?}
 * with a deterministic id, so two devices that tag the same file at once write the same record (merged per field like any
 * page). It syncs, backs up and follows shared-space permissions and end-to-end encryption like every page record: the
 * workspaceId is the attachment owner's.
 * Uses (backlinks): the record holding the attachment, plus every record whose text, property values or whiteboard
 * elements reference it (attachment:<id>, att:<id>, data-att="<id>", {att: <id>}).
 * A classic script in the page (loaded with js/objects/files.js) and a CommonJS module in Node (test/fileobj.test.js).
 *   PREFIX, recId(attId), kindOf(type, name), index({tasks, projects, pages}) → entries, filter(entries, o), sortBy(entries, key, dir) */
"use strict";
const FileObj = (() => {
  const PREFIX = "fo-";
  const recId = (/** @type {string} */ attId) => PREFIX + attId;
  const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|log|xml|ya?ml|ini|ics|vcf|js|css|html?)$/i;
  /** What a preview can show: image, pdf, audio, video, text or other. @param {string} type @param {string} [name] */
  function kindOf(type, name) {
    const t = String(type || "").toLowerCase(); const n = String(name || "");
    if (/^image\//.test(t)) return "image";
    if (t === "application/pdf" || (!t && /\.pdf$/i.test(n))) return "pdf";
    if (/^audio\//.test(t)) return "audio";
    if (/^video\//.test(t)) return "video";
    if (/^text\//.test(t) || /^application\/(json|xml|x-yaml|yaml)$/.test(t) || ((!t || t === "application/octet-stream") && TEXT_EXT.test(n))) return "text";
    return "other";
  }
  const REF = /(?:attachment:|att:|data-att=\\?")([A-Za-z0-9_-]{1,80})/g;
  const live = (/** @type {any} */ r) => !!r && typeof r === "object" && !r.deletedAt;
  /** @param {any} r */
  const wsOf = r => (r && r.workspaceId) || "default";
  const COLLS = /** @type {const} */ (["tasks", "projects", "pages"]);
  /** The live records of one collection. @param {any} data @param {string} coll @returns {any[]} */
  const liveOf = (data, coll) => Object.values((data && data[coll]) || {}).filter(live);
  /** Whether o is a file record (a page that stands for one attachment). @param {string} coll @param {any} o */
  const isFileRec = (coll, o) => coll === "pages" && o.otype === "file";
  /** One entry per attachment id, in first-seen order, with every record that holds it. @param {any} data @returns {Map<string, any>} */
  function attachedEntries(data) {
    const by = new Map();
    for (const coll of COLLS) {
      for (const o of liveOf(data, coll)) {
        if (!Array.isArray(o.attachments)) continue;
        const self = isFileRec(coll, o);
        for (const a of o.attachments) {
          if (!a || typeof a.id !== "string" || !a.id || a.remove) continue;
          const e = by.get(a.id);
          if (!e) {
            by.set(a.id, { id: a.id, att: a, name: String(a.name || "file"), type: String(a.type || ""), size: +a.size || 0, addedAt: +a.addedAt || +(self ? o.createdAt : 0) || 0,
              kind: kindOf(a.type, a.name), owner: self ? null : { coll, id: o.id }, holders: [{ coll, id: o.id }], rec: null, tags: [], uses: self ? [] : [{ coll, id: o.id, how: "attached" }], ws: wsOf(o) });
          } else {
            e.holders.push({ coll, id: o.id });
            if (!self && !e.uses.some((/** @type {any} */ u) => u.id === o.id)) e.uses.push({ coll, id: o.id, how: "attached" });
          }
        }
      }
    }
    return by;
  }
  /** An attachment's file record gives the entry its title and tags. @param {Map<string, any>} by @param {any} data */
  function applyFileRecords(by, data) {
    const recOf = new Map(liveOf(data, "pages").filter(r => r.otype === "file" && typeof r.att === "string").map(r => [r.att, r]));
    for (const e of by.values()) {
      const r = recOf.get(e.id) || null; e.rec = r;
      if (r) { if (typeof r.title === "string" && r.title.trim()) e.name = r.title.trim(); e.tags = Array.isArray(r.tags) ? r.tags.filter((/** @type {any} */ t) => typeof t === "string") : []; }
    }
  }
  /** Uses by reference: in text, property values and whiteboards. @param {Map<string, any>} by @param {any} data */
  function addLinkedUses(by, data) {
    for (const coll of COLLS) {
      for (const o of liveOf(data, coll)) {
        if (isFileRec(coll, o)) continue;
        const parts = [o.notes, o.body, o.cf ? JSON.stringify(o.cf) : ""];
        if (Array.isArray(o.edgeless)) for (const el of o.edgeless) if (el && typeof el.att === "string") parts.push("att:" + el.att);
        const txt = parts.filter(x => typeof x === "string" && x).join("\n"); if (!txt) continue;
        REF.lastIndex = 0; let m;
        while ((m = REF.exec(txt))) {
          const e = by.get(m[1]); if (!e || (e.owner && e.owner.id === o.id) || e.uses.some((/** @type {any} */ u) => u.id === o.id)) continue;
          e.uses.push({ coll, id: o.id, how: "linked" });
        }
      }
    }
  }
  /**
   * The Files library: one entry per attachment of a live task, project or page (and per file record that holds its own).
   * @param {{tasks?: Record<string, any>, projects?: Record<string, any>, pages?: Record<string, any>}} data
   * @returns {any[]} [{id, att, name, type, size, addedAt, kind, owner: {coll, id} | null, holders: [{coll, id}], rec, tags, uses: [{coll, id, how}], ws}]
   */
  function index(data) {
    const by = attachedEntries(data);
    applyFileRecords(by, data);
    addLinkedUses(by, data);
    return [...by.values()];
  }
  /** Entries matching a name query, a kind and a tag. @param {any[]} list @param {{q?: string, kind?: string, tag?: string}} o */
  function filter(list, o) {
    const q = String((o && o.q) || "").trim().toLowerCase(); const kind = (o && o.kind) || ""; const tag = (o && o.tag) || "";
    return list.filter(e => (!q || e.name.toLowerCase().includes(q)) && (!kind || e.kind === kind) && (!tag || e.tags.includes(tag)));
  }
  /** Sorted copy: key name | kind | size | added | uses; dir 1 or -1. @param {any[]} list @param {string} key @param {number} dir */
  function sortBy(list, key, dir) {
    const d = dir < 0 ? -1 : 1;
    /** @type {(e: any) => any} */ const v = key === "size" ? e => e.size : key === "added" ? e => e.addedAt : key === "uses" ? e => e.uses.length : key === "kind" ? e => e.kind : e => e.name.toLowerCase();
    return list.slice().sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * d; });
  }
  return { PREFIX, recId, kindOf, index, filter, sortBy };
})();
if (typeof module === "object" && module) module.exports = FileObj;
