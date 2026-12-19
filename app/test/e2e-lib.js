/* Test helpers for end-to-end encryption by default (js/sync/sync.js SyncE2E, js/sync/e2e-setup.js; docs/SECURITY-MODEL.md
 * section 5). A first sync to a remote provider (a server not on this device, WebDAV, Dropbox, OneDrive, Google Drive) waits
 * for a choice: encryption on, or an explicit "Continue without end-to-end encryption".
 *
 * skipE2E(page, providerId?) → the destination key: answers that step the way the dialog's confirmed skip does
 *   (SyncE2E.record(key, "skip") for the provider's current address), for suites that test something else over a remote
 *   provider. Call it after the provider and its address are set.
 * aliasRemote(ctx, base, host = "trellis-remote.test") → "https://" + host: the test seam for "a server that is not this
 *   device". Every request of the browser context to that origin is forwarded to the local sync server at base (route.fetch)
 *   and its answer returned, so the page can be served from, and sync with, an address that is neither loopback nor
 *   plain http (a secure context, so WebCrypto works) without DNS, certificates or launch options. Event streams (live push)
 *   are dropped (route.fetch waits for a whole body); live push then falls back to polling. The app is not changed for it.
 * Used by: e2e-default.smoke.js, w13-cal.smoke.js, w13-wave-e.smoke.js, diagnostics.smoke.js; skipFixedE2E by wave5-data, wave6-data,
 * integrations-extra and parity. */
"use strict";

async function skipE2E(page, providerId) {
  return page.evaluate(id => { const st = SyncE2E.status(id); if (st.key) SyncE2E.record(st.key, "skip"); return st.key; }, providerId || null);
}

/** skipFixedE2E(page): skipE2E for every provider that is remote by nature and keyed by its id alone (Dropbox, OneDrive, Google
 * Drive, the Trellis connector), for suites written before encryption by default that sync with them to test something else. */
async function skipFixedE2E(page) {
  return page.evaluate(() => ["dropbox", "onedrive", "gdrive", "trellis-connector"].forEach(k => SyncE2E.record(k, "skip")));
}

async function aliasRemote(ctx, base, host = "trellis-remote.test") {
  const origin = "https://" + host;
  await ctx.route(u => u.origin === origin, async route => {
    const req = route.request();
    if (/text\/event-stream/.test(req.headers().accept || "")) return route.abort(); // no stream: a dropped connection, not an unsigned answer (the app would stop on that)
    const headers = Object.assign({}, req.headers()); if (headers.origin) headers.origin = base;
    try { const res = await route.fetch({ url: base + req.url().slice(origin.length), headers }); await route.fulfill({ response: res }); }
    catch (e) { await route.abort().catch(() => {}); }
  });
  return origin;
}

module.exports = { skipE2E, skipFixedE2E, aliasRemote };
