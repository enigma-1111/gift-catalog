#!/usr/bin/env node

import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { runCli } from "../src/cli.js";

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const resolved = realpathSync(entry);
    return import.meta.url === pathToFileURL(resolved).href;
  } catch {
    return import.meta.url === pathToFileURL(entry).href;
  }
}

if (invokedDirectly()) {
  runCli().then(
    (code) => {
      process.exitCode = code ?? 0;
    },
    (error) => {
      process.stderr.write(`[finegoods-mcp] ${error?.message || error}\n`);
      process.exitCode = 1;
    },
  );
}

export { runCli };
