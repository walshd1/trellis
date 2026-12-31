/* Fuzz target "canvas": whiteboards from outside: js/io/json-canvas.js (JSON Canvas files, both ways) and
 * lib/edgeless-model.js (fromOutline, validateBoard). Inputs {kind: "canvas" | "outline", text}.
 * Properties: no exception or hang; whatever fromCanvas keeps is a board the model accepts (validateBoard, the check the sync
 * server makes too); written out and read back, a board keeps its number of boxes; an outline gives plain data.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const M = require("../../../app/lib/edgeless-model.js");
const SM = require("../../../app/lib/sync-merge.js");
const { kindTarget } = require("../lib/kinds.js");
const { assert, plainData } = require("../lib/check.js");

const file = path.join(__dirname, "../../../app/js/io/json-canvas.js"), AFP = {};
new Function("TrellisEdgeless", "AFP", fs.readFileSync(file, "utf8") + "\n//# sourceURL=" + file)(M, AFP);
const J = AFP.jsonCanvas;
const read = data => { let n = 0; return J.fromCanvas(data, { newId: () => "el" + String(++n).padStart(6, "0"), pageByFile: p => (String(p).includes("Known") ? "page0001" : null) }); };
const BOARD = { nodes: [{ id: "a", type: "text", x: 0, y: 0, width: 200, height: 80, text: "Hello **you**", color: "1" }, { id: "b", type: "file", x: 300, y: 0, width: 200, height: 80, file: "dir/Known.md" }, { id: "c", type: "link", x: 0, y: 200, width: 100, height: 60, url: "https://example.org" }, { id: "g", type: "group", x: -20, y: -20, width: 600, height: 400, label: "G", color: "#ff8800" }],
  edges: [{ id: "e", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left", toEnd: "arrow", label: "to" }, { id: "f", fromNode: "a", toNode: "zz" }] };
module.exports = kindTarget({
  ci: 800,
  kinds: {
    canvas: { corpus: [JSON.stringify(BOARD), '{"nodes":[],"edges":[]}', '{"nodes":[{"id":"a","type":"text","x":1e9,"y":-1e400,"width":0,"height":-5,"text":"x"}]}'], run(text) {
      const data = SM.safeJSON.or(text, null); let r; try { r = read(data); } catch (e) { if (/JSON Canvas/.test(e.message) && e.constructor === Error) return; throw e; } // its own refusal
      assert(r && Array.isArray(r.elements) && Number.isInteger(r.skipped), "fromCanvas gives {elements, skipped}");
      const e = M.validateBoard(r.elements); assert(!e, "a board that was read in is a valid one: " + e); plainData(r.elements, "a board");
      const out = J.toCanvas(r.elements, { title: () => "Known" }), back = read(JSON.parse(JSON.stringify(out.canvas)));
      assert(back.elements.filter(x => x.type !== "connector").length === out.canvas.nodes.length, "every box written out reads back");
    } },
    outline: { corpus: ["- Root\n  - A\n    - A1\n  - B", "# T\n- a\n- b", "\t- x\n- y\n      - z"], run(text) { plainData(M.fromOutline(text), "an outline"); } },
  },
});
