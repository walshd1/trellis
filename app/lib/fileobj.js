// Generated from app/src/lib/fileobj.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const FileObj = (() => {
const PREFIX = "fo-";
const recId = ( attId) => PREFIX + attId;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|log|xml|ya?ml|ini|ics|vcf|js|css|html?)$/i;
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
const live = ( r) => !!r && typeof r === "object" && !r.deletedAt;
const wsOf = r => (r && r.workspaceId) || "default";
const COLLS = (["tasks", "projects", "pages"]);
const liveOf = (data, coll) => Object.values((data && data[coll]) || {}).filter(live);
const isFileRec = (coll, o) => coll === "pages" && o.otype === "file";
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
          if (!self && !e.uses.some(( u) => u.id === o.id)) e.uses.push({ coll, id: o.id, how: "attached" });
        }
      }
    }
  }
  return by;
}
function applyFileRecords(by, data) {
  const recOf = new Map(liveOf(data, "pages").filter(r => r.otype === "file" && typeof r.att === "string").map(r => [r.att, r]));
  for (const e of by.values()) {
    const r = recOf.get(e.id) || null; e.rec = r;
    if (r) { if (typeof r.title === "string" && r.title.trim()) e.name = r.title.trim(); e.tags = Array.isArray(r.tags) ? r.tags.filter(( t) => typeof t === "string") : []; }
  }
}
function addLinkedUses(by, data) {
  for (const coll of COLLS) {
    for (const o of liveOf(data, coll)) {
      if (isFileRec(coll, o)) continue;
      const parts = [o.notes, o.body, o.cf ? JSON.stringify(o.cf) : ""];
      if (Array.isArray(o.edgeless)) for (const el of o.edgeless) if (el && typeof el.att === "string") parts.push("att:" + el.att);
      const txt = parts.filter(x => typeof x === "string" && x).join("\n"); if (!txt) continue;
      REF.lastIndex = 0; let m;
      while ((m = REF.exec(txt))) {
        const e = by.get(m[1]); if (!e || (e.owner && e.owner.id === o.id) || e.uses.some(( u) => u.id === o.id)) continue;
        e.uses.push({ coll, id: o.id, how: "linked" });
      }
    }
  }
}
function index(data) {
  const by = attachedEntries(data);
  applyFileRecords(by, data);
  addLinkedUses(by, data);
  return [...by.values()];
}
function filter(list, o) {
  const q = String((o && o.q) || "").trim().toLowerCase(); const kind = (o && o.kind) || ""; const tag = (o && o.tag) || "";
  return list.filter(e => (!q || e.name.toLowerCase().includes(q)) && (!kind || e.kind === kind) && (!tag || e.tags.includes(tag)));
}
function sortBy(list, key, dir) {
  const d = dir < 0 ? -1 : 1;
 const v = key === "size" ? e => e.size : key === "added" ? e => e.addedAt : key === "uses" ? e => e.uses.length : key === "kind" ? e => e.kind : e => e.name.toLowerCase();
  return list.slice().sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * d; });
}

return { PREFIX, recId, kindOf, index, filter, sortBy };
})();
if (typeof module === "object" && module) module.exports = FileObj;
