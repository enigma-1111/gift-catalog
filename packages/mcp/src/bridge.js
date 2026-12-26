import {
  DELETE_TIMEOUT_MS,
  ENDPOINT,
  REQUEST_TIMEOUT_MS,
} from "./constants.js";
import {
  fetchWithPolicy,
  HttpError,
  isJsonContentType,
  isSseContentType,
  iterateBodyChunks,
  readBodyText,
  contentTypeOf,
} from "./http.js";
import {
  classifyPayload,
  collectRequestIds,
  INTERNAL_ERROR,
  INVALID_REQUEST,
  isInitializeRequest,
  isPlainObject,
  jsonRpcError,
  negotiatedProtocolVersion,
  PARSE_ERROR,
  parseJsonLine,
} from "./jsonrpc.js";
import { readStdinLines } from "./lines.js";
import { SseParser } from "./sse.js";

export function startBridge(options = {}) {
  const bridge = new StdioBridge(options);
  const done = bridge.start();
  return { bridge, done, close: (reason) => bridge.shutdown(reason) };
}

class StdioBridge {
  #shutdownPromise;

  constructor(options) {
    this.endpoint = options.endpoint ?? ENDPOINT;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.deleteTimeoutMs = options.deleteTimeoutMs ?? DELETE_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.stdin = options.stdin ?? process.stdin;
    this.stdout = options.stdout ?? process.stdout;
    this.stderr = options.stderr ?? process.stderr;
    this.enableGetStream = options.enableGetStream ?? true;

    this.sessionId = undefined;
    this.protocolVersion = undefined;
    this.initialized = false;
    this.initInFlight = false;
    this.pendingAfterInit = [];
    this.inFlight = new Set();
    this.abortControllers = new Set();
    this.getAbort = undefined;
    this.getTask = undefined;
    this.getUnsupported = false;
    this.shuttingDown = false;
    this.writeChain = Promise.resolve();
    this.stdinClosed = false;
    this.#shutdownPromise = undefined;
  }

  async start() {
    try {
      for await (const item of readStdinLines(this.stdin)) {
        if (this.shuttingDown) break;
        if (item.overflow) {
          await this.writeJson(
            jsonRpcError(null, PARSE_ERROR, "Input line exceeds 4 MiB"),
          );
          continue;
        }
        const line = item.line.trim();
        if (line.length === 0) continue;
        await this.#enqueueLine(line);
      }
    } catch (error) {
      this.#diag(`stdin read failed: ${shortError(error)}`);
    } finally {
      this.stdinClosed = true;
      await this.shutdown("stdin-eof");
    }
  }

  async shutdown(reason = "shutdown") {
    if (this.shuttingDown && this.#shutdownPromise) {
      return this.#shutdownPromise;
    }
    this.shuttingDown = true;
    this.#shutdownPromise = this.#doShutdown(reason);
    return this.#shutdownPromise;
  }

