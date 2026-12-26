# @finegoods/mcp

Zero-config stdio bridge to the free, read-only Fine Goods Gift Catalog MCP.

`npx -y @finegoods/mcp` connects a local stdio MCP client to the public Streamable HTTP server at `https://finegoods.io/api/mcp/`. No account, API key, or environment variables are required.

The catalog is read-only. It does not place orders or check out. Learn more at [Fine Goods](https://finegoods.io/?utm_source=npm&utm_medium=referral&utm_campaign=mcp-launch-2026&utm_content=description).

Until this package is published to npm, `npx -y @finegoods/mcp` will not resolve. After publication, the commands below work as written. You can also run the executable from this repository with `node packages/mcp/bin/finegoods-mcp.js`.

## Cursor

Add this to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "finegoods": {
      "command": "npx",
      "args": ["-y", "@finegoods/mcp"]
    }
  }
}
```

Cursor can also talk to the remote server directly:

```json
{
  "mcpServers": {
    "finegoods": {
      "url": "https://finegoods.io/api/mcp/"
    }
  }
}
```

## Claude Desktop

Edit the Claude Desktop config file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "finegoods": {
      "command": "npx",
      "args": ["-y", "@finegoods/mcp"]
    }
  }
}
```

On Windows, if Claude Desktop cannot find `npx`, use `cmd` instead:

```json
{
  "mcpServers": {
    "finegoods": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@finegoods/mcp"]
    }
  }
}
```

## Windsurf / Devin Desktop

Add the same stdio server to the Windsurf or Devin Desktop MCP config (`~/.codeium/windsurf/mcp_config.json` on macOS and Linux):

```json
{
  "mcpServers": {
    "finegoods": {
      "command": "npx",
      "args": ["-y", "@finegoods/mcp"]
    }
  }
}
```

## Direct Streamable HTTP

Clients that support remote MCP can use the public endpoint with no authentication:

```json
{
  "mcpServers": {
    "finegoods": {
      "type": "streamable-http",
      "url": "https://finegoods.io/api/mcp/"
    }
  }
}
```

The trailing slash is required.

## What the bridge does

The process reads newline-delimited JSON-RPC 2.0 messages from stdin, POSTs each message to `https://finegoods.io/api/mcp/`, and writes each returned JSON-RPC message as one line on stdout. Diagnostics go to stderr. The bridge does not rewrite tools, resources, prompts, or capabilities.

## License

MIT
