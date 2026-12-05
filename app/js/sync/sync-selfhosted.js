/* Trellis Sync Server provider for the claude.ai page: reaches a self-hosted server through a
   claude.ai custom connector named "Trellis Sync" (the server's MCP endpoint). Native apps
   register their own direct HTTPS provider in platform.js.
   Loads at start-up (index.html; registerSyncProvider: trellis-connector). Tests: test/integrations-extra.smoke.js. */
"use strict";
(function () {
  if (typeof registerSyncProvider !== "function" || typeof TrellisSyncHttp === "undefined") return;
  const SERVER = "Trellis Sync";
  let mcpP = null;
  /** The claude.ai MCP client (window.claude.use("mcp")), asked for once and cached; null outside claude.ai or when
   * refused. */
  const getMcp = () => mcpP || (mcpP = (window.claude && typeof window.claude.use === "function") ? Promise.resolve(window.claude.use("mcp")).catch(() => null) : Promise.resolve(null));
  registerSyncProvider({
    id: "trellis-connector",
    label: "Trellis Sync server (via claude.ai connector)",
    kind: "server",
    available: () => !window.TRELLIS_PLATFORM && !!(window.claude && window.claude.use),
    settingsHTML: () => `<p class="muted" style="margin:0;font-size:12px">Uses your self-hosted Trellis Sync Server. On the server, create a connector URL (POST /v1/mcp-url), then in claude.ai open Settings → Connectors → Add custom connector, paste the URL and name it “${SERVER}”. Sync runs only when you press Sync now.</p>`,
    async sync(local, ctx = {}) {
      const mcp = await getMcp();
      if (!mcp) throw { code: "no_mcp", message: "Connectors aren't available in this view. Open Trellis on claude.ai." };
      const c = TrellisSyncHttp.createConnectorProvider(mcp, SERVER);
      try {
        // End-to-end encryption: the server can't merge ciphertext, so merge here and upload a sealed copy (If-Match guarded).
        if (typeof TrellisSync !== "undefined" && TrellisSync.getCodec().on) return await TrellisSync.runServerSync({ client: c, local, since: ctx.since, now: ctx.now });
        const res = await c.push(local);
        if (res && res.upToDate === true) return { merged: local, stats: res.stats ? res.stats : undefined }; // nothing new on the server (wave 11)
        const { snapshot } = await c.pull();
        return { merged: snapshot, stats: res && res.stats ? res.stats : undefined };
      } catch (e) {
        if (e && (e.code === "needs_passphrase" || e.code === "bad_passphrase" || e.code === "no_crypto")) throw e;
        if (e && e.status === 409 && e.body && e.body.encrypted) throw e;
        const msg = String(e && e.message || "");
        const code = /not_in_manifest|approval/.test(msg) ? "not_in_manifest" : /server_not_connected|not connected/.test(msg) ? "server_not_connected" : /needs_reauth/.test(msg) ? "needs_reauth" : "tool_error";
        throw { code, message: msg || "The Trellis Sync server didn't respond." };
      }
    },
  });
})();
