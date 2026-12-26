import { PACKAGE_VERSION } from "./constants.js";
import { startBridge } from "./bridge.js";

const HELP = `finegoods-mcp

Zero-config stdio bridge to the free, read-only Fine Goods Gift Catalog MCP.

Usage:
  npx -y @finegoods/mcp
  finegoods-mcp

Options:
  --help       Show this help
  --version    Show version

Reads newline-delimited JSON-RPC from stdin and forwards each message to
https://finegoods.io/api/mcp/. No account, API key, or configuration is required.
`;

export async function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  if (argv.includes("--help") || argv.includes("-h")) {
    stdout.write(HELP);
    return 0;
  }
  if (argv.includes("--version") || argv.includes("-v")) {
    stdout.write(`${PACKAGE_VERSION}\n`);
    return 0;
  }
  if (argv.length > 0) {
    stderr.write(`[finegoods-mcp] ignoring unsupported arguments: ${argv.join(" ")}\n`);
  }

  const { bridge, done } = startBridge({
    stdin: io.stdin ?? process.stdin,
    stdout,
    stderr,
  });

  const onSignal = (signal) => {
    bridge.shutdown(signal).finally(() => {
      process.exit(0);
    });
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  await done;
  return 0;
}
