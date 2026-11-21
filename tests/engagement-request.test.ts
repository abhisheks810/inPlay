import assert from "node:assert/strict";
import test from "node:test";
import { MAX_ENGAGEMENT_BODY_BYTES, readEngagementRequest } from "../modules/engagement/request.ts";

const event = { videoId: "video-1", eventType: "play", sessionId: "11111111-1111-4111-8111-111111111111" };
const json = JSON.stringify(event);
const url = "https://app.local/api/engagement";

test("reassembles fragmented UTF-8 events with empty chunks at the byte limit", async () => {
  const body = JSON.stringify({ ...event, videoId: "vidéo-1" });
  const encoded = new TextEncoder().encode(body);
  const bytes = new TextEncoder().encode(body + " ".repeat(MAX_ENGAGEMENT_BODY_BYTES - encoded.length));
  let offset = 0;
  let empty = true;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset === bytes.length) return controller.close();
      if (empty) controller.enqueue(new Uint8Array());
      else controller.enqueue(bytes.subarray(offset, ++offset));
      empty = !empty;
    },
  });
  const request = new Request(url, { method: "POST", body: stream, duplex: "half" } as RequestInit);
  const result = await readEngagementRequest(request);
  assert.deepEqual(result, { event: { ...event, videoId: "vidéo-1", watchSeconds: 0 } });
  assert.equal(request.body?.locked, false);
});

test("rejects JSON watch-time overflow before producing a database event", async () => {
  for (const numericLiteral of ["1e400", "-1e400"]) {
    // Construct raw JSON: JSON.stringify would convert Infinity to null.
    const body = `${json.slice(0, -1)},"watchSeconds":${numericLiteral}}`;
    const result = await readEngagementRequest(new Request(url, { method: "POST", body }));
    assert.deepEqual(result, { status: 400, error: "Invalid engagement event." });
  }
});

test("accepts valid events including a body exactly at the byte limit", async () => {
  const body = json.padEnd(MAX_ENGAGEMENT_BODY_BYTES, " ");
  const result = await readEngagementRequest(new Request(url, { method: "POST", body }));
  assert.deepEqual(result, { event: { ...event, watchSeconds: 0 } });
});

test("rejects supplied non-numeric watch times instead of recording zero", async () => {
  for (const watchSeconds of [null, "42", "", true, false, [], [42], {}]) {
    const result = await readEngagementRequest(new Request(url, {
      method: "POST", body: JSON.stringify({ ...event, watchSeconds }),
    }));
    assert.deepEqual(result, { status: 400, error: "Invalid engagement event." });
  }
  for (const watchSeconds of [0, 42.8]) {
    const result = await readEngagementRequest(new Request(url, {
      method: "POST", body: JSON.stringify({ ...event, watchSeconds }),
    }));
    assert.deepEqual(result, { event: { ...event, watchSeconds: Math.floor(watchSeconds) } });
  }
});

test("rejects bodies exceeding the limit with absent or misleading size headers", async () => {
  for (const headers of [new Headers(), new Headers({ "content-length": "1" })]) {
    const result = await readEngagementRequest(new Request(url, {
      method: "POST", headers, body: json.padEnd(MAX_ENGAGEMENT_BODY_BYTES + 1, " "),
    }));
    assert.ok("status" in result && result.status === 413);
  }
});

test("rejects declared oversized bodies before reading them", async () => {
  const result = await readEngagementRequest(new Request(url, {
    method: "POST", headers: { "content-length": String(MAX_ENGAGEMENT_BODY_BYTES + 1) }, body: json,
  }));
  assert.ok("status" in result && result.status === 413);
});

test("measures UTF-8 bytes instead of character count", async () => {
  const body = JSON.stringify({ ...event, padding: "é".repeat(2100) });
  assert.ok(body.length < MAX_ENGAGEMENT_BODY_BYTES);
  const result = await readEngagementRequest(new Request(url, { method: "POST", body }));
  assert.ok("status" in result && result.status === 413);
});

test("rejects malformed JSON and missing bodies without throwing", async () => {
  for (const body of [undefined, "{", "null", "[]"]) {
    const result = await readEngagementRequest(new Request(url, { method: "POST", body }));
    assert.ok("status" in result && result.status === 400);
  }
});

test("rejects invalid UTF-8 instead of accepting replacement characters", async () => {
  const [beforeVideoId, afterVideoId] = json.split("video-1");
  const prefix = new TextEncoder().encode(beforeVideoId);
  const suffix = new TextEncoder().encode(afterVideoId);
  for (const malformed of [[0xff], [0xc3], [0xc0, 0xaf]]) {
    const body = new Uint8Array([...prefix, ...malformed, ...suffix]);
    // Permissive decoding still produces valid JSON, so rejection must come
    // from the parser's fatal UTF-8 decoder, not its JSON syntax validation.
    assert.doesNotThrow(() => JSON.parse(new TextDecoder().decode(body)));
    const request = new Request(url, { method: "POST", body });
    assert.deepEqual(await readEngagementRequest(request), {
      status: 400, error: "Invalid engagement event.",
    });
    assert.equal(request.body?.locked, false);
  }
});

test("interrupted engagement uploads return a controlled error and release the reader", async () => {
  let reads = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (reads++ === 0) controller.enqueue(new TextEncoder().encode(json));
      else controller.error(new Error("Connection interrupted"));
    },
  });
  const request = new Request(url, { method: "POST", body: stream, duplex: "half" } as RequestInit);
  assert.deepEqual(await readEngagementRequest(request), {
    status: 400, error: "Invalid engagement event.",
  });
  assert.equal(request.body?.locked, false);
});

test("cancels an oversized chunked request before consuming the rest", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(json));
      controller.enqueue(new Uint8Array(MAX_ENGAGEMENT_BODY_BYTES));
    },
    cancel() { cancelled = true; },
  });
  const request = new Request(url, { method: "POST", body: stream, duplex: "half" } as RequestInit & { duplex: string });
  const result = await readEngagementRequest(request);
  assert.ok("status" in result && result.status === 413);
  assert.equal(cancelled, true);
});
