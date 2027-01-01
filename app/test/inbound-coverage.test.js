/* Inbound boundary coverage (docs/SECURITY-MODEL.md "Client inbound boundary"; lib/inbound.js). A static, grep-based
 * check like test/arch.test.js: it finds every place in app/js and app/src/lib (the lib/ sources) where data from
 * outside the app's own code enters (message / storage / push / notificationclick / widgetclick / hashchange / popstate / drop / paste listeners,
 * .onmessage handlers, BroadcastChannel, native shell events: tauriListen, Capacitor addListener, the launch queue) and
 * fails unless the statement that registers it passes the data through the shared validator (a TrellisInbound.* or IN.*
 * call: guard, accept, must, json, check, text, id, route, deepLink, dragId, pasteText, fileText, fileMeta, url, message)
 * or the place is in ALLOW below with the reason it needs none. It also checks the named external-entry functions
 * (ENTRY) call the validator, and that every ALLOW entry still matches something that does not call it (no stale
 * entries). Ids: IBC-01 … IBC-05. IBC-05: the JSON of every fetched answer is read with TrellisInbound.answer. Run: node app/test/inbound-coverage.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const APP = path.join(__dirname, "..");

/* Places that need no validator, keyed "file#kind#nth" (nth: the occurrence of that kind in the file, from 1). Every entry
   says why. Kinds: the event name, "onmessage", "tauri", "capacitor", "launchQueue". */
