import { MAX_REDIRECTS } from "./constants.js";

export class HttpError extends Error {
  constructor(message, extras = {}) {
    super(message);
    this.name = "HttpError";
    this.status = extras.status;
    this.sessionExpired = Boolean(extras.sessionExpired);
    this.redirectRejected = Boolean(extras.redirectRejected);
  }
}

export function originOf(url) {
  return new URL(url).origin;
}

export async function fetchWithPolicy(url, options, fetchImpl = fetch) {
  const allowedOrigin = originOf(url);
  let current = url;
  let currentOptions = { ...options };

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchImpl(current, {
      ...currentOptions,
      redirect: "manual",
    });

    if (!isRedirect(response.status)) {
      return response;
    }

    const location = response.headers.get("location");
    if (!location) {
      throw new HttpError("Redirect missing Location header", {
        status: response.status,
      });
    }

    const next = new URL(location, current);
    if (next.origin !== allowedOrigin) {
      throw new HttpError("Refusing redirect to another origin", {
        status: response.status,
        redirectRejected: true,
      });
    }

    current = next.href;
    if (response.status === 303) {
      currentOptions = {
        ...currentOptions,
        method: "GET",
        body: undefined,
      };
    }
  }

  throw new HttpError("Too many redirects");
}

function isRedirect(status) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

export function contentTypeOf(response) {
  return (response.headers.get("content-type") || "").toLowerCase();
}

export function isJsonContentType(contentType) {
  return contentType.includes("application/json");
}

export function isSseContentType(contentType) {
  return contentType.includes("text/event-stream");
}

export async function readBodyText(response) {
  if (!response.body) return "";
  return await response.text();
}

export async function* iterateBodyChunks(response) {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      yield decoder.decode(value, { stream: true });
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}
