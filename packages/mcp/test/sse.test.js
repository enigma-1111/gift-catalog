import test from "node:test";
import assert from "node:assert/strict";
import { parseSseText, SseParser } from "../src/sse.js";

test("parses a simple SSE event", () => {
  const events = parseSseText('event: message\ndata: {"ok":true}\n\n');
  assert.equal(events.length, 1);
  assert.equal(events[0].data, '{"ok":true}');
});

test("joins multiline SSE data with newlines", () => {
  const events = parseSseText("data: {\ndata: \"jsonrpc\": \"2.0\"\ndata: }\n\n");
  assert.equal(events[0].data, '{\n"jsonrpc": "2.0"\n}');
});

test("parses chunked SSE input", () => {
  const parser = new SseParser();
  const first = parser.push("data: {\"jsonrpc\"");
  assert.equal(first.length, 0);
  const second = parser.push(': "2.0","id":1}\n');
  assert.equal(second.length, 0);
  const third = parser.push("\n");
  assert.equal(third.length, 1);
  assert.equal(third[0].data, '{"jsonrpc": "2.0","id":1}');
});

test("ignores comments and handles CRLF", () => {
  const events = parseSseText(": keep-alive\r\ndata: hello\r\n\r\n");
  assert.equal(events.length, 1);
  assert.equal(events[0].data, "hello");
});
