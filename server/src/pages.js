"use strict";
/**
 * Document pages on the sync server (wave 9). The app stores pages as a record collection, `snapshot.pages` ({id: page}),
 * merged with the app's own code (vendored sync.js: per page, block by block) and purged pages as record tombstones.
 * Snapshots from older app versions keep them in `settings.pages`; the read API below shows both (the newer copy wins).
 *   GET /v1/pages?workspace=&query=&deleted=1&body=1   → {pages, total} (without bodies unless body=1)
 *   GET /v1/pages/<id>                                 → the page (title, body Markdown, parentId, icon, cover, …)
 */
const { HttpError } = require("./http-util");

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Every page in a snapshot: the collection plus legacy settings.pages copies (newer updatedAt wins). */
function allPages(snapshot) {
  const out = {};
  const add = (id, p) => { if (!isObj(p) || typeof id !== "string") return; const cur = out[id]; if (!cur || (Number(p.updatedAt) || 0) > (Number(cur.updatedAt) || 0)) out[id] = Object.assign({}, p, { id }); };
  const legacy = snapshot && isObj(snapshot.settings) && isObj(snapshot.settings.pages) ? snapshot.settings.pages : {};
  Object.keys(legacy).forEach(id => add(id, legacy[id]));
  const coll = snapshot && isObj(snapshot.pages) ? snapshot.pages : {};
  Object.keys(coll).forEach(id => add(id, coll[id]));
  const tombs = (snapshot && isObj(snapshot.tombstones) && snapshot.tombstones) || {};
  Object.keys(out).forEach(id => { if (tombs[id] && tombs[id] >= (Number(out[id].updatedAt) || 0)) delete out[id]; });
  return out;
}
const summary = (p, body) => {
  const o = { id: p.id, title: p.title || "", parentId: p.parentId || null, order: p.order ?? null, icon: typeof p.icon === "string" && !p.icon.startsWith("img:") ? p.icon : "", favorite: !!p.favorite, workspaceId: p.workspaceId || "default", createdAt: p.createdAt || null, updatedAt: p.updatedAt || null, deletedAt: p.deletedAt || null };
  if (body) o.body = p.body || "";
  return o;
};
function listPages(snapshot, { workspace, query = "", deleted = false, body = false } = {}) {
  const q = String(query || "").toLowerCase().trim();
  return Object.values(allPages(snapshot))
    .filter(p => !p.otype) // collections and folders (app js/notes/docs-org.js) are kept with the pages but are not documents
    .filter(p => (deleted ? !!p.deletedAt : !p.deletedAt))
    .filter(p => workspace === undefined || workspace === "" || (p.workspaceId || "default") === workspace)
    .filter(p => !q || String(p.title || "").toLowerCase().includes(q) || String(p.body || "").toLowerCase().includes(q))
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .map(p => summary(p, body));
}
function getPage(snapshot, id, { includeDeleted = false } = {}) {
  const all = allPages(snapshot); const p = typeof id === "string" && Object.hasOwn(all, id) ? all[id] : null; // own ids only (wave 11)
  if (!p || (p.deletedAt && !includeDeleted)) throw new HttpError(404, "page not found");
  return p;
}

module.exports = { allPages, listPages, getPage };
