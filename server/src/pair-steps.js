"use strict";
/**
 * The steps of device pairing and the states each may run in (clean code audit A7 step 7). A request moves
 * open → claimed (the approver typed the code) → committed (new device) → nonce (approver) → revealed (new device) →
 * approved (approver) → completing → done (new device). The approver may deny at any point before the new device
 * starts completing; a denied request stays denied. A step out of turn is answered 409 pair_state (src/devices.js).
 * The claim itself is not a step: it finds an "open" request by its code.
 *
 * FROM[side][step] → the states that step runs in; allowed(side, step, state) → boolean.
 * Loaded by: src/devices.js. Tests: server/test/pair-steps.test.js (every state and step), pairing-refusals.test.js.
 */
const STATES = ["open", "claimed", "committed", "nonce", "revealed", "approved", "completing", "denied", "done"];

const FROM = {
  /** The new device's steps (POST /pair/<id> with its pairing secret). */
  new: { commit: ["claimed"], reveal: ["nonce"], complete: ["approved"] },
  /** The approver's steps (POST /v1/devices/pair/<id>). */
  approver: { nonce: ["committed"], approve: ["revealed"], deny: ["claimed", "committed", "nonce", "revealed", "approved"] },
};

const allowed = (side, step, state) => !!(FROM[side] && Object.hasOwn(FROM[side], step) && FROM[side][step].includes(state));

module.exports = { STATES, FROM, allowed };
