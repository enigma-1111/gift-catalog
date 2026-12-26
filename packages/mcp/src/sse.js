/**
 * Incremental Server-Sent Events parser.
 * Supports chunked input, CRLF/LF/CR line endings, comments, and multiline `data`.
 */
export class SseParser {
  constructor() {
    this.buffer = "";
    this.eventType = "message";
    this.dataLines = [];
    this.eventId = undefined;
    this.retry = undefined;
  }

  push(chunk) {
    this.buffer += chunk;
    return this.#drain(false);
  }

  end() {
    if (this.buffer.length > 0) {
      this.buffer += "\n";
    }
    const events = this.#drain(true);
    const flushed = this.#dispatch();
    if (flushed) events.push(flushed);
    return events;
  }

  #drain(flush) {
    const events = [];
    while (true) {
      const split = nextLine(this.buffer, flush);
      if (!split) break;
      this.buffer = split.rest;
      const event = this.#handleLine(split.line);
      if (event) events.push(event);
    }
    return events;
  }

  #handleLine(line) {
    if (line === "") return this.#dispatch();
    if (line.startsWith(":")) return null;

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    switch (field) {
      case "event":
        this.eventType = value;
        break;
      case "data":
        this.dataLines.push(value);
        break;
      case "id":
        if (!value.includes("\0")) this.eventId = value;
        break;
      case "retry":
        if (/^\d+$/.test(value)) this.retry = Number(value);
        break;
      default:
        break;
    }
    return null;
  }

  #dispatch() {
    if (this.dataLines.length === 0) {
      this.eventType = "message";
      this.retry = undefined;
      return null;
    }
    const event = {
      type: this.eventType || "message",
      data: this.dataLines.join("\n"),
      id: this.eventId,
      retry: this.retry,
    };
    this.eventType = "message";
    this.dataLines = [];
    this.retry = undefined;
    return event;
  }
}

function nextLine(buffer, flush) {
  for (let i = 0; i < buffer.length; i += 1) {
    const ch = buffer[i];
    if (ch === "\n") {
      return { line: buffer.slice(0, i), rest: buffer.slice(i + 1) };
    }
    if (ch === "\r") {
      if (i + 1 === buffer.length && !flush) return null;
      const skip = buffer[i + 1] === "\n" ? 2 : 1;
      return { line: buffer.slice(0, i), rest: buffer.slice(i + skip) };
    }
  }
  return null;
}

export function parseSseText(text) {
  const parser = new SseParser();
  return [...parser.push(text), ...parser.end()];
}
