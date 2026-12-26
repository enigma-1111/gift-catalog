export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const INTERNAL_ERROR = -32603;

export function jsonRpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message },
  };
}

export function parseJsonLine(line) {
  try {
    return { ok: true, value: JSON.parse(line) };
  } catch {
    return { ok: false };
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isInitializeRequest(message) {
  return isPlainObject(message) && message.method === "initialize";
}

export function isJsonRpcRequest(message) {
  return (
    isPlainObject(message) &&
    typeof message.method === "string" &&
    Object.prototype.hasOwnProperty.call(message, "id")
  );
}

export function isJsonRpcNotification(message) {
  return (
    isPlainObject(message) &&
    typeof message.method === "string" &&
    !Object.prototype.hasOwnProperty.call(message, "id")
  );
}

export function isJsonRpcResponse(message) {
  return (
    isPlainObject(message) &&
    Object.prototype.hasOwnProperty.call(message, "id") &&
    (Object.prototype.hasOwnProperty.call(message, "result") ||
      Object.prototype.hasOwnProperty.call(message, "error"))
  );
}

export function classifyPayload(payload) {
  if (Array.isArray(payload)) {
    if (payload.length === 0) return "invalid";
    const kinds = payload.map((item) => classifyPayload(item));
    if (kinds.every((kind) => kind === "response" || kind === "notification")) {
      return "noreply";
    }
    if (kinds.some((kind) => kind === "request")) return "request";
    return "unknown";
  }
  if (isJsonRpcRequest(payload)) return "request";
  if (isJsonRpcNotification(payload) || isJsonRpcResponse(payload)) return "noreply";
  return "unknown";
}

export function collectRequestIds(payload) {
  const ids = [];
  const visit = (message) => {
    if (isJsonRpcRequest(message)) ids.push(message.id);
  };
  if (Array.isArray(payload)) payload.forEach(visit);
  else visit(payload);
  return ids;
}

export function negotiatedProtocolVersion(message) {
  if (!isPlainObject(message) || !isPlainObject(message.result)) return undefined;
  const version = message.result.protocolVersion;
  return typeof version === "string" && version.length > 0 ? version : undefined;
}
