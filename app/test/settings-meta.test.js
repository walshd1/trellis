/* settingsMeta stamps edit times (refactor step 1.6, a deliberate sync-format change; lib/sync-merge.js buildSnapshotFrom,
   js/sync/sync.js recordSettingsEdits). Two devices editing the same setting and different settings, with new clients
   (edit-time stamps) and old clients (sync-time stamps) mixed, in both merge directions. Run: node app/test/settings-meta.test.js */
"use strict";
const assert = require("node:assert");
const SM = require("../lib/sync-merge.js");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const clone = o => JSON.parse(JSON.stringify(o));

/* The settings stamping of buildSnapshotFrom before step 1.6 (commit c1a9942), kept here as the reference "old client":
   a key whose hash changed since the last build is stamped with the build's time, removed list items too. */
function oldBuild(state, meta, now) {
  const J = o => JSON.stringify(o === undefined ? null : o);
  const itemIds = v => (Array.isArray(v) ? v.map(x => (typeof x === "string" ? x : x && x.id != null ? String(x.id) : null)).filter(x => x != null) : v && typeof v === "object" ? Object.keys(v) : []);
  const st = state.settings || {}; const track = Object.assign({}, meta.settingsTrack || {}); const stombs = clone(meta.settingsTombstones || {});
  const settings = {}, settingsMeta = {}; const skip = SM.skippedKeys(meta.syncGroups);
  SM.SYNC_KEYS.forEach(k => {
    if (st[k] === undefined || skip.includes(k)) return;
    settings[k] = clone(st[k]); const h = J(st[k]); const tr = track[k]; const ids = itemIds(st[k]);
    let stamp;
    if (!tr) stamp = 1;
    else if (tr.hash !== h) { stamp = now; if (!SM.DATE_KEYS[k]) { const cur = new Set(ids); (tr.ids || []).forEach(id => { if (!cur.has(id)) { stombs[k] = stombs[k] || {}; stombs[k][id] = now; } }); } }
    else stamp = tr.stamp || 1;
    if (stombs[k]) ids.forEach(id => { if (stombs[k][id] && stombs[k][id] < stamp) delete stombs[k][id]; });
    settingsMeta[k] = stamp; track[k] = { hash: h, stamp, ids };
  });
  Object.keys(stombs).forEach(k => { if (!Object.keys(stombs[k]).length) delete stombs[k]; });
  const snapshot = { format: SM.FORMAT, version: SM.VERSION, deviceId: meta.deviceId, deviceName: "", savedAt: now, tasks: {}, projects: {}, pages: {}, tombstones: {}, settings, settingsMeta, settingsTombstones: stombs };
  return { snapshot, meta: Object.assign({}, meta, { settingsTrack: track, settingsTombstones: stombs }) };
}

/* A device: its settings, its device meta, and whether it records edit times (new) or not (old). */
function device(id, kind, settings) {
  const d = { id, kind, state: { tasks: {}, projects: {}, pages: {}, settings: clone(settings) }, meta: { deviceId: id } };
  d.edit = (patch, at) => { Object.assign(d.state.settings, patch); if (kind === "new") { d.meta.settingsEdits = Object.assign({}, d.meta.settingsEdits); Object.keys(patch).forEach(k => { d.meta.settingsEdits[k] = at; }); } };
  d.build = now => { const r = (kind === "new" ? SM.buildSnapshotFrom : oldBuild)(d.state, d.meta, now); d.meta = r.meta; return r.snapshot; };
  d.apply = (merged, now) => { const plan = SM.planApply(d.state, merged, {}); Object.assign(d.state.settings, plan.settings); d.meta = SM.trackAfterApply(d.meta, merged); void now; };
  return d;
}
const BASE = { quickAddMode: "q3", forecastTag: "t2", filters: [{ id: "f1", name: "One" }], contexts: ["home"] };
/** Two devices that have synced once (so every key has a track entry), the same starting settings. */
function pair(kindA, kindB) {
  const a = device("A", kindA, BASE), b = device("B", kindB, BASE);
  const s0 = SM.mergeSnapshots(a.build(1000), b.build(1000), { now: 1000 }).snapshot; a.apply(s0); b.apply(s0);
  return [a, b];
}
const mergeBoth = (x, y, now) => [SM.mergeSnapshots(x, y, { now }).snapshot, SM.mergeSnapshots(y, x, { now }).snapshot];

