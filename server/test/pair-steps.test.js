"use strict";
/* The device pairing step table (src/pair-steps.js, clean code audit A7 step 7). Test ids PST-xx. The same steps
 * against a running server, out of turn at every state, are PRF-01 and PRF-04 in test/pairing-refusals.test.js.
 *   PST-01 every step × every state: exactly the expected states allow each step (the whole matrix is written out)
 *   PST-02 unknown sides, unknown steps and inherited names are never allowed
 *   PST-03 src/devices.js checks every step through the table: no inline state comparison guards a step */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { STATES, FROM, allowed } = require("../src/pair-steps");

/** The expected matrix, written out by hand: side.step → the one or more states it runs in. */
const EXPECT = {
  "new.commit": ["claimed"], "new.reveal": ["nonce"], "new.complete": ["approved"],
  "approver.nonce": ["committed"], "approver.approve": ["revealed"],
  "approver.deny": ["claimed", "committed", "nonce", "revealed", "approved"],
};

test("PST-01 every step at every state", () => {
  assert.deepEqual(Object.entries(FROM).flatMap(([side, steps]) => Object.keys(steps).map(s => side + "." + s)).sort(), Object.keys(EXPECT).sort());
  for (const [k, states] of Object.entries(EXPECT)) {
    const [side, step] = k.split(".");
    for (const st of STATES) assert.equal(allowed(side, step, st), states.includes(st), `${k} at ${st}`);
  }
  // the states named anywhere are the known ones, and no step runs once a request is completing, denied or done
  for (const s of Object.values(FROM).flatMap(x => Object.values(x)).flat()) assert.ok(STATES.includes(s), s);
  for (const st of ["completing", "denied", "done"]) for (const k of Object.keys(EXPECT)) assert.equal(allowed(...k.split("."), st), false, `${k} at ${st}`);
});

test("PST-02 unknown sides and steps are refused", () => {
  for (const [side, step] of [["guest", "deny"], ["new", "deny"], ["approver", "commit"], ["new", "toString"], ["approver", "__proto__"], ["new", ""], [undefined, "commit"]]) {
    for (const st of STATES) assert.equal(allowed(side, step, st), false, `${side}.${step} at ${st}`);
  }
});

test("PST-03 devices.js guards each step through the table", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "devices.js"), "utf8");
  const guards = src.match(/stepAllowed\("(new|approver)", "[a-z]+", r\.state\)/g) || [];
  assert.equal(guards.length, Object.keys(EXPECT).length, "one table check per step: " + guards.join(", "));
  assert.doesNotMatch(src, /if \(r\.state (!==|===) "[a-z]+"( \|\| r\.state (!==|===) "[a-z]+")*\) wrong\(\)/, "a step's state check belongs in src/pair-steps.js");
});
