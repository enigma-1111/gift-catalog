import test from "node:test";
import assert from "node:assert/strict";
import {
  initializeRequest,
  initializeResult,
  startTestBridge,
  waitFor,
  withMockServer,
  writeJson,
} from "../test-support/helpers.js";

function sendJson(res, status, body, headers = {}) {
  const payload = body == null ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    ...headers,
  });
  res.end(payload);
}

test("forwards JSON initialize and later requests with session and protocol headers", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method === "GET") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (req.method === "DELETE") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (record.json?.method === "initialize") {
      sendJson(res, 200, initializeResult(record.json.id), {
        "Mcp-Session-Id": "sess-123",
      });
      return;
    }
    if (record.json?.method === "notifications/initialized") {
      res.writeHead(202);
      res.end();
      return;
    }
    sendJson(res, 200, {
      jsonrpc: "2.0",
      id: record.json.id,
      result: { tools: [{ name: "list_bots" }] },
    });
  });

  const client = startTestBridge(mock.endpoint);
  try {
    writeJson(client.stdin, initializeRequest(1));
    writeJson(client.stdin, { jsonrpc: "2.0", method: "notifications/initialized" });
    writeJson(client.stdin, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });

    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 2 ? lines : null;
    });

    assert.equal(messages[0].id, 1);
    assert.equal(messages[0].result.protocolVersion, "2025-03-26");
    assert.equal(messages[1].id, 2);
    assert.deepEqual(messages[1].result.tools, [{ name: "list_bots" }]);

    const posts = mock.requests.filter((item) => item.method === "POST");
    assert.equal(posts[0].headers.accept, "application/json, text/event-stream");
    assert.equal(posts[0].headers["content-type"], "application/json");
    assert.equal(posts[0].headers["mcp-session-id"], undefined);
    assert.equal(posts[1].headers["mcp-session-id"], "sess-123");
    assert.equal(posts[1].headers["mcp-protocol-version"], "2025-03-26");
    assert.equal(posts[2].headers["mcp-session-id"], "sess-123");
    assert.equal(posts[2].headers["mcp-protocol-version"], "2025-03-26");

    for (const line of client.out.lines()) {
      const parsed = JSON.parse(line);
      assert.equal(parsed.jsonrpc, "2.0");
    }
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("parses chunked and multiline SSE POST responses", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (record.json?.method === "initialize") {
      sendJson(res, 200, initializeResult(record.json.id));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: {\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    res.write('data: "jsonrpc": "2.0",\n');
    res.write(`data: "id": ${record.json.id},\n`);
    res.write('data: "result": { "ok": true }\n');
    res.write("data: }\n\n");
    res.end();
  });

  const client = startTestBridge(mock.endpoint, { enableGetStream: false });
  try {
    writeJson(client.stdin, initializeRequest(1));
    await waitFor(() => client.out.jsonLines().length >= 1);
    writeJson(client.stdin, { jsonrpc: "2.0", id: 7, method: "tools/list", params: {} });
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 2 ? lines : null;
    });
    assert.equal(messages[1].id, 7);
    assert.deepEqual(messages[1].result, { ok: true });
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("returns parse error for malformed JSON and keeps running", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    sendJson(res, 200, initializeResult(record.json.id));
  });

  const client = startTestBridge(mock.endpoint, { enableGetStream: false });
  try {
    client.stdin.write("{not json\n");
    writeJson(client.stdin, initializeRequest(1));
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 2 ? lines : null;
    });
    assert.equal(messages[0].error.code, -32700);
    assert.equal(messages[1].id, 1);
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("maps HTTP errors and timeouts to JSON-RPC -32603", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (record.json?.method === "initialize") {
      sendJson(res, 200, initializeResult(record.json.id));
      return;
    }
    if (record.json?.id === 2) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("nope");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    sendJson(res, 200, { jsonrpc: "2.0", id: record.json.id, result: {} });
  });

  const client = startTestBridge(mock.endpoint, {
    enableGetStream: false,
    timeoutMs: 150,
  });
  try {
    writeJson(client.stdin, initializeRequest(1));
    await waitFor(() => client.out.jsonLines().length >= 1);
    writeJson(client.stdin, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    writeJson(client.stdin, { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} });
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 3 ? lines : null;
    }, 3000);
    const byId = Object.fromEntries(messages.map((item) => [item.id, item]));
    assert.equal(byId[2].error.code, -32603);
    assert.equal(byId[3].error.code, -32603);
    assert.match(byId[3].error.message, /timed out/i);
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("returns a reconnect error when a session expires with HTTP 404", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (record.json?.method === "initialize") {
      sendJson(res, 200, initializeResult(record.json.id), {
        "Mcp-Session-Id": "expired-soon",
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const client = startTestBridge(mock.endpoint, { enableGetStream: false });
  try {
    writeJson(client.stdin, initializeRequest(1));
    await waitFor(() => client.out.jsonLines().length >= 1);
    writeJson(client.stdin, { jsonrpc: "2.0", id: 9, method: "tools/list", params: {} });
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 2 ? lines : null;
    });
    assert.equal(messages[1].id, 9);
    assert.equal(messages[1].error.code, -32603);
    assert.match(messages[1].error.message, /reconnect/i);
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("holds later messages until initialize finishes", async () => {
  let releaseInit;
  const initGate = new Promise((resolve) => {
    releaseInit = resolve;
  });
  const order = [];

  const mock = await withMockServer(async (req, res, record) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    order.push(record.json.method ?? "response");
    if (record.json?.method === "initialize") {
      await initGate;
      sendJson(res, 200, initializeResult(record.json.id));
      return;
    }
    sendJson(res, 200, { jsonrpc: "2.0", id: record.json.id, result: { ok: true } });
  });

  const client = startTestBridge(mock.endpoint, { enableGetStream: false });
  try {
    writeJson(client.stdin, initializeRequest(1));
    writeJson(client.stdin, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(order, ["initialize"]);
    releaseInit();
    await waitFor(() => client.out.jsonLines().length >= 2);
    assert.deepEqual(order, ["initialize", "tools/list"]);
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("forwards GET SSE server messages and client responses", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write('data: {"jsonrpc":"2.0","method":"notifications/tools/list_changed"}\n\n');
      res.write('data: {"jsonrpc":"2.0","id":"srv-1","method":"ping"}\n\n');
      res.end();
      return;
    }
    if (req.method === "DELETE") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (record.json?.method === "initialize") {
      sendJson(res, 200, initializeResult(record.json.id), {
        "Mcp-Session-Id": "sess-get",
      });
      return;
    }
    if (record.json?.id === "srv-1" && record.json?.result) {
      res.writeHead(202);
      res.end();
      return;
    }
    res.writeHead(202);
    res.end();
  });

  const client = startTestBridge(mock.endpoint);
  try {
    writeJson(client.stdin, initializeRequest(1));
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 3 ? lines : null;
    });
    assert.equal(messages[1].method, "notifications/tools/list_changed");
    assert.equal(messages[2].method, "ping");
    writeJson(client.stdin, { jsonrpc: "2.0", id: "srv-1", result: {} });
    await waitFor(() =>
      mock.requests.some(
        (item) => item.method === "POST" && item.json?.id === "srv-1" && item.json?.result,
      ),
    );
    const reply = mock.requests.find((item) => item.json?.id === "srv-1" && item.json?.result);
    assert.equal(reply.headers["mcp-session-id"], "sess-get");
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});

test("sends DELETE on shutdown when a session exists", async () => {
  const mock = await withMockServer(async (req, res, record) => {
    if (req.method === "GET") {
      res.writeHead(405);
      res.end();
      return;
    }
    if (req.method === "DELETE") {
      res.writeHead(405);
      res.end();
      return;
    }
    sendJson(res, 200, initializeResult(record.json.id), {
      "Mcp-Session-Id": "sess-del",
    });
  });

  const client = startTestBridge(mock.endpoint);
  try {
    writeJson(client.stdin, initializeRequest(1));
    await waitFor(() => client.out.jsonLines().length >= 1);
    client.stdin.end();
    await client.done;
    const del = mock.requests.find((item) => item.method === "DELETE");
    assert.ok(del);
    assert.equal(del.headers["mcp-session-id"], "sess-del");
  } finally {
    await mock.close();
  }
});

test("rejects oversized input lines", async () => {
  const mock = await withMockServer(async (_req, res) => {
    res.writeHead(500);
    res.end();
  });
  const client = startTestBridge(mock.endpoint, { enableGetStream: false });
  try {
    client.stdin.write(`${"a".repeat(4 * 1024 * 1024 + 8)}\n`);
    const messages = await waitFor(() => {
      const lines = client.out.jsonLines();
      return lines.length >= 1 ? lines : null;
    });
    assert.equal(messages[0].error.code, -32700);
    assert.match(messages[0].error.message, /4 MiB/);
    assert.equal(mock.requests.length, 0);
  } finally {
    client.stdin.end();
    await client.done;
    await mock.close();
  }
});
