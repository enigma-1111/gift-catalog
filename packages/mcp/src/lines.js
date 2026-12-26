import { MAX_LINE_BYTES } from "./constants.js";

/**
 * Read stdin as newline-delimited UTF-8 lines, enforcing a byte-size cap.
 * Yields `{ line }` or `{ overflow: true }` once per oversized line.
 */
export async function* readStdinLines(stream, maxBytes = MAX_LINE_BYTES) {
  let pending = [];
  let pendingBytes = 0;
  let overflowed = false;

  const reset = () => {
    pending = [];
    pendingBytes = 0;
    overflowed = false;
  };

  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let start = 0;
    for (let i = 0; i < buf.length; i += 1) {
      if (buf[i] !== 0x0a) continue;
      const piece = buf.subarray(start, i);
      start = i + 1;
      if (!overflowed) {
        pending.push(piece);
        pendingBytes += piece.length;
        if (pendingBytes > maxBytes) {
          overflowed = true;
        }
      }
      if (overflowed) {
        yield { overflow: true };
      } else {
        yield { line: decodeLine(pending, pendingBytes) };
      }
      reset();
    }
    if (start < buf.length) {
      const rest = buf.subarray(start);
      if (!overflowed) {
        pending.push(rest);
        pendingBytes += rest.length;
        if (pendingBytes > maxBytes) {
          overflowed = true;
          pending = [];
        }
      }
    }
  }

  if (overflowed) {
    yield { overflow: true };
    return;
  }
  if (pendingBytes > 0) {
    yield { line: decodeLine(pending, pendingBytes) };
  }
}

function decodeLine(chunks, totalBytes) {
  let line = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalBytes);
  if (line.length > 0 && line[line.length - 1] === 0x0d) {
    line = line.subarray(0, line.length - 1);
  }
  return line.toString("utf8");
}
