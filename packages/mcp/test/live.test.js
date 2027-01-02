import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { waitFor } from "../test-support/helpers.js";

const ENDPOINT = "https://finegoods.io/api/mcp/";
const EXPECTED_TOOLS = [
  "search_gifts",
  "get_guide",
  "find_gift_picks",
  "list_bots",
  "order_by_dates",
  "browse_town",
  "search_ideas",
  "search_brands",
  "list_gift_sets",
  "check_shipping_deadline",
  "search_site",
];

const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "finegoods-mcp.js");

async function postDirect(message, extraHeaders = {}) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...extraHeaders,
    },
    body: JSON.stringify(message),
  });
  const text = await response.text();
  return {
    status: response.status,
    json: text ? JSON.parse(text) : undefined,
  };
}

test("live smoke: initialize, tools/list, and list_bots match the remote server", async () => {
  const child = spawn(process.execPath, [bin], {
    stdio: ["pipe", "pipe", "pipe"],
  });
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

  const readMessages = () =>
    stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));

  try {
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "finegoods-mcp-live-test", version: "1.0.0" },
        },
      })}\n`,
    );

    const initialized = await waitFor(() => {
      const messages = readMessages();
      return messages.find((item) => item.id === 1) ?? null;
    }, 15000);
    assert.equal(initialized.result.protocolVersion, "2025-03-26");
    assert.equal(initialized.result.serverInfo.name, "fine-goods-catalog");
    assert.equal(initialized.result.serverInfo.version, "1.5.0");

    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`,
    );

    const listed = await waitFor(() => {
      const messages = readMessages();
      return messages.find((item) => item.id === 2) ?? null;
    }, 15000);

    const bridgedNames = listed.result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(bridgedNames, [...EXPECTED_TOOLS].sort());

    const directInit = await postDirect({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "finegoods-mcp-direct", version: "1.0.0" },
      },
    });
    await postDirect(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { "MCP-Protocol-Version": directInit.json.result.protocolVersion },
    );
    const directList = await postDirect(
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      { "MCP-Protocol-Version": directInit.json.result.protocolVersion },
    );
    const directNames = directList.json.result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(bridgedNames, directNames);
    assert.equal(directNames.length, 11);

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "list_bots", arguments: {} },
      })}\n`,
    );
    const bots = await waitFor(() => {
      const messages = readMessages();
      return messages.find((item) => item.id === 3) ?? null;
    }, 15000);
    assert.equal(bots.result.isError ?? false, false);
    assert.ok(Array.isArray(bots.result.content));
    assert.ok(bots.result.structuredContent);

    for (const line of stdout.split("\n").map((item) => item.trim()).filter(Boolean)) {
      const parsed = JSON.parse(line);
      assert.equal(parsed.jsonrpc, "2.0");
    }
  } catch (error) {
    error.message = `${error.message}\nstderr:\n${stderr}\nstdout:\n${stdout}`;
    throw error;
  } finally {
    child.stdin.end();
    await new Promise((resolve) => child.on("close", resolve));
  }
});
