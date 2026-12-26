/* The sync server's npm packages: a short, named list, each pinned to one exact version with its lockfile hash, and
 * none of them needed by the tools that must run from a bare checkout or bundle (the `trellis` command-line client
 * and the local MCP helper). Adding a package means adding it to ALLOWED here, with the reason, in the same change
 * (CONTRIBUTING.md "Dependencies of the server"). Run: node --test scripts/server-deps.test.js (CI: the tooling tier). */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const json = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), "utf8"));
/** name → why the server has it. */
const ALLOWED = { jose: "compact JWS: provider tokens, client assertions, VAPID (server/src/jws.js, the only file that loads it)" };

test("SDEP-01 the server's packages are the allowed ones, exact versions, no dev or optional ones", () => {
  const p = json("server", "package.json");
  assert.deepEqual(Object.keys(p.dependencies || {}).sort(), Object.keys(ALLOWED).sort());
  assert.deepEqual(Object.keys(Object.assign({}, p.devDependencies, p.optionalDependencies, p.peerDependencies)), []);
  for (const [name, v] of Object.entries(p.dependencies)) assert.match(v, /^\d+\.\d+\.\d+$/, `${name} is pinned to one version, not a range`);
});
test("SDEP-02 the lockfile holds exactly those packages (none brought in by another), each with its hash, from the npm registry", () => {
  const p = json("server", "package.json"), lock = json("server", "package-lock.json");
  const got = Object.keys(lock.packages).filter(Boolean);
  assert.deepEqual(got.sort(), Object.keys(ALLOWED).map(n => "node_modules/" + n).sort(), "a package of the server has no packages of its own");
  for (const k of got) {
    const e = lock.packages[k], name = k.slice("node_modules/".length);
    assert.equal(e.version, p.dependencies[name]); assert.match(e.integrity, /^sha512-/); assert.ok(e.resolved.startsWith("https://registry.npmjs.org/"), e.resolved);
  }
});
test("SDEP-03 the root package pins the same versions (a checkout that installs only the root runs the server and its tests)", () => {
  const p = json("server", "package.json"), root = json("package.json"), lock = json("package-lock.json");
  for (const [name, v] of Object.entries(p.dependencies)) {
    assert.equal(root.devDependencies[name], v, `package.json devDependencies.${name}`);
    assert.equal(lock.packages["node_modules/" + name].integrity, json("server", "package-lock.json").packages["node_modules/" + name].integrity, name + ": the same file in both lockfiles");
  }
});
test("SDEP-04 only the named file loads a package; the command-line client and the MCP helper load none", () => {
  const SRC = path.join(ROOT, "server", "src");
  const reqs = f => [...fs.readFileSync(f, "utf8").matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)].map(m => m[1]);
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
  const bare = s => !s.startsWith(".") && !require("node:module").isBuiltin(s);
  const users = {};
  for (const f of walk(SRC)) for (const s of reqs(f).filter(bare)) (users[s] = users[s] || []).push(path.relative(SRC, f));
  assert.deepEqual(users, { jose: ["jws.js"] }, "every other require is node:… or a file of the repository");
  /** Every file reachable from an entry by its top-level-or-not require() calls. */
  const reach = entry => { const seen = new Set(), todo = [path.join(SRC, entry)]; while (todo.length) { const f = todo.pop(); if (seen.has(f) || !fs.existsSync(f)) continue; seen.add(f); for (const s of reqs(f)) if (s.startsWith(".")) { const t = path.resolve(path.dirname(f), s); todo.push(t.endsWith(".js") || t.endsWith(".json") ? t : fs.existsSync(t + ".js") ? t + ".js" : path.join(t, "index.js")); } } return seen; };
  for (const entry of ["cli.js", "mcp-stdio.js"]) assert.ok(![...reach(entry)].some(f => f.endsWith(path.join("src", "jws.js"))), entry + " runs without any package installed");
});
