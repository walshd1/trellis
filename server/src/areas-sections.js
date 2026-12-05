"use strict";
/**
 * REST for areas and sections (Mindwtr cloud API: GET/POST /v1/areas, GET/PATCH/DELETE /v1/areas/:id, and the same for
 * /v1/sections, which also accepts ?projectId=). Areas live in snapshot.settings.areas; sections live in each project's
 * `sections` array. Writes stamp `updatedAt` (and settingsMeta.areas) so the per-item settings merge picks them up;
 * deletes leave a tombstone (settingsTombstones.areas[id] for areas, `deletedAt` on the section) so other devices drop
 * them on the next sync. List endpoints take limit, offset and deleted=1.
 */
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");

const newId = () => crypto.randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "id" + Date.now().toString(36);
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const page = (list, q) => { const limit = Math.min(1000, Math.max(1, parseInt(q.limit, 10) || 200)), offset = Math.max(0, parseInt(q.offset, 10) || 0); return { items: list.slice(offset, offset + limit), total: list.length, limit, offset }; };

function areaFields(b, partial) {
  const o = {};
  if (b.name !== undefined || !partial) { o.name = str(b.name, 200); if (!o.name) throw new HttpError(400, "name is required"); }
  if (b.color !== undefined) o.color = b.color === null ? null : str(b.color, 32);
  if (b.order !== undefined) { if (!Number.isFinite(b.order)) throw new HttpError(400, "order must be a number"); o.order = b.order; }
  return o;
}
function sectionFields(b, partial) {
  const o = {};
  const name = b.title !== undefined ? b.title : b.name;
  if (name !== undefined || !partial) { o.title = str(name, 200); if (!o.title) throw new HttpError(400, "title (or name) is required"); }
  if (b.notes !== undefined) o.notes = b.notes === null ? "" : str(b.notes, 20000);
  return o;
}
function liveProject(s, id) { const p = s.projects && Object.hasOwn(s.projects, id) ? s.projects[id] : null; /* own ids only (wave 11) */ if (!p || p.deletedAt) throw new HttpError(404, "project not found"); return p; }
function findSection(s, id) {
  for (const p of Object.values(s.projects || {})) { const sec = (p.sections || []).find(x => x && x.id === id); if (sec) return { p, sec }; }
  throw new HttpError(404, "section not found");
}
const secOut = (p, sec) => Object.assign({ projectId: p.id }, sec, { name: sec.title || sec.name || "" });

