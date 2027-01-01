"use strict";
/* HttpError.coded (src/trellis.js), the shared constructor of an error answer with a machine-readable code, and the modules
   that use it in place of `new HttpError(status, message, {code})` or a private copy of the same helper. The answer a
   client gets is what src/http-util.js sendError writes: the status and {error: message, code, ...extra}.

   HEC-01 HttpError.coded(status, code, message, extra) builds the same error as the long form: status, message, extra
          (code first, then extra's keys), and sendError writes the same bytes
   HEC-02 src/edge-status.js admin routes: every refusal keeps its status, message and body (characterisation, written
          against the long form before the module moved to HttpError.coded)
   HEC-03 src/connect.js and src/signal.js use HttpError.coded, not a private copy of it
   HEC-04 sendError answers 400 for the TypeError a wrong-typed field causes (an object where text belongs) and 500 for
          any other TypeError
   HEC-05 send: text without a stated type is text/plain, never a page a browser may read as HTML; objects are JSON
   Run: cd server && node --test test/http-error-coded.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { HttpError, send, sendError } = require("../src/http-util");
const { createStatus } = require("../src/edge-status");

/** What sendError writes for err: [status, body text]. */
function answer(err) {
  let status = 0, body = "";
  const res = { writeHead: s => { status = s; }, setHeader: () => {}, getHeader: () => undefined, end: b => { body = String(b || ""); }, headersSent: false };
  sendError(res, err);
  return [status, body];
}

test("HEC-01 HttpError.coded is the long form with the code first", () => {
  const a = HttpError.coded(409, "too_many_updates", "an incident keeps at most 100 updates");
  const b = new HttpError(409, "an incident keeps at most 100 updates", { code: "too_many_updates" });
  assert.ok(a instanceof HttpError && a instanceof Error);
  assert.equal(a.status, b.status); assert.equal(a.message, b.message); assert.deepEqual(a.extra, b.extra);
  assert.deepEqual(answer(a), answer(b));
  assert.equal(answer(a)[1], JSON.stringify({ error: "an incident keeps at most 100 updates", code: "too_many_updates" }));
  const c = HttpError.coded(401, "token_expired", "sign in again", { retry: false, etag: "e1" });
  assert.deepEqual(Object.keys(c.extra), ["code", "retry", "etag"], "code first, then the extras in order");
  assert.equal(answer(c)[1], JSON.stringify({ error: "sign in again", code: "token_expired", retry: false, etag: "e1" }));
  assert.equal(HttpError.coded(400, "x", "m", undefined).extra.code, "x");
  // an extra cannot remove the code, but can replace it (as the private copies it replaces did)
  assert.equal(HttpError.coded(400, "x", "m", { code: "y" }).extra.code, "y");
  // a 5xx keeps its message private unless exposed, as before
  assert.equal(answer(HttpError.coded(503, "full", "the relay is full"))[1], JSON.stringify({ error: "internal error", code: "full" }));
});

