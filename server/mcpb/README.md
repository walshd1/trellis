# Trellis MCP bundle (`.mcpb`)

`manifest.json` here describes the local MCP helper (`server/src/mcp-stdio.js`, the `trellis-mcp` command) as an
[MCP bundle](https://github.com/modelcontextprotocol/mcpb): a ZIP that a desktop AI client installs with one click and
whose settings it asks for in a form.

## Build it

```bash
node server/mcpb/pack.js            # → dist/trellis-mcp-<version>.mcpb
node server/mcpb/pack.js --list     # the files that go in
```

The script uses Node built-ins only. The bundle holds `manifest.json`, `server/package.json` and the files the helper
loads (the script finds them by following its `require()` calls): no data, no tokens and nothing else of the server.
`node --test server/test/mcpb.test.js` checks that the manifest parses and that every file it names exists.

The official `mcpb` command-line tool (`npx @anthropic-ai/mcpb pack`) works too, from a folder laid out the same way; the
script exists so that packing needs no download.

## What it asks for

| Setting | Meaning |
|---|---|
| Trellis sync folder | The folder your Trellis apps sync to (Settings → Sync → Folder on this device). |
| Trellis Sync server address | A server to read through its REST API instead of the folder. |
| Trellis API token | For the server. Marked **sensitive**: the client keeps it in the operating system's keychain, not in a settings file. Use a read-only API token (scope `read`). |
| Allow changes | Off by default: the helper is **read-only**. On: the add, complete, archive, reopen, restore, update and delete tools appear. |

## Before you install it

- Whatever the assistant reads through these tools goes to the AI provider that runs the assistant.
- The stdio transport is not a sandbox. The helper runs as your user, with your access to files and the network; the
  bundle limits what it does, not what it could do. Install bundles only from a source you trust.
- An end-to-end encrypted library can't be read by the helper (it refuses), and the server refuses one too.

## Without the bundle

The same helper, configured by hand:

```bash
# Claude Code
claude mcp add trellis -- node /path/to/trellis/server/src/mcp-stdio.js --folder "/path/to/Trellis Sync"
claude mcp add trellis -e TRELLIS_SYNC_URL=https://sync.example.com -e TRELLIS_SYNC_TOKEN=tapi_… -- node /path/to/trellis/server/src/mcp-stdio.js
```

```jsonc
// VS Code: .vscode/mcp.json
{ "servers": { "trellis": { "type": "stdio", "command": "node", "args": ["/path/to/trellis/server/src/mcp-stdio.js", "--folder", "/path/to/Trellis Sync"] } } }
```

Add `--write` (or `TRELLIS_MCP_WRITE=1`) only when you want the assistant to change tasks. The remote connector on the
sync server (`/mcp` with a named secret) is described in `server/README.md` ("MCP connector").
