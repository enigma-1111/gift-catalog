import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateAgainstSchema } from "../test-support/schema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("server.json validates against its $schema", async () => {
  const server = JSON.parse(readFileSync(join(root, "server.json"), "utf8"));
  const response = await fetch(server.$schema);
  assert.equal(response.ok, true);
  const schema = await response.json();
  const errors = validateAgainstSchema(server, schema);
  assert.deepEqual(errors, []);
});

test("every JSON snippet in README.md parses", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const snippets = [...readme.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1]);
  assert.ok(snippets.length >= 5);
  for (const snippet of snippets) {
    JSON.parse(snippet);
  }
});

test("npm pack dry-run lists only publishable files", () => {
  const result = spawnSync("npm", ["pack", "--dry-run", "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const packed = JSON.parse(result.stdout);
  const files = packed[0].files.map((file) => file.path).sort();
  assert.ok(files.includes("package.json"));
  assert.ok(files.includes("bin/finegoods-mcp.js"));
  assert.ok(files.includes("README.md"));
  assert.ok(files.includes("LICENSE"));
  assert.ok(files.includes("server.json"));
  assert.ok(files.some((file) => file.startsWith("src/")));
  assert.equal(files.some((file) => file.startsWith("test/")), false);
  assert.equal(files.some((file) => file.includes("secret") || file.includes(".env")), false);
});

test("packed tarball installs and the executable starts", () => {
  const dir = mkdtempSync(join(tmpdir(), "finegoods-mcp-pack-"));
  try {
    const packed = spawnSync("npm", ["pack", "--json"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(packed.status, 0, packed.stderr);
    const info = JSON.parse(packed.stdout)[0];
    const tarball = join(root, info.filename);
    const install = spawnSync("npm", ["install", tarball], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(install.status, 0, install.stderr);
    const bin = join(dir, "node_modules", ".bin", "finegoods-mcp");
    const started = spawnSync(bin, ["--version"], { encoding: "utf8" });
    assert.equal(started.status, 0, started.stderr);
    assert.equal(started.stdout, "1.0.0\n");
    rmSync(tarball, { force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("existing plugin files remain present", () => {
  const repo = join(root, "..", "..");
  JSON.parse(readFileSync(join(repo, "plugin.json"), "utf8"));
  JSON.parse(readFileSync(join(repo, "mcp.json"), "utf8"));
  JSON.parse(readFileSync(join(repo, ".cursor-plugin", "plugin.json"), "utf8"));
});