test("HEC-02 edge-status admin routes: each refusal's status and body are unchanged", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hec-"));
  try {
    const st = createStatus({ config: { statusPath: "/status", statusTitle: "S" }, dataDir: dir, probes: { api: async () => true } });
    /** One admin call → [status, body] (the answer, or the refusal as sendError writes it). */
    const call = async (M, part, body) => {
      let out = null;
      const send = (res, s, b) => { out = [s, JSON.stringify(b)]; };
      try { await st.adminRoute({}, {}, part, M, { readJson: async () => body, send, authorize: async () => ({ id: "a1", name: "Admin" }) }); return out; }
      catch (e) { assert.ok(e instanceof HttpError, String(e)); return answer(e); }
    };
    const E = (s, error, code) => [s, JSON.stringify(code ? { error, code } : { error })];
    const P = ["incidents"];
    assert.deepEqual(await call("POST", P, []), E(400, "send a JSON object"));
    assert.deepEqual(await call("POST", P, { kind: "outage" }), E(400, "kind is incident or maintenance", "bad_kind"));
    assert.deepEqual(await call("POST", P, { title: "  " }), E(400, "a title is needed", "bad_title"));
    assert.deepEqual(await call("POST", P, { title: "t", impact: "huge" }), E(400, "impact is minor, major or critical", "bad_impact"));
    assert.deepEqual(await call("POST", P, { title: "t", status: "gone" }), E(400, "status is one of investigating, identified, monitoring, resolved", "bad_status"));
    assert.deepEqual(await call("POST", P, { title: "t", kind: "maintenance", status: "gone" }), E(400, "status is one of scheduled, in_progress, completed", "bad_status"));
    assert.deepEqual(await call("POST", P, { title: "t", startsAt: "never" }), E(400, "startsAt is not a date and time", "bad_time"));
    assert.deepEqual(await call("POST", P, { title: "t", endsAt: "1999-01-01T00:00:00Z" }), E(400, "endsAt is not a date and time", "bad_time"));
    assert.deepEqual(await call("POST", P, { title: "t", startsAt: "2030-01-02T00:00:00Z", endsAt: "2030-01-01T00:00:00Z" }), E(400, "endsAt must be after startsAt", "bad_time"));
    assert.deepEqual(await call("POST", P, { title: "t", kind: "maintenance" }), E(400, "scheduled maintenance needs startsAt", "bad_time"));
    assert.deepEqual(await call("POST", P, { title: "t", components: "api" }), E(400, "components is a list of component ids or {id: degraded | partial_outage | major_outage}", "bad_components"));
    const made = await call("POST", P, { title: "t", message: "m" }); assert.equal(made[0], 201);
    const id = JSON.parse(made[1]).id;
    assert.deepEqual(await call("PATCH", ["incidents", "nope"], {}), E(404, "no such incident"));
    assert.deepEqual(await call("PATCH", ["incidents", id], null), E(400, "send a JSON object"));
    assert.deepEqual(await call("PATCH", ["incidents", id], { title: "" }), E(400, "a title is needed", "bad_title"));
    assert.deepEqual(await call("PATCH", ["incidents", id], { impact: "huge" }), E(400, "impact is minor, major or critical (incidents only)", "bad_impact"));
    assert.deepEqual(await call("PATCH", ["incidents", id], { startsAt: "x" }), E(400, "startsAt is not a date and time", "bad_time"));
    assert.deepEqual(await call("PATCH", ["incidents", id], { startsAt: "2030-01-02T00:00:00Z", endsAt: "2030-01-01T00:00:00Z" }), E(400, "endsAt must be after startsAt", "bad_time"));
    assert.deepEqual(await call("PATCH", ["incidents", id], { components: 5 }), E(400, "components is a list of component ids or {id: degraded | partial_outage | major_outage}", "bad_components"));
    const U = ["incidents", id, "updates"];
    assert.deepEqual(await call("POST", U, "x"), E(400, "send a JSON object"));
    assert.deepEqual(await call("POST", U, { status: "gone", message: "m" }), E(400, "status is one of investigating, identified, monitoring, resolved", "bad_status"));
    assert.deepEqual(await call("POST", U, { message: "" }), E(400, "a message is needed", "bad_message"));
    for (let i = 1; i < 100; i++) assert.equal((await call("POST", U, { message: "u" + i }))[0], 200);
    assert.deepEqual(await call("POST", U, { message: "one more" }), E(409, "an incident keeps at most 100 updates", "too_many_updates"));
    assert.deepEqual(await call("PUT", ["incidents", id], {}), E(405, "method not allowed"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("HEC-03 connect.js and signal.js build coded errors with HttpError.coded, not a private copy", () => {
  const src = f => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
  for (const f of ["connect.js", "signal.js", "edge-status.js"]) {
    const s = src(f);
    assert.doesNotMatch(s, /=>\s*new HttpError\([^)]*Object\.assign\(\{\s*code\s*\}/, f + ": no private coded-error helper");
    assert.doesNotMatch(s, /new HttpError\(\d+, [^;]*\{ code: "/, f + ": no long-form coded error");
    assert.match(s, /HttpError\.coded/, f);
  }
});

test("HEC-04 a field that cannot become text is the request's fault (400); another TypeError is the server's (500)", () => {
  let thrown = null;
  try { String(JSON.parse('{"toString": 1, "valueOf": 1}')); } catch (e) { thrown = e; }
  assert.ok(thrown instanceof TypeError);
  assert.deepEqual(answer(thrown), [400, JSON.stringify({ error: "a field has the wrong type" })]);
  try { `${JSON.parse('{"toString": 1}')}`; } catch (e) { thrown = e; }
  assert.equal(answer(thrown)[0], 400);
  let other = null;
  try { null.x; } catch (e) { other = e; }
  assert.deepEqual(answer(other), [500, JSON.stringify({ error: "internal error" })]);
});

test("HEC-05 text without a stated type goes out as text/plain, an object as JSON, a stated type as stated", () => {
  const typeOf = (body, headers) => { let h = {}; send({ writeHead: (s, x) => { h = x; }, end: () => {}, headersSent: false }, 200, body, headers); return h["Content-Type"]; };
  assert.equal(typeOf("<script>x</script>"), "text/plain; charset=utf-8");
  assert.equal(typeOf(Buffer.from("<b>x</b>")), "text/plain; charset=utf-8");
  assert.equal(typeOf({ error: "<b>x</b>" }), "application/json; charset=utf-8");
  assert.equal(typeOf("<p>x</p>", { "Content-Type": "text/html; charset=utf-8" }), "text/html; charset=utf-8");
  assert.equal(typeOf(""), undefined, "nothing to type");
});
