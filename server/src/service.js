"use strict";
/** Operations shared by the REST API, the MCP endpoint and the broker binding. */
const { mergeSnapshots, validateSnapshot, SKEW_MS } = require("./merge");
const T = require("./trellis");
const { HttpError } = T;

function createService(store, config, clock = () => new Date()) {
  /** GET /v1/data */
  async function getData(ns) {
    const { snapshot, etag, exists } = await store.read(ns);
    return { snapshot, etag, exists };
  }

  /** PUT /v1/data: validate, merge into the stored copy, write atomically. */
  async function putData(ns, incoming, { ifMatch = null } = {}) {
    const err = validateSnapshot(incoming, { maxItems: config.maxItems });
    if (err) throw new HttpError(400, err);
    return store.update(ns, async cur => {
      if (ifMatch && ifMatch !== "*" && !ifMatch.split(",").map(s => s.trim().replace(/^W\//, "")).includes(cur.etag)) {
        throw new HttpError(412, "snapshot changed since it was read (If-Match mismatch)", { etag: cur.etag });
      }
      const now = clock().getTime();
      const { snapshot, stats } = mergeSnapshots(cur.snapshot, incoming, { now });
      const skew = typeof incoming.savedAt === "number" ? incoming.savedAt - now : 0;
      let clockSkewWarning = null;
      if (Math.abs(skew) > SKEW_MS || stats.futureTimestampClamps > 0) {
        const ms = Math.max(Math.abs(skew), stats.maxClockSkewMs);
        clockSkewWarning = { skewMs: ms, message: `This device's clock looks about ${Math.round(ms / 60000)} minute(s) off the server's. Fix the device clock: newest-edit-wins merging depends on it.` };
      }
      snapshot.lastWriter = { deviceId: incoming.deviceId ?? null, deviceName: incoming.deviceName ?? null, at: now };
      return { snapshot, result: { ok: true, stats, clockSkewWarning } };
    }).then(r => Object.assign({}, r.result, { etag: r.etag }));
  }

  /** Mutate the namespace snapshot with a Trellis operation under the write lock. */
  async function mutate(ns, fn) {
    const r = await store.update(ns, async cur => {
      const s = cur.snapshot;
      const now = clock();
      const result = await fn(s, now, cur);
      if (result && result.__noWrite) return { write: false, result: result.value };
      s.savedAt = now.getTime();
      return { snapshot: s, result };
    });
    return r.result;
  }

  /** Create an Inbox task from captured text (first line = title, full text = notes). */
  async function capture(ns, { text, captureId = null, recordedAt = null }) {
    text = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
    if (!text) throw new HttpError(400, "send the captured text in `text` (or `transcription` / `title`)");
    if (text.length > 20000) throw new HttpError(413, "captured text is too long", { limitBytes: 20000 });
    if (captureId !== null && (typeof captureId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(captureId))) throw new HttpError(400, "captureId must be a UUID");
    return mutate(ns, (s, now) => {
      if (captureId && s.tasks && s.tasks[captureId]) return { __noWrite: true, value: { task: s.tasks[captureId], replayed: true } };
      const [first, ...rest] = text.split("\n");
      let createdAt = null;
      if (recordedAt != null) {
        const ms = /^\d+$/.test(String(recordedAt)) ? Number(recordedAt) : Date.parse(recordedAt);
        if (Number.isFinite(ms) && ms <= now.getTime()) createdAt = ms;
      }
      const task = T.createTask(s, { title: first.trim().slice(0, 500), notes: rest.length ? text : "", status: "inbox" }, now, { explicitStatus: true, id: captureId, createdAt, by: "capture" });
      return { task, replayed: false };
    });
  }

  async function search(ns, { query = "", taskLimit = 50, taskOffset = 0, projectLimit = 50, projectOffset = 0 } = {}) {
    const { snapshot } = await store.read(ns);
    const tasks = T.listTasks(snapshot, { query, all: true });
    const projects = T.listProjects(snapshot, { query });
    return {
      query, tasks: tasks.slice(taskOffset, taskOffset + taskLimit), projects: projects.slice(projectOffset, projectOffset + projectLimit),
      taskTotal: tasks.length, projectTotal: projects.length, taskLimit, taskOffset, projectLimit, projectOffset,
    };
  }

  return { getData, putData, mutate, capture, search };
}

module.exports = { createService };
