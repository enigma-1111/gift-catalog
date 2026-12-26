import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "finegoods-mcp.js");

function run(args, extras = {}) {
  return spawn(process.execPath, [bin, ...args], {
    stdio: ["pipe", "pipe", "pipe"],
    ...extras,
  });
}

function collect(child) {
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  return {
    stdout: () => stdout,
    stderr: () => stderr,
  };
}

test("prints help and version when invoked directly", async () => {
  const help = run(["--help"]);
  const helpOut = collect(help);
  const helpCode = await new Promise((resolve) => help.on("close", resolve));
  assert.equal(helpCode, 0);
  assert.match(helpOut.stdout(), /Zero-config stdio bridge/);
  assert.equal(helpOut.stderr(), "");

  const version = run(["--version"]);
  const versionOut = collect(version);
  const versionCode = await new Promise((resolve) => version.on("close", resolve));
  assert.equal(versionCode, 0);
  assert.equal(versionOut.stdout(), "1.0.0\n");
});

test("exits cleanly on stdin EOF", async () => {
  const child = run([]);
  const output = collect(child);
  child.stdin.end();
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 0);
  assert.equal(output.stdout(), "");
});

test("exits cleanly on SIGTERM", async () => {
  const child = run([]);
  const closed = new Promise((resolve) => child.on("close", resolve));
  await new Promise((resolve) => setTimeout(resolve, 50));
  child.kill("SIGTERM");
  const code = await closed;
  assert.equal(code, 0);
});