  async #doShutdown(reason) {
    this.#diag(`shutting down (${reason})`);
    if (this.getAbort) {
      this.getAbort.abort();
    }
    for (const controller of this.abortControllers) {
      controller.abort();
    }
    await Promise.allSettled([...this.inFlight, this.getTask].filter(Boolean));
    await this.#deleteSession();
    await this.writeChain;
  }

  async #enqueueLine(line) {
    const parsed = parseJsonLine(line);
    if (!parsed.ok) {
      await this.writeJson(jsonRpcError(null, PARSE_ERROR, "Parse error"));
      return;
    }

    const payload = parsed.value;
    if (!isPlainObject(payload) && !Array.isArray(payload)) {
      await this.writeJson(jsonRpcError(null, INVALID_REQUEST, "Invalid Request"));
      return;
    }

    if (!this.initialized) {
      if (this.initInFlight) {
        this.pendingAfterInit.push(payload);
        return;
      }
      if (isInitializePayload(payload)) {
        this.initInFlight = true;
        try {
          await this.#forwardPayload(payload);
        } finally {
          this.initInFlight = false;
          this.initialized = true;
          const queued = this.pendingAfterInit.splice(0);
          for (const next of queued) {
            this.#spawn(this.#forwardPayload(next));
          }
          if (this.enableGetStream) {
            this.#spawnGetStream();
          }
        }
        return;
      }
      await this.#forwardPayload(payload);
      return;
    }

    this.#spawn(this.#forwardPayload(payload));
  }

  #spawn(promise) {
    const task = Promise.resolve(promise).catch((error) => {
      this.#diag(`request failed: ${shortError(error)}`);
    });
    this.inFlight.add(task);
    task.finally(() => this.inFlight.delete(task));
    return task;
  }

  async #forwardPayload(payload) {
    const kind = classifyPayload(payload);
    const ids = collectRequestIds(payload);
    const controller = new AbortController();
    this.abortControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetchWithPolicy(
        this.endpoint,
        {
          method: "POST",
          headers: this.#headers({
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
          }),
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
        this.fetchImpl,
      );

      this.#captureSession(response);

      if (response.status === 202 || response.status === 204) {
        return;
      }

      if (response.status === 404 && this.sessionId) {
        await this.#failIds(
          ids,
          "MCP session expired; reconnect",
        );
        return;
      }

      if (!response.ok) {
        await this.#failIds(
          ids,
          `HTTP ${response.status} from MCP endpoint`,
        );
        return;
      }

      const contentType = contentTypeOf(response);
      if (isSseContentType(contentType)) {
        await this.#consumeSse(response, ids);
        return;
      }

      if (isJsonContentType(contentType) || contentType === "") {
        const text = await readBodyText(response);
        if (!text.trim()) {
          if (kind === "noreply") return;
          await this.#failIds(ids, "Empty response from MCP endpoint");
          return;
        }
        let message;
        try {
          message = JSON.parse(text);
        } catch {
          await this.#failIds(ids, "Invalid JSON from MCP endpoint");
          return;
        }
        this.#maybeSetProtocol(payload, message);
        await this.#emitServerPayload(message);
        return;
      }

      await this.#failIds(ids, "Unsupported response content type");
    } catch (error) {
      if (this.shuttingDown && isAbortError(error)) return;
      const message = isAbortError(error)
        ? "Request timed out"
        : error instanceof HttpError
          ? error.message
          : "Network failure talking to MCP endpoint";
      if (kind === "noreply" && ids.length === 0) {
        this.#diag(message);
        return;
      }
      await this.#failIds(ids, message);
    } finally {
      clearTimeout(timer);
      this.abortControllers.delete(controller);
    }
  }

  async #consumeSse(response, requestIds) {
    const parser = new SseParser();
    const seen = new Set();
    try {
      for await (const chunk of iterateBodyChunks(response)) {
        const events = parser.push(chunk);
        for (const event of events) {
          await this.#handleSseEvent(event, seen);
        }
      }
      for (const event of parser.end()) {
        await this.#handleSseEvent(event, seen);
      }
    } catch (error) {
      if (this.shuttingDown && isAbortError(error)) return;
      throw error;
    }

    const missing = requestIds.filter((id) => !seen.has(idKey(id)));
    if (missing.length > 0 && !this.shuttingDown) {
      await this.#failIds(missing, "MCP endpoint closed the stream without a response");
    }
  }

  async #handleSseEvent(event, seen) {
    if (!event.data) return;
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      this.#diag("Ignoring SSE event with invalid JSON");
      return;
    }
    this.#rememberResponseIds(message, seen);
    this.#maybeSetProtocolFromResponse(message);
    await this.#emitServerPayload(message);
  }

  #rememberResponseIds(message, seen) {
    const visit = (item) => {
      if (isPlainObject(item) && Object.prototype.hasOwnProperty.call(item, "id")) {
        if (
          Object.prototype.hasOwnProperty.call(item, "result") ||
          Object.prototype.hasOwnProperty.call(item, "error")
        ) {
          seen.add(idKey(item.id));
        }
      }
    };
    if (Array.isArray(message)) message.forEach(visit);
    else visit(message);
  }

  async #emitServerPayload(message) {
    if (Array.isArray(message)) {
      for (const item of message) {
        await this.writeJson(item);
      }
      return;
    }
    await this.writeJson(message);
  }

  #maybeSetProtocol(requestPayload, responsePayload) {
    if (!isInitializePayload(requestPayload)) return;
    this.#maybeSetProtocolFromResponse(responsePayload);
  }

  #maybeSetProtocolFromResponse(responsePayload) {
    if (this.protocolVersion) return;
    const version = Array.isArray(responsePayload)
      ? responsePayload.map(negotiatedProtocolVersion).find(Boolean)
      : negotiatedProtocolVersion(responsePayload);
    if (version) this.protocolVersion = version;
  }

  #captureSession(response) {
    const sessionId = response.headers.get("mcp-session-id");
    if (sessionId) this.sessionId = sessionId;
  }

  #headers(base) {
    const headers = { ...base };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    if (this.protocolVersion) headers["MCP-Protocol-Version"] = this.protocolVersion;
    return headers;
  }

  #spawnGetStream() {
    if (this.getUnsupported || this.getTask || this.shuttingDown) return;
    this.getAbort = new AbortController();
    this.getTask = this.#runGetStream(this.getAbort.signal).catch((error) => {
      if (!this.shuttingDown && !isAbortError(error)) {
        this.#diag(`GET stream ended: ${shortError(error)}`);
      }
    });
  }

  async #runGetStream(signal) {
    let response;
    try {
      response = await fetchWithPolicy(
        this.endpoint,
        {
          method: "GET",
          headers: this.#headers({
            Accept: "text/event-stream",
          }),
          signal,
        },
        this.fetchImpl,
      );
    } catch (error) {
      if (isAbortError(error) || this.shuttingDown) return;
      this.#diag(`GET stream unavailable: ${shortError(error)}`);
      this.getUnsupported = true;
      return;
    }

    this.#captureSession(response);

    if (response.status === 405 || response.status === 404) {
      this.getUnsupported = true;
      await response.arrayBuffer().catch(() => {});
      return;
    }

    if (!response.ok || !isSseContentType(contentTypeOf(response))) {
      this.getUnsupported = true;
      this.#diag(`GET stream not offered (HTTP ${response.status})`);
      await response.arrayBuffer().catch(() => {});
      return;
    }

    const parser = new SseParser();
    try {
      for await (const chunk of iterateBodyChunks(response)) {
        if (this.shuttingDown) break;
        for (const event of parser.push(chunk)) {
          await this.#handleSseEvent(event, new Set());
        }
      }
      if (!this.shuttingDown) {
        for (const event of parser.end()) {
          await this.#handleSseEvent(event, new Set());
        }
      }
    } catch (error) {
      if (!this.shuttingDown && !isAbortError(error)) {
        this.#diag(`GET stream read failed: ${shortError(error)}`);
      }
    }
  }

  async #deleteSession() {
    if (!this.sessionId) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.deleteTimeoutMs);
    try {
      await fetchWithPolicy(
        this.endpoint,
        {
          method: "DELETE",
          headers: this.#headers({}),
          signal: controller.signal,
        },
        this.fetchImpl,
      );
    } catch (error) {
      this.#diag(`session DELETE failed: ${shortError(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async #failIds(ids, message) {
    if (ids.length === 0) {
      this.#diag(message);
      return;
    }
    for (const id of ids) {
      await this.writeJson(jsonRpcError(id, INTERNAL_ERROR, message));
    }
  }

  writeJson(message) {
    const line = `${JSON.stringify(message)}\n`;
    this.writeChain = this.writeChain.then(
      () =>
        new Promise((resolve, reject) => {
          this.stdout.write(line, (error) => {
            if (error) reject(error);
            else resolve();
          });
        }),
    );
    return this.writeChain;
  }

  #diag(message) {
    this.stderr.write(`[finegoods-mcp] ${message}\n`);
  }
}

function isInitializePayload(payload) {
  if (isInitializeRequest(payload)) return true;
  return Array.isArray(payload) && payload.some(isInitializeRequest);
}

function idKey(id) {
  return `${typeof id}:${String(id)}`;
}

function isAbortError(error) {
  return (
    error?.name === "AbortError" ||
    error?.code === "ABORT_ERR" ||
    error?.cause?.name === "AbortError"
  );
}

function shortError(error) {
  if (!error) return "unknown error";
  if (typeof error.message === "string" && error.message) return error.message;
  return String(error);
}

