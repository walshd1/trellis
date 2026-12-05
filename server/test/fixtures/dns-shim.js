"use strict";
/* Test-only DNS shim, preloaded into a real sync-server child process (node --require) by test/ssrf.test.js.
   It models public DNS records an attacker controls: every host name in the JSON map file named by TRELLIS_TEST_DNS_FILE
   resolves to the listed address(es), at the resolver layer (dns.lookup and dns.promises.lookup), so every client in the
   process (global fetch/undici, http/https, the SSRF-safe fetcher) sees what a real resolver would answer. The file is
   re-read on every lookup, so a test can change a record while the server runs (DNS changes after a URL was saved).
   A value of {"rebind": [first, then]} answers `first` on odd lookups and `then` on even ones (DNS rebinding).
   Other names are untouched. */
const dns = require("node:dns");
const fs = require("node:fs");
const counts = {};
function answer(host) {
  let map = {}; try { map = JSON.parse(fs.readFileSync(process.env.TRELLIS_TEST_DNS_FILE, "utf8")); } catch { map = {}; }
  const h = String(host).toLowerCase(); let v = map[h];
  if (v == null) return null;
  if (v && v.rebind) { counts[h] = (counts[h] || 0) + 1; v = v.rebind[(counts[h] - 1) % 2]; }
  return (Array.isArray(v) ? v : [v]).map(ip => ({ address: ip, family: ip.includes(":") ? 6 : 4 }));
}
const origLookup = dns.lookup;
dns.lookup = function (host, opts, cb) {
  if (typeof opts === "function") { cb = opts; opts = {}; }
  if (typeof opts === "number") opts = { family: opts };
  const a = answer(host);
  if (!a) return origLookup.call(dns, host, opts, cb);
  process.nextTick(() => (opts && opts.all ? cb(null, a) : cb(null, a[0].address, a[0].family)));
};
const origP = dns.promises.lookup;
dns.promises.lookup = async function (host, opts = {}) {
  const a = answer(host);
  if (!a) return origP.call(dns.promises, host, opts);
  return opts && opts.all ? a : a[0];
};