/** Returns true when it handled the request. */
async function handleAreasSections({ M, seg, q, ns, req, res, service, readJson, send, config, truthy }) {
  if (seg[0] !== "areas" && seg[0] !== "sections") return false;
  const kind = seg[0], id = seg[1];
  if (seg.length > 2) throw new HttpError(404, "not found");
  const body = M === "POST" || M === "PATCH" ? await readJson(req, config.maxJsonBody) : null;
  if (body !== null && (typeof body !== "object" || Array.isArray(body))) throw new HttpError(400, "send a JSON object");
  if (kind === "areas") {
    if (!id && M === "GET") {
      const { snapshot } = await service.getPlain(ns);
      const list = ((snapshot.settings || {}).areas || []).filter(a => a && (truthy(q.deleted) || !a.deletedAt));
      const pg = page(list, q); return send(res, 200, { areas: pg.items, total: pg.total, limit: pg.limit, offset: pg.offset }), true;
    }
    if (id && M === "GET") { const { snapshot } = await service.getPlain(ns); const a = ((snapshot.settings || {}).areas || []).find(x => x && x.id === id && !x.deletedAt); if (!a) throw new HttpError(404, "area not found"); return send(res, 200, a), true; }
    if ((!id && M === "POST") || (id && (M === "PATCH" || M === "DELETE"))) {
      const out = await service.mutate(ns, (s, now) => {
        const t = now.getTime(); s.settings = s.settings || {}; const areas = s.settings.areas = Array.isArray(s.settings.areas) ? s.settings.areas : [];
        s.settingsMeta = Object.assign({}, s.settingsMeta, { areas: t });
        if (M === "POST") {
          const f = areaFields(body, false), key = f.name.toLowerCase();
          // find-or-create (round 10, N7): a live area of that name (any case) is returned unchanged; a deleted one comes back
          const live = areas.find(x => x && !x.deletedAt && String(x.name || "").trim().toLowerCase() === key);
          if (live) return { __noWrite: true, value: { status: 200, value: Object.assign({}, live, { existing: true }) } };
          const gone = areas.find(x => x && x.deletedAt && String(x.name || "").trim().toLowerCase() === key);
          if (gone) {
            delete gone.deletedAt; Object.assign(gone, f, { updatedAt: t });
            if (s.settingsTombstones && s.settingsTombstones.areas && Object.hasOwn(s.settingsTombstones.areas, gone.id)) { s.settingsTombstones = Object.assign({}, s.settingsTombstones); s.settingsTombstones.areas = Object.assign({}, s.settingsTombstones.areas); delete s.settingsTombstones.areas[gone.id]; }
            return { status: 200, value: Object.assign({}, gone, { existing: true, restored: true }) };
          }
          const a = Object.assign({ id: newId(), color: null }, f, { updatedAt: t }); areas.push(a); return { status: 201, value: a };
        }
        const i = areas.findIndex(x => x && x.id === id); if (i < 0) throw new HttpError(404, "area not found");
        if (M === "PATCH") { Object.assign(areas[i], areaFields(body, true), { updatedAt: t }); return { status: 200, value: areas[i] }; }
        areas.splice(i, 1);
        s.settingsTombstones = Object.assign({}, s.settingsTombstones); s.settingsTombstones.areas = Object.assign({}, s.settingsTombstones.areas, { [id]: t });
        Object.values(s.projects || {}).forEach(p => { if (p && p.areaId === id) { p.areaId = null; p.updatedAt = t; } }); // repair: projects keep working without the area
        Object.values(s.tasks || {}).forEach(x => { if (x && x.areaId === id) { x.areaId = null; x.updatedAt = t; } });
        return { status: 200, value: { deleted: true, id } };
      });
      return send(res, out.status, out.value), true;
    }
    throw new HttpError(405, "method not allowed");
  }
  // sections
  if (!id && M === "GET") {
    const { snapshot } = await service.getPlain(ns); const all = [];
    Object.values(snapshot.projects || {}).forEach(p => { if (!p || (p.deletedAt && !truthy(q.deleted)) || (q.projectId && p.id !== q.projectId)) return; (p.sections || []).forEach(sec => { if (sec && (truthy(q.deleted) || !sec.deletedAt)) all.push(secOut(p, sec)); }); });
    const pg = page(all, q); return send(res, 200, { sections: pg.items, total: pg.total, limit: pg.limit, offset: pg.offset }), true;
  }
  if (id && M === "GET") { const { snapshot } = await service.getPlain(ns); const { p, sec } = findSection(snapshot, id); if (sec.deletedAt) throw new HttpError(404, "section not found"); return send(res, 200, secOut(p, sec)), true; }
  if ((!id && M === "POST") || (id && (M === "PATCH" || M === "DELETE"))) {
    const out = await service.mutate(ns, (s, now) => {
      const t = now.getTime();
      const named = (p, title, except) => (p.sections || []).filter(x => x && x !== except && String(x.title || x.name || "").trim().toLowerCase() === String(title).trim().toLowerCase());
      if (M === "POST") {
        if (!body.projectId) throw new HttpError(400, "projectId is required");
        const p = liveProject(s, String(body.projectId)); const f = sectionFields(body, false);
        // idempotent by title within the project (round 10, N7): a live section of that title is returned; a deleted one comes back
        const live = named(p, f.title).find(x => !x.deletedAt);
        if (live) return { __noWrite: true, value: { status: 200, value: Object.assign(secOut(p, live), { existing: true }) } };
        const gone = named(p, f.title).find(x => x.deletedAt);
        if (gone) { delete gone.deletedAt; Object.assign(gone, f, { updatedAt: t }); p.updatedAt = t; return { status: 200, value: Object.assign(secOut(p, gone), { existing: true, restored: true }) }; }
        const sec = Object.assign({ id: newId() }, f, { updatedAt: t }); p.sections = (p.sections || []).concat([sec]); p.updatedAt = t; return { status: 201, value: secOut(p, sec) };
      }
      const { p, sec } = findSection(s, id);
      if (M === "PATCH") {
        const f = sectionFields(body, true);
        if (f.title !== undefined && named(p, f.title, sec).some(x => !x.deletedAt)) throw new HttpError(409, "section_name_conflict", { message: "another section of this project already has that name" });
        Object.assign(sec, f, { updatedAt: t }); p.updatedAt = t; return { status: 200, value: secOut(p, sec) };
      }
      p.sections = (p.sections || []).filter(x => x !== sec); p.updatedAt = t;
      Object.values(s.tasks || {}).forEach(x => { if (x && x.sectionId === id) { x.sectionId = null; x.updatedAt = t; } }); // repair: tasks move to No section
      return { status: 200, value: { deleted: true, id } };
    });
    return send(res, out.status, out.value), true;
  }
  throw new HttpError(405, "method not allowed");
}
module.exports = { handleAreasSections };