const ALLOW = {
  // ---- the app's own workers (same-origin scripts it started; they only answer the page that made them) ----
  "js/ai/stt-local.js#onmessage#1": "own Whisper worker (js/ai/stt-whisper-worker.js) answering this page",
  "js/ai/stt-whisper-worker.js#onmessage#1": "worker side: messages come only from the page that created it",
  "js/sync/kdf-worker.js#onmessage#1": "worker side: messages come only from lib/kdf.js in the page that created it",
  "src/lib/kdf.js#onmessage#1": "own KDF worker's answer; the key is checked to be a 32-byte Uint8Array before use",
  "js/core/render-perf.js#onmessage#1": "own layout worker (a Blob URL made from the page's own function) answering this page",
  "js/io/import-ui.js#onmessage#1": "a private MessageChannel used to yield to the event loop; carries nothing",
  // ---- link ends inside the peer stack: the bytes were checked where they entered (peer-rtc / p2p-lan) and by lib/peer-proto.js ----
  "js/spaces/peer-sync.js#onmessage#1": "a link end's frames: checked at the transport (peer-rtc.js FRAME_IN, p2p-lan.js RECV) and by lib/peer-proto.js session.receive (frame lengths, AEAD, SHAPES)",
  "js/spaces/p2p-app.js#onmessage#1": "a link end's frames: checked at the transport and by lib/peer-proto.js session.receive",
  "js/spaces/p2p-lan.js#onmessage#1": "the link end's own setter (end.onmessage), not a listener: pump() is the boundary (RECV)",
  "js/spaces/p2p-lan.js#onmessage#2": "the first frame of a LAN link: its bytes passed RECV in pump(); firstMode() parses it with lib/peer-proto.js limits",
  "js/spaces/peer-rtc.js#onmessage#1": "the link end's own setter (end.onmessage getter / setter), not a listener: dc.onmessage below is the boundary",
  "js/spaces/p2p-lan.js#capacitor#1": "the native LAN plug-in's \"lan\" event carries nothing used: it only wakes pump(), which checks what it reads (RECV)",
  "src/lib/peer-proto.js#onmessage#1": "the in-memory loopback link of lib/peer-proto.js (tests and the pairing loopback): our own frames",
  "src/lib/peer-proto.js#onmessage#2": "the in-memory loopback link: hands our own frames to the session, which checks them",
  // ---- code that runs in another context (a string the app writes into a plug-in frame or a bookmarklet) ----
  "js/integrations/plugin-runner.js#message#1": "frame-side boot script (a string run inside the sandboxed plug-in frame); it accepts only messages from its parent",
  "js/integrations/plugin-runner.js#message#2": "frame-side relay of a no-network plug-in (a string run inside the sandboxed frame): passes its parent's messages to the plug-in's worker unchanged; the app validates what comes back",
  "js/integrations/plugin-runner.js#onmessage#1": "frame-side relay: the plug-in worker's messages go to the parent unchanged, where the bridge validates them (TrellisInbound.check)",
  "js/integrations/plugin-commands.js#message#1": "frame-side boot script for plug-in commands (runs inside the sandboxed frame)",
  "js/integrations/plugin-objects.js#message#1": "frame-side boot script for plug-in objects (runs inside the sandboxed frame)",
  "js/integrations/plugins-api.js#message#1": "frame-side boot script for the plug-in API (runs inside the sandboxed frame)",
  "js/integrations/plugin-api-folders.js#message#1": "frame-side boot script for plug-in folders (runs inside the sandboxed frame)",
  "js/io/io-more-core.js#message#1": "the bookmarklet's own code (runs on the page being clipped, not in Trellis)",
  // ---- signals whose payload is ignored: the only effect is protective (lock, freeze, reload) ----
  "js/core/ui-render.js#storage#1": "keyed on trellis-lock-v1 being set in another tab: locks this one; the value is not read",
  "js/core/storage.js#storage#1": "keyed on the at-rest key changing in another tab: freezes and reloads; the value is not read",
  "js/security/secrets-and-allowlists.js#storage#1": "keyed on the vault key: Vault.reload() reads it again through its own sealed format",
  "js/security/atrest-side.js#storage#1": "only for the keys in its own list; the value counts only when it opens with the data key, bound to that key name, and each module parses it with SafeJSON as it does its own",
  "js/security/applock.js#storage#1": "another tab erased the device or removed the lock: neuter / reload; the value is not read",
  // ---- #hash listeners that only compare or that hand the address to a function that checks it ----
  "js/calendar/bookmark-hash.js#hashchange#1": "only compares the hash with the start-up hash (no value is used)",
  "js/spaces/spaces.js#hashchange#1": "takeJoin (above it in the file) checks the address with TrellisInbound.text and parseJoin's exact pattern",
  "js/tasks/interact.js#hashchange#1": "takeTaskHash (above it) matches TASK_RE and checks the id with TrellisInbound.id; openPending looks it up as an own key",
  // ---- listeners that hand the event to a function that checks it (named here; IBC-04 checks the function) ----
  "js/platform/pwa-sw.js#widgetclick#1": "widgetClick checks the widget's inputs against its shape with IN.accept (ENTRY below)",
  "js/tasks/reschedule.js#drop#1": "dragId(e) there is TrellisInbound.dragId; the task is looked up as an own key",
  "js/notes/editor.js#paste#1": "onPaste reads the clipboard with TrellisInbound.pasteText (text and HTML; HTML then through the sanitiser)",
  // ---- drops whose data is the app's own drag state (module variables set by its dragstart), never dataTransfer ----
  "js/core/ui-helpers.js#drop#1": "dragDrop acts on the key its own dragstart recorded, never on the dropped data",
  "js/tasks/interact.js#drop#1": "in-app drag state only (S.dragging / the row being dragged)",
  "js/tasks/row-order.js#drop#1": "in-app drag state only",
  "js/tasks/row-order.js#drop#2": "in-app drag state only",
  "js/notes/pages.js#drop#1": "in-app drag state only (dragId)",
  "js/calendar/calendar-page.js#drop#1": "in-app drag state only (calDragInfo)",
  "js/plane/sprint-plan.js#drop#1": "in-app drag state only (the task id its own dragstart recorded; the dropped data is never read)",
  // ---- native shell events with no payload ----
  "js/platform/platform.js#tauri#4": "trellis://reminder-fired carries nothing used: it reschedules reminders",
  "js/platform/platform.js#capacitor#2": "Capacitor resume: no payload",
  "js/platform/platform.js#capacitor#3": "localNotificationActionPerformed: onNotificationAction checks its extra against NOTIF_ACTION and its action id first",
  "js/platform/platform.js#capacitor#4": "the App Group queueChanged event carries nothing: the queue files are read through native-shell.js QUEUE_ITEM",
  "js/platform/platform.js#launchQueue#1": "files opened with Trellis go to pwa-plus.js launch(), which imports them through the import readers (TrellisInbound.fileText); a launch address goes to launchURL (ENTRY below)",
};