ok("SMETA-01 without edit times the new build stamps exactly like the old one (the fallback is the old behaviour)", () => {
  const scen = [
    { quickAddMode: "q5" }, { filters: [{ id: "f1", name: "One" }, { id: "f2", name: "Two" }] }, { filters: [] }, { contexts: ["home", "work"] }, {},
  ];
  for (const patch of scen) {
    const a = device("A", "new", BASE), o = device("O", "old", BASE);
    a.build(1000); o.build(1000); a.build(2000); o.build(2000);
    Object.assign(a.state.settings, patch); Object.assign(o.state.settings, patch); // a write without an edit time on the new client
    const x = a.build(5000), y = o.build(5000);
    assert.deepStrictEqual(x.settingsMeta, y.settingsMeta, JSON.stringify(patch)); assert.deepStrictEqual(x.settingsTombstones, y.settingsTombstones, JSON.stringify(patch));
  }
});

ok("SMETA-02 new + new, same setting: the later edit wins, whichever device syncs last and in both merge directions", () => {
  const [a, b] = pair("new", "new");
  a.edit({ quickAddMode: "q7" }, 2000); // A edits first, but syncs last
  b.edit({ quickAddMode: "q9" }, 3000);
  const sb = b.build(4000), sa = a.build(9000);
  assert.strictEqual(sa.settingsMeta.quickAddMode, 2000, "A's stamp is its edit time, not its sync time");
  assert.strictEqual(sb.settingsMeta.quickAddMode, 3000);
  for (const m of mergeBoth(sa, sb, 9000)) { assert.strictEqual(m.settings.quickAddMode, "q9"); assert.strictEqual(m.settingsMeta.quickAddMode, 3000); }
  // before step 1.6 the device that synced last won although its edit was older
  const [oa, ob] = pair("old", "old"); oa.edit({ quickAddMode: "q7" }, 2000); ob.edit({ quickAddMode: "q9" }, 3000);
  const osb = ob.build(4000), osa = oa.build(9000);
  for (const m of mergeBoth(osa, osb, 9000)) assert.strictEqual(m.settings.quickAddMode, "q7", "old: sync time decided");
});

ok("SMETA-03 new + new, different settings: both edits survive, in both merge directions", () => {
  const [a, b] = pair("new", "new");
  a.edit({ quickAddMode: "q7" }, 2000); b.edit({ forecastTag: "t5" }, 3000);
  const sa = a.build(8000), sb = b.build(4000);
  for (const m of mergeBoth(sa, sb, 9000)) { assert.strictEqual(m.settings.quickAddMode, "q7"); assert.strictEqual(m.settings.forecastTag, "t5"); }
});

ok("SMETA-04 old + new, same setting: the snapshots merge and converge in both directions (the old client's stamp is its sync time)", () => {
  for (const [kindA, kindB] of [["old", "new"], ["new", "old"]]) {
    const [a, b] = pair(kindA, kindB);
    a.edit({ quickAddMode: "q7" }, 2000); b.edit({ quickAddMode: "q9" }, 3000);
    const sa = a.build(8000), sb = b.build(4000);
    const [m1, m2] = mergeBoth(sa, sb, 9000);
    assert.deepStrictEqual(m1.settings, m2.settings, kindA + "/" + kindB + ": both directions agree"); assert.deepStrictEqual(m1.settingsMeta, m2.settingsMeta);
    // A synced last: an old A stamps 8000 (its sync) and wins; a new A stamps 2000 (its edit) and B's later edit wins
    assert.strictEqual(m1.settings.quickAddMode, kindA === "old" ? "q7" : "q9", kindA + "/" + kindB);
    // both devices apply the result and end with the same settings
    a.apply(m1); b.apply(m2); assert.deepStrictEqual(a.state.settings, b.state.settings);
    const again = mergeBoth(a.build(10000), b.build(10000), 10000);
    assert.deepStrictEqual(again[0].settings, m1.settings, "a later sync changes nothing"); assert.deepStrictEqual(again[1].settings, m1.settings);
  }
});

