import assert from "node:assert/strict";
import test from "node:test";
import { MAX_CALLBACK_BODY_BYTES, readCallbackRequest } from "../modules/identity/callback-request.ts";

const url = "https://app.local/api/auth/apple/callback";

test("callback parsing preserves GET and Apple form parameters", async () => {
  const get = await readCallbackRequest(new Request(`${url}?state=one&code=two`));
  assert.ok("params" in get);
  assert.equal(get.params.get("code"), "two");
  const user = JSON.stringify({ name: { firstName: "Renée" } });
  const post = await readCallbackRequest(new Request(url, {
    method: "POST", body: new URLSearchParams({ state: "one", code: "a+b", user }),
  }));
  assert.ok("params" in post);
  assert.equal(post.params.get("state"), "one");
  assert.equal(post.params.get("code"), "a+b");
  assert.equal(post.params.get("user"), user);
});

test("callback size limit counts bytes despite missing or misleading headers", async () => {
  const exact = "code=" + "a".repeat(MAX_CALLBACK_BODY_BYTES - 5);
  assert.ok("params" in await readCallbackRequest(new Request(url, { method: "POST", body: exact })));
  for (const headers of [new Headers(), new Headers({ "content-length": "1" })]) {
    const result = await readCallbackRequest(new Request(url, { method: "POST", body: exact + "a", headers }));
    assert.ok("status" in result);
    assert.equal(result.status, 413);
  }
  const unicode = await readCallbackRequest(new Request(url, { method: "POST", body: "é".repeat(MAX_CALLBACK_BODY_BYTES / 2 + 1) }));
  assert.ok("status" in unicode);
  assert.equal(unicode.status, 413);
});

test("oversized callback streams are cancelled early", async () => {
  for (const declared of [false, true]) {
    let cancelled = false;
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { pulls++; controller.enqueue(new Uint8Array(MAX_CALLBACK_BODY_BYTES + 1)); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    const request = new Request(url, {
      method: "POST", body: stream, duplex: "half",
      headers: declared ? { "content-length": String(MAX_CALLBACK_BODY_BYTES + 1) } : {},
    } as RequestInit);
    const result = await readCallbackRequest(request);
    assert.ok("status" in result);
    assert.equal(result.status, 413);
    assert.equal(cancelled, true);
    assert.equal(pulls, declared ? 0 : 1);
    assert.equal(request.body?.locked, false);
  }
});

test("missing, interrupted, and invalid UTF-8 callback bodies return controlled errors", async () => {
  const failed = new ReadableStream({ start(controller) { controller.error(new Error("Disconnected")); } });
  const requests = [
    new Request(url, { method: "POST" }),
    new Request(url, { method: "POST", body: new Uint8Array([0xff]) }),
    new Request(url, { method: "POST", body: failed, duplex: "half" } as RequestInit),
  ];
  for (const request of requests) {
    const result = await readCallbackRequest(request);
    assert.ok("status" in result);
    assert.equal(result.status, 400);
    assert.notEqual(request.body?.locked, true);
  }
});