/* External-entry functions that must call the validator: [file, a regular expression for the function's head]. */
const ENTRY = [
  ["js/platform/platform-pure.js", /function parseDeepLink\(/], ["js/platform/platform.js", /function handleDeepLink\(/],
  ["js/platform/platform.js", /function handleLaunchParams\(/], ["js/platform/platform.js", /function onNotificationAction\(/], ["js/platform/platform-ai.js", /async function aiReply\(/],
  ["js/sync/sync.js", /function parseSnapshot\(/], ["js/io/importers.js", /function backup\(/], ["js/integrations/sources.js", /async function http\(/],
  ["js/platform/pwa-sw.js", /function parseShare\(/], ["js/platform/pwa-sw.js", /async function widgetClick\(/], ["js/platform/native-shell.js", /async function importQueue\(/],
  ["js/ai/ai-writer.js", /async function replyJSON\(/], ["js/io/zip.js", /async function textFiles\(/], ["js/sync/live-push.js", /function parseStream\(/],
  ["js/spaces/live.js", /function parse\(ws, sub, chunk\)/], ["js/review/flows-data.js", /const readFiles = async el =>/], ["js/io/import-preview.js", /async function readFiles\(/],
  ["js/io/settings-file.js", /async function importFile\(/], ["js/calendar/ics-fetch.js", /const icsFetchChecked = /], ["js/notes/editor.js", /function onPaste\(st, e\)/], ["js/platform/pwa-plus.js", /function launchURL\(href\)/],
];

const VALIDATED = /\b(?:TrellisInbound|IN)\.(?:guard|accept|must|json|check|text|id|route|deepLink|dragId|pasteText|fileText|fileMeta|url|message)\(|\bpushData\(|\breplyJSON\(|\baiReply\(|\banswerJSON\(/;
const KINDS = [
  [/addEventListener\(\s*["'](message|messageerror|storage|push|notificationclick|widgetclick|hashchange|popstate|drop|paste)["']/g, m => m[1]],
  [/\.onmessage\s*=/g, () => "onmessage"], [/set onmessage\(/g, () => "onmessage"], [/\bonmessage\(bytes\)/g, () => "onmessage"],
  [/\bon\(\s*"(paste|drop|message)"/g, m => m[1]], [/\bR\.on\.(paste|drop)\s*=/g, m => m[1]], [/\btauriListen\(\s*"/g, () => "tauri"],
  [/\b(?:App|LN|pl)\.addListener\(\s*"/g, () => "capacitor"], [/launchQueue\.setConsumer\(/g, () => "launchQueue"],
];

/** The statement starting at index i: up to the first ";" or line end at bracket depth 0 (strings, templates and comments skipped). */
function statement(src, i) {
  let d = 0, q = null, j = i;
  for (; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === "\\") { j++; continue; } if (c === q) q = null; else if (q === "`" && c === "$" && src[j + 1] === "{") { d++; j++; q = null; } continue; }
    if (c === "/" && src[j + 1] === "/") { const e = src.indexOf("\n", j); j = e < 0 ? src.length : e - 1; continue; }
    if (c === "/" && src[j + 1] === "*") { const e = src.indexOf("*/", j + 2); j = e < 0 ? src.length : e + 1; continue; }
    if (c === "\"" || c === "'" || c === "`") { q = c; continue; }
    if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) { d--; if (d < 0) break; }
    else if ((c === ";" || c === "\n") && d <= 0) break;
  }
  return src.slice(i, j + 1);
}

function scan() {
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".js") && !e.name.endsWith(".min.js")) {
        const rel = path.relative(APP, p).split(path.sep).join("/"); const src = fs.readFileSync(p, "utf8"); const count = {};
        const hits = [];
        for (const [re, kindOf] of KINDS) for (const m of src.matchAll(re)) hits.push({ at: m.index, kind: kindOf(m) });
        hits.sort((a, b) => a.at - b.at);
        for (const h of hits) { count[h.kind] = (count[h.kind] || 0) + 1; const line = src.slice(0, h.at).split("\n").length; out.push({ key: `${rel}#${h.kind}#${count[h.kind]}`, file: rel, line, kind: h.kind, ok: VALIDATED.test(statement(src, h.at)) }); }
      }
    }
  };
  walk(path.join(APP, "js")); walk(path.join(APP, "src", "lib")); // lib/: its ES module sources (app/lib is generated)
  return out;
}

const found = scan();
if (process.argv.includes("--list")) { found.forEach(f => console.log(`${f.ok ? "ok " : "-- "} ${f.key} (line ${f.line})${ALLOW[f.key] ? "  [allow]" : ""}`)); }

ok("IBC-01 the scan finds the known entry points (it is not looking at nothing)", () => {
  const keys = new Set(found.map(f => f.key));
  for (const k of ["js/platform/platform.js#tauri#1", "js/platform/web-push.js#push#1", "js/platform/web-push.js#notificationclick#1", "js/integrations/plugin-runner.js#message#3",
    "js/core/main.js#hashchange#1", "js/io/trello-handoff.js#storage#1", "js/security/applock.js#onmessage#1", "js/spaces/peer-rtc.js#onmessage#2", "js/tasks/attachments.js#drop#1"]) assert.ok(keys.has(k), "found " + k);
  assert.ok(found.length >= 75, "at least 75 places (" + found.length + ")"); // 84 until the drag listeners became dragDrop calls (FEA-06)
});

ok("IBC-02 every listener for outside data passes it through the shared validator, or is allowed with a reason", () => {
  const bad = found.filter(f => !f.ok && !ALLOW[f.key]).map(f => `${f.key} (line ${f.line}): route it through TrellisInbound (lib/inbound.js), or add it to ALLOW with the reason it needs none`);
  assert.deepStrictEqual(bad, [], "\n  " + bad.join("\n  "));
});

ok("IBC-03 every ALLOW entry still names a place that does not call the validator (no stale or redundant entries)", () => {
  const byKey = new Map(found.map(f => [f.key, f]));
  const stale = Object.keys(ALLOW).filter(k => !byKey.has(k) || byKey.get(k).ok).map(k => `${k}: ${byKey.has(k) ? "now calls the validator" : "no longer found"}; remove it from ALLOW`);
  assert.deepStrictEqual(stale, [], "\n  " + stale.join("\n  "));
  Object.entries(ALLOW).forEach(([k, why]) => assert.ok(typeof why === "string" && why.length >= 12, "a reason for " + k));
});

ok("IBC-04 the external-entry functions (deep links, launch parameters, native queue, share target, sync snapshots, backups, imports, AI and integration answers, live channels) call the validator", () => {
  for (const [file, head] of ENTRY) {
    const src = fs.readFileSync(path.join(APP, file), "utf8"); const m = head.exec(src); assert.ok(m, `${file}: ${head} not found`);
    const body = statement(src, m.index).length > 200 ? statement(src, m.index) : src.slice(m.index, m.index + 3000);
    const open = /\)\s*(?:=>\s*)?\{/g; open.lastIndex = m.index; const om = open.exec(src); // the body's brace, not a default like `opts = {}`
    const brace = om ? om.index + om[0].length - 1 : -1; let d = 0, j = brace; for (; j < src.length; j++) { if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) break; }
    const fn = brace > 0 && brace - m.index < 400 ? src.slice(m.index, j + 1) : body;
    assert.ok(VALIDATED.test(fn), `${file} ${head}: calls no TrellisInbound / IN validator`);
  }
});

/* Places that read JSON from a Response without it: the app's own files and caches, and two that check the value right after. */
const OWN_JSON = {
  "js/ai/stt-local.js": [2, "what this file wrote to its own cache"], "js/i18n/languages.js": [1, "the app's own locale file"],
  "js/platform/pwa-sw.js": [1, "a widget's input, at most 64 KB, checked on the next lines"], "js/platform/web-push.js": [1, "a push payload, checked by pushData on the next line"],
};
ok("IBC-05 the JSON of a fetched answer is read with TrellisInbound.answer, never with r.json()", () => {
  const files = ["js", "src/lib"].flatMap(d => fs.readdirSync(path.join(APP, d), { recursive: true }).filter(f => f.endsWith(".js")).map(f => path.posix.join(d, f.split(path.sep).join("/"))));
  const count = f => (fs.readFileSync(path.join(APP, f), "utf8").replace(/^\s*(?:\/?\*|\/\/).*$/gm, "").match(/\.json\(\)/g) || []).length;
  const got = Object.fromEntries(files.map(f => [f, count(f)]).filter(x => x[1]));
  assert.deepStrictEqual(got, Object.fromEntries(Object.entries(OWN_JSON).map(([f, x]) => [f, x[0]])), "use TrellisInbound.answer(family, response), or say here why not");
});

console.log(`inbound-coverage.test.js: ${n} checks passed (${found.length} places, ${found.filter(f => f.ok).length} through the validator, ${Object.keys(ALLOW).length} allowed with a reason)`);