ok("SMETA-05 old + new, different settings: both edits survive, in both directions", () => {
  for (const [kindA, kindB] of [["old", "new"], ["new", "old"]]) {
    const [a, b] = pair(kindA, kindB);
    a.edit({ quickAddMode: "q7" }, 2000); b.edit({ forecastTag: "t5", filters: [{ id: "f1", name: "One" }, { id: "f2", name: "Two" }] }, 3000);
    for (const m of mergeBoth(a.build(8000), b.build(4000), 9000)) {
      assert.strictEqual(m.settings.quickAddMode, "q7"); assert.strictEqual(m.settings.forecastTag, "t5");
      assert.deepStrictEqual(m.settings.filters.map(f => f.id), ["f1", "f2"], kindA + "/" + kindB);
    }
  }
});

ok("SMETA-06 list items: a removal is stamped (and tombstoned) at its edit time; a later re-add elsewhere wins over it", () => {
  const [a, b] = pair("new", "new");
  a.edit({ filters: [] }, 2000); // A removes f1 at 2000 and syncs at 8000
  const sa = a.build(8000);
  assert.strictEqual(sa.settingsTombstones.filters.f1, 2000, "the tombstone carries the edit time");
  b.edit({ filters: [{ id: "f1", name: "One (renamed)", updatedAt: 3000 }] }, 3000); // B edits f1 after A removed it
  for (const m of mergeBoth(sa, b.build(4000), 9000)) assert.deepStrictEqual(m.settings.filters.map(f => f.name), ["One (renamed)"]);
  // an old client removing at the same moment tombstones at its sync time, which beats B's later edit (as before)
  const [oa, ob] = pair("old", "new"); oa.edit({ filters: [] }, 2000); ob.edit({ filters: [{ id: "f1", name: "One (renamed)", updatedAt: 3000 }] }, 3000);
  for (const m of mergeBoth(oa.build(8000), ob.build(4000), 9000)) assert.deepStrictEqual(m.settings.filters, []);
});

ok("SMETA-07 edit times only when they can be trusted: unknown, older than the key's stamp, or in the future fall back to the build time", () => {
  const [a] = pair("new", "new");
  Object.assign(a.state.settings, { quickAddMode: "q4" }); // a write without an edit time
  assert.strictEqual(a.build(5000).settingsMeta.quickAddMode, 5000);
  a.edit({ quickAddMode: "q6" }, 900); // older than the stamp the key already has (5000): use the build time
  assert.strictEqual(a.build(6000).settingsMeta.quickAddMode, 6000);
  a.edit({ quickAddMode: "q8" }, 99999); // ahead of the build's clock
  assert.strictEqual(a.build(7000).settingsMeta.quickAddMode, 7000);
  a.edit({ quickAddMode: "q8" }, 7500); // edited back to the same value: the hash did not change, the stamp stays
  assert.strictEqual(a.build(8000).settingsMeta.quickAddMode, 7000);
  assert.deepStrictEqual(a.meta.settingsEdits, {}, "a build consumes the edit times of the keys it handled");
  const never = device("N", "new", BASE); never.edit({ quickAddMode: "q2" }, 500);
  assert.strictEqual(never.build(1000).settingsMeta.quickAddMode, 1, "never synced from this device: still 1, so established data wins");
});

ok("SMETA-08 the snapshot format is unchanged: settingsMeta is {key: ms}, and the stored (server) merge takes new and old snapshots alike", () => {
  const [a, b] = pair("new", "old");
  a.edit({ quickAddMode: "q7" }, 2000); b.edit({ forecastTag: "t5" }, 3000);
  const sa = a.build(8000), sb = b.build(4000);
  for (const s of [sa, sb]) { assert.ok(Object.values(s.settingsMeta).every(v => typeof v === "number")); assert.strictEqual(s.version, 1); assert.ok(!("settingsEdits" in s), "edit times stay in device meta"); }
  const stored = SM.mergeSnapshots(SM.mergeSnapshots({}, sa, { now: 9000 }).snapshot, sb, { now: 9000 }).snapshot;
  assert.strictEqual(stored.settings.quickAddMode, "q7"); assert.strictEqual(stored.settings.forecastTag, "t5");
});

console.log(`settings-meta.test.js: ${n} checks passed`);
