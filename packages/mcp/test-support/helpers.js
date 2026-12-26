import { createServer } from "node:http";
import { PassThrough } from "node:stream";
import { startBridge } from "../src/bridge.js";

export function collectStream(stream) {
  const chunks = [];
  stream.on("data", (chunk) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });
  return {
    text() {
      return Buffer.concat(chunks).toString("utf8");
    },
    lines() {
      return this.text()
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
    },
    jsonLines() {
      return this.lines().map((line) => JSON.parse(line));
    },
  };
}

export async function withMockServer(handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const record = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body,
      json: body ? JSON.parse(body) : undefined,
    };
    requests.push(record);
    await handler(req, res, record);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const endpoint = `http://127.0.0.1:${port}/api/mcp/`;

  return {
    endpoint,
    requests,
    async close() {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

export function startTestBridge(endpoint, extras = {}) {
  const stdin = extras.stdin ?? new PassThrough();
  const stdout = extras.stdout ?? new PassThrough();
  const stderr = extras.stderr ?? new PassThrough();
  stdout.setEncoding("utf8");
  stderr.setEncoding("utf8");
  const out = collectStream(stdout);
  const err = collectStream(stderr);
  const started = startBridge({
    endpoint,
    stdin,
    stdout,
    stderr,
    timeoutMs: extras.timeoutMs ?? 2000,
    deleteTimeoutMs: extras.deleteTimeoutMs ?? 500,
    enableGetStream: extras.enableGetStream ?? true,
    fetchImpl: extras.fetchImpl,
  });
  return { stdin, stdout, stderr, out, err, ...started };
}

export async function waitFor(predicate, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await predicate();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error("Timed out waiting for condition");
}

export function writeJson(stream, message) {
  stream.write(`${JSON.stringify(message)}\n`);
}

export function initializeRequest(id = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test-client", version: "0.0.0" },
    },
  };
}

export function initializeResult(id = 1) {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      protocolVersion: "2025-03-26",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "fine-goods-catalog", version: "1.3.0" },
    },
  };
}
